import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Injectable,
  Post,
  Put,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Database } from '../database/database';
import { realm } from './verification';
import type { Preferences } from '../../../shared/reader';

export const digest = (s: string) => createHash('sha256').update(s).digest('hex');
@Injectable()
export class Sessions {
  constructor(private db: Database) {}
  async open() {
    const token = randomBytes(32).toString('hex');
    await this.db.users.insertOne({
      _id: randomUUID(),
      tokenHash: digest(token),
    });
    return { token };
  }
  async user(header?: string) {
    const token = /^Bearer ([a-f0-9]{64})$/.exec(header || '')?.[1];
    const user =
      token &&
      (await this.db.users.findOne(
        {
          $or: [
            { tokenHash: digest(token), account: { $exists: false } },
            {
              'account.realm': realm(),
              sessions: {
                $elemMatch: {
                  hash: digest(token),
                  expires: { $gt: new Date() },
                },
              },
            },
          ],
        },
        {
          projection: { 'account.passwordHash': 0, sessions: 0, tokenHash: 0 },
        },
      ));
    if (!user) throw new UnauthorizedException();
    return user;
  }
}
@Controller()
export class SessionsController {
  constructor(
    private sessions: Sessions,
    private db: Database,
  ) {}
  @Post('sessions') open() {
    return this.sessions.open();
  }
  @Get('me/preferences') async get(@Headers('authorization') header: string) {
    const user = await this.sessions.user(header);
    if (!user.preferences) return { preferences: null };
    // Convert saved appearance preferences without changing reading or account data.
    const { theme, custom, name, demoCards, ...reading } = user.preferences as Preferences & {
      demoCards?: unknown;
      custom?: string;
      name?: string;
    };
    const preferences: Preferences = { ...reading, theme: 'editorial' };
    if (theme !== 'editorial' || custom !== undefined || name !== undefined) {
      await this.db.users.updateOne(
        { _id: user._id },
        {
          $set: { 'preferences.theme': 'editorial' },
          $unset: { 'preferences.custom': '', 'preferences.name': '' },
        },
      );
    }
    return { preferences };
  }
  @Put('me/preferences') async put(@Headers('authorization') header: string, @Body() p: Preferences) {
    const user = await this.sessions.user(header);
    if (
      !p ||
      !['editorial', 'classic', 'forest', 'custom'].includes(p.theme) ||
      (p.accentColor !== undefined && (typeof p.accentColor !== 'string' || !/^#[a-f0-9]{6}$/i.test(p.accentColor))) ||
      !['light', 'dark', 'system'].includes(p.mode) ||
      !['mn', 'en'].includes(p.lang) ||
      !Number.isInteger(p.size) ||
      p.size < 16 ||
      p.size > 32 ||
      ![1.4, 1.6, 1.8, 2].includes(p.spacing) ||
      (p.pageTone !== undefined &&
        !['auto', 'white', 'sepia', 'black', 'slate', 'teal', 'plum', 'custom'].includes(p.pageTone)) ||
      (p.pageColor !== undefined &&
        (typeof p.pageColor !== 'string' || !/^#[a-f0-9]{6}$/i.test(p.pageColor))) ||
      (p.font !== undefined && !['sans', 'serif', 'mono'].includes(p.font)) ||
      (p.align !== undefined && !['left', 'center', 'right', 'justify'].includes(p.align)) ||
      (p.brightness !== undefined &&
        (!Number.isInteger(p.brightness) || p.brightness < 25 || p.brightness > 100)) ||
      (p.searchHistory !== undefined &&
        (!Array.isArray(p.searchHistory) ||
          p.searchHistory.length > 10 ||
          !p.searchHistory.every((q) => typeof q === 'string' && q.length <= 150))) ||
      (p.textTone !== undefined && !['auto', 'gray', 'red'].includes(p.textTone))
    )
      throw new BadRequestException('Invalid preferences');
    const { mode, lang, size, spacing, pageTone = 'auto', textTone = 'auto' } = p;
    await this.db.users.updateOne(
      { _id: user._id },
      {
        $set: {
          preferences: {
            theme: 'editorial',
            ...(p.accentColor ? { accentColor: p.accentColor } : {}),
            mode,
            lang,
            size,
            spacing,
            pageTone,
            pageColor: p.pageColor ?? '#ffffff',
            textTone,
            font: p.font ?? 'serif',
            align: p.align ?? 'left',
            brightness: p.brightness ?? 100,
            searchHistory: p.searchHistory ?? [],
          },
        },
      },
    );
    return { ok: true };
  }
}
