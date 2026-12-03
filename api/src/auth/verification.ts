import { ServiceUnavailableException } from '@nestjs/common';

export type Realm = 'preview' | 'live';
export function realm(): Realm {
  const delivery =
    process.env.AUTH_DELIVERY ||
    (process.argv.includes('--local-development') ? 'terminal' : 'provider');
  if (delivery === 'terminal' && process.env.NODE_ENV !== 'production')
    return 'preview';
  return 'live';
}
async function deliverCodes(
  kind: 'registration' | 'reset',
  id: string,
  email: string,
  phone: string,
  emailCode: string,
  smsCode: string,
) {
  if (realm() === 'preview') {
    console.info(
      `[Nom Unsh local ${kind}] ` +
        id +
        ' | email ' +
        emailCode +
        ' | SMS ' +
        smsCode,
    );
    return;
  }
  const {
    RESEND_API_KEY,
    AUTH_FROM_EMAIL,
    TWILIO_ACCOUNT_SID,
    TWILIO_AUTH_TOKEN,
    TWILIO_FROM,
  } = process.env;
  if (
    !RESEND_API_KEY ||
    !AUTH_FROM_EMAIL ||
    !TWILIO_ACCOUNT_SID ||
    !TWILIO_AUTH_TOKEN ||
    !TWILIO_FROM
  )
    throw new ServiceUnavailableException();
  const title = kind === 'reset'
    ? 'Nom Unsh · Нууц үг сэргээх код'
    : 'Nom Unsh · Баталгаажуулах код';
  const message = (code: string) =>
    `${title} / Verification code: ` + code + ' (10 min).';
  try {
    const results = await Promise.all([
      fetch('https://api.resend.com/emails', {
        method: 'POST',
        signal: AbortSignal.timeout(10000),
        headers: {
          Authorization: 'Bearer ' + RESEND_API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: AUTH_FROM_EMAIL,
          to: [email],
          subject: title,
          text: message(emailCode),
        }),
      }),
      fetch(
        'https://api.twilio.com/2010-04-01/Accounts/' +
          encodeURIComponent(TWILIO_ACCOUNT_SID) +
          '/Messages.json',
        {
          method: 'POST',
          signal: AbortSignal.timeout(10000),
          headers: {
            Authorization:
              'Basic ' +
              Buffer.from(
                TWILIO_ACCOUNT_SID + ':' + TWILIO_AUTH_TOKEN,
              ).toString('base64'),
          },
          body: new URLSearchParams({
            From: TWILIO_FROM,
            To: phone,
            Body: message(smsCode),
          }),
        },
      ),
    ]);
    if (results.some((result) => !result.ok))
      throw new Error('Delivery failed');
  } catch {
    throw new ServiceUnavailableException();
  }
}

export function sendCodes(
  id: string,
  email: string,
  phone: string,
  emailCode: string,
  smsCode: string,
) {
  return deliverCodes('registration', id, email, phone, emailCode, smsCode);
}

export function sendResetCodes(
  id: string,
  email: string,
  phone: string,
  emailCode: string,
  smsCode: string,
) {
  return deliverCodes('reset', id, email, phone, emailCode, smsCode);
}
