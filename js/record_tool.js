/* 作业上传系统 小工具 - 录制工具（主进程 ffmpeg 直接录制 MP4，渲染进程仅预览 + 音频采集） */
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
    config: { saveDir: '', fps: 60, crf: 16, maxBitrate: 30 },
    audioEnabled: true,
    micEnabled: false,
    systemAudioAvailable: false,
    micAvailable: false,
    paused: false,
    pausedAt: 0,
    pauseAccum: 0,
    sources: [],
    displays: [],
    loading: false,
    source: null,
    sourceLost: false,
    preparePromise: null,
    recording: false,
    saving: false,
    startedAt: 0,
    elapsed: 0,
    timerId: 0,
    lastResult: null,
    pickPending: false,
    selection: null,
    showMouse: true,
    sourcesTimer: 0,
    listenerBound: false,
    previewUrl: '',
    previewHasFrame: false,
    audioRecs: null,
    audioStarts: null,
    recStartedAt: 0,
    frameReady: false,
    frameWaiters: [],
    optDocBound: false,
    fps: 60,
    crf: 16,
    maxBitrate: 30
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
              '<span class="ss-dir-label" style="margin-left:10px;" title="录制时不显示鼠标指针"><i class="fa-solid fa-arrow-pointer"></i> 隐藏鼠标指针</span>' +
              '<label class="switch ss-switch"><input type="checkbox" id="rec-hidecursor-chk"><span class="slider"></span></label>' +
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
            '<div class="rec-opt-row" id="rec-opt-row">' +
              '<span class="rec-opt-label" title="画质（越靠右画质越好、文件越大）"><i class="fa-solid fa-wand-magic-sparkles"></i> 画质</span>' +
              '<div class="ip-selector-w rec-opt-dd" id="rec-quality-w" data-key="quality">' +
                '<button type="button" class="ip-selector-btn" id="rec-quality-btn"><span class="ip-selector-val">高清</span><i class="fa-solid fa-chevron-down"></i></button>' +
                '<div class="ip-selector-menu" id="rec-quality-menu" style="display:none;">' + recDdOpts('quality') + '</div>' +
              '</div>' +
              '<span class="rec-opt-label" style="margin-left:12px;" title="录制输出帧率"><i class="fa-solid fa-gauge-high"></i> 帧率</span>' +
              '<div class="ip-selector-w rec-opt-dd" id="rec-fps-w" data-key="fps">' +
                '<button type="button" class="ip-selector-btn" id="rec-fps-btn"><span class="ip-selector-val">60 FPS</span><i class="fa-solid fa-chevron-down"></i></button>' +
                '<div class="ip-selector-menu" id="rec-fps-menu" style="display:none;">' + recDdOpts('fps') + '</div>' +
              '</div>' +
              '<span class="rec-opt-label" style="margin-left:12px;" title="码率上限（Mbps），限制视频最大码率"><i class="fa-solid fa-sliders"></i> 码率上限</span>' +
              '<div class="ip-selector-w rec-opt-dd" id="rec-bitrate-w" data-key="bitrate">' +
                '<button type="button" class="ip-selector-btn" id="rec-bitrate-btn"><span class="ip-selector-val">30 Mbps</span><i class="fa-solid fa-chevron-down"></i></button>' +
                '<div class="ip-selector-menu" id="rec-bitrate-menu" style="display:none;">' + recDdOpts('bitrate') + '</div>' +
              '</div>' +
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

  function previewImg() {
    var img = el('rec-preview-img');
    if (!img) {
      img = document.createElement('img');
      img.id = 'rec-preview-img';
      img.className = 'rec-canvas';
      img.alt = '';
      img.draggable = false;
    }
    return img;
  }
  function attachPreview() {
    var body = el('rec-preview-body');
    var empty = el('rec-preview-empty');
    if (!body) return;
    if (state.source) {
      var img = previewImg();
      if (img.parentNode !== body) body.appendChild(img);
      img.style.display = state.previewHasFrame ? '' : 'none';
      if (empty) empty.style.display = state.previewHasFrame ? 'none' : '';
    } else {
      if (empty) empty.style.display = '';
      var old = el('rec-preview-img');
      if (old && old.parentNode) old.parentNode.removeChild(old);
    }
  }
  function clearPreview() {
    state.previewHasFrame = false;
    if (state.previewUrl) { try { URL.revokeObjectURL(state.previewUrl); } catch (e) {} state.previewUrl = ''; }
    var img = el('rec-preview-img');
    if (img) { try { img.removeAttribute('src'); } catch (e) {} img.style.display = 'none'; }
    attachPreview();
  }
  function showPreviewJpeg(buf) {
    try {
      if (!state.source) return;
      var blob = new Blob([buf], { type: 'image/jpeg' });
      var url = URL.createObjectURL(blob);
      var img = previewImg();
      var old = state.previewUrl;
      state.previewUrl = url;
      img.onload = function () { if (old) { try { URL.revokeObjectURL(old); } catch (e) {} } };
      img.src = url;
      if (!state.frameReady) {
        state.frameReady = true;
        var ws = state.frameWaiters || [];
        state.frameWaiters = [];
        for (var i = 0; i < ws.length; i++) { try { ws[i](true); } catch (e) {} }
      }
      if (!state.previewHasFrame) {
        state.previewHasFrame = true;
        attachPreview();
        syncMeta();
      }
    } catch (e) {}
  }

  var REC_QUALITY_OPTS = [{ v: 26, label: '流畅' }, { v: 21, label: '标准' }, { v: 16, label: '高清' }, { v: 12, label: '极致' }];
  var REC_FPS_OPTS = [30, 60];
  var REC_BITRATE_OPTS = [4, 8, 12, 16, 20, 24, 30, 40, 50, 60];
  function normQuality(v) {
    v = Number(v);
    for (var i = 0; i < REC_QUALITY_OPTS.length; i++) if (v === REC_QUALITY_OPTS[i].v) return v;
    return 16;
  }
  function qualityLabel(v) {
    v = normQuality(v);
    for (var i = 0; i < REC_QUALITY_OPTS.length; i++) if (REC_QUALITY_OPTS[i].v === v) return REC_QUALITY_OPTS[i].label;
    return '高清';
  }
  function normBitrate(v) {
    v = Number(v);
    if (!(v > 0)) return 30;
    var best = REC_BITRATE_OPTS[0];
    for (var i = 0; i < REC_BITRATE_OPTS.length; i++) {
      if (Math.abs(REC_BITRATE_OPTS[i] - v) < Math.abs(best - v)) best = REC_BITRATE_OPTS[i];
    }
    return best;
  }
  function recDdOpts(key) {
    var list = key === 'quality'
      ? REC_QUALITY_OPTS.map(function (o) { return { val: String(o.v), label: o.label }; })
      : (key === 'fps'
        ? REC_FPS_OPTS.map(function (o) { return { val: String(o), label: o + ' FPS' }; })
        : REC_BITRATE_OPTS.map(function (o) { return { val: String(o), label: o + ' Mbps' }; }));
    return list.map(function (o) {
      return '<div class="ip-selector-opt rec-opt-opt" data-val="' + esc(o.val) + '">' + esc(o.label) + '</div>';
    }).join('');
  }
  function setRecDdVal(key, val, label) {
    var wrap = el('rec-' + key + '-w');
    if (!wrap) return;
    var vEl = wrap.querySelector('.ip-selector-btn .ip-selector-val');
    if (vEl) vEl.textContent = label;
    var opts = wrap.querySelectorAll('.rec-opt-opt');
    for (var i = 0; i < opts.length; i++) opts[i].classList.toggle('active', opts[i].getAttribute('data-val') === String(val));
  }
  function closeRecMenus(except) {
    var menus = document.querySelectorAll('#rec-opt-row .rec-opt-dd .ip-selector-menu');
    for (var i = 0; i < menus.length; i++) {
      if (except && menus[i] === except) continue;
      menus[i].style.display = 'none';
      menus[i].classList.remove('closing');
    }
  }
  function syncOptionControls() {
    setRecDdVal('quality', state.crf, qualityLabel(state.crf));
    setRecDdVal('fps', state.fps, state.fps + ' FPS');
    setRecDdVal('bitrate', state.maxBitrate, state.maxBitrate + ' Mbps');
  }
  function saveRecOptions() {
    state.config.fps = state.fps;
    state.config.crf = state.crf;
    state.config.maxBitrate = state.maxBitrate;
    try { if (api().recordSetConfig) api().recordSetConfig({ fps: state.fps, crf: state.crf, maxBitrate: state.maxBitrate }); } catch (e) {}
  }
  function loadConfig() {
    if (!api().recordGetConfig) { syncOptionControls(); return; }
    api().recordGetConfig().then(function (r) {
      if (!r || !r.ok) { syncOptionControls(); return; }
      state.config.saveDir = r.saveDir || '';
      state.fps = Number(r.fps) === 30 ? 30 : 60;
      state.crf = normQuality(r.crf);
      var mb = Number(r.maxBitrate);
      state.maxBitrate = normBitrate(mb);
      var dt = el('rec-dir-text');
      if (dt) dt.textContent = r.saveDir || '--';
      syncOptionControls();
      syncMeta();
    }).catch(function () { syncOptionControls(); });
  }

  function loadSources(manual, silent) {
    if (state.loading) return;
    if (!api().recordListSources) { if (!silent) renderGridErr('当前环境不支持窗口列表'); return; }
    state.loading = true;
    if (!silent) { var cnt = el('rec-win-count'); if (cnt) cnt.textContent = '加载中…'; }
    api().recordListSources(silent ? { light: true } : null).then(function (r) {
      state.loading = false;
      if (r && r.ok) {
        var incoming = r.sources || [];
        if (silent) {
          var oldByHwnd = {};
          for (var oi = 0; oi < state.sources.length; oi++) {
            var ow = state.sources[oi];
            if (ow && ow.hwnd) oldByHwnd[ow.hwnd] = ow;
          }
          for (var ni = 0; ni < incoming.length; ni++) {
            var nw = incoming[ni];
            var pw = nw && nw.hwnd ? oldByHwnd[nw.hwnd] : null;
            if (pw) {
              if (!nw.thumbnail && pw.thumbnail) nw.thumbnail = pw.thumbnail;
              if (!nw.icon && pw.icon) nw.icon = pw.icon;
            }
          }
        }
        state.sources = incoming;
        if (Array.isArray(r.displays)) state.displays = r.displays;
        renderGrid();
        if (manual) toast('窗口列表已刷新', 'success');
      } else if (!silent) {
        state.sources = [];
        renderGridErr((r && r.error) || '获取窗口列表失败');
      }
    }).catch(function (e) {
      state.loading = false;
      if (!silent) {
        state.sources = [];
        renderGridErr((e && e.message) || '获取窗口列表失败');
      }
    });
  }
  function stopSourcesPoll() {
    if (state.sourcesTimer) { clearInterval(state.sourcesTimer); state.sourcesTimer = 0; }
  }
  function startSourcesPoll() {
    stopSourcesPoll();
    state.sourcesTimer = setInterval(function () {
      var root = el('rec-root');
      if (!root || !root.offsetParent) { stopSourcesPoll(); return; }
      if (state.recording || state.saving || state.loading) return;
      var ae = document.activeElement;
      if (ae && ae.closest && ae.closest('#rec-grid')) return;
      loadSources(false, true);
    }, 3000);
  }

  function renderGridErr(msg) {
    var grid = el('rec-grid');
    if (!grid) return;
    var cnt = el('rec-win-count'); if (cnt) cnt.textContent = '';
    grid.innerHTML = '<div class="ss-empty"><i class="fa-solid fa-triangle-exclamation"></i><div>' + esc(msg || '获取窗口列表失败') + '</div><span>请检查后点击「刷新窗口」重试</span></div>';
  }

  function methodMapLoad() {
    try { return JSON.parse(localStorage.getItem('recordCaptureMethods') || '{}') || {}; } catch (e) { return {}; }
  }
  function methodMapSave(map) {
    try { localStorage.setItem('recordCaptureMethods', JSON.stringify(map || {})); } catch (e) {}
  }
  var FORCE_WGC_RE = /^(taskmgr|applicationframehost|systemsettings|calculatorapp|screenclippinghost|lockapp|searchapp|startmenuexperiencehost)$/i;
  function isForceWgcWindow(w) {
    if (!w) return false;
    var base = String(w.exe || '').replace(/^.*[\\\/]/, '').replace(/\.exe$/i, '').trim();
    if (base && FORCE_WGC_RE.test(base)) return true;
    return /任务管理器|task manager/i.test(String(w.name || w.title || ''));
  }
  function methodKeyOf(exe, name) { return String(exe || name || '窗口'); }
  function getWindowMethod(w) {
    if (isForceWgcWindow(w)) return 'wgc';
    var m = methodMapLoad()[methodKeyOf(w && w.exe, w && w.name)];
    return (m === 'wgc' || m === 'bitblt') ? m : 'auto';
  }
  function setWindowMethod(w, val) {
    if (isForceWgcWindow(w)) val = 'wgc';
    var map = methodMapLoad();
    map[methodKeyOf(w && w.exe, w && w.name)] = (val === 'wgc' || val === 'bitblt') ? val : 'auto';
    methodMapSave(map);
  }

  function displayLabelOf(id) {
    var list = state.displays || [];
    for (var i = 0; i < list.length; i++) if (Number(list[i].id) === Number(id)) return list[i].label || ('显示器 ' + (i + 1));
    return '';
  }

  function renderGrid() {
    var grid = el('rec-grid');
    if (!grid) return;
    var cnt = el('rec-win-count');
    var busy = state.recording || state.saving;
    if (cnt) cnt.textContent = '共 ' + (state.sources.length + 1) + ' 个捕获源 · 点击卡片选择为捕获源';
    var fullSel = !!(state.source && state.source.kind === 'fullscreen');
    var html = '<div class="ss-win rec-win-card' + (fullSel ? ' is-selected' : '') + (busy ? ' is-busy' : '') + '" data-full="1" title="全屏（录制当前屏幕，跟随鼠标所在显示器）">' +
      '<div class="ss-win-thumb rec-full-thumb"><i class="fa-solid fa-display"></i></div>' +
      '<div class="ss-win-info">' +
        '<div class="ss-win-name"><i class="fa-solid fa-display"></i><span>全屏</span></div>' +
        '<div class="ss-win-sub">录制当前屏幕（鼠标所在显示器）</div>' +
      '</div>' +
    '</div>';
    var selKey = state.source && state.source.kind === 'window' ? state.source.key : '';
    html += state.sources.map(function (w, i) {
      var sel = !!(selKey && selKey === w.id);
      var meth = getWindowMethod(w);
      var forced = isForceWgcWindow(w);
      return '<div class="ss-win rec-win-card' + (sel ? ' is-selected' : '') + (busy ? ' is-busy' : '') + '" data-i="' + i + '" title="' + esc((w.exe ? w.exe + ' - ' : '') + (w.name || '')) + '">' +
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
        '<div class="rec-win-method"><span>采集方式</span>' +
          '<select class="rec-method-sel" data-i="' + i + '" title="' + (forced ? '此类窗口强制使用新版 WGC' : '采集方式（自动保存）') + '"' + (forced ? ' disabled' : '') + '>' +
            '<option value="auto"' + (!forced && meth === 'auto' ? ' selected' : '') + '>自动</option>' +
            '<option value="wgc"' + (meth === 'wgc' ? ' selected' : '') + '>新版(WGC)</option>' +
            '<option value="bitblt"' + (!forced && meth === 'bitblt' ? ' selected' : '') + '>旧版(BitBlt)</option>' +
          '</select>' +
        '</div>' +
      '</div>';
    }).join('');
    grid.innerHTML = html;
  }

  /* ============ 捕获控制（抓帧/编码在主进程，渲染端只预览） ============ */
  function onSourceLost() {
    if (state.sourceLost) return;
    state.sourceLost = true;
    toast('捕获源已断开，正在输出黑屏', 'warning');
    syncMeta();
  }

  function toggleShowMouse() {
    state.showMouse = !state.showMouse;
    try { if (api().recordNativeCursor) api().recordNativeCursor(state.showMouse); } catch (e) {}
    syncControls();
    pushHudState();
    syncMeta();
  }

  function setSystemAudioEnabled(on) {
    if (state.recording || state.saving) { toast('录制中无法切换录制声音', 'warning'); syncControls(); return; }
    state.audioEnabled = !!on;
    syncControls();
    syncMeta();
    pushHudState();
  }

  function toggleMic() {
    if (state.recording || state.saving) { toast('录制中无法切换麦克风', 'warning'); syncControls(); return; }
    state.micEnabled = !state.micEnabled;
    state.micAvailable = false;
    syncControls();
    syncMeta();
    pushHudState();
  }

  function stopCapture() {
    try { if (api().recordNativeStop) api().recordNativeStop(); } catch (e) {}
    state.sourceLost = false;
    state.previewHasFrame = false;
    clearPreview();
  }

  function onNativeExit() {
    if (!state.source) return;
    onSourceLost();
  }

  function startNativeCapture(desc) {
    if (!api().recordNativeStart) {
      state.sourceLost = true;
      syncMeta();
      return Promise.resolve(false);
    }
    var selection = (state.selection && state.selection.w > 0 && state.selection.h > 0) ? state.selection : null;
    var payload = {
      kind: desc.kind || 'window',
      hwnd: desc.hwnd || 0,
      title: desc.title || '',
      exe: desc.exe || '',
      captureMethod: desc.captureMethod || 'auto',
      selection: selection,
      displayId: desc.displayId || 0,
      showMouse: state.showMouse !== false
    };
    return Promise.resolve(api().recordNativeStart(payload)).then(function (r) {
      if (state.source !== desc) return false;
      if (!r || !r.ok) {
        state.sourceLost = true;
        if (r && r.error) toast('捕获失败：' + r.error, 'error');
        return false;
      }
      return true;
    }).catch(function (e) {
      if (state.source !== desc) return false;
      state.sourceLost = true;
      toast('捕获失败：' + ((e && e.message) || e), 'error');
      return false;
    });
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
    state.previewHasFrame = false;
    state.frameReady = false;
    state.frameWaiters = [];
    attachPreview();
    renderGrid();
    syncControls();
    syncMeta();
    state.preparePromise = startNativeCapture(desc).then(function (ok) {
      if (state.source !== desc) return false;
      if (!ok) state.sourceLost = true;
      syncMeta();
      pushHudState();
      return true;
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
        captureMethod: getWindowMethod({ exe: payload.exe, name: payload.title })
      };
    } else if (type === 'region') {
      var rw = Math.max(1, Math.round(Number(payload.w) || 0));
      var rh = Math.max(1, Math.round(Number(payload.h) || 0));
      desc = {
        kind: 'region', key: 'pick-region', displayId: payload.displayId || 0,
        label: '区域 ' + rw + ' × ' + rh, hwnd: 0, title: '', exe: ''
      };
    } else {
      var pdl = displayLabelOf(payload.displayId || 0);
      desc = {
        kind: 'fullscreen', key: 'pick-fullscreen', displayId: payload.displayId || 0,
        label: pdl && pdl !== '全屏' ? ('全屏 · ' + pdl) : '全屏', hwnd: 0, title: '', exe: ''
      };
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

  /* ============ 录制（视频由主进程 ffmpeg 直接写 MP4；此处只发起/停止 + 采集音频轨） ============ */
  function pickAudioMime() {
    try {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) return 'audio/webm;codecs=opus';
    } catch (e) {}
    return 'audio/webm';
  }

  function wrapAudioRecorder(track, stream) {
    try {
      if (!window.MediaRecorder) return null;
      var aStream = new MediaStream(stream.getAudioTracks());
      if (!aStream.getAudioTracks().length) return null;
      var rec = new MediaRecorder(aStream, { mimeType: pickAudioMime(), audioBitsPerSecond: 128000 });
      var item = { rec: rec, chain: Promise.resolve() };
      rec.ondataavailable = function (e) {
        if (!e.data || !e.data.size) return;
        item.chain = item.chain.then(function () { return e.data.arrayBuffer(); }).then(function (buf) {
          try { api().recordAudioChunk && api().recordAudioChunk(track, buf); } catch (err) {}
        }).catch(function () {});
      };
      rec.onerror = function () {};
      return item;
    } catch (e) { return null; }
  }

  function startAudioRecorders() {
    var box = { tracks: {}, extra: [] };
    state.audioRecs = box;
    state.audioStarts = {};
    state.systemAudioAvailable = false;
    state.micAvailable = false;
    var tasks = [];
    if (state.audioEnabled && navigator.mediaDevices && api().recordArmCapture) {
      tasks.push(Promise.resolve(api().recordArmCapture({ audio: true })).then(function () {
        return navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }).catch(function () { return null; });
      }).then(function (st) {
        if (!st) return;
        box.extra.push(st);
        var at = st.getAudioTracks();
        if (!at.length) return;
        var item = wrapAudioRecorder('sys', new MediaStream(at));
        if (!item) return;
        box.tracks.sys = item;
        state.audioStarts.sys = Date.now();
        state.systemAudioAvailable = true;
        try { item.rec.start(1000); } catch (e) {}
      }).catch(function () {}));
    }
    if (state.micEnabled && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      tasks.push(navigator.mediaDevices.getUserMedia({ audio: true, video: false }).then(function (st) {
        box.extra.push(st);
        var item = wrapAudioRecorder('mic', st);
        if (!item) return;
        box.tracks.mic = item;
        state.audioStarts.mic = Date.now();
        state.micAvailable = true;
        try { item.rec.start(1000); } catch (e) {}
      }).catch(function () {}));
    }
    return Promise.all(tasks).then(function () {
      pushHudState();
      return true;
    });
  }

  function stopAudioRecorders() {
    var box = state.audioRecs;
    state.audioRecs = null;
    if (!box) return Promise.resolve([]);
    var list = [];
    var ps = [];
    Object.keys(box.tracks).forEach(function (track) {
      var item = box.tracks[track];
      var startAt = state.audioStarts && state.audioStarts[track] ? state.audioStarts[track] : 0;
      list.push({ track: track, startAt: startAt });
      ps.push(new Promise(function (resolve) {
        var done = false;
        var fin = function () { if (done) return; done = true; resolve(); };
        try {
          item.rec.onstop = function () { Promise.resolve(item.chain).then(fin).catch(fin); };
        } catch (e) {}
        try {
          if (item.rec.state !== 'inactive') item.rec.stop(); else Promise.resolve(item.chain).then(fin).catch(fin);
        } catch (e) { fin(); }
        setTimeout(fin, 1800);
      }));
    });
    try {
      box.extra.forEach(function (st) { try { st.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); } catch (e) {} });
    } catch (e) {}
    return Promise.all(ps).then(function () { return list; });
  }

  function showAppWindow() {
    try { stopSourcesPoll(); } catch (e) {}
    try { if (api().recordHudClose) api().recordHudClose(); } catch (e) {}
    try { if (api().recordShowApp) api().recordShowApp(); } catch (e) {}
  }

  function waitFirstFrame() {
    if (state.frameReady) return Promise.resolve(true);
    return new Promise(function (resolve) {
      var done = false;
      var fin = function (v) { if (done) return; done = true; resolve(v); };
      state.frameWaiters = state.frameWaiters || [];
      state.frameWaiters.push(fin);
      setTimeout(function () { fin(!!state.frameReady); }, 8000);
    });
  }

  function startRecording() {
    if (state.recording || state.saving) return;
    if (!state.source) { toast('请先选择捕获源', 'warning'); return; }
    if (!api().recordStart) { toast('当前环境不支持录制', 'error'); return; }
    state.saving = true;
    syncControls();
    syncMeta('正在准备录制…');
    var timerEl = el('rec-timer'); if (timerEl) timerEl.textContent = '00:00:00';
    var prep = Promise.all([state.preparePromise || Promise.resolve(), waitFirstFrame()]);
    Promise.race([prep, new Promise(function (res) { setTimeout(res, 9000); })]).then(function () {
      if (state.recording) return;
      return startAudioRecorders().then(function () {
        return api().recordStart({ fps: state.fps, crf: state.crf, maxBitrate: state.maxBitrate });
      }).then(function (r) {
        if (!r || !r.ok) {
          state.saving = false;
          stopAudioRecorders();
          try { if (api().recordCancel) api().recordCancel(); } catch (e) {}
          try { api().recordSetActive && api().recordSetActive(false); } catch (e) {}
          toast((r && r.error) || '创建录制失败', 'error');
          showAppWindow();
          syncControls();
          syncMeta();
          return;
        }
        state.recStartedAt = Number(r.startedAt) || Date.now();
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
        startTimer();
        syncControls();
        syncMeta();
        try { if (api().recordHudOpen) api().recordHudOpen(state.selection || null); } catch (e) {}
        pushHudState();
        toast('开始录制', 'success');
      }).catch(function (e) {
        state.saving = false;
        try { stopAudioRecorders(); } catch (e2) {}
        try { api().recordCancel && api().recordCancel(); } catch (e2) {}
        try { api().recordSetActive && api().recordSetActive(false); } catch (e2) {}
        toast('启动录制失败：' + ((e && e.message) || e), 'error');
        showAppWindow();
        syncControls();
        syncMeta();
      });
    });
  }

  function stopRecording() {
    if (!state.recording) return;
    state.recording = false;
    state.saving = true;
    stopTimer();
    syncControls();
    syncMeta();
    pushHudState();
    var st = el('rec-status'); if (st) st.textContent = '正在保存 MP4…';
    stopAudioRecorders().then(function (audioTracks) {
      return api().recordFinish({ audioTracks: audioTracks });
    }).then(function (r) {
      state.saving = false;
      state.paused = false;
      try { api().recordSetActive && api().recordSetActive(false); } catch (e) {}
      try { if (api().recordHudClose) api().recordHudClose(); } catch (e) {}
      if (r && r.ok) {
        state.lastResult = r;
        updateResultCard();
        toast('录制已保存：' + (r.name || ''));
        if (r.warning) toast(r.warning, 'warning');
        try { stopCapture(); } catch (e) {}
        try { if (api().recordNativeDispose) api().recordNativeDispose(); } catch (e) {}
        state.source = null;
        state.recording = false;
        state.saving = false;
        clearPreview();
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
        pushHudState();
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
        sysAudioOk: true,
        mic: !!state.micEnabled,
        micOk: true,
        showMouse: state.showMouse !== false,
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
    if (!state.recording) return;
    try {
      if (state.paused) {
        state.paused = false;
        state.pauseAccum = (state.pauseAccum || 0) + Math.max(0, Date.now() - state.pausedAt);
        state.pausedAt = 0;
        try { api().recordSetPaused && api().recordSetPaused(false); } catch (e) {}
      } else {
        state.paused = true;
        state.pausedAt = Date.now();
        try { api().recordSetPaused && api().recordSetPaused(true); } catch (e) {}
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
    if (achk) { achk.checked = !!state.audioEnabled; achk.disabled = !!(state.recording || state.saving); }
    var mchk = el('rec-mic-chk');
    if (mchk) { mchk.checked = !!state.micEnabled; mchk.disabled = !!(state.recording || state.saving); }
    var hchk = el('rec-hidecursor-chk');
    if (hchk) { hchk.checked = !state.showMouse; hchk.disabled = !!state.saving; }
    var ddBtns = document.querySelectorAll('#rec-opt-row .rec-opt-dd .ip-selector-btn');
    for (var di = 0; di < ddBtns.length; di++) ddBtns[di].disabled = busy;
    if (busy) closeRecMenus();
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
    return '录制声音 ' + (state.audioEnabled ? '开' : '关') + ' · 麦克风 ' + (state.micEnabled ? '开' : '关');
  }

  function syncMeta(extra) {
    var m = el('rec-meta');
    if (!m) return;
    if (extra) { m.textContent = extra; return; }
    if (!state.source) { m.textContent = '未选择捕获源'; return; }
    var parts = [];
    if (state.source.label) parts.push(state.source.label);
    parts.push('录制 ' + state.fps + ' FPS · ' + qualityLabel(state.crf) + ' · 码率≤' + state.maxBitrate + 'M');
    parts.push('音频：' + audioSummary());
    if (state.showMouse === false) parts.push('鼠标指针：隐藏');
    if (state.sourceLost) parts.push('捕获源已断开，输出黑屏');
    if (state.recording) parts.push('● 录制中');
    else if (state.saving) parts.push(state.saving ? '保存中…' : '');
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
    if (e.target && e.target.closest && e.target.closest('.rec-win-method')) return;
    var card = e.target && e.target.closest ? e.target.closest('.ss-win') : null;
    if (!card) return;
    if (state.recording || state.saving) { toast('录制中无法切换捕获源，请先停止录制', 'warning'); return; }
    if (card.getAttribute('data-full') === '1') {
      state.selection = null;
      var fdesc = { kind: 'fullscreen', key: '__fullscreen__', displayId: 0, label: '全屏', hwnd: 0, title: '全屏', exe: '', captureMethod: 'auto' };
      setSource(fdesc).then(function () { toast('已选择捕获源：全屏（当前屏幕）', 'info'); });
      return;
    }
    var idx = parseInt(card.getAttribute('data-i'), 10);
    var w = state.sources[idx];
    if (!w) return;
    state.selection = null;
    var method = getWindowMethod(w);
    var desc = {
      kind: 'window', key: w.id, hwnd: w.hwnd, title: w.name || '', exe: w.exe || '',
      label: ((w.exe ? w.exe + ' - ' : '') + (w.name || '窗口')).slice(0, 60),
      captureMethod: method
    };
    setSource(desc).then(function () {
      toast('已选择捕获源：' + (w.name || w.exe || '窗口') + (method === 'auto' ? '' : '（' + (method === 'wgc' ? '新版 WGC' : '旧版 BitBlt') + '）'), 'info');
    });
  }

  function bind() {
    var back = el('rec-back');
    if (back) back.addEventListener('click', function () {
      if (state.recording || state.saving) { toast('正在录制中，请先停止录制', 'warning'); return; }
      stopSourcesPoll();
      try { stopCapture(); } catch (e) {}
      try { if (api().recordNativeDispose) api().recordNativeDispose(); } catch (e) {}
      state.source = null;
      state.selection = null;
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
    var hchk = el('rec-hidecursor-chk');
    if (hchk) hchk.addEventListener('change', function () {
      if (state.saving) { hchk.checked = !state.showMouse; return; }
      var wantHide = !!hchk.checked;
      if (wantHide === !state.showMouse) return;
      toggleShowMouse();
    });
    var optRow = el('rec-opt-row');
    if (optRow) optRow.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('.rec-opt-dd .ip-selector-btn') : null;
      if (btn) {
        e.stopPropagation();
        if (state.recording || state.saving) return;
        var menu = btn.parentNode.querySelector('.ip-selector-menu');
        if (!menu) return;
        var wasOpen = menu.style.display === 'block';
        closeRecMenus(menu);
        menu.style.display = wasOpen ? 'none' : 'block';
        return;
      }
      var opt = e.target && e.target.closest ? e.target.closest('.rec-opt-opt') : null;
      if (!opt) return;
      var wrap = opt.closest('.rec-opt-dd');
      var key = wrap ? wrap.getAttribute('data-key') : '';
      var val = opt.getAttribute('data-val');
      closeRecMenus();
      if (state.recording || state.saving) { syncOptionControls(); return; }
      if (key === 'quality') {
        var qv = normQuality(val);
        if (qv === state.crf) { syncOptionControls(); return; }
        state.crf = qv;
        saveRecOptions(); syncOptionControls(); syncMeta();
        toast('画质已自动保存：' + qualityLabel(state.crf), 'success');
      } else if (key === 'fps') {
        var fv = Number(val) === 30 ? 30 : 60;
        if (fv === state.fps) { syncOptionControls(); return; }
        state.fps = fv;
        saveRecOptions(); syncOptionControls(); syncMeta();
        toast('帧率已自动保存：' + state.fps + ' FPS', 'success');
      } else if (key === 'bitrate') {
        var bv = normBitrate(val);
        if (bv === state.maxBitrate) { syncOptionControls(); return; }
        state.maxBitrate = bv;
        saveRecOptions(); syncOptionControls(); syncMeta();
        toast('码率上限已自动保存：' + state.maxBitrate + ' Mbps', 'success');
      }
    });
    if (!state.optDocBound) {
      state.optDocBound = true;
      document.addEventListener('click', function (e) {
        var t = e.target;
        if (t && t.closest && t.closest('#rec-opt-row .rec-opt-dd')) return;
        closeRecMenus();
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') closeRecMenus();
      });
    }
    var startBtn = el('rec-start-btn');
    if (startBtn) startBtn.addEventListener('click', function () { startRecording(); });
    var stopBtn = el('rec-stop-btn');
    if (stopBtn) stopBtn.addEventListener('click', function () { stopRecording(); });
    var grid = el('rec-grid');
    if (grid) {
      grid.addEventListener('click', onGridClick);
      grid.addEventListener('change', function (e) {
        var sel = e.target && e.target.closest ? e.target.closest('.rec-method-sel') : null;
        if (!sel) return;
        var idx = parseInt(sel.getAttribute('data-i'), 10);
        var w = state.sources[idx];
        if (!w) return;
        if (isForceWgcWindow(w)) {
          setWindowMethod(w, 'wgc');
          sel.value = 'wgc';
          toast('此类窗口强制使用新版 WGC', 'info');
          return;
        }
        setWindowMethod(w, sel.value);
        var label = (sel.options && sel.options[sel.selectedIndex] && sel.options[sel.selectedIndex].text) || sel.value;
        toast('采集方式已自动保存：' + label, 'success');
        if (state.source && state.source.kind === 'window' && state.source.hwnd === w.hwnd && !state.recording && !state.saving) {
          var next = Object.assign({}, state.source);
          next.captureMethod = sel.value;
          setSource(next);
        }
      });
    }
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
    if (api().onRecordPreviewJpeg) {
      api().onRecordPreviewJpeg(function (buf) { showPreviewJpeg(buf); });
    }
    if (api().onRecordNativeExit) {
      api().onRecordNativeExit(function () { onNativeExit(); });
    }
    if (api().onRecordHudAction) {
      api().onRecordHudAction(function (act) {
        if (act === 'stop') { if (state.recording) stopRecording(); }
        else if (act === 'pause') { togglePause(); }
        else if (act === 'mouse') { toggleShowMouse(); }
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
    try { if (api().recordNativePrewarm) api().recordNativePrewarm('wgc'); } catch (e) {}
    loadSources();
    startSourcesPoll();
    attachPreview();
    syncControls();
    syncMeta();
    updateResultCard();
    tickTimer();
  };

  if (document.readyState !== 'loading') ensureListener();
  else document.addEventListener('DOMContentLoaded', ensureListener);
})();
