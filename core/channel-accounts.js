// Kho quản lý tài khoản kênh đa mặt trận (Fanpage, Zalo OA, WebChat, Nick cá nhân) — T1206, Spec 012.
// Mã hóa token/secret bằng AES-256-GCM (node:crypto); tuân thủ Điều I (0 gửi tin), Điều VI (< 240 dòng), Điều IX (ẩn bí mật).
import { DatabaseSync } from 'node:sqlite';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { redact } from './redact.js';

export const VALID_PLATFORMS = new Set([
  'web_widget', 'fb_page', 'zalo_oa', 'zalo_bot', 'zalo_personal', 'fb_personal',
]);
const KEY_ERR = 'Cấu hình masterKey không hợp lệ: cần hex 64 ký tự, base64 32 byte hoặc Buffer 32 byte';

function parseMasterKey(masterKey) {
  if (Buffer.isBuffer(masterKey) || masterKey instanceof Uint8Array) {
    if (masterKey.length !== 32) throw new Error(KEY_ERR);
    return Buffer.from(masterKey);
  }
  const raw = typeof masterKey === 'string' ? masterKey.trim() : '';
  if (!raw) throw new Error(KEY_ERR);
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, 'hex');
  if (/^[A-Za-z0-9+/]{43}=?$/.test(raw)) {
    const buf = Buffer.from(raw, 'base64');
    if (buf.length === 32) return buf;
  }
  throw new Error(KEY_ERR);
}

function encryptSecret(plaintext, keyBuf) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyBuf, iv);
  const enc = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  return `v1:${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${enc.toString('hex')}`;
}

function decryptSecret(payload, keyBuf) {
  const p = typeof payload === 'string' ? payload.split(':') : [];
  if (p.length !== 4 || p[0] !== 'v1' || !/^[0-9a-f]{24}$/i.test(p[1])
    || !/^[0-9a-f]{32}$/i.test(p[2]) || !/^[0-9a-f]*$/i.test(p[3]) || p[3].length % 2 !== 0) {
    throw new Error('Dữ liệu mã hóa secret không đúng định dạng');
  }
  try {
    const decipher = createDecipheriv('aes-256-gcm', keyBuf, Buffer.from(p[1], 'hex'));
    decipher.setAuthTag(Buffer.from(p[2], 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(p[3], 'hex')), decipher.final()]).toString('utf8');
  } catch {
    throw new Error('Giải mã secret thất bại: sai masterKey hoặc dữ liệu đã bị sửa');
  }
}

const parseJson = (raw, fallback, check) => { try { const v = JSON.parse(raw); return check(v) ? v : fallback; } catch { return fallback; } };

function normPhone(raw) {
  const d = String(raw ?? '').normalize('NFKC').replace(/\D/g, '');
  if (d.length === 13 && d.startsWith('0084')) return '0' + d.slice(4);
  if ((d.length === 11 || d.length === 12) && d.startsWith('84')) return '0' + d.slice(2);
  return (d.length === 10 || d.length === 11) && d[0] === '0' ? d : '';
}

function normIsoDate(val, fallback) {
  if (val === undefined) return fallback;
  if (val === null || val === '') return null;
  const d = val instanceof Date ? val : new Date(val);
  if (Number.isNaN(d.getTime())) throw new Error('tokenExpiresAt không hợp lệ');
  return d.toISOString();
}

function cleanExcluded(items) {
  const out = [];
  const seen = new Set();
  for (const item of items) {
    if (typeof item === 'string') { const s = item.trim(); if (s && !seen.has(s)) { seen.add(s); out.push(s); } }
    else if (item && typeof item === 'object') out.push(item);
  }
  return out;
}

function scrubError(err, secrets) {
  let msg = redact(err?.message || String(err || 'unknown-error'));
  for (const s of secrets) if (typeof s === 'string' && s.length >= 4) msg = msg.split(s).join('***');
  return msg;
}

export function createChannelAccounts({ dbPath = ':memory:', masterKey, now = () => new Date() } = {}) {
  const keyBuf = parseMasterKey(masterKey);
  const [keyHex, keyB64] = [keyBuf.toString('hex'), keyBuf.toString('base64')];

  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec(`
    CREATE TABLE IF NOT EXISTS channel_accounts (
      account_id TEXT PRIMARY KEY, platform TEXT NOT NULL, external_id TEXT,
      access_token_enc TEXT, refresh_token_enc TEXT, webhook_secret_enc TEXT,
      token_expires_at TEXT, persona_json TEXT NOT NULL DEFAULT '{}',
      excluded_users_json TEXT NOT NULL DEFAULT '[]',
      enabled INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_ca_ext ON channel_accounts (platform, external_id);
  `);

  const q = {
    getById: db.prepare('SELECT * FROM channel_accounts WHERE account_id = ?'),
    findByExt: db.prepare('SELECT * FROM channel_accounts WHERE platform = ? AND external_id = ? ORDER BY enabled DESC, updated_at DESC LIMIT 1'),
    listAll: db.prepare('SELECT * FROM channel_accounts ORDER BY account_id ASC'),
    listByPlatform: db.prepare('SELECT * FROM channel_accounts WHERE platform = ? ORDER BY account_id ASC'),
    listExpiringOa: db.prepare(`SELECT * FROM channel_accounts WHERE platform = 'zalo_oa' AND enabled = 1
      AND refresh_token_enc IS NOT NULL AND refresh_token_enc != '' AND token_expires_at IS NOT NULL AND token_expires_at != ''
      ORDER BY account_id ASC`),
    upsert: db.prepare(`INSERT INTO channel_accounts (account_id, platform, external_id, access_token_enc,
        refresh_token_enc, webhook_secret_enc, token_expires_at, persona_json, excluded_users_json, enabled, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(account_id) DO UPDATE SET
        platform = excluded.platform, external_id = excluded.external_id, access_token_enc = excluded.access_token_enc,
        refresh_token_enc = excluded.refresh_token_enc, webhook_secret_enc = excluded.webhook_secret_enc,
        token_expires_at = excluded.token_expires_at, persona_json = excluded.persona_json,
        excluded_users_json = excluded.excluded_users_json, enabled = excluded.enabled, updated_at = excluded.updated_at`),
    updateTokens: db.prepare('UPDATE channel_accounts SET access_token_enc = ?, refresh_token_enc = ?, token_expires_at = ?, updated_at = ? WHERE account_id = ?'),
  };

  let closed = false;
  const nowDate = () => {
    const v = typeof now === 'function' ? now() : now;
    const d = v instanceof Date ? v : new Date(v);
    if (Number.isNaN(d.getTime())) throw new Error('now không hợp lệ');
    return d;
  };
  const resolveSecret = (val, prevEnc) => (val === undefined || val === null ? (prevEnc ?? null) : (String(val) === '' ? null : encryptSecret(val, keyBuf)));

  function formatAccount(row, includeSecrets = false) {
    if (!row) return null;
    const base = {
      accountId: row.account_id, platform: row.platform, externalId: row.external_id ?? null,
      hasAccessToken: Boolean(row.access_token_enc), hasRefreshToken: Boolean(row.refresh_token_enc),
      hasWebhookSecret: Boolean(row.webhook_secret_enc), tokenExpiresAt: row.token_expires_at ?? null,
      persona: parseJson(row.persona_json, {}, (v) => v && typeof v === 'object' && !Array.isArray(v)),
      excludedUsers: parseJson(row.excluded_users_json, [], Array.isArray),
      enabled: Boolean(row.enabled), updatedAt: row.updated_at,
    };
    if (!includeSecrets) return base;
    return {
      ...base,
      accessToken: row.access_token_enc ? decryptSecret(row.access_token_enc, keyBuf) : null,
      refreshToken: row.refresh_token_enc ? decryptSecret(row.refresh_token_enc, keyBuf) : null,
      webhookSecret: row.webhook_secret_enc ? decryptSecret(row.webhook_secret_enc, keyBuf) : null,
    };
  }

  function upsertAccount(opts = {}) {
    const id = String(opts?.accountId ?? '').trim();
    if (!id) throw new Error('accountId không hợp lệ');
    if (!VALID_PLATFORMS.has(opts?.platform)) throw new Error(`platform không hợp lệ: ${String(opts?.platform ?? '')}`);

    const cur = q.getById.get(id) ?? null;
    const ext = opts.externalId !== undefined ? (opts.externalId == null || !String(opts.externalId).trim() ? null : String(opts.externalId).trim()) : (cur?.external_id ?? null);
    let personaJson = cur?.persona_json ?? '{}';
    if (opts.persona !== undefined) {
      if (opts.persona === null) personaJson = '{}';
      else if (typeof opts.persona === 'object' && !Array.isArray(opts.persona)) personaJson = JSON.stringify(opts.persona);
      else throw new Error('persona phải là object');
    }
    let excludedJson = cur?.excluded_users_json ?? '[]';
    if (opts.excludedUsers !== undefined) {
      if (opts.excludedUsers === null) excludedJson = '[]';
      else if (Array.isArray(opts.excludedUsers)) excludedJson = JSON.stringify(cleanExcluded(opts.excludedUsers));
      else throw new Error('excludedUsers phải là mảng');
    }
    const enabled = opts.enabled !== undefined ? (opts.enabled ? 1 : 0) : (cur ? cur.enabled : 1);

    q.upsert.run(
      id, opts.platform, ext,
      resolveSecret(opts.accessToken, cur?.access_token_enc),
      resolveSecret(opts.refreshToken, cur?.refresh_token_enc),
      resolveSecret(opts.webhookSecret, cur?.webhook_secret_enc),
      normIsoDate(opts.tokenExpiresAt, cur?.token_expires_at ?? null),
      personaJson, excludedJson, enabled, nowDate().toISOString(),
    );
    return formatAccount(q.getById.get(id), false);
  }

  const getAccount = (accountId, { includeSecrets = false } = {}) => {
    const id = String(accountId ?? '').trim();
    return id ? formatAccount(q.getById.get(id), Boolean(includeSecrets)) : null;
  };
  const findByExternalId = (platform, externalId, { includeSecrets = false } = {}) => {
    const ext = externalId == null ? '' : String(externalId).trim();
    return platform && ext ? formatAccount(q.findByExt.get(platform, ext), Boolean(includeSecrets)) : null;
  };
  const listAccounts = ({ platform = null } = {}) => {
    const p = platform != null ? String(platform).trim() : '';
    return (p ? q.listByPlatform.all(p) : q.listAll.all()).map((row) => formatAccount(row, false));
  };

  function isExcludedUser(accountId, { userId = null, phone = null } = {}) {
    const id = String(accountId ?? '').trim();
    const row = id ? q.getById.get(id) : null;
    if (!row) return false;
    const list = parseJson(row.excluded_users_json, [], Array.isArray);
    const [uid, ph] = [userId != null ? String(userId).trim() : '', phone != null ? normPhone(phone) : ''];
    if (!list.length || (!uid && !ph)) return false;
    return list.some((item) => {
      if (typeof item === 'string') { const s = item.trim(); return (uid && s === uid) || (ph && normPhone(s) === ph); }
      return Boolean(item && typeof item === 'object' && ((uid && String(item.userId ?? item.id ?? '').trim() === uid) || (ph && normPhone(item.phone ?? '') === ph)));
    });
  }

  async function refreshExpiringTokens({ withinMs = 15 * 60_000, refreshFn } = {}) {
    if (typeof refreshFn !== 'function') throw new Error('refreshFn phải là function');
    const cutoffMs = nowDate().getTime() + (Number.isFinite(withinMs) ? withinMs : 15 * 60_000);
    const due = q.listExpiringOa.all().filter((r) => { const t = Date.parse(r.token_expires_at); return Number.isFinite(t) && t <= cutoffMs; });
    const [updated, failed] = [[], []];
    for (const row of due) {
      const secrets = [keyHex, keyB64, typeof masterKey === 'string' ? masterKey.trim() : ''];
      try {
        const rt = decryptSecret(row.refresh_token_enc, keyBuf);
        secrets.push(rt);
        const res = await refreshFn({ accountId: row.account_id, externalId: row.external_id ?? null, refreshToken: rt });
        if (!res || typeof res !== 'object' || !String(res.accessToken ?? '').trim()) throw new Error('refreshFn không trả về accessToken mới');
        secrets.push(String(res.accessToken));
        if (res.refreshToken) secrets.push(String(res.refreshToken));
        q.updateTokens.run(encryptSecret(String(res.accessToken), keyBuf), resolveSecret(res.refreshToken, row.refresh_token_enc),
          normIsoDate(res.tokenExpiresAt, row.token_expires_at), nowDate().toISOString(), row.account_id);
        updated.push(row.account_id);
      } catch (err) {
        failed.push({ accountId: row.account_id, error: scrubError(err, secrets) });
      }
    }
    return { updated, failed };
  }

  return {
    upsertAccount, getAccount, findByExternalId, listAccounts, isExcludedUser, refreshExpiringTokens,
    close: () => { if (!closed) { closed = true; db.close(); } },
  };
}
