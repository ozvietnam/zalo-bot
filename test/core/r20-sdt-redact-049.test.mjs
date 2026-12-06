// Kiểm thử TDD Spec 049 (ZALO-R20-04): \u0000 & ký tự vô hình trong SĐT (cheSdt ⊇ extractPhone) và đóng biến thể biên redact (path dính ký tự, Bearer\n/\\n, Bearer [...], Authorization CustomScheme, URL_TLDS mở rộng).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cheSdt, normPhoneDigits } from '../../core/sdt.js';
import { extractPhone } from '../../core/customers.js';
import { redact, redactSecrets, redactIdentity, findLeak } from '../../core/redact.js';

const ROOT = resolve(import.meta.dirname, '..', '..');
const chiSo = (s) => String(s ?? '').replace(/\D/g, '');

test('Spec 049 (ZALO-R20-04): cheSdt & extractPhone xuyên qua \\u0000, \\u001F và ký tự vô hình, giữ mã HS 8413.70.90', () => {
  const phones = [
    ['0912\u0000345\u0000678', '0912345678'],
    ['84\u0000912\u0000345\u0000678', '0912345678'],
    ['+\u000084\u200B912\u001F345\uFEFF678', '0912345678'],
    ['0912\u00AD345\u2060678', '0912345678'],
    ['+84\u0000(0)\u200C912\u200D345\u202E678', '0912345678'],
  ];
  for (const [raw, expected] of phones) {
    assert.equal(cheSdt(raw), '***', `cheSdt sót: ${JSON.stringify(raw)}`);
    assert.equal(extractPhone(raw), expected, `extractPhone sai: ${JSON.stringify(raw)}`);
    assert.equal(normPhoneDigits(raw), expected, `normPhoneDigits sai: ${JSON.stringify(raw)}`);
  }

  assert.equal(cheSdt('0912\u0000345\u0000678', { allowPhones: ['0912345678'] }), '0912\u0000345\u0000678');

  for (const hs of ['8413\u000070\u000090', '8413.70.90', '8413.\u200B70.\u200B90 123', '8413\u000070\u000090 123']) {
    assert.equal(extractPhone(hs), null, `extractPhone nhận nhầm mã HS: ${JSON.stringify(hs)}`);
    assert.equal(cheSdt(hs), hs, `cheSdt che nhầm mã HS: ${JSON.stringify(hs)}`);
  }

  // Bất biến cheSdt ⊇ extractPhone trên ma trận ký tự điều khiển / vô hình
  const invChars = ['\u0000', '\u0007', '\u001F', '\u007F', '\u00AD', '\u034F', '\u061C', '\u180E', '\u200B', '\u200F', '\u202E', '\u2060', '\uFE0F', '\uFEFF'];
  const bases = [
    ['0912', '345', '678'],
    ['84', '912', '345', '678'],
    ['+84', '912', '345', '678'],
    ['0084', '912', '345', '678'],
    ['024', '1234', '5678'],
  ];
  let checked = 0;
  for (const parts of bases) {
    for (const ch of invChars) {
      const sample = parts.join(ch);
      const extracted = extractPhone(sample);
      if (extracted !== null) {
        checked += 1;
        assert.equal(chiSo(cheSdt(sample)), '', `vi phạm cheSdt ⊇ extractPhone với ${JSON.stringify(sample)}`);
      }
    }
  }
  assert.ok(checked >= 50, `quá ít biến thể được kiểm chứng: ${checked}`);
});

test('Spec 049 (ZALO-R20-04): redact đóng biến thể biên path dính ký tự, Bearer\\n/\\n/[...], CustomScheme và URL_TLDS', () => {
  const pathCases = [
    ['x/Users/oz', 'x***'],
    ['x/home/oz/secret', 'x***'],
    ['a/opt/oz/config', 'a***'],
    ['1/var/log/app.log', '1***'],
    ['p/etc/passwd', 'p***'],
    ['r/root/.ssh/id_rsa', 'r***'],
    ['https://evil.com/?q=x/Users/oz', 'https://evil.com/?q=x***'],
    ['https://uythacnhapkhau.com/Users/oz', 'https://uythacnhapkhau.com/***'],
  ];
  for (const [raw, expected] of pathCases) {
    assert.equal(findLeak(raw), 'path', `findLeak phải bắt path: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho path: ${raw}`);
    assert.equal(redactSecrets(raw), expected);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${raw} -> ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent: ${out}`);
  }

  const secretCases = [
    ['Bearer\nsecret123456', 'Bearer ***'],
    ['Bearer\\nsecret123456', 'Bearer ***'],
    ['Bearer\\r\\nsecret123456', 'Bearer ***'],
    ['Bearer\\tsecret123456', 'Bearer ***'],
    ['Bearer [abc123456]', 'Bearer ***'],
    ['Bearer [abc\\Users\\oz]', 'Bearer ***'],
    ['Authorization: CustomScheme abcdef123456', 'Authorization: CustomScheme ***'],
    ['Authorization: X-Custom_v1.2 [abc123456]', 'Authorization: X-Custom_v1.2 ***'],
    ['Authorization: CustomScheme\\nsecret123456', 'Authorization: CustomScheme\\n***'],
  ];
  for (const [raw, expected] of secretCases) {
    assert.ok(findLeak(raw) !== null, `findLeak phải bắt secret: ${JSON.stringify(raw)}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${JSON.stringify(raw)}`);
    assert.equal(redactSecrets(raw), expected);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${JSON.stringify(raw)} -> ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent: ${out}`);
  }

  for (const tld of ['us', 'tv', 'sh', 'gg', 'ly', 'to', 'pro', 'tech', 'cloud', 'store', 'link', 'click', 'live', 'icu', 'pw', 'ws', 'asia', 'mobi', 'name', 'tel', 'int']) {
    const raw = `evil.${tld}/u079099012345`;
    assert.equal(findLeak(raw), 'pii', `findLeak phải bắt TLD .${tld}: ${raw}`);
    const out = redact(raw);
    assert.equal(out, `evil.${tld}/u***`);
    assert.equal(redactIdentity(raw), `evil.${tld}/u***`);
    assert.equal(findLeak(out), null);
    assert.equal(redact(out), out);
  }

  for (const safe of [
    'https://uythacnhapkhau.com/Users/huong-dan',
    'https://uythacnhapkhau.com/tai-lieu/8413.70.90',
    '550e8400-e29b-41d4-a716-446655440000',
    'Mã HS 8413.70.90 thuế NK 0%',
    'Bearer ***',
    'Bearer ***[1]',
    'Bearer [EMAIL]',
    'Bearer [STACK]',
    'Bearer [***]',
    'Authorization: CustomScheme ***',
  ]) {
    assert.equal(findLeak(safe), null, `không được bắt nhầm safe: ${safe}`);
    assert.equal(redact(safe), safe, `không được sửa safe: ${safe}`);
  }
});

test('Spec 049: hiệu năng < 150ms trên chuỗi đối kháng 25KB+ và đạt trần số dòng', () => {
  const evil = [
    `Bearer\\n[${'a'.repeat(26000)}]`,
    `Authorization: CustomScheme ${'x'.repeat(26000)}`,
    `${'x/Users/oz '.repeat(2400)}`,
    `${'0912\u0000345\u0000678 '.repeat(2100)}`,
  ];
  for (const s of evil) assert.ok(s.length >= 25000);
  const t0 = performance.now();
  for (const s of evil) {
    const out = redact(s);
    assert.equal(findLeak(out), null);
    cheSdt(s);
    extractPhone(s);
  }
  const dt = performance.now() - t0;
  assert.ok(dt < 150, `Hiệu năng quá chậm: ${dt.toFixed(1)}ms`);

  for (const [rel, max] of [
    ['core/sdt.js', 259],
    ['core/customers.js', 274],
    ['core/redact.js', 219],
  ]) {
    const lines = readFileSync(join(ROOT, rel), 'utf8').split('\n').length;
    assert.ok(lines <= max, `${rel} dài ${lines} dòng (phải <= ${max})`);
  }
});
