import { useState, useEffect, useMemo, type ComponentRef } from 'react';
import { Platform, Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Detail, Preferences } from '../../../shared/reader';
import { contrast, serif, useStyle } from '../theme/theme';
import { BookReviews } from './book-details';
import { Pill, Range, Sheet } from '../ui/store';
import { Button, Field, Icon, Label, Row } from '../ui/elements';
import { Avatar, ToolButton, type PersonalScreen } from './profile';
import { Cover } from '../ui/cover';
import { readingSections, sectionStart } from './reader-sections';

type Shortcut = Extract<PersonalScreen, 'bookshelf' | 'bookmarks' | 'profile'>;
export function Reader({
  book,
  exit,
  update,
  initialPosition,
  saveMark,
  busy,
}: {
  book: Detail;
  exit: (pct: number, destination?: Shortcut) => void;
  initialPosition: number;
  saveMark: (position: number | null) => void;
  busy: boolean;
  update: (d: Partial<Preferences>) => void;
}) {
  const s = useStyle(),
    { p, t } = s,
    [aa, setTypographyOpen] = useState(false);
  const [tools, setTools] = useState(true),
    [query, setQuery] = useState('');
  const sections = useMemo(
    () => readingSections(book.chapter.title[p.lang] || t.first, book.chapter.text[p.lang]),
    [book.chapter, p.lang, t.first],
  );
  const [pct, setProgress] = useState(initialPosition);
  const [index, setIndex] = useState(
    Math.min(sections.length - 1, Math.floor((initialPosition * sections.length) / 100)),
  );
  const [start, setStart] = useState(Math.max(0, initialPosition * sections.length - index * 100));
  const [pageKey, setPageKey] = useState(0);
  const [panel, setPanel] = useState<'chapters' | 'shortcuts' | 'title' | 'reviews' | 'search' | null>(
    null,
  );
  const marked = book.bookmark != null && Math.abs(book.bookmark - pct) < 0.01;
  function jump(to: number) {
    setIndex(to);
    setStart(0);
    setProgress(sectionStart(to, sections.length));
    setPageKey((key) => key + 1);
    setPanel(null);
  }
  const insets = useSafeAreaInsets();
  const pageTone = p.pageTone ?? 'auto';
  const textTone = p.textTone ?? 'auto';
  const [customColor, setCustomColor] = useState(p.pageColor ?? '#ffffff');
  const pageColor = {
    auto: s.dark?s.paper:'#faf9f6',
    white: '#faf9f6',
    sepia: '#fff0c7',
    black: '#17191b',
    slate: '#475f73',
    plum: '#573c68',
    teal: '#146862',
    custom: p.pageColor ?? '#ffffff',
  }[pageTone];
  const darkPage = contrast(pageColor) === '#ffffff';
  const ink = {
    auto: darkPage ? '#f4f6f6' : '#1a1c1c',
    gray: darkPage ? '#c0cbcb' : '#535c5c',
    red: darkPage ? '#ffaaa5' : '#932f31',
  }[textTone];
  return (
    <View style={{ flex: 1, backgroundColor: pageColor }}>
      <View
        style={{
          flex: 1,
          width: '100%',
          maxWidth: 720,
          alignSelf: 'center',
          padding: 18,
          gap: 14,
        }}
      >
        {tools && (
          <Row style={{ flexWrap: 'nowrap', gap: 2 }}>
            <ToolButton
              label={t.back}
              icon="arrow"
              color={ink}
              onPress={() => exit(pct)}
              disabled={busy}
            />
            <Label lines={1} style={{ flex: 1, color: ink, fontWeight: '700', fontSize: 18 }}>
              {sections[index].title}
            </Label>
            <ToolButton
              label={t.searchText}
              icon="search"
              color={ink}
              onPress={() => setPanel('search')}
            />
            <ToolButton
              label={marked ? t.removeMark : t.markPosition}
              icon={marked ? 'savedBookmark' : 'bookmark'}
              color={ink}
              onPress={() => saveMark(marked ? null : pct)}
              disabled={busy}
            />
            <ToolButton
              label={t.quickMenu}
              icon="more"
              color={ink}
              onPress={() => setPanel('shortcuts')}
            />
          </Row>
        )}
        <Modal
          visible={panel !== null}
          transparent
          animationType="fade"
          onRequestClose={() => setPanel(null)}
        >
          <View
            style={{
              flex: 1,
              justifyContent: panel === 'chapters' ? 'flex-start' : 'flex-end',
              alignItems: panel === 'chapters' ? 'flex-start' : 'center',
              backgroundColor: '#15192088',
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.close}
              onPress={() => setPanel(null)}
              style={{ position: 'absolute', inset: 0 }}
            />
            <View
              accessibilityViewIsModal
              style={{
                width: panel === 'chapters' ? '78%' : '100%',
                maxWidth: 560,
                height: panel === 'chapters' || panel === 'reviews' ? '100%' : undefined,
                maxHeight: '100%',
                backgroundColor: s.surface,
                borderWidth: 1,
                borderColor: s.edge,
                boxShadow: s.shadow,
                padding: 20,
                paddingTop: Math.max(18, insets.top),
                paddingBottom: Math.max(24, insets.bottom),
                borderTopLeftRadius: panel === 'chapters' ? 0 : 24,
                borderTopRightRadius: panel === 'chapters' ? 0 : 24,
                gap: 12,
              }}
            >
              {panel !== 'reviews' && (
                <ToolButton
                  label={t.close}
                  icon={panel === 'shortcuts' ? 'close' : 'arrow'}
                  onPress={() => setPanel(panel === 'title' ? 'chapters' : null)}
                />
              )}
              {panel === 'reviews' && (
                <ScrollView keyboardShouldPersistTaps="handled">
                  <BookReviews book={book} back={() => setPanel(null)} />
                </ScrollView>
              )}
              {panel === 'search' && (
                <>
                  <Field
                    autoFocus
                    value={query}
                    onChangeText={setQuery}
                    accessibilityLabel={t.searchText}
                    placeholder={t.searchText}
                  />
                  <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 350 }}>
                    {sections.map((section, i) => {
                      const term = query.toLowerCase().trim(),
                        at = section.text.toLowerCase().indexOf(term);
                      if (!term || (at < 0 && !section.title.toLowerCase().includes(term))) return null;
                      return (
                        <Pressable
                          key={i}
                          accessibilityRole="button"
                          onPress={() => jump(i)}
                          style={{ paddingVertical: 12, gap: 4 }}
                        >
                          <Label style={{ fontWeight: '700' }}>{section.title}</Label>
                          <Label lines={2}>{section.text.slice(Math.max(0, at - 24))}</Label>
                        </Pressable>
                      );
                    })}
                    {query.trim() &&
                      !sections.some((v) =>
                        (v.title + ' ' + v.text).toLowerCase().includes(query.toLowerCase().trim()),
                      ) && <Label>{t.none}</Label>}
                  </ScrollView>
                </>
              )}
              {panel === 'chapters' && (
                <>
                  <Label style={{ fontSize: 30, fontWeight: '800' }}>{t.chapters}</Label>
                  <ScrollView>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setPanel('title')}
                      style={{ paddingVertical: 18, borderBottomWidth: 1, borderColor: s.line }}
                    >
                      <Label style={{ color: s.muted }}>{t.titlePage}</Label>
                    </Pressable>
                    {sections.map((section, i) => (
                      <Pressable
                        key={i}
                        accessibilityRole="button"
                        accessibilityState={{ selected: i === index }}
                        onPress={() => jump(i)}
                        style={{
                          minHeight: 58,
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 12,
                          borderBottomWidth: 1,
                          borderColor: s.line,
                          backgroundColor: i === index ? s.chip : s.surface,
                          paddingHorizontal: 10,
                        }}
                      >
                        <View style={{ flex: 1, gap: 4 }}>
                          <Label style={{ fontSize: 11, color: s.muted }}>
                            {t.chapterNum} {i + 1}
                          </Label>
                          <Label style={{ fontWeight: i === index ? '700' : '500' }}>
                            {section.title}
                          </Label>
                        </View>
                        {i === index && <Icon name="bookmark" size={15} color={s.inkAccent} />}
                      </Pressable>
                    ))}
                  </ScrollView>
                </>
              )}
              {panel === 'title' && (
                <ScrollView contentContainerStyle={{ alignItems: 'center', gap: 12, paddingBottom: 18 }}>
                  <Cover book={book} width={132} />
                  <Label style={{ textAlign: 'center', fontFamily: serif, fontSize: 26 }}>
                    {book.title[p.lang] || t.untitled}
                  </Label>
                  <Label>{book.author[p.lang]}</Label>
                </ScrollView>
              )}
              {panel === 'shortcuts' && (
                <Row style={{ justifyContent: 'space-around', paddingVertical: 24, flexWrap: 'nowrap' }}>
                  {(['bookshelf', 'bookmarks', 'profile'] as const).map((destination) => (
                    <Pressable
                      key={destination}
                      accessibilityRole="button"
                      disabled={busy}
                      onPress={() => {
                        setPanel(null);
                        exit(pct, destination);
                      }}
                      style={{ flex: 1, alignItems: 'center', gap: 10 }}
                    >
                      {destination === 'profile' ? (
                        <Avatar size={64} />
                      ) : (
                        <View
                          style={{
                            width: 64,
                            height: 64,
                            borderRadius: 32,
                            backgroundColor: destination === 'bookshelf' ? s.wash : s.chip,
                            borderWidth: 1,
                            borderColor: s.edge,
                            boxShadow: s.controlShadow,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Icon
                            name={destination === 'bookshelf' ? 'library' : 'bookmark'}
                            color={s.text}
                            size={24}
                          />
                        </View>
                      )}
                      <Label style={{ fontSize: 14, textAlign: 'center' }}>
                        {destination === 'profile'
                          ? t.myProfile
                          : destination === 'bookshelf'
                            ? t.shelf
                            : t.bookmarks}
                      </Label>
                    </Pressable>
                  ))}
                </Row>
              )}
            </View>
          </View>
        </Modal>
        {aa && (
          <Sheet close={() => setTypographyOpen(false)}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Label style={{ fontWeight: '700', fontSize: 20 }}>{t.settings}</Label>
              <ToolButton icon="close" label={t.close} onPress={() => setTypographyOpen(false)} />
            </Row>
            <Range
              label={t.brightness}
              min={25}
              max={100}
              step={5}
              value={p.brightness ?? 100}
              display={(p.brightness ?? 100) + '%'}
              change={(brightness) => update({ brightness })}
            />
            <Label style={{ fontWeight: '700' }}>{t.pageTone}</Label>
            <Row>
              {(['auto', 'white', 'sepia', 'black', 'slate', 'teal', 'plum', 'custom'] as const).map(
                (tone, i) => (
                  <Pressable
                    key={tone}
                    accessibilityRole="button"
                    accessibilityLabel={t[tone]}
                    accessibilityState={{ selected: pageTone === tone }}
                    onPress={() => update({ pageTone: tone })}
                    style={{
                      width: '22%',
                      height: 44,
                      borderRadius: 16,
                      borderWidth: pageTone === tone ? 3 : 1,
                      borderColor: pageTone === tone ? s.accent : s.edge,
                      boxShadow: pageTone === tone ? s.insetShadow : s.controlShadow,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: [
                        s.surface,
                        '#fff',
                        '#fff0c7',
                        '#17191b',
                        '#475f73',
                        '#146862',
                        '#573c68',
                        p.pageColor ?? s.chip,
                      ][i],
                    }}
                  >
                    {tone === 'custom' && (
                      <Label style={{ fontSize: 12, color: contrast(p.pageColor ?? s.chip) }}>
                        {t.custom}
                      </Label>
                    )}
                    {tone === 'auto' && <Label style={{ fontSize: 12 }}>{t.auto}</Label>}
                  </Pressable>
                ),
              )}
            </Row>
            {pageTone === 'custom' && (
              <Field
                accessibilityLabel={t.pageTone}
                maxLength={7}
                value={customColor}
                autoCapitalize="none"
                onChangeText={(hex) => {
                  setCustomColor(hex);
                  if (/^#[a-f0-9]{6}$/i.test(hex)) update({ pageColor: hex });
                }}
              />
            )}
            <Label style={{ fontWeight: '700' }}>{t.font}</Label>
            <Row>
              {(['sans', 'serif', 'mono'] as const).map((f, i) => (
                <Pill
                  key={f}
                  label={['Sans Serif', 'Georgia', 'Monospace'][i]}
                  selected={(p.font ?? 'serif') === f}
                  press={() => update({ font: f })}
                />
              ))}
            </Row>
            <Range label={t.size} min={16} max={32} value={p.size} change={(size) => update({ size })} />
            <Label style={{ fontWeight: '700' }}>{t.align}</Label>
            <Row>
              {(['left', 'center', 'right', 'justify'] as const).map((v) => (
                <Pill
                  key={v}
                  label={t[v]}
                  selected={(p.align ?? 'left') === v}
                  press={() => update({ align: v })}
                />
              ))}
            </Row>
            <Label style={{ fontWeight: '700' }}>{t.spacing}</Label>
            <Row>
              {[1.4, 1.6, 1.8, 2].map((v) => (
                <Pill
                  key={v}
                  label={String(v)}
                  selected={p.spacing === v}
                  press={() => update({ spacing: v })}
                />
              ))}
            </Row>
            <Label style={{ fontWeight: '700' }}>{t.textTone}</Label>
            <Row>
              {(['auto', 'gray', 'red'] as const).map((v) => (
                <Pill
                  key={v}
                  label={t[v]}
                  selected={textTone === v}
                  press={() => update({ textTone: v })}
                />
              ))}
            </Row>
          </Sheet>
        )}
        <ChapterPage
          toggle={() => setTools((v) => !v)}
          toggleLabel={tools ? t.hideTools : t.showTools}
          key={pageKey}
          section={sections[index]}
          ink={ink}
          start={start}
          onProgress={(local) =>
            setProgress(sectionStart(index, sections.length) + local / sections.length)
          }
          next={() => (index === sections.length - 1 ? exit(100) : jump(index + 1))}
          nextLabel={index === sections.length - 1 ? t.end : sections[index + 1].title}
        />
        {tools && (
          <Row
            style={{
              justifyContent: 'space-around',
              borderTopWidth: 1,
              borderRadius: 0,
              backgroundColor: pageColor,
              borderColor: s.line,
              paddingVertical: 6,
              flexWrap: 'nowrap',
            }}
          >
            {(
              [
                ['list', t.chapters, () => setPanel('chapters')],
                [
                  'moon',
                  darkPage ? t.day : t.night,
                  () => update({ pageTone: darkPage ? 'white' : 'black' }),
                ],
                ['chat', t.reviews, () => setPanel('reviews')],
                ['settings', t.settings, () => setTypographyOpen(true)],
              ] as const
            ).map(([icon, label, action]) => (
              <Pressable
                key={icon}
                accessibilityRole="button"
                accessibilityLabel={label}
                onPress={action}
                style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 5 }}
              >
                <Icon name={icon} size={18} color={ink} />
                <Label lines={1} style={{ fontSize: 11, color: ink }}>
                  {label}
                </Label>
              </Pressable>
            ))}
          </Row>
        )}
      </View>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          inset: 0,
          backgroundColor: '#000',
          opacity: (100 - (p.brightness ?? 100)) / 125,
        }}
      />
    </View>
  );
}

function ChapterPage({
  toggle,
  toggleLabel,
  section,
  ink,
  start,
  onProgress,
  next,
  nextLabel,
}: {
  toggle: () => void;
  toggleLabel: string;
  section: { title: string; text: string };
  ink: string;
  start: number;
  onProgress: (local: number) => void;
  next: () => void;
  nextLabel: string;
}) {
  const { p } = useStyle();
  const family =
    (p.font ?? 'serif') === 'serif'
      ? serif
      : p.font === 'mono'
        ? Platform.OS === 'ios'
          ? 'Courier'
          : 'monospace'
        : undefined;
  const [height, setHeight] = useState(0),
    [content, setContentHeight] = useState(0);
  const [restored, setRestored] = useState(false);
  const [scroll, ref] = useState<ComponentRef<typeof ScrollView> | null>(null);
  return (
    <ScrollView
      ref={ref}
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
      onContentSizeChange={(_, h) => setContentHeight(h)}
      onScroll={(e) => {
        if (restored && content > height)
          onProgress(
            Math.max(0, Math.min(100, (e.nativeEvent.contentOffset.y * 100) / (content - height))),
          );
      }}
      scrollEventThrottle={80}
      contentContainerStyle={{ paddingVertical: 20, paddingHorizontal: 4, gap: 24 }}
    >
      <Position
        scroll={scroll}
        height={height}
        content={content}
        pct={start}
        restored={restored}
        mark={setRestored}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={toggleLabel}
        onPress={toggle}
        style={{ gap: 18, minHeight: Math.max(0, height - 135) }}
      >
        <Label style={{ fontWeight: '700', fontSize: p.size * 1.35, color: ink }}>
          {section.title}
        </Label>
        <Label
          style={{
            fontFamily: family,
            textAlign: p.align ?? 'left',
            fontSize: p.size,
            lineHeight: p.size * p.spacing,
            color: ink,
          }}
        >
          {section.text}
        </Label>
      </Pressable>
      <Button label={nextLabel} onPress={next} />
    </ScrollView>
  );
}
function Position({
  scroll,
  height,
  content,
  pct,
  restored,
  mark,
}: {
  scroll: ComponentRef<typeof ScrollView> | null;
  height: number;
  content: number;
  pct: number;
  restored: boolean;
  mark: (v: boolean) => void;
}) {
  useEffect(() => {
    if (scroll && height && content && !restored) {
      scroll.scrollTo({
        y: (Math.max(0, content - height) * pct) / 100,
        animated: false,
      });
      mark(true);
    }
  }, [scroll, height, content, pct, restored, mark]);
  return null;
}
