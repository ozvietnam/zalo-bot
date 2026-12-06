// Kiểm thử TDD Spec 044 (Vòng 19 — ZALO-R18-01 & ZALO-R18-04): Bearer/Auth/URL_BEARER, \/Users|home, %3d/%253d, STACK, SECRET_KV ngoặc thoát/hậu tố, 7 URL_RE, 4 URL_CCCD_PATH, passport xuyên URL, tách HS Ch.84 vs SĐT VN 4+2+2/4+4 và ( +84 ).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { redact, redactSecrets, redactIdentity, findLeak } from '../../core/redact.js';
import { cheSdt, normPhoneDigits } from '../../core/sdt.js';
import { extractPhone } from '../../core/customers.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('Spec 044 (ZALO-R18-01): Bearer, Authorization (Basic/Token/ApiKey/Digest) và URL_BEARER_RE (%2c)', () => {
  const cases = [
    ['Bearer "abc"[1]', 'Bearer ***[1]'],
    ['Bearer "abc"\\ndef', 'Bearer ***\\ndef'],
    ['Bearer "abc\\\\"def', 'Bearer ***'],
    ['Authorization: Basic "abc"[1]', 'Authorization: Basic ***[1]'],
    ["Authorization: Token 'abc'[1]", 'Authorization: Token ***[1]'],
    ['Bearer https://evil.com/?a=1[2]', 'Bearer ***[2]'],
    ['Bearer "***"def', 'Bearer ***'],
    ['Authorization: ApiKey abcdef1234567890', 'Authorization: ApiKey ***'],
    ['https://evil.com/a%2cBearer%20secret123', 'https://evil.com/a%2cBearer%20***'],
  ];
  for (const [raw, expected] of cases) {
    assert.equal(findLeak(raw), 'secret', `findLeak phải bắt secret: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.notEqual(out, raw, `redact phải đổi chuỗi: ${raw}`);
    assert.equal(redactSecrets(raw), expected, `redactSecrets sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${raw} -> ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent: ${out}`);
  }

  for (const safe of [
    'Bearer ***',
    'Bearer ***[1]',
    'Bearer "***"',
    'Authorization: Basic ***[1]',
    'Authorization: ApiKey ***',
    'https://evil.com/a%2cBearer%20***',
  ]) {
    assert.equal(findLeak(safe), null, `không được bắt nhầm safe: ${safe}`);
    assert.equal(redact(safe), safe, `không được sửa safe: ${safe}`);
  }
});

test('Spec 044 (ZALO-R18-01): đường dẫn nội bộ \\/Users|home, %3d/%253d trước PII_QUERY_RE và STACK tương đối', () => {
  const pathCases = [
    ['x\\/Users/oz/secret', 'x\\***'],
    ['https://evil.com/a\\/Users/oz', 'https://evil.com/a\\***'],
    ['https://evil.com/a?q=\\/home/oz', 'https://evil.com/a?q=\\***'],
  ];
  for (const [raw, expected] of pathCases) {
    assert.equal(findLeak(raw), 'path', `findLeak phải bắt path: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactSecrets(raw), expected, `redactSecrets sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${raw} -> ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent: ${out}`);
  }

  const piiHeadCases = [
    ['https://evil.com/a%253dpassport_no%253dA1234567', 'https://evil.com/a%253dpassport_no%253d***'],
    ['https://evil.com/a%3dpassport_no=A1234567', 'https://evil.com/a%3dpassport_no=***'],
    ['https://evil.com/a%3dtk=123456', 'https://evil.com/a%3dtk=***'],
    ['https://evil.com/a%253dtk%253d123456', 'https://evil.com/a%253dtk%253d***'],
  ];
  for (const [raw, expected] of piiHeadCases) {
    assert.equal(findLeak(raw), 'pii', `findLeak phải bắt pii: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactIdentity(raw), expected, `redactIdentity sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${raw} -> ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent: ${out}`);
  }

  for (const stackRaw of ['at run (core/engine.js:10:5)', 'at server.js:42:10']) {
    assert.equal(findLeak(stackRaw), 'stack', `findLeak phải bắt stack: ${stackRaw}`);
    const out = redact(stackRaw);
    assert.equal(out, 'at [STACK]', `redact sai cho stack: ${stackRaw}`);
    assert.equal(redactSecrets(stackRaw), 'at [STACK]');
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out);
  }
  assert.equal(findLeak('Hẹn anh at 9:30:00 nhé'), null);
  assert.equal(redact('Hẹn anh at 9:30:00 nhé'), 'Hẹn anh at 9:30:00 nhé');
});

test('Spec 044 (ZALO-R18-01): SECRET_KV_RE ngoặc thoát/hậu tố, 7 URL_RE, 4 URL_CCCD_PATH_RE và passport xuyên URL', () => {
  const kvCases = [
    ['password="abc\\"123456"', 'password="***"'],
    ['token="abc"def123456', 'token="***'],
    ['api_key="abc\\"12345678"', 'api_key="***"'],
    ['x-api-key: "abc"def123456', 'x-api-key: "***'],
  ];
  for (const [raw, expected] of kvCases) {
    assert.equal(findLeak(raw), 'secret', `findLeak phải bắt secret KV: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho KV: ${raw}`);
    assert.equal(redactSecrets(raw), expected);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${raw} -> ${out}`);
    assert.equal(redact(out), out);
  }
  assert.equal(redact('{"x-api-key": "\\"abc12345\\""}'), '{"x-api-key": "\\"***\\""}');
  assert.equal(findLeak('{"password":"abc", "x":123456}'), null);

  const urlCases = [
    ['evil.fr/u079099012345', 'evil.fr/u***'],
    ['evil.ru/a/user.079099012345', 'evil.ru/a/user.***'],
    ['evil.eu/a/user.079099012345', 'evil.eu/a/user.***'],
    ['myhost.local:8080/u079099012345', 'myhost.local:8080/u***'],
    ['[::ffff:127.0.0.1]:8080/u079099012345', '[::ffff:127.0.0.1]:8080/u***'],
    ['[fe80::1%25eth0]:8080/u079099012345', '[fe80::1%25eth0]:8080/u***'],
    ['127.0.0.1%3a8080/u079099012345', '127.0.0.1%3a8080/u***'],
    ['https://evil.com/a%3d079099012345', 'https://evil.com/a%3d***'],
    ['https://evil.com/a%253d079099012345', 'https://evil.com/a%253d***'],
    ['https://evil.com/a%3a079099012345', 'https://evil.com/a%3a***'],
    ['https://evil.com/user12079099012345', 'https://evil.com/user12***'],
    ['passport: A123 https://a.com 4567', 'passport: *** https://a.com ***'],
  ];
  for (const [raw, expected] of urlCases) {
    assert.equal(findLeak(raw), 'pii', `findLeak phải bắt pii: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactIdentity(raw), expected);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${raw} -> ${out}`);
    assert.equal(redact(out), out);
  }
});

test('Spec 044 (ZALO-R18-04): tách SĐT VN 4+2+2/4+4 và ( +84 ) khỏi mã HS Ch.84', () => {
  const vnPhones = [
    ['8432.10.20.345', '0321020345'],
    ['8484.12.34.567', '0841234567'],
    ['8479.89.00.123', '0798900123'],
    ['8403 21 02 0345', '0321020345'],
    ['8403.21.02.0345', '0321020345'],
    ['8402 41 23 45678', '02412345678'],
    ['8402.41.23.45678', '02412345678'],
    ['8432 1000 345', '0321000345'],
    ['8486 8990 123', '0868990123'],
    ['8481 8000 123', '0818000123'],
    ['8428 3890 1234', '02838901234'],
    ['8424 3890 1234', '02438901234'],
    ['8428 3900 1234', '02839001234'],
    ['8429 2345 6789', '02923456789'],
    ['8425 1234 5678', '02512345678'],
    ['( +84 ) 81.80.00.123', '0818000123'],
    ['( + 84 ) 81.80.00.123', '0818000123'],
  ];
  for (const [raw, expected] of vnPhones) {
    assert.equal(extractPhone(raw), expected, `extractPhone mất SĐT: ${raw}`);
    assert.equal(cheSdt(raw), '***', `cheSdt sót SĐT: ${raw}`);
    assert.equal(normPhoneDigits(raw), expected, `normPhoneDigits sai: ${raw}`);
  }

  const hsCodes = [
    '8481.80.00 123',
    '8403.10.00 1234',
    '8421.23.00 1234',
    '8470 1000 123',
    '8479 8900 123',
    '8413 7090 123',
    '8450 1100 123',
    '8471 1000 123',
    '8421 3990 1234',
    '8421 2319 1234',
    '8421 2100 1234',
    '8424 8990 1234',
    '8428 3990 1234',
    '8428 1000 1234',
  ];
  for (const hs of hsCodes) {
    assert.equal(extractPhone(hs), null, `extractPhone nhận nhầm mã HS: ${hs}`);
    assert.equal(cheSdt(hs), hs, `cheSdt che nhầm mã HS: ${hs}`);
  }

  assert.equal(cheSdt('( +84 ) 81.80.00.123', { allowPhones: ['0818000123'] }), '( +84 ) 81.80.00.123');
  assert.equal(cheSdt('10 + 84912345678'), '10 + ***');
});

test('Spec 044: ReDoS không quá chậm trên 25KB+ đối kháng (ngân sách theo thông lượng) và giới hạn dòng tệp lõi', () => {
  const evil = [
    `password="${'a\\"'.repeat(13000)}b"`,
    `Bearer "${'a\\\\'.repeat(13000)}b"`,
    `passport: A123 ${'https://a.com '.repeat(1800)}4567`,
    '8403.21.02.0345 '.repeat(1700),
  ];
  for (const s of evil) assert.ok(s.length >= 25000);
  // Ngân sách thời gian KHÔNG dùng ms tuyệt đối: runner CI chậm hơn máy dev ~2 lần
  // nên ngưỡng 150ms làm CI đỏ chập chờn (đo 06/12: máy dev 96-118ms, runner CI 157-212ms).
  // Đo thông lượng (ký tự/giây) + trần cứng: vẫn bắt được ReDoS tệ (treo máy) và chậm bất thường.
  const tongKyTu = evil.reduce((n, s) => n + s.length, 0);
  const t0 = performance.now();
  for (const s of evil) {
    findLeak(redact(s));
    cheSdt(s);
    extractPhone(s);
  }
  const dt = performance.now() - t0;
  assert.ok(dt < 3000, `ReDoS quá chậm: ${dt.toFixed(1)}ms`);
  assert.ok(
    dt < (tongKyTu / 250000) * 1000,
    `ReDoS quá chậm: ${dt.toFixed(1)}ms cho ${tongKyTu} ký tự (cần < 250k ký tự/s)`
  );

  for (const [rel, max] of [
    ['core/redact.js', 199],
    ['core/sdt.js', 244],
    ['core/customers.js', 275],
  ]) {
    const lines = readFileSync(join(ROOT, rel), 'utf8').split('\n').length - 1;
    assert.ok(lines <= max, `${rel} dài ${lines} dòng (phải <= ${max})`);
  }
});
