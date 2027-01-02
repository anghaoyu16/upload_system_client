// Modrinth 模组高速下载器
// - 批量/并发解析依赖并缓存版本信息
// - 探测并优选 cdn.modrinth.com 最快的边缘 IP
// - 文件级并发 + 大文件 Range 分块并发
// - 同 hash 本地文件复用
'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');
const dns = require('dns').promises;
const crypto = require('crypto');
const { URL } = require('url');

const UA = 'nulauncher/1.0 (mod-install)';
const API_BASE = 'https://api.modrinth.com/v2';
const CDN_HOST = 'cdn.modrinth.com';
const RANGE_THRESHOLD = 2 * 1024 * 1024;   // 大于等于 2MB 的文件走 Range 分块
const CHUNK_MIN = 4;
const CHUNK_MAX = 8;
const FILE_CONCURRENCY = 8;
const API_CONCURRENCY = 4;
const VERSION_CACHE_TTL = 2 * 60 * 60 * 1000;
const IP_TTL = 10 * 60 * 1000;
const PROBE_BYTES = 64 * 1024;
const PROBE_TIMEOUT = 1000;
// Fastly 边缘节点常见前缀（参考 Axolotl 的 Fastly 规则）：DNS 往往只返回单个节点，
// 用同一尾段搭配这些前缀可探测到更快的边缘 IP
const FASTLY_SEED_PREFIXES = [[146, 75, 113], [151, 101, 41], [146, 75, 93], [146, 75, 21], [146, 75, 49], [146, 75, 25], [151, 101, 1], [151, 101, 65], [151, 101, 129], [151, 101, 193]];
const FASTLY_HOST_FIRST_OCTETS = [146, 151, 199];
const KEEPALIVE_AGENT = new https.Agent({ keepAlive: true, keepAliveMsecs: 30000, maxSockets: 64 });
// 按 IP 分开的 CDN 长连接池：探针建立的 TLS 连接可直接被后续分块/文件下载复用
const CDN_AGENTS = new Map();
function cdnAgentFor(key) {
  const k = String(key || 'dns');
  let a = CDN_AGENTS.get(k);
  if (!a) {
    a = new https.Agent({ keepAlive: true, keepAliveMsecs: 30000, maxSockets: 96, maxFreeSockets: 32 });
    CDN_AGENTS.set(k, a);
  }
  return a;
}
function destroyCdnAgents() {
  for (const a of CDN_AGENTS.values()) { try { a.destroy(); } catch (e) {} }
  CDN_AGENTS.clear();
}
const UNKNOWN_FILE_WEIGHT = 512 * 1024;

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function abortErr() {
  const e = new Error('已取消');
  e.code = 'ABORTED';
  return e;
}
function isAbort(e) {
  return !!(e && (e.code === 'ABORTED' || e.name === 'AbortError' || String(e.message || '').indexOf('已取消') >= 0));
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await fn(items[i], i);
    }
  }
  const n = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: n }, worker));
  return results;
}

function sha1File(filePath) {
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

function safeName(name) {
  let s = path.basename(String(name || 'mod.jar')).replace(/[\\/:*?"<>|]/g, '_').trim();
  if (!s) s = 'mod.jar';
  return s;
}

function normalizeRoots(args) {
  let arr = [];
  if (args && Array.isArray(args.slugs)) arr = args.slugs.slice();
  else if (args && args.slug) arr = [args.slug];
  const seen = new Set();
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const r = String(arr[i] == null ? '' : arr[i]).trim();
    if (!r) continue;
    const k = r.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  return out;
}

function slimVersion(v) {
  const files = Array.isArray(v.files) ? v.files : [];
  const outFiles = files.map((f) => ({
    filename: (f && f.filename) || '',
    url: (f && f.url) || '',
    size: Number((f && f.size) || 0) || 0,
    primary: !!(f && f.primary),
    hashes: { sha1: (f && f.hashes && f.hashes.sha1) || '' }
  })).filter((f) => f.url);
  const deps = (Array.isArray(v.dependencies) ? v.dependencies : [])
    .filter((d) => d && d.dependency_type === 'required' && d.project_id)
    .map((d) => String(d.project_id));
  return {
    id: v.id || '',
    project_id: v.project_id || '',
    date_published: v.date_published || '',
    game_versions: Array.isArray(v.game_versions) ? v.game_versions : [],
    loaders: Array.isArray(v.loaders) ? v.loaders : [],
    files: outFiles,
    dependencies: Array.from(new Set(deps)).map((pid) => ({ project_id: pid, dependency_type: 'required' }))
  };
}

function pickFromVersions(arr, gameVersion, loader) {
  const all = Array.isArray(arr) ? arr.slice() : [];
  if (!all.length) return null;
  const byDate = (a, b) => new Date(b.date_published || 0) - new Date(a.date_published || 0);
  const gv = gameVersion ? String(gameVersion) : '';
  const ld = loader ? String(loader).toLowerCase() : '';
  const allSorted = all.slice().sort(byDate);
  // 1) 先找同时匹配游戏版本与当前加载器的版本
  let exact = all.slice();
  if (gv) exact = exact.filter((v) => Array.isArray(v.game_versions) && v.game_versions.indexOf(gv) >= 0);
  if (ld && ld !== 'unknown') {
    if (ld === 'vanilla') {
      exact = []; // 原版实例无法加载任何模组
    } else {
      const accepted = ld === 'quilt' ? ['quilt', 'fabric'] : [ld];
      exact = exact.filter((v) => {
        const ls = Array.isArray(v.loaders) ? v.loaders.map((x) => String(x).toLowerCase()) : [];
        return ls.some((x) => accepted.indexOf(x) >= 0);
      });
    }
  }
  exact.sort(byDate);
  let matched = true;
  let v = exact[0];
  if (!v) {
    matched = false;
    // 2) 回退：首选模组版本（同游戏版本优先，否则最新版本）
    const sameGame = gv ? allSorted.filter((x) => Array.isArray(x.game_versions) && x.game_versions.indexOf(gv) >= 0) : [];
    v = sameGame[0] || allSorted[0];
  }
  if (!v) return null;
  const files = Array.isArray(v.files) ? v.files : [];
  const primary = files.filter((f) => f && f.primary).concat(files.filter((f) => f))[0];
  if (!primary || !primary.url) return null;
  const deps = (Array.isArray(v.dependencies) ? v.dependencies : [])
    .filter((d) => d && d.dependency_type === 'required' && d.project_id)
    .map((d) => String(d.project_id));
  return {
    versionId: v.id || '',
    projectId: v.project_id || '',
    filename: primary.filename || 'mod.jar',
    url: primary.url,
    size: Number(primary.size || 0) || 0,
    sha1: (primary.hashes && primary.hashes.sha1) || '',
    deps: Array.from(new Set(deps)),
    datePublished: v.date_published || '',
    matched: matched,
    loaders: Array.isArray(v.loaders) ? v.loaders : [],
    gameVersions: Array.isArray(v.game_versions) ? v.game_versions : []
  };
}

function createModDownloader(options) {
  const opts = options || {};
  const cacheDir = opts.cacheDir || path.join(process.cwd(), 'mc-cache');
  const cacheFile = path.join(cacheDir, 'modrinth-versions.json');
  const projectCacheFile = path.join(cacheDir, 'modrinth-projects.json');
  const PROJECT_CACHE_TTL = 24 * 60 * 60 * 1000;
  let projectCache = null;

  // ---------- 版本信息缓存（内存 + 磁盘） ----------
  let versionCache = null;
  let cacheDirty = false;
  let cacheTimer = null;
  const inflightVersions = new Map();

  function loadVersionCache() {
    if (versionCache) return;
    versionCache = {};
    try {
      const raw = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
      if (raw && typeof raw === 'object') {
        for (const k in raw) {
          const item = raw[k];
          if (item && item.d && Date.now() - (item.t || 0) < VERSION_CACHE_TTL) versionCache[k] = item;
        }
      }
    } catch (e) { versionCache = {}; }
  }
  function saveVersionCache() {
    cacheDirty = false;
    try {
      fs.mkdirSync(cacheDir, { recursive: true });
      const keys = Object.keys(versionCache);
      if (keys.length > 120) {
        keys.sort((a, b) => (versionCache[a].t || 0) - (versionCache[b].t || 0));
        for (let i = 0; i < keys.length - 120; i++) delete versionCache[keys[i]];
      }
      const tmp = cacheFile + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(versionCache));
      fs.renameSync(tmp, cacheFile);
    } catch (e) {}
  }
  function scheduleCacheSave() {
    cacheDirty = true;
    if (cacheTimer) return;
    cacheTimer = setTimeout(function () {
      cacheTimer = null;
      if (cacheDirty) saveVersionCache();
    }, 800);
    if (cacheTimer.unref) cacheTimer.unref();
  }

  // ---------- 项目信息缓存（图标/名称，用于扫描结果的依赖展示） ----------
  function loadProjectCache() {
    if (projectCache) return;
    projectCache = {};
    try {
      const raw = JSON.parse(fs.readFileSync(projectCacheFile, 'utf8'));
      if (raw && typeof raw === 'object') {
        for (const k in raw) {
          const item = raw[k];
          if (item && item.d && Date.now() - (item.t || 0) < PROJECT_CACHE_TTL) projectCache[k] = item;
        }
      }
    } catch (e) { projectCache = {}; }
  }
  function saveProjectCache() {
    try {
      fs.mkdirSync(cacheDir, { recursive: true });
      const tmp = projectCacheFile + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(projectCache));
      fs.renameSync(tmp, projectCacheFile);
    } catch (e) {}
  }

  async function fetchProjectsInfo(ids, signal) {
    loadProjectCache();
    const want = [];
    const out = {};
    for (let i = 0; i < ids.length; i++) {
      const id = String(ids[i] || '');
      if (!id) continue;
      const hit = projectCache[id];
      if (hit && hit.d && Date.now() - (hit.t || 0) < PROJECT_CACHE_TTL) out[id] = hit.d;
      else if (want.indexOf(id) < 0) want.push(id);
    }
    for (let start = 0; start < want.length; start += 40) {
      if (signal && signal.aborted) break;
      const chunk = want.slice(start, start + 40);
      try {
        const url = API_BASE + '/projects?ids=' + encodeURIComponent(JSON.stringify(chunk));
        const r = await getJson(url, { signal: signal, timeout: 12000 });
        if (r.status === 200 && Array.isArray(r.data)) {
          let changed = false;
          for (let i = 0; i < r.data.length; i++) {
            const p = r.data[i];
            if (!p || !p.id) continue;
            const d = { slug: p.slug || '', title: p.title || '', icon_url: p.icon_url || '' };
            projectCache[p.id] = { t: Date.now(), d: d };
            out[p.id] = d;
            changed = true;
          }
          if (changed) saveProjectCache();
        }
      } catch (e) { if (isAbort(e)) break; }
    }
    return out;
  }

  // ---------- 基础 HTTPS 请求 ----------
  function reqOptions(urlObj, headers, ip, timeoutMs, signal, agentObj) {
    const h = Object.assign({ 'User-Agent': UA, 'Accept-Encoding': 'identity' }, headers || {});
    const o = {
      method: 'GET',
      hostname: urlObj.hostname,
      port: urlObj.port || 443,
      path: urlObj.pathname + urlObj.search,
      headers: h,
      timeout: timeoutMs || 20000
    };
    if (agentObj) o.agent = agentObj;
    if (ip) {
      o.lookup = function (hostname, lookupOpts, cb) {
        if (typeof lookupOpts === 'function') { cb = lookupOpts; lookupOpts = {}; }
        if (lookupOpts && lookupOpts.all) return cb(null, [{ address: ip, family: 4 }]);
        cb(null, ip, 4);
      };
    }
    if (signal) o.signal = signal;
    return o;
  }

  function requestStream(urlStr, headers, ip, timeoutMs, signal, agentObj) {
    return new Promise(function (resolve, reject) {
      let u;
      try { u = new URL(urlStr); } catch (e) { reject(new Error('无效链接')); return; }
      let settled = false;
      let req;
      try {
        req = https.request(reqOptions(u, headers, ip, timeoutMs, signal, agentObj), function (res) {
          settled = true;
          resolve(res);
        });
      } catch (e) { reject(e); return; }
      req.on('timeout', function () { try { req.destroy(new Error('连接超时')); } catch (e) {} });
      req.on('error', function (e) {
        if (!settled) { settled = true; reject(isAbort(e) ? abortErr() : e); }
      });
      req.end();
    });
  }

  async function getJson(urlStr, opts2) {
    opts2 = opts2 || {};
    const res = await requestStream(urlStr, { Accept: 'application/json' }, '', opts2.timeout || 12000, opts2.signal, KEEPALIVE_AGENT);
    const status = res.statusCode || 0;
    const chunks = [];
    await new Promise((resolve, reject) => {
      res.on('data', (c) => chunks.push(c));
      res.on('end', resolve);
      res.on('error', reject);
    });
    let data = null;
    if (status === 200) {
      try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { data = null; }
    } else {
      res.resume && res.resume();
    }
    return { status: status, data: data };
  }

  // ---------- 版本列表获取（带缓存） ----------
  async function getVersions(ref, gameVersion, signal) {
    loadVersionCache();
    const key = String(ref).toLowerCase() + '@' + (gameVersion || '*');
    const hit = versionCache[key];
    if (hit && hit.d && Date.now() - (hit.t || 0) < VERSION_CACHE_TTL) return hit.d;
    if (inflightVersions.has(key)) return inflightVersions.get(key);
    const task = (async function () {
      const url = API_BASE + '/project/' + encodeURIComponent(String(ref)) +
        '/version?loaders=' + encodeURIComponent('["fabric","forge","neoforge","quilt"]');
      let lastErr = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (signal && signal.aborted) throw abortErr();
        try {
          const r = await getJson(url, { signal: signal, timeout: 12000 });
          if (r.status === 200 && Array.isArray(r.data)) {
            let list = r.data;
            if (gameVersion) {
              const gv = String(gameVersion);
              list = list.filter((v) => Array.isArray(v.game_versions) && v.game_versions.indexOf(gv) >= 0);
            }
            list.sort((a, b) => new Date(b.date_published || 0) - new Date(a.date_published || 0));
            const slim = list.slice(0, 60).map(slimVersion);
            versionCache[key] = { t: Date.now(), d: slim };
            scheduleCacheSave();
            return slim;
          }
          if (r.status === 404) return [];
          lastErr = new Error('HTTP ' + r.status);
        } catch (e) {
          if (isAbort(e)) throw e;
          lastErr = e;
        }
        await sleep(250 * (attempt + 1));
      }
      throw lastErr || new Error('获取版本失败');
    })();
    inflightVersions.set(key, task);
    try { return await task; }
    finally { if (inflightVersions.get(key) === task) inflightVersions.delete(key); }
  }

  // ---------- 并发解析依赖 ----------
  async function resolvePlan(rootsInput, gameVersion, signal, log, loader, exclude) {
    const rootList = normalizeRoots(Array.isArray(rootsInput) ? { slugs: rootsInput } : { slug: rootsInput });
    const exSet = new Set((Array.isArray(exclude) ? exclude : []).map((x) => String(x || '').toLowerCase()).filter(Boolean));
    const visited = new Set();
    const queued = new Set();
    const plan = [];
    const skipped = [];
    if (!rootList.length) return { plan: plan, skipped: skipped };
    let frontier = [];
    for (let ri = 0; ri < rootList.length; ri++) {
      const rk = rootList[ri].toLowerCase();
      if (exSet.has(rk)) continue;
      frontier.push({ ref: rootList[ri], label: rootList[ri], root: true });
      queued.add(rk);
    }
    while (frontier.length) {
      if (signal && signal.aborted) throw abortErr();
      const level = frontier;
      frontier = [];
      const results = await mapLimit(level, API_CONCURRENCY, async (item) => {
        if (signal && signal.aborted) return { item: item, aborted: true };
        try {
          const versions = await getVersions(item.ref, gameVersion, signal);
          return { item: item, pick: pickFromVersions(versions, gameVersion, loader) };
        } catch (e) {
          return { item: item, err: e };
        }
      });
      for (let i = 0; i < results.length; i++) {
        const r = results[i];
        const item = r.item;
        if (r.aborted || (signal && signal.aborted)) throw abortErr();
        if (r.err) {
          if (isAbort(r.err)) throw abortErr();
          skipped.push(item.label + '（' + ((r.err && r.err.message) || '查询失败') + '）');
          continue;
        }
        if (!r.pick) { skipped.push(item.label + '（无匹配版本或无文件）'); continue; }
        const pick = r.pick;
        if (exSet.has(String(pick.projectId || '').toLowerCase()) || exSet.has(String(item.ref || '').toLowerCase())) continue;
        const dedupeKey = pick.projectId || String(item.ref);
        if (visited.has(dedupeKey)) continue;
        visited.add(dedupeKey);
        if (pick.projectId) queued.add(String(pick.projectId).toLowerCase());
        if (!pick.matched && log) log('未找到匹配 ' + (loader || '?') + '/' + gameVersion + ' 的版本，改用首选版本: ' + pick.filename);
        plan.push(Object.assign({ ref: item.ref, label: item.label, isRoot: !!item.root, ok: false, reused: false }, pick));
        if (log) log('解析依赖: ' + item.label + ' -> ' + pick.filename + (pick.deps.length ? (' (依赖 ' + pick.deps.length + ')') : ''));
        for (let d = 0; d < pick.deps.length; d++) {
          const depId = pick.deps[d];
          const dk = String(depId).toLowerCase();
          if (exSet.has(dk) || visited.has(depId) || queued.has(dk)) continue;
          queued.add(dk);
          frontier.push({ ref: depId, label: depId + ' 前置', root: false });
        }
      }
    }
    return { plan: plan, skipped: skipped };
  }

  // ---------- cdn.modrinth.com 多 IP 探测优选 ----------
  let ipState = { ip: '', host: '', at: 0, probing: null };

  function probeIp(urlObj, ip, signal) {
    return new Promise(function (resolve) {
      let done = false;
      let timer = null;
      function finish(speed) {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        resolve({ ip: ip, speed: speed });
      }
      const started = Date.now();
      let bytes = 0;
      let req;
      try {
        const headers = {
          'User-Agent': UA,
          'Accept-Encoding': 'identity',
          'Range': 'bytes=0-' + (PROBE_BYTES - 1)
        };
        const o = reqOptions(urlObj, headers, ip, PROBE_TIMEOUT, signal, cdnAgentFor('ip:' + ip));
        req = https.request(o, function (res) {
          if (res.statusCode !== 200 && res.statusCode !== 206) { res.resume(); finish(0); return; }
          res.on('data', function (b) {
            bytes += b.length;
            if (bytes >= PROBE_BYTES) {
              const sec = Math.max(0.001, (Date.now() - started) / 1000);
              finish(bytes / sec);
              try { res.destroy(); } catch (e) {}
              try { req.destroy(); } catch (e) {}
            }
          });
          res.on('end', function () {
            if (bytes > 0) finish(bytes / Math.max(0.001, (Date.now() - started) / 1000));
            else finish(0);
          });
          res.on('error', function () { finish(bytes > 0 ? bytes / Math.max(0.001, (Date.now() - started) / 1000) : 0); });
        });
        req.on('error', function () { finish(0); });
        req.on('timeout', function () { try { req.destroy(new Error('timeout')); } catch (e) {} finish(0); });
        timer = setTimeout(function () {
          try { req.destroy(); } catch (e) {}
          if (bytes > 0) finish(bytes / Math.max(0.001, (Date.now() - started) / 1000));
          else finish(0);
        }, PROBE_TIMEOUT + 100);
        req.end();
      } catch (e) { finish(0); }
    });
  }

  async function resolveCdnIps(host) {
    let dnsIps = [];
    try {
      const ips = await Promise.race([
        dns.resolve4(host),
        new Promise((resolve) => setTimeout(() => resolve([]), 3000))
      ]);
      if (Array.isArray(ips)) dnsIps = ips;
    } catch (e) { dnsIps = []; }
    const seen = new Set();
    const out = [];
    function add(ip) { if (ip && !seen.has(ip)) { seen.add(ip); out.push(ip); } }
    for (let i = 0; i < dnsIps.length; i++) add(dnsIps[i]);
    if (host === CDN_HOST) {
      const suffixes = new Set();
      for (let i = 0; i < dnsIps.length; i++) {
        const parts = String(dnsIps[i]).split('.');
        if (parts.length !== 4) continue;
        const a = Number(parts[0]), b = Number(parts[1]);
        if (FASTLY_HOST_FIRST_OCTETS.indexOf(a) >= 0 && (a === 146 || a === 151 || a === 199)) {
          suffixes.add(parts[3]);
        }
      }
      if (!suffixes.size) suffixes.add('242');
      const sfx = Array.from(suffixes).slice(0, 2);
      for (let pi = 0; pi < FASTLY_SEED_PREFIXES.length; pi++) {
        const p = FASTLY_SEED_PREFIXES[pi];
        for (let si = 0; si < sfx.length; si++) add(p[0] + '.' + p[1] + '.' + p[2] + '.' + sfx[si]);
      }
    }
    return out.slice(0, 16);
  }

  async function pickBestIp(taskUrl, signal, force) {
    let u;
    try { u = new URL(taskUrl); } catch (e) { return ''; }
    if (u.hostname !== CDN_HOST) return '';
    if (!force && ipState.ip && ipState.host === u.hostname && Date.now() - ipState.at < IP_TTL) return ipState.ip;
    if (ipState.probing) {
      try { return await ipState.probing; } catch (e) { return ''; }
    }
    ipState.probing = (async function () {
      const ips = await resolveCdnIps(u.hostname);
      if (signal && signal.aborted) { ipState = { ip: '', host: '', at: 0, probing: null }; return ''; }
      let best = '';
      if (ips.length) {
        const list = ips.slice(0, 10);
        const results = await Promise.all(list.map((ip) => probeIp(u, ip, signal)));
        if (signal && signal.aborted) { ipState = { ip: '', host: '', at: 0, probing: null }; return ''; }
        results.sort((a, b) => b.speed - a.speed);
        if (results[0] && results[0].speed > 0) best = results[0].ip;
      }
      ipState = { ip: best, host: u.hostname, at: Date.now(), probing: null };
      return best;
    })();
    try { return await ipState.probing; }
    catch (e) { ipState.probing = null; return ''; }
  }

  function invalidateIp(failedIp) {
    const oldIp = failedIp || ipState.ip || '';
    ipState = { ip: '', host: '', at: 0, probing: null };
    if (oldIp) {
      const k = 'ip:' + oldIp;
      const a = CDN_AGENTS.get(k);
      if (a) { try { a.destroy(); } catch (e) {} CDN_AGENTS.delete(k); }
    }
  }

  // ---------- 下载单个文件 ----------
  async function requestForTask(task, ctx, rangeStart, rangeEnd) {
    const headers = { 'User-Agent': UA, 'Accept-Encoding': 'identity' };
    if (rangeStart != null) headers.Range = 'bytes=' + rangeStart + '-' + rangeEnd;
    let ip = '';
    try { ip = await pickBestIp(task.url, ctx.signal); } catch (e) { ip = ''; }
    try {
      return await requestStream(task.url, headers, ip, 25000, ctx.signal, cdnAgentFor(ip ? ('ip:' + ip) : 'dns'));
    } catch (e) {
      if (ip && !isAbort(e)) {
        invalidateIp(ip);
        return await requestStream(task.url, headers, '', 25000, ctx.signal, cdnAgentFor('dns'));
      }
      throw e;
    }
  }

  async function verifyFile(filePath, task) {
    try {
      const st = await fs.promises.stat(filePath);
      if (!st.isFile() || st.size <= 0) return false;
      if (task.size && st.size !== task.size) return false;
      if (task.sha1) {
        const h = await sha1File(filePath);
        return !!h && h.toLowerCase() === String(task.sha1).toLowerCase();
      }
      return true;
    } catch (e) { return false; }
  }

  async function downloadRanges(task, dest, ctx) {
    const size = task.size;
    let fh = null;
    try {
      fh = await fs.promises.open(dest, 'w+');
      if (size) await fh.truncate(size);
    } catch (e) {
      if (fh) { try { await fh.close(); } catch (x) {} }
      throw e;
    }
    const out = { ok: false, rangeUnsupported: false };
    let n = Math.max(CHUNK_MIN, Math.min(CHUNK_MAX, Math.ceil(size / (2 * 1024 * 1024))));
    let chunkSize = Math.ceil(size / n);
    const chunks = [];
    for (let i = 0; i < n; i++) {
      const start = i * chunkSize;
      const end = Math.min(size - 1, start + chunkSize - 1);
      if (start > end) break;
      chunks.push({ start: start, end: end, pos: start });
    }
    try {
      const settled = await Promise.allSettled(chunks.map(async function (c) {
        let failures = 0;
        while (c.pos <= c.end) {
          if (ctx.aborted()) throw abortErr();
          if (out.rangeUnsupported) return;
          let res;
          try {
            res = await requestForTask(task, ctx, c.pos, c.end);
          } catch (e) {
            if (ctx.aborted() || isAbort(e)) throw abortErr();
            failures++;
            if (failures >= 4) throw e;
            await sleep(150 * failures);
            continue;
          }
          if (res.statusCode === 200) {
            res.resume();
            out.rangeUnsupported = true;
            return;
          }
          if (res.statusCode !== 206 && res.statusCode !== 416) {
            res.resume();
            failures++;
            if (failures >= 4) throw new Error('HTTP ' + res.statusCode);
            await sleep(150 * failures);
            continue;
          }
          if (res.statusCode === 416) { res.resume(); break; }
          try {
            for await (const buf of res) {
              if (ctx.aborted()) { try { res.destroy(); } catch (e) {} throw abortErr(); }
              let off = 0;
              while (off < buf.length) {
                if (ctx.aborted()) { try { res.destroy(); } catch (e) {} throw abortErr(); }
                const w = await fh.write(buf, off, buf.length - off, c.pos);
                c.pos += w.bytesWritten;
                off += w.bytesWritten;
                ctx.addTaskBytes(task, w.bytesWritten);
                if (c.pos > c.end) break;
              }
            }
          } catch (e) {
            if (ctx.aborted() || isAbort(e)) throw abortErr();
            failures++;
            if (failures >= 4) throw e;
            await sleep(150);
            continue;
          }
          if (c.pos <= c.end) await sleep(80);
        }
      }));
      if (out.rangeUnsupported) {
        out.ok = false;
      } else {
        for (let i = 0; i < settled.length; i++) {
          const s = settled[i];
          if (s.status === 'rejected') {
            if (isAbort(s.reason) || ctx.aborted()) throw abortErr();
            out.error = s.reason;
          }
        }
        out.ok = !out.error;
      }
    } catch (e) {
      if (isAbort(e)) throw e;
      out.ok = false;
      out.error = e;
    } finally {
      try { await fh.close(); } catch (e) {}
    }
    if (out.ok) return true;
    if (out.rangeUnsupported) return false;
    throw (out.error || new Error('分块下载失败'));
  }

  async function downloadSingle(task, dest, ctx) {
    const res = await requestForTask(task, ctx, null, null);
    if (res.statusCode !== 200 && res.statusCode !== 206) {
      res.resume();
      throw new Error('HTTP ' + res.statusCode);
    }
    const ws = fs.createWriteStream(dest);
    res.on('data', function (b) { ctx.addTaskBytes(task, b.length); });
    try {
      await new Promise(function (resolve, reject) {
        let ok = false;
        ws.on('finish', function () { ok = true; resolve(); });
        ws.on('error', function (e) { reject(e); });
        res.on('error', function (e) { reject(isAbort(e) ? abortErr() : e); });
        res.on('aborted', function () { if (!ok) reject(new Error('连接中断')); });
        res.pipe(ws);
      });
    } catch (e) {
      try { res.destroy(); } catch (x) {}
      try { ws.destroy(); } catch (x) {}
      throw e;
    }
  }

  async function findLocalCopy(destDir, task, excludePath) {
    if (!task.sha1 || !task.size) return '';
    let entries;
    try { entries = await fs.promises.readdir(destDir, { withFileTypes: true }); } catch (e) { return ''; }
    const cands = [];
    for (let i = 0; i < entries.length && cands.length < 400; i++) {
      const ent = entries[i];
      if (!ent.isFile()) continue;
      if (!/\.jar$/i.test(ent.name)) continue;
      const p = path.join(destDir, ent.name);
      if (path.resolve(p) === path.resolve(excludePath)) continue;
      try {
        const st = await fs.promises.stat(p);
        if (st.size === task.size) cands.push(p);
      } catch (e) {}
    }
    for (let i = 0; i < cands.length; i++) {
      const h = await sha1File(cands[i]);
      if (h && h.toLowerCase() === String(task.sha1).toLowerCase()) return cands[i];
    }
    return '';
  }

  // 下载并写入 destDir；返回 { ok, filename, reused, backup, error }
  async function fetchTask(task, destDir, ctx) {
    const filename = safeName(task.filename);
    const dest = path.join(destDir, filename);
    let backup = '';

    if (fs.existsSync(dest)) {
      if (await verifyFile(dest, task)) {
        ctx.addTaskBytes(task, taskWeight(task));
        return { ok: true, filename: filename, reused: true, existed: true, backup: '' };
      }
      let bak = dest + '.bak';
      let n = 1;
      while (fs.existsSync(bak)) { n++; bak = dest + '.bak' + n; }
      try { await fs.promises.rename(dest, bak); backup = path.basename(bak); } catch (e) {}
    }

    // 同目录同 hash 复用（比如其它版本/实例已下载过同一文件）
    try {
      const local = await findLocalCopy(destDir, task, dest);
      if (local) {
        await fs.promises.copyFile(local, dest);
        ctx.addTaskBytes(task, taskWeight(task));
        return { ok: true, filename: filename, reused: true, backup: backup };
      }
    } catch (e) {}

    // Range 分块下载（>=2MB）
    if (task.size >= RANGE_THRESHOLD) {
      try {
        const ranged = await downloadRanges(task, dest, ctx);
        if (ranged && await verifyFile(dest, task)) {
          return { ok: true, filename: filename, reused: false, backup: backup };
        }
      } catch (e) {
        if (ctx.aborted() || isAbort(e)) throw abortErr();
      }
      try { await fs.promises.unlink(dest); } catch (e) {}
    }

    // 单流回退（校验失败重试一次）
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (ctx.aborted()) throw abortErr();
      try {
        await downloadSingle(task, dest, ctx);
        if (await verifyFile(dest, task)) {
          return { ok: true, filename: filename, reused: false, backup: backup };
        }
        lastErr = new Error('文件校验失败');
      } catch (e) {
        if (ctx.aborted() || isAbort(e)) throw abortErr();
        lastErr = e;
      }
      try { await fs.promises.unlink(dest); } catch (e) {}
    }
    throw lastErr || new Error('下载失败');
  }

  function taskWeight(task) {
    return task.size > 0 ? task.size : UNKNOWN_FILE_WEIGHT;
  }

  // ---------- 安装入口 ----------
  async function install(args) {
    const roots = normalizeRoots(args);
    const slug = roots[0] || '';
    const gameVersion = args && args.gameVersion ? String(args.gameVersion) : '';
    const loader = args && args.loader ? String(args.loader) : '';
    const exclude = args && Array.isArray(args.exclude) ? args.exclude : [];
    const modsRoot = (args && args.modsRoot) || '';
    const signal = (args && args.signal) || null;
    const onEvent = typeof (args && args.onEvent) === 'function' ? args.onEvent : function () {};
    const log = typeof (args && args.log) === 'function' ? args.log : function () {};
    const startedAt = Date.now();

    if (!slug || !modsRoot) return { ok: false, added: [], skipped: [], msg: '参数不完整' };
    try { fs.mkdirSync(modsRoot, { recursive: true }); } catch (e) { return { ok: false, added: [], skipped: [], msg: '创建 mods 目录失败' }; }

    const send = function (evt) {
      try { onEvent(evt); } catch (e) {}
    };

    send({ phase: 'start', name: slug, percent: 0 });
    send({ phase: 'download', resolving: true, name: slug, percent: 0, overall: 0, index: 0, total: 0, filesDone: 0, filesTotal: 0 });

    const added = [];
    const skipped = [];
    let plan = [];
    let rootTotal = 0;
    let rootOkCount = 0;

    try {
      const resolved = await resolvePlan(roots, gameVersion, signal, function (m) { log(m); }, loader, exclude);
      if (cacheDirty) saveVersionCache();
      plan = resolved.plan;
      resolved.skipped.forEach(function (s) { skipped.push(s); });
    } catch (e) {
      if (isAbort(e) || (signal && signal.aborted)) {
        return { ok: false, added: added, skipped: skipped, msg: '安装取消/失败（已取消）' };
      }
      log('解析依赖失败: ' + ((e && e.message) || e));
      return { ok: false, added: added, skipped: skipped, msg: '安装取消/失败（' + ((e && e.message) || '解析失败') + '）' };
    }

    if (!plan.length) {
      var msg0 = '安装取消/失败' + (skipped.length ? ('（' + skipped.join('；') + '）') : '（无匹配版本或无文件）');
      send({ phase: 'done', name: slug, percent: 100 });
      return { ok: false, added: added, skipped: skipped, msg: msg0 };
    }

    if (plan[0] && plan[0].url) { try { pickBestIp(plan[0].url, signal, false).catch(function () {}); } catch (eW2) {} }
    const filesTotal = plan.length;
    let totalWeight = 0;
    plan.forEach(function (t) { totalWeight += taskWeight(t); t._bytes = 0; t._done = false; if (t.isRoot) rootTotal++; });
    let doneWeight = 0;
    let filesDone = 0;
    let lastEmit = 0;
    let lastPct = -1;
    let lastEmitDone = -1;
    let lastCurrent = '';

    const ctx = {
      signal: signal,
      aborted: function () { return !!(signal && signal.aborted); },
      addTaskBytes: function (task, n) {
        if (!n || task._done) return;
        const w = taskWeight(task);
        const prev = task._bytes || 0;
        const next = Math.min(w, prev + n);
        if (next > prev) {
          task._bytes = next;
          doneWeight += (next - prev);
        };
        emitProgress(false);
      },
      finishTask: function (task) {
        if (task._done) return;
        task._done = true;
        const w = taskWeight(task);
        const prev = task._bytes || 0;
        if (w > prev) { task._bytes = w; doneWeight += (w - prev); }
        filesDone++;
        emitProgress(true);
      }
    };

    function emitProgress(force) {
      const now = Date.now();
      const finished = filesDone >= filesTotal;
      let pct = totalWeight > 0 ? Math.floor((doneWeight / totalWeight) * 100) : 0;
      if (finished) pct = 100; else pct = Math.min(99, Math.max(0, pct));
      if (!force && now - lastEmit < 70 && pct === lastPct && filesDone === lastEmitDone) return;
      lastEmit = now;
      lastEmitDone = filesDone;
      lastPct = pct;
      send({
        phase: 'download',
        name: lastCurrent || slug,
        current: lastCurrent || '',
        percent: pct,
        overall: pct,
        index: filesDone,
        total: filesTotal,
        filesDone: filesDone,
        filesTotal: filesTotal,
        downloadedBytes: Math.round(doneWeight),
        totalBytes: Math.round(totalWeight)
      });
    }

    log('开始并发下载 ' + filesTotal + ' 个文件, 总大小约 ' + Math.round(totalWeight / 1024) + ' KB');

    const results = await mapLimit(plan, FILE_CONCURRENCY, async function (task, idx) {
      if (signal && signal.aborted) return { task: task, err: abortErr() };
      lastCurrent = safeName(task.filename);
      lastEmit = 0; // 立即发一次当前文件名
      emitProgress(true);
      try {
        const res = await fetchTask(task, modsRoot, ctx);
        if (!task._done) ctx.finishTask(task);
        res.task = task;
        return res;
      } catch (e) {
        if (isAbort(e) || (signal && signal.aborted)) return { task: task, aborted: true };
        return { task: task, err: e };
      }
    });

    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      const task = plan[i] || r.task;
      if (r && r.aborted) {
        // 已取消：停止后续
        for (let j = i; j < results.length; j++) { if (results[j] && results[j].err) break; }
        continue;
      }
      if (r && r.ok) {
        if (added.indexOf(r.filename) < 0) added.push(r.filename);
        task.ok = true; task.reused = !!r.reused;
        if (task.isRoot) rootOkCount++;
        if (r.backup) skipped.push(r.filename + '（已备份旧文件为 ' + r.backup + '）');
        log('完成: ' + r.filename + (r.reused ? '（本地复用）' : ''));
      } else {
        const errMsg = (r && r.err && r.err.message) || '下载失败';
        skipped.push(task.filename + '（' + errMsg + '）');
        log('失败: ' + task.filename + ' -> ' + errMsg);
      }
    }

    const aborted = !!(signal && signal.aborted);
    // 取消时给 UI 收尾
    send({ phase: 'done', name: slug, percent: 100 });
    const skipTxt = skipped.length ? ('（' + skipped.join('；') + '）') : '';
    const ok = rootTotal > 0 && rootOkCount >= rootTotal;
    let msg;
    if (aborted) msg = '安装取消/失败（已取消）' + skipTxt;
    else if (ok) msg = '安装完成' + skipTxt + ' · 用时 ' + ((Date.now() - startedAt) / 1000).toFixed(1) + 's';
    else msg = '安装取消/失败' + skipTxt;
    log('结束: ' + msg);
    return { ok: ok, added: added, skipped: skipped, msg: msg };
  }

  // ---------- 扫描（仅解析依赖计划，不下载） ----------
  async function scan(args) {
    const roots = normalizeRoots(args);
    const gameVersion = args && args.gameVersion ? String(args.gameVersion) : '';
    const loader = args && args.loader ? String(args.loader) : '';
    const exclude = args && Array.isArray(args.exclude) ? args.exclude : [];
    const signal = (args && args.signal) || null;
    const log = typeof (args && args.log) === 'function' ? args.log : function () {};
    if (!roots.length) return { ok: false, mods: [], total: 0, deps: 0, skipped: [], msg: '未选择模组' };
    try {
      const resolved = await resolvePlan(roots, gameVersion, signal, log, loader, exclude);
      if (cacheDirty) saveVersionCache();
      const plan = resolved.plan;
      if (!plan.length) {
        return { ok: false, mods: [], total: 0, deps: 0, skipped: resolved.skipped, msg: '未找到可用版本' + (resolved.skipped.length ? '（' + resolved.skipped.join('；') + '）' : '') };
      }
      if (plan[0] && plan[0].url) { try { pickBestIp(plan[0].url, signal, false).catch(function () {}); } catch (eW) {} }
      const ids = [];
      for (let i = 0; i < plan.length; i++) {
        if (plan[i].projectId && ids.indexOf(plan[i].projectId) < 0) ids.push(plan[i].projectId);
      }
      const infos = await fetchProjectsInfo(ids, signal);
      const mods = plan.map(function (p) {
        const info = p.projectId ? infos[p.projectId] : null;
        return {
          slug: (info && info.slug) || p.ref,
          projectId: p.projectId || '',
          name: (info && info.title) || (info && info.slug) || p.ref,
          icon: (info && info.icon_url) || '',
          filename: p.filename,
          size: p.size || 0,
          isRoot: !!p.isRoot,
          dependency: !p.isRoot,
          matched: !!p.matched,
          loaders: p.loaders || [],
          gameVersions: p.gameVersions || []
        };
      });
      const deps = mods.filter(function (m) { return m.dependency; }).length;
      const mismatched = mods.filter(function (m) { return !m.matched; }).map(function (m) { return { slug: m.slug, name: m.name }; });
      return { ok: true, mods: mods, total: mods.length, deps: deps, skipped: resolved.skipped, msg: '', loader: loader || '', gameVersion: gameVersion || '', mismatched: mismatched };
    } catch (e) {
      if (isAbort(e) || (signal && signal.aborted)) return { ok: false, mods: [], total: 0, deps: 0, skipped: [], msg: '已取消' };
      return { ok: false, mods: [], total: 0, deps: 0, skipped: [], msg: '扫描失败：' + ((e && e.message) || '未知错误') };
    }
  }

  return {
    install: install,
    scan: scan,
    clearCaches: function () {
      versionCache = {};
      try { fs.unlinkSync(cacheFile); } catch (e) {}
      ipState = { ip: '', host: '', at: 0, probing: null };
    },
    _internal: {
      pickFromVersions: pickFromVersions,
      slimVersion: slimVersion,
      resolvePlan: resolvePlan,
      fetchTask: fetchTask,
      taskWeight: taskWeight,
      verifyFile: verifyFile,
      sha1File: sha1File,
      normalizeRoots: normalizeRoots,
      fetchProjectsInfo: fetchProjectsInfo,
      getVersions: getVersions,
      pickBestIp: pickBestIp,
      resolveCdnIps: resolveCdnIps,
      state: function () { return { ip: ipState.ip, host: ipState.host, at: ipState.at }; }
    }
  };
}

module.exports = { createModDownloader: createModDownloader };
