// core/cache-singleflight.js — Lõi xuất khẩu đa khách thuê 0-dep (Spec 043 / ORD-2026-12-05-02):
// AsyncLocalStorage tenantKey + Singleflight LRU, PostgreSQL FORCE RLS 0-dep, IANA 2-step DST, HMAC Buffer & Causal+BM25.
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { normVi } from './text.js';

export const TENANT_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
export const PG_IDENT_RE = /^[a-z_][a-z0-9_]{0,62}$/;
export const PG_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const tenantAls = new AsyncLocalStorage();
const fmtCache = new Map();

export function runWithTenant(ctx, fn) {
  const raw = typeof ctx === 'string' ? { tenantId: ctx } : (ctx && typeof ctx === 'object' ? ctx : {});
  const tenantId = String(raw.tenantId ?? '').trim();
  if (!TENANT_ID_RE.test(tenantId)) throw new TypeError('ERR_MISSING_TENANT_CONTEXT');
  const store = Object.freeze({ tenantId, locale: String(raw.locale || 'vi-VN'), timeZone: String(raw.timeZone || 'UTC') });
  return tenantAls.run(store, fn);
}

export const currentTenant = () => tenantAls.getStore() || null;

export const canonicalJson = (v) => (v == null || typeof v !== 'object' ? JSON.stringify(v)
  : v instanceof Date ? JSON.stringify(Number.isNaN(v.getTime()) ? 'Invalid Date' : v.toISOString())
  : Array.isArray(v) ? `[${v.map(canonicalJson).join(',')}]`
    : `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(v[k])}`).join(',')}}`);

export function tenantKey({ locale = 'vi-VN', dateKey = '', toolName = '', args = {}, tenantId } = {}) {
  const alsTid = currentTenant()?.tenantId || '';
  const argTid = tenantId == null ? '' : String(tenantId).trim();
  if (alsTid && argTid && alsTid !== argTid) throw new Error('ERR_TENANT_MISMATCH');
  const tid = alsTid || argTid;
  if (!tid || !TENANT_ID_RE.test(tid)) throw new Error('ERR_MISSING_TENANT_ID');
  const hash = createHash('sha256').update(canonicalJson(args ?? {})).digest('hex');
  return `${tid}|${encodeURIComponent(String(locale))}|${encodeURIComponent(String(dateKey))}|${encodeURIComponent(String(toolName))}|${hash}`;
}

const cloneVal = (v) => {
  if (v == null || typeof v !== 'object') return v;
  try { return structuredClone(v); } catch {
    try { return JSON.parse(JSON.stringify(v)); } catch { return v; }
  }
};

export function createTenantSingleflight({ maxEntries = 256, ttlMs = 60_000, nowFn = Date.now } = {}) {
  const lru = new Map(), inFlight = new Map();
  const cap = Number.isFinite(Number(maxEntries)) ? Math.max(0, Math.trunc(Number(maxEntries))) : 256;
  const ttl = Number.isFinite(Number(ttlMs)) ? Math.max(0, Number(ttlMs)) : 60_000;

  async function execute(spec, loaderFn) {
    if (!spec || typeof spec !== 'object' || typeof loaderFn !== 'function') throw new TypeError('ERR_INVALID_SINGLEFLIGHT_CALL');
    const key = tenantKey(spec);
    const now = nowFn();
    const cached = lru.get(key);
    if (cached && now < cached.exp) {
      lru.delete(key);
      lru.set(key, cached);
      return { value: cloneVal(cached.val), cached: true, coalesced: false, key };
    }
    if (cached) lru.delete(key);
    if (inFlight.has(key)) return { value: cloneVal(await inFlight.get(key)), cached: false, coalesced: true, key };
    const p = Promise.resolve().then(() => loaderFn(key));
    inFlight.set(key, p);
    try {
      const val = await p;
      if (cap > 0 && ttl > 0) {
        if (lru.size >= cap) lru.delete(lru.keys().next().value);
        lru.set(key, { val: cloneVal(val), exp: nowFn() + ttl });
      }
      return { value: cloneVal(val), cached: false, coalesced: false, key };
    } finally {
      inFlight.delete(key);
    }
  }
  return { execute, size: () => lru.size, inFlightSize: () => inFlight.size, clear: () => { lru.clear(); inFlight.clear(); } };
}

const BAD_VIEW_SQL_RE = /--|\/\*|\*\/|;|\b(?:union|intersect|except|insert|update|delete|drop|alter|create|grant|revoke|truncate|copy|set_config)\b/i;

export function buildTenantRlsMigrationSql({ tableName, appRole = 'oz_app_runtime', views = [] } = {}) {
  const tbl = String(tableName ?? '').trim(), role = String(appRole ?? '').trim();
  if (!PG_IDENT_RE.test(tbl) || !PG_IDENT_RE.test(role)) throw new Error('ERR_INVALID_PG_IDENT');
  const stmts = [
    `ALTER ROLE ${role} NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;`,
    `ALTER TABLE ${tbl} ENABLE ROW LEVEL SECURITY;`,
    `ALTER TABLE ${tbl} FORCE ROW LEVEL SECURITY;`,
    `DROP POLICY IF EXISTS ${tbl}_tenant_isolation ON ${tbl};`,
    `CREATE POLICY ${tbl}_tenant_isolation ON ${tbl} USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);`,
  ];
  for (const v of Array.isArray(views) ? views : []) {
    const vName = String(v?.name ?? '').trim(), sql = String(v?.selectSql ?? '').trim().replace(/;\s*$/, '');
    if (!PG_IDENT_RE.test(vName) || !sql || !/^select\b/i.test(sql) || BAD_VIEW_SQL_RE.test(sql)) throw new Error('ERR_INVALID_PG_VIEW');
    stmts.push(
      `CREATE OR REPLACE VIEW ${vName} WITH (security_invoker = true) AS ${sql};`,
      `ALTER VIEW ${vName} SET (security_barrier = true);`,
    );
  }
  return stmts.join('\n');
}

export async function withTenantTransaction(dbClient, tenantId, workFn) {
  const tid = String(tenantId ?? '').trim();
  if (!dbClient || typeof dbClient.query !== 'function') throw new TypeError('ERR_INVALID_DB_CLIENT');
  if (!PG_UUID_RE.test(tid)) throw new Error('ERR_INVALID_TENANT_UUID');
  if (typeof workFn !== 'function') throw new TypeError('ERR_INVALID_TX_WORK');
  await dbClient.query('BEGIN');
  try {
    await dbClient.query("SELECT set_config('app.tenant_id', $1, true)", [tid]);
    const out = await runWithTenant({ ...(currentTenant() || {}), tenantId: tid }, () => workFn(dbClient));
    await dbClient.query('COMMIT');
    return out;
  } catch (err) {
    await dbClient.query('ROLLBACK').catch(() => {});
    throw err;
  }
}

function getTzFormatter(timeZone) {
  let fmt = fmtCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'longOffset',
    });
    fmtCache.set(timeZone, fmt);
  }
  return fmt;
}

const parseOffsetMin = (label = '') => {
  const m = /^(?:GMT|UTC)(?:([+-])(\d{1,2})(?::?(\d{2}))?)?$/i.exec(String(label).trim());
  if (!m || !m[1]) return 0;
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0));
};

export function getLocalParts(timeZone, dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) throw new RangeError('ERR_INVALID_DATE');
  const map = {};
  for (const p of getTzFormatter(timeZone).formatToParts(d)) if (p.type !== 'literal') map[p.type] = p.value;
  const year = Number(map.year), month = Number(map.month), day = Number(map.day);
  const hour = Number(map.hour) % 24, minute = Number(map.minute), second = Number(map.second);
  const offsetMin = parseOffsetMin(map.timeZoneName);
  const pad2 = (n) => String(n).padStart(2, '0');
  return {
    year, month, day, hour, minute, second, minuteOfDay: hour * 60 + minute,
    offsetMin, dateKey: `${year}-${pad2(month)}-${pad2(day)}`,
  };
}

export function zonedWallTimeToUtcMs(timeZone, { year, month, day, hour = 0, minute = 0, second = 0 }) {
  const guessUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  const off1 = getLocalParts(timeZone, guessUtc).offsetMin;
  const cand1 = guessUtc - off1 * 60_000;
  const off2 = getLocalParts(timeZone, cand1).offsetMin;
  const cand2 = guessUtc - off2 * 60_000;
  if (off1 !== off2) {
    const p2 = getLocalParts(timeZone, cand2);
    const normDate = new Date(Date.UTC(year, month - 1, day));
    if (p2.day !== normDate.getUTCDate() || p2.hour !== hour || p2.minute !== minute) return guessUtc - Math.min(off1, off2) * 60_000;
  }
  return cand2;
}

const normMin = (m) => ((Math.trunc(Number(m) || 0) % 1440) + 1440) % 1440;

export const isQuietMinuteWindow = (minuteOfDay, startMin = 23 * 60, endMin = 7 * 60) => {
  const s = normMin(startMin), e = normMin(endMin), m = normMin(minuteOfDay);
  if (s === e) return false;
  return s > e ? (m >= s || m < e) : (m >= s && m < e);
};

export function nextLocalBoundaryUtc(timeZone, dateInput = new Date(), targetMinute = 0) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const inputMs = d.getTime();
  const p = getLocalParts(timeZone, d);
  const tgt = normMin(targetMinute), hour = Math.trunc(tgt / 60), minute = tgt % 60;
  const pad2 = (n) => String(n).padStart(2, '0');
  for (const addDays of [0, 1]) {
    const nd = new Date(Date.UTC(p.year, p.month - 1, p.day + addDays));
    const dateKey = `${nd.getUTCFullYear()}-${pad2(nd.getUTCMonth() + 1)}-${pad2(nd.getUTCDate())}`;
    const guessUtc = Date.UTC(p.year, p.month - 1, p.day + addDays, hour, minute, 0);
    const off1 = getLocalParts(timeZone, guessUtc).offsetMin;
    const off2 = getLocalParts(timeZone, guessUtc - off1 * 60_000).offsetMin;
    const cands = new Set();
    for (const off of [off1, off2, p.offsetMin]) {
      for (const delta of [0, -60, 60, -120, 120, -30, 30]) cands.add(guessUtc - (off + delta) * 60_000);
    }
    const exact = [], future = [];
    for (const ms of cands) {
      const cp = getLocalParts(timeZone, ms);
      if (cp.dateKey === dateKey && cp.hour === hour && cp.minute === minute) {
        exact.push(ms);
        if (ms > inputMs) future.push(ms);
      }
    }
    if (future.length) return new Date(Math.min(...future));
    if (!exact.length && addDays === 0) {
      const center = guessUtc - off1 * 60_000;
      let lo = Math.floor((center - 180 * 60_000) / 60_000) * 60_000;
      let hi = Math.ceil((center + 180 * 60_000) / 60_000) * 60_000;
      while (hi - lo > 60_000) {
        const mid = Math.floor((lo + hi) / 120_000) * 60_000;
        const mp = getLocalParts(timeZone, mid);
        if (mp.dateKey > dateKey || (mp.dateKey === dateKey && mp.minuteOfDay >= tgt)) hi = mid;
        else lo = mid;
      }
      if (hi > inputMs) return new Date(hi);
    }
  }
  return new Date(zonedWallTimeToUtcMs(timeZone, { year: p.year, month: p.month, day: p.day + 1, hour, minute, second: 0 }));
}

export function verifyWebhookHmac({
  rawBody, signatureHeader = '', timestampHeader = '', secrets = [],
  maxSkewSec = 300, nowMs = Date.now(), requireTimestamp = false, signatureFormat = 'auto',
} = {}) {
  if (!Buffer.isBuffer(rawBody)) return { ok: false, status: 401, reason: 'raw-buffer-required' };
  const sigRaw = String(signatureHeader ?? '').trim();
  if (!sigRaw) return { ok: false, status: 401, reason: 'missing-signature' };
  const tsRaw = String(timestampHeader ?? '').trim();
  if (requireTimestamp && !tsRaw) return { ok: false, status: 401, reason: 'missing-timestamp' };
  if (tsRaw) {
    const num = Number(tsRaw);
    const tsMs = Number.isFinite(num) ? (Math.abs(num) < 1e12 ? num * 1000 : num) : Date.parse(tsRaw);
    if (!Number.isFinite(tsMs) || Math.abs(nowMs - tsMs) > maxSkewSec * 1000) return { ok: false, status: 401, reason: 'timestamp-expired' };
  }
  const hexSig = sigRaw.replace(/^sha256=/i, '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hexSig)) return { ok: false, status: 401, reason: 'bad-signature-format' };
  const recBuf = Buffer.from(hexSig, 'hex');
  const candidates = tsRaw && signatureFormat === 'timestamp-prefixed' ? [Buffer.concat([Buffer.from(`${tsRaw}.`), rawBody])]
    : (tsRaw && signatureFormat === 'auto' ? [rawBody, Buffer.concat([Buffer.from(`${tsRaw}.`), rawBody])] : [rawBody]);
  const keyList = (Array.isArray(secrets) ? secrets : [secrets]).map((s) => String(s ?? '')).filter(Boolean);
  for (let i = 0; i < keyList.length; i++) {
    for (const payload of candidates) {
      const expBuf = createHmac('sha256', keyList[i]).update(payload).digest();
      if (expBuf.length === recBuf.length && timingSafeEqual(expBuf, recBuf)) return { ok: true, status: 200, keyIndex: i };
    }
  }
  return { ok: false, status: 401, reason: 'invalid-signature' };
}

const toksOf = (s) => normVi(String(s ?? '').replace(/_/g, ' ')).split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
const HS_CODE_RE = /\b(?!19\d\d\b|20\d\d\b)\d{4}(?:[.\s-]?\d{2}){0,2}\b/, IMG_URL_RE = /(?:1688\.com|taobao\.com|tmall\.com|alibaba\.com|\.(?:jpg|jpeg|png|webp)\b)/i;
const CAUSAL_SETS = {
  shtt: new Set(['nhan_dien_thuong_hieu', 'kiem_tra_shtt_anh', 'nhan_dien_shtt_san_pham', 'kiem_tra_shtt']),
  hs: new Set(['so_sanh_ma_hs', 'tra_thue', 'tra_thu_tuc_nhap_khau', 'tra_cay_hs', 'tra_chu_giai', 'tra_tien_le', 'tra_cap_ma_de_nham']),
  legal: new Set(['hoi_phap_luat', 'tra_hieu_luc_van_ban', 'tra_chu_giai']),
};

export function rankToolsCausalBm25(allTools, userText = '', stickyToolNames = [], { limit = 6, hasImage = false, activeJobResultTool = '' } = {}) {
  if (!Array.isArray(allTools) || allTools.length === 0 || limit === 0) return [];
  const stickyRank = new Map();
  for (const name of Array.isArray(stickyToolNames) ? stickyToolNames : []) if (typeof name === 'string' && !stickyRank.has(name)) stickyRank.set(name, stickyRank.size);
  const qNorm = normVi(userText), qToks = [...new Set(toksOf(userText))];
  const docs = allTools.map((tool, idx) => {
    const nToks = toksOf(tool?.name || ''), dToks = toksOf(tool?.description || ''), all = [...nToks, ...nToks, ...dToks];
    const tf = new Map(); for (const t of all) tf.set(t, (tf.get(t) || 0) + 1);
    return { tool, idx, nNorm: normVi(String(tool?.name || '').replace(/_/g, ' ')), hNorm: normVi(`${String(tool?.name || '').replace(/_/g, ' ')} ${tool?.description || ''}`), tf, len: all.length || 1 };
  });
  const N = docs.length, avgDl = docs.reduce((s, d) => s + d.len, 0) / Math.max(1, N), df = new Map();
  for (const t of qToks) df.set(t, docs.reduce((c, d) => c + (d.tf.has(t) ? 1 : 0), 0));
  const isImg = Boolean(hasImage) || IMG_URL_RE.test(String(userText)), isHs = HS_CODE_RE.test(String(userText)), isCmp = /\bso sanh\b/.test(qNorm), isChap = /\bchuong\s*\d{1,2}\b/.test(qNorm), isLegal = /\b(?:nghi dinh|thong tu|van ban|hieu luc|phap luat|qcvn)\b|\d{1,4}\/\d{4}/.test(qNorm);
  const scored = docs.map((d) => {
    const nm = String(d.tool?.name || '');
    let causal = activeJobResultTool && nm === activeJobResultTool ? 50 : 0;
    if (isImg && CAUSAL_SETS.shtt.has(nm)) causal += 12;
    if (isHs && CAUSAL_SETS.hs.has(nm)) causal += (isCmp && nm === 'so_sanh_ma_hs' ? 14 : 5);
    if (isChap && nm === 'tra_truong_khai_chuong') causal += 12;
    if (isLegal && CAUSAL_SETS.legal.has(nm)) causal += 6;
    let bm25 = qToks.length && qNorm.length >= 3 ? (d.nNorm.includes(qNorm) ? 10 : 0) + (d.hNorm.includes(qNorm) ? 6 : 0) : 0;
    for (const t of qToks) {
      const f = d.tf.get(t) || 0;
      if (f > 0) {
        const idf = Math.log(1 + (N - (df.get(t) || 0) + 0.5) / ((df.get(t) || 0) + 0.5));
        bm25 += idf * ((f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (d.len / avgDl)))) + (d.nNorm.includes(t) ? 1.5 : 0);
      } else if (t.length >= 3 && d.hNorm.includes(t)) bm25 += 0.5;
    }
    return { tool: d.tool, idx: d.idx, sRank: stickyRank.has(nm) ? stickyRank.get(nm) : Infinity, score: causal + bm25 };
  });
  scored.sort((a, b) => (a.sRank !== b.sRank ? a.sRank - b.sRank : b.score - a.score || a.idx - b.idx));
  return scored.slice(0, limit).map((x) => x.tool);
}
