/**
 * Every QPay v2 RESPONSE field we read lives in this file.
 *
 * The public docs (developer.qpay.mn, Merchant v2.0.0) document request bodies
 * but not response bodies. The names below follow what QPay integrations commonly
 * receive and are UNVERIFIED until checked against the sandbox:
 * run with QPAY_DEBUG=true, compare the logged responses with the names here,
 * and fix them in this one file only. Each reader throws QpayShapeError when a
 * required field is missing, so a renamed field fails loudly instead of
 * silently marking something paid.
 */
import type { BankLink } from '../../../shared/reader';

export class QpayShapeError extends Error {
  constructor(what: string) {
    super('Unexpected QPay response: ' + what);
  }
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const str = (v: unknown) => (typeof v === 'string' && v.length ? v : undefined);
/** QPay may send amounts as numbers or numeric strings. */
const num = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);

// ---- POST /v2/auth/token and /v2/auth/refresh --------------------------------
// UNVERIFIED: access_token, refresh_token, expires_in, refresh_expires_in.
// Docs: expires_in is a Unix timestamp in seconds (absolute). We also accept a
// relative number of seconds, in case the sandbox differs.
export interface QpayToken {
  access: string;
  refresh?: string;
  /** ms epoch */
  accessExpires: number;
  /** ms epoch */
  refreshExpires?: number;
}
function expiry(v: unknown, now: number): number | undefined {
  const n = num(v);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return n > 1e9 ? n * 1000 : now + n * 1000;
}
export function readToken(body: unknown, now = Date.now()): QpayToken {
  const b = obj(body);
  const access = str(b.access_token);
  if (!access) throw new QpayShapeError('token.access_token');
  return {
    access,
    refresh: str(b.refresh_token),
    // Docs: default validity is 24h but varies; fall back to 1h if absent.
    accessExpires: expiry(b.expires_in, now) ?? now + 3600_000,
    refreshExpires: expiry(b.refresh_expires_in, now),
  };
}

// ---- POST /v2/invoice ---------------------------------------------------------
// UNVERIFIED: invoice_id, qr_text, urls[] = { name, description, logo, link }.
export function readInvoice(body: unknown): { invoiceId: string; qrText: string; banks: BankLink[] } {
  const b = obj(body);
  const invoiceId = str(b.invoice_id);
  const qrText = str(b.qr_text);
  if (!invoiceId) throw new QpayShapeError('invoice.invoice_id');
  if (!qrText) throw new QpayShapeError('invoice.qr_text');
  const banks = (Array.isArray(b.urls) ? b.urls : []).flatMap((u): BankLink[] => {
    const x = obj(u);
    const name = str(x.name), link = str(x.link);
    // Only app deep links; never let the server-provided list carry javascript: etc.
    if (!name || !link || /^(javascript|data|file):/i.test(link)) return [];
    return [{ name, link, ...(str(x.description) ? { description: str(x.description) } : {}),
      ...(str(x.logo) && /^https:\/\//i.test(str(x.logo)!) ? { logo: str(x.logo) } : {}) }];
  });
  return { invoiceId, qrText, banks };
}

// ---- POST /v2/payment/check ---------------------------------------------------
// UNVERIFIED: rows[] = { payment_id, payment_status ('PAID'), payment_amount,
// payment_currency, p2p_transactions[] = { account_bank_name, transaction_bank_code } }.
// The bank name location is the least certain: we try p2p_transactions first,
// then card_transactions, then payment_wallet.
export interface QpayPaymentRow {
  paymentId: string;
  status: string;
  amount: number;
  currency?: string;
  bank?: string;
}
export const PAID = 'PAID';

/** The bank codes listed in the QPay docs (only these), used when a row carries a code but no name. */
const BANK_CODES: Record<string, string> = {
  '050000': 'Хаан банк',
  '150000': 'Голомт банк',
  '340000': 'Төрийн банк',
  TOKI: 'Токи',
};
function bankOf(row: Json): string | undefined {
  for (const list of [row.p2p_transactions, row.card_transactions]) {
    for (const t of Array.isArray(list) ? list : []) {
      const x = obj(t);
      const name = str(x.account_bank_name) ?? str(x.bank_name);
      if (name) return name;
      const code = str(x.transaction_bank_code) ?? str(x.account_bank_code);
      if (code && BANK_CODES[code]) return BANK_CODES[code];
    }
  }
  return str(row.payment_wallet);
}
export function readPayments(body: unknown): QpayPaymentRow[] {
  const b = obj(body);
  if (!Array.isArray(b.rows)) {
    // An unpaid invoice may come back as { count: 0 } without rows.
    if (num(b.count) === 0) return [];
    throw new QpayShapeError('payment_check.rows');
  }
  return b.rows.flatMap((r): QpayPaymentRow[] => {
    const x = obj(r);
    const paymentId = str(x.payment_id) ?? (typeof x.payment_id === 'number' ? String(x.payment_id) : undefined);
    const status = str(x.payment_status);
    if (!paymentId || !status) return [];
    return [{ paymentId, status, amount: num(x.payment_amount), currency: str(x.payment_currency), bank: bankOf(x) }];
  });
}
