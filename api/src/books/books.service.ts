import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { basename, resolve } from 'node:path';
import type { Filter } from 'mongodb';
import { Database, BookRow } from '../database/database';
import { digest } from '../auth/sessions';
import { detectLanguages, extractBookContent } from './extract';
import { priceOf } from '../payments/price';
import type {
  Book,
  BookReview,
  BookSearchParams,
  BookmarkItem,
  ChapterItem,
  Detail,
  Genre,
  Lang,
  Pair,
} from '../../../shared/reader';

export const publicBook = { published: true, approvalStatus: 'approved' as const, hiddenByAdmin: { $ne: true } };
export const approvalState = (b: BookRow) => b.approvalStatus ?? (b.published ? 'pending' : 'draft');
export const pair = (s: string): Pair => ({ mn: s, en: s });
const GENRES: Genre[] = ['novel', 'stories', 'letters', 'poetry', 'essays'];
const SORTS = ['popular', 'newest', 'highest', 'lowest', 'sortAuthor'] as const;

function stringField(value: unknown, max: number) {
  if (typeof value !== 'string' || value.length > max) throw new BadRequestException('Invalid text');
  return value;
}

function parseGenre(value: unknown): Genre | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || !GENRES.includes(value as Genre))
    throw new BadRequestException('Invalid genre');
  return value as Genre;
}

function inferLanguages(b: BookRow): Lang[] {
  if (b.languages?.length) return b.languages;
  if (b.owner === 'catalog' || b.demoReceipt) return ['mn', 'en'];
  if (b.source === 'manuscript') {
    const sample = (b.draft?.items?.map((c) => c.text.mn).join('\n') || b.draft?.text.mn || b.title.mn);
    return detectLanguages(sample);
  }
  return [];
}

function normalizeChaptersInput(raw: unknown): ChapterItem[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 50)
    throw new BadRequestException('Invalid chapters');
  let totalChars = 0;
  return raw.map((entry, idx) => {
    if (!entry || typeof entry !== 'object') throw new BadRequestException('Invalid chapter');
    const rec = entry as Record<string, unknown>;
    const title = stringField(rec.title ?? '', 200);
    const text = stringField(rec.text ?? '', 100000);
    totalChars += text.length;
    if (totalChars > 300000) throw new BadRequestException('Book text exceeds size limit');
    const id = typeof rec.id === 'string' && rec.id.length <= 64 ? rec.id : randomUUID();
    return { id, title: pair(title), text: pair(text), order: idx };
  });
}

@Injectable()
export class BooksService {
  constructor(private db: Database) {}
  async visible(id: string, user: string) {
    const book = await this.db.books.findOne({
      _id: id,
      $or: [{ owner: user }, publicBook],
    });
    if (!book) throw new NotFoundException();
    return book;
  }
  /** Ids among `books` that the user has paid for. */
  private async bought(user: string, books: string[]) {
    if (!books.length) return new Set<string>();
    const rows = await this.db.purchases
      .find({ user, book: { $in: books }, status: 'paid' }, { projection: { book: 1 } })
      .toArray();
    return new Set(rows.map((r) => r.book));
  }
  /** A priced book that this user neither owns nor bought: only the first chapter may be read. */
  async locked(book: BookRow, user: string) {
    if (priceOf(book) === undefined || book.owner === user) return false;
    return !(await this.bought(user, [book._id])).has(book._id);
  }
  private async summaries(rows: BookRow[], user: string): Promise<Book[]> {
    if (!rows.length) return [];
    const ids = rows.flatMap((b) => (b.demoReceipt ? [b._id, b.demoReceipt.id] : [b._id]));
    const entries = await this.db.entries.find({ user, book: { $in: ids } }).toArray();
    const ratings = await this.db.reviews
      .aggregate<{ _id: string; average: number; count: number }>([
        { $match: { book: { $in: rows.map((b) => b.demoReceipt?.id ?? b._id) } } },
        { $group: { _id: '$book', average: { $avg: '$stars' }, count: { $sum: 1 } } },
      ])
      .toArray();
    const readership = await this.db.entries
      .aggregate<{ _id: string; count: number }>([
        { $match: { book: { $in: rows.map((b) => b._id) }, openedAt: { $gt: 0 } } },
        { $group: { _id: '$book', count: { $sum: 1 } } },
      ])
      .toArray();
    const bought = await this.bought(user, rows.map((b) => b._id));
    const reads = new Map(readership.map((r) => [r._id, r.count]));
    const byBook = new Map(ratings.map((r) => [r._id, r]));
    const byId = new Map(entries.map((e) => [e.book, e]));
    return rows.map((b) => {
      const e = byId.get(b._id);
      const languages = inferLanguages(b);
      const rating = byBook.get(b.demoReceipt?.id ?? b._id);
      const bookmarks: BookmarkItem[] = e?.bookmarks?.length
        ? e.bookmarks
        : e?.bookmark != null
          ? [{ id: 'primary', position: e.bookmark, createdAt: e.openedAt || 0 }]
          : [];
      return {
        id: b._id,
        languages,
        readers: reads.get(b._id) ?? 0,
        pages: b.pages,
        publishedAt: b.publishedAt,
        rating: rating?.average ?? 0,
        reviewCount: rating?.count ?? 0,
        title: b.title,
        author: b.author,
        art: b.art,
        genre: b.genre,
        favorite: e?.favorite ?? (b.demoReceipt && byId.get(b.demoReceipt.id)?.favorite) ?? false,
        bookmark: e?.bookmark ?? null,
        bookmarks,
        source: b.source,
        published: b.published && approvalState(b) === 'approved',
        approvalStatus: approvalState(b),
        ...(b.owner === user ? { rejectionReason: b.rejectionReason } : {}),
        hiddenByAdmin: b.hiddenByAdmin === true,
        mine: b.owner === user && !b.demoReceipt,
        ...(b.demoReceipt || bought.has(b._id) ? { purchased: true } : {}),
        ...(priceOf(b) !== undefined ? { price: priceOf(b) } : {}),
        saved: !!e || b.owner === user,
        progress: e?.progress ?? 0,
        openedAt: e?.openedAt ?? 0,
      };
    });
  }
  async library(user: string, offset?: number, limit?: number) {
    if (offset !== undefined && (!Number.isSafeInteger(offset) || offset < 0 || offset > 1000000))
      throw new BadRequestException();
    if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1 || limit > 200))
      throw new BadRequestException();
    const ids = await this.db.entries.distinct('book', { user });
    let cursor = this.db.books
      .find(
        {
          $or: [
            { owner: user },
            { ...publicBook, _id: { $in: ids } },
          ],
        },
        { projection: { draft: 0 } },
      )
      .sort({ publishedAt: -1, _id: 1 });
    if (offset !== undefined) cursor = cursor.skip(offset);
    if (limit !== undefined) cursor = cursor.limit(limit);
    const rows = await cursor.toArray();
    return this.summaries(rows, user);
  }
  async latest(user: string) {
    const rows = await this.db.books
      .find(publicBook, { projection: { draft: 0 } })
      .sort({ publishedAt: -1, _id: 1 })
      .limit(12)
      .toArray();
    return this.summaries(rows, user);
  }
  async search(user: string, qOrParams: string | BookSearchParams, legacyOffset = 0) {
    const params: BookSearchParams = typeof qOrParams === 'string'
      ? { q: qOrParams, offset: legacyOffset }
      : qOrParams;
    const offset = params.offset ?? 0;
    const limit = params.limit ?? 40;
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) throw new BadRequestException();
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 40) throw new BadRequestException();
    const query = stringField(params.q ?? '', 150).trim();
    const filter: Filter<BookRow> = { ...publicBook };
    if (query) {
      const pattern = {
        $regex: query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        $options: 'i',
      };
      const keys = ['title.mn', 'title.en', 'author.mn', 'author.en'];
      filter.$or = keys.map((k) => ({ [k]: pattern }));
    }
    if (params.genre && params.genre !== 'all') {
      if (!GENRES.includes(params.genre)) throw new BadRequestException();
      filter.genre = params.genre;
    }
    if (params.source && params.source !== 'all') {
      if (params.source === 'favorites') {
        const favIds = await this.db.entries.distinct('book', { user, favorite: true });
        filter._id = { $in: favIds };
      } else if (['manuscript', 'pdf', 'epub'].includes(params.source)) {
        filter.source = params.source;
      } else {
        throw new BadRequestException();
      }
    }
    if (params.language && params.language !== 'all') {
      if (!['mn', 'en'].includes(params.language)) throw new BadRequestException();
      const script = params.language === 'mn' ? /[А-Яа-яӨөҮү]/ : /[A-Za-z]/;
      filter.$and = [
        ...(filter.$and ?? []),
        {
          $or: [
            { languages: params.language },
            { owner: 'catalog' },
            { demoReceipt: { $exists: true } },
            { 'title.mn': script },
          ],
        },
      ];
    }
    const minRating = params.minRating ?? 0;
    if (!Number.isFinite(minRating) || minRating < 0 || minRating > 5) throw new BadRequestException();
    const sort = params.sort;
    if (sort !== undefined && !SORTS.includes(sort)) throw new BadRequestException();

    const needsMetrics = minRating > 0 || sort === 'popular' || sort === 'highest' || sort === 'lowest';
    if (!needsMetrics) {
      const order: Record<string, 1 | -1> = sort === 'sortAuthor'
        ? { 'author.mn': 1, _id: 1 }
        : { publishedAt: -1, _id: 1 };
      const rows = await this.db.books.find(filter).sort(order).skip(offset).limit(limit).toArray();
      return this.summaries(rows, user);
    }

    const sortStage: Record<string, 1 | -1> = sort === 'highest'
      ? { avgRating: -1, reviewCount: -1, _id: 1 }
      : sort === 'lowest'
        ? { avgRating: 1, reviewCount: 1, _id: 1 }
        : sort === 'newest'
          ? { publishedAt: -1, _id: 1 }
          : sort === 'sortAuthor'
            ? { 'author.mn': 1, _id: 1 }
            : { readersCount: -1, publishedAt: -1, _id: 1 };

    const rows = await this.db.books.aggregate<BookRow>([
      { $match: filter },
      {
        $lookup: {
          from: 'bookReviews',
          let: { bookId: { $ifNull: ['$demoReceipt.id', '$_id'] } },
          pipeline: [
            { $match: { $expr: { $eq: ['$book', '$$bookId'] } } },
            { $group: { _id: null, avg: { $avg: '$stars' }, count: { $sum: 1 } } },
          ],
          as: 'reviewStats',
        },
      },
      {
        $lookup: {
          from: 'libraryEntries',
          let: { bookId: '$_id' },
          pipeline: [
            { $match: { $expr: { $and: [{ $eq: ['$book', '$$bookId'] }, { $gt: ['$openedAt', 0] }] } } },
            { $count: 'count' },
          ],
          as: 'readStats',
        },
      },
      {
        $addFields: {
          avgRating: { $ifNull: [{ $arrayElemAt: ['$reviewStats.avg', 0] }, 0] },
          reviewCount: { $ifNull: [{ $arrayElemAt: ['$reviewStats.count', 0] }, 0] },
          readersCount: { $ifNull: [{ $arrayElemAt: ['$readStats.count', 0] }, 0] },
        },
      },
      ...(minRating > 0 ? [{ $match: { avgRating: { $gte: minRating } } }] : []),
      { $sort: sortStage },
      { $skip: offset },
      { $limit: limit },
      { $project: { reviewStats: 0, readStats: 0, avgRating: 0, reviewCount: 0, readersCount: 0 } },
    ]).toArray();
    return this.summaries(rows, user);
  }
  private async readStoredFile(book: BookRow): Promise<Buffer | null> {
    try {
      const id = await this.fileId(book);
      const chunks: Buffer[] = [];
      let total = 0;
      for await (const chunk of this.db.files.openDownloadStream(id)) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buf.length;
        if (total > 20 * 1024 * 1024) return null;
        chunks.push(buf);
      }
      return Buffer.concat(chunks);
    } catch {
      return null;
    }
  }
  async detail(id: string, user: string): Promise<Detail> {
    let book = await this.visible(id, user);
    let chapterDoc = book.draft ?? (await this.db.chapters.findOne({ _id: id }));

    if (book.source !== 'manuscript' && book.extracted === undefined && (book.fileId || book.fileKey)) {
      const raw = await this.readStoredFile(book);
      if (raw) {
        const parsed = extractBookContent(book.source, raw);
        const first = parsed.chapters[0];
        if (first) {
          await this.db.chapters.updateOne(
            { _id: id },
            {
              $set: {
                title: first.title,
                text: pair(parsed.chapters.map((c) => c.text.mn).join('\n\n').slice(0, 100000)),
                items: parsed.chapters,
                version: book.version,
              },
            },
            { upsert: true },
          );
          chapterDoc = await this.db.chapters.findOne({ _id: id });
        }
        await this.db.books.updateOne(
          { _id: id },
          {
            $set: {
              extracted: parsed.extracted,
              pages: book.pages ?? parsed.pages,
              ...(parsed.languages.length ? { languages: parsed.languages } : {}),
            },
          },
        );
        book = {
          ...book,
          extracted: parsed.extracted,
          pages: book.pages ?? parsed.pages,
          ...(parsed.languages.length ? { languages: parsed.languages } : {}),
        };
      }
    }

    const items: ChapterItem[] = chapterDoc?.items?.length
      ? chapterDoc.items
      : [
          {
            id: 'chapter-1',
            title: chapterDoc?.title ?? pair(''),
            text: chapterDoc?.text ?? pair(''),
            order: 0,
          },
        ];
    if (await this.locked(book, user)) {
      // Preview only: never send the rest of a paid book before purchase.
      const first = [...items].sort((a, b) => a.order - b.order)[0];
      return {
        ...(await this.summaries([book], user))[0],
        extracted: book.extracted,
        locked: true,
        chapters: first ? [first] : [],
        chapter: { title: first?.title ?? pair(''), text: first?.text ?? pair(''), version: book.version },
      };
    }
    const primary = chapterDoc ?? items[0];
    return {
      ...(await this.summaries([book], user))[0],
      extracted: book.extracted,
      chapters: items,
      chapter: {
        title: primary?.title ?? pair(''),
        text: primary?.text ?? pair(''),
        version: book.version,
      },
    };
  }
  async reviews(id: string, user: string): Promise<BookReview[]> {
    const book = await this.visible(id, user);
    const reviews = await this.db.reviews
      .find({ book: book.demoReceipt?.id ?? id })
      .sort({ date: -1 })
      .toArray();
    return reviews.map(({ _id, stars, text, date, name, user: author }) => ({
      id: _id,
      stars,
      text,
      date,
      name,
      mine: author === user,
    }));
  }
  async rate(id: string, user: string, stars: unknown, text: unknown) {
    if (typeof stars !== 'number' || !Number.isInteger(stars) || stars < 1 || stars > 5)
      throw new BadRequestException();
    const body = stringField(text, 2000).trim();
    const book = await this.visible(id, user);
    const key = book.demoReceipt?.id ?? id;
    const alias = digest(user).slice(0, 4).toUpperCase();
    await this.db.reviews.updateOne(
      { _id: digest(user + ':' + key) },
      {
        $set: {
          user,
          book: key,
          stars,
          text: body,
          name: alias,
          date: Date.now(),
        },
      },
      { upsert: true },
    );
    return this.reviews(id, user);
  }
  async create(user: string, body: Record<string, unknown>, file?: Express.Multer.File) {
    const title = stringField(body.title, 200).trim(),
      author = stringField(file ? (body.author ?? '') : body.author, 160).trim();
    const genre = parseGenre(body.genre);
    const id = randomUUID();
    const book: BookRow = {
      _id: id,
      owner: user,
      title: pair(title),
      author: pair(author),
      art: 2,
      source: 'manuscript',
      published: false,
      approvalStatus: 'draft',
      version: 0,
      ...(genre ? { genre } : {}),
    };
    let extractedChapters: ChapterItem[] | undefined;
    if (file) {
      const pdf = /\.pdf$/i.test(file.originalname) && file.buffer.subarray(0, 5).toString() === '%PDF-';
      const epub =
        /\.epub$/i.test(file.originalname) &&
        file.buffer.subarray(0, 4).equals(Buffer.from([80, 75, 3, 4])) &&
        file.buffer.subarray(0, 128).includes('application/epub+zip');
      if ((!pdf && !epub) || !title) throw new BadRequestException('Expected a PDF or EPUB and a title');
      if (!author) book.author = { mn: 'Зохиогч тодорхойгүй', en: 'Unknown author' };
      book.source = pdf ? 'pdf' : 'epub';
      const parsed = extractBookContent(book.source, file.buffer);
      book.extracted = parsed.extracted;
      book.pages = parsed.pages;
      if (parsed.languages.length) book.languages = parsed.languages;
      if (parsed.chapters.length) extractedChapters = parsed.chapters;
      book.fileId = await this.storeFile(id + '.' + book.source, Readable.from([file.buffer]));
    }
    try {
      await this.db.books.insertOne(book);
      if (extractedChapters?.length) {
        await this.db.chapters.insertOne({
          _id: id,
          title: extractedChapters[0].title,
          text: pair(extractedChapters.map((c) => c.text.mn).join('\n\n').slice(0, 100000)),
          items: extractedChapters,
          version: 0,
        });
      }
    } catch (error) {
      await this.db.chapters.deleteOne({ _id: id }).catch(() => {});
      if (book.fileId) await this.db.files.delete(book.fileId);
      throw error;
    }
    return this.detail(id, user);
  }
  private async storeFile(name: string, source: Readable) {
    const upload = this.db.files.openUploadStream(name);
    try {
      await pipeline(source, upload);
      return upload.id;
    } catch (error) {
      await upload.abort().catch(() => {});
      throw error;
    }
  }
  async fileId(book: BookRow) {
    if (book.fileId) return book.fileId;
    const key = book.fileKey;
    if (!key || basename(key) !== key) throw new NotFoundException();
    // Earlier versions stored attachments on disk. Only one concurrent reader claims the import.
    const path = resolve(process.env.UPLOAD_DIR || 'uploads', key);
    let id;
    try {
      id = await this.storeFile(key, createReadStream(path));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new NotFoundException();
      throw error;
    }
    const result = await this.db.books.updateOne(
      { _id: book._id, fileId: { $exists: false }, fileKey: key },
      { $set: { fileId: id }, $unset: { fileKey: '' } },
    );
    if (result.modifiedCount) return id;
    await this.db.files.delete(id);
    const current = await this.db.books.findOne({ _id: book._id });
    if (!current?.fileId) throw new NotFoundException();
    return current.fileId;
  }
  async edit(id: string, user: string, body: Record<string, unknown>) {
    const title = stringField(body.title, 200);
    const author = body.author === undefined ? undefined : stringField(body.author, 160);
    const genre = body.genre === undefined ? undefined : parseGenre(body.genre);
    const version = body.version;
    if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0)
      throw new BadRequestException();
    const items: ChapterItem[] = body.chapters !== undefined
      ? normalizeChaptersInput(body.chapters)
      : [
          {
            id: 'chapter-1',
            title: pair(stringField(body.chapter, 200)),
            text: pair(stringField(body.text, 100000)),
            order: 0,
          },
        ];
    const book = await this.db.books.findOne({
      _id: id,
      owner: user,
      source: 'manuscript',
      published: false,
      demoReceipt: { $exists: false },
    });
    if (!book) throw new NotFoundException();
    if (approvalState(book) === 'pending') throw new ConflictException('Withdraw the pending request before editing');
    const combinedText = items.map((c) => c.text.mn).join('\n\n');
    const languages = detectLanguages(combinedText + '\n' + title);
    const words = combinedText.trim().split(/\s+/).filter(Boolean).length;
    const pages = words ? Math.max(1, Math.ceil(words / 250)) : undefined;
    // Keep the editable snapshot in one document for atomic version checking on standalone MongoDB.
    const result = await this.db.books.updateOne(
      { _id: id, owner: user, published: false, approvalStatus: { $ne: 'pending' }, version },
      {
        $set: {
          title: pair(title),
          ...(author === undefined ? {} : { author: pair(author) }),
          ...(body.genre === null ? {} : genre ? { genre } : {}),
          ...(pages !== undefined ? { pages } : {}),
          languages,
          draft: { title: items[0].title, text: items[0].text, items },
        },
        ...(body.genre === null ? { $unset: { genre: '' as const } } : {}),
        $inc: { version: 1 },
      },
    );
    if (!result.matchedCount) throw new ConflictException('Draft changed');
    return this.detail(id, user);
  }
  async publish(id: string, user: string, body: Record<string, unknown>) {
    if (body?.rights !== true) throw new BadRequestException('Confirm sharing rights');
    if (!['author', 'permission', 'public-domain'].includes(String(body.basis))) throw new BadRequestException('Rights basis required');
    const note = stringField(body.note, 2000).trim();
    if (note.length < 10) throw new BadRequestException('Rights explanation required');
    const owner = await this.db.users.findOne({ _id: user, account: { $exists: true } });
    if (!owner) throw new ForbiddenException('Verified account required to submit');
    const book = await this.db.books.findOne({ _id: id, owner: user, demoReceipt: { $exists: false } });
    if (!book) throw new NotFoundException();
    if (book.hiddenByAdmin) throw new ForbiddenException('Contact an administrator');
    if (approvalState(book) === 'pending' || approvalState(book) === 'approved') return this.detail(id, user);
    const current = await this.detail(id, user);
    const hasManuscriptText = current.chapters?.some((c) => c.text.mn.trim()) || current.chapter.text.mn.trim();
    if (!book.title.mn.trim() || (book.source === 'manuscript' && !hasManuscriptText))
      throw new BadRequestException('Title and content required');
    const requestId = randomUUID(), at = Date.now();
    const result = await this.db.books.updateOne(
      { _id: id, owner: user, version: book.version, published: false, approvalStatus: { $nin: ['pending', 'approved'] } },
      { $set: { published: false, approvalStatus: 'pending', publicationRequest: {
          id: requestId, basis: body.basis as 'author' | 'permission' | 'public-domain', note, submittedAt: at, version: book.version,
        } }, $unset: { rejectionReason: '' }, $inc: { version: 1 },
        $push: { moderationHistory: { action: 'submitted', actor: user, at, note, requestId } } },
    );
    if (!result.matchedCount) throw new ConflictException();
    return this.detail(id, user);
  }
  async unpublish(id: string, user: string) {
    const result = await this.db.books.updateOne(
      { _id: id, owner: user, demoReceipt: { $exists: false } },
      { $set: { published: false, approvalStatus: 'draft' }, $unset: { publicationRequest: '', rejectionReason: '' },
        $inc: { version: 1 }, $push: { moderationHistory: { action: 'withdrawn', actor: user, at: Date.now(), note: '' } } },
    );
    if (!result.matchedCount) throw new NotFoundException();
    return this.detail(id, user);
  }
  async removeBook(id: string, user: string) {
    const book = await this.db.books.findOne({ _id: id, owner: user, demoReceipt: { $exists: false } });
    if (!book) throw new NotFoundException();
    if (book.fileId) await this.db.files.delete(book.fileId).catch(() => {});
    await Promise.all([
      this.db.books.deleteOne({ _id: id, owner: user }),
      this.db.chapters.deleteOne({ _id: id }),
      this.db.entries.deleteMany({ book: id }),
      this.db.reviews.deleteMany({ book: id }),
      this.db.tickets.deleteMany({ book: id }),
    ]);
    return { ok: true };
  }
  async removeEntry(id: string, user: string) {
    const book = await this.db.books.findOne({ _id: id }, { projection: { owner: 1 } });
    if (!book) throw new NotFoundException();
    if (book.owner === user) throw new BadRequestException('Owners must delete their own book instead');
    await this.db.entries.deleteOne({ user, book: id });
    return { ok: true };
  }
  async setFavorite(id: string, user: string, favorite: boolean) {
    const book = await this.visible(id, user);
    await this.db.entries.updateOne(
      { user, book: id },
      {
        $set: { favorite },
        $setOnInsert: { progress: 0, openedAt: 0 },
      },
      { upsert: favorite || !!book.demoReceipt },
    );
    return { ok: true };
  }
  async setBookmark(id: string, user: string, position: unknown) {
    if (
      position !== null &&
      (typeof position !== 'number' || !Number.isFinite(position) || position < 0 || position > 100)
    )
      throw new BadRequestException();
    await this.visible(id, user);
    const filter = { user, book: id };
    if (position === null) {
      await this.db.entries.updateOne(filter, { $unset: { bookmark: '' } });
    } else {
      await this.db.entries.updateOne(
        filter,
        {
          $set: { bookmark: position },
          $setOnInsert: { progress: 0, openedAt: 0 },
        },
        { upsert: true },
      );
    }
    return { ok: true };
  }
  async addBookmark(id: string, user: string, body: Record<string, unknown>) {
    const position = body?.position;
    if (typeof position !== 'number' || !Number.isFinite(position) || position < 0 || position > 100)
      throw new BadRequestException();
    const label = body?.label === undefined ? undefined : stringField(body.label, 120).trim();
    const chapterId = body?.chapterId === undefined ? undefined : stringField(body.chapterId, 64).trim();
    await this.visible(id, user);
    const entry: BookmarkItem = {
      id: randomUUID(),
      position,
      createdAt: Date.now(),
      ...(label ? { label } : {}),
      ...(chapterId ? { chapterId } : {}),
    };
    await this.db.entries.updateOne(
      { user, book: id },
      {
        $set: { bookmark: position },
        $push: { bookmarks: { $each: [entry], $slice: -50 } },
        $setOnInsert: { progress: 0, openedAt: 0 },
      },
      { upsert: true },
    );
    return entry;
  }
  async removeBookmark(id: string, user: string, bookmarkId: string) {
    await this.visible(id, user);
    if (bookmarkId === 'primary') {
      await this.db.entries.updateOne({ user, book: id }, { $unset: { bookmark: '' } });
      return { ok: true };
    }
    await this.db.entries.updateOne(
      { user, book: id },
      { $pull: { bookmarks: { id: bookmarkId } } },
    );
    const updated = await this.db.entries.findOne({ user, book: id });
    if (updated) {
      const last = updated.bookmarks?.[updated.bookmarks.length - 1];
      if (last) {
        await this.db.entries.updateOne({ user, book: id }, { $set: { bookmark: last.position } });
      } else {
        await this.db.entries.updateOne({ user, book: id }, { $unset: { bookmark: '' } });
      }
    }
    return { ok: true };
  }
  async addEntry(id: string, user: string, progress?: number) {
    await this.visible(id, user);
    if (progress !== undefined && (!Number.isFinite(progress) || progress < 0 || progress > 100))
      throw new BadRequestException();
    const update =
      progress === undefined
        ? { $setOnInsert: { progress: 0, openedAt: 0 } }
        : { $set: { progress, openedAt: Date.now() } };
    await this.db.entries.updateOne({ user, book: id }, update, {
      upsert: true,
    });
    return { ok: true };
  }
}
