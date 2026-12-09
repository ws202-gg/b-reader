import { SoftPressable as Pressable } from '../ui/soft-pressable';
import { useState } from 'react';
import { View } from 'react-native';
import type { Book, ReaderAccount } from '../../../shared/reader';
import { useStyle } from '../theme/theme';
import { Icon, Label, Row, type IconName } from '../ui/elements';
import { Cover } from '../ui/cover';

export type PersonalScreen = 'profile' | 'bookshelf' | 'bookmarks';
export function Avatar({ size, name }: { size: number; name?: string }) {
  const s = useStyle();
  const initial = Array.from(name?.trim() ?? '')[0]?.toUpperCase();
  return (
    <View accessible={false} style={{ width: size, height: size, borderRadius: size / 2,
      borderWidth: 1, borderColor: s.edge,
      alignItems: 'center', justifyContent: 'center', backgroundColor: s.banner, boxShadow: s.controlShadow }}>
      {initial ? <Label style={{ color: s.inkAccent, fontSize: size * 0.42, fontWeight: '700' }}>{initial}</Label>
        : <Icon name="profile" size={size * 0.46} color={s.inkAccent} />}
    </View>
  );
}

export function ToolButton({
  label,
  icon,
  onPress,
  color,
  selected,
  disabled,
  surface,
}: {
  label: string;
  icon: IconName;
  onPress: () => void;
  color?: string;
  selected?: boolean;
  disabled?: boolean;
  /** White (surface) fill instead of the pale chip, for buttons on a tinted page. */
  surface?: boolean;
}) {
  const s = useStyle();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: color ? 'transparent' : pressed || selected ? s.banner : surface ? s.surface : s.chip,
        borderRadius: 24,
        borderWidth: color ? 0 : 1,
        borderColor: s.edge,
        boxShadow: color ? undefined : pressed ? s.insetShadow : s.controlShadow,
        opacity: disabled ? 0.45 : 1,
      })}
    >
      <Icon name={icon} color={color ?? s.inkAccent} size={21} />
    </Pressable>
  );
}

function MenuRow({
  label,
  icon,
  action,
  count,
  danger,
}: {
  label: string;
  icon: IconName;
  action: () => void;
  count?: number;
  danger?: boolean;
}) {
  const s = useStyle();
  const color = danger ? (s.dark ? '#ff9c8c' : '#b2372c') : s.text;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={action}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 16,
        minHeight: 58,
        paddingHorizontal: 4,
        borderBottomWidth: 1,
        borderColor: s.line,
        backgroundColor: pressed ? s.chip : s.surface,
      })}
    >
      <Icon name={icon} color={color} />
      <Label style={{ flex: 1, color, fontSize:16 }}>{label}</Label>
      <Icon name="next" size={16} color={s.muted}/>
      {!!count && (
        <View
          style={{ borderRadius: 16, backgroundColor: s.text, paddingHorizontal: 8, paddingVertical: 2 }}
        >
          <Label style={{ fontSize: 12, color: s.surface }}>{count}</Label>
        </View>
      )}
    </Pressable>
  );
}

export function Profile({
  account,
  books,
  go,
  open,
  accountAction,
  logout,
}: {
  account: ReaderAccount | null;
  books: Book[];
  go: (screen: PersonalScreen | 'settings' | 'favorites' | 'welcome') => void;
  open: (book: Book) => void;
  accountAction: () => void;
  logout: () => void;
}) {
  const s = useStyle();
  const { t } = s;
  const finished = books.filter((b) => b.progress === 100).length;
  const underway = books.filter((b) => b.openedAt && b.progress < 100).length;
  const stats: [IconName, number, string][] = [
    ['library', books.length, t.books],
    ['book', underway, t.readingNow],
    ['circleCheck', finished, t.done],
  ];
  return (
    <View style={{ gap: 26 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Label style={{ fontWeight: '700', fontSize: 28 }}>{t.myProfile}</Label>
        <ToolButton icon="settings" label={t.settings} onPress={() => go('settings')} />
      </Row>
      <Row
        style={{
          padding: 14,
          backgroundColor: s.surface,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: s.edge,
          boxShadow: s.shadow,
          flexWrap: 'nowrap',
          gap: 14,
        }}
      >
        <Avatar size={58} name={account?.email} />
        <View style={{ flex: 1, gap: 5 }}>
          <Label style={{ fontWeight: '600', fontSize: 22 }}>
            {account?.email.split('@')[0] || t.guestReader}
          </Label>
          <Label style={{ color: s.muted, fontSize: 12 }}>{t.reader}</Label>
        </View>
        <Pressable accessibilityRole="button" onPress={accountAction} style={{ padding: 8 }}>
          <Label>{account ? t.account : t.signIn}</Label>
        </Pressable>
      </Row>
      <Row style={{ gap: 10, flexWrap: 'nowrap' }}>
        {stats.map(([icon, value, label]) => (
          <View
            key={icon}
            style={{
              flex: 1,
              backgroundColor: s.wash,
              borderWidth: 1,
              borderColor: s.edge,
              boxShadow: s.shadow,
              paddingVertical: 20,
              alignItems: 'center',
              gap: 8,
              borderRadius: 12,
            }}
          >
            <Label style={{ fontWeight: '600', fontSize: 22 }}>{value}</Label>
            <Label style={{ fontSize: 12, color: s.muted }}>{label}</Label>
          </View>
        ))}
      </Row>
      <View style={{ backgroundColor: s.surface, paddingHorizontal: 18, borderRadius: 16, borderWidth: 1, borderColor: s.edge, boxShadow: s.shadow, paddingVertical: 8 }}>
        <MenuRow label={t.bookmarks} icon="bookmark" action={() => go('bookmarks')} />
        <MenuRow label={t.yourShelf} icon="book" action={() => go('bookshelf')} />
        <MenuRow label={t.settings} icon="settings" action={() => go('settings')} />
        <MenuRow label={t.account} icon="profile" action={accountAction} />
        <MenuRow label={t.favorites} icon="heart" action={() => go('favorites')} />
        <MenuRow label={t.welcomeTour} icon="star" action={() => go('welcome')} />
      </View>
      <View style={{ backgroundColor: s.surface, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: s.edge, boxShadow: s.shadow, paddingVertical: 8 }}>
        <MenuRow
          label={account ? t.signOut : t.signIn}
          icon="logout"
          action={account ? logout : accountAction}
        />
      </View>
    </View>
  );
}

export function PersonalShelf({ books, open }: { books: Book[]; open: (book: Book) => void }) {
  const s = useStyle(),
    { t, p } = s;
  const [width, setWidth] = useState(0);
  const coverWidth = Math.floor((width - 16) / 2);
  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}
    >
      {!books.length && <Label>{t.none}</Label>}
      {coverWidth > 0 &&
        books.map((book) => (
          <Pressable
            key={book.id}
            onPress={() => open(book)}
            accessibilityRole="button"
            accessibilityLabel={book.title[p.lang] || t.untitled}
            style={({ pressed }) => ({
              borderRadius: 18,
              borderWidth: 1,
              borderColor: s.edge,
              boxShadow: pressed ? s.insetShadow : s.shadow,
              overflow: 'hidden',
            })}
          >
            <Cover book={book} width={coverWidth} />
            {book.progress === 100 && (
              <View
                style={{
                  position: 'absolute',
                  bottom: 8,
                  left: 8,
                  borderRadius: 12,
                  paddingHorizontal: 8,
                  paddingVertical: 2,
                  backgroundColor: '#d4eaca',
                  boxShadow: s.controlShadow,
                }}
              >
                <Label style={{ color: '#18351b', fontSize: 12 }}>✓ {t.done}</Label>
              </View>
            )}
          </Pressable>
        ))}
    </View>
  );
}
