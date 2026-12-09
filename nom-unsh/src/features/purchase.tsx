import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Book } from '../../../shared/reader';
import { useStyle } from '../theme/theme';
import { Icon, Label } from '../ui/elements';
import { SoftPressable as Pressable } from '../ui/soft-pressable';

/** 9900 → "9,900₮" (the grouping the Figma screens use in both languages). */
export const formatPrice = (amount: number) => String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '₮';

/** A priced book the reader can still buy. */
export const forSale = (book: Book): book is Book & { price: number } =>
  !!book.price && !book.purchased && !book.mine;

/** Fixed bottom panel on the book detail screen: price and the buy button. */
export function PurchaseBar({
  book,
  buy,
  busy,
}: {
  book: Book & { price: number; locked?: boolean };
  buy: () => void;
  busy: boolean;
}) {
  const s = useStyle(),
    { t } = s,
    insets = useSafeAreaInsets();
  return (
    <View
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: s.surface,
        borderTopWidth: 1,
        borderColor: s.edge,
        boxShadow: s.dark ? '0 -6px 24px #00000030' : '0 -6px 24px #175f961a',
        paddingTop: 16,
        paddingBottom: Math.max(26, insets.bottom + 10),
        paddingHorizontal: 20,
      }}
    >
      {book.locked && (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', left: 0, right: 0, bottom: '100%', marginBottom: 12, alignItems: 'center' }}
        >
          <Label
            style={{
              backgroundColor: s.chip,
              color: s.inkAccent,
              fontSize: 12,
              fontWeight: '500',
              paddingHorizontal: 12,
              paddingVertical: 7,
              borderRadius: 14,
              overflow: 'hidden',
            }}
          >
            {t.freePreview}
          </Label>
        </View>
      )}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 16,
          width: '100%',
          maxWidth: 620,
          alignSelf: 'center',
        }}
      >
        <View style={{ gap: 2 }}>
          <Label style={{ fontSize: 12, color: s.muted }}>{t.price}</Label>
          <Label style={{ fontSize: 22, fontWeight: '700' }}>{formatPrice(book.price)}</Label>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.buy + ' · ' + formatPrice(book.price)}
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={buy}
          style={({ pressed }) => ({
            flex: 1,
            height: 54,
            borderRadius: 14,
            backgroundColor: s.accent,
            flexDirection: 'row',
            gap: 8,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: busy ? 0.45 : pressed ? 0.9 : 1,
          })}
        >
          <Icon name="cart" size={20} color={s.onAccent} />
          <Label style={{ fontSize: 16, fontWeight: '600', color: s.onAccent }}>{t.buy}</Label>
        </Pressable>
      </View>
    </View>
  );
}
