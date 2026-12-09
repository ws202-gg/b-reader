import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { Book } from '../../../shared/reader';
import { useStyle } from '../theme/theme';
import { Button, Field, Icon, Label, Row } from '../ui/elements';
import { SoftPressable } from '../ui/soft-pressable';
import { ToolButton } from './profile';
import { Shelf } from './library';

export function SavedLibrary({ books, open, add, explore, collections, toggleFavorite, busy }: {
  books: Book[]; open: (b: Book) => void; add: () => void; explore: () => void;
  collections: () => void; toggleFavorite: (b: Book) => void; busy: boolean;
}) {
  const s = useStyle(), { t, p } = s;
  // Open on purchases when the reader owns any, as after a checkout.
  const [tab, setTab] = useState<'purchased' | 'saved' | 'reading' | 'favorites'>(() =>
    books.some((b) => b.purchased) ? 'purchased' : 'saved');
  const [searching, setSearching] = useState(false), [query, setQuery] = useState('');
  const visible = books.filter(b => (tab === 'purchased' ? !!b.purchased : tab === 'reading' ? b.openedAt > 0 && b.progress < 100
    : tab === 'favorites' ? b.favorite : true) &&
    [b.title[p.lang], b.author[p.lang]].some(v => v.toLowerCase().includes(query.trim().toLowerCase())));
  return <View style={{ gap: 24 }}>
    <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
      <Label lines={1} style={{ flex: 1, fontSize: 30, fontWeight: '500', letterSpacing: -.7 }}>{p.lang === 'mn' ? 'Номын сан' : 'Library'}</Label>
      <Row>
        <ToolButton icon="search" label={t.search} selected={searching} onPress={() => { setSearching(!searching); setQuery(''); }} />
        <ToolButton icon="add" label={t.add} onPress={add} />
      </Row>
    </Row>
    {searching && <Field autoFocus value={query} onChangeText={setQuery} placeholder={t.find} accessibilityLabel={t.find} />}
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {(['purchased', 'saved', 'reading', 'favorites'] as const).map(value => <SoftPressable key={value}
        accessibilityRole="tab" accessibilityState={{ selected: tab === value }} aria-selected={tab === value}
        onPress={() => setTab(value)} style={{ paddingHorizontal: 17, minHeight: 44, borderRadius: 22,
          backgroundColor: tab === value ? s.accent : s.wash, justifyContent: 'center' }}>
        <Label style={{ color: tab === value ? s.onAccent : s.text, fontWeight: '500' }}>
          {value === 'reading' ? t.readingNow : value === 'purchased' ? t.purchasedTab : t[value]}
        </Label>
      </SoftPressable>)}
      <Button compact icon="grid" label={t.collectionsTab} onPress={collections} />
    </ScrollView>
    {visible.length ? <Shelf books={visible} open={open} toggleFavorite={toggleFavorite} busy={busy} rows />
      : <View style={{ paddingTop: 60, gap: 26 }}>
        <View accessible={false} style={{ height: 110, alignItems: 'center', justifyContent: 'center' }}>
          {[-9, 6, 0].map((angle, i) => <View key={i} style={{ position: 'absolute', width: 68, height: 88,
            backgroundColor: i === 2 ? s.surface : s.chip, borderRadius: 10, borderWidth: 1,
            borderColor: s.line, transform: [{ rotate: angle + 'deg' }], alignItems: 'center', justifyContent: 'center' }}>
            {i === 2 && <Icon name="book" size={30} color={s.muted} />}
          </View>)}
        </View>
        <Label style={{ color: s.muted, textAlign: 'center', lineHeight: 24 }}>
          {books.length ? t.none : t.emptyLibraryHint}
        </Label>
        <View style={{ gap: 10 }}>
          <Button active label={t.importTab} onPress={add} />
          <Button label={t.exploreTab} onPress={explore} />
        </View>
      </View>}
  </View>;
}
