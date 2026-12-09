import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import QRCode from 'react-native-qrcode-svg';
import Svg, { Line } from 'react-native-svg';
import type { Receipt } from '../../../shared/reader';
import { ApiError, reader } from '../api/reader';
import { brand, useStyle } from '../theme/theme';
import { Icon, Label, Row, type IconName } from '../ui/elements';
import { SoftPressable as Pressable } from '../ui/soft-pressable';
import { Bar } from '../ui/store';
import { ToolButton } from './profile';
import { AuthError } from './auth-fields';
import { formatDateTime, formatPrice, paymentMethod, successTone } from './purchase';

type Strings = ReturnType<typeof useStyle>['t'];

const esc = (v: string) =>
  v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Printable receipt (expo-print renders this to PDF; on web it is printed from a hidden frame). */
export function receiptHtml(r: Receipt, t: Strings, lang: 'mn' | 'en') {
  const row = (k: string, v: string, strong = false) =>
    `<tr><td class="k">${esc(k)}</td><td class="v${strong ? ' strong' : ''}">${esc(v)}</td></tr>`;
  const rule = '<tr><td colspan="2"><hr></td></tr>';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(r.receiptNo)}</title>
<style>
  body{font-family:-apple-system,Roboto,Helvetica,Arial,sans-serif;color:#172b40;margin:32px}
  .card{max-width:420px;margin:0 auto;border:1px solid #d6e9f7;border-radius:18px;padding:20px}
  .brand{font-size:17px;font-weight:700}.tag{font-size:12px;color:#607589}
  .paid{float:right;background:#e2f6ec;color:#1c9461;font-size:11px;font-weight:600;border-radius:10px;padding:4px 10px}
  .head{text-align:center;margin:14px 0 4px;color:#087ac0;font-size:11px;font-weight:700;letter-spacing:1.5px}
  .no{text-align:center;font-size:13px;font-weight:500}
  table{width:100%;border-collapse:collapse;font-size:13px}td{padding:6px 0}
  .k{color:#607589}.v{text-align:right;font-weight:500}.strong{font-weight:700}
  hr{border:0;border-top:1.5px dashed #d6e9f7;margin:4px 0}
  .total td{font-size:17px;font-weight:700}.total .v{color:#087ac0}
</style></head><body><div class="card">
<span class="paid">✓ ${esc(t.paidBadge)}</span>
<div class="brand">Nom Unsh</div><div class="tag">${esc(t.storeTagline)}</div>
<div class="head">${esc(t.receiptHeading)}</div><div class="no">№ ${esc(r.receiptNo)}</div>
<table>${rule}
${row(t.receiptDate, formatDateTime(r.paidAt))}
${row(t.buyer, r.buyer ?? t.guestReader)}
${row(t.paymentMethod, paymentMethod(r))}
${r.providerTxn ? row(t.qpayTxn, r.providerTxn) : ''}
${rule}
${row(`${r.book.title[lang]} — ${r.book.author[lang]} · ${t.ebook} × ${r.quantity}`, formatPrice(r.amount), true)}
${rule}
${r.vat ? row(t.netAmount, formatPrice(r.vat.net)) + row(t.vat, formatPrice(r.vat.tax)) : ''}
<tr class="total"><td class="k" style="color:#172b40">${esc(t.totalPaid)}</td><td class="v">${esc(formatPrice(r.amount))}</td></tr>
</table></div></body></html>`;
}

function printOnWeb(html: string) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
  document.body.appendChild(frame);
  frame.contentDocument!.open();
  frame.contentDocument!.write(html);
  frame.contentDocument!.close();
  frame.contentWindow!.focus();
  frame.contentWindow!.print();
  setTimeout(() => frame.remove(), 1000);
}

/** Native: render a PDF and open the system share sheet (save, mail, messengers). Web: print dialog. */
async function sharePdf(r: Receipt, t: Strings, lang: 'mn' | 'en') {
  const html = receiptHtml(r, t, lang);
  if (Platform.OS === 'web') return printOnWeb(html);
  const { uri } = await Print.printToFileAsync({ html });
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing unavailable');
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: r.receiptNo });
}

function Dashed() {
  const s = useStyle();
  return (
    <Svg width="100%" height={1.5}>
      <Line x1="0" y1="0.75" x2="100%" y2="0.75" stroke={s.edge} strokeWidth={1.5} strokeDasharray="4.95 3.96" />
    </Svg>
  );
}

function Line2({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  const s = useStyle();
  return (
    <Row style={{ flexWrap: 'nowrap', gap: 12 }}>
      <Label style={{ flex: 1, fontSize: 13, color: s.muted }}>{k}</Label>
      <Label lines={1} style={{ fontSize: 13, fontWeight: strong ? '700' : '500', flexShrink: 1, textAlign: 'right' }}>
        {v}
      </Label>
    </Row>
  );
}

function Action({ label, icon, primary, onPress, disabled }: {
  label: string; icon: IconName; primary?: boolean; onPress: () => void; disabled?: boolean;
}) {
  const s = useStyle(),
    color = primary ? s.onAccent : s.inkAccent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        height: 54,
        borderRadius: 14,
        borderWidth: primary ? 0 : 1,
        borderColor: s.edge,
        backgroundColor: primary ? s.accent : pressed ? s.banner : s.surface,
        flexDirection: 'row',
        gap: 8,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.45 : pressed ? 0.9 : 1,
      })}
    >
      <Icon name={icon} size={19} color={color} />
      <Label style={{ fontSize: 15, fontWeight: '600', color }}>{label}</Label>
    </Pressable>
  );
}

/** Page tint behind the receipt card (Figma #f3f6f9). */
export const receiptBackground = (s: ReturnType<typeof useStyle>) => (s.dark ? s.wash : '#f3f6f9');

export function ReceiptScreen({ purchaseId, back }: { purchaseId: string; back: () => void }) {
  const s = useStyle(),
    { t, p } = s;
  const [r, setR] = useState<Receipt>(),
    [failed, setFailed] = useState(false),
    [busy, setBusy] = useState(false),
    [mail, setMail] = useState<{ state: 'idle' | 'sending' | 'sent' | 'error'; text?: string }>({ state: 'idle' });
  useEffect(() => {
    let live = true;
    reader
      .receipt(purchaseId)
      .then((x) => live && setR(x))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [purchaseId]);
  async function act(work: (r: Receipt, t: Strings, lang: 'mn' | 'en') => Promise<void> | void) {
    if (!r || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await work(r, t, p.lang);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  /** The server emails HTML + PDF to the account's address; the purchase itself is never touched. */
  async function sendEmail() {
    if (!r || mail.state === 'sending') return;
    setMail({ state: 'sending' });
    try {
      const { to } = await reader.emailReceipt(purchaseId, p.lang);
      setMail({ state: 'sent', text: t.emailSent.replace('{email}', to) });
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      const text =
        status === 503 ? t.emailOff : status === 429 ? t.emailWait : status === 400 ? t.emailNoAccount : t.emailFailed;
      setMail({ state: 'error', text });
    }
  }
  const sending = mail.state === 'sending';
  return (
    <View style={{ flexGrow: 1, gap: 16 }}>
      <Bar title={t.receiptTitle} back={back} gap={12} surface>
        <ToolButton icon="upload" label={t.share} surface disabled={!r || busy} onPress={() => act(sharePdf)} />
      </Bar>
      {failed && <Label style={{ color: s.muted }}>{t.failed}</Label>}
      {!r ? (
        !failed && <ActivityIndicator color={s.accent} />
      ) : (
        <View
          style={{
            backgroundColor: s.surface,
            borderWidth: 1,
            borderColor: s.edge,
            borderRadius: 18,
            padding: 20,
            gap: 12,
            boxShadow: s.dark ? undefined : '0 6px 20px #175f9614',
          }}
        >
          <Row style={{ flexWrap: 'nowrap', gap: 12 }}>
            <View
              style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: s.chip, alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name="book" size={22} color={s.inkAccent} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Label style={{ fontSize: 17, fontWeight: '700' }}>Nom Unsh</Label>
              <Label style={{ fontSize: 12, color: s.muted }}>{t.storeTagline}</Label>
            </View>
            <Row
              style={{
                flexWrap: 'nowrap',
                gap: 4,
                backgroundColor: successTone(s).bg,
                borderRadius: 10,
                paddingLeft: 8,
                paddingRight: 10,
                paddingVertical: 4,
              }}
            >
              <Icon name="check" size={12} color={successTone(s).fg} />
              <Label style={{ fontSize: 11, fontWeight: '600', color: successTone(s).fg }}>{t.paidBadge}</Label>
            </Row>
          </Row>
          <View style={{ alignItems: 'center', gap: 2 }}>
            <Label style={{ fontSize: 11, fontWeight: '700', letterSpacing: 1.5, color: s.inkAccent }}>{t.receiptHeading}</Label>
            <Label style={{ fontSize: 13, fontWeight: '500' }}>№ {r.receiptNo}</Label>
          </View>
          <Dashed />
          <Line2 k={t.receiptDate} v={formatDateTime(r.paidAt)} />
          <Line2 k={t.buyer} v={r.buyer ?? t.guestReader} />
          <Line2 k={t.paymentMethod} v={paymentMethod(r)} />
          {r.providerTxn && <Line2 k={t.qpayTxn} v={r.providerTxn} />}
          <Dashed />
          <Row style={{ flexWrap: 'nowrap', gap: 12 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Label lines={1} style={{ fontSize: 14, fontWeight: '600' }}>{r.book.title[p.lang]}</Label>
              <Label lines={1} style={{ fontSize: 12, color: s.muted }}>
                {r.book.author[p.lang]} · {t.ebook} × {r.quantity}
              </Label>
            </View>
            <Label style={{ fontSize: 14, fontWeight: '600' }}>{formatPrice(r.amount)}</Label>
          </Row>
          <Dashed />
          {r.vat && (
            <>
              <Line2 k={t.netAmount} v={formatPrice(r.vat.net)} />
              <Line2 k={t.vat} v={formatPrice(r.vat.tax)} />
            </>
          )}
          <Row style={{ flexWrap: 'nowrap', gap: 12 }}>
            <Label style={{ flex: 1, fontSize: 17, fontWeight: '700' }}>{t.totalPaid}</Label>
            <Label style={{ fontSize: 17, fontWeight: '700', color: s.inkAccent }}>{formatPrice(r.amount)}</Label>
          </Row>
          <Dashed />
          <Row style={{ flexWrap: 'nowrap', gap: 12 }}>
            {/* White behind the code so it stays scannable in dark mode. */}
            <View style={{ backgroundColor: brand.white, borderRadius: 4 }}>
              <QRCode value={r.receiptNo} size={56} color={brand.ink} backgroundColor={brand.white} quietZone={0} />
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Label style={{ fontSize: 13, fontWeight: '600' }}>{t.verifyCode}</Label>
              <Label style={{ fontSize: 12, color: s.muted }}>{t.verifyHint}</Label>
            </View>
          </Row>
        </View>
      )}
      <View style={{ flexGrow: 1, minHeight: 24 }} />
      <Row style={{ flexWrap: 'nowrap', gap: 10 }}>
        <Action primary icon="download" label={t.downloadPdf} disabled={!r || busy} onPress={() => act(sharePdf)} />
        <Action
          icon={mail.state === 'sent' ? 'check' : 'envelope'}
          label={sending ? t.emailSending : t.emailReceipt}
          disabled={!r || busy || sending}
          onPress={sendEmail}
        />
      </Row>
      {mail.state === 'error' && <AuthError message={mail.text!} />}
      {mail.state === 'sent' && (
        <Label style={{ fontSize: 13, textAlign: 'center', color: successTone(s).fg }}>{mail.text}</Label>
      )}
    </View>
  );
}
