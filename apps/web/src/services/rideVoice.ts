import type { TurnKind } from '@bce/shared';

/** Speech and vibration of the device; both are missing on some of them, which is fine. */
const LANG = { cs: 'cs-CZ', en: 'en-GB' } as const;

/** False only when the device surely has no voice of the language (some list their voices late or never). */
export function canSpeak(lang: 'cs' | 'en'): boolean {
  if (typeof speechSynthesis === 'undefined') return false;
  const voices = speechSynthesis.getVoices();
  return !voices.length || voices.some((v) => v.lang.toLowerCase().startsWith(lang));
}

export function speak(text: string, lang: 'cs' | 'en') {
  if (!canSpeak(lang)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = LANG[lang];
  const voice = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang));
  if (voice) u.voice = voice;
  speechSynthesis.speak(u);
}

/** Phones allow speech only after a touch: called from the button that starts the ride. */
export function unlockSpeech() {
  if (typeof speechSynthesis === 'undefined') return;
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  speechSynthesis.speak(u);
}

export const stopSpeech = () => {
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
};

/** Two short pulses = left, one long = right, readable without looking or hearing. */
export function vibratePattern(kind: TurnKind | 'off', stage: 1 | 2): number[] {
  if (kind === 'off') return [100, 80, 100, 80, 100, 80, 100];
  if (stage === 1) return [80];
  if (/left/.test(kind)) return [150, 120, 150];
  return /right/.test(kind) ? [500] : [150];
}
export const vibrate = (pattern: number[]) => {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern);
};
