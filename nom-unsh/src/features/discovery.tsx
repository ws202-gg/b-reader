import { ScrollView, View, useWindowDimensions } from 'react-native';
import type { Book, Genre } from '../../../shared/reader';
import { useStyle } from '../theme/theme';
import { Cover } from '../ui/cover';
import { Icon, Label, Row } from '../ui/elements';
import { SoftPressable } from '../ui/soft-pressable';

export function SectionHeading({ title, subtitle, action }: {
  title: string; subtitle?: string; action?: () => void;
}) {
  const s = useStyle();
  return <View style={{ gap: 8 }}>
    <SoftPressable accessibilityRole={action ? 'button' : 'header'} disabled={!action}
      onPress={action} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 36 }}>
      <Label style={{ fontSize: 22, fontWeight: '500', letterSpacing: -0.4 }}>{title}</Label>
      {action && <Icon name="next" size={18} color={s.muted} />}
    </SoftPressable>
    {subtitle && <Label style={{ fontSize: 15, color: s.muted, lineHeight: 22 }}>{subtitle}</Label>}
  </View>;
}

export function BookRows({ books, open, busy = false }: {
  books: Book[]; open: (b: Book) => void; busy?: boolean;
}) {
  const s = useStyle(), { p, t } = s;
  const width = Math.min(340, useWindowDimensions().width - 70);
  if (!books.length) return <Label style={{ color: s.muted }}>{t.none}</Label>;
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 22 }}>
    {books.map(book => <SoftPressable key={book.id} accessibilityRole="button"
      accessibilityLabel={book.title[p.lang] + ', ' + book.author[p.lang]}
      disabled={busy} onPress={() => open(book)}
      style={{ width, flexDirection: 'row', gap: 14, alignItems: 'center' }}>
      <Cover book={book} width={Math.min(112, width * .38)} />
      <View style={{ flex: 1, gap: 7 }}>
        <Label lines={3} style={{ fontSize: 17, lineHeight: 23, fontWeight: '500' }}>{book.title[p.lang]}</Label>
        <Label lines={2} style={{ color: s.muted, fontSize: 14, lineHeight: 20 }}>{book.author[p.lang]}</Label>
        {!!book.pages && <Label style={{ color: s.muted, fontSize: 13 }}>{book.pages} {t.page}</Label>}
        <Row style={{ gap: 10, marginTop: 8 }}>
          {!!book.rating && <Row style={{ gap: 4 }}>
            <Icon name="star" filled size={13} color={s.muted} />
            <Label style={{ color: s.muted, fontSize: 13 }}>{book.rating.toFixed(1)}</Label>
          </Row>}
          {!!book.readers && <Label style={{ color: s.muted, fontSize: 13 }}>{book.readers} {t.reader}</Label>}
        </Row>
        <Label style={{ fontSize: 12, color: s.muted }}>{book.source === 'manuscript' ? t.manuscript : book.source.toUpperCase()}</Label>
      </View>
    </SoftPressable>)}
  </ScrollView>;
}

export function FeaturedBooks({ books, open, busy = false }: {
  books: Book[]; open: (b: Book) => void; busy?: boolean;
}) {
  const s = useStyle(), { p } = s;
  const width = Math.min(350, useWindowDimensions().width - 70);
  const tones = s.dark ? ['#293421', '#283b46', '#44302b'] : ['#e4ead7', '#dceaf1', '#f1e1dc'];
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 16 }}>
    {books.slice(0, 5).map((book, index) => <SoftPressable key={book.id} accessibilityRole="button"
      accessibilityLabel={book.title[p.lang]} disabled={busy} onPress={() => open(book)} style={{ width, gap: 12 }}>
      <View style={{ height: 178, backgroundColor: tones[index % tones.length], borderRadius: 14,
        alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {[-2, -1, 1, 2].map(n => <View key={n} style={{ position: 'absolute',
          width: 76, height: 104, borderRadius: 4, backgroundColor: s.dark ? '#c0c3ac' : '#ffffff',
          opacity: Math.abs(n) === 2 ? .45 : .7,
          transform: [{ translateX: n * 30 }, { rotate: n * 7 + 'deg' }] }} />)}
        <Cover book={book} width={94} />
      </View>
      <Label lines={1} style={{ fontSize: 17, fontWeight: '500' }}>{book.title[p.lang]}</Label>
      <Label lines={1} style={{ fontSize: 13, color: s.muted }}>{book.author[p.lang]}</Label>
    </SoftPressable>)}
  </ScrollView>;
}

export function GenreCards({ books, select, compact = false }: {
  books: Book[]; select: (genre: Genre) => void; compact?: boolean;
}) {
  const s = useStyle(), { p, t } = s;
  const width = Math.min(330, useWindowDimensions().width - 74);
  const genres = [...new Set(books.flatMap(b => b.genre ? [b.genre] : []))];
  const tones = s.dark ? ['#293421', '#28333f', '#3a2d2a', '#333026', '#303444']
    : ['#e9eedf', '#e1eaf0', '#f1e2dd', '#eeeadb', '#e6e4ef'];
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 16 }}>
    {genres.map((genre, i) => {
      const members = books.filter(b => b.genre === genre);
      return <SoftPressable key={genre} accessibilityRole="button"
        accessibilityLabel={t[genre] + ', ' + members.length + ' ' + t.books}
        onPress={() => select(genre)} style={{ width: compact ? 240 : width, gap: 12 }}>
        <View style={{ height: compact ? 104 : 168, borderRadius: 14, overflow: 'hidden',
          backgroundColor: tones[i % tones.length], alignItems: 'center', justifyContent: 'center',
          flexDirection: 'row', paddingHorizontal: 22 }}>
          {members.slice(0, 3).map((book, n) => <View key={book.id} style={{
            marginHorizontal: -8, zIndex: n === 1 ? 2 : 1,
            transform: [{ rotate: members.length === 1 ? '0deg' : n === 0 ? '-8deg' : n === 2 ? '8deg' : '0deg' }],
          }}><Cover book={book} width={compact ? 52 : 82} /></View>)}
        </View>
        <Label lines={1} style={{ fontSize: 17, fontWeight: '500' }}>{t[genre]}</Label>
        <Label style={{ color: s.muted, fontSize: 13 }}>{members.length} {t.books}</Label>
      </SoftPressable>;
    })}
  </ScrollView>;
}

export function Discovery({ books, open, selectGenre, busy = false }: {
  books: Book[]; open: (b: Book) => void; selectGenre: (g: Genre) => void; busy?: boolean;
}) {
  const { t } = useStyle();
  const top = [...books].sort((a, b) => (b.readers ?? 0) - (a.readers ?? 0) || (b.rating ?? 0) - (a.rating ?? 0));
  return <View style={{ gap: 28 }}>
    <SectionHeading title={t.popular} subtitle={t.discoverSubtitle} />
    <BookRows books={top.slice(0, 10)} open={open} busy={busy} />
    {!!books.length && <>
      <SectionHeading title={books.some(b => b.genre) ? t.browseCollections : t.featuredBooks} subtitle={t.browseSubtitle} />
      {books.some(b => b.genre) ? <GenreCards books={books} select={selectGenre} /> : <FeaturedBooks books={books} open={open} busy={busy} />}
    </>}
  </View>;
}
