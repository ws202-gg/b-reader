import { EmailSendError, type EmailMessage, type EmailProvider } from './provider';

export interface ResendConfig {
  apiKey: string;
  from: string;
}

/** https://resend.com/docs/api-reference/emails/send-email */
export class ResendProvider implements EmailProvider {
  readonly name = 'resend' as const;
  constructor(
    private config: ResendConfig,
    private http: typeof fetch = fetch,
  ) {}

  async send(message: EmailMessage): Promise<void> {
    let status = 0;
    try {
      const response = await this.http('https://api.resend.com/emails', {
        method: 'POST',
        signal: AbortSignal.timeout(15_000),
        headers: { Authorization: 'Bearer ' + this.config.apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: this.config.from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: message.html,
          attachments: message.attachments?.map((a) => ({
            filename: a.filename,
            content: a.content.toString('base64'),
            content_type: a.contentType,
          })),
        }),
      });
      status = response.status;
      await response.body?.cancel();
    } catch {
      throw new EmailSendError('Resend send failed (unreachable)');
    }
    if (status < 200 || status >= 300) throw new EmailSendError(`Resend send failed (${status})`);
  }
}
