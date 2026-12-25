using System.Collections.Concurrent;
using System.Data.Common;
using System.Globalization;
using System.Text.Json;
using Nihongo.Api.Contracts;
using Nihongo.Api.Infrastructure;

namespace Nihongo.Api.Services;

/// <summary>Serves core Japanese catalogs: Kana, Kanji (with strokes/radicals/compounds), Vocabulary, and Grammar.</summary>
public sealed class CatalogService(NihongoDatabase db)
{
    public static readonly (string Ch, string Romaji)[] HiraganaBase =
    [
        ("あ","a"),("い","i"),("う","u"),("え","e"),("お","o"),
        ("か","ka"),("き","ki"),("く","ku"),("け","ke"),("こ","ko"),
        ("さ","sa"),("し","shi"),("す","su"),("せ","se"),("そ","so"),
        ("た","ta"),("ち","chi"),("つ","tsu"),("て","te"),("と","to"),
        ("な","na"),("に","ni"),("ぬ","nu"),("ね","ne"),("の","no"),
        ("は","ha"),("ひ","hi"),("ふ","fu"),("へ","he"),("ほ","ho"),
        ("ま","ma"),("み","mi"),("む","mu"),("め","me"),("も","mo"),
        ("や","ya"),("ゆ","yu"),("よ","yo"),
        ("ら","ra"),("り","ri"),("る","ru"),("れ","re"),("ろ","ro"),
        ("わ","wa"),("を","wo"),("ん","n"),
    ];

    public static readonly (string Ch, string Romaji)[] KatakanaBase =
    [
        ("ア","a"),("イ","i"),("ウ","u"),("エ","e"),("オ","o"),
        ("カ","ka"),("キ","ki"),("ク","ku"),("ケ","ke"),("コ","ko"),
        ("サ","sa"),("シ","shi"),("ス","su"),("セ","se"),("ソ","so"),
        ("タ","ta"),("チ","chi"),("ツ","tsu"),("テ","te"),("ト","to"),
        ("ナ","na"),("ニ","ni"),("ヌ","nu"),("ネ","ne"),("ノ","no"),
        ("ハ","ha"),("ヒ","hi"),("フ","fu"),("ヘ","he"),("ホ","ho"),
        ("マ","ma"),("ミ","mi"),("ム","mu"),("メ","me"),("モ","mo"),
        ("ヤ","ya"),("ユ","yu"),("ヨ","yo"),
        ("ラ","ra"),("リ","ri"),("ル","ru"),("レ","re"),("ロ","ro"),
        ("ワ","wa"),("ヲ","wo"),("ン","n"),
    ];

    private readonly ConcurrentDictionary<string, KanjiDetailResponse> _kanjiDetailCache = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, IReadOnlyList<VocabularyItemResponse>> _quizPoolCache = new(StringComparer.Ordinal);

    // =========================================================================
    // KANA
    // =========================================================================
    public KanaGridResponse GetKana()
    {
        var remembered = db.LoadStringSetDocument("kana-progress", "remembered");
        var hira = HiraganaBase.Select(k => new KanaItemResponse(k.Ch, k.Romaji, "Hiragana", remembered.Contains(k.Ch))).ToArray();
        var kata = KatakanaBase.Select(k => new KanaItemResponse(k.Ch, k.Romaji, "Katakana", remembered.Contains(k.Ch))).ToArray();
        return new(hira, kata, remembered.Count, hira.Length + kata.Length);
    }

    public bool ToggleKanaRemembered(string character)
    {
        var set = db.LoadStringSetDocument("kana-progress", "remembered");
        var nowRemembered = !set.Remove(character) && set.Add(character);
        db.SaveStringSetDocument("kana-progress", "remembered", set);
        return nowRemembered;
    }

    // =========================================================================
    // VOCABULARY
    // =========================================================================
    public VocabularyPageResponse SearchVocabulary(string? q, string? level, int page, int pageSize)
    {
        var text = (q ?? "").Trim();
        var lv = NihongoDatabase.NormalizeLevel(level);
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 60);

        var maps = db.GetLookupMaps();
        using var con = db.OpenCore();
        var counts = db.ReadLevelCounts(con, "vocab");

        var conditions = new List<string>(2);
        var extraParams = new List<(string Name, object? Value)>();
        if (lv is not null)
        {
            conditions.Add("level = @lv");
            extraParams.Add(("@lv", lv));
        }
        if (text.Length > 0)
        {
            var norm = NihongoDatabase.NormalizeInput(text);
            var hira = NihongoDatabase.ToHiragana(text);
            var kata = NihongoDatabase.ToKatakana(text);
            extraParams.Add(("@pat", $"%{text}%"));
            var orParts = new List<string>
            {
                "word LIKE @pat",
                "reading LIKE @pat",
                "romaji LIKE @pat",
                "meanings LIKE @pat",
            };
            if (!string.Equals(hira, text, StringComparison.Ordinal))
            {
                extraParams.Add(("@patHira", $"%{hira}%"));
                orParts.Add("word LIKE @patHira OR reading LIKE @patHira");
            }
            if (!string.Equals(kata, text, StringComparison.Ordinal))
            {
                extraParams.Add(("@patKata", $"%{kata}%"));
                orParts.Add("word LIKE @patKata OR reading LIKE @patKata");
            }
            if (norm.Length > 0)
            {
                var viWords = new List<string>(64);
                var seenW = new HashSet<string>(StringComparer.Ordinal);
                foreach (var (w, nvi) in maps.VocabViSearchIndex)
                {
                    if (nvi.Contains(norm, StringComparison.Ordinal) && seenW.Add(w))
                    {
                        viWords.Add(w);
                        if (viWords.Count >= 180) break;
                    }
                }
                if (viWords.Count > 0)
                {
                    var pNames = new List<string>(viWords.Count);
                    for (var i = 0; i < viWords.Count; i++)
                    {
                        var pn = $"@vw{i}";
                        pNames.Add(pn);
                        extraParams.Add((pn, viWords[i]));
                    }
                    orParts.Add($"word IN ({string.Join(", ", pNames)})");
                }
            }
            conditions.Add("(" + string.Join(" OR ", orParts) + ")");
        }
        var where = conditions.Count > 0 ? "WHERE " + string.Join(" AND ", conditions) : "";

        var total = text.Length == 0
            ? (lv is null ? counts.Values.Sum() : counts[lv])
            : NihongoDatabase.ScalarInt(con, $"SELECT COUNT(*) FROM vocab {where}", [.. extraParams]);

        var skip = (page - 1) * pageSize;
        var orderBy = lv is not null
            ? "ORDER BY word, id"
            : "ORDER BY CASE level WHEN 'N5' THEN 0 WHEN 'N4' THEN 1 WHEN 'N3' THEN 2 WHEN 'N2' THEN 3 ELSE 4 END, word, id";
        var sql = db.IsSqlServer
            ? $"SELECT id, word, reading, romaji, level, meanings, examples FROM dbo.vocab {where} {orderBy} OFFSET @skip ROWS FETCH NEXT @take ROWS ONLY"
            : $"SELECT id, word, reading, romaji, level, meanings, examples FROM vocab {where} {orderBy} LIMIT @take OFFSET @skip";

        var items = new List<VocabularyItemResponse>(pageSize);
        using (var cmd = con.CreateCommand())
        {
            cmd.CommandText = sql;
            foreach (var (name, value) in extraParams) NihongoDatabase.AddParam(cmd, name, value);
            NihongoDatabase.AddParam(cmd, "@skip", skip);
            NihongoDatabase.AddParam(cmd, "@take", pageSize);
            using var r = cmd.ExecuteReader();
            while (r.Read())
            {
                var word = r.GetString(1);
                var reading = r.GetString(2);
                var vi = maps.VocabVi.GetValueOrDefault((word, reading), "");
                var exList = db.AnnotateExamples(NihongoDatabase.ParseExamples(r.GetString(6)), maps, word, reading);
                items.Add(new(r.GetString(0), word, reading, r.GetString(3), r.GetString(4), vi,
                    NihongoDatabase.ParseStringArray(r.GetString(5)), exList,
                    db.ComposeHanViet(word, maps)));
            }
        }

        return new(items, total, page, pageSize, counts);
    }

    public IReadOnlyList<VocabularyItemResponse> GetLevelQuizVocabPool(string level)
    {
        var lv = NihongoDatabase.NormalizeLevel(level) ?? "N5";
        return _quizPoolCache.GetOrAdd(lv, l =>
            SearchVocabulary("", l, 1, 60).Items
                .Where(v => !string.IsNullOrWhiteSpace(v.Word) && (v.MeaningVi.Length > 0 || v.MeaningsEn.Count > 0))
                .ToArray());
    }

    public IReadOnlyList<VocabularyItemResponse> GetVocabularyByIds(IReadOnlyList<string> ids)
    {
        if (ids.Count == 0) return [];
        var maps = db.GetLookupMaps();
        using var con = db.OpenCore();
        var map = new Dictionary<string, VocabularyItemResponse>(ids.Count, StringComparer.Ordinal);
        using (var cmd = con.CreateCommand())
        {
            var paramNames = new List<string>(ids.Count);
            for (var i = 0; i < ids.Count; i++)
            {
                var p = $"@id{i}";
                paramNames.Add(p);
                NihongoDatabase.AddParam(cmd, p, ids[i]);
            }
            cmd.CommandText = $"SELECT id, word, reading, romaji, level, meanings, examples FROM vocab WHERE id IN ({string.Join(", ", paramNames)})";
            using var r = cmd.ExecuteReader();
            while (r.Read())
            {
                var id = r.GetString(0);
                var word = r.GetString(1);
                var reading = r.GetString(2);
                var vi = maps.VocabVi.GetValueOrDefault((word, reading), "");
                var exList = db.AnnotateExamples(NihongoDatabase.ParseExamples(r.GetString(6)), maps, word, reading);
                map[id] = new(id, word, reading, r.GetString(3), r.GetString(4), vi,
                    NihongoDatabase.ParseStringArray(r.GetString(5)), exList,
                    db.ComposeHanViet(word, maps));
            }
        }
        return ids.Where(map.ContainsKey).Select(id => map[id]).ToList();
    }

    // =========================================================================
    // KANJI
    // =========================================================================
    public KanjiPageResponse SearchKanji(string? q, string? level, int page, int pageSize)
    {
        var text = (q ?? "").Trim();
        var lv = NihongoDatabase.NormalizeLevel(level);
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 60);

        var maps = db.GetLookupMaps();
        var remembered = db.LoadStringSetDocument("kanji-progress", "rememberedKanji");
        using var con = db.OpenCore();
        var counts = db.ReadLevelCounts(con, "kanji");

        var conditions = new List<string>(2);
        var extraParams = new List<(string Name, object? Value)>();
        if (lv is not null)
        {
            conditions.Add("level = @lv");
            extraParams.Add(("@lv", lv));
        }
        if (text.Length > 0)
        {
            var norm = NihongoDatabase.NormalizeInput(text);
            var hira = NihongoDatabase.ToHiragana(text);
            var kata = NihongoDatabase.ToKatakana(text);
            extraParams.Add(("@pat", $"%{text}%"));
            var orParts = new List<string>
            {
                "character LIKE @pat",
                "onyomi LIKE @pat",
                "kunyomi LIKE @pat",
                "meanings LIKE @pat",
            };
            if (!string.Equals(hira, text, StringComparison.Ordinal))
            {
                extraParams.Add(("@patHira", $"%{hira}%"));
                orParts.Add("kunyomi LIKE @patHira OR onyomi LIKE @patHira");
            }
            if (!string.Equals(kata, text, StringComparison.Ordinal))
            {
                extraParams.Add(("@patKata", $"%{kata}%"));
                orParts.Add("onyomi LIKE @patKata OR kunyomi LIKE @patKata");
            }
            if (norm.Length > 0)
            {
                var viChars = new List<string>(64);
                foreach (var (ch, searchText) in maps.KanjiSearchNorm)
                {
                    if (lv is not null && maps.KanjiLevel.TryGetValue(ch, out var cLv) && cLv != lv) continue;
                    if (searchText.Contains(norm, StringComparison.Ordinal))
                    {
                        viChars.Add(ch);
                        if (viChars.Count >= 220) break;
                    }
                }
                if (viChars.Count > 0)
                {
                    var pNames = new List<string>(viChars.Count);
                    for (var i = 0; i < viChars.Count; i++)
                    {
                        var pn = $"@kc{i}";
                        pNames.Add(pn);
                        extraParams.Add((pn, viChars[i]));
                    }
                    orParts.Add($"character IN ({string.Join(", ", pNames)})");
                }
            }
            conditions.Add("(" + string.Join(" OR ", orParts) + ")");
        }
        var where = conditions.Count > 0 ? "WHERE " + string.Join(" AND ", conditions) : "";

        var total = text.Length == 0
            ? (lv is null ? counts.Values.Sum() : counts[lv])
            : NihongoDatabase.ScalarInt(con, $"SELECT COUNT(*) FROM kanji {where}", [.. extraParams]);

        var skip = (page - 1) * pageSize;
        var orderBy = lv is not null
            ? (db.IsSqlServer ? "ORDER BY CASE WHEN freq IS NULL THEN 1 ELSE 0 END, freq, character" : "ORDER BY COALESCE(freq, 99999), character")
            : (db.IsSqlServer
                ? "ORDER BY CASE level WHEN 'N5' THEN 0 WHEN 'N4' THEN 1 WHEN 'N3' THEN 2 WHEN 'N2' THEN 3 ELSE 4 END, CASE WHEN freq IS NULL THEN 1 ELSE 0 END, freq, character"
                : "ORDER BY CASE level WHEN 'N5' THEN 0 WHEN 'N4' THEN 1 WHEN 'N3' THEN 2 WHEN 'N2' THEN 3 ELSE 4 END, COALESCE(freq, 99999), character");
        var sql = db.IsSqlServer
            ? $"SELECT character, level, ISNULL(strokes, 0) FROM dbo.kanji {where} {orderBy} OFFSET @skip ROWS FETCH NEXT @take ROWS ONLY"
            : $"SELECT character, level, COALESCE(strokes, 0) FROM kanji {where} {orderBy} LIMIT @take OFFSET @skip";

        var items = new List<KanjiSummaryResponse>(pageSize);
        using (var cmd = con.CreateCommand())
        {
            cmd.CommandText = sql;
            foreach (var (name, value) in extraParams) NihongoDatabase.AddParam(cmd, name, value);
            NihongoDatabase.AddParam(cmd, "@skip", skip);
            NihongoDatabase.AddParam(cmd, "@take", pageSize);
            using var r = cmd.ExecuteReader();
            while (r.Read())
            {
                var ch = r.GetString(0);
                items.Add(new(ch, r.GetString(1), r.GetInt32(2),
                    maps.HanViet.GetValueOrDefault(ch, "—"),
                    maps.KanjiVi.GetValueOrDefault(ch, ""),
                    remembered.Contains(ch)));
            }
        }

        return new(items, total, page, pageSize, counts, remembered.Count);
    }

    public IReadOnlyList<KanjiSummaryResponse> GetKanjiSummariesByCharacters(IReadOnlyList<string> characters)
    {
        if (characters.Count == 0) return [];
        var maps = db.GetLookupMaps();
        var remembered = db.LoadStringSetDocument("kanji-progress", "rememberedKanji");
        var unique = characters.Where(c => !string.IsNullOrWhiteSpace(c)).Distinct(StringComparer.Ordinal).ToArray();
        if (unique.Length == 0) return [];

        var metaMap = new Dictionary<string, (string Level, int Strokes)>(unique.Length, StringComparer.Ordinal);
        using (var con = db.OpenCore())
        using (var cmd = con.CreateCommand())
        {
            var pNames = new List<string>(unique.Length);
            for (var i = 0; i < unique.Length; i++)
            {
                var p = $"@c{i}";
                pNames.Add(p);
                NihongoDatabase.AddParam(cmd, p, unique[i]);
            }
            cmd.CommandText = db.IsSqlServer
                ? $"SELECT character, level, ISNULL(strokes, 0) FROM dbo.kanji WHERE character IN ({string.Join(", ", pNames)})"
                : $"SELECT character, level, COALESCE(strokes, 0) FROM kanji WHERE character IN ({string.Join(", ", pNames)})";
            using var r = cmd.ExecuteReader();
            while (r.Read())
                metaMap[r.GetString(0)] = (r.GetString(1), r.GetInt32(2));
        }

        return unique.Select(ch =>
        {
            var (lv, strokes) = metaMap.TryGetValue(ch, out var m) ? m : ("N3", 0);
            return new KanjiSummaryResponse(ch, lv, strokes,
                maps.HanViet.GetValueOrDefault(ch, "—"),
                maps.KanjiVi.GetValueOrDefault(ch, ""),
                remembered.Contains(ch));
        }).ToArray();
    }

    public HashSet<string> GetRememberedKanjiSet() => db.LoadStringSetDocument("kanji-progress", "rememberedKanji");

    public KanjiDetailResponse? GetKanjiDetail(string character)
    {
        if (string.IsNullOrWhiteSpace(character)) return null;
        var remembered = db.LoadStringSetDocument("kanji-progress", "rememberedKanji");

        if (_kanjiDetailCache.TryGetValue(character, out var cached))
            return cached with { Remembered = remembered.Contains(cached.Character) };

        var maps = db.GetLookupMaps();
        using var con = db.OpenCore();
        string ch, level, radical;
        int strokes;
        int? radicalNum;
        IReadOnlyList<string> onyomi, kunyomi, meaningsEn;

        using (var cmd = con.CreateCommand())
        {
            cmd.CommandText = "SELECT character, level, strokes, radical, radical_number, onyomi, kunyomi, meanings FROM kanji WHERE character = @ch";
            NihongoDatabase.AddParam(cmd, "@ch", character);
            using var r = cmd.ExecuteReader();
            if (!r.Read()) return null;
            ch = r.GetString(0);
            level = r.GetString(1);
            strokes = r.IsDBNull(2) ? 0 : r.GetInt32(2);
            radical = r.IsDBNull(3) ? "" : r.GetString(3);
            radicalNum = r.IsDBNull(4) ? null : r.GetInt32(4);
            onyomi = NihongoDatabase.ParseStringArray(r.GetString(5));
            kunyomi = NihongoDatabase.ParseStringArray(r.GetString(6));
            meaningsEn = NihongoDatabase.ParseStringArray(r.GetString(7));
        }

        var hv = maps.HanViet.GetValueOrDefault(ch, "—");
        var vi = maps.KanjiVi.GetValueOrDefault(ch, "");
        var (strokePaths, components) = db.IsSqlServer
            ? ReadKanjiStructure(con, ch, maps)
            : ReadKanjiStructureFromCatalog(ch, maps);
        var compounds = ReadKanjiCompounds(con, ch, maps);

        var detail = new KanjiDetailResponse(ch, level, strokes, radical, radicalNum, hv, vi, meaningsEn, onyomi, kunyomi,
            false, strokePaths, components, compounds);
        _kanjiDetailCache[ch] = detail;
        return detail with { Remembered = remembered.Contains(ch) };
    }

    public IReadOnlyList<KanjiCompoundResponse> GetKanjiContextCompounds(string character, string? text, int charIndex)
    {
        if (string.IsNullOrWhiteSpace(character) || string.IsNullOrWhiteSpace(text)) return [];
        try
        {
            var maps = db.GetLookupMaps();
            return maps.Annotator.FindContextCompounds(character, text, charIndex, 3);
        }
        catch { return []; }
    }

    public bool ToggleKanjiRemembered(string character)
    {
        var set = db.LoadStringSetDocument("kanji-progress", "rememberedKanji");
        var nowRemembered = !set.Remove(character) && set.Add(character);
        db.SaveStringSetDocument("kanji-progress", "rememberedKanji", set);
        return nowRemembered;
    }

    // =========================================================================
    // GRAMMAR
    // =========================================================================
    public GrammarPageResponse SearchGrammar(string? q, string? level, int page, int pageSize)
    {
        var text = (q ?? "").Trim();
        var lv = NihongoDatabase.NormalizeLevel(level);
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 40);

        var maps = db.GetLookupMaps();
        using var con = db.OpenCore();
        var counts = db.ReadLevelCounts(con, "grammar");

        var conditions = new List<string>(2);
        var extraParams = new List<(string Name, object? Value)>();
        if (lv is not null)
        {
            conditions.Add("level = @lv");
            extraParams.Add(("@lv", lv));
        }
        if (text.Length > 0)
        {
            var norm = NihongoDatabase.NormalizeInput(text);
            var hira = NihongoDatabase.ToHiragana(text);
            extraParams.Add(("@pat", $"%{text}%"));
            var orParts = new List<string>
            {
                "pattern LIKE @pat",
                "reading LIKE @pat",
                "meaning LIKE @pat",
                "romaji LIKE @pat",
                "formation LIKE @pat",
            };
            if (!string.Equals(hira, text, StringComparison.Ordinal))
            {
                extraParams.Add(("@patHira", $"%{hira}%"));
                orParts.Add("pattern LIKE @patHira OR reading LIKE @patHira");
            }
            if (norm.Length > 0)
            {
                var viIds = new List<string>(64);
                foreach (var (gid, searchText) in maps.GrammarSearchNorm)
                {
                    if (searchText.Contains(norm, StringComparison.Ordinal))
                    {
                        viIds.Add(gid);
                        if (viIds.Count >= 220) break;
                    }
                }
                if (viIds.Count > 0)
                {
                    var pNames = new List<string>(viIds.Count);
                    for (var i = 0; i < viIds.Count; i++)
                    {
                        var pn = $"@gv{i}";
                        pNames.Add(pn);
                        extraParams.Add((pn, viIds[i]));
                    }
                    orParts.Add($"id IN ({string.Join(", ", pNames)})");
                }
            }
            conditions.Add("(" + string.Join(" OR ", orParts) + ")");
        }
        var where = conditions.Count > 0 ? "WHERE " + string.Join(" AND ", conditions) : "";

        var total = text.Length == 0
            ? (lv is null ? counts.Values.Sum() : counts[lv])
            : NihongoDatabase.ScalarInt(con, $"SELECT COUNT(*) FROM grammar {where}", [.. extraParams]);

        var skip = (page - 1) * pageSize;
        var orderBy = lv is not null
            ? "ORDER BY pattern, id"
            : "ORDER BY CASE level WHEN 'N5' THEN 0 WHEN 'N4' THEN 1 WHEN 'N3' THEN 2 WHEN 'N2' THEN 3 ELSE 4 END, pattern, id";
        var sql = db.IsSqlServer
            ? $"SELECT id, pattern, ISNULL(reading, N''), romaji, level, meaning, formation, examples, ISNULL(notes, N'') FROM dbo.grammar {where} {orderBy} OFFSET @skip ROWS FETCH NEXT @take ROWS ONLY"
            : $"SELECT id, pattern, COALESCE(reading, ''), romaji, level, meaning, formation, examples, COALESCE(notes, '') FROM grammar {where} {orderBy} LIMIT @take OFFSET @skip";

        var items = new List<GrammarItemResponse>(pageSize);
        using (var cmd = con.CreateCommand())
        {
            cmd.CommandText = sql;
            foreach (var (name, value) in extraParams) NihongoDatabase.AddParam(cmd, name, value);
            NihongoDatabase.AddParam(cmd, "@skip", skip);
            NihongoDatabase.AddParam(cmd, "@take", pageSize);
            using var r = cmd.ExecuteReader();
            while (r.Read()) items.Add(MapGrammarRow(r, maps));
        }
        return new(items, total, page, pageSize, counts);
    }

    public IReadOnlyList<GrammarItemResponse> GetGrammarByIds(IReadOnlyList<string> ids)
    {
        if (ids.Count == 0) return [];
        var maps = db.GetLookupMaps();
        using var con = db.OpenCore();
        var map = new Dictionary<string, GrammarItemResponse>(ids.Count, StringComparer.Ordinal);
        using (var cmd = con.CreateCommand())
        {
            var pNames = new List<string>(ids.Count);
            for (var i = 0; i < ids.Count; i++)
            {
                var p = $"@g{i}";
                pNames.Add(p);
                NihongoDatabase.AddParam(cmd, p, ids[i]);
            }
            cmd.CommandText = db.IsSqlServer
                ? $"SELECT id, pattern, ISNULL(reading, N''), romaji, level, meaning, formation, examples, ISNULL(notes, N'') FROM dbo.grammar WHERE id IN ({string.Join(", ", pNames)})"
                : $"SELECT id, pattern, COALESCE(reading, ''), romaji, level, meaning, formation, examples, COALESCE(notes, '') FROM grammar WHERE id IN ({string.Join(", ", pNames)})";
            using var r = cmd.ExecuteReader();
            while (r.Read())
            {
                var item = MapGrammarRow(r, maps);
                map[item.Id] = item;
            }
        }
        return ids.Where(map.ContainsKey).Select(id => map[id]).ToList();
    }

    private static GrammarItemResponse MapGrammarRow(DbDataReader r, StaticLookupMaps maps)
    {
        var id = r.GetString(0);
        var rawExamples = NihongoDatabase.ParseExamples(r.GetString(7));
        var (meaningVi, notesVi, examplesVi) = maps.GrammarVi.TryGetValue(id, out var ov) ? ov : ("", "", (IReadOnlyList<string>)[]);
        maps.GrammarEnrichment.TryGetValue(id, out var enrich);

        var examples = new List<ExampleResponse>(rawExamples.Count + (enrich?.ExtraExamples.Count ?? 0));
        var seenJa = new HashSet<string>(StringComparer.Ordinal);
        for (var idx = 0; idx < rawExamples.Count; idx++)
        {
            var ex = rawExamples[idx];
            var vi = idx < examplesVi.Count && !string.IsNullOrWhiteSpace(examplesVi[idx])
                ? examplesVi[idx]
                : (enrich is not null && idx < enrich.ExistingVi.Count && !string.IsNullOrWhiteSpace(enrich.ExistingVi[idx])
                    ? enrich.ExistingVi[idx]
                    : ex.Vietnamese);
            var label = enrich is not null && idx < enrich.ExistingLabels.Count ? enrich.ExistingLabels[idx] : "";
            seenJa.Add(ex.Japanese);
            examples.Add(ex with
            {
                Vietnamese = vi,
                Ruby = maps.Annotator.Annotate(ex.Japanese),
                Label = label,
            });
        }

        if (enrich is not null)
        {
            foreach (var extra in enrich.ExtraExamples)
            {
                if (!seenJa.Add(extra.Japanese)) continue;
                examples.Add(extra with { Ruby = maps.Annotator.Annotate(extra.Japanese) });
            }
        }

        var notes = !string.IsNullOrWhiteSpace(notesVi) ? notesVi : r.GetString(8);
        var tier = enrich?.ComplexityTier ?? (examples.Count >= 5 ? "complex" : examples.Count >= 4 ? "medium" : "simple");
        return new(id, r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), meaningVi, r.GetString(5), r.GetString(6), notes, examples, tier);
    }

    private (IReadOnlyList<StrokePathResponse>, IReadOnlyList<KanjiComponentResponse>) ReadKanjiStructureFromCatalog(string ch, StaticLookupMaps maps)
    {
        using var cat = db.OpenCatalog();
        return ReadKanjiStructure(cat, ch, maps);
    }

    private static (IReadOnlyList<StrokePathResponse>, IReadOnlyList<KanjiComponentResponse>) ReadKanjiStructure(DbConnection cat, string ch, StaticLookupMaps maps)
    {
        var payload = NihongoDatabase.ScalarString(cat, "SELECT payload FROM kanji_structure WHERE character = @ch", ("@ch", ch));
        if (string.IsNullOrWhiteSpace(payload)) return ([], []);
        try
        {
            using var doc = JsonDocument.Parse(payload);
            var root = doc.RootElement;
            var strokeToComp = new Dictionary<int, string>();
            var compOrder = new List<string>();
            var compMap = new Dictionary<string, (string Id, string Pos, HashSet<int> Strokes)>(StringComparer.Ordinal);
            if (root.TryGetProperty("components", out var cArr) && cArr.ValueKind == JsonValueKind.Array)
            {
                foreach (var c in cArr.EnumerateArray())
                {
                    var el = c.TryGetProperty("element", out var e) ? e.GetString() ?? "" : "";
                    if (el.Length == 0) continue;
                    var cid = c.TryGetProperty("id", out var id) ? id.GetString() ?? el : el;
                    var pos = c.TryGetProperty("position", out var posEl) ? posEl.GetString() ?? "" : "";
                    if (!compMap.TryGetValue(el, out var entry))
                    {
                        entry = (cid, pos, new HashSet<int>());
                        compMap[el] = entry;
                        compOrder.Add(el);
                    }
                    var snProp = c.TryGetProperty("strokes", out var s1) && s1.ValueKind == JsonValueKind.Array ? s1
                        : c.TryGetProperty("strokeNumbers", out var s2) && s2.ValueKind == JsonValueKind.Array ? s2 : default;
                    if (snProp.ValueKind == JsonValueKind.Array)
                    {
                        foreach (var n in snProp.EnumerateArray())
                        {
                            var num = n.GetInt32();
                            entry.Strokes.Add(num);
                            if (el != ch) strokeToComp[num] = entry.Id;
                        }
                    }
                }
            }
            var subOrder = compOrder.Where(el => el != ch).ToList();
            var finalOrder = subOrder.Count > 0 ? subOrder : compOrder;
            var comps = new List<KanjiComponentResponse>(finalOrder.Count);
            foreach (var el in finalOrder)
            {
                var entry = compMap[el];
                var (name, meaning) = LookupComponentVi(el, maps);
                comps.Add(new(entry.Id, el, name, meaning, entry.Pos, entry.Strokes.OrderBy(x => x).ToArray()));
            }
            var strokes = new List<StrokePathResponse>();
            if (root.TryGetProperty("strokes", out var sArr) && sArr.ValueKind == JsonValueKind.Array)
            {
                foreach (var s in sArr.EnumerateArray())
                {
                    var order = s.TryGetProperty("number", out var o) ? o.GetInt32()
                        : s.TryGetProperty("order", out var o2) ? o2.GetInt32() : strokes.Count + 1;
                    var path = s.TryGetProperty("data", out var p) ? p.GetString() ?? ""
                        : s.TryGetProperty("path", out var p2) ? p2.GetString() ?? "" : "";
                    var cid = strokeToComp.GetValueOrDefault(order, "");
                    if (path.Length > 0) strokes.Add(new(order, path, cid));
                }
            }
            return (strokes, comps);
        }
        catch { return ([], []); }
    }

    private static (string Name, string Meaning) LookupComponentVi(string el, StaticLookupMaps maps)
    {
        if (maps.ComponentVi.TryGetValue(el, out var hit)) return hit;
        var hv = maps.HanViet.GetValueOrDefault(el, "");
        var vi = maps.KanjiVi.GetValueOrDefault(el, "");
        var hasHv = hv.Length > 0 && hv != "—";
        if (hasHv || vi.Length > 0)
        {
            var titleName = hasHv
                ? CultureInfo.CurrentCulture.TextInfo.ToTitleCase(hv.Split(',')[0].Trim().ToLowerInvariant())
                : vi.Split([';', ','], StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)[0];
            return (titleName, vi.Length > 0 ? vi : "Thành phần cấu tạo chữ");
        }
        return ("Bộ " + el, "Thành phần cấu tạo chữ");
    }

    private IReadOnlyList<KanjiCompoundResponse> ReadKanjiCompounds(DbConnection core, string ch, StaticLookupMaps maps)
    {
        if (!maps.KanjiCompoundIds.TryGetValue(ch, out var topIds) || topIds.Length == 0) return [];

        var byId = new Dictionary<string, KanjiCompoundResponse>(topIds.Length, StringComparer.Ordinal);
        using var cmd = core.CreateCommand();
        var pNames = new List<string>(topIds.Length);
        for (var i = 0; i < topIds.Length; i++)
        {
            var p = $"@id{i}";
            pNames.Add(p);
            NihongoDatabase.AddParam(cmd, p, topIds[i]);
        }
        cmd.CommandText = db.IsSqlServer
            ? $"SELECT id, word, reading, level, meanings, ISNULL(examples, N'[]') FROM dbo.vocab WHERE id IN ({string.Join(", ", pNames)})"
            : $"SELECT id, word, reading, level, meanings, COALESCE(examples, '[]') FROM vocab WHERE id IN ({string.Join(", ", pNames)})";

        using var r = cmd.ExecuteReader();
        while (r.Read())
        {
            var id = r.GetString(0);
            var word = r.GetString(1);
            var reading = r.GetString(2);
            var vi = maps.VocabVi.GetValueOrDefault((word, reading), "");
            if (string.IsNullOrWhiteSpace(vi)) vi = string.Join("; ", NihongoDatabase.ParseStringArray(r.GetString(4)).Take(2));
            var hv = db.ComposeHanViet(word, maps);
            var examples = NihongoDatabase.ParseExamples(r.IsDBNull(5) ? "[]" : r.GetString(5));
            var bestEx = examples
                .Where(e => e.Japanese.Contains(word, StringComparison.Ordinal))
                .OrderBy(e => e.Japanese.Length)
                .FirstOrDefault() ?? examples.OrderBy(e => e.Japanese.Length).FirstOrDefault();
            var exRuby = bestEx is not null ? maps.Annotator.Annotate(bestEx.Japanese, word, reading) : null;
            byId[id] = new(id, word, reading, hv, vi, r.GetString(3),
                bestEx?.Japanese ?? "", bestEx?.English ?? "", exRuby);
        }

        return topIds.Where(byId.ContainsKey).Select(id => byId[id]).ToArray();
    }
}
