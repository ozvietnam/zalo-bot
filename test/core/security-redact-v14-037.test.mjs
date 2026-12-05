// Kiểm thử TDD Spec 037 (Vòng 14 — ZALO-R13-04 & ZALO-R13-05): redact path/URL-encode/partial-mask/Bearer-URL, cheSdt 028/0084/840/HS 4+4, và APP_VERSION khoảng trắng.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { redact, redactSecrets, redactIdentity, findLeak } from '../../core/redact.js';
import { cheSdt } from '../../core/sdt.js';
import { extractPhone } from '../../core/customers.js';
import { createWebchatDemoApp } from '../../services/webchat-demo/server.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('Spec 037 (redact): bất biến findLeak(redact(s)) === null với file:///C:\\Users\\a và x/C:\\Users\\a', () => {
  const cases = [
    ['file:///C:\\Users\\a', 'file:///***'],
    ['x/C:\\Users\\a', 'x/***'],
    ['x/C:\\Users\\oz\\secret.txt', 'x/***'],
  ];
  for (const [raw, expected] of cases) {
    assert.equal(findLeak(raw), 'path', `findLeak phải bắt path: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactSecrets(raw), expected, `redactSecrets sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent trên: ${out}`);
  }
});

test('Spec 037 (redact): hỗ trợ đường dẫn nội bộ URL-encode (%2F, %2f, %252F) ở query/path/chuỗi thường', () => {
  const cases = [
    ['https://evil.com/?q=%2FUsers%2Foz%2Fsecret', 'https://evil.com/?q=***'],
    ['https://evil.com/?q=%2fhome%2foz%2f.env&b=1', 'https://evil.com/?q=***&b=1'],
    ['https://evil.com/?q=%252Fopt%252Fapp%252Fsecret', 'https://evil.com/?q=***'],
    ['https://evil.com/?%2FUsers%2Foz%2Fsecret', 'https://evil.com/?***'],
    ['https://evil.com/?a=1&%2FUsers%2Foz%2Fsecret', 'https://evil.com/?a=1&***'],
    ['https://evil.com/%2FUsers%2Foz%2Fsecret', 'https://evil.com/***'],
    ['https://evil.com/redirect=%2FUsers%2Foz%2Fsecret?a=1', 'https://evil.com/redirect=***?a=1'],
    ['https://evil.com/@%2fUsers%2foz%2fsecret', 'https://evil.com/@***'],
    ['https://evil.com/(%2Fhome%2Foz%2Fsecret)', 'https://evil.com/(***)'],
    ['https://evil.com/:%2Fopt%2Fapp%2Fsecret', 'https://evil.com/:***'],
    ['%2FUsers%2Foz%2Fsecret', '***'],
  ];
  for (const [raw, expected] of cases) {
    assert.equal(findLeak(raw), 'path', `findLeak phải bắt path URL-encode: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactSecrets(raw), expected, `redactSecrets sai cho: ${raw}`);
    if (raw.startsWith('http')) assert.equal(redactIdentity(raw), expected, `redactIdentity sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent trên: ${out}`);
  }

  for (const safe of [
    'https://uythacnhapkhau.com/Users/huong-dan',
    'https://uythacnhapkhau.com/huong-dan?q=ok',
  ]) {
    assert.equal(findLeak(safe), null, `không được bắt nhầm: ${safe}`);
    assert.equal(redact(safe), safe, `không được sửa nhầm: ${safe}`);
  }
});

test('Spec 037 (redact): hỗ trợ partial-mask đuôi (token=abc***) và giữ sạch token=***', () => {
  const cases = [
    ['token=abc***', 'token=***'],
    ['x-api-key = ab**', 'x-api-key = ***'],
    ['api_key: "tok***"', 'api_key: "***"'],
    ['https://evil.com/?token=abc***', 'https://evil.com/?token=***'],
    ['https://evil.com/?a=1&token=abc***&b=2', 'https://evil.com/?a=1&token=***&b=2'],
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
    'token=***',
    'token="***"',
    'https://evil.com/?token=***',
    'https://evil.com/?token=***&b=2',
  ]) {
    assert.equal(findLeak(safe), null, `không được báo leak nhầm: ${safe}`);
    assert.equal(redact(safe), safe, `không được sửa nhầm: ${safe}`);
  }
});

test('Spec 037 (redact): bắt bí mật dạng URL ngay sau Bearer hoặc header secret', () => {
  const cases = [
    ['Authorization: Bearer https://evil.com/my-secret-token', 'Authorization: Bearer ***'],
    ['x-api-key: https://mysecret.com/key123456', 'x-api-key: ***'],
    ['Authorization: Token https://evil.com/secret_tok', 'Authorization: Token ***'],
  ];
  for (const [raw, expected] of cases) {
    assert.equal(findLeak(raw), 'secret', `findLeak phải bắt URL secret: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactSecrets(raw), expected, `redactSecrets sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent trên: ${out}`);
  }
});

test('Spec 037 (sdt): giữ "- 5 chiếc" cho 028/0084/840, giữ SDT_TRON, giữ mã HS 8413 7090 123', () => {
  assert.equal(cheSdt('028 123 4567 - 5 chiếc'), '*** - 5 chiếc');
  assert.equal(cheSdt('0084 912 345 678 - 5 chiếc'), '*** - 5 chiếc');
  assert.equal(cheSdt('840 912 345 678 - 5 chiếc'), '*** - 5 chiếc');
  assert.equal(cheSdt('0912 - 345 - 678'), '***');

  assert.equal(cheSdt('0084 24 3825 1234'), '***');
  assert.equal(extractPhone('0084 24 3825 1234'), '02438251234');
  assert.equal(cheSdt('840 24 3825 1234'), '***');
  assert.equal(extractPhone('840 24 3825 1234'), '02438251234');

  assert.equal(cheSdt('8413 7090 123'), '8413 7090 123');
  assert.equal(extractPhone('8413 7090 123'), null);
  assert.equal(extractPhone('8491 2345 678'), '0912345678');
  assert.equal(cheSdt('8491 2345 678'), '***');
  assert.equal(cheSdt('8424 1234 5678'), '***');
  assert.equal(extractPhone('8424 1234 5678'), '02412345678');
  assert.equal(cheSdt('8409 1234 5678'), '***');
  assert.equal(extractPhone('8409 1234 5678'), '0912345678');
});

test('Spec 037 (webchat-demo /health): APP_VERSION toàn khoảng trắng không nuốt mất SOURCE_COMMIT', async (t) => {
  const silent = { info() {}, warn() {}, error() {}, log() {} };
  const fakeMcp = { async listTools() { return []; }, async callTool() { return { ok: true }; } };
  const startHealth = async (env) => {
    const app = await createWebchatDemoApp({ dataDir: ':memory:', debounceMs: 10, geminiKey: '', mcp: fakeMcp, env, log: silent });
    await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
    t.after(() => app.close());
    const res = await fetch(`http://127.0.0.1:${app.server.address().port}/health`);
    return res.json();
  };

  const blankAppVer = await startHealth({ APP_VERSION: '   ', SOURCE_COMMIT: 'deadbeef' });
  assert.equal(blankAppVer.version, 'deadbeef');

  const trimmedAppVer = await startHealth({ APP_VERSION: '  v0.37.0  ', SOURCE_COMMIT: 'deadbeef' });
  assert.equal(trimmedAppVer.version, 'v0.37.0');

  const bothBlank = await startHealth({ APP_VERSION: '   ', SOURCE_COMMIT: '   ' });
  assert.equal('version' in bothBlank, false);
});

test('Spec 037: giữ giới hạn dòng core/redact.js <= 199 và core/sdt.js <= 244', () => {
  for (const [rel, max] of [
    ['core/redact.js', 199],
    ['core/sdt.js', 244],
  ]) {
    const lines = readFileSync(join(ROOT, rel), 'utf8').split('\n').length - 1;
    assert.ok(lines <= max, `${rel} dài ${lines} dòng (phải <= ${max})`);
  }
});
