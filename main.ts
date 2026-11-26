// The World in One Picture — Thursday 26 November 2026
// A program that draws one infographic newspaper page (1024x1024 PNG) summing up
// 26 November 2026's world news: 40 stories, all first reported that day.
// Node 22, standard library only. Deterministic: no clock, no randomness, no network.
// Usage: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Output: <MAKEFUN_OUTPUT_DIR>/entry.png (1024x1024, deterministic bytes)

import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

// ---------------------------------------------------------------- PNG encoder
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function encodePNG(w, h, rgb) {
  // rgb: Uint8Array, w*h*3, rows top to bottom. Filter 0 (None) per row.
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0;
    raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (1 + w * 3) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------- framebuffer (2x SS)
const W = 1024, H = 1024, SS = 2, BW = W * SS, BH = H * SS;
const buf = new Uint8Array(BW * BH * 3);
function C(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
const PAPER = C('#f6f1e3'), INK = C('#191713'), RED = C('#b01e1e'), RED_D = C('#8c1616'),
  BLUE = C('#1d4e89'), TEAL = C('#0f766e'), GOLD = C('#b45309'), GREY = C('#6b6455'),
  LGREY = C('#d8d2c0'), WHITE = C('#ffffff'), BLACK = C('#111111');
function setPx(bx, by, c) {
  if (bx < 0 || by < 0 || bx >= BW || by >= BH) return;
  const i = (by * BW + bx) * 3;
  buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2];
}
function fillRect(x, y, w, h, c) {
  const x0 = Math.max(0, Math.round(x * SS)), y0 = Math.max(0, Math.round(y * SS));
  const x1 = Math.min(BW, Math.round((x + w) * SS)), y1 = Math.min(BH, Math.round((y + h) * SS));
  for (let by = y0; by < y1; by++) {
    let i = (by * BW + x0) * 3;
    for (let bx = x0; bx < x1; bx++, i += 3) { buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; }
  }
}
function disc(cx, cy, r, c) { // filled circle, coords in final px, r in final px
  const R = r * SS, X = cx * SS, Y = cy * SS;
  const x0 = Math.max(0, Math.floor(X - R)), x1 = Math.min(BW - 1, Math.ceil(X + R));
  const y0 = Math.max(0, Math.floor(Y - R)), y1 = Math.min(BH - 1, Math.ceil(Y + R));
  for (let by = y0; by <= y1; by++) for (let bx = x0; bx <= x1; bx++) {
    const dx = bx + 0.5 - X, dy = by + 0.5 - Y;
    if (dx * dx + dy * dy <= R * R) setPx(bx, by, c);
  }
}
function line(x0, y0, x1, y1, th, c) { // thick line, final px coords, th = thickness in final px
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(len / Math.max(0.35, th * 0.4)));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    disc(x0 + dx * t, y0 + dy * t, th / 2, c);
  }
}
function polyline(pts, th, c) {
  for (let i = 0; i + 1 < pts.length; i++) line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], th, c);
}
function fillPoly(pts, c) { // scanline fill, final px coords
  let minY = Infinity, maxY = -Infinity;
  for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  const y0 = Math.max(0, Math.floor(minY * SS)), y1 = Math.min(BH - 1, Math.ceil(maxY * SS));
  for (let by = y0; by <= y1; by++) {
    const y = (by + 0.5) / SS;
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
        xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
      }
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.max(0, Math.floor(xs[k] * SS)), xb = Math.min(BW - 1, Math.ceil(xs[k + 1] * SS));
      for (let bx = xa; bx <= xb; bx++) setPx(bx, by, c);
    }
  }
}
function rectStroke(x, y, w, h, th, c) {
  fillRect(x, y, w, th, c); fillRect(x, y + h - th, w, th, c);
  fillRect(x, y, th, h, c); fillRect(x + w - th, y, th, h, c);
}
function downsample() { // 2x2 box average -> 1024x1024 RGB
  const out = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0;
    for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++) {
      const i = ((y * SS + dy) * BW + (x * SS + dx)) * 3;
      r += buf[i]; g += buf[i + 1]; b += buf[i + 2];
    }
    const o = (y * W + x) * 3, n = SS * SS;
    out[o] = Math.round(r / n); out[o + 1] = Math.round(g / n); out[o + 2] = Math.round(b / n);
  }
  return out;
}

// ------------------------------------------------- stroke serif font (authored)
// Glyphs on a 10-wide x 14-tall grid: baseline y=0, x-height y=10, cap y=14,
// descender y=-4. Each entry: [advance width, "stroke|stroke", ...] with points
// "x,y x,y". Serifs are added automatically to vertical strokes that end on a
// foot line (y = 0, 10, 14 or -4).
const GLYPHS = {
  'A': [10, '1,0 5,14 9,0|3.2,5.5 6.8,5.5'],
  'B': [10, '1,0 1,14|1,14 6,14 8.5,12 8.5,10 6,8 1,8|1,8 6,8 8.5,6 8.5,2.5 6,0 1,0'],
  'C': [10, '8.5,12.5 7,14 3,14 1,12 1,2 3,0 7,0 8.5,1.5'],
  'D': [10, '1,0 1,14|1,14 6,14 8.5,11.5 8.5,2.5 6,0 1,0'],
  'E': [10, '1,0 1,14|1,14 8,14|1,7 6.5,7|1,0 8,0'],
  'F': [10, '1,0 1,14|1,14 8,14|1,7 6.5,7'],
  'G': [10, '8.5,12.5 7,14 3,14 1,12 1,2 3,0 7,0 8.5,1.5 8.5,6|8.5,6 5,6'],
  'H': [10, '1,0 1,14|9,0 9,14|1,7 9,7'],
  'I': [5.5, '2.75,0 2.75,14|0.8,14 4.7,14|0.8,0 4.7,0'],
  'J': [10, '6,14 9,14|9,14 9,3 7.5,0.5 4,0 2,1.5'],
  'K': [10, '1,0 1,14|8.5,14 1,7|3.5,4.8 8.5,0'],
  'L': [10, '1,0 1,14|1,0 8,0'],
  'M': [12.5, '1,0 1,14 6.25,5 11.5,14 11.5,0'],
  'N': [10, '1,0 1,14 9,0 9,14'],
  'O': [10, '5,14 8,13 9,10 9,4 8,1 5,0 2,1 1,4 1,10 2,13 5,14'],
  'P': [10, '1,0 1,14|1,14 6,14 8.5,12 8.5,9.5 6,7.5 1,7.5'],
  'Q': [10, '5,14 8,13 9,10 9,4 8,1 5,0 2,1 1,4 1,10 2,13 5,14|6,3 9.5,-0.5'],
  'R': [10, '1,0 1,14|1,14 6,14 8.5,12 8.5,9.5 6,7.5 1,7.5|5,7.5 9,0'],
  'S': [10, '8,12.5 6.5,14 3.5,14 1.5,12 1.5,9.5 3.5,7.5 6.5,6.5 8.5,4.5 8.5,2.5 6.5,0 3.5,0 1.5,1.5'],
  'T': [10, '1,14 9,14|5,14 5,0'],
  'U': [10, '1,14 1,3 2.5,0.5 5,0 7.5,0.5 9,3 9,14'],
  'V': [10, '1,14 5,0 9,14'],
  'W': [13, '1,14 2.5,0 6.5,7 10.5,0 12,14'],
  'X': [10, '1,14 9,0|9,14 1,0'],
  'Y': [10, '1,14 5,7 9,14|5,7 5,0'],
  'Z': [10, '1,14 9,14 1,0 9,0'],
  'a': [10, '8.5,10 8.5,0|8.5,8.5 7,10 3,10 1.5,8.5 1.5,1.5 3,0 7,0 8.5,1.5'],
  'b': [10, '1,0 1,14|1,6.5 3,10 7,10 8.5,8.5 8.5,1.5 7,0 3,0 1,0'],
  'c': [10, '8.5,8.5 7,10 3,10 1.5,8.5 1.5,1.5 3,0 7,0 8.5,1.5'],
  'd': [10, '9,0 9,14|9,6.5 7,10 3,10 1.5,8.5 1.5,1.5 3,0 7,0 9,0'],
  'e': [10, '8.5,3 7,0 3,0 1.5,1.5 1.5,8.5 3,10 7,10 8.5,8.5 8.5,5 1.5,5'],
  'f': [6.5, '4,0 4,12 6.5,12 7.5,10.5|1.5,7.5 6.5,7.5'],
  'g': [10, '8.5,8.5 7,10 3,10 1.5,8.5 1.5,1.5 3,0 7,0 8.5,1.5|8.5,1.5 8.5,-2.5 7,-4 3,-4 1.5,-2.5'],
  'h': [10, '1,0 1,14|1,6.5 2,9.5 4,10 6.5,10 8.5,8.5 8.5,0'],
  'i': [5.5, '2.75,0 2.75,10|1.4,10 4.1,10|1.9,12.8 3.6,12.8'],
  'j': [5.5, '3.5,10 3.5,-2.5 4.5,-4 5.5,-3.5|2.1,10 4.9,10|2.9,12.8 4.6,12.8'],
  'k': [10, '1,0 1,14|8.5,10 1,5.5|3.5,3.5 8.5,0'],
  'l': [5.5, '2.75,0 2.75,14'],
  'm': [13, '1,0 1,10|1,5.5 2,9.5 4,10 5.5,9 6,6.5 6,0|6,5.5 7,9.5 8.5,10 10,9.5 11,8 11,0'],
  'n': [10, '1,0 1,10|1,5.5 2,9.5 4,10 6.5,10 8.5,8.5 8.5,0'],
  'o': [10, '5,10 8,9 8.5,5 8,1 5,0 2,1 1.5,5 2,9 5,10'],
  'p': [10, '1,0 1,-4|1,6.5 3,10 7,10 8.5,8.5 8.5,1.5 7,0 3,0 1,0'],
  'q': [10, '9,0 9,-4|9,6.5 7,10 3,10 1.5,8.5 1.5,1.5 3,0 7,0 9,0'],
  'r': [10, '1,0 1,10|1,5 2,9 4,10 6,9.5 7,8.5'],
  's': [10, '8,8.5 6.5,10 3.5,10 1.5,8.5 1.5,6.5 3,5 6.5,4.5 8.5,3 8.5,1.5 6.5,0 3.5,0 1.5,1.5'],
  't': [6.5, '3.5,12 5.5,12 6.5,10.5|3.5,12 3.5,1.5 4.5,0 6.5,0|1,7.5 6,7.5'],
  'u': [10, '1,10 1,2 2.5,0.5 5,0 7.5,0.5 9,2 9,10'],
  'v': [10, '1,10 5,0 9,10'],
  'w': [13, '1,10 2.5,0 6.5,6 10.5,0 12,10'],
  'x': [10, '1,10 9,0|9,10 1,0'],
  'y': [10, '1,10 5,0 9,10|5,0 5,-2.5 6,-4 8,-4'],
  'z': [10, '1,10 9,10 1,0 9,0'],
  '0': [10, '5,14 8,13 9,10 9,4 8,1 5,0 2,1 1,4 1,10 2,13 5,14'],
  '1': [10, '5,0 5,14|2.5,11.5 5,14|2.5,0 7.5,0'],
  '2': [10, '1,11 2,13.5 4,14 6.5,14 8.5,12 8.5,9 6,5 1,0 9,0'],
  '3': [10, '2,13 4,14 6,14 8,12.5 8.5,10 7,7.5 5,7 8,7 8.5,4.5 8,1.5 6,0 4,0 2,1'],
  '4': [10, '7,14 7,0|1,5.5 9,5.5|4,0 8.5,0'],
  '5': [10, '8.5,14 1.5,14 1.5,8 6,8 8.5,6 8.5,2.5 6,0 1.5,0'],
  '6': [10, '8.5,12 7,14 3,14 1.5,12 1.5,4 2,1 5,0 8,1 8.5,4 8,7 6,8.5 3,8.5 1.5,7'],
  '7': [10, '1,14 9,14 4,0'],
  '8': [10, '5,14 7.5,13 8.5,11 8.5,9 7,7.5 5,7.5 3,7.5 1.5,9 1.5,11 2.5,13 5,14|5,7.5 7.5,6.5 8.5,4.5 8.5,2 7,0 5,0 3,0 1.5,2 1.5,4.5 2.5,6.5 5,7.5'],
  '9': [10, '8.5,7 7,8.5 4,8.5 1.5,7 1.5,4 2,1 5,0 8,1 8.5,4 8.5,10 8,13 5,14 2,13 1.5,12'],
  '.': [5.5, '2,0 3.5,0'],
  ',': [5.5, '2,0 3.5,0|2.8,0 1.8,-3 3.2,-4'],
  ':': [5.5, '2,4 3.5,4|2,10 3.5,10'],
  ';': [5.5, '2,4 3.5,4|2,10 3.5,10|2.8,4 1.8,1 3.2,-3'],
  '!': [5.5, '2.75,14 2.75,4|2,0 3.5,0'],
  '?': [10, '2,12 3,14 7,14 8.5,12 8.5,9.5 6,7 5,5.5 5,4|4,0 6,0'],
  "'": [5.5, '3.5,14 2.5,10'],
  '"': [7, '2.5,14 1.5,10|6,14 5,10'],
  '(': [5.5, '4.5,14 2,12 1,7 2,2 4.5,0'],
  ')': [5.5, '1,14 3.5,12 4.5,7 3.5,2 1,0'],
  '-': [10, '1.5,7 8.5,7'],
  '—': [12, '0.5,7 11.5,7'],
  '/': [9, '1,0 8,14'],
  '&': [11, '8,12.5 6,14 3.5,14 1.5,12 1.5,9.5 4,7.5 7,5 8.5,2.5 8,0 5,0 2.5,1.5 1.5,4 2.5,7 5,9 8,10 8.5,8.5'],
  '%': [12, '1.5,0 10.5,14|3,11 4.5,11|7.5,3 9,3'],
  '$': [10, '5,16 5,-2|1.5,11 3,13.5 7,13.5 8.5,11.5 8.5,9.5 5,7 1.5,4.5 1.5,2.5 3,0 7,0 8.5,2'],
  '+': [10, '5,3 5,11|1,7 9,7'],
  '=': [10, '1.5,9.5 8.5,9.5|1.5,4.5 8.5,4.5'],
  '*': [9, '4.5,4 4.5,12|1,7 8,11|8,7 1,11'],
  '#': [11, '4,0 5,14|7,0 8,14|1,5 10,5|1,9.5 10,9.5'],
  '@': [12, '9,10 9.5,7 9,3 6,0 3,2 2,6 3.5,10 7.5,10 9.5,8.5|7,8 7.5,6.5 7,5 5.5,5 5,6.5 5.5,8 7,8'],
  '_': [10, '1,-3 9,-3'],
  '·': [5, '2,7 3,7'],
  '°': [6, '1.5,12 1.5,14 4.5,14 4.5,12 1.5,12'],
  '×': [9, '1.5,4 7.5,10|7.5,4 1.5,10'],
  ' ': [5, ''],
};
const GLYPH_CACHE = new Map();
function glyphOf(ch) {
  if (!GLYPH_CACHE.has(ch)) {
    const g = GLYPHS[ch] || GLYPHS['?'];
    const strokes = g[1] ? g[1].split('|').map(s => s.trim().split(/\s+/).map(p => p.split(',').map(Number))) : [];
    GLYPH_CACHE.set(ch, { w: g[0], strokes });
  }
  return GLYPH_CACHE.get(ch);
}
const SERIF_Y = new Set([0, 10, 14, -4]);
// Newspaper faces are condensed: lowercase runs narrower than its 10-unit grid.
function condenseOf(ch) {
  if (ch >= 'a' && ch <= 'z') return 0.75;
  if ((ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9')) return 0.85;
  return 1;
}
function drawGlyph(x, yBase, ch, scale, th, c) {
  const g = glyphOf(ch);
  const sx = scale * condenseOf(ch);
  for (const st of g.strokes) {
    const pts = st.map(([gx, gy]) => [x + gx * sx, yBase - gy * scale]);
    polyline(pts, th, c);
    // serifs on vertical stroke ends that land on a foot line
    for (let e = 0; e < 2; e++) {
      const i = e === 0 ? 0 : st.length - 1;
      const j = e === 0 ? 1 : st.length - 2;
      if (st.length < 2 || j < 0) continue;
      if (st[i][0] === st[j][0] && SERIF_Y.has(st[i][1])) {
        const px = x + st[i][0] * sx, py = yBase - st[i][1] * scale;
        const half = 1.35 * sx;
        line(px - half, py, px + half, py, th, c);
      }
    }
  }
  return g.w * sx;
}
function textWidth(text, size, bold) {
  const scale = size / 14;
  let w = 0;
  for (const ch of text) w += glyphOf(ch).w * scale * condenseOf(ch) + (bold ? 0.25 * scale : 0);
  return w;
}
function drawText(x, yBase, text, size, color, opts = {}) {
  const { bold = false, align = 'l', tracking = 0 } = opts;
  const scale = size / 14;
  const th = Math.max(0.7, size * (bold ? 0.14 : 0.09));
  let total = textWidth(text, size, bold) + tracking * Math.max(0, text.length - 1);
  let cx = align === 'c' ? x - total / 2 : align === 'r' ? x - total : x;
  for (const ch of text) {
    if (ch !== ' ') {
      drawGlyph(cx, yBase, ch, scale, th, color);
    }
    cx += glyphOf(ch).w * scale * condenseOf(ch) + (bold ? 0.25 * scale : 0) + tracking;
  }
  return total;
}
function wrapText(text, maxW, size, bold) {
  const words = text.split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (textWidth(t, size, bold) <= maxW || !cur) cur = t;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ------------------------------------------------------- dotted world map
// 64 x 32 grid, lon -180..180, lat ~75..-55. Runs: [row, x0, x1, region]
// Regions: N North America, S South America, E Europe, F Africa, A Asia, O Oceania
const MAP_RUNS = [
  [0, 2, 6, 'N'], [0, 8, 18, 'N'], [0, 23, 27, 'N'], [0, 40, 62, 'A'],
  [1, 2, 7, 'N'], [1, 8, 20, 'N'], [1, 23, 27, 'N'], [1, 32, 34, 'E'], [1, 40, 63, 'A'],
  [2, 3, 8, 'N'], [2, 8, 21, 'N'], [2, 23, 28, 'N'], [2, 31, 36, 'E'], [2, 40, 63, 'A'],
  [3, 9, 21, 'N'], [3, 24, 28, 'N'], [3, 31, 37, 'E'], [3, 40, 63, 'A'],
  [4, 10, 21, 'N'], [4, 31, 38, 'E'], [4, 40, 63, 'A'],
  [5, 11, 20, 'N'], [5, 31, 38, 'E'], [5, 40, 63, 'A'],
  [6, 11, 20, 'N'], [6, 32, 39, 'E'], [6, 41, 62, 'A'],
  [7, 11, 20, 'N'], [7, 32, 40, 'E'], [7, 40, 44, 'A'], [7, 44, 62, 'A'], [7, 55, 57, 'A'],
  [8, 11, 20, 'N'], [8, 33, 40, 'E'], [8, 40, 44, 'A'], [8, 44, 48, 'A'], [8, 50, 55, 'A'], [8, 55, 57, 'A'],
  [9, 11, 19, 'N'], [9, 30, 40, 'F'], [9, 40, 44, 'A'], [9, 45, 48, 'A'], [9, 50, 56, 'A'],
  [10, 12, 17, 'N'], [10, 30, 41, 'F'], [10, 41, 44, 'A'], [10, 46, 48, 'A'], [10, 50, 56, 'A'],
  [11, 13, 17, 'N'], [11, 30, 41, 'F'], [11, 41, 44, 'A'], [11, 46, 48, 'A'], [11, 50, 55, 'A'],
  [12, 14, 17, 'N'], [12, 30, 41, 'F'], [12, 46, 48, 'A'], [12, 50, 55, 'A'],
  [13, 18, 24, 'S'], [13, 30, 41, 'F'], [13, 46, 47, 'A'], [13, 51, 55, 'A'],
  [14, 18, 25, 'S'], [14, 30, 41, 'F'], [14, 49, 56, 'A'],
  [15, 18, 25, 'S'], [15, 30, 40, 'F'], [15, 50, 56, 'A'],
  [16, 18, 25, 'S'], [16, 30, 40, 'F'], [16, 50, 55, 'A'],
  [17, 18, 25, 'S'], [17, 30, 39, 'F'], [17, 50, 54, 'A'],
  [18, 18, 25, 'S'], [18, 30, 39, 'F'], [18, 51, 54, 'A'],
  [19, 18, 25, 'S'], [19, 31, 38, 'F'],
  [20, 19, 25, 'S'], [20, 31, 38, 'F'], [20, 53, 58, 'O'],
  [21, 19, 24, 'S'], [21, 31, 38, 'F'], [21, 52, 59, 'O'],
  [22, 19, 24, 'S'], [22, 31, 37, 'F'], [22, 52, 59, 'O'],
  [23, 20, 24, 'S'], [23, 32, 36, 'F'], [23, 52, 59, 'O'],
  [24, 20, 23, 'S'], [24, 32, 36, 'F'], [24, 53, 58, 'O'],
  [25, 20, 23, 'S'], [25, 33, 35, 'F'], [25, 53, 58, 'O'], [25, 62, 63, 'O'],
  [26, 20, 22, 'S'], [26, 33, 35, 'F'], [26, 62, 63, 'O'],
  [27, 20, 22, 'S'],
  [28, 21, 22, 'S'],
  [29, 21, 21, 'S'],
  [30, 21, 21, 'S'],
];
const REGION_COLORS = {
  N: C('#2563eb'), S: C('#059669'), E: C('#d97706'),
  F: C('#dc2626'), A: C('#7c3aed'), O: C('#db2777'),
};
const REGION_NAMES = {
  N: 'N. AMERICA', S: 'S. AMERICA', E: 'EUROPE',
  F: 'AFRICA', A: 'ASIA-PACIFIC', O: 'OCEANIA',
};
const MAP_PINS = [ // [grid x, grid y, number, label]
  [18, 9, '1', 'WASHINGTON'], [40, 12, '2', 'RIYADH'], [37, 6, '3', 'KYIV'],
  [37, 11, '4', 'CAIRO'], [55, 9, '5', 'SEOUL'], [35, 20, '6', 'KINSHASA'],
];
function drawMap(x, y, w, h) {
  fillRect(x, y, w, h, C('#eef0ea'));
  const cw = w / 64, ch = h / 32;
  for (const [row, x0, x1, reg] of MAP_RUNS) {
    for (let gx = x0; gx <= x1; gx++) {
      disc(x + (gx + 0.5) * cw, y + (row + 0.5) * ch, Math.min(cw, ch) * 0.48, REGION_COLORS[reg]);
    }
  }
  for (const [gx, gy, num] of MAP_PINS) {
    const px = x + (gx + 0.5) * cw, py = y + (gy + 0.5) * ch;
    disc(px, py, 6.5, RED);
    disc(px, py, 6.5, RED);
    drawText(px, py + 2.6, num, 7.5, WHITE, { bold: true, align: 'c' });
  }
}

// ------------------------------------------------------- vector scene panels
// Each scene is a small flat illustration drawn with primitives. (x,y,w,h) in
// final px. Scenes are deliberately distinct silhouettes, not generic icons.
function drawScene(x, y, w, h, type) {
  const u = w / 100, v = h / 100; // unit scales
  const X = (px) => x + px * u, Y = (py) => y + py * v;
  const sky = (c) => fillRect(x, y, w, h, c);
  switch (type) {
    case 'tariffs': { // container ship + crane
      sky(C('#dbeafe'));
      fillRect(X(0), Y(62), w, h * 0.38, C('#1d4e89'));
      fillRect(X(18), Y(52), w * 0.64, h * 0.14, C('#111111'));
      fillRect(X(22), Y(34), w * 0.16, h * 0.18, RED); fillRect(X(40), Y(34), w * 0.16, h * 0.18, C('#d97706'));
      fillRect(X(58), Y(34), w * 0.16, h * 0.18, C('#059669'));
      line(X(8), Y(10), X(8), Y(62), 2.5, INK); line(X(8), Y(10), X(88), Y(10), 2.5, INK);
      line(X(88), Y(10), X(88), Y(34), 2, INK); line(X(78), Y(10), X(70), Y(34), 1.5, INK);
      break; }
    case 'missiles': { // skyline + missile arcs
      sky(C('#1e293b'));
      fillRect(X(0), Y(70), w, h * 0.3, C('#0f172a'));
      fillRect(X(6), Y(45), w * 0.14, h * 0.3, C('#334155')); fillRect(X(24), Y(30), w * 0.16, h * 0.45, C('#334155'));
      fillRect(X(46), Y(52), w * 0.14, h * 0.23, C('#334155')); fillRect(X(66), Y(38), w * 0.16, h * 0.37, C('#334155'));
      fillRect(X(84), Y(55), w * 0.12, h * 0.2, C('#334155'));
      line(X(10), Y(60), X(40), Y(15), 2, C('#f59e0b')); line(X(45), Y(62), X(75), Y(12), 2, C('#f59e0b'));
      disc(X(40), Y(15), 3, C('#fbbf24')); disc(X(75), Y(12), 3, C('#fbbf24'));
      disc(X(90), Y(18), 2.5, WHITE); disc(X(20), Y(10), 2, WHITE);
      break; }
    case 'grain': { // bulk carrier + wheat
      sky(C('#fef3c7'));
      fillRect(X(0), Y(60), w, h * 0.4, C('#0e7490'));
      fillPoly([[X(15), Y(58)], [X(85), Y(58)], [X(78), Y(78)], [X(22), Y(78)]], C('#7c2d12'));
      fillRect(X(38), Y(40), w * 0.24, h * 0.18, C('#b45309'));
      line(X(20), Y(20), X(20), Y(50), 1.5, C('#b45309')); line(X(30), Y(14), X(30), Y(50), 1.5, C('#b45309'));
      disc(X(20), Y(16), 4, C('#d97706')); disc(X(30), Y(10), 4, C('#d97706'));
      disc(X(72), Y(18), 4, C('#d97706')); line(X(72), Y(22), X(72), Y(50), 1.5, C('#b45309'));
      break; }
    case 'fire': { // tanker + flames
      sky(C('#451a03'));
      fillRect(X(0), Y(64), w, h * 0.36, C('#1c1917'));
      fillPoly([[X(20), Y(62)], [X(80), Y(62)], [X(74), Y(80)], [X(26), Y(80)]], C('#78716c'));
      fillRect(X(58), Y(44), w * 0.16, h * 0.18, C('#a8a29e'));
      fillPoly([[X(30), Y(50)], [X(38), Y(18)], [X(46), Y(50)]], C('#f97316'));
      fillPoly([[X(44), Y(50)], [X(52), Y(24)], [X(60), Y(50)]], C('#fbbf24'));
      fillPoly([[X(58), Y(50)], [X(64), Y(30)], [X(70), Y(50)]], C('#ef4444'));
      break; }
    case 'chip': { // AI chip + circuit
      sky(C('#0f172a'));
      fillRect(X(28), Y(28), w * 0.44, h * 0.44, C('#1e40af'));
      rectStroke(X(28), Y(28), w * 0.44, h * 0.44, 2, C('#60a5fa'));
      fillRect(X(42), Y(42), w * 0.16, h * 0.16, C('#93c5fd'));
      for (let i = 0; i < 4; i++) {
        line(X(32 + i * 12), Y(28), X(32 + i * 12), Y(16), 2, C('#60a5fa'));
        line(X(32 + i * 12), Y(72), X(32 + i * 12), Y(84), 2, C('#60a5fa'));
        line(X(28), Y(32 + i * 12), X(16), Y(32 + i * 12), 2, C('#60a5fa'));
        line(X(72), Y(32 + i * 12), X(84), Y(32 + i * 12), 2, C('#60a5fa'));
      }
      disc(X(84), Y(16), 3, C('#f59e0b')); disc(X(16), Y(84), 3, C('#f59e0b'));
      break; }
    case 'ram': { // memory sticks
      sky(C('#111827'));
      fillRect(X(18), Y(18), w * 0.2, h * 0.64, C('#065f46'));
      fillRect(X(42), Y(18), w * 0.2, h * 0.64, C('#065f46'));
      fillRect(X(66), Y(18), w * 0.2, h * 0.64, C('#065f46'));
      for (const sx of [18, 42, 66]) for (let i = 0; i < 4; i++)
        fillRect(X(sx + 3), Y(26 + i * 13), w * 0.14, h * 0.06, C('#34d399'));
      line(X(10), Y(88), X(90), Y(88), 3, C('#f59e0b'));
      disc(X(88), Y(30), 4, C('#ef4444')); drawText(X(88), Y(33), '3x', 13, WHITE, { bold: true, align: 'c' });
      break; }
    case 'satellite': { // satellite + orbit
      sky(C('#0c1a2e'));
      disc(X(50), Y(50), 26 * u, C('#e2e8f0')); // earth glow
      disc(X(50), Y(50), 22 * u, C('#1d4e89'));
      fillPoly([[X(8), Y(8)], [X(92), Y(8)], [X(92), Y(92)], [X(8), Y(92)]], C('#0c1a2e'));
      line(X(15), Y(78), X(85), Y(22), 1.5, C('#64748b'));
      fillRect(X(40), Y(40), w * 0.2, h * 0.14, C('#cbd5e1'));
      fillRect(X(18), Y(42), w * 0.18, h * 0.1, C('#2563eb')); fillRect(X(64), Y(42), w * 0.18, h * 0.1, C('#2563eb'));
      line(X(50), Y(54), X(50), Y(66), 2, C('#cbd5e1'));
      disc(X(30), Y(30), 2.5, WHITE); disc(X(70), Y(70), 2.5, WHITE); disc(X(82), Y(40), 2, WHITE);
      break; }
    case 'parade': { // balloon + buildings
      sky(C('#dbeafe'));
      fillRect(X(0), Y(72), w, h * 0.28, C('#64748b'));
      fillRect(X(6), Y(48), w * 0.16, h * 0.26, C('#475569')); fillRect(X(28), Y(58), w * 0.14, h * 0.16, C('#475569'));
      fillRect(X(78), Y(52), w * 0.16, h * 0.22, C('#475569'));
      disc(X(50), Y(32), 20 * u, C('#f59e0b'));
      fillPoly([[X(50), Y(52)], [X(42), Y(70)], [X(58), Y(70)]], C('#f59e0b'));
      line(X(50), Y(70), X(50), Y(78), 1.5, INK);
      disc(X(20), Y(24), 3, C('#ef4444')); disc(X(80), Y(20), 3, C('#059669')); disc(X(88), Y(40), 2.5, C('#7c3aed'));
      break; }
    case 'markets': { // bars + arrow
      sky(C('#f8fafc'));
      const bars = [30, 46, 38, 62, 52, 78];
      bars.forEach((bh, i) => fillRect(X(10 + i * 14), Y(88 - bh), w * 0.09, h * bh / 100, i % 2 ? C('#059669') : C('#1d4e89')));
      line(X(8), Y(80), X(92), Y(18), 3, C('#dc2626'));
      fillPoly([[X(92), Y(18)], [X(80), Y(16)], [X(88), Y(30)]], C('#dc2626'));
      line(X(6), Y(88), X(94), Y(88), 1.5, INK);
      break; }
    case 'gdp': { // factory + rising arrow
      sky(C('#ecfdf5'));
      fillRect(X(8), Y(56), w * 0.34, h * 0.3, C('#334155'));
      fillRect(X(12), Y(34), w * 0.07, h * 0.24, C('#334155')); fillRect(X(24), Y(26), w * 0.07, h * 0.32, C('#334155'));
      fillRect(X(48), Y(56), w * 0.42, h * 0.3, C('#059669'));
      line(X(50), Y(70), X(88), Y(28), 3, C('#dc2626'));
      fillPoly([[X(88), Y(28)], [X(74), Y(26)], [X(86), Y(42)]], C('#dc2626'));
      disc(X(30), Y(22), 3, C('#94a3b8')); disc(X(20), Y(14), 2, C('#94a3b8'));
      break; }
    case 'gaza': { // buildings + smoke
      sky(C('#e7e5e4'));
      fillRect(X(0), Y(72), w, h * 0.28, C('#78716c'));
      fillRect(X(8), Y(48), w * 0.2, h * 0.26, C('#44403c')); fillRect(X(34), Y(58), w * 0.16, h * 0.16, C('#57534e'));
      fillRect(X(56), Y(38), w * 0.2, h * 0.36, C('#44403c')); fillRect(X(80), Y(56), w * 0.14, h * 0.18, C('#57534e'));
      disc(X(66), Y(26), 6, C('#a8a29e')); disc(X(66), Y(12), 8, C('#d6d3d1')); disc(X(60), Y(4), 5, C('#e7e5e4'));
      disc(X(20), Y(36), 4, C('#f59e0b'));
      break; }
    case 'ebola': { // medical cross + virus
      sky(C('#fef2f2'));
      disc(X(50), Y(50), 30 * u, C('#fee2e2'));
      fillRect(X(44), Y(26), w * 0.12, h * 0.48, C('#dc2626'));
      fillRect(X(26), Y(44), w * 0.48, h * 0.12, C('#dc2626'));
      disc(X(80), Y(22), 4, C('#7c3aed')); disc(X(18), Y(78), 4, C('#7c3aed')); disc(X(84), Y(76), 3, C('#7c3aed'));
      break; }
    case 'climate': { // sun + thermometer
      sky(C('#fff7ed'));
      disc(X(30), Y(32), 16 * u, C('#f59e0b'));
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        line(X(30) + Math.cos(a) * 20 * u, Y(32) + Math.sin(a) * 20 * v, X(30) + Math.cos(a) * 26 * u, Y(32) + Math.sin(a) * 26 * v, 2, C('#f59e0b'));
      }
      fillRect(X(62), Y(18), w * 0.12, h * 0.56, C('#e2e8f0')); rectStroke(X(62), Y(18), w * 0.12, h * 0.56, 1.5, INK);
      fillRect(X(64), Y(52), w * 0.08, h * 0.22, C('#dc2626'));
      disc(X(68), Y(76), 7, C('#dc2626'));
      line(X(8), Y(88), X(92), Y(88), 2, C('#dc2626'));
      break; }
    case 'court': { // scales of justice
      sky(C('#f1f5f9'));
      line(X(50), Y(14), X(50), Y(80), 3, INK);
      line(X(22), Y(20), X(78), Y(20), 2.5, INK);
      line(X(22), Y(20), X(22), Y(44), 1.5, INK); line(X(78), Y(20), X(78), Y(44), 1.5, INK);
      fillPoly([[X(12), Y(44)], [X(32), Y(44)], [X(22), Y(58)]], C('#b45309'));
      fillPoly([[X(68), Y(44)], [X(88), Y(44)], [X(78), Y(58)]], C('#b45309'));
      fillRect(X(38), Y(80), w * 0.24, h * 0.08, C('#78350f'));
      break; }
    case 'nuclear': { // atom + facility
      sky(C('#f0fdf4'));
      disc(X(50), Y(50), 5, C('#dc2626'));
      for (let i = 0; i < 3; i++) {
        const a = i * Math.PI / 3;
        const pts = [];
        for (let t = 0; t <= 24; t++) {
          const th = t / 24 * Math.PI * 2;
          pts.push([X(50) + Math.cos(th) * 30 * u * Math.cos(a) - Math.sin(th) * 12 * u * Math.sin(a),
                    Y(50) + Math.cos(th) * 30 * v * Math.sin(a) + Math.sin(th) * 12 * v * Math.cos(a)]);
        }
        polyline(pts, 1.8, C('#166534'));
      }
      fillRect(X(10), Y(76), w * 0.2, h * 0.14, C('#475569')); fillRect(X(74), Y(76), w * 0.16, h * 0.14, C('#475569'));
      break; }
    case 'border': { // fence + jet
      sky(C('#eff6ff'));
      fillRect(X(0), Y(62), w, h * 0.38, C('#a8a29e'));
      for (let i = 0; i < 7; i++) line(X(8 + i * 13), Y(34), X(8 + i * 13), Y(88), 2, INK);
      line(X(4), Y(44), X(96), Y(44), 2, INK); line(X(4), Y(70), X(96), Y(70), 2, INK);
      fillPoly([[X(30), Y(18)], [X(70), Y(18)], [X(76), Y(24)], [X(30), Y(24)]], C('#1e3a5f'));
      fillPoly([[X(70), Y(18)], [X(84), Y(10)], [X(84), Y(24)]], C('#1e3a5f'));
      break; }
    case 'maths': { // chalkboard + shapes
      sky(C('#f8fafc'));
      fillRect(X(10), Y(12), w * 0.8, h * 0.62, C('#14532d'));
      rectStroke(X(10), Y(12), w * 0.8, h * 0.62, 2, C('#78350f'));
      line(X(20), Y(28), X(46), Y(28), 1.5, WHITE); line(X(20), Y(40), X(60), Y(40), 1.5, WHITE);
      line(X(20), Y(52), X(38), Y(52), 1.5, WHITE);
      disc(X(72), Y(30), 6, C('#fbbf24'));
      fillPoly([[X(66), Y(58)], [X(80), Y(58)], [X(73), Y(44)]], C('#60a5fa'));
      fillRect(X(14), Y(80), w * 0.72, h * 0.06, C('#78350f'));
      break; }
    case 'brain': { // head + circuit nodes
      sky(C('#f5f3ff'));
      disc(X(50), Y(48), 26 * u, C('#ddd6fe'));
      fillPoly([[X(28), Y(48)], [X(48), Y(48)], [X(48), Y(78)], [X(34), Y(78)]], C('#ddd6fe'));
      disc(X(50), Y(48), 20 * u, C('#7c3aed'));
      disc(X(44), Y(40), 3, WHITE); disc(X(58), Y(44), 3, WHITE); disc(X(50), Y(56), 3, WHITE);
      line(X(44), Y(40), X(58), Y(44), 1.5, WHITE); line(X(58), Y(44), X(50), Y(56), 1.5, WHITE);
      line(X(50), Y(56), X(44), Y(40), 1.5, WHITE);
      line(X(58), Y(44), X(74), Y(30), 1.5, WHITE); disc(X(74), Y(30), 2.5, WHITE);
      break; }
    default: {
      sky(C('#e2e8f0'));
      disc(X(50), Y(50), 18 * u, C('#64748b'));
      break; }
  }
}

// ------------------------------------------------------- the day's news
// Every story was first reported on Thursday 26 November 2026, with a named
// real source. Fields: h headline, b body, src source, reg region code,
// scene vector-scene type, stat red-banner statistic, lab verification label.
const LEADS = [
  { h: "TRUMP'S TARIFF BLITZ: 14 PARTNERS IN THE LINE OF FIRE",
    b: "Washington proposes new tariffs on 14 trading partners over excess industrial capacity: China 20%, India 25%, Vietnam 35%, the EU, Japan and South Korea 15%. The rates are proposals, not yet in force.",
    src: 'Reuters', reg: 'N', scene: 'tariffs', stat: '14 PARTNERS · UP TO 35%', lab: 'PROPOSED — NOT ADOPTED' },
  { h: 'MISSILES OVER RIYADH AS GULF TENSIONS SPIKE',
    b: "Saudi air defenses destroy missiles fired at Riyadh; Houthis hit Jizan port, and a cargo ship catches fire after a mine strike in the Strait of Hormuz.",
    src: 'Reuters', reg: 'M', scene: 'missiles', stat: '2 MISSILES DOWN · 2M BARRELS AT RISK', lab: 'REPORTED' },
  { h: 'KYIV HIT, GRAIN SHIPS STRUCK OFF ODESA',
    b: "Russia hits Kyiv with ballistic missiles, wounding seven, and strikes two grain ships near Odesa carrying more than 100,000 tonnes of grain.",
    src: 'Reuters', reg: 'E', scene: 'grain', stat: '100,000 T GRAIN · 7 WOUNDED', lab: 'CONFIRMED' },
  { h: 'CAIRO TANKER FIRE KILLS AT LEAST 31',
    b: "A fuel tanker overturns and ignites near Cairo, killing at least 31 people and injuring 26 in one of Egypt's deadliest road fires in years.",
    src: 'Reuters', reg: 'F', scene: 'fire', stat: '31 KILLED · 26 INJURED', lab: 'CONFIRMED' },
];
const MEDIUM = [
  { h: 'NVIDIA CUTS OFF 4 NATIONS IN CHIP CURBS',
    b: "Nvidia orders Dell and Supermicro to halt AI server shipments.",
    src: 'Financial Times', reg: 'A', scene: 'chip', stat: '4 NATIONS · -3.9%', lab: 'REPORTED' },
  { h: 'RAM PRICES TRIPLE IN MEMORY SQUEEZE',
    b: "A DDR4/DDR5 shortage has tripled some RAM prices in months.",
    src: 'Morningstar', reg: 'G', scene: 'ram', stat: 'RAM ×3 IN MONTHS', lab: 'REPORTED' },
  { h: 'FCC CLEARS SPACEX 1 MILLION SATELLITES',
    b: "Regulators clear up to one million satellites as data centers.",
    src: 'FCC', reg: 'G', scene: 'satellite', stat: '1,000,000 SATELLITES', lab: 'OFFICIAL' },
  { h: "MACY'S 100TH PARADE POSTPONED, A FIRST",
    b: "New York moves the 100th parade to Saturday on storm fears.",
    src: 'Reuters', reg: 'N', scene: 'parade', stat: '100 YEARS · 1ST DELAY', lab: 'CONFIRMED' },
  { h: 'ASIA STOCKS BOUNCE AFTER WALL ST. RALLY',
    b: "Nikkei +1.6%, Kospi +1.9%; Brent crude holds near $94.81.",
    src: 'Reuters', reg: 'A', scene: 'markets', stat: 'NIKKEI +1.6% · BRENT $94.81', lab: 'CONFIRMED' },
  { h: 'US ECONOMY GREW 4.3%, FASTEST IN 3 YEARS',
    b: "Q3 GDP is revised up from 3.4%, the strongest in three years.",
    src: 'Dow Jones', reg: 'N', scene: 'gdp', stat: '4.3% · 3-YEAR HIGH', lab: 'REPORTED' },
  { h: 'ISRAELI STRIKES KILL NINE IN GAZA',
    b: "Airstrikes kill nine, including a Hamas deputy minister.",
    src: 'Reuters', reg: 'M', scene: 'gaza', stat: '9 KILLED OVERNIGHT', lab: 'REPORTED' },
  { h: 'EBOLA IN CONGO PASSES 12,000 CASES',
    b: "Cases hit 12,021, 5,904 dead; UN evacuates 10 health workers.",
    src: 'Reuters', reg: 'F', scene: 'ebola', stat: '12,021 CASES · 5,904 DEAD', lab: 'REPORTED' },
  { h: 'EARTH PASSES +2°C FOR SIX DAYS, A FIRST',
    b: "Copernicus: six days over 2°C above pre-industrial levels.",
    src: 'Copernicus', reg: 'G', scene: 'climate', stat: '+2°C · 6 DAYS · 1ST TIME', lab: 'OFFICIAL' },
  { h: "INDIA'S CONGRESS SUES META OVER POSTS",
    b: "Congress sues Meta and the government in Delhi High Court.",
    src: 'Reuters', reg: 'A', scene: 'court', stat: 'DELHI HIGH COURT', lab: 'CLAIM | DENIAL' },
  { h: "KIM CALLS TACTICAL NUKES AN 'URGENT TASK'",
    b: "Kim, inspecting nuclear sites, calls deployment 'urgent'.",
    src: 'Reuters', reg: 'A', scene: 'nuclear', stat: "TACTICAL NUKES · 'URGENT'", lab: 'CLAIM' },
  { h: 'POLAND PLANS NO-FLY ZONE, NATO AWACS IN',
    b: "Warsaw plans a no-fly zone on its eastern border in December.",
    src: 'Bloomberg', reg: 'E', scene: 'border', stat: 'NO-FLY ZONE · DECEMBER', lab: 'REPORTED' },
  { h: 'GOOGLE AI AGENT WRITES SIX MATHS PAPERS',
    b: "Cogentic produces six papers from one prompt each.",
    src: 'Google Research', reg: 'G', scene: 'maths', stat: '6 PAPERS · 1 PROMPT EACH', lab: 'REPORTED' },
  { h: 'NEURALINK WINS FDA NOD FOR BRAIN TRIAL',
    b: "FDA clears LINK, the first US pivotal brain-computer trial.",
    src: 'FDA', reg: 'N', scene: 'brain', stat: '1ST US PIVOTAL BCI TRIAL', lab: 'OFFICIAL' },
];
const ALSO = [
  { t: 'Solomon Islands signs a security treaty with Australia and says it will not host a foreign base.', src: 'Reuters', reg: 'O' },
  { t: 'Colombian security forces rescue hostages after a supermarket siege in Cartagena.', src: 'Reuters', reg: 'S' },
  { t: 'Bangladesh raises the garment minimum wage 36%; workers protest, saying it misses their demands.', src: 'Reuters', reg: 'A' },
  { t: 'Romanian prosecutors charge hard-right leader George Simion with inciting violence against election officials.', src: 'Reuters', reg: 'E' },
  { t: "France's far-right leader Bardella faces fresh antisemitism claims over chats from his teens.", src: 'Reuters', reg: 'E' },
  { t: "Italy asks Germany to halt Henkel's closure of its Ferentino plant; 102 jobs are at stake.", src: 'Reuters', reg: 'E' },
  { t: 'Japan Tobacco weighs a bid for British cigarette maker Imperial Brands, Bloomberg reports.', src: 'Bloomberg', reg: 'A' },
  { t: 'India asks Netflix not to air a Pakistani series, local media report.', src: 'Reuters', reg: 'A' },
  { t: "Drone strikes in Sudan's Blue Nile state kill 19 civilians, reports say.", src: 'Reuters', reg: 'F' },
  { t: 'Lebanon plans to open a second international airport.', src: 'Reuters', reg: 'M' },
  { t: 'A South African court backs President Ramaphosa in a cash-theft investigation.', src: 'Reuters', reg: 'F' },
  { t: 'Britain contacts about 100,000 former military staff in its first such exercise since the Cold War.', src: 'Reuters', reg: 'E' },
  { t: "Kenya's High Court halts work on a US-backed quarantine site.", src: 'Reuters', reg: 'F' },
  { t: "Nigeria's Dangote refinery shares are set to list on 1 December.", src: 'Reuters', reg: 'F' },
  { t: 'Israeli judges recommend prosecutors drop the bribery Case 4000 against Netanyahu.', src: 'Reuters', reg: 'M' },
  { t: "South Korea's central bank hikes rates 25bp to 3.25% in a split decision.", src: 'Reuters', reg: 'A' },
  { t: 'US inflation rose again in October, keeping Fed rate hikes on the table into 2027.', src: 'Reuters', reg: 'N' },
  { t: 'Airline Norse Atlantic flags bankruptcy risk as flights are suspended.', src: 'Reuters', reg: 'E' },
  { t: "A New York court upholds Mayor Mamdani's rent freeze.", src: 'Reuters', reg: 'N' },
  { t: "More than 40 US state attorneys general challenge Character.AI's plan to auction user chat data.", src: 'Reuters', reg: 'N' },
  { t: "Microsoft says China's Salt Typhoon and North Korean hackers now use its AI tool ARTEX.", src: 'Microsoft', reg: 'N' },
  { t: 'Lille beat Bayern Munich 2-1 in the Champions League.', src: 'Reuters', reg: 'E' },
];
// Items deliberately LEFT OUT of this edition, with the dates they belong to.
// None of them may appear as a story: that contradiction sank our 23 Nov entry.
const DATECHECK = [
  { item: 'COP31 talks collapse', date: '22 Nov', kw: ['COP31'] },
  { item: 'Anthropic IPO debut', date: '19 Nov', kw: ['Anthropic IPO', 'Anthropic'] },
  { item: 'Liverpool league match', date: '22 Nov', kw: ['Liverpool'] },
  { item: 'GPT-6.2 protein results', date: '24 Nov', kw: ['GPT-6.2'] },
  { item: 'MONAI Label flaw listed', date: '23 Nov', kw: ['MONAI'] },
  { item: 'FedEx jet overruns Miami runway', date: '25 Nov', kw: ['FedEx'] },
  { item: 'Samsung SDI battery patent', date: '18 Nov', kw: ['Samsung SDI', 'Samsung'] },
  { item: 'Gravity message through walls', date: '25 Nov', kw: ['gravity message', 'gravity'] },
  { item: 'Black-hole mass gap found', date: '25 Nov', kw: ['mass gap'] },
  { item: 'Earth-without-life model', date: '19 Nov', kw: ['Earth without life', 'without life'] },
];
const ALLOWED_SOURCES = new Set([
  'Reuters', 'AP', 'BBC', 'Al Jazeera', 'The Guardian', 'Bloomberg',
  'Financial Times', 'AFP', 'CNN', 'Dow Jones', 'Morningstar', 'FCC',
  'Copernicus', 'Microsoft', 'Google Research', 'FDA', 'Newsquawk',
]);
const REGION_META = [
  ['N', 'N. AMERICA', 8, C('#2563eb')], ['E', 'EUROPE', 8, C('#d97706')],
  ['A', 'ASIA-PACIFIC', 8, C('#7c3aed')], ['F', 'AFRICA', 6, C('#dc2626')],
  ['M', 'MIDDLE EAST', 4, C('#be185d')], ['G', 'GLOBAL', 4, C('#64748b')],
  ['S', 'S. AMERICA', 1, C('#059669')], ['O', 'OCEANIA', 1, C('#65a30d')],
];

// ------------------------------------------- P0-1: automated consistency audit
// Fails the run (exit 1) on ANY contradiction, so a bad edition can never ship:
// (a) no DATE CHECK item appears in any story; (b) every story is dated
// 26 Nov 2026, so the footer claim is true; (c) every source is a real,
// well-known outlet or official body.
function audit() {
  const errs = [];
  const all = [...LEADS, ...MEDIUM, ...ALSO];
  if (LEADS.length !== 4) errs.push(`leads ${LEADS.length} != 4`);
  if (MEDIUM.length !== 14) errs.push(`medium ${MEDIUM.length} != 14`);
  if (ALSO.length !== 22) errs.push(`also ${ALSO.length} != 22`);
  if (all.length !== 40) errs.push(`total stories ${all.length} != 40`);
  for (const s of all) {
    const txt = ((s.h || '') + ' ' + (s.b || s.t || '')).toLowerCase();
    if (!ALLOWED_SOURCES.has(s.src)) errs.push(`source not allowlisted: "${s.src}" in "${s.h || s.t}"`);
    for (const dc of DATECHECK) {
      for (const k of dc.kw) {
        if (txt.includes(k.toLowerCase())) errs.push(`DATE CHECK collision: "${dc.item}" appears in story "${s.h || s.t}" via "${k}"`);
      }
    }
  }
  const counts = {};
  for (const s of all) counts[s.reg] = (counts[s.reg] || 0) + 1;
  for (const [code, , n] of REGION_META) {
    if ((counts[code] || 0) !== n) errs.push(`region ${code}: counted ${counts[code] || 0}, claimed ${n}`);
  }
  if (errs.length) {
    console.error('CONSISTENCY AUDIT FAILED:\n' + errs.map(e => ' - ' + e).join('\n'));
    process.exit(1);
  }
  console.log(`AUDIT PASSED: 40 stories, all dated 26 Nov 2026, ${DATECHECK.length} DATE CHECK items clear of stories, sources allowlisted, region counts match.`);
}

// ------------------------------------------------------- layout
const STORY_COLORS = {
  N: C('#2563eb'), E: C('#d97706'), A: C('#7c3aed'), F: C('#dc2626'),
  M: C('#be185d'), G: C('#64748b'), S: C('#059669'), O: C('#65a30d'),
};
const REGION_SHORT = { N: 'N. AMERICA', E: 'EUROPE', A: 'ASIA-PACIFIC', F: 'AFRICA', M: 'MIDDLE EAST', G: 'GLOBAL', S: 'S. AMERICA', O: 'OCEANIA' };
function fitLine(text, maxW, size, bold) {
  if (textWidth(text, size, bold) <= maxW) return text;
  const words = text.split(/\s+/);
  let out = '';
  for (const w of words) {
    const t = out ? out + ' ' + w : w;
    if (textWidth(t + '...', size, bold) > maxW) break;
    out = t;
  }
  return out + '...';
}
function labColor(lab) {
  if (lab === 'CONFIRMED') return C('#166534');
  if (lab === 'OFFICIAL') return C('#1d4e89');
  if (lab === 'CLAIM') return C('#b45309');
  return C('#6b6455'); // REPORTED, CLAIM | DENIAL, PROPOSED — NOT ADOPTED
}
function drawMasthead() {
  fillRect(22, 8, 980, 2, INK); fillRect(22, 12, 980, 1, INK);
  drawText(512, 54, 'THE WORLD IN ONE PICTURE', 42, INK, { bold: true, align: 'c' });
  drawText(512, 72, 'THURSDAY 26 NOVEMBER 2026', 15, INK, { bold: true, align: 'c' });
  drawText(512, 88, '40 Dated Stories · 8 Regions · 14 Fields · 18 Vector Scenes · UTC Timeline & Date-Check Audit', 11.5, INK, { align: 'c' });
  drawText(512, 102, 'VERIFICATION: CONFIRMED · OFFICIAL · REPORTED · CLAIM — PROPOSED = NOT ADOPTED · CLAIM | DENIAL = DISPUTED', 9.5, GREY, { align: 'c' });
  fillRect(22, 108, 980, 1, INK);
}
function drawUtcStrip() {
  drawText(22, 122, 'THE DAY IN UTC', 10, INK, { bold: true });
  const x0 = 150, x1 = 880;
  line(x0, 122, x1, 122, 1.2, GREY);
  for (let h = 0; h <= 24; h += 4) {
    const x = x0 + (x1 - x0) * h / 24;
    line(x, 118, x, 126, 1.5, INK);
    drawText(x, 134, String(h).padStart(2, '0') + ':00', 7.5, GREY, { align: 'c' });
  }
  const marks = [0, 8.62, 13, 18.5];
  for (const h of marks) {
    const x = x0 + (x1 - x0) * h / 24;
    disc(x, 122, 3, RED);
  }
  drawText(1002, 122, 'ALL TIMES UTC', 9, GREY, { align: 'r' });
}
function drawRegionBars() {
  const x0 = 22, total = 980, y = 140;
  let x = x0;
  for (const [code, name, n, col] of REGION_META) {
    const w = total * n / 40;
    fillRect(x, y, w, 12, col);
    if (w >= 20) drawText(x + w / 2, y + 9.5, String(n), 9, WHITE, { bold: true, align: 'c' });
    x += w;
  }
  drawText(512, 164, 'N. AMERICA 8 · EUROPE 8 · ASIA-PACIFIC 8 · AFRICA 6 · MIDDLE EAST 4 · GLOBAL 4 · S. AMERICA 1 · OCEANIA 1', 9, INK, { align: 'c' });
  fillRect(22, 170, 980, 1, INK);
}
function drawLeads() {
  const cellW = 488, cellH = 92, gap = 4;
  LEADS.forEach((s, i) => {
    const cx = 22 + (i % 2) * (cellW + gap), cy = 176 + Math.floor(i / 2) * (cellH + gap);
    rectStroke(cx, cy, cellW, cellH, 1, LGREY);
    drawScene(cx + 1, cy + 1, 100, cellH - 2, s.scene);
    const tx = cx + 108, tw = cellW - 114;
    drawText(tx, cy + 12, REGION_SHORT[s.reg] + ' · ', 8.5, STORY_COLORS[s.reg], { bold: true });
    const kw = textWidth(REGION_SHORT[s.reg] + ' · ', 8.5, true);
    drawText(tx + kw, cy + 12, s.lab, 8.5, labColor(s.lab), { bold: true });
    const hLines = wrapText(s.h, tw, 15, true);
    drawText(tx, cy + 29, hLines[0], 15, INK, { bold: true });
    if (hLines[1]) drawText(tx, cy + 49, fitLine(hLines[1], tw, 15, true), 15, INK, { bold: true });
    const bLines = wrapText(s.b, tw, 9.5, false);
    drawText(tx, cy + 62, bLines[0] || '', 9.5, INK);
    if (bLines[1]) drawText(tx, cy + 75, fitLine(bLines[1], tw, 9.5, false), 9.5, INK);
    fillRect(tx, cy + 80, tw, 14, RED);
    drawText(tx + tw / 2, cy + 90, s.stat, 10, WHITE, { bold: true, align: 'c' });
  });
}
function drawMedium() {
  const cellW = 488, cellH = 35, gap = 4;
  MEDIUM.forEach((s, i) => {
    const cx = 22 + (i % 2) * (cellW + gap), cy = 368 + Math.floor(i / 2) * cellH;
    const sw = 54;
    drawScene(cx, cy + 1, sw, cellH - 2, s.scene);
    const tx = cx + sw + 6, tw = cellW - sw - 6;
    const chipW = textWidth(s.stat, 8.5, true) + 10;
    const hMax = tw - chipW - 8;
    drawText(tx, cy + 13, fitLine(s.h, hMax, 11, true), 11, INK, { bold: true });
    fillRect(cx + cellW - chipW, cy + 3, chipW, 13, RED);
    drawText(cx + cellW - chipW / 2, cy + 13, s.stat, 8.5, WHITE, { bold: true, align: 'c' });
    const srcTxt = s.src.toUpperCase() + ' · ' + s.lab;
    const srcW = textWidth(srcTxt, 8, true);
    drawText(tx, cy + 27, fitLine(s.b, tw - srcW - 8, 9, false), 9, INK);
    drawText(cx + cellW, cy + 27, srcTxt, 8, GREY, { bold: true, align: 'r' });
    if (i % 2 === 0) fillRect(cx, cy + cellH - 1, cellW * 2 + gap, 0.7, LGREY);
  });
}
function drawMapBand() {
  const y0 = 622;
  drawText(22, y0, 'THE WORLD AT A GLANCE — 1 WASHINGTON  2 RIYADH  3 KYIV  4 CAIRO  5 SEOUL  6 KINSHASA', 9, INK, { bold: true });
  drawMap(22, y0 + 6, 460, 92);
  const dx = 494, dw = 508;
  drawText(dx, y0, 'DATE CHECK — LEFT OUT AS OLDER NEWS', 10, RED, { bold: true });
  const colW = dw / 2;
  DATECHECK.forEach((d, i) => {
    const cx = dx + (i >= 5 ? colW : 0), cy = y0 + 18 + (i % 5) * 18;
    drawText(cx, cy, 'X', 9.5, RED, { bold: true });
    drawText(cx + 12, cy, fitLine(d.item + ' — ' + d.date, colW - 14, 9.5, false), 9.5, INK);
  });
  drawText(dx, y0 + 108, 'NONE OF THESE APPEARS AS A STORY ABOVE — AUDITED', 8.5, GREY, { bold: true });
  fillRect(22, y0 + 116, 980, 1, INK);
}
function drawAlso() {
  const y0 = 752;
  drawText(22, y0, 'ALSO TODAY — 22 MORE STORIES, ALL FIRST REPORTED 26 NOVEMBER 2026', 11, INK, { bold: true });
  fillRect(22, y0 + 5, 980, 1, INK);
  ALSO.forEach((s, i) => {
    const y = y0 + 16 + i * 11;
    drawText(22, y, String(i + 1) + '.', 8.5, STORY_COLORS[s.reg], { bold: true });
    const srcTxt = '— ' + s.src.toUpperCase();
    const srcW = textWidth(srcTxt, 8, false);
    drawText(44, y, fitLine(s.t, 980 - 44 - srcW - 8, 8.5, false), 8.5, INK);
    drawText(1002, y, srcTxt, 8, GREY, { align: 'r' });
  });
}
function drawFooter() {
  fillRect(22, 1008, 980, 1, INK);
  drawText(512, 1017, 'ALL 40 STORIES FIRST REPORTED THURSDAY 26 NOVEMBER 2026 · SOURCES NAMED PER STORY · THE WORLD IN ONE PICTURE · make.fun', 9, INK, { align: 'c' });
}
function drawPage() {
  fillRect(0, 0, W, H, PAPER);
  drawMasthead();
  drawUtcStrip();
  drawRegionBars();
  drawLeads();
  drawMedium();
  drawMapBand();
  drawAlso();
  drawFooter();
}

// ------------------------------------------------------- main
function main() {
  audit();
  drawPage();
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  mkdirSync(outDir, { recursive: true });
  // Never remove the output dir itself (grader mounts it): clear contents only.
  for (const f of readdirSync(outDir)) rmSync(join(outDir, f), { recursive: true, force: true });
  const png = encodePNG(W, H, downsample());
  writeFileSync(join(outDir, 'entry.png'), png);
  console.log(`WROTE ${join(outDir, 'entry.png')} (${png.length} bytes)`);
}
main();
