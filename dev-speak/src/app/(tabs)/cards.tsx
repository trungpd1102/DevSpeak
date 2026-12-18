import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Button, Card, layout, Screen, T } from '../../components/ui';
import { useT } from '../../i18n';
import { dayLog, newCardsLeft } from '../../lib/progress';
import type { RoundMode } from '../../lib/round';
import { countFresh, countWaiting } from '../../lib/srs';
import { useStore } from '../../lib/store';

const SHORT_ROUND = 5;

const startRound = (mode: RoundMode, size: number) =>
  router.push({ pathname: '/round', params: { mode, size: String(size) } });

/** D01: start a round. The screen shows only this round's count, not the whole backlog. */
export default function CardsScreen() {
  const { deck, srs, days, settings } = useStore();
  const t = useT();
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(useCallback(() => setNow(new Date()), []));

  const due = countWaiting(deck, srs, now);
  const fresh = Math.min(newCardsLeft(dayLog(days, now)), countFresh(deck, srs));
  const available = due + fresh;
  const size = Math.min(settings.roundSize, available);

  return (
    <Screen>
      <View style={layout.between}>
        <T variant="title">{t.cards.title}</T>
        <Button label={t.cards.myCards} icon="plus" kind="quiet" onPress={() => router.push('/my-cards')} />
      </View>
      {available > 0 ? (
        <Card tone="tint">
          <T variant="heading" tone="onTint">{t.cards.ready(available)}</T>
          <T variant="small" tone="onTint">{t.cards.readyDetail(due, fresh)}</T>
          <Button label={t.cards.start(size)} detail={t.cards.startDetail} icon="play" onPress={() => startRound('mixed', size)} />
          {size > SHORT_ROUND ? (
            <Button label={t.cards.justFive} kind="outline" onPress={() => startRound('mixed', SHORT_ROUND)} />
          ) : null}
        </Card>
      ) : (
        <Card>
          <T variant="heading">{t.cards.emptyTitle}</T>
          <T tone="muted">{t.cards.emptyBody}</T>
          <Button label={t.cards.goSpeak} icon="mic" onPress={() => router.navigate('/speak')} />
        </Card>
      )}
      <Button
        label={t.cards.quizOnly}
        detail={t.cards.quizOnlyDetail}
        icon="check-square"
        kind="outline"
        onPress={() => startRound('quizOnly', 0)}
      />
    </Screen>
  );
}
