import { BadGatewayException } from '@nestjs/common';
import type { Invoice, InvoiceRef, InvoiceRequest, InvoiceStatus, PaymentProvider } from './provider';
import { PAID, QpayShapeError, readInvoice, readPayments, readToken, type QpayToken } from './qpay.schema';

export interface QpayConfig {
  /** https://merchant-sandbox.qpay.mn or https://merchant.qpay.mn */
  baseUrl: string;
  username: string;
  password: string;
  invoiceCode: string;
  /** Docs example uses "83"; we default to "terminal" (QPAY_INVOICE_RECEIVER_CODE). */
  receiverCode: string;
  /** Optional public HTTPS URL; without it the app relies on polling. */
  callbackUrl?: string;
  /** Log every QPay response (secrets redacted). */
  debug: boolean;
}

/** Refresh this long before the access token expires. */
const EARLY_MS = 60_000;
const TIMEOUT_MS = 15_000;
const SECRET = /token|password|secret|authorization/i;

/** Longer strings (the invoice's base64 qr_image is ~10 KB) are shortened in debug logs. */
const LOG_MAX = 300;

/** Deep copy with secret-looking values replaced and huge strings shortened, for debug logs. */
export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SECRET.test(k) ? '***' : redact(v)]));
  if (typeof value === 'string' && value.length > LOG_MAX) return value.slice(0, 60) + `…(${value.length} chars)`;
  return value;
}

/** QPay's error text (e.g. "PAYMENT_NOTFOUND"), shortened, for logs and refundError. */
function errorDetail(json: unknown) {
  const body = json && typeof json === 'object' ? (json as Record<string, unknown>) : {};
  const text = [body.error, body.message].find((v) => typeof v === 'string' && v) ?? (typeof json === 'string' ? json : '');
  return text ? ': ' + String(text).slice(0, 200) : '';
}

/**
 * QPay Merchant API v2. Response field names are read only through qpay.schema.ts.
 * The access token is kept in memory and shared by concurrent requests.
 */
export class QpayProvider implements PaymentProvider {
  readonly name = 'qpay' as const;
  private token?: QpayToken;
  private pendingToken?: Promise<QpayToken>;

  constructor(
    private config: QpayConfig,
    private http: typeof fetch = fetch,
    private now: () => number = Date.now,
    private log: (line: string) => void = (line) => console.log(line),
  ) {}

  private debug(what: string, status: number, body: unknown) {
    if (this.config.debug) this.log(`[qpay] ${what} -> ${status} ${JSON.stringify(redact(body))}`);
  }

  private async send(method: string, path: string, auth: string, body?: object) {
    let response: Response;
    try {
      response = await this.http(this.config.baseUrl.replace(/\/$/, '') + path, {
        method,
        headers: { Authorization: auth, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new BadGatewayException('QPay is unreachable');
    }
    const text = await response.text();
    let json: unknown = text;
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      // Keep the raw text for the debug log.
    }
    this.debug(`${method} ${path}`, response.status, json);
    return { status: response.status, json };
  }

  private async fetchToken(): Promise<QpayToken> {
    const now = this.now();
    // Refresh while the refresh token is still valid; otherwise log in again.
    if (this.token?.refresh && (this.token.refreshExpires ?? 0) - EARLY_MS > now) {
      const r = await this.send('POST', '/v2/auth/refresh', 'Bearer ' + this.token.refresh);
      if (r.status >= 200 && r.status < 300) return readToken(r.json, now);
    }
    const basic = Buffer.from(`${this.config.username}:${this.config.password}`).toString('base64');
    const r = await this.send('POST', '/v2/auth/token', 'Basic ' + basic);
    if (r.status < 200 || r.status >= 300) throw new BadGatewayException('QPay login failed');
    return readToken(r.json, now);
  }

  /** A valid access token, fetched at most once even when many requests need it at the same time. */
  private async accessToken(): Promise<string> {
    if (this.token && this.token.accessExpires - EARLY_MS > this.now()) return this.token.access;
    this.pendingToken ??= this.fetchToken().finally(() => (this.pendingToken = undefined));
    this.token = await this.pendingToken;
    return this.token.access;
  }

  /** Authenticated call; on 401/403 drops the token and retries once (per the QPay docs). */
  private async call(method: string, path: string, body?: object) {
    for (let attempt = 0; ; attempt++) {
      const r = await this.send(method, path, 'Bearer ' + (await this.accessToken()), body);
      if ((r.status === 401 || r.status === 403) && attempt === 0) {
        this.token = undefined;
        continue;
      }
      if (r.status < 200 || r.status >= 300) throw new BadGatewayException(`QPay ${path} failed (${r.status}${errorDetail(r.json)})`);
      return r.json;
    }
  }

  async createInvoice(request: InvoiceRequest): Promise<Invoice> {
    const callback = this.config.callbackUrl
      ? (() => {
          const url = new URL(this.config.callbackUrl);
          url.searchParams.set('purchase', request.purchaseId);
          return url.href;
        })()
      : undefined;
    const json = await this.call('POST', '/v2/invoice', {
      invoice_code: this.config.invoiceCode,
      sender_invoice_no: request.purchaseId,
      invoice_receiver_code: this.config.receiverCode,
      invoice_description: request.description,
      amount: request.amount,
      ...(callback ? { callback_url: callback } : {}),
    });
    try {
      const { invoiceId, qrText, banks } = readInvoice(json);
      return { ref: invoiceId, qrText, banks };
    } catch (error) {
      if (error instanceof QpayShapeError) throw new BadGatewayException(error.message);
      throw error;
    }
  }

  async checkStatus(invoice: InvoiceRef): Promise<InvoiceStatus> {
    const json = await this.call('POST', '/v2/payment/check', {
      object_type: 'INVOICE',
      object_id: invoice.ref,
      offset: { page_number: 1, page_limit: 100 },
    });
    let rows;
    try {
      rows = readPayments(json);
    } catch (error) {
      if (error instanceof QpayShapeError) throw new BadGatewayException(error.message);
      throw error;
    }
    // Paid only when a PAID row covers exactly what we charged, in tugrik.
    const paid = rows.find(
      (r) => r.status === PAID && r.amount === invoice.amount && (!r.currency || r.currency === 'MNT'),
    );
    if (!paid) {
      if (rows.some((r) => r.status === PAID))
        this.log(`[qpay] invoice ${invoice.ref}: PAID row with unexpected amount/currency, not settling`);
      return { status: 'pending' };
    }
    return { status: 'paid', txn: paid.paymentId, ...(paid.bank ? { bank: paid.bank } : {}) };
  }

  /** DELETE /v2/invoice/{invoice_id}. */
  async cancelInvoice(ref: string): Promise<void> {
    await this.call('DELETE', '/v2/invoice/' + encodeURIComponent(ref));
  }

  /**
   * DELETE /v2/payment/refund/{payment_id}. Only a 2xx answer counts as accepted;
   * the response body is not documented, so nothing in it is relied on.
   * Needs refund permission on the merchant account (see QPAY_REFUND_ENABLED).
   */
  async refund(txn: string, note: string): Promise<void> {
    await this.call('DELETE', '/v2/payment/refund/' + encodeURIComponent(txn), { note: note.slice(0, 255) });
  }
}
