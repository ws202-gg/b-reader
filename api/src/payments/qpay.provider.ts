import { ServiceUnavailableException } from '@nestjs/common';
import type { Invoice, InvoiceRequest, InvoiceStatus, PaymentProvider } from './provider';

/**
 * Placeholder for the real QPay merchant API (selected with PAYMENT_PROVIDER=qpay).
 *
 * To implement:
 * - createInvoice: get a token (POST /v2/auth/token), then POST /v2/invoice with
 *   sender_invoice_no = request.purchaseId and amount; return
 *   { ref: invoice_id, qrText: qr_text }.
 * - checkStatus: POST /v2/payment/check for the invoice; when a PAID row exists
 *   return { status: 'paid', txn: payment_id, bank }.
 * Credentials should come from env (for example QPAY_USERNAME, QPAY_PASSWORD,
 * QPAY_INVOICE_CODE) and never be committed.
 */
export class QpayProvider implements PaymentProvider {
  readonly name = 'qpay' as const;

  async createInvoice(_request: InvoiceRequest): Promise<Invoice> {
    throw new ServiceUnavailableException('QPay provider is not implemented yet');
  }

  async checkStatus(_invoice: { ref: string; createdAt: Date }): Promise<InvoiceStatus> {
    throw new ServiceUnavailableException('QPay provider is not implemented yet');
  }
}
