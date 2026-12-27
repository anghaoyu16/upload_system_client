/* VPN（Clash for Windows 风格前端） */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmtBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    if (n < 1073741824) return (n / 1048576).toFixed(2) + ' MB';
    return (n / 1073741824).toFixed(2) + ' GB';
  }
  function fmtSpeed(n) { return fmtBytes(Number(n) || 0) + '/s'; }
  function fmtTime(ts) {
    if (!ts) return '--';
    try { var d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); } catch (e) { return '--'; }
  }
  function api() { return window.electronAPI || {}; }
  function toast(msg, type) {
    try {
      if (typeof window.showToast === 'function') { window.showToast('VPN', String(msg || ''), type || 'info', 3600, true); return; }
    } catch (e) {}
  }
  function confirmDialog(title, msg, okText) {
    try {
      if (typeof window.showConfirm === 'function') return window.showConfirm(title, msg, okText || '确定');
    } catch (e) {}
    return Promise.resolve(window.confirm(msg));
  }
  function promptDialog(title, msg, def) {
    try {
      if (typeof window.showPrompt === 'function') return window.showPrompt(title, msg, def || '');
    } catch (e) {}
    return Promise.resolve(window.prompt(msg, def || ''));
  }

  var st = {
    inited: false, shellBound: false, status: null, tab: 'general',
    profiles: [], active: '',
    groups: [], proxies: {}, proxyLoading: false, delayMap: {},
    rules: [], ruleSearch: '',
    conns: [], totals: { up: 0, down: 0, upSpeed: 0, downSpeed: 0 }, connSearch: '',
    logs: [], logSearch: '', autoScroll: true,
    coreDl: null, busy: '', settingsDraft: null, loadingTab: '', uptimeTimer: null
  };
  var tabs = [
    { id: 'general', name: '常规', icon: 'fa-gear' },
    { id: 'proxies', name: '代理', icon: 'fa-list' },
    { id: 'profiles', name: '配置', icon: 'fa-layer-group' },
    { id: 'connections', name: '连接', icon: 'fa-diagram-project' },
    { id: 'rules', name: '规则', icon: 'fa-list-check' },
    { id: 'logs', name: '日志', icon: 'fa-terminal' },
    { id: 'settings', name: '设置', icon: 'fa-sliders' }
  ];

  function isActive() { var p = $('page-vpn'); return !!(p && p.classList.contains('active')); }

  function ensureShell() {
    var shell = $('vpn-shell');
    if (!shell) return null;
    if (!st.shellBound) {
      st.shellBound = true;
      shell.innerHTML =
        '<div class="vpn-side">' +
          '<div class="vpn-tabs" id="vpn-tabs">' + tabs.map(function (t) { return '<button type="button" class="vpn-tab" data-tab="' + t.id + '"><i class="fa-solid ' + t.icon + '"></i><span>' + t.name + '</span></button>'; }).join('') + '</div>' +
          '<div class="vpn-side-foot" id="vpn-side-foot">' +
            '<div class="vpn-side-uptime" id="vpn-side-uptime">--:--:--</div>' +
            '<div class="vpn-side-state"><span class="vpn-run-dot" id="vpn-side-dot"></span><span id="vpn-side-state-txt">核心未运行</span></div>' +
          '</div>' +
        '</div>' +
        '<div class="vpn-main">' +
          '<div class="vpn-head">' +
            '<div class="vpn-head-left">' +
              '<div class="vpn-head-text"><div class="vpn-title">VPN</div><div class="vpn-core-line" id="vpn-core-line">内核检测中…</div></div>' +
            '</div>' +
            '<div class="vpn-head-right">' +
              '<div class="vpn-traffic"><span class="vpn-up"><i class="fa-solid fa-arrow-up"></i><b id="vpn-up">0 B/s</b></span><span class="vpn-down"><i class="fa-solid fa-arrow-down"></i><b id="vpn-down">0 B/s</b></span></div>' +
            '</div>' +
          '</div>' +
          '<div class="vpn-dl" id="vpn-dl" style="display:none"><div class="vpn-dl-head"><i class="fa-solid fa-circle-down"></i><span id="vpn-dl-text">准备下载内核…</span></div><div class="vpn-dl-track"><div class="vpn-dl-fill" id="vpn-dl-fill"></div></div></div>' +
          '<div class="vpn-body" id="vpn-body"></div>' +
        '</div>';
      shell.addEventListener('click', onShellClick);
      shell.addEventListener('input', onShellInput);
      shell.addEventListener('change', onShellChange);
      if (!st.uptimeTimer) st.uptimeTimer = setInterval(updateSideStatus, 1000);
    }
    return shell;
  }
  function updateSideStatus() {
    var s = st.status || {};
    var running = !!s.running;
    var dot = $('vpn-side-dot'), stTxt = $('vpn-side-state-txt'), up = $('vpn-side-uptime');
    if (dot) dot.className = 'vpn-run-dot' + (running ? ' on' : '');
    if (stTxt) stTxt.textContent = running ? '核心已运行' : '核心未运行';
    if (up) {
      if (!running || !s.startedAt) up.textContent = '--:--:--';
      else {
        var sec = Math.max(0, Math.floor((Date.now() - s.startedAt) / 1000));
        var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), ss = sec % 60;
        up.textContent = h + ':' + String(m).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
      }
    }
  }

  function onShellClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var tabBtn = t.closest('.vpn-tab');
    if (tabBtn) { switchTab(tabBtn.getAttribute('data-tab')); return; }
    var modeBtn = t.closest('[data-mode]');
    if (modeBtn && modeBtn.closest('#vpn-mode-seg')) { doSetMode(modeBtn.getAttribute('data-mode')); return; }
    if (t.closest('#vpn-force-restart')) { doForceRestartCore(); return; }
    if (t.closest('#vpn-gen-port-save')) { doGeneralSavePort(); return; }
    if (t.closest('#vpn-gen-loglevel-btn')) { e.stopPropagation(); toggleLogLevelMenu(); return; }
    var llOpt = t.closest('.vpn-loglevel-opt');
    if (llOpt) { e.stopPropagation(); chooseLogLevel(llOpt.getAttribute('data-val')); return; }
    var actEl = t.closest('[data-vpn-act]');
    if (actEl) {
      var act = actEl.getAttribute('data-vpn-act');
      handleAction(act, actEl);
      return;
    }
  }
  function onShellInput(e) {
    var t = e.target;
    if (!t || !t.id) return;
    if (t.id === 'vpn-rule-search') { st.ruleSearch = t.value || ''; renderRuleRows(); }
    else if (t.id === 'vpn-conn-search') { st.connSearch = t.value || ''; renderConnRows(); }
    else if (t.id === 'vpn-log-search') { st.logSearch = t.value || ''; renderLogLines(); }
  }
  function onShellChange(e) {
    var t = e.target;
    if (t && t.id === 'vpn-log-autoscroll') st.autoScroll = !!t.checked;
    else if (t && t.id === 'vpn-gen-appproxy') doGeneralAppProxy(!!t.checked);
    else if (t && t.id === 'vpn-gen-sysproxy') doGeneralSysProxy(!!t.checked);
    else if (t && t.id === 'vpn-gen-lan') doGeneralAutoSave({ allowLan: !!t.checked });
    else if (t && t.id === 'vpn-gen-ipv6') doGeneralAutoSave({ ipv6: !!t.checked });
  }

  function handleAction(act, el) {
    if (act === 'profile-select') doProfileSelect(el.getAttribute('data-id'));
    else if (act === 'profile-update') doProfileUpdate(el.getAttribute('data-id'));
    else if (act === 'profile-delete') doProfileDelete(el.getAttribute('data-id'));
    else if (act === 'profile-import') doProfileImport();
    else if (act === 'profile-add-url') doProfileAddUrl();
    else if (act === 'proxies-refresh') loadProxies(true);
    else if (act === 'group-delay') doGroupDelay(el.getAttribute('data-group'));
    else if (act === 'node-select') { if (el.getAttribute('data-can-select') !== '0') doSelectProxy(el.getAttribute('data-group'), el.getAttribute('data-node')); }
    else if (act === 'node-delay') doNodeDelay(el.getAttribute('data-node'));
    else if (act === 'rules-refresh') loadRules(true);
    else if (act === 'conn-close') doCloseConn(el.getAttribute('data-id'));
    else if (act === 'conn-close-all') doCloseAllConns();
    else if (act === 'logs-clear') { st.logs = []; renderLogLines(); }
    else if (act === 'core-ensure') doEnsureCore();
    else if (act === 'core-pick') doPickCore();
    else if (act === 'open-dir') { api().vpnOpenDir && api().vpnOpenDir(); }
  }

  /* ============ 基础状态 ============ */
  async function refreshStatus() {
    try {
      var s = await api().vpnStatus();
      if (s && s.ok) st.status = s;
    } catch (e) {}
    renderChrome();
  }
  function renderChrome() {
    var s = st.status || {};
    var settings = s.settings || {};
    var running = !!s.running;
    var cl = $('vpn-core-line');
    if (cl) {
      var coreTxt;
      if (st.coreDl && st.coreDl.phase !== 'done' && st.coreDl.phase !== 'error') {
        coreTxt = (st.coreDl.phase === 'download' ? '下载内核 ' : st.coreDl.phase === 'extract' ? '解压内核 ' : st.coreDl.phase === 'geo' ? '下载 GeoIP 数据 ' : '准备内核 ') + Math.round(st.coreDl.percent || 0) + '%';
      } else if (s.coreExists) {
        coreTxt = (running ? '运行中 · 混合端口 ' + settings.mixedPort : '未启动 · 端口 ' + settings.mixedPort) + ' · ' + (s.coreVersion || 'mihomo');
      } else {
        coreTxt = '内核未下载（启动时将自动下载 mihomo）';
      }
      cl.textContent = coreTxt;
    }
    var tabsEl = $('vpn-tabs');
    if (tabsEl) tabsEl.querySelectorAll('.vpn-tab').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-tab') === st.tab); });
    var seg = $('vpn-mode-seg');
    if (seg) seg.querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-mode') === (settings.mode || 'rule'));
      b.disabled = !!st.busy;
    });
    var up = $('vpn-up'), dn = $('vpn-down');
    if (up) up.textContent = fmtSpeed(st.totals.upSpeed);
    if (dn) dn.textContent = fmtSpeed(st.totals.downSpeed);
    var dl = $('vpn-dl');
    if (dl) {
      if (st.coreDl && st.coreDl.phase !== 'done' && st.coreDl.phase !== 'error' && (st.coreDl.phase === 'download' || st.coreDl.phase === 'extract' || st.coreDl.phase === 'fetch' || st.coreDl.phase === 'geo')) {
        dl.style.display = '';
        var tx = $('vpn-dl-text'), fl = $('vpn-dl-fill');
        if (tx) tx.textContent = (st.coreDl.phase === 'download' ? '正在下载内核… ' : st.coreDl.phase === 'extract' ? '正在解压内核… ' : st.coreDl.phase === 'geo' ? '正在下载 GeoIP 数据… ' : '正在获取内核信息… ') + Math.round(st.coreDl.percent || 0) + '%' + (st.coreDl.note ? ' · ' + st.coreDl.note : '');
        if (fl) fl.style.width = Math.max(0, Math.min(100, st.coreDl.percent || 0)) + '%';
      } else dl.style.display = 'none';
    }
    updateSideStatus();
  }

  async function switchTab(id) {
    if (!id || st.tab === id) { if (st.tab === id) loadTab(); return; }
    st.tab = id;
    renderChrome();
    renderTab(true);
    loadTab();
  }
  function renderTab(resetScroll) {
    var body = $('vpn-body');
    if (!body) return;
    var prevScroll = body.scrollTop;
    if (st.tab === 'general') renderGeneral();
    else if (st.tab === 'profiles') renderProfiles();
    else if (st.tab === 'proxies') renderProxies();
    else if (st.tab === 'rules') renderRules();
    else if (st.tab === 'connections') renderConnections();
    else if (st.tab === 'logs') renderLogs();
    else if (st.tab === 'settings') renderSettings();
    if (!resetScroll) body.scrollTop = prevScroll;
  }
  async function loadTab() {
    if (st.tab === 'general') { await refreshStatus(); if (st.tab === 'general') renderGeneral(); }
    else if (st.tab === 'profiles') await loadProfiles();
    else if (st.tab === 'proxies') await loadProxies();
    else if (st.tab === 'rules') await loadRules();
    else if (st.tab === 'connections') renderConnRows();
    else if (st.tab === 'logs') await loadLogs();
    else if (st.tab === 'settings') renderSettings();
  }

  /* ============ 启动 / 停止 / 系统代理 / 模式 ============ */
  async function doEnsureCore() {
    if (st.busy) return;
    st.busy = '准备内核…';
    renderChrome();
    try {
      var r = await api().vpnCoreEnsure();
      if (r && r.ok) toast('内核已就绪：' + (r.version || ''), 'success');
      else toast((r && r.error) || '内核准备失败', 'error');
      await refreshStatus();
      if (st.tab === 'settings') renderSettings();
    } catch (e) { toast((e && e.message) || '内核准备失败', 'error'); }
    st.busy = '';
    st.coreDl = null;
    renderChrome();
  }
  async function doPickCore() {
    try {
      var r = await api().vpnCorePick();
      if (!r || r.canceled) return;
      if (r.ok) { toast('已选择内核：' + (r.version || r.path || ''), 'success'); await refreshStatus(); if (st.tab === 'settings') renderSettings(); }
      else toast((r && r.error) || '内核无效', 'error');
    } catch (e) { toast((e && e.message) || '选择内核失败', 'error'); }
  }
  async function doForceRestartCore() {
    if (st.busy) return;
    st.busy = '重启内核中…';
    renderChrome();
    if (st.tab === 'general') renderGeneral();
    try {
      var r = await api().vpnRestart();
      if (!r || !r.ok) toast((r && r.error) || '强制重启内核失败', 'error');
      else toast('内核已重启（混合端口 ' + (((st.status && st.status.settings) || {}).mixedPort || 1601) + '）', 'success');
      await refreshStatus();
      if (r && r.ok) await loadTab();
    } catch (e) { toast((e && e.message) || '强制重启内核失败', 'error'); }
    st.busy = '';
    st.coreDl = null;
    renderChrome();
    if (st.tab === 'general') renderGeneral();
  }
  async function doGeneralSysProxy(enable) {
    if (st.busy) return;
    try {
      var r = await api().vpnSetSystemProxy(!!enable);
      if (r && r.ok) toast(r.enabled ? ('系统代理已开启 → 127.0.0.1:' + r.port + (r.appProxyClosed ? '（已关闭仅本应用代理）' : '')) : '系统代理已关闭', 'success');
      else toast((r && r.error) || '设置系统代理失败', 'error');
    } catch (e) { toast((e && e.message) || '设置系统代理失败', 'error'); }
    await refreshStatus();
    if (st.tab === 'general') renderGeneral();
  }
  async function doGeneralAppProxy(enable) {
    if (st.busy) return;
    try {
      var r = await api().vpnSetAppProxy(!!enable);
      if (r && r.ok) {
        if (r.enabled) toast('仅本应用代理已开启 → 127.0.0.1:' + r.port + (r.systemProxyClosed ? '（已关闭系统代理）' : ''), 'success');
        else toast('仅本应用代理已关闭', 'success');
      } else toast((r && r.error) || '设置应用代理失败', 'error');
    } catch (e) { toast((e && e.message) || '设置应用代理失败', 'error'); }
    await refreshStatus();
    if (st.tab === 'general') renderGeneral();
  }
  async function doGeneralSavePort() {
    if (st.busy) return;
    var portEl = $('vpn-gen-port');
    var port = parseInt(portEl && portEl.value, 10);
    if (!(port >= 1 && port <= 65535)) { toast('端口需在 1~65535 之间', 'error'); return; }
    st.busy = '保存并应用…';
    renderChrome();
    if (st.tab === 'general') renderGeneral();
    try {
      var r = await api().vpnSaveSettings({ mixedPort: port });
      if (r && r.ok) { toast(r.restarted ? '端口已保存，内核已重启' : '端口已保存', 'success'); await refreshStatus(); }
      else toast((r && r.error) || '保存端口失败', 'error');
    } catch (e) { toast((e && e.message) || '保存端口失败', 'error'); }
    st.busy = '';
    renderChrome();
    if (st.tab === 'general') renderGeneral();
  }
  /* ============ 常规 General ============ */
  function renderGeneral() {
    var body = $('vpn-body');
    if (!body) return;
    var s = st.status || {};
    var settings = s.settings || {};
    var port = settings.mixedPort || 1601;
    var logLevel = settings.logLevel || 'info';
    var logLevels = ['debug', 'info', 'warning', 'error', 'silent'];
    var dis = st.busy ? ' disabled' : '';
    var ddOpts = logLevels.map(function (l) {
      return '<div class="ip-selector-opt vpn-loglevel-opt' + (l === logLevel ? ' active' : '') + '" data-val="' + l + '">' + l + '</div>';
    }).join('');
    body.innerHTML =
      '<div class="vpn-general">' +
        '<section class="vpn-settings-card">' +
          '<div class="vpn-settings-title"><i class="fa-solid fa-sliders"></i> 常规</div>' +
          '<div class="vpn-form-row"><label>端口配置（HTTP + SOCKS5）</label>' +
            '<input type="number" id="vpn-gen-port" class="vpn-input vpn-input-num" min="1" max="65535" value="' + esc(port) + '">' +
            '<button type="button" class="vpn-btn vpn-btn-primary" id="vpn-gen-port-save"' + dis + '><i class="fa-solid fa-floppy-disk"></i><span>保存</span></button>' +
            '<span class="vpn-muted">默认 1601，运行中修改会自动重启内核' + (st.busy ? ' · ' + esc(st.busy) : '') + '</span>' +
          '</div>' +
          '<div class="vpn-form-row"><label>启用局域网连接</label><label class="switch"><input type="checkbox" id="vpn-gen-lan"' + (settings.allowLan ? ' checked' : '') + dis + '><span class="slider"></span></label><span class="vpn-muted">允许其他设备通过本机代理访问</span></div>' +
          '<div class="vpn-form-row"><label>IPv6</label><label class="switch"><input type="checkbox" id="vpn-gen-ipv6"' + (settings.ipv6 ? ' checked' : '') + dis + '><span class="slider"></span></label><span class="vpn-muted">启用 IPv6 支持</span></div>' +
          '<div class="vpn-form-row"><label>强制重启</label><button type="button" class="vpn-btn vpn-btn-primary" id="vpn-force-restart"' + dis + '><i class="fa-solid fa-rotate"></i><span>强制重启内核</span></button><span class="vpn-muted">停止并立即按当前配置重新拉起内核</span></div>' +
          '<div class="vpn-form-row"><label>日志等级</label>' +
            '<div class="ip-selector-w vpn-gen-dd" id="vpn-gen-loglevel-w">' +
              '<button type="button" class="ip-selector-btn" id="vpn-gen-loglevel-btn"' + dis + '><span class="ip-selector-val">' + esc(logLevel) + '</span><i class="fa-solid fa-chevron-down"></i></button>' +
              '<div class="ip-selector-menu" id="vpn-gen-loglevel-menu" style="display:none;">' + ddOpts + '</div>' +
            '</div>' +
            '<span class="vpn-muted">选择后自动保存</span>' +
          '</div>' +
          '<div class="vpn-form-row"><label>只给该APP提供代理</label><label class="switch"><input type="checkbox" id="vpn-gen-appproxy"' + (settings.appProxy ? ' checked' : '') + '><span class="slider"></span></label><span class="vpn-muted">仅本应用请求走代理，与系统代理互斥</span></div>' +
          '<div class="vpn-form-row"><label>系统代理</label><label class="switch"><input type="checkbox" id="vpn-gen-sysproxy"' + (settings.systemProxy ? ' checked' : '') + '><span class="slider"></span></label><span class="vpn-muted">指向 127.0.0.1:' + esc(port) + '</span></div>' +
        '</section>' +
      '</div>';
  }
  function toggleLogLevelMenu() {
    var menu = $('vpn-gen-loglevel-menu');
    if (!menu) return;
    var open = menu.style.display === 'block' && !menu.classList.contains('closing');
    var ms = document.querySelectorAll('.ip-selector-menu');
    for (var i = 0; i < ms.length; i++) {
      if (ms[i] !== menu) { ms[i].style.display = 'none'; ms[i].classList.remove('closing'); }
    }
    if (open) { menu.style.display = 'none'; menu.classList.remove('closing'); }
    else { menu.classList.remove('closing'); menu.style.display = 'block'; }
  }
  function chooseLogLevel(level) {
    var menu = $('vpn-gen-loglevel-menu');
    if (menu) { menu.style.display = 'none'; menu.classList.remove('closing'); }
    if (!level) return;
    var cur = (st.status && st.status.settings && st.status.settings.logLevel) || 'info';
    if (level === cur) return;
    doGeneralLogLevel(level);
  }
  async function doGeneralAutoSave(patch) {
    if (st.busy) return;
    st.busy = '保存中…';
    try {
      var r = await api().vpnSaveSettings(patch || {});
      if (r && r.ok) toast(r.restarted ? '已保存，内核已重启' : '已保存', 'success');
      else toast((r && r.error) || '保存失败', 'error');
    } catch (e) { toast((e && e.message) || '保存失败', 'error'); }
    st.busy = '';
    await refreshStatus();
    if (st.tab === 'general') renderGeneral();
  }
  async function doGeneralLogLevel(level) {
    if (st.busy) return;
    st.busy = '保存中…';
    try {
      var r = await api().vpnSaveSettings({ logLevel: level });
      if (r && r.ok) toast(r.restarted ? '日志等级已保存，内核已重启' : '日志等级已保存', 'success');
      else toast((r && r.error) || '保存失败', 'error');
    } catch (e) { toast((e && e.message) || '保存失败', 'error'); }
    st.busy = '';
    await refreshStatus();
    if (st.tab === 'general') renderGeneral();
  }
  async function doSetMode(mode) {
    if (st.busy) return;
    st.busy = '切换模式…';
    renderChrome();
    var r = null;
    try { r = await api().vpnSetMode(mode); } catch (e) { r = { ok: false, error: (e && e.message) || '切换模式失败' }; }
    if (r && r.ok) {
      toast('出站模式：' + ({ rule: '规则', global: '全局' }[mode] || mode), 'success');
      await refreshStatus();
      if (st.tab === 'proxies') await loadProxies();
      else renderTab(false);
    } else toast((r && r.error) || '切换模式失败', 'error');
    st.busy = '';
    renderChrome();
    if (st.tab === 'proxies') renderProxies();
  }

  /* ============ 配置 Profiles ============ */
  async function loadProfiles() {
    try {
      var r = await api().vpnProfiles();
      if (r && r.ok) { st.profiles = r.profiles || []; st.active = r.active || ''; }
    } catch (e) {}
    if (st.tab === 'profiles') renderProfiles();
  }
  function renderProfiles() {
    var body = $('vpn-body');
    if (!body) return;
    var running = !!(st.status && st.status.running);
    var html = '<div class="vpn-toolbar">' +
      '<div class="vpn-toolbar-left"><span class="vpn-section-title"><i class="fa-solid fa-layer-group"></i> 配置文件</span>' +
      '<span class="vpn-muted">共 ' + st.profiles.length + ' 个' + (running ? ' · 切换配置会自动重载内核' : '') + '</span></div>' +
      '<div class="vpn-toolbar-right">' +
        '<button type="button" class="vpn-btn" data-vpn-act="profile-import"><i class="fa-solid fa-file-import"></i> 导入 YAML</button>' +
        '<button type="button" class="vpn-btn" data-vpn-act="profile-add-url"><i class="fa-solid fa-link"></i> 添加订阅</button>' +
      '</div></div>';
    if (!st.profiles.length) {
      html += '<div class="vpn-empty"><i class="fa-solid fa-inbox"></i><div>暂无配置</div></div>';
    } else {
      html += '<div class="vpn-profile-list">' + st.profiles.map(function (p) {
        var isActive = p.id === st.active;
        var typeName = p.type === 'url' ? '订阅' : (p.type === 'builtin' ? '内置' : '本地');
        return '<div class="vpn-profile-card' + (isActive ? ' active' : '') + '">' +
          '<div class="vpn-profile-main">' +
            '<div class="vpn-profile-name"><i class="fa-solid ' + (p.type === 'url' ? 'fa-link' : 'fa-file-code') + '"></i> ' + esc(p.name || '未命名') + (isActive ? '<span class="vpn-badge vpn-badge-theme">当前</span>' : '') + '</div>' +
            '<div class="vpn-profile-meta"><span class="vpn-badge">' + typeName + '</span><span>' + fmtBytes(p.size) + '</span><span>更新于 ' + fmtTime(p.updatedAt) + '</span>' + (p.url ? '<span class="vpn-profile-url" title="' + esc(p.url) + '">' + esc(p.url) + '</span>' : '') + '</div>' +
          '</div>' +
          '<div class="vpn-profile-actions">' +
            (p.type === 'url' ? '<button type="button" class="vpn-btn vpn-btn-sm" data-vpn-act="profile-update" data-id="' + esc(p.id) + '"><i class="fa-solid fa-rotate"></i> 更新</button>' : '') +
            '<button type="button" class="vpn-btn vpn-btn-sm' + (isActive ? ' vpn-btn-primary' : '') + '" data-vpn-act="profile-select" data-id="' + esc(p.id) + '">' + (isActive ? '<i class="fa-solid fa-check"></i> 已启用' : '设为当前') + '</button>' +
            (p.type !== 'builtin' ? '<button type="button" class="vpn-btn vpn-btn-sm vpn-btn-danger-ghost" data-vpn-act="profile-delete" data-id="' + esc(p.id) + '"><i class="fa-solid fa-trash-can"></i></button>' : '') +
          '</div>' +
        '</div>';
      }).join('') + '</div>';
    }
    body.innerHTML = html;
  }
  async function doProfileImport() {
    try {
      var r = await api().vpnProfileImport();
      if (!r || (r.canceled)) return;
      if (r.errors && r.errors.length) toast('部分导入失败：' + r.errors.join('；'), 'warning');
      if (r.ok) { toast('已导入 ' + (r.added || []).length + ' 个配置', 'success'); await loadProfiles(); await refreshStatus(); }
      else if (!(r.errors && r.errors.length)) toast('导入失败', 'error');
    } catch (e) { toast((e && e.message) || '导入失败', 'error'); }
  }
  async function doProfileAddUrl() {
    var url = await promptDialog('添加订阅链接', '输入 Clash 订阅 URL（http/https，返回 Clash YAML）', '');
    if (!url || !String(url).trim()) return;
    url = String(url).trim();
    var name = await promptDialog('订阅名称（可选）', '留空则使用链接自动命名', '');
    if (name === null || name === undefined) name = '';
    toast('正在下载订阅…', 'info');
    try {
      var r = await api().vpnProfileAddUrl({ url: url, name: String(name || '').trim() });
      if (r && r.ok) { toast('订阅已添加：' + ((r.profile && r.profile.name) || ''), 'success'); await loadProfiles(); await refreshStatus(); }
      else toast((r && r.error) || '添加订阅失败', 'error');
    } catch (e) { toast((e && e.message) || '添加订阅失败', 'error'); }
  }
  async function doProfileSelect(id) {
    if (!id || st.busy) return;
    st.busy = '切换配置…';
    renderChrome();
    try {
      var r = await api().vpnProfileSelect(id);
      if (r && r.ok) { toast('已切换当前配置', 'success'); st.delayMap = {}; await loadProfiles(); await refreshStatus(); }
      else toast((r && r.error) || '切换配置失败', 'error');
    } catch (e) { toast((e && e.message) || '切换配置失败', 'error'); }
    st.busy = '';
    renderChrome();
  }
  async function doProfileUpdate(id) {
    if (!id || st.busy) return;
    st.busy = '更新订阅…';
    renderChrome();
    try {
      var r = await api().vpnProfileUpdate(id);
      if (r && r.ok) { toast('订阅已更新', 'success'); await loadProfiles(); await refreshStatus(); }
      else toast((r && r.error) || '更新订阅失败', 'error');
    } catch (e) { toast((e && e.message) || '更新订阅失败', 'error'); }
    st.busy = '';
    renderChrome();
  }
  async function doProfileDelete(id) {
    if (!id || st.busy) return;
    var p = st.profiles.find(function (x) { return x.id === id; });
    var ok = await confirmDialog('删除配置', '确定删除配置「' + ((p && p.name) || id) + '」吗？', '删除');
    if (!ok) return;
    st.busy = '删除配置…';
    renderChrome();
    try {
      var r = await api().vpnProfileDelete(id);
      if (r && r.ok) { toast('已删除配置', 'success'); await loadProfiles(); await refreshStatus(); }
      else toast((r && r.error) || '删除失败', 'error');
    } catch (e) { toast((e && e.message) || '删除失败', 'error'); }
    st.busy = '';
    renderChrome();
  }

  /* ============ 代理 Proxies ============ */
  async function loadProxies(showToast) {
    var running = !!(st.status && st.status.running);
    if (!running) { st.groups = []; renderProxies(); return; }
    st.proxyLoading = true;
    if (st.tab === 'proxies') renderProxies();
    try {
      var r = await api().vpnProxies();
      if (r && r.ok) { st.groups = r.groups || []; st.proxies = r.proxies || {}; }
      else if (showToast) toast((r && r.error) || '读取代理失败', 'error');
    } catch (e) { if (showToast) toast((e && e.message) || '读取代理失败', 'error'); }
    st.proxyLoading = false;
    if (st.tab === 'proxies') renderProxies();
  }
  function delayBadge(name) {
    var d = st.delayMap[name];
    var attrs = ' data-vpn-act="node-delay" data-node="' + esc(name) + '" title="点击单独测试该节点延迟"';
    if (!d) return '<span class="vpn-delay vpn-delay-test"' + attrs + '>测速</span>';
    if (d.testing) return '<span class="vpn-delay testing"' + attrs + '>测速中…</span>';
    if (d.error) return '<span class="vpn-delay error"' + attrs + '>超时</span>';
    var ms = Number(d.delay) || 0;
    var cls = ms < 200 ? 'good' : (ms < 500 ? 'mid' : 'slow');
    return '<span class="vpn-delay ' + cls + '"' + attrs + '>' + ms + ' ms</span>';
  }
  function currentMode() {
    return (st.status && st.status.settings && st.status.settings.mode) || 'rule';
  }
  function visibleGroups() {
    if (currentMode() === 'global') {
      var g = st.groups.find(function (x) { return x.name === 'GLOBAL'; });
      if (!g && st.proxies && st.proxies.GLOBAL) {
        g = { name: 'GLOBAL', type: st.proxies.GLOBAL.type || 'Selector', now: st.proxies.GLOBAL.now || '', all: (st.proxies.GLOBAL.all || []).slice() };
      }
      if (!g) return [];
      // 全局模式只列可直接选为全局出口的节点，排除规则代理组条目
      var leaves = (g.all || []).filter(function (n) { var p = st.proxies[n]; return !(p && Array.isArray(p.all)); });
      if (!leaves.length) leaves = (g.all || []).slice();
      var dIdx = leaves.indexOf('DIRECT');
      if (dIdx > 0) { leaves.splice(dIdx, 1); leaves.unshift('DIRECT'); }
      return [{ name: 'GLOBAL', title: '全局 GLOBAL', type: g.type || 'Selector', now: g.now || '', all: leaves, isGlobal: true }];
    }
    // 规则模式：按「被其他代理组引用的次数」降序（被引用越多越靠前，如「选择节点」），相同则保持配置原始顺序
    var all = st.groups || [];
    var groupNames = {};
    for (var i = 0; i < all.length; i++) { if (all[i] && all[i].name) groupNames[all[i].name] = true; }
    var refs = {};
    for (var j = 0; j < all.length; j++) {
      var g0 = all[j];
      if (!g0 || g0.name === 'GLOBAL') continue;
      var members = g0.all || [];
      for (var k = 0; k < members.length; k++) {
        var m = members[k];
        if (m && m !== g0.name && groupNames[m]) refs[m] = (refs[m] || 0) + 1;
      }
    }
    var ruleGroups = all.filter(function (g) { return g.name !== 'GLOBAL'; });
    return ruleGroups.map(function (g, idx) { return { g: g, idx: idx, refs: refs[g.name] || 0 }; })
      .sort(function (a, b) { return (b.refs - a.refs) || (a.idx - b.idx); })
      .map(function (x) { var gg = x.g; gg.refs = x.refs; return gg; });
  }
  function modeStatusNote(mode) {
    return mode === 'global' ? '全局模式：所有流量经 GLOBAL 出口 · 点击节点切换' : '规则模式：按分流规则走对应代理组 · 点击节点切换';
  }
  function renderProxies() {
    var body = $('vpn-body');
    if (!body) return;
    var running = !!(st.status && st.status.running);
    if (!running) {
      body.innerHTML = '<div class="vpn-empty"><i class="fa-solid fa-signal"></i><div>内核未启动，启动后即可查看代理组与节点</div><button type="button" class="vpn-btn vpn-btn-primary" id="vpn-empty-start"><i class="fa-solid fa-play"></i> 启动内核</button></div>';
      var eb = $('vpn-empty-start');
      if (eb) eb.addEventListener('click', doForceRestartCore);
      return;
    }
    var mode = currentMode();
    var list = visibleGroups();
    var html = '<div class="vpn-mode-bar"><span class="vpn-section-title"><i class="fa-solid fa-sliders"></i> 出站模式</span><div class="vpn-mode-seg" id="vpn-mode-seg">' +
      '<button type="button" data-mode="rule"' + (mode === 'rule' ? ' class="active"' : '') + '>规则</button>' +
      '<button type="button" data-mode="global"' + (mode === 'global' ? ' class="active"' : '') + '>全局</button>' +
      '</div></div>' +
      '<div class="vpn-toolbar"><div class="vpn-toolbar-left"><span class="vpn-section-title"><i class="fa-solid fa-signal"></i> ' + (mode === 'global' ? '全局节点' : '代理组') + '</span><span class="vpn-muted">' + (st.proxyLoading ? '加载中…' : modeStatusNote(mode)) + '</span></div>' +
      '<div class="vpn-toolbar-right"><button type="button" class="vpn-btn" data-vpn-act="proxies-refresh"><i class="fa-solid fa-rotate"></i> 刷新</button></div></div>';
    if (!list.length) {
      html += '<div class="vpn-empty"><i class="fa-solid fa-satellite-dish"></i><div>' + (mode === 'global' ? '全局组 GLOBAL 暂无可选节点' : '当前配置没有代理组（仅包含规则）') + '</div></div>';
    } else {
      html += list.map(function (g) {
        var isSelector = g.type === 'Selector';
        var nowProxy = (g.now && st.proxies) ? st.proxies[g.now] : null;
        var nowIsGroup = !!(nowProxy && Array.isArray(nowProxy.all));
        var nowDead = !!(g.now && nowProxy && nowProxy.alive === false);
        var ordered = (g.all || []).slice();
        var directIdx = ordered.indexOf('DIRECT');
        if (directIdx > 0) { ordered.splice(directIdx, 1); ordered.unshift('DIRECT'); }
        var nodesHtml = ordered.map(function (node) {
          var sel = g.now === node;
          var type = (st.proxies[node] && st.proxies[node].type) || '';
          return '<button type="button" class="vpn-node' + (sel ? ' selected' : '') + (isSelector ? '' : ' is-readonly') + '" data-vpn-act="node-select" data-group="' + esc(g.name) + '" data-node="' + esc(node) + '" data-can-select="' + (isSelector ? '1' : '0') + '" title="' + esc(node) + (type ? ' · ' + type : '') + '">' +
            '<span class="vpn-node-ico"><i class="fa-solid ' + (/DIRECT|REJECT|PASS/i.test(node) ? 'fa-arrow-right-arrow-left' : 'fa-location-dot') + '"></i></span>' +
            '<span class="vpn-node-main"><span class="vpn-node-name">' + esc(node) + '</span><span class="vpn-node-sub">' + esc(type || (sel ? '当前节点' : '')) + '</span></span>' +
            delayBadge(node) +
            (sel ? '<i class="fa-solid fa-circle-check vpn-node-check"></i>' : '') +
          '</button>';
        }).join('');
        return '<section class="vpn-group">' +
          '<div class="vpn-group-head"><div class="vpn-group-title"><i class="fa-solid fa-diagram-project"></i><span>' + esc(g.title || g.name) + '</span><span class="vpn-badge">' + esc(g.type || 'Group') + '</span><span class="vpn-group-now">当前：<b>' + esc(g.now || '--') + '</b></span>' +
          (nowDead ? '<span class="vpn-badge vpn-badge-warn" title="该节点当前标记为不可用，可点击节点「测速」确认或切换到其他节点">当前节点可能不可用</span>' : '') +
          ((nowIsGroup && mode === 'global') ? '<span class="vpn-badge vpn-badge-warn">当前指向代理组，请直接选择一个节点</span>' : '') +
          '</div>' +
          '<button type="button" class="vpn-btn vpn-btn-sm" data-vpn-act="group-delay" data-group="' + esc(g.name) + '"><i class="fa-solid fa-gauge-high"></i> 测速</button></div>' +
          '<div class="vpn-node-grid">' + nodesHtml + '</div></section>';
      }).join('');
    }
    body.innerHTML = html;
  }
  async function doSelectProxy(group, node) {
    if (!group || !node) return;
    var r = await api().vpnSelectProxy({ group: group, name: node });
    if (r && r.ok) { toast('已切换到 ' + node, 'success'); await loadProxies(); }
    else toast((r && r.error) || '切换节点失败', 'error');
  }
  async function doNodeDelay(node) {
    if (!node) return;
    st.delayMap[node] = { testing: true };
    if (st.tab === 'proxies') renderProxies();
    try {
      var r = await api().vpnProxyDelay({ name: node, timeout: 5000 });
      var ms = (r && r.ok && r.data && r.data.delay != null) ? Number(r.data.delay) : NaN;
      if (isFinite(ms) && ms >= 0) st.delayMap[node] = { delay: ms };
      else st.delayMap[node] = { error: true };
    } catch (e) { st.delayMap[node] = { error: true }; }
    if (st.tab === 'proxies') renderProxies();
  }
  async function doGroupDelay(group) {
    var g = visibleGroups().find(function (x) { return x.name === group; });
    if (!g) return;
    var nodes = (g.all || []).slice();
    if (!nodes.length) return;
    st.delaySeq = (st.delaySeq || 0) + 1;
    var mySeq = st.delaySeq;
    nodes.forEach(function (n) { st.delayMap[n] = { testing: true }; });
    if (st.tab === 'proxies') renderProxies();
    var nextIdx = 0, active = 0, CONCURRENCY = 8, renderTimer = null;
    function scheduleRender() {
      if (renderTimer) return;
      renderTimer = setTimeout(function () {
        renderTimer = null;
        if (st.delaySeq === mySeq && st.tab === 'proxies') renderProxies();
      }, 80);
    }
    function pump() {
      while (active < CONCURRENCY && nextIdx < nodes.length) {
        (function (node) {
          active++;
          api().vpnProxyDelay({ name: node, timeout: 5000 }).then(function (r) {
            if (st.delaySeq !== mySeq) return;
            var ms = (r && r.ok && r.data && r.data.delay != null) ? Number(r.data.delay) : NaN;
            if (isFinite(ms) && ms >= 0) st.delayMap[node] = { delay: ms };
            else st.delayMap[node] = { error: true };
          }).catch(function () {
            if (st.delaySeq === mySeq) st.delayMap[node] = { error: true };
          }).then(function () {
            active--;
            if (st.delaySeq !== mySeq) return;
            scheduleRender();
            pump();
          });
        })(nodes[nextIdx++]);
      }
    }
    pump();
  }

  /* ============ 规则 Rules ============ */
  async function loadRules(showToast) {
    var running = !!(st.status && st.status.running);
    if (!running) { st.rules = []; if (st.tab === 'rules') renderRules(); return; }
    try {
      var r = await api().vpnRules();
      if (r && r.ok) st.rules = r.rules || [];
      else if (showToast) toast((r && r.error) || '读取规则失败', 'error');
    } catch (e) { if (showToast) toast((e && e.message) || '读取规则失败', 'error'); }
    if (st.tab === 'rules') renderRules();
  }
  function renderRules() {
    var body = $('vpn-body');
    if (!body) return;
    var running = !!(st.status && st.status.running);
    if (!running) { body.innerHTML = '<div class="vpn-empty"><i class="fa-solid fa-list-check"></i><div>内核未启动</div></div>'; return; }
    body.innerHTML = '<div class="vpn-toolbar"><div class="vpn-toolbar-left"><span class="vpn-section-title"><i class="fa-solid fa-list-check"></i> 分流规则</span><span class="vpn-muted" id="vpn-rules-count"></span></div>' +
      '<div class="vpn-toolbar-right"><input id="vpn-rule-search" class="vpn-input" placeholder="搜索类型 / 内容 / 策略" value="' + esc(st.ruleSearch) + '"><button type="button" class="vpn-btn" data-vpn-act="rules-refresh"><i class="fa-solid fa-rotate"></i> 刷新</button></div></div>' +
      '<div class="vpn-table-wrap"><table class="vpn-table"><thead><tr><th style="width:150px;">类型</th><th>匹配内容</th><th style="width:170px;">策略</th></tr></thead><tbody id="vpn-rules-body"></tbody></table></div>';
    renderRuleRows();
  }
  function renderRuleRows() {
    var tb = $('vpn-rules-body');
    if (!tb) return;
    var q = String(st.ruleSearch || '').trim().toLowerCase();
    var list = st.rules.filter(function (r) {
      if (!q) return true;
      return (String(r.type || '') + ' ' + String(r.payload || '') + ' ' + String(r.proxy || '')).toLowerCase().indexOf(q) >= 0;
    });
    var cnt = $('vpn-rules-count');
    if (cnt) cnt.textContent = '共 ' + st.rules.length + ' 条' + (q ? '，匹配 ' + list.length + ' 条' : '');
    if (!list.length) { tb.innerHTML = '<tr><td colspan="3" class="vpn-empty-cell">' + (st.rules.length ? '没有匹配的规则' : '暂无规则') + '</td></tr>'; return; }
    tb.innerHTML = list.slice(0, 1200).map(function (r) {
      return '<tr><td><span class="vpn-badge">' + esc(r.type || '') + '</span></td><td class="vpn-mono">' + esc(r.payload || '') + '</td><td><span class="vpn-rule-proxy">' + esc(r.proxy || '') + '</span></td></tr>';
    }).join('') + (list.length > 1200 ? '<tr><td colspan="3" class="vpn-empty-cell">仅显示前 1200 条</td></tr>' : '');
  }

  /* ============ 连接 Connections ============ */
  function renderConnections() {
    var body = $('vpn-body');
    if (!body) return;
    body.innerHTML = '<div class="vpn-toolbar">' +
      '<div class="vpn-toolbar-left"><span class="vpn-section-title"><i class="fa-solid fa-diagram-project"></i> 活动连接</span><span class="vpn-muted" id="vpn-conn-stats"></span></div>' +
      '<div class="vpn-toolbar-right"><input id="vpn-conn-search" class="vpn-input" placeholder="搜索主机 / 规则 / 节点" value="' + esc(st.connSearch) + '"><button type="button" class="vpn-btn vpn-btn-danger-ghost" data-vpn-act="conn-close-all"><i class="fa-solid fa-ban"></i> 关闭全部</button></div></div>' +
      '<div class="vpn-table-wrap"><table class="vpn-table"><thead><tr><th style="width:70px;">类型</th><th>主机 / 目标</th><th style="width:110px;">端口</th><th style="width:180px;">规则</th><th style="width:190px;">链路</th><th style="width:90px;">上传</th><th style="width:90px;">下载</th><th style="width:50px;"></th></tr></thead><tbody id="vpn-conn-body"></tbody></table></div>';
    renderConnRows();
  }
  function renderConnRows() {
    var tb = $('vpn-conn-body');
    if (!tb) return;
    var q = String(st.connSearch || '').trim().toLowerCase();
    var list = st.conns.filter(function (c) {
      if (!q) return true;
      return (String(c.host || '') + ' ' + String(c.rule || '') + ' ' + String((c.chains || []).join(' ')) + ' ' + String(c.dest || '')).toLowerCase().indexOf(q) >= 0;
    });
    var stats = $('vpn-conn-stats');
    if (stats) stats.textContent = '活动 ' + st.conns.length + ' 条 · ↑ ' + fmtSpeed(st.totals.upSpeed) + ' · ↓ ' + fmtSpeed(st.totals.downSpeed) + ' · 累计 ↑ ' + fmtBytes(st.totals.up) + ' / ↓ ' + fmtBytes(st.totals.down);
    if (!list.length) { tb.innerHTML = '<tr><td colspan="8" class="vpn-empty-cell">' + (st.conns.length ? '没有匹配的连接' : '暂无活动连接') + '</td></tr>'; return; }
    tb.innerHTML = list.slice(0, 300).map(function (c) {
      var chains = Array.isArray(c.chains) && c.chains.length ? c.chains.slice().reverse().join(' → ') : '-';
      return '<tr><td><span class="vpn-badge">' + esc(String(c.type || 'tcp').toUpperCase()) + '</span></td>' +
        '<td class="vpn-mono">' + esc(c.host || c.dest || '') + '</td>' +
        '<td class="vpn-mono">' + esc(c.port || '') + '</td>' +
        '<td><span class="vpn-rule-proxy">' + esc(c.rule || '') + '</span>' + (c.rulePayload ? '<span class="vpn-conn-rulepayload">' + esc(c.rulePayload) + '</span>' : '') + '</td>' +
        '<td class="vpn-conn-chain">' + esc(chains) + '</td>' +
        '<td class="vpn-mono">' + fmtBytes(c.up) + '</td>' +
        '<td class="vpn-mono">' + fmtBytes(c.down) + '</td>' +
        '<td><button type="button" class="vpn-icon-btn" title="关闭连接" data-vpn-act="conn-close" data-id="' + esc(c.id) + '"><i class="fa-solid fa-xmark"></i></button></td></tr>';
    }).join('');
  }
  async function doCloseConn(id) {
    var r = await api().vpnCloseConnection(id);
    if (!r || !r.ok) toast((r && r.error) || '关闭连接失败', 'error');
  }
  async function doCloseAllConns() {
    var r = await api().vpnCloseAllConnections();
    if (r && r.ok) toast('已关闭全部连接', 'success');
    else toast((r && r.error) || '关闭连接失败', 'error');
  }

  /* ============ 日志 Logs ============ */
  async function loadLogs() {
    try {
      var r = await api().vpnGetLogs();
      if (r && r.ok && Array.isArray(r.logs)) st.logs = r.logs.slice(-500).map(function (l) { return typeof l === 'string' ? { line: l, ts: 0 } : l; });
    } catch (e) {}
    if (st.tab === 'logs') renderLogs();
  }
  function renderLogs() {
    var body = $('vpn-body');
    if (!body) return;
    body.innerHTML = '<div class="vpn-logs-wrap"><div class="vpn-toolbar"><div class="vpn-toolbar-left"><span class="vpn-section-title"><i class="fa-solid fa-terminal"></i> 内核日志</span><span class="vpn-muted" id="vpn-log-count"></span></div>' +
      '<div class="vpn-toolbar-right"><input id="vpn-log-search" class="vpn-input" placeholder="搜索日志" value="' + esc(st.logSearch) + '">' +
      '<label class="vpn-check"><input type="checkbox" id="vpn-log-autoscroll"' + (st.autoScroll ? ' checked' : '') + '> 自动滚动</label>' +
      '<button type="button" class="vpn-btn" data-vpn-act="logs-clear"><i class="fa-solid fa-broom"></i> 清空</button></div></div>' +
      '<div class="vpn-log-box" id="vpn-log-box"></div></div>';
    renderLogLines();
  }
  function renderLogLines() {
    var box = $('vpn-log-box');
    if (!box) return;
    var q = String(st.logSearch || '').trim().toLowerCase();
    var logText = function (l) { return typeof l === 'string' ? l : ((l && l.line) || ''); };
    var list = st.logs.filter(function (l) { return !q || logText(l).toLowerCase().indexOf(q) >= 0; });
    var cnt = $('vpn-log-count');
    if (cnt) cnt.textContent = '共 ' + st.logs.length + ' 行' + (q ? '，匹配 ' + list.length + ' 行' : '');
    if (!list.length) { box.innerHTML = '<div class="vpn-empty-cell">' + (st.logs.length ? '没有匹配的日志' : '暂无日志') + '</div>'; return; }
    box.innerHTML = list.slice(-400).map(function (l) { return '<div class="vpn-log-line">' + esc(logText(l)) + '</div>'; }).join('');
    if (st.autoScroll) box.scrollTop = box.scrollHeight;
  }
  function appendLog(d) {
    if (!d || !d.line) return;
    st.logs.push({ line: d.line, ts: d.ts || Date.now() });
    if (st.logs.length > 600) st.logs.splice(0, st.logs.length - 600);
    if (st.tab !== 'logs') return;
    var box = $('vpn-log-box');
    if (!box) { renderLogs(); return; }
    var q = String(st.logSearch || '').trim().toLowerCase();
    if (q && String(d.line).toLowerCase().indexOf(q) < 0) return;
    var cnt = $('vpn-log-count');
    if (cnt) cnt.textContent = '共 ' + st.logs.length + ' 行';
    if (box.querySelector('.vpn-empty-cell')) box.innerHTML = '';
    var line = document.createElement('div');
    line.className = 'vpn-log-line';
    line.textContent = d.line;
    box.appendChild(line);
    while (box.childElementCount > 420) box.removeChild(box.firstChild);
    if (st.autoScroll) box.scrollTop = box.scrollHeight;
  }

  /* ============ 设置 Settings ============ */
  function renderSettings() {
    var body = $('vpn-body');
    if (!body) return;
    var s = st.status || {};
    var settings = s.settings || {};
    body.innerHTML =
      '<div class="vpn-settings-wrap vpn-settings-single">' +
        '<section class="vpn-settings-card">' +
          '<div class="vpn-settings-title"><i class="fa-solid fa-microchip"></i> 内核目录与选择</div>' +
          '<div class="vpn-kv"><span>状态</span><b>' + (s.coreExists ? ('已就绪 · ' + esc(s.coreVersion || 'mihomo')) : '未下载') + '</b></div>' +
          '<div class="vpn-kv"><span>内核路径</span><b class="vpn-mono" title="' + esc(s.corePath || '') + '">' + esc(s.corePath || '未找到') + '</b></div>' +
          (settings.corePath ? '<div class="vpn-kv"><span>手动指定</span><b class="vpn-mono">' + esc(settings.corePath) + '</b></div>' : '') +
          '<div class="vpn-settings-actions">' +
            '<button type="button" class="vpn-btn" data-vpn-act="core-pick"><i class="fa-solid fa-folder-open"></i> 选择本地内核</button>' +
            '<button type="button" class="vpn-btn" data-vpn-act="core-ensure"><i class="fa-solid fa-circle-down"></i> 下载 / 校验内核</button>' +
            '<button type="button" class="vpn-btn" data-vpn-act="open-dir"><i class="fa-solid fa-folder-open"></i> 打开配置目录</button>' +
          '</div>' +
          '<div class="vpn-settings-hint">首次启动会从 GitHub 自动下载 mihomo（失败自动尝试 gh-proxy 国内镜像）到用户目录 tools。若被火绒等安全软件拦截，请将配置目录加入信任区，或点击「选择本地内核」指定已有的 mihomo.exe / clash-win64.exe。</div>' +
        '</section>' +
      '</div>';
  }

  /* ============ 主进程事件 ============ */
  function bindEvents() {
    var a = api();
    try { if (a.onVpnStatus) a.onVpnStatus(function () { refreshStatus().then(function () { if (st.tab === 'general' && !st.busy) renderGeneral(); }); if (st.tab === 'proxies' && !(st.status && st.status.running)) renderProxies(); }); } catch (e) {}
    try {
      if (a.onVpnConnections) a.onVpnConnections(function (d) {
        if (!d) return;
        st.conns = d.connections || [];
        st.totals = { up: d.upTotal || 0, down: d.downTotal || 0, upSpeed: d.upSpeed || 0, downSpeed: d.downSpeed || 0 };
        renderChrome();
        if (st.tab === 'connections') renderConnRows();
      });
    } catch (e) {}
    try { if (a.onVpnLog) a.onVpnLog(function (d) { appendLog(d); }); } catch (e) {}
    try {
      if (a.onVpnCoreDownload) a.onVpnCoreDownload(function (d) {
        st.coreDl = d || null;
        renderChrome();
      });
    } catch (e) {}
  }

  window.vpnPageActivate = async function () {
    if (!ensureShell()) return;
    if (!st.inited) {
      st.inited = true;
      bindEvents();
      await refreshStatus();
      await loadProfiles();
      renderTab(true);
      loadTab();
    } else {
      await refreshStatus();
      if (st.tab === 'general') renderGeneral();
      else if (st.tab === 'profiles') await loadProfiles();
      else if (st.tab === 'proxies') await loadProxies();
      else if (st.tab === 'rules') await loadRules();
      else if (st.tab === 'logs') await loadLogs();
    }
  };
})();
