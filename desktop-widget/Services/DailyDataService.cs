using System.Globalization;
using System.IO;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using Nihongo.DailyWidget.Models;

namespace Nihongo.DailyWidget.Services;

/// <summary>
/// Loads today's 10 Kanji + 10 Vocabulary practice deck directly from SQL Server NihongoDb
/// and writes remembered progress straight back to dbo.user_documents so Desktop &amp; Web stay in sync.
/// </summary>
public sealed class DailyDataService
{
    public const string DefaultConnectionString =
        @"Server=(localdb)\MSSQLLocalDB;Database=NihongoDb;Trusted_Connection=True;TrustServerCertificate=True;Connect Timeout=3;";
    private const string ProfileId = "default";

    private readonly string _connectionString;
    private readonly string _prefsPath;

    public DailyDataService(string? connectionString = null)
    {
        var env = Environment.GetEnvironmentVariable("NIHONGO_SQLSERVER_CONNECTION");
        _connectionString = !string.IsNullOrWhiteSpace(connectionString)
            ? connectionString
            : !string.IsNullOrWhiteSpace(env) ? env : DefaultConnectionString;

        var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "NihongoDaily10");
        Directory.CreateDirectory(dir);
        _prefsPath = Path.Combine(dir, "prefs.json");
    }

    public DailyWidgetPrefs LoadPrefs()
    {
        try
        {
            if (File.Exists(_prefsPath))
            {
                var p = JsonSerializer.Deserialize<DailyWidgetPrefs>(File.ReadAllText(_prefsPath));
                if (p is not null)
                {
                    var today = DateOnly.FromDateTime(DateTime.Now).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                    if (!string.Equals(p.LastDateKey, today, StringComparison.Ordinal))
                    {
                        p.LastDateKey = today;
                        p.BatchOffset = 0;
                    }
                    return p;
                }
            }
        }
        catch { }
        return new DailyWidgetPrefs { LastDateKey = DateOnly.FromDateTime(DateTime.Now).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) };
    }

    public void SavePrefs(DailyWidgetPrefs prefs)
    {
        try
        {
            var json = JsonSerializer.Serialize(prefs, new JsonSerializerOptions { WriteIndented = true });
            File.WriteAllText(_prefsPath, json);
        }
        catch { }
    }

    public DailyDeck LoadDailyDeck(string level, int batchOffset, DailyWidgetPrefs prefs)
    {
        var lv = NormalizeLevel(level);
        var todayKey = DateOnly.FromDateTime(DateTime.Now).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var seed = ComputeSeed($"{todayKey}|{lv}|{batchOffset}");

        using var con = new SqlConnection(_connectionString);
        con.Open();

        var hanVietMap = LoadHanVietMap(con);
        var kanjiViMap = LoadKanjiViMap(con);
        var vocabViMap = LoadVocabViMap(con);

        var rememberedKanji = LoadKanjiRemembered(con);
        var rememberedVocab = LoadVocabRemembered(con);

        var kanji = PickDailyKanji(con, lv, seed, rememberedKanji, hanVietMap, kanjiViMap, vocabViMap);
        var vocab = PickDailyVocab(con, lv, seed ^ 0x5A3C9E1F, rememberedVocab, hanVietMap, vocabViMap);

        return new DailyDeck(todayKey, lv, batchOffset, true, prefs.StreakDays, kanji, vocab);
    }

    public bool ToggleKanjiRemembered(string character)
    {
        using var con = new SqlConnection(_connectionString);
        con.Open();
        var set = LoadKanjiRemembered(con);
        var nowRemembered = !set.Remove(character) && set.Add(character);
        var payload = JsonSerializer.Serialize(new Dictionary<string, object>
        {
            ["version"] = 1,
            ["rememberedKanji"] = set.Order(StringComparer.Ordinal).ToArray(),
            ["updatedAt"] = DateTimeOffset.UtcNow,
        });
        SaveUserDoc(con, "kanji-progress", payload);
        return nowRemembered;
    }

    public bool ToggleVocabRemembered(string vocabId)
    {
        using var con = new SqlConnection(_connectionString);
        con.Open();
        var set = LoadVocabRemembered(con);
        var nowRemembered = !set.Remove(vocabId) && set.Add(vocabId);
        var payload = JsonSerializer.Serialize(set.Order(StringComparer.Ordinal).ToArray());
        SaveUserDoc(con, "vocab-remembered", payload);
        return nowRemembered;
    }

    public int RecordDailyGoalCompleted(DailyWidgetPrefs prefs)
    {
        var today = DateOnly.FromDateTime(DateTime.Now);
        var todayKey = today.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        if (string.Equals(prefs.LastCompletedDate, todayKey, StringComparison.Ordinal))
            return Math.Max(1, prefs.StreakDays);

        if (DateOnly.TryParseExact(prefs.LastCompletedDate, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var prev)
            && prev.AddDays(1) == today)
        {
            prefs.StreakDays = Math.Max(1, prefs.StreakDays + 1);
        }
        else
        {
            prefs.StreakDays = 1;
        }
        prefs.LastCompletedDate = todayKey;
        SavePrefs(prefs);
        return prefs.StreakDays;
    }

    public static List<DailyQuizQuestion> BuildDailyQuiz(DailyDeck deck, int extraSeed = 0)
    {
        var rng = new Random(ComputeSeed($"{deck.DateKey}|{deck.Level}|{deck.BatchOffset}|quiz|{extraSeed}"));
        var questions = new List<DailyQuizQuestion>(10);

        var kanjiPool = deck.Kanji.Where(k => !string.IsNullOrWhiteSpace(k.MeaningVi)).ToList();
        var vocabPool = deck.Vocabulary.Where(v => !string.IsNullOrWhiteSpace(v.MeaningVi)).ToList();

        // 5 Kanji questions + 5 Vocabulary questions (or fill up to 10 from available pool)
        var pickedKanji = kanjiPool.OrderBy(_ => rng.Next()).Take(5).ToList();
        var pickedVocab = vocabPool.OrderBy(_ => rng.Next()).Take(10 - pickedKanji.Count).ToList();

        foreach (var k in pickedKanji)
        {
            var correct = $"{k.HanViet} · {ShortMeaning(k.MeaningVi)}";
            var distractors = kanjiPool
                .Where(o => o.Character != k.Character)
                .Select(o => $"{o.HanViet} · {ShortMeaning(o.MeaningVi)}")
                .Distinct(StringComparer.Ordinal)
                .OrderBy(_ => rng.Next())
                .Take(3)
                .ToList();
            if (distractors.Count < 3) continue;
            var opts = distractors.Append(correct).OrderBy(_ => rng.Next()).ToArray();
            var speak = !string.IsNullOrWhiteSpace(k.Kunyomi) ? k.Kunyomi.Split('·')[0].Trim()
                : !string.IsNullOrWhiteSpace(k.Onyomi) ? k.Onyomi.Split('·')[0].Trim() : k.Character;
            questions.Add(new("Kanji", k.Character, $"{k.Level} · {k.Strokes} nét", speak, correct, opts));
        }

        foreach (var v in pickedVocab)
        {
            var correct = ShortMeaning(v.MeaningVi);
            var distractors = vocabPool
                .Where(o => o.Id != v.Id)
                .Select(o => ShortMeaning(o.MeaningVi))
                .Where(m => !string.Equals(m, correct, StringComparison.OrdinalIgnoreCase))
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .OrderBy(_ => rng.Next())
                .Take(3)
                .ToList();
            if (distractors.Count < 3) continue;
            var opts = distractors.Append(correct).OrderBy(_ => rng.Next()).ToArray();
            var sub = v.Reading != v.Word ? v.Reading : v.Romaji;
            questions.Add(new("Từ vựng", v.Word, sub, string.IsNullOrWhiteSpace(v.Reading) ? v.Word : v.Reading, correct, opts));
        }

        return questions.OrderBy(_ => rng.Next()).Take(10).ToList();
    }

    private static List<DailyKanjiItem> PickDailyKanji(
        SqlConnection con,
        string level,
        int seed,
        HashSet<string> remembered,
        Dictionary<string, string> hvMap,
        Dictionary<string, string> kviMap,
        Dictionary<(string Word, string Reading), string> vviMap)
    {
        var all = new List<(string Ch, string Lv, int Strokes, string Rad, string On, string Kun, string En)>(400);
        using (var cmd = con.CreateCommand())
        {
            cmd.CommandText = "SELECT character, level, ISNULL(strokes, 0), ISNULL(radical, N''), ISNULL(onyomi, N'[]'), ISNULL(kunyomi, N'[]'), ISNULL(meanings, N'[]') FROM dbo.kanji WHERE level = @lv ORDER BY character";
            cmd.Parameters.AddWithValue("@lv", level);
            using var r = cmd.ExecuteReader();
            while (r.Read())
            {
                all.Add((r.GetString(0), r.GetString(1), r.GetInt32(2), r.GetString(3),
                    string.Join(" · ", ParseStringArray(r.GetString(4)).Take(3)),
                    string.Join(" · ", ParseStringArray(r.GetString(5)).Take(3)),
                    string.Join("; ", ParseStringArray(r.GetString(6)).Take(2))));
            }
        }

        var rng = new Random(seed);
        // Prioritize unremembered kanji first, then shuffle deterministically for today
        var ordered = all
            .OrderBy(k => remembered.Contains(k.Ch) ? 1 : 0)
            .ThenBy(_ => rng.Next())
            .Take(10)
            .ToList();

        var result = new List<DailyKanjiItem>(ordered.Count);
        foreach (var k in ordered)
        {
            var hv = hvMap.GetValueOrDefault(k.Ch, "—");
            var vi = kviMap.GetValueOrDefault(k.Ch, "");
            if (string.IsNullOrWhiteSpace(vi)) vi = k.En;
            var compounds = LoadTopCompounds(con, k.Ch, hvMap, vviMap);
            result.Add(new(k.Ch, k.Lv, k.Strokes, k.Rad, hv, vi, k.On, k.Kun, remembered.Contains(k.Ch), compounds));
        }
        return result;
    }

    private static List<DailyCompoundItem> LoadTopCompounds(
        SqlConnection con,
        string ch,
        Dictionary<string, string> hvMap,
        Dictionary<(string Word, string Reading), string> vviMap)
    {
        var list = new List<DailyCompoundItem>(3);
        using var cmd = con.CreateCommand();
        cmd.CommandText = """
            SELECT TOP 3 word, reading, meanings
            FROM dbo.vocab
            WHERE LEN(word) >= 2 AND word LIKE @pat
            ORDER BY CASE level WHEN 'N5' THEN 0 WHEN 'N4' THEN 1 WHEN 'N3' THEN 2 WHEN 'N2' THEN 3 ELSE 4 END, LEN(word), word;
            """;
        cmd.Parameters.AddWithValue("@pat", $"%{ch}%");
        using var r = cmd.ExecuteReader();
        while (r.Read())
        {
            var w = r.GetString(0);
            var rd = r.GetString(1);
            var vi = vviMap.GetValueOrDefault((w, rd), "");
            if (string.IsNullOrWhiteSpace(vi)) vi = string.Join("; ", ParseStringArray(r.GetString(2)).Take(2));
            list.Add(new(w, rd, ComposeHanViet(w, hvMap), ShortMeaning(vi)));
        }
        return list;
    }

    private static List<DailyVocabItem> PickDailyVocab(
        SqlConnection con,
        string level,
        int seed,
        HashSet<string> remembered,
        Dictionary<string, string> hvMap,
        Dictionary<(string Word, string Reading), string> vviMap)
    {
        var all = new List<DailyVocabItem>(800);
        using (var cmd = con.CreateCommand())
        {
            cmd.CommandText = "SELECT id, word, reading, ISNULL(romaji, N''), level, ISNULL(meanings, N'[]'), ISNULL(examples, N'[]') FROM dbo.vocab WHERE level = @lv ORDER BY id";
            cmd.Parameters.AddWithValue("@lv", level);
            using var r = cmd.ExecuteReader();
            while (r.Read())
            {
                var id = r.GetString(0);
                var word = r.GetString(1);
                var reading = r.GetString(2);
                var romaji = r.GetString(3);
                var lv = r.GetString(4);
                var enList = ParseStringArray(r.GetString(5));
                var vi = vviMap.GetValueOrDefault((word, reading), "");
                var (exJa, exVi) = ParseFirstExample(r.GetString(6));
                if (string.IsNullOrWhiteSpace(vi) && enList.Count == 0) continue;
                all.Add(new(id, word, reading, romaji, lv, ComposeHanViet(word, hvMap),
                    string.IsNullOrWhiteSpace(vi) ? string.Join("; ", enList.Take(2)) : vi,
                    string.Join("; ", enList.Take(2)),
                    exJa, exVi, remembered.Contains(id)));
            }
        }

        var rng = new Random(seed);
        return all
            .OrderBy(v => remembered.Contains(v.Id) ? 1 : 0)
            .ThenBy(v => string.IsNullOrWhiteSpace(v.ExampleJa) ? 1 : 0)
            .ThenBy(_ => rng.Next())
            .Take(10)
            .ToList();
    }

    private static Dictionary<string, string> LoadHanVietMap(SqlConnection con)
    {
        var map = new Dictionary<string, string>(2600, StringComparer.Ordinal);
        using var cmd = con.CreateCommand();
        cmd.CommandText = "SELECT character, payload FROM dbo.hanviet";
        using var r = cmd.ExecuteReader();
        while (r.Read()) map[r.GetString(0)] = ExtractHanViet(r.GetString(1));
        return map;
    }

    private static Dictionary<string, string> LoadKanjiViMap(SqlConnection con)
    {
        var map = new Dictionary<string, string>(2600, StringComparer.Ordinal);
        using var cmd = con.CreateCommand();
        cmd.CommandText = "SELECT character, meaning_vi FROM dbo.kanji_vietnamese";
        using var r = cmd.ExecuteReader();
        while (r.Read()) map[r.GetString(0)] = r.GetString(1);
        return map;
    }

    private static Dictionary<(string Word, string Reading), string> LoadVocabViMap(SqlConnection con)
    {
        var map = new Dictionary<(string, string), string>(8000);
        using var cmd = con.CreateCommand();
        cmd.CommandText = "SELECT word, reading, meaning_vi FROM dbo.vocab_vietnamese";
        using var r = cmd.ExecuteReader();
        while (r.Read()) map[(r.GetString(0), r.GetString(1))] = r.GetString(2);
        return map;
    }

    private static HashSet<string> LoadKanjiRemembered(SqlConnection con)
    {
        var set = new HashSet<string>(StringComparer.Ordinal);
        var raw = ReadUserDoc(con, "kanji-progress");
        if (string.IsNullOrWhiteSpace(raw)) return set;
        try
        {
            using var doc = JsonDocument.Parse(raw);
            if (doc.RootElement.TryGetProperty("rememberedKanji", out var arr) && arr.ValueKind == JsonValueKind.Array)
                foreach (var el in arr.EnumerateArray())
                    if (el.GetString() is { Length: > 0 } s) set.Add(s);
        }
        catch { }
        return set;
    }

    private static HashSet<string> LoadVocabRemembered(SqlConnection con)
    {
        var set = new HashSet<string>(StringComparer.Ordinal);
        var raw = ReadUserDoc(con, "vocab-remembered");
        if (string.IsNullOrWhiteSpace(raw)) return set;
        try
        {
            using var doc = JsonDocument.Parse(raw);
            if (doc.RootElement.ValueKind == JsonValueKind.Array)
                foreach (var el in doc.RootElement.EnumerateArray())
                    if (el.GetString() is { Length: > 0 } s) set.Add(s);
        }
        catch { }
        return set;
    }

    private static string? ReadUserDoc(SqlConnection con, string key)
    {
        using var cmd = con.CreateCommand();
        cmd.CommandText = "SELECT payload_json FROM dbo.user_documents WHERE profile_id = @p AND document_key = @k";
        cmd.Parameters.AddWithValue("@p", ProfileId);
        cmd.Parameters.AddWithValue("@k", key);
        return cmd.ExecuteScalar() as string;
    }

    private static void SaveUserDoc(SqlConnection con, string key, string json)
    {
        using var cmd = con.CreateCommand();
        cmd.CommandText = """
            MERGE dbo.user_documents AS t
            USING (SELECT @p AS profile_id, @k AS document_key) AS s
            ON t.profile_id = s.profile_id AND t.document_key = s.document_key
            WHEN MATCHED THEN UPDATE SET payload_json = @json, updated_at_utc = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN INSERT (profile_id, document_key, payload_json, updated_at_utc)
                VALUES (@p, @k, @json, SYSUTCDATETIME());
            """;
        cmd.Parameters.AddWithValue("@p", ProfileId);
        cmd.Parameters.AddWithValue("@k", key);
        cmd.Parameters.AddWithValue("@json", json);
        cmd.ExecuteNonQuery();
    }

    private static string ComposeHanViet(string word, Dictionary<string, string> hvMap)
    {
        List<string>? parts = null;
        foreach (var rune in word.EnumerateRunes())
        {
            if (rune.Value is (>= 0x4E00 and <= 0x9FFF) or (>= 0x3400 and <= 0x4DBF))
            {
                var p = hvMap.GetValueOrDefault(rune.ToString(), "");
                if (p.Length > 0 && p != "—")
                {
                    parts ??= new List<string>(4);
                    parts.Add(p.Split([',', '/'], StringSplitOptions.TrimEntries)[0]);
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
            if (r.TryGetProperty("classroom", out var cl) && cl.ValueKind == JsonValueKind.Object
                && cl.TryGetProperty("reading", out var cr) && !string.IsNullOrWhiteSpace(cr.GetString()))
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

    private static List<string> ParseStringArray(string json)
    {
        var list = new List<string>();
        if (string.IsNullOrWhiteSpace(json)) return list;
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.ValueKind == JsonValueKind.Array)
                foreach (var el in doc.RootElement.EnumerateArray())
                    if (el.GetString() is { Length: > 0 } s) list.Add(s);
        }
        catch { }
        return list;
    }

    private static (string Ja, string Sub) ParseFirstExample(string json)
    {
        if (string.IsNullOrWhiteSpace(json) || json == "[]") return ("", "");
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.ValueKind != JsonValueKind.Array) return ("", "");
            foreach (var el in doc.RootElement.EnumerateArray())
            {
                var ja = Str(el, "ja"); if (ja.Length == 0) ja = Str(el, "japanese");
                var vi = Str(el, "vi"); if (vi.Length == 0) vi = Str(el, "vietnamese");
                var en = Str(el, "en"); if (en.Length == 0) en = Str(el, "english");
                if (ja.Length > 0) return (ja, vi.Length > 0 ? vi : en);
            }
        }
        catch { }
        return ("", "");
    }

    private static string Str(JsonElement el, string prop) =>
        el.TryGetProperty(prop, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() ?? "" : "";

    private static string NormalizeLevel(string? lv) =>
        lv?.Trim().ToUpperInvariant() is "N5" or "N4" or "N3" or "N2" or "N1" ? lv.Trim().ToUpperInvariant() : "N5";

    private static string ShortMeaning(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return "";
        var parts = text.Split([';', '；'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var joined = string.Join("; ", parts.Take(2));
        return joined.Length > 52 ? joined[..51] + "…" : joined;
    }

    private static int ComputeSeed(string input)
    {
        unchecked
        {
            uint hash = 2166136261;
            foreach (var ch in input)
            {
                hash ^= ch;
                hash *= 16777619;
            }
            return (int)(hash & 0x7FFFFFFF);
        }
    }
}
