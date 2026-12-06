// Kiểm thử TDD Spec 041 (Vòng 17 — ZALO-R16-01 & ZALO-R16-04): URL_SPLIT_RE, URL_BEARER_RE, PII_QUERY_RE, URL_CCCD_PATH_RE, scrubUrlPath, mã HS Ch.84 vs SĐT VN, và 0084 15 số / (0).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { redact, redactSecrets, redactIdentity, findLeak } from '../../core/redact.js';
import { cheSdt, normPhoneDigits, DEFAULT_COMPANY_PHONES } from '../../core/sdt.js';
import { extractPhone } from '../../core/customers.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('Spec 041 (ZALO-R16-01): thống nhất URL_SPLIT_RE với URL_RE cho host:port và %2f không kèm http(s)://', () => {
  const cases = [
    ['evil.com:8080/u079099012345', 'evil.com:8080/u***'],
    ['evil.com:8080/?q=x079099012345', 'evil.com:8080/?q=x***'],
    ['evil.vn:3000/user079099012345', 'evil.vn:3000/user***'],
    ['evil.com%2f/u079099012345', 'evil.com%2f/u***'],
    ['evil.com:8080/a?q=x079099012345', 'evil.com:8080/a?q=x***'],
    ['evil.com:8080/a#u079099012345', 'evil.com:8080/a#u***'],
    ['evil.com:8080/a?x=1&b=u079099012345', 'evil.com:8080/a?x=1&b=u***'],
  ];
  for (const [raw, expected] of cases) {
    assert.equal(findLeak(raw), 'pii', `findLeak phải bắt pii: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactIdentity(raw), expected, `redactIdentity sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent: ${out}`);
  }
});

test('Spec 041 (ZALO-R16-01): URL_BEARER_RE (%2f), PII/SECRET_QUERY_RE (%3a) và URL_CCCD_PATH_RE (+ / tiền tố dài)', () => {
  const bearerCases = [
    ['https://evil.com/%2FBearer+secret123456', 'https://evil.com/%2FBearer+***'],
    ['https://evil.com/%2fBearer%20secret123456', 'https://evil.com/%2fBearer%20***'],
    ['https://evil.com/?q=token%3asecret123456', 'https://evil.com/?q=token%3a***'],
  ];
  for (const [raw, expected] of bearerCases) {
    assert.equal(findLeak(raw), 'secret', `findLeak phải bắt secret: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactSecrets(raw), expected, `redactSecrets sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent: ${out}`);
  }

  const piiCases = [
    ['https://evil.com/?q=stk%3a1234567890', 'https://evil.com/?q=stk%3a***'],
    ['https://evil.com/?q=stk%3a1234567890&b=1', 'https://evil.com/?q=stk%3a***&b=1'],
    ['https://evil.com/user-079099012345+1', 'https://evil.com/user-***+1'],
    ['https://evil.com/khach079099012345', 'https://evil.com/khach***'],
    ['evil.com%2f079099012345', 'evil.com%2f***'],
  ];
  for (const [raw, expected] of piiCases) {
    assert.equal(findLeak(raw), 'pii', `findLeak phải bắt pii: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactIdentity(raw), expected, `redactIdentity sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent: ${out}`);
  }

  for (const safe of [
    'https://detail.1688.com/offer/079090001234',
    'https://img.alicdn.com/imgextra/i1/079090001234/O1CN01.jpg',
    'https://uythacnhapkhau.com/huong-dan-nhap-khau-2026',
    'https://evil.com/%2FBearer+***',
    'https://evil.com/?q=stk%3a***',
    'https://evil.com/a/012345678901abcd',
  ]) {
    assert.equal(findLeak(safe), null, `không được bắt nhầm: ${safe}`);
    assert.equal(redact(safe), safe, `không được sửa nhầm: ${safe}`);
  }
});

test('Spec 041 (ZALO-R16-04): bảo vệ mã HS Ch.84 (842x/8470/8479/8481) và giữ nguyên SĐT VN thật', () => {
  const hsCodes = [
    '8421 3990 1234',
    '8421 2319 1234',
    '8424 8990 1234',
    '8428 3990 1234',
    '8470 1000 123',
    '8479 8900 123',
    '8481.80.00 123',
    '8413 7090 123',
    '8450 1100 123',
    '8401 1000 1234',
    '8471 1000 123',
    '8421 2100 1234',
    '8428 1000 1234',
    '8421.23.00 1234',
  ];
  for (const hs of hsCodes) {
    assert.equal(extractPhone(hs), null, `extractPhone nhận nhầm mã HS: ${hs}`);
    assert.equal(cheSdt(hs), hs, `cheSdt che nhầm mã HS: ${hs}`);
  }

  // Guardrail bắt buộc từ Spec 041 & test cũ
  assert.equal(cheSdt('84712345 678'), '***');
  assert.equal(extractPhone('8424 1234 5678'), '02412345678');
  assert.equal(cheSdt('8424 1234 5678'), '***');
  assert.equal(extractPhone('8428 1234 5678'), '02812345678');
  assert.equal(cheSdt('8428 1234 5678'), '***');
  assert.equal(extractPhone('8491 2345 678'), '0912345678');
  assert.equal(cheSdt('8491 2345 678'), '***');
  assert.equal(extractPhone('8438 1234 567'), '0381234567');
  assert.equal(cheSdt('8438 1234 567'), '***');
  assert.equal(extractPhone('8452 1234 567'), '0521234567');
  assert.equal(cheSdt('8452 1234 567'), '***');
  assert.equal(extractPhone('8470 1234 567'), '0701234567');
  assert.equal(cheSdt('8470 1234 567'), '***');
  assert.equal(extractPhone('8488 1234 567'), '0881234567');
  assert.equal(cheSdt('8488 1234 567'), '***');
  assert.equal(extractPhone('8409 1234 5678'), '0912345678');
  assert.equal(cheSdt('8409 1234 5678'), '***');
});

test('Spec 041 (ZALO-R16-04): cheSdt & extractPhone đồng bộ 0084 (0) và 0084 028 15 chữ số', () => {
  const cases = [
    ['0084 (0) 28 1234 5678', '02812345678'],
    ['0084 028 1234 5678', '02812345678'],
    ['+84 (0) 28 1234 5678', '02812345678'],
    ['84 (0) 28 1234 5678', '02812345678'],
    ['0084 (0) 912 345 678', '0912345678'],
    ['0084 0912 345 678', '0912345678'],
  ];
  for (const [raw, expected] of cases) {
    assert.equal(extractPhone(raw), expected, `extractPhone sai cho: ${raw}`);
    assert.equal(cheSdt(raw), '***', `cheSdt sót tiền tố cho: ${raw}`);
    assert.equal(normPhoneDigits(raw), expected, `normPhoneDigits sai cho: ${raw}`);
  }
  assert.equal(cheSdt('0084 028 1234 5678 - 5 chiếc'), '*** - 5 chiếc');
  assert.equal(cheSdt('Hotline 0084 0972 433 318', { allowPhones: DEFAULT_COMPANY_PHONES }), 'Hotline 0084 0972 433 318');
});

test('Spec 041: giữ giới hạn dòng core/redact.js <= 199, core/sdt.js <= 244, core/customers.js <= 275', () => {
  for (const [rel, max] of [
    ['core/redact.js', 199],
    ['core/sdt.js', 244],
    ['core/customers.js', 275],
  ]) {
    const lines = readFileSync(join(ROOT, rel), 'utf8').split('\n').length - 1;
    assert.ok(lines <= max, `${rel} dài ${lines} dòng (phải <= ${max})`);
  }
});
