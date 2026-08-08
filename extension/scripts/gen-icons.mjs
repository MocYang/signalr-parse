// 程序化生成扩展图标，免去往仓库里塞二进制素材。
// 图形：深色圆角底 + 三道自左下发散的信号弧（呼应「监听 socket 消息」）。
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const outDir = resolve(dirname(fileURLToPath(import.meta.url)), '../public/icons');

// —— 最小 PNG 编码器（真彩+Alpha，无滤波） ——

const CRC_TABLE = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c;
}

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** rgba: Uint8Array，长度 = size * size * 4 */
function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // 位深
  ihdr[9] = 6; // 颜色类型 RGBA
  // 10~12 保持 0：deflate 压缩 / 自适应滤波 / 非隔行

  // 每行前加一个滤波类型字节 0（None）
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    const src = y * size * 4;
    const dst = y * (size * 4 + 1);
    raw[dst] = 0;
    Buffer.from(rgba.buffer, src, size * 4).copy(raw, dst + 1);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// —— 图形绘制 ——

const BG = [24, 30, 43]; // 深靛
const FG = [96, 214, 178]; // 青绿

/** 4 倍超采样，边缘不锯齿 */
function drawIcon(size) {
  const ss = 4;
  const rgba = new Uint8Array(size * size * 4);
  const r = size * 0.22; // 圆角半径
  // 弧心放在左下角内侧，三道弧向右上发散
  const cx = size * 0.26;
  const cy = size * 0.74;
  const arcs = [0.26, 0.44, 0.62].map((f) => size * f);
  const arcW = Math.max(size * 0.075, 1);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let inBg = 0;
      let inFg = 0;

      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const px = x + (sx + 0.5) / ss;
          const py = y + (sy + 0.5) / ss;

          if (!insideRoundRect(px, py, size, r)) continue;
          inBg++;

          const d = Math.hypot(px - cx, py - cy);
          // 只画右上方那一象限的弧，形成「发射」感
          const inQuadrant = px >= cx - arcW && py <= cy + arcW;
          const onArc = arcs.some((rad) => Math.abs(d - rad) <= arcW / 2);
          // 圆心处的实心点
          const isDot = d <= size * 0.09;
          if ((inQuadrant && onArc) || isDot) inFg++;
        }
      }

      const total = ss * ss;
      const i = (y * size + x) * 4;
      if (inBg === 0) continue; // 圆角外，保持全透明

      // 前景按覆盖率与背景混合
      const fgRatio = inFg / total;
      const bgRatio = inBg / total;
      rgba[i] = Math.round(BG[0] * (1 - fgRatio) + FG[0] * fgRatio);
      rgba[i + 1] = Math.round(BG[1] * (1 - fgRatio) + FG[1] * fgRatio);
      rgba[i + 2] = Math.round(BG[2] * (1 - fgRatio) + FG[2] * fgRatio);
      rgba[i + 3] = Math.round(255 * bgRatio);
    }
  }
  return rgba;
}

function insideRoundRect(px, py, size, r) {
  if (px < 0 || py < 0 || px > size || py > size) return false;
  // 把点折叠到左上角象限，只需判一次圆角
  const dx = Math.min(px, size - px);
  const dy = Math.min(py, size - py);
  if (dx >= r || dy >= r) return true;
  return Math.hypot(r - dx, r - dy) <= r;
}

mkdirSync(outDir, { recursive: true });
[16, 48, 128].forEach((size) => {
  writeFileSync(resolve(outDir, `icon${size}.png`), encodePng(size, drawIcon(size)));
});

console.log('✓ 图标生成完成：icon16 / icon48 / icon128');
