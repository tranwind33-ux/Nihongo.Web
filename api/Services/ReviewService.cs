using System.Text.Json;
using Nihongo.Api.Contracts;
using Nihongo.Api.Infrastructure;

namespace Nihongo.Api.Services;

/// <summary>Manages the learner's FSRS flashcard review deck.</summary>
public sealed class ReviewService(NihongoDatabase db, CatalogService catalog, GameProgressService progress)
{
    public ReviewDeckResponse GetReviewDeck()
    {
        var deck = LoadReviewDeck();
        var now = DateTimeOffset.UtcNow;
        var due = deck.Cards.Where(c => c.DueAt <= now).OrderBy(c => c.DueAt).ToList();
        var upcoming = deck.Cards.OrderBy(c => c.DueAt).Take(12).ToArray();
        return new(deck.Cards.Count, due.Count, deck.ReviewedTodayCount(now), due.FirstOrDefault(), upcoming);
    }

    public ReviewDeckResponse AddReviewBatch(AddReviewBatchRequest req)
    {
        var deck = LoadReviewDeck();
        var existingIds = deck.Cards.Select(c => c.Id).ToHashSet(StringComparer.Ordinal);
        var count = Math.Clamp(req.Count, 1, 20);
        var level = string.IsNullOrWhiteSpace(req.Level) ? "N5" : req.Level.ToUpperInvariant();
        var now = DateTimeOffset.UtcNow;

        if (string.Equals(req.Kind, "kanji", StringComparison.OrdinalIgnoreCase))
        {
            var page = catalog.SearchKanji("", level, 1, 60);
            foreach (var k in page.Items)
            {
                var id = $"kanji:{k.Character}";
                if (!existingIds.Add(id)) continue;
                deck.Cards.Add(new(id, "kanji", k.Character, k.HanViet, k.MeaningVi, k.Level, 1.0, 5.0, 0, 0, now));
                if (--count <= 0) break;
            }
        }
        else
        {
            var page = catalog.SearchVocabulary("", level, 1, 60);
            foreach (var v in page.Items)
            {
                var id = $"vocab:{v.Id}";
                if (!existingIds.Add(id)) continue;
                var vi = v.MeaningVi.Length > 0 ? v.MeaningVi : string.Join("; ", v.MeaningsEn.Take(2));
                deck.Cards.Add(new(id, "vocabulary", v.Word, v.Reading, vi, v.Level, 1.0, 5.0, 0, 0, now));
                if (--count <= 0) break;
            }
        }

        SaveReviewDeck(deck);
        return GetReviewDeck();
    }

    public AddReviewItemsResponse AddReviewItems(AddReviewItemsRequest req)
    {
        var deck = LoadReviewDeck();
        var existingIds = deck.Cards.Select(c => c.Id).ToHashSet(StringComparer.Ordinal);
        var now = DateTimeOffset.UtcNow;
        var added = 0;
        var existed = 0;

        if (req.Items is not null)
        {
            foreach (var item in req.Items.Take(50))
            {
                if (string.IsNullOrWhiteSpace(item.Word) || string.IsNullOrWhiteSpace(item.MeaningVi))
                    continue;
                var kind = (item.Kind ?? "vocabulary").Trim().ToLowerInvariant();
                if (kind is not ("vocabulary" or "kanji" or "grammar"))
                    kind = "vocabulary";
                var prefix = kind == "kanji" ? "kanji" : kind == "grammar" ? "grammar" : "vocab";
                var keyPart = !string.IsNullOrWhiteSpace(item.ItemId) ? item.ItemId.Trim() : item.Word.Trim();
                var id = $"{prefix}:{keyPart}";
                if (!existingIds.Add(id))
                {
                    existed++;
                    continue;
                }
                var level = NihongoDatabase.NormalizeLevel(item.Level) ?? "N5";
                deck.Cards.Add(new(id, kind, item.Word.Trim(), (item.Reading ?? "").Trim(), item.MeaningVi.Trim(), level, 1.0, 5.0, 0, 0, now));
                added++;
            }
        }

        if (added > 0)
            SaveReviewDeck(deck);

        return new(added, existed, GetReviewDeck());
    }

    public ReviewDeckResponse RateReviewCard(RateReviewRequest req)
    {
        var deck = LoadReviewDeck();
        var idx = deck.Cards.FindIndex(c => c.Id == req.CardId);
        if (idx < 0) return GetReviewDeck();

        var card = deck.Cards[idx];
        var now = DateTimeOffset.UtcNow;
        var grade = Math.Clamp(req.Grade, 1, 4);

        deck.Cards[idx] = FsrsScheduler.Schedule(card, grade, now);
        deck.ReviewTimestamps.Add(now);
        if (deck.ReviewTimestamps.Count > 500)
            deck.ReviewTimestamps.RemoveRange(0, deck.ReviewTimestamps.Count - 500);
        SaveReviewDeck(deck);

        var rawId = card.Id.Contains(':') ? card.Id[(card.Id.IndexOf(':') + 1)..] : card.Id;
        progress.RecordWeakness(new(
            card.Kind == "kanji" ? "kanji" : "vocabulary",
            rawId, card.Word, card.Reading, card.MeaningVi, card.Level, grade >= 3));
        return GetReviewDeck();
    }

    private ReviewDeckDoc LoadReviewDeck()
    {
        var json = db.ReadUserDocumentJson("fsrs-web-deck");
        if (string.IsNullOrWhiteSpace(json)) return new();
        try { return JsonSerializer.Deserialize<ReviewDeckDoc>(json, NihongoDatabase.JsonOpts) ?? new(); }
        catch { return new(); }
    }

    private void SaveReviewDeck(ReviewDeckDoc deck) =>
        db.SaveUserDocumentJson("fsrs-web-deck", JsonSerializer.Serialize(deck));

    private sealed class ReviewDeckDoc
    {
        public List<ReviewCardDto> Cards { get; set; } = [];
        public List<DateTimeOffset> ReviewTimestamps { get; set; } = [];

        public int ReviewedTodayCount(DateTimeOffset now)
        {
            var today = now.ToOffset(TimeSpan.FromHours(7)).Date;
            return ReviewTimestamps.Count(t => t.ToOffset(TimeSpan.FromHours(7)).Date == today);
        }
    }
}
