namespace Nihongo.DailyWidget.Models;

public sealed record DailyCompoundItem(
    string Word,
    string Reading,
    string HanViet,
    string MeaningVi);

public sealed record DailyKanjiItem(
    string Character,
    string Level,
    int Strokes,
    string Radical,
    string HanViet,
    string MeaningVi,
    string Onyomi,
    string Kunyomi,
    bool Remembered,
    IReadOnlyList<DailyCompoundItem> Compounds);

public sealed record DailyVocabItem(
    string Id,
    string Word,
    string Reading,
    string Romaji,
    string Level,
    string HanViet,
    string MeaningVi,
    string MeaningEn,
    string ExampleJa,
    string ExampleVi,
    bool Remembered);

public sealed record DailyDeck(
    string DateKey,
    string Level,
    int BatchOffset,
    bool ConnectedSqlServer,
    int StreakDays,
    List<DailyKanjiItem> Kanji,
    List<DailyVocabItem> Vocabulary);

public sealed record DailyQuizQuestion(
    string Kind,
    string PromptMain,
    string PromptSub,
    string SpeakText,
    string CorrectAnswer,
    IReadOnlyList<string> Options);

public sealed class DailyWidgetPrefs
{
    public string Level { get; set; } = "N5";
    public bool Topmost { get; set; } = true;
    public bool CompactMode { get; set; }
    public bool HideMeaningMode { get; set; }
    public double? WindowLeft { get; set; }
    public double? WindowTop { get; set; }
    public string LastDateKey { get; set; } = "";
    public int BatchOffset { get; set; }
    public int StreakDays { get; set; }
    public string LastCompletedDate { get; set; } = "";
}
