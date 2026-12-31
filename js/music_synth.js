/* 音乐合成器 - 多轨时间轴 + Web Audio 合成 + 导出 */
(function () {
  'use strict';
  var STORE = 'musicSynthProjectV1';
  var DRAFT = 'musicSynthDraftV1';
  var NOTES = ['C', 'C#/Db', 'D', 'D#/Eb', 'E', 'F', 'F#/Gb', 'G', 'G#/Ab', 'A', 'A#/Bb', 'B'];
  var OSC_TYPES = ['sine', 'triangle', 'square', 'sawtooth'];
  var FILTER_TYPES = ['lowpass', 'highpass', 'bandpass', 'notch', 'allpass', 'peaking', 'lowshelf', 'highshelf'];
  var SNAP_DIV = { bar: 1, half: 0.5, quarter: 0.25, eighth: 0.125, off: 0 };
  var SNAP_LABEL = { bar: '1 拍', half: '半拍', quarter: '1/4 拍', eighth: '1/8 拍', off: '关闭' };

  var proj = null;
  var savedJson = '';
  var selId = null;
  var curTrackId = null;
  var pxPerSec = 70;
  var copied = null;
  var nextId = 1;
  var draftTimer = null;

  // 实时播放
  var live = { ctx: null, playing: false, master: null, nodes: [], sched: 0, iter: 0, startAt: 0, loopLen: 0, totalIters: 1, raf: 0 };
  var dragState = null;

  function el(id) { return document.getElementById(id); }
  function api() { return window.electronAPI || {}; }
  function pageEl() { return document.getElementById('ms-page'); }

  function newProj() {
    return {
      format: 'upload-system-music-synth', version: 1,
      bpm: 120, snap: 'quarter', loopMode: 'none', loopCount: 2,
      tracks: [{ id: 't1', name: '音轨 1', mute: false, solo: false, gain: 1 }],
      clips: []
    };
  }
  function defaultPatch(freq) {
    return {
      layers: [{ type: 'triangle', frequency: freq || 440, detune: 0, semitone: 0, gain: 0.8 }],
      envelope: { attack: 0.01, decay: 0.15, sustain: 0.5, release: 0.25 },
      filter: { type: 'lowpass', frequency: 5000, Q: 0.7 },
      vibrato: { enabled: false, rate: 5, depth: 10 },
      delay: { time: 0.25, feedback: 0.25, wet: 0 },
      masterGain: 0.85
    };
  }
  function noteFreq(semi, oct) { return 440 * Math.pow(2, (12 * (oct + 1) + semi - 69) / 12); }
  function fmtSec(t) { return (Math.round(t * 100) / 100).toString(); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  function stateObj() {
    return { format: 'upload-system-music-synth', version: 1, bpm: proj.bpm, snap: proj.snap, loopMode: proj.loopMode, loopCount: proj.loopCount, tracks: proj.tracks, clips: proj.clips };
  }
  function serialize() { return JSON.stringify(stateObj()); }
  function isDirty() { return serialize() !== savedJson; }
  function afterChange(structural) {
    try { localStorage.setItem(DRAFT, serialize()); } catch (e) {}
    if (structural) { if (pageEl()) { renderTimeline(); renderPanel(); updateInfo(); } }
    else { if (pageEl()) updateInfo(); }
    updateDirtyHint();
  }
  function updateDirtyHint() {
    var d = el('ms-dirty'); if (!d) return;
    d.textContent = isDirty() ? '● 未保存' : '';
    d.className = 'ms-dirty' + (isDirty() ? ' on' : '');
  }

  function sanitizeProj(o) {
    if (!o || typeof o !== 'object') return newProj();
    var p = newProj();
    p.bpm = Math.max(30, Math.min(300, Number(o.bpm) || 120));
    p.snap = SNAP_DIV[o.snap] !== undefined ? o.snap : 'quarter';
    p.loopMode = (o.loopMode === 'count' || o.loopMode === 'infinite') ? o.loopMode : 'none';
    p.loopCount = Math.max(1, Math.min(999, parseInt(o.loopCount, 10) || 2));
    if (Array.isArray(o.tracks) && o.tracks.length) p.tracks = o.tracks.map(function (t, i) {
      return { id: String(t.id || ('t' + (i + 1))), name: String(t.name || ('音轨 ' + (i + 1))), mute: !!t.mute, solo: !!t.solo, gain: t.gain == null ? 1 : Math.max(0, Math.min(2, Number(t.gain) || 0)) };
    });
    if (Array.isArray(o.clips)) p.clips = o.clips.filter(function (c) { return c && c.trackId && p.tracks.some(function (t) { return t.id === c.trackId; }); }).map(function (c, i) {
      var dp = defaultPatch(440); var cp = c.patch || {};
      var patch = {
        layers: Array.isArray(cp.layers) && cp.layers.length ? cp.layers.map(function (L) {
          return { type: OSC_TYPES.indexOf(L.type) >= 0 ? L.type : 'triangle', frequency: Math.max(1, Number(L.frequency) || 440), detune: Number(L.detune) || 0, semitone: Number(L.semitone) || 0, gain: L.gain == null ? 0.8 : Number(L.gain) };
        }) : dp.layers,
        envelope: Object.assign({}, dp.envelope, cp.envelope || {}),
        filter: Object.assign({}, dp.filter, cp.filter || {}),
        vibrato: Object.assign({}, dp.vibrato, cp.vibrato || {}),
        delay: Object.assign({}, dp.delay, cp.delay || {}),
        masterGain: cp.masterGain == null ? 0.85 : Number(cp.masterGain)
      };
      return { id: String(c.id || ('c' + (i + 1))), trackId: String(c.trackId), start: Math.max(0, Number(c.start) || 0), duration: Math.max(0.02, Number(c.duration) || 0.5), note: String(c.note || 'A4'), patch: patch };
    });
    var mx = 0;
    p.tracks.forEach(function (t) { mx = Math.max(mx, parseInt(String(t.id).replace(/\D+/g, ''), 10) || 0); });
    p.clips.forEach(function (c) { mx = Math.max(mx, parseInt(String(c.id).replace(/\D+/g, ''), 10) || 0); });
    nextId = mx + 1;
    return p;
  }

  function loadState() {
    var raw = null;
    try { raw = localStorage.getItem(DRAFT) || localStorage.getItem(STORE); } catch (e) {}
    if (raw) { try { proj = sanitizeProj(JSON.parse(raw)); } catch (e) { proj = newProj(); } }
    else { proj = newProj(); }
    try { var sv = localStorage.getItem(STORE); savedJson = sv || serialize(); } catch (e) { savedJson = serialize(); }
    curTrackId = proj.tracks.length ? proj.tracks[0].id : null;
    selId = null;
  }

  function loopLen() {
    var end = 0;
    proj.clips.forEach(function (c) { end = Math.max(end, (Number(c.start) || 0) + (Number(c.duration) || 0)); });
    return Math.max(0.25, end);
  }
  function totalViewSec() { return Math.max(8, loopLen() + 4); }
  function beatSec() { return 60 / proj.bpm; }
  function snapSec(t) {
    var d = SNAP_DIV[proj.snap];
    if (!d) return Math.max(0, t);
    var g = beatSec() * d;
    return Math.max(0, Math.round(t / g) * g);
  }
  function clipTail(clip) {
    var m = 0.1;
    try { m = Math.max(0.02, Number(clip.patch.envelope.release) || 0.2) + 0.1; } catch (e) {}
    return m;
  }
  function clipName(clip) { return clip.note || '音效'; }

  /* ================= Web Audio 合成 ================= */
  function buildClip(ctx, clip, t0, dest) {
    var p = clip.patch || defaultPatch(440);
    var dur = Math.max(0.02, Number(clip.duration) || 0.5);
    var env0 = p.envelope || {};
    var a = Math.max(0.001, env0.attack == null ? 0.01 : Number(env0.attack));
    var d = Math.max(0, env0.decay == null ? 0.1 : Number(env0.decay));
    var sus = Math.max(0, Math.min(1, env0.sustain == null ? 0.5 : Number(env0.sustain)));
    var r = Math.max(0.01, env0.release == null ? 0.2 : Number(env0.release));
    var total = Math.max(dur, a) + r + 0.06;
    var envG = ctx.createGain();
    try {
      var g = envG.gain;
      g.setValueAtTime(0.0001, t0);
      g.linearRampToValueAtTime(1, t0 + a);
      var decEnd = Math.min(t0 + dur, t0 + a + d);
      g.linearRampToValueAtTime(sus, decEnd);
      g.setValueAtTime(sus, Math.max(decEnd, t0 + dur));
      g.linearRampToValueAtTime(0.0001, t0 + dur + r);
    } catch (e) {}
    var f = p.filter || {};
    var filt = ctx.createBiquadFilter();
    filt.type = FILTER_TYPES.indexOf(f.type) >= 0 ? f.type : 'lowpass';
    filt.frequency.value = Math.max(20, Number(f.frequency) || 5000);
    filt.Q.value = Math.max(0.0001, Number(f.Q) || 0.7);
    envG.connect(filt);
    var sum = ctx.createGain();
    filt.connect(sum);
    var dl = p.delay || {};
    var wet = Math.max(0, Math.min(1, Number(dl.wet) || 0));
    if (wet > 0.001) {
      var dnode = ctx.createDelay(5);
      dnode.delayTime.value = Math.max(0.001, Math.min(5, Number(dl.time) || 0.25));
      var fb = ctx.createGain(); fb.gain.value = Math.max(0, Math.min(0.95, Number(dl.feedback) || 0.25));
      var wg = ctx.createGain(); wg.gain.value = wet;
      filt.connect(dnode); dnode.connect(fb); fb.connect(dnode); dnode.connect(wg); wg.connect(sum);
    }
    var master = ctx.createGain();
    master.gain.value = Math.max(0, Number(p.masterGain == null ? 0.85 : p.masterGain));
    sum.connect(master); master.connect(dest);
    var oscs = [];
    var layers = (p.layers && p.layers.length) ? p.layers : defaultPatch(440).layers;
    var vib = p.vibrato || {};
    var lfo = null, lfoG = null;
    if (vib.enabled && Number(vib.depth) > 0) {
      lfo = ctx.createOscillator();
      lfo.frequency.value = Math.max(0.1, Number(vib.rate) || 5);
      lfoG = ctx.createGain();
      lfoG.gain.value = Math.max(0, Number(vib.depth) || 0);
      lfo.connect(lfoG);
      try { lfo.start(t0); lfo.stop(t0 + total); } catch (e) {}
      oscs.push(lfo);
    }
    for (var i = 0; i < layers.length; i++) {
      var L = layers[i] || {};
      var o = ctx.createOscillator();
      o.type = OSC_TYPES.indexOf(L.type) >= 0 ? L.type : 'triangle';
      o.frequency.value = Math.max(1, Number(L.frequency) || 440);
      o.detune.value = (Number(L.detune) || 0) + (Number(L.semitone) || 0) * 100;
      if (lfoG) lfoG.connect(o.detune);
      var lg = ctx.createGain();
      lg.gain.value = L.gain == null ? 0.8 : Math.max(0, Number(L.gain));
      o.connect(lg); lg.connect(envG);
      try { o.start(t0); o.stop(t0 + total); } catch (e) {}
      oscs.push(o);
    }
    return oscs;
  }

  function scheduleIteration(ctx, t0, dest, arr) {
    var anySolo = proj.tracks.some(function (t) { return t.solo; });
    proj.tracks.forEach(function (t) {
      var tg = ctx.createGain();
      var tgv = (t.mute || (anySolo && !t.solo)) ? 0 : (t.gain == null ? 1 : Number(t.gain));
      tg.gain.value = tgv;
      tg.connect(dest);
      if (arr) arr.push(tg);
      proj.clips.forEach(function (c) {
        if (c.trackId !== t.id) return;
        var oscs = buildClip(ctx, c, t0 + Math.max(0, Number(c.start) || 0), tg);
        if (arr) { for (var k = 0; k < oscs.length; k++) arr.push(oscs[k]); }
      });
    });
  }

  /* ================= 波形绘制 ================= */
  function renderWave(clip, cv) {
    if (!cv) return;
    var key = JSON.stringify([clip.patch, clip.duration]);
    if (cv.__key === key && cv.__peaks) { drawWave(cv, cv.__peaks); return; }
    var Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Ctx) return;
    var sr = 16000;
    var dur = Math.max(0.05, Number(clip.duration) || 0.5);
    var len = Math.max(200, Math.ceil((dur + Math.min(1, clipTail(clip))) * sr));
    try {
      var oc = new Ctx(1, len, sr);
      buildClip(oc, clip, 0, oc.destination);
      oc.startRendering().then(function (buf) {
        var ch = buf.getChannelData(0);
        var cols = Math.max(16, Math.min(200, Math.round(cv.clientWidth || 100)));
        var peaks = new Float32Array(cols);
        var per = ch.length / cols;
        for (var x = 0; x < cols; x++) {
          var s0 = Math.floor(x * per), s1 = Math.min(ch.length, Math.floor((x + 1) * per));
          var step = Math.max(1, Math.floor((s1 - s0) / 40));
          var m = 0;
          for (var s = s0; s < s1; s += step) { var v = Math.abs(ch[s]); if (v > m) m = v; }
          peaks[x] = m;
        }
        cv.__key = key; cv.__peaks = peaks;
        if (cv.isConnected) drawWave(cv, peaks);
        var cur = document.querySelector('.ms-clip[data-clip-id="' + clip.id + '"] canvas.ms-wave');
        if (cur && cur !== cv) drawWave(cur, peaks);
      }).catch(function () {});
    } catch (e) {}
  }
  function drawWave(cv, peaks) {
    var w = cv.clientWidth || 100, h = cv.clientHeight || 34;
    if (!w || !h) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var tw = Math.round(w * dpr), th = Math.round(h * dpr);
    if (cv.width !== tw || cv.height !== th) { cv.width = tw; cv.height = th; }
    var c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    var mid = h / 2;
    var bw = w / peaks.length;
    c.fillStyle = 'rgba(255,255,255,.72)';
    for (var i = 0; i < peaks.length; i++) {
      var v = Math.min(1, peaks[i] * 1.15);
      var bh = Math.max(1.5, v * (h - 4));
      c.fillRect(i * bw + 0.5, mid - bh / 2, Math.max(1, bw - 1), bh);
    }
  }

  /* ================= 页面结构 ================= */
  function buildPage() {
    var page = document.getElementById('page-widgets');
    if (!page) return false;
    page.innerHTML =
      '<div class="widget-view open ms-page" id="ms-page">' +
        '<div class="widget-view-head">' +
          '<span class="back" id="ms-back" title="返回"><i class="fa-solid fa-arrow-left"></i></span>' +
          '<span class="title"><i class="fa-solid fa-music"></i> 音乐合成器</span>' +
        '</div>' +
        '<div class="widget-view-body ms-body">' +
          '<div class="ms-toolbar">' +
            '<button type="button" class="btn btn-primary ms-btn" id="ms-play"><i class="fa-solid fa-play"></i> 播放</button>' +
            '<button type="button" class="btn btn-outline ms-btn" id="ms-stop"><i class="fa-solid fa-stop"></i> 停止</button>' +
            '<span class="ms-sep"></span>' +
            '<label class="ms-lab">BPM <input type="number" id="ms-bpm" min="30" max="300" step="1"></label>' +
            '<label class="ms-lab">吸附 <select id="ms-snap"></select></label>' +
            '<label class="ms-lab">循环 <select id="ms-loop-mode"><option value="none">不循环</option><option value="count">循环 N 次</option><option value="infinite">无限循环</option></select></label>' +
            '<input type="number" id="ms-loop-count" min="1" max="999" step="1" class="ms-num ms-loop-count" title="循环次数">' +
            '<span class="ms-sep"></span>' +
            '<button type="button" class="btn btn-outline ms-btn" id="ms-zoom-out" title="缩小时间轴"><i class="fa-solid fa-magnifying-glass-minus"></i></button>' +
            '<button type="button" class="btn btn-outline ms-btn" id="ms-zoom-in" title="放大时间轴"><i class="fa-solid fa-magnifying-glass-plus"></i></button>' +
            '<span class="ms-sep"></span>' +
            '<select id="ms-export-fmt" class="ms-num"><option value="wav">WAV</option><option value="mp3">MP3</option><option value="ogg">OGG</option><option value="flac">FLAC</option></select>' +
            '<button type="button" class="btn btn-primary ms-btn" id="ms-export"><i class="fa-solid fa-file-export"></i> 导出音频</button>' +
            '<button type="button" class="btn btn-outline ms-btn" id="ms-exp-proj"><i class="fa-solid fa-file-code"></i> 导出工程</button>' +
            '<button type="button" class="btn btn-outline ms-btn" id="ms-imp-proj"><i class="fa-solid fa-file-import"></i> 导入工程</button>' +
            '<button type="button" class="btn btn-outline ms-btn" id="ms-new"><i class="fa-solid fa-plus"></i> 新建工程</button>' +
            '<span class="ms-dirty" id="ms-dirty"></span>' +
          '</div>' +
          '<div class="ms-presets" id="ms-presets">' +
            '<span class="ms-presets-title">音符预设</span>' +
            '<span id="ms-note-btns" class="ms-note-btns"></span>' +
            '<label class="ms-lab">八度 <select id="ms-octave"><option>2</option><option>3</option><option selected>4</option><option>5</option><option>6</option></select></label>' +
            '<span class="ms-tip">点击音符在当前音轨/播放头处添加片段</span>' +
          '</div>' +
          '<div class="ms-timeline-scroll" id="ms-timeline-scroll">' +
            '<div class="ms-timeline-inner" id="ms-timeline-inner">' +
              '<div class="ms-ruler-row"><div class="ms-head-spacer">时间轴</div><div class="ms-ruler" id="ms-ruler"></div></div>' +
              '<div id="ms-rows"></div>' +
              '<div class="ms-add-track-wrap"><button type="button" class="ms-add-track" id="ms-add-track"><i class="fa-solid fa-plus"></i> 添加音轨</button></div>' +
            '</div>' +
          '</div>' +
          '<div class="ms-panel" id="ms-panel"></div>' +
        '</div>' +
      '</div>';
    return true;
  }

  function renderPresets() {
    var box = el('ms-note-btns'); if (!box) return;
    var html = '';
    for (var i = 0; i < NOTES.length; i++) html += '<button type="button" class="ms-note-btn" data-note="' + i + '">' + NOTES[i] + '</button>';
    box.innerHTML = html;
  }

  function renderTimeline() {
    var rows = el('ms-rows'); if (!rows) return;
    var totalSec = totalViewSec();
    var totalPx = Math.ceil(totalSec * pxPerSec);
    var ruler = el('ms-ruler');
    if (ruler) {
      ruler.style.width = totalPx + 'px';
      var beat = beatSec();
      var beatPx = beat * pxPerSec;
      var stepBeats = beatPx >= 42 ? 1 : (beatPx >= 20 ? 2 : 4);
      var beats = Math.max(1, Math.ceil(totalSec / beat));
      var h = '';
      for (var b = 0; b <= beats; b += stepBeats) {
        var sec = b * beat;
        if ((b % (stepBeats * 4)) === 0) h += '<div class="ms-tick major" style="left:' + (sec * pxPerSec) + 'px"><span>' + sec.toFixed(1) + 's</span></div>';
        else h += '<div class="ms-tick" style="left:' + (sec * pxPerSec) + 'px"></div>';
      }
      ruler.innerHTML = h;
      // 播放头
      ruler.innerHTML += '<div class="ms-playhead" id="ms-playhead" style="left:0px"></div>';
    }
    var gridPx = beatSec() * (SNAP_DIV[proj.snap] || 1) * pxPerSec;
    var html = '';
    proj.tracks.forEach(function (t, ti) {
      var clipsHtml = '';
      proj.clips.forEach(function (c) {
        if (c.trackId !== t.id) return;
        var wpx = Math.max(14, c.duration * pxPerSec);
        clipsHtml += '<div class="ms-clip' + (c.id === selId ? ' selected' : '') + '" data-clip-id="' + c.id + '" style="left:' + (c.start * pxPerSec) + 'px;width:' + wpx + 'px">' +
          '<div class="ms-clip-label">' + esc(clipName(c)) + '</div>' +
          '<canvas class="ms-wave"></canvas>' +
          '<i class="ms-clip-rz" title="拖动改时长"></i></div>';
      });
      html += '<div class="ms-track-row" data-track-id="' + t.id + '" data-lane-idx="' + ti + '">' +
        '<div class="ms-track-head' + (t.id === curTrackId ? ' cur' : '') + '" data-track-head="' + t.id + '">' +
          '<span class="ms-track-name">' + esc(t.name) + '</span>' +
          '<span class="ms-track-btns">' +
            '<button type="button" class="ms-tbtn' + (t.mute ? ' on' : '') + '" data-tmute="' + t.id + '" title="静音">M</button>' +
            '<button type="button" class="ms-tbtn' + (t.solo ? ' on' : '') + '" data-tsolo="' + t.id + '" title="独奏">S</button>' +
            '<button type="button" class="ms-tbtn danger" data-tdel="' + t.id + '" title="删除音轨"><i class="fa-solid fa-xmark"></i></button>' +
          '</span>' +
        '</div>' +
        '<div class="ms-lane" data-track-id="' + t.id + '" style="width:' + totalPx + 'px;' + (gridPx > 4 ? ('background-size:' + gridPx + 'px 100%') : '') + '">' + clipsHtml + '</div>' +
      '</div>';
    });
    rows.innerHTML = html;
    // 波形
    proj.clips.forEach(function (c) {
      var cvs = rows.querySelector('.ms-clip[data-clip-id="' + c.id + '"] canvas.ms-wave');
      if (cvs) renderWave(c, cvs);
    });
    updateInfo();
  }

  function updateInfo() {
    var inf = el('ms-info');
    var bpmI = el('ms-bpm'); if (bpmI && document.activeElement !== bpmI) bpmI.value = proj.bpm;
    var snapS = el('ms-snap'); if (snapS) snapS.value = proj.snap;
    var lm = el('ms-loop-mode'); if (lm) lm.value = proj.loopMode;
    var lc = el('ms-loop-count'); if (lc) { lc.value = proj.loopCount; lc.disabled = proj.loopMode !== 'count'; }
    var l = loopLen();
    var pb = el('ms-play'); if (pb) pb.innerHTML = live.playing ? '<i class="fa-solid fa-pause"></i> 暂停' : '<i class="fa-solid fa-play"></i> 播放';
  }

  function selectTrack(tid) {
    curTrackId = tid;
    var rows = el('ms-rows');
    if (rows) {
      var hs = rows.querySelectorAll('.ms-track-head');
      for (var i = 0; i < hs.length; i++) hs[i].classList.toggle('cur', hs[i].getAttribute('data-track-head') === tid);
    }
  }
  function selectClip(id) {
    selId = id;
    var cs = document.querySelectorAll('.ms-clip');
    for (var i = 0; i < cs.length; i++) cs[i].classList.toggle('selected', cs[i].getAttribute('data-clip-id') === id);
    renderPanel();
  }
  function findClip(id) { for (var i = 0; i < proj.clips.length; i++) if (proj.clips[i].id === id) return proj.clips[i]; return null; }
  function findTrack(id) { for (var i = 0; i < proj.tracks.length; i++) if (proj.tracks[i].id === id) return proj.tracks[i]; return null; }

  /* ================= 属性面板 ================= */
  function numRow(label, path, val, step, min, max) {
    return '<label class="ms-field"><span>' + label + '</span><input type="number" data-path="' + path + '" value="' + esc(val) + '" step="' + (step || 0.01) + '"' + (min != null ? ' min="' + min + '"' : '') + (max != null ? ' max="' + max + '"' : '') + '></label>';
  }
  function renderPanel() {
    var panel = el('ms-panel'); if (!panel) return;
    var clip = findClip(selId);
    if (!clip) {
      panel.innerHTML = '<div class="ms-panel-empty">在时间轴中点击一个片段，可在此编辑它的 Web Audio 参数（振荡器/包络/滤波/延迟等）</div>';
      return;
    }
    var p = clip.patch, env = p.envelope, f = p.filter, v = p.vibrato, dl = p.delay;
    var layers = '';
    p.layers.forEach(function (L, i) {
      var ts = '';
      OSC_TYPES.forEach(function (ot) { ts += '<option value="' + ot + '"' + (ot === L.type ? ' selected' : '') + '>' + ot + '</option>'; });
      layers += '<div class="ms-layer" data-li="' + i + '">' +
        '<span class="ms-layer-idx">#' + (i + 1) + '</span>' +
        '<select data-layer="' + i + '" data-k="type" title="OscillatorNode.type">' + ts + '</select>' +
        '<input type="number" step="1" data-layer="' + i + '" data-k="frequency" title="frequency (Hz)" value="' + L.frequency + '">' +
        '<input type="number" step="1" data-layer="' + i + '" data-k="semitone" title="半音偏移" value="' + L.semitone + '">' +
        '<input type="number" step="1" data-layer="' + i + '" data-k="detune" title="detune (cents)" value="' + L.detune + '">' +
        '<input type="number" step="0.05" data-layer="' + i + '" data-k="gain" title="层增益" value="' + L.gain + '">' +
        '<button type="button" class="ms-mini danger" data-rm-layer="' + i + '" title="删除该层">×</button>' +
      '</div>';
    });
    var fts = '';
    FILTER_TYPES.forEach(function (ft) { fts += '<option value="' + ft + '"' + (ft === f.type ? ' selected' : '') + '>' + ft + '</option>'; });
    panel.innerHTML =
      '<div class="ms-panel-head">' +
        '<b><i class="fa-solid fa-sliders"></i> ' + esc(clipName(clip)) + ' · 片段参数</b>' +
        '<span class="ms-ph-note">' + clip.start.toFixed(2) + 's – ' + (clip.start + clip.duration).toFixed(2) + 's</span>' +
        '<span class="ms-ph-btns">' +
          '<button type="button" class="btn btn-outline btn-sm" id="ms-dup-clip"><i class="fa-solid fa-copy"></i> 复制片段</button>' +
          '<button type="button" class="btn btn-outline btn-sm" id="ms-del-clip"><i class="fa-solid fa-trash"></i> 删除片段</button>' +
        '</span>' +
      '</div>' +
      '<div class="ms-pgrid">' +
        numRow('开始 (s)', 'clip.start', clip.start.toFixed(3), 0.01, 0) +
        numRow('时长 (s)', 'clip.duration', clip.duration.toFixed(3), 0.01, 0.02) +
        numRow('主增益 GainNode', 'patch.masterGain', p.masterGain, 0.05, 0, 2) +
        numRow('起音 attack (s)', 'patch.envelope.attack', env.attack, 0.005, 0.001) +
        numRow('衰减 decay (s)', 'patch.envelope.decay', env.decay, 0.01, 0) +
        numRow('延音 sustain', 'patch.envelope.sustain', env.sustain, 0.05, 0, 1) +
        numRow('释放 release (s)', 'patch.envelope.release', env.release, 0.01, 0.01) +
        '<label class="ms-field"><span>BiquadFilter.type</span><select data-path="patch.filter.type">' + fts + '</select></label>' +
        numRow('滤波 frequency (Hz)', 'patch.filter.frequency', f.frequency, 10, 20, 20000) +
        numRow('滤波 Q', 'patch.filter.Q', f.Q, 0.1, 0.0001, 30) +
        '<label class="ms-field ms-field-chk"><span>颤音 vibrato</span><input type="checkbox" data-path="patch.vibrato.enabled"' + (v.enabled ? ' checked' : '') + '></label>' +
        numRow('LFO 速率 Hz', 'patch.vibrato.rate', v.rate, 0.1, 0.1, 50) +
        numRow('LFO 深度 cents', 'patch.vibrato.depth', v.depth, 1, 0, 200) +
        numRow('延迟 time (s)', 'patch.delay.time', dl.time, 0.01, 0.001, 5) +
        numRow('延迟反馈 feedback', 'patch.delay.feedback', dl.feedback, 0.05, 0, 0.95) +
        numRow('延迟湿声 wet', 'patch.delay.wet', dl.wet, 0.05, 0, 1) +
      '</div>' +
      '<div class="ms-layers">' +
        '<div class="ms-layers-head"><b>OscillatorNode 音色层</b><span>type · frequency · semitone · detune · gain</span><button type="button" class="ms-mini add" id="ms-add-layer">+ 添加层</button></div>' +
        layers +
      '</div>' +
      '<details class="ms-json"><summary>高级：Web Audio JSON 数据（可直接编辑）</summary>' +
        '<textarea id="ms-json-ta" spellcheck="false"></textarea>' +
        '<button type="button" class="btn btn-primary btn-sm" id="ms-json-apply">应用 JSON</button>' +
      '</details>';
    var ta = el('ms-json-ta');
    if (ta) ta.value = JSON.stringify(clip.patch, null, 2);
  }

  function getPath(obj, path) {
    var parts = path.split('.');
    if (!obj || parts[0] === 'clip') return obj ? obj[parts[1]] : 0;
    if (parts[0] === 'patch') parts.shift();
    var cur = obj;
    for (var i = 0; i < parts.length; i++) { if (cur == null) return undefined; cur = cur[parts[i]]; }
    return cur;
  }
  function setPath(clip, path, val) {
    if (path.indexOf('clip.') === 0) {
      var key = path.slice(5);
      if (key === 'start') clip.start = Math.max(0, Number(val) || 0);
      else if (key === 'duration') clip.duration = Math.max(0.02, Number(val) || 0.5);
      return;
    }
    var parts = path.split('.');
    if (parts[0] === 'patch') parts.shift();
    var cur = clip.patch;
    for (var i = 0; i < parts.length - 1; i++) { if (cur[parts[i]] == null) cur[parts[i]] = {}; cur = cur[parts[i]]; }
    var last = parts[parts.length - 1];
    if (typeof cur[last] === 'boolean') cur[last] = !!val;
    else if (parts[0] === 'filter' && last === 'type') cur[last] = String(val);
    else cur[last] = Number(val);
  }
  function updateClipDom(clip) {
    var e = document.querySelector('.ms-clip[data-clip-id="' + clip.id + '"]');
    if (!e) return;
    e.style.left = (clip.start * pxPerSec) + 'px';
    e.style.width = Math.max(14, clip.duration * pxPerSec) + 'px';
  }
  function waveRefreshFor(clip) {
    var e = document.querySelector('.ms-clip[data-clip-id="' + clip.id + '"] canvas.ms-wave');
    if (e) { e.__key = null; e.__peaks = null; renderWave(clip, e); }
  }

  /* ================= 片段操作 ================= */
  function addClipFromPreset(idx) {
    if (!curTrackId || !findTrack(curTrackId)) curTrackId = proj.tracks[0].id;
    var oct = parseInt((el('ms-octave') || {}).value, 10) || 4;
    var freq = noteFreq(idx, oct);
    var start = snapSec(playheadSec());
    var dur = Math.max(0.05, 60 / proj.bpm);
    var c = { id: 'c' + (nextId++), trackId: curTrackId, start: start, duration: dur, note: NOTES[idx] + oct, patch: defaultPatch(freq) };
    proj.clips.push(c);
    selId = c.id;
    afterChange(true);
    var sc = el('ms-timeline-scroll');
    if (sc) { try { sc.scrollLeft = Math.max(0, start * pxPerSec - 60); } catch (e) {} }
  }
  function duplicateClip(clip, toTrackId, atStart) {
    var c = JSON.parse(JSON.stringify(clip));
    c.id = 'c' + (nextId++);
    c.trackId = toTrackId || clip.trackId;
    c.start = atStart != null ? snapSec(atStart) : snapSec(clip.start + clip.duration);
    proj.clips.push(c);
    selId = c.id;
    afterChange(true);
    return c;
  }
  function deleteClip(id) {
    var n = proj.clips.filter(function (c) { return c.id !== id; });
    if (n.length === proj.clips.length) return;
    proj.clips = n;
    if (selId === id) selId = null;
    afterChange(true);
  }
  function deleteTrack(tid) {
    if (proj.tracks.length <= 1) return;
    proj.tracks = proj.tracks.filter(function (t) { return t.id !== tid; });
    proj.clips = proj.clips.filter(function (c) { return c.trackId !== tid; });
    if (curTrackId === tid) curTrackId = proj.tracks[0].id;
    afterChange(true);
  }
  function playheadSec() {
    if (live.playing && live.ctx) {
      var e = live.ctx.currentTime - live.startAt;
      if (e > 0) return live.loopLen > 0 ? (e % live.loopLen) : 0;
    }
    return 0;
  }

  /* ================= 播放 ================= */
  function scheduleNext() {
    if (!live.playing || !live.ctx) return;
    var ctx = live.ctx;
    if (live.iter >= live.totalIters) return;
    var t0 = live.startAt + live.iter * live.loopLen;
    scheduleIteration(ctx, t0, live.master, live.nodes);
    live.iter++;
    var nextStart = live.startAt + live.iter * live.loopLen;
    if (live.iter < live.totalIters) {
      var ms = Math.max(20, (nextStart - ctx.currentTime - 0.25) * 1000);
      live.sched = setTimeout(scheduleNext, ms);
    } else {
      var endAt = live.startAt + live.totalIters * live.loopLen + 0.7;
      var ms2 = Math.max(30, (endAt - ctx.currentTime) * 1000);
      live.sched = setTimeout(function () { if (live.playing) stopPlay(); }, ms2);
    }
  }
  function startPlay() {
    stopPlay(true);
    if (!proj.clips.length) return;
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!live.ctx) live.ctx = new Ctx();
    var ctx = live.ctx;
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
    var len = loopLen();
    var iters = proj.loopMode === 'infinite' ? 9999 : (proj.loopMode === 'count' ? Math.max(1, parseInt(proj.loopCount, 10) || 1) : 1);
    var master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    live.master = master; live.nodes = []; live.iter = 0; live.totalIters = iters; live.loopLen = len;
    live.startAt = ctx.currentTime + 0.08; live.playing = true;
    scheduleNext();
    updateInfo();
    tickPlayhead();
  }
  function stopPlay(silent) {
    if (live.sched) { clearTimeout(live.sched); live.sched = 0; }
    if (live.raf) { cancelAnimationFrame(live.raf); live.raf = 0; }
    var nodes = live.nodes || [];
    for (var i = 0; i < nodes.length; i++) { try { if (nodes[i] && nodes[i].stop) nodes[i].stop(); } catch (e) {} }
    live.nodes = [];
    try { if (live.master) live.master.disconnect(); } catch (e) {}
    live.master = null;
    live.playing = false;
    if (!silent) { updateInfo(); movePlayhead(0); }
  }
  function tickPlayhead() {
    if (!live.playing || !live.ctx) return;
    var ctx = live.ctx;
    var e = ctx.currentTime - live.startAt;
    var pos = 0;
    if (e > 0) {
      if (proj.loopMode === 'count' && e > live.loopLen * live.totalIters) pos = live.loopLen;
      else if (proj.loopMode === 'infinite') pos = e % live.loopLen;
      else if (proj.loopMode === 'count') pos = e % live.loopLen;
      else pos = Math.min(live.loopLen, e);
    }
    movePlayhead(pos);
    live.raf = requestAnimationFrame(tickPlayhead);
  }
  function movePlayhead(sec) {
    var p = el('ms-playhead');
    if (p) p.style.left = (Math.max(0, sec) * pxPerSec) + 'px';
  }

  /* ================= 导出 ================= */
  function encodeWav(buf) {
    var ch = Math.min(2, buf.numberOfChannels);
    var sr = buf.sampleRate, len = buf.length;
    var dataLen = len * ch * 2;
    var out = new ArrayBuffer(44 + dataLen);
    var dv = new DataView(out);
    function ws(off, s) { for (var i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); }
    ws(0, 'RIFF'); dv.setUint32(4, 36 + dataLen, true); ws(8, 'WAVE'); ws(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true);
    ws(36, 'data'); dv.setUint32(40, dataLen, true);
    var chans = [];
    for (var c = 0; c < ch; c++) chans.push(buf.getChannelData(c));
    var off = 44;
    for (var i = 0; i < len; i++) {
      for (var c2 = 0; c2 < ch; c2++) {
        var s = Math.max(-1, Math.min(1, chans[c2][i]));
        dv.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        off += 2;
      }
    }
    return new Uint8Array(out);
  }
  function setStatus(t, cls) {
    var s = el('ms-status');
    if (s) { s.textContent = t || ''; s.className = 'ms-status' + (cls ? ' ' + cls : ''); }
    else if (t) console.log('[MusicSynth] ' + t);
  }
  async function exportAudio() {
    stopPlay();
    if (!proj.clips.length) { alert('还没有片段，请先点击音符预设添加'); return; }
    var Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Ctx) { alert('当前环境不支持离线渲染'); return; }
    var fmt = (el('ms-export-fmt') || {}).value || 'wav';
    var loop = loopLen();
    var iters = proj.loopMode === 'infinite' ? 1 : (proj.loopMode === 'count' ? Math.max(1, parseInt(proj.loopCount, 10) || 1) : 1);
    var tail = 0;
    proj.clips.forEach(function (c) { tail = Math.max(tail, clipTail(c)); });
    tail = Math.min(1.2, tail);
    var sr = 44100;
    var dur = loop * iters + tail;
    var btn = el('ms-export'); if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 导出中...'; }
    try {
      var oc = new Ctx(2, Math.max(1, Math.ceil(dur * sr)), sr);
      var master = oc.createGain(); master.gain.value = 0.9; master.connect(oc.destination);
      for (var k = 0; k < iters; k++) scheduleIteration(oc, k * loop, master, []);
      var rendered = await oc.startRendering();
      var wav = encodeWav(rendered);
      var apiObj = api();
      if (!apiObj.musicExportAudio) throw new Error('当前版本不支持导出');
      var res = await apiObj.musicExportAudio({ format: fmt, name: '音乐合成_' + Date.now(), wav: wav });
      if (res && res.ok) { alert('已导出：' + res.path); }
      else if (res && res.needFfmpeg) { alert('ffmpeg 下载失败，无法导出 ' + fmt.toUpperCase() + '：' + (res.error || '请检查网络后重试')); }
      else if (res && res.canceled) {}
      else alert('导出失败：' + ((res && res.error) || '未知错误'));
    } catch (e) { alert('导出失败：' + ((e && e.message) || e)); }
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-file-export"></i> 导出音频'; }
  }
  async function exportProject() {
    var apiObj = api();
    if (!apiObj.musicExportProject) { alert('当前版本不支持导出工程'); return; }
    var obj = stateObj(); obj.savedAt = new Date().toISOString();
    var res = await apiObj.musicExportProject(JSON.stringify(obj, null, 2), '音乐工程');
    if (res && res.ok) alert('已导出工程：' + res.path);
    else if (res && !res.canceled) alert('导出失败：' + ((res && res.error) || '未知错误'));
  }
  async function importProject() {
    var apiObj = api();
    if (!apiObj.musicImportProject) { alert('当前版本不支持导入工程'); return; }
    var res = await apiObj.musicImportProject();
    if (!res || !res.ok) { if (res && !res.canceled) alert('导入失败：' + (res.error || '')); return; }
    try {
      var o = JSON.parse(res.jsonText);
      proj = sanitizeProj(o);
      selId = null;
      curTrackId = proj.tracks.length ? proj.tracks[0].id : null;
      savedJson = ''; // 导入内容视为未保存的新工程
      stopPlay(true);
      renderTimeline(); renderPanel(); updateInfo(); updateDirtyHint();
      try { localStorage.setItem(DRAFT, serialize()); } catch (e) {}
    } catch (e) { alert('工程文件解析失败：' + ((e && e.message) || e)); }
  }
  function newProject() {
    if (!confirm('新建工程将清空当前内容（可先导出工程备份），确定继续？')) return;
    stopPlay(true);
    proj = newProj(); selId = null; curTrackId = proj.tracks[0].id; nextId = 2;
    savedJson = serialize();
    try { localStorage.removeItem(DRAFT); localStorage.setItem(STORE, savedJson); } catch (e) {}
    renderTimeline(); renderPanel(); updateInfo(); updateDirtyHint();
  }

  /* ================= 交互绑定 ================= */
  function bindToolbar() {
    var page = pageEl();
    el('ms-back').addEventListener('click', tryLeave);
    var bpmI = el('ms-bpm');
    if (bpmI) bpmI.addEventListener('change', function () {
      proj.bpm = Math.max(30, Math.min(300, parseInt(bpmI.value, 10) || 120));
      afterChange(true);
    });
    var snapS = el('ms-snap');
    if (snapS) {
      var sh = '';
      Object.keys(SNAP_LABEL).forEach(function (k) { sh += '<option value="' + k + '">' + SNAP_LABEL[k] + '</option>'; });
      snapS.innerHTML = sh;
      snapS.value = proj.snap;
      snapS.addEventListener('change', function () { proj.snap = snapS.value; afterChange(true); });
    }
    var lm = el('ms-loop-mode');
    lm.addEventListener('change', function () { proj.loopMode = lm.value; afterChange(false); updateInfo(); });
    var lc = el('ms-loop-count');
    lc.addEventListener('change', function () { proj.loopCount = Math.max(1, Math.min(999, parseInt(lc.value, 10) || 1)); afterChange(false); });
    el('ms-play').addEventListener('click', function () { if (live.playing) stopPlay(); else startPlay(); });
    el('ms-stop').addEventListener('click', function () { stopPlay(); });
    el('ms-zoom-in').addEventListener('click', function () { pxPerSec = Math.min(220, pxPerSec * 1.2); renderTimeline(); });
    el('ms-zoom-out').addEventListener('click', function () { pxPerSec = Math.max(20, pxPerSec / 1.2); renderTimeline(); });
    el('ms-export').addEventListener('click', exportAudio);
    el('ms-exp-proj').addEventListener('click', exportProject);
    el('ms-imp-proj').addEventListener('click', importProject);
    el('ms-new').addEventListener('click', newProject);
    el('ms-add-track').addEventListener('click', function () {
      var id = 't' + (nextId++);
      proj.tracks.push({ id: id, name: '音轨 ' + (proj.tracks.length + 1), mute: false, solo: false, gain: 1 });
      curTrackId = id;
      afterChange(true);
    });
    // 预设音符按钮
    el('ms-presets').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-note]') : null;
      if (b) addClipFromPreset(parseInt(b.getAttribute('data-note'), 10));
    });
  }

  function bindTimeline() {
    var sc = el('ms-timeline-scroll');
    // 轨道头按钮
    el('ms-rows').addEventListener('click', function (e) {
      var t = e.target;
      var m = t.closest ? t.closest('[data-tmute]') : null;
      if (m) { var tr = findTrack(m.getAttribute('data-tmute')); if (tr) { tr.mute = !tr.mute; afterChange(true); } return; }
      var s = t.closest ? t.closest('[data-tsolo]') : null;
      if (s) { var tr2 = findTrack(s.getAttribute('data-tsolo')); if (tr2) { tr2.solo = !tr2.solo; afterChange(true); } return; }
      var d = t.closest ? t.closest('[data-tdel]') : null;
      if (d) { deleteTrack(d.getAttribute('data-tdel')); return; }
      var h = t.closest ? t.closest('.ms-track-head') : null;
      if (h) selectTrack(h.getAttribute('data-track-head'));
    });
    // 片段点击 / 拖拽
    el('ms-rows').addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      var clipEl = e.target.closest ? e.target.closest('.ms-clip') : null;
      if (!clipEl) return;
      if (e.target.closest('[data-tmute],[data-tsolo],[data-tdel]')) return;
      var clip = findClip(clipEl.getAttribute('data-clip-id'));
      if (!clip) return;
      e.preventDefault();
      selectClip(clip.id);
      selectTrack(clip.trackId);
      if (e.target.closest('.ms-clip-rz')) beginResize(e, clip, clipEl);
      else beginMove(e, clip, clipEl);
    });
    // 右键菜单
    el('ms-rows').addEventListener('contextmenu', function (e) {
      var clipEl = e.target.closest ? e.target.closest('.ms-clip') : null;
      if (!clipEl) return;
      e.preventDefault();
      var clip = findClip(clipEl.getAttribute('data-clip-id'));
      if (!clip) return;
      selectClip(clip.id); selectTrack(clip.trackId);
      showClipMenu(e.clientX, e.clientY, clip);
    });
    window.addEventListener('mousemove', onDragMove);
    window.addEventListener('mouseup', onDragUp);
  }

  function beginMove(e, clip, clipEl) {
    var r = clipEl.getBoundingClientRect();
    dragState = { type: 'move', clip: clip, el: clipEl, ox: e.clientX - r.left, oy: e.clientY - r.top, ghost: null, ghostTrack: null };
    clipEl.classList.add('dragging');
    var g = document.createElement('div');
    g.className = 'ms-clip ms-ghost';
    g.innerHTML = '<div class="ms-clip-label">' + esc(clipName(clip)) + '</div><canvas class="ms-wave"></canvas>';
    g.style.width = Math.max(14, clip.duration * pxPerSec) + 'px';
    dragState.ghost = g;
    var target = laneForY(e.clientY, e.clientX);
    placeGhost(target, e, clip);
  }
  function laneForY(y, x) {
    var rows = document.querySelectorAll('#ms-rows .ms-track-row:not(.ms-ghost-track)');
    if (!rows.length) return null;
    var lastRect = rows[rows.length - 1].getBoundingClientRect();
    if (y > lastRect.bottom + 4) return { type: 'new' };
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i].getBoundingClientRect();
      if (y >= r.top - 2 && y <= r.bottom + 2) return { type: 'track', row: rows[i] };
    }
    if (y < rows[0].getBoundingClientRect().top) return { type: 'track', row: rows[0] };
    return { type: 'track', row: rows[rows.length - 1] };
  }
  function ensureGhostTrack() {
    var holder = el('ms-rows');
    if (!holder) return null;
    if (!dragState.ghostTrack) {
      var div = document.createElement('div');
      div.className = 'ms-track-row ms-ghost-track';
      div.innerHTML = '<div class="ms-track-head ghost"><span class="ms-track-name"><i class="fa-solid fa-plus"></i> 松开创建新音轨</span></div><div class="ms-lane" style="width:100%"></div>';
      holder.appendChild(div);
      dragState.ghostTrack = div;
    }
    return dragState.ghostTrack;
  }
  function removeGhostTrack() {
    if (dragState && dragState.ghostTrack) { try { dragState.ghostTrack.remove(); } catch (e) {} dragState.ghostTrack = null; }
  }
  function placeGhost(target, e, clip) {
    if (!dragState || !dragState.ghost) return;
    var g = dragState.ghost;
    var lane = null, rect = null;
    if (target && target.type === 'new') {
      var gt = ensureGhostTrack();
      lane = gt ? gt.querySelector('.ms-lane') : null;
      if (lane) rect = lane.getBoundingClientRect();
      dragState.target = { type: 'new' };
    } else {
      removeGhostTrack();
      if (!target || !target.row) return;
      lane = target.row.querySelector('.ms-lane');
      if (lane) rect = lane.getBoundingClientRect();
      dragState.target = { type: 'track', trackId: target.row.getAttribute('data-track-id') };
    }
    if (!lane || !rect) return;
    if (g.parentNode !== lane) { try { lane.appendChild(g); } catch (err) {} }
    var startSec = snapSec(Math.max(0, (e.clientX - rect.left - dragState.ox) / pxPerSec));
    // 拖到新轨或不同轨时吸附到边界
    g.style.left = (startSec * pxPerSec) + 'px';
    dragState.newStart = startSec;
    renderGhostWave(g, clip);
  }
  function renderGhostWave(g, clip) {
    var cv = g.querySelector('canvas.ms-wave');
    if (!cv) return;
    if (cv.__key === 'ghost' && cv.__peaks) { drawWave(cv, cv.__peaks); return; }
    requestAnimationFrame(function () { if (cv.isConnected) renderWave(clip, cv); });
  }
  function beginResize(e, clip, clipEl) {
    dragState = { type: 'resize', clip: clip, el: clipEl, startX: e.clientX, startDur: clip.duration };
    clipEl.classList.add('resizing');
  }
  function onDragMove(e) {
    if (!dragState) return;
    if (dragState.type === 'move') {
      var target = laneForY(e.clientY, e.clientX);
      placeGhost(target, e, dragState.clip);
      // 自动水平滚动
      var sc = el('ms-timeline-scroll');
      if (sc) {
        var r = sc.getBoundingClientRect();
        if (e.clientX > r.right - 24) sc.scrollLeft += 12;
        else if (e.clientX < r.left + 24) sc.scrollLeft -= 12;
      }
    } else if (dragState.type === 'resize') {
      var dx = e.clientX - dragState.startX;
      var nd = Math.max(0.02, snapSec(Math.max(0.02, dragState.startDur + dx / pxPerSec)));
      if (SNAP_DIV[proj.snap] === 0) nd = Math.max(0.02, dragState.startDur + dx / pxPerSec);
      dragState.clip.duration = nd;
      dragState.el.style.width = Math.max(14, nd * pxPerSec) + 'px';
      var cv = dragState.el.querySelector('canvas.ms-wave');
      if (cv) { cv.__key = null; cv.__peaks = null; }
      if (dragState.waveT) clearTimeout(dragState.waveT);
      dragState.waveT = setTimeout(function () {
        if (!dragState) return;
        var c2 = dragState.el.querySelector('canvas.ms-wave');
        if (c2) renderWave(dragState.clip, c2);
      }, 180);
    }
  }
  function onDragUp(e) {
    if (!dragState) return;
    var ds = dragState;
    if (ds.type === 'move') {
      try { if (ds.ghost && ds.ghost.parentNode) ds.ghost.parentNode.removeChild(ds.ghost); } catch (er) {}
      removeGhostTrack();
      ds.el.classList.remove('dragging');
      if (ds.target && ds.target.type === 'new') {
        var nid = 't' + (nextId++);
        proj.tracks.push({ id: nid, name: '音轨 ' + (proj.tracks.length + 1), mute: false, solo: false, gain: 1 });
        ds.clip.trackId = nid;
        curTrackId = nid;
      } else if (ds.target && ds.target.type === 'track' && ds.target.trackId) {
        ds.clip.trackId = ds.target.trackId;
        curTrackId = ds.target.trackId;
      }
      if (typeof ds.newStart === 'number') ds.clip.start = Math.max(0, ds.newStart);
      afterChange(true);
    } else if (ds.type === 'resize') {
      ds.el.classList.remove('resizing');
      afterChange(true);
    }
    dragState = null;
  }

  function showClipMenu(x, y, clip) {
    var old = document.getElementById('ms-menu'); if (old) old.remove();
    var m = document.createElement('div');
    m.id = 'ms-menu'; m.className = 'ms-menu';
    m.innerHTML =
      '<div class="ms-menu-item" data-act="dup">复制片段（向后拼接）</div>' +
      '<div class="ms-menu-item" data-act="copy">复制到剪贴板</div>' +
      '<div class="ms-menu-item" data-act="paste"' + (copied ? '' : ' disabled') + '>粘贴到播放头</div>' +
      '<div class="ms-menu-item danger" data-act="del">删除片段</div>';
    m.style.left = x + 'px'; m.style.top = y + 'px';
    document.body.appendChild(m);
    function close() { try { m.remove(); } catch (e) {} document.removeEventListener('mousedown', outside, true); }
    function outside(ev) { if (!m.contains(ev.target)) close(); }
    setTimeout(function () { document.addEventListener('mousedown', outside, true); }, 0);
    m.addEventListener('click', function (ev) {
      var it = ev.target.closest ? ev.target.closest('.ms-menu-item') : null;
      if (!it || it.hasAttribute('disabled')) return;
      var act = it.getAttribute('data-act');
      close();
      if (act === 'dup') duplicateClip(clip);
      else if (act === 'copy') { copied = JSON.parse(JSON.stringify(clip)); alert('已复制片段'); }
      else if (act === 'paste' && copied) {
        var tgt = curTrackId || clip.trackId;
        var c = JSON.parse(JSON.stringify(copied));
        c.id = 'c' + (nextId++);
        c.trackId = tgt;
        c.start = snapSec(playheadSec());
        proj.clips.push(c); selId = c.id; afterChange(true);
      } else if (act === 'del') deleteClip(clip.id);
    });
  }

  function bindPanel() {
    var panel = el('ms-panel');
    panel.addEventListener('input', function (e) {
      var clip = findClip(selId); if (!clip) return;
      var path = e.target.getAttribute ? e.target.getAttribute('data-path') : null;
      var li = e.target.getAttribute ? e.target.getAttribute('data-layer') : null;
      var lk = e.target.getAttribute ? e.target.getAttribute('data-k') : null;
      if (li != null && lk) {
        var L = clip.patch.layers[parseInt(li, 10)];
        if (!L) return;
        if (lk === 'type') L.type = e.target.value;
        else L[lk] = Number(e.target.value);
        updateClipDom(clip); waveRefreshFor(clip); afterChange(false);
        return;
      }
      if (!path) return;
      var val = e.target.type === 'checkbox' ? e.target.checked : (e.target.tagName === 'SELECT' ? e.target.value : e.target.value);
      setPath(clip, path, val);
      updateClipDom(clip); waveRefreshFor(clip); afterChange(false);
      if (path === 'clip.start' || path === 'clip.duration') { var ne = document.querySelector('.ms-panel-head .ms-ph-note'); if (ne) ne.textContent = clip.start.toFixed(2) + 's – ' + (clip.start + clip.duration).toFixed(2) + 's'; }
    });
    panel.addEventListener('click', function (e) {
      var clip = findClip(selId); if (!clip) return;
      var t = e.target;
      if (t.closest && t.closest('#ms-dup-clip')) { duplicateClip(clip); return; }
      if (t.closest && t.closest('#ms-del-clip')) { deleteClip(clip.id); return; }
      if (t.closest && t.closest('#ms-add-layer')) {
        clip.patch.layers.push({ type: 'sine', frequency: 440, detune: 0, semitone: 0, gain: 0.4 });
        renderPanel(); waveRefreshFor(clip); afterChange(false); return;
      }
      var rm = t.closest ? t.closest('[data-rm-layer]') : null;
      if (rm) {
        var i = parseInt(rm.getAttribute('data-rm-layer'), 10);
        if (clip.patch.layers.length > 1 && i >= 0 && i < clip.patch.layers.length) {
          clip.patch.layers.splice(i, 1);
          renderPanel(); waveRefreshFor(clip); afterChange(false);
        } else alert('至少保留一个音色层');
        return;
      }
      if (t.closest && t.closest('#ms-json-apply')) {
        try {
          var obj = JSON.parse(el('ms-json-ta').value);
          clip.patch = sanitizeProj({ tracks: proj.tracks, clips: [{ trackId: proj.tracks[0].id, start: 0, duration: 1, patch: obj }], bpm: proj.bpm }).clips[0].patch;
          renderPanel(); waveRefreshFor(clip); afterChange(false);
        } catch (er) { alert('JSON 解析失败：' + ((er && er.message) || er)); }
      }
    });
  }

  /* ================= 退出提示 ================= */
  function tryLeave() {
    if (isDirty()) { showConfirm(); return; }
    leavePage();
  }
  function leavePage() {
    stopPlay(true);
    removeConfirm();
    try { localStorage.removeItem(DRAFT); } catch (e) {}
    if (window.__widgetsBuildGrid) window.__widgetsBuildGrid();
  }
  function showConfirm() {
    removeConfirm();
    var ov = document.createElement('div');
    ov.className = 'ms-confirm'; ov.id = 'ms-confirm';
    ov.innerHTML =
      '<div class="ms-confirm-panel">' +
        '<div class="ms-confirm-title"><i class="fa-solid fa-floppy-disk"></i> 当前工程有未保存的更改</div>' +
        '<div class="ms-confirm-desc">退出前是否保存到工程缓存？也可以导出工程文件备份。</div>' +
        '<div class="ms-confirm-btns">' +
          '<button type="button" class="btn btn-primary" id="ms-cf-save">保存并退出</button>' +
          '<button type="button" class="btn btn-outline" id="ms-cf-nosave">不保存退出</button>' +
          '<button type="button" class="btn btn-outline" id="ms-cf-cancel">取消</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(ov);
    el('ms-cf-save').addEventListener('click', function () {
      var j = serialize();
      try { localStorage.setItem(STORE, j); localStorage.removeItem(DRAFT); } catch (e) {}
      savedJson = j;
      leavePage();
    });
    el('ms-cf-nosave').addEventListener('click', function () {
      try { localStorage.removeItem(DRAFT); } catch (e) {}
      leavePage();
    });
    el('ms-cf-cancel').addEventListener('click', function () { removeConfirm(); });
  }
  function removeConfirm() { var c = document.getElementById('ms-confirm'); if (c) c.remove(); }

  /* ================= 键盘快捷键 ================= */
  function onKeyDown(e) {
    if (!pageEl()) return;
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if ((e.ctrlKey || e.metaKey) && (e.key === 'd' || e.key === 'D')) {
      e.preventDefault();
      var c = findClip(selId); if (c) duplicateClip(c);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (selId) { e.preventDefault(); deleteClip(selId); }
    } else if (e.code === 'Space') {
      e.preventDefault();
      if (live.playing) stopPlay(); else startPlay();
    }
  }

  function open() {
    if (!buildPage()) return;
    loadState();
    renderPresets();
    bindToolbar();
    bindTimeline();
    bindPanel();
    renderTimeline();
    renderPanel();
    updateInfo();
    updateDirtyHint();
    document.removeEventListener('keydown', onKeyDown);
    document.addEventListener('keydown', onKeyDown);
  }
  window.openMusicSynth = open;
})();
