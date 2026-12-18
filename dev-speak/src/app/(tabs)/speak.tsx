import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, layout, Notice, ProgressBar, Screen, Segments, T } from '../../components/ui';
import { SPEAKING_TOPICS, type SpeakingTopic } from '../../data/speaking';
import { formatDate, useT, type Dict } from '../../i18n';
import { useElapsed, usePlayback, useRecorder } from '../../lib/audio';
import { formatClock } from '../../lib/dates';
import { deleteRecordingFile, openRecordingFile, saveRecordingFile } from '../../lib/recordingFiles';
import { useStore, type Recording } from '../../lib/store';
import { FONT, SPACE } from '../../lib/theme';

type Mode = 'quick' | 'full';

const MODES: readonly Mode[] = ['quick', 'full'];

const ROUNDS: Record<Mode, number[]> = { quick: [120], full: [240, 180, 120] };

const MIN_TAKE_SECONDS = 3;
const RECENT_COUNT = 10;
const KEEP_AWAKE_TAG = 'speaking';

const topicTitle = (t: Dict, topicId: string) => SPEAKING_TOPICS.find(({ id }) => id === topicId)?.title ?? t.speak.oldTopic;

function useKeepAwakeWhile(isActive: boolean) {
  useEffect(() => {
    if (!isActive) return undefined;
    // Not every browser supports this. Recording still works without it.
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => undefined);
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
    };
  }, [isActive]);
}

function Prompt({ topic, activeQuestion }: { topic: SpeakingTopic; activeQuestion: number | null }) {
  return (
    <View style={layout.stack}>
      {topic.questions.map((question, index) => {
        const isActive = activeQuestion === null || activeQuestion === index;
        return (
          <T key={question} variant={activeQuestion === index ? 'heading' : 'body'} tone={isActive ? 'text' : 'muted'}>
            {`${index + 1}. ${question}`}
          </T>
        );
      })}
    </View>
  );
}

type RecordingRowProps = { recording: Recording; isBaseline: boolean; isPlaying: boolean; onPlay: () => void; onRemove: () => void };

function RecordingRow({ recording, isBaseline, isPlaying, onPlay, onRemove }: RecordingRowProps) {
  const t = useT();
  const [isConfirming, setIsConfirming] = useState(false);
  const date = formatDate(t, new Date(recording.at), { day: 'numeric', month: 'numeric', year: 'numeric' });
  const title = topicTitle(t, recording.topicId);
  const playAction = isPlaying ? t.common.stop : t.speak.playAgain;
  return (
    <Card tone={isBaseline ? 'tint' : 'card'}>
      <View>
        <T variant="label" tone={isBaseline ? 'onTint' : 'text'}>{isBaseline ? t.speak.baseline(title) : title}</T>
        <T variant="small" tone={isBaseline ? 'onTint' : 'muted'}>{t.speak.recordingInfo(date, formatClock(recording.seconds))}</T>
      </View>
      {isConfirming ? (
        <View style={layout.wrapRow}>
          <Button label={t.common.removeForever} kind="bad" onPress={onRemove} />
          <Button label={t.common.keep} kind="outline" onPress={() => setIsConfirming(false)} />
        </View>
      ) : (
        <View style={layout.wrapRow}>
          <Button
            label={playAction}
            icon={isPlaying ? 'pause' : 'play'}
            kind="outline"
            accessibilityLabel={t.speak.playLabel(playAction, date)}
            onPress={onPlay}
          />
          <Button label={t.common.remove} kind="quiet" accessibilityLabel={t.speak.removeLabel(date)} onPress={() => setIsConfirming(true)} />
        </View>
      )}
    </Card>
  );
}

function History() {
  const { recordings, removeRecording } = useStore();
  const playback = usePlayback();
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [baseline, ...later] = recordings;
  if (!baseline) return null;

  const visible = [baseline, ...later.slice(-RECENT_COUNT).reverse()];

  const play = async (id: string) => {
    const hasPlayed = await playback.toggle(id, () => openRecordingFile(id)).catch(() => false);
    setError(hasPlayed ? null : t.speak.missingFile);
  };

  const remove = async (id: string) => {
    await deleteRecordingFile(id).catch(() => undefined);
    removeRecording(id);
  };

  return (
    <View style={styles.history}>
      <T variant="heading">{t.speak.history}</T>
      {error ? <Notice>{error}</Notice> : null}
      {visible.map((recording) => (
        <RecordingRow
          key={recording.id}
          recording={recording}
          isBaseline={recording.id === baseline.id}
          isPlaying={playback.playingId === recording.id}
          onPlay={() => play(recording.id)}
          onRemove={() => remove(recording.id)}
        />
      ))}
    </View>
  );
}

export default function SpeakScreen() {
  const { addRecording, logPractice, recordings } = useStore();
  const recorder = useRecorder();
  const t = useT();
  const [mode, setMode] = useState<Mode>('quick');
  const [topicIndex, setTopicIndex] = useState(() => recordings.length % SPEAKING_TOPICS.length);
  const [round, setRound] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const isFinishing = useRef(false);

  const elapsed = useElapsed(recorder.isRecording);
  useKeepAwakeWhile(recorder.isRecording);

  const topic = SPEAKING_TOPICS[topicIndex];
  const rounds = ROUNDS[mode];
  const targetSeconds = rounds[round];
  const isBetweenRounds = round > 0 && !recorder.isRecording;

  const start = async () => {
    setMessage(null);
    setSaveError(null);
    await recorder.start();
  };

  const finishRound = async () => {
    const take = await recorder.stop();
    if (!take) return;
    if (take.seconds < MIN_TAKE_SECONDS) {
      setMessage(t.speak.tooShort);
      return;
    }

    const id = `rec-${Date.now()}`;
    try {
      await saveRecordingFile(id, take.uri);
      addRecording({ id, topicId: topic.id, at: new Date().toISOString(), seconds: take.seconds, targetSeconds });
    } catch {
      setSaveError(t.speak.saveError);
    }
    logPractice('speakSec', take.seconds);

    const hasNextRound = round + 1 < rounds.length;
    setRound(hasNextRound ? round + 1 : 0);
    setMessage(hasNextRound ? null : t.speak.finished);
  };

  const finish = async () => {
    if (isFinishing.current) return;
    isFinishing.current = true;
    await finishRound();
    isFinishing.current = false;
  };

  const onTimeUp = useEffectEvent(finish);
  const isTimeUp = recorder.isRecording && elapsed >= targetSeconds;
  useEffect(() => {
    if (isTimeUp) onTimeUp();
  }, [isTimeUp]);

  const modeOptions = MODES.map((value) => ({ value, label: t.speak.modes[value] }));
  const recorderError = recorder.error ? t.audio[recorder.error] : null;

  const changeMode = (value: Mode) => {
    setMode(value);
    setRound(0);
  };

  if (recorder.isRecording) {
    const activeQuestion = Math.min(2, Math.floor((elapsed / targetSeconds) * 3));
    return (
      <Screen>
        <T variant="label" tone="bad" center>{rounds.length > 1 ? t.speak.recordingRound(round + 1, rounds.length) : t.speak.recording}</T>
        <T style={styles.clock} center accessibilityRole="timer">{formatClock(targetSeconds - elapsed)}</T>
        <ProgressBar value={elapsed / targetSeconds} label={t.speak.timeSpoken} />
        <Card>
          <T variant="label" tone="primaryText">{topic.title}</T>
          <Prompt topic={topic} activeQuestion={activeQuestion} />
        </Card>
        <Button label={t.speak.stopAndSave} icon="square" kind="accent" onPress={finish} />
      </Screen>
    );
  }

  return (
    <Screen>
      <T variant="title">{t.speak.title}</T>
      {isBetweenRounds ? (
        <Card tone="tint">
          <T variant="heading" tone="onTint">{t.speak.roundTitle(round + 1, targetSeconds / 60)}</T>
          <T tone="onTint">{t.speak.roundBody}</T>
        </Card>
      ) : (
        <View style={layout.stack}>
          <Segments label={t.speak.modeLabel} options={modeOptions} value={mode} onChange={changeMode} />
          <T variant="small" tone="muted">{t.speak.modeHints[mode]}</T>
        </View>
      )}
      {message ? <T tone="good" accessibilityLiveRegion="polite">{message}</T> : null}
      {recorderError ?? saveError ? <Notice>{recorderError ?? saveError ?? ''}</Notice> : null}
      <Card>
        <View>
          <T variant="heading">{topic.title}</T>
          <T variant="small" tone="muted">{topic.vi}</T>
        </View>
        <Prompt topic={topic} activeQuestion={null} />
        <View>
          <T variant="label" tone="primaryText">{t.speak.starters}</T>
          {topic.starters.map((starter) => <T key={starter} tone="muted">{starter}</T>)}
        </View>
        <Button label={t.speak.recordFor(targetSeconds / 60)} icon="mic" kind="accent" onPress={start} />
        {isBetweenRounds ? (
          <Button label={t.speak.stopHere} kind="quiet" onPress={() => setRound(0)} />
        ) : (
          <Button label={t.speak.changeTopic} icon="refresh-cw" kind="quiet" onPress={() => setTopicIndex((topicIndex + 1) % SPEAKING_TOPICS.length)} />
        )}
      </Card>
      <History />
    </Screen>
  );
}

const styles = StyleSheet.create({
  clock: { fontFamily: FONT.heavy, fontSize: 64, lineHeight: 80, fontVariant: ['tabular-nums'] },
  history: { gap: SPACE.md, marginTop: SPACE.sm },
});
