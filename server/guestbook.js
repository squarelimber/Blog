'use strict';
/* ChocoCake 留言板后端：零依赖 Node HTTP 服务 + JSON 文件存储（原子写入）。
   GET  /api/messages  -> { ok, messages }（新→旧，最多 200 条）
   POST /api/messages  -> { ok, message? }（name 0-30 字，message 1-500 字，honeypot 字段 website 必须为空）
   限频：同一 IP 每 30 秒最多 1 条、每小时最多 5 条。 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT || 3999);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const FILE = path.join(DATA_DIR, 'messages.json');
const MAX_NAME = 30;
const MAX_MSG = 500;
const MAX_LIST = 200;
const KEEP = 2000;
const MIN_GAP_MS = 30 * 1000;
const HOURLY_MAX = 5;
const HOUR_MS = 60 * 60 * 1000;
const BODY_LIMIT = 8192;

fs.mkdirSync(DATA_DIR, { recursive: true });

let messages = load();
let writeChain = Promise.resolve();

function load() {
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (!Array.isArray(raw)) return [];
    return raw.filter(m => m && typeof m.id === 'string' && typeof m.name === 'string' && typeof m.message === 'string' && typeof m.created_at === 'string');
  } catch {
    return [];
  }
}

function persist() {
  writeChain = writeChain.then(() => new Promise((resolve, reject) => {
    const tmp = FILE + '.tmp';
    fs.writeFile(tmp, JSON.stringify(messages.slice(-KEEP), null, 2), err => {
      if (err) return reject(err);
      fs.rename(tmp, FILE, err2 => (err2 ? reject(err2) : resolve()));
    });
  })).catch(err => console.error('[guestbook] persist failed:', err.message));
  return writeChain;
}

const rateHits = new Map();
function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) {
    const first = String(fwd).split(',')[0].trim();
    if (first) return first;
  }
  return req.socket.remoteAddress || 'unknown';
}
function rateCheck(ip) {
  const now = Date.now();
  const hits = (rateHits.get(ip) || []).filter(t => now - t < HOUR_MS);
  if (hits.length >= HOURLY_MAX) return { ok: false, code: 429, msg: '今天留言有点多，歇一会儿再来吧。' };
  if (hits.length && now - hits[hits.length - 1] < MIN_GAP_MS) return { ok: false, code: 429, msg: '手太快了，30 秒后再发一条吧。' };
  hits.push(now);
  rateHits.set(ip, hits);
  if (rateHits.size > 10000) rateHits.clear();
  return { ok: true };
}

function sendJson(res, status, obj, extraHeaders) {
  const body = JSON.stringify(obj);
  const headers = Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  }, extraHeaders || {});
  res.writeHead(status, headers);
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > BODY_LIMIT) {
        reject(new Error('too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname.replace(/\/+$/, '') || '/';
  try {
    if (p === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, count: messages.length });
    }
    if (p === '/api/messages' && req.method === 'GET') {
      const list = messages.slice(-MAX_LIST).reverse().map(m => ({ id: m.id, name: m.name, message: m.message, created_at: m.created_at }));
      return sendJson(res, 200, { ok: true, messages: list });
    }
    if (p === '/api/messages' && req.method === 'POST') {
      const ip = clientIp(req);
      const raw = await readBody(req);
      let data;
      try {
        data = JSON.parse(raw || '{}');
      } catch {
        return sendJson(res, 400, { ok: false, message: '请求格式不对，刷新页面再试一次。' });
      }
      if (typeof data.website === 'string' && data.website.trim() !== '') {
        return sendJson(res, 201, { ok: true, id: null });
      }
      const name = typeof data.name === 'string' ? data.name.trim().slice(0, MAX_NAME) : '';
      const message = typeof data.message === 'string' ? data.message.trim() : '';
      if (!message || message.length > MAX_MSG) {
        return sendJson(res, 400, { ok: false, message: '留言不能为空，且最多 500 字。' });
      }
      const gate = rateCheck(ip);
      if (!gate.ok) return sendJson(res, gate.code, { ok: false, message: gate.msg });
      const entry = {
        id: crypto.randomUUID(),
        name: name || '匿名',
        message,
        created_at: new Date().toISOString()
      };
      messages.push(entry);
      persist();
      return sendJson(res, 201, { ok: true, id: entry.id, created_at: entry.created_at });
    }
    return sendJson(res, 404, { ok: false, message: 'not found' });
  } catch (err) {
    console.error('[guestbook] request error:', err.message);
    return sendJson(res, 500, { ok: false, message: '服务器开小差了，稍后再试。' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('[guestbook] listening on :' + PORT + ' (data: ' + FILE + ')');
});

function shutdown(sig) {
  console.log('[guestbook] received ' + sig + ', shutting down gracefully...');
  server.close(() => {
    Promise.resolve(writeChain).finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
