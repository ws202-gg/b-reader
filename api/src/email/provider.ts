export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: EmailAttachment[];
}

/** An outgoing mail service. Selected by EMAIL_PROVIDER (see select.ts). */
export interface EmailProvider {
  readonly name: 'smtp' | 'resend';
  /** Resolves once the service accepted the message; throws EmailSendError otherwise. */
  send(message: EmailMessage): Promise<void>;
}

/**
 * A failed send. Its message is safe to log: it carries only an error code or
 * HTTP status, never credentials or the service's raw reply (which can echo them).
 */
export class EmailSendError extends Error {}

/** Resolves to null when email is not configured: the server still starts, sending answers 503. */
export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');
