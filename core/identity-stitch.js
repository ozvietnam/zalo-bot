// Khâu nối hồ sơ khách đa kênh theo SĐT chuẩn hoá (T1203, Spec 012).
// Tuân thủ Điều VI (< 220 dòng, 0 dependency ngoài) và Điều IX (che SĐT ở đầu ra công khai).
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { extractPhone } from './customers.js';
import { cheSdt } from './sdt.js';
import { redact } from './redact.js';
import { normVi } from './text.js';

const MAX_INTERESTS = 20;
const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const cleanText = (s) => cheSdt(redact(oneLine(s)));
const normLabel = (name) => normVi(name).replace(/\s+/g, '-');
const isStaff = (src) => typeof src === 'string' && src.startsWith('staff:');
const parseJson = (raw) => { try { const v = JSON.parse(raw); return Array.isArray(v) ? v : []; } catch { return []; } };

function mergeLabels(base = [], incoming = [], nowIso) {
  const byName = new Map();
  for (const list of [base, incoming]) {
    const items = typeof list === 'string' ? [list] : Array.isArray(list) ? list : [];
    for (const raw of items) {
      const obj = typeof raw === 'object' && raw ? raw : null;
      const nhan = normLabel(typeof raw === 'string' ? raw : (obj?.nhan ?? obj?.name ?? ''));
      if (!nhan) continue;
      const nguon = obj ? oneLine(obj.nguon ?? obj.source ?? 'auto') || 'auto' : 'auto';
      const at = obj?.at ? String(obj.at) : nowIso;
      const cur = byName.get(nhan);
      if (!cur) { byName.set(nhan, { nhan, nguon, at }); continue; }
      if ((isStaff(nguon) && !isStaff(cur.nguon)) || (cur.nguon === 'auto' && nguon !== 'auto')) cur.nguon = nguon;
    }
  }
  return [...byName.values()];
}

function normInterestList(items, nowIso) {
  if (!Array.isArray(items)) return [];
  const out = [];
  for (const item of items) {
    if (typeof item === 'string') { const mon = cleanText(item); if (mon) out.push({ mon, at: nowIso }); continue; }
    if (!item || typeof item !== 'object') continue;
    const mon = cleanText(item.mon ?? item.name ?? '');
    const hs = oneLine(item.hs ?? '');
    if (mon || hs) out.push({ at: item.at ? String(item.at) : nowIso, ...(mon ? { mon } : {}), ...(hs ? { hs } : {}) });
  }
  return out;
}

function mergeInterests(existing = [], incoming = [], nowIso) {
  const combined = [...normInterestList(incoming, nowIso), ...normInterestList(existing, nowIso)];
  combined.sort((a, b) => (a.at === b.at ? 0 : b.at > a.at ? 1 : -1));
  const seen = new Set();
  const out = [];
  for (const item of combined) {
    const key = `${normVi(item.mon ?? '')}|${oneLine(item.hs ?? '')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= MAX_INTERESTS) break;
  }
  return out;
}

function mergeSummary(targetSummary, sourceSummary) {
  const seen = new Set();
  const lines = [];
  for (const block of [targetSummary, sourceSummary]) {
    for (const raw of String(block ?? '').split(/\r?\n/)) {
      const line = cheSdt(redact(raw.trim()));
      const key = normVi(line.replace(/^[-•*]\s*/, ''));
      if (line && key && !seen.has(key)) { seen.add(key); lines.push(line); }
    }
  }
  return lines.length ? lines.join('\n') : null;
}

function pickName(...candidates) {
  for (const raw of candidates) { const name = cleanText(raw); if (name) return name; }
  return null;
}

export function createIdentityStitch({ dbPath = ':memory:', store = null, companyPhones = new Set(), now = () => new Date() } = {}) {
  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec(`
    CREATE TABLE IF NOT EXISTS person_profiles (
      person_id TEXT PRIMARY KEY, phone TEXT UNIQUE, display_name TEXT, summary TEXT,
      labels_json TEXT NOT NULL DEFAULT '[]', interests_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS person_links (
      conv_id TEXT PRIMARY KEY, person_id TEXT NOT NULL, channel TEXT NOT NULL, linked_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_person_links_pid ON person_links (person_id);
  `);

  const q = {
    getLink: db.prepare('SELECT conv_id, person_id, channel, linked_at FROM person_links WHERE conv_id = ?'),
    linksByPerson: db.prepare('SELECT conv_id, channel, linked_at FROM person_links WHERE person_id = ? ORDER BY linked_at ASC, conv_id ASC'),
    insertLink: db.prepare('INSERT INTO person_links (conv_id, person_id, channel, linked_at) VALUES (?, ?, ?, ?)'),
    updateLinkChan: db.prepare('UPDATE person_links SET channel = ? WHERE conv_id = ?'),
    relinkAll: db.prepare('UPDATE person_links SET person_id = ? WHERE person_id = ?'),
    getProfile: db.prepare('SELECT * FROM person_profiles WHERE person_id = ?'),
    getByPhone: db.prepare('SELECT * FROM person_profiles WHERE phone = ?'),
    insertProfile: db.prepare(`INSERT OR IGNORE INTO person_profiles
      (person_id, phone, display_name, summary, labels_json, interests_json, created_at, updated_at)
      VALUES (?, NULL, NULL, NULL, '[]', '[]', ?, ?)`),
    updateProfile: db.prepare(`UPDATE person_profiles
      SET phone = ?, display_name = ?, summary = ?, labels_json = ?, interests_json = ?, updated_at = ?
      WHERE person_id = ?`),
    updateSummary: db.prepare('UPDATE person_profiles SET summary = ?, updated_at = ? WHERE person_id = ?'),
    deleteProfile: db.prepare('DELETE FROM person_profiles WHERE person_id = ?'),
  };

  let closed = false;
  const tx = (fn) => {
    db.exec('BEGIN IMMEDIATE');
    try { const out = fn(); db.exec('COMMIT'); return out; }
    catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
  };

  function formatProfile(row) {
    if (!row) return null;
    const linkedConvs = q.linksByPerson.all(row.person_id).map((r) => ({ convId: r.conv_id, channel: r.channel, linkedAt: r.linked_at }));
    return {
      personId: row.person_id,
      hasPhone: Boolean(row.phone),
      maskedPhone: row.phone ? cheSdt(row.phone) : null,
      displayName: row.display_name ? cleanText(row.display_name) : null,
      summary: row.summary ? cheSdt(redact(row.summary)) : null,
      labels: parseJson(row.labels_json),
      interests: parseJson(row.interests_json),
      linkedConvs,
    };
  }

  function observeTurn({ convId, channel = 'unknown', displayName = null, text = '', labels = [], interests = [] } = {}) {
    if (!convId) return null;
    const id = String(convId);
    const storeCust = store?.customers?.get?.(id) ?? null;
    return tx(() => {
      const nowIso = now().toISOString();
      const chan = oneLine(channel) || 'unknown';
      const link = q.getLink.get(id);
      let personId = link?.person_id;
      if (!link) {
        personId = 'p_' + createHash('sha1').update(id).digest('hex').slice(0, 12);
        q.insertProfile.run(personId, nowIso, nowIso);
        q.insertLink.run(id, personId, chan, nowIso);
      } else if (link.channel === 'unknown' && chan !== 'unknown') {
        q.updateLinkChan.run(chan, id);
      }

      let cur = q.getProfile.get(personId);
      if (!cur) { q.insertProfile.run(personId, nowIso, nowIso); cur = q.getProfile.get(personId); }

      const nextLabels = mergeLabels(mergeLabels(parseJson(cur.labels_json), storeCust?.labels ?? [], nowIso), labels, nowIso);
      const nextInterests = mergeInterests(mergeInterests(parseJson(cur.interests_json), storeCust?.interests ?? [], nowIso), interests, nowIso);
      const nextName = pickName(cur.display_name, displayName, storeCust?.display_name);
      const phone = extractPhone(text, companyPhones) ?? (storeCust?.phone ? extractPhone(storeCust.phone, companyPhones) : null);

      if (phone) {
        const owner = q.getByPhone.get(phone);
        if (owner && owner.person_id !== personId) {
          q.relinkAll.run(owner.person_id, personId);
          q.updateProfile.run(
            owner.phone, pickName(owner.display_name, nextName), mergeSummary(owner.summary, cur.summary),
            JSON.stringify(mergeLabels(parseJson(owner.labels_json), nextLabels, nowIso)),
            JSON.stringify(mergeInterests(parseJson(owner.interests_json), nextInterests, nowIso)),
            nowIso, owner.person_id,
          );
          q.deleteProfile.run(personId);
          return formatProfile(q.getProfile.get(owner.person_id));
        }
      }

      q.updateProfile.run(
        phone ?? cur.phone ?? null, nextName, cur.summary ?? null,
        JSON.stringify(nextLabels), JSON.stringify(nextInterests), nowIso, personId,
      );
      return formatProfile(q.getProfile.get(personId));
    });
  }

  function getProfileByConv(convId) {
    const link = convId ? q.getLink.get(String(convId)) : null;
    return link ? formatProfile(q.getProfile.get(link.person_id)) : null;
  }

  function getRawPhoneForLead(convId) {
    const link = convId ? q.getLink.get(String(convId)) : null;
    return link ? (q.getProfile.get(link.person_id)?.phone ?? null) : null;
  }

  function updateSummary(convId, summaryText) {
    if (!convId) return null;
    return tx(() => {
      const link = q.getLink.get(String(convId));
      if (!link) return null;
      q.updateSummary.run(mergeSummary(null, String(summaryText ?? '')), now().toISOString(), link.person_id);
      return formatProfile(q.getProfile.get(link.person_id));
    });
  }

  function close() { if (!closed) { closed = true; db.close(); } }

  return { observeTurn, getProfileByConv, getRawPhoneForLead, updateSummary, close };
}
