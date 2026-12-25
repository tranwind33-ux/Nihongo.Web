import type { GamePair, Quiz10Question } from "../../types";

export type GameMode = "match" | "sprint" | "type" | "gauntlet" | "quiz10";
export type GameTopic = "vocabulary" | "kanji" | "kana";

export interface CustomGameSession {
  title: string;
  badge: string;
  topic: GameTopic;
  level: string;
  pairs: GamePair[];
}

export interface MatchCard {
  key: string;
  pair: GamePair;
  isJp: boolean;
  state: "idle" | "selected" | "matched" | "wrong";
}

export interface ChoiceOption {
  pair: GamePair;
  isCorrect: boolean;
  state: "idle" | "correct" | "wrong";
}

export function normalizeAnswer(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[-'’]/g, "");
}

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function pickSmartDistractors(target: GamePair, pool: GamePair[], hardBias: number): GamePair[] {
  return pool
    .filter((p) => p.id !== target.id && p.answer.toLowerCase() !== target.answer.toLowerCase())
    .map((c) => {
      let score = Math.random() * Math.max(1.2, 3.6 - hardBias * 0.6);
      if (target.prompt.length === c.prompt.length) score += 2.6 + hardBias * 0.8;
      if (target.prompt.length > 1 && [...target.prompt].some((ch) => c.prompt.includes(ch))) score += 5.5 + hardBias * 1.4;
      if (target.hint && c.hint && target.hint[0] === c.hint[0]) score += 3.2 + hardBias * 0.9;
      if (normalizeAnswer(target.answer)[0] === normalizeAnswer(c.answer)[0]) score += 2.2;
      return { c, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => x.c);
}

export function buildCustomQuiz10(pairs: GamePair[], level: string, tier: number): Quiz10Question[] {
  const uniquePairs = pairs.filter((p) => p.prompt && p.answer);
  const picked = shuffle(uniquePairs).slice(0, Math.min(10, uniquePairs.length));
  const hardBias = Math.min(3, (tier - 1) * 0.7);
  return picked.map((p) => {
    const distractors = pickSmartDistractors(p, uniquePairs, hardBias).map((d) => d.answer);
    const options = shuffle([p.answer, ...distractors]);
    return {
      id: p.id,
      word: p.prompt,
      reading: p.hint,
      romaji: p.answerSub,
      level: level || "Đang học",
      options,
      correctIndex: options.indexOf(p.answer),
      meaningVi: p.answer,
      exampleJa: "",
      exampleEn: "",
    };
  });
}

export function matchesTypedInput(val: string, pair: GamePair): boolean {
  const raw = val.trim();
  const norm = normalizeAnswer(raw);
  const compact = norm.replace(/\s+/g, "");
  return pair.acceptedInputs.some((a) => {
    const an = normalizeAnswer(a);
    return raw.toLowerCase() === a.toLowerCase() || norm === an || (compact.length > 0 && compact === an);
  });
}

export function formatClock(seconds: number): string {
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}
