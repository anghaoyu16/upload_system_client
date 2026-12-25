/* ============ 字体格式转换（TTF / OTF / WOFF / WOFF2） ============ */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SFNT_TTF = 0x00010000;
const SFNT_TRUE = 0x74727565; // 'true'
const SFNT_TYP1 = 0x74797031; // 'typ1'
const SFNT_OTTO = 0x4f54544f; // 'OTTO'
const WOFF_MAGIC = 0x774f4646; // 'wOFF'
const WOFF2_MAGIC = 0x774f4632; // 'wOF2'

function pad4(n) { return (n + 3) & ~3; }

function detectSfntKind(buf) {
  if (!buf || buf.length < 12) return '';
  const flavor = buf.readUInt32BE(0);
  if (flavor === SFNT_OTTO) return 'otf';
  if (flavor === SFNT_TTF || flavor === SFNT_TRUE || flavor === SFNT_TYP1) return 'ttf';
  return '';
}

function detectFontKind(buf) {
  if (!buf || buf.length < 12) return '';
  const magic = buf.readUInt32BE(0);
  if (magic === WOFF_MAGIC) return 'woff';
  if (magic === WOFF2_MAGIC) return 'woff2';
  return detectSfntKind(buf);
}

function calcChecksum(buf) {
  const len = buf.length;
  let sum = 0;
  for (let i = 0; i < len; i += 4) {
    const b0 = buf[i] || 0, b1 = buf[i + 1] || 0, b2 = buf[i + 2] || 0, b3 = buf[i + 3] || 0;
    sum = (sum + (((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0)) >>> 0;
  }
  return sum >>> 0;
}

function readSfnt(buf) {
  if (!buf || buf.length < 12) throw new Error('字体文件过短');
  const flavor = buf.readUInt32BE(0);
  const kind = detectSfntKind(buf);
  if (!kind) throw new Error('不是有效的 TTF / OTF 字体');
  const numTables = buf.readUInt16BE(4);
  if (numTables <= 0 || 12 + numTables * 16 > buf.length) throw new Error('字体表目录损坏');
  const tables = [];
  for (let i = 0; i < numTables; i++) {
    const off = 12 + i * 16;
    const tag = buf.toString('latin1', off, off + 4);
    const checksum = buf.readUInt32BE(off + 4);
    const offset = buf.readUInt32BE(off + 8);
    const length = buf.readUInt32BE(off + 12);
    if (offset + length > buf.length) throw new Error('字体表数据越界：' + tag);
    tables.push({ tag: tag, checksum: checksum, data: buf.slice(offset, offset + length) });
  }
  return { flavor: flavor, kind: kind, tables: tables };
}

function buildSfnt(flavor, tables) {
  const list = tables.slice().sort(function (a, b) { return a.tag < b.tag ? -1 : (a.tag > b.tag ? 1 : 0); });
  const n = list.length;
  if (!n) throw new Error('字体没有可用表');
  let entrySelector = 0;
  while ((1 << (entrySelector + 1)) <= n) entrySelector++;
  const searchRange = (1 << entrySelector) * 16;
  const rangeShift = n * 16 - searchRange;
  const headerSize = 12 + n * 16;
  let dataSize = 0;
  for (const t of list) dataSize += pad4(t.data.length);
  const out = Buffer.alloc(headerSize + dataSize);
  out.writeUInt32BE(flavor >>> 0, 0);
  out.writeUInt16BE(n, 4);
  out.writeUInt16BE(searchRange, 6);
  out.writeUInt16BE(entrySelector, 8);
  out.writeUInt16BE(rangeShift, 10);
  let dirOff = 12;
  let dataOff = headerSize;
  for (const t of list) {
    out.write(t.tag, dirOff, 4, 'latin1');
    const checksum = t.checksum != null ? (t.checksum >>> 0) : calcChecksum(t.data);
    out.writeUInt32BE(checksum, dirOff + 4);
    out.writeUInt32BE(dataOff, dirOff + 8);
    out.writeUInt32BE(t.data.length, dirOff + 12);
    t.data.copy(out, dataOff);
    dataOff += pad4(t.data.length);
    dirOff += 16;
  }
  return out;
}

function parseWoff(buf) {
  if (!buf || buf.length < 44 || buf.readUInt32BE(0) !== WOFF_MAGIC) throw new Error('不是有效的 WOFF 字体');
  const flavor = buf.readUInt32BE(4);
  const numTables = buf.readUInt16BE(12);
  if (numTables <= 0 || 44 + numTables * 20 > buf.length) throw new Error('WOFF 表目录损坏');
  const tables = [];
  for (let i = 0; i < numTables; i++) {
    const off = 44 + i * 20;
    const tag = buf.toString('latin1', off, off + 4);
    const dataOffset = buf.readUInt32BE(off + 4);
    const compLength = buf.readUInt32BE(off + 8);
    const origLength = buf.readUInt32BE(off + 12);
    const origChecksum = buf.readUInt32BE(off + 16);
    if (dataOffset + compLength > buf.length) throw new Error('WOFF 表数据越界：' + tag);
    const raw = buf.slice(dataOffset, dataOffset + compLength);
    let data;
    if (compLength < origLength) {
      try { data = zlib.inflateSync(raw); } catch (e) { throw new Error('WOFF 表解压失败：' + tag); }
      if (data.length !== origLength) throw new Error('WOFF 表长度不匹配：' + tag);
    } else {
      data = raw;
    }
    tables.push({ tag: tag, checksum: origChecksum, data: data });
  }
  return { flavor: flavor, tables: tables };
}

function buildWoff(sfntBuf) {
  const sfnt = readSfnt(sfntBuf);
  const list = sfnt.tables.slice().sort(function (a, b) { return a.tag < b.tag ? -1 : (a.tag > b.tag ? 1 : 0); });
  const n = list.length;
  const entries = [];
  let dataSize = 0;
  for (const t of list) {
    const orig = t.data;
    let comp = null;
    try { comp = zlib.deflateSync(orig, { level: 9 }); } catch (e) { comp = null; }
    const useComp = comp && comp.length < orig.length;
    const data = useComp ? comp : orig;
    entries.push({ tag: t.tag, checksum: t.checksum != null ? (t.checksum >>> 0) : calcChecksum(orig), origLength: orig.length, compLength: data.length, data: data, offset: 0 });
    dataSize += pad4(data.length);
  }
  const headerSize = 44 + n * 20;
  const totalLen = headerSize + dataSize;
  let totalSfntSize = 12 + n * 16;
  for (const t of list) totalSfntSize += pad4(t.data.length);
  const out = Buffer.alloc(totalLen);
  out.writeUInt32BE(WOFF_MAGIC, 0);
  out.writeUInt32BE(sfnt.flavor >>> 0, 4);
  out.writeUInt32BE(totalLen, 8);
  out.writeUInt16BE(n, 12);
  out.writeUInt16BE(0, 14);
  out.writeUInt32BE(totalSfntSize, 16);
  out.writeUInt16BE(1, 20);
  out.writeUInt16BE(0, 22);
  out.writeUInt32BE(0, 24);
  out.writeUInt32BE(0, 28);
  out.writeUInt32BE(0, 32);
  out.writeUInt32BE(0, 36);
  out.writeUInt32BE(0, 40);
  let dirOff = 44;
  let dataOff = headerSize;
  for (const e of entries) {
    e.offset = dataOff;
    out.write(e.tag, dirOff, 4, 'latin1');
    out.writeUInt32BE(dataOff, dirOff + 4);
    out.writeUInt32BE(e.compLength, dirOff + 8);
    out.writeUInt32BE(e.origLength, dirOff + 12);
    out.writeUInt32BE(e.checksum, dirOff + 16);
    e.data.copy(out, dataOff);
    dataOff += pad4(e.data.length);
    dirOff += 20;
  }
  return out;
}

const activeWorkers = new Map();

function runWoff2(op, buf, jobId) {
  return new Promise(function (resolve, reject) {
    let Worker;
    try { Worker = require('worker_threads').Worker; } catch (e) { return reject(new Error('当前环境不支持 worker 线程')); }
    let done = false;
    let w;
    try {
      w = new Worker(path.join(__dirname, 'font_convert_worker.js'), { workerData: { op: op, buffer: buf } });
    } catch (e) { return reject(new Error('无法启动 woff2 处理线程：' + ((e && e.message) || e))); }
    if (jobId) activeWorkers.set(String(jobId), w);
    var finish = function (err, out) {
      if (done) return;
      done = true;
      if (jobId && activeWorkers.get(String(jobId)) === w) activeWorkers.delete(String(jobId));
      try { w.terminate(); } catch (e2) {}
      if (err) reject(err); else resolve(out);
    };
    w.on('message', function (m) {
      if (m && m.ok) finish(null, Buffer.from(m.buffer));
      else finish(new Error((m && m.error) || 'woff2 处理失败'));
    });
    w.on('error', function (e) { finish(e || new Error('woff2 处理线程异常')); });
    w.on('exit', function (code) { if (!done) finish(new Error('woff2 处理线程异常退出（' + code + '）')); });
  });
}

function cancelFontJob(jobId) {
  const w = activeWorkers.get(String(jobId || ''));
  if (!w) return false;
  activeWorkers.delete(String(jobId || ''));
  try { w.terminate(); } catch (e) {}
  return true;
}

function toSfnt(buf, kind, jobId) {
  if (kind === 'woff') {
    const w = parseWoff(buf);
    return Promise.resolve(buildSfnt(w.flavor, w.tables));
  }
  if (kind === 'woff2') {
    return runWoff2('decompress', buf, jobId);
  }
  return Promise.resolve(buf);
}

async function convertFontBuffer(buf, srcKind, targetExt, jobId) {
  const kind = detectFontKind(buf) || String(srcKind || '').toLowerCase();
  const target = String(targetExt || '').toLowerCase();
  if (target !== 'ttf' && target !== 'otf' && target !== 'woff' && target !== 'woff2') throw new Error('不支持的字体输出格式：' + target);
  if (!kind) throw new Error('不是有效的字体文件');
  if (kind === target) {
    return { buffer: buf, kind: target };
  }
  let sfntBuf;
  if (kind === 'woff2') {
    try { sfntBuf = await runWoff2('decompress', buf, jobId); } catch (e) { throw new Error('WOFF2 解压失败：' + ((e && e.message) || e)); }
  } else if (kind === 'woff') {
    const w = parseWoff(buf);
    sfntBuf = buildSfnt(w.flavor, w.tables);
  } else {
    sfntBuf = buf;
  }
  const sfntKind = detectSfntKind(sfntBuf);
  if (!sfntKind) throw new Error('字体内部结构损坏');
  if (target === 'ttf') {
    if (sfntKind === 'otf') throw new Error('该字体为 OTF（CFF 轮廓），无法转为 TTF，可转为 OTF / WOFF / WOFF2');
    return { buffer: sfntBuf, kind: 'ttf' };
  }
  if (target === 'otf') {
    if (sfntKind !== 'otf') throw new Error('该字体为 TTF（glyf 轮廓），无法直接转为 OTF（CFF），可转为 WOFF / WOFF2');
    return { buffer: sfntBuf, kind: 'otf' };
  }
  if (target === 'woff') {
    return { buffer: buildWoff(sfntBuf), kind: 'woff' };
  }
  if (target === 'woff2') {
    try {
      const w2 = await runWoff2('compress', sfntBuf, jobId);
      return { buffer: w2, kind: 'woff2' };
    } catch (e) { throw new Error('WOFF2 压缩失败：' + ((e && e.message) || e)); }
  }
  throw new Error('不支持的字体输出格式：' + target);
}

async function convertFontFile(inputPath, targetExt, srcExt, jobId) {
  try {
    if (!inputPath || !fs.existsSync(inputPath)) return { ok: false, error: '文件不存在' };
    const buf = fs.readFileSync(inputPath);
    if (!buf.length) return { ok: false, error: '字体文件为空' };
    const kind = detectFontKind(buf) || String(srcExt || '').toLowerCase();
    const r = await convertFontBuffer(buf, kind, targetExt, jobId);
    const magic = r.buffer.length >= 4 ? r.buffer.toString('latin1', 0, 4) : '';
    if (targetExt === 'woff' && magic !== 'wOFF') return { ok: false, error: '生成的 WOFF 校验失败' };
    if (targetExt === 'woff2' && magic !== 'wOF2') return { ok: false, error: '生成的 WOFF2 校验失败' };
    if (targetExt === 'ttf' && (magic === 'wOFF' || magic === 'wOF2' || magic === 'OTTO')) return { ok: false, error: '生成的 TTF 校验失败' };
    if (targetExt === 'otf' && magic !== 'OTTO') return { ok: false, error: '生成的 OTF 校验失败' };
    return { ok: true, buffer: r.buffer, kind: r.kind, size: r.buffer.length };
  } catch (e) {
    return { ok: false, error: (e && e.message) || String(e) };
  }
}

module.exports = {
  convertFontBuffer: convertFontBuffer,
  convertFontFile: convertFontFile,
  cancelFontJob: cancelFontJob,
  detectFontKind: detectFontKind,
  detectSfntKind: detectSfntKind,
  parseWoff: parseWoff,
  buildWoff: buildWoff
};
