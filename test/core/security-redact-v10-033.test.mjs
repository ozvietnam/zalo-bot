// Kiểm thử TDD Spec 033 (Vòng 10): Bearer/Basic/Token quotes & partial mask, SECRET_KV = whitespace, PII_QUERY passport_number/id, cheSdt & extractPhone (+84)/(024)/(0912).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { redact, redactSecrets, redactIdentity, findLeak } from '../../core/redact.js';
import { cheSdt } from '../../core/sdt.js';
import { extractPhone } from '../../core/customers.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('Spec 033 (redact): Bearer & Auth header quotes, partial-mask ***abc123 và idempotent ***', () => {
  const cases = [
    ['Authorization: Bearer "mytoken123"', 'Authorization: Bearer ***'],
    ["Authorization: Bearer 'mytoken123'", 'Authorization: Bearer ***'],
    ['Authorization: Bearer \\"mytoken123\\"', 'Authorization: Bearer ***'],
    ['{"Authorization": "Bearer mytoken123"}', '{"Authorization": "Bearer ***"}'],
    ['{"Authorization": "Bearer \\"mytoken123\\""}', '{"Authorization": "Bearer ***"}'],
    ['Bearer ***abc123', 'Bearer ***'],
    ['Bearer "***abc123"', 'Bearer ***'],
    ['Authorization: Bearer ***abc123', 'Authorization: Bearer ***'],
    ['Authorization: Basic "dXNlcjpwYXNz"', 'Authorization: Basic ***'],
    ['Authorization: Token "toksecret12345"', 'Authorization: Token ***'],
    ['Authorization: Basic ***abc123', 'Authorization: Basic ***'],
    ['Authorization: Token ***abc123', 'Authorization: Token ***'],
    ['{"Authorization": "Basic \\"dXNlcjpwYXNz\\""}', '{"Authorization": "Basic ***"}'],
  ];

  for (const [raw, expected] of cases) {
    assert.equal(findLeak(raw), 'secret', `findLeak phải bắt secret: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactSecrets(raw), expected, `redactSecrets sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent trên: ${out}`);
  }

  for (const clean of [
    'Authorization: Bearer ***',
    'Authorization: Bearer "***"',
    '{"Authorization": "Bearer ***"}',
    '{"Authorization": "Bearer \\"***\\""}',
    'Authorization: Basic ***',
    'Authorization: Token ***',
    'Authorization: Basic "***"',
    'Authorization: Token "***"',
    'Authorization: Bearer [REDACTED]',
    'Authorization: Basic [REDACTED]',
  ]) {
    assert.equal(findLeak(clean), null, `không được báo leak trên sạch: ${clean}`);
    assert.equal(redact(clean), clean, `không được sửa nhầm: ${clean}`);
  }
});

test('Spec 033 (redact): SECRET_KV_RE hỗ trợ khoảng trắng quanh = không ngoặc và giữ sạch văn bản thường', () => {
  const kvCases = [
    ['x-api-key = secretkey123456', 'x-api-key = ***'],
    ['api_key = abcdef123456', 'api_key = ***'],
    ['refresh_token = rtok12345678', 'refresh_token = ***'],
    ['x-api-key = "secretkey123456"', 'x-api-key = "***"'],
    ['access_token  =  atok12345678', 'access_token  =  ***'],
  ];

  for (const [raw, expected] of kvCases) {
    assert.equal(findLeak(raw), 'secret', `findLeak phải bắt secret: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redactSecrets(raw), expected);
  }

  for (const safe of [
    'x-api-key = ***',
    'x-api-key = "***"',
    'x-api-key = 123',
    'api_key = [REDACTED]',
    'Em gửi anh api_key = [EMAIL]',
    'Em gửi anh token trong tin nhắn nhé',
  ]) {
    assert.equal(findLeak(safe), null, `không được báo leak nhầm: ${safe}`);
    assert.equal(redact(safe), safe, `không được sửa nhầm: ${safe}`);
  }
});

test('Spec 033 (redact): PII_QUERY_RE che đủ passport_number, passport_id và biến thể gạch nối/ngắn', () => {
  const url = 'https://a.vn/x?passport_number=B1234567&passport_id=C987654';
  assert.equal(findLeak(url), 'pii');
  const out = redact(url);
  assert.equal(out, 'https://a.vn/x?passport_number=***&passport_id=***');
  assert.equal(findLeak(out), null);
  assert.equal(redactIdentity(url), out);

  for (const u of [
    'https://a.vn/x?passport-number=B1234567',
    'https://a.vn/x?passport_num=B1234567',
    'https://a.vn/x?passport-id=C987654',
    'https://a.vn/x#passport_number=B1234567',
    'https://a.vn/x?a=1&passport_id%3dC987654',
  ]) {
    assert.equal(findLeak(u), 'pii', `findLeak phải bắt URL PII: ${u}`);
    const clean = redact(u);
    assert.equal(clean.includes('B1234567') || clean.includes('C987654'), false, `còn sót PII: ${clean}`);
    assert.equal(findLeak(clean), null, `sau redact phải sạch: ${clean}`);
  }
});

test('Spec 033 (sdt & customers): cheSdt và extractPhone xử lý (+84)/(024)/(0912) và giữ bất biến', () => {
  const pMob = ['0912', '345', '678'].join('');
  const pLand = ['024', '3825', '1234'].join('');
  const pHot = ['0972', '433', '318'].join('');

  const mobParen = ['(+84)', '912', '345', '678'].join(' ');
  const landParen = ['(024)', '3825', '1234'].join(' ');
  const mobAreaParen = ['(0912)', '345', '678'].join(' ');
  const intlZeroParen = ['(+84)', '(0)', '24', '3825', '1234'].join(' ');

  assert.equal(cheSdt(mobParen), '***');
  assert.equal(cheSdt(landParen), '***');
  assert.equal(cheSdt(mobAreaParen), '***');
  assert.equal(cheSdt(intlZeroParen), '***');
  assert.equal(cheSdt(`Hotline ${mobParen}`), 'Hotline ***');
  assert.equal(cheSdt(`(SĐT: +84 ${['912', '345', '678'].join(' ')})`), '(SĐT: ***)');
  assert.equal(cheSdt(`Hotline (+84 (0) 24 ${['3825', '1234'].join(' ')})`), 'Hotline (***)');

  assert.equal(extractPhone(mobParen), pMob);
  assert.equal(extractPhone(landParen), pLand);
  assert.equal(extractPhone(mobAreaParen), pMob);
  assert.equal(extractPhone(intlZeroParen), pLand);
  assert.equal(extractPhone('0972 433 318 (12)'), pHot);
  assert.equal(extractPhone('0972 433 318 (12)', new Set([pHot])), null);
  assert.equal(extractPhone(`Hotline 0972 433 318 (12), khách ${mobParen}`, new Set([pHot])), pMob);

  for (const sample of [mobParen, landParen, mobAreaParen, intlZeroParen]) {
    assert.notEqual(extractPhone(sample), null);
    assert.equal(cheSdt(sample).replace(/\D/g, ''), '', `bất biến che ⊇ extractPhone cho: ${sample}`);
  }
});

test('Spec 033: các tệp sửa giữ đúng giới hạn < 300 dòng', () => {
  for (const rel of ['core/redact.js', 'core/sdt.js', 'core/customers.js']) {
    const lines = readFileSync(join(ROOT, rel), 'utf8').split('\n').length - 1;
    assert.ok(lines < 300, `${rel} dài ${lines} dòng (phải < 300)`);
  }
});

test('Spec 033 (redact Audit V1): SECRET_KV_RE bắt đủ dotted secrets có số hoặc trong ngoặc, vẫn miễn thuộc tính JS', async () => {
  const { redact, findLeak } = await import('../../core/redact.js');
  const dottedSecrets = [
    '{"x-api-key": "prod.secretkey123"}',
    'x-api-key = "secret123.token456"',
    'x-api-key: secret123.token456',
    'api_key=abc.def123456',
    'api_key = a1.b2.c3d4e5',
    'x-api-key = my_key_1.secret_2',
    '{"x-api-key": "foo.secret_token"}',
    'x-api-key: foo.secret_token',
    'x-api-key = foo.secret_token',
  ];
  for (const s of dottedSecrets) {
    assert.equal(findLeak(s), 'secret', `Phải phát hiện secret: ${s}`);
    const masked = redact(s);
    assert.equal(findLeak(masked), null, `Sau redact phải sạch: ${masked}`);
  }
  assert.equal(findLeak('const apiKey = tuyChon.apiKey ?? "";'), null);
});
