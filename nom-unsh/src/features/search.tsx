import { SoftPressable as Pressable } from '../ui/soft-pressable';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Modal,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Book, Genre, Preferences } from '../../../shared/reader';
import { reader } from '../api/reader';
import { useStyle } from '../theme/theme';
import { Button, Field, Icon, Label, Row } from '../ui/elements';
import { Bar, Pill } from '../ui/store';
import { Cover } from '../ui/cover';
import { ToolButton } from './profile';
import { Discovery } from './discovery';

const sorts = ['popular', 'newest', 'highest', 'lowest', 'sortAuthor'] as const;
type Filters = {
  sort: (typeof sorts)[number];
  rating: number;
  genre: Genre | 'all';
  language: 'all' | 'mn' | 'en';
  scope: 'all' | 'favorites' | Book['source'];
};
const clean: Filters = {
  sort: 'popular',
  rating: 0,
  genre: 'all',
  language: 'all',
  scope: 'all',
};
export const initialSearch = { q: '', rows: false, filters: clean };

export function Search({
  open,
  back,
  onError,
  update,
  autoFocus,
  state,
  setState,
  favorites,
  toggleFavorite,
  busy,
}: {
  open: (b: Book) => void;
  back: () => void;
  onError: () => void;
  update: (p: Partial<Preferences>) => void;
  autoFocus: boolean;
  state: typeof initialSearch;
  setState: (v: typeof initialSearch) => void;
  favorites: Set<string>;
  toggleFavorite: (b: Book) => void;
  busy: boolean;
}) {
  const s = useStyle(),
    { t, p } = s;
  const { q, rows, filters } = state;
  const [books, setBooks] = useState<Book[]>([]),
    [loading, setLoading] = useState(true),
    [editing, setEditing] = useState(autoFocus);
  const [failed, setFailed] = useState(false), [retry, setRetry] = useState(0), [more, setMore] = useState(false), [loadingMore, setLoadingMore] = useState(false);
  const generation = useRef(0);
  const [draft, setDraft] = useState<Filters | null>(null),
    [tab, selectTab] = useState<'sort' | 'rating' | 'genre' | 'language' | 'format'>('sort');
  const w = Math.min(useWindowDimensions().width - 36, 1000);
  const cols = w < 530 ? 2 : w < 780 ? 3 : 4;
  const coverWidth = Math.floor((w - (cols - 1) * 16) / cols);
  const history = p.searchHistory ?? [];
  useEffect(() => {
    let live = true;
    generation.current++;
    setLoading(true); setBooks([]); setFailed(false); setMore(false); setLoadingMore(false);
    const timer = setTimeout(
      () =>
        reader
          .search(q)
          .then((result) => {
            if (live) { setBooks(result); setMore(result.length === 40); }
          })
          .catch(() => {
            if (live) {
              setBooks([]);
              setFailed(true);
            }
          })
          .finally(() => {
            if (live) setLoading(false);
          }),
      140,
    );
    return () => {
      live = false; generation.current++;
      clearTimeout(timer);
    };
  }, [q, retry]);
  async function loadMore() {
    if (loadingMore || loading) return;
    const current = generation.current;
    setLoadingMore(true); setFailed(false);
    try {
      const result = await reader.search(q, books.length);
      if (current === generation.current) {
        setBooks(previous => [...previous, ...result.filter(b => !previous.some(old => old.id === b.id))]);
        setMore(result.length === 40);
      }
    } catch { if (current === generation.current) setFailed(true); }
    finally { if (current === generation.current) setLoadingMore(false); }
  }
  function remember(query: string) {
    const term = query.trim();
    if (term) update({ searchHistory: [term, ...history.filter((h) => h !== term)].slice(0, 10) });
  }
  function submit(term: string) {
    remember(term);
    setState({ ...state, q: term });
    setEditing(false);
    Keyboard.dismiss();
  }
  const visible = books
    .filter((b) => {
      const language = filters.language;
      const hasLanguage = language === 'all' || b.languages?.includes(language);
      return (
        (b.rating ?? 0) >= filters.rating &&
        (filters.genre === 'all' || filters.genre === b.genre) &&
        hasLanguage &&
        (filters.scope === 'all' ||
          (filters.scope === 'favorites' ? favorites.has(b.id) : b.source === filters.scope))
      );
    })
    .sort((a, b) => {
      switch (filters.sort) {
        case 'newest':
          return (b.publishedAt ?? 0) - (a.publishedAt ?? 0);
        case 'highest':
          return (b.rating ?? 0) - (a.rating ?? 0);
        case 'lowest':
          return (a.rating ?? 0) - (b.rating ?? 0);
        case 'sortAuthor':
          return a.author[p.lang].localeCompare(b.author[p.lang]);
        default:
          return (b.readers ?? 0) - (a.readers ?? 0);
      }
    });
  const historyMode = editing && !q;
  const browse = !q && !editing && filters.genre === 'all' && filters.language === 'all' &&
    filters.rating === 0 && filters.scope === 'all' && filters.sort === 'popular';
  const discover = <Discovery books={visible} busy={busy} open={open}
    selectGenre={genre => { setEditing(false); setState({ ...state, filters: { ...filters, genre } }); }} />;

  return (
    <>
      {!autoFocus && <Label style={{ fontSize: 32, fontWeight: '600', letterSpacing: -.7 }}>{t.exploreTab}</Label>}
      <Row style={{ flexWrap: 'nowrap', gap: 10 }}>
        <ToolButton label={t.back} icon="arrow" onPress={back} />
        <Row
          style={{
            flex: 1,
            flexWrap: 'nowrap',
            backgroundColor: s.chip,
            paddingLeft: 16,
            paddingRight: 4,
            minHeight: 52,
            borderRadius: 28,
            borderWidth: 1,
            borderColor: editing ? s.inkAccent : s.edge,
            boxShadow: s.insetShadow,
          }}
        >
          <Icon name="search" color={editing ? s.inkAccent : s.muted} size={17} />
          <Field
            accessibilityLabel={t.find}
            autoFocus={autoFocus}
            returnKeyType="search"
            placeholder={t.searchBooks}
            maxLength={150}
            value={q}
            onFocus={() => setEditing(true)}
            onSubmitEditing={() => submit(q)}
            onChangeText={(v) => setState({ ...state, q: v })}
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 46,
              borderWidth: 0,
              boxShadow: undefined,
              backgroundColor: 'transparent',
              paddingHorizontal: 0,
            }}
          />
          {!!q && (
            <ToolButton
              label={t.remove}
              icon="close"
              onPress={() => {
                setState({ ...state, q: '' });
                setEditing(true);
              }}
            />
          )}
          <ToolButton
            label={t.filters}
            icon="settings"
            color={s.inkAccent}
            onPress={() => {
              Keyboard.dismiss();
              setDraft(filters);
              selectTab('sort');
            }}
          />
        </Row>
      </Row>
      <View style={{ padding: 14, borderRadius: 16, backgroundColor: s.wash, gap: 8 }}>
        <Label style={{ color: s.muted, fontSize: 13, lineHeight: 20 }}>{t.approvedSearchHint}</Label>
      </View>
      {failed && <View style={{ gap: 10 }}><Label>{t.searchFailed}</Label>
        <Button label={t.retrySearch} onPress={() => books.length ? loadMore() : setRetry(n => n + 1)} /></View>}
      {!editing && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {(['genre', 'language', 'rating', 'format'] as const).map(value => <Pressable key={value}
          accessibilityRole="button" onPress={() => { setDraft(filters); selectTab(value); }}
          style={{ backgroundColor: s.wash, paddingHorizontal: 16, minHeight: 40, borderRadius: 22, justifyContent: 'center' }}>
          <Label style={{ fontWeight: '500' }}>{t[value]}</Label>
        </Pressable>)}
      </ScrollView>}
      {browse ? <>
        <Pressable accessibilityRole="button" onPress={() => { setDraft(filters); selectTab('language'); }}
          style={{ flexDirection: 'row', alignItems: 'center', padding: 18, gap: 14, borderRadius: 14, backgroundColor: s.surface }}>
          <Icon name="book" color={s.text} size={25} />
          <View style={{ flex: 1, gap: 6 }}>
            <Label style={{ fontWeight: '600', fontSize: 15 }}>{t.discoverLanguages}</Label>
            <Label style={{ color: s.muted, lineHeight: 20, fontSize: 13 }}>{t.discoverLanguagesHint}</Label>
          </View>
          <Icon name="next" color={s.muted} size={18} />
        </Pressable>
        {loading ? <ActivityIndicator color={s.accent} /> : discover}
      </> : historyMode ? (
        <>
          <Row style={{ justifyContent: 'space-between' }}>
            <Label style={{ fontWeight: '700', fontSize: 18 }}>{t.previous}</Label>
            {!!history.length && (
              <ToolButton
                label={t.clearAll}
                icon="close"
                onPress={() => update({ searchHistory: [] })}
              />
            )}
          </Row>
          {!history.length && <Label style={{ color: s.muted }}>{t.noHistory}</Label>}
          {history.map((h) => (
            <Row key={h} style={{ flexWrap: 'nowrap', borderBottomWidth: 1, borderColor: s.line }}>
              <Pressable
                accessibilityRole="button"
                onPress={() => submit(h)}
                style={{ flex: 1, paddingVertical: 12 }}
              >
                <Label>{h}</Label>
              </Pressable>
              <ToolButton
                label={t.remove + ' ' + h}
                icon="close"
                onPress={() => update({ searchHistory: history.filter((x) => x !== h) })}
              />
            </Row>
          ))}
          <Button label={t.allResults} onPress={() => submit('')} />
          {!loading && discover}
        </>
      ) : (
        <>
          <Row>
            <Label style={{ flex: 1, fontWeight: '700', fontSize: 18 }}>{t.showIn}</Label>
            {(['grid', 'list'] as const).map((v, i) => (
              <ToolButton
                key={v}
                icon={v}
                label={t[v]}
                selected={rows === !!i}
                color={rows === !!i ? s.inkAccent : s.muted}
                onPress={() => setState({ ...state, rows: !!i })}
              />
            ))}
          </Row>
          {loading ? (
            <ActivityIndicator color={s.accent} />
          ) : !visible.length ? (
            <Label>{failed ? t.searchFailed : t.searchEmpty}</Label>
          ) : (
            <Row style={{ gap: 16, alignItems: 'flex-start' }}>
              {visible.map((b) => (
                <View
                  key={b.id}
                  style={{
                    width: rows ? '100%' : coverWidth,
                    padding: 10,
                    borderRadius: 16,
                    backgroundColor: s.surface,
                    borderWidth: 1,
                    borderColor: s.edge,
                    boxShadow: s.shadow,
                  }}
                >
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => {
                      remember(q);
                      open(b);
                    }}
                    style={{ flexDirection: rows ? 'row' : 'column', gap: 10 }}
                  >
                    <Cover book={b} width={rows ? 96 : coverWidth - 20} />
                    <View style={{ flex: rows ? 1 : undefined, gap: 6, paddingVertical: 3 }}>
                      <Label lines={2} style={{ fontWeight: '700', fontSize: 16 }}>
                        {b.title[p.lang]}
                      </Label>
                      <Label lines={1} style={{ fontSize: 13, color: s.muted }}>
                        {b.author[p.lang]}
                      </Label>
                      <Row>
                        <Icon name="star" color={s.accent} filled size={14} />
                        <Label style={{ fontSize: 13 }}>
                          {b.rating ? b.rating.toFixed(1) : '—'}
                        </Label>
                      </Row>
                      {rows && b.genre && (
                        <Label
                          style={{
                            alignSelf: 'flex-start',
                            fontSize: 12,
                            backgroundColor: s.chip,
                            borderRadius: 12,
                            paddingHorizontal: 10,
                            paddingVertical: 4,
                            borderWidth: 1,
                            borderColor: s.edge,
                          }}
                        >
                          {t[b.genre]}
                        </Label>
                      )}
                    </View>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={favorites.has(b.id) ? t.unlike : t.like}
                    accessibilityState={{ selected: favorites.has(b.id) }}
                    disabled={busy}
                    onPress={() => toggleFavorite(b)}
                    hitSlop={4}
                    style={{
                      position: 'absolute',
                      right: 16,
                      top: 16,
                      width: 32,
                      height: 32,
                      borderRadius: 16,
                      backgroundColor: rows ? s.chip : '#1b1a18ad',
                      borderWidth: rows ? 1 : 0,
                      borderColor: s.edge,
                      boxShadow: rows ? s.controlShadow : undefined,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon
                      name="heart"
                      color={favorites.has(b.id) ? s.accent : rows ? s.muted : '#fff'}
                      size={16}
                      filled={favorites.has(b.id)}
                    />
                  </Pressable>
                </View>
              ))}
            </Row>
          )}
        </>
      )}
      {more && !loading && <Button label={loadingMore ? t.working : t.loadMore} disabled={loadingMore} onPress={loadMore} />}
      {draft && (
      <Modal visible animationType="slide" onRequestClose={() => setDraft(null)}>
          <SafeAreaView style={{ flex: 1, backgroundColor: s.paper }}>
            <View
              style={{
                width: '100%',
                alignSelf: 'center',
                maxWidth: 600,
                flex: 1,
                padding: 16,
                gap: 16,
              }}
            >
              <Bar title={t.filters} back={() => setDraft(null)} />
              <View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8 }}
                >
                  {(['sort', 'rating', 'genre', 'language', 'format'] as const).map((k) => (
                    <Pill key={k} label={t[k]} selected={tab === k} press={() => selectTab(k)} />
                  ))}
                </ScrollView>
              </View>
              <ScrollView contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
                <View style={{ backgroundColor: s.surface, borderRadius: 16, borderWidth: 1, borderColor: s.edge, boxShadow: s.shadow, padding: 18, gap: 14 }}>
                  <Label style={{ fontWeight: '700', fontSize: 18 }}>{t[tab]}</Label>
                  {tab === 'sort' &&
                    sorts.map((k) => (
                      <Pressable
                        key={k}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: k === draft.sort }}
                        onPress={() => setDraft({ ...draft, sort: k })}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 42 }}
                      >
                        <View
                          style={{
                            width: 19,
                            height: 19,
                            borderRadius: 10,
                            borderWidth: 2,
                            borderColor: s.accent,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {draft.sort === k && (
                            <View
                              style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: s.accent }}
                            />
                          )}
                        </View>
                        <Label>{t[k]}</Label>
                      </Pressable>
                    ))}
                  {tab === 'rating' && (
                    <Row>
                      {[0, 1, 2, 3, 4, 5].map((k) => (
                        <Pill
                          key={k}
                          label={k ? '★ ' + k + ' ' + t.starsAbove : t.all}
                          selected={draft.rating === k}
                          press={() => setDraft({ ...draft, rating: k })}
                        />
                      ))}
                    </Row>
                  )}
                  {tab === 'genre' && (
                    <Row>
                      {(['all', 'novel', 'stories', 'letters', 'poetry', 'essays'] as const).map((k) => (
                        <Pill
                          key={k}
                          label={t[k]}
                          selected={draft.genre === k}
                          press={() => setDraft({ ...draft, genre: k })}
                        />
                      ))}
                    </Row>
                  )}
                  {tab === 'language' && (
                    <Row>
                      {(['all', 'mn', 'en'] as const).map((k) => (
                        <Pill
                          key={k}
                          label={k === 'all' ? t.all : k === 'mn' ? t.mnLang : t.enLang}
                          selected={draft.language === k}
                          press={() => setDraft({ ...draft, language: k })}
                        />
                      ))}
                    </Row>
                  )}
                  {tab === 'format' && (
                    <Row>
                      {(['all', 'favorites', 'pdf', 'epub', 'manuscript'] as const).map((k) => (
                        <Pill
                          key={k}
                          label={k === 'pdf' || k === 'epub' ? k.toUpperCase() : t[k]}
                          selected={draft.scope === k}
                          press={() => setDraft({ ...draft, scope: k })}
                        />
                      ))}
                    </Row>
                  )}
                </View>
              </ScrollView>
              <Row>
                <View style={{ flex: 1 }}>
                  <Button label={t.reset} onPress={() => setDraft(clean)} />
                </View>
                <View style={{ flex: 1 }}>
                  <Button
                    active
                    label={t.apply}
                    onPress={() => {
                      setState({ ...state, filters: draft });
                      setDraft(null);
                      setEditing(false);
                    }}
                  />
                </View>
              </Row>
            </View>
          </SafeAreaView>
        </Modal>
      )}
    </>
  );
}
