(function () {
  'use strict';
  var api = window.trayAPI;
  function $(id) { return document.getElementById(id); }
  var card = $('tp-card');
  var verEl = $('tp-ver');
  var sysToggle = $('tp-sysproxy-toggle'), stateEl = $('tp-vpn-state'), groupsEl = $('tp-vpn-groups');
  var nodesToggle = $('tp-nodes-toggle'), nodesLabel = $('tp-nodes-label'), nodesCur = $('tp-nodes-cur'), nodesChev = $('tp-nodes-chev');
  var nodesSection = $('tp-nodes-section');
  var topToggle = $('tp-top-toggle'), clickToggle = $('tp-click-toggle'), themeSwitch = $('tp-theme-switch');
  var busy = false, curGroup = '', nodesExpanded = false;
  var lastMg = null, lastRunning = false, isDark = false;

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function modeName(m) { return m === 'global' ? '全局' : m === 'direct' ? '直连' : '规则'; }
  function pickMainGroup(groups, proxies, mode) {
    groups = groups || []; proxies = proxies || {};
    if (mode === 'global') {
      var g = groups.find(function (x) { return x && x.name === 'GLOBAL'; });
      if (!g && proxies.GLOBAL) g = { name: 'GLOBAL', type: proxies.GLOBAL.type, now: proxies.GLOBAL.now, all: (proxies.GLOBAL.all || []).slice() };
      if (!g) return null;
      var leaves = (g.all || []).filter(function (n) { var p = proxies[n]; return !(p && Array.isArray(p.all)); });
      return { name: g.name, now: g.now || '', all: leaves.length ? leaves : (g.all || []) };
    }
    var cands = groups.filter(function (g) { return g && g.name !== 'GLOBAL' && g.all && g.all.length; });
    if (!cands.length) return null;
    var pref = cands.find(function (g) { return /节点选择|Proxy|代理|Select|PROXY/i.test(g.name); });
    var g2 = pref || cands[0];
    var leaves2 = (g2.all || []).filter(function (n) { var p = proxies[n]; return !(p && Array.isArray(p.all)); });
    return { name: g2.name, now: g2.now || '', all: leaves2.length ? leaves2 : (g2.all || []) };
  }

  function renderNodes() {
    var mg = lastMg, running = lastRunning;
    curGroup = (mg && mg.name) || '';
    nodesLabel.textContent = '节点列表' + (running && mg && mg.all && mg.all.length ? '（' + mg.all.length + '）' : '');
    if (!running) nodesCur.textContent = '未启动';
    else nodesCur.textContent = (mg && mg.now) ? mg.now : '';
    if (!nodesExpanded) { groupsEl.innerHTML = ''; return; }
    if (!running) { groupsEl.innerHTML = '<div class="tp-empty">VPN 未启动</div>'; return; }
    if (!mg || !mg.all || !mg.all.length) { groupsEl.innerHTML = '<div class="tp-empty">暂无可切换的节点</div>'; return; }
    var html = '<div class="tp-group-title">' + esc(mg.name) + ' · ' + mg.all.length + ' 个节点</div><div class="tp-node-list">';
    mg.all.forEach(function (nm) {
      var act = (nm === mg.now);
      html += '<button type="button" class="tp-node' + (act ? ' active' : '') + '" data-node="' + esc(nm) + '"><span class="tp-node-name">' + esc(nm) + '</span>' + (act ? '<i class="fa-solid fa-check"></i>' : '') + '</button>';
    });
    html += '</div>';
    groupsEl.innerHTML = html;
  }

  function setNodesExpanded(on) {
    nodesExpanded = !!on;
    groupsEl.classList.toggle('open', nodesExpanded);
    nodesChev.classList.toggle('open', nodesExpanded);
    renderNodes();
    if (api && api.setHeight) { try { api.setHeight(nodesExpanded ? 608 : 432); } catch (e) {} }
  }

  function applyTheme(dark) {
    isDark = !!dark;
    document.body.classList.toggle('tp-light', !isDark);
    themeSwitch.classList.toggle('dark', isDark);
  }

  async function refreshFlags() {
    if (!api) return;
    try {
      var s = await api.getState();
      if (!s) return;
      if (s.version) verEl.textContent = 'v' + s.version;
      topToggle.checked = !!s.alwaysOnTop;
      clickToggle.checked = !!s.clickThrough;
      applyTheme(!!s.darkMode);
    } catch (e) {}
  }

  async function refresh() {
    if (!api) return;
    try {
      var st = await api.vpnStatus();
      if (st && st.ok) {
        var running = !!st.running;
        var mode = (st.settings && st.settings.mode) || 'rule';
        var sysOn = !!(st.settings && st.settings.systemProxy);
        sysToggle.checked = sysOn;
        var base = running ? ('VPN 运行中 · 模式：' + modeName(mode)) : 'VPN 未启动';
        stateEl.textContent = base + ' · 系统代理：' + (sysOn ? '已开启' : '已关闭');
        if (running) {
          var pr = await api.vpnProxies();
          var proxies = (pr && pr.ok) ? (pr.proxies || {}) : {};
          var groups = (pr && pr.ok) ? (pr.groups || []) : [];
          lastMg = pickMainGroup(groups, proxies, mode);
          lastRunning = true;
          if (lastMg && lastMg.now) stateEl.textContent += ' · 当前：' + lastMg.now;
        } else {
          lastMg = null; lastRunning = false;
        }
        renderNodes();
      } else {
        stateEl.textContent = '读取状态失败';
      }
    } catch (e) {
      stateEl.textContent = '读取状态失败';
    }
  }

  $('tp-open-main').onclick = function () { if (api) api.openMain(); };
  $('tp-quit').onclick = function () { if (api) api.quit(); };

  sysToggle.onchange = async function () {
    if (busy || !api) return;
    busy = true;
    var want = sysToggle.checked;
    sysToggle.disabled = true;
    stateEl.textContent = want ? '正在开启系统代理…' : '正在关闭系统代理…';
    var r = null;
    try { r = await api.vpnSetSystemProxy(want); } catch (e) { r = { ok: false, error: (e && e.message) || String(e) }; }
    busy = false;
    sysToggle.disabled = false;
    if (r && r.ok) {
      await refresh();
    } else {
      sysToggle.checked = !want;
      stateEl.textContent = (r && r.error) || '设置系统代理失败';
      setTimeout(refresh, 1800);
    }
  };

  nodesToggle.onclick = function () { setNodesExpanded(!nodesExpanded); };

  groupsEl.onclick = async function (e) {
    var b = e.target.closest ? e.target.closest('.tp-node') : null;
    if (!b || busy || !api) return;
    var node = b.getAttribute('data-node') || '';
    if (!node || !curGroup) return;
    busy = true;
    stateEl.textContent = '正在切换到 ' + node + ' …';
    var r = null;
    try { r = await api.vpnSelectProxy({ group: curGroup, name: node }); } catch (e) { r = { ok: false, error: (e && e.message) || String(e) }; }
    busy = false;
    if (r && r.ok === false) { stateEl.textContent = r.error || '切换节点失败'; setTimeout(refresh, 1500); return; }
    setTimeout(refresh, 300);
  };

  topToggle.onchange = async function () {
    if (!api) return;
    var want = topToggle.checked;
    try {
      var r = await api.setAlwaysOnTop(want);
      topToggle.checked = !!r;
    } catch (e) { topToggle.checked = !want; }
  };

  clickToggle.onchange = async function () {
    if (!api) return;
    var want = clickToggle.checked;
    try {
      var r = await api.setClickThrough(want);
      clickToggle.checked = !!r;
    } catch (e) { clickToggle.checked = !want; }
  };

  function toggleTheme() {
    if (!api) return;
    var next = !isDark;
    applyTheme(next);
    api.setDarkMode(next).then(function (r) { applyTheme(!!r); }).catch(function () {});
  }
  themeSwitch.onclick = toggleTheme;
  themeSwitch.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleTheme(); }
  });

  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && api) api.hide(); });

  if (api) {
    api.onShown(function () {
      // 每次弹出默认折叠节点列表并重播弹出动画
      setNodesExpanded(false);
      if (card) {
        card.classList.remove('tp-in');
        void card.offsetWidth;
        card.classList.add('tp-in');
      }
      refreshFlags();
      refresh();
    });
    api.onVpnStatus(function () { refresh(); });
  }
  refreshFlags();
  refresh();
})();
