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

    private static readonly string[] BackupDocumentKeys =
    [
        "kana-progress",
        "kanji-progress",
        "course-progress-web",
        "fsrs-web-deck",
        "dojo-progress",
        "sentences-done",
        "vocab-remembered",
        "app-settings",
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
}
