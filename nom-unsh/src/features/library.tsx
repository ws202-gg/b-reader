import { SoftPressable as Pressable } from '../ui/soft-pressable';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import type { Book, Genre } from '../../../shared/reader';
import { useStyle } from '../theme/theme';
import { Button, Icon, Label, Row } from '../ui/elements';

import { Cover } from '../ui/cover';
import { formatPrice, successTone } from './purchase';
import { BookRows, FeaturedBooks, GenreCards, SectionHeading } from './discovery';

export function Progress({ value }: { value: number }) {
  const s = useStyle();
  return (
    <View
      style={{
        height: 5,
        backgroundColor: s.line,
        borderRadius: 4,
        boxShadow: s.insetShadow,
        overflow: 'hidden',
      }}
    >
      <View style={{ height: 4, width: `${value}%`, backgroundColor: s.accent }} />
    </View>
  );
}
type ListingProps = {
  books: Book[];
  open: (book: Book) => void;
  toggleFavorite: (book: Book) => void;
  busy: boolean;
};

export function Shelf({
  books,
  open,
  toggleFavorite,
  busy,
  horizontal = false,
  rows = false,
}: ListingProps & { horizontal?: boolean; rows?: boolean }) {
  const s = useStyle(),
    { t, p } = s;
  const w = useWindowDimensions().width,
    inner = Math.min(w - 36, 1000);
  const horizontalShelf = horizontal && !rows && w <= 760;
  const count = w > 900 ? 5 : w > 760 ? 4 : w > 560 ? 3 : 2;
  const width = horizontalShelf
    ? Math.min(184, Math.round(inner * 0.43))
    : Math.floor((inner - (count - 1) * 12) / count);
  const cards = books.map((b) => {
    const title = b.title[p.lang] || t.untitled,
      coverWidth = rows ? 74 : width;
    return (
      <View key={b.id} style={{ width: rows ? '100%' : width, position: 'relative' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={title + ', ' + b.author[p.lang]}
          onPress={() => open(b)}
          style={({ pressed }) => ({
            gap: rows ? 12 : 7,
            flexDirection: rows ? 'row' : 'column',
            alignItems: rows ? 'center' : 'stretch',
            opacity: pressed ? 0.8 : 1,
          })}
        >
          <Cover book={b} width={coverWidth} />
          <View
            style={{
              gap: 3,
              flex: rows ? 1 : undefined,
              paddingRight: rows ? 42 : 2,
            }}
          >
            <Label lines={2} style={{ fontWeight: '600', fontSize: 14 }}>
              {title}
            </Label>
            <Label lines={1} style={{ fontSize: 12, color: s.muted }}>
              {b.author[p.lang]}
            </Label>
            {rows && b.purchased && (
              <Row
                style={{
                  alignSelf: 'flex-start',
                  flexWrap: 'nowrap',
                  gap: 4,
                  marginTop: 6,
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: 10,
                  backgroundColor: successTone(s).bg,
                }}
              >
                <Icon name="check" size={12} color={successTone(s).fg} />
                <Label style={{ fontSize: 11, fontWeight: '500', color: successTone(s).fg }}>
                  {t.purchasedBadge}
                  {b.price ? ' · ' + formatPrice(b.price) : ''}
                </Label>
              </Row>
            )}
            {!b.published && <Label style={{ fontSize: 11, color: s.inkAccent }}>{b.approvalStatus === 'pending' ? t.reviewPending : b.approvalStatus === 'rejected' ? t.reviewRejected : t.private}</Label>}
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={(b.favorite ? t.unlike : t.like) + ' · ' + title}
          accessibilityState={{ selected: !!b.favorite, disabled: busy }}
          disabled={busy}
          onPress={() => toggleFavorite(b)}
          hitSlop={3}
          style={{
            position: 'absolute',
            right: 5,
            top: 5,
            width: 34,
            height: 34,
            borderRadius: 17,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: s.surface,
            borderWidth: 1,
            borderColor: s.edge,
            boxShadow: s.controlShadow,
          }}
        >
          <Icon
            name="heart"
            size={16}
            filled={!!b.favorite}
            color={b.favorite ? s.inkAccent : s.muted}
          />
        </Pressable>
      </View>
    );
  });
  if (!cards.length) return <Label style={{ color: s.muted }}>{t.none}</Label>;
  return horizontalShelf ? (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 12, paddingBottom: 4 }}
    >
      {cards}
    </ScrollView>
  ) : (
    <Row style={{ columnGap: 12, rowGap: 18, alignItems: 'flex-start' }}>{cards}</Row>
  );
}

export function ReadingList({ books, read }: { books: Book[]; read: (b: Book) => void }) {
  const s = useStyle(),
    { p, t } = s;
  return (
    <View style={{ gap: 18 }}>
      {books.length === 0 && <Label style={{ color: s.muted }}>{t.emptyReading}</Label>}
      {books.map((b) => (
        <Pressable
          key={b.id}
          accessibilityRole="button"
          accessibilityLabel={t.resume + ' · ' + b.title[p.lang]}
          onPress={() => read(b)}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            borderWidth: 1,
            borderColor: s.edge,
            boxShadow: pressed ? s.insetShadow : s.shadow,
            backgroundColor: s.surface,
            borderRadius: 16,
            padding: 12,
          })}
        >
          <View
            style={{
              backgroundColor: s.chip,
              padding: 6,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: s.edge,
              boxShadow: s.insetShadow,
            }}
          >
            <Cover book={b} width={56} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Label lines={1} style={{ fontSize: 15, fontWeight: '700' }}>
              {b.title[p.lang] || t.untitled}
            </Label>
            <Label lines={1} style={{ color: s.muted, fontSize: 12 }}>
              {b.author[p.lang]}
            </Label>
            <Progress value={b.progress} />
          </View>
          <Label style={{ fontSize: 12, color: s.inkAccent }}>{Math.floor(b.progress)}%</Label>
        </Pressable>
      ))}
    </View>
  );
}

export function Library({ books, latest, open, read, search, reading, upload, write, selectGenre, busy }:
  Omit<ListingProps, 'toggleFavorite'> & {
    latest: Book[]; read: (b: Book) => void; search: () => void; reading: () => void;
    upload: () => void; write: () => void; selectGenre: (g: Genre) => void;
  }) {
  const s = useStyle(), { t } = s;
  const current = [...books].filter(b => b.openedAt > 0 && b.progress < 100)
    .sort((a, b) => b.openedAt - a.openedAt)[0];
  const popular = [...latest].sort((a, b) => (b.readers ?? 0) - (a.readers ?? 0) || (b.rating ?? 0) - (a.rating ?? 0));
  return <View style={{ gap: 28 }}>
    <View style={{ gap: 16 }}>
      <SectionHeading title={t.bringYourOwn} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
        {([{ title: t.write, icon: 'text', press: write }, { title: t.upload, icon: 'file', press: upload }] as const).map(action =>
          <Pressable key={action.icon} accessibilityRole="button" accessibilityLabel={action.title}
            disabled={busy} onPress={action.press} style={{ minHeight: 48, borderRadius: 26,
              paddingHorizontal: 18, backgroundColor: s.chip, flexDirection: 'row', gap: 10,
              alignItems: 'center', opacity: busy ? .5 : 1 }}>
            <Icon name={action.icon} color={s.text} size={21} />
            <Label style={{ fontSize: 16, fontWeight: '500' }}>{action.title}</Label>
          </Pressable>)}
      </ScrollView>
    </View>
    {!!latest.length && <View style={{ gap: 18 }}>
      <SectionHeading title={latest.some(b => b.genre) ? t.browseCollections : t.featuredBooks} action={search} />
      {latest.some(b => b.genre) ? <GenreCards books={latest} select={selectGenre} /> : <FeaturedBooks books={latest} open={open} busy={busy} />}
    </View>}
    <View style={{ gap: 18 }}>
      <SectionHeading title={t.popular} subtitle={t.discoverSubtitle} action={search} />
      <BookRows books={popular.slice(0, 10)} open={open} busy={busy} />
    </View>
    {current && <View style={{ gap: 16 }}>
      <SectionHeading title={t.resume} action={reading} />
      <ReadingList books={[current]} read={read} />
    </View>}
    <View style={{ gap: 18 }}>
      <SectionHeading title={t.newest} action={search} />
      <BookRows books={latest} open={open} busy={busy} />
    </View>
  </View>;
}
