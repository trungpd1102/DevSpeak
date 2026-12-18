import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Rating } from 'ts-fsrs';
import type { CardItem } from '../../data/cards';
import { formatInterval, useLang, useT, type Dict } from '../../i18n';
import { usePlayback, useRecorder, type Take } from '../../lib/audio';
import { speak } from '../../lib/speech';
import { gradeOptions, type GradeOption, type StoredCard } from '../../lib/srs';
import { SPACE, useColors } from '../../lib/theme';
import { Button, Card, layout, Notice, RoundButton, T } from '../ui';
import { Footer, StepLayout } from './StepLayout';
import { VoiceWave, WAVE_BARS } from './VoiceWave';

const GRADE_KEYS: Record<number, keyof Dict['cards']['grades']> = {
  [Rating.Again]: 'again',
  [Rating.Hard]: 'hard',
  [Rating.Good]: 'good',
  [Rating.Easy]: 'easy',
};

const MIC_SIZE = 132;
const RING_WIDTH = 18;

function MicButton({ isRecording, onPress }: { isRecording: boolean; onPress: () => void }) {
  const colors = useColors();
  const t = useT();
  return (
    <View style={[styles.ring, { backgroundColor: colors.micRingOuter }]}>
      <View style={[styles.ring, { backgroundColor: colors.micRingInner }]}>
        <RoundButton
          size={MIC_SIZE}
          icon={isRecording ? 'square' : 'mic'}
          label={isRecording ? t.round.stopRecord : t.round.record}
          onPress={onPress}
          face={colors.accent}
          fg={colors.onAccent}
          edge={colors.accentEdge}
        />
      </View>
    </View>
  );
}

/** The levels of the current recording, kept for the "My voice" row. */
function useLevelHistory(isRecording: boolean, level: number): number[] {
  const [levels, setLevels] = useState<number[]>([]);
  useEffect(() => {
    if (isRecording) setLevels((current) => [...current.slice(1 - WAVE_BARS), level]);
  }, [isRecording, level]);
  return levels;
}

type Reveal = { at: Date; options: GradeOption[] };

type SayStepProps = { card: CardItem; stored: StoredCard | undefined; onGrade: (option: GradeOption) => void };

export function SayStep({ card, stored, onGrade }: SayStepProps) {
  const t = useT();
  const lang = useLang();
  const colors = useColors();
  const recorder = useRecorder();
  const playback = usePlayback();
  const levels = useLevelHistory(recorder.isRecording, recorder.level);
  const [take, setTake] = useState<Take | null>(null);
  const [reveal, setReveal] = useState<Reveal | null>(null);

  const stopRecording = async () => {
    const nextTake = await recorder.stop();
    if (nextTake) setTake(nextTake);
  };

  const toggleRecording = async () => {
    if (recorder.isRecording) {
      await stopRecording();
      return;
    }
    await recorder.start();
  };

  const flip = async () => {
    await stopRecording();
    const at = new Date();
    setReveal({ at, options: gradeOptions(stored, at) });
    await speak(card.en);
  };

  const isPlayingMine = playback.playingId === card.id;

  const footer = reveal ? (
    <Footer>
      <T variant="small" tone="muted" center>{t.cards.howWell}</T>
      <View style={layout.row}>
        {reveal.options.map((option) => (
          <Button
            key={option.grade}
            grow
            kind={option.grade === Rating.Good ? 'primary' : 'outline'}
            label={t.cards.grades[GRADE_KEYS[option.grade]]}
            detail={formatInterval(t, reveal.at, option.due)}
            onPress={() => onGrade(option)}
          />
        ))}
      </View>
    </Footer>
  ) : (
    <Footer>
      <Button label={t.cards.flip} onPress={flip} />
    </Footer>
  );

  return (
    <StepLayout footer={footer}>
      <View style={styles.situation}>
        <T variant="label" tone="primaryText" center>{t.topics[card.topic]}</T>
        {lang === 'en' ? <T variant="tiny" tone="muted" center>{t.cards.situation}</T> : null}
        <T variant={reveal ? 'body' : 'heading'} tone={reveal ? 'muted' : 'text'} center>{card.vi}</T>
      </View>
      {recorder.error ? <Notice>{t.audio[recorder.error]}</Notice> : null}
      {reveal ? (
        <Card>
          <T variant="sentence" tone="primaryText">{card.en}</T>
          {card.note ? <T tone="muted">{card.note}</T> : null}
          <View style={layout.stack}>
            <T variant="label">{t.round.model}</T>
            <View style={layout.wrapRow}>
              <Button label={t.common.listen} icon="volume-2" kind="outline" onPress={() => speak(card.en)} />
              <Button label={t.listen.listenSlow} kind="outline" onPress={() => speak(card.en, 'slow')} />
            </View>
          </View>
          {take ? (
            <View style={layout.stack}>
              <T variant="label">{t.round.myVoice}</T>
              <View style={layout.wrapRow}>
                <Button
                  label={isPlayingMine ? t.common.stop : t.round.playMine}
                  icon={isPlayingMine ? 'pause' : 'play'}
                  kind="outline"
                  onPress={() => playback.toggle(card.id, async () => take.uri)}
                />
              </View>
              <VoiceWave levels={levels} color={colors.control} />
            </View>
          ) : null}
        </Card>
      ) : (
        <View style={styles.mic}>
          <T tone="muted" center>{t.round.sayHint}</T>
          <MicButton isRecording={recorder.isRecording} onPress={toggleRecording} />
          <VoiceWave levels={levels} color={recorder.isRecording ? colors.accentEdge : colors.line} />
        </View>
      )}
    </StepLayout>
  );
}

const styles = StyleSheet.create({
  situation: { gap: SPACE.xs, paddingTop: SPACE.sm },
  mic: { alignItems: 'center', gap: SPACE.lg, paddingVertical: SPACE.md },
  ring: { padding: RING_WIDTH, borderRadius: 999 },
});
