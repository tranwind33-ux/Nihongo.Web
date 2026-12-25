import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CelebrationOverlay, type CelebrationPayload } from "../../components/CelebrationOverlay";
import { MobileContextPicker } from "../../components/MobileContextPicker";
import { api, speakJa } from "../../services";
import {
  DIFFICULTY_TIERS,
  MILESTONES,
  getDojoRank,
  getEscalationStage,
  getTierConfig,
  loadDojoProgress,
  recordDojoOutcome,
  type DojoProgress,
} from "../../services/gameProgression";
import { playComboChime } from "../../services/victorySound";
import type { GamePair, Quiz10Question } from "../../types";
import { ChoiceStage } from "./components/ChoiceStage";
import { MatchBoard } from "./components/MatchBoard";
import { MilestoneDrawer } from "./components/MilestoneDrawer";
import { Quiz10Stage } from "./components/Quiz10Stage";
import { TypeStage } from "./components/TypeStage";
import {
  buildCustomQuiz10,
  formatClock,
  matchesTypedInput,
  pickSmartDistractors,
  shuffle,
  type ChoiceOption,
  type CustomGameSession,
  type GameMode,
  type GameTopic,
  type MatchCard,
} from "./gameHelpers";

export type { CustomGameSession } from "./gameHelpers";

interface Props {
  initialTopic?: GameTopic;
  initialLevel?: string;
  initialWeakOnly?: boolean;
  expandedActions?: ReactNode;
  customSession?: CustomGameSession;
  onCloseModal?: () => void;
}

export function GamePage({
  initialTopic = "vocabulary",
  initialLevel = "N5",
  initialWeakOnly = false,
  expandedActions,
  customSession,
  onCloseModal,
}: Props) {
  const [dojo, setDojo] = useState<DojoProgress>(loadDojoProgress);
  const [tier, setTier] = useState<number>(() => Math.min(loadDojoProgress().unlockedTier, 5));
  const [showMilestones, setShowMilestones] = useState(false);
  const [celebration, setCelebration] = useState<CelebrationPayload | null>(null);

  const [mode, setMode] = useState<GameMode>(initialWeakOnly ? "gauntlet" : "match");
  const [topic, setTopic] = useState<GameTopic>(initialTopic);
  const [level, setLevel] = useState(initialLevel);
  const [weakOnly, setWeakOnly] = useState(initialWeakOnly);
  const [reverse, setReverse] = useState(false);

  const [pool, setPool] = useState<GamePair[]>([]);
  const [weakCount, setWeakCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [finished, setFinished] = useState(false);
  const [lastOutcome, setLastOutcome] = useState<{ won: boolean; xpEarned: number; goalText: string } | null>(null);

  const [score, setScore] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [lives, setLives] = useState(3);
  const [qTimer, setQTimer] = useState<number>(0);
  const [feedback, setFeedback] = useState("Chọn một thẻ tiếng Nhật và một thẻ nghĩa tương ứng.");

  const [matchCards, setMatchCards] = useState<MatchCard[]>([]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const [queue, setQueue] = useState<GamePair[]>([]);
  const [current, setCurrent] = useState<GamePair | null>(null);
  const [options, setOptions] = useState<ChoiceOption[]>([]);
  const [answered, setAnswered] = useState(false);
  const [isAudioRound, setIsAudioRound] = useState(false);
  const [effectiveReverse, setEffectiveReverse] = useState(false);
  const [typed, setTyped] = useState("");
  const [revealed, setRevealed] = useState("");
  const [typeFlash, setTypeFlash] = useState<"idle" | "ok" | "err">("idle");
  const typeInputRef = useRef<HTMLInputElement>(null);

  const [quizList, setQuizList] = useState<Quiz10Question[]>([]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizChoice, setQuizChoice] = useState<number | null>(null);

  const finalizedRef = useRef(false);
  const tierCfg = useMemo(() => getTierConfig(tier), [tier]);
  const rank = useMemo(() => getDojoRank(dojo.xp), [dojo.xp]);
  const activeTopic: GameTopic = customSession?.topic ?? topic;
  const activeLevel = customSession?.level ?? level;
  const effectiveMatchPairs = customSession
    ? Math.max(2, Math.min(tierCfg.matchPairs, customSession.pairs.length))
    : tierCfg.matchPairs;

  const escalation = useMemo(
    () => getEscalationStage(mode === "quiz10" ? quizIndex : streak),
    [mode, quizIndex, streak]
  );

  const modeGoalText = useMemo(() => {
    if (mode === "match") {
      return tierCfg.matchTimeLimit > 0
        ? `Ghép xong ${effectiveMatchPairs} cặp trong ${tierCfg.matchTimeLimit}s`
        : `Ghép xong trọn bộ ${effectiveMatchPairs} cặp`;
    }
    if (mode === "sprint") return `Đạt ≥ ${tierCfg.targetScoreSprint} điểm trong ${tierCfg.sprintSeconds}s`;
    if (mode === "type") return `Gõ đúng ≥ ${tierCfg.targetCorrectType} câu trong ${tierCfg.sprintSeconds}s`;
    if (mode === "gauntlet") return `Đạt ≥ ${tierCfg.targetCorrectGauntlet} câu đúng (${tierCfg.gauntletLives} mạng)`;
    return `Đạt ≥ ${tierCfg.quizPassPercent}% bài kiểm tra${tierCfg.questionTimeLimit > 0 ? ` · ${tierCfg.questionTimeLimit}s/câu` : ""}`;
  }, [mode, tierCfg, effectiveMatchPairs]);

  // Keep Dojo state synced if background SQL hydration completes while open
  useEffect(() => {
    const onSync = (e: Event) => {
      const detail = (e as CustomEvent<DojoProgress>).detail;
      if (detail) setDojo(detail);
    };
    window.addEventListener("nihongo:dojo-updated", onSync);
    return () => window.removeEventListener("nihongo:dojo-updated", onSync);
  }, []);

  const finalizeRound = useCallback(
    (stats: { won: boolean; finalCorrect: number; finalTotal: number; finalScore: number; finalMaxStreak: number; finalMistakes: number }) => {
      if (finalizedRef.current) return;
      finalizedRef.current = true;
      setFinished(true);

      const res = recordDojoOutcome({
        won: stats.won,
        kind: mode === "quiz10" ? "quiz10" : "game",
        tier,
        correct: stats.finalCorrect,
        total: stats.finalTotal,
        maxStreak: stats.finalMaxStreak,
        mistakes: stats.finalMistakes,
      });
      setDojo(res.progress);
      setLastOutcome({ won: stats.won, xpEarned: res.xpEarned, goalText: modeGoalText });

      if (stats.won || res.newlyUnlockedMilestones.length > 0) {
        const nextTier = res.newlyUnlockedTier;
        const pct = Math.round((stats.finalCorrect * 100) / Math.max(1, stats.finalTotal));
        const isPerfect = stats.won && stats.finalMistakes === 0 && stats.finalCorrect > 0;
        const title =
          nextTier !== null
            ? `Chinh phục ${tierCfg.name}!`
            : isPerfect
              ? "Hoàn hảo tuyệt đối 100%!"
              : mode === "quiz10"
                ? `Đạt ${stats.finalCorrect}/${stats.finalTotal} (${pct}%)!`
                : mode === "sprint"
                  ? `Đạt ${stats.finalScore} điểm!`
                  : `Vượt mốc ${tierCfg.name}!`;

        const subtitle =
          mode === "match"
            ? `Ghép gọn ${effectiveMatchPairs} cặp · Chuỗi ×${stats.finalMaxStreak} · Nhầm ${stats.finalMistakes} lần.`
            : mode === "quiz10"
              ? `Vượt ngưỡng ${tierCfg.quizPassPercent}% của ${tierCfg.name} · Chuỗi tối đa ×${stats.finalMaxStreak}.`
              : `Đúng ${stats.finalCorrect} câu · Chuỗi tối đa ×${stats.finalMaxStreak} · Nhầm ${stats.finalMistakes} lần.`;

        setCelebration({
          style: res.celebrationStyle,
          seal: isPerfect ? "完璧" : nextTier !== null ? getTierConfig(nextTier).kanji : tierCfg.kanji,
          eyebrow: mode === "quiz10" ? `KIỂM TRA · ${tierCfg.name.toUpperCase()}` : `VÕ ĐƯỜNG NIHONGO · ${tierCfg.name.toUpperCase()}`,
          title,
          subtitle,
          xpEarned: res.xpEarned,
          newlyUnlockedTier: nextTier,
          milestones: res.newlyUnlockedMilestones,
          primaryLabel: nextTier !== null ? `Thử sức Cấp ${nextTier} ngay →` : "Chơi ván tiếp theo →",
          onPrimary: () => {
            if (nextTier !== null) setTier(nextTier);
            else startRoundRef.current();
          },
          secondaryLabel: "Xem chi tiết kết quả",
        });
      }
    },
    [mode, tier, tierCfg, modeGoalText, effectiveMatchPairs]
  );

  const loadQuestion = useCallback(
    (nextQueue: GamePair[], fullPool: GamePair[], m: GameMode, currentStreak: number) => {
      const q = nextQueue.length > 0 ? nextQueue : shuffle(fullPool);
      const [head, ...rest] = q;
      if (!head) return;
      setQueue(rest);
      setCurrent(head);
      setAnswered(false);
      setTyped("");
      setRevealed("");
      setTypeFlash("idle");

      const stage = getEscalationStage(currentStreak);
      const hardBias = Math.min(3, (tier - 1) * 0.7 + (stage.level - 1) * 0.5);

      const shouldAutoReverse =
        (m === "sprint" || m === "gauntlet") &&
        (reverse || (tierCfg.autoReverseAtStreak > 0 && currentStreak >= tierCfg.autoReverseAtStreak && currentStreak % 2 === 1));
      const shouldAudio =
        (m === "sprint" || m === "gauntlet") &&
        !shouldAutoReverse &&
        tierCfg.audioChallengeAtStreak > 0 &&
        currentStreak >= tierCfg.audioChallengeAtStreak &&
        currentStreak % 3 === 0;

      setEffectiveReverse(shouldAutoReverse);
      setIsAudioRound(shouldAudio);
      if (shouldAudio) setTimeout(() => speakJa(head.hint || head.prompt), 90);

      if (m === "sprint" || m === "gauntlet") {
        const dist = pickSmartDistractors(head, fullPool, hardBias);
        setOptions(shuffle([head, ...dist]).map((p) => ({ pair: p, isCorrect: p.id === head.id, state: "idle" })));
        setQTimer(tierCfg.questionTimeLimit);
      } else {
        setQTimer(0);
      }
      if (m === "type") setTimeout(() => typeInputRef.current?.focus(), 20);
    },
    [tier, tierCfg, reverse]
  );

  const startRound = useCallback(async () => {
    finalizedRef.current = false;
    setLoading(true);
    setFinished(false);
    setLastOutcome(null);
    setCelebration(null);
    setScore(0);
    setCorrect(0);
    setStreak(0);
    setMaxStreak(0);
    setMistakes(0);
    setLives(tierCfg.gauntletLives);
    setSelectedKey(null);
    setQuizIndex(0);
    setQuizChoice(null);
    setIsAudioRound(false);
    setEffectiveReverse(reverse);

    setSeconds(mode === "match" ? tierCfg.matchTimeLimit : mode === "quiz10" ? 0 : tierCfg.sprintSeconds);
    setQTimer(mode === "quiz10" || mode === "sprint" || mode === "gauntlet" ? tierCfg.questionTimeLimit : 0);

    try {
      if (customSession) {
        const sourcePairs = customSession.pairs;
        if (mode === "quiz10") {
          setQuizList(buildCustomQuiz10(sourcePairs, customSession.level, tier));
          setFeedback(`Đạt ≥ ${tierCfg.quizPassPercent}% để qua mốc ${tierCfg.name} · Phím 1–4.`);
          return;
        }
        setPool(sourcePairs);
        setWeakCount(0);
        if (mode === "match") {
          const pickedPairs =
            customSession.topic === "kanji" && sourcePairs.length > effectiveMatchPairs
              ? [sourcePairs[0], ...shuffle(sourcePairs.slice(1)).slice(0, effectiveMatchPairs - 1)]
              : shuffle(sourcePairs).slice(0, Math.min(effectiveMatchPairs, sourcePairs.length));
          setMatchCards(
            shuffle([
              ...pickedPairs.map((p) => ({ key: `jp:${p.id}`, pair: p, isJp: true, state: "idle" as const })),
              ...pickedPairs.map((p) => ({ key: `vi:${p.id}`, pair: p, isJp: false, state: "idle" as const })),
            ])
          );
          setFeedback(
            tierCfg.matchTimeLimit > 0
              ? `Ghép hết ${pickedPairs.length} cặp trước khi hết ${tierCfg.matchTimeLimit} giây!`
              : `Ghép trọn bộ ${pickedPairs.length} cặp để chinh phục ${tierCfg.name}.`
          );
        } else {
          loadQuestion(shuffle(sourcePairs), sourcePairs, mode, 0);
          setFeedback(
            mode === "type"
              ? `Gõ đúng ≥ ${tierCfg.targetCorrectType} câu để qua mốc · Tab để bỏ qua.`
              : mode === "gauntlet"
                ? `Bạn có ${tierCfg.gauntletLives} mạng — đạt ≥ ${tierCfg.targetCorrectGauntlet} câu đúng để thắng mốc!`
                : `Đạt ≥ ${tierCfg.targetScoreSprint} điểm trong ${tierCfg.sprintSeconds}s · Phím 1–4.`
          );
        }
        return;
      }

      if (mode === "quiz10") {
        setQuizList(await api.quiz10(level));
        setFeedback(`Đạt ≥ ${tierCfg.quizPassPercent}% để qua mốc ${tierCfg.name} · Phím 1–4.`);
        return;
      }

      const res = await api.gamePool(topic, level, mode === "match" ? Math.max(tierCfg.matchPairs, 10) : 48, weakOnly);
      setPool(res.pairs);
      setWeakCount(res.weakCount);
      if (mode === "match") {
        const pickedPairs = res.pairs.slice(0, Math.min(tierCfg.matchPairs, res.pairs.length));
        setMatchCards(
          shuffle([
            ...pickedPairs.map((p) => ({ key: `jp:${p.id}`, pair: p, isJp: true, state: "idle" as const })),
            ...pickedPairs.map((p) => ({ key: `vi:${p.id}`, pair: p, isJp: false, state: "idle" as const })),
          ])
        );
        setFeedback(
          tierCfg.matchTimeLimit > 0
            ? `Ghép hết ${pickedPairs.length} cặp trước khi hết ${tierCfg.matchTimeLimit} giây!`
            : `Ghép trọn bộ ${pickedPairs.length} cặp để chinh phục ${tierCfg.name}.`
        );
      } else {
        loadQuestion(res.pairs, res.pairs, mode, 0);
        setFeedback(
          mode === "type"
            ? `Gõ đúng ≥ ${tierCfg.targetCorrectType} câu để qua mốc · Tab để bỏ qua.`
            : mode === "gauntlet"
              ? `Bạn có ${tierCfg.gauntletLives} mạng — đạt ≥ ${tierCfg.targetCorrectGauntlet} câu đúng để thắng mốc!`
              : `Đạt ≥ ${tierCfg.targetScoreSprint} điểm trong ${tierCfg.sprintSeconds}s · Phím 1–4.`
        );
      }
    } finally {
      setLoading(false);
    }
  }, [mode, topic, level, weakOnly, tier, tierCfg, effectiveMatchPairs, reverse, customSession, loadQuestion]);

  const startRoundRef = useRef(startRound);
  startRoundRef.current = startRound;
  useEffect(() => { startRound(); }, [startRound]);

  // Global round timer
  useEffect(() => {
    if (loading || finished || mode === "gauntlet") return;
    const isCountDown = mode === "sprint" || mode === "type" || (mode === "match" && tierCfg.matchTimeLimit > 0);
    const id = setInterval(() => {
      setSeconds((s) => {
        if (!isCountDown) return s + 1;
        if (s <= 1) {
          const won = mode === "sprint" ? score >= tierCfg.targetScoreSprint : mode === "type" ? correct >= tierCfg.targetCorrectType : false;
          finalizeRound({
            won,
            finalCorrect: correct,
            finalTotal: Math.max(1, correct + mistakes),
            finalScore: score,
            finalMaxStreak: maxStreak,
            finalMistakes: mistakes,
          });
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [loading, finished, mode, tierCfg, score, correct, mistakes, maxStreak, finalizeRound]);

  // Per-question countdown timer (Tiers 2–5)
  useEffect(() => {
    if (loading || finished || tierCfg.questionTimeLimit <= 0) return;
    const activeChoice = (mode === "sprint" || mode === "gauntlet") && !answered && Boolean(current);
    const activeQuizQ = mode === "quiz10" && quizChoice === null && quizIndex < quizList.length;
    if (!activeChoice && !activeQuizQ) return;

    const id = setInterval(() => {
      setQTimer((t) => {
        if (t <= 1) {
          if (activeQuizQ) {
            const q = quizList[quizIndex];
            if (q) {
              setQuizChoice(-1);
              setMistakes((m) => m + 1);
              setStreak(0);
              setFeedback(`Hết giờ câu này! Đáp án: ${q.options[q.correctIndex]}`);
            }
          } else if (activeChoice && current) {
            setAnswered(true);
            setMistakes((m) => m + 1);
            setStreak(0);
            setOptions((os) => os.map((o) => (o.isCorrect ? { ...o, state: "correct" } : o)));
            if (mode === "gauntlet") {
              const nl = lives - 1;
              setLives(nl);
              setFeedback(nl > 0 ? `Hết giờ! Mất 1 mạng (còn ${nl}/${tierCfg.gauntletLives}).` : "Hết giờ & hết mạng!");
              if (nl <= 0) {
                setTimeout(
                  () =>
                    finalizeRound({
                      won: correct >= tierCfg.targetCorrectGauntlet,
                      finalCorrect: correct,
                      finalTotal: Math.max(1, correct + mistakes + 1),
                      finalScore: score,
                      finalMaxStreak: maxStreak,
                      finalMistakes: mistakes + 1,
                    }),
                  500
                );
                return 0;
              }
            } else {
              setFeedback(`Hết giờ câu này! Đáp án: ${effectiveReverse ? current.prompt : current.answer}`);
            }
            setTimeout(() => loadQuestion(queue, pool, mode, 0), 600);
          }
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [loading, finished, tierCfg, mode, answered, current, quizChoice, quizIndex, quizList, lives, correct, mistakes, score, maxStreak, effectiveReverse, queue, pool, loadQuestion, finalizeRound]);

  const record = useCallback(
    (pair: GamePair, isCorrect: boolean) => {
      api.recordWeakness({
        topic: activeTopic, itemId: pair.id, prompt: pair.prompt, hint: pair.hint,
        answer: pair.answer, level: activeTopic === "kana" ? "" : activeLevel, isCorrect,
      }).catch(() => {});
    },
    [activeTopic, activeLevel]
  );

  function clickMatchCard(card: MatchCard) {
    if (finished || card.state === "matched") return;
    if (selectedKey === card.key) {
      setSelectedKey(null);
      setMatchCards((cs) => cs.map((c) => (c.key === card.key ? { ...c, state: "idle" } : c)));
      return;
    }
    const prev = matchCards.find((c) => c.key === selectedKey);
    if (!prev || prev.isJp === card.isJp) {
      setSelectedKey(card.key);
      setMatchCards((cs) => cs.map((c) => (c.state === "matched" ? c : c.key === card.key ? { ...c, state: "selected" } : { ...c, state: "idle" })));
      return;
    }
    setSelectedKey(null);
    if (prev.pair.id === card.pair.id) {
      record(card.pair, true);
      const ns = streak + 1;
      const nMax = Math.max(maxStreak, ns);
      const nc = correct + 1;
      setStreak(ns);
      setMaxStreak(nMax);
      setCorrect(nc);
      if (ns === 4 || ns === 8) playComboChime(ns);
      setFeedback(ns >= 3 ? `Chính xác! Chuỗi ×${ns}.` : "Chính xác!");
      setMatchCards((cs) => cs.map((c) => (c.pair.id === card.pair.id ? { ...c, state: "matched" } : c)));

      const totalPairs = matchCards.length / 2;
      if (nc >= totalPairs) {
        finalizeRound({ won: true, finalCorrect: nc, finalTotal: totalPairs, finalScore: nc * 15, finalMaxStreak: nMax, finalMistakes: mistakes });
      }
    } else {
      record(prev.pair, false);
      record(card.pair, false);
      setMistakes((m) => m + 1);
      setStreak(0);
      setFeedback("Chưa khớp — thử cặp khác nhé.");
      setMatchCards((cs) => cs.map((c) => (c.key === prev.key || c.key === card.key ? { ...c, state: "wrong" } : c)));
      setTimeout(() => setMatchCards((cs) => cs.map((c) => (c.state === "wrong" ? { ...c, state: "idle" } : c))), 460);
    }
  }

  const answerChoice = useCallback(
    (idx: number) => {
      if (answered || finished || !current || idx < 0 || idx >= options.length) return;
      setAnswered(true);
      const chosen = options[idx];
      const right = options.find((o) => o.isCorrect)!;
      if (chosen.isCorrect) {
        record(current, true);
        const ns = streak + 1;
        const nMax = Math.max(maxStreak, ns);
        const nc = correct + 1;
        const stage = getEscalationStage(ns);
        const pts = Math.round((10 + Math.min(ns - 1, 6) * 4) * stage.multiplier);
        const nScore = score + pts;

        setStreak(ns);
        setMaxStreak(nMax);
        setCorrect(nc);
        setScore(nScore);
        if (ns === 3 || ns === 6 || ns === 9) playComboChime(ns);
        setFeedback(`Đúng! +${pts} điểm (${stage.label} · chuỗi ×${ns}).`);
        setOptions((os) => os.map((o, i) => (i === idx ? { ...o, state: "correct" } : o)));

        if (mode === "gauntlet" && nc >= tierCfg.targetCorrectGauntlet) {
          setTimeout(() => finalizeRound({ won: true, finalCorrect: nc, finalTotal: nc + mistakes, finalScore: nScore, finalMaxStreak: nMax, finalMistakes: mistakes }), 320);
          return;
        }
        setTimeout(() => loadQuestion(queue, pool, mode, ns), 270);
      } else {
        record(current, false);
        const nm = mistakes + 1;
        setMistakes(nm);
        setStreak(0);
        setOptions((os) => os.map((o, i) => (i === idx ? { ...o, state: "wrong" } : o.isCorrect ? { ...o, state: "correct" } : o)));
        const requeued = [...queue];
        requeued.splice(Math.min(3, requeued.length), 0, current);
        if (mode === "gauntlet") {
          const nl = lives - 1;
          setLives(nl);
          setFeedback(nl > 0 ? `Mất 1 mạng (còn ${nl}/${tierCfg.gauntletLives}) — đáp án: ${effectiveReverse ? right.pair.prompt : right.pair.answer}` : "Hết mạng!");
          if (nl <= 0) {
            setTimeout(() => finalizeRound({ won: correct >= tierCfg.targetCorrectGauntlet, finalCorrect: correct, finalTotal: Math.max(1, correct + nm), finalScore: score, finalMaxStreak: maxStreak, finalMistakes: nm }), 520);
            return;
          }
        } else {
          setFeedback(`Chưa đúng — đáp án: ${effectiveReverse ? right.pair.prompt : right.pair.answer}`);
        }
        setTimeout(() => loadQuestion(requeued, pool, mode, 0), 650);
      }
    },
    [answered, finished, current, options, record, streak, maxStreak, correct, score, mistakes, queue, pool, mode, lives, tierCfg, effectiveReverse, loadQuestion, finalizeRound]
  );

  const answerQuiz10 = useCallback(
    (idx: number) => {
      const q = quizList[quizIndex];
      if (!q || quizChoice !== null || finished) return;
      setQuizChoice(idx);
      const ok = idx === q.correctIndex;
      api.recordWeakness({
        topic: activeTopic, itemId: q.id, prompt: q.word, hint: q.reading,
        answer: q.meaningVi, level: q.level || activeLevel, isCorrect: ok,
      }).catch(() => {});
      if (ok) {
        const ns = streak + 1;
        setStreak(ns);
        setMaxStreak((m) => Math.max(m, ns));
        setCorrect((c) => c + 1);
        if (ns === 4 || ns === 8) playComboChime(ns);
        setFeedback(`Chính xác! Chuỗi ×${ns}.`);
      } else {
        setMistakes((m) => m + 1);
        setStreak(0);
        setFeedback(`Chưa đúng — đáp án: ${q.options[q.correctIndex]}`);
      }
    },
    [quizList, quizIndex, quizChoice, finished, activeTopic, activeLevel, streak]
  );

  const nextQuiz10 = useCallback(() => {
    if (quizIndex + 1 >= quizList.length) {
      if (activeLevel) api.recordQuizAttempt(activeLevel, correct, quizList.length).catch(() => {});
      const pct = Math.round((correct * 100) / Math.max(1, quizList.length));
      finalizeRound({
        won: pct >= tierCfg.quizPassPercent,
        finalCorrect: correct,
        finalTotal: quizList.length,
        finalScore: correct * 10,
        finalMaxStreak: maxStreak,
        finalMistakes: mistakes,
      });
    } else {
      setQuizIndex((i) => i + 1);
      setQuizChoice(null);
      setQTimer(tierCfg.questionTimeLimit);
      setFeedback("Chọn đáp án đúng (phím 1–4).");
    }
  }, [quizIndex, quizList.length, activeLevel, correct, tierCfg, maxStreak, mistakes, finalizeRound]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (celebration) return;
      if (finished && e.key === "Enter") { startRound(); return; }
      if (mode === "quiz10") {
        if (quizChoice !== null && e.key === "Enter") { nextQuiz10(); return; }
        if (["1", "2", "3", "4"].includes(e.key)) answerQuiz10(Number(e.key) - 1);
        return;
      }
      if ((mode === "sprint" || mode === "gauntlet") && ["1", "2", "3", "4"].includes(e.key)) {
        answerChoice(Number(e.key) - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, finished, celebration, quizChoice, answerChoice, answerQuiz10, nextQuiz10, startRound]);

  function onTypeChange(val: string) {
    setTyped(val);
    if (!current || typeFlash !== "idle") return;
    if (matchesTypedInput(val, current)) {
      record(current, true);
      const ns = streak + 1;
      setStreak(ns);
      setMaxStreak((m) => Math.max(m, ns));
      setCorrect((c) => c + 1);
      if (ns === 5 || ns === 10) playComboChime(ns);
      setTypeFlash("ok");
      setFeedback(ns >= 3 ? `Chuẩn xác! Chuỗi ×${ns}.` : "Chuẩn xác!");
      setTimeout(() => loadQuestion(queue, pool, "type", ns), 220);
    }
  }

  function skipTyped() {
    if (!current) return;
    record(current, false);
    setMistakes((m) => m + 1);
    setStreak(0);
    setTypeFlash("err");
    setRevealed(`Đáp án: ${current.primaryInput}`);
    const requeued = [...queue];
    requeued.splice(Math.min(3, requeued.length), 0, current);
    setTimeout(() => loadQuestion(requeued, pool, "type", 0), 750);
  }

  const activeQuiz = quizList[quizIndex];
  const hideQuizReading = tierCfg.hideReadingInQuiz || (tier === 2 && quizIndex >= 5);
  const hidePromptHint = tierCfg.hideHint || escalation.level >= 2;
  const qTimerPct = tierCfg.questionTimeLimit > 0 ? Math.max(0, Math.round((qTimer * 100) / tierCfg.questionTimeLimit)) : 0;

  const modeShortLabel =
    mode === "match"
      ? "Ghép cặp"
      : mode === "sprint"
        ? "Phản xạ"
        : mode === "type"
          ? "Gõ nhanh"
          : mode === "gauntlet"
            ? "Sinh tồn"
            : "Kiểm tra 10";

  return (
    <div>
      {/* MOBILE AUTO-HIDING TOPBAR CONTEXT PICKER (when on full GamePage, not inside modal) */}
      {!customSession && (
        <MobileContextPicker
          icon="game"
          label={`${modeShortLabel} · ${level} · C${tier}`}
          sheetTitle="Cài đặt Võ đường Dojo"
        >
          {(close) => (
            <div className="mobile-picker-body">
              <div className="mobile-picker-section">
                <div className="mobile-picker-label">Chế độ chơi</div>
                <div className="mobile-picker-chips">
                  {(
                    [
                      ["match", "Ghép cặp"],
                      ["sprint", "Phản xạ"],
                      ["type", "Gõ nhanh"],
                      ["gauntlet", "Sinh tồn"],
                      ["quiz10", "Kiểm tra 10"],
                    ] as const
                  ).map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      className={`mobile-picker-chip ${mode === id ? "active" : ""}`}
                      onClick={() => { setMode(id); close(); }}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {mode !== "quiz10" && (
                <div className="mobile-picker-section">
                  <div className="mobile-picker-label">Chủ đề</div>
                  <div className="mobile-picker-chips">
                    {(
                      [
                        ["vocabulary", "Từ vựng"],
                        ["kanji", "Kanji"],
                        ["kana", "Kana"],
                      ] as const
                    ).map(([id, lbl]) => (
                      <button
                        key={id}
                        type="button"
                        className={`mobile-picker-chip ${topic === id ? "active" : ""}`}
                        onClick={() => { setTopic(id); close(); }}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(mode === "quiz10" || topic !== "kana") && (
                <div className="mobile-picker-section">
                  <div className="mobile-picker-label">Cấp độ JLPT</div>
                  <div className="mobile-picker-chips">
                    {["N5", "N4", "N3", "N2", "N1"].map((lv) => (
                      <button
                        key={lv}
                        type="button"
                        className={`mobile-picker-chip ${level === lv ? "active" : ""}`}
                        onClick={() => { setLevel(lv); close(); }}
                      >
                        {lv}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="mobile-picker-section">
                <div className="mobile-picker-label">Cấp độ khó</div>
                <div className="mobile-picker-chips">
                  {DIFFICULTY_TIERS.map((t) => {
                    const unlocked = t.tier <= dojo.unlockedTier;
                    const cleared = t.tier <= dojo.maxTierCleared;
                    return (
                      <button
                        key={t.code}
                        type="button"
                        disabled={!unlocked}
                        className={`mobile-picker-chip ${tier === t.tier ? "active" : ""}`}
                        onClick={() => {
                          if (unlocked) { setTier(t.tier); close(); }
                        }}
                      >
                        Cấp {t.tier}{cleared ? " ✓" : !unlocked ? " 🔒" : ""}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mobile-picker-chips">
                <button type="button" className={`mobile-picker-chip ${showMilestones ? "active" : ""}`} onClick={() => { setShowMilestones((v) => !v); close(); }}>
                  ★ Mốc ({dojo.completedMilestones.length}/{MILESTONES.length})
                </button>
                {mode !== "quiz10" && (
                  <button type="button" className={`mobile-picker-chip ${weakOnly ? "active" : ""}`} onClick={() => { setWeakOnly((v) => !v); close(); }}>
                    Điểm yếu{weakCount > 0 ? ` (${weakCount})` : ""}
                  </button>
                )}
                {(mode === "sprint" || mode === "gauntlet") && (
                  <button type="button" className={`mobile-picker-chip ${reverse ? "active" : ""}`} onClick={() => { setReverse((v) => !v); close(); }}>
                    Việt → Nhật
                  </button>
                )}
              </div>
            </div>
          )}
        </MobileContextPicker>
      )}

      {/* MOBILE SLIM BAR: full-page only needs Rank + New Round; modal keeps compact selects */}
      {customSession ? (
        <div className="mobile-only game-mobile-bar">
          <div className="game-mobile-selects">
            <select
              className="mobile-mini-select"
              value={mode}
              aria-label="Chọn chế độ chơi"
              onChange={(e) => setMode(e.target.value as GameMode)}
            >
              <option value="match">Ghép cặp</option>
              <option value="sprint">Phản xạ</option>
              <option value="type">Gõ nhanh</option>
              <option value="gauntlet">Sinh tồn</option>
              <option value="quiz10">Kiểm tra ({Math.min(10, customSession.pairs.length)})</option>
            </select>
            <select
              className="mobile-mini-select mobile-mini-select--xs"
              value={tier}
              aria-label="Chọn cấp độ khó"
              onChange={(e) => {
                const nextTier = Number(e.target.value);
                if (nextTier <= dojo.unlockedTier) setTier(nextTier);
              }}
            >
              {DIFFICULTY_TIERS.map((t) => {
                const unlocked = t.tier <= dojo.unlockedTier;
                const cleared = t.tier <= dojo.maxTierCleared;
                return (
                  <option key={t.code} value={t.tier} disabled={!unlocked}>
                    Cấp {t.tier}{cleared ? " ✓" : !unlocked ? " 🔒" : ""}
                  </option>
                );
              })}
            </select>
            <button type="button" className="btn btn-primary btn-compact" style={{ minHeight: 34, padding: "0 10px", fontSize: 12.5 }} onClick={startRound}>
              ↻ Mới
            </button>
            {onCloseModal && (
              <button type="button" className="modal-close-btn" style={{ width: 32, height: 32 }} title="Thoát" aria-label="Thoát trò chơi" onClick={onCloseModal}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="mobile-only mobile-vocab-strip">
          <div className="dojo-rank-pill" style={{ padding: "3px 9px 3px 5px", gap: 5 }}>
            <span className="jp dojo-rank-seal" style={{ fontSize: 10.5, padding: "1px 5px" }}>{rank.kanji}</span>
            <span style={{ fontSize: 12, color: "var(--accent-text)", fontWeight: 800 }}>{dojo.xp} XP</span>
          </div>
          <div className="mobile-vocab-strip-actions">
            <button
              type="button"
              className={`icon-btn icon-btn--sm ${showMilestones ? "active" : ""}`}
              title="Mốc hoàn thành"
              aria-label="Mốc hoàn thành"
              onClick={() => setShowMilestones((v) => !v)}
            >
              ★
            </button>
            <button type="button" className="btn btn-primary btn-compact" style={{ minHeight: 32, padding: "0 11px", fontSize: 12.5 }} onClick={startRound}>
              ↻ Ván mới
            </button>
          </div>
        </div>
      )}

      {/* DESKTOP CONTROLS (unchanged on > 640px) */}
      <div className="desktop-only">
        {/* Header + Dojo Rank + Milestones toggle */}
        <div style={{ display: "flex", gap: 10, marginBottom: 12, flexWrap: "wrap", alignItems: "center" }}>
          {customSession && <span className="hanko-chip">{customSession.badge}</span>}
          <h1 className="page-title" style={{ fontSize: customSession ? 19 : 22 }}>
            {customSession ? customSession.title : "Trò chơi & Kiểm tra"}
          </h1>

          <div className="dojo-rank-pill" title={`Tổng XP Võ đường: ${dojo.xp}`}>
            <span className="jp dojo-rank-seal">{rank.kanji}</span>
            <span style={{ fontWeight: 700, fontSize: 12.5 }}>{rank.title}</span>
            <span style={{ fontSize: 11.5, color: "var(--accent-text)", fontWeight: 800 }}>{dojo.xp} XP</span>
          </div>

          <button type="button" className={`chip ${showMilestones ? "active" : ""}`} onClick={() => setShowMilestones((v) => !v)}>
            ★ Mốc hoàn thành ({dojo.completedMilestones.length}/{MILESTONES.length})
          </button>

          <button className="btn btn-primary btn-compact" onClick={startRound}>Ván mới →</button>
          {onCloseModal ? (
            <button type="button" className="modal-close-btn" style={{ marginLeft: "auto" }} title="Thoát trò chơi (Esc)" aria-label="Thoát trò chơi" onClick={onCloseModal}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          ) : (
            expandedActions && <div style={{ marginLeft: "auto" }}>{expandedActions}</div>
          )}
        </div>
      </div>

      {showMilestones && <MilestoneDrawer dojo={dojo} rank={rank} />}

      <div className="desktop-only">
        {/* Progressive 5-Tier Difficulty Ladder */}
        <div className="tier-ladder-bar" role="group" aria-label="Chọn cấp độ khó tăng dần">
          {DIFFICULTY_TIERS.map((t) => {
            const isUnlocked = t.tier <= dojo.unlockedTier;
            const isCleared = t.tier <= dojo.maxTierCleared;
            const isSelected = tier === t.tier;
            return (
              <button
                key={t.code}
                type="button"
                className={`tier-pill ${isSelected ? "active" : ""} ${isCleared ? "cleared" : ""} ${!isUnlocked ? "locked" : ""}`}
                title={isUnlocked ? t.tagline : `Thắng 1 ván ở Cấp ${t.tier - 1} để mở khóa ${t.name}`}
                onClick={() => {
                  if (isUnlocked) setTier(t.tier);
                  else setFeedback(`Hoàn thành mốc ở Cấp ${t.tier - 1} để mở khóa ${t.name}!`);
                }}
              >
                <span className="jp tier-pill-kanji">{t.kanji}</span>
                <span className="tier-pill-label">Cấp {t.tier}</span>
                {isCleared ? <span className="tier-pill-state" aria-label="Đã chinh phục">✓</span> : !isUnlocked ? <span className="tier-pill-state" aria-label="Chưa mở khóa">🔒</span> : null}
              </button>
            );
          })}
          <div className="tier-goal-caption">
            <strong>Mốc {tierCfg.name}:</strong> {modeGoalText} · <span style={{ color: "var(--accent-text)", fontWeight: 700 }}>XP ×{tierCfg.xpMultiplier}</span>
          </div>
        </div>

        {/* Mode + Toggles */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
          <div className="chip-row">
            {(["match", "sprint", "type", "gauntlet", "quiz10"] as GameMode[]).map((m) => (
              <button key={m} className={`chip ${mode === m ? "active" : ""}`} onClick={() => setMode(m)}>
                {m === "match" ? "Ghép cặp" : m === "sprint" ? "Phản xạ" : m === "type" ? "Gõ nhanh" : m === "gauntlet" ? "Sinh tồn" : customSession ? `Kiểm tra (${Math.min(10, customSession.pairs.length)} câu)` : "Kiểm tra 10 câu"}
              </button>
            ))}
          </div>
          {mode !== "quiz10" && (
            <div className="chip-row">
              {!customSession && (
                <button type="button" className={`chip ${weakOnly ? "active" : ""}`} aria-pressed={weakOnly} onClick={() => setWeakOnly((v) => !v)}>
                  Ưu tiên điểm yếu{weakCount > 0 ? ` (${weakCount})` : ""}
                </button>
              )}
              {(mode === "sprint" || mode === "gauntlet") && (
                <button type="button" className={`chip ${reverse ? "active" : ""}`} aria-pressed={reverse} onClick={() => setReverse((v) => !v)}>
                  Việt → Nhật
                </button>
              )}
            </div>
          )}
        </div>

        {/* Topic + Level or Active Study Session Banner */}
        {customSession ? (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="badge badge-danger">Dữ liệu từ phần đang học</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: "var(--secondary)" }}>{customSession.title}</span>
            </div>
            <span className="badge badge-info">{customSession.pairs.length} mục luyện tập</span>
          </div>
        ) : (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
            {mode !== "quiz10" ? (
              <div className="chip-row">
                {(["vocabulary", "kanji", "kana"] as GameTopic[]).map((t) => (
                  <button key={t} className={`chip ${topic === t ? "active" : ""}`} onClick={() => setTopic(t)}>
                    {t === "vocabulary" ? "Từ vựng" : t === "kanji" ? "Kanji" : "Bảng chữ cái"}
                  </button>
                ))}
              </div>
            ) : (
              <span className="badge badge-info">Kiểm tra JLPT · Khó dần theo cấp & câu hỏi</span>
            )}
            {(mode === "quiz10" || topic !== "kana") && (
              <div className="chip-row">
                {["N5", "N4", "N3", "N2", "N1"].map((lv) => (
                  <button key={lv} className={`chip ${level === lv ? "active" : ""}`} onClick={() => setLevel(lv)}>{lv}</button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Live HUD */}
      <div className="card game-hud-card" style={{ padding: "10px 16px", marginBottom: 14 }}>
        <div className="game-hud-row">
          <div className="game-hud-metrics">
            <div>
              <span className="eyebrow" style={{ marginRight: 5 }}>{mode === "match" ? "GHÉP" : mode === "sprint" ? "ĐIỂM" : mode === "quiz10" ? "CÂU" : "ĐÚNG"}</span>
              <strong style={{ fontSize: 17, color: "var(--accent-text)" }}>
                {mode === "match" ? `${correct}/${matchCards.length / 2}` : mode === "sprint" ? `${score}/${tierCfg.targetScoreSprint}` : mode === "quiz10" ? `${Math.min(quizIndex + 1, quizList.length)}/${quizList.length}` : mode === "gauntlet" ? `${correct}/${tierCfg.targetCorrectGauntlet}` : `${correct}/${tierCfg.targetCorrectType}`}
              </strong>
            </div>
            <div>
              <span className="eyebrow" style={{ marginRight: 5 }}>{mode === "quiz10" ? "ĐÚNG" : "CHUỖI"}</span>
              <strong style={{ fontSize: 17, color: "var(--success)" }}>{mode === "quiz10" ? correct : streak > 0 ? `×${streak}` : "0"}</strong>
            </div>
            <div>
              <span className="eyebrow" style={{ marginRight: 5 }}>{mode === "gauntlet" ? "MẠNG" : "GIỜ"}</span>
              <strong style={{ fontSize: 17, color: "var(--info)" }}>
                {mode === "gauntlet" ? `${"♥".repeat(Math.max(0, lives))}${"♡".repeat(Math.max(0, tierCfg.gauntletLives - lives))}` : formatClock(seconds)}
              </strong>
            </div>
            {mode !== "match" && <span className={`escalation-badge escalation-badge--${escalation.tone}`}>{escalation.label}</span>}
          </div>
          <span className="game-hud-feedback desktop-only">{feedback}</span>
        </div>

        {!loading && !finished && tierCfg.questionTimeLimit > 0 && (mode === "sprint" || mode === "gauntlet" || mode === "quiz10") && (
          <div className="q-timer-track" style={{ marginTop: 8 }}>
            <div className={`q-timer-fill ${qTimer <= 3 ? "danger" : qTimer <= Math.ceil(tierCfg.questionTimeLimit / 2) ? "warn" : ""}`} style={{ width: `${qTimerPct}%` }} />
          </div>
        )}
      </div>

      {/* Play Area */}
      {loading ? (
        <div className="card" style={{ textAlign: "center", padding: 48 }}>Đang chuẩn bị câu hỏi {tierCfg.name}…</div>
      ) : finished ? (
        <div
          className="card"
          style={{
            textAlign: "center",
            padding: 36,
            background: lastOutcome?.won ? "var(--success-soft)" : "var(--surface)",
            borderColor: lastOutcome?.won ? "var(--success)" : "var(--accent)",
          }}
        >
          <span className={`badge ${lastOutcome?.won ? "badge-success" : "badge-warn"}`}>
            {lastOutcome?.won ? `✓ ĐẠT MỐC ${tierCfg.name.toUpperCase()}` : `CHƯA ĐẠT MỐC ${tierCfg.name.toUpperCase()}`}
          </span>
          <h2 style={{ margin: "10px 0 6px" }}>
            {mode === "match"
              ? lastOutcome?.won ? `Ghép xong ${effectiveMatchPairs} cặp!` : "Hết thời gian ghép cặp"
              : mode === "sprint"
                ? `Đạt ${score} / ${tierCfg.targetScoreSprint} điểm`
                : mode === "quiz10"
                  ? `Đạt ${correct}/${quizList.length} câu (${Math.round((correct / Math.max(1, quizList.length)) * 100)}%)`
                  : `Đúng ${correct} câu`}
          </h2>
          <p className="page-sub">
            Chuỗi tối đa ×{maxStreak} · Nhầm {mistakes} lần · +{lastOutcome?.xpEarned ?? 0} XP · Mục tiêu: {lastOutcome?.goalText}
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 18 }}>
            <button className="btn btn-primary" onClick={startRound}>Chơi lại {tierCfg.name} →</button>
            {lastOutcome?.won && tier < dojo.unlockedTier && (
              <button className="btn btn-secondary" onClick={() => setTier(tier + 1)}>
                Lên Cấp {tier + 1} · {getTierConfig(tier + 1).name.split("·")[1]?.trim()} →
              </button>
            )}
          </div>
        </div>
      ) : mode === "quiz10" && activeQuiz ? (
        <Quiz10Stage
          question={activeQuiz}
          index={quizIndex}
          total={quizList.length}
          choice={quizChoice}
          tier={tier}
          tierName={tierCfg.name}
          hideReading={hideQuizReading}
          questionTimeLimit={tierCfg.questionTimeLimit}
          qTimer={qTimer}
          onAnswer={answerQuiz10}
          onNext={nextQuiz10}
        />
      ) : mode === "match" ? (
        <MatchBoard cards={matchCards} hideHint={tierCfg.hideHint} onCardClick={clickMatchCard} />
      ) : mode === "type" && current ? (
        <TypeStage
          current={current}
          topic={activeTopic}
          tierName={tierCfg.name}
          typed={typed}
          revealed={revealed}
          typeFlash={typeFlash}
          inputRef={typeInputRef}
          onChange={onTypeChange}
          onSkip={skipTyped}
        />
      ) : current ? (
        <ChoiceStage
          current={current}
          options={options}
          answered={answered}
          isAudioRound={isAudioRound}
          effectiveReverse={effectiveReverse}
          hidePromptHint={hidePromptHint}
          questionTimeLimit={tierCfg.questionTimeLimit}
          qTimer={qTimer}
          onAnswer={answerChoice}
        />
      ) : null}

      <CelebrationOverlay payload={celebration} onClose={() => setCelebration(null)} />
    </div>
  );
}
