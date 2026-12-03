import { randomUUID } from 'node:crypto';
import { posix } from 'node:path';
import { inflateRawSync, inflateSync } from 'node:zlib';
import type { ChapterItem, Lang, Pair, Source } from '../../../shared/reader';

export interface ExtractedBookContent {
  chapters: ChapterItem[];
  pages: number;
  languages: Lang[];
  extracted: boolean;
}

const pair = (s: string): Pair => ({ mn: s, en: s });

export function detectLanguages(sample: string): Lang[] {
  const snippet = sample.slice(0, 4000);
  const languages: Lang[] = [];
  if (/[А-Яа-яӨөҮү]/.test(snippet)) languages.push('mn');
  if (/[A-Za-z]/.test(snippet)) languages.push('en');
  return languages;
}

function estimatePages(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return words ? Math.max(1, Math.ceil(words / 250)) : 1;
}

function decodeEntities(raw: string): string {
  const named: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
    mdash: '—',
    ndash: '–',
    hellip: '…',
    laquo: '«',
    raquo: '»',
  };
  return raw.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (full, entity: string) => {
    const lower = entity.toLowerCase();
    if (named[lower]) return named[lower];
    if (lower.startsWith('#x')) {
      const code = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : full;
    }
    if (lower.startsWith('#')) {
      const code = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : full;
    }
    return full;
  });
}

function htmlToChapterText(html: string): { title: string; text: string } {
  const titleMatch = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(html) || /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const cleaned = html
    .replace(/<head[\s\S]*?<\/head>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n')
    .replace(/<h[2-3][^>]*>([\s\S]*?)<\/h[2-3]>/gi, '\n## $1\n')
    .replace(/<(?:br|hr)\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|blockquote|section|article|tr|h[4-6])>/gi, '\n\n')
    .replace(/<[^>]+>/g, '');
  const text = decodeEntities(cleaned)
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const title = titleMatch ? decodeEntities(titleMatch[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim() : '';
  return { title, text };
}

function parseZipEntries(buffer: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  const minOffset = Math.max(0, buffer.length - 65557);
  let eocd = -1;
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return files;
  const totalEntries = Math.min(500, buffer.readUInt16LE(eocd + 10));
  let offset = buffer.readUInt32LE(eocd + 16);
  let totalDecodedBytes = 0;
  const maxDecodedBytes = 15 * 1024 * 1024;
  for (let i = 0; i < totalEntries && offset + 46 <= buffer.length; i++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLen);
    offset += 46 + nameLen + extraLen + commentLen;
    if (uncompressedSize > 2 * 1024 * 1024 || totalDecodedBytes + uncompressedSize > maxDecodedBytes) continue;
    if (localHeaderOffset + 30 > buffer.length || buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;
    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.length) continue;
    const payload = buffer.subarray(dataStart, dataEnd);
    try {
      const content =
        method === 0
          ? Buffer.from(payload)
          : method === 8
            ? inflateRawSync(payload, { maxOutputLength: 2 * 1024 * 1024 })
            : null;
      if (content) {
        totalDecodedBytes += content.length;
        files.set(name.replace(/\\/g, '/'), content);
      }
    } catch {
      // Skip corrupted ZIP entry while continuing with remaining chapters.
    }
  }
  return files;
}

function xmlAttr(tag: string, name: string): string {
  const match = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag);
  return match?.[1] ?? match?.[2] ?? '';
}

function extractEpub(buffer: Buffer): ExtractedBookContent {
  const entries = parseZipEntries(buffer);
  const containerXml = entries.get('META-INF/container.xml')?.toString('utf8') ?? '';
  const rootPath = /full-path\s*=\s*(?:"([^"]+)"|'([^']+)')/i.exec(containerXml);
  const opfPath = rootPath?.[1] ?? rootPath?.[2] ?? [...entries.keys()].find((k) => /\.opf$/i.test(k));
  const chapters: ChapterItem[] = [];
  if (opfPath && entries.has(opfPath)) {
    const opfXml = entries.get(opfPath)!.toString('utf8');
    const opfDir = posix.dirname(opfPath);
    const manifest = new Map<string, { href: string; mediaType: string }>();
    for (const match of opfXml.matchAll(/<item\b[^>]*>/gi)) {
      const id = xmlAttr(match[0], 'id');
      const href = decodeURIComponent(xmlAttr(match[0], 'href'));
      const mediaType = xmlAttr(match[0], 'media-type');
      if (id && href) manifest.set(id, { href, mediaType });
    }
    const spineIds = [...opfXml.matchAll(/<itemref\b[^>]*>/gi)]
      .map((m) => xmlAttr(m[0], 'idref'))
      .filter(Boolean);
    const targets = spineIds.length
      ? spineIds.map((id) => manifest.get(id)).filter((v): v is { href: string; mediaType: string } => !!v)
      : [...manifest.values()].filter((v) => /html|xhtml/i.test(v.mediaType) || /\.(?:x?html?)$/i.test(v.href));
    for (const target of targets) {
      const fullPath = opfDir === '.' ? target.href : posix.normalize(posix.join(opfDir, target.href));
      const raw = entries.get(fullPath) ?? entries.get(target.href);
      if (!raw) continue;
      const parsed = htmlToChapterText(raw.toString('utf8'));
      if (!parsed.text) continue;
      const index = chapters.length;
      chapters.push({
        id: randomUUID(),
        order: index,
        title: pair(parsed.title || `Chapter ${index + 1}`),
        text: pair(parsed.text.slice(0, 100000)),
      });
      if (chapters.length >= 80) break;
    }
  }
  if (!chapters.length) {
    for (const [name, raw] of entries.entries()) {
      if (!/\.(?:x?html?)$/i.test(name)) continue;
      const parsed = htmlToChapterText(raw.toString('utf8'));
      if (!parsed.text) continue;
      const index = chapters.length;
      chapters.push({
        id: randomUUID(),
        order: index,
        title: pair(parsed.title || `Chapter ${index + 1}`),
        text: pair(parsed.text.slice(0, 100000)),
      });
      if (chapters.length >= 80) break;
    }
  }
  const combined = chapters.map((c) => c.text.mn).join('\n\n');
  return {
    chapters,
    pages: estimatePages(combined),
    languages: detectLanguages(combined),
    extracted: chapters.length > 0,
  };
}

function decodePdfLiteral(raw: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      bytes.push(raw.charCodeAt(i) & 0xff);
      continue;
    }
    const next = raw[++i];
    if (next === undefined) break;
    if (next === 'n') bytes.push(10);
    else if (next === 'r') bytes.push(13);
    else if (next === 't') bytes.push(9);
    else if (next === 'b') bytes.push(8);
    else if (next === 'f') bytes.push(12);
    else if (next === '\n' || next === '\r') {
      if (next === '\r' && raw[i + 1] === '\n') i++;
    } else if (/[0-7]/.test(next)) {
      let oct = next;
      if (/[0-7]/.test(raw[i + 1] ?? '')) oct += raw[++i];
      if (/[0-7]/.test(raw[i + 1] ?? '')) oct += raw[++i];
      bytes.push(Number.parseInt(oct, 8) & 0xff);
    } else {
      bytes.push(next.charCodeAt(0) & 0xff);
    }
  }
  const buf = Buffer.from(bytes);
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < buf.length; i += 2) {
      out += String.fromCharCode((buf[i] << 8) | buf[i + 1]);
    }
    return out;
  }
  return buf.toString('utf8');
}

function decodePdfHex(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  if (clean.length < 2) return '';
  const padded = clean.length % 2 === 1 ? clean + '0' : clean;
  const buf = Buffer.from(padded, 'hex');
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < buf.length; i += 2) {
      out += String.fromCharCode((buf[i] << 8) | buf[i + 1]);
    }
    return out;
  }
  return buf.toString('utf8');
}

function extractPdfOperators(content: string): string {
  const chunks: string[] = [];
  for (const block of content.matchAll(/BT\b([\s\S]*?)ET\b/g)) {
    const body = block[1];
    let i = 0;
    const tokens: string[] = [];
    while (i < body.length) {
      const c = body[i];
      if (c === '(') {
        let depth = 1;
        let out = '';
        i++;
        while (i < body.length && depth > 0) {
          const ch = body[i++];
          if (ch === '\\') {
            out += ch + (body[i++] ?? '');
          } else if (ch === '(') {
            depth++;
            out += ch;
          } else if (ch === ')') {
            depth--;
            if (depth > 0) out += ch;
          } else {
            out += ch;
          }
        }
        tokens.push(decodePdfLiteral(out));
      } else if (c === '<' && body[i + 1] !== '<') {
        const end = body.indexOf('>', i + 1);
        if (end < 0) break;
        tokens.push(decodePdfHex(body.slice(i + 1, end)));
        i = end + 1;
      } else if (c === '[' || c === ']') {
        i++;
      } else if (/\s/.test(c)) {
        i++;
      } else {
        const match = /^[^\s()\[\]<>]+/.exec(body.slice(i));
        if (!match) {
          i++;
          continue;
        }
        const op = match[0];
        i += op.length;
        if (op === 'Tj' || op === 'TJ' || op === "'" || op === '"') {
          const joined = tokens.join('');
          if (joined) chunks.push(joined);
          if (op === "'" || op === '"') chunks.push('\n');
          tokens.length = 0;
        } else if (op === 'T*' || op === 'TD' || op === 'Td') {
          if (chunks.length && !chunks[chunks.length - 1].endsWith('\n')) chunks.push('\n');
          tokens.length = 0;
        } else if (op === 'Tm') {
          if (chunks.length && !chunks[chunks.length - 1].endsWith('\n')) chunks.push(' ');
          tokens.length = 0;
        }
      }
    }
  }
  return chunks
    .join('')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffd]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractPdf(buffer: Buffer): ExtractedBookContent {
  const raw = buffer.toString('latin1');
  const pageMatches = raw.match(/\/Type\s*\/Page\b(?!s)/g);
  const pages = Math.max(1, pageMatches?.length ?? 1);
  const segments: string[] = [];
  let cursor = 0;
  let totalDecoded = 0;
  const maxTotal = 20 * 1024 * 1024;
  while (cursor < raw.length && totalDecoded < maxTotal && segments.length < 400) {
    const startMarker = raw.indexOf('stream', cursor);
    if (startMarker < 0) break;
    const dictWindow = raw.slice(Math.max(0, startMarker - 512), startMarker);
    let dataStart = startMarker + 6;
    if (raw[dataStart] === '\r' && raw[dataStart + 1] === '\n') dataStart += 2;
    else if (raw[dataStart] === '\n' || raw[dataStart] === '\r') dataStart += 1;
    const endMarker = raw.indexOf('endstream', dataStart);
    if (endMarker < 0) break;
    cursor = endMarker + 9;
    const streamBytes = buffer.subarray(dataStart, endMarker);
    const flate = /\/FlateDecode\b/.test(dictWindow);
    let textContent = '';
    try {
      const decoded = flate
        ? inflateSync(streamBytes, { maxOutputLength: 4 * 1024 * 1024 })
        : streamBytes;
      totalDecoded += decoded.length;
      const str = decoded.toString('latin1');
      if (str.includes('BT')) textContent = extractPdfOperators(str);
    } catch {
      // Ignore streams that cannot be inflated (e.g. non-text image streams).
    }
    if (textContent) segments.push(textContent);
  }
  const combined = segments.join('\n\n').trim();
  const chapters: ChapterItem[] = [];
  if (combined) {
    const chunkSize = 18000;
    for (let pos = 0; pos < combined.length && chapters.length < 40; pos += chunkSize) {
      const index = chapters.length;
      chapters.push({
        id: randomUUID(),
        order: index,
        title: pair(chapters.length === 0 && combined.length <= chunkSize ? '1' : `${index + 1}`),
        text: pair(combined.slice(pos, pos + chunkSize)),
      });
    }
  }
  return {
    chapters,
    pages,
    languages: detectLanguages(combined),
    extracted: chapters.length > 0,
  };
}

export function extractBookContent(source: Exclude<Source, 'manuscript'>, buffer: Buffer): ExtractedBookContent {
  return source === 'epub' ? extractEpub(buffer) : extractPdf(buffer);
}
