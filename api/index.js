import { ValidationError } from '../lib/http.js';
import { listSources, getSource, getAllHome, searchAllSources } from '../lib/sources/index.js';
import { resolveGeminiKey, testGeminiKey, polishParagraphs, recapStory, askStoryQuestion, synthesizeSpeech } from '../lib/ai.js';
import { switchSource, extractChapterNumber } from '../lib/switch-source.js';

function sendJson(res, status, data, cacheControl) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheControl || 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 65536) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body);

  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new ValidationError('Dữ liệu gửi lên quá lớn'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new ValidationError('JSON không hợp lệ'));
      }
    });
    req.on('error', reject);
  });
}

export default async function handler(req, res) {
  const url = new URL(req.url || '/', 'http://localhost');
  const pathname = url.pathname.replace(/\/+$/, '');
  const sp = url.searchParams;
  const sourceId = sp.get('source') || '';

  try {
    if (req.method === 'POST') {
      if (pathname === '/api/ai/test') {
        const apiKey = resolveGeminiKey(req.headers['x-gemini-key']);
        const data = await testGeminiKey(apiKey);
        return sendJson(res, 200, data);
      }
      if (pathname === '/api/ai/polish') {
        const apiKey = resolveGeminiKey(req.headers['x-gemini-key']);
        const body = await readJsonBody(req);
        const data = await polishParagraphs({
          apiKey,
          bookTitle: body?.bookTitle,
          chapterTitle: body?.chapterTitle,
          paragraphs: body?.paragraphs,
          mode: body?.mode || 'polish',
        });
        return sendJson(res, 200, data);
      }
      if (pathname === '/api/ai/recap') {
        const apiKey = resolveGeminiKey(req.headers['x-gemini-key']);
        const body = await readJsonBody(req);
        const data = await recapStory({
          apiKey,
          bookTitle: body?.bookTitle,
          chapterTitle: body?.chapterTitle,
          text: body?.text,
        });
        return sendJson(res, 200, data);
      }
      if (pathname === '/api/ai/ask') {
        const apiKey = resolveGeminiKey(req.headers['x-gemini-key']);
        const body = await readJsonBody(req);
        const data = await askStoryQuestion({
          apiKey,
          bookTitle: body?.bookTitle,
          chapterTitle: body?.chapterTitle,
          contextText: body?.contextText,
          question: body?.question,
        });
        return sendJson(res, 200, data);
      }
      if (pathname === '/api/ai/tts') {
        const apiKey = resolveGeminiKey(req.headers['x-gemini-key']);
        const body = await readJsonBody(req);
        const { audioBuffer, mimeType, model } = await synthesizeSpeech({
          apiKey,
          text: body?.text,
          voiceName: body?.voiceName,
        });
        res.writeHead(200, {
          'Content-Type': mimeType || 'audio/wav',
          'Content-Length': String(audioBuffer.length),
          'Cache-Control': 'no-store',
          'X-AI-Model': model,
        });
        res.end(audioBuffer);
        return;
      }
      if (pathname === '/api/updates') {
        const body = await readJsonBody(req);
        const list = Array.isArray(body?.books) ? body.books.slice(0, 15) : [];
        if (!list.length) {
          return sendJson(res, 200, { results: [] });
        }
        const settled = await Promise.allSettled(
          list.map(async (b) => {
            const src = getSource(b?.source);
            const book = await src.getBook(String(b?.slug || ''));
            const candidates = [
              book.lastChapter,
              book.chapters?.[0],
              book.chapters?.[book.chapters.length - 1],
            ].filter(Boolean);

            let latestChap = null;
            let latestFromChap = 0;
            for (const c of candidates) {
              const num = Number(c.number) || extractChapterNumber(c.title) || extractChapterNumber(c.chapterSlug) || 0;
              if (!latestChap || num > latestFromChap) {
                latestChap = c;
                latestFromChap = num;
              }
            }
            const currentNum = Number(b?.lastChapterNumber)
              || extractChapterNumber(b?.lastChapterTitle)
              || extractChapterNumber(b?.lastChapterSlug)
              || 0;
            const latestNum = Math.max(latestFromChap, Number(book.chapterCount) || 0);
            const newCount = currentNum > 0 && latestNum > currentNum
              ? latestNum - currentNum
              : (latestChap && b?.lastChapterSlug && latestChap.chapterSlug !== b.lastChapterSlug && latestNum === 0 ? 1 : 0);

            return {
              source: src.meta.id,
              slug: book.slug,
              latestSlug: latestChap?.chapterSlug || '',
              latestTitle: latestChap?.title || '',
              latestNumber: latestNum,
              newCount,
              status: book.status || '',
              checkedAt: Date.now(),
            };
          })
        );
        const results = settled.map((r, i) => (
          r.status === 'fulfilled'
            ? r.value
            : { source: list[i]?.source || '', slug: list[i]?.slug || '', error: true, newCount: 0, checkedAt: Date.now() }
        ));
        return sendJson(res, 200, { results });
      }
      return sendJson(res, 405, { error: 'Method not allowed' });
    }

    if (req.method !== 'GET') {
      return sendJson(res, 405, { error: 'Method not allowed' });
    }

    switch (pathname) {
      case '/api/sources': {
        return sendJson(res, 200, { sources: listSources() }, 'public, max-age=3600');
      }
      case '/api/ai/status': {
        return sendJson(res, 200, { serverKeyConfigured: Boolean(process.env.GEMINI_API_KEY) });
      }
      case '/api/switch-source': {
        const data = await switchSource({
          from: sp.get('from'),
          to: sp.get('to') || 'auto',
          title: sp.get('title'),
          chapterNumber: sp.get('number'),
        });
        return sendJson(res, 200, data, 'public, max-age=180');
      }
      case '/api/home': {
        if (sourceId === 'all') {
          const data = await getAllHome();
          return sendJson(res, 200, data, 'public, max-age=120');
        }
        const src = getSource(sourceId);
        const data = await src.getHome();
        return sendJson(res, 200, data, 'public, max-age=120');
      }
      case '/api/ranking': {
        const src = getSource(sourceId);
        const data = await src.getRanking(sp.get('tab') || 'views', sp.get('range') || 'all_time', sp.get('page'));
        return sendJson(res, 200, data, 'public, max-age=180');
      }
      case '/api/list': {
        const src = getSource(sourceId);
        const data = await src.getList(sp.get('type'), sp.get('slug'), sp.get('page'));
        return sendJson(res, 200, data, 'public, max-age=120');
      }
      case '/api/search': {
        const q = sp.get('q') || '';
        if (!sourceId || sourceId === 'all') {
          if (!q.trim()) throw new ValidationError('Missing search query');
          const data = await searchAllSources(q.trim());
          return sendJson(res, 200, data, 'public, max-age=120');
        }
        const src = getSource(sourceId);
        const data = await src.searchBooks(q, sp.get('page'));
        return sendJson(res, 200, data, 'public, max-age=120');
      }
      case '/api/book': {
        const src = getSource(sourceId);
        const data = await src.getBook(sp.get('slug'));
        return sendJson(res, 200, data, 'public, max-age=120');
      }
      case '/api/chapters': {
        const src = getSource(sourceId);
        const key = src.meta.id === 'truyencv'
          ? (sp.get('bid') || sp.get('slug'))
          : (sp.get('slug') || sp.get('bid'));
        const data = await src.getChapters(key, sp.get('page'), sp.get('slug') || '');
        return sendJson(res, 200, data, 'public, max-age=300');
      }
      case '/api/search-chapters': {
        const src = getSource(sourceId);
        if (typeof src.searchChapters !== 'function') {
          throw new ValidationError('Nguồn này chưa hỗ trợ tìm chương trên server');
        }
        const data = await src.searchChapters(
          sp.get('bid') || sp.get('slug'),
          sp.get('q'),
          sp.get('page'),
          sp.get('slug') || ''
        );
        return sendJson(res, 200, data, 'public, max-age=120');
      }
      case '/api/chapter': {
        const src = getSource(sourceId);
        const data = await src.getChapter(sp.get('book'), sp.get('chapter'));
        return sendJson(res, 200, data, 'public, max-age=3600');
      }
      default:
        return sendJson(res, 404, { error: 'Not found' });
    }
  } catch (err) {
    if (err instanceof ValidationError || err?.status === 400) {
      return sendJson(res, 400, { error: err.message });
    }
    const msg = String(err?.message || '');
    console.error('[api]', pathname, sourceId || 'default', msg || err);
    const reason = msg === 'Timeout' || /^Upstream HTTP \d{3}$/.test(msg) ? msg : '';
    return sendJson(res, 502, {
      error: reason
        ? `Không lấy được dữ liệu từ nguồn truyện (${reason})`
        : 'Không lấy được dữ liệu từ nguồn truyện',
    });
  }
}
