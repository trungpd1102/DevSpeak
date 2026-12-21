import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Field, layout, Screen, T } from '../components/ui';
import type { CardItem } from '../data/cards';
import { useT } from '../i18n';
import type { NewCard } from '../lib/cards';
import { speak } from '../lib/speech';
import { useStore } from '../lib/store';

type CardFormProps = { initial: NewCard; submitLabel: string; onSubmit: (fields: NewCard) => void; onCancel?: () => void };

/** The fields of a card, for adding and for editing. Empty required fields are pointed out after the first try. */
function CardForm({ initial, submitLabel, onSubmit, onCancel }: CardFormProps) {
  const t = useT();
  const [fields, setFields] = useState(initial);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const set = (field: keyof NewCard) => (value: string) => setFields((current) => ({ ...current, [field]: value }));

  const submit = () => {
    if (fields.vi.trim() === '' || fields.en.trim() === '') {
      setHasSubmitted(true);
      return;
    }
    onSubmit({ vi: fields.vi.trim(), en: fields.en.trim(), note: fields.note.trim() });
    setFields(initial);
    setHasSubmitted(false);
  };

  return (
    <>
      <Field label={t.myCards.en} value={fields.en} onChangeText={set('en')} multiline error={hasSubmitted && fields.en.trim() === '' ? t.myCards.required : null} />
      <Field
        label={t.myCards.vi}
        hint={t.myCards.viHint}
        value={fields.vi}
        onChangeText={set('vi')}
        multiline
        error={hasSubmitted && fields.vi.trim() === '' ? t.myCards.required : null}
      />
      <Field label={t.myCards.note} value={fields.note} onChangeText={set('note')} />
      <View style={layout.wrapRow}>
        <Button label={submitLabel} onPress={submit} />
        {onCancel ? <Button label={t.myCards.cancel} kind="quiet" onPress={onCancel} /> : null}
      </View>
    </>
  );
}

type SavedCardProps = { card: CardItem; onRemove: (cardId: string) => void; onEdit: (cardId: string, fields: NewCard) => void };

function SavedCard({ card, onRemove, onEdit }: SavedCardProps) {
  const t = useT();
  const [mode, setMode] = useState<'view' | 'confirm' | 'edit'>('view');
  const initial = useMemo(() => ({ vi: card.vi, en: card.en, note: card.note }), [card.vi, card.en, card.note]);

  const saveEdit = (fields: NewCard) => {
    onEdit(card.id, fields);
    setMode('view');
  };

  if (mode === 'edit') {
    return (
      <Card>
        <CardForm initial={initial} submitLabel={t.myCards.saveEdit} onSubmit={saveEdit} onCancel={() => setMode('view')} />
      </Card>
    );
  }
  return (
    <Card>
      <View>
        <T variant="label">{card.en}</T>
        <T variant="small" tone="muted">{card.vi}</T>
      </View>
      {mode === 'confirm' ? (
        <View style={layout.wrapRow}>
          <Button label={t.common.removeForever} kind="bad" onPress={() => onRemove(card.id)} />
          <Button label={t.common.keep} kind="outline" onPress={() => setMode('view')} />
        </View>
      ) : (
        <View style={layout.wrapRow}>
          <Button label={t.common.listen} icon="volume-2" kind="outline" onPress={() => speak(card.en)} />
          <Button label={t.myCards.edit} icon="edit-2" kind="outline" accessibilityLabel={t.myCards.editLabel(card.en)} onPress={() => setMode('edit')} />
          <Button label={t.common.remove} kind="quiet" accessibilityLabel={t.myCards.removeLabel(card.en)} onPress={() => setMode('confirm')} />
        </View>
      )}
    </Card>
  );
}

const EMPTY_CARD: NewCard = { vi: '', en: '', note: '' };

/** D09. The "Suggest" button comes with M2 step 19. */
export default function MyCardsScreen() {
  const { myCards, addCard, editCard, removeCard } = useStore();
  const t = useT();

  return (
    <Screen hasHeader>
      <T tone="muted">{t.myCards.intro}</T>
      <Card>
        <CardForm initial={EMPTY_CARD} submitLabel={t.myCards.save} onSubmit={addCard} />
      </Card>
      {myCards.length > 0 ? <T variant="heading">{t.myCards.saved(myCards.length)}</T> : null}
      {[...myCards].reverse().map((card) => <SavedCard key={card.id} card={card} onRemove={removeCard} onEdit={editCard} />)}
    </Screen>
  );
}
