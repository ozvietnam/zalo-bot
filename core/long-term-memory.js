// core/long-term-memory.js — Trí nhớ trọng yếu >= 2 năm, nối mạch phiên 24h & đồng bộ 2 chiều oz-khach-api (Spec 065).
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { redact } from './redact.js';
import { cheSdt, looksLikeHsCode, DEFAULT_COMPANY_PHONES } from './sdt.js';
import { normVi } from './text.js';
import { resolveConversationHonorific } from './quyen-soul.js';
import { chuanKenhKhachApi } from './khach-api-adapter.js';
import { filterMicroConversationNoise } from './live-lifecycle-kit.js';

export const LONG_TERM_RETENTION_MS = 730 * 86_400_000;
export const CONTINUITY_WINDOW_MS = 24 * 3600_000;
const EXTRA_SECRETS = /\bsk-[\w-]{16,}|\bEAA[A-Za-z0-9]{20,}/g;
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const RESET_RE = /^(?:hang moi|doi mon|mon khac|lam moi)\b/;
const HS_RE = /(?<![\d/]|(?:\d[.,]))([1-9]\d{3})([.\s]?)(\d{2})\2(\d{2})(?![\d/]|(?:[.,]\d))/g;
const NAME_RE = /(?:anh|chị|em|mình|tôi)\s+(?:tên(?:\s+là)?|là)\s+([\p{L}]{2,24}(?:\s+(?!(?:ở|tại|bên|công|cty|nhờ|cần|muốn|hỏi|em|anh|chị|ạ|nhé)\b)[\p{L}]{2,24}){0,2})(?=\s+(?:ở|tại|bên|công\s*ty|cty|nhờ|cần|muốn|hỏi)|[,.\n?!]|$)/iu;
const BAD_NAME = new Set(['ban', 'khach', 'nguoi', 'hang', 'minh', 'em', 'anh', 'chi', 'quy', 'shop', 'ad']);
const COMP_RE = /(?:(?:bên|ở)\s+)?(?:công\s*ty|cty|doanh\s*nghiệp|đơn\s*vị)\s+([\p{L}\d][\p{L}\d\s&.-]{1,40}?)(?=\s+(?:nhờ|cần|muốn|hỏi|đặt|tra|ở|tại|từ|về)|[,.\n?!]|$)/iu;
const ROUTE_RE = /(?:từ|tu|tuyến|tuyen)\s+([^,.;\n?!]{2,28}?)\s+(?:về|ve|đến|den|sang|tới|toi|->|→)\s+([^,.;\n?!]{2,28}?)(?=\s+(?:và|với|cước|giá|thuế|thủ\s*tục)|[,.\n?!]|$)/giu;
const ITEM_RE = /(?:mã\s*(?:số\s*)?hs\s+(?:hàng\s+)?(?:của\s+)?|tra\s+mã\s*(?:hs\s+)?|phân\s+loại\s+(?:hàng\s+)?|tìm\s+xưởng\s+(?:1688|taobao)?\s*|nhập\s+khẩu\s+|nhập\s+)([^,.;\n?!]{3,90})/giu;
const GENERIC_ITEM_RE = /^(?:hang|hang hoa|hang hoa chinh ngach|hoa chinh ngach|chinh ngach|tieu ngach|uy thac|thu tuc|bao gia|dao nay|lan truoc|hang lan truoc|lo hang lan truoc|tuyen do)\b/i;
const OPEN_KEYS = ['hoSo', 'choBoSung', 'hoiLai', 'choXacNhanAnh', 'last', 'soLuotGoi1', 'viecGoi1', 'choKetQuaGoi1', 'banDayDuPhanLoai', 'cauPhanLoai', 'chiTiet', 'cskhActive', 'cskhTier', 'rfqProduct', 'xungHoKhach', 'recentWitIds', 'canCu'];

const pickArr = (v) => (Array.isArray(v) ? v : []);
function cleanJsonObj(raw, fb = null) {
  if (!raw) return fb;
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!v || typeof v !== 'object' || Array.isArray(v)) return fb;
    const out = {};
    for (const [k, val] of Object.entries(v)) if (!BAD_KEYS.has(k)) out[k] = val;
    return out;
  } catch { return fb; }
}
function extractHs8(s) {
  const out = [];
  for (const m of String(s ?? '').matchAll(HS_RE)) {
    const code = `${m[1]}${m[3]}${m[4]}`;
    if (looksLikeHsCode(code) && !out.includes(code)) out.push(code);
  }
  return out;
}

/** Tạo kho trí nhớ trọng yếu >= 2 năm và bộ nối mạch phiên đa kênh (0 dependency ngoài). */
export function createLongTermMemory({ dbPath = ':memory:', retentionMs = LONG_TERM_RETENTION_MS, continuityWindowMs = CONTINUITY_WINDOW_MS, store = null, identityStitch = null, companyPhones = DEFAULT_COMPANY_PHONES, now = () => new Date(), log = console } = {}) {
  const allowPhones = companyPhones?.size ? companyPhones : DEFAULT_COMPANY_PHONES;
  const mask = (s, max = 300) => cheSdt(redact(String(s ?? '')), { allowPhones }).replace(/\bBearer\s+\*+/gi, '***').replace(EXTRA_SECRETS, '***').replace(/\s+/g, ' ').trim().slice(0, max);
  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec(`CREATE TABLE IF NOT EXISTS customer_long_memory (memory_key TEXT PRIMARY KEY, person_id TEXT, khach_id TEXT, honorific TEXT, customer_name TEXT, company_name TEXT, facts_json TEXT NOT NULL DEFAULT '{}', summary_text TEXT, open_state_json TEXT, open_updated_at TEXT, last_synced_id_sig TEXT, first_seen_at TEXT NOT NULL, updated_at TEXT NOT NULL, expires_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS conv_memory_map (conv_id TEXT PRIMARY KEY, memory_key TEXT NOT NULL, channel TEXT, updated_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS ix_ltm_person ON customer_long_memory (person_id); CREATE INDEX IF NOT EXISTS ix_ltm_khach ON customer_long_memory (khach_id); CREATE INDEX IF NOT EXISTS ix_ltm_map_key ON conv_memory_map (memory_key);`);
  const q = {
    getMap: db.prepare('SELECT memory_key, channel FROM conv_memory_map WHERE conv_id = ?'),
    setMap: db.prepare('INSERT INTO conv_memory_map (conv_id, memory_key, channel, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (conv_id) DO UPDATE SET memory_key = excluded.memory_key, channel = COALESCE(excluded.channel, channel), updated_at = excluded.updated_at'),
    mapsByKey: db.prepare('SELECT conv_id FROM conv_memory_map WHERE memory_key = ?'),
    delMap: db.prepare('DELETE FROM conv_memory_map WHERE conv_id = ?'),
    getByKey: db.prepare('SELECT * FROM customer_long_memory WHERE memory_key = ?'),
    byPerson: db.prepare('SELECT * FROM customer_long_memory WHERE person_id = ? ORDER BY updated_at DESC'),
    byKhach: db.prepare('SELECT * FROM customer_long_memory WHERE khach_id = ? ORDER BY updated_at DESC LIMIT 1'),
    byKhachMaps: db.prepare('SELECT DISTINCT c.conv_id FROM conv_memory_map c JOIN customer_long_memory m ON c.memory_key = m.memory_key WHERE m.khach_id = ?'),
    repointMap: db.prepare('UPDATE conv_memory_map SET memory_key = ? WHERE memory_key = ?'),
    upsert: db.prepare(`INSERT INTO customer_long_memory (memory_key, person_id, khach_id, honorific, customer_name, company_name, facts_json, summary_text, open_state_json, open_updated_at, last_synced_id_sig, first_seen_at, updated_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (memory_key) DO UPDATE SET person_id = COALESCE(excluded.person_id, person_id), khach_id = COALESCE(excluded.khach_id, khach_id), honorific = COALESCE(excluded.honorific, honorific), customer_name = COALESCE(excluded.customer_name, customer_name), company_name = COALESCE(excluded.company_name, company_name), facts_json = excluded.facts_json, summary_text = excluded.summary_text, open_state_json = excluded.open_state_json, open_updated_at = excluded.open_updated_at, last_synced_id_sig = COALESCE(excluded.last_synced_id_sig, last_synced_id_sig), updated_at = excluded.updated_at, expires_at = excluded.expires_at`),
    touchExpiry: db.prepare('UPDATE customer_long_memory SET expires_at = ? WHERE memory_key = ?'),
    delRow: db.prepare('DELETE FROM customer_long_memory WHERE memory_key = ?'),
    delMapsByKey: db.prepare('DELETE FROM conv_memory_map WHERE memory_key = ?'),
    delByKhach: db.prepare('DELETE FROM customer_long_memory WHERE khach_id = ?'),
  };
  let closed = false, txDepth = 0;
  const tx = (fn) => {
    if (txDepth > 0) return fn();
    db.exec('BEGIN IMMEDIATE'); txDepth++;
    try { const out = fn(); db.exec('COMMIT'); return out; } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; } finally { txDepth--; }
  };
  const cleanItem = (raw) => {
    const s = String(raw ?? '').slice(0, 300).replace(/^[^.!?\n]{0,120}?(?:nhờ\s+(?:tra(?:\s+cứu)?\s*(?:mã\s*(?:hs\s*)?)?)?|tra(?:\s+cứu)?\s+mã\s*(?:hs\s*)?|hỏi\s+mã\s*(?:hs\s*)?)/i, '');
    const t = mask(s.replace(/\s+(?:tuyến|từ|về|với|và\s+đi\s+(?:chính\s+ngạch|ủy\s+thác)|giúp|cho\s+(?:anh|chị|em|mình)|nhé|ạ).*$/i, ''), 90).replace(/\b\d+(?:[.,]\d+)?\s*(?:kg|tấn|cbm|m3|khối)\b.*$/i, '').trim();
    return !t || t.length < 3 || GENERIC_ITEM_RE.test(normVi(t)) ? '' : t;
  };
  function extractFacts(rawText, sess = null, customer = null) {
    const txt = mask(rawText, 1200), n = normVi(txt);
    const honorific = resolveConversationHonorific({ rawText: txt, sessionHonorific: sess?.xungHoKhach }) || null;
    const nm = NAME_RE.exec(txt), candName = nm ? mask(nm[1], 40) : (customer?.display_name && !/^(?:web:|khách|guest)/i.test(customer.display_name) ? mask(customer.display_name, 40) : null);
    const customerName = candName && !BAD_NAME.has(normVi(candName)) ? candName : null;
    const cp = COMP_RE.exec(txt), candComp = cp ? mask(cp[1], 60) : null;
    const companyName = candComp && !/^(?:oz|mình|em|anh|chị)$/i.test(normVi(candComp)) ? candComp : null;
    const items = [], sessItem = cleanItem(sess?.hoSo?.moTa || sess?.last?.tenHang || sess?.rfqProduct || ''), sessHs = extractHs8(sess?.last?.maHs || sess?.cauPhanLoai?.maHs || '')[0] || null;
    if (sessItem || sessHs) items.push({ ...(sessItem ? { tenHang: sessItem } : {}), ...(sessHs ? { maHs: sessHs } : {}) });
    for (const it of pickArr(customer?.interests)) { const m = cleanItem(it?.mon || ''), hs = extractHs8(it?.hs || '')[0] || null; if (m || hs) items.push({ ...(m ? { tenHang: m } : {}), ...(hs ? { maHs: hs } : {}) }); }
    const textHs = extractHs8(txt);
    for (const im of txt.matchAll(ITEM_RE)) { const ph = cleanItem(im[1]); if (ph) items.push({ tenHang: ph, ...(textHs[0] ? { maHs: textHs[0] } : {}) }); }
    if (!items.length && textHs.length) items.push({ maHs: textHs[0] });
    const routes = [];
    for (const rm of txt.matchAll(ROUTE_RE)) { const a = mask(rm[1], 32).replace(/^(?:từ|tu|về|của)\s+/i, ''), b = mask(rm[2], 32); if (a && b && !/^(?:hàng|lô)$/i.test(normVi(a))) routes.push(`${a} → ${b}`); }
    if (!routes.length && /(?:1688|taobao|trung quoc|nhap)/i.test(n)) { const mVe = /\bvề\s+(hà nội|tp\.?\s*hcm|sài gòn|hải phòng|đà nẵng)\b/i.exec(txt); if (mVe) routes.push(`Trung Quốc → ${mask(mVe[1], 24)}`); }
    const preferences = [];
    if (/\bchinh ngach\b/.test(n)) preferences.push('Nhập khẩu chính ngạch');
    if (/\buy thac\b/.test(n)) preferences.push('Ủy thác XNK');
    if (/\bvat\b|hoa don/.test(n)) preferences.push('Xuất hóa đơn VAT');
    if (/form e|c\/o|uu dai/.test(n)) preferences.push('C/O ưu đãi');
    if (/1688|taobao|tim xuong/.test(n)) preferences.push('Tìm nguồn 1688/Taobao');
    if (/khoa hoc|1-1|dao tao/.test(n)) preferences.push('Đào tạo XNK 1-1');
    return { honorific, customerName, companyName, items, routes, preferences };
  }
  function mergeFacts(baseRaw, incoming, atIso) {
    const base = cleanJsonObj(baseRaw, {}) || {}, items = [];
    for (const src of [...pickArr(base.items), ...pickArr(incoming.items)]) {
      const th = cleanItem(src?.tenHang || ''), hs = extractHs8(src?.maHs || '')[0] || null;
      if (!th && !hs) continue;
      const idx = items.findIndex((x) => (hs && x.maHs === hs) || (th && x.tenHang && (normVi(x.tenHang) === normVi(th) || normVi(th).includes(normVi(x.tenHang)) || normVi(x.tenHang).includes(normVi(th)))));
      if (idx >= 0) items[idx] = { ...(th && (!items[idx].tenHang || th.length >= items[idx].tenHang.length) ? { tenHang: th } : { tenHang: items[idx].tenHang }), ...(hs || items[idx].maHs ? { maHs: hs || items[idx].maHs } : {}), at: src.at || atIso };
      else items.push({ ...(th ? { tenHang: th } : {}), ...(hs ? { maHs: hs } : {}), at: src.at || atIso });
    }
    const dedupe = (a, b, max) => { const s = new Set(), o = []; for (const x of [...pickArr(a), ...pickArr(b)]) { const c = mask(x, 80), k = normVi(c); if (c && k && !s.has(k)) { s.add(k); o.push(c); } } return o.slice(-max); };
    return { items: items.slice(-30), routes: dedupe(base.routes, incoming.routes, 10), preferences: dedupe(base.preferences, incoming.preferences, 12) };
  }
  const buildSummary = (row, facts) => {
    const lines = [], who = [row.honorific, row.customer_name, row.company_name ? `(${row.company_name})` : ''].filter(Boolean).join(' ');
    if (who) lines.push(`Khách: ${who}`);
    for (const it of pickArr(facts.items).slice(-3)) lines.push(`Mặt hàng từng hỏi: ${it.tenHang || 'mặt hàng XNK'}${it.maHs ? ` (HS ${it.maHs})` : ''}`);
    if (facts.routes?.length) lines.push(`Tuyến quen: ${facts.routes.slice(-2).join('; ')}`);
    if (facts.preferences?.length) lines.push(`Nhu cầu ưu tiên: ${facts.preferences.slice(-4).join(', ')}`);
    return mask(lines.map((l) => `- ${l}`).join('\n'), 750);
  };
  function resolveKey(convId, channel, khachId, nowIso) {
    const pid = identityStitch?.getProfileByConv?.(convId)?.personId ?? null, curMap = q.getMap.get(convId)?.memory_key || null;
    const targetKey = pid || (khachId ? `kh:${khachId}` : null) || curMap || `c:${createHash('sha1').update(String(convId)).digest('hex').slice(0, 14)}`;
    const cands = new Map();
    for (const r of [curMap ? q.getByKey.get(curMap) : null, pid ? q.byPerson.all(pid) : [], khachId ? q.byKhach.get(khachId) : null].flat()) if (r && !cands.has(r.memory_key)) cands.set(r.memory_key, r);
    const targetRow = q.getByKey.get(targetKey) || null;
    if (targetRow) cands.set(targetKey, targetRow);
    let m = null;
    for (const [k, row] of cands) {
      if (!m) {
        m = { ...row, memory_key: targetKey, person_id: pid || row.person_id || null, khach_id: khachId || row.khach_id || null, facts: cleanJsonObj(row.facts_json, {}) };
      } else {
        const f = mergeFacts(m.facts, cleanJsonObj(row.facts_json, {}), nowIso), newOpen = (row.open_updated_at || '') > (m.open_updated_at || '');
        m = { ...m, person_id: pid || m.person_id || row.person_id, khach_id: khachId || m.khach_id || row.khach_id, honorific: m.honorific || row.honorific, customer_name: m.customer_name || row.customer_name, company_name: m.company_name || row.company_name, facts: f, open_state_json: newOpen ? row.open_state_json : m.open_state_json, open_updated_at: newOpen ? row.open_updated_at : m.open_updated_at, first_seen_at: row.first_seen_at < m.first_seen_at ? row.first_seen_at : m.first_seen_at };
      }
      if (k !== targetKey) { q.repointMap.run(targetKey, k); q.delRow.run(k); }
    }
    if (m && (!targetRow || cands.size > 1 || m.person_id !== targetRow.person_id || m.khach_id !== targetRow.khach_id)) {
      q.upsert.run(targetKey, m.person_id ?? pid, m.khach_id ?? khachId, m.honorific ?? null, m.customer_name ?? null, m.company_name ?? null, JSON.stringify(m.facts || {}), buildSummary(m, m.facts || {}), m.open_state_json ?? null, m.open_updated_at ?? null, m.last_synced_id_sig ?? null, m.first_seen_at || nowIso, nowIso, new Date(Date.parse(nowIso) + retentionMs).toISOString());
    }
    q.setMap.run(convId, targetKey, channel || null, nowIso);
    return targetKey;
  }
  const hasNewerErase = (cid, up) => { try { const s = String(cid || ''), at = store?.audit?.lastEraseAt?.(s); if (at && (!up || at > up)) return true; const p = s.lastIndexOf(':'), r = p > 0 ? s.slice(0, p) : ''; return [...(store?.audit?.byChat?.(s, 20) || []), ...(r && r !== s ? store?.audit?.byChat?.(r, 20) || [] : [])].some((x) => x.type === 'erase' && x.conv_id === s && (!up || x.at > up)); } catch { return false; } };
  function saveRecord({ convId, channel, khachId = null, extracted, sess = null, openTs = null, nowIso, syncedSig = null }) {
    return tx(() => {
      const key = resolveKey(convId, channel, khachId, nowIso), cur = q.getByKey.get(key) || { memory_key: key, first_seen_at: nowIso };
      const facts = mergeFacts(cur.facts_json, extracted, nowIso), openObj = {};
      if (sess && typeof sess === 'object') for (const k of OPEN_KEYS) if (sess[k] != null) openObj[k] = sess[k];
      const next = { ...cur, honorific: extracted.honorific || cur.honorific || null, customer_name: extracted.customerName || cur.customer_name || null, company_name: extracted.companyName || cur.company_name || null };
      q.upsert.run(key, identityStitch?.getProfileByConv?.(convId)?.personId ?? cur.person_id ?? null, khachId ?? cur.khach_id ?? null, next.honorific, next.customer_name, next.company_name, JSON.stringify(facts), buildSummary(next, facts) || cur.summary_text || '', Object.keys(openObj).length ? JSON.stringify(openObj) : (cur.open_state_json ?? null), Object.keys(openObj).length ? (openTs || nowIso) : (cur.open_updated_at ?? null), syncedSig, cur.first_seen_at || nowIso, nowIso, new Date(Date.parse(nowIso) + retentionMs).toISOString());
      return q.getByKey.get(key);
    });
  }
  const formatRecall = (r) => {
    if (!r) return null;
    const f = cleanJsonObj(r.facts_json, {}) || {};
    return { memoryKey: r.memory_key, personId: r.person_id, khachId: r.khach_id, honorific: r.honorific, customerName: r.customer_name, companyName: r.company_name, items: pickArr(f.items), routes: pickArr(f.routes), preferences: pickArr(f.preferences), summaryText: r.summary_text || '', openUpdatedAt: r.open_updated_at, updatedAt: r.updated_at, expiresAt: r.expires_at };
  };
  function prepareTurn({ convId, channel = 'web-chat', rawText = '', sessionTtlMs = 7_200_000, khachNguCanh = null, khachSnapshot = null } = {}) {
    if (!convId) return { sess: {}, memory: null, ltmPrompt: '' };
    const id = String(convId), nowDate = now(), nowMs = nowDate.getTime(), nowIso = nowDate.toISOString();
    let row = tx(() => { const m = q.getMap.get(id); return m ? q.getByKey.get(m.memory_key) : null; });
    if (row && hasNewerErase(id, row.updated_at)) { eraseConv(id); row = null; }
    const khachId = khachNguCanh?.khachId || khachSnapshot?.khachId || null, bc = khachNguCanh?.briefingCard;
    const remote = extractFacts([khachSnapshot?.tomTatSuKien, khachNguCanh?.nguCanhLoiNhac].filter(Boolean).join('\n'));
    if (bc?.who_and_source?.xungHo || khachSnapshot?.xungHo) remote.honorific = bc?.who_and_source?.xungHo || khachSnapshot?.xungHo;
    if (bc?.who_and_source?.khachTen) remote.customerName = mask(bc.who_and_source.khachTen, 40);
    if (bc?.who_and_source?.toChucTen) remote.companyName = mask(bc.who_and_source.toChucTen, 60);
    for (const vf of pickArr(bc?.verified_facts)) if (vf?.mon || vf?.hs) remote.items.push({ ...(vf.mon ? { tenHang: vf.mon } : {}), ...(vf.hs ? { maHs: vf.hs } : {}) });
    const hasRemote = Boolean(remote.honorific || remote.customerName || remote.companyName || remote.items.length || remote.routes.length);
    if (hasRemote || row) row = saveRecord({ convId: id, channel, khachId, extracted: hasRemote ? remote : { items: [], routes: [], preferences: [] }, nowIso });
    else {
      const mk = tx(() => resolveKey(id, channel, khachId, nowIso));
      row = mk ? q.getByKey.get(mk) : null;
      if (row && hasNewerErase(id, row.updated_at)) { eraseConv(id); row = null; }
    }
    const memory = formatRecall(row);
    let sess = store?.sessions?.get?.(id, sessionTtlMs, nowIso) || {};
    if (row && store?.sessions?.set && !RESET_RE.test(normVi(rawText))) {
      const empty = Object.keys(sess).length === 0, openAge = row.open_updated_at ? (nowMs - Date.parse(row.open_updated_at)) : Infinity;
      const openObj = cleanJsonObj(row.open_state_json, null);
      if (empty && Number.isFinite(openAge) && openAge <= continuityWindowMs && openObj) {
        sess = { ...openObj, ...(row.honorific && !openObj.xungHoKhach ? { xungHoKhach: row.honorific } : {}), ...(row.summary_text ? { episodicSummary: row.summary_text } : {}) };
        store.sessions.set(id, sess, nowIso);
      } else if (empty) {
        const it = [...(memory?.items || [])].reverse().find((x) => x.maHs) || memory?.items?.at?.(-1);
        sess = { ...(row.honorific ? { xungHoKhach: row.honorific } : {}), ...(row.summary_text ? { episodicSummary: row.summary_text } : {}), ...(it ? { last: { ...(it.tenHang ? { tenHang: it.tenHang } : {}), ...(it.maHs ? { maHs: it.maHs } : {}) } } : {}) };
        if (Object.keys(sess).length) store.sessions.set(id, sess, nowIso);
      } else if ((!sess.xungHoKhach && row.honorific) || (!sess.episodicSummary && row.summary_text)) {
        sess = { ...sess, ...(row.honorific && !sess.xungHoKhach ? { xungHoKhach: row.honorific } : {}), ...(row.summary_text && !sess.episodicSummary ? { episodicSummary: row.summary_text } : {}) };
        store.sessions.set(id, sess, nowIso);
      }
      q.touchExpiry.run(new Date(nowMs + retentionMs).toISOString(), row.memory_key);
    }
    return { sess, memory, ltmPrompt: memory?.summaryText ? mask(`Hồ sơ khách dài hạn:\n${memory.summaryText}`, 550) : '' };
  }
  async function finishTurn({ chatId, merged, state = null, handoff = null, khachApi = null, khachRoomState = null, setCapMap = null, sessionTtlMs = 7_200_000 } = {}) {
    if (!chatId) return null;
    const nowIso = now().toISOString(), channel = merged?.channel || (chatId.startsWith('fb:') ? 'messenger' : chatId.startsWith('oa:') ? 'zalo-oa' : 'web-chat');
    const st = state || handoff?.stateOf?.(chatId) || (merged?.isEcho ? 'human' : 'bot'), sess = store?.sessions?.get?.(chatId, sessionTtlMs, nowIso) || {};
    const isEcho = Boolean(merged?.isEcho), isHuman = isEcho || st === 'human';
    const isNoise = filterMicroConversationNoise([{ cuocId: chatId, text: merged?.text || merged?.caption || '', hasPhoto: Boolean(merged?.photoUrl), hasAudio: Boolean(merged?.voiceUrl), isEcho, isCommentMarker: Boolean(merged?.isCommentMarker), isHumanStaff: st === 'human', nguon: isEcho ? 'human' : (isHuman ? 'khach' : 'bot') }]).kept.length === 0;
    if (isNoise && !OPEN_KEYS.some((k) => sess[k] != null) && !isHuman) return null;
    const customer = store?.customers?.get?.(chatId) || null, recent = store?.messages?.recent?.(chatId, 20) || [];
    const corpus = [merged?.text || merged?.caption || '', ...recent.filter((m) => m.speaker === 'khach').slice(-6).map((m) => m.text)].filter(Boolean).join('\n');
    const row = isNoise ? null : saveRecord({ convId: chatId, channel, khachId: khachRoomState?.get?.(chatId)?.nguCanh?.khachId || null, extracted: extractFacts(corpus, sess, customer), sess: OPEN_KEYS.some((k) => sess[k] != null) ? sess : null, openTs: nowIso, nowIso });
    const summaryText = row?.summary_text || '';
    if (summaryText && identityStitch?.updateSummary) { try { identityStitch.updateSummary(chatId, summaryText); } catch (e) { log?.warn?.('[ltm] stitch:', mask(e?.message, 120)); } }
    if (!khachApi?.bat || st === 'blocked') return null;
    const room = khachRoomState?.get?.(chatId) || {};
    const lastBot = isHuman ? '' : ([...recent].reverse().find((m) => m.speaker === 'bot')?.text || '');
    const facts = cleanJsonObj(row?.facts_json, {}) || {};
    const r = await khachApi.capNhatLuot({
      kenh: chuanKenhKhachApi(channel), dinhDanhKenh: chatId, cuocId: room.cuocId ?? undefined, phienBan: room.phienBan ?? undefined,
      nguon: isEcho ? 'human' : (isHuman ? 'khach' : 'bot'), trangThaiPhong: isHuman ? 'HUMAN' : 'MO',
      tinNhan: mask(lastBot || merged?.text || '[luot]', 1000), ...(summaryText ? { tomTatCuoc: summaryText } : {}),
      ...(facts.items?.length ? { matHangQuanTam: facts.items.slice(-5) } : {}), ...(facts.routes?.length ? { tuyenQuen: facts.routes.slice(-3) } : {}),
      ...(facts.preferences?.length ? { nhan: facts.preferences.slice(-5) } : {}), idemKey: merged?.updateKey || undefined,
    });
    if (r?.xungDotHuman) await handoff?.toHuman?.(chatId, 'khach-api', 'phien-ban-cu-human', { chatId });
    else if (r?.ok && setCapMap) setCapMap(khachRoomState, chatId, { ...room, cuocId: r.cuocId ?? room.cuocId ?? null, phienBan: r.phienBan ?? room.phienBan ?? null });
    const idSig = `${row?.honorific || ''}|${row?.customer_name || ''}`;
    if (idSig !== '|' && idSig !== row?.last_synced_id_sig && typeof khachApi.xacThucDinhDanh === 'function') {
      await khachApi.xacThucDinhDanh({ kenh: chuanKenhKhachApi(channel), dinhDanhKenh: chatId, ...(row.honorific ? { xungHo: row.honorific } : {}), ...(row.customer_name ? { tenHienThi: row.customer_name } : {}) }).catch(() => null);
      saveRecord({ convId: chatId, channel, extracted: { items: [], routes: [], preferences: [] }, nowIso, syncedSig: idSig });
    }
    return r;
  }
  function recordTurnSummary({ convId, channel = 'ai-live', cauHoi = '', replyText = '', xungHo = null, facts = null } = {}) {
    if (!convId) return null;
    if (filterMicroConversationNoise([{ cuocId: String(convId), text: cauHoi }]).kept.length === 0 && !xungHo && !facts?.ma_hs) return null;
    const nowIso = now().toISOString(), ext = extractFacts(`${cauHoi}\n${replyText}`, xungHo ? { xungHoKhach: xungHo } : null, null);
    if (facts && typeof facts === 'object' && facts.ma_hs) ext.items.push({ maHs: facts.ma_hs, ...(facts.ten_hang ? { tenHang: facts.ten_hang } : {}) });
    const row = saveRecord({ convId: String(convId), channel, extracted: ext, nowIso });
    if (row?.summary_text && identityStitch?.updateSummary) { try { identityStitch.updateSummary(String(convId), row.summary_text); } catch {} }
    return formatRecall(row);
  }
  function recall(convId) { const id = convId ? String(convId) : '', m = id ? q.getMap.get(id) : null, r = m ? q.getByKey.get(m.memory_key) : null; if (r && hasNewerErase(id, r.updated_at)) { eraseConv(id); return null; } return formatRecall(r); }
  const linkedConvs = (khachId) => (khachId ? q.byKhachMaps.all(String(khachId)).map((r) => r.conv_id) : []);
  function eraseConv(convId, { purgeShared = false, khachId = null } = {}) {
    if (!convId && !(purgeShared && khachId)) return false;
    return tx(() => { const m = convId ? q.getMap.get(String(convId)) : null; if (convId) q.delMap.run(String(convId)); if (m) { if (purgeShared) q.delMapsByKey.run(m.memory_key); if (purgeShared || q.mapsByKey.all(m.memory_key).length === 0) q.delRow.run(m.memory_key); } if (purgeShared && khachId) q.delByKhach.run(String(khachId)); return Boolean(m || (purgeShared && khachId)); });
  }
  const offErase = store?.onErase?.((cid, o) => { if (!closed) eraseConv(cid, o); });
  return { prepareTurn, finishTurn, recordTurnSummary, recall, eraseConv, linkedConvs, close: () => { if (!closed) { closed = true; offErase?.(); db.close(); } } };
}
