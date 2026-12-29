// Dual TTS controller: iOS Safari SpeechSynthesis + Gemini AI Voice (WAV via <audio>).
const PREFS_KEY = 'tcv_tts_prefs';
export const AI_VOICES = ['Kore', 'Zephyr', 'Orus', 'Puck'];

function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ mode, voiceName, rate }));
  } catch {
    // ignore storage errors
  }
}

const initPrefs = loadPrefs();
let mode = initPrefs.mode === 'ai' ? 'ai' : 'ios';
let voiceName = AI_VOICES.includes(initPrefs.voiceName) ? initPrefs.voiceName : 'Kore';
let rate = Number.isFinite(initPrefs.rate) ? Math.max(0.8, Math.min(2.0, initPrefs.rate)) : 1.1;

let active = false;
let paused = false;
let loading = false;
let index = 0;
let paragraphs = [];
let callbacks = {};
let timerMode = 'off'; // 'off' | '15' | '30' | '60' | 'chapter'
let timerEndAt = 0;
let timerInterval = null;
let wakeLock = null;
let runId = 0;

// AI audio playback state
let aiAudio = null;
let aiChunks = [];
let aiChunkIdx = 0;
let aiBlobCache = new Map(); // chunkIdx -> Promise<{ blobUrl }>
let currentBlobUrl = '';

function pickVietnameseVoice() {
  if (!('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  return voices.find((v) => /^vi[-_]VN/i.test(v.lang))
    || voices.find((v) => /^vi/i.test(v.lang))
    || null;
}

export async function acquireWakeLock() {
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
    }
  } catch {
    wakeLock = null;
  }
}

export function releaseWakeLock() {
  if (wakeLock) {
    wakeLock.release().catch(() => {});
    wakeLock = null;
  }
}

function emitState() {
  const remainingSec = timerEndAt ? Math.max(0, Math.round((timerEndAt - Date.now()) / 1000)) : 0;
  callbacks.onStateChange?.({
    active,
    paused,
    loading,
    mode,
    voiceName,
    rate,
    index,
    total: paragraphs.length,
    timerMode,
    remainingSec,
  });
}

function clearSleepTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
  timerEndAt = 0;
}

function revokeAllAiAudio() {
  if (aiAudio) {
    aiAudio.pause();
    aiAudio.onended = null;
    aiAudio.onerror = null;
    aiAudio.src = '';
    aiAudio = null;
  }
  if (currentBlobUrl) {
    URL.revokeObjectURL(currentBlobUrl);
    currentBlobUrl = '';
  }
  for (const prom of aiBlobCache.values()) {
    prom.then((res) => {
      if (res?.blobUrl) URL.revokeObjectURL(res.blobUrl);
    }).catch(() => {});
  }
  aiBlobCache.clear();
  aiChunks = [];
  aiChunkIdx = 0;
  loading = false;
}

function buildChunks(list, fromIdx) {
  const chunks = [];
  let i = Math.max(0, fromIdx);
  while (i < list.length) {
    const startIdx = i;
    let text = String(list[i] || '').trim();
    i += 1;
    while (i < list.length && text.length < 480) {
      const next = String(list[i] || '').trim();
      if (!next) {
        i += 1;
        continue;
      }
      if (text.length + next.length + 1 > 700) break;
      text += `\n${next}`;
      i += 1;
    }
    if (text) chunks.push({ startIdx, endIdx: i - 1, text });
  }
  return chunks;
}

function prefetchAiChunk(idx, currentRun) {
  if (idx < 0 || idx >= aiChunks.length || aiBlobCache.has(idx)) return null;
  if (typeof callbacks.fetchAiAudio !== 'function') return null;
  const prom = callbacks.fetchAiAudio({ text: aiChunks[idx].text, voiceName }).then((res) => {
    if (currentRun !== runId) {
      if (res?.blobUrl) URL.revokeObjectURL(res.blobUrl);
      return null;
    }
    return res;
  });
  aiBlobCache.set(idx, prom);
  return prom;
}

async function speakAiChunk(currentRun) {
  if (!active || paused || currentRun !== runId) return;
  if (aiChunkIdx >= aiChunks.length) {
    if (timerMode === 'chapter') {
      stop();
      return;
    }
    callbacks.onEndChapter?.();
    return;
  }

  const chunk = aiChunks[aiChunkIdx];
  index = chunk.startIdx;
  callbacks.onIndexChange?.(index);
  loading = true;
  emitState();

  try {
    const prom = aiBlobCache.get(aiChunkIdx) || prefetchAiChunk(aiChunkIdx, currentRun);
    if (!prom) throw new Error('Chưa kết nối dịch vụ giọng đọc AI.');
    const res = await prom;
    aiBlobCache.delete(aiChunkIdx);
    if (!active || paused || currentRun !== runId) {
      if (res?.blobUrl) URL.revokeObjectURL(res.blobUrl);
      return;
    }
    if (!res?.blobUrl) throw new Error('Không tạo được âm thanh AI.');

    if (currentBlobUrl) URL.revokeObjectURL(currentBlobUrl);
    currentBlobUrl = res.blobUrl;

    const audio = new Audio(res.blobUrl);
    audio.playbackRate = rate;
    aiAudio = audio;
    loading = false;
    emitState();

    // Prefetch next chunk in parallel while current plays.
    prefetchAiChunk(aiChunkIdx + 1, currentRun);

    audio.onended = () => {
      if (!active || paused || currentRun !== runId) return;
      aiChunkIdx += 1;
      speakAiChunk(currentRun);
    };
    audio.onerror = () => {
      if (!active || paused || currentRun !== runId) return;
      loading = false;
      const errCb = callbacks.onError;
      stop();
      errCb?.('Trình duyệt không phát được âm thanh AI.');
    };
    await audio.play();
  } catch (err) {
    if (!active || currentRun !== runId) return;
    loading = false;
    const errCb = callbacks.onError;
    stop();
    errCb?.(err?.message || 'Lỗi giọng đọc AI');
  }
}

function speakIosCurrent(currentRun) {
  if (!active || paused || currentRun !== runId) return;
  if (index >= paragraphs.length) {
    if (timerMode === 'chapter') {
      stop();
      return;
    }
    callbacks.onEndChapter?.();
    return;
  }

  const text = paragraphs[index];
  callbacks.onIndexChange?.(index);
  emitState();

  const utter = new SpeechSynthesisUtterance(text);
  const voice = pickVietnameseVoice();
  if (voice) utter.voice = voice;
  utter.lang = voice?.lang || 'vi-VN';
  utter.rate = rate;

  utter.onend = () => {
    if (!active || paused || currentRun !== runId) return;
    index += 1;
    speakIosCurrent(currentRun);
  };
  utter.onerror = () => {
    if (!active || paused || currentRun !== runId) return;
    index += 1;
    speakIosCurrent(currentRun);
  };

  window.speechSynthesis.speak(utter);
}

function speakCurrent(currentRun) {
  if (mode === 'ai') {
    aiChunks = buildChunks(paragraphs, index);
    aiChunkIdx = 0;
    speakAiChunk(currentRun);
  } else {
    speakIosCurrent(currentRun);
  }
}

export function isSupported() {
  return 'speechSynthesis' in window || typeof Audio !== 'undefined';
}

export function start({
  paragraphs: list,
  startIndex = 0,
  onIndexChange,
  onEndChapter,
  onStateChange,
  onError,
  fetchAiAudio,
  preserveTimer = false,
}) {
  if (!isSupported() || !list?.length) return false;
  if (mode === 'ios' && !('speechSynthesis' in window)) mode = 'ai';
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  revokeAllAiAudio();

  runId += 1;
  active = true;
  paused = false;
  paragraphs = list;
  index = Math.max(0, Math.min(startIndex, list.length - 1));
  callbacks = { onIndexChange, onEndChapter, onStateChange, onError, fetchAiAudio };
  if (!preserveTimer) {
    clearSleepTimer();
    timerMode = 'off';
  }
  acquireWakeLock();
  speakCurrent(runId);
  return true;
}

export function togglePause() {
  if (!active) return;
  if (paused) {
    paused = false;
    runId += 1;
    acquireWakeLock();
    if (mode === 'ai' && aiAudio && aiAudio.src) {
      aiAudio.play().catch(() => speakCurrent(runId));
      emitState();
    } else {
      speakCurrent(runId);
    }
  } else {
    paused = true;
    runId += 1;
    if (mode === 'ai' && aiAudio) {
      aiAudio.pause();
    } else if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    releaseWakeLock();
    emitState();
  }
}

export function step(delta) {
  if (!active) return;
  if (mode === 'ai') {
    if (!aiChunks.length) return;
    aiChunkIdx = Math.max(0, Math.min(aiChunkIdx + delta, aiChunks.length - 1));
    index = aiChunks[aiChunkIdx].startIdx;
    runId += 1;
    if (aiAudio) {
      aiAudio.pause();
      aiAudio.onended = null;
      aiAudio.onerror = null;
    }
    if (!paused) speakAiChunk(runId);
    else {
      callbacks.onIndexChange?.(index);
      emitState();
    }
    return;
  }

  index = Math.max(0, Math.min(index + delta, paragraphs.length - 1));
  runId += 1;
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  if (!paused) speakIosCurrent(runId);
  else {
    callbacks.onIndexChange?.(index);
    emitState();
  }
}

export function setRate(nextRate) {
  rate = Math.max(0.8, Math.min(2.0, Number(nextRate.toFixed(1))));
  savePrefs();
  if (mode === 'ai' && aiAudio) {
    aiAudio.playbackRate = rate;
    emitState();
    return;
  }
  if (active && !paused) {
    runId += 1;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    speakIosCurrent(runId);
  } else {
    emitState();
  }
}

export function setMode(nextMode) {
  const m = nextMode === 'ai' ? 'ai' : 'ios';
  if (m === mode) return;
  mode = m;
  savePrefs();
  if (!active) {
    emitState();
    return;
  }
  runId += 1;
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  revokeAllAiAudio();
  if (!paused) speakCurrent(runId);
  else emitState();
}

export function setVoice(nextVoice) {
  if (!AI_VOICES.includes(nextVoice)) return;
  voiceName = nextVoice;
  savePrefs();
  if (active && mode === 'ai') {
    runId += 1;
    revokeAllAiAudio();
    if (!paused) speakCurrent(runId);
    else emitState();
  } else {
    emitState();
  }
}

export function setTimer(nextMode) {
  timerMode = nextMode;
  clearSleepTimer();
  if (nextMode === '15' || nextMode === '30' || nextMode === '60') {
    timerEndAt = Date.now() + Number(nextMode) * 60 * 1000;
    timerInterval = setInterval(() => {
      if (Date.now() >= timerEndAt) {
        stop();
      } else {
        emitState();
      }
    }, 1000);
  }
  emitState();
}

export function stop() {
  active = false;
  paused = false;
  runId += 1;
  clearSleepTimer();
  timerMode = 'off';
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  revokeAllAiAudio();
  releaseWakeLock();
  callbacks.onIndexChange?.(-1);
  emitState();
}

export function getState() {
  return { active, paused, loading, mode, voiceName, rate, index, total: paragraphs.length, timerMode };
}
