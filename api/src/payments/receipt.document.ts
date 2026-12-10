/**
 * The receipt as an email (HTML + plain text) and a PDF, following the Figma
 * "18 Төлбөрийн баримт" card that the app's receipt screen also renders.
 */
import PDFDocument from 'pdfkit';
import { resolve } from 'node:path';
import type { Receipt } from '../../../shared/reader';

export type Lang = 'mn' | 'en';

const LABELS = {
  mn: {
    paid: 'Төлөгдсөн',
    tagline: 'Цахим номын дэлгүүр',
    heading: 'ТӨЛБӨРИЙН БАРИМТ',
    date: 'Огноо',
    buyer: 'Худалдан авагч',
    guest: 'Зочин уншигч',
    method: 'Төлбөрийн хэрэгсэл',
    txn: 'QPay гүйлгээ',
    ebook: 'Цахим ном',
    net: 'НӨАТ-гүй дүн',
    vat: 'НӨАТ (10%)',
    total: 'Нийт төлсөн',
    subject: 'Nom Unsh · Төлбөрийн баримт',
    intro: 'Худалдан авалтад баярлалаа. Төлбөрийн баримтыг PDF хэлбэрээр хавсаргав.',
  },
  en: {
    paid: 'Paid',
    tagline: 'E-book store',
    heading: 'PAYMENT RECEIPT',
    date: 'Date',
    buyer: 'Buyer',
    guest: 'Guest reader',
    method: 'Payment method',
    txn: 'QPay transaction',
    ebook: 'E-book',
    net: 'Amount excl. VAT',
    vat: 'VAT (10%)',
    total: 'Total paid',
    subject: 'Nom Unsh · Payment receipt',
    intro: 'Thank you for your purchase. Your receipt is attached as a PDF.',
  },
} as const;

/** Figma colours (same as the app's light theme). */
const C = { ink: '#172b40', muted: '#607589', edge: '#d6e9f7', accent: '#087ac0', mint: '#e2f6ec', green: '#1c9461' };

export const formatPrice = (amount: number) => String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '₮';

/** 2026.12.09 14:32 in Ulaanbaatar time (UTC+8), whatever the server's time zone. */
export function formatDateTime(ms: number) {
  const d = new Date(ms + 8 * 3600_000),
    two = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}.${two(d.getUTCMonth() + 1)}.${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}

interface Line {
  key: string;
  value: string;
  strong?: boolean;
}

/** The receipt's rows, in groups separated by dashed rules; shared by every format. */
function lines(r: Receipt, lang: Lang) {
  const t = LABELS[lang];
  const details: Line[] = [
    { key: t.date, value: formatDateTime(r.paidAt) },
    { key: t.buyer, value: r.buyer ?? t.guest },
    { key: t.method, value: ['QPay', r.bank].filter(Boolean).join(' · ') },
    ...(r.providerTxn ? [{ key: t.txn, value: r.providerTxn }] : []),
  ];
  const item: Line = {
    key: `${r.book.title[lang]} — ${r.book.author[lang]} · ${t.ebook} × ${r.quantity}`,
    value: formatPrice(r.amount),
    strong: true,
  };
  const vat: Line[] = r.vat
    ? [
        { key: t.net, value: formatPrice(r.vat.net) },
        { key: t.vat, value: formatPrice(r.vat.tax) },
      ]
    : [];
  return { t, details, item, vat, total: { key: t.total, value: formatPrice(r.amount) } };
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function receiptSubject(r: Receipt, lang: Lang) {
  return `${LABELS[lang].subject} № ${r.receiptNo}`;
}

export function receiptText(r: Receipt, lang: Lang) {
  const { t, details, item, vat, total } = lines(r, lang);
  return [
    t.intro,
    '',
    `${t.heading} № ${r.receiptNo}`,
    ...[...details, item, ...vat, total].map((l) => `${l.key}: ${l.value}`),
  ].join('\n');
}

/** Inline styles and tables only: mail clients drop most <style> rules and flexbox. */
export function receiptHtml(r: Receipt, lang: Lang) {
  const { t, details, item, vat, total } = lines(r, lang);
  const row = (l: Line) =>
    `<tr><td style="padding:6px 12px 6px 0;color:${C.muted};font-size:13px">${esc(l.key)}</td>` +
    `<td style="padding:6px 0;text-align:right;white-space:nowrap;font-size:13px;font-weight:${l.strong ? 700 : 500};color:${C.ink}">${esc(l.value)}</td></tr>`;
  const rule = `<tr><td colspan="2" style="padding:4px 0"><div style="border-top:1.5px dashed ${C.edge}"></div></td></tr>`;
  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(r.receiptNo)}</title></head>
<body style="margin:0;padding:24px 12px;background:#f5faff;font-family:Roboto,-apple-system,Helvetica,Arial,sans-serif;color:${C.ink}">
<p style="max-width:420px;margin:0 auto 16px;font-size:14px;line-height:1.5">${esc(t.intro)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:420px;margin:0 auto;background:#fff;border:1px solid ${C.edge};border-radius:18px;border-collapse:separate">
<tr><td style="padding:20px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
<tr><td style="font-size:17px;font-weight:700">Nom Unsh<div style="font-size:12px;font-weight:400;color:${C.muted}">${esc(t.tagline)}</div></td>
<td style="text-align:right;vertical-align:top"><span style="background:${C.mint};color:${C.green};font-size:11px;font-weight:600;border-radius:10px;padding:4px 10px">&#10003; ${esc(t.paid)}</span></td></tr>
<tr><td colspan="2" style="padding-top:14px;text-align:center;color:${C.accent};font-size:11px;font-weight:700;letter-spacing:1.5px">${esc(t.heading)}</td></tr>
<tr><td colspan="2" style="padding-bottom:6px;text-align:center;font-size:13px;font-weight:500">№ ${esc(r.receiptNo)}</td></tr>
${rule}${details.map(row).join('')}${rule}${row(item)}${rule}${vat.map(row).join('')}
<tr><td style="padding:8px 12px 0 0;font-size:17px;font-weight:700">${esc(total.key)}</td><td style="padding:8px 0 0;text-align:right;font-size:17px;font-weight:700;color:${C.accent}">${esc(total.value)}</td></tr>
</table></td></tr></table></body></html>`;
}

/** Roboto ships in api/assets/fonts: PDF's built-in fonts have no Cyrillic (Ө, Ү). */
const FONTS = resolve(__dirname, '../../../assets/fonts');

/** A5-wide receipt card. `compress: false` keeps the PDF readable for tests. */
export function receiptPdf(r: Receipt, lang: Lang, options: { compress?: boolean } = {}): Promise<Buffer> {
  const { t, details, item, vat, total } = lines(r, lang);
  const doc = new PDFDocument({
    size: 'A5',
    margin: 0,
    compress: options.compress ?? true,
    info: { Title: `${t.heading} ${r.receiptNo}`, Author: 'Nom Unsh' },
  });
  doc.registerFont('regular', resolve(FONTS, 'Roboto-Regular.ttf'));
  doc.registerFont('bold', resolve(FONTS, 'Roboto-Bold.ttf'));
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((ok, fail) => {
    doc.on('end', () => ok(Buffer.concat(chunks)));
    doc.on('error', fail);
  });

  const cardX = 28, cardW = doc.page.width - 56, pad = 20;
  const left = cardX + pad, width = cardW - pad * 2, top = 36;
  let y = top + pad;

  // Header: brand and tagline on the left, green "paid" badge on the right.
  doc.font('bold').fontSize(17).fillColor(C.ink).text('Nom Unsh', left, y, { lineBreak: false });
  doc.font('regular').fontSize(12).fillColor(C.muted).text(t.tagline, left, y + 22, { lineBreak: false });
  doc.font('bold').fontSize(11);
  const badgeText = doc.widthOfString(t.paid), badgeW = badgeText + 34, badgeX = left + width - badgeW;
  doc.roundedRect(badgeX, y, badgeW, 22, 10).fill(C.mint);
  // Roboto has no ✓ glyph, so the tick is drawn.
  doc.save().lineWidth(1.6).strokeColor(C.green).lineCap('round').lineJoin('round')
    .moveTo(badgeX + 10, y + 11.5).lineTo(badgeX + 13.5, y + 15).lineTo(badgeX + 20, y + 7.5).stroke().restore();
  doc.fillColor(C.green).text(t.paid, badgeX + 24, y + 5, { lineBreak: false });
  y += 52;

  doc.font('bold').fontSize(11).fillColor(C.accent).text(t.heading, left, y, { width, align: 'center', characterSpacing: 1.5 });
  y += 18;
  doc.font('regular').fontSize(13).fillColor(C.ink).text(`№ ${r.receiptNo}`, left, y, { width, align: 'center' });
  y += 26;

  const rule = () => {
    doc.save().moveTo(left, y).lineTo(left + width, y).lineWidth(1.5).dash(4.95, { space: 3.96 }).strokeColor(C.edge).stroke().undash().restore();
    y += 10;
  };
  const row = (l: Line, size = 13, valueColor: string = C.ink, keyColor: string = C.muted, keyBold = false) => {
    doc.font(l.strong ? 'bold' : 'regular').fontSize(size);
    const valueW = doc.widthOfString(l.value), keyW = width - valueW - 16;
    doc.font(keyBold ? 'bold' : 'regular').fontSize(size);
    const keyH = doc.heightOfString(l.key, { width: keyW });
    doc.fillColor(keyColor).text(l.key, left, y, { width: keyW });
    doc.font(l.strong ? 'bold' : 'regular').fillColor(valueColor).text(l.value, left + width - valueW, y, { lineBreak: false });
    y += Math.max(keyH, size * 1.2) + 10;
  };

  rule();
  details.forEach((l) => row(l));
  rule();
  row(item);
  rule();
  vat.forEach((l) => row(l));
  row({ ...total, strong: true }, 17, C.accent, C.ink, true);

  doc.roundedRect(cardX, top, cardW, y - top + pad - 10, 18).lineWidth(1).strokeColor(C.edge).stroke();
  doc.end();
  return done;
}
