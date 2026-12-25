// 生成 MSIX 清单所需的最小 PNG 图标资源（纯 Node，无第三方依赖）
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const out = path.join(__dirname, 'assets');
fs.mkdirSync(out, { recursive: true });
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = (crc ^ buf[i]) & 0xff;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function png(w, h, draw) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const c = draw(x, y, w, h);
      const o = y * (w * 4 + 1) + 1 + x * 4;
      raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2]; raw[o + 3] = c[3];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}
function drawIcon(x, y, w, h) {
  const cx = w / 2, cy = h / 2;
  const rx = w / 2 - 1, ry = h / 2 - 1;
  const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry;
  const r = Math.sqrt(nx * nx + ny * ny);
  if (r > 1) return [0, 0, 0, 0];
  // 蓝色渐变圆角方块
  const t = (x + y) / (w + h);
  let col = [Math.round(37 + t * 25), Math.round(110 + t * 40), Math.round(235 - t * 20), 255];
  // 白色文档图标（中间矩形 + 折角）
  const dx = (x - cx) / w, dy = (y - cy) / h;
  if (dx > -0.24 && dx < 0.24 && dy > -0.30 && dy < 0.30) {
    const fold = (dx - 0.24) + (dy + 0.30) > -0.24 * 0.7;
    if (dx > 0.10 && dy < -0.14 && (dx - 0.10) < (dy + 0.14) * -1 + 0.24) {
      col = [190, 220, 255, 255];
    } else if (!fold) {
      col = [245, 250, 255, 255];
      // 三条文字横线
      if (dy > -0.12 && dy < -0.06 && dx > -0.16 && dx < 0.16) col = [66, 133, 244, 255];
      if (dy > 0.02 && dy < 0.08 && dx > -0.16 && dx < 0.16) col = [66, 133, 244, 255];
      if (dy > 0.16 && dy < 0.22 && dx > -0.16 && dx < 0.04) col = [66, 133, 244, 255];
    }
  }
  return col;
}
const sizes = {
  'Square44x44Logo.png': [44, 44],
  'Square150x150Logo.png': [150, 150],
  'Square310x310Logo.png': [310, 310],
  'Wide310x150Logo.png': [310, 150],
  'StoreLogo.png': [50, 50]
};
for (const [name, [w, h]] of Object.entries(sizes)) {
  fs.writeFileSync(path.join(out, name), png(w, h, drawIcon));
  console.log('wrote', name, w + 'x' + h);
}
