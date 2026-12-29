import { decodeEntities } from './html.js';

// Browser mobile UA avoids 403/bot-blocks on IIS/ASP.NET and similar novel sites.
export const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
  'Upgrade-Insecure-Requests': '1',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
};

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

export function assertSlug(val, label = 'slug') {
  const s = String(val ?? '').trim();
  if (!s || s.includes('..') || !/^[a-zA-Z0-9._-]{1,200}$/.test(s)) {
    throw new ValidationError(`Invalid ${label}`);
  }
  return s;
}

export function assertChapterSlug(val) {
  const s = String(val ?? '').trim();
  // Real chapter slugs on metruyenchu.com.vn include '!' and '_'.
  if (!s || s.includes('..') || !/^[a-zA-Z0-9._!-]{1,220}$/.test(s)) {
    throw new ValidationError('Invalid chapter slug');
  }
  return s;
}

export function assertNumericId(val, label = 'id') {
  const s = String(val ?? '').trim();
  if (!/^\d{1,12}$/.test(s)) {
    throw new ValidationError(`Invalid ${label}`);
  }
  return s;
}

export function parsePage(val) {
  const n = Number.parseInt(String(val ?? '1'), 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, 500);
}

export function assertQuery(q) {
  const s = String(q ?? '').trim();
  if (!s) throw new ValidationError('Missing search query');
  return s.slice(0, 120);
}

export function assertListType(val, allowed = ['danh-sach', 'the-loai', 'list']) {
  const s = String(val ?? '').trim();
  if (!allowed.includes(s)) {
    throw new ValidationError('Invalid list type');
  }
  return s;
}

export function unwrapNextImage(src, base) {
  if (!src) return '';
  const decoded = decodeEntities(String(src).trim());
  if (decoded.includes('/_next/image?')) {
    try {
      const u = new URL(decoded, base);
      const inner = u.searchParams.get('url');
      if (inner && /^https?:\/\//i.test(inner)) return inner;
    } catch {
      // fall through to normal resolution
    }
  }
  if (/^data:/i.test(decoded) || decoded.startsWith('#')) return '';
  try {
    return new URL(decoded, base).href;
  } catch {
    return '';
  }
}

export async function fetchText(url, extraHeaders) {
  let res;
  try {
    res = await fetch(url, {
      headers: extraHeaders ? { ...HEADERS, ...extraHeaders } : HEADERS,
      signal: AbortSignal.timeout(8500),
    });
  } catch (err) {
    if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
      throw new Error('Timeout');
    }
    throw err;
  }
  if (!res.ok) {
    throw new Error(`Upstream HTTP ${res.status}`);
  }
  return res.text();
}

export async function fetchJson(url, extraHeaders) {
  let res;
  try {
    res = await fetch(url, {
      headers: {
        ...HEADERS,
        Accept: 'application/json,text/plain,*/*',
        ...(extraHeaders || {}),
      },
      signal: AbortSignal.timeout(8500),
    });
  } catch (err) {
    if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
      throw new Error('Timeout');
    }
    throw err;
  }
  if (!res.ok) {
    throw new Error(`Upstream HTTP ${res.status}`);
  }
  return res.json();
}

const DEFAULT_AD_LINE_RE =
  /^(?:https?:\/\/)?(?:www\.)?(?:metruyenchu\.com\.vn|metruyenchuvn\.com|truyenyy\.online|truyenfull\.(?:vn|live|vision)|truyenhh\.com|tvtruyen2\.com|wetruyen\.com|truyendoc\.online|sstruyen\.(?:vn|top|net)|s\.shopee\.vn|shopee\.vn)\S*$/i;

const WATERMARK_SUBSTRING_RE =
  /shopee\.vn|vui lòng không sao chép|truyện đăng tại truyenyy|truyện được đăng tải duy nhất tại truyentv|nguồn truyện.*truyenfull|đọc truyện.*sstruyen|bạn đã đi đến chương \d+ của truyện/i;

export function stripNoiseHtml(html) {
  if (!html) return '';
  return String(html)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, '')
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<ins\b[^>]*>[\s\S]*?<\/ins>/gi, '')
    .replace(/<button\b[^>]*>[\s\S]*?<\/button>/gi, '')
    .replace(/<span\b[^>]*aria-hidden=['"]true['"][^>]*>[\s\S]*?<\/span>/gi, '')
    .replace(/<span\b[^>]*class=['"][^'"]*\bhidden\b[^'"]*['"][^>]*>[\s\S]*?<\/span>/gi, '')
    .replace(/<div\b[^>]*id=['"]flyer['"][^>]*>[\s\S]*?<\/div>\s*<\/div>/gi, '')
    .replace(/<div\b[^>]*id=['"]ads-[^'"]*['"][^>]*>[\s\S]*?<\/div>/gi, '')
    .replace(/<a\b[^>]*href=['"][^'"]*shopee\.vn[^'"]*['"][^>]*>[\s\S]*?<\/a>/gi, '');
}

export function cleanParagraphs(bodyHtml, extraFilterRe) {
  if (!bodyHtml) return [];
  const cleaned = stripNoiseHtml(bodyHtml);
  const text = decodeEntities(
    cleaned
      .replace(/<\/?(?:p|div|br)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  );

  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/[\u00a0\s]+/g, ' ').trim())
    .filter((line) => {
      if (!line) return false;
      if (DEFAULT_AD_LINE_RE.test(line)) return false;
      if (WATERMARK_SUBSTRING_RE.test(line)) return false;
      if (extraFilterRe && extraFilterRe.test(line)) return false;
      return true;
    });
}
