/*
 * 远程协助 - 原生全屏抓帧（复用 record_native_capture.ps1 的 BitBlt 抓屏输出）
 * stdout 协议：[uint32 width][uint32 height][uint32 jpegLen][jpeg bytes] 循环
 * stdin 协议：start screen <x> <y> <w> <h> / cursor <0|1> / stop / quit
 */
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');

let proc = null;
let chunks = [];
let chunkBytes = 0;
let pending = null;
let onFrame = null;
let onExit = null;

function buildArgs() {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'record_native_capture.ps1'), 'utf8');
  return ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from('\ufeff' + src, 'utf16le').toString('base64')];
}

function dropProc() {
  const old = proc;
  proc = null;
  chunks = [];
  chunkBytes = 0;
  pending = null;
  if (!old) return;
  try {
    if (old.stdin && !old.stdin.destroyed) { old.stdin.write('quit\n'); old.stdin.end(); }
  } catch (e) {}
  setTimeout(function () {
    try { if (old.exitCode == null && !old.killed) old.kill(); } catch (e) {}
  }, 800);
}

function readN(n) {
  if (chunkBytes < n) return null;
  const out = Buffer.allocUnsafe(n);
  let off = 0;
  while (off < n) {
    const c = chunks[0];
    const take = Math.min(c.length, n - off);
    c.copy(out, off, 0, take);
    off += take;
    if (take === c.length) chunks.shift();
    else chunks[0] = c.subarray(take);
  }
  chunkBytes -= n;
  return out;
}

function onData(chunk) {
  try {
    chunks.push(chunk);
    chunkBytes += chunk.length;
    while (true) {
      if (!pending) {
        if (chunkBytes < 12) return;
        const hdr = readN(12);
        const w = hdr.readUInt32LE(0);
        const h = hdr.readUInt32LE(4);
        const len = hdr.readUInt32LE(8);
        if (!w || !h || w > 20000 || h > 20000 || len > 128 * 1024 * 1024) continue;
        pending = { w: w, h: h, len: len };
      }
      if (chunkBytes < pending.len) return;
      const data = readN(pending.len);
      const p = pending;
      pending = null;
      if (typeof onFrame === 'function') { try { onFrame(p.w, p.h, data); } catch (e) {} }
    }
  } catch (e) {}
}

function send(line) {
  try {
    if (proc && !proc.killed && proc.stdin && !proc.stdin.destroyed) proc.stdin.write(line + '\n');
  } catch (e) {}
}

function ensure() {
  if (proc && !proc.killed && proc.exitCode == null) return proc;
  dropProc();
  let p = null;
  try {
    p = spawn('powershell.exe', buildArgs(), { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  } catch (e) {
    return null;
  }
  proc = p;
  p.stdout.on('data', onData);
  p.on('exit', function (code) {
    if (proc !== p) return;
    proc = null;
    chunks = [];
    chunkBytes = 0;
    pending = null;
    if (typeof onExit === 'function') { try { onExit(code); } catch (e) {} }
  });
  p.on('error', function () {
    if (proc !== p) return;
    proc = null;
    if (typeof onExit === 'function') { try { onExit(-1); } catch (e) {} }
  });
  return p;
}

function start(rect) {
  const p = ensure();
  if (!p) return false;
  const r = rect || {};
  send('cursor 1');
  send('start screen ' +
    Math.round(Number(r.x) || 0) + ' ' +
    Math.round(Number(r.y) || 0) + ' ' +
    Math.max(1, Math.round(Number(r.w) || 0)) + ' ' +
    Math.max(1, Math.round(Number(r.h) || 0)));
  return true;
}

function stop() { send('stop'); }

function dispose() { dropProc(); }

function setHandlers(h) {
  h = h || {};
  onFrame = h.onFrame || null;
  onExit = h.onExit || null;
}

module.exports = { start: start, stop: stop, dispose: dispose, setHandlers: setHandlers };
