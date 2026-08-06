/**
 * clean-tab-icons.js · 底栏图标清洗工具（纯 Node，无第三方依赖）
 *
 * 对 frontend/assets/icons/tab-*.png 做四件事：
 *   1) 去除 PNG 内烘焙的浅灰/白色底色（转为透明，边缘平滑过渡）
 *   2) 重着色：未选中态 #8E8A9E（灰紫），选中态 #F97316（品牌橙）
 *   3) 裁切透明边距，内容统一缩放到最长边 80px，居中放回 108x108 画布
 *   4) 生成预览图 scripts/preview-tab-icons.png 供人工检查
 *
 * 原始文件会先备份到 scripts/backup-tab-icons/（已存在则跳过）。
 * 用法：node scripts/clean-tab-icons.js
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ICON_DIR = path.join(__dirname, '..', 'frontend', 'assets', 'icons');
const BACKUP_DIR = path.join(__dirname, 'backup-tab-icons');
const PREVIEW_PATH = path.join(__dirname, 'preview-tab-icons.png');

const NAMES = ['tab-home', 'tab-growth', 'tab-achievement', 'tab-profile'];
const COLOR_INACTIVE = [0x8E, 0x8A, 0x9E];
const COLOR_ACTIVE = [0xF9, 0x73, 0x16];
const CANVAS = 108;
const CONTENT = 80;

/* ---------------- PNG 解码（8bit，非隔行，支持灰度/RGB/调色板/灰度+α/RGBA） ---------------- */

function decodePNG(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('不是 PNG 文件');
  let pos = 8;
  let ihdr = null;
  let plte = null;
  let trns = null;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.slice(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      ihdr = {
        width: data.readUInt32BE(0),
        height: data.readUInt32BE(4),
        bitDepth: data[8],
        colorType: data[9],
        interlace: data[12],
      };
    } else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (!ihdr) throw new Error('缺少 IHDR');
  if (ihdr.bitDepth !== 8) throw new Error(`暂不支持 bitDepth=${ihdr.bitDepth}`);
  if (ihdr.interlace !== 0) throw new Error('暂不支持隔行扫描 PNG');
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ihdr.colorType];
  if (channels === undefined) throw new Error(`暂不支持 colorType=${ihdr.colorType}`);

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = ihdr.width * channels;
  const out = Buffer.alloc(ihdr.width * ihdr.height * 4);
  let prev = Buffer.alloc(stride);

  for (let y = 0; y < ihdr.height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.slice(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = Buffer.alloc(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? cur[x - channels] : 0;
      const b = prev[x];
      const c = x >= channels ? prev[x - channels] : 0;
      let v = line[x];
      if (filter === 1) v = (v + a) & 0xff;
      else if (filter === 2) v = (v + b) & 0xff;
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
      }
      cur[x] = v;
    }
    for (let x = 0; x < ihdr.width; x++) {
      const si = x * channels;
      const di = (y * ihdr.width + x) * 4;
      if (ihdr.colorType === 6) {
        out[di] = cur[si]; out[di + 1] = cur[si + 1]; out[di + 2] = cur[si + 2]; out[di + 3] = cur[si + 3];
      } else if (ihdr.colorType === 2) {
        out[di] = cur[si]; out[di + 1] = cur[si + 1]; out[di + 2] = cur[si + 2]; out[di + 3] = 255;
      } else if (ihdr.colorType === 0) {
        out[di] = out[di + 1] = out[di + 2] = cur[si]; out[di + 3] = 255;
      } else if (ihdr.colorType === 4) {
        out[di] = out[di + 1] = out[di + 2] = cur[si]; out[di + 3] = cur[si + 1];
      } else if (ihdr.colorType === 3) {
        const pi = cur[si] * 3;
        out[di] = plte[pi]; out[di + 1] = plte[pi + 1]; out[di + 2] = plte[pi + 2];
        out[di + 3] = trns && cur[si] < trns.length ? trns[cur[si]] : 255;
      }
    }
    prev = cur;
  }
  return { width: ihdr.width, height: ihdr.height, data: out };
}

/* ---------------- PNG 编码（RGBA8，逐行 filter 0） ---------------- */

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

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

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

/* ---------------- 图像处理 ---------------- */

function getPx(img, x, y) {
  const i = (y * img.width + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
}

/** 以四角平均色为底色并去除；四角大多已透明则视为无需处理，返回 false */
function removeBg(img) {
  const corners = [
    getPx(img, 0, 0),
    getPx(img, img.width - 1, 0),
    getPx(img, 0, img.height - 1),
    getPx(img, img.width - 1, img.height - 1),
  ];
  const opaque = corners.filter((c) => c[3] > 200);
  if (opaque.length < 3) return false;
  const bg = [0, 1, 2].map((i) => Math.round(opaque.reduce((s, c) => s + c[i], 0) / opaque.length));
  const t0 = 24;
  const t1 = 72;
  for (let i = 0; i < img.data.length; i += 4) {
    const d = Math.max(
      Math.abs(img.data[i] - bg[0]),
      Math.abs(img.data[i + 1] - bg[1]),
      Math.abs(img.data[i + 2] - bg[2])
    );
    if (d <= t0) img.data[i + 3] = 0;
    else if (d < t1) img.data[i + 3] = Math.round((img.data[i + 3] * (d - t0)) / (t1 - t0));
  }
  return true;
}

/** 非透明像素统一着色（保留 alpha，抗锯齿边缘不变） */
function recolor(img, rgb) {
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i + 3] === 0) continue;
    img.data[i] = rgb[0];
    img.data[i + 1] = rgb[1];
    img.data[i + 2] = rgb[2];
  }
}

function contentBBox(img) {
  let x0 = img.width;
  let y0 = img.height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (img.data[(y * img.width + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

function crop(img, box) {
  const w = box.x1 - box.x0 + 1;
  const h = box.y1 - box.y0 + 1;
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    img.data.copy(out, y * w * 4, ((box.y0 + y) * img.width + box.x0) * 4, ((box.y0 + y) * img.width + box.x0 + w) * 4);
  }
  return { width: w, height: h, data: out };
}

/** 双线性缩放（预乘 alpha，避免边缘发灰） */
function resize(src, nw, nh) {
  const dst = { width: nw, height: nh, data: Buffer.alloc(nw * nh * 4) };
  const sx = src.width / nw;
  const sy = src.height / nh;
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      const fx = (x + 0.5) * sx - 0.5;
      const fy = (y + 0.5) * sy - 0.5;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const dx = fx - x0;
      const dy = fy - y0;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      const taps = [
        [x0, y0, (1 - dx) * (1 - dy)],
        [x0 + 1, y0, dx * (1 - dy)],
        [x0, y0 + 1, (1 - dx) * dy],
        [x0 + 1, y0 + 1, dx * dy],
      ];
      for (const [cx, cy, w] of taps) {
        if (cx < 0 || cy < 0 || cx >= src.width || cy >= src.height) continue;
        const i = (cy * src.width + cx) * 4;
        const wa = (src.data[i + 3] / 255) * w;
        r += src.data[i] * wa;
        g += src.data[i + 1] * wa;
        b += src.data[i + 2] * wa;
        a += wa;
      }
      const di = (y * nw + x) * 4;
      if (a > 0.0001) {
        dst.data[di] = Math.round(r / a);
        dst.data[di + 1] = Math.round(g / a);
        dst.data[di + 2] = Math.round(b / a);
        dst.data[di + 3] = Math.round(Math.min(1, a) * 255);
      }
    }
  }
  return dst;
}

function centerOn(img, size) {
  const out = { width: size, height: size, data: Buffer.alloc(size * size * 4) };
  const ox = Math.round((size - img.width) / 2);
  const oy = Math.round((size - img.height) / 2);
  for (let y = 0; y < img.height; y++) {
    img.data.copy(
      out.data,
      ((y + oy) * size + ox) * 4,
      y * img.width * 4,
      (y + 1) * img.width * 4
    );
  }
  return out;
}

/* ---------------- 主流程 ---------------- */

function processIcon(file, rgb) {
  const img = decodePNG(fs.readFileSync(file));
  const hadBg = removeBg(img);
  recolor(img, rgb);
  const box = contentBBox(img);
  if (!box) throw new Error('去底后没有剩余内容');
  let icon = crop(img, box);
  const scale = CONTENT / Math.max(icon.width, icon.height);
  if (Math.abs(scale - 1) > 0.01) {
    icon = resize(icon, Math.max(1, Math.round(icon.width * scale)), Math.max(1, Math.round(icon.height * scale)));
  }
  return { icon: centerOn(icon, CANVAS), hadBg, box };
}

function main() {
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    for (const name of NAMES) {
      for (const suffix of ['', '-active']) {
        const f = `${name}${suffix}.png`;
        fs.copyFileSync(path.join(ICON_DIR, f), path.join(BACKUP_DIR, f));
      }
    }
    console.log('已备份原图到', BACKUP_DIR);
  }

  const results = [];
  for (const name of NAMES) {
    for (const suffix of ['', '-active']) {
      const f = path.join(ICON_DIR, `${name}${suffix}.png`);
      const { icon, hadBg, box } = processIcon(f, suffix === '-active' ? COLOR_ACTIVE : COLOR_INACTIVE);
      fs.writeFileSync(f, encodePNG(icon));
      console.log(`${name}${suffix}.png  去底:${hadBg ? '是' : '否(原已透明)'}  内容区:${box.x1 - box.x0 + 1}x${box.y1 - box.y0 + 1}`);
      results.push({ name: `${name}${suffix}`, icon });
    }
  }

  // 预览图：8 个图标横向排列在白底上
  const cell = CANVAS + 8;
  const pw = cell * results.length;
  const ph = CANVAS + 8;
  const preview = { width: pw, height: ph, data: Buffer.alloc(pw * ph * 4) };
  for (let i = 0; i < preview.data.length; i += 4) {
    preview.data[i] = 255; preview.data[i + 1] = 255; preview.data[i + 2] = 255; preview.data[i + 3] = 255;
  }
  results.forEach(({ icon }, idx) => {
    for (let y = 0; y < CANVAS; y++) {
      for (let x = 0; x < CANVAS; x++) {
        const si = (y * CANVAS + x) * 4;
        const di = ((y + 4) * pw + idx * cell + x + 4) * 4;
        const a = icon.data[si + 3] / 255;
        preview.data[di] = Math.round(icon.data[si] * a + 255 * (1 - a));
        preview.data[di + 1] = Math.round(icon.data[si + 1] * a + 255 * (1 - a));
        preview.data[di + 2] = Math.round(icon.data[si + 2] * a + 255 * (1 - a));
      }
    }
  });
  fs.writeFileSync(PREVIEW_PATH, encodePNG(preview));
  console.log('预览图：', PREVIEW_PATH);
}

main();
