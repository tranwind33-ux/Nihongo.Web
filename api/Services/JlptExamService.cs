using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Nihongo.Api.Contracts;
using Nihongo.Api.Infrastructure;

namespace Nihongo.Api.Services;

/// <summary>
/// Generates multi-section, single-section, and weakness-targeted JLPT mock exams (N5-N1),
/// keeps answer keys strictly server-side during active sessions, grades submissions server-side,
/// computes per-Mondai speed/accuracy analytics, and persists full review history across SQL Server and SQLite.
/// </summary>
public sealed partial class JlptExamService(
    NihongoDatabase db,
    ReferenceContentService referenceContent,
    GameProgressService gameProgress,
    UserStateService userState)
{
    private readonly ConcurrentDictionary<string, IReadOnlyList<VocabRow>> _vocabPoolCache = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, IReadOnlyList<GrammarRow>> _grammarPoolCache = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, StoredExamSession> _activeSessions = new(StringComparer.Ordinal);

    private static readonly TimeSpan SessionLifetime = TimeSpan.FromHours(6);

    [GeneratedRegex(@"[\u4E00-\u9FFF]")]
    private static partial Regex KanjiRegex();

    [GeneratedRegex(@"[〜～~（）()\[\]【】\s・/／\+＋]")]
    private static partial Regex PatternTrimRegex();

    private static readonly LevelSpec[] Specs =
    [
        new("N5", "JLPT N5 — Sơ cấp 1", "Kiểm tra nền tảng bảng chữ, 800 từ vựng cơ bản, ngữ pháp sơ cấp và nghe hiểu hàng ngày.", 80, 25, 12,
            [
                new("vocab", "文字・語彙", "Chữ viết & Từ vựng", 60, 19, 10, 6),
                new("grammar", "文法", "Ngữ pháp", 40, 13, 8, 4),
                new("reading", "読解", "Đọc hiểu", 20, 6, 4, 3),
                new("listening", "聴解", "Nghe hiểu", 60, 19, 6, 3),
            ]),
        new("N4", "JLPT N4 — Sơ cấp 2", "Đánh giá năng lực đọc hiểu văn bản quen thuộc, chia thể cơ bản và hội thoại tự nhiên.", 90, 30, 14,
            [
                new("vocab", "文字・語彙", "Chữ viết & Từ vựng", 60, 19, 10, 6),
                new("grammar", "文法", "Ngữ pháp", 40, 13, 8, 4),
                new("reading", "読解", "Đọc hiểu", 20, 6, 5, 3),
                new("listening", "聴解", "Nghe hiểu", 60, 19, 7, 3),
            ]),
        new("N3", "JLPT N3 — Trung cấp", "Cấu trúc chuẩn 3 khối điểm (Ngôn ngữ · Đọc hiểu · Nghe hiểu), mức đỗ 95/180 và không liệt phần.", 95, 35, 15,
            [
                new("vocab", "文字・語彙", "Chữ viết & Từ vựng", 60, 19, 10, 6),
                new("grammar", "文法", "Ngữ pháp", 30, 10, 8, 4),
                new("reading", "読解", "Đọc hiểu", 30, 10, 6, 3),
                new("listening", "聴解", "Nghe hiểu", 60, 19, 8, 3),
            ]),
        new("N2", "JLPT N2 — Trung cao cấp", "Từ vựng Hán tự học thuật, cấu trúc ngữ pháp trang trọng, đọc hiểu và nghe hiểu công sở.", 90, 40, 15,
            [
                new("vocab", "文字・語彙", "Chữ viết & Từ vựng", 60, 19, 10, 6),
                new("grammar", "文法", "Ngữ pháp", 30, 10, 8, 4),
                new("reading", "読解", "Đọc hiểu", 30, 10, 6, 3),
                new("listening", "聴解", "Nghe hiểu", 60, 19, 8, 3),
            ]),
        new("N1", "JLPT N1 — Cao cấp", "Thử thách năng lực tiếng Nhật chuyên sâu, sắc thái tinh tế, văn bản trừu tượng và nghe nhanh.", 100, 45, 15,
            [
                new("vocab", "文字・語彙", "Chữ viết & Từ vựng", 60, 19, 10, 6),
                new("grammar", "文法", "Ngữ pháp", 30, 10, 8, 4),
                new("reading", "読解", "Đọc hiểu", 30, 10, 6, 3),
                new("listening", "聴解", "Nghe hiểu", 60, 19, 8, 3),
            ]),
    ];

    public JlptExamCatalogResponse GetCatalog()
    {
        var attempts = GetAttemptsForProfile(db.ProfileId, 30);
        var weakByLevel = LoadWeaknessCountsByLevel(db.ProfileId);
        var byLevel = attempts.GroupBy(a => a.Level, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key.ToUpperInvariant(), g => g.ToList(), StringComparer.OrdinalIgnoreCase);

        var levels = Specs.Select(spec =>
        {
            byLevel.TryGetValue(spec.Level, out var list);
            list ??= [];
            var official = list.Where(a => a.MaxScore == 180 && string.IsNullOrEmpty(a.FocusSection)).ToList();
            return new JlptLevelOverviewDto(
                Level: spec.Level,
                Title: spec.Title,
                Description: spec.Description,
                PassScore: spec.PassScore,
                MaxScore: 180,
                StandardDurationMinutes: spec.StandardMinutes,
                QuickDurationMinutes: spec.QuickMinutes,
                Sections: spec.Sections.Select(s => new JlptSectionBlueprintDto(s.Key, s.TitleJa, s.TitleVi, s.MaxScore, s.MinPassScore, s.StandardCount)).ToArray(),
                AttemptsCount: list.Count,
                BestScore: official.Count > 0 ? official.Max(a => a.TotalScore) : null,
                HasPassed: official.Any(a => a.Passed),
                WeaknessCount: weakByLevel.GetValueOrDefault(spec.Level, 0));
        }).ToArray();

        return new JlptExamCatalogResponse(levels, attempts);
    }

    public JlptExamPaperDto GenerateExam(string? levelRaw, string? modeRaw, string? sectionRaw = null, bool strictMode = false)
    {
        var level = NihongoDatabase.NormalizeLevel(levelRaw) ?? "N5";
        var normalizedMode = NormalizeMode(modeRaw);
        var focusSection = NormalizeSection(sectionRaw);
        if (normalizedMode == "section" && string.IsNullOrEmpty(focusSection))
            focusSection = "vocab";
        if (normalizedMode != "section")
            focusSection = normalizedMode == "weakness" ? "weakness" : "";

        var spec = Specs.First(s => s.Level == level);
        var rng = Random.Shared;

        var vocabPool = LoadLevelVocabPool(level);
        var grammarPool = LoadLevelGrammarPool(level);
        var sentencePassages = LoadReadingPool(level, grammarPool, vocabPool);

        var serverQuestions = new List<ServerExamQuestion>(40);
        var qNum = 1;
        JlptSectionBlueprintDto[] blueprintSections;
        string title;
        int durationMinutes;
        int maxScore;
        int passScore;

        if (normalizedMode == "section")
        {
            var secSpec = spec.Sections.First(s => s.Key == focusSection);
            var targetCount = focusSection switch
            {
                "vocab" => 12,
                "grammar" => 10,
                "reading" => 6,
                "listening" => 8,
                _ => secSpec.StandardCount,
            };
            var usedJa = new HashSet<string>(StringComparer.Ordinal);
            switch (focusSection)
            {
                case "vocab":
                    serverQuestions.AddRange(BuildVocabQuestions(vocabPool, targetCount, rng, ref qNum));
                    break;
                case "grammar":
                    serverQuestions.AddRange(BuildGrammarQuestions(grammarPool, targetCount, rng, ref qNum));
                    break;
                case "reading":
                    serverQuestions.AddRange(BuildReadingQuestions(sentencePassages, targetCount, usedJa, rng, ref qNum));
                    break;
                case "listening":
                    serverQuestions.AddRange(BuildListeningQuestions(sentencePassages, vocabPool, targetCount, usedJa, rng, ref qNum));
                    break;
            }
            var secPass = (int)Math.Ceiling(secSpec.MaxScore * 0.6);
            blueprintSections = [new(secSpec.Key, secSpec.TitleJa, secSpec.TitleVi, secSpec.MaxScore, secSpec.MinPassScore, serverQuestions.Count)];
            title = $"Luyện chuyên sâu {secSpec.TitleVi} — JLPT {level}";
            durationMinutes = focusSection is "reading" or "listening" ? 12 : 10;
            maxScore = secSpec.MaxScore;
            passScore = Math.Max(secSpec.MinPassScore, secPass);
        }
        else if (normalizedMode == "weakness")
        {
            var weakItems = LoadWeakItemsForExam(db.ProfileId, level);
            var weakVocabIds = weakItems.Where(w => w.Topic == "vocabulary").Select(w => w.ItemId).ToHashSet(StringComparer.Ordinal);
            var weakGrammarIds = weakItems.Where(w => w.Topic == "grammar").Select(w => w.ItemId).ToHashSet(StringComparer.Ordinal);

            var prioritizedVocab = vocabPool
                .OrderByDescending(v => weakVocabIds.Contains(v.Id) ? 1 : 0)
                .ThenBy(_ => rng.Next())
                .ToList();
            var prioritizedGrammar = grammarPool
                .OrderByDescending(g => weakGrammarIds.Contains(g.Id) ? 1 : 0)
                .ThenBy(_ => rng.Next())
                .ToList();

            var vocabQs = BuildVocabQuestions(prioritizedVocab, 8, rng, ref qNum, preservePriorityOrder: weakVocabIds.Count > 0);
            var grammarQs = BuildGrammarQuestions(prioritizedGrammar, 6, rng, ref qNum, preservePriorityOrder: weakGrammarIds.Count > 0);
            serverQuestions.AddRange(vocabQs);
            serverQuestions.AddRange(grammarQs);

            var vCount = serverQuestions.Count(q => q.SectionKey == "vocab");
            var gCount = serverQuestions.Count(q => q.SectionKey == "grammar");
            var secList = new List<JlptSectionBlueprintDto>(2);
            if (vCount > 0) secList.Add(new("vocab", "文字・語彙", "Từ vựng (Điểm yếu)", 60, 24, vCount));
            if (gCount > 0) secList.Add(new("grammar", "文法", "Ngữ pháp (Điểm yếu)", 40, 16, gCount));
            blueprintSections = [.. secList];
            title = $"Đề phục thù Điểm yếu — JLPT {level}";
            durationMinutes = 12;
            maxScore = blueprintSections.Sum(s => s.MaxScore);
            passScore = (int)Math.Round(maxScore * 0.7);
        }
        else
        {
            var rawSections = spec.Sections.Select(s => new JlptSectionBlueprintDto(
                s.Key, s.TitleJa, s.TitleVi, s.MaxScore, s.MinPassScore,
                normalizedMode == "quick" ? s.QuickCount : s.StandardCount)).ToArray();

            serverQuestions.AddRange(BuildVocabQuestions(vocabPool, rawSections[0].QuestionCount, rng, ref qNum));
            serverQuestions.AddRange(BuildGrammarQuestions(grammarPool, rawSections[1].QuestionCount, rng, ref qNum));

            var usedJa = new HashSet<string>(StringComparer.Ordinal);
            serverQuestions.AddRange(BuildReadingQuestions(sentencePassages, rawSections[2].QuestionCount, usedJa, rng, ref qNum));
            serverQuestions.AddRange(BuildListeningQuestions(sentencePassages, vocabPool, rawSections[3].QuestionCount, usedJa, rng, ref qNum));

            blueprintSections = rawSections.Select(s => s with
            {
                QuestionCount = serverQuestions.Count(q => q.SectionKey == s.Key)
            }).ToArray();

            title = normalizedMode == "quick" ? $"Thi thử nhanh {spec.Title}" : $"Kỳ thi chuẩn {spec.Title}";
            durationMinutes = normalizedMode == "quick" ? spec.QuickMinutes : spec.StandardMinutes;
            maxScore = 180;
            passScore = spec.PassScore;
        }

        var examId = Guid.NewGuid().ToString("N");
        var now = DateTimeOffset.UtcNow;
        var session = new StoredExamSession(
            ExamId: examId,
            ProfileId: db.ProfileId,
            Level: level,
            Mode: normalizedMode,
            FocusSection: focusSection,
            StrictMode: strictMode,
            Title: title,
            DurationMinutes: durationMinutes,
            MaxScore: maxScore,
            PassScore: passScore,
            Sections: blueprintSections,
            Questions: serverQuestions,
            CreatedAtUtc: now,
            ExpiresAtUtc: now.Add(SessionLifetime));

        PersistExamSession(session);

        var clientQuestions = serverQuestions.Select(q => new JlptExamQuestionDto(
            q.Id, q.SectionKey, q.MondaiCode, q.MondaiTitle,
            q.Prompt, q.SubPrompt, q.PassageJa, q.AudioTextJa, q.Options)).ToArray();

        return new JlptExamPaperDto(
            ExamId: examId,
            Level: level,
            Mode: normalizedMode,
            FocusSection: focusSection,
            StrictMode: strictMode,
            MaxAudioPlays: strictMode ? 2 : null,
            Title: title,
            DurationMinutes: durationMinutes,
            MaxScore: maxScore,
            PassScore: passScore,
            Sections: blueprintSections,
            Questions: clientQuestions);
    }

    public (JlptExamAttemptDetailDto? Detail, string? Error, int StatusCode) SubmitExam(JlptExamSubmitRequest req)
    {
        if (string.IsNullOrWhiteSpace(req.ExamId))
            return (null, "Thiếu mã phiên đề thi (examId).", StatusCodes.Status400BadRequest);

        var session = LoadExamSession(req.ExamId.Trim());
        if (session is null)
            return (null, "Phiên đề thi không tồn tại, đã nộp trước đó hoặc đã hết hạn. Vui lòng tạo đề mới.", StatusCodes.Status404NotFound);

        if (!string.Equals(session.ProfileId, db.ProfileId, StringComparison.Ordinal))
            return (null, "Phiên đề thi không thuộc tài khoản hiện tại.", StatusCodes.Status403Forbidden);

        var answerMap = new Dictionary<string, JlptExamAnswerSubmissionDto>(StringComparer.Ordinal);
        if (req.Answers is not null)
        {
            foreach (var a in req.Answers)
            {
                if (!string.IsNullOrWhiteSpace(a.QuestionId))
                    answerMap[a.QuestionId] = a;
            }
        }

        // Grade every question strictly on the server
        var reviewItems = new List<JlptExamReviewItemDto>(session.Questions.Count);
        foreach (var q in session.Questions)
        {
            answerMap.TryGetValue(q.Id, out var sub);
            int? picked = sub?.SelectedIndex is int idx && idx >= 0 && idx < q.Options.Count ? idx : null;
            var timeSpent = Math.Clamp(sub?.TimeSpentSeconds ?? 0, 0, 3600);
            var isCorrect = picked.HasValue && picked.Value == q.CorrectIndex;

            reviewItems.Add(new JlptExamReviewItemDto(
                Id: q.Id,
                SectionKey: q.SectionKey,
                MondaiCode: q.MondaiCode,
                MondaiTitle: q.MondaiTitle,
                Prompt: q.Prompt,
                SubPrompt: q.SubPrompt,
                PassageJa: q.PassageJa,
                AudioTextJa: q.AudioTextJa,
                Options: q.Options,
                CorrectIndex: q.CorrectIndex,
                SelectedIndex: picked,
                IsCorrect: isCorrect,
                TimeSpentSeconds: timeSpent,
                ExplanationVi: q.ExplanationVi,
                WeakTopic: q.WeakTopic,
                WeakItemId: q.WeakItemId,
                WeakPrompt: q.WeakPrompt,
                WeakHint: q.WeakHint,
                WeakAnswer: q.WeakAnswer));
        }

        var sectionResults = new List<JlptSectionResultDto>(session.Sections.Count);
        foreach (var bp in session.Sections)
        {
            var qs = reviewItems.Where(q => q.SectionKey == bp.Key).ToList();
            var total = qs.Count;
            var correct = qs.Count(q => q.IsCorrect);
            var score = total > 0 ? (int)Math.Round(bp.MaxScore * (double)correct / total) : 0;
            var passedSection = total == 0 || score >= bp.MinPassScore;
            var secSeconds = qs.Sum(q => q.TimeSpentSeconds);
            sectionResults.Add(new JlptSectionResultDto(
                bp.Key, bp.TitleVi, score, bp.MaxScore, bp.MinPassScore, passedSection, correct, total, secSeconds));
        }

        var mondaiStats = BuildMondaiStats(reviewItems);
        var totalScore = Math.Clamp(sectionResults.Sum(s => s.Score), 0, Math.Max(1, session.MaxScore));
        var correctCount = reviewItems.Count(q => q.IsCorrect);
        var totalQuestions = Math.Max(1, reviewItems.Count);
        var allSectionsPassed = sectionResults.All(s => s.PassedSection);
        var passed = totalScore >= session.PassScore && allSectionsPassed;
        var durationSeconds = Math.Clamp(req.DurationSeconds, 1, 7200);
        var strictMode = session.StrictMode || req.StrictMode;
        var focusViolations = Math.Clamp(req.FocusViolations, 0, 500);
        var focusAwaySeconds = Math.Clamp(req.FocusAwaySeconds, 0, 7200);
        var now = DateTimeOffset.UtcNow;
        var attemptId = Guid.NewGuid().ToString("N");

        var sectionsJson = JsonSerializer.Serialize(sectionResults);
        var reviewJson = JsonSerializer.Serialize(new StoredExamReview(mondaiStats, reviewItems));

        PersistCompletedAttempt(
            attemptId, session.ProfileId, session.Level, session.Mode, session.FocusSection,
            totalScore, session.MaxScore, session.PassScore, passed,
            correctCount, totalQuestions, durationSeconds, strictMode,
            focusViolations, focusAwaySeconds, sectionsJson, reviewJson, now);

        DeleteExamSession(session.ExamId);

        // Feed answered items into weakness tracker so Admin & adaptive games spot forgotten words
        foreach (var item in reviewItems.Take(60))
        {
            if (string.IsNullOrWhiteSpace(item.WeakItemId) || string.IsNullOrWhiteSpace(item.WeakPrompt)) continue;
            gameProgress.RecordWeakness(new RecordWeaknessRequest(
                Topic: item.WeakTopic,
                ItemId: item.WeakItemId,
                Prompt: item.WeakPrompt,
                Hint: item.WeakHint,
                Answer: item.WeakAnswer,
                Level: session.Level,
                IsCorrect: item.IsCorrect));
        }

        if (durationSeconds >= 5)
            userState.RecordStudyHeartbeat(Math.Min(durationSeconds, 300), "exam");

        var attemptDto = new JlptExamAttemptDto(
            attemptId, session.Level, session.Mode, totalScore, session.MaxScore, session.PassScore,
            passed, correctCount, totalQuestions, durationSeconds, sectionResults, now,
            session.FocusSection, strictMode, focusViolations, focusAwaySeconds, HasReviewDetail: true);

        return (new JlptExamAttemptDetailDto(attemptDto, mondaiStats, reviewItems), null, StatusCodes.Status200OK);
    }

    public JlptExamAttemptDetailDto? GetAttemptDetail(string attemptId)
    {
        if (string.IsNullOrWhiteSpace(attemptId)) return null;
        try
        {
            JlptExamAttemptDto? attempt = null;
            string reviewJson = "";

            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                db.EnsureAuthSqlServerSchema(con);
                using var cmd = con.CreateCommand();
                cmd.CommandText = """
                    SELECT id, level, mode, total_score, max_score, pass_score, passed,
                           correct_count, total_questions, duration_seconds, sections_json, completed_at_utc,
                           focus_section, strict_mode, focus_violations, focus_away_seconds, review_json
                    FROM dbo.user_jlpt_exams
                    WHERE id = @id AND profile_id = @p
                    """;
                cmd.Parameters.AddWithValue("@id", attemptId);
                cmd.Parameters.AddWithValue("@p", db.ProfileId);
                using var r = cmd.ExecuteReader();
                if (r.Read())
                {
                    reviewJson = r.IsDBNull(16) ? "" : r.GetString(16);
                    var ts = new DateTimeOffset(DateTime.SpecifyKind(r.GetDateTime(11), DateTimeKind.Utc));
                    attempt = new(
                        r.GetString(0), r.GetString(1), r.GetString(2), r.GetInt32(3), r.GetInt32(4),
                        r.GetInt32(5), r.GetBoolean(6), r.GetInt32(7), r.GetInt32(8), r.GetInt32(9),
                        ParseSections(r.GetString(10)), ts,
                        r.IsDBNull(12) ? "" : r.GetString(12),
                        !r.IsDBNull(13) && r.GetBoolean(13),
                        r.IsDBNull(14) ? 0 : r.GetInt32(14),
                        r.IsDBNull(15) ? 0 : r.GetInt32(15),
                        HasReviewDetail: !string.IsNullOrWhiteSpace(reviewJson));
                }
            }
            else
            {
                using var con = db.OpenUserDb();
                using var cmd = con.CreateCommand();
                cmd.CommandText = """
                    SELECT id, level, mode, total_score, max_score, pass_score, passed,
                           correct_count, total_questions, duration_seconds, sections_json, completed_at_utc,
                           focus_section, strict_mode, focus_violations, focus_away_seconds, review_json
                    FROM user_jlpt_exams
                    WHERE id = @id AND profile_id = @p
                    """;
                cmd.AddParam("@id", attemptId);
                cmd.AddParam("@p", db.ProfileId);
                using var r = cmd.ExecuteReader();
                if (r.Read())
                {
                    reviewJson = r.IsDBNull(16) ? "" : r.GetString(16);
                    var ts = DateTimeOffset.TryParse(r.GetString(11), CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var dto)
                        ? dto : DateTimeOffset.UtcNow;
                    attempt = new(
                        r.GetString(0), r.GetString(1), r.GetString(2), r.GetInt32(3), r.GetInt32(4),
                        r.GetInt32(5), r.GetInt32(6) != 0, r.GetInt32(7), r.GetInt32(8), r.GetInt32(9),
                        ParseSections(r.GetString(10)), ts,
                        r.IsDBNull(12) ? "" : r.GetString(12),
                        !r.IsDBNull(13) && r.GetInt32(13) != 0,
                        r.IsDBNull(14) ? 0 : r.GetInt32(14),
                        r.IsDBNull(15) ? 0 : r.GetInt32(15),
                        HasReviewDetail: !string.IsNullOrWhiteSpace(reviewJson));
                }
            }

            if (attempt is null) return null;
            var stored = ParseStoredReview(reviewJson);
            return new JlptExamAttemptDetailDto(attempt, stored.MondaiStats, stored.Questions);
        }
        catch
        {
            return null;
        }
    }

    public IReadOnlyList<JlptExamAttemptDto> GetAttemptsForProfile(string profileId, int limit = 30)
    {
        limit = Math.Clamp(limit, 1, 100);
        var list = new List<JlptExamAttemptDto>(limit);
        try
        {
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                db.EnsureAuthSqlServerSchema(con);
                using var cmd = con.CreateCommand();
                cmd.CommandText = $"""
                    SELECT TOP ({limit}) id, level, mode, total_score, max_score, pass_score, passed,
                           correct_count, total_questions, duration_seconds, sections_json, completed_at_utc,
                           focus_section, strict_mode, focus_violations, focus_away_seconds,
                           CASE WHEN DATALENGTH(review_json) > 2 THEN 1 ELSE 0 END
                    FROM dbo.user_jlpt_exams
                    WHERE profile_id = @p
                    ORDER BY completed_at_utc DESC
                    """;
                cmd.Parameters.AddWithValue("@p", profileId);
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    var sections = ParseSections(r.GetString(10));
                    var ts = new DateTimeOffset(DateTime.SpecifyKind(r.GetDateTime(11), DateTimeKind.Utc));
                    list.Add(new(r.GetString(0), r.GetString(1), r.GetString(2), r.GetInt32(3), r.GetInt32(4),
                        r.GetInt32(5), r.GetBoolean(6), r.GetInt32(7), r.GetInt32(8), r.GetInt32(9), sections, ts,
                        r.IsDBNull(12) ? "" : r.GetString(12),
                        !r.IsDBNull(13) && r.GetBoolean(13),
                        r.IsDBNull(14) ? 0 : r.GetInt32(14),
                        r.IsDBNull(15) ? 0 : r.GetInt32(15),
                        !r.IsDBNull(16) && r.GetInt32(16) != 0));
                }
            }
            else
            {
                using var con = db.OpenUserDb();
                using var cmd = con.CreateCommand();
                cmd.CommandText = $"""
                    SELECT id, level, mode, total_score, max_score, pass_score, passed,
                           correct_count, total_questions, duration_seconds, sections_json, completed_at_utc,
                           focus_section, strict_mode, focus_violations, focus_away_seconds,
                           CASE WHEN length(review_json) > 2 THEN 1 ELSE 0 END
                    FROM user_jlpt_exams
                    WHERE profile_id = @p
                    ORDER BY completed_at_utc DESC
                    LIMIT {limit}
                    """;
                cmd.AddParam("@p", profileId);
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    var sections = ParseSections(r.GetString(10));
                    var ts = DateTimeOffset.TryParse(r.GetString(11), CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var dto)
                        ? dto : DateTimeOffset.UtcNow;
                    list.Add(new(r.GetString(0), r.GetString(1), r.GetString(2), r.GetInt32(3), r.GetInt32(4),
                        r.GetInt32(5), r.GetInt32(6) != 0, r.GetInt32(7), r.GetInt32(8), r.GetInt32(9), sections, ts,
                        r.IsDBNull(12) ? "" : r.GetString(12),
                        !r.IsDBNull(13) && r.GetInt32(13) != 0,
                        r.IsDBNull(14) ? 0 : r.GetInt32(14),
                        r.IsDBNull(15) ? 0 : r.GetInt32(15),
                        !r.IsDBNull(16) && r.GetInt32(16) != 0));
                }
            }
        }
        catch { }
        return list;
    }

    public static IReadOnlyList<JlptSectionResultDto> ParseSections(string json)
    {
        if (string.IsNullOrWhiteSpace(json)) return [];
        try { return JsonSerializer.Deserialize<List<JlptSectionResultDto>>(json, NihongoDatabase.JsonOpts) ?? []; }
        catch { return []; }
    }

    private static StoredExamReview ParseStoredReview(string json)
    {
        if (string.IsNullOrWhiteSpace(json)) return new([], []);
        try { return JsonSerializer.Deserialize<StoredExamReview>(json, NihongoDatabase.JsonOpts) ?? new([], []); }
        catch { return new([], []); }
    }

    private static IReadOnlyList<JlptMondaiStatDto> BuildMondaiStats(IReadOnlyList<JlptExamReviewItemDto> items)
    {
        return items
            .GroupBy(i => (i.MondaiCode, i.MondaiTitle, i.SectionKey))
            .Select(g =>
            {
                var total = g.Count();
                var correct = g.Count(x => x.IsCorrect);
                var totalSec = g.Sum(x => x.TimeSpentSeconds);
                var avgSec = total > 0 ? (int)Math.Round((double)totalSec / total) : 0;
                var acc = total > 0 ? (int)Math.Round(100.0 * correct / total) : 0;
                return new JlptMondaiStatDto(g.Key.MondaiCode, g.Key.MondaiTitle, g.Key.SectionKey, correct, total, acc, totalSec, avgSec);
            })
            .ToArray();
    }

    private static string NormalizeMode(string? modeRaw)
    {
        var m = (modeRaw ?? "").Trim().ToLowerInvariant();
        return m is "quick" or "section" or "weakness" ? m : "standard";
    }

    private static string NormalizeSection(string? sectionRaw)
    {
        var s = (sectionRaw ?? "").Trim().ToLowerInvariant();
        return s is "vocab" or "grammar" or "reading" or "listening" ? s : "";
    }

    // =========================================================================
    // SESSION & ATTEMPT PERSISTENCE (SQL Server + SQLite dual backend)
    // =========================================================================
    private void PersistExamSession(StoredExamSession session)
    {
        PruneExpiredMemorySessions();
        _activeSessions[session.ExamId] = session;

        var paperJson = JsonSerializer.Serialize(session);
        try
        {
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                db.EnsureAuthSqlServerSchema(con);
                using var cmd = con.CreateCommand();
                cmd.CommandText = """
                    DELETE FROM dbo.user_jlpt_sessions WHERE expires_at_utc < SYSUTCDATETIME();
                    INSERT INTO dbo.user_jlpt_sessions
                        (exam_id, profile_id, level, mode, focus_section, strict_mode, paper_json, created_at_utc, expires_at_utc)
                    VALUES (@id, @p, @lv, @mode, @fs, @sm, @pj, @cr, @ex)
                    """;
                cmd.Parameters.AddWithValue("@id", session.ExamId);
                cmd.Parameters.AddWithValue("@p", session.ProfileId);
                cmd.Parameters.AddWithValue("@lv", session.Level);
                cmd.Parameters.AddWithValue("@mode", session.Mode);
                cmd.Parameters.AddWithValue("@fs", session.FocusSection);
                cmd.Parameters.AddWithValue("@sm", session.StrictMode);
                cmd.Parameters.AddWithValue("@pj", paperJson);
                cmd.Parameters.AddWithValue("@cr", session.CreatedAtUtc.UtcDateTime);
                cmd.Parameters.AddWithValue("@ex", session.ExpiresAtUtc.UtcDateTime);
                cmd.ExecuteNonQuery();
            }
            else
            {
                using var con = db.OpenUserDb();
                using (var del = con.CreateCommand())
                {
                    del.CommandText = "DELETE FROM user_jlpt_sessions WHERE expires_at_utc < @now";
                    del.AddParam("@now", DateTimeOffset.UtcNow.ToString("O"));
                    del.ExecuteNonQuery();
                }
                using (var cmd = con.CreateCommand())
                {
                    cmd.CommandText = """
                        INSERT INTO user_jlpt_sessions
                            (exam_id, profile_id, level, mode, focus_section, strict_mode, paper_json, created_at_utc, expires_at_utc)
                        VALUES (@id, @p, @lv, @mode, @fs, @sm, @pj, @cr, @ex)
                        ON CONFLICT (exam_id) DO UPDATE SET
                            profile_id = excluded.profile_id,
                            level = excluded.level,
                            mode = excluded.mode,
                            focus_section = excluded.focus_section,
                            strict_mode = excluded.strict_mode,
                            paper_json = excluded.paper_json,
                            created_at_utc = excluded.created_at_utc,
                            expires_at_utc = excluded.expires_at_utc
                        """;
                    cmd.AddParam("@id", session.ExamId);
                    cmd.AddParam("@p", session.ProfileId);
                    cmd.AddParam("@lv", session.Level);
                    cmd.AddParam("@mode", session.Mode);
                    cmd.AddParam("@fs", session.FocusSection);
                    cmd.AddParam("@sm", session.StrictMode ? 1 : 0);
                    cmd.AddParam("@pj", paperJson);
                    cmd.AddParam("@cr", session.CreatedAtUtc.ToString("O"));
                    cmd.AddParam("@ex", session.ExpiresAtUtc.ToString("O"));
                    cmd.ExecuteNonQuery();
                }
            }
        }
        catch { }
    }

    private StoredExamSession? LoadExamSession(string examId)
    {
        var now = DateTimeOffset.UtcNow;
        if (_activeSessions.TryGetValue(examId, out var cached))
        {
            if (cached.ExpiresAtUtc >= now) return cached;
            _activeSessions.TryRemove(examId, out _);
            return null;
        }

        try
        {
            string? paperJson = null;
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                db.EnsureAuthSqlServerSchema(con);
                using var cmd = con.CreateCommand();
                cmd.CommandText = "SELECT paper_json FROM dbo.user_jlpt_sessions WHERE exam_id = @id AND expires_at_utc >= SYSUTCDATETIME()";
                cmd.Parameters.AddWithValue("@id", examId);
                paperJson = cmd.ExecuteScalar() as string;
            }
            else
            {
                using var con = db.OpenUserDb();
                using var cmd = con.CreateCommand();
                cmd.CommandText = "SELECT paper_json FROM user_jlpt_sessions WHERE exam_id = @id AND expires_at_utc >= @now";
                cmd.AddParam("@id", examId);
                cmd.AddParam("@now", now.ToString("O"));
                paperJson = cmd.ExecuteScalar() as string;
            }

            if (string.IsNullOrWhiteSpace(paperJson)) return null;
            var loaded = JsonSerializer.Deserialize<StoredExamSession>(paperJson, NihongoDatabase.JsonOpts);
            if (loaded is not null && loaded.ExpiresAtUtc >= now)
            {
                _activeSessions[examId] = loaded;
                return loaded;
            }
        }
        catch { }
        return null;
    }

    private void DeleteExamSession(string examId)
    {
        _activeSessions.TryRemove(examId, out _);
        try
        {
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                using var cmd = con.CreateCommand();
                cmd.CommandText = "DELETE FROM dbo.user_jlpt_sessions WHERE exam_id = @id";
                cmd.Parameters.AddWithValue("@id", examId);
                cmd.ExecuteNonQuery();
            }
            else
            {
                using var con = db.OpenUserDb();
                using var cmd = con.CreateCommand();
                cmd.CommandText = "DELETE FROM user_jlpt_sessions WHERE exam_id = @id";
                cmd.AddParam("@id", examId);
                cmd.ExecuteNonQuery();
            }
        }
        catch { }
    }

    private void PruneExpiredMemorySessions()
    {
        if (_activeSessions.Count < 100) return;
        var now = DateTimeOffset.UtcNow;
        foreach (var kv in _activeSessions)
        {
            if (kv.Value.ExpiresAtUtc < now)
                _activeSessions.TryRemove(kv.Key, out _);
        }
    }

    private void PersistCompletedAttempt(
        string id, string profileId, string level, string mode, string focusSection,
        int totalScore, int maxScore, int passScore, bool passed,
        int correctCount, int totalQuestions, int durationSeconds, bool strictMode,
        int focusViolations, int focusAwaySeconds, string sectionsJson, string reviewJson,
        DateTimeOffset completedAtUtc)
    {
        if (db.IsSqlServer)
        {
            using var con = db.OpenSqlServer();
            db.EnsureAuthSqlServerSchema(con);
            using var cmd = con.CreateCommand();
            cmd.CommandText = """
                INSERT INTO dbo.user_jlpt_exams
                    (id, profile_id, level, mode, total_score, max_score, pass_score, passed,
                     correct_count, total_questions, duration_seconds, sections_json, completed_at_utc,
                     focus_section, strict_mode, focus_violations, focus_away_seconds, review_json)
                VALUES (@id, @p, @lv, @mode, @sc, @ms, @ps, @pass, @cc, @tq, @dur, @sj, @ts,
                        @fs, @sm, @fv, @fa, @rj)
                """;
            cmd.Parameters.AddWithValue("@id", id);
            cmd.Parameters.AddWithValue("@p", profileId);
            cmd.Parameters.AddWithValue("@lv", level);
            cmd.Parameters.AddWithValue("@mode", mode);
            cmd.Parameters.AddWithValue("@sc", totalScore);
            cmd.Parameters.AddWithValue("@ms", maxScore);
            cmd.Parameters.AddWithValue("@ps", passScore);
            cmd.Parameters.AddWithValue("@pass", passed);
            cmd.Parameters.AddWithValue("@cc", correctCount);
            cmd.Parameters.AddWithValue("@tq", totalQuestions);
            cmd.Parameters.AddWithValue("@dur", durationSeconds);
            cmd.Parameters.AddWithValue("@sj", sectionsJson);
            cmd.Parameters.AddWithValue("@ts", completedAtUtc.UtcDateTime);
            cmd.Parameters.AddWithValue("@fs", focusSection);
            cmd.Parameters.AddWithValue("@sm", strictMode);
            cmd.Parameters.AddWithValue("@fv", focusViolations);
            cmd.Parameters.AddWithValue("@fa", focusAwaySeconds);
            cmd.Parameters.AddWithValue("@rj", reviewJson);
            cmd.ExecuteNonQuery();
        }
        else
        {
            using var con = db.OpenUserDb();
            using var cmd = con.CreateCommand();
            cmd.CommandText = """
                INSERT INTO user_jlpt_exams
                    (id, profile_id, level, mode, total_score, max_score, pass_score, passed,
                     correct_count, total_questions, duration_seconds, sections_json, completed_at_utc,
                     focus_section, strict_mode, focus_violations, focus_away_seconds, review_json)
                VALUES (@id, @p, @lv, @mode, @sc, @ms, @ps, @pass, @cc, @tq, @dur, @sj, @ts,
                        @fs, @sm, @fv, @fa, @rj)
                """;
            cmd.AddParam("@id", id);
            cmd.AddParam("@p", profileId);
            cmd.AddParam("@lv", level);
            cmd.AddParam("@mode", mode);
            cmd.AddParam("@sc", totalScore);
            cmd.AddParam("@ms", maxScore);
            cmd.AddParam("@ps", passScore);
            cmd.AddParam("@pass", passed ? 1 : 0);
            cmd.AddParam("@cc", correctCount);
            cmd.AddParam("@tq", totalQuestions);
            cmd.AddParam("@dur", durationSeconds);
            cmd.AddParam("@sj", sectionsJson);
            cmd.AddParam("@ts", completedAtUtc.ToString("O"));
            cmd.AddParam("@fs", focusSection);
            cmd.AddParam("@sm", strictMode ? 1 : 0);
            cmd.AddParam("@fv", focusViolations);
            cmd.AddParam("@fa", focusAwaySeconds);
            cmd.AddParam("@rj", reviewJson);
            cmd.ExecuteNonQuery();
        }
    }

    private Dictionary<string, int> LoadWeaknessCountsByLevel(string profileId)
    {
        var counts = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        try
        {
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                using var cmd = con.CreateCommand();
                cmd.CommandText = """
                    SELECT level, COUNT(*)
                    FROM dbo.user_weakness_items
                    WHERE profile_id = @p AND wrong_count > 0 AND topic IN (N'vocabulary', N'grammar')
                    GROUP BY level
                    """;
                cmd.Parameters.AddWithValue("@p", profileId);
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    var lv = r.IsDBNull(0) ? "" : r.GetString(0).Trim().ToUpperInvariant();
                    if (lv.Length > 0) counts[lv] = r.GetInt32(1);
                }
            }
            else
            {
                using var con = db.OpenUserDb();
                using var cmd = con.CreateCommand();
                cmd.CommandText = """
                    SELECT level, COUNT(*)
                    FROM user_weakness_items
                    WHERE profile_id = @p AND wrong_count > 0 AND topic IN ('vocabulary', 'grammar')
                    GROUP BY level
                    """;
                cmd.AddParam("@p", profileId);
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    var lv = r.IsDBNull(0) ? "" : r.GetString(0).Trim().ToUpperInvariant();
                    if (lv.Length > 0) counts[lv] = Convert.ToInt32(r.GetValue(1));
                }
            }
        }
        catch { }
        return counts;
    }

    private List<(string Topic, string ItemId)> LoadWeakItemsForExam(string profileId, string level)
    {
        var items = new List<(string Topic, string ItemId)>(32);
        try
        {
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                using var cmd = con.CreateCommand();
                cmd.CommandText = """
                    SELECT TOP (40) topic, item_id
                    FROM dbo.user_weakness_items
                    WHERE profile_id = @p AND level = @lv AND wrong_count > 0 AND topic IN (N'vocabulary', N'grammar')
                    ORDER BY consecutive_wrongs DESC, wrong_count DESC, last_wrong_at_utc DESC
                    """;
                cmd.Parameters.AddWithValue("@p", profileId);
                cmd.Parameters.AddWithValue("@lv", level);
                using var r = cmd.ExecuteReader();
                while (r.Read())
                    items.Add((r.GetString(0), r.GetString(1)));
            }
            else
            {
                using var con = db.OpenUserDb();
                using var cmd = con.CreateCommand();
                cmd.CommandText = """
                    SELECT topic, item_id
                    FROM user_weakness_items
                    WHERE profile_id = @p AND level = @lv AND wrong_count > 0 AND topic IN ('vocabulary', 'grammar')
                    ORDER BY consecutive_wrongs DESC, wrong_count DESC, last_wrong_at_utc DESC
                    LIMIT 40
                    """;
                cmd.AddParam("@p", profileId);
                cmd.AddParam("@lv", level);
                using var r = cmd.ExecuteReader();
                while (r.Read())
                    items.Add((r.GetString(0), r.GetString(1)));
            }
        }
        catch { }
        return items;
    }

    // =========================================================================
    // QUESTION BUILDERS (Real SQL/SQLite catalog content, 0 duplicate options)
    // =========================================================================
    private static List<ServerExamQuestion> BuildVocabQuestions(
        IReadOnlyList<VocabRow> pool, int target, Random rng, ref int qNum, bool preservePriorityOrder = false)
    {
        var result = new List<ServerExamQuestion>(target);
        if (pool.Count < 4) return result;

        var kanjiWords = preservePriorityOrder
            ? pool.Where(v => KanjiRegex().IsMatch(v.Word) && v.Reading.Length > 0 && v.Reading != v.Word).ToList()
            : pool.Where(v => KanjiRegex().IsMatch(v.Word) && v.Reading.Length > 0 && v.Reading != v.Word).OrderBy(_ => rng.Next()).ToList();
        var meaningWords = preservePriorityOrder
            ? pool.Where(v => v.Meaning.Length > 0).ToList()
            : pool.Where(v => v.Meaning.Length > 0).OrderBy(_ => rng.Next()).ToList();
        var usedIds = new HashSet<string>(StringComparer.Ordinal);

        var m1Count = Math.Max(2, (int)Math.Round(target * 0.4));
        var m2Count = Math.Max(1, (int)Math.Round(target * 0.3));

        // 問題 1: 漢字読み (Kanji -> Reading)
        foreach (var item in kanjiWords)
        {
            if (result.Count >= m1Count) break;
            if (!usedIds.Add(item.Id)) continue;
            var distractors = pool
                .Where(p => p.Id != item.Id && p.Reading.Length > 0 && p.Reading != item.Reading)
                .Select(p => p.Reading)
                .Distinct(StringComparer.Ordinal)
                .OrderBy(_ => rng.Next())
                .Take(3).ToList();
            if (distractors.Count < 3) continue;
            var (opts, correctIdx) = ShuffleOptions(item.Reading, distractors, rng);
            var hvNote = item.HanViet.Length > 0 && item.HanViet != "—" ? $" ({item.HanViet})" : "";
            result.Add(new(
                Id: $"q{qNum++}",
                SectionKey: "vocab",
                MondaiCode: "問題 1",
                MondaiTitle: "Cách đọc Kanji (漢字読み)",
                Prompt: $"「{item.Word}」の読み方はどれですか？",
                SubPrompt: "Chọn cách đọc Hiragana đúng cho từ Kanji trên.",
                PassageJa: null,
                AudioTextJa: null,
                Options: opts,
                CorrectIndex: correctIdx,
                ExplanationVi: $"{item.Word}（{item.Reading}）{hvNote}: {item.Meaning}",
                WeakTopic: "vocabulary",
                WeakItemId: item.Id,
                WeakPrompt: item.Word,
                WeakHint: item.Reading,
                WeakAnswer: item.Meaning));
        }

        // 問題 2: 表記 (Reading + meaning -> Kanji)
        foreach (var item in kanjiWords)
        {
            if (result.Count >= m1Count + m2Count) break;
            if (!usedIds.Add(item.Id)) continue;
            var distractors = kanjiWords
                .Where(p => p.Id != item.Id && p.Word != item.Word)
                .Select(p => p.Word)
                .Distinct(StringComparer.Ordinal)
                .OrderBy(_ => rng.Next())
                .Take(3).ToList();
            if (distractors.Count < 3) continue;
            var (opts, correctIdx) = ShuffleOptions(item.Word, distractors, rng);
            result.Add(new(
                Id: $"q{qNum++}",
                SectionKey: "vocab",
                MondaiCode: "問題 2",
                MondaiTitle: "Chữ Hán tương ứng (表記)",
                Prompt: $"「{item.Reading}」の漢字はどれですか？",
                SubPrompt: $"Gợi ý nghĩa: {item.Meaning}",
                PassageJa: null,
                AudioTextJa: null,
                Options: opts,
                CorrectIndex: correctIdx,
                ExplanationVi: $"Cách viết Kanji đúng của 「{item.Reading}」 là {item.Word} ({item.Meaning}).",
                WeakTopic: "vocabulary",
                WeakItemId: item.Id,
                WeakPrompt: item.Word,
                WeakHint: item.Reading,
                WeakAnswer: item.Meaning));
        }

        // 問題 3: 文脈規定 / 言い換え (Word -> Meaning)
        foreach (var item in meaningWords)
        {
            if (result.Count >= target) break;
            if (!usedIds.Add(item.Id)) continue;
            var distractors = meaningWords
                .Where(p => p.Id != item.Id && !string.Equals(p.Meaning, item.Meaning, StringComparison.OrdinalIgnoreCase))
                .Select(p => p.Meaning)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .OrderBy(_ => rng.Next())
                .Take(3).ToList();
            if (distractors.Count < 3) continue;
            var (opts, correctIdx) = ShuffleOptions(item.Meaning, distractors, rng);
            var hasContext = !string.IsNullOrWhiteSpace(item.ExampleJa);
            result.Add(new(
                Id: $"q{qNum++}",
                SectionKey: "vocab",
                MondaiCode: "問題 3",
                MondaiTitle: "Nghĩa & cách dùng từ (文脈規定)",
                Prompt: $"「{item.Word}」の意味として最も近いものはどれですか？",
                SubPrompt: hasContext ? $"Ngữ cảnh: {item.ExampleJa}" : $"Phiên âm: {item.Reading}",
                PassageJa: null,
                AudioTextJa: null,
                Options: opts,
                CorrectIndex: correctIdx,
                ExplanationVi: $"{item.Word}（{item.Reading}）nghĩa là: {item.Meaning}.",
                WeakTopic: "vocabulary",
                WeakItemId: item.Id,
                WeakPrompt: item.Word,
                WeakHint: item.Reading,
                WeakAnswer: item.Meaning));
        }

        return result;
    }

    private static List<ServerExamQuestion> BuildGrammarQuestions(
        IReadOnlyList<GrammarRow> pool, int target, Random rng, ref int qNum, bool preservePriorityOrder = false)
    {
        var result = new List<ServerExamQuestion>(target);
        if (pool.Count < 4) return result;

        var shuffled = preservePriorityOrder ? pool.ToList() : pool.OrderBy(_ => rng.Next()).ToList();
        var usedIds = new HashSet<string>(StringComparer.Ordinal);

        // First pass: cloze fill-in-the-blank where grammar stem literally appears in example sentence
        foreach (var g in shuffled)
        {
            if (result.Count >= (int)Math.Ceiling(target * 0.6)) break;
            var stem = ExtractGrammarStem(g.Title);
            if (stem.Length < 2) continue;
            var ex = g.Examples.FirstOrDefault(e => e.Ja.Contains(stem, StringComparison.Ordinal) && e.Vi.Length > 0);
            if (ex is null) continue;
            if (!usedIds.Add(g.Id)) continue;

            var distractors = pool
                .Where(p => p.Id != g.Id && !string.Equals(p.Title, g.Title, StringComparison.OrdinalIgnoreCase))
                .Select(p => ExtractGrammarStem(p.Title))
                .Where(s => s.Length >= 2 && s != stem)
                .Distinct(StringComparer.Ordinal)
                .OrderBy(_ => rng.Next())
                .Take(3).ToList();
            if (distractors.Count < 3) continue;

            var blanked = ReplaceFirst(ex.Ja, stem, "（　　　）");
            var (opts, correctIdx) = ShuffleOptions(stem, distractors, rng);
            result.Add(new(
                Id: $"q{qNum++}",
                SectionKey: "grammar",
                MondaiCode: "問題 4",
                MondaiTitle: "Điền mẫu ngữ pháp (文の文法)",
                Prompt: blanked,
                SubPrompt: $"Nghĩa câu: {ex.Vi}",
                PassageJa: null,
                AudioTextJa: null,
                Options: opts,
                CorrectIndex: correctIdx,
                ExplanationVi: $"Mẫu {g.Title} ({g.Meaning}). Câu hoàn chỉnh: {ex.Ja}",
                WeakTopic: "grammar",
                WeakItemId: g.Id,
                WeakPrompt: g.Title,
                WeakHint: g.Structure,
                WeakAnswer: g.Meaning));
        }

        // Second pass: meaning & nuance matching for remaining grammar questions
        foreach (var g in shuffled)
        {
            if (result.Count >= target) break;
            if (string.IsNullOrWhiteSpace(g.Meaning) || !usedIds.Add(g.Id)) continue;

            var distractors = pool
                .Where(p => p.Id != g.Id && p.Meaning.Length > 0 && !string.Equals(p.Meaning, g.Meaning, StringComparison.OrdinalIgnoreCase))
                .Select(p => p.Meaning)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .OrderBy(_ => rng.Next())
                .Take(3).ToList();
            if (distractors.Count < 3) continue;

            var ex = g.Examples.FirstOrDefault();
            var (opts, correctIdx) = ShuffleOptions(g.Meaning, distractors, rng);
            result.Add(new(
                Id: $"q{qNum++}",
                SectionKey: "grammar",
                MondaiCode: "問題 5",
                MondaiTitle: "Ý nghĩa & sắc thái ngữ pháp (文法の意味)",
                Prompt: $"Mẫu ngữ pháp 「{g.Title}」 có nghĩa và cách dùng nào sau đây?",
                SubPrompt: ex is not null ? $"Ví dụ: {ex.Ja}" : (g.Structure.Length > 0 ? $"Cấu trúc: {g.Structure}" : null),
                PassageJa: null,
                AudioTextJa: null,
                Options: opts,
                CorrectIndex: correctIdx,
                ExplanationVi: $"{g.Title} ({g.Structure}): {g.Meaning}." + (ex is not null && ex.Vi.Length > 0 ? $" VD: {ex.Vi}" : ""),
                WeakTopic: "grammar",
                WeakItemId: g.Id,
                WeakPrompt: g.Title,
                WeakHint: g.Structure,
                WeakAnswer: g.Meaning));
        }

        return result;
    }

    private static List<ServerExamQuestion> BuildReadingQuestions(
        IReadOnlyList<PassageRow> passages, int target, HashSet<string> usedJa, Random rng, ref int qNum)
    {
        var result = new List<ServerExamQuestion>(target);
        if (passages.Count < 4) return result;

        var preferred = passages
            .OrderByDescending(p => p.IsLongPassage)
            .ThenBy(_ => rng.Next())
            .ToList();

        foreach (var p in preferred)
        {
            if (result.Count >= target) break;
            if (!usedJa.Add(p.Ja)) continue;

            var distractors = passages
                .Where(o => o.Ja != p.Ja && !string.Equals(o.Vi, p.Vi, StringComparison.OrdinalIgnoreCase))
                .Select(o => o.Vi)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .OrderBy(_ => rng.Next())
                .Take(3).ToList();
            if (distractors.Count < 3) continue;

            var (opts, correctIdx) = ShuffleOptions(p.Vi, distractors, rng);
            result.Add(new(
                Id: $"q{qNum++}",
                SectionKey: "reading",
                MondaiCode: "問題 6",
                MondaiTitle: "Đọc hiểu đoản văn (内容理解)",
                Prompt: "Nội dung nào sau đây diễn đạt chính xác nhất ý của đoạn văn trên?",
                SubPrompt: p.SourceTitle.Length > 0 ? $"Chủ đề: {p.SourceTitle}" : null,
                PassageJa: p.Ja,
                AudioTextJa: null,
                Options: opts,
                CorrectIndex: correctIdx,
                ExplanationVi: $"Dịch nghĩa chuẩn: {p.Vi}",
                WeakTopic: "vocabulary",
                WeakItemId: "",
                WeakPrompt: "",
                WeakHint: "",
                WeakAnswer: ""));
        }

        return result;
    }

    private static List<ServerExamQuestion> BuildListeningQuestions(
        IReadOnlyList<PassageRow> passages, IReadOnlyList<VocabRow> vocabPool,
        int target, HashSet<string> usedJa, Random rng, ref int qNum)
    {
        var result = new List<ServerExamQuestion>(target);
        var candidates = passages
            .Where(p => !usedJa.Contains(p.Ja) && p.Ja.Length is >= 6 and <= 90)
            .OrderBy(_ => rng.Next())
            .ToList();

        if (candidates.Count < target)
        {
            foreach (var v in vocabPool.Where(v => v.Meaning.Length > 0).OrderBy(_ => rng.Next()))
            {
                var ja = v.ExampleJa.Length >= 6 ? v.ExampleJa : v.Word;
                var vi = v.ExampleVi.Length > 0 ? v.ExampleVi : v.Meaning;
                if (usedJa.Contains(ja)) continue;
                candidates.Add(new(ja, vi, "", false));
                if (candidates.Count >= target + 6) break;
            }
        }

        if (candidates.Count < 4) return result;

        foreach (var item in candidates)
        {
            if (result.Count >= target) break;
            if (!usedJa.Add(item.Ja)) continue;

            var distractors = candidates
                .Concat(passages)
                .Where(o => o.Ja != item.Ja && !string.Equals(o.Vi, item.Vi, StringComparison.OrdinalIgnoreCase))
                .Select(o => o.Vi)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .OrderBy(_ => rng.Next())
                .Take(3).ToList();
            if (distractors.Count < 3) continue;

            var (opts, correctIdx) = ShuffleOptions(item.Vi, distractors, rng);
            result.Add(new(
                Id: $"q{qNum++}",
                SectionKey: "listening",
                MondaiCode: "問題 7",
                MondaiTitle: "Nghe hiểu câu & hội thoại (聴解)",
                Prompt: "Bấm nút nghe đoạn âm thanh tiếng Nhật và chọn nội dung chính xác nhất.",
                SubPrompt: "Bạn có thể nghe lại hoặc chỉnh tốc độ đọc 0.8x / 1.0x.",
                PassageJa: null,
                AudioTextJa: item.Ja,
                Options: opts,
                CorrectIndex: correctIdx,
                ExplanationVi: $"Script: 「{item.Ja}」 → {item.Vi}",
                WeakTopic: "vocabulary",
                WeakItemId: "",
                WeakPrompt: "",
                WeakHint: "",
                WeakAnswer: ""));
        }

        return result;
    }

    // =========================================================================
    // CACHED LEVEL DATA LOADERS
    // =========================================================================
    private IReadOnlyList<VocabRow> LoadLevelVocabPool(string level)
    {
        return _vocabPoolCache.GetOrAdd(level, lv =>
        {
            var maps = db.GetLookupMaps();
            var list = new List<VocabRow>(260);
            try
            {
                using var con = db.OpenCore();
                using var cmd = con.CreateCommand();
                cmd.CommandText = db.IsSqlServer
                    ? "SELECT TOP (260) id, word, reading, meanings, ISNULL(examples, N'[]') FROM dbo.vocab WHERE level = @lv ORDER BY id"
                    : "SELECT id, word, reading, meanings, COALESCE(examples, '[]') FROM vocab WHERE level = @lv ORDER BY id LIMIT 260";
                NihongoDatabase.AddParam(cmd, "@lv", lv);
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    var id = r.GetString(0);
                    var word = r.GetString(1);
                    var reading = r.GetString(2);
                    var vi = maps.VocabVi.GetValueOrDefault((word, reading), "");
                    if (string.IsNullOrWhiteSpace(vi))
                        vi = string.Join("; ", NihongoDatabase.ParseStringArray(r.GetString(3)).Take(2));
                    if (string.IsNullOrWhiteSpace(word) || string.IsNullOrWhiteSpace(vi)) continue;
                    var ex = NihongoDatabase.ParseExamples(r.GetString(4)).FirstOrDefault();
                    list.Add(new(id, word, reading, vi.Trim(), db.ComposeHanViet(word, maps), ex?.Japanese ?? "", ex?.English ?? ""));
                }
            }
            catch { }
            return list;
        });
    }

    private IReadOnlyList<GrammarRow> LoadLevelGrammarPool(string level)
    {
        return _grammarPoolCache.GetOrAdd(level, lv =>
        {
            var maps = db.GetLookupMaps();
            var list = new List<GrammarRow>(160);
            try
            {
                using var con = db.OpenCore();
                using var cmd = con.CreateCommand();
                cmd.CommandText = db.IsSqlServer
                    ? "SELECT id, pattern, ISNULL(formation, N''), ISNULL(meaning, N''), ISNULL(examples, N'[]') FROM dbo.grammar WHERE level = @lv ORDER BY id"
                    : "SELECT id, pattern, COALESCE(formation, ''), COALESCE(meaning, ''), COALESCE(examples, '[]') FROM grammar WHERE level = @lv ORDER BY id";
                NihongoDatabase.AddParam(cmd, "@lv", lv);
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    var id = r.GetString(0);
                    var title = r.GetString(1);
                    var structure = r.GetString(2);
                    var meaningEn = r.GetString(3);
                    var rawEx = NihongoDatabase.ParseExamples(r.GetString(4));

                    maps.GrammarVi.TryGetValue(id, out var gvi);
                    maps.GrammarEnrichment.TryGetValue(id, out var enrich);
                    var meaning = !string.IsNullOrWhiteSpace(gvi.MeaningVi) ? gvi.MeaningVi : meaningEn;
                    if (string.IsNullOrWhiteSpace(title) || string.IsNullOrWhiteSpace(meaning)) continue;

                    var exList = new List<ExPair>(6);
                    for (var i = 0; i < rawEx.Count; i++)
                    {
                        var vi = enrich is not null && i < enrich.ExistingVi.Count && !string.IsNullOrWhiteSpace(enrich.ExistingVi[i])
                            ? enrich.ExistingVi[i]
                            : gvi.ExamplesVi is not null && i < gvi.ExamplesVi.Count && !string.IsNullOrWhiteSpace(gvi.ExamplesVi[i])
                                ? gvi.ExamplesVi[i]
                                : rawEx[i].English;
                        if (rawEx[i].Japanese.Length > 0 && !string.IsNullOrWhiteSpace(vi))
                            exList.Add(new(rawEx[i].Japanese, vi.Trim()));
                    }
                    if (enrich is not null)
                    {
                        foreach (var extra in enrich.ExtraExamples)
                        {
                            var vi = !string.IsNullOrWhiteSpace(extra.Vietnamese) ? extra.Vietnamese : extra.English;
                            if (extra.Japanese.Length > 0 && !string.IsNullOrWhiteSpace(vi))
                                exList.Add(new(extra.Japanese, vi.Trim()));
                        }
                    }

                    list.Add(new(id, title.Trim(), structure.Trim(), meaning.Trim(), exList));
                }
            }
            catch { }
            return list;
        });
    }

    private IReadOnlyList<PassageRow> LoadReadingPool(string level, IReadOnlyList<GrammarRow> grammarPool, IReadOnlyList<VocabRow> vocabPool)
    {
        var list = new List<PassageRow>(120);
        var seen = new HashSet<string>(StringComparer.Ordinal);

        foreach (var lesson in referenceContent.GetSentences(level))
        {
            if (lesson.Japanese.Length >= 10 && lesson.Translation.Length >= 5 && seen.Add(lesson.Japanese))
                list.Add(new(lesson.Japanese.Trim(), lesson.Translation.Trim(), lesson.Title, lesson.Japanese.Length >= 26));

            if (lesson.Sentences is { Count: > 0 } items)
            {
                if (items.Count >= 2)
                {
                    var combinedJa = string.Join(" ", items.Take(2).Select(s => s.Japanese.Trim()));
                    var combinedVi = string.Join(" ", items.Take(2).Select(s => s.Translation.Trim()));
                    if (combinedJa.Length >= 16 && combinedVi.Length >= 8 && seen.Add(combinedJa))
                        list.Add(new(combinedJa, combinedVi, lesson.Title, true));
                }
                foreach (var s in items)
                {
                    if (s.Japanese.Length >= 10 && s.Translation.Length >= 5 && seen.Add(s.Japanese))
                        list.Add(new(s.Japanese.Trim(), s.Translation.Trim(), lesson.Title, s.Japanese.Length >= 28));
                }
            }
        }

        foreach (var g in grammarPool)
        {
            foreach (var ex in g.Examples)
            {
                if (ex.Ja.Length >= 10 && ex.Vi.Length >= 5 && seen.Add(ex.Ja))
                    list.Add(new(ex.Ja, ex.Vi, g.Title, ex.Ja.Length >= 26));
            }
        }

        if (list.Count < 16)
        {
            foreach (var lesson in referenceContent.GetSentences(""))
            {
                if (lesson.Japanese.Length >= 10 && lesson.Translation.Length >= 5 && seen.Add(lesson.Japanese))
                    list.Add(new(lesson.Japanese.Trim(), lesson.Translation.Trim(), lesson.Title, lesson.Japanese.Length >= 26));
                if (lesson.Sentences is { Count: > 0 } items)
                {
                    foreach (var s in items)
                    {
                        if (s.Japanese.Length >= 10 && s.Translation.Length >= 5 && seen.Add(s.Japanese))
                            list.Add(new(s.Japanese.Trim(), s.Translation.Trim(), lesson.Title, s.Japanese.Length >= 26));
                        if (list.Count >= 40) break;
                    }
                }
                if (list.Count >= 40) break;
            }
        }

        return list;
    }

    private static string ExtractGrammarStem(string title)
    {
        var basePart = title.Split(['(', '（', '/', '／', '・'], StringSplitOptions.TrimEntries)[0];
        return PatternTrimRegex().Replace(basePart, "").Trim();
    }

    private static string ReplaceFirst(string text, string search, string replace)
    {
        var idx = text.IndexOf(search, StringComparison.Ordinal);
        return idx < 0 ? text : string.Concat(text.AsSpan(0, idx), replace, text.AsSpan(idx + search.Length));
    }

    private static (IReadOnlyList<string> Options, int CorrectIndex) ShuffleOptions(string answer, List<string> distractors, Random rng)
    {
        var opts = new List<string>(4) { answer };
        opts.AddRange(distractors.Take(3));
        opts = opts.OrderBy(_ => rng.Next()).ToList();
        return (opts, opts.IndexOf(answer));
    }

    private sealed record ServerExamQuestion(
        string Id,
        string SectionKey,
        string MondaiCode,
        string MondaiTitle,
        string Prompt,
        string? SubPrompt,
        string? PassageJa,
        string? AudioTextJa,
        IReadOnlyList<string> Options,
        int CorrectIndex,
        string ExplanationVi,
        string WeakTopic,
        string WeakItemId,
        string WeakPrompt,
        string WeakHint,
        string WeakAnswer);

    private sealed record StoredExamSession(
        string ExamId,
        string ProfileId,
        string Level,
        string Mode,
        string FocusSection,
        bool StrictMode,
        string Title,
        int DurationMinutes,
        int MaxScore,
        int PassScore,
        IReadOnlyList<JlptSectionBlueprintDto> Sections,
        IReadOnlyList<ServerExamQuestion> Questions,
        DateTimeOffset CreatedAtUtc,
        DateTimeOffset ExpiresAtUtc);

    private sealed record StoredExamReview(
        IReadOnlyList<JlptMondaiStatDto> MondaiStats,
        IReadOnlyList<JlptExamReviewItemDto> Questions);

    private sealed record SectionSpec(string Key, string TitleJa, string TitleVi, int MaxScore, int MinPassScore, int StandardCount, int QuickCount);
    private sealed record LevelSpec(string Level, string Title, string Description, int PassScore, int StandardMinutes, int QuickMinutes, SectionSpec[] Sections);
    private sealed record VocabRow(string Id, string Word, string Reading, string Meaning, string HanViet, string ExampleJa, string ExampleVi);
    private sealed record ExPair(string Ja, string Vi);
    private sealed record GrammarRow(string Id, string Title, string Structure, string Meaning, List<ExPair> Examples);
    private sealed record PassageRow(string Ja, string Vi, string SourceTitle, bool IsLongPassage);
}
