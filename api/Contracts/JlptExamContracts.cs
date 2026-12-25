namespace Nihongo.Api.Contracts;

/// <summary>Heartbeat payload for tracking active study duration per page.</summary>
public sealed record StudyHeartbeatRequest(int Seconds, string? Page = null);

/// <summary>Blueprint metadata for a single JLPT exam section.</summary>
public sealed record JlptSectionBlueprintDto(
    string Key,
    string TitleJa,
    string TitleVi,
    int MaxScore,
    int MinPassScore,
    int QuestionCount);

/// <summary>Overview of a JLPT level (N5-N1) including learner attempt metrics.</summary>
public sealed record JlptLevelOverviewDto(
    string Level,
    string Title,
    string Description,
    int PassScore,
    int MaxScore,
    int StandardDurationMinutes,
    int QuickDurationMinutes,
    IReadOnlyList<JlptSectionBlueprintDto> Sections,
    int AttemptsCount,
    int? BestScore,
    bool HasPassed,
    int WeaknessCount = 0);

/// <summary>Exam question payload delivered to the client during an active exam (answer key withheld).</summary>
public sealed record JlptExamQuestionDto(
    string Id,
    string SectionKey,
    string MondaiCode,
    string MondaiTitle,
    string Prompt,
    string? SubPrompt,
    string? PassageJa,
    string? AudioTextJa,
    IReadOnlyList<string> Options);

/// <summary>Generated JLPT exam paper for an active server-tracked session.</summary>
public sealed record JlptExamPaperDto(
    string ExamId,
    string Level,
    string Mode,
    string FocusSection,
    bool StrictMode,
    int? MaxAudioPlays,
    string Title,
    int DurationMinutes,
    int MaxScore,
    int PassScore,
    IReadOnlyList<JlptSectionBlueprintDto> Sections,
    IReadOnlyList<JlptExamQuestionDto> Questions);

/// <summary>Per-section score result after server-side grading.</summary>
public sealed record JlptSectionResultDto(
    string Key,
    string TitleVi,
    int Score,
    int MaxScore,
    int MinPassScore,
    bool PassedSection,
    int Correct,
    int Total,
    int TimeSpentSeconds = 0);

/// <summary>Per-Mondai accuracy and speed analytics computed server-side.</summary>
public sealed record JlptMondaiStatDto(
    string MondaiCode,
    string MondaiTitle,
    string SectionKey,
    int Correct,
    int Total,
    int AccuracyPercent,
    int TotalSeconds,
    int AvgSeconds);

/// <summary>Single question answer choice and elapsed time submitted by the learner.</summary>
public sealed record JlptExamAnswerSubmissionDto(
    string QuestionId,
    int? SelectedIndex,
    int TimeSpentSeconds = 0);

/// <summary>Payload submitted when finishing a server-tracked JLPT exam.</summary>
public sealed record JlptExamSubmitRequest(
    string ExamId,
    int DurationSeconds,
    IReadOnlyList<JlptExamAnswerSubmissionDto> Answers,
    bool StrictMode = false,
    int FocusViolations = 0,
    int FocusAwaySeconds = 0);

/// <summary>Post-exam detailed review record for a single question including answer key and explanation.</summary>
public sealed record JlptExamReviewItemDto(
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
    int? SelectedIndex,
    bool IsCorrect,
    int TimeSpentSeconds,
    string ExplanationVi,
    string WeakTopic,
    string WeakItemId,
    string WeakPrompt,
    string WeakHint,
    string WeakAnswer);

/// <summary>Persisted JLPT exam attempt summary.</summary>
public sealed record JlptExamAttemptDto(
    string Id,
    string Level,
    string Mode,
    int TotalScore,
    int MaxScore,
    int PassScore,
    bool Passed,
    int CorrectCount,
    int TotalQuestions,
    int DurationSeconds,
    IReadOnlyList<JlptSectionResultDto> Sections,
    DateTimeOffset CompletedAtUtc,
    string FocusSection = "",
    bool StrictMode = false,
    int FocusViolations = 0,
    int FocusAwaySeconds = 0,
    bool HasReviewDetail = false);

/// <summary>Complete graded JLPT attempt with Mondai analytics and full question review.</summary>
public sealed record JlptExamAttemptDetailDto(
    JlptExamAttemptDto Attempt,
    IReadOnlyList<JlptMondaiStatDto> MondaiStats,
    IReadOnlyList<JlptExamReviewItemDto> Questions);

/// <summary>JLPT exam catalog listing N5-N1 blueprints and recent learner attempts.</summary>
public sealed record JlptExamCatalogResponse(
    IReadOnlyList<JlptLevelOverviewDto> Levels,
    IReadOnlyList<JlptExamAttemptDto> RecentAttempts);
