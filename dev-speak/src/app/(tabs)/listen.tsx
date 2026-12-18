import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, Field, Icon, layout, Notice, ProgressBar, Screen, Segments, T } from '../../components/ui';
import { DEV_WORDS, DICTATIONS, SOUND_PAIRS, type DevWord, type SoundPair } from '../../data/listening';
import { useT } from '../../i18n';
import { diffWords, type DiffResult } from '../../lib/diff';
import { dayLog, DICTATION_TARGET, PAIRS_TARGET } from '../../lib/progress';
import { speak, useVoiceStatus } from '../../lib/speech';
import { useStore } from '../../lib/store';
import { RADIUS, SPACE, useColors } from '../../lib/theme';

type Part = 'dictation' | 'pairs' | 'words';

const PARTS: readonly Part[] = ['dictation', 'pairs', 'words'];

const REPEAT_MISSED_CHANCE = 0.4;

function TodayCount({ done, target, label }: { done: number; target: number; label: string }) {
  return (
    <View style={layout.row}>
      <View style={layout.grow}><ProgressBar value={done / target} label={label} /></View>
      <T variant="number" tone="muted">{`${done} / ${target}`}</T>
    </View>
  );
}

function DiffView({ result }: { result: DiffResult }) {
  const colors = useColors();
  const t = useT();
  const missed = result.words.filter((word) => !word.ok).length;
  return (
    <View style={layout.stack}>
      <T variant="label" tone={missed === 0 ? 'good' : 'text'} accessibilityLiveRegion="polite">
        {missed === 0 ? t.listen.allRight : t.listen.missed(missed, result.words.length)}
      </T>
      <View style={styles.words}>
        {result.words.map((word, index) => (
          <T
            key={`${index}-${word.text}`}
            variant="label"
            tone={word.ok ? 'text' : 'bad'}
            accessibilityLabel={word.ok ? word.text : t.listen.missedWord(word.text)}
            style={word.ok ? null : [styles.missed, { backgroundColor: colors.badBg }]}
          >
            {word.text}
          </T>
        ))}
      </View>
      {result.extra.length > 0 ? <T variant="small" tone="muted">{t.listen.extra(result.extra.join(', '))}</T> : null}
    </View>
  );
}

function DictationPart() {
  const { days, logPractice } = useStore();
  const t = useT();
  const [index, setIndex] = useState(
    () => Object.values(days).reduce((sum, log) => sum + (log?.dictation ?? 0), 0) % DICTATIONS.length,
  );
  const [typed, setTyped] = useState('');
  const [result, setResult] = useState<DiffResult | null>(null);
  const item = DICTATIONS[index];

  const check = () => {
    if (result || typed.trim() === '') return;
    setResult(diffWords(item.text, typed));
    logPractice('dictation', 1);
  };

  const next = () => {
    const nextIndex = (index + 1) % DICTATIONS.length;
    setIndex(nextIndex);
    setTyped('');
    setResult(null);
    speak(DICTATIONS[nextIndex].text);
  };

  return (
    <>
      <TodayCount done={dayLog(days, new Date()).dictation} target={DICTATION_TARGET} label={t.listen.dictationToday} />
      <Card>
        <T tone="muted">{t.listen.dictationHint}</T>
        <View style={layout.row}>
          <Button grow label={t.common.listen} icon="volume-2" kind={result ? 'outline' : 'primary'} onPress={() => speak(item.text)} />
          <Button grow label={t.listen.listenSlow} kind="outline" onPress={() => speak(item.text, 'slow')} />
        </View>
        <Field label={t.listen.whatHeard} value={typed} onChangeText={setTyped} onSubmit={check} editable={result === null} />
        {result ? (
          <>
            <DiffView result={result} />
            <T tone="muted">{item.note}</T>
            <T variant="small" tone="muted">{t.listen.repeatTwice}</T>
            <Button label={t.listen.nextSentence} onPress={next} />
          </>
        ) : (
          <Button label={t.listen.check} onPress={check} disabled={typed.trim() === ''} kind="outline" />
        )}
      </Card>
    </>
  );
}

type PairQuestion = { pair: SoundPair; answer: string };

const randomItem = <V,>(items: readonly V[]): V => items[Math.floor(Math.random() * items.length)];

function nextQuestion(missedIds: string[], lastId?: string): PairQuestion {
  const others = SOUND_PAIRS.filter((pair) => pair.id !== lastId);
  const missed = others.filter((pair) => missedIds.includes(pair.id));
  const shouldRepeat = missed.length > 0 && Math.random() < REPEAT_MISSED_CHANCE;
  const pair = randomItem(shouldRepeat ? missed : others);
  return { pair, answer: randomItem([pair.a, pair.b]) };
}

function PairsPart() {
  const { days, logPractice } = useStore();
  const t = useT();
  const [question, setQuestion] = useState(() => nextQuestion([]));
  const [picked, setPicked] = useState<string | null>(null);
  const [missedIds, setMissedIds] = useState<string[]>([]);
  const { pair, answer } = question;
  const isRight = picked === answer;

  const pick = (word: string) => {
    if (picked) return;
    const others = missedIds.filter((id) => id !== pair.id);
    setPicked(word);
    setMissedIds(word === answer ? others : [...others, pair.id]);
    logPractice('pairs', 1);
  };

  const next = () => {
    const upcoming = nextQuestion(missedIds, pair.id);
    setQuestion(upcoming);
    setPicked(null);
    speak(upcoming.answer);
  };

  return (
    <>
      <TodayCount done={dayLog(days, new Date()).pairs} target={PAIRS_TARGET} label={t.listen.pairsToday} />
      <Card>
        <T tone="muted">{t.listen.pairsHint}</T>
        <Button label={t.listen.listenWord} icon="volume-2" kind={picked ? 'outline' : 'primary'} onPress={() => speak(answer)} />
        <View style={layout.row}>
          {[pair.a, pair.b].map((word) => (
            <Button
              key={word}
              grow
              kind="outline"
              label={word}
              icon={picked && word === answer ? 'check' : undefined}
              accessibilityLabel={picked ? t.listen.listenTo(word) : t.listen.pick(word)}
              onPress={() => (picked ? speak(word) : pick(word))}
            />
          ))}
        </View>
        {picked ? (
          <>
            <T variant="label" tone={isRight ? 'good' : 'bad'} accessibilityLiveRegion="polite">
              {isRight ? t.listen.right(answer) : t.listen.wrong(answer)}
            </T>
            <T tone="muted">{pair.tip}</T>
            <T variant="small" tone="muted">{t.listen.compare}</T>
            <Button label={t.listen.nextPair} onPress={next} />
          </>
        ) : null}
      </Card>
    </>
  );
}

function WordRow({ item }: { item: DevWord }) {
  const colors = useColors();
  const t = useT();
  return (
    <Pressable
      onPress={() => speak(item.word)}
      accessibilityRole="button"
      accessibilityLabel={t.listen.listenTo(item.word)}
      style={({ pressed }) => [styles.wordRow, { backgroundColor: colors.card, borderColor: colors.line, opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={layout.grow}>
        <View style={styles.words}>
          <T variant="label">{item.word}</T>
          <T variant="label" tone="primaryText">{item.say}</T>
        </View>
        <T variant="small" tone="muted">{item.note}</T>
      </View>
      <Icon name="volume-2" tone="primaryText" />
    </Pressable>
  );
}

function WordsPart() {
  const t = useT();
  return (
    <View style={layout.stack}>
      <T tone="muted">{t.listen.wordsHint}</T>
      {DEV_WORDS.map((item) => <WordRow key={item.word} item={item} />)}
    </View>
  );
}

const PART_VIEWS: Record<Part, () => React.JSX.Element> = {
  dictation: DictationPart,
  pairs: PairsPart,
  words: WordsPart,
};

export default function ListenScreen() {
  const params = useLocalSearchParams<{ part?: string }>();
  const voiceStatus = useVoiceStatus();
  const t = useT();
  const part = PARTS.find((value) => value === params.part) ?? 'dictation';
  const PartView = PART_VIEWS[part];
  const options = PARTS.map((value) => ({ value, label: t.listen.parts[value] }));

  return (
    <Screen>
      <T variant="title">{t.listen.title}</T>
      {voiceStatus === 'missing' ? <Notice>{t.listen.voiceMissing}</Notice> : null}
      <Segments label={t.listen.partsLabel} options={options} value={part} onChange={(value) => router.setParams({ part: value })} />
      <PartView />
    </Screen>
  );
}

const styles = StyleSheet.create({
  words: { flexDirection: 'row', flexWrap: 'wrap', columnGap: SPACE.sm, rowGap: SPACE.xs, alignItems: 'center' },
  missed: { borderRadius: 4, paddingHorizontal: SPACE.xs, textDecorationLine: 'underline' },
  wordRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md, borderWidth: 3, borderRadius: RADIUS.button, padding: SPACE.md, minHeight: 56 },
});
