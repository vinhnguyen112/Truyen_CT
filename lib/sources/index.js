import { ValidationError } from '../http.js';
import * as truyencv from './truyencv.js';
import * as truyenfull from './truyenfull.js';
import * as truyenyy from './truyenyy.js';
import * as truyenhh from './truyenhh.js';
import * as truyentv from './truyentv.js';
import * as wetruyen from './wetruyen.js';
import * as truyendoc from './truyendoc.js';

const SOURCES = [truyencv, truyenfull, truyenyy, truyenhh, truyentv, wetruyen, truyendoc];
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

function normKey(title) {
  return String(title || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function interleave(buckets, limit, dedupeFn) {
  const out = [];
  const seen = new Set();
  const maxLen = buckets.reduce((m, b) => Math.max(m, b.length), 0);
  for (let i = 0; i < maxLen; i++) {
    for (const b of buckets) {
      const item = b[i];
      if (!item) continue;
      const k = dedupeFn(item);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(item);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

export async function getAllHome() {
  const settled = await Promise.allSettled(SOURCES.map((s) => s.getHome()));
  const hotBuckets = [];
  const updBuckets = [];
  const activeSources = [];

  settled.forEach((res, i) => {
    if (res.status !== 'fulfilled') return;
    const src = SOURCES[i].meta;
    activeSources.push(src.name);
    hotBuckets.push(
      (res.value.hot || []).slice(0, 8).map((item) => ({
        ...item,
        source: src.id,
        sourceName: src.name,
      }))
    );
    updBuckets.push(
      (res.value.updated || []).slice(0, 10).map((item) => ({
        ...item,
        source: src.id,
        sourceName: src.name,
      }))
    );
  });

  return {
    source: 'all',
    hot: interleave(hotBuckets, 24, (x) => normKey(x.title) || `${x.source}:${x.slug}`),
    updated: interleave(updBuckets, 40, (x) => `${x.source}:${x.slug}`),
    activeSources,
    totalSources: SOURCES.length,
  };
}

export async function searchAllSources(q) {
  const settled = await Promise.allSettled(SOURCES.map((s) => s.searchBooks(q, 1)));
  const buckets = [];
  const sourceCounts = [];

  settled.forEach((res, i) => {
    const src = SOURCES[i].meta;
    if (res.status !== 'fulfilled') {
      sourceCounts.push({ id: src.id, name: src.name, count: 0 });
      return;
    }
    const list = (res.value.items || []).slice(0, 8).map((item) => ({
      ...item,
      source: src.id,
      sourceName: src.name,
    }));
    sourceCounts.push({ id: src.id, name: src.name, count: list.length });
    if (list.length) buckets.push(list);
  });

  const items = interleave(buckets, 60, (x) => `${x.source}:${x.slug}`);

  return {
    source: 'all',
    heading: `Tìm kiếm: ${q}`,
    items,
    sourceCounts,
    page: 1,
    maxPage: 1,
    hasNext: false,
  };
}
