import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
} from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { stopSpeaking } from './speech';

export type Take = { uri: string; seconds: number };

const VOICE_RECORDING = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64_000 };
/** Shown in the chosen language through `t.audio`. */
export type RecorderError = 'permission' | 'start' | 'stop';

export function useRecorder() {
  const recorder = useAudioRecorder(VOICE_RECORDING);
  const startedAt = useRef<number | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [error, setError] = useState<RecorderError | null>(null);

  const start = useCallback(async (): Promise<boolean> => {
    setError(null);
    try {
      await stopSpeaking();
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setError('permission');
        return false;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      startedAt.current = Date.now();
      setIsRecording(true);
      return true;
    } catch {
      setError('start');
      return false;
    }
  }, [recorder]);

  const stop = useCallback(async (): Promise<Take | null> => {
    if (startedAt.current === null) return null;
    const seconds = (Date.now() - startedAt.current) / 1000;
    startedAt.current = null;
    setIsRecording(false);
    try {
      await recorder.stop();
      // iOS plays through the earpiece while recording is allowed.
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      return recorder.uri ? { uri: recorder.uri, seconds } : null;
    } catch {
      setError('stop');
      return null;
    }
  }, [recorder]);

  return { isRecording, error, start, stop };
}

export function usePlayback() {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const playingId = status.playing ? currentId : null;

  const toggle = useCallback(
    async (id: string, getUri: () => Promise<string | null>): Promise<boolean> => {
      if (playingId === id) {
        player.pause();
        return true;
      }
      await stopSpeaking();
      const uri = await getUri();
      if (uri === null) return false;
      player.replace({ uri });
      player.play();
      setCurrentId(id);
      return true;
    },
    [player, playingId],
  );

  return { playingId, toggle };
}

/** Seconds since `isRunning` turned true. */
export function useElapsed(isRunning: boolean): number {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!isRunning) return undefined;
    const startedAt = Date.now();
    setElapsed(0);
    const timer = setInterval(() => setElapsed((Date.now() - startedAt) / 1000), 250);
    return () => clearInterval(timer);
  }, [isRunning]);

  return isRunning ? elapsed : 0;
}
