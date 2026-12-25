/* woff2 压缩/解压 worker：避免阻塞主进程 */
'use strict';
const { parentPort, workerData } = require('worker_threads');
const wawoff2 = require('wawoff2');

(async function () {
  try {
    const op = workerData && workerData.op;
    const buf = Buffer.from(workerData && workerData.buffer);
    let res;
    if (op === 'compress') res = await wawoff2.compress(buf);
    else res = await wawoff2.decompress(buf);
    parentPort.postMessage({ ok: true, buffer: Buffer.from(res) });
  } catch (e) {
    parentPort.postMessage({ ok: false, error: (e && e.message) || String(e) });
  }
})();
