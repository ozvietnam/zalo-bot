// Kiểm thử TDD Spec 034 (Vòng 11 — ZALO-R10-04): SECRET_KV_RE (*, #, ?), URL_BEARER_RE (Bearer+/Bearer%20) và cheSdt ext ⊇ extractPhone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { redact, redactSecrets, findLeak } from '../../core/redact.js';
import { cheSdt, DEFAULT_COMPANY_PHONES } from '../../core/sdt.js';
import { extractPhone } from '../../core/customers.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('Spec 034 (redact): SECRET_KV_RE bắt *, #, ? trong giá trị và giữ miễn trừ biểu thức JS / ***', () => {
  const cases = [
    ['x-api-key = ***abc12345', 'x-api-key = ***'],
    ['x-api-key = "***abc12345"', 'x-api-key = "***"'],
    ['{"x-api-key": "***abc12345"}', '{"x-api-key": "***"}'],
    ['{"x-api-key": "\\"***abc12345\\""}', '{"x-api-key": "\\"***\\""}'],
    ['api_key = abc#12345678', 'api_key = ***'],
    ['api_key = abc?12345678', 'api_key = ***'],
    ['x-api-key = #abc12345', 'x-api-key = ***'],
    ['x-api-key = ?abc12345', 'x-api-key = ***'],
    ['x-api-key = ***abcdefghij', 'x-api-key = ***'],
  ];

  for (const [raw, expected] of cases) {
    assert.equal(findLeak(raw), 'secret', `findLeak phải bắt secret: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactSecrets(raw), expected, `redactSecrets sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent trên: ${out}`);
  }

  for (const safe of [
    'const apiKey = tuyChon.apiKey ?? "";',
    'x-api-key = ***',
    'x-api-key = "***"',
    '{"x-api-key": "***"}',
    '{"x-api-key": "\\"***\\""}',
  ]) {
    assert.equal(findLeak(safe), null, `không được báo leak nhầm: ${safe}`);
    assert.equal(redact(safe), safe, `không được sửa nhầm: ${safe}`);
  }
});

test('Spec 034 (redact): URL_BEARER_RE che & phát hiện Bearer+ / Bearer%20 trong query/fragment URL', () => {
  const cases = [
    ['https://evil.com?q=Bearer+mytoken123', 'https://evil.com?q=Bearer+***'],
    ['https://evil.com?q=Bearer%20mytoken123', 'https://evil.com?q=Bearer%20***'],
    ['https://evil.com?a=1&q=Bearer+mytoken123&b=2', 'https://evil.com?a=1&q=Bearer+***&b=2'],
    ['https://evil.com#q=Bearer%20mytoken123', 'https://evil.com#q=Bearer%20***'],
    ['https://evil.com?q%3dBearer+mytoken123', 'https://evil.com?q%3dBearer+***'],
    ['https://evil.com?q=Bearer+***abc123', 'https://evil.com?q=Bearer+***'],
    ['https://evil.com?q=Bearer%20***abc123&b=2', 'https://evil.com?q=Bearer%20***&b=2'],
    ['https://evil.com?q=Bearer%2Bmytoken123', 'https://evil.com?q=Bearer%2B***'],
  ];

  for (const [raw, expected] of cases) {
    assert.equal(findLeak(raw), 'secret', `findLeak phải bắt URL Bearer: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactSecrets(raw), expected, `redactSecrets sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent trên: ${out}`);
  }

  for (const clean of [
    'https://evil.com?q=Bearer+***',
    'https://evil.com?q=Bearer%20***',
    'https://evil.com?q=Bearer+***&b=2',
    'https://evil.com?q=Bearer%20[REDACTED]',
    'https://evil.com?q=Bearer+',
  ]) {
    assert.equal(findLeak(clean), null, `không được báo leak nhầm: ${clean}`);
    assert.equal(redact(clean), clean, `không được sửa nhầm: ${clean}`);
  }
});

test('Spec 034 (sdt & customers): cheSdt che SĐT xen từ khoá ext và giữ bất biến cheSdt ⊇ extractPhone', () => {
  const pMob = ['0912', '345', '678'].join('');
  const extCases = [
    [`${['0912', 'ext 1', '345', '678'].join(' ')}`, '***'],
    [`${['0912', '(ext 1)', '345', '678'].join(' ')}`, '***'],
    [`${['0912', 'nhánh 2', '345', '678'].join(' ')}`, '***'],
    [`${['0912', '#12', '345', '678'].join(' ')}`, '***'],
    [`Khách gọi ${['+84', '912', 'ext 1', '345', '678'].join(' ')} nhé`, 'Khách gọi *** nhé'],
  ];

  for (const [raw, expected] of extCases) {
    assert.equal(extractPhone(raw), pMob, `extractPhone sai cho: ${raw}`);
    const masked = cheSdt(raw);
    assert.equal(masked, expected, `cheSdt sai cho: ${raw}`);
    assert.equal(masked.replace(/\D/g, ''), '', `bất biến che ⊇ extractPhone bị phá: ${raw} -> ${masked}`);
  }

  assert.equal(cheSdt('0972 433 318 (1)'), '*** (1)');
  assert.equal(cheSdt('Hotline 0972 433 318 ext 12', { allowPhones: DEFAULT_COMPANY_PHONES }), 'Hotline 0972 433 318 ext 12');
  assert.equal(cheSdt('Hotline 0972 433 318 ext 12'), 'Hotline *** ext 12');

  const hsExt = '8413.70.90 ext 1 234';
  assert.equal(extractPhone(hsExt), null);
  assert.equal(cheSdt(hsExt), hsExt);
});

test('Spec 034: giữ đúng giới hạn dòng hiện hành của core/redact.js và core/sdt.js', () => {
  for (const [rel, limit] of [
    ['core/redact.js', 200],
    ['core/sdt.js', 245],
    ['core/customers.js', 300],
  ]) {
    const lines = readFileSync(join(ROOT, rel), 'utf8').split('\n').length - 1;
    assert.ok(lines < limit, `${rel} dài ${lines} dòng (phải < ${limit})`);
  }
});
