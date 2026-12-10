import type { BankLink, PaymentProviderName } from '../../../shared/reader';

export interface InvoiceRequest {
  /** Our purchase id; providers echo it back so payments can be matched. */
  purchaseId: string;
  /** Amount in MNT. */
  amount: number;
  description: string;
}

export interface Invoice {
  /** The provider's invoice id, stored as purchases.providerRef. */
  ref: string;
  /** Text to render as a QR code for bank apps. */
  qrText: string;
  /** Deep links that open a bank app on this invoice, when the provider offers them. */
  banks?: BankLink[];
}

export interface InvoiceRef {
  ref: string;
  createdAt: Date;
  amount: number;
}

export type InvoiceStatus =
  | { status: 'pending' }
  | { status: 'paid'; txn: string; bank?: string };

/**
 * A payment gateway. Purchases only talk to this interface, so adding a real
 * gateway (QPay) means one new class and no change to the purchase flow.
 */
export interface PaymentProvider {
  readonly name: PaymentProviderName;
  createInvoice(request: InvoiceRequest): Promise<Invoice>;
  /**
   * createdAt lets stateless providers (the mock) decide without a lookup.
   * amount is what we charged: a payment for a different amount must not count as paid.
   */
  checkStatus(invoice: InvoiceRef): Promise<InvoiceStatus>;
  /** Stops an unpaid invoice from being paid. Throws if the provider refuses. */
  cancelInvoice(ref: string): Promise<void>;
  /**
   * Returns a payment to the payer. Resolves only when the provider accepted the
   * refund; any doubt (error, timeout) must throw so the caller never assumes success.
   */
  refund(txn: string, note: string): Promise<void>;
}

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');
