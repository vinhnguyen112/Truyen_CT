import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeEntities, stripTags, normalizeUrl, cleanSlug } from '../lib/html.js';
import {
  assertSlug,
  assertChapterSlug,
  assertNumericId,
  assertListType,
  unwrapNextImage,
  cleanParagraphs,
} from '../lib/http.js';
import { listSources, getSource } from '../lib/sources/index.js';
import * as metruyenchu from '../lib/sources/metruyenchu.js';
import * as truyenyy from '../lib/sources/truyenyy.js';
import * as truyenhh from '../lib/sources/truyenhh.js';
import * as truyentv from '../lib/sources/truyentv.js';
import * as truyenfull from '../lib/sources/truyenfull.js';
import * as sstruyen from '../lib/sources/sstruyen.js';

test('html helpers and validators handle Vietnamese entities and block traversal', () => {
  assert.equal(decodeEntities('T&#226;y M&#244;n Ti&#234;n Tộc'), 'Tây Môn Tiên Tộc');
  assert.equal(decodeEntities('&amp;lt;script&amp;gt;'), '&lt;script&gt;');
  assert.equal(stripTags('<b>Hello</b> <script>bad()</script> &nbsp; World'), 'Hello World');
  assert.equal(normalizeUrl('/media/book/a.jpg', 'https://metruyenchu.com.vn'), 'https://metruyenchu.com.vn/media/book/a.jpg');
  assert.equal(cleanSlug('https://metruyenchu.com.vn/tay-mon-tien-toc/'), 'tay-mon-tien-toc');
  assert.equal(
    unwrapNextImage('/_next/image?url=https%3A%2F%2Fs2.ttyapi.site%2Fcover.webp&w=640&q=75', 'https://truyenyy.online'),
    'https://s2.ttyapi.site/cover.webp'
  );

  assert.equal(assertSlug('tay-mon-tien-toc'), 'tay-mon-tien-toc');
  assert.equal(assertChapterSlug('chuong-2-c_ZWNdaer!Z1'), 'chuong-2-c_ZWNdaer!Z1');
  assert.equal(assertNumericId('91057'), '91057');
  assert.equal(assertListType('the-loai'), 'the-loai');

  for (const bad of ['', '../etc', 'foo/bar', 'http://evil.com', 'a..b']) {
    assert.throws(() => assertSlug(bad));
    assert.throws(() => assertChapterSlug(bad));
  }
  assert.throws(() => assertNumericId('12abc'));
});

test('source registry exposes 6 sources and rejects unknown id', () => {
  const ids = listSources().map((s) => s.id);
  assert.deepEqual(ids, ['truyenfull', 'truyenhh', 'truyentv', 'sstruyen', 'metruyenchu', 'truyenyy']);
  assert.equal(getSource('').meta.id, 'truyenfull');
  assert.equal(getSource('truyenyy').meta.name, 'TruyenYY');
  assert.throws(() => getSource('unknown-site'));
});

test('cleanParagraphs strips scripts, ads, hidden spans, and watermark URLs', () => {
  const paras = cleanParagraphs(`
    <p>Dòng một.</p>
    <p><span class="hidden" aria-hidden="true">abc Truyện đăng tại TruyenYY, vui lòng không sao chép xyz</span>Dòng hai.</p>
    <script>evil()</script>
    <p><a href="http://s.shopee.vn/foo">Quảng cáo</a></p>
    <p>https://metruyenchu.com.vn</p>
  `);
  assert.deepEqual(paras, ['Dòng một.', 'Dòng hai.']);
});

test('metruyenchu parser handles book list &amp;page=2 and clean chapter', () => {
  const list = metruyenchu.parseBookList(`
    <h1>Tìm kiếm</h1>
    <div class="truyen-list">
      <div class="item">
        <h3><a href="/truyen-a">Truyện A</a><i class="status status-full"></i></h3>
        <p class="line"><span>Số chương :</span> 12</p>
      </div>
    </div>
    <div class="phan-trang"><a class="btn-page" href="/search?q=tien&amp;page=2">2</a></div>
  `, 1);
  assert.equal(list.items.length, 1);
  assert.equal(list.items[0].source, 'metruyenchu');
  assert.equal(list.hasNext, true);

  const chap = metruyenchu.parseChapter(`
    <h1 class="current-book"><a href="/a">Truyện A</a></h1>
    <h2 class="current-chapter"><a href="/a/c1">Chương 1</a></h2>
    <div class="chapter_control"><a href='#' class='back disabled'></a><a href='/a/c2!_' class='next'></a></div>
    <div class="truyen"><p>Nội dung sạch.</p><script>bad()</script></div>
    <div class="chapter_wrap control-last"></div>
  `, 'a', 'c1');
  assert.equal(chap.prev, null);
  assert.equal(chap.next.chapterSlug, 'c2!_');
  assert.deepEqual(chap.paragraphs, ['Nội dung sạch.']);
});

test('truyenyy parser restores flex order:N paragraph sequence and strips watermarks', () => {
  const chap = truyenyy.parseChapter(`
    <h1>Chương 1: Mở đầu</h1>
    <a href="/truyen/bo-a">Bộ A</a>
    <div class="reader-text flex flex-col">
      <p style="order:2"><span class="hidden" aria-hidden="true">xxxx Truyện đăng tại TruyenYY, vui lòng không sao chép yyyy</span>Đoạn thứ hai.</p>
      <p style="order:1"><span class="hidden" aria-hidden="true">aaaa Truyện đăng tại TruyenYY, vui lòng không sao chép bbbb</span>Đoạn thứ nhất.</p>
      <p style="order:3">Đoạn thứ ba.</p>
    </div>
    <a href="/truyen/bo-a/chuong-2">Chương sau</a>
  `, 'bo-a', 'chuong-1');
  assert.equal(chap.bookTitle, 'Bộ A');
  assert.equal(chap.next.chapterSlug, 'chuong-2');
  assert.deepEqual(chap.paragraphs, ['Đoạn thứ nhất.', 'Đoạn thứ hai.', 'Đoạn thứ ba.']);
});

test('truyenhh parser extracts chapter content and rel prev/next', () => {
  const chap = truyenhh.parseChapter(`
    <link rel="prev" href="https://truyenhh.com/truyen/bo-h/chuong-1/"/>
    <link rel="next" href="https://truyenhh.com/truyen/bo-h/chuong-3/"/>
    <h1>Chương 2</h1>
    <a href="https://truyenhh.com/truyen/bo-h/">Bộ H</a>
    <div class="chuong-content"><p>Đoạn A.</p><p>Đoạn B.</p></div>
  `, 'bo-h', 'chuong-2');
  assert.equal(chap.prev.chapterSlug, 'chuong-1');
  assert.equal(chap.next.chapterSlug, 'chuong-3');
  assert.deepEqual(chap.paragraphs, ['Đoạn A.', 'Đoạn B.']);
});

test('truyentv parser extracts chapter content and prev/next buttons', () => {
  const chap = truyentv.parseChapter(`
    <a href="https://www.tvtruyen2.com/bo-t.html">Bộ T</a>
    <div class="chapter-modal-chapter-name">Chương 2</div>
    <a id="prev_chap" href="https://www.tvtruyen2.com/bo-t/chuong-1"></a>
    <a id="next_chap" href="https://www.tvtruyen2.com/bo-t/chuong-3"></a>
    <div id="chapter-content"><div><p>Nội dung TV 1.</p><p>Nội dung TV 2.</p></div></div>
    <hr class="chapter-end"/>
  `, 'bo-t', 'chuong-2');
  assert.equal(chap.prev.chapterSlug, 'chuong-1');
  assert.equal(chap.next.chapterSlug, 'chuong-3');
  assert.deepEqual(chap.paragraphs, ['Nội dung TV 1.', 'Nội dung TV 2.']);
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
  assert.equal(book.chapters[0].title, 'Chương 1: Khởi');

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

test('sstruyen parser extracts chapter list and chapter content', () => {
  const book = sstruyen.parseBookDetail(`
    <h1 itemProp="name">Vân Sơ Lệnh</h1>
    <a href="/doc-truyen/van-so-lenh-chuong-1-100">Đọc ngay</a>
    <li itemProp="hasPart"><a href="/doc-truyen/van-so-lenh-chuong-2-101"><span itemProp="name">Chương 2</span></a></li>
  `, 'van-so-lenh');
  assert.equal(book.firstChapter.chapterSlug, 'van-so-lenh-chuong-1-100');
  assert.equal(book.chapters[0].chapterSlug, 'van-so-lenh-chuong-2-101');

  const chap = sstruyen.parseChapter(`
    <h1>Chương 1</h1>
    <a href="/truyen/van-so-lenh">Vân Sơ Lệnh</a>
    <a href="/doc-truyen/van-so-lenh-chuong-2-101"><button aria-label="Chương tiếp theo">Sau</button></a>
    <div class="wrapper prose max-w-none"><p>Đầu đau như búa bổ.</p></div>
  `, 'van-so-lenh', 'van-so-lenh-chuong-1-100');
  assert.equal(chap.next.chapterSlug, 'van-so-lenh-chuong-2-101');
  assert.deepEqual(chap.paragraphs, ['Đầu đau như búa bổ.']);
});
