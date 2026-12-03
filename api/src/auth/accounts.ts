import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Headers,
  HttpException,
  Ip,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { Database } from '../database/database';
import { Sessions, digest } from './sessions';
import {
  emailAddress,
  phoneNumber,
  hashSecret,
  matches,
  validPassword,
} from './credentials';
import { realm, sendCodes, sendResetCodes } from './verification';
import type {
  ReaderAccount,
  RegistrationChallenge,
} from '../../../shared/reader';

const sessionDays = 30;
function issueSession() {
  const token = randomBytes(32).toString('hex');
  return {
    token,
    session: {
      hash: digest(token),
      expires: new Date(Date.now() + sessionDays * 86400000),
    },
  };
}
@Controller('auth')
export class AccountsController {
  constructor(
    private db: Database,
    private sessions: Sessions,
  ) {}
  private async limit(key: string, max: number, minutes: number) {
    const period = minutes * 60000;
    const slot = Math.floor(Date.now() / period);
    const entry = await this.db.authLimits.findOneAndUpdate(
      { _id: digest(key + ':' + slot) },
      {
        $inc: { count: 1 },
        $setOnInsert: { expires: new Date((slot + 1) * period) },
      },
      { upsert: true, returnDocument: 'after' },
    );
    if (!entry || entry.count > max)
      throw new HttpException('Try again later', 429);
  }
  @Get('me') async me(
    @Headers('authorization') bearer: string,
  ): Promise<{ account: ReaderAccount | null }> {
    const { account } = await this.sessions.user(bearer);
    return {
      account: account
        ? {
            email: account.email,
            phone: account.phone,
            preview: account.realm === 'preview',
          }
        : null,
    };
  }
  @Post('register') async begin(
    @Headers('authorization') bearer: string,
    @Body() body: Record<string, unknown>,
    @Ip() ip: string,
  ): Promise<RegistrationChallenge> {
    await this.limit('register-ip:' + ip, 20, 15);
    const user = await this.sessions.user(bearer);
    if (user.account) throw new ConflictException();
    const email = emailAddress(body?.email),
      phone = phoneNumber(body?.phone);
    if (!validPassword(body?.password)) throw new BadRequestException();
    await Promise.all([
      this.limit('email:' + email, 4, 15),
      this.limit('phone:' + phone, 4, 15),
    ]);
    const mode = realm();
    const passwordHash = await hashSecret(body.password);
    if (
      await this.db.users.findOne(
        {
          'account.realm': mode,
          $or: [{ 'account.email': email }, { 'account.phone': phone }],
        },
        { projection: { _id: 1 } },
      )
    ) return { id: randomUUID(), preview: mode === 'preview' };
    const challenge = randomUUID(),
      code = () => randomInt(100000, 1000000).toString();
    const emailCode = code(),
      smsCode = code();
    const codeHash = await hashSecret(emailCode + ':' + smsCode);
    await this.db.registrations.replaceOne(
      { _id: user._id },
      {
        challenge,
        email,
        phone,
        realm: mode,
        passwordHash,
        codeHash,
        expires: new Date(Date.now() + 600000),
        attempts: 0,
        ready: false,
      },
      { upsert: true },
    );
    try {
      await sendCodes(challenge, email, phone, emailCode, smsCode);
      const sent = await this.db.registrations.updateOne(
        { _id: user._id, challenge },
        { $set: { ready: true } },
      );
      if (!sent.matchedCount) throw new ConflictException();
    } catch (error) {
      await this.db.registrations.deleteOne({ _id: user._id, challenge });
      throw error;
    }
    return { id: challenge, preview: mode === 'preview' };
  }
  @Post('confirm') async confirm(
    @Headers('authorization') bearer: string,
    @Body() body: Record<string, unknown>,
  ) {
    const user = await this.sessions.user(bearer);
    const { id, emailCode, smsCode } = body ?? {};
    if (
      typeof id !== 'string' ||
      typeof emailCode !== 'string' ||
      typeof smsCode !== 'string' ||
      !/^\d{6}$/.test(emailCode) ||
      !/^\d{6}$/.test(smsCode)
    )
      throw new BadRequestException();
    const key = {
      _id: user._id,
      challenge: id,
      realm: realm(),
      expires: { $gt: new Date() },
      ready: true,
    };
    const pending = await this.db.registrations.findOneAndUpdate(
      { ...key, attempts: { $lt: 5 } },
      { $inc: { attempts: 1 } },
      { returnDocument: 'after' },
    );
    if (
      !pending ||
      !(await matches(emailCode + ':' + smsCode, pending.codeHash))
    )
      throw new BadRequestException();
    const claimed = await this.db.registrations.deleteOne({
      ...key,
      expires: { $gt: new Date() },
    });
    if (!claimed.deletedCount) throw new BadRequestException();
    const { email, phone, passwordHash, realm: mode } = pending;
    const { token, session } = issueSession();
    try {
      const upgraded = await this.db.users.updateOne(
        { _id: user._id, account: { $exists: false } },
        {
          $set: {
            account: {
              email,
              phone,
              passwordHash,
              realm: mode,
              createdAt: new Date(),
            },
            sessions: [session],
            tokenHash: digest(randomBytes(32).toString('hex')),
          },
        },
      );
      if (!upgraded.matchedCount) throw new ConflictException();
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        throw new ConflictException();
      throw e;
    }
    return { token };
  }
  @Post('login') async login(
    @Body() body: Record<string, unknown>,
    @Ip() ip: string,
  ) {
    await this.limit('login-ip:' + ip, 60, 15);
    const { identity, password } = body ?? {};
    if (typeof identity !== 'string' || !validPassword(password))
      throw new UnauthorizedException();
    const phone = identity.trim().startsWith('+');
    let value: string;
    try { value = phone ? phoneNumber(identity) : emailAddress(identity); }
    catch { throw new UnauthorizedException(); }
    await this.limit('login-id:' + value, 15, 15);
    const user = await this.db.users.findOne({
      'account.realm': realm(),
      [phone ? 'account.phone' : 'account.email']: value,
    });
    const valid = await matches(
      password,
      user?.account?.passwordHash ?? '0'.repeat(32) + '.' + '0'.repeat(64),
    );
    if (!user?.account || !valid) throw new UnauthorizedException();
    const { token, session } = issueSession();
    await this.db.users.updateOne(
      { _id: user._id },
      { $push: { sessions: { $each: [session], $slice: -12 } } },
    );
    return { token };
  }
  @Post('logout') async logout(@Headers('authorization') bearer: string) {
    const token = /^Bearer ([a-f0-9]{64})$/.exec(bearer || '')?.[1];
    if (!token) throw new UnauthorizedException();
    await this.db.users.updateOne(
      { 'sessions.hash': digest(token) },
      { $pull: { sessions: { hash: digest(token) } } },
    );
    return { ok: true };
  }
  @Post('password/change') async changePassword(
    @Headers('authorization') bearer: string,
    @Body() body: Record<string, unknown>,
  ) {
    const token = /^Bearer ([a-f0-9]{64})$/.exec(bearer || '')?.[1];
    const currentUser = await this.sessions.user(bearer);
    if (!currentUser.account || !token) throw new ForbiddenException();
    const { currentPassword, newPassword } = body ?? {};
    if (!validPassword(currentPassword) || !validPassword(newPassword))
      throw new BadRequestException();
    const record = await this.db.users.findOne({ _id: currentUser._id });
    if (!record?.account || !(await matches(currentPassword, record.account.passwordHash)))
      throw new UnauthorizedException();
    const passwordHash = await hashSecret(newPassword);
    const currentHash = digest(token);
    await this.db.users.updateOne(
      { _id: currentUser._id },
      {
        $set: {
          'account.passwordHash': passwordHash,
          sessions: (record.sessions ?? []).filter((s) => s.hash === currentHash),
        },
      },
    );
    return { ok: true };
  }
  @Post('password/forgot') async forgotPassword(
    @Body() body: Record<string, unknown>,
    @Ip() ip: string,
  ): Promise<RegistrationChallenge> {
    await this.limit('forgot-ip:' + ip, 20, 15);
    const identity = body?.identity;
    if (typeof identity !== 'string') throw new BadRequestException();
    const phone = identity.trim().startsWith('+');
    const value = phone ? phoneNumber(identity) : emailAddress(identity);
    await this.limit('forgot-id:' + value, 4, 15);
    const mode = realm();
    const challenge = randomUUID();
    const user = await this.db.users.findOne({
      'account.realm': mode,
      [phone ? 'account.phone' : 'account.email']: value,
    });
    if (!user?.account) return { id: challenge, preview: mode === 'preview' };
    const code = () => randomInt(100000, 1000000).toString();
    const emailCode = code(),
      smsCode = code();
    const codeHash = await hashSecret(emailCode + ':' + smsCode);
    await this.db.passwordResets.replaceOne(
      { _id: user._id },
      {
        userId: user._id,
        challenge,
        realm: mode,
        codeHash,
        expires: new Date(Date.now() + 600000),
        attempts: 0,
        ready: false,
      },
      { upsert: true },
    );
    try {
      await sendResetCodes(challenge, user.account.email, user.account.phone, emailCode, smsCode);
      await this.db.passwordResets.updateOne(
        { _id: user._id, challenge },
        { $set: { ready: true } },
      );
    } catch (error) {
      await this.db.passwordResets.deleteOne({ _id: user._id, challenge });
      throw error;
    }
    return { id: challenge, preview: mode === 'preview' };
  }
  @Post('password/reset') async resetPassword(@Body() body: Record<string, unknown>) {
    const { id, emailCode, smsCode, newPassword } = body ?? {};
    if (
      typeof id !== 'string' ||
      typeof emailCode !== 'string' ||
      typeof smsCode !== 'string' ||
      !/^\d{6}$/.test(emailCode) ||
      !/^\d{6}$/.test(smsCode) ||
      !validPassword(newPassword)
    )
      throw new BadRequestException();
    const key = {
      challenge: id,
      realm: realm(),
      expires: { $gt: new Date() },
      ready: true,
    };
    const pending = await this.db.passwordResets.findOneAndUpdate(
      { ...key, attempts: { $lt: 5 } },
      { $inc: { attempts: 1 } },
      { returnDocument: 'after' },
    );
    if (!pending || !(await matches(emailCode + ':' + smsCode, pending.codeHash)))
      throw new BadRequestException();
    const claimed = await this.db.passwordResets.deleteOne({ _id: pending._id, challenge: id });
    if (!claimed.deletedCount) throw new BadRequestException();
    const passwordHash = await hashSecret(newPassword);
    await this.db.users.updateOne(
      { _id: pending.userId, 'account.realm': pending.realm },
      { $set: { 'account.passwordHash': passwordHash, sessions: [] } },
    );
    return { ok: true };
  }
  @Delete('account') async deleteAccount(
    @Headers('authorization') bearer: string,
    @Body() body: Record<string, unknown>,
  ) {
    const currentUser = await this.sessions.user(bearer);
    if (!currentUser.account) throw new ForbiddenException();
    const { password } = body ?? {};
    if (!validPassword(password)) throw new BadRequestException();
    const record = await this.db.users.findOne({ _id: currentUser._id });
    if (!record?.account || !(await matches(password, record.account.passwordHash)))
      throw new UnauthorizedException();
    const owned = await this.db.books.find({ owner: currentUser._id }).toArray();
    for (const book of owned) {
      if (book.fileId) await this.db.files.delete(book.fileId).catch(() => {});
    }
    const ownedIds = owned.map((b) => b._id);
    await Promise.all([
      ownedIds.length ? this.db.chapters.deleteMany({ _id: { $in: ownedIds } }) : Promise.resolve(),
      ownedIds.length ? this.db.entries.deleteMany({ book: { $in: ownedIds } }) : Promise.resolve(),
      ownedIds.length ? this.db.reviews.deleteMany({ book: { $in: ownedIds } }) : Promise.resolve(),
      ownedIds.length ? this.db.tickets.deleteMany({ book: { $in: ownedIds } }) : Promise.resolve(),
      this.db.books.deleteMany({ owner: currentUser._id }),
      this.db.entries.deleteMany({ user: currentUser._id }),
      this.db.reviews.deleteMany({ user: currentUser._id }),
      this.db.tickets.deleteMany({ user: currentUser._id }),
      this.db.registrations.deleteMany({ _id: currentUser._id }),
      this.db.passwordResets.deleteMany({ _id: currentUser._id }),
      this.db.users.deleteOne({ _id: currentUser._id }),
    ]);
    return { ok: true };
  }
}
