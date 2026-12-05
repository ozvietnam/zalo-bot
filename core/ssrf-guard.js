// core/ssrf-guard.js — Kiểm định URL/IP/DNS chống SSRF & DNS Rebinding TOCTOU (Spec 017, ZALO-R2-04).
import { lookup } from 'node:dns/promises';
import https from 'node:https';
import { isIP } from 'node:net';

const BLOCKED_EXACT_HOSTS = new Set(['localhost', 'metadata.google.internal']);
const BLOCKED_HOST_SUFFIXES = ['.localhost', '.local', '.internal', '.localdomain'];
const REBIND_HOST_RE = /(?:^|\.)(?:nip\.io|sslip\.io|xip\.io|localtest\.me|lvh\.me)$/i;

export function isPrivateIpv4Octets(o) {
  if (!Array.isArray(o) || o.length !== 4 || o.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b, c] = o;
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && ((b === 0 && c === 0) || b === 168)) || (a === 198 && (b === 18 || b === 19))
    || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

function expandHextetGroup(parts) {
  const out = [];
  for (const p of parts) {
    if (!p) continue;
    if (p.includes('.')) {
      const octs = p.split('.').map(Number);
      if (octs.length !== 4 || octs.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
      out.push((octs[0] << 8) | octs[1], (octs[2] << 8) | octs[3]);
    } else {
      const val = parseInt(p, 16);
      if (!Number.isInteger(val) || val < 0 || val > 0xffff) return null;
      out.push(val);
    }
  }
  return out;
}

/** Phân tích mọi IPv6 hợp lệ thành 8 hextet 16-bit (w0..w7). */
export function parseIpv6Hextets(ip) {
  const clean = String(ip || '').trim().replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  if (isIP(clean) !== 6) return null;
  const dbl = clean.indexOf('::');
  if (dbl >= 0) {
    const left = expandHextetGroup(clean.slice(0, dbl).split(':'));
    const right = expandHextetGroup(clean.slice(dbl + 2).split(':'));
    if (!left || !right || left.length + right.length > 8) return null;
    return [...left, ...new Array(8 - left.length - right.length).fill(0), ...right];
  }
  const words = expandHextetGroup(clean.split(':'));
  return words && words.length === 8 ? words : null;
}

const v4WordsPrivate = (hi, lo) => isPrivateIpv4Octets([(hi >> 8) & 255, hi & 255, (lo >> 8) & 255, lo & 255]);

export function isPrivateOrReservedIp(ip) {
  const clean = String(ip || '').trim().replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  const kind = isIP(clean);
  if (kind === 4) return isPrivateIpv4Octets(clean.split('.').map(Number));
  if (kind !== 6) return true;
  const w = parseIpv6Hextets(clean);
  if (!w) return true;
  const [w0, w1, w2, w3, w4, w5, w6, w7] = w;
  if (w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0 && w5 === 0) return true; // ::/96 gồm ::, ::1, ::127.0.0.1
  if (w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0 && w5 === 0xffff) return v4WordsPrivate(w6, w7);
  if (w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0xffff && w5 === 0) return v4WordsPrivate(w6, w7);
  if (w0 === 0x0064 && w1 === 0xff9b && w2 === 0 && w3 === 0 && w4 === 0 && w5 === 0) return true; // NAT64 64:ff9b::/96
  if (w0 === 0x0064 && w1 === 0xff9b && w2 === 0x0001) return true; // NAT64 64:ff9b:1::/48
  if (w0 === 0x0100 && w1 === 0 && w2 === 0 && w3 === 0) return true; // Discard 100::/64
  if (w0 === 0x2001 && (w1 === 0x0000 || w1 === 0x0db8)) return true; // Teredo 2001::/32 & Doc 2001:db8::/32
  if (w0 === 0x2002) return true; // 6to4 2002::/16
  if ((w0 & 0xfe00) === 0xfc00) return true; // ULA fc00::/7
  if ((w0 & 0xffc0) === 0xfe80 || (w0 & 0xffc0) === 0xfec0) return true; // Link-local fe80::/10 & fec0::/10
  return (w0 & 0xff00) === 0xff00; // Multicast ff00::/8
}

export async function validateExternalMediaUrl(rawUrl, { resolveDns = false, lookupFn = lookup } = {}) {
  let u;
  try { u = new URL(String(rawUrl || '').trim()); } catch { return { ok: false, reason: 'invalid-url' }; }
  if (u.protocol !== 'https:' || u.username || u.password) return { ok: false, reason: 'protocol-or-auth' };
  const rawHost = u.hostname.replace(/^\[|\]$/g, '');
  if (rawHost.includes('%')) return { ok: false, reason: 'blocked-host' };
  const host = rawHost.replace(/\.+$/, '').toLowerCase();
  if (!host || (u.hostname.startsWith('[') && !isIP(host))) return { ok: false, reason: 'invalid-url' };
  if (BLOCKED_EXACT_HOSTS.has(host) || BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s)) || REBIND_HOST_RE.test(host)) {
    return { ok: false, reason: 'blocked-host' };
  }
  const base = { ok: true, url: u.href, host, port: u.port || '443', explicitPort: u.port || '', pathname: u.pathname, search: u.search };
  const ipKind = isIP(host);
  if (ipKind) return isPrivateOrReservedIp(host) ? { ok: false, reason: 'private-ip' } : { ...base, addresses: [{ address: host, family: ipKind }] };
  if (!resolveDns) return { ...base, addresses: [] };
  let raw;
  try { raw = await lookupFn(host, { all: true }); } catch { return { ok: false, reason: 'dns-failed' }; }
  const addrs = Array.isArray(raw) ? raw : (raw?.address ? [raw] : []);
  if (!addrs.length || addrs.some((a) => !a?.address || isPrivateOrReservedIp(a.address))) return { ok: false, reason: 'dns-private-ip' };
  return { ...base, addresses: addrs };
}

const errWith = (msg, extra) => Object.assign(new Error(msg), extra);
const parseCl = (h) => {
  const v = typeof h?.get === 'function' ? h.get('content-length')
    : (h && Object.entries(h).find(([k]) => k.toLowerCase() === 'content-length')?.[1]);
  return v != null && String(v).trim() !== '' ? Number(v) : NaN;
};

/** Đọc body Response có trần maxBytes theo từng chunk (tránh OOM khi server bỏ qua content-length). */
export async function readCappedResponse(res, maxBytes) {
  const cl = parseCl(res?.headers);
  if (Number.isFinite(cl) && cl > maxBytes) throw errWith('ảnh quá lớn', { reason: 'too-large' });
  const reader = res?.body?.getReader?.();
  if (!reader) {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw errWith('ảnh quá lớn', { reason: 'too-large' });
    return buf;
  }
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const buf = Buffer.isBuffer(value) ? value : Buffer.from(value);
      total += buf.length;
      if (total > maxBytes) { await reader.cancel?.().catch(() => {}); throw errWith('ảnh quá lớn', { reason: 'too-large' }); }
      chunks.push(buf);
    }
  } finally { reader.releaseLock?.(); }
  return Buffer.concat(chunks);
}

/** Tải nhị phân HTTPS qua node:https với lookup ghim đúng IP công cộng, agent: false và tổng deadline. */
export async function pinnedDownloadBuffer(rawUrl, { lookupFn = lookup, httpsModule = https, maxBytes = 8_000_000, timeoutMs = 20000 } = {}) {
  const check = await validateExternalMediaUrl(rawUrl, { resolveDns: true, lookupFn });
  if (!check.ok) throw errWith(`địa chỉ ảnh không hợp lệ (${check.reason})`, { reason: 'invalid-url' });
  const pinned = check.addresses[0];
  if (!pinned?.address || isPrivateOrReservedIp(pinned.address)) throw errWith('địa chỉ ảnh không hợp lệ (dns-private-ip)', { reason: 'invalid-url' });
  const pinnedFamily = pinned.family || isIP(pinned.address) || 4;
  const limitMs = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 20000;
  const pinnedLookup = (_host, opts, cb) => {
    const callback = typeof opts === 'function' ? opts : cb;
    return typeof opts === 'object' && opts?.all ? callback(null, [{ address: pinned.address, family: pinnedFamily }]) : callback(null, pinned.address, pinnedFamily);
  };

  return new Promise((resolve, reject) => {
    let settled = false, req = null, resRef = null;
    const fail = (err) => {
      if (settled) return;
      settled = true; clearTimeout(deadline);
      try { resRef?.destroy?.(); } catch {}
      try { req?.destroy?.(); } catch {}
      reject(err);
    };
    const deadline = setTimeout(() => fail(new Error('quá thời gian tải ảnh')), limitMs);
    const hostKind = isIP(check.host);
    const hostBase = hostKind === 6 ? `[${check.host}]` : check.host;
    const hostHdr = check.explicitPort ? `${hostBase}:${check.explicitPort}` : hostBase;
    try {
      req = httpsModule.request({
        hostname: check.host, port: Number(check.port || 443), path: `${check.pathname}${check.search}`, method: 'GET',
        agent: false, ...(hostKind ? {} : { servername: check.host }), headers: { Host: hostHdr }, lookup: pinnedLookup, timeout: limitMs,
      }, (res) => {
        resRef = res;
        const code = res.statusCode ?? 0;
        if (code >= 300 && code < 400) { res.resume?.(); return fail(errWith('không tải được ảnh (redirect)', { status: code })); }
        if (code < 200 || code >= 300) { res.resume?.(); return fail(errWith(`không tải được ảnh (HTTP ${code})`, { status: code })); }
        if (parseCl(res.headers) > maxBytes) { res.destroy?.(); return fail(errWith('ảnh quá lớn', { reason: 'too-large' })); }
        const chunks = [];
        let total = 0;
        res.on('data', (chunk) => {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          if ((total += buf.length) > maxBytes) { res.destroy?.(); return fail(errWith('ảnh quá lớn', { reason: 'too-large' })); }
          chunks.push(buf);
        });
        res.on('end', () => {
          if (settled) return;
          settled = true; clearTimeout(deadline);
          const rawType = String(res.headers?.['content-type'] || '').split(';')[0].trim().toLowerCase();
          resolve({ buffer: Buffer.concat(chunks), mime: rawType || 'application/octet-stream' });
        });
        res.on('close', () => { if (!settled && res.complete === false) fail(new Error('không tải được ảnh (đóng kết nối sớm)')); });
        res.on('error', fail);
      });
      req.on('socket', (socket) => {
        const guardIp = (ip, label) => { if (ip && isPrivateOrReservedIp(ip)) fail(errWith(`địa chỉ ảnh không hợp lệ (${label})`, { reason: 'invalid-url' })); };
        guardIp(socket?.remoteAddress, 'socket-private-ip');
        socket?.on?.('lookup', (_err, addr) => guardIp(addr, 'lookup-private-ip'));
        socket?.on?.('connect', () => guardIp(socket?.remoteAddress, 'socket-private-ip'));
      });
      req.setTimeout?.(limitMs, () => fail(new Error('quá thời gian tải ảnh')));
      req.on('error', fail); req.end();
    } catch (err) { fail(err); }
  });
}

/** Tải ảnh base64 HTTPS qua node:https với lookup ghim đúng IP công cộng đã kiểm định (chặn TOCTOU DNS Rebinding). */
export async function pinnedDownloadMedia(rawUrl, opts = {}) {
  const { buffer, mime } = await pinnedDownloadBuffer(rawUrl, opts);
  return { data: buffer.toString('base64'), mime: /^image\//i.test(mime) ? mime : 'image/jpeg' };
}
