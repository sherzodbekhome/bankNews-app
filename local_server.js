// BankNews frontend uchun Python'siz lokal statik server.
// Faqat 127.0.0.1 da ishlaydi; maxfiy fayllarni bermaydi.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const root = path.resolve(__dirname);
const port = Number(process.argv[2] || 3000);
const privateNames = new Set(['firebase_key.json', 'secrets.py', 'config.py']);
const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

function isPrivate(relative) {
  const parts = relative.split(path.sep).filter(Boolean);
  if (parts.some(part => part.startsWith('.'))) return true;
  const name = (parts.at(-1) || '').toLowerCase();
  return privateNames.has(name) || name.startsWith('service_account') || /\.(env|pem|key)$/.test(name);
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }); res.end(); return;
  }
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); }
  catch { res.writeHead(400); res.end('Bad request'); return; }
  const requested = pathname === '/' ? '/index.html' : (pathname.endsWith('/') ? `${pathname}index.html` : pathname);
  const file = path.resolve(root, `.${requested}`);
  if (!file.startsWith(root + path.sep) || isPrivate(path.relative(root, file))) {
    res.writeHead(404); res.end('Not found'); return;
  }
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, {
      'Content-Type': mime[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Statik server: http://127.0.0.1:${port}/frontend/ (to'xtatish: Ctrl+C)`);
});
