import { useEffect, useMemo, useState } from 'react';
import type { Item } from './types';

const words = new Intl.Segmenter(undefined, { granularity: 'word' });

// At 1×, allow 180 words per minute and a short pause to find the highlight.
export function readingTime(text: string, speed: number) {
  let count = 0;
  for (const word of words.segment(text)) {
    if (word.isWordLike) count += Math.max(1, word.segment.length / 12);
  }
  return Math.round(Math.max(2000, 700 + count * 60000 / 180) / speed);
}

const canSpeak = 'speechSynthesis' in window;
export function cancelSpeech() {
  if (canSpeak) speechSynthesis.cancel();
}

export function usePlayback(item: Item | null | undefined, canAdvance: boolean, advance: () => void) {
  const [state, setState] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [speed, setSpeed] = useState(1);
  const [aloud, setAloud] = useState(false);
  const [voice, setVoice] = useState('auto');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [error, setError] = useState('');
  const [speech, setSpeech] = useState<'silent' | 'speaking' | 'finished'>('silent');
  const paused = state === 'paused';
  const announcement = item?.announcement;
  const lang = item?.lang || document.documentElement.lang;
  const duration = useMemo(() => announcement && canAdvance ? readingTime(announcement, speed) : 0,
    [announcement, canAdvance, speed]);

  useEffect(() => {
    if (state !== 'playing') return;
    const pause = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      setState('paused');
    };
    window.addEventListener('keydown', pause);
    return () => window.removeEventListener('keydown', pause);
  }, [state]);

  useEffect(() => {
    if (!canSpeak) return;
    const update = () => setVoices(speechSynthesis.getVoices().filter(v => v.localService));
    update();
    speechSynthesis.addEventListener('voiceschanged', update);
    return () => speechSynthesis.removeEventListener('voiceschanged', update);
  }, []);

  // Starting auto-play while a manual announcement is in flight must not interrupt it.
  useEffect(() => {
    setError('');
    setSpeech('silent');
    if (!canSpeak || !aloud || !announcement || paused) return;
    const language = lang.toLowerCase();
    const chosen = voices.find(v => v.voiceURI === voice)
      ?? voices.find(v => v.lang.toLowerCase() === language)
      ?? voices.find(v => v.lang.toLowerCase().split('-')[0] === language.split('-')[0]);
    if (!chosen) {
      setError(voices.length ? 'No local voice matches this language. Choose a voice manually or read the preview.' :
        'No local voices are available. You can still read the preview.');
      return;
    }
    const utterance = new SpeechSynthesisUtterance(announcement);
    utterance.lang = lang;
    utterance.voice = chosen;
    utterance.rate = speed;
    utterance.onend = () => setSpeech('finished');
    utterance.onerror = event => {
      setSpeech('silent');
      if (!['interrupted', 'canceled'].includes(event.error)) setError('Playback failed. Try another local voice.');
    };
    setSpeech('speaking');
    speechSynthesis.speak(utterance);
    return () => {
      utterance.onend = null;
      utterance.onerror = null;
      cancelSpeech();
    };
  }, [aloud, paused, announcement, item?.id, lang, speed, voice, voices]);

  // Only schedule one move. Unrelated DOM snapshots must not restart the clock.
  useEffect(() => {
    if (state !== 'playing' || !canAdvance || !announcement || speech === 'speaking') return;
    const delay = speech === 'finished' ? 350 / speed : duration;
    const timer = window.setTimeout(advance, delay);
    return () => window.clearTimeout(timer);
  }, [state, canAdvance, announcement, item?.id, speed, speech, advance, duration]);

  return { state, setState, speed, setSpeed, duration, aloud, setAloud, voice, setVoice, voices, canSpeak, error };
}
