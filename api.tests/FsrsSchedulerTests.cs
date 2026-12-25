using Nihongo.Api.Contracts;
using Nihongo.Api.Services;

namespace Nihongo.Api.Tests;

[TestClass]
public sealed class FsrsSchedulerTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 23, 10, 0, 0, TimeSpan.Zero);

    private static ReviewCardDto NewCard(double stability = 1.0, double difficulty = 5.0, int reps = 0, int lapses = 0) =>
        new("vocab:1", "vocabulary", "水", "みず", "Nước", "N5", stability, difficulty, reps, lapses, Now);

    [TestMethod]
    public void Grade1_Again_DropsStability_IncrementsLapses_SchedulesIn10Minutes()
    {
        var updated = FsrsScheduler.Schedule(NewCard(stability: 4.0, difficulty: 5.0, reps: 2, lapses: 0), 1, Now);

        Assert.AreEqual(1.8, updated.Stability);
        Assert.AreEqual(5.8, updated.Difficulty, 0.001);
        Assert.AreEqual(3, updated.Reps);
        Assert.AreEqual(1, updated.Lapses);
        Assert.AreEqual(Now.AddMinutes(10), updated.DueAt);
    }

    [TestMethod]
    public void Grade2_Hard_SchedulesIn12Hours()
    {
        var updated = FsrsScheduler.Schedule(NewCard(stability: 2.0, difficulty: 5.0, reps: 1), 2, Now);

        Assert.AreEqual(2.4, updated.Stability);
        Assert.AreEqual(5.3, updated.Difficulty, 0.001);
        Assert.AreEqual(Now.AddHours(12), updated.DueAt);
    }

    [TestMethod]
    public void Grade3_Good_FirstRep2Days_SubsequentCapsAt180Days()
    {
        var first = FsrsScheduler.Schedule(NewCard(reps: 0), 3, Now);
        Assert.AreEqual(2.0, first.Stability);
        Assert.AreEqual(Now.AddDays(2), first.DueAt);

        var high = FsrsScheduler.Schedule(NewCard(stability: 120.0, reps: 5), 3, Now);
        Assert.AreEqual(180.0, high.Stability);
        Assert.AreEqual(Now.AddDays(180), high.DueAt);
    }

    [TestMethod]
    public void Grade4_Easy_FirstRep4Days_LowersDifficulty_CapsAt365Days()
    {
        var first = FsrsScheduler.Schedule(NewCard(difficulty: 1.2, reps: 0), 4, Now);
        Assert.AreEqual(4.0, first.Stability);
        Assert.AreEqual(1.0, first.Difficulty, 0.001);
        Assert.AreEqual(Now.AddDays(4), first.DueAt);

        var max = FsrsScheduler.Schedule(NewCard(stability: 200.0, reps: 6), 4, Now);
        Assert.AreEqual(365.0, max.Stability);
    }
}
