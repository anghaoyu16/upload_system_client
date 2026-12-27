/*
 * 录制编码管线（主进程）：原始 BGRA 帧 -> ffmpeg -> H.264 MP4 + 预览 MJPEG。
 * 渲染进程只接收缩小后的预览 JPEG，不参与合成/视频编码。
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

function createRecordEncoder(opts) {
  opts = opts || {};
  const onPreview = typeof opts.onPreview === 'function' ? opts.onPreview : function () {};
  const getFfmpeg = typeof opts.getFfmpeg === 'function' ? opts.getFfmpeg : function () { return Promise.resolve(''); };

  let latest = null;
  let preview = null;
  let rec = null;
  let previewTimer = null;
  let stopping = false;

  function parseMjpeg(state, chunk) {
    try {
      state.buf = state.buf && state.buf.length ? Buffer.concat([state.buf, chunk]) : chunk;
      let guard = 0;
      while (state.buf.length >= 4 && guard++ < 20) {
        let s = state.buf.indexOf(Buffer.from([0xff, 0xd8]));
        if (s < 0) { state.buf = state.buf.subarray(Math.max(0, state.buf.length - 2)); return; }
        if (s > 0) state.buf = state.buf.subarray(s);
        const e = state.buf.indexOf(Buffer.from([0xff, 0xd9]), 2);
        if (e < 0) { if (state.buf.length > 4 * 1024 * 1024) state.buf = Buffer.alloc(0); return; }
        const jpg = Buffer.from(state.buf.subarray(0, e + 2));
        state.buf = state.buf.subarray(e + 2);
        try { onPreview(jpg); } catch (err) {}
      }
      if (state.buf.length > 16 * 1024 * 1024) state.buf = Buffer.alloc(0);
    } catch (e) {}
  }

  function killProc(p) {
    try { if (p && p.stdin && !p.stdin.destroyed) p.stdin.end(); } catch (e) {}
    try { if (p && p.exitCode == null && !p.killed) p.kill(); } catch (e) {}
  }

  function stopPreview() {
    if (preview) {
      const p = preview.proc;
      preview = null;
      killProc(p);
    }
  }

  function ensurePreview(w, h, ff) {
    stopPreview();
    try {
      const args = ['-hide_banner', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', w + 'x' + h, '-framerate', '10', '-i', 'pipe:0',
        '-vf', 'scale=640:-2', '-c:v', 'mjpeg', '-q:v', '5', '-f', 'mjpeg', 'pipe:1'];
      const proc = spawn(ff, args, { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
      const st = { buf: Buffer.alloc(0) };
      preview = { proc: proc, w: w, h: h };
      proc.stdout.on('data', function (c) { parseMjpeg(st, c); });
      proc.stdin.on('error', function () {});
      proc.on('error', function () {});
      proc.on('exit', function () { if (preview && preview.proc === proc) preview = null; });
    } catch (e) { preview = null; }
  }

  function startPreviewTimer() {
    if (previewTimer) return;
    previewTimer = setInterval(function () {
      if (rec || !preview || !latest || !latest.dirty) return;
      const p = preview.proc;
      if (!p || p.exitCode != null) return;
      if (p.stdin.writableLength > 16 * 1024 * 1024) return;
      latest.dirty = false;
      try { p.stdin.write(latest.data); } catch (e) {}
    }, 100);
  }

  let cachedFfmpeg = '';

  function feed(w, h, data) {
    try {
      if (!data || !w || !h || data.length !== w * h * 4) return;
      latest = { w: w, h: h, data: Buffer.isBuffer(data) ? data : Buffer.from(data), dirty: true };
      if (!rec) {
        if (!cachedFfmpeg) return;
        if (!preview || preview.w !== w || preview.h !== h) ensurePreview(w, h, cachedFfmpeg);
        startPreviewTimer();
        return;
      }
      if (rec.paused || rec.closing || rec.waitDrain) return;
      if (w !== rec.w || h !== rec.h) return;
      const p = rec.proc;
      if (!p || p.exitCode != null) return;
      const ok = p.stdin.write(latest.data);
      if (ok === false) rec.waitDrain = true;
    } catch (e) {}
  }

  async function startRecording(payload) {
    payload = payload || {};
    if (rec) return { ok: false, error: '当前已有录制在进行' };
    if (!latest) return { ok: false, error: '尚无捕获画面，请稍后重试' };
    const ff = await getFfmpeg();
    if (!ff) return { ok: false, error: '未找到 ffmpeg（请检查转换工具中的 ffmpeg 下载）' };
    cachedFfmpeg = ff;
    stopPreview();
    const w = latest.w;
    const h = latest.h;
    const fps = Number(payload.fps) === 30 ? 30 : 60;
    let crf = Number(payload.crf);
    if (!(crf >= 10 && crf <= 34)) crf = 16;
    let maxBitrate = Number(payload.maxBitrate);
    if (!(maxBitrate >= 4 && maxBitrate <= 60)) maxBitrate = 30;
    const dir = String(payload.dir || '');
    const base = String(payload.base || '录屏');
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
    const videoTmp = path.join(dir, base + '.video.mp4');
    const finalPath = path.join(dir, base + '.mp4');
    try { if (fs.existsSync(videoTmp)) fs.unlinkSync(videoTmp); } catch (e) {}
    try { if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath); } catch (e) {}

    const args = ['-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', w + 'x' + h, '-framerate', String(fps), '-use_wallclock_as_timestamps', '1', '-i', 'pipe:0',
      // 编码尺寸强制取偶数（libx264 yuv420p 不支持奇数宽高，窗口尺寸经常是奇数）
      '-filter_complex', '[0:v]split=2[v0][p0];[p0]fps=10,scale=640:-2[pv];[v0]scale=trunc(iw/2)*2:trunc(ih/2)*2[v]',
      '-map', '[v]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf), '-maxrate', maxBitrate + 'M', '-bufsize', (maxBitrate * 2) + 'M', '-pix_fmt', 'yuv420p', '-r', String(fps), '-fps_mode', 'cfr', '-an', '-movflags', '+faststart', videoTmp,
      '-map', '[pv]', '-c:v', 'mjpeg', '-q:v', '5', '-f', 'mjpeg', 'pipe:1'];
    let proc = null;
    try {
      proc = spawn(ff, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    } catch (e) {
      return { ok: false, error: '启动 ffmpeg 失败：' + ((e && e.message) || e) };
    }
    let errTail = '';
    proc.stderr.on('data', function (c) {
      try {
        errTail += c.toString('utf8');
        if (errTail.length > 4000) errTail = errTail.slice(-4000);
      } catch (e) {}
    });
    const st = { buf: Buffer.alloc(0) };
    const exitPromise = new Promise(function (resolve) {
      proc.on('exit', function (code) { resolve(code); });
      proc.on('error', function (err) { resolve(-1); });
    });
    proc.stdout.on('data', function (c) { parseMjpeg(st, c); });
    proc.stdin.on('error', function () {});
      const r = {
      proc: proc, w: w, h: h, fps: fps, crf: crf, maxBitrate: maxBitrate, dir: dir, base: base,
      videoTmp: videoTmp, finalPath: finalPath,
      waitDrain: false, paused: false, closing: false,
      exitPromise: exitPromise, startedAt: Date.now(),
      errTail: function () { return errTail.trim().slice(-600); }
    };
    proc.stdin.on('drain', function () { if (rec === r) r.waitDrain = false; });
    rec = r;
    try {
      const ok = proc.stdin.write(latest.data);
      if (ok === false) r.waitDrain = true;
    } catch (e) {}
    return { ok: true, startedAt: r.startedAt, w: w, h: h, fps: fps, crf: crf, maxBitrate: maxBitrate };
  }

  function setPaused(paused) {
    if (rec) rec.paused = !!paused;
    return { ok: true };
  }

  async function runMux(ff, args, finalPath) {
    return new Promise(function (resolve) {
      let done = false;
      const fin = function (ok) { if (done) return; done = true; resolve(ok); };
      try {
        const p = spawn(ff, args, { stdio: ['ignore', 'ignore', 'ignore'], windowsHide: true });
        const tm = setTimeout(function () { try { p.kill(); } catch (e) {} fin(false); }, 180000);
        p.on('exit', function (code) { clearTimeout(tm); fin(code === 0 && fs.existsSync(finalPath)); });
        p.on('error', function () { clearTimeout(tm); fin(false); });
      } catch (e) { fin(false); }
    });
  }

  async function stopRecording(payload) {
    payload = payload || {};
    const r = rec;
    if (!r) return { ok: false, error: '当前没有正在进行的录制' };
    rec = null;
    r.closing = true;
    try { r.proc.stdin.end(); } catch (e) {}
    const ff = cachedFfmpeg || await getFfmpeg();
    let code = -1;
    try {
      code = await Promise.race([r.exitPromise, new Promise(function (res) { setTimeout(function () { res(-2); }, 20000); })]);
    } catch (e) {}
    if (code === -2) { try { r.proc.kill(); } catch (e) {} }
    let size = 0;
    try { size = fs.statSync(r.videoTmp).size; } catch (e) {}
    if (!size) {
      try { if (fs.existsSync(r.videoTmp)) fs.unlinkSync(r.videoTmp); } catch (e) {}
      var detail = r.errTail ? r.errTail() : '';
      return { ok: false, error: '录制视频为空（code=' + code + '）' + (detail ? '：' + detail : '') };
    }
    const audio = Array.isArray(payload.audio) ? payload.audio.filter(function (a) { return a && a.file && fs.existsSync(a.file); }) : [];
    const videoStartAt = Number(payload.videoStartAt) || r.startedAt || Date.now();
    let muxed = false;
    if (audio.length && ff) {
      const muxArgs = ['-hide_banner', '-loglevel', 'error', '-y', '-i', r.videoTmp];
      const inputIndex = [];
      for (let i = 0; i < audio.length; i++) {
        const item = audio[i];
        const offset = (Number(item.startAt) - videoStartAt) / 1000;
        if (offset > 0.02) muxArgs.push('-itsoffset', offset.toFixed(3));
        else if (offset < -0.02) muxArgs.push('-ss', Math.abs(offset).toFixed(3));
        muxArgs.push('-i', item.file);
        inputIndex.push(i + 1);
      }
      if (inputIndex.length === 1) {
        muxArgs.push('-map', '0:v:0', '-map', inputIndex[0] + ':a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', r.finalPath);
      } else {
        const fc = inputIndex.map(function (idx) { return '[' + idx + ':a:0]'; }).join('') + 'amix=inputs=' + inputIndex.length + ':duration=longest:normalize=0[aout]';
        muxArgs.push('-filter_complex', fc, '-map', '0:v:0', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', r.finalPath);
      }
      muxed = await runMux(ff, muxArgs, r.finalPath);
    }
    if (!muxed) {
      try {
        if (audio.length) try { if (fs.existsSync(r.finalPath)) fs.unlinkSync(r.finalPath); } catch (e) {}
        fs.renameSync(r.videoTmp, r.finalPath);
      } catch (e) {
        return { ok: false, error: '保存 MP4 失败：' + ((e && e.message) || e) };
      }
    } else {
      try { if (fs.existsSync(r.videoTmp)) fs.unlinkSync(r.videoTmp); } catch (e) {}
    }
    let finalSize = 0;
    try { finalSize = fs.statSync(r.finalPath).size; } catch (e) {}
    if (!finalSize) return { ok: false, error: '生成的 MP4 为空' };
    return {
      ok: true, path: r.finalPath, name: path.basename(r.finalPath), dir: r.dir, size: finalSize,
      warning: (audio.length && !muxed) ? '音频合并失败，仅保留画面' : ''
    };
  }

  function cancelRecording() {
    if (!rec) return { ok: true };
    const r = rec;
    rec = null;
    r.closing = true;
    killProc(r.proc);
    setTimeout(function () {
      try { if (fs.existsSync(r.videoTmp)) fs.unlinkSync(r.videoTmp); } catch (e) {}
      try { if (fs.existsSync(r.finalPath)) fs.unlinkSync(r.finalPath); } catch (e) {}
    }, 600);
    return { ok: true };
  }

  function reset() {
    stopPreview();
    if (previewTimer) { clearInterval(previewTimer); previewTimer = null; }
    latest = null;
    cachedFfmpeg = '';
  }

  function getPreview() { return preview; }
  function setFfmpeg(p) { if (p) cachedFfmpeg = p; }

  return { feed, startRecording, stopRecording, cancelRecording, setPaused, reset, stopPreview, setFfmpeg, getPreview, getRecording: function () { return rec; } };
}

module.exports = { createRecordEncoder };
