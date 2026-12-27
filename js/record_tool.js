/* 作业上传系统 小工具 - 录制工具（desktopCapturer + MediaRecorder） */
(function () {
  'use strict';
  function el(id) { return document.getElementById(id); }
  function api() { return window.electronAPI || {}; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fmtSize(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  }
  function toast(msg, type) {
    try { if (window.showToast) window.showToast('录制工具', String(msg || ''), type || 'info', 3600, true); } catch (e) {}
    var st = el('rec-status');
    if (st && msg) st.textContent = String(msg);
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtDur(ms) {
    var s = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    return pad2(Math.floor(s / 3600)) + ':' + pad2(Math.floor((s % 3600) / 60)) + ':' + pad2(s % 60);
  }

  var state = {
    config: { saveDir: '' },
    audioEnabled: true,
    audioStatus: '',
    audioAvailable: false,
    systemAudioAvailable: false,
    micEnabled: false,
    micAvailable: false,
    audioGain: null,
    micStream: null,
    micNode: null,
    micGain: null,
    paused: false,
    pausedAt: 0,
    pauseAccum: 0,
    sources: [],
    loading: false,
    source: null,
    sourceStream: null,
    audioStream: null,
    audioCtx: null,
    audioNode: null,
    audioDest: null,
    videoEl: null,
    canvas: null,
    outW: 0,
    outH: 0,
    curSrcW: 0,
    curSrcH: 0,
    compStream: null,
    drawTimer: 0,
    fps: 0,
    fpsTs: 0,
    fpsCount: 0,
    sourceLost: false,
    preparePromise: null,
    recording: false,
    saving: false,
    recorder: null,
    chunkChain: Promise.resolve(),
    startedAt: 0,
    elapsed: 0,
    timerId: 0,
    recFile: null,
    lastResult: null,
    pickPending: false,
    selection: null,
    listenerBound: false
  };

  /* ============ 页面渲染 ============ */
  function render() {
    var page = el('page-widgets');
    if (!page) return;
    page.innerHTML =
      '<div class="widget-view open rec-root" id="rec-root">' +
        '<div class="ss-topbar">' +
          '<div class="ss-topbar-left">' +
            '<span class="ss-back" id="rec-back" title="返回小工具"><i class="fa-solid fa-arrow-left"></i></span>' +
            '<span class="ss-title">录制工具</span>' +
          '</div>' +
          '<div class="ss-topbar-right">' +
            '<button type="button" class="ss-btn" id="rec-custom-btn" title="在全屏画面中悬停窗口或拖动框选区域"><i class="fa-solid fa-crosshairs"></i><span>自定义录制</span></button>' +
          '</div>' +
        '</div>' +
        '<div class="ss-body">' +
          '<div class="ss-toolbar">' +
            '<div class="ss-dir-row">' +
              '<span class="ss-dir-label"><i class="fa-solid fa-folder"></i> 保存目录</span>' +
              '<span class="ss-dir-path" id="rec-dir-text">--</span>' +
              '<button type="button" class="ss-btn ss-btn-sm" id="rec-dir-btn"><i class="fa-solid fa-pen-to-square"></i> 更改目录</button>' +
              '<button type="button" class="ss-btn ss-btn-sm" id="rec-open-dir-btn"><i class="fa-solid fa-folder-open"></i> 打开目录</button>' +
            '</div>' +
            '<div class="rec-audio-row">' +
              '<span class="ss-dir-label" title="录制系统播放的声音（整机声音）"><i class="fa-solid fa-volume-high"></i> 录制声音</span>' +
              '<label class="switch ss-switch"><input type="checkbox" id="rec-audio-chk" checked><span class="slider"></span></label>' +
              '<span class="ss-dir-label" style="margin-left:10px;" title="启用麦克风"><i class="fa-solid fa-microphone"></i> 启用麦克风</span>' +
              '<label class="switch ss-switch"><input type="checkbox" id="rec-mic-chk"><span class="slider"></span></label>' +
            '</div>' +
          '</div>' +
          '<div class="ss-preview-card">' +
            '<div class="ss-preview-head">' +
              '<span class="ss-preview-title"><i class="fa-solid fa-display"></i> 输出源预览</span>' +
              '<span class="ss-preview-meta" id="rec-meta">未选择捕获源</span>' +
              '<button type="button" class="ss-btn ss-btn-sm" id="rec-refresh-btn"><i class="fa-solid fa-rotate"></i> 刷新窗口</button>' +
            '</div>' +
            '<div class="rec-preview-body" id="rec-preview-body">' +
              '<div class="rec-preview-empty" id="rec-preview-empty"><i class="fa-solid fa-video"></i><div>选择下方窗口，或点击「自定义录制」悬停窗口 / 框选区域</div></div>' +
            '</div>' +
            '<div class="rec-controls">' +
              '<button type="button" class="ss-btn ss-btn-primary" id="rec-start-btn" disabled><i class="fa-solid fa-circle"></i><span>开始录制</span></button>' +
              '<button type="button" class="ss-btn rec-stop-btn" id="rec-stop-btn" disabled><i class="fa-solid fa-square"></i><span>停止录制</span></button>' +
              '<span class="rec-timer" id="rec-timer">00:00:00</span>' +
              '<span class="rec-status" id="rec-status"></span>' +
            '</div>' +
            '<div class="rec-last" id="rec-last" style="display:none;">' +
              '<i class="fa-solid fa-film"></i>' +
              '<span id="rec-last-name"></span>' +
              '<button type="button" class="ss-btn ss-btn-sm" id="rec-last-open"><i class="fa-solid fa-folder-open"></i> 打开目录</button>' +
            '</div>' +
          '</div>' +
          '<div class="ss-section-head">' +
            '<span class="ss-section-title"><i class="fa-solid fa-window-restore"></i> 可捕获的窗口</span>' +
            '<span class="ss-section-sub" id="rec-win-count"></span>' +
          '</div>' +
          '<div class="ss-grid" id="rec-grid"></div>' +
        '</div>' +
      '</div>';
  }

  function attachPreview() {
    var body = el('rec-preview-body');
    var empty = el('rec-preview-empty');
    if (!body) return;
    if (state.canvas && state.source) {
      state.canvas.style.display = '';
      if (state.canvas.parentNode !== body) body.appendChild(state.canvas);
      if (empty) empty.style.display = 'none';
    } else {
      if (empty) empty.style.display = '';
      if (state.canvas) state.canvas.style.display = 'none';
    }
  }

  function loadConfig() {
    if (!api().recordGetConfig) return;
    api().recordGetConfig().then(function (r) {
      if (!r || !r.ok) return;
      state.config.saveDir = r.saveDir || '';
      var dt = el('rec-dir-text');
      if (dt) dt.textContent = r.saveDir || '--';
    }).catch(function () {});
  }

  function loadSources(manual) {
    if (state.loading) return;
    if (!api().recordListSources) { renderGridErr('当前环境不支持窗口列表'); return; }
    state.loading = true;
    var cnt = el('rec-win-count'); if (cnt) cnt.textContent = '加载中…';
    api().recordListSources().then(function (r) {
      state.loading = false;
      if (r && r.ok) {
        state.sources = r.sources || [];
        renderGrid();
        if (manual) toast('窗口列表已刷新', 'success');
      } else {
        state.sources = [];
        renderGridErr((r && r.error) || '获取窗口列表失败');
      }
    }).catch(function (e) {
      state.loading = false;
      state.sources = [];
      renderGridErr((e && e.message) || '获取窗口列表失败');
    });
  }

  function renderGridErr(msg) {
    var grid = el('rec-grid');
    if (!grid) return;
    var cnt = el('rec-win-count'); if (cnt) cnt.textContent = '';
    grid.innerHTML = '<div class="ss-empty"><i class="fa-solid fa-triangle-exclamation"></i><div>' + esc(msg || '获取窗口列表失败') + '</div><span>请检查后点击「刷新窗口」重试</span></div>';
  }

  function renderGrid() {
    var grid = el('rec-grid');
    if (!grid) return;
    var cnt = el('rec-win-count');
    var busy = state.recording || state.saving;
    if (cnt) cnt.textContent = state.sources.length ? ('共 ' + state.sources.length + ' 个窗口 · 点击卡片选择为捕获源') : '';
    if (!state.sources.length) {
      grid.innerHTML = '<div class="ss-empty"><i class="fa-solid fa-window-restore"></i><div>没有可捕获的窗口</div><span>请打开要录制的窗口后点击「刷新窗口」</span></div>';
      return;
    }
    var selKey = state.source && state.source.kind === 'window' ? state.source.key : '';
    grid.innerHTML = state.sources.map(function (w, i) {
      var sel = !!(selKey && selKey === w.id);
      return '<button type="button" class="ss-win' + (sel ? ' is-selected' : '') + (busy ? ' is-busy' : '') + '" data-i="' + i + '" title="' + esc((w.exe ? w.exe + ' - ' : '') + (w.name || '')) + '">' +
        '<div class="ss-win-thumb">' +
          (w.thumbnail ? '<img src="' + esc(w.thumbnail) + '" alt="" draggable="false">' : '<i class="fa-solid fa-window-maximize" style="font-size:26px;color:var(--text-secondary);"></i>') +
        '</div>' +
        '<div class="ss-win-info">' +
          '<div class="ss-win-name">' +
            (w.icon ? '<img class="ss-win-ico" src="' + esc(w.icon) + '" alt="">' : '<i class="fa-solid fa-window-maximize"></i>') +
            '<span>' + esc(w.name || '窗口') + '</span>' +
          '</div>' +
          '<div class="ss-win-sub">' + esc(w.exe || '窗口') + '</div>' +
        '</div>' +
      '</button>';
    }).join('');
  }

  /* ============ 捕获与合成 ============ */
  function resolveDesc(desc) {
    if (!api().recordResolveSource) return Promise.resolve(Object.assign({}, desc, { sourceId: '', missing: true, resolveError: '当前环境不支持' }));
    return api().recordResolveSource({
      type: desc.kind === 'window' ? 'window' : 'screen',
      hwnd: desc.hwnd || 0,
      title: desc.title || '',
      exe: desc.exe || '',
      displayId: desc.displayId || 0
    }).then(function (r) {
      if (r && r.ok && r.sourceId) {
        desc.sourceId = r.sourceId;
        desc.missing = false;
        desc.resolveError = '';
      } else {
        desc.sourceId = '';
        desc.missing = true;
        desc.resolveError = (r && r.error) || '未找到捕获源';
      }
      return desc;
    }).catch(function (e) {
      desc.sourceId = '';
      desc.missing = true;
      desc.resolveError = (e && e.message) || '未找到捕获源';
      return desc;
    });
  }

  function openCaptureStream(desc) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) return Promise.resolve(false);
    if (!api().recordArmCapture) return Promise.resolve(false);
    state.systemAudioAvailable = false;
    function tryOnce(audio) {
      return Promise.resolve(api().recordArmCapture({ sourceId: desc.sourceId, audio: !!audio })).then(function (r) {
        if (!r || !r.ok) return null;
        return navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: !!audio }).then(function (stream) {
          return { stream: stream, audio: !!audio };
        }).catch(function () { return null; });
      });
    }
    return tryOnce(true).then(function (r) {
      if (!r) return tryOnce(false);
      return r;
    }).then(function (r) {
      if (state.source !== desc) {
        if (r && r.stream) { try { r.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} }
        return false;
      }
      if (!r || !r.stream) return false;
      var st = r.stream;
      var vTracks = st.getVideoTracks();
      if (!vTracks.length) {
        try { st.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
        return false;
      }
      state.sourceStream = st;
      var vTrack = vTracks[0];
      vTrack.addEventListener('ended', function () {
        if (state.source === desc) onSourceLost();
      });
      var v = document.createElement('video');
      v.muted = true;
      v.autoplay = true;
      v.playsInline = true;
      v.setAttribute('playsinline', '');
      try { v.srcObject = new MediaStream(vTracks); } catch (e) { v.srcObject = st; }
      state.videoEl = v;
      try { var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
      var aTracks = st.getAudioTracks();
      if (aTracks.length) {
        if (setupAudioGraph(new MediaStream(aTracks))) {
          state.systemAudioAvailable = true;
        }
      }
      return true;
    }).catch(function () { return false; });
  }

  function ensureAudioGraph() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      if (!state.audioCtx) state.audioCtx = new AC();
      if (state.audioCtx.state === 'suspended') { try { state.audioCtx.resume(); } catch (e) {} }
      if (!state.audioDest) state.audioDest = state.audioCtx.createMediaStreamDestination();
      return true;
    } catch (e) { return false; }
  }

  function setupAudioGraph(stream) {
    try {
      if (!ensureAudioGraph()) { state.systemAudioAvailable = false; return false; }
      try { if (state.audioNode) state.audioNode.disconnect(); } catch (e) {}
      try { if (state.audioGain) state.audioGain.disconnect(); } catch (e) {}
      var src = state.audioCtx.createMediaStreamSource(stream);
      var g = state.audioCtx.createGain();
      g.gain.value = state.audioEnabled ? 1 : 0;
      src.connect(g);
      g.connect(state.audioDest);
      state.audioStream = stream;
      state.audioNode = src;
      state.audioGain = g;
      state.systemAudioAvailable = true;
      return true;
    } catch (e) {
      state.systemAudioAvailable = false;
      return false;
    }
  }

  function stopSystemAudioGraph() {
    try { if (state.audioStream) state.audioStream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); } catch (e) {}
    try { if (state.audioNode) state.audioNode.disconnect(); } catch (e) {}
    try { if (state.audioGain) state.audioGain.disconnect(); } catch (e) {}
    state.audioStream = null;
    state.audioNode = null;
    state.audioGain = null;
    state.systemAudioAvailable = false;
  }

  function stopMic() {
    try { if (state.micStream) state.micStream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); } catch (e) {}
    try { if (state.micNode) state.micNode.disconnect(); } catch (e) {}
    try { if (state.micGain) state.micGain.disconnect(); } catch (e) {}
    state.micStream = null;
    state.micNode = null;
    state.micGain = null;
    state.micAvailable = false;
  }

  function stopAudio() {
    stopSystemAudioGraph();
    stopMic();
    try {
      if (state.audioDest) {
        var ats = state.audioDest.stream.getAudioTracks() || [];
        for (var i = 0; i < ats.length; i++) {
          try { if (state.compStream) state.compStream.removeTrack(ats[i]); } catch (e) {}
          try { ats[i].stop(); } catch (e) {}
        }
      }
    } catch (e) {}
    state.audioDest = null;
  }

  function startMic() {
    if (state.micStream) return Promise.resolve(true);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { state.micAvailable = false; return Promise.resolve(false); }
    return navigator.mediaDevices.getUserMedia({ audio: true, video: false }).then(function (stream) {
      if (!state.micEnabled) {
        try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
        state.micAvailable = false;
        return false;
      }
      try {
        if (!ensureAudioGraph()) throw new Error('AudioContext unavailable');
        var src = state.audioCtx.createMediaStreamSource(stream);
        var g = state.audioCtx.createGain();
        g.gain.value = 1;
        src.connect(g);
        g.connect(state.audioDest);
        state.micStream = stream;
        state.micNode = src;
        state.micGain = g;
        state.micAvailable = true;
        return true;
      } catch (e) {
        try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e2) {}
        state.micAvailable = false;
        return false;
      }
    }).catch(function () { state.micAvailable = false; return false; });
  }

  function setSystemAudioEnabled(on) {
    state.audioEnabled = !!on;
    try { if (state.audioGain) state.audioGain.gain.value = state.audioEnabled ? 1 : 0; } catch (e) {}
    try {
      if (state.audioStream) state.audioStream.getAudioTracks().forEach(function (t) { try { t.enabled = state.audioEnabled; } catch (e) {} });
    } catch (e) {}
    syncControls();
    syncMeta();
    pushHudState();
  }

  function toggleMic() {
    state.micEnabled = !state.micEnabled;
    if (!state.micEnabled) {
      stopMic();
      syncControls();
      syncMeta();
      pushHudState();
      return;
    }
    syncControls();
    syncMeta();
    pushHudState();
    if (!state.source || state.source.missing) return;
    startMic().then(function (ok) {
      if (!ok && state.micEnabled) {
        state.micEnabled = false;
        stopMic();
        toast('麦克风不可用或未授权', 'warning');
      }
      syncControls();
      syncMeta();
      pushHudState();
    });
  }

  function startCompose() {
    if (!state.canvas) {
      state.canvas = document.createElement('canvas');
      state.canvas.className = 'rec-canvas';
      state.canvas.width = 1280;
      state.canvas.height = 720;
    }
    if (state.canvas.width <= 0) state.canvas.width = 1280;
    if (state.canvas.height <= 0) state.canvas.height = 720;
    attachPreview();
    if (!state.compStream) {
      try { state.compStream = state.canvas.captureStream(30); } catch (e) { state.compStream = null; }
    }
    if (state.compStream) {
      try {
        if (ensureAudioGraph()) {
          var at = (state.audioDest.stream.getAudioTracks() || [])[0];
          if (at && state.compStream.getAudioTracks().indexOf(at) < 0) state.compStream.addTrack(at);
        }
      } catch (e) {}
    }
  }

  function onSourceLost() {
    if (state.sourceLost) return;
    state.sourceLost = true;
    toast('捕获源已断开，正在输出黑屏', 'warning');
    syncMeta();
  }

  function stopCapture() {
    stopDrawLoop();
    stopAudio();
    state.pendingAudioTrack = null;
    try { if (state.sourceStream) state.sourceStream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); } catch (e) {}
    state.sourceStream = null;
    try { if (state.videoEl) { try { state.videoEl.pause(); } catch (e) {} state.videoEl.srcObject = null; } } catch (e) {}
    state.videoEl = null;
    try { if (state.compStream) state.compStream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); } catch (e) {}
    state.compStream = null;
    state.sourceLost = false;
    state.audioAvailable = false;
  }

  function drawFrame() {
    var c = state.canvas;
    if (!c) return;
    var ctx = c.getContext('2d');
    if (!ctx) return;
    var v = state.videoEl;
    var crop = state.source && state.source.crop;
    var sw = 0, sh = 0, sx = 0, sy = 0;
    var srcOk = !state.sourceLost && v && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0;
    if (srcOk) {
      if (crop) {
        sx = crop.x; sy = crop.y;
        sw = Math.min(crop.w, Math.max(0, v.videoWidth - sx));
        sh = Math.min(crop.h, Math.max(0, v.videoHeight - sy));
        if (sw <= 0 || sh <= 0) srcOk = false;
      } else {
        sx = 0; sy = 0; sw = v.videoWidth; sh = v.videoHeight;
      }
    }
    if (srcOk) {
      // 输出分辨率只增不减：窗口/源尺寸变化时保留历史最大分辨率，较小画面居中补黑边
      var needW = Math.max(state.outW, sw);
      var needH = Math.max(state.outH, sh);
      state.outW = needW;
      state.outH = needH;
      if (c.width !== needW || c.height !== needH) { c.width = needW; c.height = needH; }
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, needW, needH);
      var dx = Math.round((needW - sw) / 2);
      var dy = Math.round((needH - sh) / 2);
      try { ctx.drawImage(v, sx, sy, sw, sh, dx, dy, sw, sh); } catch (e) {}
      state.curSrcW = sw;
      state.curSrcH = sh;
      state.fpsCount++;
    } else {
      var bw = state.outW || 1280;
      var bh = state.outH || 720;
      if (c.width !== bw || c.height !== bh) { c.width = bw; c.height = bh; }
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, bw, bh);
    }
    var now = Date.now();
    if (now - state.fpsTs >= 500) {
      state.fps = Math.round(state.fpsCount * 1000 / Math.max(1, now - state.fpsTs));
      state.fpsCount = 0;
      state.fpsTs = now;
      syncMeta();
    }
  }

  function startDrawLoop() {
    stopDrawLoop();
    state.fpsTs = Date.now();
    state.fpsCount = 0;
    state.drawTimer = setInterval(drawFrame, 33);
    drawFrame();
  }

  function stopDrawLoop() {
    if (state.drawTimer) { clearInterval(state.drawTimer); state.drawTimer = 0; }
  }

  /* ============ 捕获源选择 ============ */
  function setSource(desc) {
    if (state.recording || state.saving) {
      toast('录制中无法切换捕获源，请先停止录制', 'warning');
      return Promise.resolve(false);
    }
    stopCapture();
    state.source = desc;
    state.sourceLost = false;
    state.curSrcW = 0;
    state.curSrcH = 0;
    state.outW = 0;
    state.outH = 0;
    state.fps = 0;
    state.fpsCount = 0;
    state.fpsTs = Date.now();
    state.audioStatus = state.audioEnabled ? '等待捕获源' : '未开启';
    if (state.canvas) {
      state.canvas.width = 1280;
      state.canvas.height = 720;
      try {
        var c2 = state.canvas.getContext('2d');
        if (c2) { c2.fillStyle = '#000'; c2.fillRect(0, 0, 1280, 720); }
      } catch (e) {}
    }
    attachPreview();
    renderGrid();
    syncControls();
    syncMeta();
    state.preparePromise = resolveDesc(desc).then(function () {
      if (state.source !== desc) return false;
      if (desc.missing || !desc.sourceId) {
        state.sourceLost = true;
        startCompose();
        startDrawLoop();
        syncMeta();
        pushHudState();
        return true;
      }
      return openCaptureStream(desc).then(function (ok) {
        if (state.source !== desc) return false;
        if (!ok) state.sourceLost = true;
        startCompose();
        startDrawLoop();
        if (state.micEnabled && !state.micStream && !desc.missing) {
          return startMic().then(function () { syncMeta(); pushHudState(); return true; });
        }
        syncMeta();
        pushHudState();
        return true;
      });
    });
    return state.preparePromise;
  }

  function applyPick(payload, autoStart) {
    if (state.recording || state.saving) {
      toast('正在录制中，请先停止录制', 'warning');
      return;
    }
    state.selection = (payload && payload.selection && payload.selection.w && payload.selection.h) ? payload.selection : null;
    var type = payload.type || 'region';
    var desc = null;
    if (type === 'window') {
      desc = {
        kind: 'window', key: 'pick-window', hwnd: Number(payload.hwnd) || 0,
        title: payload.title || '', exe: payload.exe || '',
        label: ((payload.exe ? payload.exe + ' - ' : '') + (payload.title || '窗口')).slice(0, 60),
        crop: null
      };
    } else {
      var sf = Number(payload.scaleFactor || payload.scale) || 1;
      if (type === 'region') {
        var rx = Math.max(0, Math.round(Number(payload.x) || 0));
        var ry = Math.max(0, Math.round(Number(payload.y) || 0));
        var rw = Math.max(1, Math.round(Number(payload.w) || 0));
        var rh = Math.max(1, Math.round(Number(payload.h) || 0));
        desc = {
          kind: 'region', key: 'pick-region', displayId: payload.displayId || 0, scaleFactor: sf,
          crop: { x: Math.round(rx * sf), y: Math.round(ry * sf), w: Math.max(1, Math.round(rw * sf)), h: Math.max(1, Math.round(rh * sf)) },
          label: '区域 ' + Math.round(rw * sf) + ' × ' + Math.round(rh * sf),
          hwnd: 0, title: '', exe: ''
        };
      } else {
        desc = {
          kind: 'fullscreen', key: 'pick-fullscreen', displayId: payload.displayId || 0, scaleFactor: sf,
          crop: null, label: '全屏', hwnd: 0, title: '', exe: ''
        };
      }
    }
    setSource(desc).then(function () {
      if (autoStart) startRecording();
    });
  }

  function startCustomPick() {
    if (state.recording || state.saving) { toast('录制中无法重新选择捕获源，请先停止录制', 'warning'); return; }
    if (state.pickPending) return;
    if (!api().recordStartOverlay) { toast('当前环境不支持自定义录制', 'error'); return; }
    state.pickPending = true;
    toast('请在画面中悬停窗口或拖动框选区域', 'info');
    api().recordStartOverlay().then(function (r) {
      if (r && r.ok === false) {
        state.pickPending = false;
        toast(r.error || '启动选取失败', 'error');
      }
    }).catch(function (e) {
      state.pickPending = false;
      toast((e && e.message) || '启动选取失败', 'error');
    });
  }

  /* ============ 录制 ============ */
  function pickMime() {
    var list = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    if (!window.MediaRecorder) return '';
    for (var i = 0; i < list.length; i++) {
      try { if (MediaRecorder.isTypeSupported(list[i])) return list[i]; } catch (e) {}
    }
    return 'video/webm';
  }

  function startRecording() {
    if (state.recording || state.saving) return;
    if (!state.source) { toast('请先选择捕获源', 'warning'); return; }
    if (!window.MediaRecorder || !api().recordStart || !api().recordChunk || !api().recordFinish) {
      toast('当前环境不支持录制', 'error');
      return;
    }
    var mime = pickMime();
    if (!mime) { toast('当前环境不支持录制', 'error'); return; }
    state.saving = true;
    syncControls();
    syncMeta('正在准备录制…');
    var timerEl = el('rec-timer'); if (timerEl) timerEl.textContent = '00:00:00';
    var prep = state.preparePromise || Promise.resolve();
    Promise.race([prep, new Promise(function (res) { setTimeout(res, 2500); })]).then(function () {
      if (state.recording) return;
      startCompose();
      if (!state.compStream) {
        state.saving = false;
        toast('无法创建录制流', 'error');
        syncControls();
        return;
      }
      api().recordStart().then(function (r) {
        if (!r || !r.ok) {
          state.saving = false;
          try { api().recordSetActive && api().recordSetActive(false); } catch (e) {}
          toast((r && r.error) || '创建录制文件失败', 'error');
          showAppWindow();
          syncControls();
          syncMeta();
          return;
        }
        state.recFile = r;
        try {
          var rec = new MediaRecorder(state.compStream, { mimeType: mime, videoBitsPerSecond: 8000000 });
          state.chunkChain = Promise.resolve();
          rec.ondataavailable = function (e) {
            if (e.data && e.data.size) {
              state.chunkChain = state.chunkChain.then(function () { return e.data.arrayBuffer(); }).then(function (buf) {
                try { api().recordChunk(buf); } catch (err) {}
              }).catch(function () {});
            }
          };
          rec.onerror = function (e) {
            var msg = (e && e.error && e.error.message) || '未知错误';
            toast('录制出错：' + msg, 'error');
          };
          rec.onstop = function () { finishRecording(); };
          state.recorder = rec;
          state.recording = true;
          state.saving = false;
          state.paused = false;
          state.pausedAt = 0;
          state.pauseAccum = 0;
          state.startedAt = Date.now();
          state.elapsed = 0;
          state.lastResult = null;
          updateResultCard();
          try { api().recordSetActive && api().recordSetActive(true); } catch (e) {}
          rec.start(1000);
          startTimer();
          syncControls();
          syncMeta();
          try { if (api().recordHudOpen) api().recordHudOpen(state.selection || null); } catch (e) {}
          pushHudState();
          toast('开始录制', 'success');
        } catch (e) {
          state.saving = false;
          try { api().recordCancel && api().recordCancel(); } catch (e2) {}
          try { api().recordSetActive && api().recordSetActive(false); } catch (e2) {}
          toast('启动录制失败：' + ((e && e.message) || e), 'error');
          showAppWindow();
          syncControls();
          syncMeta();
        }
      }).catch(function (e) {
        state.saving = false;
        try { api().recordSetActive && api().recordSetActive(false); } catch (e2) {}
        toast('创建录制文件失败：' + ((e && e.message) || e), 'error');
        showAppWindow();
        syncControls();
        syncMeta();
      });
    });
  }

  function stopRecording() {
    if (!state.recording || !state.recorder) return;
    state.recording = false;
    state.saving = true;
    stopTimer();
    try { if (state.recorder.state !== 'inactive') state.recorder.stop(); } catch (e) {}
    syncControls();
    syncMeta();
    pushHudState();
    var st = el('rec-status'); if (st) st.textContent = '正在保存录制文件…';
  }

  function finishRecording() {
    state.recorder = null;
    var st = el('rec-status'); if (st) st.textContent = '正在保存录制文件…';
    state.chunkChain.then(function () {
      return api().recordFinish ? api().recordFinish() : Promise.resolve({ ok: false, error: '当前环境不支持' });
    }).then(function (r) {
      state.saving = false;
      state.paused = false;
      try { api().recordSetActive && api().recordSetActive(false); } catch (e) {}
      try { if (api().recordHudClose) api().recordHudClose(); } catch (e) {}
      if (r && r.ok) {
        state.lastResult = r;
        updateResultCard();
        toast('录制已保存：' + (r.name || ''));
        // 录制完成后停止预览并重置当前源，再用内置视频播放器加载播放
        try { stopCapture(); } catch (e) {}
        state.source = null;
        state.outW = 0;
        state.outH = 0;
        state.curSrcW = 0;
        state.curSrcH = 0;
        state.fps = 0;
        state.recording = false;
        state.saving = false;
        syncControls();
        syncMeta();
        attachPreview();
        renderGrid();
        if (st) st.textContent = '';
        showAppWindow();
        if (window.openVideoPlayer) {
          try { window.openVideoPlayer(r.path); } catch (e) {}
        }
      } else {
        if (st) st.textContent = '保存失败：' + ((r && r.error) || '');
        toast('保存录制失败：' + ((r && r.error) || ''), 'error');
        showAppWindow();
        syncControls();
        syncMeta();
      }
    }).catch(function (e) {
      state.saving = false;
      state.paused = false;
      try { api().recordSetActive && api().recordSetActive(false); } catch (e2) {}
      try { if (api().recordHudClose) api().recordHudClose(); } catch (e2) {}
      if (st) st.textContent = '保存失败：' + ((e && e.message) || e);
      toast('保存录制失败', 'error');
      showAppWindow();
      syncControls();
      syncMeta();
    });
  }

  function showAppWindow() {
    try { if (api().recordShowApp) api().recordShowApp(); } catch (e) {}
  }
  function currentElapsed() {
    if (!state.startedAt) return state.elapsed || 0;
    if (!state.recording) return state.elapsed || 0;
    var base = state.paused ? state.pausedAt : Date.now();
    return Math.max(0, base - state.startedAt - (state.pauseAccum || 0));
  }
  function pushHudState() {
    try {
      if (!api().recordHudUpdate) return;
      api().recordHudUpdate({
        recording: !!state.recording,
        paused: !!state.paused,
        elapsed: currentElapsed(),
        sysAudio: !!state.audioEnabled,
        sysAudioOk: !!state.systemAudioAvailable,
        mic: !!state.micEnabled,
        micOk: !!state.micAvailable,
        finalizing: !!(state.saving && !state.recording)
      });
    } catch (e) {}
  }
  function startTimer() {
    stopTimerInterval();
    state.elapsed = 0;
    state.paused = false;
    state.pausedAt = 0;
    state.pauseAccum = 0;
    tickTimer();
    state.timerId = setInterval(tickTimer, 250);
  }
  function stopTimer() {
    var now = state.paused ? state.pausedAt : Date.now();
    if (state.startedAt) state.elapsed = Math.max(0, now - state.startedAt - (state.pauseAccum || 0));
    stopTimerInterval();
    tickTimer();
  }
  function stopTimerInterval() {
    if (state.timerId) { clearInterval(state.timerId); state.timerId = 0; }
  }
  function tickTimer() {
    var t = el('rec-timer');
    if (t) t.textContent = fmtDur(currentElapsed());
    if (state.recording) pushHudState();
  }
  function togglePause() {
    if (!state.recording || !state.recorder) return;
    try {
      if (state.paused) {
        state.recorder.resume();
        state.paused = false;
        state.pauseAccum = (state.pauseAccum || 0) + Math.max(0, Date.now() - state.pausedAt);
        state.pausedAt = 0;
      } else {
        state.recorder.pause();
        state.paused = true;
        state.pausedAt = Date.now();
      }
      syncControls();
      syncMeta();
      pushHudState();
    } catch (e) {}
  }

  /* ============ 界面同步 ============ */
  function syncControls() {
    var busy = state.recording || state.saving;
    var startBtn = el('rec-start-btn');
    if (startBtn) startBtn.disabled = busy || !state.source;
    var stopBtn = el('rec-stop-btn');
    if (stopBtn) stopBtn.disabled = !state.recording;
    var customBtn = el('rec-custom-btn');
    if (customBtn) customBtn.disabled = busy;
    var achk = el('rec-audio-chk');
    if (achk) { achk.checked = !!state.audioEnabled; achk.disabled = !!state.saving; }
    var mchk = el('rec-mic-chk');
    if (mchk) { mchk.checked = !!state.micEnabled; mchk.disabled = !!state.saving; }
    var dirBtn = el('rec-dir-btn'); if (dirBtn) dirBtn.disabled = busy;
    var refBtn = el('rec-refresh-btn'); if (refBtn) refBtn.disabled = busy;
    var tm = el('rec-timer'); if (tm) tm.classList.toggle('rec-live', !!state.recording && !state.paused);
    var grid = el('rec-grid');
    if (grid) {
      var cards = grid.querySelectorAll('.ss-win');
      for (var i = 0; i < cards.length; i++) cards[i].classList.toggle('is-busy', busy);
    }
  }

  function audioSummary() {
    if (!state.source || state.source.missing) {
      return '录制声音 ' + (state.audioEnabled ? '待连接' : '关') + ' · 麦克风 ' + (state.micEnabled ? '开' : '关');
    }
    var sysTxt = !state.audioEnabled ? '关' : (state.systemAudioAvailable ? '开' : '不可用');
    var micTxt = state.micEnabled ? (state.micAvailable ? '开' : '连接中…') : '关';
    return '录制声音 ' + sysTxt + ' · 麦克风 ' + micTxt;
  }

  function syncMeta(extra) {
    var m = el('rec-meta');
    if (!m) return;
    if (extra) { m.textContent = extra; return; }
    if (!state.source) { m.textContent = '未选择捕获源'; return; }
    var parts = [];
    if (state.source.label) parts.push(state.source.label);
    if (state.outW && state.outH) parts.push('输出 ' + state.outW + ' × ' + state.outH);
    if (state.source.crop) parts.push('区域 ' + state.source.crop.w + ' × ' + state.source.crop.h);
    else if (state.curSrcW && state.curSrcH) parts.push('源 ' + state.curSrcW + ' × ' + state.curSrcH);
    if (state.fps) parts.push(state.fps + ' FPS');
    parts.push('音频：' + audioSummary());
    if (state.sourceLost) parts.push('捕获源已断开，输出黑屏');
    if (state.recording) parts.push('● 录制中');
    else if (state.saving) parts.push('保存中…');
    m.textContent = parts.join(' · ');
  }

  function updateResultCard() {
    var box = el('rec-last'), nm = el('rec-last-name');
    if (!box || !nm) return;
    if (state.lastResult && state.lastResult.ok) {
      box.style.display = 'flex';
      nm.textContent = (state.lastResult.name || '') +
        (state.lastResult.size ? (' · ' + fmtSize(state.lastResult.size)) : '') +
        (state.lastResult.dir ? (' · ' + state.lastResult.dir) : '');
      nm.title = state.lastResult.path || '';
    } else {
      box.style.display = 'none';
    }
  }

  /* ============ 事件 ============ */
  function onGridClick(e) {
    var card = e.target && e.target.closest ? e.target.closest('.ss-win') : null;
    if (!card) return;
    if (state.recording || state.saving) { toast('录制中无法切换捕获源，请先停止录制', 'warning'); return; }
    var idx = parseInt(card.getAttribute('data-i'), 10);
    var w = state.sources[idx];
    if (!w) return;
    state.selection = null;
    var desc = {
      kind: 'window', key: w.id, hwnd: w.hwnd, title: w.name || '', exe: w.exe || '',
      label: ((w.exe ? w.exe + ' - ' : '') + (w.name || '窗口')).slice(0, 60),
      crop: null
    };
    setSource(desc).then(function () {
      toast('已选择捕获源：' + (w.name || w.exe || '窗口'), 'info');
    });
  }

  function bind() {
    var back = el('rec-back');
    if (back) back.addEventListener('click', function () {
      if (state.recording || state.saving) { toast('正在录制中，请先停止录制', 'warning'); return; }
      try { if (window.playSoundFx) window.playSoundFx('dialogOut'); } catch (e) {}
      if (window.__widgetsBuildGrid) window.__widgetsBuildGrid();
    });
    var customBtn = el('rec-custom-btn');
    if (customBtn) customBtn.addEventListener('click', startCustomPick);
    var dirBtn = el('rec-dir-btn');
    if (dirBtn) dirBtn.addEventListener('click', function () {
      if (state.recording || state.saving) return;
      if (!api().recordPickDir) return;
      api().recordPickDir().then(function (r) {
        if (r && r.ok) {
          state.config.saveDir = r.saveDir || '';
          var dt = el('rec-dir-text'); if (dt) dt.textContent = state.config.saveDir || '--';
          toast('保存目录已更改', 'success');
        } else if (r && !r.canceled) {
          toast((r && r.error) || '更改目录失败', 'error');
        }
      }).catch(function () {});
    });
    var openBtn = el('rec-open-dir-btn');
    if (openBtn) openBtn.addEventListener('click', function () { if (api().recordOpenDir) api().recordOpenDir(); });
    var refBtn = el('rec-refresh-btn');
    if (refBtn) refBtn.addEventListener('click', function () {
      if (state.recording || state.saving) return;
      loadSources(true);
    });
    var achk = el('rec-audio-chk');
    if (achk) achk.addEventListener('change', function () {
      if (state.saving) { achk.checked = !!state.audioEnabled; return; }
      setSystemAudioEnabled(!!achk.checked);
    });
    var mchk = el('rec-mic-chk');
    if (mchk) mchk.addEventListener('change', function () {
      if (state.saving) { mchk.checked = !!state.micEnabled; return; }
      if (!!mchk.checked !== !!state.micEnabled) toggleMic();
      else syncControls();
    });
    var startBtn = el('rec-start-btn');
    if (startBtn) startBtn.addEventListener('click', function () { startRecording(); });
    var stopBtn = el('rec-stop-btn');
    if (stopBtn) stopBtn.addEventListener('click', function () { stopRecording(); });
    var grid = el('rec-grid');
    if (grid) grid.addEventListener('click', onGridClick);
    var lastOpen = el('rec-last-open');
    if (lastOpen) lastOpen.addEventListener('click', function () { if (api().recordOpenDir) api().recordOpenDir(); });
  }

  function handleRecordSource(payload) {
    state.pickPending = false;
    if (!el('rec-root')) { if (window.openRecordTool) window.openRecordTool(); }
    applyPick(payload || {}, true);
  }
  window.__recApplySourceFromMain = handleRecordSource;

  function ensureListener() {
    if (state.listenerBound) return;
    if (!api().onRecordSource) return;
    state.listenerBound = true;
    api().onRecordSource(function (payload) {
      handleRecordSource(payload || {});
    });
    if (api().onRecordPickCancelled) {
      api().onRecordPickCancelled(function () {
        state.pickPending = false;
        if (el('rec-root')) { toast('已取消选取', 'info'); syncControls(); }
      });
    }
    if (api().onRecordHudAction) {
      api().onRecordHudAction(function (act) {
        if (act === 'stop') { if (state.recording) stopRecording(); }
        else if (act === 'pause') { togglePause(); }
        else if (act === 'sound') { setSystemAudioEnabled(!state.audioEnabled); }
        else if (act === 'mic') { toggleMic(); }
      });
    }
  }

  window.openRecordTool = function () {
    ensureListener();
    try { if (window.playSoundFx) window.playSoundFx('dialogIn'); } catch (e) {}
    render();
    bind();
    loadConfig();
    loadSources();
    attachPreview();
    syncControls();
    syncMeta();
    updateResultCard();
    tickTimer();
  };

  if (document.readyState !== 'loading') ensureListener();
  else document.addEventListener('DOMContentLoaded', ensureListener);
})();
