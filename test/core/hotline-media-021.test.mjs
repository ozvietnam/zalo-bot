// Kiểm thử TDD Spec 021 (ZALO-R5-04 & ZALO-R5-06): nối HOTLINE tới VietQR, SĐT có (1) & +84 (0), khóa origin/port/scheme localMediaDir & isSafeMediaCand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { normPhoneDigits } from '../../core/sdt.js';
import { extractPhone } from '../../core/customers.js';
import { resolveSafeMediaBaseOrigin } from '../../core/webchat-security.js';
import { createWebchatDemoApp } from '../../services/webchat-demo/server.js';
import { createVision } from '../../packs/hs/vision.js';

const ROOT = resolve(import.meta.dirname, '..', '..');
const silent = { info() {}, warn() {}, error() {}, log() {} };
const HEX24 = '0123456789abcdef01234567';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

test('ZALO-R5-04: nối HOTLINE cấu hình vào createCskhPack (VietQR) & xử lý đúng (1) / +84 (0)', async (t) => {
  assert.equal(normPhoneDigits('0911 222 333 (1)'), '0911222333');
  assert.equal(normPhoneDigits('+84 (0) 911 222 333'), '0911222333');
  assert.equal(extractPhone('Hotline 0911 222 333 (1), khách 0987654321', new Set(['0911 222 333 (1)'])), '0987654321');
  assert.equal(extractPhone('Khách +84 (0) 911 222 333'), '0911222333');

  const app = await createWebchatDemoApp({
    dbPath: ':memory:',
    debounceMs: 10,
    requireVisitorToken: false,
    geminiKey: '',
    agentEnabled: false,
    env: { HOTLINE: '0911 888 999', WEBCHAT_REQUIRE_TOKEN: '0', WEBCHAT_DEBOUNCE_MS: '10' },
    mcp: { async listTools() { return []; }, async callTool() { return { ok: true }; } },
    log: silent,
  });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  t.after(() => app.close());

  const base = `http://127.0.0.1:${app.server.address().port}`;
  await fetch(`${base}/api/webchat/messages`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorId: 'vis_r504', text: 'Đăng ký khóa học nhập khẩu 1-1' }),
  });

  let botText = '';
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 25));
    const h = await (await fetch(`${base}/api/webchat/messages?visitorId=vis_r504`)).json();
    const last = (h.messages || []).filter((m) => m.speaker === 'bot').at(-1);
    if (last?.text) { botText = last.text; break; }
  }
  assert.match(botText, /0911 888 999/);
  assert.equal(botText.includes('0972 433 318'), false);
});

test('ZALO-R5-06: resolveSafeMediaBaseOrigin cắt subpath, matchLocalMedia siết port/scheme & widget chặn traversal', async (t) => {
  assert.equal(resolveSafeMediaBaseOrigin({ headers: { host: 'x.com' } }, 'https://letan-web.uythacnhapkhau.com/chat'), 'https://letan-web.uythacnhapkhau.com');

  const dir = mkdtempSync(join(tmpdir(), 'oz-r506-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, `${HEX24}.png`), PNG);

  const vision = createVision({
    apiKey: 'test-key',
    localMediaDir: dir,
    localPort: 3000,
    publicBaseUrl: 'https://custom-bot.example.vn:8443/chat',
    lookupFn: async () => [{ address: '127.0.0.1', family: 4 }],
    fetchImpl: async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"tenHang":"Cảm biến"}' }] } }] }), { status: 200 }),
  });

  // Đúng scheme + port -> ĐỌC đĩa thành công
  assert.equal((await vision.readSpecs(`https://custom-bot.example.vn:8443/api/webchat/media/${HEX24}.png`)).tenHang, 'Cảm biến');
  assert.equal((await vision.readSpecs(`http://localhost:3000/api/webchat/media/${HEX24}.png`)).tenHang, 'Cảm biến');

  // Sai port / sai scheme -> CẤM đọc đĩa, chặn SSRF
  for (const bad of [
    `http://localhost:9999/api/webchat/media/${HEX24}.png`,
    `https://127.0.0.1:3000/api/webchat/media/${HEX24}.png`,
    `http://custom-bot.example.vn:8443/api/webchat/media/${HEX24}.png`,
    `https://custom-bot.example.vn:9999/api/webchat/media/${HEX24}.png`,
    `http://uythacnhapkhau.com/api/webchat/media/${HEX24}.png`,
  ]) {
    await assert.rejects(() => vision.readSpecs(bad), /địa chỉ ảnh không hợp lệ/, `Phải chặn ${bad}`);
  }

  // Widget isSafeMediaCand không cho path traversal
  const widgetSrc = readFileSync(join(ROOT, 'public/webchat/widget.js'), 'utf8');
  assert.ok(widgetSrc.split('\n').length - 1 < 300, 'widget.js phải < 300 dòng');
  const mFn = /const isSafeMediaCand\s*=\s*(\([\s\S]*?\n\s*\});/.exec(widgetSrc);
  assert.ok(mFn, 'Phải tìm thấy isSafeMediaCand trong widget.js');
  const fn = new Function('endpoint', `const isOzHost = (h) => h === 'uythacnhapkhau.com' || h.endsWith('.uythacnhapkhau.com'); return ${mFn[1]};`)('https://letan-web.uythacnhapkhau.com');
  assert.equal(fn('/api/webchat/media/../../etc/passwd'), false);
  assert.equal(fn('https://letan-web.uythacnhapkhau.com/api/webchat/media/../../etc/passwd'), false);
  assert.equal(fn(`/api/webchat/media/${HEX24}.png`), true);
  assert.equal(fn(`https://letan-web.uythacnhapkhau.com/api/webchat/media/${HEX24}.png`), true);
});
