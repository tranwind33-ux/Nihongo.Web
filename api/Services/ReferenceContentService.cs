using System.Collections.Concurrent;
using System.Text.Json;
using Nihongo.Api.Contracts;
using Nihongo.Api.Infrastructure;

namespace Nihongo.Api.Services;

/// <summary>Serves Minna no Nihongo 1–50 vocabulary, Minna NotebookLM grammar, and Sentence translation lessons.</summary>
public sealed class ReferenceContentService(NihongoDatabase db)
{
    private readonly object _initLock = new();
    private IReadOnlyList<SentenceLessonDto>? _sentencesCache;
    private (IReadOnlyList<NotebookLessonDto> Lessons, IReadOnlyList<NotebookGrammarDto> Entries)? _notebookGrammarCache;
    private IReadOnlyList<MinnaVocabLessonSummaryDto>? _minnaLessonsCache;
    private readonly ConcurrentDictionary<string, MinnaVocabLessonDetailDto> _minnaDetailCache = new(StringComparer.Ordinal);

    // =========================================================================
    // SENTENCES (Tập dịch câu)
    // =========================================================================
    public IReadOnlyList<SentenceLessonDto> GetSentences(string? level)
    {
        var all = LoadAllSentences();
        var lv = (level ?? "").Trim().ToUpperInvariant();
        if (lv.Length == 0 || lv == "ALL") return all;
        return all.Where(s => string.Equals(s.Level, lv, StringComparison.OrdinalIgnoreCase)).ToArray();
    }

    private IReadOnlyList<SentenceLessonDto> LoadAllSentences()
    {
        if (_sentencesCache is not null) return _sentencesCache;
        lock (_initLock)
        {
            if (_sentencesCache is not null) return _sentencesCache;
            if (db.IsSqlServer)
            {
                try
                {
                    using var con = db.OpenSqlServer();
                    using var cmd = con.CreateCommand();
                    cmd.CommandText = "SELECT payload FROM dbo.sentence_lessons ORDER BY sort_order";
                    var list = new List<SentenceLessonDto>(64);
                    using var r = cmd.ExecuteReader();
                    while (r.Read())
                    {
                        using var doc = JsonDocument.Parse(r.GetString(0));
                        list.Add(ParseSentenceElement(doc.RootElement));
                    }
                    if (list.Count > 0) return _sentencesCache = list;
                }
                catch { }
            }

            var fallback = new List<SentenceLessonDto>(64);
            foreach (var file in new[] { "lessons.json", "n3_reading.json" })
            {
                var path = Path.Combine(db.DataRoot, "Sentences", file);
                if (!File.Exists(path)) continue;
                using var fdoc = JsonDocument.Parse(File.ReadAllText(path));
                if (!fdoc.RootElement.TryGetProperty("lessons", out var arr) || arr.ValueKind != JsonValueKind.Array) continue;
                foreach (var el in arr.EnumerateArray())
                    fallback.Add(ParseSentenceElement(el));
            }
            return _sentencesCache = fallback;
        }
    }

    // =========================================================================
    // MINNA NOTEBOOKLM GRAMMAR
    // =========================================================================
    public NotebookGrammarPageDto GetNotebookGrammar(string? lessonId, string? q)
    {
        var (lessons, entries) = LoadNotebookGrammarAll();
        var sq = (q ?? "").Trim();
        var normSq = sq.Length > 0 ? NihongoDatabase.NormalizeInput(sq) : "";
        var hiraSq = sq.Length > 0 ? NihongoDatabase.ToHiragana(sq) : "";
        var filtered = entries.Where(e =>
            (string.IsNullOrWhiteSpace(lessonId) || e.LessonId == lessonId)
            && (sq.Length == 0
                || e.Pattern.Contains(sq, StringComparison.OrdinalIgnoreCase)
                || (hiraSq.Length > 0 && NihongoDatabase.ToHiragana(e.Pattern).Contains(hiraSq, StringComparison.OrdinalIgnoreCase))
                || e.Meaning.Contains(sq, StringComparison.OrdinalIgnoreCase)
                || e.Formation.Contains(sq, StringComparison.OrdinalIgnoreCase)
                || e.LessonTitle.Contains(sq, StringComparison.OrdinalIgnoreCase)
                || (normSq.Length > 0 && (
                    NihongoDatabase.NormalizeInput(e.Meaning).Contains(normSq, StringComparison.Ordinal)
                    || NihongoDatabase.NormalizeInput(e.LessonTitle).Contains(normSq, StringComparison.Ordinal)
                    || NihongoDatabase.NormalizeInput(e.Formation).Contains(normSq, StringComparison.Ordinal)
                    || NihongoDatabase.NormalizeInput(e.Notes).Contains(normSq, StringComparison.Ordinal))))).ToArray();
        return new(lessons, filtered);
    }

    private (IReadOnlyList<NotebookLessonDto>, IReadOnlyList<NotebookGrammarDto>) LoadNotebookGrammarAll()
    {
        if (_notebookGrammarCache is { } cached) return cached;
        lock (_initLock)
        {
            if (_notebookGrammarCache is { } existing) return existing;
            if (db.IsSqlServer)
            {
                try
                {
                    using var con = db.OpenSqlServer();
                    using var cmd = con.CreateCommand();
                    cmd.CommandText = "SELECT id, lesson_id, lesson_title, pattern, meaning, formation, notes, examples_json FROM dbo.notebook_grammar_entries ORDER BY sort_order";
                    var all = new List<NotebookGrammarDto>(128);
                    using var r = cmd.ExecuteReader();
                    while (r.Read())
                    {
                        var exList = new List<ExampleResponse>();
                        using var exDoc = JsonDocument.Parse(r.GetString(7));
                        if (exDoc.RootElement.ValueKind == JsonValueKind.Array)
                        {
                            foreach (var ex in exDoc.RootElement.EnumerateArray())
                            {
                                var ja = NihongoDatabase.Str(ex, "japanese"); if (ja.Length == 0) ja = NihongoDatabase.Str(ex, "ja");
                                var vi = NihongoDatabase.Str(ex, "vietnamese"); if (vi.Length == 0) vi = NihongoDatabase.Str(ex, "vi");
                                var en = NihongoDatabase.Str(ex, "english"); if (en.Length == 0) en = NihongoDatabase.Str(ex, "en");
                                var lbl = NihongoDatabase.Str(ex, "label");
                                if (ja.Length > 0) exList.Add(new(ja, en, vi, null, lbl));
                            }
                        }
                        var annotatedEx = TryAnnotateExamples(exList);
                        var tier = annotatedEx.Count >= 5 ? "complex" : annotatedEx.Count >= 4 ? "medium" : "simple";
                        all.Add(new(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetString(5), r.GetString(6), annotatedEx, tier));
                    }
                    if (all.Count > 0)
                    {
                        var sqlLessons = all.GroupBy(e => (e.LessonId, e.LessonTitle))
                            .Select(g => new NotebookLessonDto(g.Key.LessonId, g.Key.LessonTitle, g.Count())).ToArray();
                        return (_notebookGrammarCache = (sqlLessons, all)).Value;
                    }
                }
                catch { }
            }

            var path = Path.Combine(db.DataRoot, "NotebookGrammar", "catalog.json");
            if (!File.Exists(path)) return ([], []);
            using var doc = JsonDocument.Parse(File.ReadAllText(path));
            var root = doc.RootElement;
            var entries = new List<NotebookGrammarDto>();
            if (root.TryGetProperty("entries", out var eArr))
            {
                foreach (var el in eArr.EnumerateArray())
                {
                    var exList = new List<ExampleResponse>();
                    if (el.TryGetProperty("examples", out var exs) && exs.ValueKind == JsonValueKind.Array)
                    {
                        foreach (var ex in exs.EnumerateArray())
                        {
                            var ja = NihongoDatabase.Str(ex, "japanese"); if (ja.Length == 0) ja = NihongoDatabase.Str(ex, "ja");
                            var vi = NihongoDatabase.Str(ex, "vietnamese"); if (vi.Length == 0) vi = NihongoDatabase.Str(ex, "vi");
                            var en = NihongoDatabase.Str(ex, "english"); if (en.Length == 0) en = NihongoDatabase.Str(ex, "en");
                            var lbl = NihongoDatabase.Str(ex, "label");
                            if (ja.Length > 0) exList.Add(new(ja, en, vi, null, lbl));
                        }
                    }
                    var annotatedEx = TryAnnotateExamples(exList);
                    var tier = NihongoDatabase.Str(el, "complexityTier");
                    if (tier.Length == 0) tier = annotatedEx.Count >= 5 ? "complex" : annotatedEx.Count >= 4 ? "medium" : "simple";
                    entries.Add(new(NihongoDatabase.Str(el, "id"), NihongoDatabase.Str(el, "lessonId"), NihongoDatabase.Str(el, "lessonTitle"),
                        NihongoDatabase.Str(el, "pattern"), NihongoDatabase.Str(el, "meaning"), NihongoDatabase.Str(el, "formation"), NihongoDatabase.Str(el, "notes"), annotatedEx, tier));
                }
            }
            var counts = entries.GroupBy(e => e.LessonId).ToDictionary(g => g.Key, g => g.Count());
            var lessons = new List<NotebookLessonDto>();
            if (root.TryGetProperty("lessons", out var lArr))
            {
                foreach (var l in lArr.EnumerateArray())
                {
                    var id = NihongoDatabase.Str(l, "id");
                    if (id.Length > 0 && counts.GetValueOrDefault(id) > 0)
                        lessons.Add(new(id, NihongoDatabase.Str(l, "title"), counts[id]));
                }
            }
            return (_notebookGrammarCache = (lessons, entries)).Value;
        }
    }

    // =========================================================================
    // MINNA NO NIHONGO 1–50 VOCABULARY
    // =========================================================================
    public IReadOnlyList<MinnaVocabLessonSummaryDto> GetMinnaVocabLessons()
    {
        if (_minnaLessonsCache is not null) return _minnaLessonsCache;
        lock (_initLock)
        {
            if (_minnaLessonsCache is not null) return _minnaLessonsCache;
            if (db.IsSqlServer)
            {
                try
                {
                    using var con = db.OpenSqlServer();
                    using var cmd = con.CreateCommand();
                    cmd.CommandText = "SELECT id, lesson_number, level, title, item_count, ISNULL(quizlet_set_id, N'') FROM dbo.minna_vocab_lessons ORDER BY lesson_number";
                    var sqlList = new List<MinnaVocabLessonSummaryDto>(50);
                    using var r = cmd.ExecuteReader();
                    while (r.Read())
                    {
                        var qid = r.GetString(5);
                        sqlList.Add(new(r.GetString(0), r.GetInt32(1), r.GetString(2), r.GetString(3), r.GetInt32(4), qid.Length > 0 ? qid : null));
                    }
                    if (sqlList.Count > 0) return _minnaLessonsCache = sqlList;
                }
                catch { }
            }

            var path = Path.Combine(db.DataRoot, "VocabularyLessons", "minna_1_50.json");
            if (!File.Exists(path)) return [];
            using var doc = JsonDocument.Parse(File.ReadAllText(path));
            if (!doc.RootElement.TryGetProperty("lessons", out var arr) || arr.ValueKind != JsonValueKind.Array) return [];
            var list = new List<MinnaVocabLessonSummaryDto>(50);
            foreach (var l in arr.EnumerateArray())
            {
                list.Add(new(NihongoDatabase.Str(l, "id"),
                    l.TryGetProperty("number", out var n) ? n.GetInt32() : list.Count + 1,
                    NihongoDatabase.Str(l, "level"), NihongoDatabase.Str(l, "title"),
                    l.TryGetProperty("count", out var c) ? c.GetInt32() : NihongoDatabase.ArrayLen(l, "items")));
            }
            return _minnaLessonsCache = list;
        }
    }

    public MinnaVocabLessonDetailDto? GetMinnaVocabLesson(string lessonId)
    {
        if (_minnaDetailCache.TryGetValue(lessonId, out var cached)) return cached;

        if (db.IsSqlServer)
        {
            try
            {
                using var con = db.OpenSqlServer();
                using var cmd = con.CreateCommand();
                cmd.CommandText = """
                    SELECT lesson_number, level, title, ISNULL(quizlet_set_id, N'')
                    FROM dbo.minna_vocab_lessons WHERE id = @id;
                    SELECT id, word, reading, level, meaning_vi
                    FROM dbo.minna_vocab_items WHERE lesson_id = @id ORDER BY sort_order;
                    """;
                cmd.Parameters.AddWithValue("@id", lessonId);
                using var r = cmd.ExecuteReader();
                if (r.Read())
                {
                    var number = r.GetInt32(0);
                    var level = r.GetString(1);
                    var title = r.GetString(2);
                    var quizletId = r.GetString(3);
                    var sqlItems = new List<VocabularyItemResponse>(64);
                    if (r.NextResult())
                    {
                        while (r.Read())
                            sqlItems.Add(new(r.GetString(0), r.GetString(1), r.GetString(2), "", r.GetString(3), r.GetString(4), [], []));
                    }
                    var detail = new MinnaVocabLessonDetailDto(lessonId, number, level, title, EnrichMinnaVocabItems(sqlItems), string.IsNullOrEmpty(quizletId) ? null : quizletId);
                    return _minnaDetailCache[lessonId] = detail;
                }
            }
            catch { }
        }

        var path = Path.Combine(db.DataRoot, "VocabularyLessons", "minna_1_50.json");
        if (!File.Exists(path)) return null;
        using var doc = JsonDocument.Parse(File.ReadAllText(path));
        if (!doc.RootElement.TryGetProperty("lessons", out var arr) || arr.ValueKind != JsonValueKind.Array) return null;
        foreach (var l in arr.EnumerateArray())
        {
            if (NihongoDatabase.Str(l, "id") != lessonId) continue;
            var items = new List<VocabularyItemResponse>();
            if (l.TryGetProperty("items", out var iArr) && iArr.ValueKind == JsonValueKind.Array)
            {
                foreach (var it in iArr.EnumerateArray())
                    items.Add(new(NihongoDatabase.Str(it, "id"), NihongoDatabase.Str(it, "word"), NihongoDatabase.Str(it, "reading"), "",
                        NihongoDatabase.Str(it, "level"), NihongoDatabase.Str(it, "meaningVi"), [], []));
            }
            var detail = new MinnaVocabLessonDetailDto(NihongoDatabase.Str(l, "id"),
                l.TryGetProperty("number", out var n) ? n.GetInt32() : 1,
                NihongoDatabase.Str(l, "level"), NihongoDatabase.Str(l, "title"), EnrichMinnaVocabItems(items));
            return _minnaDetailCache[lessonId] = detail;
        }
        return null;
    }

    private IReadOnlyList<VocabularyItemResponse> EnrichMinnaVocabItems(List<VocabularyItemResponse> rawItems)
    {
        if (rawItems.Count == 0) return rawItems;
        StaticLookupMaps? maps = null;
        try { maps = db.GetLookupMaps(); } catch { }
        var words = rawItems.Select(x => x.Word).Where(w => !string.IsNullOrWhiteSpace(w)).Distinct(StringComparer.Ordinal).ToArray();
        var byExact = new Dictionary<(string Word, string Reading), (string Romaji, IReadOnlyList<string> En, IReadOnlyList<ExampleResponse> Ex)>();
        var byWord = new Dictionary<string, (string Romaji, IReadOnlyList<string> En, IReadOnlyList<ExampleResponse> Ex)>(StringComparer.Ordinal);

        if (words.Length > 0 && maps is not null)
        {
            try
            {
                using var con = db.OpenCore();
                using var cmd = con.CreateCommand();
                var pNames = new List<string>(words.Length);
                for (var i = 0; i < words.Length; i++)
                {
                    var p = $"@mw{i}";
                    pNames.Add(p);
                    NihongoDatabase.AddParam(cmd, p, words[i]);
                }
                cmd.CommandText = db.IsSqlServer
                    ? $"SELECT word, reading, romaji, meanings, ISNULL(examples, N'[]') FROM dbo.vocab WHERE word IN ({string.Join(", ", pNames)})"
                    : $"SELECT word, reading, romaji, meanings, COALESCE(examples, '[]') FROM vocab WHERE word IN ({string.Join(", ", pNames)})";
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    var w = r.GetString(0);
                    var rd = r.GetString(1);
                    var romaji = r.GetString(2);
                    var en = NihongoDatabase.ParseStringArray(r.GetString(3));
                    var ex = NihongoDatabase.ParseExamples(r.IsDBNull(4) ? "[]" : r.GetString(4));
                    var entry = (romaji, en, ex);
                    byExact.TryAdd((w, rd), entry);
                    if (!byWord.TryGetValue(w, out var existing) || ex.Count > existing.Ex.Count)
                        byWord[w] = entry;
                }
            }
            catch { }
        }

        if (maps is null) return rawItems;

        var enriched = new List<VocabularyItemResponse>(rawItems.Count);
        foreach (var item in rawItems)
        {
            var (cleanWord, cleanReading) = NormalizeMinnaWordReading(item.Word, item.Reading, maps);
            var hv = db.ComposeHanViet(cleanWord, maps);
            if (!byExact.TryGetValue((cleanWord, cleanReading), out var match))
                byWord.TryGetValue(cleanWord, out match);

            var rawEx = item.Examples.Count > 0 ? item.Examples : (match.Ex ?? []);
            var annotatedEx = rawEx.Count > 0 ? db.AnnotateExamples(rawEx, maps, cleanWord, cleanReading) : rawEx;

            enriched.Add(item with
            {
                Word = cleanWord,
                Reading = cleanReading,
                Romaji = !string.IsNullOrWhiteSpace(item.Romaji) ? item.Romaji : (match.Romaji ?? ""),
                MeaningsEn = item.MeaningsEn.Count > 0 ? item.MeaningsEn : (match.En ?? []),
                Examples = annotatedEx,
                HanViet = hv,
            });
        }
        return enriched;
    }

    private IReadOnlyList<ExampleResponse> TryAnnotateExamples(IReadOnlyList<ExampleResponse> examples)
    {
        if (examples.Count == 0) return examples;
        try { return db.AnnotateExamples(examples); }
        catch { return examples; }
    }

    /// <summary>Cleans the handful of Minna items whose source data embedded inline furigana or omitted hiragana reading.</summary>
    private static (string Word, string Reading) NormalizeMinnaWordReading(string word, string reading, StaticLookupMaps maps)
    {
        if (string.IsNullOrWhiteSpace(word)) return (word, reading);
        var w = word.Trim();
        var r = (reading ?? "").Trim();
        if (r.Length > 0 && r != w) return (w, r);
        if (!JapaneseTextAnnotator.ContainsKanji(w)) return (w, r);

        // Known 14 Minna phrases with embedded inline ruby or missing kana readings
        var fixedMap = new Dictionary<string, (string Word, string Reading)>(StringComparer.Ordinal)
        {
            ["電話(でんわ）をかけます"] = ("電話をかけます", "でんわをかけます"),
            ["どうぞお上がり ください。"] = ("どうぞお上がりください。", "どうぞおあがりください。"),
            ["失礼します。"] = ("失礼します。", "しつれいします。"),
            ["お帰(かえ)りなさい"] = ("お帰りなさい", "おかえりなさい"),
            ["すごい人ですね"] = ("すごい人ですね", "すごいひとですね"),
            ["（むかえます） 迎えます"] = ("迎えます", "むかえます"),
            ["（つかれます） 疲れます"] = ("疲れます", "つかれます"),
            ["熱"] = ("熱", "ねつ"),
            ["２、3日"] = ("２、３日", "に、さんにち"),
            ["(お)祈り ((お)いのり)"] = ("(お)祈り", "(お)いのり"),
            ["（荷物を）まとめます"] = ("（荷物を）まとめます", "（にもつを）まとめます"),
            ["助け合います"] = ("助け合います", "たすけあいます"),
            ["110番"] = ("110番", "110ばん"),
            ["119番"] = ("119番", "119ばん"),
        };
        if (fixedMap.TryGetValue(w, out var known)) return known;

        // General fallback: synthesize reading from authentic dictionary annotator when available
        var segs = maps.Annotator.Annotate(w);
        if (segs.Any(s => !string.IsNullOrEmpty(s.Ruby)))
        {
            var synthesized = string.Concat(segs.Select(s => string.IsNullOrEmpty(s.Ruby) ? s.Text : s.Ruby));
            if (synthesized != w) return (w, synthesized);
        }
        return (w, r);
    }

    private static SentenceLessonDto ParseSentenceElement(JsonElement el)
    {
        var ja = NihongoDatabase.Str(el, "japanese");

        var predicate = NihongoDatabase.Str(el, "predicate");
        if (predicate.Length == 0 && el.TryGetProperty("predicate", out var predEl) && predEl.ValueKind == JsonValueKind.Object)
        {
            var df = NihongoDatabase.Str(predEl, "dictionaryForm");
            var exp = NihongoDatabase.Str(predEl, "explanation");
            predicate = df.Length > 0 && exp.Length > 0 ? $"{df} — {exp}" : df.Length > 0 ? df : exp;
        }

        var parts = new List<SentencePartDto>();
        if (el.TryGetProperty("parts", out var pArr) && pArr.ValueKind == JsonValueKind.Array)
        {
            foreach (var p in pArr.EnumerateArray())
            {
                var text = NihongoDatabase.Str(p, "text");
                if (text.Length == 0 && p.TryGetProperty("start", out var st) && p.TryGetProperty("length", out var ln))
                {
                    var s = st.GetInt32();
                    var l = ln.GetInt32();
                    if (s >= 0 && l > 0 && s + l <= ja.Length) text = ja.Substring(s, l);
                }
                var reading = NihongoDatabase.Str(p, "reading");
                var role = NihongoDatabase.Str(p, "role");
                var meaning = NihongoDatabase.Str(p, "meaning");
                if (meaning.Length == 0) meaning = NihongoDatabase.Str(p, "gloss");
                var explanation = NihongoDatabase.Str(p, "explanation");
                if (text.Length > 0 || meaning.Length > 0)
                    parts.Add(new(text, reading, role, meaning, explanation));
            }
        }

        var particles = ReadNotes(el, "particles");
        var clauses = ReadNotes(el, "clauses");
        var checkpoints = el.TryGetProperty("checkpoints", out var ck) && ck.ValueKind == JsonValueKind.Array
            ? ck.EnumerateArray().Select(x => x.GetString() ?? "").Where(s => s.Length > 0).ToArray() : [];

        var sentences = new List<SentenceItemDto>();
        if (el.TryGetProperty("sentences", out var sArr) && sArr.ValueKind == JsonValueKind.Array)
        {
            foreach (var s in sArr.EnumerateArray())
            {
                var sJa = NihongoDatabase.Str(s, "japanese");
                if (sJa.Length > 0)
                    sentences.Add(new(sJa, NihongoDatabase.Str(s, "reading"), NihongoDatabase.Str(s, "translation"), NihongoDatabase.Str(s, "grammar")));
            }
        }

        SentenceQuizDto? quiz = null;
        if (el.TryGetProperty("quiz", out var qEl) && qEl.ValueKind == JsonValueKind.Object)
        {
            var prompt = NihongoDatabase.Str(qEl, "prompt");
            var opts = qEl.TryGetProperty("options", out var oArr) && oArr.ValueKind == JsonValueKind.Array
                ? oArr.EnumerateArray().Select(x => x.GetString() ?? "").Where(x => x.Length > 0).ToArray() : [];
            var ci = qEl.TryGetProperty("correctIndex", out var ciEl) && ciEl.ValueKind == JsonValueKind.Number ? ciEl.GetInt32() : 0;
            if (prompt.Length > 0 && opts.Length > 0)
                quiz = new(prompt, opts, ci, NihongoDatabase.Str(qEl, "explanation"));
        }

        var topic = NihongoDatabase.Str(el, "topic");
        if (topic.Length == 0) topic = "Câu căn bản";

        return new(
            NihongoDatabase.Str(el, "id"), NihongoDatabase.Str(el, "level"), NihongoDatabase.Str(el, "title"), ja,
            NihongoDatabase.Str(el, "translation"), NihongoDatabase.Str(el, "context"), predicate, NihongoDatabase.Str(el, "core"),
            parts, particles, clauses, checkpoints, topic, NihongoDatabase.Str(el, "sourceRef"), sentences, quiz);
    }

    private static IReadOnlyList<SentenceNoteDto> ReadNotes(JsonElement el, string prop)
    {
        if (!el.TryGetProperty(prop, out var arr) || arr.ValueKind != JsonValueKind.Array) return [];
        var list = new List<SentenceNoteDto>();
        foreach (var item in arr.EnumerateArray())
        {
            if (item.ValueKind == JsonValueKind.String) list.Add(new("", item.GetString() ?? ""));
            else
            {
                var label = NihongoDatabase.Str(item, "label");
                if (label.Length == 0) label = NihongoDatabase.Str(item, "surface");
                if (label.Length == 0) label = NihongoDatabase.Str(item, "text");
                if (label.Length == 0) label = NihongoDatabase.Str(item, "particle");
                var role = NihongoDatabase.Str(item, "role");
                if (label.Length > 0 && role.Length > 0 && prop == "particles") label = $"{label} ({role})";
                var exp = NihongoDatabase.Str(item, "explanation");
                if (exp.Length == 0) exp = NihongoDatabase.Str(item, "meaning");
                if (exp.Length == 0) exp = role;
                list.Add(new(label, exp));
            }
        }
        return list;
    }
}
