import { MockProvider } from './mock.provider';
import type { PaymentProvider } from './provider';
import { QpayProvider } from './qpay.provider';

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
  if (name === 'qpay') return new QpayProvider();
  throw new Error(`Unknown PAYMENT_PROVIDER "${name}". Use mock or qpay.`);
}
