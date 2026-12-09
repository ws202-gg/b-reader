import { MockProvider } from './mock.provider';
import type { PaymentProvider } from './provider';
import { QpayProvider, type QpayConfig } from './qpay.provider';

/** Reads and checks the QPAY_* settings; fails at startup rather than on the first purchase. */
export function qpayConfig(env = process.env): QpayConfig {
  const missing = ['QPAY_BASE_URL', 'QPAY_USERNAME', 'QPAY_PASSWORD', 'QPAY_INVOICE_CODE'].filter((k) => !env[k]);
  if (missing.length) throw new Error(`PAYMENT_PROVIDER=qpay needs ${missing.join(', ')}`);
  const base = new URL(env.QPAY_BASE_URL!);
  if (env.NODE_ENV === 'production' && base.protocol !== 'https:')
    throw new Error('PAYMENT_PROVIDER=qpay: QPAY_BASE_URL must be https in production');
  let callbackUrl: string | undefined;
  if (env.QPAY_CALLBACK_URL) {
    const url = new URL(env.QPAY_CALLBACK_URL);
    if (env.NODE_ENV === 'production' && url.protocol !== 'https:')
      throw new Error('PAYMENT_PROVIDER=qpay: QPAY_CALLBACK_URL must be https in production');
    callbackUrl = url.href;
  }
  return {
    baseUrl: base.href,
    username: env.QPAY_USERNAME!,
    password: env.QPAY_PASSWORD!,
    invoiceCode: env.QPAY_INVOICE_CODE!,
    receiverCode: env.QPAY_INVOICE_RECEIVER_CODE || 'terminal',
    callbackUrl,
    debug: env.QPAY_DEBUG === 'true',
  };
}

/**
 * Picks the gateway from PAYMENT_PROVIDER. Outside production it defaults to the
 * mock; in production it must be set explicitly so books are never handed out
 * for free by accident.
 */
export function selectPaymentProvider(env = process.env): PaymentProvider {
  const name = env.PAYMENT_PROVIDER || (env.NODE_ENV === 'production' ? '' : 'mock');
  if (name === 'mock') {
    if (env.NODE_ENV === 'production')
      throw new Error('PAYMENT_PROVIDER=mock is not allowed in production');
    return new MockProvider();
  }
  if (name === 'qpay') return new QpayProvider(qpayConfig(env));
  throw new Error(`Unknown PAYMENT_PROVIDER "${name}". Use mock or qpay.`);
}
