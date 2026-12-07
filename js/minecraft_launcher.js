//upload-system-client Minecraft Launcher
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  var API = window.electronAPI || {};
  var toast = window.showToast || function () {};
  var mcFolderList = [];
  var mcActiveFolder = localStorage.getItem('mcActiveFolder') || '';
  var mcOfflineName = localStorage.getItem('mcOfflineName') || '';
  var mcSelVid = '';

  function readFolders() {
    try { mcFolderList = JSON.parse(localStorage.getItem('mcFolderList') || '[]') || []; }
    catch (e) { mcFolderList = []; }
  }
  function saveFolders() { try { localStorage.setItem('mcFolderList', JSON.stringify(mcFolderList)); } catch (e) {} }
  function folderTitle(p) { var s = (p || '').split(/[\\/]/); return s[s.length - 1] || p || ''; }

  function skin(img, url) {
    if (!img) return;
    if (!url) { img.onerror = function () { img.onerror = null; }; return; }
    var base = String(url).replace(/^http:\/\//i, 'https://');
    var key = 'mcSkin_' + encodeURIComponent(base);
    try { var c0 = localStorage.getItem(key); if (c0) { img.onerror = null; img.src = c0; return; } } catch (e) {}
    var t = 0;
    function go() {
      t++;
      var im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = function () {
        try {
          var c = document.createElement('canvas');
          c.width = 96; c.height = 96;
          var g = c.getContext('2d');
          g.imageSmoothingEnabled = false;
          g.drawImage(im, 8, 8, 8, 8, 4, 4, 88, 88);
          g.drawImage(im, 40, 8, 8, 8, 0, 0, 96, 96);
          img.onerror = null;
          var dv = c.toDataURL('image/png');
          try { localStorage.setItem(key, dv); } catch (e) {}
          img.src = dv;
        } catch (e) { if (t < 3) setTimeout(go, 250); else img.onerror = null; }
      };
      im.onerror = function () { if (t < 3) setTimeout(go, 250); else img.onerror = null; };
      im.src = base;
    }
    go();
  }
  function officialSkin(name, cb) {
    var done = function (u) { if (cb) cb(u || ''); };
    var parse = function (d) {
      var v = d && d.properties && d.properties[0] && d.properties[0].value;
      if (!v) return done(null);
      try { var tx = JSON.parse(atob(v)); done((tx.textures && tx.textures.SKIN && tx.textures.SKIN.url) || null); }
      catch (e) { done(null); }
    };
    if (!name) {
      fetch('https://sessionserver.mojang.com/session/minecraft/profile/069a79f444e94726a5befca90e38aaf5')
        .then(function (r) { return r.status === 200 ? r.json() : null; }).then(parse).catch(function () { done(null); });
      return;
    }
    fetch('https://api.mojang.com/users/profiles/minecraft/' + encodeURIComponent(name))
      .then(function (r) { return r.status === 200 ? r.json() : null; })
      .then(function (b) {
        if (!b || !b.id) return done(null);
        return fetch('https://sessionserver.mojang.com/session/minecraft/profile/' + b.id)
          .then(function (r) { return r.status === 200 ? r.json() : null; }).then(parse);
      })
      .catch(function () { done(null); });
  }
  function msSkin(img, url) { if (!img) return; if (!url) { officialSkin('', function (u) { skin(img, u); }); return; } skin(img, url); }
  function headAvatar(img, name) {
    if (!img) return;
    var n = (typeof name === 'string' ? name : '').trim() || 'steve';
    var key = 'mcHead_' + n;
    try { var h = localStorage.getItem(key); if (h) { img.onerror = null; img.src = h; return; } } catch (e) {}
    var url = 'https://mc-heads.net/avatar/' + encodeURIComponent(n) + '/64';
    var t = 0;
    function go() {
      t++;
      var im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = function () {
        try {
          var c = document.createElement('canvas');
          c.width = im.naturalWidth || 64; c.height = im.naturalHeight || 64;
          var g = c.getContext('2d');
          g.drawImage(im, 0, 0);
          var dv = c.toDataURL('image/png');
          try { localStorage.setItem(key, dv); } catch (e) {}
          img.onerror = null;
          img.src = dv;
        } catch (e) { if (t < 3) setTimeout(go, 300); else img.onerror = null; }
      };
      im.onerror = function () { if (t < 3) setTimeout(go, 300); else img.onerror = null; };
      im.src = url;
    }
    go();
  }

  function refreshAccount() {
    var tab = 'offline';
    try { tab = localStorage.getItem('mcAccountTab') || 'offline'; } catch (e) {}
    Array.prototype.forEach.call(document.querySelectorAll('.mla-account-tab'), function (x) {
      x.classList.toggle('active', x.getAttribute('data-id') === tab);
    });
    var off = $('mla-account-offline'), ms = $('mla-account-microsoft');
    if (off) off.style.display = tab === 'offline' ? '' : 'none';
    if (ms) ms.style.display = tab === 'microsoft' ? '' : 'none';
    var offAv = $('mla-offline-avatar');
    if (offAv) headAvatar(offAv, 'steve');
    var nameEl = $('mla-offline-name');
    if (nameEl) { nameEl.value = mcOfflineName; nameEl.placeholder = mcOfflineName ? '' : '未设置'; }
    var prof = null;
    try { prof = JSON.parse(localStorage.getItem('mcMsProfile') || 'null'); } catch (e) {}
    var pBox = $('mla-ms-profile'), loginBtn = $('mla-ms-login-btn');
    if (prof && prof.username) {
      var pn = $('mla-ms-name'); if (pn) pn.textContent = prof.username;
      msSkin($('mla-ms-avatar'), prof.avatar || '');
      if (pBox) pBox.style.display = '';
      if (loginBtn) loginBtn.style.display = 'none';
    } else {
      if (pBox) pBox.style.display = 'none';
      if (loginBtn) loginBtn.style.display = '';
    }
  }

  var nameEditing = false;
  function nameShowMode() {
    nameEditing = false;
    var e = $('mla-name-edit');
    if (e) { e.setAttribute('title', '修改玩家名'); e.innerHTML = '<i class="fa-solid fa-pen"></i>'; }
    var inp = $('mla-offline-name');
    if (inp) { inp.classList.remove('editing'); inp.readOnly = true; inp.value = mcOfflineName; inp.placeholder = mcOfflineName ? '' : '未设置'; }
  }
  function nameEditMode() {
    nameEditing = true;
    var e = $('mla-name-edit');
    if (e) { e.setAttribute('title', '保存'); e.innerHTML = '<i class="fa-solid fa-check"></i>'; }
    var inp = $('mla-offline-name');
    if (inp) { inp.placeholder = '输入玩家名'; inp.classList.add('editing'); inp.readOnly = false; inp.value = mcOfflineName; inp.focus(); inp.select(); }
  }
  function nameSave() {
    var inp = $('mla-offline-name');
    var v = inp ? (inp.value || '').trim().slice(0, 16) : '';
    if (v) try { localStorage.setItem('mcOfflineName', v); } catch (e) {}
    mcOfflineName = v;
    headAvatar($('mla-offline-avatar'), 'steve');
    nameShowMode();
  }

  function launchVersion(folder, vid) {
    if (!vid || !folder) return;
    var isOnline = false, uname = '', pid = '', atk = '';
    try {
      if (localStorage.getItem('mcAccountTab') === 'microsoft') {
        var prof = JSON.parse(localStorage.getItem('mcMsProfile') || 'null');
        if (prof && prof.username) { isOnline = true; uname = prof.username; pid = prof.id || ''; atk = prof.accessToken || ''; }
      }
    } catch (e) {}
    if (!uname) uname = mcOfflineName;
    if (!uname) { toast('提示', '请先设置离线玩家名或登录正版账户', 'warning', 4000, true); return; }
    if (!API.mcLaunchInstance) return;
    toast('启动中', '正在通过 Windows Terminal 启动 ' + vid + ' ...', 'info', 3000, false);
    API.mcLaunchInstance({ folderPath: folder, versionId: vid, username: uname, isOnline: isOnline, profileId: pid, accessToken: atk }).then(function (res) {
      if (res && res.ok) {
        toast('已启动', '实例 ' + vid + ' 已在 Windows Terminal 中启动', 'success', 4000, false);
        try { localStorage.setItem('mcLastLaunch', JSON.stringify({ folder: folder, version: vid, time: Date.now() })); } catch (e) {}
        renderLast();
      } else toast('启动失败', (res && res.msg) || '未知错误', 'error', 5000, true);
    });
  }

  function renderInstances() {
    var box = $('mla-instances');
    if (!box) return;
    var pathEl = $('mla-instance-path');
    if (pathEl) pathEl.textContent = mcActiveFolder || '';
    var list = $('mla-instance-list');
    var empty = $('mla-instance-empty');
    if (!list || !empty) return;
    function showMsg(msg) {
      empty.style.display = 'flex';
      empty.innerHTML = msg;
      list.style.display = 'none';
      list.innerHTML = '';
    }
    if (!mcActiveFolder) { showMsg('请先选择游戏目录'); return; }
    showMsg('正在读取实例...');
    if (!API.mcReadInstances) { showMsg('无法读取实例：环境不支持'); return; }
    API.mcReadInstances(mcActiveFolder).then(function (res) {
      if (!box.isConnected) return;
      if (!res || !res.length) { showMsg('未找到实例，请在 versions 目录下放置版本配置'); return; }
      var html = '';
      var selId = mcSelVid || (res[0] ? res[0].id : '');
      for (var i = 0; i < res.length; i++) {
        var v = res[i];
        var on = (v.id === selId) ? ' active' : '';
        html += '<div class="mla-instance-item' + on + '" data-vid="' + (v.id || '') + '"><i class="fa-solid fa-check mla-instance-check"></i><div class="mla-instance-item-body">' +
          '<div class="mla-instance-item-name">' + (v.id || '') + '</div>' +
          '<div class="mla-instance-item-dir" title="' + (v.dir || '') + '">' + (v.dir || '') + '</div>' +
          '<button type="button" class="mla-instance-item-launch" data-vid="' + (v.id || '') + '">启动</button></div></div>';
      }
      empty.style.display = 'none';
      list.style.display = 'flex';
      list.innerHTML = html;
    }).catch(function () { if (box.isConnected) showMsg('读取实例失败'); });
  }
  function renderLast() {
    var empty = $('mla-last-empty');
    if (!empty) return;
    var rec = null;
    try { rec = JSON.parse(localStorage.getItem('mcLastLaunch') || 'null'); } catch (e) {}
    if (!rec || !rec.version) { empty.innerHTML = '暂无启动记录'; return; }
    empty.innerHTML = '<div class="mla-last-card">' +
      '<span class="mla-last-name">' + (rec.version || '') + '</span>' +
      '<button type="button" class="mla-last-relaunch" data-vid="' + (rec.version || '') + '" data-folder="' + (rec.folder || '') + '">继续游玩</button></div>';
  }
  var mcModSrc = '';
  try { mcModSrc = localStorage.getItem('mcModSrc') || ''; } catch (e) {}
  var mcModSrcName = function (v) {
    if (v === 'curseforge') return 'CurseForge';
    if (v === 'modrinth') return 'Modrinth';
    return '全部';
  };
  function setModSrc(v, reload) {
    mcModSrc = v || 'all';
    try { localStorage.setItem('mcModSrc', mcModSrc); } catch (e) {}
    var btn = $('mla-mod-source-toggle');
    if (btn) btn.textContent = mcModSrcName(mcModSrc);
    var opts = document.querySelectorAll('.mla-mod-opt');
    for (var i = 0; i < opts.length; i++) opts[i].classList.toggle('active', opts[i].getAttribute('data-val') === mcModSrc);
    if (reload) fetchModList();
  }
  function toggleModMenu(show) {
    var menu = $('mla-mod-menu');
    if (!menu) return;
    if (typeof show === 'boolean') {
      if (show) { menu.classList.remove('closing'); menu.style.display = 'block'; }
      else hideModMenu();
    } else if (menu.style.display === 'block') {
      hideModMenu();
    } else {
      menu.classList.remove('closing');
      menu.style.display = 'block';
    }
  }
  function hideModMenu() {
    var menu = $('mla-mod-menu');
    if (!menu || menu.style.display !== 'block' || menu.classList.contains('closing')) return;
    menu.classList.add('closing');
    menu.addEventListener('animationend', function () {
      menu.classList.remove('closing');
      menu.style.display = 'none';
    }, { once: true });
  }
  function fetchModList() {
    var list = $('mla-mod-list');
    if (!list) return;
    var src = mcModSrc || 'all';
    var key = '';
    try { key = localStorage.getItem('mcCurseKey') || ''; } catch (e) {}
    list.innerHTML = '<div class="mla-mod-empty">加载中...</div>';
    if (!API.mcFetchMods) { list.innerHTML = '<div class="mla-mod-empty">环境不支持</div>'; return; }
    API.mcFetchMods({ source: src, apiKey: key }).then(function (r) {
      if (!list.isConnected) return;
      if (r && r.ok) renderModList(r.rows);
      else list.innerHTML = '<div class="mla-mod-empty">' + ((r && r.msg) || '加载失败') + '</div>';
    }).catch(function () { if (list.isConnected) list.innerHTML = '<div class="mla-mod-empty">加载失败</div>'; });
  }
  function renderModList(rows) {
    var list = $('mla-mod-list');
    if (!list) return;
    if (!rows || !rows.length) { list.innerHTML = '<div class="mla-mod-empty">暂无模组</div>'; return; }
    var html = '';
    for (var i = 0; i < rows.length; i++) {
      var m = rows[i];
      html += '<div class="mla-mod-item">' +
        '<img src="' + (m.icon || '') + '" alt="" onerror="this.style.display=\'none\'">' +
        '<div class="mla-mod-item-main">' +
        '<div class="mla-mod-item-name">' + (m.name || '') + '</div>' +
        '<div class="mla-mod-item-desc">' + (m.description || '') + '</div></div>' +
        '<span class="mla-mod-item-src">' + (m.source === 'curseforge' ? 'CurseForge' : 'Modrinth') + '</span></div>';
    }
    list.innerHTML = html;
  }

  function showInstanceView() {
    var v1 = $('mla-view-instances');
    var v2 = $('mla-view-folders');
    if (v1) v1.style.display = 'flex';
    if (v2) v2.style.display = 'none';
  }
  function showFolderView() {
    var v1 = $('mla-view-instances');
    var v2 = $('mla-view-folders');
    if (v1) v1.style.display = 'none';
    if (v2) v2.style.display = 'flex';
  }
  function renderFolders() {
    var list = $('mla-folder-list');
    if (!list) return;
    readFolders();
    if (!mcFolderList.length) {
      list.innerHTML = '<div class="mla-folder-empty">暂无实例文件夹</div>';
      return;
    }
    var html = '';
    for (var i = 0; i < mcFolderList.length; i++) {
      var p = mcFolderList[i].path || '';
      var on = p === mcActiveFolder ? ' active' : '';
      html += '<div class="mla-folder-item' + on + '" data-path="' + p + '">' + folderTitle(p) + '</div>';
    }
    list.innerHTML = html;
  }
  function addFolder(p) {
    if (!p) return;
    readFolders();
    for (var i = 0; i < mcFolderList.length; i++) {
      if (mcFolderList[i].path === p) { mcActiveFolder = p; try { localStorage.setItem('mcActiveFolder', p); } catch (e) {} renderInstances(); return; }
    }
    mcFolderList.push({ path: p, name: '' });
    saveFolders();
    mcActiveFolder = p;
    try { localStorage.setItem('mcActiveFolder', p); } catch (e) {}
    renderInstances();
  }

  /* ===== 左侧 10×14 网格自定义卡片 ===== */
  var GRID_COLS = 14, GRID_ROWS = 10;
  var gridCards = {};
  function gridLoad() {
    gridCards = {};
    try {
      var raw = JSON.parse(localStorage.getItem('mlaGridCards') || 'null');
      if (raw && typeof raw === 'object') gridCards = raw;
    } catch (e) { gridCards = {}; }
  }
  function gridSave() { try { localStorage.setItem('mlaGridCards', JSON.stringify(gridCards)); } catch (e) {} }
  function renderGridCards() {
    var box = document.querySelector('.mla-side-left');
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll('.mla-grid-card'), function (card) {
      var id = card.getAttribute('data-card') || 'card';
      var w = parseInt(card.getAttribute('data-w') || '2', 10) || 2;
      var h = parseInt(card.getAttribute('data-h') || '4', 10) || 4;
      var pos = gridCards[id];
      var col = 1, row = 1;
      if (pos && pos.c && pos.r) {
        col = Math.max(1, Math.min(pos.c, GRID_COLS - w + 1));
        row = Math.max(1, Math.min(pos.r, GRID_ROWS - h + 1));
      }
      card.style.gridColumn = col + ' / span ' + w;
      card.style.gridRow = row + ' / span ' + h;
    });
  }
  function bindGridDrag() {
    var box = document.querySelector('.mla-side-left');
    if (!box) return;
    box.addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('button, .mla-mod-menu')) return;
      var handle = e.target.closest ? e.target.closest('.mla-card-handle') : null;
      if (!handle) return;
      var card = handle.closest ? handle.closest('.mla-grid-card') : null;
      if (!card) return;
      var id = card.getAttribute('data-card') || 'card';
      var w = parseInt(card.getAttribute('data-w') || '2', 10) || 2;
      var h = parseInt(card.getAttribute('data-h') || '4', 10) || 4;
      var curCol = parseInt(card.style.gridColumnStart || '1', 10) || 1;
      var curRow = parseInt(card.style.gridRowStart || '1', 10) || 1;
      var cellW = box.clientWidth / GRID_COLS;
      var cellH = box.clientHeight / GRID_ROWS;
      var startX = e.clientX, startY = e.clientY;
      card.classList.add('dragging');
      if (card.setPointerCapture) { try { card.setPointerCapture(e.pointerId); } catch (ex) {} }
      function onMove(ev) {
        if (ev.cancelable) ev.preventDefault();
        var dx = Math.round((ev.clientX - startX) / cellW);
        var dy = Math.round((ev.clientY - startY) / cellH);
        var col = Math.max(1, Math.min(curCol + dx, GRID_COLS - w + 1));
        var row = Math.max(1, Math.min(curRow + dy, GRID_ROWS - h + 1));
        card.style.gridColumn = col + ' / span ' + w;
        card.style.gridRow = row + ' / span ' + h;
      }
      function onUp() {
        card.classList.remove('dragging');
        card.removeEventListener('pointermove', onMove);
        card.removeEventListener('pointerup', onUp);
        card.removeEventListener('pointercancel', onUp);
        var col = parseInt(card.style.gridColumnStart || '1', 10) || 1;
        var row = parseInt(card.style.gridRowStart || '1', 10) || 1;
        gridCards[id] = { c: col, r: row };
        gridSave();
      }
      card.addEventListener('pointermove', onMove);
      card.addEventListener('pointerup', onUp);
      card.addEventListener('pointercancel', onUp);
    });
  }

  function bindEvents() {
    var tabs = document.querySelectorAll('.mla-account-tab');
    Array.prototype.forEach.call(tabs, function (t) {
      t.addEventListener('click', function () {
        var id = t.getAttribute('data-id');
        try { localStorage.setItem('mcAccountTab', id); } catch (e) {}
        refreshAccount();
      });
    });
    var editBtn = $('mla-name-edit');
    if (editBtn) editBtn.addEventListener('click', function () { if (nameEditing) nameSave(); else nameEditMode(); });
    var inp = $('mla-offline-name');
    if (inp) inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') nameSave();
      else if (e.key === 'Escape') { mcOfflineName = localStorage.getItem('mcOfflineName') || ''; headAvatar($('mla-offline-avatar'), 'steve'); nameShowMode(); }
    });
    var loginBtn = $('mla-ms-login-btn');
    if (loginBtn) loginBtn.addEventListener('click', function () {
      toast('提示', '正在准备登录，请稍后', 'info', 3000, true);
      if (API.openMcLoginWindow) API.openMcLoginWindow();
    });
    var logoutBtn = $('mla-ms-logout-btn');
    if (logoutBtn) logoutBtn.addEventListener('click', function () {
      try { localStorage.removeItem('mcMsProfile'); } catch (e) {}
      toast('提示', '已退出 Microsoft 账户', 'info', 3000, false);
      refreshAccount();
    });
    var modBtn = $('mla-mod-source-toggle');
    if (modBtn) modBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      toggleModMenu();
    });
    var modMenu = $('mla-mod-menu');
    if (modMenu) modMenu.addEventListener('click', function (e) {
      var o = e.target;
      while (o && o !== modMenu && !o.classList.contains('mla-mod-opt')) o = o.parentNode;
      if (!o || o === modMenu) return;
      var v = o.getAttribute('data-val');
      toggleModMenu(false);
      setModSrc(v, true);
    });
    document.addEventListener('click', function () { toggleModMenu(false); });
    var box = $('mla-instances');
    if (box) box.addEventListener('click', function (e) {
      var lb = e.target.closest ? e.target.closest('.mla-instance-item-launch') : null;
      if (lb) { var lv = lb.getAttribute('data-vid'); if (lv && mcActiveFolder) launchVersion(mcActiveFolder, lv); return; }
      var it = e.target.closest ? e.target.closest('.mla-instance-item') : null;
      if (!it) return;
      var vid = it.getAttribute('data-vid');
      if (!vid) return;
      mcSelVid = vid;
      var all = box.querySelectorAll('.mla-instance-item');
      Array.prototype.forEach.call(all, function (el) { el.classList.remove('active'); });
      it.classList.add('active');
    });
    var goto = $('mla-goto-folders');
    if (goto) goto.addEventListener('click', function () { renderFolders(); showFolderView(); });
    var back = $('mla-back-instances');
    if (back) back.addEventListener('click', showInstanceView);
    var fl = $('mla-folder-list');
    if (fl) fl.addEventListener('click', function (e) {
      var f = e.target.closest ? e.target.closest('.mla-folder-item') : null;
      if (!f) return;
      var p = f.getAttribute('data-path');
      if (!p) return;
      mcActiveFolder = p;
      try { localStorage.setItem('mcActiveFolder', p); } catch (err) {}
      renderInstances();
      showInstanceView();
    });
    var last = $('mla-last');
    if (last) last.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.mla-last-relaunch') : null;
      if (b) { var v = b.getAttribute('data-vid'), f = b.getAttribute('data-folder') || mcActiveFolder; if (v && f) launchVersion(f, v); }
    });
    var sel = $('mla-folder-select');
    if (sel) sel.addEventListener('click', function () { if (API.mcPickFolder) API.mcPickFolder().then(function (p) { if (p) addFolder(p); }); });
    var crt = $('mla-folder-create');
    if (crt) crt.addEventListener('click', function () { if (API.mcCreateFolder) API.mcCreateFolder().then(function (p) { if (p) addFolder(p); }); });
    if (API.mcLoginCode) API.mcLoginCode(function (info) {
      var c = $('mc-device-code');
      var d = $('mc-device-code-modal');
      if (c && info && info.userCode) c.textContent = info.userCode;
      if (d && info && info.userCode) d.classList.add('show');
    });
    if (API.mcMsLoginSuccess) API.mcMsLoginSuccess(function (player) {
      var d = $('mc-device-code-modal'); if (d) d.classList.remove('show');
      if (!player || !player.username) return;
      try { localStorage.setItem('mcMsProfile', JSON.stringify(player)); } catch (e) {}
      toast('成功', '已登录 Microsoft 账户：' + player.username, 'success', 4000, false);
      refreshAccount();
    });
    if (API.mcMsLoginError) API.mcMsLoginError(function (msg) {
      var d = $('mc-device-code-modal'); if (d) d.classList.remove('show');
      toast('登录失败', msg || 'Microsoft 登录流程出错', 'error', 6000, true);
    });
    var cancel = $('mc-device-cancel');
    if (cancel) cancel.addEventListener('click', function () {
      var d = $('mc-device-code-modal'); if (d) d.classList.remove('show');
      if (API.mcLoginCancel) API.mcLoginCancel();
    });
  }

  function init() {
    readFolders();
    gridLoad();
    bindEvents();
    bindGridDrag();
    renderGridCards();
    refreshAccount();
    nameShowMode();
    renderInstances();
    renderLast();
    setModSrc(mcModSrc, false);
    fetchModList();
    var pageEl = $('page-minecraft');
    if (pageEl) {
      new MutationObserver(function () {
        if (pageEl.classList.contains('active')) {
          readFolders();
          mcActiveFolder = localStorage.getItem('mcActiveFolder') || '';
          mcOfflineName = localStorage.getItem('mcOfflineName') || '';
          refreshAccount();
          nameShowMode();
          renderInstances();
          renderLast();
        }
      }).observe(pageEl, { attributes: true, attributeFilter: ['class'] });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();