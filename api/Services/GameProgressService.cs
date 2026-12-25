using System.Collections.Concurrent;
using Nihongo.Api.Contracts;
using Nihongo.Api.Infrastructure;

namespace Nihongo.Api.Services;

/// <summary>Adaptive game pools, Quiz 10 generator, weakness analytics, and learner progress summary.</summary>
public sealed class GameProgressService(NihongoDatabase db, CatalogService catalog)
{
    private readonly ConcurrentDictionary<string, IReadOnlyList<GamePairResponse>> _gamePairsCache = new(StringComparer.Ordinal);

    public GamePoolResponse GetGamePool(string? topicRaw, string? levelRaw, int count, bool weakOnly)
    {
        var topic = (topicRaw ?? "vocabulary").Trim().ToLowerInvariant();
        if (topic is not ("vocabulary" or "kanji" or "kana")) topic = "vocabulary";
        var level = NihongoDatabase.NormalizeLevel(levelRaw) ?? "N5";
        count = Math.Clamp(count, 6, 60);

        var weakWeights = LoadWeaknessWeights(topic, topic == "kana" ? null : level);
        var weakCount = weakWeights.Count(kv => kv.Value > 1.2);
        var poolKey = topic == "kana" ? "kana" : $"{topic}:{level}";
        var pool = _gamePairsCache.GetOrAdd(poolKey, _ => topic switch
        {
            "kana" => BuildKanaPairs(),
            "kanji" => BuildKanjiPairs(level),
            _ => BuildVocabPairs(level),
        });

        var rng = Random.Shared;
        IReadOnlyList<GamePairResponse> selected;
        if (weakWeights.Count > 0)
        {
            if (weakOnly)
            {
                var weak = pool.Where(p => weakWeights.TryGetValue(p.Id, out var w) && w > 1.2)
                    .OrderByDescending(p => weakWeights[p.Id] + rng.NextDouble() * 0.4).ToList();
                var rest = pool.Where(p => !weakWeights.TryGetValue(p.Id, out var w) || w <= 1.2).OrderBy(_ => rng.Next()).ToList();
                weak.AddRange(rest);
                selected = weak.Take(count).ToArray();
            }
            else
            {
                selected = pool
                    .Select(p => (Pair: p, Key: Math.Pow(Math.Max(1e-9, rng.NextDouble()), 1.0 / Math.Clamp(weakWeights.GetValueOrDefault(p.Id, 1.0), 0.2, 20.0))))
                    .OrderByDescending(x => x.Key)
                    .Take(count)
                    .Select(x => x.Pair)
                    .ToArray();
            }
        }
        else
        {
            selected = pool.OrderBy(_ => rng.Next()).Take(count).ToArray();
        }

        return new(topic, topic == "kana" ? "" : level, weakCount, selected);
    }

    public IReadOnlyList<Quiz10QuestionDto> CreateQuiz10(string? level)
    {
        var lv = string.IsNullOrWhiteSpace(level) ? "N5" : level.Trim().ToUpperInvariant();
        var pool = catalog.GetLevelQuizVocabPool(lv);
        var rng = Random.Shared;
        var chosen = pool.OrderBy(_ => rng.Next()).Take(10).ToList();
        var result = new List<Quiz10QuestionDto>(chosen.Count);

        foreach (var item in chosen)
        {
            var answer = item.MeaningVi.Length > 0 ? item.MeaningVi : string.Join("; ", item.MeaningsEn.Take(2));
            var distractors = pool
                .Where(p => p.Id != item.Id)
                .Select(p => p.MeaningVi.Length > 0 ? p.MeaningVi : string.Join("; ", p.MeaningsEn.Take(2)))
                .Where(m => !string.Equals(m, answer, StringComparison.OrdinalIgnoreCase))
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .OrderBy(_ => rng.Next())
                .Take(3)
                .ToList();
            var opts = new List<string> { answer };
            opts.AddRange(distractors);
            opts = opts.OrderBy(_ => rng.Next()).ToList();
            var ex = item.Examples.FirstOrDefault();
            result.Add(new(item.Id, item.Word, item.Reading, item.Romaji, item.Level, opts, opts.IndexOf(answer), answer, ex?.Japanese ?? "", ex?.English ?? ""));
        }
        return result;
    }

    public void RecordWeakness(RecordWeaknessRequest req)
    {
        if (string.IsNullOrWhiteSpace(req.ItemId) || string.IsNullOrWhiteSpace(req.Prompt)) return;
        var topic = req.Topic.Trim().ToLowerInvariant();
        var itemKey = $"{topic}:{req.ItemId}";
        if (db.IsSqlServer)
        {
            using var con = db.OpenSqlServer();
            using var cmd = con.CreateCommand();
            cmd.CommandText = """
                MERGE dbo.user_weakness_items AS t
                USING (SELECT @p AS profile_id, @k AS item_key) AS s
                ON t.profile_id = s.profile_id AND t.item_key = s.item_key
                WHEN MATCHED THEN UPDATE SET
                    prompt = @prompt, hint = @hint, answer = @answer, level = @level,
                    correct_count = t.correct_count + @cInc,
                    wrong_count = t.wrong_count + @wInc,
                    consecutive_wrongs = CASE WHEN @cInc = 1 THEN 0 ELSE t.consecutive_wrongs + 1 END,
                    last_seen_at_utc = SYSUTCDATETIME(),
                    last_wrong_at_utc = CASE WHEN @wInc = 1 THEN SYSUTCDATETIME() ELSE t.last_wrong_at_utc END
                WHEN NOT MATCHED THEN INSERT
                    (profile_id, item_key, topic, item_id, prompt, hint, answer, level,
                     correct_count, wrong_count, consecutive_wrongs, last_seen_at_utc, last_wrong_at_utc)
                VALUES (@p, @k, @topic, @itemId, @prompt, @hint, @answer, @level,
                        @cInc, @wInc, @wInc, SYSUTCDATETIME(), CASE WHEN @wInc = 1 THEN SYSUTCDATETIME() ELSE NULL END);
                """;
            cmd.Parameters.AddWithValue("@p", db.ProfileId);
            cmd.Parameters.AddWithValue("@k", itemKey);
            cmd.Parameters.AddWithValue("@topic", topic);
            cmd.Parameters.AddWithValue("@itemId", req.ItemId);
            cmd.Parameters.AddWithValue("@prompt", req.Prompt);
            cmd.Parameters.AddWithValue("@hint", req.Hint ?? "");
            cmd.Parameters.AddWithValue("@answer", req.Answer ?? "");
            cmd.Parameters.AddWithValue("@level", req.Level ?? "");
            cmd.Parameters.AddWithValue("@cInc", req.IsCorrect ? 1 : 0);
            cmd.Parameters.AddWithValue("@wInc", req.IsCorrect ? 0 : 1);
            cmd.ExecuteNonQuery();
            return;
        }

        using (var con = db.OpenUserSqlite())
        {
            var now = DateTimeOffset.UtcNow.ToString("O");
            using var cmd = con.CreateCommand();
            cmd.CommandText = """
                INSERT INTO user_weakness_items
                    (profile_id, item_key, topic, item_id, prompt, hint, answer, level,
                     correct_count, wrong_count, consecutive_wrongs, last_seen_at_utc, last_wrong_at_utc)
                VALUES (@p, @k, @topic, @itemId, @prompt, @hint, @answer, @level,
                        @cInc, @wInc, @wInc, @now, CASE WHEN @wInc = 1 THEN @now ELSE NULL END)
                ON CONFLICT(profile_id, item_key) DO UPDATE SET
                    prompt = excluded.prompt, hint = excluded.hint, answer = excluded.answer, level = excluded.level,
                    correct_count = user_weakness_items.correct_count + @cInc,
                    wrong_count = user_weakness_items.wrong_count + @wInc,
                    consecutive_wrongs = CASE WHEN @cInc = 1 THEN 0 ELSE user_weakness_items.consecutive_wrongs + 1 END,
                    last_seen_at_utc = @now,
                    last_wrong_at_utc = CASE WHEN @wInc = 1 THEN @now ELSE user_weakness_items.last_wrong_at_utc END;
                """;
            cmd.Parameters.AddWithValue("@p", db.ProfileId);
            cmd.Parameters.AddWithValue("@k", itemKey);
            cmd.Parameters.AddWithValue("@topic", topic);
            cmd.Parameters.AddWithValue("@itemId", req.ItemId);
            cmd.Parameters.AddWithValue("@prompt", req.Prompt);
            cmd.Parameters.AddWithValue("@hint", req.Hint ?? "");
            cmd.Parameters.AddWithValue("@answer", req.Answer ?? "");
            cmd.Parameters.AddWithValue("@level", req.Level ?? "");
            cmd.Parameters.AddWithValue("@cInc", req.IsCorrect ? 1 : 0);
            cmd.Parameters.AddWithValue("@wInc", req.IsCorrect ? 0 : 1);
            cmd.Parameters.AddWithValue("@now", now);
            cmd.ExecuteNonQuery();
        }
    }

    public void DismissWeakness(string itemKey)
    {
        if (string.IsNullOrWhiteSpace(itemKey)) return;
        if (db.IsSqlServer)
        {
            using var con = db.OpenSqlServer();
            using var cmd = con.CreateCommand();
            cmd.CommandText = "DELETE FROM dbo.user_weakness_items WHERE profile_id = @p AND item_key = @k";
            cmd.Parameters.AddWithValue("@p", db.ProfileId);
            cmd.Parameters.AddWithValue("@k", itemKey);
            cmd.ExecuteNonQuery();
            return;
        }
        using (var con = db.OpenUserSqlite())
        {
            using var cmd = con.CreateCommand();
            cmd.CommandText = "DELETE FROM user_weakness_items WHERE profile_id = @p AND item_key = @k";
            cmd.Parameters.AddWithValue("@p", db.ProfileId);
            cmd.Parameters.AddWithValue("@k", itemKey);
            cmd.ExecuteNonQuery();
        }
    }

    public void RecordQuizAttempt(RecordQuizAttemptRequest req)
    {
        var lv = NihongoDatabase.NormalizeLevel(req.Level) ?? "N5";
        var c = Math.Clamp(req.Correct, 0, Math.Max(1, req.Total));
        var t = Math.Max(1, req.Total);
        if (db.IsSqlServer)
        {
            using var con = db.OpenSqlServer();
            using var cmd = con.CreateCommand();
            cmd.CommandText = """
                INSERT INTO dbo.user_quiz_attempts (id, profile_id, level, started_at_utc, completed_at_utc, correct, total)
                VALUES (@id, @p, @lv, SYSUTCDATETIME(), SYSUTCDATETIME(), @c, @t)
                """;
            cmd.Parameters.AddWithValue("@id", Guid.NewGuid());
            cmd.Parameters.AddWithValue("@p", db.ProfileId);
            cmd.Parameters.AddWithValue("@lv", lv);
            cmd.Parameters.AddWithValue("@c", c);
            cmd.Parameters.AddWithValue("@t", t);
            cmd.ExecuteNonQuery();
            return;
        }
        using (var con = db.OpenUserSqlite())
        {
            var now = DateTimeOffset.UtcNow.ToString("O");
            using var cmd = con.CreateCommand();
            cmd.CommandText = """
                INSERT INTO user_quiz_attempts (id, profile_id, level, started_at_utc, completed_at_utc, correct, total)
                VALUES (@id, @p, @lv, @now, @now, @c, @t)
                """;
            cmd.Parameters.AddWithValue("@id", Guid.NewGuid().ToString("N"));
            cmd.Parameters.AddWithValue("@p", db.ProfileId);
            cmd.Parameters.AddWithValue("@lv", lv);
            cmd.Parameters.AddWithValue("@now", now);
            cmd.Parameters.AddWithValue("@c", c);
            cmd.Parameters.AddWithValue("@t", t);
            cmd.ExecuteNonQuery();
        }
    }

    public ProgressResponse GetProgress()
    {
        var maps = db.GetLookupMaps();
        var kanaSet = db.LoadStringSetDocument("kana-progress", "remembered");
        var kanjiSet = db.LoadStringSetDocument("kanji-progress", "rememberedKanji");
        var kanjiTotalByLevel = db.GetLevelCounts("kanji");

        var kanjiRemByLevel = NihongoDatabase.Levels.ToDictionary(l => l, _ => 0, StringComparer.Ordinal);
        foreach (var ch in kanjiSet)
            if (maps.KanjiLevel.TryGetValue(ch, out var lv) && kanjiRemByLevel.ContainsKey(lv))
                kanjiRemByLevel[lv]++;

        int quizCount = 0, quizCorrect = 0, quizTotal = 0;
        var weakItems = new List<WeakItemResponse>();
        int weakTracked = 0, weakTotalCorrect = 0, weakTotalAttempts = 0;

        if (db.IsSqlServer)
        {
            using var sql = db.OpenSqlServer();
            using var cmd = sql.CreateCommand();
            cmd.CommandText = """
                SELECT COUNT(*), ISNULL(SUM(correct),0), ISNULL(SUM(total),0)
                FROM dbo.user_quiz_attempts
                WHERE profile_id = @p;

                SELECT item_key, topic, item_id, prompt, hint, answer, level, correct_count, wrong_count, consecutive_wrongs
                FROM dbo.user_weakness_items
                WHERE profile_id = @p
                ORDER BY (consecutive_wrongs * 2.4 + wrong_count * 1.2) DESC, wrong_count DESC;
                """;
            cmd.Parameters.AddWithValue("@p", db.ProfileId);
            using var r = cmd.ExecuteReader();
            if (r.Read()) { quizCount = r.GetInt32(0); quizCorrect = r.GetInt32(1); quizTotal = r.GetInt32(2); }
            if (r.NextResult())
            {
                while (r.Read())
                {
                    AppendWeakItem(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetString(5), r.GetString(6),
                        r.GetInt32(7), r.GetInt32(8), r.GetInt32(9), weakItems, ref weakTracked, ref weakTotalCorrect, ref weakTotalAttempts);
                }
            }
        }
        else
        {
            using var con = db.OpenUserSqlite();
            using (var cmd = con.CreateCommand())
            {
                cmd.CommandText = "SELECT COUNT(*), COALESCE(SUM(correct),0), COALESCE(SUM(total),0) FROM user_quiz_attempts WHERE profile_id = @p";
                cmd.Parameters.AddWithValue("@p", db.ProfileId);
                using var r = cmd.ExecuteReader();
                if (r.Read()) { quizCount = Convert.ToInt32(r.GetValue(0)); quizCorrect = Convert.ToInt32(r.GetValue(1)); quizTotal = Convert.ToInt32(r.GetValue(2)); }
            }
            using (var cmd = con.CreateCommand())
            {
                cmd.CommandText = """
                    SELECT item_key, topic, item_id, prompt, hint, answer, level, correct_count, wrong_count, consecutive_wrongs
                    FROM user_weakness_items
                    WHERE profile_id = @p
                    ORDER BY (consecutive_wrongs * 2.4 + wrong_count * 1.2) DESC, wrong_count DESC
                    """;
                cmd.Parameters.AddWithValue("@p", db.ProfileId);
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    AppendWeakItem(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetString(5), r.GetString(6),
                        r.GetInt32(7), r.GetInt32(8), r.GetInt32(9), weakItems, ref weakTracked, ref weakTotalCorrect, ref weakTotalAttempts);
                }
            }
        }

        var quizAcc = quizTotal == 0 ? 0 : (int)Math.Round(100.0 * quizCorrect / quizTotal);
        var weakAcc = weakTotalAttempts == 0 ? 100 : (int)Math.Round(100.0 * weakTotalCorrect / weakTotalAttempts);
        string? weakestTopic = null, weakestLevel = null;
        string rec;
        if (weakItems.Count == 0)
        {
            rec = "Chưa có mục nào hay sai. Hãy chơi một ván ở mục Trò chơi để hệ thống tự động phân tích điểm yếu.";
        }
        else
        {
            var topGroup = weakItems.GroupBy(x => (x.Topic, Level: x.Topic == "kana" ? "" : (x.Level.Length > 0 ? x.Level : "N5")))
                .OrderByDescending(g => g.Count()).First();
            weakestTopic = topGroup.Key.Topic;
            weakestLevel = topGroup.Key.Level.Length > 0 ? topGroup.Key.Level : "N5";
            var name = weakestTopic switch { "kanji" => "Kanji", "kana" => "Bảng chữ cái", _ => "Từ vựng" };
            var suffix = weakestTopic == "kana" ? "" : $" · {weakestLevel}";
            rec = $"Nhóm cần tập trung nhất: {name}{suffix} ({topGroup.Count()} mục hay nhầm). Bấm \"Luyện điểm yếu →\" để ôn ngay.";
        }

        return new(
            kanaSet.Count, CatalogService.HiraganaBase.Length + CatalogService.KatakanaBase.Length,
            kanjiSet.Count, kanjiTotalByLevel.Values.Sum(),
            kanjiRemByLevel, kanjiTotalByLevel,
            quizCount, quizAcc,
            weakTracked, weakItems.Count, weakAcc,
            weakestTopic, weakestLevel, rec, weakItems.Take(30).ToArray());
    }

    private List<GamePairResponse> BuildVocabPairs(string level)
    {
        var page = catalog.SearchVocabulary("", level, 1, 60);
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var list = new List<GamePairResponse>();
        foreach (var v in page.Items)
        {
            var ans = NihongoDatabase.ShortMeaning(v.MeaningVi.Length > 0 ? v.MeaningVi : string.Join("; ", v.MeaningsEn.Take(2)));
            if (ans.Length == 0 || !seen.Add(ans)) continue;
            var hint = v.Reading != v.Word ? v.Reading : "";
            var inputs = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (v.Romaji.Length > 0) { var n = NihongoDatabase.NormalizeInput(v.Romaji); inputs.Add(n); inputs.Add(n.Replace(" ", "")); }
            if (v.Reading.Length > 0) inputs.Add(v.Reading);
            inputs.Add(v.Word);
            list.Add(new(v.Id, v.Word, hint, ans, "", [.. inputs], v.Romaji.Length > 0 ? v.Romaji : v.Reading));
        }
        return list;
    }

    private List<GamePairResponse> BuildKanjiPairs(string level)
    {
        var page = catalog.SearchKanji("", level, 1, 60);
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var list = new List<GamePairResponse>();
        foreach (var k in page.Items)
        {
            if (string.IsNullOrWhiteSpace(k.HanViet) || k.HanViet == "—") continue;
            var sub = NihongoDatabase.ShortMeaning(k.MeaningVi);
            if (!seen.Add($"{k.HanViet}|{sub}")) continue;
            var inputs = k.HanViet.Split([',', '/', '·'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Select(NihongoDatabase.NormalizeInput).Where(s => s.Length > 0).Distinct().ToArray();
            var primary = k.HanViet.Split([',', '/'], StringSplitOptions.TrimEntries)[0];
            list.Add(new(k.Character, k.Character, k.Level, k.HanViet, sub, inputs, primary));
        }
        return list;
    }

    private static List<GamePairResponse> BuildKanaPairs() =>
        CatalogService.HiraganaBase.Select(k => MakeKanaPair(k.Ch, k.Romaji, "Hiragana"))
            .Concat(CatalogService.KatakanaBase.Select(k => MakeKanaPair(k.Ch, k.Romaji, "Katakana"))).ToList();

    private static GamePairResponse MakeKanaPair(string ch, string romaji, string script)
    {
        string[] inputs = romaji switch
        {
            "shi" => ["shi", "si"], "chi" => ["chi", "ti"], "tsu" => ["tsu", "tu"],
            "fu" => ["fu", "hu"], "n" => ["n", "nn"], "wo" => ["wo", "o"], _ => [romaji],
        };
        return new($"{script}:{ch}", ch, script, romaji, "", inputs, romaji);
    }

    private static void AppendWeakItem(
        string key, string topic, string itemId, string prompt, string hint, string answer, string lv,
        int c, int w, int consec,
        List<WeakItemResponse> weakItems, ref int weakTracked, ref int weakTotalCorrect, ref int weakTotalAttempts)
    {
        weakTracked++;
        weakTotalCorrect += c;
        weakTotalAttempts += c + w;
        if (w <= 0 || (consec == 0 && (double)c / (c + w) >= 0.80)) return;
        var acc = (int)Math.Round(100.0 * c / (c + w));
        var sev = consec >= 2 || acc < 40 ? "Rất yếu" : acc < 65 ? "Hay nhầm" : "Cần củng cố";
        var topicLabel = topic switch { "kanji" => "Kanji", "kana" => "Bảng chữ cái", _ => "Từ vựng" };
        if (topic != "kana" && lv.Length > 0) topicLabel += " · " + lv;
        weakItems.Add(new(key, topic, itemId, prompt, hint, answer, lv, c, w, acc, sev, topicLabel));
    }

    private Dictionary<string, double> LoadWeaknessWeights(string topic, string? level)
    {
        var map = new Dictionary<string, double>(StringComparer.Ordinal);
        try
        {
            if (db.IsSqlServer)
            {
                using var con = db.OpenSqlServer();
                using var cmd = con.CreateCommand();
                cmd.CommandText = """
                    SELECT item_id, correct_count, wrong_count, consecutive_wrongs
                    FROM dbo.user_weakness_items
                    WHERE profile_id = @p AND topic = @t AND (@lv IS NULL OR level = '' OR level = @lv)
                    """;
                cmd.Parameters.AddWithValue("@p", db.ProfileId);
                cmd.Parameters.AddWithValue("@t", topic);
                cmd.Parameters.AddWithValue("@lv", (object?)level ?? DBNull.Value);
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    int c = r.GetInt32(1), w = r.GetInt32(2), consec = r.GetInt32(3);
                    double weight = w == 0 ? (c >= 3 ? 0.35 : 0.7) : 1.5 + ((w + 0.75) / (c + w + 1.5)) * 6.0 + consec * 2.4 + Math.Min(w, 10) * 0.55;
                    map[r.GetString(0)] = weight;
                }
            }
            else
            {
                using var con = db.OpenUserSqlite();
                using var cmd = con.CreateCommand();
                cmd.CommandText = """
                    SELECT item_id, correct_count, wrong_count, consecutive_wrongs
                    FROM user_weakness_items
                    WHERE profile_id = @p AND topic = @t AND (@lv IS NULL OR level = '' OR level = @lv)
                    """;
                cmd.Parameters.AddWithValue("@p", db.ProfileId);
                cmd.Parameters.AddWithValue("@t", topic);
                cmd.Parameters.AddWithValue("@lv", (object?)level ?? DBNull.Value);
                using var r = cmd.ExecuteReader();
                while (r.Read())
                {
                    int c = r.GetInt32(1), w = r.GetInt32(2), consec = r.GetInt32(3);
                    double weight = w == 0 ? (c >= 3 ? 0.35 : 0.7) : 1.5 + ((w + 0.75) / (c + w + 1.5)) * 6.0 + consec * 2.4 + Math.Min(w, 10) * 0.55;
                    map[r.GetString(0)] = weight;
                }
            }
        }
        catch { }
        return map;
    }
}
