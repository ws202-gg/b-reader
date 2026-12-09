import { createHash, randomUUID } from 'node:crypto';
import type { Invoice, InvoiceRequest, InvoiceStatus, PaymentProvider } from './provider';

/** Development stand-in: every invoice counts as paid 10 seconds after it was created. */
export class MockProvider implements PaymentProvider {
  readonly name = 'mock' as const;
  constructor(private delayMs = 10_000) {}

  async createInvoice(request: InvoiceRequest): Promise<Invoice> {
    const ref = 'MOCK-' + randomUUID();
    return { ref, qrText: `MOCKQPAY|${ref}|${request.amount}|MNT` };
  }

  async checkStatus(invoice: { ref: string; createdAt: Date }): Promise<InvoiceStatus> {
    if (Date.now() - invoice.createdAt.getTime() < this.delayMs) return { status: 'pending' };
    // Stable fake transaction number derived from the invoice, shaped like QPay's.
    const digits = parseInt(createHash('sha256').update(invoice.ref).digest('hex').slice(0, 8), 16) % 1e8;
    return { status: 'paid', txn: 'QP-' + String(digits).padStart(8, '0'), bank: 'Хаан банк' };
  }
}
