//upload-system-client Minecraft Launcher
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  var API = window.electronAPI || {};
  var toast = window.showToast || function () {};
  var mcFolderList = [];
  var mcActiveFolder = localStorage.getItem('mcActiveFolder') || '';
  var mcOfflineName = localStorage.getItem('mcOfflineName') || '';
  var mcSelVid = localStorage.getItem('mcSelVid') || '';
  var mlaInstallBuf = [];
  var mlaInstalledMods = {};
  var mlaToastKey = '';
  var mlaLastDl = '';
  var mlaModPage = 1;
  var mlaModTotal = 0;
  var mlaModQuery = '';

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
      if (!mcSelVid && selId) { mcSelVid = selId; try { localStorage.setItem('mcSelVid', selId); } catch (ex) {} }
      for (var i = 0; i < res.length; i++) {
        var v = res[i];
        var on = (v.id === selId) ? ' active' : '';
        html += '<div class="mla-instance-item' + on + '" data-vid="' + (v.id || '') + '"><i class="fa-solid fa-check mla-instance-check"></i><div class="mla-instance-item-body">' +
          '<div class="mla-instance-item-name">' + (v.id || '') + '</div>' +
          '<div class="mla-instance-item-dir" title="' + (v.dir || '') + '">' + (v.dir || '') + '</div>' +
          '<button type="button" class="mla-instance-item-launch" data-vid="' + (v.id || '') + '">启动</button></div></div>';
        mcVerDirMap[v.id] = v.dir;
      }
      mcSelDir = mcVerDirMap[selId] || (res[0] && res[0].dir) || '';
      empty.style.display = 'none';
      list.style.display = 'flex';
      list.innerHTML = html;
      renderInstanceMods();
    }).catch(function () { if (box.isConnected) showMsg('读取实例失败'); });
  }
  function renderLast(forceW, forceH) {
    var empty = $('mla-last-empty');
    if (!empty) return;
    var rec = null;
    try { rec = JSON.parse(localStorage.getItem('mcLastLaunch') || 'null'); } catch (e) {}
    if (!rec || !rec.version) { empty.innerHTML = '暂无启动记录'; return; }
    var gw = 4, gh = 2;
    var gc = document.querySelector('.mla-grid-card[data-card="last"]');
    if (gc) { gw = parseInt(gc.getAttribute('data-w') || '4', 10) || 4; gh = parseInt(gc.getAttribute('data-h') || '2', 10) || 2; }
    if (gridCards.last && gridCards.last.w) gw = gridCards.last.w;
    if (gridCards.last && gridCards.last.h) gh = gridCards.last.h;
    if (forceW) gw = forceW;
    if (forceH) gh = forceH;
    var compact = (gh === 2 && (gw === 8 || gw === 7));
    var swBtn = '<button type="button" class="mla-last-switch" title="切换实例"><i class="fa-solid fa-arrow-right-arrow-left"></i></button>';
    var rlBtn = '<button type="button" class="mla-last-relaunch" data-vid="' + (rec.version || '') + '" data-folder="' + (rec.folder || '') + '">继续游玩</button>';
    var footB = compact ? swBtn + rlBtn : '';
    var actR = compact ? '' : '<div class="mla-last-actions">' + swBtn + rlBtn + '</div>';
    empty.innerHTML = '<div class="mla-last-card' + (compact ? ' compact' : '') + '" data-vid="' + (rec.version || '') + '" data-folder="' + (rec.folder || '') + '">' +
      '<span class="mla-last-name" title="' + (rec.folder || '') + '">' + (rec.version || '') + '</span>' +
      '<div class="mla-last-foot">' +
        '<span class="mla-last-tag">上次启动:</span>' +
        '<span class="mla-last-time">' + mlaFmtTime(rec.time) + '</span>' + footB +
      '</div>' + actR + '</div>';
  }
  function mlaFmtTime(t) {
    if (!t) return '';
    var d = new Date(Number(t));
    if (isNaN(d.getTime())) return '';
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function closeLastPicker() {
    var p = $('mla-last-picker');
    if (!p) return;
    p.remove();
  }
  function openLastPicker(btn) {
    var folder = mcActiveFolder;
    if (!folder) { toast('提示', '请先选择游戏目录', 'warning', 3000, false); return; }
    var curVid = mcSelVid;
    var empty = $('mla-last-empty');
    if (empty) {
      var cd = empty.querySelector('.mla-last-card');
      if (cd) curVid = cd.getAttribute('data-vid') || curVid;
    }
    if (!API.mcReadInstances) return;
    API.mcReadInstances(folder).then(function (res) {
      closeLastPicker();
      if (!res || !res.length) { toast('提示', '未找到实例', 'info', 3000, false); return; }
      var wrap = document.createElement('div');
      wrap.id = 'mla-last-picker';
      wrap.className = 'mla-last-picker';
      var html = '';
      for (var i = 0; i < res.length; i++) {
        var v = res[i] && res[i].id ? String(res[i].id) : '';
        if (!v) continue;
        var on = (v === curVid) ? ' active' : '';
        html += '<div class="mla-last-pick-item' + on + '" data-vid="' + mlaEsc(v) + '"><i class="fa-solid fa-cube"></i><span>' + mlaEsc(v) + '</span>' + (on ? '<i class="fa-solid fa-check"></i>' : '') + '</div>';
      }
      wrap.innerHTML = html;
      document.body.appendChild(wrap);
      var r = btn.getBoundingClientRect();
      var w = wrap.offsetWidth;
      wrap.style.left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)) + 'px';
      wrap.style.top = (r.bottom + 8) + 'px';
      wrap.classList.add('show');
      wrap.addEventListener('click', function (e) {
        var it = e.target.closest ? e.target.closest('.mla-last-pick-item') : null;
        if (!it) return;
        var v = it.getAttribute('data-vid');
        if (!v) return;
        closeLastPicker();
        try { localStorage.setItem('mcLastLaunch', JSON.stringify({ folder: folder, version: v, time: Date.now() })); } catch (ex) {}
        mcSelVid = v;
        try { localStorage.setItem('mcSelVid', v); } catch (ex) {}
        if (mcVerDirMap[v]) mcSelDir = mcVerDirMap[v];
        renderLast();
        refreshInstanceMods();
        var box = $('mla-instances');
        if (box) {
          var all = box.querySelectorAll('.mla-instance-item');
          Array.prototype.forEach.call(all, function (el) { el.classList.remove('active'); if (el.getAttribute('data-vid') === v) el.classList.add('active'); });
        }
      });
    }).catch(function () {});
  }
  var mcVerDirMap = {};
  var mcSelDir = '';
  function mlaEsc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function mlaFmtSize(b) { b = Number(b) || 0; if (b >= 1048576) return (b / 1048576).toFixed(1) + ' MB'; if (b >= 1024) return (b / 1024).toFixed(1) + ' KB'; return b + ' B'; }
  var mlaEnrichBound = false;
  var mlaModRows = [];
  var mlaNameToSlug = {};
  function mlaApplyEnrichedIcons(data) {
    var mods = (data && data.mods) || [];
    if (!mods.length) return;
    var changed = false;
    for (var k = 0; k < mods.length; k++) {
      var sl = mods[k].slug;
      if (mods[k].name) mlaNameToSlug[mods[k].name] = sl;
      if (sl && !mlaInstalledMods[sl]) { mlaInstalledMods[sl] = true; changed = true; }
    }
    if (changed && $('mla-mod-list') && mlaModRows.length) renderModList(mlaModRows);
    var list = $('mla-instmods-list');
    if (!list) return;
    var items = list.querySelectorAll('.mla-mod-item');
    for (var i = 0; i < items.length; i++) {
      var nm = items[i].getAttribute('data-mname');
      if (!nm) continue;
      var found = null;
      for (var j = 0; j < mods.length; j++) {
        if (mods[j].name === nm) { found = mods[j]; break; }
      }
      if (!found || !found.icon) continue;
      var old = items[i].querySelector('.mla-mod-icon-box');
      if (old) old.outerHTML = '<img class="mla-mod-icon-box" src="' + found.icon + '" alt="" onerror="this.style.display=\'none\'">';
    }
  }
  function renderInstanceMods() {
    var list = $('mla-instmods-list');
    if (!list) return;
    if (!mcSelDir) { list.innerHTML = '<div class="mla-mod-empty">请先选择实例</div>'; return; }
    if (!API.mcReadInstanceMods) { list.innerHTML = '<div class="mla-mod-empty">环境不支持</div>'; return; }
    if (!mlaEnrichBound && API.onInstanceModsEnriched) {
      mlaEnrichBound = true;
      API.onInstanceModsEnriched(mlaApplyEnrichedIcons);
    }
    list.innerHTML = '<div class="mla-mod-empty">加载中...</div>';
    API.mcReadInstanceMods(mcSelDir).then(function (r) {
      if (!list.isConnected) return;
      if (!r || !r.ok) { list.innerHTML = '<div class="mla-mod-empty">' + ((r && r.msg) || '加载失败') + '</div>'; return; }
      var mods = r.mods || [];
      if (!mods.length) { list.innerHTML = '<div class="mla-mod-empty">该实例暂无模组</div>'; return; }
      var html = '';
      for (var i = 0; i < mods.length; i++) {
        var m = mods[i];
        var mEnabled = m.enabled !== false;
        var mName = String(m.name).replace(/\.disabled$/i, '');
        html += '<div class="mla-mod-item' + (mEnabled ? '' : ' disabled') + '" data-mname="' + mlaEsc(m.name) + '">' + (m.icon ? '<img class="mla-mod-icon-box" src="' + m.icon + '" alt="" onerror="this.style.display=\'none\'">' : '<i class="fa-solid fa-cube mla-mod-icon-box" style="color:var(--theme,#2a5298);"></i>') + '<div class="mla-mod-item-main">' +
          '<div class="mla-mod-item-name">' + mlaEsc(mName) + '</div>' +
          '<div class="mla-mod-item-desc">' + mlaFmtSize(m.size) + (mEnabled ? '' : '<span class="mla-mod-off">已禁用</span>') + '</div></div>' +
          '<button type="button" class="mla-mod-del" title="删除模组" data-file="' + mlaEsc(m.name) + '"><i class="fa-solid fa-trash"></i></button>' +
          '<label class="switch mla-mod-toggle"><input type="checkbox"' + (mEnabled ? ' checked' : '') + ' data-file="' + mlaEsc(m.name) + '"><span class="slider"></span></label></div>';
      }
      list.innerHTML = html;
    }).catch(function () { if (list.isConnected) list.innerHTML = '<div class="mla-mod-empty">加载失败</div>'; });
  }
  function mlaConfirm(title, message, confirmText) {
    return new Promise(function (resolve) {
      var ov = $('generic-dialog');
      var t = $('generic-dialog-title');
      var m = $('generic-dialog-msg');
      var c = $('generic-dialog-confirm');
      var b = $('generic-dialog-cancel');
      var inEl = $('generic-dialog-input');
      if (!ov || !t || !m || !c || !b) { resolve(confirm(message)); return; }
      t.textContent = title || '提示';
      m.textContent = message || '';
      c.textContent = confirmText || '确定';
      if (inEl) inEl.style.display = 'none';
      b.style.display = '';
      ov.classList.add('show');
      function cleanup(ok) {
        document.removeEventListener('keydown', keyHandler);
        ov.classList.remove('show');
        c.onclick = null; b.onclick = null;
        ov.onclick = null;
        resolve(ok);
      }
      c.onclick = function () { cleanup(true); };
      b.onclick = function () { cleanup(false); };
      ov.onclick = function (e) { if (e.target === ov) cleanup(false); };
      function keyHandler(e) {
        if (e.key === 'Enter') cleanup(true);
        if (e.key === 'Escape') cleanup(false);
      }
      document.addEventListener('keydown', keyHandler);
    });
  }
  function mlaPrompt(title, message, placeholder, valueStr) {
    return new Promise(function (resolve) {
      var ov = $('generic-dialog');
      var t = $('generic-dialog-title');
      var m = $('generic-dialog-msg');
      var c = $('generic-dialog-confirm');
      var b = $('generic-dialog-cancel');
      var inEl = $('generic-dialog-input');
      if (!ov || !t || !m || !c || !b || !inEl) { resolve(null); return; }
      t.textContent = title || '提示';
      m.textContent = message || '';
      c.textContent = '确定';
      inEl.style.display = '';
      inEl.value = valueStr || '';
      inEl.placeholder = placeholder || '';
      ov.classList.add('show');
      inEl.focus();
      function cleanup(val) {
        document.removeEventListener('keydown', keyHandler);
        ov.classList.remove('show');
        c.onclick = null; b.onclick = null;
        ov.onclick = null;
        inEl.style.display = 'none';
        resolve(val);
      }
      function submit() { cleanup(inEl.value); }
      c.onclick = submit;
      b.onclick = function () { cleanup(null); };
      ov.onclick = function (e) { if (e.target === ov) cleanup(null); };
      function keyHandler(e) {
        if (e.key === 'Enter') submit();
        if (e.key === 'Escape') cleanup(null);
      }
      document.addEventListener('keydown', keyHandler);
    });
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
    if (!mlaEnrichBound && API.onInstanceModsEnriched) {
      mlaEnrichBound = true;
      API.onInstanceModsEnriched(mlaApplyEnrichedIcons);
    }
    API.mcFetchMods({ source: src, apiKey: key, page: mlaModPage, query: mlaModQuery }).then(function (r) {
      if (!list.isConnected) return;
      if (!r || !r.ok) { list.innerHTML = '<div class="mla-mod-empty">' + ((r && r.msg) || '加载失败') + '</div>'; return; }
      mlaModRows = r.rows || [];
      mlaModTotal = r.total || 0;
      var doRender = function () { renderModList(mlaModRows); renderModPager(); };
      if (mcSelDir && API.mcReadInstanceMods) {
        API.mcReadInstanceMods(mcSelDir).then(function () { mlaInstalledMods = {}; doRender(); })
          .catch(function () { mlaInstalledMods = {}; doRender(); });
      } else { mlaInstalledMods = {}; doRender(); }
    }).catch(function () { if (list.isConnected) list.innerHTML = '<div class="mla-mod-empty">加载失败</div>'; });
  }
  function refreshInstanceMods() {
    if (!mcSelDir || !API.mcReadInstanceMods) { renderInstanceMods(); return; }
    API.mcReadInstanceMods(mcSelDir).then(function (r) {
      var mods = (r && r.mods) || [];
      mlaInstalledMods = {};
      for (var k = 0; k < mods.length; k++) {
        var sl = mods[k].slug;
        if (sl) { mlaInstalledMods[sl] = true; if (mods[k].name) mlaNameToSlug[mods[k].name] = sl; }
      }
      if ($('mla-mod-list') && mlaModRows.length) renderModList(mlaModRows);
      renderInstanceMods();
    }).catch(function () { mlaInstalledMods = {}; renderInstanceMods(); });
  }
  function renderModList(rows) {
    var list = $('mla-mod-list');
    if (!list) return;
    if (!rows || !rows.length) { list.innerHTML = '<div class="mla-mod-empty">暂无模组</div>'; return; }
    var html = '';
    for (var i = 0; i < rows.length; i++) {
      var m = rows[i];
      var srcTxt = m.source === 'curseforge' ? 'CurseForge' : 'Modrinth';
      var isIns = !!m.slug && !!mlaInstalledMods[m.slug];
      html += '<div class="mla-mod-item' + (isIns ? ' installed' : '') + '" data-slug="' + (m.slug || '') + '">' +
        '<img src="' + (m.icon || '') + '" alt="" onerror="this.style.display=\'none\'">' +
        '<div class="mla-mod-item-main">' +
        '<div class="mla-mod-item-name">' + (m.name || '') + '<span class="mla-mod-item-srctag">' + srcTxt + '</span></div>' +
        '<div class="mla-mod-item-desc">' + (m.description || '') + '</div></div>' +
        '<button type="button" class="mla-mod-install-btn' + (isIns ? ' installed' : '') + '" data-slug="' + (m.slug || '') + '"' + (isIns ? ' disabled' : '') + '>' + (isIns ? '已安装' : '安装') + '</button></div>';
    }
    list.innerHTML = html;
  }
  function renderModPager() {
    var box = $('mla-mod-pg-nums');
    if (!box) return;
    var totalPages = Math.max(1, Math.ceil((mlaModTotal || 0) / 25));
    var start = Math.max(1, mlaModPage - 2);
    var end = Math.min(totalPages, start + 4);
    start = Math.max(1, end - 4);
    var html = '';
    for (var p = start; p <= end; p++) {
      if (p === mlaModPage) html += '<span class="mla-mod-pg-num cur" data-page="' + p + '">' + p + '</span>';
      else html += '<span class="mla-mod-pg-num" data-page="' + p + '">' + p + '</span>';
    }
    box.innerHTML = html;
    var prev = $('mla-mod-prev');
    var next = $('mla-mod-next');
    if (prev) prev.classList.toggle('disabled', mlaModPage <= 1);
    if (next) next.classList.toggle('disabled', mlaModPage >= totalPages);
  }
  function gotoModPage(p) {
    var totalPages = Math.max(1, Math.ceil((mlaModTotal || 0) / 25));
    p = Math.max(1, Math.min(parseInt(p, 10) || 1, totalPages));
    if (p === mlaModPage) return;
    mlaModPage = p;
    fetchModList();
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
  var GRID_RANGE = {
    last:     { minW: 4, minH: 2, maxW: 8, maxH: 4 },
    mods:     { minW: 4, minH: 4, maxW: 8, maxH: 10 },
    instmods: { minW: 4, minH: 4, maxW: 8, maxH: 10 }
  };
  var gridCards = {};
  function gridLoad() {
    gridCards = {};
    try {
      var raw = JSON.parse(localStorage.getItem('mlaGridCards') || 'null');
      if (raw && typeof raw === 'object') gridCards = raw;
    } catch (e) { gridCards = {}; }
    if (!gridCards.instmods) {
      var base = gridCards.mods || { c: 1, r: 1 };
      gridCards.instmods = { c: Math.min(base.c + 6, GRID_COLS - 5 + 1), r: base.r };
    }
  }
  function gridSave() { try { localStorage.setItem('mlaGridCards', JSON.stringify(gridCards)); } catch (e) {} }
  function gridSizeOf(card, id) {
    var save = gridCards[id] || {};
    var w = save.w ? save.w : (parseInt(card.getAttribute('data-w') || '2', 10) || 2);
    var h = save.h ? save.h : (parseInt(card.getAttribute('data-h') || '4', 10) || 4);
    return { w: w, h: h };
  }
  function gridScaleOf(id, card, w, h) {
    if (id === 'mods' || id === 'instmods') return 1;
    var dW = parseInt(card.getAttribute('data-w') || '2', 10) || 2;
    var dH = parseInt(card.getAttribute('data-h') || '4', 10) || 4;
    return Math.sqrt((w / dW) * (h / dH));
  }
  function gridLimit(id, w, h, curCol, curRow) {
    var range = GRID_RANGE[id] || { minW: 2, minH: 4, maxW: GRID_COLS, maxH: GRID_ROWS };
    w = Math.max(range.minW, Math.min(w, range.maxW, GRID_COLS - curCol + 1));
    h = Math.max(range.minH, Math.min(h, range.maxH, GRID_ROWS - curRow + 1));
    return { w: w, h: h };
  }
  function renderGridCards() {
    var box = document.querySelector('.mla-side-left');
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll('.mla-grid-card'), function (card) {
      var id = card.getAttribute('data-card') || 'card';
      if (!card.querySelector('.mla-resize-handle')) {
        card.insertAdjacentHTML('beforeend', '<i class="mla-resize-handle"></i>');
      }
      var size = gridSizeOf(card, id);
      var w = size.w, h = size.h;
      var pos = gridCards[id];
      var col = 1, row = 1;
      if (pos && pos.c && pos.r) {
        col = Math.max(1, Math.min(pos.c, GRID_COLS - w + 1));
        row = Math.max(1, Math.min(pos.r, GRID_ROWS - h + 1));
      }
      card.style.gridColumn = col + ' / span ' + w;
      card.style.gridRow = row + ' / span ' + h;
      card.style.setProperty('--mla-s', gridScaleOf(id, card, w, h).toFixed(3));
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
      var size = gridSizeOf(card, id);
      var w = size.w, h = size.h;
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
        gridCards[id] = gridCards[id] || {};
        gridCards[id].c = col;
        gridCards[id].r = row;
        gridSave();
      }
      card.addEventListener('pointermove', onMove);
      card.addEventListener('pointerup', onUp);
      card.addEventListener('pointercancel', onUp);
    });
  }
  function bindGridResize() {
    var box = document.querySelector('.mla-side-left');
    if (!box) return;
    box.addEventListener('pointerdown', function (e) {
      var hd = e.target.closest ? e.target.closest('.mla-resize-handle') : null;
      if (!hd) return;
      var card = hd.closest ? hd.closest('.mla-grid-card') : null;
      if (!card) return;
      if (e.cancelable) e.preventDefault();
      var id = card.getAttribute('data-card') || 'card';
      var start = gridSizeOf(card, id);
      var curCol = parseInt(card.style.gridColumnStart || '1', 10) || 1;
      var curRow = parseInt(card.style.gridRowStart || '1', 10) || 1;
      var cellW = box.clientWidth / GRID_COLS;
      var cellH = box.clientHeight / GRID_ROWS;
      var startX = e.clientX, startY = e.clientY;
      var lastW = start.w, lastH = start.h;
      card.classList.add('resizing');
      if (card.setPointerCapture) { try { card.setPointerCapture(e.pointerId); } catch (ex) {} }
      function onMove(ev) {
        if (ev.cancelable) ev.preventDefault();
        var dw = Math.round((ev.clientX - startX) / cellW);
        var dh = Math.round((ev.clientY - startY) / cellH);
        var lim = gridLimit(id, start.w + dw, start.h + dh, curCol, curRow);
        lastW = lim.w; lastH = lim.h;
        card.style.gridColumn = curCol + ' / span ' + lastW;
        card.style.gridRow = curRow + ' / span ' + lastH;
        card.style.setProperty('--mla-s', gridScaleOf(id, card, lastW, lastH).toFixed(3));
        if (id === 'last' && typeof renderLast === 'function') renderLast(lastW, lastH);
      }
      function onUp() {
        card.classList.remove('resizing');
        card.removeEventListener('pointermove', onMove);
        card.removeEventListener('pointerup', onUp);
        card.removeEventListener('pointercancel', onUp);
        gridCards[id] = gridCards[id] || {};
        gridCards[id].w = lastW;
        gridCards[id].h = lastH;
        gridSave();
        if (id === 'last' && typeof renderLast === 'function') renderLast();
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
    var pgPrev = $('mla-mod-prev');
    if (pgPrev) pgPrev.addEventListener('click', function () { if (mlaModPage > 1) gotoModPage(mlaModPage - 1); });
    var pgNext = $('mla-mod-next');
    if (pgNext) pgNext.addEventListener('click', function () { gotoModPage(mlaModPage + 1); });
    var pgNums = $('mla-mod-pg-nums');
    if (pgNums) pgNums.addEventListener('click', function (e) {
      var n = e.target.closest ? e.target.closest('.mla-mod-pg-num') : null;
      if (!n) return;
      var p = parseInt(n.getAttribute('data-page'), 10);
      if (!p) return;
      if (p === mlaModPage) {
        mlaPrompt('跳转页数', '请输入跳转的页数', '页数', String(mlaModPage)).then(function (v) {
          if (v === null || v === undefined || v === '') return;
          var np = parseInt(String(v).trim(), 10);
          if (!np || isNaN(np) || np < 1) { toast('提示', '请输入有效的页数', 'warning', 3000, false); return; }
          gotoModPage(np);
        });
      } else {
        gotoModPage(p);
      }
    });
    var mSearch = $('mla-mod-search');
    if (mSearch) mSearch.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        mlaModQuery = (mSearch.value || '').trim();
        mlaModPage = 1;
        fetchModList();
      }
    });
    var modListEl = $('mla-mod-list');
    if (modListEl) modListEl.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.mla-mod-install-btn') : null;
      if (!b || !API.mcInstallMod) return;
      var slug = b.getAttribute('data-slug');
      if (!slug) return;
      if (!mcSelVid || !mcSelDir) { toast('提示', '请先选择实例', 'warning', 3000, false); return; }
      b.disabled = true;
      b.textContent = '安装中...';
      API.mcInstallMod({ slug: slug, versionDir: mcSelDir, gameVersion: mcSelVid }).then(function (r) {
        b.disabled = false;
        if (r && r.ok) {
          if (slug) mlaInstalledMods[slug] = true;
          b.textContent = '已安装';
          b.disabled = true;
          b.classList.add('installed');
          var it2 = b.closest ? b.closest('.mla-mod-item') : null;
          if (it2) it2.classList.add('installed');
          toast('安装完成', (r.added || []).join(', ') || slug, 'success', 4000, false);
          renderInstanceMods();
        } else {
          b.textContent = '安装';
          toast('安装失败', (r && r.msg) || '未知错误', 'error', 5000, true);
        }
      }).catch(function (err) {
        b.disabled = false;
        b.textContent = '安装';
        toast('安装失败', (err && err.message) || '未知错误', 'error', 5000, true);
      });
    });
    if (API.onModInstallProgress) API.onModInstallProgress(function (info) {
      if (!info || !info.name) return;
      var nm = String(info.name);
      if (info.phase === 'start') {
        mlaInstallBuf.length = 0;
        mlaToastKey = 'mc:' + nm;
        mlaLastDl = '';
        if (typeof window.syncDownloadTask === 'function') window.syncDownloadTask(nm, 0);
        if (typeof updateDownloadToast === 'function') updateDownloadToast(mlaToastKey, nm, '正在准备 ' + nm + '...', 0);
      } else if (info.phase === 'done') {
        if (typeof updateDownloadToast === 'function') updateDownloadToast(mlaToastKey || ('mc:' + nm), '安装完成', (mlaLastDl || nm), 100);
        var doneKey = mlaToastKey ? mlaToastKey.replace(/^mc:/, '') : nm;
        if (typeof window.syncDownloadTask === 'function') window.syncDownloadTask(doneKey, 100, true);
        mlaInstallBuf.length = 0;
        mlaToastKey = '';
        mlaLastDl = '';
      } else {
        mlaLastDl = nm;
        var curKey = mlaToastKey ? mlaToastKey.replace(/^mc:/, '') : nm;
        if (typeof window.syncDownloadTask === 'function') window.syncDownloadTask(curKey, info.percent);
        if (typeof updateDownloadToast === 'function') updateDownloadToast(mlaToastKey || ('mc:' + nm), nm, '正在下载 ' + nm + (info.percent > 0 ? ' · ' + info.percent + '%' : '...'), info.percent);
      }
    });
    document.addEventListener('click', function () { toggleModMenu(false); if (typeof closeLastPicker === 'function') closeLastPicker(); });
    var box = $('mla-instances');
    if (box) box.addEventListener('click', function (e) {
      var lb = e.target.closest ? e.target.closest('.mla-instance-item-launch') : null;
      if (lb) { var lv = lb.getAttribute('data-vid'); if (lv && mcActiveFolder) launchVersion(mcActiveFolder, lv); return; }
      var it = e.target.closest ? e.target.closest('.mla-instance-item') : null;
      if (!it) return;
      var vid = it.getAttribute('data-vid');
      if (!vid) return;
      mcSelVid = vid;
      try { localStorage.setItem('mcSelVid', vid); } catch (e) {}
      mcSelDir = mcVerDirMap[vid] || '';
      refreshInstanceMods();
      var all = box.querySelectorAll('.mla-instance-item');
      Array.prototype.forEach.call(all, function (el) { el.classList.remove('active'); });
      it.classList.add('active');
    });
    var imList = $('mla-instmods-list');
    if (imList) {
      imList.addEventListener('click', function (e) {
        var del = e.target.closest ? e.target.closest('.mla-mod-del') : null;
        if (!del || !API.mcDeleteInstanceMod) return;
        var f = del.getAttribute('data-file');
        if (!f) return;
        mlaConfirm('删除模组', '确定要删除模组「' + f + '」吗？\n删除后将无法恢复。', '删除').then(function (ok) {
          if (!ok) return;
          API.mcDeleteInstanceMod({ versionDir: mcSelDir, fileName: f }).then(function (r) {
            if (!r || !r.ok) { if (r && r.msg) toast('提示', r.msg, 'info', 3000, false); return; }
            toast('提示', '模组已删除', 'success', 3000, false);
            renderInstanceMods();
            var dsl = mlaNameToSlug[f];
            if (dsl && mlaInstalledMods[dsl]) { delete mlaInstalledMods[dsl]; if ($('mla-mod-list') && mlaModRows.length) renderModList(mlaModRows); }
          }).catch(function () {});
        });
      });
      imList.addEventListener('change', function (e) {
        var cb = e.target;
        if (!cb || cb.type !== 'checkbox' || !API.mcToggleInstanceMod) return;
        var f = cb.getAttribute('data-file');
        if (!f) return;
        var en = cb.checked;
        API.mcToggleInstanceMod({ versionDir: mcSelDir, fileName: f }).then(function (r) {
          if (!r || !r.ok) {
            cb.checked = !en;
            if (r && r.msg) toast('提示', r.msg, 'info', 3000, false);
            return;
          }
          if (r.name) cb.setAttribute('data-file', r.name);
          var item = cb.closest ? cb.closest('.mla-mod-item') : null;
          if (item) {
            var dbtn = item.querySelector('.mla-mod-del');
            if (dbtn && r.name) dbtn.setAttribute('data-file', r.name);
          }
          if (!item) return;
          item.classList.toggle('disabled', !en);
          var desc = item.querySelector('.mla-mod-item-desc');
          if (desc) {
            var off = desc.querySelector('.mla-mod-off');
            if (en) { if (off) off.remove(); }
            else if (!off) {
              var sp = document.createElement('span');
              sp.className = 'mla-mod-off';
              sp.textContent = '已禁用';
              desc.appendChild(sp);
            }
          }
        }).catch(function () { cb.checked = !cb.checked; });
      });
    }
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
      var sw = e.target.closest ? e.target.closest('.mla-last-switch') : null;
      if (sw) { openLastPicker(sw); return; }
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
    bindGridResize();
    renderGridCards();
    refreshAccount();
    nameShowMode();
    renderInstances();
    renderLast();
    setModSrc(mcModSrc, false);
    fetchModList();
    renderInstanceMods();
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
  window.mlaHeadAvatar = headAvatar;
  window.mlaMsSkin = msSkin;
})();