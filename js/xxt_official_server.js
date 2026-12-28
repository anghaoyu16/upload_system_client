// 为内嵌的官方学习通聊天页面提供本地静态服务（ES Module 不能从 file:// 加载）
const http = require('http');
const fs = require('fs');
const path = require('path');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4'
};

let server = null;
let baseUrl = '';

function startXxtOfficialServer(rootDir) {
  if (server) return Promise.resolve(baseUrl);
  const root = path.resolve(rootDir);
  return new Promise(function(resolve, reject) {
    const srv = http.createServer(function(req, res) {
      let pathname;
      try {
        pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      } catch (e) {
        res.writeHead(400);
        res.end('Bad Request');
        return;
      }
      if (pathname === '/' || pathname === '') pathname = '/index.html';
      const filePath = path.resolve(root, '.' + pathname);
      if (filePath !== root && !filePath.startsWith(root + path.sep)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      fs.readFile(filePath, function(err, data) {
        if (err) {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': 'no-cache'
        });
        res.end(data);
      });
    });
    srv.on('error', function(err) {
      server = null;
      reject(err);
    });
    srv.listen(0, '127.0.0.1', function() {
      server = srv;
      baseUrl = 'http://127.0.0.1:' + srv.address().port;
      console.log('[Main] xxt-official server started:', baseUrl);
      resolve(baseUrl);
    });
  });
}

module.exports = { startXxtOfficialServer };
