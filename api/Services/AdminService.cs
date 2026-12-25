using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using Nihongo.Api.Contracts;
using Nihongo.Api.Infrastructure;

namespace Nihongo.Api.Services;

/// <summary>
/// Provides full system analytics, per-learner deep-dive inspection (study time, remembered Kanji,
/// weaknesses, JLPT exam &amp; quiz history), global forgotten vocabulary ranking, user management,
/// session governance, and admin audit logging across SQL Server and SQLite Cloud.
/// </summary>
public sealed class AdminService(
    NihongoDatabase db,
    AuthService auth,
    CourseContentService courseContent,
    ReferenceContentService referenceContent,
    JlptExamService jlptExam)
{
    private static readonly DateTimeOffset StartedAtUtc = DateTimeOffset.UtcNow;

    public AdminOverviewResponse GetOverview()
    {
        var docStats = LoadProfileDocumentStats();
        var usersResp = GetUsersInternal(null, null, null, docStats, out var guestDeviceCount);
        var users = usersResp.Users;
        var allProfiles = users.Append(usersResp.GuestSummary).ToArray();
        var sevenDaysAgo = DateTimeOffset.UtcNow.AddDays(-7);

        var activeSessions = CountActiveSessions();
        var (quizCount, avgQuizAcc, totalWeakItems, topGlobalWeak, topForgottenVocab) = ReadGlobalQuizAndWeaknessStats();
        var recentExams = GetExamResults(null, null, null, 25);
        var allJlptCount = allProfiles.Sum(u => u.JlptExamsCount);
        var allJlptPassed = allProfiles.Sum(u => u.JlptPassedCount);
        var jlptPassRate = allJlptCount > 0 ? (int)Math.Round(100.0 * allJlptPassed / allJlptCount) : 0;

        // Build system-wide 7-day study trend in Vietnam time (UTC+7)
        var todayVn = DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(7)).Date;
        var systemStudyDaily = new List<AdminStudyDayDto>(7);
        for (var d = 6; d >= 0; d--)
        {
            var key = todayVn.AddDays(-d).ToString("yyyy-MM-dd");
            long sumSec = 0;
            foreach (var m in docStats.Values)
                if (m.DailySeconds.TryGetValue(key, out var s)) sumSec += s;
            systemStudyDaily.Add(new(key, sumSec));
        }

        var contentStats = BuildContentStats();
        var auditLogs = GetAuditLogs(20);

        var memMb = Math.Round(Process.GetCurrentProcess().WorkingSet64 / (1024.0 * 1024.0), 1);
        var uptimeSec = Math.Max(0, (long)(DateTimeOffset.UtcNow - StartedAtUtc).TotalSeconds);

        return new AdminOverviewResponse(
            TotalUsers: users.Count,
            AdminCount: users.Count(u => u.Role == "admin"),
            DisabledUsers: users.Count(u => u.IsDisabled),
            NewUsersLast7Days: users.Count(u => u.CreatedAtUtc >= sevenDaysAgo),
            ActiveSessions: activeSessions,
            TotalStudySeconds: allProfiles.Sum(u => u.StudySecondsTotal),
            TotalStudySecondsToday: allProfiles.Sum(u => u.StudySecondsToday),
            TotalKanjiRemembered: allProfiles.Sum(u => u.KanjiRemembered),
            TotalKanaRemembered: allProfiles.Sum(u => u.KanaRemembered),
            TotalVocabRemembered: allProfiles.Sum(u => u.VocabRemembered),
            TotalFsrsCards: allProfiles.Sum(u => u.FsrsCards),
            TotalN3Completed: allProfiles.Sum(u => u.N3Completed),
            TotalSentencesDone: allProfiles.Sum(u => u.SentencesDone),
            TotalDojoXp: allProfiles.Sum(u => (long)u.DojoXp),
            TotalQuizAttempts: quizCount,
            AvgQuizAccuracyPercent: avgQuizAcc,
            TotalJlptExams: allJlptCount,
            TotalJlptPassed: allJlptPassed,
            JlptPassRatePercent: jlptPassRate,
            TotalWeaknessItems: totalWeakItems,
            BackendName: db.BackendName,
            DatabaseName: db.DatabaseName,
            UptimeSeconds: uptimeSec,
            MemoryMb: memMb,
            DataRoot: db.DataRoot,
            StartedAtUtc: StartedAtUtc,
            Content: contentStats,
            TopGlobalWeaknesses: topGlobalWeak,
            TopForgottenVocab: topForgottenVocab,
            RecentExamResults: recentExams,
            RecentAuditLogs: auditLogs,
            SystemStudyDaily: systemStudyDaily,
            GuestDevicesCount: guestDeviceCount);
    }

    public AdminUsersResponse GetUsers(string? query, string? roleFilter, string? statusFilter) =>
        GetUsersInternal(query, roleFilter, statusFilter, LoadProfileDocumentStats(), out _);

    private AdminUsersResponse GetUsersInternal(
        string? query,
        string? roleFilter,
        string? statusFilter,
        Dictionary<string, ProfileDocMetrics> docStats,
        out int guestDevicesCount)
    {
        var rawUsers = LoadUserRows();
        var sessionCounts = LoadActiveSessionCountsByUser();
        var (weakCounts, topWeakTopic, quizCounts, jlptStats) = LoadProfileActivityCounts();
        var todayKey = DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(7)).ToString("yyyy-MM-dd");

        AdminUserSummaryDto BuildSummary(string id, string username, string displayName, string role, bool disabled, DateTimeOffset created, DateTimeOffset? lastLogin, string profileId)
        {
            docStats.TryGetValue(profileId, out var ds);
            jlptStats.TryGetValue(profileId, out var js);
            var todaySec = ds is not null && ds.StudyTodayDate == todayKey ? ds.StudyTodaySeconds : 0;
            return new AdminUserSummaryDto(
                Id: id,
                Username: username,
                DisplayName: displayName,
                Role: role,
                IsDisabled: disabled,
                CreatedAtUtc: created,
                LastLoginAtUtc: lastLogin,
                LastActiveAtUtc: ds?.LastActiveAtUtc ?? lastLogin,
                ActiveSessions: sessionCounts.GetValueOrDefault(id, 0),
                StudySecondsTotal: ds?.StudyTotalSeconds ?? 0,
                StudySecondsToday: todaySec,
                KanjiRemembered: ds?.Kanji ?? 0,
                KanaRemembered: ds?.Kana ?? 0,
                VocabRemembered: ds?.Vocab ?? 0,
                FsrsCards: ds?.Fsrs ?? 0,
                N3Completed: ds?.N3 ?? 0,
                SentencesDone: ds?.Sentences ?? 0,
                DojoXp: ds?.DojoXp ?? 0,
                WeakItemsCount: weakCounts.GetValueOrDefault(profileId, 0),
                TopWeakTopic: topWeakTopic.GetValueOrDefault(profileId, ""),
                QuizAttempts: quizCounts.GetValueOrDefault(profileId, 0),
                JlptExamsCount: js.Count,
                JlptPassedCount: js.Passed,
                BestJlptScore: js.Count > 0 ? js.BestScore : null);
        }

        var list = rawUsers.Select(u =>
            BuildSummary(u.Id, u.Username, u.DisplayName, u.Role, u.IsDisabled, u.CreatedAtUtc, u.LastLoginAtUtc, $"user:{u.Id}")
        ).ToList();

        if (!string.IsNullOrWhiteSpace(query))
        {
            var norm = NihongoDatabase.NormalizeInput(query);
            list = list.Where(u =>
                NihongoDatabase.NormalizeInput(u.Username).Contains(norm, StringComparison.Ordinal) ||
                NihongoDatabase.NormalizeInput(u.DisplayName).Contains(norm, StringComparison.Ordinal)
            ).ToList();
        }
        if (!string.IsNullOrWhiteSpace(roleFilter))
        {
            var rf = roleFilter.Trim().ToLowerInvariant();
            if (rf is "admin" or "user") list = list.Where(u => u.Role == rf).ToList();
        }
        if (!string.IsNullOrWhiteSpace(statusFilter))
        {
            var sf = statusFilter.Trim().ToLowerInvariant();
            if (sf == "active") list = list.Where(u => !u.IsDisabled).ToList();
            else if (sf == "disabled") list = list.Where(u => u.IsDisabled).ToList();
        }

        // Aggregate all anonymous guest profiles ("default" + per-device "guest:*")
        var guestProfileIds = new HashSet<string>(StringComparer.Ordinal);
        foreach (var pid in docStats.Keys.Concat(weakCounts.Keys).Concat(quizCounts.Keys).Concat(jlptStats.Keys))
            if (!pid.StartsWith("user:", StringComparison.Ordinal))
                guestProfileIds.Add(pid);
        guestDevicesCount = guestProfileIds.Count;

        if (guestProfileIds.Count <= 1)
        {
            var singlePid = guestProfileIds.FirstOrDefault() ?? db.DefaultProfileId;
            var guest = BuildSummary(
                id: singlePid,
                username: "guest",
                displayName: "Hồ sơ Khách (chưa đăng nhập)",
                role: "guest",
                disabled: false,
                created: StartedAtUtc,
                lastLogin: null,
                profileId: singlePid);
            return new AdminUsersResponse(list, guest);
        }

        long gStudy = 0, gToday = 0;
        int gKanji = 0, gKana = 0, gVocab = 0, gFsrs = 0, gN3 = 0, gSent = 0, gXp = 0;
        int gWeak = 0, gQuiz = 0, gJlpt = 0, gJlptPassed = 0;
        int? gBest = null;
        DateTimeOffset? gLastActive = null;
        string gTopTopic = "";
        foreach (var pid in guestProfileIds)
        {
            if (docStats.TryGetValue(pid, out var ds))
            {
                gStudy += ds.StudyTotalSeconds;
                if (ds.StudyTodayDate == todayKey) gToday += ds.StudyTodaySeconds;
                gKanji += ds.Kanji;
                gKana += ds.Kana;
                gVocab += ds.Vocab;
                gFsrs += ds.Fsrs;
                gN3 += ds.N3;
                gSent += ds.Sentences;
                gXp += ds.DojoXp;
                if (ds.LastActiveAtUtc is not null && (gLastActive is null || ds.LastActiveAtUtc > gLastActive))
                    gLastActive = ds.LastActiveAtUtc;
            }
            gWeak += weakCounts.GetValueOrDefault(pid, 0);
            if (gTopTopic.Length == 0 && topWeakTopic.TryGetValue(pid, out var tp)) gTopTopic = tp;
            gQuiz += quizCounts.GetValueOrDefault(pid, 0);
            if (jlptStats.TryGetValue(pid, out var js))
            {
                gJlpt += js.Count;
                gJlptPassed += js.Passed;
                if (js.Count > 0 && (gBest is null || js.BestScore > gBest)) gBest = js.BestScore;
            }
        }

        var aggregatedGuest = new AdminUserSummaryDto(
            Id: db.DefaultProfileId,
            Username: "guest",
            DisplayName: $"Hồ sơ Khách ({guestProfileIds.Count} thiết bị chưa đăng nhập)",
            Role: "guest",
            IsDisabled: false,
            CreatedAtUtc: StartedAtUtc,
            LastLoginAtUtc: null,
            LastActiveAtUtc: gLastActive,
            ActiveSessions: 0,
            StudySecondsTotal: gStudy,
            StudySecondsToday: gToday,
            KanjiRemembered: gKanji,
            KanaRemembered: gKana,
            VocabRemembered: gVocab,
            FsrsCards: gFsrs,
            N3Completed: gN3,
            SentencesDone: gSent,
            DojoXp: gXp,
            WeakItemsCount: gWeak,
            TopWeakTopic: gTopTopic,
            QuizAttempts: gQuiz,
            JlptExamsCount: gJlpt,
            JlptPassedCount: gJlptPassed,
            BestJlptScore: gBest);

        return new AdminUsersResponse(list, aggregatedGuest);
    }

    public AdminUserDetailResponse? GetUserDetail(string userId)
    {
        var usersResp = GetUsers(null, null, null);
        var isNamedGuestDevice = userId.StartsWith("guest:", StringComparison.Ordinal);
        var isGuest = isNamedGuestDevice
            || string.Equals(userId, "guest", StringComparison.OrdinalIgnoreCase)
            || string.Equals(userId, db.DefaultProfileId, StringComparison.OrdinalIgnoreCase);

        AdminUserSummaryDto? summary;
        string profileId;
        if (isNamedGuestDevice)
        {
            profileId = userId;
            var shortId = userId.Length > 14 ? userId[6..14] : userId[6..];
            summary = usersResp.GuestSummary with
            {
                Id = userId,
                Username = $"guest_{shortId}",
                DisplayName = $"Khách #{shortId}",
            };
        }
        else if (isGuest)
        {
            summary = usersResp.GuestSummary;
            profileId = summary.Id.StartsWith("guest:", StringComparison.Ordinal) ? summary.Id : db.DefaultProfileId;
        }
        else
        {
            summary = usersResp.Users.FirstOrDefault(u => u.Id == userId);
            if (summary is null) return null;
            profileId = $"user:{summary.Id}";
        }
        var maps = db.GetLookupMaps();

        // 1) Study time document
        var studySessions = 0;
        var studyByPage = new Dictionary<string, long>(StringComparer.Ordinal);
        var rawDaily = new Dictionary<string, long>(StringComparer.Ordinal);
        var studyRaw = db.ReadUserDocumentJsonForProfile(profileId, "study-time");
        if (!string.IsNullOrWhiteSpace(studyRaw))
        {
            try
            {
                var st = JsonSerializer.Deserialize<UserStateService.StudyTimeDoc>(studyRaw, NihongoDatabase.JsonOpts);
                if (st is not null)
                {
                    studySessions = st.SessionsCount;
                    foreach (var kv in st.ByPage) studyByPage[kv.Key] = kv.Value;
                    foreach (var kv in st.DailySeconds) rawDaily[kv.Key] = kv.Value;
                }
            }
            catch { }
        }

        // Build clean last-7-days series in Vietnam time (UTC+7)
        var todayVn = DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(7)).Date;
        var studyDaily = new List<AdminStudyDayDto>(7);
        for (var d = 6; d >= 0; d--)
        {
            var key = todayVn.AddDays(-d).ToString("yyyy-MM-dd");
            studyDaily.Add(new(key, rawDaily.GetValueOrDefault(key, 0)));
        }

        // 2) Kanji remembered breakdown by JLPT level + sample chars
        var kanjiByLevel = new Dictionary<string, int>(StringComparer.Ordinal)
        {
            ["N5"] = 0, ["N4"] = 0, ["N3"] = 0, ["N2"] = 0, ["N1"] = 0,
        };
        var rememberedKanji = new List<string>();
        var kanjiRaw = db.ReadUserDocumentJsonForProfile(profileId, "kanji-progress");
        if (!string.IsNullOrWhiteSpace(kanjiRaw))
        {
            try
            {
                using var doc = JsonDocument.Parse(kanjiRaw);
                if (doc.RootElement.TryGetProperty("rememberedKanji", out var arr) && arr.ValueKind == JsonValueKind.Array)
                {
                    foreach (var el in arr.EnumerateArray())
                    {
                        var ch = el.GetString();
                        if (string.IsNullOrWhiteSpace(ch)) continue;
                        rememberedKanji.Add(ch);
                        if (maps.KanjiLevel.TryGetValue(ch, out var lv) && kanjiByLevel.ContainsKey(lv))
                            kanjiByLevel[lv]++;
                    }
                }
            }
            catch { }
        }
        var recentKanji = rememberedKanji.TakeLast(40).Reverse().ToArray();

        // 3) FSRS deck stats (due count, lapses, most-forgotten flashcards)
        var fsrsDue = 0;
        var fsrsLapses = 0;
        var fsrsForgotten = new List<AdminUserWeakItemDto>();
        var fsrsRaw = db.ReadUserDocumentJsonForProfile(profileId, "fsrs-web-deck");
        if (!string.IsNullOrWhiteSpace(fsrsRaw))
        {
            try
            {
                using var doc = JsonDocument.Parse(fsrsRaw);
                var now = DateTimeOffset.UtcNow;
                var cardsEl = doc.RootElement.TryGetProperty("Cards", out var c1) ? c1
                    : doc.RootElement.TryGetProperty("cards", out var c2) ? c2 : default;
                if (cardsEl.ValueKind == JsonValueKind.Array)
                {
                    foreach (var c in cardsEl.EnumerateArray())
                    {
                        var dueStr = NihongoDatabase.Str(c, "DueAt");
                        if (dueStr.Length == 0) dueStr = NihongoDatabase.Str(c, "dueAt");
                        if (DateTimeOffset.TryParse(dueStr, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var dueAt) && dueAt <= now)
                            fsrsDue++;

                        var lapses = c.TryGetProperty("Lapses", out var l1) ? l1.GetInt32()
                            : c.TryGetProperty("lapses", out var l2) ? l2.GetInt32() : 0;
                        var reps = c.TryGetProperty("Reps", out var r1) ? r1.GetInt32()
                            : c.TryGetProperty("reps", out var r2) ? r2.GetInt32() : 0;
                        fsrsLapses += lapses;
                        if (lapses > 0)
                        {
                            var id = NihongoDatabase.Str(c, "Id"); if (id.Length == 0) id = NihongoDatabase.Str(c, "id");
                            var kind = NihongoDatabase.Str(c, "Kind"); if (kind.Length == 0) kind = NihongoDatabase.Str(c, "kind");
                            var word = NihongoDatabase.Str(c, "Word"); if (word.Length == 0) word = NihongoDatabase.Str(c, "word");
                            var reading = NihongoDatabase.Str(c, "Reading"); if (reading.Length == 0) reading = NihongoDatabase.Str(c, "reading");
                            var meaning = NihongoDatabase.Str(c, "MeaningVi"); if (meaning.Length == 0) meaning = NihongoDatabase.Str(c, "meaningVi");
                            var level = NihongoDatabase.Str(c, "Level"); if (level.Length == 0) level = NihongoDatabase.Str(c, "level");
                            var acc = reps + lapses > 0 ? (int)Math.Round(100.0 * Math.Max(0, reps - lapses) / (reps + lapses)) : 0;
                            fsrsForgotten.Add(new(id, string.IsNullOrWhiteSpace(kind) ? "vocabulary" : kind, level, word, reading, meaning, lapses, Math.Max(0, reps - lapses), 0, acc, null));
                        }
                    }
                }
            }
            catch { }
        }
        var topFsrsForgotten = fsrsForgotten.OrderByDescending(x => x.WrongCount).Take(12).ToArray();

        // 4) Per-user weaknesses + quiz history + JLPT exams
        var (weakByTopic, topWeaknesses) = LoadUserWeaknesses(profileId);
        var quizAttempts = LoadUserQuizAttempts(profileId, 20);
        var jlptExams = jlptExam.GetAttemptsForProfile(profileId, 20);

        return new AdminUserDetailResponse(
            User: summary,
            StudySessionsCount: studySessions,
            StudyDaily: studyDaily,
            StudyByPage: studyByPage,
            KanjiByLevel: kanjiByLevel,
            RecentRememberedKanji: recentKanji,
            FsrsDueCount: fsrsDue,
            FsrsTotalLapses: fsrsLapses,
            WeakByTopic: weakByTopic,
            TopWeaknesses: topWeaknesses,
            FsrsForgottenCards: topFsrsForgotten,
            JlptExams: jlptExams,
            QuizAttempts: quizAttempts);
    }

    public IReadOnlyList<AdminStudentExamResultDto> GetExamResults(string? levelFilter, string? typeFilter, string? query, int limit = 80)
    {
        limit = Math.Clamp(limit, 1, 200);
        var rawUsers = LoadUserRows();
        var profileMap = new Dictionary<string, (string Id, string Username, string DisplayName)>(StringComparer.Ordinal)
        {
            [db.DefaultProfileId] = (db.DefaultProfileId, "guest", "Hồ sơ Khách"),
        };
        foreach (var u in rawUsers)
            profileMap[$"user:{u.Id}"] = (u.Id, u.Username, u.DisplayName);

        (string Id, string Username, string DisplayName) ResolveProfileOwner(string pid)
        {
            if (profileMap.TryGetValue(pid, out var info)) return info;
            if (pid.StartsWith("guest:", StringComparison.Ordinal))
            {
                var shortId = pid.Length > 14 ? pid[6..14] : pid[6..];
                return (pid, $"guest_{shortId}", $"Khách #{shortId}");
            }
            return (pid, pid, pid);
        }

        var results = new List<AdminStudentExamResultDto>(limit);

        try
        {
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                db.EnsureAuthSqlServerSchema(con);
                using (var cmd = con.CreateCommand())
                {
                    cmd.CommandText = $"""
                        SELECT TOP ({limit}) id, profile_id, level, mode, total_score, max_score, passed,
                               correct_count, total_questions, duration_seconds, sections_json, completed_at_utc,
                               focus_section, strict_mode, focus_violations, focus_away_seconds
                        FROM dbo.user_jlpt_exams
                        ORDER BY completed_at_utc DESC
                        """;
                    using var r = cmd.ExecuteReader();
                    while (r.Read())
                    {
                        var who = ResolveProfileOwner(r.GetString(1));
                        var cc = r.GetInt32(7);
                        var tq = Math.Max(1, r.GetInt32(8));
                        var acc = (int)Math.Round(100.0 * cc / tq);
                        var ts = new DateTimeOffset(DateTime.SpecifyKind(r.GetDateTime(11), DateTimeKind.Utc));
                        results.Add(new(r.GetString(0), who.Id, who.Username, who.DisplayName, "JLPT",
                            r.GetString(2), r.GetString(3), r.GetInt32(4), r.GetInt32(5), r.GetBoolean(6),
                            cc, tq, acc, r.GetInt32(9), JlptExamService.ParseSections(r.GetString(10)), ts,
                            r.IsDBNull(12) ? "" : r.GetString(12),
                            !r.IsDBNull(13) && r.GetBoolean(13),
                            r.IsDBNull(14) ? 0 : r.GetInt32(14),
                            r.IsDBNull(15) ? 0 : r.GetInt32(15)));
                    }
                }
                using (var cmd = con.CreateCommand())
                {
                    cmd.CommandText = $"""
                        SELECT TOP ({limit}) CONVERT(NVARCHAR(64), id), profile_id, level, correct, total, completed_at_utc
                        FROM dbo.user_quiz_attempts
                        ORDER BY completed_at_utc DESC
                        """;
                    using var r = cmd.ExecuteReader();
                    while (r.Read())
                    {
                        var who = ResolveProfileOwner(r.GetString(1));
                        var cc = r.GetInt32(3);
                        var tq = Math.Max(1, r.GetInt32(4));
                        var acc = (int)Math.Round(100.0 * cc / tq);
                        var ts = new DateTimeOffset(DateTime.SpecifyKind(r.GetDateTime(5), DateTimeKind.Utc));
                        results.Add(new(r.GetString(0), who.Id, who.Username, who.DisplayName, "Quiz10",
                            r.GetString(2), "quiz", cc, tq, acc >= 70, cc, tq, acc, 0, [], ts));
                    }
                }
            }
            else
            {
                using var con = db.OpenUserDb();
                using (var cmd = con.CreateCommand())
                {
                    cmd.CommandText = $"""
                        SELECT id, profile_id, level, mode, total_score, max_score, passed,
                               correct_count, total_questions, duration_seconds, sections_json, completed_at_utc,
                               focus_section, strict_mode, focus_violations, focus_away_seconds
                        FROM user_jlpt_exams
                        ORDER BY completed_at_utc DESC
                        LIMIT {limit}
                        """;
                    using var r = cmd.ExecuteReader();
                    while (r.Read())
                    {
                        var who = ResolveProfileOwner(r.GetString(1));
                        var cc = r.GetInt32(7);
                        var tq = Math.Max(1, r.GetInt32(8));
                        var acc = (int)Math.Round(100.0 * cc / tq);
                        var ts = DateTimeOffset.TryParse(r.GetString(11), CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var dto)
                            ? dto : DateTimeOffset.UtcNow;
                        results.Add(new(r.GetString(0), who.Id, who.Username, who.DisplayName, "JLPT",
                            r.GetString(2), r.GetString(3), r.GetInt32(4), r.GetInt32(5), r.GetInt32(6) != 0,
                            cc, tq, acc, r.GetInt32(9), JlptExamService.ParseSections(r.GetString(10)), ts,
                            r.IsDBNull(12) ? "" : r.GetString(12),
                            !r.IsDBNull(13) && r.GetInt32(13) != 0,
                            r.IsDBNull(14) ? 0 : r.GetInt32(14),
                            r.IsDBNull(15) ? 0 : r.GetInt32(15)));
                    }
                }
                using (var cmd = con.CreateCommand())
                {
                    cmd.CommandText = $"""
                        SELECT id, profile_id, level, correct, total, completed_at_utc
                        FROM user_quiz_attempts
                        ORDER BY completed_at_utc DESC
                        LIMIT {limit}
                        """;
                    using var r = cmd.ExecuteReader();
                    while (r.Read())
                    {
                        var who = ResolveProfileOwner(r.GetString(1));
                        var cc = r.GetInt32(3);
                        var tq = Math.Max(1, r.GetInt32(4));
                        var acc = (int)Math.Round(100.0 * cc / tq);
                        var ts = DateTimeOffset.TryParse(r.GetString(5), CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var dto)
                            ? dto : DateTimeOffset.UtcNow;
                        results.Add(new(r.GetString(0), who.Id, who.Username, who.DisplayName, "Quiz10",
                            r.GetString(2), "quiz", cc, tq, acc >= 70, cc, tq, acc, 0, [], ts));
                    }
                }
            }
        }
        catch { }

        IEnumerable<AdminStudentExamResultDto> filtered = results;
        if (!string.IsNullOrWhiteSpace(levelFilter))
        {
            var lv = levelFilter.Trim().ToUpperInvariant();
            filtered = filtered.Where(x => string.Equals(x.Level, lv, StringComparison.OrdinalIgnoreCase));
        }
        if (!string.IsNullOrWhiteSpace(typeFilter))
        {
            var tf = typeFilter.Trim();
            if (tf.Equals("JLPT", StringComparison.OrdinalIgnoreCase) || tf.Equals("Quiz10", StringComparison.OrdinalIgnoreCase))
                filtered = filtered.Where(x => string.Equals(x.ExamType, tf, StringComparison.OrdinalIgnoreCase));
        }
        if (!string.IsNullOrWhiteSpace(query))
        {
            var norm = NihongoDatabase.NormalizeInput(query);
            filtered = filtered.Where(x =>
                NihongoDatabase.NormalizeInput(x.Username).Contains(norm, StringComparison.Ordinal) ||
                NihongoDatabase.NormalizeInput(x.DisplayName).Contains(norm, StringComparison.Ordinal));
        }

        return filtered.OrderByDescending(x => x.CompletedAtUtc).Take(limit).ToArray();
    }

    public (AuthUserDto? User, string? Error) CreateUser(AuthUserDto actor, AdminCreateUserRequest req)
    {
        var username = (req.Username ?? "").Trim();
        var password = req.Password ?? "";
        var displayName = string.IsNullOrWhiteSpace(req.DisplayName) ? username : req.DisplayName.Trim();
        var role = (req.Role ?? "user").Trim().ToLowerInvariant();

        if (!AuthService.IsValidUsername(username))
            return (null, "Tên đăng nhập dài 3–32 ký tự, chỉ gồm chữ cái, số hoặc . _ @ -");
        if (password.Length < 6)
            return (null, "Mật khẩu cần tối thiểu 6 ký tự.");
        if (role is not ("admin" or "user"))
            return (null, "Vai trò không hợp lệ (chỉ chấp nhận admin hoặc user).");
        if (displayName.Length > 40)
            displayName = displayName[..40];

        var norm = username.ToLowerInvariant();
        var userId = Guid.NewGuid().ToString("N");
        var hash = AuthService.HashPassword(password);
        var now = DateTimeOffset.UtcNow;

        if (db.IsSqlServer)
        {
            using var con = db.OpenSqlServer();
            db.EnsureAuthSqlServerSchema(con);
            using (var check = con.CreateCommand())
            {
                check.CommandText = "SELECT COUNT(*) FROM dbo.users WHERE username_norm = @u";
                check.Parameters.AddWithValue("@u", norm);
                if (Convert.ToInt32(check.ExecuteScalar()) > 0)
                    return (null, "Tên đăng nhập này đã tồn tại.");
            }
            using var ins = con.CreateCommand();
            ins.CommandText = """
                INSERT INTO dbo.users (id, username, username_norm, display_name, password_hash, role, is_disabled, last_login_at_utc, created_at_utc)
                VALUES (@id, @u, @un, @dn, @ph, @role, 0, NULL, @ts)
                """;
            ins.Parameters.AddWithValue("@id", userId);
            ins.Parameters.AddWithValue("@u", username);
            ins.Parameters.AddWithValue("@un", norm);
            ins.Parameters.AddWithValue("@dn", displayName);
            ins.Parameters.AddWithValue("@ph", hash);
            ins.Parameters.AddWithValue("@role", role);
            ins.Parameters.AddWithValue("@ts", now.UtcDateTime);
            ins.ExecuteNonQuery();
        }
        else
        {
            using var con = db.OpenUserDb();
            using (var check = con.CreateCommand())
            {
                check.CommandText = "SELECT COUNT(*) FROM users WHERE username_norm = @u";
                check.AddParam("@u", norm);
                if (Convert.ToInt32(check.ExecuteScalar()) > 0)
                    return (null, "Tên đăng nhập này đã tồn tại.");
            }
            using var ins = con.CreateCommand();
            ins.CommandText = """
                INSERT INTO users (id, username, username_norm, display_name, password_hash, role, is_disabled, last_login_at_utc, created_at_utc)
                VALUES (@id, @u, @un, @dn, @ph, @role, 0, NULL, @ts)
                """;
            ins.AddParam("@id", userId);
            ins.AddParam("@u", username);
            ins.AddParam("@un", norm);
            ins.AddParam("@dn", displayName);
            ins.AddParam("@ph", hash);
            ins.AddParam("@role", role);
            ins.AddParam("@ts", now.ToString("O"));
            ins.ExecuteNonQuery();
        }

        WriteAuditLog(actor.Username, "CREATE_USER", username, $"Tạo tài khoản {displayName} ({role})");
        return (new AuthUserDto(userId, username, displayName, now, role), null);
    }

    public (bool Ok, string? Error) UpdateUserRole(AuthUserDto actor, string targetUserId, string nextRole)
    {
        var role = (nextRole ?? "").Trim().ToLowerInvariant();
        if (role is not ("admin" or "user"))
            return (false, "Vai trò không hợp lệ (chỉ chấp nhận admin hoặc user).");

        if (actor.Id == targetUserId && role != "admin")
            return (false, "Bạn không thể tự gỡ quyền Admin của tài khoản đang đăng nhập.");

        var target = FindUserById(targetUserId);
        if (target is null) return (false, "Không tìm thấy người dùng.");

        if (target.Role == "admin" && role == "user" && CountAdmins() <= 1)
            return (false, "Không thể gỡ quyền Admin cuối cùng của hệ thống.");

        if (db.IsSqlServer)
        {
            using var con = db.OpenSqlServer();
            db.EnsureAuthSqlServerSchema(con);
            using var cmd = con.CreateCommand();
            cmd.CommandText = "UPDATE dbo.users SET role = @r WHERE id = @id";
            cmd.Parameters.AddWithValue("@r", role);
            cmd.Parameters.AddWithValue("@id", targetUserId);
            cmd.ExecuteNonQuery();
        }
        else
        {
            using var con = db.OpenUserDb();
            using var cmd = con.CreateCommand();
            cmd.CommandText = "UPDATE users SET role = @r WHERE id = @id";
            cmd.AddParam("@r", role);
            cmd.AddParam("@id", targetUserId);
            cmd.ExecuteNonQuery();
        }

        auth.EvictUserSessionCache(targetUserId);
        WriteAuditLog(actor.Username, "UPDATE_ROLE", target.Username, $"Đổi vai trò từ {target.Role} → {role}");
        return (true, null);
    }

    public (bool Ok, string? Error) SetUserDisabled(AuthUserDto actor, string targetUserId, bool isDisabled)
    {
        if (actor.Id == targetUserId && isDisabled)
            return (false, "Bạn không thể tự khóa tài khoản đang đăng nhập.");

        var target = FindUserById(targetUserId);
        if (target is null) return (false, "Không tìm thấy người dùng.");

        if (isDisabled && target.Role == "admin" && CountAdmins() <= 1)
            return (false, "Không thể khóa tài khoản Admin duy nhất.");

        if (db.IsSqlServer)
        {
            using var con = db.OpenSqlServer();
            db.EnsureAuthSqlServerSchema(con);
            using var cmd = con.CreateCommand();
            cmd.CommandText = "UPDATE dbo.users SET is_disabled = @d WHERE id = @id";
            cmd.Parameters.AddWithValue("@d", isDisabled);
            cmd.Parameters.AddWithValue("@id", targetUserId);
            cmd.ExecuteNonQuery();
        }
        else
        {
            using var con = db.OpenUserDb();
            using var cmd = con.CreateCommand();
            cmd.CommandText = "UPDATE users SET is_disabled = @d WHERE id = @id";
            cmd.AddParam("@d", isDisabled ? 1 : 0);
            cmd.AddParam("@id", targetUserId);
            cmd.ExecuteNonQuery();
        }

        if (isDisabled) auth.RevokeAllUserSessions(targetUserId);
        else auth.EvictUserSessionCache(targetUserId);

        WriteAuditLog(actor.Username, isDisabled ? "LOCK_USER" : "UNLOCK_USER", target.Username,
            isDisabled ? "Khóa tài khoản và thu hồi toàn bộ phiên đăng nhập" : "Mở khóa tài khoản");
        return (true, null);
    }

    public (bool Ok, string? Error) ResetUserPassword(AuthUserDto actor, string targetUserId, string newPassword)
    {
        if (string.IsNullOrEmpty(newPassword) || newPassword.Length < 6)
            return (false, "Mật khẩu mới cần tối thiểu 6 ký tự.");

        var target = FindUserById(targetUserId);
        if (target is null) return (false, "Không tìm thấy người dùng.");

        var hash = AuthService.HashPassword(newPassword);
        if (db.IsSqlServer)
        {
            using var con = db.OpenSqlServer();
            db.EnsureAuthSqlServerSchema(con);
            using var cmd = con.CreateCommand();
            cmd.CommandText = "UPDATE dbo.users SET password_hash = @h WHERE id = @id";
            cmd.Parameters.AddWithValue("@h", hash);
            cmd.Parameters.AddWithValue("@id", targetUserId);
            cmd.ExecuteNonQuery();
        }
        else
        {
            using var con = db.OpenUserDb();
            using var cmd = con.CreateCommand();
            cmd.CommandText = "UPDATE users SET password_hash = @h WHERE id = @id";
            cmd.AddParam("@h", hash);
            cmd.AddParam("@id", targetUserId);
            cmd.ExecuteNonQuery();
        }

        auth.RevokeAllUserSessions(targetUserId);
        WriteAuditLog(actor.Username, "RESET_PASSWORD", target.Username, "Đặt lại mật khẩu và đăng xuất các phiên cũ");
        return (true, null);
    }

    public (int Revoked, string? Error) RevokeUserSessions(AuthUserDto actor, string targetUserId)
    {
        var target = FindUserById(targetUserId);
        if (target is null) return (0, "Không tìm thấy người dùng.");
        var count = auth.RevokeAllUserSessions(targetUserId);
        WriteAuditLog(actor.Username, "REVOKE_SESSIONS", target.Username, $"Thu hồi {count} phiên đăng nhập");
        return (count, null);
    }

    public (bool Ok, string? Error) DeleteUser(AuthUserDto actor, string targetUserId)
    {
        if (actor.Id == targetUserId)
            return (false, "Bạn không thể tự xóa tài khoản đang đăng nhập.");

        var target = FindUserById(targetUserId);
        if (target is null) return (false, "Không tìm thấy người dùng.");

        if (target.Role == "admin" && CountAdmins() <= 1)
            return (false, "Không thể xóa tài khoản Admin cuối cùng.");

        var profileId = $"user:{targetUserId}";
        auth.RevokeAllUserSessions(targetUserId);

        if (db.IsSqlServer)
        {
            using var con = db.OpenSqlServer();
            db.EnsureAuthSqlServerSchema(con);
            using var cmd = con.CreateCommand();
            cmd.CommandText = """
                DELETE FROM dbo.user_sessions WHERE user_id = @id;
                DELETE FROM dbo.user_documents WHERE profile_id = @p;
                DELETE FROM dbo.user_weakness_items WHERE profile_id = @p;
                DELETE FROM dbo.user_quiz_attempts WHERE profile_id = @p;
                DELETE FROM dbo.user_jlpt_exams WHERE profile_id = @p;
                DELETE FROM dbo.user_jlpt_sessions WHERE profile_id = @p;
                DELETE FROM dbo.users WHERE id = @id;
                """;
            cmd.Parameters.AddWithValue("@id", targetUserId);
            cmd.Parameters.AddWithValue("@p", profileId);
            cmd.ExecuteNonQuery();
        }
        else
        {
            using var con = db.OpenUserDb();
            foreach (var (sql, paramName, paramValue) in new (string, string, string)[]
            {
                ("DELETE FROM user_sessions WHERE user_id = @id", "@id", targetUserId),
                ("DELETE FROM user_documents WHERE profile_id = @p", "@p", profileId),
                ("DELETE FROM user_weakness_items WHERE profile_id = @p", "@p", profileId),
                ("DELETE FROM user_quiz_attempts WHERE profile_id = @p", "@p", profileId),
                ("DELETE FROM user_jlpt_exams WHERE profile_id = @p", "@p", profileId),
                ("DELETE FROM user_jlpt_sessions WHERE profile_id = @p", "@p", profileId),
                ("DELETE FROM users WHERE id = @id", "@id", targetUserId),
            })
            {
                using var cmd = con.CreateCommand();
                cmd.CommandText = sql;
                cmd.AddParam(paramName, paramValue);
                cmd.ExecuteNonQuery();
            }
        }

        db.InvalidateProfileCache(profileId);
        WriteAuditLog(actor.Username, "DELETE_USER", target.Username, $"Xóa tài khoản {target.DisplayName} và toàn bộ dữ liệu học");
        return (true, null);
    }

    public int PurgeExpiredSessions(AuthUserDto actor)
    {
        var authPurged = auth.PurgeExpiredSessions();
        var examPurged = 0;
        var now = DateTimeOffset.UtcNow;
        try
        {
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                db.EnsureAuthSqlServerSchema(con);
                using var cmd = con.CreateCommand();
                cmd.CommandText = "DELETE FROM dbo.user_jlpt_sessions WHERE expires_at_utc <= @now";
                cmd.Parameters.AddWithValue("@now", now.UtcDateTime);
                examPurged = cmd.ExecuteNonQuery();
            }
            else
            {
                using var con = db.OpenUserDb();
                using var cmd = con.CreateCommand();
                cmd.CommandText = "DELETE FROM user_jlpt_sessions WHERE expires_at_utc <= @now";
                cmd.AddParam("@now", now.ToString("O"));
                examPurged = cmd.ExecuteNonQuery();
            }
        }
        catch { }

        var total = authPurged + examPurged;
        WriteAuditLog(actor.Username, "PURGE_SESSIONS", "system",
            $"Dọn {authPurged} phiên đăng nhập & {examPurged} phiên đề thi JLPT hết hạn");
        return total;
    }

    public IReadOnlyList<AdminAuditLogDto> GetAuditLogs(int limit = 50)
    {
        limit = Math.Clamp(limit, 1, 200);
        var list = new List<AdminAuditLogDto>(limit);
        try
        {
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                db.EnsureAuthSqlServerSchema(con);
                using var cmd = con.CreateCommand();
                cmd.CommandText = $"SELECT TOP ({limit}) id, admin_username, action, target, detail, created_at_utc FROM dbo.admin_audit_logs ORDER BY id DESC";
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    var ts = new DateTimeOffset(DateTime.SpecifyKind(r.GetDateTime(5), DateTimeKind.Utc));
                    list.Add(new(r.GetInt64(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), ts));
                }
            }
            else
            {
                using var con = db.OpenUserDb();
                using var cmd = con.CreateCommand();
                cmd.CommandText = $"SELECT id, admin_username, action, target, detail, created_at_utc FROM admin_audit_logs ORDER BY id DESC LIMIT {limit}";
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    var ts = DateTimeOffset.TryParse(r.GetString(5), CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var dto)
                        ? dto : DateTimeOffset.UtcNow;
                    list.Add(new(r.GetInt64(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), ts));
                }
            }
        }
        catch { }
        return list;
    }

    private void WriteAuditLog(string adminUsername, string action, string target, string detail)
    {
        try
        {
            var now = DateTimeOffset.UtcNow;
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                db.EnsureAuthSqlServerSchema(con);
                using var cmd = con.CreateCommand();
                cmd.CommandText = """
                    INSERT INTO dbo.admin_audit_logs (admin_username, action, target, detail, created_at_utc)
                    VALUES (@a, @act, @t, @d, @ts)
                    """;
                cmd.Parameters.AddWithValue("@a", adminUsername);
                cmd.Parameters.AddWithValue("@act", action);
                cmd.Parameters.AddWithValue("@t", target);
                cmd.Parameters.AddWithValue("@d", detail);
                cmd.Parameters.AddWithValue("@ts", now.UtcDateTime);
                cmd.ExecuteNonQuery();
            }
            else
            {
                using var con = db.OpenUserDb();
                using var cmd = con.CreateCommand();
                cmd.CommandText = """
                    INSERT INTO admin_audit_logs (admin_username, action, target, detail, created_at_utc)
                    VALUES (@a, @act, @t, @d, @ts)
                    """;
                cmd.AddParam("@a", adminUsername);
                cmd.AddParam("@act", action);
                cmd.AddParam("@t", target);
                cmd.AddParam("@d", detail);
                cmd.AddParam("@ts", now.ToString("O"));
                cmd.ExecuteNonQuery();
            }
        }
        catch { }
    }

    private AdminContentStatsDto BuildContentStats()
    {
        var vocabByLevel = db.GetLevelCounts("vocab");
        var kanjiByLevel = db.GetLevelCounts("kanji");
        var grammarByLevel = db.GetLevelCounts("grammar");
        var maps = db.GetLookupMaps();
        var minna = referenceContent.GetMinnaVocabLessons();
        var sentences = referenceContent.GetSentences("");
        var n3 = courseContent.GetN3Course();
        var classroom = courseContent.GetClassroomSources();

        return new AdminContentStatsDto(
            VocabTotal: vocabByLevel.Values.Sum(),
            KanjiTotal: kanjiByLevel.Values.Sum(),
            GrammarTotal: grammarByLevel.Values.Sum(),
            GrammarEnriched: maps.GrammarEnrichment.Count,
            MinnaLessons: minna.Count,
            MinnaItems: minna.Sum(m => m.Count),
            N3Lessons: n3.TotalCount,
            SentenceLessons: sentences.Count,
            ClassroomSources: classroom.Count,
            VocabByLevel: vocabByLevel,
            KanjiByLevel: kanjiByLevel,
            GrammarByLevel: grammarByLevel);
    }

    private (int QuizCount, int AvgAcc, int WeakCount, IReadOnlyList<AdminGlobalWeakItemDto> TopWeak, IReadOnlyList<AdminGlobalWeakItemDto> TopForgottenVocab) ReadGlobalQuizAndWeaknessStats()
    {
        int quizCount = 0, quizCorrect = 0, quizTotal = 0, totalWeak = 0;
        var topWeak = new List<AdminGlobalWeakItemDto>(20);
        var topVocab = new List<AdminGlobalWeakItemDto>(15);

        try
        {
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                using var cmd = con.CreateCommand();
                cmd.CommandText = """
                    SELECT COUNT(*), ISNULL(SUM(correct), 0), ISNULL(SUM(total), 0) FROM dbo.user_quiz_attempts;
                    SELECT COUNT(*) FROM dbo.user_weakness_items WHERE wrong_count > 0;
                    SELECT TOP (20)
                        item_key, MAX(topic), MAX(level), MAX(prompt), MAX(hint), MAX(answer),
                        COUNT(DISTINCT profile_id) AS learners,
                        SUM(wrong_count) AS total_wrong,
                        SUM(correct_count) AS total_correct
                    FROM dbo.user_weakness_items
                    WHERE wrong_count > 0
                    GROUP BY item_key
                    ORDER BY SUM(wrong_count) DESC, COUNT(DISTINCT profile_id) DESC;
                    SELECT TOP (15)
                        item_key, MAX(topic), MAX(level), MAX(prompt), MAX(hint), MAX(answer),
                        COUNT(DISTINCT profile_id) AS learners,
                        SUM(wrong_count) AS total_wrong,
                        SUM(correct_count) AS total_correct
                    FROM dbo.user_weakness_items
                    WHERE wrong_count > 0 AND LOWER(topic) = N'vocabulary'
                    GROUP BY item_key
                    ORDER BY SUM(wrong_count) DESC, COUNT(DISTINCT profile_id) DESC;
                    """;
                using var r = cmd.ExecuteReader();
                if (r.Read()) { quizCount = r.GetInt32(0); quizCorrect = r.GetInt32(1); quizTotal = r.GetInt32(2); }
                if (r.NextResult() && r.Read()) totalWeak = r.GetInt32(0);
                if (r.NextResult())
                {
                    while (r.Read())
                    {
                        var w = r.GetInt32(7);
                        var c = r.GetInt32(8);
                        var acc = c + w > 0 ? (int)Math.Round(100.0 * c / (c + w)) : 0;
                        topWeak.Add(new(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetString(5),
                            r.GetInt32(6), w, c, acc));
                    }
                }
                if (r.NextResult())
                {
                    while (r.Read())
                    {
                        var w = r.GetInt32(7);
                        var c = r.GetInt32(8);
                        var acc = c + w > 0 ? (int)Math.Round(100.0 * c / (c + w)) : 0;
                        topVocab.Add(new(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetString(5),
                            r.GetInt32(6), w, c, acc));
                    }
                }
            }
            else
            {
                using var con = db.OpenUserDb();
                using (var cmd = con.CreateCommand())
                {
                    cmd.CommandText = "SELECT COUNT(*), COALESCE(SUM(correct), 0), COALESCE(SUM(total), 0) FROM user_quiz_attempts";
                    using var r = cmd.ExecuteReader();
                    if (r.Read()) { quizCount = Convert.ToInt32(r.GetValue(0)); quizCorrect = Convert.ToInt32(r.GetValue(1)); quizTotal = Convert.ToInt32(r.GetValue(2)); }
                }
                using (var cmd = con.CreateCommand())
                {
                    cmd.CommandText = "SELECT COUNT(*) FROM user_weakness_items WHERE wrong_count > 0";
                    totalWeak = Convert.ToInt32(cmd.ExecuteScalar());
                }
                using (var cmd = con.CreateCommand())
                {
                    cmd.CommandText = """
                        SELECT
                            item_key, MAX(topic), MAX(level), MAX(prompt), MAX(hint), MAX(answer),
                            COUNT(DISTINCT profile_id) AS learners,
                            SUM(wrong_count) AS total_wrong,
                            SUM(correct_count) AS total_correct
                        FROM user_weakness_items
                        WHERE wrong_count > 0
                        GROUP BY item_key
                        ORDER BY SUM(wrong_count) DESC, COUNT(DISTINCT profile_id) DESC
                        LIMIT 20
                        """;
                    using var r = cmd.ExecuteReader();
                    while (r.Read())
                    {
                        var w = Convert.ToInt32(r.GetValue(7));
                        var c = Convert.ToInt32(r.GetValue(8));
                        var acc = c + w > 0 ? (int)Math.Round(100.0 * c / (c + w)) : 0;
                        topWeak.Add(new(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetString(5),
                            Convert.ToInt32(r.GetValue(6)), w, c, acc));
                    }
                }
                using (var cmd = con.CreateCommand())
                {
                    cmd.CommandText = """
                        SELECT
                            item_key, MAX(topic), MAX(level), MAX(prompt), MAX(hint), MAX(answer),
                            COUNT(DISTINCT profile_id) AS learners,
                            SUM(wrong_count) AS total_wrong,
                            SUM(correct_count) AS total_correct
                        FROM user_weakness_items
                        WHERE wrong_count > 0 AND LOWER(topic) = 'vocabulary'
                        GROUP BY item_key
                        ORDER BY SUM(wrong_count) DESC, COUNT(DISTINCT profile_id) DESC
                        LIMIT 15
                        """;
                    using var r = cmd.ExecuteReader();
                    while (r.Read())
                    {
                        var w = Convert.ToInt32(r.GetValue(7));
                        var c = Convert.ToInt32(r.GetValue(8));
                        var acc = c + w > 0 ? (int)Math.Round(100.0 * c / (c + w)) : 0;
                        topVocab.Add(new(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetString(5),
                            Convert.ToInt32(r.GetValue(6)), w, c, acc));
                    }
                }
            }
        }
        catch { }

        var avgAcc = quizTotal > 0 ? (int)Math.Round(100.0 * quizCorrect / quizTotal) : 0;
        return (quizCount, avgAcc, totalWeak, topWeak, topVocab);
    }

    private (Dictionary<string, int> ByTopic, IReadOnlyList<AdminUserWeakItemDto> Top) LoadUserWeaknesses(string profileId)
    {
        var byTopic = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        var list = new List<AdminUserWeakItemDto>(20);
        try
        {
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                using var cmd = con.CreateCommand();
                cmd.CommandText = """
                    SELECT LOWER(topic), COUNT(*) FROM dbo.user_weakness_items WHERE profile_id = @p AND wrong_count > 0 GROUP BY LOWER(topic);
                    SELECT TOP (20) item_key, topic, level, prompt, hint, answer, wrong_count, correct_count, consecutive_wrongs, last_wrong_at_utc
                    FROM dbo.user_weakness_items
                    WHERE profile_id = @p AND wrong_count > 0
                    ORDER BY consecutive_wrongs DESC, wrong_count DESC, last_wrong_at_utc DESC;
                    """;
                cmd.Parameters.AddWithValue("@p", profileId);
                using var r = cmd.ExecuteReader();
                while (r.Read()) byTopic[r.GetString(0)] = r.GetInt32(1);
                if (r.NextResult())
                {
                    while (r.Read())
                    {
                        var w = r.GetInt32(6);
                        var c = r.GetInt32(7);
                        var acc = c + w > 0 ? (int)Math.Round(100.0 * c / (c + w)) : 0;
                        DateTimeOffset? lastW = r.IsDBNull(9) ? null : new DateTimeOffset(DateTime.SpecifyKind(r.GetDateTime(9), DateTimeKind.Utc));
                        list.Add(new(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetString(5),
                            w, c, r.GetInt32(8), acc, lastW));
                    }
                }
            }
            else
            {
                using var con = db.OpenUserDb();
                using (var cmd = con.CreateCommand())
                {
                    cmd.CommandText = "SELECT LOWER(topic), COUNT(*) FROM user_weakness_items WHERE profile_id = @p AND wrong_count > 0 GROUP BY LOWER(topic)";
                    cmd.AddParam("@p", profileId);
                    using var r = cmd.ExecuteReader();
                    while (r.Read()) byTopic[r.GetString(0)] = Convert.ToInt32(r.GetValue(1));
                }
                using (var cmd = con.CreateCommand())
                {
                    cmd.CommandText = """
                        SELECT item_key, topic, level, prompt, hint, answer, wrong_count, correct_count, consecutive_wrongs, last_wrong_at_utc
                        FROM user_weakness_items
                        WHERE profile_id = @p AND wrong_count > 0
                        ORDER BY consecutive_wrongs DESC, wrong_count DESC, last_wrong_at_utc DESC
                        LIMIT 20
                        """;
                    cmd.AddParam("@p", profileId);
                    using var r = cmd.ExecuteReader();
                    while (r.Read())
                    {
                        var w = r.GetInt32(6);
                        var c = r.GetInt32(7);
                        var acc = c + w > 0 ? (int)Math.Round(100.0 * c / (c + w)) : 0;
                        DateTimeOffset? lastW = !r.IsDBNull(9) && DateTimeOffset.TryParse(r.GetString(9), CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var dto)
                            ? dto : null;
                        list.Add(new(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetString(5),
                            w, c, r.GetInt32(8), acc, lastW));
                    }
                }
            }
        }
        catch { }
        return (byTopic, list);
    }

    private IReadOnlyList<AdminUserQuizAttemptDto> LoadUserQuizAttempts(string profileId, int limit)
    {
        var list = new List<AdminUserQuizAttemptDto>(limit);
        try
        {
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                using var cmd = con.CreateCommand();
                cmd.CommandText = $"SELECT TOP ({limit}) CONVERT(NVARCHAR(64), id), level, correct, total, completed_at_utc FROM dbo.user_quiz_attempts WHERE profile_id = @p ORDER BY completed_at_utc DESC";
                cmd.Parameters.AddWithValue("@p", profileId);
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    var c = r.GetInt32(2);
                    var t = Math.Max(1, r.GetInt32(3));
                    var ts = new DateTimeOffset(DateTime.SpecifyKind(r.GetDateTime(4), DateTimeKind.Utc));
                    list.Add(new(r.GetString(0), r.GetString(1), c, t, (int)Math.Round(100.0 * c / t), ts));
                }
            }
            else
            {
                using var con = db.OpenUserDb();
                using var cmd = con.CreateCommand();
                cmd.CommandText = $"SELECT id, level, correct, total, completed_at_utc FROM user_quiz_attempts WHERE profile_id = @p ORDER BY completed_at_utc DESC LIMIT {limit}";
                cmd.AddParam("@p", profileId);
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    var c = r.GetInt32(2);
                    var t = Math.Max(1, r.GetInt32(3));
                    var ts = DateTimeOffset.TryParse(r.GetString(4), CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var dto)
                        ? dto : DateTimeOffset.UtcNow;
                    list.Add(new(r.GetString(0), r.GetString(1), c, t, (int)Math.Round(100.0 * c / t), ts));
                }
            }
        }
        catch { }
        return list;
    }

    private int CountActiveSessions()
    {
        var now = DateTimeOffset.UtcNow;
        try
        {
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                db.EnsureAuthSqlServerSchema(con);
                using var cmd = con.CreateCommand();
                cmd.CommandText = "SELECT COUNT(*) FROM dbo.user_sessions WHERE expires_at_utc > @now";
                cmd.Parameters.AddWithValue("@now", now.UtcDateTime);
                return Convert.ToInt32(cmd.ExecuteScalar());
            }
            using var sCon = db.OpenUserDb();
            using var sCmd = sCon.CreateCommand();
            sCmd.CommandText = "SELECT COUNT(*) FROM user_sessions WHERE expires_at_utc > @now";
            sCmd.AddParam("@now", now.ToString("O"));
            return Convert.ToInt32(sCmd.ExecuteScalar());
        }
        catch { return 0; }
    }

    private int CountAdmins()
    {
        if (db.IsSqlServer)
        {
            using var con = db.OpenSqlServer();
            db.EnsureAuthSqlServerSchema(con);
            using var cmd = con.CreateCommand();
            cmd.CommandText = "SELECT COUNT(*) FROM dbo.users WHERE role = N'admin' AND is_disabled = 0";
            return Convert.ToInt32(cmd.ExecuteScalar());
        }
        using var sCon = db.OpenUserDb();
        using var sCmd = sCon.CreateCommand();
        sCmd.CommandText = "SELECT COUNT(*) FROM users WHERE role = 'admin' AND is_disabled = 0";
        return Convert.ToInt32(sCmd.ExecuteScalar());
    }

    private RawUserRow? FindUserById(string userId) => LoadUserRows().FirstOrDefault(u => u.Id == userId);

    private List<RawUserRow> LoadUserRows()
    {
        var list = new List<RawUserRow>();
        try
        {
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                db.EnsureAuthSqlServerSchema(con);
                using var cmd = con.CreateCommand();
                cmd.CommandText = "SELECT id, username, display_name, role, is_disabled, created_at_utc, last_login_at_utc FROM dbo.users ORDER BY created_at_utc DESC";
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    var created = new DateTimeOffset(DateTime.SpecifyKind(r.GetDateTime(5), DateTimeKind.Utc));
                    DateTimeOffset? lastLogin = r.IsDBNull(6) ? null : new DateTimeOffset(DateTime.SpecifyKind(r.GetDateTime(6), DateTimeKind.Utc));
                    list.Add(new(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetBoolean(4), created, lastLogin));
                }
            }
            else
            {
                using var con = db.OpenUserDb();
                using var cmd = con.CreateCommand();
                cmd.CommandText = "SELECT id, username, display_name, role, is_disabled, created_at_utc, last_login_at_utc FROM users ORDER BY created_at_utc DESC";
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    var created = DateTimeOffset.TryParse(r.GetString(5), CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var dto)
                        ? dto : DateTimeOffset.UtcNow;
                    DateTimeOffset? lastLogin = !r.IsDBNull(6) && DateTimeOffset.TryParse(r.GetString(6), CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var ldto)
                        ? ldto : null;
                    list.Add(new(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetInt32(4) != 0, created, lastLogin));
                }
            }
        }
        catch { }
        return list;
    }

    private Dictionary<string, int> LoadActiveSessionCountsByUser()
    {
        var map = new Dictionary<string, int>(StringComparer.Ordinal);
        var now = DateTimeOffset.UtcNow;
        try
        {
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                db.EnsureAuthSqlServerSchema(con);
                using var cmd = con.CreateCommand();
                cmd.CommandText = "SELECT user_id, COUNT(*) FROM dbo.user_sessions WHERE expires_at_utc > @now GROUP BY user_id";
                cmd.Parameters.AddWithValue("@now", now.UtcDateTime);
                using var r = cmd.ExecuteReader();
                while (r.Read()) map[r.GetString(0)] = r.GetInt32(1);
            }
            else
            {
                using var con = db.OpenUserDb();
                using var cmd = con.CreateCommand();
                cmd.CommandText = "SELECT user_id, COUNT(*) FROM user_sessions WHERE expires_at_utc > @now GROUP BY user_id";
                cmd.AddParam("@now", now.ToString("O"));
                using var r = cmd.ExecuteReader();
                while (r.Read()) map[r.GetString(0)] = Convert.ToInt32(r.GetValue(1));
            }
        }
        catch { }
        return map;
    }

    private (
        Dictionary<string, int> WeakCounts,
        Dictionary<string, string> TopWeakTopic,
        Dictionary<string, int> QuizCounts,
        Dictionary<string, (int Count, int Passed, int BestScore)> JlptStats) LoadProfileActivityCounts()
    {
        var weak = new Dictionary<string, int>(StringComparer.Ordinal);
        var topTopic = new Dictionary<string, string>(StringComparer.Ordinal);
        var topicWeights = new Dictionary<string, Dictionary<string, int>>(StringComparer.Ordinal);
        var quiz = new Dictionary<string, int>(StringComparer.Ordinal);
        var jlpt = new Dictionary<string, (int Count, int Passed, int BestScore)>(StringComparer.Ordinal);

        try
        {
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                db.EnsureAuthSqlServerSchema(con);
                using var cmd = con.CreateCommand();
                cmd.CommandText = """
                    SELECT profile_id, LOWER(topic), COUNT(*), ISNULL(SUM(wrong_count), 0)
                    FROM dbo.user_weakness_items WHERE wrong_count > 0 GROUP BY profile_id, LOWER(topic);
                    SELECT profile_id, COUNT(*) FROM dbo.user_quiz_attempts GROUP BY profile_id;
                    SELECT profile_id, COUNT(*), ISNULL(SUM(CASE WHEN passed = 1 THEN 1 ELSE 0 END), 0), ISNULL(MAX(total_score), 0)
                    FROM dbo.user_jlpt_exams GROUP BY profile_id;
                    """;
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    var pid = r.GetString(0);
                    var tp = r.GetString(1);
                    var cnt = r.GetInt32(2);
                    var sumW = r.GetInt32(3);
                    weak[pid] = weak.GetValueOrDefault(pid, 0) + cnt;
                    if (!topicWeights.TryGetValue(pid, out var map)) topicWeights[pid] = map = new(StringComparer.Ordinal);
                    map[tp] = map.GetValueOrDefault(tp, 0) + sumW;
                }
                if (r.NextResult())
                    while (r.Read()) quiz[r.GetString(0)] = r.GetInt32(1);
                if (r.NextResult())
                    while (r.Read()) jlpt[r.GetString(0)] = (r.GetInt32(1), r.GetInt32(2), r.GetInt32(3));
            }
            else
            {
                using var con = db.OpenUserDb();
                using (var cmd = con.CreateCommand())
                {
                    cmd.CommandText = "SELECT profile_id, LOWER(topic), COUNT(*), COALESCE(SUM(wrong_count), 0) FROM user_weakness_items WHERE wrong_count > 0 GROUP BY profile_id, LOWER(topic)";
                    using var r = cmd.ExecuteReader();
                    while (r.Read())
                    {
                        var pid = r.GetString(0);
                        var tp = r.GetString(1);
                        var cnt = Convert.ToInt32(r.GetValue(2));
                        var sumW = Convert.ToInt32(r.GetValue(3));
                        weak[pid] = weak.GetValueOrDefault(pid, 0) + cnt;
                        if (!topicWeights.TryGetValue(pid, out var map)) topicWeights[pid] = map = new(StringComparer.Ordinal);
                        map[tp] = map.GetValueOrDefault(tp, 0) + sumW;
                    }
                }
                using (var cmd = con.CreateCommand())
                {
                    cmd.CommandText = "SELECT profile_id, COUNT(*) FROM user_quiz_attempts GROUP BY profile_id";
                    using var r = cmd.ExecuteReader();
                    while (r.Read()) quiz[r.GetString(0)] = Convert.ToInt32(r.GetValue(1));
                }
                using (var cmd = con.CreateCommand())
                {
                    cmd.CommandText = "SELECT profile_id, COUNT(*), COALESCE(SUM(CASE WHEN passed != 0 THEN 1 ELSE 0 END), 0), COALESCE(MAX(total_score), 0) FROM user_jlpt_exams GROUP BY profile_id";
                    using var r = cmd.ExecuteReader();
                    while (r.Read()) jlpt[r.GetString(0)] = (Convert.ToInt32(r.GetValue(1)), Convert.ToInt32(r.GetValue(2)), Convert.ToInt32(r.GetValue(3)));
                }
            }

            foreach (var kv in topicWeights)
                topTopic[kv.Key] = kv.Value.OrderByDescending(x => x.Value).First().Key;
        }
        catch { }

        return (weak, topTopic, quiz, jlpt);
    }

    private Dictionary<string, ProfileDocMetrics> LoadProfileDocumentStats()
    {
        var map = new Dictionary<string, ProfileDocMetrics>(StringComparer.Ordinal);
        void Accumulate(string profileId, string key, string json)
        {
            if (!map.TryGetValue(profileId, out var m))
                map[profileId] = m = new ProfileDocMetrics();
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;
                switch (key)
                {
                    case "kanji-progress":
                        m.Kanji = NihongoDatabase.ArrayLen(root, "rememberedKanji");
                        break;
                    case "kana-progress":
                        m.Kana = NihongoDatabase.ArrayLen(root, "remembered");
                        break;
                    case "vocab-remembered":
                        m.Vocab = root.ValueKind == JsonValueKind.Array ? root.GetArrayLength() : 0;
                        break;
                    case "sentences-done":
                        m.Sentences = root.ValueKind == JsonValueKind.Array ? root.GetArrayLength() : 0;
                        break;
                    case "fsrs-web-deck":
                        m.Fsrs = NihongoDatabase.ArrayLen(root, "Cards");
                        if (m.Fsrs == 0) m.Fsrs = NihongoDatabase.ArrayLen(root, "cards");
                        break;
                    case "dojo-progress":
                        if (root.TryGetProperty("xp", out var xpEl) && xpEl.ValueKind == JsonValueKind.Number)
                            m.DojoXp = xpEl.GetInt32();
                        break;
                    case "study-time":
                        if (root.TryGetProperty("TotalSeconds", out var ts1) && ts1.ValueKind == JsonValueKind.Number) m.StudyTotalSeconds = ts1.GetInt64();
                        else if (root.TryGetProperty("totalSeconds", out var ts2) && ts2.ValueKind == JsonValueKind.Number) m.StudyTotalSeconds = ts2.GetInt64();
                        if (root.TryGetProperty("TodaySeconds", out var td1) && td1.ValueKind == JsonValueKind.Number) m.StudyTodaySeconds = td1.GetInt64();
                        else if (root.TryGetProperty("todaySeconds", out var td2) && td2.ValueKind == JsonValueKind.Number) m.StudyTodaySeconds = td2.GetInt64();
                        m.StudyTodayDate = NihongoDatabase.Str(root, "TodayDate");
                        if (m.StudyTodayDate.Length == 0) m.StudyTodayDate = NihongoDatabase.Str(root, "todayDate");
                        var la = NihongoDatabase.Str(root, "LastActiveAtUtc");
                        if (la.Length == 0) la = NihongoDatabase.Str(root, "lastActiveAtUtc");
                        if (DateTimeOffset.TryParse(la, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var laDto))
                            m.LastActiveAtUtc = laDto;
                        var dailyEl = root.TryGetProperty("DailySeconds", out var d1) ? d1
                            : root.TryGetProperty("dailySeconds", out var d2) ? d2 : default;
                        if (dailyEl.ValueKind == JsonValueKind.Object)
                        {
                            foreach (var dp in dailyEl.EnumerateObject())
                                if (dp.Value.ValueKind == JsonValueKind.Number)
                                    m.DailySeconds[dp.Name] = dp.Value.GetInt64();
                        }
                        break;
                    case "course-progress-web":
                        if (root.ValueKind == JsonValueKind.Object)
                        {
                            var passed = 0;
                            foreach (var prop in root.EnumerateObject())
                            {
                                var val = prop.Value;
                                var c = val.TryGetProperty("Correct", out var cp) ? cp.GetInt32() : val.TryGetProperty("correct", out var cp2) ? cp2.GetInt32() : 0;
                                var t = val.TryGetProperty("Total", out var tp) ? tp.GetInt32() : val.TryGetProperty("total", out var tp2) ? tp2.GetInt32() : 0;
                                if (t > 0 && c * 100 >= t * 80) passed++;
                            }
                            m.N3 = passed;
                        }
                        break;
                }
            }
            catch { }
        }

        try
        {
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                db.EnsureAuthSqlServerSchema(con);
                using var cmd = con.CreateCommand();
                cmd.CommandText = "SELECT profile_id, document_key, payload_json FROM dbo.user_documents";
                using var r = cmd.ExecuteReader();
                while (r.Read()) Accumulate(r.GetString(0), r.GetString(1), r.GetString(2));
            }
            else
            {
                using var con = db.OpenUserDb();
                using var cmd = con.CreateCommand();
                cmd.CommandText = "SELECT profile_id, document_key, payload_json FROM user_documents";
                using var r = cmd.ExecuteReader();
                while (r.Read()) Accumulate(r.GetString(0), r.GetString(1), r.GetString(2));
            }
        }
        catch { }

        return map;
    }

    private sealed record RawUserRow(string Id, string Username, string DisplayName, string Role, bool IsDisabled, DateTimeOffset CreatedAtUtc, DateTimeOffset? LastLoginAtUtc);

    private sealed class ProfileDocMetrics
    {
        public int Kanji { get; set; }
        public int Kana { get; set; }
        public int Vocab { get; set; }
        public int Fsrs { get; set; }
        public int N3 { get; set; }
        public int Sentences { get; set; }
        public int DojoXp { get; set; }
        public long StudyTotalSeconds { get; set; }
        public long StudyTodaySeconds { get; set; }
        public string StudyTodayDate { get; set; } = "";
        public DateTimeOffset? LastActiveAtUtc { get; set; }
        public Dictionary<string, long> DailySeconds { get; } = new(StringComparer.Ordinal);
    }
}
