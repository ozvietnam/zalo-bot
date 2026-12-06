// Kiểm thử TDD Spec 046 (Vòng 20 — ZALO-R19-01 & ZALO-R19-04): Bearer/Auth/KV + path Windows, Digest nonce, ngoặc URL Bearer, path hệ thống/tương đối/UNC, stack [as ...], passport/TLD/CCCD/, Bearer "", và tách SĐT 84... 4+2+2/4+4 + khoảng trắng sau +.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { redact, redactSecrets, redactIdentity, findLeak } from '../../core/redact.js';
import { cheSdt, normPhoneDigits } from '../../core/sdt.js';
import { extractPhone } from '../../core/customers.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('Spec 046 (ZALO-R19-01): 14 mẫu bất biến Bearer/Auth/URL_BEARER/KV + đường dẫn \\Users|home|opt và che trọn Digest + ngoặc Bearer', () => {
  const secretPlusPath = [
    ['Bearer abc\\Users\\oz', 'Bearer ***'],
    ['Bearer "abc"\\Users\\oz', 'Bearer ***'],
    ['Bearer "***"\\Users\\oz', 'Bearer ***'],
    ['Authorization: Basic abc\\Users\\oz', 'Authorization: Basic ***'],
    ['Authorization: Token abc\\home\\oz', 'Authorization: Token ***'],
    ['Authorization: ApiKey abc\\opt\\oz', 'Authorization: ApiKey ***'],
    ['Authorization: Digest abc\\Users\\oz', 'Authorization: Digest ***'],
    ['https://evil.com/a?x=Bearer%20secret123\\Users\\oz', 'https://evil.com/a?x=Bearer%20***'],
    ['https://evil.com/a?x=Bearer+secret123\\Users\\oz', 'https://evil.com/a?x=Bearer+***'],
    ['token=ab\\Users\\oz', 'token=***'],
    ['password=ab\\Users\\oz', 'password=***'],
    ['x-api-key: ab\\Users\\oz', 'x-api-key: ***'],
    ['secret: xy\\opt\\oz', 'secret: ***'],
    ['Bearer \'abc\'\\Users\\oz', 'Bearer ***'],
  ];
  for (const [raw, expected] of secretPlusPath) {
    assert.ok(findLeak(raw) !== null, `findLeak phải bắt rò rỉ: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactSecrets(raw), expected, `redactSecrets sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${raw} -> ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent: ${out}`);
  }

  for (const digestRaw of [
    'Authorization: Digest username="a", nonce="12345678", response="abcdef123456", opaque="xyz987654"',
    'Authorization: Digest realm="oz", qop="auth", nonce="12345678", uri="/a", response="abc", opaque="xyz"',
    'Authorization: Digest username="a"\\Users\\oz, nonce="12345678"',
  ]) {
    assert.ok(findLeak(digestRaw) !== null, `findLeak phải bắt Digest: ${digestRaw}`);
    const out = redact(digestRaw);
    assert.equal(out, 'Authorization: Digest ***');
    assert.equal(findLeak(out), null, `sau redact Digest phải sạch: ${out}`);
    assert.equal(redact(out), out);
  }
  assert.equal(findLeak('Authorization: Digest ***'), null);
  assert.equal(redact('Authorization: Digest ***'), 'Authorization: Digest ***');

  assert.equal(redact('(https://evil.com/a?x=Bearer%20secret)'), '(https://evil.com/a?x=Bearer%20***)');
  assert.equal(redact('https://evil.com/a?x=Bearer%20(secret)'), 'https://evil.com/a?x=Bearer%20***');
  assert.equal(redact('https://evil.com/a?x=Bearer%20sec(ret)'), 'https://evil.com/a?x=Bearer%20***');
  assert.equal(findLeak(redact('(https://evil.com/a?x=Bearer%20secret)')), null);
  assert.equal(findLeak(redact('https://evil.com/a?x=Bearer%20(secret)')), null);
});

test('Spec 046 (ZALO-R19-01): lọt đường dẫn URL/tương đối/hệ thống/UNC, stack [as ...], passport/TLD mới, CCCD / và Bearer ""', () => {
  const pathCases = [
    ['https://evil.com/Users/oz', 'https://evil.com/***'],
    ['https://evil.com/home/oz', 'https://evil.com/***'],
    ['./Users/oz/secret', '***'],
    ['../home/oz/secret', '***'],
    ['~/Users/oz/secret', '***'],
    ['/var/log/oz/app.log', '***'],
    ['/etc/passwd', '***'],
    ['/root/.ssh/id_rsa', '***'],
    ['\\\\server\\share\\oz\\secret', '***'],
  ];
  for (const [raw, expected] of pathCases) {
    assert.equal(findLeak(raw), 'path', `findLeak phải bắt path: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho path: ${raw}`);
    assert.equal(redactSecrets(raw), expected);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out);
  }

  for (const stackRaw of [
    'at Object.run [as handle] (core/engine.js:10:5)',
    'at async Object.run [as handle] (core/engine.js:10:5)',
  ]) {
    assert.equal(findLeak(stackRaw), 'stack', `findLeak phải bắt stack: ${stackRaw}`);
    const out = redact(stackRaw);
    assert.equal(out, 'at [STACK]');
    assert.equal(findLeak(out), null);
    assert.equal(redact(out), out);
  }

  const piiCases = [
    ['https://evil.com/a/passport_no=A1234567', 'https://evil.com/a/passport_no=***'],
    ['/a/passport_no=A1234567', '/a/passport_no=***'],
    ['cccd: 079/099/012/345', 'cccd: ***'],
    ['079/099/012/345', '***'],
  ];
  for (const tld of ['ca', 'uk', 'au', 'jp', 'kr', 'sg', 'in', 'tw', 'hk']) {
    piiCases.push([`evil.${tld}/u079099012345`, `evil.${tld}/u***`]);
  }
  for (const [raw, expected] of piiCases) {
    assert.equal(findLeak(raw), 'pii', `findLeak phải bắt pii: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho PII: ${raw}`);
    assert.equal(redactIdentity(raw), expected);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out);
  }

  for (const bearerEmpty of ['Bearer ""abc123456', "Bearer ''abc123456"]) {
    assert.equal(findLeak(bearerEmpty), 'secret', `findLeak phải bắt Bearer "": ${bearerEmpty}`);
    const out = redact(bearerEmpty);
    assert.equal(out, 'Bearer ***');
    assert.equal(findLeak(out), null);
    assert.equal(redact(out), out);
  }

  for (const safe of [
    'https://uythacnhapkhau.com/Users/huong-dan',
    'Hẹn anh at 9:30:00 nhé',
    'Hạn nộp 31/12/2026',
  ]) {
    assert.equal(findLeak(safe), null, `không được bắt nhầm safe: ${safe}`);
    assert.equal(redact(safe), safe, `không được sửa nhầm safe: ${safe}`);
  }
});

test('Spec 046 (ZALO-R19-04): nhận diện & che 14 SĐT VN đầu 84... trộn dấu/khoảng trắng và giữ mã HS Ch.84 8 số', () => {
  const vnPhones = [
    ['8432.10.20-345', '0321020345'],
    ['8484.12.34-567', '0841234567'],
    ['8403.21.02-0345', '0321020345'],
    ['8428.38.90-1234', '02838901234'],
    ['8432.10.20 345', '0321020345'],
    ['+ 8481.80.00 123', '0818000123'],
    ['8424.1000.1234', '02410001234'],
    ['8428.3990.1234', '02839901234'],
    ['8479.8900.123', '0798900123'],
    ['8470.1000.123', '0701000123'],
    ['8479.89.00-123', '0798900123'],
    ['8424.10.00-1234', '02410001234'],
    ['8428.38.90 1234', '02838901234'],
    ['+ 84 912 345 678', '0912345678'],
  ];
  for (const [raw, expected] of vnPhones) {
    assert.equal(extractPhone(raw), expected, `extractPhone mất SĐT: ${raw}`);
    assert.equal(cheSdt(raw), '***', `cheSdt sót SĐT hoặc chừa dấu +: ${raw}`);
    assert.equal(normPhoneDigits(raw), expected, `normPhoneDigits sai: ${raw}`);
  }

  assert.equal(cheSdt('SĐT: + 84 912 345 678'), 'SĐT: ***');
  assert.equal(cheSdt('10 + 84912345678'), '10 + ***');

  for (const hs of ['8413.70.90', '8471.30.20', '8481.80.99', '8481.80.00 123', '8470 1000 123', '8479 8900 123']) {
    assert.equal(extractPhone(hs), null, `extractPhone nhận nhầm mã HS: ${hs}`);
    assert.equal(cheSdt(hs), hs, `cheSdt che nhầm mã HS: ${hs}`);
  }
});

test('Spec 046: ReDoS không quá chậm trên 25KB+ đối kháng (ngân sách theo thông lượng) và giới hạn dòng tệp lõi', () => {
  const evil = [
    `Authorization: Digest ${'nonce="abc", '.repeat(2000)}opaque="xyz"`,
    `https://evil.com/Users/oz/${'a/'.repeat(13000)}secret`,
    `at Object.run [as ${'handle '.repeat(3700)}] (core/engine.js:10:5)`,
    '8432.10.20-345 '.repeat(1700),
  ];
  for (const s of evil) assert.ok(s.length >= 25000);
  // Ngân sách thời gian KHÔNG dùng ms tuyệt đối: runner CI chậm hơn máy dev ~2 lần
  // nên ngưỡng 150ms làm CI đỏ chập chờn (đo 06/12: máy dev 60-140ms, runner CI 157-212ms).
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
