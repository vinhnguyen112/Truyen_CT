import { decodeEntities, stripTags, normalizeUrl, cleanSlug } from '../html.js';
import {
  assertSlug,
  assertChapterSlug,
  assertNumericId,
  assertListType,
  assertQuery,
  parsePage,
  fetchText,
  fetchJson,
  cleanParagraphs,
} from '../http.js';

export const BASE_URL = 'https://metruyenchu.com.vn';
const SOURCE_ID = 'metruyenchu';

export const meta = {
  id: SOURCE_ID,
  name: 'MeTruyenChu',
  url: BASE_URL,
  filters: [
    { type: 'danh-sach', slug: 'truyen-hot', name: 'Truyện Hot' },
    { type: 'danh-sach', slug: 'truyen-full', name: 'Truyện Full' },
    { type: 'the-loai', slug: 'tien-hiep', name: 'Tiên Hiệp' },
    { type: 'the-loai', slug: 'huyen-huyen', name: 'Huyền Huyễn' },
    { type: 'the-loai', slug: 'do-thi', name: 'Đô Thị' },
    { type: 'the-loai', slug: 'ngon-tinh', name: 'Ngôn Tình' },
    { type: 'the-loai', slug: 'he-thong', name: 'Hệ Thống' },
  ],
};

function splitChapterPath(href) {
  const path = cleanSlug(href);
  const idx = path.indexOf('/');
  if (idx === -1) return null;
  const bookSlug = path.slice(0, idx);
  const chapterSlug = path.slice(idx + 1);
  if (!bookSlug || !chapterSlug || chapterSlug.includes('/')) return null;
  return { bookSlug, chapterSlug, path: `/${bookSlug}/${chapterSlug}` };
}

function parseGenreLinks(html) {
  const genres = [];
  const seen = new Set();
  const re = /<a\b[^>]*href=['"]\/the-loai\/([^'"?#/]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const slug = m[1].trim();
    const name = stripTags(m[2]);
    if (!slug || !name || seen.has(slug)) continue;
    seen.add(slug);
    genres.push({ slug, name });
  }
  return genres;
}

export function parseHome(html) {
  const hot = [];
  const slideStart = html.search(/<div[^>]*id=['"]slide['"][^>]*>/i);
  if (slideStart !== -1) {
    const mainIdx = html.indexOf('class="main-wrapper"', slideStart);
    const slideBlock = html.slice(slideStart, mainIdx !== -1 ? mainIdx : slideStart + 16000);
    const itemRe = /<div\b[^>]*class=['"][^'"]*\bitem\b[^'"]*['"][^>]*>([\s\S]*?)<\/div>\s*<\/a>\s*<\/div>/gi;
    let m;
    while ((m = itemRe.exec(slideBlock))) {
      const chunk = m[1];
      const hrefM = chunk.match(/<a\b[^>]*href=['"]([^'"]+)['"]/i);
      const imgM = chunk.match(/<img\b[^>]*src=['"]([^'"]+)['"]/i);
      const titleM = chunk.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
      const slug = cleanSlug(hrefM?.[1]);
      const title = stripTags(titleM?.[1]);
      if (slug && title) {
        hot.push({
          source: SOURCE_ID,
          slug,
          title,
          cover: normalizeUrl(imgM?.[1], BASE_URL),
        });
      }
    }
  }

  const updated = [];
  const updateChunks = html.split(/<div\b[^>]*class=['"][^'"]*\bitemupdate\b[^'"]*['"][^>]*>/i).slice(1);
  for (const raw of updateChunks) {
    const blockEnd = raw.indexOf('</div>\n                        <div class="itemupdate"');
    const block = blockEnd !== -1 ? raw.slice(0, blockEnd) : raw.slice(0, 2500);
    const nameM = block.match(/<div\b[^>]*class=['"]iname['"][^>]*>[\s\S]*?<a\b[^>]*href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/i);
    if (!nameM) continue;
    const slug = cleanSlug(nameM[1]);
    const title = stripTags(nameM[2]);
    if (!slug || !title) continue;

    const cateM = block.match(/<div\b[^>]*class=['"]icate['"][^>]*>([\s\S]*?)<\/div>/i);
    const genres = cateM ? parseGenreLinks(cateM[1]) : [];
    const chapM = block.match(/<div\b[^>]*class=['"]ichapter['"][^>]*>[\s\S]*?<a\b[^>]*href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/i);
    const updM = block.match(/<div\b[^>]*class=['"]iupdated['"][^>]*>([\s\S]*?)<\/div>/i);

    updated.push({
      source: SOURCE_ID,
      slug,
      title,
      genres,
      chapterText: stripTags(chapM?.[2]),
      updatedAt: stripTags(updM?.[1]),
    });
  }

  return { source: SOURCE_ID, hot, updated, genres: parseGenreLinks(html) };
}

export function parseBookList(html, page = 1) {
  const headingM = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const heading = stripTags(headingM?.[1]);

  const items = [];
  const listStart = html.search(/<div\b[^>]*class=['"][^'"]*\btruyen-list\b[^'"]*['"][^>]*>/i);
  if (listStart !== -1) {
    const pagerIdx = html.indexOf('class="phan-trang"', listStart);
    const sidebarIdx = html.indexOf('class="listRightCol', listStart);
    let endIdx = html.length;
    if (pagerIdx !== -1 && pagerIdx < endIdx) endIdx = pagerIdx;
    if (sidebarIdx !== -1 && sidebarIdx < endIdx) endIdx = sidebarIdx;
    const listHtml = html.slice(listStart, endIdx);

    const blocks = listHtml.split(/<div\b[^>]*class=['"]item['"][^>]*>/i).slice(1);
    for (const block of blocks) {
      const h3M = block.match(/<h3[^>]*>[\s\S]*?<a\b[^>]*href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>([\s\S]*?)<\/h3>/i);
      if (!h3M) continue;
      const slug = cleanSlug(h3M[1]);
      const title = stripTags(h3M[2]);
      if (!slug || !title) continue;

      const isFull = /status-full/i.test(h3M[3] || '');
      const imgM = block.match(/<img\b[^>]*src=['"]([^'"]+)['"]/i);
      const authorM = block.match(/Tác giả\s*:\s*<\/span>[\s\S]*?<a\b[^>]*>([\s\S]*?)<\/a>/i);
      const chaptersM = block.match(/Số chương\s*:\s*<\/span>\s*([^<\n]+)/i);
      const genreLineM = block.match(/Thể loại\s*:\s*<\/span>([\s\S]*?)<\/p>/i);

      items.push({
        source: SOURCE_ID,
        slug,
        title,
        cover: normalizeUrl(imgM?.[1], BASE_URL),
        author: stripTags(authorM?.[1]),
        genres: genreLineM ? parseGenreLinks(genreLineM[1]) : [],
        chapters: stripTags(chaptersM?.[1]),
        isFull,
      });
    }
  }

  let maxPage = page;
  let hasNext = false;
  const pagerM = html.match(/<div\b[^>]*class=['"]phan-trang['"][^>]*>([\s\S]*?)<\/div>/i);
  if (pagerM) {
    const pagerHtml = decodeEntities(pagerM[1]);
    const pageRe = /[?&]page=(\d+)/gi;
    let m;
    while ((m = pageRe.exec(pagerHtml))) {
      const p = Number.parseInt(m[1], 10);
      if (p > maxPage) maxPage = p;
      if (p > page) hasNext = true;
    }
  }

  return { source: SOURCE_ID, heading, items, page, maxPage, hasNext };
}

export function parseChapterListHtml(html) {
  const chapters = [];
  const liRe = /<li[^>]*>\s*<a\b[^>]*href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>\s*<\/li>/gi;
  let m;
  while ((m = liRe.exec(html))) {
    const parts = splitChapterPath(m[1]);
    const title = stripTags(m[2]);
    if (!parts || !title) continue;
    chapters.push({
      bookSlug: parts.bookSlug,
      chapterSlug: parts.chapterSlug,
      title,
    });
  }

  let totalPages = 1;
  const pagingIdx = html.search(/class=['"]paging['"]/i);
  if (pagingIdx !== -1) {
    const pagingHtml = html.slice(pagingIdx);
    const fnRe = /page\(\s*\d+\s*,\s*(\d+)\s*\)/gi;
    let pm;
    while ((pm = fnRe.exec(pagingHtml))) {
      const p = Number.parseInt(pm[1], 10);
      if (p > totalPages) totalPages = p;
    }
  }

  return { chapters, totalPages };
}

function cleanDescription(html) {
  if (!html) return '';
  const text = decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, '')
  );
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line && !/^-{3,}$/.test(line) && !/uukanshu\.com/i.test(line))
    .join('\n\n')
    .replace(/https?:\/\/(www\.)?uukanshu\.com\/?/gi, '')
    .replace(/www\.uukanshu\.com/gi, '')
    .trim();
}

export function parseBookDetail(html, slug) {
  const bidM = html.match(/name=['"]bid['"]\s+value=['"](\d+)['"]/i)
    || html.match(/\brid\s*=\s*['"](\d+)['"]/i);
  const bookId = bidM ? bidM[1] : '';

  const titleM = html.match(/<h1[^>]*itemprop=['"]name['"][^>]*>([\s\S]*?)<\/h1>/i)
    || html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const title = stripTags(titleM?.[1]);

  const coverM = html.match(/class=['"]book-info-pic['"][^>]*>[\s\S]*?<img\b[^>]*src=['"]([^'"]+)['"]/i);
  const authorM = html.match(/<a\b[^>]*itemprop=['"]author['"][^>]*>([\s\S]*?)<\/a>/i);
  const genreLiM = html.match(/<li\b[^>]*class=['"][^'"]*li--genres[^'"]*['"][^>]*>([\s\S]*?)<\/li>/i);
  const countM = html.match(/Số chương\s*:\s*<\/b>\s*(\d+)/i);
  const statusM = html.match(/class=['"][^'"]*\blabel-status\b[^'"]*['"][^>]*>([\s\S]*?)<\/span>/i);
  const descM = html.match(/itemprop=['"]description['"][^>]*>([\s\S]*?)<\/div>/i);

  let firstChapter = null;
  let lastChapter = null;
  const lstBtnM = html.match(/class=['"][^'"]*\blstbtn\b[^'"]*['"][^>]*>([\s\S]*?)<\/div>\s*<div class=['"]form-alert/i);
  if (lstBtnM) {
    const aRe = /<a\b[^>]*href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
    let am;
    while ((am = aRe.exec(lstBtnM[1]))) {
      const parts = splitChapterPath(am[1]);
      if (!parts) continue;
      const item = { bookSlug: parts.bookSlug, chapterSlug: parts.chapterSlug, title: stripTags(am[2]) };
      if (!firstChapter) firstChapter = item;
      lastChapter = item;
    }
  }

  let chapters = [];
  let totalPages = 1;
  const chapListStart = html.search(/<div\b[^>]*id=['"]chapter-list['"][^>]*>/i);
  if (chapListStart !== -1) {
    const chapEnd = html.indexOf('<div class="loading-div"', chapListStart);
    const chapListHtml = html.slice(chapListStart, chapEnd !== -1 ? chapEnd : chapListStart + 40000);
    const parsed = parseChapterListHtml(chapListHtml);
    chapters = parsed.chapters;
    totalPages = parsed.totalPages;
  }

  if (!firstChapter && chapters.length > 0) firstChapter = chapters[0];

  return {
    source: SOURCE_ID,
    slug,
    bookId,
    title,
    cover: normalizeUrl(coverM?.[1], BASE_URL),
    author: stripTags(authorM?.[1]),
    genres: genreLiM ? parseGenreLinks(genreLiM[1]) : [],
    chapterCount: countM ? Number.parseInt(countM[1], 10) : 0,
    status: stripTags(statusM?.[1]),
    description: cleanDescription(descM?.[1] || ''),
    firstChapter,
    lastChapter,
    chapters,
    totalPages,
  };
}

function parseNavLink(controlHtml, className, currentPath) {
  const re = new RegExp(`<a\\b([^>]*class=['"][^'"]*\\b${className}\\b[^'"]*['"][^>]*)>`, 'i');
  const m = controlHtml.match(re);
  if (!m || /\bdisabled\b/i.test(m[1])) return null;
  const hrefM = m[1].match(/href=['"]([^'"]+)['"]/i);
  const href = hrefM?.[1]?.trim() || '';
  if (!href || href === '#' || /^javascript:/i.test(href)) return null;
  const parts = splitChapterPath(href);
  if (!parts || parts.path === currentPath) return null;
  return { bookSlug: parts.bookSlug, chapterSlug: parts.chapterSlug };
}

export function parseChapter(html, bookSlug, chapterSlug) {
  const currentPath = `/${bookSlug}/${chapterSlug}`;
  const bookM = html.match(/class=['"]current-book['"][^>]*>[\s\S]*?<a\b[^>]*>([\s\S]*?)<\/a>/i);
  const chapM = html.match(/class=['"]current-chapter['"][^>]*>([\s\S]*?)<\/h2>/i);

  let prev = null;
  let next = null;
  const ctrlM = html.match(/<div\b[^>]*class=['"]chapter_control['"][^>]*>([\s\S]*?)<\/div>/i);
  if (ctrlM) {
    prev = parseNavLink(ctrlM[1], 'back', currentPath);
    next = parseNavLink(ctrlM[1], 'next', currentPath);
  }
  if (!prev) {
    const pm = html.match(/\bprevChap\s*=\s*['"]([^'"]+)['"]/i);
    const parts = splitChapterPath(pm?.[1]);
    if (parts && parts.path !== currentPath) prev = { bookSlug: parts.bookSlug, chapterSlug: parts.chapterSlug };
  }
  if (!next) {
    const nm = html.match(/\bnextChap\s*=\s*['"]([^'"]+)['"]/i);
    const parts = splitChapterPath(nm?.[1]);
    if (parts && parts.path !== currentPath) next = { bookSlug: parts.bookSlug, chapterSlug: parts.chapterSlug };
  }

  const contentStartMatch = html.match(/<div\b[^>]*class=['"]truyen['"][^>]*>/i);
  let paragraphs = [];
  if (contentStartMatch) {
    const start = contentStartMatch.index + contentStartMatch[0].length;
    let end = html.indexOf('<div class="chapter_wrap', start);
    if (end === -1) end = html.indexOf("class='chapter_wrap", start);
    if (end === -1) end = html.indexOf('</div>', start);
    paragraphs = cleanParagraphs(html.slice(start, end !== -1 ? end : start + 100000));
  }

  return {
    source: SOURCE_ID,
    bookSlug,
    chapterSlug,
    bookTitle: stripTags(bookM?.[1]),
    chapterTitle: stripTags(chapM?.[1]),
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
  const params = new URLSearchParams({ q: query });
  if (safePage > 1) params.set('page', String(safePage));
  return parseBookList(await fetchText(`${BASE_URL}/search?${params.toString()}`), safePage);
}

export async function getBook(slug) {
  const safeSlug = assertSlug(slug, 'book slug');
  return parseBookDetail(await fetchText(`${BASE_URL}/${safeSlug}`), safeSlug);
}

export async function getChapters(idOrSlug, page = 1) {
  const safeBid = assertNumericId(idOrSlug, 'book id');
  const safePage = parsePage(page);
  const json = await fetchJson(`${BASE_URL}/get/listchap/${safeBid}?page=${safePage}`);
  const parsed = parseChapterListHtml(json?.data || '');
  return { source: SOURCE_ID, bookId: safeBid, page: safePage, ...parsed };
}

export async function getChapter(bookSlug, chapterSlug) {
  const safeBook = assertSlug(bookSlug, 'book slug');
  const safeChapter = assertChapterSlug(chapterSlug);
  return parseChapter(await fetchText(`${BASE_URL}/${safeBook}/${safeChapter}`), safeBook, safeChapter);
}
