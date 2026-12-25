export type CelebrationStyle = "hanabi" | "sakura_storm" | "confetti_burst" | "lantern_sky" | "golden_stars";

export interface DifficultyTier {
  tier: number;
  code: string;
  kanji: string;
  name: string;
  tagline: string;
  matchPairs: number;
  matchTimeLimit: number; // 0 = no limit (count up)
  sprintSeconds: number;
  questionTimeLimit: number; // 0 = no per-question limit
  gauntletLives: number;
  quizPassPercent: number;
  hideHint: boolean;
  hideReadingInQuiz: boolean;
  autoReverseAtStreak: number; // 0 = never auto-reverse
  audioChallengeAtStreak: number; // 0 = off
  xpMultiplier: number;
  targetScoreSprint: number;
  targetCorrectType: number;
  targetCorrectGauntlet: number;
}

export const DIFFICULTY_TIERS: DifficultyTier[] = [
  {
    tier: 1,
    code: "tier-1",
    kanji: "入門",
    name: "Cấp 1 · Nhập Môn",
    tagline: "Làm quen nhịp chơi, đầy đủ gợi ý đọc và không áp lực từng câu.",
    matchPairs: 4,
    matchTimeLimit: 0,
    sprintSeconds: 60,
    questionTimeLimit: 0,
    gauntletLives: 4,
    quizPassPercent: 70,
    hideHint: false,
    hideReadingInQuiz: false,
    autoReverseAtStreak: 0,
    audioChallengeAtStreak: 0,
    xpMultiplier: 1.0,
    targetScoreSprint: 80,
    targetCorrectType: 8,
    targetCorrectGauntlet: 8,
  },
  {
    tier: 2,
    code: "tier-2",
    kanji: "初級",
    name: "Cấp 2 · Tập Sự",
    tagline: "6 cặp thẻ, đáp án nhiễu thông minh hơn và ẩn dần Romaji nửa sau.",
    matchPairs: 6,
    matchTimeLimit: 0,
    sprintSeconds: 55,
    questionTimeLimit: 14,
    gauntletLives: 3,
    quizPassPercent: 75,
    hideHint: false,
    hideReadingInQuiz: false,
    autoReverseAtStreak: 6,
    audioChallengeAtStreak: 0,
    xpMultiplier: 1.25,
    targetScoreSprint: 110,
    targetCorrectType: 10,
    targetCorrectGauntlet: 10,
  },
  {
    tier: 3,
    code: "tier-3",
    kanji: "中級",
    name: "Cấp 3 · Trung Đẳng",
    tagline: "8 cặp thẻ, 10s mỗi câu, tự đảo chiều Việt ↔ Nhật khi vào chuỗi.",
    matchPairs: 8,
    matchTimeLimit: 65,
    sprintSeconds: 50,
    questionTimeLimit: 10,
    gauntletLives: 3,
    quizPassPercent: 80,
    hideHint: true,
    hideReadingInQuiz: true,
    autoReverseAtStreak: 4,
    audioChallengeAtStreak: 6,
    xpMultiplier: 1.6,
    targetScoreSprint: 140,
    targetCorrectType: 12,
    targetCorrectGauntlet: 12,
  },
  {
    tier: 4,
    code: "tier-4",
    kanji: "上級",
    name: "Cấp 4 · Cao Thủ",
    tagline: "Chỉ còn 2 mạng, 7s/câu, thêm thử thách Nghe âm thanh chọn đáp án!",
    matchPairs: 8,
    matchTimeLimit: 50,
    sprintSeconds: 45,
    questionTimeLimit: 7,
    gauntletLives: 2,
    quizPassPercent: 85,
    hideHint: true,
    hideReadingInQuiz: true,
    autoReverseAtStreak: 3,
    audioChallengeAtStreak: 4,
    xpMultiplier: 2.0,
    targetScoreSprint: 170,
    targetCorrectType: 14,
    targetCorrectGauntlet: 14,
  },
  {
    tier: 5,
    code: "tier-5",
    kanji: "達人",
    name: "Cấp 5 · Võ Sư",
    tagline: "10 cặp thẻ, 1 mạng sinh tử, 5s/câu, ẩn toàn bộ phiên âm · XP ×2.5!",
    matchPairs: 10,
    matchTimeLimit: 60,
    sprintSeconds: 40,
    questionTimeLimit: 5,
    gauntletLives: 1,
    quizPassPercent: 90,
    hideHint: true,
    hideReadingInQuiz: true,
    autoReverseAtStreak: 2,
    audioChallengeAtStreak: 3,
    xpMultiplier: 2.5,
    targetScoreSprint: 200,
    targetCorrectType: 16,
    targetCorrectGauntlet: 15,
  },
];

export interface MilestoneDef {
  id: string;
  seal: string;
  title: string;
  desc: string;
  xpBonus: number;
  celebration: CelebrationStyle;
  check: (p: DojoProgress) => boolean;
}

export interface DojoProgress {
  xp: number;
  unlockedTier: number;
  maxTierCleared: number;
  roundsWon: number;
  quizzesPassed: number;
  n3ChaptersPassed: number;
  bestStreak: number;
  perfectRounds: number;
  completedMilestones: string[];
  celebrationCounter: number;
}

export const MILESTONES: MilestoneDef[] = [
  {
    id: "first-win",
    seal: "初陣",
    title: "Khởi hành",
    desc: "Hoàn thành mốc thắng đầu tiên",
    xpBonus: 50,
    celebration: "sakura_storm",
    check: (p) => p.roundsWon >= 1 || p.quizzesPassed >= 1 || p.n3ChaptersPassed >= 1,
  },
  {
    id: "streak-5",
    seal: "連勝",
    title: "Lửa chuỗi ×5",
    desc: "Đạt chuỗi đúng liên tiếp 5 câu",
    xpBonus: 70,
    celebration: "confetti_burst",
    check: (p) => p.bestStreak >= 5,
  },
  {
    id: "perfect-run",
    seal: "完璧",
    title: "Chuẩn xác 100%",
    desc: "Thắng trọn 1 ván không sai câu nào",
    xpBonus: 120,
    celebration: "golden_stars",
    check: (p) => p.perfectRounds >= 1,
  },
  {
    id: "tier-2-clear",
    seal: "初級",
    title: "Vượt bậc Tập sự",
    desc: "Chinh phục Cấp 2 · Tập Sự",
    xpBonus: 100,
    celebration: "hanabi",
    check: (p) => p.maxTierCleared >= 2,
  },
  {
    id: "quiz-pass",
    seal: "合格",
    title: "Kiểm tra xuất sắc",
    desc: "Vượt qua bài Kiểm tra hoặc chương N3",
    xpBonus: 100,
    celebration: "lantern_sky",
    check: (p) => p.quizzesPassed >= 1 || p.n3ChaptersPassed >= 1,
  },
  {
    id: "tier-3-clear",
    seal: "中級",
    title: "Bậc thầy Trung đẳng",
    desc: "Chinh phục Cấp 3 · Trung Đẳng",
    xpBonus: 160,
    celebration: "hanabi",
    check: (p) => p.maxTierCleared >= 3,
  },
  {
    id: "streak-12",
    seal: "無双",
    title: "Siêu chuỗi ×12",
    desc: "Đạt chuỗi đúng liên tiếp 12 câu",
    xpBonus: 180,
    celebration: "golden_stars",
    check: (p) => p.bestStreak >= 12,
  },
  {
    id: "tier-5-master",
    seal: "達人",
    title: "Võ sư Nihongo",
    desc: "Chinh phục Cấp 5 · Võ Sư",
    xpBonus: 300,
    celebration: "golden_stars",
    check: (p) => p.maxTierCleared >= 5,
  },
];

export interface DojoRank {
  title: string;
  kanji: string;
  minXp: number;
  nextXp: number | null;
}

const RANKS: DojoRank[] = [
  { title: "Nhập môn sinh", kanji: "入門", minXp: 0, nextXp: 150 },
  { title: "Học đồ chăm chỉ", kanji: "精進", minXp: 150, nextXp: 400 },
  { title: "Kiếm sĩ ngôn từ", kanji: "剣士", minXp: 400, nextXp: 800 },
  { title: "Học giả Nhật ngữ", kanji: "学者", minXp: 800, nextXp: 1400 },
  { title: "Đại sư Võ đường", kanji: "師範", minXp: 1400, nextXp: 2200 },
  { title: "Võ sư Truyền thuyết", kanji: "達人", minXp: 2200, nextXp: null },
];

const STORAGE_KEY = "nihongo.dojo.progress.v1";

const DEFAULT_PROGRESS: DojoProgress = {
  xp: 0,
  unlockedTier: 1,
  maxTierCleared: 0,
  roundsWon: 0,
  quizzesPassed: 0,
  n3ChaptersPassed: 0,
  bestStreak: 0,
  perfectRounds: 0,
  completedMilestones: [],
  celebrationCounter: 0,
};

export function normalizeDojoProgress(parsed: Partial<DojoProgress> | null | undefined): DojoProgress {
  if (!parsed) return { ...DEFAULT_PROGRESS };
  return {
    xp: Math.max(0, Number(parsed.xp) || 0),
    unlockedTier: Math.max(1, Math.min(5, Number(parsed.unlockedTier) || 1)),
    maxTierCleared: Math.max(0, Math.min(5, Number(parsed.maxTierCleared) || 0)),
    roundsWon: Math.max(0, Number(parsed.roundsWon) || 0),
    quizzesPassed: Math.max(0, Number(parsed.quizzesPassed) || 0),
    n3ChaptersPassed: Math.max(0, Number(parsed.n3ChaptersPassed) || 0),
    bestStreak: Math.max(0, Number(parsed.bestStreak) || 0),
    perfectRounds: Math.max(0, Number(parsed.perfectRounds) || 0),
    completedMilestones: Array.isArray(parsed.completedMilestones)
      ? [...new Set(parsed.completedMilestones.filter((x): x is string => typeof x === "string"))]
      : [],
    celebrationCounter: Math.max(0, Number(parsed.celebrationCounter) || 0),
  };
}

/** Monotonic merge of local and SQL Server Dojo progress so achievements and XP are never lost. */
export function mergeDojoProgress(local: DojoProgress, remote: Partial<DojoProgress> | null | undefined): DojoProgress {
  if (!remote) return local;
  const r = normalizeDojoProgress(remote);
  return {
    xp: Math.max(local.xp, r.xp),
    unlockedTier: Math.max(local.unlockedTier, r.unlockedTier),
    maxTierCleared: Math.max(local.maxTierCleared, r.maxTierCleared),
    roundsWon: Math.max(local.roundsWon, r.roundsWon),
    quizzesPassed: Math.max(local.quizzesPassed, r.quizzesPassed),
    n3ChaptersPassed: Math.max(local.n3ChaptersPassed, r.n3ChaptersPassed),
    bestStreak: Math.max(local.bestStreak, r.bestStreak),
    perfectRounds: Math.max(local.perfectRounds, r.perfectRounds),
    completedMilestones: [...new Set([...local.completedMilestones, ...r.completedMilestones])],
    celebrationCounter: Math.max(local.celebrationCounter, r.celebrationCounter),
  };
}

export function loadDojoProgress(): DojoProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROGRESS };
    return normalizeDojoProgress(JSON.parse(raw) as Partial<DojoProgress>);
  } catch {
    return { ...DEFAULT_PROGRESS };
  }
}

export function saveDojoProgress(p: DojoProgress, syncRemote = true) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    // ignore storage errors
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("nihongo:dojo-updated", { detail: p }));
    if (syncRemote && typeof fetch === "function") {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      try {
        const token = localStorage.getItem("nihongo.auth.token");
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        } else {
          const guestId = localStorage.getItem("nihongo.guest.id");
          if (guestId && /^[a-zA-Z0-9_-]{8,48}$/.test(guestId)) headers["X-Guest-Id"] = guestId;
        }
      } catch {
        // ignore storage errors
      }
      fetch("/api/user/state/dojo-progress", {
        method: "PUT",
        headers,
        body: JSON.stringify(p),
      }).catch(() => {});
    }
  }
}

export function getDojoRank(xp: number): DojoRank {
  let current = RANKS[0];
  for (const r of RANKS) {
    if (xp >= r.minXp) current = r;
  }
  return current;
}

export function getTierConfig(tier: number): DifficultyTier {
  return DIFFICULTY_TIERS[Math.max(0, Math.min(DIFFICULTY_TIERS.length - 1, tier - 1))];
}

/** Dynamic in-round intensity stage as the player climbs combo/question index. */
export function getEscalationStage(stepOrStreak: number): {
  level: 1 | 2 | 3 | 4;
  label: string;
  multiplier: number;
  tone: "info" | "warn" | "accent" | "gold";
} {
  if (stepOrStreak >= 9) return { level: 4, label: "Cao trào ×3", multiplier: 3, tone: "gold" };
  if (stepOrStreak >= 6) return { level: 3, label: "Đột phá ×2", multiplier: 2, tone: "accent" };
  if (stepOrStreak >= 3) return { level: 2, label: "Tăng tốc ×1.5", multiplier: 1.5, tone: "warn" };
  return { level: 1, label: "Khởi động ×1", multiplier: 1, tone: "info" };
}

export interface RoundOutcomeInput {
  won: boolean;
  kind: "game" | "quiz10" | "n3" | "minigame";
  tier: number;
  correct: number;
  total: number;
  maxStreak: number;
  mistakes: number;
}

export interface RoundOutcomeResult {
  progress: DojoProgress;
  xpEarned: number;
  newlyUnlockedMilestones: MilestoneDef[];
  newlyUnlockedTier: number | null;
  celebrationStyle: CelebrationStyle;
}

const STYLE_CYCLE: CelebrationStyle[] = [
  "hanabi",
  "sakura_storm",
  "confetti_burst",
  "lantern_sky",
  "golden_stars",
];

export function recordDojoOutcome(input: RoundOutcomeInput): RoundOutcomeResult {
  const prev = loadDojoProgress();
  const cfg = getTierConfig(input.tier);
  const isPerfect = input.won && input.mistakes === 0 && input.correct > 0;

  let xpEarned = Math.round(input.correct * 6 * cfg.xpMultiplier);
  if (input.won) xpEarned += Math.round(25 * cfg.xpMultiplier);
  if (isPerfect) xpEarned += 30;

  const next: DojoProgress = {
    ...prev,
    xp: prev.xp + xpEarned,
    bestStreak: Math.max(prev.bestStreak, input.maxStreak),
    roundsWon: prev.roundsWon + (input.won && (input.kind === "game" || input.kind === "minigame") ? 1 : 0),
    quizzesPassed: prev.quizzesPassed + (input.won && input.kind === "quiz10" ? 1 : 0),
    n3ChaptersPassed: prev.n3ChaptersPassed + (input.won && input.kind === "n3" ? 1 : 0),
    perfectRounds: prev.perfectRounds + (isPerfect ? 1 : 0),
    maxTierCleared: input.won ? Math.max(prev.maxTierCleared, input.tier) : prev.maxTierCleared,
    unlockedTier: input.won ? Math.max(prev.unlockedTier, Math.min(5, input.tier + 1)) : prev.unlockedTier,
    completedMilestones: [...prev.completedMilestones],
    celebrationCounter: prev.celebrationCounter + (input.won ? 1 : 0),
  };

  const newlyUnlockedTier = next.unlockedTier > prev.unlockedTier ? next.unlockedTier : null;
  const newlyUnlockedMilestones: MilestoneDef[] = [];

  for (const m of MILESTONES) {
    if (!next.completedMilestones.includes(m.id) && m.check(next)) {
      next.completedMilestones.push(m.id);
      next.xp += m.xpBonus;
      xpEarned += m.xpBonus;
      newlyUnlockedMilestones.push(m);
    }
  }

  saveDojoProgress(next);

  // Pick a varied, contextually fitting celebration style
  let celebrationStyle: CelebrationStyle;
  if (isPerfect || newlyUnlockedTier === 5) {
    celebrationStyle = "golden_stars";
  } else if (newlyUnlockedMilestones.length > 0) {
    celebrationStyle = newlyUnlockedMilestones[0].celebration;
  } else if (newlyUnlockedTier !== null) {
    celebrationStyle = "hanabi";
  } else if (input.kind === "n3") {
    celebrationStyle = prev.celebrationCounter % 2 === 0 ? "lantern_sky" : "hanabi";
  } else {
    celebrationStyle = STYLE_CYCLE[prev.celebrationCounter % STYLE_CYCLE.length];
  }

  return {
    progress: next,
    xpEarned,
    newlyUnlockedMilestones,
    newlyUnlockedTier,
    celebrationStyle,
  };
}
