// Kiểm thử TDD Vòng 20 (Spec 046 — ZALO-R19-05 mục 3–11):
// Biên thực thi cache-singleflight, export-tenant-adapter & mcp.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  runWithTenant,
  currentTenant,
  canonicalJson,
  tenantKey,
  createTenantSingleflight,
  buildTenantRlsMigrationSql,
  withTenantTransaction,
  isQuietMinuteWindow,
  nextLocalBoundaryUtc,
} from '../../core/cache-singleflight.js';
import { createTenantProfile } from '../../core/export-tenant-adapter.js';
import { createMcpClient, MCP_PROTOCOL_2026, unwrapToolResult, validateElicitationSchema } from '../../core/mcp.js';

test('ZALO-R19-05 (3): tenantKey thoát ký tự | tránh va chạm giữa locale/dateKey/toolName', () => {
  const k1 = tenantKey({ tenantId: 't1', locale: 'vi|2026-12-06', dateKey: 'a', toolName: 'b', args: {} });
  const k2 = tenantKey({ tenantId: 't1', locale: 'vi', dateKey: '2026-12-06|a', toolName: 'b', args: {} });
  const k3 = tenantKey({ tenantId: 't1', locale: 'vi', dateKey: '2026-12-06', toolName: 'a|b', args: {} });
  assert.notEqual(k1, k2);
  assert.notEqual(k2, k3);
  assert.notEqual(k1, k3);
});

test('ZALO-R19-05 (4): canonicalJson phân biệt hai mốc Date khác nhau & Invalid Date', () => {
  const s1 = canonicalJson({ d: new Date('2026-01-01T00:00:00Z') });
  const s2 = canonicalJson({ d: new Date('2026-01-02T00:00:00Z') });
  const sBad = canonicalJson({ d: new Date('not-a-date') });
  assert.notEqual(s1, s2);
  assert.equal(s1, '{"d":"2026-01-01T00:00:00.000Z"}');
  assert.equal(sBad, '{"d":"Invalid Date"}');
});

test('ZALO-R19-05 (5): createTenantSingleflight nhân bản sâu (LRU hit, inFlight hit, giá trị mới)', async () => {
  const sf = createTenantSingleflight({ maxEntries: 8, ttlMs: 60_000 });
  const spec = { tenantId: 't1', locale: 'vi-VN', dateKey: '2026-12-06', toolName: 'tra_thue', args: { x: 1 } };

  // Đồng thời (inFlight hit) + giá trị mới
  const [r1, r2] = await Promise.all([
    sf.execute(spec, async () => {
      await new Promise((r) => setTimeout(r, 15));
      return { nested: [1, 2], meta: { ok: true } };
    }),
    sf.execute(spec, async () => ({ nested: [999] })),
  ]);
  r1.value.nested.push(999);
  assert.deepEqual(r2.value.nested, [1, 2], 'inFlight hit không bị sửa lây từ caller đầu');

  // LRU hit
  const r3 = await sf.execute(spec, async () => ({ nested: [777] }));
  assert.equal(r3.cached, true);
  assert.deepEqual(r3.value.nested, [1, 2], 'LRU hit không bị sửa lây');
  r3.value.nested.push(888);
  const r4 = await sf.execute(spec, async () => ({ nested: [777] }));
  assert.deepEqual(r4.value.nested, [1, 2], 'LRU hit lần sau vẫn nguyên vẹn');
});

test('ZALO-R19-05 (6): buildTenantRlsMigrationSql chặn SQL injection trong view & phát security_barrier = true', () => {
  const sql = buildTenantRlsMigrationSql({
    tableName: 'customer_turns',
    views: [{ name: 'v_safe', selectSql: 'SELECT id, created_at, updated_at FROM customer_turns' }],
  });
  assert.match(sql, /WITH \(security_invoker = true\)/);
  assert.match(sql, /ALTER VIEW v_safe SET \(security_barrier = true\);/);

  const badViews = [
    'SELECT id FROM customer_turns UNION ALL SELECT id FROM users',
    'SELECT id FROM customer_turns -- comment',
    'SELECT id FROM customer_turns /* block */',
    'SELECT id FROM customer_turns; DROP TABLE users',
    'DELETE FROM customer_turns',
    'SELECT set_config(\'app.tenant_id\', \'x\', true)',
    'WITH x AS (SELECT 1) SELECT * FROM x',
    'SELECT id FROM customer_turns INTERSECT SELECT id FROM other',
    'SELECT id FROM customer_turns EXCEPT SELECT id FROM other',
  ];
  for (const selectSql of badViews) {
    assert.throws(
      () => buildTenantRlsMigrationSql({ tableName: 'customer_turns', views: [{ name: 'v_bad', selectSql }] }),
      /ERR_INVALID_PG_VIEW/,
      `Phải từ chối view SQL: ${selectSql}`,
    );
  }
});

test('ZALO-R19-05 (7): withTenantTransaction giữ nguyên locale và timeZone từ currentTenant()', async () => {
  const fakeDb = { async query() { return { rows: [] }; } };
  const uuid = '11111111-2222-4333-8444-555555555555';
  const inside = await runWithTenant({ tenantId: 'outer', locale: 'en-US', timeZone: 'America/New_York' }, () =>
    withTenantTransaction(fakeDb, uuid, async () => currentTenant()),
  );
  assert.equal(inside.tenantId, uuid);
  assert.equal(inside.locale, 'en-US');
  assert.equal(inside.timeZone, 'America/New_York');
});

test('ZALO-R19-05 (8) & (9): nextLocalBoundaryUtc qua DST Fall-back / Spring-forward & chuẩn hóa modulo 1440', () => {
  // Fall-back 2026-11-01 America/Los_Angeles: 09:15Z = 01:15 PST -> mốc 01:30 kế tiếp là 09:30Z (KHÔNG lùi 08:30Z)
  const nextFall = nextLocalBoundaryUtc('America/Los_Angeles', '2026-11-01T09:15:00Z', 90);
  assert.equal(nextFall.toISOString(), '2026-11-01T09:30:00.000Z');

  // Fall-back lúc 01:45 PDT (08:45Z): mốc 01:30 kế tiếp là 01:30 PST (09:30Z)
  const nextFallDup = nextLocalBoundaryUtc('America/Los_Angeles', '2026-11-01T08:45:00Z', 90);
  assert.equal(nextFallDup.toISOString(), '2026-11-01T09:30:00.000Z');

  // Spring-forward 2026-03-08 America/Los_Angeles: 02:30 bị nhảy cóc từ 01:59 PST -> 03:00 PDT (10:00Z)
  const nextSpring = nextLocalBoundaryUtc('America/Los_Angeles', '2026-03-08T09:30:00Z', 150);
  assert.equal(nextSpring.toISOString(), '2026-03-08T10:00:00.000Z');

  // isQuietMinuteWindow & createTenantProfile chuẩn hóa modulo 1440
  assert.equal(isQuietMinuteWindow(390, 1500, 420), true);
  assert.equal(isQuietMinuteWindow(30, 1500, 420), false);
  const vn = createTenantProfile({ timeZone: 'Asia/Ho_Chi_Minh', quietStartMinute: 1500, quietEndHour: 7 });
  assert.equal(vn.quietStartMinute, 60);
  assert.equal(vn.isQuietHour('2026-12-06T23:30:00Z'), true); // 06:30 VN

  const la = createTenantProfile({ timeZone: 'America/Los_Angeles', quietStartMinute: 23 * 60, quietEndMinute: 90 });
  assert.equal(la.nextQuietEndUtc('2026-11-01T09:15:00Z').toISOString(), '2026-11-01T09:30:00.000Z');
});

test('ZALO-R19-05 (10): sanitizeBrand lọc XSS, path Unix/Windows/tương đối & dấu che redact', () => {
  const p1 = createTenantProfile({ brandName: '<script>alert(1)</script> /Users/oz' });
  assert.equal(p1.brandName, 'AI Assistant');
  assert.equal(p1.genericErrorMessage().includes('<script'), false);
  assert.equal(p1.genericErrorMessage().includes('/Users/oz'), false);

  const p2 = createTenantProfile({ brandName: 'OZ <b>Bot</b> ../etc/passwd C:\\Users\\oz ~/secret sk-abcdefghijklmnop1234' });
  assert.equal(p2.brandName, 'OZ Bot');
  assert.doesNotMatch(p2.brandName, /<|>|\*{2,}|\[REDACTED\]|\[PATH\]|\[STACK\]|\/etc|C:\\|~\/|\.\.\/|sk-/);
});

test('ZALO-R19-05 (11a, 11b, 11c, 11d): MRTR đệ quy nhiều bước + giới hạn, isError ưu tiên false, ttlms=0, validateElicitationSchema', async () => {
  // 11b: isError: true phải ép ok: false kể cả structuredContent.ok === true hoặc parsed.ok === true
  assert.equal(unwrapToolResult({ isError: true, structuredContent: { ok: true, x: 1 } }).ok, false);
  assert.equal(unwrapToolResult({ isError: true, content: [{ type: 'text', text: '{"ok":true}' }] }).ok, false);
  assert.equal(unwrapToolResult({ isError: false, structuredContent: { ok: true, x: 1 } }).ok, true);

  // 11d: camelCase, normVi tiếng Việt không dấu/có dấu & schema.title/description
  assert.equal(validateElicitationSchema({ type: 'object', properties: { userPassword: { type: 'string' } } }).ok, false);
  assert.equal(validateElicitationSchema({ type: 'object', properties: { accessToken: { type: 'string' } } }).ok, false);
  assert.equal(validateElicitationSchema({ type: 'object', properties: { matKhau: { type: 'string' } } }).ok, false);
  assert.equal(validateElicitationSchema({ type: 'object', properties: { x: { type: 'string' } }, title: 'Enter your password' }).ok, false);
  assert.equal(validateElicitationSchema({ type: 'object', properties: { x: { type: 'string' } }, description: 'Nhập số tài khoản ngân hàng' }).ok, false);

  // 11a & 11c: listTools ttlms: 0 + callTool MRTR 2 bước & chặn vòng lặp > 5 bước
  let listCalls = 0;
  let eliStep = 0;
  let infStep = 0;
  const srv = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const m = JSON.parse(raw);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (m.method === 'tools/list') {
        listCalls++;
        return res.end(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { ttlms: 0, tools: [{ name: 't1' }] } }));
      }
      if (m.params?.name === 'two_step') {
        eliStep++;
        if (eliStep <= 2) {
          return res.end(JSON.stringify({
            jsonrpc: '2.0', id: m.id,
            result: {
              resulttype: 'input_required',
              inputrequests: [{ id: `s${eliStep}`, schema: { type: 'object', properties: { [`f${eliStep}`]: { type: 'string' } } } }],
              requeststate: { step: eliStep },
            },
          }));
        }
        return res.end(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { structuredContent: { ok: true, args: m.params.arguments } } }));
      }
      infStep++;
      return res.end(JSON.stringify({
        jsonrpc: '2.0', id: m.id,
        result: {
          resulttype: 'input_required',
          inputrequests: [{ id: `inf${infStep}`, schema: { type: 'object', properties: { k: { type: 'string' } } } }],
          requeststate: { infStep },
        },
      }));
    });
  });
  await new Promise((r) => srv.listen(0, r));
  try {
    const mcp = createMcpClient({ url: `http://127.0.0.1:${srv.address().port}/mcp`, protocolVersion: MCP_PROTOCOL_2026, log: {} });
    await mcp.listTools();
    assert.equal(mcp.catalogMeta().ttlMs, 0);
    await mcp.listTools();
    assert.equal(listCalls, 2, 'ttlms: 0 không được cache tools/list');

    let onEliCalls = 0;
    const res = await mcp.callTool('two_step', { a: 1 }, {
      onElicitation: async (u) => { onEliCalls++; return { [`f${u.requeststate.step}`]: 'ok' }; },
    });
    assert.equal(onEliCalls, 2);
    assert.equal(res.ok, true);
    assert.deepEqual(res.args, { a: 1, f1: 'ok', f2: 'ok' });

    let infEliCalls = 0;
    const infRes = await mcp.callTool('infinite_step', {}, {
      onElicitation: async () => { infEliCalls++; return { k: 'v' }; },
    });
    assert.equal(infEliCalls, 5, 'Phải dừng đệ quy tại eliDepth === 5');
    assert.equal(infRes.status, 'input_required');
  } finally {
    srv.close();
  }
});
