import { ValidationError } from '../http.js';
import * as truyencv from './truyencv.js';
import * as truyenfull from './truyenfull.js';

const SOURCES = [truyencv, truyenfull];
const BY_ID = new Map(SOURCES.map((s) => [s.meta.id, s]));

export function listSources() {
  return SOURCES.map((s) => s.meta);
}

export function getSource(id) {
  const key = String(id || 'truyencv').trim().toLowerCase();
  const src = BY_ID.get(key);
  if (!src) throw new ValidationError(`Unknown source: ${key}`);
  return src;
}

export async function searchAllSources(q) {
  const settled = await Promise.allSettled(SOURCES.map((s) => s.searchBooks(q, 1)));
  const buckets = [];
  settled.forEach((res, i) => {
    if (res.status !== 'fulfilled') return;
    const src = SOURCES[i].meta;
    buckets.push(
      (res.value.items || []).slice(0, 12).map((item) => ({
        ...item,
        source: src.id,
        sourceName: src.name,
      }))
    );
  });

  const items = [];
  const maxLen = buckets.reduce((m, b) => Math.max(m, b.length), 0);
  for (let i = 0; i < maxLen; i++) {
    for (const b of buckets) {
      if (b[i]) items.push(b[i]);
    }
  }

  return {
    source: 'all',
    heading: `Tìm kiếm: ${q}`,
    items,
    page: 1,
    maxPage: 1,
    hasNext: false,
  };
}
