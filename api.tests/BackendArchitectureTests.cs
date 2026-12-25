using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Nihongo.Api.Infrastructure;
using Nihongo.Api.Services;

namespace Nihongo.Api.Tests;

[TestClass]
public sealed class BackendArchitectureTests
{
    [TestMethod]
    public void ComputeFilesHash_IsDeterministicAndDetectsChanges()
    {
        var dir = Path.Combine(Path.GetTempPath(), "nihongo-hash-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        try
        {
            var f1 = Path.Combine(dir, "a.json");
            var f2 = Path.Combine(dir, "b.json");
            File.WriteAllText(f1, "{\"a\":1}");
            File.WriteAllText(f2, "{\"b\":2}");

            var h1 = ContentSqlSeeder.ComputeFilesHash(f1, f2);
            var h2 = ContentSqlSeeder.ComputeFilesHash(f2, f1);
            Assert.AreEqual(h1, h2, "Hash should be order-independent.");
            Assert.AreEqual(64, h1.Length, "SHA-256 hex digest must be 64 characters.");

            File.WriteAllText(f2, "{\"b\":3}");
            var h3 = ContentSqlSeeder.ComputeFilesHash(f1, f2);
            Assert.AreNotEqual(h1, h3, "Hash must change when file contents change.");
        }
        finally
        {
            Directory.Delete(dir, true);
        }
    }

    [TestMethod]
    public void DatabaseHelpers_NormalizeInput_Level_AndShortMeaning()
    {
        Assert.AreEqual("dai hoc", NihongoDatabase.NormalizeInput("  Đại Học  "));
        Assert.AreEqual("すい", NihongoDatabase.ToHiragana("スイ"));
        Assert.AreEqual("スイ", NihongoDatabase.ToKatakana("すい"));
        Assert.AreEqual("N3", NihongoDatabase.NormalizeLevel(" n3 "));
        Assert.IsNull(NihongoDatabase.NormalizeLevel("N6"));
        Assert.AreEqual("Nước", NihongoDatabase.ShortMeaning("Nước; chất lỏng"));
        Assert.AreEqual(46, CatalogService.HiraganaBase.Length);
        Assert.AreEqual(46, CatalogService.KatakanaBase.Length);
    }

    [TestMethod]
    public void ReferenceAndCourseServices_LoadAllStudyDatasetsCleanly()
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Database:Provider"] = "Sqlite",
                ["Database:ProfileId"] = "test-profile",
            })
            .Build();

        var db = new NihongoDatabase(config);
        var reference = new ReferenceContentService(db);

        var sentences = reference.GetSentences("");
        Assert.IsTrue(sentences.Count >= 42, $"Expected >= 42 sentence lessons, found {sentences.Count}.");
        var n3Sentences = reference.GetSentences("N3");
        Assert.AreEqual(32, n3Sentences.Count);
        Assert.AreEqual(140, n3Sentences.Sum(s => s.Sentences?.Count ?? 0));

        var minna = reference.GetMinnaVocabLessons();
        Assert.AreEqual(50, minna.Count);
        var minna01 = reference.GetMinnaVocabLesson("minna-01");
        Assert.IsNotNull(minna01);
        Assert.IsTrue(minna01.Items.Count >= 30);

        var testMaps = new StaticLookupMaps(
            new Dictionary<string, string>(StringComparer.Ordinal) { ["学"] = "HỌC", ["生"] = "SINH, SANH" },
            [], [], [], [], [], [], [], [], [], JapaneseTextAnnotator.Empty, []);
        Assert.AreEqual("HỌC SINH", db.ComposeHanViet("学生", testMaps));
        Assert.AreEqual("", db.ComposeHanViet("わたし", testMaps));

        var grammar = reference.GetNotebookGrammar(null, null);
        Assert.IsTrue(grammar.Lessons.Count > 0);
        Assert.IsTrue(grammar.Entries.Count > 0);
    }

    [TestMethod]
    public void JapaneseTextAnnotator_AlignsKanjiRuby_AndPrioritizesAttachedCompounds()
    {
        var annotator = JapaneseTextAnnotator.Build([
            new("v1", "日本語", "にほんご", "N5", 0, "tiếng Nhật", "NHẬT BẢN NGỮ"),
            new("v2", "日本", "にほん", "N5", 0, "Nhật Bản", "NHẬT BẢN"),
            new("v3", "難しい", "むずかしい", "N5", 0, "khó", "NAN"),
            new("v4", "休む", "やすむ", "N5", 0, "nghỉ ngơi", "HƯU"),
            new("v5", "学生", "がくせい", "N5", 0, "học sinh", "HỌC SINH"),
            new("v6", "半数", "はんすう", "N3", 2, "một nửa", "BÁN SỐ"),
            new("v7", "店", "みせ", "N5", 0, "cửa hàng", "ĐIẾM"),
            new("v8", "安い", "やすい", "N5", 0, "rẻ", "AN"),
        ]);

        var segs = annotator.Annotate("日本語は難しいですが、この店は安いです。");
        Assert.IsTrue(segs.Any(s => s.Text == "日本語" && s.Ruby == "にほんご"));
        Assert.IsTrue(segs.Any(s => s.Text == "難" && s.Ruby == "むずか"));
        Assert.IsTrue(segs.Any(s => s.Text == "店" && s.Ruby == "みせ"));
        Assert.IsTrue(segs.Any(s => s.Text == "安" && s.Ruby == "やす"));

        var inflectedSegs = annotator.Annotate("学生の半数が休んでいた。");
        Assert.IsTrue(inflectedSegs.Any(s => s.Text == "学生" && s.Ruby == "がくせい"));
        Assert.IsTrue(inflectedSegs.Any(s => s.Text == "休" && s.Ruby == "やす"));

        var ctxNihongo = annotator.FindContextCompounds("本", "日本語は難しい", 1);
        Assert.IsTrue(ctxNihongo.Count >= 1);
        Assert.AreEqual("日本語", ctxNihongo[0].Word);

        var ctxYasumu = annotator.FindContextCompounds("休", "学生の半数が休んでいた。", 6);
        Assert.IsTrue(ctxYasumu.Count >= 1);
        Assert.AreEqual("休む", ctxYasumu[0].Word);
    }

    [TestMethod]
    public void UserStateService_RejectsUnknownKeys_AndValidatesBackupPayload()
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Database:Provider"] = "Sqlite",
                ["Database:ProfileId"] = "test-profile",
            })
            .Build();

        var db = new NihongoDatabase(config);
        var state = new UserStateService(db);

        using var emptyDoc = JsonDocument.Parse("{}");
        Assert.IsFalse(state.SaveState("arbitrary-evil-key", emptyDoc.RootElement));
        Assert.AreEqual(0, state.ImportBackup(emptyDoc.RootElement));

        Assert.IsTrue(UserStateService.AllowedStateKeys.Contains("dojo-progress"));
        Assert.IsTrue(UserStateService.AllowedStateKeys.Contains("sentences-done"));
        Assert.IsTrue(UserStateService.AllowedStateKeys.Contains("vocab-remembered"));
        Assert.IsTrue(UserStateService.AllowedStateKeys.Contains("app-settings"));
    }
}
