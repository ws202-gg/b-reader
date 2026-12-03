import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { Detail, Genre } from '../../../shared/reader';
import { ApiError, reader } from '../api/reader';
import { serif, useStyle } from '../theme/theme';
import { Button, Field, Label, Row } from '../ui/elements';
import { Pill, Sheet } from '../ui/store';
import { PublicationFields, PublicationStatus, emptyRights, canSubmitPublication } from './publication';
export { Rights } from './rights';

const GENRES: Genre[] = ['novel', 'stories', 'letters', 'poetry', 'essays'];

interface DraftChapter {
  id: string;
  title: string;
  text: string;
}

interface DraftState {
  title: string;
  author: string;
  genre?: Genre;
  chapters: DraftChapter[];
}

function initialChapters(book: Detail, lang: 'mn' | 'en'): DraftChapter[] {
  if (book.chapters?.length) {
    return book.chapters.map((c) => ({
      id: c.id,
      title: c.title[lang],
      text: c.text[lang],
    }));
  }
  return [{ id: 'chapter-1', title: book.chapter.title[lang], text: book.chapter.text[lang] }];
}

export function Editor({
  book,
  back,
  published,
  onDeleted,
}: {
  book: Detail;
  back: () => void;
  published: (b: Detail) => void;
  onDeleted?: () => void;
}) {
  const s = useStyle(), { p, t } = s,
    mn = p.lang === 'mn';
  const [draft, setDraft] = useState<DraftState>(() => ({
    title: book.title[p.lang],
    author: book.author[p.lang],
    genre: book.genre,
    chapters: initialChapters(book, p.lang),
  }));
  const [activeIndex, setActiveIndex] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [status, setStatus] = useState<'saved' | 'pending' | 'error' | 'conflict'>('saved'),
    [busy, setBusy] = useState(false),
    [rights, setRights] = useState(emptyRights);
  const [publishError, setPublishError] = useState('');
  const current = useRef(draft),
    saved = useRef(draft),
    version = useRef(book.chapter.version),
    queue = useRef(Promise.resolve()),
    live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  function flush() {
    const task = queue.current
      .catch(() => {})
      .then(async () => {
        const data = current.current;
        if (data === saved.current) return;
        const result = await reader.edit(book.id, {
          title: data.title,
          author: data.author,
          genre: data.genre ?? null,
          chapters: data.chapters,
          version: version.current,
        });
        version.current = result.chapter.version;
        saved.current = data;
        if (live.current)
          setStatus(current.current === data ? 'saved' : 'pending');
      });
    queue.current = task;
    return task.catch((error) => {
      if (live.current)
        setStatus(
          error instanceof ApiError && error.status === 409
            ? 'conflict'
            : 'error',
        );
      throw error;
    });
  }
  useEffect(() => {
    if (current.current === saved.current) return;
    const timer = setTimeout(() => {
      flush().catch(() => {});
    }, 650);
    return () => clearTimeout(timer);
  }, [draft]);

  function updateDraft(next: DraftState) {
    current.current = next;
    setDraft(next);
    setStatus('pending');
  }

  function changeChapter(field: 'title' | 'text', value: string) {
    const nextChapters = draft.chapters.map((ch, i) =>
      i === activeIndex ? { ...ch, [field]: value } : ch,
    );
    updateDraft({ ...draft, chapters: nextChapters });
  }

  function addChapter() {
    const next: DraftChapter = {
      id: 'ch-' + Date.now() + '-' + draft.chapters.length,
      title: '',
      text: '',
    };
    const nextChapters = [...draft.chapters, next];
    updateDraft({ ...draft, chapters: nextChapters });
    setActiveIndex(nextChapters.length - 1);
  }

  function removeCurrentChapter() {
    if (draft.chapters.length <= 1) return;
    const nextChapters = draft.chapters.filter((_, i) => i !== activeIndex);
    updateDraft({ ...draft, chapters: nextChapters });
    setActiveIndex(Math.max(0, activeIndex - 1));
  }

  async function done(publish: boolean) {
    setBusy(true);
    setPublishError('');
    try {
      await flush();
      if (publish) published(await reader.publish(book.id, rights));
      else back();
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) setPublishError(t.publishAccountRequired);
      else setPublishError(t.publishRetry);
      setStatus((prev) => (prev === 'conflict' ? prev : 'error'));
    } finally {
      if (live.current) setBusy(false);
    }
  }

  async function removeDraft() {
    setBusy(true);
    setPublishError('');
    try {
      await reader.deleteBook(book.id);
      setConfirmDelete(false);
      if (onDeleted) onDeleted();
      else back();
    } catch {
      setPublishError(t.failed);
    } finally {
      if (live.current) setBusy(false);
    }
  }

  const activeChapter = draft.chapters[activeIndex] ?? draft.chapters[0];
  const hasAnyText = draft.chapters.some((c) => c.text.trim().length > 0);
  const message =
    status === 'saved'
      ? t.saved
      : status === 'pending'
        ? t.unsaved
        : status === 'conflict'
          ? mn
            ? 'Өөр төхөөрөмжөөс зассан байна. Бичвэрээ хуулж аваад дахин нээнэ үү.'
            : 'Revision conflict. Copy your changes and reopen this draft.'
          : mn
            ? 'Хадгалж чадсангүй. Дахин оролдоно уу.'
            : 'Could not save. Please retry.';
  return (
    <View style={{ gap: 16, width: '100%', maxWidth: 720, alignSelf: 'center', paddingVertical: 10 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Button
          label={t.back}
          icon="back"
          disabled={busy}
          onPress={() => done(false)}
        />
        <Row>
          <View
            style={{
              paddingHorizontal: 14,
              paddingVertical: 7,
              borderRadius: 18,
              backgroundColor: s.chip,
              borderWidth: 1,
              borderColor: s.edge,
              boxShadow: s.controlShadow,
            }}
          >
            <Label style={{ fontSize: 13, fontWeight: '600', color: s.inkAccent }}>{t.private}</Label>
          </View>
          <Button
            compact
            label={t.deleteBook}
            disabled={busy}
            onPress={() => setConfirmDelete(true)}
          />
        </Row>
      </Row>
      <View
        style={{
          backgroundColor: s.surface,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: s.edge,
          boxShadow: s.shadow,
          padding: 20,
          gap: 12,
        }}
      >
        <Label style={{ fontWeight: '600', fontSize: 13 }}>{t.title}</Label>
        <Field
          value={draft.title}
          maxLength={200}
          editable={!busy}
          placeholder={t.untitled}
          onChangeText={(v) => updateDraft({ ...draft, title: v })}
        />
        <Label style={{ fontWeight: '600', fontSize: 13 }}>{t.author}</Label>
        <Field
          value={draft.author}
          maxLength={160}
          editable={!busy}
          onChangeText={(v) => updateDraft({ ...draft, author: v })}
        />
        <Label style={{ fontWeight: '600', fontSize: 13 }}>{t.genre}</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {GENRES.map((g) => (
            <Pill
              key={g}
              label={t[g]}
              selected={draft.genre === g}
              press={() => updateDraft({ ...draft, genre: draft.genre === g ? undefined : g })}
            />
          ))}
        </ScrollView>
      </View>

      <View
        style={{
          backgroundColor: s.surface,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: s.edge,
          boxShadow: s.shadow,
          padding: 20,
          gap: 14,
        }}
      >
        <Row style={{ justifyContent: 'space-between' }}>
          <Label style={{ fontWeight: '600', fontSize: 13 }}>{t.chapters} ({draft.chapters.length})</Label>
          <Row>
            <Button compact icon="add" label={t.addChapter} disabled={busy || draft.chapters.length >= 50} onPress={addChapter} />
            {draft.chapters.length > 1 && (
              <Button compact label={t.removeChapter} disabled={busy} onPress={removeCurrentChapter} />
            )}
          </Row>
        </Row>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {draft.chapters.map((ch, idx) => (
            <Pill
              key={ch.id}
              label={`${t.chapterNum} ${idx + 1}${ch.title ? ': ' + ch.title.slice(0, 18) : ''}`}
              selected={idx === activeIndex}
              press={() => setActiveIndex(idx)}
            />
          ))}
        </ScrollView>
        <Label style={{ fontWeight: '600', fontSize: 13 }}>{t.chapter}</Label>
        <Field
          value={activeChapter?.title ?? ''}
          maxLength={200}
          editable={!busy}
          placeholder={t.first}
          onChangeText={(v) => changeChapter('title', v)}
        />
        <Row style={{ justifyContent: 'space-between' }}>
          <Label style={{ fontWeight: '600', fontSize: 13 }}>{t.writing}</Label>
          <Label style={{ fontSize: 12, color: status === 'error' || status === 'conflict' ? (s.dark ? '#ffb4ab' : '#a12d29') : s.muted }}>
            {message}
          </Label>
        </Row>
        <Field
          multiline
          value={activeChapter?.text ?? ''}
          maxLength={100000}
          editable={!busy}
          placeholder={t.body}
          style={{
            minHeight: 260,
            textAlignVertical: 'top',
            fontFamily: serif,
            fontSize: 19,
          }}
          onChangeText={(v) => changeChapter('text', v)}
        />
        <PublicationStatus book={book} />
        <PublicationFields value={rights} change={setRights} disabled={busy} />
        {!!publishError && <Label style={{ color: s.dark ? '#ffb4ab' : '#a12d29' }}>{publishError}</Label>}
        <Row>
          <Button label={t.save} disabled={busy} onPress={() => done(false)} />
          <Button
            active
            label={t.publish}
            disabled={
              busy ||
              !canSubmitPublication(rights) ||
              !draft.title.trim() ||
              !draft.author.trim() ||
              !hasAnyText
            }
            onPress={() => done(true)}
          />
        </Row>
      </View>

      {confirmDelete && (
        <Sheet close={() => !busy && setConfirmDelete(false)} center>
          <Label style={{ fontSize: 20, fontWeight: '700' }}>{t.deleteBook}</Label>
          <Label style={{ color: s.muted, lineHeight: 21 }}>{t.deleteBookConfirm}</Label>
          <Button active label={busy ? t.working : t.deleteBook} disabled={busy} onPress={removeDraft} />
          <Button label={t.cancel} disabled={busy} onPress={() => setConfirmDelete(false)} />
        </Sheet>
      )}
    </View>
  );
}
