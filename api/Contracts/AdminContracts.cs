namespace Nihongo.Api.Contracts;

public sealed record AdminContentStatsDto(
    int VocabTotal,
    int KanjiTotal,
    int GrammarTotal,
    int GrammarEnriched,
    int MinnaLessons,
    int MinnaItems,
    int N3Lessons,
    int SentenceLessons,
    int ClassroomSources,
    IReadOnlyDictionary<string, int> VocabByLevel,
    IReadOnlyDictionary<string, int> KanjiByLevel,
    IReadOnlyDictionary<string, int> GrammarByLevel);

public sealed record AdminGlobalWeakItemDto(
    string ItemKey,
    string Topic,
    string Level,
    string Prompt,
    string Hint,
    string Answer,
    int LearnersCount,
    int TotalWrong,
    int TotalCorrect,
    int AccuracyPercent);

public sealed record AdminAuditLogDto(
    long Id,
    string AdminUsername,
    string Action,
    string Target,
    string Detail,
    DateTimeOffset CreatedAtUtc);

public sealed record AdminStudentExamResultDto(
    string Id,
    string UserId,
    string Username,
    string DisplayName,
    string ExamType,
    string Level,
    string Mode,
    int Score,
    int MaxScore,
    bool Passed,
    int CorrectCount,
    int TotalQuestions,
    int AccuracyPercent,
    int DurationSeconds,
    IReadOnlyList<JlptSectionResultDto> Sections,
    DateTimeOffset CompletedAtUtc,
    string FocusSection = "",
    bool StrictMode = false,
    int FocusViolations = 0,
    int FocusAwaySeconds = 0);

public sealed record AdminOverviewResponse(
    int TotalUsers,
    int AdminCount,
    int DisabledUsers,
    int NewUsersLast7Days,
    int ActiveSessions,
    long TotalStudySeconds,
    long TotalStudySecondsToday,
    int TotalKanjiRemembered,
    int TotalKanaRemembered,
    int TotalVocabRemembered,
    int TotalFsrsCards,
    int TotalN3Completed,
    int TotalSentencesDone,
    long TotalDojoXp,
    int TotalQuizAttempts,
    int AvgQuizAccuracyPercent,
    int TotalJlptExams,
    int TotalJlptPassed,
    int JlptPassRatePercent,
    int TotalWeaknessItems,
    string BackendName,
    string DatabaseName,
    long UptimeSeconds,
    double MemoryMb,
    string DataRoot,
    DateTimeOffset StartedAtUtc,
    AdminContentStatsDto Content,
    IReadOnlyList<AdminGlobalWeakItemDto> TopGlobalWeaknesses,
    IReadOnlyList<AdminGlobalWeakItemDto> TopForgottenVocab,
    IReadOnlyList<AdminStudentExamResultDto> RecentExamResults,
    IReadOnlyList<AdminAuditLogDto> RecentAuditLogs,
    IReadOnlyList<AdminStudyDayDto>? SystemStudyDaily = null,
    int GuestDevicesCount = 0);

public sealed record AdminUserSummaryDto(
    string Id,
    string Username,
    string DisplayName,
    string Role,
    bool IsDisabled,
    DateTimeOffset CreatedAtUtc,
    DateTimeOffset? LastLoginAtUtc,
    DateTimeOffset? LastActiveAtUtc,
    int ActiveSessions,
    long StudySecondsTotal,
    long StudySecondsToday,
    int KanjiRemembered,
    int KanaRemembered,
    int VocabRemembered,
    int FsrsCards,
    int N3Completed,
    int SentencesDone,
    int DojoXp,
    int WeakItemsCount,
    string TopWeakTopic,
    int QuizAttempts,
    int JlptExamsCount,
    int JlptPassedCount,
    int? BestJlptScore);

public sealed record AdminUsersResponse(
    IReadOnlyList<AdminUserSummaryDto> Users,
    AdminUserSummaryDto GuestSummary);

public sealed record AdminStudyDayDto(string Date, long Seconds);

public sealed record AdminUserWeakItemDto(
    string ItemKey,
    string Topic,
    string Level,
    string Prompt,
    string Hint,
    string Answer,
    int WrongCount,
    int CorrectCount,
    int ConsecutiveWrongs,
    int AccuracyPercent,
    DateTimeOffset? LastWrongAtUtc);

public sealed record AdminUserQuizAttemptDto(
    string Id,
    string Level,
    int Correct,
    int Total,
    int AccuracyPercent,
    DateTimeOffset CompletedAtUtc);

public sealed record AdminUserDetailResponse(
    AdminUserSummaryDto User,
    int StudySessionsCount,
    IReadOnlyList<AdminStudyDayDto> StudyDaily,
    IReadOnlyDictionary<string, long> StudyByPage,
    IReadOnlyDictionary<string, int> KanjiByLevel,
    IReadOnlyList<string> RecentRememberedKanji,
    int FsrsDueCount,
    int FsrsTotalLapses,
    IReadOnlyDictionary<string, int> WeakByTopic,
    IReadOnlyList<AdminUserWeakItemDto> TopWeaknesses,
    IReadOnlyList<AdminUserWeakItemDto> FsrsForgottenCards,
    IReadOnlyList<JlptExamAttemptDto> JlptExams,
    IReadOnlyList<AdminUserQuizAttemptDto> QuizAttempts);

public sealed record AdminCreateUserRequest(string Username, string Password, string? DisplayName = null, string Role = "user");
public sealed record AdminUpdateRoleRequest(string Role);
public sealed record AdminToggleStatusRequest(bool IsDisabled);
public sealed record AdminResetPasswordRequest(string NewPassword);
