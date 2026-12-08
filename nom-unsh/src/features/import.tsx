import { useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, Text, View } from 'react-native';
import * as Picker from 'expo-document-picker';
import type { Detail, Genre } from '../../../shared/reader';
import { ApiError, reader } from '../api/reader';
import { useStyle } from '../theme/theme';
import { Button, Field, Icon, Label, Row } from '../ui/elements';
import { PublicationFields, emptyRights, canSubmitPublication } from './publication';

import { importProblem, suggestedBookTitle } from './import-validation';
import { Bar, Pill } from '../ui/store';

const GENRES: Genre[] = ['novel', 'stories', 'letters', 'poetry', 'essays'];

export function ImportBook({
  back,
  done,
  library,
}: {
  back: () => void;
  done: (b: Detail) => void;
  library: () => void;
}) {
  const s = useStyle(),
    { t } = s;
  const [picking, setPicking] = useState(false);
  const [completed, setCompleted] = useState<Detail>();
  const pickingLock = useRef(false);
  const [asset, setAsset] = useState<Picker.DocumentPickerAsset>();
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [genre, setGenre] = useState<Genre>();
  const [visible, setPublic] = useState(false);
  const [rights, setRights] = useState(emptyRights);
  const [stage, setStage] = useState<'uploading' | 'publishing' | null>(null);
  const [fileError, setFileError] = useState('');
  const [error, setError] = useState('');
  const [uploaded, setUploaded] = useState<Detail>();
  const suggestedTitle = useRef('');
  const lock = useRef(false);
  const selection = useRef(0);
  const fixed = !!stage || !!uploaded;

  async function pick() {
    if (lock.current || pickingLock.current || uploaded) return;
    pickingLock.current = true;
    setPicking(true);
    const current = ++selection.current;
    try {
      const result = await Picker.getDocumentAsync({
        type: ['application/pdf', 'application/epub+zip'],
        copyToCacheDirectory: true,
        base64: false,
      });
      const file = result.assets?.[0];
      if (!file) return;
      // Web uploads use the File itself, so the picker's object URL can be released.
      if (Platform.OS === 'web' && file.file && file.uri.startsWith('blob:'))
        URL.revokeObjectURL(file.uri);
      if (current !== selection.current) return;
      setError('');
      setRights(emptyRights);
      const problem = importProblem(file);
      setFileError(problem ? t[problem] : '');
      if (problem) {
        setAsset(undefined);
        return;
      }
      const nextTitle = suggestedBookTitle(file.name);
      if (!title.trim() || title === suggestedTitle.current)
        setTitle(nextTitle);
      suggestedTitle.current = nextTitle;
      setAsset(file);
    } catch {
      if (current === selection.current) setFileError(t.pickFailed);
    } finally {
      pickingLock.current = false;
      setPicking(false);
    }
  }

  async function submit() {
    if (lock.current || !asset || !title.trim() || (visible && !canSubmitPublication(rights))) return;
    lock.current = true;
    selection.current++;
    setError('');
    setFileError('');
    let book = uploaded;
    try {
      if (!book) {
        setStage('uploading');
        book = await reader.import(asset, title.trim(), author.trim(), genre);
        setUploaded(book);
      }
      if (visible) {
        setStage('publishing');
        book = await reader.publish(book.id, rights);
      }
      setCompleted(book);
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) setError(t.publishAccountRequired);
      else if (book) setError(t.publishRetry);
      else if (
        e instanceof ApiError &&
        (e.status === 413 || e.status === 400)
      ) {
        setAsset(undefined);
        setRights(emptyRights);
        setFileError(e.status === 413 ? t.largeFile : t.invalidContent);
      } else if (e instanceof ApiError) {
        setError(e.status === 401 ? t.uploadSessionExpired : t.uploadRejected);
      } else setError(t.failed);
    } finally {
      setStage(null);
      lock.current = false;
    }
  }

  const errorStyle = { color: s.dark ? '#ffb4ab' : '#a12d29' };
  const size = asset?.size;
  const sizeLabel =
    size === undefined
      ? ''
      : size < 1024 * 1024
        ? Math.ceil(size / 1024) + (s.p.lang === 'mn' ? ' КБ' : ' KB')
        : (size / (1024 * 1024)).toFixed(1) +
          (s.p.lang === 'mn' ? ' МБ' : ' MB');
  if (completed) return <View style={{ width: '100%', maxWidth: 540, alignSelf: 'center', gap: 28, paddingVertical: 28 }}>
    <View style={{ alignSelf: 'center', width: 72, height: 72, borderRadius: 36,
      backgroundColor: s.chip, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="circleCheck" size={36} color={s.inkAccent} />
    </View>
    <View style={{ gap: 12 }}>
      <Label style={{ fontSize: 25, fontWeight: '600', textAlign: 'center' }}>{completed.approvalStatus === 'pending' ? t.reviewSubmitted : t.importComplete}</Label>
      <Label style={{ textAlign: 'center', fontWeight: '500' }}>{completed.title[s.p.lang]}</Label>
      <Label style={{ textAlign: 'center', color: s.muted, lineHeight: 22 }}>
        {completed.approvalStatus === 'pending' ? t.reviewWaiting : completed.published ? t.importCompletePublic : t.importCompletePrivate}
      </Label>
    </View>
    <Button active label={t.importOpen} onPress={() => done(completed)} />
    <Button label={t.importLibrary} onPress={library} />
  </View>;
  return (
    <View
      style={{ width: '100%', maxWidth: 620, alignSelf: 'center', gap: 16 }}
    >
      {!stage && <Bar title={t.upload} back={back} />}
      <Label style={{ fontWeight: '600', fontSize: 16 }}>{t.importChoose}</Label>
      <View
        style={{
          padding: 26,
          gap: 16,
          borderWidth: 1,
          borderColor: s.edge,
          backgroundColor: s.surface,
          borderRadius: 16,
          boxShadow: s.shadow,
        }}
      >
        <Row style={{ flexWrap: 'nowrap', gap: 14 }}>
          <View
            style={{
              width: 48,
              height: 48,
              borderRadius: 16,
              backgroundColor: s.banner,
              borderWidth: 1,
              borderColor: s.edge,
              boxShadow: s.controlShadow,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="book" color={s.inkAccent} size={22} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Label lines={3} style={{ fontSize: 18, fontWeight: '600' }}>
              {asset?.name || t.uploadText}
            </Label>
            <Label style={{ color: s.muted }}>
              {asset
                ? [asset.name.split('.').pop()?.toUpperCase(), sizeLabel]
                    .filter(Boolean)
                    .join(' · ')
                : t.fileLimit}
            </Label>
          </View>
        </Row>
        {!uploaded && (
          <Button
            active={!asset}
            label={asset ? t.replaceFile : t.file}
            disabled={!!stage || picking}
            onPress={pick}
          />
        )}
        {!!fileError && (
          <Text accessibilityRole="alert" style={errorStyle}>
            {fileError}
          </Text>
        )}
      </View>

      {picking && <ActivityIndicator color={s.accent} />}
      {asset && (
        <View
          style={{
            padding: 24,
            gap: 16,
            borderWidth: 1,
            borderColor: s.edge,
            backgroundColor: s.surface,
            borderRadius: 16,
            boxShadow: s.shadow,
          }}
        >
          <Label style={{ fontSize: 16, fontWeight: '600' }}>{t.importDetails}</Label>
          <View style={{ gap: 6 }}>
            <Label style={{ fontWeight: '600', fontSize: 13 }}>{t.title}</Label>
            <Field
              accessibilityLabel={t.title}
              value={title}
              editable={!fixed}
              onChangeText={setTitle}
              maxLength={200}
            />
            {!title.trim() && (
              <Text accessibilityLiveRegion="polite" style={errorStyle}>
                {t.missingTitle}
              </Text>
            )}
          </View>
          <View style={{ gap: 6 }}>
            <Label style={{ fontWeight: '600', fontSize: 13 }}>{t.optionalAuthor}</Label>
            <Field
              accessibilityLabel={t.optionalAuthor}
              value={author}
              editable={!fixed}
              onChangeText={setAuthor}
              maxLength={160}
            />
          </View>
          <View style={{ gap: 8 }}>
            <Label style={{ fontWeight: '600', fontSize: 13 }}>{t.genre}</Label>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {GENRES.map((g) => (
                <Pill
                  key={g}
                  label={t[g]}
                  selected={genre === g}
                  press={() => { if (!fixed) setGenre(genre === g ? undefined : g); }}
                />
              ))}
            </ScrollView>
          </View>
          <View style={{ gap: 8 }}>
            <Label style={{ fontWeight: '600', fontSize: 13 }}>{t.visibility}</Label>
            <Row>
              <Button
                label={t.private}
                active={!visible}
                disabled={fixed}
                onPress={() => setPublic(false)}
              />
              <Button
                label={t.public}
                active={visible}
                disabled={fixed}
                onPress={() => setPublic(true)}
              />
            </Row>
            <Label style={{ color: s.muted, fontSize: 13, lineHeight: 20 }}>{visible ? t.publicHint : t.privateHint}</Label>
            {visible && (
              <PublicationFields value={rights} change={setRights} disabled={fixed} />
            )}
          </View>
          {!!error && (
            <Text accessibilityRole="alert" style={errorStyle}>
              {error}
            </Text>
          )}
          {stage && (
            <Row>
              <ActivityIndicator color={s.accent} />
              <Text accessibilityLiveRegion="polite" style={{ color: s.text }}>
                {t[stage]}
              </Text>
            </Row>
          )}
          <Button
            active
            label={stage ? t[stage] : uploaded ? t.retryPublish : visible ? t.publish : t.addToLibrary}
            disabled={!!stage || picking || !title.trim() || (visible && !canSubmitPublication(rights))}
            onPress={submit}
          />
          {!!uploaded && !!error && <Button label={t.keepPrivate} onPress={() => setCompleted(uploaded)} />}
        </View>
      )}
    </View>
  );
}
