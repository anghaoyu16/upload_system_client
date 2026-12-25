// 作业上传系统 小工具 - 格式转化（纯 Chromium + Node 能力）
(function () {
  'use strict';
  function el(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function notify(title, msg, type) {
    try { if (typeof window.showToast === 'function') window.showToast(title, msg, type || 'info', 3200, false); } catch (e) {}
  }
  function fmtSize(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
    if (n < 1073741824) return (n / 1048576).toFixed(n < 10485760 ? 1 : 2) + ' MB';
    return (n / 1073741824).toFixed(2) + ' GB';
  }
  function getExt(name) {
    var s = String(name || '');
    var i = s.lastIndexOf('.');
    return i >= 0 ? s.slice(i + 1).toLowerCase() : '';
  }
  function baseName(name) {
    var s = String(name || '');
    var i = s.lastIndexOf('.');
    return i > 0 ? s.slice(0, i) : s;
  }
  function base64ToBytes(b64) {
    var bin = atob(String(b64 || ''));
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }
  function fmtDuration(sec) {
    sec = Number(sec) || 0;
    var m = Math.floor(sec / 60);
    var s = Math.floor(sec % 60);
    var t = String(Math.floor((sec % 1) * 10));
    return m + ':' + String(s).padStart(2, '0') + '.' + t;
  }

  var IMAGE_SRC = { png: 1, jpg: 1, jpeg: 1, webp: 1, bmp: 1, gif: 1, ico: 1, svg: 1, avif: 1 };
  var AUDIO_SRC = { mp3: 1, wav: 1, ogg: 1, oga: 1, opus: 1, flac: 1, m4a: 1, aac: 1, weba: 1 };
  var TEXT_SRC = {
    txt: 1, text: 1, csv: 1, tsv: 1, json: 1, xml: 1, md: 1, html: 1, htm: 1, log: 1,
    ini: 1, cfg: 1, conf: 1, yml: 1, yaml: 1, js: 1, css: 1, py: 1, c: 1, h: 1, cpp: 1,
    java: 1, bat: 1, cmd: 1, ps1: 1, sh: 1, srt: 1, ass: 1
  };
  var DOC_SRC = { doc: 1, docx: 1, rtf: 1 };
  var PDF_SRC = { pdf: 1 };
  var SHEET_SRC = { csv: 1, tsv: 1, xlsx: 1, xls: 1 };
  var IMAGE_TARGETS = [
    { key: 'png', ext: '.png', name: 'png', desc: '无损 · 支持透明', icon: 'fa-image' },
    { key: 'jpg', ext: '.jpg', name: 'jpg', desc: '通用 · 体积小', icon: 'fa-file-image' },
    { key: 'webp', ext: '.webp', name: 'webp', desc: '高压缩 · 支持透明', icon: 'fa-images' },
    { key: 'bmp', ext: '.bmp', name: 'bmp', desc: '无压缩 · 位图', icon: 'fa-file-image' }
  ];
  var AUDIO_TARGETS = [
    { key: 'wav', ext: '.wav', name: 'wav', desc: '16-bit PCM · 无损', icon: 'fa-volume-high' }
  ];
  var TEXT_TARGETS = [
    { key: 'utf-8', name: 'utf-8', desc: '通用编码 · 推荐', icon: 'fa-font' },
    { key: 'gbk', name: 'gbk', desc: '中文 Windows 常用', icon: 'fa-language' },
    { key: 'utf-16le', name: 'utf-16le', desc: 'Unicode · 带 BOM', icon: 'fa-code' }
  ];
  var TXT_DOC_TARGETS = [
    { key: 'docx', name: 'docx', desc: 'Word 文档 · 纯 JS', icon: 'fa-file-word' },
    { key: 'doc', name: 'doc', desc: '旧版 Word', icon: 'fa-file-word', needWord: true },
    { key: 'pdf', name: 'pdf', desc: '版式保真', icon: 'fa-file-pdf', needWord: true }
  ];
  var DOC_TARGETS = {
    docx: [
      { key: 'pdf', name: 'pdf', desc: '版式保真导出', icon: 'fa-file-pdf', needWord: true },
      { key: 'doc', name: 'doc', desc: '旧版 Word 格式', icon: 'fa-file-word', needWord: true },
      { key: 'txt', name: 'txt', desc: '纯文本 · 纯 JS', icon: 'fa-file-lines' }
    ],
    doc: [
      { key: 'docx', name: 'docx', desc: '新版 Word 格式', icon: 'fa-file-word', needWord: true },
      { key: 'pdf', name: 'pdf', desc: '版式保真导出', icon: 'fa-file-pdf', needWord: true },
      { key: 'txt', name: 'txt', desc: '纯文本', icon: 'fa-file-lines', needWord: true }
    ],
    rtf: [
      { key: 'docx', name: 'docx', desc: '新版 Word 格式', icon: 'fa-file-word', needWord: true },
      { key: 'pdf', name: 'pdf', desc: '版式保真导出', icon: 'fa-file-pdf', needWord: true },
      { key: 'txt', name: 'txt', desc: '纯文本', icon: 'fa-file-lines', needWord: true }
    ]
  };
  var PDF_TARGETS = [
    { key: 'docx', name: 'docx', desc: 'Word 保真 / 纯文本兜底', icon: 'fa-file-word' },
    { key: 'doc', name: 'doc', desc: '旧版 Word · 需 Word', icon: 'fa-file-word', needWord: true },
    { key: 'txt', name: 'txt', desc: '提取文字 · 纯 JS', icon: 'fa-file-lines' }
  ];
  var SHEET_TARGETS = [
    { key: 'xlsx', name: 'xlsx', desc: 'Excel 工作簿 · 纯 JS', icon: 'fa-file-excel' },
    { key: 'xls', name: 'xls', desc: '旧版 Excel 97-2003', icon: 'fa-file-excel' },
    { key: 'csv', name: 'csv', desc: '逗号分隔 · UTF-8 BOM', icon: 'fa-file-csv' },
    { key: 'tsv', name: 'tsv', desc: '制表符分隔', icon: 'fa-table' }
  ];
  var PACK_TARGETS = [
    { key: 'zip', name: 'zip', desc: '通用 · 兼容性最好', icon: 'fa-file-zipper' },
    { key: '7z', name: '7z', desc: '高压缩比 · 支持加密', icon: 'fa-file-zipper' },
    { key: 'tar', name: 'tar', desc: '归档 · 不压缩', icon: 'fa-box-archive' },
    { key: 'tar.gz', name: 'tar.gz', desc: 'gzip 压缩归档', icon: 'fa-file-archive' },
    { key: 'tar.xz', name: 'tar.xz', desc: 'xz 高压缩归档', icon: 'fa-file-archive' },
    { key: 'tar.bz2', name: 'tar.bz2', desc: 'bzip2 压缩归档', icon: 'fa-file-archive' },
    { key: 'tar.zst', name: 'tar.zst', desc: 'zstd 高压缩归档', icon: 'fa-file-archive' },
    { key: 'gz', name: 'gz', desc: 'gzip 单文件压缩', icon: 'fa-file-zipper' },
    { key: 'bz2', name: 'bz2', desc: 'bzip2 单文件压缩', icon: 'fa-file-zipper' },
    { key: 'xz', name: 'xz', desc: 'xz 单文件压缩', icon: 'fa-file-zipper' },
    { key: 'zst', name: 'zst', desc: 'zstd 单文件压缩', icon: 'fa-file-zipper' }
  ];
  var STREAM_KEYS = { gz: 1, bz2: 1, xz: 1, zst: 1 };
  var TEXT_SUFFIX = { 'utf-8': 'utf8', 'gbk': 'gbk', 'utf-16le': 'utf16' };
  var CAT_LABEL = { image: '图片', audio: '音频', text: '文本', doc: '文档', pdf: 'PDF', sheet: '表格', archive: '压缩包', multi: '打包列表', other: '不支持' };
  var CAT_ICON = { image: 'fa-image', audio: 'fa-music', text: 'fa-file-lines', doc: 'fa-file-word', pdf: 'fa-file-pdf', sheet: 'fa-file-excel', archive: 'fa-file-zipper', multi: 'fa-file-zipper', other: 'fa-file' };

  function archiveKindFromName(name) {
    var low = String(name || '').toLowerCase();
    if (low.endsWith('.tar.gz') || low.endsWith('.tgz')) return 'tar.gz';
    if (low.endsWith('.tar.xz') || low.endsWith('.txz')) return 'tar.xz';
    if (low.endsWith('.tar.bz2') || low.endsWith('.tbz2') || low.endsWith('.tbz')) return 'tar.bz2';
    if (low.endsWith('.tar.zst') || low.endsWith('.tzst')) return 'tar.zst';
    if (low.endsWith('.tar')) return 'tar';
    var di = low.lastIndexOf('.');
    var ext = di >= 0 ? low.slice(di + 1) : '';
    if (ext === '001') return 'split';
    if (ext === 'zip' || ['jar', 'war', 'apk', 'xpi', 'ipa', 'odt', 'ods', 'epub', 'appx', 'ear', 'aar'].indexOf(ext) >= 0) return 'zip';
    if (ext === '7z') return '7z';
    if (ext === 'rar') return 'rar';
    if (ext === 'gz' || ext === 'gzip') return 'gz';
    if (ext === 'bz2' || ext === 'bzip2') return 'bz2';
    if (ext === 'xz') return 'xz';
    if (ext === 'zst' || ext === 'zstd') return 'zst';
    if (ext === 'lzma') return 'lzma';
    if (ext === 'lzma86') return 'lzma86';
    if (ext === 'cab') return 'cab';
    if (ext === 'zipx') return 'zipx';
    return '';
  }
  function archiveExtLabel(name) {
    var low = String(name || '').toLowerCase();
    var pairs = ['.tar.gz', '.tar.xz', '.tar.bz2', '.tar.zst'];
    for (var i = 0; i < pairs.length; i++) if (low.endsWith(pairs[i])) return pairs[i].slice(1);
    var di = low.lastIndexOf('.');
    return di >= 0 ? low.slice(di + 1) : '';
  }
  function isPackKey(key) {
    for (var i = 0; i < PACK_TARGETS.length; i++) if (PACK_TARGETS[i].key === key) return true;
    return false;
  }
  function findPackTarget(key) {
    for (var i = 0; i < PACK_TARGETS.length; i++) if (PACK_TARGETS[i].key === key) return PACK_TARGETS[i];
    return null;
  }
  function fileIconByName(name) {
    var low = String(name || '').toLowerCase();
    var ext = getExt(low);
    if (archiveKindFromName(low)) return 'fa-file-zipper';
    if (DOC_SRC[ext]) return 'fa-file-word';
    if (PDF_SRC[ext]) return 'fa-file-pdf';
    if (SHEET_SRC[ext]) return 'fa-file-excel';
    if (IMAGE_SRC[ext]) return 'fa-image';
    if (AUDIO_SRC[ext]) return 'fa-music';
    if (TEXT_SRC[ext]) return 'fa-file-lines';
    return 'fa-file';
  }

  var directMode = true;
  try { directMode = localStorage.getItem('formatConvert.direct') !== '0'; } catch (e) {}

  var state = {
    mode: 'single', files: [],
    file: null, path: '', name: '', size: 0, ext: '', category: '',
    previewUrl: '', meta: {}, encoding: '', bom: false, textContent: '',
    selectedTarget: '', busy: false, error: '', loading: false,
    outDirMode: 'source', customDir: '', lastResult: null,
    imageQuality: 85, imageBg: '#ffffff', audioRate: 44100,
    officeWord: true, previewLoading: false, preview: null,
    displayExt: '', extractPassword: '', packPassword: ''
  };

  function resetState() {
    var aud = el('fc-audio-preview');
    if (aud) { try { aud.pause(); } catch (e) {} }
    if (state.previewUrl) { try { URL.revokeObjectURL(state.previewUrl); } catch (e) {} }
    state.mode = 'single'; state.files = [];
    state.file = null; state.path = ''; state.name = ''; state.size = 0; state.ext = ''; state.category = '';
    state.previewUrl = ''; state.meta = {}; state.encoding = ''; state.bom = false; state.textContent = '';
    state.selectedTarget = ''; state.busy = false; state.error = ''; state.loading = false; state.lastResult = null;
    state.previewLoading = false; state.preview = null;
    state.displayExt = ''; state.extractPassword = ''; state.packPassword = '';
  }

  function getSourcePath(file) {
    try {
      if (window.electronAPI && window.electronAPI.getFilePath) {
        var p = window.electronAPI.getFilePath(file);
        if (p) return p;
      }
    } catch (e) {}
    return (file && file.path) || '';
  }

  function currentKey() {
    if (state.mode === 'multi') return '';
    if (state.category === 'image') return state.ext === 'jpeg' ? 'jpg' : state.ext;
    if (state.category === 'audio') return state.ext;
    if (state.category === 'text') return state.encoding || '';
    if (state.category === 'doc') return state.ext === 'rtf' ? 'rtf' : (state.ext === 'docx' ? 'docx' : 'doc');
    if (state.category === 'pdf') return 'pdf';
    if (state.category === 'sheet') return state.ext;
    if (state.category === 'archive') return state.ext;
    return '';
  }
  function targetList() {
    if (state.mode === 'multi' || state.category === 'archive') return [];
    if (state.category === 'image') return IMAGE_TARGETS;
    if (state.category === 'audio') return AUDIO_TARGETS;
    if (state.category === 'text') return TEXT_TARGETS.concat(TXT_DOC_TARGETS);
    if (state.category === 'doc') return DOC_TARGETS[state.ext] || DOC_TARGETS.doc;
    if (state.category === 'pdf') return PDF_TARGETS;
    if (state.category === 'sheet') return SHEET_TARGETS;
    return [];
  }
  function findTarget(key) {
    var arr = targetList();
    for (var i = 0; i < arr.length; i++) if (arr[i].key === key) return arr[i];
    return null;
  }
  function findAnyTarget(key) {
    return findTarget(key) || findPackTarget(key);
  }
  function packTargetsForState() {
    if (state.category === 'archive') return PACK_TARGETS.filter(function (t) { return !STREAM_KEYS[t.key]; });
    if (state.mode === 'multi' && state.files.length !== 1) return PACK_TARGETS.filter(function (t) { return !STREAM_KEYS[t.key]; });
    return PACK_TARGETS;
  }
  function buildPasswordPanelHTML() {
    var html = '<div class="fc-panel fc-pass-panel">' +
      '<div class="fc-panel-title">压缩包密码</div>';
    if (state.mode !== 'multi' && state.category === 'archive') {
      html += '<div class="fc-cfg-row"><label>解压密码（打开加密的源压缩包）</label><input type="password" id="fc-extract-pass" class="fc-pass-input" value="' + esc(state.extractPassword || '') + '" placeholder="无密码留空" autocomplete="off"></div>';
    }
    html += '<div class="fc-cfg-row"><label>压缩密码（加密输出的 zip / 7z）</label><input type="password" id="fc-pack-pass" class="fc-pass-input" value="' + esc(state.packPassword || '') + '" placeholder="不加密留空" autocomplete="off"></div>' +
      '<div class="fc-cfg-hint">解压密码用于打开加密源压缩包；压缩密码用于加密输出结果（仅 zip / 7z 支持，其他格式不支持加密）。</div>' +
      '</div>';
    return html;
  }

  /* ============ 文本解码/编码 ============ */
  function decodeTextBytes(bytes) {
    if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
      return { text: new TextDecoder('utf-8').decode(bytes.subarray(3)), encoding: 'utf-8', bom: true };
    }
    if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
      return { text: new TextDecoder('utf-16le').decode(bytes.subarray(2)), encoding: 'utf-16le', bom: true };
    }
    if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
      return { text: new TextDecoder('utf-16be').decode(bytes.subarray(2)), encoding: 'utf-16be', bom: true };
    }
    try {
      return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8', bom: false };
    } catch (e) {}
    try {
      return { text: new TextDecoder('gbk').decode(bytes), encoding: 'gbk', bom: false };
    } catch (e2) {
      return { text: new TextDecoder('utf-8').decode(bytes), encoding: 'utf-8', bom: false };
    }
  }

  /* ============ 图片处理 ============ */
  function loadImage(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('图片解码失败，文件可能已损坏或格式不受支持')); };
      img.src = url;
    });
  }
  function encodeBmpBlob(imageData) {
    var w = imageData.width, h = imageData.height, data = imageData.data;
    var rowSize = (w * 3 + 3) & ~3;
    var pixelSize = rowSize * h;
    var buf = new Uint8Array(54 + pixelSize);
    var dv = new DataView(buf.buffer);
    buf[0] = 0x42; buf[1] = 0x4D;
    dv.setUint32(2, 54 + pixelSize, true);
    dv.setUint32(10, 54, true);
    dv.setUint32(14, 40, true);
    dv.setInt32(18, w, true);
    dv.setInt32(22, h, true);
    dv.setUint16(26, 1, true);
    dv.setUint16(28, 24, true);
    dv.setUint32(34, pixelSize, true);
    var off = 54;
    for (var y = h - 1; y >= 0; y--) {
      var pos = off;
      for (var x = 0; x < w; x++) {
        var i = (y * w + x) * 4;
        buf[pos] = data[i + 2]; buf[pos + 1] = data[i + 1]; buf[pos + 2] = data[i];
        pos += 3;
      }
      off += rowSize;
    }
    return new Blob([buf], { type: 'image/bmp' });
  }

  /* ============ 音频处理 ============ */
  function encodeWavBlob(buffer) {
    var chans = Math.min(2, Math.max(1, buffer.numberOfChannels));
    var len = buffer.length;
    var sr = buffer.sampleRate;
    var bytes = 44 + len * chans * 2;
    var ab = new ArrayBuffer(bytes);
    var view = new DataView(ab);
    function str(off, s) { for (var i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); }
    str(0, 'RIFF'); view.setUint32(4, bytes - 8, true); str(8, 'WAVE'); str(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, chans, true);
    view.setUint32(24, sr, true); view.setUint32(28, sr * chans * 2, true);
    view.setUint16(32, chans * 2, true); view.setUint16(34, 16, true); str(36, 'data');
    view.setUint32(40, bytes - 44, true);
    var data = [];
    for (var c = 0; c < chans; c++) data.push(buffer.getChannelData(c));
    var off = 44;
    for (var i = 0; i < len; i++) {
      for (var ch = 0; ch < chans; ch++) {
        var s = Math.max(-1, Math.min(1, data[ch][i]));
        view.setInt16(off, s < 0 ? s * 32768 : s * 32767, true);
        off += 2;
      }
    }
    return new Blob([ab], { type: 'audio/wav' });
  }

  /* ============ 前端内置转换（图片/音频/文本编码） ============ */
  async function convertImage(targetKey) {
    var img = state.meta._imgEl;
    if (!img) { img = await loadImage(state.previewUrl); state.meta._imgEl = img; }
    var w = img.naturalWidth || img.width || 0;
    var h = img.naturalHeight || img.height || 0;
    if (!w || !h) throw new Error('无法读取图片尺寸');
    if (w * h > 100000000) throw new Error('图片尺寸过大，暂不支持');
    var canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    var ctx = canvas.getContext('2d');
    var isJpg = targetKey === 'jpg';
    var isBmp = targetKey === 'bmp';
    if (isJpg || isBmp) {
      var bgEl = el('fc-bgcolor');
      ctx.fillStyle = (bgEl && bgEl.value) || state.imageBg || '#ffffff';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);
    var outName = baseName(state.name) + '.' + targetKey;
    if (isBmp) return { blob: encodeBmpBlob(ctx.getImageData(0, 0, w, h)), fileName: outName };
    var mime = targetKey === 'png' ? 'image/png' : (isJpg ? 'image/jpeg' : 'image/webp');
    var qEl = el('fc-quality');
    var quality = Math.max(0.3, Math.min(1, ((qEl ? Number(qEl.value) : state.imageQuality) || 85) / 100));
    var blob = await new Promise(function (resolve, reject) {
      canvas.toBlob(function (b) { if (b) resolve(b); else reject(new Error('图片编码失败')); }, mime, targetKey === 'png' ? undefined : quality);
    });
    return { blob: blob, fileName: outName };
  }

  async function convertAudio() {
    var rateEl = el('fc-audio-rate');
    var rate = Number(rateEl ? rateEl.value : state.audioRate) || 44100;
    if (rate !== 44100 && rate !== 48000) rate = 44100;
    var ab = await state.file.arrayBuffer();
    var octx = new OfflineAudioContext(1, 1, rate);
    var decoded;
    try {
      decoded = await octx.decodeAudioData(ab.slice(0));
    } catch (e) {
      throw new Error('无法解码该音频（Chromium 可能不支持此编码）');
    }
    return { blob: encodeWavBlob(decoded), fileName: baseName(state.name) + '.wav' };
  }

  async function convertText(targetKey) {
    var ta = el('fc-text-edit');
    var text = ta ? ta.value : state.textContent;
    if (!window.electronAPI || !window.electronAPI.convertEncodeText) throw new Error('当前环境不支持文本编码');
    var res = await window.electronAPI.convertEncodeText({ text: text, encoding: targetKey });
    if (!res || !res.ok) throw new Error((res && res.error) || '文本编码失败');
    var bytes = base64ToBytes(res.base64);
    var suffix = TEXT_SUFFIX[targetKey] || String(targetKey).replace(/-/g, '');
    var ext = state.ext ? ('.' + state.ext) : '.txt';
    return { bytes: bytes, fileName: baseName(state.name) + '_' + suffix + ext };
  }

  function setStatus(msg, cls) {
    var box = el('fc-status');
    if (!box) return;
    box.className = 'fc-status' + (cls ? ' ' + cls : '');
    if (cls === 'ok') box.innerHTML = '<i class="fa-solid fa-circle-check fc-ok"></i><span>' + esc(msg) + '</span>';
    else if (cls === 'err') box.innerHTML = '<i class="fa-solid fa-circle-exclamation fc-err"></i><span>' + esc(msg) + '</span>';
    else if (cls === 'busy') box.innerHTML = '<i class="fa-solid fa-spinner fa-spin fc-spin"></i><span>' + esc(msg) + '</span>';
    else box.innerHTML = '<span>' + esc(msg) + '</span>';
  }

  function renderResult() {
    var box = el('fc-result');
    if (!box) return;
    if (!state.lastResult) { box.innerHTML = ''; return; }
    var r = state.lastResult;
    var files = (r.files && r.files.length) ? r.files : (r.path ? [{ path: r.path, name: r.name, size: r.size }] : []);
    var title = files.length > 1 ? ('已生成 ' + files.length + ' 个文件') : ('已生成：' + esc(files[0] ? (files[0].name || '') : ''));
    var paths = files.map(function (ff) {
      return '<div class="fc-file-res">' + esc(ff.name || '') + (ff.size != null ? ' · ' + fmtSize(ff.size) : '') + '<div class="fc-result-path">' + esc(ff.path || '') + '</div></div>';
    }).join('');
    var note = r.note ? '<div class="fc-result-note">' + esc(r.note) + '</div>' : '';
    box.innerHTML =
      '<div class="fc-result-box">' +
        '<div class="fc-result-ok"><i class="fa-solid fa-circle-check"></i>' + title + '</div>' +
        note + paths +
        '<button type="button" class="fc-btn fc-btn-primary" id="fc-open-folder"><i class="fa-solid fa-folder-open"></i> 打开所在文件夹</button>' +
      '</div>';
  }

  function buildDocPreviewHTML() {
    var pv = state.preview;
    var html = '';
    if (state.previewLoading) {
      return '<div class="fc-panel"><div class="fc-center-panel"><i class="fa-solid fa-spinner fa-spin"></i> 正在读取预览…</div></div>';
    }
    if (state.category === 'archive') {
      if (!pv || !pv.ok) {
        return '<div class="fc-panel fc-error-panel"><div class="fc-error-title"><i class="fa-solid fa-triangle-exclamation"></i> 预览失败：' + esc((pv && pv.error) || '无法读取压缩包内容') + '</div><div class="fc-cfg-hint">部分格式（如加密压缩包）可能无法预览，未加密的压缩包仍可尝试转换。</div></div>';
      }
      var entries = pv.entries || [];
      html +=
        '<div class="fc-panel">' +
          '<div class="fc-panel-title">压缩包内容</div>' +
          '<div class="fc-img-info">' + esc(state.displayExt || pv.format || (state.ext || '').toLowerCase()) + ' · ' + (pv.count || 0) + ' 个文件' + (pv.totalSize ? ' · 解压后约 ' + fmtSize(pv.totalSize) : '') + '</div>' +
          (pv.notice ? '<div class="fc-cfg-hint">' + esc(pv.notice) + '</div>' : '') +
          '<div class="fc-archive-list">' +
            (entries.length ? entries.map(function (e) {
              return '<div class="fc-archive-entry"><span class="fc-archive-entry-name">' + esc(e.name) + '</span><span class="fc-archive-entry-size">' + fmtSize(e.size) + '</span></div>';
            }).join('') : '<div class="fc-center-panel">（未列出内部文件，仍可直接转换为其他压缩格式）</div>') +
          '</div>' +
          (pv.truncated ? '<div class="fc-cfg-hint">仅预览前 200 个文件。</div>' : '') +
          (state.ext === 'rar' ? '<div class="fc-cfg-hint">RAR 仅支持作为输入（无法生成 RAR 压缩包）。</div>' : '') +
          '<div class="fc-cfg-hint">转换时会先解压再按目标格式重新打包，保留目录结构与文件名。</div>' +
        '</div>';
      return html;
    }
    if (state.category === 'sheet') {
      if (!pv || !pv.ok) {
        return '<div class="fc-panel fc-error-panel"><div class="fc-error-title"><i class="fa-solid fa-triangle-exclamation"></i> 预览失败：' + esc((pv && pv.error) || '无法读取表格内容') + '</div><div class="fc-cfg-hint">表格转换仍可尝试；若文件加密或损坏可能转换失败。</div></div>';
      }
      var sheets = pv.sheets || [];
      var rows = pv.rows || [];
      return '<div class="fc-panel">' +
          '<div class="fc-panel-title">表格预览</div>' +
          '<div class="fc-img-info">共 ' + sheets.length + ' 个工作表：' + esc(sheets.join('、')) + (sheets.length > 1 ? '；导出为 CSV / TSV 时将按工作表分别生成多个文件' : '') + '</div>' +
          '<div class="fc-sheet-wrap">' +
            (rows.length ? '<table class="fc-sheet-table">' + rows.map(function (r, ri) {
              var tag = ri === 0 ? 'th' : 'td';
              return '<tr>' + r.map(function (c) { return '<' + tag + '>' + esc(c) + '</' + tag + '>'; }).join('') + '</tr>';
            }).join('') + '</table>' : '<div class="fc-center-panel">（空工作表）</div>') +
          '</div>' +
          (rows.length >= 30 ? '<div class="fc-cfg-hint">仅预览前 30 行。</div>' : '') +
        '</div>';
    }
    // doc / pdf
    if (!pv || !pv.ok) {
      return '<div class="fc-panel fc-error-panel"><div class="fc-error-title"><i class="fa-solid fa-triangle-exclamation"></i> 预览失败：' + esc((pv && pv.error) || '无法读取文档内容') + '</div><div class="fc-cfg-hint">部分转换不依赖预览（如 docx 转 txt、pdf 转 txt）仍可尝试。</div></div>';
    }
    var info = '';
    if (state.category === 'pdf') info = 'PDF · ' + (pv.pages || 0) + ' 页 · ' + (pv.chars || 0) + ' 字符';
    else info = (state.ext || '').toLowerCase() + ' 文档 · ' + (pv.chars || 0) + ' 字符';
    if (pv.truncated) info += '（仅预览前 60000 字符）';
    html +=
      '<div class="fc-panel">' +
        '<div class="fc-panel-title">文档预览</div>' +
        '<div class="fc-img-info">' + esc(info) + '</div>' +
        (pv.notice ? '<div class="fc-cfg-hint">' + esc(pv.notice) + '</div>' : '') +
        '<div class="fc-doc-preview">' + (pv.text ? esc(pv.text) : '<span class="fc-muted">（未提取到可显示的文字）</span>') + '</div>' +
        '<div class="fc-cfg-hint">预览为纯文字提取，版式、图片与表格样式以转换结果为准。</div>' +
      '</div>';
    return html;
  }

  /* ============ 页面渲染 ============ */
  function renderShell() {
    var page = el('page-widgets');
    if (!page) return;
    page.innerHTML =
      '<div class="widget-view open fc-root" id="fc-root">' +
        '<div class="fc-topbar"><span class="fc-back" id="fc-back" title="返回小工具"><i class="fa-solid fa-arrow-left"></i></span></div>' +
        '<div class="fc-empty" id="fc-empty">' +
          '<div class="fc-hero-wrap"><div class="fc-hero" id="fc-hero">作业上传系统 文件格式转化工具</div>' +
            '<div class="fc-hero-hint" id="fc-hero-hint">点击该页面 或者将文件拖动到页面进行格式转化</div></div>' +
          '<div class="fc-switch-row" id="fc-switch-empty-row">' +
            '<span>启用直接转化</span>' +
            '<label class="switch"><input type="checkbox" id="fc-direct-empty"><span class="slider"></span></label>' +
          '</div>' +
        '</div>' +
        '<div class="fc-workspace" id="fc-workspace" style="display:none;">' +
          '<div class="fc-ws-head">' +
            '<div class="fc-ws-title">作业上传系统 文件格式转化工具</div>' +
            '<div class="fc-switch-row fc-switch-small" id="fc-switch-ws-row">' +
              '<span>启用直接转化</span>' +
              '<label class="switch"><input type="checkbox" id="fc-direct-ws"><span class="slider"></span></label>' +
            '</div>' +
          '</div>' +
          '<div class="fc-ws-grid">' +
            '<div class="fc-left-col" id="fc-left"></div>' +
            '<aside class="fc-right-col" id="fc-right"></aside>' +
          '</div>' +
        '</div>' +
        '<input type="file" id="fc-file-input" style="display:none" multiple accept=".png,.jpg,.jpeg,.webp,.bmp,.gif,.ico,.svg,.avif,.mp3,.wav,.ogg,.oga,.opus,.flac,.m4a,.aac,.weba,.txt,.text,.csv,.tsv,.json,.xml,.md,.html,.htm,.log,.ini,.cfg,.conf,.yml,.yaml,.js,.css,.py,.c,.h,.cpp,.java,.bat,.cmd,.ps1,.sh,.srt,.ass,.doc,.docx,.rtf,.pdf,.xlsx,.xls,.zip,.7z,.rar,.tar,.tar.gz,.tgz,.tar.xz,.txz,.tar.bz2,.tbz2,.tbz,.tar.zst,.tzst,.gz,.bz2,.xz,.zst,.lzma,.lzma86,.cab,.zipx,.001,.jar,.war,.apk,.xpi,.ipa,.odt,.ods,.epub,.appx">' +
        '<div class="fc-drop-overlay" id="fc-drop-overlay"><div class="fc-drop-overlay-inner"><i class="fa-solid fa-download"></i><div>松开以载入文件</div></div></div>' +
      '</div>';
    bindShell();
    syncDirectUI();
    showEmpty();
  }

  function showEmpty() {
    var em = el('fc-empty'), ws = el('fc-workspace');
    if (em) em.style.display = '';
    if (ws) ws.style.display = 'none';
  }

  function syncDirectUI() {
    var a = el('fc-direct-empty'), b = el('fc-direct-ws');
    if (a) a.checked = directMode;
    if (b) b.checked = directMode;
  }

  function bindShell() {
    var root = el('fc-root');
    var input = el('fc-file-input');
    var back = el('fc-back');
    var empty = el('fc-empty');
    if (back) back.addEventListener('click', function () {
      resetState();
      if (window.__widgetsBuildGrid) window.__widgetsBuildGrid();
    });
    if (empty) empty.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('.switch')) return;
      if (input) input.click();
    });
    if (input) input.addEventListener('change', function () {
      if (input.files && input.files.length) loadFiles(Array.prototype.slice.call(input.files));
      input.value = '';
    });
    function onSwitchChange(e) {
      directMode = !!e.target.checked;
      try { localStorage.setItem('formatConvert.direct', directMode ? '1' : '0'); } catch (e2) {}
      syncDirectUI();
      if (state.mode === 'multi' || state.file) {
        if (!directMode && !state.selectedTarget) state.selectedTarget = pickFirstSelectable();
        renderRight();
        updateStatusForMode();
      }
    }
    var a = el('fc-direct-empty'), b = el('fc-direct-ws');
    if (a) a.addEventListener('change', onSwitchChange);
    if (b) b.addEventListener('change', onSwitchChange);

    if (root && !root._fcDragBound) {
      root._fcDragBound = true;
      var depth = 0;
      var overlay = el('fc-drop-overlay');
      var hasFiles = function (e) {
        try {
          var dt = e.dataTransfer;
          if (!dt) return false;
          if (dt.types) {
            for (var i = 0; i < dt.types.length; i++) if (String(dt.types[i]).toLowerCase() === 'files') return true;
            return false;
          }
          return true;
        } catch (err) { return false; }
      };
      root.addEventListener('dragenter', function (e) {
        if (!hasFiles(e)) return;
        e.preventDefault(); depth++; if (overlay) overlay.classList.add('show');
      });
      root.addEventListener('dragover', function (e) {
        if (!hasFiles(e)) return;
        e.preventDefault();
        try { e.dataTransfer.dropEffect = 'copy'; } catch (err) {}
      });
      root.addEventListener('dragleave', function (e) {
        if (!hasFiles(e)) return;
        depth = Math.max(0, depth - 1);
        if (depth === 0 && overlay) overlay.classList.remove('show');
      });
      root.addEventListener('drop', function (e) {
        e.preventDefault();
        depth = 0;
        if (overlay) overlay.classList.remove('show');
        var files = e.dataTransfer && e.dataTransfer.files;
        if (files && files.length) loadFiles(Array.prototype.slice.call(files));
      });
    }
  }

  function pickFirstSelectable() {
    var pt = packTargetsForState();
    if (state.mode === 'multi' || state.category === 'archive') {
      for (var i = 0; i < pt.length; i++) if (pt[i].key !== currentKey()) return pt[i].key;
      return '';
    }
    var cur = currentKey();
    var reg = targetList();
    for (var j = 0; j < reg.length; j++) {
      if (reg[j].key !== cur && !(reg[j].needWord && !state.officeWord)) return reg[j].key;
    }
    for (var k = 0; k < pt.length; k++) if (pt[k].key !== cur) return pt[k].key;
    return '';
  }

  function cardsHTML(targets, opts) {
    opts = opts || {};
    var cur = currentKey();
    var out = '';
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      var isCur = (t.key === cur);
      var lackWord = !!(t.needWord && !state.officeWord);
      var selected = (state.selectedTarget === t.key) && !isCur && !lackWord;
      var badge = isCur ? '<span class="fc-fmt-cur">当前</span>' : (lackWord ? '<span class="fc-fmt-cur">需 Word</span>' : '');
      out +=
        '<button type="button" class="fc-fmt-card' + (isCur ? ' is-current' : '') + (selected ? ' is-selected' : '') + '" data-key="' + esc(t.key) + '"' + (opts.pack ? ' data-pack="1"' : '') + ((isCur || lackWord) ? ' disabled' : '') + ' title="' + esc(lackWord ? '需要本机安装 Microsoft Word' : t.desc) + '">' +
          badge +
          '<span class="fc-fmt-icon"><i class="fa-solid ' + t.icon + '"></i></span>' +
          '<span class="fc-fmt-name">' + esc(t.name) + '</span>' +
          '<span class="fc-fmt-desc">' + esc(lackWord ? '需要安装 Word' : t.desc) + '</span>' +
        '</button>';
    }
    return out;
  }

  function buildLeftHTML() {
    if (state.mode === 'multi') return buildMultiLeftHTML();
    var cat = state.category;
    var icon = CAT_ICON[cat] || 'fa-file';
    var html =
      '<div class="fc-fileline">' +
        '<div class="fc-file-ico"><i class="fa-solid ' + icon + '"></i></div>' +
        '<div class="fc-file-meta">' +
          '<div class="fc-file-name">' + esc(state.name) + '</div>' +
          '<div class="fc-file-sub">' + fmtSize(state.size) + ' · ' + esc(((state.displayExt || state.ext) || '未知').toLowerCase()) + ' · ' + (CAT_LABEL[cat] || '') + '</div>' +
        '</div>' +
        '<button type="button" class="fc-btn" id="fc-replace"><i class="fa-solid fa-folder-open"></i> 更换文件</button>' +
        '<button type="button" class="fc-btn fc-btn-ghost" id="fc-clear">清空</button>' +
      '</div>';

    if (cat === 'image') {
      var w = state.meta.width || 0, h = state.meta.height || 0;
      html +=
        '<div class="fc-panel">' +
          '<div class="fc-panel-title">图片预览</div>' +
          '<div class="fc-img-wrap"><img id="fc-img" src="' + state.previewUrl + '" alt=""></div>' +
          '<div class="fc-img-info" id="fc-img-info">' + (w && h ? (w + ' × ' + h + ' 像素') : '') + '</div>' +
        '</div>' +
        '<div class="fc-panel">' +
          '<div class="fc-panel-title">配置</div>' +
          '<div class="fc-cfg-row"><label>JPG / WebP 质量</label><div class="fc-range-wrap"><input type="range" id="fc-quality" min="30" max="100" step="1" value="' + (state.imageQuality || 85) + '"><span id="fc-quality-val">' + (state.imageQuality || 85) + '</span></div></div>' +
          '<div class="fc-cfg-row"><label>转为 JPG / BMP 时的透明填充色</label><input type="color" id="fc-bgcolor" value="' + esc(state.imageBg || '#ffffff') + '"></div>' +
          '<div class="fc-cfg-hint">PNG / WebP 保留透明通道；JPG / BMP 无透明通道，透明区域将填充上述颜色。GIF 仅取首帧，SVG / ICO 会先栅格化为像素图。</div>' +
        '</div>';
    } else if (cat === 'audio') {
      html +=
        '<div class="fc-panel">' +
          '<div class="fc-panel-title">音频预览</div>' +
          '<audio id="fc-audio-preview" class="fc-audio" controls src="' + state.previewUrl + '"></audio>' +
          '<div class="fc-img-info" id="fc-audio-info">' + esc(state.meta.durationText || '') + '</div>' +
        '</div>' +
        '<div class="fc-panel">' +
          '<div class="fc-panel-title">配置</div>' +
          '<div class="fc-cfg-row"><label>输出采样率（WAV）</label>' +
            '<select id="fc-audio-rate" class="fc-select">' +
              '<option value="44100"' + (state.audioRate === 44100 ? ' selected' : '') + '>44100 Hz（CD 标准）</option>' +
              '<option value="48000"' + (state.audioRate === 48000 ? ' selected' : '') + '>48000 Hz（视频常用）</option>' +
            '</select>' +
          '</div>' +
          '<div class="fc-cfg-hint">输出为 16-bit PCM 无损 WAV，最多保留双声道；是否能解码取决于 Chromium 对源格式的支持（MP3 / WAV / OGG / Opus / FLAC / M4A / AAC）。</div>' +
        '</div>';
    } else if (cat === 'text') {
      var encLabel = (state.encoding || '').toLowerCase();
      html +=
        '<div class="fc-panel fc-editor-panel">' +
          '<div class="fc-panel-title">文本编辑</div>' +
          '<textarea id="fc-text-edit" class="fc-text-editor" spellcheck="false">' + esc(state.textContent) + '</textarea>' +
          '<div class="fc-editor-foot">' +
            '<span>识别编码：' + esc(encLabel) + (state.bom ? '（带 BOM）' : '（无 BOM）') + '</span>' +
            '<span id="fc-text-stat">' + (state.textContent.length) + ' 字符</span>' +
          '</div>' +
          '<div class="fc-cfg-hint">可直接在左侧修改文本；右侧选择目标格式/编码后生成转换后的文件，原文件不会被修改。</div>' +
        '</div>';
    } else if (cat === 'doc' || cat === 'pdf' || cat === 'sheet' || cat === 'archive') {
      html += buildDocPreviewHTML();
    } else {
      html +=
        '<div class="fc-panel fc-error-panel">' +
          '<div class="fc-error-title"><i class="fa-solid fa-triangle-exclamation"></i> 暂不支持该文件格式的直接转换：' + esc((state.ext || '未知').toLowerCase()) + '</div>' +
          '<div class="fc-supported">当前支持：<br>图片：png / jpg / jpeg / webp / bmp / gif / ico / svg / avif（输出 png / jpg / webp / bmp）<br>音频：mp3 / wav / ogg / opus / flac / m4a / aac（输出 wav）<br>文本：txt / csv / json / xml / md / html / 日志 / 配置 / 代码文件（输出 utf-8 / gbk / utf-16le，以及 docx / doc / pdf）<br>文档/PDF：doc / docx / rtf / pdf 互转<br>表格：csv / tsv / xlsx / xls 互转<br>压缩包：zip / 7z / rar / tar / tar.gz / tar.xz / tar.bz2 / tar.zst / gz / bz2 / xz / zst / lzma / cab / zipx / jar / apk / odt / epub 等（rar / cab / lzma / zipx / 分卷等仅输入解压）<br>该文件仍可在右侧「转成压缩包」。</div>' +
        '</div>';
    }
    html += buildPasswordPanelHTML();
    return html;
  }

  function buildMultiLeftHTML() {
    var items = state.files.map(function (f, i) {
      return '<div class="fc-pack-item">' +
        '<span class="fc-pack-ico"><i class="fa-solid ' + fileIconByName(f.name) + '"></i></span>' +
        '<div class="fc-pack-item-meta"><div class="fc-pack-item-name">' + esc(f.name) + '</div><div class="fc-pack-item-sub">' + fmtSize(f.size) + '</div></div>' +
        '<button type="button" class="fc-pack-remove" data-idx="' + i + '" title="移除"><i class="fa-solid fa-xmark"></i></button>' +
      '</div>';
    }).join('');
    return '<div class="fc-fileline">' +
        '<div class="fc-file-ico"><i class="fa-solid fa-file-zipper"></i></div>' +
        '<div class="fc-file-meta">' +
          '<div class="fc-file-name">打包文件列表 · ' + state.files.length + ' 个文件</div>' +
          '<div class="fc-file-sub">已进入打包模式：仅支持转成压缩包，可继续添加文件</div>' +
        '</div>' +
        '<button type="button" class="fc-btn" id="fc-add-files"><i class="fa-solid fa-plus"></i> 添加文件</button>' +
        '<button type="button" class="fc-btn fc-btn-ghost" id="fc-clear">清空</button>' +
      '</div>' +
      '<div class="fc-panel">' +
        '<div class="fc-panel-title">文件列表</div>' +
        '<div class="fc-pack-list" id="fc-pack-list">' + items + '</div>' +
        '<div class="fc-pack-drop-hint" id="fc-pack-drop-hint"><i class="fa-solid fa-plus"></i> 拖动更多文件到这里，或点击此处添加到列表</div>' +
      '</div>' + buildPasswordPanelHTML();
  }

  function buildRightHTML() {
    var isList = state.mode === 'multi';
    var isArc = state.category === 'archive';
    var body = '<div class="fc-panel">';
    if (isList) {
      body += '<div class="fc-current-file">当前：<b>' + state.files.length + ' 个文件</b> · 打包模式（仅支持转成压缩包）</div>';
    } else if (isArc) {
      body += '<div class="fc-current-file">当前文件：' + esc(state.name) + ' · 压缩包（' + esc((state.displayExt || state.ext || '').toLowerCase()) + '）</div>';
    } else {
      body += '<div class="fc-current-file">当前文件：' + esc(state.name) + ' · ' + (CAT_LABEL[state.category] || '') + '</div>';
    }
    if (!isList && !isArc) {
      var targets = targetList();
      if (state.category === 'other') {
        body += '<div class="fc-hint-box">该文件类型暂不支持直接转换，但可以将其打包为压缩包（见下方）。</div>';
      } else {
        body += '<div class="fc-fmt-grid">' + cardsHTML(targets, {}) + '</div>';
      }
    }
    body += '<div class="fc-pack-title"><i class="fa-solid fa-file-zipper"></i>转成压缩包</div>';
    body += '<div class="fc-fmt-grid fc-pack-grid">' + cardsHTML(packTargetsForState(), { pack: true }) + '</div>';
    if (isArc && state.ext === 'rar') {
      body += '<div class="fc-cfg-hint">rar 仅支持作为输入解压后转换为其他格式（无法生成 rar 压缩包）。</div>';
    }
    if (directMode) {
      body += '<div class="fc-direct-hint"><i class="fa-solid fa-bolt"></i>' + (isList || isArc ? '已开启直接转化：点击上方压缩格式，立即在原文件目录生成压缩包。' : '已开启直接转化：点击上方格式，立即在原文件目录生成转换结果（不覆盖原文件，重名自动追加序号）。') + '</div>';
    } else {
      var outDirText = state.outDirMode === 'custom' ? (state.customDir || '尚未选择文件夹') : (state.outDirMode === 'downloads' ? '系统下载文件夹' : '原文件所在文件夹');
      var selName = '';
      if (state.selectedTarget) {
        var st = findAnyTarget(state.selectedTarget);
        if (st) selName = '为 ' + st.name;
      }
      var st2 = state.selectedTarget ? findAnyTarget(state.selectedTarget) : null;
      var canStart = !!state.selectedTarget && !state.busy && !(st2 && st2.needWord && !state.officeWord);
      body +=
        '<div class="fc-out-row">' +
          '<div class="fc-cfg-row"><label>输出位置</label>' +
            '<select id="fc-out-mode" class="fc-select">' +
              '<option value="source"' + (state.outDirMode === 'source' ? ' selected' : '') + '>原文件所在文件夹</option>' +
              '<option value="downloads"' + (state.outDirMode === 'downloads' ? ' selected' : '') + '>系统下载文件夹</option>' +
              '<option value="custom"' + (state.outDirMode === 'custom' ? ' selected' : '') + '>选择文件夹…</option>' +
            '</select>' +
          '</div>' +
          '<div class="fc-out-dir" id="fc-out-dir">' + esc(outDirText) + '</div>' +
        '</div>' +
        '<div class="fc-start-wrap"><button type="button" class="fc-start-btn" id="fc-start-btn"' + (canStart ? '' : ' disabled') + '>开始转化' + esc(selName) + '</button></div>';
    }
    body += '<div class="fc-status" id="fc-status"></div><div id="fc-result"></div></div>';
    return body;
  }

  function bindLeft() {
    var rep = el('fc-replace'), clr = el('fc-clear');
    if (rep) rep.addEventListener('click', function () { var inp = el('fc-file-input'); if (inp) inp.click(); });
    if (clr) clr.addEventListener('click', function () {
      resetState();
      showEmpty();
      var lw = el('fc-left'), rw = el('fc-right');
      if (lw) lw.innerHTML = '';
      if (rw) rw.innerHTML = '';
    });
    var addBtn = el('fc-add-files'), dropHint = el('fc-pack-drop-hint'), list = el('fc-pack-list');
    if (addBtn) addBtn.addEventListener('click', function () { var inp = el('fc-file-input'); if (inp) inp.click(); });
    if (dropHint) dropHint.addEventListener('click', function () { var inp = el('fc-file-input'); if (inp) inp.click(); });
    var ep = el('fc-extract-pass');
    if (ep) {
      ep.addEventListener('input', function () { state.extractPassword = ep.value; });
      ep.addEventListener('change', function () { state.extractPassword = ep.value; if (state.category === 'archive' && state.file) fetchPreview(); });
    }
    var pp = el('fc-pack-pass');
    if (pp) pp.addEventListener('input', function () { state.packPassword = pp.value; });
    if (list) list.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('.fc-pack-remove') : null;
      if (!btn) return;
      var idx = parseInt(btn.getAttribute('data-idx'), 10);
      if (isNaN(idx)) return;
      state.files.splice(idx, 1);
      if (!state.files.length) {
        resetState(); showEmpty();
        var lw = el('fc-left'), rw = el('fc-right');
        if (lw) lw.innerHTML = '';
        if (rw) rw.innerHTML = '';
        return;
      }
      if (state.selectedTarget && !findPackTarget(state.selectedTarget)) state.selectedTarget = '';
      renderWs();
    });
    var q = el('fc-quality');
    if (q) q.addEventListener('input', function () {
      state.imageQuality = parseInt(q.value, 10) || 85;
      var v = el('fc-quality-val');
      if (v) v.textContent = q.value;
    });
    var bg = el('fc-bgcolor');
    if (bg) bg.addEventListener('input', function () { state.imageBg = bg.value || '#ffffff'; });
    var rate = el('fc-audio-rate');
    if (rate) rate.addEventListener('change', function () { state.audioRate = parseInt(rate.value, 10) || 44100; });
    var ta = el('fc-text-edit');
    if (ta) ta.addEventListener('input', function () {
      state.textContent = ta.value;
      var stat = el('fc-text-stat');
      if (stat) stat.textContent = ta.value.length + ' 字符';
    });
    var aud = el('fc-audio-preview');
    if (aud) {
      var shown = false;
      var fillMeta = function () {
        if (shown) return;
        if (!(isFinite(aud.duration) && aud.duration > 0)) return;
        shown = true;
        var info = el('fc-audio-info');
        if (!info) return;
        var parts = ['时长 ' + fmtDuration(aud.duration)];
        if (state.meta.sampleRate) parts.push(state.meta.sampleRate + ' Hz');
        if (state.meta.channels) parts.push(state.meta.channels + ' 声道');
        parts.push('源格式 ' + (state.ext || '').toLowerCase());
        info.textContent = parts.join(' · ');
      };
      aud.addEventListener('loadedmetadata', fillMeta);
    }
  }

  function updateStatusForMode() {
    if (state.busy) return;
    var isList = state.mode === 'multi';
    if (!isList && !state.file) return;
    var isArc = !isList && state.category === 'archive';
    if (isList) {
      if (!state.files.length) { setStatus('请添加要打包的文件', ''); return; }
      if (directMode) setStatus('直接转化已开启：点击压缩格式立即在第一个文件所在目录生成压缩包', '');
      else if (!state.selectedTarget) setStatus('等待选择右侧的压缩格式', '');
      else { var tp = findAnyTarget(state.selectedTarget); setStatus('已选择：' + (tp ? tp.name : state.selectedTarget) + '，点击「开始转化」保存', ''); }
      return;
    }
    if (isArc) {
      if (directMode) setStatus('直接转化已开启：点击压缩格式立即在原文件目录生成压缩包', '');
      else if (!state.selectedTarget) setStatus('等待选择右侧的压缩格式', '');
      else { var ta = findAnyTarget(state.selectedTarget); setStatus('已选择：' + (ta ? ta.name : state.selectedTarget) + '，点击「开始转化」保存', ''); }
      return;
    }
    if (!targetList().length) {
      setStatus(state.category === 'other' ? '该文件类型暂不支持直接转换，可转成压缩包' : '', '');
      return;
    }
    if (directMode) {
      setStatus('直接转化已开启：点击右侧格式立即在原文件目录生成文件', '');
    } else if (!state.selectedTarget) {
      setStatus('等待选择右侧的输出格式', '');
    } else {
      var t = findAnyTarget(state.selectedTarget);
      setStatus('已选择：' + (t ? t.name : state.selectedTarget) + '，点击「开始转化」保存', '');
    }
  }

  function renderLeft() {
    var lw = el('fc-left');
    if (!lw) return;
    lw.innerHTML = buildLeftHTML();
    bindLeft();
  }
  function renderRight() {
    var rw = el('fc-right');
    if (!rw) return;
    rw.innerHTML = buildRightHTML();
    renderResult();
    updateStatusForMode();
  }
  function renderWs() {
    var rw = el('fc-right');
    renderLeft();
    if (rw) {
      rw.innerHTML = buildRightHTML();
      bindRight();
      renderResult();
    }
    var em = el('fc-empty'), ws = el('fc-workspace');
    if (em) em.style.display = 'none';
    if (ws) ws.style.display = '';
    updateStatusForMode();
  }

  function bindRight() {
    var rw = el('fc-right');
    if (!rw || rw._fcBound) return;
    rw._fcBound = true;
    rw.addEventListener('click', function (e) {
      var target = e.target;
      if (!target || !target.closest) return;
      var card = target.closest('.fc-fmt-card');
      if (card && !card.disabled) {
        var key = card.getAttribute('data-key');
        if (!key || state.busy) return;
        var isPack = card.getAttribute('data-pack') === '1' || isPackKey(key);
        if (directMode) {
          if (isPack) runPack(key); else runConversion(key);
        } else {
          state.selectedTarget = key;
          renderRight();
        }
        return;
      }
      var startBtn = target.closest('#fc-start-btn');
      if (startBtn && !startBtn.disabled && !state.busy) {
        if (state.outDirMode === 'custom' && !state.customDir) {
          setStatus('请先选择输出文件夹', 'err');
          return;
        }
        if (!state.selectedTarget) return;
        if (isPackKey(state.selectedTarget)) runPack(state.selectedTarget);
        else runConversion(state.selectedTarget);
        return;
      }
      var openBtn = target.closest('#fc-open-folder');
      if (openBtn && state.lastResult) {
        var files = state.lastResult.files || [];
        var pth = (files[0] && files[0].path) || state.lastResult.path;
        if (pth && window.electronAPI && window.electronAPI.convertOpenFolder) {
          window.electronAPI.convertOpenFolder(pth);
        }
      }
    });
    rw.addEventListener('change', function (e) {
      var t = e.target;
      if (t && t.id === 'fc-out-mode') {
        var v = t.value || 'source';
        if (v === 'custom') {
          state.outDirMode = 'custom';
          pickOutputDir(true);
        } else {
          state.outDirMode = v;
          renderRight();
        }
      }
    });
  }

  async function pickOutputDir(autoStart) {
    if (!window.electronAPI || !window.electronAPI.convertPickOutputDir) return;
    var r = null;
    try { r = await window.electronAPI.convertPickOutputDir(); } catch (e) {}
    if (r && r.ok && r.path) {
      state.customDir = r.path;
      state.outDirMode = 'custom';
    } else {
      if (!state.customDir) state.outDirMode = 'source';
    }
    renderRight();
    if (autoStart && state.selectedTarget && state.outDirMode === 'custom' && state.customDir) {
      if (isPackKey(state.selectedTarget)) runPack(state.selectedTarget);
      else runConversion(state.selectedTarget);
    }
  }

  /* ============ 文件载入 ============ */
  function addMultiFile(file) {
    if (!file) return;
    var p = getSourcePath(file);
    var name = file.name || 'file';
    if (p && state.files.some(function (f) { return f.path === p && f.name === name; })) return;
    state.files.push({ file: file, path: p, name: name, size: file.size || 0, ext: getExt(name) });
  }

  async function loadFiles(list) {
    var arr = Array.prototype.slice.call(list || []).filter(Boolean);
    if (!arr.length) return;
    if (state.busy) { notify('正在转化', '当前任务正在处理，请稍候再试', 'warning'); return; }
    if (state.mode === 'multi') {
      var before = state.files.length;
      arr.forEach(addMultiFile);
      if (state.files.length === before) notify('未添加', '这些文件已在列表中', 'info');
      else renderWs();
      return;
    }
    if (arr.length >= 2) {
      // 一次传入多个文件：进入打包列表模式（保留当前已打开的单文件并去重）
      var firstFile = state.file || null;
      resetState();
      state.mode = 'multi';
      state.category = 'multi';
      if (firstFile) addMultiFile(firstFile);
      arr.forEach(addMultiFile);
      renderWs();
      return;
    }
    return loadFile(arr[0]);
  }

  async function fetchPreview() {
    if (!state.file) return;
    var nameAt = state.name;
    var pathAt = state.path;
    var ext = state.ext;
    if (!pathAt) {
      state.preview = { ok: false, error: '未获取到文件路径，无法预览' };
      state.previewLoading = false;
      renderLeft();
      return;
    }
    state.previewLoading = true;
    state.preview = null;
    renderLeft();
    try {
      if (!window.electronAPI || !window.electronAPI.convertPreview) throw new Error('当前环境不支持预览');
      var r = await window.electronAPI.convertPreview({ inputPath: pathAt, ext: ext, name: state.name, password: state.extractPassword || '' });
      if (!state.file || state.name !== nameAt) return;
      state.preview = r || { ok: false, error: '预览失败' };
    } catch (e) {
      if (state.file && state.name === nameAt) state.preview = { ok: false, error: (e && e.message) || '预览失败' };
    }
    state.previewLoading = false;
    if (state.file && state.name === nameAt) renderLeft();
  }

  async function loadFile(file) {
    if (!file) return;
    if (state.busy) { notify('正在转化', '当前文件正在转化，请稍候再试', 'warning'); return; }
    resetState();
    state.file = file;
    state.name = file.name || 'file';
    state.size = file.size || 0;
    state.ext = getExt(state.name);
    state.path = getSourcePath(file);
    var ext = state.ext;
    var maxText = 64 * 1024 * 1024;
    try {
      var ak = archiveKindFromName(state.name);
      if (ak) {
        state.ext = ak;
        state.displayExt = archiveExtLabel(state.name);
        state.category = 'archive';
        renderWs();
        fetchPreview();
        return;
      }
      if (IMAGE_SRC[ext]) {
        state.category = 'image';
        if (state.size > 512 * 1024 * 1024) throw new Error('图片文件过大');
        state.previewUrl = URL.createObjectURL(file);
        var img = await loadImage(state.previewUrl);
        state.meta._imgEl = img;
        state.meta.width = img.naturalWidth || 0;
        state.meta.height = img.naturalHeight || 0;
      } else if (AUDIO_SRC[ext]) {
        state.category = 'audio';
        if (state.size > 1024 * 1024 * 1024) throw new Error('音频文件过大');
        state.previewUrl = URL.createObjectURL(file);
        try {
          var ab = await file.arrayBuffer();
          var ctx = new OfflineAudioContext(1, 1, 44100);
          var decoded = await ctx.decodeAudioData(ab.slice(0));
          state.meta.sampleRate = decoded.sampleRate;
          state.meta.channels = decoded.numberOfChannels;
          state.meta.durationText = '时长 ' + fmtDuration(decoded.duration) + ' · ' + decoded.sampleRate + ' Hz · ' + decoded.numberOfChannels + ' 声道（源格式 ' + ext.toLowerCase() + '）';
        } catch (eDec) {
          state.meta.durationText = '源格式 ' + ext.toLowerCase() + ' · 音频信息需在试听或转换时确认';
        }
      } else if (TEXT_SRC[ext]) {
        state.category = 'text';
        if (state.size > maxText) throw new Error('文本文件过大（超过 64MB）');
        var buf = await file.arrayBuffer();
        var dec = decodeTextBytes(new Uint8Array(buf));
        state.encoding = dec.encoding;
        state.bom = dec.bom;
        state.textContent = dec.text;
      } else if (DOC_SRC[ext]) {
        state.category = 'doc';
      } else if (PDF_SRC[ext]) {
        state.category = 'pdf';
      } else if (SHEET_SRC[ext]) {
        state.category = 'sheet';
      } else {
        state.category = 'other';
      }
      renderWs();
      if (state.category === 'doc' || state.category === 'pdf' || state.category === 'sheet') fetchPreview();
    } catch (err) {
      state.error = (err && err.message) || String(err);
      renderWs();
      if (state.category !== 'other') setStatus(state.error, 'err');
    }
  }

  /* ============ 主进程转换 ============ */
  async function executeMainConversion(payload, t) {
    state.busy = true;
    state.error = '';
    var root = el('fc-root');
    if (root) root.classList.add('fc-busy');
    var startBtn = el('fc-start-btn');
    if (startBtn) startBtn.disabled = true;
    var isPackOp = !!payload.packFiles || state.category === 'archive';
    var hint = t.needWord ? '（调用本机 Word，可能需要十几秒，请稍候）' : (isPackOp ? '（解压/打包中，请稍候）' : '');
    setStatus('正在转换为 ' + t.name + '…' + hint, 'busy');
    try {
      if (!window.electronAPI || !window.electronAPI.convertDocument) throw new Error('当前环境不支持该转换');
      var res = await window.electronAPI.convertDocument(payload);
      if (!res || !res.ok) throw new Error((res && res.error) || '转换失败');
      var files = res.files || (res.path ? [{ path: res.path, dir: res.dir, name: res.name, size: res.size }] : []);
      if (!files.length) throw new Error('未生成输出文件');
      state.lastResult = { files: files, path: files[0].path, dir: res.dir, name: files[0].name, size: files[0].size, target: t.name, note: res.note || '' };
      var msg = files.length > 1 ? ('共生成 ' + files.length + ' 个文件') : ('（' + fmtSize(files[0].size) + '）');
      setStatus('转换完成：' + t.name + ' ' + msg, 'ok');
      notify('转换完成', files.length > 1 ? (t.name + ' 已生成 ' + files.length + ' 个文件') : ((files[0].name || '') + ' 已保存到 ' + (files[0].dir || '原文件目录')), 'success');
    } catch (e) {
      var emsg = (e && e.message) || String(e);
      state.error = emsg;
      setStatus('转换失败：' + emsg, 'err');
      notify('转换失败', emsg, 'error');
    } finally {
      state.busy = false;
      if (root) root.classList.remove('fc-busy');
      renderResult();
      var newStart = el('fc-start-btn');
      if (newStart) {
        var st2 = state.selectedTarget ? findAnyTarget(state.selectedTarget) : null;
        newStart.disabled = !state.selectedTarget || !!(st2 && st2.needWord && !state.officeWord);
      }
    }
  }

  async function runDocumentConversion(targetKey) {
    if (state.busy || !state.file) return;
    var t = findTarget(targetKey);
    if (!t) return;
    if (t.needWord && !state.officeWord) {
      setStatus('该转换需要本机安装 Microsoft Word', 'err');
      return;
    }
    var ta = el('fc-text-edit');
    var editedText = state.category === 'text' ? (ta ? ta.value : state.textContent) : undefined;
    return executeMainConversion({
      inputPath: state.path || '',
      ext: state.ext,
      name: state.name,
      target: targetKey,
      text: editedText,
      mode: directMode ? 'source' : (state.outDirMode || 'source'),
      dir: state.customDir || ''
    }, t);
  }

  async function runPack(targetKey) {
    if (state.busy) return;
    var t = findPackTarget(targetKey);
    if (!t) return;
    if (state.packPassword && targetKey !== 'zip' && targetKey !== '7z') {
      setStatus('密码加密仅支持 zip / 7z 格式', 'err');
      notify('无法加密', '密码加密仅支持 zip / 7z 格式', 'warning');
      return;
    }
    var mode = directMode ? 'source' : (state.outDirMode || 'source');
    var dir = state.customDir || '';
    var payload;
    if (state.mode === 'multi') {
      if (!state.files.length) { setStatus('请先添加要打包的文件', 'err'); return; }
      if (state.files.some(function (f) { return !f.path; })) {
        setStatus('部分文件未获取到路径，无法打包（请重新拖入或点击选择文件）', 'err');
        return;
      }
      payload = {
        packFiles: state.files.map(function (f) { return { path: f.path, name: f.name }; }),
        inputPath: state.files[0].path,
        name: state.files[0].name,
        target: targetKey,
        mode: mode,
        dir: dir,
        outPassword: state.packPassword || ''
      };
    } else if (state.category === 'archive') {
      if (!state.path) { setStatus('未获取到文件路径，无法转换', 'err'); return; }
      payload = {
        inputPath: state.path, ext: state.ext, name: state.name, target: targetKey,
        mode: mode, dir: dir,
        password: state.extractPassword || '',
        outPassword: state.packPassword || ''
      };
    } else {
      if (!state.file) return;
      if (!state.path) { setStatus('未获取到文件路径，无法打包', 'err'); return; }
      payload = {
        packFiles: [{ path: state.path, name: state.name }],
        inputPath: state.path,
        name: state.name,
        target: targetKey,
        mode: mode,
        dir: dir,
        outPassword: state.packPassword || ''
      };
    }
    return executeMainConversion(payload, t);
  }

  async function runConversion(targetKey) {
    if (state.busy || !state.file) return;
    if (state.category === 'other') return;
    if (isPackKey(targetKey)) return runPack(targetKey);
    if (state.category === 'doc' || state.category === 'pdf' || state.category === 'sheet' || (state.category === 'text' && (targetKey === 'docx' || targetKey === 'doc' || targetKey === 'pdf'))) {
      return runDocumentConversion(targetKey);
    }
    var t = findTarget(targetKey);
    if (!t) return;
    state.busy = true;
    state.error = '';
    var root = el('fc-root');
    if (root) root.classList.add('fc-busy');
    var startBtn = el('fc-start-btn');
    if (startBtn) startBtn.disabled = true;
    setStatus('正在转换为 ' + t.name + '…', 'busy');
    try {
      var outData = null, outName = '';
      if (state.category === 'image') {
        var ri = await convertImage(targetKey);
        outName = ri.fileName;
        var ab = await ri.blob.arrayBuffer();
        outData = new Uint8Array(ab);
      } else if (state.category === 'audio') {
        var ra = await convertAudio();
        outName = ra.fileName;
        var ab2 = await ra.blob.arrayBuffer();
        outData = new Uint8Array(ab2);
      } else if (state.category === 'text') {
        var rt = await convertText(targetKey);
        outName = rt.fileName;
        outData = rt.bytes;
      }
      if (!outData) throw new Error('未生成输出数据');
      if (!window.electronAPI || !window.electronAPI.convertSaveFile) throw new Error('当前环境不支持保存文件');
      var mode = directMode ? 'source' : (state.outDirMode || 'source');
      var res = await window.electronAPI.convertSaveFile({
        fileName: outName,
        data: outData,
        mode: mode,
        dir: state.customDir || '',
        inputPath: state.path || ''
      });
      if (!res || !res.ok) throw new Error((res && res.error) || '保存失败');
      state.lastResult = { path: res.path, dir: res.dir, name: res.name, size: res.size, target: t.name };
      setStatus('转换完成：' + t.name + '（' + fmtSize(res.size || outData.length) + '）', 'ok');
      notify('转换完成', (res.name || outName) + ' 已保存到 ' + (res.dir || '原文件目录'), 'success');
    } catch (e) {
      var msg = (e && e.message) || String(e);
      state.error = msg;
      setStatus('转换失败：' + msg, 'err');
      notify('转换失败', msg, 'error');
    } finally {
      state.busy = false;
      if (root) root.classList.remove('fc-busy');
      renderResult();
      var newStart = el('fc-start-btn');
      if (newStart) {
        var st2 = state.selectedTarget ? findAnyTarget(state.selectedTarget) : null;
        newStart.disabled = !state.selectedTarget || !!(st2 && st2.needWord && !state.officeWord);
      }
    }
  }

  window.openFormatConvert = function () {
    resetState();
    try { if (window.playSoundFx) window.playSoundFx('dialogIn'); } catch (e) {}
    renderShell();
    try {
      if (window.electronAPI && window.electronAPI.convertCheckOffice) {
        window.electronAPI.convertCheckOffice().then(function (r) {
          var ok = !!(r && r.ok !== false && r.word);
          if (state.officeWord !== ok) {
            state.officeWord = ok;
            if (state.file || state.mode === 'multi') renderRight();
          }
        }).catch(function () {});
      }
    } catch (e) {}
  };
})();
