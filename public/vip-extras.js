const GLOSSARY_KEY = 'tcv_glossary';
const HIGHLIGHTS_KEY = 'tcv_highlights';
const STATS_KEY = 'tcv_stats';
const RADAR_KEY = 'tcv_radar';

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // ignore storage quota errors
  }
}

function bookKey(source, bookSlug) {
  return `${source || 'truyencv'}:${bookSlug || ''}`;
}

function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/* ==================== GLOSSARY (CONVERT NAME-FIXER) ==================== */

export function getGlossaryData() {
  const data = readJson(GLOSSARY_KEY, {});
  return {
    global: Array.isArray(data?.global) ? data.global : [],
    books: data?.books && typeof data.books === 'object' ? data.books : {},
  };
}

export function getGlossaryRules(source, bookSlug, scope = 'book') {
  const data = getGlossaryData();
  if (scope === 'global') return data.global;
  const list = data.books[bookKey(source, bookSlug)];
  return Array.isArray(list) ? list : [];
}

export function saveGlossaryRules(source, bookSlug, rules, scope = 'book') {
  const data = getGlossaryData();
  const clean = (Array.isArray(rules) ? rules : [])
    .map((r) => ({ from: String(r?.from || '').trim(), to: String(r?.to ?? '') }))
    .filter((r) => r.from.length > 0)
    .slice(0, 200);
  if (scope === 'global') {
    data.global = clean;
  } else {
    const k = bookKey(source, bookSlug);
    if (clean.length) data.books[k] = clean;
    else delete data.books[k];
  }
  writeJson(GLOSSARY_KEY, data);
  return clean;
}

export function applyGlossary(paragraphs, source, bookSlug) {
  const list = Array.isArray(paragraphs) ? paragraphs : [];
  if (!list.length) return list;
  const data = getGlossaryData();
  const bookRules = data.books[bookKey(source, bookSlug)] || [];
  const rules = [...bookRules, ...data.global].filter((r) => r?.from);
  if (!rules.length) return list;

  return list
    .map((line) => {
      let s = String(line ?? '');
      for (const r of rules) {
        if (s.includes(r.from)) {
          s = s.split(r.from).join(String(r.to ?? ''));
        }
      }
      return s.trim();
    })
    .filter(Boolean);
}

/* ==================== HIGHLIGHTS ==================== */

function readHighlightsMap() {
  const map = readJson(HIGHLIGHTS_KEY, {});
  return map && typeof map === 'object' ? map : {};
}

export function getHighlights(source, bookSlug) {
  const map = readHighlightsMap();
  const list = map[bookKey(source, bookSlug)];
  return Array.isArray(list) ? list : [];
}

export function isHighlighted(source, bookSlug, chapterSlug, text) {
  const target = String(text || '').trim();
  if (!target) return false;
  return getHighlights(source, bookSlug).some(
    (h) => h.chapterSlug === chapterSlug && h.text === target
  );
}

export function toggleHighlight(source, bookSlug, { chapterSlug, chapterTitle, text }) {
  const clean = String(text || '').trim();
  if (!clean) return false;
  const map = readHighlightsMap();
  const k = bookKey(source, bookSlug);
  const list = Array.isArray(map[k]) ? map[k] : [];
  const idx = list.findIndex((h) => h.chapterSlug === chapterSlug && h.text === clean);
  if (idx >= 0) {
    list.splice(idx, 1);
    map[k] = list;
    writeJson(HIGHLIGHTS_KEY, map);
    return false;
  }
  list.unshift({
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    chapterSlug: String(chapterSlug || ''),
    chapterTitle: String(chapterTitle || ''),
    text: clean.slice(0, 600),
    ts: Date.now(),
  });
  map[k] = list.slice(0, 100);
  writeJson(HIGHLIGHTS_KEY, map);
  return true;
}

export function removeHighlight(source, bookSlug, id) {
  const map = readHighlightsMap();
  const k = bookKey(source, bookSlug);
  const list = Array.isArray(map[k]) ? map[k] : [];
  map[k] = list.filter((h) => h.id !== id);
  writeJson(HIGHLIGHTS_KEY, map);
}

/* ==================== READING STATS ==================== */

function readStats() {
  const s = readJson(STATS_KEY, {});
  return {
    days: s?.days && typeof s.days === 'object' ? s.days : {},
    total: Number(s?.total) || 0,
  };
}

export function recordChapterRead(source, bookSlug, chapterSlug) {
  if (!chapterSlug) return;
  const stats = readStats();
  const day = todayKey();
  const seen = Array.isArray(stats.days[day]) ? stats.days[day] : [];
  const k = `${bookKey(source, bookSlug)}:${chapterSlug}`;
  if (seen.includes(k)) return;
  seen.push(k);
  stats.days[day] = seen.slice(-300);
  stats.total += 1;

  // Keep only last 90 days so localStorage stays lean.
  const keys = Object.keys(stats.days).sort();
  if (keys.length > 90) {
    for (const old of keys.slice(0, keys.length - 90)) delete stats.days[old];
  }
  writeJson(STATS_KEY, stats);
}

export function getReadingStats() {
  const stats = readStats();
  const now = new Date();
  const today = todayKey(now);
  const todayChapters = (stats.days[today] || []).length;

  let weekChapters = 0;
  for (let i = 0; i < 7; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    weekChapters += (stats.days[todayKey(d)] || []).length;
  }

  let streakDays = 0;
  for (let i = 0; i < 90; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const count = (stats.days[todayKey(d)] || []).length;
    if (count > 0) streakDays += 1;
    else if (i > 0) break;
  }

  return {
    todayChapters,
    weekChapters,
    streakDays,
    totalChapters: stats.total,
  };
}

/* ==================== RADAR (NEW CHAPTER CHECKER) ==================== */

export function getRadarMap() {
  const map = readJson(RADAR_KEY, {});
  return map && typeof map === 'object' ? map : {};
}

export async function scanLibraryUpdates(books) {
  const list = Array.isArray(books) ? books : [];
  if (!list.length) return getRadarMap();

  const map = getRadarMap();
  const chunkSize = 12;
  for (let i = 0; i < list.length; i += chunkSize) {
    const slice = list.slice(i, i + chunkSize);
    const res = await fetch('/api/updates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ books: slice }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || `Lỗi quét chương mới (${res.status})`);
    for (const item of data.results || []) {
      if (!item?.source || !item?.slug) continue;
      map[bookKey(item.source, item.slug)] = item;
    }
  }
  writeJson(RADAR_KEY, map);
  return map;
}

/* ==================== BACKUP HELPERS ==================== */

export function exportExtrasBackup() {
  return {
    glossary: getGlossaryData(),
    highlights: readHighlightsMap(),
    stats: readStats(),
  };
}

export function importExtrasBackup(data) {
  if (!data || typeof data !== 'object') return;
  if (data.glossary && typeof data.glossary === 'object') {
    writeJson(GLOSSARY_KEY, data.glossary);
  }
  if (data.highlights && typeof data.highlights === 'object') {
    writeJson(HIGHLIGHTS_KEY, data.highlights);
  }
  if (data.stats && typeof data.stats === 'object') {
    writeJson(STATS_KEY, data.stats);
  }
}
