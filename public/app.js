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
};

const appEl = document.getElementById('app');
const topbarEl = document.getElementById('topbar');
const topbarSourcesEl = document.getElementById('topbar-sources');
const themeToggleBtn = document.getElementById('theme-toggle');
const tabbarEl = document.getElementById('tabbar');
const overlayEl = document.getElementById('overlay');

let sourcesList = FALLBACK_SOURCES;
const bookCache = new Map();
let readerState = null;
let routeToken = 0;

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
  return sourcesList.find((s) => s.id === id)?.name || id || 'TruyenCV';
}

function sourceMeta(id) {
  return sourcesList.find((s) => s.id === id) || sourcesList[0];
}

function getActiveSource() {
  const saved = readStore(STORAGE_KEYS.source, 'truyencv');
  return sourcesList.some((s) => s.id === saved) ? saved : 'truyencv';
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

// Safe DOM builder — always textContent for scraped text.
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

function closeOverlay() {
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

function renderTopbarSources() {
  const active = getActiveSource();
  topbarSourcesEl.replaceChildren(
    ...sourcesList.map((s) =>
      el('button', {
        class: `src-pill${active === s.id ? ' active' : ''}`,
        type: 'button',
        text: s.name,
        onClick() {
          if (active === s.id) return;
          setActiveSource(s.id);
          const hash = location.hash || '#/home';
          if (hash.startsWith('#/ranking')) {
            location.hash = '#/ranking';
            router();
          } else {
            location.hash = '#/home';
            router();
          }
        },
      })
    )
  );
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
      el(
        'div',
        { class: 'book-row-title' },
        item.title,
        item.isFull && el('span', { class: 'badge-full', text: 'FULL' })
      ),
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

async function renderHome(token) {
  setReaderMode(false);
  setActiveTab('home');
  renderTopbarSources();
  const src = getActiveSource();
  showLoading(`Đang tải ${sourceName(src)}...`);

  try {
    const data = await apiGet(`/api/home?source=${encodeURIComponent(src)}`);
    if (token !== routeToken) return;

    const filters = sourceMeta(src).filters || [];
    const tienHiep = filters.find((f) => /tiên hiệp/i.test(f.name)) || filters[0];
    const huyenHuyen = filters.find((f) => /huyền huyễn/i.test(f.name)) || filters[1] || filters[0];
    const page = el('div', { class: 'page' });

    // TruyenCV-style 4-item quick shortcut menu
    page.appendChild(
      el(
        'div',
        { class: 'icon-menu' },
        el(
          'a',
          { class: 'icon-item', href: '#/ranking' },
          el('span', { class: 'icon-box' }, svgIcon(['M8 21h8', 'M12 17v4', 'M7 4h10v5a5 5 0 0 1-10 0V4z'])),
          el('span', { text: 'Xếp hạng' })
        ),
        tienHiep &&
          el(
            'a',
            { class: 'icon-item', href: `#/list/${src}/${tienHiep.type}/${tienHiep.slug}` },
            el('span', { class: 'icon-box' }, svgIcon(['M12 2L4 7v6c0 5 3.5 8.5 8 9 4.5-.5 8-4 8-9V7l-8-5z'])),
            el('span', { text: 'Tiên Hiệp' })
          ),
        huyenHuyen &&
          el(
            'a',
            { class: 'icon-item', href: `#/list/${src}/${huyenHuyen.type}/${huyenHuyen.slug}` },
            el('span', { class: 'icon-box' }, svgIcon(['M13 2L3 14h9l-1 8 10-12h-9l1-8z'])),
            el('span', { text: 'Huyền Huyễn' })
          ),
        el(
          'a',
          { class: 'icon-item', href: '#/list/truyenfull/danh-sach/truyen-full' },
          el('span', { class: 'icon-box' }, svgIcon(['M20 6L9 17l-5-5'])),
          el('span', { text: 'Truyện Full' })
        )
      )
    );

    if (data.hot?.length) {
      page.appendChild(buildSectionHead('Truyện nổi bật', '#/ranking'));
      page.appendChild(
        el(
          'div',
          { class: 'hot-strip' },
          data.hot.map((b, i) =>
            el(
              'a',
              { class: 'hot-card', href: bookHref(src, b.slug) },
              el(
                'div',
                { class: 'hot-cover-wrap' },
                coverImg(b.cover, b.title),
                i < 3 && el('span', { class: `rank-badge rank-${i + 1}`, text: `#${i + 1}` })
              ),
              el('span', { class: 'hot-card-title', text: b.title })
            )
          )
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
            el('a', {
              class: 'pill',
              href: `#/list/${encodeURIComponent(src)}/${encodeURIComponent(f.type)}/${encodeURIComponent(f.slug)}`,
              text: f.name,
            })
          )
        )
      );
    }

    if (data.updated?.length) {
      page.appendChild(buildSectionHead('Mới cập nhật'));
      page.appendChild(
        el(
          'div',
          { class: 'latest-list' },
          data.updated.map((u) =>
            el(
              'a',
              { class: 'latest-row', href: bookHref(src, u.slug) },
              el(
                'div',
                { class: 'latest-main' },
                el('div', { class: 'latest-title', text: u.title }),
                el(
                  'div',
                  {
                    class: 'latest-meta',
                    text: [u.author, u.genres?.map((g) => g.name).join(', ')].filter(Boolean).join(' · ') || sourceName(src),
                  }
                )
              ),
              (u.updatedAt || u.chapterText) &&
                el('span', { class: 'latest-time', text: u.updatedAt || u.chapterText })
            )
          )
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
  const src = getActiveSource();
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
    el(
      'div',
      { class: 'rank-tabs' },
      tabs.map((t) =>
        el('button', {
          class: `rank-tab${tab === t.id ? ' active' : ''}`,
          type: 'button',
          text: t.label,
          onClick: () => {
            location.hash = `#/ranking?tab=${t.id}&range=${range}&page=1`;
          },
        })
      )
    ),
    src === 'truyencv' &&
      el(
        'div',
        { class: 'pills' },
        ranges.map((r) =>
          el('button', {
            class: `pill${range === r.id ? ' active' : ''}`,
            type: 'button',
            text: r.label,
            onClick: () => {
              location.hash = `#/ranking?tab=${tab}&range=${r.id}&page=1`;
            },
          })
        )
      )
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
                el(
                  'div',
                  {
                    class: 'book-row-meta',
                    text: metaParts.join(' · ') || item.genres?.slice(0, 2).map((g) => g.name).join(', '),
                  }
                )
              )
            );
          })
        )
      );
      page.appendChild(
        el(
          'div',
          { class: 'pager' },
          el('button', {
            class: 'btn',
            type: 'button',
            disabled: pageNum <= 1,
            text: '‹ Trước',
            onClick: () => {
              location.hash = `#/ranking?tab=${tab}&range=${range}&page=${pageNum - 1}`;
            },
          }),
          el('span', { class: 'pager-info', text: `Trang ${pageNum} / ${data.maxPage || 1}` }),
          el('button', {
            class: 'btn btn-primary',
            type: 'button',
            disabled: !data.hasNext,
            text: 'Sau ›',
            onClick: () => {
              location.hash = `#/ranking?tab=${tab}&range=${range}&page=${pageNum + 1}`;
            },
          })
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
      el(
        'div',
        { class: 'page-header' },
        el('a', { class: 'icon-btn', href: '#/home', 'aria-label': 'Quay lại' }, svgIcon(['M15 18l-6-6 6-6'])),
        el('h1', { style: 'flex:1', text: data.heading || slug }),
        el('span', { class: 'source-tag', text: sourceName(source) })
      ),
      data.items?.length
        ? el('div', { class: 'list' }, data.items.map((item) => renderBookRow({ ...item, source }, false)))
        : el('div', { class: 'state', text: 'Không có truyện nào.' }),
      el(
        'div',
        { class: 'pager' },
        el('button', {
          class: 'btn',
          type: 'button',
          disabled: pageNum <= 1,
          text: '‹ Trước',
          onClick: () => {
            location.hash = `#/list/${encodeURIComponent(source)}/${encodeURIComponent(type)}/${encodeURIComponent(slug)}?page=${pageNum - 1}`;
          },
        }),
        el('span', { class: 'pager-info', text: `Trang ${pageNum} / ${data.maxPage || pageNum}` }),
        el('button', {
          class: 'btn btn-primary',
          type: 'button',
          disabled: !data.hasNext,
          text: 'Sau ›',
          onClick: () => {
            location.hash = `#/list/${encodeURIComponent(source)}/${encodeURIComponent(type)}/${encodeURIComponent(slug)}?page=${pageNum + 1}`;
          },
        })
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

  const input = el('input', {
    class: 'search-input',
    type: 'search',
    name: 'q',
    placeholder: 'Tìm tên truyện, tác giả...',
    value: query,
    autocomplete: 'off',
  });

  const filterBar = el(
    'div',
    { class: 'pills' },
    [
      el('button', {
        class: `pill${source === 'all' ? ' active' : ''}`,
        type: 'button',
        text: 'Tất cả',
        onClick: () => {
          const q = input.value.trim();
          location.hash = q ? `#/search?q=${encodeURIComponent(q)}&source=all` : '#/search?source=all';
        },
      }),
      ...sourcesList.map((s) =>
        el('button', {
          class: `pill${source === s.id ? ' active' : ''}`,
          type: 'button',
          text: s.name,
          onClick: () => {
            const q = input.value.trim();
            location.hash = q
              ? `#/search?q=${encodeURIComponent(q)}&source=${s.id}`
              : `#/search?source=${s.id}`;
          },
        })
      ),
    ]
  );

  const form = el(
    'form',
    {
      class: 'search-form',
      onSubmit(e) {
        e.preventDefault();
        const q = input.value.trim();
        if (q) location.hash = `#/search?q=${encodeURIComponent(q)}&source=${encodeURIComponent(source)}`;
      },
    },
    input,
    el('button', { class: 'btn btn-primary', type: 'submit', text: 'Tìm' })
  );

  const resultsBox = el('div');
  const page = el(
    'div',
    { class: 'page' },
    el('div', { class: 'page-header' }, el('h1', { text: 'Tìm kiếm & Thể loại' })),
    form,
    filterBar,
    resultsBox
  );
  appEl.replaceChildren(page);

  if (!query) {
    const activeSrc = source === 'all' ? getActiveSource() : source;
    const filters = sourceMeta(activeSrc).filters || [];
    if (filters.length) {
      resultsBox.appendChild(buildSectionHead(`Thể loại ${sourceName(activeSrc)}`));
      resultsBox.appendChild(
        el(
          'div',
          { class: 'genre-grid' },
          filters.map((f) =>
            el('a', {
              class: 'pill',
              style: 'justify-content:center',
              href: `#/list/${encodeURIComponent(activeSrc)}/${encodeURIComponent(f.type)}/${encodeURIComponent(f.slug)}`,
              text: f.name,
            })
          )
        )
      );
    }
    return;
  }

  resultsBox.appendChild(el('div', { class: 'state', text: 'Đang tìm truyện...' }));
  try {
    const qs = new URLSearchParams({ q: query, source, page: String(pageNum) });
    const data = await apiGet(`/api/search?${qs.toString()}`);
    if (token !== routeToken) return;

    resultsBox.replaceChildren(
      data.items?.length
        ? el(
            'div',
            { class: 'list' },
            data.items.map((item) => renderBookRow({ ...item, source: item.source || source }, source === 'all'))
          )
        : el('div', { class: 'state', text: `Không tìm thấy kết quả cho "${query}".` })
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
  const progress = Object.values(getProgressMap()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const saved = getLibrary();

  const page = el('div', { class: 'page' }, el('div', { class: 'page-header' }, el('h1', { text: 'Tủ truyện' })));

  if (!progress.length && !saved.length) {
    page.appendChild(
      el(
        'div',
        { class: 'state' },
        el('div', { text: 'Tủ truyện đang trống.' }),
        el('a', { class: 'btn btn-primary', href: '#/home', text: 'Khám phá truyện' })
      )
    );
    appEl.replaceChildren(page);
    return;
  }

  if (progress.length) {
    page.appendChild(buildSectionHead('Đang đọc gần đây'));
    page.appendChild(
      el(
        'div',
        { class: 'list' },
        progress.map((p) =>
          el(
            'div',
            { class: 'book-row' },
            el(
              'a',
              {
                href: readHref(p.source, p.slug, p.chapterSlug),
                style: 'display:flex;align-items:center;gap:12px;flex:1;min-width:0',
              },
              coverImg(p.cover, p.title),
              el(
                'div',
                { class: 'book-row-body' },
                el('div', { class: 'book-row-title', text: p.title || p.slug }),
                el(
                  'div',
                  { class: 'book-row-meta' },
                  el('span', { class: 'source-tag', text: sourceName(p.source) }),
                  p.chapterTitle || p.chapterSlug
                )
              )
            ),
            el('button', {
              class: 'tiny-btn',
              type: 'button',
              'aria-label': 'Xóa khỏi lịch sử',
              text: '✕',
              onClick() {
                removeProgress(p.source, p.slug);
                renderLibrary();
              },
            })
          )
        )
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
  if (!chapters.length) {
    return el('div', { class: 'state', text: 'Không tìm thấy chương phù hợp.' });
  }
  return el(
    'div',
    { class: 'chap-list' },
    chapters.map((c) =>
      el(
        'a',
        {
          class: `chap-row${currentSlug === c.chapterSlug ? ' current' : ''}`,
          href: readHref(source, c.bookSlug, c.chapterSlug),
        },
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
        const nowSaved = toggleSaved({ ...book, source });
        saveBtn.textContent = nowSaved ? 'Đã lưu' : 'Lưu tủ';
      },
    });

    const descEl = book.description
      ? el('div', { class: 'desc-box desc-clamped', text: book.description })
      : null;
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
            if (chapPage === 1) {
              currentChapters = book.chapters || [];
            } else {
              const qs = new URLSearchParams({
                source,
                slug,
                bid: book.bookId || slug,
                page: String(chapPage),
              });
              const res = await apiGet(`/api/chapters?${qs.toString()}`);
              currentChapters = res.chapters || [];
            }
            drawChapters();
          } catch (err) {
            listWrap.replaceChildren(el('div', { class: 'state', text: err.message }));
          }
        },
      },
      Array.from({ length: totalPages }, (_, i) => el('option', { value: i + 1, text: `Trang ${i + 1} / ${totalPages}` }))
    );

    const chapSearchInput = el('input', {
      class: 'search-input',
      type: 'search',
      placeholder: 'Tìm số hoặc tên chương...',
      style: 'min-height:40px;font-size:14px',
    });

    const chapSearchForm = el(
      'form',
      {
        class: 'search-form',
        style: 'margin-bottom:8px',
        async onSubmit(e) {
          e.preventDefault();
          const q = chapSearchInput.value.trim();
          if (!q) {
            drawChapters();
            return;
          }
          if (sourceMeta(source).hasChapterSearch && book.bookId) {
            listWrap.replaceChildren(el('div', { class: 'state', text: 'Đang tìm chương...' }));
            try {
              const qs = new URLSearchParams({ source, bid: book.bookId, slug, q, page: '1' });
              const res = await apiGet(`/api/search-chapters?${qs.toString()}`);
              drawChapters(res.chapters || []);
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

    const sortBtn = el('button', {
      class: 'btn',
      style: 'min-height:40px',
      type: 'button',
      text: 'Đảo thứ tự',
      onClick() {
        reversed = !reversed;
        drawChapters();
      },
    });

    drawChapters();

    const page = el(
      'div',
      { class: 'page' },
      el(
        'div',
        { class: 'page-header' },
        el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Quay lại', onClick: () => history.back() }, svgIcon(['M15 18l-6-6 6-6'])),
        el('div', { style: 'flex:1' }),
        el('span', { class: 'source-tag', text: sourceName(source) })
      ),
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
            book.genres?.length > 0 &&
              el(
                'div',
                { class: 'detail-genres' },
                book.genres.slice(0, 5).map((g) =>
                  g.slug
                    ? el('a', { class: 'genre-chip', href: `#/list/${source}/the-loai/${g.slug}`, text: g.name })
                    : el('span', { class: 'genre-chip', text: g.name })
                )
              )
          )
        ),
        el(
          'div',
          { class: 'detail-actions' },
          primaryTarget &&
            el('a', {
              class: 'btn btn-primary',
              href: readHref(source, primaryTarget.bookSlug, primaryTarget.chapterSlug),
              text: primaryTarget.label,
            }),
          saveBtn
        ),
        book.lastChapter &&
          el(
            'div',
            { class: 'detail-sub-actions' },
            book.firstChapter &&
              el('a', {
                class: 'btn',
                href: readHref(source, book.firstChapter.bookSlug, book.firstChapter.chapterSlug),
                text: 'Chương 1',
              }),
            el('a', {
              class: 'btn',
              href: readHref(source, book.lastChapter.bookSlug, book.lastChapter.chapterSlug),
              text: 'Mới nhất',
            })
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
        for (const b of swatchBtns) b.classList.remove('active');
        swatchBtns[Object.keys(THEMES).indexOf(key)].classList.add('active');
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

  overlayEl.replaceChildren(
    el(
      'div',
      { class: 'sheet', role: 'dialog', 'aria-label': 'Cài đặt đọc' },
      el('div', { class: 'sheet-head' }, el('h2', { text: 'Giao diện đọc' }), el('button', { class: 'icon-btn', type: 'button', text: 'Đóng', onClick: closeOverlay })),
      el('div', { class: 'setting-row' }, el('span', { class: 'setting-label', text: 'Màu nền' }), el('div', { class: 'theme-swatches' }, swatchBtns)),
      el(
        'div',
        { class: 'setting-row' },
        el('span', { class: 'setting-label', text: 'Cỡ chữ' }),
        el(
          'div',
          { class: 'stepper' },
          el('button', {
            class: 'btn',
            type: 'button',
            text: 'A−',
            onClick() {
              const next = Math.max(15, s.fontSize - 1);
              s = saveSettings({ fontSize: next });
              sizeVal.textContent = `${next}px`;
            },
          }),
          sizeVal,
          el('button', {
            class: 'btn',
            type: 'button',
            text: 'A+',
            onClick() {
              const next = Math.min(26, s.fontSize + 1);
              s = saveSettings({ fontSize: next });
              sizeVal.textContent = `${next}px`;
            },
          })
        )
      ),
      el(
        'div',
        { class: 'setting-row' },
        el('span', { class: 'setting-label', text: 'Giãn dòng' }),
        el(
          'div',
          { class: 'stepper' },
          el('button', {
            class: 'btn',
            type: 'button',
            text: '−',
            onClick() {
              const next = Math.max(1.5, Number((s.lineHeight - 0.1).toFixed(2)));
              s = saveSettings({ lineHeight: next });
              lhVal.textContent = next.toFixed(2);
            },
          }),
          lhVal,
          el('button', {
            class: 'btn',
            type: 'button',
            text: '+',
            onClick() {
              const next = Math.min(2.1, Number((s.lineHeight + 0.1).toFixed(2)));
              s = saveSettings({ lineHeight: next });
              lhVal.textContent = next.toFixed(2);
            },
          })
        )
      ),
      el('div', { class: 'setting-row' }, el('span', { class: 'setting-label', text: 'Phông chữ' }), el('div', { class: 'stepper' }, fontSystemBtn, fontSerifBtn))
    )
  );
  overlayEl.classList.remove('hidden');
}

async function openChapterDrawer(source, bookSlug, currentChapterSlug) {
  const body = el('div', { class: 'drawer-list' }, el('div', { class: 'state', text: 'Đang tải mục lục...' }));
  const controls = el('div', { class: 'chapter-tools hidden' });

  overlayEl.replaceChildren(
    el(
      'div',
      { class: 'sheet', role: 'dialog', 'aria-label': 'Mục lục' },
      el('div', { class: 'sheet-head' }, el('h2', { text: 'Mục lục' }), el('button', { class: 'icon-btn', type: 'button', text: 'Đóng', onClick: closeOverlay })),
      controls,
      body
    )
  );
  overlayEl.classList.remove('hidden');

  try {
    const book = await fetchBook(source, bookSlug);
    const totalPages = Math.max(1, book.totalPages || 1);

    function renderItems(chapters) {
      body.replaceChildren(
        ...chapters.map((c) =>
          el(
            'a',
            {
              class: `chap-row${c.chapterSlug === currentChapterSlug ? ' current' : ''}`,
              href: readHref(source, c.bookSlug, c.chapterSlug),
              onClick: closeOverlay,
            },
            el('span', { class: 'chap-name', text: c.locked ? `🔒 ${c.title}` : c.title }),
            c.createdAt && el('span', { class: 'chap-time', text: c.createdAt })
          )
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
              const items = p === 1 ? book.chapters || [] : (await apiGet(`/api/chapters?${qs.toString()}`)).chapters || [];
              renderItems(items);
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

let scrollSaveTimer = null;
window.addEventListener(
  'scroll',
  () => {
    if (!readerState) return;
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
  setReaderMode(true);
  closeOverlay();
  readerState = null;
  showLoading(`Đang tải chương từ ${sourceName(source)}...`);

  try {
    const qs = new URLSearchParams({ source, book: bookSlug, chapter: chapterSlug });
    const chap = await apiGet(`/api/chapter?${qs.toString()}`);
    if (token !== routeToken) return;

    const prevEntry = getProgress(source, bookSlug);
    const cachedBook = bookCache.get(bookKey(source, bookSlug));
    const shouldRestoreScroll = prevEntry?.chapterSlug === chapterSlug && prevEntry.scrollY > 80;

    saveProgress({
      source,
      slug: bookSlug,
      title: chap.bookTitle || cachedBook?.title || prevEntry?.title || bookSlug,
      cover: cachedBook?.cover || prevEntry?.cover || '',
      chapterSlug,
      chapterTitle: chap.chapterTitle || chapterSlug,
      scrollY: shouldRestoreScroll ? prevEntry.scrollY : 0,
    });

    readerState = { source, bookSlug, chapterSlug, prev: chap.prev, next: chap.next };

    let hudVisible = false;
    const hudTop = el(
      'div',
      { class: 'hud-top hud-hidden-top' },
      el('a', { class: 'icon-btn', href: bookHref(source, bookSlug), 'aria-label': 'Về trang truyện' }, svgIcon(['M15 18l-6-6 6-6'])),
      el('div', { class: 'hud-top-title', text: chap.bookTitle || chap.chapterTitle }),
      el('button', { class: 'icon-btn', type: 'button', text: 'Mục lục', onClick: () => openChapterDrawer(source, bookSlug, chapterSlug) }),
      el('button', { class: 'icon-btn', type: 'button', text: 'Aa', onClick: openSettingsSheet })
    );

    const hudBottom = el(
      'div',
      { class: 'hud-bottom hud-hidden-bottom' },
      chap.prev
        ? el('a', { class: 'btn', href: readHref(source, chap.prev.bookSlug, chap.prev.chapterSlug), text: '‹ Chương trước' })
        : el('button', { class: 'btn', type: 'button', disabled: true, text: '‹ Chương trước' }),
      chap.next
        ? el('a', { class: 'btn btn-primary', href: readHref(source, chap.next.bookSlug, chap.next.chapterSlug), text: 'Chương sau ›' })
        : el('button', { class: 'btn', type: 'button', disabled: true, text: 'Hết chương' })
    );

    function setHud(show) {
      hudVisible = show;
      hudTop.classList.toggle('hud-hidden-top', !show);
      hudBottom.classList.toggle('hud-hidden-bottom', !show);
    }

    const bodyEl = el(
      'div',
      { class: 'reader-body' },
      chap.paragraphs?.length
        ? chap.paragraphs.map((p) => el('p', { text: p }))
        : el('div', { class: 'state', text: 'Không tìm thấy nội dung chương này.' })
    );

    const surface = el(
      'article',
      {
        class: 'reader-surface',
        onClick(e) {
          if (e.target.closest('a, button')) return;
          const sel = window.getSelection();
          if (sel && String(sel).length > 0) return;
          setHud(!hudVisible);
        },
      },
      el(
        'header',
        { class: 'reader-head' },
        el('div', { class: 'reader-book' }, el('span', { class: 'source-tag', text: sourceName(source) }), chap.bookTitle || bookSlug),
        el('h1', { class: 'reader-title', text: chap.chapterTitle || chapterSlug })
      ),
      bodyEl,
      el(
        'div',
        { class: 'reader-nav-end' },
        chap.prev
          ? el('a', { class: 'btn btn-primary', href: readHref(source, chap.prev.bookSlug, chap.prev.chapterSlug), text: '‹ Trước' })
          : el('button', { class: 'btn', type: 'button', disabled: true, text: '‹ Trước' }),
        el('button', { class: 'btn', type: 'button', text: 'Mục lục', onClick: () => openChapterDrawer(source, bookSlug, chapterSlug) }),
        chap.next
          ? el('a', { class: 'btn btn-primary', href: readHref(source, chap.next.bookSlug, chap.next.chapterSlug), text: 'Sau ›' })
          : el('button', { class: 'btn', type: 'button', disabled: true, text: 'Hết' })
      )
    );

    appEl.replaceChildren(hudTop, surface, hudBottom);
    window.scrollTo(0, shouldRestoreScroll ? prevEntry.scrollY : 0);

    if (chap.next) {
      const nextQs = new URLSearchParams({ source, book: chap.next.bookSlug, chapter: chap.next.chapterSlug });
      fetch(`/api/chapter?${nextQs.toString()}`).catch(() => {});
    }
  } catch (err) {
    if (token !== routeToken) return;
    showError(err.message, () => renderReader(++routeToken, source, bookSlug, chapterSlug));
  }
}

function router() {
  const token = ++routeToken;
  closeOverlay();
  readerState = null;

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
window.addEventListener('hashchange', router);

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
