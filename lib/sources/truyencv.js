import { stripTags, cleanSlug } from '../html.js';
import {
  HEADERS,
  assertSlug,
  assertChapterSlug,
  assertNumericId,
  assertListType,
  assertQuery,
  parsePage,
  fetchJson,
  cleanParagraphs,
  ValidationError,
} from '../http.js';

export const BASE_URL = 'https://truyencv.io';
const SOURCE_ID = 'truyencv';
const VALID_TABS = new Set(['views', 'nominated', 'comments']);
const VALID_RANGES = new Set(['all_time', 'month', 'week', 'day']);

export const meta = {
  id: SOURCE_ID,
  name: 'TruyenCV',
  tagline: 'Nguồn chính, bảng xếp hạng chuẩn',
  url: BASE_URL,
  hasRanking: true,
  hasChapterSearch: true,
  filters: [
    { type: 'the-loai', slug: '72', name: 'Huyền Huyễn' },
    { type: 'the-loai', slug: '16', name: 'Tiên Hiệp' },
    { type: 'the-loai', slug: '57', name: 'Hệ Thống' },
    { type: 'the-loai', slug: '23', name: 'Đô Thị' },
    { type: 'the-loai', slug: '34', name: 'Xuyên Không' },
    { type: 'the-loai', slug: '972', name: 'Convert' },
    { type: 'the-loai', slug: '19', name: 'Ngôn Tình' },
    { type: 'the-loai', slug: '792', name: 'Đồng Nhân' },
    { type: 'the-loai', slug: '134', name: 'Dị Năng' },
    { type: 'the-loai', slug: '639', name: 'Đề Cử' },
  ],
};

function formatDate(raw) {
  if (!raw) return '';
  return String(raw).slice(0, 10);
}

export function mapMangaItem(m) {
  const terms = (m?._embedded?.['wp:term'] || []).flat();
  const authorTerm = terms.find((t) => t?.taxonomy === 'author_tax');
  const genres = terms
    .filter((t) => t?.taxonomy === 'genre' && t?.name)
    .map((t) => ({ slug: String(t.id), name: stripTags(t.name) }));

  return {
    source: SOURCE_ID,
    bookId: String(m.id),
    slug: m.slug,
    title: stripTags(m.title?.rendered || ''),
    cover: m?._embedded?.['wp:featuredmedia']?.[0]?.source_url || '',
    author: authorTerm ? stripTags(authorTerm.name) : '',
    genres,
    updatedAt: formatDate(m.modified || m.date),
  };
}

export function mapRankingItem(r) {
  return {
    source: SOURCE_ID,
    bookId: String(r.id),
    rank: r.rank || 0,
    slug: r.slug,
    title: stripTags(r.title || ''),
    cover: r.cover || '',
    author: stripTags(r.author || ''),
    genres: (r.genres || []).map((name) => ({ slug: '', name: stripTags(name) })),
    views: Number(r.views || 0),
    comments: Number(r.comments || 0),
  };
}

export function mapChapterItem(c, bookSlug) {
  return {
    bookSlug,
    chapterSlug: String(c.id),
    number: c.number,
    title: stripTags(c.title || ''),
    createdAt: formatDate(c.created_at),
    locked: Boolean(c.lock_type && c.lock_type !== 'none'),
  };
}

export function parseChapterPayload(chap, adj, bookSlug, bookTitle = '') {
  const chapterTitle = stripTags(chap?.title || '');
  let paragraphs = cleanParagraphs(chap?.content || '');
  // Drop leading duplicate heading paragraph if identical to chapter title.
  if (paragraphs.length > 0 && chapterTitle && paragraphs[0].toLowerCase() === chapterTitle.toLowerCase()) {
    paragraphs = paragraphs.slice(1);
  }

  return {
    source: SOURCE_ID,
    bookSlug,
    chapterSlug: String(chap?.id || ''),
    bookTitle: stripTags(bookTitle),
    chapterTitle,
    number: chap?.number,
    prev: adj?.prev?.id ? { bookSlug, chapterSlug: String(adj.prev.id) } : null,
    next: adj?.next?.id ? { bookSlug, chapterSlug: String(adj.next.id) } : null,
    paragraphs,
  };
}

async function fetchJsonWithHeaders(url) {
  let res;
  try {
    res = await fetch(url, {
      headers: { ...HEADERS, Accept: 'application/json,text/plain,*/*' },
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
  return {
    data: await res.json(),
    totalPages: Number.parseInt(res.headers.get('x-wp-totalpages') || '1', 10) || 1,
  };
}

export async function getHome() {
  const [hotRes, monthRes, updRes] = await Promise.all([
    fetchJson(`${BASE_URL}/wp-json/initmanga/v1/ranking?range=all_time&tab=views&page=1&limit=12`),
    fetchJson(`${BASE_URL}/wp-json/initmanga/v1/ranking?range=month&tab=views&page=1&limit=6`).catch(() => ({ items: [] })),
    fetchJson(`${BASE_URL}/wp-json/wp/v2/manga?per_page=20&page=1&orderby=modified&order=desc&_embed`),
  ]);

  const hot = (hotRes?.items || []).map(mapRankingItem);
  const rankingMonth = (monthRes?.items || []).map(mapRankingItem);
  const updated = (Array.isArray(updRes) ? updRes : []).map((m) => {
    const item = mapMangaItem(m);
    return {
      source: SOURCE_ID,
      slug: item.slug,
      title: item.title,
      cover: item.cover,
      author: item.author,
      genres: item.genres.slice(0, 3),
      chapterText: item.updatedAt,
      updatedAt: item.updatedAt,
    };
  });

  return { source: SOURCE_ID, hot, rankingMonth, updated, genres: meta.filters };
}

export async function getRanking(tab = 'views', range = 'all_time', page = 1) {
  const safeTab = VALID_TABS.has(tab) ? tab : 'views';
  const safeRange = VALID_RANGES.has(range) ? range : 'all_time';
  const safePage = parsePage(page);
  const data = await fetchJson(
    `${BASE_URL}/wp-json/initmanga/v1/ranking?range=${safeRange}&tab=${safeTab}&page=${safePage}&limit=20`
  );
  const maxPage = Math.max(1, Number(data?.max_pages || 1));
  return {
    source: SOURCE_ID,
    tab: safeTab,
    range: safeRange,
    page: safePage,
    maxPage,
    hasNext: safePage < maxPage,
    items: (data?.items || []).map(mapRankingItem),
  };
}

export async function getList(type, slug, page = 1) {
  assertListType(type, ['the-loai']);
  const safeGenreId = assertNumericId(slug, 'genre id');
  const safePage = parsePage(page);
  const { data, totalPages } = await fetchJsonWithHeaders(
    `${BASE_URL}/wp-json/wp/v2/manga?genre=${safeGenreId}&per_page=20&page=${safePage}&orderby=modified&order=desc&_embed`
  );
  const genreName = meta.filters.find((f) => f.slug === safeGenreId)?.name || 'Thể loại';
  return {
    source: SOURCE_ID,
    heading: genreName,
    items: (Array.isArray(data) ? data : []).map(mapMangaItem),
    page: safePage,
    maxPage: totalPages,
    hasNext: safePage < totalPages,
  };
}

export async function searchBooks(q, page = 1) {
  const query = assertQuery(q);
  const safePage = parsePage(page);

  if (safePage === 1) {
    try {
      const live = await fetchJson(`${BASE_URL}/wp-json/initlise/v1/search?term=${encodeURIComponent(query)}`);
      const items = (Array.isArray(live) ? live : [])
        .filter((x) => x?.post_type === 'manga' && x?.url)
        .map((x) => {
          const rawPath = cleanSlug(x.url);
          const slug = rawPath.split('/').filter(Boolean).pop() || '';
          return {
            source: SOURCE_ID,
            bookId: String(x.id || ''),
            slug,
            title: stripTags(x.title || ''),
            cover: x.thumb || '',
          };
        })
        .filter((x) => x.slug && x.title);

      if (items.length > 0) {
        return {
          source: SOURCE_ID,
          heading: `Tìm kiếm: ${query}`,
          items,
          page: 1,
          maxPage: 1,
          hasNext: false,
        };
      }
    } catch {
      // Fallback to wp/v2 search below
    }
  }

  const { data, totalPages } = await fetchJsonWithHeaders(
    `${BASE_URL}/wp-json/wp/v2/manga?search=${encodeURIComponent(query)}&per_page=20&page=${safePage}&_embed`
  );
  return {
    source: SOURCE_ID,
    heading: `Tìm kiếm: ${query}`,
    items: (Array.isArray(data) ? data : []).map(mapMangaItem),
    page: safePage,
    maxPage: totalPages,
    hasNext: safePage < totalPages,
  };
}

export async function getBook(slug) {
  const safeSlug = assertSlug(slug, 'book slug');
  const arr = await fetchJson(`${BASE_URL}/wp-json/wp/v2/manga?slug=${encodeURIComponent(safeSlug)}&_embed`);
  const manga = Array.isArray(arr) ? arr[0] : null;
  if (!manga) throw new ValidationError('Không tìm thấy truyện');

  const mapped = mapMangaItem(manga);
  const chapPage1 = await fetchJson(
    `${BASE_URL}/wp-json/initmanga/v1/chapters?manga_id=${manga.id}&paged=1&per_page=50`
  );
  const totalPages = Math.max(1, Number(chapPage1?.total_pages || 1));
  const chapters = (chapPage1?.items || []).map((c) => mapChapterItem(c, safeSlug));

  // Chapter list is newest-first; grab the oldest item on the last page for Chương 1.
  let firstChapter = chapters.length ? chapters[chapters.length - 1] : null;
  if (totalPages > 1) {
    try {
      const lastPage = await fetchJson(
        `${BASE_URL}/wp-json/initmanga/v1/chapters?manga_id=${manga.id}&paged=${totalPages}&per_page=50`
      );
      const lastItems = (lastPage?.items || []).map((c) => mapChapterItem(c, safeSlug));
      if (lastItems.length) firstChapter = lastItems[lastItems.length - 1];
    } catch {
      // Keep fallback
    }
  }

  return {
    ...mapped,
    chapterCount: firstChapter && chapters[0]?.number ? Math.max(chapters[0].number, 0) : 0,
    status: '',
    description: cleanParagraphs(manga.content?.rendered || '').join('\n\n'),
    firstChapter,
    lastChapter: chapters[0] || null,
    chapters,
    totalPages,
  };
}

export async function getChapters(bookId, page = 1, bookSlug = '') {
  const safeBid = assertNumericId(bookId, 'book id');
  const safePage = parsePage(page);
  const data = await fetchJson(
    `${BASE_URL}/wp-json/initmanga/v1/chapters?manga_id=${safeBid}&paged=${safePage}&per_page=50`
  );
  return {
    source: SOURCE_ID,
    bookId: safeBid,
    page: safePage,
    totalPages: Math.max(1, Number(data?.total_pages || 1)),
    chapters: (data?.items || []).map((c) => mapChapterItem(c, bookSlug)),
  };
}

export function parseSearchChaptersHtml(html, bookSlug) {
  const chapters = [];
  const seen = new Set();
  const blocks = String(html || '').split(/class=['"]chapter-item['"]/i).slice(1);
  for (const block of blocks) {
    const hrefM = block.match(/href=['"]([^'"]+)['"]/i);
    const titleM = block.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
    const timeM = block.match(/<time[^>]*datetime=['"]([^'"]+)['"]/i);
    const title = stripTags(titleM?.[1] || '');
    const seg = cleanSlug(hrefM?.[1] || '').split('/').filter(Boolean).pop() || '';
    if (!seg || !title || seen.has(seg)) continue;
    seen.add(seg);
    const numM = seg.match(/^chuong-(\d+)$/i);
    chapters.push({
      bookSlug,
      chapterSlug: seg,
      number: numM ? Number.parseInt(numM[1], 10) : undefined,
      title,
      createdAt: formatDate(timeM?.[1] || ''),
      locked: /chapter-lock/i.test(block),
    });
  }
  return chapters;
}

export async function searchChapters(bookId, q, page = 1, bookSlug = '') {
  const safeBid = assertNumericId(bookId, 'book id');
  const query = assertQuery(q);
  const safePage = parsePage(page);
  const data = await fetchJson(
    `${BASE_URL}/wp-json/initmanga/v1/search-chapters?manga_id=${safeBid}&keyword=${encodeURIComponent(query)}&paged=${safePage}&per_page=30`
  );
  const chapters = Array.isArray(data?.items)
    ? data.items.map((c) => mapChapterItem(c, bookSlug))
    : parseSearchChaptersHtml(data?.html || '', bookSlug);
  const total = Number(data?.total || chapters.length);
  return {
    source: SOURCE_ID,
    bookId: safeBid,
    page: safePage,
    totalPages: Math.max(1, Number(data?.total_pages || Math.ceil(total / 30))),
    chapters,
  };
}

async function resolveChapterIdByNumber(bookSlug, num) {
  const arr = await fetchJson(`${BASE_URL}/wp-json/wp/v2/manga?slug=${encodeURIComponent(bookSlug)}`);
  const manga = Array.isArray(arr) ? arr[0] : null;
  if (!manga?.id) throw new ValidationError('Không tìm thấy truyện');
  if (num > 1) {
    const adj = await fetchJson(`${BASE_URL}/wp-json/initmanga/v1/adjacent-chapters?manga_id=${manga.id}&number=${num - 1}`);
    if (adj?.next?.id) return String(adj.next.id);
  }
  const adj = await fetchJson(`${BASE_URL}/wp-json/initmanga/v1/adjacent-chapters?manga_id=${manga.id}&number=${num + 1}`);
  if (adj?.prev?.id) return String(adj.prev.id);
  throw new ValidationError('Không tìm thấy chương');
}

export async function getChapter(bookSlug, chapterIdOrSlug) {
  const safeBook = assertSlug(bookSlug, 'book slug');
  const rawChap = assertChapterSlug(chapterIdOrSlug);
  let chapterId = rawChap;
  if (!/^\d+$/.test(rawChap)) {
    const numM = rawChap.match(/^chuong-(\d+)$/i);
    if (!numM) throw new ValidationError('Invalid chapter id');
    chapterId = await resolveChapterIdByNumber(safeBook, Number.parseInt(numM[1], 10));
  }
  const chap = await fetchJson(`${BASE_URL}/wp-json/initmanga/v1/chapter/${chapterId}`);

  const [adj, manga] = await Promise.all([
    chap?.manga_id && chap?.number != null
      ? fetchJson(`${BASE_URL}/wp-json/initmanga/v1/adjacent-chapters?manga_id=${chap.manga_id}&number=${chap.number}`).catch(() => null)
      : Promise.resolve(null),
    chap?.manga_id
      ? fetchJson(`${BASE_URL}/wp-json/wp/v2/manga/${chap.manga_id}`).catch(() => null)
      : Promise.resolve(null),
  ]);

  return parseChapterPayload(chap, adj, safeBook, manga?.title?.rendered || '');
}
