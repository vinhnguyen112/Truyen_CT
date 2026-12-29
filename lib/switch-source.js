import { assertQuery, ValidationError } from './http.js';
import { getSource, listSources } from './sources/index.js';

export function normalizeTitle(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function titleScore(a, b) {
  const na = normalizeTitle(a);
  const nb = normalizeTitle(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) return 0.85;

  const ta = new Set(na.split(' ').filter(Boolean));
  const tb = new Set(nb.split(' ').filter(Boolean));
  let overlap = 0;
  for (const tok of ta) {
    if (tb.has(tok)) overlap++;
  }
  const union = ta.size + tb.size - overlap;
  return union > 0 ? overlap / union : 0;
}

export function extractChapterNumber(titleOrSlug) {
  const s = String(titleOrSlug || '').trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) return Number.parseInt(s, 10);
  const m = s.match(/ch(?:ương|uong)[\s:-]*(\d+)/i) || s.match(/^(\d+)[\s:.-]/);
  return m ? Number.parseInt(m[1], 10) : null;
}

async function findChapterInBook(targetSrc, book, chapterNumber) {
  if (!chapterNumber || chapterNumber < 1) return book.firstChapter || book.chapters?.[0] || null;

  const matchInList = (list) => (list || []).find((c) => {
    if (c.number === chapterNumber) return true;
    return extractChapterNumber(c.title) === chapterNumber
      || extractChapterNumber(c.chapterSlug) === chapterNumber;
  });

  const direct = matchInList(book.chapters);
  if (direct) return direct;

  const id = targetSrc.meta.id;
  if (id === 'truyenfull' || id === 'wetruyen') {
    const targetPage = Math.min(book.totalPages || 1, Math.max(1, Math.ceil(chapterNumber / 50)));
    if (targetPage > 1) {
      const res = await targetSrc.getChapters(book.slug, targetPage, book.slug);
      return matchInList(res.chapters) || null;
    }
    return null;
  }

  if (id === 'truyencv' && book.bookId) {
    try {
      const searched = await targetSrc.searchChapters(book.bookId, String(chapterNumber), 1, book.slug);
      const hit = matchInList(searched.chapters);
      if (hit) return hit;
    } catch {
      // fall through to reverse page estimate
    }
    const maxNum = book.lastChapter?.number || book.chapterCount || 0;
    if (maxNum > 0 && book.totalPages > 1) {
      const offsetFromTop = Math.max(0, maxNum - chapterNumber);
      const estPage = Math.min(book.totalPages, Math.max(1, Math.floor(offsetFromTop / 50) + 1));
      const res = await targetSrc.getChapters(book.bookId, estPage, book.slug);
      return matchInList(res.chapters) || null;
    }
    return null;
  }

  if (id === 'truyendoc') {
    if (!book.chapterCount || chapterNumber <= book.chapterCount) {
      return { bookSlug: book.slug, chapterSlug: String(chapterNumber), title: `Chương ${chapterNumber}` };
    }
    return null;
  }

  // truyenyy, truyenhh, truyentv: estimate page from chapter list length.
  if (book.totalPages > 1 && book.chapters?.length) {
    const perPage = Math.max(20, book.chapters.length);
    const estPage = Math.min(book.totalPages, Math.max(1, Math.ceil(chapterNumber / perPage)));
    if (estPage > 1) {
      const res = await targetSrc.getChapters(book.slug, estPage, book.slug);
      return matchInList(res.chapters) || null;
    }
  }

  return null;
}

async function resolveTargetCandidate(toSrc, cleanTitle, chapterNumber) {
  let results = await toSrc.searchBooks(cleanTitle, 1);
  if (!results.items?.length) {
    const shorter = normalizeTitle(cleanTitle).split(' ').slice(0, 4).join(' ');
    if (shorter && shorter.length >= 3) {
      results = await toSrc.searchBooks(shorter, 1);
    }
  }

  let best = null;
  let bestScore = 0;
  for (const item of results.items || []) {
    const sc = titleScore(cleanTitle, item.title);
    if (sc > bestScore) {
      bestScore = sc;
      best = item;
    }
  }

  if (!best || bestScore < 0.45) {
    return null;
  }

  const book = await toSrc.getBook(best.slug);
  const num = Number.parseInt(String(chapterNumber || ''), 10);
  const matched = await findChapterInBook(toSrc, book, Number.isFinite(num) ? num : 0).catch(() => null);

  return {
    found: true,
    targetSource: toSrc.meta.id,
    targetName: toSrc.meta.name,
    bookSlug: book.slug,
    bookTitle: book.title || best.title,
    chapterSlug: matched?.chapterSlug || null,
    chapterTitle: matched?.title || null,
    score: Number(bestScore.toFixed(2)),
  };
}

export async function switchSource({ from, to = 'auto', title, chapterNumber }) {
  const fromSrc = getSource(from);
  const cleanTitle = assertQuery(title);

  if (to && to !== 'auto') {
    const toSrc = getSource(to);
    if (fromSrc.meta.id === toSrc.meta.id) {
      throw new ValidationError('Nguồn đích trùng với nguồn hiện tại');
    }
    const single = await resolveTargetCandidate(toSrc, cleanTitle, chapterNumber);
    return single || { found: false, targetSource: toSrc.meta.id, targetName: toSrc.meta.name, alternatives: [] };
  }

  const targets = listSources()
    .filter((m) => m.id !== fromSrc.meta.id)
    .map((m) => getSource(m.id));

  // Search all other sources in parallel first, then load book details for top 4 matches.
  const searched = await Promise.allSettled(
    targets.map(async (toSrc) => {
      let results = await toSrc.searchBooks(cleanTitle, 1);
      if (!results.items?.length) {
        const shorter = normalizeTitle(cleanTitle).split(' ').slice(0, 4).join(' ');
        if (shorter && shorter.length >= 3) {
          results = await toSrc.searchBooks(shorter, 1);
        }
      }
      let best = null;
      let bestScore = 0;
      for (const item of results.items || []) {
        const sc = titleScore(cleanTitle, item.title);
        if (sc > bestScore) {
          bestScore = sc;
          best = item;
        }
      }
      if (!best || bestScore < 0.48) return null;
      return { toSrc, best, bestScore };
    })
  );

  const candidates = searched
    .filter((r) => r.status === 'fulfilled' && r.value)
    .map((r) => r.value)
    .sort((a, b) => b.bestScore - a.bestScore)
    .slice(0, 4);

  const detailed = await Promise.allSettled(
    candidates.map(async ({ toSrc, best, bestScore }) => {
      const book = await toSrc.getBook(best.slug);
      const num = Number.parseInt(String(chapterNumber || ''), 10);
      const matched = await findChapterInBook(toSrc, book, Number.isFinite(num) ? num : 0).catch(() => null);
      return {
        targetSource: toSrc.meta.id,
        targetName: toSrc.meta.name,
        bookSlug: book.slug,
        bookTitle: book.title || best.title,
        chapterSlug: matched?.chapterSlug || null,
        chapterTitle: matched?.title || null,
        score: Number(bestScore.toFixed(2)),
      };
    })
  );

  const alternatives = detailed
    .filter((r) => r.status === 'fulfilled' && r.value)
    .map((r) => r.value)
    .sort((a, b) => {
      const aHas = a.chapterSlug ? 1 : 0;
      const bHas = b.chapterSlug ? 1 : 0;
      if (aHas !== bHas) return bHas - aHas;
      return b.score - a.score;
    });

  if (!alternatives.length) {
    return { found: false, alternatives: [] };
  }
  return {
    found: true,
    ...alternatives[0],
    alternatives,
  };
}
