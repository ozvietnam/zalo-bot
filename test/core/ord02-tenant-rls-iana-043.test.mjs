// Kiểm thử TDD Spec 043 (ORD-2026-12-05-02 — Nhóm 1 & 2 & 3a): AsyncLocalStorage tenantKey, Singleflight LRU,
// PostgreSQL FORCE RLS 0-dep, IANA 2-step DST & Raw-Buffer HMAC Webhook Verifier.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  runWithTenant,
  currentTenant,
  tenantKey,
  createTenantSingleflight,
  buildTenantRlsMigrationSql,
  withTenantTransaction,
  getLocalParts,
  zonedWallTimeToUtcMs,
  verifyWebhookHmac,
} from '../../core/cache-singleflight.js';
import { createTenantProfile } from '../../core/export-tenant-adapter.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('Spec 043 (1a): tenantKey đọc AsyncLocalStorage fail-closed & 2 khách thuê đồng thời < 1ms không rò chéo Singleflight', async () => {
  assert.throws(() => tenantKey({ locale: 'vi-VN', dateKey: '2026-12-06', toolName: 'tra_thue', args: { maHs: '84137090' } }), /ERR_MISSING_TENANT_ID/);
  assert.throws(() => runWithTenant({ tenantId: '' }, () => {}), /ERR_MISSING_TENANT_CONTEXT/);
  assert.throws(() => runWithTenant({ tenantId: '../evil' }, () => {}), /ERR_MISSING_TENANT_CONTEXT/);

  await runWithTenant({ tenantId: 'tenant-alpha', locale: 'vi-VN', timeZone: 'Asia/Ho_Chi_Minh' }, async () => {
    assert.equal(currentTenant()?.tenantId, 'tenant-alpha');
    assert.throws(() => tenantKey({ tenantId: 'tenant-beta', toolName: 'tra_thue', args: {} }), /ERR_TENANT_MISMATCH/);
    const k1 = tenantKey({ locale: 'vi-VN', dateKey: '2026-12-06', toolName: 'tra_thue', args: { a: 1, b: 2 } });
    const k2 = tenantKey({ locale: 'vi-VN', dateKey: '2026-12-06', toolName: 'tra_thue', args: { b: 2, a: 1 } });
    assert.equal(k1, k2, 'canonicalJson phải giữ khóa trùng khi thứ tự khóa khác nhau');
    assert.ok(k1.startsWith('tenant-alpha|vi-VN|2026-12-06|tra_thue|'));
  });

  const sf = createTenantSingleflight({ maxEntries: 2, ttlMs: 60_000 });
  const spec = { locale: 'en-US', dateKey: '2026-12-06', toolName: 'tra_thue', args: { maHs: '84137090' } };
  await assert.rejects(() => sf.execute(spec, async () => 'nope'), /ERR_MISSING_TENANT_ID/);

  let callsA = 0, callsB = 0;
  const pA1 = runWithTenant({ tenantId: 'tenant-A' }, () => sf.execute(spec, async () => {
    callsA++;
    await new Promise((r) => setTimeout(r, 15));
    return { tenant: 'A', rate: 5 };
  }));
  const pB1 = runWithTenant({ tenantId: 'tenant-B' }, () => sf.execute(spec, async () => {
    callsB++;
    await new Promise((r) => setTimeout(r, 15));
    return { tenant: 'B', rate: 12 };
  }));
  const pA2 = runWithTenant({ tenantId: 'tenant-A' }, () => sf.execute(spec, async () => {
    callsA++;
    return { tenant: 'A', rate: 999 };
  }));

  const [rA1, rB1, rA2] = await Promise.all([pA1, pB1, pA2]);
  assert.equal(callsA, 1, 'tenant-A gọi đồng thời phải coalesced thành 1 lần tải');
  assert.equal(callsB, 1, 'tenant-B đồng thời < 1ms phải chạy loader tách biệt hoàn toàn');
  assert.deepEqual(rA1.value, { tenant: 'A', rate: 5 });
  assert.deepEqual(rB1.value, { tenant: 'B', rate: 12 });
  assert.equal(rA2.coalesced, true);
  assert.deepEqual(rA2.value, { tenant: 'A', rate: 5 });

  // LRU eviction bound maxEntries = 2
  const rC = await runWithTenant({ tenantId: 'tenant-C' }, () => sf.execute(spec, async () => ({ tenant: 'C' })));
  assert.equal(rC.cached, false);
  assert.equal(sf.size(), 2);
});

test('Spec 043 (1b): Hợp đồng PostgreSQL FORCE RLS 0-dep & withTenantTransaction set_config tham số $1', async () => {
  const sql = buildTenantRlsMigrationSql({
    tableName: 'customer_turns',
    appRole: 'oz_app_runtime',
    views: [{ name: 'v_customer_turns_safe', selectSql: 'SELECT id, tenant_id, created_at FROM customer_turns' }],
  });
  assert.match(sql, /ALTER ROLE oz_app_runtime NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;/);
  assert.match(sql, /ALTER TABLE customer_turns ENABLE ROW LEVEL SECURITY;/);
  assert.match(sql, /ALTER TABLE customer_turns FORCE ROW LEVEL SECURITY;/);
  assert.match(sql, /NULLIF\(current_setting\('app\.tenant_id', true\), ''\)::uuid/);
  assert.match(sql, /WITH \(security_invoker = true\)/);
  assert.throws(() => buildTenantRlsMigrationSql({ tableName: 'bad; DROP TABLE x' }), /ERR_INVALID_PG_IDENT/);

  const logSql = [];
  const fakeDb = {
    async query(q, params = []) {
      logSql.push({ q, params });
      return { rows: [{ tenant: currentTenant()?.tenantId }] };
    },
  };
  const uuid = '11111111-2222-4333-8444-555555555555';
  const rows = await withTenantTransaction(fakeDb, uuid, async (tx) => tx.query('SELECT id FROM customer_turns'));
  assert.equal(rows.rows[0].tenant, uuid);
  assert.deepEqual(logSql.map((x) => [x.q, x.params]), [
    ['BEGIN', []],
    ["SELECT set_config('app.tenant_id', $1, true)", [uuid]],
    ['SELECT id FROM customer_turns', []],
    ['COMMIT', []],
  ]);

  await assert.rejects(() => withTenantTransaction(fakeDb, 'not-a-uuid', async () => {}), /ERR_INVALID_TENANT_UUID/);
  const rbLog = [];
  const errDb = { async query(q, params = []) { rbLog.push(q); if (q.startsWith('SELECT id')) throw new Error('boom'); } };
  await assert.rejects(() => withTenantTransaction(errDb, uuid, async (tx) => tx.query('SELECT id')), /boom/);
  assert.deepEqual(rbLog, ['BEGIN', "SELECT set_config('app.tenant_id', $1, true)", 'SELECT id', 'ROLLBACK']);
});

test('Spec 043 (2): Đồng hồ IANA 2 bước DST qua ngày 23h/25h (US & EU), múi giờ lẻ +05:30/+05:45 & [startMin, endMin)', () => {
  // Spring-forward 2026-03-08 America/Los_Angeles (02:00 PST -> 03:00 PDT, ngày dài 23h)
  const la = createTenantProfile({ timeZone: 'America/Los_Angeles', quietStartMinute: 23 * 60 + 30, quietEndMinute: 6 * 60 + 45 });
  const mar8Start = new Date(zonedWallTimeToUtcMs('America/Los_Angeles', { year: 2026, month: 3, day: 8, hour: 0, minute: 0 }));
  const mar9Midnight = la.nextLocalMidnightUtc(mar8Start);
  assert.equal((mar9Midnight.getTime() - mar8Start.getTime()) / 3_600_000, 23, '2026-03-08 ở Los Angeles dài đúng 23 giờ');
  assert.equal(la.localDateKey(mar9Midnight), '2026-03-09');

  // Fall-back 2026-11-01 America/Los_Angeles (02:00 PDT -> 01:00 PST, ngày dài 25h)
  const nov1Start = new Date(zonedWallTimeToUtcMs('America/Los_Angeles', { year: 2026, month: 11, day: 1, hour: 0, minute: 0 }));
  const nov2Midnight = la.nextLocalMidnightUtc(nov1Start);
  assert.equal((nov2Midnight.getTime() - nov1Start.getTime()) / 3_600_000, 25, '2026-11-01 ở Los Angeles dài đúng 25 giờ');

  // EU Berlin 2026-03-29 (23h) & 2026-10-25 (25h)
  const eu = createTenantProfile({ timeZone: 'Europe/Berlin' });
  const euMar29 = new Date(zonedWallTimeToUtcMs('Europe/Berlin', { year: 2026, month: 3, day: 29, hour: 0, minute: 0 }));
  assert.equal((eu.nextLocalMidnightUtc(euMar29).getTime() - euMar29.getTime()) / 3_600_000, 23);
  const euOct25 = new Date(zonedWallTimeToUtcMs('Europe/Berlin', { year: 2026, month: 10, day: 25, hour: 0, minute: 0 }));
  assert.equal((eu.nextLocalMidnightUtc(euOct25).getTime() - euOct25.getTime()) / 3_600_000, 25);

  // Fractional offsets: Asia/Kolkata (+05:30) & Asia/Kathmandu (+05:45)
  assert.equal(getLocalParts('Asia/Kolkata', new Date('2026-12-06T00:00:00Z')).offsetMin, 330);
  assert.equal(getLocalParts('Asia/Kathmandu', new Date('2026-12-06T00:00:00Z')).offsetMin, 345);

  // Half-open [startMin, endMin) minute accuracy
  const t2329 = new Date(zonedWallTimeToUtcMs('America/Los_Angeles', { year: 2026, month: 6, day: 10, hour: 23, minute: 29 }));
  const t2330 = new Date(zonedWallTimeToUtcMs('America/Los_Angeles', { year: 2026, month: 6, day: 10, hour: 23, minute: 30 }));
  const t0644 = new Date(zonedWallTimeToUtcMs('America/Los_Angeles', { year: 2026, month: 6, day: 11, hour: 6, minute: 44 }));
  const t0645 = new Date(zonedWallTimeToUtcMs('America/Los_Angeles', { year: 2026, month: 6, day: 11, hour: 6, minute: 45 }));
  assert.equal(la.isQuietHour(t2329), false);
  assert.equal(la.isQuietHour(t2330), true);
  assert.equal(la.isQuietHour(t0644), true);
  assert.equal(la.isQuietHour(t0645), false);
});

test('Spec 043 (3a): verifyWebhookHmac kiểm Buffer thô trước timingSafeEqual, replay timestamp, 401 & xoay vòng 2 khóa', () => {
  const rawBody = Buffer.from('{"event":"msg","text":"xin chào"}', 'utf8');
  const nowMs = Date.parse('2026-12-06T03:00:00.000Z');
  const ts = String(Math.floor(nowMs / 1000));
  const sigPrimary = `sha256=${createHmac('sha256', 'secret-new').update(rawBody).digest('hex')}`;
  const sigSecondary = `sha256=${createHmac('sha256', 'secret-old').update(Buffer.concat([Buffer.from(`${ts}.`), rawBody])).digest('hex')}`;

  assert.equal(verifyWebhookHmac({ rawBody: rawBody.toString('utf8'), signatureHeader: sigPrimary, secrets: ['secret-new'] }).status, 401);
  assert.equal(verifyWebhookHmac({ rawBody, signatureHeader: '', secrets: ['secret-new'] }).status, 401);
  assert.equal(verifyWebhookHmac({ rawBody, signatureHeader: 'sha256=deadbeef', secrets: ['secret-new'] }).status, 401);
  assert.equal(verifyWebhookHmac({ rawBody, signatureHeader: sigPrimary, timestampHeader: String(Math.floor(nowMs / 1000) - 600), secrets: ['secret-new'], nowMs }).status, 401);

  const ok1 = verifyWebhookHmac({ rawBody, signatureHeader: sigPrimary, timestampHeader: ts, secrets: ['secret-new', 'secret-old'], nowMs });
  assert.equal(ok1.ok, true);
  assert.equal(ok1.keyIndex, 0);

  const ok2 = verifyWebhookHmac({ rawBody, signatureHeader: sigSecondary, timestampHeader: ts, secrets: ['secret-new', 'secret-old'], nowMs });
  assert.equal(ok2.ok, true);
  assert.equal(ok2.keyIndex, 1);

  const csSrc = readFileSync(join(ROOT, 'core/cache-singleflight.js'), 'utf8');
  assert.ok((csSrc.match(/\n/g) || []).length < 300);
});
