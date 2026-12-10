import { createTransport, type Transporter } from 'nodemailer';
import { EmailSendError, type EmailMessage, type EmailProvider } from './provider';

export interface SmtpConfig {
  host: string;
  port: number;
  /** Also the From address: Gmail rejects mail sent "from" any other address. */
  user: string;
  pass: string;
}

/** Port 465 is implicit TLS; other ports (587) upgrade with STARTTLS when offered. */
export const smtpSecure = (port: number) => port === 465;

export class SmtpProvider implements EmailProvider {
  readonly name = 'smtp' as const;
  private transport: Transporter;

  constructor(private config: SmtpConfig) {
    this.transport = createTransport({
      host: config.host,
      port: config.port,
      secure: smtpSecure(config.port),
      auth: { user: config.user, pass: config.pass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
      // nodemailer's own logging can print the SMTP conversation; keep it off.
      logger: false,
      debug: false,
    });
  }

  async send(message: EmailMessage): Promise<void> {
    try {
      await this.transport.sendMail({
        from: { name: 'Nom Unsh', address: this.config.user },
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
        attachments: message.attachments,
      });
    } catch (error) {
      // Only the code (EAUTH, ECONNECTION, ETIMEDOUT...) and SMTP status leave this method.
      const e = error as { code?: unknown; responseCode?: unknown };
      const detail = [e.code, e.responseCode].filter((v) => typeof v === 'string' || typeof v === 'number').join(' ');
      throw new EmailSendError(`SMTP send failed (${detail || 'unknown'})`);
    }
  }
}
