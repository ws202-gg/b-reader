import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Image, Linking, Platform, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Book, Lang, Purchase, Receipt } from '../../../shared/reader';
import { reader } from '../api/reader';
import { brand, useStyle } from '../theme/theme';
import { Cover } from '../ui/cover';
import { Button, Icon, Label, Row } from '../ui/elements';
import { SoftPressable as Pressable } from '../ui/soft-pressable';
import { Bar } from '../ui/store';

/** 9900 → "9,900₮" (the grouping the Figma screens use in both languages). */
export const formatPrice = (amount: number) => String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '₮';

/** Green "paid" tint used by the success screen, receipt badge and library badge (Figma #e2f6ec / #1c9461). */
export const successTone = (s: { dark: boolean; mint: string }) =>
  s.dark ? { bg: s.mint, fg: '#5fd39b' } : { bg: '#e2f6ec', fg: '#1c9461' };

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
        // In the panel's own flow above the price row: an absolute label outside the panel
        // ended up behind the buy button on iOS. Two lines at most, so narrow phones wrap
        // instead of cutting the sentence.
        <View
          pointerEvents="none"
          style={{ width: '100%', maxWidth: 620, alignSelf: 'center', alignItems: 'center', marginBottom: 12 }}
        >
          <Label
            lines={2}
            style={{
              textAlign: 'center',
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

/** How often the payment screen asks the API whether the invoice is paid. */
export const POLL_MS = 3000;

// Bank apps shown under the QR (Figma "Банкууд"). Badge tints are fixed brand-like pastels.
const BANKS: { mark: string; tint: string; name: Record<Lang, string> }[] = [
  { mark: 'ХА', tint: '#d9edde', name: { mn: 'Хаан банк', en: 'Khan Bank' } },
  { mark: 'ГО', tint: '#dbe5fa', name: { mn: 'Голомт банк', en: 'Golomt Bank' } },
  { mark: 'ХХ', tint: '#dbebf7', name: { mn: 'ХХБ', en: 'TDB' } },
  { mark: 'ХС', tint: '#fae5d6', name: { mn: 'Хас банк', en: 'XacBank' } },
  { mark: 'ТБ', tint: '#ede0f5', name: { mn: 'Төрийн банк', en: 'State Bank' } },
  { mark: 'QP', tint: '#eaf6ff', name: { mn: 'QPay хэтэвч', en: 'QPay wallet' } },
];

const mmss = (ms: number) => {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
};

/** QPay returns ~24 bank apps; the first six (its own order) show until the reader asks for all. */
const BANKS_SHOWN = 6;

/** Splits into rows of n, padding the last row so cards keep the same width. */
function chunk<T>(items: T[], n: number): (T | undefined)[][] {
  const rows: (T | undefined)[][] = [];
  for (let i = 0; i < items.length; i += n) {
    const row: (T | undefined)[] = items.slice(i, i + n);
    while (row.length < n) row.push(undefined);
    rows.push(row);
  }
  return rows;
}

type BankItem = { key: string; name: string; tint: string; logo?: string; mark?: string; open?: () => void };

/** Figma "Банкууд" card: badge (logo or initials) and name. Pressable only when it opens a bank app. */
function BankCard({ name, logo, mark, tint, open, disabled }: {
  name: string; logo?: string; mark?: string; tint: string; open?: () => void; disabled?: boolean;
}) {
  const s = useStyle();
  const [broken, setBroken] = useState(false);
  const badge = (
    <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: tint, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {logo && !broken ? (
        <Image source={{ uri: logo }} style={{ width: 30, height: 30 }} onError={() => setBroken(true)} accessibilityIgnoresInvertColors />
      ) : (
        <Label style={{ fontSize: 10, fontWeight: '700', color: brand.ink }}>
          {mark ?? name.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}
        </Label>
      )}
    </View>
  );
  const card = {
    // Explicit basis so pressable, plain and spacer cells share a row equally on web too.
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    gap: 8,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    paddingLeft: 10,
    paddingRight: 8,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: s.edge,
    backgroundColor: s.surface,
  };
  const label = <Label lines={2} style={{ flex: 1, fontSize: 12, fontWeight: '500' }}>{name}</Label>;
  if (!open)
    return (
      <View style={card}>
        {badge}
        {label}
      </View>
    );
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={name}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={open}
      style={({ pressed }) => ({ ...card, backgroundColor: pressed ? s.banner : s.surface, opacity: disabled ? 0.45 : 1 })}
    >
      {badge}
      {label}
    </Pressable>
  );
}

/** Figma icon/spinner: a light track with an accent quarter arc, rotating. */
function Spinner() {
  const s = useStyle(),
    spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (s.reduceMotion) return;
    const loop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' }),
    );
    loop.start();
    return () => loop.stop();
  }, [spin, s.reduceMotion]);
  return (
    <Animated.View style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>
      <Svg width={18} height={18} viewBox="0 0 18 18" fill="none">
        <Path d="M15.75 9A6.75 6.75 0 1 1 9 2.25" stroke={s.dark ? s.edge : '#cce5f5'} strokeWidth={1.8} strokeLinecap="round" />
        <Path d="M9 2.25A6.75 6.75 0 0 1 15.75 9" stroke={s.accent} strokeWidth={1.8} strokeLinecap="round" />
      </Svg>
    </Animated.View>
  );
}

/** QPay screen: QR invoice, countdown, and a status check every 3 seconds until paid. */
export function Payment({
  book,
  purchase,
  back,
  paid,
}: {
  book: Book;
  purchase: Purchase;
  back: () => void;
  paid: (purchase: Purchase) => void;
}) {
  const s = useStyle(),
    { t, p } = s;
  const [current, setCurrent] = useState(purchase),
    [now, setNow] = useState(Date.now()),
    [renewing, setRenewing] = useState(false),
    [allBanks, setAllBanks] = useState(false),
    inflight = useRef(false);
  const pending = current.status === 'pending';

  const check = useCallback(async () => {
    if (inflight.current) return;
    inflight.current = true;
    try {
      setCurrent(await reader.purchaseStatus(current.id));
    } catch {
      // Network blips are retried by the next poll.
    } finally {
      inflight.current = false;
    }
  }, [current.id]);

  useEffect(() => {
    if (!pending) return;
    const poll = setInterval(check, POLL_MS),
      tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [pending, check]);

  const announced = useRef(false);
  useEffect(() => {
    if (current.status !== 'paid' || announced.current) return;
    announced.current = true;
    paid(current);
  }, [current, paid]);

  const [missingApp, setMissingApp] = useState<string>();
  async function openBank(link: string, name: string) {
    setMissingApp(undefined);
    try {
      await Linking.openURL(link);
    } catch {
      // Not installed (or no handler on this device): the QR code still works.
      setMissingApp(name);
    }
  }

  async function renew() {
    setRenewing(true);
    try {
      setCurrent(await reader.purchase(book.id));
      setNow(Date.now());
    } catch {
      // Keep the expired state; the reader can try again.
    } finally {
      setRenewing(false);
    }
  }

  const left = current.expiresAt - now;
  // Paid for a book the reader already owns: the server is returning that money.
  const duplicate = current.status === 'duplicate' || current.status === 'refund_pending' || current.status === 'refunded';
  const expired = current.status === 'expired' || (pending && left <= 0);
  const closed = expired || duplicate;
  const format = book.source === 'manuscript' ? t.manuscript : book.source.toUpperCase();
  return (
    <View style={{ gap: 18 }}>
      <Bar title={t.payTitle} back={back} gap={12} />
      <Row
        style={{
          flexWrap: 'nowrap',
          gap: 14,
          paddingLeft: 14,
          paddingRight: 16,
          paddingVertical: 14,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: s.edge,
          backgroundColor: s.surface,
        }}
      >
        <Cover book={book} width={50} height={72} titleOnly />
        <View style={{ flex: 1, gap: 3 }}>
          <Label lines={1} style={{ fontSize: 16, fontWeight: '600' }}>{book.title[p.lang]}</Label>
          <Label lines={1} style={{ fontSize: 13, color: s.muted }}>{book.author[p.lang]}</Label>
          <Label style={{ fontSize: 12, color: s.muted }}>{t.ebook} · {format}</Label>
        </View>
        <Label style={{ fontSize: 17, fontWeight: '700' }}>{formatPrice(current.amount)}</Label>
      </Row>

      <View style={{ backgroundColor: s.chip, borderRadius: 20, padding: 18, gap: 12, alignItems: 'center' }}>
        <Row style={{ gap: 8, flexWrap: 'nowrap' }}>
          <Label
            style={{
              backgroundColor: s.accent,
              color: s.onAccent,
              fontSize: 12,
              fontWeight: '700',
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 6,
              overflow: 'hidden',
            }}
          >
            QPay
          </Label>
          <Label style={{ fontSize: 15, fontWeight: '600' }}>{t.payByQr}</Label>
        </Row>
        {/* Always white behind the code so bank apps can scan it in dark mode too. */}
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={t.payByQr}
          style={{
            backgroundColor: brand.white,
            borderWidth: 1,
            borderColor: s.edge,
            borderRadius: 16,
            padding: 16,
            opacity: closed ? 0.25 : 1,
          }}
        >
          <QRCode value={current.qrText} size={176} color={brand.ink} backgroundColor={brand.white} quietZone={0} />
        </View>
        <Label style={{ fontSize: 13, color: s.muted, textAlign: 'center' }}>{t.scanHint}</Label>
        <Row
          style={{
            gap: 6,
            flexWrap: 'nowrap',
            backgroundColor: s.surface,
            borderRadius: 12,
            paddingHorizontal: 10,
            paddingVertical: 5,
          }}
        >
          <Icon name="clock" size={14} color={s.muted} />
          <Label style={{ fontSize: 12, fontWeight: '500', color: s.muted }}>
            {t.validFor} {mmss(closed ? 0 : left)}
          </Label>
        </Row>
      </View>

      <Label style={{ fontSize: 15, fontWeight: '600' }}>{t.orBank}</Label>
      {/* QPay invoices carry bank deep links; the mock provider shows the Figma list as information only. */}
      <View style={{ gap: 10 }}>
        {chunk<BankItem>(
          current.banks?.length
            ? current.banks.slice(0, allBanks ? undefined : BANKS_SHOWN).map((b) => ({
                key: b.link,
                name: (p.lang === 'mn' ? b.description : undefined) ?? b.name,
                logo: b.logo,
                tint: s.chip,
                open: () => openBank(b.link, b.name),
              }))
            : BANKS.map((b) => ({ key: b.mark, name: b.name[p.lang], mark: b.mark, tint: b.tint })),
          3,
        ).map((row, r) => (
          <Row key={r} style={{ gap: 10, flexWrap: 'nowrap', alignItems: 'stretch' }}>
            {row.map((bank, i) => {
              if (!bank)
                // Same padding and border as BankCard: on web flex-basis 0 still keeps them, so an empty spacer would be narrower.
                return (
                  <View
                    key={i}
                    style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, paddingLeft: 10, paddingRight: 8, borderWidth: 1, borderColor: 'transparent' }}
                  />
                );
              const { key, ...props } = bank;
              return <BankCard key={key} {...props} disabled={closed} />;
            })}
          </Row>
        ))}
      </View>
      {!allBanks && (current.banks?.length ?? 0) > BANKS_SHOWN && (
        <Pressable
          accessibilityRole="button"
          onPress={() => setAllBanks(true)}
          hitSlop={8}
          style={{ alignSelf: 'center', paddingVertical: 4 }}
        >
          <Label style={{ fontSize: 13, fontWeight: '700', color: s.inkAccent }}>
            {t.allBanks.replace('{count}', String(current.banks!.length))}
          </Label>
        </Pressable>
      )}
      {missingApp && (
        <Label style={{ fontSize: 12, color: s.muted }}>
          {t.bankAppMissing.replace('{bank}', missingApp)}
        </Label>
      )}

      <Row
        style={{
          gap: 10,
          flexWrap: 'nowrap',
          backgroundColor: s.chip,
          borderRadius: 14,
          paddingHorizontal: 14,
          paddingVertical: 12,
        }}
      >
        {duplicate ? (
          <Icon name="receipt" size={18} color={s.muted} />
        ) : expired ? (
          <Icon name="clock" size={18} color={s.muted} />
        ) : (
          <Spinner />
        )}
        <Label style={{ flex: 1, fontSize: 13, fontWeight: '500' }} lines={3}>
          {current.status === 'refunded'
            ? t.duplicateRefunded
            : duplicate
              ? t.duplicateRefunding
              : expired
                ? t.invoiceExpired
                : t.awaitingPayment}
        </Label>
        {!duplicate && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={expired ? t.newInvoice : t.checkPayment}
            disabled={renewing}
            onPress={expired ? renew : check}
            hitSlop={10}
          >
            <Label style={{ fontSize: 13, fontWeight: '700', color: s.inkAccent, opacity: renewing ? 0.45 : 1 }}>
              {expired ? t.newInvoice : t.checkPayment}
            </Label>
          </Pressable>
        )}
      </Row>
    </View>
  );
}

/** 2026.12.09 14:32 in the reader's local time, as on the Figma receipt. */
export function formatDateTime(ms: number) {
  const d = new Date(ms),
    two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${two(d.getMonth() + 1)}.${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** "QPay · Хаан банк"; the mock provider stands in for QPay, so it is labelled the same. */
export const paymentMethod = (r: Pick<Receipt, 'bank'>) => ['QPay', r.bank].filter(Boolean).join(' · ');

/** Success screen shown once the invoice is paid: summary rows and next steps. */
export function PaymentSuccess({
  book,
  purchase,
  read,
  receipt,
  library,
}: {
  book: Book;
  purchase: Purchase;
  read: () => void;
  receipt: () => void;
  library: () => void;
}) {
  const s = useStyle(),
    { t, p } = s;
  const [data, setData] = useState<Receipt>();
  useEffect(() => {
    let live = true;
    reader
      .receipt(purchase.id)
      .then((r) => live && setData(r))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [purchase.id]);
  const title = book.title[p.lang];
  const rows: [string, string, boolean?][] = [
    [t.receiptBook, title],
    [t.receiptAmount, formatPrice(purchase.amount), true],
    [t.paymentMethod, data ? paymentMethod(data) : paymentMethod(purchase)],
    [t.receiptNo, purchase.receiptNo],
    [t.receiptDate, formatDateTime(data?.paidAt ?? purchase.paidAt ?? Date.now())],
  ];
  return (
    <View style={{ flexGrow: 1, gap: 12, alignItems: 'center', paddingTop: 58 }}>
      <View
        style={{
          width: 96,
          height: 96,
          borderRadius: 48,
          backgroundColor: successTone(s).bg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Svg width={46} height={46} viewBox="0 0 46 46" fill="none">
          <Path
            d="M9.58333 23.9583L18.2083 32.5833L36.4167 14.375"
            stroke={successTone(s).fg}
            strokeWidth={4.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </View>
      <Label style={{ fontSize: 26, fontWeight: '700', textAlign: 'center' }}>{t.paySuccess}</Label>
      <Label style={{ fontSize: 14, lineHeight: 22, color: s.muted, textAlign: 'center' }}>
        {t.addedToLibrary.replace('{title}', title)}
        {'\n'}
        {t.fullUnlocked}
      </Label>
      <View
        style={{
          alignSelf: 'stretch',
          borderWidth: 1,
          borderColor: s.edge,
          borderRadius: 16,
          backgroundColor: s.surface,
          paddingHorizontal: 16,
          paddingVertical: 6,
        }}
      >
        {rows.map(([k, v, bold], i) => (
          <Row
            key={k}
            style={{
              flexWrap: 'nowrap',
              paddingVertical: 13,
              borderBottomWidth: i < rows.length - 1 ? 1 : 0,
              borderColor: s.edge,
            }}
          >
            <Label style={{ flex: 1, fontSize: 13, color: s.muted }}>{k}</Label>
            <Label lines={1} style={{ fontSize: 13, fontWeight: bold ? '700' : '500', flexShrink: 1, textAlign: 'right' }}>
              {v}
            </Label>
          </Row>
        ))}
      </View>
      <View style={{ flexGrow: 1, minHeight: 24 }} />
      <View style={{ alignSelf: 'stretch', gap: 12 }}>
        <Button active icon="book" label={t.startReading} labelSize={15} onPress={read} />
        <Button icon="receipt" label={t.getReceipt} labelSize={15} disabled={!data} onPress={receipt} />
        <Pressable
          accessibilityRole="button"
          onPress={library}
          style={{ height: 40, alignItems: 'center', justifyContent: 'center' }}
        >
          <Label style={{ fontSize: 15, fontWeight: '600', color: s.inkAccent }}>{t.backToLibrary}</Label>
        </Pressable>
      </View>
      {!data && <ActivityIndicator color={s.accent} style={{ position: 'absolute', top: 0 }} />}
    </View>
  );
}
