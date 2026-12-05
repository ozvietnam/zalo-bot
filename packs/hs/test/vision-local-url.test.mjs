// Kiểm thử ZALO-R4-01: packs/hs/vision.js đọc ảnh cục bộ cả khi saveInlinePhoto trả URL đầy đủ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createVision } from '../vision.js';
import { createWebchatDemoApp } from '../../../services/webchat-demo/server.js';
import { createOmnichannelApp } from '../../../services/omnichannel/server.js';

const TINY_PNG_BUF = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const TINY_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG_BUF.toString('base64')}`;
const HEX24 = '0123456789abcdef01234567';
const silent = { info() {}, warn() {}, error() {}, log() {} };

test('ZALO-R4-01: createVision đọc localMediaDir cho path tương đối & các host nội bộ/publicBaseUrl/uythacnhapkhau.com', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'oz-vis-r401-'));
  const outsideDir = mkdtempSync(join(tmpdir(), 'oz-vis-out-'));
  t.after(() => {
    rmSync(dir, { recursive: true, force: true });
    rmSync(outsideDir, { recursive: true, force: true });
  });

  writeFileSync(join(dir, `${HEX24}.png`), TINY_PNG_BUF);
  writeFileSync(join(dir, `${HEX24}.jpg`), TINY_PNG_BUF);
  writeFileSync(join(dir, `${HEX24}.webp`), TINY_PNG_BUF);
  writeFileSync(join(dir, `${HEX24}.gif`), TINY_PNG_BUF);
  writeFileSync(join(outsideDir, 'secret.png'), TINY_PNG_BUF);
  const symHex = 'fedcba9876543210fedcba98';
  symlinkSync(join(outsideDir, 'secret.png'), join(dir, `${symHex}.png`));

  const geminiCalls = [];
  const vision = createVision({
    apiKey: 'test-key',
    localMediaDir: dir,
    publicBaseUrl: 'https://custom-bot.example.vn:8443/chat',
    lookupFn: async () => [{ address: '127.0.0.1', family: 4 }],
    fetchImpl: async (url, init) => {
      assert.match(String(url), /^https:\/\/generativelanguage\.googleapis\.com\//);
      const body = JSON.parse(init.body);
      const inline = body.contents[0].parts.find((p) => p.inline_data)?.inline_data;
      geminiCalls.push(inline);
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"tenHang":"Cảm biến"}' }] } }] }), { status: 200 });
    },
  });

  const trustedCases = [
    [`/api/webchat/media/${HEX24}.png`, 'image/png'],
    [`http://127.0.0.1:3000/api/webchat/media/${HEX24}.jpg`, 'image/jpeg'],
    [`http://localhost:3000/api/webchat/media/${HEX24}.webp`, 'image/webp'],
    [`http://[::1]:3000/api/webchat/media/${HEX24}.gif`, 'image/gif'],
    [`https://uythacnhapkhau.com/api/webchat/media/${HEX24}.png`, 'image/png'],
    [`https://letan-web.uythacnhapkhau.com/api/webchat/media/${HEX24}.png`, 'image/png'],
    [`https://custom-bot.example.vn:8443/api/webchat/media/${HEX24}.png`, 'image/png'],
  ];
  for (const [url, expectedMime] of trustedCases) {
    const out = await vision.readSpecs(url);
    assert.equal(out.tenHang, 'Cảm biến', url);
    assert.equal(geminiCalls.at(-1).mime_type, expectedMime, url);
    assert.equal(geminiCalls.at(-1).data, TINY_PNG_BUF.toString('base64'), url);
  }
  assert.equal(geminiCalls.length, trustedCases.length);

  // Tệp không tồn tại trên loopback: ném lỗi rõ, KHÔNG rớt xuống pinnedDownloadBuffer
  const missingHex = 'aaaaaaaaaaaaaaaaaaaaaaaa';
  await assert.rejects(
    vision.readSpecs(`http://127.0.0.1:3000/api/webchat/media/${missingHex}.png`),
    /không tìm thấy ảnh cục bộ/,
  );

  // Symlink thoát khỏi localMediaDir bị chặn path-traversal
  await assert.rejects(
    vision.readSpecs(`http://127.0.0.1:3000/api/webchat/media/${symHex}.png`),
    /path-traversal/,
  );

  // Vượt quá maxBytes bị chặn
  const smallVision = createVision({
    apiKey: 'test-key',
    localMediaDir: dir,
    maxBytes: 5,
    fetchImpl: async () => { throw new Error('không được gọi'); },
  });
  await assert.rejects(smallVision.readSpecs(`http://127.0.0.1:3000/api/webchat/media/${HEX24}.png`), /ảnh quá lớn/);

  // Host lạ dù có đường dẫn /api/webchat/media/... vẫn phải đi qua SSRF guard, KHÔNG đọc đĩa cục bộ
  for (const untrusted of [
    `https://evil.com/api/webchat/media/${HEX24}.png`,
    `https://evil-uythacnhapkhau.com/api/webchat/media/${HEX24}.png`,
    `https://uythacnhapkhau.com.evil.com/api/webchat/media/${HEX24}.png`,
    `http://user:pass@localhost/api/webchat/media/${HEX24}.png`,
  ]) {
    await assert.rejects(vision.readSpecs(untrusted), /địa chỉ ảnh không hợp lệ/);
  }
});

test('ZALO-R4-01: webchat-demo & omnichannel truyền publicBaseUrl vào createVision khi khách gửi photoDataUrl', async (t) => {
  const origFetch = globalThis.fetch;
  const geminiSeen = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('https://generativelanguage.googleapis.com/')) {
      const body = JSON.parse(init.body);
      geminiSeen.push(body);
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: '{"tenHang":"Van điện từ","thongSo":{"điện áp":"24V"}}' }] } }],
      }), { status: 200 });
    }
    return origFetch(url, init);
  };
  t.after(() => { globalThis.fetch = origFetch; });

  const waitFor = async (fn, timeoutMs = 3000) => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const v = await fn();
      if (v) return v;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error('waitFor timed out');
  };

  const mediaDemo = mkdtempSync(join(tmpdir(), 'oz-demo-r401-'));
  const mediaOmni = mkdtempSync(join(tmpdir(), 'oz-omni-r401-'));
  t.after(() => {
    rmSync(mediaDemo, { recursive: true, force: true });
    rmSync(mediaOmni, { recursive: true, force: true });
  });

  const demo = await createWebchatDemoApp({
    dbPath: ':memory:',
    mediaDir: mediaDemo,
    debounceMs: 15,
    requireVisitorToken: false,
    geminiKey: 'fake-gemini-key',
    agentEnabled: false,
    publicBaseUrl: 'https://custom-demo.example.vn',
    log: silent,
  });
  await new Promise((r) => demo.server.listen(0, '127.0.0.1', r));
  t.after(() => demo.close());
  const demoBase = `http://127.0.0.1:${demo.server.address().port}`;

  const postDemo = await origFetch(`${demoBase}/api/webchat/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorId: 'vis_r401_demo', text: '', photoDataUrl: TINY_PNG_DATA_URL }),
  });
  const demoJson = await postDemo.json();
  assert.equal(postDemo.status, 200);
  assert.match(demoJson.photoUrl, /^https:\/\/custom-demo\.example\.vn\/api\/webchat\/media\/[a-f0-9]{24}\.png$/);

  const histDemo = await waitFor(async () => {
    const h = await (await origFetch(`${demoBase}/api/webchat/messages?visitorId=vis_r401_demo`)).json();
    return h.messages.some((m) => m.speaker === 'bot') ? h : null;
  });
  assert.equal(histDemo.messages.some((m) => m.speaker === 'bot' && m.text.includes('Van điện từ')), true);

  const omni = await createOmnichannelApp({
    dataDir: ':memory:',
    mediaDir: mediaOmni,
    debounceMs: 15,
    requireVisitorToken: false,
    geminiKey: 'fake-gemini-key',
    agentEnabled: false,
    env: { PUBLIC_BASE_URL: 'https://custom-omni.example.vn' },
    log: silent,
  });
  await new Promise((r) => omni.server.listen(0, '127.0.0.1', r));
  t.after(() => omni.close());
  const omniBase = `http://127.0.0.1:${omni.server.address().port}`;

  const postOmni = await origFetch(`${omniBase}/api/webchat/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorId: 'vis_r401_omni', text: 'tra mã HS van điện từ', photoDataUrl: TINY_PNG_DATA_URL }),
  });
  const omniJson = await postOmni.json();
  assert.equal(postOmni.status, 200);
  assert.match(omniJson.photoUrl, /^https:\/\/custom-omni\.example\.vn\/api\/webchat\/media\/[a-f0-9]{24}\.png$/);

  const histOmni = await waitFor(async () => {
    const h = await (await origFetch(`${omniBase}/api/webchat/messages?visitorId=vis_r401_omni`)).json();
    return h.messages.some((m) => m.speaker === 'bot') ? h : null;
  });
  assert.equal(histOmni.messages.some((m) => m.speaker === 'bot' && m.text.includes('Van điện từ')), true);
  assert.equal(geminiSeen.filter((b) => b.contents?.[0]?.parts?.some((p) => p.inline_data)).length, 2);
});
