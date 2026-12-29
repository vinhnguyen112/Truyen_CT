import { decodeEntities, stripTags, normalizeUrl } from '../html.js';
import {
  assertSlug,
  assertChapterSlug,
  assertListType,
  assertQuery,
  parsePage,
  fetchText,
  cleanParagraphs,
  ValidationError,
} from '../http.js';

export const BASE_URL = 'https://www.tvtruyen2.com';
const SOURCE_ID = 'truyentv';

export const meta = {
  id: SOURCE_ID,
  name: 'TruyenTV',
  tagline: 'Tải nhanh & gọn nhẹ',
  url: BASE_URL,
  hasRanking: true,
  hasChapterSearch: false,
  filters: [
    { type: 'the-loai', slug: 'tien-hiep', name: 'Tiên Hiệp' },
    { type: 'the-loai', slug: 'huyen-huyen', name: 'Huyền Huyễn' },
    { type: 'the-loai', slug: 'do-thi', name: 'Đô Thị' },
    { type: 'the-loai', slug: 'ngon-tinh', name: 'Ngôn Tình' },
    { type: 'the-loai', slug: 'khoa-huyen', name: 'Khoa Huyễn' },
    { type: 'the-loai', slug: 'kiem-hiep', name: 'Kiếm Hiệp' },
  ],
};

function extractBookCards(html) {
  const items = [];
  const seen = new Set();
  const re = /<a\b[^>]*href=['"](?:https?:\/\/(?:www\.)?tvtruyen2\.com)?\/([a-z0-9-]+)\.html['"][^>]*>([\s\S]*?)<\/a>/gi;
  const skip = new Set(['nhom-dich', 'tim-kiem-nang-cao', 'duoi-100-chuong', '100-500-chuong', '500-1000-chuong', 'tren-1000-chuong']);
  let m;
  while ((m = re.exec(html))) {
    const slug = m[1];
    if (seen.has(slug) || skip.has(slug)) continue;
    const inner = m[2];
    const imgM = inner.match(/<img\b[^>]*src=['"]([^'"]+)['"]/i);
    const titleM = m[0].match(/title=['"]([^'"]+)['"]/i);
    const title = decodeEntities(titleM?.[1] || '') || stripTags(inner);
    if (!title || title.length < 2) continue;
    seen.add(slug);
    items.push({
      source: SOURCE_ID,
      slug,
      title: title.trim(),
      cover: imgM ? normalizeUrl(imgM[1], BASE_URL) : '',
    });
  }
  return items;
}

export function parseHome(html) {
  const cards = extractBookCards(html);
  const hot = cards.filter((c) => c.cover).slice(0, 16);
  const updated = cards.slice(0, 24).map((c) => ({
    source: SOURCE_ID,
    slug: c.slug,
    title: c.title,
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
  const startIdx = html.indexOf('id="mobile-list-chapter"');
  const section = startIdx !== -1 ? html.slice(startIdx, startIdx + 55000) : html;

  const chapters = [];
  const seen = new Set();
  const re = new RegExp(
    `<a\\b[^>]*href=['"](?:https?:\\/\\/(?:www\\.)?tvtruyen2\\.com)?\\/${bookSlug}\\/([^'"?#/]+)['"][^>]*title=['"]([^'"]+)['"][^>]*>`,
    'gi'
  );
  let m;
  while ((m = re.exec(section))) {
    const chapterSlug = m[1];
    if (seen.has(chapterSlug)) continue;
    seen.add(chapterSlug);
    const cleanTitle = decodeEntities(m[2]).replace(/^[^-]+-\s*(?=Chương\s)/i, '').trim();
    chapters.push({ bookSlug, chapterSlug, title: cleanTitle || decodeEntities(m[2]) });
  }

  let totalPages = 1;
  const pagerIdx = html.indexOf('custom-pagination-wrapper');
  if (pagerIdx !== -1) {
    const pagerHtml = decodeEntities(html.slice(pagerIdx, pagerIdx + 4000));
    const pRe = /[?&]page=(\d+)/gi;
    let pm;
    while ((pm = pRe.exec(pagerHtml))) {
      const p = Number.parseInt(pm[1], 10);
      if (p > totalPages && p <= 500) totalPages = p;
    }
  }
  return { chapters, totalPages };
}

export function parseBookDetail(html, slug) {
  const title = stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
  const coverM = html.match(/<meta\b[^>]*property=['"]og:image['"][^>]*content=['"]([^'"]+)['"]/i);
  const descM = html.match(/<meta\b[^>]*name=['"]description['"][^>]*content=['"]([^'"]*)['"]/i);
  const author = stripTags(html.match(/<a\b[^>]*itemprop=['"]author['"][^>]*>([\s\S]*?)<\/a>/i)?.[1]);

  const parsed = parseChapterList(html, slug);
  return {
    source: SOURCE_ID,
    slug,
    bookId: slug,
    title,
    cover: coverM ? normalizeUrl(coverM[1], BASE_URL) : '',
    author,
    genres: [],
    chapterCount: 0,
    status: '',
    description: decodeEntities(descM?.[1] || '').trim(),
    firstChapter: parsed.chapters[0] || null,
    lastChapter: null,
    chapters: parsed.chapters,
    totalPages: parsed.totalPages,
  };
}

function extractBtnLink(html, id, bookSlug) {
  const re = new RegExp(`<a\\b([^>]*id=['"]${id}['"][^>]*)>`, 'i');
  const m = html.match(re);
  if (!m || /\bdisabled\b/i.test(m[1])) return null;
  const hrefM = m[1].match(/href=['"]([^'"]+)['"]/i);
  if (!hrefM) return null;
  const cm = hrefM[1].match(new RegExp(`/${bookSlug}/([^'"?#/]+)$`, 'i'));
  return cm ? { bookSlug, chapterSlug: cm[1] } : null;
}

export function parseChapter(html, bookSlug, chapterSlug) {
  const bookTitle = stripTags(
    html.match(new RegExp(`<a\\b[^>]*href=['"](?:https?:\\/\\/(?:www\\.)?tvtruyen2\\.com)?\\/${bookSlug}\\.html['"][^>]*>([\\s\\S]*?)<\\/a>`, 'i'))?.[1]
  );
  const chapterTitle = stripTags(html.match(/<div\b[^>]*class=['"]chapter-modal-chapter-name['"][^>]*>([\s\S]*?)<\/div>/i)?.[1])
    || stripTags(html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)?.[1]);

  const prev = extractBtnLink(html, 'prev_chap', bookSlug);
  const next = extractBtnLink(html, 'next_chap', bookSlug);

  let paragraphs = [];
  const startM = html.match(/<div\b[^>]*id=['"]chapter-content['"][^>]*>/i);
  if (startM) {
    const start = startM.index + startM[0].length;
    const end = html.indexOf('<hr', start);
    const body = html.slice(start, end !== -1 ? end : start + 100000);
    paragraphs = cleanParagraphs(body);
  }

  return {
    source: SOURCE_ID,
    bookSlug,
    chapterSlug,
    bookTitle,
    chapterTitle,
    prev,
    next,
    paragraphs,
  };
}

export async function getRanking(tab = 'views', range = 'all_time', page = 1) {
  const safePage = parsePage(page);
  const slug = tab === 'nominated' ? 'huyen-huyen' : tab === 'comments' ? 'kiem-hiep' : 'tien-hiep';
  const list = await getList('the-loai', slug, safePage);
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
  assertListType(type, ['the-loai']);
  const safeSlug = assertSlug(slug);
  if (!/^[a-z0-9-]+$/.test(safeSlug)) throw new ValidationError('Invalid genre slug');
  const safePage = parsePage(page);
  const qs = safePage > 1 ? `?page=${safePage}` : '';
  return parseBookList(await fetchText(`${BASE_URL}/the-loai/${safeSlug}.html${qs}`), safePage);
}

export async function searchBooks(q, page = 1) {
  const query = assertQuery(q);
  const safePage = parsePage(page);
  const params = new URLSearchParams({ 'tu-khoa': query });
  if (safePage > 1) params.set('page', String(safePage));
  return parseBookList(await fetchText(`${BASE_URL}/tim-kiem?${params.toString()}`), safePage);
}

export async function getBook(slug) {
  const safeSlug = assertSlug(slug, 'book slug');
  return parseBookDetail(await fetchText(`${BASE_URL}/${safeSlug}.html`), safeSlug);
}

export async function getChapters(slug, page = 1) {
  const safeSlug = assertSlug(slug, 'book slug');
  const safePage = parsePage(page);
  const html = await fetchText(`${BASE_URL}/${safeSlug}.html?page=${safePage}`);
  return { source: SOURCE_ID, bookId: safeSlug, page: safePage, ...parseChapterList(html, safeSlug) };
}

export async function getChapter(bookSlug, chapterSlug) {
  const safeBook = assertSlug(bookSlug, 'book slug');
  const safeChapter = assertChapterSlug(chapterSlug);
  return parseChapter(await fetchText(`${BASE_URL}/${safeBook}/${safeChapter}`), safeBook, safeChapter);
}
