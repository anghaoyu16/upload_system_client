const { app, BrowserWindow, ipcMain, dialog, Tray, Menu, nativeImage, session, protocol, safeStorage, shell, screen, clipboard, webContents, net } = require('electron');
process.on('uncaughtException', function (e) {
  if (e && /ENOSPC|no space left/i.test(e.message || '')) {
    try { dialog.showMessageBox({ type: 'error', title: '空间不足', message: '磁盘可用空间不足', detail: '无法继续写入文件，请清理所在磁盘获取更多空间后重试。', buttons: ['确定'] }); } catch (e2) {}
  }
});
const path = require('path');
const fs = require('fs');
const http = require('http');
const { startXxtOfficialServer } = require('./js/xxt_official_server');
const https = require('https');
const { exec, spawn, execFile } = require('child_process');
const pty = require('@homebridge/node-pty-prebuilt-multiarch');
const crypto = require('crypto');
const { installForge } = require('./js/minecraft_install/forge_install');
const { parseModrinthPack, installModrinthPack } = require('./js/minecraft_install/modpack_install');
const { createModDownloader } = require('./js/minecraft_install/mod_downloader');
const formatOffice = require('./js/convert_tools/format_office');
const archiveTool = require('./js/convert_tools/archive_tool');
const mediaConvert = require('./js/convert_tools/media_convert');
const fontConvert = require('./js/convert_tools/font_convert');
const vpnController = require('./js/net_tools/vpn_controller');
const ssCapture = require('./js/convert_tools/screenshot_capture');
const recNative = require('./record_native_capture');
const { createRecordEncoder } = require('./record_encoder');
const os = require('os');
const llamaManager = require('./js/llm_tool/llama_manager');

let mainWindow = null;
llamaManager.registerIpc(ipcMain, () => mainWindow);
let progressWindow = null;
let xxtLoginWindow = null;
let callWindow = null;   // 来电窗口
let childSession = null;   // 桌面分身子会话进程
let xxtSession = null;  // 学习通专用 session
const xxtWebContentsIds = new Set();  // 追踪学习通 webview 的 webContents ID
const homeBrowserWcIds = new Set();  // 追踪自定义主页浏览器卡片 webview 的 webContents ID
let currentDownloadReq = null;
let currentDownloadAbort = null;
let scanInterval = null;
let tray = null;
let trayPanelWindow = null;
let isQuitting = false;          // 退出标志
let escHideEnabled = true;      // ESC隐藏窗口到托盘
let isDeveloper = false;        // 开发者模式
let globalShortcutEnabled = true; // 全局快捷键
let currentZoomPercent = 100;   // 当前页面缩放百分比（同步个性化>无障碍>页面缩放）
const ZOOM_MIN = 20, ZOOM_MAX = 150, ZOOM_STEP = 10;
let updateInstallerPath = null;  // 待安装的更新包路径
let currentBg = null; // 存储当前背景信息
let commandPollInterval = null;
let backgroundData = { url: null, type: null, filePath: null };
let splashData = { url: null, filePath: null };
const iconv = require('iconv-lite');
let shouldShowWindow = true;

// 客户端配置文件（根目录 config.json）
const CLIENT_CONFIG_PATH = path.join(__dirname, 'config.json');
function loadClientConfig() {
    try {
        if (fs.existsSync(CLIENT_CONFIG_PATH)) {
            return JSON.parse(fs.readFileSync(CLIENT_CONFIG_PATH, 'utf-8'));
        }
    } catch (e) {
        console.error('[Main] 读取客户端配置文件失败:', e.message);
    }
    return {};
}
const clientConfig = loadClientConfig();
if (clientConfig.forceDeveloper === true) isDeveloper = true;
const UPDATE_HOST = String(clientConfig.updateHost || '').replace(/\/+$/, '');

// 透明背景(实验性)配置
const acrylicConfigPath = path.join(app.getPath('userData'), 'acrylic-config.json');
function loadAcrylicConfig() {
    try {
        if (fs.existsSync(acrylicConfigPath)) {
            return JSON.parse(fs.readFileSync(acrylicConfigPath, 'utf-8')).enabled === true;
        }
    } catch (e) {}
    return false;
}
function saveAcrylicConfig(enabled) {
    fs.writeFileSync(acrylicConfigPath, JSON.stringify({ enabled: !!enabled }));
}
let acrylicEnabled = loadAcrylicConfig();

// 高性能模式配置
const highPerfConfigPath = path.join(app.getPath('userData'), 'high-perf-config.json');
function loadHighPerfConfig() {
    try {
        if (fs.existsSync(highPerfConfigPath)) {
            return JSON.parse(fs.readFileSync(highPerfConfigPath, 'utf-8')).enabled === true;
        }
    } catch (e) {}
    return false;
}
function saveHighPerfConfig(enabled) {
    fs.writeFileSync(highPerfConfigPath, JSON.stringify({ enabled: !!enabled }));
}
let highPerformanceEnabled = loadHighPerfConfig();
if (highPerformanceEnabled) {
    app.commandLine.appendSwitch('enable-gpu-rasterization');
    app.commandLine.appendSwitch('ignore-gpu-blocklist');
    app.commandLine.appendSwitch('enable-zero-copy');
}

// 窗口全透明配置
const transparentConfigPath = path.join(app.getPath('userData'), 'transparent-config.json');
function loadTransparentConfig() {
    try {
        if (fs.existsSync(transparentConfigPath)) {
            return JSON.parse(fs.readFileSync(transparentConfigPath, 'utf-8')).enabled === true;
        }
    } catch (e) {}
    return false;
}
function saveTransparentConfig(enabled) {
    fs.writeFileSync(transparentConfigPath, JSON.stringify({ enabled: !!enabled }));
}
let windowTransparent = loadTransparentConfig();

// 单独窗口立体效果配置（透明窗口 + 3D 倾斜）
const window3dConfigPath = path.join(app.getPath('userData'), 'window3d-config.json');
function loadWindow3dConfig() {
    try {
        if (fs.existsSync(window3dConfigPath)) {
            return JSON.parse(fs.readFileSync(window3dConfigPath, 'utf-8')).enabled === true;
        }
    } catch (e) {}
    return false;
}
function saveWindow3dConfig(enabled) {
    try { fs.writeFileSync(window3dConfigPath, JSON.stringify({ enabled: !!enabled })); } catch (e) {}
}
let window3dEnabled = loadWindow3dConfig();

// 窗口透明度配置（默认10%）
const opacityConfigPath = path.join(app.getPath('userData'), 'opacity-config.json');
function loadOpacityConfig() {
    try {
        if (fs.existsSync(opacityConfigPath)) {
            const val = JSON.parse(fs.readFileSync(opacityConfigPath, 'utf-8')).value;
            if (typeof val === 'number') return val;
        }
    } catch (e) {}
    return 1.0;
}
function saveOpacityConfig(value) {
    fs.writeFileSync(opacityConfigPath, JSON.stringify({ value }));
}
let windowOpacity = loadOpacityConfig();
let darkMode = false;

// 穿透点击配置
const clickThroughConfigPath = path.join(app.getPath('userData'), 'clickthrough-config.json');
function loadClickThroughConfig() {
    try {
        if (fs.existsSync(clickThroughConfigPath)) {
            return JSON.parse(fs.readFileSync(clickThroughConfigPath, 'utf-8')).enabled === true;
        }
    } catch (e) {}
    return false;
}
function saveClickThroughConfig(enabled) {
    fs.writeFileSync(clickThroughConfigPath, JSON.stringify({ enabled: !!enabled }));
}
const chaoxingSkinConfigPath = path.join(app.getPath('userData'), 'chaoxing-skin.json');
function loadChaoxingSkinConfig() {
    try {
        if (fs.existsSync(chaoxingSkinConfigPath)) {
            return JSON.parse(fs.readFileSync(chaoxingSkinConfigPath, 'utf-8')).enabled === true;
        }
    } catch (e) {}
    return false;
}
function saveChaoxingSkinConfig(enabled) {
    fs.writeFileSync(chaoxingSkinConfigPath, JSON.stringify({ enabled: !!enabled }));
}
let chaoxingSkinEnabled = loadChaoxingSkinConfig();

let clickThroughEnabled = loadClickThroughConfig();

const blockedProtocols = ['bytedance:', 'lark:', 'feishu:', 'snssdk:', 'douyin:', 'bitbrowser:'];
function isBlockedProtocol(url) {
    const lower = url.toLowerCase();
    for (const proto of blockedProtocols) {
        if (lower.indexOf(proto) === 0) return proto.replace(':', '');
    }
    return null;
}
function notifyBlockedProtocol(mw, url) {
    const name = isBlockedProtocol(url);
    if (name && mw && !mw.isDestroyed()) {
        mw.webContents.send('blocked-protocol', url, name);
        return true;
    }
    return false;
}


const bgDir = path.join(app.getPath('userData'), 'backgrounds');
if (!fs.existsSync(bgDir)) fs.mkdirSync(bgDir, { recursive: true });
const splashDir = path.join(app.getPath('userData'), 'splash');
if (!fs.existsSync(splashDir)) fs.mkdirSync(splashDir, { recursive: true });
const fontDir = path.join(app.getPath('userData'), 'fonts');
if (!fs.existsSync(fontDir)) fs.mkdirSync(fontDir, { recursive: true });

let fontData = { filePath: null, family: null };

function saveFontFileFromData(filePath, filename) {
    const ext = path.extname(filename);
    const safeName = `custom_font_${Date.now()}${ext}`;
    const destPath = path.join(fontDir, safeName);
    if (fontData.filePath && fs.existsSync(fontData.filePath)) {
        try { fs.unlinkSync(fontData.filePath); } catch (e) {}
    }
    try {
        const files = fs.readdirSync(fontDir);
        files.forEach(f => {
            if (f === 'meta.json') return;
            const fp = path.join(fontDir, f);
            if (fp !== destPath) {
                try { fs.unlinkSync(fp); } catch (e) {}
            }
        });
    } catch (e) {}
    fs.copyFileSync(filePath, destPath);
    const family = path.basename(filename, ext).replace(/[^a-zA-Z0-9\u4e00-\u9fff]/g, ' ');
    const url = 'file:///' + destPath.replace(/\\/g, '/');
    fontData = { filePath: destPath, family, url };
    const metaPath = path.join(fontDir, 'meta.json');
    fs.writeFileSync(metaPath, JSON.stringify(fontData));
    return { filePath: destPath, family, url };
}

// ======== Minecraft UUID ========
function mcOfflineUUID(name) {
    const buf = Buffer.from('OfflinePlayer:' + String(name || '').toLowerCase(), 'utf8');
    const md5 = crypto.createHash('md5').update(buf).digest();
    md5[6] = (md5[6] & 0x0f) | 0x30;
    md5[8] = (md5[8] & 0x3f) | 0x80;
    return md5.toString('hex');
}
function mcFormatUUID(u) {
    if (!u || typeof u !== 'string') return '';
    u = u.replace(/-/g, '');
    if (u.length !== 32) return u;
    return u.slice(0, 8) + '-' + u.slice(8, 12) + '-' + u.slice(12, 16) + '-' + u.slice(16, 20) + '-' + u.slice(20);
}
function mcGetUuid(profileOrName, isOnline) {
    if (isOnline && profileOrName && typeof profileOrName === 'object' && profileOrName.id) {
        return String(profileOrName.id).replace(/-/g, '');
    }
    const name = typeof profileOrName === 'string' ? profileOrName : (profileOrName && profileOrName.name) || '';
    return mcOfflineUUID(name);
}

// ======== Java 注册表扫描与版本匹配 ========
function mcRegQuery(key, extra) {
    return new Promise((resolve) => {
        let timer = null;
        const done = (v) => { if (timer) clearTimeout(timer); resolve(v); };
        const cp = execFile('reg', ['query'].concat(String(key).split(' ')).concat(extra || []), { windowsHide: true }, (err, stdout) => {
            done(err ? '' : String(stdout || ''));
        });
        if (cp) timer = setTimeout(() => { try { cp.kill(); } catch (e) {} done(''); }, 5000);
    });
}
function mcJavaMajor(ver) {
    const m = String(ver || '').match(/(\d+)/);
    if (!m) return 0;
    const n = parseInt(m[1], 10);
    if (n === 1) {
        const m2 = String(ver).match(/^1\.(\d+)/);
        return m2 ? parseInt(m2[1], 10) : 8;
    }
    return n;
}
const mcLauncherCfgPath = path.join(app.getPath('userData'), 'mc-launcher-config.json');
let mcLauncherConfig = {};
try { mcLauncherConfig = JSON.parse(fs.readFileSync(mcLauncherCfgPath, 'utf-8')); } catch (e) {}
function mcSaveLauncherConfig() { try { fs.mkdirSync(path.dirname(mcLauncherCfgPath), { recursive: true }); fs.writeFileSync(mcLauncherCfgPath, JSON.stringify(mcLauncherConfig)); } catch (e) {} }
function mcGetConcurrency() { const c = parseInt(mcLauncherConfig.concurrency, 10); return Math.max(1, Math.min(256, isNaN(c) ? 128 : c)); }

async function mcScanJavaFromRegistry() {
    const roots = ['HKLM\\SOFTWARE\\JavaSoft', 'HKCU\\SOFTWARE\\JavaSoft', 'HKLM\\SOFTWARE\\WOW6432Node\\JavaSoft'];
    const list = [];
    const seen = new Set();
    const tryAdd = (home, ver) => {
        const h = String(home || '').trim().replace(/\\+$/, '');
        if (!h || seen.has(h)) return;
        if (!fs.existsSync(path.join(h, 'bin', 'java.exe'))) return;
        seen.add(h);
        list.push({ home: h, ver, major: mcJavaMajor(ver) });
    };
    for (let i = 0; i < roots.length; i++) {
        const out = await mcRegQuery(roots[i], ['/s', '/v', 'JavaHome']);
        if (!out) continue;
        const lines = String(out).split(/\r?\n/);
        let curKey = '';
        for (let j = 0; j < lines.length; j++) {
            const ln = String(lines[j]).trim();
            if (!ln) continue;
            if (/^HKEY_/i.test(ln)) { curKey = ln; continue; }
            const m = ln.match(/^JavaHome\s+REG_(SZ|EXPAND_SZ)\s+(.+)$/i);
            if (!m) continue;
            tryAdd(m[2].trim(), curKey.split('\\').pop());
        }
    }
    const envHomes = ['JAVA_HOME', 'JRE_HOME'].map(k => process.env[k]).filter(Boolean);
    const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
    const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const rtRoot = path.join(app.getPath('userData'), 'runtimes');
    const la = process.env['LOCALAPPDATA'] || '';
    const scanBases = [pf, pf86, path.join(pf, 'Java'), path.join(pf, 'Eclipse Adoptium'), path.join(pf86, 'Java'), path.join(pf86, 'Eclipse Adoptium'), rtRoot];
    if (la) scanBases.push(path.join(la, 'Programs', 'Eclipse Adoptium'));
    envHomes.forEach(h => { if (h) scanBases.push(h); });
    for (let i = 0; i < scanBases.length; i++) {
        const base = scanBases[i];
        if (!base || !fs.existsSync(base)) continue;
        tryAdd(base, mcReadJavaRelease(base) || path.basename(base));
        let subs;
        try { subs = fs.readdirSync(base); } catch (e) { continue; }
        for (let j = 0; j < subs.length; j++) {
            const d = path.join(base, subs[j]);
            let st;
            try { st = fs.statSync(d); } catch (e) { continue; }
            if (!st.isDirectory()) continue;
            if (fs.existsSync(path.join(d, 'bin', 'java.exe'))) {
                tryAdd(d, mcReadJavaRelease(d) || subs[j]);
            }
        }
    }
    return list;
}
function mcReadJavaRelease(home) {
    try {
        const f = path.join(home, 'release');
        if (!fs.existsSync(f)) return '';
        const m = fs.readFileSync(f, 'utf-8').match(/JAVA_VERSION="([^"]+)"/);
        return m ? m[1] : '';
    } catch (e) { return ''; }
}
const MC_JAVA_VERSIONS = [8, 11, 16, 17, 21, 24, 25, 26, 27];
const MC_JAVA_INSTALL_VERSIONS = [8, 17, 21, 25];
function mcRuntimesRoot() { return path.join(app.getPath('userData'), 'runtimes'); }

// 校验目录（本身或其一级子目录）是否是有效的 Java 目录，返回 { home, ver, major } 或 null
function mcFindJavaInfo(dir) {
    const d0 = String(dir || '').trim().replace(/[\\/]+$/, '');
    if (!d0) return null;
    const cands = [];
    try {
        if (fs.existsSync(path.join(d0, 'bin', 'java.exe'))) cands.push(d0);
        else {
            const subs = fs.readdirSync(d0, { withFileTypes: true });
            for (let i = 0; i < subs.length; i++) {
                if (!subs[i].isDirectory()) continue;
                const sub = path.join(d0, subs[i].name);
                if (fs.existsSync(path.join(sub, 'bin', 'java.exe'))) cands.push(sub);
            }
        }
    } catch (e) { return null; }
    if (!cands.length) return null;
    let best = null;
    for (let i = 0; i < cands.length; i++) {
        const h = cands[i];
        const rel = mcReadJavaRelease(h);
        const ver = rel || path.basename(h);
        const major = mcJavaMajor(ver);
        if (!best || major > best.major) best = { home: h, ver: ver, major: major };
    }
    return best;
}
function mcInstJavaKey(folderPath, versionId) { return String(folderPath || '') + '|' + String(versionId || ''); }
function mcGetInstanceJava(folderPath, versionId) {
    try {
        const m = mcLauncherConfig.instanceJava;
        if (!m || typeof m !== 'object') return '';
        return String(m[mcInstJavaKey(folderPath, versionId)] || '');
    } catch (e) { return ''; }
}
function mcSetInstanceJava(folderPath, versionId, javaHome) {
    try {
        if (!mcLauncherConfig.instanceJava || typeof mcLauncherConfig.instanceJava !== 'object') mcLauncherConfig.instanceJava = {};
        const k = mcInstJavaKey(folderPath, versionId);
        const h = String(javaHome || '').trim().replace(/[\\/]+$/, '');
        if (h) mcLauncherConfig.instanceJava[k] = h;
        else delete mcLauncherConfig.instanceJava[k];
        mcSaveLauncherConfig();
        return true;
    } catch (e) { return false; }
}
// 推断实例所需 Java 大版本：javaVersion.majorVersion > inheritsFrom/_mcVersion 对应的 MC 版本规则
function mcInferNeedMajor(cfg) {
    if (cfg && cfg.javaVersion && cfg.javaVersion.majorVersion) {
        const n = parseInt(cfg.javaVersion.majorVersion, 10);
        if (n > 0) return n;
    }
    let gv = '';
    if (cfg && cfg.inheritsFrom) gv = String(cfg.inheritsFrom);
    if (!gv && cfg && cfg._mcVersion) gv = String(cfg._mcVersion);
    if (!gv && cfg && cfg.id) gv = String(cfg.id);
    // 26.x 起改用年份版本号（26.1+ 要求 Java 25）
    const ym = gv.match(/^(\d{2,})\.(\d+)/);
    if (ym && parseInt(ym[1], 10) >= 26) return 25;
    const m = gv.match(/1\.(\d+)(?:\.(\d+))?/);
    if (!m) return 99;
    const minor = parseInt(m[1], 10), patch = m[2] ? parseInt(m[2], 10) : 0;
    if (minor > 20 || (minor === 20 && patch >= 5)) return 21;
    if (minor === 17) return patch >= 1 ? 17 : 16;
    if (minor >= 18) return 17;
    return 8;
}

// ---- 无 Java 时的安装/选择流程 ----
function mcValidateJavaPick(d) {
    return mcFindJavaInfo(d);
}
function mcTarExtractZip(zipPath, destDir) {
    return new Promise((resolve, reject) => {
        let child;
        try { child = spawn('tar.exe', ['-xf', zipPath, '-C', destDir], { windowsHide: true }); }
        catch (e) { return reject(e); }
        let err = '';
        try { child.stderr.on('data', (d) => { err += String(d); }); } catch (e) {}
        child.on('error', (e) => reject(e));
        child.on('close', (code) => code === 0 ? resolve() : reject(new Error('tar 解压失败(' + code + ') ' + err.trim())));
    });
}
function mcPSExpandZip(zipPath, destDir) {
    return new Promise((resolve, reject) => {
        const q = (s) => String(s).replace(/'/g, "''");
        let child;
        try {
            child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
                "Expand-Archive -LiteralPath '" + q(zipPath) + "' -DestinationPath '" + q(destDir) + "' -Force"], { windowsHide: true });
        } catch (e) { return reject(e); }
        let err = '';
        try { child.stderr.on('data', (d) => { err += String(d); }); } catch (e) {}
        child.on('error', (e) => reject(e));
        child.on('close', (code) => code === 0 ? resolve() : reject(new Error('Expand-Archive 失败(' + code + ') ' + err.trim())));
    });
}
function mcFindJavaRootInDir(dir, depth) {
    try {
        if (fs.existsSync(path.join(dir, 'bin', 'java.exe'))) return dir;
    } catch (e) {}
    if (depth <= 0) return '';
    let subs = [];
    try { subs = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return ''; }
    for (let i = 0; i < subs.length; i++) {
        if (!subs[i].isDirectory()) continue;
        const r = mcFindJavaRootInDir(path.join(dir, subs[i].name), depth - 1);
        if (r) return r;
    }
    return '';
}
// 流式下载文件到目标路径，返回 { ok, error, bytes }
async function mcDownloadStream(url, destPath, sendProgress, progName, signal, timeoutMs) {
    const ctrl = new AbortController();
    let timer = null;
    const onAbort = () => ctrl.abort();
    if (signal) {
        if (signal.aborted) ctrl.abort(); else signal.addEventListener('abort', onAbort, { once: true });
    }
    const armTimeout = () => { if (timer) clearTimeout(timer); if (timeoutMs) timer = setTimeout(() => ctrl.abort(), timeoutMs); };
    armTimeout();
    const headers = { 'User-Agent': 'nulauncher/1.0 (mod-install)' };
    var resumeSize = 0;
    try { if (fs.existsSync(destPath)) resumeSize = fs.statSync(destPath).size || 0; } catch (e) {}
    if (resumeSize > 0) headers['Range'] = 'bytes=' + resumeSize + '-';
    var received = 0, totalFull = 0, lastPct = -1;
    try {
        const resp = await fetch(url, { headers, signal: ctrl.signal });
        if (!resp.ok) return { ok: false, error: 'HTTP ' + resp.status };
        const isResume = (resumeSize > 0 && resp.status === 206);
        var total = parseInt(resp.headers.get('content-length'), 10) || 0;
        received = isResume ? resumeSize : 0;
        totalFull = received + total;
        const ws = fs.createWriteStream(destPath, isResume ? { flags: 'a' } : {});
        const reader = resp.body.getReader();
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            armTimeout();
            received += value.length;
            if (!ws.write(value)) await new Promise((r) => ws.once('drain', r));
            if (sendProgress && totalFull) {
                var pc = Math.min(99, Math.round((received / totalFull) * 100));
                if (pc !== lastPct) { lastPct = pc; sendProgress(pc); }
            }
        }
        ws.end();
        await new Promise((resolve, reject) => { ws.on('finish', resolve); ws.on('error', reject); });
        return { ok: true, bytes: received, name: progName };
    } catch (e) {
        return { ok: false, error: (e && e.message) ? e.message : '下载失败' };
    } finally {
        if (timer) clearTimeout(timer);
        if (signal) try { signal.removeEventListener('abort', onAbort); } catch (x) {}
    }
}
function mcJavaInstallLog(line) {
    try {
        const rt = mcRuntimesRoot();
        fs.mkdirSync(rt, { recursive: true });
        fs.appendFileSync(path.join(rt, 'install.log'), '[' + new Date().toISOString() + '] ' + String(line) + '\r\n');
    } catch (e) {}
}
// 拉取清华 TUNA 的 Adoptium 镜像目录，取最新 jdk zip（国内直连可用，避免 api.adoptium.net 被墙/解析超时）
async function mcFetchMirrorJavaUrls(major, signal) {
    const base = 'https://mirrors.tuna.tsinghua.edu.cn/Adoptium/' + major + '/jdk/x64/windows/';
    const ctrl = new AbortController();
    const timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 12000);
    const onAbort = function () { try { ctrl.abort(); } catch (e) {} };
    if (signal) { if (signal.aborted) ctrl.abort(); else signal.addEventListener('abort', onAbort, { once: true }); }
    try {
        const r = await fetch(base, { headers: { 'User-Agent': 'nulauncher/1.0' }, signal: ctrl.signal });
        if (!r.ok) { mcJavaInstallLog('mirror listing HTTP ' + r.status + ' ' + base); return []; }
        const txt = await r.text();
        const re = /href="([^"]*.zip)"/g;
        const names = [];
        let m;
        while ((m = re.exec(txt))) {
            let nm = m[1];
            try { nm = decodeURIComponent(nm); } catch (e) {}
            if (!/jdk_x64_windows_hotspot_.*.zip$/i.test(nm)) continue;
            if (/debug|test|sources|symbols/i.test(nm)) continue;
            names.push(nm);
        }
        names.sort();
        const pick = names.length ? names[names.length - 1] : '';
        mcJavaInstallLog('mirror pick Java ' + major + ': ' + (pick || '(未找到 zip)'));
        return pick ? [base + encodeURIComponent(pick)] : [];
    } catch (e) { mcJavaInstallLog('mirror listing 异常: ' + base + ' -> ' + ((e && e.message) || e)); return []; }
    finally { clearTimeout(timer); if (signal) { try { signal.removeEventListener('abort', onAbort); } catch (e) {} } }
}
async function mcInstallJavaVersion(major, onProgress, signal) {
    const rt = mcRuntimesRoot();
    const dest = path.join(rt, 'jdk-' + major);
    if (fs.existsSync(path.join(dest, 'bin', 'java.exe'))) { mcJavaInstallLog('Java ' + major + ' 已存在，跳过: ' + dest); return { ok: true, skipped: true, home: dest }; }
    const zipPath = path.join(rt, 'jdk-' + major + '.zip');
    try { fs.mkdirSync(rt, { recursive: true }); } catch (e) {}
    const urls = [];
    try {
        const mus = await mcFetchMirrorJavaUrls(major, signal);
        mus.forEach(function (u) { urls.push(u); });
    } catch (e) { mcJavaInstallLog('mirror 解析异常: ' + ((e && e.message) || e)); }
    urls.push('https://corretto.aws/downloads/latest/amazon-corretto-' + major + '-x64-windows-jdk.zip');
    urls.push('https://api.adoptium.net/v3/binary/latest/' + major + '/windows/x64/jdk/hotspot/normal/eclipse');
    const errs = [];
    for (let ui = 0; ui < urls.length; ui++) {
        if (signal && signal.aborted) { mcJavaInstallLog('Java ' + major + ' 已取消'); return { ok: false, error: '已取消' }; }
        try { if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath); } catch (e) {}
        let dl = null;
        const srcHost = String(urls[ui]).split('/').slice(2, 3).join('/');
        console.log('[java-install] Java ' + major + ' 尝试源:', urls[ui]);
        mcJavaInstallLog('Java ' + major + ' 尝试源: ' + urls[ui]);
        try {
            dl = await mcDownloadStream(urls[ui], zipPath, function (p) { if (onProgress) onProgress(major, p); }, 'jdk-' + major + '.zip', signal, 60000);
        } catch (e) { dl = { ok: false, error: (e && e.message) || String(e) }; }
        if (!dl || !dl.ok) {
            const er = (dl && dl.error) || '未知错误';
            errs.push(srcHost + ': ' + er);
            console.warn('[java-install] Java ' + major + ' 源失败:', urls[ui], er);
            mcJavaInstallLog('Java ' + major + ' 源失败: ' + srcHost + ' -> ' + er);
            continue;
        }
        mcJavaInstallLog('Java ' + major + ' 下载成功: ' + srcHost + ' bytes=' + (dl.bytes || 0));
        if (onProgress) onProgress(major, 100);
        const tmp = path.join(rt, '_extract_' + major + '_' + Date.now());
        try {
            fs.mkdirSync(tmp, { recursive: true });
            try { await mcTarExtractZip(zipPath, tmp); }
            catch (eTar) { mcJavaInstallLog('tar 解压失败，回退 Expand-Archive: ' + ((eTar && eTar.message) || eTar)); await mcPSExpandZip(zipPath, tmp); }
            const root = mcFindJavaRootInDir(tmp, 3);
            if (!root) throw new Error('压缩包内未找到 bin/java.exe');
            try { if (fs.existsSync(dest)) fs.rmSync(dest, { recursive: true, force: true }); } catch (e) {}
            fs.renameSync(root, dest);
            try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
            try { fs.unlinkSync(zipPath); } catch (e) {}
            if (!fs.existsSync(path.join(dest, 'bin', 'java.exe'))) throw new Error('解压后缺少 bin/java.exe');
            mcJavaInstallLog('Java ' + major + ' 安装完成: ' + dest);
            return { ok: true, home: dest };
        } catch (e2) {
            const er2 = (e2 && e2.message) || String(e2);
            errs.push('解压: ' + er2);
            mcJavaInstallLog('Java ' + major + ' 解压/安装失败: ' + er2);
            try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
        }
    }
    try { if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath); } catch (e) {}
    return { ok: false, error: errs.length ? errs.join('；') : '未知错误' };
}
async function mcInstallAllJavas(onProgress, signal) {
    const vers = MC_JAVA_INSTALL_VERSIONS.slice();
    const pm = {};
    vers.forEach(function (v) { pm[v] = 0; });
    let lastEmit = 0;
    const emit = function (force, msgOverride) {
        const now = Date.now();
        if (!force && now - lastEmit < 150) return;
        lastEmit = now;
        let sum = 0;
        vers.forEach(function (v) { sum += pm[v] || 0; });
        const avg = Math.round(sum / vers.length);
        const doneN = vers.filter(function (v) { return (pm[v] || 0) >= 100; }).length;
        if (onProgress) onProgress(avg, msgOverride || ('Java ' + doneN + '/' + vers.length + ' · ' + vers.map(function (v) { return 'J' + v; }).join(' ')));
    };
    emit(true, '准备下载 Java ' + vers.join(' / '));
    const results = await Promise.all(vers.map(async function (v) {
        const r = await mcInstallJavaVersion(v, function (m, p) {
            pm[m] = Math.max(pm[m] || 0, Math.max(0, Math.min(100, Number(p) || 0)));
            emit(false);
        }, signal);
        if (r && r.ok) { pm[v] = 100; emit(true); }
        return { v: v, ok: !!(r && r.ok), error: r && r.error };
    }));
    const failed = results.filter(function (r) { return !r.ok; });
    if (failed.length) return { ok: false, msg: 'Java 安装失败：' + failed.map(function (f) { return 'Java ' + f.v + '（' + (f.error || '未知错误') + '）'; }).join('；') };
    return { ok: true };
}
function mcPickJava(list, needMajor) {
    if (!list.length) return null;
    const supported = list.filter(j => MC_JAVA_VERSIONS.includes(j.major));
    if (!supported.length) return null;
    if (needMajor <= 8) {
        const m8 = supported.filter(j => j.major === 8);
        if (m8.length) return m8[0];
        return null; // 旧版（≤1.16.5 / launchwrapper）必须 Java 8，不能用高版本代替
    }
    if (needMajor < 99) {
        const ge = supported.filter(j => j.major >= needMajor).sort((a, b) => a.major - b.major);
        if (ge.length) return ge[0];
        return null; // 没有满足要求的版本时不降级硬跑，交给启动流程提示安装
    }
    return supported.slice().sort((a, b) => b.major - a.major)[0];
}
ipcMain.handle('mc-get-launcher-settings', async () => {
    const javaList = await mcScanJavaFromRegistry();
    return { concurrency: mcGetConcurrency(), javaHome: mcLauncherConfig.javaHome || '', javaList };
});
ipcMain.handle('mc-set-launcher-settings', (event, payload) => {
    const p = payload || {};
    if (p.concurrency !== undefined) mcLauncherConfig.concurrency = Math.max(1, Math.min(256, parseInt(p.concurrency, 10) || 128));
    if (typeof p.javaHome === 'string') mcLauncherConfig.javaHome = p.javaHome.trim();
    mcSaveLauncherConfig();
    return { ok: true };
});

// ======== 实例级 Java 配置 / 手动选择目录 ========
ipcMain.handle('mc-install-java', async (event, payload) => {
    try {
        let vers = payload && Array.isArray(payload.versions)
            ? payload.versions.map(v => parseInt(v, 10)).filter(v => MC_JAVA_INSTALL_VERSIONS.includes(v))
            : [];
        if (!vers.length) vers = MC_JAVA_INSTALL_VERSIONS.slice();
        const send = (pct, msg) => {
            try { if (event.sender && !event.sender.isDestroyed()) event.sender.send('mc-java-install-progress', { versions: vers, percent: Math.max(0, Math.min(100, Math.round(pct))), message: msg || '' }); } catch (e) {}
        };
        const rt = mcRuntimesRoot();
        try { fs.mkdirSync(rt, { recursive: true }); } catch (e) {}
        const pm = {};
        vers.forEach(v => { pm[v] = 0; });
        let last = 0;
        const emit = (force, msg) => {
            const now = Date.now();
            if (!force && now - last < 150) return;
            last = now;
            let sum = 0;
            vers.forEach(v => { sum += pm[v] || 0; });
            send(sum / vers.length, msg || ('正在安装 Java ' + vers.map(v => 'J' + v).join(' / ')));
        };
        emit(true, '准备下载 Java ' + vers.join(' / '));
        const results = await Promise.all(vers.map(async (v) => {
            const r = await mcInstallJavaVersion(v, (m, p) => {
                pm[m] = Math.max(pm[m] || 0, Math.max(0, Math.min(100, Number(p) || 0)));
                emit(false);
            });
            if (r && r.ok) { pm[v] = 100; emit(true); }
            return { v: v, ok: !!(r && r.ok), error: r && r.error };
        }));
        const failed = results.filter(r => !r.ok);
        if (failed.length) return { ok: false, msg: 'Java 安装失败：' + failed.map(f => 'Java ' + f.v + '（' + (f.error || '未知错误') + '）').join('；') };
        return { ok: true, versions: vers };
    } catch (e) { return { ok: false, msg: '安装 Java 异常：' + ((e && e.message) || e) }; }
});
ipcMain.handle('mc-check-java', async () => {
    const list = process.env.MC_FORCE_NO_JAVA === '1' ? [] : await mcScanJavaFromRegistry();
    return { ok: true, hasJava: list.length > 0, count: list.length };
});
ipcMain.handle('mc-pick-java-dir', async (event) => {
    try {
        const win = (BrowserWindow.fromWebContents(event.sender) || mainWindow) || null;
        const dopts = { title: '选择 Java 目录', properties: ['openDirectory'] };
        const r = win ? await dialog.showOpenDialog(win, dopts) : await dialog.showOpenDialog(dopts);
        if (r.canceled || !r.filePaths || !r.filePaths.length) return { ok: false, canceled: true };
        const info = mcFindJavaInfo(r.filePaths[0]);
        if (!info) return { ok: false, msg: '所选目录不是有效的 Java 目录（未找到 bin\\java.exe）' };
        return { ok: true, home: info.home, ver: info.ver, major: info.major };
    } catch (e) { return { ok: false, msg: '选择目录失败：' + ((e && e.message) || e) }; }
});
ipcMain.handle('mc-get-instance-java', async (event, payload) => {
    const folderPath = payload && payload.folderPath ? String(payload.folderPath) : '';
    const versionId = payload && payload.versionId ? String(payload.versionId) : '';
    const javaList = await mcScanJavaFromRegistry();
    const javaHome = mcGetInstanceJava(folderPath, versionId);
    return { ok: true, javaHome: javaHome, javaList: javaList };
});
ipcMain.handle('mc-set-instance-java', async (event, payload) => {
    const folderPath = payload && payload.folderPath ? String(payload.folderPath) : '';
    const versionId = payload && payload.versionId ? String(payload.versionId) : '';
    if (!folderPath || !versionId) return { ok: false, msg: '参数不完整' };
    const javaHome = payload && payload.javaHome ? String(payload.javaHome) : '';
    if (javaHome) {
        const info = mcFindJavaInfo(javaHome);
        if (!info) return { ok: false, msg: '无效的 Java 目录' };
        mcSetInstanceJava(folderPath, versionId, info.home);
        return { ok: true, home: info.home };
    }
    mcSetInstanceJava(folderPath, versionId, '');
    return { ok: true, home: '' };
});

function loadFontMetadata() {
    const metaPath = path.join(fontDir, 'meta.json');
    if (!fs.existsSync(metaPath)) return null;
    try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
        if (meta.filePath && fs.existsSync(meta.filePath)) {
            fontData = meta;
            return meta;
        }
    } catch (e) {}
    return null;
}

function saveBackgroundFileFromData(filePath, filename) {
    const ext = path.extname(filename);
    const safeName = `background_${Date.now()}${ext}`;
    const destPath = path.join(bgDir, safeName);
    // 删除旧背景文件
    if (backgroundData.filePath && fs.existsSync(backgroundData.filePath)) {
        try { fs.unlinkSync(backgroundData.filePath); } catch (e) {}
    }
    // 清理所有孤立文件（非 meta.json 且非当前文件）
    try {
        const files = fs.readdirSync(bgDir);
        files.forEach(f => {
            if (f === 'meta.json') return;
            const fp = path.join(bgDir, f);
            if (fp !== destPath && fp !== backgroundData.filePath) {
                try { fs.unlinkSync(fp); } catch (e) {}
            }
        });
    } catch (e) {}
    fs.copyFileSync(filePath, destPath);
    const type = /\.(jpg|jpeg|png|gif|webp)$/i.test(ext) ? 'image' : 'video';
    backgroundData = { url: `file://${destPath}`, type, filePath: destPath };
    const metaPath = path.join(bgDir, 'meta.json');
    fs.writeFileSync(metaPath, JSON.stringify({ url: backgroundData.url, type: backgroundData.type, filePath: backgroundData.filePath }));
    return { url: backgroundData.url, type };
}

function loadBackgroundMetadata() {
    const metaPath = path.join(bgDir, 'meta.json');
    if (!fs.existsSync(metaPath)) return null;
    try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
        if (meta.url && meta.filePath && fs.existsSync(meta.filePath)) {
            // 清理孤立文件
            try {
                const files = fs.readdirSync(bgDir);
                files.forEach(f => {
                    if (f === 'meta.json') return;
                    const fp = path.join(bgDir, f);
                    if (fp !== meta.filePath) {
                        try { fs.unlinkSync(fp); } catch (e) {}
                    }
                });
            } catch (e) {}
            return { url: meta.url, type: meta.type };
        }
        // meta.json 指向的文件不存在，清理
        try { fs.unlinkSync(metaPath); } catch (e) {}
    } catch(e) {}
    return null;
}

ipcMain.handle('save-font-file', async (event, fileData, filename) => {
    return saveFontFileFromData(fileData, filename);
});

// ===== 桌面分身（独立原生 RDP 前台窗口 + 后台常驻服务 + 指令文件控制）=====
function notifyRdpStatus(running) {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('rdp-status-changed', running);
    }
}
function getRdpDir() {
    return app.isPackaged ? process.resourcesPath : __dirname;
}
function sendChildSessionCmd(cmd) {
    try { fs.writeFileSync(path.join(getRdpDir(), 'rdp-child.cmd'), cmd, 'utf-8'); }
    catch (e) { console.error('[ChildSession] 写入指令失败:', e); }
}
function startChildSession() {
    if (childSession && !childSession.killed) return;
    const psPath = path.join(getRdpDir(), 'rdp-child.ps1');
    if (!fs.existsSync(psPath)) return;

    // 自动读取主屏幕物理分辨率（乘以 DPI 缩放因子还原真实像素）
    const primaryDisplay = screen.getPrimaryDisplay();
    const dpi = primaryDisplay.scaleFactor || 1;
    let width = Math.round(primaryDisplay.size.width * dpi);
    let height = Math.round(primaryDisplay.size.height * dpi);
    const rdpCfg = loadRdpConfig();
    if (rdpCfg && rdpCfg.enabled) {
        if (rdpCfg.width > 0) width = rdpCfg.width;
        if (rdpCfg.height > 0) height = rdpCfg.height;
    }

    try {
        sendChildSessionCmd('');
        const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psPath,
            '-Width', String(width), '-Height', String(height)];
        childSession = spawn('powershell.exe', args);
        childSession.stdout.on('data', (d) => {
            const s = iconv.decode(d, 'gbk').trim();
            if (s) console.log('[ChildSession]', s);
        });
        childSession.stderr.on('data', (d) => console.error('[ChildSession][err]', iconv.decode(d, 'gbk').trim()));
        childSession.on('error', (err) => console.error('[ChildSession] 启动失败:', err));
        childSession.on('exit', (code) => {
            console.log('[ChildSession] 服务已退出, code:', code);
            childSession = null;
            notifyRdpStatus(false);
        });
        notifyRdpStatus(true);
    } catch (e) { console.error('[ChildSession] spawn 异常:', e); }
}
const rdpConfigPath = path.join(app.getPath('userData'), 'rdp-config.json');
function loadRdpConfig() {
    try { return JSON.parse(fs.readFileSync(rdpConfigPath, 'utf-8')); }
    catch (e) { return null; }
}
function saveRdpConfig(cfg) {
    try { fs.writeFileSync(rdpConfigPath, JSON.stringify(cfg, null, 2), 'utf-8'); }
    catch (e) { console.error('[RdpConfig] 保存失败:', e); }
}
ipcMain.handle('rdp-config-get', () => {
    const c = loadRdpConfig() || {};
    return { enabled: !!c.enabled, width: c.width || 0, height: c.height || 0 };
});
ipcMain.handle('rdp-config-set', (event, cfg) => {
    saveRdpConfig({ enabled: !!cfg.enabled, width: parseInt(cfg.width, 10) || 0, height: parseInt(cfg.height, 10) || 0 });
    return true;
});
ipcMain.handle('get-screen-size', () => {
    try {
        const d = screen.getPrimaryDisplay();
        const factor = d.scaleFactor || 1;
        return { width: Math.round(d.size.width * factor), height: Math.round(d.size.height * factor) };
    } catch (e) { return { width: 1920, height: 1080 }; }
});
ipcMain.handle('child-session-start', () => { startChildSession(); return true; });
ipcMain.handle('child-session-status', () => !!(childSession && !childSession.killed));

/* ===== CMD 命令行卡片会话 ===== */
let cmdSessions = new Map();
ipcMain.handle('cmd-session-start', (event, opts) => {
    try {
        const cmd = spawn('cmd.exe', [], { cwd: (opts && opts.cwd) || process.cwd(), stdio: ['pipe', 'pipe', 'pipe'] });
        const sid = String(Date.now());
        const sendTo = (channel, data) => {
            try {
                if (!event.sender.isDestroyed()) event.sender.send(channel, data);
            } catch (e) {}
        };
        cmd.stdout.on('data', (d) => sendTo('cmd-output', { sid, data: iconv.decode(d, 'gbk') }));
        cmd.stderr.on('data', (d) => sendTo('cmd-output', { sid, data: iconv.decode(d, 'gbk') }));
        cmd.on('close', (code) => {
            sendTo('cmd-close', { sid, code });
            cmdSessions.delete(sid);
        });
        cmd.on('error', (err) => {
            sendTo('cmd-output', { sid, data: '\r\nError: ' + err.message + '\r\n' });
        });
        cmdSessions.set(sid, cmd);
        return { success: true, sid };
    } catch (e) {
        return { error: e.message };
    }
});
ipcMain.handle('cmd-session-write', (event, payload) => {
    const cmd = cmdSessions.get(payload && payload.sid);
    if (!cmd) return { error: 'cmd session not found' };
    try {
        cmd.stdin.write(iconv.encode(payload.data, 'gbk'));
        return { success: true };
    } catch (e) {
        return { error: e.message };
    }
});
ipcMain.handle('cmd-session-kill', (event, payload) => {
    const cmd = cmdSessions.get(payload && payload.sid);
    if (!cmd) return { success: true };
    try { cmd.kill(); } catch (e) {}
    cmdSessions.delete(payload.sid);
    return { success: true };
});
ipcMain.on('child-session-show', () => sendChildSessionCmd('show'));
ipcMain.on('child-session-hide', () => sendChildSessionCmd('hide'));
ipcMain.on('child-session-logoff', () => sendChildSessionCmd('logoff'));
ipcMain.on('child-session-close', () => sendChildSessionCmd('close'));

ipcMain.handle('get-font-info', () => {
    const meta = loadFontMetadata();
    return meta || { filePath: null, family: null };
});
ipcMain.handle('remove-font', () => {
    const fp = fontData.filePath;
    const mp = path.join(fontDir, 'meta.json');
    if (fp && fs.existsSync(fp)) { try { fs.unlinkSync(fp); } catch (e) {} }
    if (fs.existsSync(mp)) { try { fs.unlinkSync(mp); } catch (e) {} }
    fontData = { filePath: null, family: null };
    return true;
});
ipcMain.handle('save-background-file', async (event, fileData, filename) => {
    return saveBackgroundFileFromData(fileData, filename);
});
ipcMain.handle('get-background-info', () => {
    const meta = loadBackgroundMetadata();
    return meta ? meta : { url: null, type: null };
});

// ========== 储存统计与缓存清理 ==========
function getDirSizeSync(dirPath) {
    let size = 0;
    const stack = [dirPath];
    while (stack.length) {
        const cur = stack.pop();
        let entries;
        try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch (e) { continue; }
        for (const ent of entries) {
            try {
                const full = path.join(cur, ent.name);
                if (ent.isDirectory()) stack.push(full);
                else if (ent.isFile()) size += fs.statSync(full).size;
            } catch (e) {}
        }
    }
    return size;
}
function getDriveSpace() {
    return new Promise((resolve) => {
        try {
            exec('powershell -NoProfile -Command "(Get-PSDrive -PSProvider FileSystem | Measure-Object Used -Sum).Sum; (Get-PSDrive -PSProvider FileSystem | Measure-Object Free -Sum).Sum"', { windowsHide: true, timeout: 10000 }, (err, stdout) => {
                if (err || !stdout) { resolve(null); return; }
                const nums = stdout.trim().split(/\r?\n/).map((s) => parseFloat(s)).filter((n) => isFinite(n));
                if (nums.length >= 2) {
                    const total = nums[0] + nums[1];
                    resolve({ used: nums[0], free: nums[1], total: total, usedPct: total > 0 ? nums[0] / total : 0 });
                } else resolve(null);
            });
        } catch (e) { resolve(null); }
    });
}
const CACHE_DIR_NAMES = ['Cache', 'Code Cache', 'GPUCache', 'DawnCache', 'GrShaderCache', 'ShaderCache'];
function collectCacheDirs(root) {
    const found = [];
    const stack = [root];
    while (stack.length) {
        const cur = stack.pop();
        let entries;
        try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch (e) { continue; }
        for (const ent of entries) {
            try {
                const full = path.join(cur, ent.name);
                if (ent.isDirectory()) {
                    if (CACHE_DIR_NAMES.includes(ent.name)) found.push(full);
                    else stack.push(full);
                }
            } catch (e) {}
        }
    }
    return found;
}
function getAppStorageInfo() {
    const userData = app.getPath('userData');
    const total = getDirSizeSync(userData);
    let cache = 0;
    for (const p of collectCacheDirs(userData)) {
        if (fs.existsSync(p)) cache += getDirSizeSync(p);
    }
    return { total: total, cache: cache, path: userData };
}
function clearAppCache() {
    const userData = app.getPath('userData');
    let cleared = 0;
    for (const p of collectCacheDirs(userData)) {
        try {
            if (fs.existsSync(p)) {
                cleared += getDirSizeSync(p);
                fs.rmSync(p, { recursive: true, force: true });
            }
        } catch (e) {}
    }
    return cleared;
}
ipcMain.handle('storage-get-disk', () => getDriveSpace());
ipcMain.handle('storage-get-usage', () => getAppStorageInfo());
ipcMain.handle('storage-get-detail', () => getAppStorageDetail());
ipcMain.handle('get-runtime-info', () => {
    try { return { version: app.getVersion(), hostname: os.hostname() }; } catch (e) { return { version: '', hostname: '' }; }
});
ipcMain.handle('storage-clear-cache', () => clearAppCache());
function getAppStorageDetail() {
    const userData = app.getPath('userData');
    const total = getDirSizeSync(userData);
    let cache = 0;
    for (const cp of collectCacheDirs(userData)) {
        if (fs.existsSync(cp)) cache += getDirSizeSync(cp);
    }
    // Cookies（主 session 与各 webview 分区）
    let cookies = 0;
    (function walkCookie(dir, depth) {
        if (depth > 4) return;
        let entries;
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
        for (const ent of entries) {
            try {
                if (ent.isDirectory()) {
                    if (CACHE_DIR_NAMES.includes(ent.name) || ent.name === 'Local Storage' || ent.name === 'IndexedDB' || ent.name === 'Session Storage' || ent.name === 'blob_storage') continue;
                    walkCookie(path.join(dir, ent.name), depth + 1);
                } else if (ent.name === 'Cookies' || ent.name === 'Cookies-journal') {
                    cookies += fs.statSync(path.join(dir, ent.name)).size;
                }
            } catch (e) {}
        }
    })(userData, 0);
    const dirSize = function (p) { try { return fs.existsSync(p) ? getDirSizeSync(p) : 0; } catch (e) { return 0; } };
    const vpn = dirSize(path.join(userData, 'vpn'));
    const java = dirSize(path.join(userData, 'runtimes'));
    const bg = dirSize(path.join(userData, 'backgrounds'));
    const mmdAll = dirSize(path.join(userData, 'mmd'));
    // AI 对话记录（mmd 下 ai_chat*.json）
    let aiChat = 0;
    (function walkAi(dir, depth) {
        if (depth > 6) return;
        let entries;
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
        for (const ent of entries) {
            try {
                if (ent.isDirectory()) walkAi(path.join(dir, ent.name), depth + 1);
                else if (/^ai_chat(_old_\d+)?\.json$/i.test(ent.name)) aiChat += fs.statSync(path.join(dir, ent.name)).size;
            } catch (e) {}
        }
    })(path.join(userData, 'mmd'), 0);
    const mmd = Math.max(0, mmdAll - aiChat);
    // 配置文件：根目录 config.json + userData 顶层 *.json（排除学习通聊天库）
    let config = 0;
    try { const cfgRoot = path.join(__dirname, 'config.json'); if (fs.existsSync(cfgRoot)) config += fs.statSync(cfgRoot).size; } catch (e) {}
    try {
        for (const ent of fs.readdirSync(userData, { withFileTypes: true })) {
            if (!ent.isFile() || !/\.json$/i.test(ent.name)) continue;
            if (ent.name === 'xxt-official-chat-db.json') continue;
            try { config += fs.statSync(path.join(userData, ent.name)).size; } catch (e) {}
        }
    } catch (e) {}
    // APP 数据文件（程序本体：打包版为安装目录；开发版为项目源码资源，排除 node_modules/dist/build/.git 等）
    let appFiles = 0;
    try {
        if (app.isPackaged) {
            appFiles = getDirSizeSync(path.dirname(process.execPath));
        } else {
            const skip = ['node_modules', 'dist', 'build', '.git', 'app_github_old', 'server_python'];
            (function walkApp(dir) {
                let entries;
                try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
                for (const ent of entries) {
                    try {
                        if (ent.isDirectory()) { if (!skip.includes(ent.name)) walkApp(path.join(dir, ent.name)); }
                        else if (ent.isFile()) appFiles += fs.statSync(path.join(dir, ent.name)).size;
                    } catch (e) {}
                }
            })(app.getAppPath());
        }
    } catch (e) {}
    let llamaSize = 0;
    try {
        const llamaDirPath = path.join(userData, 'tools', 'llama.cpp');
        if (fs.existsSync(llamaDirPath)) llamaSize = getDirSizeSync(llamaDirPath);
    } catch (e) {}
    let ffmpegSize = 0;
    try {
        const toolsDirPath = path.join(userData, 'tools');
        if (fs.existsSync(toolsDirPath)) ffmpegSize = Math.max(0, getDirSizeSync(toolsDirPath) - llamaSize);
    } catch (e) {}
    return { total: total, cache: cache, appFiles: appFiles, vpn: vpn, java: java, config: config, mmd: mmd, ai: aiChat, bg: bg, cookies: cookies, ffmpeg: ffmpegSize, llama: llamaSize, path: userData };
}


// ---- 自定义主页: 系统信息 / AI CLI 会话 ----
const chShells = new Map();
let chSysRaw = null;
let chSysPoller = null;
let chSysLastSpawn = 0;
let chSysPollerWaiters = [];

function chSysBuildBase() {
    const memTotal = os.totalmem(), memFree = os.freemem(), memUsed = memTotal - memFree;
    return {
        memory: { total: memTotal, used: memUsed, free: memFree, usagePercent: memTotal > 0 ? parseFloat((memUsed / memTotal * 100).toFixed(1)) : 0 },
        cpu: { usage: 0, cores: os.cpus().length },
        disk: [], network: null
    };
}

function chSysApplySample(base, j) {
    if (!j || typeof j !== 'object') return base;
    base.cpu.usage = j.cpu != null ? Number(j.cpu) || 0 : 0;
    base.diskRead = j.dr != null ? Number(j.dr) || 0 : 0;
    base.diskActive = j.dt != null ? Number(j.dt) || 0 : 0;
    let disks = j.disks;
    if (disks && !Array.isArray(disks)) disks = [disks];
    if (Array.isArray(disks) && disks.length) {
        base.disk = disks.map((d) => ({ fs: d.fs, mount: d.fs, size: d.size, used: d.used, use: d.use }));
    } else {
        base.disk = [];
    }
    const netBytes = j.net != null ? Number(j.net) || 0 : 0;
    base.network = { rx_bytes: netBytes, tx_bytes: 0, iface: '总计', speed: j.spd != null ? Number(j.spd) || 0 : 0 };
    return base;
}

function chSysPollerCommand() {
    return [
        "$ErrorActionPreference='SilentlyContinue';",
        "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;",
        "$spd=@(Get-CimInstance Win32_NetworkAdapter|Where-Object {$_.NetEnabled -eq $true -and $_.Speed -gt 0 -and $_.Speed -lt 4294967295}|Measure-Object -Property Speed -Sum).Sum;",
        "if(-not $spd){$spd=0};",
        "$lastDs=@();$loop=0;",
        "while($true){",
        "$sw=[System.Diagnostics.Stopwatch]::StartNew();",
        "$cp=Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor|Where-Object Name -eq '_Total'|Select-Object -First 1;",
        "$rvc=@(Get-CimInstance Win32_PerfFormattedData_Tcpip_NetworkInterface|ForEach-Object {$_.BytesReceivedPersec+$_.BytesSentPersec}|Measure-Object -Sum);",
        "$pdt=Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk|Where-Object Name -eq '_Total'|Select-Object -First 1;",
        "if(($loop % 5) -eq 0){$lastDs=@(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3'|ForEach-Object{if($_.Size -gt 0){[PSCustomObject]@{fs=$_.DeviceID;size=[math]::Round($_.Size,0);used=[math]::Round($_.Size-$_.FreeSpace,0);use=[math]::Round(($_.Size-$_.FreeSpace)/$_.Size*100,1)}}})};",
        "$dr=0;$dt=0;if($pdt){$dr=[math]::Round($pdt.DiskReadBytesPersec,0);$dt=[math]::Round($pdt.PercentDiskTime,1)};",
        "$obj=[PSCustomObject]@{cpu=if($cp){[math]::Round($cp.PercentProcessorTime,1)}else{0};net=if($rvc.Sum){[math]::Round($rvc.Sum,0)}else{0};dr=$dr;dt=$dt;spd=[math]::Round($spd,0);disks=@($lastDs)};",
        "[Console]::Out.WriteLine(($obj|ConvertTo-Json -Compress -Depth 3));",
        "[Console]::Out.Flush();",
        "$loop++;",
        "$wait=1000-$sw.ElapsedMilliseconds;if($wait -lt 100){$wait=100};",
        "Start-Sleep -Milliseconds $wait;",
        "}"
    ].join(' ');
}

function chSysStopPoller() {
    const p = chSysPoller;
    chSysPoller = null;
    if (p) { try { p.kill(); } catch (e) {} }
}

function chSysEnsurePoller() {
    const now = Date.now();
    if (chSysPoller && chSysPoller.exitCode == null && !chSysPoller.killed) {
        if (chSysRaw && now - chSysRaw.t > 12000) {
            try { chSysPoller.kill(); } catch (e) {}
            chSysPoller = null;
        } else {
            return chSysPoller;
        }
    }
    if (now - chSysLastSpawn < 2000) return chSysPoller;
    chSysLastSpawn = now;
    try {
        const child = spawn('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', chSysPollerCommand()], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        chSysPoller = child;
        let buf = '';
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', (chunk) => {
            buf += chunk;
            const lines = buf.split(/\r?\n/);
            buf = lines.pop() || '';
            for (const raw of lines) {
                const line = raw.trim();
                if (!line || line.charAt(0) !== '{') continue;
                let j;
                try { j = JSON.parse(line); } catch (e) { continue; }
                chSysRaw = { t: Date.now(), j: j };
                const ws = chSysPollerWaiters;
                chSysPollerWaiters = [];
                for (const w of ws) { try { w(j); } catch (e) {} }
            }
        });
        child.stderr.on('data', () => {});
        const onGone = () => { if (chSysPoller === child) chSysPoller = null; };
        child.on('exit', onGone);
        child.on('error', onGone);
        return child;
    } catch (e) {
        chSysPoller = null;
        return null;
    }
}

function chGetSystemInfo() {
    const now = Date.now();
    const fresh = chSysRaw && now - chSysRaw.t < 6000;
    chSysEnsurePoller();
    if (fresh) return Promise.resolve(chSysApplySample(chSysBuildBase(), chSysRaw.j));
    return new Promise((resolve) => {
        let done = false;
        const waiter = function (j) {
            if (done) return;
            done = true;
            const base = chSysBuildBase();
            chSysApplySample(base, j || (chSysRaw && chSysRaw.j));
            resolve(base);
        };
        chSysPollerWaiters.push(waiter);
        setTimeout(() => {
            if (done) return;
            const i = chSysPollerWaiters.indexOf(waiter);
            if (i >= 0) chSysPollerWaiters.splice(i, 1);
            waiter(chSysRaw && chSysRaw.j);
        }, 4000);
    });
}
ipcMain.handle('get-system-info', () => chGetSystemInfo());
app.on('before-quit', () => { chSysStopPoller(); });
process.on('exit', () => { if (chSysPoller) { try { chSysPoller.kill(); } catch (e) {} } });

// ---- 网络与VPN（mihomo 内核）----
const vpnWcReadyMap = new WeakMap();
function vpnWcIsReady(wc) {
    if (!wc || wc.isDestroyed()) return false;
    let st = vpnWcReadyMap.get(wc);
    if (!st) {
        st = { ready: false };
        vpnWcReadyMap.set(wc, st);
        try { st.ready = !wc.isLoading() && !!wc.getURL(); } catch (e) { st.ready = false; }
        try { wc.on('dom-ready', () => { st.ready = true; }); } catch (e) {}
        try { wc.on('did-finish-load', () => { st.ready = true; }); } catch (e) {}
        try { wc.on('did-start-navigation', () => { st.ready = false; }); } catch (e) {}
        try { wc.on('did-start-loading', () => { st.ready = false; }); } catch (e) {}
        try { wc.on('render-process-gone', () => { st.ready = false; }); } catch (e) {}
        try { wc.on('destroyed', () => { st.ready = false; }); } catch (e) {}
    }
    return st.ready && !wc.isDestroyed();
}
function vpnBroadcast(channel, data) {
    try {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        const wc = mainWindow.webContents;
        if (!wc || wc.isDestroyed()) return;
        if (!vpnWcIsReady(wc)) return;
        wc.send(channel, data);
    } catch (e) {}
}
function vpnApplyAppProxy(proxyRules) {
    return new Promise((resolve) => {
        try {
            const ses = session.defaultSession;
            if (!ses) return resolve({ ok: false, error: 'session 不可用' });
            const rules = String(proxyRules || '').trim();
            const cfg = rules ? { proxyRules: rules, proxyBypassRules: '<local>' } : { mode: 'system' };
            ses.setProxy(cfg).then(() => {
                try { ses.closeAllConnections(); } catch (e) {}
                resolve({ ok: true });
            }).catch((e) => resolve({ ok: false, error: (e && e.message) || String(e) }));
        } catch (e) { resolve({ ok: false, error: (e && e.message) || String(e) }); }
    });
}
vpnController.setEmitter(vpnBroadcast);
app.on('before-quit', () => { try { vpnController.shutdown(); } catch (e) {} });
process.on('exit', () => { try { vpnController.shutdown(); } catch (e) {} });
function vpnWrap(fn) {
    return async (...args) => {
        try { return await fn(...args); } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
    };
}
ipcMain.handle('vpn-status', vpnWrap(async () => vpnController.getStatus()));
ipcMain.handle('vpn-core-ensure', vpnWrap(async () => vpnController.ensureCore()));
ipcMain.handle('vpn-core-pick', vpnWrap(async () => {
    const r = await dialog.showOpenDialog(mainWindow, {
        title: '选择 mihomo / Clash 内核可执行文件',
        properties: ['openFile'],
        filters: [{ name: '内核可执行文件', extensions: ['exe'] }, { name: '所有文件', extensions: ['*'] }]
    });
    if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
    return vpnController.setCoreFile(r.filePaths[0]);
}));
ipcMain.handle('vpn-start', vpnWrap(async () => vpnController.startCore()));
ipcMain.handle('vpn-stop', vpnWrap(async () => vpnController.stopCore()));
ipcMain.handle('vpn-restart', vpnWrap(async () => vpnController.restartCore()));
ipcMain.handle('vpn-profiles', vpnWrap(async () => vpnController.listProfiles()));
ipcMain.handle('vpn-profile-import', vpnWrap(async () => {
    const r = await dialog.showOpenDialog(mainWindow, {
        title: '导入 Clash 配置',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Clash / YAML 配置', extensions: ['yaml', 'yml', 'txt'] }, { name: '所有文件', extensions: ['*'] }]
    });
    if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
    const added = [], errors = [];
    for (const fp of r.filePaths) {
        try { added.push(vpnController.importProfileFile(fp)); } catch (e) { errors.push(path.basename(fp) + '：' + ((e && e.message) || e)); }
    }
    const st = vpnController.getStatus();
    if (added.length && !st.settings.activeProfile) { try { await vpnController.selectProfile(added[0].id); } catch (e) {} }
    return { ok: added.length > 0, added: added.map((p) => ({ id: p.id, name: p.name })), errors };
}));
ipcMain.handle('vpn-profile-add-url', vpnWrap(async (event, payload) => {
    payload = payload || {};
    const entry = await vpnController.addProfileUrl(payload.url, payload.name);
    return { ok: true, profile: { id: entry.id, name: entry.name } };
}));
ipcMain.handle('vpn-profile-update', vpnWrap(async (event, id) => vpnController.updateProfileUrl(String(id || ''))));
ipcMain.handle('vpn-profile-select', vpnWrap(async (event, id) => vpnController.selectProfile(String(id || ''))));
ipcMain.handle('vpn-profile-delete', vpnWrap(async (event, id) => {
    vpnController.deleteProfile(String(id || ''));
    const st = vpnController.getStatus();
    if (st.running) { const r = await vpnController.restartCore(); if (r && !r.ok) return { ok: false, error: r.error || '配置已删除，但重启内核失败' }; }
    return { ok: true };
}));
ipcMain.handle('vpn-proxies', vpnWrap(async () => vpnController.getProxies()));
ipcMain.handle('vpn-select-proxy', vpnWrap(async (event, payload) => {
    payload = payload || {};
    return vpnController.selectProxy(String(payload.group || ''), String(payload.name || ''));
}));
ipcMain.handle('vpn-proxy-delay', vpnWrap(async (event, payload) => {
    payload = payload || {};
    return vpnController.proxyDelay(String(payload.name || ''), { group: !!payload.group, url: payload.url, timeout: payload.timeout });
}));
ipcMain.handle('vpn-rules', vpnWrap(async () => vpnController.getRules()));
ipcMain.handle('vpn-set-mode', vpnWrap(async (event, mode) => vpnController.setMode(String(mode || ''))));
ipcMain.handle('vpn-connections-close', vpnWrap(async (event, id) => vpnController.closeConnection(String(id || ''))));
ipcMain.handle('vpn-connections-close-all', vpnWrap(async () => vpnController.closeAllConnections()));
ipcMain.handle('vpn-system-proxy', vpnWrap(async (event, enable) => vpnController.setSystemProxy(!!enable)));
ipcMain.handle('vpn-app-proxy', vpnWrap(async (event, enable) => vpnController.setAppProxy(!!enable)));
ipcMain.handle('vpn-settings-save', vpnWrap(async (event, patch) => vpnController.updateSettings(patch || {})));
ipcMain.handle('vpn-logs-get', vpnWrap(async () => ({ ok: true, logs: vpnController.getLogs() })));
ipcMain.handle('vpn-open-dir', vpnWrap(async () => {
    const dir = path.join(app.getPath('userData'), 'vpn');
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
    await shell.openPath(dir);
    return { ok: true, dir: dir };
}));

/* ================= 截图工具 ================= */
const SS_HOTKEY = 'CommandOrControl+Alt+Shift+S';
const SS_HOTKEY_LABEL = 'Ctrl+Shift+Alt+S';
let ssRegisteredHotkey = SS_HOTKEY;
function ssHotkeyAccel(cfg) {
    return String((cfg && cfg.hotkey) || SS_HOTKEY_LABEL).replace(/Ctrl/g, 'CommandOrControl').replace(/Meta/g, 'CommandOrControl');
}
let ssConfigMemo = null;
let ssOverlays = [];
let ssModeActive = false;
let ssActiveDisplayId = 0;
let ssActivePollTimer = null;
function ssCursorDisplayId() {
    try {
        const p = screen.getCursorScreenPoint();
        const d = screen.getDisplayNearestPoint(p);
        if (d) return d.id;
    } catch (e) {}
    return 0;
}
const ssFadeTokens = new WeakMap();
function ssFadeWin(win, to, dur) {
    try {
        if (!win || win.isDestroyed()) return;
        const tk = (ssFadeTokens.get(win) || 0) + 1;
        ssFadeTokens.set(win, tk);
        to = Math.max(0, Math.min(1, Number(to) || 0));
        const from = Math.max(0, Math.min(1, Number(win.getOpacity()) || 0));
        if (!dur || dur <= 0) { try { win.setOpacity(to); } catch (e) {} return; }
        const t0 = Date.now();
        const iv = setInterval(function () {
            try {
                if (!win || win.isDestroyed() || ssFadeTokens.get(win) !== tk) { clearInterval(iv); return; }
                const k = Math.min(1, (Date.now() - t0) / dur);
                try { win.setOpacity(from + (to - from) * k); } catch (e) {}
                if (k >= 1) clearInterval(iv);
            } catch (e) { clearInterval(iv); }
        }, 16);
    } catch (e) {}
}
function ssSetActiveDisplay(id) {
    id = Number(id) || 0;
    if (!id || id === ssActiveDisplayId) return;
    ssActiveDisplayId = id;
    for (const o of ssOverlays) {
        try { if (o.win && !o.win.isDestroyed()) o.win.webContents.send('ss-overlay-active', id); } catch (e) {}
    }
    let activeEntry = null;
    for (const o of ssOverlays) {
        if (!o || !o.win || o.win.isDestroyed()) continue;
        const isA = o.display && Number(o.display.id) === id;
        if (!isA) {
            // 非当前显示器：隐藏覆盖层，露出正常桌面（并取消可能还在进行的淡入动画）
            ssFadeWin(o.win, 0, 0);
            continue;
        }
        activeEntry = o;
        try { o.win.moveTop(); } catch (e) {}
        if (o.bgReady) {
            ssFadeWin(o.win, 1, 120);
        } else if (!o.bgSent) {
            // 鼠标移入该显示器后才把该屏的冻结预览图发过去加载
            o.bgSent = true;
            if (!o.bgUrl) {
                o.bgReady = true;
                ssFadeWin(o.win, 1, 120);
            } else {
                try { o.win.webContents.send('ss-overlay-bg', { displayId: id, background: o.bgUrl }); } catch (e) {}
            }
        }
    }
    if (activeEntry && activeEntry.win && !activeEntry.win.isDestroyed()) {
        try { activeEntry.win.focus(); } catch (e) {}
    }
}
function ssStartActivePoll() {
    ssStopActivePoll();
    ssActivePollTimer = setInterval(function () {
        try {
            const id = ssCursorDisplayId();
            if (id && id !== ssActiveDisplayId) ssSetActiveDisplay(id);
        } catch (e) {}
    }, 100);
}
function ssStopActivePoll() {
    if (ssActivePollTimer) { clearInterval(ssActivePollTimer); ssActivePollTimer = null; }
}
let ssSession = null;
let ssGlobalShortcutsOn = true;

function ssSleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function ssConfigPath() { return path.join(app.getPath('userData'), 'screenshot-config.json'); }
function ssDefaultDir() {
    try { return path.join(app.getPath('pictures'), '截图'); } catch (e) { return path.join(os.homedir(), 'Pictures', '截图'); }
}
function ssLoadConfig() {
    if (ssConfigMemo) return ssConfigMemo;
    const c = { hotkeyEnabled: true, saveDir: '', hotkey: SS_HOTKEY_LABEL };
    try {
        const raw = JSON.parse(fs.readFileSync(ssConfigPath(), 'utf8'));
        if (raw && typeof raw === 'object') {
            if (typeof raw.hotkeyEnabled === 'boolean') c.hotkeyEnabled = raw.hotkeyEnabled;
            if (typeof raw.saveDir === 'string' && raw.saveDir.trim()) c.saveDir = raw.saveDir.trim();
            if (typeof raw.hotkey === 'string' && /^[A-Za-z0-9+]+$/.test(raw.hotkey.trim())) c.hotkey = raw.hotkey.trim();
        }
    } catch (e) {}
    if (!c.saveDir) c.saveDir = ssDefaultDir();
    ssConfigMemo = c;
    return c;
}
function ssSaveConfig(next) {
    ssConfigMemo = next;
    try { fs.writeFileSync(ssConfigPath(), JSON.stringify(next, null, 2), 'utf8'); } catch (e) {}
}
function ssHwndOf(win) {
    try {
        const buf = win.getNativeWindowHandle();
        if (buf && buf.length >= 8) return Number(buf.readBigUInt64LE(0));
        if (buf && buf.length >= 4) return buf.readUInt32LE(0);
    } catch (e) {}
    return 0;
}
function ssMakeOutPath(dir) {
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const base = '截图_' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '_' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
    let p = path.join(dir, base + '.png');
    let i = 2;
    while (fs.existsSync(p)) { p = path.join(dir, base + '_' + i + '.png'); i++; }
    return p;
}
function ssImageIsBlank(filePath) {
    try {
        const img = nativeImage.createFromPath(filePath);
        if (!img || img.isEmpty()) return true;
        const size = img.getSize();
        if (!size.width || !size.height) return true;
        const bmp = img.toBitmap();
        const total = bmp.length;
        if (!total) return true;
        const step = Math.max(4, Math.floor(total / 6000 / 4) * 4);
        for (let i = 0; i + 3 < total; i += step) {
            const b = bmp[i], g = bmp[i + 1], r = bmp[i + 2], a = bmp[i + 3];
            if (a > 8 && (r > 10 || g > 10 || b > 10)) return false;
        }
        return true;
    } catch (e) { return false; }
}
function ssNotifySystem(outPath, info) {
    try {
        const { Notification } = require('electron');
        if (!Notification || typeof Notification.isSupported !== 'function' || !Notification.isSupported()) return;
        const opts = {
            title: '截图完成',
            body: (info && info.name ? info.name : '截图') + ' 已保存到 ' + ((info && info.dir) || '') + (((info && info.source) === 'editor') ? '' : ' 并复制到剪贴板'),
            silent: false
        };
        try {
            const iconPath = path.join(__dirname, 'file_icon.ico');
            if (fs.existsSync(iconPath)) opts.icon = iconPath;
        } catch (e) {}
        const n = new Notification(opts);
        n.on('click', function () {
            try { shell.showItemInFolder(outPath); } catch (e) {}
        });
        n.show();
    } catch (e) {}
}
function copyFileToSystemClipboard(filePath) {
    return new Promise((resolve) => {
        try {
            const p = String(filePath || '');
            if (!p) return resolve({ ok: false, error: '路径无效' });
            if (!fs.existsSync(p)) return resolve({ ok: false, error: '文件不存在' });
            const escaped = p.replace(/'/g, "''");
            const ps = "$ErrorActionPreference='SilentlyContinue'; Add-Type -AssemblyName System.Windows.Forms; " +
                "$col = New-Object System.Collections.Specialized.StringCollection; " +
                "[void]$col.Add('" + escaped + "'); " +
                "$do = New-Object System.Windows.Forms.DataObject; $do.SetFileDropList($col); " +
                "$ms = New-Object System.IO.MemoryStream; $bw = New-Object System.IO.BinaryWriter($ms); $bw.Write([uint32]5); $bw.Flush(); $ms.Position = 0; " +
                "$do.SetData('Preferred DropEffect', $false, $ms); " +
                "for ($i = 0; $i -lt 12; $i++) { try { [System.Windows.Forms.Clipboard]::SetDataObject($do, $true); exit 0 } catch { Start-Sleep -Milliseconds 100 } }; exit 1";
            execFile('powershell.exe', ['-NoProfile', '-STA', '-Command', ps], { timeout: 10000, windowsHide: true }, (err) => {
                if (err) return resolve({ ok: false, error: '复制文件到剪贴板失败' });
                resolve({ ok: true });
            });
        } catch (e) { resolve({ ok: false, error: (e && e.message) || String(e) }); }
    });
}
function ssFinishCapture(outPath, extra) {
    let stat = {};
    try { stat = fs.statSync(outPath); } catch (e) {}
    let img = null;
    try { img = nativeImage.createFromPath(outPath); } catch (e) {}
    const size = img && !img.isEmpty() ? img.getSize() : { width: 0, height: 0 };
    try { copyFileToSystemClipboard(outPath).catch(function () {}); } catch (e) {}
    const info = {
        ok: true, path: outPath, name: path.basename(outPath), dir: path.dirname(outPath),
        width: size.width, height: size.height, size: stat.size || 0,
        mode: (extra && extra.mode) || 'window',
        source: (extra && extra.source) || '',
        ts: Date.now()
    };
    try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('screenshot-captured', info); } catch (e) {}
    try { ssNotifySystem(outPath, info); } catch (e) {}
    return info;
}
async function ssFindWindowSource(hwnd, sourceId) {
    try {
        let tw = 1920, th = 1080;
        try {
            const displays = screen.getAllDisplays();
            for (const d of displays) {
                const w = Math.round((d.bounds.width || 0) * (d.scaleFactor || 1));
                const h = Math.round((d.bounds.height || 0) * (d.scaleFactor || 1));
                if (w > tw) tw = w;
                if (h > th) th = h;
            }
        } catch (e) {}
        const desktopCapturer = require('electron').desktopCapturer;
        const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: tw, height: th }, fetchWindowIcons: false });
        if (sourceId) {
            const byId = sources.find((s) => s.id === sourceId);
            if (byId) return byId;
        }
        if (hwnd) {
            const hid = 'window:' + hwnd + ':';
            return sources.find((s) => s.id && s.id.indexOf(hid) === 0) || null;
        }
    } catch (e) {}
    return null;
}
/* 现代 GPU 渲染窗口（任务管理器 / UWP 等）：PrintWindow 与 desktopCapturer 缩略图均为黑屏，统一强制走 WGC 单帧 */
const REC_FORCE_WGC_RE = /^(taskmgr|applicationframehost|systemsettings|calculatorapp|screenclippinghost|lockapp|searchapp|startmenuexperiencehost)$/i;
function recIsForceWgcExe(exe) {
    const base = String(exe || '').replace(/^.*[\\\/]/, '').replace(/\.exe$/i, '').trim();
    return !!base && REC_FORCE_WGC_RE.test(base);
}
function recImageLooksBlank(img) {
    try {
        if (!img || img.isEmpty()) return true;
        const bmp = img.toBitmap();
        if (!bmp || bmp.length < 16) return true;
        const total = Math.floor(bmp.length / 4);
        const step = Math.max(1, Math.floor(total / 2500));
        const bins = new Array(16);
        for (let k = 0; k < 16; k++) bins[k] = 0;
        let n = 0;
        for (let p = 0; p < total; p += step) {
            const i = p * 4;
            const lum = (bmp[i + 2] * 0.2126 + bmp[i + 1] * 0.7152 + bmp[i] * 0.0722);
            const b = Math.max(0, Math.min(15, Math.floor(lum / 16)));
            bins[b]++; n++;
        }
        if (!n) return true;
        let maxN = 0;
        for (let k = 0; k < 16; k++) if (bins[k] > maxN) maxN = bins[k];
        return (maxN / n) >= 0.955;
    } catch (e) { return false; }
}
async function recWgcSnapToPng(hwnd, outPath, timeoutMs) {
    try {
        if (!hwnd || !outPath) return false;
        const r = await recNative.snapWindow(hwnd, outPath, timeoutMs || 6500);
        if (r && r.ok && fs.existsSync(outPath)) {
            try { if (fs.statSync(outPath).size > 0) return true; } catch (e) {}
        }
        try { if (fs.existsSync(outPath)) fs.unlinkSync(outPath); } catch (e) {}
    } catch (e) {}
    return false;
}
async function recWgcThumbDataUrl(hwnd) {
    let tmp = '';
    try {
        tmp = path.join(os.tmpdir(), 'upload-system-wgc-thumb-' + Date.now() + '-' + Math.floor(Math.random() * 1e6) + '.png');
        const ok = await recWgcSnapToPng(hwnd, tmp, 6500);
        if (!ok) return '';
        let url = '';
        try {
            let img = nativeImage.createFromPath(tmp);
            if (img && !img.isEmpty()) {
                const sz = img.getSize();
                if (sz.width > 320) img = img.resize({ width: 320, quality: 'good' });
                url = img.toDataURL();
            }
        } catch (e) {}
        try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch (e) {}
        return url;
    } catch (e) {
        try { if (tmp && fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch (e2) {}
        return '';
    }
}
async function ssCaptureWindow(hwnd, sourceId, exe) {
    const cfg = ssLoadConfig();
    const outPath = ssMakeOutPath(cfg.saveDir);
    const forceWgc = recIsForceWgcExe(exe);
    let r = null;
    if (hwnd && !forceWgc) {
        try { r = await ssCapture.captureWindowToFile(hwnd, outPath); } catch (e) { r = { ok: false, error: (e && e.message) || String(e) }; }
    }
    let okImg = false;
    if (r && r.ok && fs.existsSync(outPath)) {
        if (!ssImageIsBlank(outPath)) okImg = true;
        else { try { fs.unlinkSync(outPath); } catch (e) {} }
    }
    // WGC 单帧回退：任务管理器等 GPU 渲染窗口 PrintWindow 为黑屏；强制 WGC 窗口跳过 PrintWindow 直接走这里
    if (!okImg && hwnd) {
        if (await recWgcSnapToPng(hwnd, outPath, 6500)) {
            if (!ssImageIsBlank(outPath)) okImg = true;
            else { try { fs.unlinkSync(outPath); } catch (e) {} }
        }
    }
    if (!okImg) {
        // 回退：desktopCapturer 该窗口的高清缩略图
        try {
            const src = await ssFindWindowSource(hwnd, sourceId);
            if (src && src.thumbnail && !src.thumbnail.isEmpty()) {
                fs.writeFileSync(outPath, src.thumbnail.toPNG());
                if (!ssImageIsBlank(outPath)) okImg = true;
            }
        } catch (e) {}
    }
    if (!okImg) {
        try { if (fs.existsSync(outPath)) fs.unlinkSync(outPath); } catch (e) {}
        return { ok: false, error: (r && r.error) || '截取窗口失败（该窗口可能无法捕获）' };
    }
    return ssFinishCapture(outPath, { mode: 'window', source: okImg ? 'win' : 'thumb' });
}
function ssDestroyOverlays() {
    const wasRecord = !!(ssSession && ssSession.mode === 'record');
    ssStopActivePoll();
    ssActiveDisplayId = 0;
    const list = ssOverlays.slice();
    ssOverlays = [];
    ssModeActive = false;
    for (const o of list) { try { if (o.win && !o.win.isDestroyed()) o.win.destroy(); } catch (e) {} }
    if (ssSession) { try { fs.unlinkSync(ssSession.vsPath); } catch (e) {} ssSession = null; }
    // 截图/取消等非录制流程结束后恢复后台节流；录制流程保持到录制结束由 record-set-active 恢复
    if (!wasRecord) { try { if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) mainWindow.webContents.setBackgroundThrottling(true); } catch (e) {} }
}
function ssHideOverlays() {
    for (const o of ssOverlays) { try { if (o.win && !o.win.isDestroyed()) o.win.hide(); } catch (e) {} }
}
function ssFadeInOverlays() {
    const wins = ssOverlays.map((o) => o.win).filter((w) => w && !w.isDestroyed());
    if (!wins.length) return;
    for (const w of wins) { try { w.setOpacity(0); } catch (e) {} }
    const t0 = Date.now();
    const dur = 150;
    const timer = setInterval(() => {
        const k = Math.min(1, (Date.now() - t0) / dur);
        for (const w of wins) {
            if (!w.isDestroyed()) { try { w.setOpacity(k); } catch (e) {} }
        }
        if (k >= 1) clearInterval(timer);
    }, 16);
}
function ssDisplayPhysRect(d) {
    try {
        if (d && typeof screen.dipToScreenPoint === 'function') {
            const p1 = screen.dipToScreenPoint({ x: d.bounds.x, y: d.bounds.y });
            const p2 = screen.dipToScreenPoint({ x: d.bounds.x + d.bounds.width, y: d.bounds.y + d.bounds.height });
            if (p1 && p2) return { x: p1.x, y: p1.y, w: Math.max(1, p2.x - p1.x), h: Math.max(1, p2.y - p1.y) };
        }
    } catch (e) {}
    const sf = (d && d.scaleFactor) || 1;
    const b = (d && d.bounds) || { x: 0, y: 0, width: 0, height: 0 };
    return { x: Math.round(b.x * sf), y: Math.round(b.y * sf), w: Math.max(1, Math.round(b.width * sf)), h: Math.max(1, Math.round(b.height * sf)) };
}
function ssToDip(x, y) {
    try {
        if (typeof screen.screenToDipPoint === 'function') {
            const p = screen.screenToDipPoint({ x: x, y: y });
            if (p) return { x: p.x, y: p.y };
        }
    } catch (e) {}
    let sf = 1;
    try { sf = (screen.getPrimaryDisplay().scaleFactor) || 1; } catch (e) { sf = 1; }
    return { x: x / sf, y: y / sf };
}
function ssDipRectToPhys(overlayWin, display, rectGlobalDip) {
    try {
        if (typeof screen.dipToScreenRect === 'function') {
            const p = screen.dipToScreenRect(overlayWin, { x: rectGlobalDip.x, y: rectGlobalDip.y, width: rectGlobalDip.width, height: rectGlobalDip.height });
            if (p && p.width > 0 && p.height > 0) return p;
        }
    } catch (e) {}
    const sf = (display && display.scaleFactor) || 1;
    const bx = (display && display.bounds && display.bounds.x) || 0;
    const by = (display && display.bounds && display.bounds.y) || 0;
    return {
        x: Math.round(bx * sf + rectGlobalDip.x * sf),
        y: Math.round(by * sf + rectGlobalDip.y * sf),
        width: Math.max(1, Math.round(rectGlobalDip.width * sf)),
        height: Math.max(1, Math.round(rectGlobalDip.height * sf))
    };
}
async function ssHandleRegionPick(overlayWin, payload) {
    const entry = ssOverlays.find((o) => o.win === overlayWin) || null;
    let display = entry && entry.display;
    if (!display) { try { display = screen.getPrimaryDisplay(); } catch (e) { display = null; } }
    const session = ssSession;
    ssSession = null;
    const rx = Math.max(0, Math.round(Number(payload.x) || 0));
    const ry = Math.max(0, Math.round(Number(payload.y) || 0));
    const rw = Math.max(1, Math.round(Number(payload.w) || 0));
    const rh = Math.max(1, Math.round(Number(payload.h) || 0));
    const sf = (display && display.scaleFactor) || 1;
    let phys = entry && entry.phys;
    if (!phys && display) { try { phys = ssDisplayPhysRect(display); } catch (e) { phys = null; } }
    ssDestroyOverlays();
    try { if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) mainWindow.webContents.setBackgroundThrottling(true); } catch (e) {}
    const cfg = ssLoadConfig();
    const outPath = ssMakeOutPath(cfg.saveDir);
    let okImg = false;
    let err = '';
    try {
        if (session && phys && fs.existsSync(session.vsPath)) {
            const full = nativeImage.createFromPath(session.vsPath);
            const fsz = full && !full.isEmpty() ? full.getSize() : { width: 0, height: 0 };
            const x0 = Math.max(0, Math.round(phys.x - session.vsX + rx * sf));
            const y0 = Math.max(0, Math.round(phys.y - session.vsY + ry * sf));
            const w0 = Math.max(1, Math.round(rw * sf));
            const h0 = Math.max(1, Math.round(rh * sf));
            const cw = Math.min(w0, fsz.width - x0);
            const ch = Math.min(h0, fsz.height - y0);
            if (cw > 0 && ch > 0) {
                const part = full.crop({ x: x0, y: y0, width: cw, height: ch });
                fs.writeFileSync(outPath, part.toPNG());
                okImg = true;
            }
        }
    } catch (e) { err = (e && e.message) || String(e); }
    try { if (session && session.vsPath) fs.unlinkSync(session.vsPath); } catch (e) {}
    if (okImg && fs.existsSync(outPath) && fs.statSync(outPath).size > 0) {
        return ssFinishCapture(outPath, { mode: 'region', source: 'bg' });
    }
    try { if (fs.existsSync(outPath)) fs.unlinkSync(outPath); } catch (e) {}
    const emsg = err || '区域截图失败';
    try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('screenshot-captured', { ok: false, error: emsg }); } catch (e) {}
    return { ok: false, error: emsg };
}
async function startScreenshotMode(trigger, mode) {
    if (process.platform !== 'win32') return { ok: false, error: '截图工具仅支持 Windows' };
    if (ssModeActive) return { ok: true, already: true };
    ssModeActive = true;
    try {
        const displays = screen.getAllDisplays();
        if (!displays.length) { ssModeActive = false; return { ok: false, error: '未找到显示器' }; }
        // 先抓取整个虚拟屏幕作为覆盖层背景（冻结画面，物理像素）
        const bgDir = path.join(os.tmpdir(), 'upload-system-shot-bg');
        try { fs.mkdirSync(bgDir, { recursive: true }); } catch (e) {}
        try { for (const f of fs.readdirSync(bgDir)) { if (/^ss_bg_.*\.png$/.test(f)) { try { fs.unlinkSync(path.join(bgDir, f)); } catch (e) {} } } } catch (e) {}
        const vsPath = path.join(bgDir, 'ss_bg_' + Date.now() + '.png');
        const vsRes = await ssCapture.captureVirtualScreenToFile(vsPath);
        if (!vsRes || !vsRes.ok) { ssModeActive = false; return { ok: false, error: (vsRes && vsRes.error) || '抓取屏幕画面失败' }; }
        let vsImg = null;
        try { vsImg = nativeImage.createFromPath(vsPath); } catch (e) {}
        const vsImgSize = vsImg && !vsImg.isEmpty() ? vsImg.getSize() : { width: 0, height: 0 };
        ssSession = { vsPath: vsPath, vsX: vsRes.x || 0, vsY: vsRes.y || 0, vsW: vsRes.width || 0, vsH: vsRes.height || 0, mode: mode === 'record' ? 'record' : 'shot' };
        // 覆盖层会盖住主窗口：提前关闭主窗口后台节流，避免 Chromium 判定遮挡而暂停/空白背景视频
        try { if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) mainWindow.webContents.setBackgroundThrottling(false); } catch (e) {}
        const created = [];
        for (const d of displays) {
            // 多显示器：每个覆盖层窗口按显示器 bounds 绝对定位；不传 fullscreen（隐藏构造时会被系统收敛到工作区高度，漏掉任务栏），show 后再 setBounds 铺满整屏
            const db = d.bounds || d.workArea;
            const win = new BrowserWindow({
                x: Math.round(db.x), y: Math.round(db.y),
                width: Math.max(1, Math.round(db.width)), height: Math.max(1, Math.round(db.height)),
                frame: false, backgroundColor: '#000000', hasShadow: false, opacity: 0,
                resizable: false, movable: false, minimizable: false, maximizable: false,
                skipTaskbar: true, focusable: true, show: false,
                webPreferences: {
                    preload: path.join(__dirname, 'screenshot_preload.js'),
                    contextIsolation: true, nodeIntegration: false, sandbox: false, backgroundThrottling: false
                }
            });
            try { win.setAlwaysOnTop(true, 'screen-saver'); } catch (e) {}
            try { win.setSkipTaskbar(true); } catch (e) {}
            const phys = ssDisplayPhysRect(d);
            let bgUrl = '';
            try {
                if (vsImg && !vsImg.isEmpty() && ssSession) {
                    const cx = Math.max(0, Math.round(phys.x - ssSession.vsX));
                    const cy = Math.max(0, Math.round(phys.y - ssSession.vsY));
                    const cw = Math.min(vsImgSize.width - cx, phys.w);
                    const ch = Math.min(vsImgSize.height - cy, phys.h);
                    if (cw > 0 && ch > 0) {
                        const part = vsImg.crop({ x: cx, y: cy, width: cw, height: ch });
                        bgUrl = 'data:image/png;base64,' + part.toPNG().toString('base64');
                    }
                }
            } catch (e) {}
            ssOverlays.push({ win: win, display: d, phys: phys, bgUrl: bgUrl, bgReady: false, bgSent: false });
            created.push(win);
        }
        // 等待所有 overlay 页面加载完成
        await Promise.all(created.map((win) => new Promise((resolve) => {
            let done = false;
            const fin = () => { if (done) return; done = true; resolve(); };
            try {
                win.webContents.once('did-finish-load', fin);
                win.webContents.once('did-fail-load', fin);
                win.loadFile(path.join(__dirname, 'screenshot_overlay.html')).catch(fin);
                setTimeout(fin, 3000);
            } catch (e) { fin(); }
        })));
        // 枚举当前窗口（物理像素 → 转 Electron DIP 坐标）
        const selfHwnds = new Set();
        for (const o of ssOverlays) { const h = ssHwndOf(o.win); if (h) selfHwnds.add(h); }
        let wins = [];
        try {
            const r = await ssCapture.listNativeWindows();
            if (r && r.ok && Array.isArray(r.windows)) wins = r.windows;
        } catch (e) {}
        const dipWins = [];
        for (const w of wins) {
            const hwndNum = Number(w.hwnd) || 0;
            if (!hwndNum || selfHwnds.has(hwndNum)) continue;
            try {
                const p1 = ssToDip(w.x, w.y);
                const p2 = ssToDip(w.x + w.w, w.y + w.h);
                dipWins.push({
                    hwnd: hwndNum, title: w.title || '', exe: w.exe || '',
                    x: p1.x, y: p1.y, w: Math.max(1, p2.x - p1.x), h: Math.max(1, p2.y - p1.y),
                    pw: w.w, ph: w.h
                });
            } catch (e) {}
        }
        ssActiveDisplayId = ssCursorDisplayId();
        for (const o of ssOverlays) {
            try {
                if (o.win && !o.win.isDestroyed()) {
                    o.win.webContents.send('ss-overlay-init', {
                        displayId: o.display.id,
                        bounds: o.display.bounds,
                        scaleFactor: o.display.scaleFactor || 1,
                        background: (Number(o.display && o.display.id) === Number(ssActiveDisplayId)) ? (o.bgUrl || '') : '',
                        windows: dipWins,
                        mode: (ssSession && ssSession.mode) || 'shot',
                        activeDisplayId: ssActiveDisplayId
                    });
                }
            } catch (e) {}
        }
        // 等各覆盖层的冻结背景图解码完成（或超时）后再显示，避免先黑屏
        await Promise.all(ssOverlays.map((o) => new Promise((resolve) => {
            o.readyResolve = resolve;
            setTimeout(resolve, 800);
        })));
        for (const o of ssOverlays) {
            try {
                const win = o && o.win;
                if (win && !win.isDestroyed()) {
                    const db = (o.display && (o.display.bounds || o.display.workArea)) || null;
                    win.show();
                    // 构造阶段窗口会被 Windows/Electron 限制在工作区（不含任务栏），show 后按显示器完整 bounds 重新定位才能铺满整屏
                    if (db) {
                        win.setBounds({
                            x: Math.round(db.x), y: Math.round(db.y),
                            width: Math.max(1, Math.round(db.width)), height: Math.max(1, Math.round(db.height))
                        });
                    }
                    try { win.setAlwaysOnTop(true, 'screen-saver'); } catch (e) {}
                    win.moveTop();
                }
            } catch (e) {}
        }
        // 仅显示鼠标所在显示器的覆盖层；其他屏保持 opacity 0，等鼠标移入再按需加载预览图并淡入
        let activeEntry = null;
        for (const o of ssOverlays) {
            if (o && o.display && Number(o.display.id) === Number(ssActiveDisplayId)) { activeEntry = o; break; }
        }
        if (activeEntry && activeEntry.win && !activeEntry.win.isDestroyed()) {
            try { activeEntry.win.setOpacity(0); } catch (e) {}
            ssFadeWin(activeEntry.win, 1, 150);
            try { activeEntry.win.focus(); } catch (e) {}
        } else if (created[0] && !created[0].isDestroyed()) {
            try { created[0].focus(); } catch (e) {}
        }
        ssStartActivePoll();
        return { ok: true };
    } catch (e) {
        ssDestroyOverlays();
        try { if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) mainWindow.webContents.setBackgroundThrottling(true); } catch (e2) {}
        return { ok: false, error: (e && e.message) || String(e) };
    }
}
function ssReapplyHotkey() {
    try {
        const gs = require('electron').globalShortcut;
        try { gs.unregister(SS_HOTKEY); } catch (e0) {}
        if (ssRegisteredHotkey && ssRegisteredHotkey !== SS_HOTKEY) { try { gs.unregister(ssRegisteredHotkey); } catch (e1) {} }
        const cfg = ssLoadConfig();
        const acc = ssHotkeyAccel(cfg);
        ssRegisteredHotkey = acc;
        if (ssGlobalShortcutsOn && cfg && cfg.hotkeyEnabled) {
            gs.register(acc, () => { startScreenshotMode('hotkey').catch(function () {}); });
        }
    } catch (e) {}
}
ipcMain.handle('screenshot-get-config', () => {
    const c = ssLoadConfig();
    return { ok: true, hotkeyEnabled: !!c.hotkeyEnabled, saveDir: c.saveDir, hotkey: c.hotkey || SS_HOTKEY_LABEL };
});
ipcMain.handle('screenshot-set-config', (event, patch) => {
    const cur = ssLoadConfig();
    const next = Object.assign({}, cur);
    if (patch && typeof patch.hotkeyEnabled === 'boolean') next.hotkeyEnabled = patch.hotkeyEnabled;
    if (patch && typeof patch.hotkey === 'string') {
        const hk = patch.hotkey.trim().replace(/\s+/g, '');
        if (hk && /^[A-Za-z0-9+]+$/.test(hk)) next.hotkey = hk;
    }
    ssSaveConfig(next);
    ssReapplyHotkey();
    return { ok: true, hotkeyEnabled: !!next.hotkeyEnabled, saveDir: next.saveDir, hotkey: next.hotkey || SS_HOTKEY_LABEL };
});
ipcMain.handle('screenshot-pick-dir', async () => {
    try {
        const r = await dialog.showOpenDialog(mainWindow, { title: '选择截图保存目录', properties: ['openDirectory', 'createDirectory'] });
        if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
        const cur = ssLoadConfig();
        const next = Object.assign({}, cur, { saveDir: r.filePaths[0] });
        ssSaveConfig(next);
        return { ok: true, saveDir: next.saveDir };
    } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
});
ipcMain.handle('screenshot-open-dir', async () => {
    const c = ssLoadConfig();
    try { fs.mkdirSync(c.saveDir, { recursive: true }); } catch (e) {}
    try { await shell.openPath(c.saveDir); } catch (e) {}
    return { ok: true, dir: c.saveDir };
});
ipcMain.handle('screenshot-copy-file', (event, filePath) => copyFileToSystemClipboard(filePath));
ipcMain.handle('screenshot-start', async () => startScreenshotMode('ui'));
ipcMain.handle('screenshot-capture-window', async (event, payload) => {
    payload = payload || {};
    const hwnd = Number(payload.hwnd) || 0;
    return ssCaptureWindow(hwnd, String(payload.sourceId || ''), String(payload.exe || ''));
});
ipcMain.handle('screenshot-list-windows', async () => {
    try {
        const desktopCapturer = require('electron').desktopCapturer;
        const nativePromise = ssCapture.listNativeWindows().catch(function () { return { ok: false, windows: [] }; });
        const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 480, height: 300 }, fetchWindowIcons: true });
        const nativeRes = await nativePromise;
        const exeMap = {}, sizeMap = {};
        if (nativeRes && nativeRes.ok) {
            for (const w of nativeRes.windows || []) {
                const h = Number(w.hwnd) || 0;
                if (!h) continue;
                exeMap[h] = w.exe || '';
                sizeMap[h] = { w: w.w || 0, h: w.h || 0 };
            }
        }
        const list = [];
        for (const s of sources) {
            if (!s || !s.name) continue;
            if (!s.thumbnail || s.thumbnail.isEmpty()) continue;
            let thumb = '';
            try { thumb = s.thumbnail.toDataURL(); } catch (e) { thumb = ''; }
            if (!thumb) continue;
            let icon = '';
            try { if (s.appIcon && !s.appIcon.isEmpty()) icon = s.appIcon.toDataURL(); } catch (e) {}
            const m = /^window:(\d+)/.exec(String(s.id || ''));
            const hwnd = m ? Number(m[1]) : 0;
            list.push({
                id: s.id, hwnd: hwnd, title: s.name,
                exe: hwnd ? (exeMap[hwnd] || '') : '',
                width: hwnd && sizeMap[hwnd] ? sizeMap[hwnd].w : 0,
                height: hwnd && sizeMap[hwnd] ? sizeMap[hwnd].h : 0,
                thumb: thumb, icon: icon
            });
        }
        return { ok: true, windows: list };
    } catch (e) {
        return { ok: false, error: (e && e.message) || String(e), windows: [] };
    }
});
ipcMain.on('ss-overlay-pick-window', (event, arg) => {
    let h = 0, exe = '';
    if (arg && typeof arg === 'object') { h = Number(arg.hwnd) || 0; exe = String(arg.exe || ''); }
    else h = Number(arg) || 0;
    if (!h) return;
    ssDestroyOverlays();
    try { if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) mainWindow.webContents.setBackgroundThrottling(true); } catch (e) {}
    ssCaptureWindow(h, '', exe).catch(function () {});
});
ipcMain.on('ss-overlay-pick-region', (event, payload) => {
    let win = null;
    try { win = BrowserWindow.fromWebContents(event.sender); } catch (e) {}
    ssHandleRegionPick(win, payload || {}).catch(function () {});
});
ipcMain.on('ss-overlay-cancel', () => {
    const wasRecord = !!(ssSession && ssSession.mode === 'record');
    ssDestroyOverlays();
    if (wasRecord && mainWindow && !mainWindow.isDestroyed()) {
        try {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
            try { mainWindow.webContents.setBackgroundThrottling(true); } catch (e2) {}
            mainWindow.webContents.send('record-pick-cancelled');
        } catch (e) {}
    }
});
ipcMain.on('ss-overlay-record', (event, payload) => {
    try {
        payload = payload || {};
        let entry = null;
        try {
            const senderWin = BrowserWindow.fromWebContents(event.sender);
            entry = ssOverlays.find((o) => o.win === senderWin) || null;
        } catch (e) {}
        const display = (entry && entry.display) || null;
        const disp = display || { id: payload.displayId || 0, bounds: { x: 0, y: 0, width: 0, height: 0 }, scaleFactor: 1 };
        const sf = disp.scaleFactor || 1;
        const type = payload.type || 'region';
        const out = {
            type: type,
            displayId: disp.id || 0,
            scaleFactor: sf,
            scale: Number(payload.scale) || sf,
            bounds: disp.bounds || null
        };
        if (type === 'window') {
            out.hwnd = Number(payload.hwnd) || 0;
            out.title = payload.title || '';
            out.exe = payload.exe || '';
        } else if (type === 'region') {
            out.x = Math.max(0, Math.round(Number(payload.x) || 0));
            out.y = Math.max(0, Math.round(Number(payload.y) || 0));
            out.w = Math.max(1, Math.round(Number(payload.w) || 0));
            out.h = Math.max(1, Math.round(Number(payload.h) || 0));
        }
        if (payload.sel && disp.bounds) {
            out.selection = {
                x: Math.round((disp.bounds.x || 0) + (Number(payload.sel.x) || 0)),
                y: Math.round((disp.bounds.y || 0) + (Number(payload.sel.y) || 0)),
                w: Math.max(1, Math.round(Number(payload.sel.w) || 0)),
                h: Math.max(1, Math.round(Number(payload.sel.h) || 0))
            };
        }
        ssDestroyOverlays();
        if (mainWindow && !mainWindow.isDestroyed()) {
            try { mainWindow.webContents.setBackgroundThrottling(false); } catch (e) {}
            // 保持录制前主窗口的显隐状态不变：开着就开着，关着/隐藏就继续关着
            if (out.selection && out.selection.w && out.selection.h) {
                recFrameCreate(out.selection);
                recStartFrameCountdown(out);
            } else {
                recApplySource(out);
            }
        }
    } catch (e) {}
});
ipcMain.on('ss-overlay-set-active', (event, id) => {
    try {
        let entry = null;
        try {
            const w = BrowserWindow.fromWebContents(event.sender);
            entry = ssOverlays.find((o) => o.win === w) || null;
        } catch (e) {}
        const did = entry && entry.display ? entry.display.id : (Number(id) || 0);
        if (did) ssSetActiveDisplay(did);
    } catch (e) {}
});
ipcMain.on('ss-overlay-mode', (event, mode) => {
    try {
        const m = mode === 'record' ? 'record' : 'shot';
        try { if (ssSession) ssSession.mode = m; } catch (e) {}
        for (const o of ssOverlays) {
            try {
                if (o.win && !o.win.isDestroyed()) o.win.webContents.send('ss-overlay-set-mode', m);
            } catch (e) {}
        }
    } catch (e) {}
});
ipcMain.on('ss-overlay-ready', (event) => {
    try {
        const win = BrowserWindow.fromWebContents(event.sender);
        const o = ssOverlays.find((x) => x.win === win);
        if (o && typeof o.readyResolve === 'function') { const r = o.readyResolve; o.readyResolve = null; r(); }
    } catch (e) {}
});
ipcMain.on('ss-overlay-bg-ready', (event) => {
    try {
        const win = BrowserWindow.fromWebContents(event.sender);
        const o = ssOverlays.find((x) => x.win === win);
        if (!o) return;
        o.bgReady = true;
        if (Number(o.display && o.display.id) === Number(ssActiveDisplayId) && o.win && !o.win.isDestroyed()) {
            ssFadeWin(o.win, 1, 130);
            try { o.win.focus(); } catch (e) {}
        }
    } catch (e) {}
});
app.on('before-quit', () => { try { ssDestroyOverlays(); } catch (e) {} });




/* ---- 录制顶部悬浮控制条（HUD） ---- */
let recordHudWindow = null;
function recHudPlace(win, sel) {
    try {
        if (!win || win.isDestroyed()) return;
        const W = 670, H = 54, gap = 8;
        let disp = null;
        try {
            if (sel && sel.w && sel.h) disp = screen.getDisplayNearestPoint({ x: Math.round(sel.x + sel.w / 2), y: Math.round(sel.y + sel.h / 2) });
            else disp = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
        } catch (e) {}
        if (!disp) { try { disp = screen.getPrimaryDisplay(); } catch (e) {} }
        const wa = (disp && disp.workArea) || { x: 0, y: 0, width: 1920, height: 1080 };
        if (!sel || !sel.w || !sel.h) {
            win.setBounds({ x: Math.round(wa.x + (wa.width - W) / 2), y: Math.round(wa.y + 10), width: W, height: H });
            return;
        }
        // 与截图确认卡片一致：优先选区外侧下方（右对齐），其次选区内侧下方，再次外侧上方
        let left = sel.x + sel.w - W;
        if (left + W > wa.x + wa.width - 4) left = wa.x + wa.width - W - 4;
        if (left < wa.x + 4) left = wa.x + 4;
        let top;
        if (sel.y + sel.h + gap + H <= wa.y + wa.height - 4) top = sel.y + sel.h + gap;
        else if (sel.y + sel.h - H - gap >= wa.y + 4) top = sel.y + sel.h - H - gap;
        else if (sel.y - gap - H >= wa.y + 4) top = sel.y - gap - H;
        else top = Math.max(wa.y + 4, Math.min(wa.y + wa.height - H - 4, sel.y + sel.h + gap));
        win.setBounds({ x: Math.round(left), y: Math.round(top), width: W, height: H });
    } catch (e) {}
}
let recordFrameWindow = null;
function recFrameClose() {
    try { if (recordFrameWindow && !recordFrameWindow.isDestroyed()) recordFrameWindow.close(); } catch (e) {}
    recordFrameWindow = null;
}
function recFrameCreate(sel) {
    try {
        if (!sel || !sel.w || !sel.h) { recFrameClose(); return; }
        const bounds = { x: Math.round(sel.x), y: Math.round(sel.y), width: Math.max(1, Math.round(sel.w)), height: Math.max(1, Math.round(sel.h)) };
        if (recordFrameWindow && !recordFrameWindow.isDestroyed()) {
            try { recordFrameWindow.setBounds(bounds); } catch (e) {}
            try { recordFrameWindow.showInactive(); } catch (e) {}
            return;
        }
        const win = new BrowserWindow({
            x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height,
            frame: false, transparent: true, backgroundColor: '#00000000',
            resizable: false, movable: false, minimizable: false, maximizable: false,
            fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, focusable: false,
            show: false, hasShadow: false,
            webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: false, preload: path.join(__dirname, 'record_frame_preload.js') }
        });
        recordFrameWindow = win;
        try { win.setContentProtection(true); } catch (e) {}
        try { win.setIgnoreMouseEvents(true); } catch (e) {}
        try { win.setAlwaysOnTop(true, 'screen-saver'); } catch (e) {}
        try { win.setSkipTaskbar(true); } catch (e) {}
        win.once('ready-to-show', function () { try { if (!win.isDestroyed()) win.showInactive(); } catch (e) {} });
        win.on('closed', function () { if (recordFrameWindow === win) recordFrameWindow = null; });
        win.loadFile(path.join(__dirname, 'record_frame.html'));
    } catch (e) {}
}
let recPendingSourceOut = null;
let recCountdownFallback = null;
function recApplySource(out) {
    try {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        const arg = JSON.stringify(out).replace(/</g, '\\u003c');
        mainWindow.webContents.executeJavaScript('window.__recApplySourceFromMain ? window.__recApplySourceFromMain(' + arg + ') : null', true).catch(function () {
            try { mainWindow.webContents.send('record-source', out); } catch (e) {}
        });
    } catch (e) {
        try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('record-source', out); } catch (e2) {}
    }
}
function recStartFrameCountdown(out) {
    recPendingSourceOut = out;
    if (recCountdownFallback) { clearTimeout(recCountdownFallback); recCountdownFallback = null; }
    const frameWin = recordFrameWindow;
    const kick = function () {
        try {
            if (frameWin && !frameWin.isDestroyed()) frameWin.webContents.send('rec-frame-countdown-start');
            else { recPendingSourceOut = null; recApplySource(out); }
        } catch (e) { recPendingSourceOut = null; recApplySource(out); }
    };
    try {
        if (frameWin && !frameWin.isDestroyed() && frameWin.webContents && frameWin.webContents.isLoading && frameWin.webContents.isLoading()) {
            frameWin.webContents.once('did-finish-load', function () { setTimeout(kick, 30); });
        } else {
            setTimeout(kick, 30);
        }
    } catch (e) { setTimeout(kick, 80); }
    recCountdownFallback = setTimeout(function () {
        recCountdownFallback = null;
        if (recPendingSourceOut === out) { recPendingSourceOut = null; recApplySource(out); }
    }, 4200);
}
ipcMain.on('rec-frame-countdown-done', () => {
    try {
        if (recCountdownFallback) { clearTimeout(recCountdownFallback); recCountdownFallback = null; }
        const out = recPendingSourceOut;
        recPendingSourceOut = null;
        if (out) recApplySource(out);
    } catch (e) {}
});
function recHudCreate(sel) {
    try {
        try { if (sel && sel.w && sel.h) recFrameCreate(sel); else recFrameClose(); } catch (e) {}
        if (recordHudWindow && !recordHudWindow.isDestroyed()) {
            recHudPlace(recordHudWindow, sel);
            try { recordHudWindow.showInactive(); } catch (e) {}
            return;
        }
        const win = new BrowserWindow({
            width: 670, height: 54, frame: false, transparent: true, backgroundColor: '#00000000',
            resizable: false, movable: true, minimizable: false, maximizable: false, fullscreenable: false,
            skipTaskbar: true, alwaysOnTop: true, show: false, hasShadow: false,
            webPreferences: {
                preload: path.join(__dirname, 'record_hud_preload.js'),
                contextIsolation: true, nodeIntegration: false, sandbox: false, backgroundThrottling: false
            }
        });
        recordHudWindow = win;
        try { win.setContentProtection(true); } catch (e) {}
        try { win.setAlwaysOnTop(true, 'screen-saver'); } catch (e) {}
        try { win.setSkipTaskbar(true); } catch (e) {}
        win.once('ready-to-show', function () {
            try {
                if (win.isDestroyed()) return;
                recHudPlace(win, sel);
                win.showInactive();
            } catch (e) {}
        });
        win.on('closed', function () { if (recordHudWindow === win) recordHudWindow = null; });
        win.loadFile(path.join(__dirname, 'record_hud.html'));
    } catch (e) {}
}
ipcMain.handle('record-show-app', () => {
    try {
        if (mainWindow && !mainWindow.isDestroyed()) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
        }
        return { ok: true };
    } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
});
ipcMain.handle('record-hud-open', (event, sel) => { recHudCreate(sel || null); return { ok: true }; });
ipcMain.on('record-hud-update', (event, st) => {
    try {
        if (recordHudWindow && !recordHudWindow.isDestroyed()) recordHudWindow.webContents.send('rec-hud-state', st || {});
    } catch (e) {}
});
ipcMain.on('record-hud-close', () => {
    try { recFrameClose(); } catch (e) {}
    try { if (recordHudWindow && !recordHudWindow.isDestroyed()) recordHudWindow.close(); } catch (e) {}
});
ipcMain.on('rec-hud-action', (event, action) => {
    try {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('record-hud-action', String(action || ''));
    } catch (e) {}
});
app.on('before-quit', () => { try { recNative.dispose(); } catch (e) {} try { recFrameClose(); } catch (e) {} try { if (recordHudWindow && !recordHudWindow.isDestroyed()) recordHudWindow.close(); } catch (e) {} });

/* ================= 录制工具 ================= */
let recFileState = null;
let recPowerBlockerId = null;
let recCaptureArm = null;
function recConfigPath() { return path.join(app.getPath('userData'), 'record-config.json'); }
function recDefaultDir() { return path.join(os.homedir(), 'Videos', '录屏'); }
function recLoadConfig() {
    let c = {};
    try { c = JSON.parse(fs.readFileSync(recConfigPath(), 'utf8')) || {}; } catch (e) { c = {}; }
    if (!c.saveDir) c.saveDir = recDefaultDir();
    if (Number(c.fps) !== 30 && Number(c.fps) !== 60) c.fps = 60;
    const crfN = Number(c.crf);
    if (!(crfN >= 10 && crfN <= 34)) c.crf = 16;
    const brN = Number(c.maxBitrate);
    if (!(brN >= 4 && brN <= 60)) c.maxBitrate = 30;
    return c;
}
function recSaveConfig(c) {
    try { fs.mkdirSync(path.dirname(recConfigPath()), { recursive: true }); fs.writeFileSync(recConfigPath(), JSON.stringify(c, null, 2), 'utf8'); } catch (e) {}
}
ipcMain.handle('record-get-config', () => {
    const c = recLoadConfig();
    return { ok: true, saveDir: c.saveDir, defaultDir: recDefaultDir(), fps: c.fps, crf: c.crf, maxBitrate: c.maxBitrate };
});
ipcMain.handle('record-set-config', async (event, patch) => {
    try {
        patch = patch || {};
        const c = recLoadConfig();
        if (patch.saveDir) { c.saveDir = String(patch.saveDir); try { fs.mkdirSync(c.saveDir, { recursive: true }); } catch (e) {} }
        if (patch.fps !== undefined) c.fps = Number(patch.fps) === 30 ? 30 : 60;
        if (patch.crf !== undefined) { const crfN = Number(patch.crf); if (crfN >= 10 && crfN <= 34) c.crf = Math.round(crfN); }
        if (patch.maxBitrate !== undefined) { const brN = Number(patch.maxBitrate); if (brN >= 4 && brN <= 60) c.maxBitrate = Math.round(brN); }
        recSaveConfig(c);
        return { ok: true, saveDir: c.saveDir, fps: c.fps, crf: c.crf, maxBitrate: c.maxBitrate };
    } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
});
ipcMain.handle('record-pick-dir', async () => {
    try {
        const c = recLoadConfig();
        const r = await dialog.showOpenDialog(mainWindow, {
            title: '选择录屏保存目录',
            defaultPath: c.saveDir || recDefaultDir(),
            properties: ['openDirectory', 'createDirectory']
        });
        if (r.canceled || !r.filePaths || !r.filePaths.length) return { ok: false, canceled: true };
        c.saveDir = r.filePaths[0];
        try { fs.mkdirSync(c.saveDir, { recursive: true }); } catch (e) {}
        recSaveConfig(c);
        return { ok: true, saveDir: c.saveDir };
    } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
});
ipcMain.handle('record-open-dir', async () => {
    try {
        const c = recLoadConfig();
        const dir = c.saveDir || recDefaultDir();
        try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
        await shell.openPath(dir);
        return { ok: true };
    } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
});
ipcMain.handle('record-arm-capture', (event, payload) => {
    try {
        payload = payload || {};
        recCaptureArm = { audio: !!payload.audio, ts: Date.now() };
        return { ok: true };
    } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
});
function recInstallDisplayMediaHandler() {
    try {
        const ses = session.defaultSession;
        if (!ses || typeof ses.setDisplayMediaRequestHandler !== 'function') return;
        // 录制视频帧已改走原生抓帧辅助，这里只用于取系统声音(loopback)；
        // 始终给 Chromium 返回屏幕源，避免窗口源触发 WGC 报错。
        ses.setDisplayMediaRequestHandler(async (request, callback) => {
            try {
                const arm = recCaptureArm;
                if (!arm || Date.now() - arm.ts > 20000) { callback({}); return; }
                const desktopCapturer = require('electron').desktopCapturer;
                const srcs = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 }, fetchWindowIcons: false });
                const scr = srcs.find((s) => String(s.id || '').indexOf('screen:') === 0);
                if (!scr) { callback({}); return; }
                const streams = { video: scr };
                if (request && request.audioRequested && arm.audio) streams.audio = 'loopback';
                callback(streams);
            } catch (e) { try { callback({}); } catch (e2) {} }
        });
    } catch (e) {}
}
app.whenReady().then(() => { try { recInstallDisplayMediaHandler(); } catch (e) {} });
ipcMain.handle('record-list-sources', async (event, payload) => {
    try {
        const light = !!(payload && payload.light);
        const desktopCapturer = require('electron').desktopCapturer;
        const srcs = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: light ? { width: 0, height: 0 } : { width: 320, height: 200 }, fetchWindowIcons: !light });
        let winMeta = {};
        try {
            const r = await ssCapture.listNativeWindows();
            if (r && r.ok && Array.isArray(r.windows)) {
                for (const w of r.windows) { const h = Number(w.hwnd) || 0; if (h) winMeta[h] = w; }
            }
        } catch (e) {}
        const list = [];
        for (const s of srcs) {
            if (!s || !s.id || s.id.indexOf('window:') !== 0) continue;
            const m = /^window:(\d+):/.exec(s.id);
            const hwnd = m ? Number(m[1]) : 0;
            // 允许捕获本应用自己的窗口
            const meta = hwnd ? winMeta[hwnd] : null;
            const exe = (meta && meta.exe) || '';
            let icon = '';
            let thumbnail = '';
            let thumbBlank = true;
            try { if (s.appIcon && !s.appIcon.isEmpty()) icon = s.appIcon.toDataURL(); } catch (e) {}
            try {
                if (s.thumbnail && !s.thumbnail.isEmpty()) {
                    thumbBlank = recImageLooksBlank(s.thumbnail);
                    thumbnail = s.thumbnail.toDataURL();
                }
            } catch (e) {}
            const needWgc = !thumbnail || thumbBlank || recIsForceWgcExe(exe) || /任务管理器|task manager/i.test(String(s.name || ''));
            list.push({
                id: s.id,
                hwnd: hwnd,
                name: s.name || '',
                exe: exe,
                icon: icon,
                thumbnail: thumbnail,
                _needWgc: needWgc
            });
        }
        // 现代 GPU 渲染窗口（任务管理器 / UWP 等）desktopCapturer 缩略图为黑屏，改用 WGC 单帧生成缩略图
        if (!light) {
            let wgcCount = 0;
            for (const it of list) {
                if (!it._needWgc || !it.hwnd) continue;
                if (!winMeta[it.hwnd]) continue; // 仅对可见未最小化窗口抓帧
                if (wgcCount >= 3) break;
                wgcCount++;
                try {
                    const url = await recWgcThumbDataUrl(it.hwnd);
                    if (url) it.thumbnail = url;
                } catch (e) {}
            }
        }
        for (const it of list) { try { delete it._needWgc; } catch (e) {} }
        const ownHwnd = (function () { try { return ssHwndOf(mainWindow); } catch (e) { return 0; } })();
        if (ownHwnd && !list.some((x) => Number(x.hwnd) === Number(ownHwnd))) {
            const meta = winMeta[ownHwnd] || {};
            let ownTitle = meta.title || '';
            try { if (!ownTitle && mainWindow && !mainWindow.isDestroyed() && mainWindow.getTitle) ownTitle = mainWindow.getTitle(); } catch (e) {}
            list.unshift({
                id: 'window:' + ownHwnd + ':0',
                hwnd: ownHwnd,
                name: ownTitle || '作业上传系统',
                exe: meta.exe || '',
                icon: '',
                thumbnail: ''
            });
        }
        let dispList = [];
        try {
            const allD = screen.getAllDisplays();
            const pId = (function () { try { return screen.getPrimaryDisplay().id; } catch (e) { return 0; } })();
            let extN = 0;
            dispList = allD.map(function (d, i) {
                const isP = d.id === pId;
                if (!isP) extN++;
                let pr = null;
                try { pr = ssDisplayPhysRect(d); } catch (e) { pr = null; }
                return {
                    id: d.id,
                    label: isP ? '主显示器' : ('扩展显示器 ' + extN),
                    primary: isP,
                    bounds: d.bounds,
                    width: pr ? pr.w : Math.round(d.bounds.width * (d.scaleFactor || 1)),
                    height: pr ? pr.h : Math.round(d.bounds.height * (d.scaleFactor || 1)),
                    scaleFactor: d.scaleFactor || 1
                };
            });
            dispList.sort(function (a, b) { return (b.primary ? 1 : 0) - (a.primary ? 1 : 0) || (a.bounds.y - b.bounds.y) || (a.bounds.x - b.bounds.x); });
        } catch (e) {}
        return { ok: true, sources: list, displays: dispList };
    } catch (e) {
        return { ok: false, error: (e && e.message) || String(e), sources: [], displays: [] };
    }
});
async function recGetFfmpeg() {
    try {
        const existing = mediaConvert.resolveFfmpeg();
        if (existing) return existing;
        const r = await mediaConvert.downloadFfmpeg();
        if (r && r.ok && r.path) return r.path;
    } catch (e) {}
    return '';
}
const recEncoder = createRecordEncoder({
    onPreview: function (jpeg) {
        try {
            if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('record-preview-jpeg', jpeg);
        } catch (e) {}
    },
    getFfmpeg: recGetFfmpeg
});
let recAudioSeg = null;
function recAudioPath(dir, base, track) { return path.join(dir, base + '.audio.' + track + '.webm'); }
/* ---- 原生抓帧辅助 IPC（PrintWindow / BitBlt，无系统光标，按需绘制鼠标） ---- */
recNative.setHandlers({
    onFrame: function (width, height, data) {
        try { recEncoder.feed(width, height, data); } catch (e) {}
    },
    onExit: function (code) {
        try {
            if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('record-native-exit', { code: code });
        } catch (e) {}
    }
});
function recNativeRectFromSelection(sel, displayId) {
    try {
        if (!sel || !(Number(sel.w) > 0) || !(Number(sel.h) > 0)) return null;
        const rect = {
            x: Math.round(Number(sel.x) || 0), y: Math.round(Number(sel.y) || 0),
            width: Math.max(1, Math.round(Number(sel.w) || 0)), height: Math.max(1, Math.round(Number(sel.h) || 0))
        };
        // 多显示屏：按所在显示器分别换算 DIP -> 物理像素（支持扩展屏与不同缩放）
        let disp = null;
        try {
            const ds = screen.getAllDisplays();
            if (displayId) disp = ds.find(function (d) { return d.id === displayId; }) || null;
            if (!disp) disp = screen.getDisplayNearestPoint({ x: rect.x + Math.floor(rect.width / 2), y: rect.y + Math.floor(rect.height / 2) });
        } catch (e) { disp = null; }
        if (disp && disp.bounds) {
            try {
                const r0 = screen.dipToScreenRect(null, { x: disp.bounds.x, y: disp.bounds.y, width: 1, height: 1 });
                if (r0 && isFinite(r0.x) && isFinite(r0.y)) {
                    const sf = disp.scaleFactor || 1;
                    const px = Math.round(r0.x + (rect.x - disp.bounds.x) * sf);
                    const py = Math.round(r0.y + (rect.y - disp.bounds.y) * sf);
                    const pw = Math.max(1, Math.round(rect.width * sf));
                    const ph = Math.max(1, Math.round(rect.height * sf));
                    return { x: px, y: py, width: pw, height: ph };
                }
            } catch (e) {}
        }
        try {
            const d = screen.dipToScreenRect(null, rect);
            if (d && d.width > 0 && d.height > 0) return { x: Math.round(d.x), y: Math.round(d.y), width: Math.round(d.width), height: Math.round(d.height) };
        } catch (e) {}
        return rect;
    } catch (e) { return null; }
}
ipcMain.handle('record-native-start', async (event, payload) => {
    try {
        payload = payload || {};
        const ff = await recGetFfmpeg();
        try { recEncoder.reset(); if (ff) recEncoder.setFfmpeg(ff); } catch (e) {}
        const kind = payload.kind || 'window';
        const showMouse = payload.showMouse !== false;
        if (kind === 'window') {
            const hwnd = Number(payload.hwnd) || 0;
            if (!hwnd) return { ok: false, error: '缺少窗口句柄' };
            const forceWgc = recIsForceWgcExe(payload.exe);
            const ok = recNative.start({ kind: 'window', hwnd: hwnd, captureMethod: payload.captureMethod === 'bitblt' ? 'bitblt' : 'auto', forceWgc: forceWgc, showMouse: showMouse });
            return ok ? { ok: true } : { ok: false, error: '启动原生抓帧失败' };
        }
        let rect = null;
        const sel = payload.selection;
        if (kind === 'all') {
            // 全部显示器：取所有显示器物理矩形的并集
            try {
                const ds = screen.getAllDisplays();
                let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, has = false;
                for (const d of ds) {
                    const pr = ssDisplayPhysRect(d);
                    if (pr && pr.w > 0 && pr.h > 0) {
                        minX = Math.min(minX, pr.x); minY = Math.min(minY, pr.y);
                        maxX = Math.max(maxX, pr.x + pr.w); maxY = Math.max(maxY, pr.y + pr.h);
                        has = true;
                    }
                }
                if (has) rect = { x: Math.round(minX), y: Math.round(minY), width: Math.max(1, Math.round(maxX - minX)), height: Math.max(1, Math.round(maxY - minY)) };
            } catch (e) {}
        } else if (sel && Number(sel.w) > 0 && Number(sel.h) > 0) {
            rect = recNativeRectFromSelection(sel, payload.displayId || 0);
        } else if (kind === 'fullscreen') {
            let disp = null;
            try { if (payload.displayId) disp = screen.getAllDisplays().find((d) => d.id === payload.displayId) || null; } catch (e) {}
            // 未指定显示器时取当前屏幕：鼠标所在显示器
            if (!disp) { try { disp = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()); } catch (e) {} }
            if (!disp) { try { disp = screen.getPrimaryDisplay(); } catch (e) {} }
            if (disp && disp.bounds) rect = recNativeRectFromSelection({ x: disp.bounds.x, y: disp.bounds.y, w: disp.bounds.width, h: disp.bounds.height }, disp.id);
        }
        if (!rect || !(rect.width > 0) || !(rect.height > 0)) return { ok: false, error: '无效的捕获区域' };
        const ok2 = recNative.start({ kind: 'screen', rect: { x: rect.x, y: rect.y, w: rect.width, h: rect.height }, showMouse: showMouse });
        return ok2 ? { ok: true, rect: rect } : { ok: false, error: '启动原生抓帧失败' };
    } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
});
ipcMain.handle('record-native-stop', () => { try { recNative.stop(); } catch (e) {} try { recEncoder.stopPreview(); } catch (e) {} return { ok: true }; });
ipcMain.handle('record-native-prewarm', (event, mode) => { try { recNative.prewarm(mode === 'basic' ? 'basic' : 'wgc'); } catch (e) {} return { ok: true }; });
ipcMain.handle('record-native-cursor', (event, show) => { try { recNative.setCursor(!!show); } catch (e) {} return { ok: true }; });
ipcMain.handle('record-native-dispose', () => { try { recNative.dispose(); } catch (e) {} try { recEncoder.reset(); } catch (e) {} return { ok: true }; });
ipcMain.handle('record-start-overlay', async () => {
    try { return await startScreenshotMode('ui', 'record'); } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
});
ipcMain.handle('record-start', async (event, payload) => {
    try {
        payload = payload || {};
        const cfg = recLoadConfig();
        const dir = cfg.saveDir || recDefaultDir();
        try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
        const d = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const base = '录屏_' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '_' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
        let uniq = base; let i = 2;
        while (fs.existsSync(path.join(dir, uniq + '.mp4')) || fs.existsSync(path.join(dir, uniq + '.video.mp4'))) { uniq = base + '_' + i; i++; }
        const r = await recEncoder.startRecording({ fps: payload.fps, crf: payload.crf, maxBitrate: payload.maxBitrate, dir: dir, base: uniq });
        if (!r || !r.ok) return r || { ok: false, error: '启动录制失败' };
        recAudioSeg = { dir: dir, base: uniq, streams: {}, files: {}, videoStartAt: r.startedAt };
        return { ok: true, startedAt: r.startedAt, base: uniq, dir: dir };
    } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
});
ipcMain.on('record-audio-chunk', (event, track, chunk) => {
    try {
        if (!recAudioSeg) return;
        track = track === 'mic' ? 'mic' : (track === 'sys' ? 'sys' : '');
        if (!track) return;
        let buf = null;
        if (chunk instanceof ArrayBuffer) buf = Buffer.from(new Uint8Array(chunk));
        else if (Buffer.isBuffer(chunk)) buf = chunk;
        else if (chunk && chunk.buffer instanceof ArrayBuffer) buf = Buffer.from(new Uint8Array(chunk.buffer, chunk.byteOffset || 0, chunk.byteLength || 0));
        if (!buf || !buf.length) return;
        let st = recAudioSeg.streams[track];
        if (!st) {
            const fp = recAudioPath(recAudioSeg.dir, recAudioSeg.base, track);
            st = fs.createWriteStream(fp);
            recAudioSeg.streams[track] = st;
            recAudioSeg.files[track] = fp;
        }
        st.write(buf);
    } catch (e) {}
});
ipcMain.handle('record-set-paused', (event, paused) => { try { recEncoder.setPaused(!!paused); } catch (e) {} return { ok: true }; });
ipcMain.handle('record-finish', async (event, payload) => {
    try {
        payload = payload || {};
        const seg = recAudioSeg;
        if (seg && Object.keys(seg.streams).length) {
            await new Promise(function (resolve) {
                const names = Object.keys(seg.streams);
                let left = names.length;
                const fin = function () { if (left <= 0) resolve(); };
                for (const t of names) {
                    try { seg.streams[t].end(function () { left--; fin(); }); } catch (e) { left--; fin(); }
                }
            });
        }
        const audioList = [];
        const wanted = Array.isArray(payload.audioTracks) ? payload.audioTracks : [];
        for (const item of wanted) {
            if (!item || !item.track || !seg || !seg.files[item.track]) continue;
            try {
                const fp = seg.files[item.track];
                if (fs.existsSync(fp) && fs.statSync(fp).size > 0) {
                    audioList.push({ file: fp, startAt: Number(item.startAt) || seg.videoStartAt });
                }
            } catch (e) {}
        }
        const r = await recEncoder.stopRecording({ audio: audioList, videoStartAt: seg ? seg.videoStartAt : Date.now() });
        if (seg) {
            for (const t of Object.keys(seg.files)) { try { if (fs.existsSync(seg.files[t])) fs.unlinkSync(seg.files[t]); } catch (e) {} }
        }
        recAudioSeg = null;
        return r;
    } catch (e) { recAudioSeg = null; return { ok: false, error: (e && e.message) || String(e) }; }
});
ipcMain.handle('record-cancel', async () => {
    try {
        const seg = recAudioSeg;
        recAudioSeg = null;
        if (seg) {
            for (const t of Object.keys(seg.streams)) { try { seg.streams[t].destroy(); } catch (e) {} }
            for (const t of Object.keys(seg.files)) {
                const fp = seg.files[t];
                setTimeout(function () { try { if (fs.existsSync(fp)) fs.unlinkSync(fp); } catch (e) {} }, 500);
            }
        }
        try { recEncoder.cancelRecording(); } catch (e) {}
        return { ok: true };
    } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
});
ipcMain.on('record-set-active', (event, on) => {
    try {
        if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && typeof mainWindow.webContents.setBackgroundThrottling === 'function') {
            mainWindow.webContents.setBackgroundThrottling(!on);
        }
    } catch (e) {}
    try {
        const psb = require('electron').powerSaveBlocker;
        if (psb) {
            if (on) {
                if (recPowerBlockerId == null || !psb.isStarted(recPowerBlockerId)) recPowerBlockerId = psb.start('prevent-display-sleep');
            } else if (recPowerBlockerId != null) {
                try { psb.stop(recPowerBlockerId); } catch (e) {}
                recPowerBlockerId = null;
            }
        }
    } catch (e) {}
});

/* ================= 图片编辑器 ================= */
let imageEditorWindow = null;
let imageEditorSource = null;
let imageEditorSubmitTempFile = null;
function imageEditorTempDir() {
    const d = path.join(os.tmpdir(), 'upload-system-shot-bg');
    try { fs.mkdirSync(d, { recursive: true }); } catch (e) {}
    return d;
}
function imageEditorSubmitTempPath() {
    const dir = imageEditorTempDir();
    const src = imageEditorSource || {};
    let base = '';
    if (src.mode === 'file' && src.name) {
        base = path.basename(String(src.name)).replace(/\.[^.]+$/, '') + '_edited';
    } else {
        const d = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        base = '截图_' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '_' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
    }
    base = String(base || '图片编辑').replace(/[\\/:*?"<>|]/g, '_');
    let p = path.join(dir, base + '.png');
    let i = 2;
    while (fs.existsSync(p)) { p = path.join(dir, base + '_' + i + '.png'); i++; }
    return p;
}
function imageEditorNotifySaved(outPath) {
    try {
        let stat = {};
        try { stat = fs.statSync(outPath); } catch (e) {}
        let img = null;
        try { img = nativeImage.createFromPath(outPath); } catch (e) {}
        const size = img && !img.isEmpty() ? img.getSize() : { width: 0, height: 0 };
        const info = {
            ok: true, path: outPath, name: path.basename(outPath), dir: path.dirname(outPath),
            width: size.width, height: size.height, size: stat.size || 0,
            mode: 'edit', source: 'editor', ts: Date.now()
        };
        try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('screenshot-captured', info); } catch (e) {}
        try { ssNotifySystem(outPath, info); } catch (e) {}
    } catch (e) {}
}
function openImageEditorWindow(source) {
    try {
        if (imageEditorWindow && !imageEditorWindow.isDestroyed()) {
            try { imageEditorWindow.destroy(); } catch (e) {}
        }
        imageEditorSource = {
            path: (source && source.path) || '',
            mode: (source && source.mode) || 'file',
            name: (source && source.name) || path.basename((source && source.path) || '')
        };
        const win = new BrowserWindow({
            width: 1120, height: 780, minWidth: 760, minHeight: 520,
            title: '图片编辑器', backgroundColor: '#12151c', show: false, autoHideMenuBar: true,
            frame: false,
            webPreferences: {
                preload: path.join(__dirname, 'image_editor_preload.js'),
                contextIsolation: true, nodeIntegration: false, sandbox: false
            }
        });
        imageEditorWindow = win;
        try { win.setMenuBarVisibility(false); } catch (e) {}
        win.on('maximize', function () { try { if (!win.isDestroyed()) win.webContents.send('image-editor-win-state', true); } catch (e) {} });
        win.on('unmaximize', function () { try { if (!win.isDestroyed()) win.webContents.send('image-editor-win-state', false); } catch (e) {} });
        win.once('ready-to-show', function () { try { if (!win.isDestroyed()) win.show(); } catch (e) {} });
        win.on('closed', function () {
            if (imageEditorWindow === win) imageEditorWindow = null;
            try {
                if (imageEditorSource && imageEditorSource.mode === 'capture' && /[\\/]edit_\d+\.png$/i.test(imageEditorSource.path || '')) {
                    fs.unlinkSync(imageEditorSource.path);
                }
            } catch (e) {}
        });
        win.loadFile(path.join(__dirname, 'image_editor.html'));
        return { ok: true };
    } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
}
function imageEditorDataUrlToBuffer(dataUrl) {
    const s = String(dataUrl || '');
    const m = /^data:image\/png;base64,(.+)$/.exec(s);
    if (!m) return null;
    try { return Buffer.from(m[1], 'base64'); } catch (e) { return null; }
}
/* ==================== 发送系统通知（小工具） ==================== */
ipcMain.handle('sys-notify-send', async (event, payload) => {
    try {
        const { Notification } = require('electron');
        const p = payload || {};
        const title = String(p.title == null ? '' : p.title).trim() || '作业上传系统';
        const content = String(p.content == null ? '' : p.content);
        let count = parseInt(p.count, 10);
        if (!isFinite(count) || count < 1) count = 1;
        if (count > 100) count = 100;
        if (!Notification || typeof Notification.isSupported !== 'function' || !Notification.isSupported()) {
            return { ok: false, error: '当前系统不支持通知' };
        }
        let iconPath = path.join(__dirname, 'file_icon.ico');
        if (p.iconPath && typeof p.iconPath === 'string') {
            try { if (fs.existsSync(p.iconPath)) iconPath = p.iconPath; } catch (e) {}
        }
        const hasIcon = fs.existsSync(iconPath);
        const refs = global.__sysNotifyRefs || (global.__sysNotifyRefs = []);
        for (let i = 0; i < count; i++) {
            const body = count > 1 ? content.replace(/\{i\}/g, String(i + 1)) : content;
            const opts = { title: title, body: body, silent: false };
            if (hasIcon) opts.icon = iconPath;
            const n = new Notification(opts);
            n.on('click', function () {
                try { if (mainWindow && !mainWindow.isDestroyed()) { mainWindow.show(); mainWindow.focus(); } } catch (e) {}
            });
            n.show();
            refs.push(n);
            if (refs.length > 100) refs.shift();
            if (i < count - 1) await new Promise(function (r) { setTimeout(r, 200); });
        }
        return { ok: true, count: count, iconPath: iconPath };
    } catch (e) {
        return { ok: false, error: (e && e.message) || String(e) };
    }
});
ipcMain.handle('sys-notify-pick-image', async () => {
    try {
        const { nativeImage } = require('electron');
        const r = await dialog.showOpenDialog(mainWindow, {
            title: '选择通知图片',
            properties: ['openFile'],
            filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'ico'] }]
        });
        if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
        const p = r.filePaths[0];
        let st = null;
        try { st = fs.statSync(p); } catch (e) {}
        if (!st || st.size > 20 * 1024 * 1024) return { ok: false, error: '图片文件过大或无法读取' };
        const img = nativeImage.createFromPath(p);
        if (!img || img.isEmpty()) return { ok: false, error: '无法解析该图片' };
        let dataUrl = '';
        try {
            const sz = img.getSize();
            const small = sz.width >= sz.height ? img.resize({ width: 128 }) : img.resize({ height: 128 });
            dataUrl = small.toDataURL();
        } catch (e) {}
        return { ok: true, path: p, dataUrl: dataUrl, name: path.basename(p) };
    } catch (e) {
        return { ok: false, error: (e && e.message) || String(e) };
    }
});
ipcMain.handle('image-editor-pick', async () => {
    try {
        const r = await dialog.showOpenDialog(mainWindow, {
            title: '选择要编辑的图片',
            properties: ['openFile'],
            filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'ico'] }, { name: '所有文件', extensions: ['*'] }]
        });
        if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
        return openImageEditorWindow({ path: r.filePaths[0], mode: 'file' });
    } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
});
ipcMain.handle('image-editor-open-path', async (event, filePath) => {
    try {
        const p = String(filePath || '');
        if (!p) return { ok: false, error: '路径无效' };
        if (!fs.existsSync(p)) return { ok: false, error: '文件不存在' };
        if (!/\.(png|jpe?g|webp|bmp|gif|ico)$/i.test(p)) return { ok: false, error: '不支持的图片格式' };
        return openImageEditorWindow({ path: p, mode: 'file' });
    } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
});
ipcMain.handle('image-editor-get-source', () => {
    const s = imageEditorSource;
    if (!s || !s.path) return { ok: false };
    let url = '';
    try { url = require('url').pathToFileURL(s.path).href; } catch (e) { url = 'file:///' + String(s.path || '').replace(/\\/g, '/'); }
    return { ok: true, path: s.path, mode: s.mode, name: s.name, url: url };
});
ipcMain.handle('image-editor-copy', async (event, dataUrl) => {
    try {
        const img = nativeImage.createFromDataURL(String(dataUrl || ''));
        if (!img || img.isEmpty()) return { ok: false, error: '图像为空' };
        clipboard.writeImage(img);
        return { ok: true };
    } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
});
ipcMain.handle('image-editor-save', async (event, payload) => {
    try {
        payload = payload || {};
        const buf = imageEditorDataUrlToBuffer(payload.dataUrl);
        if (!buf || !buf.length) return { ok: false, error: '图像数据无效' };
        const src = imageEditorSource || {};
        let outPath = '';
        if (payload.saveAs) {
            const baseName = src.name ? String(src.name).replace(/\.[^.]+$/, '') : 'image';
            const r = await dialog.showSaveDialog(imageEditorWindow, {
                title: '另存为',
                defaultPath: baseName + '_edit.png',
                filters: [{ name: 'PNG 图片', extensions: ['png'] }]
            });
            if (r.canceled || !r.filePath) return { ok: false, canceled: true };
            outPath = r.filePath;
            if (!/\.png$/i.test(outPath)) outPath += '.png';
        } else if (src.mode === 'capture') {
            outPath = ssMakeOutPath(ssLoadConfig().saveDir);
        } else {
            const dir = src.path ? path.dirname(src.path) : ssLoadConfig().saveDir;
            const base = src.path ? path.basename(src.path).replace(/\.[^.]+$/, '') : 'image';
            let p = path.join(dir, base + '_edited.png');
            let i = 2;
            while (fs.existsSync(p)) { p = path.join(dir, base + '_edited_' + i + '.png'); i++; }
            outPath = p;
        }
        try { fs.mkdirSync(path.dirname(outPath), { recursive: true }); } catch (e) {}
        fs.writeFileSync(outPath, buf);
        imageEditorNotifySaved(outPath);
        return { ok: true, path: outPath, name: path.basename(outPath), dir: path.dirname(outPath), size: buf.length };
    } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
});
ipcMain.on('image-editor-close', (event) => {
    try {
        const win = BrowserWindow.fromWebContents(event.sender);
        if (win && !win.isDestroyed()) win.close();
    } catch (e) {}
});
ipcMain.handle('image-editor-submit', async (event, payload) => {
    try {
        payload = payload || {};
        const buf = imageEditorDataUrlToBuffer(payload.dataUrl);
        if (!buf || !buf.length) return { ok: false, error: '图像数据无效' };
        if (!mainWindow || mainWindow.isDestroyed()) return { ok: false, error: '主窗口不可用' };
        const outPath = imageEditorSubmitTempPath();
        fs.writeFileSync(outPath, buf);
        if (imageEditorSubmitTempFile && imageEditorSubmitTempFile !== outPath) {
            try { if (fs.existsSync(imageEditorSubmitTempFile)) fs.unlinkSync(imageEditorSubmitTempFile); } catch (e) {}
        }
        imageEditorSubmitTempFile = outPath;
        try {
            if (mainWindow.isMinimized()) mainWindow.restore();
            if (!mainWindow.isVisible()) mainWindow.show();
            mainWindow.focus();
        } catch (e) {}
        mainWindow.webContents.send('editor-submit', { path: outPath, name: path.basename(outPath) });
        return { ok: true, name: path.basename(outPath) };
    } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
});
ipcMain.on('image-editor-submit-result', (event, payload) => {
    try {
        const tmp = imageEditorSubmitTempFile;
        imageEditorSubmitTempFile = null;
        if (tmp) { try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch (e) {} }
        if (imageEditorWindow && !imageEditorWindow.isDestroyed()) {
            imageEditorWindow.webContents.send('image-editor-submit-result', payload || {});
        }
    } catch (e) {}
});
ipcMain.on('image-editor-win-minimize', (event) => {
    try {
        const win = BrowserWindow.fromWebContents(event.sender);
        if (win && !win.isDestroyed()) win.minimize();
    } catch (e) {}
});
ipcMain.handle('image-editor-win-maximize', (event) => {
    try {
        const win = BrowserWindow.fromWebContents(event.sender);
        if (!win || win.isDestroyed()) return false;
        if (win.isMaximized()) win.unmaximize(); else win.maximize();
        return win.isMaximized();
    } catch (e) { return false; }
});
async function ssHandleEditPick(overlayWin, payload) {
    const entry = ssOverlays.find((o) => o.win === overlayWin) || null;
    let display = entry && entry.display;
    if (!display) { try { display = screen.getPrimaryDisplay(); } catch (e) { display = null; } }
    const session = ssSession;
    ssSession = null;
    const type = String(payload.type || 'region');
    const hwnd = Number(payload.hwnd) || 0;
    const rx = Math.max(0, Math.round(Number(payload.x) || 0));
    const ry = Math.max(0, Math.round(Number(payload.y) || 0));
    const rw = Math.max(1, Math.round(Number(payload.w) || 0));
    const rh = Math.max(1, Math.round(Number(payload.h) || 0));
    const sf = (display && display.scaleFactor) || 1;
    let phys = entry && entry.phys;
    if (!phys && display) { try { phys = ssDisplayPhysRect(display); } catch (e) { phys = null; } }
    ssDestroyOverlays();
    const tmpPath = path.join(imageEditorTempDir(), 'edit_' + Date.now() + '.png');
    let okImg = false;
    if (type === 'window' && hwnd) {
        let r = null;
        try { r = await ssCapture.captureWindowToFile(hwnd, tmpPath); } catch (e) { r = null; }
        if (r && r.ok && fs.existsSync(tmpPath) && !ssImageIsBlank(tmpPath)) okImg = true;
        else { try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (e) {} }
    }
    if (!okImg && session && phys && fs.existsSync(session.vsPath)) {
        try {
            const full = nativeImage.createFromPath(session.vsPath);
            const fsz = full && !full.isEmpty() ? full.getSize() : { width: 0, height: 0 };
            const x0 = Math.max(0, Math.round(phys.x - session.vsX + rx * sf));
            const y0 = Math.max(0, Math.round(phys.y - session.vsY + ry * sf));
            const w0 = Math.max(1, Math.round(rw * sf));
            const h0 = Math.max(1, Math.round(rh * sf));
            const cw = Math.min(w0, fsz.width - x0);
            const ch = Math.min(h0, fsz.height - y0);
            if (cw > 0 && ch > 0) {
                const part = full.crop({ x: x0, y: y0, width: cw, height: ch });
                fs.writeFileSync(tmpPath, part.toPNG());
                okImg = true;
            }
        } catch (e) {}
    }
    try { if (session && session.vsPath) fs.unlinkSync(session.vsPath); } catch (e) {}
    if (!okImg) {
        try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (e) {}
        try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('screenshot-captured', { ok: false, error: '无法准备编辑的图片' }); } catch (e) {}
        return { ok: false, error: '无法准备编辑的图片' };
    }
    openImageEditorWindow({ path: tmpPath, mode: 'capture', name: path.basename(tmpPath) });
    return { ok: true };
}
ipcMain.on('ss-overlay-edit', (event, payload) => {
    let win = null;
    try { win = BrowserWindow.fromWebContents(event.sender); } catch (e) {}
    ssHandleEditPick(win, payload || {}).catch(function () {});
});


ipcMain.handle('shell-spawn', async (event, opt) => {
    try {
        const shellType = opt && opt.shellType === 'powershell' ? 'powershell' : 'cmd';
        const shellCmd = shellType === 'powershell' ? 'powershell.exe' : 'cmd.exe';
        const shellArgs = shellType === 'powershell' ? [] : ['/Q'];
        const shell = pty.spawn(shellCmd, shellArgs, { cwd: (opt && opt.cwd) || process.cwd(), env: process.env, cols: 80, rows: 24, useConpty: true, name: 'xterm-256color' });
        const shellId = Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
        chShells.set(shellId, shell);
        const push = (text) => { try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('shell-output', { shellId, data: text }); } catch (e) {} };
        shell.onData((d) => push(d));
        shell.onExit(({ exitCode, signal }) => { chShells.delete(shellId); });
        shell.on('error', (e2) => push('Error: ' + e2.message + '\r\n'));
        return { success: true, shellId };
    } catch (e) { return { error: e.message }; }
});
ipcMain.handle('shell-write', async (event, { shellId, data }) => {
    const shell = chShells.get(shellId);
    if (!shell) return { error: 'Shell not found: ' + shellId };
    try { shell.write(String(data)); return { success: true }; }
    catch (e) { return { error: e.message }; }
});
ipcMain.handle('shell-resize', async (event, { shellId, cols, rows }) => {
    const shell = chShells.get(shellId);
    if (!shell) return { error: 'Shell not found: ' + shellId };
    try { if (typeof shell.resize === 'function') shell.resize(cols, rows); return { success: true }; }
    catch (e) { return { error: e.message }; }
});
ipcMain.handle('shell-close', async (event, { shellId }) => {
    const shell = chShells.get(shellId);
    if (!shell) return { error: 'Shell not found: ' + shellId };
    try { shell.kill(); chShells.delete(shellId); return { success: true }; }
    catch (e) { return { error: e.message }; }
});
/* ============ SSH 工具：优先系统 ssh，缺失时下载便携版 OpenSSH ============ */
let sshCachedPath = '';
let sshEnsurePromise = null;
function findSystemSshExe() {
    if (sshCachedPath && fs.existsSync(sshCachedPath)) return sshCachedPath;
    const cands = [];
    try {
        const tdir = path.join(app.getPath('userData'), 'tools', 'openssh');
        try {
            const walk = (dir, depth) => {
                if (depth > 3) return;
                let ents = [];
                try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
                for (const en of ents) {
                    const fp = path.join(dir, en.name);
                    if (en.isDirectory()) walk(fp, depth + 1);
                    else if (/^ssh\.exe$/i.test(en.name)) { cands.push(fp); return; }
                }
            };
            walk(tdir, 0);
        } catch (e) {}
    } catch (e) {}
    if (process.env.WINDIR) cands.push(path.join(process.env.WINDIR, 'System32', 'OpenSSH', 'ssh.exe'));
    cands.push('C:\\Windows\\System32\\OpenSSH\\ssh.exe', 'C:\\Program Files\\OpenSSH\\bin\\ssh.exe');
    for (const c of cands) { try { if (c && fs.existsSync(c)) { sshCachedPath = c; return c; } } catch (e) {} }
    try {
        const r = require('child_process').spawnSync('where', ['ssh'], { encoding: 'utf-8', windowsHide: true, timeout: 4000 });
        if (r && r.status === 0 && r.stdout) {
            const line = String(r.stdout).split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean)[0];
            if (line && fs.existsSync(line)) { sshCachedPath = line; return line; }
        }
    } catch (e) {}
    return '';
}
function sshDownloadFile(url, dest, redirects) {
    if (redirects == null) redirects = 5;
    return new Promise(function (resolve, reject) {
        let mod;
        try { mod = /^https:/i.test(url) ? https : http; } catch (e) { reject(e); return; }
        let req;
        try {
            req = mod.get(url, { headers: { 'User-Agent': 'upload-system-client' } }, function (res) {
                if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
                    res.resume();
                    let next;
                    try { next = res.headers.location.indexOf('http') === 0 ? res.headers.location : new URL(res.headers.location, url).toString(); } catch (e) { reject(e); return; }
                    sshDownloadFile(next, dest, redirects - 1).then(resolve, reject);
                    return;
                }
                if (res.statusCode !== 200) { res.resume(); reject(new Error('HTTP ' + res.statusCode)); return; }
                const out = fs.createWriteStream(dest);
                res.pipe(out);
                out.on('finish', function () { out.close(function () { resolve(); }); });
                out.on('error', reject);
                res.on('error', reject);
            });
        } catch (e) { reject(e); return; }
        req.on('error', reject);
        req.setTimeout(30000, function () { try { req.destroy(new Error('下载超时')); } catch (e) {} });
    });
}
async function ensureSshAvailable() {
    const sys = findSystemSshExe();
    if (sys) {
        let isDownloaded = false;
        try { isDownloaded = /[\\\/]tools[\\\/]openssh/i.test(sys); } catch (e) {}
        return { ok: true, path: sys, source: isDownloaded ? 'downloaded' : 'system' };
    }
    if (sshEnsurePromise) return sshEnsurePromise;
    sshEnsurePromise = (async function () {
        try {
            const baseDir = path.join(app.getPath('userData'), 'tools', 'openssh');
            fs.mkdirSync(baseDir, { recursive: true });
            const urls = [
                'https://github.com/PowerShell/Win32-OpenSSH/releases/download/v9.8.3.0p1-Beta/OpenSSH-Win64.zip',
                'https://github.com/PowerShell/Win32-OpenSSH/releases/download/v9.5.0.0p1-Beta/OpenSSH-Win64.zip',
                'https://gh-proxy.com/https://github.com/PowerShell/Win32-OpenSSH/releases/download/v9.8.3.0p1-Beta/OpenSSH-Win64.zip',
                'https://ghfast.top/https://github.com/PowerShell/Win32-OpenSSH/releases/download/v9.8.3.0p1-Beta/OpenSSH-Win64.zip'
            ];
            let lastErr = '';
            for (let i = 0; i < urls.length; i++) {
                const zipPath = path.join(baseDir, 'openssh_' + Date.now() + '.zip');
                try {
                    await sshDownloadFile(urls[i], zipPath);
                    const extDir = path.join(baseDir, 'pkg_' + Date.now());
                    fs.mkdirSync(extDir, { recursive: true });
                    await new Promise(function (resolve, reject) {
                        const cmd = "Expand-Archive -LiteralPath '" + zipPath.replace(/'/g, "''") + "' -DestinationPath '" + extDir.replace(/'/g, "''") + "' -Force";
                        execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', cmd], { windowsHide: true, timeout: 120000 }, function (err) {
                            if (err) reject(err); else resolve();
                        });
                    });
                    try { fs.unlinkSync(zipPath); } catch (e) {}
                    let found = '';
                    const walk2 = function (dir, depth) {
                        if (found || depth > 3) return;
                        let ents = [];
                        try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
                        for (const en of ents) {
                            const fp = path.join(dir, en.name);
                            if (en.isDirectory()) walk2(fp, depth + 1);
                            else if (/^ssh\.exe$/i.test(en.name)) { found = fp; return; }
                        }
                    };
                    walk2(extDir, 0);
                    if (!found) throw new Error('压缩包内未找到 ssh.exe');
                    sshCachedPath = found;
                    return { ok: true, path: found, source: 'downloaded' };
                } catch (e) {
                    lastErr = (e && e.message) || String(e);
                    try { fs.unlinkSync(zipPath); } catch (e2) {}
                }
            }
            return { ok: false, error: '系统未安装 SSH 且自动下载失败：' + lastErr };
        } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
    })();
    try { return await sshEnsurePromise; } finally { sshEnsurePromise = null; }
}
ipcMain.handle('ssh-ensure', async function () { return await ensureSshAvailable(); });
ipcMain.handle('ssh-pick-key', async function () {
    try {
        const r = await dialog.showOpenDialog(mainWindow, {
            title: '选择 SSH 私钥文件',
            properties: ['openFile'],
            filters: [{ name: '私钥文件', extensions: ['*'] }]
        });
        if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
        return { ok: true, path: r.filePaths[0] };
    } catch (e) { return { ok: false, canceled: true }; }
});
ipcMain.handle('ssh-spawn', async function (event, opt) {
    try {
        opt = opt || {};
        const host = String(opt.host || '').trim();
        const username = String(opt.username || '').trim();
        const port = parseInt(opt.port, 10) || 22;
        if (!host) return { error: '请输入主机地址' };
        if (/\s/.test(host)) return { error: '主机地址格式不正确' };
        const ens = await ensureSshAvailable();
        if (!ens || !ens.ok) return { error: (ens && ens.error) || 'SSH 组件不可用' };
        const sshPath = ens.path;
        const args = ['-tt'];
        if (port && port !== 22) args.push('-p', String(port));
        if (opt.keyPath) args.push('-i', String(opt.keyPath));
        args.push('-o', 'StrictHostKeyChecking=accept-new');
        args.push('-o', 'ServerAliveInterval=30');
        if (opt.extraArgs) {
            String(opt.extraArgs).trim().split(/\s+/).filter(Boolean).forEach(function (a) { args.push(a); });
        }
        args.push(username ? (username + '@' + host) : host);
        if (opt.command) args.push(String(opt.command));
        const cols = Math.max(20, parseInt(opt.cols, 10) || 100);
        const rows = Math.max(5, parseInt(opt.rows, 10) || 28);
        let cwd = process.cwd();
        try { cwd = app.getPath('home') || cwd; } catch (e) {}
        const shell = pty.spawn(sshPath, args, {
            cwd: cwd,
            env: Object.assign({}, process.env, { TERM: 'xterm-256color' }),
            cols: cols,
            rows: rows,
            useConpty: true,
            name: 'xterm-256color'
        });
        const shellId = 'ssh-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4);
        chShells.set(shellId, shell);
        const push = function (text) {
            try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('shell-output', { shellId: shellId, data: text }); } catch (e) {}
        };
        shell.onData(push);
        shell.onExit(function (ev) {
            chShells.delete(shellId);
            try {
                if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('shell-close', { shellId: shellId, code: ev && ev.exitCode });
            } catch (e) {}
        });
        shell.on('error', function (e2) { push('\r\n\x1b[31m[SSH 错误] ' + ((e2 && e2.message) || e2) + '\x1b[0m\r\n'); });
        return { success: true, shellId: shellId, sshPath: sshPath, source: ens.source };
    } catch (e) { return { error: (e && e.message) || String(e) }; }
});

/* ============ SSH 文件管理（SFTP via ssh2）与本地文件浏览 ============ */
const ssh2Sessions = new Map();
function getSsh2ClientCtor() { return require('ssh2').Client; }
function sshErrMsg(e) {
    let m = (e && e.message) || String(e);
    if (/All configured authentication methods failed/i.test(m)) return '认证失败：请检查用户名、密码、私钥或口令';
    if (/Cannot parse privateKey|Unsupported key format|Encrypted private key/i.test(m)) return '私钥无法解析或需要口令';
    if (/ECONNREFUSED/i.test(m)) return '连接被拒绝：请检查主机和端口';
    if (/ENOTFOUND|EAI_AGAIN/i.test(m)) return '无法解析主机地址';
    if (/ETIMEDOUT|Timed out/i.test(m)) return '连接超时';
    if (/No such file|ENOENT/i.test(m)) return '文件或目录不存在';
    if (/Permission denied|EACCES/i.test(m)) return '没有权限访问该路径';
    if (/Failure/i.test(m) && /SSH_FX_FAILURE/.test(m)) return '远程操作失败（可能已存在同名项或无权限）';
    return m;
}
function localErrMsg(e) {
    const m = (e && e.message) || String(e);
    if (e && e.code === 'ENOENT') return '路径不存在';
    if (e && (e.code === 'EACCES' || e.code === 'EPERM')) return '没有权限访问';
    if (e && e.code === 'EEXIST') return '同名文件或文件夹已存在';
    if (e && e.code === 'EBUSY') return '文件正在被占用';
    if (e && e.code === 'ENOTEMPTY') return '目录不为空';
    return m;
}
function sftpNormPath(p) {
    let s = String(p == null || p === '' ? '/' : p).replace(/\\/g, '/');
    if (s[0] !== '/') s = '/' + s;
    let n = path.posix.normalize(s);
    if (n.length > 1 && n.endsWith('/')) n = n.slice(0, -1);
    return n;
}
function sftpSession(sessionId) {
    const s = ssh2Sessions.get(String(sessionId || ''));
    if (!s) { const e = new Error('SSH 会话已断开，请重新连接'); e.__noSession = true; throw e; }
    if (!s.sftp) { const e = new Error(s.sftpError || '远程主机未提供 SFTP 子系统'); e.__noSftp = true; throw e; }
    return s;
}
function sftpCall(sftp, method, ...args) {
    return new Promise(function (resolve, reject) {
        try {
            sftp[method].apply(sftp, args.concat([function (err, ...res) {
                if (err) reject(err); else resolve(res.length > 1 ? res : res[0]);
            }]));
        } catch (e) { reject(e); }
    });
}
function sftpModeStr(mode) {
    mode = mode || 0;
    const chars = 'rwxrwxrwx';
    let out = '';
    for (let i = 0; i < 9; i++) out += (mode & (1 << (8 - i))) ? chars[i] : '-';
    return out;
}
function sftpReadDir(sftp, dir) {
    return new Promise(function (resolve, reject) {
        sftp.readdir(dir, function (err, list) {
            if (err) return reject(err);
            const entries = [];
            const pending = [];
            for (const it of (list || [])) {
                const name = String(it.filename || '');
                if (!name || name === '.' || name === '..') continue;
                const a = it.attrs || {};
                const mode = a.mode || 0;
                const isDir = typeof a.isDirectory === 'function' ? a.isDirectory() : ((mode & 0o170000) === 0o040000);
                const isLink = typeof a.isSymbolicLink === 'function' ? a.isSymbolicLink() : ((mode & 0o170000) === 0o120000);
                const ent = { name: name, isDir: !!isDir, isLink: !!isLink, size: a.size || 0, mtime: (a.mtime || 0) * 1000, mode: mode, perm: sftpModeStr(mode) };
                entries.push(ent);
                if (isLink && !isDir) {
                    pending.push(new Promise(function (res) {
                        sftp.stat(path.posix.join(dir, name), function (se, st) {
                            if (!se && st && typeof st.isDirectory === 'function' && st.isDirectory()) { ent.isDir = true; ent.isLink = true; }
                            res();
                        });
                    }));
                }
            }
            Promise.all(pending).then(function () { resolve(entries); });
        });
    });
}
function sendSshEvent(channel, payload) {
    try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload); } catch (e) {}
}
function ssh2OpenConnection(cfg) {
    return new Promise(function (resolve, reject) {
        const Client = getSsh2ClientCtor();
        const conn = new Client();
        let settled = false;
        conn.on('ready', function () {
            if (settled) return;
            conn.sftp(function (err, sftp) {
                if (settled) { try { conn.end(); } catch (e0) {} return; }
                settled = true;
                if (err) resolve({ conn: conn, sftp: null, sftpError: 'SFTP 子系统不可用：' + ((err && err.message) || err) });
                else resolve({ conn: conn, sftp: sftp, sftpError: '' });
            });
        });
        conn.on('error', function (e) {
            if (!settled) { settled = true; reject(e); }
        });
        conn.on('close', function () {
            if (!settled) { settled = true; reject(new Error('连接已关闭')); }
        });
        try { conn.connect(cfg); } catch (e) { if (!settled) { settled = true; reject(e); } }
    });
}
ipcMain.handle('ssh-connect', async function (event, opt) {
    opt = opt || {};
    const host = String(opt.host || '').trim();
    const username = String(opt.username || '').trim();
    const port = parseInt(opt.port, 10) || 22;
    const password = opt.password != null ? String(opt.password) : '';
    const keyPath = String(opt.keyPath || '').trim();
    if (!host) return { ok: false, error: '请输入主机地址' };
    if (/\s/.test(host)) return { ok: false, error: '主机地址格式不正确' };
    if (!password && !keyPath) return { ok: false, needCred: true, error: '未提供密码或私钥' };
    let priv = null;
    if (keyPath) {
        try { priv = fs.readFileSync(keyPath); } catch (e) { return { ok: false, error: '无法读取私钥文件：' + localErrMsg(e) }; }
    }
    const baseCfg = { host: host, port: port, username: username || undefined, readyTimeout: 20000, keepaliveInterval: 20000 };
    let opened = null;
    let firstErr = null;
    try {
        if (priv) {
            const cfg = Object.assign({}, baseCfg, { privateKey: priv });
            if (password) cfg.passphrase = password;
            try { opened = await ssh2OpenConnection(cfg); } catch (e1) { firstErr = e1; }
            if (!opened && password) {
                try { opened = await ssh2OpenConnection(Object.assign({}, baseCfg, { password: password })); } catch (e2) {}
            }
        } else {
            try { opened = await ssh2OpenConnection(Object.assign({}, baseCfg, { password: password })); } catch (e3) { firstErr = e3; }
        }
    } catch (e) { firstErr = e; }
    if (!opened) return { ok: false, error: sshErrMsg(firstErr || new Error('连接失败')) };
    const sessionId = 'sftp-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36);
    const session = { id: sessionId, conn: opened.conn, sftp: opened.sftp, sftpError: opened.sftpError || '', host: host, port: port, username: username, home: '/' };
    ssh2Sessions.set(sessionId, session);
    opened.conn.on('close', function () {
        if (ssh2Sessions.get(sessionId) === session) {
            ssh2Sessions.delete(sessionId);
            sendSshEvent('ssh-session-closed', { sessionId: sessionId });
        }
    });
    opened.conn.on('error', function (e) {
        sendSshEvent('ssh-session-error', { sessionId: sessionId, error: sshErrMsg(e) });
    });
    if (opened.sftp) {
        try {
            const rp = await sftpCall(opened.sftp, 'realpath', '.');
            if (rp) session.home = sftpNormPath(rp);
        } catch (e) { session.home = '/'; }
    }
    return { ok: true, sessionId: sessionId, home: session.home, sftpError: opened.sftpError || '' };
});
ipcMain.handle('ssh-disconnect', async function (event, sessionId) {
    const s = ssh2Sessions.get(String(sessionId || ''));
    if (s) {
        ssh2Sessions.delete(String(sessionId));
        try { s.conn.end(); } catch (e) {}
    }
    return { ok: true };
});
ipcMain.handle('ssh-sftp-list', async function (event, opt) {
    try {
        opt = opt || {};
        const s = sftpSession(opt.sessionId);
        const dir = sftpNormPath(opt.path || '/');
        const entries = await sftpReadDir(s.sftp, dir);
        return { ok: true, path: dir, entries: entries };
    } catch (e) { return { ok: false, error: sshErrMsg(e) }; }
});
ipcMain.handle('ssh-sftp-realpath', async function (event, opt) {
    try {
        opt = opt || {};
        const s = sftpSession(opt.sessionId);
        const p = await sftpCall(s.sftp, 'realpath', sftpNormPath(opt.path || '.'));
        return { ok: true, path: sftpNormPath(p) };
    } catch (e) { return { ok: false, error: sshErrMsg(e) }; }
});
ipcMain.handle('ssh-sftp-mkdir', async function (event, opt) {
    try {
        opt = opt || {};
        const s = sftpSession(opt.sessionId);
        await sftpCall(s.sftp, 'mkdir', sftpNormPath(opt.path));
        return { ok: true };
    } catch (e) { return { ok: false, error: sshErrMsg(e) }; }
});
ipcMain.handle('ssh-sftp-rename', async function (event, opt) {
    try {
        opt = opt || {};
        const s = sftpSession(opt.sessionId);
        await sftpCall(s.sftp, 'rename', sftpNormPath(opt.oldPath), sftpNormPath(opt.newPath));
        return { ok: true };
    } catch (e) { return { ok: false, error: sshErrMsg(e) }; }
});
async function sftpRmRecursive(sftp, p) {
    const st = await sftpCall(sftp, 'lstat', p);
    const isDir = st && typeof st.isDirectory === 'function' ? st.isDirectory() : false;
    if (isDir) {
        const list = await sftpCall(sftp, 'readdir', p);
        for (const it of (list || [])) {
            if (it.filename === '.' || it.filename === '..') continue;
            await sftpRmRecursive(sftp, path.posix.join(p, it.filename));
        }
        await sftpCall(sftp, 'rmdir', p);
    } else {
        await sftpCall(sftp, 'unlink', p);
    }
}
ipcMain.handle('ssh-sftp-delete', async function (event, opt) {
    try {
        opt = opt || {};
        const s = sftpSession(opt.sessionId);
        const paths = Array.isArray(opt.paths) ? opt.paths : [];
        if (!paths.length) return { ok: false, error: '未选择要删除的项目' };
        for (const p of paths) {
            const rp = sftpNormPath(p);
            if (rp === '/' || rp === '') continue;
            await sftpRmRecursive(s.sftp, rp);
        }
        return { ok: true };
    } catch (e) { return { ok: false, error: sshErrMsg(e) }; }
});
ipcMain.handle('ssh-sftp-download', async function (event, opt) {
    try {
        opt = opt || {};
        const s = sftpSession(opt.sessionId);
        const localDir = path.resolve(String(opt.localDir || ''));
        const remotePaths = (Array.isArray(opt.remotePaths) ? opt.remotePaths : []).map(sftpNormPath).filter(Boolean);
        if (!remotePaths.length) return { ok: false, error: '未选择要下载的远程文件' };
        fs.mkdirSync(localDir, { recursive: true });
        let total = 0;
        async function countFiles(p) {
            const st = await sftpCall(s.sftp, 'lstat', p);
            if (st && typeof st.isDirectory === 'function' && st.isDirectory()) {
                const list = await sftpCall(s.sftp, 'readdir', p);
                for (const it of (list || [])) {
                    if (it.filename === '.' || it.filename === '..') continue;
                    await countFiles(path.posix.join(p, it.filename));
                }
            } else total++;
        }
        for (const rp of remotePaths) { try { await countFiles(rp); } catch (e0) {} }
        let done = 0, bytes = 0;
        sendSshEvent('ssh-transfer-progress', { sessionId: opt.sessionId, direction: 'download', done: 0, total: total, current: '', active: true });
        async function dl(remotePath, targetLocal) {
            const st = await sftpCall(s.sftp, 'lstat', remotePath);
            if (st && typeof st.isDirectory === 'function' && st.isDirectory()) {
                fs.mkdirSync(targetLocal, { recursive: true });
                const list = await sftpCall(s.sftp, 'readdir', remotePath);
                for (const it of (list || [])) {
                    if (it.filename === '.' || it.filename === '..') continue;
                    await dl(path.posix.join(remotePath, it.filename), path.join(targetLocal, it.filename));
                }
            } else {
                await sftpCall(s.sftp, 'fastGet', remotePath, targetLocal);
                done++;
                try { bytes += fs.statSync(targetLocal).size || 0; } catch (e1) {}
                sendSshEvent('ssh-transfer-progress', { sessionId: opt.sessionId, direction: 'download', done: done, total: Math.max(total, done), bytes: bytes, current: path.basename(targetLocal), active: true });
            }
        }
        for (const rp of remotePaths) {
            const base = path.posix.basename(rp) || 'download';
            await dl(rp, path.join(localDir, base));
        }
        sendSshEvent('ssh-transfer-progress', { sessionId: opt.sessionId, direction: 'download', done: done, total: Math.max(total, done), bytes: bytes, current: '', active: false });
        return { ok: true, count: done, bytes: bytes };
    } catch (e) { return { ok: false, error: sshErrMsg(e) }; }
});
ipcMain.handle('ssh-sftp-upload', async function (event, opt) {
    try {
        opt = opt || {};
        const s = sftpSession(opt.sessionId);
        const remoteDir = sftpNormPath(opt.remoteDir || '/');
        const localPaths = Array.isArray(opt.localPaths) ? opt.localPaths.map(function (p) { return String(p || ''); }).filter(Boolean) : [];
        if (!localPaths.length) return { ok: false, error: '未选择要上传的本地文件' };
        let total = 0, totalBytes = 0;
        function countLocal(p) {
            const st = fs.statSync(p);
            if (st.isDirectory()) {
                for (const nm of fs.readdirSync(p)) countLocal(path.join(p, nm));
            } else { total++; totalBytes += st.size || 0; }
        }
        for (const lp of localPaths) { try { countLocal(lp); } catch (e0) {} }
        let done = 0, bytes = 0;
        sendSshEvent('ssh-transfer-progress', { sessionId: opt.sessionId, direction: 'upload', done: 0, total: total, current: '', active: true });
        async function up(localPath, remoteTarget) {
            const st = fs.statSync(localPath);
            if (st.isDirectory()) {
                try { await sftpCall(s.sftp, 'mkdir', remoteTarget); } catch (e1) {}
                const names = fs.readdirSync(localPath);
                for (const nm of names) {
                    await up(path.join(localPath, nm), path.posix.join(remoteTarget, nm));
                }
            } else {
                await sftpCall(s.sftp, 'fastPut', localPath, remoteTarget);
                done++;
                bytes += st.size || 0;
                sendSshEvent('ssh-transfer-progress', { sessionId: opt.sessionId, direction: 'upload', done: done, total: Math.max(total, done), bytes: bytes, current: path.basename(localPath), active: true });
            }
        }
        for (const lp of localPaths) {
            const base = path.basename(lp);
            await up(lp, path.posix.join(remoteDir, base));
        }
        sendSshEvent('ssh-transfer-progress', { sessionId: opt.sessionId, direction: 'upload', done: done, total: Math.max(total, done), bytes: bytes, current: '', active: false });
        return { ok: true, count: done, bytes: bytes };
    } catch (e) { return { ok: false, error: sshErrMsg(e) }; }
});
ipcMain.handle('ssh-sftp-read', async function (event, opt) {
    try {
        opt = opt || {};
        const s = sftpSession(opt.sessionId);
        const p = sftpNormPath(opt.path);
        const st = await sftpCall(s.sftp, 'lstat', p);
        if (st && typeof st.isDirectory === 'function' && st.isDirectory()) return { ok: false, error: '这是一个文件夹，无法预览' };
        const size = (st && st.size) || 0;
        const maxBytes = Math.max(4096, parseInt(opt.maxBytes, 10) || 2 * 1024 * 1024);
        if (size > maxBytes) return { ok: true, tooLarge: true, size: size };
        const buf = await sftpCall(s.sftp, 'readFile', p);
        const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf || '');
        return { ok: true, size: b.length, base64: b.toString('base64') };
    } catch (e) { return { ok: false, error: sshErrMsg(e) }; }
});
ipcMain.handle('ssh-sftp-write', async function (event, opt) {
    try {
        opt = opt || {};
        const s = sftpSession(opt.sessionId);
        const p = sftpNormPath(opt.path);
        const data = Buffer.from(String(opt.content == null ? '' : opt.content), 'utf8');
        await sftpCall(s.sftp, 'writeFile', p, data);
        return { ok: true, size: data.length };
    } catch (e) { return { ok: false, error: sshErrMsg(e) }; }
});
/* ---- 本地文件面板 ---- */
function localRoots() {
    if (process.platform !== 'win32') return [{ name: '/', path: '/' }];
    const roots = [];
    for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
        const p = ch + ':\\';
        try { if (fs.existsSync(p)) roots.push({ name: ch + ':', path: p }); } catch (e) {}
    }
    if (process.env.USERPROFILE) roots.push({ name: '用户目录', path: process.env.USERPROFILE });
    return roots;
}
function localReadDir(dir) {
    return new Promise(function (resolve, reject) {
        fs.readdir(dir, { withFileTypes: true }, function (err, list) {
            if (err) return reject(err);
            const entries = [];
            for (const de of list) {
                const full = path.join(dir, de.name);
                let st = null;
                try { st = fs.statSync(full); } catch (e) { try { st = fs.lstatSync(full); } catch (e2) {} }
                const isLink = de.isSymbolicLink();
                const isDir = de.isDirectory() || !!(isLink && st && st.isDirectory());
                entries.push({ name: de.name, isDir: !!isDir, isLink: !!isLink, size: st ? st.size : 0, mtime: st ? st.mtimeMs : 0 });
            }
            resolve(entries);
        });
    });
}
ipcMain.handle('ssh-local-roots', async function () {
    try { return { ok: true, roots: localRoots() }; } catch (e) { return { ok: false, error: localErrMsg(e), roots: [] }; }
});
ipcMain.handle('ssh-local-home', async function () {
    try { return { ok: true, path: os.homedir() }; } catch (e) { return { ok: false, error: localErrMsg(e), path: '' }; }
});
ipcMain.handle('ssh-local-list', async function (event, opt) {
    try {
        let p = String((opt && opt.path) || '').trim();
        if (!p) p = os.homedir();
        p = path.resolve(p);
        const st = fs.statSync(p);
        if (!st.isDirectory()) return { ok: false, error: '不是文件夹' };
        const entries = await localReadDir(p);
        return { ok: true, path: p, parent: path.dirname(p), entries: entries };
    } catch (e) { return { ok: false, error: localErrMsg(e) }; }
});
ipcMain.handle('ssh-local-mkdir', async function (event, opt) {
    try {
        const p = path.resolve(String((opt && opt.path) || ''));
        if (!p) return { ok: false, error: '路径无效' };
        fs.mkdirSync(p);
        return { ok: true };
    } catch (e) { return { ok: false, error: localErrMsg(e) }; }
});
ipcMain.handle('ssh-local-rename', async function (event, opt) {
    try {
        opt = opt || {};
        const a = path.resolve(String(opt.oldPath || ''));
        const b = path.resolve(String(opt.newPath || ''));
        if (path.parse(a).root === a) return { ok: false, error: '不能重命名磁盘根目录' };
        fs.renameSync(a, b);
        return { ok: true };
    } catch (e) { return { ok: false, error: localErrMsg(e) }; }
});
ipcMain.handle('ssh-local-delete', async function (event, opt) {
    try {
        const paths = Array.isArray(opt && opt.paths) ? opt.paths : [];
        if (!paths.length) return { ok: false, error: '未选择要删除的项目' };
        for (const p of paths) {
            const rp = path.resolve(String(p || ''));
            if (path.parse(rp).root === rp) continue;
            fs.rmSync(rp, { recursive: true, force: false });
        }
        return { ok: true };
    } catch (e) { return { ok: false, error: localErrMsg(e) }; }
});
ipcMain.handle('ssh-local-read', async function (event, opt) {
    try {
        opt = opt || {};
        const p = path.resolve(String(opt.path || ''));
        const st = fs.statSync(p);
        if (st.isDirectory()) return { ok: false, error: '这是一个文件夹，无法预览' };
        const maxBytes = Math.max(4096, parseInt(opt.maxBytes, 10) || 2 * 1024 * 1024);
        if (st.size > maxBytes) return { ok: true, tooLarge: true, size: st.size };
        const buf = fs.readFileSync(p);
        return { ok: true, size: buf.length, base64: buf.toString('base64') };
    } catch (e) { return { ok: false, error: localErrMsg(e) }; }
});
ipcMain.handle('ssh-local-write', async function (event, opt) {
    try {
        opt = opt || {};
        const p = path.resolve(String(opt.path || ''));
        fs.writeFileSync(p, String(opt.content == null ? '' : opt.content), 'utf8');
        return { ok: true, size: Buffer.byteLength(String(opt.content || ''), 'utf8') };
    } catch (e) { return { ok: false, error: localErrMsg(e) }; }
});
ipcMain.handle('ssh-local-open', async function (event, opt) {
    try {
        const p = path.resolve(String((opt && opt.path) || ''));
        const err = await shell.openPath(p);
        if (err) return { ok: false, error: err };
        return { ok: true };
    } catch (e) { return { ok: false, error: localErrMsg(e) }; }
});
ipcMain.handle('cli-exec', async (event, { shellId, command }) => {
    const shell = chShells.get(shellId);
    if (!shell) return { error: 'CLI session not found: ' + shellId };
    try {
        return await new Promise((resolve) => {
            let output = '';
            let timer = null;
            const onData = (d) => {
                output += d;
                if (timer) clearTimeout(timer);
                timer = setTimeout(() => { cleanup(); resolve({ success: true, output }); }, 15000);
            };
            const cleanup = () => {
                shell.off('data', onData);
                if (timer) clearTimeout(timer);
            };
            shell.onData(onData);
            timer = setTimeout(() => { cleanup(); resolve({ success: true, output }); }, 15000);
            shell.write(String(command) + '\r\n');
        });
    } catch (e) { return { error: e.message }; }
});

// 启动动画文件独立存储
function saveSplashFileFromData(filePath, filename) {
    const ext = path.extname(filename);
    const safeName = `splash_${Date.now()}${ext}`;
    const destPath = path.join(splashDir, safeName);
    if (splashData.filePath && fs.existsSync(splashData.filePath)) {
        try { fs.unlinkSync(splashData.filePath); } catch (e) {}
    }
    try {
        const files = fs.readdirSync(splashDir);
        files.forEach(f => {
            if (f === 'meta.json') return;
            const fp = path.join(splashDir, f);
            if (fp !== destPath && fp !== splashData.filePath) {
                try { fs.unlinkSync(fp); } catch (e) {}
            }
        });
    } catch (e) {}
    fs.copyFileSync(filePath, destPath);
    splashData = { url: `file://${destPath}`, filePath: destPath };
    const metaPath = path.join(splashDir, 'meta.json');
    fs.writeFileSync(metaPath, JSON.stringify({ url: splashData.url, filePath: splashData.filePath }));
    return { url: splashData.url };
}
ipcMain.handle('save-splash-file', async (event, fileData, filename) => {
    return saveSplashFileFromData(fileData, filename);
});
ipcMain.handle('remove-splash', () => {
    if (splashData.filePath && fs.existsSync(splashData.filePath)) {
        try { fs.unlinkSync(splashData.filePath); } catch (e) {}
    }
    splashData = { url: null, filePath: null };
    const metaPath = path.join(splashDir, 'meta.json');
    try { fs.unlinkSync(metaPath); } catch (e) {}
    return { success: true };
});

ipcMain.handle('remove-background', () => {
    const filePath = backgroundData.filePath;
    const metaPath = path.join(bgDir, 'meta.json');

    let fileDeleted = false;
    // 尝试删除文件（若文件不存在也算成功）
    if (filePath && fs.existsSync(filePath)) {
        try {
            fs.unlinkSync(filePath);
            fileDeleted = true;
        } catch (err) {
            if (err.code === 'EBUSY') {
                console.warn('文件被占用，稍后重试...');
                // 延迟重试一次（异步，但不阻塞返回）
                setTimeout(() => {
                    try {
                        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
                    } catch (e) {
                        console.warn('文件删除失败，已忽略');
                    }
                }, 1000);
            } else {
                throw err;
            }
        }
    }

    // 删除元数据（无论文件是否删除）
    if (fs.existsSync(metaPath)) {
        try { fs.unlinkSync(metaPath); } catch(e) {}
    }

    // 清空内存数据
    backgroundData = { url: null, type: null, filePath: null };

    // 如果文件未删除，在下次启动时清理（通过标记）
    return true;
});
ipcMain.on('get-user-data-path', (event) => {
    event.returnValue = app.getPath('userData');
});

ipcMain.on('set-background-playback-rate', (event, rate) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('set-bg-playback-rate', rate);
    }
});
ipcMain.handle('open-file', async (event, filePath) => {
    const { shell } = require('electron');
    shell.showItemInFolder(filePath);
});
ipcMain.handle('files-exist', async (event, paths) => {
    if (!Array.isArray(paths)) return [];
    return paths.map((p) => {
        try { return !!(p && fs.existsSync(String(p))); } catch (e) { return false; }
    });
});
// 解析 .lnk 快捷方式的目标路径（通过 PowerShell 读取 TargetPath）
function resolveLnkTarget(lnkPath) {
    return new Promise((resolve) => {
        try {
            const psScript = "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $sh=New-Object -ComObject WScript.Shell; $sc=$sh.CreateShortcut('" + String(lnkPath).replace(/'/g, "''") + "'); Write-Output $sc.TargetPath";
            execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript], { timeout: 8000, windowsHide: true }, (err, stdout) => {
                if (err || !stdout) {
                    console.warn('[main] resolveLnkTarget 失败:', lnkPath, err && err.message);
                    resolve(null);
                    return;
                }
                const target = String(stdout).trim();
                console.log('[main] resolveLnkTarget:', lnkPath, '->', target);
                resolve(target || null);
            });
        } catch (e) {
            console.warn('[main] resolveLnkTarget 异常:', e && e.message);
            resolve(null);
        }
    });
}
// 从 exe 提取内嵌高清图标（优先 256x256 PNG 压缩图标），成功返回 dataURL，失败返回 null
function extractExeIcon(filePath, all) {
    let fd = null;
    try {
        fd = fs.openSync(filePath, 'r');
        const readAt = (off, len) => {
            const buf = Buffer.alloc(len);
            let total = 0;
            while (total < len) {
                const n = fs.readSync(fd, buf, total, len - total, off + total);
                if (n <= 0) break;
                total += n;
            }
            return buf;
        };
        const dos = readAt(0, 0x40);
        if (dos.length < 0x40 || dos.toString('latin1', 0, 2) !== 'MZ') { console.log('[main] extractExeIcon 失败: 非MZ头', filePath); return null; }
        const peOff = dos.readUInt32LE(0x3c);
        const pe = readAt(peOff, 0x18);
        if (pe.toString('latin1', 0, 4) !== 'PE\u0000\u0000') { console.log('[main] extractExeIcon 失败: 非PE头 peOff=' + peOff); return null; }
        const numSections = pe.readUInt16LE(6);
        const optSize = pe.readUInt16LE(20);
        const optStart = peOff + 24;
        const magic = readAt(optStart, 2).readUInt16LE(0);
        const is64 = magic === 0x20b;
        const ddStart = optStart + (is64 ? 112 : 96);
        const resRva = readAt(ddStart + 16, 8).readUInt32LE(0);
        if (!resRva) { console.log('[main] extractExeIcon 失败: 无资源目录 resRva=0, 节数=' + numSections + ', is64=' + is64); return null; }
        const soc = readAt(optStart + optSize, numSections * 40);
        const sections = [];
        for (let i = 0; i < numSections; i++) {
            const s = soc.subarray(i * 40, i * 40 + 40);
            sections.push({ va: s.readUInt32LE(12), vsz: s.readUInt32LE(8), rawPtr: s.readUInt32LE(20), rawSize: s.readUInt32LE(16) });
        }
        const rvaToOff = (rva) => {
            for (const sec of sections) {
                if (rva >= sec.va && rva < sec.va + Math.max(sec.vsz, sec.rawSize)) {
                    const off = sec.rawPtr + (rva - sec.va);
                    return off < sec.rawPtr + sec.rawSize ? off : -1;
                }
            }
            return -1;
        };
        const resOff = rvaToOff(resRva);
        if (resOff < 0) { console.log('[main] extractExeIcon 失败: 资源RVA转文件偏移失败 resRva=' + resRva + ', 节数=' + sections.length); return null; }
        const items = [];
        const walk = (dirOff, typePath, depth) => {
            const hdr = readAt(dirOff, 16);
            const named = hdr.readUInt16LE(12);
            const idCnt = hdr.readUInt16LE(14);
            const total = Math.min(named + idCnt, 128);
            for (let i = 0; i < total; i++) {
                const e = readAt(dirOff + 16 + i * 8, 8);
                const name = e.readUInt32LE(0);
                const val = e.readUInt32LE(4);
                if (name & 0x80000000) continue;
                if (val & 0x80000000) {
                    const sub = rvaToOff(resRva + (val & 0x7fffffff));
                    if (sub >= 0 && depth < 3) walk(sub, typePath.concat([name & 0xffff]), depth + 1);
                } else {
                    const ddir = rvaToOff(resRva + val);
                    if (ddir < 0) continue;
                    const d = readAt(ddir, 8);
                    const drva = d.readUInt32LE(0);
                    const dsize = d.readUInt32LE(4);
                    if (!dsize || dsize > 4 * 1024 * 1024) continue;
                    const doff = rvaToOff(drva);
                    if (doff < 0) continue;
                    items.push({ typePath: typePath.concat([name & 0xffff]), buf: readAt(doff, dsize) });
                }
            }
        };
        walk(resOff, [], 0);
        const iconsMap = new Map();
        const groups = [];
        for (const it of items) {
            if (it.typePath[0] === 3 && it.typePath.length >= 2) iconsMap.set(it.typePath[1], it.buf);
            else if (it.typePath[0] === 14 && it.typePath.length >= 2) groups.push(it.buf);
        }
        let best = null;
        const tryFrame = (w, h, img) => {
            if (!img || !(w > 0) || !(h > 0) || w > 4096 || h > 4096) return;
            const area = w * h;
            if (!best || area > best.area || (area === best.area && img.length > best.len)) best = { w, h, img, area, len: img.length };
        };
        for (const gb of groups) {
            if (gb.length < 6) continue;
            const count = gb.readUInt16LE(4);
            for (let i = 0; i < count; i++) {
                const e0 = 6 + i * 14;
                if (e0 + 14 > gb.length) break;
                const w = gb.readUInt8(e0) || 256;
                const h = gb.readUInt8(e0 + 1) || 256;
                const nID = gb.readUInt16LE(e0 + 12);
                tryFrame(w, h, iconsMap.get(nID));
            }
        }
        const frameRealSize = (buf) => {
            if (!buf || buf.length < 24) return null;
            if (buf.readUInt32BE(0) === 0x89504e47) {
                const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
                return (w > 0 && h > 0 && w <= 4096 && h <= 4096) ? { w, h } : null;
            }
            if (buf.length > 40 && buf.readUInt32LE(0) >= 40) {
                const w = Math.abs(buf.readInt32LE(4));
                let h = Math.abs(buf.readInt32LE(8));
                const bitCount = buf.readUInt16LE(14);
                const head = buf.readUInt32LE(0) + (buf.readUInt32LE(32) || (bitCount <= 8 ? Math.pow(2, bitCount) : 0)) * 4;
                const xorStride = Math.ceil(Math.ceil(w * bitCount / 8) / 4) * 4;
                if (h > 1 && (h & 1) === 0 && head + xorStride * h > buf.length && head + xorStride * (h / 2) <= buf.length) h = h / 2;
                return (w > 0 && h > 0 && w <= 4096 && h <= 4096) ? { w, h } : null;
            }
            return null;
        };
        const groupArea = best ? best.area : 0;
        const scan = [];
        for (const b of iconsMap.values()) {
            const sz = frameRealSize(b);
            if (sz) scan.push({ w: sz.w, h: sz.h, img: b });
        }
        scan.sort((a, b) => b.w * b.h - a.w * a.h || b.img.length - a.img.length);
        if (scan.length && scan[0].w * scan[0].h > groupArea) best = scan[0];
        if (!best) { if (all) return []; console.log('[main] extractExeIcon 失败: 图标组无可匹配帧, groups=' + groups.length + ', iconsMap=' + iconsMap.size); return null; }
        const frameToDataUrl = (imgBuf, fw, fh) => {
            const toDataUrl = (img) => {
                if (!img || img.isEmpty()) return null;
                return 'data:image/png;base64,' + img.toPNG().toString('base64');
            };
            if (!imgBuf || !imgBuf.length) return null;
            // 类型1：PNG 压缩帧（256px 大图标常见），直接解码
            if (imgBuf.length > 8 && imgBuf.readUInt32BE(0) === 0x89504e47) {
                return toDataUrl(nativeImage.createFromBuffer(imgBuf));
            }
            // 类型2：DIB 位图帧（BITMAPINFOHEADER biSize>=40），手动解析 BGRA 像素交给 nativeImage
            const biSize = imgBuf.readUInt32LE(0);
            if (biSize < 40 || imgBuf.length <= biSize + 16) return null;
            const W = Math.abs(imgBuf.readInt32LE(4));
            const H = Math.abs(imgBuf.readInt32LE(8));
            const bitCount = imgBuf.readUInt16LE(14);
            let w = (W > 0 && W <= 4096) ? W : fw;
            let h = (H > 0 && H <= 4096) ? H : fh;
            const head = biSize + (imgBuf.readUInt32LE(32) || (bitCount <= 8 ? Math.pow(2, bitCount) : 0)) * 4;
            const xorStride = Math.ceil(Math.ceil(w * bitCount / 8) / 4) * 4;
            if (h > 1 && (h & 1) === 0 && head + xorStride * h > imgBuf.length && head + xorStride * (h / 2) <= imgBuf.length) h = h / 2;
            if (!(w > 0 && h > 0 && w <= 4096 && h <= 4096)) return null;
            const clrUsed = imgBuf.readUInt32LE(32);
            const palCount = clrUsed || (bitCount <= 8 ? Math.pow(2, bitCount) : 0);
            const palette = [];
            let off = biSize;
            for (let i = 0; i < palCount && off + 4 <= imgBuf.length; i += 1) {
                palette.push([imgBuf[off], imgBuf[off + 1], imgBuf[off + 2], imgBuf[off + 3]]);
                off += 4;
            }
            const xorStride2 = Math.ceil(Math.ceil((w * bitCount) / 8) / 4) * 4;
            const andStride = Math.ceil(Math.ceil(w / 8) / 4) * 4;
            const maskOff = off + xorStride2 * h;
            const maskExists = maskOff + andStride * (h - 1) + Math.ceil(w / 8) <= imgBuf.length;
            if (bitCount !== 32 && bitCount !== 24 && bitCount !== 8 && bitCount !== 4 && bitCount !== 1) return null;
            const pixels = Buffer.alloc(w * h * 4);
            for (let y = 0; y < h; y += 1) {
                const srcRow = off + y * xorStride2;
                const dstRow = (h - 1 - y) * w * 4;
                for (let x = 0; x < w; x += 1) {
                    let r = 0, g = 0, b = 0, a = 255;
                    if (bitCount === 32) {
                        const p = srcRow + x * 4;
                        b = imgBuf[p]; g = imgBuf[p + 1]; r = imgBuf[p + 2]; a = imgBuf[p + 3];
                    } else if (bitCount === 24) {
                        const p = srcRow + x * 3;
                        b = imgBuf[p]; g = imgBuf[p + 1]; r = imgBuf[p + 2];
                        if (maskExists) {
                            const mb = imgBuf[maskOff + y * andStride + Math.floor(x / 8)];
                            if (((mb >> (7 - (x % 8))) & 1) === 1) a = 0;
                        }
                    } else if (bitCount === 8) {
                        const c = palette[imgBuf[srcRow + x]] || [0, 0, 0, 255];
                        b = c[0]; g = c[1]; r = c[2]; a = c[3];
                        if (maskExists) {
                            const mb = imgBuf[maskOff + y * andStride + Math.floor(x / 8)];
                            if (((mb >> (7 - (x % 8))) & 1) === 1) a = 0;
                        }
                    } else if (bitCount === 4) {
                        const v = imgBuf[srcRow + Math.floor(x / 2)];
                        const idx = (x % 2 === 0) ? (v >> 4) & 0xf : v & 0xf;
                        const c = palette[idx] || [0, 0, 0, 255];
                        b = c[0]; g = c[1]; r = c[2]; a = c[3];
                        if (maskExists) {
                            const mb = imgBuf[maskOff + y * andStride + Math.floor(x / 8)];
                            if (((mb >> (7 - (x % 8))) & 1) === 1) a = 0;
                        }
                    } else {
                        const v = imgBuf[srcRow + Math.floor(x / 8)];
                        const idx = (v >> (7 - (x % 8))) & 1;
                        const c = palette[idx] || [0, 0, 0, 255];
                        b = c[0]; g = c[1]; r = c[2]; a = c[3];
                        if (maskExists) {
                            const mb = imgBuf[maskOff + y * andStride + Math.floor(x / 8)];
                            if (((mb >> (7 - (x % 8))) & 1) === 1) a = 0;
                        }
                    }
                    const o = dstRow + x * 4;
                    pixels[o] = b; pixels[o + 1] = g; pixels[o + 2] = r; pixels[o + 3] = a;
                }
            }
            const img = nativeImage.createFromBitmap(pixels, { width: w, height: h });
            if (!img.isEmpty()) {
                return 'data:image/png;base64,' + img.toPNG().toString('base64');
            }
            return null;
        };
        if (all) {
            const seen = new Set();
            const out = [];
            for (const f of scan) {
                const key = f.w + 'x' + f.h;
                if (seen.has(key)) continue;
                seen.add(key);
                const url = frameToDataUrl(f.img, f.w, f.h);
                if (url) out.push({ dataUrl: url, w: f.w, h: f.h });
            }
            return out;
        }
        return frameToDataUrl(best.img, best.w, best.h) || null;
    } catch (e) {
        console.warn('[main] extractExeIcon 失败:', e && e.message);
        return null;
    } finally {
        if (fd) { try { fs.closeSync(fd); } catch (e) {} }
    }
}
// 外部应用库：选择 exe 或 lnk 文件（仅返回路径，不读取内容）
ipcMain.handle('games-pick-exe', async () => {
    console.log('[main] games-pick-exe 调用');
    const { dialog } = require('electron');
    const result = await dialog.showOpenDialog(mainWindow, {
        title: '选择文件或快捷方式',
        properties: ['openFile'],
        filters: [{ name: '所有文件', extensions: ['*'] }]
    });
    console.log('[main] games-pick-exe 结果:', result.canceled ? '用户取消' : result.filePaths[0]);
    if (result.canceled || !result.filePaths.length) return null;
    return result.filePaths[0];
});
// 外部应用库：选择 .url/.website/.lnk 网页快捷方式文件（仅返回路径，不读取内容）
ipcMain.handle('games-pick-url', async () => {
    console.log('[main] games-pick-url 调用');
    const { dialog } = require('electron');
    const result = await dialog.showOpenDialog(mainWindow, {
        title: '选择网页快捷方式',
        properties: ['openFile'],
        filters: [{ name: '网页快捷方式', extensions: ['url', 'website', 'lnk'] }]
    });
    console.log('[main] games-pick-url 结果:', result.canceled ? '用户取消' : result.filePaths[0]);
    if (result.canceled || !result.filePaths.length) return null;
    return result.filePaths[0];
});
// 外部应用库：选择脚本文件（bat/cmd/ps1/vbs 等，仅返回路径，不读取内容）
ipcMain.handle('games-pick-script', async () => {
    console.log('[main] games-pick-script 调用');
    const { dialog } = require('electron');
    const result = await dialog.showOpenDialog(mainWindow, {
        title: '选择脚本文件',
        properties: ['openFile'],
        filters: [{ name: '脚本文件', extensions: ['bat', 'cmd', 'ps1', 'vbs', 'js', 'py'] }]
    });
    console.log('[main] games-pick-script 结果:', result.canceled ? '用户取消' : result.filePaths[0]);
    if (result.canceled || !result.filePaths.length) return null;
    return result.filePaths[0];
});
// 服务管理卡片：检测端口是否开放（TCP 探测）
ipcMain.handle('port-check', async (event, port) => {
    const netMod = require('net');
    const p = parseInt(port);
    if (!p || p < 1 || p > 65535) return false;
    return new Promise((resolve) => {
        const sock = netMod.connect({ host: '127.0.0.1', port: p });
        sock.setTimeout(1500);
        sock.once('connect', () => { sock.destroy(); resolve(true); });
        sock.once('timeout', () => { sock.destroy(); resolve(false); });
        sock.once('error', () => { sock.destroy(); resolve(false); });
    });
});
// 服务管理卡片：按端口结束占用进程（netstat 查 PID + taskkill）
ipcMain.handle('port-kill', async (event, port, admin) => {
    const { exec } = require('child_process');
    const p = parseInt(port);
    if (!p || p < 1 || p > 65535) return { ok: false, msg: '端口无效' };
    const netstatOut = await new Promise((resolve) => {
        exec('netstat -ano', { encoding: 'buffer', shell: true }, (e, stdout, stderr) => {
            resolve(stdout ? iconv.decode(stdout, 'gbk') : '');
        });
    });
    const pids = new Set();
    const lines = String(netstatOut || '').split(/\r?\n/);
    const re = new RegExp(':' + p + '\\s+');
    for (const ln of lines) {
        if (!/LISTENING/i.test(ln)) continue;
        if (!re.test(ln)) continue;
        const parts = String(ln).trim().split(/\s+/);
        const pid = parts.length ? parts[parts.length - 1] : '';
        if (/^\d+$/.test(pid)) pids.add(pid);
    }
    if (!pids.size) return { ok: false, msg: '端口 ' + p + ' 未检测到监听进程' };
    let failed = [];
    for (const pid of pids) {
        const r = await new Promise((resolve) => {
            if (admin) {
                const psCmd = 'Start-Process -FilePath "taskkill.exe" -ArgumentList "/F","/T","/PID","' + pid + '" -Verb RunAs -Wait';
                const enc = Buffer.from(psCmd, 'utf16le').toString('base64');
                exec('powershell.exe -NoProfile -ExecutionPolicy Bypass -EncodedCommand ' + enc, { encoding: 'buffer', shell: true }, (err, stdout, stderr) => {
                    if (err) { resolve(false); } else { resolve(true); }
                });
            } else {
                exec('taskkill /F /T /PID ' + pid, { encoding: 'buffer', shell: true }, (err, stdout, stderr) => {
                    if (err) { resolve(false); } else { resolve(true); }
                });
            }
        });
        if (!r) failed.push(pid);
    }
    if (failed.length) return { ok: false, msg: '进程结束失败: PID ' + failed.join(', ') };
    return { ok: true };
});
// 外部应用库：统一启动 url / cmd 类型（默认方式打开链接或新窗口执行命令）
ipcMain.handle('games-launch-external', async (event, payload) => {
    const { shell } = require('electron');
    const { spawn } = require('child_process');
    const type = payload && payload.type;
    try {
        if (type === 'url') {
            const target = payload.path;
            if (!target) return { ok: false, msg: '路径无效' };
            if (fs.existsSync(target)) {
                const err = await shell.openPath(target);
                if (err) return { ok: false, msg: err };
            } else if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/i.test(String(target))) {
                await shell.openExternal(String(target));
            } else {
                await shell.openExternal('https://' + target);
            }
            return { ok: true };
        }
        if (type === 'cmd') {
            const cmd = (payload && payload.scriptCmd && typeof payload.scriptCmd === 'string' && String(payload.scriptCmd).trim()) ? String(payload.scriptCmd).trim()
                : ((payload && payload.path) ? '"' + String(payload.path).replace(/"/g, '""') + '"' : '');
            if (!cmd) return { ok: false, msg: '无命令' };
            const wtArgs = ['-w', 'new', 'cmd', '/c', cmd];
            const proc = spawn('wt.exe', wtArgs, { detached: false, stdio: 'inherit', windowsHide: false, windowsVerbatimArguments: true });
            proc.on('error', (e) => { console.error('[main] games-launch-external cmd 失败:', e && e.message); });
            proc.unref();
            return { ok: true };
        }
        return { ok: false, msg: '类型无效' };
    } catch (e) {
        console.error('[main] games-launch-external 异常:', e && e.message);
        return { ok: false, msg: String(e && e.message || e) };
    }
});
// 外部应用库：解析 lnk 快捷方式，返回其目标 exe 路径（解析失败返回 null）
ipcMain.handle('games-resolve-lnk', async (event, filePath) => {
    console.log('[main] games-resolve-lnk 请求:', filePath);
    if (typeof filePath !== 'string' || !filePath) return null;
    if (/\.lnk$/i.test(filePath)) {
        const target = await resolveLnkTarget(filePath);
        if (!target) return null;
        try {
            if (!fs.existsSync(target)) return null;
            var isDir = false;
            try { isDir = fs.statSync(target).isDirectory(); } catch (e2) {}
            // 目标可为 exe、任意文件或文件夹（文件夹会在启动时用资源管理器打开）
            return { path: target, isDir: isDir };
        } catch (e) {}
        return null;
    }
    return null;
});
ipcMain.handle('path-is-dir', (event, p) => {
    try { return !!(typeof p === 'string' && p && fs.existsSync(p) && fs.statSync(p).isDirectory()); } catch (e) { return false; }
});
// 外部应用库：启动 exe（支持启动参数与 Windows Terminal 启动）
ipcMain.handle('games-launch', async (event, cfg) => {
    const { shell, dialog } = require('electron');
    const { spawn } = require('child_process');
    try {
        let filePath = '';
        let args = [];
        let useTerminal = false;
        let runAsAdmin = false;
        let runCmd = '';
        if (typeof cfg === 'object' && cfg) {
            filePath = typeof cfg.path === 'string' ? cfg.path : '';
            runCmd = typeof cfg.cmd === 'string' ? String(cfg.cmd).trim() : '';
            args = Array.isArray(cfg.args) ? cfg.args.filter(a => typeof a === 'string') : [];
            useTerminal = !!cfg.useTerminal;
            runAsAdmin = !!cfg.runAsAdmin;
        } else if (typeof cfg === 'string') {
            filePath = cfg;
        }
        if (!filePath && !runCmd) return { ok: false, msg: '路径无效' };
        if (filePath && !fs.existsSync(filePath)) return { ok: false, msg: '文件不存在' };
        // 目标为文件夹（如文件夹快捷方式解析结果）：直接用资源管理器打开该目录
        if (filePath) {
            try {
                if (fs.statSync(filePath).isDirectory()) {
                    const derr = await shell.openPath(filePath);
                    if (derr) return { ok: false, msg: derr };
                    return { ok: true };
                }
            } catch (e) {}
        }
        let proc;
        if (runAsAdmin) {
            const esc = (s) => String(s).replace(/"/g, '""');
            const cq = (s) => '"' + String(s).replace(/"/g, '""') + '"';
            let cmdLine, psCmd;
            if (runCmd) {
                psCmd = 'Start-Process -FilePath "cmd.exe" -ArgumentList "/c",' + cq(runCmd) + ' -Verb RunAs';
            } else {
                const dir = filePath.replace(/[\\\/][^\\\/]*$/, '');
                cmdLine = cq(filePath);
                if (dir && dir !== filePath) cmdLine = 'cd /d ' + cq(dir) + ' && ' + cmdLine;
                if (args.length) cmdLine += ' ' + args.map(cq).join(' ');
                psCmd = 'Start-Process -FilePath "cmd.exe" -ArgumentList "/c",' + cq(cmdLine) + ' -Verb RunAs';
            }
            const enc = Buffer.from(psCmd, 'utf16le').toString('base64');
            const granted = await new Promise((resolve) => {
                const { exec } = require('child_process');
                exec('powershell.exe -NoProfile -ExecutionPolicy Bypass -EncodedCommand ' + enc, { encoding: 'buffer', shell: true, windowsHide: false }, (err, stdout, stderr) => {
                    resolve(!err);
                });
            });
            if (!granted) return { ok: false, msg: '管理员授权被取消或失败' };
            return { ok: true };
        } else if (runCmd) {
            const wtArgs = ['-w', 'new', 'cmd', '/c', runCmd];
            proc = spawn('wt.exe', wtArgs, { detached: false, stdio: 'inherit', windowsHide: false, windowsVerbatimArguments: true });
        } else if (useTerminal) {
            const cq = (s) => '"' + String(s).replace(/"/g, '""') + '"';
            // wt 新窗口运行 cmd /c 启动目标，等同手动 wt.exe -w new cmd /c "路径"，日志显示在 wt 窗口内
            const dir = path.dirname(filePath);
            let cmdLine = cq(filePath);
            if (dir && dir !== filePath) cmdLine = 'cd /d ' + cq(dir) + ' && ' + cmdLine;
            const wtArgs = ['-w', 'new', 'cmd', '/c', cmdLine].concat(args.map(a => cq(a)));
            console.log('[launch-debug] exe         :', filePath);
            console.log('[launch-debug] spawn args  :', JSON.stringify(wtArgs));
            console.log('[launch-debug] full cmd    :', 'wt.exe ' + wtArgs.join(' '));
            proc = spawn('wt.exe', wtArgs, { detached: false, stdio: 'inherit', windowsHide: false, windowsVerbatimArguments: true });
            proc.on('exit', (code) => console.log('[launch-debug] wt exit code:', code));
        } else if (args.length) {
            proc = spawn(filePath, args, { cwd: path.dirname(filePath), detached: true, stdio: 'ignore', windowsHide: false });
        } else {
            const err = await shell.openPath(filePath);
            if (err) return { ok: false, msg: err };
            return { ok: true };
        }
        proc.on('error', (e) => {
            dialog.showErrorBox('启动失败', String(e && e.message || e));
        });
        proc.unref();
        return { ok: true };
    } catch (e) {
        dialog.showErrorBox('启动失败', String(e && e.message || e));
        return { ok: false, msg: String(e && e.message || e) };
    }
});
// 服务管理卡片：重启服务 —— 在同一个会话内先按端口停止进程再启动服务
// 管理员模式：提升的 PowerShell 会话内完成 停止+启动，仅弹一次 UAC，授权通过后才执行后续命令
ipcMain.handle('service-restart', async (event, cfg) => {
    const { exec } = require('child_process');
    const p = parseInt(cfg && cfg.port);
    if (!p || p < 1 || p > 65535) return { ok: false, msg: '端口无效' };
    const isAdmin = !!(cfg && cfg.admin);
    const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
    const stopPs = 'Get-NetTCPConnection -LocalPort ' + p + ' -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { taskkill /F /T /PID $_ | Out-Null }';
    let startPs;
    if (cfg && typeof cfg.cmd === 'string' && String(cfg.cmd).trim()) {
        startPs = 'Start-Process -FilePath "cmd.exe" -ArgumentList "/c",' + q(String(cfg.cmd).trim());
    } else if (cfg && cfg.path) {
        const fp = String(cfg.path);
        const dir = fp.replace(/[\\\/][^\\\/]*$/, '');
        let cmdLine = '"' + fp.replace(/"/g, '""') + '"';
        if (dir && dir !== fp) cmdLine = 'cd /d "' + dir.replace(/"/g, '""') + '" && ' + cmdLine;
        if (Array.isArray(cfg.args) && cfg.args.length) cmdLine += ' ' + cfg.args.map((a) => '"' + String(a).replace(/"/g, '""') + '"').join(' ');
        startPs = 'Start-Process -FilePath "cmd.exe" -ArgumentList "/c",' + q(cmdLine);
    } else {
        return { ok: false, msg: '未提供启动脚本' };
    }
    const psBody = stopPs + '; ' + startPs;
    const enc = Buffer.from(psBody, 'utf16le').toString('base64');
    if (!isAdmin) {
        const done = await new Promise((resolve) => {
            exec('powershell.exe -NoProfile -ExecutionPolicy Bypass -EncodedCommand ' + enc, { encoding: 'buffer', shell: true, windowsHide: true }, (err) => resolve(!err));
        });
        return { ok: done, msg: done ? '' : '执行失败' };
    }
    const outer = 'Start-Process -FilePath "powershell.exe" -ArgumentList "-NoProfile","-ExecutionPolicy","Bypass","-EncodedCommand","' + enc + '" -Verb RunAs -Wait';
    const outerEnc = Buffer.from(outer, 'utf16le').toString('base64');
    const granted = await new Promise((resolve) => {
        exec('powershell.exe -NoProfile -ExecutionPolicy Bypass -EncodedCommand ' + outerEnc, { encoding: 'buffer', shell: true, windowsHide: false }, (err, stdout, stderr) => {
            resolve(!err);
        });
    });
    if (!granted) return { ok: false, msg: '管理员授权被取消或失败' };
    return { ok: true };
});
let iconCacheDir = null;
function iconCachePath(p) {
    if (!iconCacheDir) iconCacheDir = path.join(app.getPath('userData'), 'games-icons-cache');
    try { if (!fs.existsSync(iconCacheDir)) fs.mkdirSync(iconCacheDir, { recursive: true }); } catch (e) {}
    const h = crypto.createHash('md5').update(String(p)).digest('hex');
    return path.join(iconCacheDir, h + '.txt');
}
// 外部应用库：读取 exe 内嵌大图标（返回 base64 dataURL，失败返回 null）
ipcMain.handle('games-get-icon', async (event, filePath) => {
    try {
        if (typeof filePath !== 'string' || !filePath) return null;
        let realPath = filePath;
        if (/\.lnk$/i.test(filePath)) {
            const t = await resolveLnkTarget(filePath);
            if (t) realPath = t;
        }
        if (!fs.existsSync(realPath)) return null;
        try { if (fs.statSync(realPath).isDirectory()) return '__folder__'; } catch (e) {}
        const cFile = iconCachePath(realPath);
        if (fs.existsSync(cFile)) {
            try {
                const c = fs.readFileSync(cFile, 'utf8');
                if (c && c.indexOf('data:') === 0) return c;
            } catch (e) {}
        }
        let result = null;
        if (/\.(url|website)$/i.test(realPath)) {
            const u = await getUrlIcon(realPath);
            if (u) result = u;
        }
        if (result === null && /\.[eE][xX][eE]$/.test(realPath)) {
            const hi = extractExeIcon(realPath);
            if (hi) result = hi;
        }
        if (result === null) {
            const icon = await app.getFileIcon(realPath, { size: 'large' });
            if (icon && !icon.isEmpty()) result = 'data:image/png;base64,' + icon.toPNG().toString('base64');
        }
        if (result) {
            try { fs.writeFileSync(cFile, result); } catch (e) {}
        }
        return result;
    } catch (e) {
        console.warn('[main] games-get-icon 失败:', e && e.message);
        return null;
    }
});
// 外部应用库：提取 exe 内全部可用图标（返回 [{dataUrl,label}]，按尺寸降序）
ipcMain.handle('games-get-icons', async (event, filePath) => {
    try {
        if (typeof filePath !== 'string' || !filePath) return [];
        let realPath = filePath;
        if (/\.lnk$/i.test(filePath)) {
            const t = await resolveLnkTarget(filePath);
            if (t) realPath = t;
        }
        if (!fs.existsSync(realPath)) return [];
        try { if (fs.statSync(realPath).isDirectory()) return []; } catch (e) {}
        if (/\.(url|website)$/i.test(realPath)) {
            const u = await getUrlIcon(realPath);
            if (u) return [{ dataUrl: u, label: '快捷方式图标' }];
        }
        if (/\.exe$/i.test(realPath)) {
            const list = extractExeIcon(realPath, true);
            if (list && list.length) {
                return list
                    .sort((a, b) => (b.w * b.h) - (a.w * a.h))
                    .map(x => ({ dataUrl: x.dataUrl, label: x.w + 'x' + x.h }));
            }
        }
        const icon = await app.getFileIcon(realPath, { size: 'large' });
        if (!icon || icon.isEmpty()) return [];
        return [{ dataUrl: 'data:image/png;base64,' + icon.toPNG().toString('base64'), label: '系统图标' }];
    } catch (e) {
        console.warn('[main] games-get-icons 失败:', e && e.message);
        return [];
    }
});
// 从 .url 快捷方式文件内提取图标（解析 INI 的 IconFile 字段），成功返回 dataURL，失败返回 null
async function getUrlIcon(urlPath) {
    try {
        let text = '';
        try { text = fs.readFileSync(urlPath, 'utf8'); } catch (e) { text = ''; }
        if (!text) return null;
        const m = text.match(/^\s*IconFile\s*=\s*(.+?)\s*$/im);
        if (!m || !m[1]) return null;
        let iconPath = String(m[1]).trim();
        if (iconPath.charAt(0) === '"' && iconPath.charAt(iconPath.length - 1) === '"') iconPath = iconPath.slice(1, -1);
        iconPath = iconPath.replace(/%([^%]+)%/g, function(_, k) { return process.env[k] || ''; });
        if (!fs.existsSync(iconPath)) return null;
        if (/\.exe$/i.test(iconPath)) {
            const hi = extractExeIcon(iconPath);
            if (hi) return hi;
        }
        const icon = await app.getFileIcon(iconPath, { size: 'large' });
        if (!icon || icon.isEmpty()) return null;
        return 'data:image/png;base64,' + icon.toPNG().toString('base64');
    } catch (e) {
        console.warn('[main] getUrlIcon 失败:', e && e.message);
        return null;
    }
}
// 外部应用库：选择外部图标文件（ico/png 等图片），返回 dataURL
ipcMain.handle('games-pick-icon', async () => {
    const { dialog } = require('electron');
    try {
        const result = await dialog.showOpenDialog(mainWindow, {
            title: '选择图标文件',
            properties: ['openFile'],
            filters: [{ name: '图标文件', extensions: ['ico', 'png', 'jpg', 'jpeg', 'bmp', 'webp'] }]
        });
        if (result.canceled || !result.filePaths.length) return null;
        const img = nativeImage.createFromPath(result.filePaths[0]);
        if (!img || img.isEmpty()) return null;
        return { dataUrl: 'data:image/png;base64,' + img.toPNG().toString('base64') };
    } catch (e) {
        console.warn('[main] games-pick-icon 失败:', e && e.message);
        return null;
    }
});
// ======== 文件查看器：图片扩展名匹配辅助 ========
const VIDEO_FILE_RE = /\.(mp4|webm|mkv|mov|avi|wmv|flv|m4v|3gp|ogv)$/i;
const IMAGE_FILE_RE = /\.(png|jpe?g|gif|webp|bmp|ico|mp4|webm|mkv|mov|avi|wmv|flv|m4v|3gp|ogv)$/i;

let pendingSubmitInited = false;
let pendingSubmitFile = null;
function findSubmitFileArgument(args) {
    if (!args || !args.length) return null;
    const cleanPath = function (s) {
        let v = String(s || '').trim();
        if (v.length >= 2 && v.charAt(0) === '"' && v.charAt(v.length - 1) === '"') v = v.slice(1, -1);
        return v.trim();
    };
    const isFile = function (p) {
        try { return !!p && fs.existsSync(p) && fs.statSync(p).isFile(); } catch (e) { return false; }
    };
    // 1) --submit=<路径>（Chromium 会把带引号的 %1 规整为 --submit=完整路径，含空格也保持为一个参数）
    for (let i = 0; i < args.length; i++) {
        const a = String(args[i] || '').trim();
        if (a.indexOf('--submit=') !== 0) continue;
        const first = cleanPath(a.slice('--submit='.length));
        if (isFile(first)) return first;
        let acc = first;
        for (let j = i + 1; j < args.length; j++) {
            const seg = cleanPath(args[j]);
            if (!seg || seg.charAt(0) === '-') break;
            acc += ' ' + seg;
            if (isFile(acc)) return acc;
        }
    }
    // 2) 兼容旧的 --submit <路径>：second-instance 的 commandLine 会被 Chromium 重排
    //    （例如 --submit --allow-file-access-from-files . <路径>），开关与路径不再相邻
    for (let i = 0; i < args.length; i++) {
        const a = String(args[i] || '').trim();
        if (a !== '--submit') continue;
        // 2a) 尽管重排，仍尝试把后续非开关片段按顺序拼回路径（处理空格拆段）
        let acc = '';
        for (let j = i + 1; j < args.length; j++) {
            const raw = String(args[j] || '').trim();
            if (!raw || raw.indexOf('--') === 0 || raw === '.' || raw === '..') { if (acc) break; continue; }
            const seg = cleanPath(raw);
            if (!seg || seg === '.' || seg === '..') continue;
            acc = acc ? (acc + ' ' + seg) : seg;
            if (isFile(acc)) return acc;
        }
        // 2b) 兜底：参数中存在 --submit 时，在其余参数里找实际存在的文件（跳过第 0 个可执行文件与所有开关项）
        for (let j = 1; j < args.length; j++) {
            if (j === i) continue;
            const raw = String(args[j] || '').trim();
            if (!raw || raw.charAt(0) === '-') continue;
            const p = cleanPath(raw);
            if (isFile(p)) return p;
        }
        return null;
    }
    return null;
}
function getPendingSubmitFile() {
    if (!pendingSubmitInited) { pendingSubmitInited = true; pendingSubmitFile = findSubmitFileArgument(process.argv); }
    return pendingSubmitFile;
}
// ======== 资源管理器右键菜单「提交作业」注册（HKCU，无需管理员） ========
const SUBMIT_MENU_REG_KEY = 'HKCU\\Software\\Classes\\*\\shell\\UploadSystemSubmit';
function submitMenuCfgPath() { return path.join(app.getPath('userData'), 'submit-context-menu.json'); }
function readSubmitMenuCfg() {
    try { const j = JSON.parse(fs.readFileSync(submitMenuCfgPath(), 'utf-8')); return { enabled: !!j.enabled }; }
    catch (e) { return { enabled: false }; }
}
function saveSubmitMenuCfg(enabled) {
    try { fs.mkdirSync(path.dirname(submitMenuCfgPath()), { recursive: true }); fs.writeFileSync(submitMenuCfgPath(), JSON.stringify({ enabled: !!enabled })); } catch (e) {}
}
function runRegCmd(cmd) {
    return new Promise(function (resolve) {
        exec(cmd, { windowsHide: true }, function (err, stdout, stderr) {
            resolve({ ok: !err, err: err ? (err.message || String(err)) : '', stdout: String(stdout || ''), stderr: String(stderr || '') });
        });
    });
}
function buildSubmitMenuCommand() {
    let cmd = '"' + process.execPath + '" ';
    if (!app.isPackaged) cmd += '"' + app.getAppPath() + '" ';
    cmd += '--submit="%1"';
    return cmd;
}
// ======== Win11 应用扩展（App Extension）：MSIX 稀疏包 + IExplorerCommand ========
const SUBMIT_EXT_PACKAGE_NAME = 'Anghaoyu16.UploadSystemContextMenu';
function submitExtStatePath() { return path.join(app.getPath('userData'), 'submit-context-menu-ext.json'); }
function readSubmitExtState() {
    try { return JSON.parse(fs.readFileSync(submitExtStatePath(), 'utf-8')) || {}; } catch (e) { return {}; }
}
function saveSubmitExtState(st) {
    try { fs.mkdirSync(path.dirname(submitExtStatePath()), { recursive: true }); fs.writeFileSync(submitExtStatePath(), JSON.stringify(st || {})); } catch (e) {}
}
// 右键「提交作业」显隐标志：DLL GetState 读取该文件（'1' 显示，'0'/缺失隐藏）；关闭开关只改此文件，不卸载应用扩展包
function submitExtEnabledFlagPath() { return path.join(app.getPath('userData'), 'context-menu-enabled.txt'); }
function writeSubmitExtEnabledFlag(enabled) {
    try {
        fs.mkdirSync(path.dirname(submitExtEnabledFlagPath()), { recursive: true });
        fs.writeFileSync(submitExtEnabledFlagPath(), enabled ? '1' : '0', 'utf8');
    } catch (e) {}
}
function submitExtAssetDir() {
    if (!app.isPackaged) {
        const devDir = path.join(__dirname, 'native', 'contextmenu', 'out');
        if (fs.existsSync(devDir)) return devDir;
    }
    return path.join(process.resourcesPath, 'context-menu-ext');
}
function submitExtPaths() {
    const dir = submitExtAssetDir();
    const dev = !app.isPackaged;
    return {
        dev: dev,
        msix: path.join(dir, dev ? 'UploadSystemContextMenu.dev.msix' : 'UploadSystemContextMenu.msix'),
        cer: path.join(dir, 'UploadSystemContextMenu.cer'),
        externalLocation: dev ? app.getAppPath() : path.dirname(process.execPath)
    };
}
function submitExtSupported() {
    try {
        if (process.platform !== 'win32') return false;
        const build = parseInt(String(os.release() || '').split('.')[2] || '0', 10) || 0;
        return build >= 22000;
    } catch (e) { return false; }
}
function psSingleQuote(s) { return "'" + String(s == null ? '' : s).replace(/'/g, "''") + "'"; }
function runPsCmd(command, timeoutMs) {
    return new Promise(function (resolve) {
        const wrapped = '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $OutputEncoding=[System.Text.Encoding]::UTF8; ' + command;
        const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', wrapped];
        execFile('powershell.exe', args, { windowsHide: true, timeout: timeoutMs || 30000, maxBuffer: 1024 * 1024 }, function (err, stdout, stderr) {
            resolve({ ok: !err, err: err ? (err.message || String(err)) : '', stdout: String(stdout || ''), stderr: String(stderr || '') });
        });
    });
}
async function getSubmitExtPackageInfo() {
    const script = "$p = Get-AppxPackage -Name " + psSingleQuote(SUBMIT_EXT_PACKAGE_NAME) + " -ErrorAction SilentlyContinue; if ($p) { Write-Output ('PKG:' + $p.PackageFullName + '|' + $p.Status) } else { Write-Output 'NOPKG' }";
    const r = await runPsCmd(script, 15000);
    const out = String(r.stdout || '').trim();
    return { ok: r.ok, installed: /(^|\n)PKG:/.test(out), raw: out };
}
function sendSubmitMenuProgress(sender, message, stage, percent) {
    try {
        if (sender && !sender.isDestroyed()) {
            const p = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
            sender.send('submit-menu-progress', { message: String(message || ''), stage: String(stage || ''), percent: p });
        }
    } catch (e) {}
}
async function elevateImportSubmitExtCert(cerPath) {
    if (!cerPath || !fs.existsSync(cerPath)) return { ok: false, msg: '缺少扩展证书文件：' + (cerPath || '') };
    const elevCommand = "$ErrorActionPreference = 'Stop'; try { $p = Start-Process -FilePath 'certutil.exe' -ArgumentList @('-addstore','-f','TrustedPeople'," + psSingleQuote(cerPath) + ") -Verb RunAs -PassThru -Wait -ErrorAction Stop; exit $p.ExitCode } catch { Write-Output $_.Exception.Message; exit 1 }";
    const r = await runPsCmd(elevCommand, 180000);
    if (!r.ok) {
        const detail = String((r.stdout || '') + ' ' + (r.stderr || '') + ' ' + (r.err || '')).replace(/\s+/g, ' ').trim();
        return { ok: false, msg: '需要管理员授权导入扩展证书（已取消或失败）：' + detail.slice(0, 200) };
    }
    return { ok: true };
}
async function addSubmitExtPackage(p) {
    const script = "$ErrorActionPreference = 'Stop'; try { $p = Get-AppxPackage -Name " + psSingleQuote(SUBMIT_EXT_PACKAGE_NAME) + " -ErrorAction SilentlyContinue; if ($p) { $p | Remove-AppxPackage -ErrorAction SilentlyContinue }; Add-AppxPackage -Path " + psSingleQuote(p.msix) + " -ExternalLocation " + psSingleQuote(p.externalLocation) + " -ErrorAction Stop; Write-Output 'EXT_OK' } catch { Write-Output ('EXT_ERR:' + $_.Exception.Message); exit 1 }";
    const r = await runPsCmd(script, 90000);
    const out = String(r.stdout || '').trim();
    if (r.ok && /EXT_OK/.test(out)) return { ok: true };
    const detail = (out || r.stderr || r.err || '注册应用扩展失败').replace(/\s+/g, ' ').slice(0, 400);
    return { ok: false, msg: detail };
}
async function removeSubmitExtPackage(opts) {
    if (!submitExtSupported()) return { ok: true };
    const notify = (opts && typeof opts.notify === 'function') ? opts.notify : function () {};
    try {
        notify('正在移除 Win11 应用扩展…', 'ext-remove', 45);
        const script = "Get-AppxPackage -Name " + psSingleQuote(SUBMIT_EXT_PACKAGE_NAME) + " -ErrorAction SilentlyContinue | Remove-AppxPackage -ErrorAction SilentlyContinue; Write-Output 'EXT_REMOVED'";
        await runPsCmd(script, 30000);
        notify('Win11 应用扩展已移除', 'ext-removed', 92);
        const st = readSubmitExtState();
        delete st.registered;
        saveSubmitExtState(st);
        return { ok: true };
    } catch (e) { return { ok: true }; }
}
async function ensureSubmitAppExtension(opts) {
    try {
        opts = opts || {};
        if (!submitExtSupported()) return { ok: true, skipped: true };
        const notify = typeof opts.notify === 'function' ? opts.notify : function () {};
        const p = submitExtPaths();
        const dllPath = path.join(p.externalLocation, 'UploadContextMenu.dll');
        if (!fs.existsSync(p.msix)) return { ok: false, msg: '未找到应用扩展包：' + p.msix };
        if (!fs.existsSync(p.cer)) return { ok: false, msg: '未找到应用扩展证书：' + p.cer };
        if (!fs.existsSync(dllPath)) return { ok: false, msg: '未找到应用扩展 DLL：' + dllPath };
        let mtime = 0;
        try { mtime = Math.round(fs.statSync(p.msix).mtimeMs); } catch (e) {}
        const st = readSubmitExtState();
        // 已经注册过（路径/位置相同且 MSIX 未变）：不跑 PowerShell、不重装应用包，日常开关即时生效
        if (!opts.force && st.registered && st.registered.msix === p.msix && st.registered.location === p.externalLocation && (!st.registered.mtime || st.registered.mtime === mtime)) {
            if (!st.registered.mtime && mtime) { st.registered.mtime = mtime; saveSubmitExtState(st); }
            notify('Win11 应用扩展已注册，正在启用…', 'ext-skip', 60);
            return { ok: true, skipped: true };
        }
        notify('正在注册 Win11 应用扩展…', 'ext-add', 40);
        let add = await addSubmitExtPackage(p);
        if (!add.ok && /0x800B0109|根证书|受信任|信任的根|签名.*证书|certificate.*trust|trusted root/i.test(add.msg || '')) {
            if (opts.noElevate) return { ok: false, msg: '扩展证书尚未受信任，请在设置中重新打开开关并同意管理员授权' };
            notify('需要管理员权限导入扩展证书，请在弹出的「用户账户控制」窗口中点击「是」…', 'ext-cert-elevate', 55);
            const elev = await elevateImportSubmitExtCert(p.cer);
            if (!elev.ok) return elev;
            notify('证书已导入，正在注册 Win11 应用扩展…', 'ext-add-retry', 72);
            add = await addSubmitExtPackage(p);
        }
        if (!add.ok) return { ok: false, msg: add.msg };
        const s3 = readSubmitExtState();
        s3.registered = { msix: p.msix, location: p.externalLocation, mtime: mtime, at: Date.now() };
        s3.certTrusted = true;
        saveSubmitExtState(s3);
        console.log('[Main] Win11 应用扩展已注册:', p.msix, '->', p.externalLocation);
        notify('Win11 应用扩展注册完成', 'ext-done', 95);
        return { ok: true };
    } catch (e) { return { ok: false, msg: (e && e.message) || String(e) }; }
}
async function writeSubmitMenuRegistry() {
    const exe = process.execPath;
    const cmd = buildSubmitMenuCommand();
    const q = function (s) { return String(s).replace(/"/g, '\\"'); };
    const cmds = [
        'reg add "' + SUBMIT_MENU_REG_KEY + '" /ve /d "提交作业" /f',
        'reg add "' + SUBMIT_MENU_REG_KEY + '" /v "Icon" /d "' + q(exe) + '" /f',
        'reg add "' + SUBMIT_MENU_REG_KEY + '\\command" /ve /d "' + q(cmd) + '" /f'
    ];
    for (let i = 0; i < cmds.length; i++) {
        const r = await runRegCmd(cmds[i]);
        if (!r.ok) { console.warn('[Main] 右键菜单注册失败:', cmds[i], r.err); return { ok: false, msg: '写入注册表失败：' + String(r.err || '').slice(0, 200) }; }
    }
    console.log('[Main] 右键菜单「提交作业」已注册:', cmd);
    return { ok: true };
}
async function registerSubmitContextMenu(opts) {
    opts = opts || {};
    const send = function (msg, stage, percent) { if (opts.sender) sendSubmitMenuProgress(opts.sender, msg, stage, percent); };
    send('正在写入资源管理器右键菜单注册表…', 'registry', 8);
    const reg = await writeSubmitMenuRegistry();
    if (!reg.ok) { send('写入注册表失败', 'fail', 100); return reg; }
    send('资源管理器右键菜单注册表已写入', 'registry-done', 25);
    writeSubmitExtEnabledFlag(true);
    let ext = { ok: true, skipped: true };
    if (submitExtSupported()) {
        ext = await ensureSubmitAppExtension({ force: !!opts.force, noElevate: !!opts.startup, notify: function (msg, stage, percent) { send(msg, stage, percent); } });
        if (!ext.ok) {
            console.warn('[Main] Win11 应用扩展注册失败:', ext.msg);
            if (!opts.startup) {
                try { await runRegCmd('reg delete "' + SUBMIT_MENU_REG_KEY + '" /f'); } catch (e) {}
                writeSubmitExtEnabledFlag(false);
                saveSubmitMenuCfg(false);
                send('注册失败，已回滚右键菜单', 'fail', 100);
                return { ok: false, msg: '注册 Win11 应用扩展失败：' + (ext.msg || '未知错误') };
            }
        }
    }
    saveSubmitMenuCfg(true);
    send('右键菜单启用完成', 'done', 100);
    return { ok: true, extOk: !!ext.ok, extMsg: ext.ok ? '' : (ext.msg || '') };
}
async function unregisterSubmitContextMenu(opts) {
    opts = opts || {};
    const send = function (msg, stage, percent) { if (opts.sender) sendSubmitMenuProgress(opts.sender, msg, stage, percent); };
    send('正在关闭资源管理器右键菜单…', 'registry-remove', 8);
    const r = await runRegCmd('reg delete "' + SUBMIT_MENU_REG_KEY + '" /f');
    console.log('[Main] 右键菜单「提交作业」已关闭:', r.ok ? 'ok' : r.err);
    writeSubmitExtEnabledFlag(false);
    send('已隐藏「提交作业」右键菜单', 'hidden', 75);
    saveSubmitMenuCfg(false);
    send('右键菜单关闭完成', 'done', 100);
    return { ok: true };
}
ipcMain.handle('get-submit-context-menu', () => ({ ok: true, enabled: !!readSubmitMenuCfg().enabled }));
ipcMain.handle('set-submit-context-menu', async (event, enable) => {
    try {
        if (enable) return await registerSubmitContextMenu({ sender: event.sender });
        await unregisterSubmitContextMenu({ sender: event.sender });
        return { ok: true, enabled: false };
    } catch (e) { return { ok: false, msg: (e && e.message) || String(e) }; }
});

function findImageFileArgument(args) {
    if (!args) return null;
    const parts = [];
    const seen = new Set();
    for (const raw of args) {
        let arg = (raw || '').trim();
        if (arg.startsWith('"') && arg.endsWith('"')) arg = arg.slice(1, -1);
        if (!arg || seen.has(arg)) continue;
        seen.add(arg);
        if (arg.startsWith('--') || arg.startsWith('-')) continue;
        if (IMAGE_FILE_RE.test(arg) && fs.existsSync(arg)) {
            console.log('[Main] image found direct:', arg);
            return arg;
        }
        // 排除可执行文件自身，避免其路径参与后续组合
        if (/\.exe$/i.test(arg)) continue;
        parts.push(arg);
    }
    if (parts.length === 0) {
        console.log('[Main] image no valid arg part');
        return null;
    }
    if (parts.length === 1) {
        if (IMAGE_FILE_RE.test(parts[0])) {
            console.log('[Main] image found single:', parts[0]);
            return parts[0];
        }
        console.log('[Main] image parts not resolvable:', JSON.stringify(parts));
        return null;
    }
    // 中文路径可能被拆成多段，且目录名可能含空格被再次拆分，
    // 逐层生成“反斜杠/空格”两种段间分隔组合并校验文件存在
    let cur = [parts[0]];
    for (let i = 1; i < parts.length; i++) {
        const next = [];
        for (const c of cur) {
            next.push(c + '\\' + parts[i]);
            next.push(c + ' ' + parts[i]);
        }
        cur = next;
    }
    if (cur.length === 0) { cur = [parts.join('\\')]; }
    for (const c of cur) {
        const norm = path.normalize(c);
        if (IMAGE_FILE_RE.test(norm) && fs.existsSync(norm)) {
            console.log('[Main] image found combined:', norm);
            return norm;
        }
    }
    // 全部组合均不存在时，优先返回完整反斜杠候选供上层尝试，并保留诊断日志
    const defaultCand = path.normalize(parts.join('\\'));
    if (IMAGE_FILE_RE.test(defaultCand)) {
        console.log('[Main] image candidate combined but file missing:', defaultCand);
        return defaultCand;
    }
    console.log('[Main] image parts not resolvable:', JSON.stringify(parts));
    return null;
}

// 单实例锁（确保只有一个实例运行）
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
    app.quit();
} else {
    // 第二个实例启动时激活主窗口
    app.on('second-instance', (event, commandLine, workingDirectory) => {
        console.log('[Main] second-instance args:', JSON.stringify(commandLine));
        // 来自资源管理器右键「提交作业」：--submit <文件路径>
        const submitFileArg = findSubmitFileArgument(commandLine);
        if (submitFileArg) {
            console.log('[Main] second-instance submit file:', submitFileArg);
            if (mainWindow && !mainWindow.isDestroyed()) {
                if (mainWindow.isMinimized()) mainWindow.restore();
                if (!mainWindow.isVisible()) mainWindow.show();
                mainWindow.focus();
                mainWindow.webContents.send('submit-file', submitFileArg);
            }
            return;
        }
        // 检查是否通过私有协议 anghaoyu16:// 启动
        const protoUrl = commandLine.find(arg => arg.startsWith('anghaoyu16://'));
        if (protoUrl) {
            console.log('[Main] second-instance protocol URL:', protoUrl);
            if (mainWindow && !mainWindow.isDestroyed()) {
                if (mainWindow.isMinimized()) mainWindow.restore();
                if (!mainWindow.isVisible()) mainWindow.show();
                mainWindow.focus();
                mainWindow.webContents.send('protocol-url', protoUrl);
            }
            return;
        }
        // 检查命令行中是否有 http/https URL（来自设为默认浏览器后的外部调用）
        const externalUrl = commandLine.find(arg => /^https?:\/\//.test(arg));
        if (externalUrl) {
            console.log('[Main] second-instance external URL:', externalUrl);
            if (mainWindow && !mainWindow.isDestroyed()) {
                if (mainWindow.isMinimized()) mainWindow.restore();
                if (!mainWindow.isVisible()) mainWindow.show();
                mainWindow.focus();
                mainWindow.webContents.send('open-new-tab', externalUrl);
            }
            return;
        }
        // 检查命令行中是否有图片文件路径（来自文件关联"打开方式"）
        const imageFile = findImageFileArgument(commandLine);
        if (imageFile) {
            console.log('[Main] second-instance image file:', imageFile);
            if (mainWindow && !mainWindow.isDestroyed()) {
                if (mainWindow.isMinimized()) mainWindow.restore();
                if (!mainWindow.isVisible()) mainWindow.show();
                mainWindow.focus();
                if (VIDEO_FILE_RE.test(imageFile)) {
                    mainWindow.webContents.send('video-viewer-open', imageFile);
                } else {
                    mainWindow.webContents.send('file-viewer-open', imageFile);
                }
            }
            return;
        }
        // 如果第二个实例带有 --hidden 参数，不显示窗口
        if (commandLine.includes('--hidden')) {
            return;
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            if (!mainWindow.isVisible()) mainWindow.show();
            mainWindow.setAlwaysOnTop(true);
            mainWindow.setAlwaysOnTop(false);
            mainWindow.focus();
            mainWindow.setAlwaysOnTop(true);
        }
    });

    // 当前版本号
    const CURRENT_VERSION = '1.4.4';

    function getLocalVersion() {
        return CURRENT_VERSION;
    }
    function saveLocalVersion(version) {}

    function compareVersion(v1, v2) {
        const parts1 = v1.split('.').map(Number);
        const parts2 = v2.split('.').map(Number);
        for (let i = 0; i < Math.max(parts1.length, parts2.length); i++) {
            const n1 = parts1[i] || 0;
            const n2 = parts2[i] || 0;
            if (n1 !== n2) return n1 - n2;
        }
        return 0;
    }

    async function fetchRemoteVersion(apiBaseUrl) {
        const url = `${apiBaseUrl}/file/app/version.json`;
        return new Promise((resolve, reject) => {
            const protocol = url.startsWith('https') ? https : http;
            const req = protocol.get(url, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => {
                    try {
                        const json = JSON.parse(data);
                        resolve(json);
                    } catch (e) {
                        reject(e);
                    }
                });
            });
            req.on('error', reject);
            req.setTimeout(5000, () => {
                req.destroy();
                reject(new Error('timeout'));
            });
        });
    }

    async function downloadFile(url, destPath, onProgress) {
        return new Promise((resolve, reject) => {
            const file = fs.createWriteStream(destPath);
            const protocol = url.startsWith('https') ? https : http;
            currentDownloadReq = protocol.get(url, (response) => {
                if (response.statusCode !== 200) {
                    reject(new Error(`下载失败: ${response.statusCode}`));
                    return;
                }
                const totalSize = parseInt(response.headers['content-length'], 10);
                let downloadedSize = 0;
                response.on('data', (chunk) => {
                    downloadedSize += chunk.length;
                    if (totalSize && onProgress) {
                        const percent = (downloadedSize / totalSize) * 100;
                        onProgress(Math.round(percent));
                    }
                });
                response.pipe(file);
                file.on('finish', () => {
                    file.close();
                    resolve(destPath);
                });
            });
            currentDownloadReq.on('error', (err) => {
                fs.unlink(destPath, () => {});
                reject(err);
            });
            file.on('error', reject);
            currentDownloadReq.setTimeout(30000, () => {
                currentDownloadReq.destroy();
                reject(new Error('下载超时'));
            });
        });
    }

    function runInstaller(installerPath, silent, forceRun) {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.removeAllListeners('close');
            mainWindow.destroy();
            mainWindow = null;
        }
        try {
            const { spawn } = require('child_process');
            const args = [];
            if (silent) { args.push('/S', '--updated'); }
            if (forceRun) args.push('--force-run');
            const child = spawn(installerPath, args, {
                detached: true,
                stdio: 'ignore'
            });
            child.on('error', (err) => {
                console.error('[runInstaller] spawn error:', err.message);
            });
            child.unref();
        } catch (err) {
            console.error('[runInstaller] spawn failed:', err.message);
        }
        setTimeout(() => {
            app.exit(0);
        }, 1000);
    }

    function showProgressWindow() {
        if (progressWindow && !progressWindow.isDestroyed()) {
            progressWindow.close();
        }
        progressWindow = new BrowserWindow({
            width: 400,
            height: 220,
            frame: false,
            transparent: false,
            alwaysOnTop: false,
            roundedCorners: true,
            minimizable: true,
            webPreferences: {
                nodeIntegration: true,
                contextIsolation: false
            }
        });
        progressWindow.setBackgroundColor('#ffffff');
        const htmlContent = `<!DOCTYPE html>
        <html>
        <head><meta charset="UTF-8"><style>
            *{margin:0;padding:0;box-sizing:border-box}
            body{background:white;font-family:'Segoe UI',sans-serif;display:flex;justify-content:center;align-items:center;height:100vh;overflow:hidden;border-radius:12px}
            .container{text-align:center;width:85%;background:white;border-radius:12px;padding:20px}
            h3{color:#333;margin-bottom:10px}
            .progress-bar{width:100%;background-color:#e0e0e0;border-radius:20px;overflow:hidden;margin:20px 0}
            .progress-fill{width:0%;height:20px;background-color:#2a5298;border-radius:20px;transition:width 0.2s}
            #percent{font-size:14px;color:#333;margin-top:8px}
            .button-group{display:flex;justify-content:center;gap:15px;margin-top:20px}
            button{padding:6px 16px;border:none;border-radius:20px;cursor:pointer;font-size:13px}
            #cancel{background:#dc2626;color:white}
            #background{background:#4b5563;color:white}
        </style></head>
        <body>
            <div class="container"><h3>正在下载更新</h3><div class="progress-bar"><div id="progress-fill" class="progress-fill"></div></div><div id="percent">0%</div><div class="button-group"><button id="cancel">取消下载</button><button id="background">后台下载</button></div></div>
            <script>
                const { ipcRenderer } = require('electron');
                document.getElementById('cancel').onclick = () => ipcRenderer.send('cancel-download');
                document.getElementById('background').onclick = () => ipcRenderer.send('background-download');
                ipcRenderer.on('update-progress', (e, percent) => {
                    document.getElementById('progress-fill').style.width = percent + '%';
                    document.getElementById('percent').innerText = percent + '%';
                });
            <\/script>
        </body>
        </html>`;
        progressWindow.loadURL(`data:text/html,${encodeURIComponent(htmlContent)}`);
        progressWindow.show();
        return progressWindow;
    }

    // 获取所有有可见窗口的进程（正在运行的应用程序）
    function getRunningApps() {
        return new Promise((resolve) => {
            exec('powershell -NoProfile -Command "Get-Process | Where-Object {$_.MainWindowTitle} | Select-Object -ExpandProperty Name"', { encoding: 'utf8' }, (error, stdout, stderr) => {
                if (error) {
                    console.error('扫描进程失败:', error);
                    resolve([]);
                    return;
                }
                const lines = stdout.trim().split('\n');
                const blacklist = [
                    'explorer', 'ApplicationFrameHost', 'SearchApp', 'SystemSettings',
                    'ShellExperienceHost', 'StartMenuExperienceHost', 'TextInputHost',
                    'sihost', 'taskhostw', 'RuntimeBroker', 'svchost', 'dwm', 'csrss',
                    'wininit', 'services', 'lsass', 'winlogon', 'spoolsv', 'WmiPrvSE',
                    'conhost', 'cmd', 'powershell'
                ];
                const apps = [];
                for (let name of lines) {
                    name = name.trim();
                    if (name && !blacklist.includes(name.toLowerCase())) {
                        if (!apps.includes(name)) apps.push(name);
                    }
                }
                resolve(apps);
            });
        });
    }

    function startProcessScanning() {
        if (scanInterval) clearInterval(scanInterval);
        scanInterval = setInterval(async () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                const apps = await getRunningApps();
                if (apps.length > 0) {
                    mainWindow.webContents.send('game-detected', apps);
                }
            }
        }, 10000);
    }

    // 检查更新（silent 参数控制是否弹出“已是最新版”）
    async function checkForUpdates(apiBaseUrl, silent = false) {
        if (!apiBaseUrl) {
            console.log('未提供 API 地址，无法检查更新');
            if (!silent) dialog.showErrorBox('检查更新失败', '未配置后端地址');
            return;
        }
        try {
            const remoteInfo = await fetchRemoteVersion(apiBaseUrl);
            const localVer = getLocalVersion();
            if (compareVersion(remoteInfo.version, localVer) > 0) {
                const result = await dialog.showMessageBox(mainWindow, {
                    type: 'info',
                    buttons: ['立即更新', '稍后'],
                    title: '发现新版本',
                    message: `检测到新版本，是否下载并安装？\n\n当前版本: v${localVer}\n最新版本: v${remoteInfo.version}\n\n${remoteInfo.release_notes || ''}`,
                    defaultId: 0,
                    cancelId: 1
                });
                if (result.response === 0) {
                    const downloadUrl = remoteInfo.download_url;
                    const fullUrl = downloadUrl.startsWith('http') ? downloadUrl : `${apiBaseUrl}${downloadUrl}`;
                    const tempDir = app.getPath('temp');
                    const installerPath = path.join(tempDir, `update-${remoteInfo.version}.exe`);

                    let cancelled = false;
                    let backgroundMode = false;
                    const progressWin = showProgressWindow();

                    const cancelHandler = () => {
                        cancelled = true;
                        if (currentDownloadReq) currentDownloadReq.destroy();
                        if (progressWin && !progressWin.isDestroyed()) progressWin.close();
                    };
                    const backgroundHandler = () => {
                        backgroundMode = true;
                        if (progressWin && !progressWin.isDestroyed()) progressWin.minimize();
                    };
                    ipcMain.once('cancel-download', cancelHandler);
                    ipcMain.once('background-download', backgroundHandler);

                    try {
                        await downloadFile(fullUrl, installerPath, (percent) => {
                            if (progressWin && !progressWin.isDestroyed()) {
                                progressWin.webContents.send('update-progress', percent);
                            }
                        });
                        if (cancelled) return;
                        if (backgroundMode && progressWin && !progressWin.isDestroyed()) {
                            progressWin.show();
                            const installResult = await dialog.showMessageBox(progressWin, {
                                type: 'info',
                                message: '下载完成，是否立即安装？',
                                buttons: ['安装', '稍后']
                            });
                            if (installResult.response === 0) {
                                saveLocalVersion(remoteInfo.version);
                                runInstaller(installerPath, false);
                            } else {
                                progressWin.close();
                            }
                        } else {
                            if (progressWin && !progressWin.isDestroyed()) progressWin.close();
                            saveLocalVersion(remoteInfo.version);
                            runInstaller(installerPath, true);
                        }
                    } catch (err) {
                        if (progressWin && !progressWin.isDestroyed()) progressWin.close();
                        dialog.showErrorBox('下载失败', err.message);
                    } finally {
                        ipcMain.removeListener('cancel-download', cancelHandler);
                        ipcMain.removeListener('background-download', backgroundHandler);
                    }
                }
            } else {
                if (!silent) {
                    dialog.showMessageBox(mainWindow, {
                        type: 'info',
                        message: `当前已是最新版本 v${localVer}`,
                        buttons: ['确定']
                    });
                } else {
                    console.log('当前已是最新版本（静默）');
                }
            }
        } catch (err) {
            console.error('检查更新失败', err);
            if (!silent) {
                dialog.showErrorBox('检查更新失败', err.message);
            }
        }
    }

    // 普通文件下载（素材库）
    ipcMain.handle('download-file', async (event, { url, fileName, token }) => {
        const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
            title: '保存文件',
            defaultPath: path.join(app.getPath('desktop'), fileName || 'download'),
            buttonLabel: '保存'
        });
        if (canceled || !filePath) return { canceled: true };

        let finalPath = filePath;
        let counter = 1;
        while (fs.existsSync(finalPath)) {
            const ext = path.extname(filePath);
            const base = filePath.slice(0, -ext.length);
            finalPath = `${base} (${counter})${ext}`;
            counter++;
        }

        try {
            const abortController = new AbortController();
            currentDownloadAbort = abortController;
            const headers = {};
            if (token) headers['Authorization'] = 'Bearer ' + token;
            headers['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
            const response = await fetch(url, { headers, signal: abortController.signal });
            if (!response.ok) {
                const httpErr = new Error(`HTTP ${response.status}`);
                httpErr.httpStatus = response.status;
                throw httpErr;
            }
            const total = parseInt(response.headers.get('content-length'), 10);
            let received = 0;
            const fileStream = fs.createWriteStream(finalPath);
            const reader = response.body.getReader();
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                received += value.length;
                fileStream.write(value);
                if (total) {
                    const percent = Math.round((received / total) * 100);
                    if (mainWindow && !mainWindow.isDestroyed()) {
                        mainWindow.webContents.send('file-download-progress', percent, fileName);
                    }
                }
            }
            fileStream.end();
            await new Promise((resolve) => fileStream.on('finish', resolve));
            mainWindow.webContents.send('download-complete', finalPath);
            return { success: true, filePath: finalPath };
        } catch (err) {
            currentDownloadAbort = null;
            if (err.name === 'AbortError') {
                mainWindow.webContents.send('download-canceled', fileName);
                return { canceled: true };
            }
            mainWindow.webContents.send('download-error', err.message);
            return { error: err.message, status: err.httpStatus || 0 };
        }
    });

    ipcMain.on('cancel-download', () => {
        if (currentDownloadReq) {
            currentDownloadReq.destroy();
            currentDownloadReq = null;
        }
        if (currentDownloadAbort) {
            currentDownloadAbort.abort();
            currentDownloadAbort = null;
        }
    });

    let trayPanelHideAt = 0;
    function hideTrayPanel() {
        try {
            if (trayPanelWindow && !trayPanelWindow.isDestroyed() && trayPanelWindow.isVisible()) trayPanelWindow.hide();
        } catch (e) {}
        trayPanelHideAt = Date.now();
    }
    function showTrayPanel() {
        try {
            if (trayPanelWindow && !trayPanelWindow.isDestroyed() && trayPanelWindow.isVisible()) {
                hideTrayPanel();
                return;
            }
            // 点击托盘图标时窗口先因失焦隐藏，紧接着的 click 事件会再次触发；忽略这次误触发
            if (Date.now() - trayPanelHideAt < 250) return;
            if (!trayPanelWindow || trayPanelWindow.isDestroyed()) {
                trayPanelWindow = new BrowserWindow({
                    width: 300, height: 432, show: false, frame: false, resizable: false, movable: false,
                    skipTaskbar: true, alwaysOnTop: true, transparent: true, hasShadow: false, roundedCorners: false,
                    fullscreenable: false, minimizable: false, maximizable: false, backgroundColor: '#00000000',
                    webPreferences: { preload: path.join(__dirname, 'tray-panel-preload.js'), contextIsolation: true, nodeIntegration: false }
                });
                trayPanelWindow.setSkipTaskbar(true);
                try { trayPanelWindow.setAlwaysOnTop(true, 'pop-up-menu'); } catch (e) {}
                trayPanelWindow.loadFile(path.join(__dirname, 'tray-panel.html'));
                trayPanelWindow.on('blur', () => { hideTrayPanel(); });
                trayPanelWindow.on('closed', () => { trayPanelWindow = null; });
            }
            const winW = 300, winH = 432;
            let bx = 0, by = 0, bw = 0, bh = 0;
            try { const b = tray.getBounds(); bx = b.x; by = b.y; bw = b.width; bh = b.height; } catch (e) {}
            let wa = { x: 0, y: 0, width: 1280, height: 800 };
            try {
                const disp = screen.getDisplayNearestPoint({ x: Math.round(bx + bw / 2), y: Math.round(by + bh / 2) });
                if (disp && disp.workArea) wa = disp.workArea;
            } catch (e) {}
            let x = Math.round(bx + bw / 2 - winW / 2);
            let y = Math.round(by - winH - 6);
            if (y < wa.y + 4) y = Math.round(by + bh + 6);
            if (x < wa.x + 4) x = wa.x + 4;
            if (x + winW > wa.x + wa.width - 4) x = wa.x + wa.width - winW - 4;
            if (y + winH > wa.y + wa.height - 4) y = wa.y + wa.height - winH - 4;
            trayPanelWindow.setBounds({ x: x, y: y, width: winW, height: winH });
            trayPanelWindow.show();
            trayPanelWindow.focus();
            try { trayPanelWindow.webContents.send('tray-panel-show'); } catch (e) {}
        } catch (e) { console.error('[tray-panel] 弹出失败:', e && e.message); }
    }
    if (!global.__trayPanelIpc) {
        global.__trayPanelIpc = true;
        ipcMain.on('tray-panel-hide', () => { hideTrayPanel(); });
        ipcMain.on('tray-panel-height', (event, h) => {
            try {
                if (!trayPanelWindow || trayPanelWindow.isDestroyed()) return;
                let nh = Math.max(360, Math.min(680, Math.round(Number(h) || 432)));
                const b = trayPanelWindow.getBounds();
                const bottom = b.y + b.height;
                trayPanelWindow.setBounds({ x: b.x, y: bottom - nh, width: b.width, height: nh });
            } catch (e) {}
        });
        ipcMain.on('tray-panel-open-main', () => {
            try { if (mainWindow && !mainWindow.isDestroyed()) { mainWindow.show(); mainWindow.focus(); } } catch (e) {}
            hideTrayPanel();
        });
        ipcMain.on('tray-panel-quit', () => { isQuitting = true; try { app.quit(); } catch (e) {} });
        ipcMain.handle('tray-panel-state', () => ({
            version: app.getVersion(),
            alwaysOnTop: !!(mainWindow && !mainWindow.isDestroyed() && mainWindow.isAlwaysOnTop()),
            clickThrough: !!clickThroughEnabled,
            darkMode: !!darkMode
        }));
        ipcMain.handle('tray-panel-set-always-on-top', (event, flag) => {
            const on = !!flag;
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.setAlwaysOnTop(on);
                try { mainWindow.webContents.send('pin-state-changed', on); } catch (e) {}
            }
            return on;
        });
        ipcMain.handle('tray-panel-set-click-through', (event, flag) => {
            clickThroughEnabled = !!flag;
            saveClickThroughConfig(clickThroughEnabled);
            if (mainWindow && !mainWindow.isDestroyed()) {
                if (clickThroughEnabled) mainWindow.setIgnoreMouseEvents(true, { forward: true });
                else mainWindow.setIgnoreMouseEvents(false);
                try { mainWindow.webContents.send('clickthrough-state-changed', clickThroughEnabled); } catch (e) {}
            }
            if (devPanelWindow && !devPanelWindow.isDestroyed()) {
                try { devPanelWindow.webContents.send('clickthrough-state-changed', clickThroughEnabled); } catch (e) {}
            }
            return clickThroughEnabled;
        });
        ipcMain.handle('tray-panel-set-dark-mode', (event, flag) => {
            darkMode = !!flag;
            if (mainWindow && !mainWindow.isDestroyed()) {
                try { mainWindow.webContents.send('dark-mode-changed', darkMode); } catch (e) {}
            }
            if (devPanelWindow && !devPanelWindow.isDestroyed()) {
                try { devPanelWindow.webContents.send('dark-mode-changed', darkMode); } catch (e) {}
            }
            return darkMode;
        });
    }

    function createTray() {
        if (tray) return;
        let trayIcon = null;
        const iconPath = path.join(__dirname, 'icon.ico');
        if (fs.existsSync(iconPath)) {
            trayIcon = iconPath;
        } else {
            const size = 32;
            const canvas = Buffer.alloc(size * size * 4);
            const cx = size / 2, cy = size / 2, r = size / 2 - 2;
            for (let y = 0; y < size; y++) {
                for (let x = 0; x < size; x++) {
                    const i = (y * size + x) * 4;
                    const dx = x - cx, dy = y - cy;
                    if (dx * dx + dy * dy <= r * r) {
                        canvas[i] = 152; canvas[i + 1] = 82; canvas[i + 2] = 42; canvas[i + 3] = 255;
                    } else {
                        canvas[i + 3] = 0;
                    }
                }
            }
            trayIcon = nativeImage.createFromBuffer(canvas, { width: size, height: size });
        }
        tray = new Tray(trayIcon);
        tray.setToolTip('作业上传系统');
        updateTrayMenu();
        tray.on('click', () => { showTrayPanel(); });
        tray.on('right-click', () => { showTrayPanel(); });
    }

    function updateTrayMenu() {
        if (!tray) return;
        const items = [
            { label: '显示主窗口', click: () => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show(); } }
        ];
        if (isDeveloper) {
            if (clickThroughEnabled) {
                items.push({ label: '关闭穿透点击窗口', click: () => { clickThroughEnabled = false; saveClickThroughConfig(false); if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setIgnoreMouseEvents(false); if (devPanelWindow && !devPanelWindow.isDestroyed()) devPanelWindow.webContents.send('clickthrough-state-changed', false); updateTrayMenu(); } });
            } else {
                items.push({ label: '启用穿透点击窗口', click: () => { clickThroughEnabled = true; saveClickThroughConfig(true); if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setIgnoreMouseEvents(true, { forward: true }); if (devPanelWindow && !devPanelWindow.isDestroyed()) devPanelWindow.webContents.send('clickthrough-state-changed', true); updateTrayMenu(); } });
            }
            const devOpen = !!(devPanelWindow && !devPanelWindow.isDestroyed());
            if (devOpen) {
                items.push({ label: '关闭开发者控制面板', click: () => { toggleDevPanel(); } });
            } else {
                items.push({ label: '打开开发者控制面板', click: () => { createDevPanel(); updateTrayMenu(); } });
            }
        }
        items.push({ type: 'separator' });
        items.push({
            label: chaoxingSkinEnabled ? '禁用模仿学习通窗口样式' : '启用模仿学习通窗口样式',
            click: () => {
                chaoxingSkinEnabled = !chaoxingSkinEnabled;
                saveChaoxingSkinConfig(chaoxingSkinEnabled);
                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.loadFile('index.html');
                }
                updateTrayMenu();
            }
        });
        items.push({ type: 'separator' });
        items.push({ label: '退出', click: () => { isQuitting = true; app.quit(); } });
        // 托盘已改为自定义卡片（tray-panel.html），不再设置原生右键菜单
    }

    let devPanelWindow = null;
    let devPanelPollInterval = null;

    function startDevPanelPolling() {
        if (devPanelPollInterval) return;
        devPanelPollInterval = setInterval(() => {
            if (!devPanelWindow || devPanelWindow.isDestroyed()) {
                clearInterval(devPanelPollInterval);
                devPanelPollInterval = null;
                return;
            }
            const point = screen.getCursorScreenPoint();
            const bounds = devPanelWindow.getBounds();
            const relX = point.x - bounds.x;
            const relY = point.y - bounds.y;
            const inWindow = relX >= 0 && relX < bounds.width && relY >= 0 && relY < bounds.height;
            if (!inWindow) {
                devPanelWindow.setIgnoreMouseEvents(true, { forward: true });
                return;
            }
            const inInteractive = relY < 32 || (relY >= 40 && relY <= 220);
            devPanelWindow.setIgnoreMouseEvents(!inInteractive, inInteractive ? undefined : { forward: true });
        }, 1000);
    }

    function createDevPanel() {
        if (devPanelWindow && !devPanelWindow.isDestroyed()) {
            devPanelWindow.show();
            devPanelWindow.focus();
            return;
        }
        devPanelWindow = new BrowserWindow({
            width: 280, height: 340,
            frame: false,
            resizable: false,
            alwaysOnTop: true,
            skipTaskbar: true,
            transparent: true,
            roundedCorners: false,
            backgroundMaterial: 'none',
            webPreferences: {
                preload: path.join(__dirname, 'preload.js'),
                nodeIntegration: false,
                contextIsolation: true,
                sandbox: false
            },
            icon: path.join(__dirname, 'icon.ico')
        });
        devPanelWindow.loadFile('dev-panel.html');
        devPanelWindow.setIgnoreMouseEvents(true, { forward: true });
        startDevPanelPolling();
        devPanelWindow.on('closed', () => {
            if (devPanelPollInterval) { clearInterval(devPanelPollInterval); devPanelPollInterval = null; }
            devPanelWindow = null;
            updateTrayMenu();
        });
    }

    function toggleDevPanel() {
        if (devPanelWindow && !devPanelWindow.isDestroyed()) {
            devPanelWindow.close();
            devPanelWindow = null;
        } else {
            createDevPanel();
        }
        updateTrayMenu();
    }

    function createWindow() {
        const shouldShow = !process.argv.includes('--hidden');
        if (mainWindow && !mainWindow.isDestroyed()) return;
        let fullscreenStart = false;
        try {
            const fullscreenPath = path.join(app.getPath('userData'), 'fullscreen-start.json');
            if (fs.existsSync(fullscreenPath)) {
                fullscreenStart = JSON.parse(fs.readFileSync(fullscreenPath, 'utf-8')).enabled === true;
            }
        } catch (e) {}
        let maximizeStart = false;
        try {
            const maximizePath = path.join(app.getPath('userData'), 'maximize-start.json');
            if (fs.existsSync(maximizePath)) {
                maximizeStart = JSON.parse(fs.readFileSync(maximizePath, 'utf-8')).enabled === true;
            }
        } catch (e) {}
        if (fullscreenStart) maximizeStart = false;
        const wantMaximizeStart = shouldShow && maximizeStart && !fullscreenStart;
        const effTransparent = windowTransparent || demoTransparentOverride || window3dEnabled;
        mainWindow = new BrowserWindow({
            frame: false, 
            width: 1200,
            height: 700,
            minWidth: 900,
            minHeight: 620,
            show: false,
            fullscreen: shouldShow && fullscreenStart,
            transparent: effTransparent,
            roundedCorners: !effTransparent,
            backgroundMaterial: effTransparent ? 'none' : (acrylicEnabled ? 'acrylic' : 'none'),
            ...(effTransparent ? { backgroundColor: '#00000000' } : {}),
            webPreferences: {
                preload: path.join(__dirname, 'preload.js'),
                nodeIntegration: false,
                contextIsolation: true,
                sandbox: false,
                webSecurity: false,
                webviewTag: true
            },
            icon: path.join(__dirname, 'icon.ico')
        });
        const _relaunch = demoRelaunchOpts;
        demoRelaunchOpts = null;
        if (_relaunch && _relaunch.query) mainWindow.loadFile('index.html', { query: _relaunch.query });
        else mainWindow.loadFile('index.html');
        mainWindow.once('ready-to-show', () => {
            if (shouldShow) {
                if (wantMaximizeStart) { mainWindow.maximize(); mainWindow.show(); }
                else mainWindow.show();
            }
        });
        setTimeout(() => {
            if (shouldShow && mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
                if (wantMaximizeStart) mainWindow.maximize();
                mainWindow.show();
            }
        }, 100);
        mainWindow.setOpacity(windowOpacity);
        if (clickThroughEnabled) {
            mainWindow.setIgnoreMouseEvents(true, { forward: true });
        }
        mainWindow.webContents.setWindowOpenHandler(({ url, disposition }) => {
            console.log('[Main] setWindowOpenHandler caught:', url, 'disposition:', disposition);
            if (url && url !== 'about:blank' && url !== 'about:blank#blocked') {
                if (url.indexOf('http://') === 0 || url.indexOf('https://') === 0) {
                    mainWindow.webContents.send('open-new-tab', url);
                } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) {
                    if (!notifyBlockedProtocol(mainWindow, url)) {
                        console.log('[Main] external protocol, shell.openExternal:', url);
                        shell.openExternal(url);
                    }
                }
            }
            return { action: 'deny' };
        });
        // mainWindow.webContents.openDevTools();
        mainWindow.on('maximize', () => {
            mainWindow.webContents.send('window-state-changed', true);
        });
        mainWindow.on('unmaximize', () => {
            mainWindow.webContents.send('window-state-changed', false);
        });
        mainWindow.webContents.on('before-input-event', (e, input) => {
            if (input.type !== 'keyDown') return;
            const notifyPage = (key) => mainWindow.webContents.send('window-key-shortcut', {
                key: (typeof key === 'string' && key) ? key : input.key,
                code: input.code, control: !!input.control, shift: !!input.shift, alt: !!input.alt, meta: !!input.meta
            });
            if (input.key === 'Escape' && !input.control && !input.alt && !input.meta && escHideEnabled) {
                notifyPage('Escape');
                mainWindow.hide();
            }
            if (input.key === 'F9' && !input.control && !input.alt && !input.meta && !input.shift) {
                notifyPage('F9');
                mainWindow.webContents.send('xxt-tab-shortcut-triggered');
            }
            if (input.key === 'F3' && !input.control && !input.alt && !input.meta && !input.shift) {
                notifyPage('F3');
                mainWindow.webContents.send('mmd-mini-toggle-triggered');
            }
            if (input.key === 'F1' && !input.control && !input.alt && !input.meta && !input.shift) {
                notifyPage('F1');
                mainWindow.webContents.send('chaoxing-skin-shortcut-triggered');
            }
            if (input.key === 'F10' && !input.control && !input.alt && !input.meta && !input.shift) {
                notifyPage('F10');
                mainWindow.webContents.send('browser-hide-shortcut-triggered');
            }
            if (input.key === 'F11' && !input.control && !input.alt && !input.meta && !input.shift) {
                notifyPage('F11');
                mainWindow.setFullScreen(!mainWindow.isFullScreen());
                mainWindow.webContents.send('fullscreen-changed', mainWindow.isFullScreen());
            }
            // 窗口级缩放快捷键：Ctrl + 放大 / Ctrl - 缩小（同步"个性化>无障碍>页面缩放"）
            if (input.control && !input.alt && !input.meta) {
                const isZoomIn = input.code === 'Equal' || input.code === 'NumpadAdd';
                const isZoomOut = input.code === 'Minus' || input.code === 'NumpadSubtract';
                if (isZoomIn || isZoomOut) {
                    e.preventDefault();
                    currentZoomPercent = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, currentZoomPercent + (isZoomIn ? ZOOM_STEP : -ZOOM_STEP)));
                    mainWindow.webContents.setZoomFactor(currentZoomPercent / 100);
                    mainWindow.webContents.send('zoom-factor-updated', currentZoomPercent);
                }
            }
            if (input.control && input.shift && input.key === 'I') {
                if (!isDeveloper) {
                    e.preventDefault();
                    return;
                }
                mainWindow.webContents.toggleDevTools();
            }
            if (input.control && input.shift && input.key === 'J') {
                if (!isDeveloper) {
                    e.preventDefault();
                    return;
                }
                mainWindow.webContents.toggleDevTools();
            }
            if (input.key === 'F12') {
                if (!isDeveloper) {
                    e.preventDefault();
                    return;
                }
                mainWindow.webContents.toggleDevTools();
            }
        });
        mainWindow.on('close', (event) => {
            if (!isQuitting) {
                console.log('[close] updateInstallerPath:', updateInstallerPath, 'exists:', updateInstallerPath && fs.existsSync(updateInstallerPath));
                if (updateInstallerPath && fs.existsSync(updateInstallerPath)) {
                    runInstaller(updateInstallerPath, true);
                    return;
                }
                event.preventDefault();
                mainWindow.hide();
            }
        });
        mainWindow.on('minimize', () => {
            mainWindow.webContents.send('window-hiding');
        });
        mainWindow.on('hide', () => {
            mainWindow.webContents.send('window-hiding');
        });
        mainWindow.on('closed', () => {
            mainWindow = null;
        });
        mainWindow.webContents.on('context-menu', (e, props) => {
            e.preventDefault();
        });
        mainWindow.webContents.on('did-finish-load', () => {
            const bgInfo = loadBackgroundMetadata();
            if (bgInfo && bgInfo.url) {
                mainWindow.webContents.send('load-saved-background', bgInfo);
            }
        });
    }

ipcMain.handle('window-is-maximized', () => {
    return mainWindow && !mainWindow.isDestroyed() && mainWindow.isMaximized();
});

ipcMain.handle('win-bounds-get', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
        const b = mainWindow.getBounds();
        return { x: b.x, y: b.y, width: b.width, height: b.height };
    }
    return null;
});
// 音乐播放器捕获/控制：在页面主世界挂一个幂等 hook，记录全部媒体实例（含未挂载 DOM 的 new Audio()）与站点注册的 mediaSession 动作
const CHMUSIC_HOOK_JS = "(function(){try{if(window.__chMusicHook)return 1;var H={reg:[],handlers:{},last:null};window.__chMusicHook=H;function add(el){try{if(!el||el.__chReg)return;if(typeof HTMLMediaElement==='undefined'||!(el instanceof HTMLMediaElement))return;el.__chReg=1;H.reg.push(el);}catch(e){}}H.add=add;try{var P=HTMLMediaElement.prototype,_play=P.play,_pause=P.pause;P.play=function(){try{add(this);H.last=this;}catch(e){}return _play.apply(this,arguments);};P.pause=function(){try{add(this);H.last=this;}catch(e){}return _pause.apply(this,arguments);};}catch(e){}try{var _ce=document.createElement;document.createElement=function(tag){var el=_ce.apply(this,arguments);try{if(typeof tag==='string'&&(tag.toLowerCase()==='audio'||tag.toLowerCase()==='video'))add(el);}catch(e){}return el;};}catch(e){}try{var _A=window.Audio;if(_A){var NA=function(src){var el=arguments.length?new _A(src):new _A();add(el);return el;};NA.prototype=_A.prototype;window.Audio=NA;}}catch(e){}try{var ms=navigator.mediaSession;if(ms&&ms.setActionHandler){var _sah=ms.setActionHandler.bind(ms);ms.setActionHandler=function(a,h){try{if(typeof h==='function')H.handlers[a]=h;else delete H.handlers[a];}catch(e){}try{return _sah(a,h);}catch(e){}};}}catch(e){}try{var evs=['play','playing','pause','ended'];for(var i=0;i<evs.length;i++){(function(ev){document.addEventListener(ev,function(e){var t=e.target;if(t&&(t.tagName==='AUDIO'||t.tagName==='VIDEO')){add(t);if(ev==='play'||ev==='playing')H.last=t;}},true);})(evs[i]);}}catch(e){}try{var d=document.querySelectorAll('audio,video');for(var j=0;j<d.length;j++)add(d[j]);}catch(e){}return 1;}catch(e){return 0;}})()";
const CHMUSIC_GRAB_JS = CHMUSIC_HOOK_JS + ";(function(){var H=window.__chMusicHook||{reg:[]};var ms=null;try{ms=navigator.mediaSession;}catch(e){}var META=null;try{META=ms&&ms.metadata?ms.metadata:null;}catch(e){}var mdArt='';try{if(META&&META.artwork&&META.artwork.length){var bsz=-1;for(var ai=0;ai<META.artwork.length;ai++){var aw=META.artwork[ai];if(!aw||!aw.src)continue;var asz=0;try{var sm=String(aw.sizes||'').match(/(\d+)x(\d+)/);if(sm)asz=parseInt(sm[1],10)*parseInt(sm[2],10);}catch(e){}if(asz>=bsz){mdArt=aw.src;bsz=asz;}}}}catch(e){}var els=[];try{var d=document.querySelectorAll('audio,video');for(var i=0;i<d.length;i++)els.push(d[i]);}catch(e){}try{for(var j=0;j<(H.reg||[]).length;j++){var re=H.reg[j];if(re&&els.indexOf(re)<0)els.push(re);}}catch(e){}var out=[];for(var k=0;k<els.length;k++){var el=els[k];if(!el||el.ended)continue;if(!el.src&&!el.currentSrc)continue;if(el.readyState<1)continue;var dur=el.duration;if(!(dur>0)||!isFinite(dur))dur=0;var cur=el.currentTime||0;var cv='';try{cv=el.getAttribute?el.getAttribute('poster')||'':'';}catch(e){}if(!cv)cv=mdArt;if(!cv){try{var og=document.querySelector('meta[property=\"og:image\"]');if(og&&og.content)cv=og.content;}catch(e){}}if(!cv){try{var im=document.querySelectorAll('img');for(var m=0;m<im.length;m++){if(im[m]&&im[m].naturalWidth>80){cv=im[m].src||'';break;}}}catch(e){}}out.push({title:((META&&META.title)||document.title||'').slice(0,80),dur:dur,cur:cur,paused:!!el.paused,cover:cv});}if(!out.length){try{var ms=navigator.mediaSession,md=ms&&ms.metadata;if(md||(ms&&(ms.playbackState==='playing'||ms.playbackState==='paused'))){var art='';if(md&&md.artwork&&md.artwork.length){for(var a=0;a<md.artwork.length;a++){var s=md.artwork[a]&&md.artwork[a].src;if(s){art=s;break;}}}out.push({title:((md&&md.title)||document.title||'').slice(0,80),artist:(md&&md.artist)||'',dur:0,cur:0,paused:!!(ms&&ms.playbackState==='paused'),cover:art,meta:true});}}catch(e){}}return out;})()";
const CHMUSIC_CTRL_FN = "function(a,v){var H=window.__chMusicHook||{reg:[],handlers:{}};var hp=H.handlers||{};var ms=null;try{ms=navigator.mediaSession;}catch(e){}var els=[];try{var d=document.querySelectorAll('audio,video');for(var i=0;i<d.length;i++)els.push(d[i]);}catch(e){}try{for(var j=0;j<(H.reg||[]).length;j++){var re=H.reg[j];if(re&&els.indexOf(re)<0)els.push(re);}}catch(e){}var playing=null,playingAny=null,first=null;for(var k=0;k<els.length;k++){var e=els[k];if(!e||e.ended)continue;if(!e.src&&!e.currentSrc)continue;if(!first)first=e;if(!e.paused){if(!playingAny)playingAny=e;if(!e.muted){playing=e;break;}}}var t=playing||playingAny||(H.last&&!H.last.ended&&(H.last.src||H.last.currentSrc)?H.last:first);if(a==='prev'||a==='next'){var ha=a==='prev'?'previoustrack':'nexttrack';var fn=hp[ha];if(typeof fn==='function'){try{fn.call(ms,{action:ha});return true;}catch(e){}}if(!t)return false;try{if(a==='next'){if(t.duration>0&&isFinite(t.duration)){t.currentTime=Math.max(0,t.duration-0.3);return true;}return false;}if(t.currentTime>0){t.currentTime=0;return true;}}catch(e){}return false;}if(a==='seek'){if(v==null)return false;if(t&&t.duration>0&&isFinite(t.duration)){try{t.currentTime=Math.max(0,Math.min(v,t.duration));return true;}catch(e){}}var fs=hp.seekto;if(typeof fs==='function'){try{fs.call(ms,{action:'seekto',seekTime:Number(v)});return true;}catch(e){}}return false;}if(t&&(a==='toggle'||a==='play'||a==='pause')){try{if(a==='pause'){t.pause();return true;}if(a==='play'||(a==='toggle'&&t.paused)){var p=t.play();if(p&&p.catch)p.catch(function(){});return true;}t.pause();return true;}catch(e){}}var hn=hp[a==='pause'?'pause':'play'];if(typeof hn==='function'){try{hn.call(ms,{action:a==='pause'?'pause':'play'});return true;}catch(e){}}try{if(ms){if(a==='play')ms.playbackState='playing';else if(a==='pause')ms.playbackState='paused';}}catch(e){}return false;}";
ipcMain.handle('chmusic-control', async (event, wcId, act, val) => {
    try {
        const wc = webContents.fromId(wcId);
        if (!wc || wc.isDestroyed()) return false;
        let frames = [];
        try {
            const mf = wc.mainFrame;
            if (mf && mf.framesInSubtree) { frames = mf.framesInSubtree.slice(); }
            else if (mf) { frames = [mf]; }
        } catch (e) {}
        const js = CHMUSIC_HOOK_JS + ';(' + CHMUSIC_CTRL_FN + ')(' + JSON.stringify(act) + ',' + (val == null ? 'null' : JSON.stringify(val)) + ')';
        let hit = false;
        for (let i = 0; i < frames.length; i++) {
            try {
                const r = await frames[i].executeJavaScript(js, true);
                if (r) hit = true;
            } catch (e) {}
        }
        return hit;
    } catch (e) { return false; }
});

ipcMain.handle('chmusic-probe', async (event, wcId) => {
    try {
        const wc = webContents.fromId(wcId);
        if (!wc || wc.isDestroyed()) return { list: [], frames: [] };
        let frames = [];
        try {
            const mf = wc.mainFrame;
            if (mf && mf.framesInSubtree) { frames = mf.framesInSubtree.slice(); }
            else if (mf) { frames = [mf]; }
        } catch (e) {}
        const out = [];
        const seen = {};
        const fids = [];
        for (let i = 0; i < frames.length; i++) {
            let one = [];
            try {
                one = await frames[i].executeJavaScript(CHMUSIC_GRAB_JS, true);
            } catch (e) {}
            try { fids.push(String(frames[i].url || '')); } catch (e) { fids.push(''); }
            if (one && one.length) {
                for (let k = 0; k < one.length; k++) {
                    const it = one[k];
                    const key = (it.title || '') + '|' + (it.dur || 0);
                    if (seen[key]) continue;
                    seen[key] = 1;
                    out.push(it);
                }
            }
        }
        return { list: out, frames: fids };
    } catch (e) { return { list: [], frames: [] }; }
});

ipcMain.handle('chmusic-ls', async () => {
    const out = [];
    try {
        const wcs = webContents.getAllWebContents();
        for (let i = 0; i < wcs.length && out.length < 24; i++) {
            const w = wcs[i];
            try {
                if (!w || w.isDestroyed() || w.isDevTools()) continue;
                const u = w.getURL() || '';
                if (!u || u === 'about:blank' || /^devtools:|^chrome-extension:/.test(u)) continue;
                out.push(w.id);
            } catch (e) {}
        }
    } catch (e) {}
    return out;
});

ipcMain.handle('win-bounds-set', (event, bounds) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
        const b = mainWindow.getBounds();
        const nb = {};
        nb.x = (typeof bounds.x === 'number') ? bounds.x : b.x;
        nb.y = (typeof bounds.y === 'number') ? bounds.y : b.y;
        nb.width = Math.max(100, (typeof bounds.width === 'number') ? bounds.width : b.width);
        nb.height = Math.max(100, (typeof bounds.height === 'number') ? bounds.height : b.height);
        try { mainWindow.setBounds(nb); return true; } catch (e) { return false; }
    }
    return false;
});

ipcMain.handle('open-external', (event, url) => {
    console.log('[Main] open-external:', url);
    if (!notifyBlockedProtocol(mainWindow, url)) {
        return shell.openExternal(url);
    }
    return false;
});

// ======== Minecraft 正版登录（授权码 + PKCE 流程） ========
const MC_MS_CLIENT_ID = 'c7104738-eff0-4fc9-a4ad-59e2c72ec691';
const MC_MS_REDIRECT_URI = 'https://login.live.com/oauth20_desktop.srf';
const MC_MS_AUTHORIZE_URL = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize';
const MC_MS_TOKEN_URL = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/token';
const MC_MS_SCOPE = 'XboxLive.signin offline_access';
let mcLoginWindow = null;
let mcLoginCancel = false;
let mcAuthFlow = null;
ipcMain.handle('mc-open-login-window', () => {
    mcMsStartAuthFlow();
    return true;
});
ipcMain.handle('mc-pick-folder', async () => {
    const { dialog } = require('electron');
    const result = await dialog.showOpenDialog(mainWindow, {
        title: '选择 .minecraft 文件夹',
        properties: ['openDirectory']
    });
    if (result.canceled || !result.filePaths.length) return null;
    return result.filePaths[0];
});
ipcMain.handle('mc-create-folder', async () => {
    const { dialog } = require('electron');
    const result = await dialog.showOpenDialog(mainWindow, {
        title: '选择 .minecraft 文件夹的创建位置',
        properties: ['openDirectory', 'createDirectory']
    });
    if (result.canceled || !result.filePaths.length) return null;
    var target = path.join(result.filePaths[0], '.minecraft');
    try {
        fs.mkdirSync(target, { recursive: true });
        return target;
    } catch (e) {
        console.warn('[main] 创建 .minecraft 失败:', e && e.message);
        return null;
    }
});

ipcMain.handle('mc-read-instances', async (event, folderPath) => {
    if (!folderPath || typeof folderPath !== 'string') return [];
    var versionsRoot = path.join(folderPath, 'versions');
    if (!fs.existsSync(versionsRoot)) return [];
    var list = [];
    var dirs = [];
    try { dirs = fs.readdirSync(versionsRoot, { withFileTypes: true }); } catch (e) { return []; }
    for (var i = 0; i < dirs.length; i++) {
        var d = dirs[i];
        if (!d.isDirectory()) continue;
        var verId = d.name;
        var jsonPath = path.join(versionsRoot, verId, verId + '.json');
        if (!fs.existsSync(jsonPath)) continue;
        try {
            var cfg = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
            list.push({
                id: cfg.id || verId,
                type: cfg.type || 'release',
                mainClass: cfg.mainClass || '',
                assets: cfg.assets || '',
                releaseTime: cfg.releaseTime || '',
                dir: path.join(versionsRoot, verId)
            });
        } catch (e) {}
    }
    return list;
});

/* 旧版（pre-1.6）资源索引带 map_to_resources / virtual：把资源对象按原相对路径映射到实例 gameDir/resources，旧版客户端与 launchwrapper 注入器都从该目录读取图标与声音 */
function mcMapLegacyResources(assetsRoot, idxObj, resDir) {
    try {
        if (!idxObj || !idxObj.objects || !(idxObj.map_to_resources || idxObj.virtual)) return 0;
        const objDir = path.join(assetsRoot, 'objects');
        const base = path.resolve(resDir);
        const keys = Object.keys(idxObj.objects);
        let copied = 0;
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            const o = idxObj.objects[key];
            if (!o || !o.hash) continue;
            const src = path.join(objDir, String(o.hash).slice(0, 2), String(o.hash));
            const dest = path.resolve(resDir, key);
            if (dest.indexOf(base + path.sep) !== 0) continue;
            try {
                if (!fs.existsSync(src)) continue;
                let need = true;
                try { if (fs.existsSync(dest) && fs.statSync(dest).size === fs.statSync(src).size) need = false; } catch (e) {}
                if (!need) continue;
                fs.mkdirSync(path.dirname(dest), { recursive: true });
                fs.copyFileSync(src, dest);
                copied++;
            } catch (e) {}
        }
        return copied;
    } catch (e) { return 0; }
}
function mlaRaceFetch(urls, timeoutMs) {
    var fail = 0;
    var total = urls.length;
    var done = false;
    timeoutMs = timeoutMs || 8000;
    return new Promise(function (resolve, reject) {
        var ctrls = [];
        urls.forEach(function (u) {
            var c = new AbortController();
            ctrls.push({ c: c, t: setTimeout(function () { try { c.abort(); } catch (e) {} }, timeoutMs) });
            fetch(u, { headers: { 'User-Agent': 'nulauncher/1.0' }, signal: c.signal })
                .then(function (r) { if (r.ok) return r.json(); throw new Error('HTTP ' + r.status); })
                .then(function (data) {
                    if (!done) {
                        done = true;
                        ctrls.forEach(function (x) { clearTimeout(x.t); try { x.c.abort(); } catch (e) {} });
                        resolve(data);
                    }
                })
                .catch(function () { fail++; if (!done && fail >= total) reject(new Error('all failed')); });
        });
    });
}
// NeoForge 版本号 → MC 游戏版本 反向推导（参考 Modrinth App neoforge_game_version）
// 旧式 21.1.x→1.21.1、21.0.x→1.21；新式(2026后) 26.1.2→26.1.2、26.1→26.1
function mlaNeoGameVer(ver) {
    const c = String(ver).split('.');
    const major = parseInt(c[0], 10);
    const minor = parseInt(c[1], 10);
    if (isNaN(major) || isNaN(minor)) return '';
    if (major >= 26) {
        const patch = parseInt(c[2], 10);
        return isNaN(patch) || patch === 0 ? major + '.' + minor : major + '.' + minor + '.' + patch;
    }
    return minor === 0 ? '1.' + major : '1.' + major + '.' + minor;
}
function mlaNeoGt(a, b) {
    const pa = String(a).replace(/-.*$/, '').split('.').map(Number);
    const pb = String(b).replace(/-.*$/, '').split('.').map(Number);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
    }
    return String(a) > String(b);
}
const mlaLoaders = [
    { name: 'fabric', label: 'Fabric', url: (v) => 'https://meta.fabricmc.net/v2/versions/loader/' + encodeURIComponent(v), json: true },
    { name: 'quilt', label: 'Quilt', url: (v) => 'https://meta.quiltmc.org/v3/versions/loader/' + encodeURIComponent(v), json: true },
    { name: 'forge', label: 'Forge', url: () => ['https://maven.minecraftforge.net/net/minecraftforge/forge/maven-metadata.xml', 'https://bmclapi2.bangbang93.com/maven/net/minecraftforge/forge/maven-metadata.xml'], xmlForge: true },
    { name: 'neoforge', label: 'NeoForge', url: (v) => ['https://bmclapi2.bangbang93.com/maven/net/neoforged/neoforge/maven-metadata.xml', 'https://maven.neoforged.net/releases/net/neoforged/neoforge/maven-metadata.xml'], xmlNeo: true }
];
var mlaManifestUrls = [
    'https://bmclapi2.bangbang93.com/mc/game/version_manifest_v2.json',
    'https://launchermeta.mojang.com/mc/game/version_manifest_v2.json'
];
function mlaFetchManifest() {
    var fail = 0;
    var total = mlaManifestUrls.length;
    return new Promise(function (resolve, reject) {
        mlaManifestUrls.forEach(function (u) {
            fetch(u, { headers: { 'User-Agent': 'nulauncher/1.0' }, signal: AbortSignal.timeout(15000) })
                .then(function (r) { if (r.ok) return r.json(); throw new Error('HTTP ' + r.status); })
                .then(resolve)
                .catch(function () { fail++; if (fail >= total) reject(new Error('all sources failed')); });
        });
    });
}

ipcMain.handle('mc-fetch-game-versions', async () => {
    try {
        const data = await mlaFetchManifest();
        const rows = [];
        ((data && data.versions) || []).forEach((v) => {
            if (v.type === 'release' || v.type === 'snapshot' || v.type === 'old_beta' || v.type === 'old_alpha') rows.push({ id: v.id, type: v.type, time: v.releaseTime || '' });
        });
        return { ok: true, rows: rows };
    } catch (e) {
        return { ok: false, msg: (e && e.message) || '版本列表获取失败' };
    }
});

ipcMain.handle('mc-fetch-loaders', async (event, gameVersion) => {
    if (!gameVersion) return { ok: false, msg: '缺少游戏版本' };
    console.log('[loaders] >>> 请求加载器列表: gameVersion=' + gameVersion);
    const list = [];
    async function check(ld) {
        var avail = false, latest = '', stableLatest = '';
        var verArr = [];
        var srcLog = [];
        try {
            const urls = Array.isArray(ld.url(gameVersion)) ? ld.url(gameVersion) : [ld.url(gameVersion)];
            let res = null;
            for (let ui = 0; ui < urls.length; ui++) {
                try {
                    const rr = await fetch(urls[ui], { headers: { 'User-Agent': 'nulauncher/1.0' }, signal: AbortSignal.timeout(15000) });
                    srcLog.push(urls[ui] + ' -> HTTP ' + rr.status);
                    if (rr.ok) { res = rr; break; }
                } catch (e) { srcLog.push(urls[ui] + ' -> EXC:' + ((e && e.message) || e)); }
            }
            console.log('[loaders][' + ld.label + '] 源访问: ' + (srcLog.join(' | ') || '无'));
            if (!res) throw new Error('no candidate');
            if (ld.json) {
                const arr = await res.json();
                avail = Array.isArray(arr) && arr.length > 0;
                if (avail && arr[0] && arr[0].loader) latest = arr[0].loader.version || '';
                if (avail) {
                    const st = (Array.isArray(arr) ? arr : []).find(x => x && x.loader && x.loader.stable !== false);
                    if (st && st.loader && st.loader.version) stableLatest = st.loader.version;
                    if (!stableLatest && arr[0] && arr[0].loader && arr[0].loader.version) stableLatest = arr[0].loader.version;
                }
            } else if (ld.html) {
                avail = res.ok;
            } else if (ld.xmlNeo) {
                const txt = await res.text();
                const vs = [];
                const re = /<version>([^<]+)<\/version>/g;
                let mm;
                while ((mm = re.exec(txt))) vs.push(mm[1]);
                console.log('[loaders][NeoForge] metadata长度=' + txt.length + ', 共' + vs.length + '个版本, 前10=' + vs.slice(0, 10).join(','));
                for (let i = 0; i < vs.length; i++) {
                    const v = vs[i];
                    const sep = v.indexOf('-');
                    const relPart = sep >= 0 ? v.slice(sep + 1) : v;
                    if (v.indexOf(gameVersion + '-') !== 0 && mlaNeoGameVer(v) !== gameVersion) continue;
                    avail = true;
                    verArr.push(relPart);
                    if (!latest || mlaNeoGt(relPart, latest)) latest = relPart;
                }
                try { verArr.sort(function (a, b) { return a === b ? 0 : (mlaNeoGt(a, b) ? -1 : 1); }); } catch (eSort) {}
                console.log('[loaders][NeoForge] gameVersion=' + gameVersion + ', 可用=' + avail + ', latest=' + latest);
                stableLatest = latest;
            } else if (ld.xmlForge) {
                const txt = await res.text();
                const vs = [];
                const re = /<version>([^<]+)<\/version>/g;
                let mm;
                while ((mm = re.exec(txt))) {
                    const v = mm[1];
                    if (v.indexOf(gameVersion + '-') !== 0) continue;
                    vs.push(v.slice(gameVersion.length + 1));
                }
                vs.sort(function (a, b) { return a === b ? 0 : (mlaNeoGt(a, b) ? -1 : 1); });
                verArr = vs;
                avail = vs.length > 0;
                latest = vs.length ? vs[0] : '';
                stableLatest = latest;
                try {
                    const pr = await fetch('https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json', { headers: { 'User-Agent': 'nulauncher/1.0' }, signal: AbortSignal.timeout(6000) });
                    if (pr.ok) {
                        const pj = await pr.json();
                        const rec = pj && (pj[gameVersion + '-recommended'] || pj[gameVersion + '-latest']);
                        if (rec && vs.indexOf(String(rec)) >= 0) stableLatest = String(rec);
                    }
                } catch (e2) {}
                console.log('[loaders][Forge] gameVersion=' + gameVersion + ', 可用=' + avail + ', 数量=' + vs.length + ', latest=' + latest + ', stable=' + stableLatest);
            }
        } catch (e) {
            console.log('[loaders][' + ld.label + '] 检查异常: ' + ((e && e.message) || e));
        }
        console.log('[loaders][' + ld.label + '] 结果: available=' + avail + ', latest=' + latest);
        const part = { name: ld.name, label: ld.label, available: avail, latest: latest, stableLatest: stableLatest, versions: verArr };
        list.push(part);
        try { if (event && event.sender && !event.sender.isDestroyed()) event.sender.send('mc-loaders-part', { version: gameVersion, loader: part }); } catch (e) {}
    }
    await Promise.all(mlaLoaders.map(check));
    console.log('[loaders] <<< 完成: gameVersion=' + gameVersion + ' -> ' + list.map((l) => l.label + '=' + l.available).join(', '));
    return { ok: true, version: gameVersion, list: list };
});

function mlaFileSha1(p) {
    return new Promise(function (resolve) {
        var h = crypto.createHash('sha1');
        var s = fs.createReadStream(p);
        s.on('error', function () { resolve(''); });
        s.on('data', function (d) { h.update(d); });
        s.on('end', function () { resolve(h.digest('hex')); });
    });
}
// 读取当前实例 mods 文件夹内的模组文件（.jar / .zip），并按 SHA1 哈希从 Modrinth 拉取图标
ipcMain.handle('mc-read-instance-mods', async (event, versionDir) => {
    if (!versionDir || typeof versionDir !== 'string') return { ok: false, msg: '无效路径' };
    var modsRoot = path.join(versionDir, 'mods');
    if (!fs.existsSync(modsRoot)) return { ok: true, mods: [] };
    var list = [];
    var files = [];
    try { files = fs.readdirSync(modsRoot, { withFileTypes: true }); } catch (e) { return { ok: false, msg: '读取失败' }; }
    for (var i = 0; i < files.length; i++) {
        var f = files[i];
        if (!f.isFile()) continue;
        if (!/\.(jar|zip)(\.disabled)?$/i.test(f.name)) continue;
        var full = path.join(modsRoot, f.name);
        var size = 0;
        try { var st = fs.statSync(full); size = st.size || 0; } catch (e) {}
        list.push({ name: f.name, enabled: !/\.disabled$/i.test(f.name), size: size, file: full });
    }
    list.sort(function (a, b) { return a.name.localeCompare(b.name); });
    var base = list.map(function (m) { return { name: m.name, enabled: m.enabled, size: m.size }; });
    (async function () {
        try {
            var sha1s = await Promise.all(list.map(function (m) { return mlaFileSha1(m.file); }));
            var hashIdx = {};
            var hashes = [];
            for (var i2 = 0; i2 < sha1s.length; i2++) {
                if (sha1s[i2]) { hashIdx[sha1s[i2]] = i2; hashes.push(sha1s[i2]); }
            }
            if (hashes.length) {
                var vres = await fetch('https://api.modrinth.com/v2/version_files', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'User-Agent': 'nulauncher/1.0 (mod-icons)' },
                    body: JSON.stringify({ hashes: hashes, algorithm: 'sha1' })
                });
                if (vres.ok) {
                    var vdata = await vres.json();
                    var projIds = [];
                    var projMap = {};
                    for (var h in vdata) {
                        var v = vdata[h];
                        if (!v || !v.project_id) continue;
                        var ix = hashIdx[h];
                        if (ix === undefined) continue;
                        if (projMap[v.project_id] === undefined) projMap[v.project_id] = ix;
                        projIds.push(v.project_id);
                    }
                    if (projIds.length) {
                        var pres = await fetch('https://api.modrinth.com/v2/projects?ids=' + encodeURIComponent(JSON.stringify(projIds)), {
                            headers: { 'User-Agent': 'nulauncher/1.0 (mod-icons)' }
                        });
                        if (pres.ok) {
                            var pdata = await pres.json();
                            var icons = {};
                            var slugs = {};
                            (pdata || []).forEach(function (p) { if (!p || !p.id) return; if (p.icon_url) icons[p.id] = p.icon_url; if (p.slug) slugs[p.id] = p.slug; });
                            for (var pid in icons) {
                                var mix = projMap[pid];
                                if (mix !== undefined && list[mix]) list[mix].icon = icons[pid];
                            }
                            for (var pid2 in slugs) {
                                var mix2 = projMap[pid2];
                                if (mix2 !== undefined && list[mix2]) list[mix2].slug = slugs[pid2];
                            }
                        }
                    }
                }
            }
            var enriched = list.map(function (m) { return { name: m.name, icon: m.icon || '', slug: m.slug || '' }; });
            if (event.sender && !event.sender.isDestroyed()) {
                event.sender.send('mc-instance-mods-enriched', { versionDir: versionDir, mods: enriched });
            }
        } catch (e) {}
    })();
    return { ok: true, mods: base };
});

// 切换实例模组的启用/禁用状态（按启动器惯例通过追加 .disabled 后缀实现）
ipcMain.handle('mc-toggle-instance-mod', async (event, payload) => {
    const versionDir = payload && payload.versionDir ? String(payload.versionDir) : '';
    let fileName = payload && payload.fileName ? String(payload.fileName) : '';
    if (!versionDir || !fileName) return { ok: false, msg: '参数无效' };
    fileName = path.basename(fileName);
    if (fileName.indexOf('..') !== -1) return { ok: false, msg: '非法文件名' };
    const modsRoot = path.join(versionDir, 'mods');
    const isDisabled = /\.disabled$/i.test(fileName);
    const target = isDisabled ? fileName.replace(/\.disabled$/i, '') : fileName + '.disabled';
    const src = path.join(modsRoot, fileName);
    const dst = path.join(modsRoot, target);
    if (!fs.existsSync(src)) return { ok: false, msg: '文件不存在' };
    try { fs.renameSync(src, dst); return { ok: true, enabled: !isDisabled, name: target }; }
    catch (e) { return { ok: false, msg: '切换失败' }; }
});

// 删除实例模组文件（先经系统确认对话框询问）
ipcMain.handle('mc-delete-instance-mod', async (event, payload) => {
    const versionDir = payload && payload.versionDir ? String(payload.versionDir) : '';
    let fileName = payload && payload.fileName ? String(payload.fileName) : '';
    if (!versionDir || !fileName) return { ok: false, msg: '参数无效' };
    fileName = path.basename(fileName);
    if (fileName.indexOf('..') !== -1) return { ok: false, msg: '非法文件名' };
    const modsRoot = path.join(versionDir, 'mods');
    let full = path.join(modsRoot, fileName);
    if (!fs.existsSync(full)) {
        const alt = /\.disabled$/i.test(fileName) ? fileName.replace(/\.disabled$/i, '') : fileName + '.disabled';
        const altFull = path.join(modsRoot, alt);
        if (fs.existsSync(altFull)) full = altFull;
        else return { ok: false, msg: '文件不存在' };
    }
    try { fs.unlinkSync(full); return { ok: true }; }
    catch (e) { return { ok: false, msg: '删除失败' }; }
});

// Minecraft 模组列表：Modrinth 公开搜索 / CurseForge（需 x-api-key），各返回最多 25 条
async function mcFetchModsOnce(payload) {
    const source = payload && payload.source ? String(payload.source) : 'modrinth';
    const apiKey = payload && payload.apiKey ? String(payload.apiKey) : '';
    const page = Math.max(1, parseInt(payload && payload.page, 10) || 1);
    const query = payload && payload.query ? String(payload.query).trim() : '';
    const limit = 25;
    const offset = (page - 1) * limit;
    const rows = [];
    let total = 0;
    if (source === 'modrinth' || source === 'all') {
        let url = 'https://api.modrinth.com/v2/search?facets=' + encodeURIComponent('[["project_type:mod"]]') + '&index=downloads&limit=' + limit + '&offset=' + offset;
        if (query) url += '&query=' + encodeURIComponent(query);
        const res = await fetch(url, { headers: { 'User-Agent': 'nulauncher/1.0' } });
        if (res.ok) {
            const data = await res.json();
            const hits = (data && data.hits) || [];
            if (data && typeof data.total_hits === 'number') total = data.total_hits;
            hits.forEach((h) => rows.push({ source: 'modrinth', slug: h.slug || h.project_id || '', id: h.project_id || h.slug || '', name: h.title || h.slug || '', icon: h.icon_url || '', description: h.description || '' }));
        }
    }
    if (source === 'curseforge' || source === 'all') {
        if (!apiKey && source === 'curseforge') return { ok: false, fatal: true, msg: '缺少 CurseForge API Key' };
        if (apiKey) {
            let url = 'https://api.curseforge.com/v1/mods/search?gameId=432&pageSize=' + limit + '&index=' + offset;
            if (query) url += '&searchFilter=' + encodeURIComponent(query);
            const res = await fetch(url, { headers: { 'x-api-key': apiKey, 'Accept': 'application/json' } });
            if (res.ok) {
                const data = await res.json();
                const arr = (data && data.data) || [];
                if (data && data.pagination && typeof data.pagination.totalCount === 'number') total = data.pagination.totalCount;
                arr.forEach((m) => rows.push({ source: 'curseforge', name: m.name || '', icon: (m.logo && (m.logo.thumbnailUrl || m.logo.url)) || '', description: m.summary || '' }));
            }
        }
    }
    return { ok: true, rows: rows.slice(0, limit), total: total, page: page };
}

ipcMain.handle('mc-fetch-mods', async (event, payload) => {
    let lastMsg = '';
    for (let i = 0; i < 5; i++) {
        try {
            const r = await mcFetchModsOnce(payload);
            if (r.ok) return r;
            if (r.fatal) return r;
            lastMsg = r.msg || '模组列表获取失败';
        } catch (e) {
            lastMsg = (e && e.message) || '模组列表获取失败';
        }
        if (i < 4) await new Promise((res) => setTimeout(res, 1000));
    }
    return { ok: false, msg: lastMsg || '模组列表获取失败' };
});

// 抽取实例 id 中的 Minecraft 版本号：1.20.1-fabric → 1.20.1；fabric-loader-0.14.22-1.20.1 → 末尾 1.20.1
function mcExtractMcVersion(str) {
    var s = String(str || '');
    var m = s.match(/1\.\d+(?:\.\d+)?/g);
    if (m && m.length) return m[m.length - 1];
    var m2 = s.match(/\d+\.\d+(?:\.\d+)?/g);
    return (m2 && m2.length) ? m2[0] : s;
}
async function mcFileSha1Hex(filePath) {
    return new Promise(function (resolve) {
        try {
            const h = crypto.createHash('sha1');
            const st = fs.createReadStream(filePath);
            st.on('error', function () { resolve(''); });
            st.on('data', function (d) { h.update(d); });
            st.on('end', function () { resolve(h.digest('hex')); });
        } catch (e) { resolve(''); }
    });
}
// 校验文件大小与 SHA1；均通过返回 true
async function mcVerifyFile(filePath, expectedSize, expectedSha1) {
    try {
        if (!fs.existsSync(filePath)) return false;
        const st = fs.statSync(filePath);
        if (!st.isFile()) return false;
        const expSize = Number(expectedSize || 0);
        if (expSize > 0) { if (st.size !== expSize) return false; }
        else if (st.size <= 0) return false;
        if (expectedSha1) {
            const got = await mcFileSha1Hex(filePath);
            if (!got || String(got).toLowerCase() !== String(expectedSha1).toLowerCase()) return false;
        }
        return true;
    } catch (e) { return false; }
}
function mcExtractZip(zipFile, destDir) {
    return new Promise(function (resolve, reject) {
        try {
            const cp = require('child_process');
            const p = cp.spawn('tar', ['-xf', zipFile, '-C', destDir], { windowsHide: true });
            let err = '';
            p.stderr && p.stderr.on('data', function (d) { err += String(d); });
            p.on('error', function (e) { reject(e); });
            p.on('close', function (code) { code === 0 ? resolve() : reject(new Error('tar 退出码 ' + code + ' ' + err.slice(0, 200))); });
        } catch (e) { reject(e); }
    });
}
async function mcRaceDownloadStream(urls, destPath, sendProgress, progName, signal) {
    var lastErr = '';
    var list = (urls || []).filter(Boolean);
    if (list.length > 1) {
        var timed = await Promise.all(list.map(function (u) {
            return mlaSourceProbe(u, signal).then(function (b) { return { url: u, bps: b }; })
                .catch(function () { return { url: u, bps: -1 }; });
        }));
        // 用户要求 bmclapi2 源优先（实测 N/A 不代表不可用），其余再按实测速度排序
        timed.sort(function (a, b) {
            const aB = /bmclapi2\.bangbang93\.com/.test(a.url);
            const bB = /bmclapi2\.bangbang93\.com/.test(b.url);
            if (aB !== bB) return aB ? -1 : 1;
            return b.bps - a.bps;
        });
        list = timed.map(function (t) { return t.url; });
        console.log('[dl] 源实测速度(MB/s):', timed.map(function (t) { return (t.bps > 0 ? (t.bps / 1048576).toFixed(1) : 'N/A') + ':' + t.url.split('/').slice(2, 3).join(''); }).join(' | '));
    }
    for (var i = 0; i < list.length; i++) {
        if (!list[i]) continue;
        if (signal && signal.aborted) return { ok: false, error: 'aborted' };
        const r = await mcDownloadStream(list[i], destPath, sendProgress, progName, signal, 8000);
        if (r.ok) return r;
        lastErr = r.error || '下载失败';
    }
    return { ok: false, error: lastErr || '无可用下载源' };
}
// 对单个资源做真实测速：Range 请求实际下载最多 1MB，测量吞吐字节/秒。测速失败返回 -1
async function mlaSourceProbe(url, signal) {
    const ctrl = new AbortController();
    const onAbort = () => ctrl.abort();
    if (signal) {
        if (signal.aborted) ctrl.abort(); else signal.addEventListener('abort', onAbort, { once: true });
    }
    const timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 4000);
    const t0 = Date.now();
    let got = 0;
    try {
        const resp = await fetch(url, { headers: { 'User-Agent': 'nulauncher/1.0 (mod-install)', 'Range': 'bytes=0-1048575' }, signal: ctrl.signal });
        if (!resp || !resp.ok || !resp.body) throw new Error('HTTP ' + (resp ? resp.status : 'none'));
        const rd = resp.body.getReader();
        while (got < 1048576) {
            const { done, value } = await rd.read();
            if (done) break;
            if (value) got += value.length;
        }
        const cost = Date.now() - t0;
        if (got <= 0 || cost <= 0) return -1;
        return Math.round((got / cost) * 1000);
    } finally {
        clearTimeout(timer);
    }
}
// 从 Modrinth 拉取指定版本的主文件；无 gameVersion 时取最新，否则过滤
async function mcModrinthPick(slug, gameVersion) {
    const url = 'https://api.modrinth.com/v2/project/' + encodeURIComponent(String(slug)) + '/version?loaders=%5B%22fabric%22%2C%22forge%22%2C%22neoforge%22%2C%22quilt%22%5D';
    const headers = { 'User-Agent': 'nulauncher/1.0 (mod-install)', 'Accept': 'application/json' };
    const res = await fetch(url, { headers });
    if (!res.ok) return null;
    let arr = await res.json();
    if (!Array.isArray(arr)) return null;
    if (gameVersion) {
        arr = arr.filter((v) => Array.isArray(v.game_versions) && v.game_versions.indexOf(String(gameVersion)) >= 0);
        console.log('[mc-install] 版本过滤 gameVersion=' + gameVersion + ' 命中=' + arr.length);
    }
    arr.sort((a, b) => new Date(b.date_published || 0) - new Date(a.date_published || 0));
    const v = arr[0];
    if (!v) return null;
    const files = Array.isArray(v.files) ? v.files : [];
    const primary = files.filter((f) => f && f.primary).concat(files.filter((f) => f))[0];
    const deps = (Array.isArray(v.dependencies) ? v.dependencies : []).filter((d) => d && d.dependency_type === 'required' && d.project_id);
    return { id: v.id, filename: (primary && primary.filename) || 'mod.jar', url: (primary && primary.url) || '', deps: deps };
}
let mcInstallAbort = null;
let mcModDownloader = null;
function getMcModDownloader() {
    if (!mcModDownloader) {
        mcModDownloader = createModDownloader({ cacheDir: path.join(app.getPath('userData'), 'mc-cache') });
    }
    return mcModDownloader;
}
// 检测实例使用的加载器（fabric / forge / neoforge / quilt / vanilla）
function mcDetectInstanceLoader(versionDir, vidHint) {
    const dirStr = String(versionDir || '');
    const hintStr = String(vidHint || '');
    let libs = '';
    try {
        const base = path.basename(dirStr.replace(/[\\/]+$/, ''));
        const cands = [];
        if (base) cands.push(path.join(dirStr, base + '.json'));
        if (hintStr && hintStr !== base) cands.push(path.join(dirStr, hintStr + '.json'));
        for (const c of cands) {
            if (fs.existsSync(c)) { libs = fs.readFileSync(c, 'utf8').toLowerCase(); break; }
        }
    } catch (e) {}
    const hay = (dirStr + ' ' + hintStr + ' ' + libs).toLowerCase();
    if (/neoforge/.test(hay)) return 'neoforge';
    if (/quilt/.test(hay)) return 'quilt';
    if (/fabric/.test(hay)) return 'fabric';
    if (/forge/.test(hay)) return 'forge';
    return 'vanilla';
}
ipcMain.on('mc-install-mod-cancel', () => {
    if (mcInstallAbort) { try { mcInstallAbort.abort(); } catch (e) {} }
});
// 扫描模组依赖（仅解析计划，不下载），返回所有将安装的模组（含依赖）供确认对话框展示
ipcMain.handle('mc-scan-mod-deps', async (event, payload) => {
    try {
        const slugs = payload && Array.isArray(payload.slugs)
            ? payload.slugs.map((s) => String(s || '')).filter(Boolean)
            : (payload && payload.slug ? [String(payload.slug)] : []);
        const versionDir = payload && payload.versionDir ? String(payload.versionDir) : '';
        const gameVersion = payload && payload.gameVersion ? mcExtractMcVersion(payload.gameVersion) : '';
        const loader = mcDetectInstanceLoader(versionDir, payload && payload.gameVersion ? String(payload.gameVersion) : '');
        if (!slugs.length) return { ok: false, mods: [], total: 0, deps: 0, skipped: [], msg: '未选择模组' };
        console.log('[mc-scan] 开始扫描: ' + slugs.join(', ') + ' gameVersion=' + gameVersion + ' loader=' + loader);
        const exclude = payload && Array.isArray(payload.exclude) ? payload.exclude.map((x) => String(x || '')).filter(Boolean) : [];
        const r = await getMcModDownloader().scan({
            slugs: slugs,
            gameVersion: gameVersion,
            loader: loader,
            exclude: exclude,
            log: (m) => console.log('[mc-scan] ' + m)
        });
        console.log('[mc-scan] 扫描结束: ok=' + r.ok + ' total=' + (r.total || 0) + ' deps=' + (r.deps || 0));
        return r;
    } catch (e) {
        console.error('[mc-scan] 异常:', e && e.message ? e.message : e);
        return { ok: false, mods: [], total: 0, deps: 0, skipped: [], msg: '扫描失败：' + ((e && e.message) || '未知错误') };
    }
});
// 模组安装：并发解析依赖、CDN 多 IP 优选、文件级并发 + 大文件 Range 分块、本地同 hash 复用
ipcMain.handle('mc-install-mod', async (event, payload) => {
    try {
        const abortSignal = (mcInstallAbort = new AbortController()).signal;
        const slugs = payload && Array.isArray(payload.slugs)
            ? payload.slugs.map((s) => String(s || '')).filter(Boolean)
            : (payload && payload.slug ? [String(payload.slug)] : []);
        const slug = slugs[0] || '';
        const versionDir = payload && payload.versionDir ? String(payload.versionDir) : '';
        const gameVersion = payload && payload.gameVersion ? mcExtractMcVersion(payload.gameVersion) : '';
        const loader = mcDetectInstanceLoader(versionDir, payload && payload.gameVersion ? String(payload.gameVersion) : '');
        console.log('[mc-install] 收到请求: slugs=' + slugs.join(', ') + ' versionDir=' + versionDir + ' gameVersion=' + gameVersion + ' loader=' + loader);
        if (!slugs.length || !versionDir) { console.warn('[mc-install] 参数不完整'); return { ok: false, added: [], skipped: [], msg: '参数不完整' }; }
        const modsRoot = path.join(versionDir, 'mods');
        try { fs.mkdirSync(modsRoot, { recursive: true }); } catch (e) { return { ok: false, added: [], skipped: [], msg: '创建 mods 目录失败' }; }
        const send = (evt) => {
            if (event.sender && !event.sender.isDestroyed()) {
                try { event.sender.send('mc-mod-install-progress', evt); } catch (x) {}
            }
        };
        const exclude = payload && Array.isArray(payload.exclude) ? payload.exclude.map((x) => String(x || '')).filter(Boolean) : [];
        const r = await getMcModDownloader().install({
            slug: slug,
            slugs: slugs,
            gameVersion: gameVersion,
            loader: loader,
            exclude: exclude,
            modsRoot: modsRoot,
            signal: abortSignal,
            onEvent: send,
            log: (m) => console.log('[mc-install] ' + m)
        });
        mcInstallAbort = null;
        console.log('[mc-install] 结束:', slug, r.ok ? '成功' : '失败', 'added=' + (r.added || []).length, 'skipped=' + (r.skipped || []).length);
        return r;
    } catch (e) {
        mcInstallAbort = null;
        console.error('[mc-install] 异常:', e && e.message ? e.message : e);
        try { event.sender.send('mc-mod-install-progress', { phase: 'done', name: (payload && payload.slug) || '', percent: 100 }); } catch (x) {}
        return { ok: false, added: [], skipped: [], msg: '安装异常：' + ((e && e.message) || '未知错误') };
    }
});

// Minecraft 实例启动：读取版本配置，构建必要参数，直接以子进程启动（日志写入 userData/mc-logs）
let mcModpackAbort = null;
ipcMain.handle('mc-pick-modpack', async () => {
    try {
        const { dialog } = require('electron');
        const result = await dialog.showOpenDialog(mainWindow, {
            title: '选择 Modrinth 整合包',
            properties: ['openFile'],
            filters: [
                { name: 'Modrinth 整合包', extensions: ['mrpack', 'zip'] },
                { name: '所有文件', extensions: ['*'] }
            ]
        });
        if (result.canceled || !result.filePaths.length) return null;
        return result.filePaths[0];
    } catch (e) { return null; }
});
ipcMain.handle('mc-parse-modpack', async (event, filePath) => {
    try {
        const info = parseModrinthPack(String(filePath || ''));
        return {
            ok: true,
            info: {
                filePath: info.filePath,
                name: info.name,
                versionId: info.versionId,
                summary: info.summary,
                mcVersion: info.mcVersion,
                loader: info.loader,
                loaderVersion: info.loaderVersion,
                fileCount: info.fileCount,
                overrides: info.overrides
            }
        };
    } catch (e) {
        return { ok: false, msg: (e && e.message) || '解析失败' };
    }
});
ipcMain.on('mc-modpack-cancel', () => {
    if (mcModpackAbort) { try { mcModpackAbort.abort(); } catch (e) {} }
});
ipcMain.handle('mc-install-modpack', async (event, payload) => {
    try {
        const filePath = payload && payload.filePath ? String(payload.filePath) : '';
        let versionDir = payload && payload.versionDir ? String(payload.versionDir) : '';
        if (!filePath || !versionDir) return { ok: false, msg: '参数不完整' };
        // 兜底：若传入的不是 mc/versions/实例名（例如旧渲染层把实例名直接拼在根目录），自动纠正到 versions/同名
        try {
            const _pv = path.resolve(versionDir);
            const _parent = path.dirname(_pv);
            if (path.basename(_parent).toLowerCase() !== 'versions') {
                const _alt = path.join(_parent, 'versions', path.basename(_pv));
                if (fs.existsSync(_alt)) {
                    console.warn('[mc-modpack] 修正 versionDir:', _pv, '->', _alt);
                    versionDir = _alt;
                }
            }
        } catch (e) {}
        const push = (p) => {
            try { if (event.sender && !event.sender.isDestroyed()) event.sender.send('mc-modpack-progress', p); } catch (e) {}
        };
        const signal = (mcModpackAbort = new AbortController()).signal;
        const info = parseModrinthPack(filePath);
        console.log('[mc-modpack] 开始安装:', info.name, '文件数=' + info.fileCount, '->', versionDir);
        push({ phase: 'prepare', name: info.name, percent: 2, done: 0, total: info.fileCount, message: '准备下载 ' + info.fileCount + ' 个文件...', moduleTitle: '准备安装', modulePercent: 0, fileMessage: '解析清单完成', filePercent: 100 });
        const r = await installModrinthPack({
            filePath: filePath,
            versionDir: versionDir,
            info: info,
            signal: signal,
            push: push,
            mcDownloadStream: mcDownloadStream
        });
        mcModpackAbort = null;
        if (r && r.ok) console.log('[mc-modpack] 安装完成:', info.name, '->', versionDir, '新增', r.added, '跳过', r.skipped, '覆盖', r.overrides);
        else console.warn('[mc-modpack] 安装未完成:', info.name, r && r.msg);
        return r;
    } catch (e) {
        mcModpackAbort = null;
        console.error('[mc-modpack] 异常:', (e && e.message) || e);
        return { ok: false, msg: '整合包安装失败：' + ((e && e.message) || '未知错误') };
    }
});

ipcMain.handle('mc-open-instance-folder', async (event, folderPath) => {
    try {
        const { shell } = require('electron');
        const p = folderPath ? String(folderPath) : '';
        if (!p || !fs.existsSync(p)) return { ok: false, msg: '路径无效，请先选择实例文件夹' };
        const err = await shell.openPath(p);
        return err ? { ok: false, msg: err } : { ok: true };
    } catch (e) { return { ok: false, msg: '打开失败' }; }
});

let mcCreateAbort = null;
ipcMain.on('mc-create-cancel', () => {
    if (mcCreateAbort) { try { mcCreateAbort.abort(); } catch (e) {} }
});

ipcMain.handle('mc-create-instance', async (event, payload) => {
    var versionsRoot = '', librariesRoot = '', abortSignal = null;
    try {
        const folderPath = payload && payload.folderPath ? String(payload.folderPath) : '';
        const name = payload && payload.name ? String(payload.name).trim() : '';
        const gameVersion = payload && payload.gameVersion ? String(payload.gameVersion) : '';
        const loader = payload && payload.loader ? String(payload.loader) : 'vanilla';
        const loaderVersion = payload && payload.loaderVersion ? String(payload.loaderVersion) : '';
        abortSignal = (mcCreateAbort = new AbortController()).signal;
        if (!folderPath || !name || !gameVersion) return { ok: false, msg: '参数不完整' };
        if (!/^[\p{L}\p{N}_.-]+$/u.test(name)) return { ok: false, msg: '实例名只能包含中英文、数字、_、.、-' };
        versionsRoot = path.join(folderPath, 'versions', name);
        librariesRoot = path.join(folderPath, 'libraries');
        let failLibs = [];
        if (fs.existsSync(versionsRoot)) return { ok: false, msg: '实例名 ' + name + ' 已存在，请换一个名字' };
        // Java 前置流程由渲染进程用全局自定义对话框完成，这里读取其结果
        const installJava = !!(payload && payload.installJava);
        let manualJavaHome = '';
        if (payload && payload.manualJavaHome) {
            const _jinfo = mcFindJavaInfo(String(payload.manualJavaHome));
            if (_jinfo) manualJavaHome = _jinfo.home;
        }
        if (!installJava && !manualJavaHome) {
            const _jl = process.env.MC_FORCE_NO_JAVA === '1' ? [] : await mcScanJavaFromRegistry();
            if (!_jl.length) {
                mcCreateAbort = null;
                return { ok: false, needJava: true, msg: '未检测到可用的 Java，请先安装 Java' };
            }
        }
        try { fs.mkdirSync(versionsRoot, { recursive: true }); fs.mkdirSync(librariesRoot, { recursive: true }); }
        catch (e) { return { ok: false, msg: '创建实例目录失败' }; }
        // —— 三级进度事件：总进度 / 当前模块 / 当前文件（独立于模组安装的 mc-mod-install-progress）——
        const prog = (function () {
            const st = { base: 0, weight: 0, overall: 0, moduleTitle: '准备安装', moduleMsg: '', modulePct: 0, fileMsg: '', filePct: 0, last: 0, timer: null };
            const emit = function () {
                if (!event.sender || event.sender.isDestroyed()) return;
                try {
                    event.sender.send('mc-create-progress', {
                        name: name,
                        total: { title: '总进度 · ' + name, message: st.moduleTitle + (st.moduleMsg ? ' · ' + st.moduleMsg : ''), percent: Math.round(st.overall * 10) / 10 },
                        module: { title: '当前模块 · ' + st.moduleTitle, message: st.moduleMsg || (Math.round(st.modulePct) + '%'), percent: Math.round(st.modulePct) },
                        file: { title: '当前文件', message: st.fileMsg || st.moduleTitle, percent: Math.round(st.filePct) }
                    });
                } catch (e) {}
            };
            const flush = function (force) {
                const now = Date.now();
                if (force || now - st.last >= 120) { st.last = now; emit(); return; }
                if (!st.timer) st.timer = setTimeout(function () { st.timer = null; st.last = Date.now(); emit(); }, 130);
            };
            return {
                stage: function (title, weight, msg) {
                    if (st.weight > 0) st.base += st.weight;
                    st.weight = weight || 0;
                    st.moduleTitle = title;
                    st.moduleMsg = msg || '';
                    st.modulePct = 0;
                    st.fileMsg = msg || '';
                    st.filePct = 0;
                    st.overall = st.base;
                    flush(true);
                },
                module: function (pct, msg) {
                    st.modulePct = Math.max(0, Math.min(100, Number(pct) || 0));
                    if (msg !== undefined) st.moduleMsg = String(msg);
                    st.overall = st.base + st.weight * (st.modulePct / 100);
                    flush(false);
                },
                file: function (fname, pct) {
                    st.fileMsg = String(fname || '');
                    st.filePct = Math.max(0, Math.min(100, Number(pct) || 0));
                    flush(false);
                },
                finish: function (ok, msg) {
                    if (st.timer) { clearTimeout(st.timer); st.timer = null; }
                    if (!event.sender || event.sender.isDestroyed()) return;
                    try {
                        event.sender.send('mc-create-progress', {
                            name: name, finished: true, ok: !!ok, message: msg || '',
                            total: { title: '总进度 · ' + name, message: msg || (ok ? '安装完成' : '安装失败'), percent: ok ? 100 : Math.round(st.overall * 10) / 10 },
                            module: { title: '当前模块 · ' + st.moduleTitle, message: st.moduleMsg || '', percent: Math.round(st.modulePct) },
                            file: { title: '当前文件', message: st.fileMsg || '', percent: Math.round(st.filePct) }
                        });
                    } catch (e) {}
                }
            };
        })();
        if (installJava) {
            prog.stage('下载并安装 Java', 8, 'Java ' + MC_JAVA_INSTALL_VERSIONS.join(' / '));
            const jr = await mcInstallAllJavas(function (pct, msg) {
                prog.module(pct, msg);
                prog.file(msg, pct);
            }, abortSignal);
            if (!jr || !jr.ok) {
                mcCreateAbort = null;
                try { fs.rmSync(versionsRoot, { recursive: true, force: true }); } catch (e) {}
                return { ok: false, msg: (jr && jr.msg) || 'Java 安装失败' };
            }
            prog.module(100, 'Java 安装完成');
        }
        let dlCum = 0;
        const nativeJarList = [];
        const libState = { total: 0, done: 0, started: false };
        const downloadLibsConcurrent = async (arr) => {
            if (!arr || !Array.isArray(arr) || !arr.length) return;
            const tasks = [];
            for (let i = 0; i < arr.length; i++) {
                const lib = arr[i] || {};
                let rel = '';
                let urls = [];
                let expSize = 0;
                let expSha1 = '';
                const art = lib.downloads && lib.downloads.artifact;
                if (art && art.path && art.url && !/lzma$/.test(art.path)) {
                    rel = art.path;
                    expSize = art.size || 0;
                    expSha1 = art.sha1 || '';
                    urls = ['https://bmclapi2.bangbang93.com/maven/' + rel, 'https://maven.aliyun.com/repository/public/' + rel, art.url];
                } else if (lib.name && !(lib.natives && lib.downloads && lib.downloads.classifiers && !(lib.downloads.artifact && lib.downloads.artifact.path)) && !/lzma$/.test(String(lib.name))) {
                    const parts = String(lib.name).split(':');
                    if (parts.length >= 3) {
                        const grp = parts[0].replace(/\./g, '/');
                        const artN = parts[1];
                        const ver = parts[2];
                        const cls = parts.length >= 4 && parts[3] ? '-' + parts[3] : '';
                        rel = grp + '/' + artN + '/' + ver + '/' + artN + '-' + ver + cls + '.jar';
                        const base = String(lib.url || 'https://libraries.minecraft.net/').replace(/\/+$/, '');
                        urls = ['https://bmclapi2.bangbang93.com/maven/' + rel, 'https://maven.aliyun.com/repository/public/' + rel, base + '/' + rel];
                    }
                }
                const nspNet = lib.downloads && lib.downloads.classifiers ? Object.keys(lib.downloads.classifiers).filter((k) => k.indexOf('natives-windows') === 0) : [];
                for (let c = 0; c < nspNet.length; c++) {
                    const cl = lib.downloads.classifiers[nspNet[c]];
                    if (!cl || !cl.path || !cl.url) continue;
                    const cdest = path.join(librariesRoot, cl.path);
                    let okEx = false;
                    try { okEx = await mcVerifyFile(cdest, cl.size, cl.sha1); } catch (e) {}
                    if (okEx) { if (nativeJarList.indexOf(cdest) < 0) nativeJarList.push(cdest); continue; }
                    try { if (fs.existsSync(cdest)) fs.unlinkSync(cdest); fs.mkdirSync(path.dirname(cdest), { recursive: true }); } catch (e) {}
                    tasks.push({ rel: cl.path, urls: ['https://bmclapi2.bangbang93.com/maven/' + cl.path, 'https://maven.aliyun.com/repository/public/' + cl.path, cl.url], dest: cdest, size: cl.size || 0, sha1: cl.sha1 || '' });
                    if (nativeJarList.indexOf(cdest) < 0) nativeJarList.push(cdest);
                }
                if (!rel) continue;
                const dest = path.join(librariesRoot, rel);
                let okEx2 = false;
                try { okEx2 = await mcVerifyFile(dest, expSize, expSha1); } catch (e) {}
                if (okEx2) continue;
                try { if (fs.existsSync(dest)) fs.unlinkSync(dest); fs.mkdirSync(path.dirname(dest), { recursive: true }); } catch (e) {}
                tasks.push({ rel, urls, dest, size: expSize, sha1: expSha1 });
            }
            if (!tasks.length) return;
            libState.total += tasks.length;
            if (!libState.started) {
                libState.started = true;
                prog.stage('下载库文件', 45, '0/' + libState.total);
            }
            let cursor = 0;
            const runner = async () => {
                while (cursor < tasks.length) {
                    if (abortSignal.aborted) break;
                    const t = tasks[cursor++];
                    console.log('[lib-dl] 开始', libState.done + 1, '/', libState.total, t.rel);
                    let ld = null;
                    for (let rtry = 0; rtry < 3; rtry++) {
                        if (abortSignal && abortSignal.aborted) break;
                        ld = null;
                        for (var uiX = 0; uiX < t.urls.length && !(ld && ld.ok) && !abortSignal.aborted; uiX++) {
                            try { ld = await mcDownloadStream(t.urls[uiX], t.dest, (p) => { prog.file(t.rel, p); }, t.rel, abortSignal, 60000); } catch (eX) { ld = null; }
                            if (ld && ld.ok) {
                                const good = await mcVerifyFile(t.dest, t.size, t.sha1);
                                if (!good) { try { if (fs.existsSync(t.dest)) fs.unlinkSync(t.dest); } catch (x) {} ld = { ok: false, error: '文件校验失败(大小/SHA1 不符)' }; }
                            }
                        }
                        if ((ld && ld.ok) || (abortSignal && abortSignal.aborted)) break;
                        console.warn('[lib-dl] 失败重试', rtry + 1, t.rel, '->', ld && ld.error);
                        if (rtry < 2) {
                            try { if (fs.existsSync(t.dest)) fs.unlinkSync(t.dest); } catch (x) {}
                            await new Promise((r) => setTimeout(r, 800));
                        }
                    }
                    if (ld && ld.ok) {
                        console.log('[lib-dl] 成功', t.rel, (ld.bytes || 0), 'bytes');
                        libState.done++;
                        prog.module(Math.min(100, Math.round(libState.done / Math.max(1, libState.total) * 100)), libState.done + '/' + libState.total);
                        prog.file(t.rel, 100);
                    } else {
                        console.error('[lib-dl] 最终失败', t.rel, '->', ld && ld.error);
                        try { if (fs.existsSync(t.dest)) fs.unlinkSync(t.dest); } catch (x) {}
                        failLibs.push(t.rel + ' (' + (ld && ld.error || '未知错误') + ')');
                        libState.done++;
                        prog.module(Math.min(100, Math.round(libState.done / Math.max(1, libState.total) * 100)), libState.done + '/' + libState.total);
                        prog.file(t.rel, 100);
                    }
                }
            };
            const n = Math.max(1, Math.min(mcGetConcurrency(), tasks.length));
            await Promise.all(Array.from({ length: n }, runner));
        };
        // 1. 拉取版本清单
        prog.stage('获取版本配置', 3, '拉取版本清单');
        let mJson = null;
        try { mJson = await mlaFetchManifest(); } catch (e) {}
        if (!mJson) return { ok: false, msg: '版本清单下载失败（请检查网络）' };
        const vrow = ((mJson && mJson.versions) || []).find((x) => x && x.id === gameVersion);
        if (!vrow || !vrow.url) return { ok: false, msg: '未能找到版本 ' + gameVersion };
        // 2. 下载原版版本 json 与客户端 jar（国内镜像优先，官方兜底+限时切换）
        prog.module(20, '拉取版本 JSON');
        let cfg = null;
        try {
            cfg = await mlaRaceFetch([
                'https://bmclapi2.bangbang93.com/version/' + encodeURIComponent(vrow.id) + '/json',
                vrow.url
            ], 0, abortSignal);
        } catch (e) { return { ok: false, msg: '版本详情下载失败' }; }
        if (!cfg || typeof cfg !== 'object') return { ok: false, msg: '版本详情数据异常' };
        const jarUrl = cfg && cfg.downloads && cfg.downloads.client && cfg.downloads.client.url;
        if (!jarUrl) return { ok: false, msg: '版本配置缺少客户端 jar' };
        const jarPath = path.join(versionsRoot, name + '.jar');
        const jarSrcs = [
            'https://bmclapi2.bangbang93.com/version/' + encodeURIComponent(vrow.id) + '/client',
            jarUrl
        ];
        console.log('[jar-dl] 主客户端 jar 下载源:', JSON.stringify(jarSrcs, null, 2));
        prog.stage('下载客户端 JAR', 7, '0%');
        const jarProg = (p) => { prog.module(p, Math.round(p) + '%'); prog.file(name + '.jar', p); };
        let dl = null;
        for (let jt = 0; jt < 2 && !(abortSignal && abortSignal.aborted); jt++) {
            dl = await mcRaceDownloadStream(jarSrcs, jarPath, jarProg, name + '.jar', abortSignal);
            if (dl && dl.ok) {
                const good = await mcVerifyFile(jarPath, cfg.downloads.client.size, cfg.downloads.client.sha1);
                if (!good) { try { if (fs.existsSync(jarPath)) fs.unlinkSync(jarPath); } catch (x) {} dl = { ok: false, error: 'jar 校验失败(大小/SHA1 不符)' }; }
            }
            if (dl && dl.ok) break;
        }
        if (!dl || !dl.ok) { try { if (fs.existsSync(jarPath)) fs.unlinkSync(jarPath); } catch (x) {} return { ok: false, msg: '客户端 jar 下载失败：' + ((dl && dl.error) || '未知错误') }; }
        prog.module(100, '已下载');
        // 3. 写入版本 json（id 改为实例名）
        const jsonPath = path.join(versionsRoot, name + '.json');
        if (cfg && typeof cfg === 'object') cfg.id = name;
        fs.writeFileSync(jsonPath, JSON.stringify(cfg));
        // 4. loader 处理
        if (loader && loader !== 'vanilla') {
            if (loader === 'fabric' || loader === 'quilt') {
                prog.stage('配置 ' + loader, 10, '获取 loader profile');
                const base = loader === 'fabric' ? 'https://meta.fabricmc.net/v2/versions/loader/' : 'https://meta.quiltmc.org/v3/versions/loader/';
                let lArr = null;
                try {
                    lArr = await mlaRaceFetch([
                        loader === 'fabric' ? 'https://bmclapi2.bangbang93.com/fabric-meta/v2/versions/loader/' + encodeURIComponent(gameVersion) : null,
                        base + encodeURIComponent(gameVersion)
                    ].filter(Boolean), 0, abortSignal);
                } catch (e) { return { ok: false, msg: loader + ' loader 信息获取失败（网络异常）' }; }
                const first0 = (Array.isArray(lArr) && lArr[0]) ? lArr[0] : null;
                let first = first0;
                if (loaderVersion && Array.isArray(lArr)) {
                    const w = lArr.find(x => x && x.loader && String(x.loader.version) === loaderVersion) || null;
                    if (w) first = w;
                }
                if (!first || !first.loader || !first.loader.version) return { ok: false, msg: loader + ' 无可用版本' };
                const ldv = encodeURIComponent(first.loader.version);
                const iv = (first.intermediary && first.intermediary.version) ? encodeURIComponent(first.intermediary.version) : encodeURIComponent(gameVersion);
                const profBase = loader === 'fabric'
                    ? base + encodeURIComponent(gameVersion) + '/' + ldv + '/' + iv
                    : base + encodeURIComponent(gameVersion) + '/' + ldv;
                let prof = null;
                try {
                    prof = await mlaRaceFetch([
                        loader === 'fabric' ? 'https://bmclapi2.bangbang93.com/fabric-meta/v2/versions/loader/' + encodeURIComponent(gameVersion) + '/' + ldv + '/' + iv + '/profile/json' : null,
                        loader === 'fabric' ? 'https://bmclapi2.bangbang93.com/fabric-meta/v2/versions/loader/' + encodeURIComponent(gameVersion) + '/' + ldv + '/profile/json' : null,
                        base + encodeURIComponent(gameVersion) + '/' + ldv + '/profile/json',
                        profBase + '/profile/json'
                    ].filter(Boolean), 0, abortSignal);
                } catch (e) { return { ok: false, msg: loader + ' profile 获取失败（网络异常）' }; }
                if (!prof || typeof prof !== 'object') return { ok: false, msg: loader + ' profile 数据异常' };
                // 合并 vanilla 库与 loader profile 库（Fabric profile 不含原版库），保证 classpath 完整
                // 按 group:artifact[:classifier] 去重；loader profile 的库覆盖原版同坐标库（例如 ASM 版本），避免启动时报 duplicate classes
                const libKeyOf = (l) => {
                    const nm = (l && typeof l.name === 'string') ? l.name.trim() : '';
                    if (nm) {
                        const p = nm.split(':');
                        if (p.length >= 2) return p[0] + ':' + p[1] + ':' + (p[3] || '');
                        return nm;
                    }
                    const ap = l && l.downloads && l.downloads.artifact && l.downloads.artifact.path;
                    return ap ? String(ap) : '';
                };
                const libMap = new Map();
                const mergeLibs = (arr, override) => {
                    const src = (arr && Array.isArray(arr)) ? arr : [];
                    for (let i = 0; i < src.length; i++) {
                        const l = src[i];
                        if (!l || typeof l !== 'object') continue;
                        const key = libKeyOf(l);
                        if (!key) continue;
                        if (!libMap.has(key) || override) libMap.set(key, l);
                    }
                };
                mergeLibs(cfg.libraries, false);
                if (prof && typeof prof === 'object') {
                    mergeLibs(prof.libraries, true);
                }
                const libs = [];
                libMap.forEach(function (v) { libs.push(v); });
                if (prof && typeof prof === 'object') {
                    prof.id = name;
                    if (!prof.assets && cfg.assets) prof.assets = cfg.assets;
                    if (!prof.javaVersion && cfg.javaVersion) prof.javaVersion = cfg.javaVersion;
                    prof.libraries = libs;
                    fs.writeFileSync(jsonPath, JSON.stringify(prof));
                }
                if (!libs.length) {
                    try { fs.rmSync(versionsRoot, { recursive: true, force: true }); } catch (x) {}
                    return { ok: false, msg: '版本配置未包含任何库文件（网络协议可能变动）' };
                }
                prog.module(100, '配置完成');
                await downloadLibsConcurrent(libs);
            } else if (loader === 'neoforge') {
                prog.stage('配置 NeoForge', 10, '解析版本信息');
                const cleanNeo = () => { try { fs.rmSync(versionsRoot, { recursive: true, force: true }); } catch (e) {} };
                let neoVer = '';
                try {
                    let nRes = null;
                    for (const nu of ['https://bmclapi2.bangbang93.com/maven/net/neoforged/neoforge/maven-metadata.xml', 'https://maven.neoforged.net/releases/net/neoforged/neoforge/maven-metadata.xml']) {
                        for (let nt = 0; nt < 3 && !nRes && !(abortSignal && abortSignal.aborted); nt++) {
                            try {
                                nRes = await fetch(nu, { headers: { 'User-Agent': 'nulauncher/1.0' }, signal: AbortSignal.timeout(15000) });
                                if (nRes && nRes.ok) break;
                                nRes = null;
                            } catch (e) { console.warn('[neo-install] 版本源访问失败(' + (nt + 1) + '/3):', nu, (e && e.message) || e); }
                        }
                        if (nRes && nRes.ok) break;
                    }
                    if (nRes && nRes.ok) {
                        const nTxt = await nRes.text();
                        const nVs = [];
                        const nRe = /<version>([^<]+)<\/version>/g;
                        let nm;
                        while ((nm = nRe.exec(nTxt))) nVs.push(nm[1]);
                        for (let ni = 0; ni < nVs.length; ni++) {
                            const nv = nVs[ni];
                            if (loaderVersion && nv === loaderVersion) { neoVer = nv; break; }
                            if (nv.indexOf(gameVersion + '-') === 0 || mlaNeoGameVer(nv) === gameVersion) {
                                if (!neoVer || mlaNeoGt(nv, neoVer)) neoVer = nv;
                            }
                        }
                    }
                } catch (e) { console.warn('[neo-install] 版本解析异常:', e && e.message); }
                console.log('[neo-install] gameVersion=' + gameVersion + ' -> 选定版本 ' + (neoVer || '(无)'));
                if (!neoVer) { cleanNeo(); return { ok: false, msg: 'NeoForge 无 ' + gameVersion + ' 的可用版本（网络异常或源不可用）' }; }
                prog.module(40, '获取 NeoForge 配置');
                let prof = null;
                try {
                    prof = await mlaRaceFetch([
                        'https://launcher-meta.modrinth.com/neo/v0/versions/' + encodeURIComponent(neoVer) + '.json'
                    ], 15000, abortSignal);
                } catch (e) { cleanNeo(); return { ok: false, msg: 'NeoForge 配置获取失败（网络异常）' }; }
                if (!prof || typeof prof !== 'object') { cleanNeo(); return { ok: false, msg: 'NeoForge 配置数据异常' }; }
                const libs = [];
                const seenKeys = new Set();
                const mergeLibs = (arr) => {
                    const src = (arr && Array.isArray(arr)) ? arr : [];
                    for (let i = 0; i < src.length; i++) {
                        const l = src[i];
                        if (!l || typeof l !== 'object') continue;
                        const key = l.name || (l.downloads && l.downloads.artifact && l.downloads.artifact.path) || '';
                        if (!key || seenKeys.has(key)) continue;
                        seenKeys.add(key);
                        libs.push(l);
                    }
                };
                mergeLibs(cfg.libraries);
                mergeLibs(prof.libraries);
                prof.id = name;
                if (!prof.assets && cfg.assets) prof.assets = cfg.assets;
                if (!prof.assetIndex && cfg.assetIndex) prof.assetIndex = cfg.assetIndex;
                if (!prof.mainClass && cfg.mainClass) prof.mainClass = cfg.mainClass;
                if (!prof.arguments && cfg.arguments) prof.arguments = cfg.arguments;
                if (!prof.javaVersion && cfg.javaVersion) prof.javaVersion = cfg.javaVersion;
                prof.libraries = libs;
                fs.writeFileSync(jsonPath, JSON.stringify(prof));
                if (!libs.length) { cleanNeo(); return { ok: false, msg: '版本配置未包含任何库文件（网络协议可能变动）' }; }
                prog.module(100, '配置完成');
                await downloadLibsConcurrent(libs);
                if (!abortSignal || !abortSignal.aborted) {
                    try {
                        const fx = (libs || []).find(lb => /installer-extracts/.test(lb.name || ''));
                        if (fx && prof.data && prof.data.PATCHED && prof.data.BINPATCH) {
                            const libsRoot = path.join(folderPath, 'libraries');
                            const parseName = (n) => { const p = String(n).replace(/^\[|\]$/g, '').split(':'); return { g: p[0], a: p[1], v: p[2], c: (p[3] || '').replace('@lzma', '') }; };
                            const bin = parseName(prof.data.BINPATCH.client || prof.data.BINPATCH);
                            const binRel = bin.g.replace(/\./g, '/') + '/' + bin.a + '/' + bin.v + '/' + bin.a + '-' + bin.v + '-' + bin.c + '.lzma';
                            const binFile = path.join(libsRoot, binRel);
                            if (!fs.existsSync(binFile)) {
                                console.log('[neo-bpatch] lzma 下载开始:', binRel);
                                const dlLzma = async (u) => {
                                    const r = await Promise.race([
                                        mcDownloadStream(u, binFile, null, binRel, abortSignal, 25000),
                                        new Promise((r2) => setTimeout(() => r2({ ok: false, error: '总超时25s' }), 25000))
                                    ]);
                                    console.log('[neo-bpatch] lzma 源结果:', u, r.ok, r.error || '');
                                    return r;
                                };
                                let bdl = null;
                                const lzSrcs = [String(fx.url || '').replace(/\/$/, '') + '/' + binRel, 'https://maven.aliyun.com/repository/public/' + binRel];
                                if (!abortSignal || !abortSignal.aborted) {
                                    for (var lzi = 0; lzi < lzSrcs.length && !(bdl && bdl.ok); lzi++) bdl = await dlLzma(lzSrcs[lzi]);
                                }
                                if (bdl && bdl.ok) console.log('[neo-bpatch] lzma 下载成功:', binRel);
                                else if (!(abortSignal && abortSignal.aborted)) console.error('[neo-bpatch] lzma 下载失败:', binRel, bdl && bdl.error);
                            }
                            if (fs.existsSync(binFile)) {
                                const pat = parseName(prof.data.PATCHED.client || prof.data.PATCHED);
                                const patRel = pat.g.replace(/\./g, '/') + '/' + pat.a + '/' + pat.v + '/' + pat.a + '-' + pat.v + '.jar';
                                const patFile = path.join(libsRoot, patRel);
                                if (!fs.existsSync(patFile)) {
                                    const needJb = async () => {
                                        let jh = (process.env.JAVA_HOME || process.env.JRE_HOME || '');
                                        if (jh && fs.existsSync(path.join(jh, 'bin', 'java.exe'))) return path.join(jh, 'bin', 'java.exe');
                                        const jl = await mcScanJavaFromRegistry();
                                        if (jl && jl.length) return path.join(jl[0].home, 'bin', 'java.exe');
                                        return 'java';
                                    };
                                    const jb = await needJb();
                                    let itVer = '4.0.17';
                                    try {
                                        const il = (libs || []).find(lb => /installertools/i.test(String(lb.name || '')) && String(lb.name || '').split(':').length >= 3);
                                        if (il) itVer = String(il.name).split(':')[2];
                                    } catch (e) {}
                                    const itjRel = 'net/neoforged/installertools/installertools/' + itVer + '/installertools-' + itVer + '-fatjar.jar';
                                    const itj = path.join(libsRoot, itjRel);
                                    if (!fs.existsSync(itj)) {
                                        console.log('[neo-bpatch] installertools fatjar 缺失，尝试下载... ver=' + itVer);
                                        let itOk = null;
                                        const itSrcs = ['https://maven.neoforged.net/releases/' + itjRel, 'https://maven.aliyun.com/repository/public/' + itjRel, 'https://bmclapi2.bangbang93.com/maven/' + itjRel];
                                        for (let ii = 0; ii < itSrcs.length && !(itOk && itOk.ok) && !(abortSignal && abortSignal.aborted); ii++) {
                                            try { itOk = await mcDownloadStream(itSrcs[ii], itj, null, itjRel, abortSignal, 90000); } catch (e2) { itOk = null; }
                                        }
                                        if (itOk && itOk.ok) console.log('[neo-bpatch] installertools fatjar 下载成功');
                                        else console.error('[neo-bpatch] installertools fatjar 下载失败:', itOk && itOk.error);
                                    }
                                    if (fs.existsSync(itj)) {
                                        const proc = (prof.processors || []).find(p => /PROCESS_MINECRAFT_JAR/.test(JSON.stringify(p)));
                                        if (proc) {
                                            const argMap = { '{ROOT}': folderPath, '{LIBRARY_DIR}': libsRoot, '{MINECRAFT_JAR}': path.join(versionsRoot, name + '.jar'), '{BINPATCH}': binFile, '{PATCHED}': patFile };
                                            const aargs = (proc.args || []).map(a => { let s = String(a); for (const k in argMap) s = s.split(k).join(argMap[k]); return s; });
                                            console.log('[neo-bpatch] 启动 installertools: java', ['-cp', itj, 'net.neoforged.installertools.ConsoleTool'].concat(aargs).join(' '));
                                            await new Promise((res, rej) => {
                                                const hc = spawn(jb, ['-cp', itj, 'net.neoforged.installertools.ConsoleTool'].concat(aargs), { windowsHide: true });
                                                let cerr = '';
                                                let done = false;
                                                const timer = setTimeout(() => {
                                                    if (done) return;
                                                    done = true;
                                                    try { hc.kill(); } catch (e) {}
                                                    rej(new Error('installertools 执行超时(120s): ' + (cerr || '无输出')));
                                                }, 120000);
                                                hc.on('error', (e) => { if (!done) { done = true; clearTimeout(timer); rej(e); } });
                                                hc.stdout && hc.stdout.on('data', d => { const s = String(d); if (!done) console.log('[neo-bpatch:out]', s.trim()); });
                                                hc.stderr && hc.stderr.on('data', d => { const s = String(d); cerr += s; if (!done) console.error('[neo-bpatch:err]', s.trim()); });
                                                hc.on('close', (code) => {
                                                    if (done) return;
                                                    done = true;
                                                    clearTimeout(timer);
                                                    code === 0 ? res() : rej(new Error('installertools 退出码 ' + code + ': ' + cerr));
                                                });
                                            });
                                            if (fs.existsSync(patFile) && libs.every(lb => !/minecraft-client-patched/.test(lb.name || ''))) {
                                        libs.push({ name: 'net.neoforged:minecraft-client-patched:' + pat.v, downloads: { artifact: { path: patRel } } });
                                        try {
                                            prof.libraries = libs;
                                            fs.writeFileSync(jsonPath, JSON.stringify(prof));
                                        } catch (we) { console.warn('[neo-bpatch] 写回 json 失败:', we && we.message); }
                                    }
                                        }
                                    }
                                }
                            }
                        }
                    } catch (neoErr) { console.log('[neo-processor]', neoErr && neoErr.message); }
                }
            } else if (loader === 'forge') {
                try {
                    await installForge({
                        gameVersion: gameVersion,
                        loaderVersion: loaderVersion,
                        folderPath: folderPath,
                        versionsRoot: versionsRoot,
                        librariesRoot: librariesRoot,
                        name: name,
                        vanillaCfg: cfg,
                        jarPath: jarPath,
                        jsonPath: jsonPath,
                        abortSignal: abortSignal,
                        prog: prog,
                        mcDownloadStream: mcDownloadStream,
                        mcRaceDownloadStream: mcRaceDownloadStream,
                        mcVerifyFile: mcVerifyFile,
                        mcFileSha1Hex: mcFileSha1Hex,
                        downloadLibsConcurrent: downloadLibsConcurrent,
                        mcScanJavaFromRegistry: mcScanJavaFromRegistry,
                        failLibs: failLibs
                    });
                } catch (forgeErr) {
                    console.warn('[forge-install] 失败:', (forgeErr && forgeErr.message) || forgeErr);
                    try { fs.rmSync(versionsRoot, { recursive: true, force: true }); } catch (x) {}
                    return { ok: false, msg: 'Forge 安装失败：' + ((forgeErr && forgeErr.message) || '未知错误') };
                }
            } else {
                try { fs.rmSync(versionsRoot, { recursive: true, force: true }); } catch (e) {}
                return { ok: false, msg: loader + ' 暂不支持自动安装，请手动创建' };
            }
        }
        // 原版/其他：确保 vanilla 库也已下载（loader 分支已合并下载）
        const vLibs = (cfg && Array.isArray(cfg.libraries)) ? cfg.libraries : [];
        await downloadLibsConcurrent(vLibs);
        // 5. 解压 natives 到 libraries/natives/<实例名>（旧版本 LWJGL2 需要）
        if (nativeJarList.length) {
            const ndir = path.join(librariesRoot, 'natives', name);
            try { fs.mkdirSync(ndir, { recursive: true }); } catch (e) {}
            for (const jf of nativeJarList) {
                if (!fs.existsSync(jf)) continue;
                try { await mcExtractZip(jf, ndir); } catch (e) { console.warn('[natives] 解压失败:', path.basename(jf), (e && e.message) || e); }
            }
            console.log('[natives] 已解压', nativeJarList.length, '个 natives jar ->', ndir);
        }
        if (abortSignal && abortSignal.aborted) {
            try { fs.rmSync(versionsRoot, { recursive: true, force: true }); } catch (x) {}
            return { ok: false, msg: '已取消，实例已清理' };
        }
        // 6. assets 客户端资源下载：共享到 .minecraft/assets，按大小+SHA1校验，避免每个实例重复下载
        {
            const assetsRoot = path.join(folderPath, 'assets');
            prog.stage('下载资源文件', loader === 'forge' ? 30 : 35, '获取资源索引');
            const aIdx = cfg && cfg.assetIndex && typeof cfg.assetIndex === 'object' ? cfg.assetIndex : null;
            const aStream = aIdx && aIdx.id ? String(aIdx.id) : (cfg && cfg.assets ? String(cfg.assets) : '');
            if (aStream) {
                const idxDir = path.join(assetsRoot, 'indexes');
                const idxFile = path.join(idxDir, aStream + '.json');
                let aObj = null;
                try { fs.mkdirSync(idxDir, { recursive: true }); aObj = JSON.parse(fs.readFileSync(idxFile, 'utf-8')); } catch (e) { aObj = null; }
                if (!aObj) {
                    try {
                        prog.file('assets/indexes/' + aStream + '.json', 0);
                        const idxUrls = [];
                        const rawIdxUrl = (aIdx && aIdx.url) ? String(aIdx.url) : '';
                        if (rawIdxUrl) {
                            const mu = rawIdxUrl.replace(/^https?:\/\/(launchermeta|piston-meta)\.mojang\.com\//, 'https://bmclapi2.bangbang93.com/');
                            if (mu !== rawIdxUrl) idxUrls.push(mu);
                            idxUrls.push(rawIdxUrl);
                            const pm = rawIdxUrl.replace(/^https?:\/\/launchermeta\.mojang\.com\//, 'https://piston-meta.mojang.com/');
                            if (pm !== rawIdxUrl) idxUrls.push(pm);
                        }
                        idxUrls.push('https://bmclapi2.bangbang93.com/assets/indexes/' + aStream + '.json');
                        idxUrls.push('https://piston-meta.mojang.com/mc/assets/' + aStream + '.json');
                        const uniqIdxUrls = idxUrls.filter(function (u, i, arr) { return u && arr.indexOf(u) === i; });
                        const ires = await mlaRaceFetch(uniqIdxUrls, 15000);
                        if (ires && typeof ires === 'object' && ires.objects) { fs.writeFileSync(idxFile, JSON.stringify(ires)); aObj = ires; }
                    } catch (e) { console.warn('[assets] 索引下载失败:', aStream, e && e.message); }
                }
                if (aObj && aObj.objects && typeof aObj.objects === 'object') {
                    const objDir = path.join(assetsRoot, 'objects');
                    const oList = [];
                    const kList = Object.keys(aObj.objects);
                    for (let i = 0; i < kList.length; i++) {
                        const o = aObj.objects[kList[i]] || {};
                        if (!o || !o.hash) continue;
                        const h2 = String(o.hash).slice(0, 2);
                        const dest = path.join(objDir, h2, String(o.hash));
                        let okEx = false;
                        try { okEx = await mcVerifyFile(dest, o.size, o.hash); } catch (e) {}
                        if (okEx) continue;
                        try { if (fs.existsSync(dest)) fs.unlinkSync(dest); fs.mkdirSync(path.dirname(dest), { recursive: true }); } catch (e) {}
                        oList.push({ rel: kList[i], urls: ['https://bmclapi2.bangbang93.com/assets/' + h2 + '/' + o.hash, 'https://resources.download.minecraft.net/' + h2 + '/' + o.hash], dest, size: o.size || 0, sha1: o.hash });
                    }
                    console.log('[assets] 需要下载对象文件:', oList.length, '/', kList.length);
                    if (oList.length) {
                        let adone = 0;
                        const ab = oList.length;
                        prog.module(0, '0/' + ab);
                        let cursor = 0;
                        const runner = async () => {
                            while (cursor < oList.length) {
                                if (abortSignal.aborted) break;
                                const t = oList[cursor++];
                                let ld = null;
                                for (let rtry = 0; rtry < 3; rtry++) {
                                    if (abortSignal.aborted) break;
                                    ld = await mcRaceDownloadStream(t.urls, t.dest, (p) => { prog.file(t.rel, p); }, t.rel, abortSignal);
                                    if (ld && ld.ok) {
                                        const good = await mcVerifyFile(t.dest, t.size, t.sha1);
                                        if (!good) { try { if (fs.existsSync(t.dest)) fs.unlinkSync(t.dest); } catch (x) {} ld = { ok: false, error: '资源校验失败(HASH/大小)' }; }
                                    }
                                    if (ld && ld.ok) break;
                                    if (rtry < 2) { try { if (fs.existsSync(t.dest)) fs.unlinkSync(t.dest); } catch (x) {} await new Promise((r) => setTimeout(r, 800)); }
                                }
                                if (ld && ld.ok) {
                                    adone++;
                                    prog.module(Math.min(100, Math.round(adone / ab * 100)), adone + '/' + ab);
                                    prog.file(t.rel, 100);
                                } else {
                                    console.error('[assets] 失败', t.rel, ld && ld.error);
                                    try { if (fs.existsSync(t.dest)) fs.unlinkSync(t.dest); } catch (x) {}
                                    failLibs.push(t.rel);
                                    adone++;
                                    prog.module(Math.min(100, Math.round(adone / ab * 100)), adone + '/' + ab);
                                    prog.file(t.rel, 100);
                                }
                            }
                        };
                        const W = Math.max(1, Math.min(mcGetConcurrency(), oList.length));
                        await Promise.all(new Array(W).fill(0).map(() => runner()));
                    } else {
                        prog.module(100, '资源已完整');
                    }
                    if (aObj.map_to_resources || aObj.virtual) {
                        const resDir = path.join(versionsRoot, 'resources');
                        let nCopy = 0;
                        try { nCopy = mcMapLegacyResources(assetsRoot, aObj, resDir); } catch (e) {}
                        console.log('[assets] 旧版资源已映射到实例 resources:', nCopy, '个文件 ->', resDir);
                    }
                }
            } else {
                prog.module(100, '无资源索引');
            }
        }
        if (failLibs.length) {
            console.error('[mc-create] 下载失败文件:', failLibs.slice(0, 10).join('；'), failLibs.length > 10 ? '...' : '');
            try { fs.rmSync(versionsRoot, { recursive: true, force: true }); } catch (e2) {}
            mcCreateAbort = null;
            return { ok: false, msg: '实例创建失败：' + failLibs.length + '个文件下载失败，已自动删除残缺实例' };
        }
        if (manualJavaHome) mcSetInstanceJava(folderPath, name, manualJavaHome);
        prog.finish(true, '实例 ' + name + ' 安装完成');
        mcCreateAbort = null;
        return { ok: true, msg: '实例 ' + name + ' 创建完成' };
    } catch (e) {
        console.error('[mc-create-instance] 异常:', e && e.message);
        try { fs.rmSync(versionsRoot, { recursive: true, force: true }); } catch (x) {}
        return { ok: false, msg: '创建实例异常，已自动删除残缺实例：' + ((e && e.message) || '未知错误') };
    } finally {
        if (abortSignal && abortSignal.aborted && versionsRoot) {
            try { fs.rmSync(versionsRoot, { recursive: true, force: true }); } catch (x) {}
        }
        if (abortSignal && abortSignal.aborted) mcCreateAbort = null;
    }
});

// ==================== Minecraft 运行中实例管理 ====================
const mcRunningFile = path.join(app.getPath('userData'), 'mc-running.json');
const mcLogDir = path.join(app.getPath('userData'), 'mc-logs');
const mcRunning = new Map(); // key: folder|versionId
const mcLastExit = new Map(); // key -> { code, at }

function mcRunKey(folder, vid) { return String(folder) + '|' + String(vid); }
function mcSaveRunning() {
    try {
        const arr = [];
        mcRunning.forEach(function (x) {
            arr.push({ key: x.key, pid: x.pid, folder: x.folder, versionId: x.versionId, startedAt: x.startedAt, logFile: x.logFile, username: x.username || '' });
        });
        fs.mkdirSync(path.dirname(mcRunningFile), { recursive: true });
        fs.writeFileSync(mcRunningFile, JSON.stringify(arr, null, 2));
    } catch (e) {}
}
function mcPidAlive(pid) {
    const n = Number(pid);
    if (!n || n <= 0) return false;
    try { process.kill(n, 0); return true; } catch (e) { return !!(e && e.code === 'EPERM'); }
}
function mcBroadcastRunning() {
    try {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('mc-running-changed');
    } catch (e) {}
}
function mcGetProcessCmdline(pid) {
    return new Promise(function (resolve) {
        try {
            const { execFile } = require('child_process');
            execFile('powershell', ['-NoProfile', '-Command', "$p=Get-CimInstance Win32_Process -Filter 'ProcessId=" + Number(pid) + "'; if($p){$p.CommandLine}"],
                { timeout: 3000, windowsHide: true, encoding: 'utf8' }, function (err, stdout) {
                    resolve(err ? '' : String(stdout || '').trim());
                });
        } catch (e) { resolve(''); }
    });
}
async function mcHydrateRunning() {
    try {
        const arr = JSON.parse(fs.readFileSync(mcRunningFile, 'utf-8'));
        if (Array.isArray(arr)) {
            for (const rec of arr) {
                if (!rec || !rec.key || !rec.pid) continue;
                if (!mcPidAlive(rec.pid)) continue;
                if (rec.versionId) {
                    const cmd = await mcGetProcessCmdline(rec.pid);
                    if (cmd && cmd.toLowerCase().indexOf(('--version ' + rec.versionId).toLowerCase()) < 0) continue;
                }
                mcRunning.set(rec.key, { key: rec.key, pid: rec.pid, folder: rec.folder, versionId: rec.versionId, startedAt: rec.startedAt, logFile: rec.logFile, username: rec.username || '' });
            }
        }
    } catch (e) {}
    mcSaveRunning();
    mcBroadcastRunning();
    const t = setInterval(function () {
        let changed = false;
        mcRunning.forEach(function (rec, key) {
            if (!rec.proc && !mcPidAlive(rec.pid)) { mcRunning.delete(key); changed = true; }
        });
        if (changed) { mcSaveRunning(); mcBroadcastRunning(); }
    }, 3000);
    if (t && t.unref) t.unref();
}
mcHydrateRunning();

ipcMain.handle('mc-running-list', async () => {
    const out = [];
    mcRunning.forEach(function (rec, key) {
        if (!rec.proc && !mcPidAlive(rec.pid)) { mcRunning.delete(key); return; }
        out.push({ key: rec.key, pid: rec.pid, folder: rec.folder, versionId: rec.versionId, startedAt: rec.startedAt, logFile: rec.logFile, username: rec.username || '' });
    });
    return out;
});

ipcMain.handle('mc-stop-instance', async (event, payload) => {
    try {
        const key = payload && payload.key ? String(payload.key) : '';
        const rec = key ? mcRunning.get(key) : null;
        if (!rec || !rec.pid) return { ok: false, msg: '未找到正在运行的实例' };
        await new Promise(function (resolve) {
            try {
                const cpSpawn = require('child_process').spawn;
                const p = cpSpawn('taskkill', ['/PID', String(rec.pid), '/T', '/F'], { windowsHide: true });
                p.on('exit', function () { resolve(); });
                p.on('error', function () { resolve(); });
            } catch (e) { resolve(); }
        });
        mcLastExit.set(key, { code: -9, at: Date.now() });
        mcRunning.delete(key);
        mcSaveRunning();
        mcBroadcastRunning();
        return { ok: true };
    } catch (e) {
        return { ok: false, msg: String(e && e.message || e) };
    }
});

function mcDecodeLogBuf(buf) {
    try {
        const u8 = buf.toString('utf8');
        if (u8.indexOf('\uFFFD') < 0) return u8;
    } catch (e) {}
    try { return iconv.decode(buf, 'gbk'); } catch (e) { return buf.toString('utf8'); }
}
function mcCleanLogText(s) {
    return String(s || '').replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '').replace(/\x1b\[[0-9;?]*[ -\/]*[@-~]/g, '');
}

ipcMain.handle('mc-read-log', async (event, payload) => {
    try {
        const key = payload && payload.key ? String(payload.key) : '';
        const rec = key ? mcRunning.get(key) : null;
        const logFile = (rec && rec.logFile) || (payload && payload.logFile ? String(payload.logFile) : '');
        const exitInfo = key ? mcLastExit.get(key) : null;
        if (!logFile || !fs.existsSync(logFile)) {
            return { ok: false, text: '', nextOffset: 0, total: 0, running: !!rec, exited: !rec, exitCode: exitInfo ? exitInfo.code : null };
        }
        const st = fs.statSync(logFile);
        let offset = Number(payload && payload.offset);
        if (!isFinite(offset) || offset < 0) offset = 0;
        if (payload && payload.tail) {
            offset = Math.max(0, st.size - 512 * 1024);
            if (offset > 0) {
                try {
                    const pre = Buffer.alloc(256);
                    const f0 = fs.openSync(logFile, 'r');
                    let n = 0;
                    try { n = fs.readSync(f0, pre, 0, 256, offset); } finally { fs.closeSync(f0); }
                    const nl = pre.subarray(0, n).indexOf(0x0A);
                    if (nl >= 0) offset += nl + 1;
                } catch (e) {}
            }
        }
        if (offset > st.size) offset = 0;
        const len = Math.min(512 * 1024, st.size - offset);
        let text = '';
        let nextOffset = offset;
        if (len > 0) {
            const fd = fs.openSync(logFile, 'r');
            const buf = Buffer.alloc(len);
            let read = 0;
            try { read = fs.readSync(fd, buf, 0, len, offset); } finally { fs.closeSync(fd); }
            let end = read;
            if (offset + read < st.size) {
                const nl = buf.subarray(0, read).lastIndexOf(0x0A);
                if (nl >= 0) end = nl + 1;
            }
            if (end > 0) {
                text = mcCleanLogText(mcDecodeLogBuf(buf.subarray(0, end)));
                nextOffset = offset + end;
            }
        }
        return { ok: true, text: text, nextOffset: nextOffset, total: st.size, running: !!rec, exited: !rec && nextOffset >= st.size, exitCode: exitInfo ? exitInfo.code : null };
    } catch (e) {
        return { ok: false, text: '', nextOffset: 0, total: 0, running: false, exited: true, error: String(e && e.message || e) };
    }
});

ipcMain.handle('mc-launch-instance', async (event, payload) => {
    const { spawn } = require('child_process');
    try {
        const folderPath = payload && payload.folderPath ? String(payload.folderPath) : '';
        const versionId = payload && payload.versionId ? String(payload.versionId) : '';
        const username = payload && payload.username ? String(payload.username) : '';
        const isOnline = !!(payload && payload.isOnline);
        const profileId = payload && payload.profileId ? String(payload.profileId) : '';
        const accessToken = payload && payload.accessToken ? String(payload.accessToken) : '';
        if (!folderPath || !versionId || !username) return { ok: false, msg: '参数不完整' };
        const runKey = folderPath + '|' + versionId;
        if (mcRunning.has(runKey)) return { ok: false, msg: '该实例正在运行' };
        const jsonPath = path.join(folderPath, 'versions', versionId, versionId + '.json');
        if (!fs.existsSync(jsonPath)) return { ok: false, msg: '版本配置文件不存在: ' + jsonPath };
        let cfg;
        try { cfg = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')); }
        catch (e) { return { ok: false, msg: '版本配置解析失败' }; }
        const mainClass = cfg.mainClass || 'net.minecraft.client.main.Main';
        const assetIndex = cfg.assets || versionId;
        // 资源目录：优先实例隔离目录（若其中有对应 index），否则回退到 .minecraft/assets
        const instAssetsDir = path.join(folderPath, 'versions', versionId, 'assets');
        const rootAssetsDir = path.join(folderPath, 'assets');
        const assetsDir = fs.existsSync(path.join(instAssetsDir, 'indexes', assetIndex + '.json')) ? instAssetsDir : rootAssetsDir;
        const uuid = mcGetUuid(isOnline ? { id: profileId, name: username } : username, isOnline);
        const uuidDashed = String(uuid).replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
        const jarPath = path.join(folderPath, 'versions', versionId, versionId + '.jar');
        if (!fs.existsSync(jarPath)) return { ok: false, msg: '版本 jar 不存在: ' + jarPath };
        let gameDir = folderPath;
        try {
            const gvDir = path.join(folderPath, 'versions', versionId);
            if (fs.existsSync(gvDir)) {
                gameDir = gvDir;
                console.log('[mc-launch] 实例隔离布局, gameDir =', gameDir);
            }
        } catch (e) {}
        // 旧版（b1.x/a1.x/old_beta/old_alpha）：资源需按 pre-1.6 索引映射到 gameDir/resources，
        // 否则 launchwrapper 注入器读取 icons 失败、旧版客户端找不到 resources；--assetsDir 也指向该目录
        const isLegacyVer = String(cfg.type || '').toLowerCase() === 'old_beta' || String(cfg.type || '').toLowerCase() === 'old_alpha';
        const legacyResDir = path.join(gameDir, 'resources');
        let legacyReady = false;
        try { legacyReady = fs.existsSync(path.join(legacyResDir, 'icons', 'icon_16x16.png')); } catch (e) {}
        if (isLegacyVer && !legacyReady) {
            try {
                const idxId = (cfg.assetIndex && cfg.assetIndex.id) ? String(cfg.assetIndex.id) : (cfg.assets ? String(cfg.assets) : '');
                if (idxId) {
                    const idxPath = path.join(assetsDir, 'indexes', idxId + '.json');
                    if (fs.existsSync(idxPath)) {
                        const idxObj = JSON.parse(fs.readFileSync(idxPath, 'utf-8'));
                        const nMap = mcMapLegacyResources(assetsDir, idxObj, legacyResDir);
                        if (nMap > 0) console.log('[mc-launch] 旧版资源已映射:', nMap, '->', legacyResDir);
                    }
                }
            } catch (e) { console.warn('[mc-launch] 旧版资源映射失败:', e && e.message); }
            try { legacyReady = fs.existsSync(path.join(legacyResDir, 'icons', 'icon_16x16.png')); } catch (e) {}
        }
        if (isLegacyVer && !legacyReady) return { ok: false, msg: '旧版资源文件不完整（缺少 resources 映射），请删除该实例后重新创建' };
        const gameAssetsDir = (isLegacyVer && legacyReady) ? legacyResDir : assetsDir;
        // classpath 去重（版本 JSON 里库可能重复列出，重复 jar 会让 NeoForge 的 UnionFileSystem 报 Duplicate key）
        const _cpParts = [];
        const _cpSeen = new Set();
        const _addCp = (p) => {
            if (!p) return;
            const raw = String(p);
            const k = raw.toLowerCase();
            if (_cpSeen.has(k)) return;
            _cpSeen.add(k);
            _cpParts.push(raw);
        };
        _addCp(jarPath);
        // 同 group:artifact[:classifier] 存在多个版本时只取版本最高的一个，避免 Fabric 等报 duplicate classes
        const _cmpLibVer = function (a, b) {
            const pa = String(a || '').split(/[.\-_+]/).map(function (x) { return parseInt(x, 10) || 0; });
            const pb = String(b || '').split(/[.\-_+]/).map(function (x) { return parseInt(x, 10) || 0; });
            for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
                const x = pa[i] || 0, y = pb[i] || 0;
                if (x !== y) return x > y ? 1 : -1;
            }
            return 0;
        };
        const _libPick = new Map();
        if (Array.isArray(cfg.libraries)) {
            for (let di = 0; di < cfg.libraries.length; di++) {
                const dl = cfg.libraries[di];
                if (!dl || typeof dl !== 'object' || typeof dl.name !== 'string') continue;
                const dp = dl.name.split(':');
                if (dp.length < 3) continue;
                // 先按 rules 过滤再参与版本去重：避免仅适用于 osx 的高版本库（如 lwjgl 2.9.1-nightly）把当前平台要用的 2.9.0 挤掉
                if (Array.isArray(dl.rules)) {
                    let allow = false;
                    for (let j = 0; j < dl.rules.length; j++) {
                        const r = dl.rules[j];
                        if (!r || typeof r !== 'object') continue;
                        let ok = true;
                        if (r.os) {
                            if (r.os.name && r.os.name !== 'windows') ok = false;
                            if (r.os.version && /windows 10/i.test(r.os.version)) ok = true;
                        }
                        if (ok) allow = r.action !== 'disallow';
                    }
                    if (!allow) continue;
                }
                const dk = dp[0] + ':' + dp[1] + ':' + (dp[3] || '');
                const prev = _libPick.get(dk);
                if (!prev) { _libPick.set(dk, dl); continue; }
                const pp = String(prev.name).split(':');
                if (_cmpLibVer(dp[2], pp[2]) > 0) _libPick.set(dk, dl);
            }
        }
        let cp = '';
        if (Array.isArray(cfg.libraries)) {
            for (let i = 0; i < cfg.libraries.length; i++) {
                const lib = cfg.libraries[i];
                if (!lib || typeof lib !== 'object') continue;
                if (typeof lib.name === 'string') {
                    const lp = lib.name.split(':');
                    if (lp.length >= 3) {
                        const lk = lp[0] + ':' + lp[1] + ':' + (lp[3] || '');
                        const picked = _libPick.get(lk);
                        if (picked && picked !== lib) continue;
                    }
                }
                const libIsNativeOnly = false;
                if (Array.isArray(lib.rules)) {
                    let allow = false;
                    for (let j = 0; j < lib.rules.length; j++) {
                        const r = lib.rules[j];
                        if (!r || typeof r !== 'object') continue;
                        let ok = true;
                        if (r.os) {
                            if (r.os.name && r.os.name !== 'windows') ok = false;
                            if (r.os.version && /windows 10/i.test(r.os.version)) ok = true;
                        }
                        if (ok) allow = r.action !== 'disallow';
                    }
                    if (!allow) continue;
                }
                let rel = '';
                if (lib.downloads && lib.downloads.artifact && lib.downloads.artifact.path) {
                    rel = lib.downloads.artifact.path;
                } else if (typeof lib.name === 'string' && lib.name) {
                    const parts = String(lib.name).split(':');
                    if (parts.length >= 3) {
                        const grp = parts[0].replace(/\./g, '/');
                        const art = parts[1];
                        const ver = parts[2];
                        const cls = parts.length >= 4 && parts[3] ? '-' + parts[3] : '';
                        rel = grp + '/' + art + '/' + ver + '/' + art + '-' + ver + cls + '.jar';
                    }
                }
                if (rel) {
                    let libFile = path.join(folderPath, 'libraries', rel);
                    if (!fs.existsSync(libFile)) libFile = path.join(folderPath, 'versions', versionId, 'libraries', rel);
                    if (fs.existsSync(libFile)) _addCp(libFile);
                }
                if (lib.downloads && lib.downloads.classifiers) {
                    const cls = lib.downloads.classifiers;
                    for (const ck in cls) {
                        if (ck.indexOf('natives-windows') !== 0 || !cls[ck] || !cls[ck].path) continue;
                        const nFile = path.join(folderPath, 'libraries', cls[ck].path);
                        if (!fs.existsSync(nFile)) {
                            try {
                                fs.mkdirSync(path.dirname(nFile), { recursive: true });
                                console.log('[mc-launch] 补下原生库:', cls[ck].path);
                                await mcRaceDownloadStream([
                                    'https://bmclapi2.bangbang93.com/maven/' + cls[ck].path,
                                    'https://maven.aliyun.com/repository/public/' + cls[ck].path,
                                    cls[ck].url
                                ], nFile, null, 'natives:' + cls[ck].path);
                            } catch (e) { console.warn('[mc-launch] 补下原生库失败:', cls[ck].path, e && e.message); }
                        }
                        if (fs.existsSync(nFile)) _addCp(nFile);
                    }
                }
            }
        }
        // quilt 需要 launchwrapper 类，profile 缺失或未下载成功时补下并追加 classpath
        if (String(cfg.id || '').toLowerCase().indexOf('quilt') >= 0 &&
            !(Array.isArray(cfg.libraries) && cfg.libraries.some((l) => l && l.name && /net\.minecraft:launchwrapper/.test(String(l.name))))) {
            const lwRel = 'net/minecraft/launchwrapper/1.12/launchwrapper-1.12.jar';
            const lwDest = path.join(folderPath, 'libra' + 'ries', lwRel);
            if (!fs.existsSync(lwDest)) {
                try {
                    fs.mkdirSync(path.dirname(lwDest), { recursive: true });
                    console.log('[mc-launch] 补下 launchwrapper:', lwRel);
                    await mcRaceDownloadStream([
                        'https://bmclapi2.bangbang93.com/maven/' + lwRel,
                        'https://maven.aliyun.com/repository/public/' + lwRel,
                        'https://libraries.minecraft.net/' + lwRel
                    ], lwDest, null, 'launchwrapper');
                } catch (e) { console.warn('[mc-launch] 补下 launchwrapper 失败:', e && e.message); }
            }
            if (fs.existsSync(lwDest)) _addCp(lwDest);
        }
        const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
        // 从注册表扫描 Java，按实例需求挑版本（launchwrapper 老版本需要 Java 8）
        // fabric/quilt profile 常缺 javaVersion 字段，缺失时按 99 处理→优先选最高版本 Java（新版本需要高版本 JDK）
        // 优先使用该实例手动指定的 Java；未指定/失效时按实例版本自动匹配（缺失 javaVersion 的 profile 按 inheritsFrom/游戏版本推断）
        const needMajor = mcInferNeedMajor(cfg);
        const javaList = process.env.MC_FORCE_NO_JAVA === '1' ? [] : await mcScanJavaFromRegistry();
        let picked = null;
        const instJava = String(mcGetInstanceJava(folderPath, versionId) || '').trim();
        if (instJava) {
            const info = mcFindJavaInfo(instJava);
            if (info) picked = info;
            else console.warn('[mc-launch] 实例手动指定的 Java 已失效:', instJava);
        }
        if (!picked) picked = mcPickJava(javaList, needMajor);
        if (!picked) {
            const _nm = (needMajor === 99) ? 0 : needMajor;
            let _msg = '未检测到可用的 Java，请先安装或在设置中为该实例选择 Java 目录';
            if (_nm > 0) _msg = '该实例需要 Java ' + _nm + '，未找到可用的 Java ' + _nm;
            return { ok: false, needJava: true, needMajor: _nm, msg: _msg };
        }
        // 优先 javaw.exe：GUI 子系统不弹控制台，且避免 windowsHide 把 LWJGL2 游戏窗口隐藏（Forge 1.12.2 等）
        const _binDir = path.join(picked.home, 'bin');
        const javaBin = fs.existsSync(path.join(_binDir, 'javaw.exe')) ? path.join(_binDir, 'javaw.exe') : path.join(_binDir, 'java.exe');
        if (!fs.existsSync(javaBin)) return { ok: false, msg: 'Java 可执行文件不存在: ' + javaBin };
        console.log('[mc-launch] java:', picked.ver, picked.home);
        cp = _cpParts.join(path.delimiter);
        const resolveArg = (s) => {
            const map = {
                'library_directory': path.join(folderPath, 'libraries'),
                'game_directory': gameDir,
                'game_assets': gameAssetsDir,
                'assets_root': assetsDir,
                'assets_index_name': assetIndex,
                'version_name': versionId,
                'version_type': cfg.type || 'release',
                'launcher_name': 'nulauncher',
                'launcher_version': '1.0',
                'auth_uuid': uuidDashed,
                'auth_player_name': username,
                'auth_access_token': accessToken || '0',
                'user_type': isOnline ? 'msa' : 'legacy',
                'natives_directory': path.join(folderPath, 'libraries', 'natives', versionId),
                'classpath': cp,
                'classpath_separator': path.delimiter,
                'clientid': profileId || '0',
                'auth_xuid': '',
                'auth_session': 'token:' + (accessToken || '0'),
                'user_properties': '{}'
            };
            return String(s).replace(/\$\{(\w+)\}/g, (m, k) => (k in map ? map[k] : m));
        };
        const argAllowed = (a) => {
            if (!a || typeof a !== 'object') return true;
            let allow = true;
            let hit = false;
            for (let j = 0; j < ((a.rules && a.rules.length) ? a.rules.length : 0); j++) {
                const r = a.rules[j] || {};
                let ok = true;
                if (r.os) {
                    if (r.os.name && r.os.name !== 'windows') ok = false;
                    if (r.os.version && /windows 10/i.test(r.os.version)) ok = true;
                }
                if (r.features) ok = false; // 不支持 demo/自定义分辨率等特性参数，一律跳过
                if (ok) { hit = true; allow = r.action !== 'disallow'; }
            }
            if (a.rules && a.rules.length && !hit) return false;
            return allow;
        };
        const jvmFlags = [];
        const gameFlags = [];
        if (cfg.arguments && typeof cfg.arguments === 'object') {
            if (Array.isArray(cfg.arguments.jvm)) {
                for (let ji = 0; ji < cfg.arguments.jvm.length; ji++) {
                    const ja = cfg.arguments.jvm[ji];
                    if (typeof ja === 'string') jvmFlags.push(resolveArg(ja));
                    else if (ja && argAllowed(ja) && typeof ja.value === 'string') jvmFlags.push(resolveArg(ja.value));
                }
            }
            if (Array.isArray(cfg.arguments.game)) {
                for (let gi = 0; gi < cfg.arguments.game.length; gi++) {
                    const ga = cfg.arguments.game[gi];
                    if (typeof ga === 'string') gameFlags.push(resolveArg(ga));
                    else if (ga && argAllowed(ga) && typeof ga.value === 'string') gameFlags.push(resolveArg(ga.value));
                }
            }
        }
        const baseArgs = [
            '--username', username,
            '--version', versionId,
            '--gameDir', gameDir,
            '--assetsDir', assetsDir,
            '--assetIndex', assetIndex,
            '--uuid', uuidDashed,
            '--accessToken', accessToken || '0',
            '--userType', isOnline ? 'msa' : 'legacy',
            '--versionType', cfg.type || 'release'
        ];
        // 现代版本（1.13+ / Forge / NeoForge / Fabric）的版本 JSON 自带完整 game 参数，
        // 直接使用解析后的 gameFlags，避免与 baseArgs 重复；没有时退回旧式 baseArgs。
        let useGameArgsFromProfile = !!(cfg.arguments && Array.isArray(cfg.arguments.game) && cfg.arguments.game.length);
        // 旧版（<=1.12.2）：游戏参数在 minecraftArguments 字符串里，按引号安全切分并解析占位符
        if (!useGameArgsFromProfile && typeof cfg.minecraftArguments === 'string' && cfg.minecraftArguments.trim()) {
            const rawLegacy = cfg.minecraftArguments.trim();
            const legacyRe = /"([^"]*)"|(\S+)/g;
            let lm;
            while ((lm = legacyRe.exec(rawLegacy))) {
                gameFlags.push(resolveArg(lm[1] !== undefined ? lm[1] : lm[2]));
            }
            useGameArgsFromProfile = true;
        }
        const args = useGameArgsFromProfile ? gameFlags.slice() : baseArgs.concat(gameFlags);
        try { fs.mkdirSync(mcLogDir, { recursive: true }); } catch (e) {}
        const logFile = path.join(mcLogDir, String(versionId).replace(/[^\w.-]/g, '_') + '_' + Date.now() + '.log');
        try {
            const nativeCands = [path.join(folderPath, 'libraries', 'natives', versionId), path.join(folderPath, 'versions', versionId, versionId + '-natives')];
            let nativeDir = '';
            for (let ni = 0; ni < nativeCands.length; ni++) { if (fs.existsSync(nativeCands[ni])) { nativeDir = nativeCands[ni]; break; } }
            const hasLibPath = jvmFlags.some(function (fl) { return /^-Djava\.library\.path=/.test(String(fl)); });
            if (!hasLibPath && nativeDir) jvmFlags.unshift('-Djava.library.path=' + nativeDir);
        } catch (e) {}
        const spawnArgs = jvmFlags.concat(['-cp', cp, mainClass], args);
        // mc-log-cmdline-printed
        let _hideNext = false;
        const cmdDisplay = '"' + javaBin + '" ' + spawnArgs.map(function (a) { if (_hideNext) { _hideNext = false; return '***'; } if (a === '--accessToken') _hideNext = true; return /[\s"]/.test(String(a)) ? '"' + String(a).replace(/"/g, '\\"') + '"' : String(a); }).join(' ');
        console.log('[mc-launch] cmdline:', cmdDisplay);
        const unresolved = spawnArgs.filter(function (a) { return /\$\{[^}]+\}/.test(String(a)); });
        if (unresolved.length) console.warn('[mc-launch] 未解析的占位符:', unresolved.join(' | '));
        console.log('[mc-launch] spawn:', javaBin, 'cwd=', gameDir, 'log=', logFile);
        const logFd = fs.openSync(logFile, 'a');
        const proc = spawn(javaBin, spawnArgs, { cwd: gameDir, detached: true, windowsHide: false, stdio: ['ignore', logFd, logFd] });
        try { fs.closeSync(logFd); } catch (e) {}
        if (!proc || !proc.pid) return { ok: false, msg: '启动 Minecraft 进程失败' };
        const rec = { key: runKey, pid: proc.pid, folder: folderPath, versionId: versionId, startedAt: Date.now(), logFile: logFile, username: username, proc: proc };
        mcRunning.set(runKey, rec);
        mcSaveRunning();
        mcBroadcastRunning();
        proc.on('error', (e) => {
            console.error('[mc-launch] 进程启动错误:', e && e.message);
            const cur = mcRunning.get(runKey);
            if (cur && cur.pid === proc.pid) { mcRunning.delete(runKey); mcSaveRunning(); mcBroadcastRunning(); }
        });
        proc.on('exit', (code) => {
            console.log('[mc-launch] 实例退出:', versionId, 'code=', code);
            mcLastExit.set(runKey, { code: typeof code === 'number' ? code : -1, at: Date.now() });
            const cur = mcRunning.get(runKey);
            if (cur && cur.pid === proc.pid) { mcRunning.delete(runKey); mcSaveRunning(); mcBroadcastRunning(); }
        });
        // 轮询任务列表，检测游戏窗口是否已创建（非 N/A 窗口标题），通知渲染层把「正在启动...」按钮恢复
        (function watchJavaWindow(sender, pid, vid, folder) {
            let tries = 150;
            const done = (ready) => {
                try { if (sender && !sender.isDestroyed()) sender.send('mc-launch-window-ready', { versionId: vid, folder: folder, pid: pid, ready: !!ready }); } catch (e) {}
            };
            const poll = () => {
                tries--;
                if (tries <= 0) { done(false); return; }
                execFile('tasklist', ['/FI', 'PID eq ' + pid, '/V', '/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 6000 }, function (err, stdout) {
                    try {
                        if (err) { setTimeout(poll, 800); return; }
                        const out = String(stdout || '').trim();
                        if (!out || out.indexOf(',') < 0) { done(false); return; }
                        const line = (out.split(/\r?\n/) || [''])[0] || '';
                        const m = line.match(/\"([^\"]*)\"\s*$/);
                        const title = m ? m[1] : '';
                        if (title && title !== 'N/A') { done(true); return; }
                        setTimeout(poll, 800);
                    } catch (e) { setTimeout(poll, 800); }
                });
            };
            setTimeout(poll, 800);
        })(event.sender, proc.pid, versionId, folderPath);
        proc.unref();
        return { ok: true, msg: '已启动', pid: proc.pid, logFile: logFile };
    } catch (e) {
        console.error('[main] mc-launch-instance 异常:', e && e.message);
        return { ok: false, msg: String(e && e.message || e) };
    }
});

ipcMain.handle('mc-login-cancel', () => {
    mcLoginCancel = true;
    if (mcAuthFlow) { mcAuthFlow.reject(new Error('用户取消了登录')); mcAuthFlow = null; }
    if (mcLoginWindow && !mcLoginWindow.isDestroyed()) mcLoginWindow.close();
    return true;
});

function mcMsB64url(data) {
    return Buffer.from(data).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function mcMsExtractAuthCode(url) {
    if (!url || typeof url !== 'string' || url.indexOf('login.live.com/oauth20_desktop.srf') === -1) return null;
    try {
        const u = new URL(url);
        return {
            code: u.searchParams.get('code'),
            state: u.searchParams.get('state'),
            error: u.searchParams.get('error'),
            error_description: u.searchParams.get('error_description')
        };
    } catch (e) { return null; }
}

// ======== Minecraft 正版登录 - 授权码流程与令牌交换 ========
async function mcMsStartAuthFlow() {
    try {
        const verifier = crypto.randomBytes(32).toString('base64url');
        const challenge = mcMsB64url(crypto.createHash('sha256').update(verifier).digest());
        const state = crypto.randomBytes(16).toString('hex');
        const query = [
            'client_id=' + MC_MS_CLIENT_ID,
            'response_type=code',
            'redirect_uri=' + encodeURIComponent(MC_MS_REDIRECT_URI),
            'response_mode=query',
            'scope=' + encodeURIComponent(MC_MS_SCOPE),
            'code_challenge=' + challenge,
            'code_challenge_method=S256',
            'state=' + state,
            'prompt=select_account'
        ].join('&');
        const authorizeUrl = MC_MS_AUTHORIZE_URL + '?' + query;
        mcLoginCancel = false;
        if (!mcLoginWindow || mcLoginWindow.isDestroyed()) {
            mcLoginWindow = new BrowserWindow({
                width: 720,
                height: 640,
                title: 'Microsoft 账户验证',
                backgroundColor: '#ffffff',
                autoHideMenuBar: true,
                webPreferences: { contextIsolation: true, nodeIntegration: false }
            });
            mcLoginWindow.webContents.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
            mcLoginWindow.webContents.setWindowOpenHandler(({ url }) => {
                shell.openExternal(url);
                return { action: 'deny' };
            });
            mcLoginWindow.on('closed', () => { mcLoginWindow = null; });
        } else {
            mcLoginWindow.focus();
        }
        const code = await new Promise((resolve, reject) => {
            mcAuthFlow = { reject };
            const onRedirect = (event, url) => {
                const auth = mcMsExtractAuthCode(url);
                if (!auth) return;
                if (mcAuthFlow) mcAuthFlow = null;
                if (event && event.preventDefault) event.preventDefault();
                if (auth.error) {
                    reject(new Error(auth.error_description || auth.error || '授权失败'));
                } else if (auth.code) {
                    if (auth.state && auth.state !== state) {
                        reject(new Error('state 校验失败，请重试'));
                    } else {
                        resolve(auth.code);
                    }
                } else {
                    reject(new Error('授权回调缺少授权码'));
                }
                if (mcLoginWindow && !mcLoginWindow.isDestroyed()) mcLoginWindow.close();
            };
            mcLoginWindow.webContents.on('will-redirect', onRedirect);
            mcLoginWindow.webContents.on('did-redirect-navigation', onRedirect);
            mcLoginWindow.on('closed', () => {
                if (mcAuthFlow) { mcAuthFlow.reject(new Error('登录窗口已关闭')); mcAuthFlow = null; }
            });
            mcLoginWindow.loadURL(authorizeUrl);
        });
        const msAccessToken = await mcMsExchangeAuthCode(code, verifier);
        const player = await mcMsTokenToPlayer(msAccessToken);
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('mc-login-success', player);
        }
    } catch (err) {
        console.error('[MC] 授权码登录失败:', err);
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('mc-login-error', String(err && err.message || err));
        }
    }
}

async function mcMsExchangeAuthCode(code, verifier) {
    const res = await net.fetch(MC_MS_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            client_id: MC_MS_CLIENT_ID,
            code: code,
            code_verifier: verifier,
            grant_type: 'authorization_code',
            redirect_uri: MC_MS_REDIRECT_URI,
            scope: MC_MS_SCOPE
        }).toString()
    });
    const json = await res.json().catch(() => ({}));
    if (!json.access_token) {
        throw new Error('令牌交换失败 (HTTP ' + res.status + (json.error_description ? ': ' + json.error_description : '') + ')');
    }
    return json.access_token;
}

async function mcMsTokenToPlayer(msAccessToken) {
    const xboxRes = await net.fetch('https://user.auth.xboxlive.com/user/authenticate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({
            Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: 'd=' + msAccessToken },
            RelyingParty: 'http://auth.xboxlive.com',
            TokenType: 'JWT'
        })
    });
    const xboxJson = await xboxRes.json();
    if (!xboxJson.Token) throw new Error('Xbox Live 认证失败');

    const xstsRes = await net.fetch('https://xsts.auth.xboxlive.com/xsts/authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({
            Properties: { SandboxId: 'RETAIL', UserTokens: [xboxJson.Token] },
            RelyingParty: 'rp://api.minecraftservices.com/',
            TokenType: 'JWT'
        })
    });
    const xstsJson = await xstsRes.json();
    if (!xstsJson.Token || !xstsJson.DisplayClaims || !xstsJson.DisplayClaims.xui || !xstsJson.DisplayClaims.xui[0]) {
        throw new Error('XSTS 授权失败');
    }
    const userHash = xstsJson.DisplayClaims.xui[0].uhs;
    if (!userHash) throw new Error('XSTS 授权失败（缺少用户标识）');

    const mcRes = await net.fetch('https://api.minecraftservices.com/authentication/login_with_xbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ identityToken: 'XBL3.0 x=' + userHash + ';' + xstsJson.Token })
    });
    const mcJson = await mcRes.json();
    if (!mcJson.access_token) throw new Error('Minecraft 认证失败');

    let profile = { name: mcJson.username, id: '', avatar: '', accessToken: mcJson.access_token || '' };
    try {
        const profileRes = await net.fetch('https://api.minecraftservices.com/minecraft/profile', {
            headers: { 'Authorization': 'Bearer ' + mcJson.access_token }
        });
        if (profileRes.status === 200) {
            const p = await profileRes.json();
            if (p && p.name) {
                profile.name = p.name;
                profile.id = p.id || '';
                if (p.skins && p.skins.length && p.skins[0].url) profile.avatar = p.skins[0].url;
            }
        }
    } catch (e) { /* 未购买游戏时无档案，使用登录用户名 */ }
    profile.username = profile.name;
    return profile;
}

ipcMain.handle('get-acrylic-enabled', () => {
    return acrylicEnabled;
});

// ======== 默认浏览器 & 私有协议 ========
ipcMain.handle('set-as-default-browser', async () => {
    const exePath = process.execPath;
    const exeName = path.basename(exePath, '.exe');
    const appName = '作业上传系统';
    const progId = 'UploadSystemHTML';
    const capPath = 'Software\\Clients\\StartMenuInternet\\' + appName + '\\Capabilities';
    const errors = [];

    const runReg = (cmd) => new Promise((resolve) => {
        console.log('[Main] REG:', cmd);
        exec(cmd, (err, stdout, stderr) => {
            if (err) {
                console.error('[Main] REG FAIL:', cmd, err.message);
                errors.push(cmd + ' -> ' + err.message);
            } else {
                console.log('[Main] REG OK:', cmd);
            }
            resolve();
        });
    });

    try {
        // 1. Electron 内置协议注册 (写入 HKCU\Software\Classes\http 等)
        app.setAsDefaultProtocolClient('http');
        app.setAsDefaultProtocolClient('https');
        console.log('[Main] Electron setAsDefaultProtocolClient done');

        // 2. Windows 标准浏览器注册结构
        const regCmds = [
            // RegisteredApplications
            `reg add "HKCU\\Software\\RegisteredApplications" /v "${appName}" /d "${capPath}" /f`,
            // Capabilities
            `reg add "HKCU\\${capPath}" /v "ApplicationName" /d "${appName}" /f`,
            `reg add "HKCU\\${capPath}" /v "ApplicationIcon" /d "${exePath}" /f`,
            // URLAssociations
            `reg add "HKCU\\${capPath}\\URLAssociations" /v "http" /d "${progId}" /f`,
            `reg add "HKCU\\${capPath}\\URLAssociations" /v "https" /d "${progId}" /f`,
            // ProgID shell command
            `reg add "HKCU\\Software\\Classes\\${progId}\\shell\\open\\command" /ve /d "\"${exePath}\" \"%1\"" /f`,
            // 旧结构也保留一份兼容
            `reg add "HKCU\\Software\\Classes\\Applications\\${exeName}.exe\\shell\\open\\command" /ve /d "\"${exePath}\" \"%1\"" /f`,
            `reg add "HKCU\\Software\\Classes\\Applications\\${exeName}.exe" /v "ApplicationName" /d "${appName}" /f`
        ];

        for (const cmd of regCmds) {
            await runReg(cmd);
        }

        console.log('[Main] Registry registration complete, errors:', errors.length);
        return { success: errors.length === 0, errors };
    } catch (e) {
        console.error('[Main] Failed:', e);
        errors.push(e.message);
        return { success: false, errors };
    }
});

ipcMain.handle('is-default-browser', () => {
    const isHttp = app.isDefaultProtocolClient('http');
    const isHttps = app.isDefaultProtocolClient('https');
    const isCustom = app.isDefaultProtocolClient('anghaoyu16');
    return { http: isHttp, https: isHttps, anghaoyu16: isCustom };
});

ipcMain.handle('get-pending-external-url', () => {
    const url = process.argv.find(arg => /^https?:\/\//.test(arg));
    return url || null;
});

ipcMain.handle('get-pending-image-file', () => {
    if (findSubmitFileArgument(process.argv)) return null;
    return findImageFileArgument(process.argv);
});
ipcMain.handle('get-pending-submit-file', () => getPendingSubmitFile());
ipcMain.handle('clear-pending-submit-file', () => { pendingSubmitInited = true; pendingSubmitFile = null; return true; });

// ======== 文件查看器：注册图片格式关联（HKCU, 无需管理员） ========
function resolveViewerIconPath() {
    const ordered = [];
    if (app && app.isPackaged) {
        try { ordered.push(path.join(path.dirname(process.execPath), 'file_icon.ico')); } catch (e) {}
        try { if (process.resourcesPath) ordered.push(path.join(process.resourcesPath, 'file_icon.ico')); } catch (e) {}
        try { ordered.push(path.join(__dirname, 'file_icon.ico')); } catch (e) {}
    } else {
        try { ordered.push(path.join(__dirname, 'file_icon.ico')); } catch (e) {}
        try { ordered.push(path.join(path.dirname(process.execPath), 'file_icon.ico')); } catch (e) {}
    }
    for (const c of ordered) {
        try { if (c && fs.existsSync(c)) return c; } catch (e) {}
    }
    return '';
}

ipcMain.handle('register-image-file-viewer', async () => {
    const exePath = process.execPath;
    const exeName = path.basename(exePath, '.exe');
    const appName = '作业上传系统';
    const progId = 'UploadSystemImageViewer';
    const capPath = 'Software\\Clients\\StartMenuInternet\\' + appName + '\\Capabilities';
    const extensions = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico'];
    const errors = [];
    const viewerIcon = resolveViewerIconPath() || exePath;

    const runReg = (cmd) => new Promise((resolve) => {
        console.log('[Main] REG:', cmd);
        exec(cmd, (err, stdout, stderr) => {
            if (err) {
                console.error('[Main] REG FAIL:', cmd, err.message);
                errors.push(cmd + ' -> ' + err.message);
            } else {
                console.log('[Main] REG OK:', cmd);
            }
            resolve();
        });
    });

    try {
        const regCmds = [];
        // 只补 PerceivedType=image，让系统继续用 SystemFileAssociations\image 的默认缩略图/预览处理器；
        // 不要直接往 ProgID/.ext 写 ShellEx（会导致资源管理器缩略图随机失败、地址栏一直转圈）
        regCmds.push(`reg add "HKCU\\Software\\RegisteredApplications" /v "${appName}" /d "${capPath}" /f`);
        regCmds.push(`reg add "HKCU\\${capPath}" /v "ApplicationName" /d "${appName}" /f`);
        regCmds.push(`reg add "HKCU\\${capPath}" /v "ApplicationIcon" /d "${exePath}" /f`);
        for (const ext of extensions) {
            regCmds.push(`reg add "HKCU\\${capPath}\\FileAssociations" /v ".${ext}" /d "${progId}" /f`);
            regCmds.push(`reg add "HKCU\\Software\\Classes\\.${ext}" /ve /d "${progId}" /f`);
            regCmds.push(`reg add "HKCU\\Software\\Classes\\.${ext}" /v "PerceivedType" /d "image" /f`);
            regCmds.push(`reg add "HKCU\\Software\\Classes\\.${ext}\\OpenWithProgids" /v "${progId}" /t REG_NONE /d "" /f`);
            regCmds.push(`reg add "HKCU\\Software\\Classes\\Applications\\${exeName}.exe\\SupportedTypes" /v ".${ext}" /d "" /f`);
        }
        regCmds.push(`reg add "HKCU\\Software\\Classes\\${progId}" /ve /d "${appName} 图片查看器" /f`);
        regCmds.push(`reg add "HKCU\\Software\\Classes\\${progId}" /v "PerceivedType" /d "image" /f`);
        regCmds.push(`reg add "HKCU\\Software\\Classes\\${progId}\\DefaultIcon" /ve /d "${viewerIcon}" /f`);
        regCmds.push(`reg add "HKCU\\Software\\Classes\\${progId}\\shell\\open\\command" /ve /d "\"${exePath}\" \"%1\"" /f`);
        regCmds.push(`reg add "HKCU\\Software\\Classes\\Applications\\${exeName}.exe" /ve /d "${appName} 图片查看器" /f`);
        regCmds.push(`reg add "HKCU\\Software\\Classes\\Applications\\${exeName}.exe\\shell\\open\\command" /ve /d "\"${exePath}\" \"%1\"" /f`);
        regCmds.push(`reg add "HKCU\\Software\\Classes\\Applications\\${exeName}.exe\\DefaultIcon" /ve /d "${viewerIcon}" /f`);

        for (const cmd of regCmds) {
            await runReg(cmd);
        }

        // 通知系统刷新文件关联缓存，使“设置→默认应用”界面立即可见新注册的图片类型
        try {
            await new Promise((resolve) => {
                const psCmd = "Add-Type -Namespace NS -Name SH -MemberDefinition '[DllImport(\"shell32.dll\", CharSet = CharSet.Unicode, SetLastError = true)] public static extern void SHChangeNotify(int wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2);'; [NS.SH]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero)";
                execFile('powershell', ['-NoProfile', '-Command', psCmd], (err) => {
                    if (err) console.warn('[Main] SHChangeNotify 失败:', err.message);
                    else console.log('[Main] SHChangeNotify OK');
                    resolve();
                });
            });
        } catch (e) { console.warn('[Main] SHChangeNotify 异常:', e && e.message); }

        console.log('[Main] Image viewer registration complete, errors:', errors.length);
        return { success: errors.length === 0, errors, extensions };
    } catch (e) {
        console.error('[Main] Failed:', e);
        errors.push(e.message);
        return { success: false, errors, extensions };
    }
});

// ======== 文件播放器：注册视频格式关联（HKCU, 无需管理员） ========
ipcMain.handle('register-video-file-viewer', async () => {
    const exePath = process.execPath;
    const exeName = path.basename(exePath, '.exe');
    const appName = '作业上传系统';
    const progId = 'UploadSystemVideoViewer';
    const capPath = 'Software\\Clients\\StartMenuInternet\\' + appName + '\\Capabilities';
    const extensions = ['mp4', 'webm', 'mkv', 'mov', 'avi', 'wmv', 'flv', 'm4v', '3gp', 'ogv'];
    const errors = [];
    const viewerIcon = resolveViewerIconPath() || exePath;

    const runReg = (cmd) => new Promise((resolve) => {
        console.log('[Main] REG:', cmd);
        exec(cmd, (err, stdout, stderr) => {
            if (err) {
                console.error('[Main] REG FAIL:', cmd, err.message);
                errors.push(cmd + ' -> ' + err.message);
            } else {
                console.log('[Main] REG OK:', cmd);
            }
            resolve();
        });
    });

    try {
        const regCmds = [];
        regCmds.push(`reg add "HKCU\\Software\\RegisteredApplications" /v "${appName}" /d "${capPath}" /f`);
        regCmds.push(`reg add "HKCU\\${capPath}" /v "ApplicationName" /d "${appName}" /f`);
        regCmds.push(`reg add "HKCU\\${capPath}" /v "ApplicationIcon" /d "${exePath}" /f`);
        for (const ext of extensions) {
            regCmds.push(`reg add "HKCU\\${capPath}\\FileAssociations" /v ".${ext}" /d "${progId}" /f`);
            regCmds.push(`reg add "HKCU\\Software\\Classes\\.${ext}" /ve /d "${progId}" /f`);
            regCmds.push(`reg add "HKCU\\Software\\Classes\\.${ext}\\OpenWithProgids" /v "${progId}" /t REG_NONE /d "" /f`);
            regCmds.push(`reg add "HKCU\\Software\\Classes\\Applications\\${exeName}.exe\\SupportedTypes" /v ".${ext}" /d "" /f`);
        }
        regCmds.push(`reg add "HKCU\\Software\\Classes\\${progId}" /ve /d "${appName} 视频播放器" /f`);
        regCmds.push(`reg add "HKCU\\Software\\Classes\\${progId}\\DefaultIcon" /ve /d "${viewerIcon}" /f`);
        regCmds.push(`reg add "HKCU\\Software\\Classes\\${progId}\\shell\\open\\command" /ve /d "\"${exePath}\" \"%1\"" /f`);
        regCmds.push(`reg add "HKCU\\Software\\Classes\\Applications\\${exeName}.exe" /ve /d "${appName} 视频播放器" /f`);
        regCmds.push(`reg add "HKCU\\Software\\Classes\\Applications\\${exeName}.exe\\shell\\open\\command" /ve /d "\"${exePath}\" \"%1\"" /f`);
        regCmds.push(`reg add "HKCU\\Software\\Classes\\Applications\\${exeName}.exe\\DefaultIcon" /ve /d "${viewerIcon}" /f`);

        for (const cmd of regCmds) {
            await runReg(cmd);
        }

        // 通知系统刷新文件关联缓存
        try {
            await new Promise((resolve) => {
                const psCmd = "Add-Type -Namespace NS -Name SH -MemberDefinition '[DllImport(\"shell32.dll\", CharSet = CharSet.Unicode, SetLastError = true)] public static extern void SHChangeNotify(int wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2);'; [NS.SH]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero)";
                execFile('powershell', ['-NoProfile', '-Command', psCmd], (err) => {
                    if (err) console.warn('[Main] SHChangeNotify 失败:', err.message);
                    else console.log('[Main] SHChangeNotify OK');
                    resolve();
                });
            });
        } catch (e) { console.warn('[Main] SHChangeNotify 异常:', e && e.message); }

        console.log('[Main] Video player registration complete, errors:', errors.length);
        return { success: errors.length === 0, errors, extensions };
    } catch (e) {
        console.error('[Main] Failed:', e);
        errors.push(e.message);
        return { success: false, errors, extensions };
    }
});

ipcMain.handle('register-custom-protocol', async () => {
    try {
        app.setAsDefaultProtocolClient('anghaoyu16');
        console.log('[Main] Registered custom protocol: anghaoyu16://');
        return { success: true };
    } catch (e) {
        console.error('[Main] Failed to register protocol:', e);
        return { success: false, error: e.message };
    }
});

ipcMain.handle('set-acrylic-enabled', async (event, enabled) => {
    acrylicEnabled = !!enabled;
    saveAcrylicConfig(acrylicEnabled);
    // 重建窗口以应用新设置
    if (mainWindow && !mainWindow.isDestroyed()) {
        const bounds = mainWindow.getBounds();
        const wasMaximized = mainWindow.isMaximized();
        mainWindow.removeAllListeners('close');
        mainWindow.removeAllListeners('closed');
        mainWindow.close();
        mainWindow = null;
        createWindow();
        if (mainWindow) {
            if (wasMaximized) mainWindow.maximize();
            else mainWindow.setBounds(bounds);
        }
    }
    return acrylicEnabled;
});

ipcMain.handle('get-window-transparent', () => {
    return windowTransparent;
});

ipcMain.handle('set-window-transparent', async (event, enabled) => {
    windowTransparent = !!enabled;
    saveTransparentConfig(windowTransparent);
    if (mainWindow && !mainWindow.isDestroyed()) {
        const bounds = mainWindow.getBounds();
        const wasMaximized = mainWindow.isMaximized();
        mainWindow.removeAllListeners('close');
        mainWindow.removeAllListeners('closed');
        mainWindow.close();
        mainWindow = null;
        createWindow();
        if (mainWindow) {
            if (wasMaximized) mainWindow.maximize();
            else mainWindow.setBounds(bounds);
        }
    }
    return windowTransparent;
});

ipcMain.handle('get-window-opacity', () => {
    return windowOpacity;
});

ipcMain.handle('get-high-performance', () => {
    return highPerformanceEnabled;
});

ipcMain.handle('set-high-performance', (event, enabled) => {
    highPerformanceEnabled = !!enabled;
    saveHighPerfConfig(highPerformanceEnabled);
    return highPerformanceEnabled;
});

ipcMain.handle('set-window-opacity', async (event, value) => {
    windowOpacity = value;
    saveOpacityConfig(windowOpacity);
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setOpacity(value);
        mainWindow.webContents.send('window-opacity-changed', value);
    }
    if (devPanelWindow && !devPanelWindow.isDestroyed()) {
        devPanelWindow.webContents.send('window-opacity-changed', value);
    }
    return windowOpacity;
});

ipcMain.handle('get-window-clickthrough', () => {
    return clickThroughEnabled;
});

ipcMain.on('set-dark-mode', (event, value) => {
    darkMode = value;
    const senderWC = event.sender;
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents !== senderWC) {
        mainWindow.webContents.send('dark-mode-changed', value);
    }
    if (devPanelWindow && !devPanelWindow.isDestroyed() && devPanelWindow.webContents !== senderWC) {
        devPanelWindow.webContents.send('dark-mode-changed', value);
    }
});
ipcMain.handle('get-dark-mode', () => darkMode);

ipcMain.handle('set-window-clickthrough', async (event, enabled) => {
    clickThroughEnabled = !!enabled;
    saveClickThroughConfig(clickThroughEnabled);
    if (mainWindow && !mainWindow.isDestroyed()) {
        if (clickThroughEnabled) {
            mainWindow.setIgnoreMouseEvents(true, { forward: true });
        } else {
            mainWindow.setIgnoreMouseEvents(false);
        }
    }
    if (devPanelWindow && !devPanelWindow.isDestroyed()) {
        devPanelWindow.webContents.send('clickthrough-state-changed', clickThroughEnabled);
    }
    updateTrayMenu();
    return clickThroughEnabled;
});

ipcMain.handle('set-min-size', async (event, minW, minH) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setMinimumSize(minW, minH);
    }
});

ipcMain.handle('set-ignore-mouse-events', (event, ignore) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setIgnoreMouseEvents(ignore, ignore ? { forward: true } : undefined);
    }
});

if (process.argv.includes('--hidden')) {
    shouldShowWindow = false;
}
    function checkForLocalUpdate() {
        return new Promise((resolve) => {
            if (!UPDATE_HOST) {
                resolve({ checked: false, available: false, current: app.getVersion() });
                return;
            }
            const currentVer = app.getVersion();
            const req = http.get(UPDATE_HOST + '/version.json', (res) => {
                let body = '';
                res.on('data', chunk => body += chunk);
                res.on('end', () => {
                    try {
                        const info = JSON.parse(body);
                        const dlUrl = info.download_url || '';
                        const fullDlUrl = dlUrl.startsWith('http') ? dlUrl : UPDATE_HOST + (dlUrl.startsWith('/') ? '' : '/') + dlUrl;
                        resolve({
                            checked: true,
                            available: info.version && info.version !== currentVer,
                            version: info.version,
                            current: currentVer,
                            download_url: fullDlUrl
                        });
                    } catch (e) { resolve({ checked: false, available: false, current: currentVer }); }
                });
            });
            req.on('error', () => resolve({ checked: false, available: false, current: currentVer }));
            req.setTimeout(2000, () => { req.destroy(); resolve({ checked: false, available: false, current: currentVer }); });
        });
    }

    app.on('web-contents-created', (event, contents) => {
        if (contents.getType() === 'webview') {
            try {
                contents.on('dom-ready', () => {
                    try { contents.executeJavaScript(CHMUSIC_HOOK_JS, true).catch(() => {}); } catch (e) {}
                });
            } catch (e) {}
            contents.on('before-input-event', (e, input) => {
                if (input.type !== 'keyDown') return;
                // 内嵌浏览器页面：F12 / Ctrl+Shift+I 单独打开该 webview 的 DevTools 窗口（所有用户可用）
                let _isBrowserView = false;
                try { _isBrowserView = contents.session === session.fromPartition('persist:browser'); } catch (err) {}
                if (_isBrowserView) {
                    const _isInspect = (!input.control && !input.shift && !input.alt && !input.meta && input.key === 'F12')
                        || (input.control && input.shift && !input.alt && !input.meta && (input.code === 'KeyI' || input.key === 'I' || input.key === 'i'));
                    if (_isInspect) {
                        e.preventDefault();
                        try {
                            if (contents.isDevToolsOpened()) contents.closeDevTools();
                            else contents.openDevTools({ mode: 'detach' });
                        } catch (err) {}
                        return;
                    }
                }
                if (!mainWindow || mainWindow.isDestroyed()) return;
                const notifyPage = (key) => mainWindow.webContents.send('window-key-shortcut', {
                    key: key || input.key,
                    code: input.code, control: !!input.control, shift: !!input.shift, alt: !!input.alt, meta: !!input.meta
                });
                const bare = !input.control && !input.alt && !input.meta && !input.shift;
                if (bare && input.key === 'F9') { notifyPage('F9'); mainWindow.webContents.send('xxt-tab-shortcut-triggered'); }
                if (bare && input.key === 'F3') { notifyPage('F3'); mainWindow.webContents.send('mmd-mini-toggle-triggered'); }
                if (bare && input.key === 'F1') { notifyPage('F1'); mainWindow.webContents.send('chaoxing-skin-shortcut-triggered'); }
                if (bare && input.key === 'F10') { notifyPage('F10'); mainWindow.webContents.send('browser-hide-shortcut-triggered'); }
                if (bare && input.key === 'F11') { notifyPage('F11'); mainWindow.setFullScreen(!mainWindow.isFullScreen()); }
                if (bare && input.key === 'Escape' && escHideEnabled) { notifyPage('Escape'); mainWindow.hide(); }
                if (input.control && !input.alt && !input.meta) {
                    const isZoomIn = input.code === 'Equal' || input.code === 'NumpadAdd';
                    const isZoomOut = input.code === 'Minus' || input.code === 'NumpadSubtract';
                    // 浏览器页面：捕获 Ctrl + 加/减，同步主窗口“页面缩放”（与主窗口快捷键行为一致）
                    if ((isZoomIn || isZoomOut) && _isBrowserView) {
                        e.preventDefault();
                        try {
                            currentZoomPercent = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, currentZoomPercent + (isZoomIn ? ZOOM_STEP : -ZOOM_STEP)));
                            mainWindow.webContents.setZoomFactor(currentZoomPercent / 100);
                            mainWindow.webContents.send('zoom-factor-updated', currentZoomPercent);
                        } catch (err) {}
                        return;
                    }
                    if (isZoomIn || isZoomOut) notifyPage(input.key);
                }
            });
            contents.on('will-navigate', (e, url) => {
                if (!/^https?:\/\//.test(url) && url !== 'about:blank' && url !== 'about:blank#blocked') {
                    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) {
                        console.log('[Main] webview external protocol, opening with shell:', url);
                        e.preventDefault();
                        if (!notifyBlockedProtocol(mainWindow, url)) {
                            shell.openExternal(url);
                        }
                    } else {
                        console.log('[Main] blocked non-http navigation:', url);
                        e.preventDefault();
                    }
                }
            });
            contents.on('context-menu', (e, params) => {
                e.preventDefault();
                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.webContents.send('webview-ctxmenu', { x: params.x, y: params.y, wcId: contents.id, selectionText: params.selectionText || '', editFlags: params.editFlags || {}, isEditable: !!params.isEditable, inputFieldType: params.inputFieldType || '' });
                }
            });
            contents.on('destroyed', () => { xxtWebContentsIds.delete(contents.id); });
            contents.setWindowOpenHandler(({ url }) => {
                console.log('[Main] webview windowOpenHandler:', url, 'wcId:', contents.id, 'isXxt:', xxtWebContentsIds.has(contents.id), 'isHome:', homeBrowserWcIds.has(contents.id));
                if (homeBrowserWcIds.has(contents.id)) {
                    // 自定义主页浏览器卡片：转发给主页渲染进程在卡片内新建标签，不跳转 app 浏览器页
                    if (mainWindow && !mainWindow.isDestroyed()) {
                        mainWindow.webContents.send('home-open-new-tab', { wcId: contents.id, url: url });
                    }
                    return { action: 'deny' };
                }
                if (url && url !== 'about:blank' && url !== 'about:blank#blocked') {
                    if (url.indexOf('http://') === 0 || url.indexOf('https://') === 0) {
                        if (xxtWebContentsIds.has(contents.id)) {
                            console.log('[Main] xxt webview window.open, sending xxt-open-new-tab');
                            if (mainWindow && !mainWindow.isDestroyed()) {
                                mainWindow.webContents.send('xxt-open-new-tab', url);
                            }
                            return { action: 'deny' };
                        }
                        if (mainWindow && !mainWindow.isDestroyed()) {
                            mainWindow.webContents.send('open-new-tab', url);
                        }
                    } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) {
                        console.log('[Main] webview external protocol window.open, shell.openExternal:', url);
                        if (!notifyBlockedProtocol(mainWindow, url)) {
                            shell.openExternal(url);
                        }
                    }
                }
                return { action: 'deny' };
            });
        } else {
            console.log('[Main] web-contents-created non-webview:', contents.getType());
            if (contents.getType() === 'window') {
                contents.on('will-navigate', (e, url) => {
                    console.log('[Main] popup will-navigate:', url);
                    if (!url || url === 'about:blank' || url === 'about:blank#blocked') return;
                    if (/^https?:\/\//.test(url)) return;
                    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) {
                        e.preventDefault();
                        if (!notifyBlockedProtocol(mainWindow, url)) {
                            shell.openExternal(url);
                        }
                    } else {
                        e.preventDefault();
                    }
                    const win = (e.sender ? BrowserWindow.fromWebContents(e.sender) : null) || BrowserWindow.fromWebContents(contents);
                    if (win && !win.isDestroyed()) win.close();
                });
                contents.setWindowOpenHandler(({ url }) => {
                    console.log('[Main] popup setWindowOpenHandler:', url);
                    if (url && !/^https?:\/\//.test(url) && /^[a-z][a-z0-9+.-]*:\/\//i.test(url)) {
                        notifyBlockedProtocol(mainWindow, url);
                    }
                    return { action: 'deny' };
                });
            }
        }
    });

    protocol.registerSchemesAsPrivileged([
        { scheme: 'jsbridge', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
        { scheme: 'cxstudy', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
        { scheme: 'bitbrowser', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
        { scheme: 'bytedance', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
        { scheme: 'headerimg', privileges: { secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
        { scheme: 'cximg', privileges: { secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }
    ]);

    app.whenReady().then(() => {
        try { app.setAppUserModelId('com.anghaoyu16.uploadsystem'); } catch (e) {}
        const emptyResponse = () => new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } });
        protocol.handle('jsbridge', emptyResponse);
        protocol.handle('cxstudy', emptyResponse);
        protocol.handle('bitbrowser', emptyResponse);
        protocol.handle('bytedance', emptyResponse);
        xxtSession = session.fromPartition('persist:xxt');
        xxtSession.protocol.handle('jsbridge', emptyResponse);
        xxtSession.protocol.handle('cxstudy', emptyResponse);
        xxtSession.protocol.handle('bitbrowser', emptyResponse);
        xxtSession.protocol.handle('bytedance', emptyResponse);
        const xxtImageProto = async (request) => {
            try {
                let target = String((request && request.url) || '').replace(/^(headerimg|cximg):\/\//i, '');
                target = target.replace(/^(https?):?\/+/i, '$1://');
                if (!/^https?:\/\//i.test(target)) return new Response('', { status: 404 });
                const resp = await xxtSession.fetch(target, { headers: { 'Referer': 'https://learn.chaoxing.com/' } });
                if (!resp.ok) return new Response('', { status: resp.status || 404 });
                const buf = await resp.arrayBuffer();
                const ct = resp.headers.get('content-type') || 'image/jpeg';
                return new Response(buf, { status: 200, headers: { 'Content-Type': ct, 'Cache-Control': 'public, max-age=86400' } });
            } catch (e) { return new Response('', { status: 404 }); }
        };
        xxtSession.protocol.handle('headerimg', xxtImageProto);
        xxtSession.protocol.handle('cximg', xxtImageProto);
        const browserSession = session.fromPartition('persist:browser');
        browserSession.protocol.handle('jsbridge', emptyResponse);
        browserSession.protocol.handle('cxstudy', emptyResponse);
        browserSession.protocol.handle('bitbrowser', emptyResponse);
        browserSession.protocol.handle('bytedance', emptyResponse);
        createWindow();
        createTray();
        Menu.setApplicationMenu(null);

        // VPN：仅当内核文件存在时随程序自动启动，并保持常驻直到退出程序
        try { vpnController.setAppProxyHook(vpnApplyAppProxy); } catch (e) {}
        setTimeout(function () {
            try {
                if (vpnController.resolveCore()) vpnController.startCore().catch(function () {});
            } catch (e) {}
        }, 2500);

        // 若之前启用过“右键菜单上传作业”，启动后稍延再写注册表与开关标志；已注册应用扩展时不会启动 PowerShell
        setTimeout(function () {
            try {
                if (readSubmitMenuCfg().enabled) registerSubmitContextMenu({ startup: true });
                else writeSubmitExtEnabledFlag(false);
            } catch (e) {}
        }, 1500);

        // 注册私有协议 anghaoyu16:// (HKCU, 无需管理员)
        if (!isDeveloper || process.argv.includes('--register-protocol')) {
            app.setAsDefaultProtocolClient('anghaoyu16');
            console.log('[Main] Registered protocol: anghaoyu16://');
        }

        // 处理 Windows 首次启动时自带的协议 URL
        if (process.argv.length > 1) {
            const protoUrl = process.argv.find(arg => arg.startsWith('anghaoyu16://'));
            if (protoUrl && mainWindow) {
                mainWindow.webContents.once('did-finish-load', () => {
                    mainWindow.webContents.send('protocol-url', protoUrl);
                });
            }
            const externalUrl = process.argv.find(arg => /^https?:\/\//.test(arg));
            if (externalUrl && mainWindow) {
                mainWindow.webContents.once('did-finish-load', () => {
                    mainWindow.webContents.send('open-new-tab', externalUrl);
                });
            }
            const imageFile = findSubmitFileArgument(process.argv) ? null : findImageFileArgument(process.argv);
            if (imageFile && mainWindow) {
                mainWindow.webContents.once('did-finish-load', () => {
                    if (VIDEO_FILE_RE.test(imageFile)) {
                        mainWindow.webContents.send('video-viewer-open', imageFile);
                    } else {
                        mainWindow.webContents.send('file-viewer-open', imageFile);
                    }
                });
            }
        }

        const { globalShortcut } = require('electron');
        let globalShortcutKey = 'CommandOrControl+Alt+Shift+Z';
        let globalShortcutEnabled = true;
        let devPanelShortcutKey = 'CommandOrControl+Alt+Shift+I';
        let devPanelShortcutEnabled = true;
        let opacityShortcutEnabled = true;
        let darkModeShortcutEnabled = true;
        let extShortcutKey = 'CommandOrControl+Alt+Shift+X';
        let extShortcutEnabled = true;
        let alwaysOnTopShortcutKey = 'CommandOrControl+Alt+Shift+T';
        let alwaysOnTopShortcutEnabled = true;
        let browserHideShortcutKey = 'F10';
        let browserHideShortcutEnabled = true;
        let fullscreenShortcutEnabled = true;

        const shortcutsConfigPath = path.join(app.getPath('userData'), 'shortcuts.json');
        function toDisplayShortcut(acc) { return String(acc || '').replace(/CommandOrControl/g, 'Ctrl'); }
        function saveShortcutsConfig() {
            try {
                fs.writeFileSync(shortcutsConfigPath, JSON.stringify({
                    globalKey: toDisplayShortcut(globalShortcutKey), globalEnabled: !!globalShortcutEnabled,
                    devPanelKey: toDisplayShortcut(devPanelShortcutKey), devPanelEnabled: !!devPanelShortcutEnabled,
                    extKey: toDisplayShortcut(extShortcutKey), extEnabled: !!extShortcutEnabled,
                    alwaysOnTopKey: toDisplayShortcut(alwaysOnTopShortcutKey), alwaysOnTopEnabled: !!alwaysOnTopShortcutEnabled,
                    browserHideKey: browserHideShortcutKey, browserHideEnabled: !!browserHideShortcutEnabled,
                    opacityEnabled: !!opacityShortcutEnabled, darkModeEnabled: !!darkModeShortcutEnabled
                }, null, 2), 'utf8');
            } catch (e) {}
        }
        (function loadShortcutsConfig() {
            try {
                if (!fs.existsSync(shortcutsConfigPath)) return;
                const raw = JSON.parse(fs.readFileSync(shortcutsConfigPath, 'utf8'));
                if (!raw || typeof raw !== 'object') return;
                if (typeof raw.globalKey === 'string' && raw.globalKey) globalShortcutKey = toAccelerator(raw.globalKey);
                if (typeof raw.globalEnabled === 'boolean') { globalShortcutEnabled = raw.globalEnabled; ssGlobalShortcutsOn = raw.globalEnabled; }
                if (typeof raw.devPanelKey === 'string' && raw.devPanelKey) devPanelShortcutKey = toAccelerator(raw.devPanelKey);
                if (typeof raw.devPanelEnabled === 'boolean') devPanelShortcutEnabled = raw.devPanelEnabled;
                if (typeof raw.extKey === 'string' && raw.extKey) extShortcutKey = toAccelerator(raw.extKey);
                if (typeof raw.extEnabled === 'boolean') extShortcutEnabled = raw.extEnabled;
                if (typeof raw.alwaysOnTopKey === 'string' && raw.alwaysOnTopKey) alwaysOnTopShortcutKey = toAccelerator(raw.alwaysOnTopKey);
                if (typeof raw.alwaysOnTopEnabled === 'boolean') alwaysOnTopShortcutEnabled = raw.alwaysOnTopEnabled;
                if (typeof raw.browserHideKey === 'string' && raw.browserHideKey) browserHideShortcutKey = raw.browserHideKey;
                if (typeof raw.browserHideEnabled === 'boolean') browserHideShortcutEnabled = raw.browserHideEnabled;
                if (typeof raw.opacityEnabled === 'boolean') opacityShortcutEnabled = raw.opacityEnabled;
                if (typeof raw.darkModeEnabled === 'boolean') darkModeShortcutEnabled = raw.darkModeEnabled;
            } catch (e) {}
        })();

        function toAccelerator(display) {
            return display.replace(/Ctrl/g, 'CommandOrControl').replace(/Meta/g, 'CommandOrControl');
        }
        function registerAllShortcuts() {
            globalShortcut.unregisterAll();
            if (globalShortcutEnabled) {
                globalShortcut.register(globalShortcutKey, () => {
                    if (mainWindow && !mainWindow.isDestroyed()) {
                        if (mainWindow.isVisible()) {
                            mainWindow.hide();
                        } else {
                            mainWindow.show();
                            mainWindow.focus();
                        }
                    }
                });
            }
            if (devPanelShortcutEnabled) {
                globalShortcut.register(devPanelShortcutKey, () => {
                    toggleDevPanel();
                });
            }
            if (opacityShortcutEnabled && isDeveloper) {
                globalShortcut.register('CommandOrControl+Alt+Shift+=', () => {
                    if (mainWindow && !mainWindow.isDestroyed()) {
                        const v = Math.min(1, windowOpacity + 0.01);
                        mainWindow.setOpacity(v);
                        windowOpacity = v;
                        saveOpacityConfig(v);
                        mainWindow.webContents.send('window-opacity-changed', v);
                        if (devPanelWindow && !devPanelWindow.isDestroyed()) {
                            devPanelWindow.webContents.send('window-opacity-changed', v);
                        }
                    }
                });
                globalShortcut.register('CommandOrControl+Alt+Shift+-', () => {
                    if (mainWindow && !mainWindow.isDestroyed()) {
                        const v = Math.max(0.01, windowOpacity - 0.01);
                        mainWindow.setOpacity(v);
                        windowOpacity = v;
                        saveOpacityConfig(v);
                        mainWindow.webContents.send('window-opacity-changed', v);
                        if (devPanelWindow && !devPanelWindow.isDestroyed()) {
                            devPanelWindow.webContents.send('window-opacity-changed', v);
                        }
                    }
                });
            }
            if (darkModeShortcutEnabled) {
                globalShortcut.register('CommandOrControl+Shift+Alt+M', () => {
                    darkMode = !darkMode;
                    if (mainWindow && !mainWindow.isDestroyed()) {
                        mainWindow.webContents.send('dark-mode-changed', darkMode);
                    }
                    if (devPanelWindow && !devPanelWindow.isDestroyed()) {
                        devPanelWindow.webContents.send('dark-mode-changed', darkMode);
                    }
                });
            }
            if (extShortcutEnabled) {
                globalShortcut.register(extShortcutKey, () => {
                    if (mainWindow && !mainWindow.isDestroyed()) {
                        mainWindow.webContents.send('ext-shortcut-triggered');
                    }
                });
            }
            if (alwaysOnTopShortcutEnabled) {
                globalShortcut.register(alwaysOnTopShortcutKey, () => {
                    if (mainWindow && !mainWindow.isDestroyed()) {
                        isPinned = !isPinned;
                        mainWindow.setAlwaysOnTop(isPinned);
                        mainWindow.webContents.send('pin-state-changed', isPinned);
                    }
                });
            }
            {
                const ssCfg = ssLoadConfig();
                if (globalShortcutEnabled && ssCfg.hotkeyEnabled) {
                    try {
                        const acc = ssHotkeyAccel(ssCfg);
                        ssRegisteredHotkey = acc;
                        globalShortcut.register(acc, () => {
                            startScreenshotMode('hotkey').catch(function () {});
                        });
                    } catch (e) {}
                }
            }
        }
        function unregisterAllShortcuts() {
            globalShortcut.unregisterAll();
        }
        registerAllShortcuts();

        ipcMain.on('toggle-fullscreen', () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.setFullScreen(!mainWindow.isFullScreen());
                mainWindow.webContents.send('fullscreen-changed', mainWindow.isFullScreen());
            }
        });
        ipcMain.on('get-fullscreen-state', (e) => {
            e.returnValue = mainWindow ? mainWindow.isFullScreen() : false;
        });

        ipcMain.on('set-esc-hide-enabled', (event, enable) => {
            escHideEnabled = enable;
        });
        ipcMain.on('set-global-shortcut-enabled', (event, enable) => {
            globalShortcutEnabled = enable;
            ssGlobalShortcutsOn = !!enable;
            saveShortcutsConfig();
            registerAllShortcuts();
        });
        ipcMain.on('set-global-shortcut-key', (event, shortcut) => {
            if (shortcut) globalShortcutKey = toAccelerator(shortcut);
            saveShortcutsConfig();
            registerAllShortcuts();
        });
        ipcMain.on('set-dev-panel-shortcut-enabled', (event, enable) => {
            devPanelShortcutEnabled = enable;
            saveShortcutsConfig();
            registerAllShortcuts();
        });
        ipcMain.on('set-dev-panel-shortcut-key', (event, shortcut) => {
            if (shortcut) devPanelShortcutKey = toAccelerator(shortcut);
            saveShortcutsConfig();
            registerAllShortcuts();
        });
        ipcMain.on('set-ext-shortcut-enabled', (event, enable) => {
            extShortcutEnabled = enable;
            saveShortcutsConfig();
            registerAllShortcuts();
        });
        ipcMain.on('set-ext-shortcut-key', (event, shortcut) => {
            if (shortcut) extShortcutKey = toAccelerator(shortcut);
            saveShortcutsConfig();
            registerAllShortcuts();
        });
        ipcMain.on('set-always-on-top-shortcut-enabled', (event, enable) => {
            alwaysOnTopShortcutEnabled = enable;
            saveShortcutsConfig();
            registerAllShortcuts();
        });
        ipcMain.on('set-always-on-top-shortcut-key', (event, shortcut) => {
            if (shortcut) alwaysOnTopShortcutKey = toAccelerator(shortcut);
            saveShortcutsConfig();
            registerAllShortcuts();
        });
        ipcMain.on('set-browser-hide-shortcut-enabled', (event, enable) => {
            browserHideShortcutEnabled = enable;
            saveShortcutsConfig();
            registerAllShortcuts();
        });
        ipcMain.on('set-browser-hide-shortcut-key', (event, shortcut) => {
            if (shortcut) browserHideShortcutKey = shortcut;
            saveShortcutsConfig();
            registerAllShortcuts();
        });
        ipcMain.handle('shortcuts-get-config', () => ({
            globalKey: toDisplayShortcut(globalShortcutKey), globalEnabled: !!globalShortcutEnabled,
            devPanelKey: toDisplayShortcut(devPanelShortcutKey), devPanelEnabled: !!devPanelShortcutEnabled,
            extKey: toDisplayShortcut(extShortcutKey), extEnabled: !!extShortcutEnabled,
            alwaysOnTopKey: toDisplayShortcut(alwaysOnTopShortcutKey), alwaysOnTopEnabled: !!alwaysOnTopShortcutEnabled,
            browserHideKey: browserHideShortcutKey, browserHideEnabled: !!browserHideShortcutEnabled,
            opacityEnabled: !!opacityShortcutEnabled, darkModeEnabled: !!darkModeShortcutEnabled
        }));
        ipcMain.on('set-custom-ua', (event, ua) => {
            const uaStr = ua || '';
            session.defaultSession.setUserAgent(uaStr);
            session.fromPartition('persist:browser').setUserAgent(uaStr);
        });
        ipcMain.on('set-opacity-shortcut-enabled', (event, enable) => {
            opacityShortcutEnabled = enable;
            saveShortcutsConfig();
            registerAllShortcuts();
        });
        ipcMain.handle('get-opacity-shortcut-enabled', () => {
            return opacityShortcutEnabled;
        });
        ipcMain.on('open-main-devtools', () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.openDevTools({ mode: 'detach' });
            }
        });

        ipcMain.on('set-zoom-factor', (event, factor) => {
            currentZoomPercent = Math.round(factor * 100);
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.setZoomFactor(factor);
            }
        });
        ipcMain.on('set-developer', (event, dev) => {
            isDeveloper = dev || clientConfig.forceDeveloper === true;
            updateTrayMenu();
            registerAllShortcuts();
        });
        ipcMain.handle('get-zoom-factor', () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                return mainWindow.webContents.getZoomFactor();
            }
            return 1.0;
        });

        let isPinned = false;
        ipcMain.on('set-always-on-top', (event, flag) => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                isPinned = flag;
                mainWindow.setAlwaysOnTop(flag);
            }
        });
        ipcMain.handle('is-dev-panel-always-on-top', () => {
            return devPanelWindow && !devPanelWindow.isDestroyed() ? devPanelWindow.isAlwaysOnTop() : false;
        });
        ipcMain.on('dev-panel-always-on-top', (event, flag) => {
            if (devPanelWindow && !devPanelWindow.isDestroyed()) {
                if (typeof flag !== 'boolean') flag = !devPanelWindow.isAlwaysOnTop();
                devPanelWindow.setAlwaysOnTop(flag);
            }
        });
        ipcMain.on('main-window-click-through', (event, flag) => {
            clickThroughEnabled = !!flag;
            saveClickThroughConfig(clickThroughEnabled);
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.setIgnoreMouseEvents(flag, flag ? { forward: true } : undefined);
            }
            if (devPanelWindow && !devPanelWindow.isDestroyed()) {
                devPanelWindow.webContents.send('clickthrough-state-changed', flag);
            }
            updateTrayMenu();
        });
        ipcMain.on('toggle-main-window', () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                if (mainWindow.isVisible()) {
                    mainWindow.hide();
                } else {
                    mainWindow.show();
                }
            }
        });
        ipcMain.on('refocus-main-window', () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.show();
                mainWindow.focus();
                isPinned = true;
                mainWindow.setAlwaysOnTop(true);
                mainWindow.webContents.send('pin-state-changed', true);
            }
        });
        mainWindow.on('focus', () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.setAlwaysOnTop(isPinned);
            }
        });

        // 开机自启：读取配置文件，首次启动无配置则清除注册表
        const autoStartConfigPath = path.join(app.getPath('userData'), 'auto-start.json');
        let autoStartEnabled = false;
        if (fs.existsSync(autoStartConfigPath)) {
            try {
                autoStartEnabled = JSON.parse(fs.readFileSync(autoStartConfigPath, 'utf-8')).enabled === true;
            } catch (e) { autoStartEnabled = false; }
        }
        app.setLoginItemSettings({
            openAtLogin: autoStartEnabled
        });
        if (!fs.existsSync(autoStartConfigPath)) {
            fs.writeFileSync(autoStartConfigPath, JSON.stringify({ enabled: false }));
        }

        ipcMain.on('save-api-url', (event, url) => event.returnValue = true);
        ipcMain.on('check-update', (event, apiBaseUrl, silent) => {
            checkForUpdates(apiBaseUrl, silent === true);
        });

        ipcMain.on('auto-update', async (event, downloadUrl, version) => {
            if (!downloadUrl) return;
            const tempDir = app.getPath('temp');
            const installerPath = path.join(tempDir, `update-${version || 'latest'}.exe`);
            updateInstallerPath = installerPath;
            try {
                await downloadFile(downloadUrl, installerPath, (percent) => {
                    if (mainWindow && !mainWindow.isDestroyed()) {
                        mainWindow.webContents.send('update-progress', percent);
                    }
                });
                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.webContents.send('update-downloaded', installerPath);
                }
            } catch (err) {
                updateInstallerPath = null;
                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.webContents.send('update-download-error', err.message);
                }
            }
        });

        ipcMain.on('install-update', (event, installerPath) => {
            console.log('[install-update] received, path:', installerPath, 'exists:', installerPath && fs.existsSync(installerPath));
            if (installerPath && fs.existsSync(installerPath)) {
                runInstaller(installerPath, true, true);
            }
        });

        ipcMain.handle('run-command', async (event, command) => {
            return new Promise((resolve, reject) => {
                exec(command, { encoding: 'buffer', shell: true }, (error, stdout, stderr) => {
            // 将 Windows 默认的 GBK 编码转为 UTF-8
                    const stdoutStr = stdout ? iconv.decode(stdout, 'gbk') : '';
                    const stderrStr = stderr ? iconv.decode(stderr, 'gbk') : '';
                    if (error) {
                        reject(new Error(stderrStr || error.message));
                    } else {
                        resolve(stdoutStr);
                    }
                });
            });
        });
        ipcMain.on('window-minimize', (event) => {
            const win = BrowserWindow.fromWebContents(event.sender);
            if (win && !win.isDestroyed()) win.minimize();
        });
        ipcMain.on('window-maximize', () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                if (mainWindow.isMaximized()) {
                    mainWindow.unmaximize();
                } else {
                    mainWindow.maximize();
                }
                const isMaximized = mainWindow.isMaximized();
                mainWindow.webContents.send('window-state-changed', isMaximized);
            }
        });
        ipcMain.on('window-close', () => {
            if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
        });

        ipcMain.on('dev-panel-close', () => {
            if (devPanelWindow && !devPanelWindow.isDestroyed()) devPanelWindow.close();
        });
        ipcMain.on('dev-panel-minimize', () => {
            if (devPanelWindow && !devPanelWindow.isDestroyed()) devPanelWindow.minimize();
        });

        ipcMain.handle('toggle-dev-panel', () => {
            toggleDevPanel();
            return !!(devPanelWindow && !devPanelWindow.isDestroyed());
        });
        ipcMain.handle('is-dev-panel-open', () => {
            return !!(devPanelWindow && !devPanelWindow.isDestroyed());
        });

        ipcMain.on('app-quit', () => {
            isQuitting = true;
            app.quit();
        });

        ipcMain.on('relaunch-app', () => {
            if (updateInstallerPath && fs.existsSync(updateInstallerPath)) {
                runInstaller(updateInstallerPath, true, true);
            } else {
                app.relaunch();
                app.exit();
            }
        });

        ipcMain.on('copy-to-clipboard', (event, text) => {
            if (text) clipboard.writeText(text);
        });

        ipcMain.on('webview-command', (event, wcId, cmd) => {
            try {
                const wc = webContents.fromId(wcId);
                if (!wc || wc.isDestroyed()) return;
                wc.focus();
                setTimeout(() => {
                    try {
                        if (cmd === 'paste') {
                            var text = clipboard.readText();
                            if (text) wc.insertText(text);
                        } else if (cmd === 'selectAll') {
                            wc.sendInputEvent({ type: 'keyDown', keyCode: 'a', modifiers: ['control'] });
                        }
                    } catch(e) {}
                }, 100);
            } catch(e) {}
        });

        ipcMain.on('set-auto-start', (event, enable) => {
            const configPath = path.join(app.getPath('userData'), 'auto-start.json');
            fs.writeFileSync(configPath, JSON.stringify({ enabled: !!enable }));
            app.setLoginItemSettings({
                openAtLogin: !!enable
            });
        });

        ipcMain.handle('get-auto-start', () => {
            const settings = app.getLoginItemSettings();
            return settings.openAtLogin;
        });

        ipcMain.on('set-fullscreen-start', (event, enable) => {
            const configPath = path.join(app.getPath('userData'), 'fullscreen-start.json');
            fs.writeFileSync(configPath, JSON.stringify({ enabled: !!enable }));
            if (enable) {
                try { fs.writeFileSync(path.join(app.getPath('userData'), 'maximize-start.json'), JSON.stringify({ enabled: false })); } catch (e) {}
            }
        });
        ipcMain.on('set-maximize-start', (event, enable) => {
            const configPath = path.join(app.getPath('userData'), 'maximize-start.json');
            fs.writeFileSync(configPath, JSON.stringify({ enabled: !!enable }));
            if (enable) {
                try { fs.writeFileSync(path.join(app.getPath('userData'), 'fullscreen-start.json'), JSON.stringify({ enabled: false })); } catch (e) {}
            }
        });
        ipcMain.handle('get-maximize-start', () => {
            const configPath = path.join(app.getPath('userData'), 'maximize-start.json');
            try {
                if (fs.existsSync(configPath)) {
                    return JSON.parse(fs.readFileSync(configPath, 'utf-8')).enabled === true;
                }
            } catch (e) {}
            return false;
        });

        ipcMain.handle('get-fullscreen-start', () => {
            const configPath = path.join(app.getPath('userData'), 'fullscreen-start.json');
            try {
                if (fs.existsSync(configPath)) {
                    return JSON.parse(fs.readFileSync(configPath, 'utf-8')).enabled === true;
                }
            } catch (e) {}
            return false;
        });

        ipcMain.on('set-chaoxing-skin', (event, enabled) => {
            saveChaoxingSkinConfig(enabled);
            chaoxingSkinEnabled = !!enabled;
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.reload();
            }
        });

        ipcMain.handle('get-chaoxing-skin', () => {
            return chaoxingSkinEnabled;
        });

        ipcMain.on('get-chaoxing-skin-sync', (event) => {
            event.returnValue = chaoxingSkinEnabled;
        });

        ipcMain.handle('get-app-version', () => {
            return app.getVersion();
        });

    ipcMain.on('set-title', (event, title) => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.setTitle(title);
            }
        });

        ipcMain.handle('check-update-local', async () => {
            return checkForLocalUpdate();
        });

        ipcMain.handle('fetch-update-info', async (event, url) => {
            return new Promise((resolve, reject) => {
                const req = http.get(url, (res) => {
                    let body = '';
                    res.on('data', chunk => body += chunk);
                    res.on('end', () => resolve({ status: res.statusCode, body }));
                });
                req.on('error', (err) => reject(err));
                req.setTimeout(5000, () => { req.destroy(); reject(new Error('Timeout')); });
            });
        });

        ipcMain.handle('open-xxt-window', async () => {
            if (xxtLoginWindow && !xxtLoginWindow.isDestroyed()) {
                xxtLoginWindow.focus();
                return;
            }
            mainWindow.webContents.send('xxt-login-state', true);
            xxtSession = session.fromPartition('persist:xxt');
            // 重置为默认浏览器 UA，避免使用之前缓存的 APP UA 破坏登录页
            xxtSession.setUserAgent('');

            const loginUrl = 'https://passport2.chaoxing.com/login?loginType=1&fid=&newversion=true&refer=https%3A%2F%2Fk.chaoxing.com%2Fres%2Fstudy%2FloginComplete.html%3Ft%3D' + Date.now() + '&pcxxtpage=2';
            const xxtUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) cxstudy/1.4.2 Chrome/126.0.6478.234 Electron/31.6.0 Safari/537.36 osVersion_10.0.26200 osArch_0 (schild:87d6ef89e0106fcbbceb33718d1eb91c) (device:x64) Language/zh_CN com.chaoxing.cxstudy/ChaoXingStudy_1000371_1.4.2_windows_pc';
            xxtLoginWindow = new BrowserWindow({
                width: 420,
                height: 610,
                minWidth: 380,
                minHeight: 500,
                parent: mainWindow,
                modal: false,
                title: '学习通登录',
                icon: path.join(__dirname, 'icon.ico'),
                webPreferences: {
                    session: xxtSession,
                    preload: path.join(__dirname, 'xxt-preload.js'),
                    nodeIntegration: false,
                    contextIsolation: false,
                    webSecurity: false
                }
            });
            xxtLoginWindow.webContents.setUserAgent(xxtUA);
            xxtLoginWindow.loadURL(loginUrl);
            xxtSession.webRequest.onBeforeRequest((details, callback) => {
                if (details.resourceType === 'xhr' || details.resourceType === 'fetch' || details.method === 'POST') {
                    console.log('[XXT-REQ]', details.method, details.resourceType, details.url.substring(0, 150));
                }
                callback({});
            });
            xxtLoginWindow.webContents.setWindowOpenHandler(({ url }) => {
                console.log('[XXT-LOGIN] windowOpenHandler:', url);
                if (/^(jsbridge|cxstudy):\/\//.test(url)) {
                    console.log('[XXT-LOGIN] blocked jsbridge/cxstudy window.open');
                    return { action: 'deny' };
                }
                if (url && /^https?:\/\//.test(url)) {
                    xxtLoginWindow.loadURL(url);
                }
                return { action: 'deny' };
            });
            xxtLoginWindow.webContents.on('will-navigate', (e, url) => {
                console.log('[XXT-LOGIN] will-navigate:', url);
                if (/^(jsbridge|cxstudy):\/\//.test(url)) { e.preventDefault(); console.log('[XXT-LOGIN] blocked jsbridge/cxstudy navigation'); return; }
            });
            xxtLoginWindow.webContents.on('did-finish-load', () => {
                const currentUrl = xxtLoginWindow.webContents.getURL();
                console.log('[XXT-LOGIN] did-finish-load:', currentUrl);
                if (currentUrl.includes('/loginComplete')) {
                    console.log('[XXT-LOGIN] loginComplete loaded, extracting credentials...');
                    xxtLoginWindow.webContents.executeJavaScript('window.MainWindowHelper && window.MainWindowHelper.extractCredentials && window.MainWindowHelper.extractCredentials()').catch(function() {});
                    var localPending = pendingSsoCreds;
                    pendingSsoCreds = null;
                    setTimeout(function() {
                        (async function() {
                            var creds = getEasemobCredentials();
                            if (!creds && localPending) {
                                console.log('[Main] 无已存储凭据，延迟调用 SSO（cookies已就绪）...');
                                try {
                                    var result = await performDelayedSso(localPending);
                                    if (result && result.huanxinId) {
                                        saveEasemobCredentials(result.huanxinId, result.hxToken);
                                        creds = { huanxinId: result.huanxinId, hxToken: result.hxToken };
                                        console.log('[Main] 延迟 SSO 成功！');
                                    } else if (result && result.imAccount) {
                                        console.log('[Main] 延迟 SSO 返回 imAccount:', result.imAccount.username);
                                        creds = { imAccount: result.imAccount };
                                    } else {
                                        console.log('[Main] 延迟 SSO 失败:', JSON.stringify(result).substring(0, 200));
                                    }
                                } catch(e) { console.log('[Main] 延迟 SSO 异常:', e); }
                            }
                            xxtLoginWindow.close();
                            mainWindow.webContents.send('xxt-login-success', [
                                'https://mooc2-ans.chaoxing.com/visit/interaction',
                                'https://homepage.chaoxing.com',
                                'https://i.chaoxing.com/'
                            ]);
                            if (creds) { console.log('[Main] 转发凭据到主窗口'); mainWindow.webContents.send('easemob-credentials', creds); }
                            else {
                                console.log('[Main] 无已存储凭据，3秒后重试...');
                                setTimeout(function() {
                                    var retryCreds = getEasemobCredentials();
                                    if (retryCreds && mainWindow && mainWindow.webContents) {
                                        console.log('[Main] 重试成功，转发凭据');
                                        mainWindow.webContents.send('easemob-credentials', retryCreds);
                                    } else {
                                        console.log('[Main] 重试失败，SSO 仍未返回凭据');
                                    }
                                }, 3000);
                            }
                        })();
                    }, 2000);
                }
            });
            xxtLoginWindow.webContents.on('did-navigate', (e, url) => {
                console.log('[XXT-LOGIN] did-navigate:', url);
            });
            xxtLoginWindow.webContents.on('will-redirect', (e, url) => {
                console.log('[XXT-LOGIN] will-redirect:', url);
            });
            xxtLoginWindow.on('closed', () => {
                xxtLoginWindow = null;
                mainWindow.webContents.send('xxt-login-state', false);
            });
        });

        ipcMain.on('register-xxt-webview', (event, webContentsId) => {
            xxtWebContentsIds.add(webContentsId);
            console.log('[Main] register-xxt-webview:', webContentsId, 'total:', xxtWebContentsIds.size);
        });

        ipcMain.on('register-home-browser-webview', (event, webContentsId) => {
            homeBrowserWcIds.add(webContentsId);
            console.log('[Main] register-home-browser-webview:', webContentsId, 'total:', homeBrowserWcIds.size);
        });

        ipcMain.handle('xxt-check-cookies', async () => {
            const xxtSession = session.fromPartition('persist:xxt');
            try {
                const cookies = await xxtSession.cookies.get({});
                const cxCookies = cookies.filter(c => c.domain && c.domain.includes('chaoxing.com'));
                console.log('[XXT] check-cookies: total=' + cookies.length + ', chaoxing=' + cxCookies.length + ':', cxCookies.map(c => c.name + '@' + c.domain).join(', '));
                return cxCookies.length > 0;
            } catch (e) { console.error('[XXT] check-cookies error:', e); return false; }
        });

        ipcMain.handle('xxt-logout', async () => {
            const xxtSession = session.fromPartition('persist:xxt');
            try {
                const cookies = await xxtSession.cookies.get({});
                for (const cookie of cookies) {
                    const url = (cookie.secure ? 'https://' : 'http://') + cookie.domain.replace(/^\./, '');
                    await xxtSession.cookies.remove(url, cookie.name);
                }
            } catch (e) {
                console.error('[XXT-LOGOUT] Failed to clear cookies:', e);
            }
            try {
                await xxtSession.clearStorageData({ storages: ['localstorage', 'indexdb', 'serviceworkers', 'cachestorage'] });
            } catch (e) {}
            try { xxtImInfoCache.data = null; } catch (e) {}
            try { fs.unlinkSync(path.join(app.getPath('userData'), 'xxt-official-chat-db.json')); } catch (e) {}
        });

        // 环信凭据存储
        const CREDENTIALS_PATH = path.join(app.getPath('userData'), 'easemob-credentials.json');
        function saveEasemobCredentials(huanxinId, hxToken) {
            try {
                const encrypted = safeStorage.encryptString(hxToken);
                fs.writeFileSync(CREDENTIALS_PATH, JSON.stringify({ huanxinId, hxToken: encrypted.toString('base64') }));
                console.log('[Main] 环信凭据已保存:', huanxinId);
            } catch (e) { console.error('[Main] 保存环信凭据失败:', e); }
        }
        function getEasemobCredentials() {
            try {
                if (!safeStorage.isEncryptionAvailable()) { console.log('[Main] safeStorage 不可用'); return null; }
                const data = JSON.parse(fs.readFileSync(CREDENTIALS_PATH, 'utf-8'));
                const buffer = Buffer.from(data.hxToken, 'base64');
                const hxToken = safeStorage.decryptString(buffer);
                return { huanxinId: data.huanxinId, hxToken };
            } catch (e) { return null; }
        }
        function clearEasemobCredentials() {
            try { fs.unlinkSync(CREDENTIALS_PATH); console.log('[Main] 环信凭据已清除'); } catch (e) {}
        }

        // 学习通通话接口签名 GET（主进程发起，绕开渲染进程 CORS）
        ipcMain.handle('xxt-signed-get', async (event, baseUrl, params) => {
            try {
                if (!baseUrl || !/^https:\/\/im\.chaoxing\.com\/apis\//.test(baseUrl)) {
                    return { result: -1, error: '非法地址' };
                }
                var p = Object.assign({}, params || {}, { token: 'cxxxt1993', _time: Date.now() });
                // 与官方 TokenUtil.getEncRequestUrl 一致：参数按 key 字典序，inf_enc 追加在末尾
                var queryParts = Object.keys(p).sort().map(function(k) { return k + '=' + encodeURI(p[k]); });
                var infEnc = crypto.createHash('md5').update(queryParts.join('&') + '&_key=SVnjMTypYuMCO&X').digest('hex');
                var url = baseUrl + '?' + queryParts.join('&') + '&inf_enc=' + infEnc;
                var xxtUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) cxstudy/1.4.5 Chrome/150.0.7871.224 Electron/43.4.0 Safari/537.36 osVersion_10.0.26300 osArch_0 (schild:7204d6e5f16219ffd702bf20b1ac393a) (device:x64) Language/zh_CN com.chaoxing.cxstudy/ChaoXingStudy_1000371_1.4.5_windows_pc_202611041930_258 (@Kalimdor)_441cf2e6072446a690668944fdd0a90e668c6c307f2c0605af5278a91e35b771';
                var cookieHeader = '';
                if (xxtSession) {
                    try {
                        var cookies = await xxtSession.cookies.get({});
                        cookieHeader = cookies.filter(function(c) {
                            return !c.domain || /\.?chaoxing\.com$/i.test(c.domain);
                        }).map(function(c) { return c.name + '=' + c.value; }).join('; ');
                    } catch (e) {}
                }
                var headers = {
                    'User-Agent': xxtUA,
                    'Accept': 'application/json, text/plain, */*',
                    'accept-language': 'zh-CN',
                    'X-Requested-With': 'com.chaoxing.cxstudy'
                };
                if (cookieHeader) headers['Cookie'] = cookieHeader;
                console.log('[Main] xxt-signed-get', url, 'cookies=' + (cookieHeader ? cookieHeader.split('; ').length : 0));
                return await new Promise(function(resolve, reject) {
                    var req = https.request(url, {
                        method: 'GET',
                        headers: headers
                    }, function(res) {
                        var body = '';
                        res.setEncoding('utf8');
                        res.on('data', function(chunk) { body += chunk; });
                        res.on('end', function() {
                            try { resolve(JSON.parse(body)); }
                            catch (e) { resolve({ result: -1, error: '响应非JSON: ' + body.substring(0, 200) }); }
                        });
                    });
                    req.on('error', reject);
                    req.setTimeout(10000, function() { req.destroy(new Error('请求超时')); });
                    req.end();
                });
            } catch (e) {
                return { result: -1, error: e.message || String(e) };
            }
        });

        ipcMain.on('xxt-debug-log', (event, msg) => { console.log('[xxt-preload]', msg); });

        // 暂存登录窗口发来的明文凭据，用于 loginComplete 后延迟 SSO
        var pendingSsoCreds = null;

        // SSO 登录：主进程发起 HTTP 请求（携带 xxtSession cookies）
        ipcMain.on('xxt-sso-login', async (event, creds) => {
            console.log('[Main] SSO: 收到明文凭据, username=' + creds.username);
            pendingSsoCreds = creds;  // 暂存，供 loginComplete 后延迟重试

            // 获取 xxtSession 的 cookies 并构建 Cookie header
            var cookieHeader = '';
            if (xxtSession) {
                try {
                    var cookies = await xxtSession.cookies.get({});
                    cookieHeader = cookies.map(function(c) { return c.name + '=' + c.value; }).join('; ');
                    console.log('[Main] SSO: 携带 ' + cookies.length + ' 个 cookies');
                } catch(e) {
                    console.log('[Main] SSO: 获取 cookies 失败: ' + e.message);
                }
            } else {
                console.log('[Main] SSO: xxtSession 未初始化');
            }

            var fullXxtUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) cxstudy/1.4.2 Chrome/126.0.6478.234 Electron/31.6.0 Safari/537.36 osVersion_10.0.26200 osArch_0 (schild:87d6ef89e0106fcbbceb33718d1eb91c) (device:x64) Language/zh_CN com.chaoxing.cxstudy/ChaoXingStudy_1000371_1.4.2_windows_pc';
            var body = 'username=' + encodeURIComponent(creds.username) + '&password=' + encodeURIComponent(creds.password);
            var reqHeaders = {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Content-Length': Buffer.byteLength(body),
                'User-Agent': fullXxtUA
            };
            if (cookieHeader) {
                reqHeaders['Cookie'] = cookieHeader;
            }

            var req = https.request('https://sso.chaoxing.com/apis/login/userLogin4Uname.do', {
                method: 'POST',
                headers: reqHeaders
            }, function(res) {
                console.log('[Main] SSO: HTTP状态码=' + res.statusCode);
                var data = '';
                res.on('data', function(chunk) { data += chunk; });
                res.on('end', function() {
                    console.log('[Main] SSO: 原始响应=' + data.substring(0, 500));
                    try {
                        var json = JSON.parse(data);
                        console.log('[Main] SSO: result=' + json.result + ', msg keys=' + (json.msg ? Object.keys(json.msg).join(',') : 'null'));
                        if (json.result === 1 && json.msg && json.msg.huanxinId && json.msg.hxToken) {
                            console.log('[Main] SSO: 凭据获取成功! huanxinId=' + json.msg.huanxinId.substring(0, 60) + '...');
                            saveEasemobCredentials(json.msg.huanxinId, json.msg.hxToken);
                            if (mainWindow && mainWindow.webContents) {
                                mainWindow.webContents.send('easemob-credentials', {
                                    huanxinId: json.msg.huanxinId,
                                    hxToken: json.msg.hxToken
                                });
                            }
                        } else {
                            console.log('[Main] SSO: 未获取到凭据, msg keys=' + (json.msg ? Object.keys(json.msg).slice(0, 10).join(',') : 'null'));
                        }
                    } catch(e) {
                        console.log('[Main] SSO: JSON解析失败: ' + e.message + ', raw=' + data.substring(0, 200));
                    }
                });
            });
            req.on('error', function(err) {
                console.log('[Main] SSO: 请求失败 ' + err.message);
            });
            req.write(body);
            req.end();
        });

        ipcMain.on('xxt-login-credentials', (event, creds) => {
            console.log('[Main] 收到环信凭据:', creds.huanxinId);
            saveEasemobCredentials(creds.huanxinId, creds.hxToken);
            if (mainWindow && mainWindow.webContents) {
                mainWindow.webContents.send('easemob-credentials', creds);
            }
        });

        // loginComplete 后延迟调用 SSO（此时 cookies 已就绪）
        async function performDelayedSso(creds) {
            var fullXxtUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) cxstudy/1.4.2 Chrome/126.0.6478.234 Electron/31.6.0 Safari/537.36 osVersion_10.0.26200 osArch_0 (schild:87d6ef89e0106fcbbceb33718d1eb91c) (device:x64) Language/zh_CN com.chaoxing.cxstudy/ChaoXingStudy_1000371_1.4.2_windows_pc';
            var cookieHeader = '';
            if (xxtSession) {
                try {
                    var cookies = await xxtSession.cookies.get({});
                    cookieHeader = cookies.map(function(c) { return c.name + '=' + c.value; }).join('; ');
                    console.log('[Main] delayedSso: 携带 ' + cookies.length + ' 个 cookies');
                } catch(e) { console.log('[Main] delayedSso: 获取 cookies 失败: ' + e.message); }
            }
            var body = 'username=' + encodeURIComponent(creds.username) + '&password=' + encodeURIComponent(creds.password);
            return new Promise(function(resolve) {
                var req = https.request('https://sso.chaoxing.com/apis/login/userLogin4Uname.do', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/x-www-form-urlencoded',
                        'Content-Length': Buffer.byteLength(body),
                        'User-Agent': fullXxtUA,
                        'X-Requested-With': 'com.chaoxing.cxstudy',
                        'platform': 'pc',
                        'Accept': 'application/json, text/plain, */*',
                        'Referer': 'https://passport2.chaoxing.com/',
                        'Origin': 'https://passport2.chaoxing.com'
                    }
                }, function(res) {
                    var data = '';
                    res.on('data', function(chunk) { data += chunk; });
                    res.on('end', function() {
                        console.log('[Main] delayedSso: HTTP ' + res.statusCode + ', body=' + data.substring(0, 800));
                        try {
                            var json = JSON.parse(data);
                            if (json && json.result === 1 && json.msg) xxtSsoUser = json.msg;
                            var imAccount = (json.msg && json.msg.imAccount) || (json.msg && json.msg.accountInfo && json.msg.accountInfo.imAccount) || null;
                            if (json.result === 1 && json.msg && json.msg.huanxinId && json.msg.hxToken) {
                                resolve({ huanxinId: json.msg.huanxinId, hxToken: json.msg.hxToken });
                            } else if (imAccount && imAccount.username && imAccount.password) {
                                resolve({ imAccount: imAccount });
                            } else {
                                resolve({ error: '无环信凭据', result: json.result });
                            }
                        } catch(e) { resolve({ error: 'JSON解析失败: ' + e.message }); }
                    });
                });
                req.on('error', function(err) { resolve({ error: '请求失败: ' + err.message }); });
                req.write(body);
                req.end();
            });
        }

        ipcMain.on('xxt-gettoken-response', (event, resp) => {
            console.log('[Main] getToken webview resp:', JSON.stringify(resp).substring(0, 500));
        });

        ipcMain.handle('get-xxt-preload-path', () => path.join(__dirname, 'xxt-preload.js'));
        ipcMain.handle('get-webview-preload-path', () => path.join(__dirname, 'webview-preload.js'));

        // 内嵌官方学习通聊天页：本地静态服务 + 原生桥接（令牌/用户/设备/请求代理）
        const XXT_OFFICIAL_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) cxstudy/1.4.5 Chrome/150.0.7871.224 Electron/43.4.0 Safari/537.36 osVersion_10.0.26300 osArch_0 (schild:7204d6e5f16219ffd702bf20b1ac393a) (device:x64) Language/zh_CN com.chaoxing.cxstudy/ChaoXingStudy_1000371_1.4.5_windows_pc_202611041930_258 (@Kalimdor)_441cf2e6072446a690668944fdd0a90e668c6c307f2c0605af5278a91e35b771';
        const XXT_SIGN_TOKEN = 'cxxxt1993';
        const XXT_SIGN_KEY = 'SVnjMTypYuMCO&X';
        const XXT_URL_KEYS = {
            '/classSpace/getSyncClass': { key: 'uhZxJkJmck', signFormat: '{chatId}{_key_}' },
            '/classSpace/addSpaceUser': { key: 'uhZxJkJmck', signFormat: '{chatId}{userIds}{role}{_key_}' },
            '/classSpace/delSpaceUser': { key: 'uhZxJkJmck', signFormat: '{chatId}{userIds}{_key_}' },
            '/mycourse/toquery_basisclient': { key: 'F0hZ~/@-4]Pv', signFormat: '{userid}&{type}{_key_}' }
        };
        let xxtOfficialUser = { uid: '', puid: '', name: '', avatar: '' };
        let xxtSsoUser = null;
        let xxtImInfoCache = { data: null, at: 0 };

        function xxtOfficialSession() {
            if (!xxtSession) {
                try { xxtSession = session.fromPartition('persist:xxt'); } catch (e) {}
            }
            return xxtSession;
        }

        async function xxtOfficialCookieHeader(targetUrl) {
            const ses = xxtOfficialSession();
            if (!ses) return '';
            try {
                const cookies = await ses.cookies.get({ url: targetUrl });
                return (cookies || []).map(function (c) { return c.name + '=' + c.value; }).join('; ');
            } catch (e) { return ''; }
        }

        function xxtOfficialHttp(method, urlStr, headers, body, timeoutMs) {
            return new Promise(function (resolve, reject) {
                let parsed;
                try { parsed = new URL(urlStr); } catch (e) { reject(e); return; }
                const mod = parsed.protocol === 'http:' ? http : https;
                const opts = { method: method, headers: headers || {} };
                if (body != null) opts.headers['Content-Length'] = Buffer.byteLength(body);
                const req = mod.request(parsed, opts, function (res) {
                    const chunks = [];
                    res.on('data', function (c) { chunks.push(c); });
                    res.on('end', function () {
                        resolve({ statusCode: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') });
                    });
                });
                req.setTimeout(timeoutMs || 15000, function () { try { req.destroy(new Error('timeout')); } catch (e) {} });
                req.on('error', reject);
                if (body != null) req.write(body);
                req.end();
            });
        }

        async function xxtFetchImInfo(force) {
            if (!force && xxtImInfoCache.data && (Date.now() - xxtImInfoCache.at) < 60000) return xxtImInfoCache.data;
            const apiUrl = 'https://learn.chaoxing.com/apis/user/getUserImToken';
            try {
                const cookie = await xxtOfficialCookieHeader(apiUrl);
                if (!cookie) { console.log('[XXT-Official] getUserImToken: 无学习通 cookies'); return null; }
                const resp = await xxtOfficialHttp('GET', apiUrl, {
                    'User-Agent': XXT_OFFICIAL_UA,
                    'Accept': 'application/json, text/plain, */*',
                    'Cookie': cookie
                }, null, 12000);
                let json = null;
                try { json = JSON.parse(resp.body || ''); } catch (e) {}
                if (!json) { console.log('[XXT-Official] getUserImToken: HTTP ' + resp.statusCode + ' 非 JSON'); return null; }
                if (json.result === 1 && json.msg) {
                    const m = json.msg;
                    const info = {
                        fid: m.fid != null ? String(m.fid) : '',
                        pic: m.pic || '',
                        dept: m.dept != null ? String(m.dept) : '',
                        schoolname: m.schoolname || '',
                        tuid: m.uid != null ? String(m.uid) : '',
                        puid: m.puid != null ? String(m.puid) : '',
                        hxToken: m.hxToken || '',
                        name: m.name || m.uname || m.nick || ''
                    };
                    if (info.tuid && info.puid && info.hxToken) {
                        xxtImInfoCache.data = info;
                        xxtImInfoCache.at = Date.now();
                        console.log('[XXT-Official] getUserImToken 成功: uid=' + info.tuid + ', puid=' + info.puid + ', tokenLen=' + info.hxToken.length);
                        return info;
                    }
                }
                console.log('[XXT-Official] getUserImToken 失败: ' + String(resp.body || '').substring(0, 200));
                return null;
            } catch (e) {
                console.log('[XXT-Official] getUserImToken 异常: ' + (e && e.message ? e.message : e));
                return null;
            }
        }

        async function xxtOfficialGetImInfo() {
            let info = await xxtFetchImInfo();
            if (!info) {
                try {
                    const creds = getEasemobCredentials();
                    if (creds && creds.huanxinId && creds.hxToken && xxtOfficialUser && xxtOfficialUser.uid && xxtOfficialUser.puid) {
                        info = {
                            fid: '', pic: '', dept: '', schoolname: '',
                            tuid: String(xxtOfficialUser.uid),
                            puid: String(xxtOfficialUser.puid),
                            hxToken: creds.hxToken
                        };
                        console.log('[XXT-Official] getImInfo 使用缓存凭据兜底: uid=' + info.tuid);
                    }
                } catch (e) {}
            }
            return info || null;
        }

        async function xxtOfficialGetUser() {
            const info = await xxtFetchImInfo();
            const u = xxtOfficialUser || {};
            const sso = xxtSsoUser || {};
            const uid = String((info && info.tuid) || u.uid || sso.uid || '');
            const puid = String((info && info.puid) || u.puid || sso.puid || '');
            if (!uid || !puid) return null;
            const fid = String((info && info.fid) || sso.fid || '');
            const schoolname = (info && info.schoolname) || sso.schoolname || '';
            const pic = (info && info.pic) || sso.pic || u.avatar || ('https://photo.chaoxing.com/p/' + puid + '_80');
            let unitConfigInfos = Array.isArray(sso.unitConfigInfos) ? sso.unitConfigInfos : [];
            if (!unitConfigInfos.length) unitConfigInfos = [{ fid: fid || '', schoolname: schoolname, uname: sso.uname || u.name || '', status: '0' }];
            return {
                uid: uid,
                puid: puid,
                name: u.name || (info && info.name) || sso.name || sso.uname || sso.nick || '',
                uname: sso.uname || '',
                nick: sso.nick || '',
                pic: pic,
                avatar: pic,
                fid: fid,
                dept: (info && info.dept) || sso.dept || '',
                schoolname: schoolname,
                fullpinyin: sso.fullpinyin || '',
                unitConfigInfos: unitConfigInfos
            };
        }

        function xxtOfficialPcDeviceInfo() {
            let deviceId = '';
            const idFile = path.join(app.getPath('userData'), 'xxt-official-device.json');
            try {
                const saved = JSON.parse(fs.readFileSync(idFile, 'utf8'));
                if (saved && saved.deviceId) deviceId = String(saved.deviceId);
            } catch (e) {}
            if (!deviceId) {
                deviceId = (typeof crypto.randomUUID === 'function') ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex');
                try { fs.writeFileSync(idFile, JSON.stringify({ deviceId: deviceId })); } catch (e) {}
            }
            const osName = process.platform === 'win32' ? 'windows' : (process.platform === 'darwin' ? 'mac' : 'linux');
            return {
                productId: 1000371,
                clientType: 'xxt',
                deviceId: deviceId,
                appName: '学习通',
                deviceName: os.hostname() || 'PC',
                os: osName,
                autoLoginStatus: false,
                nextLoginNoConfirm: false
            };
        }

        function xxtMd5(str) {
            return crypto.createHash('md5').update(String(str), 'utf8').digest('hex');
        }

        function xxtBuildRequestParams(p) {
            if (!p) return '';
            const gp = p.getParams;
            const pp = p.postParams;
            const hasGet = gp && JSON.stringify(gp) !== '{}';
            const hasPost = pp && JSON.stringify(pp) !== '{}';
            if (!hasGet && !hasPost) return '';
            const g = {};
            if (gp) { for (const k in gp) { if (Object.prototype.hasOwnProperty.call(gp, k)) g[k] = gp[k]; } }
            if (p.allParamSign === true) {
                const arrAll = [];
                if (p.tokenSign) { g.token = XXT_SIGN_TOKEN; g._time = Date.now(); }
                const ignore = String(p.ignoreParamSign || '').split(',').filter(Boolean);
                const mapAll = {};
                for (const k in g) {
                    if (!Object.prototype.hasOwnProperty.call(g, k)) continue;
                    arrAll.push(k + '=' + (g[k] == null ? '' : g[k]));
                    if (ignore.indexOf(k) < 0) mapAll[k] = g[k] == null ? '' : g[k];
                }
                if (hasPost) {
                    for (const k in pp) {
                        if (!Object.prototype.hasOwnProperty.call(pp, k)) continue;
                        if (ignore.indexOf(k) < 0) mapAll[k] = pp[k] == null ? '' : pp[k];
                    }
                }
                if (p.tokenSign && p.allParamSign) {
                    const keysAll = Object.keys(mapAll).sort();
                    const partsAll = keysAll.map(function (k) { return k + '=' + mapAll[k]; });
                    arrAll.push('inf_enc=' + xxtMd5(partsAll.join('&') + '&_key=' + XXT_SIGN_KEY));
                }
                return '?' + arrAll.join('&');
            }
            const arr = [];
            if (p.tokenSign && gp) { g.token = XXT_SIGN_TOKEN; g._time = Date.now(); }
            if (p.genSign) {
                const sv = XXT_URL_KEYS[p.url || ''];
                if (sv && sv.key && sv.signFormat) {
                    const ext = p.genSignMoreParmas || {};
                    const fmt = sv.signFormat.replace(/\{(.+?)\}/g, function (m, key) {
                        let val;
                        if (key === '_key_') val = sv.key || '';
                        else {
                            if (typeof val === 'undefined' && gp && Object.prototype.hasOwnProperty.call(gp, key)) val = gp[key];
                            if (typeof val === 'undefined' && hasPost && pp && Object.prototype.hasOwnProperty.call(pp, key)) val = pp[key];
                            if (typeof val === 'undefined' && ext && Object.prototype.hasOwnProperty.call(ext, key)) val = ext[key];
                        }
                        return typeof val === 'undefined' ? '' : String(val);
                    });
                    arr.push('enc=' + xxtMd5(fmt));
                }
            }
            const map = {};
            for (const k in g) { if (Object.prototype.hasOwnProperty.call(g, k)) map[k] = g[k] == null ? '' : g[k]; }
            const keys = Object.keys(map).sort();
            for (let i = 0; i < keys.length; i++) arr.push(keys[i] + '=' + map[keys[i]]);
            if (p.tokenSign) arr.push('inf_enc=' + xxtMd5(arr.join('&') + '&_key=' + XXT_SIGN_KEY));
            return arr.length ? '?' + arr.join('&') : '';
        }

        function xxtBuildPostPayload(pp) {
            if (pp == null) return { body: '', contentType: 'application/x-www-form-urlencoded' };
            if (typeof pp === 'string') return { body: pp, contentType: 'application/x-www-form-urlencoded' };
            const boundary = '----WebKitFormBoundary' + crypto.randomBytes(12).toString('hex');
            let s = '';
            for (const k in pp) { if (Object.prototype.hasOwnProperty.call(pp, k)) s += '--' + boundary + '\r\nContent-Disposition: form-data; name="' + k + '"\r\n\r\n' + (pp[k] == null ? '' : String(pp[k])) + '\r\n'; }
            s += '--' + boundary + '--\r\n';
            return { body: s, contentType: 'multipart/form-data; boundary=' + boundary };
        }

        function xxtOfficialEncUrl(url, postParams) {
            const u = new URL(url);
            const g = {};
            u.searchParams.forEach(function (value, key) { g[key] = encodeURI(value); });
            const base = u.origin + u.pathname;
            const q = xxtBuildRequestParams({ url: base, tokenSign: true, getParams: g, postParams: postParams });
            return base + q;
        }

        async function xxtOfficialDoRequest(method, url, body, contentType) {
            const cookie = await xxtOfficialCookieHeader(url);
            const headers = {
                'User-Agent': XXT_OFFICIAL_UA,
                'Accept': 'application/json, text/plain, */*'
            };
            if (cookie) headers['Cookie'] = cookie;
            if (method === 'POST') headers['Content-Type'] = contentType || 'application/x-www-form-urlencoded';
            return await xxtOfficialHttp(method, url, headers, method === 'POST' ? (body || '') : null, 15000);
        }

        async function xxtOfficialGenRequest(opts) {
            if (!opts || !opts.url) return { result: 0, msg: '请检请求配置' };
            let full = String(opts.url);
            if (!/^https?:\/\//i.test(full)) {
                let base = opts.baseUrl || '';
                if (!base) { try { base = new URL(full).origin; } catch (e) { base = ''; } }
                if (!base) return { result: 0, msg: 'net interface return error' };
                full = base.replace(/\/+$/, '') + (full.charAt(0) === '/' ? '' : '/') + full;
            }
            let q = '';
            try { q = xxtBuildRequestParams(opts); } catch (e) {}
            const method = String(opts.method || 'post').toLowerCase() === 'get' ? 'GET' : 'POST';
            const payload = method === 'POST' ? xxtBuildPostPayload(opts.postParams) : { body: null, contentType: null };
            const finalUrl = full + q;
            console.log('[XXT-Official] genRequest ' + method + ' ' + finalUrl.substring(0, 180));
            try {
                const resp = await xxtOfficialDoRequest(method, finalUrl, payload.body, payload.contentType);
                if (resp.statusCode < 200 || resp.statusCode >= 300) {
                    console.log('[XXT-Official] genRequest HTTP ' + resp.statusCode + ': ' + String(resp.body || '').substring(0, 160));
                    return { result: 0, msg: 'net interface return error' };
                }
                try { return JSON.parse(resp.body); } catch (e) { return { result: 0, msg: 'net interface return error' }; }
            } catch (e) {
                console.log('[XXT-Official] genRequest 异常: ' + (e && e.message ? e.message : e));
                return { result: 0, msg: 'net interface return error' };
            }
        }

        async function xxtOfficialNetRequest(opts) {
            if (!opts || !opts.url) return { result: -1 };
            const method = String(opts.method || 'get').toLowerCase() === 'post' ? 'POST' : 'GET';
            let finalUrl = String(opts.url);
            if (opts.tokenSign) finalUrl = xxtOfficialEncUrl(finalUrl, method === 'POST' ? opts.postParams : undefined);
            const payload = method === 'POST' ? xxtBuildPostPayload(opts.postParams) : { body: null, contentType: null };
            try {
                const resp = await xxtOfficialDoRequest(method, finalUrl, payload.body, payload.contentType);
                if (resp.statusCode < 200 || resp.statusCode >= 300) return { result: -1 };
                try { return JSON.parse(resp.body); } catch (e) { return { result: -1 }; }
            } catch (e) { return { result: -1 }; }
        }

        ipcMain.handle('get-xxt-official-url', async () => {
            const base = await startXxtOfficialServer(path.join(__dirname, 'xxt-official'));
            return base + '/index.html';
        });
        ipcMain.handle('get-xxt-official-preload-path', () => path.join(__dirname, 'xxt-official-preload.js'));
        ipcMain.handle('set-xxt-official-user', (event, u) => {
            u = u || {};
            xxtOfficialUser = {
                uid: u.uid != null ? String(u.uid) : '',
                puid: u.puid != null ? String(u.puid) : '',
                name: u.name || '',
                avatar: u.avatar || ''
            };
            try { xxtImInfoCache.data = null; } catch (e) {}
            return true;
        });
        ipcMain.handle('get-xxt-official-user', () => xxtOfficialUser);
        ipcMain.handle('xxt-official-get-users', async (event, opts) => {
            opts = opts || {};
            try {
                let myPuid = (xxtOfficialUser && xxtOfficialUser.puid) ? String(xxtOfficialUser.puid) : '';
                if (!myPuid) {
                    const info = await xxtOfficialGetImInfo();
                    if (info && info.puid) myPuid = String(info.puid);
                }
                if (!myPuid) return [];
                const post = {};
                if (Array.isArray(opts.tuids) && opts.tuids.length) post.tuids = opts.tuids.map(String).join(',');
                else if (opts.tuids) post.tuids = String(opts.tuids);
                if (Array.isArray(opts.puids) && opts.puids.length) post.puids = opts.puids.map(String).join(',');
                else if (opts.puids) post.puids = String(opts.puids);
                if (!post.tuids && !post.puids) return [];
                const r = await xxtOfficialGenRequest({
                    baseUrl: 'https://useryd.chaoxing.com',
                    url: '/apis/user/getUsers4C',
                    getParams: { puid: myPuid },
                    postParams: post,
                    tokenSign: true,
                    method: 'post'
                });
                if (r && r.result === 1 && Array.isArray(r.data)) return r.data;
                return [];
            } catch (e) {
                return [];
            }
        });
        ipcMain.handle('xxt-official-get-im-info', async () => await xxtOfficialGetImInfo());
        ipcMain.handle('xxt-official-get-user', async () => await xxtOfficialGetUser());
        ipcMain.handle('xxt-official-pc-device-info', () => xxtOfficialPcDeviceInfo());
        ipcMain.handle('xxt-official-net-request', async (event, opts) => await xxtOfficialNetRequest(opts));
        ipcMain.handle('xxt-official-gen-request', async (event, opts) => await xxtOfficialGenRequest(opts));
        const xxtEasemobPending = new Map();
        ipcMain.on('xxt-official-easemob-res', (event, id, data) => {
            const p = xxtEasemobPending.get(String(id));
            if (!p) return;
            xxtEasemobPending.delete(String(id));
            clearTimeout(p.timer);
            try { p.resolve(data); } catch (e) {}
        });
        function xxtProxyRequest(action, payload) {
            return new Promise((resolve) => {
                if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.webContents) { resolve({ ok: false, error: 'no window' }); return; }
                const id = Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
                const timer = setTimeout(() => { xxtEasemobPending.delete(id); resolve({ ok: false, error: 'timeout' }); }, 12000);
                xxtEasemobPending.set(id, { resolve, timer });
                try { mainWindow.webContents.send('xxt-official-easemob-req', { id, action, payload: payload || {} }); }
                catch (e) { clearTimeout(timer); xxtEasemobPending.delete(id); resolve({ ok: false, error: String(e) }); }
            });
        }
        ipcMain.handle('xxt-official-easemob-proxy', async (event, action, payload) => await xxtProxyRequest(action, payload));
        ipcMain.handle('__xxt_official_invoke__', async (event, channel) => {
            if (channel === '_getLanguage') return 'zh_CN';
            if (channel === '_countDeptPeople') return 0;
            return null;
        });
        ipcMain.handle('xxt-official-audio-call', async (event, puid) => {
            puid = String(puid == null ? '' : puid);
            if (!puid) return false;
            let uid = '', name = '';
            try {
                const info = await xxtOfficialGetImInfo();
                const myPuid = (info && info.puid) || (xxtOfficialUser && xxtOfficialUser.puid) || '';
                const r1 = await xxtOfficialGenRequest({ baseUrl: 'https://useryd.chaoxing.com', url: '/apis/user/getUsers4C', getParams: { puid: myPuid }, postParams: { puids: puid }, tokenSign: true, method: 'post' });
                const u1 = (r1 && r1.result === 1 && Array.isArray(r1.data)) ? r1.data[0] : null;
                if (u1) { uid = u1.uid != null ? String(u1.uid) : (u1.tuid != null ? String(u1.tuid) : ''); name = u1.name || u1.uname || u1.nick || ''; }
                if (!uid) {
                    const r2 = await xxtOfficialGenRequest({ baseUrl: 'https://useryd.chaoxing.com', url: '/apis/user/getUser', getParams: { puid: puid, myPuid: myPuid }, postParams: {}, tokenSign: true, method: 'post' });
                    const d = (r2 && (r2.data || r2.msg)) || {};
                    uid = d.uid != null ? String(d.uid) : (d.tuid != null ? String(d.tuid) : '');
                    name = d.name || d.uname || d.nick || '';
                }
            } catch (e) {}
            if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
                if (mainWindow.isMinimized()) { try { mainWindow.restore(); } catch (e) {} }
                mainWindow.webContents.send('xxt-official-audio-call', { puid: puid, uid: uid, name: name });
                return true;
            }
            return false;
        });
        ipcMain.on('xxt-official-db-load-sync', (event) => {
            try { event.returnValue = fs.readFileSync(path.join(app.getPath('userData'), 'xxt-official-chat-db.json'), 'utf8'); }
            catch (e) { event.returnValue = ''; }
        });
        ipcMain.on('xxt-official-db-save', (event, json) => {
            try { if (typeof json === 'string' && json.length < 30 * 1024 * 1024) fs.writeFileSync(path.join(app.getPath('userData'), 'xxt-official-chat-db.json'), json); } catch (e) {}
        });

        // ===== 自建学习通聊天页（xxt-chat.html）数据与事件 =====
        let xxtChatWcId = 0;
        let xxtChatDb = null;
        function xxtChatDbPath() { return path.join(app.getPath('userData'), 'xxt-official-chat-db.json'); }
        function xxtChatDbInit() {
            if (xxtChatDb) return xxtChatDb;
            let s = null;
            try { s = JSON.parse(fs.readFileSync(xxtChatDbPath(), 'utf8')); } catch (e) {}
            xxtChatDb = { conversations: {}, messages: {}, msgContacts: {}, seq: (s && Number(s.seq)) || 1 };
            if (s && Array.isArray(s.conversations)) s.conversations.forEach(function(c) {
                if (!c || c.conversationKey == null) return;
                if (Array.isArray(c.avatarUrl)) c.avatarUrl = c.avatarUrl.join(',');
                xxtChatDb.conversations[String(c.conversationKey)] = c;
                if ((Number(c.id) || 0) >= xxtChatDb.seq) xxtChatDb.seq = (Number(c.id) || 0) + 1;
            });
            if (s && Array.isArray(s.messages)) s.messages.forEach(function(m) { if (m && m.msgid != null) xxtChatDb.messages[String(m.msgid)] = m; });
            if (s && Array.isArray(s.msgContacts)) s.msgContacts.forEach(function(c) { if (c && c.uid != null) xxtChatDb.msgContacts[String(c.uid)] = c; });
            return xxtChatDb;
        }
        function xxtChatDbWrite() {
            try {
                const d = xxtChatDbInit();
                const msgs = Object.values(d.messages);
                if (msgs.length > 1500) { msgs.sort(function(a,b){return (Number(a.time)||0)-(Number(b.time)||0);}); msgs.splice(0, msgs.length - 1500); d.messages = {}; msgs.forEach(function(m){ d.messages[m.msgid] = m; }); }
                fs.writeFileSync(xxtChatDbPath(), JSON.stringify({ conversations: Object.values(d.conversations), messages: Object.values(d.messages), msgContacts: Object.values(d.msgContacts), groups: [], groupMembers: [], seq: d.seq }));
            } catch (e) {}
        }
        function xxtChatConvUpsert(key, patch) {
            const d = xxtChatDbInit();
            key = String(key);
            const old = d.conversations[key] || { id: d.seq++, conversationKey: key, avatarUrl: '', name: key, conversationType: 'singleChat', fromId: key, fromName: '', latestMessage: '', latestMessageType: 'txt', latestMessageSendType: 'success', latestMessageId: '', latestSendTime: 0, unreadMessageNum: 0, puid: '', targetId: key, ext: '{}' };
            const row = Object.assign({}, old, patch || {});
            row.conversationKey = key;
            if (Array.isArray(row.avatarUrl)) row.avatarUrl = row.avatarUrl.join(',');
            d.conversations[key] = row;
            return row;
        }
        function xxtChatMergeConvs(list) {
            const d = xxtChatDbInit();
            (list || []).forEach(function(c) {
                if (!c || !c.key) return;
                const key = String(c.key);
                const old = d.conversations[key];
                if (!old || (Number(c.latestTime) || 0) >= (Number(old.latestSendTime) || 0)) {
                    xxtChatConvUpsert(key, {
                        name: c.name || (old && old.name) || key,
                        conversationType: c.isGroup ? 'groupChat' : 'singleChat',
                        latestMessage: c.latestMessage || (old && old.latestMessage) || '',
                        latestMessageType: c.latestType || 'txt',
                        latestSendTime: Number(c.latestTime) || (old && old.latestSendTime) || Date.now(),
                        unreadMessageNum: Number(c.unread) || 0,
                        puid: c.puid || (old && old.puid) || '',
                        fromId: c.isGroup ? '' : key,
                        ext: JSON.stringify(c.ext || {})
                    });
                }
                if (!c.isGroup) d.msgContacts[key] = Object.assign({ uid: key, name: c.name || key, nick: c.name || '', puid: c.puid || '' }, d.msgContacts[key] || {});
            });
            xxtChatDbWrite();
        }
        function xxtChatMsgToRow(raw, key) {
            const d = xxtChatDbInit();
            const id = String(raw.id || ('local_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)));
            if (d.messages[id]) return d.messages[id];
            const mb = { id: id, type: raw.type || 'txt', chatType: raw.chatType || 'singleChat', msg: raw.msg != null ? String(raw.msg) : '', from: String(raw.from != null ? raw.from : ''), to: String(raw.to != null ? raw.to : ''), time: Number(raw.time) || Date.now(), ext: raw.ext || {} };
            const row = { msgid: id, time: mb.time, conversationKey: String(key), isread: raw.isread != null ? raw.isread : 1, unreadCount: raw.unreadCount || 0, msg: mb.msg, msgtype: mb.type, customtype: '', msgbody: JSON.stringify(mb), senduid: mb.from, isplay: 0, checkMsgReadTime: 0, isRecall: 0, isRichMessage: 0, attachmentType: '', attachmentTitle: '' };
            d.messages[id] = row;
            return row;
        }
        function xxtChatRowToMsg(row) {
            if (!row) return null;
            let mb = {};
            try { mb = JSON.parse(row.msgbody || '{}') || {}; } catch (e) {}
            return { id: row.msgid, conversationKey: row.conversationKey, msg: mb.msg != null ? mb.msg : row.msg, from: mb.from != null ? String(mb.from) : String(row.senduid || ''), to: mb.to != null ? String(mb.to) : '', time: Number(mb.time || row.time) || 0, type: mb.type || row.msgtype || 'txt', chatType: mb.chatType || 'singleChat', ext: mb.ext || {} };
        }
        function xxtChatConvsOut() {
            const d = xxtChatDbInit();
            return Object.values(d.conversations).slice().sort(function(a, b) { return (Number(b.latestSendTime) || 0) - (Number(a.latestSendTime) || 0); });
        }
        function xxtChatSendEvent(ev) {
            try {
                if (!xxtChatWcId) return;
                const wc = require('electron').webContents.fromId(xxtChatWcId);
                if (wc && !wc.isDestroyed()) wc.send('xxt-chat-event', ev);
            } catch (e) {}
        }
        ipcMain.handle('get-xxt-chat-url', () => 'file:///' + path.join(__dirname, 'xxt-chat.html').replace(/\\/g, '/'));
        ipcMain.handle('get-xxt-chat-preload-path', () => path.join(__dirname, 'xxt-chat-preload.js'));
        ipcMain.handle('xxt-chat-register', (event) => { try { xxtChatWcId = event.sender.id; } catch (e) {} return true; });
        ipcMain.handle('xxt-chat-load', async () => {
            xxtChatDbInit();
            let me = null;
            try { me = await xxtOfficialGetUser(); } catch (e) {}
            try { const r = await xxtProxyRequest('conversations', {}); if (r && r.ok && Array.isArray(r.data)) xxtChatMergeConvs(r.data); } catch (e) {}
            return { me: me || {}, conversations: xxtChatConvsOut(), contacts: Object.values(xxtChatDbInit().msgContacts) };
        });
        ipcMain.handle('xxt-chat-sync', async () => {
            xxtChatDbInit();
            try { const r = await xxtProxyRequest('conversations', {}); if (r && r.ok && Array.isArray(r.data)) xxtChatMergeConvs(r.data); } catch (e) {}
            return { conversations: xxtChatConvsOut(), contacts: Object.values(xxtChatDbInit().msgContacts) };
        });
        ipcMain.handle('xxt-chat-history', async (event, key) => {
            key = String(key || '');
            const d = xxtChatDbInit();
            let rows = Object.values(d.messages).filter(function(m) { return String(m.conversationKey) === key && m.msgtype !== 'tips'; });
            if (!rows.length) {
                const conv = d.conversations[key];
                const chatType = conv && conv.conversationType === 'groupChat' ? 'groupChat' : 'singleChat';
                try {
                    const r = await xxtProxyRequest('history', { key: key, chatType: chatType });
                    if (r && r.ok && Array.isArray(r.data)) {
                        r.data.forEach(function(m) { if (m && m.id) xxtChatMsgToRow(m, key); });
                        xxtChatDbWrite();
                        rows = Object.values(d.messages).filter(function(m) { return String(m.conversationKey) === key && m.msgtype !== 'tips'; });
                    }
                } catch (e) {}
            }
            rows.sort(function(a, b) { return (Number(a.time) || 0) - (Number(b.time) || 0); });
            return rows.slice(-200).map(xxtChatRowToMsg);
        });
        ipcMain.handle('xxt-chat-send', async (event, payload) => {
            payload = payload || {};
            const key = String(payload.key || '');
            const text = String(payload.text == null ? '' : payload.text).trim();
            if (!key || !text) return { ok: false, error: '内容为空' };
            const conv = xxtChatDbInit().conversations[key];
            const chatType = payload.chatType || (conv && conv.conversationType) || 'singleChat';
            const r = await xxtProxyRequest('send', { key: key, text: text, chatType: chatType });
            if (!r || !r.ok || !r.data) return { ok: false, error: (r && r.error) || '发送失败' };
            const raw = r.data;
            const row = xxtChatMsgToRow(raw, key);
            xxtChatConvUpsert(key, { latestMessage: text, latestMessageType: 'txt', latestMessageSendType: 'success', latestMessageId: row.msgid, latestSendTime: row.time, unreadMessageNum: 0 });
            xxtChatDbWrite();
            return { ok: true, message: xxtChatRowToMsg(row), conversation: xxtChatDbInit().conversations[key] };
        });
        ipcMain.handle('xxt-chat-shake', async (event, key) => {
            key = String(key || '');
            if (!key) return { ok: false, error: '未选择会话' };
            const conv = xxtChatDbInit().conversations[key];
            const chatType = (conv && conv.conversationType) || 'singleChat';
            const r = await xxtProxyRequest('sendShake', { key: key, chatType: chatType });
            if (!r || !r.ok || !r.data) return { ok: false, error: (r && r.error) || '发送失败' };
            const row = xxtChatMsgToRow(r.data, key);
            xxtChatConvUpsert(key, { latestMessage: '[窗口抖动]', latestMessageType: 'txt', latestMessageSendType: 'success', latestMessageId: row.msgid, latestSendTime: row.time, unreadMessageNum: 0 });
            xxtChatDbWrite();
            return { ok: true, message: xxtChatRowToMsg(row) };
        });
        ipcMain.handle('xxt-chat-read', (event, key) => {
            key = String(key || '');
            const conv = xxtChatDbInit().conversations[key];
            if (conv) { conv.unreadMessageNum = 0; xxtChatDbWrite(); }
            return true;
        });
        ipcMain.handle('xxt-chat-incoming', (event, raw) => {
            raw = raw || {};
            const key = String(raw.conversationKey || '');
            if (!key) return false;
            const d = xxtChatDbInit();
            const row = xxtChatMsgToRow(raw, key);
            const conv = d.conversations[key];
            const msgText = raw.type === 'img' ? '[图片]' : String(raw.msg != null ? raw.msg : '');
            xxtChatConvUpsert(key, { latestMessage: msgText, latestMessageType: raw.type || 'txt', latestMessageSendType: 'success', latestMessageId: row.msgid, latestSendTime: row.time, name: raw.fromName || (conv && conv.name) || key, unreadMessageNum: (conv && key !== xxtChatActiveKey ? ((Number(conv.unreadMessageNum) || 0) + 1) : 0), puid: raw.fromPuid || (conv && conv.puid) || '' });
            xxtChatDbWrite();
            const msg = xxtChatRowToMsg(row);
            const ev = { type: 'message', conversationKey: key, message: msg, conversation: d.conversations[key], windowShake: !!(raw.ext && raw.ext.windowShake) };
            xxtChatSendEvent(ev);
            return true;
        });
        ipcMain.handle('xxt-chat-active', (event, key) => { xxtChatActiveKey = String(key || ''); return true; });
        ipcMain.handle('xxt-chat-open-conv', (event, payload) => {
            payload = payload || {};
            const key = String(payload.key || '');
            if (!key) return null;
            return xxtChatConvUpsert(key, { name: payload.name || key, puid: payload.puid || '' });
        });

        function xxtExtractList(r) {
            const out = [];
            (function walk(v, d) {
                if (!v || d > 5 || typeof v !== 'object' || out.length) return;
                if (Array.isArray(v)) {
                    if (v.length && typeof v[0] === 'object') { v.forEach(function(x) { out.push(x); }); return; }
                    return;
                }
                for (const k of ['list', 'rows', 'data', 'msg', 'items', 'records', 'resultList']) {
                    if (Object.prototype.hasOwnProperty.call(v, k)) { walk(v[k], d + 1); if (out.length) return; }
                }
            })(r, 0);
            return out;
        }
        ipcMain.handle('xxt-chat-special', async (event, type) => {
            type = String(type || '');
            try {
                const me = await xxtOfficialGetUser();
                const puid = me && me.puid ? String(me.puid) : '';
                const uid = me && me.uid ? String(me.uid) : '';
                if (!puid) return { ok: false, error: '未登录学习通', items: [] };
                if (type === 'contacts') {
                    const map = new Map();
                    const selfUid = String(uid || '');
                    function addUser(u, dept) {
                        if (!u || typeof u !== 'object') return;
                        const k = String(u.uid != null ? u.uid : (u.tuid != null ? u.tuid : (u.id != null ? u.id : (u.puid != null ? u.puid : ''))));
                        if (!k || k === selfUid) return;
                        const old = map.get(k) || {};
                        const name = u.name || u.nick || u.uname || u.fullname || u.realName || old.name || k;
                        map.set(k, {
                            uid: k,
                            puid: String(u.puid != null ? u.puid : (old.puid || '')),
                            name: name,
                            fullpinyin: u.fullpinyin || u.pinyin || old.fullpinyin || '',
                            simplepinyin: u.simplepinyin || old.simplepinyin || '',
                            dept: dept || old.dept || ''
                        });
                    }
                    const d = xxtChatDbInit();
                    Object.values(d.msgContacts).forEach(function(c) { if (c && c.uid != null) addUser({ uid: c.uid, name: c.name || c.nick || c.uid, puid: c.puid || '', fullpinyin: c.fullpinyin || '', simplepinyin: c.simplepinyin || '' }); });
                    const [rUnits, rFollow, rFans, rGroups] = await Promise.all([
                        xxtOfficialGenRequest({ baseUrl: 'https://contactsyd.chaoxing.com', url: '/apis/roster/getUserUnitList', getParams: { puid: puid, from: 'contacts' }, tokenSign: true, method: 'get' }).catch(function() { return null; }),
                        xxtOfficialGenRequest({ baseUrl: 'https://learn.chaoxing.com', url: '/v2apis/friend/getFollowers', getParams: { puid: puid, isfollower: '1', topsign: '-1', page: '1', pageSize: '9999' }, tokenSign: true, method: 'get' }).catch(function() { return null; }),
                        xxtOfficialGenRequest({ baseUrl: 'https://im.chaoxing.com', url: '/apis/fans/getFansList', getParams: { tuid: uid, lastValue: '' }, postParams: {}, tokenSign: true, method: 'post' }).catch(function() { return null; }),
                        xxtOfficialGenRequest({ baseUrl: 'https://learn.chaoxing.com', url: '/apis/im/getJoinedChatgroups', getParams: { puid: puid, size: 40, vs: 1, page: 1 }, postParams: {}, tokenSign: true, method: 'post' }).catch(function() { return null; })
                    ]);
                    xxtExtractList(rFollow).forEach(function(u) { addUser(u); });
                    xxtExtractList(rFans).forEach(function(u) { addUser(u); });
                    const units = [];
                    const unitSeen = new Set();
                    xxtExtractList(rUnits).forEach(function(u) {
                        if (!u) return;
                        const fid = String(u.fid != null ? u.fid : '');
                        if (!fid || fid === '-1' || unitSeen.has(fid)) return;
                        unitSeen.add(fid);
                        units.push({ fid: fid, name: u.name || u.schoolname || ('单位 ' + fid) });
                    });
                    if (!units.length && me && Array.isArray(me.unitConfigInfos)) {
                        me.unitConfigInfos.forEach(function(u) {
                            if (!u || u.fid == null) return;
                            const fid = String(u.fid);
                            if (!fid || unitSeen.has(fid)) return;
                            unitSeen.add(fid);
                            units.push({ fid: fid, name: u.schoolname || u.name || ('单位 ' + fid) });
                        });
                    }
                    for (const unit of units) {
                        try {
                            const ru = await xxtOfficialGenRequest({ baseUrl: 'https://contactsyd.chaoxing.com', url: '/apis/roster/getUsers', getParams: { puid: puid, fid: unit.fid, pageSize: '1000', type: 'byunit' }, tokenSign: true, method: 'get' });
                            xxtExtractList(ru).forEach(function(u) { addUser(u, unit.name); });
                        } catch (e) {}
                    }
                    try {
                        const rt = await xxtOfficialGenRequest({ baseUrl: 'https://contactsyd.chaoxing.com', url: '/apis/roster/getUsers', getParams: { puid: puid, fid: '-1', pageSize: '1000', type: 'bycustom' }, tokenSign: true, method: 'get' });
                        xxtExtractList(rt).forEach(function(u) { addUser(u, '团队'); });
                    } catch (e) {}
                    const groups = xxtExtractList(rGroups).map(function(g) {
                        return { id: String(g.id != null ? g.id : (g.chatgroupid != null ? g.chatgroupid : (g.groupId != null ? g.groupId : (g.chatId != null ? g.chatId : '')))), name: g.name || g.groupName || g.title || g.chatgroupname || '群聊' };
                    }).filter(function(g) { return g.id || g.name; });
                    return { ok: true, units: units, groups: groups, contacts: Array.from(map.values()) };
                }
                if (type === 'inbox' || type === 'verify') {
                    const cataids = type === 'inbox' ? '2' : '3,4,5,6';
                    const r = await xxtOfficialGenRequest({ baseUrl: 'https://learn.chaoxing.com', url: '/apis/user/getUserValidateMsgs', getParams: { puid: puid, cataids: cataids, clearMsgByCataid: '1', cpage: '1', pageSize: '30', status: '0,-1,1,2,-2,3,4' }, postParams: {}, tokenSign: true, method: 'post' });
                    const items = xxtExtractList(r).slice(0, 50).map(function(x) {
                        return { id: String(x.id || x.msgId || x.uuid || ''), title: x.title || x.sendername || x.senderName || x.fromName || x.name || '系统消息', content: x.content || x.msg || x.text || x.description || x.cataname || '', time: Number(x.time || x.createTime || x.sendTime || x.timestamp || 0) || 0, from: x.sendername || x.senderName || x.fromName || x.name || '' };
                    });
                    return { ok: true, items: items };
                }
                if (type === 'official') {
                    const r = await xxtOfficialGenRequest({ baseUrl: 'https://specie.chaoxing.com', url: '/apis/message/getMsgNewsListWithPoff', getParams: { puid: puid, lastValue: '', pageSize: '20', type: '6' }, postParams: {}, tokenSign: true, method: 'post' });
                    const items = xxtExtractList(r).slice(0, 50).map(function(x) {
                        return { id: String(x.id || x.msgId || x.uuid || ''), title: x.title || x.name || x.sendername || '官方学习通', content: x.content || x.msg || x.text || x.description || '', time: Number(x.time || x.createTime || x.sendTime || x.timestamp || 0) || 0, from: x.sendername || x.name || '官方学习通' };
                    });
                    return { ok: true, items: items };
                }
                return { ok: false, error: 'unknown type', items: [] };
            } catch (e) {
                return { ok: false, error: e && e.message ? e.message : String(e), items: [] };
            }
        });

        // 查找学习通 PC 客户端安装路径
        function findCXStudyByRegistry() {
            return new Promise(function(resolve) {
                exec('reg query "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall" /s /f "学习通" /d', { encoding: 'utf-8' }, function(err, stdout) {
                    if (err) { console.log('[Main] 注册表搜索未找到学习通:', err.message); resolve(null); return; }
                    var lines = stdout.split('\n');
                    var found = false;
                    for (var i = 0; i < lines.length; i++) {
                        var line = lines[i];
                        if (line.indexOf('DisplayName') >= 0 && line.indexOf('学习通') >= 0) {
                            found = true;
                        } else if (found && line.indexOf('DisplayIcon') >= 0) {
                            var match = line.match(/DisplayIcon\s+REG_SZ\s+(.*)/);
                            if (match) {
                                var exePath = match[1].trim();
                                var dir = exePath.replace(/\\[^\\]*\.exe$/, '');
                                console.log('[Main] 找到学习通安装目录:', dir);
                                resolve(dir);
                                return;
                            }
                        }
                    }
                    resolve(null);
                });
            });
        }

        ipcMain.handle('get-cxstudy-path', async () => {
            return await findCXStudyByRegistry();
        });

        ipcMain.handle('read-cxstudy-config', async () => {
            var installPath = 'F:\\Program Files\\cxstudy\\latest';
            if (!fs.existsSync(installPath)) return { error: '未找到学习通安装目录: ' + installPath };
            var result = { installPath: installPath, files: {} };
            // 读取官方客户端的 package.json
            var pkgPaths = [
                path.join(installPath, 'resources', 'app.asar', 'package.json'),
                path.join(installPath, 'resources', 'app', 'package.json'),
                path.join(installPath, 'package.json')
            ];
            for (var i = 0; i < pkgPaths.length; i++) {
                try {
                    var pkg = JSON.parse(fs.readFileSync(pkgPaths[i], 'utf-8'));
                    result.files['package.json'] = { path: pkgPaths[i], deps: pkg.dependencies || {}, devDeps: pkg.devDependencies || {} };
                    break;
                } catch(e) {}
            }
            // 搜索官方客户端的源码目录（优先 asar 内的 dist）
            var srcDirs = [
                path.join(installPath, 'resources', 'app.asar', 'dist'),
                path.join(installPath, 'resources', 'app.asar'),
                path.join(installPath, 'resources', 'app'),
                installPath
            ];
            for (var d = 0; d < srcDirs.length; d++) {
                var dir = srcDirs[d];
                if (!fs.existsSync(dir)) continue;
                try {
                    var files = fs.readdirSync(dir);
                    for (var f = 0; f < files.length; f++) {
                        var file = files[f];
                        if (file.endsWith('.js') || file.endsWith('.html')) {
                            var filePath = path.join(dir, file);
                            try {
                                var content = fs.readFileSync(filePath, 'utf-8');
                                var lines = content.split('\n');
                                var relevantLines = [];
                                for (var l = 0; l < lines.length; l++) {
                                    var line = lines[l];
                                    if (/easemob|Easemob|WebIM|appKey|isMultiLogin|deviceId|osType|resource|customOS|deviceName|环信|connection|open\(|sendMsg/i.test(line)) {
                                        relevantLines.push({ line: l + 1, content: line.trim().substring(0, 200) });
                                        if (relevantLines.length > 80) break;
                                    }
                                }
                                if (relevantLines.length > 0) {
                                    result.files[file] = relevantLines;
                                }
                            } catch(e2) {}
                        }
                    }
                } catch(e3) {}
            }
            return result;
        });

        ipcMain.handle('get-easemob-credentials', () => getEasemobCredentials());
        ipcMain.handle('clear-easemob-credentials', () => { clearEasemobCredentials(); });

        // SSO 登录（同步版，返回结果给调用方）
        ipcMain.handle('xxt-sso-login-sync', async (event, creds) => {
            console.log('[Main] SSO-sync: 收到请求, username=' + creds.username);
            var fullXxtUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) cxstudy/1.4.2 Chrome/126.0.6478.234 Electron/31.6.0 Safari/537.36 osVersion_10.0.26200 osArch_0 (schild:87d6ef89e0106fcbbceb33718d1eb91c) (device:x64) Language/zh_CN com.chaoxing.cxstudy/ChaoXingStudy_1000371_1.4.2_windows_pc';
            var cookieHeader = '';
            if (xxtSession) {
                try {
                    var cookies = await xxtSession.cookies.get({});
                    cookieHeader = cookies.map(function(c) { return c.name + '=' + c.value; }).join('; ');
                    console.log('[Main] SSO-sync: 携带 ' + cookies.length + ' 个 cookies');
                } catch(e) { console.log('[Main] SSO-sync: 获取 cookies 失败: ' + e.message); }
            }
            var body = 'username=' + encodeURIComponent(creds.username) + '&password=' + encodeURIComponent(creds.password);
            var reqHeaders = {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Content-Length': Buffer.byteLength(body),
                'User-Agent': fullXxtUA,
                'X-Requested-With': 'com.chaoxing.cxstudy',
                'platform': 'pc',
                'appVersion': '1.4.2',
                'Accept': 'application/json, text/plain, */*',
                'Referer': 'https://passport2.chaoxing.com/',
                'Origin': 'https://passport2.chaoxing.com'
            };
            if (cookieHeader) { reqHeaders['Cookie'] = cookieHeader; }
            return new Promise(function(resolve) {
                var req = https.request('https://sso.chaoxing.com/apis/login/userLogin4Uname.do', {
                    method: 'POST', headers: reqHeaders
                }, function(res) {
                    var data = '';
                    res.on('data', function(chunk) { data += chunk; });
                    res.on('end', function() {
                        console.log('[Main] SSO-sync: HTTP ' + res.statusCode + ', body=' + data.substring(0, 2000));
                        try {
                            var json = JSON.parse(data);
                            if (json && json.result === 1 && json.msg) xxtSsoUser = json.msg;
                            if (json.msg) {
                                console.log('[Main] SSO-sync: msg keys=' + Object.keys(json.msg).join(','));
                                console.log('[Main] SSO-sync: hasHxId=' + !!json.msg.huanxinId + ', hasHxToken=' + !!json.msg.hxToken);
                                var hasImAccount = !!(json.msg.imAccount || (json.msg.accountInfo && json.msg.accountInfo.imAccount));
                                console.log('[Main] SSO-sync: hasImAccount=' + hasImAccount);
                                if (json.msg.imAccount) {
                                    console.log('[Main] SSO-sync: imAccount(msg.imAccount)=' + JSON.stringify(json.msg.imAccount));
                                } else if (json.msg.accountInfo && json.msg.accountInfo.imAccount) {
                                    console.log('[Main] SSO-sync: imAccount(msg.accountInfo.imAccount)=' + JSON.stringify(json.msg.accountInfo.imAccount));
                                }
                                console.log('[Main] SSO-sync: uid=' + json.msg.uid + ', fid=' + json.msg.fid + ', uname=' + json.msg.uname);
                            }
                            var imAccount = (json.msg && json.msg.imAccount) || (json.msg && json.msg.accountInfo && json.msg.accountInfo.imAccount) || null;
                            if (json.result === 1 && json.msg && json.msg.huanxinId && json.msg.hxToken) {
                                console.log('[Main] SSO-sync: 凭据获取成功!');
                                saveEasemobCredentials(json.msg.huanxinId, json.msg.hxToken);
                                resolve({ huanxinId: json.msg.huanxinId, hxToken: json.msg.hxToken, imAccount: imAccount || null, result: json.result, msg: json.msg, uid: json.msg.uid, fid: json.msg.fid, puid: json.msg.puid });
                            } else if (imAccount && imAccount.username && imAccount.password) {
                                console.log('[Main] SSO-sync: 找到 imAccount, username=' + imAccount.username + ', pwd=' + imAccount.password);
                                resolve({ result: json.result, msg: json.msg, uid: json.msg && json.msg.uid, fid: json.msg && json.msg.fid, puid: json.msg && json.msg.puid, imAccount: imAccount });
                            } else {
                                resolve({ error: '无环信凭据', result: json.result, msg: json.msg, uid: json.msg && json.msg.uid, fid: json.msg && json.msg.fid, puid: json.msg && json.msg.puid });
                            }
                        } catch(e) {
                            resolve({ error: 'JSON解析失败: ' + e.message });
                        }
                    });
                });
                req.on('error', function(err) { resolve({ error: '请求失败: ' + err.message }); });
                req.write(body);
                req.end();
            });
        });

        // 尝试从 im.chaoxing.com 获取环信凭据（使用 xxtSession cookies，跟随重定向）
        ipcMain.handle('xxt-fetch-chat-token', async (event, params) => {
            var uid = (params && params.uid) || '';
            var fid = (params && params.fid) || '';
            console.log('[Main] ChatToken: 尝试获取凭据, uid=' + uid + ', fid=' + fid);
            var cookieHeader = '';
            if (xxtSession) {
                try {
                    var cookies = await xxtSession.cookies.get({});
                    cookieHeader = cookies.map(function(c) { return c.name + '=' + c.value; }).join('; ');
                    console.log('[Main] ChatToken: 携带 ' + cookies.length + ' 个 cookies');
                } catch(e) {}
            }
            if (!cookieHeader) {
                console.log('[Main] ChatToken: 无 cookies');
                return { error: '无登录cookies' };
            }
            var fullXxtUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) cxstudy/1.4.2 Chrome/126.0.6478.234 Electron/31.6.0 Safari/537.36 osVersion_10.0.26200 osArch_0 (schild:87d6ef89e0106fcbbceb33718d1eb91c) (device:x64) Language/zh_CN com.chaoxing.cxstudy/ChaoXingStudy_1000371_1.4.2_windows_pc';
            var defaultUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

            function extractCredentials(text) {
                var hxId = text.match(/(?:huanxinId|hxId|huanxin_id|userId)["']?\s*[:=]\s*["']([^"'\s,;]+)["']/);
                var hxTok = text.match(/(?:hxToken|hx_token|accessToken|imToken|chatToken)["']?\s*[:=]\s*["']([^"'\s,;]+)["']/);
                if (hxId && hxTok) return { huanxinId: hxId[1], hxToken: hxTok[1] };
                try {
                    var jsonMatch = text.match(/\{[^}]*"huanxinId"[^}]*\}/);
                    if (jsonMatch) {
                        var parsed = JSON.parse(jsonMatch[0]);
                        if (parsed.huanxinId && parsed.hxToken) return { huanxinId: parsed.huanxinId, hxToken: parsed.hxToken };
                    }
                } catch(e) {}
                return null;
            }

            var urls = ['https://im.chaoxing.com/webim/im.html'];
            if (uid) {
                urls.push('https://i.chaoxing.com/base/getToken?uid=' + uid + '&fid=' + fid);
                urls.push('https://i.chaoxing.com/base/getToken?id=' + uid);
            }
            urls.push('https://im.chaoxing.com/', 'https://i.chaoxing.com/base/getToken');

            return new Promise(function(resolve) {
                var urlIdx = 0;
                var maxRedirects = 5;
                function doRequest(url, depth) {
                    if (depth > maxRedirects) { tryNextUrl('重定向次数过多'); return; }
                    console.log('[Main] ChatToken: [' + urlIdx + '][' + depth + '] 请求 ' + url);
                    var parsed = new URL(url);
                    var isHttps = parsed.protocol === 'https:';
                    var mod = isHttps ? https : http;
                    var useUA = /passport2\.chaoxing\.com\/login/.test(url) ? defaultUA : fullXxtUA;
                    var req = mod.request(url, {
                        method: 'GET',
                        headers: { 'User-Agent': useUA, 'Cookie': cookieHeader }
                    }, function(res) {
                        console.log('[Main] ChatToken: [' + urlIdx + '][' + depth + '] HTTP ' + res.statusCode + ', location=' + (res.headers.location || 'none'));
                        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                            var loc = res.headers.location;
                            if (!loc.startsWith('http')) loc = parsed.origin + (loc.startsWith('/') ? '' : '/') + loc;
                            res.resume();
                            doRequest(loc, depth + 1);
                            return;
                        }
                        if (res.statusCode === 404 || res.statusCode === 400) {
                            res.resume();
                            tryNextUrl('HTTP ' + res.statusCode);
                            return;
                        }
                        var data = '';
                        res.on('data', function(chunk) { data += chunk; });
                        res.on('end', function() {
                            var creds = extractCredentials(data);
                            if (creds) {
                                console.log('[Main] ChatToken: 从页面提取到凭据!');
                                saveEasemobCredentials(creds.huanxinId, creds.hxToken);
                                resolve(creds);
                            } else {
                                console.log('[Main] ChatToken: 页面中未找到凭据, body前300=' + data.substring(0, 300));
                                tryNextUrl('未找到凭据');
                            }
                        });
                    });
                    req.on('error', function(err) { tryNextUrl('请求失败: ' + err.message); });
                    req.end();
                }
                function tryNextUrl(reason) {
                    console.log('[Main] ChatToken: [' + urlIdx + '] ' + reason + ', 尝试下一个URL');
                    urlIdx++;
                    if (urlIdx >= urls.length) { resolve({ error: '所有URL均未获取到凭据' }); return; }
                    doRequest(urls[urlIdx], 0);
                }
                doRequest(urls[0], 0);
            });
        });

        ipcMain.handle('select-file', async () => {
            const result = await dialog.showOpenDialog(mainWindow, {
                properties: ['openFile']
            });
            if (result.canceled || !result.filePaths.length) return [];
            return result.filePaths.map(p => ({
                name: path.basename(p),
                path: p,
                data: fs.readFileSync(p)
            }));
        });

        // ========== Python ==========
        ipcMain.handle('run-python', async (event, code) => {
            if (pythonRunProc) { pythonRunProc.kill(); pythonRunProc = null; }
            const { execFile } = require('child_process');
            const os = require('os');
            const tmpFile = path.join(os.tmpdir(), 'hw_python_' + Date.now() + '.py');
            fs.writeFileSync(tmpFile, code, 'utf-8');
            return new Promise((resolve) => {
                const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
                pythonRunProc = execFile(pythonCmd, [tmpFile], { maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
                    pythonRunProc = null;
                    try { fs.unlinkSync(tmpFile); } catch (e) {}
                    if (err && !stdout && !stderr && err.code === 'ENOENT') {
                        resolve({ error: '未安装 Python，请先安装 Python 并添加到系统 PATH' });
                        return;
                    }
                    resolve({ stdout: stdout || '', stderr: stderr || '', exitCode: err ? err.code : 0 });
                });
            });
        });

        ipcMain.handle('is-python-running', async () => {
            return pythonRunProc !== null || pythonReplProc !== null;
        });

        ipcMain.handle('read-script-file', async (event, name) => {
            try {
                const fn = String(name || '').replace(/[^a-zA-Z0-9_\-]/g, '');
                if (!fn) return { error: '非法的脚本名' };
                const filePath = path.join(__dirname, 'js', 'zhejiangn', fn + '.js');
                if (!fs.existsSync(filePath)) return { error: '脚本不存在: ' + fn };
                return { success: true, content: fs.readFileSync(filePath, 'utf-8') };
            } catch (e) {
                return { error: '读取失败: ' + e.message };
            }
        });

        ipcMain.handle('read-upload-file', async (event, srcPath) => {
            try {
                if (!srcPath || !fs.existsSync(srcPath)) return { success: false, error: '文件不存在' };
                const st = fs.statSync(srcPath);
                if (!st.isFile()) return { success: false, error: '不是文件' };
                if (st.size > 268435456) return { success: false, error: '文件过大（超过 256MB）' };
                const name = path.basename(srcPath);
                const ext = path.extname(name).toLowerCase();
                const mimeMap = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.mov': 'video/quicktime', '.avi': 'video/x-msvideo', '.pdf': 'application/pdf', '.txt': 'text/plain;charset=utf-8', '.zip': 'application/zip' };
                const mime = mimeMap[ext] || 'application/octet-stream';
                const data = fs.readFileSync(srcPath);
                return { success: true, name: name, size: st.size, dataUrl: 'data:' + mime + ';base64,' + data.toString('base64') };
            } catch (e) { return { success: false, error: '读取失败: ' + ((e && e.message) || e) }; }
        });
        // ===== 格式转化工具（小工具）=====
        ipcMain.handle('convert-pick-output-dir', async () => {
            try {
                const result = await dialog.showOpenDialog(mainWindow, { title: '选择输出文件夹', properties: ['openDirectory', 'createDirectory'] });
                if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
                return { ok: true, path: result.filePaths[0] };
            } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
        });
        ipcMain.handle('convert-save-file', async (event, payload) => {
            try {
                payload = payload || {};
                const fileNameRaw = String(payload.fileName || '').replace(/[\\/:*?"<>|]/g, '_').trim();
                if (!fileNameRaw) return { ok: false, error: '文件名无效' };
                const rawData = payload.data;
                if (!rawData) return { ok: false, error: '缺少文件内容' };
                let buf;
                if (Buffer.isBuffer(rawData)) buf = rawData;
                else if (ArrayBuffer.isView(rawData)) buf = Buffer.from(rawData.buffer, rawData.byteOffset, rawData.byteLength);
                else if (rawData instanceof ArrayBuffer) buf = Buffer.from(new Uint8Array(rawData));
                else if (Array.isArray(rawData)) buf = Buffer.from(rawData);
                else return { ok: false, error: '不支持的数据类型' };
                if (buf.length > 1073741824) return { ok: false, error: '文件过大（超过 1GB）' };
                const mode = String(payload.mode || 'source');
                let outDir = '';
                if (mode === 'custom' && payload.dir) outDir = String(payload.dir);
                else if (mode === 'downloads') outDir = app.getPath('downloads');
                else {
                    let src = String(payload.inputPath || '');
                    if (!src && Array.isArray(payload.packFiles) && payload.packFiles[0]) src = String(payload.packFiles[0].path || '');
                    if (src && fs.existsSync(src)) outDir = path.dirname(src);
                }
                if (!outDir) outDir = app.getPath('downloads');
                if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
                if (payload.saveAs) {
                    const sd = await dialog.showSaveDialog(mainWindow, { title: '另存为', defaultPath: path.join(outDir, fileNameRaw) });
                    if (sd.canceled || !sd.filePath) return { ok: false, canceled: true };
                    const chosenDir = path.dirname(sd.filePath);
                    if (!fs.existsSync(chosenDir)) fs.mkdirSync(chosenDir, { recursive: true });
                    fs.writeFileSync(sd.filePath, buf);
                    return { ok: true, path: sd.filePath, dir: chosenDir, name: path.basename(sd.filePath), size: buf.length };
                }
                const ext = path.extname(fileNameRaw);
                const stem = ext ? fileNameRaw.slice(0, -ext.length) : fileNameRaw;
                let finalName = fileNameRaw;
                let finalPath = path.join(outDir, finalName);
                let n = 1;
                while (fs.existsSync(finalPath)) {
                    finalName = stem + ' (' + n + ')' + ext;
                    finalPath = path.join(outDir, finalName);
                    n++;
                    if (n > 9999) break;
                }
                fs.writeFileSync(finalPath, buf);
                return { ok: true, path: finalPath, dir: outDir, name: finalName, size: buf.length };
            } catch (e) { return { ok: false, error: '保存失败：' + ((e && e.message) || String(e)) }; }
        });
        ipcMain.handle('convert-open-folder', async (event, targetPath) => {
            try {
                const p = String(targetPath || '');
                if (!p) return { ok: false, error: '路径为空' };
                if (fs.existsSync(p) && fs.statSync(p).isDirectory()) { await shell.openPath(p); return { ok: true }; }
                if (fs.existsSync(p)) { shell.showItemInFolder(p); return { ok: true }; }
                const dir = path.dirname(p);
                if (dir && fs.existsSync(dir)) { await shell.openPath(dir); return { ok: true }; }
                return { ok: false, error: '目录不存在' };
            } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
        });
        ipcMain.handle('convert-encode-text', async (event, payload) => {
            try {
                payload = payload || {};
                const text = String(payload.text == null ? '' : payload.text);
                const enc = String(payload.encoding || 'utf-8').toLowerCase();
                let buf;
                if (enc === 'utf-8' || enc === 'utf8') buf = Buffer.from(text, 'utf8');
                else if (enc === 'gbk' || enc === 'gb18030') buf = iconv.encode(text, 'gbk');
                else if (enc === 'utf-16le' || enc === 'utf16le') buf = Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(text, 'utf16le')]);
                else if (enc === 'utf-16be' || enc === 'utf16be') {
                    const le = Buffer.from(text, 'utf16le');
                    const be = Buffer.alloc(le.length);
                    for (let i = 0; i + 1 < le.length; i += 2) { be[i] = le[i + 1]; be[i + 1] = le[i]; }
                    buf = Buffer.concat([Buffer.from([0xFE, 0xFF]), be]);
                } else return { ok: false, error: '不支持的编码：' + enc };
                return { ok: true, base64: buf.toString('base64'), size: buf.length };
            } catch (e) { return { ok: false, error: '编码失败：' + ((e && e.message) || String(e)) }; }
        });
        ipcMain.handle('convert-check-office', async () => {
            try { return formatOffice.checkOffice(); } catch (e) { return { ok: false, word: false, error: (e && e.message) || String(e) }; }
        });
        ipcMain.handle('convert-preview', async (event, payload) => {
            try { return await formatOffice.previewFile(payload || {}); } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
        });
        ipcMain.handle('convert-document', async (event, payload) => {
            try {
                payload = payload || {};
                let res;
                if (Array.isArray(payload.packFiles) && payload.packFiles.length) {
                    res = await archiveTool.packFiles(payload.packFiles, String(payload.target || ''), String(payload.name || ''), { password: payload.outPassword || '' });
                } else {
                    res = await formatOffice.convertFile(payload);
                }
                if (!res || !res.ok) return { ok: false, error: (res && res.error) || '转换失败' };
                const outputs = Array.isArray(res.outputs) ? res.outputs : [];
                if (!outputs.length) return { ok: false, error: '未生成输出文件' };
                const mode = String(payload.mode || 'source');
                let outDir = '';
                if (mode === 'custom' && payload.dir) outDir = String(payload.dir);
                else if (mode === 'downloads') outDir = app.getPath('downloads');
                else {
                    const src = String(payload.inputPath || '');
                    if (src && fs.existsSync(src)) outDir = path.dirname(src);
                }
                if (!outDir) outDir = app.getPath('downloads');
                if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
                if (payload.saveAs) {
                    const rawFirst = String(outputs[0].fileName || 'output').replace(/[\\/:*?"<>|]/g, '_').trim() || 'output';
                    const sd = await dialog.showSaveDialog(mainWindow, { title: '另存为', defaultPath: path.join(outDir, rawFirst) });
                    if (sd.canceled || !sd.filePath) return { ok: false, canceled: true };
                    const chosenDir = path.dirname(sd.filePath);
                    if (!fs.existsSync(chosenDir)) fs.mkdirSync(chosenDir, { recursive: true });
                    const saved = [];
                    for (let i = 0; i < outputs.length; i++) {
                        const o = outputs[i];
                        let targetPath = '', finalName = '';
                        if (i === 0) {
                            targetPath = sd.filePath;
                            finalName = path.basename(targetPath);
                        } else {
                            const rn = String(o.fileName || 'output').replace(/[\\/:*?"<>|]/g, '_').trim() || 'output';
                            const ex = path.extname(rn);
                            const st = ex ? rn.slice(0, -ex.length) : rn;
                            let fn = rn;
                            let fp = path.join(chosenDir, fn);
                            let n = 1;
                            while (fs.existsSync(fp)) { fn = st + ' (' + n + ')' + ex; fp = path.join(chosenDir, fn); n++; if (n > 9999) break; }
                            targetPath = fp;
                            finalName = fn;
                        }
                        fs.writeFileSync(targetPath, o.buffer);
                        saved.push({ path: targetPath, dir: path.dirname(targetPath), name: finalName, size: o.buffer.length });
                    }
                    return { ok: true, files: saved, path: saved[0].path, dir: saved[0].dir, name: saved[0].name, size: saved[0].size, note: res.note || '' };
                }
                const files = [];
                for (const o of outputs) {
                    const rawName = String(o.fileName || 'output').replace(/[\\/:*?"<>|]/g, '_').trim() || 'output';
                    const ext = path.extname(rawName);
                    const stem = ext ? rawName.slice(0, -ext.length) : rawName;
                    let finalName = rawName;
                    let finalPath = path.join(outDir, finalName);
                    let n = 1;
                    while (fs.existsSync(finalPath)) {
                        finalName = stem + ' (' + n + ')' + ext;
                        finalPath = path.join(outDir, finalName);
                        n++;
                        if (n > 9999) break;
                    }
                    fs.writeFileSync(finalPath, o.buffer);
                    files.push({ path: finalPath, dir: outDir, name: finalName, size: o.buffer.length });
                }
                return { ok: true, files: files, path: files[0].path, dir: files[0].dir, name: files[0].name, size: files[0].size, note: res.note || '' };
            } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
        });
        ipcMain.handle('convert-font', async (event, payload) => {
            try {
                payload = payload || {};
                const inputPath = String(payload.inputPath || '');
                if (!inputPath || !fs.existsSync(inputPath)) return { ok: false, error: '文件不存在' };
                const r = await fontConvert.convertFontFile(inputPath, String(payload.target || ''), payload.ext, payload.jobId || '');
                if (!r || !r.ok) return { ok: false, error: (r && r.error) || '字体转换失败' };
                return { ok: true, base64: r.buffer.toString('base64'), size: r.buffer.length };
            } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
        });
        ipcMain.handle('convert-font-cancel', async (event, jobId) => {
            try { return { ok: fontConvert.cancelFontJob(String(jobId || '')) }; } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
        });
        ipcMain.handle('convert-media-cancel', async (event, jobId) => {
            try { return { ok: mediaConvert.cancelMedia(String(jobId || '')) }; } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
        });
        ipcMain.handle('convert-probe-media', async (event, payload) => {
            try { return await mediaConvert.probe(payload || {}); } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
        });
        ipcMain.handle('convert-media-download', async (event) => {
            try {
                const r = await mediaConvert.downloadFfmpeg((info) => { try { event.sender.send('convert-media-download-progress', info || {}); } catch (e) {} });
                return r || { ok: false, error: '下载失败' };
            } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
        });
        ipcMain.handle('convert-media', async (event, payload) => {
            try {
                payload = payload || {};
                return await mediaConvert.convertMedia(payload, {
                    onProgress: (info) => { try { event.sender.send('convert-media-progress', info || {}); } catch (e) {} },
                    showSaveDialog: async (defaultPath) => {
                        const sd = await dialog.showSaveDialog(mainWindow, { title: '另存为', defaultPath: defaultPath });
                        if (sd.canceled || !sd.filePath) return '';
                        return sd.filePath;
                    }
                });
            } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
        });
        ipcMain.handle('read-image-file', async (event, srcPath) => {
            if (!srcPath || !fs.existsSync(srcPath)) return { error: '图片文件不存在' };
            try {
                const fileSize = fs.statSync(srcPath).size;
                const ext = (path.extname(srcPath) || '.png').toLowerCase();
                const mimeMap = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.bmp': 'image/bmp', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
                if (ext === '.ico') {
                    try {
                        const icoImg = nativeImage.createFromPath(srcPath);
                        if (icoImg && !icoImg.isEmpty()) {
                            const pngBuf = icoImg.toPNG();
                            if (pngBuf && pngBuf.length) return { success: true, dataUrl: 'data:image/png;base64,' + pngBuf.toString('base64'), size: fileSize, ext: ext.replace('.', '') };
                        }
                    } catch (eIco) {}
                }
                const mime = mimeMap[ext] || 'application/octet-stream';
                const data = fs.readFileSync(srcPath);
                return { success: true, dataUrl: 'data:' + mime + ';base64,' + data.toString('base64'), size: fileSize, ext: ext.replace('.', '') };
            } catch (e) {
                return { error: '读取失败: ' + e.message };
            }
        });

        ipcMain.handle('save-image-as', async (event, srcPath) => {
            if (!srcPath || !fs.existsSync(srcPath)) return { error: '图片文件不存在' };
            const ext = path.extname(srcPath) || '.png';
            const result = await dialog.showSaveDialog(mainWindow, {
                title: '另存图片为',
                defaultPath: path.join(app.getPath('pictures'), '图片副本' + ext),
                filters: [{ name: '图片', extensions: [ext.replace('.', '') || 'png'] }, { name: '所有文件', extensions: ['*'] }]
            });
            if (result.canceled || !result.filePath) return { canceled: true };
            try {
                fs.copyFileSync(srcPath, result.filePath);
                return { success: true, filePath: result.filePath };
            } catch (e) {
                return { error: '保存失败: ' + e.message };
            }
        });

        ipcMain.handle('save-video-as', async (event, srcPath) => {
            if (!srcPath || !fs.existsSync(srcPath)) return { error: '视频文件不存在' };
            const ext = path.extname(srcPath) || '.mp4';
            const result = await dialog.showSaveDialog(mainWindow, {
                title: '另存视频为',
                defaultPath: path.join(app.getPath('videos'), path.basename(srcPath)),
                filters: [{ name: '视频', extensions: [ext.replace('.', '') || 'mp4'] }, { name: '所有文件', extensions: ['*'] }]
            });
            if (result.canceled || !result.filePath) return { canceled: true };
            try {
                fs.copyFileSync(srcPath, result.filePath);
                return { success: true, filePath: result.filePath };
            } catch (e) {
                return { error: '保存失败: ' + e.message };
            }
        });

        ipcMain.handle('save-python-file', async (event, { content, defaultPath }) => {
            const result = await dialog.showSaveDialog(mainWindow, {
                defaultPath: defaultPath || 'untitled.py',
                filters: [{ name: 'Python 文件', extensions: ['py'] }, { name: '所有文件', extensions: ['*'] }]
            });
            if (result.canceled || !result.filePath) return null;
            fs.writeFileSync(result.filePath, content, 'utf-8');
            return { name: path.basename(result.filePath), path: result.filePath };
        });

        ipcMain.handle('save-python-file-direct', async (event, { content, filePath }) => {
            try {
                fs.writeFileSync(filePath, content, 'utf-8');
                return { name: path.basename(filePath), path: filePath };
            } catch (e) {
                return { error: '保存失败: ' + e.message };
            }
        });

        ipcMain.handle('open-python-file', async () => {
            const result = await dialog.showOpenDialog(mainWindow, {
                properties: ['openFile'],
                filters: [{ name: 'Python 文件', extensions: ['py'] }, { name: '所有文件', extensions: ['*'] }]
            });
            if (result.canceled || !result.filePaths.length) return null;
            const fp = result.filePaths[0];
            try {
                const content = fs.readFileSync(fp, 'utf-8');
                return { name: path.basename(fp), path: fp, content };
            } catch (e) {
                return { error: '无法读取文件: ' + e.message };
            }
        });

        // Python REPL（交互式命令行）
        const { spawn } = require('child_process');
        let pythonReplProc = null;
        let pythonRunProc = null;
        let pythonReplOutput = '';
        let pythonReplPending = null;
        let pythonReplDebounce = null;

        const resolveReplPending = (output) => {
            clearTimeout(pythonReplDebounce);
            pythonReplDebounce = null;
            const cb = pythonReplPending; pythonReplPending = null;
            cb({ output: output });
        };

        const handleReplOutput = (text) => {
            pythonReplOutput += text;
            if (!pythonReplPending) return;
            // 标准提示符：命令完成
            if (text.includes('>>> ') || text.includes('... ')) {
                const idx = Math.max(text.lastIndexOf('>>> '), text.lastIndexOf('... '));
                const result = pythonReplOutput.substring(0, pythonReplOutput.length - text.length + idx);
                pythonReplOutput = text.substring(idx);
                resolveReplPending(result.trimEnd());
                return;
            }
            // help() 交互模式：仅当 help> 前面有实际内容时才 resolve
            // 如果 help> 在 chunk 开头（回显），不 resolve，等后续 >>>  或防抖处理
            if (text.includes('help> ')) {
                const idx = text.lastIndexOf('help> ');
                const result = pythonReplOutput.substring(0, pythonReplOutput.length - text.length + idx);
                if (result.trim().length > 0) {
                    pythonReplOutput = text.substring(idx);
                    resolveReplPending(result.trimEnd() + '\n[提示] 已进入帮助模式，输入 quit 退出');
                    return;
                }
            }
            // 无标准提示符的输出：设置3秒防抖，超时后返回已有输出
            clearTimeout(pythonReplDebounce);
            pythonReplDebounce = setTimeout(() => {
                if (pythonReplPending) {
                    const result = pythonReplOutput;
                    pythonReplOutput = '';
                    resolveReplPending(result.trimEnd() + '\n[提示] 命令可能仍在等待输入');
                }
            }, 3000);
        };

        ipcMain.handle('python-repl-start', async () => {
            if (pythonReplProc) { pythonReplProc.kill(); pythonReplProc = null; }
            pythonReplOutput = '';
            pythonReplPending = null;
            return new Promise((resolve) => {
                const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
                pythonReplProc = spawn(pythonCmd, ['-i', '-c', 'pass'], { stdio: ['pipe', 'pipe', 'pipe'] });
                let startupBuf = '';
                let resolved = false;
                let startupTimeout;
                const checkStartup = (text) => {
                    if (resolved) return;
                    startupBuf += text;
                    if (startupBuf.includes('>>> ') || startupBuf.includes('Type "help"')) {
                        clearTimeout(startupTimeout);
                        resolved = true; pythonReplOutput = ''; resolve({ success: true });
                    }
                };
                pythonReplProc.stdout.on('data', (data) => {
                    const text = data.toString();
                    if (!resolved) {
                        checkStartup(text);
                    } else {
                        handleReplOutput(text);
                    }
                });
                pythonReplProc.stderr.on('data', (data) => {
                    const text = data.toString();
                    if (!resolved) {
                        checkStartup(text);
                    } else {
                        handleReplOutput(text);
                    }
                });
                pythonReplProc.on('error', (err) => {
                    if (!resolved) { resolved = true; resolve({ error: 'Python未安装: ' + err.message }); }
                });
                pythonReplProc.on('exit', () => { pythonReplProc = null; });
                startupTimeout = setTimeout(() => {
                    if (resolved) return;
                    if (startupBuf.length > 0) {
                        resolved = true; pythonReplOutput = ''; resolve({ success: true });
                    } else {
                        resolved = true; resolve({ error: 'Python启动超时，请检查Python是否已安装' });
                    }
                }, 10000);
            });
        });

        ipcMain.handle('python-repl-stop', async () => {
            if (pythonReplProc) { pythonReplProc.kill(); pythonReplProc = null; }
            if (pythonRunProc) { pythonRunProc.kill(); pythonRunProc = null; }
            pythonReplOutput = '';
            pythonReplPending = null;
            clearTimeout(pythonReplDebounce);
            pythonReplDebounce = null;
            return true;
        });

        ipcMain.handle('python-repl-input', async (event, input) => {
            if (!pythonReplProc) return { error: 'REPL未启动，请先打开Python页面' };
            if (pythonReplPending) return { error: '上一个命令正在执行中，请稍候' };
            return new Promise((resolve) => {
                pythonReplOutput = '';
                pythonReplProc.stdin.write(input + '\n');
                var replInputTimer = setTimeout(() => {
                    if (pythonReplPending) {
                        clearTimeout(pythonReplDebounce);
                        pythonReplDebounce = null;
                        pythonReplPending = null;
                        resolve({ error: '命令执行超时（10秒）' });
                    }
                }, 10000);
                pythonReplPending = (result) => {
                    clearTimeout(replInputTimer);
                    pythonReplPending = null;
                    resolve(result);
                };
            });
        });

        ipcMain.handle('python-repl-interrupt', async () => {
            if (pythonReplProc) {
                pythonReplProc.kill();
                pythonReplProc = null;
            }
            clearTimeout(pythonReplDebounce);
            pythonReplDebounce = null;
            if (pythonReplPending) {
                const cb = pythonReplPending;
                pythonReplPending = null;
                cb({ output: 'KeyboardInterrupt' });
            }
            pythonReplOutput = '';
            return true;
        });

        // ========== 来电窗口 ==========
        var callRingProc = null;

        ipcMain.handle('open-microphone-settings', async () => {
            try { await shell.openExternal('ms-settings:privacy-microphone'); return true; }
            catch (e) { return false; }
        });

        var callSession = session.fromPartition('persist:call');
        callSession.setPermissionRequestHandler((wc, permission, callback) => {
            callback(permission === 'media');
        });

        ipcMain.handle('show-call-window', async (event, callInfo) => {
            if (callWindow && !callWindow.isDestroyed()) { callWindow.close(); callWindow = null; }
            var win = new BrowserWindow({
                width: 352,
                height: 640,
                modal: false,
                frame: false,
                resizable: false,
                transparent: true,
                backgroundColor: '#00000000',
                title: '语音通话',
                icon: path.join(__dirname, 'icon.ico'),
                webPreferences: {
                    preload: path.join(__dirname, 'call-preload.js'),
                    session: callSession,
                    nodeIntegration: true,
                    contextIsolation: false,
                    autoplayPolicy: 'no-user-gesture-required'
                }
            });
            callWindow = win;
            win.setMenuBarVisibility(false);
            win.loadFile(path.join(__dirname, 'call-window.html'));
            var ringPath = path.join(__dirname, 'call_ring.mp3');
            var ringUrl = fs.existsSync(ringPath) ? require('url').pathToFileURL(ringPath).href : null;
            console.log('[Call] 铃声路径:', ringPath, '存在:', fs.existsSync(ringPath));
            var AGORA_APP_ID = 'b2b0c8ac40c54858a043d7687ce75b54';
            win.webContents.on('did-finish-load', () => {
                if (win && !win.isDestroyed()) {
                    var token = (callInfo && callInfo.agoraToken) || '';
                    var appId = (callInfo && callInfo.agoraAppId) || AGORA_APP_ID;
                    win.webContents.send('call-info', { callInfo: callInfo || {}, ringPath: ringUrl, agoraAppId: appId, agoraToken: token });
                }
            });
            win.on('closed', () => {
                stopCallRing();
                if (callWindow === win) callWindow = null;
                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.webContents.send('call-window-closed');
                }
            });
            return true;
        });

        ipcMain.handle('call-window-minimize', async () => {
            if (callWindow && !callWindow.isDestroyed()) callWindow.minimize();
            return true;
        });

        ipcMain.handle('close-call-window', async () => {
            stopCallRing();
            if (callWindow && !callWindow.isDestroyed()) { callWindow.close(); callWindow = null; }
            return true;
        });

        ipcMain.on('call-window-action', (event, action) => {
            console.log('[Call] 动作:', action);
            if (action === 'answer') {
                stopCallRing();
            }
            if (action === 'reject' || action === 'hangup' || action === 'cancelCall') {
                stopCallRing();
                if (callWindow && !callWindow.isDestroyed()) {
                    callWindow.close();
                    callWindow = null;
                }
            }
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('call-window-action', action);
            }
        });
        ipcMain.on('call-window-log', (event, msg) => {
            console.log('[CallWindow]', msg);
        });

        function stopCallRing() {
        }

        ipcMain.handle('start-call-ring', async () => {
            return true;
        });

        ipcMain.handle('stop-call-ring', async () => {
            return true;
        });

        ipcMain.handle('get-ring-path', async () => {
            var ringPath = path.join(__dirname, '..', 'files', 'call_ring.mp3');
            if (fs.existsSync(ringPath)) {
                var fileUrl = require('url').pathToFileURL(ringPath).href;
                return fileUrl;
            }
            return null;
        });

        // ========== 窗口抖动 ==========
        ipcMain.handle('shake-window', async () => {
            if (!mainWindow || mainWindow.isDestroyed()) return false;
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
            var bounds = mainWindow.getBounds();
            var origX = bounds.x;
            var origY = bounds.y;
            var steps = 16;
            var stepMs = 65;
            var amp = 10; // 振幅10px
            var directions = [
                [amp, 0], [0, amp], [-amp, 0], [0, -amp],
                [amp, 0], [0, amp], [-amp, 0], [0, -amp],
                [amp, 0], [0, amp], [-amp, 0], [0, -amp],
                [amp, 0], [0, amp], [-amp, 0], [0, -amp]
            ];
            for (var i = 0; i < steps; i++) {
                setTimeout(function(idx) {
                    if (mainWindow && !mainWindow.isDestroyed()) {
                        mainWindow.setBounds({
                            x: origX + directions[idx][0],
                            y: origY + directions[idx][1],
                            width: bounds.width,
                            height: bounds.height
                        });
                    }
                }, i * stepMs, i);
            }
            // 最后归位
            setTimeout(function() {
                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.setBounds(bounds);
                }
            }, steps * stepMs);
            return true;
        });

        // ========== 窗口舞蹈 (anghaoyu16://dance/) ==========
        var danceInterval = null;
        var danceBaseBounds = null;

        ipcMain.handle('start-window-dance', async () => {
            if (!mainWindow || mainWindow.isDestroyed()) return false;
            if (danceInterval) return true;

            // 如果是最大化，先还原
            if (mainWindow.isMaximized()) {
                mainWindow.unmaximize();
                await new Promise(function(r) { setTimeout(r, 150); });
            }

            // 以当前窗口位置为基准，底边保持不变
            var bounds = mainWindow.getContentBounds();
            danceBaseBounds = { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height };
            var fixedBottom = bounds.y + bounds.height;

            // 临时解除最小尺寸限制，允许窗口自由缩放
            mainWindow.setMinimumSize(100, 100);

            var bpm = 130;
            var omega = 2 * Math.PI * bpm / 60;
            var startTime = Date.now();

            danceInterval = setInterval(function() {
                if (!mainWindow || mainWindow.isDestroyed()) {
                    clearInterval(danceInterval);
                    danceInterval = null;
                    return;
                }
                var elapsed = (Date.now() - startTime) / 1000;
                var rawSin = Math.sin(omega * elapsed);
                var sinVal = rawSin >= 0 ? Math.pow(rawSin, 0.1) : -Math.pow(-rawSin, 0.1);
                var deltaH = Math.round(sinVal * 128);
                var deltaW = -Math.round(sinVal * 128);
                var newH = danceBaseBounds.height + deltaH;
                var newW = danceBaseBounds.width + deltaW;
                mainWindow.setContentBounds({
                    x: Math.round(danceBaseBounds.x + danceBaseBounds.width / 2 - newW / 2),
                    y: fixedBottom - newH,
                    width: newW,
                    height: newH
                });
                // 自我修正：读回实际 bounds，若底边漂移立即纠正
                var actual = mainWindow.getContentBounds();
                var drift = (actual.y + actual.height) - fixedBottom;
                if (Math.abs(drift) > 1) {
                    mainWindow.setContentBounds({
                        x: actual.x,
                        y: actual.y - drift,
                        width: actual.width,
                        height: actual.height
                    });
                }
            }, 16);

            return true;
        });

        ipcMain.handle('stop-window-dance', async () => {
            if (danceInterval) {
                clearInterval(danceInterval);
                danceInterval = null;
            }
            if (danceBaseBounds && mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.setMinimumSize(900, 600);
                mainWindow.setBounds(danceBaseBounds);
            }
            danceBaseBounds = null;
            return true;
        });

        // ========== 窗口弹跳 (anghaoyu16://windows/) ==========
        var bounceInterval = null;
        var bounceBaseBounds = null;
        var bounceMoveHandler = null;
        var bounceInputHandler = null;

        ipcMain.handle('start-window-bounce', async () => {
            if (!mainWindow || mainWindow.isDestroyed()) return false;
            if (bounceInterval) return true;

            if (mainWindow.isMaximized()) {
                mainWindow.unmaximize();
                await new Promise(function(r) { setTimeout(r, 150); });
            }

            var bounds = mainWindow.getBounds();
            bounceBaseBounds = { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height };

            var { screen } = require('electron');
            var display = screen.getDisplayMatching(bounds);
            var wa = display.workArea;

            var speed = 4;
            var angle = 45 * Math.PI / 180;
            var dx = Math.cos(angle) * speed;
            var dy = -Math.sin(angle) * speed;

            var bx = bounceBaseBounds.x;
            var by = bounceBaseBounds.y;
            var bw = bounceBaseBounds.width;
            var bh = bounceBaseBounds.height;

            var isBounceProgrammatic = false;
            function onBounceWillMove(event, newBounds) {
                if (isBounceProgrammatic) return;
                bx = newBounds.x;
                by = newBounds.y;
            }
            mainWindow.on('will-move', onBounceWillMove);
            bounceMoveHandler = onBounceWillMove;

            function onBeforeInput(e, input) {
                if (input.key === 'Escape' && !input.control && !input.alt && !input.meta) {
                    e.preventDefault();
                }
            }
            mainWindow.webContents.on('before-input-event', onBeforeInput);
            bounceInputHandler = onBeforeInput;

            bounceInterval = setInterval(function() {
                if (!mainWindow || mainWindow.isDestroyed()) {
                    clearInterval(bounceInterval);
                    bounceInterval = null;
                    try { if (mainWindow) mainWindow.removeListener('will-move', onBounceWillMove); } catch(e) {}
                    return;
                }
                bx += dx;
                by += dy;

                if (bx < wa.x) { bx = wa.x; dx = Math.abs(dx); }
                if (bx + bw > wa.x + wa.width) { bx = wa.x + wa.width - bw; dx = -Math.abs(dx); }
                if (by < wa.y) { by = wa.y; dy = Math.abs(dy); }
                if (by + bh > wa.y + wa.height) { by = wa.y + wa.height - bh; dy = -Math.abs(dy); }

                isBounceProgrammatic = true;
                mainWindow.setBounds({ x: Math.round(bx), y: Math.round(by), width: bw, height: bh });
                isBounceProgrammatic = false;
            }, 16);

            function onBeforeInput(event, input) {
                if (!bounceInterval) {
                    mainWindow.webContents.removeListener('before-input-event', onBeforeInput);
                    return;
                }
                if (input.key === 'q' || input.key === 'Q') {
                    clearInterval(bounceInterval);
                    bounceInterval = null;
                    try { if (mainWindow) mainWindow.removeListener('will-move', onBounceWillMove); } catch(e) {}
                    if (bounceInputHandler && mainWindow && !mainWindow.isDestroyed()) {
                try { mainWindow.webContents.removeListener('before-input-event', bounceInputHandler); } catch(e) {}
            }
            bounceInputHandler = null;
            bounceMoveHandler = null;
                    if (mainWindow && !mainWindow.isDestroyed()) {
                        mainWindow.setBounds(bounceBaseBounds);
                    }
                    bounceBaseBounds = null;
                    mainWindow.webContents.removeListener('before-input-event', onBeforeInput);
                    mainWindow.webContents.send('bounce-stopped-by-key');
                }
            }
            mainWindow.webContents.on('before-input-event', onBeforeInput);

            return true;
        });

        ipcMain.handle('stop-window-bounce', async () => {
            if (bounceInterval) {
                clearInterval(bounceInterval);
                bounceInterval = null;
            }
            if (bounceMoveHandler && mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.removeListener('will-move', bounceMoveHandler);
            }
            bounceMoveHandler = null;
            if (bounceBaseBounds && mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.setBounds(bounceBaseBounds);
            }
            bounceBaseBounds = null;
            return true;
        });


    });

    app.on('window-all-closed', (event) => {
        // 托盘模式，不退出应用
        event.preventDefault();
    });
    app.on('will-quit', () => {
        if (commandPollInterval) clearInterval(commandPollInterval);
    });
    app.on('before-quit', () => {
        isQuitting = true;
        if (updateInstallerPath && fs.existsSync(updateInstallerPath)) {
            runInstaller(updateInstallerPath, true);
        }
    });
}

/* ==================== 远程协助（局域网轻量远程桌面） ==================== */
const raDgram = require('dgram');
const raNet = require('net');
const RA_PORT = 1690;
const RA_MAX_FPS = 8;

let raServer = null;         // { code, udp, tcp, sock, clientAddr }
let raClient = null;         // { sock, width, height, name, host }
let raViewerWin = null;
let raInputProc = null;
let raCapture = null;
let raCaptureActive = false;
let raLastFrameAt = 0;
let raVideoW = 0, raVideoH = 0;

function raLocalIPs() {
    const out = [];
    try {
        const ifs = os.networkInterfaces();
        for (const k in ifs) {
            const list = ifs[k] || [];
            for (let i = 0; i < list.length; i++) {
                const it = list[i];
                if (it && (it.family === 'IPv4' || it.family === 4) && !it.internal && it.address && out.indexOf(it.address) < 0) out.push(it.address);
            }
        }
    } catch (e) {}
    return out;
}

function raBroadcastAddrs() {
    const out = ['255.255.255.255'];
    try {
        const ifs = os.networkInterfaces();
        for (const k in ifs) {
            const list = ifs[k] || [];
            for (let i = 0; i < list.length; i++) {
                const it = list[i];
                if (!it || !(it.family === 'IPv4' || it.family === 4) || it.internal || !it.address || !it.netmask) continue;
                const ip = it.address.split('.').map(Number);
                const mask = it.netmask.split('.').map(Number);
                if (ip.length !== 4 || mask.length !== 4 || ip.some(isNaN) || mask.some(isNaN)) continue;
                const b = ip.map(function (v, idx) { return (v & mask[idx]) | (~mask[idx] & 255); }).join('.');
                if (out.indexOf(b) < 0) out.push(b);
            }
        }
    } catch (e) {}
    return out;
}

function raServerStatus() {
    if (!raServer) return { running: false, code: '', connected: false, clientAddr: '' };
    return { running: true, code: raServer.code, connected: !!(raServer.sock && !raServer.sock.destroyed), clientAddr: raServer.clientAddr || '' };
}

function raNotifyServerStatus() {
    try {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('remote-server-status', raServerStatus());
    } catch (e) {}
}

function raStartCapture() {
    if (raCaptureActive) return;
    try {
        const d = screen.getPrimaryDisplay();
        const sf = d.scaleFactor || 1;
        const w = Math.max(1, Math.round(d.size.width * sf));
        const h = Math.max(1, Math.round(d.size.height * sf));
        raVideoW = w;
        raVideoH = h;
        if (!raCapture) raCapture = require('./js/net_tools/remote_capture_native');
        raCapture.setHandlers({
            onFrame: function (fw, fh, raw) {
                if (!raServer || !raServer.sock || raServer.sock.destroyed) return;
                const now = Date.now();
                if (now - raLastFrameAt < Math.floor(1000 / RA_MAX_FPS)) return;
                raLastFrameAt = now;
                let jpeg = null;
                try {
                    let img = nativeImage.createFromBitmap(raw, { width: fw, height: fh });
                    if (fw > 1280) {
                        const nh = Math.max(1, Math.round(fh * 1280 / fw));
                        img = img.resize({ width: 1280, height: nh, quality: 'good' });
                    }
                    jpeg = img.toJPEG(55);
                } catch (e) { return; }
                if (!jpeg || !jpeg.length) return;
                try {
                    const hdr = Buffer.allocUnsafe(4);
                    hdr.writeUInt32BE(jpeg.length, 0);
                    raServer.sock.write(hdr);
                    raServer.sock.write(jpeg);
                } catch (e) {}
            },
            onExit: function () { raCaptureActive = false; }
        });
        const rect = { x: 0, y: 0, w: w, h: h };
        if (raCapture.start(rect)) raCaptureActive = true;
    } catch (e) { console.error('[RemoteAssist] capture start failed:', e); }
}

function raStopCapture() {
    try { if (raCapture) raCapture.stop(); } catch (e) {}
    raCaptureActive = false;
}

function raStartInput() {
    if (raInputProc && raInputProc.exitCode == null) return;
    try {
        const ps = path.join(__dirname, 'remote_input.ps1');
        if (!fs.existsSync(ps)) return;
        const src = fs.readFileSync(ps, 'utf8');
        const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from('\ufeff' + src, 'utf16le').toString('base64')];
        const p = spawn('powershell.exe', args, { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
        raInputProc = p;
        p.on('exit', function () { if (raInputProc === p) raInputProc = null; });
        p.on('error', function () { if (raInputProc === p) raInputProc = null; });
    } catch (e) {}
}

function raStopInput() {
    const p = raInputProc;
    raInputProc = null;
    if (!p) return;
    try { if (p.stdin && !p.stdin.destroyed) { p.stdin.write('quit\n'); p.stdin.end(); } } catch (e) {}
    setTimeout(function () { try { if (p.exitCode == null && !p.killed) p.kill(); } catch (e) {} }, 600);
}

function raHandleGuest(srv, sock) {
    let buf = '';
    let authed = false;
    let attempts = 0;
    sock.setNoDelay(true);
    const hsTimer = setTimeout(function () { if (!authed) { try { sock.destroy(); } catch (e) {} } }, 6000);
    function cleanup() {
        clearTimeout(hsTimer);
        if (raServer && raServer.sock === sock) {
            raServer.sock = null;
            raServer.clientAddr = '';
            raStopCapture();
            raStopInput();
            raNotifyServerStatus();
        }
    }
    sock.on('close', cleanup);
    sock.on('error', function () { try { sock.destroy(); } catch (e) {} });
    sock.on('data', function (d) {
        buf += d.toString('utf8');
        if (buf.length > 256 * 1024) { try { sock.destroy(); } catch (e) {} return; }
        let idx;
        while ((idx = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, idx).trim();
            buf = buf.slice(idx + 1);
            if (!authed) {
                attempts++;
                let j = null;
                try { j = JSON.parse(line); } catch (e) {}
                if (attempts > 3 || !j || j.ra !== 'hello') {
                    try { sock.write(JSON.stringify({ ra: 'err', msg: '协议错误' }) + '\n'); } catch (e) {}
                    try { sock.end(); } catch (e) {}
                    return;
                }
                if (String(j.code) !== srv.code) {
                    try { sock.write(JSON.stringify({ ra: 'err', msg: '连接码错误' }) + '\n'); } catch (e) {}
                    try { sock.end(); } catch (e) {}
                    return;
                }
                if (srv.sock && !srv.sock.destroyed) {
                    try { sock.write(JSON.stringify({ ra: 'err', msg: '已有控制端连接' }) + '\n'); } catch (e) {}
                    try { sock.end(); } catch (e) {}
                    return;
                }
                authed = true;
                clearTimeout(hsTimer);
                srv.sock = sock;
                srv.clientAddr = (sock.remoteAddress || '').replace(/^::ffff:/, '');
                let dw = 0, dh = 0;
                try { const dd = screen.getPrimaryDisplay(); const sf = dd.scaleFactor || 1; dw = Math.round(dd.size.width * sf); dh = Math.round(dd.size.height * sf); } catch (e) {}
                try { sock.write(JSON.stringify({ ra: 'ok', width: dw, height: dh, name: os.hostname() }) + '\n'); } catch (e) {}
                raLastFrameAt = 0;
                raStartCapture();
                raStartInput();
                raNotifyServerStatus();
                continue;
            }
            if (line && /^[mbwk] /.test(line) && line.length < 100) {
                try { if (raInputProc && raInputProc.stdin && !raInputProc.stdin.destroyed) raInputProc.stdin.write(line + '\n'); } catch (e) {}
            }
        }
    });
}

function raServerStart() {
    return new Promise(function (resolve) {
        if (raServer) return resolve(Object.assign({ ok: true }, raServerStatus()));
        const code = String(Math.floor(100000 + Math.random() * 900000));
        const srv = { code: code, udp: null, tcp: null, sock: null, clientAddr: '' };
        let failed = false;
        let udp = null, tcp = null;
        function fail(msg) {
            if (failed) return;
            failed = true;
            try { if (udp) udp.close(); } catch (e) {}
            try { if (tcp) tcp.close(); } catch (e) {}
            if (raServer === srv) raServer = null;
            resolve({ ok: false, error: msg });
        }
        try {
            udp = raDgram.createSocket({ type: 'udp4', reuseAddr: true });
            udp.on('error', function (e) { fail(e && e.code === 'EADDRINUSE' ? '端口 1690 已被占用' : ((e && e.message) || 'UDP 启动失败')); });
            udp.on('message', function (msg, rinfo) {
                try {
                    const j = JSON.parse(msg.toString('utf8'));
                    if (j && j.ra === 'probe' && String(j.code) === code) {
                        const out = Buffer.from(JSON.stringify({ ra: 'offer', code: code, name: os.hostname(), port: RA_PORT }));
                        udp.send(out, rinfo.port, rinfo.address);
                    }
                } catch (e) {}
            });
            udp.bind(RA_PORT, '0.0.0.0', function () {
                if (failed) return;
                try { udp.setBroadcast(true); } catch (e) {}
                try {
                    tcp = raNet.createServer(function (sock) { raHandleGuest(srv, sock); });
                    tcp.on('error', function (e) { fail(e && e.code === 'EADDRINUSE' ? '端口 1690 已被占用' : ((e && e.message) || 'TCP 启动失败')); });
                    tcp.listen(RA_PORT, '0.0.0.0', function () {
                        if (failed) return;
                        srv.udp = udp;
                        srv.tcp = tcp;
                        raServer = srv;
                        raNotifyServerStatus();
                        resolve(Object.assign({ ok: true }, raServerStatus()));
                    });
                } catch (e) { fail((e && e.message) || 'TCP 启动失败'); }
            });
        } catch (e) { fail((e && e.message) || '启动服务端失败'); }
    });
}

function raServerStop() {
    const srv = raServer;
    raServer = null;
    if (srv) {
        try { if (srv.sock) srv.sock.destroy(); } catch (e) {}
        try { if (srv.tcp) srv.tcp.close(); } catch (e) {}
        try { if (srv.udp) srv.udp.close(); } catch (e) {}
    }
    raStopCapture();
    raStopInput();
    raNotifyServerStatus();
    return { ok: true };
}

function raDiscover(code, allowSelf) {
    return new Promise(function (resolve, reject) {
        const udp = raDgram.createSocket('udp4');
        const locals = raLocalIPs();
        let done = false;
        const probe = Buffer.from(JSON.stringify({ ra: 'probe', code: code }));
        function targets() {
            const t = raBroadcastAddrs();
            if (allowSelf) t.push('127.0.0.1');
            return t;
        }
        function finish(err, res) {
            if (done) return;
            done = true;
            clearInterval(iv);
            clearTimeout(to);
            try { udp.close(); } catch (e) {}
            if (err) reject(new Error(err)); else resolve(res);
        }
        const iv = setInterval(function () {
            targets().forEach(function (t) { try { udp.send(probe, RA_PORT, t); } catch (e) {} });
        }, 350);
        const to = setTimeout(function () { finish('未在局域网中找到该连接码对应的设备'); }, 2600);
        udp.on('error', function (e) { finish((e && e.message) || '发现失败'); });
        udp.on('message', function (msg, rinfo) {
            try {
                const j = JSON.parse(msg.toString('utf8'));
                if (j && j.ra === 'offer' && String(j.code) === code) {
                    if (!allowSelf && locals.indexOf(rinfo.address) >= 0) return;
                    finish(null, { address: rinfo.address, port: j.port || RA_PORT, name: j.name || '' });
                }
            } catch (e) {}
        });
        udp.bind(0, function () {
            try { udp.setBroadcast(true); } catch (e) {}
            targets().forEach(function (t) { try { udp.send(probe, RA_PORT, t); } catch (e) {} });
        });
    });
}

function raViewerSendStatus(st) {
    try { if (raViewerWin && !raViewerWin.isDestroyed()) raViewerWin.webContents.send('ra-viewer-status', st || 'disconnected'); } catch (e) {}
}

function raOpenViewer(found, width, height, name, isSelf) {
    if (raViewerWin && !raViewerWin.isDestroyed()) { try { raViewerWin.close(); } catch (e) {} }
    const win = new BrowserWindow({
        width: Math.min(1400, Math.max(900, Math.round(width * 0.72))),
        height: Math.min(900, Math.max(560, Math.round(height * 0.72))),
        minWidth: 640, minHeight: 420,
        title: '作业上传系统 · 远程协助', backgroundColor: '#0b0d12', show: false, frame: false, autoHideMenuBar: true,
        webPreferences: { preload: path.join(__dirname, 'remote_viewer_preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
    });
    raViewerWin = win;
    try { win.setMenuBarVisibility(false); } catch (e) {}
    win.once('ready-to-show', function () { try { if (!win.isDestroyed()) win.show(); } catch (e) {} });
    win.on('closed', function () {
        if (raViewerWin === win) raViewerWin = null;
        if (raClient) {
            const s = raClient.sock;
            raClient = null;
            try { if (s) s.destroy(); } catch (e) {}
        }
    });
    win.webContents.on('did-finish-load', function () {
        try { win.webContents.send('ra-viewer-init', { host: found.address, width: width, height: height, name: name || '', self: !!isSelf }); } catch (e) {}
        try { win.webContents.send('ra-viewer-maximized', win.isMaximized() || win.isFullScreen()); } catch (e) {}
    });
    const raSendMaxState = function () {
        try { if (!win.isDestroyed()) win.webContents.send('ra-viewer-maximized', win.isMaximized() || win.isFullScreen()); } catch (e) {}
    };
    try { win.on('maximize', raSendMaxState); win.on('unmaximize', raSendMaxState); win.on('enter-full-screen', raSendMaxState); win.on('leave-full-screen', raSendMaxState); } catch (e) {}
    win.loadFile(path.join(__dirname, 'remote_viewer.html'));
}

function raClientCleanup() {
    if (raViewerWin && !raViewerWin.isDestroyed()) { try { raViewerWin.close(); } catch (e) {} }
    if (raClient) {
        const s = raClient.sock;
        raClient = null;
        try { if (s) s.destroy(); } catch (e) {}
    }
}

function raClientConnect(code, opts) {
    return new Promise(function (resolve) {
        code = String(code || '').trim();
        if (!/^\d{6}$/.test(code)) return resolve({ ok: false, error: '请输入 6 位数字连接码' });
        raClientCleanup();
        const allowSelf = !opts || opts.allowSelf !== false;
        raDiscover(code, allowSelf).then(function (found) {
            let sock = null;
            let settled = false;
            function fail(msg) {
                if (settled) return;
                settled = true;
                try { if (sock) sock.destroy(); } catch (e) {}
                resolve({ ok: false, error: msg });
            }
            try { sock = raNet.connect({ host: found.address, port: found.port }, function () { try { sock.write(JSON.stringify({ ra: 'hello', code: code }) + '\n'); } catch (e) {} }); }
            catch (e) { return fail((e && e.message) || '连接失败'); }
            sock.setNoDelay(true);
            let buf = Buffer.alloc(0);
            let handshook = false;
            const timer = setTimeout(function () { if (!handshook) fail('连接超时'); }, 5000);
            sock.on('error', function (e) {
                clearTimeout(timer);
                if (!handshook) fail((e && e.message) || '连接失败');
                else raViewerSendStatus('disconnected');
            });
            sock.on('close', function () {
                clearTimeout(timer);
                if (raClient && raClient.sock === sock) {
                    raClient = null;
                    raViewerSendStatus('closed');
                }
            });
            sock.on('data', function (d) {
                buf = buf.length ? Buffer.concat([buf, d]) : d;
                if (!handshook) {
                    const nl = buf.indexOf(10);
                    if (nl < 0) return;
                    const line = buf.slice(0, nl).toString('utf8');
                    buf = buf.slice(nl + 1);
                    let j = null;
                    try { j = JSON.parse(line); } catch (e) {}
                    if (!j || j.ra !== 'ok') return fail((j && j.msg) || '连接被拒绝');
                    handshook = true;
                    settled = true;
                    clearTimeout(timer);
                    const isSelfConn = found.address === '127.0.0.1' || found.address === '::1' || raLocalIPs().indexOf(found.address) >= 0;
                    raClient = { sock: sock, width: j.width || 0, height: j.height || 0, name: j.name || '', host: found.address, self: isSelfConn };
                    raOpenViewer(found, j.width || 1280, j.height || 720, j.name || '', isSelfConn);
                    resolve({ ok: true, width: j.width || 0, height: j.height || 0, name: j.name || '', host: found.address, self: isSelfConn });
                    return;
                }
                while (buf.length >= 4) {
                    const len = buf.readUInt32BE(0);
                    if (!len || len > 32 * 1024 * 1024) { try { sock.destroy(); } catch (e) {} return; }
                    if (buf.length < 4 + len) break;
                    const jpeg = buf.slice(4, 4 + len);
                    buf = buf.slice(4 + len);
                    if (raViewerWin && !raViewerWin.isDestroyed()) {
                        try { raViewerWin.webContents.send('ra-frame', jpeg); } catch (e) {}
                    }
                }
            });
        }).catch(function (e) { resolve({ ok: false, error: (e && e.message) || '未找到设备' }); });
    });
}

ipcMain.handle('remote-server-start', function () { return raServerStart(); });
ipcMain.handle('remote-server-stop', function () { return raServerStop(); });
ipcMain.handle('remote-server-status', function () { return raServerStatus(); });
ipcMain.handle('remote-client-connect', function (event, code, opts) { return raClientConnect(code, opts || {}); });
ipcMain.handle('remote-client-status', function () { return raClient ? { connected: true, host: raClient.host || '', width: raClient.width || 0, height: raClient.height || 0 } : { connected: false }; });
ipcMain.on('ra-viewer-input', function (event, ev) {
    if (!raClient || raClient.self || !raClient.sock || raClient.sock.destroyed || !ev) return;
    let line = '';
    const t = String(ev.type || '');
    if (t === 'm') {
        const x = Math.max(0, Math.min(65535, Math.round(Number(ev.x) || 0)));
        const y = Math.max(0, Math.min(65535, Math.round(Number(ev.y) || 0)));
        line = 'm ' + x + ' ' + y + '\n';
    } else if (t === 'b') {
        line = 'b ' + (Math.max(0, Math.min(2, parseInt(ev.button, 10) || 0))) + ' ' + (ev.down ? 1 : 0) + '\n';
    } else if (t === 'w') {
        line = 'w ' + (Math.round(Number(ev.delta) || 0)) + '\n';
    } else if (t === 'k') {
        const vk = parseInt(ev.vk, 10) || 0;
        if (vk > 0 && vk < 256) line = 'k ' + vk + ' ' + (ev.down ? 1 : 0) + '\n';
    }
    if (line) { try { raClient.sock.write(line); } catch (e) {} }
});
ipcMain.on('ra-viewer-disconnect', function () { raClientCleanup(); });
ipcMain.on('ra-viewer-close', function () { raClientCleanup(); });
ipcMain.on('ra-viewer-minimize', function () { try { if (raViewerWin && !raViewerWin.isDestroyed()) raViewerWin.minimize(); } catch (e) {} });
ipcMain.on('ra-viewer-maximize', function () { try { if (raViewerWin && !raViewerWin.isDestroyed()) { if (raViewerWin.isMaximized()) raViewerWin.unmaximize(); else raViewerWin.maximize(); } } catch (e) {} });
ipcMain.on('ra-viewer-fullscreen', function () { try { if (raViewerWin && !raViewerWin.isDestroyed()) raViewerWin.setFullScreen(!raViewerWin.isFullScreen()); } catch (e) {} });
app.on('before-quit', function () {
    try { raServerStop(); } catch (e) {}
    try { raClientCleanup(); } catch (e) {}
});

/* ==================== 音乐合成器：音频/工程导出 ==================== */
ipcMain.handle('music-export-audio', async (event, payload) => {
    try {
        payload = payload || {};
        const fmt = ['wav', 'mp3', 'ogg', 'flac'].indexOf(payload.format) >= 0 ? payload.format : 'wav';
        const name = String(payload.name || '音乐合成').replace(/[\\/:*?"<>|]/g, '_');
        const sd = await dialog.showSaveDialog(mainWindow, {
            title: '导出音频',
            defaultPath: path.join(app.getPath('music'), name + '.' + fmt),
            filters: [{ name: fmt.toUpperCase(), extensions: [fmt] }]
        });
        if (sd.canceled || !sd.filePath) return { ok: false, canceled: true };
        const buf = Buffer.from(payload.wav || new Uint8Array(0));
        if (!buf.length) return { ok: false, error: '音频数据为空' };
        if (fmt === 'wav') {
            fs.writeFileSync(sd.filePath, buf);
            return { ok: true, path: sd.filePath };
        }
        let ff = mediaConvert.resolveFfmpeg();
        if (!ff) {
            const dl = await mediaConvert.downloadFfmpeg();
            ff = mediaConvert.resolveFfmpeg();
            if (!ff) return { ok: false, needFfmpeg: true, error: (dl && dl.error) || 'ffmpeg 下载失败，请检查网络' };
        }
        const tmpDir = path.join(app.getPath('temp'), 'music-synth');
        try { fs.mkdirSync(tmpDir, { recursive: true }); } catch (e) {}
        const tmp = path.join(tmpDir, 'ms_' + Date.now() + '.wav');
        fs.writeFileSync(tmp, buf);
        const args = ['-y', '-i', tmp];
        if (fmt === 'mp3') args.push('-vn', '-c:a', 'libmp3lame', '-b:a', '192k');
        else if (fmt === 'ogg') args.push('-vn', '-c:a', 'libvorbis', '-q:a', '5');
        else args.push('-vn', '-c:a', 'flac');
        args.push(sd.filePath);
        try {
            await new Promise((resolve, reject) => {
                execFile(ff, args, { windowsHide: true }, (err, so, se) => {
                    if (err) reject(new Error(String(se || err.message || '').slice(-300))); else resolve();
                });
            });
        } finally { try { fs.unlinkSync(tmp); } catch (e) {} }
        return { ok: true, path: sd.filePath };
    } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
});
ipcMain.handle('music-export-project', async (event, payload) => {
    try {
        payload = payload || {};
        const name = String(payload.name || '音乐工程').replace(/[\\/:*?"<>|]/g, '_');
        const sd = await dialog.showSaveDialog(mainWindow, {
            title: '导出工程文件',
            defaultPath: path.join(app.getPath('documents'), name + '.msynth.json'),
            filters: [{ name: '音乐工程 (*.json)', extensions: ['json'] }]
        });
        if (sd.canceled || !sd.filePath) return { ok: false, canceled: true };
        fs.writeFileSync(sd.filePath, String(payload.jsonText || ''), 'utf8');
        return { ok: true, path: sd.filePath };
    } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
});
ipcMain.handle('music-import-project', async () => {
    try {
        const r = await dialog.showOpenDialog(mainWindow, {
            title: '导入工程文件', properties: ['openFile'],
            filters: [{ name: '音乐工程 (*.json)', extensions: ['json'] }]
        });
        if (r.canceled || !r.filePaths || !r.filePaths.length) return { ok: false, canceled: true };
        const text = fs.readFileSync(r.filePaths[0], 'utf8');
        return { ok: true, jsonText: text, path: r.filePaths[0] };
    } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
});

/* ==================== 开发者选项：自动演示模式 ==================== */
let demoStageWin = null;
let demoPrevEscHide = true;
let demoEscHandler = null;
let demoAutoActive = false;
let demoPrevBounds = null;
let demoAnimTimer = null;
let demoAnimResolve = null;
let demoBreathTimer = null;
let demoTransparentOverride = false;
let demoRelaunchOpts = null;
let demoAppQuitting = false;

function demoNotifyChanged() {
    try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('demo-mode-changed', demoAutoActive); } catch (e) {}
}
function demoCloseStage() {
    const w = demoStageWin;
    demoStageWin = null;
    if (w && !w.isDestroyed()) { try { w.close(); } catch (e) { try { w.destroy(); } catch (er) {} } }
}
function demoAnimateBounds(target, duration) {
    return new Promise(function (resolve) {
        if (demoAnimTimer) { try { clearInterval(demoAnimTimer); } catch (e) {} demoAnimTimer = null; }
        const win = mainWindow;
        if (!win || win.isDestroyed()) { resolve(); return; }
        let start;
        try {
            if (win.isFullScreen()) { try { win.setFullScreen(false); } catch (e) {} }
            if (win.isMaximized()) {
                try { start = win.getNormalBounds(); } catch (e) { start = win.getBounds(); }
                try { win.unmaximize(); } catch (e) {}
            } else {
                start = win.getBounds();
            }
        } catch (e) { resolve(); return; }
        const t0 = Date.now();
        demoAnimResolve = resolve;
        demoAnimTimer = setInterval(function () {
            if (!mainWindow || mainWindow.isDestroyed()) {
                try { clearInterval(demoAnimTimer); } catch (e) {}
                demoAnimTimer = null;
                const r = demoAnimResolve; demoAnimResolve = null;
                if (r) r();
                return;
            }
            const p = Math.min(1, (Date.now() - t0) / duration);
            const e = 1 - Math.pow(1 - p, 3);
            const b = {
                x: Math.round(start.x + (target.x - start.x) * e),
                y: Math.round(start.y + (target.y - start.y) * e),
                width: Math.round(start.width + (target.width - start.width) * e),
                height: Math.round(start.height + (target.height - start.height) * e)
            };
            try { mainWindow.setBounds(b); } catch (err) {}
            if (p >= 1) {
                try { clearInterval(demoAnimTimer); } catch (e2) {}
                demoAnimTimer = null;
                try { mainWindow.setBounds(target); } catch (e3) {}
                const r = demoAnimResolve; demoAnimResolve = null;
                if (r) r();
            }
        }, 12);
    });
}
function demoStopBreath() {
    if (demoBreathTimer) { try { clearInterval(demoBreathTimer); } catch (e) {} demoBreathTimer = null; }
}
function demoStartBreath(target) {
    demoStopBreath();
    if (!target || !mainWindow || mainWindow.isDestroyed()) return;
    const baseX = target.x;
    const baseY = target.y;
    const baseW = target.width;
    const baseH = target.height;
    const amp = 16;       // 向上浮动 16px（底部留 8px，向下不超出）
    const period = 4500;  // 4.5 秒一次呼吸，慢速
    const t0 = Date.now();
    let lastY = baseY;
    demoBreathTimer = setInterval(function () {
        if (!demoAutoActive || !mainWindow || mainWindow.isDestroyed()) { demoStopBreath(); return; }
        const p = ((Date.now() - t0) % period) / period;
        const off = (1 - Math.cos(p * Math.PI * 2)) * 0.5; // 0 → 1 → 0
        const y = Math.round(baseY - off * amp);
        if (y === lastY) return;
        lastY = y;
        try {
            // 不用 setPosition：Electron/Windows 缩放环境下 setPosition 会触发布局尺寸漂移（高度不断变大），改为固定宽高的 setBounds
            mainWindow.setBounds({ x: baseX, y: y, width: baseW, height: baseH });
        } catch (e) {}
    }, 16);
}
function demoAttachEscHandler(win) {
    if (demoEscHandler && win && !win.isDestroyed()) { try { win.webContents.removeListener('before-input-event', demoEscHandler); } catch (e) {} }
    demoEscHandler = null;
    if (!win || win.isDestroyed()) return;
    demoEscHandler = function (ev, input) {
        if (input && input.type === 'keyDown' && input.key === 'Escape' && !input.control && !input.alt && !input.meta) {
            try { ev.preventDefault(); } catch (e) {}
            demoModeStop();
        }
    };
    win.webContents.on('before-input-event', demoEscHandler);
}
function demoRecreateMainWindow(query) {
    return new Promise(function (resolve) {
        const win = mainWindow;
        if (!win || win.isDestroyed()) { resolve(false); return; }
        let bounds = null, wasMax = false, wasFull = false;
        try { bounds = win.getBounds(); wasMax = win.isMaximized(); wasFull = win.isFullScreen(); } catch (e) {}
        try {
            if (demoEscHandler) { win.webContents.removeListener('before-input-event', demoEscHandler); demoEscHandler = null; }
        } catch (e) {}
        try { win.removeAllListeners('close'); win.removeAllListeners('closed'); } catch (e) {}
        demoRelaunchOpts = { query: query || {} };
        try { win.close(); } catch (e) {}
        if (win && !win.isDestroyed()) { try { win.destroy(); } catch (e) {} }
        mainWindow = null;
        createWindow();
        const nw = mainWindow;
        if (!nw || nw.isDestroyed()) { resolve(false); return; }
        if (bounds && !wasMax && !wasFull) { try { nw.setBounds(bounds); } catch (e) {} }
        let done = false;
        const finish = function () { if (done) return; done = true; resolve(true); };
        try { nw.webContents.once('did-finish-load', function () { setTimeout(finish, 80); }); } catch (e) {}
        setTimeout(finish, 5000);
    });
}
function demoCaptureActivePage(win) {
    return new Promise(function (resolve) {
        if (!win || win.isDestroyed()) { resolve(''); return; }
        let done = false;
        const finish = function (v) { if (done) return; done = true; resolve(v || ''); };
        try {
            win.webContents.executeJavaScript("(function(){var p=document.querySelector('.page.active');return p&&p.id&&p.id.indexOf('page-')===0?p.id.slice(5):'';})()").then(finish).catch(function () { finish(''); });
        } catch (e) { finish(''); }
        setTimeout(function () { finish(''); }, 800);
    });
}
function demoComputeTarget(win) {
    let wa = null;
    try {
        const b0 = win.getBounds();
        const disp = screen.getDisplayMatching(b0);
        wa = (disp && disp.workArea) || null;
    } catch (e) {}
    if (!wa) { try { wa = screen.getPrimaryDisplay().workArea; } catch (e) { wa = { x: 0, y: 0, width: 1920, height: 1080 }; } }
    const tw = Math.min(1050, Math.max(200, wa.width - 16));
    const th = Math.min(680, Math.max(200, wa.height - 16));
    return { x: wa.x + wa.width - tw - 8, y: wa.y + wa.height - th - 8, width: tw, height: th };
}
function demoAfterReach(target) {
    if (!demoAutoActive) return;
    // 呼吸动画改由渲染进程 CSS 完成，避免原生窗口反复 setBounds 造成分辨率抖动
    try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('demo-auto-guide'); } catch (e) {}
}
function demoModeStop() {
    try { closeDemoOfficialXxt(); } catch (e) {}
    if (!demoAutoActive && !(demoStageWin && !demoStageWin.isDestroyed())) return { ok: true };
    demoAutoActive = false;
    demoStopBreath();
    if (demoAnimTimer) { try { clearInterval(demoAnimTimer); } catch (e) {} demoAnimTimer = null; }
    demoAnimResolve = null;
    try {
        if (demoEscHandler && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.removeListener('before-input-event', demoEscHandler);
    } catch (e) {}
    demoEscHandler = null;
    escHideEnabled = demoPrevEscHide;
    demoCloseStage();
    const wasOverride = demoTransparentOverride;
    if (!wasOverride) {
        try {
            if (mainWindow && !mainWindow.isDestroyed()) {
                if (demoPrevBounds && demoPrevBounds.width > 0 && demoPrevBounds.height > 0) {
                    try { mainWindow.setBounds(demoPrevBounds); } catch (e) {}
                }
                mainWindow.webContents.send('demo-auto-stop');
            }
        } catch (e) {}
        demoPrevBounds = null;
        demoNotifyChanged();
        return { ok: true };
    }
    if (demoAppQuitting) {
        demoTransparentOverride = false;
        demoPrevBounds = null;
        demoNotifyChanged();
        return { ok: true };
    }
    // 演示时临时重建为透明窗口：退出时先让渲染进程恢复主题/移除 3D 样式，再重建回普通窗口并恢复原位置尺寸
    (async function () {
        try {
            let curPage = '';
            const win = mainWindow;
            if (win && !win.isDestroyed()) {
                try {
                    curPage = await win.webContents.executeJavaScript("(function(){try{if(window.__autoDemoExit)window.__autoDemoExit();}catch(e){} var p=document.querySelector('.page.active');return p&&p.id&&p.id.indexOf('page-')===0?p.id.slice(5):'';})()");
                } catch (e) {}
            }
            await new Promise(function (r) { setTimeout(r, 60); });
            demoTransparentOverride = false;
            const query = { skipSplash: '1' };
            if (curPage) query.page = curPage;
            await demoRecreateMainWindow(query);
            if (mainWindow && !mainWindow.isDestroyed()) {
                if (demoPrevBounds && demoPrevBounds.width > 0 && demoPrevBounds.height > 0) {
                    try { mainWindow.setBounds(demoPrevBounds); } catch (e) {}
                }
                try { mainWindow.show(); mainWindow.focus(); } catch (e) {}
            }
            demoPrevBounds = null;
            demoNotifyChanged();
        } catch (e) {
            demoTransparentOverride = false;
            demoPrevBounds = null;
            demoNotifyChanged();
        }
    })();
    return { ok: true };
}
async function demoModeStart() {
    const win = mainWindow;
    if (!win || win.isDestroyed()) return { ok: false, error: '主窗口不可用' };
    if (demoAutoActive) {
        try { win.show(); win.focus(); if (win.moveTop) win.moveTop(); } catch (e) {}
        return { ok: true, already: true };
    }
    try {
        demoAutoActive = true;
        demoPrevEscHide = escHideEnabled;
        escHideEnabled = false;
        try { demoPrevBounds = win.getBounds(); } catch (e) { demoPrevBounds = null; }
        // 浅色全屏背景窗口：立即创建并显示（按工作区大小创建，排除任务栏区域）
        try {
            let waStage = null;
            try {
                const d0 = screen.getDisplayMatching(win.getBounds());
                waStage = d0 && d0.workArea;
            } catch (e) {}
            if (!waStage) { try { waStage = screen.getPrimaryDisplay().workArea; } catch (e) { waStage = { x: 0, y: 0, width: 1920, height: 1040 }; } }
            const stage = new BrowserWindow({
                x: waStage.x, y: waStage.y, width: waStage.width, height: waStage.height,
                fullscreen: false, fullscreenable: false, frame: false, show: true, skipTaskbar: false, resizable: false, movable: false,
                minimizable: false, maximizable: false,
                focusable: true, backgroundColor: '#eef4ff', title: '作业上传系统', icon: path.join(__dirname, 'icon.ico'),
                webPreferences: { preload: path.join(__dirname, 'demo_stage_preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
            });
            demoStageWin = stage;
            try { stage.setMenuBarVisibility(false); } catch (e) {}
            stage.once('ready-to-show', function () {
                if (stage.isDestroyed()) return;
                try {
                    if (mainWindow && !mainWindow.isDestroyed()) { try { mainWindow.focus(); if (mainWindow.moveTop) mainWindow.moveTop(); } catch (e) {} }
                } catch (e) {}
            });
            stage.on('closed', function () {
                if (demoStageWin === stage) {
                    demoStageWin = null;
                    if (demoAutoActive) { try { demoModeStop(); } catch (e) {} }
                }
            });
            stage.loadFile(path.join(__dirname, 'demo_stage.html'));
        } catch (e) {}
        let needRecreate = !windowTransparent && !window3dEnabled;
        let curPage = '';
        if (needRecreate) {
            demoTransparentOverride = true;
            // 演示默认页面固定为自定义主页，启动直接跳转
            const query = { skipSplash: '1', demoTransparent: '1', page: 'custom-home' };
            curPage = 'custom-home';
            await demoRecreateMainWindow(query);
            if (!demoAutoActive) return { ok: true };
            const nw = mainWindow;
            if (!nw || nw.isDestroyed()) {
                demoAutoActive = false;
                demoTransparentOverride = false;
                escHideEnabled = demoPrevEscHide;
                return { ok: false, error: '主窗口重建失败' };
            }
            demoAttachEscHandler(nw);
            try { nw.show(); nw.focus(); if (nw.moveTop) nw.moveTop(); } catch (e) {}
            const target = demoComputeTarget(nw);
            setTimeout(function () {
                if (!demoAutoActive) return;
                try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('demo-auto-start'); } catch (e) {}
                demoAnimateBounds(target, 500).then(function () { demoAfterReach(target); });
            }, 300);
            demoNotifyChanged();
            return { ok: true };
        }
        demoAttachEscHandler(win);
        try { win.show(); win.focus(); if (win.moveTop) win.moveTop(); } catch (e) {}
        try { win.webContents.send('demo-auto-start'); } catch (e) {}
        const target = demoComputeTarget(win);
        demoAnimateBounds(target, 500).then(function () { demoAfterReach(target); });
        demoNotifyChanged();
        return { ok: true };
    } catch (e) {
        escHideEnabled = demoPrevEscHide;
        demoAutoActive = false;
        demoTransparentOverride = false;
        try { demoCloseStage(); } catch (e2) {}
        return { ok: false, error: (e && e.message) || String(e) };
    }
}
ipcMain.handle('demo-mode-enter', function () { return demoModeStart(); });
ipcMain.handle('demo-mode-exit', function () { return demoModeStop(); });
ipcMain.handle('demo-mode-status', function () { return { active: demoAutoActive }; });
ipcMain.handle('get-window-3d-status', function () { return window3dEnabled; });
ipcMain.handle('set-window-3d', async function (event, enabled) {
    const en = !!enabled;
    window3dEnabled = en;
    saveWindow3dConfig(en);
    if (mainWindow && !mainWindow.isDestroyed()) {
        let page = '';
        try {
            page = await mainWindow.webContents.executeJavaScript("(function(){var p=document.querySelector('.page.active');return p&&p.id&&p.id.indexOf('page-')===0?p.id.slice(5):'';})()");
        } catch (e) {}
        const query = { skipSplash: '1' };
        if (page) query.page = page;
        await demoRecreateMainWindow(query);
        if (mainWindow && !mainWindow.isDestroyed()) { try { mainWindow.show(); mainWindow.focus(); } catch (e) {} }
    }
    return { ok: true, enabled: en };
});
let demoOfficialXxtProc = null;
function findOfficialXxtExe() {
    const cands = [];
    try {
        if (process.env.ProgramFiles) cands.push(path.join(process.env.ProgramFiles, 'cxstudy', 'latest', 'cxstudy.exe'), path.join(process.env.ProgramFiles, 'cxstudy', 'cxstudy.exe'));
        if (process.env['ProgramFiles(x86)']) cands.push(path.join(process.env['ProgramFiles(x86)'], 'cxstudy', 'latest', 'cxstudy.exe'), path.join(process.env['ProgramFiles(x86)'], 'cxstudy', 'cxstudy.exe'));
        if (process.env.LOCALAPPDATA) cands.push(path.join(process.env.LOCALAPPDATA, 'Programs', 'cxstudy', 'latest', 'cxstudy.exe'), path.join(process.env.LOCALAPPDATA, 'Programs', 'cxstudy', 'cxstudy.exe'));
    } catch (e) {}
    cands.push(path.join('F:', 'Program Files', 'cxstudy', 'latest', 'cxstudy.exe'), path.join('C:', 'Program Files', 'cxstudy', 'latest', 'cxstudy.exe'), path.join('D:', 'Program Files', 'cxstudy', 'latest', 'cxstudy.exe'));
    for (let i = 0; i < cands.length; i++) {
        try { if (fs.existsSync(cands[i])) return cands[i]; } catch (e) {}
    }
    return null;
}
function closeDemoOfficialXxt() {
    if (!demoOfficialXxtProc) return;
    try {
        const pid = demoOfficialXxtProc.pid;
        if (pid) {
            if (process.platform === 'win32') exec('taskkill /PID ' + pid + ' /T /F', function () {});
            else demoOfficialXxtProc.kill();
        }
    } catch (e) {}
    demoOfficialXxtProc = null;
}
ipcMain.handle('demo-official-xxt', async function (event, on) {
    try {
        if (!on) { closeDemoOfficialXxt(); return { ok: true }; }
        if (demoOfficialXxtProc && !demoOfficialXxtProc.killed) return { ok: true, already: true };
        const exe = findOfficialXxtExe();
        if (!exe) return { ok: false, error: '未找到学习通安装目录' };
        const proc = spawn(exe, [], { cwd: path.dirname(exe), detached: false, stdio: 'ignore', windowsHide: false });
        demoOfficialXxtProc = proc;
        proc.on('exit', function () { if (demoOfficialXxtProc === proc) demoOfficialXxtProc = null; });
        proc.on('error', function () { if (demoOfficialXxtProc === proc) demoOfficialXxtProc = null; });
        return { ok: true, exe: exe };
    } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
});
ipcMain.on('demo-stage-jump', function (event, index) {
    try {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('demo-auto-jump', Number(index) || 0);
            mainWindow.focus();
            if (mainWindow.moveTop) mainWindow.moveTop();
        }
    } catch (e) {}
});
ipcMain.handle('demo-stage-update', function (event, payload) {
    try {
        if (demoStageWin && !demoStageWin.isDestroyed()) demoStageWin.webContents.send('demo-stage-data', payload || {});
    } catch (e) {}
    return { ok: true };
});
ipcMain.handle('demo-window-center-card', async function (event, on, mode) {
    if (!demoAutoActive || !mainWindow || mainWindow.isDestroyed()) return { ok: false };
    let wa = null;
    try {
        const d = screen.getDisplayMatching(mainWindow.getBounds());
        wa = d && d.workArea;
    } catch (e) {}
    if (!wa) { try { wa = screen.getPrimaryDisplay().workArea; } catch (e) { wa = { x: 0, y: 0, width: 1920, height: 1040 }; } }
    const cur = mainWindow.getBounds();
    const baseW = Math.min(1050, Math.max(200, wa.width - 16));
    const baseH = Math.min(680, Math.max(200, wa.height - 16));
    let target;
    if (on) {
        target = {
            x: mode === 'left' ? Math.round(wa.x + 8) : Math.round(wa.x + (wa.width - cur.width) / 2),
            y: Math.round(wa.y + (wa.height - cur.height) / 2),
            width: cur.width,
            height: cur.height
        };
    } else {
        target = { x: wa.x + wa.width - baseW - 8, y: wa.y + wa.height - baseH - 8, width: baseW, height: baseH };
    }
    await demoAnimateBounds(target, 500);
    return { ok: true, target: target };
});
ipcMain.handle('demo-window-focus-panel', async function (event, on) {
    if (!demoAutoActive || !mainWindow || mainWindow.isDestroyed()) return { ok: false };
    let wa = null;
    try {
        const d = screen.getDisplayMatching(mainWindow.getBounds());
        wa = d && d.workArea;
    } catch (e) {}
    if (!wa) { try { wa = screen.getPrimaryDisplay().workArea; } catch (e) { wa = { x: 0, y: 0, width: 1920, height: 1040 }; } }
    const baseW = Math.min(1050, Math.max(200, wa.width - 16));
    const baseH = Math.min(680, Math.max(200, wa.height - 16));
    const baseX = wa.x + wa.width - baseW - 8;
    const baseY = wa.y + wa.height - baseH - 8;
    let target;
    if (on) {
        const focusW = Math.min(520, Math.max(320, wa.width - 16));
        // 上方避开标题栏/标题区域（约 42px 标题栏 + 间距），下方保留 8px
        const topGap = 50;
        const focusH = Math.max(200, wa.height - topGap - 8);
        target = { x: wa.x + wa.width - focusW - 8, y: wa.y + topGap, width: focusW, height: focusH };
    } else {
        target = { x: baseX, y: baseY, width: baseW, height: baseH };
    }
    await demoAnimateBounds(target, 620);
    return { ok: true, target: target };
});
ipcMain.handle('demo-window-scale', async function (event, scale) {
    if (!demoAutoActive || !mainWindow || mainWindow.isDestroyed()) return { ok: false };
    const s = Math.max(0.6, Math.min(1.5, Number(scale) || 1));
    let wa = null;
    try {
        const d = screen.getDisplayMatching(mainWindow.getBounds());
        wa = d && d.workArea;
    } catch (e) {}
    if (!wa) { try { wa = screen.getPrimaryDisplay().workArea; } catch (e) { wa = { x: 0, y: 0, width: 1920, height: 1080 }; } }
    const baseW = Math.min(1050, Math.max(200, wa.width - 16));
    const baseH = Math.min(680, Math.max(200, wa.height - 16));
    const tw = Math.min(Math.round(baseW * s), Math.max(200, wa.width - 16));
    const th = Math.min(Math.round(baseH * s), Math.max(200, wa.height - 16));
    const target = { x: wa.x + wa.width - tw - 8, y: wa.y + wa.height - th - 8, width: tw, height: th };
    demoStopBreath();
    await demoAnimateBounds(target, 650);
    return { ok: true, target: target };
});
ipcMain.on('demo-stage-exit', function () { demoModeStop(); });
app.on('before-quit', function () { demoAppQuitting = true; try { demoModeStop(); } catch (e) {} });