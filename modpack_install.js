// Modrinth 整合包（.mrpack / 内含 modrinth.index.json 的 zip）解析与安装
// 负责：解析清单、校验路径安全、并发行下载（SHA1/SHA512 校验）、解压 overrides/client-overrides
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { readZip } = require('./forge_install');

function normalizeRelPath(p) {
    let s = String(p == null ? '' : p).replace(/\\/g, '/').trim();
    while (s.indexOf('./') === 0) s = s.slice(2);
    if (!s) throw new Error('文件路径为空');
    if (s.charAt(0) === '/' || /^[A-Za-z]:/.test(s)) throw new Error('非法绝对路径: ' + p);
    const parts = s.split('/');
    const out = [];
    for (let i = 0; i < parts.length; i++) {
        const seg = parts[i];
        if (!seg || seg === '.') continue;
        if (seg === '..') throw new Error('非法路径（包含 ..）: ' + p);
        out.push(seg);
    }
    if (!out.length) throw new Error('非法路径: ' + p);
    return out.join('/');
}

function safeJoin(rootDir, rel) {
    const root = path.resolve(rootDir);
    const cleanRel = normalizeRelPath(rel);
    const dest = path.resolve(root, cleanRel.split('/').join(path.sep));
    const rootWithSep = root.endsWith(path.sep) ? root : root + path.sep;
    if (dest !== root && dest.indexOf(rootWithSep) !== 0) throw new Error('路径越界: ' + rel);
    return dest;
}

function parseDependencies(dep) {
    const d = dep && typeof dep === 'object' ? dep : {};
    const mcVersion = String(d.minecraft == null ? '' : d.minecraft).trim();
    if (!mcVersion) throw new Error('整合包未指定 Minecraft 版本');
    let loader = 'vanilla';
    let loaderVersion = '';
    if (d['fabric-loader']) {
        loader = 'fabric';
        loaderVersion = String(d['fabric-loader']).trim();
    } else if (d['quilt-loader']) {
        loader = 'quilt';
        loaderVersion = String(d['quilt-loader']).trim();
    } else if (d.neoforge) {
        loader = 'neoforge';
        loaderVersion = String(d.neoforge).trim().replace(/^neoforge-/i, '');
    } else if (d.forge) {
        loader = 'forge';
        loaderVersion = String(d.forge).trim().replace(/^forge-/i, '');
    } else {
        const others = Object.keys(d).filter(function (k) { return k !== 'minecraft'; });
        if (others.length) throw new Error('不支持的加载器依赖: ' + others.join(', '));
    }
    return { mcVersion: mcVersion, loader: loader, loaderVersion: loaderVersion };
}

function parseModrinthPack(filePath) {
    if (!filePath || !fs.existsSync(filePath)) throw new Error('整合包文件不存在');
    const st = fs.statSync(filePath);
    if (!st.isFile()) throw new Error('整合包路径不是文件');
    let buf;
    try { buf = fs.readFileSync(filePath); }
    catch (e) { throw new Error('读取整合包失败: ' + ((e && e.message) || e)); }
    let zip;
    try { zip = readZip(buf); }
    catch (e) { throw new Error('不是有效的整合包压缩文件'); }
    const idxBuf = zip.read('modrinth.index.json');
    if (!idxBuf) throw new Error('不是 Modrinth 整合包（缺少 modrinth.index.json）');
    let idx;
    try { idx = JSON.parse(idxBuf.toString('utf8')); }
    catch (e) { throw new Error('modrinth.index.json 解析失败'); }
    if (!idx || typeof idx !== 'object') throw new Error('整合包清单格式不正确');
    if (idx.game !== 'minecraft') throw new Error('不是 Minecraft 整合包');
    const deps = parseDependencies(idx.dependencies);

    const files = [];
    const rawFiles = Array.isArray(idx.files) ? idx.files : [];
    for (let i = 0; i < rawFiles.length; i++) {
        const f = rawFiles[i];
        if (!f || typeof f !== 'object' || !f.path) continue;
        const env = (f.env && typeof f.env === 'object') ? f.env : {};
        if (String(env.client || '').toLowerCase() === 'unsupported') continue;
        const rel = normalizeRelPath(f.path);
        const downloads = Array.isArray(f.downloads) ? f.downloads.filter(function (u) { return typeof u === 'string' && /^https?:\/\//i.test(u); }) : [];
        const hashes = (f.hashes && typeof f.hashes === 'object') ? f.hashes : {};
        files.push({
            path: rel,
            downloads: downloads,
            sha1: String(hashes.sha1 || ''),
            sha512: String(hashes.sha512 || ''),
            fileSize: Number(f.fileSize || 0) || 0,
            env: env
        });
    }

    const overrides = [];
    const prefixes = ['overrides/', 'client-overrides/'];
    for (let pi = 0; pi < prefixes.length; pi++) {
        const prefix = prefixes[pi];
        let found = false;
        for (const name of zip.entries.keys()) {
            if (name.indexOf(prefix) === 0 && !name.endsWith('/')) { found = true; break; }
        }
        if (found) overrides.push(prefix);
    }

    const baseName = path.basename(filePath).replace(/\.(mrpack|zip)$/i, '');
    return {
        filePath: filePath,
        format: 'modrinth',
        name: String(idx.name || baseName || '整合包'),
        versionId: String(idx.versionId || ''),
        summary: String(idx.summary || ''),
        mcVersion: deps.mcVersion,
        loader: deps.loader,
        loaderVersion: deps.loaderVersion,
        files: files,
        overrides: overrides,
        fileCount: files.length
    };
}

function shaHex(filePath, algo) {
    return new Promise(function (resolve) {
        try {
            const h = crypto.createHash(algo);
            const s = fs.createReadStream(filePath);
            s.on('error', function () { resolve(''); });
            s.on('data', function (d) { h.update(d); });
            s.on('end', function () { resolve(h.digest('hex')); });
        } catch (e) { resolve(''); }
    });
}

async function verifyPackFile(filePath, f) {
    try {
        if (!fs.existsSync(filePath)) return false;
        const st = fs.statSync(filePath);
        if (!st.isFile() || st.size <= 0) return false;
        if (f.fileSize > 0 && st.size !== f.fileSize) return false;
        if (f.sha512) {
            const got = (await shaHex(filePath, 'sha512')).toLowerCase();
            if (!got || got !== f.sha512.toLowerCase()) return false;
            return true;
        }
        if (f.sha1) {
            const got = (await shaHex(filePath, 'sha1')).toLowerCase();
            if (!got || got !== f.sha1.toLowerCase()) return false;
            return true;
        }
        return true;
    } catch (e) { return false; }
}

function backupExisting(dest) {
    try {
        if (!fs.existsSync(dest)) return;
        let bak = dest + '.bak';
        let n = 1;
        while (fs.existsSync(bak)) { n++; bak = dest + '.bak' + n; }
        fs.renameSync(dest, bak);
    } catch (e) {}
}

async function installModrinthPack(ctx) {
    const info = ctx.info || parseModrinthPack(ctx.filePath);
    const root = path.resolve(ctx.versionDir);
    fs.mkdirSync(root, { recursive: true });
    const signal = ctx.signal || null;
    const aborted = function () { return !!(signal && signal.aborted); };
    const push = function (p) {
        try { if (typeof ctx.push === 'function') ctx.push(p); } catch (e) {}
    };
    const total = info.files.length;
    let completed = 0;
    let added = 0;
    let skipped = 0;
    const failed = [];
    const active = new Map();
    let lastEmit = 0;
    const emitDownload = function (force) {
        const now = Date.now();
        if (!force && now - lastEmit < 140) return;
        lastEmit = now;
        let sum = completed;
        active.forEach(function (v) { sum += Math.max(0, Math.min(1, (Number(v) || 0) / 100)); });
        const pct = total > 0 ? Math.min(90, Math.round((sum / total) * 90)) : 90;
        let curPath = '', curPct = 0;
        const it = active.entries().next();
        if (!it.done) { curPath = String(it.value[0]); curPct = Number(it.value[1]) || 0; }
        let cur = curPath ? curPath.split('/').pop() : '';
        let msg = '下载文件 ' + completed + '/' + total;
        if (cur) msg += ' · ' + cur;
        push({
            phase: 'download', name: info.name, percent: pct, done: completed, total: total, message: msg,
            moduleTitle: '下载整合包文件', modulePercent: total > 0 ? Math.round((completed / total) * 100) : 100,
            fileMessage: cur || '', filePercent: cur ? Math.max(0, Math.min(100, Math.round(curPct))) : 100
        });
    };

    push({ phase: 'prepare', name: info.name, percent: 2, done: 0, total: total, message: '准备下载 ' + total + ' 个文件...', moduleTitle: '准备安装', modulePercent: 0, fileMessage: '解析清单完成', filePercent: 100 });

    // ---- 1. 并发行下载 ----
    let cursor = 0;
    const workers = Math.max(1, Math.min(8, total));
    const runner = async function () {
        while (true) {
            if (aborted()) return;
            const idx = cursor++;
            if (idx >= total) return;
            const f = info.files[idx];
            let dest;
            try { dest = safeJoin(root, f.path); }
            catch (e) { failed.push(f.path + '（非法路径）'); completed++; emitDownload(true); continue; }
            if (await verifyPackFile(dest, f)) {
                skipped++;
                completed++;
                emitDownload(true);
                continue;
            }
            try { fs.mkdirSync(path.dirname(dest), { recursive: true }); } catch (e) {}
            if (fs.existsSync(dest)) backupExisting(dest);
            let ok = false;
            let lastErr = '';
            for (let ui = 0; ui < f.downloads.length; ui++) {
                if (aborted()) break;
                const url = f.downloads[ui];
                if (!/^https?:\/\//i.test(url)) continue;
                active.set(f.path, 0);
                emitDownload(true);
                let r = null;
                try {
                    r = await ctx.mcDownloadStream(url, dest, function (p) { active.set(f.path, p); emitDownload(false); }, f.path, signal, 120000);
                } catch (e) { r = { ok: false, error: (e && e.message) || String(e) }; }
                active.delete(f.path);
                if (r && r.ok) {
                    const good = await verifyPackFile(dest, f);
                    if (good) { ok = true; break; }
                    lastErr = '哈希校验失败';
                } else {
                    lastErr = (r && r.error) || '下载失败';
                }
                try { if (fs.existsSync(dest)) fs.unlinkSync(dest); } catch (e) {}
                if (aborted()) break;
            }
            if (aborted()) return;
            if (ok) { added++; completed++; }
            else { failed.push(f.path + '（' + (lastErr || '无可用下载源') + '）'); completed++; }
            emitDownload(true);
        }
    };
    const jobs = [];
    for (let i = 0; i < workers; i++) jobs.push(runner());
    await Promise.all(jobs);

    if (aborted()) {
        push({ phase: 'done', name: info.name, ok: false, aborted: true, percent: Math.round((completed / Math.max(1, total)) * 90), done: completed, total: total, added: added, skipped: skipped, overrides: 0, failed: failed.slice(0, 10), message: '已取消' });
        return { ok: false, aborted: true, msg: '已取消', added: added, skipped: skipped, failed: failed, total: total };
    }

    // ---- 2. 解压 overrides / client-overrides ----
    let extCount = 0;
    const zip = readZip(fs.readFileSync(ctx.filePath));
    const overrideList = [];
    const prefixes = info.overrides && info.overrides.length ? info.overrides : ['overrides/', 'client-overrides/'];
    for (let pi = 0; pi < prefixes.length; pi++) {
        const prefix = prefixes[pi];
        for (const name of zip.entries.keys()) {
            if (name.indexOf(prefix) !== 0 || name.endsWith('/')) continue;
            overrideList.push({ name: name, prefix: prefix });
        }
    }
    if (overrideList.length) {
        for (let i = 0; i < overrideList.length; i++) {
            if (aborted()) break;
            const item = overrideList[i];
            const relRaw = item.name.slice(item.prefix.length);
            let dest = '';
            try { dest = safeJoin(root, relRaw); } catch (e) { continue; }
            const data = zip.read(item.name);
            if (!data) continue;
            try {
                fs.mkdirSync(path.dirname(dest), { recursive: true });
                fs.writeFileSync(dest, data);
                extCount++;
            } catch (e) {
                failed.push(relRaw + '（写入失败）');
            }
            if (i % 8 === 0 || i === overrideList.length - 1) {
                const pct = 90 + Math.round(((i + 1) / overrideList.length) * 9);
                push({
                    phase: 'extract', name: info.name, percent: pct, done: completed, total: total,
                    message: '应用覆盖文件 ' + (i + 1) + '/' + overrideList.length + ' · ' + relRaw.split('/').pop(),
                    moduleTitle: '应用覆盖文件', modulePercent: Math.round(((i + 1) / overrideList.length) * 100),
                    fileMessage: relRaw.split('/').pop(), filePercent: 100
                });
            }
        }
    }
    if (aborted()) {
        push({ phase: 'done', name: info.name, ok: false, aborted: true, percent: 90, done: completed, total: total, added: added, skipped: skipped, overrides: extCount, failed: failed.slice(0, 10), message: '已取消' });
        return { ok: false, aborted: true, msg: '已取消', added: added, skipped: skipped, failed: failed, total: total };
    }
    const ok = failed.length === 0;
    const msg = ok
        ? ('安装完成：下载 ' + added + ' 个文件，跳过 ' + skipped + ' 个已存在文件，覆盖 ' + extCount + ' 个文件')
        : ('部分失败：' + failed.length + ' 个文件失败（' + failed.slice(0, 3).join('；') + '）');
    push({ phase: 'done', name: info.name, ok: ok, aborted: false, percent: 100, done: completed, total: total, added: added, skipped: skipped, overrides: extCount, failed: failed.slice(0, 10), versionDir: root, message: msg });
    return { ok: ok, added: added, skipped: skipped, overrides: extCount, failed: failed, total: total, msg: msg };
}

module.exports = { parseModrinthPack: parseModrinthPack, installModrinthPack: installModrinthPack, normalizeRelPath: normalizeRelPath };
