const CHAP_CACHE = 'mr-chapters-v1';

export async function downloadChaptersOffline({
  source,
  bookSlug,
  startChapterSlug,
  count = 10,
  onProgress,
  signal,
}) {
  const cache = await caches.open(CHAP_CACHE);
  let curBook = bookSlug;
  let curChap = startChapterSlug;
  let done = 0;

  while (done < count && curChap) {
    if (signal?.aborted) break;
    const qs = new URLSearchParams({ source, book: curBook, chapter: curChap });
    const url = `/api/chapter?${qs.toString()}`;

    let data = null;
    const cached = await cache.match(url);
    if (cached) {
      data = await cached.json().catch(() => null);
    } else {
      const res = await fetch(url, { signal });
      if (!res.ok) throw new Error(`Lỗi tải chương (${res.status})`);
      const clone = res.clone();
      data = await res.json();
      await cache.put(url, clone);
    }

    done += 1;
    onProgress?.({ done, total: count, currentTitle: data?.chapterTitle || curChap });

    if (!data?.next?.chapterSlug) break;
    curBook = data.next.bookSlug || curBook;
    curChap = data.next.chapterSlug;
  }

  return { done, total: count };
}

export async function countOfflineChapters(source, bookSlug) {
  if (!('caches' in window)) return 0;
  try {
    const cache = await caches.open(CHAP_CACHE);
    const keys = await cache.keys();
    if (!source || !bookSlug) return keys.length;
    return keys.filter((req) => {
      const u = new URL(req.url);
      return u.pathname === '/api/chapter'
        && u.searchParams.get('source') === source
        && u.searchParams.get('book') === bookSlug;
    }).length;
  } catch {
    return 0;
  }
}

export async function clearOfflineChapters() {
  if (!('caches' in window)) return;
  await caches.delete(CHAP_CACHE);
}
