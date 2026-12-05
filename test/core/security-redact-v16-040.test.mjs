// Kiểm thử TDD Spec 040 (Vòng 16 — ZALO-R15-04.1 & ZALO-R15-04.3): shadow-masking PII qua URL/UUID, query/path/Bearer URL-encode, và sdt/customers NFKC, 8471, -5/-8, HS 842x.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { redact, redactSecrets, redactIdentity, findLeak } from '../../core/redact.js';
import { cheSdt } from '../../core/sdt.js';
import { extractPhone } from '../../core/customers.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('Spec 040 (ZALO-R15-04.1): shadow-masking PII ngăn cách bởi URL/UUID và giữ nguyên MST một đoạn', () => {
  const cases = [
    ['tk https://evil.com 1234567890', 'https://evil.com', 'tk https://evil.com ***'],
    ['stk https://evil.com 1234567890', 'https://evil.com', 'stk https://evil.com ***'],
    ['mst https://evil.com 0123456789', 'https://evil.com', 'mst https://evil.com ***'],
    ['passport https://evil.com A1234567', 'https://evil.com', 'passport https://evil.com ***'],
    ['cccd https://evil.com 0790990123', 'https://evil.com', 'cccd https://evil.com ***'],
    ['tk 550e8400-e29b-41d4-a716-446655440000 1234567890', '550e8400-e29b-41d4-a716-446655440000', 'tk 550e8400-e29b-41d4-a716-446655440000 ***'],
  ];
  for (const [raw, kept, expected] of cases) {
    assert.equal(findLeak(raw), 'pii', `findLeak phải bắt pii: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.ok(out.includes(kept), `phải giữ nguyên ${kept} trong: ${out}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent: ${out}`);
  }
  assert.equal(redact('MST công ty ABC 3701234567'), 'MST: ***');
  assert.match(redactIdentity('tờ khai tk 105234567890 | passport https://evil.com A1234567', { preserveCustomsDoc: true }), /tờ khai tk 105234567890/);
});

test('Spec 040 (ZALO-R15-04.1): PII_QUERY_RE bắt = và %3d; URL_CCCD_PATH_RE bắt : và /u...', () => {
  const queryCases = [
    ['https://evil.com/?q=passport%3DA1234567', 'https://evil.com/?q=passport%3D***'],
    ['https://evil.com/?q=stk%3D1234567890', 'https://evil.com/?q=stk%3D***'],
  ];
  for (const [raw, expected] of queryCases) {
    assert.equal(findLeak(raw), 'pii', `findLeak phải bắt pii: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactIdentity(raw), expected, `redactIdentity sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent: ${out}`);
  }

  const cccdCases = [
    ['https://evil.com/user-079099012345:1', 'https://evil.com/user-***:1'],
    ['https://evil.com/user:079099012345', 'https://evil.com/user:***'],
    ['https://evil.com/u079099012345', 'https://evil.com/u***'],
  ];
  for (const [raw, expected] of cccdCases) {
    assert.equal(findLeak(raw), 'pii', `findLeak phải bắt pii: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactIdentity(raw), expected, `redactIdentity sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent: ${out}`);
  }
  for (const ecom of [
    'https://img.alicdn.com/imgextra/i1/079090001234/O1CN01.jpg',
    'https://detail.1688.com/offer/079090001234',
  ]) {
    assert.equal(findLeak(ecom), null);
    assert.equal(redact(ecom), ecom);
  }
});

test('Spec 040 (ZALO-R15-04.1): PATH/INTERNAL_* bắt %3a, %5c, %2f và URL_BEARER_RE bắt ;Bearer+', () => {
  const pathCases = [
    ['https://evil.com/file%3a/Users/oz/secret', 'https://evil.com/file%3a***'],
    ['x%3a%5cUsers%5ca', '***'],
    ['q%2fUsers%2foz%2fsecret', 'q***'],
  ];
  for (const [raw, expected] of pathCases) {
    assert.equal(findLeak(raw), 'path', `findLeak phải bắt path: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactSecrets(raw), expected, `redactSecrets sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent: ${out}`);
  }
  assert.equal(findLeak('https://uythacnhapkhau.com/Users/huong-dan'), null);
  assert.equal(redact('https://uythacnhapkhau.com/Users/huong-dan'), 'https://uythacnhapkhau.com/Users/huong-dan');

  const bearer = 'https://evil.com/a;Bearer+secret123456';
  assert.equal(findLeak(bearer), 'secret');
  const outB = redact(bearer);
  assert.equal(outB, 'https://evil.com/a;Bearer+***');
  assert.equal(redactSecrets(bearer), 'https://evil.com/a;Bearer+***');
  assert.equal(findLeak(outB), null);
  assert.equal(redact(outB), outB);
});

test('Spec 040 (ZALO-R15-04.3): NFKC full-width, siết keep8471, ngắt -8/-5 và bảo vệ HS 842x', () => {
  assert.equal(extractPhone('０９１２３４５６７８'), '0912345678');

  assert.equal(extractPhone('84711000 123'), null);
  assert.equal(cheSdt('84711000 123'), '84711000 123');
  assert.equal(cheSdt('84712345 678'), '***');

  assert.equal(extractPhone('84 028 1234 567 - 8 chiếc'), null);
  assert.equal(cheSdt('84 028 1234 567 - 8 chiếc'), '*** - 8 chiếc');
  assert.equal(extractPhone('028 123 4567 -5 chiếc'), null);
  assert.equal(cheSdt('028 123 4567 -5 chiếc'), '*** -5 chiếc');
  assert.equal(extractPhone('028 123 4567-5 chiếc'), null);
  assert.equal(cheSdt('028 123 4567-5 chiếc'), '***-5 chiếc');

  for (const [raw, expectedPhone] of [
    ['028-1234-5678', ['0281', '2345678'].join('')],
    ['0912 - 345 - 678', '0912345678'],
    ['+84 - 28 - 1234 - 5678', ['0281', '2345678'].join('')],
    ['0084-28-1234-5678', ['0281', '2345678'].join('')],
    ['0912–345–678', '0912345678'],
  ]) {
    assert.equal(extractPhone(raw), expectedPhone, `extractPhone mất SĐT thật: ${raw}`);
    assert.equal(cheSdt(raw), '***', `cheSdt sót SĐT thật: ${raw}`);
  }

  for (const hs of ['8421 2100 1234', '8428 1000 1234']) {
    assert.equal(extractPhone(hs), null, `extractPhone nhận nhầm mã HS: ${hs}`);
    assert.equal(cheSdt(hs), hs, `cheSdt che nhầm mã HS: ${hs}`);
  }

  for (const [raw, expectedPhone] of [
    [['8424', ' 1234 5678'].join(''), ['0241', '2345678'].join('')],
    [['8428', ' 12345678'].join(''), ['0281', '2345678'].join('')],
  ]) {
    assert.equal(extractPhone(raw), expectedPhone, `extractPhone mất số cố định: ${raw}`);
    assert.equal(cheSdt(raw), '***', `cheSdt sót số cố định: ${raw}`);
  }
});

test('Spec 040: giữ giới hạn dòng core/redact.js <= 199, core/sdt.js <= 244, core/customers.js <= 275', () => {
  for (const [rel, max] of [
    ['core/redact.js', 199],
    ['core/sdt.js', 244],
    ['core/customers.js', 275],
  ]) {
    const lines = readFileSync(join(ROOT, rel), 'utf8').split('\n').length - 1;
    assert.ok(lines <= max, `${rel} dài ${lines} dòng (phải <= ${max})`);
  }
});
