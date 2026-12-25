// 作业上传系统 - 文档 / 表格 / PDF 格式转换（纯 JS 引擎 + 本机 Word COM 保真引擎）
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const iconv = require('iconv-lite');
const archiveTool = require('./archive_tool');

let _readZip = null;
function readZipLazy() {
    if (!_readZip) _readZip = require('../minecraft_install/forge_install').readZip;
    return _readZip;
}

function tmpDir() {
    const base = process.env.FC_TMP_DIR || os.tmpdir();
    const dir = path.join(base, 'upload-system-convert');
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
    return dir;
}
function tmpFile(ext) {
    return path.join(tmpDir(), 'fc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + (ext || ''));
}

/* ============ Word COM 检测 / 调用 ============ */
let _wordCache = null;
function findWordExe() {
    try {
        const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramW6432].filter(Boolean);
        const rels = [
            ['Microsoft Office', 'root', 'Office16', 'WINWORD.EXE'],
            ['Microsoft Office', 'Office16', 'WINWORD.EXE'],
            ['Microsoft Office', 'root', 'Office15', 'WINWORD.EXE'],
            ['Microsoft Office', 'Office15', 'WINWORD.EXE'],
            ['Microsoft Office', 'Office14', 'WINWORD.EXE'],
            ['Microsoft Office 15', 'root', 'Office15', 'WINWORD.EXE'],
            ['Microsoft Office 15', 'Office15', 'WINWORD.EXE']
        ];
        for (const root of roots) {
            for (const rel of rels) {
                const p = path.join(root, ...rel);
                try { if (fs.existsSync(p)) return p; } catch (e) {}
            }
        }
    } catch (e) {}
    return '';
}
function checkOffice() {
    if (_wordCache !== null) return _wordCache;
    _wordCache = { ok: process.platform === 'win32' && !!findWordExe(), word: process.platform === 'win32' && !!findWordExe() };
    return _wordCache;
}
function psSingleQuote(s) {
    return "'" + String(s == null ? '' : s).replace(/'/g, "''") + "'";
}
function runPowerShell(script, timeoutMs) {
    return new Promise(function (resolve) {
        let b64 = '';
        try { b64 = Buffer.from(script, 'utf16le').toString('base64'); } catch (e) { resolve({ ok: false, err: '脚本编码失败' }); return; }
        const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', b64];
        execFile('powershell.exe', args, { windowsHide: true, timeout: timeoutMs || 180000, maxBuffer: 2 * 1024 * 1024 }, function (err, stdout, stderr) {
            resolve({ ok: !err, err: err ? (err.message || String(err)) : '', stdout: String(stdout || ''), stderr: String(stderr || '') });
        });
    });
}

// 通过 Word COM 把 inputPath 转为 outputPath（target: pdf / docx / doc / txt）
async function wordConvertOnce(inputPath, outputPath, target) {
    const fmtMap = { docx: 16, doc: 0, txt: 7 };
    const script = [
        "$ErrorActionPreference = 'Stop'",
        "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
        "$OutputEncoding = [System.Text.Encoding]::UTF8",
        "$w = $null; $doc = $null",
        "try {",
        "  $w = New-Object -ComObject Word.Application",
        "  $pre = 0; try { $pre = $w.Documents.Count } catch {}",
        "  if ($pre -eq 0) { try { $w.Visible = $false } catch {} }",
        "  $w.DisplayAlerts = 0",
        "  try { $w.AutomationSecurity = 3 } catch {}",
        "  $doc = $w.Documents.Open(" + psSingleQuote(inputPath) + ", $false, $true)",
        "  " + (target === 'pdf'
            ? "$doc.ExportAsFixedFormat(" + psSingleQuote(outputPath) + ", 17)"
            : "$doc.SaveAs2(" + psSingleQuote(outputPath) + ", " + (fmtMap[target] || 16) + ")"),
        "  Write-Output 'WORD_OK'",
        "} catch {",
        "  Write-Output ('WORD_ERR:' + $_.Exception.Message)",
        "} finally {",
        "  try { if ($doc) { $doc.Close($false) } } catch {}",
        "  try { if ($w) { if ($pre -eq 0 -and $w.Documents.Count -eq 0) { $w.Quit() } } } catch {}",
        "  try { if ($doc) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($doc) } } catch {}",
        "  try { if ($w) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($w) } } catch {}",
        "}"
    ].join('\r\n');
    const r = await runPowerShell(script, 180000);
    const out = String(r.stdout || '').trim();
    if (/WORD_ERR:/.test(out)) {
        const m = out.match(/WORD_ERR:([\s\S]*)/);
        throw new Error('Word 转换失败：' + (m ? m[1].trim() : out).slice(0, 300));
    }
    if (!r.ok && !fs.existsSync(outputPath)) {
        const detail = (out + ' ' + (r.stderr || '') + ' ' + (r.err || '')).replace(/\s+/g, ' ').trim();
        throw new Error('Word 调用失败：' + detail.slice(0, 300));
    }
    if (!fs.existsSync(outputPath)) throw new Error('Word 未生成输出文件');
    return outputPath;
}
async function wordConvert(inputPath, outputPath, target) {
    let lastErr = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
        const _t0 = Date.now();
        try {
            const _r = await wordConvertOnce(inputPath, outputPath, target);
            if (process.env.FC_DEBUG) console.log('[word] attempt ' + attempt + ' ok in ' + (Date.now() - _t0) + 'ms');
            return _r;
        } catch (e) {
            lastErr = e;
            if (process.env.FC_DEBUG) console.log('[word] attempt ' + attempt + ' fail in ' + (Date.now() - _t0) + 'ms: ' + String(e.message).slice(0, 160));
            try { if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath); } catch (e2) {}
            if (attempt < 3) await new Promise(function (r) { setTimeout(r, 900); });
        }
    }
    throw lastErr;
}

/* ============ 文档（纯 JS） ============ */
function decodeXmlEntities(s) {
    return String(s || '')
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
        .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) { try { return String.fromCodePoint(parseInt(h, 16)); } catch (e) { return m; } })
        .replace(/&#(\d+);/g, function (m, d) { try { return String.fromCodePoint(parseInt(d, 10)); } catch (e) { return m; } })
        .replace(/&amp;/g, '&');
}
function extractDocxText(buf) {
    const zip = readZipLazy()(buf);
    const doc = zip.read('word/document.xml');
    if (!doc) throw new Error('不是有效的 docx 文档（缺少 word/document.xml）');
    const xml = doc.toString('utf8');
    const paras = xml.split(/<\/w:p>/);
    const out = [];
    for (let i = 0; i < paras.length; i++) {
        const p = paras[i];
        if (!p) continue;
        let line = '';
        const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/?>|<w:br\/?>|<w:cr\/?>/g;
        let m;
        while ((m = re.exec(p))) {
            if (m[0].indexOf('<w:tab') === 0) line += '\t';
            else if (m[0].indexOf('<w:br') === 0 || m[0].indexOf('<w:cr') === 0) line += '\n';
            else if (m[1] !== undefined) line += decodeXmlEntities(m[1]);
        }
        if (line !== '' || p.indexOf('<w:p') >= 0) out.push(line);
    }
    let text = out.join('\n');
    text = text.replace(/\n+$/g, '');
    return text;
}
async function makeDocxBuffer(text) {
    const docx = require('docx');
    const lines = String(text == null ? '' : text).replace(/\r\n/g, '\n').split('\n');
    const children = lines.map(function (line) {
        return new docx.Paragraph({ children: [new docx.TextRun(line)] });
    });
    if (!children.length) children.push(new docx.Paragraph({ children: [new docx.TextRun('')] }));
    const d = new docx.Document({ sections: [{ children: children }] });
    return await docx.Packer.toBuffer(d);
}

/* ============ PDF（纯 JS 提取文本） ============ */
let _pdfjs = null;
function pdfjsLazy() {
    if (!_pdfjs) _pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
    return _pdfjs;
}
async function extractPdfText(buf) {
    const pdfjs = pdfjsLazy();
    const task = pdfjs.getDocument({ data: new Uint8Array(buf), disableFontFace: true, useSystemFonts: true, isEvalSupported: false, verbosity: 0 });
    const doc = await task.promise;
    const pages = doc.numPages;
    const parts = [];
    for (let p = 1; p <= pages; p++) {
        const page = await doc.getPage(p);
        const tc = await page.getTextContent();
        let line = '';
        const lines = [];
        for (const it of (tc.items || [])) {
            if (typeof it.str !== 'string') continue;
            line += it.str;
            if (it.hasEOL) { lines.push(line); line = ''; }
        }
        if (line) lines.push(line);
        parts.push(lines.join('\n'));
        try { page.cleanup(); } catch (e) {}
    }
    try { await doc.destroy(); } catch (e) {}
    return { pages: pages, text: parts.join('\n\n') };
}

function decodeTextAuto(buf) {
    if (!buf || !buf.length) return '';
    if (buf.length >= 3 && buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) return buf.slice(3).toString('utf8');
    if (buf.length >= 2 && buf[0] === 0xFF && buf[1] === 0xFE) return buf.slice(2).toString('utf16le');
    if (buf.length >= 2 && buf[0] === 0xFE && buf[1] === 0xFF) {
        const b = Buffer.alloc(buf.length - 2);
        for (let i = 2; i + 1 < buf.length; i += 2) { b[i - 2] = buf[i + 1]; b[i - 1] = buf[i]; }
        return b.toString('utf16le');
    }
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch (e) { try { return iconv.decode(buf, 'gbk'); } catch (e2) { return buf.toString('utf8'); } }
}

/* ============ 表格（SheetJS） ============ */
function readSpreadsheet(buf, ext) {
    const XLSX = require('xlsx');
    let wb;
    if (ext === 'csv' || ext === 'tsv') {
        const text = decodeTextAuto(buf);
        wb = XLSX.read(text, { type: 'string', raw: false });
    } else {
        wb = XLSX.read(buf, { type: 'buffer', cellDates: true });
    }
    return wb;
}
function spreadsheetPreview(wb, maxRows) {
    const XLSX = require('xlsx');
    const names = wb.SheetNames || [];
    const first = names[0];
    const ws = first ? wb.Sheets[first] : null;
    let rows = [];
    if (ws) {
        const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '', blankrows: false });
        rows = aoa.slice(0, maxRows || 30).map(function (r) { return (r || []).slice(0, 16).map(function (c) { return String(c == null ? '' : c); }); });
        const maxCols = rows.reduce(function (a, r) { return Math.max(a, r.length); }, 0);
        rows = rows.map(function (r) { const o = r.slice(); while (o.length < maxCols) o.push(''); return o; });
    }
    return { sheets: names, sheet: first || '', rows: rows, totalSheets: names.length };
}
function safeSheetName(name) {
    return String(name || 'Sheet').replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 30) || 'Sheet';
}
function writeSpreadsheet(buf, ext, target, baseName) {
    const XLSX = require('xlsx');
    const wb = readSpreadsheet(buf, ext);
    if (target === 'xlsx' || target === 'xls') {
        const out = XLSX.write(wb, { type: 'buffer', bookType: target === 'xls' ? 'xls' : 'xlsx' });
        return [{ fileName: baseName + '.' + target, buffer: Buffer.isBuffer(out) ? out : Buffer.from(out) }];
    }
    const FS = target === 'tsv' ? '\t' : ',';
    const names = wb.SheetNames || [];
    const multi = names.length > 1;
    const outputs = [];
    for (let i = 0; i < names.length; i++) {
        const ws = wb.Sheets[names[i]];
        const csv = XLSX.utils.sheet_to_csv(ws, { FS: FS, blankrows: false });
        const suffix = multi ? '-' + safeSheetName(names[i]) : '';
        outputs.push({
            fileName: baseName + suffix + '.' + target,
            buffer: Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), Buffer.from(csv, 'utf8')])
        });
    }
    if (!outputs.length) outputs.push({ fileName: baseName + '.' + target, buffer: Buffer.from([0xEF, 0xBB, 0xBF]) });
    return outputs;
}

/* ============ 预览 ============ */
async function previewFile(payload) {
    payload = payload || {};
    const ext = String(payload.ext || '').toLowerCase();
    const inputPath = String(payload.inputPath || '');
    try {
        if (archiveTool.isArchiveKind(ext)) return await archiveTool.previewArchive(inputPath, ext, payload.password || '');
        if (ext === 'docx') {
            if (!inputPath || !fs.existsSync(inputPath)) return { ok: false, error: '文件不存在' };
            const text = extractDocxText(fs.readFileSync(inputPath));
            return { ok: true, kind: 'doc', text: text.slice(0, 60000), chars: text.length, truncated: text.length > 60000 };
        }
        if (ext === 'doc' || ext === 'rtf') {
            if (!checkOffice().word) return { ok: true, kind: 'doc', text: '', notice: '旧版文档预览需要本机安装 Word', chars: 0 };
            const tmpOut = tmpFile('.txt');
            try {
                await wordConvert(inputPath, tmpOut, 'txt');
                const text = decodeTextAuto(fs.readFileSync(tmpOut));
                return { ok: true, kind: 'doc', text: text.slice(0, 60000), chars: text.length, truncated: text.length > 60000 };
            } finally { try { fs.unlinkSync(tmpOut); } catch (e) {} }
        }
        if (ext === 'pdf') {
            if (!inputPath || !fs.existsSync(inputPath)) return { ok: false, error: '文件不存在' };
            const r = await extractPdfText(fs.readFileSync(inputPath));
            return { ok: true, kind: 'pdf', pages: r.pages, text: r.text.slice(0, 60000), chars: r.text.length, truncated: r.text.length > 60000 };
        }
        if (ext === 'csv' || ext === 'tsv' || ext === 'xlsx' || ext === 'xls') {
            if (!inputPath || !fs.existsSync(inputPath)) return { ok: false, error: '文件不存在' };
            const buf = fs.readFileSync(inputPath);
            const wb = readSpreadsheet(buf, ext);
            const pv = spreadsheetPreview(wb, 30);
            return { ok: true, kind: 'sheet', sheets: pv.sheets, sheet: pv.sheet, rows: pv.rows };
        }
        return { ok: false, error: '不支持的预览类型' };
    } catch (e) {
        return { ok: false, error: (e && e.message) || String(e) };
    }
}

/* ============ 转换入口 ============ */
// payload: { inputPath, ext, name, target, text? }
// 返回 { ok, outputs: [{fileName, buffer}], mode }
async function convertFile(payload) {
    payload = payload || {};
    const ext = String(payload.ext || '').toLowerCase();
    const target = String(payload.target || '').toLowerCase();
    const name = String(payload.name || 'file');
    const base = name.replace(/\.[^.]+$/, '');
    const inputPath = String(payload.inputPath || '');
    const word = checkOffice().word;
    try {
        // ---------- 压缩包 ----------
        if (archiveTool.isArchiveKind(ext)) {
            if (!inputPath || !fs.existsSync(inputPath)) return { ok: false, error: '源文件不存在' };
            return await archiveTool.convertArchive(inputPath, ext, target, name, { password: payload.password || '', outPassword: payload.outPassword || '' });
        }
        // ---------- 文档 / PDF ----------
        if (ext === 'docx' || ext === 'doc' || ext === 'pdf' || ext === 'rtf' || (ext === 'txt' && (target === 'docx' || target === 'doc' || target === 'pdf'))) {
            // 纯 JS：docx -> txt
            if (ext === 'docx' && target === 'txt') {
                if (!inputPath || !fs.existsSync(inputPath)) return { ok: false, error: '源文件不存在' };
                const text = extractDocxText(fs.readFileSync(inputPath));
                return { ok: true, outputs: [{ fileName: base + '.txt', buffer: Buffer.from(text, 'utf8') }] };
            }
            // 纯 JS：txt -> docx
            if (ext === 'txt' && target === 'docx') {
                const text = payload.text != null ? String(payload.text) : (fs.existsSync(inputPath) ? decodeTextAuto(fs.readFileSync(inputPath)) : '');
                const buffer = await makeDocxBuffer(text);
                return { ok: true, outputs: [{ fileName: base + '.docx', buffer: buffer }] };
            }
            // 纯 JS：pdf -> txt
            if (ext === 'pdf' && target === 'txt') {
                if (!inputPath || !fs.existsSync(inputPath)) return { ok: false, error: '源文件不存在' };
                const r = await extractPdfText(fs.readFileSync(inputPath));
                return { ok: true, outputs: [{ fileName: base + '.txt', buffer: Buffer.from(r.text, 'utf8') }] };
            }
            // 纯 JS 兜底：pdf -> docx（无 Word 时提取文字生成 docx）
            if (ext === 'pdf' && target === 'docx' && !word) {
                if (!inputPath || !fs.existsSync(inputPath)) return { ok: false, error: '源文件不存在' };
                const r = await extractPdfText(fs.readFileSync(inputPath));
                const buffer = await makeDocxBuffer(r.text);
                return { ok: true, outputs: [{ fileName: base + '.docx', buffer: buffer }], note: '未检测到 Word，已使用纯文本模式生成 docx（仅文字）' };
            }
            // Word COM：doc/docx/rtf/txt/pdf 互转
            if (!word) {
                const need = (ext === 'pdf' ? 'pdf' : '旧版/Office 文档') + ' 转 ' + target.toLowerCase() + ' 需要本机安装 Word';
                return { ok: false, error: need };
            }
            let srcPath = inputPath;
            let tmpSrc = '';
            if (ext === 'txt') {
                tmpSrc = tmpFile('.txt');
                const text = payload.text != null ? String(payload.text) : (fs.existsSync(inputPath) ? decodeTextAuto(fs.readFileSync(inputPath)) : '');
                fs.writeFileSync(tmpSrc, text, 'utf8');
                srcPath = tmpSrc;
            }
            if (!srcPath || !fs.existsSync(srcPath)) return { ok: false, error: '源文件不存在' };
            const outExt = target === 'pdf' ? '.pdf' : (target === 'doc' ? '.doc' : (target === 'docx' ? '.docx' : '.txt'));
            const tmpOut = tmpFile(outExt);
            try {
                await wordConvert(srcPath, tmpOut, target);
                let buf = fs.readFileSync(tmpOut);
                // Word 导出的 txt 为 UTF-16LE/BOM 或 ANSI，统一转换为 UTF-8
                if (target === 'txt') buf = Buffer.from(decodeTextAuto(buf), 'utf8');
                return { ok: true, outputs: [{ fileName: base + outExt, buffer: buf }] };
            } finally {
                try { fs.unlinkSync(tmpOut); } catch (e) {}
                if (tmpSrc) { try { fs.unlinkSync(tmpSrc); } catch (e) {} }
            }
        }
        // ---------- 表格 ----------
        if (ext === 'csv' || ext === 'tsv' || ext === 'xlsx' || ext === 'xls') {
            if (!inputPath || !fs.existsSync(inputPath)) return { ok: false, error: '源文件不存在' };
            if (target === 'xlsx' || target === 'xls' || target === 'csv' || target === 'tsv') {
                const outputs = writeSpreadsheet(fs.readFileSync(inputPath), ext, target, base);
                return { ok: true, outputs: outputs };
            }
        }
        return { ok: false, error: '不支持的转换组合：' + ext + ' -> ' + target };
    } catch (e) {
        return { ok: false, error: (e && e.message) || String(e) };
    }
}

module.exports = {
    checkOffice: checkOffice,
    previewFile: previewFile,
    convertFile: convertFile,
    extractDocxText: extractDocxText,
    makeDocxBuffer: makeDocxBuffer,
    extractPdfText: extractPdfText,
    wordConvert: wordConvert
};
