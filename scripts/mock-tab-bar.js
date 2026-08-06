/**
 * mock-tab-bar.js · 生成新版底栏效果预览图（scripts/preview-tab-bar.png）
 * 几何参数与 custom-tab-bar/index.wxss 保持一致（1rpx = 1px，画布宽 750）。
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ICON_DIR = path.join(__dirname, '..', 'frontend', 'assets', 'icons');

/* ---- 复用最小 PNG 编解码 ---- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const pngChunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
function encodePNG(img) {
  const stride = img.width * 4;
  const raw = Buffer.alloc((stride + 1) * img.height);
  for (let y = 0; y < img.height; y++) {
    raw[y * (stride + 1)] = 0;
    img.data.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.width, 0);
  ihdr.writeUInt32BE(img.height, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
function decodePNG(buf) {
  let pos = 8;
  let ihdr; const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.slice(pos + 8, pos + 8 + len);
    if (type === 'IHDR') ihdr = { w: data.readUInt32BE(0), h: data.readUInt32BE(4) };
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = ihdr.w * 4;
  const out = Buffer.alloc(ihdr.w * ihdr.h * 4);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < ihdr.h; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.slice(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = Buffer.alloc(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? cur[x - 4] : 0;
      const b = prev[x];
      const c = x >= 4 ? prev[x - 4] : 0;
      let v = line[x];
      if (f === 1) v = (v + a) & 0xff;
      else if (f === 2) v = (v + b) & 0xff;
      else if (f === 3) v = (v + ((a + b) >> 1)) & 0xff;
      else if (f === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
      }
      cur[x] = v;
    }
    line.copy(out, y * stride);
    prev = cur;
  }
  return { width: ihdr.w, height: ihdr.h, data: out };
}

/* ---- 画布与绘制 ---- */
const W = 750, H = 360;
const cv = { width: W, height: H, data: Buffer.alloc(W * H * 4) };
function fill(r, g, b) {
  for (let i = 0; i < cv.data.length; i += 4) {
    cv.data[i] = r; cv.data[i + 1] = g; cv.data[i + 2] = b; cv.data[i + 3] = 255;
  }
}
function blendPx(x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const i = (y * W + x) * 4;
  const ia = 1 - a;
  cv.data[i] = Math.round(r * a + cv.data[i] * ia);
  cv.data[i + 1] = Math.round(g * a + cv.data[i + 1] * ia);
  cv.data[i + 2] = Math.round(b * a + cv.data[i + 2] * ia);
}
/** 圆角矩形（顶部两角圆角，底部直角），radius<=0 时全圆角 */
function roundRectTop(x0, y0, w, h, rad, r, g, b) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      let inside = true;
      if (y < y0 + rad) {
        const cx = x < x0 + rad ? x0 + rad : x >= x0 + w - rad ? x0 + w - rad - 1 : x;
        if (cx !== x) {
          const dx = x - cx, dy = y - (y0 + rad);
          inside = dx * dx + dy * dy <= rad * rad;
        }
      }
      if (inside) blendPx(x, y, r, g, b, 1);
    }
  }
}
function circle(cx, cy, rad, colorFn) {
  for (let y = Math.floor(cy - rad); y <= cy + rad; y++) {
    for (let x = Math.floor(cx - rad); x <= cx + rad; x++) {
      const dx = x - cx, dy = y - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > rad + 0.5) continue;
      const edge = Math.min(1, rad + 0.5 - d); // 边缘抗锯齿
      const [r, g, b, a] = colorFn(dx, dy, d);
      blendPx(x, y, r, g, b, a * edge);
    }
  }
}
function pasteIcon(img, cx, cy, size) {
  const half = size / 2;
  const scale = img.width / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sx = Math.min(img.width - 1, Math.floor(x * scale));
      const sy = Math.min(img.height - 1, Math.floor(y * scale));
      const si = (sy * img.width + sx) * 4;
      const a = img.data[si + 3] / 255;
      if (a > 0) blendPx(Math.round(cx - half + x), Math.round(cy - half + y), img.data[si], img.data[si + 1], img.data[si + 2], a);
    }
  }
}
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const lerp = (c1, c2, t) => c1.map((v, i) => Math.round(v + (c2[i] - v) * t));

/* ---- 场景：页面背景 #F6F4FC，底栏高 120 + 安全区 34，从 y=106 开始 ---- */
fill(0xf6, 0xf4, 0xfc);
const BAR_TOP = 106;
const BAR_H = 120;
const SAFE = 34;
roundRectTop(0, BAR_TOP, W, BAR_H + SAFE, 32, 255, 255, 255);

/* Home 指示条 */
roundRectTop(375 - 67, BAR_TOP + BAR_H + SAFE - 14, 134, 5, 0, 0x1e, 0x1a, 0x2e);

/* FAB 阴影（多层圆模拟模糊） */
for (let i = 10; i >= 1; i--) {
  circle(375, BAR_TOP + 8, 48 + i * 1.6, () => [0xef, 0x44, 0x44, 0.18 / 11]);
}
/* FAB 白边 + 渐变体 */
const C1 = hex('#FF6B35'), C2 = hex('#FF4757'), C3 = hex('#EF4444');
circle(375, BAR_TOP, 48, (dx, dy) => {
  const t = Math.min(1, Math.max(0, (dx + dy) / (2 * 48 * Math.SQRT2) + 0.5));
  const c = t < 0.6 ? lerp(C1, C2, t / 0.6) : lerp(C2, C3, (t - 0.6) / 0.4);
  return [c[0], c[1], c[2], 1];
});
circle(375, BAR_TOP, 42, (dx, dy) => { // 内圈渐变（42 以外是白边）
  const t = Math.min(1, Math.max(0, (dx + dy) / (2 * 48 * Math.SQRT2) + 0.5));
  const c = t < 0.6 ? lerp(C1, C2, t / 0.6) : lerp(C2, C3, (t - 0.6) / 0.4);
  return [c[0], c[1], c[2], 1];
});
/* 白边环：r42~48 涂白 */
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const dx = x - 375, dy = y - BAR_TOP;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d > 42 && d <= 48) blendPx(x, y, 255, 255, 255, 1);
}
/* “+” 直接画（fab-plus.png 不是 RGBA，解码会花） */
function plus(cx, cy, len, thick, r, g, b) {
  const hr = thick / 2;
  for (let y = Math.round(cy - len / 2); y < Math.round(cy + len / 2); y++)
    for (let x = Math.round(cx - hr); x < Math.round(cx + hr); x++) blendPx(x, y, r, g, b, 1);
  for (let y = Math.round(cy - hr); y < Math.round(cy + hr); y++)
    for (let x = Math.round(cx - len / 2); x < Math.round(cx + len / 2); x++) blendPx(x, y, r, g, b, 1);
}
plus(375, BAR_TOP, 30, 8, 255, 255, 255);

/* 4 个 Tab：任务 / 成长(选中) / 成就 / 我的 */
const tabs = [
  { x: 75, icon: 'tab-home.png' },
  { x: 225, icon: 'tab-growth-active.png', active: true },
  { x: 525, icon: 'tab-achievement.png' },
  { x: 675, icon: 'tab-profile.png' },
];
const ICON_CY = BAR_TOP + 45; // wrap 中心：bar 顶 + (120-88)/2 + 29
for (const t of tabs) {
  if (t.active) {
    // 浅橙胶囊 92x58，全圆角
    for (let y = ICON_CY - 29; y < ICON_CY + 29; y++) {
      for (let x = t.x - 46; x < t.x + 46; x++) {
        const cxp = Math.max(t.x - 46 + 29, Math.min(t.x + 46 - 29 - 1, x));
        const cyp = Math.max(ICON_CY - 29 + 29, Math.min(ICON_CY + 29 - 29 - 1, y));
        const dx = x - cxp, dy = y - cyp;
        if (dx * dx + dy * dy <= 29 * 29) blendPx(x, y, 0xff, 0xf1, 0xe8, 1);
      }
    }
  }
  pasteIcon(decodePNG(fs.readFileSync(path.join(ICON_DIR, t.icon))), t.x, ICON_CY, 48);
}

fs.writeFileSync(path.join(__dirname, 'preview-tab-bar.png'), encodePNG(cv));
console.log('预览图：scripts/preview-tab-bar.png');
