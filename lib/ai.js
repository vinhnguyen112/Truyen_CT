import { ValidationError } from './http.js';

const GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.1-flash-lite',
  'gemini-flash-latest',
];

const GEMINI_TTS_MODELS = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
  'gemini-3.1-flash-tts-preview',
  'gemini-2.5-flash-preview-tts',
];

const VALID_VOICES = new Set(['Kore', 'Zephyr', 'Aoede', 'Puck', 'Charon', 'Fenrir', 'Orus']);

export function pcmToWavBuffer(pcmBuf, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
  const pcm = Buffer.isBuffer(pcmBuf) ? pcmBuf : Buffer.from(pcmBuf);
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export function resolveGeminiKey(headerKey) {
  const raw = String(process.env.GEMINI_API_KEY || headerKey || '');
  const stripped = raw
    .replace(/[\s\u200B-\u200D\uFEFF]+/g, '')
    .replace(/^["'`]+|["'`]+$/g, '');
  if (!stripped) {
    throw new ValidationError('Chưa có Gemini API Key. Vào Aa → Cài đặt AI để dán key miễn phí.');
  }
  const embedded = raw.match(/(?:AIza[A-Za-z0-9_-]{25,120}|AQ\.[A-Za-z0-9_-]{20,260})/);
  const candidate = (embedded && !embedded[0].includes('..') && !stripped.includes('..'))
    ? embedded[0]
    : stripped;
  if (candidate.includes('..')) {
    throw new ValidationError('Bạn đang dán nhầm mã bị che ("..."). Hãy bấm biểu tượng Copy cạnh Key trong Google AI Studio.');
  }
  if (!/^[A-Za-z0-9._-]{16,300}$/.test(candidate)) {
    throw new ValidationError('Gemini API Key không hợp lệ (hỗ trợ cả key dạng mới AQ.... và dạng cũ AIza...).');
  }
  return candidate;
}

export function extractJson(rawText) {
  const s = String(rawText || '').trim();
  if (!s) throw new Error('Empty AI response');
  try {
    return JSON.parse(s);
  } catch {
    const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) return JSON.parse(fenced[1].trim());
    const start = s.indexOf('{');
    const end = s.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(s.slice(start, end + 1));
    }
    throw new Error('Invalid AI JSON');
  }
}

async function callGemini(apiKey, prompt, { json = true, maxOutputTokens = 4096, temperature } = {}) {
  let lastErr;
  for (const model of GEMINI_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: temperature ?? (json ? 0.3 : 0.4),
            maxOutputTokens,
            ...(json ? { responseMimeType: 'application/json' } : {}),
          },
        }),
        signal: AbortSignal.timeout(16000),
      });
    } catch (err) {
      if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
        lastErr = new Error('Timeout');
        continue;
      }
      throw err;
    }

    if (res.status === 404 || res.status === 503 || res.status === 500) {
      lastErr = new Error(`Upstream HTTP ${res.status}`);
      continue;
    }
    if (res.status === 400 || res.status === 401) {
      throw new ValidationError('Gemini từ chối Key này (key sai hoặc đã bị xóa). Hãy tạo key mới trên Google AI Studio.');
    }
    if (res.status === 403) {
      throw new ValidationError('Gemini API Key không có quyền truy cập (HTTP 403).');
    }
    if (res.status === 429) {
      throw new ValidationError('Gemini miễn phí đang chạm giới hạn tạm thời (HTTP 429). Chờ 1 phút rồi thử lại.');
    }
    if (!res.ok) {
      throw new Error(`Upstream HTTP ${res.status}`);
    }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p?.text || '').join('') || '';
    if (!text) throw new Error('Empty AI response');
    return { text, model };
  }
  throw lastErr || new Error('Gemini unavailable');
}

export async function testGeminiKey(apiKey) {
  const { model } = await callGemini(apiKey, 'Reply with OK', { json: false, maxOutputTokens: 64, temperature: 0 });
  return { ok: true, model };
}

export async function polishParagraphs({ apiKey, bookTitle = '', chapterTitle = '', paragraphs, mode = 'polish' }) {
  if (mode !== 'polish' && mode !== 'fix_font') {
    throw new ValidationError('Chế độ AI không hợp lệ');
  }
  if (!Array.isArray(paragraphs) || paragraphs.length === 0) {
    throw new ValidationError('Thiếu nội dung chương cần xử lý');
  }
  if (paragraphs.length > 50) {
    throw new ValidationError('Tối đa 50 đoạn mỗi lượt');
  }
  const clean = paragraphs.map((p) => String(p ?? '').trim()).filter(Boolean);
  const totalChars = clean.reduce((sum, p) => sum + p.length, 0);
  if (totalChars === 0 || totalChars > 18000) {
    throw new ValidationError('Độ dài nội dung không hợp lệ');
  }

  const instructions = mode === 'fix_font'
    ? [
      'Bạn là chuyên gia sửa lỗi font tiếng Việt và dịch lại truyện chữ chuyên nghiệp.',
      'Hãy sửa triệt để mọi lỗi mã hóa/font (mojibake như Ã¡, má»™t, lỗi VNI/TCVN3/Unicode), chữ mất dấu hoặc sai dấu, lỗi OCR/crawl chính tả, lỗi khoảng trắng/dấu câu, ký tự tiếng Trung sót lại (汉字) và các câu convert lủng củng; dịch lại các đoạn lỗi thành tiếng Việt chuẩn, rõ nghĩa, dễ đọc.',
      'Quy tắc bắt buộc:',
      '- Giữ nguyên 100% cốt truyện, tên nhân vật, địa danh, cảnh giới, chiêu thức và hội thoại.',
      '- Không thêm bớt tình tiết, không thêm lời giải thích.',
      `- Trả về ĐÚNG ${clean.length} đoạn theo đúng thứ tự ban đầu trong JSON dạng {"paragraphs":["..."]}.`,
    ]
    : [
      'Bạn là biên tập viên truyện tiên hiệp / huyền huyễn tiếng Việt chuyên nghiệp.',
      'Hãy biên tập lại các đoạn truyện convert dưới đây thành văn phong tiếng Việt mượt mà, tự nhiên như dịch tay.',
      'Quy tắc bắt buộc:',
      '- Giữ nguyên 100% tên nhân vật, địa danh, cảnh giới, chiêu thức, cốt truyện và hội thoại.',
      '- Không thêm bớt tình tiết, không thêm lời giải thích.',
      `- Trả về ĐÚNG ${clean.length} đoạn theo đúng thứ tự ban đầu trong JSON dạng {"paragraphs":["..."]}.`,
    ];

  const prompt = [
    ...instructions,
    bookTitle ? `Truyện: ${String(bookTitle).slice(0, 120)}` : '',
    chapterTitle ? `Chương: ${String(chapterTitle).slice(0, 160)}` : '',
    `Dữ liệu đầu vào JSON: ${JSON.stringify(clean)}`,
  ].filter(Boolean).join('\n');

  const { text: raw } = await callGemini(apiKey, prompt, {
    json: true,
    maxOutputTokens: 8192,
    temperature: mode === 'fix_font' ? 0.2 : 0.3,
  });
  const parsed = extractJson(raw);
  const out = Array.isArray(parsed?.paragraphs)
    ? parsed.paragraphs.map((p) => String(p ?? '').trim()).filter(Boolean)
    : [];
  if (!out.length) throw new Error('Invalid AI JSON');
  return { paragraphs: out };
}

export async function recapStory({ apiKey, bookTitle = '', chapterTitle = '', text = '' }) {
  const cleanText = String(text || '').trim().slice(0, 14000);
  if (!cleanText) {
    throw new ValidationError('Thiếu nội dung để tóm tắt');
  }

  const prompt = [
    'Bạn là trợ lý ghi chú cho người đọc truyện tiên hiệp / huyền huyễn.',
    'Dựa vào đoạn nội dung các chương vừa đọc dưới đây, hãy tạo bản tóm tắt ngắn gọn giúp người đọc nhớ lại cốt truyện.',
    'Trả về JSON đúng cấu trúc sau (tiếng Việt):',
    '{"summary":["ý chính 1","ý chính 2","ý chính 3"],"realm":"cảnh giới hiện tại của nhân vật chính (hoặc Chưa rõ)","characters":[{"name":"Tên","role":"vai trò/quan hệ ngắn gọn"}],"items":["bảo vật/công pháp nổi bật nếu có"]}',
    bookTitle ? `Truyện: ${String(bookTitle).slice(0, 120)}` : '',
    chapterTitle ? `Chương gần nhất: ${String(chapterTitle).slice(0, 160)}` : '',
    `Nội dung:\n${cleanText}`,
  ].filter(Boolean).join('\n');

  const { text: raw } = await callGemini(apiKey, prompt, { json: true, maxOutputTokens: 2048 });
  const parsed = extractJson(raw);
  return {
    summary: Array.isArray(parsed?.summary) ? parsed.summary.map(String).slice(0, 6) : [],
    realm: String(parsed?.realm || 'Chưa rõ').slice(0, 120),
    characters: Array.isArray(parsed?.characters)
      ? parsed.characters
        .filter((c) => c && c.name)
        .map((c) => ({ name: String(c.name).slice(0, 80), role: String(c.role || '').slice(0, 120) }))
        .slice(0, 8)
      : [],
    items: Array.isArray(parsed?.items) ? parsed.items.map(String).slice(0, 8) : [],
  };
}

export async function askStoryQuestion({ apiKey, bookTitle = '', chapterTitle = '', contextText = '', question = '' }) {
  const cleanQ = String(question || '').trim().slice(0, 300);
  if (!cleanQ) {
    throw new ValidationError('Hãy nhập câu hỏi về nhân vật hoặc cốt truyện');
  }
  const cleanCtx = String(contextText || '').trim().slice(0, 14000);
  if (!cleanCtx) {
    throw new ValidationError('Thiếu nội dung các chương đã đọc để trả lời chống spoil');
  }

  const prompt = [
    'Bạn là trợ lý hỏi đáp truyện tiên hiệp / huyền huyễn với quy tắc CHỐNG SPOIL tuyệt đối.',
    'CHỈ được trả lời dựa trên ngữ cảnh các chương đã đọc và ghi chú được cung cấp bên dưới.',
    'TUYỆT ĐỐI không tiết lộ diễn biến tương lai ngoài ngữ cảnh. Nếu ngữ cảnh không nhắc đến, hãy nói rõ: "Trong phần bạn vừa đọc chưa thấy nhắc đến chi tiết này."',
    'Trả lời ngắn gọn, rõ ràng bằng tiếng Việt (tối đa 5-6 câu).',
    bookTitle ? `Truyện: ${String(bookTitle).slice(0, 120)}` : '',
    chapterTitle ? `Đang đọc đến: ${String(chapterTitle).slice(0, 160)}` : '',
    `Ngữ cảnh đã đọc:\n${cleanCtx}`,
    `Câu hỏi: ${cleanQ}`,
  ].filter(Boolean).join('\n');

  const { text, model } = await callGemini(apiKey, prompt, { json: false, maxOutputTokens: 1024, temperature: 0.3 });
  return { answer: text.trim(), model };
}

export async function synthesizeSpeech({ apiKey, text = '', voiceName = 'Kore' }) {
  const cleanText = String(text || '').trim();
  if (!cleanText) {
    throw new ValidationError('Thiếu văn bản cần đọc');
  }
  if (cleanText.length > 1200) {
    throw new ValidationError('Đoạn văn quá dài để đọc AI (tối đa 1200 ký tự)');
  }
  const chosenVoice = VALID_VOICES.has(voiceName) ? voiceName : 'Kore';

  let lastErr;
  for (const model of GEMINI_TTS_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: cleanText }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: chosenVoice },
              },
            },
          },
        }),
        signal: AbortSignal.timeout(20000),
      });
    } catch (err) {
      if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
        lastErr = new Error('Timeout');
        continue;
      }
      throw err;
    }

    if (res.status === 404 || res.status === 503 || res.status === 500) {
      lastErr = new Error(`Upstream HTTP ${res.status}`);
      continue;
    }
    if (res.status === 400 || res.status === 401) {
      throw new ValidationError('Gemini từ chối yêu cầu TTS (kiểm tra lại Key hoặc model giọng đọc).');
    }
    if (res.status === 403) {
      throw new ValidationError('Gemini API Key không có quyền dùng TTS (HTTP 403).');
    }
    if (res.status === 429) {
      throw new ValidationError('Gemini miễn phí đang chạm giới hạn tạm thời (HTTP 429). Chờ 1 phút hoặc chuyển sang iOS TTS.');
    }
    if (!res.ok) {
      throw new Error(`Upstream HTTP ${res.status}`);
    }

    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const audioPart = parts.find((p) => p?.inlineData?.data);
    if (!audioPart) {
      lastErr = new Error('Empty AI audio');
      continue;
    }
    const rawMime = String(audioPart.inlineData.mimeType || 'audio/pcm');
    const rawBuf = Buffer.from(audioPart.inlineData.data, 'base64');
    if (/audio\/(?:l16|pcm)/i.test(rawMime)) {
      const rateM = rawMime.match(/rate=(\d+)/i);
      const sampleRate = rateM ? Number.parseInt(rateM[1], 10) : 24000;
      return {
        audioBuffer: pcmToWavBuffer(rawBuf, sampleRate || 24000, 1, 16),
        mimeType: 'audio/wav',
        model,
      };
    }
    return { audioBuffer: rawBuf, mimeType: rawMime, model };
  }
  throw lastErr || new Error('Gemini TTS unavailable');
}
