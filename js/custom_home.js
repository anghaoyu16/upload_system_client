//upload-system-client Custom Home
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  var API = window.electronAPI || {};
  var toast = window.showToast || function () {};
  var GRID_COLS = 32, GRID_ROWS = 20;
  var CH_RANGE = {
    'mc-last': { minW: 3, minH: 3, maxW: 20, maxH: 10 },
    'mc-account': { minW: 3, minH: 3, maxW: 20, maxH: 12 },
    'work-tree': { minW: 3, minH: 3, maxW: 32, maxH: 14 },
    'resource-tree': { minW: 3, minH: 3, maxW: 32, maxH: 14 },
    'search': { minW: 3, minH: 3, maxW: 32, maxH: 14 },
    'opacity': { minW: 3, minH: 3, maxW: 32, maxH: 14 },
    'setting': { minW: 3, minH: 3, maxW: 32, maxH: 16 },
    'games': { minW: 3, minH: 3, maxW: 32, maxH: 20 }
  };
  var CH_SET_META = {
    theme: { name: '主题颜色', icon: 'fa-palette', desc: '主题色与深色模式' },
    bg: { name: '背景', icon: 'fa-image', desc: '背景类型与毛玻璃' },
    opacity: { name: '透明度', icon: 'fa-droplet', desc: '透明与毛玻璃' },
    cardstyle: { name: '卡片样式', icon: 'fa-sliders', desc: '圆角/半透明/默认样式' },
    font: { name: '字体', icon: 'fa-font', desc: '字体粗细大小与颜色' },
    a11y: { name: '无障碍', icon: 'fa-universal-access', desc: '音效/缩放/点击反馈' }
  };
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
    var w = Math.max(minW, Math.min(saved.w || dw, maxW));
    var h = Math.max(minH, Math.min(saved.h || dh, maxH));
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

  function chMlaScale(w, h, den) {
    var grid = root();
    var cellW = grid ? grid.clientWidth / GRID_COLS : 40;
    var cellH = grid ? grid.clientHeight / GRID_ROWS : 40;
    if (!cellW || !isFinite(cellW) || cellW < 1) cellW = 40;
    if (!cellH || !isFinite(cellH) || cellH < 1) cellH = 40;
    var gs = (Math.sqrt(cellW * cellH) / 40).toFixed(3);
    if (grid) grid.style.setProperty('--mla-gs', gs);
    var s = Math.sqrt(((w * cellW) / (8 * 40)) * ((h * cellH) / (den * 40)));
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
      if (c.dataset.type === 'work-tree' || c.dataset.type === 'resource-tree' || c.dataset.type === 'search' || c.dataset.type === 'opacity' || c.dataset.type === 'setting') chTreeZoom(c);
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
      else if (c.dataset.type === 'mc-last') {
        var sv = chGridCards[c.dataset.cardId] || {};
        if (sv.zoom) c.style.setProperty('--ch-work-zoom', sv.zoom);
      }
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
    if (!silent) toast('已添加 上次启动 卡片', 'success');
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
    if (!silent) toast('已添加 账户 卡片', 'success');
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
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-folder-tree"></i> 作业文件夹<button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-work-empty"><div class="shimmer-card">正在加载...</div></div>' +
      '<i class="ch-resize-handle"></i>';
    chRenderWorkBody(card);
    grid.appendChild(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加 作业文件夹 卡片', 'success');
  }
  function chRenderWorkBody(card) {
    if (!card) return;
    var empty = card.querySelector('.ch-work-empty');
    if (!empty) return;
    if (typeof window.renderWorkTreeWidget !== 'function') {
      empty.innerHTML = '<div class="empty-state">请在作业上传系统中登录后使用</div>';
      return;
    }
    window.renderWorkTreeWidget(empty, (card.dataset.cardId || 'wt') + '_');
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
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid fa-box-archive"></i> 素材库<button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-work-empty"><div class="shimmer-card">正在加载...</div></div>' +
      '<i class="ch-resize-handle"></i>';
    chRenderResourceBody(card);
    grid.appendChild(card);
    chCardsAdd(cid);
    if (!silent) toast('已添加 素材库 卡片', 'success');
  }
  function chRenderResourceBody(card) {
    if (!card) return;
    var empty = card.querySelector('.ch-work-empty');
    if (!empty) return;
    if (typeof window.renderResourceTreeWidget !== 'function') {
      empty.innerHTML = '<div class="empty-state">登录后可用</div>';
      return;
    }
    window.renderResourceTreeWidget(empty, (card.dataset.cardId || 'rs') + '_');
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
    if (!silent) toast('已添加 搜索作业 卡片', 'success');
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
    chGridCards[cid] = saved;
    chGridSave();
    var rc = chPlaceRect(saved, 8, 7, 6, 4, 32, 16);
    var col = rc.col, row = rc.row, w = rc.w, h = rc.h;
    card.style.gridColumn = col + ' / span ' + w;
    card.style.gridRow = row + ' / span ' + h;
    card.style.setProperty('--ch-work-zoom', saved.zoom !== undefined ? saved.zoom : 1);
    chTreeZoom(card);
    card.innerHTML =
      '<div class="ch-card-handle mla-last-title"><i class="fa-solid ' + meta.icon + '"></i> ' + meta.name + '<button type="button" class="ch-card-config" title="卡片设置"><i class="fa-solid fa-gear"></i></button><button type="button" class="ch-card-remove" title="移除卡片"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="ch-work-empty ch-setting-empty"></div>' +
      '<i class="ch-resize-handle"></i>';
    chRenderSettingBody(card);
    grid.appendChild(card);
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
  var chActiveCard = null;
  var CH_GAMES_NAMES = { '2048': '2048', 'ttt': '井字棋', 'lttt': '循环井字棋', 'mrg': '合成' };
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
    else if (window.chGames) window.chGames.open(gid, stage);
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
    q('.co-c').addEventListener('input', function () {
      var v = parseInt(this.value, 10) || 0;
      q('.co-cv').textContent = v + '%';
      localStorage.setItem('cardOpacity', v);
      chOpacityApply();
    });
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
    q('.co-bb').addEventListener('input', function () {
      var v = parseInt(this.value, 10) || 0;
      q('.co-bbv').textContent = v + 'px';
      localStorage.setItem('bgBlurAmount', v);
      chOpacityApply();
    });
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
    q('.co-cb').addEventListener('input', function () {
      var v = parseInt(this.value, 10) || 0;
      q('.co-cbv').textContent = v + 'px';
      localStorage.setItem('cardBlurAmount', v);
      chOpacityApply();
    });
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
    function setTheme(color) {
      localStorage.setItem('themeColor', color);
      var cs = empty.querySelectorAll('.ch-th-color');
      for (var i = 0; i < cs.length; i++) cs[i].classList.toggle('selected', cs[i].getAttribute('data-color') === color);
      q('.ch-th-custom').value = color;
      q('.ch-th-custom-text').textContent = color;
      chApplyAppearance();
    }
    empty.addEventListener('click', function (e) {
      var cc = e.target.closest ? e.target.closest('.ch-th-color') : null;
      if (cc) { setTheme(cc.getAttribute('data-color')); return; }
    });
    q('.ch-th-custom').addEventListener('input', function () { setTheme(this.value); });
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
    q('.ch-cs-radius').addEventListener('input', function () { q('.ch-cs-radiusv').textContent = this.value + 'px'; save(); });
    q('.ch-cs-pradius').addEventListener('input', function () { q('.ch-cs-pradiusv').textContent = this.value + 'px'; save(); });
    q('.ch-cs-alpha').addEventListener('input', function () { q('.ch-cs-alphav').textContent = this.value + '%'; save(); });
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
    q('.cf-fw').addEventListener('input', function () {
      var v = parseInt(this.value, 10) || 400;
      q('.cf-fwv').textContent = v;
      localStorage.setItem('fontWeight', v);
      applyFontNow();
    });
    q('.cf-fs').addEventListener('input', function () {
      var v = parseInt(this.value, 10) || 80;
      q('.cf-fsv').textContent = v + '%';
      localStorage.setItem('fontSize', v);
      applyFontNow();
    });
    q('.cf-fc').addEventListener('input', function () {
      var v = this.value;
      q('.cf-fcv').textContent = v;
      localStorage.setItem('fontColor', v);
      applyFontNow();
    });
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
    q('.ca-zoom').addEventListener('input', function () {
      var v = parseInt(this.value, 10) || 100;
      q('.ca-zoomv').textContent = v + '%';
      localStorage.setItem('zoomFactor', v);
      if (API && API.setZoomFactor) API.setZoomFactor(v / 100);
      var wzs = document.getElementById('zoom-slider');
      if (wzs) { wzs.value = v; }
    });
    q('.ca-tap').addEventListener('change', function () {
      localStorage.setItem('tapFeedbackEnabled', this.checked ? 'true' : 'false');
      if (typeof window.syncA11ySettings === 'function') { try { window.syncA11ySettings(); } catch (e) {} }
    });
    q('.ca-winop').addEventListener('input', function () {
      var v = parseInt(this.value, 10) || 100;
      q('.ca-winopv').textContent = v + '%';
      if (API && API.setWindowOpacity) API.setWindowOpacity(v / 100);
      var dev = document.getElementById('appearance-window-opacity-slider');
      if (dev) dev.value = v;
    });
    q('.ca-skip').addEventListener('change', function () {
      localStorage.setItem('skipAnim', this.checked ? 'true' : 'false');
      if (this.checked) document.body.classList.add('no-anim');
      else document.body.classList.remove('no-anim');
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
    var title = card.dataset.type === 'resource-tree' ? '素材库设置' : (card.dataset.type === 'search' ? '搜索作业设置' : (card.dataset.type === 'mc-last' ? '继续游玩设置' : (card.dataset.type === 'games' ? '小游戏设置' : (isSet ? (CH_SET_META[card.dataset.set] || CH_SET_META.opacity).name + '设置' : '作业文件夹设置'))));
    var typeRow = '';
    if (isSet) {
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
    dlg.innerHTML =
      '<h3>' + title + '</h3>' +
      '<div class="ch-config-body">' +
        typeRow +
        '<div class="ch-config-row"><span>卡片内容缩放</span><input type="range" min="25" max="200" step="5" class="ch-config-range"><span class="ch-config-val">100%</span></div>' +
      '</div>' +
      '<div class="modal-actions"><button type="button" class="btn btn-outline" id="ch-config-close">关闭</button></div>';
    ov.appendChild(dlg);
    document.body.appendChild(ov);
    ov.classList.add('show');
    var cur = parseFloat(card.style.getPropertyValue('--ch-work-zoom')) || 1;
    var rg = dlg.querySelector('.ch-config-range');
    var val = dlg.querySelector('.ch-config-val');
    rg.value = cur * 100;
    val.textContent = Math.round(cur * 100) + '%';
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
      else chTreeZoom(card);
    }
    var ipw = dlg.querySelector('.ch-cfg-ipw');
    var imenu = null;
    if (ipw) {
      var ibtn = ipw.querySelector('.ip-selector-btn');
      function buildMenu() {
        var m = document.createElement('div');
        m.className = 'ip-selector-menu ch-cfg-float-menu';
        m.style.display = 'none';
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
    function close() {
      if (imenu) { imenu.remove(); imenu = null; }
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

  function mcLaunch(rec, card) {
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
    toast('启动中', '正在通过 Windows Terminal 启动 ' + vid + ' ...', 'info', 3000, false);
    API.mcLaunchInstance({ folderPath: folder, versionId: vid, username: uname, isOnline: isOnline, profileId: pid, accessToken: atk }).then(function (res) {
      if (res && res.ok) {
        toast('已启动', '实例 ' + vid + ' 已在 Windows Terminal 中启动', 'success', 4000, false);
        var nr = { folder: folder, version: vid, time: Date.now() };
        try { localStorage.setItem('mcLastLaunch', JSON.stringify(nr)); } catch (e) {}
        try {
          var lts = JSON.parse(localStorage.getItem('mcLaunchTimes') || '{}') || {};
          lts[String(folder) + '|' + String(vid)] = Date.now();
          localStorage.setItem('mcLaunchTimes', JSON.stringify(lts));
        } catch (e) {}
        chCardSet(card, nr);
      } else toast('启动失败', (res && res.msg) || '未知错误', 'error', 5000, true);
    });
  }
  function mcLastJson() {
    try { return JSON.parse(localStorage.getItem('mcLastLaunch') || 'null'); } catch (e) { return null; }
  }
  function chLaunch(card) { mcLaunch(card ? chCardRec(card) : mcLastJson(), card); }
  function chEnsurePc() {
    var pc = document.getElementById('ch-pick-wrap');
    if (pc) return pc;
    pc = document.createElement('div');
    pc.className = 'ch-pick-wrap';
    pc.id = 'ch-pick-wrap';
    document.body.appendChild(pc);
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
  function chOpenPicker(btn) {
    var pc = chEnsurePc();
    pc.innerHTML = '';
    pc.classList.add('show');
    var tt = document.createElement('div');
    tt.className = 'ch-pick-title';
    tt.textContent = '添加卡片';
    pc.appendChild(tt);
    var row = document.createElement('div');
    row.className = 'ch-pick-item';
    row.innerHTML = '<i class="fa-solid fa-gamepad"></i><span class="ch-pick-name">Minecraft启动器-上次启动</span><span class="ch-pick-vid">最近一次启动的版本</span>';
    row.addEventListener('click', function () {
      chAddMcLastCard();
      chHidePc();
      chRenderPcPos(btn);
    });
    pc.appendChild(row);
    var row2 = document.createElement('div');
    row2.className = 'ch-pick-item';
    row2.innerHTML = '<i class="fa-solid fa-user"></i><span class="ch-pick-name">Minecraft账户</span><span class="ch-pick-vid">离线 / Microsoft 账户</span>';
    row2.addEventListener('click', function () {
      chAddMcAccountCard();
      chHidePc();
      chRenderPcPos(btn);
    });
    pc.appendChild(row2);
    var row3 = document.createElement('div');
    row3.className = 'ch-pick-item';
    row3.innerHTML = '<i class="fa-solid fa-folder-tree"></i><span class="ch-pick-name">作业文件夹</span><span class="ch-pick-vid">作业目录树</span>';
    row3.addEventListener('click', function () {
      chAddWorkCard();
      chHidePc();
      chRenderPcPos(btn);
    });
    pc.appendChild(row3);
    var row4 = document.createElement('div');
    row4.className = 'ch-pick-item';
    row4.innerHTML = '<i class="fa-solid fa-box-archive"></i><span class="ch-pick-name">素材库</span><span class="ch-pick-vid">素材目录树</span>';
    row4.addEventListener('click', function () {
      chAddResourceCard();
      chHidePc();
      chRenderPcPos(btn);
    });
    pc.appendChild(row4);
    var row5 = document.createElement('div');
    row5.className = 'ch-pick-item';
    row5.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i><span class="ch-pick-name">搜索作业</span><span class="ch-pick-vid">搜索其他人的作业</span>';
    row5.addEventListener('click', function () {
      chAddSearchCard();
      chHidePc();
      chRenderPcPos(btn);
    });
    pc.appendChild(row5);
    var gamesList = [
      { gid: '2048', icon: 'fa-table-cells', name: '2048', vid: '数字合成小游戏' },
      { gid: 'ttt', icon: 'fa-hashtag', name: '井字棋', vid: '经典三行三列对弈' },
      { gid: 'lttt', icon: 'fa-circle-notch', name: '循环井字棋' },
      { gid: 'mrg', icon: 'fa-merge', name: '合成', vid: '方糖合成小游戏' }
    ];
    var row5g = document.createElement('div');
    row5g.className = 'ch-pick-item ch-pick-expand';
    row5g.innerHTML = '<i class="fa-solid fa-gamepad"></i><span class="ch-pick-name">小游戏</span><span class="ch-pick-state ch-pick-toggle"><i class="fa-solid fa-chevron-down"></i></span>';
    row5g.addEventListener('click', function () {
      var sub = pc.querySelector('.ch-pick-sub');
      if (sub) {
        pc.removeChild(sub);
        pc.classList.remove('expanded');
        chRenderPcPos(btn);
        return;
      }
      var box = document.createElement('div');
      box.className = 'ch-pick-sub';
      for (var gi = 0; gi < gamesList.length; gi++) {
        (function (ginfo) {
          var sr = document.createElement('div');
          sr.className = 'ch-pick-item ch-pick-subitem';
          sr.innerHTML = '<i class="fa-solid ' + ginfo.icon + '"></i><span class="ch-pick-name">' + ginfo.name + '</span><span class="ch-pick-vid">' + ginfo.vid + '</span>';
          sr.addEventListener('click', function () {
            chAddGamesCard(ginfo.gid, true);
            chHidePc();
            chRenderPcPos(btn);
          });
          box.appendChild(sr);
        })(gamesList[gi]);
      }
      pc.insertBefore(box, row5g.nextSibling);
      pc.classList.add('expanded');
      chRenderPcPos(btn);
    });
    pc.appendChild(row5g);
    var row6 = document.createElement('div');
    row6.className = 'ch-pick-item ch-pick-expand';
    row6.innerHTML = '<i class="fa-solid fa-gear"></i><span class="ch-pick-name">设置</span><span class="ch-pick-state ch-pick-toggle"><i class="fa-solid fa-chevron-down"></i></span>';
    row6.addEventListener('click', function () {
      var sub = pc.querySelector('.ch-pick-sub');
      if (sub) {
        pc.removeChild(sub);
        pc.classList.remove('expanded');
        chRenderPcPos(btn);
        return;
      }
      var box = document.createElement('div');
      box.className = 'ch-pick-sub';
      for (var k in CH_SET_META) {
        (function (sk, sm) {
          var sr = document.createElement('div');
          sr.className = 'ch-pick-item ch-pick-subitem';
          sr.innerHTML = '<i class="fa-solid ' + sm.icon + '"></i><span class="ch-pick-name">' + sm.name + '</span><span class="ch-pick-vid">' + sm.desc + '</span>';
          sr.addEventListener('click', function () {
            chAddSettingCard(sk);
            chRemovePcSub(pc);
            chRenderPcPos(btn);
          });
          box.appendChild(sr);
        })(k, CH_SET_META[k]);
      }
      pc.insertBefore(box, row6.nextSibling);
      pc.classList.add('expanded');
      chRenderPcPos(btn);
    });
    pc.appendChild(row6);
    chRenderPcPos(btn);
  }
  function chRemovePcSub(pc) {
    var sub = pc && pc.querySelector ? pc.querySelector('.ch-pick-sub') : null;
    if (sub) pc.removeChild(sub);
    if (pc) pc.classList.remove('expanded');
    chHidePc();
  }
  function chRenderPcPos(btn) {
    var pc = chEnsurePc();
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
    card.parentNode && card.parentNode.removeChild(card);
    if (cid && chGridCards[cid]) { delete chGridCards[cid]; chGridSave(); }
    var arr = [];
    try { arr = JSON.parse(localStorage.getItem('chCardsAdded') || '[]') || []; } catch (e) {}
    var idx = arr.indexOf(cid);
    if (idx >= 0) { arr.splice(idx, 1); try { localStorage.setItem('chCardsAdded', JSON.stringify(arr)); } catch (e) {} }
    if (cid && cid.indexOf('mc-last') === 0) { try { localStorage.removeItem('chLast_' + cid); } catch (e) {} }
    toast('已移除卡片', 'info');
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
      else if (cid.indexOf('opacity-') === 0) {
        if (!document.getElementById('ch-card-' + cid)) chMakeSettingCard(cid, 'opacity', true);
      }
      else if (cid.indexOf('setting-') === 0 && !document.getElementById('ch-card-' + cid)) {
        chMakeSettingCard(cid, (chGridCards[cid] || {}).set || 'opacity', true);
      }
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
      if (rm) { chRemoveCard(card); return; }
      var cf = e.target.closest ? e.target.closest('.ch-card-config') : null;
      if (cf) { chOpenWorkConfig(card); return; }
      var la = e.target.closest ? e.target.closest('.ch-launch') : null;
      if (la) { chLaunch(card); return; }
      var pk = e.target.closest ? e.target.closest('.ch-pick') : null;
      if (pk) { chPickInstance(pk); return; }
      if (card && card.dataset.type === 'mc-account') {
        var tb = e.target.closest ? e.target.closest('.mla-account-tab') : null;
        if (tb) {
          try { localStorage.setItem('mcAccountTab', tb.getAttribute('data-id')); } catch (ex) {}
          chRefreshAccounts();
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
          var sDen = card.dataset.type === 'mc-account' ? 6 : 4;
          card.style.setProperty('--mla-s', chMlaScale(nw, nh, sDen));
          if (card.dataset.type === 'work-tree' || card.dataset.type === 'resource-tree' || card.dataset.type === 'search' || card.dataset.type === 'opacity' || card.dataset.type === 'setting') chTreeZoom(card);
          if (card.dataset.type === 'games' && window.chGames) window.chGames.fit();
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
        chGridCards[id] = { c: col, r: row, w: parseInt(mw, 10), h: parseInt(mh, 10), zoom: olds.zoom };
        chGridSave();
        if (hd && card.dataset.type === 'mc-last') chRenderMcLastBody(card, parseInt(mw, 10), parseInt(mh, 10));
        if (hd && card.dataset.type === 'mc-account') chRenderMcAccountBody(card);
        if (hd && (card.dataset.type === 'work-tree' || card.dataset.type === 'resource-tree' || card.dataset.type === 'search' || card.dataset.type === 'opacity' || card.dataset.type === 'setting')) chTreeZoom(card);
        if (hd && card.dataset.type === 'games' && window.chGames) window.chGames.fit();
      }
      card.addEventListener('pointermove', onMove);
      card.addEventListener('pointerup', onUp);
      card.addEventListener('pointercancel', onUp);
    });
  }

  function render() {
    var el = root();
    if (!el) return;
    chGridLoad();
    chBindGrid();
    chRestoreCards();
    var pageEl = document.getElementById('page-custom-home');
    if (pageEl && !pageEl.dataset.chFit) {
      pageEl.dataset.chFit = '1';
      var mo = new MutationObserver(function () {
        if (pageEl.classList.contains('active')) chRefreshAllScales();
      });
      mo.observe(pageEl, { attributes: true, attributeFilter: ['class'] });
      if (pageEl.classList.contains('active')) chRefreshAllScales();
    }
    window.addEventListener('resize', chRefreshAllScales);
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
                  showToast('启动中', '正在通过 Windows Terminal 启动 ' + vid + ' ...', 'info', 3000, false);
                  window.electronAPI.mcLaunchInstance({ folderPath: mcActiveFolder, versionId: vid, username: uname, isOnline: isOnline, profileId: pid, accessToken: atk }).then(function(res){
                    if (res && res.ok) {
                      showToast('已启动', '实例 ' + vid + ' 已在 Windows Terminal 中启动', 'success', 4000, false);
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
        var rect = container.getBoundingClientRect();
        var Wpx = Math.max(1, Math.round(rect.width));
        var Hpx = Math.max(1, Math.round(rect.height));
        var dpr = window.devicePixelRatio || 1;
        canvas.width = Math.round(Wpx * dpr);
        canvas.height = Math.round(Hpx * dpr);
        var display = Math.max(150, Math.min(Wpx, Hpx));
        var scale = display / 300;
        var ox = (Wpx - display) / 2, oy = (Hpx - display) / 2;
        ctx.setTransform(scale * dpr, 0, 0, scale * dpr, ox * dpr, oy * dpr);
        chG.W = 300; chG.H = 300; chG.cx = 150; chG.cy = 150; chG.CR = 150; chG.lineY = 45;
        chG.scale = scale; chG.ox = ox; chG.oy = oy; chG.display = display; chG.circle = true; chG.z = 1;
      }
      function chStop() {
        if (chG && chG.raf) cancelAnimationFrame(chG.raf);
        window.removeEventListener('resize', chSync);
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
      function chAimMove(e) {
        if (!chG || !chG.aiming) return;
        var r = chG.container.getBoundingClientRect();
        var rad = gmrgRad(chG.aimLevel);
        var x = (e.clientX - r.left - chG.ox) / chG.scale;
        x = Math.max(chG.cx - (chG.CR - rad - 1), Math.min(chG.cx + (chG.CR - rad - 1), x));
        chG.aimX = x;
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
          aiming: false, aimX: 0, aimLevel: 1, pending: null, lastDrop: 0,
          z: 1, scale: 1, display: 300, circle: true, ox: 0, oy: 0
        };
        chSync();
        chScore();
        window.addEventListener('resize', chSync);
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
})();