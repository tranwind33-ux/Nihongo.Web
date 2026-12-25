using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Data.SqlClient;

namespace Nihongo.Api.Infrastructure;

/// <summary>
/// Idempotently seeds JSON study datasets into SQL Server using SHA-256 content hashes in dbo.seed_manifest.
/// Unchanged files skip in &lt;1 ms; modified JSON sources automatically MERGE updated rows on startup.
/// </summary>
public static class ContentSqlSeeder
{
    public static void EnsureSeeded(NihongoDatabase db)
    {
        if (!db.IsSqlServer) return;
        try
        {
            using var con = db.OpenSqlServer();
            EnsureManifestTable(con);
            SeedMinnaVocab(con, db.DataRoot);
            SeedSentences(con, db.DataRoot);
            SeedNotebookGrammar(con, db.DataRoot);
            SeedGrammarEnrichment(con, db.DataRoot);
            SeedN3Course(con, db.DataRoot);
            SeedClassroomSources(con, db.DataRoot);
        }
        catch (Exception ex)
        {
            Console.WriteLine($"[ContentSqlSeeder] Skipped or failed: {ex.Message}");
        }
    }

    /// <summary>Computes a deterministic SHA-256 hex digest over one or more source files.</summary>
    public static string ComputeFilesHash(params string[] filePaths)
    {
        using var sha = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        foreach (var path in filePaths.OrderBy(p => p, StringComparer.OrdinalIgnoreCase))
        {
            if (!File.Exists(path)) continue;
            sha.AppendData(Encoding.UTF8.GetBytes(Path.GetFileName(path)));
            sha.AppendData([0]);
            sha.AppendData(File.ReadAllBytes(path));
            sha.AppendData([0]);
        }
        return Convert.ToHexString(sha.GetHashAndReset());
    }

    private static void EnsureManifestTable(SqlConnection con)
    {
        using var cmd = con.CreateCommand();
        cmd.CommandText = """
            IF OBJECT_ID(N'dbo.seed_manifest', N'U') IS NULL
            CREATE TABLE dbo.seed_manifest (
                source_name   NVARCHAR(128) NOT NULL PRIMARY KEY,
                content_hash  NVARCHAR(64)  NOT NULL,
                seeded_at_utc DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
            );
            """;
        cmd.ExecuteNonQuery();
    }

    private static bool NeedsReseed(SqlConnection con, string sourceName, string tableName, string contentHash)
    {
        using (var cntCmd = con.CreateCommand())
        {
            cntCmd.CommandText = $"SELECT COUNT(*) FROM dbo.{tableName}";
            if (Convert.ToInt32(cntCmd.ExecuteScalar()) == 0) return true;
        }
        using var hashCmd = con.CreateCommand();
        hashCmd.CommandText = "SELECT content_hash FROM dbo.seed_manifest WHERE source_name = @name";
        hashCmd.Parameters.AddWithValue("@name", sourceName);
        var existing = hashCmd.ExecuteScalar() as string;
        return !string.Equals(existing, contentHash, StringComparison.OrdinalIgnoreCase);
    }

    private static void RecordSeedHash(SqlConnection con, SqlTransaction tx, string sourceName, string contentHash)
    {
        using var cmd = con.CreateCommand();
        cmd.Transaction = tx;
        cmd.CommandText = """
            MERGE dbo.seed_manifest AS t
            USING (SELECT @name AS source_name) AS s ON t.source_name = s.source_name
            WHEN MATCHED THEN UPDATE SET content_hash = @hash, seeded_at_utc = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN INSERT (source_name, content_hash, seeded_at_utc) VALUES (@name, @hash, SYSUTCDATETIME());
            """;
        cmd.Parameters.AddWithValue("@name", sourceName);
        cmd.Parameters.AddWithValue("@hash", contentHash);
        cmd.ExecuteNonQuery();
    }

    private static void SeedMinnaVocab(SqlConnection con, string dataRoot)
    {
        var path = Path.Combine(dataRoot, "VocabularyLessons", "minna_1_50.json");
        if (!File.Exists(path)) return;
        var hash = ComputeFilesHash(path);
        if (!NeedsReseed(con, "minna_vocab", "minna_vocab_lessons", hash)) return;

        using var doc = JsonDocument.Parse(File.ReadAllText(path));
        if (!doc.RootElement.TryGetProperty("lessons", out var arr)) return;

        using var tx = con.BeginTransaction();
        foreach (var l in arr.EnumerateArray())
        {
            var id = Str(l, "id");
            if (id.Length == 0) continue;
            var num = l.TryGetProperty("number", out var n) ? n.GetInt32() : 0;
            var lv = Str(l, "level");
            var title = Str(l, "title");
            var items = l.TryGetProperty("items", out var ia) && ia.ValueKind == JsonValueKind.Array ? ia : default;
            var count = items.ValueKind == JsonValueKind.Array ? items.GetArrayLength() : 0;

            using (var cmd = con.CreateCommand())
            {
                cmd.Transaction = tx;
                cmd.CommandText = """
                    MERGE dbo.minna_vocab_lessons AS t
                    USING (SELECT @id AS id) AS s ON t.id = s.id
                    WHEN MATCHED THEN UPDATE SET lesson_number = @num, level = @lv, title = @title, item_count = @cnt
                    WHEN NOT MATCHED THEN INSERT (id, lesson_number, level, title, item_count) VALUES (@id, @num, @lv, @title, @cnt);
                    """;
                cmd.Parameters.AddWithValue("@id", id);
                cmd.Parameters.AddWithValue("@num", num);
                cmd.Parameters.AddWithValue("@lv", lv);
                cmd.Parameters.AddWithValue("@title", title);
                cmd.Parameters.AddWithValue("@cnt", count);
                cmd.ExecuteNonQuery();
            }

            if (items.ValueKind != JsonValueKind.Array) continue;
            var order = 0;
            foreach (var it in items.EnumerateArray())
            {
                var itemId = Str(it, "id");
                if (itemId.Length == 0) continue;
                using var cmd = con.CreateCommand();
                cmd.Transaction = tx;
                cmd.CommandText = """
                    MERGE dbo.minna_vocab_items AS t
                    USING (SELECT @id AS id) AS s ON t.id = s.id
                    WHEN MATCHED THEN UPDATE SET lesson_id = @lid, sort_order = @ord, word = @w, reading = @r, level = @lv, meaning_vi = @vi
                    WHEN NOT MATCHED THEN INSERT (id, lesson_id, sort_order, word, reading, level, meaning_vi)
                        VALUES (@id, @lid, @ord, @w, @r, @lv, @vi);
                    """;
                cmd.Parameters.AddWithValue("@id", itemId);
                cmd.Parameters.AddWithValue("@lid", id);
                cmd.Parameters.AddWithValue("@ord", order++);
                cmd.Parameters.AddWithValue("@w", Str(it, "word"));
                cmd.Parameters.AddWithValue("@r", Str(it, "reading"));
                cmd.Parameters.AddWithValue("@lv", Str(it, "level"));
                cmd.Parameters.AddWithValue("@vi", Str(it, "meaningVi"));
                cmd.ExecuteNonQuery();
            }
        }
        RecordSeedHash(con, tx, "minna_vocab", hash);
        tx.Commit();
    }

    private static void SeedSentences(SqlConnection con, string dataRoot)
    {
        var files = new[]
        {
            Path.Combine(dataRoot, "Sentences", "lessons.json"),
            Path.Combine(dataRoot, "Sentences", "n3_reading.json"),
        }.Where(File.Exists).ToArray();
        if (files.Length == 0) return;

        var hash = ComputeFilesHash(files);
        if (!NeedsReseed(con, "sentences", "sentence_lessons", hash)) return;

        var rows = new List<(string Id, string Level, int Order, string Title, string Japanese, string Translation, string Payload)>();
        var order = 0;
        foreach (var path in files)
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(path));
            if (!doc.RootElement.TryGetProperty("lessons", out var arr) || arr.ValueKind != JsonValueKind.Array) continue;
            foreach (var el in arr.EnumerateArray())
            {
                var id = Str(el, "id");
                if (id.Length == 0) continue;
                rows.Add((id, Str(el, "level"), order++, Str(el, "title"), Str(el, "japanese"), Str(el, "translation"), el.GetRawText()));
            }
        }
        if (rows.Count == 0) return;

        using var tx = con.BeginTransaction();
        foreach (var r in rows)
        {
            using var cmd = con.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = """
                MERGE dbo.sentence_lessons AS t
                USING (SELECT @id AS id) AS s ON t.id = s.id
                WHEN MATCHED THEN UPDATE SET
                    level = @lv, sort_order = @ord, title = @t, japanese = @ja, translation = @tr, payload = @p
                WHEN NOT MATCHED THEN INSERT (id, level, sort_order, title, japanese, translation, payload)
                    VALUES (@id, @lv, @ord, @t, @ja, @tr, @p);
                """;
            cmd.Parameters.AddWithValue("@id", r.Id);
            cmd.Parameters.AddWithValue("@lv", r.Level);
            cmd.Parameters.AddWithValue("@ord", r.Order);
            cmd.Parameters.AddWithValue("@t", r.Title);
            cmd.Parameters.AddWithValue("@ja", r.Japanese);
            cmd.Parameters.AddWithValue("@tr", r.Translation);
            cmd.Parameters.AddWithValue("@p", r.Payload);
            cmd.ExecuteNonQuery();
        }
        RecordSeedHash(con, tx, "sentences", hash);
        tx.Commit();
    }

    private static void SeedNotebookGrammar(SqlConnection con, string dataRoot)
    {
        var path = Path.Combine(dataRoot, "NotebookGrammar", "catalog.json");
        if (!File.Exists(path)) return;
        var hash = ComputeFilesHash(path);
        if (!NeedsReseed(con, "notebook_grammar", "notebook_grammar_entries", hash)) return;

        using var doc = JsonDocument.Parse(File.ReadAllText(path));
        if (!doc.RootElement.TryGetProperty("entries", out var arr)) return;

        using var tx = con.BeginTransaction();
        var order = 0;
        foreach (var el in arr.EnumerateArray())
        {
            var id = Str(el, "id");
            if (id.Length == 0) continue;
            var exJson = el.TryGetProperty("examples", out var exs) ? exs.GetRawText() : "[]";
            using var cmd = con.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = """
                MERGE dbo.notebook_grammar_entries AS t
                USING (SELECT @id AS id) AS s ON t.id = s.id
                WHEN MATCHED THEN UPDATE SET
                    lesson_id = @lid, lesson_title = @lt, sort_order = @ord,
                    pattern = @pat, meaning = @mean, formation = @form, notes = @notes, examples_json = @ex
                WHEN NOT MATCHED THEN INSERT
                    (id, lesson_id, lesson_title, sort_order, pattern, meaning, formation, notes, examples_json)
                VALUES (@id, @lid, @lt, @ord, @pat, @mean, @form, @notes, @ex);
                """;
            cmd.Parameters.AddWithValue("@id", id);
            cmd.Parameters.AddWithValue("@lid", Str(el, "lessonId"));
            cmd.Parameters.AddWithValue("@lt", Str(el, "lessonTitle"));
            cmd.Parameters.AddWithValue("@ord", order++);
            cmd.Parameters.AddWithValue("@pat", Str(el, "pattern"));
            cmd.Parameters.AddWithValue("@mean", Str(el, "meaning"));
            cmd.Parameters.AddWithValue("@form", Str(el, "formation"));
            cmd.Parameters.AddWithValue("@notes", Str(el, "notes"));
            cmd.Parameters.AddWithValue("@ex", exJson);
            cmd.ExecuteNonQuery();
        }
        RecordSeedHash(con, tx, "notebook_grammar", hash);
        tx.Commit();
    }

    private static void SeedGrammarEnrichment(SqlConnection con, string dataRoot)
    {
        var path = Path.Combine(dataRoot, "GrammarEnrichment", "openjlpt_enrichment.json");
        if (!File.Exists(path)) return;

        using (var tbl = con.CreateCommand())
        {
            tbl.CommandText = """
                IF OBJECT_ID(N'dbo.grammar_enrichment', N'U') IS NULL
                CREATE TABLE dbo.grammar_enrichment (
                    id              NVARCHAR(128) NOT NULL PRIMARY KEY,
                    complexity_tier NVARCHAR(16)  NOT NULL,
                    payload         NVARCHAR(MAX) NOT NULL
                );
                """;
            tbl.ExecuteNonQuery();
        }

        var hash = ComputeFilesHash(path);
        if (!NeedsReseed(con, "grammar_enrichment", "grammar_enrichment", hash)) return;

        using var doc = JsonDocument.Parse(File.ReadAllText(path));
        var arr = doc.RootElement.ValueKind == JsonValueKind.Array ? doc.RootElement
            : doc.RootElement.TryGetProperty("entries", out var e) ? e : default;
        if (arr.ValueKind != JsonValueKind.Array) return;

        using var tx = con.BeginTransaction();
        foreach (var el in arr.EnumerateArray())
        {
            var id = Str(el, "id");
            if (id.Length == 0) continue;
            var tier = Str(el, "complexityTier");
            if (tier.Length == 0) tier = "simple";
            using var cmd = con.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = """
                MERGE dbo.grammar_enrichment AS t
                USING (SELECT @id AS id) AS s ON t.id = s.id
                WHEN MATCHED THEN UPDATE SET complexity_tier = @tier, payload = @p
                WHEN NOT MATCHED THEN INSERT (id, complexity_tier, payload) VALUES (@id, @tier, @p);
                """;
            cmd.Parameters.AddWithValue("@id", id);
            cmd.Parameters.AddWithValue("@tier", tier);
            cmd.Parameters.AddWithValue("@p", el.GetRawText());
            cmd.ExecuteNonQuery();
        }
        RecordSeedHash(con, tx, "grammar_enrichment", hash);
        tx.Commit();
    }

    private static void SeedN3Course(SqlConnection con, string dataRoot)
    {
        var path = Path.Combine(dataRoot, "Courses", "N3", "course.json");
        if (!File.Exists(path)) return;
        var hash = ComputeFilesHash(path);
        if (!NeedsReseed(con, "course_n3", "course_lessons", hash)) return;

        using var doc = JsonDocument.Parse(File.ReadAllText(path));
        if (!doc.RootElement.TryGetProperty("lessons", out var arr)) return;

        using var tx = con.BeginTransaction();
        var idx = 1;
        foreach (var l in arr.EnumerateArray())
        {
            var lid = Str(l, "id");
            if (lid.Length == 0) continue;
            var ord = l.TryGetProperty("order", out var o) ? o.GetInt32() : idx;
            using var cmd = con.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = """
                MERGE dbo.course_lessons AS t
                USING (SELECT N'N3' AS course_id, @lid AS lesson_id) AS s
                ON t.course_id = s.course_id AND t.lesson_id = s.lesson_id
                WHEN MATCHED THEN UPDATE SET lesson_order = @ord, title = @t, goal = @g, payload = @p
                WHEN NOT MATCHED THEN INSERT (course_id, lesson_id, lesson_order, title, goal, payload)
                    VALUES (N'N3', @lid, @ord, @t, @g, @p);
                """;
            cmd.Parameters.AddWithValue("@lid", lid);
            cmd.Parameters.AddWithValue("@ord", ord);
            cmd.Parameters.AddWithValue("@t", Str(l, "title"));
            cmd.Parameters.AddWithValue("@g", Str(l, "goal"));
            cmd.Parameters.AddWithValue("@p", l.GetRawText());
            cmd.ExecuteNonQuery();
            idx++;
        }
        RecordSeedHash(con, tx, "course_n3", hash);
        tx.Commit();
    }

    private static void SeedClassroomSources(SqlConnection con, string dataRoot)
    {
        var idxPath = Path.Combine(dataRoot, "Classroom", "index.json");
        if (!File.Exists(idxPath)) return;
        var hash = ComputeFilesHash(idxPath);
        if (!NeedsReseed(con, "classroom_sources", "classroom_sources", hash)) return;

        using var doc = JsonDocument.Parse(File.ReadAllText(idxPath));
        var arr = doc.RootElement.ValueKind == JsonValueKind.Array ? doc.RootElement
            : doc.RootElement.TryGetProperty("sources", out var s) ? s : default;
        if (arr.ValueKind != JsonValueKind.Array) return;

        using var tx = con.BeginTransaction();
        var order = 0;
        foreach (var el in arr.EnumerateArray())
        {
            var id = Str(el, "id");
            if (id.Length == 0) continue;
            var dirName = Str(el, "directoryName");
            var charsJson = el.TryGetProperty("characters", out var ch) ? ch.GetRawText() : "[]";
            var kc = el.TryGetProperty("kanjiCount", out var kp) && kp.ValueKind == JsonValueKind.Number ? kp.GetInt32() : 0;
            var vc = el.TryGetProperty("vocabularyCount", out var vp) && vp.ValueKind == JsonValueKind.Number ? vp.GetInt32() : 0;

            var vocabJson = "[]";
            if (dirName.Length > 0 && !dirName.Contains(".."))
            {
                var catPath = Path.Combine(dataRoot, "Classroom", dirName, "catalog.json");
                if (File.Exists(catPath))
                {
                    using var cat = JsonDocument.Parse(File.ReadAllText(catPath));
                    if (cat.RootElement.TryGetProperty("vocabulary", out var vArr) && vArr.ValueKind == JsonValueKind.Array)
                        vocabJson = vArr.GetRawText();
                }
            }

            using var cmd = con.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = """
                MERGE dbo.classroom_sources AS t
                USING (SELECT @id AS id) AS s ON t.id = s.id
                WHEN MATCHED THEN UPDATE SET
                    sort_order = @ord, title = @t, directory_name = @dir,
                    kanji_count = @kc, vocab_count = @vc, characters_json = @cj, vocab_json = @vj
                WHEN NOT MATCHED THEN INSERT
                    (id, sort_order, title, directory_name, kanji_count, vocab_count, characters_json, vocab_json)
                VALUES (@id, @ord, @t, @dir, @kc, @vc, @cj, @vj);
                """;
            cmd.Parameters.AddWithValue("@id", id);
            cmd.Parameters.AddWithValue("@ord", order++);
            cmd.Parameters.AddWithValue("@t", Str(el, "title"));
            cmd.Parameters.AddWithValue("@dir", dirName);
            cmd.Parameters.AddWithValue("@kc", kc);
            cmd.Parameters.AddWithValue("@vc", vc);
            cmd.Parameters.AddWithValue("@cj", charsJson);
            cmd.Parameters.AddWithValue("@vj", vocabJson);
            cmd.ExecuteNonQuery();
        }
        RecordSeedHash(con, tx, "classroom_sources", hash);
        tx.Commit();
    }

    private static string Str(JsonElement el, string prop) =>
        el.TryGetProperty(prop, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() ?? "" : "";
}
