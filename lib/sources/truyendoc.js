import { decodeEntities, stripTags, normalizeUrl } from '../html.js';
import {
  assertSlug,
  assertChapterSlug,
  assertListType,
  assertQuery,
  parsePage,
  fetchText,
  cleanParagraphs,
} from '../http.js';

export const BASE_URL = 'https://truyendoc.online';
const SOURCE_ID = 'truyendoc';

export const meta = {
  id: SOURCE_ID,
  name: 'TruyenDoc',
  tagline: 'Kho truyện tốc độ cao',
  url: BASE_URL,
  hasRanking: true,
  hasChapterSearch: false,
  filters: [
    { type: 'the-loai', slug: 'tien-hiep', name: 'Tiên Hiệp' },
    { type: 'the-loai', slug: 'huyen-huyen', name: 'Huyền Huyễn' },
    { type: 'the-loai', slug: 'do-thi', name: 'Đô Thị' },
    { type: 'the-loai', slug: 'ngon-tinh', name: 'Ngôn Tình' },
    { type: 'the-loai', slug: 'xuyen-khong', name: 'Xuyên Không' },
    { type: 'the-loai', slug: 'kiem-hiep', name: 'Kiếm Hiệp' },
    { type: 'the-loai', slug: 'co-dai', name: 'Cổ Đại' },
    { type: 'the-loai', slug: 'di-gioi', name: 'Dị Giới' },
  ],
};

function escapeRe(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractBookCards(html) {
  const map = new Map();
  const re = /<a\b[^>]*href=['"](?:https?:\/\/truyendoc\.online)?\/truyen\/([a-z0-9-]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const slug = m[1];
    const inner = m[2];
    const imgM = inner.match(/<img\b[^>]*src=['"]([^'"]+)['"]/i);
    const altM = inner.match(/<img\b[^>]*alt=['"]([^'"]+)['"]/i);
    const text = stripTags(inner).trim();
    const cur = map.get(slug) || { source: SOURCE_ID, slug, title: '', cover: '', author: '', isFull: false };
    if (imgM && !cur.cover) cur.cover = normalizeUrl(imgM[1], BASE_URL);
    if (altM && !cur.title) cur.title = decodeEntities(altM[1]).trim();
    if (text && text.length >= 2 && text.length <= 120 && !/^đọc/i.test(text) && !/^chương\s+\d+/i.test(text)) {
      if (!cur.title || cur.title.length > text.length) cur.title = text;
    }
    map.set(slug, cur);
  }
  return [...map.values()].filter((x) => x.title && x.title.length >= 2);
}

export function parseHome(html) {
  const all = extractBookCards(html);
  const hot = all.filter((x) => x.cover).slice(0, 16);
  const updated = all.slice(0, 24).map((x) => ({
    source: SOURCE_ID,
    slug: x.slug,
    title: x.title,
    genres: [],
    chapterText: '',
    updatedAt: '',
  }));
  return { source: SOURCE_ID, hot, updated, genres: [] };
}

export function parseBookList(html, page = 1) {
  const heading = stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
  const items = extractBookCards(html);
  const hasNext = new RegExp(`[?&]page=${page + 1}(?:["'&#]|$)`).test(decodeEntities(html));
  return { source: SOURCE_ID, heading, items, page, maxPage: hasNext ? page + 1 : page, hasNext };
}

export function parseChapterList(html, bookSlug) {
  const safeRe = new RegExp(
    `<a\\b[^>]*href=['"](?:https?:\\/\\/truyendoc\\.online)?\\/truyen\\/${escapeRe(bookSlug)}\\/chuong\\/(\\d+)['"][^>]*>([\\s\\S]*?)<\\/a>`,
    'gi'
  );
  const chapters = [];
  const seen = new Set();
  let m;
  while ((m = safeRe.exec(html))) {
    const num = m[1];
    const title = stripTags(m[2]).replace(/\s+/g, ' ').trim();
    if (seen.has(num) || !title || /^(đọc từ đầu|đọc tiếp|chương mới nhất)$/i.test(title)) continue;
    seen.add(num);
    chapters.push({
      bookSlug,
      chapterSlug: num,
      number: Number.parseInt(num, 10),
      title,
    });
  }

  let totalPages = 1;
  const decoded = decodeEntities(html);
  const pRe = /[?&]page=(\d+)/gi;
  let pm;
  while ((pm = pRe.exec(decoded))) {
    const p = Number.parseInt(pm[1], 10);
    if (p > totalPages && p <= 500) totalPages = p;
  }
  return { chapters, totalPages };
}

export function parseBookDetail(html, slug) {
  const title = stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
  const coverM = html.match(/<meta\b[^>]*property=['"]og:image['"][^>]*content=['"]([^'"]+)['"]/i)
    || html.match(/<img\b[^>]*src=['"]([^'"]*(?:cover|storage|uploads)[^'"]*)['"]/i);
  const descM = html.match(/<meta\b[^>]*name=['"]description['"][^>]*content=['"]([^'"]*)['"]/i);
  const authorM = html.match(/<a\b[^>]*href=['"][^'"]*\/tac-gia\/[^'"]+['"][^>]*>([\s\S]*?)<\/a>/i)
    || html.match(/Tác giả[:\s]*<[^>]+>([\s\S]*?)<\//i);
  const chCountM = html.match(/(\d+)\s*chương/i);

  const genres = [];
  const gSeen = new Set();
  const gRe = /<a\b[^>]*href=['"][^'"]*\/the-loai\/([a-z0-9-]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
  let gm;
  while ((gm = gRe.exec(html))) {
    const name = stripTags(gm[2]);
    if (!gm[1] || !name || gSeen.has(gm[1])) continue;
    gSeen.add(gm[1]);
    genres.push({ slug: gm[1], name });
    if (genres.length >= 10) break;
  }

  const parsed = parseChapterList(html, slug);
  const firstChapter = parsed.chapters[0] || { bookSlug: slug, chapterSlug: '1', number: 1, title: 'Chương 1' };

  return {
    source: SOURCE_ID,
    slug,
    bookId: slug,
    title,
    cover: coverM ? normalizeUrl(coverM[1], BASE_URL) : '',
    author: stripTags(authorM?.[1]),
    genres,
    chapterCount: chCountM ? Number.parseInt(chCountM[1], 10) : 0,
    status: /Hoàn thành|Full/i.test(html) ? 'Full' : 'Đang ra',
    description: decodeEntities(descM?.[1] || '').trim(),
    firstChapter,
    lastChapter: null,
    chapters: parsed.chapters,
    totalPages: parsed.totalPages,
  };
}

export function parseChapter(html, bookSlug, chapterSlug) {
  const chapterTitle = stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
  const bookTitle = stripTags(
    html.match(new RegExp(`<a\\b[^>]*href=['"](?:https?:\\/\\/truyendoc\\.online)?\\/truyen\\/${escapeRe(bookSlug)}['"][^>]*>([\\s\\S]*?)<\\/a>`, 'i'))?.[1]
  );

  const curNum = Number.parseInt(String(chapterSlug), 10);
  let prev = null;
  let next = null;
  const navRe = new RegExp(
    `<a\\b[^>]*href=['"](?:https?:\\/\\/truyendoc\\.online)?\\/truyen\\/${escapeRe(bookSlug)}\\/chuong\\/(\\d+)['"][^>]*>([\\s\\S]*?)<\\/a>`,
    'gi'
  );
  let nm;
  while ((nm = navRe.exec(html))) {
    const target = nm[1];
    const label = stripTags(nm[2]);
    if (target === String(chapterSlug)) continue;
    if (!prev && /Chương trước/i.test(label)) prev = { bookSlug, chapterSlug: target };
    if (!next && /Chương sau/i.test(label)) next = { bookSlug, chapterSlug: target };
    const tNum = Number.parseInt(target, 10);
    if (Number.isFinite(curNum) && Number.isFinite(tNum)) {
      if (!prev && tNum === curNum - 1) prev = { bookSlug, chapterSlug: target };
      if (!next && tNum === curNum + 1) next = { bookSlug, chapterSlug: target };
    }
  }

  let paragraphs = [];
  const startM = html.match(/<div\b[^>]*class=['"][^'"]*\bwhitespace-pre-line\b[^'"]*['"][^>]*>/i);
  if (startM) {
    const start = startM.index + startM[0].length;
    const end = html.indexOf('</div>', start);
    paragraphs = cleanParagraphs(html.slice(start, end !== -1 ? end : start + 120000));
  }

  return {
    source: SOURCE_ID,
    bookSlug,
    chapterSlug: String(chapterSlug),
    bookTitle,
    chapterTitle,
    number: Number.isFinite(curNum) ? curNum : undefined,
    prev,
    next,
    paragraphs,
  };
}

export async function getRanking(tab = 'views', range = 'all_time', page = 1) {
  const safePage = parsePage(page);
  const url = tab === 'views' && safePage === 1
    ? `${BASE_URL}/bang-xep-hang`
    : `${BASE_URL}/truyen${safePage > 1 ? `?page=${safePage}` : ''}`;
  const list = parseBookList(await fetchText(url), safePage);
  const offset = (safePage - 1) * list.items.length;
  return {
    source: SOURCE_ID,
    tab,
    range,
    page: safePage,
    maxPage: list.maxPage,
    hasNext: list.hasNext,
    items: list.items.map((item, i) => ({
      ...item,
      rank: offset + i + 1,
    })),
  };
}

export async function getHome() {
  return parseHome(await fetchText(`${BASE_URL}/`));
}

export async function getList(type, slug, page = 1) {
  assertListType(type, ['the-loai', 'list']);
  const safeSlug = assertSlug(slug);
  const safePage = parsePage(page);
  const qs = safePage > 1 ? `?page=${safePage}` : '';
  const path = type === 'list' && safeSlug === 'bang-xep-hang'
    ? '/bang-xep-hang'
    : `/the-loai/${safeSlug}${qs}`;
  return parseBookList(await fetchText(`${BASE_URL}${path}`), safePage);
}

export async function searchBooks(q, page = 1) {
  const query = assertQuery(q);
  const safePage = parsePage(page);
  const params = new URLSearchParams({ q: query });
  if (safePage > 1) params.set('page', String(safePage));
  return parseBookList(await fetchText(`${BASE_URL}/truyen?${params.toString()}`), safePage);
}

export async function getBook(slug) {
  const safeSlug = assertSlug(slug, 'book slug');
  return parseBookDetail(await fetchText(`${BASE_URL}/truyen/${safeSlug}`), safeSlug);
}

export async function getChapters(slug, page = 1) {
  const safeSlug = assertSlug(slug, 'book slug');
  const safePage = parsePage(page);
  const html = await fetchText(`${BASE_URL}/truyen/${safeSlug}${safePage > 1 ? `?page=${safePage}` : ''}`);
  return { source: SOURCE_ID, bookId: safeSlug, page: safePage, ...parseChapterList(html, safeSlug) };
}

export async function getChapter(bookSlug, chapterSlug) {
  const safeBook = assertSlug(bookSlug, 'book slug');
  const safeChapter = assertChapterSlug(chapterSlug);
  return parseChapter(await fetchText(`${BASE_URL}/truyen/${safeBook}/chuong/${safeChapter}`), safeBook, safeChapter);
}
