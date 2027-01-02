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
  var selIds = [];
  var curTrackId = null;
  var pxPerSec = 70;
  var copied = null;
  var nextId = 1;
  var draftTimer = null;

  // 实时播放
  var live = { ctx: null, playing: false, master: null, nodes: [], sched: 0, iter: 0, startAt: 0, loopLen: 0, totalIters: 1, raf: 0, tgByTrack: {}, groups: [], maxTail: 0.5 };
  var liveReschedTimer = 0;
  var dragState = null;
  var playPos = 0;
  var followPlayhead = false;
  var autoScrollAt = 0;

  function el(id) { return document.getElementById(id); }
  // 全局自定义对话框（复用 .modal-overlay / .modal-content 与全局对话框样式变量）
  function msDialog(o) {
    return new Promise(function (resolve) {
      var ov = document.createElement('div');
      ov.className = 'modal-overlay show ms-dialog-overlay';
      ov.style.zIndex = '99992';
      var box = document.createElement('div');
      box.className = 'modal-content ms-dialog-box';
      box.style.minWidth = '360px';
      box.style.maxWidth = '460px';
      var h = document.createElement('h3');
      h.textContent = o.title || '提示';
      var p = document.createElement('p');
      p.style.cssText = 'margin:0 0 16px 0;line-height:1.6;white-space:pre-wrap;word-break:break-word;text-align:center;';
      p.textContent = o.message || '';
      var acts = document.createElement('div');
      acts.className = 'modal-actions';
      var closed = false;
      function close(v) {
        if (closed) return;
        closed = true;
        document.removeEventListener('keydown', onKey, true);
        try { ov.remove(); } catch (e) {}
        resolve(v);
      }
      (o.buttons || []).forEach(function (b) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn ' + (b.cls || 'btn-outline');
        btn.textContent = b.text;
        btn.addEventListener('click', function () { close(b.value); });
        if (b.primary) btn.setAttribute('data-primary', '1');
        acts.appendChild(btn);
      });
      box.appendChild(h); box.appendChild(p); box.appendChild(acts);
      ov.appendChild(box);
      ov.addEventListener('mousedown', function (e) { if (e.target === ov) close(o.dismissValue != null ? o.dismissValue : null); });
      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); close(o.dismissValue != null ? o.dismissValue : null); }
        else if (e.key === 'Enter') {
          e.preventDefault();
          var b = box.querySelector('[data-primary]');
          var all = acts.querySelectorAll('button');
          if (b) b.click(); else if (all.length) all[all.length - 1].click();
        }
      }
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(ov);
      setTimeout(function () { var b = box.querySelector('[data-primary]'); if (b) try { b.focus(); } catch (e) {} }, 30);
    });
  }
  function msAlert(title, msg) {
    if (typeof window.showConfirm === 'function') return window.showConfirm(title || '提示', msg || '', '知道了');
    return msDialog({ title: title, message: msg, buttons: [{ text: '知道了', cls: 'btn-primary', primary: true, value: true }] });
  }
  function msConfirm(title, msg, okText) {
    if (typeof window.showConfirm === 'function') return window.showConfirm(title || '提示', msg || '', okText || '确定');
    return msDialog({ title: title, message: msg, buttons: [{ text: '取消', cls: 'btn-outline', value: false }, { text: okText || '确定', cls: 'btn-primary', primary: true, value: true }] });
  }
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
  // ===== 音效预设（还原给定的精确合成，多声音层可编辑） =====
  var SFX_WAVES = ['sine', 'square', 'sawtooth', 'triangle'];
  var SFX_NOISE_FILTERS = ['bandpass', 'lowpass', 'highpass'];
  function sfxTone(ctx, t, dest, opt, nodes) {
    var osc = ctx.createOscillator(), g = ctx.createGain();
    var dur = Math.max(0.01, Number(opt.dur) || 0.1);
    osc.type = opt.type || 'sine';
    try {
      osc.frequency.setValueAtTime(clampOscFreq(ctx, opt.freq || 440), t);
      if (opt.endFreq) osc.frequency.exponentialRampToValueAtTime(clampOscFreq(ctx, opt.endFreq), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, Number(opt.vol) || 0.2), t + Math.max(0.001, Number(opt.attack) || 0.005));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    } catch (e) {}
    osc.connect(g); g.connect(dest);
    try { osc.start(t); osc.stop(t + dur + 0.05); } catch (e) {}
    if (nodes) nodes.push(osc);
    return osc;
  }
  function sfxNoise(ctx, t, dest, opt, nodes) {
    var dur = Math.max(0.01, Number(opt.dur) || 0.1);
    var sr = ctx.sampleRate || 44100;
    var len = Math.max(1, Math.ceil(sr * dur));
    var buf = ctx.createBuffer(1, len, sr);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    var src = ctx.createBufferSource(); src.buffer = buf;
    var filt = ctx.createBiquadFilter();
    filt.type = opt.type || 'bandpass';
    try {
      var fcap = Math.max(20, ((ctx && ctx.sampleRate) || 44100) * 0.45);
      filt.frequency.setValueAtTime(Math.max(20, Math.min(fcap, Number(opt.freq) || 1000)), t);
      if (opt.endFreq) filt.frequency.exponentialRampToValueAtTime(Math.max(20, Math.min(fcap, Number(opt.endFreq))), t + dur);
      if (opt.q) filt.Q.value = Number(opt.q);
    } catch (e) {}
    var g = ctx.createGain();
    try {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, Number(opt.vol) || 0.1), t + (opt.attack || 0.01));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    } catch (e) {}
    src.connect(filt); filt.connect(g); g.connect(dest);
    try { src.start(t); src.stop(t + dur + 0.05); } catch (e) {}
    if (nodes) nodes.push(src);
    return src;
  }
  function voiceTone(o) {
    return normalizeSfxVoice({
      kind: 'tone', wave: o.wave || 'sine',
      startFreq: o.startFreq, endFreq: o.endFreq != null ? o.endFreq : o.startFreq,
      duration: o.duration, volume: o.volume, attack: o.attack != null ? o.attack : 0.005, start: o.start || 0
    });
  }
  function voiceNoise(o) {
    return normalizeSfxVoice({
      kind: 'noise', filter: o.filter || 'bandpass',
      startFreq: o.startFreq, endFreq: o.endFreq != null ? o.endFreq : o.startFreq,
      q: o.q != null ? o.q : 1, duration: o.duration, volume: o.volume,
      attack: o.attack != null ? o.attack : 0.01, start: o.start || 0
    });
  }
  function normalizeSfxVoice(v) {
    if (!v || typeof v !== 'object') v = {};
    function num(x, d, mn, mx) {
      var n = Number(x); if (!isFinite(n)) n = d;
      if (mn != null) n = Math.max(mn, n);
      if (mx != null) n = Math.min(mx, n);
      return n;
    }
    if (v.kind === 'noise') {
      var sf = num(v.startFreq, 2000, 20, 20000);
      return {
        kind: 'noise',
        filter: SFX_NOISE_FILTERS.indexOf(v.filter) >= 0 ? v.filter : 'bandpass',
        startFreq: sf, endFreq: num(v.endFreq, sf, 20, 20000),
        q: num(v.q, 1, 0.0001, 40),
        duration: num(v.duration, 0.1, 0.01, 30), volume: num(v.volume, 0.1, 0, 2),
        attack: num(v.attack, 0.01, 0.0001, 5), start: num(v.start, 0, 0, 30)
      };
    }
    var tf = num(v.startFreq, 440, 1, 40000);
    return {
      kind: 'tone',
      wave: SFX_WAVES.indexOf(v.wave) >= 0 ? v.wave : 'sine',
      startFreq: tf, endFreq: num(v.endFreq, tf, 1, 40000),
      duration: num(v.duration, 0.3, 0.01, 30), volume: num(v.volume, 0.3, 0, 2),
      attack: num(v.attack, 0.005, 0.0001, 5), start: num(v.start, 0, 0, 30)
    };
  }
  function normalizeSfxParams(o, preset) {
    var arr = null;
    if (o && Array.isArray(o.voices)) arr = o.voices;
    else if (preset && Array.isArray(preset.voices)) arr = preset.voices;
    else arr = [];
    return { voices: arr.map(normalizeSfxVoice) };
  }
  var SFX_PRESETS = [
    // app 内置提示音
    { id: 'appToast', name: '提示音', defaultDur: 0.50, voices: [
      voiceTone({ wave: 'sine', startFreq: 880, duration: 0.50, volume: 0.75, attack: 0.002 }),
      voiceTone({ wave: 'sine', startFreq: 1320, duration: 0.40, volume: 0.75, attack: 0.002 })
    ] },
    { id: 'appDialogIn', name: '弹窗打开', defaultDur: 0.45, voices: [
      voiceTone({ wave: 'sawtooth', startFreq: 120, endFreq: 900, duration: 0.45, volume: 1.0, attack: 0.05 }),
      voiceNoise({ filter: 'bandpass', startFreq: 400, endFreq: 4000, q: 1.2, duration: 0.45, volume: 1.0, attack: 0.01 })
    ] },
    { id: 'appDialogOut', name: '弹窗关闭', defaultDur: 0.18, voices: [
      voiceNoise({ filter: 'bandpass', startFreq: 2400, endFreq: 800, q: 1.4, duration: 0.18, volume: 0.5, attack: 0.01 }),
      voiceTone({ wave: 'sine', startFreq: 800, endFreq: 400, duration: 0.10, volume: 1.0, attack: 0.005, start: 0.02 })
    ] },
    // 常用音效（按给定参数）
    { id: 'ding', name: '叮', defaultDur: 0.90, voices: [
      voiceTone({ wave: 'sine', startFreq: 1046.5, duration: 0.9, volume: 0.14, attack: 0.002 }),
      voiceTone({ wave: 'sine', startFreq: 2093, duration: 0.7, volume: 0.14 / 2, attack: 0.002 }),
      voiceTone({ wave: 'sine', startFreq: 3136, duration: 0.5, volume: 0.14 / 3, attack: 0.002 })
    ] },
    { id: 'click', name: '点击', defaultDur: 0.11, voices: [
      voiceTone({ wave: 'sine', startFreq: 1200, endFreq: 480, duration: 0.11, volume: 0.18, attack: 0.001 }),
      voiceNoise({ filter: 'bandpass', startFreq: 2000, q: 1.0, duration: 0.05, volume: 0.03, attack: 0.01 })
    ] },
    { id: 'sweep', name: '扫频', defaultDur: 0.18, voices: [
      voiceTone({ wave: 'sawtooth', startFreq: 1800, endFreq: 220, duration: 0.18, volume: 0.10, attack: 0.001 }),
      voiceNoise({ filter: 'lowpass', startFreq: 3000, endFreq: 600, q: 0.8, duration: 0.10, volume: 0.06, attack: 0.01 })
    ] },
    { id: 'noiseFall', name: '噪声', defaultDur: 0.40, voices: [
      voiceNoise({ filter: 'bandpass', startFreq: 3200, endFreq: 350, q: 1.5, duration: 0.40, volume: 0.14, attack: 0.01 })
    ] },
    // 自定义：默认无声音，可自行添加/编辑声音层
    { id: 'custom', name: '自定义', defaultDur: 0.50, voices: [] }
  ];
  var SFX_MAP = {};
  SFX_PRESETS.forEach(function (p) { SFX_MAP[p.id] = p; });
  function buildSfxClip(ctx, clip, t0, dest) {
    var preset = SFX_MAP[clip.sfx] || SFX_PRESETS[0];
    var sp = normalizeSfxParams(clip.sfxParams, preset);
    clip.sfxParams = sp;
    var master = ctx.createGain();
    var mgv = clip.patch && clip.patch.masterGain != null ? Number(clip.patch.masterGain) : 1;
    if (!isFinite(mgv)) mgv = 1;
    master.gain.value = Math.max(0, Math.min(2, mgv));
    master.connect(dest);
    var nodes = [];
    sp.voices.forEach(function (v) {
      var st = t0 + Math.max(0, Number(v.start) || 0);
      if (v.kind === 'noise') {
        sfxNoise(ctx, st, master, { dur: v.duration, vol: v.volume, freq: v.startFreq, endFreq: v.endFreq, type: v.filter, q: v.q, attack: v.attack }, nodes);
      } else {
        sfxTone(ctx, st, master, { freq: v.startFreq, endFreq: v.endFreq, type: v.wave, dur: v.duration, vol: v.volume, attack: v.attack }, nodes);
      }
    });
    if (!nodes.length) { try { master.disconnect(); } catch (e) {} }
    return nodes;
  }
  function noteFreq(semi, oct) { return 440 * Math.pow(2, (12 * (oct + 1) + semi - 69) / 12); }
  function clampOscFreq(ctx, f) {
    var sr = (ctx && ctx.sampleRate) || 44100;
    var cap = Math.max(1, sr * 0.45);
    var n = Number(f);
    if (!isFinite(n)) n = 440;
    return Math.max(1, Math.min(cap, n));
  }
  function fmtSec(t) { return (Math.round(t * 100) / 100).toString(); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  function stateObj() {
    return { format: 'upload-system-music-synth', version: 1, bpm: proj.bpm, snap: proj.snap, loopMode: proj.loopMode, loopCount: proj.loopCount, tracks: proj.tracks, clips: proj.clips };
  }
  function serialize() { return JSON.stringify(stateObj()); }
  function isDirty() { return serialize() !== savedJson; }
  function afterChange(structural, skipAudioRefresh) {
    try { localStorage.setItem(DRAFT, serialize()); } catch (e) {}
    if (structural) { if (pageEl()) { renderTimeline(); renderPanel(); updateInfo(); } }
    else { if (pageEl()) updateInfo(); }
    updateDirtyHint();
    // 播放中即时生效：静音/独奏平滑改增益；其它修改（片段/参数/增删）无缝从当前位置重排
    try { updateLiveTrackGains(); } catch (e) {}
    if (!skipAudioRefresh && live.playing) { try { scheduleLiveReschedule(); } catch (e2) {} }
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
      var outClip = { id: String(c.id || ('c' + (i + 1))), trackId: String(c.trackId), start: Math.max(0, Number(c.start) || 0), duration: Math.max(0.02, Number(c.duration) || 0.5), note: String(c.note || 'A4'), patch: patch };
      if (c.kind === 'sfx') {
        outClip.kind = 'sfx';
        outClip.sfx = SFX_MAP[c.sfx] ? String(c.sfx) : 'ding';
        var spBase = SFX_MAP[outClip.sfx] || SFX_PRESETS[0];
        outClip.sfxParams = normalizeSfxParams(c.sfxParams, spBase);
        outClip.duration = Math.max(0.02, Number(c.duration) || spBase.defaultDur || 0.5);
        outClip.note = String(c.note || spBase.name);
      }
      return outClip;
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
    if (clip && clip.kind === 'sfx') {
      try {
        var sp = normalizeSfxParams(clip.sfxParams, SFX_MAP[clip.sfx] || SFX_PRESETS[0]);
        var end = 0;
        sp.voices.forEach(function (v) { end = Math.max(end, (Number(v.start) || 0) + (Number(v.duration) || 0)); });
        return Math.max(0.1, end - (Number(clip.duration) || 0) + 0.12);
      } catch (e2) {}
      return m;
    }
    try { m = Math.max(0.02, Number(clip.patch.envelope.release) || 0.2) + 0.1; } catch (e) {}
    return m;
  }
  function clipName(clip) {
    if (clip && clip.kind === 'sfx') {
      if (clip.note) return clip.note;
      var p = SFX_MAP[clip.sfx];
      return p ? p.name : '音效';
    }
    return clip.note || '音效';
  }

  /* ================= Web Audio 合成 ================= */
  function buildClip(ctx, clip, t0, dest) {
    if (clip && clip.kind === 'sfx') return buildSfxClip(ctx, clip, t0, dest);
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
    filt.frequency.value = Math.min(Math.max(20, Number(f.frequency) || 5000), Math.max(20, ((ctx.sampleRate || 44100) * 0.45)));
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
      o.frequency.value = clampOscFreq(ctx, L.frequency);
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
      if (live.playing && live.ctx === ctx) {
        if (!live.tgByTrack) live.tgByTrack = {};
        if (!live.tgByTrack[t.id]) live.tgByTrack[t.id] = [];
        live.tgByTrack[t.id].push(tg);
      }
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
    var key = JSON.stringify([clip.kind || 'tone', clip.sfx || '', clip.patch, clip.duration, clip.sfxParams || null]);
    if (cv.__key === key && cv.__peaks) { drawWave(cv, cv.__peaks); return; }
    var Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Ctx) return;
    var sr = 32000;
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
            '<div class="ms-preset-group">' +
              '<span class="ms-presets-title">音效预设</span>' +
              '<div class="ms-preset-pane" id="ms-pane-sfx"></div>' +
            '</div>' +
            '<div class="ms-preset-group">' +
              '<span class="ms-presets-title">音调预设</span>' +
              '<div class="ms-preset-pane" id="ms-pane-note">' +
                '<span id="ms-note-btns" class="ms-note-btns"></span>' +
                '<label class="ms-lab">八度 <select id="ms-octave"><option>2</option><option>3</option><option selected>4</option><option>5</option><option>6</option></select></label>' +
              '</div>' +
            '</div>' +
            '<span class="ms-tip">点击预设试听一次并添加到当前音轨末尾（同一音轨不重叠）；点击音效片段可在下方编辑参数与名称</span>' +
          '</div>' +
          '<div class="ms-timeline-scroll" id="ms-timeline-scroll">' +
            '<div class="ms-timeline-inner" id="ms-timeline-inner">' +
              '<div class="ms-ruler-row"><div class="ms-head-spacer">时间轴</div><div class="ms-ruler" id="ms-ruler"></div></div>' +
              '<div id="ms-rows"></div>' +
              '<div class="ms-add-track-wrap"><button type="button" class="ms-add-track" id="ms-add-track"><i class="fa-solid fa-plus"></i> 添加音轨</button></div>' +
            '</div>' +
          '</div>' +
          '<div class="ms-splitter" id="ms-splitter" title="拖动调整属性面板高度"><span class="ms-splitter-grip"></span></div>' +
          '<div class="ms-panel" id="ms-panel"></div>' +
        '</div>' +
      '</div>';
    return true;
  }

  function renderPresets() {
    var box = el('ms-note-btns');
    if (box) {
      var html = '';
      for (var i = 0; i < NOTES.length; i++) html += '<button type="button" class="ms-note-btn" data-note="' + i + '">' + NOTES[i] + '</button>';
      box.innerHTML = html;
    }
    var sfxBox = el('ms-pane-sfx');
    if (sfxBox) {
      var sh = '';
      SFX_PRESETS.forEach(function (p) {
        var tip = p.id === 'custom' ? '自定义（默认静音，可在下方编辑参数）' : '点击试听并添加到音轨末尾';
        sh += '<button type="button" class="ms-sfx-btn' + (p.id === 'custom' ? ' custom' : '') + '" data-sfx="' + p.id + '" title="' + tip + '">' + esc(p.name) + '</button>';
      });
      sfxBox.innerHTML = sh;
    }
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
        clipsHtml += '<div class="ms-clip' + (isSel(c.id) ? ' selected' : '') + '" data-clip-id="' + c.id + '" style="left:' + (c.start * pxPerSec) + 'px;width:' + wpx + 'px">' +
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
    refreshSelectDisplays();
  }

  function selectTrack(tid) {
    curTrackId = tid;
    var rows = el('ms-rows');
    if (rows) {
      var hs = rows.querySelectorAll('.ms-track-head');
      for (var i = 0; i < hs.length; i++) hs[i].classList.toggle('cur', hs[i].getAttribute('data-track-head') === tid);
    }
  }
  function isSel(id) { return selIds.indexOf(id) >= 0; }
  function setSels(ids) {
    selIds = (ids || []).filter(function (id) { return !!findClip(id); });
    selId = selIds.length ? selIds[0] : null;
    var cs = document.querySelectorAll('.ms-clip');
    for (var i = 0; i < cs.length; i++) cs[i].classList.toggle('selected', isSel(cs[i].getAttribute('data-clip-id')));
    renderPanel();
  }
  function selectClip(id, add) {
    if (add) {
      if (isSel(id)) setSels(selIds.filter(function (x) { return x !== id; }));
      else setSels(selIds.concat([id]));
    } else setSels([id]);
  }
  function findClip(id) { for (var i = 0; i < proj.clips.length; i++) if (proj.clips[i].id === id) return proj.clips[i]; return null; }
  function findTrack(id) { for (var i = 0; i < proj.tracks.length; i++) if (proj.tracks[i].id === id) return proj.tracks[i]; return null; }
  // 同一音轨不重叠：查找可用位置 / 末尾 / 最大可延长时长
  function trackEnd(tid, ignoreIds) {
    var e = 0;
    proj.clips.forEach(function (c) {
      if (c.trackId !== tid) return;
      if (ignoreIds && ignoreIds.indexOf(c.id) >= 0) return;
      e = Math.max(e, (Number(c.start) || 0) + (Number(c.duration) || 0));
    });
    return e;
  }
  function clipConflicts(tid, start, dur, ignoreIds) {
    for (var i = 0; i < proj.clips.length; i++) {
      var c = proj.clips[i];
      if (c.trackId !== tid) continue;
      if (ignoreIds && ignoreIds.indexOf(c.id) >= 0) continue;
      if (c.start < start + dur - 1e-3 && c.start + c.duration > start + 1e-3) return c;
    }
    return null;
  }
  function snapUpSec(t) {
    var d = SNAP_DIV[proj.snap];
    if (!d) return Math.max(0, t);
    var g = beatSec() * d;
    return Math.max(0, Math.ceil((t - 1e-6) / g) * g);
  }
  function findFreeStart(tid, desired, dur, ignoreIds) {
    var cur = Math.max(0, Number(desired) || 0);
    for (var it = 0; it < 500; it++) {
      var con = clipConflicts(tid, cur, dur, ignoreIds);
      if (!con) return cur;
      var next = snapUpSec(con.start + con.duration + 0.0005);
      if (next < con.start + con.duration) next = con.start + con.duration;
      cur = next;
    }
    return cur;
  }
  function maxDurationAt(tid, start, ignoreIds) {
    var lim = Infinity;
    proj.clips.forEach(function (c) {
      if (c.trackId !== tid) return;
      if (ignoreIds && ignoreIds.indexOf(c.id) >= 0) return;
      if (c.start >= start - 1e-3 && c.start - start < lim) lim = c.start - start;
    });
    if (!isFinite(lim)) lim = 1e9;
    return Math.max(0.02, lim);
  }

  /* ================= 属性面板 ================= */
  function selRow(label, path, opts, cur) {
    var h = '';
    opts.forEach(function (o) { h += '<option value="' + o + '"' + (o === cur ? ' selected' : '') + '>' + o + '</option>'; });
    return '<label class="ms-field"><span>' + label + '</span><select data-path="' + path + '">' + h + '</select></label>';
  }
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
    var mc = selIds.length;
    var dupLabel = mc > 1 ? ('复制选中 (' + mc + ')') : '复制片段';
    var delLabel = mc > 1 ? ('删除选中 (' + mc + ')') : '删除片段';
    if (clip.kind === 'sfx') {
      var preset0 = SFX_MAP[clip.sfx] || SFX_PRESETS[0];
      var sp = normalizeSfxParams(clip.sfxParams, preset0);
      clip.sfxParams = sp;
      var voicesHtml = '';
      sp.voices.forEach(function (v, i) {
        var isNoise = v.kind === 'noise';
        var kindOpts = '<option value="tone"' + (!isNoise ? ' selected' : '') + '>tone 音调</option><option value="noise"' + (isNoise ? ' selected' : '') + '>noise 噪声</option>';
        var waveOpts = '';
        SFX_WAVES.forEach(function (w) { waveOpts += '<option value="' + w + '"' + (w === v.wave ? ' selected' : '') + '>' + w + '</option>'; });
        var filterOpts = '';
        SFX_NOISE_FILTERS.forEach(function (f2) { filterOpts += '<option value="' + f2 + '"' + (f2 === v.filter ? ' selected' : '') + '>' + f2 + '</option>'; });
        voicesHtml += '<div class="ms-layer ms-sfx-voice" data-vi="' + i + '">' +
          '<span class="ms-layer-idx">#' + (i + 1) + '</span>' +
          '<label class="ms-vf"><span>类型</span><select data-voice="' + i + '" data-vk="kind" title="类型">' + kindOpts + '</select></label>' +
          (isNoise
            ? '<label class="ms-vf"><span>滤波</span><select data-voice="' + i + '" data-vk="filter" title="BiquadFilter.type">' + filterOpts + '</select></label>'
            : '<label class="ms-vf"><span>波形</span><select data-voice="' + i + '" data-vk="wave" title="OscillatorNode.type">' + waveOpts + '</select></label>') +
          '<label class="ms-vf"><span>起始频率</span><input type="number" step="10" data-voice="' + i + '" data-vk="startFreq" title="起始频率 startFreq (Hz)" value="' + v.startFreq + '"></label>' +
          '<label class="ms-vf"><span>结束频率</span><input type="number" step="10" data-voice="' + i + '" data-vk="endFreq" title="结束频率 endFreq (Hz)" value="' + v.endFreq + '"></label>' +
          (isNoise ? '<label class="ms-vf"><span>Q</span><input type="number" step="0.1" data-voice="' + i + '" data-vk="q" title="滤波 Q" value="' + v.q + '"></label>' : '') +
          '<label class="ms-vf"><span>时长(s)</span><input type="number" step="0.01" data-voice="' + i + '" data-vk="duration" title="时长 duration (s)" value="' + v.duration + '"></label>' +
          '<label class="ms-vf"><span>音量</span><input type="number" step="0.05" data-voice="' + i + '" data-vk="volume" title="音量 volume" value="' + v.volume + '"></label>' +
          '<label class="ms-vf"><span>起音(s)</span><input type="number" step="0.005" data-voice="' + i + '" data-vk="attack" title="起音 attack (s)" value="' + v.attack + '"></label>' +
          '<label class="ms-vf"><span>偏移(s)</span><input type="number" step="0.01" data-voice="' + i + '" data-vk="start" title="开始偏移 (s)" value="' + v.start + '"></label>' +
          '<button type="button" class="ms-mini danger" data-rm-voice="' + i + '" title="删除该声音层">×</button>' +
        '</div>';
      });
      panel.innerHTML =
        '<div class="ms-panel-head">' +
          '<b><i class="fa-solid fa-volume-high"></i> ' + esc(clipName(clip)) + ' · 音效片段</b>' +
          '<span class="ms-ph-note">' + clip.start.toFixed(2) + 's – ' + (clip.start + clip.duration).toFixed(2) + 's</span>' +
          '<span class="ms-ph-btns">' +
            '<button type="button" class="btn btn-outline btn-sm" id="ms-dup-clip"><i class="fa-solid fa-copy"></i> ' + dupLabel + '</button>' +
            '<button type="button" class="btn btn-outline btn-sm" id="ms-del-clip"><i class="fa-solid fa-trash"></i> ' + delLabel + '</button>' +
          '</span>' +
        '</div>' +
        '<div class="ms-pgrid">' +
          '<label class="ms-field ms-rename-field"><span>名称</span><input type="text" class="ms-rename-inp" data-path="clip.name" value="' + esc(clipName(clip)) + '" maxlength="60" placeholder="输入音效名称"></label>' +
          numRow('开始 (s)', 'clip.start', clip.start.toFixed(3), 0.01, 0) +
          numRow('时长 (s)', 'clip.duration', clip.duration.toFixed(3), 0.01, 0.02) +
          '<div class="ms-field ms-sfx-note"><span>每个声音层包含 波形/滤波、起始/结束频率、时长、音量、起音与开始偏移（与音效合成器字段一致）；「自定义」默认没有声音层</span></div>' +
        '</div>' +
        '<div class="ms-layers">' +
          '<div class="ms-layers-head"><b>音效声音层</b><span>kind · wave/filter · startFreq · endFreq · Q · duration · volume · attack · start</span><button type="button" class="ms-mini add" id="ms-add-voice">+ 添加声音层</button></div>' +
          (voicesHtml || '<div class="ms-sfx-empty">暂无声层（静音）；点击「+ 添加声音层」可自定义音效</div>') +
        '</div>';
      enhanceSelects(panel);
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
          '<button type="button" class="btn btn-outline btn-sm" id="ms-dup-clip"><i class="fa-solid fa-copy"></i> ' + dupLabel + '</button>' +
          '<button type="button" class="btn btn-outline btn-sm" id="ms-del-clip"><i class="fa-solid fa-trash"></i> ' + delLabel + '</button>' +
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
        '<div class="ms-field ms-field-chk"><span>颤音 vibrato</span><label class="switch ms-switch"><input type="checkbox" data-path="patch.vibrato.enabled"' + (v.enabled ? ' checked' : '') + '><span class="slider"></span></label></div>' +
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
    enhanceSelects(panel);
  }

  // ===== 全局自定义选择框（复用 .ip-selector-w / .ip-selector-btn / .ip-selector-menu） =====
  function enhanceSelects(root) {
    if (!root || !root.querySelectorAll) return;
    var sels = root.querySelectorAll('select');
    for (var i = 0; i < sels.length; i++) (function (sel) {
      if (sel.__msEnhanced) { if (sel.__msSync) sel.__msSync(); return; }
      sel.__msEnhanced = true;
      var w = document.createElement('div');
      w.className = 'ip-selector-w ms-ipw';
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'ip-selector-btn';
      var val = document.createElement('span'); val.className = 'ip-selector-val';
      btn.appendChild(val);
      var ic = document.createElement('i'); ic.className = 'fa-solid fa-chevron-down'; btn.appendChild(ic);
      w.appendChild(btn);
      sel.style.display = 'none';
      if (sel.parentNode) sel.parentNode.insertBefore(w, sel.nextSibling);
      function syncVal() {
        var o = sel.options[sel.selectedIndex];
        val.textContent = o ? o.textContent : '';
        var opts = w.querySelectorAll('.ip-selector-opt'); // no-op
      }
      sel.__msSync = syncVal;
      syncVal();
      var menu = null;
      function closeMenu() {
        if (menu && menu.parentNode) menu.parentNode.removeChild(menu);
        menu = null;
        document.removeEventListener('mousedown', outside, true);
      }
      function outside(ev) { if (menu && !w.contains(ev.target) && !menu.contains(ev.target)) closeMenu(); }
      btn.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        if (menu) { closeMenu(); return; }
        menu = document.createElement('div');
        menu.className = 'ip-selector-menu ms-float-menu';
        menu.style.display = 'block';
        for (var k = 0; k < sel.options.length; k++) (function (o) {
          var opt = document.createElement('div');
          opt.className = 'ip-selector-opt' + (o.selected ? ' active' : '');
          opt.textContent = o.textContent;
          opt.addEventListener('click', function (e2) {
            e2.stopPropagation();
            sel.selectedIndex = o.index;
            syncVal();
            closeMenu();
            try { sel.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
            try { sel.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
          });
          menu.appendChild(opt);
        })(sel.options[k]);
        document.body.appendChild(menu);
        var r = btn.getBoundingClientRect();
        menu.style.position = 'fixed';
        menu.style.left = Math.round(r.left) + 'px';
        menu.style.top = Math.round(r.bottom + 4) + 'px';
        menu.style.width = Math.max(r.width, 110) + 'px';
        menu.style.maxHeight = '220px';
        menu.style.overflowY = 'auto';
        menu.style.zIndex = '99995';
        setTimeout(function () { document.addEventListener('mousedown', outside, true); }, 0);
      });
      sel.addEventListener('change', syncVal);
    })(sels[i]);
  }
  function refreshSelectDisplays() {
    var page = pageEl(); if (!page) return;
    var sels = page.querySelectorAll('select');
    for (var i = 0; i < sels.length; i++) { if (sels[i].__msSync) sels[i].__msSync(); }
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
      if (key === 'start') {
        clip.start = findFreeStart(clip.trackId, Math.max(0, Number(val) || 0), clip.duration, [clip.id]);
      } else if (key === 'duration') {
        var nd = Math.max(0.02, Number(val) || 0.5);
        nd = Math.max(0.02, Math.min(nd, maxDurationAt(clip.trackId, clip.start, [clip.id])));
        clip.duration = nd;
      } else if (key === 'name') {
        var nm = String(val == null ? '' : val).slice(0, 60);
        if (nm.trim()) clip.note = nm; else clip.note = (SFX_MAP[clip.sfx] || { name: '音效' }).name;
      }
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
    var lb = e.querySelector('.ms-clip-label');
    if (lb) lb.textContent = clipName(clip);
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
    var dur = Math.max(0.05, 60 / proj.bpm);
    var start = findFreeStart(curTrackId, trackEnd(curTrackId), dur, []);
    var c = { id: 'c' + (nextId++), trackId: curTrackId, start: start, duration: dur, note: NOTES[idx] + oct, patch: defaultPatch(freq) };
    proj.clips.push(c);
    selIds = [c.id]; selId = c.id;
    afterChange(true);
    try { previewClip(c); } catch (e) {}
    var sc = el('ms-timeline-scroll');
    if (sc) { try { sc.scrollLeft = Math.max(0, start * pxPerSec - 60); } catch (e) {} }
  }
  function addSfxFromPreset(sfxId) {
    var preset = SFX_MAP[sfxId];
    if (!preset) return;
    if (!curTrackId || !findTrack(curTrackId)) curTrackId = proj.tracks[0].id;
    var sp = normalizeSfxParams(null, preset);
    var dur = preset.defaultDur || 0.5;
    var start = findFreeStart(curTrackId, trackEnd(curTrackId), dur, []);
    var c = { id: 'c' + (nextId++), trackId: curTrackId, start: start, duration: dur, note: preset.name, kind: 'sfx', sfx: preset.id, sfxParams: sp, patch: defaultPatch(440) };
    proj.clips.push(c);
    selIds = [c.id]; selId = c.id;
    afterChange(true);
    try { previewClip(c); } catch (e) {}
    var sc = el('ms-timeline-scroll');
    if (sc) { try { sc.scrollLeft = Math.max(0, start * pxPerSec - 60); } catch (e) {} }
  }
  var previewCtx = null;
  function getPreviewCtx() {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!previewCtx) previewCtx = new Ctx();
    if (previewCtx.state === 'suspended') { try { previewCtx.resume(); } catch (e) {} }
    return previewCtx;
  }
  function previewClip(clip) {
    if (!clip) return;
    var ctx = getPreviewCtx(); if (!ctx) return;
    var master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    try { buildClip(ctx, clip, ctx.currentTime + 0.02, master); } catch (e) {}
    var dur = Math.max(0.1, Number(clip.duration) || 0.5) + 1.2;
    setTimeout(function () { try { master.disconnect(); } catch (e) {} }, dur * 1000);
  }
  function duplicateClip(clip, toTrackId, atStart) {
    var c = JSON.parse(JSON.stringify(clip));
    c.id = 'c' + (nextId++);
    c.trackId = toTrackId || clip.trackId;
    var desired = atStart != null ? snapSec(atStart) : trackEnd(c.trackId);
    c.start = findFreeStart(c.trackId, desired, c.duration, []);
    proj.clips.push(c);
    selIds = [c.id]; selId = c.id;
    afterChange(true);
    return c;
  }
  function getSelClips() {
    var arr = [];
    selIds.forEach(function (id) { var c = findClip(id); if (c) arr.push(c); });
    return arr;
  }
  function trackIndex(tid) { for (var i = 0; i < proj.tracks.length; i++) if (proj.tracks[i].id === tid) return i; return 0; }
  function ensureTracks(n) { while (proj.tracks.length < n) { proj.tracks.push({ id: 't' + (nextId++), name: '音轨 ' + (proj.tracks.length + 1), mute: false, solo: false, gain: 1 }); } }
  function duplicateClips(list) {
    if (!list || !list.length) return;
    var minStart = Infinity, maxEnd = 0;
    list.forEach(function (c) { minStart = Math.min(minStart, c.start); maxEnd = Math.max(maxEnd, c.start + c.duration); });
    var shift = Math.max(0.05, maxEnd - minStart);
    var newIds = [];
    list.slice().sort(function (a, b) { return trackIndex(a.trackId) - trackIndex(b.trackId) || a.start - b.start; }).forEach(function (clip) {
      var c = JSON.parse(JSON.stringify(clip));
      c.id = 'c' + (nextId++);
      c.start = findFreeStart(c.trackId, clip.start + shift, c.duration, []);
      proj.clips.push(c); newIds.push(c.id);
    });
    selIds = newIds; selId = newIds[0] || null;
    afterChange(true);
  }
  function copyClips(list) {
    if (!list || !list.length) return;
    var minStart = Infinity, minTrack = Infinity;
    list.forEach(function (c) { minStart = Math.min(minStart, c.start); minTrack = Math.min(minTrack, trackIndex(c.trackId)); });
    copied = list.map(function (c) { return { clip: JSON.parse(JSON.stringify(c)), relStart: c.start - minStart, relTrack: trackIndex(c.trackId) - minTrack }; });
  }
  function pasteCopied() {
    if (!copied) return;
    var arr = Array.isArray(copied) ? copied : [{ clip: copied, relStart: 0, relTrack: 0 }];
    if (!curTrackId || !findTrack(curTrackId)) curTrackId = proj.tracks[0].id;
    var baseTrack = trackIndex(curTrackId);
    var baseStart = snapSec(playheadSec());
    var maxRel = 0; arr.forEach(function (it) { if (it.relTrack > maxRel) maxRel = it.relTrack; });
    ensureTracks(baseTrack + maxRel + 1);
    var newIds = [];
    arr.forEach(function (it) {
      var c = JSON.parse(JSON.stringify(it.clip));
      c.id = 'c' + (nextId++);
      c.trackId = proj.tracks[Math.min(proj.tracks.length - 1, baseTrack + (it.relTrack || 0))].id;
      c.start = findFreeStart(c.trackId, baseStart + (it.relStart || 0), c.duration, []);
      proj.clips.push(c); newIds.push(c.id);
    });
    selIds = newIds; selId = newIds[0] || null;
    afterChange(true);
  }
  function deleteClips(ids) {
    if (!ids || !ids.length) return;
    var before = proj.clips.length;
    proj.clips = proj.clips.filter(function (c) { return ids.indexOf(c.id) < 0; });
    if (proj.clips.length === before) return;
    selIds = selIds.filter(function (id) { return ids.indexOf(id) < 0; });
    selId = selIds.length ? selIds[0] : null;
    afterChange(true);
  }
  function deleteClip(id) { deleteClips([id]); }
  function deleteTrack(tid) {
    if (proj.tracks.length <= 1) return;
    proj.tracks = proj.tracks.filter(function (t) { return t.id !== tid; });
    proj.clips = proj.clips.filter(function (c) { return c.trackId !== tid; });
    if (curTrackId === tid) curTrackId = proj.tracks[0].id;
    selIds = selIds.filter(function (id) { return !!findClip(id); });
    selId = selIds.length ? selIds[0] : null;
    afterChange(true);
  }
  function playheadSec() {
    if (live.playing && live.ctx) {
      var e = live.ctx.currentTime - live.startAt;
      if (e > 0) {
        if (proj.loopMode === 'none') return Math.min(live.loopLen, e);
        return live.loopLen > 0 ? (e % live.loopLen) : 0;
      }
    }
    return playPos || 0;
  }

  /* ================= 播放 ================= */
  function attachLiveGroup(arr, ctx, endAt) {
    var g = { nodes: arr, timer: 0 };
    if (!live.groups) live.groups = [];
    live.groups.push(g);
    var wait = Math.max(50, (endAt - ctx.currentTime) * 1000);
    g.timer = setTimeout(function () {
      g.timer = 0;
      var i, n, tid, a, idx;
      for (i = 0; i < g.nodes.length; i++) {
        n = g.nodes[i];
        try { if (n && n.disconnect) n.disconnect(); } catch (e) {}
        if (live.tgByTrack) {
          for (tid in live.tgByTrack) {
            a = live.tgByTrack[tid];
            if (!a) continue;
            idx = a.indexOf(n);
            if (idx >= 0) a.splice(idx, 1);
          }
        }
      }
      var gi = live.groups ? live.groups.indexOf(g) : -1;
      if (gi >= 0) live.groups.splice(gi, 1);
    }, wait);
  }
  function scheduleNext() {
    if (!live.playing || !live.ctx) return;
    var ctx = live.ctx;
    // 提前 1.6 秒调度即将到来的所有循环迭代，避免循环交界处临时创建节点卡顿
    var horizon = ctx.currentTime + 1.6;
    while (live.iter < live.totalIters) {
      var t0 = live.startAt + live.iter * live.loopLen;
      if (live.iter > 0 && t0 > horizon) break;
      var arr = [];
      try { scheduleIteration(ctx, t0, live.master, arr); } catch (e) {}
      // 迭代结束后延迟一段时间断开旧节点，防止无限循环累积节点导致卡顿/无声
      var cleanAt = t0 + Math.max(live.loopLen, 0.25) + (live.maxTail || 0.5) + 2.2;
      attachLiveGroup(arr, ctx, cleanAt);
      live.iter++;
    }
    if (live.iter < live.totalIters) {
      var nextStart = live.startAt + live.iter * live.loopLen;
      var ms = Math.max(50, Math.min(500, (nextStart - ctx.currentTime - 1.2) * 1000));
      live.sched = setTimeout(scheduleNext, ms);
    } else {
      var endAt = live.startAt + live.totalIters * live.loopLen + 0.7;
      var ms2 = Math.max(30, (endAt - ctx.currentTime) * 1000);
      live.sched = setTimeout(function () { if (live.playing) stopPlay(); }, ms2);
    }
  }
  function startPlay(leadSec) {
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
    var from = Math.max(0, Math.min(playPos || 0, Math.max(0, len - 0.005)));
    if ((playPos || 0) >= len - 0.005) from = 0;
    var maxTail = 0.5;
    proj.clips.forEach(function (c2) { maxTail = Math.max(maxTail, clipTail(c2)); });
    live.master = master; live.nodes = []; live.groups = []; live.maxTail = maxTail;
    live.iter = 0; live.totalIters = iters; live.loopLen = len;
    live.startAt = ctx.currentTime + (leadSec == null ? 0.08 : leadSec) - from; live.playing = true;
    live.tgByTrack = {};
    followPlayhead = true;
    scheduleNext();
    updateInfo();
    tickPlayhead();
  }
  function updateLiveTrackGains() {
    if (!live.playing || !live.ctx || !live.tgByTrack) return;
    var ctx = live.ctx;
    var anySolo = proj.tracks.some(function (t) { return t.solo; });
    proj.tracks.forEach(function (t) {
      var arr = live.tgByTrack[t.id] || [];
      var target = (t.mute || (anySolo && !t.solo)) ? 0 : (t.gain == null ? 1 : Number(t.gain));
      for (var i = 0; i < arr.length; i++) {
        try { arr[i].gain.setTargetAtTime(target, ctx.currentTime, 0.015); } catch (e) {}
      }
    });
    // 已删除的音轨：淡出到 0
    Object.keys(live.tgByTrack).forEach(function (tid) {
      var exists = false;
      for (var k = 0; k < proj.tracks.length; k++) if (proj.tracks[k].id === tid) { exists = true; break; }
      if (exists) return;
      var arr = live.tgByTrack[tid] || [];
      for (var i = 0; i < arr.length; i++) {
        try { arr[i].gain.setTargetAtTime(0, ctx.currentTime, 0.02); } catch (e) {}
      }
    });
  }
  function scheduleLiveReschedule() {
    if (!live.playing) return;
    if (liveReschedTimer) clearTimeout(liveReschedTimer);
    liveReschedTimer = setTimeout(function () {
      liveReschedTimer = 0;
      if (!live.playing || !live.ctx) return;
      var pos = playheadSec();
      var wasFollow = followPlayhead;
      stopPlay(true);
      playPos = pos;
      startPlay(0.02);
      followPlayhead = wasFollow;
    }, 90);
  }
  function stopPlayNodes() {
    if (liveReschedTimer) { clearTimeout(liveReschedTimer); liveReschedTimer = 0; }
    if (live.sched) { clearTimeout(live.sched); live.sched = 0; }
    if (live.raf) { cancelAnimationFrame(live.raf); live.raf = 0; }
    var groups = live.groups || [];
    for (var gi = 0; gi < groups.length; gi++) {
      var g = groups[gi];
      if (g.timer) { try { clearTimeout(g.timer); } catch (e0) {} g.timer = 0; }
      var nodes = g.nodes || [];
      for (var i = 0; i < nodes.length; i++) {
        try { if (nodes[i] && nodes[i].stop) nodes[i].stop(); } catch (e) {}
        try { if (nodes[i] && nodes[i].disconnect) nodes[i].disconnect(); } catch (e1) {}
      }
    }
    live.groups = [];
    var legacy = live.nodes || [];
    for (var j = 0; j < legacy.length; j++) { try { if (legacy[j] && legacy[j].stop) legacy[j].stop(); } catch (e) {} }
    live.nodes = [];
    try { if (live.master) live.master.disconnect(); } catch (e) {}
    live.master = null;
    live.playing = false;
    live.tgByTrack = {};
  }
  function pausePlay() {
    if (!live.playing) return;
    var pos = playheadSec();
    var len = live.loopLen || 0;
    stopPlayNodes();
    followPlayhead = false;
    playPos = (proj.loopMode === 'none' && len > 0) ? Math.min(pos, len) : pos;
    if (playPos < 0) playPos = 0;
    movePlayhead(playPos);
    updateInfo();
  }
  function stopPlay(silent) {
    stopPlayNodes();
    followPlayhead = false;
    if (!silent) { playPos = 0; updateInfo(); movePlayhead(0); }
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
    playPos = pos;
    movePlayhead(pos);
    autoFollowPlayhead(pos);
    live.raf = requestAnimationFrame(tickPlayhead);
  }
  function movePlayhead(sec) {
    var p = el('ms-playhead');
    if (p) p.style.left = (Math.max(0, sec) * pxPerSec) + 'px';
  }
  function autoFollowPlayhead(pos) {
    if (!followPlayhead) return;
    var sc = el('ms-timeline-scroll');
    if (!sc) return;
    // 轨道头固定宽度 150px：让播放头位于可视轨道区域的水平中心
    var headW = 150;
    var visW = Math.max(80, sc.clientWidth - headW);
    var maxScroll = Math.max(0, sc.scrollWidth - sc.clientWidth);
    var target = Math.max(0, Math.min(maxScroll, pos * pxPerSec - visW / 2));
    if (Math.abs(sc.scrollLeft - target) > 0.5) {
      autoScrollAt = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      sc.scrollLeft = target;
    }
  }
  function seekTo(sec) {
    var len = loopLen();
    sec = Math.max(0, Math.min(Number(sec) || 0, Math.max(0, len - 0.005)));
    playPos = sec;
    movePlayhead(sec);
    followPlayhead = true;
    if (live.playing) { stopPlayNodes(); startPlay(); }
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
    stopPlay(true);
    if (!proj.clips.length) { await msAlert('导出音频', '还没有片段，请先点击预设添加'); return; }
    var Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Ctx) { await msAlert('导出音频', '当前环境不支持离线渲染'); return; }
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
      if (res && res.ok) { await msAlert('导出完成', '已导出：' + res.path); }
      else if (res && res.needFfmpeg) { await msAlert('导出失败', 'ffmpeg 下载失败，无法导出 ' + fmt.toUpperCase() + '：' + (res.error || '请检查网络后重试')); }
      else if (res && res.canceled) {}
      else await msAlert('导出失败', '导出失败：' + ((res && res.error) || '未知错误'));
    } catch (e) { await msAlert('导出失败', '导出失败：' + ((e && e.message) || e)); }
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-file-export"></i> 导出音频'; }
  }
  async function exportProject() {
    var apiObj = api();
    if (!apiObj.musicExportProject) { await msAlert('导出工程', '当前版本不支持导出工程'); return; }
    var obj = stateObj(); obj.savedAt = new Date().toISOString();
    var res = await apiObj.musicExportProject(JSON.stringify(obj, null, 2), '音乐工程');
    if (res && res.ok) await msAlert('导出完成', '已导出工程：' + res.path);
    else if (res && !res.canceled) await msAlert('导出失败', '导出失败：' + ((res && res.error) || '未知错误'));
  }
  async function importProject() {
    var apiObj = api();
    if (!apiObj.musicImportProject) { await msAlert('导入工程', '当前版本不支持导入工程'); return; }
    var res = await apiObj.musicImportProject();
    if (!res || !res.ok) { if (res && !res.canceled) await msAlert('导入失败', '导入失败：' + (res.error || '')); return; }
    try {
      var o = JSON.parse(res.jsonText);
      proj = sanitizeProj(o);
      selId = null; selIds = []; playPos = 0;
      curTrackId = proj.tracks.length ? proj.tracks[0].id : null;
      savedJson = ''; // 导入内容视为未保存的新工程
      stopPlay(true);
      renderTimeline(); renderPanel(); updateInfo(); updateDirtyHint();
      try { localStorage.setItem(DRAFT, serialize()); } catch (e) {}
    } catch (e) { await msAlert('导入失败', '工程文件解析失败：' + ((e && e.message) || e)); }
  }
  async function newProject() {
    var ok = await msConfirm('新建工程', '新建工程将清空当前内容（可先导出工程备份），确定继续？', '新建');
    if (!ok) return;
    stopPlay(true);
    proj = newProj(); selId = null; selIds = []; playPos = 0; curTrackId = proj.tracks[0].id; nextId = 2;
    savedJson = serialize();
    try { localStorage.removeItem(DRAFT); localStorage.setItem(STORE, savedJson); } catch (e) {}
    renderTimeline(); movePlayhead(0); renderPanel(); updateInfo(); updateDirtyHint();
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
    el('ms-play').addEventListener('click', function () { if (live.playing) pausePlay(); else startPlay(); });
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
    // 预设分类 / 音效 / 音调
    el('ms-presets').addEventListener('click', function (e) {
      var sb = e.target.closest ? e.target.closest('[data-sfx]') : null;
      if (sb) { addSfxFromPreset(sb.getAttribute('data-sfx')); return; }
      var b = e.target.closest ? e.target.closest('[data-note]') : null;
      if (b) addClipFromPreset(parseInt(b.getAttribute('data-note'), 10));
    });
  }

  function bindTimeline() {
    // 轨道头按钮
    el('ms-rows').addEventListener('click', function (e) {
      var t = e.target;
      var m = t.closest ? t.closest('[data-tmute]') : null;
      if (m) { var tr = findTrack(m.getAttribute('data-tmute')); if (tr) { tr.mute = !tr.mute; afterChange(true, true); } return; }
      var s2 = t.closest ? t.closest('[data-tsolo]') : null;
      if (s2) { var tr2 = findTrack(s2.getAttribute('data-tsolo')); if (tr2) { tr2.solo = !tr2.solo; afterChange(true, true); } return; }
      var d = t.closest ? t.closest('[data-tdel]') : null;
      if (d) { deleteTrack(d.getAttribute('data-tdel')); return; }
      var h = t.closest ? t.closest('.ms-track-head') : null;
      if (h) selectTrack(h.getAttribute('data-track-head'));
    });
    // 片段点击 / 多选 / 拖拽 / 框选
    el('ms-rows').addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      if (e.target.closest && e.target.closest('[data-tmute],[data-tsolo],[data-tdel],.ms-track-head')) return;
      var clipEl = e.target.closest ? e.target.closest('.ms-clip') : null;
      if (clipEl) {
        var clip = findClip(clipEl.getAttribute('data-clip-id'));
        if (!clip) return;
        e.preventDefault();
        if (e.ctrlKey || e.metaKey) { selectClip(clip.id, true); return; }
        if (!isSel(clip.id)) setSels([clip.id]);
        else { selId = clip.id; renderPanel(); }
        selectTrack(clip.trackId);
        var cs = document.querySelectorAll('.ms-clip');
        for (var ci = 0; ci < cs.length; ci++) cs[ci].classList.toggle('selected', isSel(cs[ci].getAttribute('data-clip-id')));
        if (e.target.closest('.ms-clip-rz')) beginResize(e, clip, clipEl);
        else beginMove(e, clip, clipEl);
        return;
      }
      if (!e.target.closest || !e.target.closest('.ms-lane,.ms-track-row,#ms-rows')) return;
      if (e.target.closest('.ms-ghost-track')) return;
      e.preventDefault();
      beginBoxSelect(e);
    });
    // 页面右键菜单（拦截全局默认菜单，显示音乐合成器右键菜单）
    var page = pageEl();
    if (page) {
      page.addEventListener('contextmenu', function (e) {
        if (e.target.closest && e.target.closest('input,textarea')) return;
        e.preventDefault();
        e.stopPropagation();
        var clipEl = e.target.closest ? e.target.closest('.ms-clip') : null;
        if (clipEl) {
          var clip = findClip(clipEl.getAttribute('data-clip-id'));
          if (clip) {
            if (!isSel(clip.id)) setSels([clip.id]);
            selectTrack(clip.trackId);
            showClipMenu(e.clientX, e.clientY, clip);
            return;
          }
        }
        showDefaultMenu(e.clientX, e.clientY);
      });
    }
    // 播放时跟随居中：手动滚动（滚轮/滚动条/触摸）后停止跟随，直到暂停或重新播放
    var scEl = el('ms-timeline-scroll');
    if (scEl) {
      var stopFollowByManual = function () { followPlayhead = false; };
      scEl.addEventListener('wheel', stopFollowByManual, { passive: true });
      scEl.addEventListener('touchstart', stopFollowByManual, { passive: true });
      scEl.addEventListener('pointerdown', function (ev) { if (ev.target === scEl) stopFollowByManual(); });
      scEl.addEventListener('scroll', function () {
        if (!followPlayhead) return;
        var now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (now - autoScrollAt > 120) followPlayhead = false;
      }, { passive: true });
    }
    // 标尺点击 / 拖动：快速跳转播放头到指定位置
    var ruler = el('ms-ruler');
    if (ruler) {
      var rulerSeeking = false;
      var rulerSeekAt = function (ev) {
        var r = ruler.getBoundingClientRect();
        var sec = snapSec(Math.max(0, (ev.clientX - r.left) / pxPerSec));
        seekTo(sec);
      };
      ruler.addEventListener('mousedown', function (ev) {
        if (ev.button !== 0) return;
        ev.preventDefault();
        rulerSeeking = true;
        rulerSeekAt(ev);
      });
      window.addEventListener('mousemove', function (ev) { if (rulerSeeking) rulerSeekAt(ev); });
      window.addEventListener('mouseup', function () { rulerSeeking = false; });
    }
    window.addEventListener('mousemove', onDragMove);
    window.addEventListener('mouseup', onDragUp);
  }

  function beginBoxSelect(e) {
    var sx = e.clientX, sy = e.clientY, moved = false;
    var box = document.createElement('div');
    box.className = 'ms-select-box';
    box.style.left = sx + 'px'; box.style.top = sy + 'px';
    box.style.width = '0px'; box.style.height = '0px';
    document.body.appendChild(box);
    function mv(ev) {
      var dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
      var l = Math.min(sx, ev.clientX), t = Math.min(sy, ev.clientY);
      box.style.left = l + 'px'; box.style.top = t + 'px';
      box.style.width = Math.abs(dx) + 'px'; box.style.height = Math.abs(dy) + 'px';
    }
    function up(ev) {
      window.removeEventListener('mousemove', mv, true);
      window.removeEventListener('mouseup', up, true);
      try { box.remove(); } catch (er) {}
      var rows = el('ms-rows'); if (!rows) return;
      if (!moved) { if (!ev.ctrlKey && !ev.metaKey) setSels([]); return; }
      var l = Math.min(sx, ev.clientX), t = Math.min(sy, ev.clientY), r = Math.max(sx, ev.clientX), b = Math.max(sy, ev.clientY);
      var hits = [];
      var cs = rows.querySelectorAll('.ms-clip');
      for (var i = 0; i < cs.length; i++) {
        var rc = cs[i].getBoundingClientRect();
        if (rc.right >= l && rc.left <= r && rc.bottom >= t && rc.top <= b) hits.push(cs[i].getAttribute('data-clip-id'));
      }
      if (ev.ctrlKey || ev.metaKey) hits = selIds.concat(hits.filter(function (id) { return !isSel(id); }));
      setSels(hits);
    }
    window.addEventListener('mousemove', mv, true);
    window.addEventListener('mouseup', up, true);
  }

  function beginMove(e, clip, clipEl) {
    var r = clipEl.getBoundingClientRect();
    var list = getSelClips();
    if (!list.length || !isSel(clip.id)) list = [clip];
    list.sort(function (a, b) { return trackIndex(a.trackId) - trackIndex(b.trackId) || a.start - b.start; });
    var minTrack = Infinity;
    list.forEach(function (c) { minTrack = Math.min(minTrack, trackIndex(c.trackId)); });
    dragState = {
      type: 'move', clip: clip, el: clipEl, ox: e.clientX - r.left, oy: e.clientY - r.top,
      clips: list.map(function (c) { return { clip: c, oldStart: c.start, relTrack: trackIndex(c.trackId) - minTrack }; }),
      minTrack: minTrack, anchorOldTrack: trackIndex(clip.trackId), anchorStart: clip.start,
      relAnchor: trackIndex(clip.trackId) - minTrack, ghosts: [], ghostTracks: [], baseIdx: null, deltaStart: 0
    };
    clipEl.classList.add('dragging');
    list.forEach(function (c) {
      var g = document.createElement('div');
      g.className = 'ms-clip ms-ghost';
      g.style.width = Math.max(14, c.duration * pxPerSec) + 'px';
      g.innerHTML = '<div class="ms-clip-label">' + esc(clipName(c)) + '</div>';
      dragState.ghosts.push(g);
    });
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
  function ensureGhostTracks(n) {
    var holder = el('ms-rows');
    if (!holder) return [];
    dragState.ghostTracks = dragState.ghostTracks || [];
    while (dragState.ghostTracks.length < n) {
      var div = document.createElement('div');
      div.className = 'ms-track-row ms-ghost-track';
      div.innerHTML = '<div class="ms-track-head ghost"><span class="ms-track-name"><i class="fa-solid fa-plus"></i> 松开创建新音轨</span></div><div class="ms-lane" style="width:100%"></div>';
      holder.appendChild(div);
      dragState.ghostTracks.push(div);
    }
    while (dragState.ghostTracks.length > n) {
      var last = dragState.ghostTracks.pop();
      try { last.remove(); } catch (e) {}
    }
    return dragState.ghostTracks;
  }
  function placeGhost(target, e, clip) {
    if (!dragState || !dragState.ghosts) return;
    var rowsEl = el('ms-rows'); if (!rowsEl) return;
    var existingCount = proj.tracks.length;
    var targetIdx;
    var isNewTarget = !!(target && target.type === 'new');
    if (isNewTarget) targetIdx = existingCount;
    else if (target && target.row) targetIdx = trackIndex(target.row.getAttribute('data-track-id'));
    else return;
    var baseIdx = isNewTarget ? existingCount : (targetIdx - dragState.relAnchor);
    var maxRel = 0; dragState.clips.forEach(function (it) { if (it.relTrack > maxRel) maxRel = it.relTrack; });
    var maxIdx = baseIdx + maxRel;
    var extraNeeded = Math.max(0, maxIdx + 1 - existingCount);
    ensureGhostTracks(extraNeeded);
    // 找到锚点目标轨的 lane 以计算水平吸附
    var anchorTargetIdx = baseIdx + dragState.relAnchor;
    var anchorLane = null;
    if (anchorTargetIdx < existingCount) {
      var rowEl = rowsEl.querySelector('.ms-track-row[data-track-id="' + proj.tracks[anchorTargetIdx].id + '"]');
      anchorLane = rowEl ? rowEl.querySelector('.ms-lane') : null;
    } else if (dragState.ghostTracks[anchorTargetIdx - existingCount]) {
      anchorLane = dragState.ghostTracks[anchorTargetIdx - existingCount].querySelector('.ms-lane');
    }
    if (!anchorLane) return;
    var rect = anchorLane.getBoundingClientRect();
    var newStart = snapSec(Math.max(0, (e.clientX - rect.left - dragState.ox) / pxPerSec));
    var deltaStart = newStart - dragState.anchorStart;
    dragState.baseIdx = baseIdx;
    dragState.deltaStart = deltaStart;
    dragState.newStart = newStart;
    for (var i = 0; i < dragState.clips.length; i++) {
      var it = dragState.clips[i], g = dragState.ghosts[i];
      var tidx = baseIdx + it.relTrack;
      var lane = null;
      if (tidx < existingCount) {
        var row = rowsEl.querySelector('.ms-track-row[data-track-id="' + proj.tracks[tidx].id + '"]');
        lane = row ? row.querySelector('.ms-lane') : null;
      } else if (dragState.ghostTracks[tidx - existingCount]) {
        lane = dragState.ghostTracks[tidx - existingCount].querySelector('.ms-lane');
      }
      if (!lane) { try { g.remove(); } catch (er) {} continue; }
      if (g.parentNode !== lane) lane.appendChild(g);
      var st = Math.max(0, it.oldStart + deltaStart);
      g.style.left = (st * pxPerSec) + 'px';
    }
  }
  function clearMoveGhosts() {
    if (!dragState) return;
    (dragState.ghosts || []).forEach(function (g) { try { g.remove(); } catch (e) {} });
    (dragState.ghostTracks || []).forEach(function (t) { try { t.remove(); } catch (e) {} });
    dragState.ghosts = []; dragState.ghostTracks = [];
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
      var cap = maxDurationAt(dragState.clip.trackId, dragState.clip.start, [dragState.clip.id]);
      if (nd > cap) nd = Math.max(0.02, cap);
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
      clearMoveGhosts();
      ds.el.classList.remove('dragging');
      if (ds.baseIdx != null && typeof ds.deltaStart === 'number') {
        var maxRel = 0;
        ds.clips.forEach(function (it) { if (it.relTrack > maxRel) maxRel = it.relTrack; });
        ensureTracks(ds.baseIdx + maxRel + 1);
        var movingIds = ds.clips.map(function (it) { return it.clip.id; });
        ds.clips.slice().sort(function (a, b) { return a.relTrack - b.relTrack || a.oldStart - b.oldStart; }).forEach(function (it) {
          var idx = ds.baseIdx + it.relTrack;
          if (idx < 0) idx = 0;
          if (idx >= proj.tracks.length) idx = proj.tracks.length - 1;
          it.clip.trackId = proj.tracks[idx].id;
          var want = Math.max(0, snapSec(Number((it.oldStart + ds.deltaStart).toFixed(6))));
          it.clip.start = findFreeStart(it.clip.trackId, want, it.clip.duration, movingIds);
        });
        var anchorNewIdx = ds.baseIdx + ds.relAnchor;
        if (anchorNewIdx >= 0 && anchorNewIdx < proj.tracks.length) curTrackId = proj.tracks[anchorNewIdx].id;
        afterChange(true);
      }
    } else if (ds.type === 'resize') {
      ds.el.classList.remove('resizing');
      afterChange(true);
    }
    dragState = null;
  }

  function showMsMenu(x, y, items) {
    var old = document.getElementById('ms-menu');
    if (old) old.remove();
    var m = document.createElement('div');
    m.id = 'ms-menu'; m.className = 'ms-menu';
    var any = false;
    items.forEach(function (it) {
      if (!it) {
        if (any) { var sep = document.createElement('div'); sep.className = 'ms-menu-sep'; m.appendChild(sep); }
        return;
      }
      any = true;
      var d = document.createElement('div');
      d.className = 'ms-menu-item' + (it.danger ? ' danger' : '') + (it.disabled ? ' disabled' : '');
      if (it.disabled) d.setAttribute('disabled', '');
      d.textContent = it.label;
      if (!it.disabled) {
        d.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
        d.addEventListener('click', function (ev) {
          ev.stopPropagation();
          close();
          try { it.act(); } catch (err) {}
        });
      }
      m.appendChild(d);
    });
    m.style.left = x + 'px'; m.style.top = y + 'px';
    document.body.appendChild(m);
    var rc = m.getBoundingClientRect();
    if (x + rc.width > window.innerWidth - 4) m.style.left = Math.max(4, x - rc.width) + 'px';
    if (y + rc.height > window.innerHeight - 4) m.style.top = Math.max(4, y - rc.height) + 'px';
    function close() { try { m.remove(); } catch (e) {} document.removeEventListener('mousedown', outside, true); }
    function outside(ev) { if (!m.contains(ev.target)) close(); }
    setTimeout(function () { document.addEventListener('mousedown', outside, true); }, 0);
  }
  function copiedTip(n) {
    try { if (window.showToast) window.showToast('音乐合成器', '已复制 ' + n + ' 个片段', 'success', 1600, false); } catch (e) {}
  }
  function showDefaultMenu(x, y) {
    showMsMenu(x, y, [
      { label: live.playing ? '暂停播放' : '播放', act: function () { if (live.playing) pausePlay(); else startPlay(); } },
      { label: '停止', act: function () { stopPlay(); } },
      null,
      { label: '粘贴到播放头', disabled: !copied, act: pasteCopied },
      { label: '全选片段', disabled: !proj.clips.length, act: function () { setSels(proj.clips.map(function (c) { return c.id; })); } },
      { label: '取消选择', disabled: !selIds.length, act: function () { setSels([]); } },
      { label: '添加音轨', act: function () {
        var id = 't' + (nextId++);
        proj.tracks.push({ id: id, name: '音轨 ' + (proj.tracks.length + 1), mute: false, solo: false, gain: 1 });
        curTrackId = id; afterChange(true);
      } },
      { label: '新建工程', act: newProject }
    ]);
  }
  function showClipMenu(x, y, clip) {
    var list = getSelClips();
    if (!list.length || !isSel(clip.id)) list = [clip];
    var n = list.length;
    showMsMenu(x, y, [
      { label: n > 1 ? ('复制选中 ' + n + ' 个片段（向后拼接）') : '复制片段（向后拼接）', act: function () { duplicateClips(list); } },
      { label: n > 1 ? ('复制选中 ' + n + ' 个到剪贴板') : '复制到剪贴板', act: function () { copyClips(list); copiedTip(n); } },
      { label: '粘贴到播放头', disabled: !copied, act: pasteCopied },
      { label: '全选片段', act: function () { setSels(proj.clips.map(function (c) { return c.id; })); } },
      { label: '取消选择', act: function () { setSels([]); } },
      null,
      { label: n > 1 ? ('删除选中 ' + n + ' 个片段') : '删除片段', danger: true, act: function () { deleteClips(selIds.slice()); } }
    ]);
  }

  function bindSplitter() {
    var sp = el('ms-splitter'), panel = el('ms-panel');
    var body = document.querySelector('#ms-page .ms-body');
    if (!sp || !panel) return;
    try {
      var saved = parseInt(localStorage.getItem('msPanelHeight') || '0', 10);
      if (saved > 80) panel.style.height = saved + 'px';
    } catch (e) {}
    function clampH(h) {
      var bh = body ? body.clientHeight : 500;
      var minH = 100;
      var maxH = Math.max(minH + 20, Math.min(bh * 0.7, bh - 150));
      return Math.max(minH, Math.min(maxH, h));
    }
    var drag = null;
    sp.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      e.preventDefault();
      drag = { y: e.clientY, h: panel.getBoundingClientRect().height };
      try { sp.setPointerCapture(e.pointerId); } catch (er) {}
      sp.classList.add('dragging');
      document.body.classList.add('ms-splitting');
    });
    sp.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var nh = clampH(drag.h + (drag.y - e.clientY));
      panel.style.height = nh + 'px';
    });
    function end() {
      if (!drag) return;
      drag = null;
      sp.classList.remove('dragging');
      document.body.classList.remove('ms-splitting');
      try { localStorage.setItem('msPanelHeight', String(Math.round(panel.getBoundingClientRect().height))); } catch (er) {}
    }
    sp.addEventListener('pointerup', end);
    sp.addEventListener('pointercancel', end);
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
      var vi = e.target.getAttribute ? e.target.getAttribute('data-voice') : null;
      var vk = e.target.getAttribute ? e.target.getAttribute('data-vk') : null;
      if (vi != null && vk) {
        if (!clip.sfxParams || !Array.isArray(clip.sfxParams.voices)) clip.sfxParams = normalizeSfxParams(null, SFX_MAP[clip.sfx] || SFX_PRESETS[0]);
        var vi2 = parseInt(vi, 10);
        var vo = clip.sfxParams.voices[vi2];
        if (!vo) return;
        if (vk === 'kind' || vk === 'wave' || vk === 'filter') vo[vk] = e.target.value;
        else vo[vk] = Number(e.target.value);
        clip.sfxParams.voices[vi2] = normalizeSfxVoice(vo);
        if (vk === 'kind') { renderPanel(); }
        updateClipDom(clip); waveRefreshFor(clip); afterChange(false);
        return;
      }
      if (!path) return;
      var val = e.target.type === 'checkbox' ? e.target.checked : (e.target.tagName === 'SELECT' ? e.target.value : e.target.value);
      setPath(clip, path, val);
      updateClipDom(clip); waveRefreshFor(clip); afterChange(false, path === 'clip.name');
      if (path === 'clip.start' || path === 'clip.duration') { var ne = document.querySelector('.ms-panel-head .ms-ph-note'); if (ne) ne.textContent = clip.start.toFixed(2) + 's – ' + (clip.start + clip.duration).toFixed(2) + 's'; }
      if (path === 'clip.name') { var hb = document.querySelector('.ms-panel-head b'); if (hb) hb.innerHTML = (clip.kind === 'sfx' ? '<i class="fa-solid fa-volume-high"></i> ' : '<i class="fa-solid fa-sliders"></i> ') + esc(clipName(clip)) + ' · ' + (clip.kind === 'sfx' ? '音效片段' : '片段参数'); }
    });
    panel.addEventListener('click', function (e) {
      var clip = findClip(selId); if (!clip) return;
      var t = e.target;
      if (t.closest && t.closest('#ms-dup-clip')) { duplicateClips(getSelClips()); return; }
      if (t.closest && t.closest('#ms-del-clip')) { deleteClips(selIds.slice()); return; }
      if (t.closest && t.closest('#ms-add-voice')) {
        if (!clip.sfxParams || !Array.isArray(clip.sfxParams.voices)) clip.sfxParams = { voices: [] };
        clip.sfxParams.voices.push(voiceTone({ wave: 'sine', startFreq: 440, endFreq: 440, duration: 0.3, volume: 0.3, attack: 0.005, start: 0 }));
        renderPanel(); waveRefreshFor(clip); afterChange(false); return;
      }
      var rmv = t.closest ? t.closest('[data-rm-voice]') : null;
      if (rmv) {
        var rvi = parseInt(rmv.getAttribute('data-rm-voice'), 10);
        if (clip.sfxParams && Array.isArray(clip.sfxParams.voices) && rvi >= 0 && rvi < clip.sfxParams.voices.length) {
          clip.sfxParams.voices.splice(rvi, 1);
          renderPanel(); waveRefreshFor(clip); afterChange(false);
        }
        return;
      }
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
        } else { msAlert('片段参数', '至少保留一个音色层'); }
        return;
      }
      if (t.closest && t.closest('#ms-json-apply')) {
        try {
          var obj = JSON.parse(el('ms-json-ta').value);
          clip.patch = sanitizeProj({ tracks: proj.tracks, clips: [{ trackId: proj.tracks[0].id, start: 0, duration: 1, patch: obj }], bpm: proj.bpm }).clips[0].patch;
          renderPanel(); waveRefreshFor(clip); afterChange(false);
        } catch (er) { msAlert('JSON 解析失败', 'JSON 解析失败：' + ((er && er.message) || er)); }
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
    try { localStorage.removeItem(DRAFT); } catch (e) {}
    if (window.__widgetsBuildGrid) window.__widgetsBuildGrid();
  }
  function showConfirm() {
    msDialog({
      title: '未保存的更改',
      message: '当前工程有未保存的更改，退出前是否保存到工程缓存？也可以导出工程文件备份。',
      dismissValue: null,
      buttons: [
        { text: '取消', cls: 'btn-outline', value: null },
        { text: '不保存退出', cls: 'btn-outline', value: 'nosave' },
        { text: '保存并退出', cls: 'btn-primary', primary: true, value: 'save' }
      ]
    }).then(function (act) {
      if (act === 'save') {
        var j = serialize();
        try { localStorage.setItem(STORE, j); localStorage.removeItem(DRAFT); } catch (e) {}
        savedJson = j;
        leavePage();
      } else if (act === 'nosave') {
        try { localStorage.removeItem(DRAFT); } catch (e) {}
        leavePage();
      }
    });
  }

  /* ================= 键盘快捷键 ================= */
  function onKeyDown(e) {
    if (!pageEl()) return;
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    var mod = e.ctrlKey || e.metaKey;
    if (mod && (e.key === 'd' || e.key === 'D')) {
      e.preventDefault();
      var list = getSelClips(); if (list.length) duplicateClips(list);
    } else if (mod && (e.key === 'c' || e.key === 'C')) {
      var lc = getSelClips(); if (lc.length) { e.preventDefault(); copyClips(lc); copiedTip(lc.length); }
    } else if (mod && (e.key === 'v' || e.key === 'V')) {
      if (copied) { e.preventDefault(); pasteCopied(); }
    } else if (mod && (e.key === 'a' || e.key === 'A')) {
      if (proj.clips.length) { e.preventDefault(); setSels(proj.clips.map(function (c) { return c.id; })); }
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (selIds.length) { e.preventDefault(); deleteClips(selIds.slice()); }
    } else if (e.code === 'Space') {
      e.preventDefault();
      if (live.playing) pausePlay(); else startPlay();
    }
  }

  function open() {
    if (!buildPage()) return;
    loadState();
    renderPresets();
    bindToolbar();
    bindTimeline();
    bindPanel();
    bindSplitter();
    renderTimeline();
    renderPanel();
    enhanceSelects(pageEl());
    updateInfo();
    updateDirtyHint();
    document.removeEventListener('keydown', onKeyDown);
    document.addEventListener('keydown', onKeyDown);
  }
  window.openMusicSynth = open;
})();
