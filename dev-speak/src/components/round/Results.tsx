import { StyleSheet, View } from 'react-native';
import type { CardItem } from '../../data/cards';
import { useT } from '../../i18n';
import { roundSummary, type Round } from '../../lib/round';
import { speak } from '../../lib/speech';
import { SPACE } from '../../lib/theme';
import { Planet } from '../Planet';
import { Button, Card, layout, T } from '../ui';
import { Footer, StepLayout } from './StepLayout';

function Stat({ value, label }: { value: string; label: string }) {
  return (
    // One element for screen readers: "5 Spoken", not "5" then "Spoken".
    <View style={layout.grow} accessible accessibilityLabel={`${value} ${label}`}>
      <Card tone="tint">
        <T variant="title" tone="onTint" center>{value}</T>
        <T variant="label" tone="onTint" center>{label}</T>
      </Card>
    </View>
  );
}

type ResultsProps = {
  round: Round;
  cardsById: ReadonlyMap<string, CardItem>;
  /** Cards still waiting to be spoken; shown after a quiz-only round. */
  waiting: number;
  onDone: () => void;
  onAgain: () => void;
};

/** D04. Graded cards are already saved, so leaving from here loses nothing. */
export function Results({ round, cardsById, waiting, onDone, onAgain }: ResultsProps) {
  const t = useT();
  const summary = roundSummary(round);
  const sayAgain = summary.sayAgain.flatMap((cardId) => cardsById.get(cardId) ?? []);
  const isEmpty = round.steps.length === 0;

  return (
    <StepLayout
      footer={
        <Footer>
          <View style={layout.row}>
            {isEmpty ? null : <Button label={t.results.again} kind="outline" grow onPress={onAgain} />}
            <Button label={t.results.done} grow onPress={onDone} />
          </View>
        </Footer>
      }
    >
      <View style={styles.top}>
        <Planet size={120} />
        <T variant="title" center>{isEmpty ? t.results.empty : t.results.title}</T>
      </View>
      {isEmpty ? null : (
        <View style={layout.row}>
          {summary.quizzed > 0 ? <Stat value={`${summary.recognized}/${summary.quizzed}`} label={t.results.recognized} /> : null}
          {round.mode === 'mixed' ? <Stat value={String(summary.spoken)} label={t.results.spoken} /> : null}
        </View>
      )}
      {round.mode === 'quizOnly' && waiting > 0 ? <T tone="muted" center>{t.results.waiting(waiting)}</T> : null}
      {sayAgain.length > 0 ? (
        <View style={layout.stack}>
          <T variant="heading">{t.results.sayAgain}</T>
          {sayAgain.map((card) => (
            <Card key={card.id}>
              <View style={layout.between}>
                <T variant="label" style={layout.grow}>{card.en}</T>
                <Button label={t.common.listen} icon="volume-2" kind="quiet" onPress={() => speak(card.en)} />
              </View>
            </Card>
          ))}
        </View>
      ) : null}
    </StepLayout>
  );
}

const styles = StyleSheet.create({
  top: { alignItems: 'center', gap: SPACE.sm, paddingTop: SPACE.xl },
});
