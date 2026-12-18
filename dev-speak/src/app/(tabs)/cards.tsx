import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Rating } from 'ts-fsrs';
import { Button, Card, layout, Notice, ProgressBar, Screen, T } from '../../components/ui';
import type { CardItem } from '../../data/cards';
import { formatInterval, useLang, useT, type Dict } from '../../i18n';
import { usePlayback, useRecorder, type Take } from '../../lib/audio';
import { dayLog, newCardsLeft, tasksFor } from '../../lib/progress';
import { speak } from '../../lib/speech';
import { gradeOptions, pickNext, type GradeOption, type StoredCard } from '../../lib/srs';
import { useStore } from '../../lib/store';

const GRADE_KEYS: Record<number, keyof Dict['cards']['grades']> = {
  [Rating.Again]: 'again',
  [Rating.Hard]: 'hard',
  [Rating.Good]: 'good',
  [Rating.Easy]: 'easy',
};

function recordLabel(t: Dict, isRecording: boolean, hasTake: boolean): string {
  if (isRecording) return t.cards.recordStop;
  return hasTake ? t.cards.recordAgain : t.cards.record;
}

type ReviewProps = { card: CardItem; stored: StoredCard | undefined; onGrade: (option: GradeOption) => void };
type Reveal = { at: Date; options: GradeOption[] };

function Review({ card, stored, onGrade }: ReviewProps) {
  const t = useT();
  const lang = useLang();
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [take, setTake] = useState<Take | null>(null);
  const recorder = useRecorder();
  const playback = usePlayback();

  const stopRecording = async () => {
    const nextTake = await recorder.stop();
    if (nextTake) setTake(nextTake);
  };

  const flip = async () => {
    await stopRecording();
    const at = new Date();
    setReveal({ at, options: gradeOptions(stored, at) });
    await speak(card.en);
  };

  const toggleRecording = async () => {
    if (recorder.isRecording) {
      await stopRecording();
      return;
    }
    await recorder.start();
  };

  return (
    <>
      <Card>
        <T variant="label" tone="primaryText">{t.topics[card.topic]}</T>
        {lang === 'en' ? <T variant="tiny" tone="muted">{t.cards.situation}</T> : null}
        <T variant="heading">{card.vi}</T>
        {reveal ? (
          <>
            <T variant="sentence" tone="primaryText">{card.en}</T>
            {card.note ? <T tone="muted">{card.note}</T> : null}
            <View style={layout.wrapRow}>
              <Button label={t.common.listen} icon="volume-2" kind="outline" onPress={() => speak(card.en)} />
              <Button label={t.common.slow} kind="outline" onPress={() => speak(card.en, 'slow')} />
              {take ? (
                <Button
                  label={playback.playingId === card.id ? t.common.stop : t.cards.myVoice}
                  icon={playback.playingId === card.id ? 'pause' : 'play'}
                  kind="outline"
                  onPress={() => playback.toggle(card.id, async () => take.uri)}
                />
              ) : null}
            </View>
          </>
        ) : (
          <T tone="muted">{t.cards.sayFirst}</T>
        )}
      </Card>
      {recorder.error ? <Notice>{t.audio[recorder.error]}</Notice> : null}
      {reveal ? (
        <View style={layout.stack}>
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
        </View>
      ) : (
        <View style={layout.row}>
          <Button
            grow
            kind={recorder.isRecording ? 'accent' : 'outline'}
            icon={recorder.isRecording ? 'square' : 'mic'}
            label={recordLabel(t, recorder.isRecording, take !== null)}
            onPress={toggleRecording}
          />
          <Button grow label={t.cards.flip} onPress={flip} />
        </View>
      )}
    </>
  );
}

export default function CardsScreen() {
  const { deck, srs, days, gradeCard } = useStore();
  const t = useT();
  const [now, setNow] = useState(() => new Date());
  const [lastTopic, setLastTopic] = useState<string>();
  const [turn, setTurn] = useState(0);
  useFocusEffect(useCallback(() => setNow(new Date()), []));

  const newLeft = newCardsLeft(dayLog(days, now));
  const card = useMemo(() => pickNext(deck, srs, now, newLeft, lastTopic), [deck, srs, now, newLeft, lastTopic]);
  const task = tasksFor(days, srs, deck, now).find(({ id }) => id === 'cards');

  const grade = (option: GradeOption) => {
    if (!card) return;
    gradeCard(card.id, option.next);
    setLastTopic(card.topic);
    setNow(new Date());
    setTurn((current) => current + 1);
  };

  return (
    <Screen>
      <View style={layout.between}>
        <T variant="title">{t.cards.title}</T>
        <Button label={t.cards.myCards} icon="plus" kind="quiet" onPress={() => router.push('/my-cards')} />
      </View>
      {card && task ? (
        <>
          <View style={layout.row}>
            <View style={layout.grow}>
              <ProgressBar value={task.total === 0 ? 1 : task.done / task.total} label={t.cards.todayProgress} />
            </View>
            <T variant="number" tone="muted">{t.today.left(task.total - task.done)}</T>
          </View>
          <Review key={`${card.id}-${turn}`} card={card} stored={srs[card.id]} onGrade={grade} />
        </>
      ) : (
        <Card>
          <T variant="heading">{t.cards.emptyTitle}</T>
          <T tone="muted">{t.cards.emptyBody}</T>
          <Button label={t.cards.goSpeak} icon="mic" onPress={() => router.navigate('/speak')} />
        </Card>
      )}
    </Screen>
  );
}
