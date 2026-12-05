// Kiểm thử TDD Spec 028 (ZALO-R8-02): Bearer *** không báo leak, header/KV secrets, URL PII query, PASSPORT_KW_RE, JSON \\n, STK chữ 1-4, normPhoneDigits & extractPhone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { redact, redactSecrets, redactIdentity, findLeak } from '../../core/redact.js';
import { cheSoTaiKhoan, chuaThongTinNhayCam } from '../../core/sanitizer.js';
import { normPhoneDigits, cheSdt } from '../../core/sdt.js';
import { extractPhone } from '../../core/customers.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('ZALO-R8-02 (redact): Bearer *** sạch leak; che & phát hiện x-api-key và auth header/KV', () => {
  const bearerRedacted = redact('authorization: bearer mytoken123');
  assert.equal(bearerRedacted, 'authorization: Bearer ***');
  assert.equal(findLeak(bearerRedacted), null);

  for (const clean of [
    'Bearer ***',
    'authorization: Bearer ***',
    '"Bearer ***"',
    'Bearer ***, ok',
    '(Bearer ***)',
    '[Bearer ***]',
    'Bearer ***; next',
    '{"auth":"Bearer ***"}',
  ]) {
    assert.equal(findLeak(clean), null, `Bearer *** không được báo leak: ${clean}`);
  }

  assert.equal(findLeak('Bearer abc123def'), 'secret');
  assert.equal(redact('Bearer abc123def'), 'Bearer ***');

  const kvCases = [
    ['x-api-key: secretkey1234567890', 'x-api-key: ***', 'secretkey1234567890'],
    ['x-goog-api-key: AIzaFakeKey1234567890', 'x-goog-api-key: ***', 'AIzaFakeKey1234567890'],
    ['x-auth-token: xauthsecret12345', 'x-auth-token: ***', 'xauthsecret12345'],
    ['api-key: apikeyval123456', 'api-key: ***', 'apikeyval123456'],
    ['api_key=apikeyval123456', 'api_key=***', 'apikeyval123456'],
    ['apikey: apikeyval123456', 'apikey: ***', 'apikeyval123456'],
    ['client_secret: csec12345678', 'client_secret: ***', 'csec12345678'],
    ['access_token: atok12345678', 'access_token: ***', 'atok12345678'],
    ['refresh_token=rtok12345678', 'refresh_token=***', 'rtok12345678'],
    ['private_key: pkey12345678', 'private_key: ***', 'pkey12345678'],
    ['Authorization: Basic dXNlcjpwYXNz', 'Authorization: Basic ***', 'dXNlcjpwYXNz'],
    ['Authorization: Token toksecret12345', 'Authorization: Token ***', 'toksecret12345'],
    ['{"x-api-key": "secretkey1234567890"}', '{"x-api-key": "***"}', 'secretkey1234567890'],
  ];

  for (const [raw, expected, secretVal] of kvCases) {
    assert.equal(findLeak(raw), 'secret', `findLeak phải bắt: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(out.includes(secretVal), false);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redactSecrets(raw), expected);
  }

  for (const safe of [
    'x-api-key: ***',
    '{"api_key":"***"}',
    'Authorization: Basic ***',
    'Authorization: Token ***',
    'Em gửi anh token trong tin nhắn nhé',
    'x-api-key: 123',
    'api_key: [EMAIL]',
    'api_key: [REDACTED]',
  ]) {
    assert.equal(findLeak(safe), null, `không được báo leak nhầm: ${safe}`);
  }
});

test('ZALO-R8-02 (redact): URL PII query/fragment params, PASSPORT_KW_RE & JSON escaped newlines', () => {
  const combo = 'https://a.vn/x?passport=B1234567&secret=xyz987';
  assert.equal(redact(combo), 'https://a.vn/x?passport=***&secret=***');
  assert.equal(findLeak(redact(combo)), null);

  for (const [param, val] of [
    ['passport', 'B1234567'],
    ['passport_no', 'B1234567'],
    ['passportNo', 'B1234567'],
    ['ho_chieu', 'B1234567'],
    ['cccd', ['079', '091', '001234'].join('')],
    ['cmnd', ['024', '123', '456'].join('')],
    ['mst', ['370', '123', '4567'].join('')],
    ['stk', ['012', '345', '6789'].join('')],
    ['account_no', ['190', '355', '667', '788'].join('')],
  ]) {
    for (const url of [
      `https://a.vn/x?${param}=${val}`,
      `https://a.vn/x#${param}=${val}`,
      `https://a.vn/x;${param}=${val}`,
      `https://a.vn/x?a=1&${param}%3d${val}`,
    ]) {
      assert.equal(findLeak(url), 'pii', `findLeak phải bắt URL PII: ${url}`);
      const r1 = redact(url);
      assert.equal(r1.includes(val), false, `redact còn sót "${val}": ${r1}`);
      assert.equal(findLeak(r1), null, `sau redact phải sạch: ${r1}`);
      const r2 = redactIdentity(url);
      assert.equal(r2.includes(val), false, `redactIdentity còn sót "${val}": ${r2}`);
      assert.equal(findLeak(r2), null, `sau redactIdentity phải sạch: ${r2}`);
    }
  }

  for (const [raw, expected] of [
    ['passportNo: B1234567', 'passportNo: ***'],
    ['passport_no: B1234567', 'passport_no: ***'],
    ['passportNumber: B1234567', 'passportNumber: ***'],
    ['passportId: B1234567', 'passportId: ***'],
    ['Passport: No. B1234567', 'Passport: No. ***'],
    ['Passport = No. B1234567', 'Passport = No. ***'],
    ['Passport # No. B1234567', 'Passport # No. ***'],
  ]) {
    assert.equal(findLeak(raw), 'pii', `findLeak phải bắt: ${raw}`);
    assert.equal(redact(raw), expected, `redact sai: ${raw}`);
    assert.equal(findLeak(redact(raw)), null);
  }

  const cccd = ['079', '091', '001234'].join('');
  const stk = ['012', '345', '6789'].join('');
  const mst = ['370', '123', '4567'].join('');
  const jsonEsc1 = JSON.stringify({ msg: `Khách gửi\ncccd: ${cccd}\nstk: ${stk}` });
  assert.equal(findLeak(jsonEsc1), 'pii');
  const outEsc1 = redact(jsonEsc1);
  assert.equal(outEsc1.includes(cccd), false);
  assert.equal(outEsc1.includes(stk), false);
  assert.match(outEsc1, /\\ncccd: \*\*\*\\nstk: \*\*\*/);
  assert.equal(findLeak(outEsc1), null);

  const jsonEsc2 = JSON.stringify({ msg: `Khách gửi\npassportNo: B1234567\rmst: ${mst}\tcccd: ${cccd}` });
  assert.equal(findLeak(jsonEsc2), 'pii');
  const outEsc2 = redact(jsonEsc2);
  assert.equal(outEsc2.includes('B1234567'), false);
  assert.equal(outEsc2.includes(mst), false);
  assert.equal(outEsc2.includes(cccd), false);
  assert.equal(findLeak(outEsc2), null);
});

test('ZALO-R8-02 (sanitizer): STK chữ cái 1-4 ký tự, JSON \\nstk, giữ nguyên tên NH & mã chuẩn', () => {
  const stk8 = ['1234', '5678'].join('');
  const stk10 = ['012', '345', '6789'].join('');

  for (const [raw, token] of [
    [`STK TPBank ABC${stk8}`, `ABC${stk8}`],
    [`TPBank ABCD${stk8}`, `ABCD${stk8}`],
    [`STK TPBank ABC ${stk8}`, `ABC ${stk8}`],
    [JSON.stringify({ msg: `Khách\nstk: ${stk10}` }), stk10],
  ]) {
    assert.equal(chuaThongTinNhayCam(raw), true);
    assert.equal(findLeak(raw), 'pii');
    const masked = cheSoTaiKhoan(raw);
    assert.equal(masked.includes(token), false, `còn sót "${token}": ${masked}`);
    assert.equal(findLeak(redact(raw)), null);
  }

  // Giữ tên ngân hàng 3-4 chữ cái không bị nuốt vào STK
  assert.equal(cheSoTaiKhoan(`Ngân hàng ACB ${stk8}`), 'Ngân hàng ACB ***');
  assert.equal(cheSoTaiKhoan(`tài khoản ngân hàng ACB 1903${stk8}99`), 'tài khoản ngân hàng ACB ***');

  for (const safe of [
    'TPBank UN3480',
    'STK UN123456',
    'TPBank ISO 123456',
    'TPBank QCVN 123456',
    'STK TT 123456',
    'TPBank TT123456',
    'TPBank TCVN 123456',
    'TPBank TCVN123456',
  ]) {
    assert.equal(cheSoTaiKhoan(safe), safe, `không được che nhầm: ${safe}`);
    assert.equal(findLeak(safe), null, `không được báo leak: ${safe}`);
  }
});

test('ZALO-R8-02 (sdt & customers): normPhoneDigits giữa câu, extractPhone đa dạng & chặn HS code', () => {
  const pMob = ['0912', '345', '678'].join('');
  const pLand = ['024', '3999', '8888'].join('');

  assert.equal(normPhoneDigits('0912 345 678 nhánh 2, gặp Lan'), pMob);
  assert.equal(normPhoneDigits('0911 222 333 (ext 102), gặp Minh'), ['0911', '222', '333'].join(''));
  assert.equal(
    extractPhone('Hotline 0911 222 333 (ext 102), khách 0987 654 321', new Set([['0911', '222', '333'].join('')])),
    ['0987', '654', '321'].join(''),
  );

  const phoneCases = [
    ['Khách 0084 912 345 678', pMob],
    ['Khách +84 24 3999 8888', pLand],
    ['024 3999 8888', pLand],
    ['+84 0912 345 678', pMob],
    ['+84 024 3999 8888', pLand],
    ['0084 24 3999 8888', pLand],
  ];
  for (const [text, expected] of phoneCases) {
    assert.equal(extractPhone(text), expected, `extractPhone("${text}") sai`);
    const masked = cheSdt(text);
    assert.equal(masked.replace(/\D/g, ''), '', `bất biến che ⊇ lõi nhận bị phá ở "${text}" -> "${masked}"`);
  }

  const hsSafe = [
    ['84', '137090'].join(''),
    '8413.70.90',
    ['84', '13709090'].join(''),
    '8413.70.90.90',
    '8413.70.9090',
    '8421.23.00 1234',
    '8403.10.00 1234',
    '0201.10.00.00',
  ];
  for (const hs of hsSafe) {
    assert.equal(extractPhone(`mã HS ${hs}`), null, `nhận nhầm mã HS là SĐT: ${hs}`);
  }
  assert.equal(cheSdt('8421.23.00 1234'), '8421.23.00 1234');
});

test('ZALO-R8-02: không ReDoS (< 150ms trên 25KB+) và đạt giới hạn số dòng chặt của từng tệp', () => {
  const adversarial = [
    `Passport: no ${' '.repeat(9000)}no ${' '.repeat(9000)}no ${' '.repeat(9000)}abc`,
    `x-api-key: ${'*** '.repeat(6500)}ok`,
    `TPBank ${'ABCD '.repeat(5500)}khong co so`,
    `{\\n  "stk": "${'a'.repeat(26000)}"}`,
  ];
  for (const big of adversarial) {
    assert.ok(big.length > 25_000, 'Mẫu đo ReDoS phải > 25KB');
    const t0 = performance.now();
    assert.equal(findLeak(big), null);
    assert.equal(redact(big), big);
    const elapsed = performance.now() - t0;
    assert.ok(elapsed < 150, `Phải chạy < 150ms (thực tế ${elapsed.toFixed(1)}ms)`);
  }

  const limits = [
    ['core/redact.js', 200],
    ['core/sanitizer.js', 270],
    ['core/sdt.js', 245],
    ['core/customers.js', 275],
  ];
  for (const [rel, maxLines] of limits) {
    const lines = readFileSync(join(ROOT, rel), 'utf8').split('\n').length - 1;
    assert.ok(lines < maxLines, `${rel} dài ${lines} dòng (phải < ${maxLines})`);
  }
});
