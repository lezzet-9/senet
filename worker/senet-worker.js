// SENET on iPhone / iPad: this small Cloudflare server
//  1) serves the SENET web app (its files live in the GitHub repository lezzet-9/senet, folder docs),
//  2) relays the library from the subscription server (any port, even 8080), and
//  3) relays poster pictures that come over plain http.
// Videos never pass through here: they go straight from the subscription server to VLC.
import { connect } from 'cloudflare:sockets';

// The subscription servers the library may come from. Add a new one here if your provider changes server.
const HOSTS = ['66166.life', 'heek33.xyz'];

const REPO = 'https://raw.githubusercontent.com/lezzet-9/senet/main/docs';
const UA = 'VLC/3.0.20 LibVLC/3.0.20';
const TYPES = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8', webmanifest: 'application/manifest+json', png: 'image/png',
  jpg: 'image/jpeg', svg: 'image/svg+xml', ico: 'image/x-icon', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf',
};

export default {
  async fetch(request) {
    try {
      const u = new URL(request.url);
      if (request.method !== 'GET' && request.method !== 'HEAD') return text('Method not allowed', 405);
      if (u.pathname === '/api') return await api(u.searchParams.get('url'), 0);
      if (u.pathname === '/img') return await img(u.searchParams.get('url'));
      return await file(u.pathname);
    } catch (e) {
      return text('SENET relay error: ' + (e && e.message || e), 502);
    }
  },
};

const text = (s, status = 200) => new Response(s, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

function target(raw) {
  let t;
  try { t = new URL(raw || ''); } catch (e) { return null; }
  return t.protocol === 'http:' || t.protocol === 'https:' ? t : null;
}

const standardPort = t => !t.port || (t.protocol === 'http:' && t.port === '80') || (t.protocol === 'https:' && t.port === '443');

/* ---------- the app's own files ---------- */
async function file(path) {
  if (path === '/' || path === '') path = '/index.html';
  if (path.includes('..') || path.includes('//')) return text('Bad path', 400);
  const r = await fetch(REPO + path, { cf: { cacheTtl: 120, cacheEverything: true } });
  if (!r.ok) return text('Not found', 404);
  const ext = path.split('.').pop().toLowerCase();
  return new Response(r.body, {
    headers: {
      'content-type': TYPES[ext] || 'application/octet-stream',
      'cache-control': ext === 'html' ? 'no-cache' : 'public, max-age=300',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    },
  });
}

/* ---------- the library (player_api.php) ---------- */
async function api(raw, depth) {
  const t = target(raw);
  if (!t) return text('Bad url', 400);
  const host = t.hostname.toLowerCase();
  // only the subscription servers listed above; a redirect they send is followed wherever it goes
  if (depth === 0 && !HOSTS.some(h => host === h || host.endsWith('.' + h))) return text('This server is not in the HOSTS list of the SENET Cloudflare server', 403);
  const r = await get(t, false);
  if ([301, 302, 303, 307, 308].includes(r.status) && depth < 3) {
    const loc = r.headers.get('location');
    if (loc) return api(new URL(loc, t).href, depth + 1);
  }
  return new Response(r.body, { status: r.status, headers: { 'content-type': r.headers.get('content-type') || 'application/json', 'cache-control': 'no-store' } });
}

/* ---------- poster pictures ---------- */
async function img(raw) {
  const t = target(raw);
  if (!t) return text('Bad url', 400);
  const r = await get(t, true);
  const ct = r.headers.get('content-type') || '';
  if (r.status !== 200 || !ct.startsWith('image/')) return new Response(null, { status: 404 });
  return new Response(r.body, { headers: { 'content-type': ct, 'cache-control': 'public, max-age=604800' } });
}

async function get(t, cache) {
  if (standardPort(t)) {
    const r = await fetch(t.href, { headers: { 'User-Agent': UA }, redirect: 'manual', cf: cache ? { cacheTtl: 604800, cacheEverything: true } : undefined });
    return { status: r.status, headers: r.headers, body: r.body };
  }
  return raw(t);   // Cloudflare's fetch ignores ports like 8080, so speak HTTP over a direct connection
}

async function raw(t) {
  const sock = connect({ hostname: t.hostname, port: Number(t.port) }, { secureTransport: t.protocol === 'https:' ? 'on' : 'off' });
  const w = sock.writable.getWriter();
  // HTTP/1.0 keeps the answer simple: no chunked encoding, the connection closes at the end
  await w.write(new TextEncoder().encode(
    `GET ${t.pathname}${t.search} HTTP/1.0\r\nHost: ${t.host}\r\nUser-Agent: ${UA}\r\nAccept: */*\r\nAccept-Encoding: identity\r\nConnection: close\r\n\r\n`));
  w.releaseLock();
  const reader = sock.readable.getReader();
  let buf = new Uint8Array(0), end = -1;
  while (end < 0) {
    const { value, done } = await reader.read();
    if (done) break;
    const n = new Uint8Array(buf.length + value.length); n.set(buf); n.set(value, buf.length); buf = n;
    end = headerEnd(buf);
    if (end < 0 && buf.length > 65536) throw new Error('answer too long before the body');
  }
  if (end < 0) throw new Error('the server closed the connection');
  const lines = new TextDecoder().decode(buf.subarray(0, end)).split('\r\n');
  let status = parseInt((lines[0] || '').split(' ')[1], 10);
  if (!(status >= 200 && status <= 599)) status = 502;
  const headers = new Headers();
  for (const l of lines.slice(1)) { const i = l.indexOf(':'); if (i > 0) { try { headers.append(l.slice(0, i).trim(), l.slice(i + 1).trim()); } catch (e) { } } }
  const rest = buf.subarray(end + 4);
  const body = new ReadableStream({
    start(c) { if (rest.length) c.enqueue(rest); },
    async pull(c) {
      const { value, done } = await reader.read();
      if (done) { c.close(); try { sock.close(); } catch (e) { } } else c.enqueue(value);
    },
    cancel() { try { sock.close(); } catch (e) { } },
  });
  return { status, headers, body };
}

function headerEnd(b) {
  for (let i = 0; i + 3 < b.length; i++) if (b[i] === 13 && b[i + 1] === 10 && b[i + 2] === 13 && b[i + 3] === 10) return i;
  return -1;
}
