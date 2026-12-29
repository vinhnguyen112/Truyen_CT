import { decodeEntities, stripTags } from '../html.js';
import {
  assertSlug,
  assertChapterSlug,
  assertListType,
  assertQuery,
  parsePage,
  unwrapNextImage,
  fetchText,
  stripNoiseHtml,
  cleanParagraphs,
} from '../http.js';

export const BASE_URL = 'https://truyenyy.online';
const SOURCE_ID = 'truyenyy';

export const meta = {
  id: SOURCE_ID,
  name: 'TruyenYY',
  tagline: 'Tiên hiệp & Convert',
  url: BASE_URL,
  hasRanking: true,
  hasChapterSearch: false,
  filters: [
    { type: 'list', slug: 'truyen-moi', name: 'Truyện Mới' },
    { type: 'list', slug: 'truyen-dich', name: 'Truyện Dịch' },
    { type: 'list', slug: 'truyen-full', name: 'Truyện Full' },
    { type: 'the-loai', slug: 'tien-hiep', name: 'Tiên Hiệp' },
    { type: 'the-loai', slug: 'huyen-huyen', name: 'Huyền Huyễn' },
    { type: 'the-loai', slug: 'tu-chan', name: 'Tu Chân' },
    { type: 'the-loai', slug: 'do-thi', name: 'Đô Thị' },
  ],
};

function extractBookCards(html) {
  const items = [];
  const seen = new Set();
  const re = /<a\b[^>]*href=['"]\/truyen\/([a-z0-9-]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const slug = m[1];
    if (seen.has(slug)) continue;
    const inner = m[2];
    const imgM = inner.match(/<img\b[^>]*src=['"]([^'"]+)['"]/i);
    const altM = inner.match(/<img\b[^>]*alt=['"]([^'"]+)['"]/i);
    const title = stripTags(inner).replace(/^Bìa truyện\s*/i, '').trim()
      || decodeEntities(altM?.[1] || '').replace(/^Bìa truyện\s*/i, '').trim();
    if (!title || title.length < 2) continue;
    seen.add(slug);
    items.push({
      source: SOURCE_ID,
      slug,
      title,
      cover: imgM ? unwrapNextImage(imgM[1], BASE_URL) : '',
    });
  }
  return items;
}

export function parseHome(html) {
  const withCover = [];
  const noCover = [];
  for (const item of extractBookCards(html)) {
    if (item.cover && withCover.length < 16) {
      withCover.push(item);
    } else if (noCover.length < 24) {
      noCover.push({
        source: SOURCE_ID,
        slug: item.slug,
        title: item.title,
        genres: [],
        chapterText: '',
        updatedAt: '',
      });
    }
  }
  return { source: SOURCE_ID, hot: withCover, updated: noCover, genres: [] };
}

export function parseBookList(html, page = 1) {
  const heading = stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
  const cards = extractBookCards(html);
  const coverMap = new Map(cards.filter((c) => c.cover).map((c) => [c.slug, c.cover]));

  const items = [];
  const seen = new Set();

  // Prefer JSON-LD ItemList for clean titles when present.
  const ldRe = /<script[^>]*type=['"]application\/ld\+json['"][^>]*>([\s\S]*?)<\/script>/gi;
  let lm;
  while ((lm = ldRe.exec(html))) {
    try {
      const json = JSON.parse(lm[1]);
      const list = Array.isArray(json?.itemListElement) ? json.itemListElement : [];
      for (const entry of list) {
        const url = entry?.url || '';
        const slugM = String(url).match(/\/truyen\/([a-z0-9-]+)\/?$/i);
        const title = decodeEntities(entry?.name || '').trim();
        if (!slugM || !title || seen.has(slugM[1])) continue;
        seen.add(slugM[1]);
        items.push({
          source: SOURCE_ID,
          slug: slugM[1],
          title,
          cover: coverMap.get(slugM[1]) || '',
        });
      }
    } catch {
      // ignore invalid JSON-LD
    }
  }

  for (const c of cards) {
    if (seen.has(c.slug)) continue;
    seen.add(c.slug);
    items.push(c);
  }

  const decoded = decodeEntities(html);
  const hasNext = new RegExp(`[?&]p=${page + 1}(?:["'&]|$)`).test(decoded)
    || /aria-label=['"]Trang sau['"]/i.test(html);

  let maxPage = hasNext ? page + 1 : page;
  const pageRe = /[?&]p=(\d+)/gi;
  let pm;
  while ((pm = pageRe.exec(decoded))) {
    const p = Number.parseInt(pm[1], 10);
    if (p > maxPage && p <= 500) maxPage = p;
  }

  return { source: SOURCE_ID, heading, items, page, maxPage, hasNext };
}

export function parseMucLuc(html, bookSlug) {
  const chapters = [];
  const seen = new Set();
  const safeRe = new RegExp(
    `<a\\b[^>]*href=['"]/truyen/${bookSlug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/([^'"?#/]+)['"][^>]*>([\\s\\S]*?)<\\/a>`,
    'gi'
  );
  let m;
  while ((m = safeRe.exec(html))) {
    const chapterSlug = m[1];
    if (chapterSlug === 'muc-luc' || chapterSlug === 'chuong-moi-nhat' || seen.has(chapterSlug)) continue;
    const rawTitle = stripTags(m[2]).replace(/\s+\d{1,2}\/\d{1,2}\/\d{4}$/, '').trim();
    if (!rawTitle) continue;
    seen.add(chapterSlug);
    chapters.push({ bookSlug, chapterSlug, title: rawTitle });
  }

  let totalPages = 1;
  const decoded = decodeEntities(html);
  const pRe = /\/muc-luc\?p=(\d+)/gi;
  let pm;
  while ((pm = pRe.exec(decoded))) {
    const p = Number.parseInt(pm[1], 10);
    if (p > totalPages && p <= 500) totalPages = p;
  }
  return { chapters, totalPages };
}

export function parseBookDetail(html, mucLucHtml, slug) {
  const title = stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
  const coverM = html.match(/<img\b[^>]*alt=['"][^'"]*Bìa truyện[^'"]*['"][^>]*src=['"]([^'"]+)['"]/i)
    || html.match(/<img\b[^>]*src=['"]([^'"]*(?:ttyapi|cover)[^'"]*)['"]/i);
  const authorM = html.match(/<a\b[^>]*href=['"]\/tac-gia\/[^'"]+['"][^>]*>([\s\S]*?)<\/a>/i);

  const genres = [];
  const gSeen = new Set();
  const gRe = /<a\b[^>]*href=['"]\/the-loai\/([^'"?#/]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
  let gm;
  while ((gm = gRe.exec(html))) {
    const gSlug = gm[1];
    const name = stripTags(gm[2]);
    if (!gSlug || !name || gSeen.has(gSlug)) continue;
    gSeen.add(gSlug);
    genres.push({ slug: gSlug, name });
    if (genres.length >= 12) break;
  }

  const descM = html.match(/<meta\b[^>]*name=['"]description['"][^>]*content=['"]([^'"]*)['"]/i);
  const ml = mucLucHtml ? parseMucLuc(mucLucHtml, slug) : { chapters: [], totalPages: 1 };
  const firstChapM = html.match(new RegExp(`href=['"]/truyen/${slug}/(chuong-1[^'"?#/]*)['"]`, 'i'));
  const firstChapter = ml.chapters[0]
    || (firstChapM ? { bookSlug: slug, chapterSlug: firstChapM[1], title: 'Chương 1' } : null);

  return {
    source: SOURCE_ID,
    slug,
    bookId: slug,
    title,
    cover: coverM ? unwrapNextImage(coverM[1], BASE_URL) : '',
    author: stripTags(authorM?.[1]),
    genres,
    chapterCount: 0,
    status: '',
    description: decodeEntities(descM?.[1] || '').trim(),
    firstChapter,
    lastChapter: null,
    chapters: ml.chapters,
    totalPages: ml.totalPages,
  };
}

export function parseChapter(html, bookSlug, chapterSlug) {
  const chapterTitle = stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
  const bookRe = new RegExp(`<a\\b[^>]*href=['"]/truyen/${bookSlug}['"][^>]*>([\\s\\S]*?)<\\/a>`, 'i');
  const bookTitle = stripTags(html.match(bookRe)?.[1]);

  let prev = null;
  let next = null;
  const navRe = /<a\b[^>]*href=['"]\/truyen\/([^'"/]+)\/([^'"?#/]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
  let nm;
  while ((nm = navRe.exec(html))) {
    const label = stripTags(nm[3]);
    if (nm[1] !== bookSlug || nm[2] === chapterSlug || nm[2] === 'muc-luc') continue;
    if (!prev && /Chương trước/i.test(label)) prev = { bookSlug: nm[1], chapterSlug: nm[2] };
    if (!next && /Chương sau/i.test(label)) next = { bookSlug: nm[1], chapterSlug: nm[2] };
  }

  let paragraphs = [];
  const startM = html.match(/<div\b[^>]*class=['"][^'"]*\breader-text\b[^'"]*['"][^>]*>/i);
  if (startM) {
    const start = startM.index + startM[0].length;
    const endDiv = html.indexOf('</div>', start);
    const body = html.slice(start, endDiv !== -1 ? endDiv : start + 120000);

    // TruyenYY shuffles <p> visually using CSS flexbox `style="order:N"`.
    const pRe = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
    const ordered = [];
    let hasOrder = false;
    let pm;
    let idx = 0;
    while ((pm = pRe.exec(body))) {
      const ordM = pm[1].match(/order\s*:\s*(\d+)/i);
      if (ordM) hasOrder = true;
      const text = stripTags(stripNoiseHtml(pm[2]));
      if (!text || /truyện đăng tại truyenyy|vui lòng không sao chép/i.test(text)) continue;
      ordered.push({ order: ordM ? Number.parseInt(ordM[1], 10) : idx, idx, text });
      idx++;
    }

    if (ordered.length > 0) {
      if (hasOrder) ordered.sort((a, b) => a.order - b.order || a.idx - b.idx);
      paragraphs = ordered.map((x) => x.text);
    } else {
      paragraphs = cleanParagraphs(body);
    }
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
  const slug = tab === 'nominated' ? 'truyen-dich' : tab === 'comments' ? 'truyen-full' : 'truyen-moi';
  const list = await getList('list', slug, safePage);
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
  const qs = safePage > 1 ? `?p=${safePage}` : '';
  const path = safeType === 'list' ? `/${safeSlug}${qs}` : `/the-loai/${safeSlug}${qs}`;
  return parseBookList(await fetchText(`${BASE_URL}${path}`), safePage);
}

export async function searchBooks(q, page = 1) {
  const query = assertQuery(q);
  const safePage = parsePage(page);
  const params = new URLSearchParams({ q: query });
  if (safePage > 1) params.set('p', String(safePage));
  return parseBookList(await fetchText(`${BASE_URL}/tim-kiem?${params.toString()}`), safePage);
}

export async function getBook(slug) {
  const safeSlug = assertSlug(slug, 'book slug');
  const [bookHtml, mucLucHtml] = await Promise.all([
    fetchText(`${BASE_URL}/truyen/${safeSlug}`),
    fetchText(`${BASE_URL}/truyen/${safeSlug}/muc-luc?p=1`).catch(() => ''),
  ]);
  return parseBookDetail(bookHtml, mucLucHtml, safeSlug);
}

export async function getChapters(slug, page = 1) {
  const safeSlug = assertSlug(slug, 'book slug');
  const safePage = parsePage(page);
  const html = await fetchText(`${BASE_URL}/truyen/${safeSlug}/muc-luc?p=${safePage}`);
  const parsed = parseMucLuc(html, safeSlug);
  return { source: SOURCE_ID, bookId: safeSlug, page: safePage, ...parsed };
}

export async function getChapter(bookSlug, chapterSlug) {
  const safeBook = assertSlug(bookSlug, 'book slug');
  const safeChapter = assertChapterSlug(chapterSlug);
  return parseChapter(await fetchText(`${BASE_URL}/truyen/${safeBook}/${safeChapter}`), safeBook, safeChapter);
}
