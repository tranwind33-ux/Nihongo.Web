let globalSpeechRate = 0.92;

export function setSpeechRate(rate: number) {
  globalSpeechRate = Math.max(0.5, Math.min(1.5, rate));
}

/** Web Speech API helper for natural Japanese pronunciation with active state callbacks. */
export function speakJa(text: string, onStart?: () => void, onEnd?: () => void, rateOverride?: number) {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || !text.trim()) {
    onEnd?.();
    return;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "ja-JP";
  utterance.rate = rateOverride !== undefined ? Math.max(0.5, Math.min(1.5, rateOverride)) : globalSpeechRate;

  const voices = window.speechSynthesis.getVoices();
  const jaVoice =
    voices.find((v) => v.lang === "ja-JP" && /haruka|nanami|kyoko|google/i.test(v.name)) ??
    voices.find((v) => v.lang.toLowerCase().startsWith("ja"));
  if (jaVoice) utterance.voice = jaVoice;

  utterance.onstart = () => onStart?.();
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();

  onStart?.();
  window.speechSynthesis.speak(utterance);
}

export function stopSpeaking() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}
