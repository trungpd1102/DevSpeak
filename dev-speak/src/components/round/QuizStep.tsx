import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CardItem } from '../../data/cards';
import { useLang, useT } from '../../i18n';
import type { QuizOption, QuizQuestion } from '../../lib/quiz';
import { speak } from '../../lib/speech';
import { EDGE, RADIUS, SPACE, useColors, type ColorName } from '../../lib/theme';
import { Button, Card, Clay, Icon, layout, RoundButton, SlidePanel, T } from '../ui';
import { Footer, StepLayout } from './StepLayout';

/** `null` is "I don't remember", which counts as wrong. */
type Pick = { cardId: string | null };

type OptionState = 'open' | 'right' | 'wrong' | 'other';

const OPTION_COLORS: Record<OptionState, { face: ColorName; border: ColorName; edge: ColorName }> = {
  open: { face: 'card', border: 'control', edge: 'edge' },
  right: { face: 'goodBg', border: 'good', edge: 'goodEdge' },
  wrong: { face: 'badBg', border: 'bad', edge: 'badEdge' },
  other: { face: 'card', border: 'line', edge: 'edge' },
};

function optionState(option: QuizOption, answerId: string, pick: Pick | null): OptionState {
  if (pick === null) return 'open';
  if (option.cardId === answerId) return 'right';
  return option.cardId === pick.cardId ? 'wrong' : 'other';
}

type OptionButtonProps = { option: QuizOption; state: OptionState; onPress: () => void };

function OptionButton({ option, state, onPress }: OptionButtonProps) {
  const colors = useColors();
  const t = useT();
  const { face, border, edge } = OPTION_COLORS[state];
  const labels: Record<OptionState, string> = {
    open: option.text,
    right: t.round.optionRight(option.text),
    wrong: t.round.optionWrong(option.text),
    other: option.text,
  };
  return (
    <Clay
      face={colors[face]}
      edge={colors[edge]}
      border={colors[border]}
      edgeHeight={EDGE.button}
      radius={RADIUS.button}
      onPress={onPress}
      accessibilityLabel={labels[state]}
      faceStyle={styles.option}
    >
      <T variant="label" style={layout.grow}>{option.text}</T>
      {state === 'right' ? <Icon name="check-circle" tone="good" size={22} /> : null}
      {state === 'wrong' ? <Icon name="x-circle" tone="bad" size={22} /> : null}
    </Clay>
  );
}

function Prompt({ question, card }: { question: QuizQuestion; card: CardItem }) {
  const t = useT();
  const lang = useLang();
  const colors = useColors();
  if (question.kind === 'listen') {
    return (
      <View style={styles.listen}>
        <T variant="heading" center>{t.round.listenAsk}</T>
        <RoundButton
          size={96}
          icon="volume-2"
          label={t.round.playAgain}
          onPress={() => speak(question.prompt)}
          face={colors.primary}
          fg={colors.onPrimary}
          edge={colors.primaryEdge}
        />
        <Button label={t.listen.listenSlow} kind="quiet" onPress={() => speak(question.prompt, 'slow')} />
      </View>
    );
  }
  return (
    <>
      <T variant="label" tone="muted" center>{t.round.chooseAsk}</T>
      <Card>
        <T variant="label" tone="primaryText">{t.topics[card.topic]}</T>
        {lang === 'en' ? <T variant="tiny" tone="muted">{t.cards.situation}</T> : null}
        <T variant="heading">{question.prompt}</T>
      </Card>
    </>
  );
}

type FeedbackProps = { card: CardItem; isRight: boolean; onContinue: () => void };

/** D03: slides up with the full sentence, so a wrong answer still teaches the card. */
function Feedback({ card, isRight, onContinue }: FeedbackProps) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const tone = isRight ? 'good' : 'bad';
  return (
    <SlidePanel tone={tone}>
      <View style={[styles.panel, { paddingBottom: insets.bottom }]}>
        <View style={layout.row}>
          <Icon name={isRight ? 'check-circle' : 'x-circle'} tone={tone} size={26} />
          <T variant="heading" tone={tone}>{isRight ? t.round.right : t.round.wrong}</T>
        </View>
        <T variant="heading">{card.en}</T>
        <T variant="small">{card.vi}</T>
        {card.note ? <T variant="small">{card.note}</T> : null}
        <View style={layout.row}>
          <Button label={t.common.listen} icon="volume-2" kind="outline" onPress={() => speak(card.en)} />
          <Button label={t.round.continue} kind={tone} grow onPress={onContinue} />
        </View>
      </View>
    </SlidePanel>
  );
}

type QuizStepProps = {
  question: QuizQuestion;
  card: CardItem;
  /** Called once, when the learner answers. */
  onAnswer: (isRight: boolean) => void;
  onContinue: (isRight: boolean) => void;
};

export function QuizStep({ question, card, onAnswer, onContinue }: QuizStepProps) {
  const t = useT();
  const [pick, setPick] = useState<Pick | null>(null);
  const isRight = pick?.cardId === question.cardId;

  useEffect(() => {
    if (question.kind === 'listen') speak(question.prompt);
  }, [question]);

  const answer = (cardId: string | null) => {
    if (pick !== null) return;
    setPick({ cardId });
    onAnswer(cardId === question.cardId);
    speak(card.en);
  };

  const footer = pick ? (
    <Feedback card={card} isRight={isRight} onContinue={() => onContinue(isRight)} />
  ) : (
    <Footer>
      <Button label={t.round.dontKnow} kind="quiet" onPress={() => answer(null)} />
    </Footer>
  );

  return (
    <StepLayout footer={footer}>
      <Prompt question={question} card={card} />
      <View style={styles.options}>
        {question.options.map((option) => (
          <OptionButton
            key={option.cardId}
            option={option}
            state={optionState(option, question.cardId, pick)}
            onPress={() => answer(option.cardId)}
          />
        ))}
      </View>
    </StepLayout>
  );
}

const styles = StyleSheet.create({
  listen: { alignItems: 'center', gap: SPACE.md, paddingVertical: SPACE.md },
  options: { gap: SPACE.md },
  option: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, paddingHorizontal: SPACE.lg, paddingVertical: SPACE.md },
  panel: { gap: SPACE.md },
});
