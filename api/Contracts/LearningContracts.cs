namespace Nihongo.Api.Contracts;

public sealed record SentencePartDto(string Text, string Reading, string Role, string Meaning, string Explanation = "");
public sealed record SentenceNoteDto(string Label, string Explanation);
public sealed record SentenceItemDto(string Japanese, string Reading, string Translation, string Grammar);
public sealed record SentenceQuizDto(string Prompt, IReadOnlyList<string> Options, int CorrectIndex, string Explanation);

public sealed record SentenceLessonDto(
    string Id, string Level, string Title, string Japanese, string Translation,
    string Context, string Predicate, string Core,
    IReadOnlyList<SentencePartDto> Parts,
    IReadOnlyList<SentenceNoteDto> Particles,
    IReadOnlyList<SentenceNoteDto> Clauses,
    IReadOnlyList<string> Checkpoints,
    string Topic = "",
    string SourceRef = "",
    IReadOnlyList<SentenceItemDto>? Sentences = null,
    SentenceQuizDto? Quiz = null);

public sealed record NotebookLessonDto(string Id, string Title, int Count);
public sealed record NotebookGrammarDto(
    string Id, string LessonId, string LessonTitle, string Pattern,
    string Meaning, string Formation, string Notes, IReadOnlyList<ExampleResponse> Examples,
    string ComplexityTier = "simple");
public sealed record NotebookGrammarPageDto(
    IReadOnlyList<NotebookLessonDto> Lessons,
    IReadOnlyList<NotebookGrammarDto> Entries);

public sealed record ClassroomSourceDto(string Id, string Title, int KanjiCount, int VocabCount);
public sealed record ClassroomSourceItemsDto(
    string Id, string Title,
    IReadOnlyList<KanjiSummaryResponse> Kanji,
    IReadOnlyList<VocabularyItemResponse> Vocabulary);

public sealed record KanjiDocPageDto(string Url, string Caption);
public sealed record KanjiDocSourceDto(string SourceId, string Title, IReadOnlyList<KanjiDocPageDto> Pages);
public sealed record KanjiDocumentsDto(string Character, IReadOnlyList<KanjiDocSourceDto> Sources);

public sealed record N3LessonSummaryDto(
    string Id, int Order, string Title, string Goal,
    int VocabCount, int KanjiCount, int GrammarCount, int QuestionCount,
    int? BestCorrect, int? BestTotal, bool IsCompleted);

public sealed record N3CourseOverviewDto(
    string Title, string Description, int CompletedCount, int TotalCount,
    IReadOnlyList<N3LessonSummaryDto> Lessons);

public sealed record N3QuestionDto(string Prompt, IReadOnlyList<string> Options, int CorrectIndex, string Explanation, string Kind = "reading");
public sealed record N3DialogueLineDto(string Speaker, string Japanese, string Vietnamese);

public sealed record N3LessonDetailDto(
    string Id, int Order, string Title, string Goal,
    IReadOnlyList<VocabularyItemResponse> Vocabulary,
    IReadOnlyList<KanjiSummaryResponse> Kanji,
    IReadOnlyList<GrammarItemResponse> Grammar,
    string ReadingTitle, string ReadingJapanese, string ReadingVietnamese,
    IReadOnlyList<N3DialogueLineDto> Dialogue,
    IReadOnlyList<N3QuestionDto> Questions,
    int? BestCorrect, int? BestTotal);

public sealed record CompleteLessonRequest(int Correct, int Total);

public sealed record ReviewCardDto(
    string Id, string Kind, string Word, string Reading, string MeaningVi, string Level,
    double Stability, double Difficulty, int Reps, int Lapses, DateTimeOffset DueAt);

public sealed record ReviewDeckResponse(
    int TotalCards, int DueCount, int ReviewedToday, ReviewCardDto? NextCard,
    IReadOnlyList<ReviewCardDto> Upcoming);

public sealed record AddReviewBatchRequest(string Kind, string Level, int Count);
public sealed record RateReviewRequest(string CardId, int Grade);

/// <summary>Single study item to enqueue directly into the learner's FSRS review deck.</summary>
public sealed record AddReviewCardItemDto(
    string Kind,
    string ItemId,
    string Word,
    string Reading,
    string MeaningVi,
    string Level);

/// <summary>Request payload to push specific wrong/weak items into the FSRS deck.</summary>
public sealed record AddReviewItemsRequest(IReadOnlyList<AddReviewCardItemDto> Items);

/// <summary>Response after pushing specific items into the FSRS deck.</summary>
public sealed record AddReviewItemsResponse(int AddedCount, int AlreadyExistedCount, ReviewDeckResponse Deck);

public sealed record MinnaVocabLessonSummaryDto(string Id, int Number, string Level, string Title, int Count, string? QuizletSetId = null);
public sealed record MinnaVocabLessonDetailDto(string Id, int Number, string Level, string Title, IReadOnlyList<VocabularyItemResponse> Items, string? QuizletSetId = null);
