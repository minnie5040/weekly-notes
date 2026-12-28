// 플레이 코드로 방을 나누는 작은 게임 서버. 외부 패키지가 필요 없다.
// 방은 메모리에만 있어서 서버가 다시 켜지면 사라진다.
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = process.env.PORT || 3000;
const file = f => fs.readFileSync(path.join(__dirname, 'public', f), 'utf8');
const page = file('index.html').replace('<title>', '<meta name="robots" content="noindex"><script src="/net.js"></script>\n<title>');
const net = file('net.js');

const rooms = new Map(); // 코드 -> {docs, v, used, streams}
const PATH = /^rooms\/([A-Z0-9]{4,6})(?:\/((?:seats|chat)\/[\w-]{1,40}|state\/game))?$/;
const MAX_ROOMS = 500, IDLE = 24 * 3600e3, MAX_BODY = 64 * 1024, MAX_DOCS = 60;

const send = (res, code, data) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
};
const frame = r => `data: ${JSON.stringify({ v: r.v, docs: r.docs })}\n\n`;
const parse = p => { const m = PATH.exec(p || ''); return m && { code: m[1], key: m[2] || '' }; };

function write(res, body) {
  const p = parse(body.p);
  const ok = body.v === null || (typeof body.v === 'object' && !Array.isArray(body.v));
  if (!p || !ok) return send(res, 400, { code: 'invalid_argument' });
  let r = rooms.get(p.code);
  if (!p.key) {
    if (r || body.v === null) return send(res, 409, { code: 'unavailable' });
    if (rooms.size >= MAX_ROOMS) return send(res, 503, { code: 'quota_exceeded' });
    rooms.set(p.code, { docs: {}, v: 1, used: Date.now(), streams: new Set() });
    return send(res, 200, { v: 1 });
  }
  if (!r) return send(res, 404, { code: 'unavailable' });
  if (body.v === null) delete r.docs[p.key];
  else if (!(p.key in r.docs) && Object.keys(r.docs).length >= MAX_DOCS) return send(res, 503, { code: 'quota_exceeded' });
  else r.docs[p.key] = body.v;
  r.v++; r.used = Date.now();
  const f = frame(r);
  r.streams.forEach(s => s.write(f));
  send(res, 200, { v: r.v });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Referrer-Policy': 'no-referrer' });
    return res.end(page);
  }
  if (req.method === 'GET' && url.pathname === '/net.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
    return res.end(net);
  }
  if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true });
  if (req.method === 'GET' && url.pathname === '/api/room') return send(res, 200, { exists: rooms.has(url.searchParams.get('code')) });
  if (req.method === 'GET' && url.pathname === '/api/stream') {
    const r = rooms.get(url.searchParams.get('code'));
    if (!r) return send(res, 404, { code: 'unavailable' });
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
    res.write(frame(r)); r.streams.add(res); r.used = Date.now();
    return req.on('close', () => r.streams.delete(res));
  }
  if (req.method === 'POST' && url.pathname === '/api/doc') {
    let s = '', big = false;
    req.setEncoding('utf8');
    req.on('data', d => { if (big) return; s += d; if (s.length > MAX_BODY) { big = true; send(res, 413, { code: 'invalid_argument' }); } });
    return req.on('end', () => {
      if (big) return;
      let b; try { b = JSON.parse(s); } catch { return send(res, 400, { code: 'invalid_argument' }); }
      if (!b || typeof b !== 'object') return send(res, 400, { code: 'invalid_argument' });
      write(res, b);
    });
  }
  send(res, 404, { code: 'not_found' });
});

setInterval(() => rooms.forEach((r, code) => {
  if (!r.streams.size && Date.now() - r.used > IDLE) rooms.delete(code);
  else r.streams.forEach(s => s.write(': ping\n\n'));
}), 25e3);

server.listen(PORT, '0.0.0.0', () => console.log('http://localhost:' + PORT));
