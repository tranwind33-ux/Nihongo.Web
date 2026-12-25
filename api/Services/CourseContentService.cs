using System.Collections.Concurrent;
using System.Text.Json;
using Nihongo.Api.Contracts;
using Nihongo.Api.Infrastructure;

namespace Nihongo.Api.Services;

/// <summary>Serves N3 Course (24 chapters + curated Vietnamese grammar quizzes) and Classroom study materials.</summary>
public sealed class CourseContentService(NihongoDatabase db, CatalogService catalog)
{
    private readonly object _initLock = new();
    private IReadOnlyList<ClassroomSourceRow>? _classroomRowsCache;
    private IReadOnlyList<ClassroomSourceDto>? _classroomSourcesCache;
    private Dictionary<string, List<ClassroomSourceRow>>? _kanjiToClassroomRows;
    private readonly ConcurrentDictionary<string, ClassroomStaticItems> _classroomItemsCache = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, KanjiDocumentsDto> _kanjiDocsCache = new(StringComparer.Ordinal);

    private IReadOnlyList<N3LessonMeta>? _n3MetaCache;
    private IReadOnlyDictionary<string, N3GrammarOverlay>? _n3GrammarOverlayCache;
    private readonly ConcurrentDictionary<string, N3LessonDetailDto> _n3LessonStaticCache = new(StringComparer.Ordinal);

    // =========================================================================
    // CLASSROOM SOURCES & KANJI DOCUMENTS
    // =========================================================================
    public IReadOnlyList<ClassroomSourceDto> GetClassroomSources()
    {
        EnsureClassroomIndexLoaded();
        return _classroomSourcesCache!;
    }

    public ClassroomSourceItemsDto? GetClassroomItems(string sourceId)
    {
        if (string.IsNullOrWhiteSpace(sourceId) || sourceId.Contains("..")) return null;
        EnsureClassroomIndexLoaded();

        if (!_classroomItemsCache.TryGetValue(sourceId, out var staticItems))
        {
            var row = _classroomRowsCache!.FirstOrDefault(x => x.Id == sourceId);
            if (row is null) return null;

            var kanji = catalog.GetKanjiSummariesByCharacters(row.Characters);
            var vocab = ParseClassroomVocab(row.Id, row.VocabJson, db);
            staticItems = new ClassroomStaticItems(row.Id, row.Title, kanji, vocab);
            _classroomItemsCache[sourceId] = staticItems;
        }

        var remembered = catalog.GetRememberedKanjiSet();
        var liveKanji = staticItems.Kanji.Select(k => k with { Remembered = remembered.Contains(k.Character) }).ToArray();
        return new(staticItems.Id, staticItems.Title, liveKanji, staticItems.Vocabulary);
    }

    public KanjiDocumentsDto GetKanjiDocuments(string character)
    {
        if (string.IsNullOrWhiteSpace(character)) return new("", []);
        if (_kanjiDocsCache.TryGetValue(character, out var cached)) return cached;

        EnsureClassroomIndexLoaded();
        var sources = new List<KanjiDocSourceDto>();
        if (_kanjiToClassroomRows!.TryGetValue(character, out var matchedRows))
        {
            foreach (var row in matchedRows)
            {
                if (row.DirectoryName.Length == 0 || row.DirectoryName.Contains("..")) continue;
                var pages = CollectClassroomPages(row.DirectoryName);
                if (pages.Count > 0) sources.Add(new(row.Id, row.Title, pages));
            }
        }
        return _kanjiDocsCache[character] = new(character, sources);
    }

    private static bool IsSafePathSegment(string? segment)
    {
        if (string.IsNullOrWhiteSpace(segment)) return false;
        if (segment.Contains("..", StringComparison.Ordinal)) return false;
        if (segment.IndexOfAny(['/', '\\', ':', '\0']) >= 0) return false;
        if (Path.IsPathRooted(segment)) return false;
        return segment.IndexOfAny(Path.GetInvalidFileNameChars()) < 0;
    }

    public (string Path, string ContentType)? ResolveClassroomAsset(string dirName, string folder, string fileName)
    {
        if (folder is not ("images" or "pages")) return null;
        if (!IsSafePathSegment(dirName) || !IsSafePathSegment(fileName)) return null;

        var ext = Path.GetExtension(fileName).ToLowerInvariant();
        var ct = ext switch
        {
            ".jpg" or ".jpeg" => "image/jpeg",
            ".png" => "image/png",
            ".webp" => "image/webp",
            _ => null,
        };
        if (ct is null) return null;

        var classroomRoot = Path.GetFullPath(Path.Combine(db.DataRoot, "Classroom"));
        var rootWithSep = classroomRoot.EndsWith(Path.DirectorySeparatorChar)
            ? classroomRoot
            : classroomRoot + Path.DirectorySeparatorChar;
        var full = Path.GetFullPath(Path.Combine(classroomRoot, dirName, folder, fileName));
        var cmp = OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
        if (!full.StartsWith(rootWithSep, cmp)) return null;
        if (!File.Exists(full)) return null;
        return (full, ct);
    }

    // =========================================================================
    // N3 COURSE
    // =========================================================================
    public N3CourseOverviewDto GetN3Course()
    {
        var metas = LoadN3MetaList();
        var progress = LoadCourseProgress();
        var lessons = new List<N3LessonSummaryDto>(metas.Count);
        foreach (var m in metas)
        {
            progress.TryGetValue(m.Id, out var best);
            var completed = best is not null && best.Total > 0 && best.Correct * 100 >= best.Total * 80;
            lessons.Add(new(m.Id, m.Order, m.Title, m.Goal,
                m.VocabCount, m.KanjiCount, m.GrammarCount, m.QuestionCount,
                best?.Correct, best?.Total, completed));
        }
        return new("Khóa N3", "24 chương theo tình huống — học trọn bộ Từ & chữ, Ngữ pháp, Đọc nghe và Kiểm tra.",
            lessons.Count(x => x.IsCompleted), lessons.Count, lessons);
    }

    public N3LessonDetailDto? GetN3Lesson(string lessonId)
    {
        if (!_n3LessonStaticCache.TryGetValue(lessonId, out var staticDetail))
        {
            staticDetail = BuildN3LessonStatic(lessonId);
            if (staticDetail is null) return null;
            _n3LessonStaticCache[lessonId] = staticDetail;
        }

        var progress = LoadCourseProgress();
        progress.TryGetValue(lessonId, out var best);
        var remembered = catalog.GetRememberedKanjiSet();
        var liveKanji = staticDetail.Kanji.Select(k => k with { Remembered = remembered.Contains(k.Character) }).ToArray();
        return staticDetail with { Kanji = liveKanji, BestCorrect = best?.Correct, BestTotal = best?.Total };
    }

    public void CompleteN3Lesson(string lessonId, CompleteLessonRequest req)
    {
        var progress = LoadCourseProgress();
        if (!progress.TryGetValue(lessonId, out var old) || req.Correct >= old.Correct)
            progress[lessonId] = new CourseBest(req.Correct, Math.Max(1, req.Total), DateTimeOffset.UtcNow);
        db.SaveUserDocumentJson("course-progress-web", JsonSerializer.Serialize(progress));
    }

    private void EnsureClassroomIndexLoaded()
    {
        if (_classroomRowsCache is not null) return;
        lock (_initLock)
        {
            if (_classroomRowsCache is not null) return;
            var rows = new List<ClassroomSourceRow>(64);
            if (db.IsSqlServer)
            {
                try
                {
                    using var con = db.OpenSqlServer();
                    using var cmd = con.CreateCommand();
                    cmd.CommandText = "SELECT id, title, directory_name, kanji_count, vocab_count, characters_json, vocab_json FROM dbo.classroom_sources ORDER BY sort_order";
                    using var r = cmd.ExecuteReader();
                    while (r.Read())
                    {
                        var chars = NihongoDatabase.ParseStringArray(r.GetString(5)).ToArray();
                        rows.Add(new(r.GetString(0), r.GetString(1), r.GetString(2), r.GetInt32(3), r.GetInt32(4), chars, r.GetString(6)));
                    }
                }
                catch { }
            }

            if (rows.Count == 0)
            {
                var idxPath = Path.Combine(db.DataRoot, "Classroom", "index.json");
                if (File.Exists(idxPath))
                {
                    using var doc = JsonDocument.Parse(File.ReadAllText(idxPath));
                    var arr = doc.RootElement.ValueKind == JsonValueKind.Array ? doc.RootElement
                        : doc.RootElement.TryGetProperty("sources", out var s) ? s : default;
                    if (arr.ValueKind == JsonValueKind.Array)
                    {
                        foreach (var el in arr.EnumerateArray())
                        {
                            var id = NihongoDatabase.Str(el, "id");
                            if (id.Length == 0) continue;
                            var dirName = NihongoDatabase.Str(el, "directoryName");
                            var chars = el.TryGetProperty("characters", out var chArr) && chArr.ValueKind == JsonValueKind.Array
                                ? chArr.EnumerateArray().Select(x => x.GetString() ?? "").Where(x => x.Length > 0).ToArray() : [];
                            var kc = el.TryGetProperty("kanjiCount", out var kp) && kp.ValueKind == JsonValueKind.Number ? kp.GetInt32() : chars.Length;
                            var vc = el.TryGetProperty("vocabularyCount", out var vp) && vp.ValueKind == JsonValueKind.Number ? vp.GetInt32() : 0;
                            var vocabJson = "[]";
                            if (dirName.Length > 0 && !dirName.Contains(".."))
                            {
                                var catPath = Path.Combine(db.DataRoot, "Classroom", dirName, "catalog.json");
                                if (File.Exists(catPath))
                                {
                                    using var cat = JsonDocument.Parse(File.ReadAllText(catPath));
                                    if (cat.RootElement.TryGetProperty("vocabulary", out var vArr) && vArr.ValueKind == JsonValueKind.Array)
                                        vocabJson = vArr.GetRawText();
                                }
                            }
                            rows.Add(new(id, NihongoDatabase.Str(el, "title"), dirName, kc, vc, chars, vocabJson));
                        }
                    }
                }
            }

            var dtoList = rows.Where(x => x.KanjiCount > 0 || x.VocabCount > 0)
                .Select(x => new ClassroomSourceDto(x.Id, x.Title, x.KanjiCount, x.VocabCount)).ToArray();

            var byKanji = new Dictionary<string, List<ClassroomSourceRow>>(1024, StringComparer.Ordinal);
            foreach (var row in rows)
            {
                foreach (var ch in row.Characters)
                {
                    if (!byKanji.TryGetValue(ch, out var list))
                        byKanji[ch] = list = new List<ClassroomSourceRow>(2);
                    list.Add(row);
                }
            }

            _kanjiToClassroomRows = byKanji;
            _classroomSourcesCache = dtoList;
            _classroomRowsCache = rows;
        }
    }

    private static IReadOnlyList<VocabularyItemResponse> ParseClassroomVocab(string sourceId, string vocabJson, NihongoDatabase db)
    {
        if (string.IsNullOrWhiteSpace(vocabJson) || vocabJson == "[]") return [];
        var maps = db.GetLookupMaps();
        var vocab = new List<VocabularyItemResponse>();
        try
        {
            using var doc = JsonDocument.Parse(vocabJson);
            if (doc.RootElement.ValueKind != JsonValueKind.Array) return [];
            var idx = 0;
            foreach (var v in doc.RootElement.EnumerateArray())
            {
                var core = v.TryGetProperty("item", out var inner) && inner.ValueKind == JsonValueKind.Object ? inner : v;
                var word = NihongoDatabase.Str(core, "word");
                if (word.Length == 0) continue;
                var id = NihongoDatabase.Str(core, "id") is { Length: > 0 } cid ? cid : $"{sourceId}-v{idx++}";
                var reading = NihongoDatabase.Str(core, "reading") is { Length: > 0 } rd ? rd : NihongoDatabase.Str(v, "sourceFurigana");
                var romaji = NihongoDatabase.Str(core, "romaji");
                var lv = NihongoDatabase.Str(core, "level") is { Length: > 0 } l ? l : "N3";
                var meaningVi = NihongoDatabase.Str(v, "meaningVi") is { Length: > 0 } vi ? vi : NihongoDatabase.Str(core, "meaningVi");
                var meaningsEn = core.TryGetProperty("meanings", out var mArr) && mArr.ValueKind == JsonValueKind.Array
                    ? mArr.EnumerateArray().Select(x => x.GetString() ?? "").Where(x => x.Length > 0).ToArray() : [];
                var examples = new List<ExampleResponse>();
                if (core.TryGetProperty("examples", out var exArr) && exArr.ValueKind == JsonValueKind.Array)
                {
                    foreach (var ex in exArr.EnumerateArray())
                    {
                        var ja = NihongoDatabase.Str(ex, "japanese"); if (ja.Length == 0) ja = NihongoDatabase.Str(ex, "ja");
                        var en = NihongoDatabase.Str(ex, "english"); if (en.Length == 0) en = NihongoDatabase.Str(ex, "en");
                        var exVi = NihongoDatabase.Str(ex, "vietnamese"); if (exVi.Length == 0) exVi = NihongoDatabase.Str(ex, "vi");
                        if (ja.Length > 0) examples.Add(new(ja, en, exVi));
                    }
                }
                vocab.Add(new(id, word, reading, romaji, lv, meaningVi, meaningsEn, db.AnnotateExamples(examples, maps, word, reading), db.ComposeHanViet(word, maps)));
            }
        }
        catch { }
        return vocab;
    }

    private List<KanjiDocPageDto> CollectClassroomPages(string dirName)
    {
        var pages = new List<KanjiDocPageDto>();
        foreach (var folder in new[] { "pages", "images" })
        {
            var dir = Path.Combine(db.DataRoot, "Classroom", dirName, folder);
            if (!Directory.Exists(dir)) continue;
            var files = Directory.GetFiles(dir)
                .Where(f => Path.GetExtension(f).ToLowerInvariant() is ".jpg" or ".jpeg" or ".png" or ".webp")
                .OrderBy(f => f, StringComparer.OrdinalIgnoreCase)
                .ToArray();
            for (var i = 0; i < files.Length; i++)
            {
                var name = Path.GetFileName(files[i]);
                var url = $"/api/classroom/asset/{Uri.EscapeDataString(dirName)}/{folder}/{Uri.EscapeDataString(name)}";
                pages.Add(new(url, $"{(folder == "pages" ? "Trang" : "Tài liệu")} {i + 1}/{files.Length}"));
            }
            if (pages.Count > 0) break;
        }
        return pages;
    }

    private IReadOnlyDictionary<string, N3GrammarOverlay> LoadN3GrammarOverlays()
    {
        if (_n3GrammarOverlayCache is not null) return _n3GrammarOverlayCache;
        lock (_initLock)
        {
            if (_n3GrammarOverlayCache is not null) return _n3GrammarOverlayCache;
            var map = new Dictionary<string, N3GrammarOverlay>(128, StringComparer.Ordinal);
            var path = Path.Combine(db.DataRoot, "Courses", "N3", "grammar-vi.json");
            if (File.Exists(path))
            {
                try
                {
                    using var doc = JsonDocument.Parse(File.ReadAllText(path));
                    if (doc.RootElement.TryGetProperty("entries", out var arr) && arr.ValueKind == JsonValueKind.Array)
                    {
                        foreach (var el in arr.EnumerateArray())
                        {
                            var gid = NihongoDatabase.Str(el, "grammarId");
                            if (gid.Length == 0) continue;
                            N3QuestionDto? qDto = null;
                            if (el.TryGetProperty("question", out var qEl) && qEl.ValueKind == JsonValueKind.Object)
                            {
                                var prompt = NihongoDatabase.Str(qEl, "prompt");
                                var opts = qEl.TryGetProperty("options", out var oArr) && oArr.ValueKind == JsonValueKind.Array
                                    ? oArr.EnumerateArray().Select(x => x.GetString() ?? "").ToArray() : [];
                                var ci = qEl.TryGetProperty("correctIndex", out var ciEl) ? ciEl.GetInt32() : 0;
                                var kind = NihongoDatabase.Str(qEl, "kind") is { Length: > 0 } k ? k : "grammar";
                                if (prompt.Length > 0 && opts.Length > 0)
                                    qDto = new(prompt, opts, ci, NihongoDatabase.Str(qEl, "explanation"), kind);
                            }
                            map[gid] = new(gid, NihongoDatabase.Str(el, "meaningVi"), NihongoDatabase.Str(el, "explanationVi"),
                                NihongoDatabase.Str(el, "exampleJapanese"), NihongoDatabase.Str(el, "exampleVietnamese"), qDto);
                        }
                    }
                }
                catch { }
            }
            return _n3GrammarOverlayCache = map;
        }
    }

    private IReadOnlyList<N3LessonMeta> LoadN3MetaList()
    {
        if (_n3MetaCache is not null) return _n3MetaCache;
        var overlays = LoadN3GrammarOverlays();
        lock (_initLock)
        {
            if (_n3MetaCache is not null) return _n3MetaCache;
            var list = new List<N3LessonMeta>(24);
            if (db.IsSqlServer)
            {
                try
                {
                    using var con = db.OpenSqlServer();
                    using var cmd = con.CreateCommand();
                    cmd.CommandText = "SELECT lesson_id, lesson_order, title, goal, payload FROM dbo.course_lessons WHERE course_id = N'N3' ORDER BY lesson_order";
                    using var r = cmd.ExecuteReader();
                    while (r.Read())
                    {
                        using var pDoc = JsonDocument.Parse(r.GetString(4));
                        var l = pDoc.RootElement;
                        var gqCount = CountOverlayQuestions(l, overlays);
                        list.Add(new(r.GetString(0), r.GetInt32(1), r.GetString(2), r.GetString(3),
                            NihongoDatabase.ArrayLen(l, "vocabularyIds"), NihongoDatabase.ArrayLen(l, "kanjiCharacters"),
                            NihongoDatabase.ArrayLen(l, "grammarIds"), gqCount + NihongoDatabase.ArrayLen(l, "questions")));
                    }
                    if (list.Count > 0) return _n3MetaCache = list;
                }
                catch { }
            }

            var path = Path.Combine(db.DataRoot, "Courses", "N3", "course.json");
            if (File.Exists(path))
            {
                using var doc = JsonDocument.Parse(File.ReadAllText(path));
                if (doc.RootElement.TryGetProperty("lessons", out var arr))
                {
                    foreach (var l in arr.EnumerateArray())
                    {
                        var ord = l.TryGetProperty("order", out var o) ? o.GetInt32() : list.Count + 1;
                        var gqCount = CountOverlayQuestions(l, overlays);
                        list.Add(new(NihongoDatabase.Str(l, "id"), ord, NihongoDatabase.Str(l, "title"), NihongoDatabase.Str(l, "goal"),
                            NihongoDatabase.ArrayLen(l, "vocabularyIds"), NihongoDatabase.ArrayLen(l, "kanjiCharacters"),
                            NihongoDatabase.ArrayLen(l, "grammarIds"), gqCount + NihongoDatabase.ArrayLen(l, "questions")));
                    }
                }
            }
            return _n3MetaCache = list.OrderBy(x => x.Order).ToArray();
        }
    }

    private static int CountOverlayQuestions(JsonElement lessonEl, IReadOnlyDictionary<string, N3GrammarOverlay> overlays)
    {
        if (!lessonEl.TryGetProperty("grammarIds", out var gArr) || gArr.ValueKind != JsonValueKind.Array) return 0;
        var count = 0;
        foreach (var gidEl in gArr.EnumerateArray())
            if (overlays.TryGetValue(gidEl.GetString() ?? "", out var ov) && ov.Question is not null) count++;
        return count;
    }

    private N3LessonDetailDto? BuildN3LessonStatic(string lessonId)
    {
        JsonDocument? ownedDoc = null;
        JsonElement? found = null;
        if (db.IsSqlServer)
        {
            try
            {
                using var con = db.OpenSqlServer();
                using var cmd = con.CreateCommand();
                cmd.CommandText = "SELECT payload FROM dbo.course_lessons WHERE course_id = N'N3' AND lesson_id = @id";
                cmd.Parameters.AddWithValue("@id", lessonId);
                if (cmd.ExecuteScalar() is string payload && payload.Length > 0)
                {
                    ownedDoc = JsonDocument.Parse(payload);
                    found = ownedDoc.RootElement;
                }
            }
            catch { }
        }
        if (found is null)
        {
            var path = Path.Combine(db.DataRoot, "Courses", "N3", "course.json");
            if (!File.Exists(path)) return null;
            ownedDoc = JsonDocument.Parse(File.ReadAllText(path));
            if (ownedDoc.RootElement.TryGetProperty("lessons", out var arr))
                foreach (var l in arr.EnumerateArray())
                    if (NihongoDatabase.Str(l, "id") == lessonId) { found = l; break; }
        }
        using var _ = ownedDoc;
        if (found is not { } lesson) return null;

        var vocabIds = lesson.TryGetProperty("vocabularyIds", out var vIds) && vIds.ValueKind == JsonValueKind.Array
            ? vIds.EnumerateArray().Select(x => x.GetString() ?? "").Where(s => s.Length > 0).ToArray() : [];
        var kanjiChars = lesson.TryGetProperty("kanjiCharacters", out var kArr) && kArr.ValueKind == JsonValueKind.Array
            ? kArr.EnumerateArray().Select(x => x.GetString() ?? "").Where(s => s.Length > 0).ToArray() : [];
        var grammarIds = lesson.TryGetProperty("grammarIds", out var gArr) && gArr.ValueKind == JsonValueKind.Array
            ? gArr.EnumerateArray().Select(x => x.GetString() ?? "").Where(s => s.Length > 0).ToArray() : [];

        var overlays = LoadN3GrammarOverlays();
        var vocab = catalog.GetVocabularyByIds(vocabIds);
        var kanji = catalog.GetKanjiSummariesByCharacters(kanjiChars);
        var rawGrammar = catalog.GetGrammarByIds(grammarIds);
        var grammar = rawGrammar.Select(g =>
        {
            if (!overlays.TryGetValue(g.Id, out var ov)) return g;
            var meaningVi = ov.MeaningVi.Length > 0 ? ov.MeaningVi : g.MeaningVi;
            var notes = ov.ExplanationVi.Length > 0 ? ov.ExplanationVi : g.Notes;
            var examples = g.Examples.ToList();
            if (ov.ExampleJapanese.Length > 0 && !examples.Any(e => e.Japanese == ov.ExampleJapanese))
                examples.Insert(0, new(ov.ExampleJapanese, "", ov.ExampleVietnamese, db.GetLookupMaps().Annotator.Annotate(ov.ExampleJapanese)));
            return g with { MeaningVi = meaningVi, Notes = notes, Examples = examples };
        }).ToArray();

        string rTitle = "", rJa = "", rVi = "";
        if (lesson.TryGetProperty("reading", out var rd) && rd.ValueKind == JsonValueKind.Object)
        {
            rTitle = NihongoDatabase.Str(rd, "title"); rJa = NihongoDatabase.Str(rd, "japanese"); rVi = NihongoDatabase.Str(rd, "vietnamese");
        }

        var dialogue = new List<N3DialogueLineDto>();
        if (lesson.TryGetProperty("dialogue", out var dlg) && dlg.ValueKind == JsonValueKind.Object)
        {
            if (dlg.TryGetProperty("lines", out var lines) && lines.ValueKind == JsonValueKind.Array)
            {
                foreach (var ln in lines.EnumerateArray())
                    dialogue.Add(new(NihongoDatabase.Str(ln, "speaker"), NihongoDatabase.Str(ln, "japanese"), NihongoDatabase.Str(ln, "vietnamese")));
            }
            else
            {
                var jaLines = NihongoDatabase.Str(dlg, "japanese").Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                var viLines = NihongoDatabase.Str(dlg, "vietnamese").Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                for (var i = 0; i < jaLines.Length; i++)
                {
                    var ja = jaLines[i];
                    var vi = i < viLines.Length ? viLines[i] : "";
                    var colon = ja.IndexOfAny(['：', ':']);
                    var speaker = colon > 0 && colon <= 4 ? ja[..colon].Trim() : $"Người {i % 2 + 1}";
                    var jaBody = colon > 0 && colon <= 4 ? ja[(colon + 1)..].Trim() : ja;
                    var viColon = vi.IndexOfAny(['：', ':']);
                    var viBody = viColon > 0 && viColon <= 4 ? vi[(viColon + 1)..].Trim() : vi;
                    dialogue.Add(new(speaker, jaBody, viBody));
                }
            }
        }

        var questions = new List<N3QuestionDto>();
        foreach (var gid in grammarIds)
            if (overlays.TryGetValue(gid, out var ov) && ov.Question is not null)
                questions.Add(ov.Question);

        if (lesson.TryGetProperty("questions", out var qArr) && qArr.ValueKind == JsonValueKind.Array)
        {
            foreach (var q in qArr.EnumerateArray())
            {
                var opts = q.TryGetProperty("options", out var oArr) && oArr.ValueKind == JsonValueKind.Array
                    ? oArr.EnumerateArray().Select(x => x.GetString() ?? "").ToArray() : [];
                var correctIdx = q.TryGetProperty("correctIndex", out var ci) ? ci.GetInt32() : 0;
                var kind = NihongoDatabase.Str(q, "kind") is { Length: > 0 } k ? k : "reading";
                questions.Add(new(NihongoDatabase.Str(q, "prompt"), opts, correctIdx, NihongoDatabase.Str(q, "explanation"), kind));
            }
        }

        return new(lessonId, lesson.TryGetProperty("order", out var ord) ? ord.GetInt32() : 1,
            NihongoDatabase.Str(lesson, "title"), NihongoDatabase.Str(lesson, "goal"),
            vocab, kanji, grammar, rTitle, rJa, rVi, dialogue, questions, null, null);
    }

    private Dictionary<string, CourseBest> LoadCourseProgress()
    {
        var json = db.ReadUserDocumentJson("course-progress-web");
        if (string.IsNullOrWhiteSpace(json)) return new(StringComparer.Ordinal);
        try { return JsonSerializer.Deserialize<Dictionary<string, CourseBest>>(json, NihongoDatabase.JsonOpts) ?? new(StringComparer.Ordinal); }
        catch { return new(StringComparer.Ordinal); }
    }

    private sealed record ClassroomSourceRow(string Id, string Title, string DirectoryName, int KanjiCount, int VocabCount, string[] Characters, string VocabJson);
    private sealed record ClassroomStaticItems(string Id, string Title, IReadOnlyList<KanjiSummaryResponse> Kanji, IReadOnlyList<VocabularyItemResponse> Vocabulary);
    private sealed record N3LessonMeta(string Id, int Order, string Title, string Goal, int VocabCount, int KanjiCount, int GrammarCount, int QuestionCount);
    private sealed record N3GrammarOverlay(string GrammarId, string MeaningVi, string ExplanationVi, string ExampleJapanese, string ExampleVietnamese, N3QuestionDto? Question);
    private sealed record CourseBest(int Correct, int Total, DateTimeOffset CompletedAt);
}
