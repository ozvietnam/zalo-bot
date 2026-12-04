// core/webchat-security.js — Bảo mật WebChat, chống IDOR/CSRF/SSRF & bảo vệ /metrics (Spec 016).
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { join } from 'node:path';

export const DEFAULT_WEBCHAT_ORIGINS = 'https://uythacnhapkhau.com,https://www.uythacnhapkhau.com,https://thutucxuatnhapkhau.com,https://chatbot.uythacnhapkhau.com,https://letan-web.uythacnhapkhau.com';
const SAFE_HOST_RE = /^(?:127\.0\.0\.1|localhost|(?:[a-z0-9-]+\.)*uythacnhapkhau\.com)(?::\d{1,5})?$/i;

export function corsHeaders(allowedOrigins, reqOrigin) {
  const origin = allowedOrigins === '*'
    ? '*'
    : (reqOrigin && String(allowedOrigins || '').split(',').map((x) => x.trim()).includes(reqOrigin) ? reqOrigin : '');
  const h = { 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, x-webchat-secret, x-visitor-token' };
  if (origin) h['Access-Control-Allow-Origin'] = origin;
  if (allowedOrigins !== '*') h.Vary = 'Origin';
  return h;
}

export function safeEqualStr(a, b) {
  const ba = Buffer.from(String(a ?? ''), 'utf8');
  const bb = Buffer.from(String(b ?? ''), 'utf8');
  return ba.length > 0 && ba.length === bb.length && timingSafeEqual(ba, bb);
}

export function signVisitorToken(visitorId, secret) {
  return createHmac('sha256', String(secret || '')).update(`wc-v1:${String(visitorId || '')}`).digest('hex').slice(0, 32);
}

export function verifyVisitorToken(visitorId, token, secret) {
  if (!visitorId || !token || !secret) return false;
  return safeEqualStr(String(token).trim(), signVisitorToken(visitorId, secret));
}

export function extractVisitorToken(req, url, visitorId) {
  const hdr = req?.headers?.['x-visitor-token'];
  if (typeof hdr === 'string' && hdr.trim()) return hdr.trim();
  const q = url?.searchParams?.get('token');
  if (q && q.trim()) return q.trim();
  const rawCookie = String(req?.headers?.cookie || '');
  for (const part of rawCookie.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() !== 'oz_wc_tok') continue;
    let val = '';
    try { val = decodeURIComponent(part.slice(idx + 1).trim()); } catch { return ''; }
    const dot = val.indexOf('.');
    if (dot > 0 && val.slice(0, dot) === visitorId) return val.slice(dot + 1).trim();
  }
  return '';
}

export function buildVisitorCookie(visitorId, token, isSecure = false) {
  return `oz_wc_tok=${encodeURIComponent(`${visitorId}.${token}`)}; Path=/api/webchat; HttpOnly; SameSite=Lax; Max-Age=2592000${isSecure ? '; Secure' : ''}`;
}

export function isPrivateIpv4Octets(o) {
  if (!Array.isArray(o) || o.length !== 4 || o.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  if (o[0] === 0 || o[0] === 10 || o[0] === 127) return true;
  if (o[0] === 169 && o[1] === 254) return true;
  if (o[0] === 172 && o[1] >= 16 && o[1] <= 31) return true;
  if (o[0] === 192 && o[1] === 168) return true;
  if (o[0] === 100 && o[1] >= 64 && o[1] <= 127) return true;
  return o[0] >= 224;
}

export function isPrivateOrReservedIp(ip) {
  const clean = String(ip || '').trim().replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  const kind = isIP(clean);
  if (kind === 4) return isPrivateIpv4Octets(clean.split('.').map(Number));
  if (kind !== 6) return true;
  if (clean === '::' || clean === '::1') return true;
  const v4Dot = clean.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (v4Dot) return isPrivateIpv4Octets(v4Dot[1].split('.').map(Number));
  const v4Hex = clean.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (v4Hex) {
    const hi = parseInt(v4Hex[1], 16), lo = parseInt(v4Hex[2], 16);
    return isPrivateIpv4Octets([(hi >> 8) & 255, hi & 255, (lo >> 8) & 255, lo & 255]);
  }
  const head = clean.split(':')[0];
  return head.startsWith('fc') || head.startsWith('fd') || /^fe[89ab]/.test(head) || head.startsWith('ff');
}

export function resolveClientIp(req, { trustCf = /^(1|true|yes)$/i.test(process.env.TRUST_CF || '0') } = {}) {
  const remote = String(req?.socket?.remoteAddress || req?.connection?.remoteAddress || '').trim();
  if (remote && isPrivateOrReservedIp(remote)) {
    const cf = trustCf ? String(req?.headers?.['cf-connecting-ip'] || '').trim() : '';
    if (cf && isIP(cf)) return cf;
    const xffList = String(req?.headers?.['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
    for (let i = xffList.length - 1; i >= 0; i--) {
      if (isIP(xffList[i]) && !isPrivateOrReservedIp(xffList[i])) return xffList[i];
    }
    if (xffList[0]) return xffList[0];
  }
  return remote || 'unknown';
}

export function isLoopbackDirect(req) {
  const h = req?.headers || {};
  if (h['x-forwarded-for'] || h['x-real-ip'] || h['cf-connecting-ip']) return false;
  const remote = String(req?.socket?.remoteAddress || req?.connection?.remoteAddress || '').trim().toLowerCase();
  return remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
}

export function canReadMetrics(req, metricsToken = '') {
  const tok = String(metricsToken || '').trim();
  if (tok) {
    const m = /^Bearer\s+(.+)$/i.exec(String(req?.headers?.authorization || '').trim());
    return safeEqualStr(m ? m[1].trim() : '', tok);
  }
  return isLoopbackDirect(req);
}

export function resolveSafeMediaBaseOrigin(req, publicBaseUrl = '') {
  const pub = String(publicBaseUrl || '').trim();
  if (/^https?:\/\//i.test(pub)) return pub.replace(/\/+$/, '');
  const host = String(req?.headers?.host || '').trim();
  if (SAFE_HOST_RE.test(host)) {
    const isLocal = /^(?:127\.0\.0\.1|localhost)(?::|$)/i.test(host);
    return `${isLocal ? 'http' : 'https'}://${host}`;
  }
  return `http://127.0.0.1:${req?.socket?.localPort || 3000}`;
}

export async function validateExternalMediaUrl(rawUrl, { resolveDns = false } = {}) {
  let u;
  try { u = new URL(String(rawUrl || '').trim()); } catch { return { ok: false, reason: 'invalid-url' }; }
  if (u.protocol !== 'https:' || u.username || u.password) return { ok: false, reason: 'protocol-or-auth' };
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.nip.io')) {
    return { ok: false, reason: 'blocked-host' };
  }
  if (isIP(host)) return isPrivateOrReservedIp(host) ? { ok: false, reason: 'private-ip' } : { ok: true, url: u.href };
  if (resolveDns) {
    let addrs = [];
    try { addrs = await lookup(host, { all: true }); } catch { return { ok: false, reason: 'dns-failed' }; }
    if (!addrs.length || addrs.some((a) => isPrivateOrReservedIp(a.address))) return { ok: false, reason: 'dns-private-ip' };
  }
  return { ok: true, url: u.href };
}

export function sendJson(res, code, body, extraHeaders = {}) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders });
  res.end(JSON.stringify(body));
}

export function readJsonBody(req, maxBytes) {
  return new Promise((resolve) => {
    const chunks = [];
    let total = 0, tooBig = false, doneFlag = false;
    const done = (v) => { if (!doneFlag) { doneFlag = true; resolve(v); } };
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) { tooBig = true; chunks.length = 0; return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (tooBig) return done({ status: 413, error: 'payload-too-large' });
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return done({ status: 400, error: 'invalid-json' });
      try {
        const data = JSON.parse(raw);
        done(!data || typeof data !== 'object' || Array.isArray(data) ? { status: 400, error: 'invalid-body' } : { data });
      } catch { done({ status: 400, error: 'invalid-json' }); }
    });
    req.on('error', () => done({ status: 400, error: 'invalid-body' }));
  });
}

export function createRateLimiter(now = () => new Date()) {
  const hits = new Map();
  return (key, limit) => {
    const t = now().getTime();
    const list = (hits.get(key) || []).filter((ts) => t - ts < 60_000);
    list.push(t);
    hits.set(key, list);
    if (hits.size > 2000) for (const [k, arr] of hits) if (!arr.some((ts) => t - ts < 60_000)) hits.delete(k);
    return list.length > limit;
  };
}

const DATA_URL_RE = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i;
const EXT_BY_MIME = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

export function saveInlinePhoto(dataUrl, baseOrigin, mediaDir) {
  const m = DATA_URL_RE.exec(String(dataUrl || ''));
  if (!m || !mediaDir) return null;
  const buf = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
  if (buf.length === 0 || buf.length > 2_000_000) return { error: 'photo-too-large' };
  const fileName = `${createHash('sha1').update(buf).digest('hex').slice(0, 24)}.${EXT_BY_MIME[m[1].toLowerCase()] || 'png'}`;
  const fullPath = join(mediaDir, fileName);
  if (!existsSync(fullPath)) writeFileSync(fullPath, buf);
  return { photoUrl: `${baseOrigin}/api/webchat/media/${fileName}`, fileName };
}

export function resolveWebchatSecret({ dataDir = ':memory:', env = {}, opts = {}, fallback = '' } = {}) {
  const direct = String(opts?.sessionSecret ?? env?.WEBCHAT_SECRET ?? '').trim();
  if (direct) return direct;
  if (dataDir && dataDir !== ':memory:') {
    const p = join(dataDir, 'webchat-session.key');
    if (existsSync(p)) {
      const saved = readFileSync(p, 'utf8').trim();
      if (saved) return saved;
    }
    const created = randomBytes(32).toString('hex');
    writeFileSync(p, created, { mode: 0o600 });
    return created;
  }
  return fallback || randomBytes(32).toString('hex');
}
