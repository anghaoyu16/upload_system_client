/* 远程协助 - 小工具子页面（服务端 / 控制端 双卡片） */
(function () {
  'use strict';
  var srv = { running: false, code: '', connected: false, clientAddr: '' };

  function api() { return window.electronAPI || {}; }

  function pageEl() { return document.getElementById('ra-page'); }

  function renderServer(st) {
    if (st) srv = st;
    var page = pageEl();
    if (!page) return;
    var codeEl = page.querySelector('#ra-code');
    var stEl = page.querySelector('#ra-srv-status');
    var btn = page.querySelector('#ra-srv-btn');
    if (codeEl) codeEl.textContent = srv.running ? (srv.code || '------') : '------';
    if (stEl) {
      stEl.className = 'ra-status';
      if (srv.running) {
        stEl.classList.add(srv.connected ? 'ok' : 'info');
        stEl.textContent = srv.connected ? ('服务正在运行 · 已连接控制端 ' + (srv.clientAddr || '')) : '服务正在运行';
      } else {
        stEl.textContent = '服务未启动';
      }
    }
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = srv.running ? '<i class="fa-solid fa-stop"></i> 停止服务' : '<i class="fa-solid fa-play"></i> 启动服务端';
      if (srv.running) { btn.classList.remove('btn-primary'); btn.classList.add('btn-outline'); }
      else { btn.classList.add('btn-primary'); btn.classList.remove('btn-outline'); }
    }
  }

  function buildPage() {
    var page = document.getElementById('page-widgets');
    if (!page) return false;
    page.innerHTML =
      '<div class="widget-view open ra-page" id="ra-page">' +
        '<div class="widget-view-head">' +
          '<span class="back" id="ra-back" title="返回"><i class="fa-solid fa-arrow-left"></i></span>' +
          '<span class="title"><i class="fa-solid fa-tower-broadcast"></i> 远程协助</span>' +
        '</div>' +
        '<div class="widget-view-body ra-body">' +
          '<div class="ra-inner">' +
            '<div class="ra-cards">' +
              '<div class="ra-card" id="ra-card-server">' +
                '<div class="ra-card-title"><i class="fa-solid fa-server"></i> 作为服务端启动</div>' +
                '<div class="ra-card-sub">让他人连接你的电脑远程协助你</div>' +
                '<div class="ra-warn"><i class="fa-solid fa-triangle-exclamation"></i><span>可能会被杀毒软件拦截远程操作的通知</span></div>' +
                '<div class="ra-code-box"><span>你的连接码</span><b id="ra-code">------</b></div>' +
                '<div class="ra-status" id="ra-srv-status">服务未启动</div>' +
                '<button type="button" class="btn btn-primary" id="ra-srv-btn"><i class="fa-solid fa-play"></i> 启动服务端</button>' +
                '<div class="ra-foot-tip">仅在同一局域网内可用（固定端口 1690）</div>' +
              '</div>' +
              '<div class="ra-card" id="ra-card-client">' +
                '<div class="ra-card-title"><i class="fa-solid fa-display"></i> 作为控制端启动</div>' +
                '<div class="ra-card-sub">连接他人的电脑远程协助他人</div>' +
                '<div class="ra-warn"><i class="fa-solid fa-triangle-exclamation"></i><span>连接时要确认是否在同一局域网下</span></div>' +
                '<div class="ra-field"><span>请输入连接码</span><input type="text" id="ra-code-input" maxlength="6" inputmode="numeric" autocomplete="off" placeholder="000000"></div>' +
                '<div class="ra-switch-row"><span>允许连接自己的计算机</span><label class="switch"><input type="checkbox" id="ra-allow-self" checked><span class="slider"></span></label></div>' +
                '<div class="ra-status" id="ra-cli-status"></div>' +
                '<button type="button" class="btn btn-primary" id="ra-conn-btn"><i class="fa-solid fa-link"></i> 连接</button>' +
                '<div class="ra-foot-tip">画面会在独立窗口显示，窗口内按 F7 全屏</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    return true;
  }

  function bind() {
    var page = pageEl();
    if (!page) return;
    var btnSrv = page.querySelector('#ra-srv-btn');
    var btnConn = page.querySelector('#ra-conn-btn');
    var codeInput = page.querySelector('#ra-code-input');
    var allowSelf = page.querySelector('#ra-allow-self');
    var cliSt = page.querySelector('#ra-cli-status');
    var backBtn = page.querySelector('#ra-back');

    function setCli(text, cls) {
      if (!cliSt) return;
      cliSt.className = 'ra-status' + (cls ? ' ' + cls : '');
      cliSt.textContent = text || '';
    }

    if (codeInput) {
      codeInput.addEventListener('input', function () {
        var v = String(codeInput.value || '').replace(/\D+/g, '').slice(0, 6);
        if (v !== codeInput.value) codeInput.value = v;
      });
    }

    if (btnSrv) {
      btnSrv.addEventListener('click', function () {
        var a = api();
        if (!a.remoteStartServer) { renderServer(); return; }
        btnSrv.disabled = true;
        if (srv.running) {
          Promise.resolve(a.remoteStopServer()).then(function () {
            srv = { running: false, code: '', connected: false, clientAddr: '' };
            renderServer();
          }).catch(function () { btnSrv.disabled = false; });
        } else {
          btnSrv.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 启动中...';
          Promise.resolve(a.remoteStartServer()).then(function (r) {
            r = r || {};
            if (r.ok) {
              srv = { running: true, code: r.code || '', connected: !!r.connected, clientAddr: r.clientAddr || '' };
              renderServer();
            } else {
              renderServer({ running: false, code: '', connected: false });
              var stEl = page.querySelector('#ra-srv-status');
              if (stEl) { stEl.className = 'ra-status err'; stEl.textContent = r.error || '启动失败'; }
            }
          }).catch(function (e) {
            renderServer({ running: false, code: '', connected: false });
            var stEl = page.querySelector('#ra-srv-status');
            if (stEl) { stEl.className = 'ra-status err'; stEl.textContent = (e && e.message) || '启动失败'; }
          });
        }
      });
    }

    if (btnConn) {
      btnConn.addEventListener('click', function () {
        var a = api();
        var code = codeInput ? String(codeInput.value || '').trim() : '';
        if (!/^\d{6}$/.test(code)) { setCli('请输入 6 位数字连接码', 'err'); if (codeInput) codeInput.focus(); return; }
        if (!a.remoteConnect) { setCli('当前版本不支持远程连接', 'err'); return; }
        btnConn.disabled = true;
        btnConn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 连接中...';
        setCli('正在局域网中查找该连接码的设备...', 'info');
        Promise.resolve(a.remoteConnect(code, { allowSelf: !!(allowSelf && allowSelf.checked) })).then(function (r) {
          r = r || {};
          if (r.ok) {
            btnConn.disabled = false;
            btnConn.innerHTML = '<i class="fa-solid fa-link"></i> 连接';
            setCli('已连接，画面在独立窗口显示', 'ok');
          } else {
            btnConn.disabled = false;
            btnConn.innerHTML = '<i class="fa-solid fa-link"></i> 连接';
            setCli(r.error || '连接失败', 'err');
          }
        }).catch(function (e) {
          btnConn.disabled = false;
          btnConn.innerHTML = '<i class="fa-solid fa-link"></i> 连接';
          setCli((e && e.message) || '连接失败', 'err');
        });
      });
    }

    if (backBtn) {
      backBtn.addEventListener('click', function () {
        var a = api();
        if (srv.running && a.remoteStopServer) {
          try { Promise.resolve(a.remoteStopServer()).catch(function () {}); } catch (e) {}
          srv = { running: false, code: '', connected: false, clientAddr: '' };
        }
        if (window.__widgetsBuildGrid) window.__widgetsBuildGrid();
      });
    }
  }

  function open() {
    if (!buildPage()) return;
    bind();
    var a = api();
    if (a.remoteServerStatus) {
      Promise.resolve(a.remoteServerStatus()).then(function (st) { if (st) renderServer(st); }).catch(function () {});
    } else { renderServer(); }
    var ci = pageEl() && pageEl().querySelector('#ra-code-input');
    if (ci) setTimeout(function () { try { ci.focus(); } catch (e) {} }, 80);
  }

  window.openRemoteAssist = open;

  if (window.electronAPI && window.electronAPI.onRemoteServerStatus) {
    try {
      window.electronAPI.onRemoteServerStatus(function (st) {
        if (!st) return;
        srv = st;
        if (pageEl()) renderServer(st);
      });
    } catch (e) {}
  }
})();
