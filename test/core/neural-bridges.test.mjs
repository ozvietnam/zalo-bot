// Test đỏ-trước cho 2 đầu nối thần kinh (T1303): AI Live Bridge & Freight Neural Adapter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createAiLiveBridge } from '../../core/ai-live-bridge.js';
import { createFreightNeuralAdapter } from '../../core/freight-neural-adapter.js';
import { findLeak } from '../../core/redact.js';
import { decide } from '../../core/gate-decide.js';
import { BIEU_CUOC } from '../../packs/cskh/data.js';
import { fakeClock, fakeMcp } from '../helpers/fakes.mjs';

const SYNTH_PHONE = ['0912', '345', '678'].join('');
const SYNTH_SECRET = ['sk', '-', 'abcDEF12'.repeat(3)].join('');

async function startBridgeServer(t, opts) {
  const bridge = createAiLiveBridge({ log: { info() {}, warn() {}, error() {} }, ...opts });
  const server = http.createServer((req, res) => {
    if (bridge.handler(req, res)) return;
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'not-handled-by-bridge' }));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  return { bridge, base: `http://127.0.0.1:${server.address().port}` };
}

test('ai-live-bridge: trả false cho đường dẫn khác và 405 khi sai method trên /api/brain/ai-live-v1', async (t) => {
  const { base } = await startBridgeServer(t, { allowDemoNoAuth: true, onAsk: async () => ({ vanBanHienThi: 'ok' }) });
  const other = await fetch(`${base}/api/webchat/messages`);
  assert.equal(other.status, 404);
  assert.deepEqual(await other.json(), { ok: false, error: 'not-handled-by-bridge' });

  const wrongMethod = await fetch(`${base}/api/brain/ai-live-v1`, { method: 'GET' });
  assert.equal(wrongMethod.status, 405);
  const body = await wrongMethod.json();
  assert.equal(body.ok, false);
});

test('ai-live-bridge: trả 503 bridge-disabled khi apiKey rỗng và !allowDemoNoAuth', async (t) => {
  const { base } = await startBridgeServer(t, { apiKey: '', allowDemoNoAuth: false, onAsk: async () => ({ vanBanHienThi: 'ok' }) });
  const res = await fetch(`${base}/api/brain/ai-live-v1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hopDong: 'ai-live-v1', kenh: 'live', cauHoi: 'Xin chào', phienKey: 'p1' }),
  });
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { ok: false, error: 'bridge-disabled' });
});

test('ai-live-bridge: kiểm tra Bearer token hằng thời gian và cho phép allowDemoNoAuth', async (t) => {
  const { base } = await startBridgeServer(t, {
    apiKey: 'secret-live-key-01',
    onAsk: async () => ({ vanBanHienThi: 'Dạ chào anh chị ạ.' }),
  });
  const noAuth = await fetch(`${base}/api/brain/ai-live-v1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hopDong: 'ai-live-v1', kenh: 'live', cauHoi: 'Alo', phienKey: 'p1' }),
  });
  assert.equal(noAuth.status, 401);
  assert.deepEqual(await noAuth.json(), { ok: false, error: 'unauthorized' });

  const badAuth = await fetch(`${base}/api/brain/ai-live-v1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer wrong-len' },
    body: JSON.stringify({ hopDong: 'ai-live-v1', kenh: 'live', cauHoi: 'Alo', phienKey: 'p1' }),
  });
  assert.equal(badAuth.status, 401);

  const okAuth = await fetch(`${base}/api/brain/ai-live-v1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret-live-key-01' },
    body: JSON.stringify({ hopDong: 'ai-live-v1', kenh: 'live', cauHoi: 'Alo', phienKey: 'p1' }),
  });
  assert.equal(okAuth.status, 200);
  const okBody = await okAuth.json();
  assert.equal(okBody.ok, true);

  const { base: demoBase } = await startBridgeServer(t, {
    apiKey: '',
    allowDemoNoAuth: true,
    onAsk: async () => ({ vanBanHienThi: 'Demo OK' }),
  });
  const demoRes = await fetch(`${demoBase}/api/brain/ai-live-v1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hopDong: 'ai-live-v1', kenh: 'web-1-1', cauHoi: 'Test demo', phienKey: 'p2' }),
  });
  assert.equal(demoRes.status, 200);
});

test('ai-live-bridge: chặn body > maxBodyBytes (413) và payload sai chuẩn (400)', async (t) => {
  const { base } = await startBridgeServer(t, {
    allowDemoNoAuth: true,
    maxBodyBytes: 256,
    onAsk: async () => ({ vanBanHienThi: 'ok' }),
  });
  const big = await fetch(`${base}/api/brain/ai-live-v1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hopDong: 'ai-live-v1', kenh: 'live', cauHoi: 'a'.repeat(400), phienKey: 'p1' }),
  });
  assert.equal(big.status, 413);

  const badContract = await fetch(`${base}/api/brain/ai-live-v1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hopDong: 'sai-v0', kenh: 'live', cauHoi: 'Hỏi', phienKey: 'p1' }),
  });
  assert.equal(badContract.status, 400);

  const emptyQ = await fetch(`${base}/api/brain/ai-live-v1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hopDong: 'ai-live-v1', kenh: 'live', cauHoi: '   ', phienKey: 'p1' }),
  });
  assert.equal(emptyQ.status, 400);
});

test('ai-live-bridge: rate limit theo phienKey (429) không ảnh hưởng phiên khác', async (t) => {
  const clock = fakeClock('2026-12-04T03:00:00.000Z');
  const { base } = await startBridgeServer(t, {
    allowDemoNoAuth: true,
    maxPerMin: 2,
    now: clock.now,
    onAsk: async () => ({ vanBanHienThi: 'Dạ vâng ạ.' }),
  });
  const call = (phienKey) => fetch(`${base}/api/brain/ai-live-v1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hopDong: 'ai-live-v1', kenh: 'live', cauHoi: 'Hỏi nhanh', phienKey }),
  });

  assert.equal((await call('phien-A')).status, 200);
  assert.equal((await call('phien-A')).status, 200);
  const blocked = await call('phien-A');
  assert.equal(blocked.status, 429);
  assert.deepEqual(await blocked.json(), { ok: false, error: 'rate-limited' });
  assert.equal((await call('phien-B')).status, 200);

  clock.advance('61s');
  assert.equal((await call('phien-A')).status, 200);
});

test('ai-live-bridge: hợp đồng ai-live-v1 đầy đủ trường và chuẩn hóa loiNoi qua chuanHoaCauDoc', async (t) => {
  let received = null;
  const { base } = await startBridgeServer(t, {
    apiKey: 'live-k1',
    onAsk: async (input) => {
      received = input;
      return {
        vanBanHienThi: '**Mã HS 8413.70.90**: thuế NK 0%, cước 1.000.000 đ.\n|Cột|Giá|\n|---|---|\n|A|1|',
        loai: 'hs-va-cuoc',
        congCu: ['phan_loai_hs', 'tinh_cuoc_nhanh'],
        bangChungCongCu: [{ maHs: '84137090', donGia: 25650 }],
        state: 'bot',
        chuyenNguoi: false,
      };
    },
  });
  const res = await fetch(`${base}/api/brain/ai-live-v1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer live-k1' },
    body: JSON.stringify({
      hopDong: 'ai-live-v1',
      kenh: 'web-1-1',
      cauHoi: 'Máy bơm nước mã HS và cước sao ạ?',
      phienKey: 'web-phien-99',
      lichSuPhien: [{ role: 'user', text: 'Chào em' }],
    }),
  });
  assert.equal(res.status, 200);
  assert.equal(received.kenh, 'web-1-1');
  assert.equal(received.phienKey, 'web-phien-99');
  assert.equal(received.lichSuPhien.length, 1);

  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.hopDong, 'ai-live-v1');
  assert.equal(data.loai, 'hs-va-cuoc');
  assert.deepEqual(data.congCu, ['phan_loai_hs', 'tinh_cuoc_nhanh']);
  assert.equal(data.bangChungCongCu.length, 1);
  assert.equal(data.state, 'bot');
  assert.equal(data.chuyenNguoi, false);
  assert.ok(!data.loiNoi.includes('**'));
  assert.ok(!data.loiNoi.includes('|---|'));
  assert.match(data.loiNoi, /tám bốn một ba, bảy không, chín không/);
  assert.match(data.loiNoi, /1 triệu đồng/);
});

test('ai-live-bridge: che SĐT, redact token và chặn rò rỉ path/stack/secret bằng findLeak', async (t) => {
  const { base } = await startBridgeServer(t, {
    allowDemoNoAuth: true,
    onAsk: async (input) => {
      if (input.cauHoi.includes('leak-path')) {
        return {
          vanBanHienThi: 'Lỗi đọc /home/oz/secret.env tại at run (/app/core/x.js:10:2)',
          loiNoi: 'Lỗi /opt/app/key',
          bangChungCongCu: [{ note: `Bearer topSecret${'Ab12Cd34'.repeat(4)} ${SYNTH_PHONE}` }],
        };
      }
      return {
        vanBanHienThi: `Gọi ${SYNTH_PHONE} kèm ${SYNTH_SECRET} hoặc Bearer myToken${'Xy89Za76'.repeat(4)}`,
        bangChungCongCu: [{ phone: SYNTH_PHONE }],
      };
    },
  });

  const r1 = await fetch(`${base}/api/brain/ai-live-v1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hopDong: 'ai-live-v1', kenh: 'live', cauHoi: 'Xem thông tin', phienKey: 's1' }),
  }).then((r) => r.json());
  assert.equal(r1.vanBanHienThi.includes(SYNTH_PHONE), false);
  assert.equal(r1.vanBanHienThi.includes(SYNTH_SECRET), false);
  assert.equal(findLeak(r1.vanBanHienThi), null);
  assert.equal(findLeak(r1.loiNoi), null);
  assert.equal(JSON.stringify(r1.bangChungCongCu).includes(SYNTH_PHONE), false);

  const r2 = await fetch(`${base}/api/brain/ai-live-v1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hopDong: 'ai-live-v1', kenh: 'live', cauHoi: 'leak-path', phienKey: 's2' }),
  }).then((r) => r.json());
  assert.equal(findLeak(r2.vanBanHienThi), null);
  assert.equal(findLeak(r2.loiNoi), null);
  assert.equal(r2.vanBanHienThi.includes('/home/oz'), false);
  assert.equal(JSON.stringify(r2.bangChungCongCu).includes(SYNTH_PHONE), false);
});

test('freight-neural-adapter: ưu tiên công cụ MCP trong ctx.tools và nhét đủ evidence', async () => {
  const mcp = fakeMcp({
    oz_rates_tinh_nhanh: async () => ({
      ok: true, kind: 'kg', unitPriceVnd: 24500, totalVnd: 612500, tierLabel: '10–99 kg (OZ Rates)',
    }),
  });
  const adapter = createFreightNeuralAdapter({ apiUrl: 'https://rates.invalid', log: { warn() {} } });
  const res = await adapter.quote(
    { weightKg: 25, volumeCbm: null, route: 'Quảng Châu - Hà Nội', origin: 'Quảng Châu', dest: 'Hà Nội', mode: 'road' },
    { tools: new Set(['oz_rates_tinh_nhanh']), mcp },
  );
  assert.equal(res.ok, true);
  assert.equal(res.source, 'mcp');
  assert.equal(res.unitPrice, 24500);
  assert.equal(res.totalVnd, 612500);
  assert.ok(res.evidence.includes(24500));
  assert.ok(res.evidence.includes(612500));
  assert.ok(res.evidence.includes(BIEU_CUOC));
  assert.equal(mcp.calls.length, 1);
  assert.equal(mcp.calls[0].name, 'oz_rates_tinh_nhanh');
});

test('freight-neural-adapter: rơi sang HTTP oz-freight-api khi MCP lỗi hoặc không có', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return {
      ok: true,
      status: 200,
      async json() {
        return { ok: true, kind: 'kg', donGia: 21500, tongCuoc: 2580000, bacCuoc: '100–499 kg (API)' };
      },
    };
  };
  const mcp = fakeMcp({ tinh_cuoc_nhanh: async () => { throw new Error('mcp down'); } });
  const adapter = createFreightNeuralAdapter({
    apiUrl: 'https://rates.example.test/',
    apiToken: 'rates-tok-99',
    fetchImpl,
    log: { warn() {} },
  });
  const res = await adapter.quote(
    { weightKg: 120, volumeCbm: null, route: 'Quảng Châu - Hà Nội', origin: 'Quảng Châu', dest: 'Hà Nội', mode: 'road' },
    { tools: ['tinh_cuoc_nhanh'], mcp },
  );
  assert.equal(res.ok, true);
  assert.equal(res.source, 'oz-freight-api');
  assert.equal(res.unitPrice, 21500);
  assert.equal(res.totalVnd, 2580000);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://rates.example.test/api/mcp/tinh-nhanh');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer rates-tok-99');
  assert.ok(res.evidence.includes(21500));
  assert.ok(res.evidence.includes(2580000));
  assert.ok(res.evidence.includes(BIEU_CUOC));
});

test('freight-neural-adapter: fallback tức thì về lookupFreightRate khi MCP và HTTP cùng lỗi', async () => {
  const fetchImpl = async () => { throw new Error('network timeout'); };
  const adapter = createFreightNeuralAdapter({
    apiUrl: 'https://rates.example.test',
    fetchImpl,
    log: { warn() {} },
  });
  const res = await adapter.quote(
    { weightKg: 25, volumeCbm: null, route: 'Quảng Châu - Hà Nội', origin: 'Quảng Châu', dest: 'Hà Nội', mode: 'road' },
    {},
  );
  assert.equal(res.ok, true);
  assert.equal(res.source, 'local-table');
  assert.equal(res.kind, 'kg');
  assert.equal(res.unitPrice, 25650);
  assert.equal(res.totalVnd, 641250);
  assert.ok(res.evidence.includes(25650));
  assert.ok(res.evidence.includes(641250));
  assert.ok(res.evidence.includes(BIEU_CUOC));
});

test('freight-neural-adapter: evidence vượt qua moneyCheck: true của gate-decide', async () => {
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    async json() {
      return { ok: true, kind: 'cbm', unitPrice: 2350000, totalVnd: 9400000, tierLabel: '< 5 m3 (API)' };
    },
  });
  const adapter = createFreightNeuralAdapter({ apiUrl: 'https://rates.example.test', fetchImpl, log: { warn() {} } });
  const q = await adapter.quote({ weightKg: null, volumeCbm: 4, route: 'Quảng Châu - Hà Nội', dest: 'Hà Nội', mode: 'sea' });
  const decision = decide(
    {
      kind: 'reply',
      text: `Đơn giá ${q.unitPrice.toLocaleString('vi-VN')} đ/m3, tổng cước ${q.totalVnd.toLocaleString('vi-VN')} đ.`,
      inReplyToAt: '2026-12-04T03:00:00.000Z',
      pack: { id: 'cskh', moneyCheck: true },
      evidence: q.evidence,
    },
    { now: '2026-12-04T03:00:05.000Z' },
  );
  assert.equal(decision.decision, 'send');
  assert.equal(decision.reason, 'ok');
});

test('freight-neural-adapter: xử lý yêu cầu chung không có kg/m3 an toàn về local-table', async () => {
  const adapter = createFreightNeuralAdapter({ log: { warn() {} } });
  const res = await adapter.quote({ weightKg: null, volumeCbm: null, route: 'Quảng Châu - Hà Nội', dest: 'Hà Nội' });
  assert.equal(res.ok, true);
  assert.equal(res.source, 'local-table');
  assert.equal(res.kind, 'general');
  assert.equal(res.unitPrice, null);
  assert.equal(res.totalVnd, null);
  assert.ok(res.evidence.includes(BIEU_CUOC));
});
