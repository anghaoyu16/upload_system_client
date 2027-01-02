/* ============ 本地语言大模型：llama.cpp 引擎下载、GGUF 模型库、服务管理 ============ */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const https = require('https');
const net = require('net');
const { spawn, execFile, spawnSync } = require('child_process');
const { app, dialog, shell } = require('electron');

const LLAMA_DIR_NAME = 'llama.cpp';
const FALLBACK_TAG = 'b13895';
const GH_API_URLS = [
  'https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=5',
  'https://gh-proxy.com/https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=5',
  'https://ghfast.top/https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=5'
];
const GH_DL_PREFIXES = ['https://gh-proxy.com/', 'https://ghfast.top/', ''];
const HF_SOURCES = { 'hf-mirror': 'https://hf-mirror.com', 'huggingface': 'https://huggingface.co' };

let getWin = function () { return null; };
let activeDownload = null;
let gpuCache = null;
let releaseMemCache = { at: 0, data: null };

const serverState = {
  proc: null,
  starting: false,
  running: false,
  stopRequested: false,
  port: 0,
  alias: '',
  modelPath: '',
  url: '',
  error: '',
  logs: []
};

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function send(channel, data) {
  try {
    const w = getWin && getWin();
    if (w && !w.isDestroyed()) w.webContents.send(channel, data);
  } catch (e) {}
}
function userDataDir() { try { return app.getPath('userData'); } catch (e) { return os.tmpdir(); } }
function baseDir() { return path.join(userDataDir(), 'tools', LLAMA_DIR_NAME); }
function engineDir() { return path.join(baseDir(), 'engine'); }
function modelsDir() { return path.join(baseDir(), 'models'); }
function metaFile() { return path.join(baseDir(), 'meta.json'); }
function releaseCacheFile() { return path.join(baseDir(), 'release-cache.json'); }
function ensureDir(p) { try { fs.mkdirSync(p, { recursive: true }); } catch (e) {} }

/* ============ 网络基础 ============ */
function fetchText(url, timeout, redirects) {
  timeout = timeout || 15000;
  redirects = redirects == null ? 5 : redirects;
  return new Promise(function (resolve, reject) {
    let u;
    try { u = new URL(url); } catch (e) { return reject(new Error('无效的地址：' + url)); }
    const mod = u.protocol === 'http:' ? http : https;
    let req;
    try {
      req = mod.get(u, { headers: { 'User-Agent': 'upload-system-client/1.0', 'Accept': 'application/json,text/plain,*/*' } }, function (res) {
        const sc = res.statusCode || 0;
        if (sc >= 300 && sc < 400 && res.headers.location && redirects > 0) {
          res.resume();
          let next;
          try { next = new URL(res.headers.location, url).toString(); } catch (e) { next = res.headers.location; }
          fetchText(next, timeout, redirects - 1).then(resolve, reject);
          return;
        }
        let data = '';
        res.setEncoding('utf8');
        res.on('data', function (ch) {
          data += ch;
          if (data.length > 12 * 1024 * 1024) { try { req.destroy(); } catch (e) {} reject(new Error('响应数据过大')); }
        });
        res.on('end', function () {
          if (sc < 200 || sc >= 300) reject(new Error('HTTP ' + sc));
          else resolve(data);
        });
        res.on('error', reject);
      });
    } catch (e) { return reject(e); }
    req.on('error', reject);
    req.setTimeout(timeout, function () { try { req.destroy(new Error('请求超时')); } catch (e) {} });
  });
}
async function fetchJson(url, timeout) {
  const text = await fetchText(url, timeout || 15000);
  return JSON.parse(text);
}
function postJson(url, obj, timeout) {
  return new Promise(function (resolve, reject) {
    let u;
    try { u = new URL(url); } catch (e) { return reject(new Error('无效的地址')); }
    const body = Buffer.from(JSON.stringify(obj || {}), 'utf8');
    const mod = u.protocol === 'http:' ? http : https;
    const req = mod.request(u, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': body.length, 'User-Agent': 'upload-system-client/1.0' }
    }, function (res) {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', function (c) { data += c; });
      res.on('end', function () { resolve({ status: res.statusCode || 0, text: data }); });
      res.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(timeout || 120000, function () { try { req.destroy(new Error('请求超时')); } catch (e) {} });
    req.write(body);
    req.end();
  });
}

/* ============ 可取消下载 ============ */
function emitProg(data) { send('llm-download-progress', data); }
function cancelDownload() {
  if (!activeDownload) return false;
  activeDownload.aborted = true;
  try { if (activeDownload.req) activeDownload.req.destroy(); } catch (e) {}
  try { if (activeDownload.res) activeDownload.res.destroy(); } catch (e) {}
  return true;
}
function downloadOne(url, dest, onProgress, redirects) {
  redirects = redirects == null ? 6 : redirects;
  return new Promise(function (resolve, reject) {
    if (activeDownload && activeDownload.aborted) {
      const er = new Error('已取消下载'); er.cancelled = true; return reject(er);
    }
    let u;
    try { u = new URL(url); } catch (e) { return reject(new Error('下载地址无效')); }
    const mod = u.protocol === 'http:' ? http : https;
    let req;
    try {
      req = mod.get(u, { headers: { 'User-Agent': 'upload-system-client/1.0' } }, function (res) {
        const sc = res.statusCode || 0;
        if (activeDownload) activeDownload.res = res;
        if (sc >= 300 && sc < 400 && res.headers.location && redirects > 0) {
          res.resume();
          let next;
          try { next = new URL(res.headers.location, url).toString(); } catch (e) { next = res.headers.location; }
          downloadOne(next, dest, onProgress, redirects - 1).then(resolve, reject);
          return;
        }
        if (sc < 200 || sc >= 300) { res.resume(); return reject(new Error('HTTP ' + sc)); }
        const total = parseInt(res.headers['content-length'] || '0', 10) || 0;
        let got = 0, last = 0, done = false;
        const out = fs.createWriteStream(dest);
        function fail(e) {
          if (done) return;
          done = true;
          try { out.destroy(); } catch (e2) {}
          reject(e);
        }
        res.on('data', function (ch) {
          if (activeDownload && activeDownload.aborted) {
            try { res.destroy(); } catch (e) {}
            const er = new Error('已取消下载'); er.cancelled = true;
            fail(er);
            return;
          }
          got += ch.length;
          const now = Date.now();
          if (onProgress && (now - last > 150 || (total && got >= total))) {
            last = now;
            try { onProgress(got, total); } catch (e) {}
          }
        });
        res.on('error', function (e) {
          if (activeDownload && activeDownload.aborted) {
            const er = new Error('已取消下载'); er.cancelled = true; fail(er);
          } else fail(e);
        });
        res.on('aborted', function () { fail(new Error('连接中断')); });
        out.on('error', fail);
        out.on('finish', function () {
          if (done) return;
          done = true;
          out.close(function () {
            try { if (onProgress) onProgress(got, total || got); } catch (e) {}
            resolve(got);
          });
        });
        res.pipe(out);
      });
    } catch (e) { return reject(e); }
    if (activeDownload) activeDownload.req = req;
    req.on('error', function (e) {
      if (activeDownload && activeDownload.aborted) {
        const er = new Error('已取消下载'); er.cancelled = true; reject(er);
      } else reject(e);
    });
    req.setTimeout(60000, function () { try { req.destroy(new Error('下载超时')); } catch (e) {} });
    if (activeDownload && activeDownload.aborted) {
      try { req.destroy(); } catch (e) {}
      const er = new Error('已取消下载'); er.cancelled = true; reject(er);
    }
  });
}
function extractZip(zipPath, destDir) {
  return new Promise(function (resolve, reject) {
    try { fs.rmSync(destDir, { recursive: true, force: true }); } catch (e) {}
    ensureDir(destDir);
    let fell = false;
    function fallback() {
      if (fell) return;
      fell = true;
      const cmd = "Expand-Archive -LiteralPath '" + String(zipPath).replace(/'/g, "''") + "' -DestinationPath '" + String(destDir).replace(/'/g, "''") + "' -Force";
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', cmd], { windowsHide: true, timeout: 180000 }, function (err) {
        if (err) reject(new Error('解压失败：' + ((err && err.message) || err)));
        else resolve();
      });
    }
    let tar;
    try {
      tar = spawn('tar', ['-xf', zipPath, '-C', destDir], { windowsHide: true });
    } catch (e) { fallback(); return; }
    tar.on('error', function () { fallback(); });
    tar.on('close', function (code) {
      if (fell) return;
      if (code === 0) resolve(); else fallback();
    });
  });
}
function findServerExe(dir) {
  let found = '';
  (function walk(d, depth) {
    if (found || depth > 5) return;
    let ents = [];
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
    for (const en of ents) {
      const fp = path.join(d, en.name);
      if (en.isDirectory()) walk(fp, depth + 1);
      else if (/^llama-server\.exe$/i.test(en.name)) { found = fp; return; }
    }
  })(dir, 0);
  return found;
}
function readMeta() {
  try { return JSON.parse(fs.readFileSync(metaFile(), 'utf8')) || {}; } catch (e) { return {}; }
}
function resolveEngine() {
  const meta = readMeta();
  let rel = meta.exeRel || 'llama-server.exe';
  let exe = path.join(engineDir(), rel);
  if (!fs.existsSync(exe)) {
    const found = findServerExe(engineDir());
    if (found) {
      exe = found;
      meta.exeRel = path.relative(engineDir(), found).replace(/\\/g, '/');
      try { fs.writeFileSync(metaFile(), JSON.stringify(meta, null, 2)); } catch (e) {}
    } else {
      return { installed: false, meta: meta, exe: '' };
    }
  }
  return { installed: true, meta: meta, exe: exe };
}

/* ============ GPU 检测与 llama.cpp 版本 ============ */
function detectGpu() {
  return new Promise(function (resolve) {
    if (gpuCache) { resolve(gpuCache); return; }
    if (process.platform !== 'win32') {
      gpuCache = { names: [], recommended: 'cpu' };
      resolve(gpuCache);
      return;
    }
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '(Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name) -join "|"'], { windowsHide: true, timeout: 6000 }, function (err, stdout) {
      const names = String(stdout || '').split('|').map(function (s) { return s.trim(); }).filter(Boolean);
      const real = names.filter(function (n) { return !/Microsoft Basic Display|Remote Display|Virtual Display|Hyper-V/i.test(n); });
      let recommended = 'cpu';
      if (real.length) {
        recommended = 'vulkan';
        try {
          const sysRoot = process.env.SystemRoot || 'C:\\Windows';
          if (!fs.existsSync(path.join(sysRoot, 'System32', 'vulkan-1.dll'))) recommended = 'cpu';
        } catch (e) {}
      }
      gpuCache = { names: real.length ? real : names, recommended: recommended, raw: names };
      resolve(gpuCache);
    });
  });
}
async function getLlamaRelease() {
  const now = Date.now();
  if (releaseMemCache.data && now - releaseMemCache.at < 6 * 3600 * 1000) return releaseMemCache.data;
  try {
    const fc = JSON.parse(fs.readFileSync(releaseCacheFile(), 'utf8'));
    if (fc && fc.data && now - (fc.at || 0) < 6 * 3600 * 1000) {
      releaseMemCache = { at: fc.at, data: fc.data };
      return releaseMemCache.data;
    }
  } catch (e) {}
  for (const url of GH_API_URLS) {
    try {
      const arr = await fetchJson(url, 15000);
      if (Array.isArray(arr)) {
        const pick = arr.find(function (r) {
          return r && r.tag_name && Array.isArray(r.assets) && r.assets.some(function (a) { return /bin-win-cpu-x64\.zip$/i.test(a.name || ''); });
        });
        if (pick) {
          const data = {
            tag: pick.tag_name,
            assets: pick.assets.map(function (a) { return { name: a.name, size: a.size || 0, browser_download_url: a.browser_download_url || '' }; })
          };
          releaseMemCache = { at: now, data: data };
          try { ensureDir(baseDir()); fs.writeFileSync(releaseCacheFile(), JSON.stringify({ at: now, data: data })); } catch (e) {}
          return data;
        }
      }
    } catch (e) {}
  }
  return { tag: FALLBACK_TAG, assets: [], fallback: true };
}
function engineAssetName(tag, variant) {
  return 'llama-' + tag + '-bin-win-' + (variant === 'vulkan' ? 'vulkan' : 'cpu') + '-x64.zip';
}
async function resolveVariant(wanted) {
  if (wanted === 'cpu' || wanted === 'vulkan') return wanted;
  const g = await detectGpu();
  return g.recommended === 'vulkan' ? 'vulkan' : 'cpu';
}

/* ============ 引擎状态与安装 ============ */
function engineStatus() {
  const eng = resolveEngine();
  return {
    installed: eng.installed,
    exe: eng.exe,
    tag: (eng.meta && eng.meta.tag) || '',
    variant: (eng.meta && eng.meta.variant) || '',
    asset: (eng.meta && eng.meta.asset) || '',
    installedAt: (eng.meta && eng.meta.installedAt) || 0,
    baseDir: baseDir(),
    engineDir: engineDir(),
    modelsDir: modelsDir(),
    downloading: activeDownload ? { kind: activeDownload.kind, name: activeDownload.name || '' } : null
  };
}
async function installEngine(opt) {
  opt = opt || {};
  if (serverState.proc) throw new Error('请先停止正在运行的模型服务');
  if (activeDownload) throw new Error('已有下载任务进行中，请等待完成或取消');
  ensureDir(baseDir());
  const wanted = opt.variant || 'auto';
  const variant = await resolveVariant(wanted);
  const gpu = await detectGpu();
  const rel = await getLlamaRelease();
  const tag = rel.tag || FALLBACK_TAG;
  const asset = engineAssetName(tag, variant);
  let assetUrl = '';
  if (rel.assets && rel.assets.length) {
    const hit = rel.assets.find(function (a) { return a.name === asset; });
    if (!hit) throw new Error('未在 llama.cpp ' + tag + ' 发布包中找到 ' + asset);
    assetUrl = hit.browser_download_url || '';
  }
  if (!assetUrl) assetUrl = 'https://github.com/ggml-org/llama.cpp/releases/download/' + tag + '/' + asset;
  const urls = [];
  for (const prefix of GH_DL_PREFIXES) urls.push(prefix + assetUrl);
  const zipPath = path.join(baseDir(), 'engine-' + Date.now() + '.zip');
  const partPath = zipPath + '.part';
  activeDownload = { kind: 'engine', name: asset, aborted: false, req: null, res: null };
  let lastErr = null;
  try {
    emitProg({ kind: 'engine', phase: 'download', variant: variant, tag: tag, asset: asset, percent: 0, received: 0, total: 0, name: asset, note: '正在下载 llama.cpp ' + tag + '（' + variant + (gpu && gpu.names && gpu.names.length ? ' · ' + gpu.names[0] : '') + '）…' });
    let done = false;
    for (let i = 0; i < urls.length; i++) {
      try {
        try { fs.rmSync(partPath, { force: true }); } catch (e) {}
        emitProg({ kind: 'engine', phase: 'download', variant: variant, tag: tag, asset: asset, percent: 0, received: 0, total: 0, name: asset, url: urls[i], note: i > 0 ? '切换备用下载源…' : '正在下载 llama.cpp 引擎…' });
        await downloadOne(urls[i], partPath, function (got, total) {
          emitProg({ kind: 'engine', phase: 'download', variant: variant, tag: tag, asset: asset, percent: total ? Math.min(99, Math.round(got / total * 100)) : null, received: got, total: total, name: asset });
        });
        const st = fs.statSync(partPath);
        if (!st.size) throw new Error('下载内容为空');
        fs.renameSync(partPath, zipPath);
        done = true;
        break;
      } catch (e) {
        lastErr = e;
        try { fs.rmSync(partPath, { force: true }); } catch (e2) {}
        if (e && e.cancelled) throw e;
      }
    }
    if (!done) throw lastErr || new Error('llama.cpp 下载失败');
    emitProg({ kind: 'engine', phase: 'extract', variant: variant, tag: tag, asset: asset, percent: 100, name: asset, note: '下载完成，正在解压 llama.cpp…' });
    const stage = path.join(baseDir(), 'engine_stage_' + Date.now());
    await extractZip(zipPath, stage);
    try { fs.rmSync(zipPath, { force: true }); } catch (e) {}
    const exeFound = findServerExe(stage);
    if (!exeFound) throw new Error('压缩包内未找到 llama-server.exe');
    const relExe = path.relative(stage, exeFound).replace(/\\/g, '/');
    try { fs.rmSync(engineDir(), { recursive: true, force: true }); } catch (e) {}
    fs.renameSync(stage, engineDir());
    const meta = { tag: tag, variant: variant, asset: asset, exeRel: relExe, installedAt: Date.now() };
    fs.writeFileSync(metaFile(), JSON.stringify(meta, null, 2));
    const finalExe = path.join(engineDir(), relExe);
    emitProg({ kind: 'engine', phase: 'done', variant: variant, tag: tag, asset: asset, percent: 100, name: asset, note: 'llama.cpp 引擎安装完成', installed: true });
    return Object.assign({ ok: true, exe: finalExe, engineDir: engineDir(), baseDir: baseDir(), modelsDir: modelsDir() }, meta);
  } catch (e) {
    const cancelled = !!(e && e.cancelled);
    const msg = cancelled ? '已取消下载' : ((e && e.message) || String(e));
    emitProg({ kind: 'engine', phase: cancelled ? 'cancelled' : 'error', variant: variant, tag: tag, asset: asset, percent: 0, name: asset, error: msg, note: cancelled ? '已取消引擎下载' : ('引擎安装失败：' + msg) });
    if (cancelled) return { ok: false, cancelled: true, error: msg };
    throw e;
  } finally {
    activeDownload = null;
    try { fs.rmSync(partPath, { force: true }); } catch (e) {}
    try { fs.rmSync(zipPath, { force: true }); } catch (e) {}
  }
}

/* ============ 模型库：搜索 / 文件 / 下载 ============ */
function sanitizeModelName(name) {
  let n = String(name || 'model.gguf').replace(/[\\/:*?"<>|]/g, '_').trim();
  if (!n) n = 'model.gguf';
  if (!/\.gguf$/i.test(n)) n += '.gguf';
  return n;
}
function sourceOrder(src) {
  return src === 'huggingface' ? ['huggingface', 'hf-mirror'] : ['hf-mirror', 'huggingface'];
}
async function searchModels(opt) {
  opt = opt || {};
  const q = String(opt.q || '').trim();
  if (!q) throw new Error('请输入搜索关键词');
  const limit = Math.max(1, Math.min(30, parseInt(opt.limit, 10) || 18));
  let lastErr = null;
  for (const src of sourceOrder(opt.source)) {
    try {
      const base = HF_SOURCES[src];
      const url = base + '/api/models?search=' + encodeURIComponent(q) + '&filter=gguf&sort=downloads&direction=-1&limit=' + limit;
      const arr = await fetchJson(url, 18000);
      if (Array.isArray(arr)) {
        const items = arr.map(function (m) {
          return {
            id: String(m.id || m.modelId || ''),
            downloads: m.downloads || 0,
            likes: m.likes || 0,
            updated: m.lastModified || '',
            tags: (m.tags || []).filter(function (t) { return /gguf|instruct|chat|qwen|llama|deepseek/i.test(t) && t.toLowerCase() !== 'gguf'; }).slice(0, 3)
          };
        }).filter(function (x) { return x.id && x.id.indexOf('/') > 0; });
        return { ok: true, source: src, items: items };
      }
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('搜索失败，请检查网络');
}
async function listRepoFiles(opt) {
  opt = opt || {};
  const repoId = String(opt.repoId || '').trim().replace(/^\/+|\/+$/g, '');
  if (!/^[\w.\-]+\/[\w.\-]+$/.test(repoId)) throw new Error('仓库 ID 格式应为 作者/模型名');
  const encRepo = repoId.split('/').map(encodeURIComponent).join('/');
  let lastErr = null;
  for (const src of sourceOrder(opt.source)) {
    try {
      const base = HF_SOURCES[src];
      const url = base + '/api/models/' + encRepo + '/tree/main?recursive=true';
      const arr = await fetchJson(url, 20000);
      if (Array.isArray(arr)) {
        const files = arr.filter(function (x) {
          if (!x) return false;
          const p = String(x.path || '');
          if (x.type && x.type !== 'file') return false;
          if (!/\.gguf$/i.test(p)) return false;
          if (/-\d{5}-of-\d{5}\.gguf$/i.test(p)) return false;
          return true;
        }).map(function (x) {
          return { path: String(x.path), name: path.posix.basename(String(x.path)), size: x.size || 0 };
        });
        files.sort(function (a, b) { return (a.size || 0) - (b.size || 0); });
        return { ok: true, source: src, repoId: repoId, files: files };
      }
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('读取模型文件列表失败');
}
async function downloadModel(opt) {
  opt = opt || {};
  if (activeDownload) throw new Error('已有下载任务进行中，请等待完成或取消');
  ensureDir(modelsDir());
  let sources = [];
  let outName = '';
  if (opt.url) {
    const raw = String(opt.url).trim();
    if (!/^https?:\/\//i.test(raw)) throw new Error('下载链接必须以 http:// 或 https:// 开头');
    sources.push(raw);
    let base = 'model.gguf';
    try { base = decodeURIComponent(path.posix.basename(new URL(raw).pathname)) || 'model.gguf'; } catch (e) {}
    outName = sanitizeModelName(opt.filename || base);
  } else {
    const repoId = String(opt.repoId || '').trim();
    const filePath = String(opt.filePath || '').trim();
    if (!repoId || !filePath) throw new Error('缺少模型仓库信息');
    const encRepo = repoId.split('/').map(encodeURIComponent).join('/');
    const encFile = filePath.split('/').map(encodeURIComponent).join('/');
    for (const src of sourceOrder(opt.source)) {
      sources.push({ url: HF_SOURCES[src] + '/' + encRepo + '/resolve/main/' + encFile, source: src });
    }
    outName = sanitizeModelName(path.posix.basename(filePath));
  }
  const dest = path.join(modelsDir(), outName);
  try {
    const st0 = fs.statSync(dest);
    if (st0.isFile() && st0.size > 0) return { ok: true, exists: true, path: dest, name: outName, size: st0.size };
  } catch (e) {}
  const part = dest + '.part';
  activeDownload = { kind: 'model', name: outName, aborted: false, req: null, res: null };
  let lastErr = null;
  try {
    emitProg({ kind: 'model', phase: 'download', name: outName, percent: 0, received: 0, total: 0, note: '正在下载模型 ' + outName + '…' });
    for (let i = 0; i < sources.length; i++) {
      const srcUrl = typeof sources[i] === 'string' ? sources[i] : sources[i].url;
      try {
        try { fs.rmSync(part, { force: true }); } catch (e) {}
        emitProg({ kind: 'model', phase: 'download', name: outName, percent: 0, received: 0, total: 0, note: (i > 0 ? '切换下载源…' : '正在下载模型 ' + outName + '…') });
        await downloadOne(srcUrl, part, function (got, total) {
          emitProg({ kind: 'model', phase: 'download', name: outName, percent: total ? Math.min(99, Math.round(got / total * 100)) : null, received: got, total: total });
        });
        const st = fs.statSync(part);
        if (!st.size) throw new Error('下载内容为空');
        fs.renameSync(part, dest);
        emitProg({ kind: 'model', phase: 'done', name: outName, percent: 100, received: st.size, total: st.size, path: dest, note: '模型下载完成：' + outName });
        return { ok: true, path: dest, name: outName, size: st.size };
      } catch (e) {
        lastErr = e;
        try { fs.rmSync(part, { force: true }); } catch (e2) {}
        if (e && e.cancelled) throw e;
      }
    }
    throw lastErr || new Error('模型下载失败');
  } catch (e) {
    const cancelled = !!(e && e.cancelled);
    const msg = cancelled ? '已取消下载' : ((e && e.message) || String(e));
    emitProg({ kind: 'model', phase: cancelled ? 'cancelled' : 'error', name: outName, percent: 0, error: msg, note: cancelled ? '已取消模型下载' : ('模型下载失败：' + msg) });
    if (cancelled) return { ok: false, cancelled: true, error: msg };
    throw e;
  } finally {
    activeDownload = null;
    try { fs.rmSync(part, { force: true }); } catch (e) {}
  }
}
function listLocalModels() {
  ensureDir(modelsDir());
  let files = [];
  try {
    for (const name of fs.readdirSync(modelsDir())) {
      if (!/\.gguf$/i.test(name)) continue;
      try {
        const st = fs.statSync(path.join(modelsDir(), name));
        if (st.isFile()) files.push({ name: name, path: path.join(modelsDir(), name), size: st.size, mtime: st.mtimeMs });
      } catch (e) {}
    }
  } catch (e) {}
  files.sort(function (a, b) { return (b.mtime || 0) - (a.mtime || 0); });
  return { ok: true, dir: modelsDir(), files: files };
}
function deleteLocalModel(p) {
  const target = path.resolve(String(p || ''));
  const root = path.resolve(modelsDir()) + path.sep;
  if (!target.startsWith(root)) throw new Error('只能删除模型目录内的文件');
  if (serverState.proc && path.resolve(serverState.modelPath) === target) throw new Error('该模型正在使用中，请先停止服务');
  try { fs.rmSync(target, { force: true }); } catch (e) { throw new Error('删除失败：' + ((e && e.message) || e)); }
  return { ok: true };
}

/* ============ llama-server 启停 ============ */
function probePath(port, p) {
  return new Promise(function (resolve) {
    let fin = false;
    function done(o) { if (fin) return; fin = true; resolve(o); }
    const req = http.get({ host: '127.0.0.1', port: port, path: p, timeout: 1500 }, function (res) {
      let data = '';
      res.on('data', function (c) { data += c; });
      res.on('end', function () { done({ status: res.statusCode || 0 }); });
    });
    req.on('error', function (e) { done({ status: 0, error: (e && e.code) || 'error' }); });
    req.on('timeout', function () { try { req.destroy(); } catch (e) {} done({ status: 0, error: 'timeout' }); });
  });
}
function checkPortFree(port) {
  return new Promise(function (resolve) {
    const srv = net.createServer();
    srv.once('error', function () { resolve(false); });
    srv.once('listening', function () { srv.close(function () { resolve(true); }); });
    try { srv.listen(port, '127.0.0.1'); } catch (e) { resolve(false); }
  });
}
function addLog(line) {
  const s = String(line == null ? '' : line).replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').trim();
  if (!s) return;
  serverState.logs.push(s);
  if (serverState.logs.length > 250) serverState.logs.shift();
  send('llm-server-log', { line: s });
}
function serverStatusPayload(state, extra) {
  return Object.assign({
    state: state || (serverState.running ? 'running' : (serverState.starting ? 'starting' : (serverState.error ? 'error' : 'stopped'))),
    running: !!serverState.running,
    starting: !!serverState.starting,
    port: serverState.port,
    alias: serverState.alias,
    modelPath: serverState.modelPath,
    url: serverState.url,
    error: serverState.error
  }, extra || {});
}
function emitServer(state, extra) { send('llm-server-status', serverStatusPayload(state, extra)); }
function parseExtraArgs(str) {
  const out = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(String(str || '')))) {
    out.push(m[1] != null ? m[1] : (m[2] != null ? m[2] : m[3]));
  }
  return out;
}
async function startServer(opt) {
  opt = opt || {};
  if (serverState.proc) throw new Error('模型服务已在运行，请先停止');
  if (serverState.starting) throw new Error('服务正在启动中，请稍候');
  const eng = resolveEngine();
  if (!eng.installed) throw new Error('llama.cpp 引擎尚未安装，请先下载引擎');
  const modelPath = path.resolve(String(opt.modelPath || '').trim());
  if (!opt.modelPath || !modelPath) throw new Error('请先选择 GGUF 模型文件');
  let st;
  try { st = fs.statSync(modelPath); } catch (e) { throw new Error('模型文件不存在：' + modelPath); }
  if (!st.isFile()) throw new Error('模型路径不是文件');
  if (!/\.gguf$/i.test(modelPath)) throw new Error('仅支持 .gguf 模型文件');
  const port = parseInt(opt.port, 10) || 8080;
  if (port < 1 || port > 65535) throw new Error('端口无效，应为 1-65535');
  if (!(await checkPortFree(port))) throw new Error('端口 ' + port + ' 已被占用，请更换端口');
  const ctx = Math.max(256, parseInt(opt.ctx, 10) || 8192);
  let ngl = parseInt(opt.ngl, 10);
  if (isNaN(ngl)) ngl = 99;
  const threads = parseInt(opt.threads, 10) || 0;
  const alias = String(opt.alias || '').trim() || path.basename(modelPath).replace(/\.gguf$/i, '');
  const args = ['-m', modelPath, '--host', '127.0.0.1', '--port', String(port), '-c', String(ctx), '-ngl', String(ngl), '--alias', alias];
  if (threads > 0) args.push('-t', String(threads));
  if (opt.extra) parseExtraArgs(opt.extra).forEach(function (a) { args.push(a); });
  serverState.starting = true;
  serverState.stopRequested = false;
  serverState.error = '';
  serverState.logs = [];
  serverState.port = port;
  serverState.alias = alias;
  serverState.modelPath = modelPath;
  serverState.url = 'http://127.0.0.1:' + port + '/v1';
  emitServer('starting', { args: args, exe: eng.exe });
  let proc;
  try {
    proc = spawn(eng.exe, args, { cwd: path.dirname(eng.exe), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    serverState.starting = false;
    serverState.error = (e && e.message) || String(e);
    emitServer('error');
    throw e;
  }
  serverState.proc = proc;
  let bufOut = '', bufErr = '';
  function handleChunk(which, chunk) {
    let text = String(chunk || '');
    if (which === 'err') {
      bufErr += text;
      let idx;
      while ((idx = bufErr.indexOf('\n')) >= 0) {
        addLog(bufErr.slice(0, idx));
        bufErr = bufErr.slice(idx + 1);
      }
    } else {
      bufOut += text;
      let idx;
      while ((idx = bufOut.indexOf('\n')) >= 0) {
        addLog(bufOut.slice(0, idx));
        bufOut = bufOut.slice(idx + 1);
      }
    }
  }
  if (proc.stdout) proc.stdout.on('data', function (d) { handleChunk('out', d); });
  if (proc.stderr) proc.stderr.on('data', function (d) { handleChunk('err', d); });
  let exitInfo = null;
  proc.on('error', function (e) {
    exitInfo = exitInfo || { error: (e && e.message) || String(e) };
    addLog('[启动失败] ' + exitInfo.error);
  });
  proc.on('exit', function (code, signal) {
    exitInfo = exitInfo || { code: code, signal: signal };
    if (bufOut.trim()) { addLog(bufOut); bufOut = ''; }
    if (bufErr.trim()) { addLog(bufErr); bufErr = ''; }
    addLog('[进程退出] code=' + code + (signal ? ' signal=' + signal : ''));
    if (serverState.proc === proc) {
      const wasRunning = serverState.running;
      const wasStarting = serverState.starting;
      const stopReq = serverState.stopRequested;
      serverState.proc = null;
      serverState.starting = false;
      serverState.running = false;
      if (!wasStarting && !stopReq) {
        serverState.error = '服务已退出（code ' + code + '）';
        emitServer(wasRunning ? 'error' : 'stopped', wasRunning ? { error: serverState.error } : {});
      } else if (wasRunning && !stopReq) {
        serverState.error = '服务已退出（code ' + code + '）';
        emitServer('error');
      }
    }
  });
  const deadline = Date.now() + 180000;
  try {
    while (Date.now() < deadline) {
      if (serverState.stopRequested) throw new Error('已停止启动');
      if (exitInfo) throw new Error('llama-server 启动失败' + (exitInfo.error ? '：' + exitInfo.error : ('（退出码 ' + exitInfo.code + '）')));
      if (serverState.proc !== proc) throw new Error('llama-server 已退出');
      const h = await probePath(port, '/health');
      if (h.status === 200) { serverState.starting = false; serverState.running = true; break; }
      if (h.status === 404) {
        const m = await probePath(port, '/v1/models');
        if (m.status === 200) { serverState.starting = false; serverState.running = true; break; }
      }
      await sleep(450);
    }
    if (!serverState.running) throw new Error('加载模型超时（180 秒）');
  } catch (e) {
    if (serverState.stopRequested) {
      try { proc.kill(); } catch (e2) {}
      if (serverState.proc === proc) { serverState.proc = null; serverState.starting = false; serverState.running = false; }
      serverState.error = '';
      emitServer('stopped');
      return { ok: false, stopped: true, error: '服务已停止' };
    }
    const msg = (e && e.message) || String(e);
    serverState.error = msg;
    try { if (process.platform === 'win32' && proc.pid) spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { windowsHide: true, timeout: 4000 }); else proc.kill(); } catch (e3) {}
    if (serverState.proc === proc) { serverState.proc = null; serverState.starting = false; serverState.running = false; }
    emitServer('error', { error: msg });
    throw e;
  }
  const out = serverStatusPayload('running');
  out.ok = true;
  emitServer('running');
  return out;
}
async function stopServer() {
  serverState.stopRequested = true;
  const proc = serverState.proc;
  if (proc) {
    try {
      if (process.platform === 'win32' && proc.pid) {
        await new Promise(function (resolve) { execFile('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { windowsHide: true, timeout: 5000 }, function () { resolve(); }); });
      } else {
        try { proc.kill('SIGKILL'); } catch (e) {}
      }
    } catch (e) {}
    await sleep(250);
    try { proc.kill(); } catch (e2) {}
  }
  if (serverState.proc === proc) serverState.proc = null;
  serverState.running = false;
  serverState.starting = false;
  serverState.error = '';
  emitServer('stopped');
  return { ok: true, state: 'stopped' };
}
async function testChat(opt) {
  opt = opt || {};
  const port = parseInt(opt.port, 10) || serverState.port || 8080;
  const prompt = String(opt.prompt || '').trim();
  if (!prompt) throw new Error('请输入测试消息');
  const alias = String(opt.alias || serverState.alias || 'local');
  const res = await postJson('http://127.0.0.1:' + port + '/v1/chat/completions', {
    model: alias,
    messages: [{ role: 'user', content: prompt }],
    max_tokens: Math.max(16, Math.min(2048, parseInt(opt.maxTokens, 10) || 256)),
    temperature: 0.7,
    stream: false
  }, 180000);
  if (res.status < 200 || res.status >= 300) {
    throw new Error('模型返回错误 HTTP ' + res.status + '：' + String(res.text || '').slice(0, 200));
  }
  let data;
  try { data = JSON.parse(res.text); } catch (e) { throw new Error('返回内容无法解析'); }
  const msg = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  return { ok: true, reply: msg != null ? String(msg) : (res.text || '').slice(0, 2000) };
}

/* ============ IPC 注册 ============ */
function wrap(fn) {
  return async function (event, arg) {
    try {
      const r = await fn(arg, event);
      if (r && typeof r === 'object') return Object.assign({ ok: true }, r);
      return { ok: true, data: r };
    } catch (e) {
      return { ok: false, cancelled: !!(e && e.cancelled), error: (e && e.message) || String(e) };
    }
  };
}
function registerIpc(ipcMain, getWindowFn) {
  if (typeof getWindowFn === 'function') getWin = getWindowFn;
  ipcMain.handle('llm-engine-status', wrap(async function () {
    const gpu = await detectGpu();
    return Object.assign(engineStatus(), { gpu: gpu });
  }));
  ipcMain.handle('llm-engine-install', wrap(async function (opt) {
    return await installEngine(opt || {});
  }));
  ipcMain.handle('llm-download-status', wrap(async function () {
    return { active: !!activeDownload, kind: activeDownload ? activeDownload.kind : '', name: activeDownload ? activeDownload.name : '' };
  }));
  ipcMain.handle('llm-cancel-download', wrap(async function () {
    return { cancelled: cancelDownload() };
  }));
  ipcMain.handle('llm-pick-model', wrap(async function () {
    const w = getWin && getWin();
    const opts = { title: '选择 GGUF 模型文件', properties: ['openFile'], filters: [{ name: 'GGUF 模型', extensions: ['gguf'] }] };
    const r = (w && !w.isDestroyed()) ? await dialog.showOpenDialog(w, opts) : await dialog.showOpenDialog(opts);
    if (!r || r.canceled || !r.filePaths || !r.filePaths.length) return { canceled: true };
    const p = r.filePaths[0];
    let size = 0;
    try { size = fs.statSync(p).size; } catch (e) {}
    return { path: p, name: path.basename(p), size: size };
  }));
  ipcMain.handle('llm-list-models', wrap(async function () { return listLocalModels(); }));
  ipcMain.handle('llm-delete-model', wrap(async function (opt) { return deleteLocalModel(opt && opt.path); }));
  ipcMain.handle('llm-open-folder', wrap(async function (opt) {
    const which = (opt && opt.which) || 'models';
    const dir = which === 'base' ? baseDir() : (which === 'engine' ? engineDir() : modelsDir());
    ensureDir(dir);
    const err = await shell.openPath(dir);
    if (err) throw new Error(err);
    return { dir: dir };
  }));
  ipcMain.handle('llm-search-models', wrap(async function (opt) { return await searchModels(opt || {}); }));
  ipcMain.handle('llm-repo-files', wrap(async function (opt) { return await listRepoFiles(opt || {}); }));
  ipcMain.handle('llm-download-model', wrap(async function (opt) { return await downloadModel(opt || {}); }));
  ipcMain.handle('llm-server-status', wrap(async function () { return Object.assign(serverStatusPayload(), { logs: serverState.logs.slice(-160) }); }));
  ipcMain.handle('llm-start-server', wrap(async function (opt) { return await startServer(opt || {}); }));
  ipcMain.handle('llm-stop-server', wrap(async function () { return await stopServer(); }));
  ipcMain.handle('llm-test-chat', wrap(async function (opt) { return await testChat(opt || {}); }));
  try {
    app.on('before-quit', function () {
      try { cancelDownload(); } catch (e) {}
      const proc = serverState.proc;
      if (proc && proc.pid) {
        try {
          if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { windowsHide: true, timeout: 3000 });
          else proc.kill('SIGKILL');
        } catch (e) {}
      }
    });
  } catch (e) {}
}

module.exports = {
  registerIpc: registerIpc,
  getBaseDir: baseDir,
  getModelsDir: modelsDir,
  getEngineDir: engineDir,
  LLAMA_DIR_NAME: LLAMA_DIR_NAME,
  _internal: {
    detectGpu: detectGpu,
    getLlamaRelease: getLlamaRelease,
    engineStatus: engineStatus,
    installEngine: installEngine,
    searchModels: searchModels,
    listRepoFiles: listRepoFiles,
    downloadModel: downloadModel,
    listLocalModels: listLocalModels,
    startServer: startServer,
    stopServer: stopServer,
    testChat: testChat
  }
};
