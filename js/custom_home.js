//upload-system-client Custom Home
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  var API = window.electronAPI || {};
  var toast = window.showToast || function () {};
  var chWvPreloadPath = '';
  window.chDbgLog = window.chDbgLog || function () {};
  if (API.getWebviewPreloadPath) API.getWebviewPreloadPath().then(function (p) { chWvPreloadPath = p || ''; }).catch(function () {});
  var GRID_COLS = 32, GRID_ROWS = 20;
  var CH_RANGE = {
    'mc-last': { minW: 3, minH: 3, maxW: 20, maxH: 10 },
    'mc-account': { minW: 3, minH: 3, maxW: 20, maxH: 12 },
    'work-tree': { minW: 3, minH: 3, maxW: 32, maxH: 14 },
    'resource-tree': { minW: 3, minH: 3, maxW: 32, maxH: 14 },
    'search': { minW: 3, minH: 3, maxW: 32, maxH: 14 },
    'opacity': { minW: 3, minH: 3, maxW: 32, maxH: 14 },
    'setting': { minW: 3, minH: 3, maxW: 32, maxH: 16 },
    'games': { minW: 3, minH: 3, maxW: 32, maxH: 20 },
    'quik': { minW: 3, minH: 3, maxW: 32, maxH: 20 },
    'browser': { minW: 3, minH: 3, maxW: 32, maxH: 20 },
    'sys': { minW: 3, minH: 3, maxW: 32, maxH: 16 },
    'ai': { minW: 4, minH: 4, maxW: 32, maxH: 20 },
    'weather': { minW: 4, minH: 4, maxW: 32, maxH: 20 },
    'calendar': { minW: 3, minH: 3, maxW: 14, maxH: 10 },
    'memo': { minW: 3, minH: 3, maxW: 32, maxH: 20 },
    'cmd': { minW: 4, minH: 3, maxW: 32, maxH: 20 },
    'svc': { minW: 3, minH: 3, maxW: 32, maxH: 20 },
    'tip': { minW: 3, minH: 2, maxW: 32, maxH: 16 },
    'countdown': { minW: 3, minH: 3, maxW: 32, maxH: 20 },
    'music': { minW: 3, minH: 3, maxW: 32, maxH: 16 },
    'calc': { minW: 2, minH: 2, maxW: 16, maxH: 14 },
    'qtools': { minW: 2, minH: 2, maxW: 20, maxH: 12 },
  };
  var CH_SET_META = {
    theme: { name: '主题颜色', icon: 'fa-palette', desc: '主题色与深色模式' },
    bg: { name: '背景', icon: 'fa-image', desc: '背景类型与毛玻璃' },
    opacity: { name: '透明度', icon: 'fa-droplet', desc: '透明与毛玻璃' },
    cardstyle: { name: '卡片样式', icon: 'fa-sliders', desc: '圆角/半透明/默认样式' },
    font: { name: '字体', icon: 'fa-font', desc: '字体粗细大小与颜色' },
    a11y: { name: '无障碍', icon: 'fa-universal-access', desc: '音效/缩放/点击反馈' }
  };
  var CH_QUIK_LAYOUTS = {
    4: ['2x2', '1x4', '4x1'],
    8: ['1x8', '8x1', '2x4', '4x2'],
    10: ['1x10', '10x1', '2x5', '5x2'],
    12: ['1x12', '12x1', '2x6', '6x2', '3x4', '4x3'],
    16: ['1x16', '16x1', '2x8', '8x2', '4x4']
  };
  function chQuikLayoutLabel(key) {
    if (!key || key === 'auto') return '自动排列';
    var p = String(key).split('x');
    return p[0] + ' 列 × ' + p[1] + ' 行';
  }
  var chGridCards = {};
  var chInit = false;
  var hub = {};
  function chGridLoad() {
    try { chGridCards = JSON.parse(localStorage.getItem('chGridCards') || '{}') || {}; } catch (e) { chGridCards = {}; }
  }
  function chGridSave() { try { localStorage.setItem('chGridCards', JSON.stringify(chGridCards)); } catch (e) {} }
  function chPlaceRect(saved, dw, dh, minW, minH, maxW, maxH) {
    var grid = root();
    var cnt = grid ? grid.querySelectorAll('.ch-grid-card').length : 0;
    var col = saved.c || 1, row = saved.r || (1 + (cnt % 5) * 4);
    var w = saved.w ? Math.min(saved.w, maxW) : Math.max(minW, Math.min(dw, maxW));
    var h = saved.h ? Math.min(saved.h, maxH) : Math.max(minH, Math.min(dh, maxH));
    if (col + w - 1 > GRID_COLS || row + h - 1 > GRID_ROWS) { col = 1; row = 1; }
    return { col: col, row: row, w: w, h: h };
  }

  function on(name, fn) {
    (hub[name] = hub[name] || []).push(fn);
  }
  function emit(name, data) {
    var list = hub[name];
    if (!list) return;
    for (var i = 0; i < list.length; i++) {
      try { list[i](data); } catch (e) {}
    }
  }
  function root() { return document.getElementById('custom-home-root'); }

  function chGlobalCardCfg() {
    try { return JSON.parse(localStorage.getItem('chGlobalCardCfg') || 'null') || {}; } catch (e) { return {}; }
  }
  function chGlobalCardCfgSave(cfg) {
    try { localStorage.setItem('chGlobalCardCfg', JSON.stringify(cfg)); } catch (e) {}
  }
  function chMlaScale(w, h, den) {
    var grid = root();
    var cellW = grid ? grid.clientWidth / GRID_COLS : 40;
    var cellH = grid ? grid.clientHeight / GRID_ROWS : 40;
    if (!cellW || !isFinite(cellW) || cellW < 1) cellW = 40;
    if (!cellH || !isFinite(cellH) || cellH < 1) cellH = 40;
    var gc = chGlobalCardCfg();
    var gt = gc.titleScale !== undefined ? gc.titleScale : 1;
    var cs = gc.cardScale !== undefined ? gc.cardScale : 1;
    var gs = ((Math.sqrt(cellW * cellH) / 40) * gt).toFixed(3);
    if (grid) grid.style.setProperty('--mla-gs', gs);
    var s = Math.sqrt(((w * cellW) / (8 * 40)) * ((h * cellH) / (den * 40))) * cs;
    return s.toFixed(3);
  }
  function chTreeZoom(card) {
    if (!card) return;
    var sz = chGridSize(card);
    var s = parseFloat(chMlaScale(sz.w, sz.h, 4)) || 1;
    var saved = chGridCards[card.dataset.cardId] || {};
    var zoom = saved.zoom !== undefined ? saved.zoom : (parseFloat(card.style.getPropertyValue('--ch-work-zoom')) || 1);
    card.style.setProperty('--ch-work-scale', (zoom * s).toFixed(3));
  }
  function chRefreshAllScales() {
    var grid = root();
    if (!grid) return;
    var cards = grid.querySelectorAll('.ch-grid-card');
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      var sz = chGridSize(c);
      var den = c.dataset.type === 'mc-account' ? 6 : 4;
      c.style.setProperty('--mla-s', chMlaScale(sz.w, sz.h, den));
      if (c.dataset.type === 'work-tree' || c.dataset.type === 'resource-tree' || c.dataset.type === 'search' || c.dataset.type === 'opacity' || c.dataset.type === 'setting' || c.dataset.type === 'desktop-clone' || c.dataset.type === 'weather' || c.dataset.type === 'calendar' || c.dataset.type === 'memo' || c.dataset.type === 'cmd' || c.dataset.type === 'quik' || c.dataset.type === 'svc' || c.dataset.type === 'tip' || c.dataset.type === 'countdown' || c.dataset.type === 'music' || c.dataset.type === 'calc' || c.dataset.type === 'qtools') chTreeZoom(c);
      if (c.dataset.type === 'quik') chQuikRelayout(c);
      else if (c.dataset.type === 'calc') chCalcRelayout(c);
      else if (c.dataset.type === 'games') {
        var gst = c.querySelector('.ch-games-stage');
        var szG = chGridSize(c);
        var sG = parseFloat(chMlaScale(szG.w, szG.h, 4)) || 1;
        var savedG = chGridCards[c.dataset.cardId] || {};
        var zoomG = savedG.zoom !== undefined ? savedG.zoom : (parseFloat(c.style.getPropertyValue('--ch-work-zoom')) || 1);
        c.style.setProperty('--ch-work-scale', (zoomG * sG).toFixed(3));
        if (gst && !gst.firstElementChild) chRenderGamesBody(c);
        else if (gst && gst.__chGame && gst.__chGame.fit) gst.__chGame.fit();
        else if (window.chGames) window.chGames.fit();
      }
      else if (c.dataset.type === 'browser') {
        var bst = c.querySelector('.ch-games-stage');
        var szB = chGridSize(c);
        var sB = parseFloat(chMlaScale(szB.w, szB.h, 4)) || 1;
        var savedB = chGridCards[c.dataset.cardId] || {};
        var zB = savedB.zoom !== undefined ? savedB.zoom : (parseFloat(c.style.getPropertyValue('--ch-work-zoom')) || 1);
        c.style.setProperty('--ch-work-scale', '1');
        c.style.setProperty('--ch-brz', (zB * sB).toFixed(3));
        if (bst && !bst.firstElementChild) chRenderGamesBody(c);
        else if (bst && bst.__chGame && bst.__chGame.fit) bst.__chGame.fit();
      }
      else if (c.dataset.type === 'ai') {
        var svA = chGridCards[c.dataset.cardId] || {};
        var zoA = svA.zoom !== undefined ? svA.zoom : (parseFloat(c.style.getPropertyValue('--ch-work-zoom')) || 1);
        c.style.setProperty('--mla-s', (parseFloat(chMlaScale(sz.w, sz.h, 7)) * zoA).toFixed(3));
      }
      else if (c.dataset.type === 'mc-last') {
        var sv = chGridCards[c.dataset.cardId] || {};
        if (sv.zoom) c.style.setProperty('--ch-work-zoom', sv.zoom);
      }
      else if (c.dataset.type === 'sys') chSysRelayout(c);
    }
  }
  function fmtTime(t) {
    if (!t) return '';
    var d = new Date(Number(t));
    if (isNaN(d.getTime())) return '';
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function chRenderMcLastBody(card, nw, nh) {
    if (!card) return;
    var size = chGridSize(card);
    var w = nw || size.w;
    var h = nh || size.h;
    var rec = chCardRec(card);
    var den = 4;
    card.style.setProperty('--mla-s', chMlaScale(w, h, den));
    var swBtn = '<button type="button" class="mla-last-switch ch-pick" title="修改实例"><i class="fa-solid fa-arrow-right-arrow-left"></i></button>';
    var rlBtn = '<button type="button" class="mla-last-relaunch ch-launch" title="' + (rec && rec.version ? rec.version : '') + '">启动游戏</button>';
    var body = (rec && rec.version ?
      '<div class="mla-last-card" data-vid="' + rec.version + '" data-folder="' + (rec.folder || '') + '">' +
        '<span class="mla-last-name" title="' + (rec.folder || '') + '">' + rec.version + '</span>' +
        '<div class="mla-last-foot">' +
          '<span class="mla-last-tag">上次启动:</span>' +
          '<span class="mla-last-time">' + (rec.time ? fmtTime(rec.time) : '从未启动过') + '</span>' +
        '</div>' +
        '<div class="mla-last-actions">' + swBtn + rlBtn + '</div>' +
      '</div>' :
      '上次启动:从未启动过');
    var empty = card.querySelector('.mla-last-empty');
    if (empty) empty.innerHTML = body;
  }

  function chLastTime(folder, vid) {
    var key = String(folder || '') + '|' + String(vid || '');
    try {
      var recs = JSON.parse(localStorage.getItem('mcLaunchTimes') || '{}') || {};
      var t = recs[key];
      return t ? Number(t) : 0;
    } catch (e) { return 0; }
  }
  function chCardRec(card) {
    var cid = card ? (card.dataset.cardId || 'mc-last') : 'mc-last';
    var rec = null;
    try { rec = JSON.parse(localStorage.getItem('chLast_' + cid) || 'null'); } catch (e) {}
    if (!rec) { try { rec = JSON.parse(localStorage.getItem('mcLastLaunch') || 'null'); } catch (e) {} }
    if (rec && rec.version) {
      var lt = chLastTime(rec.folder, rec.version);
      if (!lt) {
        try {
          var g = JSON.parse(localStorage.getItem('mcLastLaunch') || 'null');
          if (g && String(g.folder) === String(rec.folder) && String(g.version) === String(rec.version) && g.time) lt = Number(g.time);
        } catch (e) {}
      }
      rec.time = lt || (rec.time ? Number(rec.time) : 0) || 0;
    }
    return rec;
  }
  function chCardSet(card, rec) {
    var cid = card ? (card.dataset.cardId || 'mc-last') : 'mc-last';
    try { localStorage.setItem('chLast_' + cid, JSON.stringify(rec)); } catch (e) {}
  }
  function chAddMcLastCard(silent) {
    var grid = root();
    if (!grid) return;
    var cid = 'mc-last-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeLastCard(cid, silent);
  }
  function chMakeLastCard(cid, silent) {
    var grid = root();
    if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var card = document.createElement('div');
    card.className = 'ch-grid-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'mc-last';
    card.dataset.dw = '8';
    card.dataset.dh = '4';
    var saved = chGridCards[cid] || {};
    var rc = chPlaceRect(saved, 8, 4, 6, 3, 32, 10);
    var col = rc.col, row = rc.row, w = rc.w, h = rc.h;
    card.style.gridColumn = col + ' / span ' + w;
    card.style.gridRow = row + ' / span ' + h;
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-gamepad"></i> Minecraft启动器<button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="mla-last-empty"></div>' +
      '<i class="ch-resize-handle"></i>';
    if (saved.zoom) card.style.setProperty('--ch-work-zoom', saved.zoom);
    chRenderMcLastBody(card, w, h);
    grid.appendChild(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加 Minecraft启动器 卡片', '已添加卡片', 'success');
  }

  function chAccRec() {
    var prof = null;
    try { prof = JSON.parse(localStorage.getItem('mcMsProfile') || 'null'); } catch (e) {}
    var tab = 'offline';
    try { tab = localStorage.getItem('mcAccountTab') || 'offline'; } catch (e) {}
    var name = '';
    try { name = localStorage.getItem('mcOfflineName') || ''; } catch (e) {}
    return { prof: prof, tab: tab, name: name };
  }
  function chAccAvatar(img, n) {
    if (!img) return;
    var name = String(n || 'steve').trim() || 'steve';
    var key = 'chAcc_' + encodeURIComponent(name);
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
          var dv = c.toDataURL('image/png');
          try { localStorage.setItem(key, dv); } catch (e2) {}
          img.onerror = null; img.src = dv;
        } catch (e) { if (t < 3) setTimeout(go, 300); else img.onerror = null; }
      };
      im.onerror = function () { if (t < 3) setTimeout(go, 300); else img.onerror = null; };
      im.src = 'https://mc-heads.net/avatar/' + encodeURIComponent(name) + '/64';
    }
    go();
  }
  function chRenderMcAccountBody(card) {
    if (!card) return;
    var size = chGridSize(card);
    var w = size.w, h = size.h;
    card.style.setProperty('--mla-s', chMlaScale(w, h, 6));
    var st = chAccRec();
    var prof = st.prof, tab = st.tab, name = st.name;
    var hOff = tab === 'offline' ? '' : ' style="display:none"';
    var hMs = tab === 'microsoft' ? '' : ' style="display:none"';
    var hPr = (prof && prof.username) ? '' : ' style="display:none"';
    var hLg = (prof && prof.username) ? ' style="display:none"' : '';
    var body =
      '<div class="mla-account-tabs">' +
        '<span class="mla-account-thumb"></span>' +
        '<button type="button" class="mla-account-tab' + (tab === 'offline' ? ' active' : '') + '" data-id="offline">离线</button>' +
        '<button type="button" class="mla-account-tab' + (tab === 'microsoft' ? ' active' : '') + '" data-id="microsoft">正版</button>' +
      '</div>' +
      '<div class="mla-account-body">' +
        '<div class="mla-account-offline"' + hOff + '>' +
          '<div class="mla-avatar-box">' +
            '<img class="mla-offline-avatar" alt="默认头像">' +
          '</div>' +
          '<div class="mla-name-row">' +
            '<input class="mla-name-input" type="text" maxlength="16" placeholder="' + (name ? '' : '输入玩家名') + '" autocomplete="off" readonly value="' + chEsc(name) + '">' +
            '<button type="button" class="mla-name-edit" title="修改玩家名"><i class="fa-solid fa-pen"></i></button>' +
          '</div>' +
        '</div>' +
        '<div class="mla-account-microsoft"' + hMs + '>' +
          '<div class="mla-ms-profile"' + hPr + '>' +
            '<div class="mla-avatar-box">' +
              '<img class="mla-ms-avatar" alt="玩家头像">' +
            '</div>' +
            '<div class="mla-name-row">' +
              '<span class="mla-ms-name">' + (prof && prof.username ? chEsc(prof.username) : '未登录') + '</span>' +
              '<button type="button" class="mla-name-edit mla-ms-logout-btn" title="退出登录"><i class="fa-solid fa-right-from-bracket"></i></button>' +
            '</div>' +
          '</div>' +
          '<button type="button" class="mla-ms-login-btn"' + hLg + '>' +
            '<i class="fa-brands fa-microsoft"></i> 登录 Microsoft 账户' +
          '</button>' +
        '</div>' +
      '</div>';
    var empty = card.querySelector('.mla-acc-empty');
    if (empty) empty.innerHTML = body;
    var offImg = empty.querySelector('.mla-offline-avatar');
    if (offImg) { if (window.mlaHeadAvatar) window.mlaHeadAvatar(offImg, 'steve'); else chAccAvatar(offImg, 'steve'); }
    if (tab === 'microsoft' && prof && prof.username) {
      var msImg = empty.querySelector('.mla-ms-avatar');
      if (msImg) { if (window.mlaMsSkin) window.mlaMsSkin(msImg, prof.avatar || ''); else chAccAvatar(msImg, prof.username); }
    }
  }
  function chAddMcAccountCard(silent) {
    var grid = root();
    if (!grid) return;
    var cid = 'mc-account-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeAccountCard(cid, silent);
  }
  function chMakeAccountCard(cid, silent) {
    var grid = root();
    if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var card = document.createElement('div');
    card.className = 'ch-grid-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'mc-account';
    card.dataset.dw = '8';
    card.dataset.dh = '6';
    var saved = chGridCards[cid] || {};
    var rc = chPlaceRect(saved, 8, 6, 4, 4, 20, 12);
    var col = rc.col, row = rc.row, w = rc.w, h = rc.h;
    card.style.gridColumn = col + ' / span ' + w;
    card.style.gridRow = row + ' / span ' + h;
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-user"></i> Minecraft账户<button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="mla-acc-empty"></div>' +
      '<i class="ch-resize-handle"></i>';
    chRenderMcAccountBody(card);
    grid.appendChild(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加 账户 卡片', '已添加卡片', 'success');
  }

  function chAddWorkCard(silent) {
    var grid = root();
    if (!grid) return;
    var cid = 'work-tree-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeWorkCard(cid, silent);
  }
  function chMakeWorkCard(cid, silent) {
    var grid = root();
    if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var card = document.createElement('div');
    card.className = 'ch-grid-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'work-tree';
    card.dataset.dw = '8';
    card.dataset.dh = '6';
    var saved = chGridCards[cid] || {};
    var rc = chPlaceRect(saved, 8, 6, 6, 4, 20, 14);
    var col = rc.col, row = rc.row, w = rc.w, h = rc.h;
    card.style.gridColumn = col + ' / span ' + w;
    card.style.gridRow = row + ' / span ' + h;
    card.style.setProperty('--ch-work-zoom', saved.zoom !== undefined ? saved.zoom : 1);
    chTreeZoom(card);
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-folder-tree"></i> 作业文件夹<button type="button" class="ch-card-refresh" title="刷新"><i class="fa-solid fa-rotate"></i></button><button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-work-empty"><div class="shimmer-card">正在加载...</div></div>' +
      '<i class="ch-resize-handle"></i>';
    chRenderWorkBody(card);
    grid.appendChild(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加 作业文件夹 卡片', '已添加卡片', 'success');
  }
  function chTreeRetry(card, empty, fn) {
    if (!card || !card.isConnected) return;
    if (!empty || empty.innerHTML.indexOf('失败') < 0) return;
    if (card.__treeRetry) return;
    card.__treeRetry = setTimeout(function () {
      card.__treeRetry = null;
      if (card.isConnected) fn();
    }, 3000);
  }
  function chRenderWorkBody(card) {
    if (!card) return;
    var empty = card.querySelector('.ch-work-empty');
    if (!empty) return;
    if (card.__treeRetry) { clearTimeout(card.__treeRetry); card.__treeRetry = null; }
    if (typeof window.renderWorkTreeWidget !== 'function') {
      empty.innerHTML = '<div class="empty-state">请在作业上传系统中登录后使用</div>';
      return;
    }
    try {
      var pW = window.renderWorkTreeWidget(empty, (card.dataset.cardId || 'wt') + '_');
      if (pW && pW.then) pW.then(function () { chTreeRetry(card, empty, function () { chRenderWorkBody(card); }); });
    } catch (e) {}
  }
  function chAddResourceCard(silent) {
    var grid = root();
    if (!grid) return;
    var cid = 'resource-tree-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeResourceCard(cid, silent);
  }
  function chMakeResourceCard(cid, silent) {
    var grid = root();
    if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var card = document.createElement('div');
    card.className = 'ch-grid-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'resource-tree';
    card.dataset.dw = '8';
    card.dataset.dh = '6';
    var saved = chGridCards[cid] || {};
    var rc = chPlaceRect(saved, 8, 6, 6, 4, 32, 14);
    var col = rc.col, row = rc.row, w = rc.w, h = rc.h;
    card.style.gridColumn = col + ' / span ' + w;
    card.style.gridRow = row + ' / span ' + h;
    card.style.setProperty('--ch-work-zoom', saved.zoom !== undefined ? saved.zoom : 1);
    chTreeZoom(card);
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-box-archive"></i> 素材库<button type="button" class="ch-card-refresh" title="刷新"><i class="fa-solid fa-rotate"></i></button><button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-work-empty"><div class="shimmer-card">正在加载...</div></div>' +
      '<i class="ch-resize-handle"></i>';
    chRenderResourceBody(card);
    grid.appendChild(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加 素材库 卡片', '已添加卡片', 'success');
  }
  function chRenderResourceBody(card) {
    if (!card) return;
    var empty = card.querySelector('.ch-work-empty');
    if (!empty) return;
    if (card.__treeRetry) { clearTimeout(card.__treeRetry); card.__treeRetry = null; }
    if (typeof window.renderResourceTreeWidget !== 'function') {
      empty.innerHTML = '<div class="empty-state">登录后可用</div>';
      return;
    }
    try {
      var pR = window.renderResourceTreeWidget(empty, (card.dataset.cardId || 'rs') + '_');
      if (pR && pR.then) pR.then(function () { chTreeRetry(card, empty, function () { chRenderResourceBody(card); }); });
    } catch (e) {}
  }
  function chAddSearchCard(silent) {
    var grid = root();
    if (!grid) return;
    var cid = 'search-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeSearchCard(cid, silent);
  }
  function chMakeSearchCard(cid, silent) {
    var grid = root();
    if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var card = document.createElement('div');
    card.className = 'ch-grid-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'search';
    card.dataset.dw = '8';
    card.dataset.dh = '6';
    var saved = chGridCards[cid] || {};
    var rc = chPlaceRect(saved, 8, 6, 6, 4, 32, 14);
    var col = rc.col, row = rc.row, w = rc.w, h = rc.h;
    card.style.gridColumn = col + ' / span ' + w;
    card.style.gridRow = row + ' / span ' + h;
    card.style.setProperty('--ch-work-zoom', saved.zoom !== undefined ? saved.zoom : 1);
    chTreeZoom(card);
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-magnifying-glass"></i> 搜索作业<button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-work-empty"><div class="shimmer-card">正在加载...</div></div>' +
      '<i class="ch-resize-handle"></i>';
    chRenderSearchBody(card);
    grid.appendChild(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加 搜索作业 卡片', '已添加卡片', 'success');
  }
  function chRenderSearchBody(card) {
    if (!card) return;
    var empty = card.querySelector('.ch-work-empty');
    if (!empty) return;
    if (typeof window.renderSearchWidget !== 'function') {
      empty.innerHTML = '<div class="empty-state">登录后可用</div>';
      return;
    }
    window.renderSearchWidget(empty, (card.dataset.cardId || 'sea') + '_');
  }
  function chAddSettingCard(type, silent) {
    var grid = root();
    if (!grid) return;
    var cid = 'setting-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeSettingCard(cid, type || ((chGridCards[cid] || {}).set || 'opacity'), silent);
  }
  function chMakeSettingCard(cid, type, silent) {
    var grid = root();
    if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var t = type || 'opacity';
    if (!CH_SET_META[t]) t = 'opacity';
    var meta = CH_SET_META[t];
    var card = document.createElement('div');
    card.className = 'ch-grid-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'setting';
    card.dataset.set = t;
    card.dataset.dw = '8';
    card.dataset.dh = '7';
    var saved = chGridCards[cid] || {};
    saved.set = t;
    var rc = chPlaceRect(saved, 8, 7, 6, 4, 32, 16);
    var col = rc.col, row = rc.row, w = rc.w, h = rc.h;
    saved.c = col; saved.r = row; saved.w = w; saved.h = h;
    chGridCards[cid] = saved;
    chGridSave();
    card.style.gridColumn = col + ' / span ' + w;
    card.style.gridRow = row + ' / span ' + h;
    card.style.setProperty('--ch-work-zoom', saved.zoom !== undefined ? saved.zoom : 1);
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid ' + meta.icon + '"></i> ' + meta.name + '<button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-work-empty ch-setting-empty"></div>' +
      '<i class="ch-resize-handle"></i>';
    chRenderSettingBody(card);
    grid.appendChild(card);
    chTreeZoom(card);
    console.log('[CH-setting] 初始化设置卡片', cid, 'type=', t, 'savedZoom=', saved.zoom, 'workZoom=', card.style.getPropertyValue('--ch-work-zoom'), 'scale=', card.style.getPropertyValue('--ch-work-scale'));
    chCardsAdd(cid);
    if (!silent) toast('已添加 ' + meta.name + ' 卡片', 'success');
  }
  function chAddGamesCard(gid, silent) {
    var grid = root();
    if (!grid) return;
    gid = gid || '2048';
    if (!CH_GAMES_NAMES[gid]) gid = '2048';
    var cid = 'games-' + gid + '-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeGamesCard(cid, gid, silent);
  }
  function chAddBrowserCard(silent) {
    var grid = root();
    if (!grid) return;
    var cid = 'browser-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeBrowserCard(cid, silent);
  }
  function chAddDesktopCloneCard(silent) {
    var grid = root();
    if (!grid) return;
    var cid = 'desktop-clone-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeDesktopCloneCard(cid, silent);
  }
  function chMakeDesktopCloneCard(cid, silent) {
    var grid = root();
    if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var card = document.createElement('div');
    card.className = 'ch-grid-card ch-rdp-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'desktop-clone';
    card.dataset.dw = '14';
    card.dataset.dh = '11';
    var saved = chGridCards[cid] || {};
    var rc = chPlaceRect(saved, 14, 11, 5, 4, 32, 20);
    var col = rc.col, row = rc.row, w = rc.w, h = rc.h;
    saved.c = col; saved.r = row; saved.w = w; saved.h = h;
    chGridCards[cid] = saved;
    chGridSave();
    card.style.gridColumn = col + ' / span ' + w;
    card.style.gridRow = row + ' / span ' + h;
    card.style.setProperty('--ch-work-zoom', saved.zoom !== undefined ? saved.zoom : 1);
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-clone"></i> 桌面分身<button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-rdp-empty">' +
        '<div style="display:flex;align-items:center;gap:8px;justify-content:center;margin:0 0 2px;"><span id="chrdp-status-title-dot" style="width:10px;height:10px;border-radius:50%;background:#f59e0b;display:inline-block;"></span><span id="chrdp-status-title" style="color:#ffffff;font-size:16px;font-weight:700;">服务未启动</span></div>' +
        '<div id="chrdp-status-desc" style="color:#9ca3af;font-size:12px;text-align:center;margin:2px 0 12px;">启动后将拉起系统原生 RDP 窗口</div>' +
        '<div id="chrdp-controls" style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;"></div>' +
      '</div>' +
      '<i class="ch-resize-handle"></i>';
    grid.appendChild(card);
    chRenderDesktopCloneBody(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加桌面分身卡片', '已添加卡片', 'success');
  }
  function chRenderDesktopCloneBody(card) {
    if (!card) return;
    var cid = card.dataset.cardId || '';
    var openCfg = window.openRdpConfigDialog || function () {};
    var render = function (isRunning) {
      if (!document.getElementById('ch-card-' + cid)) return;
      var t = document.getElementById('chrdp-status-title');
      var d = document.getElementById('chrdp-status-desc');
      var dot = document.getElementById('chrdp-status-title-dot');
      var ctrls = document.getElementById('chrdp-controls');
      if (!t || !ctrls) return;
      if (isRunning) {
        t.textContent = '服务正在运行';
        if (d) d.textContent = '远程桌面在后台独立运行，可随时操作窗口';
        if (dot) dot.style.background = '#22c55e';
        ctrls.innerHTML =
          '<button type="button" class="btn btn-outline btn-sm" id="btn-chrdp-config"><i class="fa-solid fa-gear"></i> 配置</button>' +
          '<button type="button" class="btn btn-primary btn-sm" id="btn-chrdp-show"><i class="fa-solid fa-window-maximize"></i> 打开窗口</button>' +
          '<button type="button" class="btn btn-outline btn-sm" id="btn-chrdp-reconnect"><i class="fa-solid fa-rotate-right"></i> 重新连接</button>' +
          '<button type="button" class="btn btn-outline btn-sm" id="btn-chrdp-hide"><i class="fa-solid fa-eye-slash"></i> 隐藏窗口</button>' +
          '<button type="button" class="btn btn-outline btn-sm" id="btn-chrdp-restart"><i class="fa-solid fa-rotate"></i> 重启服务</button>' +
          '<button type="button" class="btn btn-danger btn-sm" id="btn-chrdp-logoff"><i class="fa-solid fa-right-from-bracket"></i> 注销并关闭</button>';
      } else {
        t.textContent = '服务未启动';
        if (d) d.textContent = '启动后将拉起系统原生 RDP 窗口';
        if (dot) dot.style.background = '#f59e0b';
        ctrls.innerHTML =
          '<button type="button" class="btn btn-outline btn-sm" id="btn-chrdp-config"><i class="fa-solid fa-gear"></i> 配置</button>' +
          '<button type="button" class="btn btn-primary btn-sm" id="btn-chrdp-start"><i class="fa-solid fa-play"></i> 连接服务</button>';
      }
      var bind = function (id, fn) {
        var el = document.getElementById(id);
        if (el) el.onclick = fn;
      };
      bind('btn-chrdp-config', function () { openCfg(); });
      bind('btn-chrdp-start', function () {
        if (document.getElementById('chrdp-status-title')) document.getElementById('chrdp-status-title').textContent = '正在连接...';
        if (API && API.startChildSession) API.startChildSession();
      });
      bind('btn-chrdp-show', function () { if (API && API.showChildSession) API.showChildSession(); });
      bind('btn-chrdp-reconnect', function () { if (API && API.restartChildSession) API.restartChildSession(); });
      bind('btn-chrdp-hide', function () { if (API && API.hideChildSession) API.hideChildSession(); });
      bind('btn-chrdp-logoff', function () { if (API && API.logoffChildSession) API.logoffChildSession(); render(false); });
      bind('btn-chrdp-restart', function () {
        if (API && API.closeChildSession) API.closeChildSession();
        setTimeout(function () { if (API && API.startChildSession) API.startChildSession(); }, 1000);
      });
    };
    render(false);
    if (API && API.getRdpStatus) API.getRdpStatus().then(function (running) { render(!!running); });
    if (API && API.onRdpStatusChanged) {
      API.onRdpStatusChanged(function (running) { render(!!running); });
    }
  }
  function chAddMemoCard(silent) {
    var grid = root();
    if (!grid) return;
    var cid = 'memo-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeMemoCard(cid, silent);
  }
  function chMakeMemoCard(cid, silent) {
    var grid = root();
    if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var card = document.createElement('div');
    card.className = 'ch-grid-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'memo';
    card.dataset.dw = '8';
    card.dataset.dh = '6';
    var saved = chGridCards[cid] || {};
    var rc = chPlaceRect(saved, 8, 6, 3, 3, 32, 20);
    var col = rc.col, row = rc.row, w = rc.w, h = rc.h;
    saved.c = col; saved.r = row; saved.w = w; saved.h = h;
    chGridCards[cid] = saved;
    chGridSave();
    card.style.gridColumn = col + ' / span ' + w;
    card.style.gridRow = row + ' / span ' + h;
    card.style.setProperty('--ch-work-zoom', saved.zoom !== undefined ? saved.zoom : 1);
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-note-sticky"></i> 便签<button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-memo-zoom"><div class="ch-memo-inner"><textarea class="ch-memo-input" placeholder="记录点什么..."></textarea></div></div>' +
      '<i class="ch-resize-handle"></i>';
    var ta = card.querySelector('.ch-memo-input');
    if (ta) {
      ta.value = saved.text || '';
      ta.addEventListener('input', function () {
        var s2 = chGridCards[cid] || {};
        s2.text = ta.value;
        chGridCards[cid] = s2;
        chGridSave();
      });
    }
    grid.appendChild(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加 便签 卡片', '已添加卡片', 'success');
  }
  var CH_TIP_QUOTES = [
    '内置多个小游戏，支持启动游戏、应用、脚本与快捷方式。',
    '学习通支持独立登录、免登录浏览、环信聊天与窗口抖动提示。',
    '内置浏览器支持自定义User-Agent与透明背景。',
    '可通过主题色、深色模式、毛玻璃与自定义卡片定制外观。',
    '桌面分身基于系统原生RDP封装，支持F7全局快捷键全屏。',
    '文件查看器可指定系统默认视频播放器与图片查看器，快速提交截图。',
    '可以在浏览器或者资源管理器输入 anghaoyu16://dance 与 anghaoyu16://windows 触发彩蛋。',
    '按F1可切换学习通皮肤。',
    '按F3可显示/隐藏MMD或图片的AI小窗口。',
    '按F7可使桌面分身窗口全屏。',
    '按F9可显示/隐藏学习通页面选项卡。',
    '按F10可显示/隐藏浏览器页面选项卡。',
    '按F11可切换/退出全屏。',
    '按F12或Ctrl+Shift+I可打开开发者工具。',
    '按Ctrl加号可放大整个APP页面，Ctrl减号可缩小。',
    '按Ctrl+Shift+Alt+Z可显示/关闭APP窗口。',
    '按Ctrl+Shift+Alt+I可打开开发者工具窗口。',
    '按Ctrl+Shift+Alt+X可启用/禁用窗口穿透点击。',
    '按Ctrl+Shift+Alt+T可启用/禁用窗口置顶。',
    '按Ctrl+Shift+Alt+M可切换深色/浅色主题。',
    '按Ctrl+Shift+Alt+加号可增大窗口透明度，减号可减小。'
  ];
  function chAddTipCard(silent) {
    var grid = root();
    if (!grid) return;
    var cid = 'tip-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeTipCard(cid, silent);
  }
  function chMakeTipCard(cid, silent) {
    var grid = root();
    if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var card = document.createElement('div');
    card.className = 'ch-grid-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'tip';
    card.dataset.dw = '8';
    card.dataset.dh = '3';
    var saved = chGridCards[cid] || {};
    var rc = chPlaceRect(saved, 8, 3, 3, 2, 32, 20);
    var col = rc.col, row = rc.row, w = rc.w, h = rc.h;
    saved.c = col; saved.r = row; saved.w = w; saved.h = h;
    chGridCards[cid] = saved;
    chGridSave();
    card.style.gridColumn = col + ' / span ' + w;
    card.style.gridRow = row + ' / span ' + h;
    card.style.setProperty('--ch-work-zoom', saved.zoom !== undefined ? saved.zoom : 1);
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-lightbulb"></i> 你知道吗<button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-tip-zoom"><div class="ch-tip-inner"><i class="fa-solid fa-lightbulb ch-tip-icon"></i><div class="ch-tip-quote"></div><button type="button" class="ch-tip-refresh" title="换一条"><i class="fa-solid fa-arrows-rotate"></i></button></div></div>' +
      '<i class="ch-resize-handle"></i>';
    function pick() {
      var q = CH_TIP_QUOTES[Math.floor(Math.random() * CH_TIP_QUOTES.length)];
      var el = card.querySelector('.ch-tip-quote');
      var ic = card.querySelector('.ch-tip-icon');
      var isHot = /F\d|Ctrl|Shift|Alt|加号|减号/.test(q);
      if (ic) ic.className = (isHot ? 'fa-regular fa-keyboard' : 'fa-solid fa-lightbulb') + ' ch-tip-icon';
      if (el) {
        if (isHot) {
          el.innerHTML = q
            .replace(/加号/g, '<kbd>+</kbd>')
            .replace(/减号/g, '<kbd>-</kbd>')
            .replace(/Ctrl|Shift|Alt|F\d+|\b[A-Z]\b/g, function (m) { return '<kbd>' + m + '</kbd>'; });
        } else {
          el.innerHTML = q;
        }
      }
    }
    var rfb = card.querySelector('.ch-tip-refresh');
    if (rfb) rfb.addEventListener('click', function () { pick(); });
    pick();
    grid.appendChild(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加 你知道吗 卡片', '已添加卡片', 'success');
  }
  function chAddMusicCard(silent) {
    var grid = root();
    if (!grid) return;
    var cid = 'music-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeMusicCard(cid, silent);
  }
  if (!window.chMusicUpdateSource) {
    window.chMusicBridge = window.chMusicBridge || { sources: [] };
    window.chMusicUpdateSource = function (tabId, list, wcId) {
      var b2 = window.chMusicBridge || (window.chMusicBridge = { sources: [] });
      var ns = b2.sources.filter(function (s) { return s.tabId !== tabId; });
      if (list) { for (var i2 = 0; i2 < list.length; i2++) ns.push({ tabId: tabId, wcId: wcId || '', title: list[i2].title || '', cover: list[i2].cover || '', currentTime: list[i2].cur || 0, duration: list[i2].dur || 0, paused: !!list[i2].paused }); }
      b2.sources = ns;
      try { window.dispatchEvent(new CustomEvent('chMusicUpdate')); } catch (e) {}
    };
  }
  if (!window.chMusicControl) {
    window.chMusicControl = function (tabId, act, val) {
      var wm = window.__chHomeWcMap || {};
      var wd = 0;
      var tn = parseInt(tabId, 10);
      if (isFinite(tn) && String(tn) === String(tabId)) wd = tn;
      for (var k in wm) { if (wm[k] && wm[k].tbId === tabId) { wd = parseInt(k, 10); break; } }
      if (wd && window.electronAPI && window.electronAPI.chMusicControl) { try { window.electronAPI.chMusicControl(wd, act, val).catch(function () {}); } catch (e) {} return; }
      console.log('[ChMusicCard] 控制miss tabId=' + tabId + ' act=' + act);
    };
  }
  if (!window.__chMusicGlobalPoll) {
    window.__chMusicGlobalPoll = true;
    (function chMusicPoll() {
      if (!window.electronAPI || !window.electronAPI.chMusicProbe) {
        setTimeout(chMusicPoll, 1000);
        return;
      }
      var ids = [];
      var wm = window.__chHomeWcMap || {};
      for (var k in wm) { var wd = parseInt(k, 10); if (wd && ids.indexOf(wd) < 0) ids.push(wd); }
      var api = window.electronAPI;
      var mk = api.chMusicListAll && api.chMusicListAll();
      if (mk && mk.then) {
        mk.then(function (all) {
          all = all || [];
          for (var j = 0; j < all.length; j++) { var wj = parseInt(all[j], 10); if (wj && ids.indexOf(wj) < 0) ids.push(wj); }
          runProbe();
        }).catch(function () { runProbe(); });
      } else { runProbe(); }
      function runProbe() {
        var i = 0, hasAny = false;
        function next() {
          if (i >= ids.length) {
            setTimeout(chMusicPoll, 1000);
            return;
          }
          var wcId = ids[i++];
          api.chMusicProbe(wcId).then(function (r) {
            r = r || {};
            var rl = r.list || [];
            if (rl.length) hasAny = true;
            var e = (window.__chHomeWcMap || {})[wcId];
            var tb = (e && e.tbId) || String(wcId);
            if (window.chMusicUpdateSource) window.chMusicUpdateSource(tb, rl, wcId);
          }).catch(function (er) {
          }).then(next);
        }
        next();
      }
    })();
  }
  function chMusicSources() {
    var b = window.chMusicBridge || {};
    var out = (b.sources || []).filter(function (s) { return s && !s.ended && (!!s.title || !!s.dur); });
    return out;
  }
  function chMusicSec(t) {
    if (!isFinite(t) || t < 0) t = 0;
    var m = Math.floor(t / 60), s = Math.floor(t % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  var CH_MUSIC_FX = { none: '不使用效果', bars: '频谱柱', wave: '声波', pulse: '律动光晕', ring: '环形频谱' };
  function chMusicFxOf(card) {
    var sv = (card && chGridCards[card.dataset.cardId]) || {};
    var fx = sv.musicFx || 'none';
    return CH_MUSIC_FX[fx] ? fx : 'none';
  }
  function chMakeMusicCard(cid, silent) {
    var grid = root();
    if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var card = document.createElement('div');
    card.className = 'ch-grid-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'music';
    card.dataset.dw = '8';
    card.dataset.dh = '7';
    var saved = chGridCards[cid] || {};
    var rc = chPlaceRect(saved, 8, 7, 3, 3, 32, 20);
    var col = rc.col, row = rc.row, w = rc.w, h = rc.h;
    saved.c = col; saved.r = row; saved.w = w; saved.h = h;
    chGridCards[cid] = saved;
    chGridSave();
    card.style.gridColumn = col + ' / span ' + w;
    card.style.gridRow = row + ' / span ' + h;
    card.style.setProperty('--ch-work-zoom', saved.zoom !== undefined ? saved.zoom : 1);
    card.innerHTML =
      '<canvas class="ch-music-fx"></canvas>' +
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-music"></i> 音乐播放器<button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-music-body">' +
        '<div class="ch-music-zoom"><div class="ch-music-inner">' +
          '<div class="ch-music-cover"><i class="fa-solid fa-music"></i></div>' +
          '<div class="ch-music-info">' +
          '<div class="ch-music-row"><span class="ch-music-name">暂无正在播放的音频</span><span class="ch-music-cnt"></span></div>' +
          '<div class="ch-music-from"></div>' +
          '<div class="ch-music-progress"><div class="ch-music-bar"><i></i></div></div>' +
          '<div class="ch-music-time"><span class="ch-music-cur">0:00</span><span class="ch-music-dur">0:00</span></div>' +
          '<div class="ch-music-btns">' +
            '<button type="button" class="ch-music-prev" title="上一首"><i class="fa-solid fa-backward-step"></i></button>' +
            '<button type="button" class="ch-music-toggle" title="暂停/播放"><i class="fa-solid fa-play"></i></button>' +
            '<button type="button" class="ch-music-next" title="下一首"><i class="fa-solid fa-forward-step"></i></button>' +
            '<button type="button" class="ch-music-src" title="切换捕获源"><i class="fa-solid fa-list"></i></button>' +
          '</div>' +
        '</div></div>' +
      '</div>' +
    '</div>' +
      '<i class="ch-resize-handle"></i>';
    function musCtrl(act, val) {
      var src = chMusicActiveSrc(card);
      if (!src) return;
      if (window.chMusicControl) { try { window.chMusicControl(src.tabId, act, val); } catch (e) {} }
      else { console.log('[ChMusicCard] control ' + act + ' ->', src.tabId); }
    }
    var pgBar = card.querySelector('.ch-music-progress');
    if (pgBar) pgBar.addEventListener('click', function (e) {
      e.stopPropagation();
      var src0 = chMusicActiveSrc(card);
      if (!src0 || !src0.dur) return;
      var rect = pgBar.getBoundingClientRect();
      if (!rect.width) return;
      var ratio = (e.clientX - rect.left) / rect.width;
      musCtrl('seek', Math.max(0, Math.min(1, ratio)) * src0.dur);
    });
    var pb = card.querySelector('.ch-music-prev');
    var tg = card.querySelector('.ch-music-toggle');
    var nx = card.querySelector('.ch-music-next');
    var sw = card.querySelector('.ch-music-src');
    if (pb) pb.addEventListener('click', function (e) { e.stopPropagation(); musCtrl('prev'); });
    if (tg) tg.addEventListener('click', function (e) { e.stopPropagation(); musCtrl('toggle'); });
    if (nx) nx.addEventListener('click', function (e) { e.stopPropagation(); musCtrl('next'); });
    if (sw) sw.addEventListener('click', function (e) {
      e.stopPropagation();
      var list = chMusicSources();
      var sv = chGridCards[card.dataset.cardId] || {};
      var ni = (sv.srcIdx !== undefined ? sv.srcIdx : -1) + 1;
      if (ni >= list.length) ni = 0;
      sv.srcIdx = ni;
      chGridCards[card.dataset.cardId] = sv;
      chGridSave();
      chRenderMusicBody(card);
      toast('切换捕获源', list[ni] ? (list[ni].title || '未知音乐') : '无可用音频源', 'info', 2000, false);
    });
    chTreeZoom(card);
    grid.appendChild(card);
    chCardsAdd(cid);
    chRenderMusicBody(card);
    if (!card.__msTimer) card.__msTimer = setInterval(function () {
      if (!document.getElementById('ch-card-' + cid)) { clearInterval(card.__msTimer); card.__msTimer = null; return; }
      chRenderMusicBody(card);
    }, 1000);
    if (!silent) toast('已添加 音乐播放器 卡片', '已添加卡片', 'success');
  }
  function chMusicActiveSrc(card) {
    var list = chMusicSources();
    if (!list.length) return null;
    var sv = chGridCards[card.dataset.cardId] || {};
    var idx = sv.srcIdx !== undefined ? sv.srcIdx : 0;
    if (idx >= list.length) idx = 0;
    return list[idx] || null;
  }
  function chRenderMusicBody(card, full) {
    if (!card) return;
    var srcList = chMusicSources();
    var sv = chGridCards[card.dataset.cardId] || {};
    var prevIdx = sv.srcIdx;
    var idx = sv.srcIdx !== undefined ? sv.srcIdx : (srcList.length ? 0 : -1);
    if (srcList.length) { if (idx < 0 || idx >= srcList.length) idx = 0; }
    else { idx = -1; }
    sv.srcIdx = idx;
    chGridCards[card.dataset.cardId] = sv;
    if (prevIdx !== idx) chGridSave();
    var cover = card.querySelector('.ch-music-cover');
    var nameEl = card.querySelector('.ch-music-name');
    var fromEl = card.querySelector('.ch-music-from');
    var cntEl = card.querySelector('.ch-music-cnt');
    var bar = card.querySelector('.ch-music-bar');
    var curEl = card.querySelector('.ch-music-cur');
    var durEl = card.querySelector('.ch-music-dur');
    var tog = card.querySelector('.ch-music-toggle');
    var src = srcList[idx];
    if (!src) {
      if (cover && cover.__cur !== '__icon__') { cover.innerHTML = '<i class="fa-solid fa-music"></i>'; cover.__cur = '__icon__'; }
      if (nameEl && nameEl.__chMusicTxt !== '暂无正在播放的音频') { nameEl.__chMusicTxt = '暂无正在播放的音频'; nameEl.textContent = '暂无正在播放的音频'; }
      var dbg = (window._chMusicDbg && window._chMusicDbg.length) ? window._chMusicDbg.slice(0, 3).join(' | ') : '';
      var idleFrom = '打开任意浏览器页面播放音频即可捕获' + (dbg ? '  [调试] ' + dbg : '');
      if (fromEl && fromEl.__chMusicFrom !== idleFrom) { fromEl.__chMusicFrom = idleFrom; fromEl.textContent = idleFrom; }
      if (cntEl && cntEl.textContent) cntEl.textContent = '';
      if (curEl) curEl.textContent = '0:00';
      if (durEl) durEl.textContent = '0:00';
      if (tog && tog.__chTog !== 'play') { tog.__chTog = 'play'; tog.innerHTML = '<i class="fa-solid fa-play"></i>'; }
      if (bar) bar.style.width = '0%';
      chMusicFxTick(card, null);
      return;
    }
    var img = src.cover || src.image || '';
    if (cover) {
      if (!img) {
        if (cover.__cur !== '__icon__') { cover.innerHTML = '<i class="fa-solid fa-music"></i>'; cover.__cur = '__icon__'; }
      } else if (cover.__cur !== img) {
        cover.innerHTML = '';
        var mi = document.createElement('img');
        mi.src = chEsc(img);
        mi.alt = '';
        mi.onerror = function () { cover.__cur = '__icon__'; cover.innerHTML = '<i class="fa-solid fa-music"></i>'; };
        cover.appendChild(mi);
        cover.__cur = img;
      }
    }
    var titleTxt = src.title || '未知音乐';
    if (nameEl && nameEl.__chMusicTxt !== titleTxt) { nameEl.__chMusicTxt = titleTxt; nameEl.textContent = titleTxt; }
    var fromTxt = src.pageTitle || '';
    if (fromEl && fromEl.__chMusicFrom !== fromTxt) { fromEl.__chMusicFrom = fromTxt; fromEl.textContent = fromTxt; }
    if (cntEl) { var cntTxt = srcList.length > 1 ? ((idx + 1) + '/' + srcList.length) : ''; if (cntEl.textContent !== cntTxt) cntEl.textContent = cntTxt; }
    var dur = src.duration || 0, cur = src.currentTime || 0;
    if (curEl) curEl.textContent = chMusicSec(cur);
    if (durEl) durEl.textContent = chMusicSec(dur);
    var pct = dur > 0 ? (cur / dur) * 100 : 0;
    if (pct > 100) pct = 100;
    if (bar) bar.style.width = pct.toFixed(2) + '%';
    if (tog) {
      var togKey = src.paused ? 'play' : 'pause';
      if (tog.__chTog !== togKey) { tog.__chTog = togKey; tog.innerHTML = src.paused ? '<i class="fa-solid fa-play"></i>' : '<i class="fa-solid fa-pause"></i>'; }
    }
    card.__fxHasSrc = true;
    chMusicFxTick(card, src);
  }
  // ===== 音乐卡片音频背景效果 =====
  function chMusicFxColor(card) {
    var c = '';
    try { c = getComputedStyle(card).getPropertyValue('--theme').trim(); } catch (e) {}
    return c || '#2a5298';
  }
  function chMusicFxTick(card, src) {
    if (!card) return;
    var cv = card.querySelector('.ch-music-fx');
    if (!cv) return;
    var fx = chMusicFxOf(card);
    card.__fxKind = fx;
    if (card.classList) card.classList.toggle('ch-music-fx-ring', fx === 'ring');
    if (fx === 'none') {
      if (card.__fxRaf) { try { cancelAnimationFrame(card.__fxRaf); } catch (e0) {} card.__fxRaf = 0; }
      card.__fxOn = false;
      try { var ix = cv.getContext('2d'); if (ix) ix.clearRect(0, 0, cv.width, cv.height); } catch (e) {}
      cv.style.display = 'none';
      return;
    }
    cv.style.display = 'block';
    card.__fxPlaying = !!(src && !src.paused);
    if (!card.__fxOn) {
      card.__fxOn = true;
      var now0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      card.__fxPlayT = now0;
      card.__fxT = 0;
      card.__fxLastNow = 0;
      card.__fxEnergy = card.__fxPlaying ? 0.45 : 0;
      card.__fxBars = null;
      card.__fxRing = null;
      card.__fxDpr = Math.min(window.devicePixelRatio || 1, 2);
      var self = card, cvs = cv;
      var step = function (ts) {
        if (!self.isConnected || !self.__fxOn) { self.__fxRaf = 0; return; }
        chMusicFxFrame(self, cvs, ts || ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()));
        self.__fxRaf = requestAnimationFrame(step);
      };
      card.__fxRaf = requestAnimationFrame(step);
    }
  }
  function chMusicFxFrame(card, cv, now) {
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    var host = cv.parentNode || card;
    var cvr0 = null;
    try { cvr0 = cv.getBoundingClientRect(); } catch (e00) {}
    var w = (cvr0 && cvr0.width) ? cvr0.width : (host.clientWidth || 0);
    var h = (cvr0 && cvr0.height) ? cvr0.height : (host.clientHeight || 0);
    if (!w || !h) return;
    var dpr = card.__fxDpr || 1;
    var tw = Math.max(1, Math.round(w * dpr)), th = Math.max(1, Math.round(h * dpr));
    if (cv.width !== tw || cv.height !== th) { cv.width = tw; cv.height = th; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!card.__fxColor || (now - (card.__fxColorT || 0)) > 1500) {
      card.__fxColor = chMusicFxColor(card);
      card.__fxColorT = now;
    }
    var col = card.__fxColor;
    var dt = 0;
    if (card.__fxLastNow) dt = (now - card.__fxLastNow) / 1000;
    card.__fxLastNow = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.1) dt = 0.1;
    if (card.__fxPlaying) card.__fxT = (card.__fxT || 0) + dt;
    var t = card.__fxT || 0;
    var tgtEn = card.__fxPlaying ? 1 : 0;
    var en = card.__fxEnergy || 0;
    en += (tgtEn - en) * (tgtEn > en ? 0.12 : 0.045);
    if (!tgtEn && en < 0.004) en = 0;
    card.__fxEnergy = en;
    var kind = card.__fxKind || 'bars';
    if (kind === 'bars') {
      var n = 8;
      var bars = card.__fxBars;
      if (!bars || bars.length !== n) { bars = card.__fxBars = []; for (var q = 0; q < n; q++) bars.push(0); }
      var gap = Math.max(4, w * 0.035);
      var bw = Math.max(6, (w - gap * (n + 1)) / n);
      var rr2 = Math.min(bw * 0.4, 10);
      var beat = Math.max(0, Math.sin(t * Math.PI * 4));
      beat = beat * beat;
      var rects = [];
      for (var i = 0; i < n; i++) {
        var p = i / (n - 1);
        var a1 = 0.5 + 0.5 * Math.sin(t * (1.7 + p * 2.3) + i * 0.85);
        var a2 = 0.5 + 0.5 * Math.sin(t * (2.9 + p * 1.5) + i * 1.37 + 0.8);
        var a3 = 0.5 + 0.5 * Math.sin(t * 0.85 + i * 0.42);
        var tgt = (0.2 + 0.8 * a1 * a2 * (0.5 + 0.5 * a3)) * (1 - p * 0.42) * (0.7 + 0.3 * beat);
        bars[i] += (tgt - bars[i]) * 0.18;
        var vh = Math.max(2, bars[i] * en * h * 0.88);
        rects.push([gap + i * (bw + gap), h - vh, bw, vh]);
      }
      ctx.fillStyle = col;
      for (var i1 = 0; i1 < n; i1++) {
        var rc1 = rects[i1];
        ctx.globalAlpha = (0.22 + 0.68 * Math.min(1, bars[i1] * en * 1.15)) * (en > 0.01 ? 1 : 0.45);
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(rc1[0], rc1[1], rc1[2], rc1[3], rr2); else ctx.rect(rc1[0], rc1[1], rc1[2], rc1[3]);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (kind === 'ring') {
      var nR = 64;
      var rb = card.__fxRing;
      if (!rb || rb.length !== nR) { rb = card.__fxRing = []; for (var rq = 0; rq < nR; rq++) rb.push(0); }
      var cx = w / 2, cy = h * 0.42, R0 = Math.min(w, h) * 0.26;
      try {
        var cvr2 = cv.getBoundingClientRect();
        var coverEl = card.querySelector('.ch-music-cover');
        var cr = coverEl ? coverEl.getBoundingClientRect() : null;
        var zoomC = 1;
        try {
          var innerEl = card.querySelector('.ch-music-inner');
          if (innerEl) zoomC = parseFloat(getComputedStyle(innerEl).zoom) || 1;
        } catch (eZ2) {}
        if (cr && cr.width > 4 && cvr2 && cvr2.width > 0) {
          var crL = cr.left * zoomC, crT = cr.top * zoomC, crW = cr.width * zoomC, crH = cr.height * zoomC;
          cx = crL + crW / 2 - cvr2.left;
          cy = crT + crH / 2 - cvr2.top;
          R0 = Math.min(crW, crH) / 2 + 4;
        }
      } catch (e2) {}
      var maxLen = Math.max(8, Math.min(44, R0 * 1.4));
      var beatR = Math.max(0, Math.sin(t * Math.PI * 4));
      beatR = beatR * beatR;
      ctx.strokeStyle = col;
      ctx.lineCap = 'round';
      ctx.lineWidth = 2;
      for (var j = 0; j < nR; j++) {
        var m = Math.min(j, nR - j);
        var f = m / (nR / 2);
        var baseR = 0.5 + 0.5 * Math.sin(t * (3.1 + (m % 12) * 0.42) + m * 0.8);
        var modR = 0.5 + 0.5 * Math.sin(t * (5.2 + (m % 12) * 0.26) + m * 1.9 + 1.1);
        var tgtR = (0.18 + 0.82 * baseR * modR) * (1 - f * 0.35) * (0.72 + 0.28 * beatR);
        rb[j] += (tgtR - rb[j]) * 0.22;
        var len = 1.5 + rb[j] * en * maxLen;
        var ang = -Math.PI / 2 + (j / nR) * Math.PI * 2;
        var ca = Math.cos(ang), sa = Math.sin(ang);
        ctx.beginPath();
        ctx.globalAlpha = 0.28 + 0.62 * Math.min(1, rb[j] * en * 1.15);
        ctx.moveTo(cx + ca * R0, cy + sa * R0);
        ctx.lineTo(cx + ca * (R0 + len), cy + sa * (R0 + len));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (kind === 'wave') {
      ctx.lineCap = 'round';
      var mid = h * 0.52;
      for (var k = 0; k < 2; k++) {
        ctx.beginPath();
        ctx.strokeStyle = col;
        ctx.globalAlpha = (k === 0 ? 0.55 : 0.3) * (0.25 + 0.75 * en);
        ctx.lineWidth = k === 0 ? 2.2 : 1.4;
        var amp = h * (0.16 - k * 0.04) * en;
        var ph = t * (1.6 + k * 0.9) + k * 1.7;
        var stepX = Math.max(4, w / 64);
        for (var x2 = 0; x2 <= w + stepX; x2 += stepX) {
          var u = Math.min(1, x2 / w);
          var envU = Math.sin(u * Math.PI);
          var y2 = mid + Math.sin(u * Math.PI * (3.2 + k * 1.3) + ph) * amp * (0.55 + 0.45 * envU * Math.sin(u * Math.PI * 1.6 + t * (1.3 + k * 0.5)));
          if (x2 === 0) ctx.moveTo(x2, y2); else ctx.lineTo(x2, y2);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (kind === 'pulse') {
      var cx = w / 2, cy = h * 0.42;
      var mr = Math.sqrt(w * w + h * h) * 0.5;
      for (var r = 0; r < 4; r++) {
        var ph2 = ((t * 0.32 + r / 4) % 1 + 1) % 1;
        ctx.beginPath();
        ctx.strokeStyle = col;
        ctx.globalAlpha = (1 - ph2) * 0.55 * (0.3 + 0.7 * en);
        ctx.lineWidth = 2;
        ctx.arc(cx, cy, ph2 * mr, 0, Math.PI * 2);
        ctx.stroke();
      }
      var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, mr * 0.8);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.22 * en;
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
  }
  function chMusicRefreshAll() {
    var grid = root();
    if (!grid) return;
    var list = grid.querySelectorAll('.ch-grid-card[data-type="music"]');
    for (var i = 0; i < list.length; i++) chRenderMusicBody(list[i]);
  }
  function chAddCalendarCard(silent) {
    var grid = root();
    if (!grid) return;
    var cid = 'calendar-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeCalendarCard(cid, silent);
  }
  function chMakeCalendarCard(cid, silent) {
    var grid = root();
    if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var card = document.createElement('div');
    card.className = 'ch-grid-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'calendar';
    card.dataset.dw = '6';
    card.dataset.dh = '6';
    var saved = chGridCards[cid] || {};
    var rc = chPlaceRect(saved, 6, 6, 3, 3, 32, 20);
    var col = rc.col, row = rc.row, w = rc.w, h = rc.h;
    saved.c = col; saved.r = row; saved.w = w; saved.h = h;
    chGridCards[cid] = saved;
    chGridSave();
    card.style.gridColumn = col + ' / span ' + w;
    card.style.gridRow = row + ' / span ' + h;
    card.style.setProperty('--ch-work-zoom', saved.zoom !== undefined ? saved.zoom : 1);
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-calendar-days"></i> 日历<button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-cal-zoom"><div class="ch-cal-body"></div></div>' +
      '<i class="ch-resize-handle"></i>';
    grid.appendChild(card);
    chRenderCalendarBody(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加日历卡片', '已添加卡片', 'success');
  }
  function chRenderCalendarBody(card) {
    if (!card) return;
    var box = card.querySelector('.ch-cal-body');
    if (!box) return;
    var cid = card.dataset.cardId || '';
    var sv = card.__calView || { y: new Date().getFullYear(), m: new Date().getMonth() };
    card.__calView = sv;
    var today = new Date();
    var sel = card.__calSel || { y: today.getFullYear(), m: today.getMonth(), d: today.getDate() };
    card.__calSel = sel;
    var saved = chGridCards[cid] || {};
    var evCfg = saved.events;
    if (!evCfg) { evCfg = { enabled: false, list: {} }; saved.events = evCfg; chGridCards[cid] = saved; chGridSave(); }
    var animCls = card.__calAnim === 'left' ? ' cal-slide-left' : card.__calAnim === 'right' ? ' cal-slide-right' : '';
    card.__calAnim = null;
    var y = sv.y, m = sv.m;
    var days = new Date(y, m + 1, 0).getDate();
    var WEEKS = ['一', '二', '三', '四', '五', '六', '日'];
    var weekStart = (new Date(y, m, 1).getDay() + 6) % 7;
    var prevDays = new Date(y, m, 0).getDate();
    var cells = '';
    for (var i = 0; i < weekStart; i++) {
      cells += '<span class="ch-cal-day other" data-cal-other="-1" data-cal-day="' + (prevDays - weekStart + 1 + i) + '">' + (prevDays - weekStart + 1 + i) + '</span>';
    }
    for (var d = 1; d <= days; d++) {
      var isToday = y === today.getFullYear() && m === today.getMonth() && d === today.getDate();
      var isSel = sel.y === y && sel.m === m && sel.d === d;
      var wd = (weekStart + d - 1) % 7;
      cells += '<span class="ch-cal-day' + (isToday ? ' today' : '') + (isSel ? ' selected' : '') + (wd === 5 || wd === 6 ? ' weekend' : '') + '" data-cal-day="' + d + '">' + d + '</span>';
    }
    for (var nd = 1, tc = weekStart + days; tc % 7 !== 0; nd++, tc++) {
      cells += '<span class="ch-cal-day other" data-cal-other="1" data-cal-day="' + nd + '">' + nd + '</span>';
    }
    var selKey = sel.y + '-' + sel.m + '-' + sel.d;
    var evArr = (evCfg.list && evCfg.list[selKey]) || [];
    var evItems = evArr.length ? evArr.map(function (it, di) {
      return '<div class="ch-cal-ev-item"><span class="ch-cal-ev-time">' + chEsc(it.t || '') + '</span><span class="ch-cal-ev-text">' + chEsc(it.n || '') + '</span><button type="button" class="ch-cal-ev-del" data-ev-del="' + di + '" title="删除"><i class="fa-solid fa-xmark"></i></button></div>';
    }).join('') : '<div class="ch-cal-ev-empty">暂无事件</div>';
    box.innerHTML =
      '<div class="ch-cal-head">' +
        '<button type="button" class="ch-cal-nav" data-cal-dir="-1"><i class="fa-solid fa-chevron-left"></i></button>' +
        '<span class="ch-cal-title">' + y + '年' + (m + 1) + '月</span>' +
        '<button type="button" class="ch-cal-nav" data-cal-dir="1"><i class="fa-solid fa-chevron-right"></i></button>' +
      '</div>' +
      '<div class="ch-cal-week">' + WEEKS.map(function (w) { return '<span>' + w + '</span>'; }).join('') + '</div>' +
      '<div class="ch-cal-days' + animCls + '">' + cells + '</div>' +
      (evCfg.enabled ? '<div class="ch-cal-events">' +
        '<div class="ch-cal-ev-head"><span class="ch-cal-ev-date">' + (sel.m + 1) + '月' + sel.d + '日 周' + '日一二三四五六'.charAt(new Date(sel.y, sel.m, sel.d).getDay()) + '</span><button type="button" class="ch-cal-ev-add">+ 添加事件</button></div>' +
        '<div class="ch-cal-ev-list">' + evItems + '</div>' +
        '<div class="ch-cal-ev-form" style="display:none;">' +
          '<input type="time" class="ch-cal-ev-time-inp">' +
          '<input type="text" class="ch-cal-ev-text-inp" maxlength="40" placeholder="事件内容">' +
          '<button type="button" class="ch-cal-ev-ok btn btn-primary btn-sm">确定</button>' +
          '<button type="button" class="ch-cal-ev-cancel btn btn-outline btn-sm">取消</button>' +
        '</div>' +
      '</div>' : '');
    var nbs = box.querySelectorAll('.ch-cal-nav');
    for (var k = 0; k < nbs.length; k++) (function (btn) {
      btn.addEventListener('click', function () {
        card.__calAnim = (parseInt(btn.getAttribute('data-cal-dir'), 10) || 0) > 0 ? 'right' : 'left';
        sv.m += parseInt(btn.getAttribute('data-cal-dir'), 10) || 0;
        if (sv.m < 0) { sv.m = 11; sv.y--; }
        else if (sv.m > 11) { sv.m = 0; sv.y++; }
        chRenderCalendarBody(card);
      });
    })(nbs[k]);
    var dcs = box.querySelectorAll('.ch-cal-day[data-cal-day]');
    for (var j = 0; j < dcs.length; j++) (function (el) {
      el.addEventListener('click', function () {
        var oth = parseInt(el.getAttribute('data-cal-other') || '0', 10) || 0;
        var dd = parseInt(el.getAttribute('data-cal-day'), 10) || sel.d;
        if (oth) {
          card.__calAnim = oth > 0 ? 'right' : 'left';
          sv.m += oth;
          if (sv.m < 0) { sv.m = 11; sv.y--; }
          else if (sv.m > 11) { sv.m = 0; sv.y++; }
        }
        sel.y = sv.y; sel.m = sv.m; sel.d = dd;
        chRenderCalendarBody(card);
      });
    })(dcs[j]);
    var addBtn = box.querySelector('.ch-cal-ev-add');
    var evForm = box.querySelector('.ch-cal-ev-form');
    if (addBtn && evForm) addBtn.addEventListener('click', function () {
      var ti = evForm.querySelector('.ch-cal-ev-time-inp');
      var ni = evForm.querySelector('.ch-cal-ev-text-inp');
      if (ti) ti.value = ('0' + today.getHours()).slice(-2) + ':' + ('0' + today.getMinutes()).slice(-2);
      evForm.style.display = 'flex';
      if (ni) ni.focus();
    });
    var okBtn = box.querySelector('.ch-cal-ev-ok');
    if (okBtn && evForm) okBtn.addEventListener('click', function () {
      var ti = evForm.querySelector('.ch-cal-ev-time-inp');
      var ni = evForm.querySelector('.ch-cal-ev-text-inp');
      var n = ni ? ni.value.trim() : '';
      if (!n) { if (ni) ni.focus(); return; }
      var t = (ti && ti.value) ? ti.value : '00:00';
      if (!evCfg.list) evCfg.list = {};
      if (!evCfg.list[selKey]) evCfg.list[selKey] = [];
      evCfg.list[selKey].push({ t: t, n: n });
      chGridCards[cid] = saved; chGridSave();
      chRenderCalendarBody(card);
    });
    var cnBtn = box.querySelector('.ch-cal-ev-cancel');
    if (cnBtn && evForm) cnBtn.addEventListener('click', function () { evForm.style.display = 'none'; });
    var dls = box.querySelectorAll('.ch-cal-ev-del');
    for (var dl = 0; dl < dls.length; dl++) (function (btn) {
      btn.addEventListener('click', function () {
        var di = parseInt(btn.getAttribute('data-ev-del'), 10);
        var arr = (evCfg.list && evCfg.list[selKey]) || [];
        if (di >= 0 && di < arr.length) arr.splice(di, 1);
        chGridCards[cid] = saved; chGridSave();
        chRenderCalendarBody(card);
      });
    })(dls[dl]);
  }
  function chAddCountdownCard(silent) {
    var grid = root();
    if (!grid) return;
    var cid = 'countdown-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeCountdownCard(cid, silent);
  }
  function chMakeCountdownCard(cid, silent) {
    var grid = root();
    if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var card = document.createElement('div');
    card.className = 'ch-grid-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'countdown';
    card.dataset.dw = '6';
    card.dataset.dh = '3';
    var saved = chGridCards[cid] || {};
    var rc = chPlaceRect(saved, 6, 3, 3, 3, 32, 16);
    var col = rc.col, row = rc.row, w = rc.w, h = rc.h;
    saved.c = col; saved.r = row; saved.w = w; saved.h = h;
    chGridCards[cid] = saved;
    chGridSave();
    card.style.gridColumn = col + ' / span ' + w;
    card.style.gridRow = row + ' / span ' + h;
    card.style.setProperty('--ch-work-zoom', saved.zoom !== undefined ? saved.zoom : 1);
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-calendar-days"></i> 倒计日<button type="button" class="ch-cd-edit" title="编辑"><i class="fa-solid fa-pen"></i></button><button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-cd-zoom"><div class="ch-cd-inner"></div></div>' +
      '<i class="ch-resize-handle"></i>';
    grid.appendChild(card);
    chTreeZoom(card);
    chRenderCountdownBody(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加 倒计日 卡片', '已添加卡片', 'success');
  }
  function chCountTarget(cd) {
    if (!cd || !cd.date || !cd.name) return null;
    var m = String(cd.date).match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!m) return null;
    var t = String(cd.time || '00:00').match(/(\d{1,2}):(\d{2})/);
    return { name: String(cd.name).trim(), t: new Date(+m[1], +m[2] - 1, +m[3], t ? +t[1] : 0, t ? +t[2] : 0, 0, 0) };
  }
  function chRenderCountdownBody(card) {
    if (!card) return;
    var cid = card.dataset.cardId || '';
    var box = card.querySelector('.ch-cd-inner');
    if (!box) return;
    function draw() {
      if (!document.getElementById('ch-card-' + cid)) return;
      var saved = chGridCards[cid] || {};
      var ct = chCountTarget(saved.cd);
      if (!ct) {
        box.innerHTML = '<button type="button" class="ch-cd-set-btn">＋ 添加事件</button>';
        var sb = box.querySelector('.ch-cd-set-btn');
        if (sb) sb.addEventListener('click', function () { chCountdownDlg(card); });
        return;
      }
      var diff = ct.t.getTime() - Date.now();
      if (diff > 0 && card.__cdDone) card.__cdDone = false;
      var h, d = 0;
      if (diff <= 0) {
        if (!card.__cdDone) { card.__cdDone = true; chCdBoom(card); }
        box.innerHTML = '<div class="ch-cd-num"><span>' + chEsc(ct.name) + '啦</span></div>';
        return;
      }
      if (diff <= 86400000) {
        var hh = Math.floor(diff / 3600000), mi = Math.floor(diff % 3600000 / 60000), ss = Math.floor(diff % 60000 / 1000);
        h = (hh > 0 ? hh + '时' : '') + (mi > 0 ? mi + '分' : '') + ss + '秒';
      } else { d = Math.ceil(diff / 86400000); }
      box.innerHTML = '<div class="ch-cd-name">距离 ' + chEsc(ct.name) + ' 还剩</div>' +
        '<div class="ch-cd-num">' + (d > 0 ? '<span>' + d + '</span> 天' : '<span>' + h + '</span>') + '</div>';
    }
    draw();
    if (card.__cdTimer) clearInterval(card.__cdTimer);
    card.__cdTimer = setInterval(draw, 1000);
  }
  function chCdBoom(card) {
    var zoom = card.querySelector('.ch-cd-zoom');
    if (!zoom || zoom.querySelector('.ch-cd-boom')) return;
    var sc = parseFloat(card.style.getPropertyValue('--ch-work-scale')) || 1;
    var wrap = document.createElement('div');
    wrap.className = 'ch-cd-boom';
    var colors = ['#ff5f5f', '#ffb347', '#ffe066', '#7ee081', '#5fb8ff', '#c07fff', '#ff9ff3'];
    for (var i = 0; i < 30; i++) {
      var p = document.createElement('span');
      var siz = 5;
      p.style.position = 'absolute';
      p.style.left = '50%';
      p.style.bottom = (6 * sc) + 'px';
      p.style.width = (siz * sc) + 'px';
      p.style.height = (siz * sc) + 'px';
      p.style.margin = '0 0 0 ' + (-siz * sc / 2) + 'px';
      p.style.borderRadius = '50%';
      p.style.background = colors[i % colors.length];
      p.style.opacity = '1';
      wrap.appendChild(p);
      var side = Math.random() < 0.5 ? -1 : 1;
      var T = 850 + Math.random() * 350;
      var up = (22 + Math.random() * 30) * sc;
      var fall = (14 + Math.random() * 22) * sc;
      var vx = side * (24 + Math.random() * 40) / T * sc;
      var vy = 2 * up / T * (1 + Math.sqrt(1 + fall / up));
      var g = vy * vy / (2 * up);
      var kfs = [];
      for (var j = 0; j <= 24; j++) {
        var tj = j / 24;
        var X = vx * tj * T;
        var Y = vy * tj * T - 0.5 * g * tj * tj * T * T;
        kfs.push({
          transform: 'translate(' + X.toFixed(1) + 'px,' + (-Y).toFixed(1) + 'px)',
          opacity: tj < 0.85 ? 1 : Math.max(0, 1 - (tj - 0.85) / 0.15),
          offset: tj
        });
      }
      p.animate(kfs, { duration: T, delay: Math.random() * 160, easing: 'linear', fill: 'forwards' });
    }
    zoom.appendChild(wrap);
    setTimeout(function () { if (wrap.parentNode) wrap.parentNode.removeChild(wrap); }, 1350);
  }
  function chCdPickDate(done, cur) {
    if (!done) return;
    var mask = document.createElement('div');
    mask.className = 'ch-cd-cal-mask';
    var panel = document.createElement('div');
    panel.className = 'ch-cd-cal-panel';
    document.body.appendChild(mask);
    document.body.appendChild(panel);
    var today = new Date();
    var cm = cur ? String(cur).match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/) : null;
    var sv = cm ? { y: +cm[1], m: +cm[2] - 1, d: +cm[3] } : { y: today.getFullYear(), m: today.getMonth(), d: today.getDate() };
    var WEEKS = ['一', '二', '三', '四', '五', '六', '日'];
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    function close() {
      if (mask.parentNode) mask.parentNode.removeChild(mask);
      if (panel.parentNode) panel.parentNode.removeChild(panel);
    }
    function render() {
      var y = sv.y, m = sv.m;
      var days = new Date(y, m + 1, 0).getDate();
      var ws = (new Date(y, m, 1).getDay() + 6) % 7;
      var pd = new Date(y, m, 0).getDate();
      var cells = '';
      for (var i = 0; i < ws; i++) cells += '<span class="ch-cal-day other" data-d="' + (pd - ws + 1 + i) + '" data-o="-1">' + (pd - ws + 1 + i) + '</span>';
      for (var d = 1; d <= days; d++) {
        var isT = y === today.getFullYear() && m === today.getMonth() && d === today.getDate();
        cells += '<span class="ch-cal-day' + (isT ? ' today' : '') + (sv.y === y && sv.m === m && sv.d === d ? ' selected' : '') + '" data-d="' + d + '">' + d + '</span>';
      }
      for (var nd = 1, tc = ws + days; tc % 7 !== 0; nd++, tc++) cells += '<span class="ch-cal-day other" data-d="' + nd + '" data-o="1">' + nd + '</span>';
      panel.innerHTML =
        '<div class="ch-cal-head"><button type="button" class="ch-cal-nav" data-dir="-1"><i class="fa-solid fa-chevron-left"></i></button><span class="ch-cal-title">' + y + '年' + (m + 1) + '月</span><button type="button" class="ch-cal-nav" data-dir="1"><i class="fa-solid fa-chevron-right"></i></button></div>' +
        '<div class="ch-cal-week">' + WEEKS.map(function (w) { return '<span>' + w + '</span>'; }).join('') + '</div>' +
        '<div class="ch-cal-days">' + cells + '</div>' +
        '<div class="ch-cd-cal-foot"><button type="button" class="ch-cd-cal-ok btn btn-primary btn-sm">确定</button><button type="button" class="ch-cd-cal-cancel btn btn-outline btn-sm">取消</button></div>';
      var nbs = panel.querySelectorAll('.ch-cal-nav');
      for (var k = 0; k < nbs.length; k++) (function (btn) {
        btn.addEventListener('click', function () {
          sv.m += +(btn.getAttribute('data-dir') || '0');
          if (sv.m < 0) { sv.m = 11; sv.y--; } else if (sv.m > 11) { sv.m = 0; sv.y++; }
          render();
        });
      })(nbs[k]);
      var dcs = panel.querySelectorAll('.ch-cal-day[data-d]');
      for (var j = 0; j < dcs.length; j++) (function (el) {
        el.addEventListener('click', function () {
          var o = +(el.getAttribute('data-o') || '0');
          var dd = +el.getAttribute('data-d');
          if (o) {
            sv.m += o;
            if (sv.m < 0) { sv.m = 11; sv.y--; } else if (sv.m > 11) { sv.m = 0; sv.y++; }
          }
          sv.d = dd;
          close();
          done(sv.y + '-' + pad(sv.m + 1) + '-' + pad(sv.d));
        });
      })(dcs[j]);
      var okBtn = panel.querySelector('.ch-cd-cal-ok');
      var caBtn = panel.querySelector('.ch-cd-cal-cancel');
      if (caBtn) caBtn.addEventListener('click', close);
      if (okBtn) okBtn.addEventListener('click', function () {
        close();
        done(sv.y + '-' + pad(sv.m + 1) + '-' + pad(sv.d));
      });
    }
    mask.addEventListener('click', close);
    render();
  }
  function chCountdownDlg(card) {
    if (!card) return;
    var cid = card.dataset.cardId || '';
    var saved = chGridCards[cid] || {};
    var cd = saved.cd || {};
    var old = document.getElementById('ch-cd-dlg');
    if (old) old.remove();
    var ov = document.createElement('div');
    ov.className = 'modal-overlay';
    ov.id = 'ch-cd-dlg';
    var dlg = document.createElement('div');
    dlg.className = 'modal-content';
    dlg.style.minWidth = '380px';
    dlg.style.maxWidth = '460px';
    dlg.innerHTML =
      '<h3>倒计日事件</h3>' +
      '<div class="ch-config-body">' +
        '<div class="ch-config-row"><span>事件名称</span><input type="text" class="ch-cd-name-inp" maxlength="40" placeholder="必填" value="' + chEsc(cd.name || '') + '"></div>' +
        '<div class="ch-config-row"><span>日期</span><button type="button" class="ch-cd-date-btn btn btn-outline">' + (cd.date ? chEsc(cd.date) : '选择日期') + '</button></div>' +
        '<div class="ch-config-row"><span>时间</span><input type="time" class="ch-cd-time-inp" value="' + chEsc(cd.time || '00:00') + '"></div>' +
      '</div>' +
      '<div class="modal-actions"><button type="button" class="btn btn-outline" id="ch-cd-cancel">取消</button><button type="button" class="btn btn-primary" id="ch-cd-ok">确定</button></div>';
    ov.appendChild(dlg);
    document.body.appendChild(ov);
    ov.classList.add('show');
    var nameInp = dlg.querySelector('.ch-cd-name-inp');
    var dateBtn = dlg.querySelector('.ch-cd-date-btn');
    var timeInp = dlg.querySelector('.ch-cd-time-inp');
    var closeDlg = function () {
      ov.classList.remove('show');
      setTimeout(function () { if (ov.parentNode) ov.parentNode.removeChild(ov); }, 180);
    };
    dateBtn.addEventListener('click', function () {
      chCdPickDate(function (ds) { dateBtn.textContent = ds; }, cd.date);
    });
    dlg.querySelector('#ch-cd-cancel').addEventListener('click', closeDlg);
    dlg.querySelector('#ch-cd-ok').addEventListener('click', function () {
      var n = String(nameInp.value || '').trim();
      if (!n) { toast('提示', '请输入事件名称', 'error', 2000, false); nameInp.focus(); return; }
      var dts = String(dateBtn.textContent || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dts)) { toast('提示', '请选择日期', 'error', 2000, false); return; }
      saved.cd = { name: n, date: dts, time: timeInp.value || '00:00' };
      chGridCards[cid] = saved;
      chGridSave();
      closeDlg();
      chRenderCountdownBody(card);
      toast('已保存', '倒计日事件已更新', 'success');
    });
    nameInp.focus();
  }
  function chAddWeatherCard(silent) {
    var grid = root();
    if (!grid) return;
    var cid = 'weather-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeWeatherCard(cid, silent);
  }
  function chRenderWeatherBody(card) {
    if (!card) return;
    var cid = card.dataset.cardId || '';
    var renderWith = function (wt) {
      if (!document.getElementById('ch-card-' + cid)) return;
      var box = card.querySelector('.ch-weather-body');
      if (!box) return;
      var theme = getComputedStyle(document.documentElement).getPropertyValue('--theme').trim() || '#3b82f6';
      var iconMap = { '晴': 'fa-sun', '多云': 'fa-cloud-sun', '阴': 'fa-cloud', '雨': 'fa-cloud-rain', '雪': 'fa-snowflake', '雾': 'fa-smog', '雷雨': 'fa-cloud-bolt' };
      if (!wt) {
        box.innerHTML = '<div class="ch-weather-empty"><i class="fa-solid fa-cloud-sun"></i><p>暂无数据</p><button type="button" class="btn btn-primary btn-sm" data-wt-retry>刷新</button></div>';
        var rb = box.querySelector('[data-wt-retry]');
        if (rb) rb.onclick = function () {
          box.innerHTML = '<div class="ch-weather-empty"><i class="fa-solid fa-cloud-sun"></i><p>加载中...</p></div>';
          if (window.__weatherBridge && window.__weatherBridge.refresh) window.__weatherBridge.refresh();
        };
        return;
      }
      var cta = '<div class="ch-wt-day" data-d="0"><i class="fa-solid ' + (iconMap[wt.cond] || 'fa-cloud-sun') + '"></i>' +
        '<span class="ch-wt-t">' + wt.temp + '°C</span>' +
        '<i class="fa-solid fa-location-dot ch-wt-loc"></i>' +
        '<span class="ch-wt-place">' + (wt.place || '') + '</span>' +
        '<span class="ch-wt-weight">当前</span></div>';
      box.innerHTML = cta + (wt.fcHtml || '');
      if (wt.fcHtml) {
        try {
          if (window.__weatherBridge && window.__weatherBridge.bindChart) window.__weatherBridge.bindChart(box);
          if (window.__weatherBridge && window.__weatherBridge.renderChart) {
            if ('ResizeObserver' in window) {
              if (box.__wtRO) box.__wtRO.disconnect();
              box.__wtRO = new ResizeObserver(function () {
                if (!box.isConnected) return;
                if (window.__weatherBridge && window.__weatherBridge.renderChart) window.__weatherBridge.renderChart(box);
                if (window.__weatherBridge && window.__weatherBridge.slide) {
                  var btns = box.querySelectorAll('.wp-day-btn');
                  var ai = 0;
                  btns.forEach(function (b, i) { if (b.classList.contains('active')) ai = i; });
                  window.__weatherBridge.slide(ai, box);
                }
              });
              box.__wtRO.observe(box);
            }
            var tryChart = function (tries) {
              if (!box.isConnected) return;
              var vp = box.querySelector('.wp-chart-viewport');
              var h = vp ? vp.clientHeight : 0;
              if (h >= 20 || tries >= 8) {
                try { window.__weatherBridge.renderChart(box); } catch (e) {}
                if (h < 20) {
                  var wl = box.querySelector('.wp-chart-wrap');
                  if (wl) {
                    if (wl.dataset.wtOrig === undefined) wl.dataset.wtOrig = wl.innerHTML;
                    wl.innerHTML = '<div class="ch-weather-empty" style="flex:none"><i class="fa-solid fa-chart-line"></i><p>曲线图加载失败</p><button type="button" class="btn btn-primary btn-sm" data-wt-chart-retry>重试</button></div>';
                    var rbtn = wl.querySelector('[data-wt-chart-retry]');
                    if (rbtn) rbtn.onclick = function () {
                      if (wl.dataset.wtOrig) wl.innerHTML = wl.dataset.wtOrig;
                      if (box.__wtRO && box.__wtRO.observe) box.__wtRO.observe(box);
                      tryChart(0);
                    };
                  }
                }
              } else {
                setTimeout(function () { tryChart(tries + 1); }, 250);
              }
            };
            if (window.requestAnimationFrame) {
              requestAnimationFrame(function () { requestAnimationFrame(function () { tryChart(0); }); });
            } else setTimeout(function () { tryChart(0); }, 80);
          }
        } catch (e) {}
      }
    };
    if (!window.__weatherBridge) {
      renderWith(null);
      return;
    }
    var onChange = window.__weatherBridge.onUpdate(function (cache) {
      renderWith(cache);
    });
    var cur = window.__weatherBridge.getCache();
    if (cur) renderWith(cur);
    else { window.__weatherBridge.refresh(); renderWith(null); }
    card.__wtOffChange = onChange;
  }
  function chMakeWeatherCard(cid, silent) {
    var grid = root();
    if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var card = document.createElement('div');
    card.className = 'ch-grid-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'weather';
    card.dataset.dw = '12';
    card.dataset.dh = '8';
    var saved = chGridCards[cid] || {};
    var rc = chPlaceRect(saved, 12, 8, 4, 4, 32, 20);
    var col = rc.col, row = rc.row, w = rc.w, h = rc.h;
    saved.c = col; saved.r = row; saved.w = w; saved.h = h;
    chGridCards[cid] = saved;
    chGridSave();
    card.style.gridColumn = col + ' / span ' + w;
    card.style.gridRow = row + ' / span ' + h;
    card.style.setProperty('--ch-work-zoom', saved.zoom !== undefined ? saved.zoom : 1);
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-cloud-sun"></i> 天气<button type="button" class="ch-card-refresh" title="刷新"><i class="fa-solid fa-rotate"></i></button><button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-weather-body"></div>' +
      '<i class="ch-resize-handle"></i>';
    grid.appendChild(card);
    chRenderWeatherBody(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加天气卡片', '已添加卡片', 'success');
  }
  function chMakeBrowserCard(cid, silent) {
    var grid = root();
    if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var card = document.createElement('div');
    card.className = 'ch-grid-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'browser';
    card.dataset.gid = 'browser';
    card.dataset.dw = '14';
    card.dataset.dh = '10';
    var saved = chGridCards[cid] || {};
    var rc = chPlaceRect(saved, 14, 10, 3, 3, 32, 20);
    var col = rc.col, row = rc.row, w = rc.w, h = rc.h;
    saved.c = col; saved.r = row; saved.w = w; saved.h = h;
    chGridCards[cid] = saved;
    chGridSave();
    card.style.gridColumn = col + ' / span ' + w;
    card.style.gridRow = row + ' / span ' + h;
    card.style.setProperty('--ch-work-zoom', saved.zoom !== undefined ? saved.zoom : 1);
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-globe"></i> 浏览器<button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-games-stage"></div>' +
      '<i class="ch-resize-handle"></i>';
    grid.appendChild(card);
    chRenderGamesBody(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加浏览器卡片', '已添加卡片', 'success');
  }
  var chActiveCard = null;
  var CH_GAMES_NAMES = { '2048': '2048', 'ttt': '井字棋', 'lttt': '循环井字棋', 'mrg': '合成', 'ms': '扫雷' };
  function chMakeGamesCard(cid, gid, silent) {
    var grid = root();
    if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    gid = gid || (chGridCards[cid] || {}).gid || (String(cid).indexOf('games-') === 0 ? String(cid).split('-')[1] : '2048');
    if (!CH_GAMES_NAMES[gid]) gid = '2048';
    var card = document.createElement('div');
    card.className = 'ch-grid-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'games';
    card.dataset.gid = gid;
    card.dataset.dw = '10';
    card.dataset.dh = '9';
    var saved = chGridCards[cid] || {};
    var rc = chPlaceRect(saved, 12, 9, 3, 3, 32, 20);
    var col = rc.col, row = rc.row, w = rc.w, h = rc.h;
    card.style.gridColumn = col + ' / span ' + w;
    card.style.gridRow = row + ' / span ' + h;
    card.style.setProperty('--ch-work-zoom', saved.zoom !== undefined ? saved.zoom : 1);
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-gamepad"></i> ' + CH_GAMES_NAMES[gid] + '<button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-games-stage"></div>' +
      '<i class="ch-resize-handle"></i>';
    grid.appendChild(card);
    chRenderGamesBody(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加 ' + CH_GAMES_NAMES[gid] + ' 卡片', 'success');
  }
  function chRenderGamesBody(card) {
    if (!card) return;
    var gid = card.dataset.gid;
    if (gid === 'browser' || card.dataset.type === 'browser') {
      var bst = card.querySelector('.ch-games-stage');
      if (!bst) return;
      if (bst.__chGame) { try { if (typeof bst.__chGame.detach === 'function') bst.__chGame.detach(); } catch (e) {} bst.__chGame = null; }
      bst.innerHTML = '';
      bst.__chGame = chBrowserShow(bst, card.dataset.cardId);
      return;
    }
    if (!CH_GAMES_NAMES[gid]) { gid = '2048'; card.dataset.gid = gid; }
    var stage = card.querySelector('.ch-games-stage');
    if (!stage) return;
    if (stage.__chGame) { try { if (typeof stage.__chGame.detach === 'function') stage.__chGame.detach(); } catch (e) {} stage.__chGame = null; }
    if (window.chGames) { try { window.chGames.detach(gid); } catch (e) {} }
    stage.innerHTML = '';
    if (gid === '2048') stage.__chGame = chG2048Show(stage);
    else if (gid === 'ttt') stage.__chGame = chGtttShow(stage);
    else if (gid === 'lttt') stage.__chGame = chGltttShow(stage);
    else if (gid === 'mrg') stage.__chGame = chGmrgShow(stage);
    else if (gid === 'ms') stage.__chGame = chGmsShow(stage);
    else if (window.chGames) window.chGames.open(gid, stage);
  }
  // ========== 快速启动卡片（外部应用快捷方式） ==========
  function chAddQuickCard(count) {
    var grid = root();
    if (!grid) return;
    if (!CH_QUIK_LAYOUTS[count]) count = 4;
    var cid = 'quik-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeQuickCard(cid, true, count);
    chHidePc();
    chRenderPcPos(document.getElementById('ch-add-btn'));
    toast('已添加 快速启动（' + count + ' 个）卡片', '已添加卡片', 'success');
  }
  function chMakeQuickCard(cid, silent, count) {
    var grid = root();
    if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var card = document.createElement('div');
    card.className = 'ch-grid-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'quik';
    card.dataset.gid = 'quik';
    var saved = chGridCards[cid] || {};
    var n = CH_QUIK_LAYOUTS[count] ? count : (CH_QUIK_LAYOUTS[parseInt(saved.quikCount, 10)] ? parseInt(saved.quikCount, 10) : 4);
    saved.quikCount = n;
    if (!Array.isArray(saved.apps)) saved.apps = [];
    while (saved.apps.length < n) saved.apps.push(null);
    if (saved.apps.length > n) saved.apps.length = n;
    if (!saved.quikLayout || (saved.quikLayout !== 'auto' && CH_QUIK_LAYOUTS[n].indexOf(saved.quikLayout) < 0)) saved.quikLayout = 'auto';
    var dsz = n === 16 ? [8, 4] : ((n === 8 || n === 10 || n === 12) ? [6, 3] : [2, 2]);
    var rc = chPlaceRect(saved, dsz[0], dsz[1], 2, 2, 32, 20);
    saved.c = rc.col; saved.r = rc.row; saved.w = rc.w; saved.h = rc.h;
    chGridCards[cid] = saved;
    chGridSave();
    card.dataset.quikCount = n;
    card.dataset.dw = String(dsz[0]);
    card.dataset.dh = String(dsz[1]);
    card.style.gridColumn = rc.col + ' / span ' + rc.w;
    card.style.gridRow = rc.row + ' / span ' + rc.h;
    card.style.setProperty('--ch-work-zoom', saved.zoom !== undefined ? saved.zoom : 1);
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-bolt"></i> 快速启动<button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-quik-grid"></div>' +
      '<i class="ch-resize-handle"></i>';
    grid.appendChild(card);
    chRenderQuikBody(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加 快速启动 卡片', '已添加卡片', 'success');
  }
  function chQuickLoadApps() {
    try { var arr = JSON.parse(localStorage.getItem('gamesLibrary') || '[]'); return Array.isArray(arr) ? arr : []; } catch (e) { return []; }
  }
  function chQuickIcon(it) {
    var cfg = (it.config && it.config.icon) || '';
    if (cfg && cfg !== '__folder__') return '<img src="' + cfg + '" alt="">';
    if (it.folder || cfg === '__folder__') return '<i class="fa-solid fa-folder"></i>';
    var fb = (it.type || 'exe') === 'url' ? 'fa-globe' : ((it.type || 'exe') === 'cmd' ? 'fa-terminal' : 'fa-window-restore');
    return '<i class="fa-solid ' + fb + '"></i>';
  }
  function chQuickLaunch(it) {
    if (!it || !window.electronAPI) return;
    var t = it.type || 'exe';
    var gc = it.config || {};
    if (t === 'url' && window.electronAPI.gamesLaunchExternal) {
      window.electronAPI.gamesLaunchExternal({ type: 'url', path: it.path });
    } else if (t === 'cmd' && window.electronAPI.gamesLaunchExternal) {
      window.electronAPI.gamesLaunchExternal({ type: 'cmd', path: gc.scriptPath || it.path || '', scriptCmd: gc.scriptCmd || '' });
    } else if (window.electronAPI.gamesLaunch && it.path) {
      window.electronAPI.gamesLaunch({ path: it.path, args: [], useTerminal: !!(gc.useTerminal), runAsAdmin: !!(gc.runAsAdmin) });
    }
  }
  function chQuikCount(card) {
    if (!card) return 4;
    var saved = chGridCards[card.dataset.cardId] || {};
    var n = parseInt(saved.quikCount, 10);
    if (CH_QUIK_LAYOUTS[n]) return n;
    n = parseInt(card.dataset.quikCount, 10);
    if (CH_QUIK_LAYOUTS[n]) return n;
    return 4;
  }
  function chQuikPickLayout(card, n, nw, nh) {
    var saved = chGridCards[card.dataset.cardId] || {};
    var list = CH_QUIK_LAYOUTS[n] || CH_QUIK_LAYOUTS[4];
    var mode = saved.quikLayout || 'auto';
    if (mode !== 'auto' && list.indexOf(mode) >= 0) return mode;
    var gridEl = card.querySelector('.ch-quik-grid');
    var W = gridEl ? gridEl.clientWidth : 0, H = gridEl ? gridEl.clientHeight : 0;
    if (!W || !H) {
      if (nw && nh) {
        var rt = root();
        var cw = rt && rt.clientWidth ? rt.clientWidth / GRID_COLS : 1;
        var chh = rt && rt.clientHeight ? rt.clientHeight / GRID_ROWS : 1;
        W = nw * cw; H = nh * chh;
      }
    }
    if (!W || !H) return list[0];
    var ar = W / H, best = list[0], bestD = 1e9;
    for (var i = 0; i < list.length; i++) {
      var p = list[i].split('x');
      var cols = parseInt(p[0], 10) || 1, rows = parseInt(p[1], 10) || 1;
      var target = (cols / rows) * 0.75;
      var d = Math.abs(Math.log(ar / target));
      if (d < bestD) { bestD = d; best = list[i]; }
    }
    return best;
  }
  function chQuikRelayout(card, nw, nh) {
    if (!card || card.dataset.type !== 'quik') return;
    var gridEl = card.querySelector('.ch-quik-grid');
    if (!gridEl) return;
    var n = chQuikCount(card);
    var key = chQuikPickLayout(card, n, nw, nh);
    var p = key.split('x');
    var cols = parseInt(p[0], 10) || 1, rows = parseInt(p[1], 10) || 1;
    if (gridEl.getAttribute('data-layout') !== key) gridEl.setAttribute('data-layout', key);
    if (gridEl.getAttribute('data-count') !== String(n)) gridEl.setAttribute('data-count', String(n));
    gridEl.style.gridTemplateColumns = 'repeat(' + cols + ', minmax(0, 1fr))';
    gridEl.style.gridTemplateRows = 'repeat(' + rows + ', minmax(0, 1fr))';
  }
  function chRenderQuikBody(card) {
    if (!card || card.dataset.type !== 'quik') return;
    var cid = card.dataset.cardId;
    var saved = chGridCards[cid] || {};
    var n = chQuikCount(card);
    var apps = Array.isArray(saved.apps) ? saved.apps.slice() : [];
    var changed = false;
    while (apps.length < n) { apps.push(null); changed = true; }
    if (apps.length > n) { apps.length = n; changed = true; }
    if (changed) { saved.apps = apps; chGridCards[cid] = saved; chGridSave(); }
    var gridEl = card.querySelector('.ch-quik-grid');
    if (!gridEl) return;
    chQuikRelayout(card);
    var html = '';
    for (var i = 0; i < n; i++) {
      var it = apps[i];
      if (it) {
        html += '<div class="ch-quik-slot has" data-i="' + i + '" draggable="true" title="' + (it.name || '') + '（点击启动）">' +
          '<span class="ch-quik-ico">' + chQuickIcon(it) + '</span>' +
          '<span class="ch-quik-name">' + (it.name || '应用') + '</span>' +
          '<div class="ch-quik-hover"><span class="ch-quik-launch-btn"><i class="fa-solid fa-play"></i>启动</span></div>' +
          '<button type="button" class="ch-quik-x" title="移除"><i class="fa-solid fa-xmark"></i></button></div>';
      } else {
        html += '<div class="ch-quik-slot" data-i="' + i + '" draggable="true" title="选择应用"><i class="fa-solid fa-plus"></i><span>选择应用</span></div>';
      }
    }
    gridEl.innerHTML = html;
    var slots = gridEl.querySelectorAll('.ch-quik-slot');
    for (var s = 0; s < slots.length; s++) (function (el2) {
      el2.addEventListener('dragstart', function (e) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', el2.dataset.i);
        gridEl.classList.add('dragging');
      });
      el2.addEventListener('dragend', function () { gridEl.classList.remove('dragging'); });
      el2.addEventListener('dragover', function (e) { e.preventDefault(); });
      el2.addEventListener('drop', function (e) {
        e.preventDefault();
        var fr = parseInt(e.dataTransfer.getData('text/plain'), 10);
        var to = parseInt(el2.dataset.i, 10);
        gridEl.classList.remove('dragging');
        if (isNaN(fr) || isNaN(to) || fr === to) return;
        var saved = chGridCards[card.dataset.cardId] || {};
        var arr = (saved.apps || []).slice();
        while (arr.length < n) arr.push(null);
        if (fr < 0 || to < 0 || fr >= n || to >= n) return;
        var tmp = arr[fr]; arr[fr] = arr[to]; arr[to] = tmp;
        saved.apps = arr;
        chGridCards[card.dataset.cardId] = saved;
        chGridSave();
        chRenderQuikBody(card);
      });
    })(slots[s]);
  }
  function chQuikClosePicker(wrap, mask) {
    if (!wrap) return;
    if (mask && mask.parentNode) {
      mask.style.opacity = '0';
      setTimeout(function () { if (mask.parentNode) mask.parentNode.removeChild(mask); }, 180);
    }
    wrap.classList.add('closing');
    setTimeout(function () { if (wrap.parentNode) wrap.parentNode.removeChild(wrap); }, 180);
  }
  // ========== 计算器卡片 ==========
  var CH_CALC_TYPES = { standard: '常规计算器', scientific: '科学计算器', programmer: '程序员计算器', graph: '函数绘图' };
  var chCalcStates = {};
  function chCalcType(card) {
    var saved = chGridCards[card.dataset.cardId] || {};
    return CH_CALC_TYPES[saved.calcType] ? saved.calcType : 'standard';
  }
  function chCalcFmt(n) {
    if (typeof n !== 'number' || !isFinite(n)) return '错误';
    if (n === 0) return '0';
    var r = Math.round(n * 1e10) / 1e10;
    if (Math.abs(r) >= 1e12 || Math.abs(r) < 1e-9) return r.toExponential(8).replace(/\.?0+e/, 'e');
    return String(r);
  }
  function chCalcSym(k) { return ({ '*': '×', '/': '÷', '-': '−' })[k] || k; }
  function chCalcApply(a, b, op) {
    if (op === '+') return a + b;
    if (op === '-') return a - b;
    if (op === '*') return a * b;
    if (op === '/') return b === 0 ? NaN : a / b;
    return NaN;
  }
  function chCalcEvalExpr(src, deg, ans, xVal) {
    var s = String(src == null ? '' : src)
      .replace(/[，,]/g, '.')
      .replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
      .replace(/√/g, 'sqrt').replace(/\s+/g, '');
    if (!s) throw new Error('空表达式');
    var pos = 0;
    function peek() { return s.charAt(pos); }
    function parseExpr() {
      var v = parseTerm();
      while (true) {
        var c = peek();
        if (c === '+') { pos++; v += parseTerm(); }
        else if (c === '-') { pos++; v -= parseTerm(); }
        else break;
      }
      return v;
    }
    function parseTerm() {
      var v = parsePow();
      while (true) {
        var c = peek();
        if (c === '*') { pos++; v *= parsePow(); }
        else if (c === '/') { pos++; v /= parsePow(); }
        else if (c === '%') { pos++; v %= parsePow(); }
        else break;
      }
      return v;
    }
    function parsePow() {
      var v = parseUnary();
      if (peek() === '^') { pos++; var r = parsePow(); return Math.pow(v, r); }
      return v;
    }
    function parseUnary() {
      var c = peek();
      if (c === '+') { pos++; return parseUnary(); }
      if (c === '-') { pos++; return -parseUnary(); }
      return parsePrimary();
    }
    function parsePrimary() {
      var c = peek();
      if (c === '') throw new Error('表达式不完整');
      if (c === '(') { pos++; var v = parseExpr(); if (peek() !== ')') throw new Error('缺少右括号'); pos++; return v; }
      if ((c >= '0' && c <= '9') || c === '.') {
        var m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(s.slice(pos));
        if (!m) throw new Error('数字格式错误');
        pos += m[0].length;
        return parseFloat(m[0]);
      }
      if (/[A-Za-z_]/.test(c)) {
        var id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(pos))[0];
        pos += id.length;
        var name = id.toLowerCase();
        if (name === 'pi') return Math.PI;
        if (name === 'e') return Math.E;
        if (name === 'ans') return Number(ans) || 0;
        if (name === 'x') { if (xVal === undefined) throw new Error('此处不支持 x'); return xVal; }
        var FN = { sin: 1, cos: 1, tan: 1, asin: 1, acos: 1, atan: 1, sinh: 1, cosh: 1, tanh: 1, sqrt: 1, cbrt: 1, ln: 1, log: 1, log2: 1, log10: 1, abs: 1, exp: 1, floor: 1, ceil: 1, round: 1, sign: 1 };
        if (FN[name]) {
          if (peek() !== '(') throw new Error(name + ' 后需要括号');
          pos++;
          var arg = parseExpr();
          if (peek() !== ')') throw new Error('缺少右括号');
          pos++;
          var d = deg ? Math.PI / 180 : 1;
          if (name === 'sin') return Math.sin(arg * d);
          if (name === 'cos') return Math.cos(arg * d);
          if (name === 'tan') return Math.tan(arg * d);
          if (name === 'asin') return Math.asin(arg) / d;
          if (name === 'acos') return Math.acos(arg) / d;
          if (name === 'atan') return Math.atan(arg) / d;
          if (name === 'sinh') return Math.sinh(arg);
          if (name === 'cosh') return Math.cosh(arg);
          if (name === 'tanh') return Math.tanh(arg);
          if (name === 'sqrt') return Math.sqrt(arg);
          if (name === 'cbrt') return Math.cbrt(arg);
          if (name === 'ln') return Math.log(arg);
          if (name === 'log' || name === 'log10') return Math.log(arg) / Math.LN10;
          if (name === 'log2') return Math.log(arg) / Math.LN2;
          if (name === 'abs') return Math.abs(arg);
          if (name === 'exp') return Math.exp(arg);
          if (name === 'floor') return Math.floor(arg);
          if (name === 'ceil') return Math.ceil(arg);
          if (name === 'round') return Math.round(arg);
          if (name === 'sign') return Math.sign(arg);
        }
        throw new Error('未知符号：' + id);
      }
      throw new Error('无法识别：' + c);
    }
    var val = parseExpr();
    if (pos < s.length) throw new Error('表达式语法错误');
    return val;
  }
  function chCalcState(card) {
    var cid = card.dataset.cardId;
    var st = chCalcStates[cid];
    if (!st) {
      st = {
        mode: chCalcType(card),
        std: { cur: '0', acc: null, op: null, fresh: true, expr: '', err: false },
        sci: { expr: '', result: '', ans: 0, deg: true, done: false },
        prog: { base: 'DEC', raw: '0', acc: null, op: null, fresh: true, expr: '', err: false },
        graph: { expr: 'sin(x)' }
      };
      chCalcStates[cid] = st;
    }
    st.mode = chCalcType(card);
    return st;
  }
  function chAddCalcCard() {
    var grid = root(); if (!grid) return;
    var cid = 'calc-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeCalcCard(cid, true);
    chHidePc(); chRenderPcPos(document.getElementById('ch-add-btn'));
    toast('已添加 计算器 卡片', '已添加卡片', 'success');
  }
  function chMakeCalcCard(cid, silent) {
    var grid = root(); if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var card = document.createElement('div');
    card.className = 'ch-grid-card ch-calc-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'calc';
    var saved = chGridCards[cid] || {};
    if (!CH_CALC_TYPES[saved.calcType]) saved.calcType = 'standard';
    var rc = chPlaceRect(saved, 3, 3, 2, 2, 32, 20);
    saved.c = rc.col; saved.r = rc.row; saved.w = rc.w; saved.h = rc.h;
    chGridCards[cid] = saved;
    chGridSave();
    card.dataset.dw = '3'; card.dataset.dh = '3';
    card.style.gridColumn = rc.col + ' / span ' + rc.w;
    card.style.gridRow = rc.row + ' / span ' + rc.h;
    card.style.setProperty('--ch-work-zoom', saved.zoom !== undefined ? saved.zoom : 1);
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-calculator"></i> 计算器<button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-calc-body"></div>' +
      '<i class="ch-resize-handle"></i>';
    grid.appendChild(card);
    card.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-ck]') : null;
      if (b) { e.stopPropagation(); chCalcPress(card, b.getAttribute('data-ck')); return; }
      var gd = e.target.closest ? e.target.closest('[data-calc-draw]') : null;
      if (gd) { e.stopPropagation(); chCalcDrawGraph(card); }
    });
    card.addEventListener('input', function (e) {
      if (e.target && e.target.classList && e.target.classList.contains('ch-calc-graph-inp')) {
        var st = chCalcState(card);
        st.graph.expr = e.target.value;
        chCalcDrawGraph(card);
      }
    });
    chRenderCalcBody(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加 计算器 卡片', '已添加卡片', 'success');
  }
  function chCalcKeyHtml(k, cls, label) {
    return '<button type="button" class="ch-calc-key' + (cls ? ' ' + cls : '') + '" data-ck="' + k.replace(/"/g, '&quot;') + '">' + (label || k) + '</button>';
  }
  function chRenderCalcBody(card) {
    if (!card || card.dataset.type !== 'calc') return;
    var body = card.querySelector('.ch-calc-body'); if (!body) return;
    var st = chCalcState(card);
    var mode = chCalcType(card);
    if (mode === 'standard') {
      var keys = [['C', 'fn'], ['BS', 'fn', '⌫'], ['%', 'fn'], ['/', 'op'],
        ['7', ''], ['8', ''], ['9', ''], ['*', 'op'],
        ['4', ''], ['5', ''], ['6', ''], ['-', 'op'],
        ['1', ''], ['2', ''], ['3', ''], ['+', 'op'],
        ['±', ''], ['0', ''], ['.', ''], ['=', 'eq']];
      var html = '';
      keys.forEach(function (k) { html += chCalcKeyHtml(k[0], k[1], k[2]); });
      body.innerHTML =
        '<div class="ch-calc-screen"><div class="ch-calc-expr"></div><div class="ch-calc-row"><span class="ch-calc-tag"></span><span class="ch-calc-display">0</span></div></div>' +
        '<div class="ch-calc-keys ch-calc-keys-std">' + html + '</div>';
    } else if (mode === 'scientific') {
      var sk = ['C', 'BS', '(', ')', 'DEG', 'sin(', 'cos(', 'tan(', 'sqrt(', '^', '7', '8', '9', '/', '%', '4', '5', '6', '*', 'π', '1', '2', '3', '-', 'e', '0', '.', 'ans', '+', '='];
      var h2 = '';
      sk.forEach(function (k) {
        var cls = k === '=' ? 'eq' : (/^[0-9.]$/.test(k) ? '' : (k === 'C' || k === 'BS' || k === 'DEG' || k === 'π' || k === 'e' || k === 'ans' || k === '(' || k === ')' || /\($/.test(k) ? 'fn' : 'op'));
        var lbl = k === 'BS' ? '⌫' : (k === 'sqrt(' ? '√(' : k);
        h2 += chCalcKeyHtml(k, cls, lbl);
      });
      body.innerHTML =
        '<div class="ch-calc-screen"><div class="ch-calc-expr"></div><div class="ch-calc-row"><span class="ch-calc-tag"></span><span class="ch-calc-display">0</span></div></div>' +
        '<div class="ch-calc-keys ch-calc-keys-sci">' + h2 + '</div>';
    } else if (mode === 'programmer') {
      var bases = ['HEX', 'DEC', 'BIN', 'OCT'];
      var bh = '';
      bases.forEach(function (b) { bh += chCalcKeyHtml('base:' + b, 'base' + (st.prog.base === b ? ' active' : ''), b); });
      var pk = [['A', ''], ['B', ''], ['C', ''], ['D', ''], ['E', ''], ['F', ''],
        ['7', ''], ['8', ''], ['9', ''], ['&', 'op'], ['|', 'op'], ['^', 'op'],
        ['4', ''], ['5', ''], ['6', ''], ['<<', 'op'], ['>>', 'op'], ['BS', 'fn', '⌫'],
        ['1', ''], ['2', ''], ['3', ''], ['/', 'op'], ['*', 'op'], ['CLR', 'fn', 'C'],
        ['0', ''], ['%', 'op'], ['~', 'op'], ['=', 'eq'], ['-', 'op'], ['+', 'op']];
      var h3 = '';
      pk.forEach(function (k) { h3 += chCalcKeyHtml(k[0], k[1], k[2]); });
      body.innerHTML =
        '<div class="ch-calc-screen"><div class="ch-calc-expr"></div><div class="ch-calc-row"><span class="ch-calc-tag"></span><span class="ch-calc-display">0</span></div></div>' +
        '<div class="ch-calc-prog-bases">' + bh + '</div>' +
        '<div class="ch-calc-keys ch-calc-keys-prog">' + h3 + '</div>';
    } else {
      body.innerHTML =
        '<div class="ch-calc-graph-head">' +
          '<input type="text" class="ch-calc-graph-inp" spellcheck="false" placeholder="例如 sin(x) 或 x^2" value="' + chEsc(st.graph.expr || '') + '">' +
          '<button type="button" class="ch-calc-graph-go" data-calc-draw="1">绘制</button>' +
        '</div>' +
        '<canvas class="ch-calc-graph-cv"></canvas>';
    }
    chCalcSync(card);
    if (mode === 'graph') { chCalcRelayout(card); }
  }
  function chCalcSync(card) {
    var st = chCalcState(card);
    var mode = chCalcType(card);
    var ex = card.querySelector('.ch-calc-expr');
    var disp = card.querySelector('.ch-calc-display');
    var tag = card.querySelector('.ch-calc-tag');
    if (!disp) return;
    if (mode === 'standard') {
      var s = st.std;
      if (ex) ex.textContent = s.expr || '';
      if (tag) tag.textContent = '';
      disp.textContent = s.cur;
    } else if (mode === 'scientific') {
      var s2 = st.sci;
      if (ex) ex.textContent = s2.expr || '';
      if (tag) tag.textContent = '';
      disp.textContent = s2.result !== '' ? s2.result : '0';
      var db = card.querySelector('[data-ck="DEG"]');
      if (db) db.textContent = s2.deg ? 'DEG' : 'RAD';
    } else if (mode === 'programmer') {
      var s3 = st.prog;
      if (ex) ex.textContent = s3.expr || '';
      if (tag) tag.textContent = s3.base;
      disp.textContent = s3.raw + (s3.err ? ' 错误' : '');
      var bs = card.querySelectorAll('.ch-calc-key.base');
      for (var i = 0; i < bs.length; i++) bs[i].classList.toggle('active', bs[i].getAttribute('data-ck') === 'base:' + s3.base);
    }
  }
  function chCalcRelayout(card) {
    if (!card || card.dataset.type !== 'calc') return;
    if (chCalcType(card) === 'graph') chCalcDrawGraph(card);
  }
  function chCalcDrawGraph(card) {
    if (!card || card.dataset.type !== 'calc' || chCalcType(card) !== 'graph') return;
    var cv = card.querySelector('.ch-calc-graph-cv'); if (!cv) return;
    var w = cv.clientWidth, h = cv.clientHeight;
    if (w < 10 || h < 10) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    var c = cv.getContext('2d'); if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    var st = chCalcState(card);
    var expr = String(st.graph.expr || '').trim();
    var cx = w / 2, cy = h / 2;
    var sc = Math.max(12, Math.min(w, h) / 8);
    c.strokeStyle = 'rgba(127,127,127,.22)'; c.lineWidth = 1;
    for (var gx = cx % sc; gx < w; gx += sc) { c.beginPath(); c.moveTo(gx, 0); c.lineTo(gx, h); c.stroke(); }
    for (var gy = cy % sc; gy < h; gy += sc) { c.beginPath(); c.moveTo(0, gy); c.lineTo(w, gy); c.stroke(); }
    c.strokeStyle = 'rgba(127,127,127,.5)'; c.beginPath(); c.moveTo(cx, 0); c.lineTo(cx, h); c.moveTo(0, cy); c.lineTo(w, cy); c.stroke();
    if (!expr) return;
    var theme = '#3b82f6';
    try { theme = getComputedStyle(document.documentElement).getPropertyValue('--theme').trim() || theme; } catch (e) {}
    c.strokeStyle = theme; c.lineWidth = 2; c.beginPath();
    var started = false, prevY = null;
    for (var px = 0; px <= w; px++) {
      var xv = (px - cx) / sc;
      var yv;
      try { yv = chCalcEvalExpr(expr, true, 0, xv); } catch (e2) { yv = NaN; }
      if (!isFinite(yv) || Math.abs(yv) > 1e6) { started = false; prevY = null; continue; }
      var py = cy - yv * sc;
      if (!started || (prevY !== null && Math.abs(py - prevY) > h)) { c.moveTo(px, py); started = true; }
      else c.lineTo(px, py);
      prevY = py;
    }
    c.stroke();
  }
  function chCalcPress(card, k) {
    var st = chCalcState(card);
    var mode = chCalcType(card);
    if (mode === 'standard') {
      var s = st.std;
      if (/^[0-9]$/.test(k)) {
        if (s.fresh || s.err) { s.cur = k; s.fresh = false; s.err = false; }
        else s.cur = (s.cur === '0' ? k : s.cur + k).slice(0, 15);
      } else if (k === '.') {
        if (s.fresh || s.err) { s.cur = '0.'; s.fresh = false; s.err = false; }
        else if (s.cur.indexOf('.') < 0) s.cur += '.';
      } else if (k === 'C') {
        s.cur = '0'; s.acc = null; s.op = null; s.fresh = true; s.expr = ''; s.err = false;
      } else if (k === 'BS') {
        if (!s.fresh && !s.err) { s.cur = s.cur.length > 1 ? s.cur.slice(0, -1) : '0'; if (s.cur === '' || s.cur === '-') s.cur = '0'; }
      } else if (k === '±') {
        if (s.cur !== '0' && s.cur !== '错误') s.cur = s.cur.charAt(0) === '-' ? s.cur.slice(1) : '-' + s.cur;
      } else if (k === '%') {
        var vp = parseFloat(s.cur);
        if (!isFinite(vp)) return;
        var pv = (s.acc != null && s.op) ? s.acc * vp / 100 : vp / 100;
        s.cur = chCalcFmt(pv); s.fresh = true;
      } else if (k === '+' || k === '-' || k === '*' || k === '/') {
        var v = parseFloat(s.cur);
        if (s.err || !isFinite(v)) { s.cur = '0'; s.err = false; v = 0; }
        if (s.op != null && !s.fresh) { s.acc = chCalcApply(s.acc, v, s.op); s.cur = chCalcFmt(s.acc); if (s.cur === '错误') s.err = true; }
        else if (s.acc == null || !s.fresh) s.acc = v;
        s.op = k; s.fresh = true;
        s.expr = (s.acc != null ? chCalcFmt(s.acc) : '') + ' ' + chCalcSym(k);
      } else if (k === '=') {
        if (s.op != null && s.acc != null) {
          var rhs = parseFloat(s.cur);
          if (!isFinite(rhs)) rhs = 0;
          var res = chCalcApply(s.acc, rhs, s.op);
          var ex2 = chCalcFmt(s.acc) + ' ' + chCalcSym(s.op) + ' ' + chCalcFmt(rhs) + ' =';
          s.cur = chCalcFmt(res);
          s.expr = ex2; s.acc = null; s.op = null; s.fresh = true;
          s.err = s.cur === '错误';
        }
      }
      chCalcSync(card);
      return;
    }
    if (mode === 'scientific') {
      var s2 = st.sci;
      if (k === '=') {
        if (!s2.expr.trim()) return;
        try { var val = chCalcEvalExpr(s2.expr, s2.deg, s2.ans, undefined); s2.result = chCalcFmt(val); s2.ans = isFinite(val) ? val : s2.ans; }
        catch (e) { s2.result = '错误'; }
        s2.done = true; chCalcSync(card); return;
      }
      if (k === 'C') { s2.expr = ''; s2.result = ''; s2.done = false; chCalcSync(card); return; }
      if (k === 'DEG') { s2.deg = !s2.deg; chCalcSync(card); return; }
      if (k === 'BS') {
        if (s2.done) { s2.expr = ''; s2.result = ''; s2.done = false; }
        else { var m = /(sin\(|cos\(|tan\(|asin\(|acos\(|atan\(|sqrt\(|ln\(|log\(|abs\()$/.exec(s2.expr); if (m) s2.expr = s2.expr.slice(0, -m[0].length); else s2.expr = s2.expr.slice(0, -1); }
        chCalcSync(card); return;
      }
      if (s2.done) { s2.expr = ''; s2.result = ''; s2.done = false; }
      s2.expr += k;
      chCalcSync(card);
      return;
    }
    if (mode === 'programmer') {
      var s3 = st.prog;
      function baseNum(b) { return b === 'HEX' ? 16 : (b === 'OCT' ? 8 : (b === 'BIN' ? 2 : 10)); }
      function parseRaw(raw, b) { var n = parseInt(String(raw).replace(/^-/, ''), baseNum(b)); if (isNaN(n)) n = 0; return String(raw).charAt(0) === '-' ? -n : n; }
      function fmtVal(n, b) {
        if (!isFinite(n)) return '错误';
        var neg = n < 0; var x = Math.trunc(Math.abs(n));
        var str = x.toString(baseNum(b)).toUpperCase();
        return (neg ? '-' : '') + str;
      }
      if (k.indexOf('base:') === 0) {
        var nb = k.slice(5);
        if (['HEX', 'DEC', 'BIN', 'OCT'].indexOf(nb) < 0) return;
        var v3 = parseRaw(s3.raw, s3.base);
        if (!s3.err) s3.raw = fmtVal(v3, nb);
        s3.base = nb; s3.err = false;
        if (s3.acc != null) s3.expr = fmtVal(s3.acc, nb) + ' ' + chCalcSym(s3.op);
        chCalcSync(card); return;
      }
      function applyProg(a, b, op) {
        if (op === '+') return a + b;
        if (op === '-') return a - b;
        if (op === '*') return a * b;
        if (op === '/') return b === 0 ? NaN : Math.trunc(a / b);
        if (op === '&') return a & b;
        if (op === '|') return a | b;
        if (op === '^') return a ^ b;
        if (op === '<<') return a << b;
        if (op === '>>') return a >> b;
        if (op === '%') return a % b;
        return NaN;
      }
      var bnum = baseNum(s3.base);
      if (/^[0-9A-F]$/.test(k)) {
        var dv = parseInt(k, 16);
        if (dv >= bnum) { chCalcSync(card); return; }
        if (s3.fresh || s3.err) { s3.raw = k; s3.fresh = false; s3.err = false; }
        else s3.raw = (s3.raw === '0' ? k : s3.raw + k);
        if (s3.raw.length > 32) s3.raw = s3.raw.slice(-32);
        chCalcSync(card); return;
      }
      if (k === 'CLR') { s3.raw = '0'; s3.acc = null; s3.op = null; s3.fresh = true; s3.expr = ''; s3.err = false; chCalcSync(card); return; }
      if (k === 'BS') {
        if (!s3.fresh && !s3.err) { s3.raw = s3.raw.length > 1 ? s3.raw.slice(0, -1) : '0'; if (s3.raw === '' || s3.raw === '-') s3.raw = '0'; }
        chCalcSync(card); return;
      }
      if (k === '~') { if (!s3.err) { var cv3 = parseRaw(s3.raw, s3.base); s3.raw = fmtVal(~cv3, s3.base); s3.fresh = true; } chCalcSync(card); return; }
      if (['+', '-', '*', '/', '&', '|', '^', '<<', '>>', '%'].indexOf(k) >= 0) {
        var cv = parseRaw(s3.raw, s3.base);
        if (s3.err || !isFinite(cv)) { cv = 0; s3.err = false; }
        if (s3.op != null && !s3.fresh) { s3.acc = applyProg(s3.acc, cv, s3.op); if (!isFinite(s3.acc)) { s3.err = true; s3.acc = 0; } s3.raw = fmtVal(s3.acc, s3.base); }
        else if (s3.acc == null || !s3.fresh) s3.acc = cv;
        s3.op = k; s3.fresh = true;
        s3.expr = fmtVal(s3.acc, s3.base) + ' ' + k;
        chCalcSync(card); return;
      }
      if (k === '=') {
        if (s3.op != null && s3.acc != null) {
          var rv = parseRaw(s3.raw, s3.base);
          var res2 = applyProg(s3.acc, rv, s3.op);
          var ex3 = fmtVal(s3.acc, s3.base) + ' ' + s3.op + ' ' + fmtVal(rv, s3.base) + ' =';
          if (!isFinite(res2)) { s3.err = true; s3.raw = '错误'; }
          else s3.raw = fmtVal(res2, s3.base);
          s3.expr = ex3; s3.acc = null; s3.op = null; s3.fresh = true;
        }
        chCalcSync(card); return;
      }
    }
  }

  // ========== 快捷小工具卡片 ==========
  var CH_QTOOLS_LAYOUTS = { '1x1': '1 × 1（单个）', '1x4': '1 列 × 4 行', '4x1': '4 列 × 1 行', '2x2': '2 列 × 2 行' };
  var CH_QTOOLS = {
    screenshot: { name: '捕获截图', icon: 'fa-camera', desc: '直接触发自定义截图（不跳转页面）', direct: 'screenshot' },
    remote: { name: '远程协助', icon: 'fa-tower-broadcast', desc: '打开远程协助', fn: 'openRemoteAssist' },
    record: { name: '录制工具', icon: 'fa-video', desc: '打开录制工具', fn: 'openRecordTool' },
    imageedit: { name: '图片编辑', icon: 'fa-pen-ruler', desc: '选择图片并打开图片编辑', direct: 'imageedit' },
    notify: { name: '发送系统通知', icon: 'fa-bell', desc: '发送系统通知', fn: 'openNotifyTool' },
    convert: { name: '格式转化', icon: 'fa-right-left', desc: '音视频/文档格式转换', fn: 'openFormatConvert' },
    soundlab: { name: '音效合成器', icon: 'fa-wave-square', desc: '音效合成器 Sound Lab', fn: 'openSoundLab' },
    music: { name: '音乐合成器', icon: 'fa-music', desc: '多轨音乐合成器', fn: 'openMusicSynth' },
    calc: { name: '计算器', icon: 'fa-calculator', desc: '专业计算器', fn: 'openProCalculator' },
    blocks: { name: '窗口控制工具', icon: 'fa-window-restore', desc: '窗口控制工具（Beta）', fn: 'openBlocksLab' },
    devices: { name: '查看其他设备状态', icon: 'fa-network-wired', desc: '查看其他设备状态', fn: 'openDevicesStatus' },
    survey: { name: '收集表管理', icon: 'fa-clipboard-list', desc: '收集表管理', fn: 'openSurveyAdmin' },
    userlist: { name: '用户列表', icon: 'fa-users', desc: '用户列表', fn: 'openUserList' }
  };
  var CH_QTOOLS_ORDER = ['screenshot', 'remote', 'record', 'imageedit', 'notify', 'convert', 'soundlab', 'music', 'calc', 'blocks', 'devices', 'survey', 'userlist'];
  function chQtoolsLayout(card) {
    var saved = chGridCards[card.dataset.cardId] || {};
    var l = saved.qtLayout;
    return (l === '1x4' || l === '4x1' || l === '2x2') ? l : '1x1';
  }
  function chQtoolGo(fnName) {
    var cur = 'custom-home';
    try {
      var act = document.querySelector('.page.active');
      if (act && act.id && act.id.indexOf('page-') === 0) cur = act.id.slice(5);
    } catch (e0) {}
    try { if (typeof window.switchPage === 'function') window.switchPage('widgets'); } catch (e) {}
    try { window.__toolReturnPage = cur; } catch (e1) {}
    setTimeout(function () {
      try { var fn = window[fnName]; if (typeof fn === 'function') fn(); } catch (e2) {}
    }, 0);
  }
  function chQtoolRun(id) {
    var def = CH_QTOOLS[id];
    if (!def) return;
    var apiObj = window.electronAPI || API || {};
    if (def.direct === 'screenshot') {
      try { if (apiObj.screenshotStart) { apiObj.screenshotStart(); return; } } catch (e) {}
      chQtoolGo('openScreenshotTool'); return;
    }
    if (def.direct === 'imageedit') {
      try { if (apiObj.imageEditorPickImage) { apiObj.imageEditorPickImage(); return; } } catch (e2) {}
      chQtoolGo('openScreenshotTool'); return;
    }
    if (def.fn) chQtoolGo(def.fn);
  }
  function chAddQtoolsCard() {
    var grid = root(); if (!grid) return;
    var cid = 'qtools-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeQtoolsCard(cid, true);
    chHidePc(); chRenderPcPos(document.getElementById('ch-add-btn'));
    toast('已添加 快捷小工具 卡片', '已添加卡片', 'success');
  }
  function chMakeQtoolsCard(cid, silent) {
    var grid = root(); if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var card = document.createElement('div');
    card.className = 'ch-grid-card ch-qtools-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'qtools';
    var saved = chGridCards[cid] || {};
    if (!Array.isArray(saved.tools)) saved.tools = [];
    while (saved.tools.length < 4) saved.tools.push(null);
    if (saved.qtLayout !== '1x4' && saved.qtLayout !== '4x1' && saved.qtLayout !== '2x2') saved.qtLayout = '1x1';
    var rc = chPlaceRect(saved, 2, 2, 2, 2, 32, 20);
    saved.c = rc.col; saved.r = rc.row; saved.w = rc.w; saved.h = rc.h;
    chGridCards[cid] = saved;
    chGridSave();
    card.dataset.dw = '2'; card.dataset.dh = '2';
    card.style.gridColumn = rc.col + ' / span ' + rc.w;
    card.style.gridRow = rc.row + ' / span ' + rc.h;
    card.style.setProperty('--ch-work-zoom', saved.zoom !== undefined ? saved.zoom : 1);
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-toolbox"></i> 快捷小工具<button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-quik-grid ch-qtool-grid"></div>' +
      '<i class="ch-resize-handle"></i>';
    grid.appendChild(card);
    chRenderQtoolsBody(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加 快捷小工具 卡片', '已添加卡片', 'success');
  }
  function chRenderQtoolsBody(card) {
    if (!card || card.dataset.type !== 'qtools') return;
    var cid = card.dataset.cardId || '';
    var saved = chGridCards[cid] || {};
    var tools = Array.isArray(saved.tools) ? saved.tools.slice() : [];
    while (tools.length < 4) tools.push(null);
    saved.tools = tools;
    chGridCards[cid] = saved;
    var gridEl = card.querySelector('.ch-qtool-grid');
    if (!gridEl) return;
    var layout = chQtoolsLayout(card);
    var n = layout === '1x1' ? 1 : 4;
    var cols = layout === '4x1' ? 4 : (layout === '2x2' ? 2 : 1);
    var rows = layout === '1x4' ? 4 : (layout === '2x2' ? 2 : 1);
    gridEl.setAttribute('data-layout', layout);
    gridEl.setAttribute('data-count', String(n));
    gridEl.style.gridTemplateColumns = 'repeat(' + cols + ', minmax(0, 1fr))';
    gridEl.style.gridTemplateRows = 'repeat(' + rows + ', minmax(0, 1fr))';
    var html = '';
    for (var i = 0; i < n; i++) {
      var it = tools[i];
      if (it && it.id) {
        var def = CH_QTOOLS[it.id];
        var nm = def ? def.name : (it.name || it.id);
        var ic = def ? def.icon : (it.icon || 'fa-toolbox');
        html += '<div class="ch-quik-slot has ch-qtool-slot" data-i="' + i + '" title="' + chEsc(nm) + '（点击打开）">' +
          '<span class="ch-quik-ico"><i class="fa-solid ' + ic + '"></i></span>' +
          '<span class="ch-quik-name">' + chEsc(nm) + '</span>' +
          '<div class="ch-quik-hover"><span class="ch-quik-launch-btn"><i class="fa-solid fa-arrow-up-right-from-square"></i>打开</span></div>' +
          '<button type="button" class="ch-quik-x" title="移除"><i class="fa-solid fa-xmark"></i></button></div>';
      } else {
        html += '<div class="ch-quik-slot ch-qtool-slot" data-i="' + i + '" title="选择工具"><i class="fa-solid fa-plus"></i><span>选择工具</span></div>';
      }
    }
    gridEl.innerHTML = html;
  }
  function chQtoolsOpenPicker(card, idx) {
    var mask = document.createElement('div');
    mask.className = 'ch-quik-mask';
    var wrap = document.createElement('div');
    wrap.className = 'ch-quik-picker ch-qtool-picker';
    document.body.appendChild(mask);
    document.body.appendChild(wrap);
    var header = document.createElement('div');
    header.className = 'ch-quik-picker-head';
    header.innerHTML = '<span><i class="fa-solid fa-toolbox"></i> 选择工具</span><button type="button" class="ch-quik-picker-close"><i class="fa-solid fa-xmark"></i></button>';
    wrap.appendChild(header);
    var body = document.createElement('div');
    body.className = 'ch-quik-picker-body';
    var picked = null;
    var cells = [];
    var updatePick = function () {
      for (var ci = 0; ci < cells.length; ci++) cells[ci].classList.toggle('selected', cells[ci] === picked);
      var okBtn0 = wrap.querySelector('.ch-quik-confirm');
      if (okBtn0) okBtn0.disabled = !picked;
    };
    for (var i = 0; i < CH_QTOOLS_ORDER.length; i++) (function (tid) {
      var def = CH_QTOOLS[tid];
      var d = document.createElement('div');
      d.className = 'ch-quik-pick-app';
      d.title = def.desc || def.name;
      d.innerHTML = '<span class="ch-quik-ico"><i class="fa-solid ' + def.icon + '"></i></span><span class="ch-quik-name">' + def.name + '</span>';
      d.addEventListener('click', function () { picked = (picked === d) ? null : d; updatePick(); });
      cells.push(d);
      body.appendChild(d);
    })(CH_QTOOLS_ORDER[i]);
    wrap.appendChild(body);
    var foot = document.createElement('div');
    foot.className = 'ch-quik-picker-foot';
    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'ch-quik-cancel';
    cancelBtn.textContent = '取消';
    cancelBtn.addEventListener('click', function () { chQuikClosePicker(wrap, mask); });
    foot.appendChild(cancelBtn);
    var okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'ch-quik-confirm';
    okBtn.disabled = true;
    okBtn.textContent = '确定选择';
    okBtn.addEventListener('click', function () {
      if (!picked) return;
      var di = cells.indexOf(picked);
      if (di < 0) return;
      var tid = CH_QTOOLS_ORDER[di];
      var def = CH_QTOOLS[tid];
      var saved = chGridCards[card.dataset.cardId] || {};
      var arr = Array.isArray(saved.tools) ? saved.tools.slice() : [];
      while (arr.length < 4) arr.push(null);
      arr[idx] = { id: tid, name: def.name };
      saved.tools = arr;
      chGridCards[card.dataset.cardId] = saved;
      chGridSave();
      chQuikClosePicker(wrap, mask);
      chRenderQtoolsBody(card);
    });
    foot.appendChild(okBtn);
    wrap.appendChild(foot);
    var close = wrap.querySelector('.ch-quik-picker-close');
    if (close) close.addEventListener('click', function () { chQuikClosePicker(wrap, mask); });
    mask.addEventListener('click', function () { chQuikClosePicker(wrap, mask); });
  }

  // ========== 服务管理卡片 ==========
  function chAddSvcCard() {
    var grid = root();
    if (!grid) return;
    var cid = 'svc-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeSvcCard(cid, true);
    chHidePc();
    chRenderPcPos(document.getElementById('ch-add-btn'));
    toast('已添加 服务管理 卡片', '已添加卡片', 'success');
  }
  function chMakeSvcCard(cid, silent) {
    var grid = root();
    if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var card = document.createElement('div');
    card.className = 'ch-grid-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'svc';
    card.dataset.gid = 'svc';
    card.dataset.dw = '3';
    card.dataset.dh = '3';
    var saved = chGridCards[cid] || {};
    if (!saved.svcs) saved.svcs = [];
    var rc = chPlaceRect(saved, 3, 3, 3, 3, 32, 20);
    var col = rc.col, row = rc.row, w = rc.w, h = rc.h;
    saved.c = col; saved.r = row; saved.w = w; saved.h = h;
    chGridCards[cid] = saved;
    chGridSave();
    card.style.gridColumn = col + ' / span ' + w;
    card.style.gridRow = row + ' / span ' + h;
    card.style.setProperty('--ch-work-zoom', saved.zoom !== undefined ? saved.zoom : 1);
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-server"></i> 服务管理<button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-svc-body"></div>' +
      '<i class="ch-resize-handle"></i>';
    grid.appendChild(card);
    chRenderSvcBody(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加 服务管理 卡片', '已添加卡片', 'success');
  }
  function chSvcLoad(cid) {
    try {
      var s = chGridCards[cid] || {};
      return Array.isArray(s.svcs) ? s.svcs : [];
    } catch (e) { return []; }
  }
  function chSvcSave(cid, svcs) {
    var s = chGridCards[cid] || {};
    s.svcs = svcs || [];
    chGridCards[cid] = s;
    chGridSave();
  }
  function chSvcName(p) {
    var s = String(p || '');
    var i = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'));
    return i >= 0 ? s.slice(i + 1) : s;
  }
  function chSvcCheckPort(port, host) {
    var api2 = window.electronAPI || API;
    if (!api2 || !api2.portCheck) return Promise.resolve(false);
    return api2.portCheck(parseInt(port, 10), (host || '').trim() || '127.0.0.1').then(function (r) { return !!r; }).catch(function () { return false; });
  }
  function chSvcRefresh(card) {
    if (!card || card.dataset.type !== 'svc') return;
    var cid = card.dataset.cardId || '';
    var svcs = chSvcLoad(cid);
    var items = card.querySelectorAll('.ch-svc-item');
    for (var i = 0; i < items.length; i++) (function (item) {
      var idx = parseInt(item.getAttribute('data-idx'), 10);
      var sv = svcs[idx];
      if (!sv) return;
      var dot = item.querySelector('.ch-svc-dot');
      var st = item.querySelector('.ch-svc-state');
      chSvcCheckPort(sv.port, sv.host).then(function (on) {
        if (!item.parentNode) return;
        if (dot) dot.className = 'ch-svc-dot ' + (on ? 'on' : 'off');
        if (st) { st.textContent = on ? '在线' : '离线'; st.className = 'ch-svc-state ' + (on ? 'on' : 'off'); }
        var btn = item.querySelector('.ch-svc-toggle');
        if (btn) btn.dataset.on = on ? '1' : '0';
      });
    })(items[i]);
  }
  function chSvcStart(card, idx, admin) {
    var cid = card.dataset.cardId || '';
    var svcs = chSvcLoad(cid);
    var sv = svcs[idx];
    if (!sv) return;
    var curAdmin = !!admin;
    if (!!sv.admin !== curAdmin) { sv.admin = curAdmin; chSvcSave(cid, svcs); }
    var api2 = window.electronAPI || API;
    if (sv.script && api2 && api2.gamesLaunch) {
      var sc = String(sv.script).trim();
      var isFile = /^[a-zA-Z]:[\\\/]/.test(sc) || /[\\\/]/.test(sc) || (!/\s/.test(sc) && /\.\w{1,5}$/i.test(sc));
      api2.gamesLaunch(isFile ? { path: sc, args: [], useTerminal: !admin, runAsAdmin: !!admin } : { cmd: sc, useTerminal: !admin, runAsAdmin: !!admin }).then(function (r) {
        toast('提示', (r && r.ok) ? '已启动 ' + chSvcName(sv.script) : '启动失败: ' + ((r && r.msg) || '未知错误'), (r && r.ok) ? 'success' : 'error', 2500, false);
      }).catch(function () {
        toast('提示', '启动失败，请检查脚本路径', 'error', 2500, false);
      });
    } else if (sv.script) {
      toast('提示', '未提供启动能力，请直接手动启动服务', 'info', 2500, false);
    } else {
      toast('提示', '该服务未配置启动脚本，仅做端口检测', 'info', 2500, false);
    }
    setTimeout(function () { chSvcRefresh(card); }, 1200);
    if (card.__svcTimer) clearInterval(card.__svcTimer);
    card.__svcTimer = setInterval(function () { chSvcRefresh(card); }, 3000);
  }
  function chSvcStop(card, idx, adminTry) {
    var cid = card.dataset.cardId || '';
    var svcs = chSvcLoad(cid);
    var sv = svcs[idx];
    if (!sv) return;
    var api2 = window.electronAPI || API;
    if (sv.host && String(sv.host).trim()) {
      toast('提示', '外部服务器请自行停止服务', 'info', 2000, false);
      chSvcRefresh(card);
      return;
    }
    if (!api2 || !api2.portKill) { toast('提示', '当前环境不支持停止服务', 'error', 2000, false); return; }
    if (adminTry) toast('提示', '普通停止失败，正在请求管理员权限停止...', 'info', 2000, false);
    api2.portKill(parseInt(sv.port, 10), !!adminTry).then(function (r) {
      if (r && r.ok) {
        toast('提示', '已停止端口 ' + sv.port + ' 的进程', 'success', 2500, false);
        setTimeout(function () { chSvcRefresh(card); }, 800);
      } else if (!adminTry) {
        chSvcStop(card, idx, true);
      } else {
        toast('提示', '停止失败: ' + ((r && r.msg) || '未知错误'), 'error', 2500, false);
        chSvcRefresh(card);
      }
    }).catch(function () {
      if (!adminTry) { chSvcStop(card, idx, true); }
      else { toast('提示', '停止失败，可能进程已退出', 'error', 2500, false); }
    });
  }
  function chSvcRestart(card, idx) {
    var cid = card.dataset.cardId || '';
    var svcs = chSvcLoad(cid);
    var sv = svcs[idx];
    if (!sv) return;
    var api2 = window.electronAPI || API;
    if (sv.host && String(sv.host).trim()) { toast('提示', '外部服务器请自行停止服务', 'info', 2000, false); chSvcRefresh(card); return; }
    if (!api2 || !api2.serviceRestart) { toast('提示', '当前环境不支持管理员重启', 'info', 2000, false); return; }
    if (!sv.script) { toast('提示', '该服务未配置启动脚本，仅做端口检测', 'info', 2500, false); return; }
    var sc = String(sv.script).trim();
    var isFile = /^[a-zA-Z]:[\\\/]/.test(sc) || /[\\\/]/.test(sc) || (!/\s/.test(sc) && /\.\w{1,5}$/i.test(sc));
    var cfg = { port: parseInt(sv.port, 10), admin: !!sv.admin };
    if (isFile) { cfg.path = sc; cfg.args = []; } else { cfg.cmd = sc; }
    toast('提示', cfg.admin ? '正在请求管理员权限重启...' : '正在重启...', 'info', 2000, false);
    api2.serviceRestart(cfg).then(function (r) {
      toast('提示', (r && r.ok) ? '服务已重启 ' + chSvcName(sv.script) : '重启失败: ' + ((r && r.msg) || '未知错误'), (r && r.ok) ? 'success' : 'error', 2500, false);
      setTimeout(function () { chSvcRefresh(card); }, 1500);
    }).catch(function () {
      toast('提示', '重启失败，请检查脚本路径', 'error', 2500, false);
    });
    if (card.__svcTimer) clearInterval(card.__svcTimer);
    card.__svcTimer = setInterval(function () { chSvcRefresh(card); }, 3000);
  }
  function chSvcEditDlg(card, idx) {
    var edit = (idx !== undefined && idx !== null && idx >= 0);
    var ov = document.createElement('div');
    ov.className = 'modal-overlay';
    var dlg = document.createElement('div');
    dlg.className = 'modal modal-narrow ch-svc-dlg';
    var cid = card.dataset.cardId || '';
    var svcs = chSvcLoad(cid);
    var cur = edit ? (svcs[idx] || null) : null;
    dlg.innerHTML =
      '<h3><i class="fa-solid fa-server"></i> ' + (edit ? '编辑服务' : '添加服务') + '</h3>' +
      '<div class="ch-config-body">' +
        '<div class="ch-config-row"><span>服务名字</span><input type="text" class="ch-svc-name" placeholder="选填，如 Minecraft服务器"></div>' +
        '<div class="ch-config-row"><span>外部服务器</span><label class="switch"><input type="checkbox" class="ch-svc-exthost"><span class="slider"></span></label></div>' +
        '<div class="ch-config-row ch-svc-hostrow" style="display:none"><span>服务器IP</span><input type="text" class="ch-svc-host" placeholder="如 192.168.1.100"></div>' +
        '<div class="ch-config-row"><span>服务端口</span><input type="number" min="1" max="65535" class="ch-svc-port" placeholder="必填，如 8080"></div>' +
        '<div class="ch-config-row"><span>启动脚本</span><div class="ch-svc-script-wrap"><div class="ch-svc-script-input"><input type="text" class="ch-svc-script" placeholder="输入脚本或打开脚本"><button type="button" class="ch-svc-script-clr" title="清空脚本"><i class="fa-solid fa-xmark"></i></button></div><button type="button" class="ch-svc-script-open" title="打开文件"><i class="fa-solid fa-folder-open"></i></button></div></div>' +
      '</div>' +
      '<div class="modal-actions">' + (edit ? '<button type="button" class="btn btn-danger" id="ch-svc-del">删除服务</button>' : '') + '<button type="button" class="btn btn-outline" id="ch-svc-cancel">取消</button><button type="button" class="btn btn-primary" id="ch-svc-ok">确定</button></div>';
    ov.appendChild(dlg);
    document.body.appendChild(ov);
    ov.classList.add('show');
    var nameInp = dlg.querySelector('.ch-svc-name');
    var portInp = dlg.querySelector('.ch-svc-port');
    var scrInp = dlg.querySelector('.ch-svc-script');
    var openBtn = dlg.querySelector('.ch-svc-script-open');
    var clrBtn = dlg.querySelector('.ch-svc-script-clr');
    var extSw = dlg.querySelector('.ch-svc-exthost');
    var hostInp = dlg.querySelector('.ch-svc-host');
    var hostRow = dlg.querySelector('.ch-svc-hostrow');
    var api2 = window.electronAPI || API;
    if (cur) {
      nameInp.value = cur.name || '';
      portInp.value = cur.port || '';
      scrInp.value = cur.script || '';
      if (cur.host && String(cur.host).trim()) {
        extSw.checked = true;
        hostInp.value = cur.host;
        hostRow.style.display = 'flex';
      }
    }
    var closeDlg = function () {
      ov.classList.remove('show');
      setTimeout(function () { if (ov.parentNode) ov.parentNode.removeChild(ov); }, 180);
    };
    extSw.addEventListener('change', function () {
      hostRow.style.display = extSw.checked ? 'flex' : 'none';
      if (!extSw.checked) hostInp.value = '';
    });
    scrInp.addEventListener('input', function () {
      openBtn.classList.toggle('off', !!scrInp.value.trim());
    });
    openBtn.addEventListener('click', function () {
      if (scrInp.value.trim()) {
        toast('请先清除输入框的命令 以打开脚本', '服务管理', 'warning');
        return;
      }
      var pick = (api2 && api2.gamesPickScript) ? api2.gamesPickScript() : null;
      if (!pick) return;
      pick.then(function (p) { if (p) { scrInp.value = p; scrInp.readOnly = true; } }).catch(function () {});
    });
    clrBtn.addEventListener('click', function () { scrInp.value = ''; scrInp.readOnly = false; });
    dlg.querySelector('#ch-svc-cancel').addEventListener('click', closeDlg);
    var delBtn = dlg.querySelector('#ch-svc-del');
    if (delBtn) delBtn.addEventListener('click', function () {
      svcs.splice(idx, 1);
      chSvcSave(cid, svcs);
      closeDlg();
      chRenderSvcBody(card);
    });
    dlg.querySelector('#ch-svc-ok').addEventListener('click', function () {
      var port = String(portInp.value || '').trim();
      if (!port || !/^\d{1,5}$/.test(port) || parseInt(port, 10) > 65535) {
        toast('提示', '请输入有效的端口号（1-65535）', 'error', 2000, false);
        portInp.focus();
        return;
      }
      var host = '';
      if (extSw.checked) {
        host = String(hostInp.value || '').trim();
        if (!host) { toast('提示', '请填写外部服务器 IP', 'error', 2000, false); hostInp.focus(); return; }
      }
      for (var i = 0; i < svcs.length; i++) {
        if (edit && i === idx) continue;
        if (String(svcs[i].port) === port) { toast('提示', '该端口已添加', 'error', 2000, false); return; }
      }
      var rec = { name: String(nameInp.value || '').trim(), port: port, script: String(scrInp.value || '').trim(), host: host };
      if (edit) { svcs[idx] = rec; } else { svcs.push(rec); }
      chSvcSave(cid, svcs);
      closeDlg();
      chRenderSvcBody(card);
    });
    portInp.focus();
  }
  function chSvcAddDlg(card) { chSvcEditDlg(card); }
  function chRenderSvcBody(card) {
    if (!card) return;
    var cid = card.dataset.cardId || '';
    var svcs = chSvcLoad(cid);
    var body = card.querySelector('.ch-svc-body');
    if (!body) return;
    var html = '<div class="ch-svc-list">';
    if (!svcs.length) {
      html += '<div class="ch-svc-empty">暂无服务，点击下方按钮添加</div>';
    } else {
      for (var i = 0; i < svcs.length; i++) (function (si, sv) {
        var addr = (sv.host && String(sv.host).trim()) ? String(sv.host).trim() + ':' + sv.port : 'localhost:' + sv.port;
        var svcName = (sv.name && String(sv.name).trim()) ? String(sv.name).trim() : addr;
        html += '<div class="ch-svc-item" data-idx="' + si + '" draggable="true">' +
          '<span class="ch-svc-dot off"></span>' +
          '<span class="ch-svc-info">' +
            '<span class="ch-svc-name">' + chEsc(svcName) + '</span>' +
          '</span>' +
          '<span class="ch-svc-state off">离线</span>' +
          '<button type="button" class="ch-svc-edit" title="编辑"><i class="fa-solid fa-pen"></i></button>' +
          '<button type="button" class="ch-svc-stop" title="停止"><i class="fa-solid fa-stop"></i></button>' +
          '<button type="button" class="ch-svc-restart" title="重启"><i class="fa-solid fa-rotate-right"></i></button>' +
          '<button type="button" class="ch-svc-admin" title="管理员权限启动"><i class="fa-solid fa-user-shield"></i></button>' +
          '<button type="button" class="ch-svc-toggle" title="启动"><i class="fa-solid fa-play"></i></button>' +
          '</div>';
      })(i, svcs[i]);
    }
    html += '</div>';
    html += '<button type="button" class="ch-svc-add"><i class="fa-solid fa-plus"></i> 添加服务</button>';
    body.innerHTML = html;
    var items = body.querySelectorAll('.ch-svc-item');
    for (var k = 0; k < items.length; k++) (function (el2) {
      el2.addEventListener('dragstart', function (e) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', el2.dataset.idx);
        el2.classList.add('dragging');
      });
      el2.addEventListener('dragend', function () { el2.classList.remove('dragging'); });
      el2.addEventListener('dragover', function (e) { e.preventDefault(); });
      el2.addEventListener('drop', function (e) {
        e.preventDefault();
        var fr = parseInt(e.dataTransfer.getData('text/plain'), 10);
        var to = parseInt(el2.dataset.idx, 10);
        if (isNaN(fr) || isNaN(to) || fr === to) return;
        var list = chSvcLoad(cid).slice();
        var tmp = list[fr]; list[fr] = list[to]; list[to] = tmp;
        chSvcSave(cid, list);
        chRenderSvcBody(card);
      });
    })(items[k]);
    chSvcRefresh(card);
  }
  function chQuikOpenPicker(card, idx) {
    var apps = chQuickLoadApps();
    var mask = document.createElement('div');
    mask.className = 'ch-quik-mask';
    var wrap = document.createElement('div');
    wrap.className = 'ch-quik-picker';
    document.body.appendChild(mask);
    document.body.appendChild(wrap);
    var header = document.createElement('div');
    header.className = 'ch-quik-picker-head';
    header.innerHTML = '<span><i class="fa-solid fa-bolt"></i> 选择外部应用</span><button type="button" class="ch-quik-picker-close"><i class="fa-solid fa-xmark"></i></button>';
    wrap.appendChild(header);
    var body = document.createElement('div');
    body.className = 'ch-quik-picker-body';
    var picked = null;
    var cells = [];
    var iconData = {};
    var updatePick = function () {
      for (var ci = 0; ci < cells.length; ci++) cells[ci].classList.toggle('selected', cells[ci] === picked);
      var okBtn = wrap.querySelector('.ch-quik-confirm');
      if (okBtn) okBtn.disabled = !picked;
    };
    if (!apps.length) {
      body.innerHTML = '<div class="ch-quik-empty">还没有外部应用<br>请先在"游戏"选项卡中添加应用</div>';
    } else {
      for (var i = 0; i < apps.length; i++) (function (ai) {
        var it = apps[ai];
        var name = String(it.name || it.path || '未命名');
        var d = document.createElement('div');
        d.className = 'ch-quik-pick-app';
        var cIco = document.createElement('span');
        cIco.className = 'ch-quik-ico';
        var cached = (it.config && it.config.icon) || '';
        var fb = (it.type || 'exe') === 'url' ? 'fa-globe' : ((it.type || 'exe') === 'cmd' ? 'fa-terminal' : 'fa-window-restore');
        var folderIco = !!(it.folder || cached === '__folder__');
        if (folderIco) cIco.innerHTML = '<i class="fa-solid fa-folder"></i>';
        else if (cached) cIco.innerHTML = '<img src="' + cached + '" alt="">';
        else cIco.innerHTML = '<i class="fa-solid ' + fb + '"></i>';
        if (!folderIco && !cached && it.path && window.electronAPI && electronAPI.gamesGetIcon) {
          (function (p) {
            electronAPI.gamesGetIcon(p).then(function (dataUrl) {
              if (!dataUrl) return;
              if (dataUrl === '__folder__') {
                if (cIco.parentNode) cIco.innerHTML = '<i class="fa-solid fa-folder"></i>';
                return;
              }
              iconData[p] = dataUrl;
              if (cIco.parentNode) cIco.innerHTML = '<img src="' + dataUrl + '" alt="">';
            }).catch(function () {});
          })(it.path);
        }
        var cName = document.createElement('span');
        cName.className = 'ch-quik-name';
        cName.textContent = name;
        d.appendChild(cIco);
        d.appendChild(cName);
        d.addEventListener('click', function () {
          picked = (picked === d) ? null : d;
          updatePick();
        });
        cells.push(d);
        body.appendChild(d);
      })(i);
    }
    wrap.appendChild(body);
    var foot = document.createElement('div');
    foot.className = 'ch-quik-picker-foot';
    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'ch-quik-cancel';
    cancelBtn.textContent = '取消';
    cancelBtn.addEventListener('click', function () { chQuikClosePicker(wrap, mask); });
    foot.appendChild(cancelBtn);
    var okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'ch-quik-confirm';
    okBtn.disabled = true;
    okBtn.textContent = '确定选择';
    okBtn.addEventListener('click', function () {
      if (!picked) return;
      var dataIdx = cells.indexOf(picked);
      if (dataIdx < 0) return;
      var it = apps[dataIdx];
      var saved = chGridCards[card.dataset.cardId] || {};
      var arr = (saved.apps || []).slice();
      var qn = chQuikCount(card);
      while (arr.length < qn) arr.push(null);
      var cfg = it.config || {};
      var store = { name: it.name || it.path || '未命名', path: it.path, type: it.type || 'exe' };
      if (it.folder) store.folder = true;
      var effIcon = cfg.icon || iconData[it.path];
      if (effIcon && effIcon !== '__folder__') store.config = { icon: effIcon };
      if (cfg.scriptPath || cfg.scriptCmd || cfg.useTerminal || cfg.runAsAdmin) {
        if (!store.config) store.config = {};
        store.config.scriptPath = cfg.scriptPath; store.config.scriptCmd = cfg.scriptCmd;
        store.config.useTerminal = cfg.useTerminal; store.config.runAsAdmin = cfg.runAsAdmin;
      }
      arr[idx] = store;
      saved.apps = arr;
      chGridCards[card.dataset.cardId] = saved;
      chGridSave();
      chQuikClosePicker(wrap, mask);
      chRenderQuikBody(card);
    });
    foot.appendChild(okBtn);
    wrap.appendChild(foot);
    var close = wrap.querySelector('.ch-quik-picker-close');
    var cancel = wrap.querySelector('.ch-quik-cancel');
    if (close) close.addEventListener('click', function () { chQuikClosePicker(wrap, mask); });
    if (cancel) cancel.addEventListener('click', function () { chQuikClosePicker(wrap, mask); });
    mask.addEventListener('click', function () { chQuikClosePicker(wrap, mask); });
  }
  var chCmdState = {};
  function chAddCmdCard(silent, shellType) {
    var grid = root();
    if (!grid) return;
    var cid = 'cmd-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeCmdCard(cid, silent, shellType);
  }
  function chMakeCmdCard(cid, silent, shellType) {
    var grid = root();
    if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var card = document.createElement('div');
    card.className = 'ch-grid-card ch-cmd-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'cmd';
    card.dataset.dw = '8';
    card.dataset.dh = '4';
    var saved = chGridCards[cid] || {};
    if (!saved.shell) saved.shell = shellType || 'cmd';
    var rc = chPlaceRect(saved, 8, 4, 3, 3, 32, 16);
    saved.c = rc.col; saved.r = rc.row; saved.w = rc.w; saved.h = rc.h;
    chGridCards[cid] = saved;
    chGridSave();
    card.dataset.shell = saved.shell;
    card.style.gridColumn = rc.col + ' / span ' + rc.w;
    card.style.gridRow = rc.row + ' / span ' + rc.h;
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-terminal"></i> <span class="ch-cmd-title">' + (saved.name || '命令行') + '</span><button type="button" class="ch-cmd-rename" title="重命名"><i class="fa-solid fa-pen"></i></button><button type="button" class="ch-cmd-reset" title="强制中断并重启"><i class="fa-solid fa-arrows-rotate"></i></button><button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-cmd-body"><div class="ch-cmd-term"></div></div>' +
      '<i class="ch-resize-handle"></i>';
    grid.appendChild(card);
    card.style.setProperty('--ch-work-zoom', saved.zoom !== undefined ? saved.zoom : 1);
    chRenderCmdBody(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加命令行卡片', '已添加卡片', 'success');
  }
  function chRenameCmdTitle(card) {
    var cid = card.dataset.cardId;
    var saved = chGridCards[cid] || {};
    if (!window.showPrompt) { toast('提示', '当前环境不支持重命名', 'warning', 3000, false); return; }
    window.showPrompt('重命名命令行', '输入新的命令行标题：', saved.name || '命令行').then(function (val) {
      if (!val || !val.trim()) return;
      val = val.trim().slice(0, 20);
      saved.name = val;
      chGridCards[cid] = saved;
      chGridSave();
      var tn = card.querySelector('.ch-cmd-title');
      if (tn) tn.textContent = ' ' + val;
      toast('已重命名为 ' + val, 'success');
    });
  }
  function chRenderCmdBody(card) {
    if (!card || card.dataset.type !== 'cmd') return;
    var cid = card.dataset.cardId;
    var cont = card.querySelector('.ch-cmd-term');
    if (!cont) return;
    cont.innerHTML = '';
    var api = window.electronAPI || API;
    if (!window.Terminal || !api || !api.shellSpawn) { cont.textContent = '当前环境不支持交互式终端'; return; }
    if (chCmdState[cid]) {
      try { if (chCmdState[cid].term) chCmdState[cid].term.dispose(); } catch (e) {}
      if (chCmdState[cid].ro) chCmdState[cid].ro.disconnect();
      if (chCmdState[cid].shellId && api.shellClose) api.shellClose({ shellId: chCmdState[cid].shellId });
      chCmdState[cid] = null;
    }
    var term = new window.Terminal({
      cursorBlink: true,
      fontSize: 12,
      fontFamily: '"Consolas", "Courier New", "NSimSun", "Microsoft YaHei", monospace',
      theme: { background: '#0d0d0d', foreground: '#e6e6e6', cursor: '#e6e6e6' },
      allowProposedApi: true,
      scrollback: 2000
    });
    term.open(cont);
    if (typeof term.attachCustomKeyEventHandler === 'function') {
      term.attachCustomKeyEventHandler(function (e) {
        if (e && e.type === 'keydown' && e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && (e.key === 'c' || e.key === 'C')) {
          var sText = '';
          try { sText = term.getSelection() || ''; } catch (ee) {}
          if (sText) {
            e.preventDefault();
            var copiedOk = false;
            try {
              var ta = document.createElement('textarea');
              ta.value = sText;
              ta.style.position = 'fixed';
              ta.style.opacity = '0';
              document.body.appendChild(ta);
              ta.focus(); ta.select();
              copiedOk = document.execCommand('copy');
              ta.remove();
            } catch (ee2) {}
            if (!copiedOk && navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(sText).catch(function () {});
            }
            try { term.clearSelection(); } catch (ee3) {}
            term.focus();
            return false;
          }
        }
        return true;
      });
    }
    function chFit() {
      try {
        if (!term.element || !term.element.parentElement) return;
        var core = term._core;
        var ds = core && core._renderService ? core._renderService.dimensions : null;
        if (!ds || !ds.css || !ds.css.cell.width || !ds.css.cell.height) return;
        var scrollW = term.options.scrollback === 0 ? 0 : (core.viewport ? core.viewport.scrollBarWidth : 0);
        var w = Math.max(0, cont.clientWidth - scrollW);
        var h = Math.max(0, cont.clientHeight);
        var cols = Math.max(2, Math.floor(w / ds.css.cell.width));
        var rows = Math.max(1, Math.floor(h / ds.css.cell.height));
        if (term.rows !== rows || term.cols !== cols) {
          term.resize(cols, rows);
          try { term.refresh(0, term.rows - 1); } catch (e) {}
          try {
            if (st && st.shellId && (window.electronAPI || API).shellResize) (window.electronAPI || API).shellResize({ shellId: st.shellId, cols: cols, rows: rows });
          } catch (e) {}
        }
      } catch (e) {}
    }
    var st = { term: term, shellId: null, inputBuffer: '', cursorPos: 0, history: [], historyIdx: -1, savedInput: '', ro: null };
    chCmdState[cid] = st;
    chFit();
    try {
      var ro = new ResizeObserver(function () { chFit(); });
      ro.observe(cont);
      st.ro = ro;
    } catch (e) {}
    cont.addEventListener('mousedown', function (e) { e.stopPropagation(); requestAnimationFrame(function () { term.focus(); }); });
    term.onData(function (data) {
      var api2 = window.electronAPI || API;
      if (st.shellId && api2.shellWrite) api2.shellWrite({ shellId: st.shellId, data: data });
    });
    var onOut = function (d) { if (d && d.shellId === st.shellId) term.write(d.data || ''); };
    var onClose = function (d) { if (d && d.shellId === st.shellId) term.write('\r\n[进程已退出]' + (d.code != null ? ' 退出码 ' + d.code : '') + '\r\n'); };
    api.onShellOutput(onOut);
    api.onShellClose(onClose);
    st.onOut = onOut; st.onClose = onClose;
    api.shellSpawn({ shellType: card.dataset.shell || 'cmd', cwd: undefined }).then(function (res) {
      if (!card.isConnected) return;
      if (!res || res.error) { term.write('\x1b[31m启动失败: ' + (res && res.error) + '\x1b[0m\r\n'); return; }
      st.shellId = res.shellId;
      term.focus();
    });
  }
  function chCmdReset(card) { chRenderCmdBody(card); }
  function chCmdReFit(card) {
    var cid = card && card.dataset.cardId;
    var stt = chCmdState[cid];
    if (!stt || !stt.term) return;
    try {
      var core = stt.term._core;
      var ds = core && core._renderService ? core._renderService.dimensions : null;
      var contt = card.querySelector('.ch-cmd-term');
      if (!contt || !ds || !ds.css || !ds.css.cell.width || !ds.css.cell.height) return;
      var scW = stt.term.options.scrollback === 0 ? 0 : (core.viewport ? core.viewport.scrollBarWidth : 0);
      var w = Math.max(0, contt.clientWidth - scW);
      var h = Math.max(0, contt.clientHeight);
      var cc2 = Math.max(2, Math.floor(w / ds.css.cell.width));
      var rr2 = Math.max(1, Math.floor(h / ds.css.cell.height));
      if (stt.term.rows !== rr2 || stt.term.cols !== cc2) stt.term.resize(cc2, rr2);
      try { stt.term.refresh(0, stt.term.rows - 1); } catch (e) {}
      try {
        if (stt.shellId && (window.electronAPI || API).shellResize) (window.electronAPI || API).shellResize({ shellId: stt.shellId, cols: cc2, rows: rr2 });
      } catch (e) {}
    } catch (e) {}
  }
  function chAddSysCard(silent) {
    var grid = root();
    if (!grid) return;
    var cid = 'sys-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeSysCard(cid, silent);
  }
  function chMakeSysCard(cid, silent) {
    var grid = root();
    if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var card = document.createElement('div');
    card.className = 'ch-grid-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'sys';
    card.dataset.dw = '8';
    card.dataset.dh = '5';
    var saved = chGridCards[cid] || {};
    var rc = chPlaceRect(saved, 8, 5, 3, 3, 32, 16);
    var col = rc.col, row = rc.row, w = rc.w, h = rc.h;
    saved.c = col; saved.r = row; saved.w = w; saved.h = h;
    chGridCards[cid] = saved;
    chGridSave();
    card.style.gridColumn = col + ' / span ' + w;
    card.style.gridRow = row + ' / span ' + h;
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-gauge-high"></i> 系统资源<button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-sys-empty"></div>' +
      '<i class="ch-resize-handle"></i>';
    grid.appendChild(card);
    card.style.setProperty('--ch-work-zoom', saved.zoom !== undefined ? saved.zoom : 1);
    chRenderSysBody(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加系统资源卡片', '已添加卡片', 'success');
  }
  function chSysGaugeSVG(id, label) {
    return '<div class="ch-sys-item"><div class="ch-sys-ring"><svg viewBox="0 0 100 100"><circle class="ch-sys-bg" cx="50" cy="50" r="40"/><circle class="ch-sys-fill" id="' + id + '" cx="50" cy="50" r="40"/></svg><div class="ch-sys-value">--</div></div><div class="ch-sys-label">' + label + '</div></div>';
  }
  function chSysSet(el, pct, text) {
    var ring = document.getElementById(el);
    if (!ring) { var e2 = document.querySelector('[data-sys-id="' + el + '"]'); if (e2) ring = e2; }
    if (!ring) return;
    var box = ring.closest('.ch-sys-ring');
    var val = box ? box.querySelector('.ch-sys-value') : null;
    if (val) val.textContent = text;
    ring.style.strokeDashoffset = 251 - (251 * (pct / 100));
  }
  function chSysRender(card) {
    if (!card || card.dataset.type !== 'sys') return;
    var empty = card.querySelector('.ch-sys-empty');
    if (!empty) return;
    var cid = card.dataset.cardId;
    empty.innerHTML = '<div class="ch-sys-grid">' +
      chSysGaugeSVG('sys-cpu-' + cid, 'CPU') +
      chSysGaugeSVG('sys-mem-' + cid, '内存') +
      chSysGaugeSVG('sys-disk-' + cid, '磁盘') +
      chSysGaugeSVG('sys-net-' + cid, '网络') +
      '</div>';
  }
  function chSysTick(card) {
    if (!card || !card.isConnected) return;
    var api = window.electronAPI || API;
    if (!api || !api.getSystemInfo) return;
    if (card.__sysPending) return;
    if (!card.__sysLast) card.__sysLast = {};
    var last = card.__sysLast;
    card.__sysPending = true;
    api.getSystemInfo().then(function (info) {
      card.__sysPending = false;
      if (!card.isConnected) return;
      var cid = card.dataset.cardId;
      if (!info || info.error) return;
      var cpu = info.cpu && info.cpu.usage != null ? info.cpu.usage : null;
      var mem = info.memory && info.memory.usagePercent != null ? info.memory.usagePercent : null;
      var diskPct = null, diskTxt = null;
      if (info.disk && info.disk.length) {
        var mx = 0;
        for (var i = 0; i < info.disk.length; i++) {
          var u = info.disk[i].use || 0;
          if (u > mx) mx = u;
        }
        diskPct = mx;
        diskTxt = chFmtBytes(info.diskRead || 0) + '/s';
      }
      if (info.network) {
        var bNet = (info.network.rx_bytes || 0) + (info.network.tx_bytes || 0);
        last.netTxt = chFmtBytes(bNet);
        var spd = info.network.speed || 0;
        if (spd > 0) last.netPct = Math.min(100, parseFloat((bNet * 800 / spd).toFixed(1)));
        else if (last.netPct == null) last.netPct = 0;
      }
      if (cpu != null) { last.cpuPct = cpu; last.cpuTxt = cpu + '%'; }
      if (mem != null) { last.memPct = mem; last.memTxt = mem + '%'; }
      if (diskPct != null) { last.diskPct = diskPct; last.diskTxt = diskTxt; }
      chSysSet('sys-cpu-' + cid, last.cpuPct != null ? last.cpuPct : 0, last.cpuTxt != null ? last.cpuTxt : '--');
      chSysSet('sys-mem-' + cid, last.memPct != null ? last.memPct : 0, last.memTxt != null ? last.memTxt : '--');
      chSysSet('sys-disk-' + cid, last.diskPct != null ? last.diskPct : 0, last.diskTxt != null ? last.diskTxt : '--');
      chSysSet('sys-net-' + cid, last.netPct != null ? last.netPct : 0, last.netTxt != null ? last.netTxt : '--');
    }).catch(function () { card.__sysPending = false; });
  }
  function chFmtBytes(n) {
    if (!n || n <= 0) return '0 B';
    var k = 1024, sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    var i = Math.floor(Math.log(n) / Math.log(k));
    return parseFloat((n / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }
  function chSysRelayout(card, nw, nh) {
    if (!card || card.dataset.type !== 'sys') return;
    var size = chGridSize(card);
    var w = nw || size.w, h = nh || size.h;
    var savedZ = chGridCards[card.dataset.cardId] || {};
    var zoomZ = savedZ.zoom !== undefined ? savedZ.zoom : (parseFloat(card.style.getPropertyValue('--ch-work-zoom')) || 1);
    card.style.setProperty('--mla-s', (parseFloat(chMlaScale(w, h, 5)) * zoomZ).toFixed(3));
    var ratio = h > 0 ? (w / h) : 1;
    card.setAttribute('data-sys-cols', ratio >= 1.4 ? '4' : (ratio <= 0.72 ? '1' : '2'));
  }
  function chRenderSysBody(card, nw, nh) {
    if (!card) return;
    chSysRelayout(card, nw, nh);
    chSysRender(card);
    chSysTick(card);
    if (card.__sysTimer) clearInterval(card.__sysTimer);
    card.__sysTimer = setInterval(function () { chSysTick(card); }, 2000);
  }
  var chAiCfgKey = 'ch-ai-cfg';
  function chAiLoadCfg() {
    try { return JSON.parse(localStorage.getItem(chAiCfgKey)) || {}; } catch (e) { return {}; }
  }
  function chAiSaveCfg(cfg) {
    try { localStorage.setItem(chAiCfgKey, JSON.stringify(cfg)); } catch (e) {}
  }
  function chAddAiCard(silent) {
    var grid = root();
    if (!grid) return;
    var cid = 'ai-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
    chMakeAiCard(cid, silent);
  }
  function chMakeAiCard(cid, silent) {
    var grid = root();
    if (!grid) return;
    if (document.getElementById('ch-card-' + cid)) return;
    var card = document.createElement('div');
    card.className = 'ch-grid-card';
    card.id = 'ch-card-' + cid;
    card.dataset.cardId = cid;
    card.dataset.type = 'ai';
    card.dataset.dw = '12';
    card.dataset.dh = '8';
    var saved = chGridCards[cid] || {};
    var rc = chPlaceRect(saved, 12, 8, 4, 4, 32, 20);
    var col = rc.col, row = rc.row, w = rc.w, h = rc.h;
    saved.c = col; saved.r = row; saved.w = w; saved.h = h;
    chGridCards[cid] = saved;
    chGridSave();
    card.style.gridColumn = col + ' / span ' + w;
    card.style.gridRow = row + ' / span ' + h;
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-robot"></i> AI智能体<button type="button" class="ch-ai-hist-btn" title="历史对话"><i class="fa-solid fa-clock-rotate-left"></i></button><button type="button" class="ch-ai-reset-btn" title="重置对话"><i class="fa-solid fa-rotate-left"></i></button><button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-ai-wrap ch-ai-empty">' +
      '  <div class="ch-ai-welcome">与作业上传系统AI对话</div>' +
      '  <div class="ch-ai-history"></div>' +
      '  <div class="ch-ai-input-wrap"><textarea placeholder="发送消息..." rows="1"></textarea><button type="button" class="ch-ai-send" title="发送"><i class="fa-solid fa-paper-plane"></i></button></div>' +
      '</div>' +
      '<i class="ch-resize-handle"></i>';
    grid.appendChild(card);
    try { card.__chAiMsgs = JSON.parse(localStorage.getItem('ch-ai-msgs-' + cid) || '[]') || []; } catch (e) { card.__chAiMsgs = []; }
    chRenderAiBody(card, w, h);
    chCardsAdd(cid);
    if (!silent) toast('已添加AI智能体卡片', '已添加卡片', 'success');
  }
  function chAiBtn(card) { return card.querySelector('.ch-ai-send'); }
  function chAiInput(card) { return card.querySelector('.ch-ai-input-wrap textarea'); }
  function chAiHist(card) { return card.querySelector('.ch-ai-history'); }
  function chAiScrollBottom(card) {
    var hist = chAiHist(card);
    if (!hist) return;
    if (!card.__chAiMsgs || !card.__chAiMsgs.length) return;
    var tries = 0;
    var attempt = function () {
      hist.scrollTop = hist.scrollHeight;
      if (++tries < 10) requestAnimationFrame(attempt);
    };
    attempt();
    setTimeout(function () { hist.scrollTop = hist.scrollHeight; }, 120);
    setTimeout(function () { hist.scrollTop = hist.scrollHeight; }, 400);
  }
  function chRenderAiBody(card, nw, nh) {
    if (!card) return;
    var size = chGridSize(card);
    var w = nw || size.w, h = nh || size.h;
    var savedZ = chGridCards[card.dataset.cardId] || {};
    var zoomZ = savedZ.zoom !== undefined ? savedZ.zoom : (parseFloat(card.style.getPropertyValue('--ch-work-zoom')) || 1);
    card.style.setProperty('--mla-s', (parseFloat(chMlaScale(w, h, 7)) * zoomZ).toFixed(3));
    var inp = chAiInput(card);
    if (!inp) return;
    if (!inp.__chAiBound) {
      inp.__chAiBound = true;
      inp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); chAiSend(card); }
      });
      inp.addEventListener('input', function () { inp.style.height = 'auto'; inp.style.height = Math.min(120, inp.scrollHeight) + 'px'; });
    }
    if (!chAiBtn(card).__chAiBound) {
      chAiBtn(card).__chAiBound = true;
      chAiBtn(card).addEventListener('click', function () { chAiSend(card); });
    }
    var hb = card.querySelector('.ch-ai-hist-btn');
    if (hb && !hb.__bnd) {
      hb.__bnd = true;
      hb.addEventListener('click', function () { chAiShowHistory(card); });
    }
    var rb = card.querySelector('.ch-ai-reset-btn');
    if (rb && !rb.__bnd) {
      rb.__bnd = true;
      rb.addEventListener('click', function () { chAiResetChat(card); });
    }
    chAiRenderMsgs(card);
  }
  var chAiBackupKey = 'ch-ai-backups';
  function chAiShowHistory(card) {
    var list = [];
    try { list = JSON.parse(localStorage.getItem(chAiBackupKey) || '[]'); } catch (e) { list = []; }
    var ov = document.createElement('div');
    ov.className = 'modal-overlay';
    var dlg = document.createElement('div');
    dlg.className = 'modal-content';
    dlg.style.maxWidth = '420px';
    function histName(b) { return b.name || new Date(b.t).toLocaleString(); }
    function itemsHtml() {
      return list.length ? list.map(function (b, i) {
        return '<div class="ch-config-row" style="justify-content:space-between;"><span>' + chEsc(histName(b)) + '（' + (b.msgs ? b.msgs.length : 0) + '条）</span>' +
          '<span style="display:flex;gap:6px;flex-shrink:0;"><button type="button" class="btn btn-sm btn-outline ch-ai-hist-rename" data-idx="' + i + '" title="重命名"><i class="fa-solid fa-pen"></i></button>' +
          '<button type="button" class="btn btn-sm btn-outline ch-ai-hist-load" data-idx="' + i + '">加载</button></span></div>';
      }).join('') : '<div class="ch-config-row" style="justify-content:center;color:var(--text-secondary);">暂无备份</div>';
    }
    dlg.innerHTML = '<h3>历史对话备份</h3>' +
      '<div class="ch-config-body" id="ch-ai-hist-body" style="max-height:50vh;overflow-y:auto;"></div>' +
      '<div class="modal-actions"><button type="button" class="btn btn-outline" id="ch-ai-hist-close">关闭</button></div>';
    var bodyEl = dlg.querySelector('#ch-ai-hist-body');
    bodyEl.innerHTML = itemsHtml();
    function refreshItems() { bodyEl.innerHTML = itemsHtml(); }
    ov.appendChild(dlg);
    document.body.appendChild(ov);
    ov.classList.add('show');
    function closeHist() { ov.classList.remove('show'); setTimeout(function () { if (ov.parentNode) ov.remove(); }, 200);}
    dlg.addEventListener('click', function (e) {
      var rn = e.target.closest ? e.target.closest('.ch-ai-hist-rename') : null;
      if (rn) {
        var i2 = parseInt(rn.getAttribute('data-idx'), 10);
        var b2 = list[i2];
        if (b2) {
          var ovr = document.createElement('div');
          ovr.className = 'modal-overlay';
          var dlgr = document.createElement('div');
          dlgr.className = 'modal-content';
          dlgr.style.minWidth = '320px';
          dlgr.style.maxWidth = '360px';
          dlgr.innerHTML = '<h3>重命名对话</h3>' +
            '<div class="ch-config-body"><div class="ch-config-row"><input type="text" id="ch-ai-rename-inp" maxlength="40" placeholder="输入对话名称"></div></div>' +
            '<div class="modal-actions"><button type="button" class="btn btn-outline" id="ch-ai-rename-cancel">取消</button>' +
            '<button type="button" class="btn btn-primary" id="ch-ai-rename-ok">确定</button></div>';
          ovr.appendChild(dlgr);
          document.body.appendChild(ovr);
          ovr.classList.add('show');
          var inp = dlgr.querySelector('#ch-ai-rename-inp');
          inp.value = b2.name || '';
          inp.focus();
          inp.select();
          function doRename() {
            var nn = inp.value.replace(/^\s+|\s+$/g, '');
            b2.name = nn || undefined;
            try { localStorage.setItem(chAiBackupKey, JSON.stringify(list)); } catch (e3) {}
            refreshItems();
            closeRename();
          }
          function closeRename() { ovr.classList.remove('show'); setTimeout(function () { if (ovr.parentNode) ovr.remove(); }, 200); }
          dlgr.querySelector('#ch-ai-rename-ok').addEventListener('click', doRename);
          dlgr.querySelector('#ch-ai-rename-cancel').addEventListener('click', closeRename);
          ovr.addEventListener('click', function (e) { if (e.target === ovr) closeRename(); });
          inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') doRename(); if (e.key === 'Escape') closeRename(); });
        }
        return;
      }
      var ld = e.target.closest ? e.target.closest('.ch-ai-hist-load') : null;
      if (ld) {
        var b = list[parseInt(ld.getAttribute('data-idx'), 10)];
        if (b && b.msgs) { card.__chAiMsgs = b.msgs; chAiPersist(card); chAiRenderMsgs(card); }
        closeHist();
      }
    });
    dlg.querySelector('#ch-ai-hist-close').addEventListener('click', closeHist);
    ov.addEventListener('click', function (e) { if (e.target === ov) closeHist(); });
  }
  function chAiResetChat(card) {
    var msgs = card.__chAiMsgs || [];
    if (msgs.length) {
      var list = [];
      try { list = JSON.parse(localStorage.getItem(chAiBackupKey) || '[]'); } catch (e) { list = []; }
      list.unshift({ t: Date.now(), cid: card.dataset.cardId, msgs: msgs });
      if (list.length > 20) list = list.slice(0, 20);
      try { localStorage.setItem(chAiBackupKey, JSON.stringify(list)); } catch (e) {}
    }
    card.__chAiMsgs = [];
    chAiPersist(card);
    chAiRenderMsgs(card);
    toast('提示', msgs.length ? '已备份当前对话并重置' : '对话已重置', 'info', 2000, false);
  }
  function chAiRenderMsgs(card) {
    if (!card) return;
    var hist = chAiHist(card);
    if (!hist) return;
    var wrap = card.querySelector('.ch-ai-wrap');
    var msgs = card.__chAiMsgs || [];
    if (msgs.length === 0) { if (wrap) wrap.classList.add('ch-ai-empty'); hist.innerHTML = ''; return; }
    if (wrap) wrap.classList.remove('ch-ai-empty');
    hist.innerHTML = '';
    for (var i = 0; i < msgs.length; i++) {
      (function (m) {
        var row = document.createElement('div');
        if (m.role === 'user') {
          row.className = 'ch-ai-row ch-ai-user';
          var b = document.createElement('div');
          b.className = 'ch-ai-msg ch-ai-user-msg';
          b.textContent = m.content;
          row.appendChild(b);
        } else if (m.role === 'tool') {
          row.className = 'ch-ai-row ch-ai-left';
          var t = document.createElement('div');
          t.className = 'ch-ai-msg ch-ai-tool-msg';
          t.textContent = m.content;
          row.appendChild(t);
        } else {
          row.className = 'ch-ai-row ch-ai-left';
          var a = document.createElement('div');
          a.className = 'ch-ai-msg ch-ai-ai-msg';
          a.innerHTML = chAiMarkdown(m.content || '');
          row.appendChild(a);
        }
        hist.appendChild(row);
      })(msgs[i]);
    }
    chAiScrollBottom(card);
  }
  function chAiPersist(card) {
    if (!card) return;
    try { localStorage.setItem('ch-ai-msgs-' + card.dataset.cardId, JSON.stringify(card.__chAiMsgs || [])); } catch (e) {}
  }
  function chAiPush(card, msg) {
    if (!card) return;
    if (!card.__chAiMsgs) card.__chAiMsgs = [];
    card.__chAiMsgs.push(msg);
    chAiPersist(card);
    chAiRenderMsgs(card);
  }
  function chAiMarkdown(text) {
    if (!text) return '';
    text = String(text)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '')
      .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\u061C\uFEFF]/g, '')
      .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '$1\uFFFD');
    var codeBlocks = [];
    var html = text.replace(/```(\w*)\n?([\s\S]*?)```/g, function (_, lang, code) {
      var idx = codeBlocks.length;
      codeBlocks.push({ lang: lang || 'plaintext', code: chEsc(code) });
      return '%%CB_' + idx + '%%';
    });
    html = chEsc(html);
    html = html.replace(/`([^`]+)`/g, '<code class="ch-md-inline">$1</code>');
    html = html.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    html = html.replace(/\*([^*]+)\*/g, '<i>$1</i>');
    html = html.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    html = html.replace(/\[([^\[\]]+)\]\(((?:https?:\/\/|mailto:)[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    var lines = html.split(/\r?\n/);
    var out = '';
    var inTable = false, tableHtml = '';
    function isSepRow(t) { return /^\|[\s:\-|]+\|$/.test(t.trim()); }
    function thHtml(t) { return '<th>' + t.slice(1, -1).split('|').map(function (c) { return c.trim(); }).join('</th><th>') + '</th>'; }
    function tdHtml(t) { return '<tr><td>' + t.slice(1, -1).split('|').map(function (c) { return c.trim(); }).join('</td><td>') + '</td></tr>'; }
    function buildList(items, start, ordered) {
      var open = ordered ? '<ol class="ch-md-ol">' : '<ul class="ch-md-ul">';
      var close = ordered ? '</ol>' : '</ul>';
      var out = '';
      var levels = [];
      var pos = start;
      var guard = 0;
      while (pos < items.length && guard < 5000) {
        guard++;
        var it = items[pos];
        if (it.ind < 0) break;
        while (levels.length && levels[levels.length - 1] > it.ind) { out += close; levels.pop(); }
        if (!levels.length || levels[levels.length - 1] < it.ind) { out += open; levels.push(it.ind); }
        out += '<li>' + it.html + '</li>';
        pos++;
      }
      while (levels.length) { out += close; levels.pop(); }
      return { html: out, pos: pos };
    }
    function parseList(i) {
      var items = [];
      var ordered = !!lines[i].match(/^\s*\d+\.\s+/);
      while (i < lines.length && items.length < 500) {
        var raw = lines[i];
        var m = ordered ? raw.match(/^(\s*)\d+\.\s+(.+)$/) : raw.match(/^(\s*)[-+*]\s+(.+)$/);
        if (!m) break;
        items.push({ ind: Math.floor(m[1].replace(/\t/g, '  ').length / 2), html: m[2] });
        i++;
      }
      if (!items.length) {
        return { html: '', pos: i + 1 };
      }
      if (items.length === 1) items[0].ind = 0;
      for (var k = 0; k < items.length; k++) if (items[k].ind < 0) items[k].ind = 0;
      var r = buildList(items, 0, ordered);
      return { html: r.html, pos: i };
    }
    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      var ln = raw.trim();
      if (!ln) {
        if (inTable) { out += tableHtml + '</tbody></table>'; inTable = false; tableHtml = ''; }
        out += '<br>';
        continue;
      }
      var isTableRow = /^\|.+\|$/.test(ln);
      if (isTableRow && !inTable && i + 1 < lines.length && isSepRow(lines[i + 1])) {
        inTable = true;
        tableHtml = '<table class="ch-md-table"><thead>' + thHtml(ln) + '</thead><tbody>';
        i++;
        continue;
      }
      if (inTable) {
        if (isSepRow(ln)) continue;
        if (isTableRow) { tableHtml += tdHtml(ln); continue; }
        out += tableHtml + '</tbody></table>';
        inTable = false;
        tableHtml = '';
      }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(ln)) { out += '<hr class="ch-md-hr">'; continue; }
      if (/^\s*[-+*]\s+/.test(raw)) { var u = parseList(i); out += u.html; i = u.pos - 1; continue; }
      if (/^\s*\d+\.\s+/.test(raw)) { var o = parseList(i); out += o.html; i = o.pos - 1; continue; }
      var h = ln.match(/^(#{1,6})\s+(.+)$/);
      if (h) { out += '<h' + h[1].length + ' class="ch-md-h' + h[1].length + '">' + h[2] + '</h' + h[1].length + '>'; continue; }
      if (/^&gt;/.test(ln) || ln.indexOf('> ') === 0) { out += '<blockquote class="ch-md-blockquote">' + ln.replace(/^&gt;\s?/, '').replace(/^>\s?/, '') + '</blockquote>'; continue; }
      out += ln + '<br>';
    }
    if (inTable) out += tableHtml + '</tbody></table>';
    out = out.replace(/%%CB_(\d+)%%/g, function (_, idx) {
      var cb = codeBlocks[parseInt(idx)];
      return '<div class="ch-md-code-block"><div class="ch-md-code-header"><span>' + cb.lang + '</span><button type="button" class="ch-md-copy">复制</button></div><pre><code>' + cb.code + '</code></pre></div>';
    });
    var d = document.createElement('div');
    d.innerHTML = out;
    d.querySelectorAll('.ch-md-copy').forEach(function (b) {
      b.addEventListener('click', function () {
        var pre = b.closest('.ch-md-code-block').querySelector('code');
        if (!pre) return;
        var copy = function () { navigator.clipboard.writeText(pre.textContent).then(function () { b.textContent = '已复制'; setTimeout(function () { b.textContent = '复制'; }, 2000); }).catch(function () {}); };
        if (window.electronAPI && window.electronAPI.writeClipboard) window.electronAPI.writeClipboard(pre.textContent).then(function () { b.textContent = '已复制'; setTimeout(function () { b.textContent = '复制'; }, 2000); }).catch(copy);
        else copy();
      });
    });
    return d.innerHTML;
  }
  var chAiSystemPrompt = '你是“作业上传系统AI智能体”，运行在作业上传系统App的自定义主页中。你可以帮用户聊天、解答问题，并用命令行工具帮用户执行系统操作。\n' +
    '可用工具：\n' +
    '- get_system_info: 获取CPU/内存/磁盘/网络使用率\n' +
    '- create_new_cmd: 创建新CLI会话，参数 {"type":"cmd"或"powershell"}，返回 cli_id\n' +
    '- use_cmd: 在指定CLI会话执行命令，参数 {"cli_id":"1","cmd":"命令"}，等待最多15秒收集输出\n' +
    '- go_cli: 切换当前活跃CLI会话，参数 {"cli_id":"1"}\n' +
    '规则：\n' +
    '1. 首次执行命令必须先 create_new_cmd，系统会返回 cli_id\n' +
    '2. 可创建多个CLI同时运行不同任务（如后台服务）\n' +
    '3. 执行命令后将输出摘要给用户\n' +
    '4. 遇到删除/格式化/关机等危险命令先向用户确认再执行\n' +
    '5. 回复要简短友好，支持Markdown格式';
  var chAiTools = [
    { type: 'function', function: { name: 'get_system_info', description: '获取系统信息：CPU、内存、磁盘使用率', parameters: { type: 'object', properties: {}, required: [] } } },
    { type: 'function', function: { name: 'create_new_cmd', description: '创建新的CLI会话(CMD或PowerShell)，返回cli_id供后续使用', parameters: { type: 'object', properties: { type: { type: 'string', enum: ['cmd', 'powershell'], description: 'CLI类型' } }, required: ['type'] } } },
    { type: 'function', function: { name: 'use_cmd', description: '在指定CLI会话中执行命令，等待最多15秒收集输出后返回结果', parameters: { type: 'object', properties: { cli_id: { type: 'string', description: 'CLI会话ID' }, cmd: { type: 'string', description: '要执行的命令' } }, required: ['cli_id', 'cmd'] } } },
    { type: 'function', function: { name: 'go_cli', description: '切换当前活跃的CLI会话，后续use_cmd默认使用此会话', parameters: { type: 'object', properties: { cli_id: { type: 'string', description: 'CLI会话ID' } }, required: ['cli_id'] } } }
  ];
  var chAiSessions = {};
  var chAiActiveCli = null;
  var chAiCliN = 0;
  function chAiSend(card) {
    if (!card) return;
    var inp = chAiInput(card);
    var btn = chAiBtn(card);
    var text = inp ? inp.value.trim() : '';
    if (!text) return;
    var cfg = chAiLoadCfg();
    if (!cfg.api_key) { toast('提示', '请先在卡片设置中填写 AI 的 API Key', 'warning'); return; }
    if (btn) { btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i>'; btn.disabled = true; }
    if (inp) { inp.value = ''; inp.style.height = 'auto'; }
    chAiPush(card, { role: 'user', content: text });
    chAiDoChat(card).then(function () {
      if (btn) { btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i>'; btn.disabled = false; }
    });
  }
  function chAiExecTool(name, args) {
    var api = window.electronAPI || API;
    var p;
    if (name === 'get_system_info') {
      if (!api || !api.getSystemInfo) return Promise.resolve({ error: '系统信息接口不可用' });
      p = api.getSystemInfo().then(function (info) {
        return { cpu: (info.cpu && info.cpu.usage != null ? info.cpu.usage : 0) + '%', memory: (info.memory && info.memory.usagePercent != null ? info.memory.usagePercent : 0) + '%', disk: (info.disk && info.disk[0] ? info.disk[0].use : 0) + '%' };
      });
    } else if (name === 'create_new_cmd') {
      if (!api || !api.shellSpawn) return Promise.resolve({ error: 'CLI接口不可用' });
      var t = (args && args.type) || 'cmd';
      p = api.shellSpawn({ shellType: t }).then(function (res) {
        if (res.error) return { error: '创建CLI失败: ' + res.error };
        chAiCliN++;
        var cliId = String(chAiCliN);
        chAiSessions[cliId] = { shellId: res.shellId, type: t };
        if (!chAiActiveCli) chAiActiveCli = cliId;
        return { success: true, cli_id: cliId, type: t, message: 'CLI会话 ' + cliId + ' (' + t + ') 已创建并激活' };
      });
    } else if (name === 'use_cmd') {
      var cliId2 = (args && args.cli_id) || chAiActiveCli;
      if (!cliId2) return Promise.resolve({ error: '没有活跃CLI会话，请先 create_new_cmd' });
      var session = chAiSessions[cliId2];
      if (!session) return Promise.resolve({ error: 'CLI会话 ' + cliId2 + ' 不存在' });
      if (!api || !api.cliExec) return Promise.resolve({ error: 'CLI接口不可用' });
      p = api.cliExec({ shellId: session.shellId, command: args && args.cmd }).then(function (res) {
        if (res.error) return { error: res.error };
        return { success: true, cli_id: cliId2, output: res.output || '(无输出)' };
      });
    } else if (name === 'go_cli') {
      var cliId3 = args && args.cli_id;
      if (!chAiSessions[cliId3]) return Promise.resolve({ error: 'CLI会话 ' + cliId3 + ' 不存在' });
      chAiActiveCli = cliId3;
      p = Promise.resolve({ success: true, cli_id: cliId3, message: '已切换CLI会话 ' + cliId3 + ' (' + chAiSessions[cliId3].type + ')' });
    } else {
      p = Promise.resolve({ error: '未知工具: ' + name });
    }
    return (p || Promise.resolve({ error: '工具执行失败' })).catch(function (e) { return { error: e.message }; });
  }
  function chAiIsTokenExceed(msg) {
    var s = (msg || '').toLowerCase();
    return /context.*(exceed|too long|length)|context_length|token.*(exceed|limit)|maximum context|too long/.test(s);
  }
  function chAiDoChat(card) {
    var cfg = chAiLoadCfg();
    var baseUrl = (cfg.base_url || 'https://api.deepseek.com').replace(/\/$/, '');
    var model = cfg.model || 'deepseek-chat';
    var sysPrompt = chAiSystemPrompt;
    if (cfg.prompt && cfg.prompt.trim()) sysPrompt = '[工具与接口]\n' + chAiSystemPrompt.trim() + '\n\n[自定义提示词]\n' + cfg.prompt.trim();
    var sumKey = 'ch-ai-sum-' + (card.dataset.cardId || 'x');
    var summary = '';
    try { summary = localStorage.getItem(sumKey) || ''; } catch (e) {}
    function buildMsgs() {
      var m = [{ role: 'system', content: sysPrompt }];
      if (summary) m.push({ role: 'system', content: '【历史对话摘要】\n' + summary });
      var histOk = (card.__chAiMsgs || []).filter(function (x) { return x.role === 'user' || x.role === 'assistant'; }).slice(-32);
      return m.concat(histOk);
    }
    var msgs = buildMsgs();
    var cur = msgs.slice();
    var maxRounds = parseInt(cfg.maxRounds, 10) > 0 ? parseInt(cfg.maxRounds, 10) : 5;
    var iter = 0;
    function compressAndRetry(e) {
      if (card.__chAiCompressed) {
        chAiPush(card, { role: 'assistant', content: '[!] 压缩后仍超出上下文限制：' + ((e && e.message) || '') });
        return Promise.resolve();
      }
      card.__chAiCompressed = true;
      var all = ((card.__chAiMsgs) || []).filter(function (x) { return x.role === 'user' || x.role === 'assistant'; });
      if (all.length) {
        var blist = [];
        try { blist = JSON.parse(localStorage.getItem(chAiBackupKey) || '[]'); } catch (ex) { blist = []; }
        blist.unshift({ t: Date.now(), cid: card.dataset.cardId, msgs: (card.__chAiMsgs || []).slice() });
        if (blist.length > 20) blist = blist.slice(0, 20);
        try { localStorage.setItem(chAiBackupKey, JSON.stringify(blist)); } catch (ex) {}
      }
      toast('提示', '上下文超限，已自动备份，正在压缩历史…', 'info', 2500, false);
      return fetch(baseUrl + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.api_key },
        body: JSON.stringify({
          model: model,
          messages: [{ role: 'system', content: '你是对话摘要生成器。请用简洁的中文总结以下对话的内容要点、用户需求、关键结论和已完成的操作，200字以内，只输出摘要。' }].concat(all),
          stream: false
        })
      }).then(function (r) {
        return r.json().then(function (d) {
          if (!r.ok) throw new Error((d && d.error && d.error.message) || 'HTTP ' + r.status);
          var c = d && d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content;
          summary = c || summary;
          card.__chAiSummary = summary;
          try { localStorage.setItem(sumKey, summary); } catch (ex) {}
          msgs = buildMsgs();
          cur = msgs.slice();
          iter = 0;
          toast('已压缩', '历史对话已压缩并继续对话', 'success', 2500, false);
          return step();
        });
      }).catch(function (e2) {
        chAiPush(card, { role: 'assistant', content: '[!] 压缩失败：' + e2.message });
        return Promise.resolve();
      });
    }
    function callOnce() {
      var acc = { content: '', tool_calls: [] };
      var bubble = null;
      var histEl = chAiHist(card);
      function live(text) {
        if (!histEl) return;
        if (!bubble) {
          var row = document.createElement('div');
          row.className = 'ch-ai-row ch-ai-left';
          bubble = document.createElement('div');
          bubble.className = 'ch-ai-msg ch-ai-ai-msg';
          row.appendChild(bubble);
          histEl.appendChild(row);
          var wrap = card.querySelector('.ch-ai-wrap');
          if (wrap) wrap.classList.remove('ch-ai-empty');
        }
        try {
          bubble.innerHTML = chAiMarkdown(text);
        } catch (lerr) {
          if (typeof console !== 'undefined') { console.error('[CH-AI] markdown render error (len=' + text.length + '):', lerr); console.error('[CH-AI] raw text:', JSON.stringify(text)); }
          bubble.textContent = text;
        }
        histEl.scrollTop = histEl.scrollHeight;
      }
      return fetch(baseUrl + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.api_key },
        body: JSON.stringify({ model: model, messages: cur, tools: chAiTools, tool_choice: 'auto', stream: true })
      }).then(function (r) {
        if (!r.ok) return r.json().then(function (d) { throw new Error((d && d.error && d.error.message) || 'HTTP ' + r.status); });
        if (!r.body || !r.body.getReader) return r.json().then(function (d) {
          var m2 = d && d.choices && d.choices[0] && d.choices[0].message;
          acc.content = (m2 && m2.content) || '';
          if (m2 && m2.tool_calls) acc.tool_calls = m2.tool_calls;
        });
        var reader = r.body.getReader();
        var decoder = new TextDecoder();
        var buf = '';
        function pump() {
          return reader.read().then(function (res) {
            if (res.done) return;
            buf += decoder.decode(res.value, { stream: true });
            var lines = buf.split('\n');
            buf = lines.pop() || '';
            for (var i = 0; i < lines.length; i++) {
              var t = lines[i].trim();
              if (!t || t.indexOf('data:') !== 0) continue;
              var d = t.slice(5).trim();
              if (!d || d === '[DONE]') continue;
              var p = null;
              try { p = JSON.parse(d); } catch (e) { continue; }
              if (p.type === 'response.output_text.delta' && typeof p.delta === 'string') { acc.content += p.delta; live(acc.content); continue; }
              var delta = p.choices && p.choices[0] && p.choices[0].delta;
              if (delta) {
                if (typeof delta.content === 'string') { acc.content += delta.content; live(acc.content); }
                if (Array.isArray(delta.tool_calls)) {
                  for (var j = 0; j < delta.tool_calls.length; j++) {
                    var dc = delta.tool_calls[j];
                    var idx = dc.index || 0;
                    acc.tool_calls[idx] = acc.tool_calls[idx] || { id: '', type: 'function', function: { name: '', arguments: '' } };
                    var tc = acc.tool_calls[idx];
                    if (dc.id) tc.id += dc.id;
                    if (dc.type) tc.type = dc.type;
                    if (dc.function) {
                      if (dc.function.name) tc.function.name += dc.function.name;
                      if (dc.function.arguments) tc.function.arguments += dc.function.arguments;
                    }
                  }
                }
              }
            }
            return pump();
          });
        }
        return pump();
      }).then(function () {
        acc.tool_calls = acc.tool_calls.filter(function (tc) { return tc && tc.function && tc.function.name; });
        return { content: acc.content, tool_calls: acc.tool_calls };
      });
    }
    function step() {
      if (iter >= maxRounds) return Promise.resolve();
      iter++;
      return callOnce().then(function (res) {
        if (res.tool_calls && res.tool_calls.length) {
          var tcs = res.tool_calls.map(function (tc, ti) {
            var nm = tc.function && tc.function.name || '';
            var ag = tc.function && tc.function.arguments || '';
            try { JSON.parse(ag); } catch (e) { ag = '{}'; }
            return { id: tc.id || ('call_' + nm + '_' + iter + '_' + ti), type: 'function', function: { name: nm, arguments: ag } };
          });
          cur.push({ role: 'assistant', content: res.content || null, tool_calls: tcs });
          if (res.content) chAiPush(card, { role: 'assistant', content: res.content });
          var tasks = tcs.map(function (tc) {
            var nm = tc.function && tc.function.name;
            var ag = {};
            try { ag = JSON.parse(tc.function.arguments || '{}'); } catch (e) {}
            chAiPush(card, { role: 'tool', content: '[调用] ' + nm + ' ' + (tc.function.arguments || '') });
            return chAiExecTool(nm, ag).then(function (result) {
              cur.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(result) });
            });
          });
          return Promise.all(tasks).then(step);
        }
        chAiPush(card, { role: 'assistant', content: res.content || '' });
        return Promise.resolve();
      });
    }
    return step().catch(function (e) {
      if (chAiIsTokenExceed(e && e.message)) return compressAndRetry(e);
      if (typeof console !== 'undefined') console.error('[CH-AI] doChat error:', e);
      chAiPush(card, { role: 'assistant', content: '[!] 请求出错：' + (e && e.message) + (e && e.stack ? '\n```\n' + e.stack + '\n```' : '') });
    });
  }
  function chAiLoadModelList(dlg) {
    if (!dlg) return;
    var sel = dlg.querySelector('.ch-ai-cfg-model');
    if (!sel) return;
    var cfg0 = chAiLoadCfg();
    var base = ((cfg0.base_url || 'https://api.deepseek.com') + '').replace(/\/+$/, '');
    var key = cfg0.api_key || '';
    var cur = cfg0.model || 'deepseek-chat';
    sel.innerHTML = '<option value="' + chEsc(cur) + '">' + chEsc(cur) + '</option>';
    var doLoad = function () {
      if (!key) { sel.innerHTML = '<option value="' + chEsc(cur) + '">' + chEsc(cur) + '（未填Key）</option>'; return; }
      sel.innerHTML = '<option>' + chEsc(base) + ' 拉取中…</option>';
      fetch(base + '/models', { headers: { 'Authorization': 'Bearer ' + key } })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (d) {
          var arr = (d && d.data) || [];
          if (!arr.length) { sel.innerHTML = '<option value="' + chEsc(cur) + '">' + chEsc(cur) + '</option>'; return; }
          var html = '';
          var hasCur = false;
          for (var i = 0; i < arr.length; i++) {
            var mid = arr[i].id || (arr[i].name || '');
            if (!mid) continue;
            if (mid === cur) hasCur = true;
            html += '<option value="' + chEsc(mid) + '">' + chEsc(mid) + '</option>';
          }
          sel.innerHTML = html || '<option value="' + chEsc(cur) + '">' + chEsc(cur) + '</option>';
          if (sel.options.length && hasCur) sel.value = cur;
        })
        .catch(function () { sel.innerHTML = '<option value="' + chEsc(cur) + '">' + chEsc(cur) + '</option>'; });
    };
    var ref = dlg.querySelector('.ch-ai-cfg-refresh');
    if (ref) {
      ref.onclick = function () {
        var b2 = dlg.querySelector('.ch-ai-cfg-base');
        var k2 = dlg.querySelector('.ch-ai-cfg-key');
        if (b2 && b2.value) base = b2.value.replace(/\/+$/, '');
        if (k2 && k2.value) key = k2.value;
        doLoad();
      };
    }
    doLoad();
  }
  function chRafThrottle(fn) {
    var pending = false;
    return function () {
      if (pending) return;
      pending = true;
      var self = this, args = Array.prototype.slice.call(arguments);
      requestAnimationFrame(function () { pending = false; fn.apply(self, args); });
    };
  }
  function chOpacityLight() {
    var rs = document.documentElement.style;
    var co = parseInt(localStorage.getItem('cardOpacity') || '0', 10);
    var op = (100 - co) / 100;
    var dark = document.body.classList.contains('dark');
    rs.setProperty('--card-bg-opacity', op.toFixed(2));
    rs.setProperty('--card-bg', (dark ? 'rgba(24,25,32,' : 'rgba(255,255,255,') + op.toFixed(2) + ')');
    rs.setProperty('--card-bg-secondary', (dark ? 'rgba(22,24,28,' : 'rgba(245,247,250,') + op.toFixed(2) + ')');
    rs.setProperty('--glass-bg', (dark ? 'rgba(24,25,32,' : 'rgba(255,255,255,') + op.toFixed(2) + ')');
  }
  function chThemeLight(color) {
    var rs = document.documentElement.style;
    rs.setProperty('--theme', color);
    var r = parseInt(color.slice(1, 3), 16), g = parseInt(color.slice(3, 5), 16), b = parseInt(color.slice(5, 7), 16);
    var lr = Math.min(255, Math.round(r + (255 - r) * 0.6));
    var lg = Math.min(255, Math.round(g + (255 - g) * 0.6));
    var lb = Math.min(255, Math.round(b + (255 - b) * 0.6));
    rs.setProperty('--theme-light', '#' + [lr, lg, lb].map(function (v) { return (v < 16 ? '0' : '') + v.toString(16); }).join(''));
    rs.setProperty('--theme-bg', 'rgba(' + r + ',' + g + ',' + b + ',0.12)');
    rs.setProperty('--theme-bg-medium', 'rgba(' + r + ',' + g + ',' + b + ',0.45)');
  }
  function chOpacityApply() {
    var rs = document.documentElement.style;
    var co = parseInt(localStorage.getItem('cardOpacity') || '0', 10);
    var op = (100 - co) / 100;
    rs.setProperty('--card-bg-opacity', op.toFixed(2));
    var dark = document.body.classList.contains('dark');
    rs.setProperty('--card-bg', (dark ? 'rgba(24,25,32,' : 'rgba(255,255,255,') + op.toFixed(2) + ')');
    rs.setProperty('--card-bg-secondary', (dark ? 'rgba(22,24,28,' : 'rgba(245,247,250,') + op.toFixed(2) + ')');
    rs.setProperty('--glass-bg', (dark ? 'rgba(24,25,32,' : 'rgba(255,255,255,') + op.toFixed(2) + ')');
    var hasBg = !!(localStorage.getItem('bgPath') && localStorage.getItem('bgType') !== 'none');
    var gl = localStorage.getItem('glassEnabled') === 'true';
    var cb = parseInt(localStorage.getItem('cardBlurAmount') || '0', 10);
    rs.setProperty('--glass-blur', (hasBg && gl && cb > 0) ? 'blur(' + cb + 'px)' : 'none');
    var bg = localStorage.getItem('bgGlass') === 'true';
    var bb = parseInt(localStorage.getItem('bgBlurAmount') || '0', 10);
    var eff = (bg && hasBg) ? bb : 0;
    rs.setProperty('--bg-blur', eff > 0 ? eff + 'px' : '0px');
    var scale = 100 + eff * 0.4;
    rs.setProperty('--bg-scale', scale + '%');
    rs.setProperty('--bg-offset', ((scale - 100) / -2) + '%');
  }
  function chRenderSettingBody(card) {
    if (!card) return;
    var empty = card.querySelector('.ch-setting-empty');
    if (!empty) return;
    delete empty.dataset.ready;
    var t = card.dataset.set || 'opacity';
    if (t === 'theme') chRenderThemeBody(card, empty);
    else if (t === 'bg') chRenderBgBody(card, empty);
    else if (t === 'cardstyle') chRenderCardStyleBody(card, empty);
    else if (t === 'font') chRenderFontBody(card, empty);
    else if (t === 'a11y') chRenderA11yBody(card, empty);
    else chRenderOpacityBody(card, empty);
  }
  function chRenderOpacityBody(card, empty) {
    if (!card) return;
    empty = empty || card.querySelector('.ch-setting-empty');
    if (!empty || empty.dataset.ready) return;
    var co = parseInt(localStorage.getItem('cardOpacity') || '0', 10);
    var bg = localStorage.getItem('bgGlass') === 'true';
    var gl = localStorage.getItem('glassEnabled') === 'true';
    var bb = parseInt(localStorage.getItem('bgBlurAmount') || '10', 10);
    var cb = parseInt(localStorage.getItem('cardBlurAmount') || '10', 10);
    empty.innerHTML =
      '<div class="ch-oprow"><span>卡片透明度</span><input type="range" min="0" max="100" value="' + co + '" class="co-c"><b class="co-cv">' + co + '%</b></div>' +
      '<div class="ch-oprow"><span>背景毛玻璃</span><label class="switch"><input type="checkbox" class="co-bg"' + (bg ? ' checked' : '') + '><span class="slider"></span></label></div>' +
      '<div class="ch-oprow co-bgrow"' + (bg ? '' : ' style="display:none"') + '><span>背景模糊度</span><input type="range" min="0" max="50" value="' + (bg ? bb : 0) + '" class="co-bb"><b class="co-bbv">' + (bg ? bb : 0) + 'px</b></div>' +
      '<div class="ch-oprow"><span>卡片毛玻璃</span><label class="switch"><input type="checkbox" class="co-gl"' + (gl ? ' checked' : '') + '><span class="slider"></span></label></div>' +
      '<div class="ch-oprow co-glrow"' + (gl ? '' : ' style="display:none"') + '><span>卡片模糊度</span><input type="range" min="0" max="50" value="' + (gl ? cb : 0) + '" class="co-cb"><b class="co-cbv">' + (gl ? cb : 0) + 'px</b></div>';
    empty.dataset.ready = '1';
    function q(s) { return empty.querySelector(s); }
    q('.co-c').addEventListener('input', chRafThrottle(function () {
      var v = parseInt(this.value, 10) || 0;
      q('.co-cv').textContent = v + '%';
      localStorage.setItem('cardOpacity', v);
      chOpacityLight();
    }));
    q('.co-c').addEventListener('change', function () { chOpacityApply(); });
    q('.co-bg').addEventListener('change', function () {
      localStorage.setItem('bgGlass', this.checked ? 'true' : 'false');
      var row = q('.co-bgrow');
      if (this.checked) {
        row.style.display = '';
        var s = parseInt(localStorage.getItem('bgBlurAmount') || '10', 10);
        q('.co-bb').value = s;
        q('.co-bbv').textContent = s + 'px';
        localStorage.setItem('bgBlurAmount', s);
      } else {
        row.style.display = 'none';
        q('.co-bb').value = 0;
        q('.co-bbv').textContent = '0px';
        localStorage.removeItem('bgBlurAmount');
      }
      chOpacityApply();
    });
    q('.co-bb').addEventListener('input', chRafThrottle(function () {
      var v = parseInt(this.value, 10) || 0;
      q('.co-bbv').textContent = v + 'px';
      localStorage.setItem('bgBlurAmount', v);
      chOpacityApply();
    }));
    q('.co-bb').addEventListener('change', function () { chOpacityApply(); });
    q('.co-gl').addEventListener('change', function () {
      var en = this.checked;
      localStorage.setItem('glassEnabled', en ? 'true' : 'false');
      document.body.classList.toggle('no-glass', !en);
      var row = q('.co-glrow');
      if (en) {
        row.style.display = '';
        var s = parseInt(localStorage.getItem('cardBlurAmount') || '10', 10);
        q('.co-cb').value = s;
        q('.co-cbv').textContent = s + 'px';
        localStorage.setItem('cardBlurAmount', s);
      } else {
        row.style.display = 'none';
        q('.co-cb').value = 0;
        q('.co-cbv').textContent = '0px';
        localStorage.removeItem('cardBlurAmount');
      }
      chOpacityApply();
    });
    q('.co-cb').addEventListener('input', chRafThrottle(function () {
      var v = parseInt(this.value, 10) || 0;
      q('.co-cbv').textContent = v + 'px';
      localStorage.setItem('cardBlurAmount', v);
      chOpacityApply();
    }));
    q('.co-cb').addEventListener('change', function () { chOpacityApply(); });
  }
  var CH_PRESET_COLORS = ['#3b82f6', '#1e40af', '#2a5298', '#06b6d4', '#10b981', '#059669', '#84cc16', '#eab308', '#f97316', '#e17055', '#e74c3c', '#dc2626', '#8b5cf6', '#a855f7', '#ec4899', '#f43f5e', '#2c3e50', '#636e72', '#00b894', '#6c5ce7'];
  function chApplyAppearance() {
    if (typeof window.applyAppearanceSettings === 'function') { try { window.applyAppearanceSettings(); } catch (e) {} }
    chOpacityApply();
  }
  function chRenderThemeBody(card, empty) {
    if (!empty || empty.dataset.ready) return;
    var tc = localStorage.getItem('themeColor') || '#3b82f6';
    var dm = localStorage.getItem('darkMode') === 'true';
    var sw = '';
    for (var i = 0; i < CH_PRESET_COLORS.length; i++) {
      var c = CH_PRESET_COLORS[i];
      sw += '<span class="ch-th-color' + (c === tc ? ' selected' : '') + '" style="background:' + c + '" data-color="' + c + '"></span>';
    }
    empty.dataset.ready = '1';
    empty.innerHTML =
      '<div class="ch-th-colors">' + sw + '</div>' +
      '<div class="ch-oprow"><span>自定义颜色</span><input type="color" class="ch-th-custom" value="' + tc + '"><span class="ch-th-custom-text">' + tc + '</span></div>' +
      '<div class="ch-oprow"><span>深色模式</span><label class="switch"><input type="checkbox" class="ch-th-dark"' + (dm ? ' checked' : '') + '><span class="slider"></span></label></div>';
    function q(s) { return empty.querySelector(s); }
    function setTheme(color, light) {
      localStorage.setItem('themeColor', color);
      var cs = empty.querySelectorAll('.ch-th-color');
      for (var i = 0; i < cs.length; i++) cs[i].classList.toggle('selected', cs[i].getAttribute('data-color') === color);
      q('.ch-th-custom').value = color;
      q('.ch-th-custom-text').textContent = color;
      if (light) chThemeLight(color);
      else chApplyAppearance();
    }
    empty.addEventListener('click', function (e) {
      var cc = e.target.closest ? e.target.closest('.ch-th-color') : null;
      if (cc) { setTheme(cc.getAttribute('data-color')); return; }
    });
    q('.ch-th-custom').addEventListener('input', chRafThrottle(function () { setTheme(this.value, true); }));
    q('.ch-th-custom').addEventListener('change', function () { chApplyAppearance(); });
    q('.ch-th-dark').addEventListener('change', function () {
      localStorage.setItem('darkMode', this.checked ? 'true' : 'false');
      document.body.classList.toggle('dark', this.checked);
      chApplyAppearance();
    });
  }
  function chRenderBgBody(card, empty) {
    if (!empty || empty.dataset.ready) return;
    var bgType = localStorage.getItem('bgType') || 'none';
    var bgGlass = localStorage.getItem('bgGlass') === 'true';
    var bb = parseInt(localStorage.getItem('bgBlurAmount') || '0', 10);
    empty.dataset.ready = '1';
    function optIcon(t) { return t === 'image' ? 'fa-image' : (t === 'video' ? 'fa-video' : (t === 'high-contrast' ? 'fa-circle-half-stroke' : 'fa-ban')); }
    var opts = ['none', 'image', 'video', 'high-contrast'];
    var sw = '';
    for (var i = 0; i < opts.length; i++) {
      var t = opts[i];
      sw += '<div class="ch-bg-opt' + (t === bgType ? ' active' : '') + '" data-bg="' + t + '"><i class="fa-solid ' + optIcon(t) + '"></i>' + (t === 'none' ? '无背景' : (t === 'image' ? '静态图片' : (t === 'video' ? '动态视频' : '高对比度'))) + '</div>';
    }
    empty.innerHTML =
      '<div class="ch-bg-opts">' + sw + '</div>' +
      '<button type="button" class="btn btn-outline btn-sm ch-bg-pick"' + ((bgType === 'image' || bgType === 'video') ? '' : ' style="display:none"') + '><i class="fa-solid fa-folder-open"></i> 选择文件</button>' +
      '<div class="ch-oprow"><span>背景毛玻璃</span><label class="switch"><input type="checkbox" class="ch-bg-glass"' + (bgGlass ? ' checked' : '') + '><span class="slider"></span></label></div>' +
      '<div class="ch-oprow ch-bg-blurrow"' + (bgGlass ? '' : ' style="display:none"') + '><span>背景模糊度</span><input type="range" min="0" max="50" value="' + bb + '" class="ch-bg-blur"><b class="ch-bg-blurv">' + bb + 'px</b></div>' +
      '<div class="ch-oprow"><span>清除背景</span><button type="button" class="btn btn-outline btn-sm ch-bg-clear"><i class="fa-solid fa-rotate-left"></i> 重置</button></div>';
    function q(s) { return empty.querySelector(s); }
    empty.addEventListener('click', function (e) {
      var ot = e.target.closest ? e.target.closest('.ch-bg-opt') : null;
      if (ot) {
        var t = ot.getAttribute('data-bg');
        localStorage.setItem('bgType', t);
        if (t === 'none' || t === 'high-contrast') { localStorage.removeItem('bgPath'); }
        var bs = empty.querySelectorAll('.ch-bg-opt');
        for (var i = 0; i < bs.length; i++) bs[i].classList.toggle('active', bs[i] === ot);
        var pb = q('.ch-bg-pick');
        if (pb) pb.style.display = (t === 'image' || t === 'video') ? '' : 'none';
        chApplyAppearance();
        return;
      }
      var pk = e.target.closest ? e.target.closest('.ch-bg-pick') : null;
      if (pk) { chPickBgFile(card); return; }
      var cl = e.target.closest ? e.target.closest('.ch-bg-clear') : null;
      if (cl) {
        localStorage.removeItem('bgType');
        localStorage.removeItem('bgPath');
        if (API && API.removeBackground) { try { API.removeBackground(); } catch (ex) {} }
        chRenderSettingBody(card);
        chApplyAppearance();
        return;
      }
    });
    q('.ch-bg-glass').addEventListener('change', function () {
      localStorage.setItem('bgGlass', this.checked ? 'true' : 'false');
      var row = q('.ch-bg-blurrow');
      if (this.checked) {
        row.style.display = '';
        var s = parseInt(localStorage.getItem('bgBlurAmount') || '10', 10);
        q('.ch-bg-blur').value = s;
        q('.ch-bg-blurv').textContent = s + 'px';
        localStorage.setItem('bgBlurAmount', s);
      } else {
        row.style.display = 'none';
        q('.ch-bg-blur').value = 0;
        q('.ch-bg-blurv').textContent = '0px';
        localStorage.removeItem('bgBlurAmount');
      }
      chApplyAppearance();
    });
    q('.ch-bg-blur').addEventListener('input', function () {
      var v = parseInt(this.value, 10) || 0;
      q('.ch-bg-blurv').textContent = v + 'px';
      localStorage.setItem('bgBlurAmount', v);
      chApplyAppearance();
    });
  }
  function chPickBgFile(card) {
    var bgType = localStorage.getItem('bgType') || 'image';
    var input = document.createElement('input');
    input.type = 'file';
    if (bgType === 'video') input.accept = 'video/*';
    else if (bgType === 'image') input.accept = 'image/*';
    else { toast('提示', '请先选择背景类型', 'info'); return; }
    input.onchange = async function (e) {
      var file = e.target.files[0];
      if (!file) return;
      if (!API || !API.saveBackgroundFile) return;
      var sizeMB = file.size / 1024 / 1024;
      if (sizeMB > 1024) { toast('加载失败', '背景文件不能超过 1024MB', 'error', 3000); return; }
      try {
        var result = await API.saveBackgroundFile(file.path, file.name);
        localStorage.setItem('bgPath', result.url);
        localStorage.setItem('bgType', result.type);
        localStorage.setItem('cardOpacity', '50');
        chRenderSettingBody(card);
        chApplyAppearance();
        toast('背景已设置', '文件已保存', 'success', 3000, false);
      } catch (ex) { toast('设置失败', '背景文件保存出错', 'error', 3000); }
    };
    input.click();
  }
  function chRenderCardStyleBody(card, empty) {
    if (!empty || empty.dataset.ready) return;
    var raw = '{}';
    try { raw = localStorage.getItem('cardStyleCfg') || '{}'; } catch (e) {}
    var cfg = {};
    try { cfg = JSON.parse(raw); } catch (e) { cfg = {}; }
    function intVal(k, d) { var v = parseInt(cfg[k], 10); return isNaN(v) ? d : v; }
    var cr = intVal('card-radius-slider', 10), pr = intVal('page-radius-slider', 8), clo = intVal('card-level-opacity-slider', 0);
    empty.dataset.ready = '1';
    empty.innerHTML =
      '<div class="ch-oprow"><span>卡片圆角大小</span><input type="range" min="0" max="32" value="' + cr + '" class="ch-cs-radius"><b class="ch-cs-radiusv">' + cr + 'px</b></div>' +
      '<div class="ch-oprow"><span>页面圆角大小</span><input type="range" min="0" max="32" value="' + pr + '" class="ch-cs-pradius"><b class="ch-cs-pradiusv">' + pr + 'px</b></div>' +
      '<div class="ch-oprow"><span>卡片半透明</span><input type="range" min="0" max="100" value="' + clo + '" class="ch-cs-alpha"><b class="ch-cs-alphav">' + clo + '%</b></div>' +
      '<div class="ch-oprow"><span>还原默认</span><button type="button" class="btn btn-outline btn-sm ch-cs-reset"><i class="fa-solid fa-rotate-left"></i> 还原默认样式</button></div>';
    function q(s) { return empty.querySelector(s); }
    function loadCfg() {
      try { return JSON.parse(localStorage.getItem('cardStyleCfg') || '{}') || {}; } catch (e) { return {}; }
    }
    function save() {
      var c = loadCfg();
      c['card-radius-slider'] = parseInt(q('.ch-cs-radius').value, 10) || 10;
      c['page-radius-slider'] = parseInt(q('.ch-cs-pradius').value, 10) || 8;
      c['card-level-opacity-slider'] = parseInt(q('.ch-cs-alpha').value, 10) || 0;
      localStorage.setItem('cardStyleCfg', JSON.stringify(c));
      chApplyAppearance();
    }
    q('.ch-cs-radius').addEventListener('input', chRafThrottle(function () { q('.ch-cs-radiusv').textContent = this.value + 'px'; save(); }));
    q('.ch-cs-radius').addEventListener('change', function () { save(); });
    q('.ch-cs-pradius').addEventListener('input', chRafThrottle(function () { q('.ch-cs-pradiusv').textContent = this.value + 'px'; save(); }));
    q('.ch-cs-pradius').addEventListener('change', function () { save(); });
    q('.ch-cs-alpha').addEventListener('input', chRafThrottle(function () { q('.ch-cs-alphav').textContent = this.value + '%'; save(); }));
    q('.ch-cs-alpha').addEventListener('change', function () { save(); });
    q('.ch-cs-reset').addEventListener('click', function () {
      var c = loadCfg();
      c['card-radius-slider'] = 10;
      c['page-radius-slider'] = 8;
      c['card-level-opacity-slider'] = 0;
      localStorage.setItem('cardStyleCfg', JSON.stringify(c));
      chRenderSettingBody(card);
      chApplyAppearance();
    });
  }
  function chRenderFontBody(card, empty) {
    if (!empty || empty.dataset.ready) return;
    var fw = parseInt(localStorage.getItem('fontWeight') || '400', 10);
    var fs = parseInt(localStorage.getItem('fontSize') || '80', 10);
    var fc = localStorage.getItem('fontColor') || '';
    empty.dataset.ready = '1';
    empty.innerHTML =
      '<div class="ch-oprow"><span>字体粗细</span><input type="range" min="100" max="900" step="100" value="' + fw + '" class="cf-fw"><b class="cf-fwv">' + fw + '</b></div>' +
      '<div class="ch-oprow"><span>字体大小</span><input type="range" min="80" max="200" step="5" value="' + fs + '" class="cf-fs"><b class="cf-fsv">' + fs + '%</b></div>' +
      '<div class="ch-oprow"><span>字体颜色</span><input type="color" class="cf-fc" value="' + (fc || '#2c3e50') + '"><b class="cf-fcv">' + (fc || '#2c3e50') + '</b></div>' +
      '<div class="ch-oprow"><span>恢复默认</span><button type="button" class="btn btn-outline btn-sm cf-reset"><i class="fa-solid fa-rotate-left"></i> 恢复默认字体</button></div>';
    function q(s) { return empty.querySelector(s); }
    function applyFontNow() {
      if (typeof window.applyFontSettings === 'function') { try { window.applyFontSettings(); } catch (e) {} }
    }
    q('.cf-fw').addEventListener('input', chRafThrottle(function () {
      var v = parseInt(this.value, 10) || 400;
      q('.cf-fwv').textContent = v;
      localStorage.setItem('fontWeight', v);
      applyFontNow();
    }));
    q('.cf-fw').addEventListener('change', function () { applyFontNow(); });
    q('.cf-fs').addEventListener('input', chRafThrottle(function () {
      var v = parseInt(this.value, 10) || 80;
      q('.cf-fsv').textContent = v + '%';
      localStorage.setItem('fontSize', v);
      applyFontNow();
    }));
    q('.cf-fs').addEventListener('change', function () { applyFontNow(); });
    q('.cf-fc').addEventListener('input', chRafThrottle(function () {
      var v = this.value;
      q('.cf-fcv').textContent = v;
      localStorage.setItem('fontColor', v);
      applyFontNow();
    }));
    q('.cf-fc').addEventListener('change', function () { applyFontNow(); });
    q('.cf-reset').addEventListener('click', function () {
      localStorage.removeItem('fontWeight');
      localStorage.removeItem('fontSize');
      localStorage.removeItem('fontColor');
      chRenderSettingBody(card);
      applyFontNow();
    });
  }
  function chRenderA11yBody(card, empty) {
    if (!card) return;
    empty = empty || card.querySelector('.ch-setting-empty');
    if (!empty || empty.dataset.ready) return;
    var sfx = localStorage.getItem('soundFxEnabled') === 'true';
    var zoom = parseInt(localStorage.getItem('zoomFactor') || '100', 10);
    var tap = localStorage.getItem('tapFeedbackEnabled') === 'true';
    var skip = localStorage.getItem('skipAnim') === 'true';
    empty.dataset.ready = '1';
    empty.innerHTML =
      '<div class="ch-oprow"><span>启用音效</span><label class="switch"><input type="checkbox" class="ca-sfx"' + (sfx ? ' checked' : '') + '><span class="slider"></span></label></div>' +
      '<div class="ch-oprow"><span>缩放比例</span><input type="range" min="20" max="150" step="5" value="' + zoom + '" class="ca-zoom"><b class="ca-zoomv">' + zoom + '%</b></div>' +
      '<div class="ch-oprow"><span>显示点击位置</span><label class="switch"><input type="checkbox" class="ca-tap"' + (tap ? ' checked' : '') + '><span class="slider"></span></label></div>' +
      '<div class="ch-oprow"><span>窗口透明度</span><input type="range" min="10" max="100" value="100" class="ca-winop"><b class="ca-winopv">100%</b></div>' +
      '<div class="ch-oprow"><span>跳过所有动画</span><label class="switch"><input type="checkbox" class="ca-skip"' + (skip ? ' checked' : '') + '><span class="slider"></span></label></div>';
    function q(s) { return empty.querySelector(s); }
    if (API && API.getWindowOpacity) {
      API.getWindowOpacity().then(function (val) {
        var pct = Math.round(val * 100);
        var s = q('.ca-winop');
        if (s) { s.value = pct; q('.ca-winopv').textContent = pct + '%'; }
      }).catch(function () {});
    }
    q('.ca-sfx').addEventListener('change', function () {
      localStorage.setItem('soundFxEnabled', this.checked ? 'true' : 'false');
      if (typeof window.syncA11ySettings === 'function') { try { window.syncA11ySettings(); } catch (e) {} }
    });
    q('.ca-zoom').addEventListener('input', chRafThrottle(function () {
      var v = parseInt(this.value, 10) || 100;
      q('.ca-zoomv').textContent = v + '%';
      localStorage.setItem('zoomFactor', v);
      if (API && API.setZoomFactor) API.setZoomFactor(v / 100);
      var wzs = document.getElementById('zoom-slider');
      if (wzs) { wzs.value = v; }
    }));
    q('.ca-zoom').addEventListener('change', function () {
      var v = parseInt(localStorage.getItem('zoomFactor') || '100', 10);
      if (API && API.setZoomFactor) API.setZoomFactor(v / 100);
    });
    q('.ca-tap').addEventListener('change', function () {
      localStorage.setItem('tapFeedbackEnabled', this.checked ? 'true' : 'false');
      if (typeof window.syncA11ySettings === 'function') { try { window.syncA11ySettings(); } catch (e) {} }
    });
    q('.ca-winop').addEventListener('input', chRafThrottle(function () {
      var v = parseInt(this.value, 10) || 100;
      q('.ca-winopv').textContent = v + '%';
      localStorage.setItem('windowOpacity', v);
      if (API && API.setWindowOpacity) API.setWindowOpacity(v / 100);
      var dev = document.getElementById('appearance-window-opacity-slider');
      if (dev) dev.value = v;
    }));
    q('.ca-winop').addEventListener('change', function () {
      var v = parseInt(localStorage.getItem('windowOpacity') || '100', 10);
      if (API && API.setWindowOpacity) API.setWindowOpacity(v / 100);
    });
    q('.ca-skip').addEventListener('change', function () {
      localStorage.setItem('skipAnim', this.checked ? 'true' : 'false');
      if (this.checked) document.body.classList.add('no-anim');
      else document.body.classList.remove('no-anim');
    });
  }
  function chSearchCity(q, listEl) {
    if (listEl) listEl.innerHTML = '<div class="ch-wt-city-tip">搜索中...</div>';
    fetch('https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(q) + '&count=5&language=zh&format=json', { signal: AbortSignal.timeout(8000) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!listEl || !listEl.isConnected) return;
        var arr = (d && d.results) || [];
        if (!arr.length) { listEl.innerHTML = '<div class="ch-wt-city-tip">未找到结果，试试拼音（如 huzhou）</div>'; return; }
        listEl.innerHTML = '';
        arr.forEach(function (it) {
          var label = it.name + (it.admin1 && it.admin1 !== it.name ? ' ' + it.admin1 : '') + (it.country_code ? ' · ' + it.country_code : '');
          var el = document.createElement('div');
          el.className = 'ch-wt-city-item';
          el.textContent = label;
          el.addEventListener('click', function () {
            try { localStorage.setItem('weatherCity', JSON.stringify({ name: it.name, lat: it.latitude, lon: it.longitude })); } catch (e) {}
            listEl.innerHTML = '';
            if (window.__weatherBridge && window.__weatherBridge.refresh) window.__weatherBridge.refresh();
            toast('已切换天气城市：' + it.name, 'success');
          });
          listEl.appendChild(el);
        });
      })
      .catch(function () {
        if (listEl && listEl.isConnected) listEl.innerHTML = '<div class="ch-wt-city-tip">搜索失败，请检查网络</div>';
      });
  }
  function chOpenWorkConfig(card) {
    if (!card) return;
    var old = document.getElementById('ch-work-config');
    if (old) old.remove();
    var ov = document.createElement('div');
    ov.className = 'modal-overlay';
    ov.id = 'ch-work-config';
    var dlg = document.createElement('div');
    dlg.className = 'modal-content';
    dlg.style.minWidth = '380px';
    dlg.style.maxWidth = '480px';
    var isSet = card.dataset.type === 'setting';
    var isGames = card.dataset.type === 'games';
    var isAi = card.dataset.type === 'ai';
    var isCmd = card.dataset.type === 'cmd';
    var isQuik = card.dataset.type === 'quik';
    var isCalc = card.dataset.type === 'calc';
    var isQtools = card.dataset.type === 'qtools';
    var CH_SHELL_NAMES = { cmd: '命令提示符 (CMD)', powershell: 'PowerShell' };
    var CH_CFG_TITLES = {
      'resource-tree': '素材库设置',
      'search': '搜索作业设置',
      'mc-last': 'Minecraft启动器卡片设置',
      'mc-account': '账号设置',
      'games': '小游戏设置',
      'browser': '浏览器设置',
      'weather': '天气设置',
      'calendar': '日历设置',
      'desktop-clone': '桌面分身设置',
      'sys': '系统信息设置',
      'memo': '便签设置',
      'countdown': '倒计日设置',
      'cmd': '命令行设置',
      'quik': '快速启动设置',
      'tip': '小提示设置',
      'music': '音乐播放器设置',
      'calc': '计算器设置',
      'qtools': '快捷小工具设置'
    };
    var title = CH_CFG_TITLES[card.dataset.type] || (isAi ? 'AI智能体设置' : (isSet ? (CH_SET_META[card.dataset.set] || CH_SET_META.opacity).name + '设置' : '作业文件夹设置'));
    var typeRow = '';
    if (isCmd) {
      var shcur = card.dataset.shell || 'cmd';
      if (!CH_SHELL_NAMES[shcur]) { shcur = 'cmd'; card.dataset.shell = shcur; }
      var shopts = '';
      for (var shk in CH_SHELL_NAMES) {
        shopts += '<div class="ip-selector-opt' + (shk === shcur ? ' active' : '') + '" data-shell="' + shk + '">' + CH_SHELL_NAMES[shk] + '</div>';
      }
      typeRow = '<div class="ch-config-row"><span>Shell 类型</span><div class="ip-selector-w ch-cfg-ipw"><button type="button" class="ip-selector-btn"><span class="ip-selector-val">' + CH_SHELL_NAMES[shcur] + '</span><i class="fa-solid fa-chevron-down"></i></button></div></div>';
    } else if (isSet) {
      var cur = card.dataset.set || 'opacity';
      var opts = '';
      for (var k in CH_SET_META) {
        opts += '<div class="ip-selector-opt' + (k === cur ? ' active' : '') + '" data-set="' + k + '">' + CH_SET_META[k].name + '</div>';
      }
      typeRow = '<div class="ch-config-row"><span>卡片类型</span><div class="ip-selector-w ch-cfg-ipw"><button type="button" class="ip-selector-btn"><span class="ip-selector-val">' + (CH_SET_META[cur] || CH_SET_META.opacity).name + '</span><i class="fa-solid fa-chevron-down"></i></button></div></div>';
    } else if (isGames) {
      var gcur = card.dataset.gid || '2048';
      if (!CH_GAMES_NAMES[gcur]) { gcur = '2048'; card.dataset.gid = gcur; }
      var gopts = '';
      for (var gk in CH_GAMES_NAMES) {
        gopts += '<div class="ip-selector-opt' + (gk === gcur ? ' active' : '') + '" data-game="' + gk + '">' + CH_GAMES_NAMES[gk] + '</div>';
      }
      typeRow = '<div class="ch-config-row"><span>游戏</span><div class="ip-selector-w ch-cfg-ipw"><button type="button" class="ip-selector-btn"><span class="ip-selector-val">' + CH_GAMES_NAMES[gcur] + '</span><i class="fa-solid fa-chevron-down"></i></button></div></div>';
    }
    var aiCfgRow = '';
    if (isAi) {
      var aiCfg0 = chAiLoadCfg();
      aiCfgRow =
        '<div class="ch-config-row"><span>API地址</span><input type="text" class="ch-ai-cfg-base" placeholder="https://api.deepseek.com" value="' + chEsc(aiCfg0.base_url || 'https://api.deepseek.com') + '"></div>' +
        '<div class="ch-config-row"><span>API Key</span><input type="password" class="ch-ai-cfg-key" placeholder="sk-..." value="' + chEsc(aiCfg0.api_key || '') + '"></div>' +
        '<div class="ch-config-row"><span>模型</span><select class="ch-ai-cfg-model"><option value="' + chEsc(aiCfg0.model || 'deepseek-chat') + '">' + chEsc(aiCfg0.model || 'deepseek-chat') + '</option></select><button type="button" class="ch-ai-cfg-refresh" title="刷新模型列表"><i class="fa-solid fa-rotate"></i></button>' +
        '<div class="ch-config-row ch-config-row-top"><span>自定义提示词</span><textarea class="ch-ai-cfg-prompt" rows="3" placeholder="留空则使用默认提示词">' + chEsc(aiCfg0.prompt || '') + '</textarea></div>' +
        '<div class="ch-config-row"><span>回调次数限制</span><input type="number" min="1" max="20" class="ch-ai-cfg-maxrounds" value="' + (parseInt(aiCfg0.maxRounds, 10) > 0 ? parseInt(aiCfg0.maxRounds, 10) : 5) + '"><span style="opacity:.6;font-size:12px;">默认5</span></div>';
    }
    var weatherRow = '';
    if (card.dataset.type === 'weather') {
      var wmW = null;
      try { wmW = JSON.parse(localStorage.getItem('weatherCity') || 'null'); } catch (e) {}
      var wAutoW = (localStorage.getItem('weatherAuto') || (wmW && wmW.name ? 'false' : 'true')) !== 'false';
      var wcName = '';
      if (!wAutoW && wmW && wmW.name) wcName = wmW.name;
      if (!wcName) {
        var wcCur = window.__weatherBridge && window.__weatherBridge.getCache ? window.__weatherBridge.getCache() : null;
        if (wcCur && wcCur.place) wcName = wcCur.place;
      }
      weatherRow =
        '<div class="ch-config-row" style="justify-content:space-between;"><span>自动识别</span><label class="switch"><input type="checkbox" class="ch-wt-auto-sw"' + (wAutoW ? ' checked' : '') + '><span class="slider"></span></label></div>' +
        '<div class="ch-config-row"><span>所在城市</span><input type="text" class="ch-wt-city-input"' + (wAutoW ? ' disabled' : '') + ' placeholder="输入城市名搜索 输入拼音更好匹配比如Shanghai" value="' + chEsc(wcName) + '"></div>' +
        '<div class="ch-wt-city-list"></div>';
    }
    var calendarRow = '';
    if (card.dataset.type === 'calendar') {
      var cidEv0 = card.dataset.cardId || '';
      var evS0 = chGridCards[cidEv0] || {};
      if (!evS0.events) { evS0.events = { enabled: false, list: {} }; chGridCards[cidEv0] = evS0; }
      calendarRow = '<div class="ch-config-row" style="justify-content:space-between;"><span>启用事件</span><label class="switch"><input type="checkbox" class="ch-cal-ev-sw"' + (evS0.events.enabled ? ' checked' : '') + '><span class="slider"></span></label></div>';
    }
    var musicRow = '';
    if (card.dataset.type === 'music') {
      var mfxCur = chMusicFxOf(card);
      musicRow = '<div class="ch-config-row"><span>音频背景效果</span><div class="ip-selector-w ch-music-fx-ipw"><button type="button" class="ip-selector-btn"><span class="ip-selector-val">' + CH_MUSIC_FX[mfxCur] + '</span><i class="fa-solid fa-chevron-down"></i></button></div></div>';
    }
    var quikRow = '';
    if (isQuik) {
      var qnCfg = chQuikCount(card);
      var qlCur = (chGridCards[card.dataset.cardId] || {}).quikLayout || 'auto';
      if (qlCur !== 'auto' && CH_QUIK_LAYOUTS[qnCfg].indexOf(qlCur) < 0) qlCur = 'auto';
      quikRow =
        '<div class="ch-config-row"><span>槽位数量</span><span class="ch-quik-count-val" style="opacity:.7">' + qnCfg + ' 个（固定，不可修改）</span></div>' +
        '<div class="ch-config-row"><span>排列布局</span><div class="ip-selector-w ch-cfg-ipw ch-quik-layout-ipw"><button type="button" class="ip-selector-btn"><span class="ip-selector-val">' + chQuikLayoutLabel(qlCur) + '</span><i class="fa-solid fa-chevron-down"></i></button></div></div>';
    }
    var calcRow = '';
    if (isCalc) {
      var ctCur = chCalcType(card);
      calcRow = '<div class="ch-config-row"><span>计算器类型</span><div class="ip-selector-w ch-calc-type-ipw"><button type="button" class="ip-selector-btn"><span class="ip-selector-val">' + CH_CALC_TYPES[ctCur] + '</span><i class="fa-solid fa-chevron-down"></i></button></div></div>';
    }
    var qtoolsRow = '';
    if (isQtools) {
      var qtlCur = chQtoolsLayout(card);
      qtoolsRow = '<div class="ch-config-row"><span>排列布局</span><div class="ip-selector-w ch-qtools-layout-ipw"><button type="button" class="ip-selector-btn"><span class="ip-selector-val">' + CH_QTOOLS_LAYOUTS[qtlCur] + '</span><i class="fa-solid fa-chevron-down"></i></button></div></div>' +
        '<div class="ch-config-row"><span>数据保留</span><span style="opacity:.65;font-size:12px;flex:1;text-align:right;white-space:normal;">固定保存 4 个快捷方式，切回 1×1 不丢失其他数据</span></div>';
    }
    dlg.innerHTML =
      '<h3>' + title + '</h3>' +
      '<div class="ch-config-body">' +
        typeRow +
        aiCfgRow +
        weatherRow +
        calendarRow +
        musicRow +
        quikRow +
        calcRow +
        qtoolsRow +
        '<div class="ch-config-row"><span>卡片内容缩放</span><input type="range" min="25" max="200" step="5" class="ch-config-range"><span class="ch-config-val">100%</span></div>' +
        (card.dataset.type === 'browser' ? '<div class="ch-config-row"><span>浏览器网页缩放</span><input type="range" min="10" max="200" step="5" class="ch-config-brw-range"><span class="ch-config-brw-val">100%</span></div>' : '') +
      '</div>' +
      '<div class="modal-actions"><button type="button" class="btn btn-outline" id="ch-config-close">关闭</button></div>';
    ov.appendChild(dlg);
    document.body.appendChild(ov);
    ov.classList.add('show');
    if (card.dataset.type === 'calendar') {
      var esw0 = dlg.querySelector('.ch-cal-ev-sw');
      if (esw0) esw0.addEventListener('change', function () {
        var cidE = card.dataset.cardId || '';
        var sE = chGridCards[cidE] || {};
        if (!sE.events) sE.events = { enabled: false, list: {} };
        sE.events.enabled = esw0.checked;
        chGridCards[cidE] = sE;
        chGridSave();
        chRenderCalendarBody(card);
      });
    }
    if (isAi) chAiLoadModelList(dlg);
    var cur = parseFloat(card.style.getPropertyValue('--ch-work-zoom')) || 1;
    var rg = dlg.querySelector('.ch-config-range');
    var val = dlg.querySelector('.ch-config-val');
    rg.value = cur * 100;
    val.textContent = Math.round(cur * 100) + '%';
    var brg = dlg.querySelector('.ch-config-brw-range');
    var brv = dlg.querySelector('.ch-config-brw-val');
    if (brg && card.dataset.type === 'browser') {
      var cid2 = card.dataset.cardId || '';
      var sb = chGridCards[cid2] || {};
      var bc = sb.bzoom !== undefined ? sb.bzoom : (parseFloat(card.style.getPropertyValue('--ch-brw-zoom')) || 1);
      brg.value = Math.round(bc * 100);
      brv.textContent = Math.round(bc * 100) + '%';
      function applyBrw(v2) {
        v2 = Math.max(10, Math.min(200, v2));
        card.style.setProperty('--ch-brw-zoom', v2 / 100);
        brv.textContent = v2 + '%';
        var ss = chGridCards[cid2] || {};
        ss.bzoom = v2 / 100;
        chGridCards[cid2] = ss;
        chGridSave();
        var bstA3 = card.querySelector('.ch-games-stage');
        if (bstA3 && bstA3.__chGame && bstA3.__chGame.fit) bstA3.__chGame.fit();
      }
      brg.addEventListener('input', function () { applyBrw(parseInt(brg.value, 10) || 100); });
    }
    var wtci = dlg.querySelector('.ch-wt-city-input');
    var wtlist = dlg.querySelector('.ch-wt-city-list');
    var wtAuto = dlg.querySelector('.ch-wt-auto-sw');
    if (wtAuto) {
      wtAuto.addEventListener('change', function () {
        localStorage.setItem('weatherAuto', wtAuto.checked ? 'true' : 'false');
        if (wtci) {
          wtci.disabled = wtAuto.checked;
          var wcC2 = window.__weatherBridge && window.__weatherBridge.getCache ? window.__weatherBridge.getCache() : null;
          if (wtAuto.checked) {
            if (wcC2 && wcC2.place) wtci.value = wcC2.place;
            if (wtlist) wtlist.innerHTML = '';
          } else {
            try { var wmW2 = JSON.parse(localStorage.getItem('weatherCity') || 'null'); if (wmW2 && wmW2.name) wtci.value = wmW2.name; } catch (e) {}
          }
        }
      });
    }
    if (wtci) {
      var wtTimer = null;
      wtci.addEventListener('input', function () {
        if (wtTimer) clearTimeout(wtTimer);
        var q = wtci.value.trim();
        if (q.length < 2) { if (wtlist) wtlist.innerHTML = ''; return; }
        wtTimer = setTimeout(function () { chSearchCity(q, wtlist); }, 400);
      });
    }
    function apply(v) {
      v = Math.max(25, Math.min(200, v));
      card.style.setProperty('--ch-work-zoom', v / 100);
      val.textContent = v + '%';
      var cid = card.dataset.cardId || '';
      var saved = chGridCards[cid] || {};
      saved.zoom = v / 100;
      chGridCards[cid] = saved;
      chGridSave();
      if (card.dataset.type === 'games') {
        var szA = chGridSize(card);
        var sA = parseFloat(chMlaScale(szA.w, szA.h, 4)) || 1;
        card.style.setProperty('--ch-work-scale', ((v / 100) * sA).toFixed(3));
        var gstA = card.querySelector('.ch-games-stage');
        if (gstA && gstA.__chGame && gstA.__chGame.fit) gstA.__chGame.fit();
        if (window.chGames) window.chGames.fit();
      }
      else if (card.dataset.type === 'browser') {
        var bstA2 = card.querySelector('.ch-games-stage');
        if (bstA2 && bstA2.__chGame && bstA2.__chGame.fit) bstA2.__chGame.fit();
      }
      else if (card.dataset.type === 'ai') chRenderAiBody(card);
      else if (card.dataset.type === 'sys') chSysRelayout(card);
      else if (card.dataset.type === 'calc') { chTreeZoom(card); chCalcRelayout(card); }
      else chTreeZoom(card);
    }
    var ipw = isQuik ? null : dlg.querySelector('.ch-cfg-ipw');
    var imenu = null;
    if (ipw) {
      var ibtn = ipw.querySelector('.ip-selector-btn');
      function buildMenu() {
        var m = document.createElement('div');
        m.className = 'ip-selector-menu ch-cfg-float-menu';
        m.style.display = 'none';
        if (isCmd) {
          var shcur2 = card.dataset.shell || 'cmd';
          for (var shk2 in CH_SHELL_NAMES) {
            var sho = document.createElement('div');
            sho.className = 'ip-selector-opt' + (shk2 === shcur2 ? ' active' : '');
            sho.setAttribute('data-shell', shk2);
            sho.textContent = CH_SHELL_NAMES[shk2];
            m.appendChild(sho);
          }
          return m;
        }
        if (isGames) {
          var gcur2 = card.dataset.gid || '2048';
          for (var gk2 in CH_GAMES_NAMES) {
            var go = document.createElement('div');
            go.className = 'ip-selector-opt' + (gk2 === gcur2 ? ' active' : '');
            go.setAttribute('data-game', gk2);
            go.textContent = CH_GAMES_NAMES[gk2];
            m.appendChild(go);
          }
          return m;
        }
        var cur = card.dataset.set || 'opacity';
        for (var k in CH_SET_META) {
          var o = document.createElement('div');
          o.className = 'ip-selector-opt' + (k === cur ? ' active' : '');
          o.setAttribute('data-set', k);
          o.textContent = CH_SET_META[k].name;
          m.appendChild(o);
        }
        return m;
      }
      function posMenu() {
        var r = ibtn.getBoundingClientRect();
        imenu.style.position = 'fixed';
        imenu.style.top = (r.bottom + 4) + 'px';
        imenu.style.left = r.left + 'px';
        imenu.style.width = Math.max(r.width, 110) + 'px';
        imenu.style.maxHeight = '200px';
        imenu.style.overflowY = 'auto';
      }
      imenu = buildMenu();
      document.body.appendChild(imenu);
      var menuVisible = function () { return imenu.style.display !== 'none'; };
      function switchShell(ns) {
        if (!CH_SHELL_NAMES[ns]) return;
        card.dataset.shell = ns;
        var cidSh = card.dataset.cardId || '';
        var savedSh = chGridCards[cidSh] || {};
        savedSh.shell = ns;
        chGridCards[cidSh] = savedSh;
        chGridSave();
        var hdSh = card.querySelector('.mla-last-title');
        if (hdSh) {
          var icSh = hdSh.querySelector('i');
          if (icSh) icSh.className = 'fa-solid fa-terminal';
          var cSh = hdSh.childNodes[1];
          if (cSh) cSh.nodeValue = ' 命令行 ';
        }
        var tSh = dlg.querySelector('h3');
        if (tSh) tSh.textContent = '命令行设置';
        chRenderCmdBody(card);
      }
      function switchGame(ng) {
        if (!CH_GAMES_NAMES[ng]) return;
        card.dataset.gid = ng;
        var cidG = card.dataset.cardId || '';
        var savedG = chGridCards[cidG] || {};
        savedG.gid = ng;
        chGridCards[cidG] = savedG;
        chGridSave();
        var hdG = card.querySelector('.mla-last-title');
        if (hdG) {
          var cn1 = hdG.childNodes[1];
          if (cn1) cn1.nodeValue = ' ' + CH_GAMES_NAMES[ng] + ' ';
        }
        dlg.querySelector('h3').textContent = '小游戏设置';
        chRenderGamesBody(card);
        var gstS = card.querySelector('.ch-games-stage');
        if (gstS && gstS.__chGame && gstS.__chGame.fit) gstS.__chGame.fit();
        if (window.chGames) window.chGames.fit();
      }
      function switchSet(nt) {
        if (!CH_SET_META[nt]) return;
        card.dataset.set = nt;
        var cid = card.dataset.cardId || '';
        var saved = chGridCards[cid] || {};
        saved.set = nt;
        chGridCards[cid] = saved;
        chGridSave();
        var hd = card.querySelector('.mla-last-title');
        var meta = CH_SET_META[nt];
        if (hd) {
          var ic = hd.querySelector('i');
          if (ic) ic.className = 'fa-solid ' + meta.icon;
          var c1 = hd.childNodes[1];
          if (c1) c1.nodeValue = ' ' + meta.name + ' ';
        }
        dlg.querySelector('h3').textContent = meta.name + '设置';
        chRenderSettingBody(card);
      }
      ibtn.addEventListener('click', function (e) {
        e.stopPropagation();
        posMenu();
        imenu.style.display = menuVisible() ? 'none' : 'block';
      });
      imenu.addEventListener('click', function (e) {
        var opt = e.target.closest ? e.target.closest('.ip-selector-opt') : null;
        if (!opt) return;
        if (isCmd) {
          var nsh2 = opt.getAttribute('data-shell');
          if (!CH_SHELL_NAMES[nsh2]) return;
          switchShell(nsh2);
          ibtn.querySelector('.ip-selector-val').textContent = CH_SHELL_NAMES[nsh2];
          var oss = imenu.querySelectorAll('.ip-selector-opt');
          for (var ish = 0; ish < oss.length; ish++) oss[ish].classList.toggle('active', oss[ish] === opt);
          imenu.style.display = 'none';
          return;
        }
        if (isGames) {
          var ng2 = opt.getAttribute('data-game');
          if (!CH_GAMES_NAMES[ng2]) return;
          switchGame(ng2);
          ibtn.querySelector('.ip-selector-val').textContent = CH_GAMES_NAMES[ng2];
          var osg = imenu.querySelectorAll('.ip-selector-opt');
          for (var ig = 0; ig < osg.length; ig++) osg[ig].classList.toggle('active', osg[ig] === opt);
          imenu.style.display = 'none';
          return;
        }
        var nt = opt.getAttribute('data-set');
        if (!CH_SET_META[nt]) return;
        switchSet(nt);
        ibtn.querySelector('.ip-selector-val').textContent = CH_SET_META[nt].name;
        var os = imenu.querySelectorAll('.ip-selector-opt');
        for (var i = 0; i < os.length; i++) os[i].classList.toggle('active', os[i] === opt);
        imenu.style.display = 'none';
      });
      document.addEventListener('click', function (e) {
        if (!ipw.contains(e.target) && !imenu.contains(e.target)) imenu.style.display = 'none';
      });
    }
    var mfxw = dlg.querySelector('.ch-music-fx-ipw');
    var mfxMenu = null;
    if (mfxw) {
      var mfxBtn = mfxw.querySelector('.ip-selector-btn');
      mfxMenu = document.createElement('div');
      mfxMenu.className = 'ip-selector-menu ch-cfg-float-menu';
      mfxMenu.style.display = 'none';
      for (var fxk in CH_MUSIC_FX) {
        var fxo = document.createElement('div');
        fxo.className = 'ip-selector-opt' + (fxk === chMusicFxOf(card) ? ' active' : '');
        fxo.setAttribute('data-fx', fxk);
        fxo.textContent = CH_MUSIC_FX[fxk];
        mfxMenu.appendChild(fxo);
      }
      document.body.appendChild(mfxMenu);
      mfxBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var r = mfxBtn.getBoundingClientRect();
        mfxMenu.style.position = 'fixed';
        mfxMenu.style.top = (r.bottom + 4) + 'px';
        mfxMenu.style.left = r.left + 'px';
        mfxMenu.style.width = Math.max(r.width, 120) + 'px';
        mfxMenu.style.maxHeight = '200px';
        mfxMenu.style.overflowY = 'auto';
        mfxMenu.style.display = mfxMenu.style.display === 'none' ? 'block' : 'none';
      });
      mfxMenu.addEventListener('click', function (e) {
        var opt = e.target.closest ? e.target.closest('.ip-selector-opt') : null;
        if (!opt) return;
        var fv = opt.getAttribute('data-fx');
        if (!CH_MUSIC_FX[fv]) return;
        var cidFx = card.dataset.cardId || '';
        var sFx = chGridCards[cidFx] || {};
        sFx.musicFx = fv;
        chGridCards[cidFx] = sFx;
        chGridSave();
        mfxBtn.querySelector('.ip-selector-val').textContent = CH_MUSIC_FX[fv];
        var ofx = mfxMenu.querySelectorAll('.ip-selector-opt');
        for (var i3 = 0; i3 < ofx.length; i3++) ofx[i3].classList.toggle('active', ofx[i3] === opt);
        mfxMenu.style.display = 'none';
        chRenderMusicBody(card);
      });
      document.addEventListener('click', function (e) {
        if (mfxMenu && !mfxw.contains(e.target) && !mfxMenu.contains(e.target)) mfxMenu.style.display = 'none';
      });
    }
    var qlMenu = null;
    var qlw = dlg.querySelector('.ch-quik-layout-ipw');
    if (qlw) {
      var qlBtn = qlw.querySelector('.ip-selector-btn');
      var qnCfg2 = chQuikCount(card);
      var qSavedCfg = chGridCards[card.dataset.cardId] || {};
      var qlCur2 = qSavedCfg.quikLayout || 'auto';
      if (qlCur2 !== 'auto' && CH_QUIK_LAYOUTS[qnCfg2].indexOf(qlCur2) < 0) qlCur2 = 'auto';
      qlMenu = document.createElement('div');
      qlMenu.className = 'ip-selector-menu ch-cfg-float-menu';
      qlMenu.style.display = 'none';
      var qlKeys = ['auto'].concat(CH_QUIK_LAYOUTS[qnCfg2]);
      for (var qli = 0; qli < qlKeys.length; qli++) {
        var qlo = document.createElement('div');
        qlo.className = 'ip-selector-opt' + (qlKeys[qli] === qlCur2 ? ' active' : '');
        qlo.setAttribute('data-layout', qlKeys[qli]);
        qlo.textContent = chQuikLayoutLabel(qlKeys[qli]);
        qlMenu.appendChild(qlo);
      }
      document.body.appendChild(qlMenu);
      qlBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var r = qlBtn.getBoundingClientRect();
        qlMenu.style.position = 'fixed';
        qlMenu.style.top = (r.bottom + 4) + 'px';
        qlMenu.style.left = r.left + 'px';
        qlMenu.style.width = Math.max(r.width, 140) + 'px';
        qlMenu.style.maxHeight = '220px';
        qlMenu.style.overflowY = 'auto';
        qlMenu.style.display = qlMenu.style.display === 'none' ? 'block' : 'none';
      });
      qlMenu.addEventListener('click', function (e) {
        var opt = e.target.closest ? e.target.closest('.ip-selector-opt') : null;
        if (!opt) return;
        var lv = opt.getAttribute('data-layout');
        if (lv !== 'auto' && CH_QUIK_LAYOUTS[qnCfg2].indexOf(lv) < 0) return;
        var cidQ = card.dataset.cardId || '';
        var sQ = chGridCards[cidQ] || {};
        sQ.quikLayout = lv;
        chGridCards[cidQ] = sQ;
        chGridSave();
        qlBtn.querySelector('.ip-selector-val').textContent = chQuikLayoutLabel(lv);
        var oq = qlMenu.querySelectorAll('.ip-selector-opt');
        for (var iq = 0; iq < oq.length; iq++) oq[iq].classList.toggle('active', oq[iq] === opt);
        qlMenu.style.display = 'none';
        chQuikRelayout(card);
      });
      document.addEventListener('click', function (e) {
        if (qlMenu && !qlw.contains(e.target) && !qlMenu.contains(e.target)) qlMenu.style.display = 'none';
      });
    }
    var calcMenu = null;
    var calcw = dlg.querySelector('.ch-calc-type-ipw');
    if (calcw) {
      var calcBtn = calcw.querySelector('.ip-selector-btn');
      calcMenu = document.createElement('div');
      calcMenu.className = 'ip-selector-menu ch-cfg-float-menu';
      calcMenu.style.display = 'none';
      var ctNow = chCalcType(card);
      for (var ctk in CH_CALC_TYPES) {
        var cto = document.createElement('div');
        cto.className = 'ip-selector-opt' + (ctk === ctNow ? ' active' : '');
        cto.setAttribute('data-ctype', ctk);
        cto.textContent = CH_CALC_TYPES[ctk];
        calcMenu.appendChild(cto);
      }
      document.body.appendChild(calcMenu);
      calcBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var r = calcBtn.getBoundingClientRect();
        calcMenu.style.position = 'fixed';
        calcMenu.style.top = (r.bottom + 4) + 'px';
        calcMenu.style.left = r.left + 'px';
        calcMenu.style.width = Math.max(r.width, 130) + 'px';
        calcMenu.style.maxHeight = '220px';
        calcMenu.style.overflowY = 'auto';
        calcMenu.style.display = calcMenu.style.display === 'none' ? 'block' : 'none';
      });
      calcMenu.addEventListener('click', function (e) {
        var opt = e.target.closest ? e.target.closest('.ip-selector-opt') : null;
        if (!opt) return;
        var nct = opt.getAttribute('data-ctype');
        if (!CH_CALC_TYPES[nct]) return;
        var cidC = card.dataset.cardId || '';
        var sC = chGridCards[cidC] || {};
        sC.calcType = nct;
        chGridCards[cidC] = sC;
        chGridSave();
        calcBtn.querySelector('.ip-selector-val').textContent = CH_CALC_TYPES[nct];
        var ocs = calcMenu.querySelectorAll('.ip-selector-opt');
        for (var ict = 0; ict < ocs.length; ict++) ocs[ict].classList.toggle('active', ocs[ict] === opt);
        calcMenu.style.display = 'none';
        chRenderCalcBody(card);
        chCalcRelayout(card);
      });
      document.addEventListener('click', function (e) {
        if (calcMenu && !calcw.contains(e.target) && !calcMenu.contains(e.target)) calcMenu.style.display = 'none';
      });
    }
    var qtMenu = null;
    var qtw = dlg.querySelector('.ch-qtools-layout-ipw');
    if (qtw) {
      var qtBtn = qtw.querySelector('.ip-selector-btn');
      qtMenu = document.createElement('div');
      qtMenu.className = 'ip-selector-menu ch-cfg-float-menu';
      qtMenu.style.display = 'none';
      var qtlNow = chQtoolsLayout(card);
      for (var qtk in CH_QTOOLS_LAYOUTS) {
        var qto = document.createElement('div');
        qto.className = 'ip-selector-opt' + (qtk === qtlNow ? ' active' : '');
        qto.setAttribute('data-qtlayout', qtk);
        qto.textContent = CH_QTOOLS_LAYOUTS[qtk];
        qtMenu.appendChild(qto);
      }
      document.body.appendChild(qtMenu);
      qtBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var r = qtBtn.getBoundingClientRect();
        qtMenu.style.position = 'fixed';
        qtMenu.style.top = (r.bottom + 4) + 'px';
        qtMenu.style.left = r.left + 'px';
        qtMenu.style.width = Math.max(r.width, 150) + 'px';
        qtMenu.style.maxHeight = '220px';
        qtMenu.style.overflowY = 'auto';
        qtMenu.style.display = qtMenu.style.display === 'none' ? 'block' : 'none';
      });
      qtMenu.addEventListener('click', function (e) {
        var opt = e.target.closest ? e.target.closest('.ip-selector-opt') : null;
        if (!opt) return;
        var nqt = opt.getAttribute('data-qtlayout');
        if (!CH_QTOOLS_LAYOUTS[nqt]) return;
        var cidQ2 = card.dataset.cardId || '';
        var sQ2 = chGridCards[cidQ2] || {};
        sQ2.qtLayout = nqt;
        chGridCards[cidQ2] = sQ2;
        chGridSave();
        qtBtn.querySelector('.ip-selector-val').textContent = CH_QTOOLS_LAYOUTS[nqt];
        var oqt = qtMenu.querySelectorAll('.ip-selector-opt');
        for (var iqt = 0; iqt < oqt.length; iqt++) oqt[iqt].classList.toggle('active', oqt[iqt] === opt);
        qtMenu.style.display = 'none';
        chRenderQtoolsBody(card);
      });
      document.addEventListener('click', function (e) {
        if (qtMenu && !qtw.contains(e.target) && !qtMenu.contains(e.target)) qtMenu.style.display = 'none';
      });
    }
    function close() {
      if (isAi) {
        var nb2 = dlg.querySelector('.ch-ai-cfg-base');
        var nk2 = dlg.querySelector('.ch-ai-cfg-key');
        var nm2 = dlg.querySelector('.ch-ai-cfg-model');
        var np2 = dlg.querySelector('.ch-ai-cfg-prompt');
        var nr2 = dlg.querySelector('.ch-ai-cfg-maxrounds');
        var ncfg = chAiLoadCfg();
        if (nb2 && nb2.value.trim()) ncfg.base_url = nb2.value.trim();
        if (nk2 && nk2.value.trim()) ncfg.api_key = nk2.value.trim();
        if (nm2 && nm2.value.trim()) ncfg.model = nm2.value.trim();
        ncfg.prompt = (np2 ? np2.value : '') || '';
        ncfg.maxRounds = nr2 ? (parseInt(nr2.value, 10) > 0 ? parseInt(nr2.value, 10) : 5) : 5;
        chAiSaveCfg(ncfg);
      }
      if (imenu) { imenu.remove(); imenu = null; }
      if (mfxMenu) { mfxMenu.remove(); mfxMenu = null; }
      if (qlMenu) { qlMenu.remove(); qlMenu = null; }
      if (calcMenu) { calcMenu.remove(); calcMenu = null; }
      if (qtMenu) { qtMenu.remove(); qtMenu = null; }
      document.removeEventListener('keydown', onKey);
      ov.classList.remove('show');
      setTimeout(function () {
        if (ov && ov.parentNode) ov.remove();
      }, 200);
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    rg.addEventListener('input', function () { apply(parseInt(rg.value, 10) || 100); });
    dlg.querySelector('#ch-config-close').addEventListener('click', close);
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    document.addEventListener('keydown', onKey);
  }

  function mcLaunch(rec, card, btn) {
    // 与启动器 launchVersion 一致的启动参数组装
    var vid = rec && rec.version, folder = rec && rec.folder;
    if (!vid || !folder) { toast('提示', '暂无启动记录，请先在启动器中启动一次', 'warning', 3000, false); return; }
    var isOnline = false, uname = '', pid = '', atk = '';
    try {
      if (localStorage.getItem('mcAccountTab') === 'microsoft') {
        var prof = JSON.parse(localStorage.getItem('mcMsProfile') || 'null');
        if (prof && prof.username) { isOnline = true; uname = prof.username; pid = prof.id || ''; atk = prof.accessToken || ''; }
      }
    } catch (e) {}
    if (!uname) uname = localStorage.getItem('mcOfflineName') || '';
    if (!uname) { toast('提示', '请先设置离线玩家名或登录正版账户', 'warning', 4000, true); return; }
    if (!API.mcLaunchInstance) return;
    toast('启动中', '正在启动 ' + vid + ' ...', 'info', 3000, false);
    API.mcLaunchInstance({ folderPath: folder, versionId: vid, username: uname, isOnline: isOnline, profileId: pid, accessToken: atk }).then(function (res) {
      if (res && res.ok) {
        var nr = { folder: folder, version: vid, time: Date.now() };
        try { localStorage.setItem('mcLastLaunch', JSON.stringify(nr)); } catch (e) {}
        try {
          var lts = JSON.parse(localStorage.getItem('mcLaunchTimes') || '{}') || {};
          lts[String(folder) + '|' + String(vid)] = Date.now();
          localStorage.setItem('mcLaunchTimes', JSON.stringify(lts));
        } catch (e) {}
        chCardSet(card, nr);
      } else if (!(typeof window.mlaHandleLaunchNeedJava === 'function' && window.mlaHandleLaunchNeedJava(res, function () { mcLaunch(rec, card, btn); }))) {
        toast('启动失败', (res && res.msg) || '未知错误', 'error', 5000, true);
      }
    });
  }
  function mcLastJson() {
    try { return JSON.parse(localStorage.getItem('mcLastLaunch') || 'null'); } catch (e) { return null; }
  }
  function chLaunch(card, btn) { mcLaunch(card ? chCardRec(card) : mcLastJson(), card, btn); }
  function chEnsurePc() {
    var pc = document.getElementById('ch-pick-wrap');
    if (pc) return pc;
    pc = document.createElement('div');
    pc.className = 'ch-pick-wrap';
    pc.id = 'ch-pick-wrap';
    var appEl = document.getElementById('app');
    var host = (document.body.classList.contains('demo-auto-3d') && appEl) ? appEl : document.body;
    host.appendChild(pc);
    return pc;
  }
  function chPickInstance(btn) {
    var card = btn && btn.closest ? btn.closest('.ch-grid-card') : null;
    var rec = card ? chCardRec(card) : mcLastJson();
    if (!rec || !rec.folder) { toast('提示', '暂无启动记录，无法修改实例', 'warning', 3000, false); return; }
    if (!API.mcReadInstances) return;
    var curVid = rec.version || '';
    API.mcReadInstances(rec.folder).then(function (res) {
      var old = document.getElementById('mla-last-picker');
      if (old) old.remove();
      if (!res || !res.length) { toast('提示', '未找到实例', 'info', 3000, false); return; }
      var wrap = document.createElement('div');
      wrap.id = 'mla-last-picker';
      wrap.className = 'mla-last-picker';
      var html = '';
      for (var i = 0; i < res.length; i++) {
        var v = res[i] && res[i].id ? String(res[i].id) : '';
        if (!v) continue;
        var on = (v === curVid) ? ' active' : '';
        html += '<div class="mla-last-pick-item' + on + '" data-vid="' + chEsc(v) + '"><i class="fa-solid fa-cube"></i><span>' + chEsc(v) + '</span>' + (on ? '<i class="fa-solid fa-check"></i>' : '') + '</div>';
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
        wrap.remove();
        var nr = { folder: rec.folder, version: v, time: chLastTime(rec.folder, v) };
        try { localStorage.setItem('mcLastLaunch', JSON.stringify(nr)); } catch (ex) {}
        chCardSet(card, nr);
        chRefreshLast(card);
        toast('已修改', '下次启动将使用 ' + v, 'success', 3000, false);
      });
    }).catch(function () {});
  }
  function chEsc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function chRefreshLast(card) {
    if (card && card.dataset.type !== 'mc-last') card = null;
    var list = card ? [card] : Array.prototype.slice.call((root() || document).querySelectorAll('.ch-grid-card[data-type="mc-last"]'));
    for (var i = 0; i < list.length; i++) {
      if (!list[i]) continue;
      var sz = chGridSize(list[i]);
      chRenderMcLastBody(list[i], sz.w, sz.h);
    }
  }
  function chOpenGlobalCardCfg() {
    if (document.getElementById('ch-global-card-cfg')) return;
    var gc = chGlobalCardCfg();
    var t0 = gc.titleScale !== undefined ? Math.round(gc.titleScale * 100) : 100;
    var s0 = gc.cardScale !== undefined ? Math.round(gc.cardScale * 100) : 100;
    var ov = document.createElement('div');
    ov.className = 'modal-overlay';
    ov.id = 'ch-global-card-cfg';
    var dlg = document.createElement('div');
    dlg.className = 'modal-content';
    dlg.style.minWidth = '380px';
    dlg.style.maxWidth = '460px';
    dlg.innerHTML =
      '<h3>全局自定义卡片</h3>' +
      '<div class="ch-config-body">' +
        '<div class="ch-config-row"><span>自定义卡片标题栏文本缩放</span><input type="range" min="50" max="200" step="5" class="ch-config-range ch-gc-title" value="' + t0 + '"><span class="ch-config-val ch-gc-title-v">' + t0 + '%</span></div>' +
        '<div class="ch-config-row"><span>自定义卡片缩放</span><input type="range" min="50" max="200" step="5" class="ch-config-range ch-gc-card" value="' + s0 + '"><span class="ch-config-val ch-gc-card-v">' + s0 + '%</span></div>' +
        '<div style="font-size:12px;opacity:.6;">卡片缩放在各卡片原有缩放基础上叠加</div>' +
      '</div>' +
      '<div class="modal-actions"><button type="button" class="btn btn-outline" id="ch-gc-close">关闭</button></div>';
    ov.appendChild(dlg);
    document.body.appendChild(ov);
    ov.classList.add('show');
    var tr = dlg.querySelector('.ch-gc-title');
    var trv = dlg.querySelector('.ch-gc-title-v');
    var cr = dlg.querySelector('.ch-gc-card');
    var crv = dlg.querySelector('.ch-gc-card-v');
    function apply() {
      var cfg = {
        titleScale: (parseInt(tr.value, 10) || 100) / 100,
        cardScale: (parseInt(cr.value, 10) || 100) / 100
      };
      chGlobalCardCfgSave(cfg);
      trv.textContent = tr.value + '%';
      crv.textContent = cr.value + '%';
      chRefreshAllScales();
    }
    tr.addEventListener('input', apply);
    cr.addEventListener('input', apply);
    function close() {
      document.removeEventListener('keydown', onKey);
      ov.classList.remove('show');
      setTimeout(function () { if (ov.parentNode) ov.remove(); }, 200);
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    dlg.querySelector('#ch-gc-close').addEventListener('click', close);
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    document.addEventListener('keydown', onKey);
  }
  function chOpenPicker(btn) {
    var pc = chEnsurePc();
    pc.innerHTML = '';
    pc.classList.add('show');
    var tt = document.createElement('div');
    tt.className = 'ch-pick-title';
    tt.textContent = '添加卡片';
    pc.appendChild(tt);
    function pcItem(icon, name, vid, fn) {
      var r = document.createElement('div');
      r.className = 'ch-pick-item';
      r.innerHTML = '<i class="fa-solid ' + icon + '"></i><span class="ch-pick-name">' + name + '</span>' + (vid ? '<span class="ch-pick-vid">' + vid + '</span>' : '');
      r.addEventListener('click', fn);
      return r;
    }
    function pcGroup(icon, name, items) {
      var r = document.createElement('div');
      r.className = 'ch-pick-item ch-pick-expand';
      r.innerHTML = '<i class="fa-solid ' + icon + '"></i><span class="ch-pick-name">' + name + '</span><span class="ch-pick-state ch-pick-toggle"><i class="fa-solid fa-chevron-down"></i></span>';
      var pane = null;
      r.addEventListener('click', function () {
        if (pane) {
          r.parentNode.removeChild(pane);
          pane = null;
          r.classList.remove('expanded');
          chRenderPcPos(btn);
          return;
        }
        var box = document.createElement('div');
        box.className = 'ch-pick-sub';
        for (var gi = 0; gi < items.length; gi++) (function (info) {
          var sr = document.createElement('div');
          sr.className = 'ch-pick-item ch-pick-subitem';
          sr.innerHTML = '<i class="fa-solid ' + info[1] + '"></i><span class="ch-pick-name">' + info[0] + '</span>' + (info[2] ? '<span class="ch-pick-vid">' + info[2] + '</span>' : '');
          sr.addEventListener('click', function () { info[3](); chRemovePcSub(pc); chRenderPcPos(btn); });
          box.appendChild(sr);
        })(items[gi]);
        pane = box;
        r.parentNode.insertBefore(box, r.nextSibling);
        r.classList.add('expanded');
        chRenderPcPos(btn);
      });
      return r;
    }
    pc.appendChild(pcItem('fa-cloud-sun', '天气', '7天天气预报曲线', function () { chAddWeatherCard(); chHidePc(); chRenderPcPos(btn); }));
    pc.appendChild(pcItem('fa-calendar-days', '日历', '月历视图，今天高亮，可翻月', function () { chAddCalendarCard(); chHidePc(); chRenderPcPos(btn); }));
    pc.appendChild(pcItem('fa-calendar-days', '倒计日', '目标日期倒计时', function () { chAddCountdownCard(); chHidePc(); chRenderPcPos(btn); }));
    pc.appendChild(pcItem('fa-globe', '浏览器', '独立浏览器页面，多标签', function () { chAddBrowserCard(); chHidePc(); chRenderPcPos(btn); }));
    pc.appendChild(pcItem('fa-music', '音乐播放器', '捕获浏览器中正在播放的音频', function () { chAddMusicCard(); chHidePc(); chRenderPcPos(btn); }));
    pc.appendChild(pcGroup('fa-bolt', '快速启动', [
      ['快速启动（4 个）', 'fa-bolt', '2×2 / 1×4 / 4×1 自适应', function () { chAddQuickCard(4); }],
      ['快速启动（8 个）', 'fa-bolt', '1×8 / 8×1 / 2×4 / 4×2 自适应', function () { chAddQuickCard(8); }],
      ['快速启动（10 个）', 'fa-bolt', '1×10 / 10×1 / 2×5 / 5×2 自适应', function () { chAddQuickCard(10); }],
      ['快速启动（12 个）', 'fa-bolt', '1×12 / 2×6 / 3×4 等 6 种排列', function () { chAddQuickCard(12); }],
      ['快速启动（16 个）', 'fa-bolt', '1×16 / 2×8 / 4×4 等自适应', function () { chAddQuickCard(16); }]
    ]));
    pc.appendChild(pcGroup('fa-toolbox', '工具', [
      ['计算器', 'fa-calculator', '多种计算器，默认常规计算器', function () { chAddCalcCard(); chHidePc(); chRenderPcPos(btn); }],
      ['快捷小工具', 'fa-toolbox', '捕获截图 / 远程协助等快捷入口，支持 1×1 / 1×4 / 4×1', function () { chAddQtoolsCard(); chHidePc(); chRenderPcPos(btn); }]
    ]));
    pc.appendChild(pcItem('fa-robot', 'AI智能体', '与AI智能体对话', function () { chAddAiCard(); chHidePc(); chRenderPcPos(btn); }));
    pc.appendChild(pcItem('fa-note-sticky', '便签', '随手记录文本内容', function () { chAddMemoCard(); chHidePc(); chRenderPcPos(btn); }));
    pc.appendChild(pcItem('fa-lightbulb', '你知道吗', '随机冷知识，随机字体', function () { chAddTipCard(); chHidePc(); chRenderPcPos(btn); }));
    pc.appendChild(pcItem('fa-gauge-high', '系统资源', 'CPU / 内存 / 磁盘 / 网络', function () { chAddSysCard(); chHidePc(); chRenderPcPos(btn); }));
    pc.appendChild(pcItem('fa-server', '服务管理', '自建服务启停与端口检测', function () { chAddSvcCard(); chHidePc(); chRenderPcPos(btn); }));
    pc.appendChild(pcItem('fa-clone', '桌面分身', '桌面分身控制面板，黑色背景', function () { chAddDesktopCloneCard(); chHidePc(); chRenderPcPos(btn); }));
    pc.appendChild(pcGroup('fa-gamepad', 'Minecraft启动器', [
      ['Minecraft快速启动卡片', 'fa-bolt', '最近一次启动的版本', function () { chAddMcLastCard(); }],
      ['Minecraft账户', 'fa-user', '离线 / Microsoft 账户', function () { chAddMcAccountCard(); }]
    ]));
    pc.appendChild(pcGroup('fa-folder-open', '作业与素材', [
      ['作业文件夹', 'fa-folder-tree', '作业目录树', function () { chAddWorkCard(); }],
      ['素材库', 'fa-box-archive', '素材目录树', function () { chAddResourceCard(); }],
      ['搜索作业', 'fa-magnifying-glass', '搜索其他人的作业', function () { chAddSearchCard(); }]
    ]));
    pc.appendChild(pcGroup('fa-terminal', '命令行', [
      ['CMD', 'fa-terminal', '本地 cmd 命令终端', function () { chAddCmdCard(false, 'cmd'); }],
      ['PowerShell', 'fa-terminal', '本地 PowerShell 命令终端', function () { chAddCmdCard(false, 'powershell'); }]
    ]));
    var setItems = [];
    for (var sk in CH_SET_META) (function (ssk, sm) {
      setItems.push([sm.name, sm.icon, sm.desc, function () { chAddSettingCard(ssk); }]);
    })(sk, CH_SET_META[sk]);
    pc.appendChild(pcGroup('fa-gamepad', '小游戏', [
      ['2048', 'fa-table-cells', '数字合成小游戏', function () { chAddGamesCard('2048', true); }],
      ['井字棋', 'fa-hashtag', '经典三行三列对弈', function () { chAddGamesCard('ttt', true); }],
      ['循环井字棋', 'fa-circle-notch', '', function () { chAddGamesCard('lttt', true); }],
      ['合成', 'fa-merge', '方糖合成小游戏', function () { chAddGamesCard('mrg', true); }],
      ['扫雷', 'fa-bomb', '经典扫雷，右键插旗', function () { chAddGamesCard('ms', true); }]
    ]));
    setItems.push(['全局自定义卡片', 'fa-sliders', '标题栏文本缩放与卡片整体缩放', function () { chOpenGlobalCardCfg(); }]);
    pc.appendChild(pcGroup('fa-gear', '个性化', setItems));
    chRenderPcPos(btn);
  }
  function chRemovePcSub(pc) {
    if (pc) {
      var subs = pc.querySelectorAll('.ch-pick-sub');
      for (var i = 0; i < subs.length; i++) {
        if (subs[i].parentNode) subs[i].parentNode.removeChild(subs[i]);
      }
      var exps = pc.querySelectorAll('.ch-pick-expand.expanded');
      for (var j = 0; j < exps.length; j++) exps[j].classList.remove('expanded');
      pc.classList.remove('expanded');
    }
    chHidePc();
  }
  function chRenderPcPos(btn) {
    var pc = chEnsurePc();
    if (btn) pc._anchorBtn = btn;
    var appEl = document.getElementById('app');
    if (appEl && pc.parentElement === appEl) {
      var vwA = appEl.clientWidth || window.innerWidth;
      var vhA = appEl.clientHeight || window.innerHeight;
      var wA = Math.min(pc.offsetWidth || 320, vwA - 16);
      var hA = pc.offsetHeight;
      pc.style.left = Math.max(8, vwA - wA - 8) + 'px';
      pc.style.top = Math.max(8, vhA - 8 - 48 - 8 - hA) + 'px';
      return;
    }
    var vw = document.documentElement.clientWidth || window.innerWidth;
    var vh = document.documentElement.clientHeight || window.innerHeight;
    var w = Math.min(pc.offsetWidth || 320, vw - 16);
    var h = pc.offsetHeight;
    var r = btn.getBoundingClientRect();
    var left = Math.max(8, vw - w - 8);
    var top = r.top - h - 8;
    if (top < 8) top = 8;
    pc.style.left = left + 'px';
    pc.style.top = top + 'px';
  }
  if (!window._chPcResizeBound) {
    window._chPcResizeBound = true;
    window.addEventListener('resize', function () {
      var pc = document.getElementById('ch-pick-wrap');
      if (pc && pc.classList.contains('show') && pc._anchorBtn) { try { chRenderPcPos(pc._anchorBtn); } catch (e) {} }
    });
  }
  function chHidePc() {
    var pc = document.getElementById('ch-pick-wrap');
    if (pc) pc.classList.remove('show');
  }
  function chCardsAdd(id) {
    var arr = [];
    try { arr = JSON.parse(localStorage.getItem('chCardsAdded') || '[]') || []; } catch (e) {}
    if (arr.indexOf(id) < 0) arr.push(id);
    try { localStorage.setItem('chCardsAdded', JSON.stringify(arr)); } catch (e) {}
  }
  function chRemoveCard(card) {
    if (!card) return;
    if (card.dataset.type === 'games' && window.chGames) {
      var rmg = card.dataset.gid;
      var rst = card.querySelector('.ch-games-stage');
      if (window.chGames.detachByHost) window.chGames.detachByHost(rst);
      else window.chGames.detach();
      if (rmg && rmg !== '2048' && root()) {
        var cs2 = root().querySelectorAll('.ch-grid-card[data-type="games"][data-gid="' + rmg + '"]');
        for (var k2 = 0; k2 < cs2.length; k2++) {
          if (cs2[k2] === card) continue;
          var cst2 = cs2[k2].querySelector('.ch-games-stage');
          if (cst2) { window.chGames.open(rmg, cst2); break; }
        }
      }
    }
    var cid = card.dataset.cardId || '';
    if (card.dataset.type === 'cmd' && chCmdState[cid]) {
      var api2 = window.electronAPI || API;
      if (api2 && api2.shellClose) { try { api2.shellClose({ shellId: chCmdState[cid].shellId }); } catch (e) {} }
      try { if (chCmdState[cid].term) chCmdState[cid].term.dispose(); } catch (e) {}
      try { if (chCmdState[cid].ro) chCmdState[cid].ro.disconnect(); } catch (e) {}
      chCmdState[cid] = null;
    }
    if (card.dataset.type === 'sys' && card.__sysTimer) { clearInterval(card.__sysTimer); card.__sysTimer = null; }
    if (card.dataset.type === 'svc' && card.__svcTimer) { clearInterval(card.__svcTimer); card.__svcTimer = null; }
    if (card.dataset.type === 'countdown' && card.__cdTimer) { clearInterval(card.__cdTimer); card.__cdTimer = null; }
    if (card.dataset.type === 'music' && card.__msTimer) { clearInterval(card.__msTimer); card.__msTimer = null; }
    if (card.dataset.type === 'calc' && cid && chCalcStates[cid]) { delete chCalcStates[cid]; }
    card.parentNode && card.parentNode.removeChild(card);
    if (cid && chGridCards[cid]) { delete chGridCards[cid]; chGridSave(); }
    var arr = [];
    try { arr = JSON.parse(localStorage.getItem('chCardsAdded') || '[]') || []; } catch (e) {}
    var idx = arr.indexOf(cid);
    if (idx >= 0) { arr.splice(idx, 1); try { localStorage.setItem('chCardsAdded', JSON.stringify(arr)); } catch (e) {} }
    if (cid && cid.indexOf('mc-last') === 0) { try { localStorage.removeItem('chLast_' + cid); } catch (e) {} }
    toast('已移除卡片', '卡片已移除', 'info');
  }
  function chRefreshAccounts() {
    var grid = root();
    if (!grid) return;
    var list = grid.querySelectorAll('.ch-grid-card[data-type="mc-account"]');
    for (var i = 0; i < list.length; i++) chRenderMcAccountBody(list[i]);
    try { window.dispatchEvent(new Event('mcAccountChanged')); } catch (e) {}
  }
  function chRestoreCards() {
    var arr = [];
    try { arr = JSON.parse(localStorage.getItem('chCardsAdded') || '[]') || []; } catch (e) {}
    for (var i = 0; i < arr.length; i++) {
      var cid = arr[i];
      if (!cid) continue;
      if (cid.indexOf('mc-last') === 0 && !document.getElementById('ch-card-' + cid)) chMakeLastCard(cid, true);
      else if (cid.indexOf('mc-account') === 0 && !document.getElementById('ch-card-' + cid)) chMakeAccountCard(cid, true);
      else if (cid.indexOf('work-tree') === 0 && !document.getElementById('ch-card-' + cid)) chMakeWorkCard(cid, true);
      else if (cid.indexOf('resource-tree') === 0 && !document.getElementById('ch-card-' + cid)) chMakeResourceCard(cid, true);
      else if (cid.indexOf('search-') === 0 && !document.getElementById('ch-card-' + cid)) chMakeSearchCard(cid, true);
      else if (cid.indexOf('games-') === 0 && !document.getElementById('ch-card-' + cid)) chMakeGamesCard(cid, (chGridCards[cid] || {}).gid, true);
      else if (cid.indexOf('browser-') === 0 && !document.getElementById('ch-card-' + cid)) chMakeBrowserCard(cid, true);
      else if (cid.indexOf('music-') === 0 && !document.getElementById('ch-card-' + cid)) chMakeMusicCard(cid, true);
      else if (cid.indexOf('sys-') === 0 && !document.getElementById('ch-card-' + cid)) chMakeSysCard(cid, true);
      else if (cid.indexOf('ai-') === 0 && !document.getElementById('ch-card-' + cid)) chMakeAiCard(cid, true);
      else if (cid.indexOf('weather-') === 0 && !document.getElementById('ch-card-' + cid)) chMakeWeatherCard(cid, true);
      else if (cid.indexOf('calendar-') === 0 && !document.getElementById('ch-card-' + cid)) chMakeCalendarCard(cid, true);
      else if (cid.indexOf('countdown-') === 0 && !document.getElementById('ch-card-' + cid)) chMakeCountdownCard(cid, true);
      else if (cid.indexOf('memo-') === 0 && !document.getElementById('ch-card-' + cid)) chMakeMemoCard(cid, true);
      else if (cid.indexOf('tip-') === 0 && !document.getElementById('ch-card-' + cid)) chMakeTipCard(cid, true);
      else if (cid.indexOf('cmd-') === 0 && !document.getElementById('ch-card-' + cid)) chMakeCmdCard(cid, true);
      else if (cid.indexOf('quik-') === 0 && !document.getElementById('ch-card-' + cid)) chMakeQuickCard(cid, true);
      else if (cid.indexOf('calc-') === 0 && !document.getElementById('ch-card-' + cid)) chMakeCalcCard(cid, true);
      else if (cid.indexOf('qtools-') === 0 && !document.getElementById('ch-card-' + cid)) chMakeQtoolsCard(cid, true);
      else if (cid.indexOf('svc-') === 0 && !document.getElementById('ch-card-' + cid)) chMakeSvcCard(cid, true);
      else if (cid.indexOf('desktop-clone-') === 0 && !document.getElementById('ch-card-' + cid)) chMakeDesktopCloneCard(cid, true);
      else if (cid.indexOf('opacity-') === 0) {
        if (!document.getElementById('ch-card-' + cid)) chMakeSettingCard(cid, 'opacity', true);
      }
      else if (cid.indexOf('setting-') === 0 && !document.getElementById('ch-card-' + cid)) {
        chMakeSettingCard(cid, (chGridCards[cid] || {}).set || 'opacity', true);
      }
    }
  }
  function chUpdateEmpty() {
    var grid = root();
    if (!grid) return;
    var tip = document.getElementById('ch-empty-tip');
    var cnt = grid.querySelectorAll('.ch-grid-card').length;
    if (cnt === 0) {
      if (!tip) {
        tip = document.createElement('div');
        tip.id = 'ch-empty-tip';
        tip.className = 'ch-empty-tip';
        tip.innerHTML = '当前还没有添加任何卡片...<br>请点击右下角添加卡片以添加卡片哦';
        grid.appendChild(tip);
      }
    } else if (tip && tip.parentNode) {
      tip.parentNode.removeChild(tip);
    }
  }
  function chGridSize(card) {
    var saved = chGridCards[card.dataset.cardId] || {};
    return {
      w: saved.w ? saved.w : (parseInt(card.getAttribute('data-dw') || '2', 10) || 2),
      h: saved.h ? saved.h : (parseInt(card.getAttribute('data-dh') || '2', 10) || 2)
    };
  }
  function chBindGrid() {
    var grid = root();
    if (!grid || grid.dataset.chBound) return;
    grid.dataset.chBound = '1';
    grid.addEventListener('click', function (e) {
      var card = e.target.closest ? e.target.closest('.ch-grid-card') : null;
      chActiveCard = card;
      var rm = e.target.closest ? e.target.closest('.ch-card-remove') : null;
      if (rm) {
        if (card && (card.dataset.type === 'memo' || card.dataset.type === 'countdown')) {
          var rmT = card.dataset.type === 'memo' ? '移除便签' : '移除倒计日';
          var rmM = card.dataset.type === 'memo' ? '确定要移除该便签卡片吗？\n\n移除后便签内的数据将丢失且不可恢复！' : '确定要移除该倒计日卡片吗？\n\n移除后倒计日事件将丢失且不可恢复！';
          showConfirm(rmT, rmM, '移除').then(function (ok) {
            if (ok) chRemoveCard(card);
          });
        } else { chRemoveCard(card); }
        return;
      }
      var qtslot = e.target.closest ? e.target.closest('.ch-qtool-slot') : null;
      if (qtslot && card && card.dataset.type === 'qtools') {
        e.stopPropagation();
        var qtx2 = e.target.closest ? e.target.closest('.ch-quik-x') : null;
        var qti = parseInt(qtslot.getAttribute('data-i'), 10) || 0;
        var qtsaved = chGridCards[card.dataset.cardId] || {};
        var qtarr = Array.isArray(qtsaved.tools) ? qtsaved.tools.slice() : [];
        while (qtarr.length < 4) qtarr.push(null);
        if (qtx2) {
          qtarr[qti] = null;
          qtsaved.tools = qtarr;
          chGridCards[card.dataset.cardId] = qtsaved;
          chGridSave();
          chRenderQtoolsBody(card);
          return;
        }
        if (qtarr[qti] && qtarr[qti].id) { chQtoolRun(qtarr[qti].id); return; }
        chQtoolsOpenPicker(card, qti);
        return;
      }
      var qslot = e.target.closest ? e.target.closest('.ch-quik-slot') : null;
      if (qslot && card && card.dataset.type === 'quik') {
        e.stopPropagation();
        var qx = e.target.closest ? e.target.closest('.ch-quik-x') : null;
        var qId = parseInt(qslot.getAttribute('data-i'), 10);
        var qSaved = chGridCards[card.dataset.cardId] || {};
        var qApps = (qSaved.apps || []).slice();
        var qnClick = chQuikCount(card);
        while (qApps.length < qnClick) qApps.push(null);
        if (qx) {
          qApps[qId] = null;
          qSaved.apps = qApps;
          chGridCards[card.dataset.cardId] = qSaved;
          chGridSave();
          chRenderQuikBody(card);
          return;
        }
        if (qApps[qId]) { chQuickLaunch(qApps[qId]); return; }
        chQuikOpenPicker(card, qId);
        return;
      }
      if (card && card.dataset.type === 'svc') {
        e.stopPropagation();
        var svcEdit = e.target.closest ? e.target.closest('.ch-svc-edit') : null;
        var svcStop = e.target.closest ? e.target.closest('.ch-svc-stop') : null;
        var svcTog = e.target.closest ? e.target.closest('.ch-svc-toggle') : null;
        var svcRst = e.target.closest ? e.target.closest('.ch-svc-restart') : null;
        var svcAdm = e.target.closest ? e.target.closest('.ch-svc-admin') : null;
        var svcAdd = e.target.closest ? e.target.closest('.ch-svc-add') : null;
        if (svcEdit || svcStop || svcTog || svcRst || svcAdm) {
          var svcItem = e.target.closest ? e.target.closest('.ch-svc-item') : null;
          if (svcItem) {
            var svcIdx = parseInt(svcItem.getAttribute('data-idx'), 10);
            var svcCid = card.dataset.cardId || '';
            var svcList = chSvcLoad(svcCid);
            var svcOne = svcList[svcIdx];
            if (svcEdit) {
              chSvcEditDlg(card, svcIdx);
            } else if (svcRst && svcOne) {
              chSvcCheckPort(svcOne.port, svcOne.host).then(function (on) {
                if (!on) { toast('提示', '服务未启动，请先启动服务', 'info', 2000, false); return; }
                if (window.electronAPI && window.electronAPI.serviceRestart) {
                  chSvcRestart(card, svcIdx);
                } else {
                  chSvcStop(card, svcIdx);
                  setTimeout(function () { chSvcStart(card, svcIdx); }, 1000);
                }
              });
            } else if (svcStop && svcOne) {
              chSvcStop(card, svcIdx);
            } else if (svcTog && svcOne) {
              chSvcStart(card, svcIdx);
            } else if (svcAdm && svcOne) {
              chSvcStart(card, svcIdx, true);
            }
          }
          return;
        }
        if (svcAdd) {
          chSvcAddDlg(card);
          return;
        }
      }
      var rn = e.target.closest ? e.target.closest('.ch-cmd-rename') : null;
      if (rn && card && card.dataset.type === 'cmd') { chRenameCmdTitle(card); return; }
      var cst = e.target.closest ? e.target.closest('.ch-cmd-reset') : null;
      if (cst && card && card.dataset.type === 'cmd') {
        chRenderCmdBody(card);
        toast('提示', '已重启命令行进程', 'info', 1500, false);
        return;
      }
      var cde = e.target.closest ? e.target.closest('.ch-cd-edit') : null;
      if (cde && card && card.dataset.type === 'countdown') { chCountdownDlg(card); return; }
      var cf = e.target.closest ? e.target.closest('.ch-card-config') : null;
      if (cf) { chOpenWorkConfig(card); return; }
      var rf = e.target.closest ? e.target.closest('.ch-card-refresh') : null;
      if (rf && card) {
        if (card.dataset.type === 'work-tree') chRenderWorkBody(card);
        else if (card.dataset.type === 'resource-tree') chRenderResourceBody(card);
        else if (card.dataset.type === 'weather' && window.__weatherBridge && window.__weatherBridge.refresh) window.__weatherBridge.refresh();
        toast('提示', '已刷新', 'info', 1500, false);
        return;
      }
      var la = e.target.closest ? e.target.closest('.ch-launch') : null;
      if (la) { chLaunch(card, la); return; }
      var pk = e.target.closest ? e.target.closest('.ch-pick') : null;
      if (pk) { chPickInstance(pk); return; }
      if (card && card.dataset.type === 'mc-account') {
        var tb = e.target.closest ? e.target.closest('.mla-account-tab') : null;
        if (tb) {
          var tabId = tb.getAttribute('data-id') || 'offline';
          try { localStorage.setItem('mcAccountTab', tabId); } catch (ex) {}
          // 就地切换，保留 .mla-account-thumb 的滑动过渡动画（与 Minecraft 启动器页面一致），不重建 DOM
          var tabBtns = card.querySelectorAll('.mla-account-tab');
          for (var ti = 0; ti < tabBtns.length; ti++) {
            tabBtns[ti].classList.toggle('active', tabBtns[ti].getAttribute('data-id') === tabId);
          }
          var offPane = card.querySelector('.mla-account-offline');
          var msPane = card.querySelector('.mla-account-microsoft');
          if (offPane) offPane.style.display = (tabId === 'offline') ? '' : 'none';
          if (msPane) msPane.style.display = (tabId === 'microsoft') ? '' : 'none';
          if (tabId === 'microsoft') {
            var curProf = null;
            try { curProf = JSON.parse(localStorage.getItem('mcMsProfile') || 'null'); } catch (ep) {}
            var msAv = card.querySelector('.mla-ms-avatar');
            if (curProf && curProf.username && msAv) {
              if (window.mlaMsSkin) window.mlaMsSkin(msAv, curProf.avatar || '');
              else chAccAvatar(msAv, curProf.username);
            }
          }
          try { window.dispatchEvent(new Event('mcAccountChanged')); } catch (eA) {}
          return;
        }
        var lg = e.target.closest ? e.target.closest('.mla-ms-login-btn') : null;
        if (lg) { if (API.openMcLoginWindow) API.openMcLoginWindow(); return; }
        var lo = e.target.closest ? e.target.closest('.mla-ms-logout-btn') : null;
        if (lo) {
          try { localStorage.removeItem('mcMsProfile'); } catch (ex) {}
          toast('提示', '已退出 Microsoft 账户', 'info', 3000, false);
          chRefreshAccounts();
          return;
        }
        var ne = e.target.closest ? e.target.closest('.mla-account-offline .mla-name-edit') : null;
        if (ne) {
          var nin = card.querySelector('.mla-account-offline .mla-name-input');
          if (nin) {
            if (nin.classList.contains('editing')) {
              var nv = nin.value.trim().slice(0, 16);
              try { localStorage.setItem('mcOfflineName', nv); } catch (ex) {}
              toast('已保存', '离线玩家名: ' + (nv || '(未设置)'), 'success', 3000, false);
              chRefreshAccounts();
            } else {
              nin.classList.add('editing');
              nin.readOnly = false;
              nin.placeholder = '输入玩家名';
              ne.title = '保存';
              ne.innerHTML = '<i class="fa-solid fa-check"></i>';
              nin.focus();
              nin.select();
            }
          }
          return;
        }
      }
    });
    grid.addEventListener('pointerdown', function (e) {
      var pdt = e.target.closest ? e.target.closest('.ch-grid-card') : null;
      chActiveCard = pdt;
      if (e.target.closest && e.target.closest('button')) return;
      var hd = e.target.closest ? e.target.closest('.ch-resize-handle') : null;
      var handle = e.target.closest ? e.target.closest('.ch-card-handle') : null;
      if (!hd && !handle) return;
      var card = (hd || handle).closest ? (hd || handle).closest('.ch-grid-card') : null;
      if (!card) return;
      if (e.cancelable) e.preventDefault();
      var id = card.dataset.cardId || (card.id || 'c');
      var size = chGridSize(card);
      var curCol = parseInt(card.style.gridColumnStart || '1', 10) || 1;
      var curRow = parseInt(card.style.gridRowStart || '1', 10) || 1;
      var cellW = grid.clientWidth / GRID_COLS;
      var cellH = grid.clientHeight / GRID_ROWS;
      var sx = e.clientX, sy = e.clientY;
      card.classList.add(hd ? 'resizing' : 'dragging');
      if (card.setPointerCapture) { try { card.setPointerCapture(e.pointerId); } catch (ex) {} }
      function onMove(ev) {
        if (ev.cancelable) ev.preventDefault();
        var dx = Math.round((ev.clientX - sx) / cellW);
        var dy = Math.round((ev.clientY - sy) / cellH);
        if (hd) {
          var range = CH_RANGE[card.dataset.type || id] || { minW: 1, minH: 1, maxW: GRID_COLS, maxH: GRID_ROWS };
          var nw = Math.max(range.minW, Math.min(size.w + dx, range.maxW, GRID_COLS - curCol + 1));
          var nh = Math.max(range.minH, Math.min(size.h + dy, range.maxH, GRID_ROWS - curRow + 1));
          card.style.gridColumn = curCol + ' / span ' + nw;
          card.style.gridRow = curRow + ' / span ' + nh;
          if (card.dataset.type === 'ai') {
            var szA2 = chGridCards[card.dataset.cardId] || {};
            var zoA2 = szA2.zoom !== undefined ? szA2.zoom : (parseFloat(card.style.getPropertyValue('--ch-work-zoom')) || 1);
            card.style.setProperty('--mla-s', (parseFloat(chMlaScale(nw, nh, 7)) * zoA2).toFixed(3));
          } else if (card.dataset.type === 'sys') {
            chSysRelayout(card, nw, nh);
          } else {
            var sDen = card.dataset.type === 'mc-account' ? 6 : 4;
            card.style.setProperty('--mla-s', chMlaScale(nw, nh, sDen));
          }
          if (card.dataset.type === 'work-tree' || card.dataset.type === 'resource-tree' || card.dataset.type === 'search' || card.dataset.type === 'opacity' || card.dataset.type === 'setting' || card.dataset.type === 'tip' || card.dataset.type === 'countdown' || card.dataset.type === 'music' || card.dataset.type === 'calc' || card.dataset.type === 'qtools') chTreeZoom(card);
          if (card.dataset.type === 'quik') chQuikRelayout(card, nw, nh);
          if (card.dataset.type === 'calc') chCalcRelayout(card);
          if (card.dataset.type === 'games' && window.chGames) window.chGames.fit();
          if (card.dataset.type === 'browser') { var bf1 = card.querySelector('.ch-games-stage'); if (bf1 && bf1.__chGame && bf1.__chGame.fit) bf1.__chGame.fit(); }
        } else {
          var nc = Math.max(1, Math.min(curCol + dx, GRID_COLS - size.w + 1));
          var nr = Math.max(1, Math.min(curRow + dy, GRID_ROWS - size.h + 1));
          card.style.gridColumn = nc + ' / span ' + size.w;
          card.style.gridRow = nr + ' / span ' + size.h;
        }
      }
      function onUp() {
        card.classList.remove('dragging', 'resizing');
        card.removeEventListener('pointermove', onMove);
        card.removeEventListener('pointerup', onUp);
        card.removeEventListener('pointercancel', onUp);
        var col = parseInt(card.style.gridColumnStart || '1', 10) || 1;
        var row = parseInt(card.style.gridRowStart || '1', 10) || 1;
        var mw = (card.style.gridColumnEnd.match(/\d+/) || [size.w])[0];
        var mh = (card.style.gridRowEnd.match(/\d+/) || [size.h])[0];
        var olds = chGridCards[id] || {};
        olds.c = col; olds.r = row; olds.w = parseInt(mw, 10); olds.h = parseInt(mh, 10);
        chGridCards[id] = olds;
        chGridSave();
        if (hd && card.dataset.type === 'mc-last') chRenderMcLastBody(card, parseInt(mw, 10), parseInt(mh, 10));
        if (hd && card.dataset.type === 'mc-account') chRenderMcAccountBody(card);
        if (hd && (card.dataset.type === 'work-tree' || card.dataset.type === 'resource-tree' || card.dataset.type === 'search' || card.dataset.type === 'opacity' || card.dataset.type === 'setting' || card.dataset.type === 'countdown' || card.dataset.type === 'music' || card.dataset.type === 'calc' || card.dataset.type === 'qtools')) chTreeZoom(card);
        if (hd && card.dataset.type === 'calc') chCalcRelayout(card);
        if (hd && (card.dataset.type === 'desktop-clone' || card.dataset.type === 'weather' || card.dataset.type === 'calendar' || card.dataset.type === 'memo' || card.dataset.type === 'svc' || card.dataset.type === 'tip' || card.dataset.type === 'cmd')) chTreeZoom(card);
        if (hd && card.dataset.type === 'games' && window.chGames) window.chGames.fit();
        if (hd && card.dataset.type === 'browser') { var bf2 = card.querySelector('.ch-games-stage'); if (bf2 && bf2.__chGame && bf2.__chGame.fit) bf2.__chGame.fit(); }
        if (hd && card.dataset.type === 'sys') chSysRelayout(card, parseInt(mw, 10), parseInt(mh, 10));
        if (hd && card.dataset.type === 'quik') chQuikRelayout(card);
        if (hd && card.dataset.type === 'ai') chRenderAiBody(card, parseInt(mw, 10), parseInt(mh, 10));
        if (hd && card.dataset.type === 'cmd') {
          requestAnimationFrame(function () { chCmdReFit(card); });
        }
      }
      card.addEventListener('pointermove', onMove);
      card.addEventListener('pointerup', onUp);
      card.addEventListener('pointercancel', onUp);
    });
  }

  /* ===== 自定义主页整页文件拖放 ===== */
  var chDropModalEsc = null;

  function chDropHasFiles(e) {
    try {
      var dt = e.dataTransfer;
      if (!dt) return false;
      if (dt.types) { for (var i = 0; i < dt.types.length; i++) if (dt.types[i] === 'Files') return true; }
      return false;
    } catch (err) { return false; }
  }

  function chDropInExcluded(e) {
    var t = e.target;
    if (t && t.nodeType === 3) t = t.parentNode;
    if (!t || !t.closest) return false;
    return !!t.closest('.ch-grid-card[data-type="work-tree"], .ch-grid-card[data-type="resource-tree"]');
  }

  function chDropOverlay() {
    var ov = document.getElementById('ch-drop-overlay');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'ch-drop-overlay';
      ov.className = 'ch-drop-overlay';
      ov.innerHTML = '<div class="ch-drop-overlay-inner"><i class="fa-solid fa-file-arrow-down"></i><span>松开以选择打开方式</span></div>';
      document.body.appendChild(ov);
    }
    return ov;
  }

  function chDropOverlayShow(show) {
    var ov = chDropOverlay();
    if (show) ov.classList.add('show'); else ov.classList.remove('show');
  }

  function chCloseDropModal() {
    var m = document.getElementById('ch-drop-modal');
    if (m && m.parentNode) m.parentNode.removeChild(m);
    if (chDropModalEsc) { try { document.removeEventListener('keydown', chDropModalEsc); } catch (e) {} chDropModalEsc = null; }
  }

  function chShowDropModal(files, paths, isModpack) {
    chCloseDropModal();
    try { if (window.playSoundFx) window.playSoundFx('dialogIn'); } catch (e) {}
    var mask = document.createElement('div');
    mask.id = 'ch-drop-modal';
    mask.className = 'ch-drop-modal';
    var nameText = files.length > 1 ? (files[0].name + ' 等 ' + files.length + ' 个文件') : (files[0].name || '');
    var opts = '';
    if (isModpack) {
      opts += '<button type="button" class="ch-drop-opt" data-act="modpack">' +
        '<span class="ch-drop-opt-left"><i class="fa-solid fa-cube"></i><span>导入Minecraft整合包</span></span>' +
        '<i class="fa-solid fa-arrow-right ch-drop-opt-arrow"></i>' +
      '</button>';
    }
    opts += '<button type="button" class="ch-drop-opt" data-act="convert">' +
      '<span class="ch-drop-opt-left"><i class="fa-solid fa-arrows-rotate"></i><span>格式转化</span></span>' +
      '<i class="fa-solid fa-arrow-right ch-drop-opt-arrow"></i>' +
    '</button>';
    opts += '<button type="button" class="ch-drop-opt" data-act="submit">' +
      '<span class="ch-drop-opt-left"><i class="fa-solid fa-upload"></i><span>提交作业</span></span>' +
      '<i class="fa-solid fa-arrow-right ch-drop-opt-arrow"></i>' +
    '</button>';
    opts += '<button type="button" class="ch-drop-opt" data-act="shortcut">' +
      '<span class="ch-drop-opt-left"><i class="fa-solid fa-bolt"></i><span>创建快捷方式到应用列表</span></span>' +
      '<i class="fa-solid fa-arrow-right ch-drop-opt-arrow"></i>' +
    '</button>';
    mask.innerHTML = '<div class="ch-drop-dialog" role="dialog" aria-modal="true">' +
      '<div class="ch-drop-title">要怎么打开该文件?</div>' +
      '<div class="ch-drop-file">' + chEsc(nameText) + '</div>' +
      '<div class="ch-drop-opts">' + opts + '</div>' +
    '</div>';
    mask.addEventListener('click', function (e) {
      if (e.target === mask) { chCloseDropModal(); try { if (window.playSoundFx) window.playSoundFx('dialogOut'); } catch (err) {} }
    });
    mask.querySelectorAll('.ch-drop-opt').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var act = btn.getAttribute('data-act');
        chCloseDropModal();
        try { if (window.playSoundFx) window.playSoundFx('dialogOut'); } catch (err) {}
        var firstPath = paths && paths[0] ? paths[0] : '';
        if (act === 'modpack') {
          if (!firstPath) { toast('提示', '未获取到文件路径', 'warning', 3000, false); return; }
          if (typeof window.mlaImportModpackFile === 'function') window.mlaImportModpackFile(firstPath);
          else toast('提示', '当前环境不支持导入整合包', 'warning', 3000, true);
        } else if (act === 'convert') {
          try { if (typeof window.switchPage === 'function') window.switchPage('widgets'); } catch (err2) {}
          try { window.__toolReturnPage = 'custom-home'; } catch (err3) {}
          setTimeout(function () {
            if (typeof window.openFormatConvertWithFiles === 'function') window.openFormatConvertWithFiles(files);
            else if (typeof window.openFormatConvert === 'function') window.openFormatConvert();
          }, 0);
        } else if (act === 'submit') {
          if (files.length > 1) toast('提示', '提交作业仅处理第一个文件', 'info', 3000, false);
          if (!firstPath) { toast('提示', '未获取到文件路径', 'warning', 3000, false); return; }
          if (typeof window.handleSubmitFromExplorer === 'function') window.handleSubmitFromExplorer(firstPath);
          else toast('提示', '当前环境不支持提交作业', 'warning', 3000, true);
        } else if (act === 'shortcut') {
          if (typeof window.gamesAddShortcutPaths !== 'function') { toast('提示', '当前环境不支持创建快捷方式', 'warning', 3000, true); return; }
          var sp = (paths || []).filter(function (x) { return !!x; });
          if (!sp.length) { toast('提示', '未获取到文件路径', 'warning', 3000, false); return; }
          window.gamesAddShortcutPaths(sp).then(function (n) {
            toast('已添加', '已创建 ' + (n || sp.length) + ' 个快捷方式到应用列表', 'success', 3000, false);
          });
        }
      });
    });
    document.body.appendChild(mask);
    chDropModalEsc = function (e) {
      if (e.key === 'Escape') {
        chCloseDropModal();
        try { if (window.playSoundFx) window.playSoundFx('dialogOut'); } catch (err) {}
      }
    };
    document.addEventListener('keydown', chDropModalEsc);
  }

  function chHandleHomeDropFiles(files, paths) {
    var first = files[0];
    var low = String(first.name || '').toLowerCase();
    var extM = low.match(/\.[^.]+$/);
    var ext = extM ? extM[0] : '';
    if (ext === '.mrpack') { chShowDropModal(files, paths, true); return; }
    if (ext === '.zip' && typeof API.mcParseModpack === 'function' && paths[0]) {
      API.mcParseModpack(paths[0]).then(function (res) {
        chShowDropModal(files, paths, !!(res && res.ok && res.info));
      }).catch(function () {
        chShowDropModal(files, paths, false);
      });
      return;
    }
    chShowDropModal(files, paths, false);
  }

  function chBindFileDrop(pageEl) {
    if (!pageEl || pageEl.dataset.chFileDropBound) return;
    pageEl.dataset.chFileDropBound = '1';
    pageEl.addEventListener('dragenter', function (e) {
      if (!chDropHasFiles(e)) return;
      if (chDropInExcluded(e)) { chDropOverlayShow(false); return; }
      e.preventDefault();
      chDropOverlayShow(true);
    });
    pageEl.addEventListener('dragover', function (e) {
      if (!chDropHasFiles(e)) return;
      if (chDropInExcluded(e)) { chDropOverlayShow(false); return; }
      e.preventDefault();
      try { e.dataTransfer.dropEffect = 'copy'; } catch (err) {}
      chDropOverlayShow(true);
    });
    pageEl.addEventListener('dragleave', function (e) {
      if (!chDropHasFiles(e)) return;
      var rt = e.relatedTarget;
      if (rt && pageEl.contains(rt) && !chDropInExcluded(e)) return;
      chDropOverlayShow(false);
    });
    pageEl.addEventListener('drop', function (e) {
      if (!chDropHasFiles(e)) return;
      if (chDropInExcluded(e)) { chDropOverlayShow(false); return; }
      e.preventDefault();
      e.stopPropagation();
      chDropOverlayShow(false);
      var files = e.dataTransfer && e.dataTransfer.files ? Array.prototype.slice.call(e.dataTransfer.files) : [];
      if (!files.length) return;
      var paths = files.map(function (f) {
        try { return API.getFilePath ? (API.getFilePath(f) || f.path || '') : (f.path || ''); } catch (err) { return f.path || ''; }
      });
      chHandleHomeDropFiles(files, paths);
    });
  }

  function render() {
    var el = root();
    if (!el) return;
    chGridLoad();
    chBindGrid();
    chRestoreCards();
    chUpdateEmpty();
    if (!el.dataset.chEmptyObs) {
      el.dataset.chEmptyObs = '1';
      new MutationObserver(function () { chUpdateEmpty(); }).observe(el, { childList: true });
    }
    var pageEl = document.getElementById('page-custom-home');
    if (pageEl) chBindFileDrop(pageEl);
    if (pageEl && !pageEl.dataset.chFit) {
      pageEl.dataset.chFit = '1';
      var mo = new MutationObserver(function () {
        if (!pageEl.classList.contains('active')) return;
        chRefreshAllScales();
        var g2 = root();
        if (g2) g2.querySelectorAll('.ch-grid-card[data-type="ai"]').forEach(chAiScrollBottom);
        var cmdCards = g2 ? g2.querySelectorAll('.ch-grid-card[data-type="cmd"]') : [];
        requestAnimationFrame(function () {
          for (var i = 0; i < cmdCards.length; i++) chCmdReFit(cmdCards[i]);
          if (g2) g2.querySelectorAll('[data-wt-chart-retry]').forEach(function (rb) { try { rb.click(); } catch (e) {} });
        });
      });
      mo.observe(pageEl, { attributes: true, attributeFilter: ['class'] });
      if (pageEl.classList.contains('active')) chRefreshAllScales();
    }
    window.addEventListener('resize', chRefreshAllScales);
    window.addEventListener('chMusicUpdate', function () { chMusicRefreshAll(); });
    var btn = document.getElementById('ch-add-btn');
    if (btn && !btn.dataset.bound) {
      btn.dataset.bound = '1';
      btn.addEventListener('click', function () { chOpenPicker(btn); });
    }
    document.addEventListener('click', function (e) {
      var pcEl = chEnsurePc();
      if (!pcEl.classList.contains('show')) return;
      if (!pcEl.contains(e.target) && !(btn && btn.contains(e.target))) chHidePc();
    });
  }

  function init() {
    if (chInit) return;
    chInit = true;
    render();
    if (window.electronAPI && window.electronAPI.onBrowserHideShortcutTriggered) {
      window.electronAPI.onBrowserHideShortcutTriggered(function () {
        var cards = document.querySelectorAll('.ch-grid-card[data-type="browser"]');
        var any = false;
        for (var i = 0; i < cards.length; i++) {
          var card = cards[i];
          var tabbar = card.querySelector('.browser-tabbar');
          var addrbar = card.querySelector('.browser-addressbar');
          if (!tabbar && !addrbar) continue;
          any = true;
          var isHidden = tabbar && tabbar.style.display === 'none';
          if (tabbar) tabbar.style.display = isHidden ? '' : 'none';
          if (addrbar) addrbar.style.display = isHidden ? '' : 'none';
        }
        if (any && window.toast) toast('浏览器卡片', '标签页栏和搜索栏已' + (document.querySelector('.ch-grid-card[data-type="browser"] .browser-tabbar') && document.querySelector('.ch-grid-card[data-type="browser"] .browser-tabbar').style.display === 'none' ? '隐藏' : '显示'), 'info');
      });
    }
  }

  window.customHomeBridge = {
    on: on,
    emit: emit,
    refresh: render,
    update: function (module, data) {
      var m = String(module || '');
      if (m === 'minecraft') {
        // 接收启动器模块状态推送
      } else if (m === 'chaoxing') {
        // 接收超星模块状态推送
      } else if (m === 'mmd') {
        // 接收 MMD 模块状态推送
      }
      emit('custom-home:update', { module: m, data: data });
    },
    notify: function (msg, type) { toast(msg, type || 'info'); }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

    // ========== 2048 小游戏（卡片实例） ==========
    function chG2048Show(stage) {
      function $(id) { var e = stage && stage.querySelector('#' + id); return e || (document.getElementById ? document.getElementById(id) : null); }
      stage.innerHTML =
        '<div id="game-2048-view">' +
        '<div class="game-2048-topbar"><div class="game-2048-topright"><span class="game-2048-score">得分 <b id="game-2048-score">0</b></span>' +
        '<button type="button" class="btn btn-outline btn-sm" id="game-2048-help" title="玩法说明"><i class="fa-solid fa-circle-question"></i> 说明</button>' +
        '<button type="button" class="btn btn-outline btn-sm" id="game-2048-god" title="上帝模式"><i class="fa-solid fa-wand-magic-sparkles"></i> 上帝模式</button>' +
        '<button type="button" class="btn btn-primary btn-sm" id="game-2048-restart" title="重新开始"><i class="fa-solid fa-rotate-right"></i> 重新开始</button></div></div>' +
        '<div class="game-2048-toolbar" id="game-2048-toolbar" style="display:none;"><button type="button" class="btn btn-outline btn-sm" id="game-2048-tool-cancel">取消</button>' +
        '<button type="button" class="btn btn-outline btn-sm" id="game-2048-tool-del">删除方块</button>' +
        '<button type="button" class="btn btn-outline btn-sm" id="game-2048-tool-add">添加方块</button></div>' +
        '<div class="game-2048-board" id="game-2048-board"></div>' +
        '<div class="game-2048-actions" id="game-2048-actions" style="display:none;"></div>' +
        '</div>';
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
      var gameView = stage;
      var board = $('game-2048-board');
      if (!board) return;

      g2048Start();
      g2048BuildScale();
      g2048FitView();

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
        var hc = stage.closest ? stage.closest('.ch-grid-card') : null;
        if (hc && chActiveCard !== hc) return;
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

    g2048Init();
    return { start: g2048Start, fit: g2048FitView, detach: function () { stage.innerHTML = ''; } };
    }
    var appsIconCache = {};
    var gamesConfigIdx = -1;

    function gamesLibSetIcon(item, dataUrl) {
      var iconEl = item.querySelector('.games-library-item-icon');
      if (iconEl) iconEl.innerHTML = '<img src="' + dataUrl + '" alt="" />';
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
        libEl.innerHTML = '<div class="games-library-empty" id="games-library-empty" data-act="add" title="添加应用"><i class="fa-solid fa-plus"></i><span>点击添加或拖拽 .exe / .url / 脚本文件到此处</span><button type="button" class="btn btn-primary btn-sm"><i class="fa-solid fa-plus"></i> 添加应用</button></div>';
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
        var fallbackIcon = itType === 'url' ? 'fa-globe' : (itType === 'cmd' ? 'fa-terminal' : 'fa-window-restore');
        html += '<div class="games-library-item-icon" data-act="launch">';
        if (cachedIcon) html += '<img src="' + cachedIcon + '" alt="">';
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
    // 该模块与 js/app.js 中的游戏/外部应用模块重复，取消这里的初始化，避免事件重复绑定（点击启动两次等问题），统一由 app.js 初始化
    // initGamesLibrary();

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
        var iconEl = el && el.querySelector('.games-library-item[data-i="' + idx + '"] .games-library-item-icon');
        if (iconEl && !iconEl.querySelector('img')) {
          iconEl.innerHTML = '<img src="' + dataUrl + '" alt="">';
        }
      }).catch(function() {});
    }
    function gamesLibAddPath(p) {
      console.log('[gamesLib] gamesLibAddPath 调用, path=', p);
      if (typeof p !== 'string' || !p) return;
      var arr = gamesLibLoad();
      for (var i = 0; i < arr.length; i++) if (arr[i].path === p) return;
      var base = p.split(/[\\\/]/).pop();
      arr.push({ name: base, path: p, config: {} });
      gamesLibSave(arr);
      gamesLibRender();
    }
    function gamesLibResolveAdd(p) {
      console.log('[gamesLib] gamesLibResolveAdd 调用, path=', p);
      if (typeof p !== 'string' || !p) return;
      if (/\.lnk$/i.test(p)) {
        console.log('[gamesLib] lnk 快捷方式，解析目标 exe:', p);
        if (window.electronAPI && electronAPI.gamesResolveLnk) {
          electronAPI.gamesResolveLnk(p).then(function(target) {
            console.log('[gamesLib] lnk 解析结果:', p, '->', target);
            if (target) gamesLibAddPath(target);
          });
        }
        return;
      }
      gamesLibAddPath(p);
    }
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
        { value: 'exe', label: '可执行程序 / 快捷方式 (.exe / .lnk)', desc: '通过启动器配置参数后运行' },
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
      var name = isFile ? v.split(/[\\\/]/).pop() : String(v);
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
                var _launchBtn = this;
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
                      try {
                        var lts = JSON.parse(localStorage.getItem('mcLaunchTimes') || '{}') || {};
                        lts[String(mcActiveFolder) + '|' + String(vid)] = Date.now();
                        localStorage.setItem('mcLaunchTimes', JSON.stringify(lts));
                      } catch (e) {}
                    }
                    else if (!(typeof window.mlaHandleLaunchNeedJava === 'function' && window.mlaHandleLaunchNeedJava(res, function () { _launchBtn.click(); }))) showToast('启动失败', (res && res.msg) || '未知错误', 'error', 5000, true);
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
              if (cIcon) prevI.src = cIcon;
              else prevI.removeAttribute('src');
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
        libEl.addEventListener('dragstart', function(e) {
          var t = e.target.closest('.games-library-item');
          if (!t) { draggingIdx = null; return; }
          draggingIdx = parseInt(t.getAttribute('data-i'), 10);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', String(draggingIdx));
          t.classList.add('dragging');
        });
        libEl.addEventListener('dragover', function(e) {
          var t = e.target.closest('.games-library-item');
          if (draggingIdx == null || !t) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          libEl.querySelectorAll('.games-library-item.drop-over').forEach(function(x) { x.classList.remove('drop-over'); });
          t.classList.add('drop-over');
        });
        libEl.addEventListener('dragleave', function(e) {
          var t = e.target.closest('.games-library-item');
          if (t) t.classList.remove('drop-over');
        });
        libEl.addEventListener('drop', function(e) {
          var t = e.target.closest('.games-library-item');
          if (draggingIdx == null || !t) return;
          e.preventDefault();
          e.stopPropagation();
          libEl.querySelectorAll('.games-library-item.drop-over').forEach(function(x) { x.classList.remove('drop-over'); });
          var toIdx = parseInt(t.getAttribute('data-i'), 10);
          var arr = gamesLibLoad();
          if (!(draggingIdx >= 0 && draggingIdx < arr.length && toIdx >= 0 && toIdx < arr.length) || draggingIdx === toIdx) { draggingIdx = null; return; }
          var moved = arr.splice(draggingIdx, 1)[0];
          arr.splice(toIdx, 0, moved);
          gamesLibSave(arr);
          gamesLibRender();
          draggingIdx = null;
        });
        libEl.addEventListener('dragend', function() {
          libEl.querySelectorAll('.games-library-item.dragging, .games-library-item.drop-over').forEach(function(x) { x.classList.remove('dragging', 'drop-over'); });
          draggingIdx = null;
        });
        dropRoot.addEventListener('dragover', function(e) {
          e.preventDefault();
          libEl.classList.add('dragover');
          var empty = libEl.querySelector('.games-library-empty');
          if (empty) empty.classList.add('dragover');
          var addCard = libEl.querySelector('.games-library-add-card');
          if (addCard) addCard.classList.add('dragover');
        });
        dropRoot.addEventListener('dragleave', function(e) {
          if (dropRoot === e.target) {
            libEl.classList.remove('dragover');
            var empty = libEl.querySelector('.games-library-empty');
            if (empty) empty.classList.remove('dragover');
            var addCard = libEl.querySelector('.games-library-add-card');
            if (addCard) addCard.classList.remove('dragover');
          }
        });
        dropRoot.addEventListener('drop', function(e) {
          e.preventDefault();
          libEl.classList.remove('dragover');
          var empty = libEl.querySelector('.games-library-empty');
          if (empty) empty.classList.remove('dragover');
          var addCard = libEl.querySelector('.games-library-add-card');
            if (addCard) addCard.classList.remove('dragover');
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
            else if (isExe || isLnk) { gamesLibResolveAdd(p); }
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
                    if (prevI) prevI.src = ic.dataUrl;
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
              if (prevI) prevI.src = res.dataUrl;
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

    function chGtttShow(stage) {
      function $(id) { var e = stage && stage.querySelector('#' + id); return e || (document.getElementById ? document.getElementById(id) : null); }
      stage.innerHTML =
        '<div id="game-ttt-view" class="card game-ttt-open">' +
        '<div class="game-ttt-topbar">' +
        '<div class="game-ttt-status" id="game-ttt-status">你的回合</div>' +
        '<div class="game-ttt-topright"><button class="btn btn-primary btn-sm" id="game-ttt-restart" title="重新开始"><i class="fa-solid fa-rotate-right"></i> 重新开始</button></div>' +
        '</div>' +
        '<div class="game-ttt-board" id="game-ttt-board"></div>' +
        '</div>';
      var chTttState = ['','','','','','','','',''];
      var chTttTurn = 'X';
      var chTttOver = false;
      var chTttWin = null;

      function empty() {
        var out = [];
        for (var i = 0; i < 9; i++) if (chTttState[i] === '') out.push(i);
        return out;
      }
      function isFull() { return empty().length === 0; }
      function render() {
        var board = $('game-ttt-board');
        if (!board) return;
        var html = '';
        for (var i = 0; i < 9; i++) {
          var cls = 'gttt-cell';
          if (chTttState[i] === 'X') cls += ' x';
          else if (chTttState[i] === 'O') cls += ' o';
          if (chTttWin && chTttWin.indexOf(i) !== -1) cls += ' win-cell';
          var sym = chTttState[i] === 'X' ? '✕' : (chTttState[i] === 'O' ? '◯' : '');
          html += '<div class="' + cls + '" data-i="' + i + '">' + sym + '</div>';
        }
        board.innerHTML = html;
        var status = $('game-ttt-status');
        if (!status) return;
        if (chTttWin) {
          var w = chTttState[chTttWin[0]];
          status.textContent = w === 'X' ? '你赢了！' : 'AI 赢了！';
          status.className = 'game-ttt-status ' + (w === 'X' ? 'win-x' : 'win-o');
        } else if (isFull()) {
          status.textContent = '平局';
          status.className = 'game-ttt-status draw';
        } else {
          status.textContent = chTttTurn === 'X' ? '你的回合' : 'AI 思考中…';
          status.className = 'game-ttt-status';
        }
      }
      function reset() {
        chTttState = ['','','','','','','','',''];
        chTttTurn = 'X';
        chTttOver = false;
        chTttWin = null;
        render();
      }
      function aiTurn() {
        if (chTttOver) return;
        var es = empty(), best = -Infinity, mv = -1;
        for (var i = 0; i < es.length; i++) {
          var e = es[i];
          chTttState[e] = 'O';
          var s = gtttMinimax(chTttState, 'X', 0, false);
          chTttState[e] = '';
          if (s > best) { best = s; mv = e; }
        }
        if (mv < 0) return;
        chTttState[mv] = 'O';
        chTttWin = gtttCheckWin(chTttState, 'O');
        if (chTttWin || isFull()) { chTttOver = true; render(); return; }
        chTttTurn = 'X';
        render();
      }
      function cellClick(e) {
        if (chTttOver || chTttTurn !== 'X') return;
        var cell = e.target.closest('.gttt-cell');
        if (!cell) return;
        var i = parseInt(cell.getAttribute('data-i'), 10);
        if (isNaN(i) || chTttState[i] !== '') return;
        chTttState[i] = 'X';
        chTttWin = gtttCheckWin(chTttState, 'X');
        if (chTttWin || isFull()) { chTttOver = true; render(); return; }
        chTttTurn = 'O';
        render();
        setTimeout(aiTurn, 350);
      }
      var board = $('game-ttt-board');
      if (board) board.addEventListener('click', cellClick);
      var restartBtn = $('game-ttt-restart');
      if (restartBtn) restartBtn.addEventListener('click', reset);
      reset();
      return {
        start: reset,
        fit: function () {},
        detach: function () { stage.innerHTML = ''; }
      };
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

    function chGltttShow(stage) {
      function $(id) { var e = stage && stage.querySelector('#' + id); return e || (document.getElementById ? document.getElementById(id) : null); }
      stage.innerHTML =
        '<div id="game-lttt-view" class="card game-ttt-open">' +
        '<div class="game-ttt-topbar">' +
        '<div class="game-lttt-status" id="game-lttt-status">你的回合</div>' +
        '<div class="game-ttt-topright"><button class="btn btn-primary btn-sm" id="game-lttt-restart" title="重新开始"><i class="fa-solid fa-rotate-right"></i> 重新开始</button></div>' +
        '</div>' +
        '<div class="game-lttt-tip">每方最多 3 子在盘，落第 4 子时最早的一子消失</div>' +
        '<div class="game-ttt-board" id="game-lttt-board"></div>' +
        '</div>';
      var chLState = ['','','','','','','','',''];
      var chLTurn = 'B';
      var chLOver = false;
      var chLWin = null;
      var chLOrder = { B: [], R: [] };
      var chLLastGone = -1;

      function chLEmpty() {
        var out = [];
        for (var i = 0; i < 9; i++) if (chLState[i] === '') out.push(i);
        return out;
      }
      function chLRender() {
        var board = $('game-lttt-board');
        if (!board) return;
        var warn = {};
        if (chLTurn === 'B' && chLOrder.B.length >= 3) warn[chLOrder.B[0]] = true;
        if (chLTurn === 'R' && chLOrder.R.length >= 3) warn[chLOrder.R[0]] = true;
        var html = '';
        for (var i = 0; i < 9; i++) {
          var cls = 'gttt-cell';
          var p = chLState[i];
          if (p === 'B') cls += ' b';
          else if (p === 'R') cls += ' r';
          if (chLWin && chLWin.indexOf(i) !== -1) cls += ' win-cell';
          var sym = p === 'B' ? '✕' : p === 'R' ? '◯' : '';
          var symCls = 'lt-sym' + ((warn[i] && !chLOver) ? ' lt-sym-blink' : '');
          html += '<div class="' + cls + '" data-i="' + i + '">' + (sym ? '<span class="' + symCls + '">' + sym + '</span>' : '') + '</div>';
        }
        board.innerHTML = html;
        var status = $('game-lttt-status');
        if (!status) return;
        if (chLWin) {
          var w = chLState[chLWin[0]];
          status.textContent = (w === 'B' ? '你赢了！' : 'AI 获胜！');
          status.className = 'game-lttt-status ' + (w === 'B' ? 'b' : 'r');
        } else {
          status.textContent = (chLTurn === 'B' ? '你的回合' : 'AI 思考中…');
          status.className = 'game-lttt-status' + (chLTurn === 'B' ? ' b' : ' r');
        }
      }
      function chLPlace(i, p) {
        if (chLOrder[p].length >= 3) {
          chLLastGone = chLOrder[p].shift();
          chLState[chLLastGone] = '';
        }
        chLState[i] = p;
        playSoundFx('tttMove');
        chLOrder[p].push(i);
        chLWin = gltttCheckWin(chLState, p);
        if (chLWin) { chLOver = true; chLRender(); return; }
        chLTurn = (p === 'B') ? 'R' : 'B';
        chLRender();
        if (!chLOver && chLTurn === 'R') setTimeout(chLAiTurn, 1000);
      }
      function chLAiTurn() {
        if (chLOver || chLTurn !== 'R') return;
        var empty = chLEmpty();
        if (!empty.length) return;
        if (chLLastGone >= 0 && empty.length > 1) {
          var realEmpty = [];
          for (var g = 0; g < empty.length; g++) if (empty[g] !== chLLastGone) realEmpty.push(empty[g]);
          empty = realEmpty;
        }
        var bestScore = -Infinity, bestMove = -1;
        for (var a = 0; a < empty.length; a++) {
          var sim = gltttSimPlace(chLState, chLOrder, 'R', empty[a]);
          var s = gltttMinimax2(sim.s, sim.q, 'B', 0, false);
          if (s > bestScore) { bestScore = s; bestMove = empty[a]; }
        }
        if (bestMove < 0) {
          if (chLState[4] === '') bestMove = 4;
          else { var rem = chLEmpty(); bestMove = rem[0]; }
        }
        if (bestMove >= 0) chLPlace(bestMove, 'R');
      }
      function chLCellClick(e) {
        if (chLOver || chLTurn !== 'B') return;
        var cell = e.target.closest('.gttt-cell');
        if (!cell) return;
        var i = parseInt(cell.getAttribute('data-i'), 10);
        if (isNaN(i) || chLState[i] !== '') return;
        chLPlace(i, 'B');
      }
      function chLReset() {
        chLState = ['','','','','','','','',''];
        chLTurn = 'B';
        chLOver = false;
        chLWin = null;
        chLOrder = { B: [], R: [] };
        chLLastGone = -1;
        chLRender();
      }
      var board = $('game-lttt-board');
      if (board) board.addEventListener('click', chLCellClick);
      var restartBtn = $('game-lttt-restart');
      if (restartBtn) restartBtn.addEventListener('click', chLReset);
      chLReset();
      return {
        start: chLReset,
        fit: function () {},
        detach: function () { stage.innerHTML = ''; }
      };
    }

    // ============ 合成小游戏 ============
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
    function gmrgStart() {
      gmrgStop();
      var container = $('game-mrg-container');
      var canvas = $('game-mrg-canvas');
      var line = $('game-mrg-line');
      if (!container || !canvas) return;
      container.classList.toggle('circle', gmrgShapePref === 'circle');
      var rect = container.getBoundingClientRect();
      var W = rect.width, H = rect.height;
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
      canvas.width = Math.round(display * dpr);
      canvas.height = Math.round((container.classList.contains('circle') ? display : H) * dpr);
      canvas.style.width = display + 'px';
      canvas.style.height = (container.classList.contains('circle') ? display : H) + 'px';
      var ctx = canvas.getContext('2d');
      ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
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
      var W = rect.width, H = rect.height;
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
      canvas.width = Math.round(gmrg.display * dpr);
      canvas.height = Math.round((gmrg.circle ? gmrg.display : H) * dpr);
      canvas.style.width = gmrg.display + 'px';
      canvas.style.height = (gmrg.circle ? gmrg.display : H) + 'px';
      gmrg.ctx.setTransform(gmrg.scale * dpr, 0, 0, gmrg.scale * dpr, 0, 0);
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
      var rad = gmrgRad(gmrg.aimLevel);
      var x = (e.clientX - r.left) / gmrg.scale;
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

    function chGmsShow(stage) {
      function $(id) { var e = stage && stage.querySelector('#' + id); return e || (document.getElementById ? document.getElementById(id) : null); }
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
      function msResize() {
        var board = $('gms-board');
        var wrap = $('gms-wrap');
        if (!board || !wrap) return;
        var availW = Math.max(100, wrap.clientWidth - 24);
        var availH = Math.max(120, (wrap.clientHeight || 300) - 40);
        var gap = 4;
        var cellW = Math.floor((availW - gap * (msCols - 1)) / msCols);
        var cellH = Math.floor((availH - gap * (msRows - 1)) / msRows);
        var cell = Math.max(8, Math.min(cellW, cellH, 40));
        board.style.gridTemplateColumns = 'repeat(' + msCols + ', ' + cell + 'px)';
        board.style.gridTemplateRows = 'repeat(' + msRows + ', ' + cell + 'px)';
        board.style.fontSize = Math.max(8, Math.round(cell * 0.55)) + 'px';
      }
      function msStart() {
        msStopTimer();
        msSecond = 0; msGrid = null; msOver = false; msWin = false; msFlags = 0; msOpenCount = 0;
        var t = $('gms-timer'); if (t) t.textContent = '0s';
        msOpen = []; msFlag = [];
        for (var r = 0; r < msRows; r++) {
          msOpen[r] = []; msFlag[r] = [];
          for (var c = 0; c < msCols; c++) { msOpen[r][c] = false; msFlag[r][c] = false; }
        }
        msRender();
        msStatus();
        msTimerId = setInterval(msTick, 1000);
      }
      function msTick() { msSecond++; var t = $('gms-timer'); if (t) t.textContent = msSecond + 's'; }
      function msStopTimer() { if (msTimerId) { clearInterval(msTimerId); msTimerId = null; } }
      function msCellClick(e) {
        if (msOver || msWin) return;
        var cell = e.target && e.target.closest ? e.target.closest('.ms-cell') : null;
        if (!cell) return;
        var r = parseInt(cell.getAttribute('data-r'), 10), c = parseInt(cell.getAttribute('data-c'), 10);
        if (msOpen[r][c] || msFlag[r][c]) return;
        if (!msGrid) msGrid = msGen(r, c);
        if (msGrid[r][c] === -1) { msLose(); return; }
        msFloodOpen(r, c);
        msRender();
        if (msOpenCount === msRows * msCols - msMines) msWinGame();
        msStatus();
      }
      function msCellFlag(cell) {
        if (!cell || msOver || msWin) return;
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
        msOver = true; msWin = false; msStopTimer();
        for (var r = 0; r < msRows; r++)
          for (var c = 0; c < msCols; c++)
            if (msGrid[r][c] === -1) msOpen[r][c] = true;
        msRender(); msStatus();
      }
      function msWinGame() {
        if (msOver) return;
        msOver = true; msWin = true; msStopTimer();
        for (var r = 0; r < msRows; r++)
          for (var c = 0; c < msCols; c++)
            if (msGrid[r][c] === -1 && !msFlag[r][c]) { msFlag[r][c] = true; msFlags++; }
        msRender(); msStatus();
      }
      function msRender() {
        var board = $('gms-board');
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
            html += '<div class="' + cls + '" data-r="' + r + '" data-c="' + c + '">' + txt + '</div>';
          }
        }
        board.innerHTML = html;
      }
      function msStatus() {
        var st = $('gms-status');
        if (!st) return;
        var t = $('gms-timer');
        if (msOver) st.textContent = msWin ? ('胜利！用时 ' + (t ? t.textContent : '?')) : '踩雷了，点重新开始';
        else st.textContent = '剩余 ' + (msMines - msFlags) + ' 雷';
      }
      stage.innerHTML =
        '<div id="gms-game" class="card" style="position:absolute;inset:0;display:flex;flex-direction:column;border:none;background:transparent">' +
        '<div class="game-ttt-topbar">' +
        '<div class="game-ttt-status" id="gms-status">剩余 10 雷</div>' +
        '<div class="game-ttt-topright"><span class="game-ms-timer" id="gms-timer">0s</span>' +
        '<button class="btn btn-primary btn-sm" id="gms-restart" title="重新开始"><i class="fa-solid fa-rotate-right"></i></button></div>' +
        '</div>' +
        '<div id="gms-wrap" style="flex:1;min-height:0;display:flex;justify-content:center;align-items:center;overflow:hidden">' +
        '<div class="game-ms-board" id="gms-board"></div>' +
        '</div>' +
        '</div>';
      var board = $('gms-board');
      if (board) board.addEventListener('click', msCellClick);
      var mdown = function (e) {
        if (e.button === 2) {
          var cell = e.target && e.target.closest ? e.target.closest('.ms-cell') : null;
          if (cell) { e.preventDefault(); msCellFlag(cell); }
        }
      };
      var mctx = function (e) {
        e.preventDefault();
        e.stopPropagation();
      };
      stage.addEventListener('mousedown', mdown);
      stage.addEventListener('contextmenu', mctx);
      var brs = $('gms-restart'); if (brs) brs.addEventListener('click', msStart);
      msResize();
      msStart();
      function msFit() { msResize(); }
      return {
        start: function () {},
        fit: msFit,
        detach: function () {
          msStopTimer();
          stage.removeEventListener('mousedown', mdown);
          stage.removeEventListener('contextmenu', mctx);
          stage.innerHTML = '';
        }
      };
    }

    function chGmrgShow(stage) {
      function $(id) { var e = stage && stage.querySelector('#' + id); return e || (document.getElementById ? document.getElementById(id) : null); }
      gmrgLoadIcon();
      stage.innerHTML =
        '<div id="game-mrg-view" class="card game-mrg-open">' +
        '<div class="game-ttt-topbar">' +
        '<div class="game-mrg-status" id="game-mrg-status">合成 · 得分 0</div>' +
        '<div class="game-ttt-topright"><button class="btn btn-primary btn-sm" id="game-mrg-restart" title="重新开始"><i class="fa-solid fa-rotate-right"></i> 重新开始</button></div>' +
        '</div>' +
        '<div class="game-mrg-container" id="game-mrg-container"><canvas id="game-mrg-canvas"></canvas></div>' +
        '</div>';
      var chG = null;
      function chZ() {
        try {
          var cs = getComputedStyle(stage);
          var v = parseFloat(cs.getPropertyValue('--ch-work-scale'));
          if (isFinite(v) && v > 0) return v;
          v = parseFloat(cs.getPropertyValue('--ch-work-zoom'));
          if (isFinite(v) && v > 0) return v;
        } catch (e) {}
        return 1;
      }
      function chSync() {
        if (!chG) return;
        var container = chG.container, canvas = chG.canvas, ctx = chG.ctx;
        var Z = chZ();
        var rect = container.getBoundingClientRect();
        var Wpx = Math.max(1, Math.round(rect.width / Z));
        var Hpx = Math.max(1, Math.round(rect.height / Z));
        var dpr = window.devicePixelRatio || 1;
        canvas.width = Math.round(Wpx * dpr * Z);
        canvas.height = Math.round(Hpx * dpr * Z);
        var display = Math.max(150, Math.min(Wpx, Hpx));
        var scale = display / 300;
        var ox = (Wpx - display) / 2, oy = (Hpx - display) / 2;
        ctx.setTransform(scale * dpr * Z, 0, 0, scale * dpr * Z, ox * dpr * Z, oy * dpr * Z);
        chG.W = 300; chG.H = 300; chG.cx = 150; chG.cy = 150; chG.CR = 150; chG.lineY = 45;
        chG.scale = scale; chG.ox = ox; chG.oy = oy; chG.display = display; chG.circle = true; chG.z = Z;
        chUpdateAim();
      }
      function chStop() {
        if (chG && chG.raf) cancelAnimationFrame(chG.raf);
        window.removeEventListener('resize', chSync);
        if (chG && chG.ro) chG.ro.disconnect();
        chG = null;
      }
      function chFx(x, y, col, r) { if (chG) chG.effects.push({ x: x, y: y, col: col, r: r, t0: performance.now() }); }
      function chScore() { var st = $('game-mrg-status'); if (st && chG) st.textContent = '合成 · 得分 ' + chG.score; }
      function chWall(b) {
        var m = chG;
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
      function chPhysics(dt) {
        var m = chG, G = 900, balls = m.balls, i, j;
        for (i = 0; i < balls.length; i++) {
          var b = balls[i];
          b.vy += G * dt; b.vx *= (1 - 2.7 * dt); b.vy *= (1 - 2.2 * dt);
          b.x += b.vx * dt; b.y += b.vy * dt;
          var spd = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
          if (spd > 6) b.rotv += (b.vx / Math.max(b.r, 1) - b.rotv) * Math.min(1, dt * 6);
          else b.rotv *= (1 - 5 * dt);
          b.rot += b.rotv * dt;
        }
        for (var it = 0; it < 2; it++) {
          for (i = 0; i < balls.length; i++) {
            var a = balls[i]; chWall(a);
            for (j = i + 1; j < balls.length; j++) {
              var c = balls[j];
              var dx = c.x - a.x, dy = c.y - a.y, rr = a.r + c.r, d2 = dx * dx + dy * dy;
              if (d2 < rr * rr && d2 > 0.0001) {
                var d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
                var ma = a.r * a.r, mc = c.r * c.r, ov = (rr - d) * 0.85, inv = 1 / (ma + mc);
                a.x -= nx * ov * mc * inv; a.y -= ny * ov * mc * inv;
                c.x += nx * ov * ma * inv; c.y += ny * ov * ma * inv;
                var rvx = c.vx - a.vx, rvy = c.vy - a.vy, vn = rvx * nx + rvy * ny;
                if (vn < 0) {
                  var ind = 1.45 * vn;
                  a.vx += ind * nx * mc / (ma + mc); a.vy += ind * ny * mc / (ma + mc);
                  c.vx -= ind * nx * ma / (ma + mc); c.vy -= ind * ny * ma / (ma + mc);
                }
              }
            }
          }
        }
        chMerge(); chLimit(dt);
      }
      function chMerge() {
        var m = chG, balls = m.balls, now = performance.now(), merged = true;
        while (merged) {
          merged = false;
          for (var i = 0; i < balls.length; i++) {
            var a = balls[i];
            if (a.cd && now < a.cd) continue;
            for (var j = i + 1; j < balls.length; j++) {
              var c = balls[j];
              if (c.cd && now < c.cd) continue;
              if (a.level !== c.level) continue;
              var dx = c.x - a.x, dy = c.y - a.y, rr = a.r + c.r + 2;
              if (dx * dx + dy * dy <= rr * rr) {
                var nl = a.level + 1, nx = (a.x + c.x) / 2, ny = (a.y + c.y) / 2;
                var nvx = a.vx + c.vx, nvy = a.vy + c.vy;
                var fcol = gmrgColor(nl > 10 ? 10 : nl), fxr = gmrgRad(nl > 10 ? 10 : nl);
                chFx(nx, ny, fcol, fxr);
                balls.splice(j, 1); balls.splice(i, 1);
                if (nl >= 11) {
                  m.score += 100;
                } else {
                  balls.push({ x: nx, y: ny, vx: nvx, vy: nvy, r: gmrgRad(nl), level: nl, rot: 0, rotv: 0, cd: now + 500, flash: false });
                  m.score += 10 * nl;
                }
                chScore(); merged = true; break;
              }
            }
            if (merged) break;
          }
        }
      }
      function chLimit(dt) {
        var m = chG, H = m.H, balls = m.balls, hasNear = false, i;
        for (i = 0; i < balls.length; i++) if (balls[i].y - balls[i].r < H * 0.25) { hasNear = true; break; }
        m.nearTime = hasNear ? Math.min(3000, m.nearTime + dt * 1000) : 0;
        var target = m.nearTime >= 3000 ? 1 : 0;
        m.lineFade += (target - m.lineFade) * Math.min(1, dt * (target ? 3 : 9));
        m.lineShown = m.lineFade > 0.3;
        if (m.lineShown) {
          var exceeded = false;
          for (i = 0; i < balls.length; i++) {
            var b = balls[i];
            b.flash = b.y - b.r < m.lineY;
            if (b.flash) exceeded = true;
          }
          m.overTime = exceeded ? m.overTime + dt * 1000 : Math.max(0, m.overTime - dt * 1000);
          if (m.overTime >= 5000) chOver();
        } else m.overTime = Math.max(0, m.overTime - dt * 1000);
        if (!balls.length) { m.nearTime = 0; m.lineFade = 0; m.lineShown = false; m.overTime = 0; }
      }
      function chPredict(x, r) {
        var m = chG;
        if (m.circle) {
          var rmax = m.CR - r - 1;
          var ddx = x - m.cx;
          var hh = rmax * rmax - ddx * ddx;
          return { x: x, y: m.cy - Math.sqrt(hh < 0 ? 0 : hh) };
        }
        return { x: x, y: r };
      }
      function chRender() {
        var m = chG, ctx = m.ctx, i;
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
          ctx.save(); ctx.globalAlpha = m.lineFade; ctx.strokeStyle = '#ef4444';
          ctx.setLineDash([8, 6]); ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(0, m.lineY); ctx.lineTo(m.W, m.lineY); ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = '#ef4444'; ctx.font = '11px sans-serif';
          ctx.fillText('上限', m.W - 40, m.lineY - 4); ctx.restore();
        }
        for (i = 0; i < m.balls.length; i++) {
          var b = m.balls[i], col = gmrgColor(b.level);
          var fade = b.flash && m.lineFade > 0.3 && Math.floor(performance.now() / 380) % 2 === 0;
          ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.rot || 0); ctx.globalAlpha = fade ? 0.35 : 1;
          ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.clip();
          if (gmrgIcon && gmrgIcon.complete && gmrgIcon.naturalWidth) ctx.drawImage(gmrgIcon, -b.r, -b.r, b.r * 2, b.r * 2);
          else { ctx.fillStyle = col; ctx.fillRect(-b.r, -b.r, b.r * 2, b.r * 2); }
          if (b.level > 1) {
            ctx.globalCompositeOperation = 'source-atop';
            ctx.fillStyle = col; ctx.globalAlpha = fade ? 0.4 : 0.55;
            ctx.fillRect(-b.r, -b.r, b.r * 2, b.r * 2);
          }
          ctx.restore();
        }
        var nowMs = performance.now();
        for (i = m.effects.length - 1; i >= 0; i--) {
          var fx = m.effects[i], et = (nowMs - fx.t0) / 500;
          if (et >= 1) { m.effects.splice(i, 1); continue; }
          ctx.save(); ctx.globalAlpha = 0.7 * (1 - et); ctx.strokeStyle = fx.col;
          ctx.lineWidth = 3 * (1 - et) + 0.5;
          ctx.beginPath(); ctx.arc(fx.x, fx.y, fx.r * (1 + 1.3 * et), 0, Math.PI * 2); ctx.stroke(); ctx.restore();
        }
        if (m.over) {
          ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, 0, m.W, m.H);
          ctx.fillStyle = '#fff'; ctx.font = 'bold 22px sans-serif'; ctx.textAlign = 'center';
          ctx.fillText('游戏结束', m.W / 2, m.H / 2 - 12);
          ctx.font = '16px sans-serif'; ctx.fillText('得分 ' + m.score, m.W / 2, m.H / 2 + 18);
          ctx.textAlign = 'left'; ctx.restore();
        } else if (m.aiming) {
          chUpdateAim();
          var lv = m.aimLevel, arad = gmrgRad(lv), ax = m.aimX, pr = chPredict(ax, arad);
          ctx.save();
          ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.setLineDash([6, 6]); ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(ax, pr.y + arad); ctx.lineTo(ax, m.circle ? m.cy + m.CR : m.H); ctx.stroke(); ctx.setLineDash([]);
          ctx.beginPath(); ctx.arc(pr.x, pr.y, arad, 0, Math.PI * 2);
          ctx.fillStyle = gmrgColor(lv); ctx.globalAlpha = 0.45; ctx.fill(); ctx.restore();
        }
      }
      function chLoop(t) {
        if (!chG || chG.over) return;
        var dt = chG.last ? Math.min((t - chG.last) / 1000, 0.033) : 0.016;
        chG.last = t;
        chPhysics(dt); chRender();
        chG.raf = requestAnimationFrame(chLoop);
      }
      function chOver() {
        if (!chG || chG.over) return;
        chG.over = true;
        if (chG.raf) cancelAnimationFrame(chG.raf);
        chRender();
      }
      function chAimDown(e) {
        if (!chG || chG.over) return;
        chG.aiming = true;
        chG.aimLevel = 1 + Math.floor(Math.random() * 4);
        chAimMove(e);
      }
      function chUpdateAim() {
        if (!chG || !chG.aiming || typeof chG.lastClientX !== 'number') return;
        var r = chG.container.getBoundingClientRect();
        var Z = chG.z;
        var cw = Math.max(1, r.width / Z), chh = Math.max(1, r.height / Z);
        var disp = Math.max(1, Math.min(cw, chh));
        var ox = (cw - disp) / 2;
        var scale = disp / 300;
        var rad = gmrgRad(chG.aimLevel);
        var x = ((chG.lastClientX - r.left) / Z - ox) / scale;
        x = Math.max(chG.cx - (chG.CR - rad - 1), Math.min(chG.cx + (chG.CR - rad - 1), x));
        chG.aimX = x;
      }
      function chAimMove(e) {
        if (!chG || !chG.aiming) return;
        chG.lastClientX = e.clientX;
        chUpdateAim();
      }
      function chAimUp() {
        if (!chG || chG.over) return;
        chG.aiming = false;
        var now = Date.now();
        if (chG.pending) { chG.pending = null; chG.lastDrop = now; }
        else if (chG.lastDrop && now - chG.lastDrop < 300) { chG.pending = { level: chG.aimLevel }; return; }
        else chG.lastDrop = now;
        var level = chG.aimLevel, rad = gmrgRad(level), x = chG.aimX;
        chG.balls.push({ x: x, y: -rad * 2, vx: 0, vy: 0, r: rad, level: level, rot: 0, rotv: 0, flash: false });
      }
      function chStart() {
        chStop();
        var container = $('game-mrg-container'), canvas = $('game-mrg-canvas');
        if (!container || !canvas) return;
        var ctx = canvas.getContext('2d');
        chG = {
          container: container, canvas: canvas, ctx: ctx,
          balls: [], effects: [], score: 0, over: false, raf: 0, last: 0,
          overTime: 0, nearTime: 0, lineShown: false, lineFade: 0,
          aiming: false, aimX: 0, aimLevel: 1, pending: null, lastDrop: 0, lastClientX: 0,
          z: 1, scale: 1, display: 300, circle: true, ox: 0, oy: 0, ro: null
        };
        chSync();
        chScore();
        window.addEventListener('resize', chSync);
        chG.ro = new ResizeObserver(chSync);
        if (chG.container) chG.ro.observe(chG.container);
        if (stage) chG.ro.observe(stage);
        chG.raf = requestAnimationFrame(chLoop);
      }
      var container = $('game-mrg-container');
      if (container) {
        container.addEventListener('pointerdown', chAimDown);
        container.addEventListener('pointermove', chAimMove);
        container.addEventListener('pointerup', chAimUp);
      }
      var restartBtn = $('game-mrg-restart');
      if (restartBtn) restartBtn.addEventListener('click', chStart);
      chStart();
      return {
        start: chStart,
        fit: chSync,
        detach: function () { chStop(); stage.innerHTML = ''; }
      };
    }

    function chBrowserShow(stage, cardId) {
      function $(id) { return stage.querySelector('#' + id); }
      var uid = 'chbrw' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
      var saveKey = 'chBrwTabs_' + (cardId || uid);
      var chPart = 'persist:browser';
      var chT = [], chA = null, chSeq = 0;
      var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
      stage.innerHTML = '<div style="position:absolute;inset:0;display:flex;flex-direction:column;overflow:hidden;background:var(--glass-bg,#fff);">' +
        '<div class="browser-tabbar"><div class="browser-tabs" id="ch-tabs-' + uid + '"></div></div>' +
        '<div class="browser-addressbar">' +
        '<button class="browser-nav-btn" id="ch-back-' + uid + '" title="后退"><i class="fa-solid fa-arrow-left"></i></button>' +
        '<button class="browser-nav-btn" id="ch-fwd-' + uid + '" title="前进"><i class="fa-solid fa-arrow-right"></i></button>' +
        '<button class="browser-nav-btn" id="ch-ref-' + uid + '" title="刷新"><i class="fa-solid fa-rotate"></i></button>' +
        '<input type="text" class="browser-url" id="ch-url-' + uid + '" placeholder="输入网址，或输入关键词搜索" spellcheck="false">' +
        '<button class="browser-nav-btn" id="ch-go-' + uid + '" title="前往"><i class="fa-solid fa-arrow-right-to-bracket"></i></button>' +
        '</div>' +
        '<div class="browser-content" style="min-height:0;">' +
        '<div id="ch-wvc-' + uid + '" style="width:100%;height:100%;position:relative;display:none;"></div>' +
        '<div class="browser-history" id="ch-home-' + uid + '"></div>' +
        '</div></div>';
      function sv() {
        try {
          var arr = [];
          for (var i = 0; i < chT.length; i++) {
            var t = chT[i];
            arr.push({ url: t.url || '', title: t.title || '新标签页', favicon: t.favicon || '' });
          }
          localStorage.setItem(saveKey, JSON.stringify(arr));
        } catch (e) {}
      }
      function synNotify() { try { window.dispatchEvent(new CustomEvent('brw-sync', { detail: uid })); } catch (e) {} }
      function brwHist() { try { var h = JSON.parse(localStorage.getItem('browserHistory') || '[]'); return Array.isArray(h) ? h : []; } catch (e) { return []; } }
      function brwHistSave(h) { try { localStorage.setItem('browserHistory', JSON.stringify(h)); synNotify(); } catch (e) {} }
      function histAdd(url, title) {
        if (!url || url === 'about:blank') return;
        var h = brwHist();
        var idx = -1, i;
        for (i = 0; i < h.length; i++) if (h[i].url === url) { idx = i; break; }
        var rec;
        if (idx !== -1) { rec = h[idx]; rec.count = (rec.count || 1) + 1; rec.title = title || rec.title; rec.time = Date.now(); h.splice(idx, 1); }
        else rec = { title: title || url, url: url, favicon: '', time: Date.now(), count: 1 };
        h.unshift(rec);
        if (h.length > 50) h = h.slice(0, 50);
        brwHistSave(h);
      }
      function homeList() {
        try {
          var c = JSON.parse(localStorage.getItem('browserHomeCustom') || '[]');
          if (Array.isArray(c) && c.length) return c;
        } catch (e) {}
        var h0 = brwHist();
        if (h0.length) {
          var hidden = []; try { hidden = JSON.parse(localStorage.getItem('browserHomeHidden') || '[]'); } catch (e) {}
          var doms = {}, k, u, dom, pr;
          for (var i = 0; i < h0.length; i++) {
            u = h0[i]; if (hidden.indexOf(u.url) > -1) continue;
            dom = ''; try { dom = new URL(u.url).hostname.replace(/^\.?www\./, ''); } catch (e) { dom = u.url; }
            pr = doms[dom]; if (!pr || (u.count || 1) > (pr.count || 1)) doms[dom] = u;
          }
          var out = []; for (k in doms) { if (doms.hasOwnProperty(k) && doms[k].url) out.push(doms[k]); }
          out.sort(function (a, b) { return (b.time || 0) - (a.time || 0); }); out = out.slice(0, 7);
          if (out.length) return out;
        }
        return [
          { url: 'https://www.baidu.com', title: '百度' },
          { url: 'https://www.bing.com', title: '必应' },
          { url: 'https://www.bilibili.com', title: '哔哩哔哩' },
          { url: 'https://douyin.com', title: '抖音' },
          { url: 'https://github.com', title: 'GitHub' }
        ];
      }
      function _hmDomain(u) {
        try { return new URL(u).hostname.replace(/^\.?www\./, ''); } catch (e) { return u || ''; }
      }
      function _rdCustom() { try { var c = JSON.parse(localStorage.getItem('browserHomeCustom') || '[]'); return Array.isArray(c) ? c : []; } catch (e) { return []; } }
      function _rdHidden() { try { var c = JSON.parse(localStorage.getItem('browserHomeHidden') || '[]'); return Array.isArray(c) ? c : []; } catch (e) { return []; } }
      function rdHome() {
        var el = $('ch-home-' + uid); if (!el) return;
        var hidden = _rdHidden(), hs = {}, i, x;
        for (i = 0; i < hidden.length; i++) hs[hidden[i]] = 1;
        var custom = _rdCustom();
        var histA = brwHist();
        var dm = {};
        for (i = 0; i < histA.length; i++) {
          x = histA[i]; if (hs[x.url]) continue;
          var k = _hmDomain(x.url), p = dm[k];
          if (!p || (x.count || 1) > (p.count || 1)) dm[k] = x;
        }
        var its = Object.keys(dm).map(function (k) { return dm[k]; }).sort(function (a, b) { return (b.time || 0) - (a.time || 0); }).slice(0, 7);
        var hg = '<div class="browser-home-grid" data-total="' + (its.length + 1) + '">';
        for (i = 0; i < its.length; i++) {
          x = its[i];
          hg += '<div class="browser-home-card" data-url="' + esc(x.url) + '">';
          hg += '<div class="browser-home-icon">' + (x.favicon ? '<img src="' + esc(x.favicon) + '">' : '<i class="fa-solid fa-globe"></i>') + '</div>';
          hg += '<button class="browser-home-del" data-url="' + esc(x.url) + '" title="删除"><i class="fa-solid fa-xmark"></i></button>';
          hg += '<div class="browser-home-title">' + esc(x.title || x.url) + '</div></div>';
        }
        hg += '<div class="browser-home-card browser-home-history" data-act="history"><div class="browser-home-icon"><i class="fa-solid fa-clock-rotate-left"></i></div><div class="browser-home-title">历史记录</div></div>';
        for (i = 0; i < custom.length; i++) {
          x = custom[i];
          hg += '<div class="browser-home-card browser-home-custom" data-url="' + esc(x.url) + '">';
          hg += '<div class="browser-home-icon">' + (x.favicon ? '<img src="' + esc(x.favicon) + '">' : '<i class="fa-solid fa-globe"></i>') + '</div>';
          hg += '<button class="browser-home-del browser-home-custom-del" data-url="' + esc(x.url) + '" title="删除"><i class="fa-solid fa-xmark"></i></button>';
          hg += '<div class="browser-home-title">' + esc(x.title || x.url) + '</div></div>';
        }
        if (custom.length < 16) hg += '<div class="browser-home-card browser-home-add" data-act="addcustom"><div class="browser-home-icon"><i class="fa-solid fa-plus"></i></div><div class="browser-home-title">添加</div></div>';
        hg += '</div>';
        var hh = '', h2 = histA.slice(0, 20);
        for (i = 0; i < h2.length; i++) {
          hh += '<div class="browser-history-item" data-u="' + esc(h2[i].url) + '"><span class="history-icon"><i class="fa-solid fa-globe"></i></span><span class="history-info"><span class="history-title">' + esc(h2[i].title || h2[i].url) + '</span><span class="history-url">' + esc(h2[i].url) + '</span></span></div>';
        }
        el.innerHTML = hg +
          '<div class="history-header"><span class="history-title-text">历史记录</span><button type="button" class="history-clear-all" id="ch-clr-' + uid + '">清空</button></div>' +
          (hh || '<div style="text-align:center;color:var(--text-secondary);padding:12px;">暂无历史记录</div>');
        el.onclick = function (e) {
          var db = e.target.closest ? e.target.closest('.browser-home-del') : null;
          if (db) {
            e.stopPropagation();
            var du = db.getAttribute('data-url');
            var cus = _rdCustom().filter(function (c) { return c.url !== du; });
            localStorage.setItem('browserHomeCustom', JSON.stringify(cus));
            var hid2 = _rdHidden(); if (hid2.indexOf(du) === -1) hid2.push(du);
            localStorage.setItem('browserHomeHidden', JSON.stringify(hid2));
            rdHome(); return;
          }
          var it = e.target.closest ? e.target.closest('[data-u],[data-url],[data-act]') : null;
          if (!it) return;
          var act = it.getAttribute('data-act');
          if (act === 'history') { var hdr = el.querySelector('.history-header'); if (hdr) hdr.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
          if (act === 'addcustom') {
            var u2 = prompt('输入网址，例如 https://example.com');
            if (u2) {
              if (!/^https?\:\/\//i.test(u2)) u2 = 'https://' + u2;
              var c3 = _rdCustom(); c3.push({ title: u2, url: u2, favicon: '' });
              localStorage.setItem('browserHomeCustom', JSON.stringify(c3));
              try { window.dispatchEvent(new CustomEvent('brw-sync', { detail: uid })); } catch (ex) {}
              rdHome();
            }
            return;
          }
          var u = it.getAttribute('data-url') || it.getAttribute('data-u');
          if (u) nav(u);
        };
        var c = $('ch-clr-' + uid);
        if (c) c.onclick = function (e) { e.stopPropagation(); brwHistSave([]); rdHome(); };
      }
      function wvc() { return $('ch-wvc-' + uid); }
      function urlIn() { return $('ch-url-' + uid); }
      function fnd(id) { for (var i = 0; i < chT.length; i++) if (chT[i].id === id) return chT[i]; return null; }
      function mk(t, act) {
        var wv = document.createElement('webview');
        wv.id = 'ch-wv-' + uid + '-' + t.id;
        wv.setAttribute('allowpopups', '');
        wv.setAttribute('partition', chPart);
        if (chWvPreloadPath) {
          wv.setAttribute('preload', 'file:///' + chWvPreloadPath.replace(/\\/g, '/'));
        }
        wv.style.cssText = 'width:100%;height:100%;position:absolute;top:0;left:0;';
        wv.style.display = act ? '' : 'none';
        t.webview = wv;
        wvc().appendChild(wv);
        wv.addEventListener('console-message', function (e) {
          var cm = e.message || '';
          if (cm.indexOf('[ChMusic]') === 0) {
            var cml = [];
            try { cml = JSON.parse(cm.substring('[ChMusic]'.length)) || []; } catch (er) {}
            var ctid = 'chbrw-' + uid + '-' + t.id;
            if (window.chMusicUpdateSource) window.chMusicUpdateSource(ctid, cml);
          }
        });
        wv.addEventListener('new-window', function (e) { e.preventDefault(); var u = e.url; if (u && u !== 'about:blank' && u !== 'about:blank#blocked' && !/^(jsbridge|cxstudy):\/\//.test(u)) nt(u); });
        wv.addEventListener('will-navigate', function (e) { if (/^(jsbridge|cxstudy):\/\//.test(e.url || '')) e.preventDefault(); if (t.id === chA && e.url && e.url !== 'about:blank') urlIn().value = e.url; });
        wv.addEventListener('did-navigate', function (e) { if (e.url && e.url !== 'about:blank') { if (t.id === chA) urlIn().value = e.url; t.url = e.url; sv(); histAdd(e.url, t.title); } });
        wv.addEventListener('did-navigate-in-page', function (e) { if (e.isMainFrame && t.id === chA) urlIn().value = e.url; });
        wv.addEventListener('page-title-updated', function (e) { t.title = e.title; sv(); if (t.id === chA) rd(); });
        wv.addEventListener('page-favicon-updated', function (e) { if (e.favicons && e.favicons.length) { t.favicon = e.favicons[0]; sv(); } });
        function chGrabMedia(fin) {
          try {
            var wcid = 0;
            try { wcid = wv.getWebContentsId(); } catch (ew2) {}
            if (window.electronAPI && window.electronAPI.chMusicProbe && wcid) {
              window.electronAPI.chMusicProbe(wcid).then(function (r2) {
                r2 = r2 || {};
                var rl2 = r2.list || [];
                if (window.chMusicUpdateSource) window.chMusicUpdateSource('chbrw-' + uid + '-' + t.id, rl2);
                if (fin) fin(rl2.length > 0);
              }).catch(function (err2) {
                if (fin) fin(true);
              });
            } else {
              wv.executeJavaScript("(function(){var r=[];function sc(doc){var els=doc.querySelectorAll('audio,video');for(var i=0;i<els.length;i++){var el=els[i];if(!el||el.ended||!el.src&&!el.currentSrc)continue;var d=el.duration||0,c=el.currentTime||0;if(el.paused&&(!c||c<=0))continue;var cv=el.getAttribute?el.getAttribute('poster')||'':'';if(!cv){var og=doc.querySelector('meta[property=\"og:image\"]');if(og&&og.content)cv=og.content;}if(!cv){var im=doc.querySelectorAll('img');for(var j=0;j<im.length;j++){if(im[j]&&im[j].naturalWidth>80){cv=im[j].src||'';break;}}}r.push({title:(doc.title||'').slice(0,80),dur:d,cur:c,paused:!!el.paused,cover:cv});}var fs=doc.querySelectorAll('iframe');for(var k=0;k<fs.length;k++){try{var fd=fs[k].contentDocument;if(fd)sc(fd);}catch(e){}}}sc(document);return r;})()").then(function (list) {
                if (window.chMusicUpdateSource) window.chMusicUpdateSource('chbrw-' + uid + '-' + t.id, list || []);
                if (fin) fin(list && list.length > 0);
              }).catch(function (err2) {
                if (fin) fin(true);
              });
            }
          } catch (e2) {}
        }
        wv.addEventListener('media-started-playing', function () { t.audible = true; if (t._audibleTimer) { clearTimeout(t._audibleTimer); t._audibleTimer = null; } rd(); chGrabMedia(); });
        wv.addEventListener('media-paused', function () { if (t._audibleTimer) clearTimeout(t._audibleTimer); t._audibleTimer = setTimeout(function () { t.audible = false; t._audibleTimer = null; rd(); }, 3000); chGrabMedia(); });
        var chPollTimer = null;
        function chPoll() {
          chPollTimer = null;
          if (!wv || !wv.parentNode) { chPollTimer = setTimeout(chPoll, 1000); return; }
          chGrabMedia(function (has9) { chPollTimer = setTimeout(chPoll, has9 ? 3000 : 1000); });
        }
        try { chPoll(); } catch (ez2) {}
        wv.addEventListener('dom-ready', function () {
          if (!wv.parentNode) return;
          try {
            var wcid = wv.getWebContentsId();
            var wcm = window.__chHomeWcMap = (window.__chHomeWcMap || {});
            wcm[wcid] = { nt: nt, tab: t, tbId: 'chbrw-' + uid + '-' + t.id };
            if (!window.__chHomeOpenBound) {
              window.__chHomeOpenBound = true;
              if (window.electronAPI && window.electronAPI.onHomeOpenNewTab) {
                window.electronAPI.onHomeOpenNewTab(function (d) {
                  try {
                    var du = d && d.url, dw = d && d.wcId;
                    if (!du || du === 'about:blank' || du === 'about:blank#blocked' || /^(jsbridge|cxstudy):\/\//.test(du)) return;
                    var dent = (window.__chHomeWcMap || {})[dw];
                    if (dent && dent.nt) dent.nt(du);
                  } catch (er) {}
                });
              }
            }
            if (window.electronAPI && window.electronAPI.registerHomeBrowserWebview) window.electronAPI.registerHomeBrowserWebview(wcid);
          } catch (e2) {}
          wv.insertCSS('::-webkit-scrollbar{width:6px;height:6px;}::-webkit-scrollbar-thumb{background:rgba(128,128,128,.6);border-radius:3px;}').catch(function () {}); fit();
        });
      }
      function rd() {
        var el = $('ch-tabs-' + uid), html = '';
        for (var i = 0; i < chT.length; i++) { var t = chT[i]; html += '<div class="browser-tab' + (t.id === chA ? ' active' : '') + '" data-id="' + t.id + '">' + (t.favicon ? '<img class="browser-tab-icon" src="' + esc(t.favicon) + '">' : '<i class="fa-solid fa-globe browser-tab-icon-default"></i>') + (t.audible ? '<span class="browser-tab-audio audible"><i class="fa-solid fa-volume-high"></i></span>' : '') + '<span class="browser-tab-title">' + esc(t.title || '新标签页') + '</span><span class="browser-tab-close">×</span></div>'; }
        html += '<button class="browser-new-tab" id="ch-newt-' + uid + '" title="新建标签页"><i class="fa-solid fa-plus"></i></button>';
        el.innerHTML = html;
        el.onclick = function (e) {
          var cb = e.target.closest('.browser-tab-close');
          if (cb) { e.stopPropagation(); ct(cb.parentElement.getAttribute('data-id')); return; }
          var tb = e.target.closest('.browser-tab');
          if (tb) at(tb.getAttribute('data-id'));
        };
        var nb = $('ch-newt-' + uid); if (nb) nb.onclick = function () { nt(); };
        document.addEventListener('brw-sync', function (e) { if (e && e.detail === uid) return; if ($('ch-home-' + uid)) { var tchA = fnd(chA); if (!tchA || !tchA.webview || !tchA.webview.src || tchA.webview.src === 'about:blank') rdHome(); } });
      }
      function nt(url) {
        var t = { id: Date.now() + '-' + (++chSeq), url: url || '', title: '新标签页' };
        chT.push(t);
        mk(t, true);
        at(t.id);
        sv();
        var un = urlIn(); if (url) un.value = url; else un.value = '';
        setTimeout(function () { un.focus(); }, 50);
      }
      function at(id) {
        for (var i = 0; i < chT.length; i++) { var t = chT[i]; if (t.webview) t.webview.style.display = t.id === id ? '' : 'none'; }
        chA = id;
        var t = fnd(id);
        if (t && t.url) { wvc().style.display = ''; $('ch-home-' + uid).style.display = 'none'; urlIn().value = t.url; }
        else { wvc().style.display = 'none'; $('ch-home-' + uid).style.display = ''; urlIn().value = ''; rdHome(); }
        if (t && t.webview && t.url && t.url !== 'about:blank' && (!t.webview.src || t.webview.src === 'about:blank')) t.webview.src = t.url;
        rd();
      }
      function ct(id) {
        var idx = -1; for (var i = 0; i < chT.length; i++) if (chT[i].id === id) { idx = i; break; }
        if (idx < 0) return;
        var t = chT[idx];
        if (t.webview && t.webview.parentNode) t.webview.parentNode.removeChild(t.webview);
        chT.splice(idx, 1);
        sv();
        if (chT.length === 0) { chA = null; $('ch-home-' + uid).style.display = ''; wvc().style.display = 'none'; urlIn().value = ''; rd(); return; }
        if (chA === id) at(chT[Math.min(idx, chT.length - 1)].id); else rd();
      }
      function toFull(v) {
        v = (v || '').trim().replace(/`/g, ''); if (!v) return '';
        if (/^[a-z][a-z0-9+.-]*:/i.test(v) && !/^https?:/i.test(v)) { try { if (window.electronAPI && window.electronAPI.openExternal) window.electronAPI.openExternal(v); } catch (e) {} return ''; }
        if (!v.startsWith('http')) {
          if (v.indexOf('.') > 0 && v.indexOf(' ') < 0) { var isIP = /^(\d{1,3}\.){3}\d{1,3}(:\d+)?(\/.*)?$/.test(v); var isLocal = v.indexOf('localhost') === 0 || v.indexOf('127.') === 0; v = (isIP || isLocal ? 'http://' : 'https://') + v; }
          else v = 'https://www.baidu.com/s?wd=' + encodeURIComponent(v);
        }
        return v;
      }
      function nav(v) {
        v = toFull(v); if (!v) return;
        var t = fnd(chA);
        if (t) {
          t.url = v; sv(); urlIn().value = v;
          wvc().style.display = '';
          $('ch-home-' + uid).style.display = 'none';
          if (t.webview) { if (!t.webview.src || t.webview.src === 'about:blank') t.webview.setAttribute('src', v); else t.webview.loadURL(v); }
        } else nt(v);
      }
      $('ch-back-' + uid).onclick = function () { var t = fnd(chA); if (t && t.webview && t.webview.canGoBack()) t.webview.goBack(); };
      $('ch-fwd-' + uid).onclick = function () { var t = fnd(chA); if (t && t.webview && t.webview.canGoForward()) t.webview.goForward(); };
      $('ch-ref-' + uid).onclick = function () { var t = fnd(chA); if (t && t.webview) t.webview.reload(); };
      $('ch-go-' + uid).onclick = function () { nav(urlIn().value); };
      urlIn().addEventListener('keydown', function (e) { if (e.key === 'Enter') nav(urlIn().value); });
      function start() {
        var sd = []; try { sd = JSON.parse(localStorage.getItem(saveKey) || '[]'); } catch (e) {}
        if (!(sd && sd.length)) sd = [{ url: '', title: '新标签页' }];
        for (var i = 0; i < sd.length; i++) { var s = sd[i]; chT.push({ id: Date.now() + '-' + (++chSeq), url: s.url || '', title: s.title || '新标签页', favicon: s.favicon || '' }); }
        for (var i2 = 0; i2 < chT.length; i2++) mk(chT[i2], i2 === chT.length - 1);
        if (chT.length) at(chT[chT.length - 1].id);
        rdHome();
      }
      function stop() {
        for (var i = 0; i < chT.length; i++) { var t = chT[i]; if (t.webview && t.webview.parentNode) t.webview.parentNode.removeChild(t.webview); }
        chT = []; chA = null;
      }
      function fit() {
        var hc = stage.closest ? stage.closest('.ch-grid-card') : null;
        if (!hc) return;
        var szf = chGridSize(hc);
        var sf = parseFloat(chMlaScale(szf.w, szf.h, 4)) || 1;
        var zbf = chGridCards[cardId] || {};
        var zf = zbf.zoom !== undefined ? zbf.zoom : (parseFloat(hc.style.getPropertyValue('--ch-work-zoom')) || 1);
        var bz = zbf.bzoom !== undefined ? zbf.bzoom : (parseFloat(hc.style.getPropertyValue('--ch-brw-zoom')) || 1);
        var cscale = (zf * sf) || 1;
        hc.style.setProperty('--ch-work-scale', '1');
        hc.style.setProperty('--ch-brz', cscale.toFixed(3));
        hc.style.setProperty('--ch-brw-zoom', bz.toFixed(3));
        chT.forEach(function (t) {
          var fw = t.webview;
          if (fw && typeof fw.insertCSS === 'function') {
            try {
              fw.insertCSS('html{zoom:' + bz.toFixed(3) + '!important;}').then(function (k) {
                if (fw.__chBrwZoomKey) { try { fw.removeInsertedCSS(fw.__chBrwZoomKey); } catch (e) {} }
                fw.__chBrwZoomKey = k;
              }).catch(function () {});
            } catch (e) {}
          }
        });
      }
      start();
      return { start: start, fit: fit, detach: function () { stop(); stage.innerHTML = ''; } };
    }
})();