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

export const BASE_URL = 'https://truyenfull.live';
const SOURCE_ID = 'truyenfull';

export const meta = {
  id: SOURCE_ID,
  name: 'TruyenFull',
  tagline: 'Kho truyện full kinh điển',
  url: BASE_URL,
  hasRanking: true,
  hasChapterSearch: false,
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

function extractSlugFromHref(href) {
  const clean = decodeEntities(href || '').replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0];
  const m = clean.match(/^\/([a-z0-9-]+)\/?$/i);
  return m ? m[1] : '';
}

function parseSchemaBooks(html) {
  const items = [];
  const seen = new Set();
  const blocks = html.split(/itemtype=['"]https?:\/\/schema\.org\/Book['"]/i).slice(1);
  for (const raw of blocks) {
    const block = raw.slice(0, 2200);
    const hrefM = block.match(/<a\b[^>]*href=['"]([^'"]+)['"][^>]*(?:itemprop=['"]url['"])?/i);
    const slug = extractSlugFromHref(hrefM?.[1]);
    if (!slug || seen.has(slug)) continue;
    const titleM = block.match(/<h3[^>]*itemprop=['"]name['"][^>]*>([\s\S]*?)<\/h3>/i)
      || block.match(/<a\b[^>]*title=['"]([^'"]+)['"]/i);
    const title = stripTags(titleM?.[1]);
    if (!title) continue;
    const imgM = block.match(/<img\b[^>]*src=['"]([^'"]+)['"]/i);
    const author = stripTags(block.match(/itemprop=['"]author['"][^>]*>([\s\S]*?)<\//i)?.[1]);
    const isFull = /full-label|label-full/i.test(block);
    seen.add(slug);
    items.push({
      source: SOURCE_ID,
      slug,
      title,
      cover: imgM ? normalizeUrl(imgM[1], BASE_URL) : '',
      author,
      isFull,
    });
  }
  return items;
}

export function parseHome(html) {
  const all = parseSchemaBooks(html);
  const hot = all.filter((x) => x.cover).slice(0, 16);
  const updated = all.slice(0, 24).map((x) => ({
    source: SOURCE_ID,
    slug: x.slug,
    title: x.title,
    genres: [],
    chapterText: x.isFull ? 'Full' : '',
    updatedAt: '',
  }));
  return { source: SOURCE_ID, hot, updated, genres: [] };
}

export function parseBookList(html, page = 1) {
  const heading = stripTags(html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)?.[1])
    || stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
  const items = parseSchemaBooks(html);
  const hasNext = new RegExp(`trang-${page + 1}/|[?&]page=${page + 1}(?:["'&#]|$)`).test(decodeEntities(html));
  return { source: SOURCE_ID, heading, items, page, maxPage: hasNext ? page + 1 : page, hasNext };
}

export function parseChapterList(html, bookSlug) {
  const chapters = [];
  const seen = new Set();
  const ulRe = /<ul\b[^>]*class=['"]list-chapter['"][^>]*>([\s\S]*?)<\/ul>/gi;
  let um;
  while ((um = ulRe.exec(html))) {
    const aRe = /<a\b[^>]*href=['"]([^'"]+)['"][^>]*title=['"]([^'"]+)['"][^>]*>/gi;
    let am;
    while ((am = aRe.exec(um[1]))) {
      const cm = am[1].match(new RegExp(`/${bookSlug}/([^'"?#/]+)/?$`, 'i'));
      if (!cm || seen.has(cm[1])) continue;
      seen.add(cm[1]);
      const title = decodeEntities(am[2]).replace(/^.*?-\s*(?=Chương\s)/i, '').trim();
      chapters.push({ bookSlug, chapterSlug: cm[1], title: title || decodeEntities(am[2]) });
    }
  }

  let totalPages = 1;
  const pRe = new RegExp(`/${bookSlug}/trang-(\\d+)/`, 'gi');
  let pm;
  while ((pm = pRe.exec(html))) {
    const p = Number.parseInt(pm[1], 10);
    if (p > totalPages && p <= 500) totalPages = p;
  }
  return { chapters, totalPages };
}

export function parseBookDetail(html, slug) {
  const title = stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
  const coverM = html.match(/<img\b[^>]*itemprop=['"]image['"][^>]*src=['"]([^'"]+)['"]/i)
    || html.match(/class=['"]book['"][^>]*>[\s\S]*?<img\b[^>]*src=['"]([^'"]+)['"]/i);
  const author = stripTags(html.match(/<a\b[^>]*itemprop=['"]author['"][^>]*>([\s\S]*?)<\/a>/i)?.[1]);
  const descM = html.match(/itemprop=['"]description['"][^>]*>([\s\S]*?)<\/div>/i);

  const genres = [];
  const gSeen = new Set();
  const gRe = /<a\b[^>]*itemprop=['"]genre['"][^>]*href=['"][^'"]*\/the-loai\/([^'"?#/]+)\/?['"][^>]*>([\s\S]*?)<\/a>/gi;
  let gm;
  while ((gm = gRe.exec(html))) {
    const name = stripTags(gm[2]);
    if (!gm[1] || !name || gSeen.has(gm[1])) continue;
    gSeen.add(gm[1]);
    genres.push({ slug: gm[1], name });
  }

  const parsed = parseChapterList(html, slug);
  return {
    source: SOURCE_ID,
    slug,
    bookId: slug,
    title,
    cover: coverM ? normalizeUrl(coverM[1], BASE_URL) : '',
    author,
    genres,
    chapterCount: 0,
    status: /text-success[^>]*>Full/i.test(html) ? 'Full' : 'Đang ra',
    description: cleanParagraphs(descM?.[1] || '').join('\n\n'),
    firstChapter: parsed.chapters[0] || null,
    lastChapter: null,
    chapters: parsed.chapters,
    totalPages: parsed.totalPages,
  };
}

function extractNavBtn(html, id, bookSlug) {
  const re = new RegExp(`<a\\b([^>]*id=['"]${id}['"][^>]*)>`, 'i');
  const m = html.match(re);
  if (!m || /\bdisabled\b/i.test(m[1])) return null;
  const hrefM = m[1].match(/href=['"]([^'"]+)['"]/i);
  if (!hrefM) return null;
  const cm = hrefM[1].match(new RegExp(`/${bookSlug}/([^'"?#/]+)/?$`, 'i'));
  return cm ? { bookSlug, chapterSlug: cm[1] } : null;
}

export function parseChapter(html, bookSlug, chapterSlug) {
  const bookTitle = stripTags(html.match(/class=['"]truyen-title['"][^>]*>([\s\S]*?)<\/a>/i)?.[1]);
  const chapterTitle = stripTags(html.match(/class=['"]chapter-title['"][^>]*>([\s\S]*?)<\/a>/i)?.[1])
    || stripTags(html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)?.[1]);

  const prev = extractNavBtn(html, 'prev_chap', bookSlug);
  const next = extractNavBtn(html, 'next_chap', bookSlug);

  let paragraphs = [];
  const startM = html.match(/<div\b[^>]*id=['"]chapter-c['"][^>]*>/i);
  if (startM) {
    const start = startM.index + startM[0].length;
    const end = html.indexOf('<hr class="chapter-end"', start);
    const endAlt = html.indexOf('id="chapter-nav-bot"', start);
    let stop = end !== -1 ? end : start + 120000;
    if (endAlt !== -1 && endAlt < stop) stop = endAlt;
    paragraphs = cleanParagraphs(html.slice(start, stop));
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
  const slug = tab === 'views' ? 'truyen-hot' : 'truyen-full';
  const list = await getList('danh-sach', slug, safePage);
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
  const safeType = assertListType(type, ['danh-sach', 'the-loai']);
  const safeSlug = assertSlug(slug);
  const safePage = parsePage(page);
  const path = `/${safeType}/${safeSlug}/${safePage > 1 ? `trang-${safePage}/` : ''}`;
  return parseBookList(await fetchText(`${BASE_URL}${path}`), safePage);
}

export async function searchBooks(q, page = 1) {
  const query = assertQuery(q);
  const safePage = parsePage(page);
  const params = new URLSearchParams({ tukhoa: query });
  if (safePage > 1) params.set('page', String(safePage));
  return parseBookList(await fetchText(`${BASE_URL}/tim-kiem/?${params.toString()}`), safePage);
}

export async function getBook(slug) {
  const safeSlug = assertSlug(slug, 'book slug');
  return parseBookDetail(await fetchText(`${BASE_URL}/${safeSlug}/`), safeSlug);
}

export async function getChapters(slug, page = 1) {
  const safeSlug = assertSlug(slug, 'book slug');
  const safePage = parsePage(page);
  const path = `/${safeSlug}/${safePage > 1 ? `trang-${safePage}/` : ''}`;
  return { source: SOURCE_ID, bookId: safeSlug, page: safePage, ...parseChapterList(await fetchText(`${BASE_URL}${path}`), safeSlug) };
}

export async function getChapter(bookSlug, chapterSlug) {
  const safeBook = assertSlug(bookSlug, 'book slug');
  const safeChapter = assertChapterSlug(chapterSlug);
  return parseChapter(await fetchText(`${BASE_URL}/${safeBook}/${safeChapter}/`), safeBook, safeChapter);
}
