/* 本地语言大模型 - 工具子页面（llama.cpp 引擎 + GGUF 模型库 + 服务管理） */
(function () {
  'use strict';
  var S = null;
  var listenersBound = false;

  function api() { return window.electronAPI || {}; }
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function baseName(p) {
    var s = String(p || '').replace(/\\/g, '/');
    var i = s.lastIndexOf('/');
    return i >= 0 ? s.slice(i + 1) : s;
  }
  function pathEq(a, b) {
    return String(a || '').replace(/\\/g, '/').toLowerCase() === String(b || '').replace(/\\/g, '/').toLowerCase();
  }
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
    if (!ms) return '';
    var d = new Date(Number(ms));
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function parseQuant(name) {
    var m = String(name || '').match(/(IQ\d[_A-Z0-9]*|Q\d[_A-Z0-9]*|F16|F32|BF16|Q\d_K(?:_[SML])?)/i);
    if (!m) return '';
    return m[1].toUpperCase();
  }
  function fmtNum(n) {
    n = Number(n) || 0;
    if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿';
    if (n >= 10000) return (n / 10000).toFixed(1) + '万';
    return String(n);
  }

  /* ============ 配置与历史 ============ */
  function defaultCfg() {
    return { modelPath: '', modelName: '', modelSize: 0, ctx: 8192, ngl: 99, threads: 0, port: 8080, alias: '', extra: '', variant: 'auto' };
  }
  function loadCfg() {
    var c = defaultCfg();
    try {
      var raw = JSON.parse(localStorage.getItem('llmLocalCfg') || 'null');
      if (raw && typeof raw === 'object') {
        for (var k in c) if (raw[k] !== undefined && raw[k] !== null) c[k] = raw[k];
      }
    } catch (e) {}
    c.ctx = parseInt(c.ctx, 10) || 8192;
    var ngl = parseInt(c.ngl, 10); c.ngl = isNaN(ngl) ? 99 : ngl;
    c.threads = parseInt(c.threads, 10) || 0;
    c.port = parseInt(c.port, 10) || 8080;
    c.variant = (c.variant === 'cpu' || c.variant === 'vulkan') ? c.variant : 'auto';
    return c;
  }
  function saveCurrent() {
    if (!S) return;
    try { localStorage.setItem('llmLocalCfg', JSON.stringify(S.cfg)); } catch (e) {}
  }
  function loadHistory() {
    try { var a = JSON.parse(localStorage.getItem('llmLocalHistory') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function saveHistory(list) {
    try { localStorage.setItem('llmLocalHistory', JSON.stringify((list || []).slice(0, 15))); } catch (e) {}
  }
  function cfgSig(c) {
    return [c.modelPath, c.ctx, c.ngl, c.threads, c.port, c.alias, c.extra, c.variant].join('|');
  }
  function recordHistory(c, name) {
    if (!S || !c || !c.modelPath) return;
    var sig = cfgSig(c);
    var list = loadHistory();
    var hit = null;
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].sig === sig) { hit = list[i]; break; }
    if (hit) {
      if (name) hit.name = name;
      hit.savedAt = Date.now();
      list = list.filter(function (x) { return x !== hit; });
      list.unshift(hit);
    } else {
      list.unshift({
        id: 'h' + Date.now().toString(36) + Math.floor(Math.random() * 1e4),
        name: name || (c.modelName ? c.modelName.replace(/\.gguf$/i, '') : baseName(c.modelPath).replace(/\.gguf$/i, '')) || '本地配置',
        modelPath: c.modelPath, modelName: c.modelName || baseName(c.modelPath), modelSize: c.modelSize || 0,
        ctx: c.ctx, ngl: c.ngl, threads: c.threads, port: c.port, alias: c.alias || '', extra: c.extra || '',
        variant: c.variant || 'auto', sig: sig, savedAt: Date.now()
      });
    }
    S.history = list.slice(0, 15);
    saveHistory(S.history);
    renderHistory();
  }

  /* ============ 全局事件监听（只绑定一次） ============ */
  function ensureListeners() {
    if (listenersBound) return;
    listenersBound = true;
    var a = api();
    if (a.onLlmDownloadProgress) {
      a.onLlmDownloadProgress(function (d) {
        if (!S || !S.alive || !d) return;
        onProgress(d);
      });
    }
    if (a.onLlmServerStatus) {
      a.onLlmServerStatus(function (d) {
        if (!S || !S.alive || !d) return;
        var prev = S.server || {};
        S.server = Object.assign({}, prev, d);
        if (d.state === 'starting') {
          clearLogs();
        }
        renderServerUI();
      });
    }
    if (a.onLlmServerLog) {
      a.onLlmServerLog(function (d) {
        if (!S || !S.alive || !d) return;
        appendLog(d.line);
      });
    }
  }

  /* ============ 提示 ============ */
  var msgTimer = null;
  function msg(text, isErr) {
    var el = $('llm-msg');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'llm-msg show' + (isErr ? ' err' : '');
    if (msgTimer) clearTimeout(msgTimer);
    msgTimer = setTimeout(function () {
      if (!S || !S.alive) return;
      var e2 = $('llm-msg');
      if (e2) e2.classList.remove('show');
    }, isErr ? 5000 : 3000);
  }

  /* ============ 引擎 ============ */
  function renderEngine() {
    if (!S) return;
    var e = S.engine || {};
    var pill = $('llm-engine-pill');
    var busy = !!S.engineBusy;
    if (pill) {
      if (busy) { pill.textContent = '引擎处理中…'; pill.className = 'llm-pill warn'; }
      else if (e.installed) { pill.textContent = 'llama.cpp ' + (e.tag || '') + (e.variant ? ' · ' + e.variant : ''); pill.className = 'llm-pill ok'; }
      else { pill.textContent = '引擎未安装'; pill.className = 'llm-pill'; }
    }
    var meta = $('llm-engine-meta');
    if (meta) {
      if (e.installed) meta.textContent = '已安装' + (e.installedAt ? ' · ' + fmtTime(e.installedAt) : '');
      else meta.textContent = '首次打开自动下载到应用工具目录';
    }
    var pathEl = $('llm-engine-path');
    if (pathEl) {
      pathEl.textContent = e.installed ? (e.exe || '') : (e.baseDir || '');
      pathEl.title = pathEl.textContent;
    }
    var hint = $('llm-gpu-hint');
    if (hint) {
      var gpu = e.gpu || {};
      var names = gpu.names || [];
      if (names.length) {
        var rec = gpu.recommended === 'vulkan' ? 'Vulkan（GPU 加速）' : 'CPU';
        hint.textContent = '检测到显卡：' + names.slice(0, 2).join(' / ') + (names.length > 2 ? ' 等 ' + names.length + ' 个' : '') + ' · 推荐 ' + rec;
      } else {
        hint.textContent = '未检测到可用显卡 · 推荐 CPU 运行';
      }
    }
    var vsel = $('llm-variant');
    if (vsel) {
      if (S.cfg.variant === 'cpu' || S.cfg.variant === 'vulkan') vsel.value = S.cfg.variant; else vsel.value = 'auto';
      vsel.disabled = busy || !!S.transferActive;
    }
    var btn = $('llm-engine-install');
    if (btn) {
      btn.disabled = busy || !!S.transferActive;
      btn.innerHTML = e.installed ? '<i class="fa-solid fa-rotate"></i> 重新下载' : '<i class="fa-solid fa-download"></i> 下载引擎';
      btn.title = e.installed ? '按当前选择的版本重新下载 llama.cpp' : '下载 llama.cpp 到应用工具目录';
    }
  }
  async function loadEngineStatus(autoInstall) {
    if (!S || !S.alive) return;
    var a = api();
    if (!a.llmEngineStatus) { msg('当前版本不支持本地大模型', true); return; }
    var r = await a.llmEngineStatus();
    if (!S || !S.alive) return;
    S.engine = (r && r.ok !== false) ? r : {};
    renderEngine();
    if (autoInstall && S.engine && !S.engine.installed && !S.autoEngineTried && !S.transferActive) {
      S.autoEngineTried = true;
      await startEngineInstall(true);
    }
  }
  async function startEngineInstall(auto) {
    if (!S || S.engineBusy || S.transferActive) return;
    syncCfgFromUI();
    S.engineBusy = true;
    renderEngine();
    updateButtons();
    if (!auto) msg('开始下载 llama.cpp 引擎…');
    var r = await api().llmEngineInstall({ variant: S.cfg.variant || 'auto' });
    if (!S || !S.alive) return;
    S.engineBusy = false;
    if (r && r.ok) {
      await loadEngineStatus(false);
      msg('llama.cpp 引擎安装完成');
    } else if (r && r.cancelled) {
      msg('已取消引擎下载');
    } else {
      msg('引擎安装失败：' + ((r && r.error) || '未知错误'), true);
    }
    renderEngine();
    updateButtons();
  }

  /* ============ 模型当前与本地列表 ============ */
  function renderModelCurrent() {
    if (!S) return;
    var name = $('llm-model-name'), pathEl = $('llm-model-path'), sub = $('llm-model-sub');
    if (S.cfg.modelPath) {
      if (name) name.textContent = S.cfg.modelName || baseName(S.cfg.modelPath);
      if (pathEl) { pathEl.textContent = S.cfg.modelPath; pathEl.title = S.cfg.modelPath; }
      if (sub) sub.textContent = (S.cfg.modelSize ? fmtSize(S.cfg.modelSize) + ' · ' : '') + '已选择';
    } else {
      if (name) name.textContent = '未选择模型';
      if (pathEl) { pathEl.textContent = '选择本地 GGUF 文件，或从在线模型库下载'; pathEl.title = ''; }
      if (sub) sub.textContent = '未选择模型';
    }
  }
  async function loadLocalModels() {
    if (!S || !S.alive) return;
    var a = api();
    if (!a.llmListModels) return;
    var r = await a.llmListModels();
    if (!S || !S.alive) return;
    S.localModels = (r && r.ok && Array.isArray(r.files)) ? r.files : [];
    var dirEl = $('llm-local-dir');
    if (dirEl) { dirEl.textContent = (r && r.dir) || (S.engine && S.engine.modelsDir) || ''; dirEl.title = dirEl.textContent; }
    renderLocalModels();
  }
  function renderLocalModels() {
    var wrap = $('llm-local-list');
    if (!wrap || !S) return;
    var files = S.localModels || [];
    if (!files.length) {
      wrap.innerHTML = '<div class="llm-empty"><i class="fa-regular fa-folder-open"></i><div>还没有本地 GGUF 模型</div><div class="llm-empty-sub">点击上方「选择 GGUF」导入已有文件，或在「在线模型库」中搜索下载</div></div>';
      return;
    }
    var h = '';
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      var active = S.cfg.modelPath && pathEq(S.cfg.modelPath, f.path);
      var q = parseQuant(f.name);
      h += '<div class="llm-model-row' + (active ? ' active' : '') + '" data-idx="' + i + '">' +
        '<div class="llm-model-row-main"><i class="fa-solid fa-cube"></i><div class="llm-model-row-info"><div class="llm-model-row-name" title="' + esc(f.path) + '">' + esc(f.name) + '</div><div class="llm-model-row-meta">' +
          (q ? '<span class="llm-badge">' + esc(q) + '</span>' : '') +
          '<span>' + fmtSize(f.size) + '</span><span>' + fmtTime(f.mtime) + '</span>' +
        '</div></div></div>' +
        '<div class="llm-model-row-actions">' +
          '<button type="button" class="llm-btn tiny' + (active ? '' : ' primary') + '" data-act="use">' + (active ? '已选' : '使用') + '</button>' +
          '<button type="button" class="llm-btn tiny danger" data-act="del" title="删除模型文件"><i class="fa-solid fa-trash-can"></i></button>' +
        '</div>' +
      '</div>';
    }
    wrap.innerHTML = h;
  }
  function selectModelPath(path, name, size) {
    if (!S || !path) return;
    S.cfg.modelPath = path;
    S.cfg.modelName = name || baseName(path);
    S.cfg.modelSize = Number(size) || 0;
    S.cfg.alias = (S.cfg.modelName || baseName(path)).replace(/\.gguf$/i, '');
    syncCfgToUIInputs(true);
    saveCurrent();
    renderModelCurrent();
    renderLocalModels();
    renderHistory();
  }
  async function pickModel() {
    var a = api();
    if (!a.llmPickModel) return;
    var r = await a.llmPickModel();
    if (!S || !S.alive) return;
    if (r && r.ok && r.path) {
      selectModelPath(r.path, r.name, r.size);
      msg('已选择模型：' + (r.name || baseName(r.path)));
    }
  }
  async function deleteLocalModel(idx) {
    if (!S) return;
    var f = (S.localModels || [])[idx];
    if (!f) return;
    var ok = true;
    if (typeof window.showConfirm === 'function') {
      ok = await window.showConfirm('删除模型', '确定删除模型文件吗？\n' + f.name + '（' + fmtSize(f.size) + '）\n\n删除后需要重新下载。', '删除');
    }
    if (!ok) return;
    var r = await api().llmDeleteModel({ path: f.path });
    if (!S || !S.alive) return;
    if (!r || !r.ok) { msg('删除失败：' + ((r && r.error) || '未知错误'), true); return; }
    if (pathEq(S.cfg.modelPath, f.path)) {
      S.cfg.modelPath = ''; S.cfg.modelName = ''; S.cfg.modelSize = 0; S.cfg.alias = '';
      syncCfgToUIInputs(true); saveCurrent(); renderModelCurrent();
    }
    await loadLocalModels();
    renderSearchResults();
    msg('已删除模型：' + f.name);
  }

  /* ============ 在线模型库 ============ */
  function setSearchBusyRender() {
    var box = $('llm-search-results');
    if (!box || !S) return;
    if (S.searchBusy) {
      box.innerHTML = '<div class="llm-empty small"><i class="fa-solid fa-spinner fa-spin"></i> 正在搜索模型…</div>';
      return;
    }
    if (S.searchError) {
      box.innerHTML = '<div class="llm-empty small err"><i class="fa-solid fa-triangle-exclamation"></i> 搜索失败：' + esc(S.searchError) + '</div>';
      return;
    }
    var list = S.searchResults || [];
    if (!list.length) {
      box.innerHTML = '<div class="llm-empty small"><i class="fa-solid fa-cloud-arrow-down"></i> 输入关键词搜索 GGUF 模型，或使用上方快捷推荐</div>';
      return;
    }
    var h = '';
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      var open = S.expandedRepo === r.id;
      h += '<div class="llm-repo' + (open ? ' open' : '') + '" data-repo="' + esc(r.id) + '">' +
        '<div class="llm-repo-head">' +
          '<div class="llm-repo-main"><div class="llm-repo-id" title="' + esc(r.id) + '">' + esc(r.id) + '</div>' +
            '<div class="llm-repo-meta">' +
              (r.fromDirect ? '<span class="llm-badge">指定仓库</span>' : '') +
              (r.downloads ? '<span><i class="fa-solid fa-download"></i> ' + fmtNum(r.downloads) + '</span>' : '') +
              (r.likes ? '<span><i class="fa-regular fa-heart"></i> ' + fmtNum(r.likes) + '</span>' : '') +
              (r.tags && r.tags.length ? r.tags.map(function (t) { return '<span class="llm-tag">' + esc(t) + '</span>'; }).join('') : '') +
            '</div>' +
          '</div>' +
          '<button type="button" class="llm-btn small" data-act="toggle">' + (open ? '收起' : '查看文件') + '</button>' +
        '</div>' +
        (open ? '<div class="llm-repo-files">' + renderRepoFilesHtml(r.id) + '</div>' : '') +
      '</div>';
    }
    box.innerHTML = h;
  }
  function renderRepoFilesHtml(repoId) {
    var st = S.repoFiles[repoId];
    if (!st || st.loading) return '<div class="llm-empty small"><i class="fa-solid fa-spinner fa-spin"></i> 正在读取文件列表…</div>';
    if (st.error) return '<div class="llm-empty small err"><i class="fa-solid fa-triangle-exclamation"></i> 读取失败：' + esc(st.error) + '</div>';
    var files = st.files || [];
    if (!files.length) return '<div class="llm-empty small">没有可用的单文件 GGUF（已过滤分片模型）</div>';
    var h = '';
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      var q = parseQuant(f.name);
      var have = false;
      for (var j = 0; j < (S.localModels || []).length; j++) if (String(S.localModels[j].name).toLowerCase() === String(f.name).toLowerCase()) { have = true; break; }
      h += '<div class="llm-file-row">' +
        '<div class="llm-file-info"><div class="llm-file-name" title="' + esc(f.path) + '">' + esc(f.name) + '</div>' +
        '<div class="llm-file-meta">' + (q ? '<span class="llm-badge">' + esc(q) + '</span>' : '') + '<span>' + fmtSize(f.size) + '</span></div></div>' +
        '<button type="button" class="llm-btn tiny' + (have ? '' : ' primary') + '" data-act="dl" data-repo="' + esc(repoId) + '" data-idx="' + i + '"' + (S.transferActive ? ' disabled' : '') + '>' + (have ? '已下载 · 使用' : '下载') + '</button>' +
      '</div>';
    }
    return h;
  }
  function renderSearchResults() {
    if (!S) return;
    setSearchBusyRender();
  }
  async function doSearch() {
    if (!S || S.searchBusy) return;
    var inp = $('llm-search-q');
    var q = (inp && inp.value || '').trim();
    if (!q) { msg('请输入搜索关键词，例如 Qwen2.5 7B Instruct', true); return; }
    var srcEl = $('llm-source');
    S.searchSource = (srcEl && srcEl.value) || 'hf-mirror';
    S.searchBusy = true;
    S.searchError = '';
    S.searchResults = [];
    S.expandedRepo = '';
    S.repoFiles = {};
    renderSearchResults();
    var r = await api().llmSearchModels({ q: q, source: S.searchSource, limit: 18 });
    if (!S || !S.alive) return;
    S.searchBusy = false;
    if (r && r.ok) {
      S.searchResults = r.items || [];
    } else {
      S.searchError = (r && r.error) || '未知错误';
    }
    renderSearchResults();
  }
  async function loadRepoFiles(repoId, force) {
    if (!S || !repoId) return;
    if (!force && S.repoFiles[repoId] && (S.repoFiles[repoId].loading || S.repoFiles[repoId].files || S.repoFiles[repoId].error)) return;
    S.repoFiles[repoId] = { loading: true };
    renderSearchResults();
    var r = await api().llmRepoFiles({ repoId: repoId, source: S.searchSource || 'hf-mirror' });
    if (!S || !S.alive) return;
    if (r && r.ok) S.repoFiles[repoId] = { files: r.files || [] };
    else S.repoFiles[repoId] = { error: (r && r.error) || '读取失败' };
    renderSearchResults();
  }
  function toggleRepo(repoId) {
    if (!S) return;
    if (S.expandedRepo === repoId) { S.expandedRepo = ''; renderSearchResults(); return; }
    S.expandedRepo = repoId;
    renderSearchResults();
    loadRepoFiles(repoId);
  }
  async function downloadRepoFile(repoId, idx) {
    if (!S || S.transferActive) return;
    var st = S.repoFiles[repoId];
    var f = st && st.files && st.files[idx];
    if (!f) return;
    var existing = null;
    for (var i = 0; i < (S.localModels || []).length; i++) if (String(S.localModels[i].name).toLowerCase() === String(f.name).toLowerCase()) { existing = S.localModels[i]; break; }
    if (existing) { selectModelPath(existing.path, existing.name, existing.size); msg('模型已存在，已选择：' + existing.name); return; }
    S.transferActive = true;
    renderSearchResults();
    updateButtons();
    var res = await api().llmDownloadModel({ repoId: repoId, filePath: f.path, source: S.searchSource || 'hf-mirror' });
    if (!S || !S.alive) return;
    S.transferActive = false;
    if (res && res.ok) {
      await loadLocalModels();
      if (res.path) selectModelPath(res.path, res.name, res.size);
      renderSearchResults();
      msg((res.exists ? '模型已存在，已选择：' : '模型下载完成：') + res.name);
    } else if (res && res.cancelled) {
      msg('已取消模型下载');
    } else {
      msg('模型下载失败：' + ((res && res.error) || '未知错误'), true);
    }
    renderSearchResults();
    updateButtons();
  }
  async function downloadDirect() {
    if (!S || S.transferActive) return;
    var inp = $('llm-direct-url');
    var v = (inp && inp.value || '').trim();
    if (!v) { msg('请输入 GGUF 下载链接或 作者/模型名 仓库 ID', true); return; }
    if (/^https?:\/\//i.test(v)) {
      var fname = '';
      try { fname = decodeURIComponent(new URL(v).pathname.split('/').pop() || ''); } catch (e) {}
      S.transferActive = true;
      updateButtons();
      var res = await api().llmDownloadModel({ url: v, filename: fname || 'model.gguf' });
      if (!S || !S.alive) return;
      S.transferActive = false;
      if (res && res.ok) {
        await loadLocalModels();
        if (res.path) selectModelPath(res.path, res.name, res.size);
        msg((res.exists ? '模型已存在，已选择：' : '模型下载完成：') + res.name);
      } else if (res && res.cancelled) msg('已取消模型下载');
      else msg('模型下载失败：' + ((res && res.error) || '未知错误'), true);
      updateButtons();
    } else if (/^[\w.\-]+\/[\w.\-]+$/.test(v)) {
      var found = false;
      for (var i = 0; i < (S.searchResults || []).length; i++) if (S.searchResults[i].id === v) found = true;
      if (!found) S.searchResults.unshift({ id: v, downloads: 0, likes: 0, tags: [], fromDirect: true });
      S.expandedRepo = v;
      renderSearchResults();
      loadRepoFiles(v);
    } else {
      msg('请输入 GGUF 直链（http/https）或 作者/模型名 形式的仓库 ID', true);
    }
  }

  /* ============ 运行控制 ============ */
  function clearLogs() {
    if (!S) return;
    S.logs = [];
    var el = $('llm-log');
    if (el) el.innerHTML = '';
  }
  function appendLog(line) {
    if (!S || !line) return;
    S.logs.push(line);
    if (S.logs.length > 160) S.logs.shift();
    var el = $('llm-log');
    if (!el) return;
    var d = document.createElement('div');
    d.className = 'llm-log-line' + (/error|failed|exception|fatal|失败/i.test(line) ? ' err' : (/warn/i.test(line) ? ' warn' : ''));
    d.textContent = line;
    el.appendChild(d);
    while (el.children.length > 160) el.removeChild(el.firstChild);
    el.scrollTop = el.scrollHeight;
  }
  function updateApiUrl() {
    if (!S) return;
    var el = $('llm-api-url');
    if (!el) return;
    var st = S.server || {};
    var running = st.state === 'running';
    var port = (running && st.port) ? st.port : (parseInt(S.cfg.port, 10) || 8080);
    el.value = 'http://127.0.0.1:' + port + '/v1';
  }
  function renderServerUI() {
    if (!S) return;
    var st = S.server || {};
    var state = st.state || 'stopped';
    var running = state === 'running';
    var starting = state === 'starting' || state === 'loading';
    var pill = $('llm-srv-pill');
    if (pill) {
      pill.textContent = running ? '服务运行中' : (starting || S.startBusy ? '启动中…' : (state === 'error' ? '服务错误' : '未运行'));
      pill.className = 'llm-pill' + (running ? ' ok' : (starting || S.startBusy ? ' warn' : (state === 'error' ? ' err' : '')));
    }
    var statusEl = $('llm-run-status');
    if (statusEl) {
      var txt = '', cls = 'llm-run-status';
      if (running) { txt = '模型已加载：' + (st.alias || '') + ' · 端口 ' + (st.port || ''); cls += ' ok'; }
      else if (starting || S.startBusy) { txt = '正在加载模型，请稍候…'; cls += ' warn'; }
      else if (state === 'error') { txt = '启动失败：' + (st.error || '未知错误'); cls += ' err'; }
      else { txt = '尚未启动本地模型服务'; }
      statusEl.innerHTML = esc(txt);
      statusEl.className = cls;
      statusEl.title = txt;
    }
    var startBtn = $('llm-start-btn');
    if (startBtn) {
      startBtn.disabled = running || starting || !!S.startBusy || !!S.transferActive;
      startBtn.innerHTML = (starting || S.startBusy) ? '<i class="fa-solid fa-spinner fa-spin"></i> 加载中' : '<i class="fa-solid fa-play"></i> 启动服务';
    }
    var stopBtn = $('llm-stop-btn');
    if (stopBtn) stopBtn.disabled = !(running || starting || S.startBusy);
    var runInfo = $('llm-run-info');
    if (runInfo) {
      runInfo.innerHTML =
        '<div class="llm-info-row"><span>接口地址</span><div class="llm-info-val"><input id="llm-api-url" class="llm-input llm-mono" readonly value="http://127.0.0.1:' + ((running && st.port) ? st.port : (parseInt(S.cfg.port, 10) || 8080)) + '/v1"><button type="button" class="llm-btn tiny" id="llm-copy-api" title="复制 API 地址"><i class="fa-solid fa-copy"></i></button></div></div>' +
        '<div class="llm-info-row"><span>模型别名</span><div class="llm-info-val llm-mono" id="llm-run-alias">' + esc((running && st.alias) || S.cfg.alias || (S.cfg.modelName ? S.cfg.modelName.replace(/\.gguf$/i, '') : '—')) + '</div></div>';
      bindRunInfoEvents();
    }
    var testBtn = $('llm-test-btn');
    if (testBtn) {
      testBtn.disabled = !running || !!S.testBusy;
      testBtn.innerHTML = S.testBusy ? '<i class="fa-solid fa-spinner fa-spin"></i> 生成中' : '<i class="fa-solid fa-paper-plane"></i> 发送';
    }
    updateApiUrl();
  }
  function bindRunInfoEvents() {
    var copyBtn = $('llm-copy-api');
    if (copyBtn) copyBtn.addEventListener('click', function () {
      var el = $('llm-api-url');
      var t = el ? el.value : '';
      var ok = false;
      try {
        var ta = document.createElement('textarea');
        ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.focus(); ta.select();
        ok = document.execCommand('copy'); ta.remove();
      } catch (e) {}
      if (!ok && navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).catch(function () {});
      msg('已复制 API 地址：' + t);
    });
  }
  async function refreshServerStatus() {
    if (!S || !S.alive) return;
    var t0 = Date.now();
    while (Date.now() - t0 < 3000) {
      try {
        var r = await api().llmServerStatus();
        if (!S || !S.alive) return;
        if (r) {
          S.server = Object.assign({}, r);
          clearLogs();
          if (Array.isArray(r.logs)) r.logs.forEach(function (l) { appendLog(l); });
          break;
        }
      } catch (e) {}
      await new Promise(function (res) { setTimeout(res, 200); });
    }
    renderServerUI();
  }
  async function doStart() {
    if (!S || S.startBusy) return;
    syncCfgFromUI();
    var c = S.cfg;
    if (!c.modelPath) { msg('请先选择 GGUF 模型文件', true); return; }
    if (!S.engine || !S.engine.installed) { msg('请先下载 llama.cpp 引擎', true); return; }
    if (S.transferActive) { msg('当前有下载任务进行中，请等待完成', true); return; }
    S.startBusy = true;
    S.server = Object.assign({}, S.server || {}, {
      state: 'starting',
      port: parseInt(c.port, 10) || 8080,
      alias: c.alias || (c.modelName || baseName(c.modelPath)).replace(/\.gguf$/i, ''),
      modelPath: c.modelPath,
      error: ''
    });
    clearLogs();
    renderServerUI();
    var r = await api().llmStartServer({
      modelPath: c.modelPath, ctx: c.ctx, ngl: c.ngl, threads: c.threads, port: c.port, alias: c.alias, extra: c.extra
    });
    if (!S || !S.alive) return;
    S.startBusy = false;
    if (r && r.ok) {
      S.server = Object.assign({}, S.server, r, { state: 'running' });
      recordHistory(c, null);
      renderServerUI();
      msg('本地模型服务已启动');
    } else if (r && r.stopped) {
      S.server = Object.assign({}, S.server, { state: 'stopped', error: '' });
      renderServerUI();
    } else {
      var err = (r && r.error) || '启动失败';
      S.server = Object.assign({}, S.server, { state: 'error', error: err });
      renderServerUI();
      msg('启动失败：' + err, true);
    }
  }
  async function doStop() {
    if (!S) return;
    try { await api().llmStopServer(); } catch (e) {}
    if (!S || !S.alive) return;
    S.startBusy = false;
    S.server = Object.assign({}, S.server || {}, { state: 'stopped', error: '' });
    renderServerUI();
    msg('已停止模型服务');
  }
  async function doTestChat() {
    if (!S || S.testBusy) return;
    var st = S.server || {};
    if (st.state !== 'running') { msg('请先启动模型服务', true); return; }
    var inp = $('llm-test-input');
    var q = (inp && inp.value || '').trim();
    if (!q) { msg('请输入测试内容', true); return; }
    S.testBusy = true;
    renderServerUI();
    var replyEl = $('llm-test-reply');
    if (replyEl) { replyEl.textContent = '正在生成回复，请稍候…'; replyEl.className = 'llm-test-reply loading'; }
    var r = await api().llmTestChat({ port: st.port, alias: st.alias, prompt: q, maxTokens: 512 });
    if (!S || !S.alive) return;
    S.testBusy = false;
    if (replyEl) {
      if (r && r.ok) { replyEl.textContent = r.reply || '（空回复）'; replyEl.className = 'llm-test-reply'; }
      else { replyEl.textContent = '请求失败：' + ((r && r.error) || '未知错误'); replyEl.className = 'llm-test-reply err'; }
    }
    renderServerUI();
  }

  /* ============ 历史配置 ============ */
  function renderHistory() {
    if (!S) return;
    var wrap = $('llm-history-list');
    if (!wrap) return;
    var list = S.history || [];
    if (!list.length) {
      wrap.innerHTML = '<div class="llm-empty small"><i class="fa-regular fa-clock"></i> 保存模型与参数后，下次可以一键载入</div>';
      return;
    }
    var h = '';
    for (var i = 0; i < list.length; i++) {
      var hs = list[i] || {};
      var name = hs.name || (hs.modelName || baseName(hs.modelPath) || '配置');
      var cur = S.cfg.modelPath && cfgSig(hs) === cfgSig(S.cfg);
      var meta = [];
      if (hs.modelName) meta.push(String(hs.modelName).replace(/\.gguf$/i, ''));
      else if (hs.modelPath) meta.push(baseName(hs.modelPath).replace(/\.gguf$/i, ''));
      meta.push('ctx ' + (hs.ctx || 8192));
      meta.push('ngl ' + (hs.ngl == null ? 99 : hs.ngl));
      meta.push(':' + (hs.port || 8080));
      h += '<div class="llm-hist-item' + (cur ? ' current' : '') + '" data-idx="' + i + '">' +
        '<div class="llm-hist-main"><div class="llm-hist-name" title="' + esc(name) + '">' + esc(name) + '</div>' +
        '<div class="llm-hist-meta" title="' + esc(hs.modelPath || '') + '">' + esc(meta.join(' · ')) + (hs.savedAt ? ' · ' + fmtTime(hs.savedAt) : '') + '</div></div>' +
        '<div class="llm-hist-actions"><button type="button" class="llm-btn tiny primary" data-act="load">载入</button><button type="button" class="llm-btn tiny danger" data-act="del" title="删除配置"><i class="fa-solid fa-xmark"></i></button></div>' +
      '</div>';
    }
    wrap.innerHTML = h;
  }
  function applyHistory(idx) {
    if (!S) return;
    var list = S.history || [];
    var hs = list[idx];
    if (!hs) return;
    S.cfg = Object.assign(defaultCfg(), {
      modelPath: hs.modelPath || '', modelName: hs.modelName || (hs.modelPath ? baseName(hs.modelPath) : ''), modelSize: hs.modelSize || 0,
      ctx: hs.ctx || 8192, ngl: (hs.ngl == null ? 99 : hs.ngl), threads: hs.threads || 0, port: hs.port || 8080,
      alias: hs.alias || '', extra: hs.extra || '', variant: hs.variant || 'auto'
    });
    applyCfgToUI();
    saveCurrent();
    renderModelCurrent();
    renderLocalModels();
    renderEngine();
    renderHistory();
    renderServerUI();
    msg('已载入配置：' + (hs.name || '本地配置'));
  }
  async function removeHistory(idx) {
    if (!S) return;
    var list = (S.history || []).slice();
    var hs = list[idx];
    if (!hs) return;
    var ok = true;
    if (typeof window.showConfirm === 'function') ok = await window.showConfirm('删除历史配置', '确定删除配置「' + (hs.name || '本地配置') + '」吗？', '删除');
    if (!ok) return;
    list.splice(idx, 1);
    S.history = list;
    saveHistory(list);
    renderHistory();
    msg('已删除历史配置');
  }
  async function saveConfigManual() {
    if (!S) return;
    syncCfgFromUI();
    if (!S.cfg.modelPath) { msg('请先选择模型再保存配置', true); return; }
    var defName = (S.cfg.modelName || baseName(S.cfg.modelPath)).replace(/\.gguf$/i, '') + ' · ctx ' + S.cfg.ctx;
    var name = defName;
    if (typeof window.showPrompt === 'function') {
      var r = await window.showPrompt('保存配置', '为当前模型与参数配置起个名称，下次可快速载入', defName);
      if (r == null) return;
      if (String(r).trim()) name = String(r).trim();
    }
    recordHistory(S.cfg, name);
    msg('已保存配置：' + name);
  }

  /* ============ 配置同步 ============ */
  function syncCfgToUIInputs(includeAlias) {
    if (!S) return;
    var c = S.cfg;
    var vsel = $('llm-variant');
    if (vsel) vsel.value = (c.variant === 'cpu' || c.variant === 'vulkan') ? c.variant : 'auto';
    var ctxSel = $('llm-ctx');
    if (ctxSel) {
      var exists = false;
      for (var i = 0; i < ctxSel.options.length; i++) if (parseInt(ctxSel.options[i].value, 10) === parseInt(c.ctx, 10)) { exists = true; break; }
      if (!exists) {
        var opt = document.createElement('option');
        opt.value = String(c.ctx); opt.textContent = String(c.ctx);
        ctxSel.appendChild(opt);
      }
      ctxSel.value = String(c.ctx);
    }
    var ngl = $('llm-ngl'); if (ngl) ngl.value = c.ngl;
    var th = $('llm-threads'); if (th) th.value = c.threads;
    var pt = $('llm-port'); if (pt) pt.value = c.port;
    if (includeAlias !== false) {
      var al = $('llm-alias'); if (al) al.value = c.alias || '';
    }
    var ex = $('llm-extra'); if (ex) ex.value = c.extra || '';
  }
  function applyCfgToUI() {
    if (!S) return;
    syncCfgToUIInputs(true);
    renderModelCurrent();
    renderEngine();
    updateApiUrl();
  }
  function syncCfgFromUI() {
    if (!S) return S && S.cfg;
    var c = S.cfg;
    var vsel = $('llm-variant'); if (vsel) c.variant = (vsel.value === 'cpu' || vsel.value === 'vulkan') ? vsel.value : 'auto';
    var ctxSel = $('llm-ctx'); if (ctxSel) c.ctx = parseInt(ctxSel.value, 10) || 8192;
    var ngl = $('llm-ngl'); if (ngl) { var n = parseInt(ngl.value, 10); c.ngl = isNaN(n) ? 99 : Math.max(0, Math.min(999, n)); }
    var th = $('llm-threads'); if (th) { var t = parseInt(th.value, 10); c.threads = isNaN(t) ? 0 : Math.max(0, Math.min(128, t)); }
    var pt = $('llm-port'); if (pt) { var p = parseInt(pt.value, 10); c.port = (p >= 1 && p <= 65535) ? p : 8080; }
    var al = $('llm-alias'); if (al) c.alias = (al.value || '').trim();
    var ex = $('llm-extra'); if (ex) c.extra = (ex.value || '').trim();
    if (!c.modelName && c.modelPath) c.modelName = baseName(c.modelPath);
    saveCurrent();
    return c;
  }
  function updateButtons() {
    if (!S) return;
    renderEngine();
    var pb = $('llm-pick-model'); if (pb) pb.disabled = !!S.transferActive || !!S.engineBusy;
    var sb = $('llm-save-cfg'); if (sb) sb.disabled = !!S.transferActive;
    var rb = $('llm-params-reset'); if (rb) rb.disabled = !!S.transferActive;
    renderServerUI();
  }

  /* ============ 进度条 ============ */
  function showTransfer(phase, d) {
    var wrap = $('llm-transfer');
    if (!wrap) return;
    if (S && S.transferTimer) { clearTimeout(S.transferTimer); S.transferTimer = null; }
    if (phase === 'hide') { wrap.style.display = 'none'; return; }
    wrap.style.display = 'flex';
    wrap.className = 'llm-transfer' + (phase === 'error' ? ' error' : (phase === 'done' ? ' done' : ''));
    var text = $('llm-transfer-text'), bar = $('llm-transfer-bar'), fill = $('llm-transfer-fill'), pct = $('llm-transfer-pct'), cancel = $('llm-transfer-cancel');
    var label = d.kind === 'engine' ? 'llama.cpp 引擎' : 'GGUF 模型';
    if (text) text.textContent = (d.note || (label + (d.name ? ' · ' + d.name : '')));
    var total = d.total || 0, got = d.received || 0;
    if (d.phase === 'extract') {
      if (bar) bar.classList.add('indeterminate');
      if (fill) fill.style.width = '100%';
      if (pct) pct.textContent = '解压中';
    } else if (typeof d.percent === 'number') {
      if (bar) bar.classList.remove('indeterminate');
      if (fill) fill.style.width = Math.max(0, Math.min(100, d.percent)) + '%';
      if (pct) pct.textContent = d.percent + '%';
    } else if (!total) {
      if (bar) bar.classList.add('indeterminate');
      if (pct) pct.textContent = got ? fmtSize(got) : '连接中';
    } else {
      if (bar) bar.classList.remove('indeterminate');
      if (fill) fill.style.width = Math.max(0, Math.min(100, Math.round(got / total * 100))) + '%';
      if (pct) pct.textContent = fmtSize(got) + ' / ' + fmtSize(total);
    }
    if (cancel) cancel.style.display = (phase === 'active') ? '' : 'none';
  }
  function onProgress(d) {
    if (!S || !S.alive || !d) return;
    if (d.phase === 'download' || d.phase === 'extract') {
      S.transferActive = true;
      showTransfer('active', d);
      updateButtons();
      return;
    }
    if (d.phase === 'done') {
      S.transferActive = false;
      showTransfer('done', d);
      updateButtons();
      if (d.kind === 'engine') loadEngineStatus(false);
      if (d.kind === 'model') { loadLocalModels().then(function () { if (S && S.alive) renderSearchResults(); }); }
      if (S.transferTimer) clearTimeout(S.transferTimer);
      S.transferTimer = setTimeout(function () { if (S && S.alive) showTransfer('hide'); }, 2600);
      return;
    }
    if (d.phase === 'error' || d.phase === 'cancelled') {
      S.transferActive = false;
      showTransfer(d.phase === 'error' ? 'error' : 'done', d);
      updateButtons();
      if (S.transferTimer) clearTimeout(S.transferTimer);
      S.transferTimer = setTimeout(function () { if (S && S.alive) showTransfer('hide'); }, d.phase === 'error' ? 6500 : 2200);
      if (d.note) msg(d.note, d.phase === 'error');
      renderEngine();
      renderSearchResults();
    }
  }

  /* ============ 模板 ============ */
  function tpl() {
    var chips = ['Qwen2.5 7B Instruct', 'Qwen2.5 Coder 7B', 'DeepSeek R1 Distill Qwen 7B', 'Llama 3.1 8B Instruct', 'Qwen3 8B', 'Gemma 2 9B'];
    var chipHtml = chips.map(function (q) { return '<button type="button" class="llm-chip" data-q="' + esc(q) + '">' + esc(q) + '</button>'; }).join('');
    return '<div class="widget-view open llm-view" data-mq-skip>' +
      '<div class="widget-view-head">' +
        '<span class="back" id="llm-back" title="返回工具"><i class="fa-solid fa-arrow-left"></i></span>' +
        '<span class="title"><i class="fa-solid fa-brain"></i> 本地语言大模型</span>' +
        '<span class="llm-pill" id="llm-engine-pill">引擎检测中…</span>' +
        '<span class="llm-pill" id="llm-srv-pill">未运行</span>' +
      '</div>' +
      '<div class="llm-body">' +
        '<div class="llm-grid">' +
          '<div class="llm-col-main">' +
            '<section class="llm-card">' +
              '<div class="llm-card-head"><div class="llm-card-title"><i class="fa-solid fa-microchip"></i> llama.cpp 引擎</div><span class="llm-card-sub" id="llm-engine-meta">检测中…</span></div>' +
              '<div class="llm-engine-row">' +
                '<div class="llm-engine-info"><div class="llm-mono llm-ellipsis" id="llm-engine-path">—</div><div class="llm-hint" id="llm-gpu-hint">正在检测显卡…</div></div>' +
                '<div class="llm-engine-actions">' +
                  '<select class="llm-select" id="llm-variant" title="引擎运行版本"><option value="auto">自动检测</option><option value="vulkan">Vulkan (GPU)</option><option value="cpu">CPU</option></select>' +
                  '<button type="button" class="llm-btn primary" id="llm-engine-install"><i class="fa-solid fa-download"></i> 下载引擎</button>' +
                  '<button type="button" class="llm-btn" id="llm-open-base" title="打开 llama.cpp 数据目录"><i class="fa-regular fa-folder-open"></i></button>' +
                '</div>' +
              '</div>' +
            '</section>' +
            '<section class="llm-card">' +
              '<div class="llm-card-head"><div class="llm-card-title"><i class="fa-solid fa-cube"></i> GGUF 模型</div><span class="llm-card-sub" id="llm-model-sub">未选择模型</span></div>' +
              '<div class="llm-model-current">' +
                '<div class="llm-current-info"><div class="llm-current-name" id="llm-model-name">未选择模型</div><div class="llm-current-path llm-mono llm-ellipsis" id="llm-model-path">选择本地 GGUF 文件，或从在线模型库下载</div></div>' +
                '<button type="button" class="llm-btn primary" id="llm-pick-model"><i class="fa-regular fa-folder-open"></i> 选择 GGUF</button>' +
              '</div>' +
              '<div class="llm-tabs" id="llm-model-tabs">' +
                '<button type="button" class="llm-tab active" data-tab="local">本地模型</button>' +
                '<button type="button" class="llm-tab" data-tab="online">在线模型库</button>' +
              '</div>' +
              '<div class="llm-tab-body" id="llm-tab-local">' +
                '<div class="llm-local-head"><span class="llm-mono llm-ellipsis" id="llm-local-dir" title=""></span><span class="llm-head-actions"><button type="button" class="llm-mini" id="llm-models-refresh"><i class="fa-solid fa-rotate"></i> 刷新</button><button type="button" class="llm-mini" id="llm-open-models"><i class="fa-regular fa-folder-open"></i> 打开目录</button></span></div>' +
                '<div class="llm-local-list" id="llm-local-list"><div class="llm-empty small"><i class="fa-solid fa-spinner fa-spin"></i> 正在读取本地模型…</div></div>' +
              '</div>' +
              '<div class="llm-tab-body" id="llm-tab-online" style="display:none">' +
                '<div class="llm-search-row">' +
                  '<select class="llm-select" id="llm-source" title="模型来源"><option value="hf-mirror">HF-Mirror（国内）</option><option value="huggingface">Hugging Face</option></select>' +
                  '<input class="llm-input" id="llm-search-q" type="text" placeholder="搜索 GGUF 模型，如 Qwen2.5 7B Instruct" autocomplete="off" spellcheck="false">' +
                  '<button type="button" class="llm-btn primary" id="llm-search-btn"><i class="fa-solid fa-magnifying-glass"></i> 搜索</button>' +
                '</div>' +
                '<div class="llm-quick-chips" id="llm-quick-chips">' + chipHtml + '</div>' +
                '<div class="llm-direct-row">' +
                  '<input class="llm-input" id="llm-direct-url" type="text" placeholder="或粘贴 GGUF 直链 / 输入 作者/模型名（如 Qwen/Qwen2.5-7B-Instruct-GGUF）" autocomplete="off" spellcheck="false">' +
                  '<button type="button" class="llm-btn" id="llm-direct-dl"><i class="fa-solid fa-link"></i> 获取</button>' +
                '</div>' +
                '<div class="llm-search-results" id="llm-search-results"></div>' +
              '</div>' +
            '</section>' +
            '<section class="llm-card">' +
              '<div class="llm-card-head"><div class="llm-card-title"><i class="fa-solid fa-sliders"></i> 启动参数</div><span class="llm-card-sub">仅监听 127.0.0.1，仅本机可访问</span></div>' +
              '<div class="llm-params-grid">' +
                '<label class="llm-field"><span>上下文长度 (-c)</span><select class="llm-select" id="llm-ctx" data-cfg="ctx"><option value="2048">2048</option><option value="4096">4096</option><option value="8192">8192</option><option value="16384">16384</option><option value="32768">32768</option><option value="65536">65536</option></select></label>' +
                '<label class="llm-field"><span>GPU 层数 (-ngl)</span><input class="llm-input" id="llm-ngl" data-cfg="ngl" type="number" min="0" max="999" step="1" value="99"><em>0 = 纯 CPU，99 = 尽量全部放 GPU</em></label>' +
                '<label class="llm-field"><span>CPU 线程数 (-t)</span><input class="llm-input" id="llm-threads" data-cfg="threads" type="number" min="0" max="128" step="1" value="0"><em>0 = 自动</em></label>' +
                '<label class="llm-field"><span>端口</span><input class="llm-input" id="llm-port" data-cfg="port" type="number" min="1" max="65535" step="1" value="8080"></label>' +
                '<label class="llm-field"><span>模型别名 (--alias)</span><input class="llm-input" id="llm-alias" data-cfg="alias" type="text" placeholder="默认使用模型文件名" autocomplete="off" spellcheck="false"></label>' +
                '<label class="llm-field"><span>额外参数</span><input class="llm-input" id="llm-extra" data-cfg="extra" type="text" placeholder="如 --jinja --flash-attn on" autocomplete="off" spellcheck="false"></label>' +
              '</div>' +
              '<div class="llm-params-actions">' +
                '<button type="button" class="llm-btn" id="llm-params-reset"><i class="fa-solid fa-rotate-left"></i> 恢复默认参数</button>' +
                '<button type="button" class="llm-btn primary" id="llm-save-cfg"><i class="fa-solid fa-bookmark"></i> 保存当前配置</button>' +
              '</div>' +
            '</section>' +
          '</div>' +
          '<div class="llm-col-side">' +
            '<section class="llm-card llm-run-card">' +
              '<div class="llm-card-head"><div class="llm-card-title"><i class="fa-solid fa-play"></i> 服务控制</div><span class="llm-card-sub" id="llm-run-status">尚未启动本地模型服务</span></div>' +
              '<div class="llm-run-actions">' +
                '<button type="button" class="llm-btn primary llm-btn-lg" id="llm-start-btn"><i class="fa-solid fa-play"></i> 启动服务</button>' +
                '<button type="button" class="llm-btn llm-btn-lg" id="llm-stop-btn" disabled><i class="fa-solid fa-stop"></i> 停止服务</button>' +
              '</div>' +
              '<div class="llm-run-info" id="llm-run-info"></div>' +
              '<div class="llm-test-box">' +
                '<div class="llm-test-title"><i class="fa-solid fa-comment-dots"></i> 测试对话</div>' +
                '<div class="llm-test-row"><input class="llm-input" id="llm-test-input" type="text" placeholder="服务启动后输入一句话测试模型…" autocomplete="off"><button type="button" class="llm-btn primary" id="llm-test-btn" disabled><i class="fa-solid fa-paper-plane"></i> 发送</button></div>' +
                '<div class="llm-test-reply" id="llm-test-reply">模型回复会显示在这里</div>' +
              '</div>' +
              '<div class="llm-log-head"><span><i class="fa-solid fa-terminal"></i> 服务日志</span><button type="button" class="llm-mini" id="llm-log-clear">清空</button></div>' +
              '<div class="llm-log" id="llm-log"></div>' +
            '</section>' +
            '<section class="llm-card">' +
              '<div class="llm-card-head"><div class="llm-card-title"><i class="fa-solid fa-clock-rotate-left"></i> 历史配置</div><span class="llm-card-sub">快速载入模型与参数</span></div>' +
              '<div class="llm-history-list" id="llm-history-list"></div>' +
            '</section>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="llm-msg" id="llm-msg"></div>' +
      '<div class="llm-transfer" id="llm-transfer" style="display:none">' +
        '<i class="fa-solid fa-cloud-arrow-down" id="llm-transfer-icon"></i>' +
        '<span class="llm-transfer-text" id="llm-transfer-text">下载中…</span>' +
        '<div class="llm-transfer-bar" id="llm-transfer-bar"><i id="llm-transfer-fill"></i></div>' +
        '<span class="llm-transfer-pct" id="llm-transfer-pct">0%</span>' +
        '<button type="button" class="llm-mini" id="llm-transfer-cancel">取消</button>' +
      '</div>' +
    '</div>';
  }

  /* ============ 绑定事件 ============ */
  function bind() {
    var back = $('llm-back');
    if (back) back.addEventListener('click', leave);
    var einstall = $('llm-engine-install');
    if (einstall) einstall.addEventListener('click', function () { startEngineInstall(false); });
    var vsel = $('llm-variant');
    if (vsel) vsel.addEventListener('change', function () {
      if (!S) return;
      S.cfg.variant = vsel.value || 'auto';
      saveCurrent();
      msg('引擎版本已设为：' + (S.cfg.variant === 'auto' ? '自动检测' : S.cfg.variant === 'vulkan' ? 'Vulkan' : 'CPU') + '（下载/重新下载时生效）');
    });
    var obase = $('llm-open-base');
    if (obase) obase.addEventListener('click', function () { api().llmOpenFolder({ which: 'base' }); });
    var pick = $('llm-pick-model');
    if (pick) pick.addEventListener('click', pickModel);
    var mrefresh = $('llm-models-refresh');
    if (mrefresh) mrefresh.addEventListener('click', function () { loadLocalModels(); });
    var omodels = $('llm-open-models');
    if (omodels) omodels.addEventListener('click', function () { api().llmOpenFolder({ which: 'models' }); });

    // 模型标签页
    var tabs = document.querySelectorAll('#llm-model-tabs .llm-tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () {
        if (!S) return;
        var name = this.getAttribute('data-tab');
        S.modelTab = name;
        var all = document.querySelectorAll('#llm-model-tabs .llm-tab');
        for (var j = 0; j < all.length; j++) all[j].classList.toggle('active', all[j] === this);
        var localEl = $('llm-tab-local'), onlineEl = $('llm-tab-online');
        if (localEl) localEl.style.display = name === 'local' ? '' : 'none';
        if (onlineEl) onlineEl.style.display = name === 'online' ? '' : 'none';
      });
    }
    // 本地模型列表点击
    var llist = $('llm-local-list');
    if (llist) llist.addEventListener('click', function (e) {
      if (!S) return;
      var row = e.target.closest ? e.target.closest('.llm-model-row') : null;
      if (!row) return;
      var idx = parseInt(row.getAttribute('data-idx'), 10);
      var f = (S.localModels || [])[idx];
      if (!f) return;
      var actBtn = e.target.closest ? e.target.closest('[data-act]') : null;
      if (actBtn && actBtn.getAttribute('data-act') === 'del') { deleteLocalModel(idx); return; }
      selectModelPath(f.path, f.name, f.size);
      msg('已选择模型：' + f.name);
    });
    // 在线搜索
    var sbtn = $('llm-search-btn');
    if (sbtn) sbtn.addEventListener('click', doSearch);
    var sq = $('llm-search-q');
    if (sq) sq.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } });
    var src = $('llm-source');
    if (src) src.addEventListener('change', function () { if (S) { S.searchSource = src.value || 'hf-mirror'; } });
    var chips = $('llm-quick-chips');
    if (chips) chips.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.llm-chip') : null;
      if (!b) return;
      var q = b.getAttribute('data-q') || '';
      var inp = $('llm-search-q');
      if (inp) inp.value = q;
      doSearch();
    });
    var dbtn = $('llm-direct-dl');
    if (dbtn) dbtn.addEventListener('click', downloadDirect);
    var dinp = $('llm-direct-url');
    if (dinp) dinp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); downloadDirect(); } });

    var results = $('llm-search-results');
    if (results) results.addEventListener('click', function (e) {
      if (!S) return;
      var dlBtn = e.target.closest ? e.target.closest('[data-act="dl"]') : null;
      if (dlBtn) {
        var repo = dlBtn.getAttribute('data-repo');
        var idx = parseInt(dlBtn.getAttribute('data-idx'), 10);
        downloadRepoFile(repo, idx);
        return;
      }
      var toggleBtn = e.target.closest ? e.target.closest('[data-act="toggle"]') : null;
      if (toggleBtn) {
        var rEl = toggleBtn.closest('.llm-repo');
        if (rEl) toggleRepo(rEl.getAttribute('data-repo'));
        return;
      }
      var head = e.target.closest ? e.target.closest('.llm-repo-head') : null;
      if (head) {
        var rEl2 = head.closest('.llm-repo');
        if (rEl2) toggleRepo(rEl2.getAttribute('data-repo'));
      }
    });

    // 参数输入
    var cfgEls = document.querySelectorAll('.llm-view [data-cfg]');
    for (var c = 0; c < cfgEls.length; c++) {
      cfgEls[c].addEventListener('change', function () {
        if (!S) return;
        syncCfgFromUI();
        updateApiUrl();
        renderHistory();
      });
      if (cfgEls[c].getAttribute('data-cfg') === 'port') {
        cfgEls[c].addEventListener('input', function () {
          if (!S) return;
          var p = parseInt(this.value, 10);
          if (p >= 1 && p <= 65535) { S.cfg.port = p; saveCurrent(); updateApiUrl(); }
        });
      }
    }
    var resetBtn = $('llm-params-reset');
    if (resetBtn) resetBtn.addEventListener('click', function () {
      if (!S) return;
      var keepPath = S.cfg.modelPath, keepName = S.cfg.modelName, keepSize = S.cfg.modelSize, keepVariant = S.cfg.variant;
      S.cfg = defaultCfg();
      S.cfg.modelPath = keepPath; S.cfg.modelName = keepName; S.cfg.modelSize = keepSize; S.cfg.variant = keepVariant;
      S.cfg.alias = keepName ? keepName.replace(/\.gguf$/i, '') : '';
      applyCfgToUI();
      saveCurrent();
      renderHistory();
      msg('已恢复默认启动参数');
    });
    var saveBtn = $('llm-save-cfg');
    if (saveBtn) saveBtn.addEventListener('click', saveConfigManual);

    // 运行控制
    var startBtn = $('llm-start-btn');
    if (startBtn) startBtn.addEventListener('click', doStart);
    var stopBtn = $('llm-stop-btn');
    if (stopBtn) stopBtn.addEventListener('click', doStop);
    var testBtn = $('llm-test-btn');
    if (testBtn) testBtn.addEventListener('click', doTestChat);
    var testInp = $('llm-test-input');
    if (testInp) testInp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); doTestChat(); } });
    var logClear = $('llm-log-clear');
    if (logClear) logClear.addEventListener('click', function () { clearLogs(); });

    // 历史配置
    var hist = $('llm-history-list');
    if (hist) hist.addEventListener('click', function (e) {
      if (!S) return;
      var item = e.target.closest ? e.target.closest('.llm-hist-item') : null;
      if (!item) return;
      var idx = parseInt(item.getAttribute('data-idx'), 10);
      var actBtn = e.target.closest ? e.target.closest('[data-act]') : null;
      if (actBtn && actBtn.getAttribute('data-act') === 'del') { removeHistory(idx); return; }
      applyHistory(idx);
    });

    var cancel = $('llm-transfer-cancel');
    if (cancel) cancel.addEventListener('click', function () { api().llmCancelDownload(); msg('正在取消下载…'); });
  }

  /* ============ 生命周期 ============ */
  function cleanup() {
    if (S && S.transferTimer) { try { clearTimeout(S.transferTimer); } catch (e) {} }
    S = null;
  }
  function leave() {
    if (window.playSoundFx) { try { window.playSoundFx('dialogOut'); } catch (e) {} }
    cleanup();
    if (window.__widgetsBuildGrid) window.__widgetsBuildGrid();
  }
  async function initPage() {
    if (!S || !S.alive) return;
    renderModelCurrent();
    renderHistory();
    renderSearchResults();
    renderServerUI();
    var a = api();
    if (!a.llmEngineStatus) { msg('当前版本不支持本地大模型功能', true); return; }
    var ds = null;
    try { ds = await a.llmDownloadStatus(); } catch (e) {}
    if (!S || !S.alive) return;
    if (ds && ds.active) {
      S.transferActive = true;
      showTransfer('active', { kind: ds.kind, name: ds.name || '', note: (ds.kind === 'engine' ? 'llama.cpp 引擎' : 'GGUF 模型') + ' 正在下载…', percent: null, total: 0 });
      updateButtons();
    }
    await loadEngineStatus(!(ds && ds.active));
    if (!S || !S.alive) return;
    await loadLocalModels();
    if (!S || !S.alive) return;
    await refreshServerStatus();
    if (!S || !S.alive) return;
    if (S.server && S.server.state === 'running') {
      // 如果服务在后台运行，确保界面配置同步为当前运行端口
      if (S.server.port) { S.cfg.port = S.server.port; syncCfgToUIInputs(true); renderServerUI(); }
    }
    updateButtons();
  }
  function open() {
    if (window.playSoundFx) { try { window.playSoundFx('dialogIn'); } catch (e) {} }
    cleanup();
    ensureListeners();
    var page = $('page-widgets');
    if (!page) return;
    S = {
      alive: true,
      engine: {},
      engineBusy: false,
      autoEngineTried: false,
      server: {},
      startBusy: false,
      testBusy: false,
      cfg: loadCfg(),
      history: loadHistory(),
      localModels: [],
      searchResults: [],
      searchBusy: false,
      searchError: '',
      searchSource: 'hf-mirror',
      expandedRepo: '',
      repoFiles: {},
      transferActive: false,
      transferTimer: null,
      logs: [],
      modelTab: 'local'
    };
    page.innerHTML = tpl();
    bind();
    applyCfgToUI();
    renderLocalModels();
    initPage();
  }

  window.openLocalLlm = open;
})();
