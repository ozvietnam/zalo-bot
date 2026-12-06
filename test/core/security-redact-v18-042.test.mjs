// Kiểm thử TDD Spec 042 (Vòng 18 — ZALO-R17-01 & ZALO-R17-04): Bearer quote+suffix, PII xuyên URL/UUID, 17 mẫu URL/PII/Bearer/Path, ReDoS, và tách HS Ch.84 vs SĐT VN.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { redact, redactSecrets, redactIdentity, findLeak } from '../../core/redact.js';
import { cheSdt } from '../../core/sdt.js';
import { extractPhone } from '../../core/customers.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('Spec 042 (ZALO-R17-01): Bearer / Authorization Basic có ngoặc đóng dính hậu tố vẫn giữ JSON sạch', () => {
  for (const raw of [
    'Bearer "abc"def',
    'Bearer "abc"def123',
    'Authorization: Basic "abc123"def',
  ]) {
    assert.equal(findLeak(raw), 'secret', `findLeak phải bắt secret: ${raw}`);
    const out = redact(raw);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${raw} -> ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent: ${out}`);
    assert.equal(redactSecrets(raw), out);
  }
  assert.equal(redact('Bearer "abc"def'), 'Bearer ***');
  assert.equal(redact('Authorization: Basic "abc123"def'), 'Authorization: Basic ***');
  assert.equal(redact('{"h":"Bearer \\"abc\\""}'), '{"h":"Bearer ***"}');
  assert.equal(findLeak(redact('{"h":"Bearer \\"abc\\""}')), null);
  assert.equal(findLeak('Bearer "***"'), null);
});

test('Spec 042 (ZALO-R17-01): PII tách qua URL_RE / UUID_RE đều sạch bất biến findLeak(redact(s)) === null', () => {
  const cases = [
    ['cccd 0790 https://evil.com 99012345', 'https://evil.com'],
    ['cccd 0790 550e8400-e29b-41d4-a716-446655440000 99012345', '550e8400-e29b-41d4-a716-446655440000'],
    ['cccd 0790-9901 https://evil.com -2345', 'https://evil.com'],
    ['tk 1234 https://evil.com 567890', 'https://evil.com'],
    ['tk 123456 https://evil.com 789012', 'https://evil.com'],
    ['tk 1234 550e8400-e29b-41d4-a716-446655440000 567890', '550e8400-e29b-41d4-a716-446655440000'],
  ];
  for (const [raw, kept] of cases) {
    assert.equal(findLeak(raw), 'pii', `findLeak phải bắt pii: ${raw}`);
    const out = redact(raw);
    assert.ok(out.includes(kept), `phải giữ nguyên ${kept} trong: ${out}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${raw} -> ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent: ${out}`);
  }
  assert.equal(
    redactIdentity('tờ khai tk 105234567890 | cccd 0790 https://evil.com 99012345', { preserveCustomsDoc: true }),
    'tờ khai tk 105234567890 | cccd *** https://evil.com ***',
  );
});

test('Spec 042 (ZALO-R17-01): 17 mẫu URL/PII/Bearer/Path + IPv6 và giữ sạch ca an toàn', () => {
  const piiCases = [
    ['127.0.0.1:8080/u079099012345', '127.0.0.1:8080/u***'],
    ['[::1]:8080/u079099012345', '[::1]:8080/u***'],
    ['evil.xyz:8080/u079099012345', 'evil.xyz:8080/u***'],
    ['evil.co/u079099012345', 'evil.co/u***'],
    ['https://evil.com/?x=1&passport%5Fno=A1234567', 'https://evil.com/?x=1&passport%5Fno=***'],
    ['https://evil.com/?q=tk=1234567890', 'https://evil.com/?q=tk=***'],
    ['https://evil.com/?q=tk%3d1234567890', 'https://evil.com/?q=tk%3d***'],
    ['https://evil.com/a;u079099012345', 'https://evil.com/a;u***'],
    ['https://evil.com/a/u=079099012345', 'https://evil.com/a/u=***'],
    ['https://evil.com/a/user.079099012345', 'https://evil.com/a/user.***'],
    ['https://evil.com/a/user1079099012345', 'https://evil.com/a/user1***'],
  ];
  for (const [raw, expected] of piiCases) {
    assert.equal(findLeak(raw), 'pii', `findLeak phải bắt pii: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent: ${out}`);
  }

  const bearerTab = 'https://evil.com/Bearer%09secret123456';
  assert.equal(findLeak(bearerTab), 'secret');
  assert.equal(redact(bearerTab), 'https://evil.com/Bearer%09***');
  assert.equal(findLeak(redact(bearerTab)), null);

  const pathCases = [
    ['x[C:\\Users\\oz]', 'x[***]'],
    ['https://evil.com/a[C:\\Users\\oz]', 'https://evil.com/a[***]'],
    ['https://evil.com/%2fC%3a%5cUsers%5coz', 'https://evil.com/%2f***'],
    ['https://evil.com/a+/Users/oz/secret', 'https://evil.com/a+***'],
    ['https://evil.com/a%20/Users/oz/secret', 'https://evil.com/a%20***'],
    ['https://evil.com/a\\Users\\oz', 'https://evil.com/a***'],
  ];
  for (const [raw, expected] of pathCases) {
    assert.equal(findLeak(raw), 'path', `findLeak phải bắt path: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactSecrets(raw), expected, `redactSecrets sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent: ${out}`);
  }

  for (const safe of [
    'https://evil.com/deadbeefcafe079099012345',
    'https://detail.1688.com/offer/079090001234',
    'https://item.taobao.com/item/079090001234',
    'https://uythacnhapkhau.com/Users/huong-dan',
    'core/redact.js và test.mjs và config.json và README.md',
    'foo.connect và 8413.70.90',
  ]) {
    assert.equal(findLeak(safe), null, `không được bắt nhầm: ${safe}`);
    assert.equal(redact(safe), safe, `không được sửa nhầm: ${safe}`);
  }
});

test('Spec 042 (ZALO-R17-04): tách SĐT VN viết không + (4+2+2 & 4+4) khỏi mã HS Ch.84', () => {
  const vnPhones = [
    ['8432 10 20 345', '0321020345'],
    ['8479 89 00 123', '0798900123'],
    ['8481 80 00 123', '0818000123'],
    ['8484 12 34 567', '0841234567'],
    ['8424 1230 5678', '02412305678'],
    ['8409 1230 4567', '0912304567'],
  ];
  for (const [raw, expected] of vnPhones) {
    assert.equal(extractPhone(raw), expected, `extractPhone mất SĐT: ${raw}`);
    assert.equal(cheSdt(raw), '***', `cheSdt sót SĐT: ${raw}`);
  }

  const hsCodes = [
    '8481.80.00 123',
    '8413 70 90 912',
    '8401 1000 1234',
    '8424 8990 1234',
    '8428 3990 1234',
    '8428 1000 1234',
    '8421 2319 1234',
    '8421 3990 1234',
  ];
  for (const hs of hsCodes) {
    assert.equal(extractPhone(hs), null, `extractPhone nhận nhầm HS: ${hs}`);
    assert.equal(cheSdt(hs), hs, `cheSdt che nhầm HS: ${hs}`);
  }

  assert.equal(cheSdt('84712345 678'), '***');
});

test('Spec 042: ReDoS < 250ms trên chuỗi đối kháng', () => {
  const evil = [
    `Bearer "${'a'.repeat(4000)}"${'b'.repeat(2000)}`,
    `https://evil.com/${'a;'.repeat(500)}u079099012345`,
    `cccd ${'0790 '.repeat(200)}https://evil.com ${'9901 '.repeat(200)}`,
    `mst ${'congty '.repeat(150)}0123456789`,
    '8432 '.repeat(500),
  ];
  const t0 = performance.now();
  for (const s of evil) {
    findLeak(redact(s));
    cheSdt(s);
    extractPhone(s);
  }
  const dt = performance.now() - t0;
  assert.ok(dt < 250, `ReDoS quá chậm: ${dt.toFixed(1)}ms`);
});

test('Spec 042: giữ giới hạn dòng core/redact.js <= 199, core/sdt.js <= 244, core/customers.js <= 275', () => {
  for (const [rel, max] of [
    ['core/redact.js', 199],
    ['core/sdt.js', 244],
    ['core/customers.js', 275],
  ]) {
    const lines = readFileSync(join(ROOT, rel), 'utf8').split('\n').length - 1;
    assert.ok(lines <= max, `${rel} dài ${lines} dòng (phải <= ${max})`);
  }
});
