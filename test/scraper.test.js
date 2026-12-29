import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeEntities, stripTags, normalizeUrl, cleanSlug } from '../lib/html.js';
import {
  assertSlug,
  assertChapterSlug,
  assertNumericId,
  assertListType,
  cleanParagraphs,
} from '../lib/http.js';
import { listSources, getSource } from '../lib/sources/index.js';
import * as truyencv from '../lib/sources/truyencv.js';
import * as truyenfull from '../lib/sources/truyenfull.js';
import * as wetruyen from '../lib/sources/wetruyen.js';
import * as truyendoc from '../lib/sources/truyendoc.js';
import { extractJson, resolveGeminiKey, polishParagraphs, pcmToWavBuffer, askStoryQuestion, synthesizeSpeech } from '../lib/ai.js';
import { normalizeTitle, titleScore, extractChapterNumber } from '../lib/switch-source.js';

test('html helpers and validators handle Vietnamese entities and block traversal', () => {
  assert.equal(decodeEntities('T&#226;y M&#244;n Ti&#234;n Tộc'), 'Tây Môn Tiên Tộc');
  assert.equal(decodeEntities('&amp;lt;script&amp;gt;'), '&lt;script&gt;');
  assert.equal(stripTags('<b>Hello</b> <script>bad()</script> &nbsp; World'), 'Hello World');
  assert.equal(normalizeUrl('/media/a.jpg', 'https://truyenfull.live'), 'https://truyenfull.live/media/a.jpg');
  assert.equal(cleanSlug('https://truyencv.io/truyen/vo-dich-thien-menh/'), 'truyen/vo-dich-thien-menh');

  assert.equal(assertSlug('su-huynh-cua-ta-qua-manh'), 'su-huynh-cua-ta-qua-manh');
  assert.equal(assertChapterSlug('chuong-2-c_ZWNdaer!Z1'), 'chuong-2-c_ZWNdaer!Z1');
  assert.equal(assertNumericId('159863'), '159863');
  assert.equal(assertListType('the-loai'), 'the-loai');

  for (const bad of ['', '../etc', 'foo/bar', 'http://evil.com', 'a..b']) {
    assert.throws(() => assertSlug(bad));
    assert.throws(() => assertChapterSlug(bad));
  }
  assert.throws(() => assertNumericId('12abc'));
});

test('source registry exposes all 7 verified sources with full API contract', () => {
  const ids = listSources().map((s) => s.id);
  assert.deepEqual(ids, ['truyencv', 'truyenfull', 'truyenyy', 'truyenhh', 'truyentv', 'wetruyen', 'truyendoc']);
  assert.equal(getSource('').meta.id, 'truyencv');
  for (const id of ids) {
    const src = getSource(id);
    assert.ok(src.meta?.name);
    for (const fn of ['getHome', 'getRanking', 'getList', 'searchBooks', 'getBook', 'getChapters', 'getChapter']) {
      assert.equal(typeof src[fn], 'function', `${id}.${fn} must be a function`);
    }
  }
  assert.throws(() => getSource('metruyenchu'));
  assert.throws(() => getSource('sstruyen'));
  assert.throws(() => getSource('unknown'));
});

test('cleanParagraphs strips scripts, ads, hidden spans, and watermarks', () => {
  const paras = cleanParagraphs(`
    <p>Dòng một.</p>
    <p><span class="hidden" aria-hidden="true">watermark</span>Dòng hai.</p>
    <script>evil()</script>
    <p><a href="http://s.shopee.vn/foo">Quảng cáo</a></p>
  `);
  assert.deepEqual(paras, ['Dòng một.', 'Dòng hai.']);
});

test('truyencv mappers transform WP and InitManga JSON payloads', () => {
  const manga = truyencv.mapMangaItem({
    id: 1994619,
    slug: 'bat-dau-tuon-ra',
    title: { rendered: 'Bắt Đầu Tuôn Ra' },
    modified: '2026-12-29T10:00:00',
    _embedded: {
      'wp:featuredmedia': [{ source_url: 'https://truyencv.io/cover.webp' }],
      'wp:term': [[
        { taxonomy: 'genre', id: 16, name: 'Tiên Hiệp' },
        { taxonomy: 'author_tax', id: 1, name: 'Thành Hữu Đạo' },
      ]],
    },
  });
  assert.equal(manga.source, 'truyencv');
  assert.equal(manga.bookId, '1994619');
  assert.equal(manga.author, 'Thành Hữu Đạo');
  assert.equal(manga.genres[0].slug, '16');
  assert.equal(manga.updatedAt, '2026-12-29');

  const rank = truyencv.mapRankingItem({
    id: 10041,
    rank: 1,
    slug: 'vo-dich-thien-menh',
    title: 'Vô Địch Thiên Mệnh',
    cover: 'https://truyencv.io/a.webp',
    author: 'Thanh Phong Loan',
    genres: ['Huyền Huyễn'],
    views: 8151,
    comments: 184,
  });
  assert.equal(rank.rank, 1);
  assert.equal(rank.views, 8151);

  const chap = truyencv.mapChapterItem({
    id: 1989298,
    number: 178,
    title: 'Chương 178: Mở đầu',
    created_at: '2026-12-29 12:15:27',
    lock_type: 'none',
  }, 'vo-dich-thien-menh');
  assert.equal(chap.chapterSlug, '1989298');
  assert.equal(chap.createdAt, '2026-12-29');
  assert.equal(chap.locked, false);

  const payload = truyencv.parseChapterPayload(
    { id: 100, number: 2, title: 'Chương 2: Test', content: '<div><p>Chương 2: Test</p><p>Đoạn một.</p><p>Đoạn hai.</p></div>' },
    { prev: { id: 99 }, next: { id: 101 } },
    'bo-a',
    'Bộ A'
  );
  assert.equal(payload.prev.chapterSlug, '99');
  assert.equal(payload.next.chapterSlug, '101');
  assert.deepEqual(payload.paragraphs, ['Đoạn một.', 'Đoạn hai.']);

  const found = truyencv.parseSearchChaptersHtml(
    `<div class="chapter-item"><a href="https://truyencv.io/truyen/bo-a/chuong-1/"><h3>Chương 1: Sư <mark>huynh</mark></h3><time datetime="2026-01-02T07:03:05+07:00">12 tháng</time></a></div>`,
    'bo-a'
  );
  assert.equal(found.length, 1);
  assert.equal(found[0].chapterSlug, 'chuong-1');
  assert.equal(found[0].title, 'Chương 1: Sư huynh');
  assert.equal(found[0].createdAt, '2026-01-02');
});

test('truyenfull parser extracts book detail chapters and chapter text', () => {
  const book = truyenfull.parseBookDetail(`
    <h1>Gả Kim Thoa</h1>
    <a itemprop="author">Tiếu Giai Nhân</a>
    <img itemprop="image" src="https://static.truyenfull.live/cover.webp"/>
    <ul class="list-chapter"><li><a href="https://truyenfull.live/ga-kim-thoa/chuong-1/" title="Gả Kim Thoa - Chương 1: Khởi"></a></li></ul>
    <ul class="pagination"><li><a href="https://truyenfull.live/ga-kim-thoa/trang-5/">5</a></li></ul>
  `, 'ga-kim-thoa');
  assert.equal(book.totalPages, 5);
  assert.equal(book.chapters[0].chapterSlug, 'chuong-1');

  const chap = truyenfull.parseChapter(`
    <a class="truyen-title">Gả Kim Thoa</a>
    <a class="chapter-title">Chương 1</a>
    <a id="prev_chap" class="btn disabled" href="#"></a>
    <a id="next_chap" href="https://truyenfull.live/ga-kim-thoa/chuong-2/"></a>
    <div id="chapter-c"><div id="ads-chapter-top"></div><p>Tuyết rơi.</p></div>
    <hr class="chapter-end">
  `, 'ga-kim-thoa', 'chuong-1');
  assert.equal(chap.prev, null);
  assert.equal(chap.next.chapterSlug, 'chuong-2');
  assert.deepEqual(chap.paragraphs, ['Tuyết rơi.']);
});

test('wetruyen parser handles dotted book slugs and .html chapters', () => {
  const book = wetruyen.parseBookDetail(`
    <h3 class="title">Tiên Nghịch</h3>
    <a itemprop="author">Nhĩ Căn</a>
    <img itemprop="image" src="https://cdn.wetruyen.com/cover.jpg"/>
    <ul class="list-chapter">
      <li><a href="https://wetruyen.com/tien-nghich/chuong-1.html" title="Tiên Nghịch - Chương 1: Ly hương"></a></li>
    </ul>
    <a href="https://wetruyen.com/tien-nghich.2/trang-40/">40</a>
  `, 'tien-nghich.2');
  assert.equal(book.totalPages, 40);
  assert.equal(book.chapters[0].chapterSlug, 'chuong-1');

  const chap = wetruyen.parseChapter(`
    <a class="truyen-title">Tiên Nghịch</a>
    <a class="chapter-title">Chương 1</a>
    <a id="prev_chap" href="javascript:void(0)"></a>
    <a id="next_chap" href="https://wetruyen.com/tien-nghich/chuong-2.html"></a>
    <div id="chapter-c" class="chapter-c">Thiết Trụ ngồi.<br /><br />Hắn ngẩn ngơ.</div>
    <hr class="chapter-end">
  `, 'tien-nghich.2', 'chuong-1.html');
  assert.equal(chap.prev, null);
  assert.equal(chap.next.chapterSlug, 'chuong-2');
  assert.deepEqual(chap.paragraphs, ['Thiết Trụ ngồi.', 'Hắn ngẩn ngơ.']);
});

test('truyendoc parser extracts chapters and whitespace-pre-line body', () => {
  const book = truyendoc.parseBookDetail(`
    <h1>Cửu Tinh Thiên Thần Quyết</h1>
    <span>1628 chương</span>
    <a href="https://truyendoc.online/truyen/cuu-tinh/chuong/1">Chương 1: Khởi đầu</a>
    <a href="https://truyendoc.online/truyen/cuu-tinh?page=12">12</a>
  `, 'cuu-tinh');
  assert.equal(book.chapterCount, 1628);
  assert.equal(book.totalPages, 12);
  assert.equal(book.chapters[0].chapterSlug, '1');

  const chap = truyendoc.parseChapter(`
    <h1>Chương 1: Khởi đầu</h1>
    <a href="https://truyendoc.online/truyen/cuu-tinh">Cửu Tinh</a>
    <div class="max-w-none whitespace-pre-line" style="font-size:18px">Dòng một.\n\nDòng hai.</div>
    <a href="https://truyendoc.online/truyen/cuu-tinh/chuong/2">Chương sau →</a>
  `, 'cuu-tinh', '1');
  assert.equal(chap.prev, null);
  assert.equal(chap.next.chapterSlug, '2');
  assert.deepEqual(chap.paragraphs, ['Dòng một.', 'Dòng hai.']);
});

test('ai helpers parse fenced JSON, validate Gemini API key and mode', async () => {
  assert.deepEqual(extractJson('{"paragraphs":["a","b"]}'), { paragraphs: ['a', 'b'] });
  assert.deepEqual(extractJson('```json\n{"realm":"Trúc Cơ"}\n```'), { realm: 'Trúc Cơ' });
  const prev = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    assert.throws(() => resolveGeminiKey(''));
    assert.throws(() => resolveGeminiKey('short'));
    assert.throws(() => resolveGeminiKey('...Ab12'));
    assert.throws(() => resolveGeminiKey('AIza...1234'));
    assert.throws(() => resolveGeminiKey('AIzaSyA1234567890_bad!key'));
    assert.equal(resolveGeminiKey('AIzaSyA1234567890_abcdefghij'), 'AIzaSyA1234567890_abcdefghij');
    assert.equal(resolveGeminiKey(' "AIzaSyA1234567890_abcdefghij\u200B" '), 'AIzaSyA1234567890_abcdefghij');
    assert.equal(resolveGeminiKey('AQ.Ab8RN6L_testKeyWithDot1234567890abcdef'), 'AQ.Ab8RN6L_testKeyWithDot1234567890abcdef');
    assert.equal(resolveGeminiKey('x-goog-api-key: AQ.Ab8RN6L_testKeyWithDot1234567890abcdef'), 'AQ.Ab8RN6L_testKeyWithDot1234567890abcdef');
  } finally {
    if (prev) process.env.GEMINI_API_KEY = prev;
  }
  await assert.rejects(() => polishParagraphs({ apiKey: 'AIzaSyA1234567890_abcdefghij', paragraphs: ['hi'], mode: 'bad_mode' }));
  await assert.rejects(() => polishParagraphs({ apiKey: 'AIzaSyA1234567890_abcdefghij', paragraphs: [], mode: 'fix_font' }));
});

test('pcmToWavBuffer creates valid 44-byte RIFF/WAVE header and AI Q&A/TTS validate input', async () => {
  const pcm = Buffer.alloc(4800, 0);
  const wav = pcmToWavBuffer(pcm, 24000, 1, 16);
  assert.equal(wav.length, 44 + pcm.length);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(4), 36 + pcm.length);
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.readUInt32LE(24), 24000);
  assert.equal(wav.readUInt32LE(40), pcm.length);

  const key = 'AQ.Ab8RN6L_testKeyWithDot1234567890abcdef';
  await assert.rejects(() => askStoryQuestion({ apiKey: key, question: '', contextText: 'ctx' }));
  await assert.rejects(() => askStoryQuestion({ apiKey: key, question: 'ai?', contextText: '' }));
  await assert.rejects(() => synthesizeSpeech({ apiKey: key, text: '' }));
  await assert.rejects(() => synthesizeSpeech({ apiKey: key, text: 'a'.repeat(1300) }));
});

test('switch-source helpers normalize titles and extract chapter numbers', () => {
  assert.equal(normalizeTitle('Thần Đạo Đan Tôn (Dịch) [Full]'), 'than dao dan ton');
  assert.equal(titleScore('Thần Đạo Đan Tôn', 'Than Dao Dan Ton (Full)'), 1);
  assert.ok(titleScore('Vô Địch Thiên Mệnh', 'Vô Địch Thiên Mệnh - Truyện') >= 0.85);
  assert.equal(extractChapterNumber('Chương 320: Đại chiến'), 320);
  assert.equal(extractChapterNumber('chuong-45'), 45);
  assert.equal(extractChapterNumber('108'), 108);
});
