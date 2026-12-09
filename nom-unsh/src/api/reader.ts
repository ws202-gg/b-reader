import Constants from 'expo-constants';
import { File as DeviceFile, UploadType } from 'expo-file-system';
import { Platform } from 'react-native';
import type { DocumentPickerAsset } from 'expo-document-picker';
import type {
  Book,
  BookReview,
  BookSearchParams,
  BookmarkItem,
  Detail,
  Genre,
  Preferences,
  PublicationRights,
  Purchase,
  Receipt,
  ReaderAccount,
  RegistrationChallenge,
} from '../../../shared/reader';
import { readKey, writeKey, removeKey } from './session';

const host =
  Platform.OS === 'web'
    ? globalThis.location?.hostname
    : Constants.expoConfig?.hostUri?.split(':')[0];
export const base = (
  process.env.EXPO_PUBLIC_API_URL || 'http://' + (host || '127.0.0.1') + ':' + (process.env.EXPO_PUBLIC_API_PORT || '4317')
).replace(/\/$/, '');
const key = 'nomunsh.session.' + base.replace(/[^a-z0-9.-]/gi, '_');
let tokenRequest: Promise<string> | undefined;
async function getToken() {
  const saved = await readKey(key);
  if (saved) return saved;
  const response = await fetch(base + '/sessions', { method: 'POST', signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error('Session ' + response.status);
  const { token } = await response.json();
  await writeKey(key, token);
  return token as string;
}
export class ApiError extends Error {
  constructor(public status: number) {
    super('API ' + status);
  }
}
function sessionToken() {
  tokenRequest ??= getToken().catch((e) => {
    tokenRequest = undefined;
    throw e;
  });
  return tokenRequest;
}

async function call<T>(
  path: string,
  method = 'GET',
  data?: object | FormData,
): Promise<T> {
  const token = await sessionToken();
  const headers: Record<string, string> = { Authorization: 'Bearer ' + token };
  const form = data instanceof FormData;
  if (data && !form) headers['Content-Type'] = 'application/json';
  const response = await fetch(base + path, {
    method,
    signal: AbortSignal.timeout(data instanceof FormData ? 120000 : 20000),
    headers,
    body: form ? data : data ? JSON.stringify(data) : undefined,
  });
  if (!response.ok) throw new ApiError(response.status);
  return response.json();
}
const guestKey = key + '.guest';
async function switchToken(token: string) {
  await writeKey(key, token);
  tokenRequest = Promise.resolve(token);
}
export const accountApi = {
  async current(): Promise<ReaderAccount | null> {
    try {
      return (await call<{ account: ReaderAccount | null }>('/auth/me'))
        .account;
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
      await removeKey(key);
      tokenRequest = undefined;
      const guest = await readKey(guestKey);
      if (guest) {
        await removeKey(guestKey);
        await switchToken(guest);
        try {
          return (await call<{ account: ReaderAccount | null }>('/auth/me'))
            .account;
        } catch (e) {
          if (!(e instanceof ApiError) || e.status !== 401) throw e;
          await removeKey(key);
          tokenRequest = undefined;
        }
      }
      return (await call<{ account: ReaderAccount | null }>('/auth/me'))
        .account;
    }
  },
  register: (email: string, phone: string, password: string) =>
    call<RegistrationChallenge>('/auth/register', 'POST', {
      email,
      phone,
      password,
    }),
  async confirm(id: string, emailCode: string, smsCode: string) {
    const { token } = await call<{ token: string }>('/auth/confirm', 'POST', {
      id,
      emailCode,
      smsCode,
    });
    await switchToken(token);
    await removeKey(guestKey);
  },
  async login(identity: string, password: string) {
    const { token } = await call<{ token: string }>('/auth/login', 'POST', {
      identity,
      password,
    });
    const guest = await readKey(key);
    if (guest) await writeKey(guestKey, guest);
    await switchToken(token);
  },
  async logout() {
    await call('/auth/logout', 'POST');
    const guest = await readKey(guestKey);
    await removeKey(key);
    tokenRequest = undefined;
    if (guest) {
      await switchToken(guest);
      await removeKey(guestKey);
    }
  },
  changePassword: (currentPassword: string, newPassword: string) =>
    call<{ ok: boolean }>('/auth/password/change', 'POST', { currentPassword, newPassword }),
  forgotPassword: (identity: string) =>
    call<RegistrationChallenge>('/auth/password/forgot', 'POST', { identity }),
  resetPassword: (id: string, emailCode: string, smsCode: string, newPassword: string) =>
    call<{ ok: boolean }>('/auth/password/reset', 'POST', { id, emailCode, smsCode, newPassword }),
  async deleteAccount(password: string) {
    await call<{ ok: boolean }>('/auth/account', 'DELETE', { password });
    await removeKey(key);
    await removeKey(guestKey);
    tokenRequest = undefined;
  },
};
export const reader = {
  latest: () => call<Book[]>('/catalog/latest'),
  library: () => call<Book[]>('/me/library'),
  search: (qOrParams: string | BookSearchParams, offset = 0) => {
    const params: BookSearchParams = typeof qOrParams === 'string'
      ? { q: qOrParams, offset }
      : qOrParams;
    const query = new URLSearchParams();
    query.set('q', params.q ?? '');
    query.set('offset', String(params.offset ?? 0));
    if (params.limit !== undefined) query.set('limit', String(params.limit));
    if (params.genre && params.genre !== 'all') query.set('genre', params.genre);
    if (params.language && params.language !== 'all') query.set('language', params.language);
    if (params.source && params.source !== 'all') query.set('source', params.source);
    if (params.minRating && params.minRating > 0) query.set('minRating', String(params.minRating));
    if (params.sort) query.set('sort', params.sort);
    return call<Book[]>('/books?' + query.toString());
  },
  reviews: (id: string) => call<BookReview[]>('/books/' + id + '/reviews'),
  rate: (id: string, stars: number, text: string) => call<BookReview[]>('/books/' + id + '/reviews', 'PUT', { stars, text }),
  detail: (id: string) => call<Detail>('/books/' + id),
  purchase: (id: string) => call<Purchase>('/books/' + id + '/purchase', 'POST'),
  purchaseStatus: (id: string) => call<Purchase>('/purchases/' + id),
  receipt: (id: string) => call<Receipt>('/purchases/' + id + '/receipt'),
  emailReceipt: (id: string, lang: 'mn' | 'en') =>
    call<{ ok: true; to: string }>('/purchases/' + id + '/receipt/email', 'POST', { lang }),
  create: (author: string, genre?: Genre) =>
    call<Detail>('/books', 'POST', { title: '', author, ...(genre ? { genre } : {}) }),
  edit: (
    id: string,
    data: {
      title: string;
      author: string;
      chapter?: string;
      text?: string;
      chapters?: { id: string; title: string; text: string }[];
      genre?: Genre | null;
      version: number;
    },
  ) => call<Detail>('/books/' + id + '/draft', 'PATCH', data),
  deleteBook: (id: string) => call<{ ok: boolean }>('/books/' + id, 'DELETE'),
  removeFromLibrary: (id: string) => call<{ ok: boolean }>('/me/library/' + id, 'DELETE'),
  publish: (id: string, rights: PublicationRights & { confirmed: boolean }) =>
    call<Detail>('/books/' + id + '/publish', 'POST', { rights: rights.confirmed, basis: rights.basis, note: rights.note }),
  unpublish: (id: string) =>
    call<Detail>('/books/' + id + '/unpublish', 'POST'),
  save: (id: string) => call('/me/library/' + id, 'PUT'),
  favorite: (id: string, favorite: boolean) =>
    call('/me/library/' + id + '/favorite', 'PUT', { favorite }),
  bookmark: (id: string, position: number | null) =>
    call('/me/library/' + id + '/bookmark', 'PUT', { position }),
  addBookmark: (id: string, position: number, chapterId?: string, label?: string) =>
    call<BookmarkItem>('/me/library/' + id + '/bookmarks', 'POST', {
      position,
      ...(chapterId ? { chapterId } : {}),
      ...(label ? { label } : {}),
    }),
  removeBookmark: (id: string, bookmarkId: string) =>
    call<{ ok: boolean }>('/me/library/' + id + '/bookmarks/' + encodeURIComponent(bookmarkId), 'DELETE'),
  progress: (id: string, progress: number) =>
    call('/me/library/' + id + '/progress', 'PUT', { progress }),
  preferences: () =>
    call<{ preferences: Preferences | null }>('/me/preferences'),
  setPreferences: (data: Preferences) => call('/me/preferences', 'PUT', data),
  fileUrl: async (id: string) =>
    base +
    (await call<{ path: string }>('/books/' + id + '/file-ticket', 'POST'))
      .path,
  async import(asset: DocumentPickerAsset, title: string, author: string, genre?: Genre): Promise<Detail> {
    if (Platform.OS === 'web') {
      if (!asset.file) throw new Error('Selected browser file is unavailable');
      const form = new FormData();
      form.append('title', title);
      form.append('author', author);
      if (genre) form.append('genre', genre);
      form.append('file', asset.file, asset.name);
      return call<Detail>('/books/import', 'POST', form);
    }

    const token = await sessionToken();
    const file = new DeviceFile(asset.uri);
    const parameters: Record<string, string> = { title, author };
    if (genre) parameters.genre = genre;
    const result = await file.upload(base + '/books/import', {
      uploadType: UploadType.MULTIPART,
      fieldName: 'file',
      mimeType: asset.mimeType || 'application/octet-stream',
      parameters,
      headers: { Authorization: 'Bearer ' + token },
      sessionType: 'foreground',
    });
    if (result.status < 200 || result.status >= 300) throw new ApiError(result.status);
    return JSON.parse(result.body);
  },
};
