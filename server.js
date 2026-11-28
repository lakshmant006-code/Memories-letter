// Tiny server for Render (or any Node 18+ host): serves the site and keeps letters under short ids.
// Letters are small text files in DATA_DIR. Without a persistent disk they last until the server restarts.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');

const ROOT = __dirname;
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const PORT = process.env.PORT || 3000;
const MAX_BODY = 400 * 1024;
fs.mkdirSync(DATA_DIR, { recursive: true });

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.json': 'application/json' };
const PUBLIC = /^\/(index\.html|style\.css|script\.js|letter\.js|assets\/[\w.-]+)?$/;

const hits = new Map();                     // ip -> [timestamps]: 40 new letters per hour per visitor
function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter(t => now - t < 3600e3);
  list.push(now); hits.set(ip, list); return list.length > 40;
}
const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x'), p = decodeURIComponent(url.pathname);

  if (req.method === 'POST' && p === '/api/letters') {
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    if (limited(ip)) return send(res, 429, '{"error":"slow down"}');
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { send(res, 413, '{"error":"too big"}'); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      try {
        const { k, d } = JSON.parse(Buffer.concat(chunks).toString());
        if (!['m', 'p'].includes(k) || typeof d !== 'string' || !/^[A-Za-z0-9_-]+$/.test(d)) return send(res, 400, '{"error":"bad letter"}');
        const id = Array.from(crypto.randomBytes(8), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
        fs.writeFileSync(path.join(DATA_DIR, id + '.json'), JSON.stringify({ k, d, t: Date.now() }));
        send(res, 200, JSON.stringify({ id }));
      } catch (e) { send(res, 400, '{"error":"bad request"}'); }
    });
    return;
  }

  const m = req.method === 'GET' && /^\/api\/letters\/([a-z0-9]{8})$/.exec(p);
  if (m) {
    try { const f = JSON.parse(fs.readFileSync(path.join(DATA_DIR, m[1] + '.json'), 'utf8')); return send(res, 200, JSON.stringify({ k: f.k, d: f.d })); }
    catch (e) { return send(res, 404, '{"error":"not found"}'); }
  }

  if (req.method === 'GET' && PUBLIC.test(p)) {
    const file = path.join(ROOT, p === '/' ? 'index.html' : p);
    fs.readFile(file, (err, buf) => {
      if (err) return send(res, 404, 'Not found', 'text/plain');
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
      res.end(buf);
    });
    return;
  }
  send(res, 404, 'Not found', 'text/plain');
}).listen(PORT, () => console.log('Memories letter on port ' + PORT));
