// 作业上传系统 - 压缩包转换 / 多文件打包（内置 7za.exe + node-unrar-js 解压 rar + zstd-codec 支持 zstd）
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const iconv = require('iconv-lite');

const PACK_TARGETS = ['zip', '7z', 'tar', 'tar.gz', 'tar.xz', 'tar.bz2', 'tar.zst', 'gz', 'bz2', 'xz', 'zst'];
const STREAM_TARGETS = ['gz', 'bz2', 'xz', 'zst'];
const ARCHIVE_KINDS = ['zip', '7z', 'rar', 'tar', 'tar.gz', 'tar.xz', 'tar.bz2', 'tar.zst', 'gz', 'bz2', 'xz', 'zst', 'lzma', 'lzma86', 'cab', 'zipx', 'split'];
const ZIP_ALIASES = ['jar', 'war', 'apk', 'xpi', 'ipa', 'odt', 'ods', 'epub', 'appx', 'ear', 'aar'];
const ARCHIVE_SUFFIX = {
    'zip': '.zip', '7z': '.7z', 'rar': '.rar', 'tar': '.tar',
    'tar.gz': '.tar.gz', 'tar.xz': '.tar.xz', 'tar.bz2': '.tar.bz2', 'tar.zst': '.tar.zst',
    'gz': '.gz', 'bz2': '.bz2', 'xz': '.xz', 'zst': '.zst', 'lzma': '.lzma', 'lzma86': '.lzma86', 'cab': '.cab', 'zipx': '.zipx', 'split': '.001'
};

function archiveKindFromName(name) {
    const low = String(name || '').toLowerCase();
    if (low.endsWith('.tar.gz') || low.endsWith('.tgz')) return 'tar.gz';
    if (low.endsWith('.tar.xz') || low.endsWith('.txz')) return 'tar.xz';
    if (low.endsWith('.tar.bz2') || low.endsWith('.tbz2') || low.endsWith('.tbz')) return 'tar.bz2';
    if (low.endsWith('.tar.zst') || low.endsWith('.tzst')) return 'tar.zst';
    if (low.endsWith('.tar')) return 'tar';
    const ext = low.lastIndexOf('.') >= 0 ? low.slice(low.lastIndexOf('.') + 1) : '';
    if (ext === '001') return 'split';
    if (ext === 'zip' || ZIP_ALIASES.indexOf(ext) >= 0) return 'zip';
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
function isArchiveKind(k) {
    return !!k && ARCHIVE_KINDS.indexOf(String(k).toLowerCase()) >= 0;
}
function archiveBaseName(name, kind) {
    const s = String(name || 'archive');
    const low = s.toLowerCase();
    if (kind === 'split' && low.endsWith('.001')) {
        let b = s.slice(0, -4);
        if (b.toLowerCase().endsWith('.zip')) b = b.slice(0, -4);
        return b || 'archive';
    }
    const sfx = ARCHIVE_SUFFIX[kind];
    if (sfx && low.endsWith(sfx)) {
        const b = s.slice(0, -sfx.length);
        return b || 'archive';
    }
    const i = s.lastIndexOf('.');
    return i > 0 ? s.slice(0, i) : s;
}
function tmpBase() {
    const base = process.env.FC_TMP_DIR || os.tmpdir();
    const dir = path.join(base, 'upload-system-convert');
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
    return dir;
}
function mkTmpDir(tag) {
    const d = path.join(tmpBase(), 'arc_' + tag + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8));
    fs.mkdirSync(d, { recursive: true });
    return d;
}
function rmDirQuiet(d) {
    try { if (d && fs.existsSync(d)) fs.rmSync(d, { recursive: true, force: true }); } catch (e) {}
}
function sevenZipPath() {
    const cands = [
        path.join(__dirname, '7za.exe'),
        path.join(__dirname, '..', '..', '7za.exe'),
        process.resourcesPath ? path.join(process.resourcesPath, '7za.exe') : '',
        process.execPath ? path.join(path.dirname(process.execPath), '7za.exe') : '',
        path.join(__dirname, 'node_modules', '7zip-bin', 'win', 'x64', '7za.exe'),
        path.join(__dirname, '..', '..', 'node_modules', '7zip-bin', 'win', 'x64', '7za.exe')
    ].filter(Boolean);
    for (const c of cands) {
        try { if (fs.existsSync(c)) return c; } catch (e) {}
    }
    return '';
}
function decodeOut(buf) {
    if (!buf) return '';
    const b = Buffer.isBuffer(buf) ? buf : Buffer.from(String(buf));
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); }
    catch (e) { try { return iconv.decode(b, 'gbk'); } catch (e2) { return b.toString('utf8'); } }
}
function run7za(args, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
        const exe = sevenZipPath();
        if (!exe) { resolve({ ok: false, error: '未找到 7za.exe（请确认安装目录存在 7za.exe）' }); return; }
        execFile(exe, args, {
            cwd: opts.cwd || tmpBase(),
            windowsHide: true,
            timeout: opts.timeout || 600000,
            maxBuffer: 32 * 1024 * 1024,
            encoding: 'buffer'
        }, function (err, stdout, stderr) {
            const out = decodeOut(stdout);
            const errOut = decodeOut(stderr);
            if (err) {
                const detail = (errOut || out || err.message || String(err)).replace(/\s+/g, ' ').trim().slice(0, 300);
                resolve({ ok: false, error: detail || '7za 执行失败', stdout: out, stderr: errOut });
            } else {
                resolve({ ok: true, stdout: out, stderr: errOut });
            }
        });
    });
}
function map7zaError(msg) {
    const s = String(msg || '');
    if (/wrong password|can not open encrypted|encrypted archive|data error in encrypted|enter password/i.test(s)) {
        return '解压密码错误或压缩包已加密，请输入正确的解压密码';
    }
    if (/can not open the file as|is not archive|unexpected end|crc failed|data error/i.test(s)) {
        return '压缩包损坏或格式不受支持：' + s.replace(/\s+/g, ' ').slice(0, 160);
    }
    return s || '操作失败';
}
function escapePw(pw) {
    // 传给 7za 的 -p 参数：保持原样（execFile 不经过 shell）
    return String(pw == null ? '' : pw);
}

/* ============ zstd (zstd-codec WASM) ============ */
let _zstdInst = null;
function getZstd() {
    if (_zstdInst) return _zstdInst;
    _zstdInst = new Promise(function (resolve, reject) {
        try {
            const z = require('zstd-codec');
            z.ZstdCodec.run(function (s) {
                try { resolve(new s.Simple()); } catch (e) { reject(e); }
            });
        } catch (e) { reject(e); }
    });
    return _zstdInst;
}
async function zstdCompress(buf) {
    const s = await getZstd();
    const out = s.compress(new Uint8Array(buf));
    return Buffer.from(out.buffer, out.byteOffset, out.byteLength);
}
async function zstdDecompress(buf) {
    const s = await getZstd();
    let out;
    try { out = s.decompress(new Uint8Array(buf)); }
    catch (e) { throw new Error('zstd 解压失败：' + ((e && e.message) || e)); }
    return Buffer.from(out.buffer, out.byteOffset, out.byteLength);
}

/* ============ 解压到目录 ============ */
async function unrarExtract(inputPath, destDir, password) {
    const unrar = require('node-unrar-js');
    const buf = fs.readFileSync(inputPath);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const extractor = await unrar.createExtractorFromData({ data: ab, password: password || undefined });
    const extracted = extractor.extract({ password: password || undefined });
    const files = [];
    for (const f of extracted.files) {
        const fh = f.fileHeader;
        const name = String(fh.name || '').replace(/\\/g, '/');
        if (!name) continue;
        const norm = path.posix.normalize(name).replace(/^\/+/, '');
        if (norm.split('/').indexOf('..') >= 0) continue;
        const outPath = path.join(destDir, norm);
        if (!path.resolve(outPath).startsWith(path.resolve(destDir) + path.sep)) continue;
        if (fh.flags && fh.flags.directory) { fs.mkdirSync(outPath, { recursive: true }); continue; }
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        if (f.extraction) fs.writeFileSync(outPath, Buffer.from(f.extraction));
        files.push({ name: name, size: fh.unpSize || 0 });
    }
    return files;
}
function unrarErrMsg(e) {
    const reason = (e && e.reason) || '';
    const msg = (e && e.message) || String(e);
    if (reason === 'ERAR_BAD_PASSWORD' || reason === 'ERAR_MISSING_PASSWORD' || /password/i.test(msg)) {
        return '解压密码错误或压缩包已加密，请输入正确的解压密码';
    }
    return msg || 'rar 解压失败';
}
async function listRar(inputPath, password) {
    const unrar = require('node-unrar-js');
    const buf = fs.readFileSync(inputPath);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const extractor = await unrar.createExtractorFromData({ data: ab, password: password || undefined });
    const list = extractor.getFileList();
    if (list.arcHeader && list.arcHeader.flags && list.arcHeader.flags.headerEncrypted && !password) {
        // 加密头部：需要密码，遍历时可能抛错
    }
    const entries = [];
    for (const fh of list.fileHeaders) {
        if (fh.flags && fh.flags.directory) continue;
        entries.push({ name: String(fh.name || '').replace(/\\/g, '/'), size: fh.unpSize || 0 });
    }
    return entries;
}
async function list7za(inputPath, password) {
    const r = await run7za(['l', '-slt', '-sccUTF-8', '-p' + escapePw(password || ''), inputPath]);
    if (!r.ok) throw new Error(map7zaError(r.error || '无法读取压缩包内容'));
    const lines = String(r.stdout || '').split(/\r?\n/);
    let cur = null;
    const blocks = [];
    for (const line of lines) {
        if (line.indexOf('Path = ') === 0) {
            if (cur) blocks.push(cur);
            cur = { path: line.slice(7), size: 0, folder: false };
        } else if (cur) {
            if (line.indexOf('Size = ') === 0) cur.size = parseInt(line.slice(7), 10) || 0;
            else if (line === 'Folder = +') cur.folder = true;
        }
    }
    if (cur) blocks.push(cur);
    const entries = [];
    const selfPath = path.resolve(inputPath).toLowerCase();
    for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        if (!b.path) continue;
        if (i === 0 && path.resolve(b.path).toLowerCase() === selfPath) continue;
        if (b.folder) continue;
        entries.push({ name: b.path.replace(/\\/g, '/'), size: b.size });
    }
    return entries;
}
async function previewArchive(inputPath, kind, password) {
    try {
        if (!inputPath || !fs.existsSync(inputPath)) return { ok: false, error: '文件不存在' };
        kind = String(kind || archiveKindFromName(inputPath)).toLowerCase();
        if (!isArchiveKind(kind)) return { ok: false, error: '不是支持的压缩包格式' };
        if (kind === 'zst' || kind === 'tar.zst') {
            return {
                ok: true, kind: 'archive', format: kind,
                count: 0, totalSize: 0, entries: [], truncated: false,
                notice: kind === 'tar.zst' ? 'zstd 压缩归档暂不支持列出内部文件，可直接转换为其他格式' : 'zstd 单文件流暂不支持预览内部名称，可直接转换或解压'
            };
        }
        let entries;
        if (kind === 'rar') {
            try { entries = await listRar(inputPath, password); }
            catch (e) { return { ok: false, error: unrarErrMsg(e) }; }
        } else {
            entries = await list7za(inputPath, password);
        }
        const count = entries.length;
        const totalSize = entries.reduce(function (a, e) { return a + (e.size || 0); }, 0);
        return {
            ok: true, kind: 'archive', format: kind,
            count: count, totalSize: totalSize,
            entries: entries.slice(0, 200),
            truncated: count > 200
        };
    } catch (e) {
        return { ok: false, error: map7zaError((e && e.message) || String(e)) };
    }
}

/* ============ 打包创建 ============ */
// outFileName 为最终文件名（含扩展名），例如 pack.zip / a.txt.gz / pack.tar.zst
async function createArchive(workDir, entryNames, target, outFileName, opts) {
    opts = opts || {};
    const password = opts.password || '';
    if (!entryNames.length) throw new Error('没有可打包的文件');
    if (password && target !== 'zip' && target !== '7z') {
        throw new Error('密码加密仅支持 zip / 7z 格式');
    }
    if (STREAM_TARGETS.indexOf(target) >= 0 && entryNames.length !== 1) {
        throw new Error('单文件压缩格式（gz / bz2 / xz / zst）仅支持一次压缩一个文件，多文件请选择 tar.* 或 zip / 7z');
    }
    const build = mkTmpDir('build');
    try {
        const outPath = path.join(build, outFileName);
        const base = path.basename(outFileName, '.' + target);
        if (target === 'zip' || target === '7z' || target === 'tar') {
            const typeFlag = target === 'zip' ? '-tzip' : (target === '7z' ? '-t7z' : '-ttar');
            const args = ['a', typeFlag, '-y'];
            if (password) args.push('-p' + escapePw(password));
            args.push(outPath);
            const r = await run7za(args.concat(entryNames), { cwd: workDir });
            if (!r.ok) throw new Error(map7zaError(r.error || '打包失败'));
        } else if (target === 'tar.gz' || target === 'tar.xz' || target === 'tar.bz2') {
            const tarPath = path.join(build, 'base.tar');
            const r1 = await run7za(['a', '-ttar', '-y', tarPath].concat(entryNames), { cwd: workDir });
            if (!r1.ok) throw new Error(map7zaError(r1.error || '生成 tar 失败'));
            const compFlag = target === 'tar.gz' ? '-tgzip' : (target === 'tar.xz' ? '-txz' : '-tbzip2');
            const r2 = await run7za(['a', compFlag, '-y', outPath, 'base.tar'], { cwd: build });
            if (!r2.ok) throw new Error(map7zaError(r2.error || '压缩 tar 失败'));
        } else if (target === 'tar.zst') {
            const tarPath = path.join(build, 'base.tar');
            const r1 = await run7za(['a', '-ttar', '-y', tarPath].concat(entryNames), { cwd: workDir });
            if (!r1.ok) throw new Error(map7zaError(r1.error || '生成 tar 失败'));
            const buf = await zstdCompress(fs.readFileSync(tarPath));
            return { fileName: outFileName, buffer: buf };
        } else if (target === 'gz' || target === 'bz2' || target === 'xz') {
            const compFlag = target === 'gz' ? '-tgzip' : (target === 'bz2' ? '-tbzip2' : '-txz');
            const r = await run7za(['a', compFlag, '-y', outPath, entryNames[0]], { cwd: workDir });
            if (!r.ok) throw new Error(map7zaError(r.error || '压缩失败'));
        } else if (target === 'zst') {
            const buf = fs.readFileSync(path.join(workDir, entryNames[0]));
            const out = await zstdCompress(buf);
            return { fileName: outFileName, buffer: out };
        } else {
            throw new Error('不支持的压缩格式：' + target);
        }
        if (!fs.existsSync(outPath)) throw new Error('打包完成但未找到输出文件');
        const buffer = fs.readFileSync(outPath);
        return { fileName: outFileName, buffer: buffer };
    } finally {
        fs.rmSync(build, { recursive: true, force: true });
    }
}

// 多文件（或单文件）打包成压缩包 / 单文件流
// files: [{path, name}]；target: PACK_TARGETS；opts: {password}
async function packFiles(files, target, firstFileName, opts) {
    opts = opts || {};
    const password = opts.password || '';
    if (PACK_TARGETS.indexOf(target) < 0) return { ok: false, error: '不支持的压缩格式：' + target };
    if (!Array.isArray(files) || !files.length) return { ok: false, error: '没有可打包的文件' };
    if (password && target !== 'zip' && target !== '7z') return { ok: false, error: '密码加密仅支持 zip / 7z 格式' };
    if (STREAM_TARGETS.indexOf(target) >= 0 && files.length !== 1) {
        return { ok: false, error: '单文件压缩格式（gz / bz2 / xz / zst）仅支持单个文件，多文件请选择 tar.* 或 zip / 7z' };
    }
    const stage = mkTmpDir('stage');
    try {
        const used = {};
        const names = [];
        let singleOriginalName = '';
        for (let i = 0; i < files.length; i++) {
            const f = files[i] || {};
            const src = String(f.path || '');
            const origName = String(f.name || path.basename(src) || ('file_' + (i + 1))).replace(/[\\/:*?"<>|\r\n]/g, '_').trim() || ('file_' + (i + 1));
            if (!src || !fs.existsSync(src)) return { ok: false, error: '源文件不存在：' + origName };
            let st;
            try { st = fs.statSync(src); } catch (e) { return { ok: false, error: '无法读取文件：' + origName }; }
            if (!st.isFile()) return { ok: false, error: '仅支持打包文件（不支持文件夹）：' + origName };
            if (i === 0) singleOriginalName = origName;
            let safeName = origName;
            const dot = origName.lastIndexOf('.');
            const stem = dot > 0 ? origName.slice(0, dot) : origName;
            const ext = dot > 0 ? origName.slice(dot) : '';
            let n = 1;
            while (used[safeName.toLowerCase()]) {
                safeName = stem + ' (' + n + ')' + ext;
                n++;
                if (n > 9999) break;
            }
            used[safeName.toLowerCase()] = true;
            const dst = path.join(stage, safeName);
            try { fs.linkSync(src, dst); }
            catch (e) { fs.copyFileSync(src, dst); }
            names.push(safeName);
        }
        let outFileName;
        if (STREAM_TARGETS.indexOf(target) >= 0) {
            outFileName = singleOriginalName + '.' + target;
        } else {
            const first = String(firstFileName || files[0].name || 'archive');
            let label = first;
            const di = first.lastIndexOf('.');
            if (di > 0) label = first.slice(0, di);
            label = label.replace(/[\\/:*?"<>|\r\n]/g, '_').trim() || 'archive';
            outFileName = label + '.' + target;
        }
        const out = await createArchive(stage, names, target, outFileName, { password: password });
        return { ok: true, outputs: [out] };
    } catch (e) {
        return { ok: false, error: map7zaError((e && e.message) || String(e)) };
    } finally {
        fs.rmSync(stage, { recursive: true, force: true });
    }
}

// 解压任意受支持压缩包到目录
async function extractToStage(inputPath, kind, stageDir, password) {
    kind = String(kind || '').toLowerCase();
    if (kind === 'rar') {
        try { await unrarExtract(inputPath, stageDir, password); }
        catch (e) { throw new Error(unrarErrMsg(e)); }
        return;
    }
    if (kind === 'zst') {
        const buf = await zstdDecompress(fs.readFileSync(inputPath));
        let inner = path.basename(inputPath);
        if (/\.zst$/i.test(inner)) inner = inner.replace(/\.zst$/i, '');
        else if (/\.zstd$/i.test(inner)) inner = inner.replace(/\.zstd$/i, '');
        if (!inner) inner = 'output';
        fs.writeFileSync(path.join(stageDir, inner), buf);
        return;
    }
    if (kind === 'tar.zst') {
        const tarBuf = await zstdDecompress(fs.readFileSync(inputPath));
        const tmpTar = path.join(mkTmpDir('tzst'), 'inner.tar');
        try {
            fs.writeFileSync(tmpTar, tarBuf);
            const r = await run7za(['x', '-y', '-o' + stageDir, tmpTar]);
            if (!r.ok) throw new Error(map7zaError(r.error || '解压 tar 失败'));
        } finally { rmDirQuiet(path.dirname(tmpTar)); }
        return;
    }
    if (kind === 'tar.gz' || kind === 'tar.xz' || kind === 'tar.bz2') {
        const tmp1 = mkTmpDir('tar1');
        try {
            const r1 = await run7za(['x', '-y', '-o' + tmp1, '-p' + escapePw(password || ''), inputPath]);
            if (!r1.ok) throw new Error(map7zaError(r1.error || '解压失败'));
            const inner = fs.readdirSync(tmp1).find(function (n) { return /\.tar$/i.test(n); }) || fs.readdirSync(tmp1).find(function (n) { return fs.statSync(path.join(tmp1, n)).isFile(); });
            if (!inner) throw new Error('压缩包内没有文件');
            const r2 = await run7za(['x', '-y', '-o' + stageDir, path.join(tmp1, inner)]);
            if (!r2.ok) throw new Error(map7zaError(r2.error || '解压 tar 失败'));
        } finally { rmDirQuiet(tmp1); }
        return;
    }
    const r = await run7za(['x', '-y', '-o' + stageDir, '-p' + escapePw(password || ''), '-sccUTF-8', inputPath]);
    if (!r.ok) throw new Error(map7zaError(r.error || '解压失败'));
}

// 单个压缩包转成另一种压缩格式 / 单文件流
async function convertArchive(inputPath, kind, target, name, opts) {
    opts = opts || {};
    const password = opts.password || '';
    const outPassword = opts.outPassword || '';
    try {
        if (PACK_TARGETS.indexOf(target) < 0) return { ok: false, error: '不支持的压缩格式：' + target };
        if (!inputPath || !fs.existsSync(inputPath)) return { ok: false, error: '源文件不存在' };
        kind = String(kind || archiveKindFromName(inputPath)).toLowerCase();
        if (!isArchiveKind(kind)) return { ok: false, error: '不支持的源压缩格式' };
        if (outPassword && target !== 'zip' && target !== '7z') return { ok: false, error: '密码加密仅支持 zip / 7z 格式' };
        const stage = mkTmpDir('extract');
        try {
            await extractToStage(inputPath, kind, stage, password);
            const topEntries = fs.readdirSync(stage).filter(function (n) { return !n.startsWith('.'); });
            if (!topEntries.length) throw new Error('压缩包内没有可用文件');
            let outFileName;
            if (STREAM_TARGETS.indexOf(target) >= 0) {
                if (topEntries.length !== 1 || !fs.statSync(path.join(stage, topEntries[0])).isFile()) {
                    throw new Error('压缩包内包含多个文件或目录，无法转为单文件流格式（gz / bz2 / xz / zst），请选择 tar.*、zip 或 7z');
                }
                outFileName = topEntries[0] + '.' + target;
            } else {
                let label = archiveBaseName(name || path.basename(inputPath), kind);
                label = label.replace(/[\\/:*?"<>|\r\n]/g, '_').trim() || 'archive';
                outFileName = label + '.' + target;
            }
            const out = await createArchive(stage, topEntries, target, outFileName, { password: outPassword });
            return { ok: true, outputs: [out] };
        } finally {
            rmDirQuiet(stage);
        }
    } catch (e) {
        const msg = (e && e.message) || String(e);
        if (/password|encrypted/i.test(msg) && /ERAR|Wrong|encrypted|Data Error/i.test(msg)) {
            return { ok: false, error: '解压密码错误或压缩包已加密，请输入正确的解压密码' };
        }
        return { ok: false, error: map7zaError(msg) };
    }
}

module.exports = {
    PACK_TARGETS: PACK_TARGETS,
    STREAM_TARGETS: STREAM_TARGETS,
    archiveKindFromName: archiveKindFromName,
    isArchiveKind: isArchiveKind,
    previewArchive: previewArchive,
    packFiles: packFiles,
    convertArchive: convertArchive,
    extractToStage: extractToStage,
    zstdCompress: zstdCompress,
    zstdDecompress: zstdDecompress
};
