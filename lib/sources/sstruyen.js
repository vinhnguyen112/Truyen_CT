import { decodeEntities, stripTags } from '../html.js';
import {
  assertSlug,
  assertChapterSlug,
  assertListType,
  assertQuery,
  parsePage,
  unwrapNextImage,
  fetchText,
  cleanParagraphs,
} from '../http.js';

export const BASE_URL = 'https://sstruyen.top';
const SOURCE_ID = 'sstruyen';

export const meta = {
  id: SOURCE_ID,
  name: 'SSTruyen',
  url: BASE_URL,
  filters: [
    { type: 'danh-sach', slug: 'truyen-hot', name: 'Truyện Hot' },
    { type: 'danh-sach', slug: 'truyen-full', name: 'Truyện Full' },
    { type: 'danh-sach', slug: 'truyen-moi', name: 'Truyện Mới' },
    { type: 'the-loai', slug: 'tien-hiep', name: 'Tiên Hiệp' },
    { type: 'the-loai', slug: 'huyen-huyen', name: 'Huyền Huyễn' },
    { type: 'the-loai', slug: 'ngon-tinh', name: 'Ngôn Tình' },
    { type: 'the-loai', slug: 'do-thi', name: 'Đô Thị' },
  ],
};

function extractBookCards(html) {
  const map = new Map();
  const re = /<a\b[^>]*href=['"](?:https?:\/\/sstruyen\.top)?\/truyen\/([a-z0-9-]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const slug = m[1];
    const inner = m[2];
    const imgM = inner.match(/<img\b[^>]*src=['"]([^'"]+)['"]/i);
    const altM = inner.match(/<img\b[^>]*alt=['"]([^'"]+)['"]/i);
    const titleM = m[0].match(/title=['"]([^'"]+)['"]/i);
    const rawTitle = stripTags(inner) || decodeEntities(altM?.[1] || '') || decodeEntities(titleM?.[1] || '');
    const cur = map.get(slug) || { source: SOURCE_ID, slug, title: '', cover: '' };
    if (imgM && !cur.cover) cur.cover = unwrapNextImage(imgM[1], BASE_URL);
    if (rawTitle && rawTitle.length > 1 && !cur.title) cur.title = rawTitle.trim();
    map.set(slug, cur);
  }
  return [...map.values()].filter((x) => x.title);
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

export function parseBookDetail(html, slug) {
  const title = stripTags(html.match(/<h1[^>]*itemProp=['"]name['"][^>]*>([\s\S]*?)<\/h1>/i)?.[1])
    || stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
  const coverM = html.match(/<meta\b[^>]*property=['"]og:image['"][^>]*content=['"]([^'"]+)['"]/i);
  const descM = html.match(/<meta\b[^>]*name=['"]description['"][^>]*content=['"]([^'"]*)['"]/i);

  const firstM = html.match(/href=['"]\/doc-truyen\/([^'"?#/]+)['"][^>]*>[\s\S]{0,800}?Đọc ngay/i);
  const chapters = [];
  const seen = new Set();
  const partRe = /<li[^>]*itemProp=['"]hasPart['"][^>]*>[\s\S]*?<a[^>]*href=['"]\/doc-truyen\/([^'"?#/]+)['"][^>]*>[\s\S]*?<span[^>]*itemProp=['"]name['"][^>]*>([\s\S]*?)<\/span>/gi;
  let pm;
  while ((pm = partRe.exec(html))) {
    const chapterSlug = pm[1];
    const chapTitle = stripTags(pm[2]);
    if (!chapTitle || seen.has(chapterSlug)) continue;
    seen.add(chapterSlug);
    chapters.push({ bookSlug: slug, chapterSlug, title: chapTitle });
  }

  // shortcut: sstruyen.top chapter pagination is client-side Next.js state; reader traverses continuously via prev/next.
  const ch1 = chapters.find((c) => /-chuong-1(?:-|$)/i.test(c.chapterSlug));
  const firstChapter = firstM
    ? { bookSlug: slug, chapterSlug: firstM[1], title: 'Chương 1' }
    : ch1 || chapters[0] || null;

  return {
    source: SOURCE_ID,
    slug,
    bookId: slug,
    title,
    cover: coverM ? unwrapNextImage(coverM[1], BASE_URL) : '',
    author: '',
    genres: [],
    chapterCount: Number.parseInt(html.match(/"total\\":(\d+)/)?.[1] || '0', 10),
    status: '',
    description: decodeEntities(descM?.[1] || '').trim(),
    firstChapter,
    lastChapter: null,
    chapters,
    totalPages: 1,
  };
}

function extractNavLink(html, ariaLabel, fallbackBookSlug) {
  const re = new RegExp(`<a\\b[^>]*href=['"]/doc-truyen/([^'"?#/]+)['"][^>]*>[\\s\\S]{0,200}?aria-label=['"]${ariaLabel}['"]`, 'i');
  const m = html.match(re);
  return m ? { bookSlug: fallbackBookSlug, chapterSlug: m[1] } : null;
}

export function parseChapter(html, bookSlug, chapterSlug) {
  const chapterTitle = stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
  const bookM = html.match(/href=['"]\/truyen\/([a-z0-9-]+)['"][^>]*>([^<]+)<\/a>/i);
  const resolvedBookSlug = bookM?.[1] || bookSlug;
  const bookTitle = decodeEntities(bookM?.[2] || '').trim();

  const prev = extractNavLink(html, 'Chương trước', resolvedBookSlug);
  const next = extractNavLink(html, 'Chương tiếp theo', resolvedBookSlug);

  let paragraphs = [];
  const startM = html.match(/<div\b[^>]*class=['"][^'"]*\bwrapper prose\b[^'"]*['"][^>]*>/i);
  if (startM) {
    const start = startM.index + startM[0].length;
    const end = html.indexOf('</div>', start);
    paragraphs = cleanParagraphs(html.slice(start, end !== -1 ? end : start + 120000));
  }

  return {
    source: SOURCE_ID,
    bookSlug: resolvedBookSlug,
    chapterSlug,
    bookTitle,
    chapterTitle,
    prev,
    next,
    paragraphs,
  };
}

export async function getHome() {
  return parseHome(await fetchText(`${BASE_URL}/`));
}

export async function getList(type, slug, page = 1) {
  const safeType = assertListType(type, ['danh-sach', 'the-loai']);
  const safeSlug = assertSlug(slug);
  const safePage = parsePage(page);
  const qs = safePage > 1 ? `?page=${safePage}` : '';
  return parseBookList(await fetchText(`${BASE_URL}/${safeType}/${safeSlug}${qs}`), safePage);
}

export async function searchBooks(q, page = 1) {
  const query = assertQuery(q);
  const safePage = parsePage(page);
  const params = new URLSearchParams({ keyword: query });
  if (safePage > 1) params.set('page', String(safePage));
  return parseBookList(await fetchText(`${BASE_URL}/tim-kiem?${params.toString()}`), safePage);
}

export async function getBook(slug) {
  const safeSlug = assertSlug(slug, 'book slug');
  return parseBookDetail(await fetchText(`${BASE_URL}/truyen/${safeSlug}`), safeSlug);
}

export async function getChapters(slug) {
  const book = await getBook(slug);
  return { source: SOURCE_ID, bookId: book.slug, page: 1, chapters: book.chapters, totalPages: 1 };
}

export async function getChapter(bookSlug, chapterSlug) {
  const safeBook = assertSlug(bookSlug, 'book slug');
  const safeChapter = assertChapterSlug(chapterSlug);
  return parseChapter(await fetchText(`${BASE_URL}/doc-truyen/${safeChapter}`), safeBook, safeChapter);
}
