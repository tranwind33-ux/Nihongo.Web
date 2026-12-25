using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Configuration;
using Nihongo.Api.Contracts;
using Nihongo.Api.Infrastructure;
using Nihongo.Api.Services;

namespace Nihongo.Api.Tests;

[TestClass]
public sealed class AuthAndSyncTests
{
    private static (NihongoDatabase Db, string TempDir) CreateTempSqliteDb()
    {
        var tempDir = Path.Combine(Path.GetTempPath(), "nihongo-auth-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempDir);
        Environment.SetEnvironmentVariable("NIHONGO_USERDATA_DIR", tempDir);
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Database:Provider"] = "Sqlite",
                ["Database:ProfileId"] = "guest-default",
            })
            .Build();
        return (new NihongoDatabase(config), tempDir);
    }

    private static void CleanupTempDir(string dir)
    {
        Environment.SetEnvironmentVariable("NIHONGO_USERDATA_DIR", null);
        SqliteConnection.ClearAllPools();
        try { Directory.Delete(dir, true); } catch { }
    }

    [TestMethod]
    public void AuthService_RegisterLoginLogout_EnforcesValidationAndUniqueness()
    {
        var (db, dir) = CreateTempSqliteDb();
        try
        {
            var auth = new AuthService(db);

            // Invalid username & short password rejected
            Assert.IsNull(auth.Register(new("ab", "123456")).Session);
            Assert.IsNull(auth.Register(new("valid_user", "123")).Session);

            // Valid register succeeds and normal first user is NOT promoted to admin
            var (session, err) = auth.Register(new("Phong_N3", "secret123", "Phong", ImportGuestData: false));
            Assert.IsNull(err);
            Assert.IsNotNull(session);
            Assert.AreEqual("Phong_N3", session.User.Username);
            Assert.AreEqual("Phong", session.User.DisplayName);
            Assert.AreEqual("user", session.User.Role, "Normal registered users must default to 'user', even when first.");

            // Duplicate username (case-insensitive) rejected
            var (dup, dupErr) = auth.Register(new("phong_n3", "otherpass", "Clone", ImportGuestData: false));
            Assert.IsNull(dup);
            Assert.IsNotNull(dupErr);

            // Token validates
            var resolved = auth.ValidateToken(session.Token);
            Assert.IsNotNull(resolved);
            Assert.AreEqual(session.User.Id, resolved.Id);

            // Wrong password rejected; right password succeeds
            Assert.IsNull(auth.Login(new("phong_n3", "wrongpass")).Session);
            var (loginSession, loginErr) = auth.Login(new("phong_n3", "secret123"));
            Assert.IsNull(loginErr);
            Assert.IsNotNull(loginSession);
            Assert.AreEqual(session.User.Id, loginSession.User.Id);

            // Logout invalidates token
            auth.Logout(loginSession.Token);
            Assert.IsNull(auth.ValidateToken(loginSession.Token));
        }
        finally
        {
            CleanupTempDir(dir);
        }
    }

    [TestMethod]
    public void MultiUserSync_IsolatesProfilesAndMigratesGuestProgress()
    {
        var (db, dir) = CreateTempSqliteDb();
        try
        {
            var auth = new AuthService(db);
            var catalog = new CatalogService(db);
            var state = new UserStateService(db);
            var game = new GameProgressService(db, catalog);

            // 1) Guest marks Kanji "日", Vocab "v-01", and records a weakness before registering
            Assert.IsTrue(catalog.ToggleKanjiRemembered("日"));
            using (var vDoc = JsonDocument.Parse("[\"v-01\"]"))
                Assert.IsTrue(state.SaveState("vocab-remembered", vDoc.RootElement));
            game.RecordWeakness(new("vocabulary", "v-99", "難しい", "むずかしい", "khó", "N5", false));

            // 2) User A registers with ImportGuestData = true -> inherits guest progress
            var (userA, errA) = auth.Register(new("learner_a", "pass1234", "User A", ImportGuestData: true));
            Assert.IsNull(errA);
            Assert.IsNotNull(userA);

            // 3) User B registers with ImportGuestData = false -> starts completely fresh
            var (userB, errB) = auth.Register(new("learner_b", "pass1234", "User B", ImportGuestData: false));
            Assert.IsNull(errB);
            Assert.IsNotNull(userB);

            using (NihongoDatabase.UseProfileScope($"user:{userA.User.Id}"))
            {
                Assert.IsTrue(catalog.GetRememberedKanjiSet().Contains("日"), "User A should inherit guest Kanji.");
                Assert.IsTrue(catalog.ToggleKanjiRemembered("本"));
                var stA = state.GetAllState();
                Assert.IsNotNull(stA["vocab-remembered"]);
                Assert.AreEqual("v-01", stA["vocab-remembered"]!.Value[0].GetString());
            }

            using (NihongoDatabase.UseProfileScope($"user:{userB.User.Id}"))
            {
                Assert.IsFalse(catalog.GetRememberedKanjiSet().Contains("日"), "User B must not see guest or User A Kanji.");
                Assert.IsFalse(catalog.GetRememberedKanjiSet().Contains("本"), "User B must not see User A Kanji.");
                Assert.IsTrue(catalog.ToggleKanjiRemembered("水"));
                var stB = state.GetAllState();
                Assert.IsNull(stB["vocab-remembered"]);
            }

            // Re-verify User A did not get User B's Kanji
            using (NihongoDatabase.UseProfileScope($"user:{userA.User.Id}"))
            {
                var setA = catalog.GetRememberedKanjiSet();
                Assert.IsTrue(setA.Contains("日"));
                Assert.IsTrue(setA.Contains("本"));
                Assert.IsFalse(setA.Contains("水"));
            }
        }
        finally
        {
            CleanupTempDir(dir);
        }
    }

    [TestMethod]
    public void AdminService_LocksAdminToConfiguredAccount_EnforcesGuards_AndTracksAuditLogs()
    {
        var (db, dir) = CreateTempSqliteDb();
        try
        {
            var auth = new AuthService(db);
            var catalog = new CatalogService(db);
            var course = new CourseContentService(db, catalog);
            var reference = new ReferenceContentService(db);
            var state = new UserStateService(db);
            var game = new GameProgressService(db, catalog);
            var jlpt = new JlptExamService(db, reference, game, state);
            var admin = new AdminService(db, auth, course, reference, jlpt);

            // First ordinary registered user MUST remain standard 'user' (no auto-admin promotion)
            var (studentFirst, err0) = auth.Register(new("student_first", "pass1234", "Student 0", ImportGuestData: false));
            Assert.IsNull(err0);
            Assert.IsNotNull(studentFirst);
            Assert.AreEqual("user", studentFirst.User.Role);

            // Only the configured admin account (default: "admin") receives admin role automatically
            var (owner, err1) = auth.Register(new("admin", "pass1234", "Owner", ImportGuestData: false));
            Assert.IsNull(err1);
            Assert.IsNotNull(owner);
            Assert.AreEqual("admin", owner.User.Role);

            var (second, err2) = auth.Register(new("student_one", "pass1234", "Student 1", ImportGuestData: false));
            Assert.IsNull(err2);
            Assert.IsNotNull(second);
            Assert.AreEqual("user", second.User.Role);

            // Cannot demote or lock the last remaining admin / self
            Assert.IsFalse(admin.UpdateUserRole(owner.User, owner.User.Id, "user").Ok);
            Assert.IsFalse(admin.SetUserDisabled(owner.User, owner.User.Id, true).Ok);
            Assert.IsFalse(admin.DeleteUser(owner.User, owner.User.Id).Ok);

            // Lock student -> immediately revokes session and blocks login
            Assert.IsTrue(admin.SetUserDisabled(owner.User, second.User.Id, true).Ok);
            Assert.IsNull(auth.ValidateToken(second.Token), "Locked user token must be immediately invalidated.");
            Assert.IsNull(auth.Login(new("student_one", "pass1234")).Session, "Locked user must not be able to log in.");

            // Unlock & reset password -> new password works
            Assert.IsTrue(admin.SetUserDisabled(owner.User, second.User.Id, false).Ok);
            Assert.IsTrue(admin.ResetUserPassword(owner.User, second.User.Id, "newpass99").Ok);
            Assert.IsNull(auth.Login(new("student_one", "pass1234")).Session);
            var (reLogin, reErr) = auth.Login(new("student_one", "newpass99"));
            Assert.IsNull(reErr);
            Assert.IsNotNull(reLogin);

            // Promote & verify users list + audit logs
            Assert.IsTrue(admin.UpdateUserRole(owner.User, second.User.Id, "admin").Ok);
            var usersResp = admin.GetUsers(null, null, null);
            Assert.AreEqual(3, usersResp.Users.Count);
            Assert.AreEqual(2, usersResp.Users.Count(u => u.Role == "admin"));
            Assert.AreEqual(1, usersResp.Users.Count(u => u.Role == "user"));

            var logs = admin.GetAuditLogs(20);
            Assert.IsTrue(logs.Count >= 4, "Admin actions must be recorded in audit log.");

            // Delete second user cleans up cleanly
            Assert.IsTrue(admin.DeleteUser(owner.User, second.User.Id).Ok);
            Assert.AreEqual(2, admin.GetUsers(null, null, null).Users.Count);

            // Admin can create a learner directly & self-demotion is blocked even with another admin
            var (created, createErr) = admin.CreateUser(owner.User, new("hoc_vien_moi", "pass1234", "Học Viên Mới", "admin"));
            Assert.IsNull(createErr);
            Assert.IsNotNull(created);
            Assert.AreEqual("admin", created.Role);
            Assert.IsFalse(admin.UpdateUserRole(owner.User, owner.User.Id, "user").Ok, "Admin must never demote themselves.");
            Assert.IsNull(admin.CreateUser(owner.User, new("hoc_vien_moi", "pass1234", "Dup", "user")).User, "Duplicate username must be rejected.");
            Assert.IsTrue(admin.GetAuditLogs(20).Any(l => l.Action == "CREATE_USER"));
        }
        finally
        {
            CleanupTempDir(dir);
        }
    }

    [TestMethod]
    public void NormalizePostgresConnectionString_ConvertsSupabasePoolerUri()
    {
        var uri = "postgresql://postgres.hoahdtqxprreylookpoa:my%23pass%40123@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres";
        var cs = NihongoDatabase.NormalizePostgresConnectionString(uri);
        Assert.IsTrue(cs.Contains("Host=aws-0-ap-southeast-1.pooler.supabase.com", StringComparison.OrdinalIgnoreCase));
        Assert.IsTrue(cs.Contains("Port=5432", StringComparison.OrdinalIgnoreCase));
        Assert.IsTrue(cs.Contains("Username=postgres.hoahdtqxprreylookpoa", StringComparison.OrdinalIgnoreCase));
        Assert.IsTrue(cs.Contains("Password=my#pass@123", StringComparison.Ordinal));
        Assert.IsTrue(cs.Contains("Database=postgres", StringComparison.OrdinalIgnoreCase));
        Assert.IsTrue(cs.Contains("SSL Mode=Require", StringComparison.OrdinalIgnoreCase));
        Assert.IsTrue(cs.Contains("Tcp Keepalive=True", StringComparison.OrdinalIgnoreCase));
    }

    [TestMethod]
    public void CheckHealth_DeepDbPingSucceeds_AndStrictCloudPostgresRefusesSilentSqliteFallback()
    {
        var (db, dir) = CreateTempSqliteDb();
        try
        {
            var (health, healthy) = db.CheckHealth(checkDb: true);
            Assert.IsTrue(healthy);
            Assert.AreEqual("ok", health.Status);
            Assert.AreEqual(true, health.DatabaseConnected);
            Assert.IsNotNull(health.LastDbPingUtc);

            // Simulate Production with an unreachable PostgreSQL endpoint: must NOT silently write to ephemeral SQLite
            var strictConfig = new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["Database:PostgresConnectionString"] = "Host=127.0.0.1;Port=1;Database=postgres;Username=test;Password=test;Timeout=1;",
                    ["Database:StrictPostgres"] = "true",
                    ["Database:DisableStartupRetry"] = "true",
                })
                .Build();
            var strictDb = new NihongoDatabase(strictConfig);
            Assert.IsTrue(strictDb.IsPostgresConfigured);
            Assert.IsFalse(strictDb.IsPostgres);
            var (degraded, ok) = strictDb.CheckHealth(checkDb: true);
            Assert.IsFalse(ok);
            Assert.AreEqual("degraded", degraded.Status);
            Assert.Throws<InvalidOperationException>(() => strictDb.OpenUserDb());
        }
        finally
        {
            CleanupTempDir(dir);
        }
    }

    [TestMethod]
    public void ResolveClassroomAsset_BlocksPathTraversalRootedPathsAndNonImages()
    {
        var (db, dir) = CreateTempSqliteDb();
        try
        {
            var catalog = new CatalogService(db);
            var course = new CourseContentService(db, catalog);

            // Rooted paths (Windows & POSIX) must be blocked even without ".."
            Assert.IsNull(course.ResolveClassroomAsset("lesson1", "images", @"C:\Windows\win.ini"));
            Assert.IsNull(course.ResolveClassroomAsset("lesson1", "images", "/etc/passwd"));
            Assert.IsNull(course.ResolveClassroomAsset("/etc", "images", "passwd.png"));

            // Traversal, separators, and non-image extensions must be blocked
            Assert.IsNull(course.ResolveClassroomAsset("..", "images", "pic.png"));
            Assert.IsNull(course.ResolveClassroomAsset("lesson1", "pages", @"..\secret.png"));
            Assert.IsNull(course.ResolveClassroomAsset("lesson1", "other", "pic.png"));
            Assert.IsNull(course.ResolveClassroomAsset("lesson1", "images", "config.json"));
            Assert.IsNull(course.ResolveClassroomAsset("lesson1", "images", "db.sqlite"));
        }
        finally
        {
            CleanupTempDir(dir);
        }
    }

    [TestMethod]
    public void EnsureSeededAdmin_CreatesLockedAdminAndPreventsPublicTakeover()
    {
        var (db, dir) = CreateTempSqliteDb();
        try
        {
            Environment.SetEnvironmentVariable("NIHONGO_ADMIN_USERNAME", "super_owner");
            Environment.SetEnvironmentVariable("NIHONGO_ADMIN_PASSWORD", "Str0ngPass99");
            var auth = new AuthService(db);
            auth.EnsureSeededAdmin();
            auth.EnsureSeededAdmin(); // idempotent

            // Stranger cannot hijack the seeded admin username via public registration
            var (hijack, hijackErr) = auth.Register(new("super_owner", "attacker123", "Attacker", ImportGuestData: false));
            Assert.IsNull(hijack);
            Assert.IsNotNull(hijackErr);

            // Owner logs in with seeded credentials and gets admin role
            var (ownerSession, loginErr) = auth.Login(new("super_owner", "Str0ngPass99"));
            Assert.IsNull(loginErr);
            Assert.IsNotNull(ownerSession);
            Assert.AreEqual("admin", ownerSession.User.Role);
        }
        finally
        {
            Environment.SetEnvironmentVariable("NIHONGO_ADMIN_USERNAME", null);
            Environment.SetEnvironmentVariable("NIHONGO_ADMIN_PASSWORD", null);
            CleanupTempDir(dir);
        }
    }

    [TestMethod]
    public void ScopedGuestProfiles_IsolateAnonymousDevicesAndImportOnlyOwnProgress()
    {
        var (db, dir) = CreateTempSqliteDb();
        try
        {
            var auth = new AuthService(db);
            var catalog = new CatalogService(db);

            // Device A marks Kanji 日, Device B marks Kanji 月
            using (NihongoDatabase.UseProfileScope("guest:device_aaa_1111"))
                Assert.IsTrue(catalog.ToggleKanjiRemembered("日"));

            using (NihongoDatabase.UseProfileScope("guest:device_bbb_2222"))
                Assert.IsTrue(catalog.ToggleKanjiRemembered("月"));

            // Registering from Device A imports ONLY Device A's progress, never Device B's
            AuthSessionResponse? regA;
            using (NihongoDatabase.UseProfileScope("guest:device_aaa_1111"))
            {
                var (s, err) = auth.Register(new("user_from_a", "pass1234", "User A", ImportGuestData: true));
                Assert.IsNull(err);
                regA = s;
            }
            Assert.IsNotNull(regA);

            using (NihongoDatabase.UseProfileScope($"user:{regA.User.Id}"))
            {
                var set = catalog.GetRememberedKanjiSet();
                Assert.IsTrue(set.Contains("日"), "Must import own guest device Kanji.");
                Assert.IsFalse(set.Contains("月"), "Must NOT import another guest device's Kanji.");
            }
        }
        finally
        {
            CleanupTempDir(dir);
        }
    }

    [TestMethod]
    public void StudyTime_JlptExam_AndAdminUserDetail_TrackAndReportAccurately()
    {
        var (db, dir) = CreateTempSqliteDb();
        try
        {
            var auth = new AuthService(db);
            var catalog = new CatalogService(db);
            var course = new CourseContentService(db, catalog);
            var reference = new ReferenceContentService(db);
            var state = new UserStateService(db);
            var game = new GameProgressService(db, catalog);
            var jlpt = new JlptExamService(db, reference, game, state);
            var admin = new AdminService(db, auth, course, reference, jlpt);

            var (owner, _) = auth.Register(new("admin", "pass1234", "Boss", ImportGuestData: false));
            var (learner, _) = auth.Register(new("hoc_vien_1", "pass1234", "Học Viên 1", ImportGuestData: false));
            Assert.IsNotNull(owner);
            Assert.IsNotNull(learner);
            Assert.AreEqual("admin", owner.User.Role);
            Assert.AreEqual("user", learner.User.Role);

            using (NihongoDatabase.UseProfileScope($"user:{learner.User.Id}"))
            {
                // Record study time & remembered Kanji
                var hb = state.RecordStudyHeartbeat(180, "kanji");
                Assert.AreEqual(180, hb.TotalSeconds);
                Assert.IsTrue(catalog.ToggleKanjiRemembered("水"));

                // Helper: read server-side answer key directly from user_jlpt_sessions for deterministic grading assertions
                Dictionary<string, int> ReadServerKey(string examId)
                {
                    using var con = db.OpenUserSqlite();
                    using var cmd = con.CreateCommand();
                    cmd.CommandText = "SELECT paper_json FROM user_jlpt_sessions WHERE exam_id = @id";
                    cmd.Parameters.AddWithValue("@id", examId);
                    var raw = cmd.ExecuteScalar() as string;
                    Assert.IsFalse(string.IsNullOrWhiteSpace(raw), "Exam session must be persisted server-side.");
                    using var doc = System.Text.Json.JsonDocument.Parse(raw!);
                    var map = new Dictionary<string, int>(StringComparer.Ordinal);
                    foreach (var q in doc.RootElement.GetProperty("Questions").EnumerateArray())
                        map[q.GetProperty("Id").GetString()!] = q.GetProperty("CorrectIndex").GetInt32();
                    return map;
                }

                // 1) Passing strict N5 exam: answer all correctly except 1 vocab question so weakness tracker records a missed word
                var passPaper = jlpt.GenerateExam("N5", "standard", sectionRaw: null, strictMode: true);
                var passKey = ReadServerKey(passPaper.ExamId);
                var missedVocabId = passPaper.Questions.First(q => q.SectionKey == "vocab").Id;
                var passAnswers = passPaper.Questions.Select(q =>
                {
                    var right = passKey[q.Id];
                    var picked = q.Id == missedVocabId ? (right + 1) % q.Options.Count : right;
                    return new JlptExamAnswerSubmissionDto(q.Id, picked, TimeSpentSeconds: 15);
                }).ToArray();

                var (submitted, submitErr, submitCode) = jlpt.SubmitExam(new JlptExamSubmitRequest(
                    ExamId: passPaper.ExamId,
                    DurationSeconds: 120,
                    Answers: passAnswers,
                    StrictMode: true,
                    FocusViolations: 1,
                    FocusAwaySeconds: 8));

                Assert.IsNull(submitErr);
                Assert.AreEqual(200, submitCode);
                Assert.IsNotNull(submitted);
                Assert.IsTrue(submitted.Attempt.Passed, "N5 exam with nearly all answers correct and no failed sections must pass.");
                Assert.IsTrue(submitted.Attempt.TotalScore >= 130);
                var missedWordPrompt = submitted.Questions.First(q => q.Id == missedVocabId).WeakPrompt;
                Assert.IsFalse(string.IsNullOrWhiteSpace(missedWordPrompt));

                // 2) Section minimum (điểm liệt) failure check: even if total >= 80, failing Listening (<19) fails exam
                var failPaper = jlpt.GenerateExam("N5", "quick", sectionRaw: null, strictMode: false);
                var failKey = ReadServerKey(failPaper.ExamId);
                var failAnswers = failPaper.Questions.Select(q =>
                {
                    var right = failKey[q.Id];
                    var picked = q.SectionKey == "listening" ? (right + 1) % q.Options.Count : right;
                    return new JlptExamAnswerSubmissionDto(q.Id, picked, TimeSpentSeconds: 10);
                }).ToArray();

                var (failedSection, failErr, failCode) = jlpt.SubmitExam(new JlptExamSubmitRequest(
                    ExamId: failPaper.ExamId,
                    DurationSeconds: 60,
                    Answers: failAnswers));
                Assert.IsNull(failErr);
                Assert.AreEqual(200, failCode);
                Assert.IsNotNull(failedSection);
                Assert.IsFalse(failedSection.Attempt.Passed, "Must fail JLPT exam if any section is below sectional minimum.");
                Assert.IsTrue(failedSection.Attempt.TotalScore >= 100);

                // Verify JLPT generator populates all 4 sections (Vocab, Grammar, Reading, Listening) for N5 and N3
                foreach (var lv in new[] { "N5", "N3" })
                {
                    var paper = jlpt.GenerateExam(lv, "quick");
                    Assert.AreEqual(4, paper.Sections.Count, $"JLPT {lv} must have 4 sections.");
                    foreach (var sec in paper.Sections)
                    {
                        Assert.IsTrue(sec.QuestionCount > 0, $"JLPT {lv} section '{sec.Key}' must have questions (> 0).");
                    }
                    Assert.IsTrue(paper.Questions.All(q => q.Options.Count == 4));
                }

                // Admin overview + user detail report everything accurately (including strict mode & focus metrics)
                var overview = admin.GetOverview();
                Assert.IsTrue(overview.TotalStudySeconds >= 360);
                Assert.AreEqual(2, overview.TotalJlptExams);
                Assert.AreEqual(1, overview.TotalJlptPassed);
                Assert.AreEqual(50, overview.JlptPassRatePercent);
                Assert.IsTrue(overview.TopForgottenVocab.Any(v => v.Prompt == missedWordPrompt));
                Assert.IsTrue(overview.RecentExamResults.Any(e => e.Username == "hoc_vien_1" && e.ExamType == "JLPT" && e.StrictMode && e.FocusViolations == 1));

                var detail = admin.GetUserDetail(learner.User.Id);
                Assert.IsNotNull(detail);
                Assert.IsTrue(detail.User.StudySecondsTotal >= 360);
                Assert.AreEqual(1, detail.User.KanjiRemembered);
                Assert.AreEqual(2, detail.JlptExams.Count);
                Assert.IsTrue(detail.TopWeaknesses.Any(w => w.Prompt == missedWordPrompt));
            }
        }
        finally
        {
            CleanupTempDir(dir);
        }
    }
}
