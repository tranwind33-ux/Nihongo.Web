namespace Nihongo.Api.Contracts;

/// <summary>Game card pair with accepted typing answers and smart distractors.</summary>
public sealed record GamePairResponse(
    string Id,
    string Prompt,
    string Hint,
    string Answer,
    string AnswerSub,
    IReadOnlyList<string> AcceptedInputs,
    string PrimaryInput);

/// <summary>Game pool payload with adaptive weakness count.</summary>
public sealed record GamePoolResponse(
    string Topic,
    string Level,
    int WeakCount,
    IReadOnlyList<GamePairResponse> Pairs);

/// <summary>Request to record a single right/wrong attempt.</summary>
public sealed record RecordWeaknessRequest(
    string Topic,
    string ItemId,
    string Prompt,
    string Hint,
    string Answer,
    string Level,
    bool IsCorrect);

/// <summary>Request to record a completed 10-question quiz attempt.</summary>
public sealed record RecordQuizAttemptRequest(string Level, int Correct, int Total);

/// <summary>Single weak item summary for Progress analytics.</summary>
public sealed record WeakItemResponse(
    string Key,
    string Topic,
    string ItemId,
    string Prompt,
    string Hint,
    string Answer,
    string Level,
    int CorrectCount,
    int WrongCount,
    int AccuracyPercent,
    string Severity,
    string TopicLabel);

/// <summary>Unified progress & weakness analytics response.</summary>
public sealed record ProgressResponse(
    int KanaRemembered,
    int KanaTotal,
    int KanjiRemembered,
    int KanjiTotal,
    IReadOnlyDictionary<string, int> KanjiRememberedByLevel,
    IReadOnlyDictionary<string, int> KanjiTotalByLevel,
    int QuizCount,
    int QuizAccuracyPercent,
    int WeakTrackedCount,
    int WeakCount,
    int WeakAccuracyPercent,
    string? WeakestTopic,
    string? WeakestLevel,
    string Recommendation,
    IReadOnlyList<WeakItemResponse> TopWeakItems);

/// <summary>Single question for the 10-question JLPT quiz mode.</summary>
public sealed record Quiz10QuestionDto(
    string Id, string Word, string Reading, string Romaji, string Level,
    IReadOnlyList<string> Options, int CorrectIndex, string MeaningVi, string ExampleJa, string ExampleEn);
