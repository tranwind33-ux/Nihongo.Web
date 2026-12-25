import test from "node:test";
import assert from "node:assert/strict";
import {
  getDojoRank,
  getEscalationStage,
  mergeDojoProgress,
  normalizeDojoProgress,
  recordDojoOutcome,
  type DojoProgress,
} from "../services/gameProgression";

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
}

test("getDojoRank maps XP brackets accurately", () => {
  assert.equal(getDojoRank(0).kanji, "入門");
  assert.equal(getDojoRank(150).kanji, "精進");
  assert.equal(getDojoRank(400).kanji, "剣士");
  assert.equal(getDojoRank(800).kanji, "学者");
  assert.equal(getDojoRank(1400).kanji, "師範");
  assert.equal(getDojoRank(2500).kanji, "達人");
  assert.equal(getDojoRank(2500).nextXp, null);
});

test("getEscalationStage scales intensity and multipliers", () => {
  assert.equal(getEscalationStage(0).multiplier, 1);
  assert.equal(getEscalationStage(3).multiplier, 1.5);
  assert.equal(getEscalationStage(6).multiplier, 2);
  assert.equal(getEscalationStage(9).multiplier, 3);
});

test("mergeDojoProgress merges monotonically without losing XP or milestones", () => {
  const local: DojoProgress = normalizeDojoProgress({
    xp: 320,
    unlockedTier: 2,
    maxTierCleared: 1,
    bestStreak: 7,
    completedMilestones: ["first-win", "streak-5"],
  });
  const remote: Partial<DojoProgress> = {
    xp: 480,
    unlockedTier: 3,
    maxTierCleared: 2,
    bestStreak: 5,
    completedMilestones: ["first-win", "tier-2-clear"],
  };

  const merged = mergeDojoProgress(local, remote);
  assert.equal(merged.xp, 480);
  assert.equal(merged.unlockedTier, 3);
  assert.equal(merged.maxTierCleared, 2);
  assert.equal(merged.bestStreak, 7);
  assert.deepEqual(merged.completedMilestones.sort(), ["first-win", "streak-5", "tier-2-clear"]);
});

test("recordDojoOutcome unlocks next tier, awards perfect & milestone XP", () => {
  (globalThis as unknown as { localStorage: ReturnType<typeof createMemoryStorage> }).localStorage = createMemoryStorage();

  const res = recordDojoOutcome({
    won: true,
    kind: "game",
    tier: 1,
    correct: 6,
    total: 6,
    maxStreak: 6,
    mistakes: 0,
  });

  assert.equal(res.newlyUnlockedTier, 2);
  assert.equal(res.progress.unlockedTier, 2);
  assert.equal(res.progress.maxTierCleared, 1);
  assert.equal(res.progress.perfectRounds, 1);
  assert.equal(res.celebrationStyle, "golden_stars");
  assert.ok(res.newlyUnlockedMilestones.some((m) => m.id === "first-win"));
  assert.ok(res.newlyUnlockedMilestones.some((m) => m.id === "streak-5"));
  assert.ok(res.newlyUnlockedMilestones.some((m) => m.id === "perfect-run"));
  assert.ok(res.xpEarned > 200);
});
