import { ValidationError } from '../lib/http.js';
import { listSources, getSource, searchAllSources } from '../lib/sources/index.js';

function sendJson(res, status, data, cacheControl) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheControl || 'no-store',
  });
  res.end(body);
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const url = new URL(req.url || '/', 'http://localhost');
  const pathname = url.pathname.replace(/\/+$/, '');
  const sp = url.searchParams;
  const sourceId = sp.get('source') || '';

  try {
    switch (pathname) {
      case '/api/sources': {
        return sendJson(res, 200, { sources: listSources() }, 'public, max-age=3600');
      }
      case '/api/home': {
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
