using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Nihongo.Api.Contracts;
using Nihongo.Api.Infrastructure;
using Nihongo.Api.Services;

namespace Nihongo.Api.Tests;

[TestClass]
public sealed class JlptExamTests
{
    private static (string Dir, NihongoDatabase Db, JlptExamService ExamSvc, ReviewService ReviewSvc, GameProgressService GameSvc) CreateIsolatedServices()
    {
        var dir = Path.Combine(Path.GetTempPath(), "nihongo-jlpt-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        Environment.SetEnvironmentVariable("NIHONGO_USERDATA_DIR", dir);
        Environment.SetEnvironmentVariable("NIHONGO_SQLSERVER_CONNECTION", "off");

        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Database:Provider"] = "Sqlite",
                ["Database:ProfileId"] = "jlpt-test-user",
            })
            .Build();

        var db = new NihongoDatabase(config);
        var catalog = new CatalogService(db);
        var reference = new ReferenceContentService(db);
        var game = new GameProgressService(db, catalog);
        var userState = new UserStateService(db);
        var review = new ReviewService(db, catalog, game);
        var exam = new JlptExamService(db, reference, game, userState);
        return (dir, db, exam, review, game);
    }

    private static void CleanupDir(string dir)
    {
        try
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            if (Directory.Exists(dir)) Directory.Delete(dir, true);
        }
        catch { }
    }

    [TestMethod]
    public void ServerSideGrading_StrictMode_ReviewPersistence_AndReplayProtection_WorkEndToEnd()
    {
        var (dir, _, examSvc, reviewSvc, _) = CreateIsolatedServices();
        try
        {
            // 1. Generate strict quick exam: client DTO exposes NO answer key
            var paper = examSvc.GenerateExam("N5", "quick", sectionRaw: null, strictMode: true);
            Assert.IsFalse(string.IsNullOrWhiteSpace(paper.ExamId));
            Assert.AreEqual("N5", paper.Level);
            Assert.AreEqual("quick", paper.Mode);
            Assert.IsTrue(paper.StrictMode);
            Assert.AreEqual(2, paper.MaxAudioPlays);
            Assert.IsTrue(paper.Questions.Count >= 8, $"Expected >= 8 questions, got {paper.Questions.Count}.");

            // 2. Cross-profile submission must be rejected with 403
            using (NihongoDatabase.UseProfileScope("user:intruder"))
            {
                var (blocked, _, code) = examSvc.SubmitExam(new JlptExamSubmitRequest(
                    paper.ExamId, 90, [], StrictMode: true));
                Assert.IsNull(blocked);
                Assert.AreEqual(StatusCodes.Status403Forbidden, code);
            }

            // 3. Submit real answers with per-question elapsed time and focus metrics
            var answers = paper.Questions
                .Select((q, i) => new JlptExamAnswerSubmissionDto(q.Id, i % q.Options.Count, TimeSpentSeconds: 12 + (i % 5)))
                .ToArray();

            var (detail, err, status) = examSvc.SubmitExam(new JlptExamSubmitRequest(
                ExamId: paper.ExamId,
                DurationSeconds: 240,
                Answers: answers,
                StrictMode: true,
                FocusViolations: 2,
                FocusAwaySeconds: 15));

            Assert.IsNull(err);
            Assert.AreEqual(StatusCodes.Status200OK, status);
            Assert.IsNotNull(detail);
            Assert.IsTrue(detail.Attempt.StrictMode);
            Assert.AreEqual(2, detail.Attempt.FocusViolations);
            Assert.AreEqual(15, detail.Attempt.FocusAwaySeconds);
            Assert.IsTrue(detail.Attempt.HasReviewDetail);
            Assert.AreEqual(paper.Questions.Count, detail.Questions.Count);
            Assert.IsTrue(detail.MondaiStats.Count > 0);
            Assert.IsTrue(detail.MondaiStats.All(m => m.TotalSeconds > 0 && m.AvgSeconds > 0));

            // 4. Re-submitting the consumed examId must be rejected (one-time session)
            var (replay, _, replayCode) = examSvc.SubmitExam(new JlptExamSubmitRequest(paper.ExamId, 240, answers));
            Assert.IsNull(replay);
            Assert.AreEqual(StatusCodes.Status404NotFound, replayCode);

            // 5. Reopen historical attempt detail from SQLite
            var reopened = examSvc.GetAttemptDetail(detail.Attempt.Id);
            Assert.IsNotNull(reopened);
            Assert.AreEqual(detail.Attempt.TotalScore, reopened.Attempt.TotalScore);
            Assert.AreEqual(detail.Questions.Count, reopened.Questions.Count);
            Assert.AreEqual(detail.MondaiStats.Count, reopened.MondaiStats.Count);

            // Cross-profile detail lookup must return null
            using (NihongoDatabase.UseProfileScope("user:intruder"))
            {
                Assert.IsNull(examSvc.GetAttemptDetail(detail.Attempt.Id));
            }

            // 6. Push wrong items straight into FSRS deck (and verify deduplication)
            var wrongPush = detail.Questions
                .Where(q => !q.IsCorrect && !string.IsNullOrWhiteSpace(q.WeakItemId) && !string.IsNullOrWhiteSpace(q.WeakPrompt))
                .Select(q => new AddReviewCardItemDto(q.WeakTopic, q.WeakItemId, q.WeakPrompt, q.WeakHint, q.WeakAnswer, "N5"))
                .Take(3)
                .ToArray();

            if (wrongPush.Length > 0)
            {
                var firstPush = reviewSvc.AddReviewItems(new AddReviewItemsRequest(wrongPush));
                Assert.AreEqual(wrongPush.Length, firstPush.AddedCount);
                Assert.AreEqual(0, firstPush.AlreadyExistedCount);
                Assert.IsTrue(firstPush.Deck.TotalCards >= wrongPush.Length);

                var secondPush = reviewSvc.AddReviewItems(new AddReviewItemsRequest(wrongPush));
                Assert.AreEqual(0, secondPush.AddedCount);
                Assert.AreEqual(wrongPush.Length, secondPush.AlreadyExistedCount);
            }
        }
        finally
        {
            CleanupDir(dir);
        }
    }

    [TestMethod]
    public void SectionFocus_AndWeaknessExamModes_GenerateFocusedPapers_AndDontPolluteOfficial180BestScore()
    {
        var (dir, _, examSvc, _, gameSvc) = CreateIsolatedServices();
        try
        {
            // Seed a weakness item so weakness exam picks it up
            gameSvc.RecordWeakness(new RecordWeaknessRequest("vocabulary", "v-weak-1", "学校", "がっこう", "trường học", "N5", IsCorrect: false));

            var readingPaper = examSvc.GenerateExam("N5", "section", "reading", strictMode: false);
            Assert.AreEqual("section", readingPaper.Mode);
            Assert.AreEqual("reading", readingPaper.FocusSection);
            Assert.IsNull(readingPaper.MaxAudioPlays);
            Assert.AreEqual(1, readingPaper.Sections.Count);
            Assert.AreEqual("reading", readingPaper.Sections[0].Key);
            Assert.IsTrue(readingPaper.Questions.Count > 0);
            Assert.IsTrue(readingPaper.Questions.All(q => q.SectionKey == "reading"));

            var weaknessPaper = examSvc.GenerateExam("N5", "weakness", null, strictMode: false);
            Assert.AreEqual("weakness", weaknessPaper.Mode);
            Assert.AreEqual("weakness", weaknessPaper.FocusSection);
            Assert.IsTrue(weaknessPaper.Questions.Count > 0);

            var (graded, err, status) = examSvc.SubmitExam(new JlptExamSubmitRequest(
                readingPaper.ExamId,
                60,
                readingPaper.Questions.Select(q => new JlptExamAnswerSubmissionDto(q.Id, 0, 10)).ToArray()));
            Assert.IsNull(err);
            Assert.AreEqual(StatusCodes.Status200OK, status);
            Assert.IsNotNull(graded);

            // Catalog should show the attempt in RecentAttempts, while N5 BestScore remains null (no 180-pt official exam yet)
            var catalog = examSvc.GetCatalog();
            var n5 = catalog.Levels.First(l => l.Level == "N5");
            Assert.AreEqual(1, n5.AttemptsCount);
            Assert.IsNull(n5.BestScore);
            Assert.IsFalse(n5.HasPassed);
            Assert.IsTrue(n5.WeaknessCount >= 1);
            Assert.IsTrue(catalog.RecentAttempts.Any(a => a.Id == graded.Attempt.Id && a.HasReviewDetail));
        }
        finally
        {
            CleanupDir(dir);
        }
    }
}
