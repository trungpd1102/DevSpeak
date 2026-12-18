import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Field, layout, Screen, T } from '../components/ui';
import type { CardItem } from '../data/cards';
import { useT } from '../i18n';
import { speak } from '../lib/speech';
import { useStore } from '../lib/store';

function SavedCard({ card, onRemove }: { card: CardItem; onRemove: (cardId: string) => void }) {
  const t = useT();
  const [isConfirming, setIsConfirming] = useState(false);
  return (
    <Card>
      <View>
        <T variant="label">{card.en}</T>
        <T variant="small" tone="muted">{card.vi}</T>
      </View>
      {isConfirming ? (
        <View style={layout.wrapRow}>
          <Button label={t.common.removeForever} kind="bad" onPress={() => onRemove(card.id)} />
          <Button label={t.common.keep} kind="outline" onPress={() => setIsConfirming(false)} />
        </View>
      ) : (
        <View style={layout.wrapRow}>
          <Button label={t.common.listen} icon="volume-2" kind="outline" onPress={() => speak(card.en)} />
          <Button label={t.common.remove} kind="quiet" accessibilityLabel={t.myCards.removeLabel(card.en)} onPress={() => setIsConfirming(true)} />
        </View>
      )}
    </Card>
  );
}

export default function MyCardsScreen() {
  const { myCards, addCard, removeCard } = useStore();
  const t = useT();
  const [vi, setVi] = useState('');
  const [en, setEn] = useState('');
  const [note, setNote] = useState('');
  const [hasSubmitted, setHasSubmitted] = useState(false);

  const save = () => {
    if (vi.trim() === '' || en.trim() === '') {
      setHasSubmitted(true);
      return;
    }
    addCard({ vi: vi.trim(), en: en.trim(), note: note.trim() });
    setVi('');
    setEn('');
    setNote('');
    setHasSubmitted(false);
  };

  return (
    <Screen hasHeader>
      <T tone="muted">{t.myCards.intro}</T>
      <Card>
        <Field
          label={t.myCards.en}
          value={en}
          onChangeText={setEn}
          multiline
          error={hasSubmitted && en.trim() === '' ? t.myCards.required : null}
        />
        <Field
          label={t.myCards.vi}
          hint={t.myCards.viHint}
          value={vi}
          onChangeText={setVi}
          multiline
          error={hasSubmitted && vi.trim() === '' ? t.myCards.required : null}
        />
        <Field label={t.myCards.note} value={note} onChangeText={setNote} />
        <Button label={t.myCards.save} onPress={save} />
      </Card>
      {myCards.length > 0 ? <T variant="heading">{t.myCards.saved(myCards.length)}</T> : null}
      {[...myCards].reverse().map((card) => <SavedCard key={card.id} card={card} onRemove={removeCard} />)}
    </Screen>
  );
}
