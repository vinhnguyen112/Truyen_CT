import * as tts from './tts.js';
import { downloadChaptersOffline, countOfflineChapters, clearOfflineChapters } from './offline.js';
import {
  getUserGeminiKey,
  setUserGeminiKey,
  testGeminiKey,
  getCachedPolish,
  polishChapter,
  getBookNote,
  saveBookNote,
  fetchRecap,
  askStoryAi,
  fetchAiTtsBlob,
  checkServerAiStatus,
} from './vip-ai.js';
import {
  getGlossaryRules,
  saveGlossaryRules,
  applyGlossary,
  getHighlights,
  isHighlighted,
  toggleHighlight,
  removeHighlight,
  recordChapterRead,
  getReadingStats,
  getRadarMap,
  scanLibraryUpdates,
  exportExtrasBackup,
  importExtrasBackup,
} from './vip-extras.js';

const STORAGE_KEYS = {
  library: 'tcv_library',
  progress: 'tcv_progress',
  settings: 'tcv_settings',
  source: 'tcv_source',
};

const FALLBACK_SOURCES = [
  {
    id: 'truyencv',
    name: 'TruyenCV',
    tagline: 'Nguồn chính, bảng xếp hạng chuẩn',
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
    ],
  },
  {
    id: 'truyenfull',
    name: 'TruyenFull',
    tagline: 'Kho truyện full kinh điển',
    hasRanking: true,
    hasChapterSearch: false,
    filters: [
      { type: 'danh-sach', slug: 'truyen-hot', name: 'Truyện Hot' },
      { type: 'danh-sach', slug: 'truyen-full', name: 'Truyện Full' },
      { type: 'the-loai', slug: 'tien-hiep', name: 'Tiên Hiệp' },
      { type: 'the-loai', slug: 'huyen-huyen', name: 'Huyền Huyễn' },
      { type: 'the-loai', slug: 'ngon-tinh', name: 'Ngôn Tình' },
      { type: 'the-loai', slug: 'do-thi', name: 'Đô Thị' },
    ],
  },
  {
    id: 'truyenyy',
    name: 'TruyenYY',
    tagline: 'Tiên hiệp & Convert',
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
  },
  {
    id: 'truyenhh',
    name: 'TruyenHH',
    tagline: '20.000+ bộ Full & mới',
    hasRanking: true,
    hasChapterSearch: false,
    filters: [
      { type: 'list', slug: 'bang-xep-hang', name: 'Bảng Xếp Hạng' },
      { type: 'the-loai', slug: 'tien-hiep', name: 'Tiên Hiệp' },
      { type: 'the-loai', slug: 'huyen-huyen', name: 'Huyền Huyễn' },
      { type: 'the-loai', slug: 'do-thi', name: 'Đô Thị' },
      { type: 'the-loai', slug: 'ngon-tinh', name: 'Ngôn Tình' },
      { type: 'the-loai', slug: 'xuyen-khong', name: 'Xuyên Không' },
    ],
  },
  {
    id: 'truyentv',
    name: 'TruyenTV',
    tagline: 'Tải nhanh & gọn nhẹ',
    hasRanking: true,
    hasChapterSearch: false,
    filters: [
      { type: 'the-loai', slug: 'tien-hiep', name: 'Tiên Hiệp' },
      { type: 'the-loai', slug: 'huyen-huyen', name: 'Huyền Huyễn' },
      { type: 'the-loai', slug: 'do-thi', name: 'Đô Thị' },
      { type: 'the-loai', slug: 'ngon-tinh', name: 'Ngôn Tình' },
      { type: 'the-loai', slug: 'khoa-huyen', name: 'Khoa Huyễn' },
      { type: 'the-loai', slug: 'kiem-hiep', name: 'Kiếm Hiệp' },
    ],
  },
  {
    id: 'wetruyen',
    name: 'WeTruyen',
    tagline: 'WebTruyen / DTruyen',
    hasRanking: true,
    hasChapterSearch: false,
    filters: [
      { type: 'danh-sach', slug: 'truyen-hot', name: 'Truyện Hot' },
      { type: 'danh-sach', slug: 'truyen-full', name: 'Truyện Full' },
      { type: 'the-loai', slug: 'tien-hiep', name: 'Tiên Hiệp' },
      { type: 'the-loai', slug: 'huyen-huyen', name: 'Huyền Huyễn' },
      { type: 'the-loai', slug: 'do-thi', name: 'Đô Thị' },
      { type: 'the-loai', slug: 'kiem-hiep', name: 'Kiếm Hiệp' },
    ],
  },
  {
    id: 'truyendoc',
    name: 'TruyenDoc',
    tagline: 'Kho truyện tốc độ cao',
    hasRanking: true,
    hasChapterSearch: false,
    filters: [
      { type: 'the-loai', slug: 'tien-hiep', name: 'Tiên Hiệp' },
      { type: 'the-loai', slug: 'huyen-huyen', name: 'Huyền Huyễn' },
      { type: 'the-loai', slug: 'do-thi', name: 'Đô Thị' },
      { type: 'the-loai', slug: 'ngon-tinh', name: 'Ngôn Tình' },
      { type: 'the-loai', slug: 'xuyen-khong', name: 'Xuyên Không' },
      { type: 'the-loai', slug: 'kiem-hiep', name: 'Kiếm Hiệp' },
    ],
  },
];

const THEMES = {
  light: { label: 'Sáng', bg: '#f5f6f7', fg: '#1f2937', meta: '#4b7556' },
  sepia: { label: 'Giấy', bg: '#EAE4D3', fg: '#2b2419', meta: '#e3dcc8' },
  dark: { label: 'Tối', bg: '#1e1e1e', fg: '#e5e7eb', meta: '#1e1e1e' },
  oled: { label: 'Đen', bg: '#000000', fg: '#d4d4d8', meta: '#000000' },
};

const DEFAULT_SETTINGS = {
  theme: 'light',
  fontSize: 19,
  lineHeight: 1.8,
  font: 'system',
  infiniteScroll: true,
  tapTurnPage: false,
  autoAiMode: 'off', // 'off' | 'fix_font' | 'polish'
};

const appEl = document.getElementById('app');
const topbarEl = document.getElementById('topbar');
const topbarSourcesEl = document.getElementById('topbar-sources');
const aiKeyBtn = document.getElementById('ai-key-btn');
const aiDotEl = document.getElementById('ai-dot');
const themeToggleBtn = document.getElementById('theme-toggle');
const tabbarEl = document.getElementById('tabbar');
const overlayEl = document.getElementById('overlay');

let sourcesList = FALLBACK_SOURCES;
let serverAiReady = false;
const bookCache = new Map();
let readerState = null;
let routeToken = 0;
let infiniteObserver = null;
let activeChapObserver = null;
let ttsBarEl = null;
let autoScrollBarEl = null;
let autoScrollState = null;
let progressBarEl = null;
let offlineAbort = null;
let toastEl = null;
let toastTimer = null;

function showToast(msg, ms = 2200) {
  toastEl?.remove();
  clearTimeout(toastTimer);
  toastEl = el('div', { class: 'toast', role: 'status', text: msg });
  document.body.appendChild(toastEl);
  toastTimer = setTimeout(() => {
    toastEl?.remove();
    toastEl = null;
  }, ms);
}

function readStore(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeStore(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function sourceName(id) {
  if (id === 'all') return `Tất cả (${sourcesList.length})`;
  return sourcesList.find((s) => s.id === id)?.name || id || 'TruyenCV';
}

function sourceMeta(id) {
  if (id === 'all') return sourcesList[0];
  return sourcesList.find((s) => s.id === id) || sourcesList[0];
}

function getActiveSource() {
  const saved = readStore(STORAGE_KEYS.source, 'truyencv');
  if (saved === 'all') return 'all';
  return sourcesList.some((s) => s.id === saved) ? saved : 'truyencv';
}

function updateAiIndicator() {
  if (!aiDotEl) return;
  const connected = serverAiReady || Boolean(getUserGeminiKey());
  aiDotEl.classList.toggle('hidden', !connected);
}

function setActiveSource(id) {
  writeStore(STORAGE_KEYS.source, id);
  renderTopbarSources();
}

function bookKey(source, slug) {
  return `${source || 'truyencv'}:${slug}`;
}

function getLibrary() {
  const list = readStore(STORAGE_KEYS.library, []);
  return Array.isArray(list) ? list : [];
}

function isSaved(source, slug) {
  const k = bookKey(source, slug);
  return getLibrary().some((b) => bookKey(b.source, b.slug) === k);
}

function toggleSaved(book) {
  const src = book.source || 'truyencv';
  const k = bookKey(src, book.slug);
  const list = getLibrary();
  const idx = list.findIndex((b) => bookKey(b.source, b.slug) === k);
  if (idx >= 0) {
    list.splice(idx, 1);
  } else {
    list.unshift({
      source: src,
      slug: book.slug,
      title: book.title,
      cover: book.cover || '',
      author: book.author || '',
    });
  }
  writeStore(STORAGE_KEYS.library, list);
  return idx < 0;
}

function getProgressMap() {
  const map = readStore(STORAGE_KEYS.progress, {});
  return map && typeof map === 'object' ? map : {};
}

function getProgress(source, slug) {
  return getProgressMap()[bookKey(source, slug)] || null;
}

function saveProgress(entry) {
  const src = entry.source || 'truyencv';
  const k = bookKey(src, entry.slug);
  const map = getProgressMap();
  map[k] = {
    ...(map[k] || {}),
    ...entry,
    source: src,
    updatedAt: Date.now(),
  };
  writeStore(STORAGE_KEYS.progress, map);
}

function removeProgress(source, slug) {
  const map = getProgressMap();
  delete map[bookKey(source, slug)];
  writeStore(STORAGE_KEYS.progress, map);
}

function getSettings() {
  return { ...DEFAULT_SETTINGS, ...readStore(STORAGE_KEYS.settings, {}) };
}

function applySettings(s) {
  const theme = THEMES[s.theme] ? s.theme : 'light';
  document.documentElement.dataset.theme = theme;
  const meta = document.getElementById('theme-color');
  if (meta) meta.setAttribute('content', THEMES[theme].meta);
  document.documentElement.style.setProperty('--reader-size', `${s.fontSize}px`);
  document.documentElement.style.setProperty('--reader-lh', String(s.lineHeight));
  document.documentElement.style.setProperty(
    '--font-reader',
    s.font === 'serif'
      ? 'Georgia, "Times New Roman", serif'
      : '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  );
  if (themeToggleBtn) {
    themeToggleBtn.textContent = theme === 'dark' || theme === 'oled' ? '☀️' : '🌙';
  }
}

function saveSettings(partial) {
  const next = { ...getSettings(), ...partial };
  writeStore(STORAGE_KEYS.settings, next);
  applySettings(next);
  return next;
}

// Safe DOM builder — always uses textContent for scraped/AI strings.
function el(tag, props, ...children) {
  const node = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') {
        node.addEventListener(k.slice(2).toLowerCase(), v);
      } else if (v === true) {
        node.setAttribute(k, '');
      } else {
        node.setAttribute(k, String(v));
      }
    }
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.appendChild(
      typeof child === 'string' || typeof child === 'number'
        ? document.createTextNode(String(child))
        : child
    );
  }
  return node;
}

function svgIcon(paths) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of paths) {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  }
  return svg;
}

function coverImg(src, alt, className) {
  if (!src) return el('div', { class: className || 'cover-ph-sm', 'aria-hidden': 'true' });
  return el('img', {
    src,
    alt: alt || '',
    class: className || '',
    loading: 'lazy',
    referrerpolicy: 'no-referrer',
    onerror(e) {
      e.currentTarget.style.visibility = 'hidden';
    },
  });
}

async function apiGet(path) {
  const res = await fetch(path);
  let data = null;
  try {
    data = await res.json();
  } catch {
    // ignore JSON error
  }
  if (!res.ok) throw new Error(data?.error || `Lỗi kết nối (${res.status})`);
  return data;
}

function formatViews(n) {
  const v = Number(n || 0);
  if (!v) return '';
  if (v >= 1000) return `${(v / 1000).toFixed(1).replace(/\.0$/, '')}k lượt đọc`;
  return `${v} lượt đọc`;
}

function extractChapterNum(titleOrSlug) {
  const s = String(titleOrSlug || '').trim();
  const m = s.match(/ch(?:ương|uong)[\s:-]*(\d+)/i);
  return m ? Number.parseInt(m[1], 10) : null;
}

function setActiveTab(name) {
  for (const a of tabbarEl.querySelectorAll('.tab')) {
    a.classList.toggle('active', a.dataset.tab === name);
  }
}

function setReaderMode(on) {
  document.body.classList.toggle('in-reader', on);
  topbarEl.classList.toggle('hidden', on);
  tabbarEl.classList.toggle('hidden', on);
}

function stopAutoScroll() {
  if (autoScrollState?.rafId) cancelAnimationFrame(autoScrollState.rafId);
  autoScrollState = null;
  autoScrollBarEl?.remove();
  autoScrollBarEl = null;
  if (!tts.getState().active) tts.releaseWakeLock();
}

function cleanupReader() {
  infiniteObserver?.disconnect();
  infiniteObserver = null;
  activeChapObserver?.disconnect();
  activeChapObserver = null;
  progressBarEl?.remove();
  progressBarEl = null;
  stopAutoScroll();
  tts.stop();
  ttsBarEl?.remove();
  ttsBarEl = null;
  readerState = null;
}

function closeOverlay() {
  if (offlineAbort) {
    offlineAbort.abort();
    offlineAbort = null;
  }
  overlayEl.classList.add('hidden');
  overlayEl.replaceChildren();
}

overlayEl.addEventListener('click', (e) => {
  if (e.target === overlayEl) closeOverlay();
});

function showLoading(text = 'Đang tải...') {
  appEl.replaceChildren(el('div', { class: 'state', text }));
}

function showError(message, retryFn) {
  appEl.replaceChildren(
    el(
      'div',
      { class: 'state' },
      el('div', { text: message || 'Có lỗi xảy ra.' }),
      retryFn && el('button', { class: 'btn btn-primary', type: 'button', text: 'Thử lại', onClick: retryFn })
    )
  );
}

function bookHref(source, slug) {
  return `#/book/${encodeURIComponent(source || 'truyencv')}/${encodeURIComponent(slug)}`;
}

function readHref(source, bookSlug, chapterSlug) {
  return `#/read/${encodeURIComponent(source || 'truyencv')}/${encodeURIComponent(bookSlug)}/${encodeURIComponent(chapterSlug)}`;
}

function openSourcePickerSheet() {
  const active = getActiveSource();
  const selectSource = (id) => {
    setActiveSource(id);
    closeOverlay();
    const hash = location.hash || '#/home';
    if (hash.startsWith('#/ranking')) {
      location.hash = '#/ranking';
    } else {
      location.hash = '#/home';
    }
    router();
  };

  const rows = [
    el(
      'button',
      { class: `source-sheet-item${active === 'all' ? ' active' : ''}`, type: 'button', onClick: () => selectSource('all') },
      el(
        'div',
        { class: 'source-sheet-main' },
        el('span', { class: 'source-sheet-name', text: `🌐 Kho tổng hợp (${sourcesList.length} nguồn)` }),
        el('span', { class: 'source-sheet-sub', text: 'Gộp truyện nổi bật & mới cập nhật từ tất cả nguồn' })
      ),
      active === 'all' && el('span', { class: 'source-sheet-badge', text: 'Đang xem' })
    ),
    ...sourcesList.map((s) =>
      el(
        'button',
        { class: `source-sheet-item${active === s.id ? ' active' : ''}`, type: 'button', onClick: () => selectSource(s.id) },
        el(
          'div',
          { class: 'source-sheet-main' },
          el('span', { class: 'source-sheet-name', text: s.name }),
          el('span', { class: 'source-sheet-sub', text: s.tagline || s.url || '' })
        ),
        active === s.id && el('span', { class: 'source-sheet-badge', text: 'Đang xem' })
      )
    ),
  ];

  overlayEl.replaceChildren(
    el(
      'div',
      { class: 'sheet', role: 'dialog', 'aria-label': 'Chọn nguồn truyện' },
      el('div', { class: 'sheet-head' }, el('h2', { text: `Kho truyện (${sourcesList.length} nguồn)` }), el('button', { class: 'icon-btn', type: 'button', text: 'Đóng', onClick: closeOverlay })),
      el('div', { class: 'source-sheet-list' }, rows)
    )
  );
  overlayEl.classList.remove('hidden');
}

function buildSourceStrip(active, onSelect) {
  return el(
    'div',
    { class: 'source-strip', role: 'tablist', 'aria-label': 'Lọc nhanh nguồn truyện' },
    el('button', {
      class: `pill${active === 'all' ? ' active' : ''}`,
      type: 'button',
      text: `🌐 Tất cả (${sourcesList.length})`,
      onClick: () => onSelect('all'),
    }),
    ...sourcesList.map((s) =>
      el('button', {
        class: `pill${active === s.id ? ' active' : ''}`,
        type: 'button',
        text: s.name,
        onClick: () => onSelect(s.id),
      })
    )
  );
}

function renderTopbarSources() {
  const active = getActiveSource();
  topbarSourcesEl.replaceChildren(
    el('button', {
      class: 'src-picker-btn',
      type: 'button',
      text: active === 'all' ? `Tất cả (${sourcesList.length}) ▾` : `${sourceName(active)} ▾`,
      'aria-label': 'Mở danh sách chọn nguồn truyện',
      onClick: openSourcePickerSheet,
    })
  );
}

if (aiKeyBtn) {
  aiKeyBtn.addEventListener('click', () => openAiKeySheet());
}

themeToggleBtn.addEventListener('click', () => {
  const cur = getSettings().theme;
  saveSettings({ theme: cur === 'dark' || cur === 'oled' ? 'light' : 'dark' });
});

function renderBookRow(item, showSource = false) {
  const src = item.source || 'truyencv';
  const metaParts = [];
  if (item.author) metaParts.push(item.author);
  if (item.views) metaParts.push(formatViews(item.views));
  if (!metaParts.length && item.genres?.length) {
    metaParts.push(item.genres.slice(0, 2).map((g) => g.name).join(', '));
  }

  return el(
    'a',
    { class: 'book-row', href: bookHref(src, item.slug) },
    coverImg(item.cover, item.title),
    el(
      'div',
      { class: 'book-row-body' },
      el('div', { class: 'book-row-title' }, item.title, item.isFull && el('span', { class: 'badge-full', text: 'FULL' })),
      el(
        'div',
        { class: 'book-row-meta' },
        showSource && el('span', { class: 'source-tag', text: item.sourceName || sourceName(src) }),
        metaParts.join(' · ')
      )
    )
  );
}

function buildSectionHead(title, moreHref, moreLabel = 'Xem thêm ›') {
  return el(
    'div',
    { class: 'section-head' },
    el('h2', { class: 'section-title', text: title }),
    moreHref && el('a', { class: 'section-more', href: moreHref, text: moreLabel })
  );
}

/* ==================== VIP SHEETS ==================== */

async function openAiKeySheet(onSaved) {
  serverAiReady = await checkServerAiStatus();
  updateAiIndicator();

  const input = el('input', {
    class: 'key-input',
    type: 'password',
    placeholder: 'Dán Gemini API Key (AQ.... hoặc AIza...)',
    value: getUserGeminiKey(),
    autocomplete: 'off',
  });
  const statusEl = el('div', {
    class: 'detail-meta',
    text: serverAiReady
      ? '✅ Server Vercel đã cấu hình sẵn GEMINI_API_KEY (có thể dùng ngay hoặc dán key riêng).'
      : 'Key miễn phí lưu cục bộ trên máy này, KHÔNG bao giờ gửi vào file sao lưu.',
  });
  const testBtn = el('button', {
    class: 'btn',
    type: 'button',
    text: '🔍 Kiểm tra Key',
    async onClick() {
      const val = input.value.trim();
      if (!val && !serverAiReady) {
        statusEl.textContent = 'Hãy dán Gemini API Key trước khi kiểm tra.';
        return;
      }
      testBtn.disabled = true;
      statusEl.textContent = 'Đang kiểm tra kết nối Gemini...';
      try {
        const res = await testGeminiKey(val || undefined);
        statusEl.textContent = res.ok
          ? `✅ Kết nối thành công${res.model ? ` (${res.model})` : ''}! Bấm "Lưu Key" để sử dụng.`
          : `❌ ${res.error || 'Key không hoạt động'}`;
      } catch (err) {
        statusEl.textContent = `❌ ${err.message}`;
      } finally {
        testBtn.disabled = false;
      }
    },
  });

  overlayEl.replaceChildren(
    el(
      'div',
      { class: 'sheet', role: 'dialog', 'aria-label': 'Cài đặt Gemini AI' },
      el('div', { class: 'sheet-head' }, el('h2', { text: '✨ Gemini AI Miễn Phí' }), el('button', { class: 'icon-btn', type: 'button', text: 'Đóng', onClick: closeOverlay })),
      el(
        'div',
        { class: 'note-card' },
        el('div', { text: 'Dùng để: 🛠️ Sửa lỗi font / sai dấu / dịch lại chữ Trung sót & ✨ Làm mượt văn Convert.' }),
        el('div', { style: 'margin-top:6px;display:flex;gap:8px;align-items:center;flex-wrap:wrap' },
          el('span', { text: 'Bước 1:' }),
          el('a', {
            class: 'ai-link',
            href: 'https://aistudio.google.com/apikey',
            target: '_blank',
            rel: 'noopener noreferrer',
            text: 'Mở Google AI Studio lấy Key miễn phí ↗',
          })
        ),
        el('div', { style: 'margin-top:4px', text: 'Bước 2: Bấm "Create API key" → Copy → Dán vào ô bên dưới.' })
      ),
      statusEl,
      input,
      testBtn,
      el(
        'div',
        { class: 'detail-actions', style: 'margin-top:4px' },
        el('button', {
          class: 'btn btn-primary',
          type: 'button',
          text: 'Lưu Key',
          onClick() {
            setUserGeminiKey(input.value);
            updateAiIndicator();
            closeOverlay();
            onSaved?.();
          },
        }),
        el('button', {
          class: 'btn',
          type: 'button',
          text: 'Xóa Key',
          onClick() {
            setUserGeminiKey('');
            input.value = '';
            updateAiIndicator();
            statusEl.textContent = 'Đã xóa key trên thiết bị.';
          },
        })
      )
    )
  );
  overlayEl.classList.remove('hidden');
}

function openOfflineSheet({ source, bookSlug, startChapterSlug, bookTitle, autoStartCount = 0, onDone }) {
  const statusEl = el('div', { class: 'detail-meta', text: 'Đang kiểm tra bộ nhớ offline...' });
  const barTrack = el('div', { class: 'progress-track hidden' });
  const barFill = el('div', { class: 'progress-fill', style: 'width:0%' });
  barTrack.appendChild(barFill);

  const stopBtn = el('button', {
    class: 'btn hidden',
    type: 'button',
    text: 'Dừng tải',
    onClick() {
      offlineAbort?.abort();
      offlineAbort = null;
      stopBtn.classList.add('hidden');
    },
  });

  const refreshCount = () => {
    countOfflineChapters(source, bookSlug).then((n) => {
      statusEl.textContent = `Đã lưu sẵn ${n} chương trên máy cho "${bookTitle || bookSlug}".`;
    });
  };
  if (!autoStartCount) refreshCount();

  async function runDownload(count) {
    if (!startChapterSlug) {
      statusEl.textContent = 'Không xác định được chương bắt đầu.';
      return;
    }
    offlineAbort?.abort();
    offlineAbort = new AbortController();
    barTrack.classList.remove('hidden');
    stopBtn.classList.remove('hidden');
    barFill.style.width = '0%';
    statusEl.textContent = `Đang tải ${count} chương offline...`;

    try {
      const res = await downloadChaptersOffline({
        source,
        bookSlug,
        startChapterSlug,
        count,
        signal: offlineAbort.signal,
        onProgress({ done, total, currentTitle }) {
          barFill.style.width = `${Math.round((done / total) * 100)}%`;
          statusEl.textContent = `Đã tải ${done}/${total}: ${currentTitle}`;
        },
      });
      statusEl.textContent = `✅ Hoàn tất tải ${res.done} chương offline!`;
      onDone?.();
    } catch (err) {
      statusEl.textContent = err.name === 'AbortError' ? 'Đã dừng tải.' : `Lỗi: ${err.message}`;
    } finally {
      offlineAbort = null;
      stopBtn.classList.add('hidden');
    }
  }

  overlayEl.replaceChildren(
    el(
      'div',
      { class: 'sheet', role: 'dialog', 'aria-label': 'Tải chương Offline' },
      el('div', { class: 'sheet-head' }, el('h2', { text: '✈️ Tải sẵn đọc Offline' }), el('button', { class: 'icon-btn', type: 'button', text: 'Đóng', onClick: closeOverlay })),
      statusEl,
      el(
        'div',
        { class: 'offline-actions' },
        [10, 30, 50].map((n) =>
          el('button', { class: 'btn btn-primary', type: 'button', text: `Tải ${n}`, onClick: () => runDownload(n) })
        )
      ),
      barTrack,
      stopBtn
    )
  );
  overlayEl.classList.remove('hidden');
  if (autoStartCount > 0) runDownload(autoStartCount);
}

function buildBackupPayload() {
  // Never export Gemini API key.
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    library: readStore(STORAGE_KEYS.library, []),
    progress: readStore(STORAGE_KEYS.progress, {}),
    notes: readStore('tcv_notes', {}),
    settings: readStore(STORAGE_KEYS.settings, DEFAULT_SETTINGS),
    ...exportExtrasBackup(),
  };
}

function restoreBackupPayload(rawText) {
  let data;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error('Dữ liệu JSON không hợp lệ.');
  }
  if (!data || typeof data !== 'object' || (!Array.isArray(data.library) && typeof data.progress !== 'object')) {
    throw new Error('File/mã sao lưu không đúng định dạng.');
  }
  if (Array.isArray(data.library)) writeStore(STORAGE_KEYS.library, data.library);
  if (data.progress && typeof data.progress === 'object') writeStore(STORAGE_KEYS.progress, data.progress);
  if (data.notes && typeof data.notes === 'object') writeStore('tcv_notes', data.notes);
  if (data.settings && typeof data.settings === 'object') {
    writeStore(STORAGE_KEYS.settings, data.settings);
    applySettings(getSettings());
  }
  importExtrasBackup(data);
}

function openBackupSheet() {
  const statusEl = el('div', {
    class: 'detail-meta',
    text: 'Sao lưu Tủ truyện, chương đang đọc, ghi chú & giao diện (không gồm Gemini API Key).',
  });
  const pasteArea = el('textarea', {
    class: 'note-textarea',
    placeholder: 'Dán mã sao lưu JSON vào đây để khôi phục...',
  });

  const fileInput = el('input', {
    type: 'file',
    accept: '.json,application/json',
    class: 'hidden',
    async onChange() {
      const f = fileInput.files?.[0];
      if (!f) return;
      try {
        restoreBackupPayload(await f.text());
        statusEl.textContent = '✅ Đã khôi phục dữ liệu từ file!';
        renderLibrary();
      } catch (err) {
        statusEl.textContent = err.message;
      }
      fileInput.value = '';
    },
  });

  const exportFileBtn = el('button', {
    class: 'btn btn-primary',
    type: 'button',
    text: '⬇️ Tải file .json',
    onClick() {
      const json = JSON.stringify(buildBackupPayload(), null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `truyencv-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      statusEl.textContent = '✅ Đã tạo file sao lưu.';
    },
  });

  const copyBtn = el('button', {
    class: 'btn',
    type: 'button',
    text: '📋 Copy mã',
    async onClick() {
      const json = JSON.stringify(buildBackupPayload());
      pasteArea.value = json;
      try {
        await navigator.clipboard.writeText(json);
        statusEl.textContent = '✅ Đã copy mã sao lưu vào bộ nhớ tạm!';
      } catch {
        statusEl.textContent = 'Đã xuất mã vào ô bên dưới, hãy chọn tất cả và copy.';
      }
    },
  });

  const restoreTextBtn = el('button', {
    class: 'btn btn-primary',
    type: 'button',
    text: 'Khôi phục từ mã',
    onClick() {
      try {
        restoreBackupPayload(pasteArea.value);
        statusEl.textContent = '✅ Đã khôi phục thành công!';
        renderLibrary();
      } catch (err) {
        statusEl.textContent = err.message;
      }
    },
  });

  overlayEl.replaceChildren(
    el(
      'div',
      { class: 'sheet', role: 'dialog', 'aria-label': 'Sao lưu và khôi phục' },
      el('div', { class: 'sheet-head' }, el('h2', { text: '💾 Sao lưu / Khôi phục' }), el('button', { class: 'icon-btn', type: 'button', text: 'Đóng', onClick: closeOverlay })),
      statusEl,
      el('div', { class: 'detail-sub-actions' }, exportFileBtn, copyBtn),
      el('label', { class: 'btn file-label' }, '📂 Chọn file .json để khôi phục', fileInput),
      pasteArea,
      restoreTextBtn
    )
  );
  overlayEl.classList.remove('hidden');
}

function openGlossarySheet({ source, bookSlug, bookTitle, onChanged }) {
  let scope = bookSlug ? 'book' : 'global';
  const fromInput = el('input', { class: 'key-input', type: 'text', placeholder: 'Từ gốc (vd: Lâm Phóng)', autocomplete: 'off' });
  const toInput = el('input', { class: 'key-input', type: 'text', placeholder: 'Thay bằng (để trống = xóa)', autocomplete: 'off' });
  const listEl = el('div', { class: 'glossary-list' });
  const statusEl = el('div', { class: 'detail-meta', text: 'Áp dụng tức thì cho cả chữ lẫn giọng đọc TTS (0 tốn quota AI).' });

  const bookTab = el('button', { class: 'rank-tab', type: 'button', text: 'Truyện này', onClick: () => { scope = 'book'; syncTabs(); } });
  const globalTab = el('button', { class: 'rank-tab', type: 'button', text: 'Dùng chung', onClick: () => { scope = 'global'; syncTabs(); } });

  function renderRules() {
    const rules = getGlossaryRules(source, bookSlug, scope);
    if (!rules.length) {
      listEl.replaceChildren(el('div', { class: 'detail-meta', text: 'Chưa có quy tắc nào.' }));
      return;
    }
    listEl.replaceChildren(
      ...rules.map((r, i) =>
        el(
          'div',
          { class: 'glossary-row' },
          el('div', { style: 'min-width:0;overflow:hidden;text-overflow:ellipsis' }, r.from, el('span', { class: 'glossary-arrow', text: '→' }), r.to ? r.to : '(xóa)'),
          el('button', {
            class: 'tiny-btn',
            type: 'button',
            text: '✕',
            'aria-label': 'Xóa quy tắc',
            onClick() {
              const next = rules.filter((_, idx) => idx !== i);
              saveGlossaryRules(source, bookSlug, next, scope);
              renderRules();
              onChanged?.();
            },
          })
        )
      )
    );
  }

  function syncTabs() {
    bookTab.classList.toggle('active', scope === 'book');
    globalTab.classList.toggle('active', scope === 'global');
    renderRules();
  }

  const addBtn = el('button', {
    class: 'btn btn-primary',
    type: 'button',
    text: '+ Thêm quy tắc',
    onClick() {
      const from = fromInput.value.trim();
      const to = toInput.value;
      if (!from) {
        statusEl.textContent = 'Hãy nhập từ gốc cần thay.';
        return;
      }
      const cur = getGlossaryRules(source, bookSlug, scope);
      saveGlossaryRules(source, bookSlug, [{ from, to }, ...cur.filter((r) => r.from !== from)], scope);
      fromInput.value = '';
      toInput.value = '';
      statusEl.textContent = `✅ Đã thêm "${from}" → "${to || '(xóa)'}".`;
      renderRules();
      onChanged?.();
    },
  });

  overlayEl.replaceChildren(
    el(
      'div',
      { class: 'sheet', role: 'dialog', 'aria-label': 'Từ điển sửa tên Convert' },
      el('div', { class: 'sheet-head' }, el('h2', { text: '📖 Từ điển Convert' }), el('button', { class: 'icon-btn', type: 'button', text: 'Đóng', onClick: closeOverlay })),
      bookTitle && el('div', { class: 'detail-meta', text: bookTitle }),
      bookSlug && el('div', { class: 'rank-tabs', style: 'grid-template-columns:1fr 1fr' }, bookTab, globalTab),
      statusEl,
      fromInput,
      toInput,
      addBtn,
      listEl
    )
  );
  overlayEl.classList.remove('hidden');
  syncTabs();
}

function openNotebookSheet({ source, bookSlug, bookTitle, chapterTitle, contextText }) {
  const note = getBookNote(source, bookSlug) || {};
  const aiBox = el('div', { style: 'display:flex;flex-direction:column;gap:8px' });
  const statusEl = el('div', { class: 'detail-meta' });

  function renderAiContent(data) {
    const cards = [];
    if (data?.realm) {
      cards.push(el('div', { class: 'note-card' }, el('h3', { text: 'Cảnh giới hiện tại' }), el('div', { text: data.realm })));
    }
    if (data?.summary?.length) {
      cards.push(
        el(
          'div',
          { class: 'note-card' },
          el('h3', { text: 'Tóm tắt diễn biến' }),
          el('ul', null, data.summary.map((line) => el('li', { text: line })))
        )
      );
    }
    if (data?.characters?.length) {
      cards.push(
        el(
          'div',
          { class: 'note-card' },
          el('h3', { text: 'Nhân vật' }),
          el('ul', null, data.characters.map((c) => el('li', { text: c.role ? `${c.name}: ${c.role}` : c.name })))
        )
      );
    }
    if (data?.items?.length) {
      cards.push(
        el(
          'div',
          { class: 'note-card' },
          el('h3', { text: 'Bảo vật / Công pháp' }),
          el('ul', null, data.items.map((it) => el('li', { text: it })))
        )
      );
    }
    aiBox.replaceChildren(...cards);
  }

  renderAiContent(note);

  const personalInput = el('textarea', {
    class: 'note-textarea',
    placeholder: 'Ghi chú riêng của bạn (cảnh giới, tuyến nhân vật, chương hay...)...',
    value: note.personal || '',
  });
  personalInput.value = note.personal || '';

  const aiBtn = el('button', {
    class: 'btn btn-primary',
    type: 'button',
    text: '🧠 Cập nhật tóm tắt bằng AI',
    async onClick() {
      if (!contextText) {
        statusEl.textContent = 'Hãy mở 1 chương truyện để AI có nội dung tóm tắt.';
        return;
      }
      aiBtn.disabled = true;
      statusEl.textContent = 'AI đang đọc & tóm tắt cốt truyện...';
      try {
        const updated = await fetchRecap({ source, bookSlug, bookTitle, chapterTitle, text: contextText });
        renderAiContent(updated);
        statusEl.textContent = '✅ Đã cập nhật sổ tay AI!';
      } catch (err) {
        statusEl.textContent = err.message;
        if (/Gemini API Key/i.test(err.message)) {
          setTimeout(() => openAiKeySheet(), 400);
        }
      } finally {
        aiBtn.disabled = false;
      }
    },
  });

  const saveNoteBtn = el('button', {
    class: 'btn',
    type: 'button',
    text: 'Lưu ghi chú',
    onClick() {
      saveBookNote(source, bookSlug, { personal: personalInput.value });
      statusEl.textContent = '✅ Đã lưu ghi chú cá nhân.';
    },
  });

  // #5 Anti-spoiler AI Q&A
  const qaInput = el('input', {
    class: 'key-input',
    type: 'text',
    placeholder: 'Hỏi AI (vd: Lão tổ X là ai? Pháp bảo Y?)',
    autocomplete: 'off',
  });
  const qaOut = el('div');
  const qaBtn = el('button', {
    class: 'btn btn-primary',
    type: 'button',
    style: 'white-space:nowrap',
    text: 'Hỏi',
    async onClick() {
      const q = qaInput.value.trim();
      if (!q) return;
      const savedCtx = [
        note.realm ? `Cảnh giới: ${note.realm}` : '',
        note.summary?.length ? `Tóm tắt đã lưu: ${note.summary.join('; ')}` : '',
        note.characters?.length ? `Nhân vật: ${note.characters.map((c) => `${c.name}(${c.role})`).join(', ')}` : '',
        note.personal ? `Ghi chú riêng: ${note.personal}` : '',
        contextText || '',
      ].filter(Boolean).join('\n');
      if (!savedCtx) {
        qaOut.replaceChildren(el('div', { class: 'detail-meta', text: 'Hãy mở 1 chương truyện để AI có dữ liệu chống spoil.' }));
        return;
      }
      qaBtn.disabled = true;
      qaOut.replaceChildren(el('div', { class: 'detail-meta', text: 'AI đang tra lại các chương bạn vừa đọc...' }));
      try {
        const res = await askStoryAi({ bookTitle, chapterTitle, contextText: savedCtx, question: q });
        qaOut.replaceChildren(el('div', { class: 'qa-answer', text: res.answer || 'Chưa có câu trả lời.' }));
      } catch (err) {
        qaOut.replaceChildren(el('div', { class: 'detail-meta', text: err.message }));
        if (/Gemini API Key/i.test(err.message)) {
          setTimeout(() => openAiKeySheet(), 350);
        }
      } finally {
        qaBtn.disabled = false;
      }
    },
  });

  // #6 Highlights list
  const hlBox = el('div', { style: 'display:flex;flex-direction:column;gap:6px' });
  const renderHlList = () => {
    const items = getHighlights(source, bookSlug);
    if (!items.length) {
      hlBox.replaceChildren(el('div', { class: 'detail-meta', text: 'Chạm giữ đoạn văn khi đọc (hoặc nhấn đúp) để lưu trích dẫn hay.' }));
      return;
    }
    hlBox.replaceChildren(
      ...items.map((h) =>
        el(
          'div',
          { class: 'hl-item' },
          el('div', { text: h.text }),
          el(
            'div',
            { class: 'hl-foot' },
            h.chapterSlug
              ? el('a', { href: readHref(source, bookSlug, h.chapterSlug), onClick: closeOverlay, style: 'text-decoration:underline', text: h.chapterTitle || h.chapterSlug })
              : el('span', { text: h.chapterTitle || '' }),
            el('button', {
              class: 'tiny-btn',
              type: 'button',
              text: '✕',
              'aria-label': 'Xóa trích dẫn',
              onClick() {
                removeHighlight(source, bookSlug, h.id);
                renderHlList();
              },
            })
          )
        )
      )
    );
  };
  renderHlList();

  overlayEl.replaceChildren(
    el(
      'div',
      { class: 'sheet', role: 'dialog', 'aria-label': 'Sổ tay & Nhớ lại cốt truyện' },
      el('div', { class: 'sheet-head' }, el('h2', { text: '🧠 Sổ tay & Nhớ lại cốt truyện' }), el('button', { class: 'icon-btn', type: 'button', text: 'Đóng', onClick: closeOverlay })),
      aiBtn,
      statusEl,
      aiBox,
      el('div', { class: 'detail-meta', style: 'margin-top:4px;font-weight:700', text: '🤖 Hỏi đáp AI (chống spoil):' }),
      el('div', { class: 'qa-box' }, qaInput, qaBtn),
      qaOut,
      el('div', { class: 'detail-meta', style: 'margin-top:4px;font-weight:700', text: '🔖 Trích dẫn đã đánh dấu:' }),
      hlBox,
      el('div', { class: 'detail-meta', text: 'Ghi chú cá nhân:' }),
      personalInput,
      saveNoteBtn
    )
  );
  overlayEl.classList.remove('hidden');
}

async function handleSwitchSource({ source, title, chapterTitle, number }) {
  const num = number || extractChapterNum(chapterTitle) || 0;
  const body = el('div', { class: 'source-sheet-list' }, el('div', { class: 'state', text: `Đang dò "${title}" trên ${sourcesList.length - 1} nguồn khác...` }));

  overlayEl.replaceChildren(
    el(
      'div',
      { class: 'sheet', role: 'dialog', 'aria-label': 'Đổi nguồn đọc truyện' },
      el('div', { class: 'sheet-head' }, el('h2', { text: '🔗 Đổi nguồn đọc nhanh' }), el('button', { class: 'icon-btn', type: 'button', text: 'Đóng', onClick: closeOverlay })),
      el('div', { class: 'detail-meta', text: `${title}${num ? ` · Chương ${num}` : ''}` }),
      body
    )
  );
  overlayEl.classList.remove('hidden');

  try {
    const qs = new URLSearchParams({
      from: source,
      to: 'auto',
      title: title || '',
      number: num ? String(num) : '',
    });
    const res = await apiGet(`/api/switch-source?${qs.toString()}`);
    const list = Array.isArray(res?.alternatives) && res.alternatives.length
      ? res.alternatives
      : (res?.found ? [res] : []);

    if (!list.length) {
      body.replaceChildren(el('div', { class: 'state', text: 'Chưa tìm thấy truyện tương ứng ở các nguồn khác.' }));
      return;
    }

    body.replaceChildren(
      ...list.map((alt) =>
        el(
          'button',
          {
            class: 'source-sheet-item',
            type: 'button',
            onClick() {
              closeOverlay();
              if (alt.chapterSlug) {
                location.hash = readHref(alt.targetSource, alt.bookSlug, alt.chapterSlug);
              } else {
                location.hash = bookHref(alt.targetSource, alt.bookSlug);
              }
            },
          },
          el(
            'div',
            { class: 'source-sheet-main' },
            el('span', { class: 'source-sheet-name', text: alt.targetName || sourceName(alt.targetSource) }),
            el('span', { class: 'source-sheet-sub', text: `${alt.bookTitle} · ${alt.chapterTitle || 'Mở mục lục'}` })
          ),
          el('span', { class: 'source-sheet-badge', text: alt.chapterSlug ? 'Đúng chương' : 'Mục lục' })
        )
      )
    );
  } catch (err) {
    body.replaceChildren(el('div', { class: 'state', text: `Lỗi dò nguồn: ${err.message}` }));
  }
}

/* ==================== VIEWS ==================== */

async function renderHome(token) {
  setReaderMode(false);
  setActiveTab('home');
  renderTopbarSources();
  const src = getActiveSource();
  showLoading(src === 'all' ? `Đang tổng hợp từ ${sourcesList.length} nguồn...` : `Đang tải ${sourceName(src)}...`);

  try {
    const data = await apiGet(`/api/home?source=${encodeURIComponent(src)}`);
    if (token !== routeToken) return;

    const isAll = src === 'all';
    const metaSrc = isAll ? 'truyencv' : src;
    const filters = sourceMeta(metaSrc).filters || [];
    const tienHiep = filters.find((f) => /tiên hiệp/i.test(f.name)) || filters[0];
    const huyenHuyen = filters.find((f) => /huyền huyễn/i.test(f.name)) || filters[1] || filters[0];
    const page = el('div', { class: 'page' });

    page.appendChild(
      buildSourceStrip(src, (nextId) => {
        if (nextId === src) return;
        setActiveSource(nextId);
        renderHome(++routeToken);
      })
    );

    if (isAll && Array.isArray(data.activeSources)) {
      page.appendChild(
        el(
          'div',
          { class: 'mega-banner' },
          el('span', { text: `🌐 Kho tổng hợp: ${data.activeSources.length}/${data.totalSources || sourcesList.length} nguồn đang hoạt động` }),
          el('a', { href: '#/search?source=all', style: 'text-decoration:underline;white-space:nowrap', text: 'Tìm chung ›' })
        )
      );
    }

    page.appendChild(
      el(
        'div',
        { class: 'icon-menu' },
        el('a', { class: 'icon-item', href: '#/ranking' }, el('span', { class: 'icon-box' }, svgIcon(['M8 21h8', 'M12 17v4', 'M7 4h10v5a5 5 0 0 1-10 0V4z'])), el('span', { text: 'Xếp hạng' })),
        tienHiep && el('a', { class: 'icon-item', href: `#/list/${metaSrc}/${tienHiep.type}/${tienHiep.slug}` }, el('span', { class: 'icon-box' }, svgIcon(['M12 2L4 7v6c0 5 3.5 8.5 8 9 4.5-.5 8-4 8-9V7l-8-5z'])), el('span', { text: 'Tiên Hiệp' })),
        huyenHuyen && el('a', { class: 'icon-item', href: `#/list/${metaSrc}/${huyenHuyen.type}/${huyenHuyen.slug}` }, el('span', { class: 'icon-box' }, svgIcon(['M13 2L3 14h9l-1 8 10-12h-9l1-8z'])), el('span', { text: 'Huyền Huyễn' })),
        el('a', { class: 'icon-item', href: '#/list/truyenfull/danh-sach/truyen-full' }, el('span', { class: 'icon-box' }, svgIcon(['M20 6L9 17l-5-5'])), el('span', { text: 'Truyện Full' }))
      )
    );

    if (data.hot?.length) {
      page.appendChild(buildSectionHead(isAll ? 'Nổi bật toàn kho' : 'Truyện nổi bật', '#/ranking'));
      page.appendChild(
        el(
          'div',
          { class: 'hot-strip' },
          data.hot.map((b, i) => {
            const bSrc = b.source || metaSrc;
            return el(
              'a',
              { class: 'hot-card', href: bookHref(bSrc, b.slug) },
              el(
                'div',
                { class: 'hot-cover-wrap' },
                coverImg(b.cover, b.title),
                i < 3 && el('span', { class: `rank-badge rank-${i + 1}`, text: `#${i + 1}` })
              ),
              el('span', { class: 'hot-card-title', text: b.title }),
              isAll && el('span', { class: 'latest-time', style: 'font-size:10.5px', text: b.sourceName || sourceName(bSrc) })
            );
          })
        )
      );
    }

    if (filters.length) {
      page.appendChild(buildSectionHead('Thể loại'));
      page.appendChild(
        el(
          'div',
          { class: 'pills' },
          filters.map((f) =>
            el('a', { class: 'pill', href: `#/list/${encodeURIComponent(metaSrc)}/${encodeURIComponent(f.type)}/${encodeURIComponent(f.slug)}`, text: f.name })
          )
        )
      );
    }

    if (data.updated?.length) {
      page.appendChild(buildSectionHead(isAll ? 'Mới cập nhật (đa nguồn)' : 'Mới cập nhật'));
      page.appendChild(
        el(
          'div',
          { class: 'latest-list' },
          data.updated.map((u) => {
            const uSrc = u.source || metaSrc;
            return el(
              'a',
              { class: 'latest-row', href: bookHref(uSrc, u.slug) },
              el(
                'div',
                { class: 'latest-main' },
                el('div', { class: 'latest-title', text: u.title }),
                el(
                  'div',
                  { class: 'latest-meta' },
                  isAll && el('span', { class: 'source-tag', text: u.sourceName || sourceName(uSrc) }),
                  [u.author, u.genres?.map((g) => g.name).join(', ')].filter(Boolean).join(' · ') || sourceName(uSrc)
                )
              ),
              (u.updatedAt || u.chapterText) && el('span', { class: 'latest-time', text: u.updatedAt || u.chapterText })
            );
          })
        )
      );
    }

    appEl.replaceChildren(page);
  } catch (err) {
    if (token !== routeToken) return;
    showError(err.message, () => renderHome(++routeToken));
  }
}

async function renderRanking(token, tab = 'views', range = 'all_time', pageNum = 1) {
  setReaderMode(false);
  setActiveTab('ranking');
  renderTopbarSources();
  const active = getActiveSource();
  const src = active === 'all' ? 'truyencv' : active;
  showLoading(`Đang tải bảng xếp hạng ${sourceName(src)}...`);

  const tabs = [
    { id: 'views', label: 'Đọc nhiều' },
    { id: 'nominated', label: 'Đề cử' },
    { id: 'comments', label: 'Bình luận' },
  ];
  const ranges = [
    { id: 'all_time', label: 'Mọi lúc' },
    { id: 'month', label: 'Tháng' },
    { id: 'week', label: 'Tuần' },
    { id: 'day', label: 'Ngày' },
  ];

  const page = el(
    'div',
    { class: 'page' },
    el('div', { class: 'page-header' }, el('h1', { text: 'Bảng xếp hạng' }), el('span', { class: 'source-tag', text: sourceName(src) })),
    buildSourceStrip(src, (nextId) => {
      if (nextId === 'all') {
        setActiveSource('all');
        location.hash = '#/home';
        return;
      }
      setActiveSource(nextId);
      renderRanking(++routeToken, tab, range, 1);
    }),
    el('div', { class: 'rank-tabs' }, tabs.map((t) => el('button', { class: `rank-tab${tab === t.id ? ' active' : ''}`, type: 'button', text: t.label, onClick: () => { location.hash = `#/ranking?tab=${t.id}&range=${range}&page=1`; } }))),
    src === 'truyencv' && el('div', { class: 'pills' }, ranges.map((r) => el('button', { class: `pill${range === r.id ? ' active' : ''}`, type: 'button', text: r.label, onClick: () => { location.hash = `#/ranking?tab=${tab}&range=${r.id}&page=1`; } })))
  );

  try {
    const qs = new URLSearchParams({ source: src, tab, range, page: String(pageNum) });
    const data = await apiGet(`/api/ranking?${qs.toString()}`);
    if (token !== routeToken) return;

    if (!data.items?.length) {
      page.appendChild(el('div', { class: 'state', text: 'Chưa có dữ liệu cho mục xếp hạng này.' }));
    } else {
      page.appendChild(
        el(
          'div',
          { class: 'rank-list' },
          data.items.map((item, i) => {
            const rank = item.rank || (pageNum - 1) * 20 + i + 1;
            const metaParts = [];
            if (item.author) metaParts.push(item.author);
            if (item.views) metaParts.push(formatViews(item.views));
            if (tab === 'comments' && item.comments) metaParts.push(`${item.comments} bình luận`);
            return el(
              'a',
              { class: 'rank-item', href: bookHref(src, item.slug) },
              el('span', { class: `rank-num${rank <= 3 ? ` top-${rank}` : ''}`, text: String(rank) }),
              coverImg(item.cover, item.title),
              el(
                'div',
                { class: 'book-row-body' },
                el('div', { class: 'book-row-title', text: item.title }),
                el('div', { class: 'book-row-meta', text: metaParts.join(' · ') || item.genres?.slice(0, 2).map((g) => g.name).join(', ') })
              )
            );
          })
        )
      );
      page.appendChild(
        el(
          'div',
          { class: 'pager' },
          el('button', { class: 'btn', type: 'button', disabled: pageNum <= 1, text: '‹ Trước', onClick: () => { location.hash = `#/ranking?tab=${tab}&range=${range}&page=${pageNum - 1}`; } }),
          el('span', { class: 'pager-info', text: `Trang ${pageNum} / ${data.maxPage || 1}` }),
          el('button', { class: 'btn btn-primary', type: 'button', disabled: !data.hasNext, text: 'Sau ›', onClick: () => { location.hash = `#/ranking?tab=${tab}&range=${range}&page=${pageNum + 1}`; } })
        )
      );
    }
    appEl.replaceChildren(page);
    window.scrollTo(0, 0);
  } catch (err) {
    if (token !== routeToken) return;
    showError(err.message, () => renderRanking(++routeToken, tab, range, pageNum));
  }
}

async function renderList(token, source, type, slug, pageNum = 1) {
  setReaderMode(false);
  setActiveTab('home');
  renderTopbarSources();
  showLoading(`Đang tải từ ${sourceName(source)}...`);

  try {
    const qs = new URLSearchParams({ source, type, slug, page: String(pageNum) });
    const data = await apiGet(`/api/list?${qs.toString()}`);
    if (token !== routeToken) return;

    const page = el(
      'div',
      { class: 'page' },
      el('div', { class: 'page-header' }, el('a', { class: 'icon-btn', href: '#/home', 'aria-label': 'Quay lại' }, svgIcon(['M15 18l-6-6 6-6'])), el('h1', { style: 'flex:1', text: data.heading || slug }), el('span', { class: 'source-tag', text: sourceName(source) })),
      data.items?.length ? el('div', { class: 'list' }, data.items.map((item) => renderBookRow({ ...item, source }, false))) : el('div', { class: 'state', text: 'Không có truyện nào.' }),
      el(
        'div',
        { class: 'pager' },
        el('button', { class: 'btn', type: 'button', disabled: pageNum <= 1, text: '‹ Trước', onClick: () => { location.hash = `#/list/${encodeURIComponent(source)}/${encodeURIComponent(type)}/${encodeURIComponent(slug)}?page=${pageNum - 1}`; } }),
        el('span', { class: 'pager-info', text: `Trang ${pageNum} / ${data.maxPage || pageNum}` }),
        el('button', { class: 'btn btn-primary', type: 'button', disabled: !data.hasNext, text: 'Sau ›', onClick: () => { location.hash = `#/list/${encodeURIComponent(source)}/${encodeURIComponent(type)}/${encodeURIComponent(slug)}?page=${pageNum + 1}`; } })
      )
    );
    appEl.replaceChildren(page);
    window.scrollTo(0, 0);
  } catch (err) {
    if (token !== routeToken) return;
    showError(err.message, () => renderList(++routeToken, source, type, slug, pageNum));
  }
}

async function renderSearch(token, query = '', source = 'all', pageNum = 1) {
  setReaderMode(false);
  setActiveTab('search');
  renderTopbarSources();

  const input = el('input', { class: 'search-input', type: 'search', name: 'q', placeholder: 'Tìm tên truyện, tác giả...', value: query, autocomplete: 'off' });
  const filterBar = el('div', { class: 'pills' }, [
    el('button', { class: `pill${source === 'all' ? ' active' : ''}`, type: 'button', text: 'Tất cả', onClick: () => { const q = input.value.trim(); location.hash = q ? `#/search?q=${encodeURIComponent(q)}&source=all` : '#/search?source=all'; } }),
    ...sourcesList.map((s) => el('button', { class: `pill${source === s.id ? ' active' : ''}`, type: 'button', text: s.name, onClick: () => { const q = input.value.trim(); location.hash = q ? `#/search?q=${encodeURIComponent(q)}&source=${s.id}` : `#/search?source=${s.id}`; } })),
  ]);

  const form = el('form', { class: 'search-form', onSubmit(e) { e.preventDefault(); const q = input.value.trim(); if (q) location.hash = `#/search?q=${encodeURIComponent(q)}&source=${encodeURIComponent(source)}`; } }, input, el('button', { class: 'btn btn-primary', type: 'submit', text: 'Tìm' }));
  const resultsBox = el('div');
  appEl.replaceChildren(el('div', { class: 'page' }, el('div', { class: 'page-header' }, el('h1', { text: 'Tìm kiếm & Thể loại' })), form, filterBar, resultsBox));

  if (!query) {
    const activeSrc = source === 'all' ? getActiveSource() : source;
    const filters = sourceMeta(activeSrc).filters || [];
    if (filters.length) {
      resultsBox.appendChild(buildSectionHead(`Thể loại ${sourceName(activeSrc)}`));
      resultsBox.appendChild(el('div', { class: 'genre-grid' }, filters.map((f) => el('a', { class: 'pill', style: 'justify-content:center', href: `#/list/${encodeURIComponent(activeSrc)}/${encodeURIComponent(f.type)}/${encodeURIComponent(f.slug)}`, text: f.name }))));
    }
    return;
  }

function normTitleKey(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function groupSearchItems(items) {
  const groups = [];
  const byKey = new Map();
  for (const item of items || []) {
    const src = item.source || 'truyencv';
    const key = normTitleKey(item.title) || `${src}:${item.slug}`;
    let g = byKey.get(key);
    if (!g) {
      g = {
        title: item.title,
        cover: item.cover || '',
        author: item.author || '',
        isFull: Boolean(item.isFull),
        entries: [],
      };
      byKey.set(key, g);
      groups.push(g);
    } else {
      if (!g.cover && item.cover) g.cover = item.cover;
      if (!g.author && item.author) g.author = item.author;
      if (item.isFull) g.isFull = true;
    }
    if (!g.entries.some((e) => e.source === src)) {
      g.entries.push({ source: src, sourceName: item.sourceName || sourceName(src), slug: item.slug });
    }
  }
  return groups;
}

function renderGroupedBookCard(group) {
  const primary = group.entries[0];
  return el(
    'div',
    { class: 'grouped-card' },
    el(
      'a',
      { class: 'grouped-main', href: bookHref(primary.source, primary.slug) },
      coverImg(group.cover, group.title),
      el(
        'div',
        { class: 'book-row-body' },
        el('div', { class: 'book-row-title' }, group.title, group.isFull && el('span', { class: 'badge-full', text: 'FULL' })),
        el('div', { class: 'book-row-meta', text: group.author || `Có trên ${group.entries.length} nguồn` })
      )
    ),
    el(
      'div',
      { class: 'src-chips' },
      group.entries.map((e) =>
        el('a', { class: 'src-chip', href: bookHref(e.source, e.slug), text: e.sourceName })
      )
    )
  );
}

  resultsBox.appendChild(el('div', { class: 'state', text: source === 'all' ? `Đang tìm trên ${sourcesList.length} nguồn truyện...` : 'Đang tìm truyện...' }));
  try {
    const qs = new URLSearchParams({ q: query, source, page: String(pageNum) });
    const data = await apiGet(`/api/search?${qs.toString()}`);
    if (token !== routeToken) return;
    if (!data.items?.length) {
      resultsBox.replaceChildren(el('div', { class: 'state', text: `Không tìm thấy kết quả cho "${query}".` }));
      return;
    }
    const counts = Array.isArray(data.sourceCounts) ? data.sourceCounts.filter((c) => c.count > 0) : [];
    if (source === 'all') {
      const groups = groupSearchItems(data.items);
      const summaryEl = el(
        'div',
        { class: 'source-counts' },
        `Gom thành ${groups.length} bộ từ ${counts.length}/${sourcesList.length} nguồn: `,
        counts.map((c) => el('span', { class: 'source-tag', text: `${c.name} (${c.count})` }))
      );
      resultsBox.replaceChildren(
        summaryEl,
        el('div', { class: 'list' }, groups.map((g) => renderGroupedBookCard(g)))
      );
      return;
    }
    resultsBox.replaceChildren(
      el('div', { class: 'list' }, data.items.map((item) => renderBookRow({ ...item, source: item.source || source }, false)))
    );
  } catch (err) {
    if (token !== routeToken) return;
    resultsBox.replaceChildren(el('div', { class: 'state', text: err.message }));
  }
}

function renderLibrary() {
  setReaderMode(false);
  setActiveTab('library');
  renderTopbarSources();
  const radar = getRadarMap();
  const progressRaw = Object.values(getProgressMap());
  const progress = progressRaw.sort((a, b) => {
    const an = radar[bookKey(a.source, a.slug)]?.newCount || 0;
    const bn = radar[bookKey(b.source, b.slug)]?.newCount || 0;
    if ((an > 0) !== (bn > 0)) return bn - an;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });
  const saved = getLibrary().sort((a, b) => {
    const an = radar[bookKey(a.source, a.slug)]?.newCount || 0;
    const bn = radar[bookKey(b.source, b.slug)]?.newCount || 0;
    return (bn > 0 ? 1 : 0) - (an > 0 ? 1 : 0);
  });

  const stats = getReadingStats();
  const radarStatus = el('div', { class: 'detail-meta', style: 'margin-bottom:8px' });
  const scanBtn = el('button', {
    class: 'btn btn-primary',
    style: 'min-height:36px;padding:0 10px;font-size:12.5px',
    type: 'button',
    text: '🔔 Quét mới',
    async onClick() {
      const seen = new Set();
      const targets = [];
      for (const p of progress) {
        const k = bookKey(p.source, p.slug);
        if (seen.has(k)) continue;
        seen.add(k);
        targets.push({
          source: p.source || 'truyencv',
          slug: p.slug,
          lastChapterSlug: p.chapterSlug || '',
          lastChapterTitle: p.chapterTitle || '',
          lastChapterNumber: extractChapterNum(p.chapterTitle) || 0,
        });
      }
      for (const b of saved) {
        const k = bookKey(b.source, b.slug);
        if (seen.has(k)) continue;
        seen.add(k);
        targets.push({ source: b.source || 'truyencv', slug: b.slug, lastChapterSlug: '', lastChapterTitle: '', lastChapterNumber: 0 });
      }
      if (!targets.length) return;
      scanBtn.disabled = true;
      radarStatus.textContent = `Đang quét chương mới cho ${targets.length} truyện...`;
      try {
        const nextMap = await scanLibraryUpdates(targets);
        const withNew = Object.values(nextMap).filter((r) => r?.newCount > 0).length;
        renderLibrary();
        showToast(withNew > 0 ? `🔔 Có ${withNew} truyện có chương mới!` : '✅ Đã kiểm tra — chưa có chương mới.');
      } catch (err) {
        radarStatus.textContent = err.message;
        scanBtn.disabled = false;
      }
    },
  });

  const page = el(
    'div',
    { class: 'page' },
    el(
      'div',
      { class: 'page-header' },
      el('h1', { style: 'flex:1', text: 'Tủ truyện' }),
      (progress.length > 0 || saved.length > 0) && scanBtn,
      el('button', { class: 'btn', style: 'min-height:36px;padding:0 10px;font-size:12.5px', type: 'button', text: '💾 Sao lưu', onClick: openBackupSheet })
    ),
    el(
      'div',
      { class: 'stats-card' },
      el(
        'div',
        { class: 'stats-grid' },
        el('div', { class: 'stat-cell' }, el('span', { class: 'stat-val', text: String(stats.todayChapters) }), el('span', { class: 'stat-lbl', text: 'Hôm nay' })),
        el('div', { class: 'stat-cell' }, el('span', { class: 'stat-val', text: String(stats.weekChapters) }), el('span', { class: 'stat-lbl', text: '7 ngày' })),
        el('div', { class: 'stat-cell' }, el('span', { class: 'stat-val', text: `${stats.streakDays}d` }), el('span', { class: 'stat-lbl', text: 'Chuỗi ngày' })),
        el('div', { class: 'stat-cell' }, el('span', { class: 'stat-val', text: String(stats.totalChapters) }), el('span', { class: 'stat-lbl', text: 'Tổng ch.' }))
      )
    ),
    radarStatus
  );

  if (!progress.length && !saved.length) {
    page.appendChild(el('div', { class: 'state' }, el('div', { text: 'Tủ truyện đang trống.' }), el('a', { class: 'btn btn-primary', href: '#/home', text: 'Khám phá truyện' })));
    appEl.replaceChildren(page);
    return;
  }

  if (progress.length) {
    page.appendChild(buildSectionHead('Đang đọc gần đây'));
    page.appendChild(
      el(
        'div',
        { class: 'list' },
        progress.map((p) => {
          const info = radar[bookKey(p.source, p.slug)];
          const badge = info?.newCount > 0
            ? el('a', {
              class: 'badge-new',
              href: info.latestSlug ? readHref(p.source, p.slug, info.latestSlug) : bookHref(p.source, p.slug),
              text: `+${info.newCount} mới`,
            })
            : null;
          return el(
            'div',
            { class: 'book-row' },
            el(
              'a',
              { href: readHref(p.source, p.slug, p.chapterSlug), style: 'display:flex;align-items:center;gap:12px;flex:1;min-width:0' },
              coverImg(p.cover, p.title),
              el(
                'div',
                { class: 'book-row-body' },
                el('div', { class: 'book-row-title' }, p.title || p.slug, badge),
                el('div', { class: 'book-row-meta' }, el('span', { class: 'source-tag', text: sourceName(p.source) }), p.chapterTitle || p.chapterSlug)
              )
            ),
            el('button', { class: 'tiny-btn', type: 'button', 'aria-label': 'Xóa', text: '✕', onClick() { removeProgress(p.source, p.slug); renderLibrary(); } })
          );
        })
      )
    );
  }

  if (saved.length) {
    page.appendChild(buildSectionHead('Truyện đã lưu'));
    page.appendChild(el('div', { class: 'list' }, saved.map((b) => renderBookRow(b, true))));
  }

  appEl.replaceChildren(page);
}

async function fetchBook(source, slug) {
  const key = bookKey(source, slug);
  if (bookCache.has(key)) return bookCache.get(key);
  const data = await apiGet(`/api/book?source=${encodeURIComponent(source)}&slug=${encodeURIComponent(slug)}`);
  bookCache.set(key, data);
  return data;
}

function buildChapterRows(chapters, source, currentSlug) {
  if (!chapters.length) return el('div', { class: 'state', text: 'Không tìm thấy chương phù hợp.' });
  return el(
    'div',
    { class: 'chap-list' },
    chapters.map((c) =>
      el(
        'a',
        { class: `chap-row${currentSlug === c.chapterSlug ? ' current' : ''}`, href: readHref(source, c.bookSlug, c.chapterSlug) },
        el('span', { class: 'chap-name', text: c.locked ? `🔒 ${c.title}` : c.title }),
        c.createdAt && el('span', { class: 'chap-time', text: c.createdAt })
      )
    )
  );
}

async function renderBook(token, source, slug) {
  setReaderMode(false);
  setActiveTab('');
  renderTopbarSources();
  showLoading(`Đang tải thông tin từ ${sourceName(source)}...`);

  try {
    const book = await fetchBook(source, slug);
    if (token !== routeToken) return;

    const progress = getProgress(source, slug);
    const startSlug = progress?.chapterSlug || book.firstChapter?.chapterSlug || book.chapters?.[0]?.chapterSlug || '';
    const primaryTarget = progress?.chapterSlug
      ? { bookSlug: slug, chapterSlug: progress.chapterSlug, label: 'Đọc tiếp' }
      : book.firstChapter
        ? { bookSlug: book.firstChapter.bookSlug, chapterSlug: book.firstChapter.chapterSlug, label: 'Đọc từ Chương 1' }
        : null;

    const saveBtn = el('button', {
      class: 'btn',
      type: 'button',
      text: isSaved(source, slug) ? 'Đã lưu' : 'Lưu tủ',
      onClick() {
        saveBtn.textContent = toggleSaved({ ...book, source }) ? 'Đã lưu' : 'Lưu tủ';
      },
    });

    const descEl = book.description ? el('div', { class: 'desc-box desc-clamped', text: book.description }) : null;
    if (descEl) descEl.addEventListener('click', () => descEl.classList.toggle('desc-clamped'));

    let chapPage = 1;
    let reversed = false;
    let currentChapters = book.chapters || [];
    const listWrap = el('div');

    function drawChapters(itemsOverride) {
      const list = itemsOverride || (reversed ? [...currentChapters].reverse() : currentChapters);
      listWrap.replaceChildren(buildChapterRows(list, source, progress?.chapterSlug));
    }

    const totalPages = Math.max(1, book.totalPages || 1);
    const pageSelect = el(
      'select',
      {
        'aria-label': 'Chọn trang danh sách chương',
        async onChange() {
          chapPage = Number.parseInt(pageSelect.value, 10) || 1;
          listWrap.replaceChildren(el('div', { class: 'state', text: 'Đang tải danh sách chương...' }));
          try {
            if (chapPage === 1) currentChapters = book.chapters || [];
            else {
              const qs = new URLSearchParams({ source, slug, bid: book.bookId || slug, page: String(chapPage) });
              currentChapters = (await apiGet(`/api/chapters?${qs.toString()}`)).chapters || [];
            }
            drawChapters();
          } catch (err) {
            listWrap.replaceChildren(el('div', { class: 'state', text: err.message }));
          }
        },
      },
      Array.from({ length: totalPages }, (_, i) => el('option', { value: i + 1, text: `Trang ${i + 1} / ${totalPages}` }))
    );

    const chapSearchInput = el('input', { class: 'search-input', type: 'search', placeholder: 'Tìm số hoặc tên chương...', style: 'min-height:40px;font-size:14px' });
    const chapSearchForm = el(
      'form',
      {
        class: 'search-form',
        style: 'margin-bottom:8px',
        async onSubmit(e) {
          e.preventDefault();
          const q = chapSearchInput.value.trim();
          if (!q) return drawChapters();
          if (sourceMeta(source).hasChapterSearch && book.bookId) {
            listWrap.replaceChildren(el('div', { class: 'state', text: 'Đang tìm chương...' }));
            try {
              const qs = new URLSearchParams({ source, bid: book.bookId, slug, q, page: '1' });
              drawChapters((await apiGet(`/api/search-chapters?${qs.toString()}`)).chapters || []);
            } catch (err) {
              listWrap.replaceChildren(el('div', { class: 'state', text: err.message }));
            }
          } else {
            const ql = q.toLowerCase();
            drawChapters(currentChapters.filter((c) => c.title.toLowerCase().includes(ql)));
          }
        },
      },
      chapSearchInput,
      el('button', { class: 'btn btn-primary', style: 'min-height:40px', type: 'submit', text: 'Tìm' })
    );

    const sortBtn = el('button', { class: 'btn', style: 'min-height:40px', type: 'button', text: 'Đảo thứ tự', onClick() { reversed = !reversed; drawChapters(); } });
    drawChapters();

    const offlineMeta = el('div', { class: 'detail-meta', text: 'Chưa tải chương offline nào.' });
    const refreshOfflineMeta = () => {
      countOfflineChapters(source, slug).then((n) => {
        offlineMeta.textContent = n > 0 ? `Đã lưu sẵn ${n} chương đọc offline trên máy.` : 'Chưa tải chương offline nào.';
      });
    };
    refreshOfflineMeta();

    const page = el(
      'div',
      { class: 'page' },
      el('div', { class: 'page-header' }, el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Quay lại', onClick: () => history.back() }, svgIcon(['M15 18l-6-6 6-6'])), el('div', { style: 'flex:1' }), el('span', { class: 'source-tag', text: sourceName(source) })),
      el(
        'div',
        { class: 'detail-card' },
        el(
          'div',
          { class: 'detail-hero' },
          coverImg(book.cover, book.title, 'detail-cover'),
          el(
            'div',
            { class: 'detail-info' },
            el('h1', { text: book.title }),
            book.author && el('div', { class: 'detail-meta', text: `Tác giả: ${book.author}` }),
            book.chapterCount > 0 && el('div', { class: 'detail-meta', text: `Số chương: ${book.chapterCount}` }),
            book.status && el('div', { class: 'detail-meta', text: `Trạng thái: ${book.status}` }),
            book.genres?.length > 0 && el('div', { class: 'detail-genres' }, book.genres.slice(0, 5).map((g) => (g.slug ? el('a', { class: 'genre-chip', href: `#/list/${source}/the-loai/${g.slug}`, text: g.name }) : el('span', { class: 'genre-chip', text: g.name }))))
          )
        ),
        el('div', { class: 'detail-actions' }, primaryTarget && el('a', { class: 'btn btn-primary', href: readHref(source, primaryTarget.bookSlug, primaryTarget.chapterSlug), text: primaryTarget.label }), saveBtn),
        el(
          'div',
          { class: 'detail-sub-actions' },
          book.firstChapter && el('a', { class: 'btn', href: readHref(source, book.firstChapter.bookSlug, book.firstChapter.chapterSlug), text: 'Chương 1' }),
          el('button', { class: 'btn', type: 'button', text: '🧠 Sổ tay', onClick: () => openNotebookSheet({ source, bookSlug: slug, bookTitle: book.title, contextText: book.description || '' }) }),
          el('button', { class: 'btn', type: 'button', style: 'grid-column:span 2', text: '📖 Từ điển Convert (sửa tên / lọc rác)', onClick: () => openGlossarySheet({ source, bookSlug: slug, bookTitle: book.title }) })
        )
      ),
      startSlug &&
        el(
          'div',
          { class: 'offline-box' },
          offlineMeta,
          el(
            'div',
            { class: 'offline-actions' },
            [10, 30, 50].map((n) =>
              el('button', {
                class: 'btn',
                type: 'button',
                text: `✈️ Tải ${n}`,
                onClick: () => openOfflineSheet({
                  source,
                  bookSlug: slug,
                  startChapterSlug: startSlug,
                  bookTitle: book.title,
                  autoStartCount: n,
                  onDone: refreshOfflineMeta,
                }),
              })
            )
          )
        ),
      descEl,
      buildSectionHead('Danh sách chương'),
      chapSearchForm,
      (totalPages > 1 || currentChapters.length > 1) && el('div', { class: 'chapter-tools' }, totalPages > 1 && pageSelect, sortBtn),
      listWrap
    );

    appEl.replaceChildren(page);
    window.scrollTo(0, 0);
  } catch (err) {
    if (token !== routeToken) return;
    showError(err.message, () => renderBook(++routeToken, source, slug));
  }
}

/* ==================== SETTINGS & DRAWER ==================== */

function openSettingsSheet() {
  let s = getSettings();
  const sizeVal = el('span', { class: 'stepper-val', text: `${s.fontSize}px` });
  const lhVal = el('span', { class: 'stepper-val', text: s.lineHeight.toFixed(2) });

  const swatchBtns = Object.entries(THEMES).map(([key, t]) =>
    el('button', {
      class: `swatch${s.theme === key ? ' active' : ''}`,
      type: 'button',
      style: `background:${t.bg};color:${t.fg}`,
      text: t.label,
      onClick() {
        s = saveSettings({ theme: key });
        swatchBtns.forEach((b, i) => b.classList.toggle('active', Object.keys(THEMES)[i] === key));
      },
    })
  );

  const fontSystemBtn = el('button', {
    class: `btn${s.font !== 'serif' ? ' btn-primary' : ''}`,
    type: 'button',
    text: 'Hệ thống',
    onClick() {
      s = saveSettings({ font: 'system' });
      fontSystemBtn.classList.add('btn-primary');
      fontSerifBtn.classList.remove('btn-primary');
    },
  });

  const fontSerifBtn = el('button', {
    class: `btn${s.font === 'serif' ? ' btn-primary' : ''}`,
    type: 'button',
    style: 'font-family:Georgia,serif',
    text: 'Serif',
    onClick() {
      s = saveSettings({ font: 'serif' });
      fontSerifBtn.classList.add('btn-primary');
      fontSystemBtn.classList.remove('btn-primary');
    },
  });

  const infBtn = el('button', {
    class: `btn${s.infiniteScroll ? ' btn-primary' : ''}`,
    type: 'button',
    text: s.infiniteScroll ? 'Đang bật' : 'Đang tắt',
    onClick() {
      s = saveSettings({ infiniteScroll: !s.infiniteScroll });
      infBtn.classList.toggle('btn-primary', s.infiniteScroll);
      infBtn.textContent = s.infiniteScroll ? 'Đang bật' : 'Đang tắt';
    },
  });

  const tapBtn = el('button', {
    class: `btn${s.tapTurnPage ? ' btn-primary' : ''}`,
    type: 'button',
    text: s.tapTurnPage ? 'Đang bật' : 'Đang tắt',
    onClick() {
      s = saveSettings({ tapTurnPage: !s.tapTurnPage });
      tapBtn.classList.toggle('btn-primary', s.tapTurnPage);
      tapBtn.textContent = s.tapTurnPage ? 'Đang bật' : 'Đang tắt';
    },
  });

  const autoModes = [
    { id: 'off', label: 'Tắt' },
    { id: 'fix_font', label: 'Sửa font' },
    { id: 'polish', label: 'Dịch mượt' },
  ];
  const autoAiBtns = autoModes.map((m) =>
    el('button', {
      class: `btn${s.autoAiMode === m.id ? ' btn-primary' : ''}`,
      style: 'min-height:36px;padding:0 10px;font-size:12.5px',
      type: 'button',
      text: m.label,
      onClick() {
        s = saveSettings({ autoAiMode: m.id });
        autoAiBtns.forEach((b, i) => b.classList.toggle('btn-primary', autoModes[i].id === m.id));
        if (m.id !== 'off' && !serverAiReady && !getUserGeminiKey()) {
          openAiKeySheet();
        }
      },
    })
  );

  overlayEl.replaceChildren(
    el(
      'div',
      { class: 'sheet', role: 'dialog', 'aria-label': 'Cài đặt đọc' },
      el('div', { class: 'sheet-head' }, el('h2', { text: 'Giao diện & VIP' }), el('button', { class: 'icon-btn', type: 'button', text: 'Đóng', onClick: closeOverlay })),
      el('div', { class: 'setting-row' }, el('span', { class: 'setting-label', text: 'Màu nền' }), el('div', { class: 'theme-swatches' }, swatchBtns)),
      el('div', { class: 'setting-row' }, el('span', { class: 'setting-label', text: 'Cỡ chữ' }), el('div', { class: 'stepper' }, el('button', { class: 'btn', type: 'button', text: 'A−', onClick() { const n = Math.max(15, s.fontSize - 1); s = saveSettings({ fontSize: n }); sizeVal.textContent = `${n}px`; } }), sizeVal, el('button', { class: 'btn', type: 'button', text: 'A+', onClick() { const n = Math.min(26, s.fontSize + 1); s = saveSettings({ fontSize: n }); sizeVal.textContent = `${n}px`; } }))),
      el('div', { class: 'setting-row' }, el('span', { class: 'setting-label', text: 'Giãn dòng' }), el('div', { class: 'stepper' }, el('button', { class: 'btn', type: 'button', text: '−', onClick() { const n = Math.max(1.5, Number((s.lineHeight - 0.1).toFixed(2))); s = saveSettings({ lineHeight: n }); lhVal.textContent = n.toFixed(2); } }), lhVal, el('button', { class: 'btn', type: 'button', text: '+', onClick() { const n = Math.min(2.1, Number((s.lineHeight + 0.1).toFixed(2))); s = saveSettings({ lineHeight: n }); lhVal.textContent = n.toFixed(2); } }))),
      el('div', { class: 'setting-row' }, el('span', { class: 'setting-label', text: 'Phông chữ' }), el('div', { class: 'stepper' }, fontSystemBtn, fontSerifBtn)),
      el('div', { class: 'setting-row' }, el('span', { class: 'setting-label', text: 'Cuộn vô tận' }), el('div', { class: 'stepper' }, infBtn)),
      el('div', { class: 'setting-row' }, el('span', { class: 'setting-label', text: 'Chạm lật trang' }), el('div', { class: 'stepper' }, tapBtn)),
      el('div', { class: 'setting-row' }, el('span', { class: 'setting-label', text: 'Tự động AI' }), el('div', { class: 'stepper', style: 'gap:4px' }, autoAiBtns)),
      el(
        'div',
        { class: 'detail-sub-actions' },
        el('button', { class: 'btn btn-primary', type: 'button', text: '✨ Cài đặt AI Key', onClick: () => openAiKeySheet() }),
        el('button', { class: 'btn', type: 'button', text: '📖 Từ điển chung', onClick: () => openGlossarySheet({ source: '', bookSlug: '', bookTitle: 'Áp dụng cho mọi truyện' }) })
      ),
      el(
        'div',
        { class: 'detail-sub-actions' },
        el('button', {
          class: 'btn',
          style: 'grid-column:span 2',
          type: 'button',
          text: 'Xóa cache offline',
          async onClick() {
            await clearOfflineChapters();
            closeOverlay();
            showToast('Đã xóa cache chương offline.');
          },
        })
      )
    )
  );
  overlayEl.classList.remove('hidden');
}

async function openChapterDrawer(source, bookSlug, currentChapterSlug) {
  const body = el('div', { class: 'drawer-list' }, el('div', { class: 'state', text: 'Đang tải mục lục...' }));
  const controls = el('div', { class: 'chapter-tools hidden' });

  overlayEl.replaceChildren(
    el('div', { class: 'sheet', role: 'dialog', 'aria-label': 'Mục lục' }, el('div', { class: 'sheet-head' }, el('h2', { text: 'Mục lục' }), el('button', { class: 'icon-btn', type: 'button', text: 'Đóng', onClick: closeOverlay })), controls, body)
  );
  overlayEl.classList.remove('hidden');

  try {
    const book = await fetchBook(source, bookSlug);
    const totalPages = Math.max(1, book.totalPages || 1);

    function renderItems(chapters) {
      body.replaceChildren(
        ...chapters.map((c) =>
          el('a', { class: `chap-row${c.chapterSlug === currentChapterSlug ? ' current' : ''}`, href: readHref(source, c.bookSlug, c.chapterSlug), onClick: closeOverlay }, el('span', { class: 'chap-name', text: c.locked ? `🔒 ${c.title}` : c.title }), c.createdAt && el('span', { class: 'chap-time', text: c.createdAt }))
        )
      );
      body.scrollTop = 0;
    }

    if (totalPages > 1) {
      const sel = el(
        'select',
        {
          'aria-label': 'Chọn trang mục lục',
          async onChange() {
            const p = Number.parseInt(sel.value, 10) || 1;
            body.replaceChildren(el('div', { class: 'state', text: 'Đang tải...' }));
            try {
              const qs = new URLSearchParams({ source, slug: bookSlug, bid: book.bookId || bookSlug, page: String(p) });
              renderItems(p === 1 ? book.chapters || [] : (await apiGet(`/api/chapters?${qs.toString()}`)).chapters || []);
            } catch (err) {
              body.replaceChildren(el('div', { class: 'state', text: err.message }));
            }
          },
        },
        Array.from({ length: totalPages }, (_, i) => el('option', { value: i + 1, text: `Trang ${i + 1} / ${totalPages}` }))
      );
      controls.replaceChildren(sel);
      controls.classList.remove('hidden');
    }

    renderItems(book.chapters || []);
  } catch (err) {
    body.replaceChildren(el('div', { class: 'state', text: err.message }));
  }
}

/* ==================== READER (ALL 6 SUPER VIP FEATURES) ==================== */

const TTS_RATES = [0.8, 1.0, 1.1, 1.3, 1.5, 1.8, 2.0];
const TIMER_MODES = ['off', '15', '30', '60', 'chapter'];
const TIMER_LABELS = { off: '⏱ Tắt', 15: '⏱ 15p', 30: '⏱ 30p', 60: '⏱ 60p', chapter: '⏱ Hết ch.' };

function formatCountdown(sec) {
  if (!sec) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const SCROLL_SPEEDS = [
  { label: 'Chậm', pxPerSec: 25 },
  { label: 'Vừa', pxPerSec: 45 },
  { label: 'Nhanh', pxPerSec: 75 },
];

function startAutoScroll() {
  tts.stop();
  ttsBarEl?.remove();
  ttsBarEl = null;
  stopAutoScroll();

  const state = { paused: false, speedIdx: 1, lastTs: 0, rafId: 0 };
  autoScrollState = state;
  tts.acquireWakeLock();

  const playBtn = el('button', {
    class: 'tts-btn primary',
    type: 'button',
    text: '⏸',
    onClick() {
      state.paused = !state.paused;
      playBtn.textContent = state.paused ? '▶' : '⏸';
      if (state.paused) tts.releaseWakeLock();
      else {
        state.lastTs = 0;
        tts.acquireWakeLock();
      }
    },
  });
  const speedBtn = el('button', {
    class: 'tts-btn',
    type: 'button',
    text: SCROLL_SPEEDS[state.speedIdx].label,
    onClick() {
      state.speedIdx = (state.speedIdx + 1) % SCROLL_SPEEDS.length;
      speedBtn.textContent = SCROLL_SPEEDS[state.speedIdx].label;
    },
  });

  autoScrollBarEl = el(
    'div',
    { class: 'tts-bar' },
    playBtn,
    el('span', { class: 'tts-meta', text: 'Tự động cuộn (giữ màn hình sáng)' }),
    speedBtn,
    el('button', { class: 'tts-btn', type: 'button', text: '✕', 'aria-label': 'Tắt tự cuộn', onClick: stopAutoScroll })
  );
  document.body.appendChild(autoScrollBarEl);

  const tick = (ts) => {
    if (autoScrollState !== state) return;
    if (!state.paused && state.lastTs) {
      const dt = Math.min((ts - state.lastTs) / 1000, 0.1);
      window.scrollBy(0, SCROLL_SPEEDS[state.speedIdx].pxPerSec * dt);
    }
    state.lastTs = ts;
    state.rafId = requestAnimationFrame(tick);
  };
  state.rafId = requestAnimationFrame(tick);
}

function launchTts(chapState, { preserveTimer = false, onNeedNextChapter } = {}) {
  if (!tts.isSupported()) {
    alert('Trình duyệt này chưa hỗ trợ đọc giọng nói (TTS).');
    return;
  }
  stopAutoScroll();
  const pNodes = [...chapState.bodyEl.querySelectorAll('p')];
  if (!pNodes.length) return;
  const texts = typeof chapState.getTexts === 'function'
    ? chapState.getTexts()
    : ((chapState.aiMode && chapState.aiCache?.[chapState.aiMode]) || chapState.chap.paragraphs);

  const curState = tts.getState();
  const playBtn = el('button', { class: 'tts-btn primary', type: 'button', text: '⏸', onClick: () => tts.togglePause() });
  const modeBtn = el('button', {
    class: `tts-btn${curState.mode === 'ai' ? ' primary' : ''}`,
    type: 'button',
    text: curState.mode === 'ai' ? '🎙️ AI' : '🔊 iOS',
    title: 'Đổi giọng AI / giọng máy iOS',
    onClick() {
      const next = tts.getState().mode === 'ai' ? 'ios' : 'ai';
      if (next === 'ai' && !serverAiReady && !getUserGeminiKey()) {
        openAiKeySheet(() => tts.setMode('ai'));
        return;
      }
      tts.setMode(next);
    },
  });
  const voiceBtn = el('button', {
    class: `tts-btn${curState.mode === 'ai' ? '' : ' hidden'}`,
    type: 'button',
    text: curState.voiceName,
    onClick() {
      const voices = tts.AI_VOICES || ['Kore', 'Zephyr', 'Orus', 'Puck'];
      const idx = voices.indexOf(tts.getState().voiceName);
      tts.setVoice(voices[(idx + 1) % voices.length]);
    },
  });
  const rateBtn = el('button', {
    class: 'tts-btn',
    type: 'button',
    text: `${curState.rate}x`,
    onClick() {
      const cur = tts.getState().rate;
      const idx = TTS_RATES.indexOf(cur);
      tts.setRate(TTS_RATES[(idx + 1) % TTS_RATES.length]);
    },
  });
  const timerBtn = el('button', {
    class: 'tts-btn',
    type: 'button',
    text: TIMER_LABELS[curState.timerMode] || '⏱ Tắt',
    onClick() {
      const cur = tts.getState().timerMode;
      const idx = TIMER_MODES.indexOf(cur);
      tts.setTimer(TIMER_MODES[(idx + 1) % TIMER_MODES.length]);
    },
  });
  const metaEl = el('span', { class: 'tts-meta', text: chapState.chap.chapterTitle || '' });

  ttsBarEl?.remove();
  ttsBarEl = el(
    'div',
    { class: 'tts-bar' },
    el('button', { class: 'tts-btn', type: 'button', text: '‹', 'aria-label': 'Đoạn trước', onClick: () => tts.step(-1) }),
    playBtn,
    el('button', { class: 'tts-btn', type: 'button', text: '›', 'aria-label': 'Đoạn sau', onClick: () => tts.step(1) }),
    metaEl,
    modeBtn,
    voiceBtn,
    rateBtn,
    timerBtn,
    el('button', { class: 'tts-btn', type: 'button', text: '✕', 'aria-label': 'Tắt nghe', onClick: () => { tts.stop(); ttsBarEl?.remove(); ttsBarEl = null; } })
  );
  document.body.appendChild(ttsBarEl);

  const highlight = (idx) => {
    for (const p of document.querySelectorAll('.reader-body p.speaking')) p.classList.remove('speaking');
    if (idx >= 0 && pNodes[idx]) {
      pNodes[idx].classList.add('speaking');
      pNodes[idx].scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  tts.start({
    paragraphs: texts,
    startIndex: 0,
    preserveTimer,
    fetchAiAudio: fetchAiTtsBlob,
    onError(msg) {
      showToast(`⚠️ ${msg}`, 3200);
      if (/Gemini API Key/i.test(msg)) {
        setTimeout(() => openAiKeySheet(), 400);
      }
    },
    onIndexChange: highlight,
    onStateChange(st) {
      playBtn.textContent = st.paused ? '▶' : (st.loading ? '…' : '⏸');
      modeBtn.classList.toggle('primary', st.mode === 'ai');
      modeBtn.textContent = st.mode === 'ai' ? '🎙️ AI' : '🔊 iOS';
      voiceBtn.classList.toggle('hidden', st.mode !== 'ai');
      voiceBtn.textContent = st.voiceName;
      rateBtn.textContent = `${st.rate}x`;
      timerBtn.textContent = st.remainingSec > 0 ? `⏱ ${formatCountdown(st.remainingSec)}` : (TIMER_LABELS[st.timerMode] || '⏱ Tắt');
      metaEl.textContent = st.loading
        ? 'Đang tạo giọng AI...'
        : (st.total ? `${st.index + 1}/${st.total} · ${chapState.chap.chapterTitle || ''}` : '');
      if (!st.active && ttsBarEl) {
        ttsBarEl.remove();
        ttsBarEl = null;
      }
    },
    async onEndChapter() {
      // Seamlessly chain into the next inline chapter so iOS Safari doesn't block audio on URL navigation.
      if (onNeedNextChapter) {
        const nextState = await onNeedNextChapter(chapState);
        if (nextState) {
          launchTts(nextState, { preserveTimer: true, onNeedNextChapter });
          return;
        }
      }
      tts.stop();
    },
  });
}

function updateReadProgressBar() {
  if (!progressBarEl || !readerState) return;
  const activeBlock = document.querySelector(`.chap-block[data-chap-slug="${CSS.escape(readerState.chapterSlug)}"]`);
  if (activeBlock) {
    const rect = activeBlock.getBoundingClientRect();
    const total = Math.max(1, rect.height - window.innerHeight * 0.4);
    const pct = Math.max(0, Math.min(100, ((-rect.top + window.innerHeight * 0.2) / total) * 100));
    progressBarEl.style.width = `${pct.toFixed(1)}%`;
    return;
  }
  const docTotal = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  progressBarEl.style.width = `${Math.max(0, Math.min(100, (window.scrollY / docTotal) * 100)).toFixed(1)}%`;
}

let scrollSaveTimer = null;
window.addEventListener(
  'scroll',
  () => {
    if (!readerState) return;
    updateReadProgressBar();
    clearTimeout(scrollSaveTimer);
    const snap = readerState;
    scrollSaveTimer = setTimeout(() => {
      if (readerState !== snap) return;
      saveProgress({
        source: snap.source,
        slug: snap.bookSlug,
        chapterSlug: snap.chapterSlug,
        scrollY: Math.round(window.scrollY),
      });
    }, 350);
  },
  { passive: true }
);

window.addEventListener('keydown', (e) => {
  if (!readerState) return;
  if (e.key === 'ArrowLeft' && readerState.prev) {
    location.hash = readHref(readerState.source, readerState.prev.bookSlug, readerState.prev.chapterSlug);
  } else if (e.key === 'ArrowRight' && readerState.next) {
    location.hash = readHref(readerState.source, readerState.next.bookSlug, readerState.next.chapterSlug);
  }
});

async function renderReader(token, source, bookSlug, chapterSlug) {
  cleanupReader();
  setReaderMode(true);
  closeOverlay();
  showLoading(`Đang tải chương từ ${sourceName(source)}...`);

  try {
    const qs = new URLSearchParams({ source, book: bookSlug, chapter: chapterSlug });
    const firstChap = await apiGet(`/api/chapter?${qs.toString()}`);
    if (token !== routeToken) return;

    const prevEntry = getProgress(source, bookSlug);
    const cachedBook = bookCache.get(bookKey(source, bookSlug));
    const shouldRestoreScroll = prevEntry?.chapterSlug === chapterSlug && prevEntry.scrollY > 80;
    const loadedSlugs = new Set([chapterSlug]);
    const loadedChapters = [];

    const setActiveChapter = (chap) => {
      readerState = {
        source,
        bookSlug,
        chapterSlug: chap.chapterSlug,
        bookTitle: chap.bookTitle || cachedBook?.title || prevEntry?.title || bookSlug,
        chapterTitle: chap.chapterTitle || chap.chapterSlug,
        prev: chap.prev,
        next: chap.next,
      };
      hudTitle.textContent = readerState.bookTitle;
      recordChapterRead(source, bookSlug, chap.chapterSlug);
      saveProgress({
        source,
        slug: bookSlug,
        title: readerState.bookTitle,
        cover: cachedBook?.cover || prevEntry?.cover || '',
        chapterSlug: chap.chapterSlug,
        chapterTitle: readerState.chapterTitle,
        scrollY: chap.chapterSlug === chapterSlug && shouldRestoreScroll ? prevEntry.scrollY : 0,
      });
      if (location.hash !== readHref(source, bookSlug, chap.chapterSlug)) {
        history.replaceState(null, '', readHref(source, bookSlug, chap.chapterSlug));
      }
      if (chap.next) {
        const nextQs = new URLSearchParams({ source, book: chap.next.bookSlug, chapter: chap.next.chapterSlug });
        fetch(`/api/chapter?${nextQs.toString()}`).catch(() => {});
      }
    };

    const hudTitle = el('div', { class: 'hud-top-title', text: firstChap.bookTitle || firstChap.chapterTitle });
    let hudVisible = false;
    const hudTop = el(
      'div',
      { class: 'hud-top hud-hidden-top' },
      el('a', { class: 'icon-btn', href: bookHref(source, bookSlug), 'aria-label': 'Về trang truyện' }, svgIcon(['M15 18l-6-6 6-6'])),
      hudTitle,
      el('button', { class: 'icon-btn', type: 'button', text: 'Mục lục', onClick: () => openChapterDrawer(source, bookSlug, readerState?.chapterSlug || chapterSlug) }),
      el('button', { class: 'icon-btn', type: 'button', text: 'Aa', onClick: openSettingsSheet })
    );

    const hudBottom = el(
      'div',
      { class: 'hud-bottom hud-hidden-bottom' },
      el('button', {
        class: 'btn',
        type: 'button',
        text: '‹ Chương trước',
        onClick() {
          if (readerState?.prev) location.hash = readHref(source, readerState.prev.bookSlug, readerState.prev.chapterSlug);
        },
      }),
      el('button', {
        class: 'btn btn-primary',
        type: 'button',
        text: 'Chương sau ›',
        onClick() {
          if (readerState?.next) location.hash = readHref(source, readerState.next.bookSlug, readerState.next.chapterSlug);
        },
      })
    );

    function setHud(show) {
      hudVisible = show;
      hudTop.classList.toggle('hud-hidden-top', !show);
      hudBottom.classList.toggle('hud-hidden-bottom', !show);
    }

    const containerEl = el('div');
    let loadingMore = false;
    let tailChap = firstChap;
    let sentinel = null;

    const loadNextInline = async (force = false) => {
      if ((!force && !getSettings().infiniteScroll) || loadingMore || !tailChap?.next || token !== routeToken) return null;
      const nextSlug = tailChap.next.chapterSlug;
      const existing = loadedChapters.find((c) => c.chap.chapterSlug === nextSlug);
      if (existing) return existing;
      if (loadedSlugs.has(nextSlug)) return null;
      loadingMore = true;
      if (sentinel) sentinel.textContent = 'Đang nối chương tiếp theo...';
      try {
        const nqs = new URLSearchParams({ source, book: tailChap.next.bookSlug, chapter: nextSlug });
        const nextData = await apiGet(`/api/chapter?${nqs.toString()}`);
        if (token !== routeToken) return null;
        loadedSlugs.add(nextSlug);
        tailChap = nextData;
        const sec = buildChapterBlock(nextData, false);
        containerEl.appendChild(sec);
        activeChapObserver?.observe(sec);
        if (sentinel) sentinel.textContent = nextData.next ? '' : '— Đã tới chương cuối hiện có —';
        return loadedChapters[loadedChapters.length - 1] || null;
      } catch {
        if (sentinel) sentinel.textContent = '';
        return null;
      } finally {
        loadingMore = false;
      }
    };

    const getOrLoadNextChapState = async (curState) => {
      const idx = loadedChapters.indexOf(curState);
      if (idx >= 0 && loadedChapters[idx + 1]) return loadedChapters[idx + 1];
      if (!curState.chap?.next) return null;
      return loadNextInline(true);
    };

    const aiPrefetching = new Set();
    const prefetchNextChapterAi = async (chap) => {
      const autoMode = getSettings().autoAiMode;
      if (!autoMode || autoMode === 'off' || !chap?.next) return;
      if (!serverAiReady && !getUserGeminiKey()) return;
      const nextSlug = chap.next.chapterSlug;
      if (getCachedPolish(source, bookSlug, nextSlug, autoMode) || aiPrefetching.has(nextSlug)) return;
      aiPrefetching.add(nextSlug);
      try {
        const nqs = new URLSearchParams({ source, book: chap.next.bookSlug, chapter: nextSlug });
        const nextData = await apiGet(`/api/chapter?${nqs.toString()}`);
        if (token !== routeToken || !nextData?.paragraphs?.length) return;
        await polishChapter({
          source,
          bookSlug,
          chapterSlug: nextSlug,
          bookTitle: nextData.bookTitle || readerState?.bookTitle,
          chapterTitle: nextData.chapterTitle,
          paragraphs: nextData.paragraphs,
          mode: autoMode,
        });
        if (token === routeToken) showToast(`⚡ AI đã chuẩn bị sẵn chương kế (${nextData.chapterTitle || 'mới'})`);
      } catch {
        // silent background prefetch failure
      } finally {
        aiPrefetching.delete(nextSlug);
      }
    };

    function buildChapterBlock(chap, isFirst) {
      const fixCache = getCachedPolish(source, bookSlug, chap.chapterSlug, 'fix_font');
      const polCache = getCachedPolish(source, bookSlug, chap.chapterSlug, 'polish');
      const chapState = {
        chap,
        aiCache: { fix_font: fixCache, polish: polCache },
        aiMode: fixCache ? 'fix_font' : (polCache ? 'polish' : null),
        bodyEl: el('div', { class: 'reader-body' }),
      };
      chapState.getTexts = () => {
        const activeList = chapState.aiMode ? chapState.aiCache[chapState.aiMode] : null;
        return applyGlossary(activeList || (chap.paragraphs || []), source, bookSlug);
      };
      loadedChapters.push(chapState);

      const renderParagraphs = () => {
        const list = chapState.getTexts();
        if (!list.length) {
          chapState.bodyEl.replaceChildren(el('div', { class: 'state', text: 'Chương này không có nội dung hoặc đang bị khóa VIP.' }));
          return;
        }
        chapState.bodyEl.replaceChildren(
          ...list.map((text) => {
            const hl = isHighlighted(source, bookSlug, chap.chapterSlug, text);
            const pNode = el('p', { class: hl ? 'highlighted' : '', text });
            let pressTimer = null;
            const flip = () => {
              const added = toggleHighlight(source, bookSlug, {
                chapterSlug: chap.chapterSlug,
                chapterTitle: chap.chapterTitle,
                text,
              });
              pNode.classList.toggle('highlighted', added);
              showToast(added ? '🔖 Đã lưu trích dẫn vào Sổ tay' : 'Đã bỏ đánh dấu đoạn văn');
            };
            pNode.addEventListener('dblclick', (e) => {
              e.stopPropagation();
              flip();
            });
            pNode.addEventListener('touchstart', () => {
              pressTimer = setTimeout(() => {
                pressTimer = null;
                flip();
              }, 520);
            }, { passive: true });
            const cancelPress = () => {
              if (pressTimer) {
                clearTimeout(pressTimer);
                pressTimer = null;
              }
            };
            pNode.addEventListener('touchend', cancelPress, { passive: true });
            pNode.addEventListener('touchmove', cancelPress, { passive: true });
            return pNode;
          })
        );
      };
      renderParagraphs();

      const statusNote = el('div', { class: 'detail-meta', style: 'margin:-6px 0 10px' });
      const syncAiButtons = () => {
        fixFontBtn.classList.toggle('active', chapState.aiMode === 'fix_font');
        fixFontBtn.textContent = chapState.aiMode === 'fix_font' ? '↩ Bản gốc' : '🛠️ Sửa font';
        polishBtn.classList.toggle('active', chapState.aiMode === 'polish');
        polishBtn.textContent = chapState.aiMode === 'polish' ? '↩ Bản gốc' : '✨ Dịch mượt';
      };

      const runAiMode = async (mode, { silent = false } = {}) => {
        if (!silent && chapState.aiMode === mode) {
          chapState.aiMode = null;
          statusNote.textContent = 'Đang xem bản gốc.';
          syncAiButtons();
          renderParagraphs();
          return;
        }
        if (chapState.aiCache[mode]) {
          chapState.aiMode = mode;
          statusNote.textContent = mode === 'fix_font' ? 'Đang xem bản đã sửa lỗi font/dịch lại.' : 'Đang xem bản đã dịch mượt.';
          syncAiButtons();
          renderParagraphs();
          return;
        }
        if (!chap.paragraphs?.length) return;
        fixFontBtn.disabled = true;
        polishBtn.disabled = true;
        try {
          const label = mode === 'fix_font' ? 'sửa font & dịch lại' : 'làm mượt';
          const res = await polishChapter({
            source,
            bookSlug,
            chapterSlug: chap.chapterSlug,
            bookTitle: chap.bookTitle || readerState?.bookTitle,
            chapterTitle: chap.chapterTitle,
            paragraphs: chap.paragraphs,
            mode,
            onProgress(i, total) {
              statusNote.textContent = `Gemini AI đang ${label} phần ${i}/${total}...`;
            },
          });
          chapState.aiCache[mode] = res;
          chapState.aiMode = mode;
          statusNote.textContent = mode === 'fix_font'
            ? '✅ Đã sửa lỗi font/dịch lại bằng Gemini & lưu cache.'
            : '✅ Đã dịch mượt bằng Gemini & lưu cache.';
          syncAiButtons();
          renderParagraphs();
        } catch (err) {
          if (!silent) {
            statusNote.textContent = err.message;
            if (/Gemini API Key/i.test(err.message)) {
              setTimeout(() => openAiKeySheet(() => runAiMode(mode)), 350);
            }
          }
        } finally {
          fixFontBtn.disabled = false;
          polishBtn.disabled = false;
        }
      };

      const fixFontBtn = el('button', {
        class: `vip-chip${chapState.aiMode === 'fix_font' ? ' active' : ''}`,
        type: 'button',
        text: chapState.aiMode === 'fix_font' ? '↩ Bản gốc' : '🛠️ Sửa font',
        onClick: () => runAiMode('fix_font'),
      });
      const polishBtn = el('button', {
        class: `vip-chip${chapState.aiMode === 'polish' ? ' active' : ''}`,
        type: 'button',
        text: chapState.aiMode === 'polish' ? '↩ Bản gốc' : '✨ Dịch mượt',
        onClick: () => runAiMode('polish'),
      });

      const toolbar = el(
        'div',
        { class: 'vip-toolbar' },
        fixFontBtn,
        polishBtn,
        el('button', {
          class: 'vip-chip',
          type: 'button',
          text: '📖 Từ điển',
          onClick: () =>
            openGlossarySheet({
              source,
              bookSlug,
              bookTitle: chap.bookTitle || readerState?.bookTitle,
              onChanged: () => loadedChapters.forEach((c) => c.rerender?.()),
            }),
        }),
        el('button', {
          class: 'vip-chip',
          type: 'button',
          text: '🧠 Nhớ lại',
          onClick() {
            const recentText = loadedChapters
              .slice(-2)
              .map((c) => `${c.chap.chapterTitle}\n${(c.chap.paragraphs || []).join('\n')}`)
              .join('\n\n');
            openNotebookSheet({
              source,
              bookSlug,
              bookTitle: chap.bookTitle || readerState?.bookTitle,
              chapterTitle: chap.chapterTitle,
              contextText: recentText,
            });
          },
        }),
        el('button', {
          class: 'vip-chip',
          type: 'button',
          text: '🎧 Nghe',
          onClick: () => launchTts(chapState, { onNeedNextChapter: getOrLoadNextChapState }),
        }),
        el('button', {
          class: 'vip-chip',
          type: 'button',
          text: '📜 Tự cuộn',
          onClick: startAutoScroll,
        }),
        el('button', {
          class: 'vip-chip',
          type: 'button',
          text: '🔗 Đổi nguồn',
          onClick: () =>
            handleSwitchSource({
              source,
              title: chap.bookTitle || cachedBook?.title || prevEntry?.title || bookSlug,
              chapterTitle: chap.chapterTitle,
              number: chap.number,
            }),
        }),
        el('button', {
          class: 'vip-chip',
          type: 'button',
          text: '✈️ Offline',
          onClick: () =>
            openOfflineSheet({
              source,
              bookSlug,
              startChapterSlug: chap.chapterSlug,
              bookTitle: chap.bookTitle || readerState?.bookTitle,
            }),
        })
      );
      chapState.rerender = renderParagraphs;

      // #1 Zero-Wait Auto-AI for current chapter + silent prefetch for next chapter.
      const autoMode = getSettings().autoAiMode;
      if (autoMode && autoMode !== 'off' && (serverAiReady || getUserGeminiKey())) {
        if (!chapState.aiCache[autoMode]) {
          runAiMode(autoMode, { silent: true });
        }
        prefetchNextChapterAi(chap);
      }

      const isPossiblyLocked = (chap.paragraphs || []).length <= 2;
      const vipBanner = isPossiblyLocked
        ? el(
            'div',
            { class: 'vip-banner' },
            el('div', { text: `🔒 Chương này có vẻ ngắn hoặc bị khóa VIP bên ${sourceName(source)}.` }),
            el('button', {
              class: 'btn btn-primary',
              type: 'button',
              text: `🔗 Tìm chương này ở ${sourcesList.length - 1} nguồn khác`,
              onClick: () =>
                handleSwitchSource({
                  source,
                  title: chap.bookTitle || cachedBook?.title || prevEntry?.title || bookSlug,
                  chapterTitle: chap.chapterTitle,
                  number: chap.number,
                }),
            })
          )
        : null;

      const section = el(
        'section',
        { class: 'chap-block', 'data-chap-slug': chap.chapterSlug },
        !isFirst && el('div', { class: 'infinite-divider' }, el('span', { class: 'source-tag', text: 'Chương tiếp' })),
        el(
          'header',
          { class: 'reader-head' },
          el('div', { class: 'reader-book' }, el('span', { class: 'source-tag', text: sourceName(source) }), chap.bookTitle || bookSlug),
          el('h1', { class: 'reader-title', text: chap.chapterTitle || chap.chapterSlug })
        ),
        toolbar,
        statusNote,
        vipBanner,
        chapState.bodyEl
      );
      section._chap = chap;
      return section;
    }

    const firstSection = buildChapterBlock(firstChap, true);
    containerEl.appendChild(firstSection);

    const endNav = el(
      'div',
      { class: 'reader-nav-end' },
      firstChap.prev
        ? el('a', { class: 'btn btn-primary', href: readHref(source, firstChap.prev.bookSlug, firstChap.prev.chapterSlug), text: '‹ Trước' })
        : el('button', { class: 'btn', type: 'button', disabled: true, text: '‹ Trước' }),
      el('button', { class: 'btn', type: 'button', text: 'Mục lục', onClick: () => openChapterDrawer(source, bookSlug, readerState?.chapterSlug || chapterSlug) }),
      firstChap.next
        ? el('a', { class: 'btn btn-primary', href: readHref(source, firstChap.next.bookSlug, firstChap.next.chapterSlug), text: 'Sau ›' })
        : el('button', { class: 'btn', type: 'button', disabled: true, text: 'Hết' })
    );

    sentinel = el('div', { class: 'infinite-sentinel' });

    const surface = el(
      'article',
      {
        class: 'reader-surface',
        onClick(e) {
          if (e.target.closest('a, button, input, textarea, select')) return;
          const sel = window.getSelection();
          if (sel && String(sel).length > 0) return;
          if (getSettings().tapTurnPage && !hudVisible) {
            const ratio = e.clientY / Math.max(1, window.innerHeight);
            const step = Math.round(window.innerHeight * 0.82);
            if (ratio <= 0.28) {
              window.scrollBy({ top: -step, behavior: 'smooth' });
              return;
            }
            if (ratio >= 0.72) {
              window.scrollBy({ top: step, behavior: 'smooth' });
              return;
            }
          }
          setHud(!hudVisible);
        },
      },
      containerEl,
      sentinel,
      endNav
    );

    progressBarEl = el('div', { class: 'read-progress' });
    appEl.replaceChildren(progressBarEl, hudTop, surface, hudBottom);
    setActiveChapter(firstChap);
    window.scrollTo(0, shouldRestoreScroll ? prevEntry.scrollY : 0);
    updateReadProgressBar();

    // Track which chapter block is currently in view while infinite-scrolling.
    activeChapObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.target._chap && entry.target._chap.chapterSlug !== readerState?.chapterSlug) {
            setActiveChapter(entry.target._chap);
          }
        }
      },
      { rootMargin: '-35% 0px -55% 0px', threshold: 0 }
    );
    activeChapObserver.observe(firstSection);

    if (getSettings().infiniteScroll && firstChap.next) {
      infiniteObserver = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) loadNextInline();
        },
        { rootMargin: '600px 0px' }
      );
      infiniteObserver.observe(sentinel);
    }
  } catch (err) {
    if (token !== routeToken) return;
    const cachedBook = bookCache.get(bookKey(source, bookSlug));
    const prevEntry = getProgress(source, bookSlug);
    const guessTitle = cachedBook?.title || prevEntry?.title || bookSlug.replace(/\.\d+$/, '').replace(/-/g, ' ');
    const guessNum = extractChapterNum(prevEntry?.chapterSlug === chapterSlug ? prevEntry?.chapterTitle : chapterSlug)
      || extractChapterNum(chapterSlug)
      || 0;
    appEl.replaceChildren(
      el(
        'div',
        { class: 'state' },
        el('div', { text: err.message || 'Không tải được chương truyện này.' }),
        el(
          'div',
          { style: 'display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:8px' },
          el('button', {
            class: 'btn btn-primary',
            type: 'button',
            text: '🔗 Đọc tiếp ở nguồn khác',
            onClick: () =>
              handleSwitchSource({
                source,
                title: guessTitle,
                chapterTitle: prevEntry?.chapterSlug === chapterSlug ? prevEntry?.chapterTitle : chapterSlug,
                number: guessNum,
              }),
          }),
          el('button', {
            class: 'btn',
            type: 'button',
            text: 'Thử lại',
            onClick: () => renderReader(++routeToken, source, bookSlug, chapterSlug),
          }),
          el('a', { class: 'btn', href: bookHref(source, bookSlug), text: '← Trang truyện' })
        )
      )
    );
  }
}

/* ==================== ROUTER ==================== */

function router() {
  const token = ++routeToken;
  closeOverlay();
  cleanupReader();

  let hash = location.hash || '';
  if (!hash || hash === '#') {
    hash = '#/home';
    location.replace(hash);
    return;
  }

  const [rawPath, rawQuery] = hash.slice(1).split('?');
  const parts = rawPath.split('/').filter(Boolean).map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  });
  const params = new URLSearchParams(rawQuery || '');
  const pageNum = Math.max(1, Number.parseInt(params.get('page') || '1', 10) || 1);

  if (parts[0] === 'home' || parts[0] === 'discover') return renderHome(token);
  if (parts[0] === 'ranking') return renderRanking(token, params.get('tab') || 'views', params.get('range') || 'all_time', pageNum);
  if (parts[0] === 'search') return renderSearch(token, params.get('q') || '', params.get('source') || 'all', pageNum);
  if (parts[0] === 'library') return renderLibrary();
  if (parts[0] === 'list' && parts.length >= 4) return renderList(token, parts[1], parts[2], parts[3], pageNum);
  if (parts[0] === 'book' && parts.length >= 3) return renderBook(token, parts[1], parts[2]);
  if (parts[0] === 'read' && parts.length >= 4) return renderReader(token, parts[1], parts[2], parts[3]);

  renderHome(token);
}

applySettings(getSettings());
renderTopbarSources();
updateAiIndicator();
window.addEventListener('hashchange', router);

checkServerAiStatus().then((ok) => {
  serverAiReady = ok;
  updateAiIndicator();
});

apiGet('/api/sources')
  .then((res) => {
    if (Array.isArray(res?.sources) && res.sources.length) {
      sourcesList = res.sources;
      renderTopbarSources();
    }
  })
  .catch(() => {})
  .finally(router);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
