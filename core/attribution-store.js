// core/attribution-store.js — Lưu trữ & chuẩn hoá nguồn khách đa chạm (First-Touch / Last-Touch, Spec 048).
// 0 dependency ngoài (node:sqlite), che PII qua core/redact.js & core/sdt.js.
import { DatabaseSync } from 'node:sqlite';
import { redact } from './redact.js';
import { cheSdt } from './sdt.js';
import { normVi } from './text.js';

export const ATTR_KEYS = [
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term',
  'gclid', 'fbclid', 'ttclid', 'ctwa_clid', 'referrer', 'landingUrl', 'ref',
];

const META_KEYS = ['nguonChinh', 'kenhCon', 'adId', 'postId', 'ctwaClid', 'refTag', 'adTitle', 'sourceUrl', 'replyToMid'];
const QUERY_ATTR_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'fbclid', 'ttclid', 'ctwa_clid', 'ref'];
const PAID_MEDIUM_RE = /(?:cpc|ppc|paid|ads?|sponsored)/;

const cleanStr = (v, max = 400) => {
  if (typeof v !== 'string' && !(typeof v === 'number' && Number.isFinite(v))) return '';
  return String(v).replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, max);
};

export function docAttributionAnToan(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const k of ATTR_KEYS) {
    const val = cleanStr(raw[k]);
    if (val) out[k] = val;
  }
  const pageUrl = cleanStr(raw.pageUrl);
  if (!out.landingUrl && pageUrl) out.landingUrl = pageUrl;
  const urlCand = out.landingUrl || pageUrl;
  if (urlCand && urlCand.includes('?')) {
    try {
      const u = new URL(urlCand, 'https://example.invalid');
      for (const k of QUERY_ATTR_KEYS) {
        if (out[k]) continue;
        const val = cleanStr(u.searchParams.get(k));
        if (val) out[k] = val;
      }
    } catch {}
  }
  for (const k of META_KEYS) {
    const val = cleanStr(raw[k]);
    if (val) out[k] = val;
  }
  return Object.keys(out).length ? out : null;
}

function hostOf(rawUrl) {
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
    return u.hostname.toLowerCase().replace(/^www\./, '');
  } catch { return ''; }
}

function webChannel(base, adsSub, isPaid, utmSource, utmCamp) {
  if (isPaid) return { nguonChinh: base, kenhCon: adsSub, tag: utmCamp ? `${adsSub}:${utmCamp}` : adsSub };
  if (utmSource) return { nguonChinh: base, kenhCon: 'web_utm', tag: utmCamp ? `${base}:${utmCamp}` : base };
  return { nguonChinh: base, kenhCon: 'web_referrer', tag: `${base}_referrer` };
}

export function suyuanNguonChinh(attr) {
  if (!attr || typeof attr !== 'object') return { nguonChinh: 'truc_tiep', kenhCon: 'direct', tag: 'direct' };
  const utmSource = normVi(attr.utm_source || ''), utmMedium = normVi(attr.utm_medium || '');
  const utmCamp = cleanStr(attr.utm_campaign, 80), ref = cleanStr(attr.ref || attr.refTag, 80);
  const refHost = attr.referrer ? hostOf(attr.referrer) : '';

  if (attr.adId || attr.ctwaClid || attr.kenhCon === 'facebook_ads') {
    const id = attr.adId || attr.ctwaClid || attr.ctwa_clid || utmCamp;
    return { nguonChinh: 'facebook', kenhCon: 'facebook_ads', tag: id ? `facebook_ads:${id.slice(0, 60)}` : 'facebook_ads' };
  }
  if (attr.postId || attr.kenhCon === 'facebook_post') {
    return { nguonChinh: 'facebook', kenhCon: 'facebook_post', tag: attr.postId ? `facebook_post:${attr.postId.slice(0, 60)}` : 'facebook_post' };
  }
  if (attr.kenhCon === 'messenger_reply' || (attr.replyToMid && !attr.refTag)) {
    return { nguonChinh: 'facebook', kenhCon: 'messenger_reply', tag: 'messenger_reply' };
  }
  if (attr.refTag || attr.kenhCon === 'messenger_referral') {
    return { nguonChinh: 'facebook', kenhCon: 'messenger_referral', tag: attr.refTag ? `messenger_referral:${attr.refTag.slice(0, 60)}` : 'messenger_referral' };
  }
  const paid = PAID_MEDIUM_RE.test(utmMedium);
  if (attr.fbclid || attr.ctwa_clid || /^(?:fb|facebook|ig|instagram|meta)\b/.test(utmSource) || /(?:^|\.)(?:facebook|fb|instagram|messenger)\.com$/.test(refHost)) {
    if (!attr.fbclid && !attr.ctwa_clid && !paid && utmSource && utmMedium === 'post') {
      return { nguonChinh: 'facebook', kenhCon: 'facebook_post', tag: utmCamp ? `facebook:${utmCamp}` : 'facebook' };
    }
    return webChannel('facebook', 'facebook_ads', Boolean(attr.fbclid || attr.ctwa_clid || paid), utmSource, utmCamp);
  }
  if (attr.ttclid || /^(?:tiktok|tt)\b/.test(utmSource) || /(?:^|\.)tiktok\.com$/.test(refHost)) {
    return webChannel('tiktok', 'tiktok_ads', Boolean(attr.ttclid || paid), utmSource, utmCamp);
  }
  if (attr.gclid || /^(?:google|gg|adwords)\b/.test(utmSource) || /(?:^|\.)google\./.test(refHost)) {
    return webChannel('google', 'google_ads', Boolean(attr.gclid || paid), utmSource, utmCamp);
  }
  if (utmSource) return { nguonChinh: 'gioi_thieu', kenhCon: 'web_utm', tag: `web_utm:${utmSource.slice(0, 60)}` };
  if (ref) return { nguonChinh: 'gioi_thieu', kenhCon: 'web_utm', tag: `ref:${ref.slice(0, 60)}` };
  if (refHost) return { nguonChinh: 'gioi_thieu', kenhCon: 'web_referrer', tag: `web_referrer:${refHost.slice(0, 60)}` };
  return { nguonChinh: 'truc_tiep', kenhCon: 'direct', tag: 'direct' };
}

const REF_PHRASE_1 = /(?:anh|chị|chi|bạn|ban|bên|ben|công ty|cty|shop)\s+([\p{L}0-9\s]{2,35}?)\s+(?:giới thiệu|gioi thieu|chỉ qua|chi qua)/iu;
const REF_PHRASE_2 = /(?:được|duoc)\s+([\p{L}0-9\s]{2,35}?)\s+(?:giới thiệu|gioi thieu|chỉ qua|chi qua)/iu;

export function trichNguoiGioiThieu(text, allowPhones) {
  const src = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!src) return null;
  const m = REF_PHRASE_1.exec(src) || REF_PHRASE_2.exec(src);
  if (!m) return null;
  const masked = cheSdt(redact(m[1]), { allowPhones }).replace(/\s+/g, ' ').trim().slice(0, 80);
  return masked.length >= 2 ? masked : null;
}

const parseJsonObj = (s) => { try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const toRow = (r) => (r ? {
  convId: r.conv_id, visitorId: r.visitor_id, channel: r.channel,
  nguonFirstTouch: r.nguon_first_touch, nguonLastTouch: r.nguon_last_touch,
  firstTouch: parseJsonObj(r.first_touch_json), lastTouch: parseJsonObj(r.last_touch_json),
  referralNote: r.referral_note ?? null, firstSeenAt: r.first_seen_at, updatedAt: r.updated_at,
} : null);

export function createAttributionStore({ dbPath = ':memory:', store = null, now = () => new Date() } = {}) {
  const db = new DatabaseSync(dbPath);
  let closed = false;
  if (dbPath !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec(`CREATE TABLE IF NOT EXISTS web_visitor_attribution (
    conv_id TEXT PRIMARY KEY, visitor_id TEXT NOT NULL, channel TEXT NOT NULL,
    nguon_first_touch TEXT NOT NULL, nguon_last_touch TEXT NOT NULL,
    first_touch_json TEXT NOT NULL, last_touch_json TEXT NOT NULL,
    referral_note TEXT, first_seen_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )`);

  const selStmt = db.prepare('SELECT * FROM web_visitor_attribution WHERE conv_id = ?');
  const insStmt = db.prepare(`INSERT OR IGNORE INTO web_visitor_attribution
    (conv_id, visitor_id, channel, nguon_first_touch, nguon_last_touch, first_touch_json, last_touch_json, referral_note, first_seen_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const updAttrStmt = db.prepare(`UPDATE web_visitor_attribution
    SET nguon_last_touch = ?, last_touch_json = ?, referral_note = COALESCE(?, referral_note), updated_at = ?
    WHERE conv_id = ?`);
  const updNoteStmt = db.prepare(`UPDATE web_visitor_attribution
    SET nguon_last_touch = CASE WHEN nguon_last_touch = 'direct' THEN 'gioi_thieu' ELSE nguon_last_touch END,
        referral_note = COALESCE(?, referral_note), updated_at = ?
    WHERE conv_id = ?`);
  const delStmt = db.prepare('DELETE FROM web_visitor_attribution WHERE conv_id = ?');

  function recordTouch({ convId, visitorId, channel = 'web-chat', attribution = null, referralNote = null } = {}) {
    const cid = cleanStr(convId, 160);
    if (!cid) return null;
    const vid = cleanStr(visitorId, 160) || cid;
    const ch = cleanStr(channel, 40) || 'web-chat';
    const attr = docAttributionAnToan(attribution);
    const note = typeof referralNote === 'string' && referralNote.trim() ? cheSdt(redact(referralNote)).replace(/\s+/g, ' ').trim().slice(0, 160) : null;
    const src = suyuanNguonChinh(attr);
    const tag = !attr && note ? 'gioi_thieu' : src.tag;
    const json = JSON.stringify(attr || {});
    const ts = now().toISOString();
    const res = insStmt.run(cid, vid, ch, tag, tag, json, json, note, ts, ts);
    if (res.changes === 0 && (attr || note)) {
      if (src.tag !== 'direct') updAttrStmt.run(src.tag, json, note, ts, cid);
      else if (note) updNoteStmt.run(note, ts, cid);
    }
    return toRow(selStmt.get(cid));
  }

  const erase = (convId) => delStmt.run(cleanStr(convId, 160)).changes > 0;
  const offErase = store?.onErase?.((cid) => { if (!closed) erase(cid); });

  return {
    recordTouch,
    getByConv: (convId) => toRow(selStmt.get(cleanStr(convId, 160))),
    erase,
    close: () => { if (!closed) { closed = true; offErase?.(); db.close(); } },
  };
}
