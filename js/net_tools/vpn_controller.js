/* ============ 网络与VPN（mihomo / Clash.Meta 内核控制） ============ */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const https = require('https');
const net = require('net');
const crypto = require('crypto');
const { spawn, spawnSync, execFile } = require('child_process');
const yaml = require('js-yaml');

const CORE_API = 'https://api.github.com/repos/MetaCubeX/mihomo/releases/latest';
const CORE_MIRRORS = ['', 'https://gh-proxy.com/'];
const DEFAULT_BYPASS = '<local>;localhost;127.*;10.*;172.16.*;172.17.*;172.18.*;172.19.*;172.2*;172.30.*;172.31.*;192.168.*';

let emitFn = function () {};
let proc = null;
let controller = null;
let coreCache = '';
let coreDownloading = null;
let trafficTimer = null;
let lastTotals = { up: 0, down: 0 };
let logLines = [];
let coreLogBuf = '';
let keepAlive = false;
let shuttingDown = false;
let startedAt = 0;
let autoRestartTimer = null;
let autoRestartDelay = 1500;
let autoRestartFails = 0;
let appProxyHook = null;

function emit(ch, data) { try { emitFn(ch, data); } catch (e) {} }
function setEmitter(fn) { emitFn = typeof fn === 'function' ? fn : function () {}; }
function setAppProxyHook(fn) { appProxyHook = typeof fn === 'function' ? fn : null; }

function baseDir() {
    try { return require('electron').app.getPath('userData'); } catch (e) {}
    if (process.env.UPLOAD_VPN_DIR) return process.env.UPLOAD_VPN_DIR;
    return path.join(os.tmpdir(), 'upload-system-vpn-test');
}
function vpnDir() { return path.join(baseDir(), 'vpn'); }
function profilesDir() { return path.join(vpnDir(), 'profiles'); }
function settingsPath() { return path.join(vpnDir(), 'settings.json'); }
function profilesIndexPath() { return path.join(vpnDir(), 'profiles.json'); }
function runtimeConfigPath() { return path.join(profilesDir(), '_runtime.yaml'); }
function ensureDirs() {
    try { fs.mkdirSync(profilesDir(), { recursive: true }); } catch (e) {}
}

/* ============ 设置与配置 ============ */
function defaultSettings() {
    return { mixedPort: 1601, allowLan: false, ipv6: false, mode: 'rule', logLevel: 'info', systemProxy: false, appProxy: false, activeProfile: '', prevSystemProxy: null, corePath: '' };
}
function loadSettings() {
    const s = defaultSettings();
    try {
        const raw = JSON.parse(fs.readFileSync(settingsPath(), 'utf8')) || {};
        for (const k of Object.keys(s)) if (raw[k] !== undefined) s[k] = raw[k];
    } catch (e) {}
    const mp = parseInt(s.mixedPort, 10);
    s.mixedPort = (mp >= 1 && mp <= 65535) ? mp : 1601;
    if (!/^(rule|global)$/.test(String(s.mode))) s.mode = 'rule';
    if (!/^(debug|info|warning|error|silent)$/.test(String(s.logLevel))) s.logLevel = 'info';
    return s;
}
function saveSettings(s) {
    ensureDirs();
    try { fs.writeFileSync(settingsPath(), JSON.stringify(s, null, 2), 'utf8'); } catch (e) {}
}

function profileFilePath(id) { return path.join(profilesDir(), String(id).replace(/[^a-zA-Z0-9_-]/g, '_') + '.yaml'); }
function loadIndex() {
    try { const arr = JSON.parse(fs.readFileSync(profilesIndexPath(), 'utf8')); if (Array.isArray(arr)) return arr; } catch (e) {}
    return [];
}
function saveIndex(arr) {
    ensureDirs();
    try { fs.writeFileSync(profilesIndexPath(), JSON.stringify(arr, null, 2), 'utf8'); } catch (e) {}
}
const DEFAULT_PROFILE_YAML = [
    '# 默认直连配置（可在「网络与VPN - 配置」中导入 Clash YAML 或订阅链接）',
    'mixed-port: 1601',
    'allow-lan: false',
    'mode: rule',
    'log-level: info',
    'proxies: []',
    'proxy-groups: []',
    'rules:',
    '  - MATCH,DIRECT',
    ''
].join('\n');
function ensureProfiles() {
    ensureDirs();
    let list = loadIndex();
    const s = loadSettings();
    if (!list.length) {
        const id = 'default';
        try { fs.writeFileSync(profileFilePath(id), DEFAULT_PROFILE_YAML, 'utf8'); } catch (e) {}
        list = [{ id: id, name: '默认直连配置', type: 'builtin', file: id + '.yaml', createdAt: Date.now(), updatedAt: Date.now() }];
        saveIndex(list);
    }
    let changed = false;
    for (const it of list) {
        if (!it.file) { it.file = it.id + '.yaml'; changed = true; }
        if (!fs.existsSync(path.join(profilesDir(), it.file))) {
            try { fs.writeFileSync(path.join(profilesDir(), it.file), DEFAULT_PROFILE_YAML, 'utf8'); } catch (e) {}
        }
    }
    if (!list.some((p) => p.id === s.activeProfile)) {
        s.activeProfile = list[0].id;
        saveSettings(s);
        changed = true;
    }
    if (changed) saveIndex(list);
    return list;
}
function getActiveProfile() {
    const list = ensureProfiles();
    const s = loadSettings();
    return list.find((p) => p.id === s.activeProfile) || list[0];
}
function validateProfileText(text, label) {
    let doc;
    try { doc = yaml.load(String(text || '')); } catch (e) { throw new Error('YAML 解析失败：' + ((e && e.message) || e)); }
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new Error('不是有效的 Clash 配置（YAML 顶层需为键值对象）');
    const has = ['proxies', 'proxy-groups', 'proxy-providers', 'rules'].some((k) => doc[k] != null);
    if (!has) throw new Error('未发现 proxies / proxy-groups / rules 等 Clash 配置字段（' + (label || '配置') + '）');
    return doc;
}
function listProfiles() {
    const list = ensureProfiles();
    const s = loadSettings();
    return {
        ok: true,
        active: s.activeProfile,
        profiles: list.map((p) => {
            let size = 0;
            try { size = fs.statSync(path.join(profilesDir(), p.file)).size; } catch (e) {}
            return { id: p.id, name: p.name, type: p.type, url: p.url || '', updatedAt: p.updatedAt || p.createdAt || 0, size: size };
        })
    };
}
function addProfileFromText(name, text, opts) {
    opts = opts || {};
    validateProfileText(text, name);
    const list = ensureProfiles();
    const id = 'p_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1e4);
    const file = id + '.yaml';
    fs.writeFileSync(path.join(profilesDir(), file), String(text), 'utf8');
    const entry = { id: id, name: String(name || '未命名配置').replace(/\.(ya?ml)$/i, ''), type: opts.type || 'local', url: opts.url || '', file: file, createdAt: Date.now(), updatedAt: Date.now() };
    list.push(entry);
    saveIndex(list);
    return entry;
}
function readProfileText(entry) {
    try { return fs.readFileSync(path.join(profilesDir(), entry.file || (entry.id + '.yaml')), 'utf8'); } catch (e) { throw new Error('读取配置文件失败：' + ((e && e.message) || e)); }
}
function importProfileFile(filePath) {
    if (!filePath || !fs.existsSync(filePath)) throw new Error('文件不存在');
    const st = fs.statSync(filePath);
    if (!st.isFile()) throw new Error('不是文件');
    if (st.size > 20 * 1024 * 1024) throw new Error('配置文件过大（超过 20MB）');
    const text = fs.readFileSync(filePath, 'utf8');
    const name = path.basename(filePath).replace(/\.(ya?ml|txt)$/i, '');
    return addProfileFromText(name, text, { type: 'local' });
}
function deleteProfile(id) {
    const list = ensureProfiles();
    const idx = list.findIndex((p) => p.id === id);
    if (idx < 0) throw new Error('配置不存在');
    if (list[idx].type === 'builtin') throw new Error('默认配置不可删除');
    const s = loadSettings();
    try { fs.unlinkSync(path.join(profilesDir(), list[idx].file || (id + '.yaml'))); } catch (e) {}
    list.splice(idx, 1);
    if (s.activeProfile === id) { s.activeProfile = list[0].id; saveSettings(s); }
    saveIndex(list);
    return true;
}

/* ============ HTTP 下载 ============ */
function fetchBuffer(url, opts) {
    opts = opts || {};
    const redirects = opts.redirects || 0;
    return new Promise((resolve, reject) => {
        let parsed;
        try { parsed = new URL(url); } catch (e) { return reject(new Error('地址无效')); }
        const mod = parsed.protocol === 'http:' ? http : https;
        const req = mod.get(parsed, { headers: Object.assign({ 'User-Agent': 'mihomo/upload-system-client' }, opts.headers || {}), timeout: opts.timeout || 30000 }, (res) => {
            const status = res.statusCode || 0;
            if (status >= 300 && status < 400 && res.headers && res.headers.location) {
                res.resume();
                if (redirects > 6) return reject(new Error('重定向过多'));
                let next;
                try { next = new URL(res.headers.location, url).toString(); } catch (e) { next = res.headers.location; }
                return fetchBuffer(next, Object.assign({}, opts, { redirects: redirects + 1 })).then(resolve, reject);
            }
            if (status < 200 || status >= 300) { res.resume(); return reject(new Error('HTTP ' + status)); }
            const chunks = [];
            let got = 0;
            const total = parseInt(res.headers['content-length'] || '0', 10) || 0;
            res.on('data', (c) => {
                chunks.push(c); got += c.length;
                if (opts.onProgress && total > 0) { try { opts.onProgress(Math.min(100, got / total * 100), got, total); } catch (e) {} }
            });
            res.on('end', () => resolve({ buffer: Buffer.concat(chunks), contentType: res.headers['content-type'] || '', total: got }));
            res.on('error', reject);
        });
        req.on('timeout', () => { try { req.destroy(new Error('请求超时')); } catch (e) {} });
        req.on('error', reject);
    });
}

/* ============ 内核查找与下载 ============ */
function sevenZipPath() {
    const cands = [
        path.join(baseDir(), 'tools', '7za.exe'),
        process.resourcesPath ? path.join(process.resourcesPath, '7za.exe') : '',
        path.join(__dirname, '7za.exe'),
        path.join(__dirname, '..', '..', '7za.exe'),
        path.join(path.dirname(process.execPath), '7za.exe')
    ].filter(Boolean);
    for (const c of cands) { try { if (fs.existsSync(c)) return c; } catch (e) {} }
    return '';
}
function isValidCore(file) {
    try {
        if (!file || !fs.existsSync(file)) return false;
        const st = fs.statSync(file);
        if (!st.isFile() || st.size < 5 * 1024 * 1024) return false;
        const r = spawnSync(file, ['-v'], { windowsHide: true, timeout: 8000, encoding: 'utf8' });
        const out = String((r && r.stdout) || '') + String((r && r.stderr) || '');
        return /mihomo|clash/i.test(out) && /\d+\.\d+/.test(out);
    } catch (e) { return false; }
}
function coreCandidates() {
    const names = process.platform === 'win32' ? ['mihomo.exe'] : ['mihomo'];
    const list = [];
    if (process.env.UPLOAD_MIHOMO_PATH) list.push(process.env.UPLOAD_MIHOMO_PATH);
    for (const n of names) {
        list.push(path.join(baseDir(), 'tools', n));
        try { if (process.resourcesPath) list.push(path.join(process.resourcesPath, n)); } catch (e) {}
        list.push(path.join(__dirname, '..', '..', n));
        try { list.push(path.join(path.dirname(process.execPath), n)); } catch (e) {}
        try {
            const dirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
            for (const d of dirs) list.push(path.join(d, n));
        } catch (e) {}
    }
    return list;
}
function resolveCore(force) {
    if (coreCache && !force && fs.existsSync(coreCache)) return coreCache;
    coreCache = '';
    const s = loadSettings();
    if (s.corePath) {
        try { if (fs.existsSync(s.corePath) && isValidCore(s.corePath)) { coreCache = s.corePath; return coreCache; } } catch (e) {}
    }
    for (const c of coreCandidates()) {
        if (c && isValidCore(c)) { coreCache = c; return c; }
    }
    return '';
}
function setCoreFile(filePath) {
    const p = String(filePath || '').trim();
    if (!p || !fs.existsSync(p)) throw new Error('内核文件不存在');
    if (!isValidCore(p)) throw new Error('所选文件不是有效的 mihomo / Clash 内核（需能响应 -v 版本查询）');
    const s = loadSettings();
    s.corePath = p;
    saveSettings(s);
    coreCache = p;
    return { ok: true, path: p, version: getCoreVersion(p) };
}
function getCoreVersion(file) {
    const f = file || resolveCore();
    if (!f) return '';
    try {
        const r = spawnSync(f, ['-v'], { windowsHide: true, timeout: 8000, encoding: 'utf8' });
        const out = String((r && r.stdout) || '') + '\n' + String((r && r.stderr) || '');
        const m = out.match(/(?:Mihomo|Clash[^\n]*?)\s*(?:Meta\s*)?v?(\d+\.\d+\.\d+[\w.-]*)/i) || out.match(/version\s+v?(\d+\.\d+\.\d+[\w.-]*)/i) || out.match(/(\d+\.\d+\.\d+)/);
        return m ? m[0].replace(/\s+/g, ' ').trim().slice(0, 80) : 'mihomo';
    } catch (e) { return ''; }
}
function findFileRecursive(dir, fileName) {
    try {
        const ents = fs.readdirSync(dir, { withFileTypes: true });
        for (const en of ents) {
            const fp = path.join(dir, en.name);
            if (en.isDirectory()) { const r = findFileRecursive(fp, fileName); if (r) return r; }
            else if (en.name.toLowerCase() === fileName.toLowerCase()) return fp;
        }
    } catch (e) {}
    return '';
}
function findExeRecursive(dir) {
    try {
        const ents = fs.readdirSync(dir, { withFileTypes: true });
        for (const en of ents) {
            const fp = path.join(dir, en.name);
            if (en.isDirectory()) { const r = findExeRecursive(fp); if (r) return r; }
            else if (/^mihomo.*\.exe$/i.test(en.name) || /^clash.*\.exe$/i.test(en.name)) return fp;
        }
    } catch (e) {}
    return '';
}
function rmrf(p) { try { fs.rmSync(p, { recursive: true, force: true }); } catch (e) {} }

async function ensureCore() {
    const existing = resolveCore(true);
    if (existing) return { ok: true, path: existing, version: getCoreVersion(existing), downloaded: false };
    if (coreDownloading) return coreDownloading;
    coreDownloading = (async () => {
        ensureDirs();
        const toolsDir = path.join(baseDir(), 'tools');
        try { fs.mkdirSync(toolsDir, { recursive: true }); } catch (e) {}
        const emitProg = (phase, percent, note) => emit('vpn-core-download', { phase: phase, percent: Math.max(0, Math.min(100, percent || 0)), note: note || '' });
        try {
            emitProg('fetch', 0, '正在获取 mihomo 版本信息…');
            let rel;
            try {
                const r = await fetchBuffer(CORE_API, { headers: { 'Accept': 'application/vnd.github+json', 'User-Agent': 'upload-system-client' }, timeout: 15000 });
                rel = JSON.parse(r.buffer.toString('utf8'));
            } catch (e) {
                throw new Error('获取 mihomo 版本信息失败：' + ((e && e.message) || e));
            }
            const tag = String(rel.tag_name || '').trim();
            const assets = Array.isArray(rel.assets) ? rel.assets : [];
            let asset = assets.find((a) => /^mihomo-windows-amd64-v\d+(\.\d+)+\.zip$/i.test(a.name));
            if (!asset) asset = assets.find((a) => /windows-amd64.*\.zip$/i.test(a.name) && !/compatible|go1|-v[123]-/i.test(a.name));
            if (!asset) throw new Error('未在发布页找到 Windows amd64 内核包');
            const assetUrl = asset.browser_download_url || ('https://github.com/MetaCubeX/mihomo/releases/download/' + tag + '/' + asset.name);
            const errors = [];
            let zipBuf = null;
            for (const prefix of CORE_MIRRORS) {
                const url = prefix + assetUrl;
                try {
                    emitProg('download', 0, (prefix ? '国内镜像' : 'GitHub') + ' 下载中…');
                    let lastPct = -1;
                    const r = await fetchBuffer(url, {
                        timeout: 60000,
                        onProgress: (pct) => {
                            const p = Math.round(pct);
                            if (p !== lastPct) { lastPct = p; emitProg('download', p, (prefix ? '国内镜像' : 'GitHub') + ' ' + asset.name); }
                        }
                    });
                    if (!r.buffer || r.buffer.length < 1024 * 1024) throw new Error('下载文件过小');
                    zipBuf = r.buffer; break;
                } catch (e) { errors.push(((e && e.message) || String(e)) + '@' + (prefix || 'github')); }
            }
            if (!zipBuf) throw new Error('内核下载失败：' + errors.join('；'));
            emitProg('extract', 92, '下载完成，正在解压…');
            const stamp = Date.now();
            const zipPath = path.join(toolsDir, 'mihomo_' + stamp + '.zip');
            const extDir = path.join(toolsDir, 'mihomo_extract_' + stamp);
            fs.writeFileSync(zipPath, zipBuf);
            try {
                const seven = sevenZipPath();
                if (!seven) throw new Error('缺少解压工具 7za.exe');
                fs.mkdirSync(extDir, { recursive: true });
                const r1 = spawnSync(seven, ['x', zipPath, '-o' + extDir, '-y'], { windowsHide: true, timeout: 120000 });
                if (r1.status !== 0) throw new Error('解压内核压缩包失败');
                const found = findFileRecursive(extDir, 'mihomo.exe') || findExeRecursive(extDir);
                if (!found) throw new Error('压缩包内未找到 mihomo 可执行文件');
                const dest = path.join(toolsDir, 'mihomo.exe');
                try { if (fs.existsSync(dest)) fs.unlinkSync(dest); } catch (e) {}
                try { fs.renameSync(found, dest); } catch (e) { fs.copyFileSync(found, dest); }
                try { fs.chmodSync(dest, 0o755); } catch (e) {}
            } finally {
                try { fs.unlinkSync(zipPath); } catch (e) {}
                rmrf(extDir);
            }
            if (!isValidCore(path.join(toolsDir, 'mihomo.exe'))) throw new Error('下载的内核校验失败');
            coreCache = resolveCore(true) || path.join(toolsDir, 'mihomo.exe');
            emitProg('done', 100, '内核准备完成');
            return { ok: true, path: coreCache, version: getCoreVersion(coreCache), downloaded: true };
        } catch (e) {
            const emsg = ((e && e.message) || String(e));
            try { emitProg('error', 0, emsg); } catch (e2) {}
            return { ok: false, error: emsg + '；若下载被火绒等安全软件拦截，请将 ' + toolsDir + ' 加入信任区后重试，或在「设置」中手动选择已有的 mihomo / Clash 内核文件' };
        }
    })();
    try { return await coreDownloading; } finally { coreDownloading = null; }
}

/* ============ GeoIP / GeoSite 数据（meta-rules-dat） ============ */
const META_DATA_API = 'https://api.github.com/repos/MetaCubeX/meta-rules-dat/releases/latest';
const META_DATA_BASE = 'https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/';
const META_DATA_MIRRORS = ['https://gh-proxy.com/', ''];
let metaDigestCache = null;
let metaDigestAt = 0;
async function fetchMetaDigests() {
    if (metaDigestCache && Date.now() - metaDigestAt < 10 * 60 * 1000) return metaDigestCache;
    const map = {};
    try {
        const r = await fetchBuffer(META_DATA_API, { headers: { 'Accept': 'application/vnd.github+json', 'User-Agent': 'upload-system-client' }, timeout: 12000 });
        const j = JSON.parse(r.buffer.toString('utf8'));
        for (const a of (j.assets || [])) {
            const d = String(a.digest || '');
            if (/^sha256:[0-9a-f]{64}$/i.test(d)) map[a.name] = d.slice(7).toLowerCase();
        }
    } catch (e) {}
    if (Object.keys(map).length) { metaDigestCache = map; metaDigestAt = Date.now(); }
    return map;
}
async function ensureMetaDataFile(fileName, minSize) {
    ensureDirs();
    const dest = path.join(profilesDir(), fileName);
    try { if (fs.existsSync(dest) && fs.statSync(dest).size >= minSize) return { ok: true, path: dest, cached: true }; } catch (e) {}
    let digests = {};
    try { digests = await fetchMetaDigests(); } catch (e) {}
    const expect = digests[fileName] || '';
    const url = META_DATA_BASE + encodeURIComponent(fileName);
    const errors = [];
    let lastPct = -1;
    const emitGeo = (phase, pct, note) => emit('vpn-core-download', { phase: phase, percent: Math.max(0, Math.min(100, pct || 0)), note: note || '' });
    for (const prefix of META_DATA_MIRRORS) {
        const srcName = prefix ? '国内镜像' : 'GitHub';
        try {
            lastPct = -1;
            emitGeo('geo', 0, fileName + ' · ' + srcName);
            const r = await fetchBuffer(prefix + url, {
                timeout: 45000,
                onProgress: (pct) => {
                    const p = Math.round(pct);
                    if (p !== lastPct) { lastPct = p; emitGeo('geo', p, fileName + ' · ' + srcName); }
                }
            });
            if (!r.buffer || r.buffer.length < minSize) throw new Error('文件过小');
            if (expect) {
                const got = crypto.createHash('sha256').update(r.buffer).digest('hex');
                if (got !== expect) throw new Error('SHA256 校验失败');
            }
            const tmp = dest + '.dl';
            fs.writeFileSync(tmp, r.buffer);
            try { if (fs.existsSync(dest)) fs.unlinkSync(dest); } catch (e) {}
            fs.renameSync(tmp, dest);
            emitGeo('done', 100, '');
            return { ok: true, path: dest, downloaded: true };
        } catch (e) {
            errors.push(((e && e.message) || String(e)) + '@' + (prefix ? 'mirror' : 'github'));
        }
    }
    emitGeo('error', 0, '');
    return { ok: false, error: errors.join('；') };
}

/* ============ 内核进程与 API ============ */
function pickFreePort() {
    return new Promise((resolve) => {
        const srv = net.createServer();
        srv.once('error', () => resolve(19090 + Math.floor(Math.random() * 500)));
        srv.listen(0, '127.0.0.1', () => {
            const port = srv.address().port;
            srv.close(() => resolve(port));
        });
    });
}
function buildRuntimeConfig(port, secret) {
    const prof = getActiveProfile();
    const s = loadSettings();
    const text = readProfileText(prof);
    let doc;
    try { doc = yaml.load(text); } catch (e) { throw new Error('当前配置 YAML 解析失败：' + ((e && e.message) || e)); }
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) doc = {};
    doc['mixed-port'] = s.mixedPort;
    doc.port = 0;
    doc['socks-port'] = 0;
    doc['allow-lan'] = !!s.allowLan;
    doc.mode = s.mode;
    doc['log-level'] = s.logLevel;
    doc.ipv6 = !!s.ipv6;
    if (doc.tun && typeof doc.tun === 'object') doc.tun.enable = false;
    doc['geo-auto-update'] = false;
    doc['external-controller'] = '127.0.0.1:' + port;
    doc.secret = secret;
    ensureDirs();
    fs.writeFileSync(runtimeConfigPath(), yaml.dump(doc, { lineWidth: 1000, noRefs: true }), 'utf8');
    return runtimeConfigPath();
}
function apiRequest(method, endpoint, body) {
    return new Promise((resolve) => {
        if (!controller || !controller.port) return resolve({ ok: false, error: '内核未启动' });
        const payload = body !== undefined && body !== null ? Buffer.from(JSON.stringify(body), 'utf8') : null;
        const req = http.request({
            host: '127.0.0.1', port: controller.port, path: endpoint, method: method || 'GET',
            headers: Object.assign({ 'Authorization': 'Bearer ' + controller.secret }, payload ? { 'Content-Type': 'application/json', 'Content-Length': payload.length } : {}),
            timeout: body && body.__long ? 12000 : 8000
        }, (res) => {
            let data = '';
            res.setEncoding('utf8');
            res.on('data', (d) => { data += d; });
            res.on('end', () => {
                let parsed = null;
                if (data) { try { parsed = JSON.parse(data); } catch (e) { parsed = data; } }
                if (res.statusCode >= 200 && res.statusCode < 300) resolve({ ok: true, status: res.statusCode, data: parsed });
                else resolve({ ok: false, status: res.statusCode, error: (parsed && parsed.message) || ('HTTP ' + res.statusCode), data: parsed });
            });
        });
        req.on('timeout', () => { try { req.destroy(new Error('请求内核 API 超时')); } catch (e) {} });
        req.on('error', (e) => resolve({ ok: false, error: (e && e.message) || String(e) }));
        if (payload) req.write(payload);
        req.end();
    });
}
function waitApiReady(maxMs) {
    const start = Date.now();
    return new Promise((resolve) => {
        const tick = async () => {
            if (!proc) return resolve(false);
            const r = await apiRequest('GET', '/version');
            if (r && r.ok) return resolve(true);
            if (Date.now() - start > (maxMs || 12000)) return resolve(false);
            setTimeout(tick, 220);
        };
        tick();
    });
}
function pushLogLine(line) {
    const s = String(line || '').replace(/\x1b\[[0-9;]*m/g, '').trimEnd();
    if (!s) return;
    const item = { line: s, ts: Date.now() };
    logLines.push(item);
    if (logLines.length > 800) logLines.splice(0, logLines.length - 800);
    emit('vpn-log', item);
}
async function startCore() {
    if (proc) return { ok: true, running: true, already: true };
    const core = await ensureCore();
    if (!core || !core.ok) return { ok: false, error: (core && core.error) || 'mihomo 内核不可用' };
    try {
        const ptext = readProfileText(getActiveProfile());
        if (/\bGEOIP\b/i.test(ptext)) {
            const g = await ensureMetaDataFile('geoip.metadb', 1024 * 1024);
            if (!g || !g.ok) return { ok: false, error: '缺少 GeoIP 数据库 geoip.metadb 且自动下载失败：' + ((g && g.error) || '') + '；可手动下载 geoip.metadb 放到 ' + profilesDir() };
        }
        if (/\bGEOSITE\b/i.test(ptext)) {
            const g = await ensureMetaDataFile('geosite.dat', 512 * 1024);
            if (!g || !g.ok) return { ok: false, error: '缺少 GeoSite 数据库 geosite.dat 且自动下载失败：' + ((g && g.error) || '') + '；可手动下载 geosite.dat 放到 ' + profilesDir() };
        }
    } catch (e) { return { ok: false, error: '准备 GeoIP 数据失败：' + ((e && e.message) || e) }; }
    const port = await pickFreePort();
    const secret = crypto.randomBytes(12).toString('hex');
    let cfgPath;
    try { cfgPath = buildRuntimeConfig(port, secret); } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
    logLines = [];
    coreLogBuf = '';
    let child;
    try {
        child = spawn(core.path, ['-d', profilesDir(), '-f', cfgPath], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) { return { ok: false, error: '无法启动 mihomo：' + ((e && e.message) || e) }; }
    proc = child;
    controller = { port: port, secret: secret };
    let pending = '';
    const onOut = (chunk) => {
        pending += chunk.toString('utf8');
        const lines = pending.split(/\r?\n/);
        pending = lines.pop() || '';
        for (const l of lines) { if (l.trim()) { pushLogLine(l); coreLogBuf += l + '\n'; if (coreLogBuf.length > 8000) coreLogBuf = coreLogBuf.slice(-8000); } }
    };
    try { child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8'); } catch (e) {}
    child.stdout.on('data', onOut);
    child.stderr.on('data', onOut);
    child.on('error', (e) => {
        if (proc === child) proc = null;
        pushLogLine('内核错误：' + ((e && e.message) || e));
        emit('vpn-status', getStatus());
    });
    child.on('exit', (code) => {
        if (proc === child) {
            proc = null;
            stopTrafficTimer();
            pushLogLine('内核已退出（code=' + code + '）');
            controller = null;
            startedAt = 0;
            emit('vpn-status', getStatus());
            scheduleAutoRestart();
        }
    });
    const ready = await waitApiReady(12000);
    if (!ready) {
        const errTail = coreLogBuf.slice(-1200);
        try { child.kill(); } catch (e) {}
        if (proc === child) proc = null;
        stopTrafficTimer();
        controller = null;
        emit('vpn-status', getStatus());
        return { ok: false, error: '内核启动超时或失败' + (errTail ? ('：' + errTail.replace(/\s+/g, ' ').slice(-400)) : '') };
    }
    startTrafficTimer();
    startedAt = Date.now();
    keepAlive = true;
    autoRestartFails = 0;
    autoRestartDelay = 1500;
    try {
        const sNow = loadSettings();
        if (sNow.appProxy) await applyAppProxyRules(sNow.mixedPort);
    } catch (e) {}
    emit('vpn-status', getStatus());
    return { ok: true, running: true };
}
function scheduleAutoRestart() {
    if (!keepAlive || shuttingDown || autoRestartTimer) return;
    if (autoRestartFails >= 5) return;
    const delay = autoRestartDelay;
    autoRestartTimer = setTimeout(async () => {
        autoRestartTimer = null;
        if (!keepAlive || shuttingDown || proc) return;
        let ok = false;
        try { const r = await startCore(); ok = !!(r && r.ok); } catch (e) { ok = false; }
        if (ok) { autoRestartFails = 0; autoRestartDelay = 1500; return; }
        autoRestartFails++;
        autoRestartDelay = Math.min(10000, Math.round(autoRestartDelay * 1.6));
        scheduleAutoRestart();
    }, delay);
    if (autoRestartTimer && autoRestartTimer.unref) autoRestartTimer.unref();
}
function stopTrafficTimer() {
    if (trafficTimer) { clearInterval(trafficTimer); trafficTimer = null; }
}
function startTrafficTimer() {
    stopTrafficTimer();
    lastTotals = { up: 0, down: 0 };
    let lastTick = Date.now();
    trafficTimer = setInterval(async () => {
        if (!proc) return;
        const r = await apiRequest('GET', '/connections');
        if (!r || !r.ok || !r.data) return;
        const now = Date.now();
        const dt = Math.max(0.2, (now - lastTick) / 1000);
        lastTick = now;
        const down = Number(r.data.downloadTotal) || 0;
        const up = Number(r.data.uploadTotal) || 0;
        const dDown = Math.max(0, down - lastTotals.down);
        const dUp = Math.max(0, up - lastTotals.up);
        lastTotals = { up: up, down: down };
        const list = Array.isArray(r.data.connections) ? r.data.connections.map((c) => {
            const m = c.metadata || {};
            return {
                id: c.id, host: m.host || m.destinationIP || '', dest: m.destinationIP || '', port: m.destinationPort || '',
                type: m.network || m.type || '', rule: c.rule || '', rulePayload: c.rulePayload || '', chains: c.chains || [],
                up: c.upload || 0, down: c.download || 0, start: c.start || ''
            };
        }) : [];
        emit('vpn-connections', { connections: list, upTotal: up, downTotal: down, upSpeed: Math.round(dUp / dt), downSpeed: Math.round(dDown / dt) });
    }, 1000);
}
async function stopCore() {
    keepAlive = false;
    startedAt = 0;
    if (autoRestartTimer) { clearTimeout(autoRestartTimer); autoRestartTimer = null; }
    autoRestartFails = 0;
    autoRestartDelay = 1500;
    stopTrafficTimer();
    const p = proc;
    proc = null;
    controller = null;
    if (p) { try { p.kill(); } catch (e) {} }
    emit('vpn-status', getStatus());
    return { ok: true, running: false };
}
async function restartCore() {
    const wasKeep = keepAlive;
    await stopCore();
    const r = await startCore();
    if ((!r || !r.ok) && wasKeep) { keepAlive = true; scheduleAutoRestart(); }
    return r;
}
function getStatus() {
    const s = loadSettings();
    const corePath = resolveCore();
    let profiles = [];
    try { profiles = ensureProfiles(); } catch (e) {}
    return {
        ok: true, running: !!proc, startedAt: proc ? startedAt : 0, coreExists: !!corePath, corePath: corePath, coreVersion: corePath ? getCoreVersion(corePath) : '',
        controllerPort: controller ? controller.port : 0, settings: s, profilesCount: profiles.length
    };
}

/* ============ 配置操作 ============ */
async function addProfileUrl(url, name) {
    const u = String(url || '').trim();
    if (!/^https?:\/\//i.test(u)) throw new Error('订阅链接需以 http:// 或 https:// 开头');
    const r = await fetchBuffer(u, { timeout: 30000, headers: { 'User-Agent': 'clash-verge/v1.0' } });
    const text = r.buffer.toString('utf8');
    validateProfileText(text, '订阅配置');
    let finalName = String(name || '').trim();
    if (!finalName) {
        try { finalName = decodeURIComponent(String(new URL(u).pathname.split('/').filter(Boolean).pop() || '').replace(/\.(ya?ml|txt)$/i, '')); } catch (e) {}
    }
    if (!finalName) finalName = '订阅配置';
    return addProfileFromText(finalName, text, { type: 'url', url: u });
}
async function updateProfileUrl(id) {
    const list = ensureProfiles();
    const p = list.find((x) => x.id === id);
    if (!p) throw new Error('配置不存在');
    if (p.type !== 'url' || !p.url) throw new Error('仅订阅配置支持更新');
    const r = await fetchBuffer(p.url, { timeout: 30000, headers: { 'User-Agent': 'clash-verge/v1.0' } });
    const text = r.buffer.toString('utf8');
    validateProfileText(text, p.name);
    fs.writeFileSync(path.join(profilesDir(), p.file || (id + '.yaml')), text, 'utf8');
    p.updatedAt = Date.now();
    saveIndex(list);
    await reloadIfRunning();
    return { ok: true };
}
async function reloadIfRunning() {
    if (!proc) return;
    let cfgPath;
    try {
        if (!controller) return;
        cfgPath = buildRuntimeConfig(controller.port, controller.secret);
    } catch (e) { await restartCore(); return; }
    const r = await apiRequest('PUT', '/configs?force=true', { path: cfgPath, payload: '' });
    if (!r || !r.ok) await restartCore();
}
async function selectProfile(id) {
    const list = ensureProfiles();
    if (!list.some((p) => p.id === id)) throw new Error('配置不存在');
    const s = loadSettings();
    s.activeProfile = id;
    saveSettings(s);
    await reloadIfRunning();
    return { ok: true };
}
async function setMode(mode) {
    if (!/^(rule|global)$/.test(String(mode))) return { ok: false, error: '模式无效' };
    const s = loadSettings();
    s.mode = mode;
    saveSettings(s);
    if (proc) {
        const r = await apiRequest('PATCH', '/configs', { mode: mode });
        if (!r || !r.ok) return { ok: false, error: (r && r.error) || '切换模式失败' };
    }
    return { ok: true, mode: mode };
}

/* ============ 代理 / 规则 / 连接 ============ */
async function getProxies() {
    if (!proc) return { ok: false, error: '内核未启动', running: false };
    const r = await apiRequest('GET', '/proxies');
    if (!r || !r.ok) return { ok: false, error: (r && r.error) || '读取代理失败' };
    const proxies = (r.data && r.data.proxies) || {};
    const groups = [];
    for (const name of Object.keys(proxies)) {
        const p = proxies[name];
        if (p && Array.isArray(p.all) && p.all.length >= 0) {
            groups.push({ name: name, type: p.type || '', now: p.now || '', all: p.all.slice(), hidden: !!p.hidden });
        }
    }
    groups.sort((a, b) => (a.name === 'GLOBAL' ? 1 : 0) - (b.name === 'GLOBAL' ? 1 : 0));
    return { ok: true, groups: groups, proxies: proxies };
}
async function selectProxy(group, name) {
    if (!proc) return { ok: false, error: '内核未启动' };
    const r = await apiRequest('PUT', '/proxies/' + encodeURIComponent(group), { name: String(name) });
    return r || { ok: false, error: '切换节点失败' };
}
async function proxyDelay(name, opts) {
    opts = opts || {};
    if (!proc) return { ok: false, error: '内核未启动' };
    const url = opts.url || 'http://www.gstatic.com/generate_204';
    const timeout = Math.max(1000, Math.min(10000, parseInt(opts.timeout, 10) || 5000));
    const ep = (opts.group ? '/group/' : '/proxies/') + encodeURIComponent(name) + '/delay?timeout=' + timeout + '&url=' + encodeURIComponent(url);
    const r = await apiRequest('GET', ep);
    if (!r || !r.ok) return { ok: false, error: (r && r.error) || '测速失败' };
    return { ok: true, data: r.data };
}
async function getRules() {
    if (!proc) return { ok: false, error: '内核未启动', rules: [] };
    const r = await apiRequest('GET', '/rules');
    if (!r || !r.ok) return { ok: false, error: (r && r.error) || '读取规则失败', rules: [] };
    return { ok: true, rules: (r.data && r.data.rules) || [] };
}
async function closeConnection(id) {
    if (!proc) return { ok: false, error: '内核未启动' };
    if (!id) return { ok: false, error: '缺少连接 ID' };
    const r = await apiRequest('DELETE', '/connections/' + encodeURIComponent(String(id)));
    return r || { ok: false, error: '关闭连接失败' };
}
async function closeAllConnections() {
    if (!proc) return { ok: false, error: '内核未启动' };
    const r = await apiRequest('DELETE', '/connections');
    return r || { ok: false, error: '关闭连接失败' };
}

/* ============ 系统代理 ============ */
function regQueryValue(name) {
    return new Promise((resolve) => {
        execFile('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings', '/v', name], { windowsHide: true, timeout: 5000 }, (err, stdout) => {
            if (err || !stdout) return resolve(null);
            const m = String(stdout).match(/REG_(?:DWORD|SZ)\s+(.+)/);
            resolve(m ? m[1].trim() : null);
        });
    });
}
function regSet(name, type, value) {
    return new Promise((resolve) => {
        const args = ['add', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings', '/v', name, '/t', type, '/d', String(value), '/f'];
        execFile('reg', args, { windowsHide: true, timeout: 5000 }, (err) => resolve(!err));
    });
}
function regDeleteValue(name) {
    return new Promise((resolve) => {
        execFile('reg', ['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings', '/v', name, '/f'], { windowsHide: true, timeout: 5000 }, () => resolve());
    });
}
function refreshWinInet() {
    return new Promise((resolve) => {
        const ps = "Add-Type -Namespace VpnNet -Name Native -MemberDefinition '[DllImport(\"wininet.dll\", SetLastError=true)] public static extern bool InternetSetOption(IntPtr hInternet, int dwOption, IntPtr lpBuffer, int dwBufferLength);'; [VpnNet.Native]::InternetSetOption([IntPtr]::Zero, 39, [IntPtr]::Zero, 0) | Out-Null; [VpnNet.Native]::InternetSetOption([IntPtr]::Zero, 37, [IntPtr]::Zero, 0) | Out-Null";
        execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 8000 }, () => resolve());
    });
}
async function applyAppProxyRules(port) {
    if (!appProxyHook) return { ok: false, error: '当前环境不支持应用内代理' };
    const rules = 'http=127.0.0.1:' + port + ';https=127.0.0.1:' + port + ';socks5=127.0.0.1:' + port;
    try { return await appProxyHook(rules); } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
}
async function clearAppProxyRules() {
    if (!appProxyHook) return { ok: true };
    try { return await appProxyHook(''); } catch (e) { return { ok: false }; }
}
async function setAppProxy(enable) {
    let s = loadSettings();
    const on = !!enable;
    if (on) {
        if (!proc) return { ok: false, error: '请先启动内核再开启应用代理' };
        if (!appProxyHook) return { ok: false, error: '当前环境不支持应用内代理' };
        let sysClosed = false;
        if (s.systemProxy) {
            const rs = await setSystemProxy(false);
            if (!rs || !rs.ok) return { ok: false, error: (rs && rs.error) || '关闭系统代理失败' };
            s = loadSettings();
            sysClosed = true;
        }
        const r = await applyAppProxyRules(s.mixedPort);
        if (!r || !r.ok) {
            if (sysClosed) { try { await setSystemProxy(true); } catch (e) {} }
            return { ok: false, error: (r && r.error) || '设置应用代理失败' };
        }
        s.appProxy = true;
        saveSettings(s);
        pushLogLine('仅本应用代理已开启（127.0.0.1:' + s.mixedPort + '）');
        emit('vpn-status', getStatus());
        return { ok: true, enabled: true, port: s.mixedPort, systemProxyClosed: sysClosed };
    }
    await clearAppProxyRules();
    s.appProxy = false;
    saveSettings(s);
    pushLogLine('仅本应用代理已关闭');
    emit('vpn-status', getStatus());
    return { ok: true, enabled: false };
}
async function setSystemProxy(enable) {
    if (process.platform !== 'win32') return { ok: false, error: '仅支持 Windows 系统代理' };
    const s = loadSettings();
    const on = !!enable;
    let appClosed = false;
    if (on) {
        if (!proc) return { ok: false, error: '请先启动内核再开启系统代理' };
        if (s.appProxy) {
            await clearAppProxyRules();
            s.appProxy = false;
            saveSettings(s);
            appClosed = true;
        }
        if (!s.prevSystemProxy) {
            const pe = await regQueryValue('ProxyEnable');
            const ps = await regQueryValue('ProxyServer');
            const po = await regQueryValue('ProxyOverride');
            s.prevSystemProxy = { enable: pe, server: ps || '', override: po || '' };
        }
        const ok1 = await regSet('ProxyEnable', 'REG_DWORD', '1');
        const ok2 = await regSet('ProxyServer', 'REG_SZ', '127.0.0.1:' + s.mixedPort);
        const ok3 = await regSet('ProxyOverride', 'REG_SZ', DEFAULT_BYPASS);
        if (!ok1 || !ok2) {
            if (appClosed) {
                try { await applyAppProxyRules(s.mixedPort); } catch (e) {}
                s.appProxy = true;
                saveSettings(s);
            }
            return { ok: false, error: '写入系统代理注册表失败' };
        }
        s.systemProxy = true;
        saveSettings(s);
        await refreshWinInet();
        return { ok: true, enabled: true, port: s.mixedPort, overrideOk: ok3, appProxyClosed: appClosed };
    }
    const prev = s.prevSystemProxy;
    if (prev) {
        const wasOn = /^0x0*1$/i.test(String(prev.enable || '')) || prev.enable === '1';
        await regSet('ProxyEnable', 'REG_DWORD', wasOn ? '1' : '0');
        if (prev.server) await regSet('ProxyServer', 'REG_SZ', prev.server); else await regDeleteValue('ProxyServer');
        if (prev.override) await regSet('ProxyOverride', 'REG_SZ', prev.override); else await regDeleteValue('ProxyOverride');
    } else {
        await regSet('ProxyEnable', 'REG_DWORD', '0');
    }
    s.systemProxy = false;
    s.prevSystemProxy = null;
    saveSettings(s);
    await refreshWinInet();
    return { ok: true, enabled: false };
}
function restoreSystemProxySync() {
    try {
        const s = loadSettings();
        if (!s.systemProxy && !s.prevSystemProxy) return;
        const prev = s.prevSystemProxy;
        const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings';
        if (prev) {
            const wasOn = /^0x0*1$/i.test(String(prev.enable || '')) || prev.enable === '1';
            spawnSync('reg', ['add', key, '/v', 'ProxyEnable', '/t', 'REG_DWORD', '/d', wasOn ? '1' : '0', '/f'], { windowsHide: true, timeout: 4000 });
            if (prev.server) spawnSync('reg', ['add', key, '/v', 'ProxyServer', '/t', 'REG_SZ', '/d', prev.server, '/f'], { windowsHide: true, timeout: 4000 });
            else spawnSync('reg', ['delete', key, '/v', 'ProxyServer', '/f'], { windowsHide: true, timeout: 4000 });
            if (prev.override) spawnSync('reg', ['add', key, '/v', 'ProxyOverride', '/t', 'REG_SZ', '/d', prev.override, '/f'], { windowsHide: true, timeout: 4000 });
            else spawnSync('reg', ['delete', key, '/v', 'ProxyOverride', '/f'], { windowsHide: true, timeout: 4000 });
        } else {
            spawnSync('reg', ['add', key, '/v', 'ProxyEnable', '/t', 'REG_DWORD', '/d', '0', '/f'], { windowsHide: true, timeout: 4000 });
        }
        s.systemProxy = false;
        s.prevSystemProxy = null;
        saveSettings(s);
    } catch (e) {}
}

async function updateSettings(patch) {
    patch = patch || {};
    const cur = loadSettings();
    const next = Object.assign({}, cur);
    if (patch.mixedPort !== undefined) {
        const p = parseInt(patch.mixedPort, 10);
        if (!(p >= 1 && p <= 65535)) return { ok: false, error: '端口需在 1~65535 之间' };
        next.mixedPort = p;
    }
    if (patch.allowLan !== undefined) next.allowLan = !!patch.allowLan;
    if (patch.ipv6 !== undefined) next.ipv6 = !!patch.ipv6;
    if (patch.logLevel !== undefined && /^(debug|info|warning|error|silent)$/.test(String(patch.logLevel))) next.logLevel = String(patch.logLevel);
    if (patch.mode !== undefined && /^(rule|global)$/.test(String(patch.mode))) next.mode = String(patch.mode);
    saveSettings(next);
    if (!proc) return { ok: true, settings: next, restarted: false };
    // 可热更新的字段：mihomo PATCH /configs 会重建监听，进程不重启（运行时间与规则缓存保留）
    const hotPatch = {};
    if (next.mixedPort !== cur.mixedPort) hotPatch['mixed-port'] = next.mixedPort;
    if (next.allowLan !== cur.allowLan) hotPatch['allow-lan'] = next.allowLan;
    if (next.ipv6 !== cur.ipv6) hotPatch['ipv6'] = next.ipv6;
    if (next.logLevel !== cur.logLevel) hotPatch['log-level'] = next.logLevel;
    if (next.mode !== cur.mode) hotPatch.mode = next.mode;
    if (!Object.keys(hotPatch).length) return { ok: true, settings: next, restarted: false };
    let hotOk = false;
    try {
        const r = await apiRequest('PATCH', '/configs', hotPatch);
        hotOk = !!(r && r.ok);
        if (!hotOk) pushLogLine('配置热更新失败：' + ((r && r.error) || '未知错误'));
    } catch (e) { pushLogLine('配置热更新异常：' + ((e && e.message) || e)); }
    if (hotOk) {
        // 端口变了且系统代理 / 应用内代理开着：把代理改指向新端口
        if (next.mixedPort !== cur.mixedPort && next.systemProxy) {
            try { await setSystemProxy(true); } catch (e) {}
        }
        if (next.mixedPort !== cur.mixedPort && next.appProxy) {
            try { await applyAppProxyRules(next.mixedPort); } catch (e) {}
        }
        return { ok: true, settings: next, restarted: false, hot: true };
    }
    // 热更新失败 → 回退到重启内核
    const needRestart = (next.mixedPort !== cur.mixedPort || next.allowLan !== cur.allowLan || next.ipv6 !== cur.ipv6 || next.logLevel !== cur.logLevel);
    if (!needRestart) return { ok: false, error: '应用设置失败' };
    const wasProxy = next.systemProxy;
    if (wasProxy) { try { await setSystemProxy(false); } catch (e) {} }
    const r2 = await restartCore();
    if (wasProxy && r2 && r2.ok) { try { await setSystemProxy(true); } catch (e) {} }
    if (!r2 || !r2.ok) return { ok: false, error: (r2 && r2.error) || '重启内核失败' };
    return { ok: true, settings: next, restarted: true };
}

function shutdown() {
    shuttingDown = true;
    keepAlive = false;
    startedAt = 0;
    if (autoRestartTimer) { clearTimeout(autoRestartTimer); autoRestartTimer = null; }
    autoRestartFails = 0;
    try { restoreSystemProxySync(); } catch (e) {}
    try {
        const sEnd = loadSettings();
        if (sEnd.appProxy) { sEnd.appProxy = false; saveSettings(sEnd); }
    } catch (e) {}
    try { if (appProxyHook) appProxyHook(''); } catch (e) {}
    stopTrafficTimer();
    const p = proc;
    proc = null;
    controller = null;
    if (p) { try { p.kill(); } catch (e) {} }
}

module.exports = {
    setEmitter,
    setAppProxyHook,
    getStatus,
    resolveCore,
    setCoreFile,
    ensureCore,
    startCore,
    stopCore,
    restartCore,
    listProfiles,
    importProfileFile,
    addProfileUrl,
    updateProfileUrl,
    selectProfile,
    deleteProfile,
    getProxies,
    selectProxy,
    proxyDelay,
    getRules,
    setMode,
    closeConnection,
    closeAllConnections,
    setSystemProxy,
    setAppProxy,
    updateSettings,
    loadSettings,
    getLogs: () => logLines.slice(),
    shutdown
};
