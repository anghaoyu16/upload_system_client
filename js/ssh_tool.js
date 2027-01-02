/* SSH 管理 - 小工具子页面（类 WinSCP：本地/远程文件管理 + 预览编辑 + 交互终端） */
(function () {
  'use strict';
  var S = null;
  var listenersBound = false;

  function api() { return window.electronAPI || {}; }
  function el(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function isWinPath(p) { return /^[A-Za-z]:[\\/]/.test(p) || String(p || '').indexOf('\\') >= 0; }
  function fmtSize(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    var u = ['KB', 'MB', 'GB', 'TB'];
    var i = -1;
    do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
    return (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2)) + ' ' + u[i];
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtTime(ms) {
    if (!ms) return '—';
    var d = new Date(ms);
    if (isNaN(d.getTime())) return '—';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function newPane(path) {
    return { path: path || '', parent: path || '', entries: [], view: [], sel: new Set(), anchor: -1, sort: { key: 'name', dir: 1 }, filter: '' };
  }
  function P(side) { return side === 'local' ? S.local : S.remote; }

  /* ============ 路径与面包屑 ============ */
  function joinPath(side, dir, name) {
    if (side === 'remote') {
      if (!dir || dir === '/') return '/' + name;
      return String(dir).replace(/\/+$/, '') + '/' + name;
    }
    if (!dir) return name;
    var sep = isWinPath(dir) ? '\\' : '/';
    if (/[\\\/]$/.test(dir)) return dir + name;
    return dir + sep + name;
  }
  function entryPath(side, name) { return joinPath(side, P(side).path, name); }
  function remoteParent(p) {
    p = String(p || '/').replace(/\/+$/, '') || '/';
    if (p === '/') return '/';
    var i = p.lastIndexOf('/');
    return i <= 0 ? '/' : p.slice(0, i);
  }
  function remoteCrumbs(p) {
    var arr = [{ label: '/', path: '/' }];
    var cur = '';
    String(p || '/').split('/').filter(Boolean).forEach(function (seg) {
      cur += '/' + seg;
      arr.push({ label: seg, path: cur });
    });
    return arr;
  }
  function localCrumbs(p) {
    var arr = [];
    p = String(p || '');
    if (isWinPath(p)) {
      var root = p.slice(0, 2) + '\\';
      arr.push({ label: root, path: root });
      var rest = p.slice(2).replace(/^[\\\/]+/, '').split(/[\\\/]/).filter(Boolean);
      var cur = root;
      rest.forEach(function (seg) {
        cur = cur.replace(/[\\\/]+$/, '') + '\\' + seg;
        arr.push({ label: seg, path: cur });
      });
    } else {
      arr.push({ label: '/', path: '/' });
      var cur2 = '';
      p.split('/').filter(Boolean).forEach(function (seg) { cur2 += '/' + seg; arr.push({ label: seg, path: cur2 }); });
    }
    return arr;
  }
  function renderCrumbs(side) {
    var box = el('ssh-' + side + '-crumbs');
    if (!box || !S) return;
    var p = P(side);
    if (side === 'remote' && !S.sftpId) {
      box.innerHTML = '<span class="ssh-crumb-none">—</span>';
      S.crumbs.remote = [];
      return;
    }
    if (side === 'local' && !p.path) {
      box.innerHTML = '<span class="ssh-crumb-none">—</span>';
      S.crumbs.local = [];
      return;
    }
    var arr = side === 'local' ? localCrumbs(p.path) : remoteCrumbs(p.path);
    S.crumbs[side] = arr;
    box.innerHTML = arr.map(function (c, i) {
      return (i ? '<i class="fa-solid fa-chevron-right ssh-crumb-sep"></i>' : '') +
        '<button type="button" class="ssh-crumb" data-ci="' + i + '" title="' + esc(c.path) + '">' + esc(c.label) + '</button>';
    }).join('');
    try { box.scrollLeft = box.scrollWidth; } catch (e) {}
  }

  /* ============ 文件图标 ============ */
  function fileIconClass(e) {
    if (e.isDir) return 'fa-folder' + (e.isLink ? '-open' : '');
    var n = String(e.name || '').toLowerCase();
    var ext = n.indexOf('.') >= 0 ? n.slice(n.lastIndexOf('.') + 1) : '';
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'svg', 'psd'].indexOf(ext) >= 0) return 'fa-file-image';
    if (['mp4', 'mkv', 'avi', 'mov', 'wmv', 'flv', 'webm', 'ts', 'm4v'].indexOf(ext) >= 0) return 'fa-file-video';
    if (['mp3', 'wav', 'flac', 'ogg', 'aac', 'm4a', 'wma'].indexOf(ext) >= 0) return 'fa-file-audio';
    if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'jar'].indexOf(ext) >= 0) return 'fa-file-zipper';
    if (['js', 'ts', 'jsx', 'tsx', 'json', 'py', 'c', 'cpp', 'h', 'hpp', 'cs', 'java', 'go', 'rs', 'rb', 'php', 'html', 'htm', 'css', 'scss', 'less', 'sh', 'bat', 'ps1', 'cmd', 'yml', 'yaml', 'toml', 'xml', 'sql', 'vue', 'md'].indexOf(ext) >= 0) return 'fa-file-code';
    if (ext === 'pdf') return 'fa-file-pdf';
    if (['txt', 'log', 'ini', 'conf', 'cfg', 'env', 'properties', 'csv'].indexOf(ext) >= 0) return 'fa-file-lines';
    if (['exe', 'msi', 'dll', 'so', 'dylib', 'apk', 'deb', 'rpm'].indexOf(ext) >= 0) return 'fa-gear';
    return 'fa-file';
  }
  function iconTone(e, cls) {
    if (e.isDir) return 'dir';
    if (cls === 'fa-file-image') return 'img';
    if (cls === 'fa-file-code') return 'code';
    if (cls === 'fa-file-zipper') return 'zip';
    if (cls === 'fa-file-video' || cls === 'fa-file-audio') return 'media';
    if (cls === 'fa-file-pdf') return 'pdf';
    return 'file';
  }

  /* ============ 状态与提示 ============ */
  function setStatus(text, connected) {
    var s = el('ssh-status');
    if (!s) return;
    s.textContent = text;
    s.className = 'ssh-status' + (connected ? ' on' : '') + (connected && text.indexOf('仅终端') >= 0 ? ' warn' : '');
  }
  function setFileMsg(text, isErr) {
    var m = el('ssh-file-msg');
    if (!m) return;
    m.textContent = text || '';
    m.className = 'ssh-file-msg' + (isErr ? ' err' : '');
  }
  function setProgress(pct, active) {
    var bar = el('ssh-progress');
    var fill = el('ssh-progress-fill');
    if (!bar || !fill) return;
    bar.classList.toggle('active', !!active);
    fill.style.width = Math.max(0, Math.min(100, Number(pct) || 0)) + '%';
  }
  function termLine(text, kind) {
    if (!S) return;
    var color = kind === 'err' ? '\x1b[31m' : kind === 'gray' ? '\x1b[90m' : kind === 'ok' ? '\x1b[32m' : kind === 'info' ? '\x1b[36m' : kind === 'warn' ? '\x1b[33m' : '';
    var line = (color || '') + text + (color ? '\x1b[0m' : '') + '\r\n';
    if (S.term) { try { S.term.write(line); } catch (e) {} }
    else S.termBuf = (S.termBuf + line).slice(-200000);
  }
  function termWriteRaw(data) {
    if (!S) return;
    if (S.term) { try { S.term.write(data); } catch (e) {} }
    else S.termBuf = (S.termBuf + data).slice(-200000);
  }

  /* ============ 连接信息与历史 ============ */
  function loadProfiles() {
    try { var a = JSON.parse(localStorage.getItem('sshProfiles') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function saveProfiles(list) {
    try { localStorage.setItem('sshProfiles', JSON.stringify((list || []).slice(0, 12))); } catch (e) {}
  }
  function rememberProfile(p) {
    if (!p || !p.host) return;
    var list = loadProfiles().filter(function (x) { return !(x.host === p.host && Number(x.port) === Number(p.port) && (x.user || '') === (p.user || '')); });
    list.unshift({ host: p.host, port: p.port, user: p.user || '', keyPath: p.keyPath || '', command: p.command || '' });
    saveProfiles(list);
    try { localStorage.setItem('sshLast', JSON.stringify({ host: p.host, port: p.port, user: p.user || '', keyPath: p.keyPath || '', command: p.command || '' })); } catch (e) {}
  }
  function loadLast() {
    try { return JSON.parse(localStorage.getItem('sshLast') || 'null') || {}; } catch (e) { return {}; }
  }
  function refreshSavedSelect() {
    var sel = el('ssh-saved');
    if (!sel) return;
    var list = loadProfiles();
    var h = '<option value="">-- 历史连接 --</option>';
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      h += '<option value="' + i + '">' + esc((p.user ? p.user + '@' : '') + p.host + ':' + p.port) + '</option>';
    }
    sel.innerHTML = h;
  }

  /* ============ 全局 IPC 监听（只绑定一次） ============ */
  function ensureListeners() {
    if (listenersBound) return;
    listenersBound = true;
    var a = api();
    if (a.onShellOutput) {
      a.onShellOutput(function (d) {
        if (!S || !S.alive || !d || d.shellId !== S.shellId) return;
        termWriteRaw(d.data || '');
        if (S.creds && S.creds.password && S.pwAutoSent < 3) {
          S.pwBuf = (S.pwBuf + String(d.data || '')).slice(-800);
          var clean = S.pwBuf.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\x1b\][^\x07]*\x07/g, '');
          if (/(password|passphrase)[^\r\n:：]*[:：]\s*$/i.test(clean)) {
            S.pwAutoSent++;
            S.pwBuf = '';
            var pw = S.creds.password;
            setTimeout(function () {
              if (S && S.alive && S.shellId && api().shellWrite) api().shellWrite({ shellId: S.shellId, data: pw + '\r' });
            }, 80);
          }
        }
      });
    }
    if (a.onShellClose) {
      a.onShellClose(function (d) {
        if (!S || !S.alive || !d || d.shellId !== S.shellId) return;
        termLine('[终端连接已断开' + (d.code != null ? ' · 退出码 ' + d.code : '') + ']', 'warn');
        S.shellId = null;
        refreshConnStatus();
        updateButtons();
        updateToolbar();
        setInputsDisabled(false);
        if (!S.sftpId) setFileMsg('终端连接已断开');
      });
    }
    if (a.onSshTransfer) {
      a.onSshTransfer(function (d) {
        if (!S || !S.alive || !d || d.sessionId !== S.sftpId) return;
        if (d.active) {
          var pct = d.total ? Math.round(d.done / d.total * 100) : 0;
          setProgress(pct, true);
          setFileMsg((d.direction === 'upload' ? '上传中 ' : '下载中 ') + d.done + '/' + d.total + (d.current ? ' · ' + d.current : '') + (d.bytes ? ' · ' + fmtSize(d.bytes) : ''));
        } else {
          setProgress(100, false);
        }
      });
    }
    if (a.onSshSessionClosed) {
      a.onSshSessionClosed(function (d) {
        if (!S || !S.alive || !d || d.sessionId !== S.sftpId) return;
        S.sftpId = null;
        S.remoteError = 'SSH 会话已断开，请重新连接。';
        S.remote.entries = []; S.remote.view = []; S.remote.sel.clear(); S.remote.path = '/';
        renderCrumbs('remote');
        renderPane('remote');
        refreshConnStatus();
        updateButtons();
        updateToolbar();
        setInputsDisabled(!!S.shellId);
        setFileMsg('远程会话已断开，请重新连接');
        termLine('[文件管理会话已断开]', 'warn');
      });
    }
    if (a.onSshSessionError) {
      a.onSshSessionError(function (d) {
        if (!S || !S.alive || !d || d.sessionId !== S.sftpId) return;
        setFileMsg('远程会话错误：' + (d.error || '未知错误'), true);
      });
    }
  }

  /* ============ 按钮与输入状态 ============ */
  function refreshConnStatus() {
    if (!S) return;
    var c = S.creds || {};
    var who = (c.user ? c.user + '@' : '') + (c.host || '');
    if (S.sftpId && S.shellId) setStatus('已连接 ' + who, true);
    else if (S.sftpId) setStatus('已连接 ' + who, true);
    else if (S.shellId) setStatus('已连接（仅终端）', true);
    else setStatus('未连接', false);
  }
  function updateButtons() {
    if (!S) return;
    var c = el('ssh-connect-btn');
    var d = el('ssh-disconnect-btn');
    var connected = !!(S.shellId || S.sftpId);
    if (c) {
      c.disabled = !!S.connecting || connected;
      c.innerHTML = S.connecting ? '<i class="fa-solid fa-spinner fa-spin"></i> 连接中' : '<i class="fa-solid fa-plug"></i> 连接';
    }
    if (d) d.disabled = !connected;
  }
  function setInputsDisabled(dis) {
    ['ssh-host', 'ssh-port', 'ssh-user', 'ssh-key', 'ssh-cmd', 'ssh-saved', 'ssh-key-btn'].forEach(function (id) {
      var e = el(id);
      if (e) e.disabled = !!dis;
    });
  }
  function updateToolbar() {
    if (!S) return;
    var remoteOk = !!S.sftpId;
    var busy = !!S.transferring || !!S.connecting;
    var remoteOnly = S.activePane === 'remote';
    var defs = [
      ['ssh-upload-btn', !remoteOk || busy],
      ['ssh-download-btn', !remoteOk || busy],
      ['ssh-mkdir-btn', busy || (remoteOnly && !remoteOk)],
      ['ssh-rename-btn', busy || (remoteOnly && !remoteOk)],
      ['ssh-preview-btn', busy || (remoteOnly && !remoteOk)],
      ['ssh-delete-btn', busy || (remoteOnly && !remoteOk)],
      ['ssh-refresh-btn', busy || (remoteOnly && !remoteOk)]
    ];
    for (var i = 0; i < defs.length; i++) {
      var b = el(defs[i][0]);
      if (b) b.disabled = !!defs[i][1];
    }
  }
  function setActivePane(side) {
    if (!S) return;
    S.activePane = side;
    var panes = document.querySelectorAll('.ssh-pane');
    for (var i = 0; i < panes.length; i++) {
      panes[i].classList.toggle('active', panes[i].getAttribute('data-pane') === side);
    }
    var f = el('ssh-filter');
    if (f) {
      var want = P(side).filter || '';
      if (f.value !== want) f.value = want;
      f.placeholder = side === 'local' ? '筛选本地目录' : '筛选远程目录';
    }
    updateToolbar();
  }
  function requireSftp() {
    if (S && S.sftpId) return true;
    setFileMsg((S && S.remoteError) ? S.remoteError : '请先连接远程主机（需要密码或私钥）');
    return false;
  }

  /* ============ 列表渲染 ============ */
  function visibleSorted(side) {
    var pane = P(side);
    var arr = pane.entries.slice();
    var f = (pane.filter || '').trim().toLowerCase();
    if (f) arr = arr.filter(function (e) { return String(e.name || '').toLowerCase().indexOf(f) >= 0; });
    arr.sort(function (a, b) {
      if (!!a.isDir !== !!b.isDir) return a.isDir ? -1 : 1;
      var r = pane.sort.dir;
      if (pane.sort.key === 'size') return ((a.size || 0) - (b.size || 0)) * r;
      if (pane.sort.key === 'time') return ((a.mtime || 0) - (b.mtime || 0)) * r;
      if (pane.sort.key === 'perm') return String(a.perm || '').localeCompare(String(b.perm || '')) * r;
      return String(a.name).localeCompare(String(b.name), 'zh-CN', { numeric: true, sensitivity: 'base' }) * r;
    });
    pane.view = arr;
    return arr;
  }
  function selectedEntries(side) {
    var pane = P(side);
    var out = [];
    for (var i = 0; i < pane.entries.length; i++) {
      if (pane.sel.has(entryPath(side, pane.entries[i].name))) out.push(pane.entries[i]);
    }
    return out;
  }
  function renderPane(side) {
    if (!S) return;
    var pane = P(side);
    var listEl = el('ssh-' + side + '-list');
    if (!listEl) return;
    var head = document.querySelector('.ssh-list-head[data-side="' + side + '"]');
    if (head) {
      var cols = head.querySelectorAll('.ssh-col');
      for (var c = 0; c < cols.length; c++) {
        var ic = cols[c].querySelector('i');
        if (!ic) continue;
        var k = cols[c].getAttribute('data-sort');
        ic.className = 'fa-solid ' + (k === pane.sort.key ? (pane.sort.dir > 0 ? 'fa-sort-up' : 'fa-sort-down') : 'fa-sort');
      }
    }
    var footEl = el('ssh-' + side + '-foot');
    var arr = visibleSorted(side);
    if (side === 'remote' && S.sftpId && S.remoteLoading && !pane.entries.length) {
      listEl.innerHTML = '<div class="ssh-empty"><i class="fa-solid fa-spinner fa-spin"></i><div>正在读取远程目录…</div></div>';
      if (footEl) footEl.textContent = '—';
      return;
    }
    if (side === 'remote' && !S.sftpId) {
      if (S.connecting || S.remoteLoading) {
        listEl.innerHTML = '<div class="ssh-empty"><i class="fa-solid fa-spinner fa-spin"></i><div>正在连接远程主机…</div></div>';
      } else if (S.remoteError) {
        listEl.innerHTML = '<div class="ssh-empty ssh-empty-warn"><i class="fa-solid fa-triangle-exclamation"></i><div>远程文件不可用</div><div class="ssh-empty-sub">' + esc(S.remoteError) + '</div></div>';
      } else {
        listEl.innerHTML = '<div class="ssh-empty"><i class="fa-solid fa-server"></i><div>未连接远程主机</div><div class="ssh-empty-sub">填写主机、用户名与密码（或私钥）后点击「连接」。连接后可在此浏览、上传、下载、预览与编辑远程文件，并可随时切换到「终端」。</div></div>';
      }
      if (footEl) footEl.textContent = '—';
      return;
    }
    if (side === 'local' && !pane.path) {
      listEl.innerHTML = '<div class="ssh-empty"><i class="fa-regular fa-folder-open"></i><div>加载中…</div></div>';
      if (footEl) footEl.textContent = '—';
      return;
    }
    if (!pane.entries.length) {
      listEl.innerHTML = '<div class="ssh-empty"><i class="fa-regular fa-folder-open"></i><div>空文件夹</div></div>';
    } else if (!arr.length) {
      listEl.innerHTML = '<div class="ssh-empty"><i class="fa-solid fa-filter-circle-xmark"></i><div>没有匹配 “' + esc(pane.filter) + '” 的项目</div></div>';
    } else {
      var h = '';
      for (var i = 0; i < arr.length; i++) {
        var e = arr[i];
        var full = entryPath(side, e.name);
        var seled = pane.sel.has(full);
        var icls = fileIconClass(e);
        var tone = iconTone(e, icls);
        h += '<div class="ssh-row' + (seled ? ' selected' : '') + (e.isDir ? ' is-dir' : '') + '" data-idx="' + i + '" draggable="true">' +
          '<span class="ssh-col ssh-col-name"><i class="fa-solid ' + icls + ' ssh-ic ssh-ic-' + tone + '"></i><span class="ssh-nm">' + esc(e.name) + '</span>' + (e.isLink ? '<i class="fa-solid fa-link ssh-link-ic" title="符号链接"></i>' : '') + '</span>' +
          '<span class="ssh-col ssh-col-size">' + (e.isDir ? '—' : fmtSize(e.size)) + '</span>' +
          '<span class="ssh-col ssh-col-time">' + fmtTime(e.mtime) + '</span>' +
          (side === 'remote' ? '<span class="ssh-col ssh-col-perm">' + esc(e.perm || '') + '</span>' : '') +
          '</div>';
      }
      listEl.innerHTML = h;
    }
    if (footEl) {
      var selArr = selectedEntries(side);
      var selSize = 0;
      for (var s = 0; s < selArr.length; s++) if (!selArr[s].isDir) selSize += selArr[s].size || 0;
      var ft = pane.entries.length + ' 项';
      if ((pane.filter || '').trim()) ft += ' · 匹配 ' + arr.length;
      if (selArr.length) ft += ' · 已选 ' + selArr.length + (selSize ? '（' + fmtSize(selSize) + '）' : '');
      footEl.textContent = ft;
    }
  }

  /* ============ 本地目录 ============ */
  function updateDriveSel() {
    var sel = el('ssh-local-drive');
    if (!sel || !S) return;
    var p = S.local.path || '';
    var root = isWinPath(p) ? (p.slice(0, 2).toUpperCase() + '\\') : '';
    var found = false;
    for (var i = 0; i < sel.options.length; i++) {
      var v = sel.options[i].value;
      if ((root && v.toUpperCase() === root) || v === p) { sel.selectedIndex = i; found = true; break; }
    }
    if (!found && sel.options.length) sel.selectedIndex = 0;
  }
  async function navLocal(p, isRetry) {
    if (!S || !S.alive) return false;
    var a = api();
    if (!a.sshLocalList) { setFileMsg('本地文件接口不可用', true); return false; }
    var r = await a.sshLocalList({ path: p || '' });
    if (!S || !S.alive) return false;
    if (!r || !r.ok) {
      if (!isRetry && S.localHome && p && p !== S.localHome) return navLocal(S.localHome, true);
      setFileMsg('无法打开本地目录：' + ((r && r.error) || '未知错误'), true);
      if (!S.local.path) renderPane('local');
      return false;
    }
    S.local.path = r.path;
    S.local.parent = r.parent || r.path;
    S.local.entries = Array.isArray(r.entries) ? r.entries : [];
    S.local.sel.clear();
    S.local.anchor = -1;
    try { localStorage.setItem('sshLocalPath', r.path); } catch (e) {}
    updateDriveSel();
    renderCrumbs('local');
    renderPane('local');
    updateToolbar();
    return true;
  }
  async function initLocal() {
    var a = api();
    if (a.sshLocalRoots) {
      try {
        var rr = await a.sshLocalRoots();
        if (S && S.alive && rr && rr.ok) {
          var selEl = el('ssh-local-drive');
          if (selEl) {
            selEl.innerHTML = (rr.roots || []).map(function (r) {
              return '<option value="' + esc(r.path) + '">' + esc(r.name) + '</option>';
            }).join('');
          }
        }
      } catch (e) {}
    }
    if (a.sshLocalHome) {
      try { var hr = await a.sshLocalHome(); if (S && S.alive && hr && hr.ok) S.localHome = hr.path; } catch (e) {}
    }
    if (!S || !S.alive) return;
    var saved = '';
    try { saved = localStorage.getItem('sshLocalPath') || ''; } catch (e) {}
    await navLocal(saved || S.localHome || '');
  }

  /* ============ 远程目录 ============ */
  async function navRemote(p) {
    if (!S || !S.alive) return false;
    if (!S.sftpId) { renderPane('remote'); return false; }
    var sid = S.sftpId;
    S.remoteLoading = true;
    renderPane('remote');
    setFileMsg('正在读取远程目录…');
    var r = await api().sshSftpList({ sessionId: sid, path: p || '/' });
    if (!S || !S.alive || S.sftpId !== sid) return false;
    S.remoteLoading = false;
    if (!r || !r.ok) {
      setFileMsg('无法打开远程目录：' + ((r && r.error) || '未知错误'), true);
      renderPane('remote');
      return false;
    }
    S.remote.path = r.path || p || '/';
    S.remote.entries = Array.isArray(r.entries) ? r.entries : [];
    S.remote.sel.clear();
    S.remote.anchor = -1;
    renderCrumbs('remote');
    renderPane('remote');
    updateToolbar();
    setFileMsg('已加载 ' + S.remote.entries.length + ' 项 · ' + S.remote.path);
    return true;
  }

  /* ============ 选择交互 ============ */
  function onListClick(side, e) {
    if (!S) return;
    var pane = P(side);
    if (side === 'remote' && !S.sftpId) return;
    setActivePane(side);
    var row = e.target.closest ? e.target.closest('.ssh-row') : null;
    if (!row) {
      if (pane.sel.size) { pane.sel.clear(); pane.anchor = -1; renderPane(side); }
      return;
    }
    var idx = parseInt(row.getAttribute('data-idx'), 10);
    var list = pane.view || [];
    if (!list[idx]) return;
    var path = entryPath(side, list[idx].name);
    if (e.shiftKey && pane.anchor >= 0) {
      var a = Math.min(pane.anchor, idx), b = Math.max(pane.anchor, idx);
      if (!(e.ctrlKey || e.metaKey)) pane.sel.clear();
      for (var i = a; i <= b; i++) pane.sel.add(entryPath(side, list[i].name));
    } else if (e.ctrlKey || e.metaKey) {
      if (pane.sel.has(path)) pane.sel.delete(path); else pane.sel.add(path);
      pane.anchor = idx;
    } else {
      pane.sel.clear();
      pane.sel.add(path);
      pane.anchor = idx;
    }
    renderPane(side);
    updateToolbar();
  }
  function onListDblClick(side, e) {
    if (!S) return;
    if (side === 'remote' && !S.sftpId) return;
    var row = e.target.closest ? e.target.closest('.ssh-row') : null;
    if (!row) return;
    var entry = (P(side).view || [])[parseInt(row.getAttribute('data-idx'), 10)];
    if (entry) openEntry(side, entry);
  }
  function openEntry(side, entry) {
    var p = entryPath(side, entry.name);
    if (entry.isDir) {
      if (side === 'remote') navRemote(p); else navLocal(p);
    } else openPreview(side, entry);
  }
  function onListContext(side, e) {
    if (!S) return;
    e.preventDefault();
    var pane = P(side);
    var row = e.target.closest ? e.target.closest('.ssh-row') : null;
    if (side === 'remote' && !S.sftpId) {
      showContextMenu(side, e.clientX, e.clientY, false);
      return;
    }
    setActivePane(side);
    if (row) {
      var idx = parseInt(row.getAttribute('data-idx'), 10);
      var entry = (pane.view || [])[idx];
      if (entry) {
        var pth = entryPath(side, entry.name);
        if (!pane.sel.has(pth)) {
          pane.sel.clear();
          pane.sel.add(pth);
          pane.anchor = idx;
          renderPane(side);
        }
      }
    }
    showContextMenu(side, e.clientX, e.clientY, !!row);
  }

  /* ============ 拖拽上传/下载 ============ */
  function onDragStart(side, e) {
    if (!S) return;
    var row = e.target.closest ? e.target.closest('.ssh-row') : null;
    if (!row) return;
    var pane = P(side);
    var idx = parseInt(row.getAttribute('data-idx'), 10);
    var entry = (pane.view || [])[idx];
    if (!entry) return;
    var pth = entryPath(side, entry.name);
    if (!pane.sel.has(pth)) {
      pane.sel.clear();
      pane.sel.add(pth);
      pane.anchor = idx;
      renderPane(side);
    }
    var paths = selectedEntries(side).map(function (en) { return entryPath(side, en.name); });
    try {
      e.dataTransfer.setData('text/plain', 'ssh-dnd:' + JSON.stringify({ side: side, paths: paths }));
      e.dataTransfer.effectAllowed = 'copy';
    } catch (er) {}
  }
  function dragHasDnd(e) {
    try { return Array.prototype.indexOf.call(e.dataTransfer.types || [], 'text/plain') >= 0; } catch (er) { return false; }
  }
  function onDragOver(side, e) {
    if (!S) return;
    if (!dragHasDnd(e)) return;
    var pane = P(side);
    if (side === 'remote' && !S.sftpId) return;
    if (side === 'local' && !pane.path) return;
    e.preventDefault();
    try { e.dataTransfer.dropEffect = 'copy'; } catch (er) {}
    var box = e.target.closest ? e.target.closest('.ssh-list') : null;
    var root = el('ssh-' + side + '-list');
    if (root) root.classList.add('drop-hover');
  }
  function onDragLeave(side, e) {
    var root = el('ssh-' + side + '-list');
    if (!root) return;
    var related = e.relatedTarget;
    if (!related || !root.contains(related)) root.classList.remove('drop-hover');
  }
  function onDrop(side, e) {
    var root = el('ssh-' + side + '-list');
    if (root) root.classList.remove('drop-hover');
    if (!S) return;
    var raw = '';
    try { raw = e.dataTransfer.getData('text/plain') || ''; } catch (er) {}
    if (raw.indexOf('ssh-dnd:') !== 0) return;
    var data;
    try { data = JSON.parse(raw.slice(8)); } catch (er2) { return; }
    if (!data || data.side === side || !Array.isArray(data.paths) || !data.paths.length) return;
    e.preventDefault();
    if (data.side === 'local' && side === 'remote') {
      if (!requireSftp()) return;
      uploadLocalPaths(data.paths);
    } else if (data.side === 'remote' && side === 'local') {
      if (!S.sftpId) { setFileMsg('远程会话已断开，请重新连接'); return; }
      if (!S.local.path) { setFileMsg('本地目标目录不可用'); return; }
      downloadRemotePaths(data.paths);
    }
  }

  /* ============ 连接与断开 ============ */
  function readForm() {
    return {
      host: (el('ssh-host') && el('ssh-host').value || '').trim(),
      port: parseInt((el('ssh-port') && el('ssh-port').value) || '22', 10) || 22,
      user: (el('ssh-user') && el('ssh-user').value || '').trim(),
      password: '',
      keyPath: (el('ssh-key') && el('ssh-key').value || '').trim(),
      command: (el('ssh-cmd') && el('ssh-cmd').value || '').trim()
    };
  }
  function askPassword(c, verifyFn) {
    return new Promise(function (resolve) {
      var mask = el('ssh-pwd-mask');
      var inp = el('ssh-pwd-input');
      if (!mask || !inp) { resolve(null); return; }
      var target = el('ssh-pwd-target');
      var err = el('ssh-pwd-err');
      var okBtn = el('ssh-pwd-ok');
      var cancelBtn = el('ssh-pwd-cancel');
      var eye = el('ssh-pwd-eye');
      if (target) {
        var keyName = c.keyPath ? String(c.keyPath).split(/[\\\/]/).pop() : '';
        target.innerHTML = '连接到 <b>' + esc((c.user ? c.user + '@' : '') + c.host + ':' + c.port) + '</b>' +
          (keyName ? ' · 使用私钥 ' + esc(keyName) + '（未加密可留空，加密请填口令）' : '');
      }
      inp.type = 'password';
      inp.value = '';
      inp.disabled = false;
      inp.placeholder = c.keyPath ? '私钥口令（未加密可留空）' : '请输入连接密码';
      if (err) { err.textContent = ''; err.className = 'ssh-pwd-err'; }
      if (eye) eye.innerHTML = '<i class="fa-regular fa-eye"></i>';
      var verifying = false;
      function setBusy(b) {
        verifying = b;
        inp.disabled = b;
        if (eye) eye.disabled = b;
        if (cancelBtn) cancelBtn.disabled = b;
        if (okBtn) {
          okBtn.disabled = b;
          okBtn.innerHTML = b ? '<i class="fa-solid fa-spinner fa-spin"></i> 验证中' : '<i class="fa-solid fa-plug"></i> 连接';
        }
      }
      setBusy(false);
      mask.classList.add('show');
      S.pwdDialogOpen = true;
      setTimeout(function () { try { inp.focus(); } catch (e) {} }, 40);
      function cleanup(val) {
        if (S && S.alive) S.pwdDialogOpen = false;
        mask.classList.remove('show');
        inp.removeEventListener('keydown', onKey);
        if (okBtn) okBtn.removeEventListener('click', onOk);
        if (cancelBtn) cancelBtn.removeEventListener('click', onCancel);
        if (eye) eye.removeEventListener('click', onEye);
        mask.removeEventListener('mousedown', onMask);
        resolve(val);
      }
      async function submit() {
        if (verifying) return;
        var v = inp.value || '';
        if (!v && !c.keyPath) {
          if (err) { err.className = 'ssh-pwd-err'; err.textContent = '请输入连接密码'; }
          try { inp.focus(); } catch (e) {}
          return;
        }
        setBusy(true);
        if (err) { err.className = 'ssh-pwd-err wait'; err.textContent = '正在验证密码…'; }
        var res;
        try {
          res = verifyFn ? await verifyFn(v) : { ok: true };
        } catch (e) {
          res = { ok: false, error: (e && e.message) || String(e) };
        }
        if (!S || !S.alive) {
          // 页面已离开：销毁新建会话
          if (res && res.ok && res.sessionId && api().sshDisconnect) { try { api().sshDisconnect(res.sessionId); } catch (e0) {} }
          return;
        }
        if (res && res.ok) {
          cleanup({ password: v, sftpRes: res });
          return;
        }
        // 验证失败：保持对话框，允许重新输入
        setBusy(false);
        if (err) { err.className = 'ssh-pwd-err'; err.textContent = (res && res.error) || '认证失败，请检查密码或私钥'; }
        try { inp.focus(); inp.select(); } catch (e2) {}
      }
      function onOk() { submit(); }
      function onCancel() { if (!verifying) cleanup(null); }
      function onMask(e) { if (e.target === mask && !verifying) cleanup(null); }
      function onEye() {
        if (verifying) return;
        var show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        eye.innerHTML = '<i class="fa-regular ' + (show ? 'fa-eye-slash' : 'fa-eye') + '"></i>';
        try { inp.focus(); } catch (e) {}
      }
      function onKey(e) {
        if (verifying) { e.preventDefault(); return; }
        if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); submit(); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cleanup(null); }
      }
      inp.addEventListener('keydown', onKey);
      if (okBtn) okBtn.addEventListener('click', onOk);
      if (cancelBtn) cancelBtn.addEventListener('click', onCancel);
      if (eye) eye.addEventListener('click', onEye);
      mask.addEventListener('mousedown', onMask);
    });
  }
  async function spawnTerminal(c) {
    var a = api();
    if (!a.sshSpawn) return { error: '当前版本不支持 SSH 终端' };
    try {
      termLine('正在检查可用的 SSH 客户端…', 'info');
      var ens = a.sshEnsure ? await a.sshEnsure() : { ok: true };
      if (!S || !S.alive) return {};
      if (!ens || !ens.ok) {
        var m = (ens && ens.error) || 'SSH 组件不可用';
        termLine('SSH 组件不可用：' + m, 'err');
        return { error: m };
      }
      if (ens.source === 'downloaded') termLine('已下载便携版 OpenSSH：' + (ens.path || ''), 'gray');
      else termLine('使用系统 SSH：' + (ens.path || ''), 'gray');
      fitTerm();
      var cols = S.term ? S.term.cols : 100;
      var rows = S.term ? S.term.rows : 28;
      var res = await a.sshSpawn({ host: c.host, port: c.port, username: c.user, keyPath: c.keyPath, command: c.command, cols: cols, rows: rows });
      if (!S || !S.alive) {
        if (res && res.shellId && a.shellClose) { try { a.shellClose(res.shellId); } catch (e) {} }
        return {};
      }
      if (!res || res.error) {
        var m2 = (res && res.error) || '未知错误';
        termLine('终端连接失败：' + m2, 'err');
        return { error: m2 };
      }
      S.shellId = res.shellId;
      return { shellId: res.shellId };
    } catch (e) {
      var m3 = (e && e.message) || String(e);
      termLine('连接异常：' + m3, 'err');
      return { error: m3 };
    }
  }
  async function connectSftp(c) {
    var a = api();
    if (!a.sshConnect) return { ok: false, error: '当前版本不支持 SFTP 文件管理' };
    if (!c.password && !c.keyPath) return { ok: false, needCred: true, error: '未提供密码或私钥' };
    try {
      var r = await a.sshConnect({ host: c.host, port: c.port, username: c.user, password: c.password, keyPath: c.keyPath });
      return r || { ok: false, error: '连接失败' };
    } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
  }
  async function doConnect() {
    if (!S || !S.alive || S.connecting) return;
    if (S.shellId || S.sftpId || S.pwdDialogOpen) return;
    var c = readForm();
    if (!c.host) {
      setFileMsg('请输入主机地址', true);
      try { el('ssh-host').focus(); } catch (e) {}
      return;
    }
    if (/\s/.test(c.host)) { setFileMsg('主机地址格式不正确', true); return; }
    // 连接前弹出密码对话框，先验证密码/口令是否正确，确认通过后才关闭对话框
    var verified = await askPassword(c, async function (pwd) {
      var a = api();
      if (!a.sshConnect) return { ok: false, error: '当前版本不支持 SSH 认证' };
      if (!pwd && !c.keyPath) return { ok: false, error: '请输入连接密码' };
      try {
        var r = await a.sshConnect({ host: c.host, port: c.port, username: c.user, password: pwd, keyPath: c.keyPath });
        return r || { ok: false, error: '连接失败' };
      } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
    });
    if (!S || !S.alive) {
      if (verified && verified.sftpRes && verified.sftpRes.ok && verified.sftpRes.sessionId && api().sshDisconnect) {
        try { api().sshDisconnect(verified.sftpRes.sessionId); } catch (e0) {}
      }
      return;
    }
    if (!verified) { setFileMsg('已取消连接'); return; }
    if (S.shellId || S.sftpId || S.connecting) {
      if (verified.sftpRes && verified.sftpRes.sessionId && api().sshDisconnect) {
        try { api().sshDisconnect(verified.sftpRes.sessionId); } catch (e0b) {}
      }
      return;
    }
    c.password = verified.password;
    var sftpRes = verified.sftpRes || { ok: false, error: '连接失败' };
    S.connecting = true;
    S.creds = c;
    S.pwBuf = '';
    S.pwAutoSent = 0;
    S.remoteLoading = true;
    S.remote.entries = []; S.remote.view = []; S.remote.sel.clear();
    setStatus('连接中...', false);
    setInputsDisabled(true);
    updateButtons();
    updateToolbar();
    renderCrumbs('remote');
    renderPane('remote');
    setFileMsg('正在连接 ' + (c.user ? c.user + '@' : '') + c.host + ':' + c.port + '…');
    rememberProfile(c);
    refreshSavedSelect();
    var a = api();
    S.sftpId = sftpRes.sessionId || null;
    S.remoteHome = sftpRes.home || '/';
    S.remote.path = S.remoteHome;
    S.remoteError = sftpRes.sftpError ? ('文件管理不可用：' + sftpRes.sftpError) : '';
    S.crumbs.remote = [];
    var termRes = await spawnTerminal(c);
    if (!S || !S.alive) {
      if (termRes && termRes.shellId && a.shellClose) { try { a.shellClose(termRes.shellId); } catch (e1) {} }
      if (S && S.sftpId && a.sshDisconnect) { try { a.sshDisconnect(S.sftpId); } catch (e2) {} }
      return;
    }
    S.connecting = false;
    S.remoteLoading = false;
    renderCrumbs('remote');
    if (S.remoteError) renderPane('remote');
    if (termRes && termRes.shellId) {
      termLine('提示：密码/口令已验证，终端提示时会自动输入；也可在终端中手动输入。', 'gray');
      setTimeout(function () { if (S && S.alive && S.term) fitTerm(); }, 60);
    } else if (termRes && termRes.error) {
      termLine('终端连接失败：' + termRes.error, 'warn');
    }
    var anyOk = !!(S.shellId || S.sftpId);
    setInputsDisabled(anyOk);
    refreshConnStatus();
    updateButtons();
    updateToolbar();
    if (S.sftpId && !S.remoteError) {
      await navRemote(S.remoteHome || '/');
      if (!S || !S.alive) return;
      if (!S.shellId) termLine('终端未启动' + ((termRes && termRes.error) ? '：' + termRes.error : '') + '，仍可使用文件管理。', 'warn');
      setFileMsg('已连接 ' + (c.user ? c.user + '@' : '') + c.host + ' · 本地 ⇄ 远程');
    } else if (S.sftpId) {
      setFileMsg(S.remoteError, true);
      termLine('提示：认证通过，但文件管理不可用（' + (sftpRes.sftpError || S.remoteError) + '），可使用终端。', 'warn');
    } else {
      setFileMsg('连接失败，请检查主机、账号或网络', true);
      setInputsDisabled(false);
      updateButtons();
      updateToolbar();
    }
  }
  async function doDisconnect() {
    if (!S) return;
    var a = api();
    var sftpId = S.sftpId, shellId = S.shellId;
    S.sftpId = null;
    S.shellId = null;
    S.creds = null;
    S.connecting = false;
    S.transferring = false;
    S.remoteError = '';
    S.remote.entries = []; S.remote.view = []; S.remote.sel.clear(); S.remote.path = '/';
    try { if (sftpId && a.sshDisconnect) a.sshDisconnect(sftpId); } catch (e) {}
    try { if (shellId && a.shellClose) a.shellClose(shellId); } catch (e) {}
    renderCrumbs('remote');
    renderPane('remote');
    setProgress(0, false);
    setStatus('未连接', false);
    setInputsDisabled(false);
    updateButtons();
    updateToolbar();
    setFileMsg('已断开连接');
    termLine('[已断开连接]', 'gray');
  }

  /* ============ 文件操作 ============ */
  async function navLocalSafe() { if (S && S.activePane === 'local') await navLocal(S.local.path); }
  async function reloadPane(side) {
    if (!S) return;
    if (side === 'local') await navLocal(S.local.path);
    else if (S.sftpId) await navRemote(S.remote.path);
  }
  function refreshActive() {
    if (!S) return;
    reloadPane(S.activePane);
  }
  async function copyText(t) {
    var ok = false;
    try {
      var ta = document.createElement('textarea');
      ta.value = t;
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus(); ta.select();
      ok = document.execCommand('copy');
      ta.remove();
    } catch (e) {}
    if (!ok && navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).catch(function () {});
    setFileMsg((ok ? '已复制路径：' : '路径：') + t);
  }
  function askText(title, message, def) {
    if (typeof window.showPrompt === 'function') return window.showPrompt(title, message || '', def || '');
    return Promise.resolve(null);
  }
  function confirmBox(title, message, okText) {
    if (typeof window.showConfirm === 'function') return window.showConfirm(title, message, okText || '确定');
    return Promise.resolve(false);
  }
  async function uploadLocalPaths(paths) {
    if (!S || !S.alive || S.transferring) return;
    if (!requireSftp()) return;
    if (!paths || !paths.length) { setFileMsg('请先在本地列表选择要上传的文件或文件夹'); return; }
    if (!S.remote.path) { setFileMsg('远程目标目录不可用'); return; }
    var sid = S.sftpId;
    var remoteDir = S.remote.path;
    S.transferring = true;
    updateToolbar();
    setProgress(0, true);
    setFileMsg('准备上传 ' + paths.length + ' 项…');
    var r = await api().sshSftpUpload({ sessionId: sid, localPaths: paths, remoteDir: remoteDir });
    if (!S || !S.alive) return;
    S.transferring = false;
    updateToolbar();
    if (!r || !r.ok) {
      setProgress(0, false);
      setFileMsg('上传失败：' + ((r && r.error) || '未知错误'), true);
      return;
    }
    setProgress(100, false);
    setFileMsg('上传完成：' + r.count + ' 个文件（' + fmtSize(r.bytes) + '）→ ' + remoteDir);
    if (S.sftpId === sid) await navRemote(remoteDir);
    setTimeout(function () { if (S && S.alive) setProgress(0, false); }, 900);
  }
  async function downloadRemotePaths(paths) {
    if (!S || !S.alive || S.transferring) return;
    if (!S.sftpId) { setFileMsg('请先连接远程主机'); return; }
    if (!paths || !paths.length) { setFileMsg('请先在远程列表选择要下载的文件或文件夹'); return; }
    var localDir = S.local.path;
    if (!localDir) { setFileMsg('本地目标目录不可用'); return; }
    var sid = S.sftpId;
    S.transferring = true;
    updateToolbar();
    setProgress(0, true);
    setFileMsg('准备下载 ' + paths.length + ' 项…');
    var r = await api().sshSftpDownload({ sessionId: sid, remotePaths: paths, localDir: localDir });
    if (!S || !S.alive) return;
    S.transferring = false;
    updateToolbar();
    if (!r || !r.ok) {
      setProgress(0, false);
      setFileMsg('下载失败：' + ((r && r.error) || '未知错误'), true);
      return;
    }
    setProgress(100, false);
    setFileMsg('下载完成：' + r.count + ' 个文件（' + fmtSize(r.bytes) + '）→ ' + localDir);
    await navLocal(localDir);
    setTimeout(function () { if (S && S.alive) setProgress(0, false); }, 900);
  }
  function uploadSelected() {
    if (!S || S.transferring) return;
    if (!requireSftp()) return;
    var sel = selectedEntries('local');
    if (!sel.length) { setFileMsg('请先在左侧本地列表中选择要上传的文件或文件夹'); return; }
    uploadLocalPaths(sel.map(function (e) { return entryPath('local', e.name); }));
  }
  function downloadSelected() {
    if (!S || S.transferring) return;
    if (!S.sftpId) { setFileMsg('请先连接远程主机'); return; }
    var sel = selectedEntries('remote');
    if (!sel.length) { setFileMsg('请先在右侧远程列表中选择要下载的文件或文件夹'); return; }
    downloadRemotePaths(sel.map(function (e) { return entryPath('remote', e.name); }));
  }
  async function doMkdir() {
    if (!S) return;
    var side = S.activePane;
    if (side === 'remote' && !requireSftp()) return;
    var base = P(side).path;
    if (!base) return;
    var name = await askText('新建文件夹', (side === 'local' ? '本地' : '远程') + ' · ' + base, '新建文件夹');
    if (name == null) return;
    name = String(name).trim();
    if (!name) { setFileMsg('文件夹名称不能为空'); return; }
    if (/[\\\/]/.test(name)) { setFileMsg('文件夹名称不能包含斜杠'); return; }
    var full = joinPath(side, base, name);
    var r = side === 'local'
      ? await api().sshLocalMkdir({ path: full })
      : await api().sshSftpMkdir({ sessionId: S.sftpId, path: full });
    if (!r || !r.ok) { setFileMsg('新建文件夹失败：' + ((r && r.error) || '未知错误'), true); return; }
    await reloadPane(side);
    setFileMsg('已创建文件夹：' + name);
  }
  async function doRename() {
    if (!S) return;
    var side = S.activePane;
    if (side === 'remote' && !requireSftp()) return;
    var sel = selectedEntries(side);
    if (sel.length !== 1) { setFileMsg('请选择一个项目后重命名'); return; }
    var oldName = sel[0].name;
    var name = await askText('重命名', (side === 'local' ? '本地' : '远程') + ' · ' + (P(side).path || ''), oldName);
    if (name == null) return;
    name = String(name).trim();
    if (!name || name === oldName) return;
    if (/[\\\/]/.test(name)) { setFileMsg('名称不能包含斜杠'); return; }
    var oldPath = entryPath(side, oldName);
    var newPath = joinPath(side, P(side).path, name);
    var r = side === 'local'
      ? await api().sshLocalRename({ oldPath: oldPath, newPath: newPath })
      : await api().sshSftpRename({ sessionId: S.sftpId, oldPath: oldPath, newPath: newPath });
    if (!r || !r.ok) { setFileMsg('重命名失败：' + ((r && r.error) || '未知错误'), true); return; }
    await reloadPane(side);
    setFileMsg('已重命名为：' + name);
  }
  async function doDelete() {
    if (!S) return;
    var side = S.activePane;
    if (side === 'remote' && !requireSftp()) return;
    var sel = selectedEntries(side);
    if (!sel.length) { setFileMsg('请先选择要删除的项目'); return; }
    var names = sel.slice(0, 5).map(function (e) { return e.name + (e.isDir ? '/' : ''); });
    var msg = '将删除以下 ' + sel.length + ' 项：\n' + names.join('\n') + (sel.length > 5 ? '\n…' : '') + '\n\n此操作不可恢复！';
    var ok = await confirmBox('确认删除' + (side === 'local' ? '本地' : '远程') + '文件', msg, '删除');
    if (!ok) return;
    var paths = sel.map(function (e) { return entryPath(side, e.name); });
    var r = side === 'local'
      ? await api().sshLocalDelete({ paths: paths })
      : await api().sshSftpDelete({ sessionId: S.sftpId, paths: paths });
    if (!r || !r.ok) { setFileMsg('删除失败：' + ((r && r.error) || '未知错误'), true); return; }
    await reloadPane(side);
    setFileMsg('已删除 ' + paths.length + ' 项');
  }
  function doPreviewSelected() {
    if (!S) return;
    var side = S.activePane;
    if (side === 'remote' && !requireSftp()) return;
    var sel = selectedEntries(side);
    if (sel.length !== 1) { setFileMsg('请选择一个文件进行预览'); return; }
    if (sel[0].isDir) { setFileMsg('文件夹无法预览，请双击进入'); return; }
    openPreview(side, sel[0]);
  }
  function onFilterInput() {
    if (!S) return;
    var f = el('ssh-filter');
    if (!f) return;
    P(S.activePane).filter = f.value || '';
    renderPane(S.activePane);
  }

  /* ============ 右键菜单 ============ */
  function hideContextMenu() {
    var menu = el('ssh-ctx');
    if (menu) menu.classList.remove('show');
    if (S && S.ctxDocHandler) {
      document.removeEventListener('mousedown', S.ctxDocHandler, true);
      S.ctxDocHandler = null;
    }
  }
  function showContextMenu(side, x, y, hasRow) {
    var menu = el('ssh-ctx');
    if (!menu) return;
    hideContextMenu();
    var sel = selectedEntries(side);
    var single = sel.length === 1 ? sel[0] : null;
    var items = [];
    if (hasRow && single) {
      if (single.isDir) items.push({ icon: 'fa-folder-open', label: '打开目录', act: function () { openEntry(side, single); } });
      else items.push({ icon: 'fa-file-magnifying-glass', label: '预览 / 编辑', act: function () { openPreview(side, single); } });
      if (side === 'local' && !single.isDir) {
        items.push({ icon: 'fa-up-right-from-square', label: '用系统程序打开', act: function () { api().sshLocalOpen({ path: entryPath('local', single.name) }); } });
      }
    }
    if (hasRow && sel.length) {
      if (side === 'local') items.push({ icon: 'fa-arrow-up', label: '上传到远程', disabled: !S.sftpId, act: function () { uploadSelected(); } });
      else items.push({ icon: 'fa-arrow-down', label: '下载到本地', disabled: !S.sftpId, act: function () { downloadSelected(); } });
    }
    if (items.length) items.push({ sep: true });
    items.push({ icon: 'fa-folder-plus', label: '新建文件夹', disabled: (side === 'remote' && !S.sftpId), act: doMkdir });
    if (hasRow && single) items.push({ icon: 'fa-pen', label: '重命名', disabled: (side === 'remote' && !S.sftpId), act: doRename });
    if (hasRow && sel.length) items.push({ icon: 'fa-trash-can', label: '删除', danger: true, disabled: (side === 'remote' && !S.sftpId), act: doDelete });
    if (hasRow && single) items.push({ icon: 'fa-copy', label: '复制路径', act: function () { copyText(entryPath(side, single.name)); } });
    items.push({ icon: 'fa-rotate', label: '刷新', disabled: (side === 'remote' && !S.sftpId), act: refreshActive });
    S.ctxItems = items;
    menu.innerHTML = items.map(function (it, i) {
      if (it.sep) return '<div class="ssh-ctx-sep"></div>';
      return '<div class="ssh-ctx-item' + (it.danger ? ' danger' : '') + (it.disabled ? ' disabled' : '') + '" data-ci="' + i + '"><i class="fa-solid ' + it.icon + '"></i><span>' + esc(it.label) + '</span></div>';
    }).join('');
    menu.classList.add('show');
    var mw = menu.offsetWidth || 170;
    var mh = menu.offsetHeight || 200;
    menu.style.left = Math.min(Math.max(4, x), Math.max(4, window.innerWidth - mw - 6)) + 'px';
    menu.style.top = Math.min(Math.max(4, y), Math.max(4, window.innerHeight - mh - 6)) + 'px';
    S.ctxDocHandler = function (ev) {
      if (!menu.contains(ev.target)) hideContextMenu();
    };
    setTimeout(function () { document.addEventListener('mousedown', S && S.ctxDocHandler, true); }, 0);
  }

  /* ============ 文件预览 / 编辑 ============ */
  var IMG_EXT = /\.(png|jpe?g|gif|webp|bmp|ico|svg)$/i;
  var MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml' };
  function b64ToBytes(b64) {
    var bin;
    try { bin = atob(b64 || ''); } catch (e) { return new Uint8Array(0); }
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }
  function looksBinary(bytes) {
    var n = Math.min(bytes.length, 4096);
    if (!n) return false;
    var ctrl = 0;
    for (var i = 0; i < n; i++) {
      var b = bytes[i];
      if (b === 0) return true;
      if (b < 7 || (b > 13 && b < 32)) ctrl++;
    }
    return ctrl / n > 0.06;
  }
  function decodeText(bytes) {
    var utf = '';
    try { utf = new TextDecoder('utf-8').decode(bytes); } catch (e) { utf = ''; }
    var bad = (utf.match(/\uFFFD/g) || []).length;
    if (utf && bad > 1 && bad / utf.length > 0.002) {
      try { return new TextDecoder('gbk').decode(bytes); } catch (e2) {}
    }
    return utf;
  }
  function hexDump(bytes, max) {
    var n = Math.min(bytes.length, max || 2048);
    var lines = [];
    for (var i = 0; i < n; i += 16) {
      var hex = '', asc = '';
      for (var j = 0; j < 16; j++) {
        if (i + j < n) {
          var b = bytes[i + j];
          hex += ('0' + b.toString(16)).slice(-2) + ' ';
          asc += (b >= 32 && b < 127) ? String.fromCharCode(b) : '.';
        } else hex += '   ';
      }
      lines.push(('000000' + i.toString(16)).slice(-6) + '  ' + hex + ' |' + asc + '|');
    }
    return lines.join('\n');
  }
  function closePreview() {
    if (!S) return;
    S.preview = null;
    var mask = el('ssh-preview-mask');
    if (mask) mask.classList.remove('show');
    var body = el('ssh-preview-body');
    if (body) body.innerHTML = '';
  }
  function renderPreviewButtons() {
    var bar = el('ssh-preview-btns');
    var p = S && S.preview;
    if (!bar || !p) return;
    var h = '';
    if (p.mode === 'text') h += '<button type="button" class="btn btn-primary btn-sm" id="ssh-preview-save"><i class="fa-solid fa-floppy-disk"></i> 保存</button>';
    if (p.side === 'remote') {
      if (S.sftpId) h += '<button type="button" class="btn btn-outline btn-sm" id="ssh-preview-transfer"><i class="fa-solid fa-download"></i> 下载到本地</button>';
    } else {
      if (S.sftpId) h += '<button type="button" class="btn btn-outline btn-sm" id="ssh-preview-transfer"><i class="fa-solid fa-upload"></i> 上传到远程</button>';
      h += '<button type="button" class="btn btn-outline btn-sm" id="ssh-preview-open"><i class="fa-solid fa-up-right-from-square"></i> 用系统程序打开</button>';
    }
    h += '<button type="button" class="btn btn-outline btn-sm" id="ssh-preview-close2">关闭</button>';
    bar.innerHTML = h;
    var cb2 = el('ssh-preview-close2');
    if (cb2) cb2.addEventListener('click', closePreview);
    var saveBtn = el('ssh-preview-save');
    if (saveBtn) saveBtn.addEventListener('click', doPreviewSave);
    var transBtn = el('ssh-preview-transfer');
    if (transBtn) transBtn.addEventListener('click', function () {
      if (!S || !S.preview) return;
      var pv = S.preview;
      if (pv.side === 'local') {
        if (!S.sftpId) { setFileMsg('请先连接远程主机（需要密码或私钥）'); return; }
        var lp = pv.path;
        closePreview();
        uploadLocalPaths([lp]);
      } else {
        if (!S.sftpId) { setFileMsg('远程会话已断开，请重新连接'); return; }
        var rp = pv.path;
        closePreview();
        downloadRemotePaths([rp]);
      }
    });
    var openBtn = el('ssh-preview-open');
    if (openBtn) openBtn.addEventListener('click', function () {
      if (S && S.preview) api().sshLocalOpen({ path: S.preview.path });
    });
  }
  async function doPreviewSave() {
    if (!S || !S.preview || S.preview.mode !== 'text') return;
    var p = S.preview;
    var ta = el('ssh-preview-text');
    if (!ta) return;
    var content = ta.value;
    var r;
    if (p.side === 'local') r = await api().sshLocalWrite({ path: p.path, content: content });
    else r = await api().sshSftpWrite({ sessionId: S.sftpId, path: p.path, content: content });
    if (!S || !S.preview) return;
    if (!r || !r.ok) {
      var info = el('ssh-preview-info');
      if (info) info.textContent = '保存失败：' + ((r && r.error) || '未知错误');
      return;
    }
    var info2 = el('ssh-preview-info');
    if (info2) info2.textContent = '已保存 · ' + fmtSize(r.size || 0) + ' · ' + p.path;
    await reloadPane(p.side);
    setFileMsg('已保存文件：' + p.path);
  }
  function renderPreviewResult(res) {
    if (!S || !S.preview) return;
    var p = S.preview;
    var body = el('ssh-preview-body');
    var info = el('ssh-preview-info');
    if (!body) return;
    if (!res || !res.ok) {
      body.innerHTML = '<div class="ssh-preview-empty"><i class="fa-solid fa-triangle-exclamation"></i><div>无法读取文件</div><div class="ssh-empty-sub">' + esc((res && res.error) || '未知错误') + '</div></div>';
      if (info) info.textContent = '';
      renderPreviewButtons();
      return;
    }
    if (res.tooLarge) {
      body.innerHTML = '<div class="ssh-preview-empty"><i class="fa-solid fa-file-circle-exclamation"></i><div>文件过大，暂不支持在线预览</div><div class="ssh-empty-sub">大小：' + fmtSize(res.size) + '</div></div>';
      if (info) info.textContent = fmtSize(res.size) + ' · ' + p.entry.name;
      p.mode = 'other';
      renderPreviewButtons();
      return;
    }
    var bytes = b64ToBytes(res.base64);
    var name = p.entry.name || '';
    var ext = name.indexOf('.') >= 0 ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '';
    if (IMG_EXT.test(name)) {
      var mime = MIME[ext] || 'image/png';
      body.innerHTML = '<div class="ssh-preview-img-wrap"><img class="ssh-preview-img" alt="' + esc(name) + '" src="data:' + mime + ';base64,' + (res.base64 || '') + '"></div>';
      p.mode = 'image';
      if (info) info.textContent = fmtSize(bytes.length) + ' · 图片 · ' + name;
      renderPreviewButtons();
      return;
    }
    if (looksBinary(bytes)) {
      var dump = hexDump(bytes, 2048);
      body.innerHTML = '<div class="ssh-preview-bin-tip">二进制文件 · 仅显示前 ' + Math.min(bytes.length, 2048) + ' 字节（共 ' + fmtSize(bytes.length) + '）</div><pre class="ssh-preview-hex"></pre>';
      var pre = body.querySelector('.ssh-preview-hex');
      if (pre) pre.textContent = dump;
      p.mode = 'binary';
      if (info) info.textContent = fmtSize(bytes.length) + ' · 二进制 · ' + name;
      renderPreviewButtons();
      return;
    }
    var text = decodeText(bytes);
    body.innerHTML = '<textarea class="ssh-preview-text" id="ssh-preview-text" spellcheck="false" wrap="off"></textarea>';
    var ta = el('ssh-preview-text');
    if (ta) ta.value = text;
    p.mode = 'text';
    if (info) info.textContent = fmtSize(bytes.length) + ' · 文本' + (ext ? ' · .' + ext : '') + ' · 可直接编辑并保存';
    renderPreviewButtons();
  }
  function openPreview(side, entry) {
    if (!S) return;
    if (side === 'remote' && !requireSftp()) return;
    var pth = entryPath(side, entry.name);
    var mask = el('ssh-preview-mask');
    if (!mask) return;
    var title = el('ssh-preview-title');
    if (title) title.textContent = (side === 'local' ? '本地 · ' : '远程 · ') + pth;
    var info = el('ssh-preview-info');
    if (info) info.textContent = '读取中…';
    var body = el('ssh-preview-body');
    if (body) body.innerHTML = '<div class="ssh-preview-loading"><i class="fa-solid fa-spinner fa-spin"></i> 正在读取文件…</div>';
    var btns = el('ssh-preview-btns');
    if (btns) btns.innerHTML = '';
    mask.classList.add('show');
    S.preview = { side: side, path: pth, entry: entry, mode: 'loading' };
    var max = IMG_EXT.test(entry.name || '') ? 6 * 1024 * 1024 : 2 * 1024 * 1024;
    var a = api();
    (async function () {
      var res;
      if (side === 'local') res = await a.sshLocalRead({ path: pth, maxBytes: max });
      else res = await a.sshSftpRead({ sessionId: S ? S.sftpId : '', path: pth, maxBytes: max });
      if (!S || !S.alive || !S.preview || S.preview.path !== pth || S.preview.side !== side) return;
      if (side === 'remote' && !res) res = { ok: false, error: '读取失败' };
      renderPreviewResult(res);
    })();
  }

  /* ============ 终端 ============ */
  function fitTerm() {
    if (!S || !S.term) return;
    var cont = el('ssh-term');
    if (!cont) return;
    var w = cont.clientWidth || 0;
    var h = cont.clientHeight || 0;
    if (w < 20 || h < 20) return;
    try {
      var term = S.term;
      var core = term._core;
      var ds = core && core._renderService ? core._renderService.dimensions : null;
      var cw = (ds && ds.css && ds.css.cell && ds.css.cell.width) || 8.4;
      var ch = (ds && ds.css && ds.css.cell && ds.css.cell.height) || 17;
      var cols = Math.max(20, Math.floor((w - 10) / cw));
      var rows = Math.max(5, Math.floor((h - 10) / ch));
      if (term.cols !== cols || term.rows !== rows) {
        term.resize(cols, rows);
        try { term.refresh(0, term.rows - 1); } catch (e) {}
        if (S.shellId && api().shellResize) api().shellResize({ shellId: S.shellId, cols: cols, rows: rows });
      }
    } catch (e) {}
  }
  function ensureTerminal() {
    if (!S || !S.alive || S.term) return;
    var cont = el('ssh-term');
    if (!cont) return;
    if (!window.Terminal) {
      cont.innerHTML = '<div style="padding:20px;color:#e2e8f0;">当前环境不支持终端</div>';
      return;
    }
    var term = new window.Terminal({
      cursorBlink: true,
      fontSize: 13,
      fontFamily: '"Cascadia Code", "Consolas", "Courier New", "NSimSun", "Microsoft YaHei", monospace',
      theme: { background: '#0b1220', foreground: '#e6edf7', cursor: '#e6edf7', selectionBackground: 'rgba(96,165,250,.35)' },
      allowProposedApi: true,
      scrollback: 5000
    });
    term.open(cont);
    S.term = term;
    if (S.termBuf) { try { term.write(S.termBuf); } catch (e) {} S.termBuf = ''; }
    if (typeof term.attachCustomKeyEventHandler === 'function') {
      term.attachCustomKeyEventHandler(function (e) {
        if (e && e.type === 'keydown' && e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && (e.key === 'c' || e.key === 'C')) {
          var sText = '';
          try { sText = term.getSelection() || ''; } catch (ee) {}
          if (sText) {
            e.preventDefault();
            var ok = false;
            try {
              var ta = document.createElement('textarea');
              ta.value = sText;
              ta.style.position = 'fixed'; ta.style.opacity = '0';
              document.body.appendChild(ta); ta.focus(); ta.select();
              ok = document.execCommand('copy');
              ta.remove();
            } catch (ee2) {}
            if (!ok && navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(sText).catch(function () {});
            try { term.clearSelection(); } catch (ee3) {}
            term.focus();
            return false;
          }
        }
        return true;
      });
    }
    cont.addEventListener('mousedown', function (e) {
      if (e.button === 2) {
        var sText = '';
        try { sText = term.getSelection() || ''; } catch (ee) {}
        if (sText) { try { navigator.clipboard.writeText(sText); } catch (e2) {} }
        else if (navigator.clipboard && navigator.clipboard.readText) {
          navigator.clipboard.readText().then(function (t) {
            if (t && S && S.shellId && api().shellWrite) api().shellWrite({ shellId: S.shellId, data: t });
          }).catch(function () {});
        }
        e.preventDefault();
        return;
      }
      requestAnimationFrame(function () { try { term.focus(); } catch (e3) {} });
    });
    term.onData(function (data) {
      if (S && S.shellId && api().shellWrite) api().shellWrite({ shellId: S.shellId, data: data });
    });
    try {
      var ro = new ResizeObserver(function () { fitTerm(); });
      ro.observe(cont);
      S.ro = ro;
    } catch (e) {}
    setTimeout(fitTerm, 40);
  }
  function setTab(name) {
    if (!S) return;
    S.tab = name;
    var tabs = document.querySelectorAll('.ssh-tab');
    for (var i = 0; i < tabs.length; i++) tabs[i].classList.toggle('active', tabs[i].getAttribute('data-tab') === name);
    var filesEl = el('ssh-files-tab');
    var termEl = el('ssh-terminal-tab');
    if (filesEl) filesEl.style.display = name === 'files' ? '' : 'none';
    if (termEl) termEl.style.display = name === 'terminal' ? 'flex' : 'none';
    if (name === 'terminal') {
      ensureTerminal();
      requestAnimationFrame(function () {
        setTimeout(function () {
          if (!S || !S.alive) return;
          fitTerm();
          if (S.term) { try { S.term.focus(); } catch (e) {} }
        }, 40);
      });
    }
  }

  /* ============ 模板与绑定 ============ */
  function paneMarkup(side) {
    var isLocal = side === 'local';
    return '<div class="ssh-pane" data-pane="' + side + '">' +
      '<div class="ssh-pane-head">' +
        '<span class="ssh-pane-title"><i class="fa-solid ' + (isLocal ? 'fa-computer' : 'fa-server') + '"></i> ' + (isLocal ? '本地' : '远程') + '</span>' +
        (isLocal ? '<select class="ssh-drive-sel" id="ssh-local-drive" title="切换磁盘"></select>' : '') +
        '<div class="ssh-crumbs" id="ssh-' + side + '-crumbs"></div>' +
        '<button type="button" class="ssh-up-btn" data-side="' + side + '" title="上一级"><i class="fa-solid fa-arrow-turn-up"></i></button>' +
        '<button type="button" class="ssh-home-btn" data-side="' + side + '" title="主目录"><i class="fa-solid fa-house"></i></button>' +
      '</div>' +
      '<div class="ssh-list-head" data-side="' + side + '">' +
        '<span class="ssh-col ssh-col-name" data-sort="name">名称<i class="fa-solid fa-sort"></i></span>' +
        '<span class="ssh-col ssh-col-size" data-sort="size">大小<i class="fa-solid fa-sort"></i></span>' +
        '<span class="ssh-col ssh-col-time" data-sort="time">修改时间<i class="fa-solid fa-sort"></i></span>' +
        (isLocal ? '' : '<span class="ssh-col ssh-col-perm" data-sort="perm">权限<i class="fa-solid fa-sort"></i></span>') +
      '</div>' +
      '<div class="ssh-list" id="ssh-' + side + '-list" data-side="' + side + '"></div>' +
      '<div class="ssh-pane-foot" id="ssh-' + side + '-foot">—</div>' +
    '</div>';
  }
  function template() {
    return '<div class="widget-view open ssh-view">' +
      '<div class="widget-view-head">' +
        '<span class="back" id="ssh-back" title="返回小工具"><i class="fa-solid fa-arrow-left"></i></span>' +
        '<span class="title"><i class="fa-solid fa-network-wired"></i> SSH 管理</span>' +
        '<div class="ssh-tabs" role="tablist">' +
          '<button type="button" class="ssh-tab active" data-tab="files"><i class="fa-solid fa-folder-tree"></i><span>文件</span></button>' +
          '<button type="button" class="ssh-tab" data-tab="terminal"><i class="fa-solid fa-terminal"></i><span>终端</span></button>' +
        '</div>' +
        '<span class="ssh-status" id="ssh-status">未连接</span>' +
      '</div>' +
      '<div class="ssh-connbar" id="ssh-connbar">' +
        '<div class="ssh-cb-row">' +
          '<div class="ssh-field ssh-saved-w"><label>历史连接</label><select id="ssh-saved"></select></div>' +
          '<div class="ssh-field ssh-host-w"><label>主机</label><input id="ssh-host" type="text" placeholder="example.com / 192.168.1.10" spellcheck="false" autocomplete="off"></div>' +
          '<div class="ssh-field ssh-port-w"><label>端口</label><input id="ssh-port" type="number" min="1" max="65535" value="22"></div>' +
          '<div class="ssh-field ssh-user-w"><label>用户名</label><input id="ssh-user" type="text" placeholder="root" spellcheck="false" autocomplete="off"></div>' +
          '<div class="ssh-field ssh-key-w"><label>私钥（可选）</label><div class="ssh-key-row"><input id="ssh-key" type="text" placeholder="选择或填写私钥路径" spellcheck="false" autocomplete="off"><button type="button" class="btn btn-outline btn-sm" id="ssh-key-btn">选择</button></div></div>' +
          '<div class="ssh-field ssh-cmd-w"><label>启动命令（终端，可选）</label><input id="ssh-cmd" type="text" placeholder="例如：cd /var/www && bash" spellcheck="false" autocomplete="off"></div>' +
          '<div class="ssh-actions"><button type="button" class="btn btn-primary" id="ssh-connect-btn"><i class="fa-solid fa-plug"></i> 连接</button><button type="button" class="btn btn-outline" id="ssh-disconnect-btn" disabled>断开</button></div>' +
        '</div>' +
      '</div>' +
      '<div class="ssh-main">' +
        '<div class="ssh-files" id="ssh-files-tab">' +
          '<div class="ssh-toolbar">' +
            '<button type="button" class="ssh-tb-btn" id="ssh-upload-btn" title="上传所选的本地项目到远程当前目录"><i class="fa-solid fa-arrow-up"></i><span>上传</span></button>' +
            '<button type="button" class="ssh-tb-btn" id="ssh-download-btn" title="下载所选的远程项目到本地当前目录"><i class="fa-solid fa-arrow-down"></i><span>下载</span></button>' +
            '<span class="ssh-tb-sep"></span>' +
            '<button type="button" class="ssh-tb-btn" id="ssh-mkdir-btn"><i class="fa-solid fa-folder-plus"></i><span>新建文件夹</span></button>' +
            '<button type="button" class="ssh-tb-btn" id="ssh-preview-btn"><i class="fa-solid fa-file-magnifying-glass"></i><span>预览</span></button>' +
            '<button type="button" class="ssh-tb-btn" id="ssh-rename-btn"><i class="fa-solid fa-pen"></i><span>重命名</span></button>' +
            '<button type="button" class="ssh-tb-btn" id="ssh-delete-btn"><i class="fa-solid fa-trash-can"></i><span>删除</span></button>' +
            '<button type="button" class="ssh-tb-btn" id="ssh-refresh-btn"><i class="fa-solid fa-rotate"></i><span>刷新</span></button>' +
            '<span class="ssh-tb-sep"></span>' +
            '<div class="ssh-filter-w"><i class="fa-solid fa-magnifying-glass"></i><input id="ssh-filter" type="text" placeholder="筛选本地目录" spellcheck="false"></div>' +
          '</div>' +
          '<div class="ssh-panes">' + paneMarkup('local') + paneMarkup('remote') + '</div>' +
          '<div class="ssh-filebar">' +
            '<div class="ssh-progress" id="ssh-progress"><i id="ssh-progress-fill"></i></div>' +
            '<span class="ssh-file-msg" id="ssh-file-msg">就绪</span>' +
          '</div>' +
        '</div>' +
        '<div class="ssh-term-tab" id="ssh-terminal-tab" style="display:none">' +
          '<div class="ssh-term-bar"><span class="ssh-term-tip"><i class="fa-solid fa-circle-info"></i> 交互式终端 · 已填写的密码/口令会在提示时自动输入 · 选中后右键复制，无选中右键粘贴</span><button type="button" class="ssh-tb-btn" id="ssh-clear-btn"><i class="fa-solid fa-eraser"></i><span>清屏</span></button></div>' +
          '<div class="ssh-term-wrap"><div id="ssh-term"></div></div>' +
        '</div>' +
      '</div>' +
      '<div class="ssh-pwd-mask" id="ssh-pwd-mask">' +
        '<div class="ssh-pwd-dialog">' +
          '<div class="ssh-pwd-head"><i class="fa-solid fa-lock"></i><span>输入连接密码</span></div>' +
          '<div class="ssh-pwd-target" id="ssh-pwd-target"></div>' +
          '<div class="ssh-pwd-row"><input id="ssh-pwd-input" type="password" placeholder="请输入连接密码" autocomplete="off" spellcheck="false"><button type="button" class="ssh-eye" id="ssh-pwd-eye" title="显示 / 隐藏"><i class="fa-regular fa-eye"></i></button></div>' +
          '<div class="ssh-pwd-err" id="ssh-pwd-err"></div>' +
          '<div class="ssh-pwd-actions"><button type="button" class="btn btn-outline btn-sm" id="ssh-pwd-cancel">取消</button><button type="button" class="btn btn-primary btn-sm" id="ssh-pwd-ok"><i class="fa-solid fa-plug"></i> 连接</button></div>' +
        '</div>' +
      '</div>' +
      '<div class="ssh-preview-mask" id="ssh-preview-mask">' +
        '<div class="ssh-preview">' +
          '<div class="ssh-preview-head"><i class="fa-solid fa-file-magnifying-glass"></i><span id="ssh-preview-title">预览</span><button type="button" class="ssh-preview-close" id="ssh-preview-close" title="关闭"><i class="fa-solid fa-xmark"></i></button></div>' +
          '<div class="ssh-preview-body" id="ssh-preview-body"></div>' +
          '<div class="ssh-preview-foot"><span class="ssh-preview-info" id="ssh-preview-info"></span><span class="ssh-preview-btns" id="ssh-preview-btns"></span></div>' +
        '</div>' +
      '</div>' +
      '<div class="ssh-ctx" id="ssh-ctx"></div>' +
    '</div>';
  }
  function bind() {
    var back = el('ssh-back');
    if (back) back.addEventListener('click', leave);
    var tabs = document.querySelectorAll('.ssh-tab');
    for (var t = 0; t < tabs.length; t++) {
      tabs[t].addEventListener('click', function () { setTab(this.getAttribute('data-tab')); });
    }
    var keyBtn = el('ssh-key-btn');
    if (keyBtn) keyBtn.addEventListener('click', function () {
      var a = api();
      if (!a.sshPickKey) return;
      Promise.resolve(a.sshPickKey()).then(function (r) {
        if (r && r.ok && r.path) { var inp = el('ssh-key'); if (inp) inp.value = r.path; }
      });
    });
    var saved = el('ssh-saved');
    if (saved) saved.addEventListener('change', function () {
      var list = loadProfiles();
      var p = list[parseInt(saved.value, 10)];
      if (!p) return;
      if (el('ssh-host')) el('ssh-host').value = p.host || '';
      if (el('ssh-port')) el('ssh-port').value = p.port || 22;
      if (el('ssh-user')) el('ssh-user').value = p.user || '';
      if (el('ssh-key')) el('ssh-key').value = p.keyPath || '';
      if (el('ssh-cmd')) el('ssh-cmd').value = p.command || '';
    });
    var cbtn = el('ssh-connect-btn');
    if (cbtn) cbtn.addEventListener('click', doConnect);
    var dbtn = el('ssh-disconnect-btn');
    if (dbtn) dbtn.addEventListener('click', doDisconnect);
    var inputs = ['ssh-host', 'ssh-port', 'ssh-user', 'ssh-key', 'ssh-cmd'];
    for (var i = 0; i < inputs.length; i++) {
      var inp = el(inputs[i]);
      if (inp) inp.addEventListener('keydown', function (e) { if (e.key === 'Enter' && S && !S.shellId && !S.sftpId && !S.connecting) doConnect(); });
    }
    var clr = el('ssh-clear-btn');
    if (clr) clr.addEventListener('click', function () { if (S && S.term) { S.term.clear(); try { S.term.focus(); } catch (e) {} } });
    var drv = el('ssh-local-drive');
    if (drv) drv.addEventListener('change', function () { if (drv.value) navLocal(drv.value); });

    var ids = ['ssh-upload-btn', 'ssh-download-btn', 'ssh-mkdir-btn', 'ssh-preview-btn', 'ssh-rename-btn', 'ssh-delete-btn', 'ssh-refresh-btn'];
    var acts = [uploadSelected, downloadSelected, doMkdir, doPreviewSelected, doRename, doDelete, refreshActive];
    for (var bi = 0; bi < ids.length; bi++) {
      (function (id, fn) {
        var b = el(id);
        if (b) b.addEventListener('click', fn);
      })(ids[bi], acts[bi]);
    }
    var filter = el('ssh-filter');
    if (filter) filter.addEventListener('input', onFilterInput);

    var panes = document.querySelectorAll('.ssh-pane');
    for (var pi = 0; pi < panes.length; pi++) {
      (function (paneEl) {
        var side = paneEl.getAttribute('data-pane');
        paneEl.addEventListener('mousedown', function () { setActivePane(side); });
        var cr = el('ssh-' + side + '-crumbs');
        if (cr) cr.addEventListener('click', function (e) {
          var b = e.target.closest ? e.target.closest('.ssh-crumb') : null;
          if (!b) return;
          var arr = S.crumbs[side];
          var c = arr && arr[parseInt(b.getAttribute('data-ci'), 10)];
          if (!c) return;
          if (side === 'local') navLocal(c.path); else navRemote(c.path);
        });
        var up = document.querySelector('.ssh-up-btn[data-side="' + side + '"]');
        if (up) up.addEventListener('click', function () {
          if (!S) return;
          if (side === 'local') { if (S.local.parent) navLocal(S.local.parent); }
          else if (S.sftpId) navRemote(remoteParent(S.remote.path));
        });
        var home = document.querySelector('.ssh-home-btn[data-side="' + side + '"]');
        if (home) home.addEventListener('click', function () {
          if (!S) return;
          if (side === 'local') navLocal(S.localHome || '');
          else if (S.sftpId) navRemote(S.remoteHome || '/');
        });
        var list = el('ssh-' + side + '-list');
        if (list) {
          list.addEventListener('click', function (e) { onListClick(side, e); });
          list.addEventListener('dblclick', function (e) { onListDblClick(side, e); });
          list.addEventListener('contextmenu', function (e) { onListContext(side, e); });
          list.addEventListener('dragstart', function (e) { onDragStart(side, e); });
          list.addEventListener('dragover', function (e) { onDragOver(side, e); });
          list.addEventListener('dragleave', function (e) { onDragLeave(side, e); });
          list.addEventListener('drop', function (e) { onDrop(side, e); });
        }
      })(panes[pi]);
    }
    var heads = document.querySelectorAll('.ssh-list-head');
    for (var hi = 0; hi < heads.length; hi++) {
      (function (head) {
        head.addEventListener('click', function (e) {
          if (!S) return;
          var col = e.target.closest ? e.target.closest('.ssh-col') : null;
          if (!col) return;
          var side = head.getAttribute('data-side');
          var key = col.getAttribute('data-sort');
          if (!key) return;
          if (side === 'remote' && !S.sftpId) return;
          setActivePane(side);
          var pane = P(side);
          if (pane.sort.key === key) pane.sort.dir = -pane.sort.dir;
          else { pane.sort.key = key; pane.sort.dir = 1; }
          renderPane(side);
        });
      })(heads[hi]);
    }
    var ctx = el('ssh-ctx');
    if (ctx) ctx.addEventListener('click', function (e) {
      if (!S || !S.ctxItems) return;
      var it = e.target.closest ? e.target.closest('.ssh-ctx-item') : null;
      if (!it || it.classList.contains('disabled')) return;
      var item = S.ctxItems[parseInt(it.getAttribute('data-ci'), 10)];
      hideContextMenu();
      if (item && typeof item.act === 'function') item.act();
    });
    var mask = el('ssh-preview-mask');
    if (mask) mask.addEventListener('mousedown', function (e) { if (e.target === mask) closePreview(); });
    var pclose = el('ssh-preview-close');
    if (pclose) pclose.addEventListener('click', closePreview);

    // 恢复上次连接信息
    var last = loadLast();
    if (last && last.host) {
      if (el('ssh-host')) el('ssh-host').value = last.host || '';
      if (el('ssh-port')) el('ssh-port').value = last.port || 22;
      if (el('ssh-user')) el('ssh-user').value = last.user || '';
      if (el('ssh-key')) el('ssh-key').value = last.keyPath || '';
      if (el('ssh-cmd')) el('ssh-cmd').value = last.command || '';
    }
  }

  /* ============ 键盘快捷键 ============ */
  var docKeyBound = false;
  function bindDocKeys() {
    if (docKeyBound) return;
    docKeyBound = true;
    document.addEventListener('keydown', function (e) {
      if (!S || !S.alive) return;
      if (S.pwdDialogOpen) {
        if (e.key === 'Escape') {
          var pcb = el('ssh-pwd-cancel');
          if (pcb) pcb.click();
          e.preventDefault();
        }
        return;
      }
      var mask = el('ssh-preview-mask');
      var previewOpen = mask && mask.classList.contains('show');
      if (e.key === 'Escape') {
        if (previewOpen) { closePreview(); e.preventDefault(); return; }
        hideContextMenu();
        return;
      }
      if (previewOpen) return;
      var tg = e.target;
      var tag = tg && tg.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (tg && tg.isContentEditable)) return;
      if (e.key === 'F5') {
        e.preventDefault();
        refreshActive();
        return;
      }
      if (e.key === 'Delete') {
        if (selectedEntries(S.activePane).length) { e.preventDefault(); doDelete(); }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A')) {
        var pane = P(S.activePane);
        if (S.activePane === 'remote' && !S.sftpId) return;
        (pane.view || []).forEach(function (en) { pane.sel.add(entryPath(S.activePane, en.name)); });
        renderPane(S.activePane);
        e.preventDefault();
      }
    });
  }

  /* ============ 清理与打开 ============ */
  function cleanup() {
    if (!S) return;
    S.alive = false;
    var a = api();
    try { if (S.sftpId && a.sshDisconnect) a.sshDisconnect(S.sftpId); } catch (e) {}
    try { if (S.shellId && a.shellClose) a.shellClose(S.shellId); } catch (e2) {}
    try { if (S.ro) S.ro.disconnect(); } catch (e3) {}
    try { if (S.term) S.term.dispose(); } catch (e4) {}
    try { if (S.ctxDocHandler) document.removeEventListener('mousedown', S.ctxDocHandler, true); } catch (e5) {}
    S = null;
  }
  function leave() {
    if (window.playSoundFx) { try { window.playSoundFx('dialogOut'); } catch (e) {} }
    cleanup();
    if (window.__widgetsBuildGrid) window.__widgetsBuildGrid();
  }
  function open() {
    if (window.playSoundFx) { try { window.playSoundFx('dialogIn'); } catch (e) {} }
    cleanup();
    ensureListeners();
    bindDocKeys();
    var page = el('page-widgets');
    if (!page) return;
    S = {
      alive: true,
      tab: 'files',
      activePane: 'local',
      creds: null,
      pwBuf: '',
      pwAutoSent: 0,
      shellId: null,
      sftpId: null,
      connecting: false,
      transferring: false,
      localHome: '',
      remoteHome: '/',
      remoteError: '',
      remoteLoading: false,
      local: newPane(''),
      remote: newPane('/'),
      crumbs: { local: [], remote: [] },
      term: null,
      termBuf: '',
      ro: null,
      preview: null,
      pwdDialogOpen: false,
      ctxItems: null,
      ctxDocHandler: null
    };
    page.innerHTML = template();
    bind();
    refreshSavedSelect();
    ensureTerminal();
    setTab('files');
    setActivePane('local');
    setButtonsInitial();
    renderPane('local');
    renderCrumbs('remote');
    renderPane('remote');
    setProgress(0, false);
    initLocal();
    var h = el('ssh-host');
    if (h) setTimeout(function () { try { if (S && S.alive && !S.connecting && !S.shellId) h.focus(); } catch (e) {} }, 80);
  }
  function setButtonsInitial() {
    if (!S) return;
    setStatus('未连接', false);
    setInputsDisabled(false);
    updateButtons();
    updateToolbar();
  }

  window.openSshTool = open;
})();
