import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const iconsDir = path.resolve(__dirname, '../public/icons');
fs.mkdirSync(iconsDir, { recursive: true });

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, combined, crcBuf]);
}

function renderIconPng(size, maskablePaddingRatio) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const bg = [9, 13, 22, 255]; // #090d16
  const card = [15, 23, 42, 255]; // #0f172a
  const amber = [245, 158, 11, 255]; // #f59e0b
  const red = [220, 38, 38, 255]; // #dc2626

  const pad = Math.round(size * maskablePaddingRatio);
  const innerMin = pad;
  const innerMax = size - pad;
  const innerSize = innerMax - innerMin;

  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < size; x += 1) {
      const px = rowStart + 1 + x * 4;
      let color = bg;

      const inInner = x >= innerMin && x < innerMax && y >= innerMin && y < innerMax;
      if (inInner) {
        const nx = (x - innerMin) / innerSize;
        const ny = (y - innerMin) / innerSize;

        // Rounded inner badge
        color = card;

        // Top warning dot
        const dx = nx - 0.5;
        const dy = ny - 0.23;
        if (dx * dx + dy * dy <= 0.008) {
          color = red;
        }

        // Three fog bars
        const inBar1 = ny >= 0.37 && ny <= 0.46 && nx >= 0.2 && nx <= 0.8;
        const inBar2 = ny >= 0.53 && ny <= 0.62 && nx >= 0.14 && nx <= 0.86;
        const inBar3 = ny >= 0.69 && ny <= 0.78 && nx >= 0.24 && nx <= 0.76;
        if (inBar1 || inBar2 || inBar3) {
          color = amber;
        }
      }

      raw[px] = color[0];
      raw[px + 1] = color[1];
      raw[px + 2] = color[2];
      raw[px + 3] = color[3];
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

fs.writeFileSync(path.join(iconsDir, 'pwa-192x192.png'), renderIconPng(192, 0.08));
fs.writeFileSync(path.join(iconsDir, 'pwa-512x512.png'), renderIconPng(512, 0.08));
fs.writeFileSync(path.join(iconsDir, 'pwa-maskable-512x512.png'), renderIconPng(512, 0.22));
console.log('Generated PWA icons in', iconsDir);
