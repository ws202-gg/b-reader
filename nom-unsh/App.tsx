import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  Linking,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  useColorScheme,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { SoftPressable } from './src/ui/soft-pressable';
import { StatusBar } from 'expo-status-bar';
import type { Book, Detail, Genre, Preferences, Purchase, ReaderAccount } from '../shared/reader';
import { ApiError, accountApi, reader } from './src/api/reader';
import { appearance, Appearance, brand, defaults } from './src/theme/theme';
import { Button, Icon, Label, Row, type IconName } from './src/ui/elements';
import { Library, ReadingList, Shelf } from './src/features/library';
import { Search, initialSearch } from './src/features/search';
import { BookDetails } from './src/features/book-details';
import { Payment, PaymentSuccess, PurchaseBar, forSale } from './src/features/purchase';
import { ReceiptScreen, receiptBackground } from './src/features/receipt';
import { ImportHub } from './src/features/import-hub';
import { SavedLibrary } from './src/features/saved-library';
import { Collections } from './src/features/collections';
import { Settings } from './src/features/settings';
import { AccountScreen } from './src/features/account';
import { LoginScreen } from './src/features/login';
import { RegisterScreen } from './src/features/register';
import { WelcomeScreen } from './src/features/welcome';
import { Editor } from './src/features/manuscript';
import { Reader } from './src/features/reader';
import { PublicationFields, PublicationStatus, emptyRights, canSubmitPublication } from './src/features/publication';
import { ImportBook } from './src/features/import';

import { Avatar, PersonalShelf, Profile, ToolButton, type PersonalScreen } from './src/features/profile';

type Screen =
  | PersonalScreen
  | 'importHub'
  | 'savedLibrary'
  | 'collections'
  | 'library'
  | 'readingList'
  | 'favorites'
  | 'search'
  | 'settings'
  | 'detail'
  | 'payment'
  | 'paid'
  | 'receipt'
  | 'editor'
  | 'read'
  | 'import'
  | 'account'
  | 'login'
  | 'register'
  | 'welcome';
export default function App() {
  const [session, setSession] = useState(0);
  const tourFinished = useRef(false);
  return (
    <SafeAreaProvider>
      <Workspace key={session} showWelcome={!tourFinished.current} onWelcomeFinished={() => { tourFinished.current = true; }} onIdentityChange={() => setSession((n) => n + 1)} />
    </SafeAreaProvider>
  );
}
function Workspace({ onIdentityChange, showWelcome, onWelcomeFinished }: {
  onIdentityChange: () => void; showWelcome: boolean; onWelcomeFinished: () => void;
}) {
  const [keyboardShown, setKeyboardShown] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardShown(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardShown(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const [account, setAccount] = useState<ReaderAccount | null>(null);
  const [p, setPreferences] = useState(defaults),
    s = appearance(p, useColorScheme(), reduceMotion),
    { t } = s;
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const desktop = windowWidth > 760;
  const [screen, setScreen] = useState<Screen>(showWelcome ? 'welcome' : 'library'),
    [books, setBooks] = useState<Book[]>([]),
    [latest, setLatest] = useState<Book[]>([]),
    [book, setBook] = useState<Detail>(),
    [purchase, setPurchase] = useState<Purchase>(),
    [ready, setReady] = useState(false);
  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (live) setReduceMotion(value);
    }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { live = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    if (reduceMotion) {
      fade.setValue(1);
      return;
    }
    fade.setValue(0);
    const transition = Animated.timing(fade, {
      toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web',
    });
    transition.start();
    return () => transition.stop();
  }, [screen, reduceMotion, fade]);
  const [initialPosition, setInitialPosition] = useState(0);
  const personalBack = useRef<Screen>('profile');
  const settingsBack = useRef<Screen>('library');
  const [searchState, setSearchState] = useState(initialSearch);
  const [focusSearch, setFocusSearch] = useState(false);
  const [error, setError] = useState(false),
    [busy, setBusy] = useState(false),
    [rights, setRights] = useState(emptyRights);
  const origin = useRef<Screen>('library'),
    readBack = useRef<Screen>('library'),
    pending = useRef(false);
  const prefs = useRef(p),
    savedPrefs = useRef(p),
    writes = useRef(Promise.resolve());
  const onError = useCallback(() => setError(true), []);
  const run = useCallback(async (work: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(false);
    try {
      await work();
    } catch {
      setError(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, []);
  const load = useCallback(
    () =>
      run(async () => {
        const linked = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('book') : null;
        const currentAccount = await accountApi.current();
        setAccount(currentAccount);
        const [list, catalog, data] = await Promise.all([
          reader.library(),
          reader.latest(),
          reader.preferences(),
        ]);
        setLatest(catalog);
        setBooks(list);
        prefs.current = { ...defaults, ...data.preferences, theme: 'editorial' };
        savedPrefs.current = prefs.current;
        setPreferences(prefs.current);
        setReady(true);
        if (linked) {
          const detail = await reader.detail(linked);
          setBook(detail);
          setScreen(current => current === 'library' ? 'detail' : current);
        }
      }),
    [run],
  );
  useEffect(() => {
    load();
  }, [load]);
  async function refresh() {
    setBooks(await reader.library());
  }
  function update(change: Partial<Preferences>) {
    const next = { ...prefs.current, ...change };
    prefs.current = next;
    setPreferences(next);
    writes.current = writes.current
      .catch(() => {})
      .then(() => reader.setPreferences(next))
      .then(() => { savedPrefs.current = next; })
      .catch(() => {
        if (prefs.current === next) {
          prefs.current = savedPrefs.current;
          setPreferences(savedPrefs.current);
        }
        setError(true);
      });
  }
  function go(next: Screen) {
    setRights(emptyRights);
    setError(false);
    setScreen(next);
  }
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollTop = useCallback(() => scrollRef.current?.scrollTo({ y: 0, animated: false }), []);
  const accountBack = useRef<Screen>('library');
  function openAccount() {
    run(async () => {
      await writes.current;
      accountBack.current = screen;
      go(account ? 'account' : 'login');
    });
  }
  function nav(next: Screen) {
    go(next);
    if (next === 'library') {
      run(async () => {
        const [list, catalog] = await Promise.all([reader.library(), reader.latest()]);
        setBooks(list);
        setLatest(catalog);
      });
    } else if (
      [
        'savedLibrary',
        'collections',
        'favorites',
        'readingList',
        'profile',
        'bookshelf',
        'bookmarks',
      ].includes(next)
    )
      run(refresh);
  }
  function personal(next: PersonalScreen | 'settings' | 'favorites' | 'welcome') {
    if (next === 'settings') settingsBack.current = screen;
    else if (next !== 'profile' && next !== 'welcome') personalBack.current = 'profile';
    nav(next);
  }
  function writeBook() {
    run(async () => {
      setBook(await reader.create(p.lang === 'mn' ? 'Нэргүй зохиогч' : 'Anonymous author'));
      go('editor');
    });
  }
  function exploreGenre(genre: Genre) {
    setSearchState({ ...initialSearch, filters: { ...initialSearch.filters, genre } });
    setFocusSearch(false);
    nav('search');
  }
  function finishWelcome(next: 'login' | 'register' | 'library') {
    onWelcomeFinished();
    if (next === 'library') {
      const linked = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('book') : null;
      if (linked && book?.id === linked) go('detail');
      else nav('library');
    }
    else {
      accountBack.current = 'library';
      go(next);
    }
  }
  function openSearch(focus: boolean) {
    setSearchState(initialSearch);
    setFocusSearch(focus);
    nav('search');
  }
  function open(b: Book) {
    setFocusSearch(false);
    run(async () => {
      const d = await reader.detail(b.id);
      setBook(d);
      if (screen !== 'detail') origin.current = screen;
      go(d.mine && !d.published && d.approvalStatus !== 'pending' && d.source === 'manuscript' ? 'editor' : 'detail');
    });
  }
  function read(b: Pick<Book, 'id'>, fromBookmark = false) {
    run(async () => {
      const d = await reader.detail(b.id);
      await reader.progress(d.id, d.progress);
      setBook(d);
      if (d.source === 'manuscript') {
        setInitialPosition(fromBookmark ? (d.bookmark ?? d.progress) : d.progress);
        readBack.current = screen;
        go('read');
      } else {
        const url = await reader.fileUrl(d.id);
        await Linking.openURL(url);
        await refresh();
      }
    });
  }
  function buy(b: Detail) {
    run(async () => {
      try {
        setPurchase(await reader.purchase(b.id));
        go('payment');
      } catch (e) {
        // Already bought (e.g. on another device): just show the unlocked book.
        if (!(e instanceof ApiError && e.status === 409)) throw e;
        setBook(await reader.detail(b.id));
        await refresh();
      }
    });
  }
  function showDetail(d: Detail) {
    setBook(d);
    origin.current = 'library';
    go('detail');
  }
  const favoriteIds = new Set(books.filter((b) => b.favorite).map((b) => b.id));
  function toggleFavorite(b: Book) {
    run(async () => {
      const favorite = !favoriteIds.has(b.id);
      await reader.favorite(b.id, favorite);
      await refresh();
    });
  }
  const recent = books.filter((b) => b.openedAt > 0).sort((a, b) => b.openedAt - a.openedAt);
  const personalTitles = {
    profile: t.myProfile,
    bookshelf: t.yourShelf,
    bookmarks: t.bookmarks,
  };
  const isPersonal = Object.hasOwn(personalTitles, screen);
  const markedBooks = books.filter((b) => b.bookmark != null);
  const title = isPersonal
    ? personalTitles[screen as PersonalScreen]
    : screen === 'library'
      ? t.library
      : screen === 'favorites'
        ? t.favorites
        : screen === 'readingList'
          ? t.readingTab
            : screen === 'login'
              ? t.signIn
              : screen === 'register'
                ? t.signUp
                : screen === 'account'
              ? t.account
              : screen === 'editor'
                ? t.manuscript
                : screen === 'importHub'
                  ? t.importTab
                  : screen === 'import'
                  ? t.upload
                  : screen === 'detail'
                    ? t.detail
                    : screen === 'search'
                      ? t.search
                      : t.settings;
  const tabs: [string, IconName, () => void, boolean][] = [
    [t.homeTab, 'home', () => nav('library'), screen === 'library'],
    [t.exploreTab, 'grid', () => openSearch(false), screen === 'search'],
    [t.importTab, 'add', () => nav('importHub'), screen === 'importHub' || screen === 'import'],
    [p.lang === 'mn' ? 'Номын сан' : 'Library', 'library', () => nav('savedLibrary'),
      ['savedLibrary', 'collections', 'readingList', 'favorites', 'bookshelf', 'bookmarks'].includes(screen)],
    [t.myProfile, 'profile', () => nav('profile'), screen === 'profile' || screen === 'settings'],
  ];
  const navigation = (
    <Row style={{ justifyContent: 'space-around', flexWrap: 'nowrap', gap: 1 }}>
      {tabs.map(([label, icon, act, active]) => (
        <SoftPressable
          key={icon}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ selected: active, disabled: busy || !ready }}
          aria-selected={active}
          disabled={busy || !ready}
          onPress={act}
          style={{
            flex: desktop ? undefined : 1, minHeight: 54,
            flexDirection: desktop ? 'row' : 'column',
            alignItems: 'center', justifyContent: 'center', gap: 5,
            paddingHorizontal: desktop ? 14 : 2, borderRadius: 30,
            backgroundColor: active ? s.navActive : 'transparent',
          }}
        >
          <Icon name={icon} size={22} color={active ? s.inkAccent : s.muted} />
          <Label lines={1} style={{
            fontSize: desktop ? 14 : 10,
            fontWeight: active ? '700' : '500',
            color: active ? s.inkAccent : s.muted,
          }}>{icon === 'library' && p.lang === 'mn' && windowWidth < 360 ? 'Сан' : label}</Label>
        </SoftPressable>
      ))}
    </Row>
  );
  return (
    <Appearance.Provider value={s}>
      <SafeAreaView style={{ flex: 1, backgroundColor: screen === 'welcome' ? brand.white : screen === 'receipt' ? receiptBackground(s) : s.paper }}>
        <StatusBar style={screen === 'welcome' ? 'dark' : s.dark ? 'light' : 'dark'} />
        {desktop && !['read', 'welcome', 'login', 'register'].includes(screen) && (
          <Row
            style={{
              justifyContent: 'space-between',
              paddingHorizontal: 28,
              minHeight: 64,
              borderBottomColor: s.line,
              borderBottomWidth: 1,
              backgroundColor: s.surface,
            }}
          >
            <Row>
              <View
                style={{
                  padding: 8,
                  borderRadius: 11,
                  backgroundColor: s.accent,
                  boxShadow: s.controlShadow,
                }}
              >
                <Icon name="book" color={s.onAccent} />
              </View>
              <Label style={{ fontSize: 25, fontWeight: '700' }}>Nom Unsh</Label>
            </Row>
            {screen !== 'editor' &&
              screen !== 'import' &&
              screen !== 'account' &&
              screen !== 'login' &&
              screen !== 'register' &&
              navigation}
          </Row>
        )}
        {error && !['welcome', 'login', 'register'].includes(screen) && (
          <Row
            style={{
              padding: 12,
              paddingHorizontal: 16,
              marginHorizontal: 16,
              marginTop: 8,
              borderRadius: 22,
              backgroundColor: s.chip,
              borderWidth: 1,
              borderColor: s.edge,
              boxShadow: s.controlShadow,
              justifyContent: 'space-between',
            }}
          >
            <Label style={{ flex: 1 }}>
              {p.lang === 'mn'
                ? 'Хүсэлт биелсэнгүй. Холболтоо шалгаад дахин оролдоно уу.'
                : 'Could not complete the request. Check your connection and try again.'}
            </Label>
            <Button compact label={p.lang === 'mn' ? 'Хаах' : 'Dismiss'} onPress={() => setError(false)} />
          </Row>
        )}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Animated.View style={{ flex: 1, opacity: fade.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }),
          transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [2, 0] }) }] }}>
        {screen === 'read' && book ? (
          <Reader
            book={book}
            update={update}
            initialPosition={initialPosition}
            busy={busy}
            saveMark={(position) =>
              run(async () => {
                await reader.bookmark(book.id, position);
                setBook(await reader.detail(book.id));
                await refresh();
              })
            }
            exit={(pct, destination) =>
              run(async () => {
                await reader.progress(book.id, pct);
                setBook(await reader.detail(book.id));
                await refresh();
                if (destination && destination !== 'profile') personalBack.current = 'profile';
                go(destination ?? readBack.current);
              })
            }
          />
        ) : (
          <ScrollView
            ref={scrollRef}
            key={screen === 'detail' ? book?.id : screen}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              width: '100%',
              maxWidth:
                screen === 'library'
                  ? 1000
                  : isPersonal
                    ? 512
                    : screen === 'detail' || screen === 'payment' || screen === 'paid' || screen === 'receipt'
                      ? 620
                      : 1036,
              alignSelf: 'center',
              paddingHorizontal: screen === 'detail' ? 20 : 18,
              paddingTop: desktop ? 28 : 12,
              // The detail purchase bar (with its preview hint) covers ~140px at the bottom.
              paddingBottom: screen === 'detail' && book && forSale(book) ? 160 + insets.bottom : desktop ? 40 : 112 + insets.bottom,
              gap: 28,
              ...(screen === 'login' || screen === 'register' || screen === 'welcome' || screen === 'paid' || screen === 'receipt'
                ? { flexGrow: 1, justifyContent: screen === 'welcome' ? 'center' : 'flex-start', paddingBottom: (screen === 'paid' || screen === 'receipt' ? 24 : 32) + insets.bottom }
                : null),
            }}
          >
            {screen === 'library' && ready ? (
              <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap', paddingVertical: 8 }}>
                <Label style={{ flex: 1, fontSize: 32, fontWeight: '500', letterSpacing: -.7 }}>
                  {t.homeTab}
                </Label>
                <ToolButton icon="search" label={t.search} onPress={() => openSearch(true)} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t.myProfile}
                  onPress={() => nav('profile')}
                >
                  <Avatar size={44} name={account?.email} />
                </Pressable>
              </Row>
            ) : (
              !isPersonal &&
              screen !== 'detail' &&
              screen !== 'payment' &&
              screen !== 'paid' &&
              screen !== 'receipt' &&
              screen !== 'search' &&
              screen !== 'collections' &&
              screen !== 'savedLibrary' &&
              screen !== 'import' &&
              screen !== 'login' &&
              screen !== 'register' &&
              screen !== 'welcome' && (
                <Label
                  style={{
                    fontSize: 32,
                    fontWeight: '500',
                    letterSpacing: -0.6,
                  }}
                >
                  {title}
                </Label>
              )
            )}
            {busy && !['welcome', 'login', 'register'].includes(screen) && (!ready || !['library', 'search', 'favorites'].includes(screen)) && (
              <ActivityIndicator color={s.accent} />
            )}
            {screen === 'welcome' ? (
              <WelcomeScreen
                signedIn={!!account}
                onLogin={() => finishWelcome(account ? 'library' : 'login')}
                onRegister={() => finishWelcome(account ? 'library' : 'register')}
                onGuest={() => finishWelcome('library')}
              />
            ) : screen === 'login' ? (
              <LoginScreen
                onChanged={onIdentityChange}
                register={() => go('register')}
                back={() => nav(accountBack.current)}
                tour={() => go('welcome')}
              />
            ) : screen === 'register' ? (
              <RegisterScreen
                onChanged={onIdentityChange}
                login={() => go('login')}
                back={() => nav(accountBack.current)}
                tour={() => go('welcome')}
              />
            ) : !ready ? (
              <Button
                label={p.lang === 'mn' ? 'Дахин холбогдох' : 'Reconnect'}
                disabled={busy}
                onPress={load}
              />
            ) : screen === 'library' ? (
              <Library
                books={books}
                reading={() => nav('readingList')}
                busy={busy}
                latest={latest}
                open={open}
                read={read}
                search={() => openSearch(false)}
                selectGenre={exploreGenre}
                upload={() => go('import')}
                write={writeBook}
              />
            ) : screen === 'search' ? (
              <Search
                back={() => nav('library')}
                update={update}
                state={searchState}
                setState={setSearchState}
                autoFocus={focusSearch}
                open={open}
                onError={onError}
                favorites={favoriteIds}
                toggleFavorite={toggleFavorite}
                busy={busy}
              />
            ) : screen === 'importHub' ? (
              <ImportHub busy={busy} upload={() => go('import')} write={writeBook} />
            ) : screen === 'savedLibrary' ? (
              <SavedLibrary books={books} open={open} busy={busy} toggleFavorite={toggleFavorite}
                add={() => nav('importHub')} explore={() => openSearch(false)}
                collections={() => nav('collections')} />
            ) : screen === 'collections' ? (
              <Collections books={books} open={open} add={() => nav('importHub')} />
            ) : screen === 'readingList' ? (
              <ReadingList books={recent} read={read} />
            ) : screen === 'favorites' ? (
              <Shelf
                books={books.filter((b) => b.favorite)}
                open={open}
                busy={busy}
                toggleFavorite={toggleFavorite}
              />
            ) : isPersonal ? (
              <>
                {screen !== 'profile' && (
                  <View style={{ alignItems: 'flex-start' }}>
                    <ToolButton label={t.back} icon="arrow" onPress={() => nav(personalBack.current)} />
                  </View>
                )}
                {screen !== 'profile' && (
                  <Label style={{ fontSize: 28, fontWeight: '700', letterSpacing: -0.7 }}>{title}</Label>
                )}
                {screen === 'profile' && (
                  <Profile
                    account={account}
                    books={books}
                    go={personal}
                    open={open}
                    accountAction={openAccount}
                    logout={() =>
                      run(async () => {
                        await writes.current;
                        await accountApi.logout();
                        onIdentityChange();
                      })
                    }
                  />
                )}
                {screen === 'bookshelf' && <PersonalShelf books={books} open={open} />}
                {screen === 'bookmarks' &&
                  (markedBooks.length ? (
                    <View
                      style={{
                        backgroundColor: s.surface,
                        borderRadius: 16,
                        borderWidth: 1,
                        borderColor: s.edge,
                        boxShadow: s.shadow,
                        paddingHorizontal: 18,
                        paddingVertical: 8,
                      }}
                    >
                      {markedBooks.map((b, i) => (
                        <Row
                          key={b.id}
                          style={{
                            borderBottomWidth: i < markedBooks.length - 1 ? 1 : 0,
                            borderColor: s.line,
                            flexWrap: 'nowrap',
                            paddingVertical: 10,
                          }}
                        >
                          <Pressable
                            accessibilityRole="button"
                            disabled={busy}
                            onPress={() => read(b, true)}
                            style={{ flex: 1, gap: 4, paddingVertical: 6 }}
                          >
                            <Label style={{ fontWeight: '700' }}>{b.title[p.lang] || t.untitled}</Label>
                            <Label style={{ fontSize: 13, color: s.muted }}>
                              {b.author[p.lang]} · {Math.round(b.bookmark!)}%
                            </Label>
                          </Pressable>
                          <ToolButton
                            label={t.removeMark}
                            icon="savedBookmark"
                            disabled={busy}
                            onPress={() =>
                              run(async () => {
                                await reader.bookmark(b.id, null);
                                await refresh();
                              })
                            }
                          />
                        </Row>
                      ))}
                    </View>
                  ) : (
                    <View
                      style={{
                        backgroundColor: s.surface,
                        borderRadius: 16,
                        borderWidth: 1,
                        borderColor: s.edge,
                        boxShadow: s.shadow,
                        padding: 22,
                      }}
                    >
                      <Label style={{ color: s.muted }}>{t.emptyMarks}</Label>
                    </View>
                  ))}
              </>
            ) : screen === 'settings' ? (
              <>
                <Row>
                  <ToolButton label={t.back} icon="arrow" onPress={() => nav(settingsBack.current)} />
                  <Button label={account ? t.account : t.signIn} onPress={openAccount} />
                </Row>
                <Settings update={update} />
              </>
            ) : screen === 'account' && account ? (
              <AccountScreen
                account={account}
                onChanged={onIdentityChange}
                back={() => nav(accountBack.current)}
              />
            ) : screen === 'editor' && book ? (
              <Editor key={book.id} book={book} back={() => nav('library')} published={showDetail} />
            ) : screen === 'import' ? (
              <ImportBook back={() => nav('importHub')} done={showDetail} library={() => nav('savedLibrary')} />
            ) : screen === 'payment' && book && purchase ? (
              <Payment
                key={purchase.id}
                book={book}
                purchase={purchase}
                back={() => go('detail')}
                paid={(done) =>
                  run(async () => {
                    setPurchase(done);
                    setBook(await reader.detail(book.id));
                    await refresh();
                    go('paid');
                  })
                }
              />
            ) : screen === 'paid' && book && purchase ? (
              <PaymentSuccess
                book={book}
                purchase={purchase}
                read={() => read(book)}
                receipt={() => go('receipt')}
                library={() => nav('savedLibrary')}
              />
            ) : screen === 'receipt' && purchase ? (
              <ReceiptScreen purchaseId={purchase.id} back={() => go('paid')} />
            ) : screen === 'detail' && book ? (
              <View
                style={{
                  width: '100%',
                  maxWidth: 1000,
                  alignSelf: 'center',
                  gap: 16,
                }}
              >
                <BookDetails
                  key={book.id}
                  scrollTop={scrollTop}
                  book={book}
                  books={books}
                  open={open}
                  busy={busy}
                  back={() => nav(origin.current)}
                  read={() => read(book)}
                  save={() =>
                    run(async () => {
                      await reader.save(book.id);
                      setBook(await reader.detail(book.id));
                      await refresh();
                    })
                  }
                >
                  <PublicationStatus book={book} />
                  {book.mine && (book.published || book.approvalStatus === 'pending') && (
                    <Button
                      label={book.approvalStatus === 'pending' ? t.withdrawRequest : p.lang === 'mn' ? 'Хувийн болгох' : 'Make private'}
                      disabled={busy}
                      onPress={() =>
                        run(async () => {
                          const privateBook = await reader.unpublish(book.id);
                          setBook(privateBook);
                          if (privateBook.source === 'manuscript') go('editor');
                        })
                      }
                    />
                  )}
                  {book.mine && !book.published && book.approvalStatus !== 'pending' && (
                    <>
                      <PublicationFields value={rights} change={setRights} disabled={busy} />
                      {!account && <Button label={t.signIn} onPress={openAccount} />}
                      <Button
                        label={t.publish}
                        disabled={!canSubmitPublication(rights) || busy || !account}
                        onPress={() => run(async () => showDetail(await reader.publish(book.id, rights)))}
                      />
                    </>
                  )}
                </BookDetails>
              </View>
            ) : null}
          </ScrollView>
        )}
        </Animated.View>
        </KeyboardAvoidingView>
        {screen === 'detail' && book && forSale(book) && (
          <PurchaseBar book={book} busy={busy} buy={() => buy(book)} />
        )}
        {!desktop && !keyboardShown &&
          ['library', 'search', 'importHub', 'savedLibrary', 'collections', 'settings', 'readingList', 'favorites', 'profile'].includes(
            screen,
          ) && (
            <View
              style={{
                position: 'absolute',
                left: 16, right: 16, bottom: Math.max(12, insets.bottom),
                padding: 5,
                backgroundColor: s.nav,
                borderWidth: 1,
                borderColor: s.edge,
                borderRadius: 38,
                boxShadow: s.navShadow,
              }}
            >
              {navigation}
            </View>
          )}

      </SafeAreaView>
    </Appearance.Provider>
  );
}
