import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Rating } from 'ts-fsrs';
import { QuizStep } from '../components/round/QuizStep';
import { Results } from '../components/round/Results';
import { SayStep } from '../components/round/SayStep';
import { Icon, ProgressBar } from '../components/ui';
import type { CardItem } from '../data/cards';
import { useT } from '../i18n';
import { dayLog, newCardsLeft } from '../lib/progress';
import { buildQuestion } from '../lib/quiz';
import { buildRound, currentStep, nextSteps, ROUND_SIZES, type Round, type RoundMode, type RoundStep } from '../lib/round';
import { useVoiceStatus } from '../lib/speech';
import { countWaiting, type GradeOption } from '../lib/srs';
import { useStore } from '../lib/store';
import { MAX_WIDTH, SPACE, useColors } from '../lib/theme';

type Params = { mode?: string; size?: string };

const readMode = (value: string | undefined): RoundMode => (value === 'quizOnly' ? 'quizOnly' : 'mixed');

/** Any count from 1 to the largest round size; anything else falls back to the setting. */
function readSize(value: string | undefined, fallback: number): number {
  const size = Number(value);
  const largest = Math.max(...ROUND_SIZES);
  return Number.isInteger(size) && size > 0 && size <= largest ? size : fallback;
}

type StepViewProps = {
  step: RoundStep;
  round: Round;
  cardsById: ReadonlyMap<string, CardItem>;
  deck: readonly CardItem[];
  seed: number;
  onQuizAnswer: () => void;
  onNext: (isRecalled: boolean) => void;
  onGrade: (card: CardItem, option: GradeOption) => void;
};

function StepView({ step, round, cardsById, deck, seed, onQuizAnswer, onNext, onGrade }: StepViewProps) {
  const { srs } = useStore();
  const card = cardsById.get(step.cardId);
  const question = useMemo(
    () => (card && step.type === 'quiz' ? buildQuestion(card, step.kind, deck, seed + round.position) : null),
    [card, step, deck, seed, round.position],
  );

  // Cards can only be deleted from My cards, which a round never opens.
  if (!card) return null;
  if (question) return <QuizStep question={question} card={card} onAnswer={onQuizAnswer} onContinue={onNext} />;
  return <SayStep card={card} stored={srs[card.id]} onGrade={(option) => onGrade(card, option)} />;
}

/** The round is built once, so it waits until we know whether the device can speak English. */
export default function RoundScreen() {
  const voiceStatus = useVoiceStatus();
  const colors = useColors();
  if (voiceStatus === 'loading') return <View style={[styles.screen, { backgroundColor: colors.bg }]} />;
  return <RoundRunner canListen={voiceStatus === 'ready'} />;
}

function RoundRunner({ canListen }: { canListen: boolean }) {
  const params = useLocalSearchParams<Params>();
  const { deck, srs, days, settings, gradeCard, logPractice, syncNow } = useStore();
  const t = useT();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [seed] = useState(() => Date.now());

  const makeRound = (): Round => {
    const now = new Date();
    return buildRound({
      deck,
      srs,
      now,
      mode: readMode(params.mode),
      size: readSize(params.size, settings.roundSize),
      newLeft: newCardsLeft(dayLog(days, now)),
      canListen,
    });
  };

  const [round, setRound] = useState(makeRound);
  const cardsById = useMemo(() => new Map(deck.map((card) => [card.id, card])), [deck]);
  const step = currentStep(round);
  const isOver = step === undefined;

  // The round's grades go to the server as soon as the results show.
  useEffect(() => {
    if (isOver) syncNow();
  }, [isOver, syncNow]);

  const next = (isRecalled: boolean) => setRound((current) => nextSteps(current, isRecalled));

  const grade = (card: CardItem, option: GradeOption) => {
    gradeCard(card.id, option.next);
    next(option.grade >= Rating.Good);
  };

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/cards');
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg, paddingTop: insets.top + SPACE.sm }]}>
      <View style={styles.header}>
        <Pressable onPress={goBack} accessibilityRole="button" accessibilityLabel={t.round.back} style={styles.back} hitSlop={8}>
          <Icon name="arrow-left" size={26} tone="text" />
        </Pressable>
        <View style={styles.progress}>
          <ProgressBar value={round.steps.length === 0 ? 1 : round.position / round.steps.length} label={t.round.progress} />
        </View>
      </View>
      {step ? (
        <StepView
          key={round.position}
          step={step}
          round={round}
          cardsById={cardsById}
          deck={deck}
          seed={seed}
          onQuizAnswer={() => logPractice('quiz', 1)}
          onNext={next}
          onGrade={grade}
        />
      ) : (
        <Results
          round={round}
          cardsById={cardsById}
          waiting={countWaiting(deck, srs, new Date())}
          onDone={goBack}
          onAgain={() => setRound(makeRound())}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: SPACE.md, paddingHorizontal: SPACE.lg,
    width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center',
  },
  back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  progress: { flex: 1 },
});
