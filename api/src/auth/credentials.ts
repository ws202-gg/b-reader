import { BadRequestException } from '@nestjs/common';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

export function emailAddress(value: unknown) {
  if (typeof value !== 'string') throw new BadRequestException();
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new BadRequestException();
  return email;
}
export function phoneNumber(value: unknown) {
  if (typeof value !== 'string') throw new BadRequestException();
  const phone = value.trim().replace(/[ ()-]/g, '');
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new BadRequestException();
  return phone;
}
export function validPassword(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 8 && value.length <= 128;
}
function derive(value: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(
      value,
      salt,
      32,
      { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
}
export async function hashSecret(value: string) {
  const salt = randomBytes(16).toString('hex');
  return salt + '.' + (await derive(value, salt)).toString('hex');
}
export async function matches(value: string, stored: string) {
  const [salt, hash] = stored.split('.');
  const key = await derive(value, salt);
  return timingSafeEqual(key, Buffer.from(hash, 'hex'));
}
