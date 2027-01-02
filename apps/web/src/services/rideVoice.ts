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

export const vibrate = (pattern: number[]) => {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern);
};
