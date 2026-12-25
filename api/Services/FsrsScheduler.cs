using Nihongo.Api.Contracts;

namespace Nihongo.Api.Services;

/// <summary>Pure FSRS spaced-repetition scheduler (grades 1=Again, 2=Hard, 3=Good, 4=Easy).</summary>
public static class FsrsScheduler
{
    public static ReviewCardDto Schedule(ReviewCardDto card, int rawGrade, DateTimeOffset now)
    {
        var grade = Math.Clamp(rawGrade, 1, 4);
        double nextStability;
        int nextLapses = card.Lapses;
        TimeSpan interval;

        if (grade == 1)
        {
            nextStability = Math.Max(0.5, card.Stability * 0.45);
            nextLapses++;
            interval = TimeSpan.FromMinutes(10);
        }
        else if (grade == 2)
        {
            nextStability = Math.Max(1.0, card.Stability * 1.2);
            interval = TimeSpan.FromHours(12);
        }
        else if (grade == 3)
        {
            nextStability = card.Reps == 0 ? 2.0 : Math.Min(180, card.Stability * 2.2);
            interval = TimeSpan.FromDays(Math.Max(1, Math.Round(nextStability)));
        }
        else
        {
            nextStability = card.Reps == 0 ? 4.0 : Math.Min(365, card.Stability * 3.1);
            interval = TimeSpan.FromDays(Math.Max(2, Math.Round(nextStability)));
        }

        return card with
        {
            Stability = Math.Round(nextStability, 2),
            Difficulty = Math.Clamp(card.Difficulty + (grade == 1 ? 0.8 : grade == 2 ? 0.3 : grade == 4 ? -0.5 : -0.1), 1.0, 10.0),
            Reps = card.Reps + 1,
            Lapses = nextLapses,
            DueAt = now.Add(interval),
        };
    }
}
