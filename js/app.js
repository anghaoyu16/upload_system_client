(function () {
  'use strict';

  const API = window.electronAPI;
  const cfg = (API && API.getClientConfig) ? API.getClientConfig() : {};
  const forceDeveloper = !!(cfg && cfg.forceDeveloper);
  const DEFAULT_PROBE_URLS = (cfg.backends && cfg.backends.length > 0)
    ? cfg.backends
    : [
        '当前为离线模式，配置服务器请跟着README配置',
        'github:https://github.com/wanghaoyu16/upload_system_client/',
        'http://127.0.0.1'
      ];
  let BACKENDS = [...DEFAULT_PROBE_URLS];
  let activeBackend = localStorage.getItem('activeBackend') || '';
  let token = localStorage.getItem('token') || '';
  let userInfo = null;
  var firstGuideDone = localStorage.getItem('firstGuideDone') === 'true';
  let nickname = localStorage.getItem('nickname') || '';
  let avatar = localStorage.getItem('avatar') || '';
  let themeColor = localStorage.getItem('themeColor') || '#3b82f6';
  let darkMode = localStorage.getItem('darkMode') === 'true';
  let bgType = localStorage.getItem('bgType') || 'none';
  let bgPath = localStorage.getItem('bgPath') || '';
  let splashType = localStorage.getItem('splashType') || 'default';
  let splashPath = localStorage.getItem('splashPath') || '';
  let splashVolume = parseInt(localStorage.getItem('splashVolume')) || 50;
  let bgVideoVolume = parseInt(localStorage.getItem('bgVideoVolume')) || 0;
  let customFontFamily = localStorage.getItem('customFontFamily') || '';
  let customFontPath = localStorage.getItem('customFontPath') || '';
  let fontWeightSetting = parseInt(localStorage.getItem('fontWeight')) || 400;
  let fontSizeSetting = parseInt(localStorage.getItem('fontSize')) || 80;
  let fontColorSetting = localStorage.getItem('fontColor') || '';
  let cardOpacity = parseInt(localStorage.getItem('cardOpacity') || '0');
  let bgGlass = localStorage.getItem('bgGlass') === 'true';
  let chaoxingSkinEnabled = localStorage.getItem('chaoxingSkin') === '1';
  let browserGlassEnabled = localStorage.getItem('browserGlassEnabled') === 'true';
  let acrylicEnabled = localStorage.getItem('acrylicEnabled') === 'true';
  let soundFxEnabled = localStorage.getItem('soundFxEnabled') !== 'false';
  let tapFeedbackEnabled = localStorage.getItem('tapFeedbackEnabled') === 'true';
  let soundFxCtx = null;
  var justLoggedIn = false;
  var xxtLoggedIn = false;
  var pendingEasemobCreds = null;
  function tryConnectEasemobAfterLogin() {
    if (!xxtLoggedIn || !pendingEasemobCreds) return;
    var creds = pendingEasemobCreds;
    pendingEasemobCreds = null;
    console.log('[Easemob] 学习通已登录，开始连接环信');
    easemobLoginWithCredentials(creds.huanxinId, creds.hxToken);
  }

  // 学习通对外分享处理
  let lanFirst = localStorage.getItem('lanFirst') !== 'false';
  let connectAbortController = null;
  let workTreeData = null;
  let resourceTreeData = null;
  let searchResultSizes = {};
  let runningTasks = [];
  let runningTaskTimer = null;
  let fetchAbortController = new AbortController();
  let autoStart = localStorage.getItem('autoStart') === 'true';
  let fullscreenStart = false;
  let maximizeStart = false;
  let appTitle = localStorage.getItem('appTitle') || '作业上传系统';
  let appVersion = 'v1.4.4';
  let appbetaVersion = '1.4.4_beta_1';
  let betaUpdateEnabled = localStorage.getItem('betaUpdateEnabled') === 'true';
  let downloadHistory = JSON.parse(localStorage.getItem('downloadHistory') || '[]');
  let activeDownloadCount = 0;
  let activeDownloadNames = [];
  let navHistory = ['home'];
  let navIndex = 0;
  var _networkDeferred = false;
  var _networkDeferred = false;

  // 启动时立即加载缩放，未配置则默认100%
  (function initZoomEarly() {
    const savedZoom = localStorage.getItem('zoomFactor');
    const zoom = savedZoom ? parseInt(savedZoom) : 100;
    if (API && API.setZoomFactor) {
      API.setZoomFactor(zoom / 100);
    }
  })();

  (function initMinSizeEarly() {
    var lim = localStorage.getItem('limitMinSize');
    if (lim === 'false') {
      var w = parseInt(localStorage.getItem('customMinWidth') || '900');
      var h = parseInt(localStorage.getItem('customMinHeight') || '620');
      if (API && API.setMinSize) API.setMinSize(w, h);
    }
  })();
  let currentPage = 'home';
  let cropperInst = null;
  let networkOnline = true;
  let updateReady = false;
  let updateDownloading = false;
  let updateInstallerPath = '';
  let _transitionBarTimer = null;
  let _transitionBarBrightness = 1;
  let downloadProgress = {};
  let fileExistsCache = {};
  let fileExistsPending = false;
  let fileExistsLastCheck = 0;
  let dlCompletedDelegated = false;
  let uploadProgress = {};
  let activeUploadNames = [];
  let activeUploadCount = 0;

  const PRESET_COLORS = [
    '#3b82f6', '#1e40af', '#2a5298', '#06b6d4',
    '#10b981', '#059669', '#84cc16', '#eab308',
    '#f97316', '#e17055', '#e74c3c', '#dc2626',
    '#8b5cf6', '#a855f7', '#ec4899', '#f43f5e',
    '#2c3e50', '#636e72', '#00b894', '#6c5ce7'
  ];

  function shouldShowFirstGuide() {
    if (token) return false;
    return !firstGuideDone;
  }
  function markFirstGuideDone() {
    firstGuideDone = true;
    localStorage.setItem('firstGuideDone', 'true');
  }
  function showFirstGuide() {
    if (window.__openFirstGuide) { window.__openFirstGuide(); return; }
    showToast('首次使用引导', '欢迎使用本应用，引导内容将在后续版本中完善', 'info', 6000);
  }
  function $(id) { return document.getElementById(id); }
  function qs(sel) { return document.querySelector(sel); }
  function qsa(sel) { return document.querySelectorAll(sel); }

  function getBackend() {
    if (activeBackend) return activeBackend;
    const saved = localStorage.getItem('activeBackend');
    if (saved) { activeBackend = saved; return saved; }
    return BACKENDS[0] || DEFAULT_PROBE_URLS[0];
  }

  function setBackend(url) {
    activeBackend = url;
    localStorage.setItem('activeBackend', url);
  }

  async function probeBackend(url) {
    try {
      const controller = new AbortController();
      const tid = setTimeout(() => controller.abort(), 3000);
      const resp = await fetch(url + '/api/ping', { signal: controller.signal });
      clearTimeout(tid);
      return resp.ok;
    } catch (e) { return false; }
  }

  function isLanIP(url) {
    try {
      const host = new URL(url).hostname;
      const ip = host.split(':')[0];
      return /^192\.168\./.test(ip) || /^10\.20\./.test(ip) || ip === '127.0.0.1' || ip === 'localhost';
    } catch (e) { return false; }
  }

  function retryLanConnection() {
    lanFirst = true;
    localStorage.setItem('lanFirst', 'true');
    retryLanOnly();
  }

  async function retryLanOnly() {
    showToast('正在尝试连接，请稍后...', '', 'info', 10000);
    abortConnections();
    var lanUrls = BACKENDS.filter(isLanIP);
    if (!lanUrls.length) {
      showToast('未检测到局域网地址', '请先连接到教学楼局域网', 'error', 5000);
      return;
    }
    for (var i = 0; i < lanUrls.length; i++) {
      var url = lanUrls[i];
      try {
        const ctrl = new AbortController();
        const tid = setTimeout(function() { ctrl.abort(); }, 3000);
        const resp = await fetch(url + '/api/ping', { signal: ctrl.signal });
        clearTimeout(tid);
        if (resp.ok) {
          setBackend(url);
          if (token) { loadUserInfo().then(function() { loadHomeData(); }); }
          showToast('建立连接', '已连接到 ' + url, 'success', 3000);
          refreshBackendList();
          return;
        }
      } catch(e) {}
    }
    showToast('未检测到局域网地址', '请先连接到教学楼局域网', 'error', 5000);
  }

  async function quickProbe(url) {
    try {
      const controller = new AbortController();
      const tid = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(url + '/api/ping', { signal: controller.signal });
      clearTimeout(tid);
      return resp.ok;
    } catch (e) { return false; }
  }

  function updateNetworkSelector() {
    const sel = $('error-ip-selector');
    if (!sel) return;
    const all = BACKENDS.length ? [...new Set(BACKENDS)] : DEFAULT_PROBE_URLS;
    sel.innerHTML = all.map(url =>
      '<option value="' + url + '"' + (url === activeBackend ? ' selected' : '') + '>' + url + '</option>'
    ).join('');
  }

  var reconnectTimer = null;

  function hideNetworkOverlay() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    const overlay = $('network-overlay');
    if (overlay) {
      overlay._shouldShow = false;
      overlay.classList.add('hidden');
      overlay.classList.remove('show');
    }
  }

  function setNetworkOverlayMode(mode) {
    var title = $('network-title'), msg = $('network-message'), actions = $('network-overlay-actions');
    if (mode === 'checking') {
      if (title) title.textContent = '正在检查连接状态';
      if (msg) { msg.textContent = ''; msg.style.display = 'none'; }
      if (actions) actions.style.display = 'none';
    } else if (mode === 'error') {
      if (title) title.textContent = '无法连接服务器';
      if (msg) { msg.textContent = '无法连接服务器，正在重新连接...'; msg.style.display = ''; }
      if (actions) actions.style.display = 'flex';
      updateNetworkSelector();
    }
  }

  // 并发测试一组地址的 /api/ping 延迟：最先成功的 IP 胜出，立即取消其余探测
  function pingRace(urls, timeoutMs) {
    urls = urls || [];
    if (!urls.length) return Promise.resolve(null);
    return new Promise(function (resolve) {
      var group = new AbortController();
      var remaining = urls.length;
      var done = false;
      function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
      function finish(val) {
        if (done) return;
        done = true;
        if (val) { try { group.abort(); } catch (e) {} }
        resolve(val);
      }
      urls.forEach(function (url) {
        var ctrl = new AbortController();
        var timer = null;
        group.signal.addEventListener('abort', function () { try { ctrl.abort(); } catch (e) {} });
        timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, timeoutMs);
        var t0 = nowMs();
        fetch(url + '/api/ping', { signal: ctrl.signal }).then(function (resp) {
          clearTimeout(timer);
          if (done) return;
          if (resp && resp.ok) {
            finish({ url: url, ms: Math.round(nowMs() - t0) });
          } else {
            remaining--;
            if (remaining <= 0) finish(null);
          }
        }).catch(function () {
          clearTimeout(timer);
          if (done) return;
          remaining--;
          if (remaining <= 0) finish(null);
        });
      });
    });
  }

  async function initBackend() {
    const saved = localStorage.getItem('activeBackend');
    const stored = saved && saved.trim() ? saved.trim() : null;
    let savedList = [];
    try { savedList = JSON.parse(localStorage.getItem('backendList') || '[]') || []; } catch (e) { savedList = []; }
    const candidates = [];
    const addCand = function (u) { if (u && typeof u === 'string' && candidates.indexOf(u) < 0) candidates.push(u); };
    if (stored) addCand(stored);
    savedList.forEach(addCand);
    DEFAULT_PROBE_URLS.forEach(addCand);
    const lanIPs = candidates.filter(isLanIP);
    const otherIPs = candidates.filter(function (u) { return !isLanIP(u); });
    BACKENDS = lanIPs.concat(otherIPs);
    try { localStorage.setItem('backendList', JSON.stringify(BACKENDS)); } catch (e) {}

    const firstGroup = lanFirst ? lanIPs : otherIPs;
    const secondGroup = lanFirst ? otherIPs : lanIPs;
    // 1) 并发测试局域网延迟：最快的成功即选定，并取消同组其他探测
    let win = await pingRace(firstGroup, 3000);
    // 2) 第一组全部失败/3 秒超时后，才并发测试另一组（默认公网）
    let usedSecondGroup = false;
    if (!win) { win = await pingRace(secondGroup, 3000); if (win) usedSecondGroup = true; }

    if (win) {
      setBackend(win.url);
      hideNetworkOverlay();
      // 优先局域网模式下连上公网：等连接完成后，再一次性重试局域网（应对服务器刚启动时局域网探测失败）
      if (lanFirst && usedSecondGroup && !isLanIP(win.url)) { startLanRecheck(win.url); }
      return win.url;
    }
    // 3) 所有 IP 都超时：弹错误态遮罩（含 IP 选择框）并自动重连
    activeBackend = '';
    setNetworkOverlayMode('error');
    $('network-overlay')._shouldShow = true;
    updateNetworkOverlayVisibility();
    startReconnectLoop();
    return null;
  }

  var lanRecheckTimer = null;
  function startLanRecheck(publicUrl) {
    if (lanRecheckTimer) { clearTimeout(lanRecheckTimer); lanRecheckTimer = null; }
    // 已连上公网期间，每 5 秒检测一次局域网是否恢复（服务器刚启动时局域网可能稍后才可用）
    var tick = function () {
      lanRecheckTimer = null;
      if (!lanFirst) return;
      if (activeBackend !== publicUrl) return;
      var lanIPs = BACKENDS.filter(isLanIP);
      if (!lanIPs.length) { lanRecheckTimer = setTimeout(tick, 5000); return; }
      pingRace(lanIPs, 3000).then(function (w) {
        if (w && activeBackend === publicUrl) {
          setBackend(w.url);
          updateNetworkSelector();
          showToast('建立连接', '已切换到局域网 ' + w.url, 'success');
          refreshBackendList();
          if (token) { loadUserInfo().then(function () { loadHomeData(); }); }
          return;
        }
        if (activeBackend === publicUrl) lanRecheckTimer = setTimeout(tick, 5000);
      });
    };
    lanRecheckTimer = setTimeout(tick, 5000);
  }

  function startReconnectLoop() {
    if (reconnectTimer) return;
    var attempt = function () {
      reconnectTimer = null;
      var ov = $('network-overlay');
      if (!ov || !ov._shouldShow) return;
      var lanIPs = BACKENDS.filter(isLanIP);
      var otherIPs = BACKENDS.filter(function (u) { return !isLanIP(u); });
      var firstGroup = lanFirst ? lanIPs : otherIPs;
      var secondGroup = lanFirst ? otherIPs : lanIPs;
      pingRace(firstGroup, 3000).then(function (w1) {
        if (w1) return w1;
        var ov2 = $('network-overlay');
        if (!ov2 || !ov2._shouldShow) return null;
        return pingRace(secondGroup, 3000);
      }).then(function (w) {
        if (w) {
          setBackend(w.url);
          hideNetworkOverlay();
          if (lanFirst && !isLanIP(w.url)) startLanRecheck(w.url);
          updateNetworkSelector();
          if (token) { loadUserInfo().then(function () { loadHomeData(); }); }
          showToast('建立连接', '已连接到 ' + w.url, 'success');
          refreshBackendList();
        } else {
          var ov3 = $('network-overlay');
          if (ov3 && ov3._shouldShow) reconnectTimer = setTimeout(attempt, 1500);
        }
      });
    };
    reconnectTimer = setTimeout(attempt, 1200);
  }

  function abortConnections() {
    if (connectAbortController) {
      connectAbortController.abort();
      connectAbortController = null;
    }
    if (fetchAbortController) {
      fetchAbortController.abort();
    }
    fetchAbortController = new AbortController();
  }

  function tryFetch(fn, url, timeoutMs) {
    if (timeoutMs) {
      return Promise.race([
        fn(url),
        new Promise(function(_, reject) {
          setTimeout(function() { reject(new Error('timeout')); }, timeoutMs);
        })
      ]);
    }
    return fn(url);
  }

  async function tryBackends(fn, signal, silent) {
    if (lanFirst) {
      var tried = new Set();
      if (activeBackend) {
        if (signal && signal.aborted) throw new Error('连接已中断');
        tried.add(activeBackend);
        try {
          var res0 = await tryFetch(fn, activeBackend, isLanIP(activeBackend) ? 200 : 1000);
          if (res0 && res0.ok !== false) return res0;
        } catch (e) { if (e.noRetry) throw e; }
      }
      var lanIPs = BACKENDS.filter(isLanIP).filter(function(u) { return u !== activeBackend; });
      for (var i = 0; i < lanIPs.length; i++) {
        if (signal && signal.aborted) throw new Error('连接已中断');
        var url = lanIPs[i];
        tried.add(url);
        try {
          var res = await tryFetch(fn, url, 200);
          if (res && res.ok !== false) {
            if (url !== activeBackend && !(signal && signal.aborted)) { setBackend(url); updateNetworkSelector(); if (!silent) showToast('建立连接', '已连接到 ' + url, 'success'); }
            return res;
          }
        } catch (e) { if (e.noRetry) throw e; }
      }
      var fallbacks = BACKENDS.filter(function(b) { return !tried.has(b); });
      var lanFb = fallbacks.filter(isLanIP);
      var otherFb = fallbacks.filter(function(u) { return !isLanIP(u); });
      var ordered = lanFb.concat(otherFb);
      for (var j = 0; j < ordered.length; j++) {
        if (signal && signal.aborted) throw new Error('连接已中断');
        try {
          var res3 = await tryFetch(fn, ordered[j], isLanIP(ordered[j]) ? 200 : 1000);
          if (res3 && res3.ok !== false) {
            if (!(signal && signal.aborted)) { setBackend(ordered[j]); updateNetworkSelector(); if (!silent) showToast('建立连接', '已连接到 ' + ordered[j], 'success'); }
            return res3;
          }
        } catch (e) { if (e.noRetry) throw e; }
      }
    } else {
      if (activeBackend) {
        try {
          var res4 = await tryFetch(fn, activeBackend, isLanIP(activeBackend) ? 200 : 1000);
          if (res4 && res4.ok !== false) return res4;
        } catch (e) { if (e.noRetry) throw e; }
        if (!silent) showToast('连接超时', '无法连接到 ' + activeBackend, 'error', 3000);
      }
      var fallbacks2 = BACKENDS.filter(function(b) { return b !== activeBackend; });
      var lanFb2 = fallbacks2.filter(isLanIP);
      var otherFb2 = fallbacks2.filter(function(u) { return !isLanIP(u); });
      var ordered2 = lanFb2.concat(otherFb2);
      var promises = ordered2.map(async function(url) {
        try {
          var r = await fn(url);
          if (r && r.ok !== false) {
            setBackend(url);
            updateNetworkSelector();
            if (!silent) showToast('建立连接', '已连接到 ' + url, 'success');
            return r;
          }
        } catch (e) { if (e.noRetry) throw e; }
        return null;
      });
      var results = await Promise.allSettled(promises);
      for (var k = 0; k < results.length; k++) {
        if (results[k].status === 'fulfilled' && results[k].value) return results[k].value;
      }
      for (var m = 0; m < results.length; m++) {
        if (results[m].status === 'rejected' && results[m].reason && results[m].reason.noRetry) throw results[m].reason;
      }
    }
    throw new Error('所有后端不可用');
  }

  let networkRetryCount = 0;

  function showNetworkOverlay() {
    const overlay = $('network-overlay');
    overlay.classList.remove('hidden');
    overlay.classList.add('show');
    overlay._shouldShow = true;
    updateNetworkOverlayVisibility();
    const sel = $('error-ip-selector');
    if (sel) {
      sel.innerHTML = BACKENDS.map(url =>
        '<option value="' + url + '"' + (url === activeBackend ? ' selected' : '') + '>' + url + '</option>'
      ).join('');
    }
  }

  var autoRetryActive = false;
  async function autoRetryConnect() {
    if (autoRetryActive) return;
    autoRetryActive = true;
    abortConnections();
    connectAbortController = new AbortController();
    var signal = connectAbortController.signal;
    networkRetryCount = 0;
    const maxRetries = 3;
    const statusEl = $('network-message');
    while (networkRetryCount < maxRetries) {
      if (signal.aborted) { connectAbortController = null; autoRetryActive = false; return; }
      networkRetryCount++;
      if (statusEl) statusEl.textContent = '正在重试连接 (' + networkRetryCount + '/' + maxRetries + ')...';
      await new Promise(r => setTimeout(r, 2000));
      if (signal.aborted) { connectAbortController = null; autoRetryActive = false; return; }
      var urls = lanFirst
        ? BACKENDS.filter(isLanIP).concat(BACKENDS.filter(function(u) { return !isLanIP(u); }))
        : BACKENDS;
      for (var i = 0; i < urls.length; i++) {
        if (signal.aborted) { connectAbortController = null; autoRetryActive = false; return; }
        var url = urls[i];
        try {
          const controller = new AbortController();
          const tid = setTimeout(function() { controller.abort(); }, 3000);
          const resp = await fetch(url + '/api/ping', { signal: controller.signal });
          clearTimeout(tid);
          if (resp.ok) {
            setBackend(url);
            $('network-overlay')._shouldShow = false;
            $('network-overlay').classList.add('hidden');
            $('network-overlay').classList.remove('show');
            updateNetworkSelector();
            if (token) {
              loadUserInfo().then(function() { loadHomeData(); });
            }
            showToast('建立连接', '已连接到 ' + url, 'success');
            refreshBackendList();
            connectAbortController = null;
            autoRetryActive = false;
            return;
          }
        } catch (e) { console.log('[更新] 测试版检测失败:', e.message); }
      }
    }
    connectAbortController = null;
    autoRetryActive = false;
    if (statusEl) statusEl.textContent = '无法连接到服务器，请检查网络后手动重试';
  }

  var apiFetchSilent = false;
  var apiFetchNoRetry = false;

  var _wlTreeLimitData = {
    work: { counts: {}, attempted: {} },
    res: { counts: {}, attempted: {} }
  };
  var _wlTreeStopped = { work: false, res: false };

  function wlTreeLimitCfg() {
    var enabled = localStorage.getItem('wlReconnectLimitEnabled') === 'true';
    var limit = Math.max(1, parseInt(localStorage.getItem('wlReconnectLimitCount') || '5', 10) || 5);
    return { enabled: enabled, limit: limit };
  }

  function wlTreeModuleOf(path) {
    if (path === '/api/work/tree') return 'work';
    if (path === '/api/resource/tree') return 'res';
    return null;
  }

  function wlTreeRecordFail(mod, url) {
    var cfg = wlTreeLimitCfg();
    if (!cfg.enabled) return;
    var d = _wlTreeLimitData[mod];
    d.attempted[url] = 1;
    d.counts[url] = (d.counts[url] || 0) + 1;
    var keys = Object.keys(d.attempted);
    if (keys.length && keys.every(function(u) { return d.counts[u] >= cfg.limit; })) {
      _wlTreeStopped[mod] = true;
    }
  }

  function wlTreeReset(mod) {
    _wlTreeLimitData[mod].counts = {};
    _wlTreeLimitData[mod].attempted = {};
    _wlTreeStopped[mod] = false;
  }

  function wlTreeResetAll() {
    wlTreeReset('work');
    wlTreeReset('res');
  }

  async function apiFetch(path, options = {}) {
    const headers = { ...options.headers };
    if (token) headers['Authorization'] = 'Bearer ' + token;
    const isFormData = options.body instanceof FormData;
    var silent = options.silent || apiFetchSilent;
    var noRetry = options.noRetry || apiFetchNoRetry;
    var wlMod = wlTreeModuleOf(path);
    if (wlMod && _wlTreeStopped[wlMod]) {
      var wlErr0 = new Error('重试次数已达上限，已停止自动重连');
      wlErr0.noRetry = true;
      throw wlErr0;
    }
    const doFetch = async (baseUrl) => {
      const opts = { ...options, headers };
      if (isFormData && options.body) {
        opts.body = new FormData();
        for (const [k, v] of options.body.entries()) opts.body.append(k, v);
      }
      let res;
      try {
        res = await fetch(baseUrl + path, opts);
      } catch (e) {
        if (wlMod) wlTreeRecordFail(wlMod, baseUrl);
        throw e;
      }
      if (res.status === 401) {
        token = '';
        localStorage.removeItem('token');
        var errMsg = '未登录';
        try {
          var bodyText = await res.text();
          var bodyJson = JSON.parse(bodyText);
          if (bodyJson.error) errMsg = bodyJson.error;
        } catch (e) {}
        var err401 = new Error(errMsg);
        err401.noRetry = true;
        err401.code = 401;
        showLoginModal();
        throw err401;
      }
      const text = await res.text();
      let data;
      try { data = JSON.parse(text); } catch (e) {
        if (res.ok) { if (wlMod) wlTreeReset(wlMod); return text; }
        const err = new Error(text || '服务器响应异常 (' + res.status + ')');
        err.code = res.status;
        err.noRetry = true;
        throw err;
      }
      if (!res.ok) { const err = new Error(data.error || data.message || '请求失败'); err.code = res.status; err.noRetry = true; throw err; }
      if (wlMod) wlTreeReset(wlMod);
      return data;
    };
    if (isFormData || noRetry) {
      if (!activeBackend) throw new Error('未连接到后端');
      if (isFormData) {
        return await Promise.race([
          doFetch(activeBackend),
          new Promise(function(_, reject) {
            setTimeout(function() { reject(new Error('上传超时，请检查后端连接')); }, 30000);
          })
        ]);
      }
      return await doFetch(activeBackend);
    }
    return await tryBackends(doFetch, fetchAbortController.signal, silent);
  }

  let isRegisterMode = false;

  function showLoginModal() {
    if (token) return;
    var modal = $('login-modal');
    modal._shouldShow = true;
    updateLoginModalVisibility();
    if (!modal.classList.contains('show')) return;
    $('login-username').focus();
    isRegisterMode = false;
    $('login-modal-title').textContent = '登录';
    $('login-submit').textContent = '登录';
    $('switch-to-register').textContent = '还没有账号？点我注册';
  }

  function hideLoginModal() {
    $('login-modal')._shouldShow = false;
    $('login-modal').classList.remove('show');
  }

  function clearToastTimer(toast) {
    if (toast._timeout) clearTimeout(toast._timeout);
    if (toast._countdown) clearInterval(toast._countdown);
    if (toast._raf) cancelAnimationFrame(toast._raf);
    toast._timeout = toast._countdown = toast._raf = null;
  }
  function pauseToastTimer(toast) {
    clearToastTimer(toast);
    var bar = toast.querySelector('.toast-timer');
    if (bar) { bar.style.transition = 'width 0.1s linear'; bar.style.width = '100%'; setTimeout(function() { bar.style.transition = ''; }, 120); }
  }
  function startToastTimer(toast) {
    if (!toast._duration) return;
    var barMs = toast._duration - 300;
    var hold = 120;
    var startToastT = Date.now() + hold;
    var bar = toast.querySelector('.toast-timer');
    if (bar) {
      bar.style.transition = 'width 0.1s linear';
      bar.style.width = '100%';
    }
    toast._countdown = setInterval(function() {
      var el = Date.now() - startToastT;
      if (el < 0) return;
      var rem = barMs - el;
      if (rem <= 0) { clearInterval(toast._countdown); if (bar) { bar.style.transition = 'width 0.3s linear'; bar.style.width = '0%'; } return; }
      if (bar) { bar.style.transition = 'width 0.3s linear'; bar.style.width = (rem / barMs) * 100 + '%'; }
    }, 50);
    toast._timeout = setTimeout(function() { removeToast(toast); }, toast._duration + hold);
  }
  function showToast(title, message, type = 'info', duration = 5000, copyable = true, action = null) {
    if (title === '建立连接' && document.body && document.body.classList.contains('demo-auto-running')) return;
    playSoundFx(type === 'error' || type === 'warning' ? 'toastError' : 'toast');
    const container = $('toast-container');
    const isDownload = type === 'download';
    const existing = container.querySelector('.toast');
    if (existing && !isDownload) {
      const allToasts = container.querySelectorAll('.toast');
      for (const t of allToasts) {
        const exTitle = t.querySelector('.toast-title');
        const exMsg = t.querySelector('.toast-msg');
        if (exTitle && exMsg && exTitle.textContent === title && exMsg.textContent === message) {
          const countEl = t.querySelector('.toast-count');
          if (countEl) {
            const n = parseInt(countEl.textContent.replace('×', '')) || 1;
            countEl.textContent = '×' + (n + 1);
          } else {
            const span = document.createElement('span');
            span.className = 'toast-count';
            span.textContent = '×2';
            t.querySelector('.toast-content').appendChild(span);
          }
          if (duration > 0) { t._duration = duration; clearToastTimer(t); startToastTimer(t); }
          return t;
        }
      }
    }
    const toast = document.createElement('div');
    toast.className = 'toast toast-' + type;
    if (isDownload) {
      toast.classList.add('toast-download');
      toast.setAttribute('data-key', String(title));
    }
    const icons = { error: 'fa-circle-exclamation', info: 'fa-circle-info', success: 'fa-circle-check', warning: 'fa-triangle-exclamation', download: 'fa-spinner fa-spin' };
    toast.innerHTML = '<div class="toast-timer"></div>' +
      '<div class="toast-icon"><i class="fa-solid ' + (icons[type] || icons.info) + '"></i></div>' +
      '<div class="toast-content"><div class="toast-title">' + escapeHtml(title) + '</div>' +
      '<div class="toast-msg">' + escapeHtml(message) + '</div>' +
      (action ? '<button class="toast-action-btn">' + escapeHtml(action.text) + '</button>' : '') +
      '</div>' +
      '<div class="toast-download-track" style="display:none;"><div class="toast-download-fill" style="width:0%"></div></div>' +
      '<div class="toast-actions">' +
      (copyable ? '<button class="toast-copy" title="复制"><i class="fa-solid fa-copy"></i></button>' : '') +
      '<button class="toast-close"><i class="fa-solid fa-xmark"></i></button>' +
      (isDownload ? '<button class="toast-cancel" title="取消">取消</button>' : '') + '</div>';
    while (container.childElementCount >= 128) {
      var evictTarget = null;
      var allT = container.querySelectorAll('.toast');
      for (var ei = 0; ei < allT.length; ei++) { if (allT[ei]._timeout) { evictTarget = allT[ei]; break; } }
      if (!evictTarget) { for (var ej = 0; ej < allT.length; ej++) { if (allT[ej].classList.contains('toast-download')) { evictTarget = allT[ej]; break; } } }
      if (!evictTarget) evictTarget = allT[0];
      if (!evictTarget) break;
      removeToast(evictTarget);
    }
    container.appendChild(toast);

    if (copyable) {
      toast.querySelector('.toast-copy').addEventListener('click', () => {
        navigator.clipboard.writeText(message).then(() => showToast('已复制', '内容已复制到剪贴板', 'success', 2000));
      });
    }
    if (action) {
      toast.querySelector('.toast-action-btn').addEventListener('click', () => {
        removeToast(toast);
        action.callback();
      });
    }
    toast.querySelector('.toast-close').addEventListener('click', () => removeToast(toast));
    const cancelBtn = toast.querySelector('.toast-cancel');
    if (cancelBtn) cancelBtn.addEventListener('click', () => {
      var k0 = toast.getAttribute('data-key') || '';
      if (k0.indexOf('mcinst:') === 0) {
        if (window.electronAPI && window.electronAPI.mcCreateCancel) window.electronAPI.mcCreateCancel();
        if (typeof window.closeMcInstallToasts === 'function') window.closeMcInstallToasts(null, false);
        removeToast(toast);
        return;
      }
      if (k0.indexOf('mcpack:') === 0) {
        if (window.electronAPI && window.electronAPI.mcModpackCancel) window.electronAPI.mcModpackCancel();
        removeToast(toast);
        return;
      }
      if (window.electronAPI && window.electronAPI.mcInstallModCancel) window.electronAPI.mcInstallModCancel();
      var k = toast.getAttribute('data-key');
      if (k && String(k).indexOf('mc:') === 0) {
        var taskName = String(k).replace(/^mc:/, '');
        if (typeof window.syncDownloadTask === 'function') window.syncDownloadTask(taskName, 0, true);
      }
      removeToast(toast);
    });
    if (duration > 0) toast._duration = duration;
    startToastTimer(toast);
    toast.addEventListener('mouseenter', function() { pauseToastTimer(toast); });
    toast.addEventListener('mouseleave', function() { startToastTimer(toast); });
    return toast;
  }
  window.updateDownloadToast = function (key, title, message, percent) {
    var pctRaw = Number(percent);
    var pct = Math.max(0, Math.min(100, Math.round(pctRaw || 0)));
    var container = $('toast-container');
    var keyS = String(key || '');
    var isMainT = /^mc:[^:]+$/.test(keyS);
    var isTotal = /^mc:[^:]+:overall$/.test(keyS);
    var headerMode = pctRaw < 0;
    var toast = null;
    if (container) {
      var all = container.querySelectorAll('.toast-download');
      for (var i = 0; i < all.length; i++) {
        if (all[i].getAttribute('data-key') === keyS) { toast = all[i]; break; }
      }
    }
    if (!toast && container) {
      var clsSel = isMainT ? '.toast-download-main' : (isTotal ? '.toast-download-overall' : '.toast-download-sub');
      var dlAll = container.querySelectorAll(clsSel);
      for (var di = 0; di < dlAll.length; di++) {
        if (!dlAll[di]._timing) { toast = dlAll[di]; break; }
      }
      if (!toast && !isMainT && !isTotal) {
        var dlMain = container.querySelectorAll('.toast-download-main');
        for (var dm = 0; dm < dlMain.length; dm++) {
          if (!dlMain[dm]._timing) { toast = dlMain[dm]; break; }
        }
        if (!toast && dlMain.length) toast = dlMain[0];
      }
    }
    function clearSubs() {
      if (!container) return;
      var subs = container.querySelectorAll('.toast-download-sub, .toast-download-overall');
      for (var si = 0; si < subs.length; si++) removeToast(subs[si]);
    }
    var mainKey = isMainT, mainDone = isMainT && pct >= 100 && String(title).indexOf('安装完成') >= 0;
    if (!toast) {
      toast = showToast(String(title), String(message == null ? '' : message), 'download', 0, false);
      if (toast && key) toast.setAttribute('data-key', keyS);
      if (toast) {
        if (isMainT) toast.classList.add('toast-download-main');
        else if (isTotal) toast.classList.add('toast-download-overall');
        else toast.classList.add('toast-download-sub');
      }
      var tr0 = toast && toast.querySelector('.toast-download-track');
      if (tr0) tr0.style.display = headerMode ? 'none' : '';
      var fl = toast && toast.querySelector('.toast-download-fill');
      if (fl) { if (pct <= 0) fl.classList.add('flow'); else fl.style.width = pct + '%'; }
      if (mainDone) {
        clearSubs();
        toast._timing = true;
        toast.classList.add('timing');
        toast._duration = 2500;
        startToastTimer(toast);
      }
      return toast;
    }
    var titleEl = toast.querySelector('.toast-title');
    var msgEl = toast.querySelector('.toast-msg');
    if (titleEl) titleEl.textContent = String(title);
    if (msgEl) msgEl.textContent = String(message == null ? '' : message);
    var track = toast.querySelector('.toast-download-track');
    var fill = toast.querySelector('.toast-download-fill');
    if (track) track.style.display = headerMode ? 'none' : '';
    if (fill) {
      fill.style.width = pct + '%';
      if (pct <= 0) fill.classList.add('flow');
      else fill.classList.remove('flow');
    }
    if (mainDone && !toast._timing) {
      toast._timing = true;
      toast.classList.add('timing');
      toast._duration = 2500;
      startToastTimer(toast);
    }
    if (mainDone) clearSubs();
    if (container) {
      var clsDrop = toast && toast.classList.contains('toast-download-main') ? '.toast-download-main' : (toast && toast.classList.contains('toast-download-overall') ? '.toast-download-overall' : '.toast-download-sub');
      var dlAll2 = container.querySelectorAll(clsDrop);
      for (var di2 = 0; di2 < dlAll2.length; di2++) {
        if (dlAll2[di2] !== toast) removeToast(dlAll2[di2]);
      }
    }
    return toast;
  };
  // ===== Minecraft 实例安装：3 条可共存进度条 Toast（总进度 / 当前模块 / 当前文件） =====
  window.updateMcInstallToast = function (kind, name, title, message, percent) {
    var container = $('toast-container');
    if (!container) return null;
    var key = 'mcinst:' + kind + ':' + name;
    var toast = null;
    var all = container.querySelectorAll('.toast-download');
    for (var i = 0; i < all.length; i++) { if (all[i].getAttribute('data-key') === key) { toast = all[i]; break; } }
    var pctRaw = Number(percent);
    if (!isFinite(pctRaw)) pctRaw = 0;
    var pct = Math.max(0, Math.min(100, Math.round(pctRaw)));
    if (!toast) {
      toast = showToast(String(title), String(message == null ? '' : message), 'download', 0, false);
      if (!toast) return null;
      toast.setAttribute('data-key', key);
    } else {
      var te = toast.querySelector('.toast-title'); if (te) te.textContent = String(title);
      var me = toast.querySelector('.toast-msg'); if (me) me.textContent = String(message == null ? '' : message);
    }
    var tr = toast.querySelector('.toast-download-track'); if (tr) tr.style.display = '';
    var fl = toast.querySelector('.toast-download-fill');
    if (fl) {
      fl.style.width = pct + '%';
      if (pct <= 0) fl.classList.add('flow'); else fl.classList.remove('flow');
    }
    return toast;
  };
  window.closeMcInstallToasts = function (name, keepTotal) {
    var container = $('toast-container');
    if (!container) return;
    var all = container.querySelectorAll('.toast');
    for (var i = all.length - 1; i >= 0; i--) {
      var k = all[i].getAttribute('data-key') || '';
      if (k.indexOf('mcinst:') !== 0) continue;
      if (name && k.slice(-(String(name).length + 1)) !== ':' + String(name)) continue;
      if (keepTotal && k.indexOf('mcinst:total:') === 0) {
        (function (t) { setTimeout(function () { try { if (t && t.parentNode) removeToast(t); } catch (e) {} }, 2600); })(all[i]);
        continue;
      }
      removeToast(all[i]);
    }
  };
  window.syncDownloadTask = function (name, percent, done) {
    var taskName = String(name || '');
    if (!taskName) return;
    if (done) {
      var exIdx = activeDownloadNames.indexOf(taskName);
      if (exIdx !== -1) {
        activeDownloadNames.splice(exIdx, 1);
        activeDownloadCount = Math.max(0, activeDownloadCount - 1);
        delete downloadProgress[taskName];
        updateDownloadBadge();
        renderDownloadList();
      }
      return;
    }
    if (activeDownloadNames.indexOf(taskName) === -1) {
      activeDownloadNames.push(taskName);
      activeDownloadCount++;
      updateDownloadBadge();
    }
    downloadProgress[taskName] = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
    renderDownloadList();
  };
  window.showToast = showToast;
  window.playSoundFx = playSoundFx;
  window.switchPage = switchPage;

  var soundFxMaster = null;
  function getCtx() {
    if (!soundFxCtx) {
      soundFxCtx = new (window.AudioContext || window.webkitAudioContext)();
      soundFxMaster = soundFxCtx.createGain();
      soundFxMaster.gain.value = 1;
      soundFxMaster.connect(soundFxCtx.destination);
    }
    if (soundFxCtx.state === 'suspended') soundFxCtx.resume();
    return soundFxCtx;
  }
  function tone(t, opt) {
    var c = getCtx();
    var dur = opt.dur;
    var osc = c.createOscillator();
    var g = c.createGain();
    osc.type = opt.type || 'sine';
    osc.frequency.setValueAtTime(opt.freq, t);
    if (opt.endFreq) osc.frequency.exponentialRampToValueAtTime(opt.endFreq, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(opt.vol, t + (opt.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(soundFxMaster);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }
  function noise(t, opt) {
    var c = getCtx();
    var dur = opt.dur;
    var bufSize = Math.ceil(c.sampleRate * dur);
    var buffer = c.createBuffer(1, bufSize, c.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
    var src = c.createBufferSource();
    src.buffer = buffer;
    var filter = c.createBiquadFilter();
    filter.type = opt.type || 'bandpass';
    filter.frequency.setValueAtTime(opt.freq, t);
    if (opt.endFreq) filter.frequency.exponentialRampToValueAtTime(opt.endFreq, t + dur);
    if (opt.q) filter.Q.value = opt.q;
    var g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(opt.vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(soundFxMaster);
    src.start(t);
    src.stop(t + dur + 0.05);
  }
  function playSoundFx(type) {
    if (!soundFxEnabled) return;
    try {
      var c = getCtx();
      var t0 = c.currentTime;
      var fns = {
        toast: function(t) {
          tone(t, { freq: 880,  type: 'sine', dur: 0.50, vol: 0.75, attack: 0.002 });
          tone(t, { freq: 1320, type: 'sine', dur: 0.40, vol: 0.75, attack: 0.002 });
        },
        toastError: function(t) {
          tone(t,       { freq: 196, type: 'sawtooth', dur: 0.16, vol: 1.0, attack: 0.005 });
          tone(t + 0.18,{ freq: 147, type: 'sawtooth', dur: 0.28, vol: 1.0, attack: 0.005 });
        },
        dialogIn: function(t) {
          var dur = 0.45;
          var osc = c.createOscillator();
          var g = c.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(120, t);
          osc.frequency.exponentialRampToValueAtTime(900, t + dur);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(1.0, t + 0.05);
          g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          osc.connect(g).connect(soundFxMaster);
          osc.start(t);
          osc.stop(t + dur + 0.05);
          noise(t, { dur: dur, vol: 1.0, freq: 400, endFreq: 4000, type: 'bandpass', q: 1.2 });
        },
        dialogOut: function(t) {
          noise(t, { dur: 0.18, vol: 0.5, freq: 2400, endFreq: 800, type: 'bandpass', q: 1.4 });
          tone(t + 0.02, { freq: 800, endFreq: 400, type: 'sine', dur: 0.10, vol: 1.0, attack: 0.005 });
        },
        tttMove: function(t) {
          tone(t, { freq: 600, endFreq: 1400, type: 'sine', dur: 0.13, vol: 0.5, attack: 0.002 });
        }
      };
      var fn = fns[type];
      if (fn) fn(t0);
    } catch (e) {}
  }

  function removeToast(toast) {
    if (toast._countdown) clearInterval(toast._countdown);
    if (toast._raf) cancelAnimationFrame(toast._raf);
    toast.classList.add('removing');
    setTimeout(() => { if (toast.parentNode) toast.remove(); }, 300);
  }

  function escapeHtml(str) { return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  let progressAnimId = null;
  function setGlobalProgress(active) {
    const bar = $('global-progress');
    if (active) {
      if (progressAnimId) cancelAnimationFrame(progressAnimId);
      bar.classList.remove('done');
      bar.style.transform = 'scaleX(0)';
      bar.style.opacity = '1';
      bar.style.transition = 'none';
      const startTime = performance.now();
      function animate(now) {
        const elapsed = now - startTime;
        const pct = Math.min(elapsed / 1000, 1);
        bar.style.transform = 'scaleX(' + (pct * 0.75) + ')';
        if (pct < 1) {
          progressAnimId = requestAnimationFrame(animate);
        }
      }
      progressAnimId = requestAnimationFrame(animate);
    } else {
      if (progressAnimId) { cancelAnimationFrame(progressAnimId); progressAnimId = null; }
      bar.style.transition = 'none';
      bar.style.transform = 'scaleX(0.75)';
      bar.style.opacity = '1';
      void bar.offsetWidth;
      bar.style.transition = 'transform 0.3s ease, opacity 0.3s 0.3s ease';
      bar.style.transform = 'scaleX(1)';
      bar.style.opacity = '0';
    }
  }

  function applyThemeColors() {
    document.documentElement.style.setProperty('--theme', themeColor);
    document.documentElement.style.setProperty('--theme-light', lightenColor(themeColor, 0.6));
    document.documentElement.style.setProperty('--theme-bg', hexToRgba(themeColor, 0.12));
    document.documentElement.style.setProperty('--theme-bg-medium', hexToRgba(themeColor, 0.45));
    document.documentElement.style.setProperty('--hover-shadow', '0 4px 16px ' + hexToRgba(themeColor, darkMode ? 0.18 : 0.12));
    $('titlebar-text').textContent = appTitle;
    document.title = appTitle;
  }

  function applyTheme() {
    applyThemeColors();
    if (darkMode) document.body.classList.add('dark');
    else document.body.classList.remove('dark');
    const op = (100 - cardOpacity) / 100;
    document.documentElement.style.setProperty('--card-bg-opacity', op);
    document.documentElement.style.setProperty('--card-bg', darkMode ? hexToRgba('#181920', op) : hexToRgba('#ffffff', op));
    document.documentElement.style.setProperty('--card-bg-secondary', darkMode ? hexToRgba('#16181c', op) : hexToRgba('#f5f7fa', op));
    document.documentElement.style.setProperty('--glass-bg', darkMode ? hexToRgba('#181920', op) : hexToRgba('#ffffff', op));
    const hasBg = (bgType !== 'none' && bgPath);
    const glassEnabled = !document.body.classList.contains('no-glass');
    const cardBlur = parseInt(localStorage.getItem('cardBlurAmount') || '0');
    const bgBlur = parseInt(localStorage.getItem('bgBlurAmount') || '0');
    document.documentElement.style.setProperty('--glass-blur', (hasBg && glassEnabled && cardBlur > 0) ? 'blur(' + cardBlur + 'px)' : 'none');
    const effectiveBgBlur = (bgGlass && hasBg) ? bgBlur : 0;
    document.documentElement.style.setProperty('--bg-blur', effectiveBgBlur > 0 ? effectiveBgBlur + 'px' : '0px');
    const scale = 100 + effectiveBgBlur * 0.4;
    document.documentElement.style.setProperty('--bg-scale', scale + '%');
    document.documentElement.style.setProperty('--bg-offset', ((scale - 100) / -2) + '%');
    document.body.style.background = '';
    const appEl = $('app');
    const pageEl = $('page-container');
    if (appEl) appEl.style.background = '';
    if (pageEl) pageEl.style.background = '';
    if (acrylicEnabled) {
      document.body.style.background = 'transparent';
      if (appEl) appEl.style.background = 'transparent';
      if (pageEl) pageEl.style.background = 'transparent';
    }
    var bgTransparentEnabled = localStorage.getItem('bgTransparentEnabled') === 'true';
    if (hasBg || acrylicEnabled || bgTransparentEnabled) document.body.classList.add('with-bg');
    else document.body.classList.remove('with-bg');
    if (bgType === 'high-contrast') document.body.classList.add('high-contrast');
    else document.body.classList.remove('high-contrast');
    if (bgGlass && hasBg) {
      $('bg-image').classList.add('blur-bg');
      $('bg-video').classList.add('blur-bg');
    } else {
      $('bg-image').classList.remove('blur-bg');
      $('bg-video').classList.remove('blur-bg');
    }
    if (typeof injectBrowserGlassCSS === 'function') {
      injectBrowserGlassCSS();
    }
  }

  function lightenColor(hex, factor) {
    const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    const lr = Math.min(255, Math.round(r + (255 - r) * factor));
    const lg = Math.min(255, Math.round(g + (255 - g) * factor));
    const lb = Math.min(255, Math.round(b + (255 - b) * factor));
    return '#' + [lr, lg, lb].map(v => v.toString(16).padStart(2, '0')).join('');
  }

  function hexToRgba(hex, alpha) {
    const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }

  function navigateTo(page) {
    if (page === currentPage) return;
    navHistory = navHistory.slice(0, navIndex + 1);
    navHistory.push(page);
    navIndex = navHistory.length - 1;
    triggerPageTransition(page);
    switchPage(page);
    updateNavButtons();
  }

  function _layoutTopIn(el, root) {
    if (!el || !root) return 0;
    var top = 0, n = el;
    while (n && n !== root) {
      top += n.offsetTop || 0;
      n = n.offsetParent;
      if (!n) break;
    }
    var anc = el.parentElement;
    while (anc && anc !== root) {
      top -= anc.scrollTop || 0;
      anc = anc.parentElement;
    }
    return top;
  }
  function triggerPageTransition(targetPage) {
    var container = $('page-transition-bars');
    if (!container) return;
    var prevBtn = document.querySelector('.sidebar-btn.active');
    var nextBtn = document.querySelector('.sidebar-btn[data-page="' + targetPage + '"]');
    if (!prevBtn || !nextBtn) return;
    var layoutRoot = container.offsetParent || container.parentElement || container;
    var containerTop = _layoutTopIn(container, layoutRoot);
    var containerH = container.offsetHeight || container.clientHeight;
    var prevMidY = _layoutTopIn(prevBtn, layoutRoot) - containerTop + prevBtn.offsetHeight / 2;
    var nextMidY = _layoutTopIn(nextBtn, layoutRoot) - containerTop + nextBtn.offsetHeight / 2;
    var isMovingDown = nextMidY > prevMidY;
    var prevY, nextY;
    if (isMovingDown) {
      prevY = prevMidY - 18;
      nextY = nextMidY + 18;
    } else {
      prevY = prevMidY + 18;
      nextY = nextMidY - 18;
    }
    var barHeight = Math.abs(nextY - prevY);
    if (barHeight < 4) return;
    _transitionBarBrightness = 1;
    var isAdjacent = barHeight < 40;
    var brightness = _transitionBarBrightness;
    _transitionBarBrightness = Math.min(_transitionBarBrightness + 0.15, 3);
    var bar = document.createElement('div');
    bar.className = 'page-transition-bar';
    bar.style.width = '40px';
    bar.style.height = '40px';
    bar.style.filter = 'brightness(' + brightness + ')';
    if (isMovingDown) {
      bar.style.top = prevY + 'px';
    } else {
      bar.style.bottom = (containerH - prevY) + 'px';
    }
    container.appendChild(bar);
    void bar.offsetWidth;
    bar.style.transition = 'height 0.15s ease-out, opacity 0.07s ease-out';
    bar.style.height = barHeight + 'px';
    bar.style.opacity = '1';
    setTimeout(function() {
      if (isMovingDown) {
        bar.style.transition = 'top 0.12s ease-in-out, height 0.12s ease-in-out, opacity 0.1s ease-in 0.15s';
        bar.style.top = (nextMidY - 20) + 'px';
      } else {
        var currentTop = prevY - barHeight;
        bar.style.bottom = 'auto';
        bar.style.top = currentTop + 'px';
        void bar.offsetWidth;
        bar.style.transition = 'top 0.12s ease-in-out, height 0.12s ease-in-out, opacity 0.1s ease-in 0.15s';
        bar.style.top = (nextMidY - 20) + 'px';
      }
      bar.style.height = '40px';
      bar.style.opacity = '0';
    }, 180);
    setTimeout(function() { bar.remove(); }, 600);
    clearTimeout(_transitionBarTimer);
    _transitionBarTimer = setTimeout(function() { _transitionBarBrightness = 1; }, 300);
  }

  function updateNetworkOverlayVisibility() {
    const overlay = $('network-overlay');
    if (!overlay) return;
    const visiblePages = ['home', 'search', 'announcements'];
    if (overlay._shouldShow && visiblePages.includes(currentPage)) {
      overlay.classList.remove('hidden');
      overlay.classList.add('show');
    } else {
      overlay.classList.add('hidden');
      overlay.classList.remove('show');
    }
  }

  function updateLoginModalVisibility() {
    const modal = $('login-modal');
    if (!modal) return;
    const visiblePages = ['home', 'search', 'announcements'];
    if (modal._shouldShow && visiblePages.includes(currentPage)) {
      modal.classList.add('show');
    } else {
      modal.classList.remove('show');
    }
  }

  function switchPage(page) {
    var prevPage = currentPage;
    if (page !== 'widgets' && window.__toolReturnPage) window.__toolReturnPage = null;
    // 离开 mmd 页面时不再销毁模型，保留渲染状态
    currentPage = page;
    qsa('.page').forEach(p => p.classList.remove('active'));
    const pageEl = $('page-' + page);
    if (pageEl) {
      pageEl.classList.add('active');
      var cards = pageEl.querySelectorAll('.card, .announcement-card, .learning-info-card, .xxt-placeholder, .browser-container, .python-editor-panel, .python-terminal-panel');
      cards.forEach(function(card) {
        card.style.animation = 'none';
      });
      requestAnimationFrame(function() {
        cards.forEach(function(card, i) {
          card.style.animation = 'pageIn 0.35s ease-out ' + (i * 0.05) + 's both';
        });
      });
    }
    qsa('.sidebar-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.page === page);
    });
    updateNetworkOverlayVisibility();
    updateLoginModalVisibility();
    if (_networkDeferred && ['home', 'search', 'announcements'].includes(page)) {
      _networkDeferred = false;
      $('network-overlay')._shouldShow = true;
      $('network-overlay').classList.remove('hidden');
      $('network-overlay').classList.add('show');
      updateNetworkSelector();
      startNetworkMonitor();
      startResourcePolling();
    }
    if (page === 'home') { 
      setGlobalProgress(true);
      apiFetchNoRetry = true;
      setTimeout(function() {
        loadHomeData().finally(function() { apiFetchNoRetry = false; setGlobalProgress(false); });
      }, 50);
    }
    if (page === 'appearance') renderAppearancePage();
    if (page === 'browser') initBrowser();
    if (page === 'announcements') loadAnnouncements();
    if (page === 'xxt') {
      console.log('[XXT] switchPage -> xxt, pageEl:', $('page-xxt'), 'xxtTabs.length:', xxtTabs.length);
      initXxt();
    }
    if (page === 'python') { initPythonPage(); }
    if (page === 'vpn') { try { if (typeof window.vpnPageActivate === 'function') window.vpnPageActivate(); } catch (e) {} }
    if (page === 'mmd') { if (window.MMDViewer) window.MMDViewer.init($('page-mmd')); }
  }

  // ====== 桌面分身控制面板 ======
  function rdpStatusTitle() { return $('rdp-status-title'); }
  function rdpStatusDesc() { return $('rdp-status-desc'); }
  function rdpControls() { return $('rdp-controls'); }

  function updateRdpUI(isRunning) {
    var title = rdpStatusTitle();
    var desc = rdpStatusDesc();
    var ctrls = rdpControls();
    if (!title || !desc || !ctrls) return;
    // 同步更新工具栏状态文字与圆点
    var barText = $('rdp-status-text');
    var barDot = $('rdp-status-dot');
    var titleDot = $('rdp-status-title-dot');
    if (isRunning) {
      title.textContent = '服务正在运行';
      desc.textContent = '远程桌面在后台独立运行，可随时操作窗口';
      if (barText) barText.textContent = '服务在线';
      if (barDot) { barDot.className = 'rdp-status-dot status-running'; }
      if (titleDot) { titleDot.style.background = '#22c55e'; }
      ctrls.innerHTML =
        '<button class="btn btn-outline" id="btn-rdp-config"><i class="fa-solid fa-gear"></i> 配置</button>' +
        '<button class="btn btn-primary" id="btn-rdp-show"><i class="fa-solid fa-window-maximize"></i> 打开桌面分身窗口</button>' +
        '<button class="btn btn-outline" id="btn-rdp-reconnect"><i class="fa-solid fa-rotate-right"></i> 重新连接</button>' +
        '<button class="btn btn-outline" id="btn-rdp-hide"><i class="fa-solid fa-eye-slash"></i> 隐藏窗口</button>' +
        '<button class="btn btn-outline" id="btn-rdp-restart"><i class="fa-solid fa-rotate"></i> 重启服务</button>' +
        '<button class="btn btn-danger" id="btn-rdp-logoff"><i class="fa-solid fa-right-from-bracket"></i> 注销并关闭</button>';
    } else {
      title.textContent = '服务未启动';
      desc.textContent = '启动后将拉起系统原生 RDP 窗口';
      if (barText) barText.textContent = '服务离线';
      if (barDot) { barDot.className = 'rdp-status-dot status-error'; }
      if (titleDot) { titleDot.style.background = '#f59e0b'; }
      ctrls.innerHTML =
        '<button class="btn btn-outline" id="btn-rdp-config"><i class="fa-solid fa-gear"></i> 配置</button>' +
        '<button class="btn btn-primary" id="btn-rdp-start"><i class="fa-solid fa-play"></i> 连接服务</button>';
    }
    bindRdpEvents();
  }

  function bindRdpEvents() {
    var bind = function (id, fn) {
      var el = document.getElementById(id);
      if (el) el.onclick = fn;
    };
    bind('btn-rdp-config', function () { openRdpConfigDialog(); });
    bind('btn-rdp-start', function () {
      var t = rdpStatusTitle(); if (t) t.textContent = '正在连接...';
      var d = rdpStatusDesc(); if (d) d.textContent = '请稍候';
      if (API && API.startChildSession) API.startChildSession();
    });
    bind('btn-rdp-show', function () { if (API && API.showChildSession) API.showChildSession(); });
    bind('btn-rdp-reconnect', function () { if (API && API.restartChildSession) API.restartChildSession(); });
    bind('btn-rdp-hide', function () { if (API && API.hideChildSession) API.hideChildSession(); });
    bind('btn-rdp-logoff', function () {
      if (API && API.logoffChildSession) API.logoffChildSession();
      updateRdpUI(false);
    });
    bind('btn-rdp-restart', function () {
      if (API && API.closeChildSession) API.closeChildSession();
      setTimeout(function () { if (API && API.startChildSession) API.startChildSession(); }, 1000);
    });
  }

  // ====== 桌面分身配置对话框 ======
  function rdpCfgEl(id) { return document.getElementById(id); }

  function updateRdpCfgSliders() {
    rdpCfgEl('rdp-cfg-w-val').textContent = rdpCfgEl('rdp-cfg-w').value + 'px';
    rdpCfgEl('rdp-cfg-h-val').textContent = rdpCfgEl('rdp-cfg-h').value + 'px';
  }

  function fillRdpConfigFields(cfg, size) {
    var wEl = rdpCfgEl('rdp-cfg-w');
    var hEl = rdpCfgEl('rdp-cfg-h');
    wEl.min = 640; wEl.max = size.width; wEl.step = 80;
    hEl.min = 480; hEl.max = size.height; hEl.step = 60;
    rdpCfgEl('rdp-cfg-enabled').checked = !!cfg.enabled;
    wEl.value = cfg.width >= wEl.min ? Math.min(cfg.width, wEl.max) : size.width;
    hEl.value = cfg.height >= hEl.min ? Math.min(cfg.height, hEl.max) : size.height;
    rdpCfgEl('rdp-cfg-w-range').textContent = '640 - ' + size.width;
    rdpCfgEl('rdp-cfg-h-range').textContent = '480 - ' + size.height;
    rdpCfgEl('rdp-cfg-fields').style.display = rdpCfgEl('rdp-cfg-enabled').checked ? 'block' : 'none';
    updateRdpCfgSliders();
    rdpCfgEl('rdp-config-modal').classList.add('show');
  }

  function openRdpConfigDialog() {
    var loaded = function (cfg) {
      cfg = cfg || { enabled: false, width: 0, height: 0 };
      if (API && API.getScreenSize) {
        API.getScreenSize().then(function (size) {
          fillRdpConfigFields(cfg, size || { width: 1920, height: 1080 });
        });
      } else {
        fillRdpConfigFields(cfg, { width: 1920, height: 1080 });
      }
    };
    if (API && API.getRdpConfig) API.getRdpConfig().then(loaded);
    else loaded(null);
  }

  function closeRdpConfigDialog() {
    var m = rdpCfgEl('rdp-config-modal');
    if (m) m.classList.remove('show');
  }

  function saveRdpConfigThen(notify) {
    var cfg = {
      enabled: rdpCfgEl('rdp-cfg-enabled').checked,
      width: parseInt(rdpCfgEl('rdp-cfg-w').value, 10) || 0,
      height: parseInt(rdpCfgEl('rdp-cfg-h').value, 10) || 0
    };
    if (API && API.setRdpConfig) API.setRdpConfig(cfg);
    closeRdpConfigDialog();
    if (notify === 'reload') {
      if (API && API.closeChildSession) API.closeChildSession();
      setTimeout(function () { if (API && API.startChildSession) API.startChildSession(); }, 1000);
    }
  }

  function initRdpConfigDialog() {
    var el = rdpCfgEl;
    var enabledEl = el('rdp-cfg-enabled');
    if (!enabledEl) return;
    enabledEl.onchange = function () {
      el('rdp-cfg-fields').style.display = enabledEl.checked ? 'block' : 'none';
    };
    el('rdp-cfg-w').oninput = updateRdpCfgSliders;
    el('rdp-cfg-h').oninput = updateRdpCfgSliders;
    el('rdp-cfg-cancel').onclick = closeRdpConfigDialog;
    el('rdp-config-modal').onclick = function (e) { if (e.target === el('rdp-config-modal')) closeRdpConfigDialog(); };
    el('rdp-cfg-save').onclick = function () {
      var doSave = function () { saveRdpConfigThen(null); };
      var askReload = function () { el('rdp-reload-modal').classList.add('show'); };
      if (API && API.getRdpStatus) API.getRdpStatus().then(function (running) { if (running) askReload(); else doSave(); });
      else doSave();
    };
    el('rdp-reload-cancel').onclick = function () { el('rdp-reload-modal').classList.remove('show'); };
    el('rdp-reload-not').onclick = function () { el('rdp-reload-modal').classList.remove('show'); saveRdpConfigThen(null); };
    el('rdp-reload-do').onclick = function () { el('rdp-reload-modal').classList.remove('show'); saveRdpConfigThen('reload'); };
    el('rdp-reload-modal').onclick = function (e) { if (e.target === el('rdp-reload-modal')) el('rdp-reload-modal').classList.remove('show'); };
  }

  function initRdpPanel() {
    if (API && API.onRdpStatusChanged) {
      API.onRdpStatusChanged(function (running) { updateRdpUI(running); });
    }
    // 主动查询一次当前状态，校正切换页面/刷新后的事件遗漏
    if (API && API.getRdpStatus) {
      API.getRdpStatus().then(function (running) { updateRdpUI(!!running); });
    }
    bindRdpEvents();
    initRdpConfigDialog();
  }

  function updateNavButtons() {
    $('btn-back').disabled = navIndex <= 0;
    $('btn-forward').disabled = navIndex >= navHistory.length - 1;
  }

  function goBack() {
    if (navIndex > 0) { navIndex--; switchPage(navHistory[navIndex]); updateNavButtons(); }
  }

  function goForward() {
    if (navIndex < navHistory.length - 1) { navIndex++; switchPage(navHistory[navIndex]); updateNavButtons(); }
  }

  function renderAppearancePage() {
    const container = $('theme-colors');
    container.innerHTML = PRESET_COLORS.map(c =>
      '<div class="theme-color' + (c === themeColor ? ' selected' : '') + '" style="background:' + c + '" data-color="' + c + '"></div>'
    ).join('');
    container.querySelectorAll('.theme-color').forEach(el => {
      el.addEventListener('click', () => {
        themeColor = el.dataset.color;
        localStorage.setItem('themeColor', themeColor);
        $('custom-color').value = themeColor;
        $('custom-color-text').value = themeColor;
        applyTheme();
        renderAppearancePage();
      });
    });
    $('custom-color').value = themeColor;
    $('custom-color-text').value = themeColor;
    $('dark-mode-toggle').checked = darkMode;
    $('opacity-slider').value = cardOpacity;
    $('opacity-value').textContent = cardOpacity + '%';
    const bgGlassToggle = $('bg-glass-toggle');
    if (bgGlassToggle) bgGlassToggle.checked = bgGlass;
    updateBgOptions();
    updateBgPreview();
    updateSplashOptions();
    var bgVolSlider = $('bg-video-volume-slider');
    var bgVolVal = $('bg-video-volume-value');
    if (bgVolSlider) bgVolSlider.value = bgVideoVolume;
    if (bgVolVal) bgVolVal.textContent = bgVideoVolume + '%';
    var fwSlider2 = $('font-weight-slider');
    var fwVal2 = $('font-weight-value');
    if (fwSlider2) fwSlider2.value = fontWeightSetting;
    if (fwVal2) fwVal2.textContent = fontWeightSetting;
    var fsSlider2 = $('font-size-slider');
    var fsVal2 = $('font-size-value');
    if (fsSlider2) fsSlider2.value = fontSizeSetting;
    if (fsVal2) fsVal2.textContent = fontSizeSetting + '%';
    var fcPicker2 = $('font-color-picker');
    if (fcPicker2) fcPicker2.value = fontColorSetting || '#2c3e50';
    var fontNameEl = $('font-name');
    if (fontNameEl) {
      if (customFontFamily) {
        fontNameEl.style.display = '';
        fontNameEl.innerHTML = '<i class="fa-solid fa-check-circle" style="color:#22c55e;"></i> ' + customFontFamily;
      } else {
        fontNameEl.style.display = 'none';
      }
    }
    // 所有卡片统一高度（跨行对齐）
    equalizeAppearanceCards();
  }

  function equalizeAppearanceCards() {
    var ag = document.querySelector('.appearance-grid');
    if (!ag || ag.style.display === 'none' || !ag.offsetParent) return;
    var cards = document.querySelectorAll('.appearance-grid .card');
    if (!cards.length) return;
    var maxH = 0;
    // 先恢复 auto 以测量真实高度
    cards.forEach(function(c) { c.style.height = 'auto'; });
    cards.forEach(function(c) { var h = c.offsetHeight; if (h > maxH) maxH = h; });
    cards.forEach(function(c) { c.style.height = maxH + 'px'; });
  }

  function updateSplashOptions() {
    qsa('.splash-type-option').forEach(function(opt) {
      opt.classList.toggle('selected', opt.dataset.type === splashType);
    });
    var selBtn = $('select-splash-file');
    var infoEl = $('splash-info');
    if (splashType === 'video' || splashType === 'image') {
      if (selBtn) selBtn.style.display = '';
      if (infoEl) {
        infoEl.style.display = '';
        if (splashPath) {
          var fileName = splashPath.split(/[\\/]/).pop();
          infoEl.innerHTML = '<i class="fa-solid fa-check-circle" style="color:#22c55e;"></i> 已选择: ' + escapeHtml(fileName);
        } else {
          infoEl.innerHTML = '<i class="fa-solid fa-circle-exclamation" style="color:#eab308;"></i> 未选择文件';
        }
      }
    } else if (splashType === 'bg') {
      if (selBtn) selBtn.style.display = 'none';
      if (infoEl) {
        infoEl.style.display = '';
        infoEl.innerHTML = (bgPath ? '<i class="fa-solid fa-check-circle" style="color:#22c55e;"></i> 跟随当前背景' : '<i class="fa-solid fa-circle-exclamation" style="color:#eab308;"></i> 请先设置背景');
      }
    } else {
      if (selBtn) selBtn.style.display = 'none';
      if (infoEl) infoEl.style.display = 'none';
    }
    var volRow = $('splash-volume-row');
    if (volRow) volRow.style.display = (splashType === 'video' || (splashType === 'bg' && bgType === 'video')) ? '' : 'none';
    var volSlider = $('splash-volume-slider');
    var volVal = $('splash-volume-value');
    if (volSlider) volSlider.value = splashVolume;
    if (volVal) volVal.textContent = splashVolume + '%';
  }

  function updateBgOptions() {
    qsa('.bg-option').forEach(opt => {
      opt.classList.toggle('selected', opt.dataset.bg === bgType);
    });
    var volRow = $('bg-video-volume-row');
    if (volRow) volRow.style.display = (bgType === 'video') ? '' : 'none';
  }

  function updateBgPreview() {
    const preview = $('bg-preview');
    if (bgType === 'none') {
      preview.innerHTML = '<span style="color:var(--text-secondary);font-size:13px;">无背景</span>';
    } else if (bgType === 'image') {
      preview.innerHTML = bgPath ? '<img src="' + bgPath + '" style="width:100%;height:100%;object-fit:cover;">' : '<span style="color:var(--text-secondary);font-size:13px;">未选择图片</span>';
    } else if (bgType === 'video') {
      preview.innerHTML = bgPath ? '<video src="' + bgPath + '" style="width:100%;height:100%;object-fit:cover;" loop muted playsinline></video>' : '<span style="color:var(--text-secondary);font-size:13px;">未选择视频</span>';
      const v = preview.querySelector('video');
      if (v) v.play().catch(() => {});
    } else if (bgType === 'high-contrast') {
      preview.innerHTML = '<span style="color:var(--text-secondary);font-size:13px;"><i class="fa-solid fa-circle-half-stroke"></i> 高对比度</span>';
    }
  }

  function applyBackground() {
    $('bg-image').style.display = 'none';
    $('bg-image').src = '';
    $('bg-video').style.display = 'none';
    $('bg-video').pause();
    $('bg-video').src = '';
    if (bgType === 'image' && bgPath) {
      $('bg-image').src = bgPath;
      $('bg-image').style.display = 'block';
    } else if (bgType === 'video' && bgPath) {
      $('bg-video').src = bgPath;
      $('bg-video').load();
      $('bg-video').style.display = 'block';
      $('bg-video').play().catch(() => {});
      $('bg-video').volume = bgVideoVolume / 100;
    }
    applyTheme();
  }

  var __appBgState = null;
  window.applyAppearanceSettings = function () {
    themeColor = localStorage.getItem('themeColor') || '#3b82f6';
    darkMode = localStorage.getItem('darkMode') === 'true';
    bgType = localStorage.getItem('bgType') || 'none';
    bgPath = localStorage.getItem('bgPath') || '';
    cardOpacity = parseInt(localStorage.getItem('cardOpacity') || '0');
    bgGlass = localStorage.getItem('bgGlass') === 'true';
    try { applyTheme(); } catch (e) {}
    var bgKey = bgType + '\u0000' + bgPath;
    if (__appBgState !== bgKey) {
      __appBgState = bgKey;
      try { applyBackground(); } catch (e) {}
    }
    if (typeof window.__applyCardStyle === 'function') { try { window.__applyCardStyle(); } catch (e) {} }
  };

  function applyFont() {
    // 清除旧的 body 内联样式
    document.body.style.fontFamily = '';
    document.body.style.fontWeight = '';
    document.body.style.fontSize = '';
    document.body.style.color = '';

    // @font-face 声明
    var faceId = 'custom-font-face';
    var faceExisting = document.getElementById(faceId);
    if (faceExisting) faceExisting.remove();
    if (customFontFamily && customFontPath) {
      var fontUrl = customFontPath;
      // 将 Windows 原始路径转换为 file:// URL（兼容旧数据）
      if (/^[a-zA-Z]:[\\\/]/.test(fontUrl)) {
        fontUrl = 'file:///' + fontUrl.replace(/\\/g, '/');
      }
      var faceStyle = document.createElement('style');
      faceStyle.id = faceId;
      faceStyle.textContent = '@font-face{font-family:"CustomFont";src:url("' + fontUrl + '") format("truetype");font-display:block;}';
      document.head.appendChild(faceStyle);
    }

    // 全局字体样式
    var styleId = 'custom-font-global';
    var existing = document.getElementById(styleId);
    if (existing) existing.remove();

    var fontFamily = customFontFamily ? '"CustomFont", "Microsoft YaHei", "微软雅黑", "Segoe UI", sans-serif' : '"Microsoft YaHei", "微软雅黑", "Segoe UI", sans-serif';
    var defaultFamily = '"Microsoft YaHei", "微软雅黑", "Segoe UI", sans-serif';
    var baseHomework = 20; // 80%时作业=16px
    var hwSize = Math.round(baseHomework * (fontSizeSetting / 100));
    var scaledSize = Math.round(hwSize / 1.15);

    var css = '';
    // 1. body 仅设置字体族、粗细、颜色，不强制字号（避免覆盖浏览器/学习通/设置页）
    css += 'body{font-family:' + fontFamily + '!important;font-weight:' + fontWeightSetting + '!important;';
    if (fontColorSetting) css += 'color:' + fontColorSetting + '!important;';
    css += '}';
    // 2. 标题栏/侧边栏/浏览器容器重置字体族（保留各区域原始字号）
    css += '#titlebar{font-family:' + defaultFamily + '!important;}';
    css += '#sidebar{font-family:' + defaultFamily + '!important;}';
    css += '.browser-container{font-family:' + defaultFamily + '!important;}';
    // 3. 仅作业/文件列表/树节点使用自定义字号
    css += '.page .card-body,.page .file-item,.page .file-list,.page .tree-node-item{font-size:' + hwSize + 'px!important;}';

    var style = document.createElement('style');
    style.id = styleId;
    style.textContent = css;
    document.head.appendChild(style);
  }

  window.applyFontSettings = function () {
    fontWeightSetting = parseInt(localStorage.getItem('fontWeight')) || 400;
    fontSizeSetting = parseInt(localStorage.getItem('fontSize')) || 80;
    fontColorSetting = localStorage.getItem('fontColor') || '';
    try { applyFont(); } catch (e) {}
  };
  window.syncA11ySettings = function () {
    soundFxEnabled = localStorage.getItem('soundFxEnabled') !== 'false';
    tapFeedbackEnabled = localStorage.getItem('tapFeedbackEnabled') === 'true';
  };

  async function login() {
    const username = $('login-username').value.trim();
    const password = $('login-password').value.trim();
    if (!username || !password) { showToast('提示', '请输入用户名和密码', 'error'); return; }
    setGlobalProgress(true);
    try {
      const data = await apiFetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      token = data.token;
      localStorage.setItem('token', token);
      hideLoginModal();
      markFirstGuideDone();
      showToast('登录成功', '欢迎回来，' + username, 'success');
      await loadUserInfo();
      loadHomeData();
    } catch (e) {
      showToast('登录失败', e.message, 'error', 5000, true);
    } finally {
      setGlobalProgress(false);
    }
  }

  async function register() {
    const username = $('login-username').value.trim();
    const password = $('login-password').value.trim();
    const passwordConfirm = $('login-password-confirm').value.trim();
    if (!username || !password) { showToast('提示', '请输入用户名和密码', 'error'); return; }
    if (password.length < 6) { showToast('提示', '密码至少6位', 'error'); return; }
    if (password !== passwordConfirm) { showToast('提示', '两次输入的密码不一致', 'error'); return; }
    setGlobalProgress(true);
    try {
      const data = await apiFetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      token = data.token;
      localStorage.setItem('token', token);
      hideLoginModal();
      markFirstGuideDone();
      showToast('注册成功', '欢迎加入，' + username, 'success');
      await loadUserInfo();
      loadHomeData();
    } catch (e) {
      showToast('注册失败', e.message, 'error', 5000, true);
      if (e.message.includes('已经存在') || e.message.includes('已被注册')) {
        isRegisterMode = false;
        $('login-modal-title').textContent = '登录';
        $('login-submit').textContent = '登录';
        $('switch-to-register').textContent = '还没有账号？点我注册';
        $('login-password-confirm-wrapper').style.display = 'none';
      }
    } finally {
      setGlobalProgress(false);
    }
  }

  var __clientReported = false;
  function reportClientDevice() {
    if (__clientReported || !token) return;
    if (!window.electronAPI || !electronAPI.getRuntimeInfo) { __clientReported = true; return; }
    __clientReported = true;
    electronAPI.getRuntimeInfo().then(function (info) {
      if (!info) return;
      apiFetch('/api/client/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ app_version: info.version || '', computer_name: info.hostname || '' }),
        silent: true
      }).catch(function () { __clientReported = false; });
    }).catch(function () { __clientReported = false; });
  }

  async function loadUserInfo() {
    if (!token) return;
    try {
      const data = await apiFetch('/api/user/info');
      userInfo = data;
      nickname = data.nickname || data.username || '';
      reportClientDevice();
      if (API && API.setDeveloper) {
        API.setDeveloper(!!data.is_developer || forceDeveloper);
      }
      if (data.is_developer || forceDeveloper) {
        var logBtn = document.querySelector('.sidebar-btn[data-page="log"]');
        if (logBtn) logBtn.style.display = '';
        var devTab = document.getElementById('developer-tab');
        if (devTab) devTab.style.display = '';
        initLogCapture();
      }
      if (data.avatar && !data.avatar.startsWith('http')) {
        avatar = getBackend() + data.avatar;
      } else {
        avatar = data.avatar || '';
      }
      if (avatar) {
        try {
          var imgResp = await fetch(avatar);
          var blob = await imgResp.blob();
          var base64 = await new Promise(function(resolve, reject) {
            var reader = new FileReader();
            reader.onloadend = function() { resolve(reader.result); };
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
          data._cachedAvatar = base64;
        } catch (e) {}
      }
      localStorage.setItem('nickname', nickname);
      localStorage.setItem('avatar', avatar);
      localStorage.setItem('cachedUserInfo', JSON.stringify(data));
      updateAvatarUI();
      loadLearningInfo();
    } catch (e) {
      var cached = localStorage.getItem('cachedUserInfo');
      if (cached) {
        try {
          var cachedData = JSON.parse(cached);
          userInfo = cachedData;
          nickname = cachedData.nickname || cachedData.username || localStorage.getItem('nickname') || '';
          avatar = cachedData._cachedAvatar || cachedData.avatar || localStorage.getItem('avatar') || '';
          if (API && API.setDeveloper) {
            API.setDeveloper(!!cachedData.is_developer || forceDeveloper);
          }
          if (cachedData.is_developer || forceDeveloper) {
            var logBtn2 = document.querySelector('.sidebar-btn[data-page="log"]');
            if (logBtn2) logBtn2.style.display = '';
            var devTab2 = document.getElementById('developer-tab');
            if (devTab2) devTab2.style.display = '';
            initLogCapture();
          }
          updateAvatarUI();
          loadLearningInfo();
          console.log('[App] 从本地缓存恢复用户信息（离线模式）');
        } catch (e2) {
          console.error('[App] 本地缓存解析失败', e2);
        }
      }
      if (!cached && e.code !== 401) showToast('获取用户信息失败', e.message, 'error', 3000, true);
    }
  }

  function updateAvatarUI() {
    const btn = $('avatar-btn');
    const popupNick = $('popup-nickname');
    if (nickname) {
      popupNick.textContent = nickname;
      btn.title = nickname;
    } else {
      popupNick.textContent = '未登录';
      btn.title = '用户菜单';
    }
    if (avatar) {
      btn.style.backgroundImage = 'url(' + avatar + ')';
      btn.innerHTML = '';
    } else {
      btn.style.backgroundImage = '';
      btn.innerHTML = '<i class="fa-solid fa-user"></i>';
    }
  }

  function toggleLearningSensitive(hidden) {
    const fields = [
      { id: 'learning-name', key: 'name' },
      { id: 'learning-unit', key: 'unit' },
      { id: 'learning-account', key: 'account' },
      { id: 'learning-password', key: 'password' }
    ];
    fields.forEach(f => {
      const el = document.getElementById(f.id);
      if (!el) return;
      const real = el.dataset.realValue || '';
      if (hidden) {
        el.dataset.realValue = real || el.textContent;
        el.textContent = '*'.repeat(real.length || el.textContent.length);
      } else {
        el.textContent = el.dataset.realValue || el.textContent;
      }
    });
  }

  async function loadLearningInfo() {
    const infoEl = $('learning-info');
    if (!userInfo || !token) {
      if (infoEl) infoEl.style.display = 'none';
      return;
    }
    try {
      const realName = userInfo.username || '';
      const data = await apiFetch('/api/get_learning_info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ real_name: realName })
      });
      if (data && infoEl) {
        var localCreds = null;
        try { localCreds = JSON.parse(localStorage.getItem('xxtLocalCredentials') || 'null'); } catch(e) {}
        if (localCreds && localCreds.account) {
          data.account = localCreds.account;
          if (localCreds.password) data.password = localCreds.password;
          if (localCreds.unit) data.unit = localCreds.unit;
        }
        if (!data.account) {
          $('learning-info-data-row').style.display = 'none';
          $('learning-info-no-data-row').style.display = '';
          infoEl.style.display = 'block';
          showXxtLearningInfoNoData();
          return;
        }
        $('learning-info-data-row').style.display = '';
        $('learning-info-no-data-row').style.display = 'none';
        var unitText = data.unit || (cfg.defaultUnit || '');
        $('learning-name').textContent = realName;
        $('learning-name').dataset.realValue = realName;
        $('learning-unit').textContent = unitText;
        $('learning-unit').dataset.realValue = unitText;
        $('learning-account').textContent = data.account || '-';
        $('learning-account').dataset.realValue = data.account || '-';
        $('learning-password').textContent = data.password || '-';
        $('learning-password').dataset.realValue = data.password || '-';
        infoEl.style.display = 'block';
        syncXxtLearningInfo(realName, unitText, data);
        toggleLearningSensitive(true);
        infoEl.querySelectorAll('.copy-btn').forEach(btn => {
          btn.onclick = () => {
            const type = btn.dataset.copy;
            let text = '';
            if (type === 'unit') text = $('learning-unit').dataset.realValue || '';
            else if (type === 'account') text = $('learning-account').dataset.realValue || '';
            else if (type === 'password') text = $('learning-password').dataset.realValue || '';
            navigator.clipboard.writeText(text).then(() => showToast('已复制', '内容已复制到剪贴板', 'success', 2000));
          };
        });
      } else if (infoEl) {
        $('learning-info-data-row').style.display = 'none';
        $('learning-info-no-data-row').style.display = '';
        infoEl.style.display = 'block';
        showXxtLearningInfoNoData();
      }
    } catch (e) {
      console.error('加载学习通信息失败:', e);
      var localCreds = null;
      try { localCreds = JSON.parse(localStorage.getItem('xxtLocalCredentials') || 'null'); } catch(e2) {}
      if (localCreds && localCreds.account && infoEl) {
        var unitText = localCreds.unit || (cfg.defaultUnit || '');
        var realName = userInfo.username || '';
        $('learning-name').textContent = realName;
        $('learning-name').dataset.realValue = realName;
        $('learning-unit').textContent = unitText;
        $('learning-unit').dataset.realValue = unitText;
        $('learning-account').textContent = localCreds.account;
        $('learning-account').dataset.realValue = localCreds.account;
        $('learning-password').textContent = localCreds.password || '-';
        $('learning-password').dataset.realValue = localCreds.password || '-';
        $('learning-info-data-row').style.display = '';
        $('learning-info-no-data-row').style.display = 'none';
        infoEl.style.display = 'block';
        syncXxtLearningInfo(realName, unitText, { account: localCreds.account, password: localCreds.password || '-', unit: unitText });
        toggleLearningSensitive(true);
      } else {
        if (infoEl) {
          $('learning-info-data-row').style.display = 'none';
          $('learning-info-no-data-row').style.display = '';
          infoEl.style.display = 'block';
        }
        showXxtLearningInfoNoData();
      }
    }
  }

  async function loadHomeData() {
    await loadUserInfo();
    await loadWorkTree();
    await loadResourceTree();
    if (token) loadWeather();
  }

  function backupExpandedIds(container) {
    var ids = [];
    if (!container) return ids;
    container.querySelectorAll('.tree-node[id^="children-"]').forEach(function(el) {
      if (el.style.display === 'block') ids.push(el.id);
    });
    return ids;
  }
  function restoreExpandedIds(container, ids) {
    if (!container || !ids || !ids.length) return;
    ids.forEach(function(id) {
      var el = container.querySelector('#' + CSS.escape(id));
      if (el) {
        el.style.display = 'block';
        var nodeId = id.replace('children-', '');
        var parentLi = el.closest('li');
        if (parentLi) {
          var icon = parentLi.querySelector('.toggle-icon[data-nodeid] i');
          if (icon) icon.className = 'fa-solid fa-caret-down';
        }
      }
    });
  }

  async function loadWorkTree() {
    const container = $('work-tree-container');
    if (!token) { container.innerHTML = '<div class="empty-state">请先登录</div>'; return; }
    try {
      var expanded = backupExpandedIds(container);
      const data = await apiFetch('/api/work/tree');
      workTreeData = data;
      container.innerHTML = renderTree(data, 'work');
      bindTreeEvents(container, 'work');
      bindDragDrop(container, 'work');
      restoreExpandedIds(container, expanded);
    } catch (e) {
      container.innerHTML = '<div class="empty-state">加载失败: ' + escapeHtml(e.message) + '</div>';
    }
  }

  function waitUserInfo(maxWait) {
    return new Promise(function (resolve) {
      if (userInfo) { resolve(userInfo); return; }
      var waited = 0;
      var itv = setInterval(function () {
        waited += 150;
        if (userInfo || waited >= (maxWait || 8000)) {
          clearInterval(itv);
          resolve(userInfo);
        }
      }, 150);
    });
  }

  window.renderWorkTreeWidget = async function (container, prefix) {
    if (!container) return;
    if (!token) { container.innerHTML = '<div class="empty-state">请先登录</div>'; return; }
    await waitUserInfo();
    try {
      var data = await apiFetch('/api/work/tree');
      container.innerHTML = renderTree(data, 'work', prefix || '');
      bindTreeEvents(container, 'work');
      bindDragDrop(container, 'work');
      var roots = container.querySelectorAll('.tree-root > .tree-node');
      Array.prototype.forEach.call(roots, function (li) {
        var icon = li.querySelector(':scope > .tree-node-item .toggle-icon');
        var nodeId = icon && icon.dataset.nodeid;
        var children = nodeId ? container.querySelector('#children-' + CSS.escape(nodeId)) : null;
        if (icon && children && children.style.display === 'none') {
          children.style.display = 'block';
          var ic = icon.querySelector('i');
          if (ic) ic.className = 'fa-solid fa-caret-down';
        }
      });
    } catch (e) {
      container.innerHTML = '<div class="empty-state">加载失败: ' + escapeHtml(e.message) + '</div>';
    }
  };

  window.renderResourceTreeWidget = async function (container, prefix) {
    if (!container) return;
    if (!token) { container.innerHTML = '<div class="empty-state">请先登录</div>'; return; }
    await waitUserInfo();
    try {
      var data = await apiFetch('/api/resource/tree', { noRetry: true });
      container.innerHTML = renderTree(data, 'resource', prefix || '');
      bindTreeEvents(container, 'resource');
      bindDragDrop(container, 'resource');
    } catch (e) {
      container.innerHTML = '<div class="empty-state">加载失败: ' + escapeHtml(e.message) + '</div>';
    }
  };

  window.renderSearchWidget = function (container, prefix) {
    if (!container) return;
    prefix = prefix || '';
    if (!token) {
      container.innerHTML = '<div class="empty-state">请先登录</div>';
      return;
    }
    container.innerHTML =
      '<div class="search-input-wrap">' +
        '<input type="text" id="' + prefix + 'search-input" placeholder="输入关键词搜索其他人的作业..." autocomplete="off">' +
        '<button class="btn btn-primary" id="' + prefix + 'search-btn"><i class="fa-solid fa-search"></i> 搜索</button>' +
      '</div>' +
      '<div class="search-results" id="' + prefix + 'search-results"><div class="empty-state">请输入关键词搜索</div></div>';
    var input = container.querySelector('#' + prefix + 'search-input');
    var btn = container.querySelector('#' + prefix + 'search-btn');
    var res = container.querySelector('#' + prefix + 'search-results');
    function doSearch() {
      var keyword = input.value.trim();
      if (!keyword) { showToast('提示', '请输入关键词', 'error'); return; }
      if (!token) { showLoginModal(); return; }
      btn.disabled = true;
      var oldLabel = btn.innerHTML;
      btn.innerHTML = '搜索中...';
      setGlobalProgress(true);
      apiFetch('/api/search?keyword=' + encodeURIComponent(keyword)).then(function (data) {
        btn.disabled = false;
        btn.innerHTML = oldLabel;
        setGlobalProgress(false);
        if (!data || !data.length) {
          res.innerHTML = '<div class="empty-state">未找到相关作业</div>';
          return;
        }
        data.sort(function (a, b) { return (b.mtime || 0) - (a.mtime || 0); });
        var sizeMap = {};
        data.forEach(function (item) { sizeMap[item.path] = item.size || 0; });
        searchResultSizes = sizeMap;
        res.innerHTML = data.map(function (item) {
          return '<div class="search-result-item">' +
          '<span><i class="fa-solid fa-file" style="font-size:0.85rem;"></i> ' + escapeHtml(item.name || item.filename || '') + (item.size ? ' <span class="file-size-badge">' + formatFileSize(item.size) + '</span>' : '') + '</span>' +
          '<span class="search-path" style="font-size:11px;color:var(--text-secondary);">' + escapeHtml(item.path || '') + '</span>' +
          '<button class="download-btn" data-path="' + escapeHtml(item.path || '') + '" data-type="search"><i class="fa-solid fa-download"></i> 下载</button>' +
          '</div>';
        }).join('');
        Array.prototype.forEach.call(res.querySelectorAll('.download-btn'), function (dl) {
          dl.addEventListener('click', function () { handleDownload(dl.dataset.path, 'search'); });
        });
      }).catch(function (e) {
        btn.disabled = false;
        btn.innerHTML = oldLabel;
        setGlobalProgress(false);
        showToast('搜索失败', e.message, 'error', 5000, true);
      });
    }
    btn.addEventListener('click', doSearch);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') doSearch(); });
  };

  async function loadResourceTree() {
    const container = $('resource-tree-container');
    if (!token) { container.innerHTML = '<div class="empty-state">请先登录</div>'; return; }
    try {
      var expanded = backupExpandedIds(container);
      const data = await apiFetch('/api/resource/tree', { noRetry: true });
      resourceTreeData = data;
      lastResourceFingerprint = getTreeFingerprint(data);
      container.innerHTML = renderTree(data, 'resource');
      bindTreeEvents(container, 'resource');
      bindDragDrop(container, 'resource');
      restoreExpandedIds(container, expanded);
    } catch (e) {
      container.innerHTML = '<div class="empty-state">加载失败: ' + escapeHtml(e.message) + '</div>';
    }
  }

  function highlightFileNode(container, paths, treeType) {
    if (!container || !paths || !paths.length) return;
    paths.forEach(function(filePath) {
      var lastSlash = filePath.lastIndexOf('/');
      if (lastSlash !== -1) {
        var parentPath = filePath.substring(0, lastSlash);
        var nodeId = (treeType + '-' + parentPath).replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '_');
        var childrenEl = container.querySelector('#children-' + CSS.escape(nodeId));
        if (childrenEl && childrenEl.style.display !== 'block') {
          childrenEl.style.display = 'block';
          var parentLi = childrenEl.closest('li');
          if (parentLi) {
            var icon = parentLi.querySelector('.toggle-icon[data-nodeid] i');
            if (icon) icon.className = 'fa-solid fa-caret-down';
          }
        }
      }
      var node = container.querySelector('.tree-node-item[data-path="' + CSS.escape(filePath) + '"]');
      if (!node) return;
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      node.classList.add('upload-highlight');
      setTimeout(function() { node.classList.remove('upload-highlight'); }, 1500);
    });
  }

  let lastNotificationId = 0;
  let lastResourceFingerprint = '';
  let resourcePollInterval = null;

  function getTreeFingerprint(tree) {
    const paths = [];
    function walk(node, parentPath) {
      const name = node.name || '';
      const currentPath = parentPath ? parentPath + '/' + name : name;
      paths.push(currentPath + (node.type === 'directory' || node.children ? '/' : ''));
      if (node.children) {
        node.children.forEach(child => walk(child, currentPath));
      }
    }
    if (tree && tree.children) {
      tree.children.forEach(child => walk(child, ''));
    }
    return paths.sort().join('|');
  }

  async function checkResourceNotifications() {
    if (!token) return;
    try {
      const resp = await fetch(getBackend() + '/api/notifications');
      if (!resp.ok) throw new Error('not ok');
      const notifications = await resp.json();
      if (!Array.isArray(notifications) || !notifications.length) return;
      const maxId = Math.max(...notifications.map(n => n.id));
      if (maxId <= lastNotificationId) return;
      const newNotifs = notifications.filter(n => n.id > lastNotificationId);
      lastNotificationId = maxId;
      const materialNotifs = newNotifs.filter(n => n.msg && (n.type === 'resource' || n.msg.includes('素材') || n.msg.includes('资源')));
      if (materialNotifs.length > 0) {
        await loadResourceTree();
        materialNotifs.forEach(n => showToast('新素材', n.msg, 'info', 4000));
      }
      const workNotifs = newNotifs.filter(n => n.type === 'work-upload' || (n.msg && n.msg.includes('上传了')));
      if (workNotifs.length > 0) {
        var isDev2 = userInfo && (userInfo.is_developer || forceDeveloper);
        if (isDev2) {
          await loadWorkTree();
          var workPaths = workNotifs.map(function(n) { return n.file_path; }).filter(Boolean);
          if (workPaths.length > 0) {
            highlightFileNode($('work-tree-container'), workPaths, 'work');
          }
          workNotifs.forEach(n => showToast('新作业', n.msg, 'info', 4000));
        }
      }
      const renameNotifs = newNotifs.filter(n => n.type === 'rename' || n.type === 'work-rename' || n.type === 'resource-rename' || (n.msg && n.msg.includes('重命名')));
      if (renameNotifs.length > 0) {
        var isDev3 = userInfo && (userInfo.is_developer || forceDeveloper);
        if (isDev3) {
          await loadWorkTree();
          await loadResourceTree();
          renameNotifs.forEach(n => showToast('文件重命名', n.msg, 'info', 4000));
        }
      }
      const permNotifs = newNotifs.filter(n => n.type === 'perm');
      if (permNotifs.length > 0) {
        await loadWorkTree();
        permNotifs.forEach(n => showToast('权限变更', n.msg, 'info', 4000));
      }
    } catch (e) {}
  }

  function startResourcePolling() {
    if (resourcePollInterval) return;
    fetch(getBackend() + '/api/notifications')
      .then(r => r.json())
      .then(arr => { if (Array.isArray(arr) && arr.length) lastNotificationId = Math.max(...arr.map(n => n.id)); })
      .catch(() => {});
    resourcePollInterval = setInterval(checkResourceNotifications, 5000);
  }

  function sortNodes(children) {
    if (!children || !children.length) return;
    var collator = new Intl.Collator('zh-CN', { numeric: true });
    children.sort(function(a, b) {
      var aDir = a.type === 'directory' || !!a.children;
      var bDir = b.type === 'directory' || !!b.children;
      if (aDir !== bDir) return aDir ? -1 : 1;
      return collator.compare(a.name || '', b.name || '');
    });
  }

  function formatFileSize(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1073741824) return (bytes / 1048576).toFixed(1) + ' MB';
    return (bytes / 1073741824).toFixed(2) + ' GB';
  }

  function renderTree(node, type, prefix) {
    if (!node || !node.children) return '';
    sortNodes(node.children);
    let html = '<ul class="tree-root">';
    for (const child of node.children) {
      html += renderTreeNode(child, type, 0, prefix);
    }
    html += '</ul>';
    return html;
  }

  function isShallowPath(path) {
    const segs = (path || '').split('/').filter(Boolean);
    return segs.length <= 2;
  }

  function getFolderSize(treeData, targetPath) {
    function walk(node) {
      if (!node) return 0;
      if (node.path === targetPath) return sumTree(node);
      if (node.children) {
        for (const child of node.children) {
          const s = walk(child);
          if (s > 0) return s;
        }
      }
      return 0;
    }
    function sumTree(node) {
      if (!node) return 0;
      let total = node.size || 0;
      if (node.children) {
        for (const child of node.children) {
          total += sumTree(child);
        }
      }
      return total;
    }
    return walk(treeData);
  }

  function getFolderInfo(treeData, targetPath) {
    var result = { totalSize: 0, fileCount: 0 };
    function findAndSum(node) {
      if (!node) return false;
      if (node.path === targetPath) { sumTree(node); return true; }
      if (node.children) {
        for (var i = 0; i < node.children.length; i++) {
          if (findAndSum(node.children[i])) return true;
        }
      }
      return false;
    }
    function sumTree(node) {
      if (!node) return;
      if ((!node.children || node.children.length === 0) && node.type !== 'directory') {
        result.totalSize += node.size || 0;
        result.fileCount++;
      }
      if (node.children) {
        for (var i = 0; i < node.children.length; i++) {
          sumTree(node.children[i]);
        }
      }
    }
    findAndSum(treeData);
    return result;
  }

  function getFileSize(treeData, targetPath) {
    function walk(node) {
      if (!node) return 0;
      if (node.path === targetPath) return node.size || 0;
      if (node.children) {
        for (var i = 0; i < node.children.length; i++) {
          var s = walk(node.children[i]);
          if (s) return s;
        }
      }
      return 0;
    }
    return walk(treeData);
  }

  function findNodeByPath(treeData, targetPath) {
    function walk(node) {
      if (!node) return null;
      if (node.path === targetPath) return node;
      if (node.children) {
        for (var i = 0; i < node.children.length; i++) {
          var found = walk(node.children[i]);
          if (found) return found;
        }
      }
      return null;
    }
    return walk(treeData);
  }

  function renderTreeNode(node, type, depth, prefix) {
    const isDir = node.type === 'directory' || !!node.children;
    const nodeId = (prefix || '') + (type + '-' + (node.path || node.name || '')).replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '_');
    let html = '<li class="tree-node"><div class="tree-node-item" data-path="' + escapeHtml(node.path || node.name || '') + '" data-type="' + type + '" data-isdir="' + isDir + '" data-readonly="' + (node.readonly ? '1' : '0') + '">';
    if (isDir) {
      html += '<span class="toggle-icon" data-nodeid="' + nodeId + '"><i class="fa-solid fa-caret-right"></i></span>';
    } else {
      html += '<span class="toggle-icon" style="visibility:hidden;"><i class="fa-solid fa-caret-right"></i></span>';
    }
    html += '<span class="node-name">' + (isDir ? '<i class="fa-solid fa-folder" style="font-size:0.85rem;"></i> ' : '<i class="fa-solid fa-file" style="font-size:0.85rem;"></i> ') + '<span class="node-name-text">' + escapeHtml(node.name || node.path || '') + '</span></span>';
    const isDev = userInfo && (userInfo.is_developer || forceDeveloper);
    if (isDir && type === 'work' && isShallowPath(node.path)) {
      if (isDev) {
        html += '<span class="root-badge">根目录文件夹</span>';
        if (node.readonly) html += '<span class="readonly-badge">只读</span>';
      }
    } else if (node.readonly) {
      html += '<span class="readonly-badge">只读</span>';
    }
    if (!isDir) {
      if (node.size) html += '<span class="file-size-badge">' + formatFileSize(node.size) + '</span>';
      if (isDev && node.uploader) html += '<span class="uploader-badge"><span class="uploader-name">' + escapeHtml(node.uploader) + '</span> 上传</span>';
    }
    html += '<span class="actions">';
    if (isDir && type === 'work') {
      const isShallow = isShallowPath(node.path);
      if (isDev) {
        html += '<button class="upload-btn" data-action="new-folder" data-path="' + escapeHtml(node.path || node.name || '') + '" style="background:var(--theme);"><i class="fa-solid fa-folder-plus"></i> 新建</button>';
        html += '<button class="upload-btn" data-action="rename" data-path="' + escapeHtml(node.path || node.name || '') + '" style="background:var(--text-secondary);"><i class="fa-solid fa-pen"></i> 重命名</button>';
        if (!isShallow) {
          html += '<button class="upload-btn" data-action="set-permission" data-path="' + escapeHtml(node.path || node.name || '') + '" data-current-perm="' + (node.readonly ? 'ro' : 'rw') + '" style="background:#e67e22;"><i class="fa-solid fa-lock"></i> ' + (node.readonly ? '改可读写' : '改为只读') + '</button>';
        }
        html += '<button class="upload-btn" data-action="download-zip" data-path="' + escapeHtml(node.path || node.name || '') + '" style="background:#9b59b6;"><i class="fa-solid fa-file-zipper"></i> 下载压缩包</button>';
        html += '<button class="upload-btn" data-action="homework-statistics" data-path="' + escapeHtml(node.path || node.name || '') + '" style="background:#27ae60;"><i class="fa-solid fa-file-contract"></i> 统计提交情况</button>';
        if (depth >= 2 && !node.readonly && localStorage.getItem('showCopyHomework') === 'true') {
          html += '<button class="upload-btn" data-action="copy-homework" data-path="' + escapeHtml(node.path || node.name || '') + '" style="background:#27ae60;"><i class="fa-solid fa-wand-magic-sparkles"></i> 帮我交作业</button>';
        }
        if (!isShallow && !node.readonly) {
          html += '<button class="upload-btn" data-action="upload" data-path="' + escapeHtml(node.path || node.name || '') + '"><i class="fa-solid fa-upload"></i> 上传</button>';
        } else {
          html += '<button class="upload-btn disabled" data-path="' + escapeHtml(node.path || node.name || '') + '"><i class="fa-solid fa-upload"></i> 上传</button>';
        }
      } else {
        if (depth >= 2 && !node.readonly) {
          html += '<button class="upload-btn" data-action="copy-homework" data-path="' + escapeHtml(node.path || node.name || '') + '" style="background:#27ae60;"><i class="fa-solid fa-wand-magic-sparkles"></i> 帮我交作业</button>';
        }
        if (node.readonly || isShallow) {
          html += '<button class="upload-btn disabled" data-path="' + escapeHtml(node.path || node.name || '') + '"><i class="fa-solid fa-upload"></i> 上传</button>';
        } else {
          html += '<button class="upload-btn" data-action="upload" data-path="' + escapeHtml(node.path || node.name || '') + '"><i class="fa-solid fa-upload"></i> 上传</button>';
        }
      }
    }
    if (isDir && type === 'resource') {
      if (isDev) {
        html += '<button class="upload-btn" data-action="new-folder" data-path="' + escapeHtml(node.path || node.name || '') + '" style="background:var(--theme);"><i class="fa-solid fa-folder-plus"></i> 新建</button>';
        html += '<button class="upload-btn" data-action="rename" data-path="' + escapeHtml(node.path || node.name || '') + '" style="background:var(--text-secondary);"><i class="fa-solid fa-pen"></i> 重命名</button>';
        html += '<button class="upload-btn" data-action="upload" data-path="' + escapeHtml(node.path || node.name || '') + '"><i class="fa-solid fa-upload"></i> 上传</button>';
      }
    }
    if (!isDir && type === 'work') {
      if (isDev) {
        html += '<button class="upload-btn" data-action="download" data-path="' + escapeHtml(node.path || node.name || '') + '" style="background:var(--theme);"><i class="fa-solid fa-download"></i> 下载</button>';
        html += '<button class="upload-btn" data-action="delete" data-path="' + escapeHtml(node.path || node.name || '') + '" style="background:#e74c3c;"><i class="fa-solid fa-trash"></i> 删除</button>';
        html += '<button class="upload-btn" data-action="rename" data-path="' + escapeHtml(node.path || node.name || '') + '" style="background:var(--text-secondary);"><i class="fa-solid fa-pen"></i> 重命名</button>';
        html += '<button class="upload-btn" data-action="move" data-path="' + escapeHtml(node.path || node.name || '') + '" style="background:#3498db;"><i class="fa-solid fa-arrows"></i> 移动</button>';
      } else {
        if (node.uploader && userInfo && node.uploader === userInfo.username) {
          html += '<button class="upload-btn" data-action="delete-own" data-path="' + escapeHtml(node.path || node.name || '') + '" style="background:#e74c3c;"><i class="fa-solid fa-trash"></i> 删除</button>';
        }
        if (!node.readonly) {
          html += '<button class="upload-btn" data-action="rename" data-path="' + escapeHtml(node.path || node.name || '') + '" style="background:var(--text-secondary);"><i class="fa-solid fa-pen"></i> 重命名</button>';
        }
      }
    }
    if (!isDir && type === 'resource') {
      if (isDev) {
        html += '<button class="upload-btn" data-action="download" data-path="' + escapeHtml(node.path || node.name || '') + '" style="background:var(--theme);"><i class="fa-solid fa-download"></i> 下载</button>';
        html += '<button class="upload-btn" data-action="delete" data-path="' + escapeHtml(node.path || node.name || '') + '" style="background:#e74c3c;"><i class="fa-solid fa-trash"></i> 删除</button>';
        html += '<button class="upload-btn" data-action="rename" data-path="' + escapeHtml(node.path || node.name || '') + '" style="background:var(--text-secondary);"><i class="fa-solid fa-pen"></i> 重命名</button>';
        html += '<button class="upload-btn" data-action="move" data-path="' + escapeHtml(node.path || node.name || '') + '" style="background:#3498db;"><i class="fa-solid fa-arrows"></i> 移动</button>';
      } else {
        if (!node.readonly) {
          html += '<button class="upload-btn" data-action="download" data-path="' + escapeHtml(node.path || node.name || '') + '" style="background:var(--theme);"><i class="fa-solid fa-download"></i> 下载</button>';
        }
      }
    }
    html += '</span></div>';
    if (isDir && node.children) {
      sortNodes(node.children);
      html += '<ul class="tree-node" id="children-' + nodeId + '" style="display:none;">';
      for (const c of node.children) {
        html += renderTreeNode(c, type, depth + 1, prefix);
      }
      html += '</ul>';
    }
    html += '</li>';
    return html;
  }

  function bindTreeEvents(container, type) {
    container.querySelectorAll('.toggle-icon').forEach(icon => {
      if (icon.dataset.nodeid) {
        const toggleFn = (e) => {
          e.stopPropagation();
          const children = container.querySelector('#children-' + CSS.escape(icon.dataset.nodeid));
          if (children) {
            const isOpen = children.style.display !== 'none';
            if (isOpen) {
              var onCloseEnd = function (ev) {
                if (ev && ev.target !== children) return;
                children.classList.remove('tree-close-anim');
                children.style.display = 'none';
                children.removeEventListener('animationend', onCloseEnd);
              };
              children.addEventListener('animationend', onCloseEnd);
              children.classList.remove('tree-close-anim');
              void children.offsetWidth;
              children.classList.add('tree-close-anim');
              icon.querySelector('i').className = 'fa-solid fa-caret-right';
            } else {
              children.style.display = 'block';
              children.classList.remove('tree-open-anim');
              void children.offsetWidth;
              children.classList.add('tree-open-anim');
              icon.querySelector('i').className = 'fa-solid fa-caret-down';
            }
          }
        };
        icon.addEventListener('click', toggleFn);
        const nodeItem = icon.parentElement;
        if (nodeItem && nodeItem.dataset.isdir === 'true') {
          nodeItem.addEventListener('dblclick', toggleFn);
        }
      }
    });

    container.querySelectorAll('.upload-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (btn.classList.contains('disabled')) {
          const path = btn.dataset.path || '';
          const isShallow = isShallowPath(path);
          showToast('提示', isShallow ? '该目录为作业根目录\n请展开子文件夹以继续上传' : '该目录为只读权限\n请检查你要上传的作业是否是这个目录', 'warning');
          return;
        }
        const action = btn.dataset.action;
        const path = btn.dataset.path;
        const nodeItem = btn.closest('.tree-node-item');
        const isDir = nodeItem ? nodeItem.dataset.isdir === 'true' : false;
        if (action === 'upload') {
          if (isDir) handleUpload(path, type);
          else handleUpload(path.substring(0, path.lastIndexOf('/')) || '', type);
        } else if (action === 'rename') handleRename(path, type, isDir);
        else if (action === 'download') handleDownload(path, type);
        else if (action === 'delete') handleDelete(path, type, isDir);
        else if (action === 'move') handleMove(path, type);
        else if (action === 'new-folder') handleNewFolder(path, type);
        else if (action === 'set-permission') handleSetPermission(path, type, btn.dataset.currentPerm || 'rw');
        else if (action === 'download-zip') handleDownloadZip(path, type);
        else if (action === 'homework-statistics') handleHomeworkStatistics(path, type);
        else if (action === 'copy-homework') handleCopyHomework(path, type);
        else if (action === 'delete-own') handleDeleteOwn(path, type);
      });
    });
  }

  function bindDragDrop(container, type) {
    if (type !== 'work' && type !== 'resource') return;
    if (container._dragAbort) container._dragAbort.abort();
    container._dragAbort = new AbortController();
    if (type === 'resource' && !(userInfo && (userInfo.is_developer || forceDeveloper))) return;
    const signal = { signal: container._dragAbort.signal };
    let dragTargetDir = '';

    container.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const item = e.target.closest('.tree-node-item');
      const dropAllowed = item && item.dataset.isdir === 'true' && item.dataset.readonly !== '1' && (type === 'resource' || !isShallowPath(item.dataset.path || ''));
      if (dropAllowed) {
        dragTargetDir = item.dataset.path || '';
        item.style.background = 'var(--theme-bg)';
        item.style.outline = '2px dashed var(--theme)';
      } else {
        dragTargetDir = '';
      }
    }, signal);

    container.addEventListener('dragleave', (e) => {
      const item = e.target.closest('.tree-node-item');
      if (item) {
        item.style.background = '';
        item.style.outline = '';
      }
    }, signal);

    container.addEventListener('drop', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const item = e.target.closest('.tree-node-item');
      if (item) {
        item.style.background = '';
        item.style.outline = '';
      }
      const files = e.dataTransfer.files;
      if (!files.length || !dragTargetDir) return;
      const targetPath = dragTargetDir;
      setGlobalProgress(true);
      var successCount = 0;
      var failCount = 0;
      var errors = new Map();
      var uploadedPaths = [];
      var fileArr = Array.from(files);
      if (fileArr.length > 1) {
        var confirmMsg = '是否上传 ' + fileArr[0].name + ' 等 ' + fileArr.length + ' 个文件?';
        var okUpload = typeof showConfirm === 'function' ? await showConfirm('上传多个文件', confirmMsg, '上传') : window.confirm(confirmMsg);
        if (!okUpload) { dragTargetDir = ''; return; }
      }
      for (var fi = 0; fi < fileArr.length; fi++) {
        var file = fileArr[fi];
        try {
          var useXhr = file.size > 1048576;
          if (useXhr) beginUpload(file.name);
          if (useXhr) {
            await uploadSingleFile(file, file.name, targetPath, type);
          } else {
            var formData = new FormData();
            formData.append('file', file);
            formData.append('path', targetPath);
            formData.append('type', type);
            formData.append('token', token);
            var result = await apiFetch('/upload', { method: 'POST', body: formData });
            if (result && result.warning) {
              showToast('警告', result.message, 'warning', 5000, true);
            }
          }
          endUpload(file.name);
          successCount++;
          uploadedPaths.push(targetPath + '/' + file.name);
        } catch (err) {
          if (useXhr) endUpload(file.name);
          failCount++;
          errors.set(err.message, (errors.get(err.message) || 0) + 1);
        }
      }
      if (failCount === 0) {
        showToast('上传成功', '已上传 ' + successCount + ' 个文件', 'success');
      } else if (successCount > 0) {
        showToast('部分上传成功', '成功 ' + successCount + ' 个，失败 ' + failCount + ' 个', 'warning', 4000);
      } else {
        for (const [msg, count] of errors) {
          showToast('上传失败', count > 1 ? count + ' 个文件: ' + msg : msg, 'error', 5000, true);
        }
      }
      if (successCount > 0) {
        if (type === 'resource') {
          await loadResourceTree();
          highlightFileNode($('resource-tree-container'), uploadedPaths, 'resource');
        } else {
          await loadWorkTree();
          highlightFileNode($('work-tree-container'), uploadedPaths, 'work');
        }
      }
      setGlobalProgress(false);
      dragTargetDir = '';
    }, signal);
  }

  function renderUploadList() {
    var card = $('upload-active-card');
    var container = $('upload-active-container');
    if (!card || !container) return;
    if (activeUploadCount > 0) {
      card.style.display = '';
      container.innerHTML = activeUploadNames.map(function(name) {
        var pct = uploadProgress[name] || 0;
        return '<div class="dl-active-item">' +
          '<div class="dl-active-icon upload"><i class="fa-solid fa-cloud-arrow-up"></i></div>' +
          '<div class="dl-active-main">' +
            '<div class="dl-active-row"><span class="dl-active-name" title="' + escapeHtml(name) + '">' + escapeHtml(name) + '</span><span class="dl-active-pct">' + (pct > 0 ? pct + '%' : '') + '</span></div>' +
            (pct > 0 ? '<div class="dl-progress"><div class="dl-progress-fill" style="width:' + pct + '%"></div></div>' : '<div class="dl-progress"><div class="dl-progress-fill prep"></div></div>') +
            '<div class="dl-active-sub">正在上传...</div>' +
          '</div>' +
        '</div>';
      }).join('');
    } else {
      card.style.display = 'none';
      container.innerHTML = '';
    }
    if (typeof updateDownloadHeader === 'function') updateDownloadHeader();
  }
  function uploadSingleFile(fileBlob, fileName, targetPath, fileType) {
    fileType = fileType || 'work';
    return new Promise(function(resolve, reject) {
      var xhr = new XMLHttpRequest();
      var fd = new FormData();
      fd.append('file', fileBlob, fileName);
      fd.append('path', targetPath);
      fd.append('type', fileType);
      fd.append('token', token);
      xhr.upload.onprogress = function(e) {
        if (e.lengthComputable) {
          uploadProgress[fileName] = Math.round((e.loaded / e.total) * 100);
          renderUploadList();
        }
      };
      xhr.onload = function() {
        if (xhr.status === 401) {
          var errMsg = '未登录';
          try { var b = JSON.parse(xhr.responseText); if (b.error) errMsg = b.error; } catch (e) {}
          token = '';
          localStorage.removeItem('token');
          showLoginModal();
          reject(new Error(errMsg));
          return;
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            var respJson = JSON.parse(xhr.responseText);
            if (respJson.warning) {
              showToast('警告', respJson.message || respJson.warning, 'warning', 5000, true);
            }
          } catch (_) {}
          resolve();
        } else {
          try {
            var r = JSON.parse(xhr.responseText);
            reject(new Error(r.error || r.message || ('上传失败 (' + xhr.status + ')')));
          } catch (e) {
            reject(new Error('上传失败 (' + xhr.status + ')'));
          }
        }
      };
      xhr.onerror = function() { reject(new Error('网络错误')); };
      xhr.open('POST', getBackend() + '/upload');
      xhr.send(fd);
    });
  }
  function beginUpload(fileName) {
    activeUploadCount++;
    activeUploadNames.push(fileName);
    if (currentPage !== 'downloads') switchPage('downloads');
    renderUploadList();
  }
  function endUpload(fileName) {
    activeUploadCount--;
    activeUploadNames = activeUploadNames.filter(function(n) { return n !== fileName; });
    delete uploadProgress[fileName];
    renderUploadList();
  }
  async function handleUpload(dirPath, fileType) {
    fileType = fileType || 'work';
    if (!API || !API.selectFile) {
      var input = document.createElement('input');
      input.type = 'file';
      input.multiple = false;
      input.onchange = async function(e) {
        var files = Array.from(e.target.files);
        if (!files.length) return;
        if (files.length > 1) {
          showToast('提示', '每次只能上传一个文件，多余的文件将被忽略', 'warning', 4000);
          files = files.slice(0, 1);
        }
        if (!isLanIP(getBackend())) {
          var oversized = files.filter(function(f) { return f.size > 16777216; });
          if (oversized.length > 0) {
            showToast('请到教学楼局域网内重试！', '原因:文件超过16MB，请到教学楼局域网内上传，或者提交作业截图\n\ntip:如果你已经连接到了教学楼局域网，请点击下方按钮尝试切换后端地址', 'error', 8000, true, { text: '尝试连接局域网服务器', callback: retryLanConnection });
            files = files.filter(function(f) { return f.size <= 16777216; });
            if (!files.length) return;
          }
        }

        setGlobalProgress(true);
        var successCount = 0, failCount = 0;
        var errors = new Map();
        var uploadedPaths2 = [];
        for (var i = 0; i < files.length; i++) {
          var file = files[i];
          var useXhr = file.size > 1048576;
          if (useXhr) beginUpload(file.name);
          try {
            if (useXhr) {
              await uploadSingleFile(file, file.name, dirPath, fileType);
            } else {
              var fd = new FormData();
              fd.append('file', file);
              fd.append('path', dirPath);
              fd.append('type', fileType);
              fd.append('token', token);
              var result = await apiFetch('/upload', { method: 'POST', body: fd });
              if (result && result.warning) {
                showToast('警告', result.message, 'warning', 5000, true);
              }
            }
            successCount++;
            uploadedPaths2.push(dirPath + '/' + file.name);
          } catch (err) {
            failCount++;
            errors.set(err.message, (errors.get(err.message) || 0) + 1);
          } finally {
            if (useXhr) endUpload(file.name);
          }
        }
        if (failCount === 0) {
          showToast('上传成功', '已上传 ' + successCount + ' 个文件', 'success');
        } else if (successCount > 0) {
          showToast('部分上传成功', '成功 ' + successCount + ' 个，失败 ' + failCount + ' 个', 'warning', 4000);
        } else {
          errors.forEach(function(count, msg) {
            showToast('上传失败', count > 1 ? count + ' 个文件: ' + msg : msg, 'error', 5000, true);
          });
        }
        if (successCount > 0) {
          if (fileType === 'resource') {
            await loadResourceTree();
            highlightFileNode($('resource-tree-container'), uploadedPaths2, 'resource');
          } else {
            await loadWorkTree();
            highlightFileNode($('work-tree-container'), uploadedPaths2, 'work');
          }
        }
        setGlobalProgress(false);
      };
      input.click();
      return;
    }
    var files = await API.selectFile();
    if (!files || !files.length) return;
    if (files.length > 1) {
      showToast('提示', '每次只能上传一个文件，多余的文件将被忽略', 'warning', 4000);
      files = files.slice(0, 1);
    }
    if (!isLanIP(getBackend())) {
      var oversized = files.filter(function(f) {
        var sz = f.size !== undefined ? f.size : (f.data ? (f.data.byteLength || f.data.length) : 0);
        return sz > 16777216;
      });
      if (oversized.length > 0) {
        showToast('请到教学楼局域网内重试！', '原因:文件超过16MB，请到教学楼局域网内上传，或者提交作业截图\n\ntip:如果你已经连接到了教学楼局域网，请点击下方按钮尝试切换后端地址', 'error', 8000, true, { text: '尝试连接局域网服务器', callback: retryLanConnection });
        files = files.filter(function(f) {
          var sz = f.size !== undefined ? f.size : (f.data ? (f.data.byteLength || f.data.length) : 0);
          return sz <= 16777216;
        });
        if (!files.length) return;
      }
    }
    setGlobalProgress(true);
    var successCount = 0, failCount = 0;
    var errors = new Map();
    var uploadedPaths3 = [];
    for (var i = 0; i < files.length; i++) {
      var file = files[i];
      var fileBlob = new Blob([file.data]);
      var useXhr = (file.data.byteLength || file.data.length || fileBlob.size) > 1048576;
      if (useXhr) beginUpload(file.name);
      try {
        if (useXhr) {
          await uploadSingleFile(fileBlob, file.name, dirPath, fileType);
        } else {
          var fd = new FormData();
          fd.append('file', fileBlob, file.name);
          fd.append('path', dirPath);
          fd.append('type', fileType);
          fd.append('token', token);
          await apiFetch('/upload', { method: 'POST', body: fd });
        }
        successCount++;
        uploadedPaths3.push(dirPath + '/' + file.name);
        failCount++;
        errors.set(err.message, (errors.get(err.message) || 0) + 1);
      } finally {
        if (useXhr) endUpload(file.name);
      }
    }
    if (failCount === 0) {
      showToast('上传成功', '已上传 ' + successCount + ' 个文件', 'success');
    } else if (successCount > 0) {
      showToast('部分上传成功', '成功 ' + successCount + ' 个，失败 ' + failCount + ' 个', 'warning', 4000);
    } else {
      errors.forEach(function(count, msg) {
        showToast('上传失败', count > 1 ? count + ' 个文件: ' + msg : msg, 'error', 5000, true);
      });
    }
    if (successCount > 0) {
      await loadWorkTree();
      highlightFileNode($('work-tree-container'), uploadedPaths3, 'work');
    }
    setGlobalProgress(false);
  }

  function handleRename(path, type, isDir) {
    $('rename-dialog').classList.add('show');
    $('rename-title').textContent = '重命名';
    const fullName = path.split('/').pop() || '';
    const lastDot = fullName.lastIndexOf('.');
    const nameOnly = lastDot > 0 ? fullName.substring(0, lastDot) : fullName;
    const ext = lastDot > 0 ? fullName.substring(lastDot) : '';
    $('rename-input').value = nameOnly;
    $('rename-input').dataset.path = path;
    $('rename-input').dataset.type = type;
    $('rename-input').dataset.isdir = isDir ? 'true' : 'false';
    $('rename-input').dataset.ext = ext;
    $('rename-input').focus();
    $('rename-input').select();
  }

  async function confirmRename() {
    const path = $('rename-input').dataset.path;
    const type = $('rename-input').dataset.type;
    const nameOnly = $('rename-input').value.trim();
    if (!nameOnly) { showToast('提示', '请输入新名称', 'error'); return; }
    const isDir = $('rename-input').dataset.isdir === 'true';
    if (isDir) {
      if (!userInfo || !(userInfo.is_developer || forceDeveloper)) {
        showToast('提示', '文件夹不支持重命名', 'error');
        $('rename-dialog').classList.remove('show');
        return;
      }
    }
    const ext = isDir ? '' : ($('rename-input').dataset.ext || '');
    const newName = nameOnly + ext;
    setGlobalProgress(true);
    try {
      const apiPath = isDir ? '/api/folder/rename' : '/api/work/rename';
      await apiFetch(apiPath, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path, newName, type: type })
      });
      $('rename-dialog').classList.remove('show');
      showToast('重命名成功', '已重命名为 ' + newName, 'success');
      var lastSlash = path.lastIndexOf('/');
      var newPath = lastSlash >= 0 ? path.substring(0, lastSlash + 1) + newName : newName;
      if (type === 'work') {
        await loadWorkTree();
        highlightFileNode($('work-tree-container'), [newPath], 'work');
      } else {
        await loadResourceTree();
        highlightFileNode($('resource-tree-container'), [newPath], 'resource');
      }
    } catch (e) {
      $('rename-dialog').classList.remove('show');
      showToast('重命名失败', e.message + '，请尝试刷新目录', 'error', 5000, true);
    } finally {
      setGlobalProgress(false);
    }
  }

  async function handleDownload(path, type) {
    const fileName = path.split('/').pop() || 'download';
    if (type === 'search' && !isLanIP(getBackend())) {
      var fileSize = searchResultSizes[path] || 0;
      if (fileSize > 16777216) {
        showToast('请到教学楼局域网内重试！', '原因:文件超过16MB，请到教学楼局域网内上传，或者提交作业截图\n\ntip:如果你已经连接到了教学楼局域网，请点击下方按钮尝试切换后端地址', 'error', 8000, true, { text: '尝试连接局域网服务器', callback: retryLanConnection });
        return;
      }
    }
    if (type === 'resource' && !isLanIP(getBackend())) {
      var resSize = getFileSize(resourceTreeData, path);
      if (resSize > 33554432) {
        showToast('请到教学楼局域网内重试！', '原因:文件超过32MB，请在局域网内下载\n\ntip:如果你已经连接到了教学楼局域网，请点击下方按钮尝试切换后端地址', 'error', 8000, true, { text: '尝试连接局域网服务器', callback: retryLanConnection });
        return;
      }
    }
    if (activeDownloadNames.includes(fileName)) {
      const pct = downloadProgress[fileName] || 0;
      showToast('正在下载，请稍后...', pct > 0 ? pct + '%' : '准备中...', 'info', 3000);
      return;
    }
    setGlobalProgress(true);
    activeDownloadCount++;
    activeDownloadNames.push(fileName);
    updateDownloadBadge();
    renderDownloadList();
    try {
      const apiPath = type === 'resource' ? '/api/resource/download' : '/api/work/download';
      const downloadUrl = getBackend() + apiPath + '?path=' + encodeURIComponent(path) + '&token=' + token;
      const category = type === 'resource' ? 'material' : 'homework';
      addDownloadRecord(fileName, downloadUrl, path, category);
      if (API && API.downloadFile) {
        setGlobalProgress(false);
        const result = await API.downloadFile(downloadUrl, fileName, token);
        if (result && result.canceled) {
          showToast('下载取消', fileName, 'info');
          return;
        }
        if (result && result.error) {
          throw new Error(result.error);
        }
        if (result && result.filePath) {
          const record = downloadHistory.find(r => r.name === fileName && r.path === path && r.category === category);
          if (record) {
            record.localPath = result.filePath;
            localStorage.setItem('downloadHistory', JSON.stringify(downloadHistory));
          }
        }
      } else {
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
      showToast('下载成功', fileName, 'success');
    } catch (e) {
      showToast('下载失败', e.message, 'error', 5000, true);
    } finally {
      activeDownloadCount--;
      activeDownloadNames = activeDownloadNames.filter(n => n !== fileName);
      updateDownloadBadge();
      renderDownloadList();
    }
  }

  function showConfirm(title, message, confirmText) {
    return new Promise(function(resolve) {
      $('generic-dialog-title').textContent = title;
      $('generic-dialog-msg').textContent = message;
      $('generic-dialog-confirm').textContent = confirmText || '确定';
      $('generic-dialog-input').style.display = 'none';
      $('generic-dialog-cancel').style.display = '';
      $('generic-dialog').classList.add('show');
      playSoundFx('dialogIn');
      var keyHandler;
      function cleanup(ok) {
        document.removeEventListener('keydown', keyHandler);
        $('generic-dialog').classList.remove('show');
        playSoundFx('dialogOut');
        resolve(ok);
      }
      $('generic-dialog-confirm').onclick = function() { cleanup(true); };
      $('generic-dialog-cancel').onclick = function() { cleanup(false); };
      $('generic-dialog').onclick = function(e) { if (e.target === $('generic-dialog')) cleanup(false); };
      keyHandler = function(e) {
        if (e.key === 'Enter') cleanup(true);
        if (e.key === 'Escape') cleanup(false);
      };
      document.addEventListener('keydown', keyHandler);
    });
  }
  window.showConfirm = showConfirm;
  window.showPrompt = showPrompt;

  async function handleSubmitFromExplorer(filePath) {
    if (!filePath) return { ok: false, error: '缺少文件路径' };
    if (!token) { showToast('提示', '请先登录', 'warning'); return { ok: false, notLoggedIn: true, error: '请先登录' }; }
    try {
      var targetPath = await showFolderPicker('work', null, { title: '提交到作业 - 请选择目标文件夹', confirmText: '提交' });
      if (!targetPath) return { ok: false, canceled: true };
      setGlobalProgress(true);
      var res = await window.electronAPI.readUploadFile(filePath);
      if (!res || !res.success) throw new Error((res && res.error) || '读取文件失败');
      if (!isLanIP(getBackend()) && res.size > 16777216) {
        throw new Error('文件超过16MB，请到教学楼局域网内上传');
      }
      var blob = dataUrlToBlob(res.dataUrl);
      if (!blob) throw new Error('文件数据解析失败');
      beginUpload(res.name);
      try {
        await uploadSingleFile(blob, res.name, targetPath, 'work');
      } finally {
        endUpload(res.name);
      }
      showToast('提交成功', res.name + ' 已提交到 ' + targetPath, 'success', 5000);
      if (typeof loadWorkTree === 'function') loadWorkTree();
      return { ok: true, target: targetPath, name: res.name };
    } catch (e) {
      showToast('提交失败', (e && e.message) || '未知错误', 'error', 5000, true);
      return { ok: false, error: (e && e.message) || '未知错误' };
    } finally {
      setGlobalProgress(false);
    }
  }
  window.handleSubmitFromExplorer = handleSubmitFromExplorer;
  function showFolderPicker(type, excludePath, options) {
    options = options || {};
    return new Promise(function(resolve) {
      var selectedPath = '';
      var treeData = null;
      var expandedPaths = {};

      function shouldExclude(childPath) {
        if (!excludePath || !childPath) return false;
        return childPath === excludePath || childPath.indexOf(excludePath + '/') === 0;
      }

      function renderFolderTreeNode(node, depth) {
        if (!node || !node.children) return '';
        var html = '';
        for (var i = 0; i < node.children.length; i++) {
          var child = node.children[i];
          var hasKids = child.children && child.children.length;
          var isDir = child.type === 'directory' || !!child.children;
          if (!isDir) continue;
          if (shouldExclude(child.path || '')) continue;
          var nodeId = 'fp-' + (child.path || '').replace(/[^a-zA-Z0-9]/g, '_');
          var expanded = expandedPaths[child.path || ''] !== false;
          var isSelected = child.path === selectedPath;
          html += '<div class="fp-node-row" data-path="' + escapeHtml(child.path || '') + '">';
          html += '<div class="fp-node-main' + (isSelected ? ' selected' : '') + '" style="padding:4px 8px;cursor:pointer;padding-left:' + (12 + (depth || 0) * 20) + 'px;display:flex;align-items:center;">';
          if (hasKids) {
            html += '<span class="fp-toggle" data-node-id="' + nodeId + '" style="width:16px;text-align:center;margin-right:4px;flex-shrink:0;"><i class="fa-solid fa-caret-' + (expanded ? 'down' : 'right') + '"></i></span>';
          } else {
            html += '<span style="width:16px;margin-right:4px;flex-shrink:0;"></span>';
          }
          html += '<i class="fa-solid fa-folder" style="margin-right:6px;font-size:0.85rem;flex-shrink:0;"></i>';
          html += '<span class="fp-name">' + escapeHtml(child.name || '') + '</span>';
          if (child.readonly) html += '<span class="readonly-badge">只读</span>';
          html += '</div></div>';
          if (hasKids) {
            html += '<div class="fp-children" id="' + nodeId + '" style="' + (expanded ? '' : 'display:none;') + '">';
            html += renderFolderTreeNode(child, (depth || 0) + 1);
            html += '</div>';
          }
        }
        return html;
      }

      function refreshPicker() {
        var container = $('folder-picker-tree');
        if (!treeData) {
          container.innerHTML = '加载中...';
          return;
        }
        container.innerHTML = renderFolderTreeNode(treeData, 0) || '<div style="padding:12px;color:var(--text-secondary);">无可用文件夹</div>';
        var shallowDisabled = type === 'work' && selectedPath && isShallowPath(selectedPath);
        $('folder-picker-confirm').classList.toggle('picker-disabled', !selectedPath || !!shallowDisabled);

        container.querySelectorAll('.fp-node-row').forEach(function(row) {
          var path = row.getAttribute('data-path');
          row.ondblclick = function(e) {
            e.stopPropagation();
            var toggle = row.querySelector('.fp-toggle');
            if (toggle) toggle.click();
          };
        });

        container.querySelectorAll('.fp-node-main').forEach(function(main) {
          main.onclick = function(e) {
            var path = main.parentElement.getAttribute('data-path');
            selectedPath = path;
            refreshPicker();
          };
        });

        container.querySelectorAll('.fp-toggle').forEach(function(toggle) {
          toggle.onclick = function(e) {
            e.stopPropagation();
            var nodeId = toggle.getAttribute('data-node-id');
            var children = document.getElementById(nodeId);
            if (children) {
              var path = toggle.parentElement.parentElement.getAttribute('data-path');
              if (children.style.display === 'none') {
                children.style.display = '';
                expandedPaths[path] = true;
                toggle.innerHTML = '<i class="fa-solid fa-caret-down"></i>';
              } else {
                children.style.display = 'none';
                expandedPaths[path] = false;
                toggle.innerHTML = '<i class="fa-solid fa-caret-right"></i>';
              }
            }
          };
        });
      }

      var apiPath = type === 'resource' ? '/api/resource/tree' : '/api/work/tree';
      apiFetch(apiPath).then(function(data) {
        treeData = data;
        refreshPicker();
      }).catch(function() {
        $('folder-picker-tree').innerHTML = '<div style="padding:12px;color:var(--danger);">加载失败</div>';
      });

      $('folder-picker-title').textContent = options.title || ('选择目标文件夹 - ' + (type === 'resource' ? '素材库' : '作业'));
      $('folder-picker-confirm').textContent = options.confirmText || '确定';
      $('folder-picker-dialog').classList.add('show');

      function cleanup(value) {
        $('folder-picker-dialog').classList.remove('show');
        resolve(value);
      }

      function findNodeByPath(node, target) {
        if (!node) return null;
        if (node.path === target) return node;
        if (node.children) {
          for (var i = 0; i < node.children.length; i++) {
            var hit = findNodeByPath(node.children[i], target);
            if (hit) return hit;
          }
        }
        return null;
      }

      $('folder-picker-confirm').onclick = function() {
        if (!selectedPath) return;
        if (type === 'work' && isShallowPath(selectedPath)) {
          showToast('提示', '该目录为作业根目录\n请展开子文件夹以继续上传', 'warning');
          return;
        }
        if (type === 'work' && !options.allowReadonly) {
          var pickedNode = findNodeByPath(treeData, selectedPath);
          if (pickedNode && pickedNode.readonly) {
            showToast('提示', '该目录为只读权限\n请检查你要上传的作业是否是这个目录', 'warning');
            return;
          }
        }
        cleanup(selectedPath);
      };
      $('folder-picker-cancel').onclick = function() { cleanup(null); };
      $('folder-picker-dialog').onclick = function(e) { if (e.target === $('folder-picker-dialog')) cleanup(null); };
    });
  }

  function showPrompt(title, message, defaultValue) {
    return new Promise(function(resolve) {
      $('generic-dialog-title').textContent = title;
      $('generic-dialog-msg').textContent = message;
      $('generic-dialog-input').style.display = '';
      $('generic-dialog-input').value = defaultValue || '';
      $('generic-dialog-cancel').style.display = '';
      $('generic-dialog').classList.add('show');
      playSoundFx('dialogIn');
      $('generic-dialog-input').focus();
      $('generic-dialog-input').select();
      var keyHandler;
      function cleanup(value) {
        document.removeEventListener('keydown', keyHandler);
        $('generic-dialog').classList.remove('show');
        playSoundFx('dialogOut');
        resolve(value);
      }
      $('generic-dialog-confirm').onclick = function() { cleanup($('generic-dialog-input').value); };
      $('generic-dialog-cancel').onclick = function() { cleanup(null); };
      $('generic-dialog').onclick = function(e) { if (e.target === $('generic-dialog')) cleanup(null); };
      keyHandler = function(e) {
        if (e.key === 'Enter') cleanup($('generic-dialog-input').value);
        if (e.key === 'Escape') cleanup(null);
      };
      document.addEventListener('keydown', keyHandler);
    });
  }

  async function handleDelete(path, type, isDir) {
    const fileName = path.split('/').pop() || '';
    if (isDir) { showToast('提示', '文件夹目前不支持删除', 'error'); return; }
    const ok = await showConfirm('确认删除', '确定要删除 ' + fileName + ' 吗？\n此操作不可恢复！');
    if (!ok) return;
    setGlobalProgress(true);
    try {
      await apiFetch('/api/file/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: path, type: type })
      });
      showToast('删除成功', '已删除 ' + fileName, 'success');
      if (type === 'work') loadWorkTree();
      else loadResourceTree();
    } catch (e) {
      showToast('删除失败', e.message, 'error', 5000, true);
    } finally {
      setGlobalProgress(false);
    }
  }

  async function handleDeleteOwn(path, type) {
    const fileName = path.split('/').pop() || '';
    const ok = await showConfirm('确认删除', '确定要删除 ' + fileName + ' 吗？\n此操作不可恢复！');
    if (!ok) return;
    setGlobalProgress(true);
    try {
      await apiFetch('/api/work/delete_own', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: path, type: type })
      });
      showToast('删除成功', '已删除 ' + fileName, 'success');
      loadWorkTree();
    } catch (e) {
      showToast('删除失败', e.message, 'error', 5000, true);
    } finally {
      setGlobalProgress(false);
    }
  }

  async function handleMove(path, type) {
    const fileName = path.split('/').pop() || '';
    const targetPath = await showFolderPicker(type, path, { allowReadonly: true });
    if (!targetPath) return;
    setGlobalProgress(true);
    try {
      await apiFetch('/api/file/move', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: path, target_path: targetPath, type: type })
      });
      showToast('移动成功', '已移动到 ' + targetPath, 'success');
      if (type === 'work') loadWorkTree();
      else loadResourceTree();
    } catch (e) {
      showToast('移动失败', e.message, 'error', 5000, true);
    } finally {
      setGlobalProgress(false);
    }
  }

  async function handleNewFolder(parentPath, type) {
    const folderName = await showPrompt('新建文件夹', '请输入新文件夹名称：');
    if (!folderName || !folderName.trim()) return;
    setGlobalProgress(true);
    try {
      await apiFetch('/api/folder/new', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ parent_path: parentPath, folder_name: folderName.trim(), type: type })
      });
      showToast('新建成功', '已创建文件夹 ' + folderName.trim(), 'success');
      if (type === 'work') loadWorkTree();
      else loadResourceTree();
    } catch (e) {
      showToast('新建失败', e.message, 'error', 5000, true);
    } finally {
      setGlobalProgress(false);
    }
  }

  async function handleSetPermission(path, type, currentPerm) {
    const newPerm = currentPerm === 'ro' ? 'rw' : 'ro';
    const label = newPerm === 'ro' ? '只读' : '可读写';
    const ok = await showConfirm('更改权限', '确定要将此文件夹权限改为 "' + label + '" 吗？');
    if (!ok) return;
    setGlobalProgress(true);
    try {
      await apiFetch('/api/folder/set_permission', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: path, permission: newPerm, type: type })
      });
      showToast('权限已更新', '已设置为 ' + label, 'success');
      if (type === 'work') loadWorkTree();
      else loadResourceTree();
    } catch (e) {
      showToast('权限修改失败', e.message, 'error', 5000, true);
    } finally {
      setGlobalProgress(false);
    }
  }

  async function handleDownloadZip(path, type) {
    const dirName = path.split('/').pop() || 'download';
    const zipName = dirName + '.zip';
    const ok = await showConfirm('下载压缩包', '下载压缩包 "' + dirName + '"？\n(局域网环境可直接下载，公网限制只能下载小于16MB的)');
    if (!ok) return;
    if (!isLanIP(getBackend())) {
      const treeData = type === 'resource' ? resourceTreeData : workTreeData;
      const folderSize = getFolderSize(treeData, path);
      if (folderSize > 16777216) {
        showToast('请到服务器局域网下重试！', '原因:压缩包超过16MB\n\ntip:如果你已经连接到了教学楼局域网，请点击下方按钮尝试切换后端地址', 'error', 8000, true, { text: '尝试连接局域网服务器', callback: retryLanConnection });
        return;
      }
    }
    if (activeDownloadNames.includes(zipName)) {
      const pct = downloadProgress[zipName] || 0;
      showToast('正在下载，请稍后...', pct > 0 ? pct + '%' : '准备中...', 'info', 3000);
      return;
    }
    var treeData = type === 'resource' ? resourceTreeData : workTreeData;
    var folderInfo = getFolderInfo(treeData, path);
    var runningTask = addRunningTask(zipName, folderInfo.fileCount, folderInfo.totalSize);
    showToast('正在压缩文件，请稍后...', '', 'info', 5000);
    setGlobalProgress(true);
    activeDownloadCount++;
    activeDownloadNames.push(zipName);
    updateDownloadBadge();
    renderDownloadList();
    try {
      const downloadUrl = getBackend() + '/api/folder/download_zip?path=' + encodeURIComponent(path) + '&type=' + type + '&token=' + token;
      const category = type === 'resource' ? 'material' : 'homework';
      addDownloadRecord(zipName, downloadUrl, path, category);
      if (API && API.downloadFile) {
        setGlobalProgress(false);
        const result = await API.downloadFile(downloadUrl, zipName, token);
        if (result && result.canceled) {
          removeRunningTask(runningTask);
          showToast('下载取消', zipName, 'info');
          return;
        }
        if (result && result.error) {
          throw new Error(result.error);
        }
        if (result && result.filePath) {
          const record = downloadHistory.find(r => r.name === zipName && r.path === path && r.category === category);
          if (record) {
            record.localPath = result.filePath;
            localStorage.setItem('downloadHistory', JSON.stringify(downloadHistory));
          }
        }
      } else {
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.download = zipName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
      removeRunningTask(runningTask);
      showToast('下载成功', zipName, 'success');
    } catch (e) {
      removeRunningTask(runningTask);
      showToast('下载失败', e.message, 'error', 5000, true);
    } finally {
      activeDownloadCount--;
      activeDownloadNames = activeDownloadNames.filter(n => n !== zipName);
      updateDownloadBadge();
      renderDownloadList();
    }
  }

  async function handleHomeworkStatistics(path, type) {
    if (!token || !userInfo) { showToast('提示', '请先登录', 'error'); return; }
    const dirName = path.split('/').pop() || 'root';
    const ok = await showConfirm('统计提交情况', '统计 "' + dirName + '" 的作业提交情况？\n(将读取班级名单并递归统计该目录下所有作业)');
    if (!ok) return;
    showToast('正在统计提交情况，请稍候...', '', 'info', 5000);
    setGlobalProgress(true);
    try {
      const data = await apiFetch('/api/homework/statistics', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: path, type: type }) });
      if (!data) throw new Error('统计失败');
      const unmatched = data.unmatched || [];
      if (unmatched.length > 0) {
        await showConfirm('存在无法匹配姓名的文件', '以下文件无法匹配到班级名单中的真实姓名，已跳过不计入统计：\n\n' + unmatched.slice(0, 10).join('\n') + (unmatched.length > 10 ? '\n\n...等共 ' + unmatched.length + ' 个文件' : ''), '知道了');
      }
      const downloadOk = await showConfirm('统计完成', '统计完成，是否下载Excel表格?', '下载');
      if (!downloadOk) return;
      const fname = data.filename || (dirName + '_提交情况统计.xlsx');
      const downloadUrl = data.download_url || (getBackend() + '/api/homework/statistics/download?filename=' + encodeURIComponent(fname) + '&token=' + encodeURIComponent(token));
      if (API && API.downloadFile) {
        const result = await API.downloadFile(downloadUrl, fname, token);
        if (result && result.canceled) { return; }
        if (result && result.error) { throw new Error(result.error); }
        showToast('下载成功', fname, 'success');
      } else {
        const a = document.createElement('a');
        a.href = downloadUrl; a.download = fname;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        showToast('下载成功', fname, 'success');
      }
    } catch (e) {
      showToast('统计失败', e.message, 'error', 5000, true);
    } finally {
      setGlobalProgress(false);
    }
  }

  async function handleCopyHomework(path, type) {
    if (!token || !userInfo) { showToast('提示', '请先登录', 'error'); return; }
    var folderNode = findNodeByPath(workTreeData, path);
    if (!folderNode || !folderNode.children) { showToast('提示', '该文件夹中没有文件', 'info'); return; }
    var files = folderNode.children.filter(function(c) {
      return c.type !== 'directory' && !(c.children && c.children.length);
    });
    if (!files.length) { showToast('提示', '该文件夹中没有文件', 'info'); return; }
    var result2 = await showCopyHomeworkDialog(folderNode.name || path.split('/').pop(), files);
    if (!result2 || !result2.file) return;
    setGlobalProgress(true);
    try {
      var result = await Promise.race([
        apiFetch('/api/homework/copy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ folder_path: path, files: [result2.file], new_name: result2.newName })
        }),
        new Promise(function(_, reject) {
          setTimeout(function() { reject(new Error('操作超时，请稍后重试')); }, 15000);
        })
      ]);
      showToast('复制作业成功', result.message || '已复制 1 个文件', 'success');
      await loadWorkTree();
      if (result.new_paths && result.new_paths.length) {
        highlightFileNode($('work-tree-container'), result.new_paths, 'work');
      }
    } catch (e) {
      showToast('复制作业失败', e.message, 'error', 5000, true);
    } finally {
      setGlobalProgress(false);
    }
  }

  function showCopyHomeworkDialog(folderName, files) {
    return new Promise(function(resolve) {
      $('copy-homework-title').textContent = '想要复制谁的作业？';
      var listEl = $('copy-homework-file-list');
      var countEl = $('copy-hw-count');
      var confirmBtn = $('copy-hw-confirm');
      var selectedFile = null;

      files.sort(function(a, b) {
        var nameA = (a.name || '').toLowerCase();
        var nameB = (b.name || '').toLowerCase();
        return nameA.localeCompare(nameB);
      });

      var html = '';
      for (var i = 0; i < files.length; i++) {
        var f = files[i];
        var uploader = f.uploader || '未知';
        html += '<div class="copy-hw-row" data-file="' + escapeHtml(f.name) + '" style="cursor:pointer;padding:6px 8px;display:flex;align-items:center;border-radius:4px;">';
        html += '<i class="fa-solid fa-file" style="color:var(--text-secondary);font-size:0.85rem;margin:0 6px;"></i>';
        html += '<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escapeHtml(f.name) + '</span>';
        html += '<span class="file-size" style="flex-shrink:0;">' + (f.size ? formatFileSize(f.size) : '') + '</span>';
        html += '<span class="uploader-badge" style="flex-shrink:0;opacity:0.75;"><span class="uploader-name">' + escapeHtml(uploader) + '</span> 上传</span>';
        html += '</div>';
      }
      listEl.innerHTML = html;
      countEl.textContent = '共 ' + files.length + ' 个文件';
      confirmBtn.disabled = false;

      function updateSelection() {
        listEl.querySelectorAll('.copy-hw-row').forEach(function(row) {
          var file = row.dataset.file;
          if (file === selectedFile) {
            row.style.background = 'rgba(59, 130, 246, 0.15)';
            row.style.color = '';
          } else {
            row.style.background = '';
            row.style.color = '';
          }
        });
      }

      listEl.querySelectorAll('.copy-hw-row').forEach(function(row) {
        row.onclick = function() {
          var file = row.dataset.file;
          if (selectedFile === file) {
            selectedFile = null;
          } else {
            selectedFile = file;
          }
          updateSelection();
        };
      });

      $('copy-homework-dialog').classList.add('show');

      function cleanup(value) {
        document.removeEventListener('keydown', keyHandler);
        $('copy-homework-dialog').classList.remove('show');
        resolve(value);
      }

      var keyHandler;
      $('copy-hw-confirm').onclick = function() {
        if (!selectedFile) {
          showToast('提示', '请先选择文件', 'warning');
          return;
        }
        var newName = $('copy-hw-new-name').value.trim();
        cleanup({ file: selectedFile, newName: newName });
      };
      $('copy-hw-cancel').onclick = function() { cleanup(null); };
      keyHandler = function(e) {
        if (e.key === 'Escape') cleanup(null);
      };
      document.addEventListener('keydown', keyHandler);
    });
  }

  function updateDownloadBadge() {
    const btn = qs('.sidebar-btn[data-page="downloads"]');
    if (!btn) return;
    if (activeDownloadCount > 0) {
      btn.classList.add('downloading');
    } else {
      btn.classList.remove('downloading');
    }
  }

  function addRunningTask(name, totalFiles, totalSize) {
    var compressionRate = 35 * 1024 * 1024;
    var estimatedSec = Math.max(totalSize / compressionRate + totalFiles * 0.05, 2);
    var task = { name: name, totalFiles: totalFiles, totalSize: totalSize, estimatedSec: estimatedSec, startTime: Date.now(), progress: 0, done: false };
    runningTasks.push(task);
    startRunningTaskTimer();
    renderDownloadList();
    if (currentPage !== 'downloads') switchPage('downloads');
    return task;
  }

  function removeRunningTask(task) {
    task.done = true;
    runningTasks = runningTasks.filter(function(t) { return t !== task; });
    if (!runningTasks.length) stopRunningTaskTimer();
    renderDownloadList();
  }

  function startRunningTaskTimer() {
    if (runningTaskTimer) return;
    runningTaskTimer = setInterval(function() {
      var hasActive = false;
      for (var i = 0; i < runningTasks.length; i++) {
        var t = runningTasks[i];
        if (t.done) continue;
        hasActive = true;
        var elapsed = (Date.now() - t.startTime) / 1000;
        t.progress = Math.min(Math.round((elapsed / t.estimatedSec) * 95), 95);
      }
      if (hasActive) {
        renderDownloadList();
      } else {
        stopRunningTaskTimer();
        renderDownloadList();
      }
    }, 300);
  }

  function stopRunningTaskTimer() {
    if (runningTaskTimer) {
      clearInterval(runningTaskTimer);
      runningTaskTimer = null;
    }
  }

  function addDownloadRecord(name, url, path, category) {
    const record = { name, url, path, category, time: Date.now() };
    downloadHistory.unshift(record);
    if (downloadHistory.length > 200) downloadHistory = downloadHistory.slice(0, 200);
    localStorage.setItem('downloadHistory', JSON.stringify(downloadHistory));
    if (currentPage === 'downloads') renderDownloadList();
  }

  let renderDownloadListScheduled = false;
  function renderDownloadList() {
    if (renderDownloadListScheduled) return;
    renderDownloadListScheduled = true;
    requestAnimationFrame(() => {
      renderDownloadListScheduled = false;
      _renderDownloadList();
    });
  }

  function updateDownloadHeader() {
    var items = downloadHistory.filter(function(item) { return item.category !== 'update'; });
    var actN = activeDownloadNames.length + runningTasks.length + (activeUploadCount || 0);
    var ac = $('dl-active-count'); if (ac) ac.textContent = String(actN);
    var dc = $('dl-done-count'); if (dc) dc.textContent = String(items.length);
    var ah = $('dl-active-hint'); if (ah) ah.textContent = actN > 0 ? (actN + ' 个任务进行中') : '';
    var dh = $('dl-done-hint');
    if (dh) {
      var miss = 0;
      for (var i = 0; i < items.length; i++) if (isDownloadMissing(items[i])) miss++;
      dh.textContent = items.length ? (miss > 0 ? ('共 ' + items.length + ' 个 · ' + miss + ' 个已删除') : ('共 ' + items.length + ' 个文件')) : '';
    }
    var wrap = $('dl-active-wrap');
    if (wrap) wrap.classList.toggle('dl-collapsed', actN === 0);
  }
  function dlFileUrl(p) {
    var s = String(p || '').replace(/\\/g, '/');
    if (!s) return '';
    if (/^[A-Za-z]:\//.test(s)) {
      var segs = s.split('/');
      return 'file:///' + segs[0] + '/' + segs.slice(1).map(function(x) { return encodeURIComponent(x); }).join('/');
    }
    if (s.charAt(0) === '/') return 'file://' + s.split('/').map(function(x) { return encodeURIComponent(x); }).join('/');
    return encodeURI('file:///' + s);
  }
  function isDownloadMissing(item) {
    if (!item) return true;
    if (!item.localPath) return true;
    return fileExistsCache[item.localPath] === false;
  }
  function requestDownloadFileChecks(items) {
    if (!API || !API.checkFilesExist) return;
    var paths = [];
    for (var i = 0; i < items.length; i++) {
      var lp = items[i] && items[i].localPath;
      if (lp && paths.indexOf(lp) < 0) paths.push(lp);
    }
    if (!paths.length) return;
    if (fileExistsPending) return;
    var now = Date.now();
    var hasUnknown = false;
    for (var j = 0; j < paths.length; j++) { if (!(paths[j] in fileExistsCache)) { hasUnknown = true; break; } }
    if (!hasUnknown && now - fileExistsLastCheck < 3000) return;
    fileExistsPending = true;
    API.checkFilesExist(paths).then(function(res) {
      fileExistsPending = false;
      fileExistsLastCheck = Date.now();
      var changed = false;
      for (var k = 0; k < paths.length; k++) {
        var v = !!(res && res[k]);
        if (fileExistsCache[paths[k]] !== v) { fileExistsCache[paths[k]] = v; changed = true; }
      }
      if (changed) renderDownloadList();
    }).catch(function() { fileExistsPending = false; });
  }
  async function retryDownloadRecord(item) {
    if (!item) return;
    if (activeDownloadNames.indexOf(item.name) >= 0) {
      showToast('正在下载，请稍后...', item.name, 'info', 3000);
      return;
    }
    var url = item.url || '';
    var wasZipFolder = /\/api\/folder\/download_zip/.test(item.url || '') || (!item.url && /\.zip$/i.test(item.name || ''));
    var type = item.category === 'material' ? 'resource' : 'work';
    if ((item.category === 'homework' || item.category === 'material') && item.path && token) {
      if (wasZipFolder) url = getBackend() + '/api/folder/download_zip?path=' + encodeURIComponent(item.path) + '&type=' + type + '&token=' + encodeURIComponent(token);
      else url = getBackend() + (item.category === 'material' ? '/api/resource/download' : '/api/work/download') + '?path=' + encodeURIComponent(item.path) + '&token=' + encodeURIComponent(token);
    }
    if (!url) { showToast('无法重新下载', '该记录缺少下载地址', 'warning', 3000); return; }
    if (!API || !API.downloadFile) { showToast('无法重新下载', '当前环境不支持直接下载', 'warning', 3000); return; }
    activeDownloadCount++;
    activeDownloadNames.push(item.name);
    downloadProgress[item.name] = 0;
    updateDownloadBadge();
    renderDownloadList();
    try {
      const result = await API.downloadFile(url, item.name, token);
      if (result && result.canceled) { showToast('下载取消', item.name, 'info'); return; }
      if (result && result.error) {
        const dlErr = new Error(result.error);
        dlErr.status = result.status || 0;
        throw dlErr;
      }
      if (result && result.filePath) {
        item.localPath = result.filePath;
        item.url = url;
        item.time = Date.now();
        fileExistsCache[result.filePath] = true;
        localStorage.setItem('downloadHistory', JSON.stringify(downloadHistory));
        showToast('重新下载成功', item.name, 'success', 3500);
        renderDownloadList();
      } else {
        throw new Error('未获取到保存路径');
      }
    } catch (e) {
      var dlMsg = (e && e.message) || '未知错误';
      var dlStatus = (e && e.status) || 0;
      if (!dlStatus) {
        var stM = /\b(401|403|404)\b/.exec(dlMsg);
        if (stM) dlStatus = parseInt(stM[1], 10);
      }
      var isAuthErr = dlStatus === 401 || dlStatus === 403 || /unauthorized|forbidden|认证|登录状态|token|未授权/i.test(dlMsg);
      if (dlStatus === 404 || /not found/i.test(dlMsg)) {
        showToast('重新下载失败', '服务器文件目录已失效，无法重新下载', 'error', 5000, true);
      } else if (isAuthErr) {
        showToast('重新下载失败', '服务器认证失败，无法重新下载\n请检测对应网站登录状态', 'error', 5500, true);
      } else {
        showToast('下载失败', dlMsg, 'error', 5000, true);
      }
    } finally {
      activeDownloadCount = Math.max(0, activeDownloadCount - 1);
      activeDownloadNames = activeDownloadNames.filter(function(n) { return n !== item.name; });
      delete downloadProgress[item.name];
      updateDownloadBadge();
      renderDownloadList();
    }
  }
  function ensureDownloadCompletedHandler() {
    var mediaToggle = $('dl-render-media-toggle');
    if (mediaToggle && !mediaToggle._dlBound) {
      mediaToggle._dlBound = true;
      mediaToggle.checked = localStorage.getItem('dlRenderMedia') === 'true';
      mediaToggle.addEventListener('change', function() {
        localStorage.setItem('dlRenderMedia', mediaToggle.checked ? 'true' : 'false');
        renderDownloadList();
      });
    }
    if (dlCompletedDelegated) return;
    const container = $('download-completed-container');
    if (!container) return;
    dlCompletedDelegated = true;
    container.addEventListener('click', function(e) {
      const btn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn) return;
      const action = btn.getAttribute('data-action');
      const idx = parseInt(btn.getAttribute('data-index'), 10);
      const filtered = downloadHistory.filter(function(item) { return item.category !== 'update'; });
      const item = filtered[idx];
      if (!item) return;
      if (action === 'open') {
        if (item.localPath && API && API.openFile) API.openFile(item.localPath);
      } else if (action === 'remove') {
        downloadHistory = downloadHistory.filter(function(x) { return x !== item; });
        localStorage.setItem('downloadHistory', JSON.stringify(downloadHistory));
        renderDownloadList();
      } else if (action === 'retry') {
        retryDownloadRecord(item);
      }
    });
  }
  function _renderDownloadList() {
    ensureDownloadCompletedHandler();
    var runningCard = $('running-tasks-card');
    var runningContainer = $('running-tasks-container');
    if (runningCard && runningContainer) {
      if (runningTasks.length > 0) {
        runningCard.style.display = '';
        runningContainer.innerHTML = runningTasks.map(function(task) {
          var pct = task.progress || 0;
          return '<div class="dl-active-item">' +
            '<div class="dl-active-icon zip"><i class="fa-solid fa-file-zipper"></i></div>' +
            '<div class="dl-active-main">' +
              '<div class="dl-active-row"><span class="dl-active-name" title="' + escapeHtml(task.name) + '">' + escapeHtml(task.name) + '</span><span class="dl-active-pct">' + pct + '%</span></div>' +
              '<div class="dl-progress"><div class="dl-progress-fill" style="width:' + pct + '%"></div></div>' +
              '<div class="dl-active-sub">正在压缩... (' + task.totalFiles + ' 个文件, ' + formatFileSize(task.totalSize) + ')</div>' +
            '</div>' +
          '</div>';
        }).join('');
      } else {
        runningCard.style.display = 'none';
        runningContainer.innerHTML = '';
      }
    }

    const activeContainer = $('download-active-container');
    const activeCard = $('download-active-card');
    if (activeContainer) {
      if (activeDownloadNames.length > 0) {
        if (activeCard) activeCard.style.display = '';
        activeContainer.innerHTML = activeDownloadNames.map(function(name) {
          const pct = downloadProgress[name] || 0;
          return '<div class="dl-active-item">' +
            '<div class="dl-active-icon"><i class="fa-solid fa-download"></i></div>' +
            '<div class="dl-active-main">' +
              '<div class="dl-active-row"><span class="dl-active-name" title="' + escapeHtml(name) + '">' + escapeHtml(name) + '</span><span class="dl-active-pct">' + (pct > 0 ? pct + '%' : '') + '</span></div>' +
              (pct > 0 ? '<div class="dl-progress"><div class="dl-progress-fill" style="width:' + pct + '%"></div></div>' : '<div class="dl-progress"><div class="dl-progress-fill prep"></div></div>') +
              '<div class="dl-active-sub">' + (pct > 0 ? '正在下载...' : '正在准备...') + '</div>' +
            '</div>' +
            '<button class="download-cancel-btn dl-active-cancel" data-name="' + escapeHtml(name) + '" title="取消下载"><i class="fa-solid fa-xmark"></i></button>' +
          '</div>';
        }).join('');
      } else {
        if (activeCard) activeCard.style.display = 'none';
        activeContainer.innerHTML = '';
      }
    }

    const completedContainer = $('download-completed-container');
    if (!completedContainer) { updateDownloadHeader(); return; }
    const items = downloadHistory.filter(function(item) { return item.category !== 'update'; });
    requestDownloadFileChecks(items);
    if (!items.length) {
      completedContainer.innerHTML = '<div class="dl-empty"><i class="fa-solid fa-inbox"></i><span>暂无下载记录</span></div>';
      updateDownloadHeader();
      return;
    }
    const catMeta = {
      homework: ['作业', 'fa-file-pen'],
      material: ['资料', 'fa-book-open'],
      browser: ['浏览器下载', 'fa-globe']
    };
    const renderMedia = localStorage.getItem('dlRenderMedia') === 'true';
    completedContainer.innerHTML = items.map(function(item, i) {
      const meta = catMeta[item.category] || ['文件', 'fa-file'];
      const missing = isDownloadMissing(item);
      const dateTxt = item.time ? new Date(item.time).toLocaleString() : '';
      const pathTxt = item.localPath || '';
      const canRetry = !!(item.url || item.path || (item.category === 'homework' || item.category === 'material'));
      var extM = /\.([A-Za-z0-9]+)$/.exec(String(item.name || ''));
      var fileExt = extM ? extM[1].toLowerCase() : '';
      var isImgFile = ['jpg','jpeg','png','gif','webp','bmp','svg','avif','ico'].indexOf(fileExt) >= 0;
      var isVidFile = ['mp4','webm','mov','m4v','ogv','mkv'].indexOf(fileExt) >= 0;
      var showThumb = renderMedia && !missing && (isImgFile || isVidFile);
      var thumbHtml = '';
      if (showThumb) {
        var fileUrl = dlFileUrl(pathTxt);
        if (fileUrl) {
          if (isImgFile) {
            thumbHtml = '<div class="dl-card-thumb">' +
              '<img src="' + escapeHtml(fileUrl) + '" alt="" loading="lazy" onerror="this.parentNode.classList.add(\'dl-thumb-failed\')">' +
              '<span class="dl-thumb-fallback"><i class="fa-solid fa-image"></i></span>' +
              '<span class="dl-thumb-badge"><i class="fa-solid fa-image"></i></span>' +
            '</div>';
          } else {
            thumbHtml = '<div class="dl-card-thumb">' +
              '<video src="' + escapeHtml(fileUrl + '#t=0.1') + '" muted preload="metadata" playsinline onerror="this.parentNode.classList.add(\'dl-thumb-failed\')"></video>' +
              '<span class="dl-thumb-fallback"><i class="fa-solid fa-film"></i></span>' +
              '<span class="dl-thumb-badge"><i class="fa-solid fa-play"></i></span>' +
            '</div>';
          }
        } else { showThumb = false; }
      }
      return '<div class="dl-card dl-cat-' + escapeHtml(item.category || 'other') + (missing ? ' deleted' : '') + (showThumb ? ' has-thumb' : '') + '">' +
        thumbHtml +
        '<div class="dl-card-head">' +
          '<div class="dl-card-icon"><i class="fa-solid ' + meta[1] + '"></i></div>' +
          '<div class="dl-card-info">' +
            '<div class="dl-card-name" title="' + escapeHtml(item.name || '') + '">' + escapeHtml(item.name || '') + '</div>' +
            '<div class="dl-card-meta">' + meta[0] + (dateTxt ? ' · ' + escapeHtml(dateTxt) : '') + '</div>' +
          '</div>' +
        '</div>' +
        (missing
          ? '<div class="dl-card-state deleted-tag" title="' + escapeHtml(pathTxt) + '"><i class="fa-solid fa-triangle-exclamation"></i><span>(文件已被删除)</span></div>'
          : '<div class="dl-card-state ok" title="' + escapeHtml(pathTxt) + '"><i class="fa-solid fa-circle-check"></i><span>' + escapeHtml(pathTxt || '文件已保存') + '</span></div>') +
        '<div class="dl-card-actions">' +
          (missing
            ? '<button type="button" class="dl-card-btn primary" data-action="retry" data-index="' + i + '"' + (canRetry ? '' : ' disabled') + '><i class="fa-solid fa-rotate-right"></i> 尝试重新下载</button>'
            : '<button type="button" class="dl-card-btn" data-action="open" data-index="' + i + '"><i class="fa-solid fa-folder-open"></i> 打开文件夹</button>') +
          '<button type="button" class="dl-card-btn icon" data-action="remove" data-index="' + i + '" title="删除记录"><i class="fa-solid fa-xmark"></i></button>' +
        '</div>' +
      '</div>';
    }).join('');
    updateDownloadHeader();
  }

  let downloadCancelDelegated = false;
  function ensureDownloadCancelHandler() {
    if (downloadCancelDelegated) return;
    const container = $('download-active-container');
    if (!container) return;
    downloadCancelDelegated = true;
    container.addEventListener('mousedown', (e) => {
      const btn = e.target.closest('.download-cancel-btn');
      if (!btn) return;
      const name = btn.dataset.name;
      if (!activeDownloadNames.includes(name)) return;
      if (API && API.cancelDownload) API.cancelDownload();
      activeDownloadNames = activeDownloadNames.filter(n => n !== name);
      activeDownloadCount--;
      delete downloadProgress[name];
      updateDownloadBadge();
      renderDownloadList();
      showToast('已取消', name, 'info');
    });
  }

  async function searchHomework() {
    const keyword = $('search-input').value.trim();
    if (!keyword) { showToast('提示', '请输入关键词', 'error'); return; }
    if (!token) { showLoginModal(); return; }
    setGlobalProgress(true);
    try {
      const data = await apiFetch('/api/search?keyword=' + encodeURIComponent(keyword));
      const container = $('search-results');
      if (!data || !data.length) {
        container.innerHTML = '<div class="empty-state">未找到相关作业</div>';
        return;
      }
      data.sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
      var sizeMap = {};
      data.forEach(function(item) { sizeMap[item.path] = item.size || 0; });
      searchResultSizes = sizeMap;
      container.innerHTML = data.map(item =>
        '<div class="search-result-item">' +
        '<span><i class="fa-solid fa-file" style="font-size:0.85rem;"></i> ' + escapeHtml(item.name || item.filename || '') + (item.size ? ' <span class="file-size-badge">' + formatFileSize(item.size) + '</span>' : '') + '</span>' +
        '<span class="search-path" style="font-size:11px;color:var(--text-secondary);">' + escapeHtml(item.path || '') + '</span>' +
        '<button class="download-btn" data-path="' + escapeHtml(item.path || '') + '" data-type="search"><i class="fa-solid fa-download"></i> 下载</button>' +
        '</div>'
      ).join('');
      container.querySelectorAll('.download-btn').forEach(btn => {
        btn.addEventListener('click', () => handleDownload(btn.dataset.path, 'search'));
      });
    } catch (e) {
      showToast('搜索失败', e.message, 'error', 5000, true);
    } finally {
      setGlobalProgress(false);
    }
  }

  let weatherCache = null;
  let weatherLoading = false;
  const weatherBridgeListeners = [];
  if (!window.__weatherBridge) {
    window.__weatherBridge = {
      getCache: () => weatherCache,
      refresh: () => { if (!weatherLoading) loadWeather(true); },
      onUpdate: (fn) => { if (typeof fn === 'function') weatherBridgeListeners.push(fn); return () => { const i = weatherBridgeListeners.indexOf(fn); if (i >= 0) weatherBridgeListeners.splice(i, 1); }; },
      fireUpdate: () => { const c = weatherCache; weatherBridgeListeners.slice().forEach((fn) => { try { fn(c); } catch (e) {} }); },
      renderChart: (root) => {
        try {
          if (typeof Chart === 'undefined') {
            const sc = root || weatherPop;
            const wl = sc ? sc.querySelector('.wp-chart-wrap') : null;
            if (wl) {
              const retry = () => {
                wl.innerHTML = '<div class="ch-weather-empty" style="flex:none"><p>加载中...</p></div>';
                const s = document.createElement('script');
                s.src = 'js/chart/chart.umd.min.js';
                s.onload = () => { try { (window.__wtRenderChart || function () {})(sc); } catch (e) {} };
                s.onerror = () => { try { (window.__weatherBridge && window.__weatherBridge.renderChart)(sc); } catch (e) {} };
                document.head.appendChild(s);
              };
              wl.innerHTML = '<div class="ch-weather-empty wt-chart-fail" style="flex:none"><i class="fa-solid fa-chart-line"></i><p>曲线图加载失败</p><button type="button" class="btn btn-primary btn-sm" data-wt-chart-retry>重试</button></div>';
              const rb = wl.querySelector('[data-wt-chart-retry]');
              if (rb) rb.onclick = retry;
            }
            return;
          }
          (window.__wtRenderChart || function () {})(root || null);
        } catch (e) {}
      },
      slide: (idx, root) => { try { (window.__wtSlideChart || function () {})(idx, root || null); } catch (e) {} },
      bindChart: (root) => {
        const sc = root || weatherPop;
        if (!sc) return;
        if (sc.__wtClick) { sc.removeEventListener('click', sc.__wtClick); sc.__wtClick = null; }
        sc.__wtClick = (e) => {
          const nav = e.target.closest('.wp-nav');
          const btn = e.target.closest('.wp-day-btn');
          if (!nav && !btn) return;
          const all = sc.querySelectorAll('.wp-day-btn');
          const n = all.length;
          if (!n) return;
          let cur = 0;
          all.forEach((b, i) => { if (b.classList.contains('active')) cur = i; });
          let step = 0;
          if (nav) step = nav.classList.contains('prev') ? -1 : 1;
          else if (btn) step = parseInt(btn.dataset.d, 10) - cur;
          const next = (cur + step + n) % n;
          all.forEach((b, i) => b.classList.toggle('active', i === next));
          if (window.__wtSlideChart) window.__wtSlideChart(next, sc);
        };
        sc.addEventListener('click', sc.__wtClick);
      }
    };
  }

  async function loadWeather(force) {
    const tempEl = $('weather-temp');
    if (weatherCache && !force) {
      if (tempEl) tempEl.textContent = weatherCache.temp + '°C';
      const weatherBtn = $('weather-btn');
      if (weatherBtn) {
        const iconEl = weatherBtn.querySelector('i');
        if (iconEl) iconEl.className = 'fa-solid ' + weatherCache.icon;
      }
      return;
    }
    if (weatherLoading) return;
    weatherLoading = true;
    if (tempEl) tempEl.textContent = '获取中';
    try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 8000);
    const manualW = (function () { try { return JSON.parse(localStorage.getItem('weatherCity') || 'null'); } catch (e) { return null; } })();
      const wAuto = (localStorage.getItem('weatherAuto') || (manualW && manualW.name ? 'false' : 'true')) !== 'false';
      let lat, lon, city = '';
      if (!wAuto && manualW && manualW.name && manualW.lat !== undefined) {
      lat = manualW.lat;
      lon = manualW.lon;
      city = manualW.name;
    } else {
      const locResp = await fetch('https://ipwho.is/', { signal: controller.signal });
      if (!locResp.ok) throw new Error('loc ' + locResp.status);
      const loc = await locResp.json();
      lat = loc && loc.latitude;
      lon = loc && loc.longitude;
      try {
        const cnResp = await fetch('https://whois.pconline.com.cn/ipJson.jsp?json=true', { signal: controller.signal });
        if (cnResp.ok) {
          const cn = JSON.parse(new TextDecoder('gbk').decode(await cnResp.arrayBuffer()));
          if (cn && (cn.pro || cn.city)) city = (cn.city && cn.pro && cn.pro !== cn.city ? cn.pro + cn.city : (cn.city || cn.pro));
        }
      } catch (e) {}
      if (!city) city = (loc && (loc.city || (loc.timezone && loc.timezone.id))) || '';
    }
    if (lat === undefined || lon === undefined) throw new Error('no loc');
    const wResp = await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon + '&current=temperature_2m,weather_code&hourly=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=7&forecast_hours=168&timezone=auto', { signal: controller.signal });
    clearTimeout(tid);
    if (!wResp.ok) throw new Error('HTTP ' + wResp.status);
    const wd = await wResp.json();
    const cur = wd && wd.current;
    if (!cur) throw new Error('no data');
    const codeMap = { 0:'晴',1:'晴',2:'多云',3:'阴',45:'雾',48:'雾',51:'雨',53:'雨',55:'雨',56:'雨',57:'雨',61:'雨',63:'雨',65:'雨',66:'雨',67:'雨',71:'雪',73:'雪',75:'雪',77:'雪',80:'雨',81:'雨',82:'雨',85:'雪',86:'雪',95:'雷雨',96:'雷雨',99:'雷雨' };
    const cond = codeMap[cur.weather_code] || '多云';
    const iconMap = { '晴': 'fa-sun', '多云': 'fa-cloud-sun', '阴': 'fa-cloud', '雨': 'fa-cloud-rain', '雪': 'fa-snowflake', '雾': 'fa-smog', '雷雨': 'fa-cloud-bolt' };
    const wxCol = { '晴': '#fbbf24', '多云': '#93c5fd', '阴': '#9aa3ad', '雾': '#a9b4bd', '雨': '#60a5fa', '雪': '#cfe8ff', '雷雨': '#facc15' };
    let fc = '';
    let hourlyA = [];
    const dl = wd.daily;
    const hd = wd.hourly;
    if (dl && dl.time && dl.weather_code && hd) {
      const days = ['周日','周一','周二','周三','周四','周五','周六'];
      const hTmp = hd.temperature_2m || [], hWc = hd.weather_code || [];
      const dayCount = Math.min(dl.time.length, 7);
      const btns = [], pages = [];
      for (let j = 0; j < dayCount; j++) {
        const dt = new Date(dl.time[j] + 'T00:00:00');
        const lbl = j === 0 ? '今天' : j === 1 ? '明天' : j === 2 ? '后天' : days[dt.getDay()];
        const pLabels = [], pVals = [], pCond = [], pHours = [];
        for (let k = j * 24; k < j * 24 + 24 && k < hTmp.length; k++) {
          if (hTmp[k] === undefined) break;
          const hi = k - j * 24;
          pLabels.push((hi < 10 ? '0' : '') + hi + ':00');
          pVals.push(Math.round(hTmp[k]));
          const wn = codeMap[hWc[k]] || '多云';
          pCond.push(wn);
          if (hi === 0 || hi === 4 || hi === 8 || hi === 12 || hi === 16 || hi === 20) pHours.push('<i class="fa-solid ' + (iconMap[wn] || 'fa-cloud-sun') + '" style="color:' + (wxCol[wn] || '#93c5fd') + '" title="' + wn + '"></i>');
          else pHours.push('<span></span>');
        }
        pages.push({ labels: pLabels, vals: pVals, title: lbl, conds: pCond, hours: pHours.join('') });
        const dIcon = iconMap[codeMap[dl.weather_code[j]] || '多云'] || 'fa-cloud-sun';
        btns.push('<span class="wp-day-btn' + (j === 0 ? ' active' : '') + '" data-d="' + j + '" title="' + lbl + ' ' + (dt.getMonth() + 1) + '/' + dt.getDate() + '"><i class="fa-solid ' + dIcon + '"></i><em class="wp-day-txt">' + lbl + '</em><em class="wp-day-date">' + (dt.getMonth() + 1) + '/' + dt.getDate() + '</em><b class="wp-t-max">' + Math.round(dl.temperature_2m_max[j]) + '°</b><b class="wp-t-min">' + Math.round(dl.temperature_2m_min[j]) + '°</b></span>');
      }
      if (pages.length && pages[0].vals.length) {
        fc += '<div class="wp-days">' + btns.join('') + '</div>';
        fc += '<div class="wp-chart-wrap"><span class="wp-nav prev">‹</span><div class="wp-chart-mid"><div class="wp-chart-viewport"><span class="wp-axis"><b class="ax-max"></b><b class="ax-mid"></b><b class="ax-min"></b></span><div class="wp-track">' + pages.map(() => '<div class="wp-pane"><canvas class="wp-canvas"></canvas></div>').join('') + '</div></div><div class="wp-hours"><div class="wp-hours-track">' + pages.map((p) => '<div class="wp-hours-pane">' + (p.hours || '') + '</div>').join('') + '</div></div></div><span class="wp-nav next">›</span></div>';
        hourlyA = pages;
      }
    }
    weatherCache = {
        temp: Math.round(cur.temperature_2m),
        icon: iconMap[cond] || 'fa-cloud-sun',
        place: city,
        fc: fc,
        fcHtml: fc,
        hourly: hourlyA
      };
    if (tempEl) tempEl.textContent = weatherCache.temp + '°C';
    const weatherBtn = $('weather-btn');
    if (weatherBtn) {
      const iconEl = weatherBtn.querySelector('i');
      if (iconEl) iconEl.className = 'fa-solid ' + weatherCache.icon;
      weatherBtn.title = (city ? city + ' ' : '') + cond;
    }
    } catch (e) {
      console.error('[weather] 获取失败:', e);
      const fBtn = $('weather-btn');
      if (fBtn) {
        const fIcon = fBtn.querySelector('i');
        if (fIcon) fIcon.className = 'fa-solid fa-cloud';
        fBtn.title = '天气获取失败，点击重试';
      }
      if (tempEl && !weatherCache) {
        tempEl.textContent = '--°C';
        showToast('天气获取失败', e.name === 'AbortError' ? '请求超时，请检查网络' : (e.message || String(e)), 'error', 4000, true);
      }
    } finally {
      weatherLoading = false;
      if (window.__weatherBridge && typeof window.__weatherBridge.fireUpdate === 'function') window.__weatherBridge.fireUpdate();
    }
  }

  function showProfileModal() {
    if (!token) { showLoginModal(); return; }
    $('profile-modal').classList.add('show');
    $('profile-nickname').value = nickname || '';
    $('profile-password').value = '';
    $('profile-password-confirm').value = '';
    $('profile-avatar-preview').src = avatar || '';
    $('crop-container').style.display = 'none';
    $('crop-actions').style.display = 'none';
    if (cropperInst) { cropperInst.destroy(); cropperInst = null; }
    closeAvatarPopup();
  }

  async function saveProfile() {
    const newNickname = $('profile-nickname').value.trim();
    const newPassword = $('profile-password').value.trim();
    const newPasswordConfirm = $('profile-password-confirm').value.trim();
    if (newPassword && newPassword !== newPasswordConfirm) {
      showToast('错误', '两次输入的密码不一致', 'error');
      setGlobalProgress(false);
      return;
    }
    setGlobalProgress(true);
    try {
      const body = {};
      if (newNickname) body.nickname = newNickname;
      if (newPassword) body.password = newPassword;
      if (Object.keys(body).length) {
        body.token = token;
        await apiFetch('/api/update_user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
      }
      if (newNickname) { nickname = newNickname; localStorage.setItem('nickname', nickname); }
      showToast('保存成功', '个人信息已更新', 'success');
      $('profile-modal').classList.remove('show');
      updateAvatarUI();
      loadLearningInfo();
    } catch (e) {
      showToast('保存失败', e.message, 'error', 5000, true);
    } finally {
      setGlobalProgress(false);
    }
  }

  async function uploadAvatar() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        $('crop-container').style.display = 'block';
        $('crop-actions').style.display = 'block';
        $('crop-image').src = ev.target.result;
        if (cropperInst) cropperInst.destroy();
        cropperInst = new Cropper($('crop-image'), {
          aspectRatio: 1,
          viewMode: 1,
          autoCropArea: 1,
        });
      };
      reader.readAsDataURL(file);
    };
    input.click();
  }

  async function confirmCrop() {
    if (!cropperInst) return;
    const canvas = cropperInst.getCroppedCanvas({ width: 256, height: 256 });
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    const formData = new FormData();
    formData.append('avatar', blob, 'avatar.jpg');
    setGlobalProgress(true);
    try {
      const data = await apiFetch('/api/user/avatar', { method: 'POST', body: formData });
      const raw = data.avatar || data.url || '';
      avatar = raw && !raw.startsWith('http') ? getBackend() + raw : raw;
      avatar += '?t=' + Date.now();
      localStorage.setItem('avatar', avatar);
      $('profile-avatar-preview').src = avatar;
      $('crop-container').style.display = 'none';
      $('crop-actions').style.display = 'none';
      if (cropperInst) { cropperInst.destroy(); cropperInst = null; }
      updateAvatarUI();
      showToast('头像更新成功', '', 'success');
    } catch (e) {
      showToast('头像上传失败', e.message, 'error', 5000, true);
    } finally {
      setGlobalProgress(false);
    }
  }

  function cancelCrop() {
    $('crop-container').style.display = 'none';
    $('crop-actions').style.display = 'none';
    if (cropperInst) { cropperInst.destroy(); cropperInst = null; }
  }

  function resetAvatar() {
    avatar = '';
    localStorage.setItem('avatar', '');
    $('profile-avatar-preview').src = '';
    $('crop-container').style.display = 'none';
    $('crop-actions').style.display = 'none';
    if (cropperInst) { cropperInst.destroy(); cropperInst = null; }
    updateAvatarUI();
    showToast('头像已重置', '', 'info');
  }

  function logout() {
    token = '';
    userInfo = null;
    nickname = '';
    avatar = '';
    localStorage.removeItem('token');
    localStorage.removeItem('nickname');
    localStorage.removeItem('avatar');
    if (API && API.setDeveloper) {
      API.setDeveloper(forceDeveloper);
    }
    var logBtn = document.querySelector('.sidebar-btn[data-page="log"]');
    if (logBtn) logBtn.style.display = 'none';
    updateAvatarUI();
    closeAvatarPopup();
    $('work-tree-container').innerHTML = '<div class="empty-state">请先登录</div>';
    $('resource-tree-container').innerHTML = '<div class="empty-state">请先登录</div>';
    $('learning-info').style.display = 'none';
    $('search-results').innerHTML = '<div class="empty-state">请输入关键词搜索</div>';
    showLoginModal();
    showToast('已退出登录', '', 'info');
  }

  function toggleAvatarPopup() {
    if (!token) { showLoginModal(); return; }
    const popup = $('avatar-popup');
    if (popup.classList.contains('show')) { closeAvatarPopup(); return; }
    const btn = $('avatar-btn');
    const r = btn.getBoundingClientRect();
    popup.style.left = (r.right + 8) + 'px';
    popup.style.bottom = (window.innerHeight - r.bottom) + 'px';
    popup.classList.remove('exit');
    popup.classList.add('show');
  }

  function closeAvatarPopup() {
    const popup = $('avatar-popup');
    if (!popup.classList.contains('show')) return;
    popup.classList.add('exit');
    const hide = function () {
      popup.classList.remove('show');
      popup.classList.remove('exit');
      popup.removeEventListener('animationend', hide);
    };
    popup.addEventListener('animationend', hide);
    setTimeout(hide, 400);
  }

  let checkingUpdate = false;
  let updateCheckManual = false;

  function startUpdateDownload(downloadUrl, version) {
    if (updateDownloading) {
      showToast('正在下载更新', '请稍后...', 'info', 3000);
      return;
    }
    const verName = '更新 ' + (version || '');
    activeDownloadCount++;
    activeDownloadNames.push(verName);
    updateDownloading = true;
    addDownloadRecord(verName, downloadUrl, '', 'update');
    updateDownloadBadge();
    renderDownloadList();
    if (API && API.autoUpdate) API.autoUpdate(downloadUrl, version);
  }

  function parseVersion(ver) {
    const betaMatch = ver.match(/^(.+?)_beta_(\d+)$/);
    if (betaMatch) {
      return { base: betaMatch[1], beta: parseInt(betaMatch[2]), isBeta: true };
    }
    return { base: ver, beta: 0, isBeta: false };
  }

  function updateVersionDisplay() {
    var pv = parseVersion(appbetaVersion);
    var verText = pv.isBeta ? 'v' + appbetaVersion : appVersion;
    $('current-version').textContent = verText;
    var aboutVer = $('about-current-version');
    if (aboutVer) aboutVer.textContent = verText;
  }

  function compareVersion(v1, v2) {
    const a = parseVersion(v1);
    const b = parseVersion(v2);
    const p1 = a.base.split('.').map(Number);
    const p2 = b.base.split('.').map(Number);
    for (let i = 0; i < Math.max(p1.length, p2.length); i++) {
      const n1 = p1[i] || 0;
      const n2 = p2[i] || 0;
      if (n1 !== n2) return n1 - n2;
    }
    if (a.isBeta !== b.isBeta) return a.isBeta ? 1 : -1;
    return a.beta - b.beta;
  }

  async function checkForUpdate(silent) {
    if (updateInstallerPath) {
      if (!silent) showToast('已下载更新包', '点击按钮立即更新', 'info', 0, false, { text: '重新加载以更新', callback: () => { if (updateInstallerPath && API && API.installUpdate) API.installUpdate(updateInstallerPath); } });
      return;
    }
    if (updateDownloading) {
      if (!silent) showToast('正在下载更新', '请稍后...', 'info', 3000);
      return;
    }
    if (checkingUpdate) {
      if (!silent) showToast('检查更新', '正在检测中，请稍候...', 'info');
      return;
    }
    checkingUpdate = true;
    if (!silent) showToast('检查更新', '正在检测更新...', 'info');
    try {
      const baseUrl = activeBackend || BACKENDS[0];
      var curParsed = parseVersion(appbetaVersion);
      var curVer = curParsed.isBeta ? appbetaVersion : appVersion.replace(/^v/, '');

      const fetchUrl = baseUrl + '/file/app/version.json';
      const { status, body } = await API.fetchUpdateInfo(fetchUrl);
      if (status !== 200) throw new Error('服务器响应异常 (' + status + ')');
      const data = JSON.parse(body);
      const stableVer = data && data.version;
      const stableDlUrl = data && data.download_url;

      var betaVer = null;
      var betaDlUrl = null;
      if (betaUpdateEnabled) {
        try {
          const betaUrl = baseUrl + '/file/app_beta/version.json';
          const betaResp = await API.fetchUpdateInfo(betaUrl);
          if (betaResp.status === 200) {
            var betaData = JSON.parse(betaResp.body);
            betaVer = betaData && betaData.version;
            betaDlUrl = betaData && betaData.download_url;
          }
        } catch (e) {}
      }

      var selectedVer = null;
      var selectedDlUrl = null;

      if (betaUpdateEnabled && betaVer) {
        var bpBase = parseVersion(betaVer).base;
        var spBase = stableVer ? parseVersion(stableVer).base : '0.0.0';
        if (compareVersion(bpBase, spBase) >= 0) {
          if (compareVersion(betaVer, curVer) > 0) {
            selectedVer = betaVer;
            selectedDlUrl = betaDlUrl;
          }
        }
        if (!selectedVer && stableVer && compareVersion(stableVer, curVer) > 0) {
          selectedVer = stableVer;
          selectedDlUrl = stableDlUrl;
        }
      } else {
        if (stableVer && compareVersion(stableVer, curVer) > 0) {
          selectedVer = stableVer;
          selectedDlUrl = stableDlUrl;
        }
      }

      if (selectedVer) {
        var dlUrl = selectedDlUrl.startsWith('http') ? selectedDlUrl : baseUrl.replace(/\/+$/, '') + '/' + selectedDlUrl.replace(/^\/+/, '');
        var isBeta = parseVersion(selectedVer).isBeta;
        if (isLanIP(baseUrl)) {
          updateCheckManual = !silent;
          startUpdateDownload(dlUrl, selectedVer);
        } else {
          var toastTitle = isBeta ? '有最新测试版更新' : '发现新版本';
          var toastMsg = isBeta ? '版本号:' + selectedVer + ' 是否下载测试版更新?' : selectedVer;
          if (!silent) showToast(toastTitle, toastMsg, 'info', 0, false, { text: '确定', callback: function() { startUpdateDownload(dlUrl, selectedVer); } });
        }
      } else {
        if (!silent) showToast('已是最新版本', '', 'success');
      }
    } catch (e) {
      if (!silent) {
        var msg = e.message === 'Timeout' ? '检测超时，请检查网络连接' : (e.message || '未知错误');
        showToast('检查更新失败', msg, 'error', 5000, true);
      }
    } finally {
      checkingUpdate = false;
    }
  }

  async function checkForBetaUpdate() {
    if (updateInstallerPath) {
      showToast('已下载更新包', '点击按钮立即更新', 'info', 0, false, { text: '重新加载以更新', callback: () => { if (updateInstallerPath && API && API.installUpdate) API.installUpdate(updateInstallerPath); } });
      return;
    }
    if (updateDownloading) { showToast('正在下载更新', '请稍后...', 'info', 3000); return; }
    if (checkingUpdate) { showToast('检查更新', '正在检测中，请稍候...', 'info'); return; }
    checkingUpdate = true;
    showToast('检查更新', '正在检测最新测试版...', 'info');
    try {
      var baseUrl = activeBackend || BACKENDS[0];
      var curParsed = parseVersion(appbetaVersion);
      var curVer = curParsed.isBeta ? appbetaVersion : appVersion.replace(/^v/, '');
      var betaUrl = baseUrl + '/file/app_beta/version.json';
      var betaResp = await API.fetchUpdateInfo(betaUrl);
      if (betaResp.status !== 200) throw new Error('服务器响应异常 (' + betaResp.status + ')');
      var betaData = JSON.parse(betaResp.body);
      var betaVer = betaData && betaData.version;
      var betaDlUrl = betaData && betaData.download_url;
      if (betaVer && compareVersion(betaVer, curVer) > 0 && betaDlUrl) {
        var dlUrl = betaDlUrl.startsWith('http') ? betaDlUrl : baseUrl.replace(/\/+$/, '') + '/' + betaDlUrl.replace(/^\/+/, '');
        if (isLanIP(baseUrl)) {
          startUpdateDownload(dlUrl, betaVer);
        } else {
          showToast('有最新测试版更新', '版本号:' + betaVer + ' 是否下载测试版更新?', 'info', 0, false, { text: '确定', callback: function() { startUpdateDownload(dlUrl, betaVer); } });
        }
      } else {
        showToast('已是最新测试版', '', 'success');
      }
    } catch (e) {
      var msg = e.message === 'Timeout' ? '检测超时，请检查网络连接' : (e.message || '未知错误');
      showToast('检查更新失败', msg, 'error', 5000, true);
    } finally {
      checkingUpdate = false;
    }
  }

  function toggleAutoStart() {
    autoStart = $('auto-start-toggle').checked;
    localStorage.setItem('autoStart', autoStart);
    if (API && API.setAutoStart) {
      API.setAutoStart(autoStart);
    }
    showToast(autoStart ? '已开启开机自启' : '已关闭开机自启', '', 'info');
  }

  function toggleMaximizeStart() {
    maximizeStart = $('maximize-start-toggle').checked;
    localStorage.setItem('maximizeStart', maximizeStart);
    if (maximizeStart && fullscreenStart) {
      fullscreenStart = false;
      localStorage.setItem('fullscreenStart', false);
      var fEl = $('fullscreen-start-toggle');
      if (fEl) fEl.checked = false;
      if (API && API.setFullscreenStart) API.setFullscreenStart(false);
    }
    if (API && API.setMaximizeStart) {
      API.setMaximizeStart(maximizeStart);
    }
    showToast(maximizeStart ? '已开启每次启动最大化启动' : '已关闭每次启动最大化启动', '', 'info');
  }

  function toggleFullscreenStart() {
    fullscreenStart = $('fullscreen-start-toggle').checked;
    localStorage.setItem('fullscreenStart', fullscreenStart);
    if (fullscreenStart && maximizeStart) {
      maximizeStart = false;
      localStorage.setItem('maximizeStart', false);
      var mEl = $('maximize-start-toggle');
      if (mEl) mEl.checked = false;
      if (API && API.setMaximizeStart) API.setMaximizeStart(false);
    }
    if (API && API.setFullscreenStart) {
      API.setFullscreenStart(fullscreenStart);
    }
    showToast(fullscreenStart ? '已开启每次全屏启动' : '已关闭每次全屏启动', '', 'info');
  }

  // ========== Python 页面 ==========
  var pythonTabs = [];
  var pythonActiveTab = -1;
  var pythonReplReady = false;
  var pythonIsRunning = false;

  function pythonEnsureTab() {
    if (pythonTabs.length === 0) {
      pythonTabs.push({ name: '未命名.py', path: '', content: 'import tkinter as tk, random, time, math\nimport ctypes\nfrom ctypes import wintypes\n\n# 配置常量\nTEXTS = ["好好爱自己", "好好吃饭", "保持好心情", "别熬夜", "我想你了", "多喝水哦~", "顺顺利利", "爱自己", "好好哒",\n         "照顾好自己", "天天开心"]\nCOLORS = ["pink", "lightblue", "lightgreen", "lemonchiffon"]\nWIN_W, WIN_H = 150, 40\nHEART_PTS, SCALE = 100, 20\nSTAY = 0.5\nFULL_RATIO = 1.6\n\n# ========== 速度与效果控制 ==========\nHEART_BATCH = 2  # 每批弹出数量\nHEART_DELAY = 0.03  # 每批间隔休眠时间，数值越大爱心生成越慢\nFADE_STEPS = 8\nFADE_INTERVAL = 0.02\nFULL_BATCH = 18\n\n\n# ====================================\n\ndef heart_coords(sw, sh):\n    cx, cy = sw // 2, sh // 2 - 80\n    res = []\n    for i in range(HEART_PTS):\n        t = i / HEART_PTS * 2 * math.pi\n        x, y = 16 * math.sin(t) ** 3, 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)\n        px = max(0, min(int(cx + x * SCALE - WIN_W // 2), sw - WIN_W))\n        py = max(0, int(cy - y * SCALE - WIN_H // 2))\n        res.append((px, py))\n    return res\n\n\ndef create_win(root, x, y, text=None):\n    win = tk.Toplevel(root)\n    win.withdraw()\n    win.title("提示")\n    win.geometry(f"{WIN_W}x{WIN_H}+{x}+{y}")\n    tk.Label(win, text=text or random.choice(TEXTS), bg=random.choice(COLORS), font=("微软雅黑", 10), width=20,\n             height=2).pack(fill="both", expand=True)\n    win.update()\n    # 弹窗置顶但不抢夺焦点\n    try:\n        hwnd = ctypes.windll.user32.GetParent(win.winfo_id())\n        ex_style = ctypes.windll.user32.GetWindowLongW(hwnd, -20)\n        ctypes.windll.user32.SetWindowLongW(hwnd, -20, ex_style | 0x08000000 | 0x00000008)\n    except:\n        pass\n    win.deiconify()\n    return win\n\n\ndef fade_out(windows, root, steps, interval):\n    """整体同步渐隐消失"""\n    for step in range(steps, 0, -1):\n        alpha = step / steps\n        for w in windows:\n            try:\n                w.attributes("-alpha", alpha)\n            except:\n                pass\n        root.update()\n        time.sleep(interval)\n    for w in windows:\n        try:\n            w.destroy()\n        except:\n            pass\n\n\ndef main():\n    # 设置一秒延迟启动\n    time.sleep(1)\n    root = tk.Tk()\n    root.withdraw()\n    sw, sh = root.winfo_screenwidth(), root.winfo_screenheight()\n    hearts, full_win = [], []\n\n    def quit_all(_=None):\n        for w in hearts + full_win:\n            try:\n                w.destroy()\n            except:\n                pass\n        root.quit();\n        root.destroy()\n\n    root.bind_all("<space>", quit_all)\n    root.bind_all("<Escape>", quit_all)\n\n    # 1. 生成心形弹窗（已加入休眠减速，节奏舒缓）\n    coords = heart_coords(sw, sh)\n    for i, (x, y) in enumerate(coords, 1):\n        hearts.append(create_win(root, x, y))\n        if i % HEART_BATCH == 0:\n            root.update()\n            time.sleep(HEART_DELAY)\n    root.update()\n    time.sleep(STAY)\n\n    # 2. 爱心快速渐隐消失\n    fade_out(hearts, root, FADE_STEPS, FADE_INTERVAL)\n    hearts.clear()\n    root.update()\n\n    # 3. 全屏随机铺满\n    total = int((sw // WIN_W) * (sh // WIN_H) * FULL_RATIO)\n    for i in range(total):\n        x, y = random.randint(0, sw - WIN_W), random.randint(0, sh - WIN_H)\n        full_win.append(create_win(root, x, y))\n        if i % FULL_BATCH == 0:\n            root.update()\n    root.update()\n\n    root.mainloop()\n\n\nif __name__ == "__main__":\n    main()', modified: false });
      pythonActiveTab = 0;
      pythonRenderTabs();
      var editor = $('python-editor');
      if (editor) editor.value = pythonTabs[0].content;
    }
  }

  function pythonUpdateActiveContent() {
    if (pythonActiveTab < 0 || pythonActiveTab >= pythonTabs.length) return;
    var editor = $('python-editor');
    if (editor) pythonTabs[pythonActiveTab].content = editor.value;
  }

  var _pythonSwitching = false;
  function pythonSwitchTab(index) {
    if (index < 0 || index >= pythonTabs.length) return;
    pythonUpdateActiveContent();
    pythonActiveTab = index;
    var tab = pythonTabs[index];
    var editor = $('python-editor');
    if (editor) { _pythonSwitching = true; editor.value = tab.content; _pythonSwitching = false; }
    pythonRenderTabs();
    pythonUpdateLineNumbers();
  }

  function pythonCloseTab(index) {
    if (pythonTabs.length <= 1) return;
    var tab = pythonTabs[index];
    if (tab.modified) {
      showConfirm('关闭文件', '文件 "' + tab.name + '" 有未保存的修改，确定关闭吗？', '关闭').then(function(ok) {
        if (ok) pythonCloseTabNow(index);
      });
      return;
    }
    pythonCloseTabNow(index);
  }
  function pythonCloseTabNow(index) {
    pythonUpdateActiveContent();
    pythonTabs.splice(index, 1);
    if (pythonActiveTab >= pythonTabs.length) pythonActiveTab = pythonTabs.length - 1;
    if (pythonActiveTab < 0) pythonActiveTab = 0;
    var editor = $('python-editor');
    if (editor) editor.value = pythonTabs[pythonActiveTab].content;
    pythonRenderTabs();
  }

  function pythonRenderTabs() {
    var tabbar = $('python-tabbar');
    if (!tabbar) return;
    var html = '';
    for (var i = 0; i < pythonTabs.length; i++) {
      var tab = pythonTabs[i];
      var cls = i === pythonActiveTab ? ' active' : '';
      var dot = tab.modified ? ' <span style="color:#f39c12;">●</span>' : '';
      html += '<div class="python-tab' + cls + '" data-idx="' + i + '" onclick="event.stopPropagation();">';
      html += '<span class="python-tab-name">' + escapeHtml(tab.name) + dot + '</span>';
      html += '<button class="python-tab-close" data-idx="' + i + '">&times;</button>';
      html += '</div>';
    }
    html += '<button class="python-tab-add" id="python-tab-add" title="新建文件">+</button>';
    tabbar.innerHTML = html;

    tabbar.querySelectorAll('.python-tab').forEach(function(el) {
      el.addEventListener('click', function(e) {
        if (e.target.classList.contains('python-tab-close')) return;
        pythonSwitchTab(parseInt(this.dataset.idx));
      });
    });
    tabbar.querySelectorAll('.python-tab-close').forEach(function(el) {
      el.addEventListener('click', function(e) {
        e.stopPropagation();
        pythonCloseTab(parseInt(this.dataset.idx));
      });
    });
    var addBtn = $('python-tab-add');
    if (addBtn) {
      addBtn.addEventListener('click', function() {
        pythonUpdateActiveContent();
        pythonTabs.push({ name: '未命名.py', path: '', content: '', modified: false });
        pythonSwitchTab(pythonTabs.length - 1);
        var editor = $('python-editor');
        if (editor) editor.focus();
        pythonRenderTabs();
      });
    }
  }

  function initPythonPage() {
    pythonEnsureTab();
    var panel = $('python-editor-panel');
    var container = document.querySelector('.python-container');
    if (panel && container && !panel.style.height) {
      panel.style.height = Math.floor(container.offsetHeight * 0.55) + 'px';
    }
    if (!pythonReplReady) pythonStartRepl();
  }

  async function pythonOpenFile() {
    if (!API || !API.openPythonFile) {
      showToast('功能不可用', '请更新客户端', 'error');
      return;
    }
    try {
      var result = await API.openPythonFile();
      if (!result) return;
      if (result.error) { showToast('打开失败', result.error, 'error'); return; }
      pythonUpdateActiveContent();
      pythonTabs.push({ name: result.name, path: result.path, content: result.content, modified: false });
      pythonSwitchTab(pythonTabs.length - 1);
      showToast('已打开', result.name, 'success');
    } catch (e) { showToast('打开失败', String(e), 'error'); }
  }

  async function pythonSaveFile() {
    if (pythonActiveTab < 0) return;
    pythonUpdateActiveContent();
    var tab = pythonTabs[pythonActiveTab];
    if (tab.path) {
      if (!API || !API.savePythonFileDirect) {
        showToast('功能不可用', '请更新客户端', 'error');
        return;
      }
      try {
        var result = await API.savePythonFileDirect(tab.content, tab.path);
        if (result && !result.error) {
          tab.modified = false;
          pythonRenderTabs();
          showToast('已保存', tab.name, 'success');
        } else if (result && result.error) {
          showToast('保存失败', result.error, 'error');
        }
      } catch (e) { showToast('保存失败', String(e), 'error'); }
    } else {
      await pythonSaveFileAs();
    }
  }

  async function pythonSaveFileAs() {
    if (pythonActiveTab < 0) return;
    pythonUpdateActiveContent();
    var tab = pythonTabs[pythonActiveTab];
    if (!API || !API.savePythonFile) {
      showToast('功能不可用', '请更新客户端', 'error');
      return;
    }
    try {
      var result = await API.savePythonFile(tab.content, tab.path);
      if (!result) return;
      if (result.error) { showToast('保存失败', result.error, 'error'); return; }
      tab.path = result.path;
      tab.name = result.name;
      tab.modified = false;
      pythonRenderTabs();
      showToast('已保存', tab.name, 'success');
    } catch (e) { showToast('保存失败', String(e), 'error'); }
  }

  function setPythonRunningState(running) {
    pythonIsRunning = running;
    var runBtn = $('python-run-btn');
    var rerunBtn = $('python-rerun-btn');
    if (runBtn) {
      if (running) {
        runBtn.className = 'btn btn-danger btn-sm';
        runBtn.innerHTML = '<i class="fa-solid fa-stop"></i> 停止';
        runBtn.title = '停止运行';
      } else {
        runBtn.className = 'btn btn-primary btn-sm';
        runBtn.innerHTML = '<i class="fa-solid fa-play"></i> 运行';
        runBtn.title = '运行代码';
      }
    }
    if (rerunBtn) rerunBtn.style.display = running ? '' : 'none';
  }

  async function stopPythonCode() {
    try {
      if (API && API.pythonReplStop) await API.pythonReplStop();
    } catch (e) {
      // 忽略停止时的错误
    }
    setPythonRunningState(false);
    pythonTermWrite('\n[已停止]\n>>> ');
  }

  async function rerunPythonCode() {
    pythonTermWrite('[重新运行...]\n');
    await stopPythonCode();
    setPythonRunningState(true);
    pythonTermWrite('');
    await _runPythonCodeInternal();
  }

  async function runPythonCode() {
    if (pythonIsRunning) {
      await stopPythonCode();
      return;
    }
    setPythonRunningState(true);
    await _runPythonCodeInternal();
  }

  async function _runPythonCodeInternal() {
    if (pythonActiveTab < 0) { setPythonRunningState(false); return; }
    pythonUpdateActiveContent();
    var tab = pythonTabs[pythonActiveTab];
    var code = tab.content.trim();
    if (!code) { setPythonRunningState(false); showToast('提示', '请先输入 Python 代码', 'info'); return; }
    pythonTermWrite('[运行: ' + tab.name + ']\n');
    try {
      var result = await API.runPython(code);
      if (result.error) {
        pythonTermWrite(result.error + '\n');
      } else {
        if (result.stdout) pythonTermWrite(result.stdout + '\n');
        if (result.stderr) pythonTermWrite(result.stderr + '\n');
        if (result.exitCode !== 0) pythonTermWrite('进程退出码: ' + result.exitCode + '\n');
      }
    } catch (e) {
      pythonTermWrite('[错误] ' + String(e) + '\n');
    }
    setPythonRunningState(false);
    pythonTermWrite('>>> ');
  }

  var pythonTermHistory = [];
  var pythonTermHistoryIdx = -1;
  var pythonTermSavedInput = '';
  var pythonTermPromptPos = 0;

  function pythonTermWrite(text) {
    var ta = $('python-terminal-textarea');
    if (!ta) return;
    var selStart = ta.selectionStart;
    var selEnd = ta.selectionEnd;
    var before = ta.value.substring(0, pythonTermPromptPos);
    var after = ta.value.substring(pythonTermPromptPos);
    ta.value = before + text + after;
    pythonTermPromptPos += text.length;
    if (selStart !== selEnd && selEnd <= pythonTermPromptPos) {
      try { ta.setSelectionRange(selStart, selEnd); } catch(e) {}
    }
    ta.scrollTop = ta.scrollHeight;
  }

  function pythonTermWriteLine(text) {
    pythonTermWrite(text + '\n');
  }

  function pythonTermNewPrompt() {
    pythonTermWrite('>>> ');
  }

  var pythonTermBusy = false;

  function pythonTermSubmit() {
    var ta = $('python-terminal-textarea');
    if (!ta || !API || !API.pythonReplInput) return;
    if (pythonTermBusy) return;
    if (!pythonReplReady) {
      pythonTermWrite('\n[REPL 未就绪，正在重启...]\n');
      pythonStartRepl();
      pythonTermWrite('>>> ');
      return;
    }
    var content = ta.value;
    var after = content.substring(pythonTermPromptPos);
    var input = after.trim();
    if (!input) {
      pythonTermWrite('\n');
      pythonTermWrite('>>> ');
      return;
    }
    pythonTermHistory.push(input);
    if (pythonTermHistory.length > 100) pythonTermHistory.shift();
    pythonTermHistoryIdx = pythonTermHistory.length;
    pythonTermSavedInput = '';

    ta.value = ta.value.substring(0, pythonTermPromptPos) + input + '\n';
    pythonTermPromptPos = ta.value.length;
    pythonTermBusy = true;
    API.pythonReplInput(input).then(function(result) {
      pythonTermBusy = false;
      if (result && result.output) pythonTermWrite(result.output + '\n');
      if (result && result.error) pythonTermWrite(result.error + '\n');
      pythonTermWrite('>>> ');
    }).catch(function(e) {
      pythonTermBusy = false;
      pythonTermWrite(String(e) + '\n');
      pythonTermWrite('>>> ');
    });
  }

  function pythonTermGetCurrentInput() {
    var ta = $('python-terminal-textarea');
    if (!ta) return '';
    return ta.value.substring(pythonTermPromptPos);
  }

  async function pythonTermInterrupt() {
    pythonTermBusy = false;
    pythonTermWrite('^C\n');
    if (API && API.pythonReplInterrupt) {
      await API.pythonReplInterrupt();
    }
    pythonReplReady = false;
    pythonTermWrite('KeyboardInterrupt\n');
    pythonStartRepl();
  }

  function pythonTermSetCurrentInput(text) {
    var ta = $('python-terminal-textarea');
    if (!ta) return;
    ta.value = ta.value.substring(0, pythonTermPromptPos) + text;
    ta.scrollTop = ta.scrollHeight;
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }

  async function pythonStartRepl() {
    if (!API || !API.pythonReplStart) return;
    var ta = $('python-terminal-textarea');
    try {
      var result = await API.pythonReplStart();
      if (result && result.error) {
        pythonReplReady = false;
        if (ta) { ta.value = result.error + '\n'; pythonTermPromptPos = ta.value.length; }
      } else {
        pythonReplReady = true;
        if (ta) {
          ta.value = '';
          pythonTermPromptPos = 0;
          pythonTermWrite('Python 3.x 交互式命令行\n');
          pythonTermWrite('>>> ');
        }
      }
    } catch (e) {
      pythonReplReady = false;
      if (ta) { ta.value = '启动失败: ' + String(e) + '\n'; pythonTermPromptPos = ta.value.length; }
    }
  }

  function initHomeSplitter() {
    const splitter = $('home-splitter');
    const page = $('page-home');
    if (!splitter || !page) return;
    const workCard = page.querySelector('.work-tree-card');
    const resCard = page.querySelector('.resource-tree-card');
    if (!workCard || !resCard) return;
    var dragging = false;
    var splitRatio = 0.5;

    function applySplit() {
      workCard.style.flex = splitRatio.toFixed(4) + ' 1 0';
      resCard.style.flex = (1 - splitRatio).toFixed(4) + ' 1 0';
    }

    splitter.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      dragging = true;
      splitter.classList.add('dragging');
      document.body.style.userSelect = 'none';
      e.preventDefault();
    });

    document.addEventListener('mousemove', function (e) {
      if (!dragging) return;
      var minH = Math.max(20, Math.round(page.clientHeight * 0.05));
      var top = workCard.getBoundingClientRect().top;
      var resBottom = resCard.getBoundingClientRect().bottom;
      var stripH = splitter.offsetHeight || 12;
      var avail = (resBottom - top) - stripH;
      if (avail <= 0) return;
      var h = e.clientY - top;
      var maxH = avail - minH;
      if (h < minH) h = minH;
      if (h > maxH) h = maxH;
      splitRatio = h / avail;
      applySplit();
    });

    document.addEventListener('mouseup', function () {
      if (!dragging) return;
      dragging = false;
      splitter.classList.remove('dragging');
      document.body.style.userSelect = '';
    });

    splitter.addEventListener('dblclick', function () {
      splitRatio = 0.5;
      applySplit();
    });
  }

  async function init() {
    var _bootQuery = {};
    try { new URLSearchParams(location.search).forEach(function (v, k) { _bootQuery[k] = v; }); } catch (e) {}
    var _bootSkipSplash = _bootQuery.skipSplash === '1';
    var _bootDemoTransparent = _bootQuery.demoTransparent === '1';
    var _bootPage = _bootQuery.page || '';
    var _bootWindow3d = false;
    try { _bootWindow3d = localStorage.getItem('window3dEnabled') === 'true'; } catch (e) {}
    if (_bootDemoTransparent || _bootWindow3d) document.body.classList.add('demo-auto-3d');
    if (_bootSkipSplash) {
      var _spEl0 = document.getElementById('splash-screen');
      if (_spEl0) { _spEl0.style.display = 'none'; _spEl0.classList.add('fade-out'); }
      document.body.classList.remove('splash-active');
    }
    initBrowserHomeManage();
    initStartupTab();
    if (localStorage.getItem('skipAnim') === 'true') {
      document.body.classList.add('no-anim');
    }
    if (forceDeveloper) {
      var fdLog = document.querySelector('.sidebar-btn[data-page="log"]');
      if (fdLog) fdLog.style.display = '';
      var fdDevTab = document.getElementById('developer-tab');
      if (fdDevTab) fdDevTab.style.display = '';
      initLogCapture();
    }
    // 抢先注册 IPC 监听器，防止 did-finish-load 在 await 期间触发而丢失
    if (API && API.onLoadSavedBackground) {
      API.onLoadSavedBackground((bgInfo) => {
        if (bgInfo && bgInfo.url && bgInfo.type) {
          bgType = bgInfo.type;
          bgPath = bgInfo.url;
          localStorage.setItem('bgType', bgType);
          localStorage.setItem('bgPath', bgPath);
          applyBackground();
        }
      });
    }
    if (API && API.onOpenNewTab) {
    }
    if (API && API.onSubmitFile) {
      API.onSubmitFile(function(filePath) {
        if (!filePath) return;
        console.log('[App] Submit file received:', filePath);
        handleSubmitFromExplorer(filePath);
      });
    }
    if (API && API.onEditorSubmit) {
      API.onEditorSubmit(function(payload) {
        var filePath = payload && payload.path ? payload.path : payload;
        if (!filePath) return;
        Promise.resolve(handleSubmitFromExplorer(filePath)).then(function(r) {
          if (API.editorSubmitResult) API.editorSubmitResult(r || { ok: false, error: '未知错误' });
        }).catch(function(e) {
          if (API.editorSubmitResult) API.editorSubmitResult({ ok: false, error: (e && e.message) || String(e) });
        });
      });
    }
    if (API && API.onOpenImageFile) {
      API.onOpenImageFile(function(filePath) {
        if (!filePath) return;
        console.log('[App] Image file received:', filePath);
        openFileViewer(filePath);
      });
    }
    if (API && API.onOpenVideoFile) {
      API.onOpenVideoFile(function(filePath) {
        if (!filePath) return;
        console.log('[App] Video file received:', filePath);
        openVideoPlayer(filePath);
      });
    }
    if (API && API.onProtocolUrl) {
      API.onProtocolUrl(function(url) {
        console.log('[App] Protocol URL received:', url);
        if (/^anghaoyu16:\/\/dance\/?/i.test(url)) {
          if (API && API.startWindowDance) {
            API.startWindowDance().then(function() {
              showToast('彩蛋触发', '按下"Q"停止播放', 'info', 5000);
              function stopDance(e) {
                if (e.key === 'q' || e.key === 'Q') {
                  if (API && API.stopWindowDance) API.stopWindowDance();
                  document.removeEventListener('keydown', stopDance);
                  showToast('已停止播放', '', 'info', 5000);
                }
              }
              document.addEventListener('keydown', stopDance);
            });
          }
          return;
        }
        if (/^anghaoyu16:\/\/windows\/?/i.test(url)) {
          if (API && API.startWindowBounce) {
            API.startWindowBounce().then(function() {
              showToast('彩蛋触发', '按下"Q"停止', 'info', 5000);
              function stopBounce(e) {
                if (e.key === 'q' || e.key === 'Q') {
                  if (API && API.stopWindowBounce) API.stopWindowBounce();
                  document.removeEventListener('keydown', stopBounce);
                  showToast('动画已停止', '', 'info', 5000);
                }
              }
              document.addEventListener('keydown', stopBounce);
            });
          }
          return;
        }
        if (/^anghaoyu16:\/\/games\/?/i.test(url)) {
          switchPage('games');
          showToast('小游戏', '已跳转到小游戏标签页', 'info', 5000);
          return;
        }
        showToast('协议唤醒', '收到协议链接: ' + url, 'info', 5000);
      });
    }
    if (API && API.onBounceStoppedByKey) {
      API.onBounceStoppedByKey(function() {
        showToast('动画已停止', '', 'info', 5000);
      });
    }
    // 外部链接启动：跳过主页和启动动画，直接进入浏览器
    var _pendingExternalUrl = null;
    if (window.electronAPI && window.electronAPI.getPendingExternalUrl) {
      _pendingExternalUrl = await window.electronAPI.getPendingExternalUrl();
    }
    if (_pendingExternalUrl) {
      console.log('[Init] 外部链接启动, 跳过主页, URL:', _pendingExternalUrl);
      // 隐藏启动画面
      var splashEl2 = document.getElementById('splash-screen');
      if (splashEl2) { splashEl2.style.display = 'none'; splashEl2.classList.add('fade-out'); }
      document.body.classList.remove('splash-active');
      if (API && API.setEscHideEnabled) API.setEscHideEnabled(true);
      // 直接创建标签页 → newTab 内部调用 switchPage('browser')，同时更新页面和侧边栏
      newTab(_pendingExternalUrl);
    }
    // 图片文件启动：在隐藏的"文件查看器"标签页中打开
    var _pendingImageFile = null;
    if (window.electronAPI && window.electronAPI.getPendingImageFile) {
      _pendingImageFile = await window.electronAPI.getPendingImageFile();
    }
    if (_pendingImageFile) {
      var splashElFile = document.getElementById('splash-screen');
      if (splashElFile) { splashElFile.style.display = 'none'; splashElFile.classList.add('fade-out'); }
      document.body.classList.remove('splash-active');
      if (API && API.setEscHideEnabled) API.setEscHideEnabled(true);
      if (/(mp4|webm|mkv|mov|avi|wmv|flv|m4v|3gp|ogv)$/i.test(_pendingImageFile)) {
        console.log('[Init] 视频文件启动, 打开视频播放器:', _pendingImageFile);
        openVideoPlayer(_pendingImageFile);
      } else {
        console.log('[Init] 图片文件启动, 打开文件查看器:', _pendingImageFile);
        openFileViewer(_pendingImageFile);
      }
    }
    // 右键菜单「提交作业」启动：读取待提交文件并弹出目标文件夹选择框
    var _pendingSubmitFile = null;
    if (window.electronAPI && window.electronAPI.getPendingSubmitFile) {
      try { _pendingSubmitFile = await window.electronAPI.getPendingSubmitFile(); } catch (e) {}
      if (_pendingSubmitFile && window.electronAPI.clearPendingSubmitFile) { try { window.electronAPI.clearPendingSubmitFile(); } catch (e) {} }
    }
    if (_pendingSubmitFile) {
      var splashElSub = document.getElementById('splash-screen');
      if (splashElSub) { splashElSub.style.display = 'none'; splashElSub.classList.add('fade-out'); }
      document.body.classList.remove('splash-active');
      if (API && API.setEscHideEnabled) API.setEscHideEnabled(true);
      setTimeout(function () { handleSubmitFromExplorer(_pendingSubmitFile); }, 300);
    }
    _networkDeferred = !!_pendingExternalUrl;
    // 每次启动默认选项卡（外部协议/文件启动时不切）
    var startupTabAtLaunch = localStorage.getItem('startupTab') || 'home';
    if (_bootPage) startupTabAtLaunch = _bootPage;
    if (startupTabAtLaunch !== 'home' && !_pendingExternalUrl && !_pendingImageFile && !_pendingSubmitFile) {
      switchPage(startupTabAtLaunch);
    }
    // 启动动画
    var splashEl = $('splash-screen');
    var splashRingFg = $('splash-ring-fg');
    var splashProgress = 0;
    var splashDone = false;
    var splashStartTime = performance.now();
    var splashMinDuration = 300;
    var splashVideoMode = false;
    if (_bootSkipSplash) {
      splashDone = true;
      splashMinDuration = 0;
      if (splashEl) { splashEl.style.display = 'none'; splashEl.classList.add('fade-out'); }
      document.body.classList.remove('splash-active');
      if (!_bootDemoTransparent && API && API.setEscHideEnabled) { try { API.setEscHideEnabled(true); } catch (e) {} }
    }
    if (splashEl && document.body.classList.contains('dark')) splashEl.style.setProperty('--splash-bg', '#16181c');
    console.log('[Splash] init, el:', !!splashEl, 'ring:', !!splashRingFg, 'dark:', document.body.classList.contains('dark'), 'splashType:', splashType);
    if (!_bootSkipSplash && API && API.setEscHideEnabled) API.setEscHideEnabled(false);
    var customSrc = null;
    var customType = null;
    if (_bootSkipSplash) splashType = 'default';
    if (splashType === 'bg') {
      if ((bgType === 'video' || bgType === 'image') && bgPath) {
        customSrc = bgPath;
        customType = bgType;
        splashMinDuration = 1000;
      }
    } else if (splashType !== 'default' && splashPath) {
      customSrc = splashPath;
      customType = splashType;
      if (splashType === 'video') splashVideoMode = true;
    }
    if (customSrc && customType) {
      var isBgMode = (splashType === 'bg');
      if (customType === 'video') {
        var splashVideo = $('splash-video');
        if (!isBgMode) {
          if (splashRingFg) splashRingFg.style.display = 'none';
          var splashLogoEl = splashEl.querySelector('.splash-logo');
          if (splashLogoEl) splashLogoEl.style.display = 'none';
        }
        if (splashVideo) {
          splashVideo.volume = splashVolume / 100;
          splashVideo.src = customSrc;
          splashVideo.style.display = 'block';
          splashVideo.onloadeddata = function() {
            var dur = splashVideo.duration;
            if (dur > 15) { splashVideo.currentTime = 0; console.log('[Splash] 视频超15秒, 从头播放'); }
            splashVideo.play().catch(function() {});
          };
          splashVideo.onended = function() {
            if (!splashDone) { finishSplash(); }
          };
          $('splash-skip-btn').style.display = '';
        }
      } else if (customType === 'image') {
        var splashImg = $('splash-image');
        if (!isBgMode) {
          if (splashRingFg) splashRingFg.style.display = 'none';
          var splashLogoEl2 = splashEl.querySelector('.splash-logo');
          if (splashLogoEl2) splashLogoEl2.style.display = 'none';
        }
        if (splashImg) {
          splashImg.src = customSrc;
          splashImg.style.display = 'block';
        }
      }
    }
    function hideSplash() {
      var splashVideo = $('splash-video');
      var splashImg = $('splash-image');
      if (splashVideo) { splashVideo.pause(); splashVideo.removeAttribute('src'); splashVideo.load(); splashVideo.style.display = 'none'; }
      if (splashImg) { splashImg.removeAttribute('src'); splashImg.style.display = 'none'; }
      splashDone = true;
      var splashEl = $('splash-screen');
      if (splashEl) splashEl.classList.add('fade-out');
      document.body.classList.remove('splash-active');
      if (API && API.setEscHideEnabled) API.setEscHideEnabled(true);
      setTimeout(function() {
        if (splashEl) splashEl.style.display = 'none';
      }, 150);
    }
    function updateRing(pct) {
      if (!splashRingFg) return;
      var total = Math.round(2 * Math.PI * 88);
      splashRingFg.setAttribute('stroke-dasharray', total);
      splashRingFg.setAttribute('stroke-dashoffset', Math.round(total * (1 - Math.min(pct, 100) / 100)));
    }
    var firstPhaseDone = false;
    updateRing(0);
    console.log('[Splash] 动画开始, updateRing(0) 已调用');
    var animTick = 0;
    var animRunning = true;
    var splashFinishing = false;
    var splashTargetProgress = 0;
    var splashOnDone = null;
    var lastPhaseTwoTick = 0;
    var phaseTwoStartTime = 0;
    // 5秒超时兜底：被"无法连接服务器"阻塞时自动渐隐（视频模式16秒）
    var splashTimeoutDuration = splashVideoMode ? 16000 : 1250;
    var splashTimeout = setTimeout(function() {
      if (splashDone) return;
      console.log('[Splash] 超时，自动渐隐');
      splashTargetProgress = 100;
      splashFinishing = true;
      splashOnDone = function() { hideSplash(); };
    }, splashTimeoutDuration);
    function animFrame() {
      if (!animRunning) return;
      if (splashDone) { animRunning = false; return; }
      animTick++;
      if (splashFinishing) {
        var diff = splashTargetProgress - splashProgress;
        if (diff < 0.3) {
          splashProgress = splashTargetProgress;
          updateRing(splashProgress);
          if (splashTargetProgress >= 100) {
            splashDone = true;
            animRunning = false;
            console.log('[Splash] 进度100%, 渐隐');
            if (splashOnDone) splashOnDone();
          } else {
            splashFinishing = false;
          }
          return;
        }
        splashProgress += diff * 0.2;
        if (animTick === 1 || animTick % 15 === 0) console.log('[Splash] finish anim tick', animTick, 'progress:', Math.round(splashProgress));
        updateRing(splashProgress);
        requestAnimationFrame(animFrame);
        return;
      }
      var elapsed = performance.now() - splashStartTime;
      if (elapsed <= 125) {
        splashProgress = (elapsed / 125) * 50;
      } else if (!firstPhaseDone) {
        firstPhaseDone = true;
        splashProgress = 50;
        phaseTwoStartTime = performance.now();
      } else {
        // 50%后每0.125秒平滑增加5%
        var phaseTwoElapsed = performance.now() - phaseTwoStartTime;
        var fullSteps = Math.floor(phaseTwoElapsed / 125);
        var stepFraction = (phaseTwoElapsed % 125) / 125;
        splashProgress = Math.min(50 + fullSteps * 5 + stepFraction * 5, 95);
      }
      if (animTick === 1 || animTick % 60 === 0) console.log('[Splash] tick', animTick, 'progress:', Math.round(splashProgress));
      updateRing(splashProgress);
      requestAnimationFrame(animFrame);
    }
    requestAnimationFrame(animFrame);
    function finishSplash() {
      clearTimeout(splashTimeout);
      console.log('[Splash] finishSplash 调用, elapsed:', Math.round(performance.now() - splashStartTime), 'ms, current=', Math.round(splashProgress));
      var elapsed = performance.now() - splashStartTime;
      var minRemaining = Math.max(0, splashMinDuration - elapsed);
      splashTargetProgress = 100;
      splashFinishing = true;
      splashOnDone = function() {
        hideSplash();
      };
      if (minRemaining > 50) {
        console.log('[Splash] 还需等待', minRemaining, 'ms才满最小展示时长');
        var origOnDone = splashOnDone;
        splashOnDone = function() { setTimeout(origOnDone, minRemaining); };
      }
    }

    // 标题栏按钮提前注册，确保启动时即可点击
    if (API) {
      function skipSplashNow() {
        if (splashDone) return;
        splashDone = true;
        animRunning = false;
        clearTimeout(splashTimeout);
        updateRing(100);
        hideSplash();
      }
      $('btn-minimize').addEventListener('click', () => { skipSplashNow(); API.minimize(); });
      $('btn-maximize').addEventListener('click', () => API.maximize());
      $('btn-close').addEventListener('click', () => { skipSplashNow(); API.close(); });
      API.onWindowHiding(() => skipSplashNow());
      $('splash-skip-btn').addEventListener('click', () => skipSplashNow());
      document.addEventListener('keydown', function splashEscHandler(e) {
        if (e.key === 'Escape' && !splashDone) { skipSplashNow(); }
      });

      let isPinned = false;
      const pinBtn = $('btn-pin');
      pinBtn.addEventListener('click', () => {
        isPinned = !isPinned;
        if (isPinned) {
          pinBtn.style.background = 'var(--hover-bg)';
          pinBtn.style.color = 'var(--theme)';
          pinBtn.title = '取消固定';
          showToast('窗口置顶已开启', '', 'info', 3000);
        } else {
          pinBtn.style.background = '';
          pinBtn.style.color = '';
          pinBtn.title = '固定到最顶端';
          showToast('窗口置顶已关闭', '', 'info', 3000);
        }
        API.setAlwaysOnTop(isPinned);
      });

      if (API.onPinStateChanged) {
        API.onPinStateChanged((pinned) => {
          isPinned = !!pinned;
          if (isPinned) {
            pinBtn.style.background = 'var(--hover-bg)';
            pinBtn.style.color = 'var(--theme)';
            pinBtn.title = '取消固定';
            showToast('窗口置顶已开启', '', 'info', 3000);
          } else {
            pinBtn.style.background = '';
            pinBtn.style.color = '';
            pinBtn.title = '固定到最顶端';
            showToast('窗口置顶已关闭', '', 'info', 3000);
          }
        });
      }

      if (API.onBlockedProtocol) {
        API.onBlockedProtocol((url, protocol) => {
          showToast('链接已拦截', protocol + ':// 协议无法打开', 'warning', 4000);
        });
      }
    }

    // 侧边栏按钮提前注册，确保启动时即可点击
    qsa('.sidebar-btn').forEach(btn => {
      btn.addEventListener('click', () => navigateTo(btn.dataset.page));
      btn.addEventListener('mouseenter', () => {
        const ic = btn.querySelector('i');
        if (ic) {
          ic.classList.remove('sidebar-ic-anim');
          requestAnimationFrame(() => {
            void ic.offsetWidth;
            ic.classList.add('sidebar-ic-anim');
            ic.addEventListener('animationend', function h(e) {
              if (e.animationName !== 'sidebarIconSpin720') return;
              ic.removeEventListener('animationend', h);
              ic.classList.remove('sidebar-ic-anim');
            });
          });
        }
      });
    });

    // 桌面分身控制面板：监听服务状态并初始化按钮（不再使用旧截图帧渲染）
    initRdpPanel();
    initHomeSplitter();
    var rdpConnectBtn = $('rdp-connect-btn');
    var logoffBtn = $('rdp-logoff-btn');
    if (rdpConnectBtn) rdpConnectBtn.onclick = function () { if (API && API.startChildSession) API.startChildSession(); };
    if (logoffBtn) logoffBtn.onclick = function () { if (API && API.logoffChildSession) API.logoffChildSession(); updateRdpUI; };

    // 主动拉取背景信息作为兜底，防止 did-finish-load 事件竞态丢失
    if (API && API.getBackgroundInfo) {
      API.getBackgroundInfo().then(bgInfo => {
        if (bgInfo && bgInfo.url && bgInfo.type && !bgPath) {
          bgType = bgInfo.type;
          bgPath = bgInfo.url;
          localStorage.setItem('bgType', bgType);
          localStorage.setItem('bgPath', bgPath);
          applyBackground();
        }
      }).catch(() => {});
    }

    if (API && API.getFontInfo) {
      API.getFontInfo().then(fontInfo => {
        if (fontInfo && fontInfo.filePath && !customFontPath) {
          customFontPath = fontInfo.url || fontInfo.filePath;
          customFontFamily = fontInfo.family || '';
          localStorage.setItem('customFontPath', customFontPath);
          localStorage.setItem('customFontFamily', customFontFamily);
          applyFont();
        }
      }).catch(() => {});
    }
    applyFont();

    if (API && API.onDownloadComplete) {
      API.onDownloadComplete((filePath) => {
        showToast('下载完成', '文件已保存到: ' + filePath, 'success', 5000);
      });
    }
    if (API && API.onDownloadError) {
      API.onDownloadError((errMsg) => {
        showToast('下载失败', errMsg, 'error', 5000, true);
      });
    }
    if (API && API.onDownloadCanceled) {
      API.onDownloadCanceled((fileName) => {
        activeDownloadCount--;
        activeDownloadNames = activeDownloadNames.filter(n => n !== fileName);
        delete downloadProgress[fileName];
        updateDownloadBadge();
        renderDownloadList();
      });
    }
    if (API && API.onUpdateProgress) {
      API.onUpdateProgress((percent) => {
        const name = activeDownloadNames.find(n => n.startsWith('更新 '));
        if (name) { downloadProgress[name] = percent; renderDownloadList(); }
      });
    }
    if (API && API.onFileDownloadProgress) {
      API.onFileDownloadProgress((percent, fileName) => {
        downloadProgress[fileName] = percent;
        if (currentPage !== 'downloads' && percent <= 1) switchPage('downloads');
        renderDownloadList();
      });
    }
    if (API && API.onUpdateDownloaded) {
      API.onUpdateDownloaded((installerPath) => {
        updateInstallerPath = installerPath;
        updateDownloading = false;
        activeDownloadCount--;
        activeDownloadNames = activeDownloadNames.filter(n => !n.startsWith('更新 '));
        updateDownloadBadge();
        renderDownloadList();
        $('update-reload-btn').style.display = 'flex';
        if (updateCheckManual) {
          updateCheckManual = false;
          showToast('新版本已就绪', '重新加载完成更新', 'success', 0, false, { text: '立即更新', callback: () => { if (updateInstallerPath && API && API.installUpdate) API.installUpdate(updateInstallerPath); } });
        }
      });
    }
    if (API && API.onUpdateDownloadError) {
      API.onUpdateDownloadError((errMsg) => {
        updateDownloading = false;
        activeDownloadCount--;
        activeDownloadNames = activeDownloadNames.filter(n => !n.startsWith('更新 '));
        updateDownloadBadge();
        renderDownloadList();
        showToast('更新下载失败', errMsg, 'error', 5000, true);
      });
    }

    ensureDownloadCancelHandler();
    ensureDownloadCompletedHandler();

    if (!_networkDeferred) {
      setNetworkOverlayMode('checking');
      $('network-overlay')._shouldShow = true;
      updateNetworkOverlayVisibility();
      updateNetworkSelector();
      startNetworkMonitor();
      startResourcePolling();
    }

    $('dark-mode-toggle').addEventListener('change', () => {
      darkMode = $('dark-mode-toggle').checked;
      localStorage.setItem('darkMode', darkMode);
      applyTheme();
      renderAppearancePage();
      if (API && API.setDarkMode) API.setDarkMode(darkMode);
    });

    if (API && API.onDarkModeChanged) {
      API.onDarkModeChanged(function(v) {
        if (darkMode !== v) {
          darkMode = v;
          localStorage.setItem('darkMode', v);
          applyTheme();
          renderAppearancePage();
          var dt = $('dark-mode-toggle');
          if (dt) dt.checked = v;
        }
      });
      if (API.setDarkMode) API.setDarkMode(darkMode);
    }

    applyTheme();
    applyFont();
    applyBackground();
    applySidebarVisibility();
    var logCopyBtn = $('log-copy-btn');
    var logClearBtn = $('log-clear-btn');
    if (logCopyBtn) {
      logCopyBtn.addEventListener('click', function() {
        var logEl = $('log-output');
        if (logEl) {
          var text = logEl.innerText;
          navigator.clipboard.writeText(text).then(function() {
            showToast('已复制', '日志已复制到剪贴板', 'success', 2000);
          }).catch(function() {
            showToast('复制失败', '', 'error', 2000);
          });
        }
      });
    }
    if (logClearBtn) {
      logClearBtn.addEventListener('click', function() {
        var logEl = $('log-output');
        if (logEl) logEl.innerHTML = '<div class="log-line" style="color:var(--text-secondary);">日志已清空</div>';
      });
    }
    var cmdInput = $('log-cmd-input');
    var cmdBtn = $('log-cmd-btn');
    if (cmdInput && cmdBtn) {
      function execCmd() {
        var code = cmdInput.value.trim();
        if (!code) return;
        var logEl = $('log-output');
        var time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
        var cmdLine = '<div class="log-line"><span class="log-time">' + time + '</span> <span class="log-level" style="color:#3b82f6;">[CMD]</span> &gt; ' + escapeHtml(code) + '</div>';
        if (logEl) logEl.innerHTML += cmdLine;
        try {
          var result = eval(code);
          var resultStr = '';
          if (result === undefined) {
            resultStr = 'undefined';
          } else if (typeof result === 'object') {
            try { resultStr = JSON.stringify(result, null, 2); } catch(e) { resultStr = String(result); }
          } else {
            resultStr = String(result);
          }
          var resultLine = '<div class="log-line"><span class="log-time">' + time + '</span> <span class="log-level" style="color:#10b981;">[RES]</span> ' + escapeHtml(resultStr) + '</div>';
          if (logEl) { logEl.innerHTML += resultLine; logEl.scrollTop = logEl.scrollHeight; }
        } catch (e) {
          var errLine = '<div class="log-line"><span class="log-time">' + time + '</span> <span class="log-level" style="color:#e74c3c;">[ERR]</span> ' + escapeHtml(String(e)) + '</div>';
          if (logEl) { logEl.innerHTML += errLine; logEl.scrollTop = logEl.scrollHeight; }
        }
        cmdInput.value = '';
      }
      cmdBtn.addEventListener('click', execCmd);
      cmdInput.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey) { e.preventDefault(); execCmd(); }
        if (e.key === 'Enter' && e.ctrlKey) {
          e.preventDefault();
          var s = this.selectionStart, v = this.value;
          this.value = v.substring(0, s) + '\n' + v.substring(this.selectionEnd);
          this.selectionStart = this.selectionEnd = s + 1;
          this.style.height = 'auto';
          this.style.height = Math.min(this.scrollHeight, 200) + 'px';
        }
      });
      cmdInput.addEventListener('input', function() {
        this.style.height = 'auto';
        this.style.height = Math.min(this.scrollHeight, 200) + 'px';
      });
    }

    var cachedUser = localStorage.getItem('cachedUserInfo');
    if (cachedUser && token) {
      try {
        var cu = JSON.parse(cachedUser);
        userInfo = cu;
        nickname = cu.nickname || cu.username || localStorage.getItem('nickname') || '';
        avatar = cu._cachedAvatar || cu.avatar || localStorage.getItem('avatar') || '';
        if (API && API.setDeveloper) API.setDeveloper(!!cu.is_developer || forceDeveloper);
        if (cu.is_developer || forceDeveloper) {
          var logBtnEarly = document.querySelector('.sidebar-btn[data-page="log"]');
          if (logBtnEarly) logBtnEarly.style.display = '';
          var devTabEarly = document.getElementById('developer-tab');
          if (devTabEarly) devTabEarly.style.display = '';
        }
        updateAvatarUI();
        console.log('[App] 初始化时从本地缓存恢复用户信息');
      } catch (e) {}
    }

    $('avatar-btn').addEventListener('click', toggleAvatarPopup);
    $('popup-profile').addEventListener('click', showProfileModal);
    $('popup-logout').addEventListener('click', logout);
    document.addEventListener('click', (e) => {
      if (!$('avatar-popup').contains(e.target) && e.target !== $('avatar-btn')) {
        closeAvatarPopup();
      }
    });

    initBackend().then(function() {
      if (!_networkDeferred && !activeBackend) {
        $('network-overlay')._shouldShow = true;
        updateNetworkOverlayVisibility();
      }
      refreshBackendList();
    });
    if (!splashVideoMode) finishSplash();

    // Python 页面按钮
    var pythonOpenBtn = $('python-open-btn');
    var pythonSaveBtn = $('python-save-btn');
    var pythonSaveAsBtn = $('python-saveas-btn');
    var pythonRunBtn = $('python-run-btn');
    var pythonClearBtn = $('python-clear-btn');
    if (pythonOpenBtn) pythonOpenBtn.addEventListener('click', pythonOpenFile);
    if (pythonSaveBtn) pythonSaveBtn.addEventListener('click', pythonSaveFile);
    if (pythonSaveAsBtn) pythonSaveAsBtn.addEventListener('click', pythonSaveFileAs);
    if (pythonRunBtn) pythonRunBtn.addEventListener('click', runPythonCode);
    var pythonRerunBtn = $('python-rerun-btn');
    if (pythonRerunBtn) pythonRerunBtn.addEventListener('click', rerunPythonCode);
    if (pythonClearBtn) pythonClearBtn.addEventListener('click', function() {
      var ta = $('python-terminal-textarea');
      if (ta) { ta.value = ''; pythonTermPromptPos = 0; pythonTermWrite('>>> '); }
    });
    var pythonStopBtn = $('python-stop-btn');
    if (pythonStopBtn) pythonStopBtn.addEventListener('click', async function() {
      if (API && API.pythonReplStop) await API.pythonReplStop();
      pythonReplReady = false;
      pythonTermWriteLine('[已停止 — 正在重启...]');
      setPythonRunningState(false);
      setTimeout(function() { pythonStartRepl(); }, 300);
    });

    // 编辑器内容变更时标记为已修改
    var pythonEditor = $('python-editor');
    var pythonLineNums = $('python-line-numbers');
    if (pythonEditor) {
      pythonEditor.addEventListener('input', function() {
        if (_pythonSwitching) return;
        if (pythonActiveTab >= 0 && pythonActiveTab < pythonTabs.length) {
          pythonTabs[pythonActiveTab].modified = true;
          pythonRenderTabs();
        }
        pythonUpdateLineNumbers();
      });
      pythonEditor.addEventListener('scroll', function() {
        if (pythonLineNums) pythonLineNums.scrollTop = pythonEditor.scrollTop;
      });
      // 键盘快捷键
      pythonEditor.addEventListener('keydown', function(e) {
        if (e.ctrlKey && e.key === 's') {
          e.preventDefault();
          pythonSaveFile();
        } else if (e.ctrlKey && e.key === 'z') {
          e.preventDefault();
          document.execCommand('undo');
        } else if (e.ctrlKey && e.key === 'y') {
          e.preventDefault();
          document.execCommand('redo');
        }
      });
      pythonUpdateLineNumbers();
    }

    function pythonUpdateLineNumbers() {
      if (!pythonEditor || !pythonLineNums) return;
      var lines = pythonEditor.value.split('\n');
      var html = '';
      for (var i = 1; i <= lines.length; i++) {
        html += i + '\n';
      }
      pythonLineNums.textContent = html;
    }

    // 终端 textarea 交互
    var pythonTermTa = $('python-terminal-textarea');
    if (pythonTermTa) {
      pythonTermTa.addEventListener('keydown', function(e) {
        if (e.ctrlKey && e.key === 'c') {
          e.preventDefault();
          pythonTermInterrupt();
          return;
        }
        if (e.ctrlKey && e.key === 'd') {
          e.preventDefault();
          var curInput = pythonTermGetCurrentInput();
          if (curInput === '') {
            pythonTermInterrupt();
          } else {
            pythonTermSetCurrentInput('');
          }
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          pythonTermSubmit();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (pythonTermHistory.length > 0) {
            if (pythonTermHistoryIdx === pythonTermHistory.length) {
              pythonTermSavedInput = pythonTermGetCurrentInput();
            }
            if (pythonTermHistoryIdx > 0) {
              pythonTermHistoryIdx--;
              pythonTermSetCurrentInput(pythonTermHistory[pythonTermHistoryIdx]);
            }
          }
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (pythonTermHistoryIdx >= 0 && pythonTermHistoryIdx < pythonTermHistory.length - 1) {
            pythonTermHistoryIdx++;
            pythonTermSetCurrentInput(pythonTermHistory[pythonTermHistoryIdx]);
          } else if (pythonTermHistoryIdx === pythonTermHistory.length - 1 && pythonTermHistory.length > 0) {
            pythonTermHistoryIdx = pythonTermHistory.length;
            pythonTermSetCurrentInput(pythonTermSavedInput || '');
            pythonTermSavedInput = '';
          }
        } else if (e.key === 'ArrowLeft') {
          if (this.selectionStart === pythonTermPromptPos && this.selectionEnd === pythonTermPromptPos) {
            e.preventDefault();
          }
        } else if (e.key === 'Backspace' || e.key === 'Delete') {
          if (this.selectionStart <= pythonTermPromptPos && this.selectionEnd <= pythonTermPromptPos) {
            e.preventDefault();
          }
        } else if (e.key === 'Home') {
          e.preventDefault();
          this.selectionStart = this.selectionEnd = pythonTermPromptPos;
        } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          if (this.selectionStart < pythonTermPromptPos) {
            this.selectionStart = this.selectionEnd = this.value.length;
          }
        }
      });
      pythonTermTa.addEventListener('click', function() {
        if (this.selectionStart === this.selectionEnd && this.selectionStart < pythonTermPromptPos) {
          this.selectionStart = this.selectionEnd = this.value.length;
        }
      });
    }

    // Python 分割条拖拽
    var resizeHandle = $('python-resize-handle');
    if (resizeHandle) {
      var startY, startHeight, editorPanel;
      resizeHandle.addEventListener('mousedown', function(e) {
        e.preventDefault();
        startY = e.clientY;
        editorPanel = $('python-editor-panel');
        if (!editorPanel) return;
        startHeight = editorPanel.offsetHeight;
        resizeHandle.classList.add('active');
        document.addEventListener('mousemove', onResizeMove);
        document.addEventListener('mouseup', onResizeUp);
      });
      function onResizeMove(e) {
        var diff = e.clientY - startY;
        var newHeight = startHeight + diff;
        var container = document.querySelector('.python-container');
        if (!container || !editorPanel) return;
        var maxH = container.offsetHeight - 100;
        if (newHeight < 80) newHeight = 80;
        if (newHeight > maxH) newHeight = maxH;
        editorPanel.style.height = newHeight + 'px';
      }
      function onResizeUp() {
        resizeHandle.classList.remove('active');
        document.removeEventListener('mousemove', onResizeMove);
        document.removeEventListener('mouseup', onResizeUp);
      }
    }

    $('titlebar-text').textContent = appTitle;
    document.title = appTitle;

    // 启动时自动检测更新（仅局域网或127.0.0.1，静默模式）
    if (activeBackend && isLanIP(activeBackend)) {
      setTimeout(() => checkForUpdate(true), 2000);
    }

    if (API && API.getAppVersion) {
      API.getAppVersion().then(v => {
        if (v) { appVersion = v; updateVersionDisplay(); }
      }).catch(() => {});
    } else {
      updateVersionDisplay();
    }

    $('auto-start-toggle').checked = autoStart;
    if (API && API.getSubmitContextMenu) { API.getSubmitContextMenu().then(function(r) { var el = $('submit-context-menu-toggle'); if (el) el.checked = !!(r && r.enabled); }).catch(function() {}); }
    if (API && API.getFullscreenStart) {
      API.getFullscreenStart().then(function(v) {
        fullscreenStart = !!v;
        $('fullscreen-start-toggle').checked = fullscreenStart;
        if (fullscreenStart) {
          maximizeStart = false;
          var mxEl0 = $('maximize-start-toggle');
          if (mxEl0) mxEl0.checked = false;
          if (API.setMaximizeStart) API.setMaximizeStart(false);
          if (typeof toggleBigScreen === 'function') toggleBigScreen();
        }
      });
    } else {
      fullscreenStart = localStorage.getItem('fullscreenStart') === 'true';
      $('fullscreen-start-toggle').checked = fullscreenStart;
      if (fullscreenStart && typeof toggleBigScreen === 'function') toggleBigScreen();
    }
    if (API && API.getMaximizeStart) {
      API.getMaximizeStart().then(function(v) {
        maximizeStart = !!v && !fullscreenStart;
        if (v && fullscreenStart && API.setMaximizeStart) API.setMaximizeStart(false);
        var mxEl = $('maximize-start-toggle');
        if (mxEl) mxEl.checked = maximizeStart;
      }).catch(function () {});
    } else {
      maximizeStart = localStorage.getItem('maximizeStart') === 'true' && !fullscreenStart;
      var mxEl2 = $('maximize-start-toggle');
      if (mxEl2) mxEl2.checked = maximizeStart;
    }

    $('btn-back').addEventListener('click', () => {
      if (currentPage === 'xxt') {
        const wv = getXxtWebview();
        if (wv && wv.canGoBack()) wv.goBack();
      } else {
        goBack();
      }
    });
    $('btn-forward').addEventListener('click', () => {
      if (currentPage === 'xxt') {
        const wv = getXxtWebview();
        if (wv && wv.canGoForward()) wv.goForward();
      } else {
        goForward();
      }
    });

    const weatherBtnEl = $('weather-btn');
    weatherBtnEl.addEventListener('click', () => {
      weatherCache = null;
      loadWeather();
      showToast('天气', '正在刷新天气数据...', 'info', 2000);
    });
    let weatherPop = null;
    let weatherHideTimer = null;
    function repositionWeatherPop() {
      if (!weatherPop || !weatherPop.parentNode || weatherPop.style.display === 'none') return;
      const rr = weatherBtnEl.getBoundingClientRect();
      weatherPop.style.top = (rr.bottom + 6) + 'px';
      const pw = weatherPop.offsetWidth;
      weatherPop.style.left = Math.max(8, Math.min(rr.left + rr.width / 2 - pw / 2, window.innerWidth - pw - 8)) + 'px';
    }
    function showWeatherPop() {
      if (!weatherCache || !weatherCache.fc) return;
      if (weatherHideTimer) { clearTimeout(weatherHideTimer); weatherHideTimer = null; }
      if (weatherPop && weatherPop.parentNode) {
        weatherPop.style.display = '';
        weatherPop.classList.remove('hiding', 'show');
        void weatherPop.offsetWidth;
        weatherPop.classList.add('show');
        renderWeatherChart();
        return;
      }
      weatherPop = document.createElement('div');
      weatherPop.className = 'weather-pop';
      weatherPop.innerHTML = '<div class="wp-head">' + (weatherCache.place ? weatherCache.place + ' · 天气预报' : '天气预报') + '</div>' + weatherCache.fc;
      document.body.appendChild(weatherPop);
      repositionWeatherPop();
      void weatherPop.offsetWidth;
      weatherPop.classList.add('show');
      renderWeatherChart();
      window.removeEventListener('resize', repositionWeatherPop);
      window.addEventListener('resize', () => { repositionWeatherPop(); renderWeatherChart(); });
      weatherPop.addEventListener('mouseenter', () => {
        if (weatherHideTimer) { clearTimeout(weatherHideTimer); weatherHideTimer = null; }
      });
      weatherPop.addEventListener('mouseleave', () => hideWeatherPop(200));
      weatherPop.addEventListener('click', (e) => {
        const nav = e.target.closest('.wp-nav');
        const btn = e.target.closest('.wp-day-btn');
        if (!nav && !btn) return;
        const btns = weatherPop.querySelectorAll('.wp-day-btn');
        const n = btns.length;
        if (!n) return;
        let cur = 0;
        btns.forEach((b, i) => { if (b.classList.contains('active')) cur = i; });
        let step = 0;
        if (nav) step = nav.classList.contains('prev') ? -1 : 1;
        else if (btn) step = parseInt(btn.dataset.d, 10) - cur;
        const next = (cur + step + n) % n;
        btns.forEach((b, i) => b.classList.toggle('active', i === next));
        slideWeatherChart(next);
      });
    }
    function slideWeatherChart(idx, root) {
      const sc = root || weatherPop;
      if (!sc) return;
      const vp = sc.querySelector('.wp-chart-viewport');
      if (!vp) return;
      const track = vp.querySelector('.wp-track');
      if (!track) return;
      track.style.transform = 'translateX(-' + (idx * vp.clientWidth) + 'px)';
      track.style.transition = 'transform .6s cubic-bezier(.25,.8,.25,1)';
      const htr = sc.querySelector('.wp-hours-track');
      if (htr) {
        htr.style.transform = 'translateX(-' + (idx * vp.clientWidth) + 'px)';
        htr.style.transition = 'transform .6s cubic-bezier(.25,.8,.25,1)';
      }
    }
    function renderWeatherChart(root) {
      if (typeof Chart === 'undefined') return;
      const sc = root || weatherPop;
      if (!sc) return;
      const vp = sc.querySelector('.wp-chart-viewport');
      if (!vp) return;
      const panes = vp.querySelectorAll('.wp-pane');
      if (!panes.length) return;
      const pages = weatherCache.hourly;
      if (!pages || !pages.length) return;
      const theme = getComputedStyle(document.documentElement).getPropertyValue('--theme').trim() || '#3b82f6';
      const txtColor = getComputedStyle(document.documentElement).getPropertyValue('--text').trim() || '#e8e8e8';
      let allVals = [];
      pages.forEach((p) => { if (p && p.vals) allVals = allVals.concat(p.vals); });
      if (!allVals.length) return;
      const tmax = Math.max.apply(null, allVals), tmin = Math.min.apply(null, allVals);
      const yMin = Math.floor(tmin / 10) * 10;
      const yMax = Math.ceil(tmax / 10) * 10;
      panes.forEach((pane, i) => {
        const canvas = pane.querySelector('.wp-canvas');
        if (!canvas) return;
        const h = pages[i];
        if (!h || !h.vals || !h.vals.length) return;
        if (canvas.chart) {
          canvas.chart.data.labels = h.labels;
          canvas.chart.data.datasets[0].data = h.vals;
          canvas.chart.options.scales.y.min = yMin;
          canvas.chart.options.scales.y.max = yMax;
          canvas.chart.update();
          return;
        }
        canvas.chart = new Chart(canvas, {
          type: 'line',
          data: {
            labels: h.labels,
            datasets: [{
              data: h.vals,
            borderColor: theme,
            backgroundColor: (context) => {
              const c = context.chart;
              const area = c.chartArea;
              if (!area) return theme + '33';
              const g = c.ctx.createLinearGradient(0, area.top, 0, area.bottom);
              g.addColorStop(0, theme + '66');
              g.addColorStop(1, theme + '00');
              return g;
            },
            borderWidth: 2,
            tension: 0.6,
            pointRadius: 0,
            pointHoverRadius: 3,
            fill: true
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          plugins: {
            legend: { display: false },
            tooltip: { mode: 'index', intersect: false, callbacks: { label: (c) => ' ' + ((h.conds && h.conds[c.dataIndex]) || '') + ' ' + c.parsed.y + '°C' } }
          },
          scales: {
            x: {
              display: true,
              grid: { display: false },
              ticks: { color: txtColor, maxTicksLimit: 7, maxRotation: 0, autoSkip: true, font: { size: 9 } }
            },
            y: {
              display: true,
              position: 'left',
              min: yMin,
              max: yMax,
              grid: { color: 'rgba(128,128,128,.15)' },
              ticks: { color: txtColor, stepSize: 10, maxTicksLimit: 12, callback: (v) => v + '°', font: { size: 9 } }
            }
          }
        }
      });
      });
    }
    window.__wtRenderChart = renderWeatherChart;
    window.__wtSlideChart = slideWeatherChart;
    function hideWeatherPop(delay) {
      if (weatherHideTimer) { clearTimeout(weatherHideTimer); weatherHideTimer = null; }
      if (!weatherPop) return;
      weatherHideTimer = setTimeout(() => {
        if (!weatherPop) return;
        weatherPop.classList.remove('show');
        weatherPop.classList.add('hiding');
        setTimeout(() => {
          if (weatherPop && weatherPop.classList.contains('hiding')) weatherPop.style.display = 'none';
        }, 320);
        weatherHideTimer = null;
      }, delay || 0);
    }
    weatherBtnEl.addEventListener('mouseenter', showWeatherPop);
    weatherBtnEl.addEventListener('mouseleave', () => hideWeatherPop(200));

    $('refresh-btn').addEventListener('click', async () => {
      if (currentPage === 'xxt') {
        const wv = getXxtWebview();
        if (wv) wv.reload();
        return;
      }
      if (currentPage === 'announcements') {
        setGlobalProgress(true);
        try {
          await loadAnnouncements();
          showToast('刷新', '公告已刷新', 'success', 2000);
        } catch (e) {
          showToast('刷新失败', e.message, 'error', 5000, true);
        } finally {
          setGlobalProgress(false);
        }
        return;
      }
      if (token) {
        setGlobalProgress(true);
        apiFetchNoRetry = true;
        try {
          await loadHomeData();
          await loadLearningInfo();
          showToast('刷新', '数据已刷新', 'success', 2000);
        } catch (e) {
          showToast('刷新失败', e.message, 'error', 5000, true);
        } finally {
          apiFetchNoRetry = false;
          setGlobalProgress(false);
        }
      } else {
        showToast('刷新', '数据已刷新', 'success', 2000);
      }
    });

    async function refreshBackendList() {
      try {
        const controller = new AbortController();
        const tid = setTimeout(() => controller.abort(), 3000);
        const resp = await fetch(getBackend() + '/api/available_backends', { signal: controller.signal });
        clearTimeout(tid);
        if (resp.ok) {
          const data = await resp.json();
          if (Array.isArray(data) && data.length) {
            const lan = data.filter(isLanIP);
            const other = data.filter(u => !isLanIP(u));
            BACKENDS = [...lan, ...other];
            localStorage.setItem('backendList', JSON.stringify(BACKENDS));
            updateNetworkSelector();
            var settingsSel = $('settings-ip-selector');
            if (settingsSel) {
              settingsSel.innerHTML = BACKENDS.map(function(u) {
                return '<option value="' + u + '"' + (u === activeBackend ? ' selected' : '') + '>' + u + '</option>';
              }).join('');
            }
          }
        }
      } catch (e) {}
    }

    function startNetworkMonitor() {
      var pingFailCount = 0;
      var pingTimer = null;
      const ping = async () => {
        try {
          const controller = new AbortController();
          const tid = setTimeout(() => controller.abort(), 3000);
          const resp = await fetch(getBackend() + '/api/ping', { signal: controller.signal });
          clearTimeout(tid);
          if (resp.ok) {
            pingFailCount = 0;
            if ($('network-overlay')._shouldShow) {
              $('network-overlay')._shouldShow = false;
              if ($('network-overlay').classList.contains('show')) {
                $('network-overlay').classList.add('hidden');
                $('network-overlay').classList.remove('show');
              }
              refreshBackendList();
              if (token) {
                loadUserInfo().then(function() { loadHomeData(); });
              }
            }
          } else {
            throw new Error('not ok');
          }
        } catch (e) {
          pingFailCount++;
          if (pingFailCount >= 3 && !$('network-overlay').classList.contains('show')) {
            setNetworkOverlayMode('error');
            $('network-overlay')._shouldShow = true;
            $('network-overlay').classList.remove('hidden');
            $('network-overlay').classList.add('show');
            updateNetworkSelector();
            updateNetworkOverlayVisibility();
            startReconnectLoop();
          }
        }
      };
      ping();
      pingTimer = setInterval(ping, 5000);

      var _lastBackendListStr = JSON.stringify(BACKENDS);
      var backendTimer = setInterval(async function() {
        try {
          var ctrl = new AbortController();
          var tid = setTimeout(function() { ctrl.abort(); }, 5000);
          var resp = await fetch(getBackend() + '/api/available_backends', { signal: ctrl.signal });
          clearTimeout(tid);
          if (!resp.ok) throw new Error('not ok');
          var data = await resp.json();
          if (!Array.isArray(data) || !data.length) return;
          var lan = data.filter(isLanIP);
          var other = data.filter(function(u) { return !isLanIP(u); });
          var newList = lan.concat(other);
          var newStr = JSON.stringify(newList);
          if (newStr === _lastBackendListStr) return;
          _lastBackendListStr = newStr;
          BACKENDS = newList;
          localStorage.setItem('backendList', JSON.stringify(BACKENDS));
          updateNetworkSelector();
          var settingsSel = $('settings-ip-selector');
          if (settingsSel) {
            settingsSel.innerHTML = BACKENDS.map(function(u) {
              return '<option value="' + u + '"' + (u === activeBackend ? ' selected' : '') + '>' + u + '</option>';
            }).join('');
          }
          for (var i = 0; i < lan.length; i++) {
            var ok = await probeBackend(lan[i]);
            if (ok) { setBackend(lan[i]); return; }
          }
          for (var j = 0; j < other.length; j++) {
            var ok2 = await probeBackend(other[j]);
            if (ok2) { setBackend(other[j]); return; }
          }
        } catch (e) {}
      }, 60000);
    }

    var retryConnecting = false;
    $('retry-connection-btn').addEventListener('click', async () => {
      if (retryConnecting) return;
      const sel = $('error-ip-selector');
      if (!sel || !sel.value) return;
      var newIp = sel.value;
      showToast('正在重试连接...', '目标: ' + newIp, 'info', 5000);
      if (newIp === activeBackend) {
        try {
          const ctrl = new AbortController();
          const tid = setTimeout(function() { ctrl.abort(); }, 3000);
          const resp = await fetch(newIp + '/api/ping', { signal: ctrl.signal });
          clearTimeout(tid);
          if (resp.ok) {
            $('network-overlay')._shouldShow = false;
            $('network-overlay').classList.add('hidden');
            $('network-overlay').classList.remove('show');
            showToast('建立连接', '已连接到 ' + newIp, 'success');
          } else {
            showToast('连接失败', '无法连接到 ' + newIp, 'error', 5000, true);
          }
        } catch (e) {
          showToast('连接失败', '无法连接到 ' + newIp, 'error', 5000, true);
        }
        return;
      }
      retryConnecting = true;
      $('retry-connection-btn').disabled = true;
      $('network-message').textContent = '正在测试 ' + newIp + ' ...';
      var pingOk = false;
      try {
        const ctrl = new AbortController();
        const tid = setTimeout(function() { ctrl.abort(); }, 3000);
        const resp = await fetch(newIp + '/api/ping', { signal: ctrl.signal });
        clearTimeout(tid);
        pingOk = resp.ok;
      } catch (e) {}
      if (pingOk) {
        abortConnections();
        setBackend(newIp);
        updateNetworkSelector();
        $('network-overlay')._shouldShow = false;
        $('network-overlay').classList.add('hidden');
        $('network-overlay').classList.remove('show');
        if (token) {
          loadUserInfo().then(function() { loadHomeData(); });
        }
        showToast('建立连接', '已连接到 ' + newIp, 'success');
        refreshBackendList();
      } else {
        showToast('连接失败', '无法连接到 ' + newIp, 'error', 5000, true);
        setNetworkOverlayMode('error');
      }
      retryConnecting = false;
      $('retry-connection-btn').disabled = false;
    });
    function bindEditTitle() {
      $('btn-edit-title').addEventListener('click', onEditTitleClick);
    }
    function onEditTitleClick(e) {
      e.stopPropagation();
      const center = $('titlebar-title');
      const current = appTitle;
      center.innerHTML = '<div class="edit-title-row"><input type="text" id="edit-title-input" maxlength="16" value="' + escapeHtml(current) + '" style="-webkit-app-region:no-drag">' +
        '<button id="edit-title-confirm" style="-webkit-app-region:no-drag"><i class="fa-solid fa-check"></i></button></div>';
      const input = $('edit-title-input');
      input.focus();
      input.select();
      const confirm = () => {
        const newTitle = input.value.trim();
        if (newTitle) {
          appTitle = newTitle;
          localStorage.setItem('appTitle', appTitle);
          center.innerHTML = '<span id="titlebar-text">' + escapeHtml(appTitle) + '</span> <button class="titlebar-btn" id="btn-edit-title" title="修改标题" style="width:22px;height:22px;font-size:10px;"><i class="fa-solid fa-pen"></i></button>';
          document.title = appTitle;
          if (API && API.setTitle) API.setTitle(appTitle);
          bindEditTitle();
          showToast('标题已更新', appTitle, 'success');
        } else {
          center.innerHTML = '<span id="titlebar-text">' + escapeHtml(current) + '</span> <button class="titlebar-btn" id="btn-edit-title" title="修改标题" style="width:22px;height:22px;font-size:10px;"><i class="fa-solid fa-pen"></i></button>';
          bindEditTitle();
        }
      };
      $('edit-title-confirm').addEventListener('click', confirm);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') confirm(); if (e.key === 'Escape') { center.innerHTML = '<span id="titlebar-text">' + escapeHtml(current) + '</span> <button class="titlebar-btn" id="btn-edit-title" title="修改标题" style="width:22px;height:22px;font-size:10px;"><i class="fa-solid fa-pen"></i></button>'; bindEditTitle(); } });
    }
    bindEditTitle();

    if (API) {
      const applyTitlebarWinState = (isMax) => {
        const btn = $('btn-maximize');
        if (!btn) return;
        btn.classList.toggle('is-maximized', !!isMax);
        btn.title = isMax ? '向下还原' : '最大化';
      };
      API.onWindowStateChange((isMax) => { applyTitlebarWinState(isMax); });
      if (API.isMaximized) {
        try { Promise.resolve(API.isMaximized()).then(applyTitlebarWinState).catch(function () {}); } catch (e) {}
      }
      API.onNetworkStatus((online) => {
        networkOnline = online;
      });
      API.onUpdateReady((info) => {
        updateReady = true;
        $('update-bar').classList.add('show');
        if (info && info.version) {
          $('update-bar').querySelector('span').textContent = '新版本已就绪: ' + info.version + '，点击安装';
        }
      });
      API.onOpenNewTab((url) => {
        console.log('[Browser] IPC open-new-tab:', url);
        if (url && url.indexOf('http') === 0) { if (_pendingExternalUrl && url === _pendingExternalUrl) return; newTab(url); }
      });
    }

    $('update-bar').addEventListener('click', () => {
      if (updateReady && API && API.installUpdate) {
        API.installUpdate(updateInstallerPath);
      }
    });

    $('update-reload-btn').addEventListener('click', () => {
      console.log('[update-reload-btn] clicked, updateInstallerPath:', updateInstallerPath, 'API:', !!API, 'installUpdate:', !!(API && API.installUpdate));
      if (updateInstallerPath && API && API.installUpdate) {
        API.installUpdate(updateInstallerPath);
      }
    });

    $('login-submit').addEventListener('click', () => {
      if ($('login-modal-title').textContent.includes('注册')) register();
      else login();
    });
    $('login-password').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        if ($('login-modal-title').textContent.includes('注册')) register();
        else login();
      }
    });
    $('login-password-confirm').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') register();
    });
    $('switch-to-register').addEventListener('click', () => {
      isRegisterMode = !isRegisterMode;
      if (isRegisterMode) {
        $('login-modal-title').textContent = '注册';
        $('login-submit').textContent = '注册';
        $('switch-to-register').textContent = '已有账号？点我登录';
        $('login-password-confirm-wrapper').style.display = '';
      } else {
        $('login-modal-title').textContent = '登录';
        $('login-submit').textContent = '登录';
        $('switch-to-register').textContent = '还没有账号？点我注册';
        $('login-password-confirm-wrapper').style.display = 'none';
      }
    });
    $('close-login-modal').addEventListener('click', hideLoginModal);

    document.addEventListener('mousedown', (e) => {
      const toggle = e.target.closest('.password-toggle');
      if (toggle) {
        e.preventDefault();
        const input = toggle.parentElement.querySelector('input');
        if (input) input.type = 'text';
      }
    });
    document.addEventListener('mouseup', (e) => {
      const toggle = e.target.closest('.password-toggle');
      if (toggle) {
        const input = toggle.parentElement.querySelector('input');
        if (input) input.type = 'password';
      }
    });
    document.addEventListener('mouseleave', (e) => {
      if (!e.target || !e.target.closest) return;
      const toggle = e.target.closest('.password-toggle');
      if (toggle) {
        const input = toggle.parentElement.querySelector('input');
        if (input) input.type = 'password';
      }
    });

    $('profile-cancel').addEventListener('click', () => $('profile-modal').classList.remove('show'));
    $('profile-save').addEventListener('click', saveProfile);
    $('profile-password-confirm').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') saveProfile();
    });
    $('select-avatar').addEventListener('click', uploadAvatar);
    $('reset-avatar').addEventListener('click', resetAvatar);
    $('crop-confirm').addEventListener('click', confirmCrop);
    $('crop-cancel').addEventListener('click', cancelCrop);

    $('rename-cancel').addEventListener('click', () => $('rename-dialog').classList.remove('show'));
    $('rename-confirm').addEventListener('click', confirmRename);
    $('rename-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') confirmRename();
      if (e.key === 'Escape') $('rename-dialog').classList.remove('show');
    });

    $('custom-color').addEventListener('input', () => {
      themeColor = $('custom-color').value;
      $('custom-color-text').value = themeColor;
      localStorage.setItem('themeColor', themeColor);
      applyThemeColors();
    });
    $('custom-color-text').addEventListener('change', () => {
      let val = $('custom-color-text').value.trim();
      if (/^#[0-9a-fA-F]{6}$/.test(val)) {
        themeColor = val;
        $('custom-color').value = themeColor;
        localStorage.setItem('themeColor', themeColor);
        applyTheme();
        renderAppearancePage();
      } else {
        $('custom-color-text').value = themeColor;
      }
    });

    qsa('.bg-option').forEach(opt => {
      opt.addEventListener('click', async () => {
        var newType = opt.dataset.bg;
        var typeChanged = (newType !== bgType);
        bgType = newType;
        localStorage.setItem('bgType', bgType);
        updateBgOptions();
        if (bgType === 'none') {
          bgPath = '';
          localStorage.removeItem('bgPath');
          if (API && API.removeBackground) {
            try { await API.removeBackground(); } catch (e) {}
          }
          showToast('背景已清除', '', 'info');
        } else if (bgType === 'high-contrast') {
          bgPath = '';
          localStorage.removeItem('bgPath');
          if (API && API.removeBackground) {
            try { await API.removeBackground(); } catch (e) {}
          }
          showToast('高对比度', '已启用', 'info');
        } else if (typeChanged) {
          bgPath = '';
          localStorage.removeItem('bgPath');
        }
        applyBackground();
        renderAppearancePage();
      });
    });

    $('select-bg-file').addEventListener('click', () => {
      const input = document.createElement('input');
      input.type = 'file';
      if (bgType === 'video') input.accept = 'video/*';
      else if (bgType === 'image') input.accept = 'image/*';
      else if (bgType === 'high-contrast') { showToast('提示', '高对比度无需选择文件', 'info'); return; }
      else { showToast('提示', '请先选择背景类型', 'error'); return; }
      input.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const sizeMB = file.size / 1024 / 1024;
        var maxBgSize = 1024;
        if (sizeMB > maxBgSize) {
          showToast('加载失败', '背景文件不能超过 ' + maxBgSize + 'MB', 'error', 3000);
          return;
        }
        if (sizeMB > 30) {
          showToast('加载中', '文件较大，加载可能需要几秒钟，请稍候...', 'info', 5000);
        }
        const result = await API.saveBackgroundFile(file.path, file.name);
        bgPath = result.url;
        bgType = result.type;
        localStorage.setItem('bgPath', bgPath);
        localStorage.setItem('bgType', bgType);
        cardOpacity = 50;
        localStorage.setItem('cardOpacity', cardOpacity);
        $('opacity-slider').value = cardOpacity;
        $('opacity-value').textContent = cardOpacity + '%';
        applyTheme();
        applyBackground();
        renderAppearancePage();
      };
      input.click();
    });

    $('reset-bg').addEventListener('click', async () => {
      bgType = 'none';
      bgPath = '';
      localStorage.removeItem('bgType');
      localStorage.removeItem('bgPath');
      if (API && API.removeBackground) {
        try { await API.removeBackground(); } catch (e) {}
      }
      applyBackground();
      renderAppearancePage();
      showToast('背景已重置', '缓存已清理', 'info');
    });

    qsa('.splash-type-option').forEach(function(opt) {
      opt.addEventListener('click', function() {
        var newType = opt.dataset.type;
        if (newType !== splashType) {
          splashType = newType;
          splashPath = '';
          localStorage.setItem('splashType', splashType);
          localStorage.removeItem('splashPath');
        }
        renderAppearancePage();
      });
    });

    var selectSplashFileBtn = $('select-splash-file');
    if (selectSplashFileBtn) {
      selectSplashFileBtn.addEventListener('click', function() {
        var input = document.createElement('input');
        input.type = 'file';
        if (splashType === 'video') input.accept = 'video/*';
        else if (splashType === 'image') input.accept = 'image/*';
        else return;
        input.onchange = function(e) {
          var file = e.target.files[0];
          if (!file) return;
          var sizeMB = file.size / 1024 / 1024;
          if (sizeMB > 512) { showToast('文件过大', '不能超过512MB', 'error', 3000); return; }
          if (splashType === 'video') {
            var video = document.createElement('video');
            video.preload = 'metadata';
            video.src = URL.createObjectURL(file);
            video.onloadedmetadata = function() {
              URL.revokeObjectURL(video.src);
              if (video.duration < 1) { showToast('视频太短', '启动视频至少1秒', 'error', 3000); return; }
              if (video.duration > 15) { showToast('视频太长', '启动视频最长15秒, 将从头播放', 'warning', 3000); }
              doSaveSplashFile(file);
            };
          } else {
            doSaveSplashFile(file);
          }
        };
        input.click();
      });
    }

    function doSaveSplashFile(file) {
      if (!API || !API.saveSplashFile) {
        var reader = new FileReader();
        reader.onload = function() {
          splashPath = reader.result;
          localStorage.setItem('splashPath', splashPath);
          localStorage.setItem('splashType', splashType);
          renderAppearancePage();
        };
        reader.readAsDataURL(file);
        return;
      }
      API.saveSplashFile(file.path, file.name).then(function(result) {
        splashPath = result.url;
        localStorage.setItem('splashPath', splashPath);
        localStorage.setItem('splashType', splashType);
        renderAppearancePage();
      }).catch(function() {
        showToast('保存失败', '无法保存启动动画文件', 'error', 3000);
      });
    }

    var resetSplashBtn = $('reset-splash');
    if (resetSplashBtn) {
      resetSplashBtn.addEventListener('click', function() {
        splashType = 'default';
        splashPath = '';
        localStorage.removeItem('splashType');
        localStorage.removeItem('splashPath');
        if (API && API.removeSplash) API.removeSplash();
        renderAppearancePage();
        showToast('已重置', '启动动画已恢复默认', 'info');
      });
    }

    var splashVolSlider = $('splash-volume-slider');
    if (splashVolSlider) {
      splashVolSlider.addEventListener('input', function() {
        splashVolume = parseInt(this.value);
        localStorage.setItem('splashVolume', splashVolume);
        var volVal = $('splash-volume-value');
        if (volVal) volVal.textContent = splashVolume + '%';
      });
      splashVolSlider.addEventListener('change', function() {
        var sv = $('splash-video');
        if (sv) sv.volume = splashVolume / 100;
      });
    }

    var bgVolSlider = $('bg-video-volume-slider');
    if (bgVolSlider) {
      bgVolSlider.addEventListener('input', function() {
        bgVideoVolume = parseInt(this.value);
        localStorage.setItem('bgVideoVolume', bgVideoVolume);
        var volVal = $('bg-video-volume-value');
        if (volVal) volVal.textContent = bgVideoVolume + '%';
      });
      bgVolSlider.addEventListener('change', function() {
        var bv = $('bg-video');
        if (bv) bv.volume = bgVideoVolume / 100;
      });
    }

    // Font
    var selectFontBtn = $('select-font-file');
    if (selectFontBtn) {
      selectFontBtn.addEventListener('click', function() {
        var input = document.createElement('input');
        input.type = 'file';
        input.accept = '.ttf,.otf';
        input.onchange = function(e) {
          var file = e.target.files[0];
          if (!file) return;
          if (!API || !API.saveFontFile) {
            var reader = new FileReader();
            reader.onload = function() {
              customFontPath = reader.result;
              customFontFamily = file.name.replace(/\.[^.]+$/, '');
              localStorage.setItem('customFontPath', customFontPath);
              localStorage.setItem('customFontFamily', customFontFamily);
              applyFont();
              renderAppearancePage();
            };
            reader.readAsDataURL(file);
            return;
          }
          API.saveFontFile(file.path, file.name).then(function(result) {
            customFontPath = result.url || result.filePath;
            customFontFamily = result.family;
            localStorage.setItem('customFontPath', customFontPath);
            localStorage.setItem('customFontFamily', customFontFamily);
            applyFont();
            renderAppearancePage();
          }).catch(function() {
            showToast('导入失败', '无法导入字体文件', 'error', 3000);
          });
        };
        input.click();
      });
    }

    var resetFontBtn = $('reset-font');
    if (resetFontBtn) {
      resetFontBtn.addEventListener('click', function() {
        customFontFamily = '';
        customFontPath = '';
        localStorage.removeItem('customFontPath');
        localStorage.removeItem('customFontFamily');
        if (API && API.removeFont) API.removeFont();
        applyFont();
        renderAppearancePage();
        showToast('已重置', '自定义字体已移除', 'info');
      });
    }

    var fwSlider = $('font-weight-slider');
    if (fwSlider) {
      fwSlider.addEventListener('input', function() {
        fontWeightSetting = parseInt(this.value);
        localStorage.setItem('fontWeight', fontWeightSetting);
        applyFont();
        var fwVal = $('font-weight-value');
        if (fwVal) fwVal.textContent = fontWeightSetting;
      });
    }

    var fsSlider = $('font-size-slider');
    if (fsSlider) {
      fsSlider.addEventListener('input', function() {
        fontSizeSetting = parseInt(this.value);
        localStorage.setItem('fontSize', fontSizeSetting);
        applyFont();
        var fsVal = $('font-size-value');
        if (fsVal) fsVal.textContent = fontSizeSetting + '%';
      });
    }

    var fcPicker = $('font-color-picker');
    if (fcPicker) {
      fcPicker.addEventListener('input', function() {
        fontColorSetting = this.value;
        localStorage.setItem('fontColor', fontColorSetting);
        applyFont();
      });
    }

    var resetFontSettings = $('reset-font-settings');
    if (resetFontSettings) {
      resetFontSettings.addEventListener('click', function() {
        fontWeightSetting = 400;
        fontSizeSetting = 80;
        fontColorSetting = '';
        localStorage.removeItem('fontWeight');
        localStorage.removeItem('fontSize');
        localStorage.removeItem('fontColor');
        applyFont();
        renderAppearancePage();
        showToast('已恢复', '字体设置已恢复默认', 'info');
      });
    }

    $('opacity-slider').addEventListener('input', () => {
      cardOpacity = parseInt($('opacity-slider').value);
      $('opacity-value').textContent = cardOpacity + '%';
      localStorage.setItem('cardOpacity', cardOpacity);
      scheduleApplyTheme();
      var glassSyncEl = $('card-level-opacity-slider');
      if (glassSyncEl) {
        glassSyncEl.value = cardOpacity;
        var glassSyncVal = $('card-level-opacity-value');
        if (glassSyncVal) glassSyncVal.textContent = cardOpacity + '%';
        cardStyleScheduleApply();
        cardStyleScheduleSave();
      }
    });

    const zoomSlider = $('zoom-slider');
    const zoomValue = $('zoom-value');
    const savedZoom = localStorage.getItem('zoomFactor') || '100';
    zoomSlider.value = savedZoom;
    zoomValue.textContent = savedZoom + '%';
    if (API && API.setZoomFactor) API.setZoomFactor(parseInt(savedZoom) / 100);
    zoomSlider.addEventListener('input', () => {
      const val = parseInt(zoomSlider.value);
      zoomValue.textContent = val + '%';
      localStorage.setItem('zoomFactor', val);
      if (API && API.setZoomFactor) API.setZoomFactor(val / 100);
      var wzs = $('window-zoom-slider');
      var wzv = $('window-zoom-value');
      if (wzs) wzs.value = val;
      if (wzv) wzv.textContent = val + '%';
    });

    var winZoomSlider = $('window-zoom-slider');
    var winZoomValue = $('window-zoom-value');
    if (winZoomSlider) {
      winZoomSlider.value = savedZoom;
      winZoomValue.textContent = savedZoom + '%';
      winZoomSlider.addEventListener('input', function() {
        var val = parseInt(winZoomSlider.value);
        winZoomValue.textContent = val + '%';
        zoomSlider.value = val;
        zoomValue.textContent = val + '%';
        localStorage.setItem('zoomFactor', val);
        if (API && API.setZoomFactor) API.setZoomFactor(val / 100);
      });
    }

    // 主进程窗口级快捷键（Ctrl+ / Ctrl-）缩放时同步更新滑块与显示
    if (API && API.onZoomFactorUpdated) {
      API.onZoomFactorUpdated(function(pct) {
        var p = Math.max(20, Math.min(150, Math.round(pct)));
        zoomSlider.value = p;
        zoomValue.textContent = p + '%';
        var wzs = $('window-zoom-slider');
        var wzv = $('window-zoom-value');
        if (wzs) wzs.value = p;
        if (wzv) wzv.textContent = p + '%';
        localStorage.setItem('zoomFactor', p);
      });
    }

    // ========== 点击反馈（显示点击位置） ==========
    (function injectTapFeedbackStyle() {
      var tapStyle = document.createElement('style');
      tapStyle.id = 'tap-feedback-style';
      tapStyle.textContent = [
        '@keyframes tapRipplePulse{',
        '  0% {transform:translate(-50%,-50%) scale(1);}',
        '  50% {transform:translate(-50%,-50%) scale(1.15);}',
        '  100% {transform:translate(-50%,-50%) scale(1);}}',
        '@keyframes tapRippleFade{',
        '  to {transform:translate(-50%,-50%) scale(0);opacity:0;}}',
        '.tap-ripple{',
        '  position:fixed;border-radius:50%;',
        '  background:rgba(128,128,128,0.4);',
        '  pointer-events:none;z-index:1999999999;',
        '  transform:translate(-50%,-50%) scale(1);opacity:1;}',
        '.tap-ripple.pulse{',
        '  animation:tapRipplePulse 0.15s ease-out forwards;}',
        '.tap-ripple.fade{',
        '  animation:tapRippleFade 0.3s ease-out forwards;}'
      ].join('\n');
      document.head.appendChild(tapStyle);
    })();
    tapFeedbackEnabled = localStorage.getItem('tapFeedbackEnabled') === 'true';
    var tapFeedbackToggle = $('show-tap-feedback');
    if (tapFeedbackToggle) {
      tapFeedbackToggle.checked = tapFeedbackEnabled;
      tapFeedbackToggle.addEventListener('change', function() {
        tapFeedbackEnabled = this.checked;
        localStorage.setItem('tapFeedbackEnabled', tapFeedbackEnabled);
      });
    }
    var skipAnimToggle = $('skip-anim-toggle');
    if (skipAnimToggle) {
      var skipAnim = localStorage.getItem('skipAnim') === 'true';
      skipAnimToggle.checked = skipAnim;
      if (skipAnim) document.body.classList.add('no-anim');
      skipAnimToggle.addEventListener('change', function() {
        skipAnim = this.checked;
        localStorage.setItem('skipAnim', skipAnim);
        if (skipAnim) document.body.classList.add('no-anim');
        else document.body.classList.remove('no-anim');
      });
    }
    var soundFxToggle = $('sound-fx-toggle');
    if (soundFxToggle) {
      soundFxToggle.checked = soundFxEnabled;
      soundFxToggle.addEventListener('change', function() {
        soundFxEnabled = this.checked;
        localStorage.setItem('soundFxEnabled', soundFxEnabled);
      });
    }
    var _tapRipple = null, _tapDown = false;
    function _ensureRipple(x, y) {
      if (!_tapRipple) {
        _tapRipple = document.createElement('div');
        _tapRipple.className = 'tap-ripple pulse';
        _tapRipple.style.width = '48px';
        _tapRipple.style.height = '48px';
        document.body.appendChild(_tapRipple);
      }
      _tapRipple.style.left = x + 'px';
      _tapRipple.style.top = y + 'px';
    }
    function _releaseTap() {
      _tapDown = false;
      if (_tapRipple) {
        _tapRipple.classList.remove('pulse');
        _tapRipple.style.animation = 'none';
        _tapRipple.style.transform = 'translate(-50%,-50%) scale(1)';
        void _tapRipple.offsetWidth;
        _tapRipple.style.animation = '';
        _tapRipple.classList.add('fade');
        var r = _tapRipple;
        r.addEventListener('animationend', function() { r.remove(); });
        setTimeout(function() { if (r.parentNode) r.remove(); }, 600);
        _tapRipple = null;
      }
    }
    document.addEventListener('mousedown', function(e) {
      if (!tapFeedbackEnabled || e.button !== 0) return;
      _tapDown = true;
      if (document.body.classList.contains('demo-mode') && document.body.classList.contains('demo-cursor-jump')) {
        var tapX = e.clientX, tapY = e.clientY;
        var smoothMs = Math.round((parseFloat(document.body.dataset.demoSmooth) || 0.1) * 1000);
        setTimeout(function() {
          _ensureRipple(tapX, tapY);
          if (!_tapDown) {
            setTimeout(function() { _releaseTap(); }, 100);
          }
        }, smoothMs);
      } else {
        _ensureRipple(e.clientX, e.clientY);
      }
    });
    document.addEventListener('mousemove', function(e) {
      if (!tapFeedbackEnabled || !_tapDown || !_tapRipple) return;
      _tapRipple.style.left = e.clientX + 'px';
      _tapRipple.style.top = e.clientY + 'px';
    });
    document.addEventListener('mouseup', function() {
      if (_tapDown) _releaseTap();
    });
    window.__updateRipple = function(x, y) {
      if (!_tapDown || !_tapRipple) return;
      _tapRipple.style.left = x + 'px';
      _tapRipple.style.top = y + 'px';
    };

    const acrylicToggle = $('acrylic-toggle');
    if (acrylicToggle && API && API.getAcrylicEnabled) {
      API.getAcrylicEnabled().then(enabled => {
        acrylicToggle.checked = enabled;
      }).catch(() => {});
      acrylicToggle.addEventListener('change', async () => {
        const enabled = acrylicToggle.checked;
        if (enabled) {
          // 只在开启时弹出确认对话框
          $('xxt-confirm-title').textContent = '注意';
          $('xxt-confirm-msg').textContent = '该功能有较多bug，可能会导致上传系统圆角缺失，标题栏与侧边栏变黑等问题';
          $('xxt-confirm-cancel').textContent = '取消';
          $('xxt-confirm-ok').textContent = '仍然开启';
          $('xxt-confirm-modal').classList.add('show');
          const onCancel = () => {
            acrylicToggle.checked = false;
            $('xxt-confirm-modal').classList.remove('show');
            cleanup();
          };
          const onOk = async () => {
            $('xxt-confirm-modal').classList.remove('show');
            cleanup();
            localStorage.setItem('acrylicEnabled', 'true');
            if (API && API.setAcrylicEnabled) {
              await API.setAcrylicEnabled(true);
            }
          };
          const cleanup = () => {
            $('xxt-confirm-cancel').removeEventListener('click', onCancel);
            $('xxt-confirm-ok').removeEventListener('click', onOk);
          };
          $('xxt-confirm-cancel').addEventListener('click', onCancel);
          $('xxt-confirm-ok').addEventListener('click', onOk);
        } else {
          // 关闭时直接生效
          localStorage.setItem('acrylicEnabled', 'false');
          if (API && API.setAcrylicEnabled) {
            await API.setAcrylicEnabled(false);
          }
        }
      });
    }

    const browserGlassToggle = $('browser-glass-toggle');
    if (browserGlassToggle) {
      browserGlassToggle.checked = browserGlassEnabled;
      browserGlassToggle.addEventListener('change', () => {
        browserGlassEnabled = browserGlassToggle.checked;
        localStorage.setItem('browserGlassEnabled', browserGlassEnabled);
        injectBrowserGlassCSS();
        showToast('浏览器透明', browserGlassEnabled ? '已启用' : '已禁用', 'info', 2000);
      });
    }

    const bgGlassToggle = $('bg-glass-toggle');
    const bgBlurRow = $('bg-blur-row');
    const bgBlurSlider = $('bg-blur-slider');
    const bgBlurValue = $('bg-blur-value');
    if (bgGlassToggle) {
      if (bgGlass) {
        bgBlurRow.style.display = '';
        const saved = parseInt(localStorage.getItem('bgBlurAmount') || '10');
        bgBlurSlider.value = saved;
        bgBlurValue.textContent = saved + 'px';
        localStorage.setItem('bgBlurAmount', saved);
      }
      bgGlassToggle.addEventListener('change', () => {
        bgGlass = bgGlassToggle.checked;
        localStorage.setItem('bgGlass', bgGlass);
        if (bgGlass) {
          bgBlurRow.style.display = '';
          const saved = parseInt(localStorage.getItem('bgBlurAmount') || '10');
          bgBlurSlider.value = saved;
          bgBlurValue.textContent = saved + 'px';
          localStorage.setItem('bgBlurAmount', saved);
        } else {
          bgBlurRow.style.display = 'none';
          bgBlurSlider.value = 0;
          bgBlurValue.textContent = '0px';
          localStorage.removeItem('bgBlurAmount');
        }
        applyTheme();
        showToast('背景毛玻璃', bgGlass ? '已启用' : '已禁用', 'info', 2000);
      });
    }
    if (bgBlurSlider) {
      bgBlurSlider.addEventListener('input', () => {
        const val = parseInt(bgBlurSlider.value);
        bgBlurValue.textContent = val + 'px';
        localStorage.setItem('bgBlurAmount', val);
        applyTheme();
      });
    }

    const chaoxingSkinToggle = $('chaoxing-skin-toggle');
    if (chaoxingSkinToggle) {
      chaoxingSkinToggle.checked = chaoxingSkinEnabled;
      chaoxingSkinToggle.addEventListener('change', () => {
        const enabled = chaoxingSkinToggle.checked;
        localStorage.setItem('chaoxingSkin', enabled ? '1' : '0');
        if (typeof API !== 'undefined' && API.setChaoxingSkin) {
          API.setChaoxingSkin(enabled);
        }
      });
    }

    const settingsIpSel = $('settings-ip-selector');
    if (settingsIpSel) {
      settingsIpSel.innerHTML = BACKENDS.map(url =>
        '<option value="' + url + '"' + (url === activeBackend ? ' selected' : '') + '>' + url + '</option>'
      ).join('');
      settingsIpSel.addEventListener('change', async () => {
        var newIp = settingsIpSel.value;
        if (newIp === activeBackend) return;
        showToast('正在切换', '正在测试 ' + newIp + ' ...', 'info', 2000);
        var pingOk = false;
        try {
          var ctrl = new AbortController();
          var tid = setTimeout(function() { ctrl.abort(); }, 3000);
          var resp = await fetch(newIp + '/api/ping', { signal: ctrl.signal });
          clearTimeout(tid);
          pingOk = resp.ok;
        } catch (e) {}
        if (pingOk) {
          abortConnections();
          setBackend(newIp);
          updateNetworkSelector();
          var errSel = $('error-ip-selector');
          if (errSel) errSel.value = newIp;
          showToast('建立连接', '已连接到 ' + newIp, 'success');
          refreshBackendList();
        } else {
          settingsIpSel.value = activeBackend;
          showToast('连接失败', '无法连接到 ' + newIp, 'error', 5000, true);
        }
      });
    }

    const lanFirstToggle = $('lan-first-toggle');
    if (lanFirstToggle) {
      lanFirstToggle.checked = lanFirst;
      lanFirstToggle.addEventListener('change', function() {
        if (!lanFirstToggle.checked) {
          $('xxt-confirm-title').textContent = '注意';
          $('xxt-confirm-msg').textContent = '关闭这个可能会导致直接使用你自己的流量建立连接，默认是局域网，不消耗任何流量。';
          $('xxt-confirm-cancel').textContent = '取消';
          $('xxt-confirm-ok').textContent = '确定关闭';
          $('xxt-confirm-modal').classList.add('show');
          var onCancel = function() {
            lanFirstToggle.checked = true;
            $('xxt-confirm-modal').classList.remove('show');
            cleanup();
          };
          var onOk = function() {
            $('xxt-confirm-modal').classList.remove('show');
            cleanup();
            lanFirst = false;
            localStorage.setItem('lanFirst', 'false');
            showToast('优先局域网', '已关闭，将直接使用选定地址', 'info', 2000);
          };
          var cleanup = function() {
            $('xxt-confirm-cancel').removeEventListener('click', onCancel);
            $('xxt-confirm-ok').removeEventListener('click', onOk);
          };
          $('xxt-confirm-cancel').addEventListener('click', onCancel);
          $('xxt-confirm-ok').addEventListener('click', onOk);
          return;
        }
        lanFirst = true;
        localStorage.setItem('lanFirst', 'true');
        showToast('优先局域网', '已启用，将优先使用局域网地址', 'info', 2000);
      });
    }

    const glassToggle = $('glass-toggle');
    const cardBlurRow = $('card-blur-row');
    const cardBlurSlider = $('card-blur-slider');
    const cardBlurValue = $('card-blur-value');
    if (glassToggle) {
      const glassEnabled = localStorage.getItem('glassEnabled') === 'true';
      glassToggle.checked = glassEnabled;
      if (!glassEnabled) document.body.classList.add('no-glass');
      if (glassEnabled) {
        cardBlurRow.style.display = '';
        const saved = parseInt(localStorage.getItem('cardBlurAmount') || '10');
        cardBlurSlider.value = saved;
        cardBlurValue.textContent = saved + 'px';
        localStorage.setItem('cardBlurAmount', saved);
      }
      glassToggle.addEventListener('change', () => {
        const enabled = glassToggle.checked;
        localStorage.setItem('glassEnabled', enabled);
        document.body.classList.toggle('no-glass', !enabled);
        if (enabled) {
          cardBlurRow.style.display = '';
          const saved = parseInt(localStorage.getItem('cardBlurAmount') || '10');
          cardBlurSlider.value = saved;
          cardBlurValue.textContent = saved + 'px';
          localStorage.setItem('cardBlurAmount', saved);
        } else {
          cardBlurRow.style.display = 'none';
          cardBlurSlider.value = 0;
          cardBlurValue.textContent = '0px';
          localStorage.removeItem('cardBlurAmount');
        }
        applyTheme();
        showToast('毛玻璃效果', enabled ? '已启用' : '已禁用', 'info', 2000);
      });
    }
    if (cardBlurSlider) {
      cardBlurSlider.addEventListener('input', () => {
        const val = parseInt(cardBlurSlider.value);
        cardBlurValue.textContent = val + 'px';
        localStorage.setItem('cardBlurAmount', val);
        applyTheme();
      });
    }

    // ===== 自定义卡片样式 - 高级设置页面开关 =====
    var cardStyleAdvBtn = $('card-style-adv-btn');
    var cardStyleAdvView = $('card-style-adv-view');
    var cardStyleAdvBack = $('card-style-adv-back');
    var cardStyleRoot = $('card-style-root');
    var cardStylePage = $('page-appearance');
    var cardStyleMainCard = null;
    if (cardStylePage) {
      for (var crp = 0; crp < cardStylePage.children.length; crp++) {
        if (cardStylePage.children[crp] !== cardStyleAdvView) {
          cardStyleMainCard = cardStylePage.children[crp];
          break;
        }
      }
    }
    if (cardStyleAdvView && cardStylePage && cardStyleAdvView.parentNode !== cardStylePage) {
      cardStylePage.appendChild(cardStyleAdvView);
    }
    var cardStyleDirty = false;
    var cardStyleCfgAtOpen = null;
    function cardStyleAdvToggle(open) {
      if (cardStyleMainCard) cardStyleMainCard.style.display = open ? 'none' : '';
      if (open) {
        cardStyleAdvView.classList.add('game-ttt-open');
        cardStyleCfgAtOpen = cardStyleLoad();
        cardStyleDirty = false;
      } else {
        cardStyleAdvView.classList.remove('game-ttt-open');
        requestAnimationFrame(equalizeAppearanceCards);
      }
    }
    if (cardStyleAdvBtn && cardStyleAdvView) {
      cardStyleAdvBtn.addEventListener('click', function() { cardStyleAdvToggle(true); });
    }
    if (cardStyleAdvBack && cardStyleAdvView) {
      cardStyleAdvBack.addEventListener('click', function() {
        if (!cardStyleDirty) { cardStyleAdvToggle(false); return; }
        cardStyleConfirmExit('退出自定义卡片设计', '是否保存并应用更改？').then(function(result) {
          if (result === 'cancel') return;
          if (result === 'save') {
            cardStyleSave();
            applyTheme();
            cardStyleDirty = false;
            showToast('自定义卡片样式', '已保存并应用更改', 'success', 2000);
          } else {
            cardStyleApplyStored();
          }
          cardStyleAdvToggle(false);
        });
      });
    }
    var cardStyleExitNosave = $('card-style-exit-nosave');
    var cardStyleExitSave = $('card-style-exit-save');
    if (cardStyleExitNosave) {
      cardStyleExitNosave.addEventListener('click', function() {
        cardStyleApplyStored();
        cardStyleAdvToggle(false);
      });
    }
    if (cardStyleExitSave) {
      cardStyleExitSave.addEventListener('click', function() {
        cardStyleSave();
        applyTheme();
        cardStyleDirty = false;
        showToast('自定义卡片样式', '已保存并应用更改', 'success', 2000);
        cardStyleAdvToggle(false);
      });
    }
    var cardStyleApplyStyle = $('card-style-apply-style');
    if (cardStyleApplyStyle) {
      cardStyleApplyStyle.addEventListener('click', function() {
        cardStyleSave();
        applyTheme();
        cardStyleCfgAtOpen = cardStyleLoad();
        cardStyleDirty = false;
        showToast('自定义卡片样式', '已保存并应用样式', 'success', 2000);
      });
    }
    function cardStyleConfirmExit(title, message) {
      return new Promise(function(resolve) {
        var overlay = document.getElementById('generic-dialog');
        var titleEl = document.getElementById('generic-dialog-title');
        var msgEl = document.getElementById('generic-dialog-msg');
        var inputEl = document.getElementById('generic-dialog-input');
        var cancelEl = document.getElementById('generic-dialog-cancel');
        var confirmEl = document.getElementById('generic-dialog-confirm');
        if (!overlay) { resolve('save'); return; }
        titleEl.textContent = title;
        msgEl.textContent = message;
        inputEl.style.display = 'none';
        cancelEl.style.display = '';
        confirmEl.style.display = '';
        cancelEl.textContent = '不保存';
        confirmEl.textContent = '保存';
        var dismissEl = overlay.querySelector('.generic-dialog-dismiss');
        if (!dismissEl) {
          dismissEl = document.createElement('button');
          dismissEl.className = 'btn btn-outline generic-dialog-dismiss';
          confirmEl.parentNode.insertBefore(dismissEl, cancelEl);
        }
        dismissEl.textContent = '取消';
        dismissEl.style.display = '';
        overlay.classList.add('show');
        function cleanup(result) {
          overlay.classList.remove('show');
          confirmEl.onclick = null;
          cancelEl.onclick = null;
          dismissEl.onclick = null;
          overlay.onclick = null;
          if (dismissEl) dismissEl.style.display = 'none';
          resolve(result);
        }
        confirmEl.onclick = function() { cleanup('save'); };
        cancelEl.onclick = function() { cleanup('nosave'); };
        dismissEl.onclick = function() { cleanup('cancel'); };
        overlay.onclick = function(e) { if (e.target === overlay) cleanup('cancel'); };
      });
    }
    function cardStyleApplyStored() {
      var cfg = cardStyleCfgAtOpen ? JSON.parse(JSON.stringify(cardStyleCfgAtOpen)) : cardStyleLoad();
      localStorage.setItem('cardStyleCfg', JSON.stringify(cfg));
      for (var k in cardStyleDefaults) cardStyleSetVal(k, cfg[k]);
      cardStyleLabels();
      cardStyleApply(cfg);
      document.querySelectorAll('#card-style-adv-view input[type=checkbox][id$="-en"]').forEach(function(t4) { updateCardStyleRows(t4); });
      cardStyleDirty = false;
    }

    // ===== 自定义卡片样式 - 开关控制子配置项显示/隐藏 =====
    var cardStyleToggles = document.querySelectorAll('#card-style-adv-view input[type=checkbox][id$=-en]');
    var cardStyleRows = document.querySelectorAll('#card-style-adv-view [id]');
    function updateCardStyleRows(tog) {
      var base = tog.id.slice(0, -3);
      for (var ri = 0; ri < cardStyleRows.length; ri++) {
        var rid = cardStyleRows[ri].id;
        if (rid.indexOf(base + '-') === 0 && /-(row|rows)$/.test(rid)) {
          cardStyleRows[ri].style.display = tog.checked ? 'flex' : 'none';
        }
      }
      if (tog.id === 'btn-hov-anim-en') {
        var liftInput = document.getElementById('btn-hov-lift');
        var liftRow = liftInput ? liftInput.closest('.opacity-row') : null;
        if (liftRow) liftRow.style.display = tog.checked ? 'flex' : 'none';
      }
    }
    for (var ci = 0; ci < cardStyleToggles.length; ci++) {
      (function(tog) {
        tog.addEventListener('change', function() { updateCardStyleRows(tog); });
        updateCardStyleRows(tog);
      })(cardStyleToggles[ci]);
    }

    // ===== 自定义卡片样式 - 配置持久化与应用 =====
    var CARD_STYLE_STORAGE_KEY = 'cardStyleConfig';
    var cardStyleDefaults = {
      'card-radius-slider': 24, 'page-radius-slider': 24, 'card-level-opacity-slider': 0,
      'cs-def-bg': '#ffffff',
      'cs-def-glow-en': false, 'cs-def-glow-color': '#3b82f6', 'cs-def-glow-int': 50,
      'cs-def-shadow-en': false, 'cs-def-shadow-color': '#000000', 'cs-def-shadow-size': 16, 'cs-def-shadow-x': 0, 'cs-def-shadow-y': 0, 'cs-def-shadow-spread': 0,
      'cs-def-stroke-en': false, 'cs-def-stroke-color': '#3b82f6', 'cs-def-stroke-width': 2,
      'cs-hov-anim-en': true, 'cs-hov-scale': 105, 'cs-hov-bg': '#ffffff',
      'cs-hov-glow-en': false, 'cs-hov-glow-color': '#3b82f6', 'cs-hov-glow-int': 60,
      'cs-hov-shadow-en': false, 'cs-hov-shadow-color': '#000000', 'cs-hov-shadow-size': 24, 'cs-hov-shadow-x': 0, 'cs-hov-shadow-y': 0, 'cs-hov-shadow-spread': 0,
      'cs-hov-stroke-en': false, 'cs-hov-stroke-color': '#3b82f6', 'cs-hov-stroke-width': 2,
      'btn-def-bg': '#3b82f6', 'btn-def-text': '#ffffff', 'btn-def-radius': 16,
      'btn-def-glow-en': false, 'btn-def-glow-color': '#3b82f6', 'btn-def-glow-int': 50,
      'btn-def-shadow-en': false, 'btn-def-shadow-color': '#000000', 'btn-def-shadow-size': 12, 'btn-def-shadow-x': 0, 'btn-def-shadow-y': 0, 'btn-def-shadow-spread': 0,
      'btn-def-stroke-en': false, 'btn-def-stroke-color': '#3b82f6', 'btn-def-stroke-width': 2,
      'btn-hov-anim-en': true, 'btn-hov-lift': 2, 'btn-hov-bg': '#2563eb',
      'btn-hov-glow-en': false, 'btn-hov-glow-color': '#3b82f6', 'btn-hov-glow-int': 60,
      'btn-hov-shadow-en': false, 'btn-hov-shadow-color': '#000000', 'btn-hov-shadow-size': 16, 'btn-hov-shadow-x': 0, 'btn-hov-shadow-y': 0, 'btn-hov-shadow-spread': 0,
      'btn-hov-stroke-en': false, 'btn-hov-stroke-color': '#3b82f6', 'btn-hov-stroke-width': 2,
      'dlg-bg': '#ffffff', 'dlg-text': '#111827', 'dlg-radius': 16, 'dlg-btn-radius': 16,
      'dlg-glow-en': false, 'dlg-glow-color': '#3b82f6', 'dlg-glow-int': 50,
      'dlg-shadow-en': false, 'dlg-shadow-color': '#000000', 'dlg-shadow-size': 20, 'dlg-shadow-x': 0, 'dlg-shadow-y': 0, 'dlg-shadow-spread': 0,
      'dlg-stroke-en': false, 'dlg-stroke-color': '#3b82f6', 'dlg-stroke-width': 2,
      'nt-bg': '#ffffff', 'nt-text': '#111827', 'nt-radius': 10, 'nt-bg-opacity': 50,
      'nt-glow-en': false, 'nt-glow-color': '#3b82f6', 'nt-glow-int': 50,
      'nt-shadow-en': false, 'nt-shadow-color': '#000000', 'nt-shadow-size': 24, 'nt-shadow-x': 0, 'nt-shadow-y': 0, 'nt-shadow-spread': 0,
      'nt-stroke-en': false, 'nt-stroke-color': '#3b82f6', 'nt-stroke-width': 2
    };
    var cardStyleControlIds = [];
    for (var csck in cardStyleDefaults) {
      if (Object.prototype.hasOwnProperty.call(cardStyleDefaults, csck)) cardStyleControlIds.push(csck);
    }
    function csOn(cfg, id) { var v = cfg[id]; return v === true || v === 'true'; }
    function csNum(cfg, id) { return parseInt(cfg[id]) || 0; }
    function csColor(cfg, id) { return cfg[id] ? String(cfg[id]) : ''; }
    function csSetVar(name, value) { document.documentElement.style.setProperty(name, value); }
    function csReadVar(name) {
      var v = '';
      try { v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); } catch (e) {}
      return v;
    }
    function csShadow(cfg, gEn, gCol, gInt, sEn, sCol, sSize, base) {
      var parts = [];
      if (csOn(cfg, gEn)) parts.push('0 0 ' + csNum(cfg, gInt) + 'px ' + csColor(cfg, gCol));
      if (csOn(cfg, sEn)) parts.push('0 ' + csNum(cfg, sSize) + 'px ' + Math.round(csNum(cfg, sSize) * 1.5) + 'px ' + csColor(cfg, sCol));
      if (parts.length && base) parts.push(base);
      return parts.length ? parts.join(', ') : (base || 'none');
    }
    function csStroke(cfg, en, color, width, base) {
      return csOn(cfg, en) ? ((csNum(cfg, width) || 2) + 'px solid ' + csColor(cfg, color)) : (base || '');
    }
    function cardStyleVal(id) {
      var el = document.getElementById(id);
      if (!el) return cardStyleDefaults[id];
      return el.type === 'checkbox' ? String(el.checked) : el.value;
    }
    function cardStyleSetVal(id, v) {
      var el = document.getElementById(id);
      if (!el) return;
      if (el.type === 'checkbox') el.checked = (v === true || v === 'true');
      else el.value = v;
    }
    function cardStyleSave() {
      var cfg = {};
      for (var k in cardStyleDefaults) cfg[k] = cardStyleVal(k);
      localStorage.setItem('cardStyleCfg', JSON.stringify(cfg));
      return cfg;
    }
    function cardStyleLoad() {
      var raw = localStorage.getItem('cardStyleCfg');
      var cfg = {};
      try { cfg = JSON.parse(raw || '{}'); } catch (e) { cfg = {}; }
      if (!raw) console.warn('[卡片样式] 本地无 cardStyleCfg，使用默认值');
      for (var k in cardStyleDefaults) {
        if (cfg[k] === undefined || cfg[k] === null) cfg[k] = cardStyleDefaults[k];
      }
      var cr = parseInt(cfg['card-radius-slider']);
      var pr = parseInt(cfg['page-radius-slider']);
      if (cr === 10 || cr === 8) cfg['card-radius-slider'] = 24;
      if (pr === 10 || pr === 8) cfg['page-radius-slider'] = 24;
      return cfg;
    }
    function cardStyleUpdateLabel(r) {
      var lbl = document.getElementById(r.id + '-value') || document.getElementById(r.id.replace(/-slider$/, '-value'));
      if (!lbl) return;
      var pct = r.id.indexOf('glow-int') > -1 || r.id.indexOf('opacity') > -1 || r.id === 'cs-hov-scale';
      lbl.textContent = pct ? r.value + '%' : r.value + 'px';
    }
    function cardStyleLabels(el) {
      if (el) { cardStyleUpdateLabel(el); return; }
      document.querySelectorAll('#card-style-root input[type=range], #card-style-adv-view input[type=range]').forEach(cardStyleUpdateLabel);
    }
    function hexA(hex, a) {
      hex = (hex || '#000000').replace('#', '');
      if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
      var n = parseInt(hex, 16);
      if (isNaN(n)) return 'rgba(0,0,0,' + a + ')';
      return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
    }

    function cardStyleApply(cfg) {
      cfg = cfg || {};
      var rs = document.documentElement.style;
      rs.setProperty('--card-radius', (parseInt(cfg['card-radius-slider']) || 24) + 'px');
      rs.setProperty('--page-radius', (parseInt(cfg['page-radius-slider']) || 24) + 'px');
      rs.setProperty('--card-glass-alpha', ((parseInt(cfg['card-level-opacity-slider']) || 0) / 100).toFixed(2));
      var defShadow = 'var(--card-shadow)';
      if (csOn(cfg, 'cs-def-shadow-en')) defShadow = csNum(cfg, 'cs-def-shadow-x') + 'px ' + csNum(cfg, 'cs-def-shadow-y') + 'px ' + csNum(cfg, 'cs-def-shadow-size') + 'px ' + csNum(cfg, 'cs-def-shadow-spread') + 'px ' + hexToRgba(csColor(cfg, 'cs-def-shadow-color'), 0.12) + ', ' + defShadow;
      if (csOn(cfg, 'cs-def-glow-en')) defShadow = '0 0 ' + (csNum(cfg, 'cs-def-glow-int') * 0.5) + 'px ' + hexToRgba(csColor(cfg, 'cs-def-glow-color'), 0.45) + ', ' + defShadow;
      rs.setProperty('--cs-card-shadow', defShadow);
      rs.setProperty('--cs-card-bg', csColor(cfg, 'cs-def-bg') === '#ffffff' ? 'var(--card-bg, var(--bg))' : csColor(cfg, 'cs-def-bg'));
      rs.setProperty('--cs-card-stroke', csOn(cfg, 'cs-def-stroke-en') ? (csNum(cfg, 'cs-def-stroke-width') + 'px solid ' + csColor(cfg, 'cs-def-stroke-color')) : 'var(--card-border)');
      var hovShadow = 'var(--hover-shadow)';
      if (csOn(cfg, 'cs-hov-shadow-en')) hovShadow = csNum(cfg, 'cs-hov-shadow-x') + 'px ' + csNum(cfg, 'cs-hov-shadow-y') + 'px ' + csNum(cfg, 'cs-hov-shadow-size') + 'px ' + csNum(cfg, 'cs-hov-shadow-spread') + 'px ' + hexToRgba(csColor(cfg, 'cs-hov-shadow-color'), 0.15) + ', ' + hovShadow;
      if (csOn(cfg, 'cs-hov-glow-en')) hovShadow = '0 0 ' + (csNum(cfg, 'cs-hov-glow-int') * 0.5) + 'px ' + hexToRgba(csColor(cfg, 'cs-hov-glow-color'), 0.5) + ', ' + hovShadow;
      rs.setProperty('--cs-hov-shadow', hovShadow);
      rs.setProperty('--cs-hov-scale', csOn(cfg, 'cs-hov-anim-en') ? (csNum(cfg, 'cs-hov-scale') + '%') : '1');
      rs.setProperty('--cs-hov-bg', csColor(cfg, 'cs-hov-bg') === '#ffffff' ? 'var(--cs-card-bg, var(--card-bg, var(--bg)))' : csColor(cfg, 'cs-hov-bg'));
      rs.setProperty('--cs-hov-stroke', csOn(cfg, 'cs-hov-stroke-en') ? (csNum(cfg, 'cs-hov-stroke-width') + 'px solid ' + csColor(cfg, 'cs-hov-stroke-color')) : 'transparent');
      var btnShadow = 'none';
      if (csOn(cfg, 'btn-def-shadow-en')) btnShadow = csNum(cfg, 'btn-def-shadow-x') + 'px ' + csNum(cfg, 'btn-def-shadow-y') + 'px ' + csNum(cfg, 'btn-def-shadow-size') + 'px ' + csNum(cfg, 'btn-def-shadow-spread') + 'px ' + hexToRgba(csColor(cfg, 'btn-def-shadow-color'), 0.2);
      if (csOn(cfg, 'btn-def-glow-en')) btnShadow = '0 0 ' + (csNum(cfg, 'btn-def-glow-int') * 0.5) + 'px ' + hexToRgba(csColor(cfg, 'btn-def-glow-color'), 0.5) + ', ' + btnShadow;
      rs.setProperty('--cs-btn-bg', csColor(cfg, 'btn-def-bg'));
      rs.setProperty('--cs-btn-text', csColor(cfg, 'btn-def-text'));
      rs.setProperty('--cs-btn-radius', csNum(cfg, 'btn-def-radius') + 'px');
      rs.setProperty('--cs-btn-shadow', btnShadow);
      rs.setProperty('--cs-btn-stroke', csOn(cfg, 'btn-def-stroke-en') ? (csNum(cfg, 'btn-def-stroke-width') + 'px solid ' + csColor(cfg, 'btn-def-stroke-color')) : 'none');
      var btnHov = 'none';
      if (csOn(cfg, 'btn-hov-shadow-en')) btnHov = csNum(cfg, 'btn-hov-shadow-x') + 'px ' + csNum(cfg, 'btn-hov-shadow-y') + 'px ' + csNum(cfg, 'btn-hov-shadow-size') + 'px ' + csNum(cfg, 'btn-hov-shadow-spread') + 'px ' + hexToRgba(csColor(cfg, 'btn-hov-shadow-color'), 0.2);
      if (csOn(cfg, 'btn-hov-glow-en')) btnHov = '0 0 ' + (csNum(cfg, 'btn-hov-glow-int') * 0.5) + 'px ' + hexToRgba(csColor(cfg, 'btn-hov-glow-color'), 0.5) + ', ' + btnHov;
      rs.setProperty('--cs-btn-hov-lift', csOn(cfg, 'btn-hov-anim-en') ? (csNum(cfg, 'btn-hov-lift') + 'px') : '0px');
      rs.setProperty('--cs-btn-hov-bg', csColor(cfg, 'btn-hov-bg') === '#2563eb' ? 'var(--cs-btn-bg, var(--theme))' : csColor(cfg, 'btn-hov-bg'));
      rs.setProperty('--cs-btn-hov-shadow', btnHov);
      rs.setProperty('--cs-btn-hov-stroke', csOn(cfg, 'btn-hov-stroke-en') ? (csNum(cfg, 'btn-hov-stroke-width') + 'px solid ' + csColor(cfg, 'btn-hov-stroke-color')) : 'none');
      var dlgBg = csColor(cfg, 'dlg-bg');
      if (dlgBg && dlgBg !== '#ffffff') rs.setProperty('--cs-dlg-bg', dlgBg); else rs.removeProperty('--cs-dlg-bg');
      var dlgText = csColor(cfg, 'dlg-text');
      if (dlgText && dlgText !== '#111827') rs.setProperty('--cs-dlg-text', dlgText); else rs.removeProperty('--cs-dlg-text');
      rs.setProperty('--cs-dlg-radius', (parseInt(cfg['dlg-radius']) || 16) + 'px');
      rs.setProperty('--cs-dlg-btn-radius', (parseInt(cfg['dlg-btn-radius']) || 16) + 'px');
      var dlgShadow = '0 20px 60px rgba(0,0,0,0.2)';
      if (csOn(cfg, 'dlg-shadow-en')) dlgShadow = csNum(cfg, 'dlg-shadow-x') + 'px ' + csNum(cfg, 'dlg-shadow-y') + 'px ' + csNum(cfg, 'dlg-shadow-size') + 'px ' + csNum(cfg, 'dlg-shadow-spread') + 'px ' + hexToRgba(csColor(cfg, 'dlg-shadow-color'), 0.25);
      if (csOn(cfg, 'dlg-glow-en')) dlgShadow = '0 0 ' + (csNum(cfg, 'dlg-glow-int') * 0.5) + 'px ' + hexToRgba(csColor(cfg, 'dlg-glow-color'), 0.4) + ', ' + dlgShadow;
      if (csOn(cfg, 'dlg-shadow-en') || csOn(cfg, 'dlg-glow-en')) rs.setProperty('--cs-dlg-shadow', dlgShadow); else rs.removeProperty('--cs-dlg-shadow');
      if (csOn(cfg, 'dlg-stroke-en')) rs.setProperty('--cs-dlg-stroke', csNum(cfg, 'dlg-stroke-width') + 'px solid ' + csColor(cfg, 'dlg-stroke-color')); else rs.removeProperty('--cs-dlg-stroke');
      var ntBg = csColor(cfg, 'nt-bg') || '';
      var ntBgOp = parseInt(cfg['nt-bg-opacity']);
      if (isNaN(ntBgOp)) ntBgOp = 100;
      if (ntBg && (ntBg !== '#ffffff' || ntBgOp < 100)) {
        rs.setProperty('--cs-nt-bg', ntBgOp >= 100 ? ntBg : hexA(ntBg, Math.max(0, Math.min(1, ntBgOp / 100))));
        rs.setProperty('--cs-nt-bg-solid', ntBg);
      } else {
        rs.removeProperty('--cs-nt-bg');
        rs.removeProperty('--cs-nt-bg-solid');
      }
      var ntText = csColor(cfg, 'nt-text');
      if (ntText && ntText !== '#111827') rs.setProperty('--cs-nt-text', ntText); else rs.removeProperty('--cs-nt-text');
      rs.setProperty('--cs-nt-radius', (parseInt(cfg['nt-radius']) || 10) + 'px');
      var ntShadow = '0 6px 24px rgba(0,0,0,0.12)';
      if (csOn(cfg, 'nt-shadow-en')) ntShadow = csNum(cfg, 'nt-shadow-x') + 'px ' + csNum(cfg, 'nt-shadow-y') + 'px ' + csNum(cfg, 'nt-shadow-size') + 'px ' + csNum(cfg, 'nt-shadow-spread') + 'px ' + hexToRgba(csColor(cfg, 'nt-shadow-color'), 0.12);
      if (csOn(cfg, 'nt-glow-en')) ntShadow = '0 0 ' + (csNum(cfg, 'nt-glow-int') * 0.5) + 'px ' + hexToRgba(csColor(cfg, 'nt-glow-color'), 0.4) + ', ' + ntShadow;
      if (csOn(cfg, 'nt-shadow-en') || csOn(cfg, 'nt-glow-en')) rs.setProperty('--cs-nt-shadow', ntShadow); else rs.removeProperty('--cs-nt-shadow');
      if (csOn(cfg, 'nt-stroke-en')) rs.setProperty('--cs-nt-stroke', csNum(cfg, 'nt-stroke-width') + 'px solid ' + csColor(cfg, 'nt-stroke-color')); else rs.removeProperty('--cs-nt-stroke');
    }

    window.__applyCardStyle = function (cfg) {
      try { cardStyleApply(cfg || cardStyleLoad()); } catch (e) {}
    };


    var cardStyleApplyRaf = null;
    var cardStyleSaveTimer = null;
    var applyThemeRaf = null;
    function cardStyleScheduleApply() {
      if (cardStyleApplyRaf) return;
      cardStyleApplyRaf = requestAnimationFrame(function() {
        cardStyleApplyRaf = null;
        var cfg = {};
        for (var k in cardStyleDefaults) cfg[k] = cardStyleVal(k);
        cardStyleApply(cfg);
      });
    }
    function cardStyleScheduleSave() {
      clearTimeout(cardStyleSaveTimer);
      cardStyleSaveTimer = setTimeout(function() {
        cardStyleSaveTimer = null;
        var saved = cardStyleSave();
        cardStyleDirty = cardStyleCfgAtOpen ? JSON.stringify(saved) !== JSON.stringify(cardStyleCfgAtOpen) : false;
      }, 400);
    }
    function scheduleApplyTheme() {
      if (applyThemeRaf) return;
      applyThemeRaf = requestAnimationFrame(function() {
        applyThemeRaf = null;
        applyTheme();
      });
    }

    document.querySelectorAll('#card-style-root input, #card-style-adv-view input').forEach(function(inp) {
      inp.addEventListener(inp.type === 'checkbox' ? 'change' : 'input', function() {
        if (inp.type === 'checkbox' && /-en$/.test(inp.id)) updateCardStyleRows(inp);
        if (inp.type !== 'checkbox') {
          if (inp.id === 'card-radius-slider') { var rl = $('card-radius-adv-slider'); if (rl) rl.value = inp.value; }
          else if (inp.id === 'card-radius-adv-slider') { var rm = $('card-radius-slider'); if (rm) rm.value = inp.value; }
          else if (inp.id === 'page-radius-slider') { var rp = $('page-radius-adv-slider'); if (rp) rp.value = inp.value; }
          else if (inp.id === 'page-radius-adv-slider') { var rpm = $('page-radius-slider'); if (rpm) rpm.value = inp.value; }
          else if (inp.id === 'card-level-opacity-slider') {
            var csg = $('opacity-slider');
            if (csg) {
              csg.value = inp.value;
              cardOpacity = parseInt(inp.value);
              var csgv = $('opacity-value');
              if (csgv) csgv.textContent = cardOpacity + '%';
              localStorage.setItem('cardOpacity', cardOpacity);
              scheduleApplyTheme();
            }
          }
        }
        cardStyleLabels(inp);
        cardStyleDirty = true;
        cardStyleScheduleApply();
        cardStyleScheduleSave();
      });
      if (inp.type === 'range') {
        inp.addEventListener('change', function() {
          clearTimeout(cardStyleSaveTimer);
          var saved = cardStyleSave();
          cardStyleLabels();
          cardStyleDirty = cardStyleCfgAtOpen ? JSON.stringify(saved) !== JSON.stringify(cardStyleCfgAtOpen) : false;
        });
      }
    });
    function doCardStyleReset() {
      var cfg = {};
      for (var k in cardStyleDefaults) cfg[k] = cardStyleDefaults[k];
      localStorage.setItem('cardStyleCfg', JSON.stringify(cfg));
      for (var k2 in cardStyleDefaults) cardStyleSetVal(k2, cfg[k2]);
      cardStyleLabels();
      cardStyleApply(cardStyleLoad());
      document.querySelectorAll('#card-style-adv-view input[type=checkbox][id$="-en"]').forEach(function(t2) { updateCardStyleRows(t2); });
      var resetSaved = cardStyleSave();
      cardStyleDirty = cardStyleCfgAtOpen ? JSON.stringify(resetSaved) !== JSON.stringify(cardStyleCfgAtOpen) : false;
      showToast('自定义卡片样式', '已恢复默认设置', 'info', 2000);
    }
    function confirmCardStyleReset() {
      showConfirm('还原默认样式', '确定要还原默认样式吗？').then(function(ok) { if (ok) doCardStyleReset(); });
    }
    var cardStyleResetBtn = $('card-style-reset-btn');
    if (cardStyleResetBtn) cardStyleResetBtn.addEventListener('click', confirmCardStyleReset);
    var cardStyleResetConfirmBtn = $('card-style-reset-confirm-btn');
    if (cardStyleResetConfirmBtn) cardStyleResetConfirmBtn.addEventListener('click', confirmCardStyleReset);
    var cardStylePreviewDlgBtn = $('card-style-preview-dlg-btn');
    var cardStylePreviewDialog = $('card-style-preview-dialog');
    if (cardStylePreviewDlgBtn && cardStylePreviewDialog) {
      var closePreviewDlg = function() { cardStylePreviewDialog.classList.remove('show'); };
      cardStylePreviewDlgBtn.addEventListener('click', function() { cardStylePreviewDialog.classList.add('show'); });
      var pdc = $('card-style-preview-dialog-close');
      var pdo = $('card-style-preview-dialog-ok');
      if (pdc) pdc.addEventListener('click', closePreviewDlg);
      if (pdo) pdo.addEventListener('click', closePreviewDlg);
      cardStylePreviewDialog.addEventListener('click', function(e) { if (e.target === cardStylePreviewDialog) closePreviewDlg(); });
    }
    cardStyleLabels();
    // ===== 启动：从本地存储恢复卡片样式（先填充控件值，再用存储值应用，避免DOM默认值覆盖已保存配置）=====
    var startCfg = cardStyleLoad();
    for (var sck in cardStyleDefaults) cardStyleSetVal(sck, startCfg[sck]);
    cardStyleApply(startCfg);
    var cardStyleRadiusAdv = $('card-radius-adv-slider');
    var cardStyleRadiusMain = $('card-radius-slider');
    if (cardStyleRadiusAdv && cardStyleRadiusMain) cardStyleRadiusAdv.value = cardStyleRadiusMain.value;
    var cardStylePageAdv = $('page-radius-adv-slider');
    var cardStylePageMain = $('page-radius-slider');
    if (cardStylePageAdv && cardStylePageMain) cardStylePageAdv.value = cardStylePageMain.value;
    var cardLevelGlass = $('card-level-opacity-slider');
    var persOpMain = $('opacity-slider');
    if (cardLevelGlass && persOpMain) {
      cardLevelGlass.value = persOpMain.value;
      var cardLevelGlassVal = $('card-level-opacity-value');
      if (cardLevelGlassVal) cardLevelGlassVal.textContent = persOpMain.value + '%';
      cardStyleSave();
      cardStyleApply(cardStyleLoad());
    }
    cardStyleLabels();
    document.querySelectorAll('#card-style-adv-view input[type=checkbox][id$="-en"]').forEach(function(t3) { updateCardStyleRows(t3); });

    $('auto-start-toggle').addEventListener('change', toggleAutoStart);
    var submitMenuToggle = $('submit-context-menu-toggle');
    if (submitMenuToggle) submitMenuToggle.addEventListener('change', function () {
      var want = !!submitMenuToggle.checked;
      if (!API || !API.setSubmitContextMenu) { submitMenuToggle.checked = !want; showToast('提示', '当前环境不支持', 'warning'); return; }
      submitMenuToggle.disabled = true;
      // 注册/移除过程可能耗时数秒（含管理员授权），显示带百分比进度条的常驻通知并随主进程事件更新
      var progBaseTitle = want ? '正在启用右键菜单' : '正在关闭右键菜单';
      var progEl = null;
      try {
        if (typeof window.showToast === 'function') {
          progEl = window.showToast(progBaseTitle + ' · 0%', want ? '正在准备注册右键菜单…' : '正在准备移除右键菜单…', 'download', 0, false);
          if (progEl) {
            progEl.setAttribute('data-key', 'submit-menu-ext');
            var tr0 = progEl.querySelector ? progEl.querySelector('.toast-download-track') : null;
            if (tr0) tr0.style.display = '';
          }
        }
      } catch (e) {}
      var setProgMsg = function (msg, percent) {
        try {
          if (!progEl) return;
          var p = Number(percent);
          if (!isFinite(p)) p = 0;
          p = Math.max(0, Math.min(100, Math.round(p)));
          var te = progEl.querySelector ? progEl.querySelector('.toast-title') : null;
          var el = progEl.querySelector ? progEl.querySelector('.toast-msg') : null;
          var fl = progEl.querySelector ? progEl.querySelector('.toast-download-fill') : null;
          if (te) te.textContent = progBaseTitle + ' · ' + p + '%';
          if (el) el.textContent = String(msg || '');
          if (fl) { fl.style.width = p + '%'; if (p <= 0) fl.classList.add('flow'); else fl.classList.remove('flow'); }
        } catch (e) {}
      };
      var closeProg = function () {
        try { if (progEl) { if (progEl.parentNode) progEl.parentNode.removeChild(progEl); else if (progEl.remove) progEl.remove(); } } catch (e) {}
        progEl = null;
      };
      var offProg = null;
      if (typeof API.onSubmitMenuProgress === 'function') {
        try { offProg = API.onSubmitMenuProgress(function (d) { if (d) setProgMsg(d.message || '', d.percent); }); } catch (e) {}
      }
      var finishProg = function () {
        try { if (typeof offProg === 'function') offProg(); } catch (e) {}
        closeProg();
      };
      API.setSubmitContextMenu(want).then(function (r) {
        submitMenuToggle.disabled = false;
        finishProg();
        if (r && r.ok) {
          showToast('已' + (want ? '启用' : '关闭'), want ? '经典菜单已启用「提交作业」；Win11 主菜单请到 设置→个性化→上下文菜单→应用扩展 开启「作业上传系统右键菜单」' : '已关闭「提交作业」右键菜单', 'success', want ? 6000 : 3000);
        } else {
          submitMenuToggle.checked = !want;
          showToast('失败', (r && r.msg) || '设置右键菜单失败', 'error', 7000, true);
        }
      }).catch(function (e) {
        submitMenuToggle.disabled = false;
        submitMenuToggle.checked = !want;
        finishProg();
        showToast('失败', (e && e.message) || '设置右键菜单失败', 'error', 7000, true);
      });
    });
    $('maximize-start-toggle').addEventListener('change', toggleMaximizeStart);
    $('fullscreen-start-toggle').addEventListener('change', toggleFullscreenStart);

    initLocalXxtCredsEditor();

    var settingsTabs = document.querySelectorAll('.settings-tab');
    for (var si = 0; si < settingsTabs.length; si++) {
      settingsTabs[si].addEventListener('click', function() {
        var tabName = this.getAttribute('data-tab');
        for (var sj = 0; sj < settingsTabs.length; sj++) {
          settingsTabs[sj].classList.remove('active');
        }
        this.classList.add('active');
        var panels = document.querySelectorAll('.settings-panel');
        for (var sk = 0; sk < panels.length; sk++) {
          panels[sk].classList.remove('active');
        }
        var panel = document.getElementById('panel-' + tabName);
        if (panel) panel.classList.add('active');
        if (tabName === 'storage') initStoragePanel();
        if (tabName === 'mc') {
          initMcSettingsPanel();
          if (typeof window.__mcJavaRefresh === 'function') window.__mcJavaRefresh();
        }
      });
    }

    var mcSettingsInited_ = false;
    function initMcSettingsPanel() {
      if (mcSettingsInited_) return;
      mcSettingsInited_ = true;
      var concInp = $('mc-dl-concurrency');
      var javaSel = $('mc-java-select');
      var instSel = $('mc-java-inst-select');
      var pickBtn = $('mc-java-pick-btn');
      if (!concInp || !javaSel || !instSel) return;
      var mcJavaList = [];
      var mcInstFolder = '';
      try { mcInstFolder = localStorage.getItem('mcActiveFolder') || ''; } catch (e) {}
      var mcCurVid = '';
      var fillJavaOptions = function(javaHome) {
        var cur = String(javaHome || '').toLowerCase();
        var opts = '<option value="">自动选择（按实例版本匹配）</option>';
        var found = false;
        for (var i = 0; i < mcJavaList.length; i++) {
          var j = mcJavaList[i];
          if (!j || !j.home) continue;
          var label = (j.ver || 'Java ' + (j.major || '?')) + ' - ' + j.home;
          var v = String(j.home).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
          var sel = (cur && String(j.home).toLowerCase() === cur) ? ' selected' : '';
          if (sel) found = true;
          opts += '<option value="' + v + '"' + sel + '>' + label + '</option>';
        }
        if (cur && !found) {
          var mv = String(javaHome).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
          opts += '<option value="' + mv + '" selected>手动 - ' + javaHome + '</option>';
        }
        javaSel.innerHTML = opts;
      };
      var loadInstJava = function(vid) {
        mcCurVid = vid || '';
        if (!mcInstFolder || !mcCurVid || !API.mcGetInstanceJava) { fillJavaOptions(''); return; }
        API.mcGetInstanceJava({ folderPath: mcInstFolder, versionId: mcCurVid }).then(function(r) {
          if (!r || !r.ok || mcCurVid !== vid) return;
          if (r.javaList) mcJavaList = r.javaList;
          fillJavaOptions(r.javaHome || '');
        }).catch(function() {});
      };
      if (API.mcGetLauncherSettings) API.mcGetLauncherSettings().then(function(s) {
        if (!s) return;
        concInp.value = s.concurrency || 128;
        mcJavaList = s.javaList || [];
        fillJavaOptions('');
      }).catch(function() {});
      var loadInsts = function() {
        if (!mcInstFolder || !API.mcReadInstances) {
          instSel.innerHTML = '<option value="">未选择游戏目录</option>';
          fillJavaOptions('');
          return;
        }
        API.mcReadInstances(mcInstFolder).then(function(res) {
          var list = Array.isArray(res) ? res : [];
          if (!list.length) { instSel.innerHTML = '<option value="">暂无实例</option>'; fillJavaOptions(''); return; }
          var html = '';
          for (var i = 0; i < list.length; i++) {
            var id = String(list[i].id || '');
            if (!id) continue;
            html += '<option value="' + id.replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '">' + id + '</option>';
          }
          instSel.innerHTML = html;
          loadInstJava(instSel.value || '');
        }).catch(function() {});
      };
      loadInsts();
      instSel.addEventListener('change', function() { loadInstJava(instSel.value || ''); });
      concInp.addEventListener('change', function() {
        if (API.mcSetLauncherSettings) API.mcSetLauncherSettings({ concurrency: parseInt(concInp.value, 10) || 128 });
      });
      javaSel.addEventListener('change', function() {
        if (!API.mcSetInstanceJava || !mcInstFolder || !mcCurVid) return;
        var v = javaSel.value || '';
        API.mcSetInstanceJava({ folderPath: mcInstFolder, versionId: mcCurVid, javaHome: mcInstFolder ? v : '' }).then(function(r) {
          if (r && r.ok === false) { if (typeof toast === 'function') toast('失败', r.msg || '保存失败', 'error', 3000, true); return; }
          if (typeof toast === 'function') toast('已保存', v ? ('实例 ' + mcCurVid + ' 已指定 Java') : ('实例 ' + mcCurVid + ' 已改回自动匹配 Java'), 'success', 2200, false);
        }).catch(function() {});
      });
      if (pickBtn) pickBtn.addEventListener('click', function() {
        if (!API.mcPickJavaDir) { if (typeof toast === 'function') toast('提示', '当前环境不支持选择 Java 目录', 'warning', 3000, true); return; }
        API.mcPickJavaDir().then(function(r) {
          if (!r || r.canceled) return;
          if (!r.ok) { if (typeof toast === 'function') toast('无效目录', r.msg || '所选目录不是有效的 Java 目录', 'warning', 3500, true); return; }
          var exists = false;
          for (var i = 0; i < mcJavaList.length; i++) {
            if (mcJavaList[i] && String(mcJavaList[i].home).toLowerCase() === String(r.home).toLowerCase()) { exists = true; break; }
          }
          if (!exists) mcJavaList.push({ home: r.home, ver: r.ver, major: r.major });
          fillJavaOptions(r.home);
          if (mcInstFolder && mcCurVid && API.mcSetInstanceJava) {
            API.mcSetInstanceJava({ folderPath: mcInstFolder, versionId: mcCurVid, javaHome: r.home }).then(function() {
              if (typeof toast === 'function') toast('已设置', '实例 ' + mcCurVid + ' 使用 Java ' + (r.ver || r.major || ''), 'success', 2500, false);
            }).catch(function() {});
          } else if (typeof toast === 'function') {
            toast('提示', '已添加该 Java，请先选择实例再保存', 'info', 2500, false);
          }
        }).catch(function() {});
      });
      if (typeof setupIpCustomSelector === 'function') {
        setupIpCustomSelector('mc-java-inst-select-btn', 'mc-java-inst-select-menu', 'mc-java-inst-select');
        setupIpCustomSelector('mc-java-select-btn', 'mc-java-select-menu', 'mc-java-select');
      }
      window.__mcJavaRefresh = function() {
        var nf = '';
        try { nf = localStorage.getItem('mcActiveFolder') || ''; } catch (e) {}
        if (nf !== mcInstFolder) mcInstFolder = nf;
        if (API.mcGetLauncherSettings) API.mcGetLauncherSettings().then(function(s) {
          if (!s) return;
          mcJavaList = s.javaList || [];
          if (mcCurVid && mcInstFolder && API.mcGetInstanceJava) loadInstJava(mcCurVid);
          else fillJavaOptions('');
        }).catch(function() {});
        loadInsts();
      };
    }
    // 储存面板
    function formatBytes(bytes) {
      if (!bytes || bytes < 0) return '--';
      var units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
      var i = 0;
      var v = bytes;
      while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
      return v.toFixed(v >= 100 ? 0 : v >= 10 ? 1 : 2) + ' ' + units[i];
    }
    var storageInited_ = false;
    function initStoragePanel() {
      if (storageInited_ || !$('panel-storage')) return;
      storageInited_ = true;
      loadStoragePanel();
      var clearBtn = $('storage-clear-btn');
      if (clearBtn) clearBtn.addEventListener('click', function() {
        showConfirm('清理缓存', '确定清理缓存吗？不影响 Cookies 与登录状态。', '清理').then(function(ok) {
          if (!ok) return;
          clearBtn.disabled = true;
          clearBtn.textContent = '清理中...';
          API.clearStorageCache().then(function(cleared) {
            clearBtn.disabled = false;
            clearBtn.textContent = '已清理 ' + formatBytes(cleared);
            var szEl = $('donut-center-size');
            var txtEl = $('donut-center-txt');
            if (szEl) szEl.textContent = '正在计算...';
            if (txtEl) txtEl.textContent = '作业上传系统占储存--%';
            loadStoragePanel();
          }).catch(function() {
            clearBtn.disabled = false;
            clearBtn.textContent = '清理';
          });
        });
      });
    }
    function loadStoragePanel() {
      var pie = $('storage-pie');
      var donut = $('app-donut');
      var sysUsedArc = $('sys-used-arc');
      var sysAppArc = $('sys-app-arc');
      var sysDetail = $('sys-disk-detail');
      var diskPctEl = $('donut-disk-pct');
      var diskFreeEl = $('donut-disk-free');
      var appSizeEl = $('donut-center-size');
      var appPctEl = $('donut-center-txt');
      var appSub = $('app-chart-sub');
      var diskText = $('storage-disk-text');
      var disk = null;
      var clearBtn = $('storage-clear-btn');
      var detailKeys = ['appfiles', 'cache', 'vpn', 'java', 'config', 'mmd', 'ai', 'bg', 'cookies', 'ffmpeg', 'llama'];
      var sliceMeta = [
        { key: 'appfiles', name: 'APP数据文件', color: '#4e8df5' },
        { key: 'cache', name: 'APP缓存', color: '#f5a623' },
        { key: 'vpn', name: 'VPN (Clash)', color: '#3ccb7f' },
        { key: 'java', name: 'Java', color: '#e86a6a' },
        { key: 'config', name: '配置文件', color: '#9b7bf7' },
        { key: 'mmd', name: 'MMD', color: '#2bb6c9' },
        { key: 'ai', name: 'AI对话', color: '#f27ba8' },
        { key: 'bg', name: '背景文件', color: '#c9a227' },
        { key: 'cookies', name: 'Cookies', color: '#7c8fa6' },
        { key: 'ffmpeg', name: 'ffmpeg', color: '#22c55e' },
        { key: 'llama', name: '本地大模型', color: '#f97316' }
      ];
      var baseSize = '--', basePct = '--', baseSub = '--';
      var sliceInfo = {};
      var C = 2 * Math.PI * 52;
      if (clearBtn) clearBtn.disabled = true;
      function setItem(key, bytes, total) {
        var v = $('storage-' + key + '-text');
        var p = $('storage-' + key + '-pct');
        if (v) v.textContent = formatBytes(bytes || 0);
        if (p) p.textContent = (total > 0 ? ((bytes || 0) / total * 100).toFixed(1) : '0.0') + '%';
      }
      function setPieHover(key) {
        if (pie) {
          var slices = pie.querySelectorAll('.donut-slice');
          for (var i = 0; i < slices.length; i++) {
            slices[i].classList.toggle('hovered', slices[i].getAttribute('data-key') === key);
          }
        }
        if (donut) donut.classList.toggle('pie-hover', !!key && !!sliceInfo[key]);
        var info = key ? sliceInfo[key] : null;
        if (info) {
          if (appSizeEl) appSizeEl.textContent = info.pct + '%';
          if (appPctEl) appPctEl.textContent = info.name;
          if (appSub) appSub.textContent = formatBytes(info.bytes);
        } else {
          if (appSizeEl) appSizeEl.textContent = baseSize;
          if (appPctEl) appPctEl.textContent = basePct;
          if (appSub) appSub.textContent = baseSub;
        }
      }
      function renderPie(u) {
        if (!pie) return;
        var vals = sliceMeta.map(function(m) {
          var bytes = m.key === 'appfiles' ? (u && u.appFiles) : (u && u[m.key]);
          return { key: m.key, name: m.name, color: m.color, bytes: Math.max(0, bytes || 0) };
        });
        var sum = vals.reduce(function(a, b) { return a + b.bytes; }, 0);
        var cx = 80, cy = 80, R = 64, r = 38;
        sliceInfo = {};
        if (sum <= 0) {
          pie.innerHTML = '<circle class="donut-loading-ring" cx="80" cy="80" r="51"></circle>';
          return;
        }
        var html = '';
        var gapAng = 0.04;
        var start = -Math.PI / 2;
        var usable = Math.PI * 2 - gapAng * vals.length;
        vals.forEach(function(v) {
          if (v.bytes <= 0) return;
          var ang = v.bytes / sum * usable;
          if (ang <= 0.0002) return;
          var a0 = start + gapAng / 2, a1 = a0 + ang;
          var ox0 = cx + R * Math.cos(a0), oy0 = cy + R * Math.sin(a0);
          var ox1 = cx + R * Math.cos(a1), oy1 = cy + R * Math.sin(a1);
          var ix0 = cx + r * Math.cos(a0), iy0 = cy + r * Math.sin(a0);
          var ix1 = cx + r * Math.cos(a1), iy1 = cy + r * Math.sin(a1);
          var large = ang > Math.PI ? 1 : 0;
          var d = 'M' + ox0.toFixed(2) + ' ' + oy0.toFixed(2) +
            ' A' + R + ' ' + R + ' 0 ' + large + ' 1 ' + ox1.toFixed(2) + ' ' + oy1.toFixed(2) +
            ' L' + ix1.toFixed(2) + ' ' + iy1.toFixed(2) +
            ' A' + r + ' ' + r + ' 0 ' + large + ' 0 ' + ix0.toFixed(2) + ' ' + iy0.toFixed(2) + ' Z';
          var pct = (v.bytes / sum * 100).toFixed(1);
          sliceInfo[v.key] = { name: v.name, bytes: v.bytes, pct: pct };
          html += '<path class="donut-slice" data-key="' + v.key + '" d="' + d + '" fill="' + v.color + '"></path>';
          start = a1;
        });
        pie.innerHTML = html;
        var slices = pie.querySelectorAll('.donut-slice');
        for (var i = 0; i < slices.length; i++) {
          (function(sl) {
            var k = sl.getAttribute('data-key');
            sl.addEventListener('mouseenter', function() { setPieHover(k); });
            sl.addEventListener('mouseleave', function() { setPieHover(''); });
          })(slices[i]);
        }
      }
      var cardsWrap = document.querySelector('.storage-cards');
      if (cardsWrap) {
        cardsWrap.onmouseover = function(e) {
          var c = e.target && e.target.closest ? e.target.closest('[data-slice]') : null;
          if (c) setPieHover(c.getAttribute('data-slice'));
        };
        cardsWrap.onmouseout = function(e) {
          var c = e.target && e.target.closest ? e.target.closest('[data-slice]') : null;
          if (!c) return;
          var to = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest('[data-slice]') : null;
          if (!to) setPieHover('');
        };
      }
      API.getStorageDiskInfo().then(function(d) {
        disk = d || null;
        if (disk && disk.total > 0) {
          var usedPct = (disk.used / disk.total) * 100;
          if (diskText) diskText.textContent = usedPct.toFixed(2) + '%';
          if (sysUsedArc) sysUsedArc.style.strokeDasharray = (usedPct / 100 * C).toFixed(2) + ' ' + C.toFixed(2);
          if (diskPctEl) diskPctEl.textContent = '磁盘占用 ' + usedPct.toFixed(1) + '%';
          var freeB = disk.free != null ? disk.free : Math.max(0, disk.total - disk.used);
          if (diskFreeEl) diskFreeEl.textContent = '可用 ' + formatBytes(freeB);
          if (sysDetail) sysDetail.textContent = '已用 ' + formatBytes(disk.used) + ' / 共 ' + formatBytes(disk.total);
        } else {
          if (diskText) diskText.textContent = '无法读取磁盘信息';
          if (diskPctEl) diskPctEl.textContent = '磁盘占用 --';
          if (diskFreeEl) diskFreeEl.textContent = '可用空间 --';
          if (sysDetail) sysDetail.textContent = '已用 -- / 共 --';
        }
        return API.getStorageDetail();
      }).then(function(u) {
        u = u || {};
        var total = u.total || 0;
        setItem('appfiles', u.appFiles, total);
        setItem('cache', u.cache, total);
        setItem('vpn', u.vpn, total);
        setItem('java', u.java, total);
        setItem('config', u.config, total);
        setItem('mmd', u.mmd, total);
        setItem('ai', u.ai, total);
        setItem('bg', u.bg, total);
        setItem('cookies', u.cookies, total);
        setItem('ffmpeg', u.ffmpeg, total);
        setItem('llama', u.llama, total);
        var appPct = (disk && disk.total > 0) ? (total / disk.total) * 100 : 0;
        if (sysAppArc && disk && disk.total > 0) sysAppArc.style.strokeDasharray = (appPct / 100 * C).toFixed(2) + ' ' + C.toFixed(2);
        baseSize = formatBytes(total);
        basePct = '占储存 ' + appPct.toFixed(2) + '%';
        baseSub = '悬停查看分类详情';
        if (appSizeEl) appSizeEl.textContent = baseSize;
        if (appPctEl) appPctEl.textContent = basePct;
        if (appSub) appSub.textContent = baseSub;
        renderPie(u);
      }).catch(function() {
        detailKeys.forEach(function(k) {
          var v = $('storage-' + k + '-text'); if (v) v.textContent = '计算失败';
          var p = $('storage-' + k + '-pct'); if (p) p.textContent = '--';
        });
        if (appSub) appSub.textContent = '计算失败';
      }).then(function() {
        if (clearBtn) clearBtn.disabled = false;
      });
    }

    // 关于面板
    var agreementBtn_ = $('about-agreement-btn');
    if (agreementBtn_) {
      agreementBtn_.addEventListener('click', function() {
        var m = $('about-agreement-modal');
        if (m) m.classList.add('show');
      });
    }
    var agreementClose_ = $('about-agreement-close');
    if (agreementClose_) {
      agreementClose_.addEventListener('click', function() {
        var m = $('about-agreement-modal');
        if (m) m.classList.remove('show');
      });
    }
    var agreementModal_ = $('about-agreement-modal');
    if (agreementModal_) {
      agreementModal_.addEventListener('click', function(e) {
        if (e.target === agreementModal_) agreementModal_.classList.remove('show');
      });
    }
    var feedbackBtn_ = $('about-feedback-btn');
    if (feedbackBtn_) {
      feedbackBtn_.addEventListener('click', function() {
        if (window.electronAPI && window.electronAPI.openExternal) {
          window.electronAPI.openExternal('https://github.com/anghaoyu16/upload_system_client/issues');
        } else {
          window.open('https://github.com/anghaoyu16/upload_system_client/issues', '_blank');
        }
      });
    }
    var sponsorBtn_ = $('about-sponsor-btn');
    if (sponsorBtn_) {
      sponsorBtn_.addEventListener('click', function() {
        var url = 'https://afdian.com/a/anghaoyu16';
        if (window.electronAPI && window.electronAPI.openExternal) window.electronAPI.openExternal(url);
        else window.open(url, '_blank');
      });
    }

    var fpsIndicator = $('fps-indicator');
    var showFpsToggle = $('show-fps-toggle');
    if (showFpsToggle) {
      var showFpsEnabled = localStorage.getItem('showFpsEnabled') === 'true';
      showFpsToggle.checked = showFpsEnabled;
      var fpsFrames = 0;
      var fpsLastTime = 0;
      var fpsRaf = null;
      function fpsTick() {
        fpsFrames++;
        var now = performance.now();
        if (fpsLastTime === 0) fpsLastTime = now;
        if (now - fpsLastTime >= 1000) {
          var fps = Math.round(fpsFrames * 1000 / (now - fpsLastTime));
          if (fpsIndicator) fpsIndicator.textContent = 'FPS:' + fps;
          fpsFrames = 0;
          fpsLastTime = now;
        }
        fpsRaf = requestAnimationFrame(fpsTick);
      }
      function fpsStart() {
        if (fpsIndicator) {
          fpsIndicator.style.display = '';
          fpsIndicator.textContent = 'FPS:--';
        }
        fpsFrames = 0;
        fpsLastTime = 0;
        if (fpsRaf) cancelAnimationFrame(fpsRaf);
        fpsRaf = requestAnimationFrame(fpsTick);
      }
      function fpsStop() {
        if (fpsRaf) cancelAnimationFrame(fpsRaf);
        fpsRaf = null;
        if (fpsIndicator) {
          fpsIndicator.textContent = 'FPS:--';
          fpsIndicator.style.display = 'none';
        }
      }
      if (showFpsEnabled) fpsStart();
      showFpsToggle.addEventListener('change', function() {
        var enabled = showFpsToggle.checked;
        localStorage.setItem('showFpsEnabled', enabled);
        if (enabled) fpsStart(); else fpsStop();
      });
    }

    var wlReconnectToggle = $('wl-reconnect-limit-toggle');
    var wlReconnectInput = $('wl-reconnect-limit-input');
    if (wlReconnectToggle && wlReconnectInput) {
      var rcEnabled = localStorage.getItem('wlReconnectLimitEnabled') === 'true';
      var rcCount = parseInt(localStorage.getItem('wlReconnectLimitCount') || '5', 10);
      wlReconnectToggle.checked = rcEnabled;
      wlReconnectInput.value = rcCount;
      wlReconnectInput.disabled = !rcEnabled;
      wlReconnectToggle.addEventListener('change', function() {
        var on = wlReconnectToggle.checked;
        wlReconnectInput.disabled = !on;
        localStorage.setItem('wlReconnectLimitEnabled', on);
        localStorage.setItem('wlReconnectLimitCount', wlReconnectInput.value || '5');
        wlTreeResetAll();
      });
      wlReconnectInput.addEventListener('input', function() {
        localStorage.setItem('wlReconnectLimitCount', wlReconnectInput.value || '5');
      });
    }

    var highPerfToggle = $('high-performance-toggle');
    if (highPerfToggle) {
      if (API && API.getHighPerformance) {
        API.getHighPerformance().then(function(enabled) {
          highPerfToggle.checked = !!enabled;
        });
      }
      highPerfToggle.addEventListener('change', async function() {
        var enabled = highPerfToggle.checked;
        var action = enabled ? '开启' : '关闭';
        var ok = await showConfirm('高性能模式', action + '高性能模式需要重新启动应用才能生效，确定' + action + '并立即重新启动吗？');
        if (!ok) {
          highPerfToggle.checked = !enabled;
          return;
        }
        if (API && API.setHighPerformance) {
          var saved = await API.setHighPerformance(enabled);
          highPerfToggle.checked = !!saved;
        }
        if (API && API.relaunchApp) {
          API.relaunchApp();
        }
      });
    }

    $('esc-hide-toggle').addEventListener('change', () => {
      const enabled = $('esc-hide-toggle').checked;
      localStorage.setItem('escHideEnabled', enabled);
      if (API && API.setEscHideEnabled) API.setEscHideEnabled(enabled);
    });

    var transparentToggle = $('window-transparent-toggle');
    if (transparentToggle) {
      var bgTransEnabled = localStorage.getItem('bgTransparentEnabled') === 'true';
      transparentToggle.checked = bgTransEnabled;
      if (bgTransEnabled) document.body.classList.add('with-bg');
      transparentToggle.addEventListener('change', async function() {
        var enabled = transparentToggle.checked;
        localStorage.setItem('bgTransparentEnabled', enabled);
        if (enabled) {
          document.body.classList.add('with-bg');
          if (API && API.setWindowTransparent) await API.setWindowTransparent(true);
        } else {
          var _hasBg = (bgType !== 'none' && bgPath);
          if (!(_hasBg || acrylicEnabled)) document.body.classList.remove('with-bg');
          if (API && API.setWindowTransparent) await API.setWindowTransparent(false);
        }
        applyBackground();
      });
    }

    var opacitySlider = $('window-opacity-slider');
    var opacityValueEl = $('window-opacity-value');
    if (opacitySlider && API && API.getWindowOpacity) {
      API.getWindowOpacity().then(function(val) {
        var pct = Math.round(val * 100);
        opacitySlider.value = pct;
        if (opacityValueEl) opacityValueEl.textContent = pct + '%';
      }).catch(function() {});
      opacitySlider.addEventListener('input', function() {
        var pct = parseInt(this.value);
        if (opacityValueEl) opacityValueEl.textContent = pct + '%';
        if (API && API.setWindowOpacity) {
          API.setWindowOpacity(pct / 100);
        }
      });
    }

    var appOpacitySlider = $('appearance-window-opacity-slider');
    var appOpacityValueEl = $('appearance-window-opacity-value');
    if (appOpacitySlider && API && API.getWindowOpacity) {
      API.getWindowOpacity().then(function(val) {
        var pct = Math.round(val * 100);
        appOpacitySlider.value = pct;
        if (appOpacityValueEl) appOpacityValueEl.textContent = pct + '%';
      }).catch(function() {});
      appOpacitySlider.addEventListener('input', function() {
        var pct = parseInt(this.value);
        if (appOpacityValueEl) appOpacityValueEl.textContent = pct + '%';
        if (API && API.setWindowOpacity) {
          API.setWindowOpacity(pct / 100);
        }
        var devSlider = $('window-opacity-slider');
        var devValue = $('window-opacity-value');
        if (devSlider) devSlider.value = pct;
        if (devValue) devValue.textContent = pct + '%';
      });
    }

    var titlebar = document.getElementById('titlebar');
    if (titlebar && API && API.isMaximized) {
      titlebar.addEventListener('dblclick', async function(e) {
        if (e.target.closest('button')) return;
        if (API && API.maximize) API.maximize();
      });
    }

    var clickThroughToggle = $('window-clickthrough-toggle');
    if (clickThroughToggle && API && API.getWindowClickThrough) {
      API.getWindowClickThrough().then(function(enabled) {
        clickThroughToggle.checked = enabled;
      }).catch(function() {});
      clickThroughToggle.addEventListener('change', async function() {
        var enabled = clickThroughToggle.checked;
        if (API && API.setWindowClickThrough) {
          await API.setWindowClickThrough(enabled);
        }
      });
      if (API && API.onClickThroughStateChanged) {
        API.onClickThroughStateChanged(function(enabled) {
          var t = $('window-clickthrough-toggle');
          if (t) t.checked = !!enabled;
        });
      }
    }

    var copyHwToggle = $('show-copy-homework-toggle');
    if (copyHwToggle) {
      copyHwToggle.checked = localStorage.getItem('showCopyHomework') === 'true';
      copyHwToggle.addEventListener('change', function() {
        localStorage.setItem('showCopyHomework', copyHwToggle.checked ? 'true' : 'false');
      });
    }

    console.log('[demo-init] demoToggle exists=' + !!document.getElementById('demo-mode-toggle'));
    var demoToggle = $('demo-mode-toggle');
    if (demoToggle) {
      demoToggle.checked = localStorage.getItem('demoMode') === 'true';
      if (demoToggle.checked) document.body.classList.add('demo-mode');
      demoToggle.addEventListener('change', function() {
        localStorage.setItem('demoMode', demoToggle.checked ? 'true' : 'false');
        document.body.classList.toggle('demo-mode', demoToggle.checked);
        if (demoToggle.checked && typeof bindDemoPointerEvents === 'function') bindDemoPointerEvents();
        if (!demoToggle.checked) demoCursor.style.display = 'none';
        if (demoCursorSizeItem) demoCursorSizeItem.style.display = demoToggle.checked ? 'flex' : 'none';
        if (demoCursorDisableItem) demoCursorDisableItem.style.display = demoToggle.checked ? 'flex' : 'none';
        if (demoCursorJumpItem) demoCursorJumpItem.style.display = demoToggle.checked ? 'flex' : 'none';
        if (demoCursorSmoothItem) demoCursorSmoothItem.style.display = (demoToggle.checked && demoCursorJumpToggle && demoCursorJumpToggle.checked) ? 'flex' : 'none';
      });
      var demoCursor = document.createElement('div');
      demoCursor.id = 'demo-cursor';
      demoCursor.innerHTML = '<i class="fa-solid fa-arrow-pointer"></i>';
      document.body.appendChild(demoCursor);
      var demoCursorDisableItem = $('demo-cursor-disable-item');
      var demoCursorDisableToggle = $('demo-cursor-disable-toggle');
      var demoCursorJumpItem = $('demo-cursor-jump-item');
      var demoCursorJumpToggle = $('demo-cursor-jump-toggle');
      var demoCursorJumpEnabled = false;
      if (demoCursorDisableToggle) {
        demoCursorDisableToggle.checked = localStorage.getItem('demoCursorDisabled') === 'true';
        var applyCursorDisabled = function() {
          var disabled = demoCursorDisableToggle.checked;
          localStorage.setItem('demoCursorDisabled', disabled ? 'true' : 'false');
          document.body.classList.toggle('demo-native-cursor', disabled);
          if (disabled) demoCursor.style.display = 'none';
          if (disabled && demoCursorJumpToggle) {
            demoCursorJumpToggle.checked = false;
            demoCursorJumpEnabled = false;
            document.body.classList.remove('demo-cursor-jump');
            localStorage.setItem('demoCursorJump', 'false');
          }
        };
        demoCursorDisableToggle.addEventListener('change', applyCursorDisabled);
        applyCursorDisabled();
      }
      if (demoCursorJumpToggle) {
        demoCursorJumpToggle.checked = localStorage.getItem('demoCursorJump') === 'true';
        var applyCursorJump = function() {
          var jump = demoCursorJumpToggle.checked;
          demoCursorJumpEnabled = jump;
          localStorage.setItem('demoCursorJump', jump ? 'true' : 'false');
          document.body.classList.toggle('demo-cursor-jump', jump);
          if (demoCursorSmoothItem) demoCursorSmoothItem.style.display = (jump && demoToggle.checked) ? 'flex' : 'none';
          if (jump) {
            if (demoCursorDisableToggle) demoCursorDisableToggle.checked = false;
            document.body.classList.remove('demo-native-cursor');
            localStorage.setItem('demoCursorDisabled', 'false');
            demoCursor.style.display = 'none';
          }
        };
        demoCursorJumpToggle.addEventListener('change', applyCursorJump);
        applyCursorJump();
      }
      if (demoCursorDisableItem && demoToggle.checked) demoCursorDisableItem.style.display = 'flex';
      if (demoCursorJumpItem && demoToggle.checked) demoCursorJumpItem.style.display = 'flex';
      var demoCursorSizeItem = $('demo-cursor-size-item');
      var demoCursorSizeInput = $('demo-cursor-size-input');
      var demoCursorSizeVal = $('demo-cursor-size-val');
      if (demoCursorSizeItem && demoToggle.checked) demoCursorSizeItem.style.display = 'flex';
      if (demoCursorSizeInput) {
        demoCursorSizeInput.value = localStorage.getItem('demoCursorSize') || '1';
        var applyCursorSize = function() {
          var v = parseInt(demoCursorSizeInput.value, 10) || 1;
          localStorage.setItem('demoCursorSize', v);
          if (demoCursorSizeVal) demoCursorSizeVal.textContent = v;
          demoCursor.style.setProperty('--demo-cursor-size', (20 + (v - 1) * 6) + 'px');
        };
        demoCursorSizeInput.addEventListener('input', applyCursorSize);
        applyCursorSize();
      }
      var demoCursorSmoothItem = $('demo-cursor-smooth-item');
      var demoCursorSmoothInput = $('demo-cursor-smooth-input');
      var demoCursorSmoothVal = $('demo-cursor-smooth-val');
      var demoCursorSmooth = parseFloat(localStorage.getItem('demoCursorSmooth')) || 0.1;
      if (demoCursorSmoothInput) {
        demoCursorSmoothInput.value = demoCursorSmooth;
        var applyCursorSmooth = function() {
          demoCursorSmooth = parseFloat(demoCursorSmoothInput.value) || 0.1;
          localStorage.setItem('demoCursorSmooth', demoCursorSmooth);
          if (demoCursorSmoothVal) demoCursorSmoothVal.textContent = demoCursorSmooth.toFixed(1) + 's';
          document.body.dataset.demoSmooth = demoCursorSmooth;
        };
        demoCursorSmoothInput.addEventListener('input', applyCursorSmooth);
        applyCursorSmooth();
      }
      document.body.dataset.demoJs || (document.body.dataset.demoJs = 'v-delegation');
      document.body.dataset.demoSmooth = document.body.dataset.demoSmooth || demoCursorSmooth;
      if (demoCursorSmoothItem && demoToggle.checked && demoCursorJumpEnabled) demoCursorSmoothItem.style.display = 'flex';
      var demoPointerBound = false;
      var bindDemoPointerEvents = function() {
        if (demoPointerBound) return;
        demoPointerBound = true;
      var lastMouseX = 0, lastMouseY = 0;
      document.addEventListener('pointermove', function(e) {
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        if (!document.body.classList.contains('demo-mode') || document.body.classList.contains('demo-native-cursor') || demoCursorJumpEnabled) return;
        demoCursor.style.transition = 'none';
        demoCursor.style.display = 'block';
        demoCursor.style.left = e.clientX + 'px';
        demoCursor.style.top = e.clientY + 'px';
      });
      console.log('[DEMO-DBG] logic v2 LOADED jump=' + demoCursorJumpEnabled);
      document.addEventListener('click', function(e) {
        if (!document.body.classList.contains('demo-mode') || !demoCursorJumpEnabled) return;
        var sldHit = e.target && e.target.closest ? e.target.closest('input[type=range]') : null;
        console.log('[DEMO-DBG](click) tx=' + e.clientX + ',' + e.clientY + ' sldHit=' + !!sldHit + ' dragged=' + _sldDragged + ' cur=' + demoCursor.style.left + ',' + demoCursor.style.top);
        if (_sldDragged) {
          _sldDragged = false;
          _sldHitThumb = false;
          _sldTarget = null;
          return;
        }
        if (_dragFollowed) {
          _dragFollowed = false;
          return;
        }
        _sldDragged = false;
        _sldHitThumb = false;
        var tx = e.clientX, ty = e.clientY;
        if (_sldTarget) {
          tx = _sldTarget.nx;
          ty = _sldTarget.ny;
        }
        _sldTarget = null;
        var restX = parseInt(demoCursor.style.left, 10);
        var restY = parseInt(demoCursor.style.top, 10);
        demoCursor.style.display = 'block';
        if (isNaN(restX) || isNaN(restY)) {
          console.log('[DEMO-DBG](click) rest NaN -> snap to click point');
          demoCursor.style.transition = 'none';
          demoCursor.style.left = tx + 'px';
          demoCursor.style.top = ty + 'px';
          return;
        }
        if (restX === tx && restY === ty) {
          console.log('[DEMO-DBG](click) rest==target NO-ANIM rest=' + restX + ',' + restY);
          return;
        }
        demoCursor.style.transition = 'left ' + demoCursorSmooth + 's ease-in-out, top ' + demoCursorSmooth + 's ease-in-out';
        demoCursor.style.left = tx + 'px';
        demoCursor.style.top = ty + 'px';
        console.log('[DEMO-DBG](click) ANIMATE ' + restX + ',' + restY + ' -> ' + tx + ',' + ty);
      }, true);
      var demoCursorDragging = false;
      var _dragFollowed = false;
      var _dragMode = 0;
      var _downX = 0, _downY = 0;
      var _sld = null, _sldY = 0, _sldDragged = false, _sldHitThumb = false, _sldTarget = null, _sc = null;
      var _scY0 = 0, _scX0 = 0, _scTop0 = 0, _scLeft0 = 0;
      function _sldMove() {
        if (!_sld || !document.body.classList.contains('demo-mode')) return;
        var min = parseFloat(_sld.min) || 0, max = parseFloat(_sld.max) || 100;
        var r = _sld.getBoundingClientRect();
        var ratio = max === min ? 0 : ((parseFloat(_sld.value) || 0) - min) / (max - min);
        var SLD_THUMB = 18;
        var nx = r.left + SLD_THUMB / 2 + ratio * Math.max(r.width - SLD_THUMB, 1) + 8;
        var my = (typeof lastMouseY === 'number' && lastMouseY > 0) ? lastMouseY : Math.round(r.top + r.height / 2);
        var ny = Math.round(my);
        var moved = !demoCursorDragging || Math.abs(lastMouseX - _downX) > 4 || Math.abs(lastMouseY - _downY) > 4;
        console.log('[DEMO-DBG](sldMove) v=' + _sld.value + ' rect=' + Math.round(r.left) + ',' + Math.round(r.top) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' ratio=' + ratio.toFixed(3) + ' moved=' + moved + ' -> ' + Math.round(nx) + ',' + Math.round(ny));
        if (moved) {
          _sldDragged = true;
          _sldTarget = null;
          if (demoCursorJumpEnabled) {
            demoCursor.style.transition = 'none';
            demoCursor.style.display = 'block';
            demoCursor.style.left = nx + 'px';
            demoCursor.style.top = ny + 'px';
          }
        } else {
          _sldDragged = false;
          _sldTarget = { nx: nx, ny: ny };
        }
        if (window.__updateRipple) window.__updateRipple(nx, ny);
      }
      function _scMove() {
        if (!_sc || !document.body.classList.contains('demo-mode')) return;
        var doc = _sc === document.documentElement;
        var r = _sc.getBoundingClientRect();
        var nx = null, ny = null;
        if (_sc.scrollHeight > _sc.clientHeight + 1) {
          var ratioY = _sc.scrollTop / Math.max(_sc.scrollHeight - _sc.clientHeight, 1);
          var trackTop = doc ? 0 : r.top;
          var trackH = doc ? window.innerHeight : r.height;
          var thumbH = Math.max(6, trackH * (_sc.clientHeight / Math.max(_sc.scrollHeight, 1)));
          nx = Math.round((doc ? window.innerWidth : r.right) - 6);
          ny = Math.round(trackTop + (trackH - thumbH) * ratioY + thumbH / 2);
          console.log('[DEMO-DBG](scMove) VERT doc=' + doc + ' st=' + _sc.scrollTop + '/' + Math.max(_sc.scrollHeight - _sc.clientHeight, 1) + ' rTop=' + Math.round(r.top) + ' rH=' + Math.round(r.height) + ' thumbH=' + Math.round(thumbH) + ' -> ' + nx + ',' + ny);
        } else if (_sc.scrollWidth > _sc.clientWidth + 1) {
          var ratioX = _sc.scrollLeft / Math.max(_sc.scrollWidth - _sc.clientWidth, 1);
          var trackLeft = doc ? 0 : r.left;
          var trackW = doc ? window.innerWidth : r.width;
          var thumbW = Math.max(6, trackW * (_sc.clientWidth / Math.max(_sc.scrollWidth, 1)));
          nx = Math.round(trackLeft + (trackW - thumbW) * ratioX + thumbW / 2);
          ny = Math.round((doc ? window.innerHeight : r.bottom) - 6);
          console.log('[DEMO-DBG](scMove) HORZ doc=' + doc + ' sl=' + _sc.scrollLeft + '/' + Math.max(_sc.scrollWidth - _sc.clientWidth, 1) + ' rL=' + Math.round(r.left) + ' rW=' + Math.round(r.width) + ' thumbW=' + Math.round(thumbW) + ' -> ' + nx + ',' + ny);
        }
        if (demoCursorJumpEnabled) {
          demoCursor.style.transition = 'none';
          demoCursor.style.display = 'block';
          demoCursor.style.left = nx + 'px';
          demoCursor.style.top = ny + 'px';
        }
        if (window.__updateRipple) window.__updateRipple(nx, ny);
      }
      document.addEventListener('pointerdown', function(e) {
        console.log('[ptr-down] mode=' + document.body.classList.contains('demo-mode') + ' tag=' + (e.target && e.target.tagName) + ' cls=' + ((e.target && e.target.className) || '').toString().slice(0, 50) + ' jump=' + demoCursorJumpEnabled);
        if (!document.body.classList.contains('demo-mode')) return;
        _sldDragged = false;
        _sldTarget = null;
        if (demoCursorJumpEnabled) {
          demoCursorDragging = true;
          _dragFollowed = false;
          _dragMode = 0;
          demoCursor.style.transition = 'none';
          _downX = e.clientX;
          _downY = e.clientY;
        }
        var sl = e.target && e.target.closest ? e.target.closest('input[type=range]') : null;
        if (sl) {
          _sld = sl;
          _sldY = e.clientY;
          _sldDragged = false;
          var sMin = parseFloat(sl.min) || 0, sMax = parseFloat(sl.max) || 100;
          var sr = sl.getBoundingClientRect();
          var sRatio = sMax === sMin ? 0 : ((parseFloat(sl.value) || 0) - sMin) / (sMax - sMin);
          var thumbX = sr.left + 9 + sRatio * Math.max(sr.width - 18, 1);
          _sldHitThumb = Math.abs(e.clientX - thumbX) < 10;
          console.log('[DEMO-DBG](ptr-down) SLIDER v=' + sl.value + ' sr=' + Math.round(sr.left) + ',' + Math.round(sr.top) + ' ' + Math.round(sr.width) + 'x' + Math.round(sr.height) + ' thumbX=' + Math.round(thumbX) + ' hit=' + _sldHitThumb);
          if (window.__updateRipple) window.__updateRipple(e.clientX, e.clientY);
        }
        if (!sl) {
          var sc = e.target;
          while (sc && sc !== document.documentElement && !(sc.scrollHeight > sc.clientHeight + 1 || sc.scrollWidth > sc.clientWidth + 1)) sc = sc.parentElement;
          if (!sc || sc === document.documentElement) {
            if (document.documentElement.scrollHeight > document.documentElement.clientHeight + 1 ||
                document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) {
              sc = document.documentElement;
            }
          }
          if (sc) {
            _sc = sc;
            _scY0 = e.clientY;
            _scX0 = e.clientX;
            _scTop0 = sc.scrollTop || 0;
            _scLeft0 = sc.scrollLeft || 0;
            console.log('[DEMO-DBG](ptr-down) SCROLL-CONTAINER sc=' + (sc === document.documentElement ? 'DOCUMENT' : sc.tagName) + ' scH=' + sc.scrollHeight + ' clH=' + sc.clientHeight);
            if (window.__updateRipple) window.__updateRipple(e.clientX, e.clientY);
            if (sc === document.documentElement) {
              document.addEventListener('scroll', _scMove);
              window.addEventListener('scroll', _scMove);
            } else {
              sc.addEventListener('scroll', _scMove);
            }
          }
        }
      });
      document.addEventListener('input', function(e) {
        if (!document.body.classList.contains('demo-mode')) return;
        var t = e.target;
        if (t && t.tagName === 'INPUT' && t.type === 'range') {
          if (_sld !== t) {
            _sld = t;
            if (!_sldY) _sldY = lastMouseY || 0;
            _sldDragged = false;
          }
          _sldMove();
        }
      });
      document.addEventListener('pointermove', function(e) {
        if (!demoCursorDragging || !document.body.classList.contains('demo-mode') || !demoCursorJumpEnabled) return;
        var moved = Math.abs(e.clientX - _downX) > 4 || Math.abs(e.clientY - _downY) > 4;
        if (!moved) return;
        var onTrack = false, onSld = false;
        if (_sc) {
          var rr = _sc.getBoundingClientRect();
          if (_sc.scrollHeight > _sc.clientHeight + 1 && e.clientX >= rr.right - 14) onTrack = true;
          else if (_sc.scrollWidth > _sc.clientWidth + 1 && e.clientY >= rr.bottom - 14) onTrack = true;
        }
        if (!onTrack && _sld) {
          var sr = _sld.getBoundingClientRect();
          if (e.clientX >= sr.left && e.clientX <= sr.right && e.clientY >= sr.top && e.clientY <= sr.bottom) onSld = true;
        }
        if (onTrack || onSld) return;
        if (!_dragFollowed) {
          _dragFollowed = true;
          _dragMode = 1;
          demoCursor.style.transition = 'left ' + demoCursorSmooth + 's ease-in-out, top ' + demoCursorSmooth + 's ease-in-out';
          console.log('[DEMO-DBG](drag-follow) START -> ' + e.clientX + ',' + e.clientY);
        } else if (_dragMode === 2) {
          demoCursor.style.transition = 'none';
        }
        demoCursor.style.display = 'block';
        demoCursor.style.left = e.clientX + 'px';
        demoCursor.style.top = e.clientY + 'px';
      });
      demoCursor.addEventListener('transitionend', function(e) {
        if (!demoCursorDragging || !_dragFollowed || _dragMode !== 1) return;
        if (e.propertyName !== 'left' && e.propertyName !== 'top') return;
        _dragMode = 2;
        demoCursor.style.transition = 'none';
        console.log('[DEMO-DBG](drag-follow) REACHED -> realtime');
      });
      document.addEventListener('pointerup', function() {
        demoCursorDragging = false;
        if (_sld) _sld = null;
        if (_sc) {
          if (_sc === document.documentElement) {
            document.removeEventListener('scroll', _scMove);
            window.removeEventListener('scroll', _scMove);
          } else {
            _sc.removeEventListener('scroll', _scMove);
          }
          _sc = null;
        }
      });
      document.documentElement.addEventListener('mouseleave', function() {
        demoCursorDragging = false;
        if (!demoCursorJumpEnabled) demoCursor.style.display = 'none';
      });
      };
      if (demoToggle.checked) {
        bindDemoPointerEvents();
        console.log('[demo-init] 演示模式开启，虚拟鼠标指针逻辑已绑定');
      }
    }

    var openDevPanelBtn = $('open-dev-panel-btn');
    if (openDevPanelBtn && API && API.toggleDevPanel) {
      openDevPanelBtn.addEventListener('click', function() {
        API.toggleDevPanel();
      });
    }

    var alwaysOnTopShortcutToggle = $('always-on-top-shortcut-toggle');
    if (alwaysOnTopShortcutToggle && API && API.setAlwaysOnTopShortcutEnabled) {
      alwaysOnTopShortcutToggle.checked = localStorage.getItem('alwaysOnTopShortcutEnabled') !== 'false';
      alwaysOnTopShortcutToggle.addEventListener('change', function() {
        var enabled = this.checked;
        localStorage.setItem('alwaysOnTopShortcutEnabled', enabled);
        API.setAlwaysOnTopShortcutEnabled(enabled);
      });
    }
    var alwaysOnTopShortcutInput = $('always-on-top-shortcut-input');
    var defaultAlwaysOnTopShortcut = 'Ctrl+Shift+Alt+T';
    if (alwaysOnTopShortcutInput && API && API.setAlwaysOnTopShortcutKey) {
      alwaysOnTopShortcutInput.value = localStorage.getItem('alwaysOnTopShortcutKey') || defaultAlwaysOnTopShortcut;
      alwaysOnTopShortcutInput.addEventListener('keydown', function(e) {
        e.preventDefault();
        var parts = [];
        if (e.ctrlKey) parts.push('Ctrl');
        if (e.altKey) parts.push('Alt');
        if (e.shiftKey) parts.push('Shift');
        if (e.metaKey) parts.push('Meta');
        var key = e.key;
        if (key === 'Control' || key === 'Alt' || key === 'Shift' || key === 'Meta') return;
        if (key.length === 1 || key.startsWith('F')) {
          parts.push(key.length === 1 ? key.toUpperCase() : key);
          this.value = parts.join('+');
        }
      });
      alwaysOnTopShortcutInput.addEventListener('blur', function() {
        var val = this.value.trim();
        if (!val) { this.value = defaultAlwaysOnTopShortcut; return; }
        localStorage.setItem('alwaysOnTopShortcutKey', val);
        API.setAlwaysOnTopShortcutKey(val);
      });
      alwaysOnTopShortcutInput.addEventListener('focus', function() {
        this.value = '';
      });
    }

    var browserHideShortcutToggle = $('browser-hide-shortcut-toggle');
    if (browserHideShortcutToggle && API && API.setBrowserHideShortcutEnabled) {
      browserHideShortcutToggle.checked = localStorage.getItem('browserHideShortcutEnabled') !== 'false';
      browserHideShortcutToggle.addEventListener('change', function() {
        var enabled = this.checked;
        localStorage.setItem('browserHideShortcutEnabled', enabled);
        API.setBrowserHideShortcutEnabled(enabled);
      });
    }
    var browserHideShortcutInput = $('browser-hide-shortcut-input');
    var defaultBrowserHideShortcut = 'F10';
    if (browserHideShortcutInput && API && API.setBrowserHideShortcutKey) {
      browserHideShortcutInput.value = localStorage.getItem('browserHideShortcutKey') || defaultBrowserHideShortcut;
      browserHideShortcutInput.addEventListener('keydown', function(e) {
        e.preventDefault();
        var key = e.key;
        if (key === 'Control' || key === 'Alt' || key === 'Shift' || key === 'Meta') return;
        if (key.startsWith('F') || key.length === 1) {
          this.value = key.length === 1 ? key.toUpperCase() : key;
        }
      });
      browserHideShortcutInput.addEventListener('blur', function() {
        var val = this.value.trim();
        if (!val) { this.value = defaultBrowserHideShortcut; return; }
        localStorage.setItem('browserHideShortcutKey', val);
        API.setBrowserHideShortcutKey(val);
      });
      browserHideShortcutInput.addEventListener('focus', function() {
        this.value = '';
      });
    }

    var customUAToggle = $('custom-ua-toggle');
    var customUAInput = $('custom-ua-input');
    var customUAInputItem = $('custom-ua-input-item');
    var customUAResetBtn = $('custom-ua-reset-btn');
    var defaultCustomUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) anghaoyu16/1.4.0 Chrome/152.0.7977.130 Safari/537.36';
    if (customUAToggle && API && API.setCustomUA) {
      var savedUA = localStorage.getItem('customUA');
      var savedEnabled = localStorage.getItem('customUAEnabled') === 'true';
      customUAToggle.checked = savedEnabled;
      if (customUAInput) {
        customUAInput.value = savedUA || defaultCustomUA;
      }
      if (customUAInputItem) {
        customUAInputItem.style.display = savedEnabled ? '' : 'none';
      }
      if (savedEnabled && savedUA) {
        API.setCustomUA(savedUA);
      }
      customUAToggle.addEventListener('change', function() {
        var enabled = this.checked;
        localStorage.setItem('customUAEnabled', enabled);
        if (customUAInputItem) customUAInputItem.style.display = enabled ? '' : 'none';
        if (enabled && customUAInput) {
          var ua = customUAInput.value.trim();
          if (!ua) { customUAInput.value = defaultCustomUA; ua = defaultCustomUA; }
          localStorage.setItem('customUA', ua);
          API.setCustomUA(ua);
          showUARestart();
        } else {
          API.setCustomUA('');
          showUARestart();
        }
      });
    }
    if (customUAInput) {
      customUAInput.addEventListener('change', function() {
        var ua = this.value.trim();
        if (!ua) { this.value = defaultCustomUA; ua = defaultCustomUA; }
        localStorage.setItem('customUA', ua);
        if (customUAToggle && customUAToggle.checked && API && API.setCustomUA) {
          API.setCustomUA(ua);
          showUARestart();
        }
      });
    }
    if (customUAResetBtn) {
      customUAResetBtn.addEventListener('click', function() {
        if (customUAInput) customUAInput.value = defaultCustomUA;
        localStorage.setItem('customUA', defaultCustomUA);
        if (customUAToggle && customUAToggle.checked && API && API.setCustomUA) {
          API.setCustomUA(defaultCustomUA);
          showUARestart();
        }
      });
    }

    var customUARestartItem = $('custom-ua-restart-item');
    var customUARestartBtn = $('custom-ua-restart-btn');
    if (customUARestartBtn && API && API.relaunchApp) {
      customUARestartBtn.addEventListener('click', function() {
        API.relaunchApp();
      });
    }
    function showUARestart() {
      if (customUARestartItem) customUARestartItem.style.display = '';
    }

    var mmdAutoLoadToggle = $('mmd-auto-load-toggle');
    if (mmdAutoLoadToggle) {
      mmdAutoLoadToggle.checked = localStorage.getItem('mmdAutoLoadEnabled') !== 'false';
      mmdAutoLoadToggle.addEventListener('change', function() {
        localStorage.setItem('mmdAutoLoadEnabled', this.checked);
      });
    }

    var mmdPreviewTimeoutInput = $('mmd-preview-timeout-input');
    if (mmdPreviewTimeoutInput) {
      mmdPreviewTimeoutInput.value = localStorage.getItem('mmdPreviewTimeout') || '5';
      mmdPreviewTimeoutInput.addEventListener('change', function() {
        var val = Math.max(1, Math.min(60, parseInt(this.value) || 5));
        this.value = val;
        localStorage.setItem('mmdPreviewTimeout', String(val));
      });
    }

    var mmdCameraZoomInput = $('mmd-camera-zoom-input');
    if (mmdCameraZoomInput) {
      mmdCameraZoomInput.value = localStorage.getItem('mmdCameraZoom') || '1.15';
      mmdCameraZoomInput.addEventListener('change', function() {
        var val = Math.max(0.5, Math.min(5.0, parseFloat(this.value) || 1.15));
        this.value = val.toFixed(2);
        localStorage.setItem('mmdCameraZoom', String(val));
      });
    }

    var mmdMiniShortcutToggle = $('mmd-mini-shortcut-toggle');
    if (mmdMiniShortcutToggle) {
      mmdMiniShortcutToggle.checked = localStorage.getItem('mmdMiniShortcutEnabled') !== 'false';
      mmdMiniShortcutToggle.addEventListener('change', function() {
        localStorage.setItem('mmdMiniShortcutEnabled', this.checked);
      });
    }

    var devToolsBtn = $('open-devtools-btn');
    if (devToolsBtn && API && API.openDevTools) {
      devToolsBtn.addEventListener('click', function() {
        API.openDevTools();
      });
    }

    var demoRecordBtn = $('dev-demo-record-btn');
    if (demoRecordBtn && API && API.demoModeEnter) {
      demoRecordBtn.addEventListener('click', function() {
        API.demoModeEnter();
      });
    }
    var autoDemoPrevDark = null;
    var autoDemoPrevSkin = null;
    var autoDemoActiveNow = false;
    var autoDemoGuideTimer = null;
    var autoDemoScriptTimers = [];
    var autoDemoProgressTimer = null;
    var autoDemoScriptToken = 0;
    var autoDemoTourRunning = false;
    var autoDemoJumpPending = -1;
    var autoDemoWaitKickers = [];
    var autoDemoWindowCentered = false;
    function autoDemoWakeAllWaits() {
      var list = autoDemoWaitKickers.slice();
      for (var i = 0; i < list.length; i++) { try { list[i](); } catch (e) {} }
    }
    function autoDemoJumpTo(index) {
      if (!autoDemoActiveNow) return;
      var i = Math.floor(Number(index));
      if (!isFinite(i) || i < 0) i = 0;
      autoDemoJumpPending = i;
      try { autoDemoWakeAllWaits(); } catch (e) {}
      try { autoDemoSetProgress(i, 0); } catch (e2) {}
    }
    function autoDemoCenterWindow(on, mode) {
      return new Promise(function (resolve) {
        try {
          if (!API || !API.demoWindowCenterCard) { resolve(); return; }
          if (!on) { try { document.body.classList.remove('demo-orient-left'); } catch (eo) {} }
          var p = API.demoWindowCenterCard(!!on, mode || '');
          if (p && p.then) {
            p.then(function () { autoDemoWindowCentered = !!on; resolve(); }, function () { resolve(); });
          } else { autoDemoWindowCentered = !!on; resolve(); }
        } catch (e) { resolve(); }
      });
    }
    function autoDemoResetScene(keepCenter) {
      return new Promise(function (resolve) {
        try { autoDemoHideGuide(true); } catch (e) {}
        try {
          var bodyEl = document.body;
          bodyEl.classList.remove('demo-zoom-anim', 'demo-auto-2d', 'demo-pick-focus', 'demo-about-hide', 'demo-temp-no-bg', 'demo-orient-left', 'demo-tools-fanout');
          autoDemoResetPickerOverview();
          bodyEl.style.setProperty('--demo-zoom', '1');
          bodyEl.style.setProperty('--demo-pan-x', '0px');
          bodyEl.style.setProperty('--demo-pan-y', '0px');
          var pc = document.getElementById('ch-pick-wrap');
          if (pc) { pc.classList.remove('show'); pc.style.maxHeight = ''; }
        } catch (e2) {}
        try { autoDemoFxClear(); } catch (e3) {}
        try { var appElR = document.getElementById('app'); if (appElR) { appElR.style.opacity = ''; appElR.style.transform = ''; appElR.style.transition = ''; if (appElR.getAnimations) { var anR = appElR.getAnimations(); for (var aiR = 0; aiR < anR.length; aiR++) { try { anR[aiR].cancel(); } catch (ec) {} } } } } catch (eA) {}
        try { if (API && API.demoOfficialXxt) API.demoOfficialXxt(false); } catch (e4) {}
        try { if (!keepCenter && API && API.demoWindowScale) API.demoWindowScale(1); } catch (e5) {}
        try { document.documentElement.classList.remove('chaoxing-skin'); } catch (e6) {}
        if (autoDemoWindowCentered && !keepCenter) {
          autoDemoCenterWindow(false).then(function () { resolve(); });
        } else {
          resolve();
        }
      });
    }
    function autoDemoHideGuide(instant) {
      try {
        var fgRoot = document.getElementById('first-guide-root');
        if (!fgRoot) { document.body.classList.remove('fg-guide-open'); return; }
        if (instant) {
          fgRoot.classList.remove('visible', 'fg-fading', 'fg-saving');
          fgRoot.style.display = 'none';
          document.body.classList.remove('fg-guide-open');
          return;
        }
        document.body.classList.remove('fg-guide-open');
        if (fgRoot.style.display === 'none' || !fgRoot.classList.contains('visible')) return;
        fgRoot.classList.add('fg-fading');
        setTimeout(function () {
          try { fgRoot.classList.remove('visible', 'fg-fading', 'fg-saving'); fgRoot.style.display = 'none'; } catch (e) {}
        }, 480);
      } catch (e) {}
    }
    function autoDemoClearScript() {
      autoDemoScriptToken++;
      autoDemoTourRunning = false;
      for (var i = 0; i < autoDemoScriptTimers.length; i++) { try { clearTimeout(autoDemoScriptTimers[i]); } catch (e) {} }
      autoDemoScriptTimers = [];
      autoDemoJumpPending = -1;
      autoDemoWaitKickers = [];
      autoDemoWindowCentered = false;
      if (autoDemoGuideTimer) { try { clearTimeout(autoDemoGuideTimer); } catch (e) {} autoDemoGuideTimer = null; }
      if (autoDemoProgressTimer) { try { clearInterval(autoDemoProgressTimer); } catch (e) {} autoDemoProgressTimer = null; }
      try {
        var bodyEl = document.body;
        bodyEl.classList.remove('demo-zoom-anim', 'demo-auto-2d', 'demo-pick-focus', 'demo-about-hide', 'demo-temp-no-bg', 'demo-orient-left', 'demo-tools-fanout');
        try { autoDemoFxClear(); } catch (eC) {}
        try { var appElCs = document.getElementById('app'); if (appElCs) { appElCs.style.opacity = ''; appElCs.style.transform = ''; appElCs.style.transition = ''; if (appElCs.getAnimations) { var anCs = appElCs.getAnimations(); for (var acs = 0; acs < anCs.length; acs++) { try { anCs[acs].cancel(); } catch (ecc) {} } } } } catch (eAc) {}
        try { if (autoDemoPrevSkin !== null) { document.documentElement.classList.toggle('chaoxing-skin', autoDemoPrevSkin); } } catch (eSk) {}
        try { if (API && API.demoOfficialXxt) API.demoOfficialXxt(false); } catch (eX) {}
        try { if (API && API.demoWindowScale) API.demoWindowScale(1); } catch (eW) {}
        try { autoDemoResetPickerOverview(); } catch (eR) {}
        bodyEl.style.setProperty('--demo-zoom', '1');
        bodyEl.style.setProperty('--demo-origin-x', '50%');
        bodyEl.style.setProperty('--demo-origin-y', '50%');
        bodyEl.style.setProperty('--demo-pan-x', '0px');
        bodyEl.style.setProperty('--demo-pan-y', '0px');
        var pcEl = document.getElementById('ch-pick-wrap');
        if (pcEl) { pcEl.classList.remove('show'); pcEl.style.maxHeight = ''; }
      } catch (e) {}
      try { if (window.demoAutoCursor && window.demoAutoCursor.hide) window.demoAutoCursor.hide(); } catch (e) {}
    }
    var _autoDemoOverlaySel = '#network-overlay, .modal-overlay, .network-overlay, .ch-pick-wrap, .ch-quik-mask, .ch-quik-picker, .ch-drop-modal, .ch-drop-overlay, .ch-cd-cal-mask, .ch-cd-cal-panel, .mrg-overlay, .mmdai-new-overlay, .mmd-ai-cfg-overlay, .mla-drop-overlay, .survey-modal';
    var _autoDemoOverlayObserver = null;
    function autoDemoAdoptOverlays(nodes) {
      var appEl = document.getElementById('app');
      if (!appEl) return;
      var list = [];
      if (nodes) {
        for (var k = 0; k < nodes.length; k++) {
          var nd = nodes[k];
          if (nd && nd.nodeType === 1) {
            if (nd.parentElement === document.body) { try { if (nd.matches(_autoDemoOverlaySel)) list.push(nd); } catch (e) {} }
            else if (nd.parentElement === appEl) { try { var sub = nd.querySelectorAll(_autoDemoOverlaySel); for (var q = 0; q < sub.length; q++) if (sub[q].parentElement === appEl) list.push(sub[q]); } catch (e2) {} }
          }
        }
      } else {
        var all = document.querySelectorAll(_autoDemoOverlaySel);
        for (var i = 0; i < all.length; i++) if (all[i].parentElement === document.body) list.push(all[i]);
      }
      for (var j = 0; j < list.length; j++) {
        if (list[j].parentElement === document.body) appEl.appendChild(list[j]);
      }
    }
    function autoDemoOverlayWatcher(on) {
      var appEl = document.getElementById('app');
      if (!appEl) return;
      if (on) {
        autoDemoAdoptOverlays();
        if (!_autoDemoOverlayObserver) {
          _autoDemoOverlayObserver = new MutationObserver(function (muts) {
            for (var m = 0; m < muts.length; m++) autoDemoAdoptOverlays(muts[m].addedNodes);
          });
          _autoDemoOverlayObserver.observe(document.body, { childList: true });
        }
      } else {
        if (_autoDemoOverlayObserver) { try { _autoDemoOverlayObserver.disconnect(); } catch (e) {} _autoDemoOverlayObserver = null; }
        var back = appEl.querySelectorAll(_autoDemoOverlaySel);
        for (var i = 0; i < back.length; i++) {
          if (back[i].parentElement === appEl) document.body.appendChild(back[i]);
        }
      }
    }
    function autoDemoReparentOverlays(on) {
      var appEl = document.getElementById('app');
      if (!appEl) return;
      var ids = ['bg-image', 'bg-video', 'toast-container', 'first-guide-root'];
      for (var i = 0; i < ids.length; i++) {
        var el = document.getElementById(ids[i]);
        if (!el) continue;
        if (on) { if (el.parentElement !== appEl) appEl.appendChild(el); }
        else { if (el.parentElement === appEl) document.body.appendChild(el); }
      }
      autoDemoOverlayWatcher(on);
    }
    function chDemoWrapPicker() {
      var picker = document.getElementById('ch-pick-wrap');
      if (!picker) return;
      if (picker.querySelector(':scope > .ch-pick-inner')) return;
      var w = document.createElement('div');
      w.className = 'ch-pick-inner';
      while (picker.firstChild) w.appendChild(picker.firstChild);
      picker.appendChild(w);
    }
    function chDemoUnwrapPicker() {
      var picker = document.getElementById('ch-pick-wrap');
      if (!picker) return;
      var w = picker.querySelector(':scope > .ch-pick-inner');
      if (!w) return;
      while (w.firstChild) picker.insertBefore(w.firstChild, w);
      picker.removeChild(w);
    }
    function autoDemoSetLocalZoom(on) {
      var bodyEl = document.body;
      var appEl = document.getElementById('app');
      var picker = document.getElementById('ch-pick-wrap');
      var vw = appEl ? (appEl.clientWidth || window.innerWidth) : window.innerWidth;
      var vh = appEl ? (appEl.clientHeight || window.innerHeight) : window.innerHeight;
      if (on && picker) {
        var focusMode = bodyEl.classList.contains('demo-pick-focus');
        if (focusMode) { try { chDemoWrapPicker(); } catch (eW0) {} }
        var zoom = focusMode ? 1.55 : 1.42;
        var maxH = Math.max(240, Math.floor((window.innerHeight * (focusMode ? 0.86 : 1) - 16) / zoom));
        var pw = picker.offsetWidth || 320;
        var borderH = Math.max(0, picker.offsetHeight - picker.clientHeight);
        var naturalH = Math.max(120, (picker.scrollHeight || 0) + borderH);
        var ph = Math.min(maxH, naturalH);
        var left = parseFloat(picker.style.left) || Math.max(8, vw - pw - 8);
        var topNow;
        if (focusMode) {
          // 居中对齐在 #app 内，避免缩放后超出 #app 被裁剪
          left = Math.round((vw - pw) / 2);
          topNow = Math.round((vh - ph) / 2);
        } else {
          topNow = parseFloat(picker.style.top) || 8;
        }
        picker.style.maxHeight = maxH + 'px';
        if (focusMode) {
          picker.style.left = left + 'px';
          picker.style.top = topNow + 'px';
        }
        try { window.dispatchEvent(new Event('resize')); } catch (e) {}
        if (focusMode) {
          picker.style.left = left + 'px';
          picker.style.top = topNow + 'px';
        }
        var cx = left + pw / 2;
        var cy = topNow + ph / 2;
        // 聚焦滚动展示时整体向下偏移，避开背景顶部标题
        var targetY = vh / 2 + (focusMode ? 34 : 0);
        var panX = vw / 2 - cx * zoom;
        var panY = targetY - cy * zoom;
        if (!focusMode) {
          panX = Math.max(vw - vw * zoom, Math.min(0, panX));
          panY = Math.max(vh - vh * zoom, Math.min(0, panY));
        }
        bodyEl.style.setProperty('--demo-zoom', String(zoom));
        bodyEl.style.setProperty('--demo-pan-x', Math.round(panX) + 'px');
        bodyEl.style.setProperty('--demo-pan-y', Math.round(panY) + 'px');
        bodyEl.classList.add('demo-zoom-anim');
        setTimeout(function () { try { bodyEl.classList.remove('demo-zoom-anim'); } catch (e) {} }, 680);
      } else {
        autoDemoResetPickerOverview();
        bodyEl.style.setProperty('--demo-zoom', '1');
        bodyEl.style.setProperty('--demo-pan-x', '0px');
        bodyEl.style.setProperty('--demo-pan-y', '0px');
        if (picker) { picker.style.maxHeight = ''; try { window.dispatchEvent(new Event('resize')); } catch (e) {} }
        bodyEl.classList.add('demo-zoom-anim');
        setTimeout(function () { try { bodyEl.classList.remove('demo-zoom-anim'); } catch (e) {} }, 680);
      }
    }
    function autoDemoResetPickerOverview() {
      try { document.body.classList.remove('demo-pick-overview'); } catch (e) {}
      var picker = document.getElementById('ch-pick-wrap');
      if (!picker) return;
      try { chDemoUnwrapPicker(); } catch (eU) {}
      picker.style.width = '';
      picker.style.maxWidth = '';
      picker.style.columnCount = '';
      picker.style.maxHeight = '';
    }
    function autoDemoPickerOverview() {
      var bodyEl = document.body;
      var appEl = document.getElementById('app');
      var picker = document.getElementById('ch-pick-wrap');
      if (!picker) return;
      try { chDemoUnwrapPicker(); } catch (eU0) {}
      var vw = appEl ? (appEl.clientWidth || window.innerWidth) : window.innerWidth;
      var vh = appEl ? (appEl.clientHeight || window.innerHeight) : window.innerHeight;
      // 切换为多列网格完整展示所有项，避免缩得过小
      bodyEl.classList.add('demo-pick-overview');
      var cardW = Math.min(1100, Math.max(680, Math.floor(vw * 0.86)));
      picker.style.width = cardW + 'px';
      picker.style.maxWidth = 'none';
      picker.style.maxHeight = 'none';
      picker.scrollTop = 0;
      var cols = cardW >= 860 ? 4 : 3;
      var fullH = 300, pw = cardW;
      for (var attempt = 0; attempt < 4; attempt++) {
        picker.style.columnCount = String(cols);
        void picker.offsetHeight;
        fullH = Math.max(120, picker.offsetHeight || 300);
        pw = picker.offsetWidth || cardW;
        if (fullH <= vh - 10 || cols >= 7) break;
        cols++;
      }
      picker.style.maxHeight = fullH + 'px';
      // 卡片在 #app 内居中，缩放后 #app 整体居中于窗口，保证完整显示不被裁剪
      var left = Math.max(0, Math.round((vw - pw) / 2));
      var topNow = Math.max(0, Math.round((vh - fullH) / 2));
      picker.style.left = left + 'px';
      picker.style.top = topNow + 'px';
      var fit = Math.min((vw * 0.9) / pw, (vh * 0.86) / fullH, 1.0);
      fit = Math.max(0.32, fit);
      var panX = (vw - vw * fit) / 2;
      // 缩小的总览整体再向下偏移一点（受 #app 底边不超出窗口限制）
      var ovOff = Math.min(36, Math.max(0, Math.floor((vh - vh * fit) / 2) - 2));
      var panY = (vh - vh * fit) / 2 + ovOff;
      bodyEl.style.setProperty('--demo-zoom', String(fit));
      bodyEl.style.setProperty('--demo-pan-x', Math.round(panX) + 'px');
      bodyEl.style.setProperty('--demo-pan-y', Math.round(panY) + 'px');
      bodyEl.classList.add('demo-zoom-anim');
      setTimeout(function () { try { bodyEl.classList.remove('demo-zoom-anim'); } catch (e) {} }, 700);
    }
    function autoDemoPanTo(el) {
      if (!el) return;
      var bodyEl = document.body;
      if (!bodyEl.classList.contains('demo-auto-2d')) return;
      var appEl = document.getElementById('app');
      if (!appEl) return;
      var zoom = parseFloat(bodyEl.style.getPropertyValue('--demo-zoom')) || 1;
      if (zoom <= 1.001) return;
      var vw = appEl.clientWidth || window.innerWidth;
      var vh = appEl.clientHeight || window.innerHeight;
      var er = el.getBoundingClientRect();
      var ar = appEl.getBoundingClientRect();
      var localX = (er.left + er.width / 2 - ar.left) / zoom;
      var localY = (er.top + er.height / 2 - ar.top) / zoom;
      var panX = Math.max(vw - vw * zoom, Math.min(0, vw / 2 - localX * zoom));
      var panY = Math.max(vh - vh * zoom, Math.min(0, vh / 2 - localY * zoom));
      bodyEl.style.setProperty('--demo-pan-x', panX.toFixed(1) + 'px');
      bodyEl.style.setProperty('--demo-pan-y', panY.toFixed(1) + 'px');
    }
    var AUTO_DEMO_PARTS = ['功能简介', '引导页面', '自定义主页', '工具', '小游戏与外部应用', '内置VPN', '内置浏览器', '学习通', 'MMD与AI', '桌面分身', '设置', '关于项目'];
    function autoDemoSetProgress(active, percent) {
      var pct = (typeof percent === 'number') ? Math.max(0, Math.min(100, percent)) : (active >= AUTO_DEMO_PARTS.length ? 100 : 0);
      try { if (API && API.demoStageUpdate) API.demoStageUpdate({ progress: { parts: AUTO_DEMO_PARTS, active: active, percent: pct } }); } catch (e) {}
    }
    function autoDemoSetStageCopy(title, subtitle, hideList) {
      try { if (API && API.demoStageUpdate) API.demoStageUpdate({ title: title, subtitle: subtitle, marquee: !hideList }); } catch (e) {}
    }
    function autoDemoStage(payload) {
      try { if (API && API.demoStageUpdate) API.demoStageUpdate(payload || {}); } catch (e) {}
    }
    function autoDemoFxLayer() {
      var appEl = document.getElementById('app') || document.body;
      var layer = document.getElementById('demo-fx-layer');
      if (!layer) {
        layer = document.createElement('div');
        layer.id = 'demo-fx-layer';
        layer.style.cssText = 'position:fixed;inset:0;z-index:2147482000;pointer-events:none;overflow:hidden;font-family:inherit;';
        appEl.appendChild(layer);
      } else if (layer.parentElement !== appEl) {
        appEl.appendChild(layer);
      }
      return layer;
    }
    function autoDemoFxClear() {
      var l = document.getElementById('demo-fx-layer');
      if (l && l.parentNode) l.parentNode.removeChild(l);
      var fl = document.getElementById('demo-fan-layer');
      if (fl && fl.parentNode) fl.parentNode.removeChild(fl);
      try { if (window.__demoAiChatWin && window.__demoAiChatWin.parentNode) window.__demoAiChatWin.parentNode.removeChild(window.__demoAiChatWin); } catch (eAI) {}
      window.__demoAiChatWin = null;
      try { document.body.classList.remove('demo-about-hide', 'demo-temp-no-bg', 'demo-tools-fanout', 'demo-orient-left'); } catch (e) {}
    }
    function autoDemoEnter() {
      var wasActive = autoDemoActiveNow;
      autoDemoActiveNow = true;
      if (autoDemoPrevDark === null) autoDemoPrevDark = darkMode;
      if (autoDemoPrevSkin === null) { try { autoDemoPrevSkin = document.documentElement.classList.contains('chaoxing-skin'); } catch (eSk0) { autoDemoPrevSkin = false; } }
      darkMode = false;
      try { localStorage.setItem('darkMode', 'false'); } catch (e) {}
      try { applyTheme(); } catch (e) {}
      try { renderAppearancePage(); } catch (e) {}
      var dmS = $('dark-mode-toggle');
      if (dmS) dmS.checked = false;
      if (API && API.setDarkMode) { try { API.setDarkMode(false); } catch (e) {} }
      try { document.body.classList.add('demo-auto-3d', 'demo-auto-breath', 'demo-auto-running'); } catch (e) {}
      try { var oldCur = document.getElementById('demo-auto-cursor'); if (oldCur) oldCur.style.display = 'none'; } catch (e) {}
      try { autoDemoReparentOverlays(true); } catch (e) {}
      if (!wasActive) { try { switchPage('custom-home'); } catch (e) {} }
    }
    function autoDemoGuide() {
      if (!autoDemoActiveNow) return;
      if (autoDemoTourRunning) return;
      autoDemoRunBlocks();
    }
    function autoDemoExit() {
      autoDemoActiveNow = false;
      autoDemoClearScript();
      if (autoDemoPrevSkin !== null) {
        try { document.documentElement.classList.toggle('chaoxing-skin', autoDemoPrevSkin); } catch (eSk2) {}
        autoDemoPrevSkin = null;
      }
      autoDemoHideGuide(true);
      try { document.body.classList.remove('demo-auto-3d', 'demo-auto-breath', 'demo-auto-running'); } catch (e) {}
      try { autoDemoReparentOverlays(false); } catch (e) {}
      try { if (localStorage.getItem('window3dEnabled') === 'true') applyWindow3d(true); } catch (e) {}
      if (autoDemoPrevDark !== null) {
        darkMode = autoDemoPrevDark;
        try { localStorage.setItem('darkMode', darkMode ? 'true' : 'false'); } catch (e) {}
        try { applyTheme(); } catch (e) {}
        try { renderAppearancePage(); } catch (e) {}
        var dmR = $('dark-mode-toggle');
        if (dmR) dmR.checked = darkMode;
        if (API && API.setDarkMode) { try { API.setDarkMode(darkMode); } catch (e) {} }
        autoDemoPrevDark = null;
      }
    }
    function applyWindow3d(on) {
      try { document.body.classList.toggle('demo-auto-3d', !!on); } catch (e) {}
      try { autoDemoReparentOverlays(!!on); } catch (e2) {}
    }
    window.__applyWindow3d = applyWindow3d;
    window.__autoDemoExit = autoDemoExit;
    if (_bootDemoTransparent) { try { autoDemoEnter(); } catch (e) {} }
    else if (_bootWindow3d) { try { applyWindow3d(true); } catch (e) {} }
    if (API && API.onDemoAutoStart) API.onDemoAutoStart(autoDemoEnter);
    if (API && API.onDemoAutoGuide) API.onDemoAutoGuide(autoDemoGuide);
    if (API && API.onDemoAutoStop) API.onDemoAutoStop(autoDemoExit);
    if (API && API.onDemoAutoJump) API.onDemoAutoJump(function (idx) { try { autoDemoJumpTo(idx); } catch (e) {} });
    var window3dToggle = $('window-3d-toggle');
    if (window3dToggle) {
      window3dToggle.checked = _bootWindow3d;
      window3dToggle.addEventListener('change', async function () {
        var en = !!window3dToggle.checked;
        try { localStorage.setItem('window3dEnabled', en ? 'true' : 'false'); } catch (e) {}
        try { applyWindow3d(en); } catch (e2) {}
        if (API && API.setWindow3D) { try { await API.setWindow3D(en); } catch (e3) {} }
      });
    }

    // ===== 自动演示：虚拟鼠标（页面内可见光标 + 模拟点击） =====
    (function initDemoAutoCursor() {
      var curEl = null, curX = 0, curY = 0, curInited = false, moveRaf = 0;
      function ensureStyle() {
        if (document.getElementById('demo-auto-cursor-style')) return;
        var st = document.createElement('style');
        st.id = 'demo-auto-cursor-style';
        st.textContent = '#demo-auto-cursor{position:fixed;left:0;top:0;z-index:2147483600;pointer-events:none;display:none;will-change:transform;opacity:0;transition:opacity .28s ease;color:#fff;font-size:22px;line-height:1;transform:translate3d(0,0,0);-webkit-text-stroke:1.6px #000;paint-order:stroke fill;filter:drop-shadow(0 2px 5px rgba(0,0,0,.35));}' +
          '#demo-auto-cursor i{display:block;font-size:22px;line-height:1;}' +
          '.dac-ripple{position:fixed;border-radius:50%;background:rgba(128,128,128,.4);pointer-events:none;z-index:2147483599;transform:translate(-50%,-50%) scale(1);opacity:1;width:48px;height:48px;}' +
          '.dac-ripple.pulse{animation:dacRipplePulse .15s ease-out forwards;}' +
          '.dac-ripple.fade{animation:dacRippleFade .3s ease-out forwards;}' +
          '@keyframes dacRipplePulse{0%{transform:translate(-50%,-50%) scale(1)}50%{transform:translate(-50%,-50%) scale(1.15)}100%{transform:translate(-50%,-50%) scale(1)}}' +
          '@keyframes dacRippleFade{to{transform:translate(-50%,-50%) scale(0);opacity:0}}';
        document.head.appendChild(st);
      }
      function ensureCursor() {
        ensureStyle();
        if (curEl && curEl.parentNode) return curEl;
        curEl = document.getElementById('demo-auto-cursor');
        if (!curEl) {
          curEl = document.createElement('div');
          curEl.id = 'demo-auto-cursor';
          curEl.innerHTML = '<i class="fa-solid fa-arrow-pointer"></i>';
          document.body.appendChild(curEl);
        }
        if (!curInited) { curInited = true; curX = Math.round(window.innerWidth / 2); curY = Math.round(window.innerHeight / 2); }
        curEl.style.transform = 'translate3d(' + curX + 'px,' + curY + 'px,0)';
        return curEl;
      }
      function applyTilt(x, y) {
        try {
          var w = window.innerWidth || 1, h = window.innerHeight || 1;
          var nx = Math.max(-1, Math.min(1, (x / w - 0.5) * 2));
          var ny = Math.max(-1, Math.min(1, (y / h - 0.5) * 2));
          document.body.style.setProperty('--demo-tilt-y', (nx * 2.4).toFixed(2) + 'deg');
          document.body.style.setProperty('--demo-tilt-x', (-ny * 1.3).toFixed(2) + 'deg');
        } catch (e) {}
      }
      function showCursor() { ensureCursor(); curEl.style.display = 'block'; void curEl.offsetWidth; curEl.style.opacity = '1'; }
      function hideCursor() { if (!curEl) return; curEl.style.opacity = '0'; try { document.body.style.setProperty('--demo-tilt-y', '0deg'); document.body.style.setProperty('--demo-tilt-x', '0deg'); } catch (e) {} setTimeout(function () { if (curEl && curEl.style.opacity === '0') curEl.style.display = 'none'; }, 300); }
      function moveTo(x, y, dur) {
        ensureCursor(); if (curEl && curEl.style.display === 'none') showCursor();
        dur = Math.max(0, dur == null ? 350 : dur);
        if (moveRaf) { try { cancelAnimationFrame(moveRaf); } catch (e) {} moveRaf = 0; }
        var sx = curX, sy = curY, t0 = performance.now();
        return new Promise(function (resolve) {
          function step(now) {
            var p = dur <= 0 ? 1 : Math.min(1, (now - t0) / dur);
            var e = 1 - Math.pow(1 - p, 3);
            curX = Math.round(sx + (x - sx) * e);
            curY = Math.round(sy + (y - sy) * e);
            if (curEl) curEl.style.transform = 'translate3d(' + curX + 'px,' + curY + 'px,0)';
            applyTilt(curX, curY);
            if (p < 1) moveRaf = requestAnimationFrame(step);
            else { moveRaf = 0; resolve({ x: curX, y: curY }); }
          }
          moveRaf = requestAnimationFrame(step);
        });
      }
      function fireRipple(x, y) {
        try {
          var r = document.createElement('div');
          r.className = 'dac-ripple pulse';
          r.style.left = x + 'px';
          r.style.top = y + 'px';
          document.body.appendChild(r);
          setTimeout(function () {
            r.classList.remove('pulse');
            r.style.animation = 'none';
            r.style.transform = 'translate(-50%,-50%) scale(1)';
            void r.offsetWidth;
            r.style.animation = '';
            r.classList.add('fade');
          }, 150);
          setTimeout(function () { try { if (r.parentNode) r.parentNode.removeChild(r); } catch (e) {} }, 650);
        } catch (e) {}
      }
      function fireClick(el, x, y) {
        fireRipple(x, y);
        try {
          var pe = { bubbles: true, cancelable: true, view: window, button: 0, clientX: x, clientY: y };
          var PD = window.PointerEvent || MouseEvent;
          el.dispatchEvent(new PD('pointerdown', pe));
          el.dispatchEvent(new MouseEvent('mousedown', pe));
          el.dispatchEvent(new PD('pointerup', pe));
          el.dispatchEvent(new MouseEvent('mouseup', pe));
        } catch (e) {}
        try { if (typeof el.click === 'function') el.click(); else el.dispatchEvent(new MouseEvent('click', pe)); } catch (e) {}
      }
      function resolveTarget(target) {
        if (!target) return null;
        if (typeof target === 'string') { try { return document.querySelector(target); } catch (e) { return null; } }
        if (target.nodeType === 1) return target;
        return null;
      }
      window.demoAutoCursor = {
        show: showCursor,
        hide: hideCursor,
        moveTo: moveTo,
        fadeIn: function () { showCursor(); return new Promise(function (r) { setTimeout(r, 300); }); },
        fadeOut: function () { hideCursor(); return new Promise(function (r) { setTimeout(r, 320); }); }
      };
      window.demoAutoClick = function (target, opts) {
        opts = opts || {};
        var el = resolveTarget(target);
        if (!el) return Promise.resolve(false);
        showCursor();
        var rect = el.getBoundingClientRect();
        var x = opts.x != null ? opts.x : (rect.left + rect.width / 2);
        var y = opts.y != null ? opts.y : (rect.top + rect.height / 2);
        var moveMs = opts.moveMs != null ? opts.moveMs : 320;
        return moveTo(x, y, moveMs).then(function () {
          return new Promise(function (resolve) {
            setTimeout(function () {
              fireClick(el, x, y);
              setTimeout(function () { resolve(true); }, opts.afterMs != null ? opts.afterMs : 120);
            }, opts.clickDelay != null ? opts.clickDelay : 80);
          });
        });
      };
    })();

    async function autoDemoRunBlocks() {
      if (!autoDemoActiveNow || autoDemoTourRunning) return;
      autoDemoTourRunning = true;
      var token = autoDemoScriptToken;
      function alive() { return autoDemoActiveNow && token === autoDemoScriptToken && autoDemoJumpPending < 0; }
      function wait(ms) {
        return new Promise(function (resolve) {
          if (!alive()) { resolve(); return; }
          var done = false;
          function fin() {
            if (done) return;
            done = true;
            var k = autoDemoWaitKickers.indexOf(fin);
            if (k >= 0) autoDemoWaitKickers.splice(k, 1);
            resolve();
          }
          var t = setTimeout(fin, ms);
          autoDemoScriptTimers.push(t);
          autoDemoWaitKickers.push(fin);
        });
      }
      function setCopy(title, subtitle, hideList) {
        autoDemoSetStageCopy(title, subtitle, true);
      }
      function isShown(el) {
        if (!el) return false;
        var r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && (el.getClientRects ? el.getClientRects().length > 0 : true);
      }
      function scrollToBottomSmooth(el, dur) {
        return new Promise(function (resolve) {
          if (!el || !alive()) { resolve(); return; }
          var start = el.scrollTop;
          var max = Math.max(0, el.scrollHeight - el.clientHeight);
          if (max <= start + 2) { resolve(); return; }
          var t0 = performance.now();
          function step(now) {
            if (!alive()) { resolve(); return; }
            var p = Math.min(1, (now - t0) / dur);
            var e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
            el.scrollTop = start + (max - start) * e;
            if (p < 1) requestAnimationFrame(step); else resolve();
          }
          requestAnimationFrame(step);
        });
      }
      var DEFAULT_COPY = { title: '作业上传系统', subtitle: '上传 · 协作 · 创作 · 一体化客户端' };
      function stageCopy(title, subtitle, opts) {
        opts = opts || {};
        autoDemoStage({
          title: title,
          subtitle: subtitle,
          marquee: opts.marquee !== undefined ? !!opts.marquee : (opts.showMarquee === true),
          about: opts.about || null,
          shift: !!opts.shift,
          centered: !!opts.centered
        });
      }
      async function cShow() {
        var c = window.demoAutoCursor;
        if (!c) return;
        if (c.fadeIn) { try { await c.fadeIn(); return; } catch (e) {} }
        c.show();
      }
      async function cHide() {
        var c = window.demoAutoCursor;
        if (!c) return;
        if (c.fadeOut) { try { await c.fadeOut(); return; } catch (e) {} }
        c.hide();
      }
      async function cClick(el, opts) {
        if (!el || !alive()) return false;
        try {
          var p = window.demoAutoClick(el, opts || {});
          if (p && p.then) return await p;
          return !!p;
        } catch (e) { return false; }
      }
      function typeInto(el, text, per) {
        return new Promise(function (resolve) {
          if (!el) { resolve(); return; }
          try { el.focus(); } catch (e) {}
          el.value = '';
          var i = 0;
          function step() {
            if (!alive()) { resolve(); return; }
            el.value = text.slice(0, i + 1);
            i++;
            try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (e2) {}
            if (i >= text.length) resolve();
            else autoDemoScriptTimers.push(setTimeout(step, per || 55));
          }
          step();
        });
      }
      function scrollBoxTo(el, to, dur) {
        return new Promise(function (resolve) {
          if (!el || !alive()) { resolve(); return; }
          var from = el.scrollTop;
          var max = Math.max(0, el.scrollHeight - el.clientHeight);
          to = Math.max(0, Math.min(max, to));
          var t0 = performance.now();
          function step(now) {
            if (!alive()) { resolve(); return; }
            var p = Math.min(1, (now - t0) / dur);
            var e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
            el.scrollTop = from + (to - from) * e;
            if (p < 1) requestAnimationFrame(step); else resolve();
          }
          requestAnimationFrame(step);
        });
      }
      function findScroller(root) {
        if (!root) return null;
        var list = [root].concat(Array.prototype.slice.call(root.querySelectorAll('*')));
        for (var i = 0; i < list.length; i++) {
          var e = list[i];
          if (e.scrollHeight > e.clientHeight + 12) {
            var cs = getComputedStyle(e);
            if (/(auto|scroll)/.test(cs.overflowY) && e.clientHeight > 140) return e;
          }
        }
        return root;
      }
      function demoToast(title, msg) {
        var layer = autoDemoFxLayer();
        var t = document.createElement('div');
        t.style.cssText = 'position:absolute;right:22px;bottom:22px;max-width:320px;padding:12px 16px;border-radius:14px;background:rgba(255,255,255,.97);box-shadow:0 14px 40px rgba(15,35,64,.24);border:1px solid rgba(59,130,246,.28);display:flex;gap:10px;align-items:center;transform:translateY(18px);opacity:0;transition:all .38s cubic-bezier(.22,.61,.36,1);z-index:5;';
        t.innerHTML = '<div style="width:34px;height:34px;border-radius:10px;background:linear-gradient(135deg,#2563eb,#7c3aed);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;flex:0 0 auto;">通</div><div style="min-width:0"><div style="font-size:13px;font-weight:800;color:#0f2340;">' + title + '</div><div style="font-size:12px;color:#64748b;margin-top:2px;">' + msg + '</div></div>';
        layer.appendChild(t);
        requestAnimationFrame(function () { t.style.opacity = '1'; t.style.transform = 'translateY(0)'; });
        return t;
      }
      async function demoSpin180Visible(dur) {
        var appEl = document.getElementById('app');
        if (!appEl) return;
        try { appEl.style.transition = 'none'; } catch (eT0) {}
        var half = Math.max(180, Math.round((dur || 1200) / 2));
        function runAnim(kf, opt) {
          return new Promise(function (resolve) {
            var done = false;
            function fin() { if (done) return; done = true; resolve(); }
            try {
              var a = appEl.animate(kf, opt);
              a.onfinish = fin;
              setTimeout(fin, (opt.duration || 0) + 140);
            } catch (e) { fin(); }
          });
        }
        await runAnim([
          { transform: 'perspective(1600px) rotateY(0deg)' },
          { transform: 'perspective(1600px) rotateY(90deg)' }
        ], { duration: half, easing: 'cubic-bezier(.45,0,.55,1)', fill: 'forwards' });
        // 在 90° 侧对屏幕的瞬间切换到 -90°，继续转到 0°，视觉上完成 180° 翻转且最终保持正向可读
        try { appEl.style.transform = 'perspective(1600px) rotateY(-90deg)'; } catch (eS) {}
        try { if (appEl.getAnimations) { var aa = appEl.getAnimations(); for (var i = 0; i < aa.length; i++) { try { aa[i].cancel(); } catch (eC) {} } } } catch (eC2) {}
        await runAnim([
          { transform: 'perspective(1600px) rotateY(-90deg)' },
          { transform: 'perspective(1600px) rotateY(0deg)' }
        ], { duration: half, easing: 'cubic-bezier(.45,0,.55,1)' });
        try { appEl.style.transform = ''; appEl.style.transition = ''; } catch (eE) {}
      }
      async function demoFanTools() {
        try { var oldLayer = document.getElementById('demo-fan-layer'); if (oldLayer && oldLayer.parentNode) oldLayer.parentNode.removeChild(oldLayer); } catch (eOL) {}
        document.body.classList.add('demo-tools-fanout');
        var layer = document.createElement('div');
        layer.id = 'demo-fan-layer';
        layer.style.cssText = 'position:fixed;inset:0;z-index:2147482000;pointer-events:none;overflow:hidden;font-family:inherit;';
        document.body.appendChild(layer);
        var panel = document.createElement('div');
        panel.style.cssText = 'position:absolute;left:3%;right:3%;top:46%;height:51%;';
        layer.appendChild(panel);
        await wait(620); if (!alive()) return;
        var tools = [
          ['格式转换', '音视频 / 图片格式批量互转', '转', '#2563eb', function () { if (window.openFormatConvert) window.openFormatConvert(); }],
          ['截图工具', '自由选区与窗口截图', '截', '#0ea5e9', function () { if (window.openScreenshotTool) window.openScreenshotTool(); }],
          ['录屏工具', '选区录制，输出视频', '录', '#ef4444', function () { if (window.openRecordTool) window.openRecordTool(); }],
          ['远程协助', '局域网远程控制，连接码直连', '协', '#10b981', function () { if (window.openRemoteAssist) window.openRemoteAssist(); }],
          ['音效合成器', '波形、包络、滤波实时合成', '音', '#8b5cf6', function () { if (window.openSoundLab) window.openSoundLab(); }],
          ['音乐合成器', '多音轨时间轴与音效编排', '乐', '#f59e0b', function () { if (window.openMusicSynth) window.openMusicSynth(); }],
          ['计算器', '常规 / 科学 / 程序员 / 函数图像', '算', '#14b8a6', function () { if (window.openProCalculator) window.openProCalculator(); }],
          ['收集表', '班级作业收集与统计', '表', '#6366f1', function () { if (window.openSurveyAdmin) window.openSurveyAdmin(); }],
          ['用户管理', '名单与昵称精确检索', '用', '#ec4899', function () { if (window.openUserList) window.openUserList(); }],
          ['更多工具', '仍在持续开发中…', '…', '#64748b', null]
        ];
        // 使用隐藏的虚拟 page-widgets 一次性渲染所有真实工具页面，不逐个在界面上闪过
        var realPage = document.getElementById('page-widgets');
        var stage = document.createElement('div');
        stage.id = 'page-widgets';
        stage.style.cssText = 'position:fixed;left:-20000px;top:0;width:1000px;height:620px;overflow:hidden;visibility:hidden;pointer-events:none;background:#fff;';
        if (realPage) realPage.id = '__demo_real_page_widgets';
        document.body.appendChild(stage);
        var htmls = [];
        for (var ti = 0; ti < tools.length; ti++) {
          if (!alive()) { if (realPage) realPage.id = 'page-widgets'; try { stage.remove(); } catch (e0) {} return; }
          var snap = '';
          if (tools[ti][4]) {
            try {
              stage.innerHTML = '';
              try { tools[ti][4](); } catch (eOpen) {}
              await wait(130);
              var raw = stage.innerHTML || '';
              if (raw.indexOf('widget-view') >= 0) {
                var box = document.createElement('div');
                box.innerHTML = raw;
                var ids = box.querySelectorAll('[id]');
                for (var ii = 0; ii < ids.length; ii++) ids[ii].removeAttribute('id');
                snap = box.innerHTML;
              }
            } catch (eSnap) { snap = ''; }
          }
          htmls.push(snap);
        }
        if (realPage) realPage.id = 'page-widgets';
        try { stage.remove(); } catch (e1) {}
        var cards = [];
        for (var i = 0; i < tools.length; i++) {
          (function (idx) {
            var info = tools[idx];
            var col = idx % 5, row = Math.floor(idx / 5);
            var card = document.createElement('div');
            card.style.cssText = 'position:absolute;width:17.6%;height:31%;left:50%;top:0%;transform:translate(-50%,-50%) scale(.22);opacity:0;border-radius:10px;background:#fff;border:1px solid rgba(148,163,184,.35);box-shadow:0 14px 34px rgba(30,64,175,.16);overflow:hidden;display:flex;flex-direction:column;pointer-events:auto;';
            var realHtml = htmls[idx];
            var bodyHtml;
            if (realHtml) {
              bodyHtml = '<div style="position:relative;width:100%;height:100%;overflow:hidden;background:#fff;"><div data-realwrap style="position:absolute;left:0;top:0;width:1000px;height:620px;transform-origin:top left;pointer-events:none;background:#fff;">' + realHtml + '</div></div>';
            } else {
              var bodyTxt = idx === 8 ? '<div style="filter:blur(5px);color:#64748b;font-size:11px;line-height:1.7;">张三 · 小张同学<br>李四 · 阿四<br>王五 · 五号同学</div>' : '<div style="font-size:11px;color:#64748b;line-height:1.6;">' + info[1] + '</div>';
              bodyHtml = '<div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:6px;padding:8px;background:#fff;"><div style="width:34px;height:34px;border-radius:10px;background:' + info[3] + ';color:#fff;font-size:15px;font-weight:900;display:flex;align-items:center;justify-content:center;">' + info[2] + '</div><div style="font-size:11px;font-weight:800;color:#0f2340;">' + info[0] + '</div>' + bodyTxt + '</div>';
            }
            card.innerHTML = '<div data-cardbody style="flex:1;position:relative;overflow:hidden;background:#fff;">' + bodyHtml + '</div>';
            panel.appendChild(card);
            cards.push(card);
            if (realHtml) {
              var bd = card.querySelector('[data-cardbody]');
              var rw = card.querySelector('[data-realwrap]');
              if (bd && rw) { var sc = (bd.clientWidth || 170) / 1000; rw.style.transform = 'scale(' + sc.toFixed(4) + ')'; }
            }
            setTimeout(function () {
              if (!alive()) return;
              card.style.transition = 'left .66s cubic-bezier(.22,.61,.36,1), top .66s cubic-bezier(.22,.61,.36,1), transform .66s cubic-bezier(.22,.61,.36,1), opacity .38s ease';
              card.style.left = ((col + 0.5) / 5 * 100) + '%';
              card.style.top = ((row + 0.5) / 2 * 100) + '%';
              card.style.transform = 'translate(-50%,-50%) scale(1)';
              card.style.opacity = '1';
            }, idx * 95);
          })(i);
        }
        await wait(1050); if (!alive()) return;
        await cShow();
        for (var k = 0; k < cards.length; k++) {
          if (!alive()) return;
          await cClick(cards[k], { moveMs: 260, clickDelay: 60, afterMs: 70 });
          await wait(90);
        }
        for (var j = 0; j < cards.length; j++) {
          cards[j].style.transition = 'left .6s cubic-bezier(.22,.61,.36,1), top .6s cubic-bezier(.22,.61,.36,1), transform .6s cubic-bezier(.22,.61,.36,1), opacity .5s ease';
          cards[j].style.left = '50%';
          cards[j].style.top = '0%';
          cards[j].style.transform = 'translate(-50%,-50%) scale(.3)';
          cards[j].style.opacity = '0';
        }
        await wait(680);
        layer.style.transition = 'opacity .45s ease';
        layer.style.opacity = '0';
        await wait(450);
        try { layer.remove(); } catch (e) {}
        try { document.body.classList.remove('demo-tools-fanout'); } catch (eF) {}
        await wait(680);
      }
      async function demoMmdDefaultProject() {
        try { if (API && API.mmdAiEnsureDefault) await API.mmdAiEnsureDefault(); } catch (e0) {}
        var list = [];
        try { if (API && API.mmdAiGetProjects) list = await API.mmdAiGetProjects(); } catch (e1) {}
        if (!Array.isArray(list)) list = [];
        var p = null;
        for (var i = 0; i < list.length; i++) { if (list[i] && list[i].name === '默认项目') { p = list[i]; break; } }
        if (!p) p = list[0] || { id: Date.now(), name: '默认项目' };
        return p;
      }
      async function demoMmdAiChat(sendText) {
        var def = await demoMmdDefaultProject();
        var opened = false;
        try {
          if (window._mmdAI && window._mmdAI.openChatWindow) { window._mmdAI.openChatWindow(def); opened = true; }
        } catch (e0) {}
        if (!opened) return false;
        await wait(550); if (!alive()) return true;
        var cw = document.getElementById('mmd-ai-chat-win-' + def.id) || document.querySelector('.mmd-ai-chat-window');
        if (!cw) return false;
        window.__demoAiChatWin = cw;
        var appEl = document.getElementById('app');
        if (appEl && cw.parentElement !== appEl) { try { appEl.appendChild(cw); } catch (e1) {} }
        try {
          cw.style.position = 'fixed';
          cw.style.left = '50%';
          cw.style.top = '52%';
          cw.style.transform = 'translate(-50%,-50%)';
          cw.style.zIndex = '2147482600';
          cw.style.width = '460px';
          cw.style.height = '420px';
          cw.style.display = 'flex';
        } catch (e2) {}
        await wait(500); if (!alive()) return true;
        await cShow();
        var inp = cw.querySelector('.mmd-ai-chat-inp');
        var send = cw.querySelector('.mmd-ai-chat-send');
        if (inp) {
          await cClick(inp, { moveMs: 360, clickDelay: 70, afterMs: 180 }); if (!alive()) return true;
          await typeInto(inp, sendText, 55); if (!alive()) return true;
          await wait(250); if (!alive()) return true;
          if (send) await cClick(send, { moveMs: 260, clickDelay: 70, afterMs: 200 });
          await wait(1800); if (!alive()) return true;
          var msgs = cw.querySelector('.mmd-ai-chat-msgs');
          var hasAssist = msgs && msgs.querySelector('.mmd-ai-msg-assistant');
          if (!hasAssist && msgs) {
            var fb = document.createElement('div');
            fb.className = 'mmd-ai-msg mmd-ai-msg-assistant';
            fb.textContent = '已定位到「课程」元素：位于学习通左侧导航栏第 2 项，点击即可进入课程列表。';
            msgs.appendChild(fb);
            try { msgs.scrollTop = msgs.scrollHeight; } catch (e3) {}
          }
          await wait(2400); if (!alive()) return true;
        }
        var closeBtn = cw.querySelector('.mmd-ai-close-btn');
        if (closeBtn) await cClick(closeBtn, { moveMs: 260, clickDelay: 60, afterMs: 160 });
        await wait(380);
        try { if (cw.parentNode) cw.parentNode.removeChild(cw); } catch (e4) {}
        if (window.__demoAiChatWin === cw) window.__demoAiChatWin = null;
        return true;
      }
      async function demoAiPanel(text, reply) {
        var layer = autoDemoFxLayer();
        var win = document.createElement('div');
        win.style.cssText = 'position:absolute;left:50%;top:52%;width:460px;height:340px;transform:translate(-50%,-50%) scale(.9);opacity:0;border-radius:18px;background:#fff;box-shadow:0 26px 70px rgba(15,35,64,.32);border:1px solid rgba(148,163,184,.3);overflow:hidden;display:flex;flex-direction:column;pointer-events:auto;';
        win.innerHTML = '<div style="height:44px;background:linear-gradient(90deg,#2563eb,#7c3aed);color:#fff;display:flex;align-items:center;padding:0 16px;gap:8px;font-weight:800;font-size:14px;"><span style="width:26px;height:26px;border-radius:8px;background:rgba(255,255,255,.22);display:flex;align-items:center;justify-content:center;font-size:12px;">AI</span>AI智能体 · 默认项目</div>' +
          '<div data-chat style="flex:1;padding:16px;display:flex;flex-direction:column;gap:10px;overflow:hidden;background:#f8fafc;font-size:13px;"></div>' +
          '<div style="display:flex;gap:8px;padding:10px 12px;border-top:1px solid #e2e8f0;background:#fff;"><input data-inp type="text" style="flex:1;border:1px solid #cbd5e1;border-radius:10px;padding:9px 12px;font-size:13px;outline:none;" placeholder="发送消息..."><button data-send type="button" style="border:none;border-radius:10px;background:#2563eb;color:#fff;font-weight:700;padding:0 16px;cursor:pointer;">发送</button></div>';
        layer.appendChild(win);
        requestAnimationFrame(function () { win.style.transition = 'all .5s cubic-bezier(.22,.61,.36,1)'; win.style.opacity = '1'; win.style.transform = 'translate(-50%,-50%) scale(1)'; });
        await wait(600); if (!alive()) return;
        var chat = win.querySelector('[data-chat]');
        var inp = win.querySelector('[data-inp]');
        var btn = win.querySelector('[data-send]');
        await cShow();
        await cClick(inp, { moveMs: 360, clickDelay: 70, afterMs: 150 }); if (!alive()) return;
        await typeInto(inp, text, 58); if (!alive()) return;
        await cClick(btn, { moveMs: 240, clickDelay: 60, afterMs: 120 }); if (!alive()) return;
        var u = document.createElement('div');
        u.style.cssText = 'align-self:flex-end;max-width:78%;background:#2563eb;color:#fff;padding:9px 12px;border-radius:12px 12px 4px 12px;line-height:1.55;';
        u.textContent = text;
        chat.appendChild(u);
        await wait(700); if (!alive()) return;
        var a = document.createElement('div');
        a.style.cssText = 'align-self:flex-start;max-width:84%;background:#fff;color:#1e293b;padding:9px 12px;border-radius:12px 12px 12px 4px;border:1px solid #e2e8f0;line-height:1.6;box-shadow:0 4px 12px rgba(15,35,64,.06);';
        a.textContent = reply;
        chat.appendChild(a);
        await wait(2800); if (!alive()) return;
        win.style.opacity = '0'; win.style.transform = 'translate(-50%,-50%) scale(.92)';
        await wait(450);
        try { win.remove(); } catch (e) {}
      }
      async function demoAiCfgPanel() {
        var layer = autoDemoFxLayer();
        var win = document.createElement('div');
        win.style.cssText = 'position:absolute;left:50%;top:50%;width:480px;transform:translate(-50%,-50%) scale(.9);opacity:0;border-radius:16px;background:#fff;box-shadow:0 26px 70px rgba(15,35,64,.30);border:1px solid rgba(148,163,184,.3);overflow:hidden;pointer-events:auto;';
        win.innerHTML = '<div style="height:42px;background:linear-gradient(90deg,#2563eb,#7c3aed);color:#fff;display:flex;align-items:center;padding:0 16px;font-weight:800;font-size:14px;">AI 设置 · 模型与提示词配置</div>' +
          '<div style="padding:16px 18px;display:flex;flex-direction:column;gap:12px;font-size:13px;color:#0f2340;">' +
          '<div style="display:flex;align-items:center;gap:10px;"><span style="width:86px;color:#64748b;font-weight:700;">API 地址</span><input type="text" value="https://api.deepseek.com" style="flex:1;border:1px solid #cbd5e1;border-radius:8px;padding:8px 10px;font-size:12px;"></div>' +
          '<div style="display:flex;align-items:center;gap:10px;"><span style="width:86px;color:#64748b;font-weight:700;">API Key</span><input type="password" value="sk-••••••••••••" style="flex:1;border:1px solid #cbd5e1;border-radius:8px;padding:8px 10px;font-size:12px;"></div>' +
          '<div style="display:flex;align-items:center;gap:10px;"><span style="width:86px;color:#64748b;font-weight:700;">模型</span><div data-model style="flex:1;border:1px solid #cbd5e1;border-radius:8px;padding:8px 10px;font-size:12px;display:flex;justify-content:space-between;background:#fff;"><span>deepseek-chat</span><span style="color:#94a3b8;">⌄</span></div></div>' +
          '<div style="display:flex;gap:10px;align-items:flex-start;"><span style="width:86px;color:#64748b;font-weight:700;">自定义提示词</span><textarea rows="3" style="flex:1;border:1px solid #cbd5e1;border-radius:8px;padding:8px 10px;font-size:12px;resize:none;" placeholder="留空则使用默认提示词">你是作业上传系统中的 AI 助手…</textarea></div>' +
          '<div style="display:flex;align-items:center;gap:10px;"><span style="width:86px;color:#64748b;font-weight:700;">回调次数限制</span><input type="number" value="5" style="width:80px;border:1px solid #cbd5e1;border-radius:8px;padding:7px 9px;font-size:12px;"><span style="color:#94a3b8;font-size:12px;">默认 5 轮</span></div>' +
          '</div><div style="display:flex;justify-content:flex-end;gap:8px;padding:0 18px 16px;"><button type="button" style="border:1px solid #cbd5e1;background:#fff;border-radius:8px;padding:7px 16px;font-size:12px;">取消</button><button type="button" style="border:none;background:#2563eb;color:#fff;border-radius:8px;padding:8px 18px;font-size:12px;font-weight:700;">保存</button></div>';
        layer.appendChild(win);
        requestAnimationFrame(function () { win.style.transition = 'all .5s cubic-bezier(.22,.61,.36,1)'; win.style.opacity = '1'; win.style.transform = 'translate(-50%,-50%) scale(1)'; });
        await wait(600); if (!alive()) return;
        await cShow();
        var sel = win.querySelector('[data-model]');
        await cClick(sel, { moveMs: 360, clickDelay: 70, afterMs: 200 });
        await wait(900); if (!alive()) return;
        await cClick(win.querySelector('button:last-child'), { moveMs: 300, clickDelay: 60, afterMs: 150 });
        await wait(900); if (!alive()) return;
        win.style.opacity = '0'; win.style.transform = 'translate(-50%,-50%) scale(.92)';
        await wait(420);
        try { win.remove(); } catch (e) {}
      }
      async function demoMmdMini() {
        var layer = autoDemoFxLayer();
        var box = document.createElement('div');
        box.style.cssText = 'position:absolute;left:58%;top:48%;width:300px;height:340px;transform:translate(-50%,-50%) scale(.8);opacity:0;border-radius:18px;background:linear-gradient(160deg,#0f172a,#1e293b);box-shadow:0 24px 60px rgba(2,6,23,.45);border:1px solid rgba(148,163,184,.35);overflow:hidden;pointer-events:auto;';
        box.innerHTML = '<div style="height:36px;display:flex;align-items:center;justify-content:space-between;padding:0 12px;background:rgba(15,23,42,.85);border-bottom:1px solid rgba(148,163,184,.2);color:#e2e8f0;font-size:12px;font-weight:700;"><span>MMD 模型预览</span><span style="opacity:.6;">×</span></div>' +
          '<div data-stage style="height:230px;position:relative;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 45%, rgba(59,130,246,.42), transparent 62%);perspective:700px;">' +
          '<div data-cube style="width:96px;height:96px;transform-style:preserve-3d;animation:demoSpin 6s linear infinite;">' +
          '<div style="position:absolute;inset:0;background:linear-gradient(135deg,#60a5fa,#a78bfa);opacity:.85;transform:translateZ(48px);"></div>' +
          '<div style="position:absolute;inset:0;background:linear-gradient(135deg,#34d399,#3b82f6);opacity:.75;transform:rotateY(90deg) translateZ(48px);"></div>' +
          '<div style="position:absolute;inset:0;background:linear-gradient(135deg,#f472b6,#a78bfa);opacity:.75;transform:rotateX(90deg) translateZ(48px);"></div>' +
          '</div></div>' +
          '<div style="padding:12px 14px;color:#cbd5e1;font-size:12px;line-height:1.6;">支持导入自定义模型与图片<br><span style="opacity:.65;">PMX / VMD / 场景背景自由搭配</span></div>';
        layer.appendChild(box);
        try { var st = document.createElement('style'); st.id = 'demo-mmd-keyframes'; st.textContent = '@keyframes demoSpin{from{transform:rotateX(-18deg) rotateY(0deg)}to{transform:rotateX(-18deg) rotateY(360deg)}}'; if (!document.getElementById('demo-mmd-keyframes')) document.head.appendChild(st); } catch (e) {}
        requestAnimationFrame(function () { box.style.transition = 'all .55s cubic-bezier(.22,.61,.36,1)'; box.style.opacity = '1'; box.style.transform = 'translate(-50%,-50%) scale(1)'; });
        await wait(700); if (!alive()) return;
        await cShow();
        await cClick(box.querySelector('[data-stage]'), { moveMs: 420, clickDelay: 70, afterMs: 180 });
        await wait(2400); if (!alive()) return;
        box.style.opacity = '0'; box.style.transform = 'translate(-50%,-50%) scale(.9)';
        await wait(450);
        try { box.remove(); } catch (e) {}
      }
      async function demoRdpMini() {
        var layer = autoDemoFxLayer();
        var box = document.createElement('div');
        box.style.cssText = 'position:absolute;left:50%;top:50%;width:560px;height:360px;transform:translate(-50%,-50%) scale(.86);opacity:0;border-radius:14px;background:#0b1220;box-shadow:0 30px 80px rgba(2,6,23,.5);border:1px solid rgba(148,163,184,.35);overflow:hidden;pointer-events:auto;';
        box.innerHTML = '<div style="height:34px;background:#111827;display:flex;align-items:center;justify-content:space-between;padding:0 12px;color:#cbd5e1;font-size:12px;font-weight:700;border-bottom:1px solid rgba(148,163,184,.2);"><span>桌面分身 · 独立 Windows 会话</span><span style="opacity:.6;">— □ ×</span></div>' +
          '<div style="position:relative;height:calc(100% - 34px);background:linear-gradient(135deg,#1d4ed8,#7c3aed 55%,#0ea5e9);">' +
          '<div style="position:absolute;left:22px;top:22px;display:flex;flex-direction:column;gap:16px;color:#fff;font-size:11px;text-align:center;">' +
          '<div><div style="width:44px;height:44px;border-radius:10px;background:rgba(255,255,255,.2);display:flex;align-items:center;justify-content:center;font-size:18px;margin:0 auto 5px;">此</div>此电脑</div>' +
          '<div><div style="width:44px;height:44px;border-radius:10px;background:rgba(255,255,255,.2);display:flex;align-items:center;justify-content:center;font-size:18px;margin:0 auto 5px;">作</div>作业上传</div></div>' +
          '<div style="position:absolute;right:46px;top:40px;padding:16px 20px;border-radius:14px;background:rgba(15,23,42,.62);border:1px solid rgba(255,255,255,.18);color:#fff;backdrop-filter:blur(8px);"><div style="font-size:15px;font-weight:800;margin-bottom:6px;">桌面分身已启动</div><div style="font-size:12px;opacity:.8;line-height:1.6;">独立的 Windows 桌面会话<br>与主系统安全隔离 · 远程操控</div></div>' +
          '<div style="position:absolute;left:0;right:0;bottom:0;height:40px;background:rgba(15,23,42,.78);display:flex;align-items:center;justify-content:center;gap:22px;color:#e2e8f0;font-size:14px;"><span>⊞</span><span>🔍</span><span>📁</span><span>🌐</span></div></div>';
        layer.appendChild(box);
        requestAnimationFrame(function () { box.style.transition = 'all .6s cubic-bezier(.22,.61,.36,1)'; box.style.opacity = '1'; box.style.transform = 'translate(-50%,-50%) scale(1)'; });
        await wait(800); if (!alive()) return;
        await cShow();
        await cClick(box, { moveMs: 420, clickDelay: 60, afterMs: 200 });
        await wait(8600); if (!alive()) return;
        box.style.opacity = '0'; box.style.transform = 'translate(-50%,-50%) scale(.92)';
        await wait(500);
        try { box.remove(); } catch (e) {}
      }

      // 按索引顺序执行的演示分块：插入/移动/调整顺序只需改 blocks 数组
      var blocks = [
        {
          id: 'intro',
          label: '功能简介',
          duration: 5600,
          run: async function () {
            try { document.body.classList.remove('demo-auto-2d', 'demo-pick-focus'); } catch (e) {}
            try { document.body.classList.add('demo-about-hide'); } catch (e) {}
            try { autoDemoStage({ title: ' ', subtitle: ' ', marquee: false, shift: false, about: {
              centered: true,
              heading: '我和AI开发了一个集成超多功能的APP',
              logoImage: 'icon.ico',
              title: 'upload-system-client · 作业上传系统',
              lines: [
                { text: 'https://github.com/anghaoyu16/upload_system_client', small: true },
                { text: '50000+ 行代码', small: true }
              ]
            } }); } catch (e) {}
            await cHide();
            await wait(5200);
          }
        },
        {
          id: 'guide',
          label: '引导页面',
          duration: 5700,
          run: async function () {
            try { document.body.classList.remove('demo-about-hide'); } catch (e) {}
            try { document.body.classList.remove('demo-auto-2d', 'demo-pick-focus'); } catch (e2) {}
            try { switchPage('custom-home'); } catch (e3) {}
            stageCopy('初始化引导', '快速了解作业上传系统的主要功能与使用方式', { marquee: true });
            await wait(350); if (!alive()) return;
            try { if (window.__openFirstGuide) window.__openFirstGuide(true); } catch (e4) {}
            await wait(4600); if (!alive()) return;
            autoDemoHideGuide(false);
            await wait(620);
          }
        },
        {
          id: 'custom-home',
          label: '自定义主页',
          duration: 15600,
          run: async function () {
            try { document.body.classList.remove('demo-about-hide'); } catch (e) {}
            stageCopy(DEFAULT_COPY.title, DEFAULT_COPY.subtitle, {});
            try { switchPage('custom-home'); } catch (e) {}
            try { document.body.classList.add('demo-auto-2d'); } catch (e) {}
            var addBtn = document.getElementById('ch-add-btn');
            if (!isShown(addBtn)) { await wait(800); addBtn = document.getElementById('ch-add-btn'); }
            if (!isShown(addBtn)) return;
            try { addBtn.click(); } catch (e) {}
            setCopy('全自定义卡片主页', '自由添加卡片 · 随心排列专属工作台', true);
            // 展开时立即淡出并临时隐藏其他页面元素，列表展开完直接平滑过渡到中间
            try { document.body.classList.add('demo-pick-focus'); } catch (eH) {}
            await wait(120); if (!alive()) return;
            // 程序化自动展开所有折叠分组
            var guard = 0;
            while (alive() && guard < 40) {
              guard++;
              var gg = document.querySelector('#ch-pick-wrap.show .ch-pick-expand:not(.expanded)');
              if (!gg) break;
              try { gg.click(); } catch (e) {}
              await wait(240);
            }
            if (!alive()) return;
            setCopy('丰富卡片 · 一应俱全', '天气、日历、音乐、命令行、小游戏……按需选择', true);
            // 不调整窗口宽度，主窗口平移与卡片放大同时进行，平滑过渡到中间
            var mvC = autoDemoWindowCentered ? null : autoDemoCenterWindow(true);
            autoDemoSetLocalZoom(true);
            if (mvC) await mvC;
            await wait(900); if (!alive()) return;
            setCopy('从学习到娱乐 · 一页搞定', '卡片支持自由拖拽、缩放与主题样式自定义', true);
            var picker = document.getElementById('ch-pick-wrap');
            if (picker && picker.classList.contains('show')) {
              await scrollToBottomSmooth(picker, 7600); if (!alive()) return;
              setCopy('打造你的专属工作台', '更多卡片持续更新 · 让主页更懂你', true);
              await wait(500); if (!alive()) return;
              autoDemoPickerOverview();
              await wait(3200); if (!alive()) return;
            }
            try { document.body.click(); } catch (e) {}
            await wait(300);
            try { document.body.classList.remove('demo-pick-focus'); } catch (e) {}
            autoDemoSetLocalZoom(false);
            if (autoDemoWindowCentered) await autoDemoCenterWindow(false);
            await wait(900); if (!alive()) return;
            setCopy(DEFAULT_COPY.title, DEFAULT_COPY.subtitle, false);
            try { document.body.classList.remove('demo-auto-2d'); } catch (e) {}
            await wait(520);
          }
        },
        {
          id: 'widgets',
          label: '工具',
          duration: 15200,
          run: async function () {
            try { switchPage('widgets'); } catch (e) {}
            stageCopy('工具', '多种工具，仍然在开发更多工具', {});
            await wait(700); if (!alive()) return;
            await cShow();
            await demoFanTools(); if (!alive()) return;
            await wait(250);
            await cHide();
            await wait(200);
          }
        },
        {
          id: 'games',
          label: '小游戏与外部应用',
          duration: 7800,
          run: async function () {
            try { switchPage('games'); } catch (e) {}
            stageCopy('小游戏与外部应用', '支持为所有类型文件添加快捷方式 · 多种小游戏离线畅玩', {});
            await wait(900); if (!alive()) return;
            await cShow();
            var pg = document.getElementById('page-games');
            var sc = findScroller(pg);
            if (sc && sc.scrollHeight > sc.clientHeight + 20) {
              await scrollBoxTo(sc, Math.min(sc.scrollHeight, sc.clientHeight + 260), 2400);
              await wait(350); if (!alive()) return;
            }
            var card = pg ? pg.querySelector('.game-card, .games-card, [data-game], .card') : null;
            if (card) {
              await cClick(card, { moveMs: 460, clickDelay: 80, afterMs: 300 });
              await wait(1600);
            } else await wait(1200);
            await cHide();
            await wait(250);
          }
        },
        {
          id: 'vpn',
          label: '内置VPN',
          duration: 8600,
          run: async function () {
            try { switchPage('vpn'); } catch (e) {}
            stageCopy('内置 VPN', '订阅、节点与规则管理 · 系统代理一键开关', {});
            await wait(1100); if (!alive()) return;
            await cShow();
            var sw = document.getElementById('vpn-gen-sysproxy');
            if (sw) {
              var lbl = sw.closest('label') || sw;
              await cClick(lbl, { moveMs: 520, clickDelay: 80, afterMs: 250 });
              await wait(1900); if (!alive()) return;
              await cClick(lbl, { moveMs: 300, clickDelay: 70, afterMs: 220 });
              await wait(1100);
            } else await wait(1500);
            await cHide();
            await wait(250);
          }
        },
        {
          id: 'browser',
          label: '内置浏览器',
          duration: 11800,
          run: async function () {
            try { switchPage('settings'); } catch (e) {}
            stageCopy('内置浏览器', '自定义主页导航 · 支持自定义 User-Agent', {});
            await wait(650); if (!alive()) return;
            await cShow();
            var tab = document.querySelector('.settings-tab[data-tab="browser"]');
            if (tab) { await cClick(tab, { moveMs: 420, clickDelay: 70, afterMs: 200 }); await wait(1100); if (!alive()) return; }
            try { switchPage('browser'); } catch (e) {}
            await wait(900); if (!alive()) return;
            var url = document.getElementById('browser-url');
            if (url) {
              await cClick(url, { moveMs: 480, clickDelay: 80, afterMs: 180 }); if (!alive()) return;
              await typeInto(url, 'https://github.com/anghaoyu16/upload_system_client', 52); if (!alive()) return;
              await wait(280); if (!alive()) return;
              var go = document.getElementById('browser-nav-go');
              if (go) await cClick(go, { moveMs: 280, clickDelay: 70, afterMs: 220 });
              await wait(3400);
            } else await wait(1800);
            await cHide();
            await wait(250);
          }
        },
        {
          id: 'xxt',
          label: '学习通',
          duration: 18800,
          run: async function () {
            try { if (API && API.demoOfficialXxt) API.demoOfficialXxt(false); } catch (e0) {}
            // 演示期间临时隐藏图片/视频背景（不修改任何配置）
            try { document.body.classList.add('demo-temp-no-bg'); } catch (eBG) {}
            try { switchPage('xxt'); } catch (e) {}
            stageCopy('学习通', '内置高仿学习通 · 课程、消息与 AI 辅助', {});
            // 仅临时切换 DOM 类名展示学习通皮肤，不调用会重载窗口的接口
            try { document.documentElement.classList.add('chaoxing-skin'); } catch (eS) {}
            await cShow();
            await wait(3300); if (!alive()) return;
            // 学习通皮肤演示完毕：切回正常皮肤，并恢复原背景显示
            try { document.documentElement.classList.remove('chaoxing-skin'); } catch (eS2) {}
            await wait(950); if (!alive()) return;
            try { document.body.classList.remove('demo-temp-no-bg'); } catch (eBG2) {}
            await wait(600); if (!alive()) return;
            stageCopy('学习通 · 与官方客户端对比', '快捷启动官方学习通 · 自动匹配本机已安装客户端', {});
            try { document.body.classList.add('demo-auto-2d'); } catch (e2d) {}
            if (autoDemoWindowCentered) await autoDemoCenterWindow(false);
            await wait(380); if (!alive()) return;
            try { if (typeof showToast === 'function') showToast('学习通', '正在启动学习通…', 'info', 4000); } catch (eToast) {}
            try { if (API && API.demoOfficialXxt) API.demoOfficialXxt(true); } catch (eOX) {}
            await wait(5000); if (!alive()) return;
            try { if (API && API.demoOfficialXxt) API.demoOfficialXxt(false); } catch (eOX2) {}
            try { document.body.classList.remove('demo-auto-2d'); } catch (e2d2) {}
            await wait(750); if (!alive()) return;
            stageCopy('学习通 · AI 辅助', '在应用内直接调用默认项目的 AI 智能体', {});
            var chatOk = await demoMmdAiChat('搜索一下"学习通"内的"课程"元素');
            if (!chatOk) await demoAiPanel('搜索一下"学习通"内的"课程"元素', '已定位到「课程」元素：位于左侧导航栏第 2 项，点击即可进入课程列表。需要我帮你打开吗？');
            await cHide();
            await wait(300);
          }
        },
        {
          id: 'mmd-ai',
          label: 'MMD与AI',
          duration: 10800,
          run: async function () {
            try { switchPage('mmd'); } catch (e) {}
            stageCopy('MMD 模型与图片', 'MMD 小窗预览 · 支持导入自定义模型与图片', {});
            await wait(700); if (!alive()) return;
            await demoMmdMini(); if (!alive()) return;
            stageCopy('MMD AI · 默认项目', '使用默认项目的 AI 配置窗口 · 自定义模型与提示词', {});
            try { switchPage('mmd'); } catch (e2) {}
            await wait(650); if (!alive()) return;
            var aiCard = document.getElementById('mmd-ai-only-card');
            if (aiCard) {
              await cShow();
              await cClick(aiCard, { moveMs: 360, clickDelay: 70, afterMs: 300 });
              await wait(1300); if (!alive()) return;
            } else await cShow();
            var defProj = await demoMmdDefaultProject();
            var cards = document.querySelectorAll('#mmdai-list-left .mmdai-project-card[data-proj-id]');
            var targetCard = null;
            for (var ci = 0; ci < cards.length; ci++) {
              if ((cards[ci].textContent || '').indexOf('默认项目') >= 0) { targetCard = cards[ci]; break; }
            }
            if (!targetCard && cards.length) targetCard = cards[0];
            if (targetCard) {
              await cClick(targetCard, { moveMs: 320, clickDelay: 60, afterMs: 250 });
              await wait(650); if (!alive()) return;
            }
            var cfgBtn = document.getElementById('mmdai-config-ai-btn');
            if (cfgBtn) {
              await cClick(cfgBtn, { moveMs: 340, clickDelay: 70, afterMs: 300 });
              await wait(900); if (!alive()) return;
            }
            if (!document.querySelector('.mmd-ai-cfg-overlay')) {
              try { if (window._mmdAI && window._mmdAI.showAIConfigDialog) window._mmdAI.showAIConfigDialog(defProj); } catch (e3) {}
              await wait(900); if (!alive()) return;
            }
            await wait(1900); if (!alive()) return;
            var cfgOv = document.querySelector('.mmd-ai-cfg-overlay');
            if (cfgOv) {
              var cfgClose = cfgOv.querySelector('.mmd-ai-cfg-close, .mmd-ai-cfg-cancel');
              if (cfgClose) await cClick(cfgClose, { moveMs: 280, clickDelay: 60, afterMs: 180 });
              await wait(450);
            }
            await cHide();
            await wait(200);
          }
        },
        {
          id: 'rdp',
          label: '桌面分身',
          duration: 10800,
          run: async function () {
            try { switchPage('desktop-clone'); } catch (e) {}
            stageCopy('桌面分身', 'Windows 桌面分身 · 独立会话，安全隔离', {});
            try { await cHide(); } catch (e2) {}
            // 使用真实桌面分身页面，等待手动连接/启动演示
            await wait(10200);
          }
        },
        {
          id: 'settings',
          label: '设置',
          duration: 7200,
          run: async function () {
            try { switchPage('settings'); } catch (e) {}
            stageCopy('设置', '高度可定制的个性化配置中心 · 全部选项卡一览', {});
            await wait(750); if (!alive()) return;
            var tabs = Array.prototype.slice.call(document.querySelectorAll('.settings-tab')).filter(isShown);
            await cShow();
            for (var i = 0; i < tabs.length; i++) {
              if (!alive()) return;
              var tb = tabs[i];
              await cClick(tb, { moveMs: 180, clickDelay: 40, afterMs: 60 });
              await wait(260); if (!alive()) return;
              var panel = document.querySelector('.settings-panel.active');
              if (panel) {
                var sc = findScroller(panel);
                if (sc && sc.scrollHeight > sc.clientHeight + 12) {
                  try { sc.style.scrollBehavior = 'smooth'; sc.scrollTop = Math.min(sc.scrollHeight, sc.clientHeight + 90); } catch (eS1) {}
                }
              }
            }
            await wait(700);
            await cHide();
            await wait(200);
          }
        },
        {
          id: 'about',
          label: '关于项目',
          duration: 8400,
          run: async function () {
            try { if (API && API.demoOfficialXxt) API.demoOfficialXxt(false); } catch (e) {}
            try { if (API && API.demoWindowScale) API.demoWindowScale(1); } catch (e) {}
            try { document.body.classList.remove('demo-auto-2d', 'demo-pick-focus', 'demo-temp-no-bg'); } catch (e) {}
            try { document.body.classList.add('demo-about-hide'); } catch (e) {}
            autoDemoStage({
              title: ' ', subtitle: ' ', marquee: false, shift: false, centered: false,
              about: {
                logo: '★',
                title: 'APP github',
                lines: [
                  'https://github.com/anghaoyu16/upload_system_client',
                  '50000+ 行代码',
                  '耗时总计用时 500+ 小时（AI 交流与测试实际总时间）',
                  '欢迎下载体验，会处理所有 issue',
                  '求 Star ⭐'
                ]
              }
            });
            await cHide();
            await wait(7800);
            try { document.body.classList.remove('demo-about-hide'); } catch (e) {}
          }
        }
      ];

      try {
        while (autoDemoActiveNow && token === autoDemoScriptToken) {
          var startBi = 0;
          if (autoDemoJumpPending >= 0) {
            startBi = Math.max(0, Math.min(autoDemoJumpPending, blocks.length - 1));
            autoDemoJumpPending = -1;
            await autoDemoResetScene(!!(blocks[startBi] && blocks[startBi].id === 'custom-home'));
            if (!autoDemoActiveNow || token !== autoDemoScriptToken) break;
          }
          for (var bi = startBi; bi < blocks.length; bi++) {
            if (!autoDemoActiveNow || token !== autoDemoScriptToken) break;
            if (autoDemoJumpPending >= 0) break;
            var blk = blocks[bi];
            var blkDur = blk.duration || 5000;
            var blkStart = performance.now();
            if (autoDemoProgressTimer) { try { clearInterval(autoDemoProgressTimer); } catch (e) {} autoDemoProgressTimer = null; }
            autoDemoSetProgress(bi, 0);
            autoDemoProgressTimer = setInterval(function () {
              if (!alive()) { try { clearInterval(autoDemoProgressTimer); } catch (e) {} autoDemoProgressTimer = null; return; }
              var pct = Math.min(99, ((performance.now() - blkStart) / blkDur) * 100);
              autoDemoSetProgress(bi, pct);
            }, 80);
            try {
              await blk.run();
            } finally {
              if (autoDemoProgressTimer) { try { clearInterval(autoDemoProgressTimer); } catch (e) {} autoDemoProgressTimer = null; }
              if (autoDemoJumpPending < 0) autoDemoSetProgress(bi, 100);
            }
            if (!autoDemoActiveNow || token !== autoDemoScriptToken) break;
            if (autoDemoJumpPending >= 0) break;
          }
          if (!autoDemoActiveNow || token !== autoDemoScriptToken) break;
          if (autoDemoJumpPending >= 0) continue;
          autoDemoSetProgress(blocks.length, 100);
          await wait(1000);
        }
      } finally {
        if (token === autoDemoScriptToken) autoDemoTourRunning = false;
      }
    }

    if (!window.__autoDemoWheelPanBound) {
      window.__autoDemoWheelPanBound = true;
      document.addEventListener('wheel', function (e) {
        var bodyEl = document.body;
        if (!bodyEl.classList.contains('demo-auto-2d')) return;
        var zoom = parseFloat(bodyEl.style.getPropertyValue('--demo-zoom')) || 1;
        if (zoom <= 1.001) return;
        var tgt = e.target;
        if (tgt && tgt.closest && tgt.closest('#ch-pick-wrap')) return;
        var appEl = document.getElementById('app');
        if (!appEl) return;
        e.preventDefault();
        var vw = appEl.clientWidth || window.innerWidth;
        var vh = appEl.clientHeight || window.innerHeight;
        var px = parseFloat(bodyEl.style.getPropertyValue('--demo-pan-x')) || 0;
        var py = parseFloat(bodyEl.style.getPropertyValue('--demo-pan-y')) || 0;
        var nx = Math.max(vw - vw * zoom, Math.min(0, px - (e.deltaX || 0)));
        var ny = Math.max(vh - vh * zoom, Math.min(0, py - (e.deltaY || 0)));
        bodyEl.style.setProperty('--demo-pan-x', nx.toFixed(1) + 'px');
        bodyEl.style.setProperty('--demo-pan-y', ny.toFixed(1) + 'px');
      }, { passive: false });
    }

    var openGuideBtn = $('open-guide-btn');
    if (openGuideBtn) {
      openGuideBtn.addEventListener('click', function() {
        if (window.__openFirstGuide) { try { window.__openFirstGuide(true); } catch (e) {} }
        else showToast('再次进入引导程序', '引导程序加载失败', 'error', 4000);
      });
    }

    // ========== 2048 小游戏 ==========
    var g2048Grid = [];
    var g2048Score = 0;
    var g2048Over = false;
    var g2048Inited = false;
    var g2048GodOn = false;
    var g2048Sub = '';
    var g2048Sel = null;
    var g2048AddVal = 2;
    var g2048Values = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048];
    var g2048Moves = null;
    var g2048NewTile = null;

    function g2048Init() {
      if (g2048Inited) return;
      g2048Inited = true;
      var entry = $('game-2048-entry');
      var gameView = $('game-2048-view');
      var homeView = $('games-home-view');
      var board = $('game-2048-board');
      if (!entry || !gameView || !homeView || !board) return;

      entry.addEventListener('click', function() {
        homeView.style.display = 'none';
        var g2048AppV = $('games-app-view'); if (g2048AppV) g2048AppV.style.display = 'none';
        gamesSetLauncherVisible(false);
        gameView.style.display = 'flex';
        gameView.classList.add('game-2048-open');
        g2048Start();
        g2048BuildScale();
        g2048FitView();
      });

      var backBtn = $('game-2048-back');
      if (backBtn) backBtn.addEventListener('click', function() {
        gameView.style.display = 'none';
        gameView.classList.remove('game-2048-open');
        homeView.style.display = '';
        var g2048AppB = $('games-app-view'); if (g2048AppB) g2048AppB.style.display = '';
        gamesSetLauncherVisible(true);
      });

      var restartBtn = $('game-2048-restart');
      if (restartBtn) restartBtn.addEventListener('click', g2048Start);

      var helpBtn = $('game-2048-help');
      if (helpBtn) helpBtn.addEventListener('click', g2048ShowHelp);

      var godBtn = $('game-2048-god');
      if (godBtn) godBtn.addEventListener('click', g2048ToggleGod);

      var toolbar = $('game-2048-toolbar');
      if (toolbar) toolbar.addEventListener('click', function(e) {
        var b = e.target.closest('button');
        if (!b) return;
        if (b.id === 'game-2048-tool-cancel') g2048ToggleGod();
        else if (b.id === 'game-2048-tool-del') g2048SetSub('del');
        else if (b.id === 'game-2048-tool-add') g2048SetSub('add');
      });

      var actions = $('game-2048-actions');
      if (actions) actions.addEventListener('click', function(e) {
        var b = e.target.closest('button');
        if (!b || !g2048GodOn) return;
        var act = b.getAttribute('data-act');
        if (!act) return;
        if (g2048Sub === 'del') {
          if (act === 'back') g2048ToggleGod();
          else if (act === 'delete') g2048DeleteTile();
        } else if (g2048Sub === 'add') {
          if (act === 'back') g2048ToggleGod();
          else if (act === 'value') { g2048AddVal = parseInt(b.getAttribute('data-value'), 10) || 2; g2048SyncGodUI(); g2048RefreshSelUI(); }
          else if (act === 'custom') {
            showPrompt('自定义方块数值', '请输入要放置的方块数值（仅支持 2,4,8,16,32... 等2的幂次方）：', '').then(function(res) {
              if (res === null || res === undefined) return;
              var n = Number(String(res).trim());
              if (isFinite(n) && n > 0 && Math.log2(n) === Math.floor(Math.log2(n))) {
                g2048AddVal = n;
                g2048SyncGodUI();
                g2048RefreshSelUI();
              } else {
                showToast('提示', '请输入 2 的幂次方，例如 2,4,8,16,32', 'warning');
              }
            });
          }
          else if (act === 'place') g2048PlaceTile();
        }
      });

      document.addEventListener('keydown', function(e) {
        if (gameView.style.display === 'none') return;
        if (g2048GodOn && e.key === 'Escape') {
          g2048ToggleGod();
          return;
        }
        var dir = null;
        if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') dir = 0;
        else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') dir = 1;
        else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') dir = 2;
        else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') dir = 3;
        if (dir !== null) {
          e.preventDefault();
          g2048Move(dir);
        }
      });

      var startX = 0, startY = 0, tracking = false;
      gameView.addEventListener('touchstart', function(e) {
        if (e.target.closest('.game-2048-topbar')) return;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        tracking = true;
      }, { passive: true });
      gameView.addEventListener('touchend', function(e) {
        if (!tracking) return;
        tracking = false;
        var dx = e.changedTouches[0].clientX - startX;
        var dy = e.changedTouches[0].clientY - startY;
        if (Math.abs(dx) < 15 && Math.abs(dy) < 15) return;
        var dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 0) : (dy > 0 ? 3 : 2);
        g2048Move(dir);
      });

      board.addEventListener('click', function(e) {
        if (!g2048GodOn) return;
        var cell = e.target.closest('.g2048-cell');
        if (!cell) return;
        var r = parseInt(cell.getAttribute('data-r'), 10);
        var c = parseInt(cell.getAttribute('data-c'), 10);
        if (isNaN(r) || isNaN(c)) return;
        if (g2048Sub === 'del') {
          g2048SelectCell(g2048Grid[r][c] ? [r, c] : null);
        } else if (g2048Sub === 'add') {
          g2048SelectCell(!g2048Grid[r][c] ? [r, c] : null);
        }
      });

      board.addEventListener('dblclick', function(e) {
        if (!g2048GodOn) return;
        var cell = e.target.closest('.g2048-cell');
        if (!cell) return;
        var r = parseInt(cell.getAttribute('data-r'), 10);
        var c = parseInt(cell.getAttribute('data-c'), 10);
        if (isNaN(r) || isNaN(c)) return;
        if (g2048Sub === 'del' && g2048Grid[r][c]) {
          g2048Sel = [r, c];
          g2048DeleteTile();
        } else if (g2048Sub === 'add' && !g2048Grid[r][c]) {
          g2048Sel = [r, c];
          g2048PlaceTile();
        }
      });

      g2048Start();
      window.addEventListener('resize', function() {
        var view = $('game-2048-view');
        if (view && view.style.display !== 'none') g2048FitView();
      });
    }

    function g2048Start() {
      g2048Grid = [[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0]];
      g2048Score = 0;
      g2048Over = false;
      g2048GodOn = false;
      g2048Sub = '';
      g2048Sel = null;
      g2048AddVal = 2;
      g2048Moves = null;
      g2048NewTile = null;
      g2048SyncGodUI();
      g2048AddTile();
      g2048AddTile();
      g2048Render();
    }

    function g2048AddTile() {
      var empty = [];
      for (var r = 0; r < 4; r++) for (var c = 0; c < 4; c++) {
        if (!g2048Grid[r][c]) empty.push([r, c]);
      }
      if (!empty.length) return null;
      var p = empty[Math.floor(Math.random() * empty.length)];
      g2048Grid[p[0]][p[1]] = Math.random() < 0.9 ? 2 : 4;
      return p;
    }

    function g2048Move(dir) {
      if (g2048Over) return;
      var moved = false;
      var newGrid = [[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0]];
      var moves = [];
      for (var i = 0; i < 4; i++) {
        var tiles = [];
        for (var j = 0; j < 4; j++) {
          var r, c;
          if (dir === 0) { r = i; c = j; }
          else if (dir === 1) { r = i; c = 3 - j; }
          else if (dir === 2) { r = j; c = i; }
          else { r = 3 - j; c = i; }
          if (g2048Grid[r][c]) tiles.push({ r: r, c: c, v: g2048Grid[r][c] });
        }
        for (var k = 0, pos = 0; k < tiles.length; k++) {
          var tr, tc;
          if (dir === 0) { tr = i; tc = pos; }
          else if (dir === 1) { tr = i; tc = 3 - pos; }
          else if (dir === 2) { tr = pos; tc = i; }
          else { tr = 3 - pos; tc = i; }
          if (k + 1 < tiles.length && tiles[k].v === tiles[k + 1].v) {
            if (tiles[k].r !== tr || tiles[k].c !== tc || tiles[k + 1].r !== tr || tiles[k + 1].c !== tc) moved = true;
            moves.push({ fr: tiles[k].r, fc: tiles[k].c, tr: tr, tc: tc });
            moves.push({ fr: tiles[k + 1].r, fc: tiles[k + 1].c, tr: tr, tc: tc });
            newGrid[tr][tc] = tiles[k].v * 2;
            g2048Score += tiles[k].v * 2;
            pos++;
            k++;
          } else {
            if (tiles[k].r !== tr || tiles[k].c !== tc) moved = true;
            moves.push({ fr: tiles[k].r, fc: tiles[k].c, tr: tr, tc: tc });
            newGrid[tr][tc] = tiles[k].v;
            pos++;
          }
        }
      }
      if (!moved) return;
      g2048Grid = newGrid;
      g2048Moves = moves;
      g2048NewTile = g2048AddTile();
      g2048Render(true);
      if (!g2048CanMove()) {
        g2048Over = true;
        showToast('2048', '游戏结束，最终得分 ' + g2048Score, 'info', 5000);
      }
    }

    function g2048CanMove() {
      for (var r = 0; r < 4; r++) for (var c = 0; c < 4; c++) {
        if (!g2048Grid[r][c]) return true;
        if (c < 3 && g2048Grid[r][c] === g2048Grid[r][c + 1]) return true;
        if (r < 3 && g2048Grid[r][c] === g2048Grid[r + 1][c]) return true;
      }
      return false;
    }

    function g2048ThemeRGB() {
      try {
        var cs = getComputedStyle(document.documentElement);
        var c = cs.getPropertyValue('--theme').trim();
        var m = c.match(/^#([0-9a-f]{6})$/i);
        if (m) {
          var h = m[1];
          return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)];
        }
      } catch (e) {}
      return [42, 82, 152];
    }

    function g2048Render(animate) {
      var board = $('game-2048-board');
      if (!board) return;
      var rgb = g2048ThemeRGB();
      var step = 0;
      if (animate && g2048Moves) step = (board.clientWidth - 50) / 4 + 10;
      board.innerHTML = '';
      for (var r = 0; r < 4; r++) for (var c = 0; c < 4; c++) {
        var v = g2048Grid[r][c];
        var cell = document.createElement('div');
        cell.className = 'g2048-cell' + (v ? ' filled' : '');
        cell.setAttribute('data-r', r);
        cell.setAttribute('data-c', c);
        var isSel = g2048Sel && g2048Sel[0] === r && g2048Sel[1] === c;
        if (isSel) cell.classList.add('selected');
        if (v) {
          cell.textContent = v;
          var level = Math.log2(v);
          var alpha = Math.min(0.15 + level * 0.09, 0.92);
          cell.style.background = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + alpha.toFixed(2) + ')';
          cell.style.color = level >= 3 ? '#fff' : 'var(--text)';
          cell.style.fontSize = v >= 1024 ? '18px' : (v >= 128 ? '22px' : '30px');
          if (animate && step) {
            for (var m = 0; m < g2048Moves.length; m++) {
              if (g2048Moves[m].tr === r && g2048Moves[m].tc === c) {
                var mv = g2048Moves[m];
                if (mv.fr !== r || mv.fc !== c) {
                  cell.style.transform = 'translate(' + ((mv.fc - c) * step) + 'px,' + ((mv.fr - r) * step) + 'px)';
                  cell.setAttribute('data-glide', '1');
                }
                break;
              }
            }
          }
          if (g2048NewTile && g2048NewTile[0] === r && g2048NewTile[1] === c) {
            cell.classList.add('new');
          }
        } else if (g2048GodOn && g2048Sub === 'add' && isSel) {
          var pv = g2048AddVal;
          cell.textContent = pv;
          cell.classList.add('preview');
          var plv = Math.log2(pv);
          var pa = Math.min(0.15 + plv * 0.09, 0.92) * 0.45;
          cell.style.background = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + pa.toFixed(2) + ')';
          cell.style.color = plv >= 3 ? '#fff' : 'var(--text)';
          cell.style.fontSize = pv >= 1024 ? '18px' : (pv >= 128 ? '22px' : '30px');
        }
        board.appendChild(cell);
      }
      var scoreEl = $('game-2048-score');
      if (scoreEl) scoreEl.textContent = g2048Score;
      if (animate && g2048Moves) {
        g2048Moves = null;
        g2048NewTile = null;
        requestAnimationFrame(function() {
          requestAnimationFrame(function() {
            var gliders = board.querySelectorAll('[data-glide="1"]');
            for (var i = 0; i < gliders.length; i++) {
              gliders[i].style.transform = '';
            }
          });
        });
      }
    }

    function g2048RefreshSelUI() {
      var boardEl = $('game-2048-board');
      if (!boardEl) return;
      var rgb = g2048ThemeRGB();
      for (var r = 0; r < 4; r++) {
        for (var c = 0; c < 4; c++) {
          var el = boardEl.querySelector('.g2048-cell[data-r="' + r + '"][data-c="' + c + '"]');
          if (!el) continue;
          var v = g2048Grid[r][c];
          var isSel = g2048Sel && g2048Sel[0] === r && g2048Sel[1] === c;
          el.classList.toggle('selected', !!isSel);
          if (v) {
            el.classList.remove('preview');
            el.textContent = v;
            var level = Math.log2(v);
            var alpha = Math.min(0.15 + level * 0.09, 0.92);
            el.style.background = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + alpha.toFixed(2) + ')';
            el.style.color = level >= 3 ? '#fff' : 'var(--text)';
            el.style.fontSize = v >= 1024 ? '18px' : (v >= 128 ? '22px' : '30px');
          } else if (g2048GodOn && g2048Sub === 'add' && isSel) {
            var pv = g2048AddVal;
            el.textContent = pv;
            el.classList.add('preview');
            var plv = Math.log2(pv);
            var pa = Math.min(0.15 + plv * 0.09, 0.92) * 0.45;
            el.style.background = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + pa.toFixed(2) + ')';
            el.style.color = plv >= 3 ? '#fff' : 'var(--text)';
            el.style.fontSize = pv >= 1024 ? '18px' : (pv >= 128 ? '22px' : '30px');
          } else {
            el.textContent = '';
            el.classList.remove('preview');
            el.style.background = '';
            el.style.color = '';
            el.style.fontSize = '';
          }
        }
      }
    }

    function g2048BuildScale() {
      var view = $('game-2048-view');
      if (!view) return;
      if (view.querySelector('#game-2048-scale')) return;
      var topbar = view.querySelector('.game-2048-topbar');
      var wrap = document.createElement('div');
      wrap.id = 'game-2048-scale';
      while (view.firstChild) wrap.appendChild(view.firstChild);
      if (topbar) view.appendChild(topbar);
      view.appendChild(wrap);
    }

    function g2048FitView() {
      var view = $('game-2048-view');
      var wrap = $('game-2048-scale');
      if (!view || !wrap) return;
      wrap.style.transform = 'none';
      var natW = 0, natH = 0, i;
      for (i = 0; i < wrap.children.length; i++) {
        var child = wrap.children[i];
        natW = Math.max(natW, child.offsetWidth);
        natH += child.offsetHeight;
      }
      if (!natW) natW = 420;
      if (!natH) natH = 600;
      var topH = 0, topbar = view.querySelector('.game-2048-topbar');
      if (topbar) topH = topbar.offsetHeight;
      var availW = Math.max(view.clientWidth - 24, 1);
      var availH = Math.max(view.clientHeight - topH - 24, 1);
      var s = Math.min(1, availW / natW, availH / natH);
      wrap.style.transformOrigin = 'center center';
      wrap.style.transform = 'scale(' + s + ')';
    }

    function g2048ShowHelp() {
      showConfirm('2048 玩法说明', '滑动屏幕 或 使用 方向键 / WASD 移动方块。\n相同数字的方块碰撞后会合并并累加得分。\n目标：拼出 2048！', '知道了');
    }

    function g2048ToggleGod() {
      g2048GodOn = !g2048GodOn;
      g2048Sub = '';
      g2048Sel = null;
      g2048SyncGodUI();
      g2048RefreshSelUI();
    }

    function g2048SetSub(mode) {
      g2048Sub = mode;
      g2048Sel = null;
      g2048SyncGodUI();
      g2048RefreshSelUI();
    }

    function g2048SelectCell(cell) {
      g2048Sel = cell;
      g2048SyncGodUI();
      g2048RefreshSelUI();
    }

    function g2048FxDel() {
      try {
        var c = getCtx();
        noise(c.currentTime, { dur: 0.40, vol: 1.0, freq: 3200, endFreq: 350, q: 1.5 });
      } catch (e) {}
    }
    function g2048FxAdd() {
      try {
        var c = getCtx();
        var t = c.currentTime;
        var dur = 0.45;
        var osc = c.createOscillator();
        var g = c.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(120, t);
        osc.frequency.exponentialRampToValueAtTime(900, t + dur);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(1.0, t + 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(g).connect(soundFxMaster);
        osc.start(t);
        osc.stop(t + dur + 0.05);
        noise(t, { dur: dur, vol: 1.0, freq: 400, endFreq: 4000, type: 'bandpass', q: 1.2 });
      } catch (e) {}
    }
    function g2048DeleteTile() {
      if (!g2048Sel) return;
      var r = g2048Sel[0], c = g2048Sel[1];
      g2048FxDel();
      var board = $('game-2048-board');
      var cellEl = board ? board.querySelector('.g2048-cell[data-r="' + r + '"][data-c="' + c + '"]') : null;
      if (cellEl) {
        cellEl.classList.add('g2048-del-anim');
        setTimeout(function() {
          g2048Grid[r][c] = 0;
          g2048Sel = null;
          if (g2048CanMove()) g2048Over = false;
          g2048SyncGodUI();
          g2048Render();
        }, 220);
      } else {
        g2048Grid[r][c] = 0;
        g2048Sel = null;
        if (g2048CanMove()) g2048Over = false;
        g2048SyncGodUI();
        g2048Render();
      }
    }

    function g2048PlaceTile() {
      if (!g2048Sel) return;
      var r = g2048Sel[0], c = g2048Sel[1];
      g2048FxAdd();
      g2048Grid[r][c] = g2048AddVal;
      g2048Sel = null;
      g2048SyncGodUI();
      g2048Render();
      var board = $('game-2048-board');
      var cellEl = board ? board.querySelector('.g2048-cell[data-r="' + r + '"][data-c="' + c + '"]') : null;
      if (cellEl) cellEl.classList.add('g2048-add-anim');
    }

    function g2048SyncGodUI() {
      var toolbar = $('game-2048-toolbar');
      var actions = $('game-2048-actions');
      if (!toolbar || !actions) return;
      if (!g2048GodOn) {
        toolbar.style.display = 'none';
        actions.style.display = 'none';
        g2048RefreshSelUI();
        return;
      }
      toolbar.style.display = '';
      var cancelBtn = $('game-2048-tool-cancel');
      var delBtn = $('game-2048-tool-del');
      var addBtn = $('game-2048-tool-add');
      var label = toolbar.querySelector('.game-2048-mode-label');
      if (g2048Sub) {
        if (cancelBtn) cancelBtn.style.display = 'none';
        if (delBtn) delBtn.style.display = 'none';
        if (addBtn) addBtn.style.display = 'none';
        if (!label) {
          label = document.createElement('span');
          label.className = 'game-2048-mode-label';
          toolbar.appendChild(label);
        }
        label.textContent = g2048Sub === 'del' ? '删除模式' : '添加模式';
      } else {
        if (cancelBtn) cancelBtn.style.display = '';
        if (delBtn) delBtn.style.display = '';
        if (addBtn) addBtn.style.display = '';
        if (label) label.remove();
      }
      actions.style.display = '';
      var html = '';
      if (g2048Sub === 'del') {
        html += '<button type="button" class="btn btn-outline btn-sm" data-act="back">返回</button>';
        html += '<button type="button" class="btn btn-danger btn-sm" data-act="delete"' + (g2048Sel ? '' : ' disabled') + '>删除</button>';
      } else if (g2048Sub === 'add') {
        html += '<div class="game-2048-value-row">';
        html += '<button type="button" class="btn btn-outline btn-sm" data-act="back">返回</button>';
        html += '<button type="button" class="btn btn-primary btn-sm" data-act="place"' + (g2048Sel ? '' : ' disabled') + '>放置</button>';
        for (var i = 0; i < g2048Values.length; i++) {
          var val = g2048Values[i];
          html += '<button type="button" class="game-2048-value-btn' + (g2048AddVal === val ? ' active' : '') + '" data-act="value" data-value="' + val + '">' + val + '</button>';
        }
        html += '<button type="button" class="game-2048-value-btn' + (g2048Values.indexOf(g2048AddVal) === -1 ? ' active' : '') + '" data-act="custom">自定义</button>';
        html += '</div>';
      } else {
        actions.style.display = 'none';
      }
      actions.innerHTML = html;
    }

    // 进入小游戏页面时初始化 2048
    var _origSwitchGames = null;
    var gamesView = $('page-games');
    if (gamesView && typeof MutationObserver !== 'undefined') {
      new MutationObserver(function() {
        if (gamesView.classList.contains('active')) {
          if (window.chGames) window.chGames.detach();
          g2048Init(); gtttInit(); gltttInit(); gmrgInit(); minesweeperInit();
        }
      }).observe(gamesView, { attributes: true, attributeFilter: ['class'] });
    }
    g2048Init();
    gtttInit();
    gltttInit();
    gmrgInit();
    minesweeperInit();
    var appsIconCache = {};
    var gamesConfigIdx = -1;

    function gamesLibSetIcon(item, dataUrl) {
      var iconEl = item.querySelector('.games-library-item-icon');
      if (!iconEl) return;
      if (dataUrl === '__folder__') {
        iconEl.classList.add('folder-icon');
        iconEl.innerHTML = '<i class="fa-solid fa-folder"></i>';
        try {
          var fi = parseInt(item.getAttribute('data-i'), 10);
          var farr = gamesLibLoad();
          if (farr[fi] && farr[fi].path && !farr[fi].folder) { farr[fi].folder = true; gamesLibSave(farr); }
        } catch (e) {}
        return;
      }
      iconEl.classList.remove('folder-icon');
      iconEl.innerHTML = '<img src="' + dataUrl + '" alt="" />';
    }
    function gamesLibLoad() {
      try {
        var arr = JSON.parse(localStorage.getItem('gamesLibrary') || '[]');
        return Array.isArray(arr) ? arr : [];
      } catch (e) { return []; }
    }
    function gamesLibSave(arr) {
      try { localStorage.setItem('gamesLibrary', JSON.stringify(arr)); } catch (e) {}
    }
    function gamesLibRender() {
      var libEl = $('games-library');
      console.log('[gamesLib] gamesLibRender 执行, libEl=', !!libEl);
      if (!libEl) return;
      var arr = gamesLibLoad();
      if (!arr.length) {
        libEl.innerHTML = '<div class="games-library-empty" id="games-library-empty" data-act="add" title="添加应用"><i class="fa-solid fa-plus"></i><span>点击添加或拖拽任意文件到此处</span><button type="button" class="btn btn-primary btn-sm"><i class="fa-solid fa-plus"></i> 添加应用</button></div>';
        return;
      }
      var html = '';
      for (var i = 0; i < arr.length; i++) {
        var it = arr[i];
        var itType = it.type || 'exe';
        var name = String(it.name || it.path || '未命名');
        var nCls = name.length > 10 ? ' sm' : (name.length > 6 ? ' md' : '');
        html += '<div class="games-library-item" data-i="' + i + '" draggable="true">';
        html += '<div class="games-library-item-hover" data-act="launch" title="启动"><span class="gl-launch-btn"><i class="fa-solid fa-play"></i>启动</span></div>';
        html += '<div class="games-library-item-actions">';
        if (itType === 'exe') {
          html += '<button type="button" class="games-library-item-btn ic-term" data-act="launch-term" title="命令行启动"><i class="fa-solid fa-terminal"></i></button>';
          html += '<button type="button" class="games-library-item-btn ic-admin" data-act="launch-admin" title="管理员权限启动"><i class="fa-solid fa-user-shield"></i></button>';
        }
        html += '<button type="button" class="games-library-item-btn ic-del" data-act="del" title="删除"><i class="fa-solid fa-trash-can"></i></button>';
        html += '<button type="button" class="games-library-item-btn ic-cfg" data-act="config" title="配置"><i class="fa-solid fa-gear"></i></button>';
        html += '</div>';
        var cfgIcon = (it.config && it.config.icon) || '';
        var cachedIcon = cfgIcon || appsIconCache[it.path];
        var fallbackIcon = itType === 'url' ? 'fa-globe' : (itType === 'cmd' ? 'fa-terminal' : (itType === 'file' ? 'fa-file' : (itType === 'folder' ? 'fa-folder' : 'fa-window-restore')));
        var isFolderIcon = !cfgIcon && (cachedIcon === '__folder__' || it.folder === true || itType === 'folder');
        html += '<div class="games-library-item-icon' + (isFolderIcon ? ' folder-icon' : '') + '" data-act="launch">';
        if (isFolderIcon) html += '<i class="fa-solid fa-folder"></i>';
        else if (cachedIcon) html += '<img src="' + cachedIcon + '" alt="">';
        else html += '<i class="fa-solid ' + fallbackIcon + '"></i>';
        html += '</div>';
        html += '<div class="games-library-item-name' + nCls + '" data-act="launch">' + name + '</div>';
        html += '</div>';
      }
      html += '<div class="games-library-add-card" data-act="add" title="添加应用"><i class="fa-solid fa-plus"></i><span>添加应用<br>或把应用拖动到该区域</span></div>';
      libEl.innerHTML = html;
      var items = libEl.querySelectorAll('.games-library-item');
      gamesLibObserveIcons(items);
    }
    var gamesLibIconObserver = null;
    var gamesLibIconQueue = [];
    var gamesLibIconLoading = 0;
    var gamesLibIconConcurrency = 3;
    initGamesLibrary();

    function gamesLibIconNext() {
      while (gamesLibIconLoading < gamesLibIconConcurrency && gamesLibIconQueue.length) {
        var job = gamesLibIconQueue.shift();
        gamesLibIconLoading++;
        job(function() {
          gamesLibIconLoading--;
          gamesLibIconNext();
        });
      }
    }
    function gamesLibObserveIcons(items) {
      var arrCur = gamesLibLoad();
      function loadItem(item) {
        var idx = parseInt(item.getAttribute('data-i'), 10);
        var it = arrCur[idx] || {}
        var p = it.path || '';
        if (!p) return;
        var itCfgIcon = (it.config && it.config.icon) || '';
        if (itCfgIcon) { gamesLibSetIcon(item, itCfgIcon); return; }
        if (appsIconCache[p]) { gamesLibSetIcon(item, appsIconCache[p]); return; }
        if (!window.electronAPI || !electronAPI.gamesGetIcon) return;
        gamesLibIconQueue.push(function(done) {
          electronAPI.gamesGetIcon(p).then(function(dataUrl) {
            if (dataUrl) {
              appsIconCache[p] = dataUrl;
              if (item.parentNode) gamesLibSetIcon(item, dataUrl);
            }
          }).catch(function() {}).then(done);
        });
        gamesLibIconNext();
      }
      for (var k = 0; k < items.length; k++) loadItem(items[k]);
    }
    function gamesLibLoadIcon(idx, p) {
      if (!window.electronAPI || !electronAPI.gamesGetIcon) return;
      electronAPI.gamesGetIcon(p).then(function(dataUrl) {
        if (!dataUrl) return;
        appsIconCache[p] = dataUrl;
        var el = $('games-library');
        var itemEl = el && el.querySelector('.games-library-item[data-i="' + idx + '"]');
        if (itemEl) gamesLibSetIcon(itemEl, dataUrl);
      }).catch(function() {});
    }
    function gamesLibAddPath(p, opts) {
      console.log('[gamesLib] gamesLibAddPath 调用, path=', p);
      if (typeof p !== 'string' || !p) return;
      var arr = gamesLibLoad();
      for (var i = 0; i < arr.length; i++) if (arr[i].path === p) return;
      var base = (opts && opts.name) ? String(opts.name) : p.split(/[\\\/]/).pop();
      var item = { name: base, path: p, config: {} };
      if (opts && opts.folder) item.folder = true;
      if (opts && opts.type) item.type = opts.type;
      arr.push(item);
      gamesLibSave(arr);
      gamesLibRender();
    }
    function gamesLibAddAnyPath(p) {
      if (typeof p !== 'string' || !p) return Promise.resolve(false);
      function shortName() {
        return p.split(/[\\/]/).pop().replace(/\.lnk$/i, '');
      }
      if (/\.lnk$/i.test(p)) {
        console.log('[gamesLib] lnk 快捷方式，解析目标:', p);
        if (!window.electronAPI || !electronAPI.gamesResolveLnk) return Promise.resolve(false);
        return electronAPI.gamesResolveLnk(p).then(function(res) {
          var target = res && typeof res === 'object' ? res.path : res;
          var isDir = !!(res && typeof res === 'object' && res.isDir);
          console.log('[gamesLib] lnk 解析结果:', p, '->', target, isDir ? '(文件夹)' : '');
          if (!target) return false;
          var nm = shortName();
          if (isDir) gamesLibAddPath(target, { folder: true, type: 'folder', name: nm });
          else if (/\.exe$/i.test(target)) gamesLibAddPath(target, { name: nm });
          else gamesLibAddPath(target, { type: 'file', name: nm });
          return true;
        }).catch(function() { return false; });
      }
      var isExe = /\.exe$/i.test(p);
      if (!isExe && window.electronAPI && electronAPI.pathIsDir) {
        return electronAPI.pathIsDir(p).then(function(isDir) {
          if (isDir) gamesLibAddPath(p, { folder: true, type: 'folder' });
          else gamesLibAddPath(p, { type: 'file' });
          return true;
        }).catch(function() {
          gamesLibAddPath(p, { type: 'file' });
          return true;
        });
      }
      gamesLibAddPath(p);
      return Promise.resolve(true);
    }
    function gamesLibResolveAdd(p) {
      console.log('[gamesLib] gamesLibResolveAdd 调用, path=', p);
      gamesLibAddAnyPath(p);
    }
    window.gamesAddShortcutPaths = function(paths) {
      if (!Array.isArray(paths)) paths = [paths];
      var n = 0;
      var seq = Promise.resolve();
      paths.forEach(function(p) {
        seq = seq.then(function() {
          return gamesLibAddAnyPath(p).then(function(ok) { if (ok) n++; });
        });
      });
      return seq.then(function() { return n; });
    };
    function gamesShowOptions(title, message, options) {
      return new Promise(function(resolve) {
        var overlay = $('generic-dialog');
        var titleEl = $('generic-dialog-title');
        var msgEl = $('generic-dialog-msg');
        var inputEl = $('generic-dialog-input');
        var cancelEl = $('generic-dialog-cancel');
        var confirmEl = $('generic-dialog-confirm');
        if (!overlay || !titleEl || !msgEl || !inputEl || !cancelEl || !confirmEl) { resolve(null); return; }
        titleEl.textContent = title;
        msgEl.textContent = message || '';
        inputEl.style.display = 'none';
        cancelEl.style.display = '';
        cancelEl.textContent = '取消';
        confirmEl.style.display = 'none';
        var wrap = overlay.querySelector('.games-options-wrap');
        if (!wrap) {
          wrap = document.createElement('div');
          wrap.className = 'games-options-wrap';
          msgEl.parentNode.insertBefore(wrap, inputEl);
        }
        wrap.innerHTML = '';
        wrap.style.display = 'block';
        for (var i = 0; i < options.length; i++) {
          (function(opt) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn btn-outline games-options-btn';
            b.textContent = opt.label;
            b.title = opt.desc || '';
            wrap.appendChild(b);
            b.addEventListener('click', function() { cleanup(opt.value); });
          })(options[i]);
        }
        overlay.classList.add('show');
        playSoundFx('dialogIn');
        function cleanup(v) {
          document.removeEventListener('keydown', keyHandler);
          overlay.classList.remove('show');
          wrap.style.display = 'none';
          confirmEl.style.display = '';
          playSoundFx('dialogOut');
          resolve(v);
        }
        cancelEl.onclick = function() { cleanup(null); };
        overlay.onclick = function(e) { if (e.target === overlay) cleanup(null); };
        var keyHandler = function(e) { if (e.key === 'Escape') { e.preventDefault(); cleanup(null); } };
        document.addEventListener('keydown', keyHandler);
      });
    }
    function gamesAddFlow() {
      gamesShowOptions('请选择类型', '', [
        { value: 'exe', label: '选择文件 / 快捷方式（支持任意格式）', desc: '可执行程序、文档、任意文件或快捷方式' },
        { value: 'url', label: '网页链接 / 快捷方式 (.url)', desc: '直接使用系统默认方式打开' },
        { value: 'cmd', label: '命令行脚本 (.bat / .ps1 / 直接命令)', desc: '选择脚本文件或输入单行命令' }
      ]).then(function(type) {
        if (!type) return;
        if (type === 'exe') {
          if (window.electronAPI && electronAPI.gamesPickExe) {
            electronAPI.gamesPickExe().then(function(p) {
              if (p) gamesLibResolveAdd(p);
            });
          }
          return;
        }
        if (type === 'url' && typeof gamesAddUrl === 'function') { gamesAddUrl(); return; }
        if (type === 'cmd' && typeof gamesAddCmd === 'function') { gamesAddCmd(); return; }
      });
    }
    function gamesLibAddUrl(v) {
      if (typeof v !== 'string' || !v) return;
      v = String(v).trim();
      if (!v) return;
      var arr = gamesLibLoad();
      for (var i = 0; i < arr.length; i++) if (arr[i].path === v) return;
      var isFile = /\.(url|website|lnk)$/i.test(v);
      var name = isFile ? v.split(/[\\\/]/).pop().replace(/\.(lnk|url|website)$/i, '') : String(v);
      arr.push({ name: name, path: v, type: 'url', config: {} });
      gamesLibSave(arr);
      gamesLibRender();
    }
    function gamesAddUrl() {
      gamesShowOptions('添加网址 / 快捷方式', '', [
        { value: 'input', label: '输入网址', desc: '如 https://www.example.com，以默认浏览器打开' },
        { value: 'pick', label: '选择快捷方式文件 (.url)', desc: '从本地选择 .url 网页快捷方式' }
      ]).then(function(mode) {
        if (!mode) return;
        if (mode === 'pick') {
          if (window.electronAPI && electronAPI.gamesPickUrl) {
            electronAPI.gamesPickUrl().then(function(p) { if (p) gamesLibAddUrl(p); });
          }
          return;
        }
        showPrompt('输入网址', '请输入要添加的网址（将以系统默认方式打开）：', 'https://').then(function(v) {
          if (!v || typeof v !== 'string') return;
          v = String(v).trim();
          if (v) gamesLibAddUrl(v);
        });
      });
    }
    function gamesLibAddCmd() {
      var arr = gamesLibLoad();
      var v = (arguments[0] !== undefined) ? arguments[0] : '';
      if (typeof v !== 'string' || !v) return;
      v = String(v).trim();
      if (!v) return;
      var isFile = !/\n/.test(v) && /\.[a-z0-9]{2,4}$/i.test(v) && !/\s/.test(v);
      for (var i = 0; i < arr.length; i++) {
        if (arr[i].type === 'cmd' && ((arr[i].config && arr[i].config.scriptCmd) === v || (arr[i].config && arr[i].config.scriptPath) === v)) return;
      }
      var entry = { name: isFile ? v.split(/[\\\/]/).pop() : '命令', path: '', type: 'cmd', config: {} };
      if (isFile) {
        entry.path = v;
        entry.config.scriptPath = v;
        entry.config.scriptCmd = '';
      } else {
        entry.name = v;
        entry.config.scriptCmd = v;
        entry.config.scriptPath = '';
      }
      arr.push(entry);
      gamesLibSave(arr);
      gamesLibRender();
    }
    function gamesAddCmd() {
      gamesShowOptions('添加命令行脚本', '', [
        { value: 'file', label: '打开文件', desc: '选择本地的 .bat / .ps1 等脚本文件' },
        { value: 'cmd', label: '直接输入命令', desc: '输入一条单行命令，启动时直接执行' }
      ]).then(function(mode) {
        if (!mode) return;
        if (mode === 'file') {
          if (window.electronAPI && electronAPI.gamesPickScript) {
            electronAPI.gamesPickScript().then(function(p) { if (p) gamesLibAddCmd(p); });
          }
          return;
        }
        showConfirm('安全提醒', '一些命令可能会对你的计算机有危害\n请自行判断', '继续').then(function(ok) {
          if (!ok) return;
          showPrompt('输入命令', '请输入要执行的单行命令：', '').then(function(v) {
            if (!v || typeof v !== 'string') return;
            v = String(v).trim();
            if (v) gamesLibAddCmd(v);
          });
        });
      });
    }
    function parseCmdLine(str) {
      var re = /"([^"]*)"|'([^']*)'|(\S+)/g;
      var out = [];
      var m;
      while ((m = re.exec(String(str || ''))) !== null) {
        out.push(m[1] !== undefined ? m[1] : (m[2] !== undefined ? m[2] : m[3]));
      }
      return out;
    }
    function gamesLibRemove(idx) {
      var arr = gamesLibLoad();
      if (idx < 0 || idx >= arr.length) return;
      arr.splice(idx, 1);
      gamesLibSave(arr);
      gamesLibRender();
    }
    function gamesSetLauncherVisible(show) {
      var lv = $('games-launcher-view');
      if (lv) lv.style.display = show ? '' : 'none';
    }
    var mcLauncherInitDone = false;
    var mcOfflineName = localStorage.getItem('mcOfflineName') || '';
    function mcEls(id){ return document.querySelectorAll('#' + id); }
    function mcSkinToAvatar(imgEl, skinUrl) {
      if (!imgEl) return;
      if (!skinUrl) { imgEl.onerror = function(){ imgEl.onerror = null; }; return; }
      var base = String(skinUrl).replace(/^http:\/\//i, 'https://');
      var key = 'mcSkin_' + encodeURIComponent(base);
      try {
        var headCache = localStorage.getItem(key);
        if (headCache) { imgEl.onerror = null; imgEl.src = headCache; return; }
      } catch(e){}
      var tries = 0;
      function attempt() {
        tries++;
        var im = new Image();
        im.crossOrigin = 'anonymous';
        im.onload = function(){
          try {
            var c = document.createElement('canvas');
            c.width = 96; c.height = 96;
            var g = c.getContext('2d');
            g.imageSmoothingEnabled = false;
            g.drawImage(im, 8, 8, 8, 8, 4, 4, 88, 88);
            g.drawImage(im, 40, 8, 8, 8, 0, 0, 96, 96);
            imgEl.onerror = null;
            var dv = c.toDataURL('image/png');
            try { localStorage.setItem(key, dv); } catch(e){}
            imgEl.src = dv;
          } catch(e){ if (tries < 3) { setTimeout(attempt, 250); } else { imgEl.onerror = null; } }
        };
        im.onerror = function(){ if (tries < 3) { setTimeout(attempt, 250); } else { imgEl.onerror = null; } };
        im.src = base;
      }
      attempt();
    }
    function mcOfficialSkinUrl(name, cb) {
      var done = function(url){ if (cb) cb(url || ''); };
      var parse = function(d){
        var v = d && d.properties && d.properties[0] && d.properties[0].value;
        if (!v) return done(null);
        try {
          var tx = JSON.parse(atob(v));
          done((tx.textures && tx.textures.SKIN && tx.textures.SKIN.url) || null);
        } catch(e){ done(null); }
      };
      if (!name) {
        fetch('https://sessionserver.mojang.com/session/minecraft/profile/069a79f444e94726a5befca90e38aaf5')
          .then(function(r){ return r.status === 200 ? r.json() : null; })
          .then(parse)
          .catch(function(){ done(null); });
        return;
      }
      fetch('https://api.mojang.com/users/profiles/minecraft/' + encodeURIComponent(name))
        .then(function(r){ return r.status === 200 ? r.json() : null; })
        .then(function(b){
          if (!b || !b.id) return done(null);
          return fetch('https://sessionserver.mojang.com/session/minecraft/profile/' + b.id)
            .then(function(r){ return r.status === 200 ? r.json() : null; })
            .then(parse);
        })
        .catch(function(){ done(null); });
    }
    function mcHeadsAvatarUrl(name) {
      var n = (typeof name === 'string' ? name : '').trim() || 'steve';
      return 'https://mc-heads.net/avatar/' + encodeURIComponent(n) + '/64';
    }
    function mcLoadHeadsAvatar(imgEl, name) {
      if (!imgEl) return;
      var n = (typeof name === 'string' ? name : '').trim() || 'steve';
      var key = 'mcHead_' + n;
      try {
        var headCache = localStorage.getItem(key);
        if (headCache) { imgEl.onerror = null; imgEl.src = headCache; return; }
      } catch(e){}
      var url = mcHeadsAvatarUrl(n);
      var tries = 0;
      function attempt(){
        tries++;
        var im = new Image();
        im.crossOrigin = 'anonymous';
        im.onload = function(){
          try {
            var c = document.createElement('canvas');
            c.width = im.naturalWidth || 64; c.height = im.naturalHeight || 64;
            var g = c.getContext('2d');
            g.drawImage(im, 0, 0);
            var dv = c.toDataURL('image/png');
            try { localStorage.setItem(key, dv); } catch(e){}
            imgEl.onerror = null;
            imgEl.src = dv;
          } catch(e){ if (tries < 3) { setTimeout(attempt, 300); } else { imgEl.onerror = null; } }
        };
        im.onerror = function(){
          if (tries < 3) { setTimeout(attempt, 300); }
          else { imgEl.onerror = null; }
        };
        im.src = url;
      }
      attempt();
    }
    function updateMinecraftAvatar() {
      var avatars = mcEls('mc-offline-avatar');
      if (!avatars.length) return;
      Array.prototype.forEach.call(avatars, function(avatar){ mcLoadHeadsAvatar(avatar, 'steve'); });
    }
    function mcMsSkinAvatar(imgEl, skinUrl) {
      if (!imgEl) return;
      if (!skinUrl) { mcOfficialSkinUrl('', function(u){ mcSkinToAvatar(imgEl, u); }); return; }
      mcSkinToAvatar(imgEl, skinUrl);
    }
    var mcNameEditing = false;
    function mcFitInputWidth() {
      var inputs = mcEls('mc-offline-name');
      if (!inputs.length) return;
      var input = inputs[0];
      var text = input.value || input.placeholder;
      var span = document.createElement('span');
      span.style.cssText = 'visibility:hidden;position:absolute;white-space:nowrap;';
      span.style.font = getComputedStyle(input).font;
      span.textContent = text;
      document.body.appendChild(span);
      var w = span.offsetWidth;
      document.body.removeChild(span);
      var nw = Math.max(Math.ceil(w) + 12, 50) + 'px';
      Array.prototype.forEach.call(inputs, function(it){ it.style.width = nw; });
    }
    function mcNameShowMode() {
      mcNameEditing = false;
      Array.prototype.forEach.call(mcEls('mc-name-edit'), function(edit){
        edit.setAttribute('title', '修改玩家名'); edit.innerHTML = '<i class="fa-solid fa-pen"></i>';
      });
      Array.prototype.forEach.call(mcEls('mc-offline-name'), function(input){
        input.classList.remove('editing');
        input.readOnly = true;
        input.value = mcOfflineName;
        input.placeholder = mcOfflineName ? '' : '未设置';
      });
      mcFitInputWidth();
    }
    function mcNameEditMode() {
      mcNameEditing = true;
      Array.prototype.forEach.call(mcEls('mc-name-edit'), function(edit){
        edit.setAttribute('title', '保存'); edit.innerHTML = '<i class="fa-solid fa-check"></i>';
      });
      var inputs = mcEls('mc-offline-name');
      Array.prototype.forEach.call(inputs, function(input){
        input.placeholder = '输入玩家名';
        input.classList.add('editing');
        input.readOnly = false;
        input.style.width = '';
        input.value = mcOfflineName;
      });
      if (inputs.length) { inputs[0].focus(); inputs[0].select(); }
    }
    function mcNameSave() {
      var inputs = mcEls('mc-offline-name');
      var active = document.activeElement;
      var input = active && active.classList && active.classList.contains('editing') ? active : inputs[0];
      var v = input ? (input.value || '').trim().slice(0, 16) : '';
      if (v) localStorage.setItem('mcOfflineName', v);
      mcOfflineName = v;
      updateMinecraftAvatar(mcOfflineName);
      mcNameShowMode();
    }
    function initMinecraftLauncher() {
      if (mcLauncherInitDone) return;
      mcLauncherInitDone = true;
      mcOfflineName = localStorage.getItem('mcOfflineName') || '';
      var tabs = document.querySelectorAll('.mc-account-tab');
      function applyMcTab(id){
        Array.prototype.forEach.call(tabs, function(x){ x.classList.toggle('active', x.getAttribute('data-id') === id); });
        Array.prototype.forEach.call(mcEls('mc-account-offline'), function(off){ off.style.display = id === 'offline' ? '' : 'none'; });
        Array.prototype.forEach.call(mcEls('mc-account-microsoft'), function(ms){ ms.style.display = id === 'microsoft' ? '' : 'none'; });
        if (id === 'offline') {
          updateMinecraftAvatar(mcOfflineName);
        } else if (id === 'microsoft') {
          try {
            var nowMc = JSON.parse(localStorage.getItem('mcMsProfile') || 'null');
            Array.prototype.forEach.call(mcEls('mc-ms-avatar'), function(x){ mcMsSkinAvatar(x, nowMc && nowMc.avatar ? nowMc.avatar : ''); });
          } catch(e2){}
        }
      }
      var savedTab = 'offline';
      try { savedTab = localStorage.getItem('mcAccountTab') || 'offline'; } catch(e){}
      applyMcTab(savedTab);
      window.addEventListener('mcAccountChanged', function(){
        try { savedTab = localStorage.getItem('mcAccountTab') || 'offline'; } catch(e){}
        mcOfflineName = localStorage.getItem('mcOfflineName') || '';
        applyMcTab(savedTab);
        Array.prototype.forEach.call(mcEls('mc-offline-name'), function(input){
          input.value = mcOfflineName;
          input.placeholder = mcOfflineName ? '' : '未设置';
        });
        updateMinecraftAvatar(mcOfflineName);
        try {
          var mcNow = JSON.parse(localStorage.getItem('mcMsProfile') || 'null');
          if (mcNow && mcNow.username) {
            Array.prototype.forEach.call(mcEls('mc-ms-name'), function(pn){ pn.textContent = mcNow.username; });
            Array.prototype.forEach.call(mcEls('mc-ms-avatar'), function(pa){ mcMsSkinAvatar(pa, mcNow.avatar); });
            Array.prototype.forEach.call(mcEls('mc-ms-profile'), function(pp){ pp.style.display = ''; });
            Array.prototype.forEach.call(mcEls('mc-ms-login-btn'), function(pb){ pb.style.display = 'none'; });
          } else {
            Array.prototype.forEach.call(mcEls('mc-ms-name'), function(ln){ ln.textContent = '未登录'; });
            Array.prototype.forEach.call(mcEls('mc-ms-avatar'), function(la){ la.onerror = function(){ la.onerror = null; }; la.src = ''; });
            Array.prototype.forEach.call(mcEls('mc-ms-profile'), function(lp){ lp.style.display = 'none'; });
            Array.prototype.forEach.call(mcEls('mc-ms-login-btn'), function(lb){ lb.style.display = ''; });
          }
        } catch(e2){}
      });
      Array.prototype.forEach.call(tabs, function(t){
        t.addEventListener('click', function(){
          var id = t.getAttribute('data-id');
          applyMcTab(id);
          try { localStorage.setItem('mcAccountTab', id); } catch(e){}
        });
      });
      Array.prototype.forEach.call(mcEls('mc-name-edit'), function(editBtn){
        editBtn.addEventListener('click', function(){ if (mcNameEditing) mcNameSave(); else mcNameEditMode(); });
      });
      Array.prototype.forEach.call(mcEls('mc-ms-login-btn'), function(msBtn){
        msBtn.addEventListener('click', function(){
          var dlg = $('mc-device-code-modal');
          if (dlg) dlg.classList.remove('show');
          showToast('提示', '正在准备登录，请稍后', 'info', 3000, true);
          if (window.electronAPI && window.electronAPI.openMcLoginWindow) {
            window.electronAPI.openMcLoginWindow();
          }
        });
      });
      if (window.electronAPI && window.electronAPI.mcLoginCode) {
        window.electronAPI.mcLoginCode(function(info){
          var codeEl = $('mc-device-code');
          if (codeEl && info && info.userCode) codeEl.textContent = info.userCode;
          var dlg = $('mc-device-code-modal');
          if (dlg) dlg.classList.add('show');
        });
      }
      var mcCancelBtn = $('mc-device-cancel');
      if (mcCancelBtn) mcCancelBtn.addEventListener('click', function(){
        var dlg = $('mc-device-code-modal');
        if (dlg) dlg.classList.remove('show');
        if (window.electronAPI && window.electronAPI.mcLoginCancel) {
          window.electronAPI.mcLoginCancel();
        }
      });
      if (window.electronAPI && window.electronAPI.mcMsLoginSuccess) {
        window.electronAPI.mcMsLoginSuccess(function(player){
          var dlg = $('mc-device-code-modal');
          if (dlg) dlg.classList.remove('show');
          if (!player || !player.username) return;
          Array.prototype.forEach.call(mcEls('mc-ms-name'), function(pn){ pn.textContent = player.username; });
          Array.prototype.forEach.call(mcEls('mc-ms-avatar'), function(pa){ mcMsSkinAvatar(pa, player.avatar); });
          Array.prototype.forEach.call(mcEls('mc-ms-profile'), function(pp){ pp.style.display = ''; });
          Array.prototype.forEach.call(mcEls('mc-ms-login-btn'), function(pb){ pb.style.display = 'none'; });
          try { localStorage.setItem('mcMsProfile', JSON.stringify(player)); } catch(e){}
          showToast('成功', '已登录 Microsoft 账户：' + player.username, 'success', 4000, false);
        });
        window.electronAPI.mcMsLoginError(function(msg){
          var dlg = $('mc-device-code-modal');
          if (dlg) dlg.classList.remove('show');
          showToast('登录失败', msg || 'Microsoft 登录流程出错', 'error', 6000, true);
        });
      }
      Array.prototype.forEach.call(mcEls('mc-ms-logout-btn'), function(logoutBtn){
        logoutBtn.addEventListener('click', function(){
          try { localStorage.removeItem('mcMsProfile'); } catch(e){}
          Array.prototype.forEach.call(mcEls('mc-ms-name'), function(loName){ loName.textContent = '未登录'; });
          Array.prototype.forEach.call(mcEls('mc-ms-avatar'), function(loAv){ loAv.onerror = function(){ loAv.onerror = null; }; loAv.src = ''; });
          Array.prototype.forEach.call(mcEls('mc-ms-profile'), function(loProf){ loProf.style.display = 'none'; });
          Array.prototype.forEach.call(mcEls('mc-ms-login-btn'), function(loBtn){ loBtn.style.display = ''; });
          showToast('提示', '已退出 Microsoft 账户', 'info', 3000, false);
        });
      });
      try {
        var savedMc = JSON.parse(localStorage.getItem('mcMsProfile') || 'null');
        if (savedMc && savedMc.username) {
          Array.prototype.forEach.call(mcEls('mc-ms-name'), function(sn){ sn.textContent = savedMc.username; });
          Array.prototype.forEach.call(mcEls('mc-ms-avatar'), function(sa){ mcMsSkinAvatar(sa, savedMc.avatar); });
          Array.prototype.forEach.call(mcEls('mc-ms-profile'), function(sp){ sp.style.display = ''; });
          Array.prototype.forEach.call(mcEls('mc-ms-login-btn'), function(sb){ sb.style.display = 'none'; });
        }
      } catch(e){}
      Array.prototype.forEach.call(mcEls('mc-offline-name'), function(input){
        input.addEventListener('keydown', function(e){
          if (e.key === 'Enter') { mcNameSave(); }
          else if (e.key === 'Escape') { mcOfflineName = localStorage.getItem('mcOfflineName') || ''; updateMinecraftAvatar(mcOfflineName); mcNameShowMode(); }
        });
      });
      var mcFolderList = [];
      try { mcFolderList = JSON.parse(localStorage.getItem('mcFolderList') || '[]') || []; } catch(e){ mcFolderList = []; }
      var mcActiveFolder = '';
      try { mcActiveFolder = localStorage.getItem('mcActiveFolder') || ''; } catch(e){}
      function saveMcFolderList(){ try { localStorage.setItem('mcFolderList', JSON.stringify(mcFolderList)); } catch(e){} }
      function mcFolderTitle(p){ var s = (p||'').split(/[\\/]/); return s[s.length-1] || p || ''; }
      function renderMcInstanceTitle(panel, title, content){
        if (!panel) return;
        var html = '<div class="mc-instance-title">' + title + '</div>' +
          '<div class="mc-instance-path">' + mcActiveFolder + '</div>';
        if (content) html += '<div class="mc-instance-empty" data-r="1">' + content + '</div>';
        panel.innerHTML = html;
      }
      function renderMcInstancePanel(){
        var panel = $('mc-instance-panel');
        if (!panel) return;
        if (!mcActiveFolder || !mcFolderList.length) {
          panel.innerHTML = '<div class="mc-instance-empty">请先选择文件夹以查看实例</div>';
          return;
        }
        var it = null;
        for (var i = 0; i < mcFolderList.length; i++) {
          if (mcFolderList[i].path === mcActiveFolder) { it = mcFolderList[i]; break; }
        }
        var title = it ? (it.name || mcFolderTitle(it.path)) : mcFolderTitle(mcActiveFolder);
        if (window.electronAPI && window.electronAPI.mcReadInstances) {
          renderMcInstanceTitle(panel, title, '正在读取实例...');
          window.electronAPI.mcReadInstances(mcActiveFolder).then(function(list){
            if (!panel.isConnected) return;
            if (!list || !list.length) {
              renderMcInstanceTitle(panel, title, '未找到实例，请在 versions 目录下放置版本配置');
              return;
            }
            var html = '';
            for (var i = 0; i < list.length; i++) {
              var v = list[i];
              html += '<div class="mc-instance-item"><span class="mc-instance-item-name">' + (v.id || '') + '</span>' +
                '<button type="button" class="btn btn-outline btn-sm mc-instance-item-launch" data-id="' + (v.id || '') + '">启动实例</button></div>';
            }
            renderMcInstanceTitle(panel, title, '<div class="mc-instance-list">' + html + '</div>');
            var launchBtns = panel.querySelectorAll('.mc-instance-item-launch');
            for (var li = 0; li < launchBtns.length; li++) {
              launchBtns[li].addEventListener('click', function(){
                var vid = this.getAttribute('data-id');
                if (!vid || !mcActiveFolder) return;
                var isOnline = false;
                var uname = mcOfflineName || '';
                var pid = '';
                var atk = '';
                try {
                  if (localStorage.getItem('mcAccountTab') === 'microsoft') {
                    var prof = JSON.parse(localStorage.getItem('mcMsProfile') || 'null');
                    if (prof && prof.username) {
                      isOnline = true;
                      uname = prof.username;
                      pid = prof.id || '';
                      atk = prof.accessToken || '';
                    }
                  }
                } catch(e){}
                if (!uname) { showToast('提示', '请先设置离线玩家名或登录正版账户', 'warning', 4000, true); return; }
                if (window.electronAPI && window.electronAPI.mcLaunchInstance) {
                  showToast('启动中', '正在启动 ' + vid + ' ...', 'info', 3000, false);
                  window.electronAPI.mcLaunchInstance({ folderPath: mcActiveFolder, versionId: vid, username: uname, isOnline: isOnline, profileId: pid, accessToken: atk }).then(function(res){
                    if (res && res.ok) {
                      showToast('已启动', '实例 ' + vid + ' 已启动', 'success', 4000, false);
                      try {
                        var lts = JSON.parse(localStorage.getItem('mcLaunchTimes') || '{}') || {};
                        lts[String(mcActiveFolder) + '|' + String(vid)] = Date.now();
                        localStorage.setItem('mcLaunchTimes', JSON.stringify(lts));
                      } catch (e) {}
                    }
                    else showToast('启动失败', (res && res.msg) || '未知错误', 'error', 5000, true);
                  });
                }
              });
            }
          }).catch(function(){
            if (!panel.isConnected) return;
            renderMcInstanceTitle(panel, title, '读取实例失败');
          });
        } else {
          renderMcInstanceTitle(panel, title, '无法读取实例：环境不支持');
        }
      }
      function renderMcFolderList(){
        var list = $('mc-folder-list');
        if (!list) return;
        if (!mcFolderList.length) {
          list.innerHTML = '<div class="mc-folder-tip">请先选择文件夹或创建新.minecraft文件夹</div>';
          renderMcInstancePanel();
          return;
        }
        var html = '';
        for (var i = 0; i < mcFolderList.length; i++) {
          var it = mcFolderList[i];
          var active = it.path === mcActiveFolder ? ' active' : '';
          html += '<div class="mc-folder-item' + active + '" data-i="' + i + '">' +
            '<i class="fa-solid fa-check mc-folder-item-check"></i>' +
            '<div class="mc-folder-item-body"><div class="mc-folder-item-top">' +
            '<span class="mc-folder-item-name" title="' + (it.path||'') + '">' + (it.name || mcFolderTitle(it.path)) + '</span>' +
            '<button type="button" class="mc-folder-item-btn" data-i="' + i + '" data-act="rename" title="重命名"><i class="fa-solid fa-pen"></i></button>' +
            '<button type="button" class="mc-folder-item-btn del" data-i="' + i + '" data-act="del" title="删除"><i class="fa-solid fa-trash-can"></i></button>' +
            '</div><div class="mc-folder-item-path">' + (it.path||'') + '</div></div></div>';
        }
        list.innerHTML = html;
        Array.prototype.forEach.call(list.querySelectorAll('.mc-folder-item'), function(item){
          item.addEventListener('click', function(){
            var i = parseInt(item.getAttribute('data-i'), 10);
            var it = mcFolderList[i];
            if (!it) return;
            mcActiveFolder = it.path;
            try { localStorage.setItem('mcActiveFolder', mcActiveFolder); } catch(e){}
            renderMcFolderList();
            renderMcInstancePanel();
          });
        });
        Array.prototype.forEach.call(list.querySelectorAll('.mc-folder-item-btn'), function(btn){
          btn.addEventListener('click', function(e){
            e.stopPropagation();
            var i = parseInt(btn.getAttribute('data-i'), 10);
            var it = mcFolderList[i];
            if (!it) return;
            if (btn.getAttribute('data-act') === 'rename') {
              showPrompt('重命名文件夹', '仅修改应用内显示名称，不会重命名真实文件夹', it.name || mcFolderTitle(it.path)).then(function(v){
                if (v === null || v === undefined) return;
                v = (v||'').trim();
                if (!v) return;
                it.name = v;
                saveMcFolderList();
                renderMcFolderList();
              });
            } else {
              showConfirm('删除文件夹', '确定要从应用列表中移除 "' + (it.name || mcFolderTitle(it.path)) + '" 吗？\n\n仅会删除应用内的记录，不会删除真实文件夹。\n如需删除真实文件夹，请手动在文件资源管理器中删除。', '删除').then(function(ok){
                if (!ok) return;
                mcFolderList.splice(i, 1);
                if (mcActiveFolder === it.path) { mcActiveFolder = ''; try { localStorage.setItem('mcActiveFolder', ''); } catch(e){} }
                saveMcFolderList();
                renderMcFolderList();
                renderMcInstancePanel();
              });
            }
          });
        });
      }
      function mcAddFolder(p){
        if (!p) return;
        for (var i = 0; i < mcFolderList.length; i++) {
          if (mcFolderList[i].path === p) { showToast('提示', '该文件夹已在列表中', 'info', 3000, true); return; }
        }
        mcFolderList.push({ path: p, name: '' });
        saveMcFolderList();
        renderMcFolderList();
      }
      var folderCreateBtn = $('mc-folder-create');
      if (folderCreateBtn) folderCreateBtn.addEventListener('click', function(){
        if (window.electronAPI && window.electronAPI.mcCreateFolder) {
          window.electronAPI.mcCreateFolder().then(function(p){ if (p) mcAddFolder(p); });
        }
      });
      var folderSelectBtn = $('mc-folder-select');
      if (folderSelectBtn) folderSelectBtn.addEventListener('click', function(){
        if (window.electronAPI && window.electronAPI.mcPickFolder) {
          window.electronAPI.mcPickFolder().then(function(p){ if (p) mcAddFolder(p); });
        }
      });
      renderMcFolderList();
      renderMcInstancePanel();
      updateMinecraftAvatar(mcOfflineName);
      mcNameShowMode();
      var mcFullBtn = $('games-launcher-full-btn');
      if (mcFullBtn) mcFullBtn.addEventListener('click', function(){ switchPage('minecraft'); });
    }
    function initGamesLibrary() {
      console.log('[gamesLib] initGamesLibrary() 执行');
      initMinecraftLauncher();
      var draggingIdx = null;
      gamesLibRender();
      var libEl = $('games-library');
      var dropRoot = $('games-app-view') || libEl;
      var cfgView = $('games-config-view');
      var homeView = $('games-app-view');
      var gamesHomeView = $('games-home-view');
      if (libEl) {
        libEl.addEventListener('click', function(e) {
          var addBtn = e.target.closest('[data-act="add"]');
          if (addBtn) {
            console.log('[gamesLib] 点击[添加]');
            gamesAddFlow();
            return;
          }
          var delBtn = e.target.closest('[data-act="del"]');
          if (delBtn) {
            var itemDel = delBtn.closest('.games-library-item');
            var idxDel = itemDel ? parseInt(itemDel.getAttribute('data-i'), 10) : -1;
            if (idxDel >= 0) {
              var dArr = gamesLibLoad();
              var dName = dArr[idxDel] ? (dArr[idxDel].name || dArr[idxDel].path || '') : '';
              showConfirm('确认删除', '确定要删除应用 "' + dName + '" 吗？\n此操作不可恢复！').then(function(ok) {
                if (ok) gamesLibRemove(idxDel);
              });
            }
            return;
          }
          var icCfg = e.target.closest('[data-act="config"]');
          if (icCfg && cfgView && homeView) {
            var itemCfg = icCfg.closest('.games-library-item');
            var idxCfg = itemCfg ? parseInt(itemCfg.getAttribute('data-i'), 10) : -1;
            gamesConfigIdx = idxCfg;
            var cArr = gamesLibLoad();
            if (cArr[idxCfg] && typeof cArr[idxCfg].config !== 'object') cArr[idxCfg].config = {};
            var cIt = cArr[idxCfg] || {};
            var cCfg = cIt.config || {};
            var cName = cIt.name || cIt.path || '';
            var cType = cIt.type || 'exe';
            if (cType === 'exe' && cName.indexOf('.exe') === -1 && cName.indexOf('.') === -1) cName += '.exe';
            var cfgLay = $('games-config-layout');
            if (cfgLay) cfgLay.classList.toggle('games-config-center', cType === 'url');
            var cTitle = $('games-config-title');
            if (cTitle) cTitle.textContent = '配置 - ' + cName;
            var prevI = $('games-cfg-icon-preview');
            if (prevI) {
              var cIcon = (cCfg.icon || '') || (cIt.path && appsIconCache[cIt.path]) || '';
              if (cIcon && cIcon !== '__folder__') { prevI.src = cIcon; prevI.removeAttribute('data-folder'); }
              else if (cIcon === '__folder__') { prevI.removeAttribute('src'); prevI.setAttribute('data-folder', '1'); }
              else { prevI.removeAttribute('src'); prevI.removeAttribute('data-folder'); }
            }
            var nameText = $('games-cfg-name-text'), nameEdit = $('games-cfg-name-edit'), nameIn = $('games-cfg-name-input');
            if (nameText) nameText.textContent = cName;
            if (nameEdit) nameEdit.style.display = 'none';
            if (nameIn) nameIn.value = cIt.name || '';
            var chkP = $('games-cfg-params');
            var rowP = $('games-cfg-params-row');
            var valP = $('games-cfg-params-value');
            var chkT = $('games-cfg-terminal');
            var chkA = $('games-cfg-admin');
            if (chkP) chkP.checked = !!cCfg.useParams;
            if (rowP) rowP.style.display = (chkP && chkP.checked) ? 'flex' : 'none';
            if (valP) valP.value = (cCfg.params || '');
            if (chkT) chkT.checked = !!cCfg.useTerminal;
            if (chkA) chkA.checked = !!cCfg.runAsAdmin;
            var exeGrp = $('games-cfg-exe-only');
            var cmdGrp = $('games-cfg-cmd-only');
            if (exeGrp) exeGrp.style.display = (cType === 'exe') ? '' : 'none';
            if (cmdGrp) cmdGrp.style.display = (cType === 'cmd') ? '' : 'none';
            var scPick = $('games-cfg-script-pick');
            var scPickRow = scPick ? scPick.closest('.settings-item') : null;
            var scCmdRow = $('games-cfg-script-cmd-row');
            var scCmdIn = $('games-cfg-script-cmd');
            if (cType === 'cmd') {
              if (scPickRow) scPickRow.style.display = cCfg.scriptPath ? 'flex' : 'none';
              if (scCmdRow) scCmdRow.style.display = cCfg.scriptPath ? 'none' : 'flex';
              if (scCmdIn) scCmdIn.value = cCfg.scriptPath ? '' : (cCfg.scriptCmd || '');
            }
            homeView.style.display = 'none';
            if (gamesHomeView) gamesHomeView.style.display = 'none';
            gamesSetLauncherVisible(false);
            cfgView.style.display = 'flex';
            cfgView.classList.add('game-config-open');
            return;
          }
          var termBtn = e.target.closest('[data-act="launch-term"]');
          if (termBtn && window.electronAPI && electronAPI.gamesLaunch) {
            var itemT = termBtn.closest('.games-library-item');
            var idxT = itemT ? parseInt(itemT.getAttribute('data-i'), 10) : -1;
            var gT = gamesLibLoad()[idxT] || {};
            if (gT.path) {
              var tc = gT.config || {};
              var tA = [];
              if (tc.useParams && tc.params) {
                tA = parseCmdLine(tc.params);
                if (tA.length && tA[0].toLowerCase() === gT.path.toLowerCase()) tA.shift();
              }
              electronAPI.gamesLaunch({ path: gT.path, args: tA, useTerminal: true, runAsAdmin: false });
            }
            return;
          }
          var adminBtn = e.target.closest('[data-act="launch-admin"]');
          if (adminBtn && window.electronAPI && electronAPI.gamesLaunch) {
            var itemA = adminBtn.closest('.games-library-item');
            var idxA = itemA ? parseInt(itemA.getAttribute('data-i'), 10) : -1;
            var gA = gamesLibLoad()[idxA] || {};
            if (gA.path) {
              var ac = gA.config || {};
              var aA = [];
              if (ac.useParams && ac.params) {
                aA = parseCmdLine(ac.params);
                if (aA.length && aA[0].toLowerCase() === gA.path.toLowerCase()) aA.shift();
              }
              electronAPI.gamesLaunch({ path: gA.path, args: aA, useTerminal: false, runAsAdmin: true });
            }
            return;
          }
          var launchEl = e.target.closest('[data-act="launch"]');
          if (launchEl && window.electronAPI) {
            var item = launchEl.closest('.games-library-item');
            var idx = item ? parseInt(item.getAttribute('data-i'), 10) : -1;
            var arr = gamesLibLoad();
            var gIt = arr[idx] || {};
            var itLType = gIt.type || 'exe';
            var gcL = gIt.config || {};
            if (itLType === 'url' && window.electronAPI && electronAPI.gamesLaunchExternal) {
              electronAPI.gamesLaunchExternal({ type: 'url', path: gIt.path });
              return;
            }
            if (itLType === 'cmd' && window.electronAPI && electronAPI.gamesLaunchExternal) {
              electronAPI.gamesLaunchExternal({ type: 'cmd', path: gcL.scriptPath || gIt.path || '', scriptCmd: gcL.scriptCmd || '' });
              return;
            }
            if (window.electronAPI && electronAPI.gamesLaunch && gIt.path) {
              var tArgs = [];
              if (gcL.useParams && gcL.params) {
                tArgs = parseCmdLine(gcL.params);
                if (tArgs.length && tArgs[0].toLowerCase() === gIt.path.toLowerCase()) tArgs.shift();
              }
              electronAPI.gamesLaunch({ path: gIt.path, args: tArgs, useTerminal: !!(gcL.useTerminal), runAsAdmin: !!(gcL.runAsAdmin) });
            }
          }
        });
        var dragInsert = null;
        function gamesDragLineEl() {
          var line = libEl.querySelector('.games-library-insert-line');
          if (!line) {
            line = document.createElement('div');
            line.className = 'games-library-insert-line';
            libEl.appendChild(line);
          }
          return line;
        }
        function gamesHideDragLine() {
          dragInsert = null;
          var line = libEl.querySelector('.games-library-insert-line');
          if (line && line.parentNode) line.parentNode.removeChild(line);
        }
        function gamesUpdateDragLine(e) {
          var items = libEl.querySelectorAll('.games-library-item[data-i]');
          if (!items.length) { gamesHideDragLine(); return; }
          var target = (e.target && e.target.closest) ? e.target.closest('.games-library-item[data-i]') : null;
          var before = true, idx = -1;
          if (target) {
            idx = parseInt(target.getAttribute('data-i'), 10);
            var r = target.getBoundingClientRect();
            var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
            var dx = e.clientX - cx, dy = e.clientY - cy;
            if (Math.abs(dx) / Math.max(1, r.width) >= Math.abs(dy) / Math.max(1, r.height)) before = dx < 0;
            else before = dy < 0;
          } else {
            var first = items[0], last = items[items.length - 1];
            var fr = first.getBoundingClientRect(), lr = last.getBoundingClientRect();
            if (e.clientX < fr.left || e.clientY < fr.top) { target = first; idx = parseInt(first.getAttribute('data-i'), 10); before = true; }
            else if (e.clientX > lr.right || e.clientY > lr.bottom) { target = last; idx = parseInt(last.getAttribute('data-i'), 10); before = false; }
            else { gamesHideDragLine(); return; }
          }
          if (idx < 0 || idx === draggingIdx) { gamesHideDragLine(); return; }
          dragInsert = { idx: idx, before: before };
          var line = gamesDragLineEl();
          var box = libEl.getBoundingClientRect();
          var rect = target.getBoundingClientRect();
          var x = before ? rect.left - 7 : rect.right + 7;
          var left = Math.round(x - box.left - 1.5);
          var maxL = Math.max(0, libEl.clientWidth - 3);
          if (left < 0) left = 0;
          if (left > maxL) left = maxL;
          line.style.left = left + 'px';
          line.style.top = Math.max(0, Math.round(rect.top - box.top + 6)) + 'px';
          line.style.height = Math.max(24, Math.round(rect.height - 12)) + 'px';
        }
        libEl.addEventListener('dragstart', function(e) {
          var t = e.target.closest('.games-library-item');
          if (!t) { draggingIdx = null; return; }
          draggingIdx = parseInt(t.getAttribute('data-i'), 10);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', String(draggingIdx));
          t.classList.add('dragging');
        });
        libEl.addEventListener('dragover', function(e) {
          if (draggingIdx == null) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          gamesUpdateDragLine(e);
        });
        libEl.addEventListener('dragleave', function(e) {
          if (!e.relatedTarget || !libEl.contains(e.relatedTarget)) gamesHideDragLine();
        });
        libEl.addEventListener('drop', function(e) {
          if (draggingIdx == null) return;
          e.preventDefault();
          e.stopPropagation();
          var ins = dragInsert;
          var from = draggingIdx;
          draggingIdx = null;
          gamesHideDragLine();
          if (!ins || ins.idx < 0) return;
          var arr = gamesLibLoad();
          if (!(from >= 0 && from < arr.length && ins.idx >= 0 && ins.idx < arr.length) || from === ins.idx) return;
          var targetItem = arr[ins.idx];
          var moved = arr.splice(from, 1)[0];
          var ti = arr.indexOf(targetItem);
          if (ti < 0) return;
          arr.splice(ins.before ? ti : ti + 1, 0, moved);
          gamesLibSave(arr);
          gamesLibRender();
        });
        libEl.addEventListener('dragend', function() {
          libEl.querySelectorAll('.games-library-item.dragging, .games-library-item.drop-over').forEach(function(x) { x.classList.remove('dragging', 'drop-over'); });
          draggingIdx = null;
          gamesHideDragLine();
        });

        function gamesIsFileDrag(e) {
          var dt = e.dataTransfer;
          if (!dt) return false;
          if (draggingIdx != null) return false;
          var types = dt.types;
          if (!types) return true;
          for (var ti = 0; ti < types.length; ti++) if (types[ti] === 'Files') return true;
          return false;
        }
        function gamesSetLibDragOver(on) {
          libEl.classList.toggle('dragover', !!on);
          var empty = libEl.querySelector('.games-library-empty');
          if (empty) empty.classList.toggle('dragover', !!on);
          var addCard = libEl.querySelector('.games-library-add-card');
          if (addCard) addCard.classList.toggle('dragover', !!on);
        }
        dropRoot.addEventListener('dragover', function(e) {
          e.preventDefault();
          gamesSetLibDragOver(gamesIsFileDrag(e));
        });
        dropRoot.addEventListener('dragleave', function(e) {
          if (!e.relatedTarget || !dropRoot.contains(e.relatedTarget)) gamesSetLibDragOver(false);
        });
        dropRoot.addEventListener('drop', function(e) {
          e.preventDefault();
          gamesSetLibDragOver(false);
          var dt = e.dataTransfer;
          var files = dt && dt.files;
          if ((!files || !files.length) && dt && dt.items) {
            var fl = [];
            for (var k = 0; k < dt.items.length; k++) {
              if (dt.items[k].kind === 'file') {
                var f = dt.items[k].getAsFile();
                if (f) fl.push(f);
              }
            }
            files = fl;
          }
          console.log('[gamesLib] drop 事件, 文件数:', files ? files.length : 0);
          if (!files || !files.length) return;
          for (var i = 0; i < files.length; i++) {
            var p = '';
            if (window.electronAPI && electronAPI.getFilePath) {
              try { p = electronAPI.getFilePath(files[i]) || ''; } catch (err) { p = ''; }
            }
            if (!p) p = files[i].path || '';
            var isExe = /\.exe$/i.test(p);
            var isLnk = /\.lnk$/i.test(p);
            var isUrl = /\.(url|website)$/i.test(p);
            var isScript = /\.(bat|cmd|ps1|vbs|js|py)$/i.test(p);
            console.log('[gamesLib] drop 第' + i + '个 path=', p, '匹配exe:', isExe, '匹配lnk:', isLnk, '匹配url:', isUrl, '匹配脚本:', isScript);
            if (!p) continue;
            if (isUrl) { gamesLibAddUrl(p); }
            else if (isScript) { gamesLibAddCmd(p); }
            else { gamesLibResolveAdd(p); }
          }
        });
      }
      if (cfgView && homeView) {
        var backBtn = $('games-config-back');
        if (backBtn) backBtn.addEventListener('click', function() {
          if (typeof saveName === 'function') { try { saveName(); } catch (e) {} }
          saveCfg();
          cfgView.style.display = 'none';
          cfgView.classList.remove('game-config-open');
          homeView.style.display = '';
          if (gamesHomeView) gamesHomeView.style.display = '';
          gamesSetLauncherVisible(true);
          var pk = $('games-icon-picker');
          if (pk) pk.style.display = 'none';
        });
        var chkParams = $('games-cfg-params');
        var rowParams = $('games-cfg-params-row');
        var valParams = $('games-cfg-params-value');
        var saveCfg = function() {
          var gArr = gamesLibLoad();
          var gIt = gArr[gamesConfigIdx];
          if (!gIt) return;
          if (typeof gIt.config !== 'object') gIt.config = {};
          var cfg = gIt.config;
          var chkP2 = $('games-cfg-params');
          var valP2 = $('games-cfg-params-value');
          var chkT2 = $('games-cfg-terminal');
          var chkA2 = $('games-cfg-admin');
          cfg.useParams = !!(chkP2 && chkP2.checked);
          cfg.params = (cfg.useParams && valP2) ? String(valP2.value || '').trim() : '';
          cfg.useTerminal = !!(chkT2 && chkT2.checked);
          cfg.runAsAdmin = !!(chkA2 && chkA2.checked);
          if ((gIt.type || 'exe') === 'cmd' && !cfg.scriptPath) {
            var scCmdV = $('games-cfg-script-cmd');
            cfg.scriptCmd = scCmdV ? String(scCmdV.value || '').trim() : '';
          }
          gIt.config = cfg;
          gamesLibSave(gArr);
          gamesLibRender();
        };
        if (chkParams) chkParams.addEventListener('change', function() {
          if (rowParams) rowParams.style.display = chkParams.checked ? 'flex' : 'none';
          saveCfg();
        });
        if (valParams) valParams.addEventListener('input', function() { saveCfg(); });
        var chkTerm = $('games-cfg-terminal');
        if (chkTerm) chkTerm.addEventListener('change', function() { saveCfg(); });
        var chkAdmin = $('games-cfg-admin');
        if (chkAdmin) chkAdmin.addEventListener('change', function() { saveCfg(); });
        var sckPick = $('games-cfg-script-pick');
        if (sckPick && window.electronAPI && electronAPI.gamesPickScript) sckPick.addEventListener('click', function() {
          electronAPI.gamesPickScript().then(function(p) {
            if (!p || typeof p !== 'string') return;
            p = String(p).trim();
            if (!p) return;
            var gArr = gamesLibLoad();
            var gIt3 = gArr[gamesConfigIdx];
            if (!gIt3) return;
            if (typeof gIt3.config !== 'object') gIt3.config = {};
            gIt3.config.scriptPath = p;
            gIt3.config.scriptCmd = '';
            var sckCmd = $('games-cfg-script-cmd');
            if (sckCmd) sckCmd.value = '';
            var sckRow = sckPick.closest('.settings-item');
            var sckCmdRow = $('games-cfg-script-cmd-row');
            if (sckRow) sckRow.style.display = 'flex';
            if (sckCmdRow) sckCmdRow.style.display = 'none';
            gamesLibSave(gArr);
            gamesLibRender();
          }).catch(function() {});
        });
        var sckCmd = $('games-cfg-script-cmd');
        if (sckCmd) sckCmd.addEventListener('input', function() { saveCfg(); });
        var btnRename = $('games-cfg-rename');
        var nameText = $('games-cfg-name-text');
        var nameEdit = $('games-cfg-name-edit');
        var nameIn = $('games-cfg-name-input');
        var nameChk = $('games-cfg-name-check');
        if (btnRename && nameEdit && nameIn) btnRename.addEventListener('click', function() {
          nameEdit.style.display = 'flex';
          nameIn.focus();
          nameIn.select();
        });
        var saveName = function() {
          var v = String(nameIn.value || '').trim();
          if (v) {
            var gArr2 = gamesLibLoad();
            var gIt2 = gArr2[gamesConfigIdx];
            if (gIt2) {
              gIt2.name = v;
              gamesLibSave(gArr2);
              gamesLibRender();
              if (nameText) nameText.textContent = v;
            }
          }
          if (nameEdit) nameEdit.style.display = 'none';
        };
        if (nameChk) nameChk.addEventListener('click', saveName);
        if (nameIn) nameIn.addEventListener('keydown', function(e) { if (e.key === 'Enter') saveName(); });
        var btnIcon = $('games-cfg-btn-icon');
        var picker = $('games-icon-picker');
        var pickerGrid = $('games-icon-picker-grid');
        if (btnIcon && picker && pickerGrid && window.electronAPI && electronAPI.gamesGetIcons) btnIcon.addEventListener('click', function() {
          var gArr = gamesLibLoad();
          var gIt = gArr[gamesConfigIdx] || {};
          if (!gIt.path) return;
          picker.style.display = 'block';
          pickerGrid.innerHTML = '<div class="games-icon-picker-loading">正在加载图标...</div>';
          electronAPI.gamesGetIcons(gIt.path).then(function(list) {
            if (!list || !list.length) {
              pickerGrid.innerHTML = '<div class="games-icon-picker-empty">未能提取到图标</div>';
              return;
            }
            var cur = (gIt.config && gIt.config.icon) || '';
            pickerGrid.innerHTML = list.map(function(ic, ii) {
              return '<div class="games-icon-cell' + (ic.dataUrl === cur ? ' active' : '') + '" data-ii="' + ii + '" title="' + (ic.label || '') + '"><img src="' + ic.dataUrl + '" alt=""></div>';
            }).join('');
            var cells = pickerGrid.querySelectorAll('.games-icon-cell');
            for (var c = 0; c < cells.length; c++) {
              (function(cell) {
                cell.addEventListener('click', function() {
                  var ii = parseInt(cell.getAttribute('data-ii'), 10);
                  var ic = list[ii];
                  if (!ic) return;
                  var gArr2 = gamesLibLoad();
                  var gIt2 = gArr2[gamesConfigIdx];
                  if (gIt2) {
                    if (typeof gIt2.config !== 'object') gIt2.config = {};
                    gIt2.config.icon = ic.dataUrl;
                    gamesLibSave(gArr2);
                    gamesLibRender();
                    var prevI = $('games-cfg-icon-preview');
                    if (prevI) prevI.src = ic.dataUrl; prevI.removeAttribute('data-folder');
                  }
                  picker.style.display = 'none';
                });
              })(cells[c]);
            }
          }).catch(function() {
            pickerGrid.innerHTML = '<div class="games-icon-picker-empty">图标读取失败</div>';
          });
        });
        var pickerClose = $('games-icon-picker-close');
        if (pickerClose) pickerClose.addEventListener('click', function() { picker.style.display = 'none'; });
        var pickerFile = $('games-icon-picker-file');
        if (pickerFile && window.electronAPI && electronAPI.gamesPickIcon) pickerFile.addEventListener('click', function() {
          electronAPI.gamesPickIcon().then(function(res) {
            if (!res || !res.dataUrl) return;
            var gArr = gamesLibLoad();
            var gIt = gArr[gamesConfigIdx];
            if (gIt) {
              if (typeof gIt.config !== 'object') gIt.config = {};
              gIt.config.icon = res.dataUrl;
              gamesLibSave(gArr);
              gamesLibRender();
              var prevI = $('games-cfg-icon-preview');
              if (prevI) prevI.src = res.dataUrl; prevI.removeAttribute('data-folder');
            }
            picker.style.display = 'none';
          }).catch(function() {});
        });
      }
    }

    // ============ 井字棋 ============
    var gtttInited = false;
    var gtttState = null;
    var gtttTurn = 'X';
    var gtttOver = false;
    var gtttDiff = null;
    var gtttWinLine = null;
    var gtttLines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];

    function gtttCheckWin(st, p) {
      for (var i = 0; i < gtttLines.length; i++) {
        var l = gtttLines[i];
        if (st[l[0]] === p && st[l[1]] === p && st[l[2]] === p) return l;
      }
      return null;
    }
    function gtttEmptyCells() {
      var out = [];
      for (var i = 0; i < 9; i++) if (gtttState[i] === '') out.push(i);
      return out;
    }
    function gtttIsFull() { return gtttEmptyCells().length === 0; }

    function gtttInit() {
      if (gtttInited) return;
      gtttInited = true;
      var entry = $('game-ttt-entry');
      var menuView = $('game-ttt-menu-view');
      var gameView = $('game-ttt-view');
      var homeView = $('games-home-view');
      if (!entry || !menuView || !gameView || !homeView) return;

      entry.addEventListener('click', function() {
        homeView.style.display = 'none';
        var gtttAppV = $('games-app-view'); if (gtttAppV) gtttAppV.style.display = 'none';
        gamesSetLauncherVisible(false);
        menuView.classList.add('game-ttt-menu-open');
      });

      function gtttMenuBack() {
        menuView.classList.remove('game-ttt-menu-open');
        homeView.style.display = '';
        var gtttAppB = $('games-app-view'); if (gtttAppB) gtttAppB.style.display = '';
        gamesSetLauncherVisible(true);
      }
      var menuBack = $('game-ttt-menu-back');
      if (menuBack) menuBack.addEventListener('click', gtttMenuBack);
      var backBottom = $('game-ttt-back-bottom');
      if (backBottom) backBottom.addEventListener('click', gtttMenuBack);

      var btnMedium = $('game-ttt-btn-medium');
      var btnHard = $('game-ttt-btn-hard');
      if (btnMedium) btnMedium.addEventListener('click', function() { gtttEnter('medium'); });
      if (btnHard) btnHard.addEventListener('click', function() { gtttEnter('hard'); });

      var backBtn = $('game-ttt-back');
      if (backBtn) backBtn.addEventListener('click', function() {
        gameView.classList.remove('game-ttt-open');
        homeView.style.display = '';
        var gtttAppB2 = $('games-app-view'); if (gtttAppB2) gtttAppB2.style.display = '';
        gamesSetLauncherVisible(true);
      });

      var restartBtn = $('game-ttt-restart');
      if (restartBtn) restartBtn.addEventListener('click', function() {
        gtttReset();
        gtttRender();
      });

      var board = $('game-ttt-board');
      if (board) board.addEventListener('click', gtttCellClick);
    }

    function gtttEnter(diff) {
      gtttDiff = diff;
      var menuView = $('game-ttt-menu-view');
      var gameView = $('game-ttt-view');
      menuView.classList.remove('game-ttt-menu-open');
      gameView.classList.add('game-ttt-open');
      gtttReset();
      gtttRender();
    }

    function gtttReset() {
      gtttState = ['','','','','','','','',''];
      gtttTurn = 'X';
      gtttOver = false;
      gtttWinLine = null;
    }

    function gtttCellClick(e) {
      if (gtttOver || gtttTurn !== 'X') return;
      var cell = e.target.closest('.gttt-cell');
      if (!cell) return;
      var i = parseInt(cell.getAttribute('data-i'), 10);
      if (isNaN(i) || gtttState[i] !== '') return;
      gtttState[i] = 'X';
      playSoundFx('tttMove');
      gtttWinLine = gtttCheckWin(gtttState, 'X');
      if (gtttWinLine || gtttIsFull()) { gtttOver = true; gtttRender(); return; }
      gtttTurn = 'O';
      gtttRender();
      setTimeout(gtttAiTurn, 350);
    }

    function gtttAiTurn() {
      if (gtttOver) return;
      var move = gtttDiff === 'hard' ? gtttHardMove() : gtttMediumMove();
      if (move < 0) return;
      gtttState[move] = 'O';
      playSoundFx('tttMove');
      gtttWinLine = gtttCheckWin(gtttState, 'O');
      if (gtttWinLine || gtttIsFull()) { gtttOver = true; gtttRender(); return; }
      gtttTurn = 'X';
      gtttRender();
    }

    function gtttMediumMove() {
      var empty = gtttEmptyCells();
      for (var i = 0; i < empty.length; i++) {
        gtttState[empty[i]] = 'O';
        if (gtttCheckWin(gtttState, 'O')) { gtttState[empty[i]] = ''; return empty[i]; }
        gtttState[empty[i]] = '';
      }
      for (var j = 0; j < empty.length; j++) {
        gtttState[empty[j]] = 'X';
        if (gtttCheckWin(gtttState, 'X')) { gtttState[empty[j]] = ''; return empty[j]; }
        gtttState[empty[j]] = '';
      }
      if (gtttState[4] === '') return 4;
      return empty[Math.floor(Math.random() * empty.length)];
    }

    function gtttHardMove() {
      var bestScore = -Infinity, bestMove = -1;
      var empty = gtttEmptyCells();
      for (var i = 0; i < empty.length; i++) {
        var e = empty[i];
        gtttState[e] = 'O';
        var s = gtttMinimax(gtttState, 'X', 0, false);
        gtttState[e] = '';
        if (s > bestScore) { bestScore = s; bestMove = e; }
      }
      return bestMove;
    }

    function gtttMinimax(st, player, depth, isMax) {
      if (gtttCheckWin(st, 'O')) return 10 - depth;
      if (gtttCheckWin(st, 'X')) return depth - 10;
      var empty = [];
      for (var i = 0; i < 9; i++) if (st[i] === '') empty.push(i);
      if (empty.length === 0) return 0;
      if (isMax) {
        var best = -Infinity;
        for (var j = 0; j < empty.length; j++) {
          st[empty[j]] = 'O';
          best = Math.max(best, gtttMinimax(st, 'X', depth + 1, false));
          st[empty[j]] = '';
        }
        return best;
      } else {
        var best2 = Infinity;
        for (var k = 0; k < empty.length; k++) {
          st[empty[k]] = 'X';
          best2 = Math.min(best2, gtttMinimax(st, 'O', depth + 1, true));
          st[empty[k]] = '';
        }
        return best2;
      }
    }

    function gtttRender() {
      var board = $('game-ttt-board');
      if (!board) return;
      var html = '';
      for (var i = 0; i < 9; i++) {
        var cls = 'gttt-cell';
        if (gtttState[i] === 'X') cls += ' x';
        else if (gtttState[i] === 'O') cls += ' o';
        if (gtttWinLine && gtttWinLine.indexOf(i) !== -1) cls += ' win-cell';
        var sym = gtttState[i] === 'X' ? '✕' : (gtttState[i] === 'O' ? '◯' : '');
        html += '<div class="' + cls + '" data-i="' + i + '">' + sym + '</div>';
      }
      board.innerHTML = html;
      var status = $('game-ttt-status');
      if (!status) return;
      if (gtttWinLine) {
        var w = gtttState[gtttWinLine[0]];
        status.textContent = w === 'X' ? '你赢了！' : 'AI 赢了！';
        status.className = 'game-ttt-status ' + (w === 'X' ? 'win-x' : 'win-o');
      } else if (gtttIsFull()) {
        status.textContent = '平局';
        status.className = 'game-ttt-status draw';
      } else {
        status.textContent = (gtttTurn === 'X' ? '你的回合' : 'AI 思考中…') + (gtttDiff === 'hard' ? '（不可能）' : '（中等）');
        status.className = 'game-ttt-status';
      }
    }

    // ============ 循环井字棋 ============
    var gltttInited = false;
    var gltttState = null;
    var gltttTurn = 'B';
    var gltttOver = false;
    var gltttWinLine = null;
    var gltttLines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
    var gltttOrder = { B: [], R: [] };
    var gltttLastGone = -1;

    function gltttCheckWin(st, p) {
      for (var i = 0; i < gltttLines.length; i++) {
        var l = gltttLines[i];
        if (st[l[0]] === p && st[l[1]] === p && st[l[2]] === p) return l;
      }
      return null;
    }

    function gltttInit() {
      if (gltttInited) return;
      gltttInited = true;
      var entry = $('game-lttt-entry');
      var gameView = $('game-lttt-view');
      var homeView = $('games-home-view');
      if (!entry || !gameView || !homeView) return;

      entry.addEventListener('click', function() {
        homeView.style.display = 'none';
        var gltttAppV = $('games-app-view'); if (gltttAppV) gltttAppV.style.display = 'none';
        gamesSetLauncherVisible(false);
        gameView.classList.add('game-ttt-open');
        gltttReset();
        gltttRender();
      });

      var backBtn = $('game-lttt-back');
      if (backBtn) backBtn.addEventListener('click', function() {
        gameView.classList.remove('game-ttt-open');
        homeView.style.display = '';
        var gltttAppB = $('games-app-view'); if (gltttAppB) gltttAppB.style.display = '';
        gamesSetLauncherVisible(true);
      });

      var restartBtn = $('game-lttt-restart');
      if (restartBtn) restartBtn.addEventListener('click', function() {
        gltttReset();
        gltttRender();
      });

      var board = $('game-lttt-board');
      if (board) board.addEventListener('click', gltttCellClick);
    }

    function gltttReset() {
      gltttState = ['','','','','','','','',''];
      gltttTurn = 'B';
      gltttOver = false;
      gltttWinLine = null;
      gltttOrder = { B: [], R: [] };
      gltttLastGone = -1;
    }

    function gltttPlace(i, p) {
      if (gltttOrder[p].length >= 3) {
        gltttLastGone = gltttOrder[p].shift();
        gltttState[gltttLastGone] = '';
      }
      gltttState[i] = p;
      playSoundFx('tttMove');
      gltttOrder[p].push(i);
      gltttWinLine = gltttCheckWin(gltttState, p);
      if (gltttWinLine) { gltttOver = true; gltttRender(); return; }
      gltttTurn = (p === 'B') ? 'R' : 'B';
      gltttRender();
      if (!gltttOver && gltttTurn === 'R') setTimeout(gltttAiTurn, 1000);
    }

    function gltttCellClick(e) {
      if (gltttOver || gltttTurn !== 'B') return;
      var cell = e.target.closest('.gttt-cell');
      if (!cell) return;
      var i = parseInt(cell.getAttribute('data-i'), 10);
      if (isNaN(i) || gltttState[i] !== '') return;
      gltttPlace(i, 'B');
    }

    function gltttAiTurn() {
      if (gltttOver || gltttTurn !== 'R') return;
      var move = gltttAiMove();
      if (move < 0) return;
      gltttPlace(move, 'R');
    }

    function gltttSimPlace(st, q, p, i) {
      var s2 = st.slice();
      var q2 = { B: q.B.slice(), R: q.R.slice() };
      if (q2[p].length >= 3) s2[q2[p].shift()] = '';
      s2[i] = p;
      q2[p].push(i);
      return { s: s2, q: q2 };
    }

    function gltttEval2(st) {
      var score = 0;
      for (var i = 0; i < gltttLines.length; i++) {
        var l = gltttLines[i];
        var r = 0, b = 0;
        for (var j = 0; j < 3; j++) {
          if (st[l[j]] === 'R') r++;
          else if (st[l[j]] === 'B') b++;
        }
        if (r > 0 && b === 0) score += r * r;
        else if (b > 0 && r === 0) score -= b * b;
      }
      return score;
    }

    function gltttMinimax2(st, q, player, depth, isMax) {
      if (gltttCheckWin(st, 'R')) return 10 - depth;
      if (gltttCheckWin(st, 'B')) return depth - 10;
      if (depth >= 4) return gltttEval2(st);
      var empty = [];
      for (var k = 0; k < 9; k++) if (st[k] === '') empty.push(k);
      if (empty.length === 0) return gltttEval2(st);
      if (isMax) {
        var best = -Infinity;
        for (var a = 0; a < empty.length; a++) {
          var sim = gltttSimPlace(st, q, 'R', empty[a]);
          best = Math.max(best, gltttMinimax2(sim.s, sim.q, 'B', depth + 1, false));
        }
        return best;
      } else {
        var best2 = Infinity;
        for (var c = 0; c < empty.length; c++) {
          var sim2 = gltttSimPlace(st, q, 'B', empty[c]);
          best2 = Math.min(best2, gltttMinimax2(sim2.s, sim2.q, 'R', depth + 1, true));
        }
        return best2;
      }
    }

    function gltttAiMove() {
      var empty = [];
      for (var k = 0; k < 9; k++) if (gltttState[k] === '') empty.push(k);
      if (!empty.length) return -1;
      if (gltttLastGone >= 0 && empty.length > 1) {
        var realEmpty = [];
        for (var g = 0; g < empty.length; g++) if (empty[g] !== gltttLastGone) realEmpty.push(empty[g]);
        empty = realEmpty;
      }
      var bestScore = -Infinity, bestMove = -1;
      for (var a = 0; a < empty.length; a++) {
        var sim = gltttSimPlace(gltttState, gltttOrder, 'R', empty[a]);
        var s = gltttMinimax2(sim.s, sim.q, 'B', 0, false);
        if (s > bestScore) { bestScore = s; bestMove = empty[a]; }
      }
      if (bestMove < 0) {
        if (gltttState[4] === '') return 4;
        return empty[0];
      }
      return bestMove;
    }

    function gltttRender() {
      var board = $('game-lttt-board');
      if (!board) return;
      var warn = {};
      if (gltttTurn === 'B' && gltttOrder.B.length >= 3) warn[gltttOrder.B[0]] = true;
      if (gltttTurn === 'R' && gltttOrder.R.length >= 3) warn[gltttOrder.R[0]] = true;
      var html = '';
      for (var i = 0; i < 9; i++) {
        var cls = 'gttt-cell';
        var p = gltttState[i];
        if (p === 'B') cls += ' b';
        else if (p === 'R') cls += ' r';
        if (gltttWinLine && gltttWinLine.indexOf(i) !== -1) cls += ' win-cell';
        var sym = p === 'B' ? '✕' : p === 'R' ? '◯' : '';
        var symCls = 'lt-sym' + ((warn[i] && !gltttOver) ? ' lt-sym-blink' : '');
        html += '<div class="' + cls + '" data-i="' + i + '">' + (sym ? '<span class="' + symCls + '">' + sym + '</span>' : '') + '</div>';
      }
      board.innerHTML = html;
      var status = $('game-lttt-status');
      if (!status) return;
      if (gltttWinLine) {
        var w = gltttState[gltttWinLine[0]];
        status.textContent = (w === 'B' ? '你赢了！' : 'AI 获胜！');
        status.className = 'game-lttt-status ' + (w === 'B' ? 'b' : 'r');
      } else {
        status.textContent = (gltttTurn === 'B' ? '你的回合' : 'AI 思考中…');
        status.className = 'game-lttt-status' + (gltttTurn === 'B' ? ' b' : ' r');
      }
    }

    // ============ 合成小游戏 ============
    var msInited = false;
    var msRows = 9, msCols = 9, msMines = 10;
    var msGrid = null, msOpen = null, msFlag = null;
    var msOver = false, msWin = false, msTimerId = null;
    var msFlags = 0, msOpenCount = 0, msSecond = 0;

    function msGen(sr, sc) {
      var grid;
      for (var tries = 0; tries < 200; tries++) {
        grid = [];
        var placed = 0;
        for (var r = 0; r < msRows; r++) grid[r] = [];
        while (placed < msMines) {
          var rr = Math.floor(Math.random() * msRows);
          var cc = Math.floor(Math.random() * msCols);
          if ((rr === sr && cc === sc) || grid[rr][cc] === -1) continue;
          grid[rr][cc] = -1; placed++;
        }
        for (var i = 0; i < msRows; i++)
          for (var j = 0; j < msCols; j++) {
            if (grid[i][j] !== -1) grid[i][j] = msCountNear(grid, i, j);
          }
        if (grid[sr][sc] === 0) return grid;
      }
      return grid;
    }

    function msCountNear(grid, r, c) {
      var n = 0;
      for (var dr = -1; dr <= 1; dr++)
        for (var dc = -1; dc <= 1; dc++) {
          var rr = r + dr, cc = c + dc;
          if (rr >= 0 && rr < msRows && cc >= 0 && cc < msCols && grid[rr][cc] === -1) n++;
        }
      return n;
    }

    function minesweeperInit() {
      if (msInited) return;
      msInited = true;
      var entry = $('game-ms-entry');
      var menuView = $('game-ms-menu-view');
      var gameView = $('game-ms-view');
      var homeView = $('games-home-view');
      var board = $('game-ms-board');
      if (!entry || !menuView || !gameView || !homeView || !board) return;

      entry.addEventListener('click', function() {
        homeView.style.display = 'none';
        var msAppV = $('games-app-view'); if (msAppV) msAppV.style.display = 'none';
        gamesSetLauncherVisible(false);
        menuView.classList.add('game-ms-menu-open');
      });

      function msMenuBack() {
        menuView.classList.remove('game-ms-menu-open');
        homeView.style.display = '';
        var msAppB = $('games-app-view'); if (msAppB) msAppB.style.display = '';
        gamesSetLauncherVisible(true);
      }
      var menuBack = $('game-ms-menu-back');
      if (menuBack) menuBack.addEventListener('click', msMenuBack);
      var backBottom = $('game-ms-back-bottom');
      if (backBottom) backBottom.addEventListener('click', msMenuBack);

      var btnEasy = $('game-ms-btn-easy');
      var btnMedium = $('game-ms-btn-medium');
      var btnHard = $('game-ms-btn-hard');
      if (btnEasy) btnEasy.addEventListener('click', function() { msEnter(9, 9, 10); });
      if (btnMedium) btnMedium.addEventListener('click', function() { msEnter(16, 16, 40); });
      if (btnHard) btnHard.addEventListener('click', function() { msEnter(24, 30, 99); });

      var btnCustom = $('game-ms-btn-custom');
      if (btnCustom) btnCustom.addEventListener('click', function() {
        var dlg = $('game-ms-custom-modal');
        if (dlg) dlg.classList.add('show');
      });
      function msCustomClose() {
        var dlg = $('game-ms-custom-modal');
        if (dlg) dlg.classList.remove('show');
      }
      var msCustomOk = $('game-ms-modal-confirm');
      if (msCustomOk) msCustomOk.addEventListener('click', function() {
        var rows = parseInt($('game-ms-custom-rows').value, 10);
        var cols = parseInt($('game-ms-custom-cols').value, 10);
        var mines = parseInt($('game-ms-custom-mines').value, 10);
        if (!rows || !cols || !mines || rows < 1 || cols < 1 || mines < 1) return;
        rows = Math.min(rows, 24); cols = Math.min(cols, 30); mines = Math.min(mines, 99);
        if (mines >= rows * cols) mines = rows * cols - 1;
        msCustomClose();
        msEnter(rows, cols, mines);
      });
      var msCustomCancel = $('game-ms-modal-cancel');
      if (msCustomCancel) msCustomCancel.addEventListener('click', msCustomClose);
      var dlgOverlay = $('game-ms-custom-modal');
      if (dlgOverlay) dlgOverlay.addEventListener('click', function(e) {
        if (e.target === dlgOverlay) msCustomClose();
      });

      var backBtn = $('game-ms-back');
      if (backBtn) backBtn.addEventListener('click', function() {
        msStopTimer();
        gameView.classList.remove('game-ms-open');
        homeView.style.display = '';
        var msAppB2 = $('games-app-view'); if (msAppB2) msAppB2.style.display = '';
        gamesSetLauncherVisible(true);
      });

      var restartBtn = $('game-ms-restart');
      if (restartBtn) restartBtn.addEventListener('click', msStart);

      board.addEventListener('click', msCellClick);
      window.msFlagCell = msCellFlag;
    }

    function msEnter(rows, cols, mines) {
      msRows = rows; msCols = cols; msMines = mines;
      var menuView = $('game-ms-menu-view');
      var gameView = $('game-ms-view');
      if (menuView) menuView.classList.remove('game-ms-menu-open');
      if (gameView) gameView.classList.add('game-ms-open');
      msResize();
      msStart();
    }

    function msResize() {
      var board = $('game-ms-board');
      if (!board) return;
      var wrap = board.parentElement;
      var availW = Math.max(120, wrap.clientWidth - 48);
      var availH = Math.max(160, (wrap.clientHeight || 600) - 120);
      var gap = 4;
      var cellW = Math.floor((availW - gap * (msCols - 1)) / msCols);
      var cellH = Math.floor((availH - gap * (msRows - 1)) / msRows);
      var cell = Math.max(10, Math.min(cellW, cellH, 40));
      board.style.gridTemplateColumns = 'repeat(' + msCols + ', ' + cell + 'px)';
      board.style.gridTemplateRows = 'repeat(' + msRows + ', ' + cell + 'px)';
      board.style.fontSize = Math.max(9, Math.round(cell * 0.55)) + 'px';
    }

    function msStart() {
      msStopTimer();
      msSecond = 0;
      msGrid = null; msOver = false; msWin = false; msFlags = 0; msOpenCount = 0;
      var t = $('game-ms-timer'); if (t) t.textContent = '0s';
      msOpen = []; msFlag = [];
      for (var r = 0; r < msRows; r++) {
        msOpen[r] = []; msFlag[r] = [];
        for (var c = 0; c < msCols; c++) { msOpen[r][c] = false; msFlag[r][c] = false; }
      }
      msRender();
      msStatus();
      msTimerId = setInterval(msTick, 1000);
    }

    function msTick() { msSecond++; var t = $('game-ms-timer'); if (t) t.textContent = msSecond + 's'; }
    function msStopTimer() { if (msTimerId) { clearInterval(msTimerId); msTimerId = null; } }

    function msCellClick(e) {
      if (msOver || msWin) return;
      var cell = e.target;
      if (!cell || !cell.classList || !cell.classList.contains('ms-cell')) return;
      var r = parseInt(cell.getAttribute('data-r'), 10), c = parseInt(cell.getAttribute('data-c'), 10);
      if (msOpen[r][c] || msFlag[r][c]) return;
      if (!msGrid) msGrid = msGen(r, c);
      if (msGrid[r][c] === -1) { msLose(); return; }
      msFloodOpen(r, c);
      msRender();
      if (msOpenCount === msRows * msCols - msMines) msWinGame();
      msStatus();
    }

    function msCellFlag(target) {
      if (msOver || msWin) return;
      var cell = target && target.closest ? target.closest('.ms-cell') : null;
      if (!cell) return;
      var r = parseInt(cell.getAttribute('data-r'), 10), c = parseInt(cell.getAttribute('data-c'), 10);
      if (msOpen[r][c]) return;
      msFlag[r][c] = !msFlag[r][c];
      msFlags += msFlag[r][c] ? 1 : -1;
      msRender();
      msStatus();
    }

    function msFloodOpen(r, c) {
      if (r < 0 || r >= msRows || c < 0 || c >= msCols) return;
      if (msOpen[r][c] || msFlag[r][c] || msGrid[r][c] === -1) return;
      msOpen[r][c] = true; msOpenCount++;
      if (msGrid[r][c] === 0) {
        for (var dr = -1; dr <= 1; dr++)
          for (var dc = -1; dc <= 1; dc++)
            if (dr || dc) msFloodOpen(r + dr, c + dc);
      }
    }

    function msLose() {
      if (msOver) return;
      msOver = true; msWin = false;
      msStopTimer();
      for (var r = 0; r < msRows; r++)
        for (var c = 0; c < msCols; c++)
          if (msGrid[r][c] === -1) msOpen[r][c] = true;
      msRender();
      msStatus();
    }

    function msWinGame() {
      if (msOver) return;
      msOver = true; msWin = true;
      msStopTimer();
      for (var r = 0; r < msRows; r++)
        for (var c = 0; c < msCols; c++)
          if (msGrid[r][c] === -1 && !msFlag[r][c]) { msFlag[r][c] = true; msFlags++; }
      msRender();
      msStatus();
    }

    function msRender() {
      var board = $('game-ms-board');
      if (!board) return;
      var html = '';
      for (var r = 0; r < msRows; r++) {
        for (var c = 0; c < msCols; c++) {
          var cls = 'ms-cell', txt = '';
          if (msOpen[r][c]) {
            cls += ' open';
            if (msGrid && msGrid[r][c] === -1) { cls += ' mine'; txt = '<i class="fa-solid fa-bomb"></i>'; }
            else if (msGrid && msGrid[r][c] > 0) { cls += ' n' + msGrid[r][c]; txt = msGrid[r][c]; }
          } else if (msFlag[r][c]) {
            cls += ' flag';
            if (msOver && msGrid && msGrid[r][c] !== -1) { cls += ' wrong'; txt = '<i class="fa-solid fa-xmark"></i>'; }
            else txt = '<i class="fa-solid fa-flag"></i>';
          } else if (msOver && msGrid && msGrid[r][c] === -1) {
            cls += ' mine'; txt = '<i class="fa-solid fa-bomb"></i>';
          }
          html += '<div class="' + cls + '" data-r="' + r + '" data-c="' + c + '" onmousedown="if(event.button===2){event.preventDefault();window.msFlagCell(this);}" oncontextmenu="event.preventDefault();event.stopPropagation();">' + txt + '</div>';
        }
      }
      board.innerHTML = html;
    }

    function msStatus() {
      var st = $('game-ms-status');
      if (!st) return;
      var t = $('game-ms-timer');
      if (msOver) st.textContent = msWin ? ('胜利！用时 ' + (t ? t.textContent : '?')) : '踩雷了，点重新开始';
      else st.textContent = '剩余 ' + (msMines - msFlags) + ' 雷';
    }

    var gmrgInited = false;
    var gmrg = null;
    var gmrgIcon = null;
    var gmrgIconRgb = null;

    function gmrgLoadIcon() {
      if (gmrgIcon) return;
      gmrgIcon = new Image();
      gmrgIcon.src = 'icon.ico';
    }

    function gmrgIconColor() {
      if (gmrgIconRgb || !gmrgIcon || !gmrgIcon.complete || !gmrgIcon.naturalWidth) return;
      try {
        var w = gmrgIcon.naturalWidth, h = gmrgIcon.naturalHeight;
        var cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        var cx = cv.getContext('2d');
        cx.drawImage(gmrgIcon, 0, 0, w, h);
        var d = cx.getImageData(0, 0, w, h).data;
        var r = 0, g = 0, b = 0, n = 0;
        for (var i = 0; i < d.length; i += 4) {
          if (d[i + 3] > 0) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
        }
        if (n) gmrgIconRgb = [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
      } catch (e2) { gmrgIconRgb = null; }
    }

    function gmrgColor(level) {
      gmrgIconColor();
      var rgb = gmrgIconRgb || [239, 68, 68];
      var rr = rgb[0] / 255, gg = rgb[1] / 255, bb = rgb[2] / 255;
      var mx = Math.max(rr, gg, bb), mn = Math.min(rr, gg, bb);
      var l = (mx + mn) / 2;
      var h = 0, s = 0;
      var dd = mx - mn;
      if (dd > 0) {
        s = l > 0.5 ? dd / (2 - mx - mn) : dd / (mx + mn);
        if (mx === rr) h = ((gg - bb) / dd + (gg < bb ? 6 : 0)) / 6;
        else if (mx === gg) h = ((bb - rr) / dd + 2) / 6;
        else h = ((rr - gg) / dd + 4) / 6;
      }
      if (s < 0.3) s = 0.3;
      return 'hsl(' + Math.round((h * 360 + 90 * (level - 1)) % 360) + ',' +
        Math.round(s * 100) + '%,' + Math.round(l * 100) + '%)';
    }

    function gmrgRad(level) { return 12 + 4 * (level - 1); }

    function gmrgInit() {
      if (gmrgInited) return;
      gmrgInited = true;
      gmrgLoadIcon();
      var entry = $('game-mrg-entry');
      var menuView = $('game-mrg-menu-view');
      var gameView = $('game-mrg-view');
      var homeView = $('games-home-view');
      if (!entry || !menuView || !gameView || !homeView) return;

      entry.addEventListener('click', function() {
        homeView.style.display = 'none';
        var gmrgAppV = $('games-app-view'); if (gmrgAppV) gmrgAppV.style.display = 'none';
        gamesSetLauncherVisible(false);
        menuView.classList.add('game-mrg-menu-open');
      });

      function gmrgMenuBack() {
        menuView.classList.remove('game-mrg-menu-open');
        homeView.style.display = '';
        var gmrgAppB = $('games-app-view'); if (gmrgAppB) gmrgAppB.style.display = '';
        gamesSetLauncherVisible(true);
      }
      var menuBack = $('game-mrg-menu-back');
      if (menuBack) menuBack.addEventListener('click', gmrgMenuBack);
      var backBottom = $('game-mrg-back-bottom');
      if (backBottom) backBottom.addEventListener('click', gmrgMenuBack);

      var btnRect = $('game-mrg-btn-rect');
      var btnCircle = $('game-mrg-btn-circle');
      if (btnRect) btnRect.addEventListener('click', function() { gmrgEnter(false); });
      if (btnCircle) btnCircle.addEventListener('click', function() { gmrgEnter(true); });

      var backBtn = $('game-mrg-back');
      if (backBtn) backBtn.addEventListener('click', gmrgExitToHome);
      var restartBtn = $('game-mrg-restart');
      if (restartBtn) restartBtn.addEventListener('click', gmrgStart);

      var container = $('game-mrg-container');
      if (container) {
        container.addEventListener('pointerdown', gmrgAimDown);
        container.addEventListener('pointermove', gmrgAimMove);
        container.addEventListener('pointerup', gmrgAimUp);
      }
    }

    function gmrgEnter(circle) {
      gmrgShapePref = circle ? 'circle' : 'rect';
      gmrgStop();
      var menuView = $('game-mrg-menu-view');
      var gameView = $('game-mrg-view');
      var container = $('game-mrg-container');
      if (!menuView || !gameView || !container) return;
      menuView.classList.remove('game-mrg-menu-open');
      gameView.classList.add('game-mrg-open');
      container.classList.toggle('circle', gmrgShapePref === 'circle');
      gmrgStart();
    }

    var gmrgShapePref = 'circle';
    function gmrgZoomZEl(el) {
      var z = 1;
      try {
        var cs = window.getComputedStyle(el);
        var v = parseFloat(cs.getPropertyValue('--ch-work-scale'));
        if (!isFinite(v) || v <= 0) v = parseFloat(cs.getPropertyValue('--ch-work-zoom'));
        if (isFinite(v) && v > 0) z = v;
      } catch (e) {}
      return z;
    }
    function gmrgStart() {
      if (!gmrgIcon) gmrgLoadIcon();
      gmrgStop();
      var container = $('game-mrg-container');
      var canvas = $('game-mrg-canvas');
      var line = $('game-mrg-line');
      if (!container || !canvas) return;
      container.classList.toggle('circle', gmrgShapePref === 'circle');
      var rect = container.getBoundingClientRect();
      var Z = gmrgZoomZEl(container);
      var W = rect.width / Z, H = rect.height / Z;
      if (!W || !H) { W = window.innerWidth; H = window.innerHeight - 60; }
      var display = W, scale = 1;
      if (container.classList.contains('circle')) {
        var LOGICAL = 300;
        display = Math.max(240, Math.round(Math.min(W, H)));
        scale = display / LOGICAL;
        W = LOGICAL; H = LOGICAL;
        container.style.width = display + 'px';
        container.style.height = display + 'px';
        container.style.flex = '0 0 auto';
      } else {
        container.style.width = '';
        container.style.height = '';
        container.style.flex = '';
      }
      var dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(display * dpr * Z);
      canvas.height = Math.round((container.classList.contains('circle') ? display : H) * dpr * Z);
      var ctx = canvas.getContext('2d');
      ctx.setTransform(scale * dpr * Z, 0, 0, scale * dpr * Z, 0, 0);
      gmrg = {
        W: W, H: H, canvas: canvas, ctx: ctx, container: container,
        circle: container.classList.contains('circle'),
        scale: scale, display: display,
        balls: [], effects: [], score: 0, over: false, raf: 0, last: 0,
        overTime: 0, nearTime: 0, lineShown: false, lineFade: 0,
        aiming: false, aimX: 0, aimLevel: 1,
        cx: W / 2, cy: H / 2, CR: Math.min(W, H) / 2, lineY: H * 0.15
      };
      line.style.top = (gmrg.lineY * scale) + 'px';
      line.style.display = 'none';
      gmrgUpdateScore();
      gmrg.raf = requestAnimationFrame(gmrgLoop);
    }

    function gmrgStop() {
      if (gmrg && gmrg.raf) cancelAnimationFrame(gmrg.raf);
      window.removeEventListener('resize', gmrgOnResize);
      var line = $('game-mrg-line');
      if (line) line.style.display = 'none';
      gmrg = null;
    }

    function gmrgOnResize() {
      if (!gmrg) return;
      var container = $('game-mrg-container');
      var canvas = $('game-mrg-canvas');
      var line = $('game-mrg-line');
      if (!container || !canvas) return;
      var rect = container.getBoundingClientRect();
      var Z = gmrgZoomZEl(container);
      var W = rect.width / Z, H = rect.height / Z;
      if (!W || !H) { W = window.innerWidth; H = window.innerHeight - 60; }
      if (gmrg.circle) {
        var display = Math.max(240, Math.round(Math.min(W, H)));
        gmrg.scale = display / gmrg.W;
        gmrg.display = display;
        container.style.width = display + 'px';
        container.style.height = display + 'px';
      } else {
        gmrg.display = W; gmrg.scale = 1;
      }
      var dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(gmrg.display * dpr * Z);
      canvas.height = Math.round((gmrg.circle ? gmrg.display : H) * dpr * Z);
      gmrg.ctx.setTransform(gmrg.scale * dpr * Z, 0, 0, gmrg.scale * dpr * Z, 0, 0);
      if (line) line.style.top = (gmrg.lineY * gmrg.scale) + 'px';
    }

    function gmrgAimDown(e) {
      if (!gmrg || gmrg.over) return;
      gmrg.aiming = true;
      if (gmrg.pending) gmrg.aimLevel = gmrg.pending.level;
      else gmrg.aimLevel = 1 + Math.floor(Math.random() * 4);
      gmrgAimMove(e);
    }

    function gmrgAimMove(e) {
      if (!gmrg || !gmrg.aiming) return;
      var r = gmrg.container.getBoundingClientRect();
      var Z = gmrgZoomZEl(gmrg.container);
      var rad = gmrgRad(gmrg.aimLevel);
      var x = (e.clientX - r.left) / gmrg.scale / Z;
      if (gmrg.circle) {
        x = Math.max(gmrg.cx - (gmrg.CR - rad - 1), Math.min(gmrg.cx + (gmrg.CR - rad - 1), x));
      } else {
        x = Math.max(rad, Math.min(gmrg.W - rad, x));
      }
      gmrg.aimX = x;
    }

    function gmrgAimUp() {
      if (!gmrg || gmrg.over) return;
      var now = Date.now();
      gmrg.aiming = false;
      if (gmrg.pending) {
        gmrg.pending = null;
        gmrg.lastDrop = now;
      } else if (gmrg.lastDrop && now - gmrg.lastDrop < 300) {
        gmrg.pending = { level: gmrg.aimLevel };
        return;
      } else {
        gmrg.lastDrop = now;
      }
      var level = gmrg.aimLevel;
      var rad = gmrgRad(level);
      var x = gmrg.aimX;
      if (gmrg.circle) {
        var y = gmrg.cy - (gmrg.CR - rad - 1);
        gmrg.balls.push({ x: x, y: y, vx: 0, vy: 1, r: rad, level: level, rot: 0, rotv: 0, flash: false });
      } else {
        var ox = (Math.random() * 4) - 2;
        gmrg.balls.push({ x: x + ox, y: -rad * 2, vx: 0, vy: 0, r: rad, level: level, rot: 0, rotv: 0, flash: false });
      }
    }

    function gmrgLoop(t) {
      if (!gmrg || gmrg.over) return;
      var dt = gmrg.last ? Math.min((t - gmrg.last) / 1000, 0.033) : 0.016;
      gmrg.last = t;
      gmrgPhysics(dt);
      gmrgRender();
      gmrg.raf = requestAnimationFrame(gmrgLoop);
    }

    function gmrgPhysics(dt) {
      var m = gmrg, G = 900, balls = m.balls, i, j;
      for (i = 0; i < balls.length; i++) {
        var b = balls[i];
        b.vy += G * dt;
        b.vx *= (1 - 2.7 * dt);
        b.vy *= (1 - 2.2 * dt);
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        var spd = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
        if (spd > 6) {
          b.rotv += (b.vx / Math.max(b.r, 1) - b.rotv) * Math.min(1, dt * 6);
        } else {
          b.rotv *= (1 - 5 * dt);
        }
        b.rot += b.rotv * dt;
      }
      for (var it = 0; it < 2; it++) {
        for (i = 0; i < balls.length; i++) {
          var a = balls[i];
          gmrgWall(a);
          for (j = i + 1; j < balls.length; j++) {
            var c = balls[j];
            var dx = c.x - a.x, dy = c.y - a.y;
            var rr = a.r + c.r;
            var d2 = dx * dx + dy * dy;
            if (d2 < rr * rr && d2 > 0.0001) {
              var d = Math.sqrt(d2);
              var nx = dx / d, ny = dy / d;
              var ma = a.r * a.r, mc = c.r * c.r;
              var ov = (rr - d) * 0.85, inv = 1 / (ma + mc);
              a.x -= nx * ov * mc * inv; a.y -= ny * ov * mc * inv;
              c.x += nx * ov * ma * inv; c.y += ny * ov * ma * inv;
              var rvx = c.vx - a.vx, rvy = c.vy - a.vy;
              var vn = rvx * nx + rvy * ny;
              if (vn < 0) {
                var e = 0.45;
                var ind = (1 + e) * vn;
                a.vx += ind * nx * mc / (ma + mc); a.vy += ind * ny * mc / (ma + mc);
                c.vx -= ind * nx * ma / (ma + mc); c.vy -= ind * ny * ma / (ma + mc);
              }
            }
          }
        }
      }
      gmrgMerge();
      gmrgLimit(dt);
    }

    function gmrgWall(b) {
      var m = gmrg;
      if (m.circle) {
        var dx = b.x - m.cx, dy = b.y - m.cy;
        var d = Math.sqrt(dx * dx + dy * dy);
        var maxd = m.CR - b.r - 1;
        if (d > maxd && d > 0) {
          var nx = dx / d, ny = dy / d;
          b.x = m.cx + nx * maxd; b.y = m.cy + ny * maxd;
          var vn = b.vx * nx + b.vy * ny;
          if (vn > 0) { b.vx -= 2.0 * vn * nx; b.vy -= 2.0 * vn * ny; }
          var tx = -ny, ty = nx;
          var vt = b.vx * tx + b.vy * ty;
          if (Math.abs(vt) < 6) { b.vx -= tx * vt; b.vy -= ty * vt; }
          else { b.vx -= tx * vt * 0.05; b.vy -= ty * vt * 0.05; }
        }
      } else {
        if (b.y + b.r > m.H) { b.y = m.H - b.r; if (b.vy > 0) b.vy = -b.vy * 0.45; b.vx *= 0.93; }
        if (b.y - b.r < 0 && b.vy < 0) { b.y = b.r; b.vy = -b.vy * 0.55; }
        if (b.x - b.r < 0) { b.x = b.r; if (b.vx < 0) b.vx = -b.vx * 0.6; }
        if (b.x + b.r > m.W) { b.x = m.W - b.r; if (b.vx > 0) b.vx = -b.vx * 0.6; }
      }
    }

    function gmrgMerge() {
      var m = gmrg, balls = m.balls, now = performance.now();
      var merged = true;
      while (merged) {
        merged = false;
        for (var i = 0; i < balls.length; i++) {
          var a = balls[i];
          if (a.cd && now < a.cd) continue;
          for (var j = i + 1; j < balls.length; j++) {
            var c = balls[j];
            if (c.cd && now < c.cd) continue;
            if (a.level !== c.level) continue;
            var dx = c.x - a.x, dy = c.y - a.y;
            var rr = a.r + c.r + 2;
            if (dx * dx + dy * dy <= rr * rr) {
              var nl = a.level + 1;
              var nx = (a.x + c.x) / 2, ny = (a.y + c.y) / 2;
              var nvx = a.vx + c.vx, nvy = a.vy + c.vy;
              var fcol = nl > 10 ? gmrgColor(10) : gmrgColor(nl);
              var fxr = nl > 10 ? gmrgRad(10) : gmrgRad(nl);
              gmrgFx(nx, ny, fcol, fxr);
              balls.splice(j, 1); balls.splice(i, 1);
              if (nl >= 11) {
                m.score += 100;
                gmrgPop(nx, ny, '+100 合成11级');
              } else {
                balls.push({ x: nx, y: ny, vx: nvx, vy: nvy, r: gmrgRad(nl), level: nl, rot: 0, rotv: 0, cd: now + 500, flash: false });
                m.score += 10 * nl;
                if (nl === 10) gmrgCelebrate();
                gmrgPop(nx, ny, '+' + 10 * nl);
              }
              gmrgUpdateScore();
              merged = true;
              break;
            }
          }
          if (merged) break;
        }
      }
    }

    function gmrgLimit(dt) {
      var m = gmrg, H = m.H, balls = m.balls, i, hasNear = false;
      for (i = 0; i < balls.length; i++) {
        if (balls[i].y - balls[i].r < H * 0.25) { hasNear = true; break; }
      }
      if (hasNear) { m.nearTime = Math.min(3000, m.nearTime + dt * 1000); } else { m.nearTime = 0; }
      var target = m.nearTime >= 3000 ? 1 : 0;
      m.lineFade += (target - m.lineFade) * Math.min(1, dt * (target ? 3 : 9));
      m.lineShown = m.lineFade > 0.3;
      if (m.lineShown) {
        var exceeded = false;
        for (i = 0; i < balls.length; i++) {
          var b = balls[i];
          var isOver = b.y - b.r < m.lineY;
          b.flash = isOver;
          if (isOver) exceeded = true;
        }
        if (exceeded) { m.overTime += dt * 1000; } else { m.overTime = Math.max(0, m.overTime - dt * 1000); }
        if (m.overTime >= 5000) gmrgGameOver();
      } else {
        m.overTime = Math.max(0, m.overTime - dt * 1000);
      }
      if (!balls.length) { m.nearTime = 0; m.lineFade = 0; m.lineShown = false; m.overTime = 0; }
    }

    function gmrgPredict(x, r) {
      var m = gmrg;
      if (m.circle) {
        var rmax = m.CR - r - 1;
        var ddx = x - m.cx;
        var hh = rmax * rmax - ddx * ddx;
        return { x: x, y: m.cy - Math.sqrt(hh < 0 ? 0 : hh) };
      }
      return { x: x, y: r };
    }

    function gmrgRender() {
      var m = gmrg, ctx = m.ctx, i;
      ctx.clearRect(0, 0, m.W, m.H);
      if (m.circle) {
        ctx.beginPath();
        ctx.arc(m.cx, m.cy, m.CR, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(127,127,127,.08)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(127,127,127,.4)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(m.cx, m.cy, m.CR + 1, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (m.lineFade > 0.02) {
        ctx.save();
        ctx.globalAlpha = m.lineFade;
        ctx.strokeStyle = '#ef4444';
        ctx.setLineDash([8, 6]);
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, m.lineY); ctx.lineTo(m.W, m.lineY); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#ef4444';
        ctx.font = '11px sans-serif';
        ctx.fillText('上限', m.W - 40, m.lineY - 4);
        ctx.restore();
      }
      for (i = 0; i < m.balls.length; i++) {
        var b = m.balls[i];
        var col = gmrgColor(b.level);
        var fade = b.flash && m.lineFade > 0.3 && Math.floor(performance.now() / 380) % 2 === 0;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rot || 0);
        ctx.globalAlpha = fade ? 0.35 : 1;
        ctx.beginPath();
        ctx.arc(0, 0, b.r, 0, Math.PI * 2);
        ctx.clip();
        if (gmrgIcon && gmrgIcon.complete && gmrgIcon.naturalWidth) {
          ctx.drawImage(gmrgIcon, -b.r, -b.r, b.r * 2, b.r * 2);
        } else {
          ctx.fillStyle = col;
          ctx.fillRect(-b.r, -b.r, b.r * 2, b.r * 2);
        }
        if (b.level > 1) {
          ctx.globalCompositeOperation = 'source-atop';
          ctx.fillStyle = col;
          ctx.globalAlpha = fade ? 0.4 : 0.55;
          ctx.fillRect(-b.r, -b.r, b.r * 2, b.r * 2);
        }
        ctx.restore();
      }
      var nowMs = performance.now();
      for (i = m.effects.length - 1; i >= 0; i--) {
        var fx = m.effects[i];
        var et = (nowMs - fx.t0) / 500;
        if (et >= 1) { m.effects.splice(i, 1); continue; }
        var er = fx.r * (1 + 1.3 * et);
        ctx.save();
        ctx.globalAlpha = 0.7 * (1 - et);
        ctx.strokeStyle = fx.col;
        ctx.lineWidth = 3 * (1 - et) + 0.5;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, er, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (m.aiming && !m.over) {
        var lv = m.aimLevel;
        var arad = gmrgRad(lv);
        var ax = m.aimX;
        var pr = gmrgPredict(ax, arad);
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,.5)';
        ctx.setLineDash([6, 6]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(ax, pr.y + arad);
        ctx.lineTo(ax, m.circle ? m.cy + m.CR : m.H);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, arad, 0, Math.PI * 2);
        ctx.fillStyle = gmrgColor(lv);
        ctx.globalAlpha = 0.45;
        ctx.fill();
        ctx.restore();
      }
    }

    function gmrgFx(x, y, col, r) {
      if (!gmrg) return;
      gmrg.effects.push({ x: x, y: y, col: col, r: r, t0: performance.now() });
    }

    function gmrgPop(x, y, txt) {
      if (!gmrg) return;
      var r = gmrg.container.getBoundingClientRect();
      var el = document.createElement('div');
      el.className = 'mrg-pop';
      el.textContent = txt;
      el.style.left = (r.left + x) + 'px';
      el.style.top = (r.top + y) + 'px';
      document.body.appendChild(el);
      setTimeout(function() { if (el.parentNode) el.parentNode.removeChild(el); }, 900);
    }

    function gmrgCelebrate(txt) {
      var o = document.createElement('div');
      o.className = 'mrg-celebrate';
      o.innerHTML = '<img src="icon.ico" alt=""><div class="mrg-celebrate-text">' + (txt || '合成 10 级！') + '</div>';
      document.body.appendChild(o);
      setTimeout(function() { if (o.parentNode) o.parentNode.removeChild(o); }, 3000);
    }

    function gmrgUpdateScore() {
      var st = $('game-mrg-status');
      if (st && gmrg) st.textContent = '合成 · 得分 ' + gmrg.score;
    }

    function gmrgGameOver() {
      var m = gmrg;
      if (!m || m.over) return;
      m.over = true;
      var score = m.score;
      gmrgStop();
      var ov = document.createElement('div');
      ov.className = 'mrg-overlay';
      ov.innerHTML = '<div class="mrg-over-box"><div class="mrg-over-title">游戏结束</div>' +
        '<div class="mrg-over-score">得分 <b>' + score + '</b></div>' +
        '<div class="mrg-over-actions">' +
        '<button type="button" class="btn btn-outline" id="mrg-over-back">返回上一页</button>' +
        '<button type="button" class="btn btn-primary" id="mrg-over-restart">重新开始</button></div></div>';
      document.body.appendChild(ov);
      $('mrg-over-back').addEventListener('click', function() {
        if (ov.parentNode) ov.parentNode.removeChild(ov);
        gmrgExitToHome();
      });
      $('mrg-over-restart').addEventListener('click', function() {
        if (ov.parentNode) ov.parentNode.removeChild(ov);
        gmrgStart();
      });
    }

    function gmrgExitToHome() {
      gmrgStop();
      var gameView = $('game-mrg-view');
      var homeView = $('games-home-view');
      if (gameView) gameView.classList.remove('game-mrg-open');
      if (homeView) homeView.style.display = '';
      var gmrgAppE = $('games-app-view'); if (gmrgAppE) gmrgAppE.style.display = '';
      gamesSetLauncherVisible(true);
    }

    // ========== 小游戏卡片（自定义主页）支持 ==========
    var chGamesSeats = {};
    var CH_GAMES_META = {
      '2048': { openClass: 'game-2048-open' },
      'ttt': { openClass: 'game-ttt-open' },
      'lttt': { openClass: 'game-ttt-open' },
      'mrg': { openClass: 'game-mrg-open' }
    };
    function chGamesDetach(gid) {
      if (gid) { chGamesDetachOne(gid); return; }
      for (var k in chGamesSeats) chGamesDetachOne(k);
    }
    function chGamesDetachOne(gid) {
      var seat = chGamesSeats[gid];
      if (!seat || !seat.view) return;
      var v = seat.view;
      var mo = CH_GAMES_META[seat.gid];
      if (mo) v.classList.remove(mo.openClass);
      v.style.display = (seat.inline === 'none') ? 'none' : '';
      if (seat.parent && v.parentNode !== seat.parent) {
        if (seat.next && seat.next.parentNode === seat.parent) seat.parent.insertBefore(v, seat.next);
        else seat.parent.appendChild(v);
      }
      delete chGamesSeats[gid];
    }
    window.chGames = {
      open: function (gid, host) {
        if (gid) chGamesDetachOne(gid);
        gmrgStop();
        var view = $('game-' + gid + '-view');
        if (!view || !host) return;
        var parent = view.parentNode, next = view.nextSibling, inline = view.style.display;
        chGamesSeats[gid] = { gid: gid, host: host, view: view, parent: parent, next: next, inline: inline };
        host.appendChild(view);
        view.style.display = 'flex';
        view.classList.add(CH_GAMES_META[gid] ? CH_GAMES_META[gid].openClass : '');
        requestAnimationFrame(function () {
          if (gid === '2048') { g2048Start(); g2048BuildScale(); g2048FitView(); }
          else if (gid === 'ttt') { gtttDiff = 'medium'; gtttReset(); gtttRender(); }
          else if (gid === 'lttt') { gltttReset(); gltttRender(); }
          else if (gid === 'mrg') { gmrgStart(); }
        });
      },
      detach: chGamesDetach,
      detachByHost: function (host) {
        for (var kg in chGamesSeats) {
          var s2 = chGamesSeats[kg];
          if (s2 && s2.host === host) { chGamesDetachOne(s2.gid); return; }
        }
      },
      stop: function () { gmrgStop(); },
      fit: function () {
        for (var gid in chGamesSeats) {
          var seat = chGamesSeats[gid];
          if (!seat || !seat.view) continue;
          if (gid === '2048') g2048FitView();
          else if (gid === 'mrg' && gmrg) gmrgOnResize();
        }
      }
    };

    var devPanelShortcutToggle = $('dev-panel-shortcut-toggle');
    if (devPanelShortcutToggle && API && API.setDevPanelShortcutEnabled) {
      devPanelShortcutToggle.checked = localStorage.getItem('devPanelShortcutEnabled') !== 'false';
      devPanelShortcutToggle.addEventListener('change', function() {
        var enabled = this.checked;
        localStorage.setItem('devPanelShortcutEnabled', enabled);
        API.setDevPanelShortcutEnabled(enabled);
      });
    }

    var devPanelShortcutInput = $('dev-panel-shortcut-input');
    var defaultDevPanelShortcut = 'Ctrl+Alt+Shift+I';
    if (devPanelShortcutInput && API && API.setDevPanelShortcutKey) {
      devPanelShortcutInput.value = localStorage.getItem('devPanelShortcutKey') || defaultDevPanelShortcut;
      devPanelShortcutInput.addEventListener('keydown', function(e) {
        e.preventDefault();
        var parts = [];
        if (e.ctrlKey) parts.push('Ctrl');
        if (e.altKey) parts.push('Alt');
        if (e.shiftKey) parts.push('Shift');
        if (e.metaKey) parts.push('Meta');
        var key = e.key;
        if (key === 'Control' || key === 'Alt' || key === 'Shift' || key === 'Meta') return;
        if (key.length === 1 || key.startsWith('F')) {
          parts.push(key.length === 1 ? key.toUpperCase() : key);
          this.value = parts.join('+');
        }
      });
      devPanelShortcutInput.addEventListener('blur', function() {
        var val = this.value.trim();
        if (!val) { this.value = defaultDevPanelShortcut; return; }
        localStorage.setItem('devPanelShortcutKey', val);
        API.setDevPanelShortcutKey(val);
      });
      devPanelShortcutInput.addEventListener('focus', function() {
        this.value = '';
      });
    }

    var extShortcutToggle = $('ext-shortcut-toggle');
    if (extShortcutToggle) {
      extShortcutToggle.checked = localStorage.getItem('extShortcutEnabled') !== 'false';
      extShortcutToggle.addEventListener('change', function() {
        var enabled = this.checked;
        localStorage.setItem('extShortcutEnabled', enabled);
        if (API && API.setExtShortcutEnabled) API.setExtShortcutEnabled(enabled);
      });
    }

    var extShortcutInput = $('ext-shortcut-input');
    var defaultExtShortcut = 'Ctrl+Alt+Shift+X';
    if (extShortcutInput) {
      extShortcutInput.value = localStorage.getItem('extShortcutKey') || defaultExtShortcut;
      extShortcutInput.addEventListener('keydown', function(e) {
        e.preventDefault();
        var parts = [];
        if (e.ctrlKey) parts.push('Ctrl');
        if (e.altKey) parts.push('Alt');
        if (e.shiftKey) parts.push('Shift');
        if (e.metaKey) parts.push('Meta');
        var key = e.key;
        if (key === 'Control' || key === 'Alt' || key === 'Shift' || key === 'Meta') return;
        if (key.length === 1 || key.startsWith('F')) {
          parts.push(key.length === 1 ? key.toUpperCase() : key);
          this.value = parts.join('+');
        }
      });
      extShortcutInput.addEventListener('blur', function() {
        var val = this.value.trim();
        if (!val) { this.value = defaultExtShortcut; return; }
        localStorage.setItem('extShortcutKey', val);
        if (API && API.setExtShortcutKey) API.setExtShortcutKey(val);
      });
      extShortcutInput.addEventListener('focus', function() {
        this.value = '';
      });
    }

    if (API && API.onExtShortcutTriggered) {
      API.onExtShortcutTriggered(function() {
        var tog = $('window-clickthrough-toggle');
        if (!tog) return;
        var enabled = !tog.checked;
        tog.checked = enabled;
        if (API && API.setWindowClickThrough) API.setWindowClickThrough(enabled);
        showToast('穿透点击', enabled ? '已启用' : '已禁用', 'info', 2000);
      });
    }

    if (API && API.onBrowserHideShortcutTriggered) {
      API.onBrowserHideShortcutTriggered(function() {
        var tabbar = document.querySelector('#page-browser .browser-tabbar');
        var addrbar = document.querySelector('#page-browser .browser-addressbar');
        if (!tabbar && !addrbar) return;
        var isHidden = tabbar && tabbar.style.display === 'none';
        if (tabbar) tabbar.style.display = isHidden ? '' : 'none';
        if (addrbar) addrbar.style.display = isHidden ? '' : 'none';
        showToast('浏览器', isHidden ? '标签页栏和搜索栏已显示' : '标签页栏和搜索栏已隐藏', 'info', 2000);
      });
    }

    if (API && API.onXxtTabShortcutTriggered) {
      API.onXxtTabShortcutTriggered(function() {
        if (localStorage.getItem('xxtTabShortcutEnabled') === 'false') return;
        var toolbar = document.querySelector('#page-xxt .xxt-toolbar');
        if (!toolbar) return;
        var isHidden = toolbar.style.display === 'none';
        toolbar.style.display = isHidden ? '' : 'none';
        showToast('学习通', isHidden ? '标签页栏已显示' : '标签页栏已隐藏', 'info', 2000);
      });
    }

    if (API && API.onChaoxingSkinShortcutTriggered) {
      API.onChaoxingSkinShortcutTriggered(function() {
        if (localStorage.getItem('chaoxingSkinShortcutEnabled') === 'false') return;
        var enabled = !document.documentElement.classList.contains('chaoxing-skin');
        localStorage.setItem('chaoxingSkin', enabled ? '1' : '0');
        if (typeof API !== 'undefined' && API.setChaoxingSkin) {
          API.setChaoxingSkin(enabled);
        }
        showToast('学习通皮肤', enabled ? '已启用' : '已禁用', 'info', 2000);
      });
    }

    if (API && API.onMmdMiniToggleTriggered) {
      API.onMmdMiniToggleTriggered(function() {
        if (localStorage.getItem('mmdMiniShortcutEnabled') === 'false') return;
        if (typeof window.MMDViewer === 'undefined' || typeof window.MMDViewer.toggleMiniViewer !== 'function') return;
        window.MMDViewer.toggleMiniViewer();
      });
    }

    if (API && API.onCtxMenuAction) {
      API.onCtxMenuAction(function(action) {});
    }

    var _appFullscreen = API && API.isFullscreen ? API.isFullscreen() : false;
    var _bigScreen = false;
    if (API && API.onFullscreenChanged) {
      API.onFullscreenChanged(function(state) {
        _appFullscreen = state;
        if (!state && _bigScreen) {
          _bigScreen = false;
          document.body.classList.remove('big-screen-mode');
          document.removeEventListener('mousemove', bigScreenEdgeCheck);
          var tb = document.getElementById('titlebar');
          var sb = document.getElementById('sidebar');
          if (tb) tb.classList.remove('big-screen-edge-visible');
          if (sb) sb.classList.remove('big-screen-edge-visible');
        }
      });
    }

    function bigScreenEdgeCheck(e) {
      var tb = document.getElementById('titlebar');
      var sb = document.getElementById('sidebar');
      if (tb) {
        var topTh = tb.classList.contains('big-screen-edge-visible') ? tb.offsetHeight + 16 : 16;
        tb.classList.toggle('big-screen-edge-visible', e.clientY <= topTh);
      }
      if (sb) {
        var leftTh = sb.classList.contains('big-screen-edge-visible') ? sb.offsetWidth + 16 : 16;
        sb.classList.toggle('big-screen-edge-visible', e.clientX <= leftTh);
      }
    }

    function toggleBigScreen() {
      _bigScreen = !_bigScreen;
      document.body.classList.toggle('big-screen-mode', _bigScreen);
      if (_bigScreen) {
        document.addEventListener('mousemove', bigScreenEdgeCheck);
        if (API && API.toggleFullscreen && !_appFullscreen) API.toggleFullscreen();
      } else {
        document.removeEventListener('mousemove', bigScreenEdgeCheck);
        var tb = document.getElementById('titlebar');
        var sb = document.getElementById('sidebar');
        if (tb) tb.classList.remove('big-screen-edge-visible');
        if (sb) sb.classList.remove('big-screen-edge-visible');
        if (API && API.toggleFullscreen && _appFullscreen) API.toggleFullscreen();
      }
    }

    function showCtxMenu(x, y, optWv, ctxData) {
      var menuEl = document.getElementById('app-context-menu');
      if (menuEl) menuEl.remove();
      var wv = optWv || (typeof getActiveWebview === 'function' ? getActiveWebview() : null);
      var navWv = (currentPage === 'xxt' && typeof getXxtWebview === 'function') ? getXxtWebview() : wv;
      var canBack = $('btn-back') ? !$('btn-back').disabled : false;
      var canForward = $('btn-forward') ? !$('btn-forward').disabled : false;
      if (navWv) {
        try { canBack = navWv.canGoBack(); } catch(e) { canBack = !$('btn-back').disabled; }
        try { canForward = navWv.canGoForward(); } catch(e) { canForward = !$('btn-forward').disabled; }
      }
      var selText = ctxData && ctxData.selectionText ? ctxData.selectionText : '';
      var canPaste = ctxData && ctxData.editFlags && ctxData.editFlags.canPaste;
      var canSelectAll = ctxData && ctxData.editFlags && ctxData.editFlags.canSelectAll;
      if (!ctxData) {
        try { if (!selText && window.getSelection) selText = window.getSelection().toString(); } catch (e) {}
        var fEl = document.activeElement;
        var isEditable = fEl && (fEl.tagName === 'TEXTAREA' || fEl.tagName === 'INPUT' || fEl.isContentEditable);
        canPaste = !!isEditable;
        canSelectAll = !!isEditable || !!selText;
      }
      var isFS = _appFullscreen;
      menuEl = document.createElement('div');
      menuEl.id = 'app-context-menu';
      menuEl.className = 'context-menu ctx-appear';
      var items = [
        { label: '后退', icon: 'fa-solid fa-arrow-left', disabled: !canBack, action: function() { if (currentPage === 'xxt') { var xwv = getXxtWebview(); if (xwv && xwv.canGoBack()) xwv.goBack(); } else { goBack(); } } },
        { label: '前进', icon: 'fa-solid fa-arrow-right', disabled: !canForward, action: function() { if (currentPage === 'xxt') { var xwv = getXxtWebview(); if (xwv && xwv.canGoForward()) xwv.goForward(); } else { goForward(); } } },
        { label: '刷新', icon: 'fa-solid fa-rotate', disabled: false, action: function() { if (currentPage === 'xxt') { var xwv = getXxtWebview(); if (xwv) xwv.reload(); } else if (currentPage === 'browser') { if (wv) wv.reload(); } else { var b = $('refresh-btn'); if (b) b.click(); } } },
        null
      ];
      var hasEditOps = selText || canPaste || canSelectAll;
      if (hasEditOps) {
        if (selText) items.push({ label: '复制', icon: 'fa-solid fa-copy', disabled: false, action: function() { if (wv && API && API.copyToClipboard) API.copyToClipboard(selText); else if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(selText).catch(function(){}); } });
        if (canPaste) items.push({ label: '粘贴', icon: 'fa-solid fa-paste', disabled: false, action: function() { if (wv && API && API.webviewCommand) API.webviewCommand(wv.getWebContentsId(), 'paste'); else if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(function(t) { var fe = document.activeElement; if (!fe) return; if (fe.isContentEditable) { fe.focus(); document.execCommand('insertText', false, t); } else if (fe.tagName === 'TEXTAREA' || fe.tagName === 'INPUT') { var s = fe.selectionStart != null ? fe.selectionStart : 0; var en = fe.selectionEnd != null ? fe.selectionEnd : s; fe.setRangeText(t, s, en, 'end'); fe.dispatchEvent(new Event('input', { bubbles: true })); } }).catch(function(){}); } });
        if (canSelectAll) items.push({ label: '全选', icon: 'fa-solid fa-check-double', disabled: false, action: function() { if (wv && API && API.webviewCommand) API.webviewCommand(wv.getWebContentsId(), 'selectAll'); else { var fe = document.activeElement; if (fe && (fe.tagName === 'TEXTAREA' || fe.tagName === 'INPUT')) fe.select(); else if (window.getSelection) { var r = document.createRange(); r.selectNodeContents(document.body); var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); } } } });
        items.push(null);
      }
      items.push(
        { label: '重新加载', icon: 'fa-solid fa-arrows-rotate', disabled: false, action: function() { if (updateInstallerPath && API && API.installUpdate) API.installUpdate(updateInstallerPath); else if (API && API.relaunchApp) API.relaunchApp(); else location.reload(); } },
        { label: (isFS ? '退出全屏' : '全屏'), icon: 'fa-solid fa-' + (isFS ? 'compress' : 'expand'), disabled: false, action: function() { if (API && API.toggleFullscreen) API.toggleFullscreen(); } },
        { label: (_bigScreen ? '退出大屏幕模式' : '大屏幕模式'), icon: 'fa-solid fa-' + (_bigScreen ? 'compress' : 'tv'), disabled: false, action: toggleBigScreen }
      );
      items.forEach(function(item) {
        if (!item) { var sep = document.createElement('div'); sep.className = 'context-sep'; menuEl.appendChild(sep); return; }
        var div = document.createElement('div');
        div.className = 'context-item' + (item.disabled ? ' disabled' : '');
        div.innerHTML = '<i class="' + item.icon + '"></i> ' + item.label;
        if (!item.disabled) {
          div.addEventListener('mousedown', function(e) { e.preventDefault(); });
          div.addEventListener('click', function() { item.action(); menuEl.remove(); });
        }
        menuEl.appendChild(div);
      });
      menuEl.style.left = x + 'px';
      menuEl.style.top = y + 'px';
      document.body.appendChild(menuEl);
      var rect = menuEl.getBoundingClientRect();
      var mw = rect.width, mh = rect.height;
      if (x + mw > window.innerWidth - 4) menuEl.style.left = Math.max(4, x - mw) + 'px';
      if (y + mh > window.innerHeight - 4) menuEl.style.top = Math.max(4, y - mh) + 'px';
      var finalLeft = parseInt(menuEl.style.left) || x;
      var finalTop = parseInt(menuEl.style.top) || y;
      menuEl.style.transformOrigin = (x - finalLeft) + 'px ' + (y - finalTop) + 'px';
      var closeMenu = function(ev) { if (!menuEl.contains(ev.target)) { menuEl.remove(); document.removeEventListener('click', closeMenu); } };
      setTimeout(function() { document.addEventListener('click', closeMenu); }, 0);
    }

    document.addEventListener('contextmenu', function(e) {
      if (e.target && e.target.closest && e.target.closest('#game-ms-view')) return;
      showCtxMenu(e.clientX, e.clientY);
    });

    function findWebviewByWcId(wcId) {
      try {
        if (typeof browserTabs !== 'undefined') {
          for (var i = 0; i < browserTabs.length; i++) {
            var t = browserTabs[i];
            try { if (t.webview && t.webview.getWebContentsId && t.webview.getWebContentsId() == wcId) return t.webview; } catch(e) {}
          }
        }
        if (typeof xxtTabs !== 'undefined') {
          for (var j = 0; j < xxtTabs.length; j++) {
            var xt = xxtTabs[j];
            try { if (xt.webview && xt.webview.getWebContentsId && xt.webview.getWebContentsId() == wcId) return xt.webview; } catch(e) {}
          }
        }
      } catch(e) {}
      return null;
    }

    if (API && API.onWebviewCtxMenu) {
      API.onWebviewCtxMenu(function(data) {
        var wv = findWebviewByWcId(data.wcId);
        if (!wv) { wv = typeof getActiveWebview === 'function' ? getActiveWebview() : null; }
        if (!wv && typeof getXxtWebview === 'function') { wv = getXxtWebview(); }
        if (!wv) return;
        var rect = wv.getBoundingClientRect();
        var appZoom = parseFloat(localStorage.getItem('zoomFactor') || '100') / 100;
        showCtxMenu(rect.left + data.x * appZoom, rect.top + data.y * appZoom, wv, data);
      });
    }

    var opacityShortcutToggle = $('opacity-shortcut-toggle');
    if (opacityShortcutToggle && API && API.setOpacityShortcutEnabled) {
      opacityShortcutToggle.checked = localStorage.getItem('opacityShortcutEnabled') !== 'false';
      opacityShortcutToggle.addEventListener('change', function() {
        var enabled = this.checked;
        localStorage.setItem('opacityShortcutEnabled', enabled);
        API.setOpacityShortcutEnabled(enabled);
      });
    }

    var darkModeShortcutToggle = $('dark-mode-shortcut-toggle');
    if (darkModeShortcutToggle && API && API.setDarkModeShortcutEnabled) {
      darkModeShortcutToggle.checked = localStorage.getItem('darkModeShortcutEnabled') !== 'false';
      darkModeShortcutToggle.addEventListener('change', function() {
        var enabled = this.checked;
        localStorage.setItem('darkModeShortcutEnabled', enabled);
        API.setDarkModeShortcutEnabled(enabled);
      });
    }

    if (API && API.onWindowOpacityChanged) {
      API.onWindowOpacityChanged(function(val) {
        var pct = Math.round(val * 100);
        var dSlider = $('window-opacity-slider');
        var dVal = $('window-opacity-value');
        var aSlider = $('appearance-window-opacity-slider');
        var aVal = $('appearance-window-opacity-value');
        if (dSlider) dSlider.value = pct;
        if (dVal) dVal.textContent = pct + '%';
        if (aSlider) aSlider.value = pct;
        if (aVal) aVal.textContent = pct + '%';
      });
    }

    // 设置成默认浏览器
    var setDefaultBrowserBtn = $('set-default-browser-btn');
    if (setDefaultBrowserBtn) {
      setDefaultBrowserBtn.addEventListener('click', async () => {
        if (!window.electronAPI) return showToast('错误', 'API 不可用', 'error');
        var result = await window.electronAPI.setAsDefaultBrowser();
        if (result && result.success) {
          window.electronAPI.openExternal('ms-settings:defaultapps');
          showToast('请选择默认浏览器', '在打开的设置页面中找到"作业上传系统"并设为默认浏览器', 'info', 8000);
        } else {
          var errMsg = (result && result.errors && result.errors.length) ? result.errors.join('; ') : '未知错误';
          showToast('注册失败', errMsg, 'error', 8000);
          console.error('[App] setDefaultBrowser errors:', result && result.errors);
        }
      });
    }

    // 注册为图片/视频/音频查看器
    var registerImageViewerBtn = $('register-image-viewer-btn');
    if (registerImageViewerBtn) {
      registerImageViewerBtn.addEventListener('click', async () => {
        if (!window.electronAPI) return showToast('错误', 'API 不可用', 'error');
        showToast('正在注册到打开方式，请稍后', '', 'info', 5000);
        var result = await window.electronAPI.registerImageFileViewer();
        if (result && result.success) {
          window.electronAPI.openExternal('ms-settings:defaultapps');
          showToast('请选择默认应用', '在打开的设置页面中找到"作业上传系统"并设为默认文件查看器', 'info', 8000);
        } else {
          var errMsg = (result && result.errors && result.errors.length) ? result.errors.join('; ') : '未知错误';
          showToast('注册失败', errMsg, 'error', 8000);
          console.error('[App] registerImageFileViewer errors:', result && result.errors);
        }
      });
    }

    // 注册为视频播放器
    var registerVideoPlayerBtn = $('register-video-player-btn');
    if (registerVideoPlayerBtn) {
      registerVideoPlayerBtn.addEventListener('click', async () => {
        if (!window.electronAPI) return showToast('错误', 'API 不可用', 'error');
        showToast('正在注册到打开方式，请稍后', '', 'info', 5000);
        var result = await window.electronAPI.registerVideoFileViewer();
        if (result && result.success) {
          window.electronAPI.openExternal('ms-settings:defaultapps');
          showToast('请选择默认应用', '在打开的设置页面中找到"作业上传系统"并设为默认视频播放器', 'info', 8000);
        } else {
          var errMsg = (result && result.errors && result.errors.length) ? result.errors.join('; ') : '未知错误';
          showToast('注册失败', errMsg, 'error', 8000);
          console.error('[App] registerVideoFileViewer errors:', result && result.errors);
        }
      });
    }

    $('global-shortcut-toggle').addEventListener('change', () => {
      const enabled = $('global-shortcut-toggle').checked;
      localStorage.setItem('globalShortcutEnabled', enabled);
      if (API && API.setGlobalShortcutEnabled) API.setGlobalShortcutEnabled(enabled);
    });

    $('disable-shake-toggle').checked = disableShake;
    $('disable-shake-toggle').addEventListener('change', () => {
      disableShake = $('disable-shake-toggle').checked;
      localStorage.setItem('disableShake', disableShake);
    });
    $('disable-call-toggle').checked = disableCall;
    $('disable-call-toggle').addEventListener('change', () => {
      disableCall = $('disable-call-toggle').checked;
      localStorage.setItem('disableCall', disableCall);
    });

    $('xxt-tab-shortcut-toggle').checked = localStorage.getItem('xxtTabShortcutEnabled') !== 'false';
    $('xxt-tab-shortcut-toggle').addEventListener('change', () => {
      var enabled = $('xxt-tab-shortcut-toggle').checked;
      localStorage.setItem('xxtTabShortcutEnabled', enabled);
    });

    $('chaoxing-skin-shortcut-toggle').checked = localStorage.getItem('chaoxingSkinShortcutEnabled') !== 'false';
    $('chaoxing-skin-shortcut-toggle').addEventListener('change', () => {
      var enabled = $('chaoxing-skin-shortcut-toggle').checked;
      localStorage.setItem('chaoxingSkinShortcutEnabled', enabled);
    });

    $('show-home-tab-toggle').checked = showHomeTab;
    $('show-home-tab-toggle').addEventListener('change', () => {
      showHomeTab = $('show-home-tab-toggle').checked;
      localStorage.setItem('showHomeTab', showHomeTab);
      applySidebarVisibility();
    });

    $('show-search-tab-toggle').checked = enableSearchTab;
    $('show-search-tab-toggle').addEventListener('change', () => {
      enableSearchTab = $('show-search-tab-toggle').checked;
      localStorage.setItem('showSearchTab', enableSearchTab);
      applySidebarVisibility();
    });

    $('show-games-tab-toggle').checked = showGamesTab;
    $('show-games-tab-toggle').addEventListener('change', () => {
      showGamesTab = $('show-games-tab-toggle').checked;
      localStorage.setItem('showGamesTab', showGamesTab);
      applySidebarVisibility();
    });

    $('show-minecraft-tab-toggle').checked = showMinecraftTab;
    $('show-minecraft-tab-toggle').addEventListener('change', () => {
      showMinecraftTab = $('show-minecraft-tab-toggle').checked;
      localStorage.setItem('showMinecraftTab', showMinecraftTab);
      applySidebarVisibility();
    });

    $('show-widgets-tab-toggle').checked = showWidgetsTab;
    $('show-widgets-tab-toggle').addEventListener('change', () => {
      showWidgetsTab = $('show-widgets-tab-toggle').checked;
      localStorage.setItem('showWidgetsTab', showWidgetsTab);
      applySidebarVisibility();
    });

    $('show-custom-home-tab-toggle').checked = showCustomHomeTab;
    $('show-custom-home-tab-toggle').addEventListener('change', () => {
      showCustomHomeTab = $('show-custom-home-tab-toggle').checked;
      localStorage.setItem('showCustomHomeTab', showCustomHomeTab);
      applySidebarVisibility();
    });

    $('show-vpn-tab-toggle').checked = showVpnTab;
    $('show-vpn-tab-toggle').addEventListener('change', () => {
      showVpnTab = $('show-vpn-tab-toggle').checked;
      localStorage.setItem('showVpnTab', showVpnTab);
      applySidebarVisibility();
    });

    $('show-appearance-tab-toggle').checked = showAppearanceTab;
    $('show-appearance-tab-toggle').addEventListener('change', () => {
      showAppearanceTab = $('show-appearance-tab-toggle').checked;
      localStorage.setItem('showAppearanceTab', showAppearanceTab);
      applySidebarVisibility();
    });

    $('show-browser-tab-toggle').checked = showBrowserTab;
    $('show-browser-tab-toggle').addEventListener('change', () => {
      showBrowserTab = $('show-browser-tab-toggle').checked;
      localStorage.setItem('showBrowserTab', showBrowserTab);
      applySidebarVisibility();
    });

    $('show-announcements-tab-toggle').checked = showAnnouncementsTab;
    $('show-announcements-tab-toggle').addEventListener('change', () => {
      showAnnouncementsTab = $('show-announcements-tab-toggle').checked;
      localStorage.setItem('showAnnouncementsTab', showAnnouncementsTab);
      applySidebarVisibility();
    });

    $('show-xxt-tab-toggle').checked = showXxtTab;
    $('show-xxt-tab-toggle').addEventListener('change', () => {
      showXxtTab = $('show-xxt-tab-toggle').checked;
      localStorage.setItem('showXxtTab', showXxtTab);
      applySidebarVisibility();
    });

    $('show-python-tab-toggle').checked = showPythonTab;
    $('show-python-tab-toggle').addEventListener('change', () => {
      showPythonTab = $('show-python-tab-toggle').checked;
      localStorage.setItem('showPythonTab', showPythonTab);
      applySidebarVisibility();
    });

    $('show-mmd-tab-toggle').checked = showMmdTab;
    $('show-mmd-tab-toggle').addEventListener('change', () => {
      showMmdTab = $('show-mmd-tab-toggle').checked;
      localStorage.setItem('showMmdTab', showMmdTab);
      applySidebarVisibility();
    });

    $('chaoxing-appearance-tab-toggle').checked = localStorage.getItem('chaoxingAppearanceTab') !== 'false';
    $('chaoxing-appearance-tab-toggle').addEventListener('change', () => {
      var enabled = $('chaoxing-appearance-tab-toggle').checked;
      localStorage.setItem('chaoxingAppearanceTab', enabled);
      var item = document.querySelector('#sidebar .cx-nav-item[data-key="appearance"]');
      if (item) item.style.display = enabled ? '' : 'none';
    });

    $('limit-min-size-toggle').checked = limitMinSize;
    if (!limitMinSize) {
      $('min-height-item').style.display = '';
      $('min-width-item').style.display = '';
      $('min-height-slider').value = _minHeight;
      $('min-width-slider').value = _minWidth;
      $('min-height-value').textContent = _minHeight;
      $('min-width-value').textContent = _minWidth;
    }
    $('limit-min-size-toggle').addEventListener('change', async function() {
      var checked = this.checked;
      if (!checked) {
        var ok = await showConfirm('注意', '窗口分辨率过小可能会导致显示错误等问题');
        if (!ok) {
          this.checked = true;
          return;
        }
      }
      limitMinSize = checked;
      localStorage.setItem('limitMinSize', checked);
      $('min-height-item').style.display = checked ? 'none' : '';
      $('min-width-item').style.display = checked ? 'none' : '';
      if (checked) {
        if (API && API.setMinSize) API.setMinSize(900, 620);
      } else {
        if (API && API.setMinSize) API.setMinSize(_minWidth, _minHeight);
      }
    });

    $('min-height-slider').addEventListener('input', function() {
      _minHeight = parseInt(this.value);
      $('min-height-value').textContent = _minHeight;
      localStorage.setItem('customMinHeight', _minHeight);
      if (!limitMinSize && API && API.setMinSize) API.setMinSize(_minWidth, _minHeight);
    });
    $('min-width-slider').addEventListener('input', function() {
      _minWidth = parseInt(this.value);
      $('min-width-value').textContent = _minWidth;
      localStorage.setItem('customMinWidth', _minWidth);
      if (!limitMinSize && API && API.setMinSize) API.setMinSize(_minWidth, _minHeight);
    });

    const shortcutInput = $('shortcut-input');
    const defaultShortcut = 'Ctrl+Alt+Shift+Z';
    shortcutInput.value = localStorage.getItem('globalShortcutKey') || defaultShortcut;

    shortcutInput.addEventListener('keydown', (e) => {
      e.preventDefault();
      const parts = [];
      if (e.ctrlKey) parts.push('Ctrl');
      if (e.altKey) parts.push('Alt');
      if (e.shiftKey) parts.push('Shift');
      if (e.metaKey) parts.push('Meta');
      const key = e.key;
      if (key === 'Control' || key === 'Alt' || key === 'Shift' || key === 'Meta') return;
      if (key.length === 1 || key.startsWith('F')) {
        parts.push(key.length === 1 ? key.toUpperCase() : key);
        shortcutInput.value = parts.join('+');
      }
    });
    shortcutInput.addEventListener('blur', () => {
      const val = shortcutInput.value.trim();
      if (!val) { shortcutInput.value = defaultShortcut; return; }
      localStorage.setItem('globalShortcutKey', val);
      if (API && API.setGlobalShortcutKey) API.setGlobalShortcutKey(val);
    });
    shortcutInput.addEventListener('focus', () => {
      shortcutInput.value = '';
    });

    function initShortcutSettersSync() {
      if (!API) return;
      // 先把本地保存过的自定义快捷键推送给主进程（迁移旧缓存数据）
      var keyPairs = [
        ['globalShortcutKey', 'globalShortcutEnabled', 'setGlobalShortcutKey', 'setGlobalShortcutEnabled'],
        ['alwaysOnTopShortcutKey', 'alwaysOnTopShortcutEnabled', 'setAlwaysOnTopShortcutKey', 'setAlwaysOnTopShortcutEnabled'],
        ['devPanelShortcutKey', 'devPanelShortcutEnabled', 'setDevPanelShortcutKey', 'setDevPanelShortcutEnabled'],
        ['extShortcutKey', 'extShortcutEnabled', 'setExtShortcutKey', 'setExtShortcutEnabled'],
        ['browserHideShortcutKey', 'browserHideShortcutEnabled', 'setBrowserHideShortcutKey', 'setBrowserHideShortcutEnabled']
      ];
      keyPairs.forEach(function (it) {
        try {
          var kv = localStorage.getItem(it[0]);
          if (kv && API[it[2]]) API[it[2]](kv);
          var ev = localStorage.getItem(it[1]);
          if (ev !== null && API[it[3]]) API[it[3]](ev !== 'false');
        } catch (e) {}
      });
      [['xxtTabShortcutEnabled', 'setXxtTabShortcutEnabled'],
       ['chaoxingSkinShortcutEnabled', 'setChaoxingSkinShortcutEnabled'],
       ['opacityShortcutEnabled', 'setOpacityShortcutEnabled'],
       ['darkModeShortcutEnabled', 'setDarkModeShortcutEnabled']].forEach(function (it) {
        try {
          var v = localStorage.getItem(it[0]);
          if (v !== null && API[it[1]]) API[it[1]](v !== 'false');
        } catch (e) {}
      });
      // 再读取主进程持久化的配置回填界面与本地缓存（以主进程文件为准）
      if (API.getShortcutsConfig) {
        setTimeout(function () {
          API.getShortcutsConfig().then(function (c) {
            if (!c) return;
            function fill(inputId, chkId, keyName, enName, kv, ev) {
              var inp = $(inputId);
              if (inp && kv) { inp.value = kv; try { localStorage.setItem(keyName, kv); } catch (e) {} }
              var chk = $(chkId);
              if (chk && typeof ev === 'boolean') { chk.checked = ev; try { localStorage.setItem(enName, ev ? 'true' : 'false'); } catch (e) {} }
            }
            fill('shortcut-input', 'global-shortcut-toggle', 'globalShortcutKey', 'globalShortcutEnabled', c.globalKey, c.globalEnabled);
            fill('always-on-top-shortcut-input', 'always-on-top-shortcut-toggle', 'alwaysOnTopShortcutKey', 'alwaysOnTopShortcutEnabled', c.alwaysOnTopKey, c.alwaysOnTopEnabled);
            fill('dev-panel-shortcut-input', 'dev-panel-shortcut-toggle', 'devPanelShortcutKey', 'devPanelShortcutEnabled', c.devPanelKey, c.devPanelEnabled);
            fill('ext-shortcut-input', 'ext-shortcut-toggle', 'extShortcutKey', 'extShortcutEnabled', c.extKey, c.extEnabled);
            fill('browser-hide-shortcut-input', 'browser-hide-shortcut-toggle', 'browserHideShortcutKey', 'browserHideShortcutEnabled', c.browserHideKey, c.browserHideEnabled);
          }).catch(function () {});
        }, 120);
      }
    }
    initShortcutSettersSync();

    $('learning-toggle').addEventListener('click', () => {
      const card = $('learning-info');
      const hidden = card.classList.toggle('info-hidden');
      const btn = $('learning-toggle');
      btn.title = hidden ? '显示敏感信息' : '隐藏敏感信息';
      btn.querySelector('i').className = hidden ? 'fa-solid fa-eye' : 'fa-solid fa-eye-slash';
      const textSpan = btn.querySelector('#learning-toggle-text');
      if (textSpan) textSpan.textContent = hidden ? '显示' : '隐藏';
      toggleLearningSensitive(hidden);
    });

    $('check-update-btn').addEventListener('click', () => checkForUpdate(false));
    $('check-beta-update-btn').addEventListener('click', () => checkForBetaUpdate());
    
    var betaToggle = $('beta-update-toggle');
    if (betaToggle) {
      betaToggle.checked = betaUpdateEnabled;
      betaToggle.addEventListener('change', function() {
        betaUpdateEnabled = this.checked;
        localStorage.setItem('betaUpdateEnabled', betaUpdateEnabled);
      });
    }

    $('search-btn').addEventListener('click', searchHomework);
    $('search-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') searchHomework();
    });

    $('clear-downloads').addEventListener('click', () => {
      downloadHistory = downloadHistory.filter(item => item.category === 'update');
      localStorage.setItem('downloadHistory', JSON.stringify(downloadHistory));
      renderDownloadList();
      showToast('已清空', '下载记录已清除', 'info');
    });

    apiFetchSilent = true;
    loadHomeData();
    loadWeather();

    if (token) {
      loadUserInfo();
    } else {
      showLoginModal();
      if (shouldShowFirstGuide()) {
        showFirstGuide();
      }
    }
    setTimeout(function() { apiFetchSilent = false; }, 5000);

    renderDownloadList();
    renderAppearancePage();
    if (!window.__dlExistPoll) {
      window.__dlExistPoll = setInterval(function () {
        if (currentPage !== 'downloads') return;
        var _items = downloadHistory.filter(function(item) { return item.category !== 'update'; });
        if (_items.length) requestDownloadFileChecks(_items);
      }, 4000);
    }

    if (document.documentElement.classList.contains('chaoxing-skin')) {
      window.initChaoxingSkinDOM && window.initChaoxingSkinDOM();
    }
  }

  // ==================== 浏览器 ====================
  let browserTabs = JSON.parse(localStorage.getItem('browserTabs') || '[]');
  // Clean up stale about:blank URLs and backticks from previous sessions
  browserTabs = browserTabs.map(t => ({ ...t, url: (t.url && t.url !== 'about:blank') ? t.url.replaceAll('\x60', '') : '' }));
  let activeTabId = null;
  let browserHistory = JSON.parse(localStorage.getItem('browserHistory') || '[]');
  let browserHomeHidden = JSON.parse(localStorage.getItem('browserHomeHidden') || '[]');
  if (!Array.isArray(browserHomeHidden)) browserHomeHidden = [];
  let browserHomeCustom = JSON.parse(localStorage.getItem('browserHomeCustom') || '[]');
  if (!Array.isArray(browserHomeCustom)) browserHomeCustom = [];

  let xxtTabs = [];
  let xxtActiveTabId = null;

  const XxtUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) cxstudy/1.4.5 Chrome/150.0.7871.224 Electron/43.4.0 Safari/537.36 osVersion_10.0.26300 osArch_0 (schild:7204d6e5f16219ffd702bf20b1ac393a) (device:x64) Language/zh_CN com.chaoxing.cxstudy/ChaoXingStudy_1000371_1.4.5_windows_pc_202611041930_258 (@Kalimdor)_441cf2e6072446a690668944fdd0a90e668c6c307f2c0605af5278a91e35b771';
  let xxtPreloadPath = '';
  API.getXxtPreloadPath().then(function(p) { xxtPreloadPath = p; console.log('[XXT] preload path:', p); });
  let webviewPreloadPath = '';
  if (API.getWebviewPreloadPath) API.getWebviewPreloadPath().then(function(p) { webviewPreloadPath = p; console.log('[Browser] preload path:', p); });

  // 环信 IM SDK
  var WebIM = null;
  var easemobConn = null;
  var easemobReady = false;
  var easemobUserId = '';
  var easemobToken = '';
  var easemobConversations = [];
  var easemobContacts = [];
  var easemobActiveConvId = null;
  var easemobNicknameMap = {};
  try { easemobNicknameMap = JSON.parse(localStorage.getItem('easemobNicknameMap') || '{}'); } catch(e) {}
  var easemobChatStarted = false;
  var easemobMessages = (function() {
    try {
      var saved = localStorage.getItem('easemobMessages');
      if (saved) { var parsed = JSON.parse(saved); console.log('[Easemob] 从 localStorage 加载了历史消息, 会话数:', Object.keys(parsed).length); return parsed; }
    } catch(e) { console.error('[Easemob] 加载历史消息失败:', e); }
    return {};
  })();

  function saveEasemobMessages() {
    try {
      localStorage.setItem('easemobMessages', JSON.stringify(easemobMessages));
    } catch(e) { console.error('[Easemob] 保存历史消息失败:', e); }
  }
  var EASEMOB_APP_KEY = 'cx-dev#cxstudy';

  function initEasemobSDK() {
    try {
      var sdk = window.websdk;
      if (!sdk) { console.error('[Easemob] SDK 未加载，window.websdk 为 undefined'); return false; }
      console.log('[Easemob] SDK keys:', Object.keys(sdk));
      if (sdk.default) { console.log('[Easemob] SDK.default keys:', Object.keys(sdk.default)); sdk = sdk.default; }
      WebIM = sdk;
      if (!WebIM || !WebIM.connection) throw new Error('SDK 缺少 connection，keys=' + Object.keys(WebIM || {}).join(','));
      console.log('[Easemob] SDK 加载成功');
    } catch (e) { console.error('[Easemob] SDK 加载失败:', e); return false; }
    return true;
  }

  function easemobConnect(userId, tokenOrPwd, isPassword) {
    return new Promise(function(resolve, reject) {
      if (!WebIM && !initEasemobSDK()) { reject(new Error('SDK 加载失败')); return; }
      console.log('[Easemob] 尝试连接，appKey:', EASEMOB_APP_KEY, 'user:', userId, isPassword ? '(密码方式)' : '(token方式)');
      if (easemobConn && easemobConn.isOpened && easemobConn.isOpened()) {
        easemobConn.close();
        easemobConn = null;
      }
      easemobConn = new WebIM.connection({
        appKey: EASEMOB_APP_KEY,
        isMultiLoginSessions: true,
        https: true
      });
      easemobConn.addEventHandler('EASEMOB_EVENTS', {
        onConnected: function() {
          console.log('[Easemob] 连接成功');
          easemobReady = true;
          if (xxtMyPuid) registerXxtClientInfo();
          if (isPassword && easemobConn && easemobConn.context && easemobConn.context.accessToken) {
            easemobToken = easemobConn.context.accessToken;
          }
          console.log('[Easemob] 已存储 userId=' + easemobUserId + ', token长度=' + (easemobToken ? easemobToken.length : 0));
          resolve(easemobConn);
        },
        onDisconnected: function() { console.log('[Easemob] 断开连接'); easemobReady = false; },
        onError: function(err) { console.error('[Easemob] 错误:', err); },
        onTokenExpired: function() { console.log('[Easemob] Token 过期'); easemobReady = false; },
        onContactInvited: function(msg) {
          console.log('[Easemob] 收到好友请求:', JSON.stringify(msg));
          var fromName = easemobNicknameMap[msg.from] || msg.from;
          showToast('好友请求', fromName + ' 关注了你', 'info', 4000);
          // 自动同意
          easemobConn.acceptContactInvite(msg.from).then(function() {
            console.log('[Easemob] 已自动同意好友请求:', msg.from);
          }).catch(function(err) {
            console.error('[Easemob] 同意好友请求失败:', err);
          });
        },
        onContactAdded: function(msg) {
          console.log('[Easemob] 好友添加成功:', JSON.stringify(msg));
          var fromName = easemobNicknameMap[msg.from] || msg.from;
          showToast('好友已添加', fromName + ' 已成为好友', 'success', 3000);
        },
        onContactAgreed: function(msg) {
          console.log('[Easemob] 好友请求被同意:', JSON.stringify(msg));
          var fromName = easemobNicknameMap[msg.from] || msg.from;
          showToast('好友已同意', fromName + ' 同意了你的好友请求', 'success', 3000);
        },
        onContactRefuse: function(msg) {
          console.log('[Easemob] 好友请求被拒绝:', JSON.stringify(msg));
          var fromName = easemobNicknameMap[msg.from] || msg.from;
          showToast('好友请求', fromName + ' 拒绝了你的好友请求', 'info', 3000);
        },
        onTextMessage: function(msg) {
          console.log('[Easemob] 收到文本消息, keys:', Object.keys(msg).join(','), 'chatType:', msg.chatType);
          // 群聊用 msg.to（群ID），单聊用 msg.from（对方ID）
          var convId = (msg.chatType === 'groupChat') ? msg.to : msg.from;
          if (convId && convId.indexOf('@easemob.com') < 0) {
            convId = 'cx-dev#cxstudy_' + convId + '@easemob.com';
          }
          console.log('[Easemob] 消息体:', JSON.stringify(msg).substring(0, 500), ', convId=' + convId);
          xxtChatForwardIncoming(msg);
          // RTC 来电检测
          if (msg.ext && msg.ext.msgType === 'rtcCallWithAgora' && msg.ext.action === 'invite') {
            console.log('[Easemob] 收到RTC来电(完整):', JSON.stringify(msg));
            console.log('[Easemob] 收到RTC来电 ext:', JSON.stringify(msg.ext).substring(0, 500));
            if (disableCall) { console.log('[Easemob] 已禁用通话来电，忽略'); return; }
            var callerName = (msg.ext.em_apns_ext && msg.ext.em_apns_ext.em_push_title) || easemobNicknameMap[msg.from] || msg.from;
            // 从 channelName 中提取对方 PUID
            if (msg.ext.channelName) {
              var chParts = msg.ext.channelName.split('_');
              if (chParts.length === 2 && chParts[1] === xxtMyPuid) {
                easemobPuidMap[msg.from] = chParts[0];
                try { localStorage.setItem('easemobPuidMap', JSON.stringify(easemobPuidMap)); } catch(e) {}
                console.log('[Easemob] 从channelName提取PUID: ' + msg.from + ' -> ' + chParts[0]);
              }
            }
            if (!easemobMessages[convId]) easemobMessages[convId] = [];
            easemobMessages[convId].push({
              id: 'sys_call_' + (msg.ext.callId || msg.id),
              from: 'system',
              msg: '来自' + callerName + '的语音聊天邀请',
              time: msg.time || Date.now(),
              sent: null,
              system: true
            });
            saveEasemobMessages();
            if (convId === easemobActiveConvId) renderEasemobMessages(convId);
            loadEasemobConversations();
            handleIncomingRtcInvite(msg.from, msg.ext, callerName);
            return;
          }
          // 更新会话昵称 & 持久化昵称映射 / PUID映射
          if (msg.ext && msg.ext.em_apns_ext && msg.ext.em_apns_ext.em_push_title) {
            var pushTitle = msg.ext.em_apns_ext.em_push_title;
            var rawUid = msg.from.replace(/@easemob\.com$/, '');
            easemobNicknameMap[rawUid] = pushTitle;
            try { localStorage.setItem('easemobNicknameMap', JSON.stringify(easemobNicknameMap)); } catch(e) {}
            for (var ni = 0; ni < easemobConversations.length; ni++) {
              if (easemobConversations[ni].conversationId === convId) {
                easemobConversations[ni].nickname = pushTitle;
                break;
              }
            }
          }
          if (msg.ext && msg.ext.fromPuid) {
            var rawUid2 = msg.from.replace(/@easemob\.com$/, '');
            easemobPuidMap[rawUid2] = msg.ext.fromPuid;
            try { localStorage.setItem('easemobPuidMap', JSON.stringify(easemobPuidMap)); } catch(e) {}
          }
          // 窗口抖动
          if (msg.ext && msg.ext.windowShake) {
            console.log('[Easemob] 收到窗口抖动, from:', msg.from);
            if (disableShake) { console.log('[Easemob] 已禁用抖动窗口，忽略'); return; }
            var shakeSenderName = (msg.ext && msg.ext.em_apns_ext && msg.ext.em_apns_ext.em_push_title) || easemobNicknameMap[msg.from] || msg.from;
            if (!easemobMessages[convId]) easemobMessages[convId] = [];
            easemobMessages[convId].push({
              id: 'sys_shake_' + (msg.id || Date.now()),
              from: 'system',
              msg: shakeSenderName + '抖了抖你',
              time: msg.time || Date.now(),
              sent: null,
              system: true
            });
            saveEasemobMessages();
            if (convId === easemobActiveConvId) renderEasemobMessages(convId);
            loadEasemobConversations();
            if (typeof API !== 'undefined' && API.shakeWindow) {
              API.shakeWindow();
            }
            switchPage('xxt');
            $('xxt-webview-container').style.display = 'none';
            $('xxt-chat-panel').style.display = '';
            easemobActiveConvId = convId;
            renderEasemobConversations();
            renderEasemobMessages(convId);
            $('xxt-chat-placeholder').style.display = 'none';
            $('xxt-chat-messages').style.display = '';
            $('xxt-chat-input-area').style.display = '';
            return;
          }
          if (!easemobMessages[convId]) easemobMessages[convId] = [];
          easemobMessages[convId].push({
            id: msg.id,
            from: msg.from,
            fromName: (msg.ext && msg.ext.em_apns_ext && msg.ext.em_apns_ext.em_push_title) || '',
            msg: msg.msg || msg.data || msg.payload || msg.body || JSON.stringify(msg),
            time: msg.time || msg.timestamp || Date.now(),
            sent: false
          });
          saveEasemobMessages();
          if (convId === easemobActiveConvId) renderEasemobMessages(convId);
          loadEasemobConversations();
        },
        onImageMessage: function(msg) {
          console.log('[Easemob] 收到图片消息:', msg, 'chatType:', msg.chatType);
          xxtChatForwardIncoming(msg);
          var convId = (msg.chatType === 'groupChat') ? msg.to : msg.from;
          if (convId && convId.indexOf('@easemob.com') < 0) {
            convId = 'cx-dev#cxstudy_' + convId + '@easemob.com';
          }
          if (!easemobMessages[convId]) easemobMessages[convId] = [];
          easemobMessages[convId].push({ id: msg.id, from: msg.from, msg: '[图片]', time: msg.time || msg.timestamp || Date.now(), sent: false, url: msg.url || msg.uri });
          saveEasemobMessages();
          if (convId === easemobActiveConvId) renderEasemobMessages(convId);
          loadEasemobConversations();
        },
        onCmdMessage: function(msg) {
          console.log('[Easemob] 收到CMD消息:', JSON.stringify(msg).substring(0, 300));
          // 学习通官方通话信令（msgType: rtcCallWithAgora）
          if (msg && msg.ext && msg.ext.msgType === 'rtcCallWithAgora') {
            var ext = msg.ext;
            // 对方响铃：回 confirmRing
            if (ext.action === 'alert' && pendingOutgoingCall && ext.callId === pendingOutgoingCall.callId) {
              pendingOutgoingCall.calleeDevId = ext.calleeDevId || '';
              sendEasemobCallAction('confirmRing', pendingOutgoingCall, {
                callerDevId: pendingOutgoingCall.callerDevId,
                calleeDevId: pendingOutgoingCall.calleeDevId,
                status: 1
              });
              console.log('[Easemob] 对方已响铃, 回 confirmRing');
              return;
            }
            // 对方接听/拒绝：accept 时回 confirmCallee 并取动态 token 入会
            if (ext.action === 'answerCall' && pendingOutgoingCall && ext.callId === pendingOutgoingCall.callId) {
              var outgoing = pendingOutgoingCall;
              var toName = outgoing.toName || outgoing.toUserId || '对方';
              if (ext.result === 'accept') {
                sendEasemobCallAction('confirmCallee', outgoing, {
                  callerDevId: outgoing.callerDevId,
                  calleeDevId: ext.calleeDevId || ''
                });
                currentCallInfo = {
                  callerId: outgoing.toUserId,
                  toUserId: outgoing.toUserId,
                  callId: ext.callId,
                  callerDevId: outgoing.callerDevId,
                  calleeDevId: ext.calleeDevId || '',
                  channelName: outgoing.channelName || ''
                };
                applyRtcToken(outgoing.channelName).then(function(rtc) {
                  if (typeof API !== 'undefined' && API.showCallWindow) {
                    API.showCallWindow({
                      callerName: toName,
                      callerId: outgoing.toUserId,
                      callId: ext.callId,
                      channelName: outgoing.channelName || '',
                      localUid: xxtMyPuid,
                      isOutgoing: true,
                      agoraToken: rtc.token,
                      agoraAppId: rtc.appId
                    });
                  }
                  if (pendingOutgoingCall === outgoing) pendingOutgoingCall = null;
                }).catch(function(err) {
                  console.error('[Easemob] 主叫获取RTC Token失败:', err);
                  showToast('通话连接失败', err.message || '无法获取通话令牌', 'error', 3000);
                  sendEasemobCallAction('cancelCall', outgoing);
                  if (pendingOutgoingCall === outgoing) pendingOutgoingCall = null;
                });
              } else {
                showToast('通话结束', toName + (ext.result === 'busy' ? '正忙' : '已拒绝通话'), 'info', 3000);
                if (outgoing.cancelTimer) { clearTimeout(outgoing.cancelTimer); }
                pendingOutgoingCall = null;
              }
              return;
            }
            // 取消通话
            if (ext.action === 'cancelCall') {
              if (pendingOutgoingCall && ext.callId === pendingOutgoingCall.callId) {
                var toName2 = pendingOutgoingCall.toName || pendingOutgoingCall.toUserId || '对方';
                showToast('通话结束', toName2 + '已取消通话', 'info', 3000);
                if (pendingOutgoingCall.cancelTimer) { clearTimeout(pendingOutgoingCall.cancelTimer); }
                pendingOutgoingCall = null;
                return;
              }
              console.log('[Easemob] 对方取消通话, 关闭通话窗口');
              if (typeof API !== 'undefined' && API.closeCallWindow) {
                API.closeCallWindow();
              }
              return;
            }
            // 对方挂断
            if (ext.action === 'endCall') {
              console.log('[Easemob] 对方挂断通话, 关闭通话窗口');
              showToast('通话结束', '对方已挂断', 'info', 2000);
              if (typeof API !== 'undefined' && API.closeCallWindow) API.closeCallWindow();
              return;
            }
            // 收到 CMD 类型来电邀请
            if (msg.action === 'rtcCall' && ext.action === 'invite') {
              console.log('[Easemob] 收到CMD通话邀请:', JSON.stringify(ext).substring(0, 300));
              if (disableCall) { console.log('[Easemob] 已禁用通话来电，忽略'); return; }
              var cmdCallerName = (ext.em_apns_ext && ext.em_apns_ext.em_push_title) || easemobNicknameMap[msg.from] || msg.from;
              handleIncomingRtcInvite(msg.from, ext, cmdCallerName);
              return;
            }
            // confirmRing / confirmCallee 为链路确认回执，无需处理
            return;
          }
          // 窗口抖动
          if (msg.ext && msg.ext.action === 'shake') {
            console.log('[Easemob] 收到窗口抖动, from:', msg.from);
            var cmdShakeSenderName = (msg.ext && msg.ext.em_apns_ext && msg.ext.em_apns_ext.em_push_title) || easemobNicknameMap[msg.from] || msg.from;
            var cmdShakeConvId = (msg.from && msg.from.indexOf('@easemob.com') >= 0) ? msg.from : ('cx-dev#cxstudy_' + msg.from + '@easemob.com');
            if (!easemobMessages[cmdShakeConvId]) easemobMessages[cmdShakeConvId] = [];
            easemobMessages[cmdShakeConvId].push({
              id: 'sys_shake_' + (msg.id || Date.now()),
              from: 'system',
              msg: cmdShakeSenderName + '抖了抖你',
              time: Date.now(),
              sent: null,
              system: true
            });
            saveEasemobMessages();
            if (typeof API !== 'undefined' && API.shakeWindow) {
              API.shakeWindow();
            }
            switchPage('xxt');
            $('xxt-webview-container').style.display = 'none';
            $('xxt-chat-panel').style.display = '';
            easemobActiveConvId = cmdShakeConvId;
            renderEasemobConversations();
            renderEasemobMessages(cmdShakeConvId);
            $('xxt-chat-placeholder').style.display = 'none';
            $('xxt-chat-messages').style.display = '';
            $('xxt-chat-input-area').style.display = '';
            return;
          }
        }
      });
      var openParams = { user: userId };
      if (isPassword) {
        openParams.pwd = tokenOrPwd;
      } else {
        openParams.accessToken = tokenOrPwd;
      }
      easemobUserId = userId;
      if (!isPassword) { easemobToken = tokenOrPwd; }
      openParams.success = function() { console.log('[Easemob] open success'); };
      openParams.error = function(err) { console.error('[Easemob] open error:', err); reject(err); };
      easemobConn.open(openParams);
    });
  }

  function loadEasemobConversations() {
    if (!easemobConn || !easemobReady) return;
    easemobConn.getConversationlist().then(function(res) {
      var resStr = JSON.stringify(res);
      console.log('[Easemob] getConversationlist 原始响应(前2000):', resStr.substring(0, 2000));
      if (resStr.length > 2000) console.log('[Easemob] 原始响应(后500):', resStr.substring(resStr.length - 500));
      var raw = null;
      if (res && res.data && Array.isArray(res.data.channel_infos)) raw = res.data.channel_infos;
      else if (res && res.data && Array.isArray(res.data)) raw = res.data;
      else if (res && Array.isArray(res.channel_infos)) raw = res.channel_infos;
      else if (res && typeof res === 'object') {
        var keys = Object.keys(res);
        console.log('[Easemob] 顶层keys:', keys.join(','));
        for (var i = 0; i < keys.length; i++) {
          var v = res[keys[i]];
          if (Array.isArray(v)) { raw = v; break; }
          if (v && typeof v === 'object' && !Array.isArray(v)) {
            for (var j = 0; j < Object.keys(v).length; j++) {
              var sk = Object.keys(v)[j];
              if (Array.isArray(v[sk])) { raw = v[sk]; break; }
            }
            if (raw) break;
          }
        }
      }
      if (!raw) raw = [];
      var seenConvIds = {};
      easemobConversations = [];
      raw.forEach(function(c) {
        var lastMsg = c.lastMessage || {};
        var lastMsgExt = lastMsg.ext || {};
        var convExt = c.ext || {};
        var myId = (easemobConn && easemobConn.context && easemobConn.context.userId) || '';
        var lastMsgFromMe = (lastMsg.from === myId);
        var nickname = '';
        if (lastMsg.chatType !== 'groupChat') {
          // 单聊：只从对方发的消息中提取昵称
          if (!lastMsgFromMe) {
            nickname = (lastMsgExt.em_apns_ext && lastMsgExt.em_apns_ext.em_push_title) || '';
          }
          if (!nickname) nickname = (convExt.em_apns_ext && convExt.em_apns_ext.em_push_title) || '';
          if (!nickname) { var chId = c.channel_id || ''; var m2 = chId.match(/cx-dev#cxstudy_([^@]+)/); if (m2) { var rawUid = m2[1]; nickname = easemobNicknameMap[rawUid] || rawUid; } }
        } else {
          nickname = (convExt.em_apns_ext && convExt.em_apns_ext.em_push_title) || (lastMsgExt.em_apns_ext && lastMsgExt.em_apns_ext.em_push_title) || '';
        }
        var courseName = (lastMsgExt.classInfo && lastMsgExt.classInfo.coursename) || (convExt.classInfo && convExt.classInfo.coursename) || '';
        var isGroup = (lastMsg.chatType === 'groupChat');
        var rawId = c.channel_id || c.conversationId || c.to || '';
        var normalizedId = rawId.replace(/^(cx-dev#cxstudy_)+/, 'cx-dev#cxstudy_');
        var existing = seenConvIds[normalizedId];
        if (existing) {
          if ((c.unread_num || 0) > existing.unreadCount) {
            existing.unreadCount = c.unread_num || 0;
            existing.lastMessage = lastMsg.msg || lastMsg.data || '';
            if (!lastMsgFromMe && nickname) existing.nickname = nickname;
            existing.ext = lastMsgExt;
          }
          return;
        }
        if (!lastMsgFromMe && lastMsgExt.fromPuid && lastMsgExt.fromPuid !== xxtMyPuid) {
          var rawUidPuid = (c.channel_id || '').replace(/^(cx-dev#cxstudy_)+/, '').replace(/@easemob\.com$/, '');
          if (rawUidPuid && !easemobPuidMap[rawUidPuid]) {
            easemobPuidMap[rawUidPuid] = lastMsgExt.fromPuid;
            try { localStorage.setItem('easemobPuidMap', JSON.stringify(easemobPuidMap)); } catch(e) {}
            console.log('[Easemob] 从会话提取PUID: ' + rawUidPuid + ' -> ' + lastMsgExt.fromPuid);
          }
        }
        var conv = {
          conversationId: normalizedId,
          lastMessage: lastMsg.msg || lastMsg.data || '',
          unreadCount: c.unread_num || c.unreadCount || 0,
          nickname: nickname,
          courseName: courseName,
          isGroup: isGroup,
          ext: lastMsgExt
        };
        seenConvIds[normalizedId] = conv;
        easemobConversations.push(conv);
      });
      if (easemobActiveConvId) {
        for (var i = 0; i < easemobConversations.length; i++) {
          if (easemobConversations[i].conversationId === easemobActiveConvId) {
            easemobConversations[i].unreadCount = 0;
            break;
          }
        }
      }
      console.log('[Easemob] 会话列表:', easemobConversations.length, '个');
      if (easemobConversations.length > 0) {
        console.log('[Easemob] 首条会话:', JSON.stringify(easemobConversations[0]).substring(0, 300));
      }
      renderEasemobConversations();
    }).catch(function(err) { console.error('[Easemob] 获取会话列表失败:', err); });
  }

  function loadEasemobContacts() {
    console.log('[Easemob] loadEasemobContacts: userId=' + easemobUserId + ', token=' + (easemobToken ? '有(' + easemobToken.length + ')' : '无'));
    if (!easemobUserId || !easemobToken) {
      showToast('提示', '请先连接消息服务', 'warning', 2000);
      return;
    }
    var apiUrl = 'https://a1-vip6.easemob.com/cx-dev/cxstudy/users/' + easemobUserId + '/contacts/users';
    console.log('[Easemob] 请求好友列表:', apiUrl);
    fetch(apiUrl, {
      headers: {
        'Authorization': 'Bearer ' + easemobToken,
        'Accept': 'application/json'
      }
    }).then(function(res) {
      return res.json();
    }).then(function(data) {
      console.log('[Easemob] 好友列表响应:', JSON.stringify(data).substring(0, 1000));
      var users = [];
      if (data && data.data && Array.isArray(data.data)) {
        users = data.data;
      } else if (Array.isArray(data)) {
        users = data;
      } else if (data && data.entities && Array.isArray(data.entities)) {
        users = data.entities;
      }
      easemobContacts = users.map(function(u) {
        var userId = (typeof u === 'string') ? u : (u.username || u.userId || u.uid || '');
        return { userId: userId, remark: '' };
      });
      console.log('[Easemob] 好友数量:', easemobContacts.length);
      if (easemobContacts.length > 0) {
        renderEasemobContacts();
      } else {
        showToast('好友列表', '没有好友(可能是无法拉取学习通服务器好友列表)\n可以让对方在官方学习通给你发一条消息创建', 'info', 2000);
      }
    }).catch(function(err) {
      console.error('[Easemob] 获取好友列表失败:', err);
      showToast('获取失败', '无法获取好友列表: ' + (err.message || '网络错误'), 'error', 3000);
    });
  }

  function renderEasemobContacts() {
    var list = $('xxt-chat-conv-list');
    if (!list) return;
    if (easemobContacts.length === 0) {
      showToast('好友列表', '没有好友(可能是无法拉取学习通服务器好友列表)\n可以让对方在官方学习通给你发一条消息创建', 'info', 2000);
      return;
    }
    list.innerHTML = '<div style="padding:8px 16px;font-size:12px;color:var(--text-secondary);border-bottom:1px solid var(--border);">好友 (' + easemobContacts.length + ')</div>'
      + easemobContacts.map(function(c) {
          var name = c.remark || c.userId || '';
          return '<div class="chat-conv-item" data-conv-id="' + (c.userId || '') + '" data-is-contact="1">'
            + '<div class="chat-conv-avatar">' + (name.charAt(0) || '?') + '</div>'
            + '<div class="chat-conv-info"><div class="chat-conv-name">' + name + '</div><div class="chat-conv-lastmsg">ID: ' + (c.userId || '') + '</div></div>'
            + '</div>';
        }).join('');
    list.querySelectorAll('.chat-conv-item').forEach(function(item) {
      item.onclick = function() {
        var convId = item.dataset.convId;
        if (convId && convId.indexOf('@easemob.com') < 0) {
          convId = 'cx-dev#cxstudy_' + convId + '@easemob.com';
        }
        easemobActiveConvId = convId;
        for (var i = 0; i < easemobConversations.length; i++) {
          if (easemobConversations[i].conversationId === convId) {
            easemobConversations[i].unreadCount = 0;
            break;
          }
        }
        renderEasemobConversations();
        $('xxt-chat-placeholder').style.display = 'none';
        $('xxt-chat-messages').style.display = '';
        $('xxt-chat-input-area').style.display = '';
        renderEasemobMessages(convId);
        loadEasemobHistory(convId);
      };
    });
  }

  function addEasemobContact() {
    if (!easemobConn || !easemobReady) {
      showToast('提示', '请先连接消息服务', 'warning', 2000);
      return;
    }
    var input = $('xxt-chat-search');
    var userId = input ? input.value.trim() : '';
    if (!userId) {
      showToast('提示', '请输入学习通号', 'warning', 2000);
      return;
    }
    easemobConn.addContact(userId, '我是' + (xxtMyName || '用户')).then(function() {
      console.log('[Easemob] 好友请求发送成功:', userId);
      showToast('已发送', '已向 ' + userId + ' 发送好友请求', 'success', 2000);
      input.value = '';
    }).catch(function(err) {
      console.error('[Easemob] 好友请求发送失败:', err);
      showToast('发送失败', '好友请求发送失败: ' + (err.message || '未知错误'), 'error', 3000);
    });
  }

  function loadEasemobHistory(convId) {
    if (!easemobConn || !easemobReady) return;
    // 从会话列表中查找，判断是群聊还是单聊
    var conv = null;
    for (var i = 0; i < easemobConversations.length; i++) {
      if (easemobConversations[i].conversationId === convId) { conv = easemobConversations[i]; break; }
    }
    var isGroupConv = conv && conv.isGroup;
    var chatType = isGroupConv ? 'groupChat' : 'singleChat';
    console.log('[Easemob] 请求历史消息, convId=' + convId + ', chatType=' + chatType);
    easemobConn.getHistoryMessages({
      targetId: convId,
      chatType: chatType,
      pageSize: 50,
      cursor: ''
    }).then(function(res) {
      var resStr = JSON.stringify(res);
      console.log('[Easemob] 历史消息原始响应(前1000):', resStr.substring(0, 1000));
      if (resStr.length > 1000) console.log('[Easemob] 历史消息原始响应(后500):', resStr.substring(resStr.length - 500));
      var msgs = null;
      if (res && res.data && Array.isArray(res.data.messages)) msgs = res.data.messages;
      else if (res && res.data && Array.isArray(res.data.msgs)) msgs = res.data.msgs;
      else if (res && Array.isArray(res.data)) msgs = res.data;
      else if (res && Array.isArray(res.messages)) msgs = res.messages;
      else if (res && Array.isArray(res.msgs)) msgs = res.msgs;
      else if (res && typeof res === 'object') {
        var keys = Object.keys(res);
        console.log('[Easemob] 响应顶层keys:', keys.join(','));
        for (var i = 0; i < keys.length; i++) {
          var v = res[keys[i]];
          if (Array.isArray(v)) { msgs = v; console.log('[Easemob] 从顶层key "' + keys[i] + '" 找到数组, 长度=' + v.length); break; }
          if (v && typeof v === 'object' && !Array.isArray(v)) {
            var subKeys = Object.keys(v);
            console.log('[Easemob] 子对象 "' + keys[i] + '" keys:', subKeys.join(','));
            for (var j = 0; j < subKeys.length; j++) {
              if (Array.isArray(v[subKeys[j]])) { msgs = v[subKeys[j]]; console.log('[Easemob] 从 "' + keys[i] + '.' + subKeys[j] + '" 找到数组, 长度=' + msgs.length); break; }
            }
            if (msgs) break;
          }
        }
      }
      if (!msgs) msgs = [];
      console.log('[Easemob] 解析到消息:', msgs.length, '条');
      if (msgs.length > 0) {
        console.log('[Easemob] 首条消息示例:', JSON.stringify(msgs[0]).substring(0, 300));
      }
      var myId = (easemobConn && easemobConn.context && easemobConn.context.userId) || '';
      var histMsgs = msgs.map(function(m) {
        var msgFrom = m.from || m.sender || '';
        return {
          id: m.id || m.mid || m.msgId || '',
          from: msgFrom,
          msg: m.msg || m.data || m.payload || m.body || m.text || '',
          time: m.time || m.timestamp || m.sendTime || Date.now(),
          sent: msgFrom === myId
        };
      }).reverse();
      var existing = easemobMessages[convId] || [];
      var existingIds = {};
      existing.forEach(function(m) { if (m.id) existingIds[m.id] = true; });
      histMsgs.forEach(function(m) { if (m.id && !existingIds[m.id]) existing.push(m); });
      easemobMessages[convId] = existing;
      saveEasemobMessages();
      renderEasemobMessages(convId);
    }).catch(function(err) {
      console.error('[Easemob] 获取历史消息失败:', err);
      console.error('[Easemob] 错误详情:', err.type, err.message, err.data);
    });
  }

  function md5(str) {
    var r = function(n,c){return (n<<c)|(n>>>(32-c));};
    var x = str, bl = (x.length+8)>>6, l = bl+1, w = new Array(l*16);
    for (var i=0;i<l;i++) w[i]=new Array(16);
    for (i=0;i<x.length;i++) w[i>>2]|=x.charCodeAt(i)<<((i%4)*8);
    w[i>>2]|=0x80<<((i%4)*8);
    w[l*16-2]=x.length*8;
    var a=0x67452301,b=0xefcdab89,c=0x98badcfe,d=0x10325476;
    for (var j=0;j<l;j++){
      var aa=a,bb=b,cc=c,dd=d;
      for (var k=0;k<64;k++){
        var f,g;
        if(k<16){f=b&c|~b&d;g=k;}
        else if(k<32){f=b&d|c&~d;g=(5*k+1)%16;}
        else if(k<48){f=b^c^d;g=(3*k+5)%16;}
        else{f=c^(b|~d);g=(7*k)%16;}
        var t=d;d=c;c=b;b=b+r(a+f+w[j][g]+(k<16?0xd76aa478:k<32?0xe8c7b756:k<48?0x242070db:0xc1bdceee),1);a=t;
      }
      a+=aa;b+=bb;c+=cc;d+=dd;
    }
    var h=function(n){return('00'+(n&0xff).toString(16)).slice(-2);};
    return h(a)+h(a>>8)+h(a>>16)+h(a>>24)+h(b)+h(b>>8)+h(b>>16)+h(b>>24)+h(c)+h(c>>8)+h(c>>16)+h(c>>24)+h(d)+h(d>>8)+h(d>>16)+h(d>>24);
  }

  // ==== 学习通官方 RTC 签名与接口（TokenUtil.getRequestParams） ====
  var XXT_IM_DOMAIN = 'https://im.chaoxing.com';
  var XXT_TOKEN = 'cxxxt1993';
  var XXT_TOKEN_KEY = 'SVnjMTypYuMCO&X';
  var XXT_SDK_TYPE = 0; // 0=声网 Agora，1=融科；与官方协商为 0 以使用 Agora
  var currentRtcToken = '';
  var currentRtcAppId = '';
  var localClientDevId = '';

  function xxtSignedUrl(baseUrl, params) {
    var p = Object.assign({}, params || {}, { token: XXT_TOKEN, _time: Date.now() });
    // 官方 TokenUtil.getEncRequestUrl：query 按 key 字典序，inf_enc 必须追加在末尾
    var parts = Object.keys(p).sort().map(function(k) { return k + '=' + encodeURI(p[k]); });
    var infEnc = md5(parts.join('&') + '&_key=' + XXT_TOKEN_KEY);
    return baseUrl + '?' + parts.join('&') + '&inf_enc=' + infEnc;
  }

  function xxtSignedGet(baseUrl, params) {
    if (typeof API !== 'undefined' && API.xxtSignedGet) {
      return API.xxtSignedGet(baseUrl, params).then(function(data) {
        console.log('[Easemob] 签名GET响应:', baseUrl, JSON.stringify(data).substring(0, 300));
        return data;
      });
    }
    var url = xxtSignedUrl(baseUrl, params);
    return fetch(url, { method: 'GET' })
      .then(function(r) { return r.json(); })
      .then(function(data) {
        console.log('[Easemob] 签名GET响应:', baseUrl, JSON.stringify(data).substring(0, 300));
        return data;
      });
  }

  function fetchRtcToken(channelName) {
    if (!xxtMyPuid) return Promise.reject(new Error('未登录学习通'));
    return xxtSignedGet(XXT_IM_DOMAIN + '/apis/meet/getTokens', {
      puid: xxtMyPuid,
      channel: channelName
    }).then(function(data) {
      if (!data || data.result !== 1 || !data.msg) {
        throw new Error('Token响应无效: ' + JSON.stringify(data).substring(0, 200));
      }
      return data.msg;
    });
  }

  function applyRtcToken(channelName) {
    return fetchRtcToken(channelName).then(function(msg) {
      // 官方 sdkType=0 使用 rtc_video_token；回退 rongke_token 仅作兼容
      var token = msg.rtc_video_token || msg.rongke_token || '';
      var appId = msg.rtc_appid || '';
      if (!token || !appId) throw new Error('Token 缺少 rtc_appid / rtc_video_token');
      currentRtcToken = token;
      currentRtcAppId = appId;
      console.log('[Easemob] 已获取动态RTC Token, appId=' + appId + ', channel=' + channelName + ', token长度=' + token.length);
      return { token: token, appId: appId };
    });
  }

  function getLocalClientDevId() {
    if (localClientDevId) return localClientDevId;
    localClientDevId = Array.from({length: 64}, function() {
      return '0123456789abcdef'[Math.floor(Math.random() * 16)];
    }).join('');
    return localClientDevId;
  }

  function registerXxtClientInfo() {
    if (!xxtMyPuid) return Promise.resolve();
    return xxtSignedGet(XXT_IM_DOMAIN + '/apis/message/addClientInfo', {
      puid: xxtMyPuid,
      device: 'windows',
      clientVersion: '1.4.5',
      apiVersion: 258
    }).catch(function(err) {
      console.warn('[Easemob] addClientInfo 失败:', err && err.message || err);
    });
  }

  function checkXxtPeerClientInfo(peerPuid) {
    if (!xxtMyPuid || !peerPuid) return Promise.resolve(true);
    return xxtSignedGet(XXT_IM_DOMAIN + '/apis/message/getClientInfo', {
      puid: peerPuid,
      myPuid: xxtMyPuid
    }).then(function(data) {
      if (data && data.result === 1 && data.data && data.data.sdkType < 0) {
        showToast('版本过低', '对方版本过低，需升级才能通话', 'warning', 3000);
        return false;
      }
      return true;
    }).catch(function(err) {
      console.warn('[Easemob] getClientInfo 失败:', err && err.message || err);
      return true;
    });
  }

  function sendEasemobCallAction(action, callInfo, extraExt) {
    if (!easemobConn || !easemobReady || !callInfo) return;
    var to = String(callInfo.toUserId || callInfo.callerId || '').replace(/@easemob\.com$/, '');
    if (!to) return;
    var id = easemobConn.getUniqueId();
    var ext = Object.assign({
      action: action,
      callId: callInfo.callId,
      callerDevId: callInfo.callerDevId || '',
      calleeDevId: callInfo.calleeDevId || getLocalClientDevId(),
      msgType: 'rtcCallWithAgora',
      sdktype: XXT_SDK_TYPE,
      ts: Date.now()
    }, extraExt || {});
    var msgData = {
      type: 'cmd',
      to: to,
      chatType: 'singleChat',
      action: 'rtcCall',
      id: id,
      ext: ext
    };
    var msg = WebIM.message.create(msgData);
    easemobConn.send(msg).then(function(res) {
      console.log('[Easemob] 通话动作发送成功:', action, JSON.stringify(res).substring(0, 200));
    }).catch(function(err) {
      console.error('[Easemob] 通话动作发送失败:', action, err);
    });
  }

  function handleIncomingRtcInvite(from, ext, callerName) {
    currentCallInfo = {
      callerId: from,
      toUserId: from,
      callId: ext.callId,
      callerDevId: ext.callerDevId || '',
      calleeDevId: getLocalClientDevId(),
      channelName: ext.channelName || ''
    };
    // 官方被叫侧先回 alert，主叫收到后回 confirmRing
    sendEasemobCallAction('alert', currentCallInfo, { sdkType: XXT_SDK_TYPE });
    registerXxtClientInfo();
    var incChannelName = ext.channelName || '';
    applyRtcToken(incChannelName).then(function(rtc) {
      if (typeof API !== 'undefined' && API.showCallWindow) {
        API.showCallWindow({
          callerName: callerName,
          callerId: from,
          callId: ext.callId,
          channelName: incChannelName,
          localUid: xxtMyPuid,
          agoraToken: rtc.token,
          agoraAppId: rtc.appId
        });
      }
    }).catch(function(err) {
      console.error('[Easemob] 来电获取RTC Token失败:', err);
      showToast('通话连接失败', err.message || '无法获取通话令牌', 'error', 3000);
      sendEasemobCallAction('answerCall', currentCallInfo, { result: 'refuse', sdktype: XXT_SDK_TYPE });
    });
  }

  function xxtChatForwardIncoming(msg) {
    try {
      if (!msg || !API || !API.xxtChatIncoming) return;
      if (msg.ext && msg.ext.msgType === 'rtcCallWithAgora') return;
      const chatType = msg.chatType || 'singleChat';
      const from = easemobNormId(msg.from || '');
      const to = easemobNormId(msg.to || '');
      const key = chatType === 'groupChat' ? to : from;
      if (!key) return;
      let text = msg.msg != null ? String(msg.msg) : (msg.data != null ? String(msg.data) : '');
      if (!text && msg.type === 'img') text = '[图片]';
      API.xxtChatIncoming({ conversationKey: key, chatType: chatType, id: String(msg.id || msg.msgId || msg.mid || ''), from: from, to: to, msg: text, type: msg.type || 'txt', time: Number(msg.time || msg.timestamp || 0) || Date.now(), ext: msg.ext || {}, fromName: (msg.ext && msg.ext.em_apns_ext && msg.ext.em_apns_ext.em_push_title) || '' });
    } catch (e) {}
  }
  function easemobNormId(v) { return String(v == null ? '' : v).replace(/^(cx-dev#cxstudy_)+/, '').replace(/@easemob\.com$/, ''); }
  function easemobRawList(res) {
    if (!res) return [];
    if (Array.isArray(res)) return res;
    var c = [res.data && res.data.channel_infos, res.data && res.data.messages, res.data && res.data.msgs, res.channel_infos, res.messages, res.msgs, res.data];
    for (var i = 0; i < c.length; i++) if (Array.isArray(c[i])) return c[i];
    if (typeof res === 'object') {
      var ks = Object.keys(res);
      for (var j = 0; j < ks.length; j++) {
        var v = res[ks[j]];
        if (Array.isArray(v) && v.length && typeof v[0] === 'object') return v;
        if (v && typeof v === 'object') {
          var sk = Object.keys(v);
          for (var k = 0; k < sk.length; k++) if (Array.isArray(v[sk[k]]) && v[sk[k]].length && typeof v[sk[k]][0] === 'object') return v[sk[k]];
        }
      }
    }
    return [];
  }
  function easemobParseExt(e) { if (!e) return {}; if (typeof e === 'string') { try { return JSON.parse(e); } catch (x) { return {}; } } return e; }
  function xxtEasemobProxy(req) {
    var action = req && req.action;
    return (async function () {
      if (!easemobConn || !easemobReady) return { ok: false, error: 'easemob not ready' };
      if (action === 'conversations') {
        var res = await easemobConn.getConversationlist();
        var raw = easemobRawList(res), out = [];
        raw.forEach(function (c) {
          if (!c || typeof c !== 'object') return;
          var chId = String(c.channel_id || c.conversationId || c.to || c.id || '');
          var bare = easemobNormId(chId);
          if (!bare) return;
          var lm = c.lastMessage || c.last_message || {};
          var lExt = easemobParseExt(lm.ext), cExt = easemobParseExt(c.ext);
          var isGroup = (lm.chatType === 'groupChat') || (c.chatType === 'groupChat');
          var name = (lExt.em_apns_ext && lExt.em_apns_ext.em_push_title) || (cExt.em_apns_ext && cExt.em_apns_ext.em_push_title) || (lm.ext && lm.ext.em_apns_ext && lm.ext.em_apns_ext.em_push_title) || '';
          out.push({
            channelId: chId, key: isGroup ? chId.replace(/@easemob\.com$/, '') : bare, bare: bare, isGroup: isGroup,
            name: name, latestMessage: lm.msg != null ? String(lm.msg) : '', latestTime: Number(lm.time || c.last_time || c.lastMessageTime || 0) || 0,
            latestType: lm.type || 'txt', unread: Number(c.unread_num || c.unreadCount || 0) || 0, ext: lExt,
            puid: lExt.fromPuid && String(lExt.fromPuid) !== String(xxtMyPuid) ? String(lExt.fromPuid) : '',
            lastFrom: easemobNormId(lm.from || ''), lastTo: easemobNormId(lm.to || '')
          });
        });
        return { ok: true, data: out };
      }
      if (action === 'history') {
        var p = (req.payload || {}), key = String(p.key || '');
        if (!key) return { ok: true, data: [] };
        var chatType = p.chatType || 'singleChat';
        var targetId = p.targetId || '';
        if (!targetId) {
          for (var ci = 0; ci < (easemobConversations || []).length; ci++) {
            if (easemobNormId(easemobConversations[ci].conversationId) === easemobNormId(key)) { targetId = easemobConversations[ci].conversationId; break; }
          }
          if (!targetId) targetId = chatType === 'groupChat' ? key : ('cx-dev#cxstudy_' + easemobNormId(key) + '@easemob.com');
        }
        var hres = await easemobConn.getHistoryMessages({ targetId: targetId, chatType: chatType, pageSize: 50, cursor: '' });
        var arr = easemobRawList(hres), msgs = [];
        arr.forEach(function (m) {
          if (!m || typeof m !== 'object') return;
          msgs.push({
            id: String(m.id || m.msgId || m.mid || ('h_' + (m.time || m.timestamp || Date.now()))),
            from: easemobNormId(m.from || ''), to: easemobNormId(m.to || ''),
            msg: m.msg != null ? String(m.msg) : (m.data != null ? String(m.data) : ''),
            time: Number(m.time || m.timestamp || 0) || Date.now(), type: m.type || 'txt',
            chatType: m.chatType || chatType, ext: easemobParseExt(m.ext)
          });
        });
        return { ok: true, data: msgs };
      }
      if (action === 'send') {
        if (!easemobConn || !easemobReady) return { ok: false, error: '消息服务未连接' };
        var sp = req.payload || {}, text = String(sp.text == null ? '' : sp.text).trim(), key = easemobNormId(sp.key || '');
        if (!text || !key) return { ok: false, error: '内容为空' };
        var chatType = sp.chatType || 'singleChat';
        var to = key;
        if (chatType === 'groupChat') to = key;
        var ext = {};
        if (xxtMyPuid) ext.fromPuid = xxtMyPuid;
        if (xxtMyName) ext.em_apns_ext = { em_push_title: xxtMyName };
        var mid = easemobConn.getUniqueId();
        var msg = WebIM.message.create({ type: 'txt', msg: text, to: to, chatType: chatType, id: mid, ext: ext });
        var res = await easemobConn.send(msg);
        var myId = easemobNormId((easemobConn.context && easemobConn.context.userId) || easemobUserId || xxtMyUid || '');
        return { ok: true, data: { id: msg.id || mid || (res && res.serverMsgId) || '', from: myId, to: to, msg: text, type: 'txt', chatType: chatType, time: Date.now(), ext: ext } };
      }
      if (action === 'sendShake') {
        if (!easemobConn || !easemobReady) return { ok: false, error: '消息服务未连接' };
        var kp = req.payload || {}, kkey = easemobNormId(kp.key || '');
        if (!kkey) return { ok: false, error: '未选择会话' };
        var kchatType = kp.chatType || 'singleChat';
        var kext = { windowShake: true, time: String(Date.now()), groupMemberList: [] };
        if (xxtMyPuid) kext.fromPuid = xxtMyPuid;
        if (xxtMyName) kext.em_apns_ext = { em_push_title: xxtMyName };
        var kid = easemobConn.getUniqueId();
        var km = WebIM.message.create({ type: 'txt', msg: '[窗口抖动]', to: kkey, chatType: kchatType, id: kid, ext: kext });
        await easemobConn.send(km);
        var kmyId = easemobNormId((easemobConn.context && easemobConn.context.userId) || easemobUserId || xxtMyUid || '');
        return { ok: true, data: { id: km.id || kid, from: kmyId, to: kkey, msg: '[窗口抖动]', type: 'txt', chatType: kchatType, time: Date.now(), ext: kext } };
      }
      return { ok: false, error: 'unknown action' };
    })();
  }
  if (typeof API !== 'undefined' && API.onXxtOfficialEasemobReq) {
    API.onXxtOfficialEasemobReq(function (req) {
      xxtEasemobProxy(req).then(function (r) { API.sendXxtOfficialEasemobRes(req.id, r || { ok: false }); })
        .catch(function (e) { API.sendXxtOfficialEasemobRes(req.id, { ok: false, error: e && e.message || String(e) }); });
    });
  }

  function xxtOfficialAudioCallFromPage(info) {
    var puid = info && typeof info === 'object' ? String(info.puid || '') : String(info || '');
    var uid = info && typeof info === 'object' ? String(info.uid || '') : '';
    var name = info && typeof info === 'object' ? (info.name || '') : '';
    if (!uid) {
      try {
        var keys = Object.keys(easemobPuidMap || {});
        for (var i = 0; i < keys.length; i++) {
          if (String(easemobPuidMap[keys[i]]) === puid) { uid = keys[i]; break; }
        }
      } catch (e) {}
    }
    if (!uid) {
      try {
        for (var j = 0; j < (easemobConversations || []).length; j++) {
          var c = easemobConversations[j];
          if (String(c.puid || '') === puid || String((c.ext && c.ext.fromPuid) || '') === puid) {
            uid = String(c.conversationId || '').replace(/^(cx-dev#cxstudy_)+/, '').replace(/@easemob\.com$/, '');
            if (!name) name = c.nickname || '';
            break;
          }
        }
      } catch (e) {}
    }
    if (!uid) { showToast('呼叫失败', '未找到对方学习通账号信息', 'error', 2500); return; }
    sendEasemobCallInvite({ toUid: uid, toPuid: puid, toName: name || uid });
  }
  if (typeof API !== 'undefined' && API.onXxtOfficialAudioCall) {
    API.onXxtOfficialAudioCall(xxtOfficialAudioCallFromPage);
  }

  function sendEasemobCallInvite(override) {
    if (!easemobConn || !easemobReady) {
      showToast('提示', '学习通聊天尚未连接，请稍后再试', 'warning', 2000);
      return;
    }
    if (pendingOutgoingCall) {
      showToast('提示', '已有一个通话邀请等待中，请稍候', 'warning', 2000);
      return;
    }
    var rawTo, to, activeConv = null, toPuid = '', toName = '';
    if (override && override.toUid) {
      to = String(override.toUid);
      rawTo = to;
      toPuid = String(override.toPuid || '');
      toName = override.toName || toPuid || to;
    } else {
      if (!easemobActiveConvId) {
        showToast('提示', '请先选择一个会话', 'warning', 2000);
        return;
      }
      rawTo = easemobActiveConvId;
      to = rawTo.replace(/^(cx-dev#cxstudy_)+/, '').replace(/@easemob\.com$/, '');
      for (var ci = 0; ci < easemobConversations.length; ci++) {
        if (easemobConversations[ci].conversationId === rawTo) { activeConv = easemobConversations[ci]; break; }
      }
      toPuid = easemobPuidMap[to] || '';
      if (!toPuid && activeConv && activeConv.ext && activeConv.ext.fromPuid && activeConv.ext.fromPuid !== xxtMyPuid) {
        toPuid = activeConv.ext.fromPuid;
      }
      toName = activeConv ? activeConv.nickname : to;
    }
    showToast('正在呼叫', '正在向' + toName + '发起语音通话...', 'info', 3000);
    var extData = {
      action: 'invite',
      callId: callId,
      callerDevId: devId,
      callerInfo: {
        devId: devId,
        device: 'windows',
        apiVersion: 258,
        clientVersion: '1.4.5'
      },
      channelName: channelName,
      msgType: 'rtcCallWithAgora',
      sdktype: XXT_SDK_TYPE,
      ts: Date.now(),
      type: 0
    };
    var msgData = {
      type: 'txt',
      msg: '来自' + (xxtMyName || '用户') + '的语音聊天邀请',
      to: to,
      chatType: 'singleChat',
      id: id,
      ext: extData
    };
    console.log('[Easemob] 发送通话邀请 ext:', JSON.stringify(extData));
    pendingOutgoingCall = { callId: callId, toUserId: to, toName: toName, channelName: channelName, callerDevId: devId };
    registerXxtClientInfo();
    var sendInvite = function() {
      if (!pendingOutgoingCall || pendingOutgoingCall.callId !== callId) return;
      var msg = WebIM.message.create(msgData);
      easemobConn.send(msg).then(function(res) {
        console.log('[Easemob] 通话邀请发送成功:', JSON.stringify(res).substring(0, 200));
      }).catch(function(err) {
        console.error('[Easemob] 通话邀请发送失败:', err);
        showToast('发送失败', '通话邀请发送失败', 'error', 2000);
        pendingOutgoingCall = null;
      });
    };
    checkXxtPeerClientInfo(toPuid).then(function(ok) {
      if (ok) sendInvite();
      else pendingOutgoingCall = null;
    });
    setTimeout(function() {
      if (pendingOutgoingCall && pendingOutgoingCall.callId === callId) {
        console.log('[Easemob] 通话邀请超时未响应, 自动取消');
        sendEasemobCallAction('cancelCall', pendingOutgoingCall);
        if (pendingOutgoingCall.cancelTimer) { clearTimeout(pendingOutgoingCall.cancelTimer); }
        pendingOutgoingCall = null;
      }
    }, 30000);
  }

  function sendEasemobShake() {
    if (!easemobConn || !easemobReady || !easemobActiveConvId) {
      showToast('提示', '请先选择一个会话', 'warning', 2000);
      return;
    }
    var rawTo = easemobActiveConvId;
    var to = rawTo.replace(/^(cx-dev#cxstudy_)+/, '').replace(/@easemob\.com$/, '');
    var activeConv = null;
    for (var i = 0; i < easemobConversations.length; i++) {
      if (easemobConversations[i].conversationId === rawTo) { activeConv = easemobConversations[i]; break; }
    }
    var isGroupConv = activeConv && activeConv.isGroup;
    var toPeer = isGroupConv ? ('cx-dev#cxstudy_' + to) : to;
    var id = easemobConn.getUniqueId();
    var shakeExt = { windowShake: true, time: String(Date.now()), groupMemberList: [] };
    if (xxtMyPuid) shakeExt.fromPuid = xxtMyPuid;
    if (xxtMyName) shakeExt.em_apns_ext = { em_push_title: xxtMyName, em_huawei_push_badge_class: 'com.chaoxing.mobile.activity.SplashActivity' };
    if (activeConv && activeConv.ext) {
      if (activeConv.ext.classInfo) shakeExt.classInfo = activeConv.ext.classInfo;
      if (activeConv.ext.groupMemberList) shakeExt.groupMemberList = activeConv.ext.groupMemberList;
    }
    var msgData = {
      type: 'txt',
      msg: '[窗口抖动]',
      to: toPeer,
      chatType: isGroupConv ? 'groupChat' : 'singleChat',
      id: id,
      ext: shakeExt
    };
    var msg = WebIM.message.create(msgData);
    easemobConn.send(msg).then(function(res) {
      console.log('[Easemob] 抖一抖发送成功:', JSON.stringify(res).substring(0, 200));
      showToast('已发送', '已向对方发送窗口抖动', 'success', 1500);
      if (!easemobMessages[rawTo]) easemobMessages[rawTo] = [];
      easemobMessages[rawTo].push({
        id: 'sys_shake_sent_' + Date.now(),
        from: 'system',
        msg: '你抖了抖' + (activeConv ? activeConv.nickname || to : to),
        time: Date.now(),
        sent: null,
        system: true
      });
      saveEasemobMessages();
      renderEasemobMessages(rawTo);
    }).catch(function(err) {
      console.error('[Easemob] 抖一抖发送失败:', err);
      showToast('发送失败', '窗口抖动发送失败', 'error', 2000);
    });
  }

  function sendEasemobMessage(text) {
    if (!easemobConn || !easemobReady || !easemobActiveConvId || !text.trim()) return;
    var rawTo = easemobActiveConvId;
    var to = rawTo.replace(/^(cx-dev#cxstudy_)+/, '').replace(/@easemob\.com$/, '');
    var activeConv = null;
    for (var i = 0; i < easemobConversations.length; i++) {
      if (easemobConversations[i].conversationId === rawTo) { activeConv = easemobConversations[i]; break; }
    }
    var ext = {};
    // 只有群聊（课程群）才需要附带 classInfo 和 groupMemberList
    if (activeConv && activeConv.isGroup && activeConv.ext) {
      if (activeConv.ext.classInfo) ext.classInfo = activeConv.ext.classInfo;
      if (activeConv.ext.groupMemberList) ext.groupMemberList = activeConv.ext.groupMemberList;
    }
    if (xxtMyPuid) ext.fromPuid = xxtMyPuid;
    if (xxtMyName) ext.em_apns_ext = { em_push_title: xxtMyName };
    var isGroupConv = activeConv && activeConv.isGroup;
    var hasCourse = activeConv && activeConv.ext && activeConv.ext.classInfo;
    if (hasCourse && isGroupConv && activeConv.ext) {
      if (activeConv.ext.classInfo && !ext.classInfo) ext.classInfo = activeConv.ext.classInfo;
      if (activeConv.ext.groupMemberList && !ext.groupMemberList) ext.groupMemberList = activeConv.ext.groupMemberList;
    }
    // 单聊用 用户ID@easemob.com（不带 appKey 前缀，让服务器自己加一层）
    // 群聊加前缀（群 ID 本身不带 @easemob.com）
    var toPeer = isGroupConv ? ('cx-dev#cxstudy_' + to) : to;
    console.log('[Easemob] 发送消息 to=' + toPeer + ' isGroup=' + isGroupConv + ' hasCourse=' + hasCourse + ' ext keys=' + Object.keys(ext).join(','));
    var id = easemobConn.getUniqueId();
    var msgData = {
      type: 'txt',
      msg: text.trim(),
      to: toPeer,
      chatType: isGroupConv ? 'groupChat' : 'singleChat',
      id: id
    };
    if (Object.keys(ext).length > 0) msgData.ext = ext;
    var msg = WebIM.message.create(msgData);
    easemobConn.send(msg).then(function(res) {
      console.log('[Easemob] 发送成功, res:', JSON.stringify(res).substring(0, 300));
      if (!easemobMessages[rawTo]) easemobMessages[rawTo] = [];
      easemobMessages[rawTo].push({
        id: res && res.serverMsgId || id,
        from: 'me',
        msg: text.trim(),
        time: Date.now(),
        sent: true
      });
      saveEasemobMessages();
      renderEasemobMessages(rawTo);
      $('xxt-chat-input').value = '';
      $('xxt-chat-input').focus();
      // 刷新会话列表，查看新消息的 channel_id
      setTimeout(function() {
        easemobConn.getConversationlist().then(function(convRes) {
          var convStr = JSON.stringify(convRes);
          console.log('[Easemob] 发送后会话列表(前1000):', convStr.substring(0, 1000));
          if (convRes && convRes.data && convRes.data.channel_infos) {
            for (var ci = 0; ci < convRes.data.channel_infos.length; ci++) {
              var info = convRes.data.channel_infos[ci];
              console.log('[Easemob] 发送后 channel[' + ci + ']:', info.channel_id, 'lastMsg.to:', info.lastMessage && info.lastMessage.to);
            }
          }
        }).catch(function(e) { console.error('[Easemob] 发送后刷新会话失败:', e); });
      }, 1500);
    }).catch(function(err) {
      console.error('[Easemob] 发送失败:', JSON.stringify(err));
      if (err && err.type === 603) {
        showToast('发送失败', '该课程已禁言，无法发送消息', 'error', 3000);
      } else {
        showToast('发送失败', '消息发送失败，请重试', 'error', 3000);
      }
    });
  }

  function renderEasemobConversations() {
    var list = $('xxt-chat-conv-list');
    if (!list) return;
    list.innerHTML = easemobConversations.length === 0
      ? '<div style="padding:24px;text-align:center;color:var(--text-secondary);font-size:13px;">暂无会话</div>'
      : easemobConversations.map(function(c) {
          var rawName = c.conversationId || c.to || '未知';
          var uid = rawName.replace(/^(cx-dev#cxstudy_)+/, '').replace(/@easemob\.com$/, '');
          var name = c.isGroup ? (c.courseName || c.nickname || uid) : (c.nickname || uid);
          var subtitle = c.isGroup ? (c.nickname || uid) : (c.courseName || '');
          var lastMsg = c.lastMessage ? (c.lastMessage.data || c.lastMessage.msg || '') : '';
          var unread = c.unreadCount || 0;
          return '<div class="chat-conv-item' + (c.conversationId === easemobActiveConvId ? ' active' : '') + '" data-conv-id="' + (c.conversationId || '') + '">'
            + '<div class="chat-conv-avatar">' + (name.charAt(0) || '?') + '</div>'
            + '<div class="chat-conv-info"><div class="chat-conv-name">' + name + '</div><div class="chat-conv-lastmsg">' + (lastMsg || '') + '</div></div>'
            + (unread > 0 ? '<div class="chat-conv-badge">' + (unread > 99 ? '99+' : unread) + '</div>' : '')
            + '</div>';
        }).join('');
    list.querySelectorAll('.chat-conv-item').forEach(function(item) {
      item.onclick = function() {
        var convId = item.dataset.convId;
        easemobActiveConvId = convId;
        for (var i = 0; i < easemobConversations.length; i++) {
          if (easemobConversations[i].conversationId === convId) {
            easemobConversations[i].unreadCount = 0;
            break;
          }
        }
        renderEasemobConversations();
        $('xxt-chat-placeholder').style.display = 'none';
        $('xxt-chat-messages').style.display = '';
        $('xxt-chat-input-area').style.display = '';
        renderEasemobMessages(convId);
        loadEasemobHistory(convId);
      };
    });
  }

  function renderEasemobMessages(convId) {
    var container = $('xxt-chat-messages');
    if (!container) return;
    var msgs = easemobMessages[convId] || [];
    var conv = null;
    for (var i = 0; i < easemobConversations.length; i++) {
      if (easemobConversations[i].conversationId === convId) { conv = easemobConversations[i]; break; }
    }
    var isGroupConv = conv && conv.isGroup;
    container.innerHTML = msgs.length === 0
      ? '<div style="text-align:center;color:var(--text-secondary);padding:24px;">暂无消息</div>'
      : (function() {
          var html = '';
          var lastTime = 0;
          for (var mi = 0; mi < msgs.length; mi++) {
            var m = msgs[mi];
            if (m.system) {
              var timeStr = m.time ? new Date(m.time).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
              html += '<div class="chat-msg-system"><div class="chat-msg-time">' + timeStr + '</div><div class="chat-msg-system-text">' + (m.msg || '') + '</div></div>';
              continue;
            }
            var msgTime = m.time || 0;
            if (msgTime - lastTime >= 180000 || lastTime === 0) {
              var timeStr2 = m.time ? new Date(m.time).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
              html += '<div class="chat-msg-time">' + timeStr2 + '</div>';
              lastTime = msgTime;
            }
            var cls = m.sent ? 'chat-msg sent' : 'chat-msg received';
            var senderName = (isGroupConv && !m.sent && m.fromName) ? '<div class="chat-msg-sender">' + m.fromName + '</div>' : '';
            html += '<div class="' + cls + '">' + senderName + (m.msg || '') + '</div>';
          }
          return html;
        })();
    container.scrollTop = container.scrollHeight;
  }

  function waitForDataReady(timeoutMs) {
    return new Promise(function(resolve) {
      var start = Date.now();
      var maxWait = timeoutMs || 30000;
      function check() {
        if (userInfo && userInfo.username) {
          console.log('[Easemob] 数据就绪, username=' + userInfo.username + ', 耗时=' + (Date.now() - start) + 'ms');
          resolve(true);
          return;
        }
        if (Date.now() - start >= maxWait) {
          console.log('[Easemob] 等待数据超时(' + maxWait + 'ms)');
          resolve(false);
          return;
        }
        setTimeout(check, 500);
      }
      check();
    });
  }

  function initEasemobChat() {
    if (!initEasemobSDK()) return;
    API.getEasemobCredentials().then(function(creds) {
      if (creds && creds.huanxinId && creds.hxToken) {
        console.log('[Easemob] 找到已存储凭据:', creds.huanxinId, 'token长度:', creds.hxToken ? creds.hxToken.length : 0);
        easemobConnect(creds.huanxinId, creds.hxToken).then(function() {
          loadEasemobConversations();
        }).catch(function(err) {
          console.error('[Easemob] 自动连接失败:', err.message || err, err);
          autoLoginWithLearningInfo();
        });
      } else {
        console.log('[Easemob] 无已存储凭据，等待数据就绪...');
        waitForDataReady(30000).then(function() {
          autoLoginWithLearningInfo();
        });
      }
    }).catch(function(err) {
      console.error('[Easemob] 获取凭据失败:', err);
      waitForDataReady(30000).then(function() {
        autoLoginWithLearningInfo();
      });
    });
  }

  async function autoLoginWithLearningInfo() {
    var realName = (userInfo && userInfo.username) ? userInfo.username : '';
    if (!realName) {
      console.log('[Easemob] 未登录后端，无法获取学习通账号');
      updateChatPlaceholderMsg('请先登录作业上传系统');
      return;
    }
    try {
      console.log('[Easemob] 请求 /api/get_learning_info, real_name=' + realName);
      var info = await apiFetch('/api/get_learning_info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ real_name: realName }),
        noRetry: true
      });
      if (!info || !info.account || !info.password) {
        console.log('[Easemob] 后端未返回学习通账号密码:', info);
        updateChatPlaceholderMsg('未找到 ' + realName + ' 的学习通账号');
        return;
      }
      var localCreds = null;
      try { localCreds = JSON.parse(localStorage.getItem('xxtLocalCredentials') || 'null'); } catch(e) {}
      if (localCreds && localCreds.account) {
        info.account = localCreds.account;
        if (localCreds.password) info.password = localCreds.password;
      }
      console.log('[Easemob] 获取到学习通账号:', info.account, '密码长度:', info.password.length);

      // 更新卡片说明
      updateChatPlaceholderMsg('该聊天界面为 ' + realName + ' 对应的学习通聊天账号');

      // 调用 SSO API 获取 uid 和 imAccount
      console.log('[Easemob] 调用 SSO API...');
      var ssoResult = await API.xxtSsoLoginSync({ username: info.account, password: info.password });
      var uid = (ssoResult && ssoResult.uid) || (ssoResult && ssoResult.msg && ssoResult.msg.uid);
      var imAccount = ssoResult && ssoResult.imAccount;
      if (!imAccount && ssoResult && ssoResult.msg) {
        imAccount = ssoResult.msg.imAccount || (ssoResult.msg.accountInfo && ssoResult.msg.accountInfo.imAccount);
      }
      if (uid) {
        xxtChatUid = String(uid);
        xxtMyUid = String(uid);
        var puid = (ssoResult && ssoResult.msg && ssoResult.msg.puid) ? String(ssoResult.msg.puid) : '';
        var myName = (ssoResult && ssoResult.msg && ssoResult.msg.name) || (ssoResult && ssoResult.msg && ssoResult.msg.uname) || '';
        if (puid) { xxtMyPuid = puid; registerXxtClientInfo(); console.log('[Easemob] 我的 puid=' + puid); }
        if (myName) { xxtMyName = myName; console.log('[Easemob] 我的昵称=' + myName); }
        syncXxtOfficialUser();
        var chatTab = xxtTabs.find(function(t) { return t.isChat; });
        if (chatTab) {
          if (chatTab.webview && !xxtOfficialFallback) tryLoadCxstudyChat(chatTab);
          else if (!chatTab.webview) createXxtChatWebview(chatTab);
        }
        // 优先用 imAccount 登录环信
        if (imAccount && imAccount.username && imAccount.password) {
          console.log('[Easemob] 用 imAccount 登录: user=' + imAccount.username + ', pwd=' + imAccount.password);
          easemobConnect(imAccount.username, imAccount.password, true).then(function() {
            loadEasemobConversations();
            if (!xxtChatCxstudyPath) showToast('消息已连接', '环信消息服务已就绪', 'success', 2000);
          }).catch(function(err) {
            console.error('[Easemob] 环信登录失败(imAccount):', err);
            showPasswordChangePopup();
          });
        } else {
          console.log('[Easemob] 无 imAccount, 用学习通密码兜底...');
          var uname = (ssoResult && ssoResult.uname) || (ssoResult && ssoResult.msg && ssoResult.msg.uname);
          var easemobUser = uname || String(uid);
          easemobConnect(easemobUser, info.password, true).then(function() {
            loadEasemobConversations();
            if (!xxtChatCxstudyPath) showToast('消息已连接', '环信消息服务已就绪', 'success', 2000);
          }).catch(function(err) {
            console.error('[Easemob] 环信登录失败(兜底):', err);
            showPasswordChangePopup();
          });
        }
      } else {
        console.error('[Easemob] SSO 未返回 uid:', ssoResult);
        updateChatPlaceholderMsg('学习通登录失败: 未获取，请尝试重新登录');
      }
    } catch (err) {
      console.error('[Easemob] 自动登录失败:', err);
      updateChatPlaceholderMsg('获取学习通信息失败');
    }
  }

  function updateChatPlaceholderMsg(msg) {
    var el = $('xxt-chat-placeholder');
    if (el) {
      var div = el.querySelector('div');
      if (div) div.textContent = msg;
    }
  }

  function initLocalXxtCredsEditor() {
    var changeBtn = $('change-xxt-creds-btn');
    if (!changeBtn || changeBtn._xxtCredsInited) return;
    changeBtn._xxtCredsInited = true;
    changeBtn.addEventListener('click', function() {
      var localCreds = null;
      try { localCreds = JSON.parse(localStorage.getItem('xxtLocalCredentials') || 'null'); } catch(e) {}
      var accountEl = $('xxt-local-account');
      var unitEl = $('xxt-local-unit');
      var passwordEl = $('xxt-local-password');
      if (accountEl) accountEl.value = (localCreds && localCreds.account) || '';
      if (unitEl) unitEl.value = (localCreds && localCreds.unit) || '';
      if (passwordEl) passwordEl.value = (localCreds && localCreds.password) || '';
      $('xxt-local-creds-modal').style.display = 'flex';
    });
    $('xxt-local-creds-cancel').addEventListener('click', function() {
      $('xxt-local-creds-modal').style.display = 'none';
    });
    $('xxt-local-creds-save').addEventListener('click', function() {
      var account = ($('xxt-local-account').value || '').trim();
      var unit = ($('xxt-local-unit').value || '').trim();
      var password = $('xxt-local-password').value;
      if (!account) { showToast('提示', '请输入账号', 'warning', 2000); return; }
      var creds = { account: account };
      if (unit) creds.unit = unit;
      if (password) creds.password = password;
      localStorage.setItem('xxtLocalCredentials', JSON.stringify(creds));
      $('xxt-local-creds-modal').style.display = 'none';
      showToast('已保存', '本地学习通账户已更新，刷新主页生效', 'success', 3000);
    });
    $('xxt-local-creds-reset').addEventListener('click', function() {
      localStorage.removeItem('xxtLocalCredentials');
      $('xxt-local-creds-modal').style.display = 'none';
      showToast('已恢复', '已恢复使用服务器默认学习通账户，刷新主页生效', 'success', 3000);
    });
  }

  function showPasswordChangePopup() {
    updateChatPlaceholderMsg('你的默认密码已更改，无法连接学习通聊天频道');
    var modal = $('xxt-password-modal');
    if (!modal) return;
    modal.style.display = 'flex';
    var input = $('xxt-password-input');
    if (input) input.value = '';
    var submitBtn = $('xxt-password-submit');
    var cancelBtn = $('xxt-password-cancel');
    var errorEl = $('xxt-password-error');
    if (errorEl) errorEl.style.display = 'none';
    var cleanup = function() {
      modal.style.display = 'none';
      if (submitBtn) submitBtn.onclick = null;
      if (cancelBtn) cancelBtn.onclick = null;
    };
    if (cancelBtn) {
      cancelBtn.onclick = function() {
        cleanup();
        updateChatPlaceholderMsg('已取消重新连接，可点击消息选项卡重试');
      };
    }
    if (submitBtn) {
      submitBtn.onclick = async function() {
        var newPwd = input ? input.value.trim() : '';
        if (!newPwd) {
          if (errorEl) { errorEl.textContent = '请输入密码'; errorEl.style.display = ''; }
          return;
        }
        cleanup();
        updateChatPlaceholderMsg('正在尝试重新连接...');
        try {
          var realName = (userInfo && userInfo.username) ? userInfo.username : '';
          var info = await apiFetch('/api/get_learning_info', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ real_name: realName }),
            noRetry: true
          });
          if (!info || !info.account) {
            updateChatPlaceholderMsg('获取账号信息失败');
            return;
          }
          var ssoResult = await API.xxtSsoLoginSync({ username: info.account, password: newPwd });
          var uid = (ssoResult && ssoResult.uid) || (ssoResult && ssoResult.msg && ssoResult.msg.uid);
          var imAccount = ssoResult && (ssoResult.imAccount || (ssoResult.msg && (ssoResult.msg.imAccount || (ssoResult.msg.accountInfo && ssoResult.msg.accountInfo.imAccount))));
          if (uid) {
            xxtChatUid = String(uid);
            xxtMyUid = String(uid);
            var puid2 = (ssoResult && ssoResult.msg && ssoResult.msg.puid) ? String(ssoResult.msg.puid) : '';
            var myName2 = (ssoResult && ssoResult.msg && (ssoResult.msg.name || ssoResult.msg.uname)) || '';
            if (puid2) xxtMyPuid = puid2;
            if (myName2) xxtMyName = myName2;
            syncXxtOfficialUser();
            if (imAccount && imAccount.username && imAccount.password) {
              easemobConnect(imAccount.username, imAccount.password, true).then(function() {
                loadEasemobConversations();
                showToast('消息已连接', '环信消息服务已就绪', 'success', 2000);
              }).catch(function(err) {
                console.error('[Easemob] 重连失败:', err);
                showPasswordChangePopup();
              });
            } else {
              updateChatPlaceholderMsg('无法获取聊天凭据，请检查密码是否正确');
            }
          } else {
            updateChatPlaceholderMsg('密码验证失败，请检查密码是否正确');
            showPasswordChangePopup();
          }
        } catch (err) {
          console.error('[Easemob] 重连异常:', err);
          updateChatPlaceholderMsg('连接失败，请重试');
        }
      };
    }
  }

  function easemobLoginWithCredentials(huanxinId, hxToken) {
    easemobConnect(huanxinId, hxToken).then(function() {
      loadEasemobConversations();
      showToast('消息已连接', '环信消息服务已就绪', 'success', 2000);
    }).catch(function(err) {
      console.error('[Easemob] 登录失败:', err);
      showToast('消息连接失败', err.message || '无法连接消息服务', 'error', 4000);
    });
  }

  function showXxtChatPanel() {
    $('xxt-webview-container').style.display = 'none';
    $('xxt-chat-panel').style.display = '';
    var officialWv = $('xxt-official-webview');
    if (officialWv) officialWv.style.display = xxtOfficialFallback ? 'none' : '';
    $('xxt-chat-placeholder').style.display = '';
    $('xxt-chat-messages').style.display = 'none';
    $('xxt-chat-input-area').style.display = 'none';
  }

  function fallbackToLegacyXxtChat(reason) {
    xxtOfficialFallback = true;
    console.warn('[XXT-Chat] 官方页面加载失败，回退旧消息面板:', reason || '');
    var officialWv = $('xxt-official-webview');
    if (officialWv) officialWv.style.display = 'none';
    if ($('xxt-chat-panel')) $('xxt-chat-panel').style.display = '';
  }

  function hideXxtChatPanel() {
    $('xxt-chat-panel').style.display = 'none';
    $('xxt-webview-container').style.display = '';
  }

  $('xxt-chat-send-btn').onclick = function() {
    sendEasemobMessage($('xxt-chat-input').value);
  };
  $('xxt-chat-shake-btn').onclick = function() {
    sendEasemobShake();
  };
  $('xxt-chat-call-btn').onclick = function() {
    sendEasemobCallInvite();
  };
  $('xxt-chat-contacts-btn').onclick = function() {
    loadEasemobContacts();
  };
  $('xxt-chat-add-contact-btn').onclick = function() {
    addEasemobContact();
  };
  $('xxt-chat-input').addEventListener('keydown', function(e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey) {
      e.preventDefault();
      sendEasemobMessage($('xxt-chat-input').value);
    }
    if (e.key === 'Enter' && e.ctrlKey) {
      e.preventDefault();
      var s = this.selectionStart, v = this.value;
      this.value = v.substring(0, s) + '\n' + v.substring(this.selectionEnd);
      this.selectionStart = this.selectionEnd = s + 1;
      this.style.height = 'auto';
      this.style.height = Math.min(this.scrollHeight, 200) + 'px';
    }
  });
  $('xxt-chat-input').addEventListener('input', function() {
    this.style.height = 'auto';
    this.style.height = Math.min(this.scrollHeight, 200) + 'px';
  });



  // 找人/搜索用户
  function findOrStartConversation(userId) {
    if (!userId || !userId.trim()) return;
    var rawId = userId.trim();
    // 尝试匹配已有会话
    var found = null;
    for (var i = 0; i < easemobConversations.length; i++) {
      var c = easemobConversations[i];
      var cid = (c.conversationId || '').replace(/^(cx-dev#cxstudy_)+/, '').replace(/@easemob\.com$/, '');
      if (cid === rawId || c.nickname === rawId || c.courseName === rawId) {
        found = c;
        break;
      }
    }
    if (found) {
      // 已有会话，直接打开
      easemobActiveConvId = found.conversationId;
      renderEasemobConversations();
      $('xxt-chat-placeholder').style.display = 'none';
      $('xxt-chat-messages').style.display = '';
      $('xxt-chat-input-area').style.display = '';
      renderEasemobMessages(found.conversationId);
      loadEasemobHistory(found.conversationId);
      return;
    }
    // 新建会话
    var newConvId = rawId;
    if (newConvId.indexOf('@easemob.com') < 0) {
      newConvId = 'cx-dev#cxstudy_' + newConvId + '@easemob.com';
    }
    var newConv = {
      conversationId: newConvId,
      lastMessage: '',
      unreadCount: 0,
      nickname: rawId,
      courseName: '',
      isGroup: false,
      ext: {}
    };
    easemobConversations.unshift(newConv);
    easemobActiveConvId = newConvId;
    renderEasemobConversations();
    $('xxt-chat-placeholder').style.display = 'none';
    $('xxt-chat-messages').style.display = '';
    $('xxt-chat-input-area').style.display = '';
    renderEasemobMessages(newConvId);
    loadEasemobHistory(newConvId);
  }

  var chatSearchInput = $('xxt-chat-search');

  function saveTabs() {
    const serializable = browserTabs.map(t => ({ id: t.id, url: (t.url && t.url !== 'about:blank') ? t.url : '', title: t.title, favicon: t.favicon || '' }));
    localStorage.setItem('browserTabs', JSON.stringify(serializable));
  }

  function getActiveWebview() {
    const tab = browserTabs.find(t => t.id === activeTabId);
    return tab ? tab.webview : null;
  }

  async function handleBrowserDownload(downloadUrl, fileName) {
    setGlobalProgress(true);
    activeDownloadCount++;
    activeDownloadNames.push(fileName);
    updateDownloadBadge();
    addDownloadRecord(fileName, downloadUrl, '', 'browser');
    renderDownloadList();
    try {
      if (API && API.downloadFile) {
        setGlobalProgress(false);
        const result = await API.downloadFile(downloadUrl, fileName, token);
        if (result && result.canceled) { showToast('下载取消', fileName, 'info'); return; }
        if (result && result.error) throw new Error(result.error);
        if (result && result.filePath) {
          const record = downloadHistory.find(r => r.name === fileName && r.url === downloadUrl && r.category === 'browser');
          if (record) { record.localPath = result.filePath; localStorage.setItem('downloadHistory', JSON.stringify(downloadHistory)); }
        }
      }
      showToast('下载成功', fileName, 'success');
    } catch (err) {
      showToast('下载失败', err.message, 'error', 5000, true);
    } finally {
      activeDownloadCount--;
      activeDownloadNames = activeDownloadNames.filter(n => n !== fileName);
      updateDownloadBadge();
      renderDownloadList();
    }
  }

  function setupWebviewEvents(webview, tabId) {
    const urlInput = $('browser-url');
    webview._tabId = tabId;

    webview.addEventListener('new-window', (e) => {
      console.log('[Browser] new-window event:', e.url, 'disposition:', e.disposition);
      e.preventDefault();
      var url = e.url;
      if (!url || url === 'about:blank' || url === 'about:blank#blocked' || /^(jsbridge|cxstudy):\/\//.test(url)) {
        console.log('[Browser] new-window empty/blocked url, skipped');
        return;
      }
      if (/^(bytedance|lark|feishu|snssdk|douyin|bitbrowser):\/\//i.test(url)) {
        showToast('链接已拦截', url.split('://')[0] + ':// 协议无法打开', 'warning', 4000);
        return;
      }
      newTab(url);
    });

    webview.addEventListener('will-navigate', (e) => {
      const navUrl = e.url;
      if (navUrl.includes('/download?') || navUrl.includes('/api/work/download') || navUrl.includes('/api/resource/download')) {
        e.preventDefault();
        webview._downloadHandled = true;
        setTimeout(function(){ webview._downloadHandled = false; }, 1000);
        try {
          const urlObj = new URL(navUrl);
          const fileName = decodeURIComponent(urlObj.searchParams.get('filename') || urlObj.searchParams.get('path')?.split('/').pop() || 'download');
          handleBrowserDownload(navUrl, fileName);
        } catch (err) {
          handleBrowserDownload(navUrl, 'download');
        }
        return;
      }
      if (tabId === activeTabId && e.url !== 'about:blank') urlInput.value = e.url;
      if (/^(jsbridge|cxstudy):\/\//.test(e.url)) { e.preventDefault(); return; }
      if (/^(bytedance|lark|feishu|snssdk|douyin):\/\//i.test(e.url)) {
        e.preventDefault();
        showToast('链接已拦截', e.url.split('://')[0] + ':// 协议无法打开', 'warning', 4000);
        return;
      }
    });

    webview.addEventListener('did-start-loading', () => {
      console.log('[Browser] loading start');
      if (tabId === activeTabId) setGlobalProgress(true);
    });

    webview.addEventListener('did-stop-loading', () => {
      console.log('[Browser] loading stop');
      webview._loading = false;
      if (tabId === activeTabId) setGlobalProgress(false);
    });

    webview.addEventListener('crashed', () => {
      console.log('[Browser] webview crashed, showing recovery prompt:', webview.getURL() || '');
      webview._loadFailed = true;
      webview._loadFailedText = '网页渲染崩溃了 请尝试重新加载';
      showBrowserErrorOverlay(-7, '网页渲染崩溃了 请尝试重新加载', webview.getURL() || '', tabId);
    });

    webview.addEventListener('did-finish-load', () => {
      console.log('[Browser] did-finish-load, reinject glass CSS');
      injectBrowserGlassCSS(webview);
      // 页面每次重新加载后自动关闭“自动纠成正确答案”
      setTimeout(function () { disableZiAutoCorrectOnReload(webview); }, 0);
    });

    webview.addEventListener('did-navigate', (e) => {
      console.log('[Browser] did-navigate:', e.url);
      if (tabId === activeTabId && e.url !== 'about:blank') urlInput.value = e.url;
      updateBrowserLaunchBtn(e.url);
      updateTabUrl(tabId, e.url);
    });

    webview.addEventListener('did-navigate-in-page', (e) => {
      if (e.isMainFrame && tabId === activeTabId) {
        console.log('[Browser] did-navigate-in-page:', e.url);
        urlInput.value = e.url;
        updateBrowserLaunchBtn(e.url);
      }
    });

    webview.addEventListener('console-message', (e) => {
      var msg = e.message || '';
      var m = msg.match(/^__ZT_NOTIFY__::(\w+)::([\s\S]*)$/);
      if (m) {
        var type = m[1], text = m[2];
        var kind = type === 'warn' ? 'warning' : (type === 'error' ? 'error' : (type === 'success' ? 'success' : 'info'));
        showToast('自动刷题', text, kind, 5000);
      }
    });

    webview.addEventListener('did-fail-load', (e) => {
      console.error('[Browser] did-fail-load:', e.errorCode, e.errorDescription, e.validatedURL);
      if (e.errorCode !== -3) {
        showToast('页面加载失败', e.errorDescription, 'error', 4000);
        showBrowserErrorOverlay(e.errorCode, e.errorDescription, e.validatedURL, tabId);
      }
    });

    webview.addEventListener('media-started-playing', () => {
      hideBrowserErrorOverlay(tabId);
      const tab = browserTabs.find(t => t.id === tabId);
      if (tab) {
        tab.audible = true;
        if (tab._audibleTimer) { clearTimeout(tab._audibleTimer); tab._audibleTimer = null; }
        updateTabAudible(tabId, true);
      }
    });
    webview.addEventListener('media-paused', () => {
      const tab = browserTabs.find(t => t.id === tabId);
      if (tab) {
        if (tab._audibleTimer) clearTimeout(tab._audibleTimer);
        tab._audibleTimer = setTimeout(function() {
          tab.audible = false;
          tab._audibleTimer = null;
          updateTabAudible(tabId, false);
        }, 3000);
      }
    });
    function chGrabMedia(fin) {
      try {
        var wcid = 0;
        try { wcid = webview.getWebContentsId(); } catch (ew) {}
        if (window.electronAPI && window.electronAPI.chMusicProbe && wcid) {
          window.electronAPI.chMusicProbe(wcid).then(function (r) {
            r = r || {};
            var rl = r.list || [];
            if (window.chMusicUpdateSource) window.chMusicUpdateSource(tabId, rl);
            if (fin) fin(rl.length > 0);
          }).catch(function (err) {
            if (fin) fin(true);
          });
        } else {
          webview.executeJavaScript("(function(){var r=[];function sc(doc){var els=doc.querySelectorAll('audio,video');for(var i=0;i<els.length;i++){var el=els[i];if(!el||el.ended||(!el.src&&!el.currentSrc))continue;var d=el.duration||0,c=el.currentTime||0;if(el.paused&&(!c||c<=0))continue;var cv=el.getAttribute?el.getAttribute('poster')||'':'';if(!cv){var og=doc.querySelector('meta[property=\"og:image\"]');if(og&&og.content)cv=og.content;}if(!cv){var im=doc.querySelectorAll('img');for(var j=0;j<im.length;j++){if(im[j]&&im[j].naturalWidth>80){cv=im[j].src||'';break;}}}r.push({title:(doc.title||'').slice(0,80),dur:d,cur:c,paused:!!el.paused,cover:cv});}var fs=doc.querySelectorAll('iframe');for(var k=0;k<fs.length;k++){try{var fd=fs[k].contentDocument;if(fd)sc(fd);}catch(e){}}}sc(document);return r;})()").then(function(list){
            if (window.chMusicUpdateSource) window.chMusicUpdateSource(tabId, list || []);
            if (fin) fin(list && list.length > 0);
          }).catch(function (err) {
            if (fin) fin(true);
          });
        }
      } catch (e) {}
    }
    webview.addEventListener('media-started-playing', chGrabMedia);
    var chPollTimer = null;
    function chPoll() {
      chPollTimer = null;
      if (!webview || !webview.parentNode) { chPollTimer = setTimeout(chPoll, 1000); return; }
      chGrabMedia(function (has9) { chPollTimer = setTimeout(chPoll, has9 ? 3000 : 1000); });
    }
    try { chPoll(); } catch (e7) {}
    webview.addEventListener('media-paused', chGrabMedia);

    webview.addEventListener('page-title-updated', (e) => {
      console.log('[Browser] page-title-updated:', e.title);
      updateTabTitle(tabId, e.title);
      addHistory(e.title, e.url || urlInput.value);
    });

    webview.addEventListener('page-favicon-updated', (e) => {
      const favicons = e.favicons;
      if (favicons && favicons.length > 0) {
        updateTabFavicon(tabId, favicons[0]);
      }
    });

    webview.addEventListener('console-message', (e) => {
      console.log('[Browser] ALL console-msg[' + e.level + ']:', e.message.substring(0, 120));
      if (e.message.startsWith('[WebViewNewTab]')) {
        const url = e.message.substring('[WebViewNewTab]'.length);
        console.log('[Browser] console-message new tab:', url);
        newTab(url);
      }
      if (e.message.startsWith('[WebViewDownload]')) {
        if (webview._downloadHandled) {
          console.log('[Browser] console-message download skipped (handled by will-navigate)');
          return;
        }
        webview._downloadHandled = true;
        setTimeout(function(){ webview._downloadHandled = false; }, 1000);
        const url = e.message.substring('[WebViewDownload]'.length);
        const fileName = url.split('/').pop().split('?')[0] || 'download';
        console.log('[Browser] console-message download:', url);
        handleBrowserDownload(url, fileName);
      }
      if (e.message.startsWith('[WebViewClick]')) {
        var ctxMenu = document.getElementById('app-context-menu');
        if (ctxMenu) ctxMenu.remove();
      }
      if (e.message.startsWith('[ChMusic]')) {
        var chmList2 = [];
        try { chmList2 = JSON.parse(e.message.substring('[ChMusic]'.length)) || []; } catch (em2) {}
        if (window.chMusicUpdateSource) window.chMusicUpdateSource(tabId, chmList2);
      }
    });

    webview.addEventListener('dom-ready', () => {
      console.log('[Browser] dom-ready');
      if (!webview.parentNode) { console.log('[Browser] dom-ready skipped: webview detached'); return; }
      webview.insertCSS(`
        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: #888; border-radius: 3px; }
        ::-webkit-scrollbar-thumb:hover { background: #555; }
      `).catch(function(err){console.error('[Browser] insertCSS error:',err);});
      injectBrowserGlassCSS(webview);
      injectBlockedProtocolFilter(webview);
      injectLocalCompositingFix(webview);
      // 脚本注入已由 webview-preload.js 预加载脚本处理，无需 executeJavaScript
    });

    webview.addEventListener('will-download', async (e) => {
      console.log('[Browser] will-download:', e.url, e.filename);
      if (webview._downloadHandled) {
        console.log('[Browser] will-download skipped (handled by will-navigate)');
        e.preventDefault();
        return;
      }
      e.preventDefault();
      const downloadUrl = e.url;
      const fileName = e.filename || downloadUrl.split('/').pop() || 'download';
      handleBrowserDownload(downloadUrl, fileName);
    });
  }

  function injectBrowserGlassCSS(webview) {
    const url = webview ? String(webview.getURL ? webview.getURL() : webview.src || '') : '';
    if (!url || /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?(\/|$)/i.test(url)) {
      return;
    }
    if (!browserGlassEnabled) {
      const removeJs = `(function(){var s=document.getElementById('glass-effect-style');if(s)s.remove();})()`;
      if (webview) {
        webview.executeJavaScript(removeJs).catch(function(){});
      } else {
        browserTabs.forEach(function(t) {
        if (t.webview && t.webview.parentNode) {
          try { t.webview.getWebContentsId(); t.webview.executeJavaScript(removeJs).catch(function(){}); } catch(e) {}
        }
      });
      }
      return;
    }
    const op = (100 - cardOpacity) / 100;
    const glassBg = darkMode ? hexToRgba('#16181c', op) : hexToRgba('#ffffff', op);
    const glassEnabled = !document.body.classList.contains('no-glass');
    const cardBlur = parseInt(localStorage.getItem('cardBlurAmount') || '0');
    const glassBlur = glassEnabled && cardBlur > 0 ? 'blur(' + cardBlur + 'px)' : 'none';
    const css = `body,html{background:transparent !important;}div,section,article,header,footer,nav,main,aside,ul,ol,li,dl,dt,dd,table,thead,tbody,tfoot,tr,th,td,form,fieldset,p,span,h1,h2,h3,h4,h5,h6,blockquote,details,summary,dialog{background:transparent !important;backdrop-filter:${glassBlur} !important;-webkit-backdrop-filter:${glassBlur} !important;}`;
    const js = `(function(){var s=document.getElementById('glass-effect-style');if(!s){s=document.createElement('style');s.id='glass-effect-style';document.head.appendChild(s);}s.textContent=${JSON.stringify(css)};})()`;
    if (webview) {
      webview.executeJavaScript(js).catch(function(err){console.error('[Browser] injectGlassCSS error:',err);});
    } else {
      browserTabs.forEach(function(t) {
        if (t.webview && t.webview.parentNode) {
          try { t.webview.getWebContentsId(); t.webview.executeJavaScript(js).catch(function(err){console.error('[Browser] injectGlassCSS error:',err);}); } catch(e) {}
        }
      });
    }
  }

  function injectLocalCompositingFix(webview) {
    try {
      const url = String(webview.getURL ? webview.getURL() : webview.src || '');
      if (!/^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:[0-9]+)?/i.test(url)) return;
    } catch (e) { return; }
    const js = `(function(){var s=document.getElementById('local-compositing-fix');if(!s){s=document.createElement('style');s.id='local-compositing-fix';document.head.appendChild(s);}s.textContent='html,body{transform:translateZ(0);-webkit-transform:translateZ(0);will-change:transform;isolation:isolate;}canvas,img,svg,video{transform:translateZ(0);}';})()`;
    webview.executeJavaScript(js).catch(function(){});
  }

  function injectBlockedProtocolFilter(webview) {
    var js = '(function(){var BLOCKED=/^(bytedance|lark|feishu|snssdk|douyin):\\/\\//i;function disable(a){if(BLOCKED.test(a.href||"")){a.href="javascript:void(0)";a.style.opacity="0.4";a.style.cursor="not-allowed";a.title="此链接已屏蔽("+a.getAttribute("x-orig-href")||a.href.split(":")[0]+"://)";a.setAttribute("x-orig-href",a.getAttribute("x-orig-href")||a.href);a.removeAttribute("target");a.onclick=function(e){e.preventDefault();e.stopPropagation();return false}}}function scan(){document.querySelectorAll("a[href]").forEach(disable)}scan();new MutationObserver(function(ms){ms.forEach(function(m){m.addedNodes.forEach(function(n){if(n.nodeType===1){if(n.tagName==="A")disable(n);n.querySelectorAll&&n.querySelectorAll("a[href]").forEach(disable)}})})}).observe(document.documentElement,{childList:true,subtree:true})})()';
    if (webview) {
      webview.executeJavaScript(js).catch(function(){});
    } else {
      browserTabs.forEach(function(t) {
        if (t.webview && t.webview.parentNode) {
          try { t.webview.getWebContentsId(); t.webview.executeJavaScript(js).catch(function(){}); } catch(e) {}
        }
      });
    }
  }

  var _browserInitDone = false;
  function initBrowser() {
    if (_browserInitDone) return;
    _browserInitDone = true;
    const urlInput = $('browser-url');

    $('browser-nav-go').onclick = () => browserNavigate(urlInput.value);
    urlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') browserNavigate(urlInput.value);
    });
    $('browser-nav-back').onclick = () => {
      const wv = getActiveWebview();
      if (wv && wv.canGoBack()) wv.goBack();
    };
    $('browser-nav-forward').onclick = () => {
      const wv = getActiveWebview();
      if (wv && wv.canGoForward()) wv.goForward();
    };
    $('browser-nav-refresh').onclick = () => {
      const wv = getActiveWebview();
      if (wv) wv.reload();
    };

    const tabsEl = $('browser-tabs');
    var dropIndicator = null;
    function getDropIndicator() {
      if (!dropIndicator) {
        dropIndicator = document.createElement('div');
        dropIndicator.className = 'browser-tab-drop-indicator';
        dropIndicator.style.cssText = 'width:3px;background:var(--theme,#4a9eff);border-radius:2px;flex-shrink:0;display:none;align-self:stretch;margin:4px 0;box-shadow:0 0 6px var(--theme,#4a9eff);transition:all 0.1s;';
      }
      return dropIndicator;
    }
    function showDropIndicatorAt(tabEl, after) {
      var indicator = getDropIndicator();
      if (after) {
        tabEl.parentNode.insertBefore(indicator, tabEl.nextSibling);
      } else {
        tabEl.parentNode.insertBefore(indicator, tabEl);
      }
      indicator.style.display = '';
    }
    function hideDropIndicator() {
      var indicator = getDropIndicator();
      if (indicator.parentNode) indicator.parentNode.removeChild(indicator);
      indicator.style.display = 'none';
    }
    var dragTabId = null;
    tabsEl.addEventListener('dragstart', function(e) {
      var tab = e.target.closest('.browser-tab');
      if (!tab) return;
      dragTabId = parseInt(tab.dataset.id);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/x-browser-tab-id', dragTabId);
      tab.style.opacity = '0.5';
    });
    tabsEl.addEventListener('dragend', function(e) {
      var tab = e.target.closest('.browser-tab');
      if (tab) tab.style.opacity = '';
      dragTabId = null;
      hideDropIndicator();
    });
    tabsEl.addEventListener('dragover', function(e) {
      e.preventDefault();
      var isTabDrag = e.dataTransfer.types.indexOf('text/x-browser-tab-id') !== -1;
      e.dataTransfer.dropEffect = isTabDrag ? 'move' : 'link';
      var tabEls = tabsEl.querySelectorAll('.browser-tab');
      if (tabEls.length === 0) { hideDropIndicator(); return; }
      var x = e.clientX;
      var found = false;
      for (var i = 0; i < tabEls.length; i++) {
        var tr = tabEls[i].getBoundingClientRect();
        var mid = tr.left + tr.width / 2;
        if (x < mid) {
          showDropIndicatorAt(tabEls[i], false);
          found = true;
          break;
        }
      }
      if (!found) {
        showDropIndicatorAt(tabEls[tabEls.length - 1], true);
      }
    });
    tabsEl.addEventListener('dragleave', function(e) {
      if (!tabsEl.contains(e.relatedTarget)) {
        hideDropIndicator();
      }
    });
    tabsEl.addEventListener('drop', function(e) {
      e.preventDefault();
      hideDropIndicator();
      var tabId = e.dataTransfer.getData('text/x-browser-tab-id');
      if (tabId) {
        tabId = parseInt(tabId);
        var fromIdx = browserTabs.findIndex(function(t) { return t.id === tabId; });
        if (fromIdx === -1) return;
        var tabEls = tabsEl.querySelectorAll('.browser-tab');
        var toIdx = browserTabs.length - 1;
        var x = e.clientX;
        for (var i = 0; i < tabEls.length; i++) {
          var tr = tabEls[i].getBoundingClientRect();
          var mid = tr.left + tr.width / 2;
          if (x < mid) { toIdx = i; break; }
        }
        if (toIdx > fromIdx) toIdx--;
        if (toIdx !== fromIdx) {
          var moved = browserTabs.splice(fromIdx, 1)[0];
          browserTabs.splice(toIdx, 0, moved);
          saveTabs();
          renderTabs();
        }
        return;
      }
      var url = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
      if (url) {
        url = url.trim().split(/[\r\n]+/)[0];
        if (url.indexOf('http') === 0) {
          console.log('[Browser] tab drop URL:', url);
          newTab(url);
        }
      }
    });

    if (browserTabs.length === 0) {
      showHistory();
      return;
    }
    browserTabs.forEach(tab => {
      if (!tab.webview || !tab.webview.parentNode) {
        createWebviewForTab(tab, false);
      }
    });
    renderTabs();
    if (!activeTabId || !browserTabs.find(t => t.id === activeTabId)) {
      activeTabId = browserTabs[browserTabs.length - 1].id;
    }
    activateTab(activeTabId);
  }

  function getErrorText(code, desc) {
    const map = {
      '-105': '无法解析主机', '-106': '网络已断开', '-109': '地址无法访问',
      '-100': '连接被拒绝', '-101': '连接已重置', '-102': '连接被拒绝',
      '-118': '连接超时', '-111': '连接已被拒绝', '-130': '证书错误',
      '-200': '连接超时', '-137': '连接超时', '-6': '文件未找到'
    };
    return map[String(code)] || (desc && desc !== 'ERR_FAILED' ? desc : '无法加载此页面');
  }

  function showBrowserErrorOverlay(code, desc, url, tabId) {
    var tab = tabId ? browserTabs.find(function(t) { return t.id === tabId; }) : null;
    if (tab) { tab._loadFailed = true; tab._loadFailedText = getErrorText(code, desc); }
    if (tabId !== activeTabId) return;
    var ov = document.getElementById('browser-error-overlay');
    if (!ov) return;
    document.getElementById('browser-error-title').textContent = '无法访问此页面';
    document.getElementById('browser-error-desc').textContent = getErrorText(code, desc);
    ov.style.display = 'flex';
  }

  function hideBrowserErrorOverlay(tabId) {
    if (tabId) {
      var t = browserTabs.find(function(x) { return x.id === tabId; });
      if (t) { t._loadFailed = false; t._loadFailedText = ''; }
    }
    if (tabId && tabId !== activeTabId) return;
    var ov = document.getElementById('browser-error-overlay');
    if (ov) ov.style.display = 'none';
  }

  (function() {
    var btn = document.getElementById('browser-error-retry');
    if (btn) {
      btn.addEventListener('click', function() {
        var wv = getActiveWebview();
        if (wv) {
          hideBrowserErrorOverlay(activeTabId);
          wv.reload();
        }
      });
    }
  })();

  function createWebviewForTab(tab, activate) {
    const container = $('browser-webview-container');
    const webview = document.createElement('webview');
    webview.id = 'browser-webview-' + tab.id;
    webview.setAttribute('allowpopups', '');
    webview.setAttribute('partition', 'persist:browser');
    if (webviewPreloadPath) {
      webview.setAttribute('preload', 'file:///' + webviewPreloadPath.replace(/\\/g, '/'));
    }
    if (activate) webview.setAttribute('src', (tab.url && tab.url !== 'about:blank') ? tab.url : 'about:blank');
    webview.style.cssText = 'width:100%;height:100%;position:absolute;top:0;left:0;';
    webview.style.display = activate ? '' : 'none';
    webview._downloadHandled = false;
    tab.webview = webview;
    container.appendChild(webview);
    setupWebviewEvents(webview, tab.id);
  }

  function newTab(url) {
    const id = Date.now();
    const cleanUrl = url ? url.replace(/`/g, '') : '';
    const tab = { id, url: cleanUrl, title: '新标签页' };
    browserTabs.push(tab);
    createWebviewForTab(tab, true);
    activeTabId = id;
    saveTabs();
    renderTabs();
    if (url) {
      $('browser-webview-container').style.display = '';
      $('browser-url').value = url;
      $('browser-history').style.display = 'none';
      switchPage('browser');
    } else {
      showHistory();
    }
  }
  window.newTab = newTab;

  // ====== 文件查看器（隐藏标签页） ======
  var fileViewerZoom = 100;
  var fileViewerCurrentPath = null;
  var fileViewerReturnPage = 'home';
  var fileViewerMeta = { size: 0, ext: '' };
  var fileViewerPanX = 0, fileViewerPanY = 0;
  var fileViewerDragging = false, fileViewerDragStartX = 0, fileViewerDragStartY = 0, fileViewerDragOrgX = 0, fileViewerDragOrgY = 0;
  function applyFileViewerTransform() {
    var img = $('file-viewer-img');
    if (img) img.style.transform = 'translate(' + fileViewerPanX + 'px,' + fileViewerPanY + 'px) scale(' + (fileViewerZoom / 100) + ')';
    var pct = $('fv-zoom-percent');
    if (pct) pct.textContent = fileViewerZoom + '%';
  }
  function updateFileViewerZoom() {
    applyFileViewerTransform();
  }
  function fileToFileUrl(filePath) {
    if (window.electronAPI && window.electronAPI.fileUrlFromPath) {
      return window.electronAPI.fileUrlFromPath(filePath);
    }
    var p = filePath.replace(/\\/g, '/');
    var encoded = encodeURI(p).replace(/#/g, '%23');
    return 'file:///' + encoded;
  }
  function updateFileViewerInfo(w, h) {
    var info = document.getElementById('fv-info');
    if (!info) return;
    var parts = [];
    if (w && h) parts.push(w + ' × ' + h + ' px');
    if (fileViewerMeta && fileViewerMeta.size) parts.push(formatFileSize(fileViewerMeta.size));
    if (fileViewerMeta && fileViewerMeta.ext) parts.push(String(fileViewerMeta.ext).replace(/^\./, '').toUpperCase());
    if (!parts.length) { info.style.display = 'none'; info.textContent = ''; return; }
    info.textContent = parts.join(' · ');
    info.style.display = '';
  }
  function openFileViewer(filePath) {
    if (!filePath) return;
    console.log('[FileViewer] 打开图片:', filePath);
    fileViewerCurrentPath = filePath;
    fileViewerReturnPage = currentPage;
    fileViewerMeta = { size: 0, ext: '' };
    var fvInfoEl = document.getElementById('fv-info');
    if (fvInfoEl) { fvInfoEl.style.display = 'none'; fvInfoEl.textContent = ''; }
    var img = $('file-viewer-img');
    var placeholder = $('file-viewer-placeholder');
    if (!img) return;
    if (placeholder) placeholder.style.display = 'none';
    img.style.display = 'block';
    fileViewerZoom = 100;
    fileViewerPanX = 0;
    fileViewerPanY = 0;
    applyFileViewerTransform();
    img.onload = function() {
      img.style.display = 'block';
      if (placeholder) placeholder.style.display = 'none';
      fileViewerPanX = 0;
      fileViewerPanY = 0;
      applyFileViewerTransform();
      updateFileViewerInfo(img.naturalWidth, img.naturalHeight);
    };
    img.onerror = function() {
      img.style.display = 'none';
      updateFileViewerInfo(0, 0);
      if (placeholder) {
        placeholder.style.display = '';
        placeholder.textContent = '无法加载图片: ' + filePath;
      }
      if (API && API.setTitle) API.setTitle('文件查看器');
    };
    img.removeAttribute('src');
    if (window.electronAPI && window.electronAPI.readImageFile) {
      window.electronAPI.readImageFile(filePath).then(function(res) {
        if (res && res.success) {
          fileViewerMeta = { size: res.size || 0, ext: res.ext || '' };
          img.src = res.dataUrl;
        } else if (img.onerror) img.onerror();
      }).catch(function() { if (img.onerror) img.onerror(); });
    } else {
      img.src = fileToFileUrl(filePath);
    }
    if (API && API.setTitle) API.setTitle('文件查看器');
    switchPage('file-viewer');
  }
  window.openFileViewer = openFileViewer;
  var videoPlayerCurrentPath = null;
  var videoPlayerReturnPage = 'home';
  function openVideoPlayer(filePath) {
    if (!filePath) return;
    console.log('[VideoPlayer] 打开视频:', filePath);
    videoPlayerCurrentPath = filePath;
    videoPlayerReturnPage = currentPage;
    var video = $('video-player-video');
    var placeholder = $('video-player-placeholder');
    if (!video) return;
    if (placeholder) placeholder.style.display = 'none';
    video.style.display = 'block';
    video.controls = false;
    var url = fileToFileUrl(filePath);
    video.setAttribute('src', url);
    video.load();
    if (API && API.setTitle) API.setTitle('视频播放器');
    switchPage('video-player');
    var playPromise = video.play();
    if (playPromise && playPromise.catch) playPromise.catch(function() {});
  }
  window.openVideoPlayer = openVideoPlayer;
  var vpCloseBtn = $('video-player-close');
  if (vpCloseBtn) {
    vpCloseBtn.addEventListener('click', function() {
      var v = $('video-player-video');
      if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
      var pg = $('video-player-progress'); if (pg) pg.value = 0;
      var tc = $('video-player-time-current'); if (tc) tc.textContent = '0:00';
      var tt = $('video-player-time-total'); if (tt) tt.textContent = '0:00';
      var pb = $('video-player-play');
      if (pb) { var ic = pb.querySelector('i'); if (ic) ic.className = 'fa-solid fa-play'; }
      if (API && API.setTitle) API.setTitle('作业上传系统');
      switchPage(videoPlayerReturnPage || 'home');
    });
  }
  var vpSaveBtn = $('video-player-save');
  if (vpSaveBtn) {
    vpSaveBtn.addEventListener('click', function() {
      if (!window.electronAPI || !window.electronAPI.saveVideoAs) return showToast('错误', 'API 不可用', 'error');
      if (!videoPlayerCurrentPath) return showToast('提示', '暂无视频可保存', 'info');
      showToast('正在保存...', '', 'info', 3000);
      window.electronAPI.saveVideoAs(videoPlayerCurrentPath).then(function(result) {
        if (result && result.success) showToast('已另存为', result.filePath, 'success', 5000);
        else if (result && result.canceled) {}
        else showToast('保存失败', (result && result.error) || '未知错误', 'error', 5000);
      });
    });
  }
  var vpOpenFolderBtn = $('video-player-open-folder');
  if (vpOpenFolderBtn) {
    vpOpenFolderBtn.addEventListener('click', function() {
      if (!window.electronAPI || !window.electronAPI.convertOpenFolder) return showToast('错误', 'API 不可用', 'error');
      if (!videoPlayerCurrentPath) return showToast('提示', '暂无视频文件', 'info');
      window.electronAPI.convertOpenFolder(videoPlayerCurrentPath).then(function(res) {
        if (res && res.ok === false) showToast('打开失败', res.error || '目录不存在', 'error', 4000);
      }).catch(function(e) { showToast('打开失败', (e && e.message) || '未知错误', 'error', 4000); });
    });
  }
  var vpSubmitBtn = $('video-player-submit');
  if (vpSubmitBtn) {
    vpSubmitBtn.addEventListener('click', function() {
      if (!window.electronAPI || !window.electronAPI.readImageFile) return showToast('错误', 'API 不可用', 'error');
      if (!videoPlayerCurrentPath) return showToast('提示', '暂无视频可提交', 'info');
      if (!token) return showToast('提示', '请先登录', 'warning');
      showFolderPicker('work', null, { title: '提交到作业 - 请选择目标文件夹', confirmText: '提交' }).then(function(targetPath) {
        if (!targetPath) return;
        setGlobalProgress(true);
        window.electronAPI.readImageFile(videoPlayerCurrentPath).then(function(res) {
          if (!res || !res.dataUrl) throw new Error((res && res.error) || '读取视频失败');
          var blob = dataUrlToBlob(res.dataUrl);
          if (!blob) throw new Error('视频数据解析失败');
          var fileName = (videoPlayerCurrentPath.split(/[\\/]/).pop() || '视频.mp4');
          return uploadSingleFile(blob, fileName, targetPath, 'work').then(function() {
            showToast('提交成功', '已提交到 ' + targetPath, 'success', 5000);
            if (typeof loadWorkTree === 'function') loadWorkTree();
          });
        }).catch(function(e) {
          showToast('提交失败', e.message || '未知错误', 'error', 5000, true);
        }).finally(function() {
          setGlobalProgress(false);
        });
      });
    });
  }
  var vpVideoEl = $('video-player-video');
  var vpPlayBtn = $('video-player-play');
  var vpProgress = $('video-player-progress');
  var vpTimeCurrent = $('video-player-time-current');
  var vpTimeTotal = $('video-player-time-total');
  var vpRateBtn = $('video-player-rate');
  var vpRateText = $('video-player-rate-text');
  var vpVolumeBtn = $('video-player-volume');
  var vpFullscreenBtn = $('video-player-fullscreen');
  var vpStatusMask = $('video-player-status-mask');
  function vpFormatTime(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = Math.floor(sec % 60);
    var ss = (s < 10 ? '0' : '') + s;
    if (h > 0) return h + ':' + (m < 10 ? '0' : '') + m + ':' + ss;
    return m + ':' + ss;
  }
  function vpUpdatePlayIcon() {
    if (!vpPlayBtn) return;
    var icon = vpPlayBtn.querySelector('i');
    if (icon) icon.className = (vpVideoEl && !vpVideoEl.paused && !vpVideoEl.ended) ? 'fa-solid fa-pause' : 'fa-solid fa-play';
  }
  var vpScrubbing = false;
  function vpPaintProgress() {
    if (!vpVideoEl || !vpProgress) return;
    var d = vpVideoEl.duration;
    if (!isFinite(d) || d <= 0) { vpProgress.value = 0; return; }
    vpProgress.max = d;
    var t = vpScrubbing ? parseFloat(vpProgress.value) : vpVideoEl.currentTime;
    if (!isFinite(t) || t < 0) t = 0;
    if (t > d) t = d;
    if (!vpScrubbing) vpProgress.value = t;
    var theme = '';
    try { theme = getComputedStyle(document.documentElement).getPropertyValue('--theme'); } catch (e) {}
    if (!theme || !theme.trim()) theme = '#3b82f6';
    theme = theme.trim();
    var p = Math.max(0, Math.min(100, t / d * 100));
    var b = 0;
    if (vpVideoEl.buffered && vpVideoEl.buffered.length > 0) b = vpVideoEl.buffered.end(vpVideoEl.buffered.length - 1);
    var bp = Math.max(p, Math.min(100, b / d * 100));
    vpProgress.style.setProperty('--vp-played', p + '%');
    vpProgress.style.setProperty('--vp-buffered', bp + '%');
    vpProgress.style.background =
      'linear-gradient(to right, ' + theme + ' 0%, ' + theme + ' ' + p + '%, ' +
      'rgba(100, 140, 200, 0.35) ' + p + '%, rgba(100, 140, 200, 0.35) ' + bp + '%, ' +
      'transparent ' + bp + '%, transparent 100%), rgba(140, 140, 140, 0.05)';
  }
  function vpUpdateProgress() {
    if (!vpVideoEl) return;
    if (vpTimeCurrent) vpTimeCurrent.textContent = vpFormatTime(vpVideoEl.currentTime);
    if (isFinite(vpVideoEl.duration) && vpTimeTotal) vpTimeTotal.textContent = vpFormatTime(vpVideoEl.duration);
    vpPaintProgress();
  }
  function vpUpdateVolumeIcon() {
    if (!vpVolumeBtn || !vpVideoEl) return;
    var icon = vpVolumeBtn.querySelector('i');
    var cls = 'fa-solid fa-volume-high';
    if (vpVideoEl.muted || vpVideoEl.volume === 0) cls = 'fa-solid fa-volume-xmark';
    else if (vpVideoEl.volume < 0.5) cls = 'fa-solid fa-volume-low';
    icon.className = cls;
    var picon = vpVolumePopup ? vpVolumePopup.querySelector('i') : null;
    if (picon) picon.className = cls;
    if (vpVolumeSlider) vpVolumeSlider.value = vpVideoEl.volume;
  }
  if (vpVideoEl && vpPlayBtn) {
    vpPlayBtn.addEventListener('click', function() {
      if (vpVideoEl.paused) vpVideoEl.play().catch(function() {});
      else vpVideoEl.pause();
    });
    vpVideoEl.addEventListener('play', vpUpdatePlayIcon);
    vpVideoEl.addEventListener('pause', vpUpdatePlayIcon);
    vpVideoEl.addEventListener('ended', vpUpdatePlayIcon);
    vpVideoEl.addEventListener('loadedmetadata', vpUpdateProgress);
    vpVideoEl.addEventListener('timeupdate', vpUpdateProgress);
    vpVideoEl.addEventListener('progress', vpPaintProgress);
  }
  function vpSyncStatusMask() {
    if (!vpStatusMask || !vpVideoEl) return;
    if (vpVideoEl.paused || vpVideoEl.ended) vpStatusMask.classList.add('show');
    else vpStatusMask.classList.remove('show');
  }
  if (vpVideoEl && vpStatusMask) {
    vpVideoEl.addEventListener('play', vpSyncStatusMask);
    vpVideoEl.addEventListener('pause', vpSyncStatusMask);
    vpVideoEl.addEventListener('ended', vpSyncStatusMask);
    vpVideoEl.addEventListener('seeking', vpSyncStatusMask);
    vpSyncStatusMask();
  }
  document.addEventListener('keydown', function(e) {
    if (currentPage !== 'video-player') return;
    if (e.key !== ' ' && e.code !== 'Space') return;
    var t = e.target;
    var tag = (t && t.tagName) ? t.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || (t && t.isContentEditable)) return;
    if (!vpVideoEl || !vpVideoEl.src || vpVideoEl.src === '' || vpVideoEl.src === 'about:blank') return;
    e.preventDefault();
    if (vpVideoEl.paused || vpVideoEl.ended) {
      var pp = vpVideoEl.play();
      if (pp && pp.catch) pp.catch(function() {});
    } else {
      vpVideoEl.pause();
    }
  });
  if (vpVideoEl) {
    vpVideoEl.addEventListener('click', function() {
      if (!vpVideoEl.src || vpVideoEl.src === '' || vpVideoEl.src === 'about:blank') return;
      if (vpVideoEl.paused || vpVideoEl.ended) {
        var pp = vpVideoEl.play();
        if (pp && pp.catch) pp.catch(function() {});
      } else {
        vpVideoEl.pause();
      }
    });
  }
  if (vpVideoEl && vpProgress) {
    function vpApplyProgressDrag() {
      if (!vpVideoEl || !vpProgress) return;
      if (!isFinite(vpVideoEl.duration) || vpVideoEl.duration <= 0) return;
      vpVideoEl.currentTime = parseFloat(vpProgress.value);
      if (vpTimeCurrent) vpTimeCurrent.textContent = vpFormatTime(vpVideoEl.currentTime);
    }
    vpProgress.addEventListener('pointerdown', function() { vpScrubbing = true; });
    vpProgress.addEventListener('pointerup', function() { vpScrubbing = false; vpApplyProgressDrag(); });
    vpProgress.addEventListener('pointercancel', function() { vpScrubbing = false; });
    vpProgress.addEventListener('input', function() {
      vpScrubbing = true;
      vpApplyProgressDrag();
      vpPaintProgress();
    });
    vpProgress.addEventListener('change', function() {
      vpScrubbing = false;
      vpApplyProgressDrag();
      vpPaintProgress();
    });
    vpProgress.addEventListener('keyup', function() { vpScrubbing = false; });
    vpProgress.addEventListener('blur', function() { vpScrubbing = false; });
  }
  var vpRatePopup = $('video-player-rate-popup');
  var vpVolumePopup = $('video-player-volume-popup');
  var vpVolumeSlider = $('video-player-volume-slider');
  function vpCloseVideoPopups(except) {
    if (vpRatePopup && vpRatePopup !== except) vpRatePopup.classList.remove('show');
    if (vpVolumePopup && vpVolumePopup !== except) vpVolumePopup.classList.remove('show');
  }
  if (vpVideoEl && vpRateBtn && vpRatePopup) {
    vpRateBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      vpCloseVideoPopups(vpRatePopup);
      vpRatePopup.classList.toggle('show');
    });
    var vpRateOptions = vpRatePopup.querySelectorAll('.vp-rate-option');
    for (var vi = 0; vi < vpRateOptions.length; vi++) {
      (function(opt) {
        opt.addEventListener('click', function(e) {
          e.stopPropagation();
          var r = parseFloat(opt.getAttribute('data-rate'));
          vpVideoEl.playbackRate = r;
          if (vpRateText) vpRateText.textContent = r + 'x';
          vpRatePopup.classList.remove('show');
        });
      })(vpRateOptions[vi]);
    }
  }
  if (vpVideoEl && vpVolumeBtn && vpVolumePopup) {
    vpVolumeBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      vpCloseVideoPopups(vpVolumePopup);
      vpVolumePopup.classList.toggle('show');
    });
    vpVideoEl.addEventListener('volumechange', vpUpdateVolumeIcon);
  }
  if (vpVideoEl && vpVolumeSlider) {
    vpVolumeSlider.addEventListener('input', function() {
      var vol = parseFloat(vpVolumeSlider.value);
      vpVideoEl.volume = vol;
      vpVideoEl.muted = vol === 0;
      vpUpdateVolumeIcon();
    });
  }
  (vpProgress ? vpProgress : null) && vpProgress.addEventListener('click', function(e) { e.stopPropagation(); });
  document.addEventListener('click', function() {
    vpCloseVideoPopups();
  });
  if (vpVideoEl && vpFullscreenBtn) {
    function vpToggleFullscreen() {
      var container = vpVideoEl.closest('.video-player-container') || document.documentElement;
      if (document.fullscreenElement) {
        if (document.exitFullscreen) document.exitFullscreen();
      } else {
        var req = container.requestFullscreen || container.webkitRequestFullscreen;
        if (req) req.call(container);
      }
    }
    vpFullscreenBtn.addEventListener('click', vpToggleFullscreen);
    document.addEventListener('fullscreenchange', function() {
      var icon = vpFullscreenBtn.querySelector('i');
      if (icon) icon.className = document.fullscreenElement ? 'fa-solid fa-compress' : 'fa-solid fa-expand';
      var container = vpVideoEl.closest('.video-player-container');
      if (container) container.classList.toggle('video-player-fullscreen', !!document.fullscreenElement);
    });
  }
  vpUpdatePlayIcon();
  vpUpdateVolumeIcon();
  var vpAutoHideBtn = $('video-player-auto-hide');
  var vpAutoHideOn = false;
  var vpHideTimer = null;
  function vpGetVpContainer() {
    return vpVideoEl ? (vpVideoEl.closest('.video-player-container') || document.documentElement) : null;
  }
  function vpShowControls() {
    var c = vpGetVpContainer();
    if (c) c.classList.remove('hide');
  }
  function vpScheduleAutoHide() {
    if (!vpAutoHideOn || !vpVideoEl || vpVideoEl.paused || vpVideoEl.ended) {
      vpShowControls();
      if (vpHideTimer) { clearTimeout(vpHideTimer); vpHideTimer = null; }
      return;
    }
    if (vpHideTimer) clearTimeout(vpHideTimer);
    vpHideTimer = setTimeout(function() {
      if (vpAutoHideOn && vpVideoEl && !vpVideoEl.paused && !vpVideoEl.ended) {
        var c = vpGetVpContainer();
        if (c) c.classList.add('hide');
      }
    }, 5000);
  }
  if (vpVideoEl && vpAutoHideBtn) {
    vpAutoHideBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      vpAutoHideOn = !vpAutoHideOn;
      vpAutoHideBtn.classList.toggle('on', vpAutoHideOn);
      vpScheduleAutoHide();
    });
    vpVideoEl.addEventListener('play', vpScheduleAutoHide);
    vpVideoEl.addEventListener('pause', vpScheduleAutoHide);
    vpVideoEl.addEventListener('ended', vpScheduleAutoHide);
    var vpHideTarget = vpGetVpContainer();
    if (vpHideTarget) {
      vpHideTarget.addEventListener('mousemove', function() {
        if (!vpAutoHideOn) return;
        vpShowControls();
        vpScheduleAutoHide();
      });
      vpHideTarget.addEventListener('keydown', function() {
        if (!vpAutoHideOn) return;
        vpShowControls();
        vpScheduleAutoHide();
      });
      var vpForwardHint = $('video-player-forward-hint');
      var vpDKeyDownAt = 0;
      var vpDSeekTimer = null;
      var vpDSeeking = false;
      var vpDPrevRate = 1;
      var vpDPrevPaused = false;
      document.addEventListener('keydown', function(e) {
        if (!vpVideoEl) return;
        var t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
        if (e.key === 'h' || e.key === 'H') {
          var vpContainer = vpVideoEl.closest('.video-player-container') || document.documentElement;
          if (document.fullscreenElement) {
            if (document.exitFullscreen) document.exitFullscreen();
          } else {
            var vpReq = vpContainer.requestFullscreen || vpContainer.webkitRequestFullscreen;
            if (vpReq) vpReq.call(vpContainer);
          }
          return;
        }
        if (e.key === 'v' || e.key === 'V') {
          if (vpVolumePopup) {
            vpCloseVideoPopups(vpVolumePopup);
            vpVolumePopup.classList.toggle('show');
          }
          return;
        }
        if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft' ||
            e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') {
          if (!vpVideoEl.src || vpVideoEl.src === '' || vpVideoEl.src === 'about:blank') return;
          e.preventDefault();
          if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') {
            vpVideoEl.currentTime = Math.max(0, vpVideoEl.currentTime - 5);
            return;
          }
          if (vpDKeyDownAt) return;
          vpDKeyDownAt = Date.now();
          vpDPrevRate = vpVideoEl.playbackRate;
          vpDPrevPaused = vpVideoEl.paused;
          vpDSeekTimer = setTimeout(function() {
            vpDSeeking = true;
            if (vpVideoEl.paused) {
              var pp = vpVideoEl.play();
              if (pp && pp.catch) pp.catch(function() {});
            }
            vpVideoEl.playbackRate = 2;
            if (vpForwardHint) vpForwardHint.classList.add('show');
          }, 350);
          return;
        }
      });
      document.addEventListener('keyup', function(e) {
        if (!vpVideoEl) return;
        if (e.key !== 'd' && e.key !== 'D' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        if (!vpDKeyDownAt) return;
        if (vpDSeekTimer) {
          clearTimeout(vpDSeekTimer);
          vpDSeekTimer = null;
        }
        var wasShort = !vpDSeeking;
        if (vpDSeeking) {
          vpDSeeking = false;
          vpVideoEl.playbackRate = vpDPrevRate;
          if (vpDPrevPaused && !vpVideoEl.paused) vpVideoEl.pause();
          if (vpForwardHint) vpForwardHint.classList.remove('show');
        }
        vpDKeyDownAt = 0;
        if (wasShort) {
          vpVideoEl.currentTime = Math.min(
            vpVideoEl.duration || vpVideoEl.currentTime,
            vpVideoEl.currentTime + 5
          );
        }
      });
    }
  }
  var fvZoomOut = $('fv-zoom-out');
  if (fvZoomOut) fvZoomOut.addEventListener('click', function() {
    var newZoom = Math.max(5, fileViewerZoom - 25);
    var ratio = newZoom / fileViewerZoom;
    fileViewerZoom = newZoom;
    fileViewerPanX *= ratio;
    fileViewerPanY *= ratio;
    updateFileViewerZoom();
  });
  var fvZoomReset = $('fv-zoom-reset');
  if (fvZoomReset) fvZoomReset.addEventListener('click', function() {
    fileViewerZoom = 100;
    updateFileViewerZoom();
  });
  var fvZoomIn = $('fv-zoom-in');
  if (fvZoomIn) fvZoomIn.addEventListener('click', function() {
    var newZoom = Math.min(1500, fileViewerZoom + 25);
    var ratio = newZoom / fileViewerZoom;
    fileViewerZoom = newZoom;
    fileViewerPanX *= ratio;
    fileViewerPanY *= ratio;
    updateFileViewerZoom();
  });
  var fvSaveBtn = $('file-viewer-save');
  if (fvSaveBtn) fvSaveBtn.addEventListener('click', function() {
    if (!window.electronAPI || !window.electronAPI.saveImageAs) return showToast('错误', 'API 不可用', 'error');
    if (!fileViewerCurrentPath) return showToast('提示', '暂无图片可保存', 'info');
    showToast('正在保存...', '', 'info', 3000);
    window.electronAPI.saveImageAs(fileViewerCurrentPath).then(function(result) {
      if (result && result.success) showToast('已另存为', result.filePath, 'success', 5000);
      else if (result && result.canceled) {}
      else showToast('保存失败', (result && result.error) || '未知错误', 'error', 5000);
    });
  });
  function dataUrlToBlob(dataUrl) {
    if (!dataUrl || dataUrl.indexOf(',') === -1) return null;
    var parts = dataUrl.split(',');
    var mime = (parts[0].match(/:(.*?);/) || [])[1] || 'application/octet-stream';
    var bstr = atob(parts[1]);
    var u8arr = new Uint8Array(bstr.length);
    for (var i = 0; i < bstr.length; i++) u8arr[i] = bstr.charCodeAt(i);
    return new Blob([u8arr], { type: mime });
  }
  var fvSubmitBtn = $('file-viewer-submit');
  if (fvSubmitBtn) fvSubmitBtn.addEventListener('click', function() {
    if (!window.electronAPI || !window.electronAPI.readImageFile) return showToast('错误', 'API 不可用', 'error');
    if (!fileViewerCurrentPath) return showToast('提示', '暂无图片可提交', 'info');
    if (!token) return showToast('提示', '请先登录', 'warning');
    showFolderPicker('work', null, { title: '提交到作业 - 请选择目标文件夹', confirmText: '提交' }).then(function(targetPath) {
      if (!targetPath) return;
      setGlobalProgress(true);
      window.electronAPI.readImageFile(fileViewerCurrentPath).then(function(res) {
        if (!res || !res.dataUrl) throw new Error((res && res.error) || '读取图片失败');
        var blob = dataUrlToBlob(res.dataUrl);
        if (!blob) throw new Error('图片数据解析失败');
        var fileName = (fileViewerCurrentPath.split(/[\\/]/).pop() || '截图.png');
        if (!/\.\w+$/.test(fileName)) fileName = fileName + '.png';
        return uploadSingleFile(blob, fileName, targetPath, 'work').then(function() {
          showToast('提交成功', '已提交到 ' + targetPath, 'success', 5000);
          if (typeof loadWorkTree === 'function') loadWorkTree();
        });
      }).catch(function(e) {
        showToast('提交失败', e.message || '未知错误', 'error', 5000, true);
      }).finally(function() {
        setGlobalProgress(false);
      });
    });
  });
  var fvEditBtn = $('file-viewer-edit');
  if (fvEditBtn) fvEditBtn.addEventListener('click', function() {
    if (!fileViewerCurrentPath) { showToast('提示', '暂无图片可编辑', 'info'); return; }
    if (window.electronAPI && window.electronAPI.imageEditorOpenPath) {
      window.electronAPI.imageEditorOpenPath(fileViewerCurrentPath).then(function(r) {
        if (r && r.ok === false) showToast('无法编辑', r.error || '打开图片编辑器失败', 'error', 4000);
      }).catch(function(e) { showToast('无法编辑', (e && e.message) || '打开图片编辑器失败', 'error', 4000); });
    } else {
      showToast('错误', 'API 不可用', 'error');
    }
  });
  var fvCloseBtn = $('file-viewer-close');
  if (fvCloseBtn) {
    fvCloseBtn.addEventListener('click', function() {
      if (API && API.setTitle) API.setTitle('作业上传系统');
      switchPage(fileViewerReturnPage || 'home');
    });
  }
  var fvBody = $('file-viewer-body');
  if (fvBody) {
    fvBody.addEventListener('wheel', function(e) {
      e.preventDefault();
      var rect = fvBody.getBoundingClientRect();
      var cx = rect.left + rect.width / 2;
      var cy = rect.top + rect.height / 2;
      var factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      var newZoom = Math.round(Math.max(5, Math.min(1500, fileViewerZoom * factor)));
      var ratio = newZoom / fileViewerZoom;
      fileViewerPanX = (e.clientX - cx) - ((e.clientX - cx) - fileViewerPanX) * ratio;
      fileViewerPanY = (e.clientY - cy) - ((e.clientY - cy) - fileViewerPanY) * ratio;
      fileViewerZoom = newZoom;
      updateFileViewerZoom();
    }, { passive: false });
    fvBody.addEventListener('pointerdown', function(e) {
      fileViewerDragging = true;
      fileViewerDragStartX = e.clientX;
      fileViewerDragStartY = e.clientY;
      fileViewerDragOrgX = fileViewerPanX;
      fileViewerDragOrgY = fileViewerPanY;
      var img = $('file-viewer-img');
      if (img) img.style.transition = 'none';
      e.preventDefault();
      try { fvBody.setPointerCapture(e.pointerId); } catch (err) {}
    });
    fvBody.addEventListener('pointermove', function(e) {
      if (!fileViewerDragging) return;
      fileViewerPanX = fileViewerDragOrgX + (e.clientX - fileViewerDragStartX);
      fileViewerPanY = fileViewerDragOrgY + (e.clientY - fileViewerDragStartY);
      applyFileViewerTransform();
    });
    fvBody.addEventListener('pointerup', function() {
      fileViewerDragging = false;
      var img = $('file-viewer-img');
      if (img) img.style.transition = '';
    });
    fvBody.addEventListener('pointercancel', function() {
      fileViewerDragging = false;
      var img = $('file-viewer-img');
      if (img) img.style.transition = '';
    });
    fvBody.addEventListener('dblclick', function(e) {
      if (e.target && e.target.id === 'file-viewer-img') {
        fileViewerZoom = 100;
        fileViewerPanX = 0;
        fileViewerPanY = 0;
        applyFileViewerTransform();
      }
    });
  }

  function closeTab(id, e) {
    e.stopPropagation();
    const idx = browserTabs.findIndex(t => t.id === id);
    if (idx === -1) return;
    const tab = browserTabs[idx];
    if (tab.webview && tab.webview.parentNode) {
      tab.webview.parentNode.removeChild(tab.webview);
    }
    browserTabs.splice(idx, 1);
    saveTabs();
    if (browserTabs.length === 0) {
      activeTabId = null;
      showHistory();
      return;
    }
    if (activeTabId === id) {
      const next = browserTabs[Math.min(idx, browserTabs.length - 1)];
      activeTabId = next.id;
      activateTab(activeTabId);
    }
    renderTabs();
  }

  function activateTab(id) {
    browserTabs.forEach(t => {
      if (t.webview) t.webview.style.display = 'none';
    });
    activeTabId = id;
    const tab = browserTabs.find(t => t.id === id);
    updateBrowserLaunchBtn(tab ? tab.url : '');
    setTimeout(tryAutoInjectZiAutoCorrect, 250);
    if (tab && tab.webview && tab.url) {
      tab.webview.style.display = '';
      $('browser-webview-container').style.display = '';
      if (!tab.webview.src || tab.webview.src === 'about:blank') tab.webview.src = tab.url;
      if (tab.url) {
        $('browser-url').value = tab.url;
      }
      $('browser-history').style.display = 'none';
      if (tab._loadFailed) {
        var ov = document.getElementById('browser-error-overlay');
        var tEl = document.getElementById('browser-error-title');
        var dEl = document.getElementById('browser-error-desc');
        if (ov && tEl && dEl) {
          tEl.textContent = '无法访问此页面';
          dEl.textContent = tab._loadFailedText;
          ov.style.display = 'flex';
        }
      } else {
        var hideOv = document.getElementById('browser-error-overlay');
        if (hideOv) hideOv.style.display = 'none';
      }
    } else {
      showHistory();
    }
    renderTabs();
  }

  function loadTab(url) {
    const wv = getActiveWebview();
    const historyEl = $('browser-history');
    if (wv) {
      wv.style.display = '';
      $('browser-webview-container').style.display = '';
      historyEl.style.display = 'none';
      if (url) {
        let fullUrl = url.replace(/`/g, '');
        if (!fullUrl.startsWith('http')) fullUrl = 'https://' + fullUrl;
        $('browser-url').value = fullUrl;
        console.log('[Browser] loadTab:', fullUrl);
        if (wv._loading) {
          console.log('[Browser] loadTab: stopping previous load');
          wv.stop();
        }
        wv._loading = true;
        if (!wv.src || wv.src === 'about:blank') {
          wv.setAttribute('src', fullUrl);
        } else {
          wv.loadURL(fullUrl);
        }
      }
    }
  }

  function showHistory() {
    browserTabs.forEach(t => {
      if (t.webview) t.webview.style.display = 'none';
    });
    $('browser-webview-container').style.display = 'none';
    $('browser-history').style.display = '';
    $('browser-url').value = '';
    renderHome();
  }
  function renderHome() {
    const el = $('browser-history');
    const hiddenSet = new Set(browserHomeHidden);
    function _homeDomain(u) {
      try { return new URL(u).hostname.replace(/^\.www\./, ''); } catch(e) { return u || ''; }
    }
    const _domainMap = {};
    browserHistory.forEach(function(h) {
      if (hiddenSet.has(h.url)) return;
      const dom = _homeDomain(h.url);
      const prev = _domainMap[dom];
      if (!prev || (h.count || 1) > (prev.count || 1)) {
        _domainMap[dom] = h;
      }
    });
    const items = Object.keys(_domainMap).map(function(k) { return _domainMap[k]; }).sort(function(a, b) { return (b.time || 0) - (a.time || 0); }).slice(0, 7);
    const total = items.length + 1;
    let html = '<div class="browser-home-grid" data-total="' + total + '">';
    items.forEach(function(h) {
      html += '<div class="browser-home-card" data-url="' + escapeHtml(h.url) + '">';
      html += '<div class="browser-home-icon">' + (h.favicon ? '<img src="' + escapeHtml(h.favicon) + '">' : '<i class="fa-solid fa-globe"></i>') + '</div>';
      html += '<button class="browser-home-del" data-url="' + escapeHtml(h.url) + '" title="删除"><i class="fa-solid fa-xmark"></i></button>';
      html += '<div class="browser-home-title">' + escapeHtml(h.title || h.url) + '</div></div>';
    });
    html += '<div class="browser-home-card browser-home-history" data-act="history"><div class="browser-home-icon"><i class="fa-solid fa-clock-rotate-left"></i></div><div class="browser-home-title">历史记录</div></div>';
    browserHomeCustom.forEach(function(c) {
      html += '<div class="browser-home-card browser-home-custom" data-url="' + escapeHtml(c.url) + '">';
      html += '<div class="browser-home-icon">' + (c.favicon ? '<img src="' + escapeHtml(c.favicon) + '">' : '<i class="fa-solid fa-globe"></i>') + '</div>';
      html += '<button class="browser-home-del browser-home-custom-del" data-url="' + escapeHtml(c.url) + '" title="删除"><i class="fa-solid fa-xmark"></i></button>';
      html += '<div class="browser-home-title">' + escapeHtml(c.title || c.url) + '</div></div>';
    });
    if (browserHomeCustom.length < 16) {
      html += '<div class="browser-home-card browser-home-add" data-act="add-custom"><div class="browser-home-icon"><i class="fa-solid fa-plus"></i></div><div class="browser-home-title">添加</div></div>';
    }
    html += '</div>';
    el.innerHTML = html;
    el.querySelectorAll('.browser-home-card[data-url]').forEach(function(card) {
      card.addEventListener('click', function() { browserNavigate(card.getAttribute('data-url')); });
    });
    const histCard = el.querySelector('.browser-home-history');
    if (histCard) histCard.addEventListener('click', function() { showFullHistory(); });
    const addCard = el.querySelector('.browser-home-add');
    if (addCard) addCard.addEventListener('click', promptAddCustom);
    el.querySelectorAll('.browser-home-custom-del').forEach(function(btn) {
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        const url = btn.getAttribute('data-url');
        showConfirm('确认删除该自定义标签页吗', '删除后将不再主页显示该标签页').then(function(ok) {
          if (!ok) return;
          browserHomeCustom = browserHomeCustom.filter(function(c) { return c.url !== url; });
          localStorage.setItem('browserHomeCustom', JSON.stringify(browserHomeCustom));
          renderHome();
        });
      });
    });
    el.querySelectorAll('.browser-home-del').forEach(function(btn) {
      if (btn.classList.contains('browser-home-custom-del')) return;
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        const url = btn.getAttribute('data-url');
        showConfirm('确认删除该标签页吗', '删除将不再主页显示该标签页\n可在"设置"-"浏览器"-"浏览器主页标签页"中拉回').then(function(ok) {
          if (!ok) return;
          if (browserHomeHidden.indexOf(url) === -1) browserHomeHidden.push(url);
          localStorage.setItem('browserHomeHidden', JSON.stringify(browserHomeHidden));
          renderHome();
        });
      });
    });
  }
  function promptAddCustom() {
    showPrompt('添加自定义标签页', '输入网址 如 https://example.com', '').then(function(url) {
      if (!url) return;
      url = url.trim();
      if (!url) return;
      if (!/^https?:\/\//i.test(url)) {
        if (url.includes('.') && !url.includes(' ')) {
          url = (url.startsWith('localhost') ? 'http://' : 'https://') + url;
        } else {
          showToast('请输入正确的网址', '', 'error', 3000);
          return;
        }
      }
      if (browserHomeCustom.some(function(c) { return c.url === url; })) {
        showToast('该网址已存在', '', 'warning', 3000);
        return;
      }
      if (browserHomeCustom.length >= 16) {
        showToast('最多添加16个自定义标签页', '', 'warning', 3000);
        return;
      }
      const item = { url: url, title: url, favicon: '' };
      browserHomeCustom.push(item);
      localStorage.setItem('browserHomeCustom', JSON.stringify(browserHomeCustom));
      renderHome();
      showToast('已添加', '', 'success', 2000);
      fetchCustomFavicon(item);
    });
  }
  function fetchCustomFavicon(item) {
    const wv = document.createElement('webview');
    wv.setAttribute('allowpopups', '');
    wv.setAttribute('partition', 'persist:browser');
    wv.src = item.url;
    wv.style.cssText = 'width:1px;height:1px;position:fixed;top:-100px;left:-100px;visibility:hidden;';
    document.body.appendChild(wv);
    let done = false;
    const cleanup = function() {
      if (done) return;
      done = true;
      try { if (wv.parentNode) wv.parentNode.removeChild(wv); } catch (e) {}
    };
    const timer = setTimeout(function() { cleanup(); }, 15000);
    wv.addEventListener('page-favicon-updated', function(e) {
      if (e.favicons && e.favicons.length > 0) {
        clearTimeout(timer);
        const fav = e.favicons.find(function(u) { return !/\.ico(\?|#|$)/i.test(u); }) || e.favicons[0];
        if (fav) {
          const ix = browserHomeCustom.findIndex(function(c) { return c.url === item.url; });
          if (ix !== -1) {
            browserHomeCustom[ix].favicon = fav;
            localStorage.setItem('browserHomeCustom', JSON.stringify(browserHomeCustom));
            renderHome();
          }
        }
        cleanup();
      }
    });
    wv.addEventListener('did-fail-load', function() { clearTimeout(timer); cleanup(); });
  }

  function showFullHistory() {
    browserTabs.forEach(t => {
      if (t.webview) t.webview.style.display = 'none';
    });
    $('browser-webview-container').style.display = 'none';
    $('browser-history').style.display = '';
    $('browser-url').value = '';
    renderHistory();
  }

  function renderHomeManageList() {
    const list = $('browser-home-manage-list');
    if (!list) return;
    const hidden = browserHomeHidden;
    if (!hidden.length) {
      list.innerHTML = '<div class="browser-home-manage-empty">暂无隐藏的标签页</div>';
      return;
    }
    let html = '';
    hidden.forEach(function(url) {
      const h = browserHistory.find(function(x) { return x.url === url; });
      html += '<div class="browser-home-manage-item">';
      html += '<div class="browser-home-manage-icon">' + (h && h.favicon ? '<img src="' + escapeHtml(h.favicon) + '">' : '<i class="fa-solid fa-globe"></i>') + '</div>';
      html += '<div class="browser-home-manage-title">' + escapeHtml((h && h.title) || url) + '</div>';
      html += '<button class="browser-home-manage-restore" data-url="' + escapeHtml(url) + '">拉回</button>';
      html += '</div>';
    });
    list.innerHTML = html;
    list.querySelectorAll('.browser-home-manage-restore').forEach(function(btn) {
      btn.addEventListener('click', function() {
        const url = btn.getAttribute('data-url');
        const ix = browserHomeHidden.indexOf(url);
        if (ix !== -1) browserHomeHidden.splice(ix, 1);
        localStorage.setItem('browserHomeHidden', JSON.stringify(browserHomeHidden));
        renderHomeManageList();
        renderHome();
      });
    });
  }
  function initBrowserHomeManage() {
    const btn = $('browser-home-manage-btn');
    const wrap = $('browser-home-manage-wrap');
    if (!btn || !wrap) return;
    btn.addEventListener('click', function() {
      renderHomeManageList();
      if (wrap.classList.contains('show')) { wrap.classList.remove('show'); return; }
      const r = btn.getBoundingClientRect();
      const w = wrap.offsetWidth || 380;
      const h = wrap.offsetHeight || 420;
      let left = r.left;
      if (left + w > window.innerWidth - 8) left = Math.max(8, window.innerWidth - w - 8);
      let top = r.bottom + 8;
      if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 8);
      wrap.style.left = left + 'px';
      wrap.style.top = top + 'px';
      wrap.classList.add('show');
    });
    const closeBtn = $('browser-home-manage-close');
    if (closeBtn) closeBtn.addEventListener('click', function() { wrap.classList.remove('show'); });
    document.addEventListener('click', function(e) {
      if (!wrap.classList.contains('show')) return;
      if (!wrap.contains(e.target) && !btn.contains(e.target)) {
        wrap.classList.remove('show');
      }
    });
  }

  // ========== 每次启动时的默认选项卡 ==========
  var startupTabOptions = [
    { page: 'home', name: '主页', icon: 'fa-house' },
    { page: 'search', name: '搜索作业', icon: 'fa-magnifying-glass' },
    { page: 'games', name: '游戏', icon: 'fa-gamepad' },
    { page: 'minecraft', name: 'Minecraft 启动器', icon: 'fa-compass' },
    { page: 'widgets', name: '工具', icon: 'fa-pen-ruler' },
    { page: 'custom-home', name: '自定义主页', icon: 'fa-object-group' },
    { page: 'vpn', name: 'VPN', icon: 'fa-sitemap' },
    { page: 'downloads', name: '下载列表', icon: 'fa-download' },
    { page: 'appearance', name: '个性化', icon: 'fa-brush' },
    { page: 'browser', name: '浏览器', icon: 'fa-globe' },
    { page: 'announcements', name: '公告', icon: 'fa-bullhorn' },
    { page: 'xxt', name: '学习通', icon: 'fa-graduation-cap' },
    { page: 'python', name: 'Python', icon: 'fa-brands fa-python' },
    { page: 'mmd', name: 'MMD模型', icon: 'fa-cubes' },
    { page: 'desktop-clone', name: '桌面分身', icon: 'fa-clone' },
    { page: 'settings', name: '设置', icon: 'fa-gear' }
  ];
  function startupTabName(p) {
    var i, f;
    for (i = 0; i < startupTabOptions.length; i++) {
      f = startupTabOptions[i];
      if (f.page === p) return f.name;
    }
    return '主页';
  }
  function renderStartupTabList() {
    const list = $('startup-tab-list');
    if (!list) return;
    const cur = localStorage.getItem('startupTab') || 'home';
    let html = '';
    startupTabOptions.forEach(function(t) {
      const on = t.page === cur;
      html += '<div class="browser-home-manage-item' + (on ? ' startup-tab-on' : '') + '" data-page="' + t.page + '" style="cursor:pointer;">';
      html += '<div class="browser-home-manage-icon"><i class="' + (t.icon.indexOf('fa-brands') === 0 ? t.icon : 'fa-solid ' + t.icon) + '"></i></div>';
      html += '<div class="browser-home-manage-title">' + t.name + '</div>';
      html += on ? '<i class="fa-solid fa-check" style="color:var(--theme);"></i>' : '';
      html += '</div>';
    });
    list.innerHTML = html;
    list.querySelectorAll('.browser-home-manage-item').forEach(function(item) {
      item.addEventListener('click', function() {
        const page = item.getAttribute('data-page');
        localStorage.setItem('startupTab', page);
        const curEl = $('startup-tab-current');
        if (curEl) curEl.textContent = startupTabName(page);
        hideStartTabWrap();
        renderStartupTabList();
        showToast('默认选项卡已变更', '下次启动时将打开' + startupTabName(page), 'success');
      });
    });
  }
  function initStartupTab() {
    const btn = $('startup-tab-btn');
    const wrap = $('startup-tab-wrap');
    if (!btn || !wrap) return;
    const curEl = $('startup-tab-current');
    if (curEl) curEl.textContent = startupTabName(localStorage.getItem('startupTab') || 'home');
    btn.addEventListener('click', function() {
      if (wrap.classList.contains('show')) { hideStartTabWrap(); return; }
      renderStartupTabList();
      wrap.classList.remove('closing');
      const r = btn.getBoundingClientRect();
      const w = wrap.offsetWidth || 240;
      const h = wrap.offsetHeight || 320;
      let left = r.left;
      if (left + w > window.innerWidth - 8) left = Math.max(8, r.right - w);
      let top = r.bottom + 8;
      if (top + h > window.innerHeight - 8) top = Math.max(8, Math.max(r.top - h - 8, window.innerHeight - h - 8));
      wrap.style.left = left + 'px';
      wrap.style.top = top + 'px';
      wrap.classList.add('show');
    });
    const closeBtn = $('startup-tab-close');
    if (closeBtn) closeBtn.addEventListener('click', hideStartTabWrap);
    document.addEventListener('click', function(e) {
      if (!wrap.classList.contains('show')) return;
      if (!wrap.contains(e.target) && !btn.contains(e.target)) hideStartTabWrap();
    });
  }
  function hideStartTabWrap() {
    const wrap = $('startup-tab-wrap');
    if (!wrap || !wrap.classList.contains('show') || wrap.classList.contains('closing')) return;
    wrap.classList.add('closing');
    wrap.addEventListener('animationend', function() {
      wrap.classList.remove('closing');
      wrap.classList.remove('show');
    }, { once: true });
  }

  function browserNavigate(input) {
    if (!input.trim()) return;
    let url = input.trim().replace(/`/g, '');
    // 外部私有协议 (steam://, tg://, magnet:? 等)
    if (/^[a-z][a-z0-9+.-]*:/i.test(url) && !/^https?:/i.test(url)) {
      window.electronAPI.openExternal(url);
      return;
    }
    if (!url.startsWith('http')) {
      if (url.includes('.') && !url.includes(' ')) {
        const isIP = /^(\d{1,3}\.){3}\d{1,3}(:\d+)?(\/.*)?$/.test(url);
        const isLocal = url.startsWith('localhost') || url.startsWith('127.');
        url = (isIP || isLocal ? 'http://' : 'https://') + url;
      } else {
        url = 'https://www.baidu.com/s?wd=' + encodeURIComponent(url);
      }
    }
    console.log('[Browser] navigate:', url);
    if (browserTabs.length === 0) newTab(url);
    else {
      const tab = browserTabs.find(t => t.id === activeTabId);
      if (tab) { tab.url = url; saveTabs(); renderTabs(); }
      loadTab(url);
    }
  }

  function saveXxtTabs() {}

  function getXxtWebview() {
    const tab = xxtTabs.find(t => t.id === xxtActiveTabId);
    return tab ? tab.webview : null;
  }

  var xxtChatUid = null;
  var xxtChatCxstudyPath = null;
  var xxtOfficialUrl = '';
  var xxtOfficialPreloadPath = '';
  var xxtOfficialFallback = false;
  var xxtMyPuid = '';
  var xxtMyUid = '';
  var xxtMyName = '';
  var easemobPuidMap = {};
  try { var savedPuidMap = localStorage.getItem('easemobPuidMap'); if (savedPuidMap) easemobPuidMap = JSON.parse(savedPuidMap); } catch(e) {}
  var disableShake = localStorage.getItem('disableShake') === 'true';
  var disableCall = localStorage.getItem('disableCall') === 'true';
  var showHomeTab = localStorage.getItem('showHomeTab') !== 'false';
  var enableSearchTab = localStorage.getItem('showSearchTab') === 'true';
  var showGamesTab = localStorage.getItem('showGamesTab') === 'true';
  var showMinecraftTab = localStorage.getItem('showMinecraftTab') !== 'false';
  var showWidgetsTab = localStorage.getItem('showWidgetsTab') !== 'false';
  var showCustomHomeTab = localStorage.getItem('showCustomHomeTab') !== 'false';
  var showAppearanceTab = localStorage.getItem('showAppearanceTab') !== 'false';
  var showBrowserTab = localStorage.getItem('showBrowserTab') !== 'false';
  var showAnnouncementsTab = localStorage.getItem('showAnnouncementsTab') !== 'false';
  var showXxtTab = localStorage.getItem('showXxtTab') !== 'false';
  var showPythonTab = localStorage.getItem('showPythonTab') !== 'false';
  var showMmdTab = localStorage.getItem('showMmdTab') !== 'false';
  var showVpnTab = localStorage.getItem('showVpnTab') === 'true';
  var limitMinSize = localStorage.getItem('limitMinSize') !== 'false';
  var _minWidth = parseInt(localStorage.getItem('customMinWidth') || '900');
  var _minHeight = parseInt(localStorage.getItem('customMinHeight') || '620');
  var pendingOutgoingCall = null;

  function initLogCapture() {
    var logContainer = $('log-output');
    if (!logContainer) return;
    if (logContainer._captureStarted) return;
    logContainer._captureStarted = true;
    var origLog = console.log;
    var origWarn = console.warn;
    var origError = console.error;
    function addLog(level, args) {
      var time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
      var msg = Array.from(args).map(function(a) {
        try { return typeof a === 'object' ? JSON.stringify(a, null, 2) : String(a); } catch(e) { return String(a); }
      }).join(' ');
      var color = level === 'error' ? '#e74c3c' : (level === 'warn' ? '#f39c12' : '#a0aec0');
      var line = '<div class="log-line"><span class="log-time">' + time + '</span> <span class="log-level" style="color:' + color + '">[' + level.toUpperCase() + ']</span> ' + escapeHtml(msg) + '</div>';
      logContainer.innerHTML += line;
      logContainer.scrollTop = logContainer.scrollHeight;
      if (logContainer.children.length > 500) {
        logContainer.removeChild(logContainer.firstChild);
      }
    }
    console.log = function() { addLog('log', arguments); origLog.apply(console, arguments); };
    console.warn = function() { addLog('warn', arguments); origWarn.apply(console, arguments); };
    console.error = function() { addLog('error', arguments); origError.apply(console, arguments); };
  }

  function escapeHtml(str) {
    var div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function applySidebarVisibility() {
    var showHomeTab = localStorage.getItem('showHomeTab') !== 'false';
    var enableSearchTab = localStorage.getItem('showSearchTab') === 'true';
    var showGamesTab = localStorage.getItem('showGamesTab') === 'true';
    var showMinecraftTab = localStorage.getItem('showMinecraftTab') !== 'false';
    var showWidgetsTab = localStorage.getItem('showWidgetsTab') !== 'false';
    var showCustomHomeTab = localStorage.getItem('showCustomHomeTab') !== 'false';
    var showAppearanceTab = localStorage.getItem('showAppearanceTab') !== 'false';
    var showBrowserTab = localStorage.getItem('showBrowserTab') !== 'false';
    var showAnnouncementsTab = localStorage.getItem('showAnnouncementsTab') !== 'false';
    var showXxtTab = localStorage.getItem('showXxtTab') !== 'false';
    var showPythonTab = localStorage.getItem('showPythonTab') !== 'false';
    var showMmdTab = localStorage.getItem('showMmdTab') !== 'false';
    var showVpnTab = localStorage.getItem('showVpnTab') === 'true';
    var homeBtn = document.querySelector('.sidebar-btn[data-page="home"]');
    var searchBtn = document.querySelector('.sidebar-btn[data-page="search"]');
    var gamesBtn = document.querySelector('.sidebar-btn[data-page="games"]');
    var appearanceBtn = document.querySelector('.sidebar-btn[data-page="appearance"]');
    var browserBtn = document.querySelector('.sidebar-btn[data-page="browser"]');
    var announcementsBtn = document.querySelector('.sidebar-btn[data-page="announcements"]');
    var xxtBtn = document.querySelector('.sidebar-btn[data-page="xxt"]');
    var minecraftBtn = document.querySelector('.sidebar-btn[data-page="minecraft"]');
    var widgetsBtn = document.querySelector('.sidebar-btn[data-page="widgets"]');
    var customHomeBtn = document.querySelector('.sidebar-btn[data-page="custom-home"]');
    var vpnBtn = document.querySelector('.sidebar-btn[data-page="vpn"]');
    if (homeBtn) homeBtn.style.display = showHomeTab ? '' : 'none';
    if (searchBtn) searchBtn.style.display = enableSearchTab ? '' : 'none';
    if (gamesBtn) gamesBtn.style.display = showGamesTab ? '' : 'none';
    if (appearanceBtn) appearanceBtn.style.display = showAppearanceTab ? '' : 'none';
    if (minecraftBtn) minecraftBtn.style.display = showMinecraftTab ? '' : 'none';
    if (widgetsBtn) widgetsBtn.style.display = showWidgetsTab ? '' : 'none';
    if (customHomeBtn) customHomeBtn.style.display = showCustomHomeTab ? '' : 'none';
    if (vpnBtn) vpnBtn.style.display = showVpnTab ? '' : 'none';
    if (browserBtn) browserBtn.style.display = showBrowserTab ? '' : 'none';
    if (announcementsBtn) announcementsBtn.style.display = showAnnouncementsTab ? '' : 'none';
    if (xxtBtn) xxtBtn.style.display = showXxtTab ? '' : 'none';
    var pythonBtn = document.querySelector('.sidebar-btn[data-page="python"]');
    var mmdBtn = document.querySelector('.sidebar-btn[data-page="mmd"]');
    if (pythonBtn) pythonBtn.style.display = showPythonTab ? '' : 'none';
    if (mmdBtn) mmdBtn.style.display = showMmdTab ? '' : 'none';
  }
  window.applySidebarVisibility = applySidebarVisibility;

  function createXxtChatWebview(tab) {
    var host = $('xxt-chat-panel');
    if (!host) return;
    Promise.all([
      API.getXxtChatUrl ? API.getXxtChatUrl() : Promise.resolve(''),
      API.getXxtChatPreloadPath ? API.getXxtChatPreloadPath() : Promise.resolve('')
    ]).then(function(res) {
      xxtOfficialUrl = res[0] || '';
      xxtOfficialPreloadPath = res[1] || '';
      var webview = $('xxt-official-webview');
      if (!webview) {
        webview = document.createElement('webview');
        webview.id = 'xxt-official-webview';
        webview.setAttribute('allowpopups', '');
        webview.setAttribute('partition', 'persist:xxt');
        webview.setAttribute('webpreferences', 'contextIsolation=no');
        if (xxtOfficialPreloadPath) {
          webview.setAttribute('preload', 'file:///' + xxtOfficialPreloadPath.replace(/\\/g, '/'));
        }
        webview.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;z-index:10;background:#fff;';
        webview.addEventListener('dom-ready', function() {
          if (tab.webview === webview) tab.webviewOfficialReady = true;
          xxtOfficialFallback = false;
          webview.style.display = '';
          try { webview.setUserAgent(XxtUA); } catch(e) {}
          try { API.registerXxtWebview(webview.getWebContentsId()); } catch(e) {}
          updateXxtNavButtons();
        });
        webview.addEventListener('did-fail-load', function(e) {
          if (e && e.errorCode === -3) return; // ERR_ABORTED：正常取消导航
          fallbackToLegacyXxtChat('did-fail-load ' + (e && e.errorCode) + ' ' + (e && e.errorDescription));
        });
        webview.addEventListener('console-message', function(e) {
          if (e && e.level >= 2) console.log('[XXT-OfficialPage]', e.message);
        });
        host.insertBefore(webview, host.firstChild);
      }
      webview.style.display = xxtOfficialFallback ? 'none' : '';
      tab.webview = webview;
      console.log('[XXT-Chat] official page url:', xxtOfficialUrl, 'preload:', xxtOfficialPreloadPath);
      tryLoadCxstudyChat(tab);
    }).catch(function(err) {
      console.error('[XXT-Chat] 官方页面服务启动失败:', err);
      fallbackToLegacyXxtChat(err && err.message);
    });
  }

  function tryLoadCxstudyChat(tab) {
    if (!xxtOfficialUrl) {
      fallbackToLegacyXxtChat('未获取到本地官方页服务地址');
      return;
    }
    var hash = '#/message';
    var chatUrl = xxtOfficialUrl + hash;
    console.log('[XXT-Chat] loading:', chatUrl);
    if (tab && tab.webview) {
      if (tab.webview.src !== chatUrl) tab.webview.src = chatUrl;
      tab.url = chatUrl;
      tab.webviewOfficialReady = false;
      var checkTimer = setTimeout(function() {
        if (!tab.webviewOfficialReady) fallbackToLegacyXxtChat('官方页面加载超时');
      }, 10000);
      tab.webview.addEventListener('dom-ready', function() { clearTimeout(checkTimer); }, { once: true });
    }
  }

  function syncXxtOfficialUser() {
    if (API && API.setXxtOfficialUser) {
      API.setXxtOfficialUser({ uid: xxtMyUid || '', puid: xxtMyPuid || '', name: xxtMyName || '', avatar: '' }).catch(function() {});
    }
  }

  function createXxtWebview(tab, activate) {
    if (tab.isChat) { createXxtChatWebview(tab); return; }
    const container = $('xxt-webview-container');
    if (!container) return;
    const webview = document.createElement('webview');
    webview.id = 'xxt-webview-' + tab.id;
    webview.setAttribute('allowpopups', '');
    webview.setAttribute('partition', 'persist:xxt');
    webview.setAttribute('useragent', XxtUA);
    if (xxtPreloadPath) {
      webview.setAttribute('preload', 'file:///' + xxtPreloadPath.replace(/\\/g, '/'));
    }
    webview.setAttribute('webpreferences', 'contextIsolation=no');
    webview.style.cssText = 'width:100%;height:100%;position:absolute;top:0;left:0;';
    webview.style.display = activate ? '' : 'none';
    tab.webview = webview;
    webview.addEventListener('dom-ready', () => {
      try { API.registerXxtWebview(webview.getWebContentsId()); } catch (e) {}
    });
    container.appendChild(webview);
    webview.addEventListener('dom-ready', () => {
      try { webview.setUserAgent(XxtUA); } catch (e) {}
      webview.insertCSS(`
        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: #888; border-radius: 3px; }
        ::-webkit-scrollbar-thumb:hover { background: #555; }
      `).catch(function(err){console.error('[XXT] insertCSS error:',err);});
      updateXxtNavButtons();
    });
    setupXxtWebviewEvents(webview, tab.id);
    if (activate && tab.url && tab.url !== 'about:blank') {
      webview.src = tab.url;
    }
  }

  function setupXxtWebviewEvents(webview, tabId) {
    webview.addEventListener('did-start-loading', () => {
      if (tabId === xxtActiveTabId) setGlobalProgress(true);
    });
    webview.addEventListener('did-stop-loading', () => {
      if (tabId === xxtActiveTabId) setGlobalProgress(false);
      updateXxtNavButtons();
    });
    webview.addEventListener('did-navigate', (e) => {
      updateXxtTabUrl(tabId, e.url);
      updateXxtNavButtons();
      if (/passport2\.chaoxing\.com/.test(e.url)) {
        console.log('[XXT] Redirected to passport2, auto-logout');
        xxtAutoLogout();
        return;
      }
      if (e.url !== 'about:blank') {
        const tab = xxtTabs.find(t => t.id === tabId);
        if (tab) tab._wasLoaded = true;
      }
    });
    webview.addEventListener('did-navigate-in-page', (e) => { if (e.isMainFrame) updateXxtTabUrl(tabId, e.url); });
    webview.addEventListener('page-title-updated', (e) => {
      const tab = xxtTabs.find(t => t.id === tabId);
      if (tab) { tab.title = e.title; saveXxtTabs(); renderXxtTabs(); }
    });
    webview.addEventListener('page-favicon-updated', (e) => {
      if (e.favicons && e.favicons.length > 0) {
        // 学习通网站 favicon.ico 普遍 404，优先取非 .ico 的有效图标，避免无效请求
        var fav = e.favicons.find(function(u) { return !/\.ico(\?|#|$)/i.test(u); }) || '';
        const tab = xxtTabs.find(t => t.id === tabId);
        if (tab && fav) { tab.favicon = fav; saveXxtTabs(); renderXxtTabs(); }
      }
    });
    webview.addEventListener('will-navigate', (e) => {
      if (/^(jsbridge|cxstudy):\/\//.test(e.url)) { e.preventDefault(); return; }
      if (/^(bytedance|lark|feishu|snssdk|douyin):\/\//i.test(e.url)) {
        e.preventDefault();
        showToast('链接已拦截', e.url.split('://')[0] + ':// 协议无法打开', 'warning', 4000);
        return;
      }
    });
    webview.addEventListener('new-window', (e) => {
      console.log('[XXT] new-window event:', e.url, 'disposition:', e.disposition);
      e.preventDefault();
      var url = e.url;
      if (!url || url === 'about:blank' || url === 'about:blank#blocked') {
        console.log('[XXT] new-window empty url, skipped');
        return;
      }
      if (/^(jsbridge|cxstudy):\/\//.test(url)) return;
      xxtNewTab(url);
    });
    webview.addEventListener('media-started-playing', () => {
      const tab = xxtTabs.find(t => t.id === tabId);
      if (tab) { tab.audible = true; renderXxtTabs(); }
    });
    webview.addEventListener('media-paused', () => {
      const tab = xxtTabs.find(t => t.id === tabId);
      if (tab) { tab.audible = false; renderXxtTabs(); }
    });
    webview.addEventListener('console-message', (e) => {
      if (e.message.startsWith('[WebViewClick]')) {
        var ctxMenu = document.getElementById('app-context-menu');
        if (ctxMenu) ctxMenu.remove();
      }
      if (e.message.startsWith('[ChMusic]')) {
        var chmList2 = [];
        try { chmList2 = JSON.parse(e.message.substring('[ChMusic]'.length)) || []; } catch (em2) {}
        if (window.chMusicUpdateSource) window.chMusicUpdateSource(tabId, chmList2);
      }
    });
  }

  function updateXxtTabUrl(tabId, url) {
    if (url === 'about:blank') return;
    const tab = xxtTabs.find(t => t.id === tabId);
    if (tab) { tab.url = url; saveXxtTabs(); renderXxtTabs(); }
  }

  function xxtNewTab(url) {
    const id = Date.now();
    const cleanUrl = url ? url.replace(/`/g, '') : '';
    const tab = { id, url: cleanUrl, title: '学习通' };
    xxtTabs.push(tab);
    xxtActiveTabId = id;
    hideXxtChatPanel();
    createXxtWebview(tab, true);
    saveXxtTabs();
    renderXxtTabs();
    if (url) {
      var el = $('xxt-webview-container'); if (el) el.style.display = '';
      el = $('xxt-history'); if (el) el.style.display = 'none';
    }
  }

  async function xxtAutoLogout() {
    console.log('[XXT] Auto-logout: clearing session and tabs');
    xxtLoggedIn = false;
    pendingEasemobCreds = null;
    if (easemobConn) { try { easemobConn.close(); } catch (e) {} easemobConn = null; }
    easemobReady = false;
    easemobConversations = [];
    easemobActiveConvId = null;
    easemobMessages = {};
    try { localStorage.removeItem('easemobMessages'); } catch(e) {}
    API.clearEasemobCredentials();
    await API.xxtLogout();
    xxtTabs.forEach(t => { if (t.webview && t.webview.id !== 'xxt-official-webview' && t.webview.parentNode) t.webview.parentNode.removeChild(t.webview); });
    xxtTabs = [];
    xxtActiveTabId = null;
    hideXxtChatPanel();
    $('xxt-browser-container').style.display = 'none';
    $('xxt-placeholder').style.display = '';
    $('xxt-open-btn').disabled = false;
    $('xxt-open-btn').style.opacity = '1';
    const xxtInfo = $('xxt-learning-info');
    if (xxtInfo && xxtInfo.dataset.hasData) {
      xxtInfo.style.display = 'block';
    }
    renderXxtTabs();
  }

  function closeXxtTab(id, e) {
    e.stopPropagation();
    const idx = xxtTabs.findIndex(t => t.id === id);
    if (idx === -1) return;
    const tab = xxtTabs[idx];
    if (tab.isDefault) return; // 默认选项卡不允许关闭
    if (tab.isChat) {
      hideXxtChatPanel();
      if (tab.webview && tab.webview.id === 'xxt-official-webview') {
        tab.webview.src = 'about:blank';
      } else if (tab.webview && tab.webview.parentNode) {
        tab.webview.parentNode.removeChild(tab.webview);
      }
      easemobActiveConvId = null;
    } else if (tab.webview && tab.webview.parentNode) {
      tab.webview.parentNode.removeChild(tab.webview);
    }
    xxtTabs.splice(idx, 1);
    saveXxtTabs();
    if (xxtTabs.length === 0) {
      xxtActiveTabId = null;
      $('xxt-browser-container').style.display = 'none';
      $('xxt-placeholder').style.display = '';
      if ($('xxt-learning-info').dataset.hasData) {
        $('xxt-learning-info').style.display = 'block';
      }
      $('xxt-open-btn').disabled = false;
      $('xxt-open-btn').style.opacity = '1';
      return;
    }
    if (xxtActiveTabId === id) {
      const next = xxtTabs[Math.min(idx, xxtTabs.length - 1)];
      xxtActiveTabId = next.id;
      activateXxtTab(xxtActiveTabId);
    }
    renderXxtTabs();
  }

  function activateXxtTab(id) {
    xxtTabs.forEach(t => { if (t.webview) t.webview.style.display = 'none'; });
    xxtActiveTabId = id;
    const tab = xxtTabs.find(t => t.id === id);
    if (tab && tab.isChat) {
      showXxtChatPanel();
      if (!tab.webview) {
        createXxtChatWebview(tab);
      } else if (!xxtOfficialFallback) {
        tab.webview.style.display = '';
        if (!tab.webview.src || tab.webview.src === 'about:blank') {
          tryLoadCxstudyChat(tab);
        }
      }
    } else if (tab && tab.webview && tab.url) {
      hideXxtChatPanel();
      tab.webview.style.display = '';
      if (!tab.webview.src || tab.webview.src === 'about:blank') {
        tab.webview.src = tab.url;
      }
    }
    renderXxtTabs();
    updateXxtNavButtons();
  }

  function renderXxtTabs() {
    const tabsEl = $('xxt-tabs');
    if (!tabsEl) return;
    tabsEl.innerHTML = xxtTabs.map(t => {
      var iconHtml = t.isChat ? '<i class="fa-solid fa-comments browser-tab-icon-default"></i>' : (t.favicon ? '<img class="browser-tab-icon" src="' + escapeHtml(t.favicon) + '">' : '<i class="fa-solid fa-graduation-cap browser-tab-icon-default"></i>');
      var closeHtml = t.isDefault ? '' : '<span class="tab-close">×</span>';
      return '<div class="xxt-tab' + (t.id === xxtActiveTabId ? ' active' : '') + '" data-id="' + t.id + '" draggable="true">'
        + iconHtml
        + '<span class="tab-title">' + escapeHtml(t.title || '学习通') + '</span>'
        + '<span class="xxt-tab-audio' + (t.audible ? ' audible' : '') + '"><i class="fa-solid fa-volume-high"></i></span>'
        + closeHtml
        + '</div>';
    }).join('');
    tabsEl.onclick = (e) => {
      const closeBtn = e.target.closest('.tab-close');
      if (closeBtn) {
        e.stopPropagation();
        closeXxtTab(parseInt(closeBtn.parentElement.dataset.id), e);
        return;
      }
      const tab = e.target.closest('.xxt-tab');
      if (tab) activateXxtTab(parseInt(tab.dataset.id));
    };
    tabsEl.onwheel = (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        tabsEl.scrollLeft += e.deltaY;
      }
    };
  }

  function updateXxtNavButtons() {
    const wv = getXxtWebview();
    const backBtn = $('xxt-nav-back');
    const fwdBtn = $('xxt-nav-forward');
    var canBack = false, canFwd = false;
    try { if (wv) canBack = wv.canGoBack(); } catch (e) {}
    try { if (wv) canFwd = wv.canGoForward(); } catch (e) {}
    if (backBtn) backBtn.disabled = !canBack;
    if (fwdBtn) fwdBtn.disabled = !canFwd;
  }

  function xxtShowConfirm(msg, title) {
    return new Promise((resolve) => {
      const modal = $('xxt-confirm-modal');
      const titleEl = $('xxt-confirm-title');
      const msgEl = $('xxt-confirm-msg');
      const okBtn = $('xxt-confirm-ok');
      const cancelBtn = $('xxt-confirm-cancel');
      if (!modal) { resolve(false); return; }
      titleEl.textContent = title || '确认';
      msgEl.textContent = msg;
      modal.style.display = 'flex';
      const cleanup = (result) => {
        modal.style.display = 'none';
        okBtn.onclick = null;
        cancelBtn.onclick = null;
        resolve(result);
      };
      okBtn.onclick = () => cleanup(true);
      cancelBtn.onclick = () => cleanup(false);
    });
  }

  function initXxt() {
    if (!easemobChatStarted) {
      easemobChatStarted = true;
      initEasemobChat();
    }
    if (xxtTabs.length > 0) {
      $('xxt-placeholder').style.display = 'none';
      $('xxt-learning-info').style.display = 'none';
      $('xxt-browser-container').style.display = '';
      renderXxtTabs();
      if (xxtActiveTabId) activateXxtTab(xxtActiveTabId);
    } else {
      API.xxtCheckCookies().then(hasCookies => {
        if (hasCookies) {
          console.log('[XXT] Has cookies, auto-creating tabs');
          $('xxt-placeholder').style.display = 'none';
          $('xxt-learning-info').style.display = 'none';
          $('xxt-browser-container').style.display = '';
          const urls = ['https://mooc2-ans.chaoxing.com/visit/interaction', 'https://homepage.chaoxing.com', 'https://i.chaoxing.com/', 'https://groupyd2.chaoxing.com/pc/activity/activityList', 'https://pan-yz.chaoxing.com/pcuserpan/index'];
          const labels = ['课程', '首页', '空间', '笔记', '云盘'];
          urls.forEach((url, i) => {
            const id = Date.now() + i;
            const tab = { id, url, title: labels[i] || '学习通', isDefault: true };
            xxtTabs.push(tab);
            createXxtWebview(tab, i === 0);
            if (i === 0) xxtActiveTabId = id;
          });
          const chatId = Date.now() + 5;
          const chatTab = { id: chatId, url: '', title: '消息(Beta)', isChat: true, isDefault: true };
          xxtTabs.push(chatTab);
          createXxtChatWebview(chatTab);
          renderXxtTabs();
        } else {
          const xxtInfo = $('xxt-learning-info');
          if (xxtInfo && xxtInfo.dataset.hasData) {
            xxtInfo.style.display = 'block';
          }
        }
      });
    }
    const btn = $('xxt-open-btn');
    if (btn) btn.onclick = () => API.openXxtWindow();
    const logoutBtn = $('xxt-logout-btn');
    if (logoutBtn) {
      logoutBtn.onclick = async () => {
        const ok = await xxtShowConfirm('确定要退出学习通登录吗？', '退出登录');
        if (!ok) return;
        xxtLoggedIn = false;
        pendingEasemobCreds = null;
        if (easemobConn) { try { easemobConn.close(); } catch (e) {} easemobConn = null; }
        easemobReady = false;
        easemobConversations = [];
        easemobActiveConvId = null;
        easemobMessages = {};
        try { localStorage.removeItem('easemobMessages'); } catch(e) {}
        API.clearEasemobCredentials();
        await API.xxtLogout();
        xxtTabs.forEach(t => { if (t.webview && t.webview.id !== 'xxt-official-webview' && t.webview.parentNode) t.webview.parentNode.removeChild(t.webview); });
        xxtOfficialFallback = false;
        var oldOfficialWv = $('xxt-official-webview');
        if (oldOfficialWv) { try { oldOfficialWv.src = 'about:blank'; } catch(e) {} }
        xxtTabs = [];
        xxtActiveTabId = null;
        hideXxtChatPanel();
        $('xxt-browser-container').style.display = 'none';
        $('xxt-placeholder').style.display = '';
        $('xxt-open-btn').disabled = false;
        $('xxt-open-btn').style.opacity = '1';
        const xxtInfo = $('xxt-learning-info');
        if (xxtInfo && xxtInfo.dataset.hasData) {
          xxtInfo.style.display = 'block';
        }
        renderXxtTabs();
      };
    }
    $('xxt-nav-back').onclick = () => { const wv = getXxtWebview(); if (wv && wv.canGoBack()) wv.goBack(); };
    $('xxt-nav-forward').onclick = () => { const wv = getXxtWebview(); if (wv && wv.canGoForward()) wv.goForward(); };
    $('xxt-nav-refresh').onclick = () => { const wv = getXxtWebview(); if (wv) wv.reload(); };

    var xxtTabsEl = $('xxt-tabs');
    if (!initXxt._dragSetupDone) {
      initXxt._dragSetupDone = true;
      var xxtDragTabId = null;
      var xxtDropIndicator = null;
    function getXxtDropIndicator() {
      if (!xxtDropIndicator) {
        xxtDropIndicator = document.createElement('div');
        xxtDropIndicator.className = 'browser-tab-drop-indicator';
        xxtDropIndicator.style.cssText = 'width:3px;background:var(--theme,#4a9eff);border-radius:2px;flex-shrink:0;display:none;align-self:stretch;margin:4px 0;box-shadow:0 0 6px var(--theme,#4a9eff);transition:all 0.1s;';
      }
      return xxtDropIndicator;
    }
    function showXxtDropIndicatorAt(tabEl, after) {
      var indicator = getXxtDropIndicator();
      if (after) {
        tabEl.parentNode.insertBefore(indicator, tabEl.nextSibling);
      } else {
        tabEl.parentNode.insertBefore(indicator, tabEl);
      }
      indicator.style.display = '';
    }
    function hideXxtDropIndicator() {
      var indicator = getXxtDropIndicator();
      if (indicator.parentNode) indicator.parentNode.removeChild(indicator);
      indicator.style.display = 'none';
    }
    xxtTabsEl.addEventListener('dragstart', function(e) {
      var tab = e.target.closest('.xxt-tab');
      if (!tab) return;
      xxtDragTabId = parseInt(tab.dataset.id);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/x-xxt-tab-id', xxtDragTabId);
      tab.style.opacity = '0.5';
    });
    xxtTabsEl.addEventListener('dragend', function(e) {
      var tab = e.target.closest('.xxt-tab');
      if (tab) tab.style.opacity = '';
      xxtDragTabId = null;
      hideXxtDropIndicator();
    });
    xxtTabsEl.addEventListener('dragover', function(e) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      var tabEls = xxtTabsEl.querySelectorAll('.xxt-tab');
      if (tabEls.length === 0) { hideXxtDropIndicator(); return; }
      var x = e.clientX;
      var found = false;
      for (var i = 0; i < tabEls.length; i++) {
        var tr = tabEls[i].getBoundingClientRect();
        var mid = tr.left + tr.width / 2;
        if (x < mid) {
          showXxtDropIndicatorAt(tabEls[i], false);
          found = true;
          break;
        }
      }
      if (!found) {
        showXxtDropIndicatorAt(tabEls[tabEls.length - 1], true);
      }
    });
    xxtTabsEl.addEventListener('dragleave', function(e) {
      if (!xxtTabsEl.contains(e.relatedTarget)) {
        hideXxtDropIndicator();
      }
    });
    xxtTabsEl.addEventListener('drop', function(e) {
      e.preventDefault();
      hideXxtDropIndicator();
      var tabId = e.dataTransfer.getData('text/x-xxt-tab-id');
      if (tabId) {
        tabId = parseInt(tabId);
        var fromIdx = xxtTabs.findIndex(function(t) { return t.id === tabId; });
        if (fromIdx === -1) return;
        var tabEls = xxtTabsEl.querySelectorAll('.xxt-tab');
        var toIdx = xxtTabs.length - 1;
        var x = e.clientX;
        for (var i = 0; i < tabEls.length; i++) {
          var tr = tabEls[i].getBoundingClientRect();
          var mid = tr.left + tr.width / 2;
          if (x < mid) { toIdx = i; break; }
        }
        if (toIdx > fromIdx) toIdx--;
        if (toIdx !== fromIdx) {
          var moved = xxtTabs.splice(fromIdx, 1)[0];
          xxtTabs.splice(toIdx, 0, moved);
          saveXxtTabs();
          renderXxtTabs();
        }
        return;
      }
    });
    }
  }

  API.onXxtOpenNewTab((url) => {
    console.log('[XXT] onXxtOpenNewTab:', url);
    if (xxtTabs.length === 0) {
      var el = $('xxt-placeholder'); if (el) el.style.display = 'none';
      el = $('xxt-learning-info'); if (el) el.style.display = 'none';
      el = $('xxt-browser-container'); if (el) el.style.display = '';
    }
    xxtNewTab(url);
  });

  API.onXxtLoginState((state) => {
    const btn = $('xxt-open-btn');
    const sidebarBtn = document.querySelector('.sidebar-btn[data-page="xxt"]');
    if (btn) { btn.disabled = state; btn.style.opacity = state ? '0.5' : '1'; }
    if (sidebarBtn) { sidebarBtn.disabled = state; sidebarBtn.style.opacity = state ? '0.5' : '1'; }
  });

  API.onXxtLoginSuccess((urls) => {
    console.log('[XXT] onXxtLoginSuccess received urls:', urls);
    justLoggedIn = true;
    setTimeout(() => { justLoggedIn = false; }, 3000);
    $('xxt-placeholder').style.display = 'none';
    $('xxt-learning-info').style.display = 'none';
    $('xxt-browser-container').style.display = '';
    xxtTabs.forEach(t => { if (t.webview && t.webview.id !== 'xxt-official-webview' && t.webview.parentNode) t.webview.parentNode.removeChild(t.webview); });
    xxtTabs = [];
    xxtActiveTabId = null;
    const labels = ['课程', '首页', '空间'];
    urls.forEach((url, i) => {
      const id = Date.now() + i;
      const tab = { id, url, title: labels[i] || '学习通', isDefault: true };
      xxtTabs.push(tab);
      createXxtWebview(tab, i === 0);
      if (i === 0) xxtActiveTabId = id;
    });
    const extraUrls = ['https://groupyd2.chaoxing.com/pc/activity/activityList', 'https://pan-yz.chaoxing.com/pcuserpan/index'];
    const extraLabels = ['笔记', '云盘'];
    extraUrls.forEach((url, i) => {
      const id = Date.now() + urls.length + i;
      const tab = { id, url, title: extraLabels[i] || '学习通', isDefault: true };
      xxtTabs.push(tab);
      createXxtWebview(tab, false);
    });
    const chatId = Date.now() + urls.length + 2;
    const chatTab = { id: chatId, url: '', title: '消息(Beta)', isChat: true, isDefault: true };
    xxtTabs.push(chatTab);
    createXxtChatWebview(chatTab);
    renderXxtTabs();
    xxtLoggedIn = true;
    tryConnectEasemobAfterLogin();
    // 兜底：5秒后仍未收到凭据则主动获取学习信息并连接环信
    setTimeout(function() {
      if (easemobReady || pendingEasemobCreds) return;
      console.log('[Easemob] 登录后5秒仍未收到凭据，主动尝试连接...');
      var nameEl = $('xxt-learning-name');
      var accEl = $('xxt-learning-account');
      var pwdEl = $('xxt-learning-password');
      var realName = nameEl ? nameEl.textContent : '';
      var account = accEl ? accEl.dataset.realValue || accEl.textContent : '';
      var password = pwdEl ? pwdEl.dataset.realValue || pwdEl.textContent : '';
      if (account && password && account !== '-' && password !== '-') {
        console.log('[Easemob] 使用已缓存的学习信息调用 SSO...');
        API.xxtSsoLoginSync({ username: account, password: password }).then(function(r) {
          if (r && r.huanxinId && r.hxToken) {
            console.log('[Easemob] 兜底 SSO 成功，开始连接');
            easemobLoginWithCredentials(r.huanxinId, r.hxToken);
          } else if (r && r.imAccount && r.imAccount.username && r.imAccount.password) {
            console.log('[Easemob] 兜底 SSO 返回 imAccount，直接连接:', r.imAccount.username);
            easemobConnect(r.imAccount.username, r.imAccount.password, true).then(function() {
              loadEasemobConversations();
              showToast('消息已连接', '环信消息服务已就绪', 'success', 2000);
            }).catch(function(err) {
              console.error('[Easemob] imAccount 连接失败:', err);
            });
          } else {
            console.log('[Easemob] 兜底 SSO 失败:', JSON.stringify(r).substring(0, 200));
          }
        }).catch(function(e) { console.error('[Easemob] 兜底 SSO 异常:', e); });
      } else {
        console.log('[Easemob] 无缓存的学习信息，无法兜底连接');
      }
    }, 5000);
  });

  API.onEasemobCredentials(function(creds) {
    console.log('[Easemob] 收到主进程转发的凭据:', creds.huanxinId || (creds.imAccount && creds.imAccount.username));
    if (creds && creds.huanxinId && creds.hxToken) {
      pendingEasemobCreds = creds;
      console.log('[Easemob] 凭据已保存，等待学习通登录后再连接');
      tryConnectEasemobAfterLogin();
    } else if (creds && creds.imAccount && creds.imAccount.username && creds.imAccount.password) {
      console.log('[Easemob] 收到 imAccount 凭据，直接连接');
      easemobConnect(creds.imAccount.username, creds.imAccount.password, true).then(function() {
        loadEasemobConversations();
        showToast('消息已连接', '环信消息服务已就绪', 'success', 2000);
      }).catch(function(err) {
        console.error('[Easemob] imAccount 连接失败:', err);
      });
    }
  });

  function syncXxtLearningInfo(realName, unitText, data) {
    const el = $('xxt-learning-info');
    if (!el) return;
    const items = [
      { id: 'xxt-learning-name', val: realName },
      { id: 'xxt-learning-unit', val: unitText },
      { id: 'xxt-learning-account', val: data.account || '-' },
      { id: 'xxt-learning-password', val: data.password || '-' }
    ];
    items.forEach(item => {
      const span = $(item.id);
      if (span) { span.textContent = item.val; span.dataset.realValue = item.val; }
    });
    el.dataset.hasData = '1';
    $('xxt-learning-info-data-row').style.display = '';
    $('xxt-learning-info-no-data-row').style.display = 'none';
    if (xxtTabs.length === 0) el.style.display = 'block';
    toggleXxtLearningSensitive(true);
    el.querySelectorAll('.copy-btn').forEach(btn => {
      btn.onclick = () => {
        const type = btn.dataset.copy;
        let text = '';
        if (type === 'unit') text = $('xxt-learning-unit').dataset.realValue || '';
        else if (type === 'account') text = $('xxt-learning-account').dataset.realValue || '';
        else if (type === 'password') text = $('xxt-learning-password').dataset.realValue || '';
        navigator.clipboard.writeText(text).then(() => showToast('已复制', '内容已复制到剪贴板', 'success', 2000));
      };
    });
    const toggleBtn = $('xxt-learning-toggle');
    if (toggleBtn) {
      toggleBtn.querySelector('i').className = 'fa-solid fa-eye';
      const textSpan = $('xxt-learning-toggle-text');
      if (textSpan) textSpan.textContent = '显示';
      toggleBtn.onclick = () => {
        const hidden = toggleXxtLearningSensitive();
        toggleBtn.querySelector('i').className = hidden ? 'fa-solid fa-eye' : 'fa-solid fa-eye-slash';
        $('xxt-learning-toggle-text').textContent = hidden ? '显示' : '隐藏';
      };
    }
  }

  function showXxtLearningInfoNoData() {
    const el = $('xxt-learning-info');
    if (!el) return;
    $('xxt-learning-info-data-row').style.display = 'none';
    $('xxt-learning-info-no-data-row').style.display = '';
    if (xxtTabs.length === 0) el.style.display = 'block';
  }

  function toggleXxtLearningSensitive(hidden) {
    const el = $('xxt-learning-info');
    if (!el) return;
    if (hidden === undefined) {
      const current = el.classList.contains('info-hidden');
      hidden = !current;
    }
    el.classList.toggle('info-hidden', hidden);
    const fields = [
      { id: 'xxt-learning-name' },
      { id: 'xxt-learning-unit' },
      { id: 'xxt-learning-account' },
      { id: 'xxt-learning-password' }
    ];
    fields.forEach(f => {
      const span = document.getElementById(f.id);
      if (!span) return;
      if (hidden) {
        span.dataset.realValue = span.dataset.realValue || span.textContent;
        span.textContent = '*'.repeat(span.dataset.realValue.length || span.textContent.length);
      } else {
        span.textContent = span.dataset.realValue || span.textContent;
      }
    });
    return hidden;
  }

  // 从超星学习通皮肤切回时自动跳转到学习通页面
  if (window.__chaoxingAutoNav) {
    var target = window.__chaoxingAutoNav;
    delete window.__chaoxingAutoNav;
    setTimeout(function() { switchPage(target); }, 300);
  }

  function initChaoxingSkinDOM() {
    var I = {
      search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="11" cy="11" r="7" stroke="#ACB4BF" stroke-width="2"/><path d="M20 20l-3.5-3.5" stroke="#ACB4BF" stroke-width="2" stroke-linecap="round"/></svg>',
      home: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M5 12H3l9-9 9 9h-2M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7" stroke="#ACB4BF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      message: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" stroke="#ACB4BF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      note: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 20h9" stroke="#ACB4BF" stroke-width="2" stroke-linecap="round"/><path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z" stroke="#ACB4BF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      class: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M4 19.5A2.5 2.5 0 016.5 17H20" stroke="#ACB4BF" stroke-width="2" stroke-linecap="round"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" stroke="#ACB4BF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 7h6M8 10h8M8 13h6" stroke="#ACB4BF" stroke-width="1.5" stroke-linecap="round"/></svg>',
      cloud_disk: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M18 10h-1.26A8 8 0 109 20h9a5 5 0 000-10z" stroke="#ACB4BF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      group: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="9" cy="7" r="4" stroke="#ACB4BF" stroke-width="2"/><path d="M3 21v-2a4 4 0 014-4h4a4 4 0 014 4v2" stroke="#ACB4BF" stroke-width="2" stroke-linecap="round"/><circle cx="18" cy="8" r="3" stroke="#ACB4BF" stroke-width="1.5"/><path d="M21 21v-1a3 3 0 00-3-3h-1" stroke="#ACB4BF" stroke-width="1.5" stroke-linecap="round"/></svg>',
      appearance: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="4" stroke="#ACB4BF" stroke-width="2"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" stroke="#ACB4BF" stroke-width="2" stroke-linecap="round"/></svg>',
      setting: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="3" stroke="#ACB4BF" stroke-width="2"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" stroke="#ACB4BF" stroke-width="2"/></svg>',
      arrow_l: '<svg width="8" height="8" viewBox="0 0 24 24" fill="#ACB4BF"><path d="M15 18l-6-6 6-6" stroke="#ACB4BF" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      mini: '<svg width="16" height="16" viewBox="0 0 16 16" fill="#ACB4BF"><rect x="2" y="11" width="12" height="2" rx="0.5"/></svg>',
      mix: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none"><rect x="2" y="3" width="12" height="10" rx="1" stroke="#ACB4BF" stroke-width="1.5" fill="none"/></svg>',
      main_close: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M4 4l8 8M12 4l-8 8" stroke="#ACB4BF" stroke-width="1.5" stroke-linecap="round"/></svg>'
    };

    var tb = document.createElement('div');
    tb.id = 'cx-titlebar';
    tb.innerHTML = '<div class="cx-tb-search">' + I.search + '<input type="text" placeholder="找资料" readonly></div>' +
      '<div class="cx-tb-btns"><div class="cx-tb-minimize">' + I.mini + '</div>' +
      '<div class="cx-tb-btn cx-maximize">' + I.mix + '</div>' +
      '<div class="cx-tb-btn cx-close">' + I.main_close + '</div></div>';
    ($('app') || document.body).prepend(tb);
    tb.querySelector('.cx-tb-minimize').onclick = function() { if (typeof API !== 'undefined') API.minimize(); };
    tb.querySelector('.cx-maximize').onclick = function() { if (typeof API !== 'undefined') API.maximize(); };
    tb.querySelector('.cx-close').onclick = function() { if (typeof API !== 'undefined') API.minimize(); };

    var uname = (userInfo && userInfo.username) ? userInfo.username : '';
    var navItems = [
      { key: 'home', label: '首页', icon: I.home },
      { key: 'message', label: '消息', icon: I.message },
      { key: 'note', label: '笔记', icon: I.note },
      { key: 'class', label: '课程', icon: I.class },
      { key: 'cloud', label: '云盘', icon: I.cloud_disk },
      { key: 'group', label: '小组', icon: I.group },
      { key: 'appearance', label: '个性化', icon: I.appearance },
      { key: 'setting', label: '设置', icon: I.setting }
    ];
    var navHtml = navItems.map(function(item, i) {
      return '<div class="cx-nav-item' + (i === 0 ? ' active' : '') + '" data-key="' + item.key + '">' +
        '<span class="cx-nav-icon">' + item.icon + '</span>' +
        '<span class="cx-nav-label">' + item.label + '</span></div>';
    }).join('');

    var sd = document.createElement('div');
    sd.id = 'cx-sidebar';
    sd.innerHTML = '<div class="cx-avatar"><img src="' + (avatar || '') + '" onerror="this.style.display=\'none\'"><div class="cx-avatar-name">' + (uname || '未登录') + '</div></div>' +
      '<div class="cx-nav">' + navHtml + '</div>' +
      '<div class="cx-collapse-zone"><div class="cx-collapse-btn">' + I.arrow_l + '</div></div>';
    var mc = $('main-content');
    if (mc) mc.prepend(sd);

    var xxtUrls = { class: 'https://mooc2-ans.chaoxing.com/visit/interaction', note: 'https://groupyd2.chaoxing.com/pc/activity/activityList', cloud: 'https://pan-yz.chaoxing.com/pcuserpan/index' };
    var xxtKeys = ['class', 'note', 'cloud'];
    var tasks = { class: '课程', note: '笔记', cloud: '云盘' };

    sd.querySelectorAll('.cx-nav-item').forEach(function(item) {
      item.onclick = function() {
        sd.querySelectorAll('.cx-nav-item').forEach(function(el) { el.classList.remove('active'); });
        item.classList.add('active');
        var key = item.dataset.key;
        if (key === 'home') switchPage('home');
        else if (key === 'message') switchPage('home');
        else if (key === 'appearance') switchPage('appearance');
        else if (key === 'setting') switchPage('settings');
        else if (key === 'group') switchPage('home');
        else if (xxtKeys.indexOf(key) >= 0) {
          switchPage('xxt');
          setTimeout(function() {
            var url = xxtUrls[key];
            var tab = xxtTabs.find(function(t) { return t.url === url; });
            if (tab) { activateXxtTab(tab.id); }
          }, 400);
        }
      };
    });

    var collapseBtn = document.querySelector('#cx-sidebar .cx-collapse-btn');
    if (collapseBtn) {
      collapseBtn.onclick = function(e) {
        e.stopPropagation();
        sd.classList.toggle('cx-collapsed');
      };
    }
  }

  function updateBrowserLaunchBtn(url) {
    var btn = document.getElementById('browser-launch-btn');
    if (!btn) return;
    if (!btn.dataset.bound) {
      btn.dataset.bound = '1';
      btn.addEventListener('click', function (e) {
        if (e && e.stopPropagation) e.stopPropagation();
        openZiTopicPicker();
      });
    }
    var matched = false;
    if (url) {
      try {
        var u = new URL(url);
        matched = u.hostname === 'zhejiangn.cantaicloud.com' && u.pathname.indexOf('/ctstudent/') === 0;
      } catch (err) {}
    }
    btn.style.display = matched ? 'flex' : 'none';
  }

  function openZiTopicPicker() {
    var pc = document.getElementById('ch-pick-wrap');
    if (!pc) {
      pc = document.createElement('div');
      pc.className = 'ch-pick-wrap';
      pc.id = 'ch-pick-wrap';
      document.body.appendChild(pc);
    }
    pc.innerHTML = '';
    pc.classList.add('show');
    var tt = document.createElement('div');
    tt.className = 'ch-pick-title';
    tt.textContent = '作业上传系统 自动刷题工具';
    pc.appendChild(tt);
    var note = document.createElement('div');
    note.className = 'ch-pick-note';
    note.textContent = '请不要连续同时刷不同的题库\n这会导致被读取到多个题库\n如果你已经刷完(打开)一套题库，建议刷新后再继续';
    pc.appendChild(note);
    function mkItem(icon, name, fn) {
      var r = document.createElement('div');
      r.className = 'ch-pick-item';
      r.innerHTML = '<i class="fa-solid ' + icon + '"></i><span class="ch-pick-name">' + name + '</span>';
      r.addEventListener('click', function () {
        pc.classList.remove('show');
        fn();
      });
      return r;
    }
    var ziAutoRow = document.createElement('div');
    ziAutoRow.className = 'ch-pick-item ch-pick-switch';
    ziAutoRow.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i><span class="ch-pick-name">启用 自动纠成正确答案</span>' +
      '<label class="switch"><input type="checkbox" id="zi-auto-correct-toggle"' + (ziAutoCorrectOn() ? ' checked' : '') + '><span class="slider"></span></label>';
    var ziSw = ziAutoRow.querySelector('#zi-auto-correct-toggle');
    ziSw.addEventListener('change', function () {
      var on = !!ziSw.checked;
      try { localStorage.setItem('ziAutoCorrect', on ? 'true' : 'false'); } catch (e) {}
      applyZiAutoCorrect(on);
      showToast('自动纠成正确答案', on ? '已启用' : '已关闭', on ? 'success' : 'info', 1800);
    });
    ziAutoRow.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('label.switch')) return;
      ziSw.checked = !ziSw.checked;
      ziSw.dispatchEvent(new Event('change'));
    });
    pc.appendChild(ziAutoRow);
    pc.appendChild(mkItem('fa-check-double', '刷全对', function () { runZiScript('js_is_true'); }));
    pc.appendChild(mkItem('fa-xmark', '刷全错', function () { runZiScript('false_js'); }));
    var btn = document.getElementById('browser-launch-btn');
    if (btn) {
      var r = btn.getBoundingClientRect();
      var vw = document.documentElement.clientWidth || window.innerWidth;
      var w = Math.min(pc.offsetWidth || 320, vw - 16);
      pc.style.left = Math.max(8, vw - w - 8) + 'px';
      pc.style.top = Math.max(8, r.top - (pc.offsetHeight || 180) - 8) + 'px';
    }
  }

  function runZiScript(name) {
    if (!window.electronAPI || !window.electronAPI.readScriptFile) {
      showToast('错误', 'API 不可用', 'error');
      return;
    }
    var tab = browserTabs.find(function (t) { return t.id === activeTabId; });
    if (!tab || !tab.webview) { showToast('提示', '未找到当前浏览器标签页', 'warning'); return; }
    window.electronAPI.readScriptFile(name).then(function (res) {
      if (!res || res.error) { showToast('错误', res ? res.error : '读取脚本失败', 'error'); return; }
      tab.webview.executeJavaScript(res.content).catch(function (err) {
        showToast('错误', '脚本执行失败: ' + err, 'error');
      });
    }).catch(function (err) { showToast('错误', String(err), 'error'); });
  }

  function isZiExamUrl(url) {
    try {
      var u = new URL(url);
      return u.hostname === 'zhejiangn.cantaicloud.com' && u.pathname.indexOf('/ctstudent/') === 0;
    } catch (e) { return false; }
  }
  function ziAutoCorrectOn() {
    try { return localStorage.getItem('ziAutoCorrect') === 'true'; } catch (e) { return false; }
  }
  function applyZiAutoCorrect(on) {
    var tab = browserTabs.find(function (t) { return t.id === activeTabId; });
    if (!tab || !tab.webview || !window.electronAPI || !window.electronAPI.readScriptFile) return;
    if (on) {
      var url = '';
      try { url = tab.webview.getURL ? tab.webview.getURL() : (tab.url || ''); } catch (e) {}
      if (!isZiExamUrl(url)) return;
      window.electronAPI.readScriptFile('auto_correct').then(function (res) {
        if (!res || res.error) { showToast('错误', res ? res.error : '读取脚本失败', 'error'); return; }
        tab.webview.executeJavaScript(res.content).catch(function (err) {
          showToast('错误', '自动纠错脚本执行失败: ' + err, 'error');
        });
      }).catch(function (err) { showToast('错误', String(err), 'error'); });
    } else {
      try { tab.webview.executeJavaScript("window.__ziAutoCorrectApi && window.__ziAutoCorrectApi.setEnabled(false)").catch(function () {}); } catch (e) {}
    }
  }
  function tryAutoInjectZiAutoCorrect() {
    if (!ziAutoCorrectOn()) return;
    var tab = browserTabs.find(function (t) { return t.id === activeTabId; });
    if (!tab || !tab.webview) return;
    var url = '';
    try { url = tab.webview.getURL ? tab.webview.getURL() : (tab.url || ''); } catch (e) {}
    if (!isZiExamUrl(url)) return;
    applyZiAutoCorrect(true);
  }
  function disableZiAutoCorrectOnReload(webview) {
    if (!ziAutoCorrectOn()) return;
    try { localStorage.setItem('ziAutoCorrect', 'false'); } catch (e) {}
    var cb = document.getElementById('zi-auto-correct-toggle');
    if (cb) cb.checked = false;
    try {
      if (webview && webview.executeJavaScript) {
        webview.executeJavaScript("window.__ziAutoCorrectApi && window.__ziAutoCorrectApi.setEnabled(false)").catch(function () {});
      }
    } catch (e) {}
  }

  function updateTabUrl(tabId, url) {
    if (url === 'about:blank') return;
    const tab = browserTabs.find(t => t.id === tabId);
    if (tab) { tab.url = url; saveTabs(); renderTabs(); }
  }

  function updateTabAudible(tabId, audible) {
    const tabEl = document.querySelector('.browser-tab[data-id="' + tabId + '"]');
    if (!tabEl) return;
    const audioEl = tabEl.querySelector('.browser-tab-audio');
    if (!audioEl) return;
    if (audible) {
      audioEl.classList.add('audible');
    } else {
      audioEl.classList.remove('audible');
    }
  }

  function updateTabTitle(tabId, title) {
    const tab = browserTabs.find(t => t.id === tabId);
    if (tab) { tab.title = title; saveTabs(); renderTabs(); }
  }

  function updateTabFavicon(tabId, favicon) {
    const tab = browserTabs.find(t => t.id === tabId);
    if (tab && favicon) { tab.favicon = favicon; saveTabs(); renderTabs(); }
  }

  if (!window.chMusicBridge) window.chMusicBridge = { sources: [] };
  window.chMusicControl = function (tabId, act, val) {
    act = (act === 'toggle' || act === 'play' || act === 'pause' || act === 'seek' || act === 'prev' || act === 'next') ? act : 'toggle';
    var tab = null, i, arr, wcid = 0;
    arr = typeof browserTabs === 'undefined' ? [] : browserTabs;
    for (i = 0; i < arr.length; i++) { if (arr[i].id === tabId) { tab = arr[i]; break; } }
    if (!tab) {
      arr = typeof xxtTabs === 'undefined' ? [] : xxtTabs;
      for (i = 0; i < arr.length; i++) { if (arr[i].id === tabId) { tab = arr[i]; break; } }
    }
    if (tab && tab.webview) {
      try { wcid = tab.webview.getWebContentsId(); } catch (e5) {}
    }
    if (!tab) {
      var wcm0 = window.__chHomeWcMap;
      if (wcm0) {
        for (var k0 in wcm0) {
          try {
            if (wcm0[k0] && wcm0[k0].tbId === tabId) { wcid = parseInt(k0, 10); break; }
          } catch (eD) {}
        }
      }
    }
    if (wcid && window.electronAPI && window.electronAPI.chMusicControl) {
      try { window.electronAPI.chMusicControl(wcid, act, val).catch(function () {}); } catch (e6) {}
      return;
    }
    if (!tab || !tab.webview) return;
    var js = "(function(a,v){var els=document.querySelectorAll('audio,video');var t=null;for(var i=0;i<els.length;i++){var e=els[i];if(!e||e.readyState<=0)continue;if(!t)t=e;if(!e.paused){t=e;break;}}if(!t)return;if(a==='toggle'){if(t.paused)t.play();else t.pause();}else if(a==='play'){t.play();}else if(a==='pause'){t.pause();}else if(a==='seek'&&v!==undefined){t.currentTime=v;}else if(a==='prev'){t.currentTime=Math.max(0,(t.currentTime||0)-15);}else if(a==='next'){t.currentTime=(t.duration||0);}})(' + JSON.stringify(act) + ',' + (val === undefined ? 'undefined' : JSON.stringify(val)) + ')";
    try { tab.webview.executeJavaScript(js).catch(function () {}); } catch (e) {}
  };
  window.chMusicUpdateSource = function (tabId, list) {
    var bridge = window.chMusicBridge || (window.chMusicBridge = { sources: [] });
    var ns = bridge.sources.filter(function (s) { return s.tabId !== tabId; });
    if (list) {
      for (var i = 0; i < list.length; i++) ns.push({
        tabId: tabId,
        title: list[i].title || '',
        cover: list[i].cover || '',
        currentTime: list[i].cur || 0,
        duration: list[i].dur || 0,
        paused: !!list[i].paused
      });
    }
    bridge.sources = ns;
    try { window.dispatchEvent(new CustomEvent('chMusicUpdate')); } catch (e) {}
  }

  function addHistory(title, url) {
    if (!url || url === 'about:blank') return;
    const tab = browserTabs.find(t => t.id === activeTabId);
    var idx = browserHistory.findIndex(h => h.url === url);
    var record;
    if (idx !== -1) {
      record = browserHistory[idx];
      record.count = (record.count || 1) + 1;
      record.title = title;
      if (tab && tab.favicon) record.favicon = tab.favicon;
      record.time = Date.now();
      browserHistory.splice(idx, 1);
    } else {
      record = { title: title, url: url, favicon: tab ? tab.favicon || '' : '', time: Date.now(), count: 1 };
    }
    browserHistory.unshift(record);
    if (browserHistory.length > 50) browserHistory = browserHistory.slice(0, 50);
    localStorage.setItem('browserHistory', JSON.stringify(browserHistory));
  }

  function renderTabs() {
    const tabsEl = $('browser-tabs');
    tabsEl.innerHTML = browserTabs.map(t =>
      `<div class="browser-tab${t.id === activeTabId ? ' active' : ''}" data-id="${t.id}" draggable="true">
        ${t.favicon ? `<img class="browser-tab-icon" src="${escapeHtml(t.favicon)}">` : `<i class="fa-solid fa-globe browser-tab-icon-default"></i>`}
        <span class="browser-tab-title">${escapeHtml(t.title || '新标签页')}</span>
        <span class="browser-tab-audio${t.audible ? ' audible' : ''}"><i class="fa-solid fa-volume-high"></i></span>
        <span class="browser-tab-close">×</span>
      </div>`
    ).join('') + `<button class="browser-new-tab" id="browser-new-tab" title="新建标签页"><i class="fa-solid fa-plus"></i></button>`;
    tabsEl.onclick = (e) => {
      const closeBtn = e.target.closest('.browser-tab-close');
      if (closeBtn) {
        e.stopPropagation();
        closeTab(parseInt(closeBtn.parentElement.dataset.id), e);
        return;
      }
      const tab = e.target.closest('.browser-tab');
      if (tab) activateTab(parseInt(tab.dataset.id));
    };
    const newTabBtn = tabsEl.querySelector('#browser-new-tab');
    if (newTabBtn) newTabBtn.onclick = () => newTab();

    tabsEl.onwheel = (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        tabsEl.scrollLeft += e.deltaY;
      }
    };
  }

  function showTabContextMenu(x, y) {
    const wv = getActiveWebview();
    let old = $('tab-context-menu');
    if (old) old.remove();
    const menu = document.createElement('div');
    menu.id = 'tab-context-menu';
    menu.className = 'context-menu ctx-appear';
    menu.style.cssText = 'left:' + x + 'px;top:' + y + 'px;';
    menu.innerHTML = `
      <div class="context-item" data-action="refresh"><i class="fa-solid fa-rotate"></i> 刷新</div>
      <div class="context-item" data-action="back"><i class="fa-solid fa-arrow-left"></i> 后退</div>
      <div class="context-item" data-action="forward"><i class="fa-solid fa-arrow-right"></i> 前进</div>
      <div class="context-sep"></div>
      <div class="context-item" data-action="close"><i class="fa-solid fa-xmark"></i> 关闭标签页</div>
    `;
    menu.querySelectorAll('.context-item').forEach(item => {
      item.addEventListener('click', () => {
        const action = item.dataset.action;
        if (action === 'refresh' && wv) wv.reload();
        else if (action === 'back' && wv && wv.canGoBack()) wv.goBack();
        else if (action === 'forward' && wv && wv.canGoForward()) wv.goForward();
        else if (action === 'close') closeTab(activeTabId, { stopPropagation: () => {} });
        menu.remove();
      });
    });
    document.body.appendChild(menu);
    var rect = menu.getBoundingClientRect();
    var mw = rect.width, mh = rect.height;
    if (x + mw > window.innerWidth - 4) menu.style.left = Math.max(4, x - mw) + 'px';
    if (y + mh > window.innerHeight - 4) menu.style.top = Math.max(4, y - mh) + 'px';
    var fl = parseInt(menu.style.left) || x;
    var ft = parseInt(menu.style.top) || y;
    menu.style.transformOrigin = (x - fl) + 'px ' + (y - ft) + 'px';
    const closeMenu = (e) => { if (!menu.contains(e.target)) { menu.remove(); document.removeEventListener('click', closeMenu); } };
    setTimeout(() => document.addEventListener('click', closeMenu), 0);
  }

  function renderHistory() {
    const el = $('browser-history');
    if (browserHistory.length === 0) {
      el.innerHTML = '<div style="text-align:center;color:var(--text-secondary);padding:40px;"><i class="fa-solid fa-globe" style="font-size:48px;opacity:0.3;display:block;margin-bottom:12px;"></i><span>新建标签页开始浏览</span></div>';
      return;
    }
    el.innerHTML = `<div class="history-header">
      <span class="history-title-text">历史记录</span>
      <button class="history-clear-all" id="history-clear-all"><i class="fa-solid fa-trash"></i> 清除全部</button>
    </div>` + browserHistory.map(h => {
      const time = new Date(h.time);
      const timeStr = time.toLocaleDateString() === new Date().toLocaleDateString()
        ? time.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
        : time.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
      return `<div class="browser-history-item" data-url="${escapeHtml(h.url)}">
        <div class="history-icon">${h.favicon ? `<img class="history-favicon" src="${escapeHtml(h.favicon)}">` : `<i class="fa-solid fa-globe"></i>`}</div>
        <div class="history-info">
          <div class="history-title">${escapeHtml(h.title || h.url)}</div>
          <div class="history-url">${escapeHtml(h.url)}</div>
        </div>
        <div class="history-time">${timeStr}</div>
        <button class="history-del" data-url="${escapeHtml(h.url)}" title="删除"><i class="fa-solid fa-xmark"></i></button>
      </div>`;
    }).join('');
    el.querySelectorAll('.browser-history-item').forEach(item => {
      item.addEventListener('click', () => browserNavigate(item.dataset.url));
    });
    el.querySelectorAll('.history-del').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        browserHistory = browserHistory.filter(h => h.url !== btn.dataset.url);
        localStorage.setItem('browserHistory', JSON.stringify(browserHistory));
        renderHistory();
      });
    });
    const clearBtn = $('history-clear-all');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        browserHistory = [];
        localStorage.setItem('browserHistory', JSON.stringify(browserHistory));
        renderHistory();
      });
    }
  }

  // ==================== 公告 ====================
  async function loadAnnouncements() {
    const container = $('announcements-container');
    container.innerHTML = '<div class="empty-state">正在加载...</div>';
    try {
      const data = await apiFetch('/api/announcements', { noRetry: true });
      if (!data || data.length === 0) {
        container.innerHTML = '<div class="empty-state">暂无公告</div>';
        return;
      }
      container.innerHTML = data.map(a => {
        const imgHtml = a.image ? `<img class="ann-img" src="${escapeHtml(a.image)}" alt="${escapeHtml(a.title || '')}">` : '';
        const titleHtml = a.title ? `<div class="ann-title">${escapeHtml(a.title)}</div>` : '';
        const textHtml = a.content ? `<div class="ann-text">${escapeHtml(a.content)}</div>` : '';
        const dateHtml = a.date ? `<div class="ann-date">${escapeHtml(a.date)}</div>` : '';
        return `<div class="announcement-card">${imgHtml}<div class="ann-body">${titleHtml}${textHtml}${dateHtml}</div></div>`;
      }).join('');
    } catch (err) {
      container.innerHTML = '<div class="empty-state">加载失败: ' + escapeHtml(err.message) + '</div>';
    }
  }

  // ========== 来电窗口动作监听 ==========
  var currentCallInfo = null;
  API.onCallWindowAction(function(action) {
    console.log('[Call] 收到动作:', action);
    if (action === 'answer' && currentCallInfo) {
      sendEasemobCallAction('answerCall', currentCallInfo, {
        result: 'accept',
        sdktype: XXT_SDK_TYPE,
        calleeInfo: {
          devId: currentCallInfo.calleeDevId || getLocalClientDevId(),
          device: 'windows',
          apiVersion: 258,
          clientVersion: '1.4.5'
        }
      });
    }
    if (action === 'reject') {
      if (currentCallInfo) sendEasemobCallAction('answerCall', currentCallInfo, { result: 'refuse', sdktype: XXT_SDK_TYPE });
      API.stopCallRing(); API.closeCallWindow();
    }
    if (action === 'hangup') {
      if (currentCallInfo) sendEasemobCallAction('endCall', currentCallInfo);
      API.stopCallRing(); API.closeCallWindow();
    }
  });
  API.onCallWindowClosed(function() {
    API.stopCallRing();
  });

  document.addEventListener('DOMContentLoaded', init);

  /* ===== 自定义IP选择框：监听原生select，双向同步 ===== */
  function setupIpCustomSelector(btnId, menuId, selId) {
    var btn = document.getElementById(btnId);
    var menu = document.getElementById(menuId);
    var sel = document.getElementById(selId);
    if (!btn || !menu || !sel) return;
    function sync() {
      var html = '';
      for (var i = 0; i < sel.options.length; i++) {
        var o = sel.options[i];
        html += '<div class="ip-selector-opt' + (o.value === sel.value ? ' active' : '') + '" data-val="' + String(o.value).replace(/"/g, '&quot;') + '">' + o.textContent + '</div>';
      }
      menu.innerHTML = html;
      var cur = sel.options[sel.selectedIndex];
      var valEl = btn.querySelector('.ip-selector-val');
      if (valEl) valEl.textContent = cur ? cur.textContent : '选择后端';
      else btn.textContent = cur ? cur.textContent : '选择后端';
    }
    sync();
    var mo = new MutationObserver(sync);
    mo.observe(sel, { childList: true, attributes: true, subtree: true, characterData: true });
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (menu.style.display === 'block') { closeIpMenus(); return; }
      closeIpMenus();
      showIpMenu(menu);
    });
    menu.addEventListener('click', function (e) {
      var o = e.target.closest ? e.target.closest('.ip-selector-opt') : null;
      if (!o || !menu.contains(o)) return;
      e.stopPropagation();
      var v = o.getAttribute('data-val');
      hideIpMenu(menu);
      if (v !== null && String(sel.value) !== v) {
        sel.value = v;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        sync();
      }
    });
  }
  function showIpMenu(menu) { menu.classList.remove('closing'); menu.style.display = 'block'; }
  function hideIpMenu(menu) {
    if (!menu || menu.style.display !== 'block' || menu.classList.contains('closing')) return;
    menu.classList.add('closing');
    menu.addEventListener('animationend', function () {
      menu.classList.remove('closing');
      menu.style.display = 'none';
    }, { once: true });
  }
  function closeIpMenus() {
    var ms = document.querySelectorAll('.ip-selector-menu');
    for (var i = 0; i < ms.length; i++) hideIpMenu(ms[i]);
  }
  document.addEventListener('click', closeIpMenus);
  setupIpCustomSelector('ip-selector-btn-settings', 'ip-selector-menu-settings', 'settings-ip-selector');
  setupIpCustomSelector('ip-selector-btn-error', 'ip-selector-menu-error', 'error-ip-selector');

  /* ============ 开关支持拖动切换（.switch / .fg-switch / .vp-toggle-switch） ============ */
  (function initSwitchDrag() {
    if (window.__switchDragInited) return;
    window.__switchDragInited = true;
    var SEL = '.switch, .fg-switch, .vp-toggle-switch';
    var drag = null;
    var suppressUntil = 0;
    var suppressEl = null;
    function getInput(el) {
      return el && el.querySelector ? el.querySelector('input[type="checkbox"]') : null;
    }
    function isDisabled(el) {
      if (el.disabled) return true;
      if (el.classList && (el.classList.contains('disabled') || el.classList.contains('is-disabled'))) return true;
      var inp = getInput(el);
      return !!(inp && inp.disabled);
    }
    function stateOf(el) {
      if (el.classList && el.classList.contains('vp-toggle-switch')) return el.classList.contains('on');
      var inp = getInput(el);
      return !!(inp && inp.checked);
    }
    function setState(el, want) {
      want = !!want;
      if (stateOf(el) === want) return;
      if (el.classList && el.classList.contains('vp-toggle-switch')) {
        try { el.click(); } catch (e) {}
        return;
      }
      var inp = getInput(el);
      if (!inp) return;
      inp.checked = want;
      try { inp.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
      try { inp.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
    }
    function clearDragVisual(d) {
      try { d.el.classList.remove('is-dragging', 'is-drag-on'); } catch (e) {}
      try { d.el.style.removeProperty('--sw-x'); } catch (e) {}
    }
    function finish(commit) {
      if (!drag) return;
      var d = drag;
      drag = null;
      var want = d.active ? (d.curX >= d.travel / 2) : d.init;
      clearDragVisual(d);
      try { if (d.el.hasPointerCapture && d.el.hasPointerCapture(d.id)) d.el.releasePointerCapture(d.id); } catch (e) {}
      if (d.active) {
        if (commit !== false && want !== d.init) setState(d.el, want);
        suppressUntil = Date.now() + 260;
        suppressEl = d.el;
      }
    }
    document.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      var el = e.target && e.target.closest ? e.target.closest(SEL) : null;
      if (!el || isDisabled(el)) return;
      var rect = el.getBoundingClientRect();
      if (!rect || rect.width < 4) return;
      var isVp = !!(el.classList && el.classList.contains('vp-toggle-switch'));
      var slider = isVp ? null : (el.querySelector('.slider') || el.querySelector('.slider2') || el.querySelector('.fg-slider'));
      var host = isVp ? el : slider;
      var trackW = rect.width;
      try { if (host) trackW = host.getBoundingClientRect().width || rect.width; } catch (e2) {}
      var knobW = isVp ? 12 : 18;
      var knobLeft = 3;
      try {
        var cs = host && window.getComputedStyle ? window.getComputedStyle(host, isVp ? '::after' : '::before') : null;
        if (cs) {
          var cw = parseFloat(cs.width);
          var cl = parseFloat(cs.left);
          if (isFinite(cw) && cw > 0) knobW = cw;
          if (isFinite(cl) && cl >= 0) knobLeft = cl;
        }
      } catch (e3) {}
      var travel = Math.max(0, trackW - knobW - knobLeft * 2);
      var st = stateOf(el);
      drag = { id: e.pointerId, el: el, x: e.clientX, y: e.clientY, init: st, rect: rect, travel: travel, curX: st ? travel : 0, active: false };
      try { if (el.setPointerCapture) el.setPointerCapture(e.pointerId); } catch (e2) {}
    }, true);
    document.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x;
      var dy = e.clientY - drag.y;
      if (!drag.active) {
        if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy)) return;
        drag.active = true;
        try { drag.el.classList.add('is-dragging'); } catch (e2) {}
      }
      try { e.preventDefault(); } catch (e2) {}
      var base = drag.init ? drag.travel : 0;
      var cur = Math.max(0, Math.min(drag.travel, base + dx));
      drag.curX = cur;
      try { drag.el.style.setProperty('--sw-x', cur.toFixed(1) + 'px'); } catch (e2) {}
      try { drag.el.classList.toggle('is-drag-on', drag.travel > 0 ? cur >= drag.travel / 2 : !drag.init); } catch (e2) {}
    }, true);
    document.addEventListener('pointerup', function (e) {
      if (drag && e.pointerId === drag.id) finish(true);
    }, true);
    document.addEventListener('pointercancel', function (e) {
      if (drag && e.pointerId === drag.id) finish(false);
    }, true);
    window.addEventListener('blur', function () { finish(false); });
    document.addEventListener('click', function (e) {
      if (!suppressUntil || Date.now() > suppressUntil) { suppressUntil = 0; suppressEl = null; return; }
      var el = e.target && e.target.closest ? e.target.closest(SEL) : null;
      if (!el || el !== suppressEl) return;
      suppressUntil = 0; suppressEl = null;
      e.preventDefault();
      e.stopPropagation();
      try { e.stopImmediatePropagation(); } catch (e2) {}
    }, true);
  })();

  window.__cx = {
    switchPage: switchPage,
    activateXxtTab: activateXxtTab,
    getXxtTabs: function () { return xxtTabs; },
    get userInfo() { return userInfo; },
    get avatar() { return avatar; },
    get apiFetch() { return apiFetch; },
    get apiBase() { return activeBackend || ''; },
    loadLearningInfo: loadLearningInfo
  };
})();