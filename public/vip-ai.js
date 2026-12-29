const KEY_STORAGE = 'tcv_gemini_key';
const POLISH_STORAGE = 'tcv_polish_cache';
const NOTES_STORAGE = 'tcv_notes';
const MAX_POLISH_CACHE = 15;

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
    // ignore quota errors
  }
}

export function getUserGeminiKey() {
  try {
    return localStorage.getItem(KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function setUserGeminiKey(key) {
  try {
    const v = String(key || '').trim();
    if (v) localStorage.setItem(KEY_STORAGE, v);
    else localStorage.removeItem(KEY_STORAGE);
  } catch {
    // ignore storage errors
  }
}

function polishCacheKey(source, bookSlug, chapterSlug, mode = 'polish') {
  return `${mode}:${source}:${bookSlug}:${chapterSlug}`;
}

export function getCachedPolish(source, bookSlug, chapterSlug, mode = 'polish') {
  const map = readJson(POLISH_STORAGE, {});
  return map[polishCacheKey(source, bookSlug, chapterSlug, mode)]?.paragraphs || null;
}

function setCachedPolish(source, bookSlug, chapterSlug, paragraphs, mode = 'polish') {
  const map = readJson(POLISH_STORAGE, {});
  const k = polishCacheKey(source, bookSlug, chapterSlug, mode);
  map[k] = { paragraphs, ts: Date.now() };
  const keys = Object.keys(map);
  if (keys.length > MAX_POLISH_CACHE) {
    keys.sort((a, b) => (map[a].ts || 0) - (map[b].ts || 0));
    for (const old of keys.slice(0, keys.length - MAX_POLISH_CACHE)) delete map[old];
  }
  writeJson(POLISH_STORAGE, map);
}

function aiHeaders(keyOverride) {
  const headers = { 'Content-Type': 'application/json' };
  const key = keyOverride !== undefined ? String(keyOverride || '').trim() : getUserGeminiKey();
  if (key) headers['x-gemini-key'] = key;
  return headers;
}

export async function testGeminiKey(keyOverride) {
  const res = await fetch('/api/ai/test', {
    method: 'POST',
    headers: aiHeaders(keyOverride),
    body: '{}',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, error: data?.error || `Lỗi AI (${res.status})` };
  return { ok: Boolean(data?.ok), model: data?.model || '' };
}

export async function polishChapter({ source, bookSlug, chapterSlug, bookTitle, chapterTitle, paragraphs, mode = 'polish', onProgress }) {
  const cached = getCachedPolish(source, bookSlug, chapterSlug, mode);
  if (cached) return cached;

  const chunkSize = 35;
  const totalChunks = Math.ceil(paragraphs.length / chunkSize);
  const result = [];

  for (let i = 0; i < totalChunks; i++) {
    onProgress?.(i + 1, totalChunks);
    const slice = paragraphs.slice(i * chunkSize, (i + 1) * chunkSize);
    const res = await fetch('/api/ai/polish', {
      method: 'POST',
      headers: aiHeaders(),
      body: JSON.stringify({ bookTitle, chapterTitle, paragraphs: slice, mode }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || `Lỗi AI (${res.status})`);
    result.push(...(data.paragraphs || slice));
  }

  setCachedPolish(source, bookSlug, chapterSlug, result, mode);
  return result;
}

export function getBookNote(source, bookSlug) {
  const map = readJson(NOTES_STORAGE, {});
  return map[`${source}:${bookSlug}`] || null;
}

export function saveBookNote(source, bookSlug, note) {
  const map = readJson(NOTES_STORAGE, {});
  map[`${source}:${bookSlug}`] = {
    ...(map[`${source}:${bookSlug}`] || {}),
    ...note,
    updatedAt: Date.now(),
  };
  writeJson(NOTES_STORAGE, map);
  return map[`${source}:${bookSlug}`];
}

export async function fetchRecap({ source, bookSlug, bookTitle, chapterTitle, text }) {
  const res = await fetch('/api/ai/recap', {
    method: 'POST',
    headers: aiHeaders(),
    body: JSON.stringify({ bookTitle, chapterTitle, text }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Lỗi AI (${res.status})`);
  return saveBookNote(source, bookSlug, {
    summary: data.summary || [],
    realm: data.realm || '',
    characters: data.characters || [],
    items: data.items || [],
    chapterTitle: chapterTitle || '',
  });
}

export async function checkServerAiStatus() {
  try {
    const r = await fetch('/api/ai/status');
    const d = await r.json();
    return Boolean(d?.serverKeyConfigured);
  } catch {
    return false;
  }
}

export async function askStoryAi({ bookTitle, chapterTitle, contextText, question }) {
  const res = await fetch('/api/ai/ask', {
    method: 'POST',
    headers: aiHeaders(),
    body: JSON.stringify({ bookTitle, chapterTitle, contextText, question }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Lỗi AI (${res.status})`);
  return data;
}

export async function fetchAiTtsBlob({ text, voiceName = 'Kore' }) {
  const res = await fetch('/api/ai/tts', {
    method: 'POST',
    headers: aiHeaders(),
    body: JSON.stringify({ text, voiceName }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || `Lỗi giọng AI (${res.status})`);
  }
  const blob = await res.blob();
  return {
    blobUrl: URL.createObjectURL(blob),
    model: res.headers.get('X-AI-Model') || '',
  };
}
