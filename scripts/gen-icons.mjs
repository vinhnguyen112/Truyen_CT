import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');
fs.mkdirSync(PUBLIC_DIR, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const t = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.concat([t, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcBuf), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodePng(size, drawPixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = drawPixel(x, y, size);
      const p = rowStart + 1 + x * 4;
      raw[p] = r;
      raw[p + 1] = g;
      raw[p + 2] = b;
      raw[p + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function drawBookIcon(x, y, size) {
  // Normalized coords in [-1, 1]
  const u = (x / (size - 1)) * 2 - 1;
  const v = (y / (size - 1)) * 2 - 1;
  const bg = [11, 11, 14, 255];      // #0b0b0e
  const amber = [245, 158, 11, 255]; // #f59e0b
  const soft = [251, 191, 36, 255];  // #fbbf24

  // Open-book silhouette with gentle curved top/bottom edges
  const ax = Math.abs(u);
  if (ax > 0.035 && ax < 0.56) {
    const curve = -0.09 * Math.sin(((ax - 0.035) / 0.525) * Math.PI);
    const top = -0.34 + curve;
    const bot = 0.34 + curve * 0.7;
    if (v >= top && v <= bot) {
      // Hollow inner page lines feel via subtle border
      const inLeftOrRightBorder = ax < 0.1 || ax > 0.5 || v < top + 0.065 || v > bot - 0.065;
      if (inLeftOrRightBorder) return amber;
      // Three page lines inside each page
      const lv = (v - top) / (bot - top);
      if (ax > 0.15 && ax < 0.44 && (Math.abs(lv - 0.32) < 0.025 || Math.abs(lv - 0.52) < 0.025 || Math.abs(lv - 0.72) < 0.025)) {
        return soft;
      }
      return bg;
    }
  }
  // Center spine bar
  if (ax <= 0.03 && v >= -0.32 && v <= 0.36) return amber;
  return bg;
}

for (const size of [180, 512]) {
  const out = path.join(PUBLIC_DIR, `icon-${size}.png`);
  fs.writeFileSync(out, encodePng(size, drawBookIcon));
  console.log(`Generated ${out}`);
}
