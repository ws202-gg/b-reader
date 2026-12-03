import { SoftPressable as Pressable } from '../ui/soft-pressable';
import { useState } from 'react';
import { View, ScrollView } from 'react-native';
import type { Book } from '../../../shared/reader';
import { useStyle } from '../theme/theme';
import { Button, Field, Icon, Label, Row } from '../ui/elements';
import { Cover } from '../ui/cover';
import { PersonalShelf } from './profile';
import { Bar } from '../ui/store';
import { collectionKey, collectionKeys, type CollectionKey } from './book-collections';

export function Collections({
  books,
  open,
  add,
}: {
  books: Book[];
  open: (b: Book) => void;
  add: () => void;
}) {
  const s = useStyle(),
    { t, p } = s;
  const [query, setQuery] = useState(''),
    [selected, select] = useState<CollectionKey>(),
    [saved, onlySaved] = useState(false);
  const [bookQuery, setBookQuery] = useState('');
  const label = (key: CollectionKey) => key === 'pdf' || key === 'epub' ? key.toUpperCase() : t[key];
  const genres = collectionKeys(books).filter(key => label(key).toLowerCase().includes(query.toLowerCase()));
  const members = (key: CollectionKey) => books.filter(book => collectionKey(book) === key && (!saved || book.saved));
  if (selected) {
    const collection = members(selected);
    const matches = collection.filter(book => [book.title[p.lang],book.author[p.lang]].some(v=>v.toLowerCase().includes(bookQuery.trim().toLowerCase())));
    return <View style={{gap:22}}>
      <Bar title={label(selected)} back={()=>{select(undefined);setBookQuery('')}}/>
      <Field placeholder={t.find} accessibilityLabel={t.find} value={bookQuery} onChangeText={setBookQuery}/>
      {!bookQuery && <View style={{gap:12}}>
        <Label style={{fontSize:17,fontWeight:'600'}}>{p.lang==='mn'?'Цуглуулгын тавиур':'Collection shelf'}</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:14,paddingHorizontal:8,paddingTop:8}}>
          {collection.slice(0,5).map(book=><Pressable key={book.id} accessibilityRole="button" accessibilityLabel={book.title[p.lang]} onPress={()=>open(book)}><Cover book={book} width={99}/></Pressable>)}
        </ScrollView>
        <View style={{height:10,marginTop:-12,backgroundColor:s.banner,borderRadius:6,boxShadow:s.insetShadow}}/>
      </View>}
      <Label style={{fontWeight:'600'}}>{t.all} · {matches.length}</Label>
      <PersonalShelf books={matches} open={open}/>
    </View>;
  }
  return (
    <View style={{ gap: 20 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Label style={{ fontSize: 25, fontWeight: '700' }}>
          {p.lang === 'mn' ? 'Цуглуулгууд' : 'Collections'}
        </Label>
        <Button compact icon="add" label={t.add} onPress={add} />
      </Row>
      <Row style={{ flexWrap: 'nowrap' }}>
        <Field
          accessibilityLabel={t.search}
          placeholder={t.search}
          value={query}
          onChangeText={setQuery}
          style={{ flex: 1 }}
        />
        <Button
          compact
          icon="settings"
          label={saved ? t.inShelf : t.all}
          active={saved}
          onPress={() => onlySaved(!saved)}
        />
      </Row>
      {genres
        .filter((g) => members(g).length)
        .map((g) => (
          <Pressable
            key={g}
            accessibilityRole="button"
            onPress={() => select(g)}
            style={({ pressed }) => ({
              backgroundColor: s.surface,
              boxShadow: pressed ? s.insetShadow : s.shadow,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: s.edge,
              padding: 20,
              minHeight: 232,
              overflow: 'hidden',
              gap: 12,
            })}
          >
            <Row style={{ justifyContent: 'flex-end' }}>
              <Row
                style={{
                  backgroundColor: s.chip,
                  borderRadius: 14,
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  borderWidth: 1,
                  borderColor: s.edge,
                  boxShadow: s.controlShadow,
                  gap: 5,
                }}
              >
                <Icon name="book" size={14} color={s.inkAccent} />
                <Label style={{ fontSize: 12.5, fontWeight: '600', color: s.inkAccent }}>
                  {members(g).length}
                </Label>
              </Row>
            </Row>
            <Label style={{ textAlign: 'center', fontWeight: '700', fontSize: 22 }}>{label(g)}</Label>
            <View
              style={{
                height: 150,
                flexDirection: 'row',
                justifyContent: 'center',
                alignItems: 'flex-end',
                marginTop: 0,
              }}
            >
              {members(g)
                .slice(0, 3)
                .map((b, i) => (
                  <View
                    key={b.id}
                    style={{
                      borderRadius: 16,
                      borderWidth: 2,
                      borderColor: s.surface,
                      overflow: 'hidden',
                      marginHorizontal: -7,
                      marginBottom: i === 1 ? 6 : 0,
                      zIndex: i === 1 ? 1 : 0,
                      transform: [
                        {
                          rotate: members(g).length > 1 && i === 0 ? '-8deg' : i === 2 ? '8deg' : '0deg',
                        },
                      ],
                    }}
                  >
                    <Cover book={b} width={94} />
                  </View>
                ))}
            </View>
          </Pressable>
        ))}
      {!genres.some((g) => members(g).length) && <Label>{t.none}</Label>}
    </View>
  );
}
