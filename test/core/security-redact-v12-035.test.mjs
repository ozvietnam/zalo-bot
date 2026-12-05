// Kiểm thử TDD Spec 035 (Vòng 12 — ZALO-R11-04): Cookie header, partial-mask SECRET_KV_RE, URL Bearer trên path và cheSdt allowPhones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { redact, redactSecrets, findLeak } from '../../core/redact.js';
import { cheSdt, DEFAULT_COMPANY_PHONES } from '../../core/sdt.js';
import { extractPhone } from '../../core/customers.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('Spec 035 (redact): COOKIE_HEADER_RE và session/connect.sid trong SECRET_KV_RE', () => {
  const cases = [
    ['Cookie: session=abc12345678', 'Cookie: ***'],
    ['Set-Cookie: connect.sid=s%3Aabc12345678; Path=/; HttpOnly', 'Set-Cookie: ***'],
    ['{"Cookie": "session=abc12345678"}', '{"Cookie": "***"}'],
    ['session_id = abc1234567', 'session_id = ***'],
    ['sessionToken: tok1234567', 'sessionToken: ***'],
    ['connect.sid = s123456789', 'connect.sid = ***'],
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
    'Cookie: ***',
    'Set-Cookie: ***',
    '{"Cookie": "***"}',
    'Cookie: không có gì',
  ]) {
    assert.equal(findLeak(safe), null, `không được báo leak nhầm: ${safe}`);
    assert.equal(redact(safe), safe, `không được sửa nhầm: ${safe}`);
  }
});

test('Spec 035 (redact): SECRET_KV_RE bắt partial-mask ***abcdef và giữ miễn trừ *** / JS', () => {
  const cases = [
    ['x-api-key = ***abcdef', 'x-api-key = ***'],
    ['x-api-key = **ab', 'x-api-key = ***'],
    ['{"x-api-key": "\\"***abcdef\\""}', '{"x-api-key": "\\"***\\""}'],
    ['api_key = ***xyz_#', 'api_key = ***'],
  ];

  for (const [raw, expected] of cases) {
    assert.equal(findLeak(raw), 'secret', `findLeak phải bắt partial-mask: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactSecrets(raw), expected, `redactSecrets sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent trên: ${out}`);
  }

  for (const safe of [
    'x-api-key = ***',
    'x-api-key = "***"',
    'const apiKey = tuyChon.apiKey ?? "";',
  ]) {
    assert.equal(findLeak(safe), null, `không được báo leak nhầm: ${safe}`);
    assert.equal(redact(safe), safe, `không được sửa nhầm: ${safe}`);
  }
});

test('Spec 035 (redact): URL_BEARER_RE che & phát hiện Bearer+ / Bearer%20 cả trên path URL', () => {
  const cases = [
    ['https://evil.com/Bearer+mytoken123', 'https://evil.com/Bearer+***'],
    ['https://evil.com/Bearer%20mytoken123', 'https://evil.com/Bearer%20***'],
    ['https://evil.com/Bearer+mytoken123?a=1', 'https://evil.com/Bearer+***?a=1'],
    ['https://evil.com/path/Bearer+***abc123', 'https://evil.com/path/Bearer+***'],
  ];

  for (const [raw, expected] of cases) {
    assert.equal(findLeak(raw), 'secret', `findLeak phải bắt URL Bearer trên path: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactSecrets(raw), expected, `redactSecrets sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent trên: ${out}`);
  }

  for (const clean of [
    'https://evil.com/Bearer+***',
    'https://evil.com/Bearer+***?a=1',
    'https://evil.com/Bearer%20***',
  ]) {
    assert.equal(findLeak(clean), null, `không được báo leak nhầm: ${clean}`);
    assert.equal(redact(clean), clean, `không được sửa nhầm: ${clean}`);
  }
});

test('Spec 035 (sdt): allowPhones dừng ngay khi khớp hotline công ty, giữ nguyên "- 5 chiếc" và bất biến cheSdt ⊇ extractPhone', () => {
  assert.equal(
    cheSdt('Hotline 0972 433 318 - 5 chiếc', { allowPhones: DEFAULT_COMPANY_PHONES }),
    'Hotline 0972 433 318 - 5 chiếc',
  );
  assert.equal(
    cheSdt('Hotline +84 972 433 318 - 5 chiếc', { allowPhones: DEFAULT_COMPANY_PHONES }),
    'Hotline +84 972 433 318 - 5 chiếc',
  );
  assert.equal(
    cheSdt('Hotline 0084 972 433 318 - 5 chiếc', { allowPhones: DEFAULT_COMPANY_PHONES }),
    'Hotline 0084 972 433 318 - 5 chiếc',
  );
  assert.equal(
    cheSdt('Hotline 0972 433 318 0912 345 678', { allowPhones: DEFAULT_COMPANY_PHONES }),
    'Hotline 0972 433 318 ***',
  );

  const raw = 'Hotline 0972 433 318 - 5 chiếc';
  assert.equal(extractPhone(raw), '0972433318');
  const masked = cheSdt(raw);
  assert.equal(masked, 'Hotline *** - 5 chiếc');
  assert.equal(masked.replace(/\D/g, ''), '5');
});

test('Spec 035: giữ giới hạn dòng core/redact.js <= 199 và core/sdt.js <= 244', () => {
  for (const [rel, max] of [
    ['core/redact.js', 199],
    ['core/sdt.js', 244],
  ]) {
    const lines = readFileSync(join(ROOT, rel), 'utf8').split('\n').length - 1;
    assert.ok(lines <= max, `${rel} dài ${lines} dòng (phải <= ${max})`);
  }
});
