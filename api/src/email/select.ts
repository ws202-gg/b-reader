import type { EmailProvider } from './provider';
import { ResendProvider } from './resend.provider';
import { SmtpProvider } from './smtp.provider';

/**
 * Picks the mail service from EMAIL_PROVIDER (smtp | resend). Email is optional:
 * when it is unset or incomplete the server still starts, logs why (names of the
 * missing settings only, never values) and emailing a receipt answers 503.
 */
export function selectEmailProvider(env = process.env, warn = (line: string) => console.warn(line)): EmailProvider | null {
  const name = (env.EMAIL_PROVIDER || '').trim();
  if (!name) return null;
  const need = (keys: string[]) => {
    const missing = keys.filter((k) => !env[k]?.trim());
    if (missing.length) warn(`[email] EMAIL_PROVIDER=${name} needs ${missing.join(', ')}; emailed receipts are off`);
    return !missing.length;
  };
  if (name === 'smtp') {
    if (!need(['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS'])) return null;
    const port = Number(env.SMTP_PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      warn('[email] SMTP_PORT is not a port number; emailed receipts are off');
      return null;
    }
    return new SmtpProvider({ host: env.SMTP_HOST!.trim(), port, user: env.SMTP_USER!.trim(), pass: env.SMTP_PASS! });
  }
  if (name === 'resend') {
    if (!need(['RESEND_API_KEY', 'AUTH_FROM_EMAIL'])) return null;
    return new ResendProvider({ apiKey: env.RESEND_API_KEY!, from: env.AUTH_FROM_EMAIL! });
  }
  warn(`[email] Unknown EMAIL_PROVIDER "${name}" (use smtp or resend); emailed receipts are off`);
  return null;
}
