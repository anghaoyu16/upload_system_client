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
  var AUDIO_SRC = { mp3: 1, wav: 1, ogg: 1, oga: 1, opus: 1, flac: 1, m4a: 1, aac: 1, weba: 1, wma: 1, ac3: 1, aiff: 1, aif: 1, amr: 1, mka: 1 };
  var VIDEO_SRC = { mp4: 1, m4v: 1, mov: 1, mkv: 1, webm: 1, avi: 1, flv: 1, wmv: 1, ts: 1, mts: 1, m2ts: 1, '3gp': 1, mpg: 1, mpeg: 1, vob: 1, ogv: 1, rmvb: 1, mxf: 1 };
  var FONT_SRC = { ttf: 1, otf: 1, woff: 1, woff2: 1 };
  var TEXT_SRC = {
    txt: 1, text: 1, json: 1, xml: 1, md: 1, html: 1, htm: 1, log: 1,
    ini: 1, cfg: 1, conf: 1, yml: 1, yaml: 1, js: 1, css: 1, py: 1, c: 1, h: 1, cpp: 1,
    java: 1, bat: 1, cmd: 1, ps1: 1, sh: 1, srt: 1, ass: 1
  };
  var DOC_TEXT_SRC = { txt: 1, text: 1, md: 1, log: 1 };
  var DOC_SRC = { doc: 1, docx: 1, rtf: 1 };
  var PDF_SRC = { pdf: 1 };
  var SHEET_SRC = { csv: 1, tsv: 1, xlsx: 1, xls: 1 };
  var IMAGE_TARGETS = [
    { key: 'png', ext: '.png', name: 'png', desc: '无损 · 支持透明', icon: 'fa-image' },
    { key: 'jpg', ext: '.jpg', name: 'jpg', desc: '通用 · 体积小', icon: 'fa-file-image' },
    { key: 'webp', ext: '.webp', name: 'webp', desc: '高压缩 · 支持透明', icon: 'fa-images' },
    { key: 'bmp', ext: '.bmp', name: 'bmp', desc: '无压缩 · 位图', icon: 'fa-file-image' },
    { key: 'ico', ext: '.ico', name: 'ico', desc: 'ICO 图标 · 多尺寸 16~256', icon: 'fa-image' }
  ];
  var AUDIO_TARGETS = [
    { key: 'mp3', ext: '.mp3', name: 'mp3', desc: '通用 · 高兼容有损', icon: 'fa-music' },
    { key: 'wav', ext: '.wav', name: 'wav', desc: '16-bit PCM · 无损', icon: 'fa-music' },
    { key: 'flac', ext: '.flac', name: 'flac', desc: '无损压缩', icon: 'fa-music' },
    { key: 'ogg', ext: '.ogg', name: 'ogg', desc: 'Vorbis 有损', icon: 'fa-music' },
    { key: 'opus', ext: '.opus', name: 'opus', desc: '小体积 · 高质量', icon: 'fa-music' },
    { key: 'm4a', ext: '.m4a', name: 'm4a', desc: 'AAC 封装 · 通用', icon: 'fa-music' },
    { key: 'aac', ext: '.aac', name: 'aac', desc: '原始 AAC 流', icon: 'fa-music' }
  ];
  var VIDEO_TARGETS = [
    { key: 'mp4', name: 'mp4', desc: 'H.264 + AAC · 兼容性最好', icon: 'fa-film' },
    { key: 'mkv', name: 'mkv', desc: 'H.264 + AAC · 高兼容封装', icon: 'fa-film' },
    { key: 'mov', name: 'mov', desc: 'H.264 + AAC · QuickTime', icon: 'fa-film' },
    { key: 'webm', name: 'webm', desc: 'VP9 + Opus · 网页播放', icon: 'fa-film' },
    { key: 'avi', name: 'avi', desc: 'MPEG-4 + MP3 · 旧设备', icon: 'fa-film' },
    { key: 'flv', name: 'flv', desc: 'H.264 + AAC · 流媒体', icon: 'fa-film' },
    { key: 'ts', name: 'ts', desc: 'H.264 + AAC · 传输流', icon: 'fa-film' }
  ];
  var TEXT_TARGETS = [
    { key: 'utf-8', name: 'utf-8', desc: '通用编码 · 推荐', icon: 'fa-font' },
    { key: 'gbk', name: 'gbk', desc: '中文 Windows 常用', icon: 'fa-language' },
    { key: 'utf-16le', name: 'utf-16le', desc: 'Unicode · 带 BOM', icon: 'fa-code' }
  ];
  var FONT_TARGETS = [
    { key: 'ttf', ext: '.ttf', name: 'ttf', desc: 'TrueType 裸字体', icon: 'fa-font' },
    { key: 'otf', ext: '.otf', name: 'otf', desc: 'OpenType（CFF）裸字体', icon: 'fa-font' },
    { key: 'woff', ext: '.woff', name: 'woff', desc: 'WOFF 1.0 · zlib 压缩', icon: 'fa-font' },
    { key: 'woff2', ext: '.woff2', name: 'woff2', desc: 'WOFF 2.0 · Brotli 压缩', icon: 'fa-font' }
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
  var CAT_LABEL = { image: '图片', audio: '音频', video: '视频', font: '字体', text: '文本', doc: '文档', pdf: 'PDF', sheet: '表格', archive: '压缩包', multi: '打包列表', other: '不支持' };
  var CAT_ICON = { image: 'fa-image', audio: 'fa-music', video: 'fa-video', font: 'fa-font', text: 'fa-file-lines', doc: 'fa-file-word', pdf: 'fa-file-pdf', sheet: 'fa-file-excel', archive: 'fa-file-zipper', multi: 'fa-file-zipper', other: 'fa-file' };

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
    if (VIDEO_SRC[ext]) return 'fa-video';
    if (FONT_SRC[ext]) return 'fa-font';
    if (TEXT_SRC[ext]) return 'fa-file-lines';
    return 'fa-file';
  }

  var directMode = true;
  try { directMode = localStorage.getItem('formatConvert.direct') !== '0'; } catch (e) {}
  var saveAsOther = false;
  try { saveAsOther = localStorage.getItem('formatConvert.saveAsOther') === '1'; } catch (e) {}

  var state = {
    mode: 'single', files: [],
    file: null, path: '', name: '', size: 0, ext: '', category: '',
    previewUrl: '', meta: {}, encoding: '', bom: false, textContent: '',
    selectedTarget: '', busy: false, error: '', loading: false,
    outDirMode: 'source', customDir: '', lastResult: null,
    imageQuality: 85, imageBg: '#ffffff', audioRate: 44100, audioBitrate: 192,
    officeWord: true, previewLoading: false, preview: null,
    displayExt: '', extractPassword: '', packPassword: '',
    saveAsOther: saveAsOther, directDone: false
  };

  function resetState() {
    var aud = el('fc-audio-preview');
    if (aud) { try { aud.pause(); } catch (e) {} }
    var vid = el('fc-vp-video');
    if (vid) { try { vid.pause(); } catch (e) {} }
    if (state.previewUrl) { try { URL.revokeObjectURL(state.previewUrl); } catch (e) {} }
    state.mode = 'single'; state.files = [];
    state.file = null; state.path = ''; state.name = ''; state.size = 0; state.ext = ''; state.category = '';
    state.previewUrl = ''; state.meta = {}; state.encoding = ''; state.bom = false; state.textContent = '';
    state.selectedTarget = ''; state.busy = false; state.error = ''; state.loading = false; state.lastResult = null;
    state.previewLoading = false; state.preview = null;
    state.displayExt = ''; state.extractPassword = ''; state.packPassword = '';
    state.saveAsOther = saveAsOther; state.directDone = false;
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
    if (state.category === 'video') return state.ext;
    if (state.category === 'font') return state.ext;
    if (state.category === 'text') return state.encoding || '';
    if (state.category === 'doc') return state.ext === 'rtf' ? 'rtf' : (state.ext === 'docx' ? 'docx' : 'doc');
    if (state.category === 'pdf') return 'pdf';
    if (state.category === 'sheet') return state.ext;
    if (state.category === 'archive') return state.ext;
    return '';
  }
  function isDocText() { return !!DOC_TEXT_SRC[state.ext]; }
  function targetList() {
    if (state.mode === 'multi' || state.category === 'archive') return [];
    if (state.category === 'image') return IMAGE_TARGETS;
    if (state.category === 'audio') return AUDIO_TARGETS;
    if (state.category === 'video') return VIDEO_TARGETS.concat(AUDIO_TARGETS);
    if (state.category === 'font') {
      var cff = state.meta.fontSfntKind === 'otf' || (state.meta.fontSfntKind !== 'ttf' && state.ext === 'otf');
      return FONT_TARGETS.filter(function (t) { return cff ? t.key !== 'ttf' : t.key !== 'otf'; });
    }
    if (state.category === 'text') return TEXT_TARGETS.concat(isDocText() ? TXT_DOC_TARGETS : TXT_DOC_TARGETS.filter(function (t) { return t.key === 'docx'; }));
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
    if (directMode) return '';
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

  /* ============ ICO 图标编码（16~128 BMP 帧 + 256 PNG 帧） ============ */
  function buildIcoDibFrame(imageData, size) {
    var pixels = imageData.data;
    var rowBytes = size * 4;
    var maskRow = Math.ceil(size / 32) * 4;
    var maskLen = maskRow * size;
    var buf = new ArrayBuffer(40 + rowBytes * size + maskLen);
    var dv = new DataView(buf);
    dv.setUint32(0, 40, true);
    dv.setInt32(4, size, true);
    dv.setInt32(8, size * 2, true);
    dv.setUint16(12, 1, true);
    dv.setUint16(14, 32, true);
    dv.setUint32(16, 0, true);
    dv.setUint32(20, rowBytes * size + maskLen, true);
    var out = new Uint8Array(buf);
    var off = 40;
    for (var y = size - 1; y >= 0; y--) {
      var idx = y * size * 4;
      for (var x = 0; x < size; x++) {
        var i = idx + x * 4;
        out[off++] = pixels[i + 2];
        out[off++] = pixels[i + 1];
        out[off++] = pixels[i];
        out[off++] = pixels[i + 3];
      }
    }
    var maskBase = 40 + rowBytes * size;
    for (var row = 0; row < size; row++) {
      var my = size - 1 - row;
      var mOff = maskBase + row * maskRow;
      for (var mx = 0; mx < size; mx++) {
        var alpha = pixels[(my * size + mx) * 4 + 3];
        if (alpha < 128) out[mOff + (mx >> 3)] |= (0x80 >> (mx & 7));
      }
    }
    return out;
  }

  async function encodeIcoBlob(img) {
    var w0 = img.naturalWidth || img.width || 0;
    var h0 = img.naturalHeight || img.height || 0;
    if (!w0 || !h0) throw new Error('无法读取图片尺寸');
    var sizes = [16, 32, 48, 64, 128, 256];
    var frames = [];
    for (var si = 0; si < sizes.length; si++) {
      var sz = sizes[si];
      var canvas = document.createElement('canvas');
      canvas.width = sz;
      canvas.height = sz;
      var ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, sz, sz);
      var scale = Math.min(sz / w0, sz / h0);
      var dw = Math.max(1, Math.round(w0 * scale));
      var dh = Math.max(1, Math.round(h0 * scale));
      ctx.imageSmoothingEnabled = true;
      try { ctx.imageSmoothingQuality = 'high'; } catch (eSm) {}
      ctx.drawImage(img, Math.floor((sz - dw) / 2), Math.floor((sz - dh) / 2), dw, dh);
      if (sz === 256) {
        var pngBlob = await new Promise(function (resolve, reject) {
          canvas.toBlob(function (b) { if (b) resolve(b); else reject(new Error('ICO 图标编码失败')); }, 'image/png');
        });
        var pngBuf = new Uint8Array(await pngBlob.arrayBuffer());
        frames.push({ size: sz, data: pngBuf });
      } else {
        frames.push({ size: sz, data: buildIcoDibFrame(ctx.getImageData(0, 0, sz, sz), sz) });
      }
    }
    var count = frames.length;
    var headerSize = 6 + 16 * count;
    var total = headerSize;
    for (var fi = 0; fi < count; fi++) total += frames[fi].data.length;
    var outBuf = new Uint8Array(total);
    var dv = new DataView(outBuf.buffer);
    dv.setUint16(0, 0, true);
    dv.setUint16(2, 1, true);
    dv.setUint16(4, count, true);
    var dirOff = 6;
    var dataOff = headerSize;
    for (var i = 0; i < count; i++) {
      var fr = frames[i];
      var dim = fr.size >= 256 ? 0 : fr.size;
      outBuf[dirOff] = dim;
      outBuf[dirOff + 1] = dim;
      outBuf[dirOff + 2] = 0;
      outBuf[dirOff + 3] = 0;
      dv.setUint16(dirOff + 4, 1, true);
      dv.setUint16(dirOff + 6, 32, true);
      dv.setUint32(dirOff + 8, fr.data.length, true);
      dv.setUint32(dirOff + 12, dataOff, true);
      outBuf.set(fr.data, dataOff);
      dataOff += fr.data.length;
      dirOff += 16;
    }
    return new Blob([outBuf], { type: 'image/x-icon' });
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
    if (targetKey === 'ico') {
      var icoBlob = await encodeIcoBlob(img);
      return { blob: icoBlob, fileName: baseName(state.name) + '.ico' };
    }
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
            '<div class="fc-ws-switches">' +
              '<div class="fc-switch-row fc-switch-small" id="fc-switch-ws-row">' +
                '<span>启用直接转化</span>' +
                '<label class="switch"><input type="checkbox" id="fc-direct-ws"><span class="slider"></span></label>' +
              '</div>' +
              '<div class="fc-switch-row fc-switch-small" id="fc-saveas-row-ws" style="display:none;">' +
                '<span>另存其他目录</span>' +
                '<label class="switch"><input type="checkbox" id="fc-saveas-toggle"><span class="slider"></span></label>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="fc-direct-area" id="fc-direct-area" style="display:none;"></div>' +
          '<div class="fc-ws-grid" id="fc-ws-grid">' +
            '<div class="fc-left-col" id="fc-left"></div>' +
            '<aside class="fc-right-col" id="fc-right"></aside>' +
          '</div>' +
        '</div>' +
        '<div class="fc-boom-layer" id="fc-boom-layer"></div>' +
        '<input type="file" id="fc-file-input" style="display:none" multiple accept=".png,.jpg,.jpeg,.webp,.bmp,.gif,.ico,.svg,.avif,.mp3,.wav,.ogg,.oga,.opus,.flac,.m4a,.aac,.weba,.txt,.text,.csv,.tsv,.json,.xml,.md,.html,.htm,.log,.ini,.cfg,.conf,.yml,.yaml,.js,.css,.py,.c,.h,.cpp,.java,.bat,.cmd,.ps1,.sh,.srt,.ass,.doc,.docx,.rtf,.pdf,.xlsx,.xls,.zip,.7z,.rar,.tar,.tar.gz,.tgz,.tar.xz,.txz,.tar.bz2,.tbz2,.tbz,.tar.zst,.tzst,.gz,.bz2,.xz,.zst,.lzma,.lzma86,.cab,.zipx,.001,.jar,.war,.apk,.xpi,.ipa,.odt,.ods,.epub,.appx,.ttf,.otf,.woff,.woff2">' +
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
    syncSaveAsUI();
  }
  function syncSaveAsUI() {
    var row = el('fc-saveas-row-ws');
    if (row) row.style.display = directMode ? 'none' : '';
    var cb = el('fc-saveas-toggle');
    if (cb) cb.checked = !!state.saveAsOther;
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
      state.directDone = false;
      syncDirectUI();
      if (state.mode === 'multi' || state.file) renderWs();
    }
    var a = el('fc-direct-empty'), b = el('fc-direct-ws');
    if (a) a.addEventListener('change', onSwitchChange);
    if (b) b.addEventListener('change', onSwitchChange);
    var savT = el('fc-saveas-toggle');
    if (savT) savT.addEventListener('change', function () {
      state.saveAsOther = !!savT.checked;
      try { localStorage.setItem('formatConvert.saveAsOther', state.saveAsOther ? '1' : '0'); } catch (e3) {}
    });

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
          '<div class="fc-cfg-hint">PNG / WebP / ICO 保留透明通道；JPG / BMP 无透明通道，透明区域将填充上述颜色。GIF 仅取首帧，SVG / ICO 会先栅格化为像素图。输出 ICO 会生成 16 / 32 / 48 / 64 / 128 / 256 多尺寸图标（按比例居中，透明底）。</div>' +
        '</div>';
    } else if (cat === 'audio' || cat === 'video') {
      var isVid = cat === 'video';
      html +=
        '<div class="fc-panel">' +
          '<div class="fc-panel-title">' + (isVid ? '视频预览' : '音频预览') + '</div>' +
          (isVid
            ? buildInlineVideoPlayerHTML()
            : '<audio id="fc-audio-preview" class="fc-audio" controls preload="metadata" src="' + state.previewUrl + '"></audio>') +
          '<div class="fc-img-info" id="fc-media-info">' + esc(state.meta.durationText || '') + '</div>' +
        '</div>' +
        '<div class="fc-panel">' +
          '<div class="fc-panel-title">配置</div>' +
          '<div class="fc-cfg-row"><label>输出采样率（音频）</label>' +
            buildFcDdHTML('audio-rate', [
              { val: '44100', label: '44100 Hz（CD 标准）' },
              { val: '48000', label: '48000 Hz（视频常用）' },
              { val: '0', label: '保持原始采样率' }
            ], state.audioRate || 0) +
          '</div>' +
          '<div class="fc-cfg-row"><label>音频码率（MP3 / M4A / AAC）</label>' +
            buildFcDdHTML('audio-bitrate', [
              { val: '128', label: '128 kbps' },
              { val: '192', label: '192 kbps' },
              { val: '320', label: '320 kbps' }
            ], state.audioBitrate || 192) +
          '</div>' +
          '<div class="fc-cfg-hint">' + (isVid
            ? '视频默认导出 H.264 + AAC（CRF 23）；webm 为 VP9 + Opus；选择音频格式则只保留声音。转换由 ffmpeg 完成，首次使用若缺少组件会自动下载（约 29MB，国内镜像）。'
            : '音频支持 MP3 / WAV / FLAC / OGG / Opus / M4A / AAC 互转；WAV 为 16-bit PCM，FLAC 无损。转换由 ffmpeg 完成，首次使用若缺少组件会自动下载（约 29MB，国内镜像）。') +
          '</div>' +
        '</div>';
    } else if (cat === 'font') {
      html +=
        '<div class="fc-panel">' +
          '<div class="fc-panel-title">字体预览</div>' +
          (state.meta.fontError
            ? '<div class="fc-hint-box">' + esc(state.meta.fontError) + '</div>'
            : '<div class="fc-font-preview" id="fc-font-preview">' +
                '<div class="fc-font-big">作业上传系统 AaBbCc 123</div>' +
                '<div class="fc-font-mid">中文字体预览 0123456789 ABCDEFGHIJKLMNOPQRSTUVWXYZ</div>' +
                '<div class="fc-font-small">abcdefghijklmnopqrstuvwxyz ，。！？（）【】《》</div>' +
              '</div>') +
          '<div class="fc-img-info">' + esc((state.ext || '').toLowerCase()) + ' · ' + fmtSize(state.size) + (state.meta.fontFamily ? ' · 浏览器预览' : (state.meta.fontError ? ' · 无法预览' : '')) + '</div>' +
          '<div class="fc-cfg-hint">字体格式仅改变封装与压缩方式，字形内容不变；TTF（glyf 轮廓）可输出 ttf / woff / woff2，OTF（CFF 轮廓）可输出 otf / woff / woff2，两种轮廓之间不能直接互换。</div>' +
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
          '<div class="fc-supported">当前支持：<br>图片：png / jpg / jpeg / webp / bmp / gif / ico / svg / avif（输出 png / jpg / webp / bmp / ico）<br>字体：ttf / otf / woff / woff2（TTF 输出 ttf/woff/woff2，OTF 输出 otf/woff/woff2，轮廓间不互换）<br>音频：mp3 / wav / ogg / opus / flac / m4a / aac / wma / ac3 / aiff / amr（输出 mp3 / wav / flac / ogg / opus / m4a / aac）<br>视频：mp4 / mov / mkv / webm / avi / flv / wmv / ts / mpg / 3gp 等（输出 mp4 / mkv / mov / webm / avi / flv / ts，也可提取音频）<br>文本：txt / csv / json / xml / md / html / 日志 / 配置 / 代码文件（输出 utf-8 / gbk / utf-16le，以及 docx / doc / pdf）<br>文档/PDF：doc / docx / rtf / pdf 互转<br>表格：csv / tsv / xlsx / xls 互转<br>压缩包：zip / 7z / rar / tar / tar.gz / tar.xz / tar.bz2 / tar.zst / gz / bz2 / xz / zst / lzma / cab / zipx / jar / apk / odt / epub 等（rar / cab / lzma / zipx / 分卷等仅输入解压）<br>该文件仍可在右侧「转成压缩包」。</div>' +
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
      body += '<div class="fc-direct-hint"><i class="fa-solid fa-hand-pointer"></i>点击上方格式卡片立即开始转化；保存位置由顶部「另存其他目录」开关决定。</div>';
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
    var dds = document.querySelectorAll('.fc-dd');
    for (var di = 0; di < dds.length; di++) {
      (function (dd) {
        var key = dd.getAttribute('data-dd');
        var btn = dd.querySelector('.fc-dd-btn');
        var menu = dd.querySelector('.fc-dd-menu');
        if (btn) btn.addEventListener('click', function (e) {
          e.stopPropagation();
          var wasOpen = dd.classList.contains('open');
          closeAllFcDd();
          if (!wasOpen) dd.classList.add('open');
        });
        if (menu) menu.addEventListener('click', function (e) {
          var opt = e.target && e.target.closest ? e.target.closest('.fc-dd-opt') : null;
          if (!opt) return;
          e.stopPropagation();
          applyFcDdValue(dd, key, opt.getAttribute('data-val'), opt.textContent);
          dd.classList.remove('open');
        });
      })(dds[di]);
    }
    var ta = el('fc-text-edit');
    if (ta) ta.addEventListener('input', function () {
      state.textContent = ta.value;
      var stat = el('fc-text-stat');
      if (stat) stat.textContent = ta.value.length + ' 字符';
    });
    if (state.category === 'video') bindVideoPlayer();
    var fpv = el('fc-font-preview');
    if (fpv && state.meta.fontFamily) fpv.style.fontFamily = '"' + state.meta.fontFamily + '"';
    var mel = el('fc-audio-preview');
    if (mel) {
      var fillMediaMeta = function () {
        var info = el('fc-media-info');
        if (!info || state.meta.durationText) return;
        if (!(isFinite(mel.duration) && mel.duration > 0)) return;
        var parts = ['时长 ' + fmtDuration(mel.duration)];
        if (state.category === 'video' && mel.videoWidth) parts.push(mel.videoWidth + ' × ' + mel.videoHeight);
        parts.push('源格式 ' + (state.ext || '').toLowerCase());
        info.textContent = parts.join(' · ');
      };
      mel.addEventListener('loadedmetadata', fillMediaMeta);
    }
  }

  function updateStatusForMode() {
    if (state.busy) return;
    var isList = state.mode === 'multi';
    if (!isList && !state.file) return;
    if (isList) {
      if (!state.files.length) { setStatus('请添加要打包的文件', ''); return; }
      setStatus(directMode ? '直接转化已开启：点击压缩格式立即在第一个文件所在目录生成压缩包' : '点击右侧压缩格式立即开始转换', '');
      return;
    }
    if (state.category === 'archive') {
      setStatus(directMode ? '直接转化已开启：点击压缩格式立即在原文件目录生成压缩包' : '点击右侧压缩格式立即开始转换', '');
      return;
    }
    if (!targetList().length) {
      setStatus(state.category === 'other' ? '该文件类型暂不支持直接转换，可转成压缩包' : '', '');
      return;
    }
    setStatus(directMode ? '直接转化已开启：点击上方格式立即在原文件目录生成文件' : '点击右侧格式立即开始转换', '');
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
  function buildDirectAreaHTML() {
    var cat = state.category;
    var icon = CAT_ICON[cat] || 'fa-file';
    var html = '<div class="fc-direct-card">';
    html += '<div class="fc-direct-file">' +
      '<span class="fc-direct-ico"><i class="fa-solid ' + icon + '"></i></span>' +
      '<div class="fc-direct-meta"><div class="fc-direct-name">' + esc(state.name) + '</div>' +
      '<div class="fc-direct-sub">' + fmtSize(state.size) + ' · ' + esc(((state.displayExt || state.ext) || '未知').toLowerCase()) + ' · ' + (CAT_LABEL[cat] || '') + '</div></div>' +
      '</div>';
    if (cat !== 'archive') {
      var targets = targetList();
      if (cat === 'other') {
        html += '<div class="fc-hint-box">该文件类型暂不支持直接转换，但可以将其打包为压缩包（见下方）。</div>';
      } else if (targets.length) {
        html += '<div class="fc-direct-sec-title">转换为</div>';
        html += '<div class="fc-fmt-grid fc-big-grid">' + cardsHTML(targets, {}) + '</div>';
      }
      html += '<div class="fc-pack-title"><i class="fa-solid fa-file-zipper"></i>转成压缩包</div>';
      html += '<div class="fc-fmt-grid fc-big-grid fc-pack-grid">' + cardsHTML(packTargetsForState(), { pack: true }) + '</div>';
    } else {
      html += '<div class="fc-pack-title fc-direct-first-title"><i class="fa-solid fa-file-zipper"></i>转成压缩包</div>';
      html += '<div class="fc-fmt-grid fc-big-grid fc-pack-grid">' + cardsHTML(packTargetsForState(), { pack: true }) + '</div>';
      if (state.ext === 'rar') html += '<div class="fc-cfg-hint">rar 仅支持作为输入解压后转换为其他格式（无法生成 rar 压缩包）。</div>';
    }
    html += '<div class="fc-direct-hint"><i class="fa-solid fa-bolt"></i>已开启直接转化：点击上方格式立即在原文件目录生成结果（不覆盖原文件，重名自动追加序号）。</div>';
    html += '<div class="fc-status" id="fc-status"></div><div id="fc-result"></div></div>';
    return html;
  }

  function updateTitle() {
    var tw = document.querySelector('.fc-ws-title');
    var hd = document.querySelector('.fc-ws-head');
    if (!tw) return;
    if (directMode && state.directDone) {
      tw.textContent = '转化完成';
      tw.classList.add('fc-title-done');
      if (hd) hd.classList.add('fc-head-done');
    } else {
      tw.textContent = '作业上传系统 文件格式转化工具';
      tw.classList.remove('fc-title-done');
      if (hd) hd.classList.remove('fc-head-done');
    }
  }

  function launchFireworks() {
    var layer = el('fc-boom-layer');
    if (!layer) return;
    var wrap = document.createElement('div');
    wrap.className = 'fc-boom';
    var colors = ['#ff5f5f', '#ffb347', '#ffe066', '#7ee081', '#5fb8ff', '#c07fff', '#ff9ff3'];
    var W = window.innerWidth || 1366;
    var H = window.innerHeight || 768;
    var sx = Math.max(4, Math.min(12, W / 160));
    var sy = Math.max(4, Math.min(12, H / 85));
    var pSiz = Math.max(8, Math.min(15, Math.min(sx, sy) * 1.8));
    for (var i = 0; i < 36; i++) {
      var p = document.createElement('span');
      p.style.position = 'absolute';
      p.style.left = '50%';
      p.style.bottom = '0px';
      p.style.width = pSiz + 'px';
      p.style.height = pSiz + 'px';
      p.style.marginLeft = (-pSiz / 2) + 'px';
      p.style.borderRadius = '50%';
      p.style.background = colors[i % colors.length];
      p.style.opacity = '1';
      wrap.appendChild(p);
      var side = Math.random() < 0.5 ? -1 : 1;
      var T = 1600 + Math.random() * 700;
      var up = (24 + Math.random() * 34) * sy;
      var fall = (14 + Math.random() * 20) * sy;
      var vx = side * (26 + Math.random() * 44) / T * sx;
      var vy = 2 * up / T * (1 + Math.sqrt(1 + fall / up));
      var g = vy * vy / (2 * up);
      var kfs = [];
      for (var j = 0; j <= 24; j++) {
        var tj = j / 24;
        var X = vx * tj * T;
        var Y = vy * tj * T - 0.5 * g * tj * tj * T * T;
        kfs.push({ transform: 'translate(' + X.toFixed(1) + 'px,' + (-Y).toFixed(1) + 'px)', opacity: tj < 0.8 ? 1 : Math.max(0, 1 - (tj - 0.8) / 0.2), offset: tj });
      }
      try { if (p.animate) p.animate(kfs, { duration: T, delay: Math.random() * 240, easing: 'linear', fill: 'forwards' }); }
      catch (eFw) {}
    }
    layer.appendChild(wrap);
    setTimeout(function () { if (wrap.parentNode) wrap.parentNode.removeChild(wrap); }, 2600);
  }

  function onDirectSuccess() {
    if (!directMode) return;
    state.directDone = true;
    updateTitle();
    launchFireworks();
  }

  function renderWs() {
    var em = el('fc-empty'), ws = el('fc-workspace');
    if (em) em.style.display = 'none';
    if (ws) ws.style.display = '';
    var isDirectSingle = directMode && state.mode !== 'multi' && !!state.file;
    var grid = el('fc-ws-grid'), da = el('fc-direct-area');
    if (isDirectSingle) {
      if (grid) grid.style.display = 'none';
      if (da) {
        da.style.display = '';
        da.innerHTML = buildDirectAreaHTML();
        bindDirectArea();
      }
      renderResult();
      updateTitle();
      updateStatusForMode();
      return;
    }
    if (da) { da.style.display = 'none'; da.innerHTML = ''; }
    if (grid) grid.style.display = '';
    renderLeft();
    var rw = el('fc-right');
    if (rw) {
      rw.innerHTML = buildRightHTML();
      bindRight();
      renderResult();
    }
    updateTitle();
    updateStatusForMode();
  }

  function handleCardAreaClick(e) {
    var target = e.target;
    if (!target || !target.closest) return;
    var card = target.closest('.fc-fmt-card');
    if (card && !card.disabled) {
      var key = card.getAttribute('data-key');
      if (!key) return;
      ensureIdleThen(function () {
        var isPack = card.getAttribute('data-pack') === '1' || isPackKey(key);
        state.selectedTarget = key;
        if (isPack) runPack(key); else runConversion(key);
      });
      return;
    }
    var startBtn = target.closest('#fc-start-btn');
    if (startBtn && !startBtn.disabled) {
      if (!state.selectedTarget) return;
      var selKey = state.selectedTarget;
      ensureIdleThen(function () {
        if (isPackKey(selKey)) runPack(selKey);
        else runConversion(selKey);
      });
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
  }

  function bindRight() {
    var rw = el('fc-right');
    if (!rw || rw._fcBound) return;
    rw._fcBound = true;
    rw.addEventListener('click', handleCardAreaClick);
  }

  function bindDirectArea() {
    var da = el('fc-direct-area');
    if (!da || da._fcBound) return;
    da._fcBound = true;
    da.addEventListener('click', handleCardAreaClick);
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
    if (state.busy) { ensureIdleThen(function () { loadFiles(arr); }); return; }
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

  function buildFcDdHTML(key, options, curVal) {
    var curStr = String(curVal);
    var curLabel = '';
    var optsHtml = options.map(function (o) {
      var selected = String(o.val) === curStr;
      if (selected) curLabel = o.label;
      return '<button type="button" class="fc-dd-opt' + (selected ? ' active' : '') + '" data-val="' + esc(o.val) + '">' + esc(o.label) + '</button>';
    }).join('');
    if (!curLabel) curLabel = options[0] ? options[0].label : '';
    return '<div class="fc-dd" data-dd="' + key + '">' +
      '<button type="button" class="fc-dd-btn"><span class="fc-dd-val">' + esc(curLabel) + '</span><i class="fa-solid fa-chevron-down"></i></button>' +
      '<div class="fc-dd-menu">' + optsHtml + '</div>' +
    '</div>';
  }

  function closeAllFcDd() {
    var open = document.querySelectorAll('.fc-dd.open');
    for (var i = 0; i < open.length; i++) open[i].classList.remove('open');
  }

  function applyFcDdValue(dd, key, val, text) {
    var valEl = dd.querySelector('.fc-dd-val');
    if (valEl) valEl.textContent = text || '';
    var opts = dd.querySelectorAll('.fc-dd-opt');
    for (var i = 0; i < opts.length; i++) opts[i].classList.toggle('active', opts[i].getAttribute('data-val') === String(val));
    if (key === 'audio-rate') {
      var rv = parseInt(val, 10);
      state.audioRate = (rv === 44100 || rv === 48000) ? rv : 0;
    } else if (key === 'audio-bitrate') {
      var bv = parseInt(val, 10);
      state.audioBitrate = (bv === 128 || bv === 192 || bv === 320) ? bv : 192;
    }
  }

  function fmtVpTime(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    var t = Math.floor(sec);
    var h = Math.floor(t / 3600);
    var m = Math.floor((t % 3600) / 60);
    var s = t % 60;
    return (h > 0 ? (h + ':' + String(m).padStart(2, '0')) : String(m)) + ':' + String(s).padStart(2, '0');
  }

  function buildInlineVideoPlayerHTML() {
    var rates = [0.5, 0.75, 1, 1.25, 1.5, 2];
    var rateOpts = rates.map(function (r) {
      return '<button type="button" class="vp-rate-option" data-rate="' + r + '">' + r + 'x</button>';
    }).join('');
    return '<div class="fc-vp" id="fc-vp">' +
      '<div class="video-player-screen"><video id="fc-vp-video" playsinline preload="metadata" src="' + state.previewUrl + '"></video></div>' +
      '<div class="video-player-controls">' +
        '<input type="range" class="fc-vp-progress" id="fc-vp-progress" min="0" max="100" value="0" step="any" title="播放进度">' +
        '<div class="video-player-controls-row">' +
          '<div class="video-player-controls-left">' +
            '<button type="button" class="video-player-btn" id="fc-vp-play" title="播放/暂停"><i class="fa-solid fa-play"></i></button>' +
            '<span class="video-player-time"><span id="fc-vp-cur">0:00</span> / <span id="fc-vp-total">0:00</span></span>' +
          '</div>' +
          '<div class="video-player-controls-right">' +
            '<div class="video-player-popup-wrap">' +
              '<button type="button" class="video-player-btn" id="fc-vp-rate" title="播放速度"><i class="fa-solid fa-gauge-high"></i><span id="fc-vp-rate-text">1x</span></button>' +
              '<div class="video-player-popup" id="fc-vp-rate-popup">' + rateOpts + '</div>' +
            '</div>' +
            '<div class="video-player-popup-wrap">' +
              '<button type="button" class="video-player-btn" id="fc-vp-volume" title="音量"><i class="fa-solid fa-volume-high"></i></button>' +
              '<div class="video-player-popup fc-vp-vol-popup" id="fc-vp-vol-popup">' +
                '<i class="fa-solid fa-volume-low"></i>' +
                '<input type="range" class="fc-vp-vol" id="fc-vp-vol" min="0" max="1" step="0.05" value="1" title="音量">' +
              '</div>' +
            '</div>' +
            '<button type="button" class="video-player-btn" id="fc-vp-fullscreen" title="全屏"><i class="fa-solid fa-expand"></i></button>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function bindVideoPlayer() {
    var root = el('fc-vp');
    var v = el('fc-vp-video');
    if (!root || !v) return;
    var prog = el('fc-vp-progress');
    var cur = el('fc-vp-cur'), total = el('fc-vp-total');
    var playBtn = el('fc-vp-play');
    var rateBtn = el('fc-vp-rate'), rateText = el('fc-vp-rate-text'), ratePopup = el('fc-vp-rate-popup');
    var volBtn = el('fc-vp-volume'), volPopup = el('fc-vp-vol-popup'), volSlider = el('fc-vp-vol');
    var fsBtn = el('fc-vp-fullscreen');
    var setPlayIcon = function () {
      var ic = playBtn && playBtn.querySelector('i');
      if (ic) ic.className = 'fa-solid ' + (v.paused ? 'fa-play' : 'fa-pause');
    };
    var updateProg = function () {
      var d = v.duration || 0;
      if (cur) cur.textContent = fmtVpTime(v.currentTime);
      if (total) total.textContent = fmtVpTime(isFinite(d) ? d : 0);
      if (!prog) return;
      if (d > 0) {
        var playedPct = Math.min(100, (v.currentTime / d) * 100);
        prog.value = String(playedPct);
        prog.style.setProperty('--vp-played', playedPct.toFixed(2) + '%');
        var bufEnd = 0;
        try {
          for (var i = 0; i < v.buffered.length; i++) {
            if (v.buffered.start(i) <= v.currentTime && v.buffered.end(i) > bufEnd) bufEnd = v.buffered.end(i);
          }
          if (!bufEnd && v.buffered.length) bufEnd = v.buffered.end(v.buffered.length - 1);
        } catch (eBuf) {}
        prog.style.setProperty('--vp-buffered', Math.min(100, (bufEnd / d) * 100).toFixed(2) + '%');
      }
    };
    var fillInfo = function () {
      var info = el('fc-media-info');
      if (!info || state.meta.durationText) return;
      if (!(isFinite(v.duration) && v.duration > 0)) return;
      var parts = ['时长 ' + fmtDuration(v.duration)];
      if (v.videoWidth) parts.push(v.videoWidth + ' × ' + v.videoHeight);
      parts.push('源格式 ' + (state.ext || '').toLowerCase());
      info.textContent = parts.join(' · ');
    };
    var closePopups = function (except) {
      var open = root.querySelectorAll('.video-player-popup.show');
      for (var i = 0; i < open.length; i++) if (open[i] !== except) open[i].classList.remove('show');
    };
    v.addEventListener('loadedmetadata', function () { updateProg(); fillInfo(); });
    v.addEventListener('durationchange', updateProg);
    v.addEventListener('timeupdate', updateProg);
    v.addEventListener('progress', updateProg);
    v.addEventListener('play', setPlayIcon);
    v.addEventListener('pause', setPlayIcon);
    v.addEventListener('ended', setPlayIcon);
    v.addEventListener('volumechange', function () {
      var ic = volBtn && volBtn.querySelector('i');
      if (ic) ic.className = 'fa-solid ' + (v.muted || v.volume === 0 ? 'fa-volume-xmark' : (v.volume < 0.5 ? 'fa-volume-low' : 'fa-volume-high'));
      if (volSlider) volSlider.value = String(v.muted ? 0 : v.volume);
    });
    v.addEventListener('click', function () {
      if (v.paused) { var pp = v.play(); if (pp && pp.catch) pp.catch(function () {}); }
      else v.pause();
    });
    if (playBtn) playBtn.addEventListener('click', function () {
      if (v.paused) { var pp = v.play(); if (pp && pp.catch) pp.catch(function () {}); }
      else v.pause();
    });
    if (prog) prog.addEventListener('input', function () {
      var d = v.duration || 0;
      if (d <= 0) return;
      var pct = parseFloat(prog.value) || 0;
      v.currentTime = pct / 100 * d;
      prog.style.setProperty('--vp-played', pct + '%');
    });
    if (ratePopup) ratePopup.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.vp-rate-option') : null;
      if (!b) return;
      var r = parseFloat(b.getAttribute('data-rate')) || 1;
      v.playbackRate = r;
      if (rateText) rateText.textContent = r + 'x';
      ratePopup.classList.remove('show');
    });
    if (rateBtn) rateBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      closePopups(ratePopup);
      if (ratePopup) ratePopup.classList.toggle('show');
    });
    if (volBtn) volBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      closePopups(volPopup);
      if (volPopup) volPopup.classList.toggle('show');
    });
    if (volPopup) volPopup.addEventListener('click', function (e) { e.stopPropagation(); });
    if (volSlider) volSlider.addEventListener('input', function () {
      var val = parseFloat(volSlider.value) || 0;
      v.volume = val;
      v.muted = val === 0;
    });
    if (fsBtn) fsBtn.addEventListener('click', function () {
      try {
        if (document.fullscreenElement) document.exitFullscreen();
        else if (root.requestFullscreen) root.requestFullscreen();
      } catch (eFs) {}
    });
    var updateFsIcon = function () {
      var ic = fsBtn && fsBtn.querySelector('i');
      if (ic) ic.className = 'fa-solid ' + (document.fullscreenElement ? 'fa-compress' : 'fa-expand');
    };
    root.addEventListener('fullscreenchange', updateFsIcon);
    root.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('.video-player-popup-wrap')) return;
      closePopups(null);
    });
  }

  function fmtMediaProbeText(p, ext) {
    var parts = [];
    if (p.duration) parts.push('时长 ' + fmtDuration(p.duration));
    if (p.hasVideo && p.width && p.height) parts.push(p.width + ' × ' + p.height);
    if (p.videoCodec) parts.push('视频 ' + String(p.videoCodec).toLowerCase());
    if (p.audioCodec) parts.push('音频 ' + String(p.audioCodec).toLowerCase());
    if (p.sampleRate) parts.push(p.sampleRate + ' Hz');
    if (p.channels) parts.push((p.channels === 1 ? '单声道' : (p.channels === 2 ? '双声道' : p.channels + ' 声道')));
    parts.push('源格式 ' + String(ext || '').toLowerCase());
    return parts.join(' · ');
  }

  async function fetchMediaProbe() {
    if (!state.file || (state.category !== 'audio' && state.category !== 'video')) return;
    var nameAt = state.name, pathAt = state.path, extAt = state.ext, catAt = state.category;
    if (!pathAt || !window.electronAPI || !window.electronAPI.convertProbeMedia) return;
    try {
      var r = await window.electronAPI.convertProbeMedia({ inputPath: pathAt, ext: extAt });
      if (!state.file || state.name !== nameAt || state.category !== catAt) return;
      if (r && r.ok) {
        state.meta.probe = r;
        state.meta.durationText = fmtMediaProbeText(r, extAt);
        var info = el('fc-media-info');
        if (info) info.textContent = state.meta.durationText;
      }
    } catch (e) {}
  }

  async function loadFile(file) {
    if (!file) return;
    if (state.busy) { ensureIdleThen(function () { loadFile(file); }); return; }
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
      } else if (AUDIO_SRC[ext] || VIDEO_SRC[ext]) {
        state.category = VIDEO_SRC[ext] ? 'video' : 'audio';
        if (state.size > 4 * 1024 * 1024 * 1024) throw new Error('音视频文件过大（超过 4GB）');
        state.previewUrl = URL.createObjectURL(file);
      } else if (FONT_SRC[ext]) {
        state.category = 'font';
        if (state.size > 100 * 1024 * 1024) throw new Error('字体文件过大（超过 100MB）');
        state.previewUrl = URL.createObjectURL(file);
        try {
          var headBuf = await file.slice(0, 8).arrayBuffer();
          var hv = new Uint8Array(headBuf);
          var magic4 = String.fromCharCode(hv[0], hv[1], hv[2], hv[3]);
          var flavor = ((hv[4] << 24) | (hv[5] << 16) | (hv[6] << 8) | hv[7]) >>> 0;
          if (magic4 === 'wOFF' || magic4 === 'wOF2') state.meta.fontSfntKind = flavor === 0x4F54544F ? 'otf' : 'ttf';
          else state.meta.fontSfntKind = magic4 === 'OTTO' ? 'otf' : 'ttf';
        } catch (eHead) { state.meta.fontSfntKind = ext === 'otf' ? 'otf' : 'ttf'; }
        try {
          var ffPreview = new FontFace('FcFont_' + Date.now() + '_' + Math.floor(Math.random() * 1e4), 'url("' + state.previewUrl + '")');
          await ffPreview.load();
          document.fonts.add(ffPreview);
          state.meta.fontFamily = ffPreview.family;
        } catch (eFont) {
          state.meta.fontError = '浏览器无法加载该字体预览（不影响转换）';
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
      if (state.category === 'audio' || state.category === 'video') fetchMediaProbe();
      if (state.category === 'doc' || state.category === 'pdf' || state.category === 'sheet') fetchPreview();
    } catch (err) {
      state.error = (err && err.message) || String(err);
      renderWs();
      if (state.category !== 'other') setStatus(state.error, 'err');
    }
  }

  /* ============ 任务中断 / 开始提示 ============ */
  var opSeq = 0;
  var activeAbort = null;
  var pendingBusyAction = null;

  function plannedOutputName(inName, targetKey) {
    var nm = String(inName || state.name || '');
    var key = String(targetKey || '');
    if (state.category === 'text' && TEXT_SUFFIX[key]) {
      var ext = state.ext ? ('.' + state.ext) : '.txt';
      return baseName(nm) + '_' + TEXT_SUFFIX[key] + ext;
    }
    return baseName(nm) + '.' + key;
  }

  function notifyConvertStart(inName, outName) {
    try {
      if (typeof window.showToast === 'function') window.showToast('开始转化', inName + ' -> ' + outName, 'info', 3000, false);
      else notify('开始转化', inName + ' -> ' + outName, 'info');
    } catch (e) {}
  }

  function abortCurrentOperation() {
    opSeq++;
    var fn = activeAbort;
    activeAbort = null;
    state.busy = false;
    state.mediaJobId = '';
    state.mediaTargetName = '';
    var root = el('fc-root');
    if (root) root.classList.remove('fc-busy');
    var startBtn = el('fc-start-btn');
    if (startBtn) startBtn.disabled = false;
    if (fn) { try { fn(); } catch (e) {} }
    setStatus('已结束上一个操作', '');
  }

  function ensureIdleThen(action) {
    if (!state.busy) { action(); return; }
    pendingBusyAction = action;
    var triggerAbort = function () {
      var act = pendingBusyAction;
      pendingBusyAction = null;
      abortCurrentOperation();
      if (act) setTimeout(function () { try { act(); } catch (e) {} }, 30);
    };
    try {
      if (typeof window.showToast === 'function') {
        window.showToast('上一个任务仍在转化，请稍后...', '可点击下方按钮结束当前任务并开始新的转化', 'warning', 5000, false, { text: '结束上一个操作', callback: triggerAbort });
      } else if (window.confirm('上一个任务仍在转化，请稍后...')) {
        triggerAbort();
      }
    } catch (e) {}
  }

  /* ============ 主进程转换 ============ */
  async function executeMainConversion(payload, t) {
    var myOp = ++opSeq;
    activeAbort = null;
    var baseIn = payload.name || state.name || (state.files[0] && state.files[0].name) || '文件';
    var inDisplay = (state.mode === 'multi' && state.files.length > 1) ? (baseIn + ' 等 ' + state.files.length + ' 个文件') : baseIn;
    notifyConvertStart(inDisplay, plannedOutputName(baseIn, payload.target || ''));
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
      if (myOp !== opSeq) return;
      if (res && res.canceled) { setStatus('已取消', ''); return; }
      if (!res || !res.ok) throw new Error((res && res.error) || '转换失败');
      var files = res.files || (res.path ? [{ path: res.path, dir: res.dir, name: res.name, size: res.size }] : []);
      if (!files.length) throw new Error('未生成输出文件');
      state.lastResult = { files: files, path: files[0].path, dir: res.dir, name: files[0].name, size: files[0].size, target: t.name, note: res.note || '' };
      var msg = files.length > 1 ? ('共生成 ' + files.length + ' 个文件') : ('（' + fmtSize(files[0].size) + '）');
      setStatus('转换完成：' + t.name + ' ' + msg, 'ok');
      notify('转换完成', files.length > 1 ? (t.name + ' 已生成 ' + files.length + ' 个文件') : ((files[0].name || '') + ' 已保存到 ' + (files[0].dir || '原文件目录')), 'success');
      onDirectSuccess();
    } catch (e) {
      if (myOp !== opSeq) return;
      var emsg = (e && e.message) || String(e);
      state.error = emsg;
      setStatus('转换失败：' + emsg, 'err');
      notify('转换失败', emsg, 'error');
    } finally {
      if (myOp !== opSeq) return;
      state.busy = false;
      activeAbort = null;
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
      mode: 'source',
      saveAs: (!directMode && state.saveAsOther) ? true : false,
      dir: ''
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
    var mode = 'source';
    var dir = '';
    var saveAs = (!directMode && state.saveAsOther) ? true : false;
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
        saveAs: saveAs,
        dir: dir,
        outPassword: state.packPassword || ''
      };
    } else if (state.category === 'archive') {
      if (!state.path) { setStatus('未获取到文件路径，无法转换', 'err'); return; }
      payload = {
        inputPath: state.path, ext: state.ext, name: state.name, target: targetKey,
        mode: mode, saveAs: saveAs, dir: dir,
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
        saveAs: saveAs,
        dir: dir,
        outPassword: state.packPassword || ''
      };
    }
    return executeMainConversion(payload, t);
  }

  var mediaJobSeq = 0;
  var mediaDownloadingPromise = null;

  async function ensureMediaFfmpegDownload() {
    if (mediaDownloadingPromise) return mediaDownloadingPromise;
    mediaDownloadingPromise = (async function () {
      if (!window.electronAPI || !window.electronAPI.convertMediaDownload) return { ok: false, error: '当前环境不支持下载 ffmpeg 组件' };
      try {
        var r = await window.electronAPI.convertMediaDownload();
        return r || { ok: false, error: '下载 ffmpeg 失败' };
      } catch (e) {
        return { ok: false, error: (e && e.message) || '下载 ffmpeg 失败' };
      }
    })();
    try { return await mediaDownloadingPromise; } finally { mediaDownloadingPromise = null; }
  }

  async function runMediaConversion(targetKey) {
    if (state.busy || !state.file) return;
    var t = findTarget(targetKey);
    if (!t) return;
    if (!state.path) { setStatus('未获取到文件路径，无法转换', 'err'); return; }
    var myOp = ++opSeq;
    state.busy = true;
    state.error = '';
    mediaJobSeq++;
    var jobId = 'mj_' + Date.now() + '_' + mediaJobSeq;
    activeAbort = function () { try { if (window.electronAPI && window.electronAPI.convertMediaCancel) window.electronAPI.convertMediaCancel(jobId); } catch (e) {} };
    state.mediaJobId = jobId;
    state.mediaTargetName = t.name;
    var root = el('fc-root');
    if (root) root.classList.add('fc-busy');
    var startBtn = el('fc-start-btn');
    if (startBtn) startBtn.disabled = true;
    notifyConvertStart(state.name, plannedOutputName(state.name, targetKey));
    setStatus('正在转换为 ' + t.name + '…', 'busy');
    var payload = {
      inputPath: state.path, ext: state.ext, name: state.name,
      category: state.category, target: targetKey,
      audioRate: state.audioRate, audioBitrate: state.audioBitrate,
      duration: (state.meta && state.meta.probe && state.meta.probe.duration) || 0,
      mode: 'source', saveAs: (!directMode && state.saveAsOther) ? true : false, dir: '',
      jobId: jobId
    };
    try {
      if (!window.electronAPI || !window.electronAPI.convertMedia) throw new Error('当前环境不支持该转换');
      var res = await window.electronAPI.convertMedia(payload);
      if (myOp !== opSeq) return;
      if (res && res.needFfmpeg) {
        setStatus('首次转换需要下载 ffmpeg 组件…', 'busy');
        notify('正在下载 ffmpeg', '首次使用音频/视频转换，正在从国内镜像下载组件（约 29MB）', 'info');
        var dl = await ensureMediaFfmpegDownload();
        if (myOp !== opSeq) return;
        if (!dl || !dl.ok) throw new Error((dl && dl.error) || '下载 ffmpeg 失败');
        setStatus('正在转换为 ' + t.name + '…', 'busy');
        res = await window.electronAPI.convertMedia(payload);
        if (myOp !== opSeq) return;
      }
      if (res && res.canceled) { setStatus('已取消', ''); return; }
      if (!res || !res.ok) throw new Error((res && res.error) || '转换失败');
      state.lastResult = { path: res.path, dir: res.dir, name: res.name, size: res.size, target: t.name };
      setStatus('转换完成：' + t.name + '（' + fmtSize(res.size || 0) + '）', 'ok');
      notify('转换完成', (res.name || '') + ' 已保存到 ' + (res.dir || '原文件目录'), 'success');
      onDirectSuccess();
    } catch (e) {
      if (myOp !== opSeq) return;
      var emsg = (e && e.message) || String(e);
      state.error = emsg;
      setStatus('转换失败：' + emsg, 'err');
      notify('转换失败', emsg, 'error');
    } finally {
      if (myOp !== opSeq) return;
      state.busy = false;
      activeAbort = null;
      state.mediaJobId = '';
      state.mediaTargetName = '';
      if (root) root.classList.remove('fc-busy');
      renderResult();
      var newStart = el('fc-start-btn');
      if (newStart) {
        var st2 = state.selectedTarget ? findAnyTarget(state.selectedTarget) : null;
        newStart.disabled = !state.selectedTarget || !!(st2 && st2.needWord && !state.officeWord);
      }
    }
  }

  async function runConversion(targetKey) {
    if (state.busy || !state.file) return;
    if (state.category === 'other') return;
    if (isPackKey(targetKey)) return runPack(targetKey);
    if (state.category === 'audio' || state.category === 'video') return runMediaConversion(targetKey);
    if (state.category === 'doc' || state.category === 'pdf' || state.category === 'sheet' || (state.category === 'text' && (targetKey === 'docx' || targetKey === 'doc' || targetKey === 'pdf'))) {
      return runDocumentConversion(targetKey);
    }
    var t = findTarget(targetKey);
    if (!t) return;
    var myOp = ++opSeq;
    activeAbort = null;
    state.busy = true;
    state.error = '';
    var root = el('fc-root');
    if (root) root.classList.add('fc-busy');
    var startBtn = el('fc-start-btn');
    if (startBtn) startBtn.disabled = true;
    var slowHint = (state.category === 'font' && targetKey === 'woff2') ? '（woff2转化逻辑较复杂，请耐心等待）' : '';
    notifyConvertStart(state.name, plannedOutputName(state.name, targetKey));
    setStatus('正在转换为 ' + t.name + '…' + slowHint, 'busy');
    try {
      var outData = null, outName = '';
      if (state.category === 'image') {
        var ri = await convertImage(targetKey);
        if (myOp !== opSeq) return;
        outName = ri.fileName;
        var ab = await ri.blob.arrayBuffer();
        if (myOp !== opSeq) return;
        outData = new Uint8Array(ab);
      } else if (state.category === 'font') {
        if (!window.electronAPI || !window.electronAPI.convertFont) throw new Error('当前环境不支持字体转换');
        var fontJobId = 'fj_' + Date.now() + '_' + myOp;
        activeAbort = function () { try { if (window.electronAPI && window.electronAPI.convertFontCancel) window.electronAPI.convertFontCancel(fontJobId); } catch (e) {} };
        var rf = await window.electronAPI.convertFont({ inputPath: state.path || '', ext: state.ext, name: state.name, target: targetKey, jobId: fontJobId });
        if (myOp !== opSeq) return;
        if (!rf || !rf.ok) throw new Error((rf && rf.error) || '字体转换失败');
        outData = base64ToBytes(rf.base64);
        outName = baseName(state.name) + '.' + targetKey;
      } else if (state.category === 'text') {
        var rt = await convertText(targetKey);
        if (myOp !== opSeq) return;
        outName = rt.fileName;
        outData = rt.bytes;
      }
      if (myOp !== opSeq) return;
      if (!outData) throw new Error('未生成输出数据');
      if (!window.electronAPI || !window.electronAPI.convertSaveFile) throw new Error('当前环境不支持保存文件');
      var saveAsFlag = (!directMode && state.saveAsOther) ? true : false;
      var res = await window.electronAPI.convertSaveFile({
        fileName: outName,
        data: outData,
        mode: 'source',
        saveAs: saveAsFlag,
        dir: '',
        inputPath: state.path || ''
      });
      if (myOp !== opSeq) return;
      if (res && res.canceled) { setStatus('已取消', ''); return; }
      if (!res || !res.ok) throw new Error((res && res.error) || '保存失败');
      state.lastResult = { path: res.path, dir: res.dir, name: res.name, size: res.size, target: t.name };
      setStatus('转换完成：' + t.name + '（' + fmtSize(res.size || outData.length) + '）', 'ok');
      notify('转换完成', (res.name || outName) + ' 已保存到 ' + (res.dir || '原文件目录'), 'success');
      onDirectSuccess();
    } catch (e) {
      if (myOp !== opSeq) return;
      var msg = (e && e.message) || String(e);
      state.error = msg;
      setStatus('转换失败：' + msg, 'err');
      notify('转换失败', msg, 'error');
    } finally {
      if (myOp !== opSeq) return;
      state.busy = false;
      activeAbort = null;
      if (root) root.classList.remove('fc-busy');
      renderResult();
      var newStart = el('fc-start-btn');
      if (newStart) {
        var st2 = state.selectedTarget ? findAnyTarget(state.selectedTarget) : null;
        newStart.disabled = !state.selectedTarget || !!(st2 && st2.needWord && !state.officeWord);
      }
    }
  }

  try {
    if (window.electronAPI && window.electronAPI.onMediaProgress) {
      window.electronAPI.onMediaProgress(function (d) {
        if (!d || !state.busy || !state.mediaTargetName || state.mediaJobId !== d.jobId) return;
        var pct = (typeof d.percent === 'number') ? (' ' + d.percent + '%') : '';
        setStatus('正在转换为 ' + state.mediaTargetName + '…' + pct, 'busy');
      });
    }
  } catch (eP1) {}
  try {
    if (window.electronAPI && window.electronAPI.onMediaDownloadProgress) {
      window.electronAPI.onMediaDownloadProgress(function (d) {
        if (!state.busy || !d) return;
        if (d.phase === 'download') {
          var pct = (typeof d.percent === 'number') ? (' ' + Math.round(d.percent) + '%') : '';
          setStatus('正在下载 ffmpeg 组件…' + pct + '（国内镜像）', 'busy');
        } else if (d.phase === 'extract') {
          setStatus('下载完成，正在解压 ffmpeg 组件…', 'busy');
        } else if (d.phase === 'done') {
          setStatus('ffmpeg 组件准备完成', 'busy');
        } else if (d.note) {
          setStatus('正在下载 ffmpeg 组件… ' + d.note, 'busy');
        }
      });
    }
  } catch (eP2) {}

  try {
    document.addEventListener('click', function () { closeAllFcDd(); });
  } catch (eDd0) {}

  window.openFormatConvert = function (files) {
    resetState();
    try { if (window.playSoundFx) window.playSoundFx('dialogIn'); } catch (e) {}
    renderShell();
    try {
      if (window.electronAPI && window.electronAPI.convertCheckOffice) {
        window.electronAPI.convertCheckOffice().then(function (r) {
          var ok = !!(r && r.ok !== false && r.word);
          if (state.officeWord !== ok) {
            state.officeWord = ok;
            if (state.file || state.mode === 'multi') renderWs();
          }
        }).catch(function () {});
      }
    } catch (e) {}
    try {
      if (files && files.length) {
        var arr = Array.prototype.slice.call(files);
        setTimeout(function () { loadFiles(arr); }, 0);
      }
    } catch (eF) {}
  };
  window.openFormatConvertWithFiles = function (files) {
    window.openFormatConvert(files);
  };
})();
