// Kiểm thử TDD Spec 036 (Vòng 13 — ZALO-R12-04): đồng bộ redact/findLeak (Cookie, SECRET_KV, URL path/Bearer), cheSdt không nuốt "- 5", và /health version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { redact, redactSecrets, redactIdentity, findLeak } from '../../core/redact.js';
import { cheSdt, DEFAULT_COMPANY_PHONES } from '../../core/sdt.js';
import { extractPhone } from '../../core/customers.js';
import { createWebchatDemoApp } from '../../services/webchat-demo/server.js';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('Spec 036 (redact): COOKIE_HEADER_RE che hết Cookie có ngoặc kép bên trong và JSON cookie', () => {
  const cases = [
    ['Cookie: a="secret12345"', 'Cookie: ***'],
    ['Cookie: a="secret12345"; b="xyz"', 'Cookie: ***'],
    ['{"cookie": "session=abc12345"}', '{"cookie": "***"}'],
    ['{"Cookie": "a=\\"secret12345\\""}', '{"Cookie": "***"}'],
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
    '{"cookie": "***"}',
    '{"Cookie": "***", "other": "a=1"}',
    'Cookie: không có gì',
  ]) {
    assert.equal(findLeak(safe), null, `không được báo leak nhầm: ${safe}`);
    assert.equal(redact(safe), safe, `không được sửa nhầm: ${safe}`);
  }
});

test('Spec 036 (redact): SECRET_KV_RE mở rộng khoá và bắt partial-mask ở giữa/đầu (abc***def, ***123456)', () => {
  const cases = [
    ['x-api-key = abc***def', 'x-api-key = ***'],
    ['token=***123456', 'token=***'],
    ['token = mysecret1234', 'token = ***'],
    ['id_token: tok1234567', 'id_token: ***'],
    ['id-token = abc***xyz', 'id-token = ***'],
    ['secret=mytopsecret99', 'secret=***'],
    ['password: pass123456', 'password: ***'],
    ['passwd = ***pass12', 'passwd = ***'],
    ['pwd=abc***123', 'pwd=***'],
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
    'x-api-key = ***',
    'token=***',
    'password: "***"',
    'const token = tuyChon.token ?? "";',
    'token: không có',
  ]) {
    assert.equal(findLeak(safe), null, `không được báo leak nhầm: ${safe}`);
    assert.equal(redact(safe), safe, `không được sửa nhầm: ${safe}`);
  }
});

test('Spec 036 (redact): đồng bộ URL chứa /Users/, /home/, /opt/, C:\\ và domain=Bearer+...', () => {
  const pathCases = [
    ['https://evil.com/redirect=/Users/oz/secret', 'https://evil.com/redirect=***'],
    ['https://evil.com/@/Users/oz/secret', 'https://evil.com/@***'],
    ['https://evil.com/redirect=/home/oz/.env?a=1', 'https://evil.com/redirect=***?a=1'],
    ['https://evil.com/redirect=/opt/app/secret', 'https://evil.com/redirect=***'],
    ['https://evil.com/C:\\Users\\a\\b.txt', 'https://evil.com/***'],
  ];

  for (const [raw, expected] of pathCases) {
    assert.equal(findLeak(raw), 'path', `findLeak phải bắt path: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactSecrets(raw), expected, `redactSecrets sai cho: ${raw}`);
    assert.equal(redactIdentity(raw), expected, `redactIdentity sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent trên: ${out}`);
  }

  const bearerCases = [
    ['example.com=Bearer+mytoken123', 'example.com=Bearer+***'],
    ['https://example.com/?Bearer+secretToken123', 'https://example.com/?Bearer+***'],
  ];

  for (const [raw, expected] of bearerCases) {
    assert.equal(findLeak(raw), 'secret', `findLeak phải bắt URL Bearer: ${raw}`);
    const out = redact(raw);
    assert.equal(out, expected, `redact sai cho: ${raw}`);
    assert.equal(redactSecrets(raw), expected, `redactSecrets sai cho: ${raw}`);
    assert.equal(findLeak(out), null, `sau redact phải sạch: ${out}`);
    assert.equal(redact(out), out, `redact phải idempotent trên: ${out}`);
  }

  for (const safe of [
    'https://uythacnhapkhau.com/Users/huong-dan',
    'https://detail.1688.com/offer/079090001234',
    'https://img.alicdn.com/imgextra/i1/079090001234/O1CN01.jpg',
  ]) {
    assert.equal(findLeak(safe), null, `không được bắt nhầm: ${safe}`);
    assert.equal(redact(safe), safe, `không được sửa nhầm: ${safe}`);
  }
});

test('Spec 036 (sdt): không nuốt "- 5" sau SĐT 10 số, vẫn giữ bất biến che ⊇ extractPhone và allowPhones', () => {
  const mob = ['0912', '345', '678'].join(' ');
  const mob84 = ['+84', '912', '345', '678'].join(' ');
  const hot = ['0972', '433', '318'].join(' ');
  const land = ['024', '3825', '1234'].join(' ');
  const land84 = ['+84', '24', '3825', '1234'].join(' ');

  assert.equal(cheSdt(`${mob} - 5 chiếc`), '*** - 5 chiếc');
  assert.equal(cheSdt(`${mob84} - 5 chiếc`), '*** - 5 chiếc');
  assert.equal(cheSdt(`Hotline ${hot} - 5 chiếc`), 'Hotline *** - 5 chiếc');
  assert.equal(
    cheSdt(`Hotline ${hot} - 5 chiếc`, { allowPhones: DEFAULT_COMPANY_PHONES }),
    `Hotline ${hot} - 5 chiếc`,
  );
  assert.equal(cheSdt(land), '***');
  assert.equal(cheSdt(land84), '***');

  assert.equal(extractPhone(`${mob} - 5 chiếc`), '0912345678');
  assert.equal(cheSdt(`${mob} - 5 chiếc`).includes('0912'), false);
  assert.equal(extractPhone(land), '02438251234');
  assert.equal(cheSdt(land).replace(/\D/g, ''), '');
});

test('Spec 036 (webchat-demo /health): trả version khi có APP_VERSION hoặc SOURCE_COMMIT, không lộ env khác', async (t) => {
  const silent = { info() {}, warn() {}, error() {}, log() {} };
  const fakeMcp = { async listTools() { return []; }, async callTool() { return { ok: true }; } };

  const startHealth = async (env) => {
    const app = await createWebchatDemoApp({ dataDir: ':memory:', debounceMs: 10, geminiKey: '', mcp: fakeMcp, env, log: silent });
    await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
    t.after(() => app.close());
    const res = await fetch(`http://127.0.0.1:${app.server.address().port}/health`);
    return { status: res.status, body: await res.json() };
  };

  const withoutVer = await startHealth({});
  assert.equal(withoutVer.status, 200);
  assert.equal(withoutVer.body.ok, true);
  assert.equal(withoutVer.body.service, 'oz-webchat-demo');
  assert.equal('version' in withoutVer.body, false);

  const withAppVer = await startHealth({ APP_VERSION: 'v0.36.0', OZ_MCP_TOKEN: 'secret-tok' });
  assert.equal(withAppVer.status, 200);
  assert.equal(withAppVer.body.version, 'v0.36.0');
  assert.equal(withAppVer.body.liveMcp, false);
  assert.equal(JSON.stringify(withAppVer.body).includes('secret-tok'), false);

  const withCommit = await startHealth({ SOURCE_COMMIT: 'abc1234' });
  assert.equal(withCommit.status, 200);
  assert.equal(withCommit.body.version, 'abc1234');
});

test('Spec 036: giữ giới hạn dòng core/redact.js <= 199 và core/sdt.js <= 244', () => {
  for (const [rel, max] of [
    ['core/redact.js', 199],
    ['core/sdt.js', 244],
  ]) {
    const lines = readFileSync(join(ROOT, rel), 'utf8').split('\n').length - 1;
    assert.ok(lines <= max, `${rel} dài ${lines} dòng (phải <= ${max})`);
  }
});
