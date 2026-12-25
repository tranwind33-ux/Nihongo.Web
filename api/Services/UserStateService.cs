using System.Text.Json;
using Nihongo.Api.Infrastructure;

namespace Nihongo.Api.Services;

/// <summary>
/// Persists web learner state (Dojo XP/tiers/milestones, completed sentence lessons, app settings)
/// directly in SQL Server dbo.user_documents, and supports one-click JSON progress backup &amp; restore.
/// </summary>
public sealed class UserStateService(NihongoDatabase db)
{
    public static readonly IReadOnlySet<string> AllowedStateKeys = new HashSet<string>(StringComparer.Ordinal)
    {
        "dojo-progress",
        "sentences-done",
        "vocab-remembered",
        "app-settings",
    };

    public static readonly string[] BackupDocumentKeys =
    [
        "kana-progress",
        "kanji-progress",
        "course-progress-web",
        "fsrs-web-deck",
        "dojo-progress",
        "sentences-done",
        "vocab-remembered",
        "app-settings",
        "study-time",
    ];

    public Dictionary<string, JsonElement?> GetAllState()
    {
        var result = new Dictionary<string, JsonElement?>(StringComparer.Ordinal);
        foreach (var key in AllowedStateKeys)
        {
            var raw = db.ReadUserDocumentJson(key);
            result[key] = TryParseElement(raw);
        }
        return result;
    }

    public bool SaveState(string key, JsonElement payload)
    {
        if (!AllowedStateKeys.Contains(key)) return false;
        db.SaveUserDocumentJson(key, payload.GetRawText());
        return true;
    }

    public StudyTimeSummaryDto RecordStudyHeartbeat(int seconds, string? page)
    {
        var delta = Math.Clamp(seconds, 1, 300);
        var cleanPage = string.IsNullOrWhiteSpace(page) ? "general" : page.Trim().ToLowerInvariant();
        if (cleanPage.Length > 32) cleanPage = cleanPage[..32];

        var now = DateTimeOffset.UtcNow;
        var todayKey = now.ToOffset(TimeSpan.FromHours(7)).ToString("yyyy-MM-dd");

        StudyTimeDoc doc;
        var raw = db.ReadUserDocumentJson("study-time");
        if (!string.IsNullOrWhiteSpace(raw))
        {
            try { doc = JsonSerializer.Deserialize<StudyTimeDoc>(raw, NihongoDatabase.JsonOpts) ?? new(); }
            catch { doc = new(); }
        }
        else doc = new();

        var isNewSession = doc.LastActiveAtUtc is null || (now - doc.LastActiveAtUtc.Value).TotalMinutes >= 15;
        doc.TotalSeconds += delta;
        if (doc.TodayDate != todayKey)
        {
            doc.TodayDate = todayKey;
            doc.TodaySeconds = delta;
        }
        else
        {
            doc.TodaySeconds += delta;
        }
        if (isNewSession) doc.SessionsCount++;
        doc.DailySeconds[todayKey] = doc.DailySeconds.GetValueOrDefault(todayKey, 0) + delta;
        if (doc.DailySeconds.Count > 35)
        {
            var oldest = doc.DailySeconds.Keys.OrderBy(k => k, StringComparer.Ordinal).Take(doc.DailySeconds.Count - 30).ToList();
            foreach (var k in oldest) doc.DailySeconds.Remove(k);
        }
        doc.ByPage[cleanPage] = doc.ByPage.GetValueOrDefault(cleanPage, 0) + delta;
        doc.LastActiveAtUtc = now;

        db.SaveUserDocumentJson("study-time", JsonSerializer.Serialize(doc));
        return new StudyTimeSummaryDto(doc.TotalSeconds, doc.TodaySeconds, doc.SessionsCount, doc.LastActiveAtUtc);
    }

    public object ExportBackup()
    {
        var documents = new Dictionary<string, JsonElement>(StringComparer.Ordinal);
        foreach (var key in BackupDocumentKeys)
        {
            var raw = db.ReadUserDocumentJson(key);
            if (TryParseElement(raw) is { } el)
                documents[key] = el;
        }
        return new
        {
            version = 1,
            exportedAtUtc = DateTimeOffset.UtcNow,
            profileId = db.ProfileId,
            documents,
        };
    }

    public int ImportBackup(JsonElement root)
    {
        if (!root.TryGetProperty("documents", out var docs) || docs.ValueKind != JsonValueKind.Object)
            return 0;

        var allowedBackup = BackupDocumentKeys.ToHashSet(StringComparer.Ordinal);
        var restored = 0;
        foreach (var prop in docs.EnumerateObject())
        {
            if (!allowedBackup.Contains(prop.Name)) continue;
            db.SaveUserDocumentJson(prop.Name, prop.Value.GetRawText());
            restored++;
        }
        return restored;
    }

    private static JsonElement? TryParseElement(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        try
        {
            using var doc = JsonDocument.Parse(raw);
            return doc.RootElement.Clone();
        }
        catch { return null; }
    }

    public sealed record StudyTimeSummaryDto(long TotalSeconds, long TodaySeconds, int SessionsCount, DateTimeOffset? LastActiveAtUtc);

    public sealed class StudyTimeDoc
    {
        public long TotalSeconds { get; set; }
        public string TodayDate { get; set; } = "";
        public long TodaySeconds { get; set; }
        public int SessionsCount { get; set; }
        public Dictionary<string, long> DailySeconds { get; set; } = new(StringComparer.Ordinal);
        public Dictionary<string, long> ByPage { get; set; } = new(StringComparer.Ordinal);
        public DateTimeOffset? LastActiveAtUtc { get; set; }
    }
}
