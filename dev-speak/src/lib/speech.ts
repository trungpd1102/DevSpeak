import * as Speech from 'expo-speech';
import { useEffect, useState } from 'react';

type VoiceStatus = 'loading' | 'ready' | 'missing';

const VOICE_TIMEOUT_MS = 3000;
const NATURAL_VOICE = /natural|premium|enhanced|siri|google us|ava|samantha|aria|jenny|guy/i;

const isAmerican = (voice: Speech.Voice) => voice.language.replace('_', '-').toLowerCase() === 'en-us';

const voiceScore = (voice: Speech.Voice) =>
  Number(voice.quality === Speech.VoiceQuality.Enhanced) * 2 + Number(NATURAL_VOICE.test(voice.name));

/** A browser with no voices never answers, so the wait has a limit. */
const noVoices = () =>
  new Promise<Speech.Voice[]>((resolve) => {
    setTimeout(() => resolve([]), VOICE_TIMEOUT_MS);
  });

async function findAmericanVoice(): Promise<string | null> {
  const voices = await Promise.race([Speech.getAvailableVoicesAsync().catch(() => []), noVoices()]);
  const [best] = voices.filter(isAmerican).sort((a, b) => voiceScore(b) - voiceScore(a));
  return best?.identifier ?? null;
}

const americanVoice = findAmericanVoice();

export async function speak(text: string, speed: 'normal' | 'slow' = 'normal'): Promise<void> {
  const voice = await americanVoice;
  await Speech.stop();
  Speech.speak(text, {
    language: 'en-US',
    rate: speed === 'slow' ? 0.65 : 1,
    ...(voice ? { voice } : {}),
  });
}

export const stopSpeaking = (): Promise<void> => Speech.stop();

export function useVoiceStatus(): VoiceStatus {
  const [status, setStatus] = useState<VoiceStatus>('loading');

  useEffect(() => {
    const controller = new AbortController();
    americanVoice.then((voice) => {
      if (controller.signal.aborted) return;
      setStatus(voice ? 'ready' : 'missing');
    });
    return () => controller.abort();
  }, []);

  return status;
}
