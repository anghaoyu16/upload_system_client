/* 截图工具 - 全屏覆盖层（每个显示器一个窗口，支持鼠标 / 触屏 / 触控笔） */
(function () {
  'use strict';
  var ov = window.ssOverlay || null;
  var state = {
    displayId: 0,
    bounds: { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight },
    scale: 1,
    windows: [],
    hover: null,
    phase: 'select',        // 'select' | 'confirm' | 'done'
    pending: false,
    dragging: false,
    dragStart: null,
    downTarget: null,
    sel: null,
    confirmRect: null,
    confirmTarget: null,
    done: false,
    markTimer: 0,
    mode: 'shot',
    active: true,
    bgLoaded: false
  };

  function $(id) { return document.getElementById(id); }
  function vw() { return window.innerWidth || 0; }
  function vh() { return window.innerHeight || 0; }
  function px(n) { return Math.max(0, Math.round(n)) + 'px'; }

  function clampRect(rect) {
    var x = Math.max(0, Math.min(vw(), rect.x));
    var y = Math.max(0, Math.min(vh(), rect.y));
    var w = Math.max(0, Math.min(vw() - x, rect.w));
    var h = Math.max(0, Math.min(vh() - y, rect.h));
    return { x: x, y: y, w: w, h: h };
  }

  // 用四块半透明遮罩围出"洞"（rect 为本地 CSS 坐标；null 则全屏变暗）
  function setHole(rect) {
    var t = $('ss-dim-top'), b = $('ss-dim-bottom'), l = $('ss-dim-left'), r = $('ss-dim-right');
    if (!t || !b || !l || !r) return;
    if (!rect) {
      t.style.display = 'block';
      t.style.left = '0px'; t.style.top = '0px'; t.style.width = vw() + 'px'; t.style.height = vh() + 'px';
      b.style.display = 'none'; l.style.display = 'none'; r.style.display = 'none';
      return;
    }
    var c = clampRect(rect);
    t.style.display = b.style.display = l.style.display = r.style.display = 'block';
    t.style.left = '0px'; t.style.top = '0px'; t.style.width = vw() + 'px'; t.style.height = px(c.y);
    b.style.left = '0px'; b.style.top = px(c.y + c.h); b.style.width = vw() + 'px'; b.style.height = px(vh() - c.y - c.h);
    l.style.left = '0px'; l.style.top = px(c.y); l.style.width = px(c.x); l.style.height = px(c.h);
    r.style.left = px(c.x + c.w); r.style.top = px(c.y); r.style.width = px(vw() - c.x - c.w); r.style.height = px(c.h);
  }

  function hitTest(gx, gy) {
    var list = state.windows || [];
    for (var i = 0; i < list.length; i++) {
      var w = list[i];
      if (gx >= w.x && gx < w.x + w.w && gy >= w.y && gy < w.y + w.h) return w;
    }
    return null;
  }

  function winLocalRect(w) {
    return { x: w.x - state.bounds.x, y: w.y - state.bounds.y, w: w.w, h: w.h };
  }

  function hideHoverUI() {
    var hl = $('ss-hl'), tag = $('ss-tag');
    if (hl) hl.style.display = 'none';
    if (tag) tag.style.display = 'none';
  }

  // 悬停（或选中）某个窗口；w 为 null 表示全屏（桌面 / 任务栏 / 空白）
  function showHover(w) {
    state.hover = w;
    var hl = $('ss-hl'), tag = $('ss-tag');
    if (!hl || !tag) return;
    if (!w) {
      hl.style.display = 'block';
      hl.style.left = '0px'; hl.style.top = '0px'; hl.style.width = vw() + 'px'; hl.style.height = vh() + 'px';
      tag.textContent = '全屏  ' + Math.round(vw() * (state.scale || 1)) + ' × ' + Math.round(vh() * (state.scale || 1));
      tag.style.display = 'block';
      tag.style.left = '0px'; tag.style.top = '0px';
      var twf = tag.offsetWidth || 140;
      var thf = tag.offsetHeight || 24;
      tag.style.left = px(Math.max(4, (vw() - twf) / 2));
      tag.style.top = px(Math.max(4, vh() - thf - 18));
      setHole({ x: 0, y: 0, w: vw(), h: vh() });
      return;
    }
    var r = clampRect(winLocalRect(w));
    hl.style.display = 'block';
    hl.style.left = px(r.x); hl.style.top = px(r.y); hl.style.width = px(r.w); hl.style.height = px(r.h);
    var title = String(w.title || '').slice(0, 46);
    var dimTxt = (w.pw && w.ph) ? ('  ' + w.pw + ' × ' + w.ph) : '';
    tag.textContent = title + dimTxt;
    tag.style.display = 'block';
    tag.style.left = '0px'; tag.style.top = '0px';
    var tw = tag.offsetWidth || 160;
    var th = tag.offsetHeight || 24;
    var tx = r.x;
    var ty = r.y - th - 8;
    if (ty < 4) ty = r.y + 8;
    if (tx + tw > vw() - 6) tx = Math.max(4, vw() - tw - 6);
    tag.style.left = px(tx); tag.style.top = px(ty);
    setHole(r);
  }

  function showSel(rect) {
    var sel = $('ss-sel'), sz = $('ss-sel-size');
    if (!sel || !sz) return;
    if (!rect) {
      sel.style.display = 'none'; sz.style.display = 'none';
      state.sel = null;
      return;
    }
    var r = clampRect(rect);
    state.sel = r;
    sel.style.display = 'block';
    sel.style.left = px(r.x); sel.style.top = px(r.y); sel.style.width = px(r.w); sel.style.height = px(r.h);
    sz.style.display = 'block';
    sz.textContent = Math.round(r.w * (state.scale || 1)) + ' × ' + Math.round(r.h * (state.scale || 1));
    sz.style.left = px(r.x);
    sz.style.top = px(Math.max(2, r.y - 22));
    setHole(r);
  }

  /* ============ 确认操作条（标记 / 取消 / 确定） ============ */
  function placeBar(rect) {
    var bar = $('ss-bar');
    if (!bar) return;
    bar.style.left = '0px'; bar.style.top = '0px';
    var bw = bar.offsetWidth || 190;
    var bh = bar.offsetHeight || 42;
    var gap = 8;
    // 水平：贴选区右侧（右边对齐），并限制在屏幕内
    var left = rect.x + rect.w - bw;
    if (left + bw > vw() - 4) left = vw() - bw - 4;
    if (left < 4) left = 4;
    // 垂直：优先外侧下方 → 内侧下方 → 外侧上方
    var top;
    if (rect.y + rect.h + gap + bh <= vh() - 4) top = rect.y + rect.h + gap;
    else if (rect.y + rect.h - bh - gap >= 4) top = rect.y + rect.h - bh - gap;
    else if (rect.y - gap - bh >= 4) top = rect.y - gap - bh;
    else top = Math.max(4, Math.min(vh() - bh - 4, rect.y + rect.h + gap));
    bar.style.left = px(left);
    bar.style.top = px(top);
  }

  function enterConfirm(rect, target) {
    if (state.phase !== 'select') return;
    var r = clampRect(rect);
    if (r.w < 2 || r.h < 2) r = clampRect({ x: 0, y: 0, w: vw(), h: vh() });
    state.phase = 'confirm';
    state.confirmRect = r;
    state.confirmTarget = target || { type: 'region' };
    hideHoverUI();
    var tip = $('ss-tip'); if (tip) tip.style.display = 'none';
    state.sel = r;
    var sel = $('ss-sel'), sz = $('ss-sel-size');
    if (sel) {
      sel.style.display = 'block';
      sel.style.left = px(r.x); sel.style.top = px(r.y); sel.style.width = px(r.w); sel.style.height = px(r.h);
    }
    if (sz) sz.style.display = 'none';
    setHole(r);
    var bar = $('ss-bar');
    if (bar) bar.classList.add('show');
    placeBar(r);
  }

  function closeMarkTip() {
    var tip = $('ss-mark-tip');
    if (tip) tip.style.display = 'none';
    if (state.markTimer) { clearTimeout(state.markTimer); state.markTimer = 0; }
  }

  function showMarkTip() {
    var tip = $('ss-mark-tip'), bar = $('ss-bar');
    if (!tip) return;
    tip.style.display = 'block';
    tip.style.left = '0px'; tip.style.top = '0px';
    var tw = tip.offsetWidth || 140, th = tip.offsetHeight || 26;
    var br = bar && bar.classList.contains('show') ? bar.getBoundingClientRect() : null;
    var x = br ? br.left : 8;
    var y = br ? br.top - th - 8 : 8;
    if (y < 4) y = br ? br.bottom + 6 : 8;
    if (x + tw > vw() - 4) x = vw() - tw - 4;
    if (x < 4) x = 4;
    tip.style.left = px(x); tip.style.top = px(y);
    if (state.markTimer) clearTimeout(state.markTimer);
    state.markTimer = setTimeout(closeMarkTip, 1600);
  }

  function confirmRecord() {
    if (state.phase !== 'confirm' || state.done) return;
    state.done = true;
    state.phase = 'done';
    var t = state.confirmTarget || { type: 'region' };
    var r = state.confirmRect || { x: 0, y: 0, w: vw(), h: vh() };
    var sel = { x: Math.round(r.x), y: Math.round(r.y), w: Math.max(1, Math.round(r.w)), h: Math.max(1, Math.round(r.h)) };
    var payload = { displayId: state.displayId, type: 'region', x: sel.x, y: sel.y, w: sel.w, h: sel.h, sel: sel };
    if (t.type === 'window' && t.hwnd) {
      var win = null;
      for (var i = 0; i < state.windows.length; i++) {
        if (state.windows[i].hwnd === t.hwnd) { win = state.windows[i]; break; }
      }
      payload = {
        displayId: state.displayId, type: 'window', hwnd: t.hwnd,
        title: (win && win.title) || t.title || '',
        exe: (win && win.exe) || t.exe || '',
        sel: sel
      };
    } else if (t.type === 'fullscreen') {
      payload = { displayId: state.displayId, type: 'fullscreen', sel: sel };
    }
    if (ov && typeof ov.pickRecord === 'function') ov.pickRecord(payload);
  }

  function confirmOk() {
    if (state.phase !== 'confirm' || state.done) return;
    if (state.mode === 'record') { confirmRecord(); return; }
    state.done = true;
    state.phase = 'done';
    var t = state.confirmTarget || { type: 'region' };
    var r = state.confirmRect || { x: 0, y: 0, w: vw(), h: vh() };
    if (t.type === 'window' && t.hwnd) {
      var tw = null;
      for (var wi = 0; wi < state.windows.length; wi++) {
        if (state.windows[wi].hwnd === t.hwnd) { tw = state.windows[wi]; break; }
      }
      if (ov && ov.pickWindow) ov.pickWindow(t.hwnd, (tw && tw.exe) || '');
      return;
    }
    if (ov && ov.pickRegion) {
      ov.pickRegion({ displayId: state.displayId, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) });
    }
  }

  function confirmCancel() {
    if (state.phase !== 'confirm' || state.done) return;
    state.done = true;
    state.phase = 'done';
    if (ov && ov.cancel) ov.cancel();
  }

  function confirmEdit() {
    if (state.phase !== 'confirm' || state.done) return;
    state.done = true;
    state.phase = 'done';
    var t = state.confirmTarget || { type: 'region' };
    var r = state.confirmRect || { x: 0, y: 0, w: vw(), h: vh() };
    if (ov && typeof ov.edit === 'function') {
      ov.edit({
        type: t.type,
        hwnd: t.hwnd || 0,
        displayId: state.displayId,
        x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h)
      });
    }
  }

  function cancelAll() {
    if (state.done) return;
    state.done = true;
    if (ov && ov.cancel) ov.cancel();
  }

  /* ============ 指针事件（鼠标 / 触屏 / 触控笔） ============ */
  document.addEventListener('pointerdown', function (e) {
    if (state.done || state.phase !== 'select') return;
    if (e.button !== 0) return;
    if (e.target && e.target.closest && e.target.closest('#ss-mode-switch')) return;
    notifyActive();
    e.preventDefault();
    var gx = state.bounds.x + e.clientX;
    var gy = state.bounds.y + e.clientY;
    state.downTarget = hitTest(gx, gy);
    state.dragStart = { x: e.clientX, y: e.clientY };
    state.pending = true;
    state.dragging = false;
  });

  document.addEventListener('pointermove', function (e) {
    if (state.done || state.phase !== 'select') return;
    notifyActive();
    if (state.pending && state.dragStart) {
      var dx = e.clientX - state.dragStart.x;
      var dy = e.clientY - state.dragStart.y;
      if (!state.dragging && (Math.abs(dx) > 5 || Math.abs(dy) > 5)) {
        state.dragging = true;
        hideHoverUI();
      }
    }
    if (state.dragging) {
      var x = Math.max(0, Math.min(vw(), e.clientX));
      var y = Math.max(0, Math.min(vh(), e.clientY));
      var sx = state.dragStart.x, sy = state.dragStart.y;
      showSel({ x: Math.min(sx, x), y: Math.min(sy, y), w: Math.abs(x - sx), h: Math.abs(y - sy) });
      return;
    }
    if (state.pending) return;
    if (e.pointerType === 'touch') return;
    var gx = state.bounds.x + e.clientX;
    var gy = state.bounds.y + e.clientY;
    var w = hitTest(gx, gy);
    if (w !== state.hover) showHover(w);
  });

  function onPointerEnd(e) {
    if (state.done || state.phase !== 'select') return;
    if (!state.pending) return;
    state.pending = false;
    var wasDragging = state.dragging;
    state.dragging = false;
    if (wasDragging) {
      var r = state.sel;
      if (r && r.w >= 4 && r.h >= 4) {
        enterConfirm({ x: r.x, y: r.y, w: r.w, h: r.h }, { type: 'region' });
        return;
      }
      showSel(null);
    }
    var t = state.downTarget;
    if (t) {
      enterConfirm(winLocalRect(t), { type: 'window', hwnd: t.hwnd });
    } else {
      enterConfirm({ x: 0, y: 0, w: vw(), h: vh() }, { type: 'fullscreen' });
    }
  }
  document.addEventListener('pointerup', onPointerEnd);
  document.addEventListener('pointercancel', function () {
    if (state.phase !== 'select') return;
    state.pending = false;
    state.dragging = false;
    showSel(null);
    if (!state.done) showHover(state.hover);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (state.phase === 'confirm') confirmCancel();
      else cancelAll();
    } else if (e.key === 'Enter') {
      if (state.phase === 'confirm') { e.preventDefault(); confirmOk(); }
    }
  });

  document.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    if (state.phase === 'confirm') return;
    cancelAll();
  });

  function applyModeUi() {
    var sw = $('ss-mode-switch');
    if (sw) {
      var btns = sw.querySelectorAll('.ss-mode-btn');
      for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('active', btns[i].getAttribute('data-mode') === state.mode);
    }
    var tip = $('ss-tip');
    if (tip) tip.textContent = state.mode === 'record'
      ? '单击窗口录制 · 悬停任务栏/桌面录制全屏 · 拖动框选任意区域 · Esc / 右键取消'
      : '单击窗口截取窗口 · 悬停任务栏/桌面截取全屏 · 拖动框选任意区域 · Esc / 右键取消';
    var mk = $('ss-bar-mark');
    if (mk) mk.style.display = state.mode === 'record' ? 'none' : '';
    var ok = $('ss-bar-ok');
    if (ok) {
      ok.title = state.mode === 'record' ? '开始录制' : '保存截图并复制到剪贴板';
      var sp = ok.querySelector('span');
      if (sp) sp.textContent = state.mode === 'record' ? '开始录制' : '确定';
    }
  }

  function resetConfirmToSelect() {
    if (state.phase !== 'confirm') return;
    state.phase = 'select';
    state.confirmRect = null;
    state.confirmTarget = null;
    var bar = $('ss-bar');
    if (bar) bar.classList.remove('show');
    var sel = $('ss-sel'), sz = $('ss-sel-size');
    if (sel) sel.style.display = 'none';
    if (sz) sz.style.display = 'none';
    state.sel = null;
    applyActiveUi();
  }

  function bindModeSwitch() {
    var sw = $('ss-mode-switch');
    if (!sw) return;
    sw.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.ss-mode-btn') : null;
      if (!b) return;
      e.stopPropagation();
      var m = b.getAttribute('data-mode') === 'record' ? 'record' : 'shot';
      if (m === state.mode) return;
      resetConfirmToSelect();
      state.mode = m;
      applyModeUi();
      try { if (ov && ov.setMode) ov.setMode(m); } catch (err) {}
    });
  }


  function applyActiveUi() {
    var sw = $('ss-mode-switch');
    var tip = $('ss-tip');
    if (state.active) {
      if (sw) sw.style.display = '';
      if (tip) tip.style.display = state.phase === 'confirm' ? 'none' : '';
      if (state.phase === 'select') showHover(state.hover || null);
      return;
    }
    state.pending = false;
    state.dragging = false;
    state.dragStart = null;
    state.hover = null;
    if (sw) sw.style.display = 'none';
    if (tip) tip.style.display = 'none';
    hideHoverUI();
    var sel = $('ss-sel'), sz = $('ss-sel-size'), bar = $('ss-bar');
    if (sel) sel.style.display = 'none';
    if (sz) sz.style.display = 'none';
    if (bar) bar.classList.remove('show');
    // 非当前显示器：只显示冻结画面，不压暗、不高亮、不显示操作条
    setHole({ x: 0, y: 0, w: vw(), h: vh() });
  }

  function onActiveDisplay(id) {
    if (state.phase !== 'select') return;
    var isA = Number(id) === Number(state.displayId);
    if (isA === !!state.active) return;
    state.active = isA;
    state.hover = null;
    applyActiveUi();
  }

  function notifyActive() {
    if (state.active) return;
    state.active = true;
    state.hover = null;
    applyActiveUi();
    try { if (ov && ov.setActiveDisplay) ov.setActiveDisplay(state.displayId); } catch (e) {}
  }

  function onInit(d) {
    if (!d) return;
    state.mode = d.mode === 'record' ? 'record' : 'shot';
    applyModeUi();
    state.displayId = d.displayId || 0;
    state.bounds = d.bounds || { x: 0, y: 0, width: vw(), height: vh() };
    state.scale = d.scaleFactor || 1;
    state.windows = Array.isArray(d.windows) ? d.windows : [];
    state.active = (d.activeDisplayId == null) ? true : (Number(d.activeDisplayId) === Number(state.displayId));
    state.hover = null;
    state.bgLoaded = false;
    applyActiveUi();
    var src = state.active ? (d.background || '') : '';
    if (!src) {
      try { var bgEl = $('ss-bg'); if (bgEl) { bgEl.removeAttribute('src'); } } catch (e) {}
      notifyReady();
      return;
    }
    loadBackground(src, true);
  }

  function notifyReady() {
    try { if (ov && typeof ov.ready === 'function') ov.ready(); } catch (e) {}
  }
  function notifyBgReady() {
    try { if (ov && typeof ov.bgReady === 'function') ov.bgReady(); } catch (e) {}
  }
  function loadBackground(src, alsoReady) {
    var bg = $('ss-bg');
    if (!bg || !src) { notifyBgReady(); if (alsoReady) notifyReady(); return; }
    var finished = false;
    var fin = function () {
      if (finished) return;
      finished = true;
      state.bgLoaded = true;
      notifyBgReady();
      if (alsoReady) notifyReady();
    };
    try {
      bg.onload = fin;
      bg.onerror = fin;
      bg.src = src;
      if (typeof bg.decode === 'function') bg.decode().then(fin).catch(fin);
    } catch (e) { fin(); }
    setTimeout(fin, 1500);
  }

  /* 操作条按钮 */
  function bindBar() {
    var ok = $('ss-bar-ok'), cn = $('ss-bar-cancel'), mk = $('ss-bar-mark');
    if (ok) ok.addEventListener('click', function (e) { e.stopPropagation(); confirmOk(); });
    if (cn) cn.addEventListener('click', function (e) { e.stopPropagation(); confirmCancel(); });
    if (mk) mk.addEventListener('click', function (e) { e.stopPropagation(); confirmEdit(); });
  }

  if (ov && ov.onInit) ov.onInit(onInit);
  if (ov && ov.onCancel) ov.onCancel(function () { state.done = true; });
  if (ov && ov.onMode) {
    ov.onMode(function (m) {
      var nm = m === 'record' ? 'record' : 'shot';
      if (nm === state.mode) return;
      resetConfirmToSelect();
      state.mode = nm;
      applyModeUi();
    });
  }
  if (ov && ov.onActiveDisplay) {
    ov.onActiveDisplay(function (id) { onActiveDisplay(id); });
  }
  if (ov && ov.onBg) {
    ov.onBg(function (d) {
      if (!d || !d.background) return;
      loadBackground(d.background, false);
    });
  }
  bindBar();
  bindModeSwitch();
  // 覆盖层显示后主进程会把窗口从工作区高度扩展到整屏（含任务栏），尺寸变化时按新视口重算遮罩/提示
  window.addEventListener('resize', function () {
    if (state.phase === 'select') applyActiveUi();
  });
  setHole(null);
})();
