using System.Collections.Concurrent;
using System.Data;
using System.Data.Common;
using System.Globalization;
using System.Text;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.Data.Sqlite;
using Npgsql;
using Nihongo.Api.Contracts;

namespace Nihongo.Api.Infrastructure;

public static class DbCommandExtensions
{
    public static void AddParam(this DbCommand cmd, string name, object? value)
    {
        var p = cmd.CreateParameter();
        p.ParameterName = name;
        if (value is null || value is DBNull)
        {
            p.Value = DBNull.Value;
            p.DbType = DbType.String;
        }
        else
        {
            p.Value = value;
        }
        cmd.Parameters.Add(p);
    }
}

public sealed record GrammarEnrichmentEntry(
    string ComplexityTier,
    IReadOnlyList<string> ExistingLabels,
    IReadOnlyList<string> ExistingVi,
    IReadOnlyList<ExampleResponse> ExtraExamples);

public sealed record StaticLookupMaps(
    Dictionary<string, string> HanViet,
    Dictionary<string, string> KanjiVi,
    Dictionary<string, (string Name, string Meaning)> ComponentVi,
    Dictionary<(string Word, string Reading), string> VocabVi,
    Dictionary<string, (string MeaningVi, string NotesVi, IReadOnlyList<string> ExamplesVi)> GrammarVi,
    Dictionary<string, string> KanjiLevel,
    Dictionary<string, string[]> KanjiCompoundIds,
    Dictionary<string, string> KanjiSearchNorm,
    Dictionary<string, string> GrammarSearchNorm,
    IReadOnlyList<(string Word, string NormVi)> VocabViSearchIndex,
    JapaneseTextAnnotator Annotator,
    Dictionary<string, GrammarEnrichmentEntry> GrammarEnrichment);

/// <summary>Core database connection, static lookup index, and write-through user document store.</summary>
public sealed class NihongoDatabase
{
    public static readonly string[] Levels = ["N5", "N4", "N3", "N2", "N1"];
    public static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };

    private static readonly AsyncLocal<string?> RequestProfileId = new();

    private readonly ConcurrentDictionary<string, Dictionary<string, int>> _levelCountsCache = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, CachedUserDoc> _userDocsCache = new(StringComparer.Ordinal);
    private static readonly TimeSpan PostgresDocCacheTtl = TimeSpan.FromSeconds(5);
    private readonly object _lookupLock = new();
    private readonly object _userSchemaLock = new();
    private readonly object _pgProbeLock = new();
    private bool _userSqliteReady;
    private bool _userPostgresReady;
    private bool _authSqlServerReady;
    private StaticLookupMaps? _lookups;
    private (int Vocab, int Kanji, int Grammar)? _catalogCountsCache;
    private DateTimeOffset _lastPgReconnectAttemptUtc = DateTimeOffset.MinValue;
    private DateTimeOffset _lastDbPingUtc = DateTimeOffset.MinValue;
    private bool _lastDbPingOk = true;
    private static readonly TimeSpan DbPingCacheTtl = TimeSpan.FromMinutes(4);
    private static readonly TimeSpan PgReconnectCooldown = TimeSpan.FromSeconds(10);

    private readonly string _connectionString;
    private readonly string _postgresConnectionString;
    private readonly bool _postgresConfigured;
    private readonly bool _strictCloudPostgres;
    private readonly string _profileId;
    private readonly bool _useSqlServer;
    private volatile bool _usePostgres;
    private string _databaseName;
    private readonly string? _openJlptSqlite;
    private readonly string? _catalogSqlite;
    private readonly string _userDataDir;

    public NihongoDatabase(IConfiguration config)
    {
        var pgEnv = Environment.GetEnvironmentVariable("NIHONGO_POSTGRES_CONNECTION")
            ?? Environment.GetEnvironmentVariable("DATABASE_URL");
        var rawPg = !string.IsNullOrWhiteSpace(pgEnv) && !pgEnv.Equals("off", StringComparison.OrdinalIgnoreCase)
            ? pgEnv
            : config["Database:PostgresConnectionString"] ?? "";
        _postgresConnectionString = NormalizePostgresConnectionString(rawPg);
        _postgresConfigured = !string.IsNullOrWhiteSpace(_postgresConnectionString)
            && !string.Equals(pgEnv, "off", StringComparison.OrdinalIgnoreCase);

        var isCloudProd = !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("PORT"))
            || string.Equals(Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT"), "Production", StringComparison.OrdinalIgnoreCase)
            || string.Equals(config["Database:StrictPostgres"], "true", StringComparison.OrdinalIgnoreCase);
        _strictCloudPostgres = _postgresConfigured && isCloudProd;

        var env = Environment.GetEnvironmentVariable("NIHONGO_SQLSERVER_CONNECTION");
        _connectionString = !string.IsNullOrWhiteSpace(env) && !env.Equals("off", StringComparison.OrdinalIgnoreCase)
            ? env
            : config["Database:ConnectionString"] ?? "";
        _profileId = config["Database:ProfileId"] ?? "default";
        DataRoot = ResolveDataRoot();
        _openJlptSqlite = FindSqliteFile(DataRoot, "OpenJLPT", "openjlpt.sqlite");
        _catalogSqlite = FindSqliteFile(DataRoot, "Catalog", "catalog.sqlite");
        var customUserDir = Environment.GetEnvironmentVariable("NIHONGO_USERDATA_DIR");
        _userDataDir = !string.IsNullOrWhiteSpace(customUserDir)
            ? customUserDir
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Nihongo");

        var pgDbName = "postgres";
        if (_postgresConfigured)
        {
            var maxAttempts = string.Equals(config["Database:DisableStartupRetry"], "true", StringComparison.OrdinalIgnoreCase) ? 1 : 3;
            _usePostgres = ProbePostgresWithRetry(_postgresConnectionString, maxAttempts, out pgDbName);
            _lastPgReconnectAttemptUtc = DateTimeOffset.UtcNow;
            if (_usePostgres)
            {
                _lastDbPingUtc = DateTimeOffset.UtcNow;
                _lastDbPingOk = true;
            }
            else
            {
                _lastDbPingOk = false;
            }
        }

        var wantSql = !_postgresConfigured
            && !string.Equals(env, "off", StringComparison.OrdinalIgnoreCase)
            && string.Equals(config["Database:Provider"] ?? "SqlServer", "SqlServer", StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrWhiteSpace(_connectionString);

        var dbName = "NihongoDb";
        _useSqlServer = wantSql && ProbeSqlServer(_connectionString, out dbName);
        _databaseName = _usePostgres ? pgDbName : _strictCloudPostgres ? pgDbName : _useSqlServer ? dbName : "nihongo_users.sqlite";
    }

    public bool IsSqlServer => _useSqlServer;
    public bool IsPostgres => _usePostgres;
    public bool IsPostgresConfigured => _postgresConfigured;
    public string DefaultProfileId => _profileId;
    public string ProfileId => RequestProfileId.Value ?? _profileId;
    public string BackendName => _usePostgres
        ? "Supabase PostgreSQL"
        : _strictCloudPostgres
            ? "Supabase PostgreSQL (đang kết nối lại)"
            : _useSqlServer
                ? "SQL Server"
                : "SQLite ngoại tuyến";
    public string DatabaseName => _databaseName;
    public string DataRoot { get; }
    public string UserDataDir => _userDataDir;

    public static IDisposable UseProfileScope(string? profileId)
    {
        var previous = RequestProfileId.Value;
        RequestProfileId.Value = string.IsNullOrWhiteSpace(profileId) ? null : profileId;
        return new ProfileScope(previous);
    }

    private sealed class ProfileScope(string? previous) : IDisposable
    {
        public void Dispose() => RequestProfileId.Value = previous;
    }

    public SqlConnection OpenSqlServer()
    {
        var con = new SqlConnection(_connectionString);
        con.Open();
        return con;
    }

    public NpgsqlConnection OpenPostgres()
    {
        var con = new NpgsqlConnection(_postgresConnectionString);
        con.Open();
        EnsureUserPostgresSchema(con);
        return con;
    }

    /// <summary>
    /// Opens the active user-data store (Supabase PostgreSQL when configured, otherwise local SQLite).
    /// On Cloud/Production with PostgreSQL configured, auto-retries connecting instead of silently falling back to ephemeral disk.
    /// </summary>
    public DbConnection OpenUserDb()
    {
        if (_usePostgres) return OpenPostgres();
        if (_postgresConfigured)
        {
            if (TryReconnectPostgres(force: false))
                return OpenPostgres();
            if (_strictCloudPostgres)
                throw new InvalidOperationException("Cơ sở dữ liệu Supabase đang tạm thời không phản hồi. Vui lòng thử lại sau vài giây.");
        }
        return OpenUserSqlite();
    }

    private bool TryReconnectPostgres(bool force)
    {
        if (!_postgresConfigured) return false;
        if (_usePostgres) return true;
        var now = DateTimeOffset.UtcNow;
        if (!force && now - _lastPgReconnectAttemptUtc < PgReconnectCooldown)
            return false;

        lock (_pgProbeLock)
        {
            if (_usePostgres) return true;
            now = DateTimeOffset.UtcNow;
            if (!force && now - _lastPgReconnectAttemptUtc < PgReconnectCooldown)
                return false;
            _lastPgReconnectAttemptUtc = now;

            if (ProbePostgres(_postgresConnectionString, out var pgDbName))
            {
                _databaseName = pgDbName;
                _usePostgres = true;
                _lastDbPingUtc = DateTimeOffset.UtcNow;
                _lastDbPingOk = true;
                return true;
            }
            _lastDbPingOk = false;
            return false;
        }
    }

    public SqliteConnection OpenUserSqlite()
    {
        Directory.CreateDirectory(_userDataDir);
        var dbPath = Path.Combine(_userDataDir, "nihongo_users.sqlite");
        var con = new SqliteConnection(new SqliteConnectionStringBuilder
        {
            DataSource = dbPath,
            Mode = SqliteOpenMode.ReadWriteCreate,
        }.ToString());
        con.Open();
        EnsureUserSqliteSchema(con);
        return con;
    }

    public void EnsureAuthSqlServerSchema(SqlConnection con)
    {
        if (_authSqlServerReady) return;
        lock (_userSchemaLock)
        {
            if (_authSqlServerReady) return;
            using var cmd = con.CreateCommand();
            cmd.CommandText = """
                IF OBJECT_ID(N'dbo.users', N'U') IS NULL
                CREATE TABLE dbo.users (
                    id NVARCHAR(64) NOT NULL PRIMARY KEY,
                    username NVARCHAR(64) NOT NULL,
                    username_norm NVARCHAR(64) NOT NULL UNIQUE,
                    display_name NVARCHAR(80) NOT NULL,
                    password_hash NVARCHAR(256) NOT NULL,
                    role NVARCHAR(24) NOT NULL DEFAULT N'user',
                    is_disabled BIT NOT NULL DEFAULT 0,
                    last_login_at_utc DATETIME2 NULL,
                    created_at_utc DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
                );

                IF COL_LENGTH(N'dbo.users', N'role') IS NULL
                    ALTER TABLE dbo.users ADD role NVARCHAR(24) NOT NULL CONSTRAINT DF_users_role DEFAULT N'user';
                IF COL_LENGTH(N'dbo.users', N'is_disabled') IS NULL
                    ALTER TABLE dbo.users ADD is_disabled BIT NOT NULL CONSTRAINT DF_users_disabled DEFAULT 0;
                IF COL_LENGTH(N'dbo.users', N'last_login_at_utc') IS NULL
                    ALTER TABLE dbo.users ADD last_login_at_utc DATETIME2 NULL;

                IF OBJECT_ID(N'dbo.user_sessions', N'U') IS NULL
                CREATE TABLE dbo.user_sessions (
                    token_hash NVARCHAR(128) NOT NULL PRIMARY KEY,
                    user_id NVARCHAR(64) NOT NULL,
                    created_at_utc DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
                    expires_at_utc DATETIME2 NOT NULL
                );

                IF OBJECT_ID(N'dbo.user_documents', N'U') IS NULL
                CREATE TABLE dbo.user_documents (
                    profile_id NVARCHAR(64) NOT NULL,
                    document_key NVARCHAR(128) NOT NULL,
                    payload_json NVARCHAR(MAX) NOT NULL,
                    updated_at_utc DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
                    CONSTRAINT PK_user_documents PRIMARY KEY (profile_id, document_key)
                );

                IF OBJECT_ID(N'dbo.admin_audit_logs', N'U') IS NULL
                CREATE TABLE dbo.admin_audit_logs (
                    id BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
                    admin_username NVARCHAR(64) NOT NULL,
                    action NVARCHAR(64) NOT NULL,
                    target NVARCHAR(128) NOT NULL,
                    detail NVARCHAR(400) NOT NULL,
                    created_at_utc DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
                );

                IF OBJECT_ID(N'dbo.user_jlpt_exams', N'U') IS NULL
                CREATE TABLE dbo.user_jlpt_exams (
                    id NVARCHAR(64) NOT NULL PRIMARY KEY,
                    profile_id NVARCHAR(64) NOT NULL,
                    level NVARCHAR(8) NOT NULL,
                    mode NVARCHAR(16) NOT NULL DEFAULT N'standard',
                    total_score INT NOT NULL,
                    max_score INT NOT NULL DEFAULT 180,
                    pass_score INT NOT NULL,
                    passed BIT NOT NULL,
                    correct_count INT NOT NULL,
                    total_questions INT NOT NULL,
                    duration_seconds INT NOT NULL DEFAULT 0,
                    sections_json NVARCHAR(MAX) NOT NULL,
                    completed_at_utc DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
                    focus_section NVARCHAR(24) NOT NULL DEFAULT N'',
                    strict_mode BIT NOT NULL DEFAULT 0,
                    focus_violations INT NOT NULL DEFAULT 0,
                    focus_away_seconds INT NOT NULL DEFAULT 0,
                    review_json NVARCHAR(MAX) NOT NULL DEFAULT N''
                );

                IF COL_LENGTH(N'dbo.user_jlpt_exams', N'focus_section') IS NULL
                    ALTER TABLE dbo.user_jlpt_exams ADD focus_section NVARCHAR(24) NOT NULL CONSTRAINT DF_jlpt_focus_section DEFAULT N'';
                IF COL_LENGTH(N'dbo.user_jlpt_exams', N'strict_mode') IS NULL
                    ALTER TABLE dbo.user_jlpt_exams ADD strict_mode BIT NOT NULL CONSTRAINT DF_jlpt_strict_mode DEFAULT 0;
                IF COL_LENGTH(N'dbo.user_jlpt_exams', N'focus_violations') IS NULL
                    ALTER TABLE dbo.user_jlpt_exams ADD focus_violations INT NOT NULL CONSTRAINT DF_jlpt_focus_violations DEFAULT 0;
                IF COL_LENGTH(N'dbo.user_jlpt_exams', N'focus_away_seconds') IS NULL
                    ALTER TABLE dbo.user_jlpt_exams ADD focus_away_seconds INT NOT NULL CONSTRAINT DF_jlpt_focus_away DEFAULT 0;
                IF COL_LENGTH(N'dbo.user_jlpt_exams', N'review_json') IS NULL
                    ALTER TABLE dbo.user_jlpt_exams ADD review_json NVARCHAR(MAX) NOT NULL CONSTRAINT DF_jlpt_review_json DEFAULT N'';

                IF OBJECT_ID(N'dbo.user_jlpt_sessions', N'U') IS NULL
                CREATE TABLE dbo.user_jlpt_sessions (
                    exam_id NVARCHAR(64) NOT NULL PRIMARY KEY,
                    profile_id NVARCHAR(64) NOT NULL,
                    level NVARCHAR(8) NOT NULL,
                    mode NVARCHAR(16) NOT NULL,
                    focus_section NVARCHAR(24) NOT NULL DEFAULT N'',
                    strict_mode BIT NOT NULL DEFAULT 0,
                    paper_json NVARCHAR(MAX) NOT NULL,
                    created_at_utc DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
                    expires_at_utc DATETIME2 NOT NULL
                );
                """;
            cmd.ExecuteNonQuery();
            _authSqlServerReady = true;
        }
    }

    private void EnsureUserSqliteSchema(SqliteConnection con)
    {
        if (_userSqliteReady) return;
        lock (_userSchemaLock)
        {
            if (_userSqliteReady) return;
            using var cmd = con.CreateCommand();
            cmd.CommandText = """
                PRAGMA journal_mode = WAL;

                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    username TEXT NOT NULL,
                    username_norm TEXT NOT NULL UNIQUE,
                    display_name TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'user',
                    is_disabled INTEGER NOT NULL DEFAULT 0,
                    last_login_at_utc TEXT,
                    created_at_utc TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS user_sessions (
                    token_hash TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    created_at_utc TEXT NOT NULL,
                    expires_at_utc TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS user_documents (
                    profile_id TEXT NOT NULL,
                    document_key TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    updated_at_utc TEXT NOT NULL,
                    PRIMARY KEY (profile_id, document_key)
                );

                CREATE TABLE IF NOT EXISTS user_weakness_items (
                    profile_id TEXT NOT NULL,
                    item_key TEXT NOT NULL,
                    topic TEXT NOT NULL,
                    item_id TEXT NOT NULL,
                    prompt TEXT NOT NULL,
                    hint TEXT NOT NULL,
                    answer TEXT NOT NULL,
                    level TEXT NOT NULL,
                    correct_count INTEGER NOT NULL,
                    wrong_count INTEGER NOT NULL,
                    consecutive_wrongs INTEGER NOT NULL,
                    last_seen_at_utc TEXT NOT NULL,
                    last_wrong_at_utc TEXT,
                    PRIMARY KEY (profile_id, item_key)
                );

                CREATE TABLE IF NOT EXISTS user_quiz_attempts (
                    id TEXT PRIMARY KEY,
                    profile_id TEXT NOT NULL,
                    level TEXT NOT NULL,
                    started_at_utc TEXT NOT NULL,
                    completed_at_utc TEXT NOT NULL,
                    correct INTEGER NOT NULL,
                    total INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS admin_audit_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    admin_username TEXT NOT NULL,
                    action TEXT NOT NULL,
                    target TEXT NOT NULL,
                    detail TEXT NOT NULL,
                    created_at_utc TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS user_jlpt_exams (
                    id TEXT PRIMARY KEY,
                    profile_id TEXT NOT NULL,
                    level TEXT NOT NULL,
                    mode TEXT NOT NULL DEFAULT 'standard',
                    total_score INTEGER NOT NULL,
                    max_score INTEGER NOT NULL DEFAULT 180,
                    pass_score INTEGER NOT NULL,
                    passed INTEGER NOT NULL,
                    correct_count INTEGER NOT NULL,
                    total_questions INTEGER NOT NULL,
                    duration_seconds INTEGER NOT NULL DEFAULT 0,
                    sections_json TEXT NOT NULL,
                    completed_at_utc TEXT NOT NULL,
                    focus_section TEXT NOT NULL DEFAULT '',
                    strict_mode INTEGER NOT NULL DEFAULT 0,
                    focus_violations INTEGER NOT NULL DEFAULT 0,
                    focus_away_seconds INTEGER NOT NULL DEFAULT 0,
                    review_json TEXT NOT NULL DEFAULT ''
                );

                CREATE TABLE IF NOT EXISTS user_jlpt_sessions (
                    exam_id TEXT PRIMARY KEY,
                    profile_id TEXT NOT NULL,
                    level TEXT NOT NULL,
                    mode TEXT NOT NULL,
                    focus_section TEXT NOT NULL DEFAULT '',
                    strict_mode INTEGER NOT NULL DEFAULT 0,
                    paper_json TEXT NOT NULL,
                    created_at_utc TEXT NOT NULL,
                    expires_at_utc TEXT NOT NULL
                );
                """;
            cmd.ExecuteNonQuery();
            EnsureSqliteColumn(con, "users", "role", "TEXT NOT NULL DEFAULT 'user'");
            EnsureSqliteColumn(con, "users", "is_disabled", "INTEGER NOT NULL DEFAULT 0");
            EnsureSqliteColumn(con, "users", "last_login_at_utc", "TEXT");
            EnsureSqliteColumn(con, "user_jlpt_exams", "focus_section", "TEXT NOT NULL DEFAULT ''");
            EnsureSqliteColumn(con, "user_jlpt_exams", "strict_mode", "INTEGER NOT NULL DEFAULT 0");
            EnsureSqliteColumn(con, "user_jlpt_exams", "focus_violations", "INTEGER NOT NULL DEFAULT 0");
            EnsureSqliteColumn(con, "user_jlpt_exams", "focus_away_seconds", "INTEGER NOT NULL DEFAULT 0");
            EnsureSqliteColumn(con, "user_jlpt_exams", "review_json", "TEXT NOT NULL DEFAULT ''");
            _userSqliteReady = true;
        }
    }

    private static void EnsureSqliteColumn(SqliteConnection con, string table, string col, string definition)
    {
        var exists = false;
        using (var info = con.CreateCommand())
        {
            info.CommandText = $"PRAGMA table_info({table})";
            using var r = info.ExecuteReader();
            while (r.Read())
                if (string.Equals(r.GetString(1), col, StringComparison.OrdinalIgnoreCase)) { exists = true; break; }
        }
        if (exists) return;
        using var alter = con.CreateCommand();
        alter.CommandText = $"ALTER TABLE {table} ADD COLUMN {col} {definition}";
        alter.ExecuteNonQuery();
    }

    private void EnsureUserPostgresSchema(NpgsqlConnection con)
    {
        if (_userPostgresReady) return;
        lock (_userSchemaLock)
        {
            if (_userPostgresReady) return;
            using var cmd = con.CreateCommand();
            cmd.CommandText = """
                CREATE TABLE IF NOT EXISTS public.users (
                    id TEXT PRIMARY KEY,
                    username TEXT NOT NULL,
                    username_norm TEXT NOT NULL UNIQUE,
                    display_name TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'user',
                    is_disabled INTEGER NOT NULL DEFAULT 0,
                    last_login_at_utc TEXT,
                    created_at_utc TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS public.user_sessions (
                    token_hash TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
                    created_at_utc TEXT NOT NULL,
                    expires_at_utc TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS public.user_documents (
                    profile_id TEXT NOT NULL,
                    document_key TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    updated_at_utc TEXT NOT NULL,
                    PRIMARY KEY (profile_id, document_key)
                );
                CREATE TABLE IF NOT EXISTS public.user_weakness_items (
                    profile_id TEXT NOT NULL,
                    item_key TEXT NOT NULL,
                    topic TEXT NOT NULL,
                    item_id TEXT NOT NULL,
                    prompt TEXT NOT NULL,
                    hint TEXT NOT NULL,
                    answer TEXT NOT NULL,
                    level TEXT NOT NULL,
                    correct_count INTEGER NOT NULL,
                    wrong_count INTEGER NOT NULL,
                    consecutive_wrongs INTEGER NOT NULL,
                    last_seen_at_utc TEXT NOT NULL,
                    last_wrong_at_utc TEXT,
                    PRIMARY KEY (profile_id, item_key)
                );
                CREATE TABLE IF NOT EXISTS public.user_quiz_attempts (
                    id TEXT PRIMARY KEY,
                    profile_id TEXT NOT NULL,
                    level TEXT NOT NULL,
                    started_at_utc TEXT NOT NULL,
                    completed_at_utc TEXT NOT NULL,
                    correct INTEGER NOT NULL,
                    total INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
                    id BIGSERIAL PRIMARY KEY,
                    admin_username TEXT NOT NULL,
                    action TEXT NOT NULL,
                    target TEXT NOT NULL,
                    detail TEXT NOT NULL,
                    created_at_utc TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS public.user_jlpt_exams (
                    id TEXT PRIMARY KEY,
                    profile_id TEXT NOT NULL,
                    level TEXT NOT NULL,
                    mode TEXT NOT NULL DEFAULT 'standard',
                    total_score INTEGER NOT NULL,
                    max_score INTEGER NOT NULL DEFAULT 180,
                    pass_score INTEGER NOT NULL,
                    passed INTEGER NOT NULL,
                    correct_count INTEGER NOT NULL,
                    total_questions INTEGER NOT NULL,
                    duration_seconds INTEGER NOT NULL DEFAULT 0,
                    sections_json TEXT NOT NULL,
                    completed_at_utc TEXT NOT NULL,
                    focus_section TEXT NOT NULL DEFAULT '',
                    strict_mode INTEGER NOT NULL DEFAULT 0,
                    focus_violations INTEGER NOT NULL DEFAULT 0,
                    focus_away_seconds INTEGER NOT NULL DEFAULT 0,
                    review_json TEXT NOT NULL DEFAULT ''
                );
                CREATE TABLE IF NOT EXISTS public.user_jlpt_sessions (
                    exam_id TEXT PRIMARY KEY,
                    profile_id TEXT NOT NULL,
                    level TEXT NOT NULL,
                    mode TEXT NOT NULL,
                    focus_section TEXT NOT NULL DEFAULT '',
                    strict_mode INTEGER NOT NULL DEFAULT 0,
                    paper_json TEXT NOT NULL,
                    created_at_utc TEXT NOT NULL,
                    expires_at_utc TEXT NOT NULL
                );
                """;
            cmd.ExecuteNonQuery();
            _userPostgresReady = true;
        }
    }

    public static string NormalizePostgresConnectionString(string raw)
    {
        var trimmed = (raw ?? "").Trim();
        if (trimmed.Length == 0) return "";
        if (!trimmed.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase) &&
            !trimmed.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
        {
            return trimmed;
        }

        try
        {
            var uri = new Uri(trimmed);
            var userInfo = uri.UserInfo.Split(':', 2);
            var csb = new NpgsqlConnectionStringBuilder
            {
                Host = uri.Host,
                Port = uri.Port > 0 ? uri.Port : 5432,
                Database = uri.AbsolutePath.Trim('/'),
                Username = userInfo.Length > 0 ? Uri.UnescapeDataString(userInfo[0]) : "",
                Password = userInfo.Length > 1 ? Uri.UnescapeDataString(userInfo[1]) : "",
                SslMode = SslMode.Require,
                Timeout = 15,
                CommandTimeout = 15,
                TcpKeepAlive = true,
                ConnectionIdleLifetime = 60,
            };
            if (string.IsNullOrWhiteSpace(csb.Database)) csb.Database = "postgres";
            return csb.ConnectionString;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine($"[NihongoDatabase] Invalid PostgreSQL URI format ({ex.GetType().Name}). If your password contains special characters like #, @, or %, URL-encode them.");
            return trimmed;
        }
    }

    private static bool ProbePostgresWithRetry(string connStr, int maxAttempts, out string dbName)
    {
        dbName = "postgres";
        maxAttempts = Math.Clamp(maxAttempts, 1, 5);
        for (var attempt = 1; attempt <= maxAttempts; attempt++)
        {
            if (ProbePostgres(connStr, out dbName)) return true;
            if (attempt < maxAttempts)
                Thread.Sleep(attempt * 1000);
        }
        return false;
    }

    private static bool ProbePostgres(string connStr, out string dbName)
    {
        dbName = "postgres";
        string hostInfo = "unknown";
        try
        {
            var csb = new NpgsqlConnectionStringBuilder(connStr);
            hostInfo = $"{csb.Host}:{csb.Port}/{csb.Database}";
            if (csb.Timeout <= 0 || csb.Timeout > 15) csb.Timeout = 15;
            using var con = new NpgsqlConnection(csb.ConnectionString);
            con.Open();
            using var cmd = con.CreateCommand();
            cmd.CommandText = "SELECT current_database()";
            if (cmd.ExecuteScalar() is string name && name.Length > 0) dbName = name;
            Console.WriteLine($"[NihongoDatabase] Connected to Supabase PostgreSQL ({hostInfo}).");
            return true;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine($"[NihongoDatabase] PostgreSQL probe failed ({hostInfo}): {ex.Message}.");
            return false;
        }
    }

    public void InvalidateProfileCache(string profileId)
    {
        var prefix = profileId + "\0";
        foreach (var k in _userDocsCache.Keys)
            if (k.StartsWith(prefix, StringComparison.Ordinal))
                _userDocsCache.TryRemove(k, out _);
    }

    public DbConnection OpenCore()
    {
        if (_useSqlServer) return OpenSqlServer();
        var con = new SqliteConnection(new SqliteConnectionStringBuilder
        {
            DataSource = _openJlptSqlite!,
            Mode = SqliteOpenMode.ReadOnly,
        }.ToString());
        con.Open();
        return con;
    }

    public DbConnection OpenCatalog()
    {
        if (_useSqlServer) return OpenSqlServer();
        var con = new SqliteConnection(new SqliteConnectionStringBuilder
        {
            DataSource = _catalogSqlite!,
            Mode = SqliteOpenMode.ReadOnly,
        }.ToString());
        con.Open();
        return con;
    }

    public HealthResponse GetHealth() => CheckHealth(checkDb: false).Health;

    /// <summary>
    /// Returns service health. When <paramref name="checkDb"/> is true (e.g. GET /api/health?db=1 from a keepalive cron),
    /// runs a real lightweight SELECT 1 against the active user database (throttled to at most once every 4 minutes)
    /// to keep both Render and Supabase active without overloading the DB.
    /// </summary>
    public (HealthResponse Health, bool Healthy) CheckHealth(bool checkDb)
    {
        var (vocab, kanji, grammar) = GetCatalogCounts();

        if (!checkDb)
        {
            var connected = !_postgresConfigured || _usePostgres;
            var status = (_strictCloudPostgres && !_usePostgres) ? "degraded" : "ok";
            return (new HealthResponse(status, BackendName, DatabaseName, vocab, kanji, grammar, connected,
                _lastDbPingUtc == DateTimeOffset.MinValue ? null : _lastDbPingUtc), true);
        }

        var now = DateTimeOffset.UtcNow;
        var healthy = true;

        if (_postgresConfigured)
        {
            if (!_usePostgres)
            {
                healthy = TryReconnectPostgres(force: true);
            }
            else if (now - _lastDbPingUtc >= DbPingCacheTtl)
            {
                lock (_pgProbeLock)
                {
                    now = DateTimeOffset.UtcNow;
                    if (now - _lastDbPingUtc >= DbPingCacheTtl)
                    {
                        try
                        {
                            using var con = new NpgsqlConnection(_postgresConnectionString);
                            con.Open();
                            using var cmd = con.CreateCommand();
                            cmd.CommandText = "SELECT 1";
                            cmd.ExecuteScalar();
                            _lastDbPingUtc = now;
                            _lastDbPingOk = true;
                        }
                        catch (Exception ex)
                        {
                            Console.Error.WriteLine($"[NihongoDatabase] Keepalive DB ping failed: {ex.Message}");
                            _lastDbPingUtc = now;
                            _lastDbPingOk = false;
                        }
                    }
                }
                healthy = _lastDbPingOk;
            }
            else
            {
                healthy = _lastDbPingOk;
            }
        }
        else if (_useSqlServer)
        {
            try
            {
                using var con = OpenSqlServer();
                using var cmd = con.CreateCommand();
                cmd.CommandText = "SELECT 1";
                cmd.ExecuteScalar();
                _lastDbPingUtc = now;
                _lastDbPingOk = true;
            }
            catch
            {
                _lastDbPingOk = false;
                healthy = false;
            }
        }
        else
        {
            using var con = OpenUserSqlite();
            using var cmd = con.CreateCommand();
            cmd.CommandText = "SELECT 1";
            cmd.ExecuteScalar();
            _lastDbPingUtc = now;
            _lastDbPingOk = true;
        }

        var health = new HealthResponse(
            Status: healthy ? "ok" : "degraded",
            Backend: BackendName,
            DatabaseName: DatabaseName,
            VocabularyCount: vocab,
            KanjiCount: kanji,
            GrammarCount: grammar,
            DatabaseConnected: healthy,
            LastDbPingUtc: _lastDbPingUtc == DateTimeOffset.MinValue ? null : _lastDbPingUtc);

        return (health, healthy);
    }

    private (int Vocab, int Kanji, int Grammar) GetCatalogCounts()
    {
        if (_catalogCountsCache is { } cached) return cached;
        using var con = OpenCore();
        using var cmd = con.CreateCommand();
        cmd.CommandText = "SELECT (SELECT COUNT(*) FROM vocab), (SELECT COUNT(*) FROM kanji), (SELECT COUNT(*) FROM grammar)";
        using var r = cmd.ExecuteReader();
        int vocab = 0, kanji = 0, grammar = 0;
        if (r.Read())
        {
            vocab = Convert.ToInt32(r.GetValue(0));
            kanji = Convert.ToInt32(r.GetValue(1));
            grammar = Convert.ToInt32(r.GetValue(2));
        }
        _catalogCountsCache = (vocab, kanji, grammar);
        return (vocab, kanji, grammar);
    }

    public Dictionary<string, int> ReadLevelCounts(DbConnection con, string table)
    {
        if (_levelCountsCache.TryGetValue(table, out var cached)) return cached;
        var counts = Levels.ToDictionary(l => l, _ => 0, StringComparer.Ordinal);
        using var cmd = con.CreateCommand();
        cmd.CommandText = $"SELECT level, COUNT(*) FROM {table} GROUP BY level";
        using var r = cmd.ExecuteReader();
        while (r.Read())
            if (counts.ContainsKey(r.GetString(0))) counts[r.GetString(0)] = Convert.ToInt32(r.GetValue(1));
        _levelCountsCache[table] = counts;
        return counts;
    }

    public Dictionary<string, int> GetLevelCounts(string table)
    {
        if (_levelCountsCache.TryGetValue(table, out var cached)) return cached;
        using var con = OpenCore();
        return ReadLevelCounts(con, table);
    }

    public StaticLookupMaps GetLookupMaps()
    {
        if (_lookups is not null) return _lookups;
        lock (_lookupLock)
        {
            if (_lookups is not null) return _lookups;
            var hv = new Dictionary<string, string>(2600, StringComparer.Ordinal);
            var kvi = new Dictionary<string, string>(2600, StringComparer.Ordinal);
            var cvi = new Dictionary<string, (string, string)>(800, StringComparer.Ordinal);
            var vvi = new Dictionary<(string, string), string>(8000);
            var gvi = new Dictionary<string, (string MeaningVi, string NotesVi, IReadOnlyList<string> ExamplesVi)>(600, StringComparer.Ordinal);
            var klv = new Dictionary<string, string>(2600, StringComparer.Ordinal);
            var cmpBuckets = new Dictionary<string, List<(int Rank, int Len, string Word, string Id)>>(2600, StringComparer.Ordinal);
            var lexiconEntries = new List<VocabLexiconEntry>(8200);

            using (var cat = OpenCatalog())
            {
                using (var cmd = cat.CreateCommand())
                {
                    cmd.CommandText = "SELECT character, payload FROM hanviet";
                    using var r = cmd.ExecuteReader();
                    while (r.Read()) hv[r.GetString(0)] = ExtractHanViet(r.GetString(1));
                }
                using (var cmd = cat.CreateCommand())
                {
                    cmd.CommandText = "SELECT character, meaning_vi FROM kanji_vietnamese";
                    using var r = cmd.ExecuteReader();
                    while (r.Read()) kvi[r.GetString(0)] = r.GetString(1);
                }
                using (var cmd = cat.CreateCommand())
                {
                    cmd.CommandText = "SELECT character, name, meaning FROM component_vi";
                    using var r = cmd.ExecuteReader();
                    while (r.Read()) cvi[r.GetString(0)] = (r.GetString(1), r.GetString(2));
                }
                using (var cmd = cat.CreateCommand())
                {
                    cmd.CommandText = "SELECT word, reading, meaning_vi FROM vocab_vietnamese";
                    using var r = cmd.ExecuteReader();
                    while (r.Read()) vvi[(r.GetString(0), r.GetString(1))] = r.GetString(2);
                }
                using (var cmd = cat.CreateCommand())
                {
                    cmd.CommandText = "SELECT id, payload FROM grammar_vietnamese";
                    using var r = cmd.ExecuteReader();
                    while (r.Read()) gvi[r.GetString(0)] = ParseGrammarOverlay(r.GetString(1));
                }
                if (_useSqlServer) LoadCoreIndexMaps(cat, klv, cmpBuckets, lexiconEntries, hv, vvi, DataRoot);
            }
            if (!_useSqlServer)
            {
                using var core = OpenCore();
                LoadCoreIndexMaps(core, klv, cmpBuckets, lexiconEntries, hv, vvi, DataRoot);
            }

            var cmpIds = new Dictionary<string, string[]>(cmpBuckets.Count, StringComparer.Ordinal);
            foreach (var (ch, list) in cmpBuckets)
            {
                list.Sort((a, b) =>
                {
                    var c = a.Rank.CompareTo(b.Rank);
                    if (c != 0) return c;
                    c = a.Len.CompareTo(b.Len);
                    return c != 0 ? c : string.CompareOrdinal(a.Word, b.Word);
                });
                var take = Math.Min(12, list.Count);
                var ids = new string[take];
                for (var i = 0; i < take; i++) ids[i] = list[i].Id;
                cmpIds[ch] = ids;
            }

            var kanjiSearchNorm = new Dictionary<string, string>(klv.Count, StringComparer.Ordinal);
            foreach (var ch in klv.Keys)
            {
                var h = hv.GetValueOrDefault(ch, "");
                var v = kvi.GetValueOrDefault(ch, "");
                kanjiSearchNorm[ch] = NormalizeInput($"{h} {v}");
            }

            var grammarSearchNorm = new Dictionary<string, string>(gvi.Count, StringComparer.Ordinal);
            foreach (var (gid, ov) in gvi)
                grammarSearchNorm[gid] = NormalizeInput($"{ov.MeaningVi} {ov.NotesVi}");

            var vocabViSearchIndex = new List<(string Word, string NormVi)>(vvi.Count);
            var seenVocabWordVi = new HashSet<string>(StringComparer.Ordinal);
            foreach (var ((w, _), viText) in vvi)
            {
                if (string.IsNullOrWhiteSpace(viText)) continue;
                var normVi = NormalizeInput(viText);
                if (normVi.Length > 0 && seenVocabWordVi.Add($"{w}|{normVi}"))
                    vocabViSearchIndex.Add((w, normVi));
            }

            var annotator = JapaneseTextAnnotator.Build(lexiconEntries);
            var enrichment = LoadGrammarEnrichment();
            return _lookups = new StaticLookupMaps(
                hv, kvi, cvi, vvi, gvi, klv, cmpIds,
                kanjiSearchNorm, grammarSearchNorm, vocabViSearchIndex, annotator, enrichment);
        }
    }

    public HashSet<string> LoadStringSetDocument(string docKey, string arrayProperty)
    {
        var set = new HashSet<string>(StringComparer.Ordinal);
        var json = ReadUserDocumentJson(docKey);
        if (string.IsNullOrWhiteSpace(json)) return set;
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.TryGetProperty(arrayProperty, out var arr) && arr.ValueKind == JsonValueKind.Array)
                foreach (var el in arr.EnumerateArray())
                    if (el.GetString() is { Length: > 0 } s) set.Add(s);
        }
        catch { }
        return set;
    }

    public void SaveStringSetDocument(string docKey, string arrayProperty, HashSet<string> items)
    {
        var payload = JsonSerializer.Serialize(new Dictionary<string, object>
        {
            ["version"] = 1,
            [arrayProperty] = items.Order(StringComparer.Ordinal).ToArray(),
            ["updatedAt"] = DateTimeOffset.UtcNow,
        });
        SaveUserDocumentJson(docKey, payload);
    }

    public string? ReadUserDocumentJson(string docKey) => ReadUserDocumentJsonForProfile(ProfileId, docKey);

    public string? ReadUserDocumentJsonForProfile(string profileId, string docKey)
    {
        var cacheKey = $"{profileId}\0{docKey}";
        if (_userDocsCache.TryGetValue(cacheKey, out var cached)
            && (!_usePostgres || DateTimeOffset.UtcNow - cached.CachedAtUtc < PostgresDocCacheTtl))
        {
            return cached.Payload;
        }
        string? loaded = null;
        var dbReadOk = false;
        if (_useSqlServer)
        {
            try
            {
                using var con = OpenSqlServer();
                using var cmd = con.CreateCommand();
                cmd.CommandText = "SELECT payload_json FROM dbo.user_documents WHERE profile_id = @p AND document_key = @k";
                cmd.Parameters.AddWithValue("@p", profileId);
                cmd.Parameters.AddWithValue("@k", docKey);
                if (cmd.ExecuteScalar() is string s) loaded = s;
                dbReadOk = true;
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine($"[NihongoDatabase] Failed reading user document '{docKey}': {ex.Message}");
            }
        }
        else
        {
            try
            {
                using var con = OpenUserDb();
                using var cmd = con.CreateCommand();
                cmd.CommandText = "SELECT payload_json FROM user_documents WHERE profile_id = @p AND document_key = @k";
                cmd.AddParam("@p", profileId);
                cmd.AddParam("@k", docKey);
                if (cmd.ExecuteScalar() is string s) loaded = s;
                dbReadOk = true;
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine($"[NihongoDatabase] Failed reading user document '{docKey}': {ex.Message}");
            }
        }

        if (!dbReadOk)
        {
            // Transient DB error: return stale cached value if available instead of caching null and wiping client state
            return cached is not null ? cached.Payload : null;
        }

        if (loaded is null && string.Equals(profileId, _profileId, StringComparison.Ordinal))
        {
            var local = Path.Combine(_userDataDir, docKey + ".json");
            if (File.Exists(local)) loaded = File.ReadAllText(local);
        }
        _userDocsCache[cacheKey] = new(loaded, DateTimeOffset.UtcNow);
        return loaded;
    }

    public void SaveUserDocumentJson(string docKey, string payload) => SaveUserDocumentJsonForProfile(ProfileId, docKey, payload);

    public void SaveUserDocumentJsonForProfile(string profileId, string docKey, string payload)
    {
        var cacheKey = $"{profileId}\0{docKey}";
        _userDocsCache[cacheKey] = new(payload, DateTimeOffset.UtcNow);
        if (_useSqlServer)
        {
            using var con = OpenSqlServer();
            EnsureAuthSqlServerSchema(con);
            using var cmd = con.CreateCommand();
            cmd.CommandText = """
                MERGE dbo.user_documents AS t
                USING (SELECT @p AS profile_id, @k AS document_key) AS s
                ON t.profile_id = s.profile_id AND t.document_key = s.document_key
                WHEN MATCHED THEN UPDATE SET payload_json = @json, updated_at_utc = SYSUTCDATETIME()
                WHEN NOT MATCHED THEN INSERT (profile_id, document_key, payload_json, updated_at_utc) VALUES (@p, @k, @json, SYSUTCDATETIME());
                """;
            cmd.Parameters.AddWithValue("@p", profileId);
            cmd.Parameters.AddWithValue("@k", docKey);
            cmd.Parameters.AddWithValue("@json", payload);
            cmd.ExecuteNonQuery();
            return;
        }

        using (var con = OpenUserDb())
        {
            using var cmd = con.CreateCommand();
            cmd.CommandText = """
                INSERT INTO user_documents (profile_id, document_key, payload_json, updated_at_utc)
                VALUES (@p, @k, @json, @ts)
                ON CONFLICT(profile_id, document_key) DO UPDATE SET payload_json = excluded.payload_json, updated_at_utc = excluded.updated_at_utc;
                """;
            cmd.AddParam("@p", profileId);
            cmd.AddParam("@k", docKey);
            cmd.AddParam("@json", payload);
            cmd.AddParam("@ts", DateTimeOffset.UtcNow.ToString("O"));
            cmd.ExecuteNonQuery();
        }
    }

    // Shared static helpers
    public static string? NormalizeLevel(string? level)
    {
        var l = (level ?? "").Trim().ToUpperInvariant();
        return Levels.Contains(l) ? l : null;
    }

    public static string ShortMeaning(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return "";
        var first = raw.Trim().Split([';', '；'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).FirstOrDefault() ?? raw.Trim();
        return first.Length <= 38 ? first : first[..37].TrimEnd() + "…";
    }

    public static string NormalizeInput(string text)
    {
        var d = text.Trim().ToLowerInvariant().Replace('đ', 'd').Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(d.Length);
        foreach (var ch in d)
            if (CharUnicodeInfo.GetUnicodeCategory(ch) != UnicodeCategory.NonSpacingMark && ch is not ('-' or '\'' or '’'))
                sb.Append(ch);
        return sb.ToString().Normalize(NormalizationForm.FormC).Trim();
    }

    public static string ToHiragana(string text)
    {
        var sb = new StringBuilder(text.Length);
        foreach (var ch in text)
            sb.Append(ch is >= '\u30A1' and <= '\u30F6' ? (char)(ch - 0x60) : ch);
        return sb.ToString();
    }

    public static string ToKatakana(string text)
    {
        var sb = new StringBuilder(text.Length);
        foreach (var ch in text)
            sb.Append(ch is >= '\u3041' and <= '\u3096' ? (char)(ch + 0x60) : ch);
        return sb.ToString();
    }

    public static IReadOnlyList<string> ParseStringArray(string json)
    {
        try { return JsonSerializer.Deserialize<string[]>(json, JsonOpts) ?? []; }
        catch { return []; }
    }

    public static IReadOnlyList<ExampleResponse> ParseExamples(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.ValueKind != JsonValueKind.Array) return [];
            var list = new List<ExampleResponse>();
            foreach (var el in doc.RootElement.EnumerateArray())
            {
                var ja = el.TryGetProperty("ja", out var j) ? j.GetString() ?? "" : "";
                var en = el.TryGetProperty("en", out var e) ? e.GetString() ?? "" : "";
                if (ja.Length > 0) list.Add(new(ja, en));
            }
            return list;
        }
        catch { return []; }
    }

    public static int ScalarInt(DbConnection con, string sql, params (string Name, object? Value)[] parameters)
    {
        using var cmd = con.CreateCommand();
        cmd.CommandText = sql;
        foreach (var (name, value) in parameters) AddParam(cmd, name, value);
        return Convert.ToInt32(cmd.ExecuteScalar());
    }

    public static string ScalarString(DbConnection con, string sql, params (string Name, object? Value)[] parameters)
    {
        using var cmd = con.CreateCommand();
        cmd.CommandText = sql;
        foreach (var (name, value) in parameters) AddParam(cmd, name, value);
        return cmd.ExecuteScalar() as string ?? "";
    }

    public static void AddParam(DbCommand cmd, string name, object? value)
    {
        var p = cmd.CreateParameter();
        p.ParameterName = name;
        p.Value = value ?? DBNull.Value;
        cmd.Parameters.Add(p);
    }

    public static string Str(JsonElement el, string prop) =>
        el.TryGetProperty(prop, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() ?? "" : "";

    public static int ArrayLen(JsonElement el, string prop) =>
        el.TryGetProperty(prop, out var v) && v.ValueKind == JsonValueKind.Array ? v.GetArrayLength() : 0;

    private static void LoadCoreIndexMaps(
        DbConnection con,
        Dictionary<string, string> klv,
        Dictionary<string, List<(int Rank, int Len, string Word, string Id)>> cmpBuckets,
        List<VocabLexiconEntry> lexiconEntries,
        Dictionary<string, string> hvMap,
        Dictionary<(string Word, string Reading), string> vviMap,
        string dataRoot)
    {
        using (var cmd = con.CreateCommand())
        {
            cmd.CommandText = "SELECT character, level FROM kanji";
            using var r = cmd.ExecuteReader();
            while (r.Read()) klv[r.GetString(0)] = r.GetString(1);
        }
        using (var cmd = con.CreateCommand())
        {
            cmd.CommandText = "SELECT id, word, reading, level, meanings FROM vocab";
            using var r = cmd.ExecuteReader();
            var seenInWord = new HashSet<string>(StringComparer.Ordinal);
            while (r.Read())
            {
                var id = r.GetString(0);
                var word = r.GetString(1);
                var reading = r.IsDBNull(2) ? "" : r.GetString(2);
                var lv = r.IsDBNull(3) ? "N5" : r.GetString(3);
                var rank = lv switch { "N5" => 0, "N4" => 1, "N3" => 2, "N2" => 3, _ => 4 };

                if (reading.Length > 0 && JapaneseTextAnnotator.ContainsKanji(word))
                {
                    var vi = vviMap.GetValueOrDefault((word, reading), "");
                    if (string.IsNullOrWhiteSpace(vi) && !r.IsDBNull(4))
                        vi = string.Join("; ", ParseStringArray(r.GetString(4)).Take(2));
                    lexiconEntries.Add(new(id, word, reading, lv, rank, vi, ComposeHanVietFromMap(word, hvMap)));
                }

                if (word.Length <= 1) continue;
                seenInWord.Clear();
                foreach (var rune in word.EnumerateRunes())
                {
                    if (rune.Value is >= 0x4E00 and <= 0x9FFF)
                    {
                        var ch = rune.ToString();
                        if (!seenInWord.Add(ch) || word == ch) continue;
                        if (!cmpBuckets.TryGetValue(ch, out var bucket))
                            cmpBuckets[ch] = bucket = new List<(int, int, string, string)>(16);
                        bucket.Add((rank, word.Length, word, id));
                    }
                }
            }
        }
        // Also index Minna N5/N4 vocabulary so everyday words like 日本語 (にほんご), 日本 (にほん), 会社員 are annotated & hover-matched!
        var loadedMinnaSql = false;
        try
        {
            using var cmd = con.CreateCommand();
            cmd.CommandText = "SELECT id, word, reading, level, meaning_vi FROM dbo.minna_vocab_items";
            using var r = cmd.ExecuteReader();
            while (r.Read())
            {
                loadedMinnaSql = true;
                AddMinnaLexiconEntry(lexiconEntries, hvMap, r.GetString(0), r.GetString(1),
                    r.IsDBNull(2) ? "" : r.GetString(2), r.IsDBNull(3) ? "N5" : r.GetString(3), r.IsDBNull(4) ? "" : r.GetString(4));
            }
        }
        catch { }

        // In Cloud / SQLite mode (no SQL Server dbo.minna_vocab_items), read from data/VocabularyLessons/minna_1_50.json
        if (!loadedMinnaSql)
        {
            try
            {
                var minnaPath = Path.Combine(dataRoot, "VocabularyLessons", "minna_1_50.json");
                if (File.Exists(minnaPath))
                {
                    using var doc = JsonDocument.Parse(File.ReadAllText(minnaPath));
                    if (doc.RootElement.TryGetProperty("lessons", out var lessons) && lessons.ValueKind == JsonValueKind.Array)
                    {
                        foreach (var l in lessons.EnumerateArray())
                        {
                            if (!l.TryGetProperty("items", out var items) || items.ValueKind != JsonValueKind.Array) continue;
                            foreach (var it in items.EnumerateArray())
                            {
                                AddMinnaLexiconEntry(lexiconEntries, hvMap, Str(it, "id"), Str(it, "word"),
                                    Str(it, "reading"), Str(it, "level"), Str(it, "meaningVi"));
                            }
                        }
                    }
                }
            }
            catch { }
        }
    }

    private static void AddMinnaLexiconEntry(
        List<VocabLexiconEntry> lexiconEntries,
        Dictionary<string, string> hvMap,
        string id,
        string rawWord,
        string rawReading,
        string rawLevel,
        string rawVi)
    {
        var word = rawWord.Trim();
        var reading = rawReading.Trim();
        var lv = string.IsNullOrWhiteSpace(rawLevel) ? "N5" : rawLevel;
        var vi = rawVi.Trim();
        if (word.Length == 0 || reading.Length == 0 || word == reading) return;
        if (!JapaneseTextAnnotator.ContainsKanji(word)) return;
        if (word.Length > 10 || word.IndexOfAny(['（', '(', ' ', '　', '。', '、', '～', '~']) >= 0) return;
        var rank = lv switch { "N5" => 0, "N4" => 1, _ => 2 };
        lexiconEntries.Add(new(id, word, reading, lv, rank, vi, ComposeHanVietFromMap(word, hvMap)));
    }

    public IReadOnlyList<ExampleResponse> AnnotateExamples(
        IReadOnlyList<ExampleResponse> examples,
        StaticLookupMaps? maps = null,
        string? priorityWord = null,
        string? priorityReading = null)
    {
        if (examples.Count == 0) return examples;
        var annotator = (maps ?? GetLookupMaps()).Annotator;
        var outList = new ExampleResponse[examples.Count];
        for (var i = 0; i < examples.Count; i++)
        {
            var ex = examples[i];
            outList[i] = ex with { Ruby = annotator.Annotate(ex.Japanese, priorityWord, priorityReading) };
        }
        return outList;
    }

    public string ComposeHanViet(string word, StaticLookupMaps? maps = null)
    {
        if (string.IsNullOrWhiteSpace(word)) return "";
        maps ??= GetLookupMaps();
        return ComposeHanVietFromMap(word, maps.HanViet);
    }

    private static string ComposeHanVietFromMap(string word, Dictionary<string, string> hvMap)
    {
        List<string>? parts = null;
        foreach (var rune in word.EnumerateRunes())
        {
            if (rune.Value is (>= 0x4E00 and <= 0x9FFF) or (>= 0x3400 and <= 0x4DBF))
            {
                var partHv = hvMap.GetValueOrDefault(rune.ToString(), "");
                if (partHv.Length > 0 && partHv != "—")
                {
                    parts ??= new List<string>(4);
                    parts.Add(partHv.Split([',', '/'], StringSplitOptions.TrimEntries)[0]);
                }
            }
        }
        return parts is { Count: > 0 } ? string.Join(" ", parts) : "";
    }

    private static string ExtractHanViet(string payload)
    {
        if (string.IsNullOrWhiteSpace(payload)) return "—";
        try
        {
            using var doc = JsonDocument.Parse(payload);
            var r = doc.RootElement;
            if (r.TryGetProperty("classroom", out var cl) && cl.ValueKind == JsonValueKind.Object && cl.TryGetProperty("reading", out var cr) && !string.IsNullOrWhiteSpace(cr.GetString()))
                return cr.GetString()!;
            if (r.TryGetProperty("readings", out var arr) && arr.ValueKind == JsonValueKind.Array)
            {
                var list = arr.EnumerateArray().Select(x => x.GetString()).Where(s => !string.IsNullOrWhiteSpace(s)).ToArray();
                if (list.Length > 0) return string.Join(", ", list);
            }
        }
        catch { }
        return "—";
    }

    private Dictionary<string, GrammarEnrichmentEntry> LoadGrammarEnrichment()
    {
        var map = new Dictionary<string, GrammarEnrichmentEntry>(550, StringComparer.Ordinal);
        if (_useSqlServer)
        {
            try
            {
                using var con = OpenSqlServer();
                using var cmd = con.CreateCommand();
                cmd.CommandText = "IF OBJECT_ID(N'dbo.grammar_enrichment', N'U') IS NOT NULL SELECT id, complexity_tier, payload FROM dbo.grammar_enrichment";
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    var id = r.GetString(0);
                    var tier = r.GetString(1);
                    if (ParseEnrichmentEntry(r.GetString(2), tier) is { } entry)
                        map[id] = entry;
                }
                if (map.Count > 0) return map;
            }
            catch { }
        }

        var path = Path.Combine(DataRoot, "GrammarEnrichment", "openjlpt_enrichment.json");
        if (!File.Exists(path)) return map;
        try
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(path));
            var arr = doc.RootElement.ValueKind == JsonValueKind.Array ? doc.RootElement
                : doc.RootElement.TryGetProperty("entries", out var e) ? e : default;
            if (arr.ValueKind != JsonValueKind.Array) return map;
            foreach (var el in arr.EnumerateArray())
            {
                var id = Str(el, "id");
                if (id.Length == 0) continue;
                var tier = Str(el, "complexityTier");
                if (ParseEnrichmentEntry(el.GetRawText(), tier.Length > 0 ? tier : "simple") is { } entry)
                    map[id] = entry;
            }
        }
        catch { }
        return map;
    }

    private static GrammarEnrichmentEntry? ParseEnrichmentEntry(string payload, string defaultTier)
    {
        if (string.IsNullOrWhiteSpace(payload)) return null;
        try
        {
            using var doc = JsonDocument.Parse(payload);
            var r = doc.RootElement;
            var tier = Str(r, "complexityTier");
            if (tier.Length == 0) tier = defaultTier;

            var labels = r.TryGetProperty("existingLabels", out var el) && el.ValueKind == JsonValueKind.Array
                ? el.EnumerateArray().Select(x => x.GetString() ?? "").ToArray()
                : [];
            var vis = r.TryGetProperty("existingVi", out var ev) && ev.ValueKind == JsonValueKind.Array
                ? ev.EnumerateArray().Select(x => x.GetString() ?? "").ToArray()
                : [];

            var extras = new List<ExampleResponse>();
            if (r.TryGetProperty("extraExamples", out var exArr) && exArr.ValueKind == JsonValueKind.Array)
            {
                foreach (var ex in exArr.EnumerateArray())
                {
                    var ja = Str(ex, "ja");
                    if (ja.Length == 0) ja = Str(ex, "japanese");
                    var en = Str(ex, "en");
                    if (en.Length == 0) en = Str(ex, "english");
                    var vi = Str(ex, "vi");
                    if (vi.Length == 0) vi = Str(ex, "vietnamese");
                    var lbl = Str(ex, "label");
                    if (ja.Length > 0) extras.Add(new(ja, en, vi, null, lbl));
                }
            }
            return new(tier, labels, vis, extras);
        }
        catch { return null; }
    }

    private static (string MeaningVi, string NotesVi, IReadOnlyList<string> ExamplesVi) ParseGrammarOverlay(string payload)
    {
        if (string.IsNullOrWhiteSpace(payload)) return ("", "", []);
        try
        {
            using var doc = JsonDocument.Parse(payload);
            var r = doc.RootElement;
            var m = r.TryGetProperty("meaningVi", out var mv) ? mv.GetString() ?? "" : "";
            var n = r.TryGetProperty("notesVi", out var nv) ? nv.GetString() ?? "" : "";
            var ex = r.TryGetProperty("examplesVi", out var ev) && ev.ValueKind == JsonValueKind.Array
                ? ev.EnumerateArray().Select(x => x.GetString() ?? "").ToArray()
                : [];
            return (m, n, ex);
        }
        catch { return ("", "", []); }
    }

    private static bool ProbeSqlServer(string cs, out string dbName)
    {
        dbName = "NihongoDb";
        try
        {
            var b = new SqlConnectionStringBuilder(cs) { ConnectTimeout = 2 };
            dbName = string.IsNullOrWhiteSpace(b.InitialCatalog) ? "NihongoDb" : b.InitialCatalog;
            using var con = new SqlConnection(b.ToString());
            con.Open();
            using var cmd = con.CreateCommand();
            cmd.CommandTimeout = 2;
            cmd.CommandText = "SELECT CASE WHEN OBJECT_ID(N'dbo.vocab', N'U') IS NOT NULL AND EXISTS(SELECT 1 FROM dbo.vocab) THEN 1 ELSE 0 END";
            return Convert.ToInt32(cmd.ExecuteScalar()) == 1;
        }
        catch { return false; }
    }

    private static string ResolveDataRoot()
    {
        var envRoot = Environment.GetEnvironmentVariable("NIHONGO_DATA_ROOT");
        if (!string.IsNullOrWhiteSpace(envRoot) && Directory.Exists(envRoot)) return envRoot;
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var candidate = Path.Combine(dir.FullName, "data");
            if (Directory.Exists(Path.Combine(candidate, "Courses"))) return candidate;
        }
        return Path.Combine(AppContext.BaseDirectory, "data");
    }

    private static string? FindSqliteFile(string dataRoot, string folder, string fileName)
    {
        var inData = Path.Combine(dataRoot, "Resources", folder, fileName);
        if (File.Exists(inData)) return inData;
        return FindFile("Resources", folder, fileName) ?? FindFile("data", "Resources", folder, fileName);
    }

    private static string? FindFile(params string[] segments)
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var candidate = Path.Combine(new[] { dir.FullName }.Concat(segments).ToArray());
            if (File.Exists(candidate)) return candidate;
        }
        return null;
    }

    private sealed record CachedUserDoc(string? Payload, DateTimeOffset CachedAtUtc);
}
