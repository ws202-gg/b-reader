import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  useWindowDimensions,
  View,
} from 'react-native';
import type { Book, BookReview, Detail } from '../../../shared/reader';
import { reader } from '../api/reader';
import { useStyle } from '../theme/theme';
import { Cover } from '../ui/cover';
import { Bar, Pill, Sheet, Success } from '../ui/store';
import { Button, Field, Icon, Label, Row } from '../ui/elements';
import { ToolButton } from './profile';
import { forSale, formatPrice } from './purchase';

type JacketBook = Pick<Book, 'title' | 'author' | 'art' | 'genre' | 'source' | 'rating'>;
export function BookHeading({ book, small = false }: { book: JacketBook; small?: boolean }) {
  const s = useStyle(),
    { p, t } = s;
  return (
    <Row style={{ flexWrap: 'nowrap', alignItems: 'flex-start', gap: 14 }}>
      <Cover book={book} width={small ? 84 : 125} />
      <View style={{ flex: 1, gap: 9, paddingTop: 3 }}>
        <Label style={{ fontWeight: '700', fontSize: small ? 17 : 22, lineHeight: small ? 23 : 29 }}>
          {book.title[p.lang] || t.untitled}
        </Label>
        <Label style={{ fontSize: 14, color: s.inkAccent }}>{book.author[p.lang]}</Label>
        {small && (
          <Label style={{ fontSize: 13, color: s.muted }}>
            ★ {book.rating ? book.rating.toFixed(1) : '—'}
          </Label>
        )}
        <Row>
          {[
            book.genre ? t[book.genre] : '',
            book.source === 'manuscript' ? t.manuscript : book.source.toUpperCase(),
          ]
            .filter(Boolean)
            .map((k) => (
              <Label
                key={k}
                style={{
                  fontSize: 11,
                  backgroundColor: s.chip,
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: s.edge,
                  color: s.muted,
                }}
              >
                {k}
              </Label>
            ))}
        </Row>
      </View>
    </Row>
  );
}

function RatingSummary({ items }: { items: BookReview[] }) {
  const s = useStyle(),
    average = items.length ? items.reduce((sum, r) => sum + r.stars, 0) / items.length : 0;
  return (
    <Row
      style={{
        gap: 16,
        flexWrap: 'nowrap',
        padding: 18,
        borderRadius: 16,
        backgroundColor: s.surface,
        borderWidth: 1,
        borderColor: s.edge,
        boxShadow: s.shadow,
      }}
    >
      <View
        style={{
          alignItems: 'center',
          gap: 4,
          paddingRight: 16,
          borderRightWidth: 1,
          borderColor: s.line,
        }}
      >
        <Label style={{ fontSize: 38, fontWeight: '700' }}>{average ? average.toFixed(1) : '—'}</Label>
        <Label style={{ color: s.accent, fontSize: 18 }}>
          {'★'.repeat(Math.round(average))}
          {'☆'.repeat(5 - Math.round(average))}
        </Label>
        <Label style={{ fontSize: 12, color: s.muted }}>
          {items.length} {s.t.reviewNoun}
        </Label>
      </View>
      <View style={{ flex: 1, gap: 5 }}>
        {[5, 4, 3, 2, 1].map((n) => (
          <Row key={n} style={{ flexWrap: 'nowrap' }}>
            <Label style={{ fontSize: 12 }}>{n}</Label>
            <View style={{ flex: 1, height: 5, backgroundColor: s.line, borderRadius: 4, boxShadow: s.insetShadow }}>
              <View
                style={{
                  height: 5,
                  borderRadius: 4,
                  backgroundColor: s.accent,
                  width: `${(items.filter((r) => r.stars === n).length * 100) / (items.length || 1)}%`,
                }}
              />
            </View>
          </Row>
        ))}
      </View>
    </Row>
  );
}

export function BookReviews({
  book,
  back,
  loaded,
}: {
  book: Detail;
  back: () => void;
  loaded?: (r: BookReview[]) => void;
}) {
  const s = useStyle(),
    { t } = s;
  const [items, setItems] = useState<BookReview[]>(),
    [filter, setFilter] = useState(0),
    [writing, setWriting] = useState(false);
  const [stars, setStars] = useState(0),
    [body, setBody] = useState(''),
    [success, setSuccess] = useState(false);
  const [error, setError] = useState(false),
    [busy, setBusy] = useState(false),
    [retry, setRetry] = useState(0),
    lock = useRef(false);
  useEffect(() => {
    let current = true;
    reader
      .reviews(book.id)
      .then((r) => {
        if (current) setItems(r);
      })
      .catch(() => {
        if (current) setError(true);
      });
    return () => {
      current = false;
    };
  }, [book.id, retry]);
  function write() {
    const own = items?.find((r) => r.mine);
    setStars(own?.stars ?? 0);
    setBody(own?.text ?? '');
    setError(false);
    setWriting(true);
  }
  async function submit() {
    if (!stars || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(false);
    try {
      const r = await reader.rate(book.id, stars, body);
      setItems(r);
      loaded?.(r);
      setSuccess(true);
      setFilter(0);
    } catch {
      setError(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function closeSuccess() {
    setSuccess(false);
    setWriting(false);
  }
  const visible = items?.filter((r) => !filter || r.stars === filter);
  return (
    <View style={{ gap: 18 }}>
      <Bar
        title={writing ? t.rateBook : t.reviews}
        back={() => {
          if (!busy) {
            if (writing) {
              setError(false);
              setWriting(false);
            } else back();
          }
        }}
      />
      {error && (
        <View style={{ gap: 8 }}>
          <Label>{t.failed}</Label>
          {!writing && (
            <Button
              label={t.retry}
              onPress={() => {
                setError(false);
                setRetry((n) => n + 1);
              }}
            />
          )}
        </View>
      )}
      {writing ? (
        <>
          <BookHeading book={book} small />
          <View
            style={{
              alignItems: 'center',
              gap: 14,
              padding: 20,
              borderRadius: 16,
              backgroundColor: s.surface,
              borderWidth: 1,
              borderColor: s.edge,
              boxShadow: s.shadow,
            }}
          >
            <Label style={{ fontWeight: '700', fontSize: 19 }}>{t.rateBook}</Label>
            <Row>
              {[1, 2, 3, 4, 5].map((n) => (
                <Pressable
                  key={n}
                  accessibilityRole="button"
                  accessibilityLabel={String(n) + ' / 5'}
                  accessibilityState={{ selected: n === stars }}
                  onPress={() => setStars(n)}
                  style={{ padding: 3 }}
                >
                  <Icon
                    name="star"
                    size={34}
                    filled={n <= stars}
                    color={n <= stars ? s.accent : s.muted}
                  />
                </Pressable>
              ))}
            </Row>
          </View>
          <Label style={{ fontWeight: '600' }}>{t.experience}</Label>
          <Field
            accessibilityLabel={t.experience}
            multiline
            maxLength={2000}
            value={body}
            onChangeText={setBody}
            style={{ minHeight: 140, textAlignVertical: 'top' }}
          />
          <Row>
            <View style={{ flex: 1 }}>
              <Button
                label={t.cancel}
                disabled={busy}
                onPress={() => {
                  setWriting(false);
                  setError(false);
                }}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button active label={t.submit} disabled={!stars || busy} onPress={submit} />
            </View>
          </Row>
        </>
      ) : items ? (
        <>
          <RatingSummary items={items} />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            {[0, 5, 4, 3, 2, 1].map((n) => (
              <Pill
                key={n}
                label={'★ ' + (n || t.all)}
                selected={n === filter}
                press={() => setFilter(n)}
              />
            ))}
          </ScrollView>
          <Button label={t.rateBook} icon="star" onPress={write} />
          {!visible?.length && (
            <Label style={{ color: s.muted }}>{filter ? t.noMatchingReviews : t.noReviews}</Label>
          )}
          {visible?.map((r) => (
            <View
              key={r.id}
              style={{
                backgroundColor: s.surface,
                borderRadius: 24,
                borderWidth: 1,
                borderColor: s.edge,
                boxShadow: s.shadow,
                padding: 16,
                gap: 9,
              }}
            >
              <Row>
                <View
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 17,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: s.banner,
                    borderWidth: 1,
                    borderColor: s.edge,
                    boxShadow: s.controlShadow,
                  }}
                >
                  <Icon name="profile" color={s.inkAccent} size={17} />
                </View>
                <Label style={{ fontWeight: '600', flex: 1 }}>
                  {r.mine ? t.you : t.reader + ' ' + r.name}
                </Label>
                <Label style={{ color: s.inkAccent }}>★ {r.stars}</Label>
              </Row>
              {!!r.text && <Label style={{ lineHeight: 21 }}>{r.text}</Label>}
              <Label style={{ fontSize: 12, color: s.muted }}>
                {new Date(r.date).toLocaleDateString(pLocale(s.p.lang))}
              </Label>
            </View>
          ))}
        </>
      ) : (
        !error && <ActivityIndicator color={s.accent} />
      )}
      {success && (
        <Success
          title={t.reviewDone}
          message={t.reviewThanks}
          icon="chat"
          label="OK"
          close={closeSuccess}
          action={closeSuccess}
        />
      )}
    </View>
  );
}
const pLocale = (lang: string) => (lang === 'mn' ? 'mn-MN' : 'en-US');

function ShareBook({ book, close }: { book: Detail; close: () => void }) {
  const s = useStyle(),
    { t, p } = s;
  const [error, setError] = useState(false),
    [copied, setCopied] = useState(false);
  const url =
    Platform.OS === 'web' && book.published
      ? new URL(globalThis.location.pathname, globalThis.location.origin)
      : null;
  if (url) url.searchParams.set('book', book.id);
  const message = [book.title[p.lang], book.author[p.lang], url?.href].filter(Boolean).join(' · ');
  async function send(channel: string) {
    setError(false);
    try {
      if (channel === 'copy') {
        await navigator.clipboard.writeText(message);
        setCopied(true);
        return;
      }
      if (channel === 'more') {
        if (Platform.OS === 'web') await navigator.share({ text: message });
        else await Share.share({ message });
      } else
        await Linking.openURL(
          channel === 'email'
            ? 'mailto:?body=' + encodeURIComponent(message)
            : 'https://wa.me/?text=' + encodeURIComponent(message),
        );
      close();
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) setError(true);
    }
  }
  const channels = [
    ['WhatsApp', 'wa', '#1c994c', 'W'],
    [t.email, 'email', '#7258ae', '@'],
  ];
  if (Platform.OS === 'web' && navigator.clipboard)
    channels.push([copied ? t.copied : t.copy, 'copy', '#425e91', '⧉']);
  if (Platform.OS !== 'web' || typeof navigator.share === 'function')
    channels.push([t.shareMore, 'more', '#5a626b', '•••']);
  return (
    <Sheet close={close}>
      <Label style={{ fontSize: 20, fontWeight: '700', textAlign: 'center' }}>{t.share}</Label>
      <Row style={{ justifyContent: 'space-around' }}>
        {channels.map(([label, key, color, mark]) => (
          <Pressable
            key={key}
            accessibilityRole="button"
            onPress={() => send(key)}
            style={{ alignItems: 'center', gap: 6, padding: 4 }}
          >
            <View
              style={{
                width: 48,
                height: 48,
                borderRadius: 18,
                backgroundColor: color,
                borderWidth: 1,
                borderColor: s.edge,
                boxShadow: s.controlShadow,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Label style={{ color: '#fff', fontSize: 20, fontWeight: '700' }}>{mark}</Label>
            </View>
            <Label style={{ fontSize: 12 }}>{label}</Label>
          </Pressable>
        ))}
      </Row>
      {error && <Label>{t.failed}</Label>}
      {Platform.OS === 'web' && !navigator.clipboard && (
        <Field accessibilityLabel={t.sharedText} value={message} editable selectTextOnFocus />
      )}
    </Sheet>
  );
}

export function BookDetails({
  book,
  scrollTop,
  books,
  open,
  back,
  read,
  save,
  busy,
  children,
}: {
  book: Detail;
  books: Book[];
  scrollTop: () => void;
  open: (b: Book) => void;
  back: () => void;
  read: () => void;
  save: () => void;
  busy: boolean;
  children?: ReactNode;
}) {
  const s = useStyle(),
    { t, p } = s,
    [screen, setScreen] = useState<'detail' | 'about' | 'reviews'>('detail'),
    [share, setShare] = useState(false);
  useEffect(scrollTop, [screen, scrollTop]);
  const [items, setItems] = useState<BookReview[]>(),
    [loadError, setLoadError] = useState(false),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    reader
      .reviews(book.id)
      .then((r) => {
        if (live) {
          setItems(r);
          setLoadError(false);
        }
      })
      .catch(() => {
        if (live) setLoadError(true);
      });
    return () => {
      live = false;
    };
  }, [book.id, retry]);
  const [tab, setTab] = useState<'synopsis' | 'details' | 'author'>('synopsis');
  const heroWidth = Math.min(useWindowDimensions().width - 56, 564);
  const excerpt = book.chapter.text[p.lang].trim() || t.noExcerpt;
  const format = book.source === 'manuscript' ? t.manuscript : book.source.toUpperCase();
  const facts = [
    [t.author, book.author[p.lang]],
    [t.genre, book.genre ? t[book.genre] : '—'],
    [t.format, format],
    [t.visibility, book.hiddenByAdmin ? (p.lang === 'mn' ? 'Админ нуусан' : 'Hidden by admin') : book.approvalStatus === 'pending' ? t.reviewPending : book.approvalStatus === 'rejected' ? t.reviewRejected : book.published ? t.public : t.private],
    [t.progress, Math.round(book.progress) + '%'],
  ];
  if (book.languages?.length)
    facts.push([t.language, book.languages.map((l) => (l === 'mn' ? t.mnLang : t.enLang)).join(', ')]);
  if (book.pages) facts.push([t.page, String(book.pages)]);
  const average = items?.length ? items.reduce((a, b) => a + b.stars, 0) / items.length : book.rating;
  if (screen === 'reviews')
    return <BookReviews book={book} back={() => setScreen('detail')} loaded={setItems} />;
  if (screen === 'about')
    return (
      <View style={{ gap: 22 }}>
        <Bar title={t.aboutBook} back={() => setScreen('detail')} />
        <Label style={{ lineHeight: 24 }}>{excerpt}</Label>
        <Row style={{ borderTopWidth: 1, borderColor: s.line, paddingTop: 18, gap: 12 }}>
          {facts.map(([k, v]) => (
            <View key={k} style={{ width: '47%', gap: 6, marginBottom: 8 }}>
              <Label style={{ fontWeight: '700' }}>{k}</Label>
              <Label>{v}</Label>
            </View>
          ))}
        </Row>
      </View>
    );
  return (
    <View style={{ gap: 18 }}>
      <Bar title={t.detail} back={back}>
        <ToolButton
          label={book.saved ? t.inShelf : t.toShelf}
          icon={book.saved ? 'savedBookmark' : 'bookmark'}
          disabled={busy || book.saved}
          onPress={save}
        />
      </Bar>
      <View
        style={{
          borderRadius: 4,
          overflow: 'hidden',
          alignSelf: 'center',
          marginVertical: 6,
          boxShadow: s.shadow,
        }}
      >
        <Cover book={book} width={Math.min(194, heroWidth * 0.56)} />
      </View>
      <View style={{ alignItems: 'center', gap: 8 }}>
        <Label style={{ fontSize: 26, fontWeight: '700', textAlign: 'center', letterSpacing: -0.6 }}>
          {book.title[p.lang]}
        </Label>
        <Label style={{ fontSize: 16, color: s.muted }}>
          {t.author} · {book.author[p.lang]}
        </Label>
      </View>
      <Row
        style={{
          backgroundColor: s.chip,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: s.edge,
          boxShadow: s.shadow,
          paddingVertical: 20,
          flexWrap: 'nowrap',
          gap: 0,
        }}
      >
        {[
          [t.page, book.pages ? String(book.pages) : '—'],
          // Before purchase the price takes the reading-progress slot.
          forSale(book) ? [t.price, formatPrice(book.price)] : [t.progress, Math.round(book.progress) + '%'],
          [t.reviewNoun, String(items?.length ?? book.reviewCount ?? 0)],
          [t.rating, average ? '★ ' + average.toFixed(1) : '—'],
        ].map(([k, v], i) => (
          <View
            key={k}
            style={{
              flex: 1,
              alignItems: 'center',
              gap: 7,
              borderLeftWidth: i ? 1 : 0,
              borderColor: s.line,
            }}
          >
            <Label style={{ fontSize: 12, color: s.muted }}>{k}</Label>
            <Label style={{ fontWeight: '700', fontSize: 16, color: k === t.price ? s.inkAccent : s.text }}>{v}</Label>
          </View>
        ))}
      </Row>
      <View
        style={{
          backgroundColor: s.surface,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: s.edge,
          boxShadow: s.shadow,
          padding: 18,
          gap: 14,
        }}
      >
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {(['synopsis', 'details', 'author', 'reviews'] as const).map((v, i) => (
            <Pill
              key={v}
              label={
                [
                  p.lang === 'mn' ? 'Тойм' : 'Synopsis',
                  p.lang === 'mn' ? 'Мэдээлэл' : 'Details',
                  t.author,
                  p.lang === 'mn' ? 'Сэтгэгдэл' : 'Review',
                ][i]
              }
              selected={tab === v}
              press={() => (v === 'reviews' ? setScreen('reviews') : setTab(v))}
            />
          ))}
        </ScrollView>
        {tab === 'synopsis' && (
          <Label style={{ fontSize: 16, lineHeight: 25, color: s.muted }}>
            {excerpt}
          </Label>
        )}
        {tab === 'details' && (
          <View style={{ gap: 12 }}>
            {facts.map(([k, v]) => (
              <Row key={k} style={{ justifyContent: 'space-between' }}>
                <Label style={{ color: s.muted }}>{k}</Label>
                <Label>{v}</Label>
              </Row>
            ))}
          </View>
        )}
        {tab === 'author' && (
          <View style={{ gap: 12 }}>
            <Label style={{ fontSize: 22, fontWeight: '600' }}>{book.author[p.lang]}</Label>
            {books
              .filter((b) => b.author[p.lang] === book.author[p.lang] && b.id !== book.id)
              .map((b) => (
                <Pressable key={b.id} accessibilityRole="button" onPress={() => open(b)}>
                  <Label>{b.title[p.lang]}</Label>
                </Pressable>
              ))}
          </View>
        )}
      </View>
      <Button
        active
        disabled={busy}
        label={t.startReading}
        onPress={read}
      />
      <Button compact icon="share" label={t.share} onPress={() => setShare(true)} />
      {children}
      {share && <ShareBook book={book} close={() => setShare(false)} />}
    </View>
  );
}
