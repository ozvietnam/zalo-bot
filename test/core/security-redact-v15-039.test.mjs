// Kiểm thử TDD Spec 039 (Vòng 15 — ZALO-R14-04.1 & ZALO-R14-04.3): redact path/query/URL-CCCD và sdt/customers Unicode dash, quantity-break, mã HS 84xx.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { redact, redactSecrets, redactIdentity, findLeak } from '../../core/redact.js';
import { cheSdt } from '../../core/sdt.js';
import { extractPhone } from '../../core/customers.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('Spec 039 (ZALO-R14-04.1): đồng bộ INTERNAL_PATH_RE & PATH với ; và delimiter URL-encode', () => {
  const cases = [
    ['q%3d/Users/oz/secret', 'q%3d***'],
    ['q%3D/Users/oz/secret', 'q%3D***'],
    ['q%3d%2FUsers%2Foz%2Fsecret', 'q%3d***'],
    ['q%3f%2FUsers%2Foz%2Fsecret', 'q%3f***'],
    ['q%253d%252Fhome%252Foz%252F.env', 'q%253d***'],
    ['x;C:\\Users\\a', 'x;***'],
    ['x;/Users/oz/secret', 'x;***'],
    ['x%3dC:\\Users\\a', 'x%3d***'],
  ];
  for (const [raw, expected] of cases) {
    assert.equal(findLeak(raw), 'path', `findLeak phải bắt path: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactSecrets(raw), expected, `redactSecrets sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent: ${out}`);
  }
});

test('Spec 039 (ZALO-R14-04.1): SECRET_QUERY_RE bắt secret sau = và delimiter URL-encode', () => {
  const cases = [
    ['https://evil.com/?q=x-api-key%3dsecret1234567', 'https://evil.com/?q=x-api-key%3d***'],
    ['https://evil.com/?q=x-api-key%3Dsecret1234567&b=1', 'https://evil.com/?q=x-api-key%3D***&b=1'],
    ['https://evil.com/?q=token=abc1234567', 'https://evil.com/?q=token=***'],
  ];
  for (const [raw, expected] of cases) {
    assert.equal(findLeak(raw), 'secret', `findLeak phải bắt secret: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactSecrets(raw), expected, `redactSecrets sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent: ${out}`);
  }
  assert.equal(findLeak('https://evil.com/?q=x-api-key%3d***'), null);
  assert.equal(redact('https://evil.com/?q=x-api-key%3d***'), 'https://evil.com/?q=x-api-key%3d***');
});

test('Spec 039 (ZALO-R14-04.1): URL_CCCD_PATH_RE bắt / _ - trước 0+11 số và bảo toàn ảnh TMĐT', () => {
  const cases = [
    ['https://evil.com/user-079099012345', 'https://evil.com/user-***'],
    ['https://evil.com/user_079099012345_x', 'https://evil.com/user_***_x'],
    ['https://evil.com/079099012345.jpg', 'https://evil.com/***.jpg'],
  ];
  for (const [raw, expected] of cases) {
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

test('Spec 039 (ZALO-R14-04.3): dấu gạch Unicode (–, —, \\u2212) và ngắt số lượng - 5 chiếc', () => {
  for (const dash of ['–', '—', '\u2212']) {
    const mob = `0912${dash}345${dash}678`;
    assert.equal(extractPhone(mob), '0912345678', `extractPhone thất bại với "${mob}"`);
    assert.equal(cheSdt(mob), '***', `cheSdt thất bại với "${mob}"`);
  }
  assert.equal(extractPhone('0912 – 345 – 678'), '0912345678');
  assert.equal(cheSdt('0912 – 345 – 678'), '***');
  assert.equal(extractPhone('0912 - 345 - 678'), '0912345678');
  assert.equal(cheSdt('0912 - 345 - 678'), '***');

  assert.equal(extractPhone('028 123 4567 - 5 chiếc'), null);
  assert.equal(cheSdt('028 123 4567 - 5 chiếc'), '*** - 5 chiếc');
  assert.equal(extractPhone('028 123 4567- 5 chiếc'), null);
  assert.equal(cheSdt('028 123 4567- 5 chiếc'), '***- 5 chiếc');
  assert.equal(extractPhone('028 123 4567 – 5 chiếc'), null);
  assert.equal(cheSdt('028 123 4567 – 5 chiếc'), '*** – 5 chiếc');
  assert.equal(extractPhone('028 123 4567– 5 chiếc'), null);
  assert.equal(cheSdt('028 123 4567– 5 chiếc'), '***– 5 chiếc');

  assert.equal(extractPhone('0912 345 678- 5 chiếc'), '0912345678');
  assert.equal(cheSdt('0912 345 678- 5 chiếc'), '***- 5 chiếc');
});

test('Spec 039 (ZALO-R14-04.3): bảo vệ mã HS 8450/8401/8471 và giữ SĐT quốc tế 84 hợp lệ', () => {
  for (const hs of ['8450 1100 123', '8401 1000 1234', '8471 1000 123']) {
    assert.equal(extractPhone(hs), null, `extractPhone nhận nhầm mã HS: ${hs}`);
    assert.equal(cheSdt(hs), hs, `cheSdt che nhầm mã HS: ${hs}`);
  }

  const realPhones = [
    [['8491', '2345678'].join(''), '0912345678'],
    ['8438 1234 567', ['0381', '234567'].join('')],
    [['8428', '12345678'].join(''), ['0281', '2345678'].join('')],
    ['+84 912 345 678', '0912345678'],
    ['8452 1234 567', ['0521', '234567'].join('')],
    ['8470 1234 567', ['0701', '234567'].join('')],
    ['8488 1234 567', ['0881', '234567'].join('')],
  ];
  for (const [raw, expected] of realPhones) {
    assert.equal(extractPhone(raw), expected, `extractPhone mất SĐT thật: ${raw}`);
    assert.equal(cheSdt(raw), '***', `cheSdt sót SĐT thật: ${raw}`);
  }
});

test('Spec 039: giữ giới hạn dòng core/redact.js <= 199, core/sdt.js <= 244, core/customers.js <= 275', () => {
  for (const [rel, max] of [
    ['core/redact.js', 199],
    ['core/sdt.js', 244],
    ['core/customers.js', 275],
  ]) {
    const lines = readFileSync(join(ROOT, rel), 'utf8').split('\n').length - 1;
    assert.ok(lines <= max, `${rel} dài ${lines} dòng (phải <= ${max})`);
  }
});
