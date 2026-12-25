namespace Nihongo.Api.Contracts;

/// <summary>Health and active database backend status.</summary>
public sealed record HealthResponse(
    string Status,
    string Backend,
    string DatabaseName,
    int VocabularyCount,
    int KanjiCount,
    int GrammarCount,
    bool? DatabaseConnected = null,
    DateTimeOffset? LastDbPingUtc = null);

/// <summary>Single Kana character with remembered flag.</summary>
public sealed record KanaItemResponse(string Character, string Reading, string Script, bool Remembered);

/// <summary>Hiragana and Katakana grids plus summary counts.</summary>
public sealed record KanaGridResponse(
    IReadOnlyList<KanaItemResponse> Hiragana,
    IReadOnlyList<KanaItemResponse> Katakana,
    int RememberedCount,
    int TotalCount);

/// <summary>Single aligned ruby segment (Kanji run + optional furigana reading).</summary>
public sealed record RubySegmentDto(string Text, string? Ruby = null);

/// <summary>Example sentence pair with optional Vietnamese translation, aligned Furigana segments, and nuance/form label.</summary>
public sealed record ExampleResponse(
    string Japanese,
    string English,
    string Vietnamese = "",
    IReadOnlyList<RubySegmentDto>? Ruby = null,
    string Label = "");

/// <summary>Vocabulary list/detail item.</summary>
public sealed record VocabularyItemResponse(
    string Id,
    string Word,
    string Reading,
    string Romaji,
    string Level,
    string MeaningVi,
    IReadOnlyList<string> MeaningsEn,
    IReadOnlyList<ExampleResponse> Examples,
    string HanViet = "");

/// <summary>Paginated vocabulary search result.</summary>
public sealed record VocabularyPageResponse(
    IReadOnlyList<VocabularyItemResponse> Items,
    int TotalMatches,
    int Page,
    int PageSize,
    IReadOnlyDictionary<string, int> LevelCounts);

/// <summary>Kanji summary tile for list view.</summary>
public sealed record KanjiSummaryResponse(
    string Character,
    string Level,
    int Strokes,
    string HanViet,
    string MeaningVi,
    bool Remembered);

/// <summary>Paginated Kanji search result.</summary>
public sealed record KanjiPageResponse(
    IReadOnlyList<KanjiSummaryResponse> Items,
    int TotalMatches,
    int Page,
    int PageSize,
    IReadOnlyDictionary<string, int> LevelCounts,
    int RememberedCount);

/// <summary>SVG stroke path and owning component id.</summary>
public sealed record StrokePathResponse(int Order, string Path, string ComponentId);

/// <summary>Structural component breakdown item with exact KanjiVG stroke numbers.</summary>
public sealed record KanjiComponentResponse(
    string Id,
    string Element,
    string Name,
    string Meaning,
    string Position,
    IReadOnlyList<int> StrokeNumbers);

/// <summary>Compound word row for Kanji detail including a short real example sentence.</summary>
public sealed record KanjiCompoundResponse(
    string Id,
    string Word,
    string Reading,
    string HanViet,
    string MeaningVi,
    string Level,
    string ExampleJa = "",
    string ExampleEn = "",
    IReadOnlyList<RubySegmentDto>? ExampleRuby = null);

/// <summary>Full Kanji detail including stroke SVG paths, components, and compounds.</summary>
public sealed record KanjiDetailResponse(
    string Character,
    string Level,
    int Strokes,
    string Radical,
    int? RadicalNumber,
    string HanViet,
    string MeaningVi,
    IReadOnlyList<string> MeaningsEn,
    IReadOnlyList<string> Onyomi,
    IReadOnlyList<string> Kunyomi,
    bool Remembered,
    IReadOnlyList<StrokePathResponse> StrokePaths,
    IReadOnlyList<KanjiComponentResponse> Components,
    IReadOnlyList<KanjiCompoundResponse> Compounds);

/// <summary>Grammar item with Vietnamese overlay, complexity tier, and labeled examples.</summary>
public sealed record GrammarItemResponse(
    string Id,
    string Pattern,
    string Reading,
    string Romaji,
    string Level,
    string MeaningVi,
    string MeaningEn,
    string Formation,
    string Notes,
    IReadOnlyList<ExampleResponse> Examples,
    string ComplexityTier = "simple");

/// <summary>Paginated grammar result.</summary>
public sealed record GrammarPageResponse(
    IReadOnlyList<GrammarItemResponse> Items,
    int TotalMatches,
    int Page,
    int PageSize,
    IReadOnlyDictionary<string, int> LevelCounts);
