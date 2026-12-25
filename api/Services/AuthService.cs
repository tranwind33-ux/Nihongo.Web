using System.Collections.Concurrent;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Nihongo.Api.Contracts;
using Nihongo.Api.Infrastructure;

namespace Nihongo.Api.Services;

/// <summary>
/// Manages learner account registration, PBKDF2 password verification, role-based access (admin/user),
/// rolling 30-day session tokens, and optional guest-to-account migration across Supabase PostgreSQL, SQL Server, and SQLite.
/// </summary>
public sealed partial class AuthService(NihongoDatabase db)
{
    private const int Pbkdf2Iterations = 100_000;
    private const int SaltBytes = 16;
    private const int KeyBytes = 32;
    private static readonly TimeSpan SessionLifetime = TimeSpan.FromDays(30);
    private static readonly TimeSpan SessionCacheTtl = TimeSpan.FromSeconds(30);

    private readonly ConcurrentDictionary<string, CachedSession> _sessionCache = new(StringComparer.Ordinal);

    [GeneratedRegex(@"^[a-zA-Z0-9._@-]{3,32}$")]
    private static partial Regex UsernameRegex();

    public static bool IsValidUsername(string? username) =>
        !string.IsNullOrWhiteSpace(username) && UsernameRegex().IsMatch(username.Trim());

    private static string ConfiguredAdminUsername()
    {
        var raw = Environment.GetEnvironmentVariable("NIHONGO_ADMIN_USERNAME");
        return string.IsNullOrWhiteSpace(raw) ? "admin" : raw.Trim().ToLowerInvariant();
    }

    /// <summary>
    /// Idempotently seeds the configured Admin account on startup when NIHONGO_ADMIN_PASSWORD is set,
    /// eliminating any public registration takeover window on cloud deployments.
    /// </summary>
    public void EnsureSeededAdmin()
    {
        var rawPass = Environment.GetEnvironmentVariable("NIHONGO_ADMIN_PASSWORD");
        if (string.IsNullOrWhiteSpace(rawPass) || rawPass.Length < 6) return;

        var adminUser = ConfiguredAdminUsername();
        if (!UsernameRegex().IsMatch(adminUser)) return;

        try
        {
            var now = DateTimeOffset.UtcNow;
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                db.EnsureAuthSqlServerSchema(con);
                using (var check = con.CreateCommand())
                {
                    check.CommandText = "SELECT COUNT(*) FROM dbo.users WHERE username_norm = @u";
                    check.Parameters.AddWithValue("@u", adminUser);
                    if (Convert.ToInt32(check.ExecuteScalar()) > 0)
                    {
                        using var promote = con.CreateCommand();
                        promote.CommandText = "UPDATE dbo.users SET role = N'admin' WHERE username_norm = @u AND role <> N'admin'";
                        promote.Parameters.AddWithValue("@u", adminUser);
                        promote.ExecuteNonQuery();
                        return;
                    }
                }
                using var ins = con.CreateCommand();
                ins.CommandText = """
                    INSERT INTO dbo.users (id, username, username_norm, display_name, password_hash, role, is_disabled, last_login_at_utc, created_at_utc)
                    VALUES (@id, @u, @un, @dn, @ph, N'admin', 0, NULL, @ts)
                    """;
                ins.Parameters.AddWithValue("@id", Guid.NewGuid().ToString("N"));
                ins.Parameters.AddWithValue("@u", adminUser);
                ins.Parameters.AddWithValue("@un", adminUser);
                ins.Parameters.AddWithValue("@dn", "Quản trị viên");
                ins.Parameters.AddWithValue("@ph", HashPassword(rawPass));
                ins.Parameters.AddWithValue("@ts", now.UtcDateTime);
                ins.ExecuteNonQuery();
            }
            else
            {
                using var con = db.OpenUserDb();
                using (var check = con.CreateCommand())
                {
                    check.CommandText = "SELECT COUNT(*) FROM users WHERE username_norm = @u";
                    check.AddParam("@u", adminUser);
                    if (Convert.ToInt32(check.ExecuteScalar()) > 0)
                    {
                        using var promote = con.CreateCommand();
                        promote.CommandText = "UPDATE users SET role = 'admin' WHERE username_norm = @u AND role <> 'admin'";
                        promote.AddParam("@u", adminUser);
                        promote.ExecuteNonQuery();
                        return;
                    }
                }
                using var ins = con.CreateCommand();
                ins.CommandText = """
                    INSERT INTO users (id, username, username_norm, display_name, password_hash, role, is_disabled, last_login_at_utc, created_at_utc)
                    VALUES (@id, @u, @un, @dn, @ph, 'admin', 0, NULL, @ts)
                    """;
                ins.AddParam("@id", Guid.NewGuid().ToString("N"));
                ins.AddParam("@u", adminUser);
                ins.AddParam("@un", adminUser);
                ins.AddParam("@dn", "Quản trị viên");
                ins.AddParam("@ph", HashPassword(rawPass));
                ins.AddParam("@ts", now.ToString("O"));
                ins.ExecuteNonQuery();
            }
            Console.WriteLine($"[AuthService] Seeded configured admin account '{adminUser}'.");
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine($"[AuthService] Failed to seed admin account: {ex.Message}");
        }
    }

    public (AuthSessionResponse? Session, string? Error) Register(RegisterRequest req)
    {
        var username = (req.Username ?? "").Trim();
        var password = req.Password ?? "";
        var displayName = string.IsNullOrWhiteSpace(req.DisplayName) ? username : req.DisplayName.Trim();

        if (!UsernameRegex().IsMatch(username))
            return (null, "Tên đăng nhập dài 3–32 ký tự, chỉ gồm chữ cái, số hoặc . _ @ -");
        if (password.Length < 6)
            return (null, "Mật khẩu cần tối thiểu 6 ký tự.");
        if (displayName.Length > 40)
            displayName = displayName[..40];

        var norm = username.ToLowerInvariant();
        var userId = Guid.NewGuid().ToString("N");
        var hash = HashPassword(password);
        var now = DateTimeOffset.UtcNow;
        var configuredAdmin = ConfiguredAdminUsername();
        var assignedRole = norm == configuredAdmin ? "admin" : "user";

        if (db.IsSqlServer)
        {
            using var con = db.OpenSqlServer();
            db.EnsureAuthSqlServerSchema(con);
            using (var check = con.CreateCommand())
            {
                check.CommandText = "SELECT COUNT(*) FROM dbo.users WHERE username_norm = @u";
                check.Parameters.AddWithValue("@u", norm);
                if (Convert.ToInt32(check.ExecuteScalar()) > 0)
                    return (null, "Tên đăng nhập này đã có người sử dụng.");
            }

            using (var ins = con.CreateCommand())
            {
                ins.CommandText = """
                    INSERT INTO dbo.users (id, username, username_norm, display_name, password_hash, role, is_disabled, last_login_at_utc, created_at_utc)
                    VALUES (@id, @u, @un, @dn, @ph, @role, 0, @ts, @ts)
                    """;
                ins.Parameters.AddWithValue("@id", userId);
                ins.Parameters.AddWithValue("@u", username);
                ins.Parameters.AddWithValue("@un", norm);
                ins.Parameters.AddWithValue("@dn", displayName);
                ins.Parameters.AddWithValue("@ph", hash);
                ins.Parameters.AddWithValue("@role", assignedRole);
                ins.Parameters.AddWithValue("@ts", now.UtcDateTime);
                ins.ExecuteNonQuery();
            }
        }
        else
        {
            using var con = db.OpenUserDb();
            using (var check = con.CreateCommand())
            {
                check.CommandText = "SELECT COUNT(*) FROM users WHERE username_norm = @u";
                check.AddParam("@u", norm);
                if (Convert.ToInt32(check.ExecuteScalar()) > 0)
                    return (null, "Tên đăng nhập này đã có người sử dụng.");
            }

            using (var ins = con.CreateCommand())
            {
                ins.CommandText = """
                    INSERT INTO users (id, username, username_norm, display_name, password_hash, role, is_disabled, last_login_at_utc, created_at_utc)
                    VALUES (@id, @u, @un, @dn, @ph, @role, 0, @ts, @ts)
                    """;
                ins.AddParam("@id", userId);
                ins.AddParam("@u", username);
                ins.AddParam("@un", norm);
                ins.AddParam("@dn", displayName);
                ins.AddParam("@ph", hash);
                ins.AddParam("@role", assignedRole);
                ins.AddParam("@ts", now.ToString("O"));
                ins.ExecuteNonQuery();
            }
        }

        if (req.ImportGuestData)
        {
            var sourceProfile = db.ProfileId;
            if (!sourceProfile.StartsWith("user:", StringComparison.Ordinal))
            {
                CopyGuestProgressToUser(sourceProfile, $"user:{userId}");
            }
        }

        var user = new AuthUserDto(userId, username, displayName, now, assignedRole);
        var token = CreateSession(user);
        return (new AuthSessionResponse(token, user), null);
    }

    public (AuthSessionResponse? Session, string? Error) Login(LoginRequest req)
    {
        var username = (req.Username ?? "").Trim();
        var password = req.Password ?? "";
        if (username.Length == 0 || password.Length == 0)
            return (null, "Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.");

        var norm = username.ToLowerInvariant();
        var now = DateTimeOffset.UtcNow;
        var configuredAdmin = ConfiguredAdminUsername();
        UserRow? row = null;

        if (db.IsSqlServer)
        {
            using var con = db.OpenSqlServer();
            db.EnsureAuthSqlServerSchema(con);
            using (var cmd = con.CreateCommand())
            {
                cmd.CommandText = "SELECT id, username, display_name, password_hash, role, is_disabled, created_at_utc FROM dbo.users WHERE username_norm = @u";
                cmd.Parameters.AddWithValue("@u", norm);
                using var r = cmd.ExecuteReader();
                if (r.Read())
                {
                    var created = new DateTimeOffset(DateTime.SpecifyKind(r.GetDateTime(6), DateTimeKind.Utc));
                    row = new(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetBoolean(5), created);
                }
            }
            if (row is null || !VerifyPassword(password, row.PasswordHash))
                return (null, "Sai tên đăng nhập hoặc mật khẩu.");
            if (row.IsDisabled)
                return (null, "Tài khoản này đang bị tạm khóa bởi quản trị viên.");

            var finalRole = row.Role;
            if (finalRole != "admin" && norm == configuredAdmin)
                finalRole = "admin";

            using (var upd = con.CreateCommand())
            {
                upd.CommandText = "UPDATE dbo.users SET last_login_at_utc = @ts, role = @role WHERE id = @id";
                upd.Parameters.AddWithValue("@ts", now.UtcDateTime);
                upd.Parameters.AddWithValue("@role", finalRole);
                upd.Parameters.AddWithValue("@id", row.Id);
                upd.ExecuteNonQuery();
            }
            row = row with { Role = finalRole };
        }
        else
        {
            using var con = db.OpenUserDb();
            using (var cmd = con.CreateCommand())
            {
                cmd.CommandText = "SELECT id, username, display_name, password_hash, role, is_disabled, created_at_utc FROM users WHERE username_norm = @u";
                cmd.AddParam("@u", norm);
                using var r = cmd.ExecuteReader();
                if (r.Read())
                {
                    var created = DateTimeOffset.TryParse(r.GetString(6), CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var dto)
                        ? dto : now;
                    row = new(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetInt32(5) != 0, created);
                }
            }
            if (row is null || !VerifyPassword(password, row.PasswordHash))
                return (null, "Sai tên đăng nhập hoặc mật khẩu.");
            if (row.IsDisabled)
                return (null, "Tài khoản này đang bị tạm khóa bởi quản trị viên.");

            var finalRole = row.Role;
            if (finalRole != "admin" && norm == configuredAdmin)
                finalRole = "admin";

            using (var upd = con.CreateCommand())
            {
                upd.CommandText = "UPDATE users SET last_login_at_utc = @ts, role = @role WHERE id = @id";
                upd.AddParam("@ts", now.ToString("O"));
                upd.AddParam("@role", finalRole);
                upd.AddParam("@id", row.Id);
                upd.ExecuteNonQuery();
            }
            row = row with { Role = finalRole };
        }

        var user = new AuthUserDto(row.Id, row.Username, row.DisplayName, row.CreatedAtUtc, row.Role);
        var token = CreateSession(user);
        return (new AuthSessionResponse(token, user), null);
    }

    public AuthUserDto? ValidateToken(string? rawToken)
    {
        if (string.IsNullOrWhiteSpace(rawToken)) return null;
        var tokenHash = Sha256Hex(rawToken.Trim());
        var now = DateTimeOffset.UtcNow;

        if (_sessionCache.TryGetValue(tokenHash, out var cached))
        {
            if (cached.ExpiresAtUtc > now) return cached.User;
            _sessionCache.TryRemove(tokenHash, out _);
            return null;
        }

        if (db.IsSqlServer)
        {
            try
            {
                using var con = db.OpenSqlServer();
                db.EnsureAuthSqlServerSchema(con);
                string uid, uname, dname, role;
                DateTimeOffset created, expires;
                using (var cmd = con.CreateCommand())
                {
                    cmd.CommandText = """
                        SELECT u.id, u.username, u.display_name, u.created_at_utc, u.role, u.is_disabled, s.expires_at_utc
                        FROM dbo.user_sessions s
                        JOIN dbo.users u ON u.id = s.user_id
                        WHERE s.token_hash = @h
                        """;
                    cmd.Parameters.AddWithValue("@h", tokenHash);
                    using var r = cmd.ExecuteReader();
                    if (!r.Read()) return null;
                    if (r.GetBoolean(5)) return null;
                    expires = new DateTimeOffset(DateTime.SpecifyKind(r.GetDateTime(6), DateTimeKind.Utc));
                    if (expires <= now) return null;
                    created = new DateTimeOffset(DateTime.SpecifyKind(r.GetDateTime(3), DateTimeKind.Utc));
                    uid = r.GetString(0);
                    uname = r.GetString(1);
                    dname = r.GetString(2);
                    role = r.GetString(4);
                }

                if (role != "admin" && uname.ToLowerInvariant() == ConfiguredAdminUsername())
                {
                    using var upd = con.CreateCommand();
                    upd.CommandText = "UPDATE dbo.users SET role = N'admin' WHERE id = @id";
                    upd.Parameters.AddWithValue("@id", uid);
                    upd.ExecuteNonQuery();
                    role = "admin";
                }

                var user = new AuthUserDto(uid, uname, dname, created, role);
                var cacheUntil = expires < now.Add(SessionCacheTtl) ? expires : now.Add(SessionCacheTtl);
                _sessionCache[tokenHash] = new(user, cacheUntil);
                return user;
            }
            catch { return null; }
        }
        else
        {
            try
            {
                using var con = db.OpenUserDb();
                string uid, uname, dname, role;
                DateTimeOffset created, expires;
                using (var cmd = con.CreateCommand())
                {
                    cmd.CommandText = """
                        SELECT u.id, u.username, u.display_name, u.created_at_utc, u.role, u.is_disabled, s.expires_at_utc
                        FROM user_sessions s
                        JOIN users u ON u.id = s.user_id
                        WHERE s.token_hash = @h
                        """;
                    cmd.AddParam("@h", tokenHash);
                    using var r = cmd.ExecuteReader();
                    if (!r.Read()) return null;
                    if (r.GetInt32(5) != 0) return null;
                    if (!DateTimeOffset.TryParse(r.GetString(6), CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out expires) || expires <= now)
                        return null;
                    created = DateTimeOffset.TryParse(r.GetString(3), CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var dto)
                        ? dto : now;
                    uid = r.GetString(0);
                    uname = r.GetString(1);
                    dname = r.GetString(2);
                    role = r.GetString(4);
                }

                if (role != "admin" && uname.ToLowerInvariant() == ConfiguredAdminUsername())
                {
                    using var upd = con.CreateCommand();
                    upd.CommandText = "UPDATE users SET role = 'admin' WHERE id = @id";
                    upd.AddParam("@id", uid);
                    upd.ExecuteNonQuery();
                    role = "admin";
                }

                var user = new AuthUserDto(uid, uname, dname, created, role);
                var cacheUntil = expires < now.Add(SessionCacheTtl) ? expires : now.Add(SessionCacheTtl);
                _sessionCache[tokenHash] = new(user, cacheUntil);
                return user;
            }
            catch { return null; }
        }
    }

    public void Logout(string? rawToken)
    {
        if (string.IsNullOrWhiteSpace(rawToken)) return;
        var tokenHash = Sha256Hex(rawToken.Trim());
        _sessionCache.TryRemove(tokenHash, out _);

        if (db.IsSqlServer)
        {
            try
            {
                using var con = db.OpenSqlServer();
                db.EnsureAuthSqlServerSchema(con);
                using var cmd = con.CreateCommand();
                cmd.CommandText = "DELETE FROM dbo.user_sessions WHERE token_hash = @h";
                cmd.Parameters.AddWithValue("@h", tokenHash);
                cmd.ExecuteNonQuery();
            }
            catch { }
        }
        else
        {
            try
            {
                using var con = db.OpenUserDb();
                using var cmd = con.CreateCommand();
                cmd.CommandText = "DELETE FROM user_sessions WHERE token_hash = @h";
                cmd.AddParam("@h", tokenHash);
                cmd.ExecuteNonQuery();
            }
            catch { }
        }
    }

    public void EvictUserSessionCache(string userId)
    {
        foreach (var kv in _sessionCache)
            if (kv.Value.User.Id == userId)
                _sessionCache.TryRemove(kv.Key, out _);
    }

    public int RevokeAllUserSessions(string userId)
    {
        EvictUserSessionCache(userId);
        if (db.IsSqlServer)
        {
            using var con = db.OpenSqlServer();
            db.EnsureAuthSqlServerSchema(con);
            using var cmd = con.CreateCommand();
            cmd.CommandText = "DELETE FROM dbo.user_sessions WHERE user_id = @u";
            cmd.Parameters.AddWithValue("@u", userId);
            return cmd.ExecuteNonQuery();
        }
        else
        {
            using var con = db.OpenUserDb();
            using var cmd = con.CreateCommand();
            cmd.CommandText = "DELETE FROM user_sessions WHERE user_id = @u";
            cmd.AddParam("@u", userId);
            return cmd.ExecuteNonQuery();
        }
    }

    public int PurgeExpiredSessions()
    {
        var now = DateTimeOffset.UtcNow;
        foreach (var kv in _sessionCache)
            if (kv.Value.ExpiresAtUtc <= now)
                _sessionCache.TryRemove(kv.Key, out _);

        if (db.IsSqlServer)
        {
            using var con = db.OpenSqlServer();
            db.EnsureAuthSqlServerSchema(con);
            using var cmd = con.CreateCommand();
            cmd.CommandText = "DELETE FROM dbo.user_sessions WHERE expires_at_utc <= @now";
            cmd.Parameters.AddWithValue("@now", now.UtcDateTime);
            return cmd.ExecuteNonQuery();
        }
        else
        {
            using var con = db.OpenUserDb();
            using var cmd = con.CreateCommand();
            cmd.CommandText = "DELETE FROM user_sessions WHERE expires_at_utc <= @now";
            cmd.AddParam("@now", now.ToString("O"));
            return cmd.ExecuteNonQuery();
        }
    }

    public static string HashPassword(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(SaltBytes);
        var key = Rfc2898DeriveBytes.Pbkdf2(password, salt, Pbkdf2Iterations, HashAlgorithmName.SHA256, KeyBytes);
        return $"v1${Convert.ToBase64String(salt)}${Convert.ToBase64String(key)}";
    }

    private string CreateSession(AuthUserDto user)
    {
        var rawBytes = RandomNumberGenerator.GetBytes(32);
        var rawToken = Convert.ToBase64String(rawBytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        var tokenHash = Sha256Hex(rawToken);
        var now = DateTimeOffset.UtcNow;
        var expires = now.Add(SessionLifetime);

        if (db.IsSqlServer)
        {
            using var con = db.OpenSqlServer();
            db.EnsureAuthSqlServerSchema(con);
            using var cmd = con.CreateCommand();
            cmd.CommandText = """
                INSERT INTO dbo.user_sessions (token_hash, user_id, created_at_utc, expires_at_utc)
                VALUES (@h, @u, @c, @e)
                """;
            cmd.Parameters.AddWithValue("@h", tokenHash);
            cmd.Parameters.AddWithValue("@u", user.Id);
            cmd.Parameters.AddWithValue("@c", now.UtcDateTime);
            cmd.Parameters.AddWithValue("@e", expires.UtcDateTime);
            cmd.ExecuteNonQuery();
        }
        else
        {
            using var con = db.OpenUserDb();
            using var cmd = con.CreateCommand();
            cmd.CommandText = """
                INSERT INTO user_sessions (token_hash, user_id, created_at_utc, expires_at_utc)
                VALUES (@h, @u, @c, @e)
                """;
            cmd.AddParam("@h", tokenHash);
            cmd.AddParam("@u", user.Id);
            cmd.AddParam("@c", now.ToString("O"));
            cmd.AddParam("@e", expires.ToString("O"));
            cmd.ExecuteNonQuery();
        }

        var cacheUntil = expires < now.Add(SessionCacheTtl) ? expires : now.Add(SessionCacheTtl);
        _sessionCache[tokenHash] = new(user, cacheUntil);
        return rawToken;
    }

    private void CopyGuestProgressToUser(string guestProfile, string targetProfileId)
    {
        foreach (var docKey in UserStateService.BackupDocumentKeys)
        {
            var raw = db.ReadUserDocumentJsonForProfile(guestProfile, docKey);
            if (!string.IsNullOrWhiteSpace(raw))
                db.SaveUserDocumentJsonForProfile(targetProfileId, docKey, raw);
        }

        try
        {
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                using var cmd = con.CreateCommand();
                cmd.CommandText = """
                    INSERT INTO dbo.user_weakness_items
                        (profile_id, item_key, topic, item_id, prompt, hint, answer, level,
                         correct_count, wrong_count, consecutive_wrongs, last_seen_at_utc, last_wrong_at_utc)
                    SELECT @dst, item_key, topic, item_id, prompt, hint, answer, level,
                           correct_count, wrong_count, consecutive_wrongs, last_seen_at_utc, last_wrong_at_utc
                    FROM dbo.user_weakness_items
                    WHERE profile_id = @src
                      AND NOT EXISTS (
                        SELECT 1 FROM dbo.user_weakness_items e WHERE e.profile_id = @dst AND e.item_key = dbo.user_weakness_items.item_key
                      );

                    INSERT INTO dbo.user_quiz_attempts
                        (id, profile_id, level, started_at_utc, completed_at_utc, correct, total)
                    SELECT NEWID(), @dst, level, started_at_utc, completed_at_utc, correct, total
                    FROM dbo.user_quiz_attempts
                    WHERE profile_id = @src;

                    INSERT INTO dbo.user_jlpt_exams
                        (id, profile_id, level, mode, total_score, max_score, pass_score, passed,
                         correct_count, total_questions, duration_seconds, sections_json, completed_at_utc)
                    SELECT REPLACE(CONVERT(NVARCHAR(36), NEWID()), '-', ''), @dst, level, mode, total_score, max_score, pass_score, passed,
                           correct_count, total_questions, duration_seconds, sections_json, completed_at_utc
                    FROM dbo.user_jlpt_exams
                    WHERE profile_id = @src;
                    """;
                cmd.Parameters.AddWithValue("@src", guestProfile);
                cmd.Parameters.AddWithValue("@dst", targetProfileId);
                cmd.ExecuteNonQuery();
            }
            else
            {
                var randIdSql = db.IsPostgres
                    ? "md5(random()::text || clock_timestamp()::text)"
                    : "lower(hex(randomblob(16)))";
                using var con = db.OpenUserDb();
                using (var cmd = con.CreateCommand())
                {
                    cmd.CommandText = """
                        INSERT INTO user_weakness_items
                            (profile_id, item_key, topic, item_id, prompt, hint, answer, level,
                             correct_count, wrong_count, consecutive_wrongs, last_seen_at_utc, last_wrong_at_utc)
                        SELECT @dst, item_key, topic, item_id, prompt, hint, answer, level,
                               correct_count, wrong_count, consecutive_wrongs, last_seen_at_utc, last_wrong_at_utc
                        FROM user_weakness_items
                        WHERE profile_id = @src
                        ON CONFLICT (profile_id, item_key) DO NOTHING
                        """;
                    cmd.AddParam("@src", guestProfile);
                    cmd.AddParam("@dst", targetProfileId);
                    cmd.ExecuteNonQuery();
                }
                using (var cmd = con.CreateCommand())
                {
                    cmd.CommandText = $"""
                        INSERT INTO user_quiz_attempts
                            (id, profile_id, level, started_at_utc, completed_at_utc, correct, total)
                        SELECT {randIdSql}, @dst, level, started_at_utc, completed_at_utc, correct, total
                        FROM user_quiz_attempts
                        WHERE profile_id = @src
                        """;
                    cmd.AddParam("@src", guestProfile);
                    cmd.AddParam("@dst", targetProfileId);
                    cmd.ExecuteNonQuery();
                }
                using (var cmd = con.CreateCommand())
                {
                    cmd.CommandText = $"""
                        INSERT INTO user_jlpt_exams
                            (id, profile_id, level, mode, total_score, max_score, pass_score, passed,
                             correct_count, total_questions, duration_seconds, sections_json, completed_at_utc)
                        SELECT {randIdSql}, @dst, level, mode, total_score, max_score, pass_score, passed,
                               correct_count, total_questions, duration_seconds, sections_json, completed_at_utc
                        FROM user_jlpt_exams
                        WHERE profile_id = @src
                        """;
                    cmd.AddParam("@src", guestProfile);
                    cmd.AddParam("@dst", targetProfileId);
                    cmd.ExecuteNonQuery();
                }
            }
        }
        catch { }
    }

    private static bool VerifyPassword(string password, string stored)
    {
        var parts = stored.Split('$');
        if (parts.Length != 3 || parts[0] != "v1") return false;
        try
        {
            var salt = Convert.FromBase64String(parts[1]);
            var expected = Convert.FromBase64String(parts[2]);
            var actual = Rfc2898DeriveBytes.Pbkdf2(password, salt, Pbkdf2Iterations, HashAlgorithmName.SHA256, expected.Length);
            return CryptographicOperations.FixedTimeEquals(actual, expected);
        }
        catch { return false; }
    }

    private static string Sha256Hex(string raw)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(raw));
        return Convert.ToHexString(bytes);
    }

    private sealed record UserRow(string Id, string Username, string DisplayName, string PasswordHash, string Role, bool IsDisabled, DateTimeOffset CreatedAtUtc);
    private sealed record CachedSession(AuthUserDto User, DateTimeOffset ExpiresAtUtc);
}
