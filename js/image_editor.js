/* 图片编辑器（独立窗口，纯前端 canvas 标注） */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  var canvas = $('ed-canvas');
  var ctx = canvas.getContext('2d');
  var stage = $('ed-stage');
  var statusEl = $('ed-status');
  var ti = $('ed-text-input');
  var cropBar = $('ed-crop-bar');

  var COLORS = ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#00c7be', '#3b82f6', '#af52de', '#ffffff', '#111827'];
  var S = {
    img: null,
    baseUrl: '',
    source: null,
    shapes: [],
    undo: [],
    redo: [],
    tool: 'rect',
    color: COLORS[0],
    size: 4,
    scale: 1,
    drawing: null,
    crop: null,
    cropStart: null,
    cropReady: false,
    textPos: null
  };
  var statusTimer = 0;

  function setStatus(msg, dur) {
    statusEl.textContent = msg || '';
    statusEl.classList.toggle('show', !!msg);
    if (statusTimer) { clearTimeout(statusTimer); statusTimer = 0; }
    if (msg && dur !== 0) statusTimer = setTimeout(function () { statusEl.classList.remove('show'); statusTimer = 0; }, dur || 2200);
  }

  function normRect(x1, y1, x2, y2) {
    return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
  }

  function fontPx(size) { return Math.round(15 + (size || 4) * 3.5); }

  function toImg(e) {
    var rect = canvas.getBoundingClientRect();
    var iw = S.img ? (S.img.naturalWidth || S.img.width) : 1;
    var ih = S.img ? (S.img.naturalHeight || S.img.height) : 1;
    var x = (e.clientX - rect.left) / (S.scale || 1);
    var y = (e.clientY - rect.top) / (S.scale || 1);
    x = Math.max(0, Math.min(iw, x));
    y = Math.max(0, Math.min(ih, y));
    return { x: x, y: y };
  }

  /* ============ 渲染 ============ */
  function fit() {
    if (!S.img) return;
    var sw = Math.max(80, stage.clientWidth - 28);
    var sh = Math.max(80, stage.clientHeight - 28);
    var iw = S.img.naturalWidth || S.img.width;
    var ih = S.img.naturalHeight || S.img.height;
    var sc = Math.min(sw / iw, sh / ih);
    if (!(sc > 0)) sc = 1;
    if (sc > 4) sc = 4;
    S.scale = sc;
    var dpr = window.devicePixelRatio || 1;
    canvas.style.width = Math.round(iw * sc) + 'px';
    canvas.style.height = Math.round(ih * sc) + 'px';
    canvas.width = Math.max(1, Math.round(iw * sc * dpr));
    canvas.height = Math.max(1, Math.round(ih * sc * dpr));
  }

  function drawArrow(c2, x1, y1, x2, y2, lw) {
    var dx = x2 - x1, dy = y2 - y1;
    var len = Math.sqrt(dx * dx + dy * dy);
    if (len < 1) return;
    var head = Math.max(12, lw * 4);
    if (head > len * 0.65) head = len * 0.65;
    var ang = Math.atan2(dy, dx);
    var hx = x2 - Math.cos(ang) * head * 0.9;
    var hy = y2 - Math.sin(ang) * head * 0.9;
    c2.beginPath();
    c2.moveTo(x1, y1);
    c2.lineTo(hx, hy);
    c2.stroke();
    c2.beginPath();
    c2.moveTo(x2, y2);
    c2.lineTo(x2 - Math.cos(ang - 0.45) * head, y2 - Math.sin(ang - 0.45) * head);
    c2.lineTo(x2 - Math.cos(ang + 0.45) * head, y2 - Math.sin(ang + 0.45) * head);
    c2.closePath();
    c2.fill();
  }

  function getMosaicCanvas(s) {
    if (s._cache) return s._cache;
    if (!S.img) return null;
    var iw = S.img.naturalWidth || S.img.width;
    var ih = S.img.naturalHeight || S.img.height;
    var x = Math.round(Math.max(0, Math.min(iw - 1, s.x)));
    var y = Math.round(Math.max(0, Math.min(ih - 1, s.y)));
    var w = Math.max(1, Math.min(Math.round(s.w), iw - x));
    var h = Math.max(1, Math.min(Math.round(s.h), ih - y));
    var tmp = document.createElement('canvas');
    tmp.width = w; tmp.height = h;
    var t = tmp.getContext('2d');
    t.drawImage(S.img, x, y, w, h, 0, 0, w, h);
    var bs = Math.max(7, Math.min(26, Math.round(Math.min(w, h) / 9)));
    try {
      var id = t.getImageData(0, 0, w, h);
      var d = id.data;
      for (var by = 0; by < h; by += bs) {
        for (var bx = 0; bx < w; bx += bs) {
          var r = 0, g = 0, b = 0, a = 0, n = 0;
          var yEnd = Math.min(by + bs, h), xEnd = Math.min(bx + bs, w);
          for (var yy = by; yy < yEnd; yy++) {
            for (var xx = bx; xx < xEnd; xx++) {
              var i = (yy * w + xx) * 4;
              r += d[i]; g += d[i + 1]; b += d[i + 2]; a += d[i + 3]; n++;
            }
          }
          if (!n) continue;
          r = Math.round(r / n); g = Math.round(g / n); b = Math.round(b / n); a = Math.round(a / n);
          for (var yy2 = by; yy2 < yEnd; yy2++) {
            for (var xx2 = bx; xx2 < xEnd; xx2++) {
              var i2 = (yy2 * w + xx2) * 4;
              d[i2] = r; d[i2 + 1] = g; d[i2 + 2] = b; d[i2 + 3] = a;
            }
          }
        }
      }
      t.putImageData(id, 0, 0);
    } catch (e) {}
    s._cache = tmp;
    return tmp;
  }

  function drawShape(c2, s) {
    if (!s) return;
    c2.save();
    c2.lineCap = 'round';
    c2.lineJoin = 'round';
    c2.strokeStyle = s.color || '#ff3b30';
    c2.fillStyle = s.color || '#ff3b30';
    c2.lineWidth = s.size || 4;
    if (s.type === 'rect') {
      c2.strokeRect(s.x, s.y, s.w, s.h);
    } else if (s.type === 'ellipse') {
      c2.beginPath();
      c2.ellipse(s.x + s.w / 2, s.y + s.h / 2, Math.max(0.5, s.w / 2), Math.max(0.5, s.h / 2), 0, 0, Math.PI * 2);
      c2.stroke();
    } else if (s.type === 'line') {
      c2.beginPath();
      c2.moveTo(s.x1, s.y1);
      c2.lineTo(s.x2, s.y2);
      c2.stroke();
    } else if (s.type === 'arrow') {
      drawArrow(c2, s.x1, s.y1, s.x2, s.y2, s.size || 4);
    } else if (s.type === 'pen') {
      var pts = s.pts || [];
      if (pts.length >= 2) {
        c2.beginPath();
        c2.moveTo(pts[0][0], pts[0][1]);
        for (var i = 1; i < pts.length; i++) c2.lineTo(pts[i][0], pts[i][1]);
        c2.stroke();
      }
    } else if (s.type === 'text') {
      c2.font = '700 ' + (s.fontSize || 24) + 'px "Microsoft YaHei", "Segoe UI", sans-serif';
      c2.textBaseline = 'top';
      c2.fillText(s.text || '', s.x, s.y);
    } else if (s.type === 'mosaic') {
      var mc = getMosaicCanvas(s);
      if (mc) c2.drawImage(mc, s.x, s.y);
    }
    c2.restore();
  }

  function drawCropMask(c2, crop) {
    var iw = S.img.naturalWidth || S.img.width;
    var ih = S.img.naturalHeight || S.img.height;
    var x = Math.max(0, crop.x), y = Math.max(0, crop.y);
    var w = Math.max(0, Math.min(iw - x, crop.w)), h = Math.max(0, Math.min(ih - y, crop.h));
    c2.save();
    c2.fillStyle = 'rgba(0,0,0,.55)';
    c2.fillRect(0, 0, iw, y);
    c2.fillRect(0, y + h, iw, ih - (y + h));
    c2.fillRect(0, y, x, h);
    c2.fillRect(x + w, y, iw - (x + w), h);
    c2.strokeStyle = '#3b82f6';
    c2.lineWidth = Math.max(1.5, 2 / (S.scale || 1));
    c2.strokeRect(x, y, w, h);
    c2.restore();
  }

  function render() {
    if (!S.img) return;
    var dpr = window.devicePixelRatio || 1;
    var k = S.scale * dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(k, 0, 0, k, 0, 0);
    var iw = S.img.naturalWidth || S.img.width;
    var ih = S.img.naturalHeight || S.img.height;
    ctx.drawImage(S.img, 0, 0, iw, ih);
    for (var i = 0; i < S.shapes.length; i++) drawShape(ctx, S.shapes[i]);
    if (S.drawing) drawShape(ctx, S.drawing);
    if (S.tool === 'crop' && S.crop && S.crop.w > 1 && S.crop.h > 1) drawCropMask(ctx, S.crop);
  }

  /* ============ 历史快照 ============ */
  function snapshot() { return { baseUrl: S.baseUrl, shapes: JSON.parse(JSON.stringify(S.shapes)) }; }
  function pushUndo() {
    S.undo.push(snapshot());
    if (S.undo.length > 20) S.undo.shift();
    S.redo = [];
  }
  function loadBase(url, cb) {
    var img = new Image();
    img.onload = function () {
      S.img = img;
      S.baseUrl = url;
      S.crop = null;
      S.cropStart = null;
      S.cropReady = false;
      cropBar.style.display = 'none';
      fit();
      if (cb) cb(); else render();
    };
    img.onerror = function () { setStatus('图片加载失败'); };
    img.src = url;
  }
  function restore(snap) {
    S.shapes = JSON.parse(JSON.stringify(snap.shapes || []));
    if (snap.baseUrl === S.baseUrl) { render(); return; }
    loadBase(snap.baseUrl, function () { render(); });
  }
  function undo() {
    if (!S.undo.length) return;
    S.redo.push(snapshot());
    restore(S.undo.pop());
  }
  function redo() {
    if (!S.redo.length) return;
    S.undo.push(snapshot());
    restore(S.redo.pop());
  }

  /* ============ 绘制交互 ============ */
  function makeShape(p) {
    var t = S.tool;
    if (t === 'line' || t === 'arrow') return { type: t, color: S.color, size: S.size, x1: p.x, y1: p.y, x2: p.x, y2: p.y };
    if (t === 'pen') return { type: 'pen', color: S.color, size: S.size, pts: [[p.x, p.y]] };
    if (t === 'rect' || t === 'ellipse' || t === 'mosaic') return { type: t, color: S.color, size: S.size, x: p.x, y: p.y, w: 0, h: 0, sx: p.x, sy: p.y };
    return null;
  }
  function updateShape(s, p) {
    if (s.type === 'line' || s.type === 'arrow') { s.x2 = p.x; s.y2 = p.y; return; }
    if (s.type === 'pen') {
      var last = s.pts[s.pts.length - 1];
      if (!last || Math.abs(last[0] - p.x) + Math.abs(last[1] - p.y) >= 1.5) {
        s.pts.push([p.x, p.y]);
        if (s.pts.length > 800) s.pts.shift();
      }
      return;
    }
    var r = normRect(s.sx, s.sy, p.x, p.y);
    s.x = r.x; s.y = r.y; s.w = r.w; s.h = r.h;
    if (s.type === 'mosaic') delete s._cache;
  }
  function finalizeShape(s) { delete s.sx; delete s.sy; delete s._cache; }
  function isShapeTooSmall(s) {
    if (s.type === 'line' || s.type === 'arrow') return (Math.abs(s.x2 - s.x1) + Math.abs(s.y2 - s.y1)) < 5;
    if (s.type === 'pen') return (s.pts || []).length < 2;
    return s.w < 5 && s.h < 5;
  }

  canvas.addEventListener('pointerdown', function (e) {
    if (!S.img || e.button !== 0) return;
    if (S.tool === 'text') {
      e.preventDefault();
      showTextInput(e);
      return;
    }
    var p = toImg(e);
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    if (S.tool === 'crop') {
      S.cropStart = { x: p.x, y: p.y };
      S.crop = { x: p.x, y: p.y, w: 0, h: 0 };
      S.cropReady = false;
      cropBar.style.display = 'none';
      render();
      return;
    }
    S.drawing = makeShape(p);
    render();
  });

  canvas.addEventListener('pointermove', function (e) {
    if (!S.img) return;
    var p = toImg(e);
    if (S.tool === 'crop') {
      if (S.cropStart) {
        S.crop = normRect(S.cropStart.x, S.cropStart.y, p.x, p.y);
        render();
      }
      return;
    }
    if (!S.drawing) return;
    updateShape(S.drawing, p);
    render();
  });

  function onUp() {
    if (!S.img) return;
    if (S.tool === 'crop') {
      if (S.cropStart) {
        S.cropStart = null;
        var c = S.crop;
        if (c && c.w >= 6 && c.h >= 6) {
          S.crop = normRect(c.x, c.y, c.x + c.w, c.y + c.h);
          S.cropReady = true;
          cropBar.style.display = 'flex';
        } else {
          S.crop = null;
          S.cropReady = false;
          cropBar.style.display = 'none';
        }
        render();
      }
      return;
    }
    if (!S.drawing) return;
    var d = S.drawing;
    S.drawing = null;
    if (isShapeTooSmall(d)) { render(); return; }
    finalizeShape(d);
    pushUndo();
    S.shapes.push(d);
    render();
  }
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', function () {
    S.drawing = null;
    S.cropStart = null;
    render();
  });

  /* ============ 文字输入 ============ */
  function showTextInput(e) {
    var rect = canvas.getBoundingClientRect();
    var stageRect = stage.getBoundingClientRect();
    var p = toImg(e);
    S.textPos = { x: p.x, y: p.y };
    ti.value = '';
    ti.style.display = 'block';
    ti.style.left = Math.round(e.clientX - stageRect.left) + 'px';
    ti.style.top = Math.round(e.clientY - stageRect.top) + 'px';
    ti.style.color = S.color;
    ti.style.fontSize = Math.max(12, Math.round(fontPx(S.size) * S.scale)) + 'px';
    setTimeout(function () { try { ti.focus(); } catch (err) {} }, 0);
  }
  function commitText() {
    var pos = S.textPos;
    var txt = String(ti.value || '').trim();
    ti.style.display = 'none';
    S.textPos = null;
    if (!pos || !txt) { render(); return; }
    pushUndo();
    S.shapes.push({ type: 'text', x: pos.x, y: pos.y, text: txt, color: S.color, size: S.size, fontSize: fontPx(S.size) });
    render();
  }
  ti.addEventListener('keydown', function (e) {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); commitText(); }
    else if (e.key === 'Escape') { e.preventDefault(); ti.style.display = 'none'; S.textPos = null; }
  });
  ti.addEventListener('blur', function () {
    if (ti.style.display !== 'none') commitText();
  });

  /* ============ 裁剪 ============ */
  function applyCrop() {
    if (!S.crop || S.crop.w < 6 || S.crop.h < 6) return;
    var crop = normRect(S.crop.x, S.crop.y, S.crop.x + S.crop.w, S.crop.y + S.crop.h);
    var cW = Math.max(1, Math.round(crop.w));
    var cH = Math.max(1, Math.round(crop.h));
    var c = document.createElement('canvas');
    c.width = cW; c.height = cH;
    var c2 = c.getContext('2d');
    c2.drawImage(S.img, crop.x, crop.y, crop.w, crop.h, 0, 0, cW, cH);
    c2.save();
    c2.translate(-crop.x, -crop.y);
    for (var i = 0; i < S.shapes.length; i++) drawShape(c2, S.shapes[i]);
    c2.restore();
    var url = c.toDataURL('image/png');
    pushUndo();
    S.shapes = [];
    loadBase(url, function () { render(); setStatus('已裁剪', 1500); });
  }

  /* ============ 导出 / 复制 / 保存 ============ */
  function exportDataUrl() {
    if (!S.img) return '';
    var iw = S.img.naturalWidth || S.img.width;
    var ih = S.img.naturalHeight || S.img.height;
    var c = document.createElement('canvas');
    c.width = iw; c.height = ih;
    var c2 = c.getContext('2d');
    c2.drawImage(S.img, 0, 0, iw, ih);
    for (var i = 0; i < S.shapes.length; i++) drawShape(c2, S.shapes[i]);
    return c.toDataURL('image/png');
  }

  function doCopy() {
    var url = exportDataUrl();
    if (!url) return;
    setStatus('正在复制…', 0);
    var api = window.imageEditor;
    if (!api || !api.copy) { setStatus('当前环境不支持'); return; }
    api.copy(url).then(function (r) {
      if (r && r.ok) setStatus('已复制到剪贴板');
      else setStatus('复制失败：' + ((r && r.error) || ''));
    }).catch(function (e) { setStatus('复制失败：' + ((e && e.message) || e)); });
  }

  function doSave(asNew) {
    var url = exportDataUrl();
    if (!url) return;
    setStatus('正在保存…', 0);
    var api = window.imageEditor;
    if (!api || !api.save) { setStatus('当前环境不支持'); return; }
    api.save({ dataUrl: url, saveAs: !!asNew }).then(function (r) {
      if (r && r.ok) setStatus('已保存：' + (r.name || (r.path || '')));
      else if (r && r.canceled) setStatus('已取消');
      else setStatus('保存失败：' + ((r && r.error) || ''));
    }).catch(function (e) { setStatus('保存失败：' + ((e && e.message) || e)); });
  }

  var submitting = false;
  function setSubmitBusy(b) {
    submitting = !!b;
    var btn = $('ed-submit');
    if (btn) btn.disabled = submitting;
  }
  function doSubmit() {
    if (submitting) return;
    var url = exportDataUrl();
    if (!url) return;
    var api = window.imageEditor;
    if (!api || !api.submit) { setStatus('当前环境不支持'); return; }
    setSubmitBusy(true);
    setStatus('请在主窗口选择目标文件夹…', 0);
    api.submit({ dataUrl: url }).then(function (r) {
      if (!r || !r.ok) {
        setSubmitBusy(false);
        setStatus('提交失败：' + ((r && r.error) || ''));
      }
    }).catch(function (e) {
      setSubmitBusy(false);
      setStatus('提交失败：' + ((e && e.message) || e));
    });
  }

  /* ============ 工具栏 ============ */
  function setTool(t) {
    S.tool = t || 'rect';
    S.drawing = null;
    S.cropStart = null;
    if (S.tool !== 'crop') {
      S.crop = null;
      S.cropReady = false;
      cropBar.style.display = 'none';
    }
    Array.prototype.forEach.call(document.querySelectorAll('.ed-tool'), function (b) {
      b.classList.toggle('active', b.getAttribute('data-tool') === S.tool);
    });
    canvas.style.cursor = (S.tool === 'text') ? 'text' : 'crosshair';
    if (S.img) render();
  }

  function bindUi() {
    Array.prototype.forEach.call(document.querySelectorAll('.ed-tool'), function (b) {
      b.addEventListener('click', function () { setTool(b.getAttribute('data-tool')); });
    });
    var sizeBtns = document.querySelectorAll('.ed-size');
    Array.prototype.forEach.call(sizeBtns, function (b) {
      b.addEventListener('click', function () {
        S.size = parseInt(b.getAttribute('data-size'), 10) || 4;
        Array.prototype.forEach.call(sizeBtns, function (x) { x.classList.toggle('active', x === b); });
      });
    });
    var cw = $('ed-colors');
    COLORS.forEach(function (c, i) {
      var sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'ed-swatch' + (i === 0 ? ' active' : '');
      sw.style.background = c;
      sw.title = c;
      sw.setAttribute('data-color', c);
      sw.addEventListener('click', function () {
        S.color = c;
        Array.prototype.forEach.call(cw.querySelectorAll('.ed-swatch'), function (x) { x.classList.toggle('active', x === sw); });
      });
      cw.appendChild(sw);
    });
    $('ed-undo').addEventListener('click', undo);
    $('ed-redo').addEventListener('click', redo);
    $('ed-clear').addEventListener('click', function () {
      if (!S.shapes.length) return;
      pushUndo();
      S.shapes = [];
      render();
    });
    $('ed-crop-ok').addEventListener('click', applyCrop);
    $('ed-crop-cancel').addEventListener('click', function () {
      S.crop = null; S.cropReady = false; S.cropStart = null;
      cropBar.style.display = 'none';
      render();
    });
    $('ed-copy').addEventListener('click', doCopy);
    $('ed-save').addEventListener('click', function () { doSave(false); });
    $('ed-saveas').addEventListener('click', function () { doSave(true); });
    $('ed-submit').addEventListener('click', doSubmit);
    $('ed-close').addEventListener('click', function () { try { window.imageEditor.close(); } catch (e) {} });

    var wApi = window.imageEditor;
    var tbMin = $('ed-win-min');
    var tbMax = $('ed-win-max');
    var tbClose = $('ed-win-close');
    var tbMaxTitle = function (isMax) {
      if (!tbMax) return;
      tbMax.title = isMax ? '还原' : '最大化';
      tbMax.setAttribute('aria-label', tbMax.title);
    };
    if (tbMin) tbMin.addEventListener('click', function () { try { if (wApi && wApi.minimize) wApi.minimize(); } catch (e) {} });
    if (tbMax) tbMax.addEventListener('click', function () {
      try {
        if (!wApi || !wApi.toggleMaximize) return;
        var p = wApi.toggleMaximize();
        if (p && p.then) p.then(function (isMax) {
          document.body.classList.toggle('ed-maximized', !!isMax);
          tbMaxTitle(!!isMax);
        });
      } catch (e) {}
    });
    if (tbClose) tbClose.addEventListener('click', function () { try { if (wApi && wApi.close) wApi.close(); } catch (e) {} });
    if (wApi && wApi.onMaximizeChange) {
      wApi.onMaximizeChange(function (isMax) {
        document.body.classList.toggle('ed-maximized', !!isMax);
        tbMaxTitle(!!isMax);
      });
    }
    if (wApi && wApi.onSubmitResult) {
      wApi.onSubmitResult(function (r) {
        setSubmitBusy(false);
        r = r || {};
        if (r.ok) setStatus('已提交到 ' + (r.target || '作业文件夹'));
        else if (r.canceled) setStatus('已取消提交');
        else if (r.notLoggedIn) setStatus('请先登录后再提交');
        else setStatus('提交失败：' + (r.error || '未知错误'));
      });
    }

    document.addEventListener('keydown', function (e) {
      if (ti.style.display !== 'none') return;
      var ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); undo(); }
      else if ((ctrl && (e.key === 'y' || e.key === 'Y')) || (ctrl && e.shiftKey && (e.key === 'z' || e.key === 'Z'))) { e.preventDefault(); redo(); }
      else if (e.key === 'Escape') {
        if (S.crop) {
          S.crop = null; S.cropReady = false; S.cropStart = null;
          cropBar.style.display = 'none';
          render();
        }
      }
    });
  }

  window.addEventListener('resize', function () {
    if (S.img) { fit(); render(); }
  });

  function applyEditorTheme() {
    try {
      var isDark = localStorage.getItem('darkMode') === 'true';
      document.body.classList.toggle('light', !isDark);
      var tc = localStorage.getItem('themeColor');
      if (tc && /^#[0-9a-fA-F]{3,8}$/.test(tc)) document.documentElement.style.setProperty('--ed-theme', tc);
    } catch (e) {}
  }

  window.addEventListener('storage', function (e) {
    if (!e || e.key === 'darkMode' || e.key === 'themeColor' || e.key === null) applyEditorTheme();
  });
  window.addEventListener('focus', applyEditorTheme);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) applyEditorTheme();
  });

  function init() {
    applyEditorTheme();
    bindUi();
    setTool('rect');
    var api = window.imageEditor;
    if (!api || !api.getSource) { setStatus('当前环境不支持图片编辑'); return; }
    api.getSource().then(function (src) {
      if (!src || !src.ok) { setStatus('无法获取图片来源'); return; }
      S.source = src;
      loadBase(src.url, function () { render(); });
    }).catch(function (e) { setStatus('加载失败：' + ((e && e.message) || e)); });
  }
  init();
})();
