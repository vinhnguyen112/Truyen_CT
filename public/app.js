const STORAGE_KEYS = {
  library: 'mr_library',
  progress: 'mr_progress',
  settings: 'mr_settings',
  source: 'mr_source_v2',
};

const FALLBACK_SOURCES = [
  {
    id: 'truyenfull',
    name: 'TruyenFull',
    filters: [
      { type: 'danh-sach', slug: 'truyen-hot', name: 'Truyện Hot' },
      { type: 'danh-sach', slug: 'truyen-full', name: 'Truyện Full' },
      { type: 'danh-sach', slug: 'truyen-moi', name: 'Truyện Mới' },
      { type: 'the-loai', slug: 'tien-hiep', name: 'Tiên Hiệp' },
      { type: 'the-loai', slug: 'huyen-huyen', name: 'Huyền Huyễn' },
      { type: 'the-loai', slug: 'ngon-tinh', name: 'Ngôn Tình' },
      { type: 'the-loai', slug: 'do-thi', name: 'Đô Thị' },
    ],
  },
  { id: 'truyenhh', name: 'TruyenHH', filters: [] },
  { id: 'truyentv', name: 'TruyenTV', filters: [] },
  { id: 'sstruyen', name: 'SSTruyen', filters: [] },
  { id: 'metruyenchu', name: 'MeTruyenChu', filters: [] },
  { id: 'truyenyy', name: 'TruyenYY', filters: [] },
];

const THEMES = {
  oled: { label: 'Đen', bg: '#000000', fg: '#d4d4d8', meta: '#000000' },
  dark: { label: 'Tối', bg: '#18181b', fg: '#e4e4e7', meta: '#18181b' },
  sepia: { label: 'Vàng', bg: '#f6f0e2', fg: '#3b2f20', meta: '#f6f0e2' },
  light: { label: 'Sáng', bg: '#ffffff', fg: '#18181b', meta: '#ffffff' },
};

const DEFAULT_SETTINGS = {
  theme: 'oled',
  fontSize: 19,
  lineHeight: 1.75,
  font: 'system',
};

const appEl = document.getElementById('app');
const tabbarEl = document.getElementById('tabbar');
const overlayEl = document.getElementById('overlay');

let sourcesList = FALLBACK_SOURCES;
const bookCache = new Map();
let readerState = null;
let routeToken = 0;

function sourceName(id) {
  return sourcesList.find((s) => s.id === id)?.name || id || 'MeTruyenChu';
}

function sourceFilters(id) {
  return sourcesList.find((s) => s.id === id)?.filters || [];
}

function bookKey(source, slug) {
  return `${source || 'metruyenchu'}:${slug}`;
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

function getActiveSource() {
  const saved = readStore(STORAGE_KEYS.source, 'truyenfull');
  return sourcesList.some((s) => s.id === saved) ? saved : 'truyenfull';
}

function setActiveSource(id) {
  writeStore(STORAGE_KEYS.source, id);
}

function getLibrary() {
  const list = readStore(STORAGE_KEYS.library, []);
  if (!Array.isArray(list)) return [];
  return list.map((b) => ({ ...b, source: b.source || 'metruyenchu' }));
}

function isSaved(source, slug) {
  const k = bookKey(source, slug);
  return getLibrary().some((b) => bookKey(b.source, b.slug) === k);
}

function toggleSaved(book) {
  const src = book.source || 'metruyenchu';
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
  const map = getProgressMap();
  return map[bookKey(source, slug)] || (source === 'metruyenchu' ? map[slug] : null) || null;
}

function saveProgress(entry) {
  const src = entry.source || 'metruyenchu';
  const k = bookKey(src, entry.slug);
  const map = getProgressMap();
  const legacy = src === 'metruyenchu' ? map[entry.slug] : null;
  if (legacy) delete map[entry.slug];
  map[k] = {
    ...(legacy || {}),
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
  if (source === 'metruyenchu') delete map[slug];
  writeStore(STORAGE_KEYS.progress, map);
}

function getSettings() {
  return { ...DEFAULT_SETTINGS, ...readStore(STORAGE_KEYS.settings, {}) };
}

function applySettings(s) {
  const theme = THEMES[s.theme] ? s.theme : 'oled';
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
}

function saveSettings(partial) {
  const next = { ...getSettings(), ...partial };
  writeStore(STORAGE_KEYS.settings, next);
  applySettings(next);
  return next;
}

// Safe DOM builder — uses textContent for all scraped strings.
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
  if (!src) {
    return el('div', { class: className || 'cover-ph', 'aria-hidden': 'true' });
  }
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
  if (!res.ok) {
    throw new Error(data?.error || `Lỗi kết nối (${res.status})`);
  }
  return data;
}

function setActiveTab(name) {
  for (const a of tabbarEl.querySelectorAll('.tab')) {
    a.classList.toggle('active', a.dataset.tab === name);
  }
}

function setReaderMode(on) {
  document.body.classList.toggle('in-reader', on);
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
  return `#/book/${encodeURIComponent(source || 'metruyenchu')}/${encodeURIComponent(slug)}`;
}

function readHref(source, bookSlug, chapterSlug) {
  return `#/read/${encodeURIComponent(source || 'metruyenchu')}/${encodeURIComponent(bookSlug)}/${encodeURIComponent(chapterSlug)}`;
}

function renderBookRow(item, showSource = false) {
  const src = item.source || 'metruyenchu';
  const metaParts = [];
  if (item.author) metaParts.push(item.author);
  if (item.chapters) metaParts.push(`${item.chapters} chương`);
  if (!metaParts.length && item.chapterTitle) metaParts.push(item.chapterTitle);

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
        item.isFull && el('span', { class: 'badge', text: 'FULL' })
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

function renderLibrary() {
  setReaderMode(false);
  setActiveTab('library');
  const progress = Object.values(getProgressMap())
    .map((p) => ({ ...p, source: p.source || 'metruyenchu' }))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const saved = getLibrary();

  const page = el('div', { class: 'page' }, el('div', { class: 'page-header' }, el('h1', { text: 'Tủ truyện' })));

  if (!progress.length && !saved.length) {
    page.appendChild(
      el(
        'div',
        { class: 'state' },
        el('div', { text: 'Tủ truyện đang trống.' }),
        el('a', { class: 'btn btn-primary', href: '#/discover', text: 'Khám phá truyện' })
      )
    );
    appEl.replaceChildren(page);
    return;
  }

  if (progress.length) {
    page.appendChild(el('div', { class: 'section-title', text: 'Đang đọc gần đây' }));
    const list = el('div', { class: 'list' });
    for (const p of progress) {
      list.appendChild(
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
      );
    }
    page.appendChild(list);
  }

  if (saved.length) {
    page.appendChild(el('div', { class: 'section-title', text: 'Truyện đã lưu' }));
    page.appendChild(el('div', { class: 'list' }, saved.map((b) => renderBookRow(b, true))));
  }

  appEl.replaceChildren(page);
}

function buildSourceBar(activeId, onPick, includeAll = false) {
  const pills = [];
  if (includeAll) {
    pills.push(
      el('button', {
        class: `pill${activeId === 'all' ? ' active' : ''}`,
        type: 'button',
        text: 'Tất cả 6 nguồn',
        onClick: () => onPick('all'),
      })
    );
  }
  for (const s of sourcesList) {
    pills.push(
      el('button', {
        class: `pill${activeId === s.id ? ' active' : ''}`,
        type: 'button',
        text: s.name,
        onClick: () => onPick(s.id),
      })
    );
  }
  return el('div', { class: 'pills source-bar' }, pills);
}

async function renderDiscover(token, sourceOverride) {
  setReaderMode(false);
  setActiveTab('discover');
  const activeSource = sourceOverride || getActiveSource();
  setActiveSource(activeSource);

  const bar = buildSourceBar(activeSource, (id) => {
    if (id !== activeSource) {
      setActiveSource(id);
      renderDiscover(++routeToken, id);
    }
  });

  const content = el('div', {}, el('div', { class: 'state', text: `Đang tải từ ${sourceName(activeSource)}...` }));
  const page = el(
    'div',
    { class: 'page' },
    el('div', { class: 'page-header' }, el('h1', { text: 'Khám phá' })),
    bar,
    content
  );
  appEl.replaceChildren(page);

  try {
    const data = await apiGet(`/api/home?source=${encodeURIComponent(activeSource)}`);
    if (token !== routeToken) return;

    const nodes = [];
    const filters = sourceFilters(activeSource);

    if (data.hot?.length) {
      nodes.push(el('div', { class: 'section-title', text: 'Truyện Hot' }));
      nodes.push(
        el(
          'div',
          { class: 'hot-strip' },
          data.hot.map((b) =>
            el(
              'a',
              { class: 'hot-card', href: bookHref(activeSource, b.slug) },
              coverImg(b.cover, b.title),
              el('span', { text: b.title })
            )
          )
        )
      );
    }

    if (filters.length) {
      nodes.push(
        el(
          'div',
          { class: 'pills' },
          filters.map((f) =>
            el('a', {
              class: 'pill',
              href: `#/list/${encodeURIComponent(activeSource)}/${encodeURIComponent(f.type)}/${encodeURIComponent(f.slug)}`,
              text: f.name,
            })
          )
        )
      );
    }

    if (data.updated?.length) {
      nodes.push(el('div', { class: 'section-title', text: 'Mới cập nhật' }));
      nodes.push(
        el(
          'div',
          { class: 'list' },
          data.updated.map((u) =>
            el(
              'a',
              { class: 'update-row', href: bookHref(activeSource, u.slug) },
              el(
                'div',
                { class: 'update-row-top' },
                el('div', { class: 'update-row-title', text: u.title }),
                u.chapterText && el('div', { class: 'update-row-chap', text: u.chapterText })
              ),
              (u.genres?.length || u.updatedAt) &&
                el(
                  'div',
                  {
                    class: 'update-row-sub',
                    text: [u.genres?.map((g) => g.name).join(', '), u.updatedAt].filter(Boolean).join(' · '),
                  }
                )
            )
          )
        )
      );
    }

    if (!nodes.length) {
      nodes.push(el('div', { class: 'state', text: 'Nguồn này hiện chưa trả về dữ liệu trang chủ.' }));
    }
    content.replaceChildren(...nodes);
  } catch (err) {
    if (token !== routeToken) return;
    content.replaceChildren(
      el(
        'div',
        { class: 'state' },
        el('div', { text: err.message }),
        el('button', {
          class: 'btn btn-primary',
          type: 'button',
          text: 'Thử lại',
          onClick: () => renderDiscover(++routeToken, activeSource),
        })
      )
    );
  }
}

async function renderList(token, source, type, slug, pageNum = 1) {
  setReaderMode(false);
  setActiveTab('discover');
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
        el(
          'a',
          { class: 'icon-btn', href: '#/discover', 'aria-label': 'Quay lại' },
          svgIcon(['M15 18l-6-6 6-6'])
        ),
        el('h1', { style: 'flex:1;font-size:19px', text: `${data.heading || slug}` }),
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
          text: 'Trang trước',
          onClick: () => {
            location.hash = `#/list/${encodeURIComponent(source)}/${encodeURIComponent(type)}/${encodeURIComponent(slug)}?page=${pageNum - 1}`;
          },
        }),
        el('span', { class: 'pager-info', text: `Trang ${pageNum}` }),
        el('button', {
          class: 'btn',
          type: 'button',
          disabled: !data.hasNext,
          text: 'Trang sau',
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

  const input = el('input', {
    class: 'search-input',
    type: 'search',
    name: 'q',
    placeholder: 'Nhập tên truyện hoặc từ khóa...',
    value: query,
    autocomplete: 'off',
  });

  const bar = buildSourceBar(
    source,
    (id) => {
      const q = input.value.trim();
      location.hash = q
        ? `#/search?q=${encodeURIComponent(q)}&source=${encodeURIComponent(id)}`
        : `#/search?source=${encodeURIComponent(id)}`;
    },
    true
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
    el('div', { class: 'page-header' }, el('h1', { text: 'Tìm kiếm' })),
    form,
    bar,
    resultsBox
  );
  appEl.replaceChildren(page);

  if (!query) {
    resultsBox.appendChild(
      el('div', { class: 'state', text: 'Tìm một lần trên cả 6 nguồn truyện (hoặc chọn từng nguồn ở trên).' })
    );
    return;
  }

  resultsBox.appendChild(el('div', { class: 'state', text: source === 'all' ? 'Đang tìm trên 6 nguồn...' : `Đang tìm trên ${sourceName(source)}...` }));
  try {
    const qs = new URLSearchParams({ q: query, source, page: String(pageNum) });
    const data = await apiGet(`/api/search?${qs.toString()}`);
    if (token !== routeToken) return;

    resultsBox.replaceChildren(
      data.items?.length
        ? el('div', { class: 'list' }, data.items.map((item) => renderBookRow({ ...item, source: item.source || source }, source === 'all')))
        : el('div', { class: 'state', text: `Không tìm thấy kết quả cho "${query}".` }),
      source !== 'all' &&
        data.items?.length &&
        el(
          'div',
          { class: 'pager' },
          el('button', {
            class: 'btn',
            type: 'button',
            disabled: pageNum <= 1,
            text: 'Trang trước',
            onClick: () => {
              location.hash = `#/search?q=${encodeURIComponent(query)}&source=${encodeURIComponent(source)}&page=${pageNum - 1}`;
            },
          }),
          el('span', { class: 'pager-info', text: `Trang ${pageNum}` }),
          el('button', {
            class: 'btn',
            type: 'button',
            disabled: !data.hasNext,
            text: 'Trang sau',
            onClick: () => {
              location.hash = `#/search?q=${encodeURIComponent(query)}&source=${encodeURIComponent(source)}&page=${pageNum + 1}`;
            },
          })
        )
    );
  } catch (err) {
    if (token !== routeToken) return;
    resultsBox.replaceChildren(el('div', { class: 'state', text: err.message }));
  }
}

async function fetchBook(source, slug) {
  const key = bookKey(source, slug);
  if (bookCache.has(key)) return bookCache.get(key);
  const data = await apiGet(`/api/book?source=${encodeURIComponent(source)}&slug=${encodeURIComponent(slug)}`);
  bookCache.set(key, data);
  return data;
}

async function renderBook(token, source, slug) {
  setReaderMode(false);
  setActiveTab('');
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
    if (descEl) {
      descEl.addEventListener('click', () => descEl.classList.toggle('desc-clamped'));
    }

    let chapPage = 1;
    let reversed = false;
    let currentChapters = book.chapters || [];
    const listEl = el('div');

    function drawChapters() {
      const items = reversed ? [...currentChapters].reverse() : currentChapters;
      listEl.replaceChildren(
        ...items.map((c) =>
          el('a', {
            class: `chap-item${progress?.chapterSlug === c.chapterSlug ? ' current' : ''}`,
            href: readHref(source, c.bookSlug, c.chapterSlug),
            text: c.title,
          })
        )
      );
    }

    const totalPages = Math.max(1, book.totalPages || 1);
    const pageSelect = el(
      'select',
      {
        'aria-label': 'Chọn trang danh sách chương',
        async onChange() {
          chapPage = Number.parseInt(pageSelect.value, 10) || 1;
          listEl.replaceChildren(el('div', { class: 'state', text: 'Đang tải danh sách chương...' }));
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
            listEl.replaceChildren(el('div', { class: 'state', text: err.message }));
          }
        },
      },
      Array.from({ length: totalPages }, (_, i) => {
        const p = i + 1;
        return el('option', { value: p, text: `Trang ${p} / ${totalPages}` });
      })
    );

    const sortBtn = el('button', {
      class: 'btn',
      type: 'button',
      text: 'Đảo thứ tự',
      onClick() {
        reversed = !reversed;
        drawChapters();
      },
    });

    drawChapters();

    const metaLines = [
      book.author && `Tác giả: ${book.author}`,
      book.genres?.length && `Thể loại: ${book.genres.map((g) => g.name).join(', ')}`,
      book.chapterCount ? `Số chương: ${book.chapterCount}` : '',
      book.status ? `Trạng thái: ${book.status}` : '',
    ].filter(Boolean);

    const page = el(
      'div',
      { class: 'page' },
      el(
        'div',
        { class: 'page-header' },
        el(
          'button',
          {
            class: 'icon-btn',
            type: 'button',
            'aria-label': 'Quay lại',
            onClick: () => history.back(),
          },
          svgIcon(['M15 18l-6-6 6-6'])
        ),
        el('div', { style: 'flex:1' }),
        el('span', { class: 'source-tag', text: sourceName(source) })
      ),
      el(
        'div',
        { class: 'detail-hero' },
        coverImg(book.cover, book.title, 'detail-cover'),
        el(
          'div',
          { class: 'detail-info' },
          el('h1', { text: book.title }),
          ...metaLines.map((line) => el('div', { class: 'detail-meta', text: line }))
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
      descEl,
      el('div', { class: 'section-title', text: 'Danh sách chương' }),
      totalPages > 1 || currentChapters.length > 1
        ? el('div', { class: 'chapter-controls' }, totalPages > 1 && pageSelect, sortBtn)
        : null,
      listEl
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
      el(
        'div',
        { class: 'sheet-head' },
        el('h2', { text: 'Giao diện đọc' }),
        el('button', { class: 'icon-btn', type: 'button', text: 'Đóng', onClick: closeOverlay })
      ),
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
      el(
        'div',
        { class: 'setting-row' },
        el('span', { class: 'setting-label', text: 'Phông chữ' }),
        el('div', { class: 'stepper' }, fontSystemBtn, fontSerifBtn)
      )
    )
  );
  overlayEl.classList.remove('hidden');
}

async function openChapterDrawer(source, bookSlug, currentChapterSlug) {
  const body = el('div', { class: 'drawer-list' }, el('div', { class: 'state', text: 'Đang tải mục lục...' }));
  const controls = el('div', { class: 'chapter-controls hidden' });

  overlayEl.replaceChildren(
    el(
      'div',
      { class: 'sheet', role: 'dialog', 'aria-label': 'Mục lục' },
      el(
        'div',
        { class: 'sheet-head' },
        el('h2', { text: 'Mục lục' }),
        el('button', { class: 'icon-btn', type: 'button', text: 'Đóng', onClick: closeOverlay })
      ),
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
          el('a', {
            class: `chap-item${c.chapterSlug === currentChapterSlug ? ' current' : ''}`,
            href: readHref(source, c.bookSlug, c.chapterSlug),
            text: c.title,
            onClick: closeOverlay,
          })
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
              const qs = new URLSearchParams({
                source,
                slug: bookSlug,
                bid: book.bookId || bookSlug,
                page: String(p),
              });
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
      el('button', {
        class: 'icon-btn',
        type: 'button',
        text: 'Mục lục',
        onClick: () => openChapterDrawer(source, bookSlug, chapterSlug),
      }),
      el('button', { class: 'icon-btn', type: 'button', text: 'Aa', onClick: openSettingsSheet })
    );

    const hudBottom = el(
      'div',
      { class: 'hud-bottom hud-hidden-bottom' },
      chap.prev
        ? el('a', { class: 'btn', href: readHref(source, chap.prev.bookSlug, chap.prev.chapterSlug), text: '‹ Chương trước' })
        : el('button', { class: 'btn', type: 'button', disabled: true, text: '‹ Chương trước' }),
      chap.next
        ? el('a', { class: 'btn btn-primary', href: readHref(source, chap.next.bookSlug, chap.next.chapterSlug), text: 'Chương tiếp ›' })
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
          ? el('a', { class: 'btn', href: readHref(source, chap.prev.bookSlug, chap.prev.chapterSlug), text: '‹ Trước' })
          : el('button', { class: 'btn', type: 'button', disabled: true, text: '‹ Trước' }),
        el('button', { class: 'btn', type: 'button', text: 'Mục lục', onClick: () => openChapterDrawer(source, bookSlug, chapterSlug) }),
        chap.next
          ? el('a', { class: 'btn btn-primary', href: readHref(source, chap.next.bookSlug, chap.next.chapterSlug), text: 'Tiếp ›' })
          : el('button', { class: 'btn', type: 'button', disabled: true, text: 'Hết' })
      )
    );

    appEl.replaceChildren(hudTop, surface, hudBottom);
    window.scrollTo(0, shouldRestoreScroll ? prevEntry.scrollY : 0);

    // Prefetch next chapter so turning pages is instant & cached offline.
    if (chap.next) {
      const nextQs = new URLSearchParams({
        source,
        book: chap.next.bookSlug,
        chapter: chap.next.chapterSlug,
      });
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
    const hasHistory = Object.keys(getProgressMap()).length > 0 || getLibrary().length > 0;
    hash = hasHistory ? '#/library' : '#/discover';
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

  if (parts[0] === 'library') return renderLibrary();
  if (parts[0] === 'discover') return renderDiscover(token);
  if (parts[0] === 'search') return renderSearch(token, params.get('q') || '', params.get('source') || 'all', pageNum);
  if (parts[0] === 'list') {
    if (parts.length >= 4) return renderList(token, parts[1], parts[2], parts[3], pageNum);
    if (parts.length === 3) return renderList(token, 'metruyenchu', parts[1], parts[2], pageNum);
  }
  if (parts[0] === 'book') {
    if (parts.length >= 3) return renderBook(token, parts[1], parts[2]);
    if (parts.length === 2) return renderBook(token, 'metruyenchu', parts[1]);
  }
  if (parts[0] === 'read') {
    if (parts.length >= 4) return renderReader(token, parts[1], parts[2], parts[3]);
    if (parts.length === 3) return renderReader(token, 'metruyenchu', parts[1], parts[2]);
  }

  renderDiscover(token);
}

applySettings(getSettings());
window.addEventListener('hashchange', router);

apiGet('/api/sources')
  .then((res) => {
    if (Array.isArray(res?.sources) && res.sources.length) {
      sourcesList = res.sources;
    }
  })
  .catch(() => {})
  .finally(router);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
