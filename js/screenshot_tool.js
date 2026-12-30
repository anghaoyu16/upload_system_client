/* 作业上传系统 小工具 - 截图工具 */
(function () {
  'use strict';
  function el(id) { return document.getElementById(id); }
  function api() { return window.electronAPI || {}; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fmtSize(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  }
  function toast(msg, type) {
    try { if (window.showToast) window.showToast('截图工具', String(msg || ''), type || 'info', 3600, true); } catch (e) {}
  }

  var state = {
    windows: [],
    loading: false,
    capturing: false,
    hotkeyEnabled: true,
    hotkey: 'Ctrl+Shift+Alt+S',
    saveDir: '',
    last: null,
    listenerBound: false
  };

  function render() {
    var page = el('page-widgets');
    if (!page) return;
    page.innerHTML =
      '<div class="widget-view open ss-root" id="ss-root">' +
        '<div class="ss-topbar">' +
          '<div class="ss-topbar-left">' +
            '<span class="ss-back" id="ss-back" title="返回小工具"><i class="fa-solid fa-arrow-left"></i></span>' +
            '<span class="ss-title">截图工具</span>' +
          '</div>' +
          '<div class="ss-topbar-right">' +
            '<button type="button" class="ss-btn ss-btn-primary" id="ss-take-btn"><i class="fa-solid fa-camera"></i><span>立即截图</span></button>' +
            '<div class="ss-hotkey-box" title="开启后可在任意程序下按快捷键开始截图；点击快捷键框可自定义快捷键">' +
              '<span class="ss-hotkey-label">启用快捷键进行截图</span>' +
              '<input type="text" id="ss-hotkey-input" class="ss-kbd ss-hotkey-input" value="' + esc(state.hotkey || 'Ctrl+Shift+Alt+S') + '" readonly title="点击设置截图快捷键">' +
              '<label class="switch ss-switch"><input type="checkbox" id="ss-hotkey-chk"><span class="slider"></span></label>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="ss-body">' +
          '<div class="ss-toolbar">' +
            '<div class="ss-dir-row">' +
              '<span class="ss-dir-label"><i class="fa-solid fa-folder"></i> 保存目录</span>' +
              '<span class="ss-dir-path" id="ss-dir-text">--</span>' +
              '<button type="button" class="ss-btn ss-btn-sm" id="ss-dir-btn"><i class="fa-solid fa-pen-to-square"></i> 更改目录</button>' +
              '<button type="button" class="ss-btn ss-btn-sm" id="ss-open-dir-btn"><i class="fa-solid fa-folder-open"></i> 打开目录</button>' +
            '</div>' +
            '<button type="button" class="ss-btn ss-btn-sm" id="ss-refresh-btn"><i class="fa-solid fa-rotate"></i> 刷新窗口</button>' +
          '</div>' +
          '<div class="ss-preview-card" id="ss-preview" style="display:none;">' +
            '<div class="ss-preview-head">' +
              '<span class="ss-preview-title"><i class="fa-solid fa-image"></i> 最近一次截图</span>' +
              '<span class="ss-preview-meta" id="ss-preview-meta"></span>' +
              '<button type="button" class="ss-btn ss-btn-sm" id="ss-copy-btn"><i class="fa-solid fa-copy"></i> 复制</button>' +
            '</div>' +
            '<div class="ss-preview-body"><img id="ss-preview-img" alt=""></div>' +
          '</div>' +
          '<div class="ss-section-head">' +
            '<span class="ss-section-title"><i class="fa-solid fa-window-restore"></i> 可捕获的窗口</span>' +
            '<span class="ss-section-sub" id="ss-win-count"></span>' +
          '</div>' +
          '<div class="ss-grid" id="ss-grid"></div>' +
        '</div>' +
      '</div>';
  }

  function bind() {
    var back = el('ss-back');
    if (back) back.addEventListener('click', function () {
      try { if (window.playSoundFx) window.playSoundFx('dialogOut'); } catch (e) {}
      if (window.__widgetsBuildGrid) window.__widgetsBuildGrid();
    });
    var take = el('ss-take-btn');
    if (take) take.addEventListener('click', function () {
      if (!api().screenshotStart) { toast('当前环境不支持截图', 'error'); return; }
      api().screenshotStart().then(function (r) {
        if (r && r.ok === false && r.error) toast(r.error, 'error');
      }).catch(function (e) { toast((e && e.message) || '启动截图失败', 'error'); });
    });
    var chk = el('ss-hotkey-chk');
    if (chk) chk.addEventListener('change', function () {
      var on = !!chk.checked;
      if (!api().screenshotSetConfig) return;
      api().screenshotSetConfig({ hotkeyEnabled: on }).then(function (r) {
        if (r && r.ok) {
          state.hotkeyEnabled = !!r.hotkeyEnabled;
          toast(r.hotkeyEnabled ? ('已启用快捷键 ' + (state.hotkey || 'Ctrl+Shift+Alt+S')) : '已关闭快捷键截图', 'success');
        } else {
          chk.checked = !on;
          toast((r && r.error) || '设置失败', 'error');
        }
      }).catch(function () { chk.checked = !on; toast('设置失败', 'error'); });
    });
    var hkInput = el('ss-hotkey-input');
    if (hkInput) {
      hkInput.value = state.hotkey || 'Ctrl+Shift+Alt+S';
      hkInput.addEventListener('focus', function () { this.value = ''; });
      hkInput.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { this.blur(); return; }
        e.preventDefault();
        e.stopPropagation();
        var parts = [];
        if (e.ctrlKey) parts.push('Ctrl');
        if (e.altKey) parts.push('Alt');
        if (e.shiftKey) parts.push('Shift');
        if (e.metaKey) parts.push('Meta');
        var key = e.key;
        if (key === 'Control' || key === 'Alt' || key === 'Shift' || key === 'Meta') return;
        if (key.length === 1 || /^F\d+$/i.test(key)) {
          parts.push(key.length === 1 ? key.toUpperCase() : key.toUpperCase());
          this.value = parts.join('+');
        }
      });
      hkInput.addEventListener('blur', function () {
        var self = this;
        var val = self.value.trim().replace(/\s+/g, '');
        if (!val) { self.value = state.hotkey || 'Ctrl+Shift+Alt+S'; return; }
        if (!api().screenshotSetConfig) return;
        api().screenshotSetConfig({ hotkey: val }).then(function (r) {
          if (r && r.ok) {
            state.hotkey = r.hotkey || val;
            self.value = state.hotkey;
            toast('截图快捷键已设置为 ' + state.hotkey, 'success');
          } else {
            self.value = state.hotkey || 'Ctrl+Shift+Alt+S';
            toast((r && r.error) || '设置快捷键失败', 'error');
          }
        }).catch(function () {
          self.value = state.hotkey || 'Ctrl+Shift+Alt+S';
          toast('设置快捷键失败', 'error');
        });
      });
    }
    var dirBtn = el('ss-dir-btn');
    if (dirBtn) dirBtn.addEventListener('click', function () {
      if (!api().screenshotPickDir) return;
      api().screenshotPickDir().then(function (r) {
        if (r && r.ok) {
          state.saveDir = r.saveDir || '';
          var dt = el('ss-dir-text'); if (dt) dt.textContent = state.saveDir || '--';
          toast('保存目录已更改', 'success');
        } else if (r && !r.canceled) {
          toast((r && r.error) || '更改目录失败', 'error');
        }
      }).catch(function () {});
    });
    var openBtn = el('ss-open-dir-btn');
    if (openBtn) openBtn.addEventListener('click', function () { if (api().screenshotOpenDir) api().screenshotOpenDir(); });
    var refBtn = el('ss-refresh-btn');
    if (refBtn) refBtn.addEventListener('click', function () { loadWindows(true); });
    var copyBtn = el('ss-copy-btn');
    if (copyBtn) copyBtn.addEventListener('click', function () {
      if (!state.last || !state.last.path || !api().screenshotCopyFile) return;
      api().screenshotCopyFile(state.last.path).then(function (r) {
        if (r && r.ok) toast('已复制图片文件到剪贴板，可直接粘贴到资源管理器', 'success');
        else toast((r && r.error) || '复制失败', 'error');
      }).catch(function () {});
    });
    var grid = el('ss-grid');
    if (grid) grid.addEventListener('click', onGridClick);
  }

  function onGridClick(e) {
    var card = e.target && e.target.closest ? e.target.closest('.ss-win') : null;
    if (!card) return;
    if (state.capturing) return;
    var idx = parseInt(card.getAttribute('data-i'), 10);
    var w = state.windows[idx];
    if (!w) return;
    if (!api().screenshotCaptureWindow) { toast('当前环境不支持截图', 'error'); return; }
    state.capturing = true;
    card.classList.add('is-busy');
    toast('正在截取：' + w.title, 'info');
    api().screenshotCaptureWindow({ hwnd: w.hwnd, sourceId: w.id }).then(function (r) {
      if (r && r.ok) showPreview(r);
      else toast((r && r.error) || '截取失败', 'error');
    }).catch(function (err) {
      toast((err && err.message) || '截取失败', 'error');
    }).then(function () {
      state.capturing = false;
      var c2 = document.querySelector('#ss-grid .ss-win.is-busy');
      if (c2) c2.classList.remove('is-busy');
    });
  }

  function loadConfig() {
    if (!api().screenshotGetConfig) return;
    api().screenshotGetConfig().then(function (r) {
      if (!r || !r.ok) return;
      state.hotkeyEnabled = !!r.hotkeyEnabled;
      state.saveDir = r.saveDir || '';
      if (r.hotkey) { state.hotkey = r.hotkey; var hki = el('ss-hotkey-input'); if (hki) hki.value = r.hotkey; }
      var chk = el('ss-hotkey-chk'); if (chk) chk.checked = !!r.hotkeyEnabled;
      var dt = el('ss-dir-text'); if (dt) dt.textContent = r.saveDir || '--';
    }).catch(function () {});
  }

  function loadWindows(manual) {
    if (state.loading) return;
    if (!api().screenshotListWindows) { renderGridErr('当前环境不支持窗口列表'); return; }
    state.loading = true;
    var sub = el('ss-win-count'); if (sub) sub.textContent = '加载中…';
    api().screenshotListWindows().then(function (r) {
      state.loading = false;
      if (r && r.ok) {
        state.windows = r.windows || [];
        renderGrid();
        if (manual) toast('窗口列表已刷新', 'success');
      } else {
        state.windows = [];
        renderGridErr((r && r.error) || '获取窗口列表失败');
      }
    }).catch(function (e) {
      state.loading = false;
      state.windows = [];
      renderGridErr((e && e.message) || '获取窗口列表失败');
    });
  }

  function renderGridErr(msg) {
    var grid = el('ss-grid');
    if (!grid) return;
    var cnt = el('ss-win-count'); if (cnt) cnt.textContent = '';
    grid.innerHTML = '<div class="ss-empty"><i class="fa-solid fa-triangle-exclamation"></i><div>' + esc(msg || '获取窗口列表失败') + '</div><span>请检查后点击「刷新窗口」重试</span></div>';
  }

  function renderGrid() {
    var grid = el('ss-grid');
    if (!grid) return;
    var cnt = el('ss-win-count');
    if (cnt) cnt.textContent = state.windows.length ? ('共 ' + state.windows.length + ' 个窗口 · 点击卡片直接截取该窗口') : '';
    if (!state.windows.length) {
      grid.innerHTML = '<div class="ss-empty"><i class="fa-solid fa-window-restore"></i><div>没有可捕获的窗口</div><span>请打开要截取的窗口后点击「刷新窗口」</span></div>';
      return;
    }
    grid.innerHTML = state.windows.map(function (w, i) {
      return '<button type="button" class="ss-win" data-i="' + i + '" title="' + esc(w.title) + '">' +
        '<div class="ss-win-thumb"><img src="' + esc(w.thumb) + '" alt="" draggable="false"></div>' +
        '<div class="ss-win-info">' +
          '<div class="ss-win-name">' +
            (w.icon ? '<img class="ss-win-ico" src="' + esc(w.icon) + '" alt="">' : '<i class="fa-solid fa-window-maximize"></i>') +
            '<span>' + esc(w.title) + '</span>' +
          '</div>' +
          '<div class="ss-win-sub">' + esc(w.exe || '窗口') + (w.width && w.height ? (' · ' + w.width + ' × ' + w.height) : '') + '</div>' +
        '</div>' +
      '</button>';
    }).join('');
  }

  function showPreview(info) {
    if (!info || !info.ok) return;
    state.last = info;
    var card = el('ss-preview'), img = el('ss-preview-img'), meta = el('ss-preview-meta');
    if (!card || !img) return;
    card.style.display = '';
    var url = '';
    try {
      url = api().fileUrlFromPath ? api().fileUrlFromPath(info.path) : ('file:///' + String(info.path || '').replace(/\\/g, '/'));
    } catch (e) { url = ''; }
    img.src = url || '';
    if (meta) {
      meta.textContent = (info.width && info.height ? (info.width + ' × ' + info.height + ' px · ') : '') + fmtSize(info.size || 0) + ' · ' + (info.name || '');
    }
  }

  function onCaptured(info) {
    if (!info || !info.ok) return;
    showPreview(info);
    var inTool = !!el('ss-root');
    var fromEditor = info.source === 'editor';
    var msg = '已保存到 ' + (info.dir || '') + (info.name ? ('\\' + info.name) : '') + (fromEditor ? '' : '，并已复制到剪贴板');
    try {
      if (window.showToast) {
        if (inTool) window.showToast('截图完成', '截图完成：' + (info.name || ''), 'success', 3200, true);
        else window.showToast('截图完成', msg, 'success', 4000, true);
      }
    } catch (e) {}
  }

  function ensureListener() {
    if (state.listenerBound) return;
    if (window.electronAPI && window.electronAPI.onScreenshotCaptured) {
      state.listenerBound = true;
      window.electronAPI.onScreenshotCaptured(onCaptured);
    }
  }

  window.openScreenshotTool = function () {
    ensureListener();
    try { if (window.playSoundFx) window.playSoundFx('dialogIn'); } catch (e) {}
    render();
    bind();
    loadConfig();
    loadWindows();
  };

  if (document.readyState !== 'loading') ensureListener();
  else document.addEventListener('DOMContentLoaded', ensureListener);
})();
