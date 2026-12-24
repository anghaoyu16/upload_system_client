// Forge 安装模块：解析 Forge installer.jar 内的 install_profile.json，
// 下载依赖并执行 processors（现代 Forge 1.13+），或直接套用 version.json（旧式 spec 0）。
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawn } = require('child_process');

const MAVEN_BASES = [
    'https://maven.minecraftforge.net/',
    'https://bmclapi2.bangbang93.com/maven/',
    'https://maven.aliyun.com/repository/public/',
    'https://libraries.minecraft.net/'
];

// ---------- 极简 ZIP 读取（不依赖系统 tar/unzip） ----------
function readZip(buf) {
    let eocd = -1;
    const minPos = Math.max(0, buf.length - 22 - 65535);
    for (let i = buf.length - 22; i >= minPos; i--) {
        if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('不是有效的 ZIP 文件');
    const total = buf.readUInt16LE(eocd + 10);
    let off = buf.readUInt32LE(eocd + 16);
    const entries = new Map();
    for (let n = 0; n < total; n++) {
        if (off + 46 > buf.length || buf.readUInt32LE(off) !== 0x02014b50) break;
        const method = buf.readUInt16LE(off + 10);
        const compSize = buf.readUInt32LE(off + 20);
        const size = buf.readUInt32LE(off + 24);
        const fnLen = buf.readUInt16LE(off + 28);
        const exLen = buf.readUInt16LE(off + 30);
        const cmLen = buf.readUInt16LE(off + 32);
        const lho = buf.readUInt32LE(off + 42);
        const flag = buf.readUInt16LE(off + 8);
        const nameBuf = buf.slice(off + 46, off + 46 + fnLen);
        let nm;
        if (flag & 0x800) {
            nm = nameBuf.toString('utf8');
        } else {
            try { nm = new TextDecoder('utf-8', { fatal: true }).decode(nameBuf); }
            catch (e) { try { nm = new TextDecoder('gbk').decode(nameBuf); } catch (e2) { nm = nameBuf.toString('utf8'); } }
        }
        nm = nm.replace(/\\/g, '/');
        entries.set(nm, { method: method, compSize: compSize, size: size, lho: lho });
        off += 46 + fnLen + exLen + cmLen;
    }
    function readEntry(name) {
        let e = entries.get(name);
        let realName = name;
        if (!e) {
            const low = String(name).toLowerCase();
            for (const k of entries.keys()) {
                if (k.toLowerCase() === low) { e = entries.get(k); realName = k; break; }
            }
        }
        if (!e) return null;
        const lo = e.lho;
        if (lo + 30 > buf.length || buf.readUInt32LE(lo) !== 0x04034b50) throw new Error('ZIP 条目标头损坏: ' + realName);
        const fnLen = buf.readUInt16LE(lo + 26);
        const exLen = buf.readUInt16LE(lo + 28);
        const start = lo + 30 + fnLen + exLen;
        const raw = buf.slice(start, start + e.compSize);
        if (e.method === 0) return raw;
        if (e.method === 8) return zlib.inflateRawSync(raw);
        throw new Error('不支持的 ZIP 压缩方式(' + e.method + '): ' + realName);
    }
    return { entries: entries, read: readEntry };
}

function readMainClass(jarPath) {
    try {
        const zb = readZip(fs.readFileSync(jarPath));
        const mf = zb.read('META-INF/MANIFEST.MF');
        if (!mf) return '';
        const lines = mf.toString('utf8').replace(/\r\n/g, '\n').split('\n');
        const attrs = {};
        let curKey = '', curVal = '';
        for (let i = 0; i < lines.length; i++) {
            const ln = lines[i];
            if (ln.charAt(0) === ' ') { curVal += ln.slice(1); continue; }
            if (curKey) attrs[curKey] = curVal;
            const ci = ln.indexOf(':');
            if (ci < 0) { curKey = ''; curVal = ''; continue; }
            curKey = ln.slice(0, ci).trim();
            curVal = ln.slice(ci + 1).trim();
        }
        if (curKey) attrs[curKey] = curVal;
        return attrs['Main-Class'] || '';
    } catch (e) {
        console.warn('[forge-install] 读取 Main-Class 失败:', path.basename(jarPath), e && e.message);
        return '';
    }
}

// ---------- Maven 坐标与数据模板 ----------
function parseCoord(coord) {
    let s = String(coord || '').trim().replace(/^\[/, '').replace(/\]$/, '');
    let ext = 'jar';
    const at = s.lastIndexOf('@');
    if (at >= 0) { ext = s.slice(at + 1) || 'jar'; s = s.slice(0, at); }
    const p = s.split(':');
    if (p.length < 3) throw new Error('无效的 Maven 坐标: ' + coord);
    return { group: p[0], artifact: p[1], version: p[2], classifier: p[3] || '', ext: ext };
}
function coordRel(c) {
    return c.group.replace(/\./g, '/') + '/' + c.artifact + '/' + c.version + '/' + c.artifact + '-' + c.version + (c.classifier ? '-' + c.classifier : '') + '.' + c.ext;
}
function parseTemplate(val) {
    const s = String(val == null ? '' : val).trim();
    if (s.length >= 2 && s.charAt(0) === "'" && s.charAt(s.length - 1) === "'") return { type: 'literal', value: s.slice(1, -1) };
    if (s.charAt(0) === '[' && s.charAt(s.length - 1) === ']') {
        const c = parseCoord(s);
        return { type: 'maven', coord: c, rel: coordRel(c) };
    }
    if (s.charAt(0) === '/') return { type: 'installer', entry: s.replace(/^\/+/, ''), value: s };
    return { type: 'literal', value: s };
}

function cmpVer(a, b) {
    const pa = String(a).replace(/-.*$/, '').split('.').map(Number);
    const pb = String(b).replace(/-.*$/, '').split('.').map(Number);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const x = pa[i] || 0, y = pb[i] || 0;
        if (x !== y) return x > y ? 1 : -1;
    }
    return 0;
}

async function fetchText(urls) {
    let lastErr = '';
    for (let i = 0; i < urls.length; i++) {
        try {
            const r = await fetch(urls[i], { headers: { 'User-Agent': 'nulauncher/1.0' }, signal: AbortSignal.timeout(15000) });
            if (r.ok) return await r.text();
            lastErr = 'HTTP ' + r.status;
        } catch (e) { lastErr = (e && e.message) || String(e); }
    }
    throw new Error('请求失败：' + lastErr);
}

async function pickForgeVersion(ctx, gameVersion, loaderVersion) {
    let mVersions = [];
    try {
        const xml = await fetchText([
            'https://maven.minecraftforge.net/net/minecraftforge/forge/maven-metadata.xml',
            'https://bmclapi2.bangbang93.com/maven/net/minecraftforge/forge/maven-metadata.xml'
        ]);
        const re = /<version>([^<]+)<\/version>/g;
        let m;
        while ((m = re.exec(xml))) {
            const v = m[1];
            if (v.indexOf(gameVersion + '-') === 0) mVersions.push(v);
        }
    } catch (e) {
        console.warn('[forge-install] 版本列表获取失败，尝试按输入版本直连:', (e && e.message) || e);
    }
    const lv = String(loaderVersion || '').trim();
    if (lv) {
        if (mVersions.indexOf(lv) >= 0) return lv;
        const cand = lv.indexOf(gameVersion + '-') === 0 ? lv : (gameVersion + '-' + lv);
        if (!mVersions.length || mVersions.indexOf(cand) >= 0) return cand;
        throw new Error('Forge 无 ' + gameVersion + ' 的版本 ' + lv);
    }
    if (!mVersions.length) throw new Error('Forge 无 ' + gameVersion + ' 的可用版本（网络异常或源不可用）');
    let best = '';
    for (let i = 0; i < mVersions.length; i++) {
        const suf = mVersions[i].slice(gameVersion.length + 1);
        if (!best || cmpVer(suf, best) > 0) best = suf;
    }
    return gameVersion + '-' + best;
}

function normLib(lib) {
    // 注意：downloads.artifact 有 path 但没有 url 的库是安装器产物（如新版 Forge 的 :client jar），
    // 不能伪造 maven 下载地址，它由 processors 生成、之后仅本地校验
    return lib;
}

function normLegacyForgeLib(lib, forgeFull) {
    if (lib && typeof lib === 'object' && /^net\.minecraftforge:forge:/.test(String(lib.name || ''))) {
        const art = (lib.downloads && lib.downloads.artifact) || {};
        const rel = art.path || ('net/minecraftforge/forge/' + forgeFull + '/forge-' + forgeFull + '.jar');
        const out = Object.assign({}, lib);
        out.downloads = Object.assign({}, lib.downloads, {
            artifact: {
                path: rel,
                url: 'https://maven.minecraftforge.net/net/minecraftforge/forge/' + forgeFull + '/forge-' + forgeFull + '-universal.jar',
                sha1: art.sha1 || '',
                size: art.size || 0
            }
        });
        return out;
    }
    return normLib(lib);
}

function mergeLibs(arrays, mapper) {
    const out = [];
    const seen = new Set();
    for (let ai = 0; ai < arrays.length; ai++) {
        const src = Array.isArray(arrays[ai]) ? arrays[ai] : [];
        for (let i = 0; i < src.length; i++) {
            let l = src[i];
            if (!l || typeof l !== 'object') continue;
            if (mapper) l = mapper(l);
            const art = l.downloads && l.downloads.artifact;
            const key = (l.name || '') + '|' + ((art && art.path) || '');
            if (!l.name && !(art && art.path)) continue;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push(l);
        }
    }
    return out;
}

function sha1File(p) {
    return new Promise(function (resolve) {
        try {
            const h = crypto.createHash('sha1');
            const s = fs.createReadStream(p);
            s.on('error', function () { resolve(''); });
            s.on('data', function (d) { h.update(d); });
            s.on('end', function () { resolve(h.digest('hex')); });
        } catch (e) { resolve(''); }
    });
}

async function findJava(ctx) {
    const jh = process.env.JAVA_HOME || process.env.JRE_HOME || '';
    if (jh && fs.existsSync(path.join(jh, 'bin', 'java.exe'))) return path.join(jh, 'bin', 'java.exe');
    try {
        if (typeof ctx.mcScanJavaFromRegistry === 'function') {
            const jl = await ctx.mcScanJavaFromRegistry();
            if (jl && jl.length && jl[0].home) return path.join(jl[0].home, 'bin', 'java.exe');
        }
    } catch (e) {}
    return 'java';
}

function runProcessor(javaBin, cp, mainClass, args, cwd, abortSig) {
    return new Promise(function (resolve, reject) {
        let child;
        try {
            child = spawn(javaBin, ['-cp', cp, mainClass].concat(args), { cwd: cwd, windowsHide: true });
        } catch (e) { reject(e); return; }
        let outTail = '', errTail = '', done = false;
        const finish = function (err) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            if (abortSig) { try { abortSig.removeEventListener('abort', onAbort); } catch (e) {} }
            if (err) reject(err); else resolve({ out: outTail, err: errTail });
        };
        const onAbort = function () {
            try { child.kill(); } catch (e) {}
            finish(new Error('已取消'));
        };
        const timer = setTimeout(function () {
            try { child.kill(); } catch (e) {}
            finish(new Error('处理器执行超时(300s)'));
        }, 300000);
        if (abortSig) {
            if (abortSig.aborted) { onAbort(); return; }
            abortSig.addEventListener('abort', onAbort, { once: true });
        }
        if (child.stdout) child.stdout.on('data', function (d) {
            const s = String(d);
            outTail = (outTail + s).slice(-3000);
            if (s.trim()) console.log('[forge-proc]', s.trim().slice(0, 400));
        });
        if (child.stderr) child.stderr.on('data', function (d) {
            const s = String(d);
            errTail = (errTail + s).slice(-4000);
            if (s.trim()) console.error('[forge-proc:err]', s.trim().slice(0, 400));
        });
        child.on('error', function (e) { finish(e); });
        child.on('close', function (code) {
            if (code === 0) { finish(null); return; }
            const tail = (errTail || outTail || '').trim().slice(-600);
            finish(new Error('退出码 ' + code + (tail ? '：' + tail : '')));
        });
    });
}

function buildMergedVersion(ctx, forgeJson, runtimeLibs, legacy) {
    const cfg = ctx.vanillaCfg || {};
    const merged = Object.assign({}, forgeJson);
    delete merged.inheritsFrom;
    delete merged._comment_;
    merged.id = ctx.name;
    merged.type = forgeJson.type || cfg.type || 'release';
    merged.mainClass = forgeJson.mainClass || cfg.mainClass;
    const vArgs = (cfg.arguments && typeof cfg.arguments === 'object') ? cfg.arguments : {};
    const fArgs = (forgeJson.arguments && typeof forgeJson.arguments === 'object') ? forgeJson.arguments : {};
    const game = [].concat(Array.isArray(vArgs.game) ? vArgs.game : [], Array.isArray(fArgs.game) ? fArgs.game : []);
    const jvm = [].concat(Array.isArray(vArgs.jvm) ? vArgs.jvm : [], Array.isArray(fArgs.jvm) ? fArgs.jvm : []);
    if (legacy) {
        const margs = forgeJson.minecraftArguments || cfg.minecraftArguments || '';
        if (margs) merged.minecraftArguments = margs;
        if (game.length || jvm.length) merged.arguments = { game: game, jvm: jvm };
        else { delete merged.arguments; }
    } else {
        merged.arguments = { game: game, jvm: jvm };
        if (cfg.minecraftArguments && !game.length) merged.minecraftArguments = cfg.minecraftArguments;
    }
    if (cfg.assetIndex) merged.assetIndex = cfg.assetIndex;
    if (cfg.assets) merged.assets = cfg.assets;
    if (cfg.javaVersion) merged.javaVersion = cfg.javaVersion;
    if (cfg.logging) merged.logging = cfg.logging;
    merged.libraries = runtimeLibs;
    return merged;
}

async function installForge(ctx) {
    const gameVersion = ctx.gameVersion;
    const folderPath = ctx.folderPath;
    const versionsRoot = ctx.versionsRoot;
    const librariesRoot = ctx.librariesRoot;
    const prog = ctx.prog;
    const abortSignal = ctx.abortSignal || null;
    const aborted = function () { return !!(abortSignal && abortSignal.aborted); };
    const tmpDir = path.join(versionsRoot, '.forge-tmp');
    fs.mkdirSync(tmpDir, { recursive: true });
    const cleanTmp = function () { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {} };

    prog.stage('配置 Forge', 10, '获取版本信息');
    const forgeFull = await pickForgeVersion(ctx, gameVersion, ctx.loaderVersion);
    console.log('[forge-install] gameVersion=' + gameVersion + ' -> Forge ' + forgeFull);
    const installerRel = 'net/minecraftforge/forge/' + forgeFull + '/forge-' + forgeFull + '-installer.jar';
    const installerFile = path.join(tmpDir, 'forge-installer.jar');
    const instSrcs = MAVEN_BASES.map(function (b) { return b + installerRel; });
    prog.file('forge-' + forgeFull + '-installer.jar', 0);
    const idl = await ctx.mcRaceDownloadStream(instSrcs, installerFile, function (p) {
        prog.file('forge-installer.jar', p);
        prog.module(Math.round(p * 0.35), '下载安装器 ' + p + '%');
    }, 'forge-installer.jar', abortSignal);
    if (!idl || !idl.ok || !fs.existsSync(installerFile) || fs.statSync(installerFile).size < 10000) {
        cleanTmp();
        throw new Error('Forge 安装器下载失败：' + ((idl && idl.error) || '未知错误'));
    }
    prog.module(35, '解析安装配置');
    const zip = readZip(fs.readFileSync(installerFile));
    const profRaw = zip.read('install_profile.json');
    if (!profRaw) { cleanTmp(); throw new Error('Forge 安装器缺少 install_profile.json'); }
    const profile = JSON.parse(profRaw.toString('utf8'));
    let forgeJson = null;
    const vjsonRaw = zip.read('version.json');
    if (vjsonRaw) {
        try { forgeJson = JSON.parse(vjsonRaw.toString('utf8')); } catch (e) { forgeJson = null; }
    }
    if (!forgeJson && profile.versionInfo) forgeJson = profile.versionInfo;
    if (!forgeJson && profile.json && typeof profile.json === 'object' && profile.json.libraries) forgeJson = profile.json;

    const runtimeLibsBase = forgeJson
        ? mergeLibs([ctx.vanillaCfg && ctx.vanillaCfg.libraries, forgeJson.libraries])
        : mergeLibs([ctx.vanillaCfg && ctx.vanillaCfg.libraries]);

    // ===== 旧式安装器（无 processors，spec 0）：直接用 version.json =====
    const procsAll = Array.isArray(profile.processors) ? profile.processors : [];
    if (!procsAll.length) {
        if (!forgeJson) { cleanTmp(); throw new Error('该 Forge 版本的安装格式暂不支持（缺少 version.json）'); }
        const legacyLibs = mergeLibs([ctx.vanillaCfg && ctx.vanillaCfg.libraries, forgeJson.libraries], function (l) { return normLegacyForgeLib(l, forgeFull); });
        prog.module(60, '下载库文件');
        await ctx.downloadLibsConcurrent(legacyLibs);
        if (ctx.failLibs && ctx.failLibs.length) {
            cleanTmp();
            throw new Error('Forge 依赖下载失败：' + ctx.failLibs.slice(0, 3).join('；'));
        }
        const merged = buildMergedVersion(ctx, forgeJson, legacyLibs, true);
        fs.writeFileSync(ctx.jsonPath, JSON.stringify(merged));
        console.log('[forge-install] 旧式安装完成，库=' + legacyLibs.length);
        cleanTmp();
        return { ok: true, legacy: true, forgeFull: forgeFull };
    }

    // ===== 现代 Forge（spec 1，processors） =====
    if (!forgeJson) { cleanTmp(); throw new Error('Forge 安装器缺少 version.json'); }
    const vanillaLibs = Array.isArray(ctx.vanillaCfg && ctx.vanillaCfg.libraries) ? ctx.vanillaCfg.libraries : [];
    const runtimeLibs = mergeLibs([vanillaLibs, forgeJson.libraries], normLib);
    const installLibs = mergeLibs([profile.libraries], normLib);
    const downloadAll = mergeLibs([runtimeLibs, installLibs]).filter(function (l) {
        const art = l && l.downloads && l.downloads.artifact;
        return !(art && art.path && !art.url);
    });
    console.log('[forge-install] 运行时库=' + runtimeLibs.length + ' 安装库=' + installLibs.length + ' 待下载=' + downloadAll.length);
    prog.module(45, '下载依赖库');
    await ctx.downloadLibsConcurrent(downloadAll);
    if (aborted()) { cleanTmp(); throw new Error('已取消'); }
    if (ctx.failLibs && ctx.failLibs.length) {
        cleanTmp();
        throw new Error('Forge 依赖下载失败：' + ctx.failLibs.slice(0, 3).join('；'));
    }

    // ---- 数据模板与解析 ----
    const dataDefs = {};
    if (profile.data && typeof profile.data === 'object') {
        const dk = Object.keys(profile.data);
        for (let i = 0; i < dk.length; i++) {
            const k = dk[i];
            const dv = profile.data[k];
            let raw = dv;
            if (dv && typeof dv === 'object') raw = (dv.client !== undefined ? dv.client : (dv.server !== undefined ? dv.server : ''));
            dataDefs[k] = parseTemplate(raw);
        }
    }
    const produced = new Set();
    const builtins = {
        MINECRAFT_JAR: ctx.jarPath,
        MINECRAFT_VERSION: gameVersion,
        LIBRARY_DIR: librariesRoot,
        ROOT: folderPath,
        SIDE: 'client',
        INSTALLER: installerFile
    };
    const ensureMaven = async function (coordObj, rel) {
        const dest = path.join(librariesRoot, rel);
        try { if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return dest; } catch (e) {}
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        let lastErr = '';
        for (let bi = 0; bi < MAVEN_BASES.length; bi++) {
            if (aborted()) throw new Error('已取消');
            const url = MAVEN_BASES[bi] + rel;
            try {
                const r = await ctx.mcDownloadStream(url, dest, function (p) { try { prog.file(rel.split('/').pop(), p); } catch (e) {} }, rel, abortSignal, 120000);
                if (r && r.ok) {
                    let sz = 0;
                    try { sz = fs.statSync(dest).size; } catch (e) {}
                    if (sz > 0) { console.log('[forge-install] 数据文件下载成功:', rel, sz, 'bytes'); return dest; }
                }
                lastErr = (r && r.error) || '空文件';
            } catch (e) { lastErr = (e && e.message) || String(e); }
            try { if (fs.existsSync(dest)) fs.unlinkSync(dest); } catch (e) {}
        }
        throw new Error('数据文件下载失败 ' + rel + '：' + lastErr);
    };
    const resolveDataValue = async function (key, forOutput) {
        const def = dataDefs[key];
        if (!def) throw new Error('安装配置缺少数据项: ' + key);
        if (def.type === 'literal') return def.value;
        if (def.type === 'maven') {
            const dest = path.join(librariesRoot, def.rel);
            if (forOutput) {
                try { fs.mkdirSync(path.dirname(dest), { recursive: true }); } catch (e) {}
                return dest;
            }
            let ok = false;
            try { ok = fs.existsSync(dest) && fs.statSync(dest).size > 0; } catch (e) {}
            if (!ok) {
                if (produced.has(key)) throw new Error('上一步未生成所需文件: ' + key + ' (' + def.rel + ')');
                await ensureMaven(def.coord, def.rel);
            }
            return dest;
        }
        if (def.type === 'installer') {
            const dest = path.join(tmpDir, def.entry.replace(/\//g, path.sep));
            if (!fs.existsSync(dest)) {
                const buf = zip.read(def.entry);
                if (!buf) throw new Error('安装器内缺少文件: ' + def.entry);
                fs.mkdirSync(path.dirname(dest), { recursive: true });
                fs.writeFileSync(dest, buf);
            }
            return dest;
        }
        return String(def.value || '');
    };
    const resolveArgStr = async function (s, treatAllDataAsOutput) {
        let out = String(s);
        // 内联 Maven 坐标 [g:a:v(:cls)(@ext)]
        const inlineRe = /\[([A-Za-z0-9_.\-]+:[A-Za-z0-9_.\-]+:[^\[\]\s]+)\]/g;
        const inlines = [];
        let im;
        while ((im = inlineRe.exec(out))) inlines.push(im[0]);
        for (let i = 0; i < inlines.length; i++) {
            const tok = inlines[i];
            const c = parseCoord(tok);
            const rel = coordRel(c);
            const p = await ensureMaven(c, rel);
            out = out.split(tok).join(p);
        }
        // {KEY}
        const keyRe = /\{([A-Za-z0-9_]+)\}/g;
        const keys = [];
        let km;
        while ((km = keyRe.exec(out))) keys.push(km[1]);
        for (let i = 0; i < keys.length; i++) {
            const k = keys[i];
            let val;
            if (Object.prototype.hasOwnProperty.call(builtins, k)) val = builtins[k];
            else if (treatAllDataAsOutput && dataDefs[k]) val = await resolveDataValue(k, true);
            else val = await resolveDataValue(k, false);
            out = out.split('{' + k + '}').join(String(val));
        }
        return out;
    };
    const ensureCoordPath = async function (coordStr) {
        const c = parseCoord(coordStr);
        return await ensureMaven(c, coordRel(c));
    };

    // ---- 执行 processors ----
    const procs = procsAll.filter(function (pr) {
        if (!pr || !pr.jar) return false;
        const sides = Array.isArray(pr.sides) && pr.sides.length ? pr.sides : null;
        return !sides || sides.indexOf('client') >= 0 || sides.indexOf('*') >= 0;
    });
    prog.stage('执行 Forge 安装器', 5, '0/' + procs.length + ' 个处理器');
    const javaBin = await findJava(ctx);
    console.log('[forge-install] java:', javaBin, '| 处理器数:', procs.length);
    for (let i = 0; i < procs.length; i++) {
        if (aborted()) { cleanTmp(); throw new Error('已取消'); }
        const pr = procs[i];
        const outFlagPrev = { '--output': 1, '--slim': 1, '--extra': 1 };
        const rawArgs = Array.isArray(pr.args) ? pr.args : [];
        const args = [];
        for (let ai = 0; ai < rawArgs.length; ai++) {
            const outArg = ai > 0 && !!outFlagPrev[String(rawArgs[ai - 1])];
            const a = await resolveArgStr(String(rawArgs[ai]), outArg);
            args.push(a);
        }
        const procJar = await ensureCoordPath(pr.jar);
        const cpList = [procJar];
        const cpCoords = Array.isArray(pr.classpath) ? pr.classpath : [];
        for (let ci = 0; ci < cpCoords.length; ci++) {
            const p = await ensureCoordPath(cpCoords[ci]);
            if (p && cpList.indexOf(p) < 0) cpList.push(p);
        }
        const mainClass = pr.main || readMainClass(procJar);
        if (!mainClass) { cleanTmp(); throw new Error('处理器缺少 Main-Class: ' + pr.jar); }
        let taskLabel = String(pr.jar).split(':')[1] || 'processor';
        const ti = args.indexOf('--task');
        if (ti >= 0 && args[ti + 1]) taskLabel = String(args[ti + 1]);
        prog.module(Math.round((i / Math.max(1, procs.length)) * 100), (i + 1) + '/' + procs.length + ' · ' + taskLabel);
        prog.file(taskLabel, 0);
        console.log('[forge-install] (' + (i + 1) + '/' + procs.length + ') 执行 ' + pr.jar + ' -> ' + mainClass);
        console.log('[forge-install] args: ' + args.join(' '));
        try {
            await runProcessor(javaBin, cpList.join(path.delimiter), mainClass, args, folderPath, abortSignal);
        } catch (pe) {
            cleanTmp();
            throw new Error('处理器 ' + taskLabel + ' 执行失败：' + ((pe && pe.message) || pe));
        }
        // 标记输出 & 校验 outputs SHA1
        if (pr.outputs && typeof pr.outputs === 'object') {
            const oks = Object.keys(pr.outputs);
            for (let oi = 0; oi < oks.length; oi++) produced.add(String(oks[oi]).replace(/[{}]/g, ''));
            for (let oi = 0; oi < oks.length; oi++) {
                const key = String(oks[oi]).replace(/[{}]/g, '');
                const outPath = await resolveDataValue(key, true);
                if (!fs.existsSync(outPath) || fs.statSync(outPath).size <= 0) {
                    cleanTmp();
                    throw new Error('处理器未生成输出文件: ' + key);
                }
                const shaTpl = String(pr.outputs[oks[oi]] || '').trim();
                const sm = /^\{([A-Za-z0-9_]+)\}$/.exec(shaTpl);
                if (sm && dataDefs[sm[1]] && dataDefs[sm[1]].type === 'literal') {
                    const exp = String(dataDefs[sm[1]].value || '').toLowerCase();
                    if (exp) {
                        const got = (await sha1File(outPath)).toLowerCase();
                        if (got !== exp) {
                            cleanTmp();
                            throw new Error('输出文件校验失败: ' + key + '（SHA1 不符）');
                        }
                    }
                }
            }
        }
        prog.module(Math.round(((i + 1) / Math.max(1, procs.length)) * 100), (i + 1) + '/' + procs.length + ' · ' + taskLabel);
        prog.file(taskLabel, 100);
    }

    // ---- 收集 patched client jar 并写入版本 json ----
    // 校验版本 JSON 中所有本地产物库（如新版 Forge 的 net.minecraftforge:forge:<ver>:client）
    const localOnlyLibs = runtimeLibs.filter(function (l) {
        const art = l && l.downloads && l.downloads.artifact;
        return !!(art && art.path && !art.url);
    });
    for (let li = 0; li < localOnlyLibs.length; li++) {
        const ll = localOnlyLibs[li];
        const lp = path.join(librariesRoot, ll.downloads.artifact.path);
        let good = false;
        try { good = await ctx.mcVerifyFile(lp, ll.downloads.artifact.size, ll.downloads.artifact.sha1); } catch (e) { good = false; }
        if (!good) {
            cleanTmp();
            throw new Error('安装器产物缺失或校验失败：' + ll.name);
        }
        console.log('[forge-install] 本地库校验通过:', ll.name);
    }
    let patchedPath = '';
    try { patchedPath = await resolveDataValue('PATCHED', true); } catch (e) { patchedPath = ''; }
    if (!patchedPath || !fs.existsSync(patchedPath) || fs.statSync(patchedPath).size <= 0) {
        cleanTmp();
        throw new Error('Forge 补丁客户端 jar 未生成（PATCHED 缺失）');
    }
    const patchedRel = path.relative(librariesRoot, patchedPath).replace(/\\/g, '/');
    // 与官方安装器一致：versions/<id>/ 下不生成 jar，patched client 只保留在 libraries 中，
    // 由 FML（BootstrapLauncher）通过 -DlibraryDirectory 按 Maven 坐标自行定位；不放进类路径避免重复类。
    const merged = buildMergedVersion(ctx, forgeJson, runtimeLibs, false);
    fs.writeFileSync(ctx.jsonPath, JSON.stringify(merged));
    console.log('[forge-install] 完成: patched=' + patchedRel + ' 运行时库=' + runtimeLibs.length);
    cleanTmp();
    return { ok: true, legacy: false, forgeFull: forgeFull, patchedRel: patchedRel };
}

module.exports = { installForge: installForge, readZip: readZip, parseCoord: parseCoord, coordRel: coordRel };
