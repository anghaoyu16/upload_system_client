/* ============ 音频 / 视频格式转换（基于 ffmpeg） ============ */
const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const http = require('http');
const zlib = require('zlib');
const { spawn, spawnSync } = require('child_process');

/* ffmpeg 下载源：优先国内镜像（npmmirror / cdn.npmmirror） */
const DOWNLOAD_SOURCES = [
  { url: 'https://cdn.npmmirror.com/binaries/ffmpeg-static/b6.0/ffmpeg-win32-x64.gz', kind: 'gz' },
  { url: 'https://registry.npmmirror.com/@ffmpeg-installer/win32-x64/-/win32-x64-4.1.0.tgz', kind: 'tgz' }
];

let cachedFfmpeg = '';
let downloadingPromise = null;
const activeJobs = new Map();

function getUserDataDir() {
  try { return require('electron').app.getPath('userData'); } catch (e) { return os.tmpdir(); }
}

function toolsDir() {
  return path.join(getUserDataDir(), 'tools');
}

function resolve7za() {
  const cands = [];
  try { cands.push(path.join(process.resourcesPath || '', '7za.exe')); } catch (e) {}
  cands.push(path.join(__dirname, '7za.exe'));
  cands.push(path.join(__dirname, '..', '..', '7za.exe'));
  try { cands.push(path.join(path.dirname(process.execPath), '7za.exe')); } catch (e) {}
  for (const c of cands) {
    try { if (c && fs.existsSync(c)) return c; } catch (e) {}
  }
  return '';
}

function isValidFfmpeg(file) {
  try {
    if (!file || !fs.existsSync(file)) return false;
    const st = fs.statSync(file);
    if (!st.isFile() || st.size < 5 * 1024 * 1024) return false;
    const r = spawnSync(file, ['-hide_banner', '-version'], { windowsHide: true, timeout: 10000, encoding: 'utf8' });
    const out = String((r && r.stdout) || '') + String((r && r.stderr) || '');
    return /ffmpeg version/i.test(out);
  } catch (e) { return false; }
}

function ffmpegCandidates() {
  const list = [];
  const exeName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  if (process.env.UPLOAD_FFMPEG_PATH) list.push(process.env.UPLOAD_FFMPEG_PATH);
  try { list.push(path.join(toolsDir(), exeName)); } catch (e) {}
  try { if (process.resourcesPath) list.push(path.join(process.resourcesPath, exeName)); } catch (e) {}
  list.push(path.join(__dirname, exeName));
  list.push(path.join(__dirname, '..', '..', exeName));
  try { list.push(path.join(path.dirname(process.execPath), exeName)); } catch (e) {}
  try {
    const dirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
    for (const d of dirs) list.push(path.join(d, exeName));
  } catch (e) {}
  list.push('C:\\ffmpeg\\bin\\ffmpeg.exe');
  list.push('C:\\ffmpeg\\bin\\ffmpeg');
  return list;
}

function resolveFfmpeg(forceRefresh) {
  if (cachedFfmpeg && !forceRefresh) return cachedFfmpeg;
  cachedFfmpeg = '';
  const seen = {};
  for (const c of ffmpegCandidates()) {
    if (!c || seen[c]) continue;
    seen[c] = 1;
    if (isValidFfmpeg(c)) { cachedFfmpeg = c; return c; }
  }
  return '';
}

/* ============ 下载 ffmpeg ============ */
function downloadToFile(url, dest, onProgress, redirects) {
  redirects = redirects || 0;
  return new Promise((resolve, reject) => {
    let parsed;
    try { parsed = new URL(url); } catch (e) { return reject(new Error('下载地址无效')); }
    const mod = parsed.protocol === 'http:' ? http : https;
    const req = mod.get(parsed, { headers: { 'User-Agent': 'upload-system-client' } }, (res) => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers && res.headers.location) {
        res.resume();
        if (redirects > 6) return reject(new Error('重定向过多'));
        let next;
        try { next = new URL(res.headers.location, url).toString(); } catch (e) { next = res.headers.location; }
        return downloadToFile(next, dest, onProgress, redirects + 1).then(resolve, reject);
      }
      if (status < 200 || status >= 300) {
        res.resume();
        return reject(new Error('HTTP ' + status));
      }
      const total = parseInt(res.headers['content-length'] || '0', 10) || 0;
      let got = 0;
      let lastReport = 0;
      const out = fs.createWriteStream(dest);
      let done = false;
      const fail = (e) => { if (done) return; done = true; try { out.destroy(); } catch (_) {} try { req.destroy(); } catch (_) {} reject(e); };
      res.on('data', (chunk) => {
        got += chunk.length;
        if (onProgress && total > 0) {
          const pct = Math.min(100, (got / total) * 100);
          if (pct - lastReport >= 1 || pct >= 100) { lastReport = pct; try { onProgress(pct, got, total); } catch (_) {} }
        }
      });
      res.on('error', fail);
      res.on('aborted', () => fail(new Error('连接中断')));
      out.on('error', fail);
      out.on('finish', () => { if (done) return; done = true; resolve({ size: got, total: total }); });
      res.pipe(out);
    });
    req.on('error', (e) => reject(e));
    req.setTimeout(30000, () => { try { req.destroy(new Error('连接超时')); } catch (_) {} });
  });
}

function gunzipFile(src, dest) {
  return new Promise((resolve, reject) => {
    const inp = fs.createReadStream(src);
    const out = fs.createWriteStream(dest);
    const gun = zlib.createGunzip();
    let done = false;
    const fail = (e) => { if (done) return; done = true; try { inp.destroy(); } catch (_) {} try { out.destroy(); } catch (_) {} reject(e); };
    inp.on('error', fail);
    gun.on('error', fail);
    out.on('error', fail);
    out.on('finish', () => { if (done) return; done = true; resolve(); });
    inp.pipe(gun).pipe(out);
  });
}

function findFileRecursive(dir, fileName) {
  try {
    const ents = fs.readdirSync(dir, { withFileTypes: true });
    for (const en of ents) {
      const fp = path.join(dir, en.name);
      if (en.isDirectory()) { const r = findFileRecursive(fp, fileName); if (r) return r; }
      else if (en.name.toLowerCase() === fileName.toLowerCase()) return fp;
    }
  } catch (e) {}
  return '';
}

function rmrfQuiet(p) {
  try { fs.rmSync(p, { recursive: true, force: true }); } catch (e) {}
}

async function downloadFfmpeg(onProgress) {
  const existing = resolveFfmpeg(true);
  if (existing) return { ok: true, path: existing };
  if (downloadingPromise) return downloadingPromise;
  downloadingPromise = (async () => {
    const tdir = toolsDir();
    const exeName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
    const finalPath = path.join(tdir, exeName);
    try { fs.mkdirSync(tdir, { recursive: true }); } catch (e) {}
    const errors = [];
    for (const src of DOWNLOAD_SOURCES) {
      const stamp = Date.now();
      const rawPath = path.join(tdir, 'ffmpeg.' + stamp + (src.kind === 'gz' ? '.gz' : '.tgz'));
      const tmpExe = path.join(tdir, 'ffmpeg.' + stamp + '.tmp');
      try {
        try { onProgress && onProgress({ phase: 'download', percent: 0, source: src.url, note: '正在连接下载源…' }); } catch (_) {}
        await downloadToFile(src.url, rawPath, (pct, got, total) => {
          try { onProgress && onProgress({ phase: 'download', percent: pct, received: got, total: total, source: src.url }); } catch (_) {}
        });
        try { onProgress && onProgress({ phase: 'extract', percent: 0, source: src.url, note: '下载完成，正在解压…' }); } catch (_) {}
        if (src.kind === 'gz') {
          await gunzipFile(rawPath, tmpExe);
        } else {
          const seven = resolve7za();
          if (!seven) throw new Error('缺少解压工具 7za.exe');
          const extDir = path.join(tdir, 'ff_extract_' + stamp);
          fs.mkdirSync(extDir, { recursive: true });
          const r1 = spawnSync(seven, ['x', rawPath, '-o' + extDir, '-y'], { windowsHide: true, timeout: 120000 });
          if (r1.status !== 0) throw new Error('解压 tgz 失败');
          const tarPath = findFileRecursive(extDir, path.basename(rawPath).replace(/\.tgz$/i, '.tar'));
          if (tarPath) {
            const r2 = spawnSync(seven, ['x', tarPath, '-o' + extDir, '-y'], { windowsHide: true, timeout: 120000 });
            if (r2.status !== 0) throw new Error('解压 tar 失败');
            try { fs.unlinkSync(tarPath); } catch (_) {}
          }
          const found = findFileRecursive(extDir, exeName);
          if (!found) throw new Error('压缩包内未找到 ffmpeg');
          fs.copyFileSync(found, tmpExe);
          rmrfQuiet(extDir);
        }
        if (!isValidFfmpeg(tmpExe)) throw new Error('下载的文件不是有效的 ffmpeg');
        try { if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath); } catch (_) {}
        try { fs.renameSync(tmpExe, finalPath); } catch (e) { fs.copyFileSync(tmpExe, finalPath); }
        try { fs.unlinkSync(tmpExe); } catch (_) {}
        rmrfQuiet(rawPath);
        const okPath = resolveFfmpeg(true);
        if (!okPath) throw new Error('ffmpeg 安装校验失败');
        try { onProgress && onProgress({ phase: 'done', percent: 100 }); } catch (_) {}
        return { ok: true, path: okPath };
      } catch (e) {
        rmrfQuiet(rawPath);
        try { if (fs.existsSync(tmpExe)) fs.unlinkSync(tmpExe); } catch (_) {}
        errors.push(((e && e.message) || String(e)) + '（' + src.url + '）');
      }
    }
    return { ok: false, needFfmpeg: true, error: '下载 ffmpeg 失败：' + errors.join('；') };
  })();
  try { return await downloadingPromise; } finally { downloadingPromise = null; }
}

/* ============ 媒体信息探测（不依赖 ffprobe） ============ */
function parseProbeOutput(text) {
  const out = { ok: true, duration: 0, width: 0, height: 0, videoCodec: '', audioCodec: '', sampleRate: 0, channels: 0, hasVideo: false, hasAudio: false };
  const s = String(text || '');
  const dm = s.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (dm) out.duration = parseInt(dm[1], 10) * 3600 + parseInt(dm[2], 10) * 60 + parseFloat(dm[3]);
  const vline = s.match(/Stream #\d+:\d+[^\n]*?: Video: ([^\n]+)/);
  if (vline) {
    out.hasVideo = true;
    out.videoCodec = String(vline[1].split(/[\s,]/)[0] || '');
    const dim = vline[1].match(/(\d{2,5})x(\d{2,5})/);
    if (dim) { out.width = parseInt(dim[1], 10); out.height = parseInt(dim[2], 10); }
  }
  const aline = s.match(/Stream #\d+:\d+[^\n]*?: Audio: ([^\n]+)/);
  if (aline) {
    out.hasAudio = true;
    out.audioCodec = String(aline[1].split(/[\s,]/)[0] || '');
    const sr = aline[1].match(/(\d+)\s*Hz/);
    if (sr) out.sampleRate = parseInt(sr[1], 10);
    if (/mono/i.test(aline[1])) out.channels = 1;
    else if (/stereo/i.test(aline[1])) out.channels = 2;
    else {
      const ch = aline[1].match(/(\d+)\s*channels/i);
      if (ch) out.channels = parseInt(ch[1], 10);
    }
  }
  if (!dm && !vline && !aline) return { ok: false, error: '无法识别媒体信息' };
  return out;
}

function probe(payload) {
  const inputPath = String((payload && payload.inputPath) || '');
  if (!inputPath || !fs.existsSync(inputPath)) return Promise.resolve({ ok: false, error: '文件不存在' });
  const ff = resolveFfmpeg();
  if (!ff) return Promise.resolve({ ok: false, needFfmpeg: true });
  return new Promise((resolve) => {
    let err = '';
    let done = false;
    const finish = (r) => { if (done) return; done = true; resolve(r); };
    try {
      const p = spawn(ff, ['-hide_banner', '-i', inputPath], { windowsHide: true });
      p.stderr.on('data', (d) => { err += d.toString('utf8'); if (err.length > 30000) err = err.slice(-30000); });
      p.on('error', (e) => finish({ ok: false, error: (e && e.message) || String(e) }));
      p.on('close', () => finish(parseProbeOutput(err)));
      setTimeout(() => { try { p.kill(); } catch (e) {} finish({ ok: false, error: '探测超时' }); }, 15000);
    } catch (e) { finish({ ok: false, error: (e && e.message) || String(e) }); }
  });
}

/* ============ 转换参数 ============ */
const SCALE_EVEN = ['-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2'];

function buildAudioArgs(target, bitrate, audioRate) {
  const br = Math.max(64, Math.min(320, parseInt(bitrate, 10) || 192));
  const args = [];
  if (target === 'mp3') args.push('-vn', '-c:a', 'libmp3lame', '-b:a', br + 'k');
  else if (target === 'wav') args.push('-vn', '-c:a', 'pcm_s16le');
  else if (target === 'flac') args.push('-vn', '-c:a', 'flac');
  else if (target === 'ogg') args.push('-vn', '-c:a', 'libvorbis', '-q:a', '5');
  else if (target === 'opus') args.push('-vn', '-c:a', 'libopus', '-b:a', '128k');
  else if (target === 'm4a') args.push('-vn', '-c:a', 'aac', '-b:a', br + 'k', '-movflags', '+faststart');
  else if (target === 'aac') args.push('-vn', '-c:a', 'aac', '-b:a', br + 'k', '-f', 'adts');
  else return null;
  const rate = parseInt(audioRate, 10) || 0;
  if (target === 'opus') return args;
  if (rate === 44100 || rate === 48000) args.push('-ar', String(rate));
  return args;
}

function buildVideoArgs(target) {
  const x264 = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-pix_fmt', 'yuv420p'];
  if (target === 'mp4') return SCALE_EVEN.concat(x264, ['-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart']);
  if (target === 'mkv') return SCALE_EVEN.concat(x264, ['-c:a', 'aac', '-b:a', '192k']);
  if (target === 'mov') return SCALE_EVEN.concat(x264, ['-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart']);
  if (target === 'webm') return ['-c:v', 'libvpx-vp9', '-row-mt', '1', '-crf', '32', '-b:v', '0', '-deadline', 'good', '-cpu-used', '2', '-c:a', 'libopus', '-b:a', '128k'];
  if (target === 'avi') return ['-c:v', 'mpeg4', '-q:v', '5', '-c:a', 'libmp3lame', '-b:a', '192k'];
  if (target === 'flv') return SCALE_EVEN.concat(['-c:v', 'libx264', '-preset', 'fast', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-ar', '44100']);
  if (target === 'ts') return SCALE_EVEN.concat(x264, ['-c:a', 'aac', '-b:a', '192k']);
  return null;
}

function buildTargetArgs(category, target, payload) {
  const audioArgs = buildAudioArgs(target, payload.audioBitrate, payload.audioRate);
  if (category === 'video') {
    const va = buildVideoArgs(target);
    if (va) return va;
    if (audioArgs) return audioArgs;
    return null;
  }
  if (category === 'audio') return audioArgs;
  return null;
}

function uniqueOutputPath(dir, fileName) {
  const raw = String(fileName || 'output').replace(/[\\/:*?"<>|]/g, '_').trim() || 'output';
  const ext = path.extname(raw);
  const stem = ext ? raw.slice(0, -ext.length) : raw;
  let finalName = raw;
  let finalPath = path.join(dir, finalName);
  let n = 1;
  while (fs.existsSync(finalPath)) {
    finalName = stem + ' (' + n + ')' + ext;
    finalPath = path.join(dir, finalName);
    n++;
    if (n > 9999) break;
  }
  return finalPath;
}

function pickErrorLine(stderr, code) {
  const lines = String(stderr || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const keys = [/error/i, /invalid/i, /unknown encoder/i, /unknown format/i, /no such file/i, /does not contain any stream/i, /conversion failed/i, /not supported/i, /unsupported/i];
  for (let i = lines.length - 1; i >= 0; i--) {
    if (keys.some((re) => re.test(lines[i])) && !/^frame=|^size=|^video:|^Stream #/i.test(lines[i]) && !/^Conversion failed!?$/i.test(lines[i])) {
      return lines[i].slice(0, 300);
    }
  }
  const tail = lines.filter((l) => !/^(frame=|size=|video:|audio:|subtitle:|Stream #|Input #|Output #|Metadata:|Duration:|major_brand|minor_version|compatible_brands|encoder|handler_name|vendor_id)/i.test(l));
  return (tail[tail.length - 1] || lines[lines.length - 1] || ('ffmpeg 退出码 ' + code)).slice(0, 300);
}

async function convertMedia(payload, opts) {
  opts = opts || {};
  payload = payload || {};
  const inputPath = String(payload.inputPath || '');
  const category = String(payload.category || 'audio');
  const target = String(payload.target || '').toLowerCase();
  const jobId = payload.jobId || '';
  const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : function () {};
  if (!inputPath || !fs.existsSync(inputPath)) return { ok: false, error: '文件不存在' };
  const args = buildTargetArgs(category, target, payload);
  if (!args) return { ok: false, error: '不支持的转换目标：' + target };
  const ff = resolveFfmpeg();
  if (!ff) return { ok: false, needFfmpeg: true, error: '未找到 ffmpeg' };

  const srcName = String(payload.name || path.basename(inputPath));
  const srcExt = path.extname(srcName);
  const base = srcExt ? srcName.slice(0, -srcExt.length) : srcName;
  const outFileName = base + '.' + target;
  const outExt = '.' + target;

  let outDir = '';
  if (payload.mode === 'custom' && payload.dir) outDir = String(payload.dir);
  else if (payload.mode === 'downloads') outDir = opts.downloadsDir || os.homedir();
  else if (fs.existsSync(inputPath)) outDir = path.dirname(inputPath);
  if (!outDir) outDir = path.dirname(inputPath);
  let outputPath = '';
  if (payload.saveAs) {
    const cleanName = outFileName.replace(/[\\/:*?"<>|]/g, '_').trim() || ('output' + outExt);
    const defaultPath = path.join(outDir, cleanName);
    const chosen = await opts.showSaveDialog(defaultPath);
    if (!chosen) return { ok: false, canceled: true };
    outputPath = chosen;
    const cdir = path.dirname(outputPath);
    try { if (!fs.existsSync(cdir)) fs.mkdirSync(cdir, { recursive: true }); } catch (e) {}
  } else {
    try { if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true }); } catch (e) {}
    outputPath = uniqueOutputPath(outDir, outFileName);
  }

  let duration = 0;
  try {
    const pv = await probe({ inputPath: inputPath });
    if (pv && pv.ok) duration = pv.duration || 0;
  } catch (e) {}
  if (payload.duration) duration = Number(payload.duration) || duration;

  const fullArgs = ['-hide_banner', '-y', '-nostdin', '-progress', 'pipe:1', '-nostats', '-i', inputPath].concat(args, [outputPath]);
  return new Promise((resolve) => {
    let stderr = '';
    let done = false;
    let lastPct = -1;
    const finish = (r) => {
      if (done) return;
      done = true;
      if (!r.ok && outputPath) { try { if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath); } catch (e) {} }
      resolve(r);
    };
    let p;
    try {
      p = spawn(ff, fullArgs, { windowsHide: true });
    } catch (e) {
      return finish({ ok: false, error: '无法启动 ffmpeg：' + ((e && e.message) || String(e)) });
    }
    if (jobId) activeJobs.set(String(jobId), p);
    let buf = '';
    p.stdout.on('data', (d) => {
      buf += d.toString('utf8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const line of lines) {
        const m = line.match(/^out_time_(?:us|ms)=(\d+)/);
        if (m && duration > 0) {
          const sec = parseInt(m[1], 10) / 1000000;
          const pct = Math.max(0, Math.min(99, Math.round((sec / duration) * 100)));
          if (pct !== lastPct) { lastPct = pct; try { onProgress({ jobId: jobId, percent: pct }); } catch (e) {} }
        }
      }
    });
    p.stderr.on('data', (d) => {
      stderr += d.toString('utf8');
      if (stderr.length > 24000) stderr = stderr.slice(-24000);
    });
    p.on('error', (e) => finish({ ok: false, error: '无法启动 ffmpeg：' + ((e && e.message) || String(e)) }));
    p.on('close', (code) => {
      if (jobId && activeJobs.get(String(jobId)) === p) activeJobs.delete(String(jobId));
      if (code !== 0) return finish({ ok: false, error: '转换失败：' + pickErrorLine(stderr, code) });
      try {
        if (!fs.existsSync(outputPath)) return finish({ ok: false, error: '转换失败：未生成输出文件' });
        const st = fs.statSync(outputPath);
        if (!st.size) return finish({ ok: false, error: '转换失败：输出文件为空' });
        try { onProgress({ jobId: jobId, percent: 100 }); } catch (e) {}
        finish({ ok: true, path: outputPath, dir: path.dirname(outputPath), name: path.basename(outputPath), size: st.size });
      } catch (e) {
        finish({ ok: false, error: '读取输出文件失败：' + ((e && e.message) || String(e)) });
      }
    });
  });
}

function cancelMedia(jobId) {
  const p = activeJobs.get(String(jobId || ''));
  if (!p) return false;
  activeJobs.delete(String(jobId || ''));
  try { p.kill('SIGKILL'); } catch (e) { try { p.kill(); } catch (e2) {} }
  return true;
}

module.exports = {
  resolveFfmpeg,
  downloadFfmpeg,
  probe,
  convertMedia,
  cancelMedia,
  parseProbeOutput
};
