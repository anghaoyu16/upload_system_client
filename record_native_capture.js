/*
 * 录制工具 - 原生抓帧辅助（PowerShell + C#）
 * - 窗口「自动/新版(WGC)」：record_wgc_capture.ps1（WinRT Windows.Graphics.Capture + D3D11 互操作，
 *   单窗口捕获，Task Manager 等 GPU 窗口可录；IsCursorCaptureEnabled=false，按需 DrawIconEx 画光标）
 * - 区域 / 全屏 / 窗口「旧版(BitBlt)」：record_native_capture.ps1（屏幕 BitBlt，天然不含光标，按需画光标）
 * 输出协议（stdout）：[uint32 width][uint32 height][uint32 jpegLen][jpeg bytes] 循环。
 * 输入协议（stdin，每行一条）：start window <hwnd> <pw|blt> / start screen <x> <y> <w> <h> / cursor <0|1> / stop / quit。
 */
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');

let proc = null;
let procMode = '';
let chunks = [];
let chunkBytes = 0;
let pending = null;
let onFrame = null;
let onExit = null;

function buildArgs(mode) {
  if (mode === 'wgc') {
    const src = fs.readFileSync(path.join(__dirname, 'record_wgc_capture.ps1'), 'utf8');
    const gz = zlib.gzipSync(Buffer.from(src, 'utf8')).toString('base64');
    const launch = "$d=[Convert]::FromBase64String('" + gz + "');" +
      "$m=New-Object IO.MemoryStream(,$d);" +
      "$z=New-Object IO.Compression.GZipStream($m,[IO.Compression.CompressionMode]::Decompress);" +
      "$r=New-Object IO.StreamReader($z);Invoke-Expression $r.ReadToEnd()";
    return ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(launch, 'utf16le').toString('base64')];
  }
  const src = fs.readFileSync(path.join(__dirname, 'record_native_capture.ps1'), 'utf8');
  return ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from('\ufeff' + src, 'utf16le').toString('base64')];
}

function dropProc() {
  const old = proc;
  proc = null;
  procMode = '';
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

function ensure(mode) {
  mode = mode === 'wgc' ? 'wgc' : 'basic';
  if (proc && !proc.killed && proc.exitCode == null && procMode === mode) return proc;
  dropProc();
  chunks = [];
  chunkBytes = 0;
  pending = null;
  let p = null;
  try {
    p = spawn('powershell.exe', buildArgs(mode), {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    });
  } catch (e) {
    return null;
  }
  proc = p;
  procMode = mode;
  p.stdout.on('data', onData);
  p.stderr.on('data', function () { /* 忽略辅助进程 stderr，避免污染日志 */ });
  p.on('exit', function (code) {
    if (proc !== p) return;
    proc = null;
    procMode = '';
    chunks = [];
  chunkBytes = 0;
  pending = null;
    if (typeof onExit === 'function') { try { onExit(code); } catch (e) {} }
  });
  p.on('error', function () {
    if (proc !== p) return;
    proc = null;
    procMode = '';
    if (typeof onExit === 'function') { try { onExit(-1); } catch (e) {} }
  });
  return p;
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

function snapWindow(hwnd, outPath, timeoutMs) {
  return new Promise(function (resolve) {
    hwnd = Number(hwnd) || 0;
    if (!hwnd || !outPath) return resolve({ ok: false, error: '参数无效' });
    let p = null;
    try {
      p = spawn('powershell.exe', buildArgs('wgc'), {
        stdio: ['ignore', 'ignore', 'ignore'],
        windowsHide: true,
        env: Object.assign({}, process.env, { WGC_SNAP_HWND: String(hwnd), WGC_SNAP_OUT: String(outPath) })
      });
    } catch (e) {
      return resolve({ ok: false, error: (e && e.message) || '启动 WGC 截图失败' });
    }
    let done = false;
    function fin(ok, err) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { if (p.exitCode == null && !p.killed) p.kill(); } catch (e) {}
      resolve(ok ? { ok: true, path: outPath } : { ok: false, error: err || 'WGC 截图失败' });
    }
    const timer = setTimeout(function () { fin(false, 'WGC 截图超时'); }, Math.max(1000, Number(timeoutMs) || 6000));
    p.on('exit', function (code) {
      let good = false;
      try { good = code === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size > 0; } catch (e) {}
      fin(good, 'WGC 截图失败(code ' + code + ')');
    });
    p.on('error', function (e) { fin(false, (e && e.message) || '启动 WGC 截图失败'); });
  });
}

function prewarm(mode) {
  ensure(mode === 'wgc' ? 'wgc' : 'basic');
}

function start(opts) {
  opts = opts || {};
  const wantWgc = opts.kind === 'window' && (opts.captureMethod !== 'bitblt' || !!opts.forceWgc);
  const p = ensure(wantWgc ? 'wgc' : 'basic');
  if (!p) return false;
  let line = '';
  if (opts.kind === 'window') {
    line = 'start window ' + (Number(opts.hwnd) || 0) + ' ' + (wantWgc ? 'pw' : 'blt');
  } else {
    const r = opts.rect || {};
    line = 'start screen ' +
      Math.round(Number(r.x) || 0) + ' ' +
      Math.round(Number(r.y) || 0) + ' ' +
      Math.max(1, Math.round(Number(r.w) || 0)) + ' ' +
      Math.max(1, Math.round(Number(r.h) || 0));
  }
  send('cursor ' + (opts.showMouse === false ? '0' : '1'));
  send(line);
  return true;
}

function stop() {
  send('stop');
}

function setCursor(show) {
  send('cursor ' + (show ? '1' : '0'));
}

function dispose() {
  dropProc();
}

function setHandlers(h) {
  h = h || {};
  onFrame = h.onFrame || null;
  onExit = h.onExit || null;
}

module.exports = { start, stop, setCursor, dispose, prewarm, setHandlers, snapWindow };
