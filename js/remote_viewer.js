/* 远程协助 - 独立画面窗口（显示 JPEG 帧 + 键鼠捕获，逻辑参考 rdp.html） */
(function () {
  'use strict';
  var api = window.remoteViewer;
  var canvas = document.getElementById('screen');
  var ctx = canvas.getContext('2d');
  var hint = document.getElementById('hint');
  var infoEl = document.getElementById('info');
  var dot = document.getElementById('dot');
  var connected = false;
  var isSelfConn = false;
  var remoteW = 0, remoteH = 0;

  function send(ev) {
    if (isSelfConn) return;
    api.sendInput(ev);
  }

  if (!api) { hint.textContent = '当前环境不支持远程协助'; return; }

  var latest = null, drawing = false;
  function pump() {
    if (drawing || !latest) return;
    var buf = latest;
    latest = null;
    drawing = true;
    var u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    var url = URL.createObjectURL(new Blob([u8], { type: 'image/jpeg' }));
    var img = new Image();
    img.onload = function () {
      try { URL.revokeObjectURL(url); } catch (e) {}
      if (canvas.width !== img.naturalWidth || canvas.height !== img.naturalHeight) {
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
      }
      ctx.drawImage(img, 0, 0);
      if (remoteW !== img.naturalWidth || remoteH !== img.naturalHeight) {
        remoteW = img.naturalWidth;
        remoteH = img.naturalHeight;
        updateInfo();
      }
      hint.style.display = 'none';
      drawing = false;
      pump();
    };
    img.onerror = function () {
      try { URL.revokeObjectURL(url); } catch (e) {}
      drawing = false;
      pump();
    };
    img.src = url;
  }

  api.onFrame(function (buf) {
    if (!buf) return;
    if (!connected) {
      connected = true;
      dot.classList.add('on');
    }
    latest = buf;
    pump();
  });

  api.onStatus(function (st) {
    if (st === 'closed' || st === 'disconnected') {
      connected = false;
      dot.classList.remove('on');
      hint.style.display = '';
      hint.textContent = '连接已断开';
    }
  });

  api.onInit(function (info) {
    if (!info) return;
    isSelfConn = !!info.self;
    var txt = (info.name ? info.name + ' · ' : '') + (info.host || '') + (isSelfConn ? ' · 本机自连（键鼠不回传）' : '');
    infoEl.setAttribute('data-base', txt);
    updateInfo();
  });

  function updateInfo() {
    var base = infoEl.getAttribute('data-base') || '';
    var res = remoteW && remoteH ? '  ' + remoteW + '×' + remoteH : '';
    infoEl.textContent = base + res;
  }

  function toNorm(e) {
    var r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    var nx = (e.clientX - r.left) / r.width;
    var ny = (e.clientY - r.top) / r.height;
    nx = Math.max(0, Math.min(1, nx));
    ny = Math.max(0, Math.min(1, ny));
    return { x: Math.round(nx * 65535), y: Math.round(ny * 65535) };
  }

  var lastMoveAt = 0;
  function sendMove(e) {
    var p = toNorm(e);
    if (!p) return;
    lastMoveAt = Date.now();
    send({ type: 'm', x: p.x, y: p.y });
  }
  canvas.addEventListener('mousemove', function (e) {
    if (!connected) return;
    if (Date.now() - lastMoveAt < 15) return;
    sendMove(e);
  });
  canvas.addEventListener('mousedown', function (e) {
    if (!connected) return;
    e.preventDefault();
    try { canvas.focus(); } catch (er) {}
    var p = toNorm(e);
    if (p) send({ type: 'm', x: p.x, y: p.y });
    send({ type: 'b', button: e.button === 2 ? 2 : (e.button === 1 ? 1 : 0), down: true });
  });
  window.addEventListener('mouseup', function (e) {
    if (!connected) return;
    send({ type: 'b', button: e.button === 2 ? 2 : (e.button === 1 ? 1 : 0), down: false });
  });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  canvas.addEventListener('wheel', function (e) {
    if (!connected) return;
    e.preventDefault();
    send({ type: 'w', delta: Math.round(e.deltaY) });
  }, { passive: false });

  var VK = {
    Backquote: 0xC0, Minus: 0xBD, Equal: 0xBB, BracketLeft: 0xDB, BracketRight: 0xDD, Backslash: 0xDC,
    Semicolon: 0xBA, Quote: 0xDE, Comma: 0xBC, Period: 0xBE, Slash: 0xBF,
    Backspace: 0x08, Tab: 0x09, Enter: 0x0D, Escape: 0x1B, Space: 0x20,
    ArrowLeft: 0x25, ArrowUp: 0x26, ArrowRight: 0x27, ArrowDown: 0x28,
    Insert: 0x2D, Delete: 0x2E, Home: 0x24, End: 0x23, PageUp: 0x21, PageDown: 0x22,
    ControlLeft: 0xA2, ControlRight: 0xA3, ShiftLeft: 0xA0, ShiftRight: 0xA1, AltLeft: 0xA4, AltRight: 0xA5,
    MetaLeft: 0x5B, MetaRight: 0x5C, CapsLock: 0x14, PrintScreen: 0x2C, ScrollLock: 0x91, Pause: 0x13,
    NumLock: 0x90, NumpadMultiply: 0x6A, NumpadAdd: 0x6B, NumpadSubtract: 0x6D, NumpadDecimal: 0x6E, NumpadDivide: 0x6F
  };
  (function () {
    for (var i = 0; i < 26; i++) VK['Key' + String.fromCharCode(65 + i)] = 0x41 + i;
    for (var d = 0; d < 10; d++) VK['Digit' + d] = 0x30 + d;
    for (var f = 1; f <= 12; f++) VK['F' + f] = 0x6F + f;
    for (var n = 0; n <= 9; n++) VK['Numpad' + n] = 0x60 + n;
  })();

  function sendKey(e, down) {
    if (!connected) return false;
    var vk = VK[e.code];
    if (vk === undefined && e.key && e.key.length === 1) {
      var c = e.key.toUpperCase().charCodeAt(0);
      if ((c >= 48 && c <= 57) || (c >= 65 && c <= 90)) vk = c;
    }
    if (vk === undefined) return false;
    e.preventDefault();
    send({ type: 'k', vk: vk, down: !!down });
    return true;
  }
  window.addEventListener('keydown', function (e) {
    if (e.code === 'F7' || e.key === 'F7') { e.preventDefault(); try { api.toggleFullscreen(); } catch (er) {} return; }
    sendKey(e, true);
  }, true);
  window.addEventListener('keyup', function (e) {
    if (e.code === 'F7' || e.key === 'F7') { e.preventDefault(); return; }
    sendKey(e, false);
  }, true);
  window.addEventListener('blur', function () {
    if (!connected) return;
    // 失焦时释放可能按住的修饰键，避免卡键
    [0xA0, 0xA2, 0xA4, 0x5B].forEach(function (vk) { send({ type: 'k', vk: vk, down: false }); });
  });

  document.getElementById('btn-min').addEventListener('click', function () { api.minimize(); });
  var btnMax = document.getElementById('btn-max');
  if (btnMax) btnMax.addEventListener('click', function () { api.maximize(); });
  if (api.onMaximized) api.onMaximized(function (m) {
    var ic = btnMax && btnMax.querySelector('.mdl');
    if (ic) ic.textContent = m ? '\uE923' : '\uE922';
  });
  var topBar = document.getElementById('top');
  if (topBar) topBar.addEventListener('dblclick', function (e) {
    if (e.target && e.target.closest && e.target.closest('button')) return;
    api.maximize();
  });
  document.getElementById('btn-close').addEventListener('click', function () { api.disconnect(); });
})();
