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

export const BASE_URL = 'https://truyenhh.com';
const SOURCE_ID = 'truyenhh';

export const meta = {
  id: SOURCE_ID,
  name: 'TruyenHH',
  tagline: '20.000+ bộ Full & mới',
  url: BASE_URL,
  hasRanking: true,
  hasChapterSearch: false,
  filters: [
    { type: 'list', slug: 'bang-xep-hang', name: 'Bảng Xếp Hạng' },
    { type: 'the-loai', slug: 'tien-hiep', name: 'Tiên Hiệp' },
    { type: 'the-loai', slug: 'huyen-huyen', name: 'Huyền Huyễn' },
    { type: 'the-loai', slug: 'do-thi', name: 'Đô Thị' },
    { type: 'the-loai', slug: 'ngon-tinh', name: 'Ngôn Tình' },
    { type: 'the-loai', slug: 'xuyen-khong', name: 'Xuyên Không' },
  ],
};

function extractCards(html) {
  const items = [];
  const seen = new Set();
  const re = /<a\b[^>]*href=['"]https?:\/\/truyenhh\.com\/truyen\/([a-z0-9-]+)\/?['"][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const slug = m[1];
    if (seen.has(slug)) continue;
    const inner = m[2];
    const imgM = inner.match(/<img\b[^>]*src=['"]([^'"]+)['"]/i);
    const title = stripTags(inner);
    if (!title && !imgM) continue;
    seen.add(slug);
    items.push({
      source: SOURCE_ID,
      slug,
      title: title || slug.replace(/-/g, ' '),
      cover: imgM ? normalizeUrl(imgM[1], BASE_URL) : '',
    });
  }
  return items;
}

export function parseHome(html) {
  // Prefer anchors with cover images or clean titles, merging duplicate slugs.
  const map = new Map();
  const re = /<a\b[^>]*href=['"]https?:\/\/truyenhh\.com\/truyen\/([a-z0-9-]+)\/?['"][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const slug = m[1];
    const inner = m[2];
    const imgM = inner.match(/<img\b[^>]*src=['"]([^'"]+)['"]/i);
    const title = stripTags(inner);
    const cur = map.get(slug) || { source: SOURCE_ID, slug, title: '', cover: '' };
    if (imgM && !cur.cover) cur.cover = normalizeUrl(imgM[1], BASE_URL);
    if (title && title.length > 2 && !/^đọc/i.test(title) && !cur.title) cur.title = title;
    map.set(slug, cur);
  }

  const all = [...map.values()].filter((x) => x.title);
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
  const items = [];
  const seen = new Set();

  const blocks = html.split(/<div\b[^>]*class=['"]sr-item['"][^>]*>/i).slice(1);
  for (const block of blocks) {
    const hrefM = block.match(/href=['"]https?:\/\/truyenhh\.com\/truyen\/([a-z0-9-]+)\/?['"]/i);
    if (!hrefM) continue;
    const slug = hrefM[1];
    if (seen.has(slug)) continue;
    const imgM = block.match(/<img\b[^>]*src=['"]([^'"]+)['"]/i);
    const titleM = block.match(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/i)
      || block.match(/class=['"][^'"]*title[^'"]*['"][^>]*>([\s\S]*?)<\/a>/i);
    const title = stripTags(titleM?.[1]);
    if (!title) continue;
    seen.add(slug);
    items.push({
      source: SOURCE_ID,
      slug,
      title,
      cover: imgM ? normalizeUrl(imgM[1], BASE_URL) : '',
      author: stripTags(block.match(/<a\b[^>]*href=['"][^'"]*\/tac-gia\/[^'"]+['"][^>]*>([\s\S]*?)<\/a>/i)?.[1]),
    });
  }

  if (!items.length) {
    for (const c of extractCards(html)) {
      if (seen.has(c.slug)) continue;
      seen.add(c.slug);
      items.push(c);
    }
  }

  const hasNext = new RegExp(`/page/${page + 1}/?`).test(html);
  return { source: SOURCE_ID, heading, items, page, maxPage: hasNext ? page + 1 : page, hasNext };
}

export function parseChapterList(html, bookSlug) {
  const idx = html.indexOf('id="danh-sach-chuong"');
  const section = idx !== -1 ? html.slice(idx, idx + 45000) : html;

  const chapters = [];
  const seen = new Set();
  const re = new RegExp(
    `<a\\b[^>]*href=['"]https?:\\/\\/truyenhh\\.com\\/truyen\\/${bookSlug}\\/([^'"?#/]+)\\/?['"][^>]*>([\\s\\S]*?)<\\/a>`,
    'gi'
  );
  let m;
  while ((m = re.exec(section))) {
    const chapterSlug = m[1];
    const title = stripTags(m[2]);
    if (!title || seen.has(chapterSlug) || /^(đọc từ đầu|chương mới nhất)$/i.test(title)) continue;
    seen.add(chapterSlug);
    chapters.push({ bookSlug, chapterSlug, title });
  }

  let totalPages = 1;
  const pRe = /[?&]tc=(\d+)|data-page=['"](\d+)['"]/gi;
  let pm;
  while ((pm = pRe.exec(section))) {
    const p = Number.parseInt(pm[1] || pm[2], 10);
    if (p > totalPages && p <= 500) totalPages = p;
  }
  return { chapters, totalPages };
}

export function parseBookDetail(html, slug) {
  const title = stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
  const coverM = html.match(/class=['"][^'"]*(?:truyen-detail-cover|book-cover)[^'"]*['"][^>]*>[\s\S]*?<img\b[^>]*src=['"]([^'"]+)['"]/i)
    || html.match(/<meta\b[^>]*property=['"]og:image['"][^>]*content=['"]([^'"]+)['"]/i);
  const author = stripTags(html.match(/<a\b[^>]*href=['"][^'"]*\/tac-gia\/[^'"]+['"][^>]*>([\s\S]*?)<\/a>/i)?.[1]);
  const status = stripTags(html.match(/Tình trạng:\s*<a[^>]*>([\s\S]*?)<\/a>/i)?.[1]);
  const descM = html.match(/<meta\b[^>]*property=['"]og:description['"][^>]*content=['"]([^'"]*)['"]/i);

  const genres = [];
  const gSeen = new Set();
  const metaStart = html.indexOf('truyen-detail-meta');
  const metaSlice = metaStart !== -1 ? html.slice(metaStart, metaStart + 2500) : '';
  const gRe = /<a\b[^>]*href=['"][^'"]*\/the-loai\/([^'"?#/]+)\/?['"][^>]*>([\s\S]*?)<\/a>/gi;
  let gm;
  while ((gm = gRe.exec(metaSlice))) {
    const name = stripTags(gm[2]);
    if (!gm[1] || !name || gSeen.has(gm[1])) continue;
    gSeen.add(gm[1]);
    genres.push({ slug: gm[1], name });
  }

  const parsed = parseChapterList(html, slug);
  const firstM = html.match(new RegExp(`href=['"]https?:\\/\\/truyenhh\\.com\\/truyen\\/${slug}\\/(chuong-1[^'"?#/]*)\\/?['"]`, 'i'));
  const firstChapter = firstM
    ? { bookSlug: slug, chapterSlug: firstM[1], title: 'Chương 1' }
    : parsed.chapters[0] || null;

  return {
    source: SOURCE_ID,
    slug,
    bookId: slug,
    title,
    cover: coverM ? normalizeUrl(coverM[1], BASE_URL) : '',
    author,
    genres,
    chapterCount: Number.parseInt(html.match(/<span class=['"]count['"]>(\d+)\s*chương/i)?.[1] || '0', 10),
    status,
    description: decodeEntities(descM?.[1] || '').trim(),
    firstChapter,
    lastChapter: null,
    chapters: parsed.chapters,
    totalPages: parsed.totalPages,
  };
}

function extractRelLink(html, rel, bookSlug) {
  const m = html.match(new RegExp(`<link\\b[^>]*rel=['"]${rel}['"][^>]*href=['"]([^'"]+)['"]`, 'i'));
  if (!m) return null;
  const cm = m[1].match(new RegExp(`/truyen/${bookSlug}/([^'"?#/]+)/?$`, 'i'));
  return cm ? { bookSlug, chapterSlug: cm[1] } : null;
}

export function parseChapter(html, bookSlug, chapterSlug) {
  const title = stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
  const bookTitle = stripTags(
    html.match(new RegExp(`<a\\b[^>]*href=['"]https?:\\/\\/truyenhh\\.com\\/truyen\\/${bookSlug}\\/?['"][^>]*>([\\s\\S]*?)<\\/a>`, 'i'))?.[1]
  );

  const prev = extractRelLink(html, 'prev', bookSlug);
  const next = extractRelLink(html, 'next', bookSlug);

  let paragraphs = [];
  const startM = html.match(/<div\b[^>]*class=['"][^'"]*\bchuong-content\b[^'"]*['"][^>]*>/i);
  if (startM) {
    const start = startM.index + startM[0].length;
    const end = html.indexOf('</div>', start);
    paragraphs = cleanParagraphs(html.slice(start, end !== -1 ? end : start + 100000));
  }

  return {
    source: SOURCE_ID,
    bookSlug,
    chapterSlug,
    bookTitle,
    chapterTitle: title,
    prev,
    next,
    paragraphs,
  };
}

export async function getRanking(tab = 'views', range = 'all_time', page = 1) {
  const safePage = parsePage(page);
  const list = tab === 'nominated'
    ? await getList('the-loai', 'tien-hiep', safePage)
    : tab === 'comments'
      ? await getList('the-loai', 'huyen-huyen', safePage)
      : await getList('list', 'bang-xep-hang', safePage);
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
  const safeType = assertListType(type, ['list', 'the-loai']);
  const safeSlug = assertSlug(slug);
  const safePage = parsePage(page);
  const prefix = safeType === 'the-loai' ? `/the-loai/${safeSlug}` : `/${safeSlug}`;
  const path = safePage > 1 ? `${prefix}/page/${safePage}/` : `${prefix}/`;
  return parseBookList(await fetchText(`${BASE_URL}${path}`), safePage);
}

export async function searchBooks(q, page = 1) {
  const query = assertQuery(q);
  const safePage = parsePage(page);
  const path = safePage > 1
    ? `/page/${safePage}/?s=${encodeURIComponent(query)}`
    : `/?s=${encodeURIComponent(query)}`;
  return parseBookList(await fetchText(`${BASE_URL}${path}`), safePage);
}

export async function getBook(slug) {
  const safeSlug = assertSlug(slug, 'book slug');
  return parseBookDetail(await fetchText(`${BASE_URL}/truyen/${safeSlug}/`), safeSlug);
}

export async function getChapters(slug, page = 1) {
  const safeSlug = assertSlug(slug, 'book slug');
  const safePage = parsePage(page);
  const html = await fetchText(`${BASE_URL}/truyen/${safeSlug}/?tc=${safePage}`);
  return { source: SOURCE_ID, bookId: safeSlug, page: safePage, ...parseChapterList(html, safeSlug) };
}

export async function getChapter(bookSlug, chapterSlug) {
  const safeBook = assertSlug(bookSlug, 'book slug');
  const safeChapter = assertChapterSlug(chapterSlug);
  return parseChapter(await fetchText(`${BASE_URL}/truyen/${safeBook}/${safeChapter}/`), safeBook, safeChapter);
}
