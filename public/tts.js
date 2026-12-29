// iOS Safari native SpeechSynthesis controller with Wake Lock & Sleep Timer.
let active = false;
let paused = false;
let rate = 1.1;
let index = 0;
let paragraphs = [];
let callbacks = {};
let timerMode = 'off'; // 'off' | '15' | '30' | '60' | 'chapter'
let timerEndAt = 0;
let timerInterval = null;
let wakeLock = null;
let runId = 0;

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

function speakCurrent(currentRun) {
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
    speakCurrent(currentRun);
  };
  utter.onerror = () => {
    if (!active || paused || currentRun !== runId) return;
    // Advance gently past utterances Safari refuses to speak.
    index += 1;
    speakCurrent(currentRun);
  };

  window.speechSynthesis.speak(utter);
}

export function isSupported() {
  return 'speechSynthesis' in window;
}

export function start({ paragraphs: list, startIndex = 0, onIndexChange, onEndChapter, onStateChange, preserveTimer = false }) {
  if (!isSupported() || !list?.length) return false;
  window.speechSynthesis.cancel();
  runId += 1;
  active = true;
  paused = false;
  paragraphs = list;
  index = Math.max(0, Math.min(startIndex, list.length - 1));
  callbacks = { onIndexChange, onEndChapter, onStateChange };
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
    speakCurrent(runId);
  } else {
    paused = true;
    runId += 1;
    window.speechSynthesis.cancel();
    releaseWakeLock();
    emitState();
  }
}

export function step(delta) {
  if (!active) return;
  index = Math.max(0, Math.min(index + delta, paragraphs.length - 1));
  runId += 1;
  window.speechSynthesis.cancel();
  if (!paused) speakCurrent(runId);
  else {
    callbacks.onIndexChange?.(index);
    emitState();
  }
}

export function setRate(nextRate) {
  rate = Math.max(0.8, Math.min(2.0, Number(nextRate.toFixed(1))));
  if (active && !paused) {
    runId += 1;
    window.speechSynthesis.cancel();
    speakCurrent(runId);
  } else {
    emitState();
  }
}

export function setTimer(mode) {
  timerMode = mode;
  clearSleepTimer();
  if (mode === '15' || mode === '30' || mode === '60') {
    timerEndAt = Date.now() + Number(mode) * 60 * 1000;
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
  if (isSupported()) window.speechSynthesis.cancel();
  releaseWakeLock();
  callbacks.onIndexChange?.(-1);
  emitState();
}

export function getState() {
  return { active, paused, rate, index, total: paragraphs.length, timerMode };
}
