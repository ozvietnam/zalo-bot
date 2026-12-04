// test/core/personal-bridge-server.test.mjs — Kiểm thử dịch vụ cầu nối HTTP độc lập & đầu nối Lõi (T1402).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createPersonalBridge } from '../../services/personal-bridge/index.js';
import { createPersonalBridgeServer } from '../../services/personal-bridge/server.js';
import { createPersonalBridgeGateway } from '../../core/personal-bridge-gateway.js';
import { createDebouncer } from '../../core/debounce.js';
import { createQueue } from '../../core/queue.js';
import { openStore } from '../../core/store.js';
import { createGate } from '../../core/gate.js';
import { createHandoff } from '../../core/handoff.js';
import { createRegistry } from '../../core/registry.js';
import { createEngine } from '../../core/engine.js';
import { fakeClock, fakeMcp } from '../helpers/fakes.mjs';

const SECRET = 'test-personal-bridge-secret-xyz';
const silent = { info() {}, warn() {}, error() {}, log() {} };
const noWait = async () => {};

async function postJson(url, body, secret = SECRET) {
  const headers = { 'Content-Type': 'application/json' };
  if (secret !== null) headers.Authorization = `Bearer ${secret}`;
  const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
}

async function getJson(url, secret = SECRET) {
  const headers = {};
  if (secret !== null) headers.Authorization = `Bearer ${secret}`;
  const res = await fetch(url, { headers });
  return { status: res.status, data: await res.json().catch(() => null) };
}

async function waitFor(fn, timeoutMs = 2000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = await fn();
    if (val) return val;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error('waitFor timed out');
}

async function setupClosedLoop(t, opts = {}) {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const clock = fakeClock(opts.startIso ?? '2026-12-04T03:00:00.000Z');
  const queue = opts.queue ?? createQueue();
  const bridgeTargets = new Map();
  let gateway;

  const channel = {
    name: 'multi-personal',
    maxText: 2000,
    async sendText(chatId, text) {
      const m = /^((?:zalo|fb)_personal):([^:]+):(.+)$/.exec(String(chatId || ''));
      if (!m) throw new Error(`unexpected chatId: ${chatId}`);
      return gateway.getDeliverer(m[1], m[2]).deliver(m[3], text);
    },
  };

  const config = { staffChatId: 'STAFF_1', staffUsers: new Set(['nv1']), botNames: ['Bot OZ'] };
  const gate = createGate({ store, channel, now: clock.now, rules: { quietHours: false } });
  const handoff = createHandoff({ store, gate, config, now: clock.now });
  const pack = opts.pack ?? {
    id: 'bridge-e2e',
    ten: 'Bridge E2E',
    version: '1',
    audience: 'public',
    priority: 50,
    match: () => true,
    async handle(turn) {
      return { replies: [{ text: `Bot đáp: ${turn.text}` }] };
    },
  };
  const engine = createEngine({
    config,
    store,
    channel,
    mcp: fakeMcp(),
    registry: createRegistry([pack]),
    gate,
    handoff,
    now: clock.now,
    log: silent,
  });

  gateway = createPersonalBridgeGateway({
    secret: opts.gatewaySecret ?? SECRET,
    engine,
    debouncer: opts.debouncer ?? null,
    beforeEngine: opts.beforeEngine ?? null,
    bridgeTargets,
    runTask: (k, fn) => queue.run(k, fn),
    now: clock.now,
    log: opts.gatewayLog ?? silent,
  });

  const coreServer = createServer((req, res) => {
    if (!gateway.handler(req, res)) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false }));
    }
  });
  await new Promise((r) => coreServer.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => coreServer.close(r)));
  const coreUrl = `http://127.0.0.1:${coreServer.address().port}`;

  const bridgeApp = createPersonalBridgeServer({
    secret: opts.bridgeSecret ?? SECRET,
    coreInboundUrl: `${coreUrl}/api/personal-bridge/inbound`,
    driverPushUrls: opts.driverPushUrls,
    outboxLimit: opts.outboxLimit,
    wait: opts.wait ?? noWait,
    random: opts.random,
    now: opts.bridgeNow ?? (() => clock.now().getTime()),
    log: opts.bridgeLog ?? silent,
    accounts: opts.accounts ?? [
      { accountId: 'nick_zalo_1', platform: 'zalo_personal', excludedUsers: ['0912345678', 'uid_sep'] },
      { accountId: 'nick_fb_1', platform: 'fb_personal', excludedUsers: ['+84 988 111 222'] },
    ],
  });
  await new Promise((r) => bridgeApp.server.listen(0, '127.0.0.1', r));
  t.after(() => bridgeApp.close());
  const bridgeUrl = `http://127.0.0.1:${bridgeApp.server.address().port}`;

  for (const [k] of bridgeApp.bridges) bridgeTargets.set(k, bridgeUrl);
  return { store, clock, queue, gate, handoff, engine, gateway, bridgeApp, bridgeTargets, coreUrl, bridgeUrl };
}

test('T1402: 1. GET /health công khai tối thiểu, không lộ secret hay PII/excludedUsers', async (t) => {
  const { bridgeUrl } = await setupClosedLoop(t);
  const res = await getJson(`${bridgeUrl}/health`, null);
  assert.equal(res.status, 200);
  assert.equal(res.data.ok, true);
  assert.deepEqual(res.data.accounts, [
    { accountId: 'nick_zalo_1', platform: 'zalo_personal' },
    { accountId: 'nick_fb_1', platform: 'fb_personal' },
  ]);
  const serialized = JSON.stringify(res.data);
  assert.equal(serialized.includes(SECRET), false);
  assert.equal(serialized.includes('0912345678'), false);
  assert.equal(serialized.includes('988'), false);
});

test('T1402: 2. Xác thực Bearer (timingSafeEqual) trên /api/bridge/* — thiếu secret 503, sai/thiếu token 401', async (t) => {
  const noSecretApp = createPersonalBridgeServer({
    secret: '',
    accounts: [{ accountId: 'n1', platform: 'zalo_personal' }],
  });
  await new Promise((r) => noSecretApp.server.listen(0, '127.0.0.1', r));
  t.after(() => noSecretApp.close());
  const noSecretUrl = `http://127.0.0.1:${noSecretApp.server.address().port}`;

  const r503 = await getJson(`${noSecretUrl}/api/bridge/stats`, 'any');
  assert.equal(r503.status, 503);

  const { bridgeUrl } = await setupClosedLoop(t);
  for (const tok of [null, '', 'wrong-token', `${SECRET}x`]) {
    assert.equal((await getJson(`${bridgeUrl}/api/bridge/stats`, tok)).status, 401);
    assert.equal((await postJson(`${bridgeUrl}/api/bridge/deliver`, { accountId: 'nick_zalo_1', threadId: 't1', text: 'hi' }, tok)).status, 401);
    assert.equal((await postJson(`${bridgeUrl}/api/bridge/session-event`, { accountId: 'nick_zalo_1', direction: 'inbound', threadId: 't1', text: 'hi' }, tok)).status, 401);
    assert.equal((await postJson(`${bridgeUrl}/api/bridge/release`, { accountId: 'nick_zalo_1', threadId: 't1' }, tok)).status, 401);
    assert.equal((await getJson(`${bridgeUrl}/api/bridge/outbox/pull?platform=zalo_personal&accountId=nick_zalo_1`, tok)).status, 401);
    assert.equal((await postJson(`${bridgeUrl}/api/bridge/outbox/ack`, { accountId: 'nick_zalo_1', id: 'ob_1' }, tok)).status, 401);
  }
  assert.equal((await getJson(`${bridgeUrl}/api/bridge/stats`, SECRET)).status, 200);
});

test('T1402: 3. Xác thực Bearer & kiểm định tuyến trên core/personal-bridge-gateway.js', async (t) => {
  const noSecretGw = createPersonalBridgeGateway({ secret: '', engine: { async process() {} } });
  const srv503 = createServer((req, res) => { if (!noSecretGw.handler(req, res)) { res.statusCode = 404; res.end(); } });
  await new Promise((r) => srv503.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => srv503.close(r)));
  const u503 = `http://127.0.0.1:${srv503.address().port}`;
  assert.equal((await postJson(`${u503}/api/personal-bridge/inbound`, { chatId: 'zalo_personal:n1:t1', updateKey: 'k1' }, SECRET)).status, 503);

  const { coreUrl } = await setupClosedLoop(t);
  assert.equal((await postJson(`${coreUrl}/api/personal-bridge/inbound`, { chatId: 'zalo_personal:n1:t1', updateKey: 'k1' }, null)).status, 401);
  assert.equal((await postJson(`${coreUrl}/api/personal-bridge/inbound`, { chatId: 'zalo_personal:n1:t1', updateKey: 'k1' }, 'bad')).status, 401);
  assert.equal((await getJson(`${coreUrl}/api/personal-bridge/inbound`, SECRET)).status, 405);
  assert.equal((await postJson(`${coreUrl}/api/personal-bridge/inbound`, { chatId: 'web:123', updateKey: 'k1' }, SECRET)).status, 400);
  assert.equal((await getJson(`${coreUrl}/other-route`, SECRET)).status, 404);
});

test('T1402: 4. Chặn SĐT loại trừ đa định dạng (+84, 84, dấu chấm) ở cả inbound và outbound', async (t) => {
  const { bridgeUrl, store } = await setupClosedLoop(t);
  for (const [idx, phone] of ['+84 912 345 678', '84912345678', '0912.345.678'].entries()) {
    const inRes = await postJson(`${bridgeUrl}/api/bridge/session-event`, {
      accountId: 'nick_zalo_1',
      platform: 'zalo_personal',
      direction: 'inbound',
      threadId: `th_p_${idx}`,
      userId: `u_${idx}`,
      phone,
      text: 'Tin gia đình',
      messageId: `mp_${idx}`,
    });
    assert.equal(inRes.status, 200);
    assert.equal(inRes.data.action, 'ignored-private');
  }

  const outRes = await postJson(`${bridgeUrl}/api/bridge/deliver`, {
    accountId: 'nick_fb_1',
    platform: 'fb_personal',
    threadId: 'th_fb_priv',
    phone: '0988.111.222',
    text: 'Tin không được gửi',
    idemKey: 'idem_priv_1',
  });
  assert.equal(outRes.status, 200);
  assert.equal(outRes.data.sent, false);
  assert.equal(outRes.data.reason, 'excluded-private');

  const pullZ = await getJson(`${bridgeUrl}/api/bridge/outbox/pull?platform=zalo_personal&accountId=nick_zalo_1`);
  const pullF = await getJson(`${bridgeUrl}/api/bridge/outbox/pull?platform=fb_personal&accountId=nick_fb_1`);
  assert.equal(pullZ.data.items.length, 0);
  assert.equal(pullF.data.items.length, 0);
  assert.equal(store.messages.recent('zalo_personal:nick_zalo_1:th_p_0', 5).length, 0);
});

test('T1402: 5. Vòng khép kín thật (createEngine + createGate + createHandoff) cho Zalo & FB → outbox pull/ack', async (t) => {
  const { bridgeUrl, store } = await setupClosedLoop(t);

  const zIn = await postJson(`${bridgeUrl}/api/bridge/session-event`, {
    accountId: 'nick_zalo_1',
    platform: 'zalo_personal',
    direction: 'inbound',
    threadId: 'th_khach_z',
    userId: 'u_khach_z',
    userName: 'Anh Nam',
    text: 'Hỏi mã HS máy bơm nước',
    messageId: 'mz_1',
  });
  assert.equal(zIn.status, 200);
  assert.equal(zIn.data.action, 'forwarded');

  const pulledZ = await waitFor(async () => {
    const r = await getJson(`${bridgeUrl}/api/bridge/outbox/pull?platform=zalo_personal&accountId=nick_zalo_1`);
    return r.data.items.length ? r.data.items : null;
  });
  assert.equal(pulledZ.length, 1);
  assert.equal(pulledZ[0].threadId, 'th_khach_z');
  assert.match(pulledZ[0].text, /Bot đáp: Hỏi mã HS máy bơm nước/);

  const ackZ = await postJson(`${bridgeUrl}/api/bridge/outbox/ack`, {
    accountId: 'nick_zalo_1',
    platform: 'zalo_personal',
    id: pulledZ[0].id,
  });
  assert.equal(ackZ.data.ackedCount, 1);
  assert.equal(ackZ.data.remaining, 0);

  const fIn = await postJson(`${bridgeUrl}/api/bridge/session-event`, {
    accountId: 'nick_fb_1',
    platform: 'fb_personal',
    direction: 'inbound',
    threadId: 'th_khach_f',
    userId: 'u_khach_f',
    userName: 'Chị Lan',
    text: 'Báo giá van bi',
    messageId: 'mf_1',
  });
  assert.equal(fIn.data.action, 'forwarded');

  const pulledF = await waitFor(async () => {
    const r = await getJson(`${bridgeUrl}/api/bridge/outbox/pull?platform=fb_personal&accountId=nick_fb_1`);
    return r.data.items.length ? r.data.items : null;
  });
  assert.equal(pulledF[0].threadId, 'th_khach_f');
  assert.match(pulledF[0].text, /Bot đáp: Báo giá van bi/);
  assert.equal(store.messages.recent('zalo_personal:nick_zalo_1:th_khach_z', 5).some((m) => m.speaker === 'bot'), true);
});

test('T1402: 6. Vòng khép kín với driverPushUrls đẩy thẳng sang trình duyệt kèm Bearer secret', async (t) => {
  const driverPushes = [];
  let driverAuth = '';
  const driverSrv = createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      driverAuth = req.headers.authorization || '';
      driverPushes.push(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, messageId: `drv_mid_${driverPushes.length}` }));
    });
  });
  await new Promise((r) => driverSrv.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => driverSrv.close(r)));
  const driverUrl = `http://127.0.0.1:${driverSrv.address().port}/push`;

  const { bridgeUrl } = await setupClosedLoop(t, {
    driverPushUrls: new Map([['zalo_personal:nick_zalo_1', driverUrl]]),
  });

  await postJson(`${bridgeUrl}/api/bridge/session-event`, {
    accountId: 'nick_zalo_1',
    platform: 'zalo_personal',
    direction: 'inbound',
    threadId: 'th_drv_1',
    userId: 'u_drv_1',
    text: 'Xin chào shop',
    messageId: 'md_1',
  });

  await waitFor(() => (driverPushes.length === 1 ? driverPushes : null));
  assert.equal(driverAuth, `Bearer ${SECRET}`);
  assert.equal(driverPushes[0].accountId, 'nick_zalo_1');
  assert.equal(driverPushes[0].threadId, 'th_drv_1');
  assert.match(driverPushes[0].text, /Bot đáp: Xin chào shop/);

  const pull = await getJson(`${bridgeUrl}/api/bridge/outbox/pull?platform=zalo_personal&accountId=nick_zalo_1`);
  assert.equal(pull.data.items.length, 0);
});

test('T1402: 7. getDeliverer hỗ trợ target in-process gọi thẳng target.deliverOutbound', async (t) => {
  const sent = [];
  const inProcBridge = createPersonalBridge({
    accountId: 'nick_inproc',
    platform: 'zalo_personal',
    wait: noWait,
    forwardToCore: async () => {},
    sendViaSession: async (p) => { sent.push(p); return { messageId: 'ip_1' }; },
  });
  const gw = createPersonalBridgeGateway({
    secret: SECRET,
    engine: { async process() {} },
    bridgeTargets: new Map([['zalo_personal:nick_inproc', inProcBridge]]),
  });

  const res = await gw.getDeliverer('zalo_personal', 'nick_inproc').deliver('zalo_personal:nick_inproc:th_ip', 'Tin nội bộ tiến trình', { idemKey: 'ip_k1' });
  assert.equal(res.sent, true);
  assert.equal(res.messageId, 'ip_1');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].threadId, 'th_ip');
});

test('T1402: 8. Chủ nick gõ tay giữa lúc chờ 3–8s làm huỷ gửi tức thì, phòng chuyển human & bot im 100%', async (t) => {
  let observedDelay = null;
  let releaseWait = null;
  let waitEntered = false;
  const { bridgeUrl, handoff, store } = await setupClosedLoop(t, {
    random: () => 0.5, // 3000 + floor(0.5 * 5001) = 5500 ms (nằm trong [3000, 8000])
    wait: (ms) => new Promise((resolve) => {
      observedDelay = ms;
      waitEntered = true;
      releaseWait = resolve;
    }),
  });

  const inboundPromise = postJson(`${bridgeUrl}/api/bridge/session-event`, {
    accountId: 'nick_zalo_1',
    platform: 'zalo_personal',
    direction: 'inbound',
    threadId: 'th_race',
    userId: 'u_race',
    text: 'Em hỏi thủ tục nhập khẩu',
    messageId: 'm_race_in_1',
  });

  await waitFor(() => waitEntered);
  assert.ok(observedDelay >= 3000 && observedDelay <= 8000, `delay ngoài [3000, 8000]: ${observedDelay}`);

  const ownerRes = await postJson(`${bridgeUrl}/api/bridge/session-event`, {
    accountId: 'nick_zalo_1',
    platform: 'zalo_personal',
    direction: 'outbound',
    threadId: 'th_race',
    text: 'Anh Thắng đang trực tiếp tư vấn em nhé',
    messageId: 'm_owner_race',
  });
  assert.equal(ownerRes.status, 200);
  assert.equal(ownerRes.data.action, 'owner-echo');

  releaseWait();
  const inDone = await inboundPromise;
  assert.equal(inDone.status, 200);

  const chatId = 'zalo_personal:nick_zalo_1:th_race';
  await waitFor(() => handoff.stateOf(chatId) === 'human');
  assert.equal(handoff.stateOf(chatId), 'human');

  const pulled = await getJson(`${bridgeUrl}/api/bridge/outbox/pull?platform=zalo_personal&accountId=nick_zalo_1`);
  assert.equal(pulled.data.items.length, 0);
  assert.equal(store.messages.recent(chatId, 10).filter((m) => m.speaker === 'bot').length, 0);

  // Khách nhắn tiếp sau khi chủ gõ tay -> bị chặn ngay tại cầu nối, 0 tin bot
  const followUp = await postJson(`${bridgeUrl}/api/bridge/session-event`, {
    accountId: 'nick_zalo_1',
    platform: 'zalo_personal',
    direction: 'inbound',
    threadId: 'th_race',
    userId: 'u_race',
    text: 'Dạ em gửi packing list ạ',
    messageId: 'm_race_in_2',
  });
  assert.equal(followUp.data.action, 'ignored-owner-active');
  assert.equal((await getJson(`${bridgeUrl}/api/bridge/outbox/pull?platform=zalo_personal&accountId=nick_zalo_1`)).data.items.length, 0);
});

test('T1402: 9. POST /api/bridge/release trả phòng về bot và hoạt động lại bình thường', async (t) => {
  const { bridgeUrl, handoff } = await setupClosedLoop(t);
  const chatId = 'zalo_personal:nick_zalo_1:th_rel';

  await postJson(`${bridgeUrl}/api/bridge/session-event`, {
    accountId: 'nick_zalo_1',
    platform: 'zalo_personal',
    direction: 'outbound',
    threadId: 'th_rel',
    text: 'Chủ tạm giữ phòng',
    messageId: 'm_rel_owner',
  });
  await waitFor(() => handoff.stateOf(chatId) === 'human');

  const relRes = await postJson(`${bridgeUrl}/api/bridge/release`, {
    accountId: 'nick_zalo_1',
    platform: 'zalo_personal',
    threadId: 'th_rel',
  });
  assert.equal(relRes.status, 200);
  assert.equal(relRes.data.released, true);
  handoff.toBot(chatId, 'nv1');

  const inAfter = await postJson(`${bridgeUrl}/api/bridge/session-event`, {
    accountId: 'nick_zalo_1',
    platform: 'zalo_personal',
    direction: 'inbound',
    threadId: 'th_rel',
    userId: 'u_rel',
    text: 'Bot ơi trả lời giúp anh',
    messageId: 'm_rel_in',
  });
  assert.equal(inAfter.data.action, 'forwarded');

  const pulled = await waitFor(async () => {
    const r = await getJson(`${bridgeUrl}/api/bridge/outbox/pull?platform=zalo_personal&accountId=nick_zalo_1`);
    return r.data.items.length ? r.data.items : null;
  });
  assert.equal(pulled.length, 1);
  assert.match(pulled[0].text, /Bot đáp: Bot ơi trả lời giúp anh/);
});

test('T1402: 10. Trần tốc độ 6 tin/phút & 60 tin/giờ qua POST /api/bridge/deliver', async (t) => {
  let nowMs = 1_000_000;
  const app = createPersonalBridgeServer({
    secret: SECRET,
    wait: noWait,
    now: () => nowMs,
    accounts: [{ accountId: 'nick_rate', platform: 'zalo_personal' }],
  });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const url = `http://127.0.0.1:${app.server.address().port}`;

  // 6 tin trong cùng phút đầu -> qua cả 6
  for (let i = 1; i <= 6; i++) {
    const r = await postJson(`${url}/api/bridge/deliver`, {
      accountId: 'nick_rate',
      platform: 'zalo_personal',
      threadId: 'th_rate',
      text: `Tin ${i}`,
      idemKey: `rk_${i}`,
    });
    assert.equal(r.data.sent, true);
  }
  const blockedMin = await postJson(`${url}/api/bridge/deliver`, {
    accountId: 'nick_rate',
    platform: 'zalo_personal',
    threadId: 'th_rate',
    text: 'Tin 7',
    idemKey: 'rk_7',
  });
  assert.equal(blockedMin.data.sent, false);
  assert.equal(blockedMin.data.reason, 'rate-limited');

  // Sang các phút tiếp theo cho đủ 60 tin/giờ -> tin 61 trong giờ bị chặn
  for (let batch = 1; batch < 10; batch++) {
    nowMs += 61_000;
    for (let i = 1; i <= 6; i++) {
      const r = await postJson(`${url}/api/bridge/deliver`, {
        accountId: 'nick_rate',
        platform: 'zalo_personal',
        threadId: 'th_rate',
        text: `Tin ${batch}_${i}`,
        idemKey: `rk_${batch}_${i}`,
      });
      assert.equal(r.data.sent, true);
    }
  }
  nowMs += 61_000;
  const blockedHour = await postJson(`${url}/api/bridge/deliver`, {
    accountId: 'nick_rate',
    platform: 'zalo_personal',
    threadId: 'th_rate',
    text: 'Tin 61',
    idemKey: 'rk_61',
  });
  assert.equal(blockedHour.data.sent, false);
  assert.equal(blockedHour.data.reason, 'rate-limited');
});

test('T1402: 11. Echo tin do chính cầu nối phát (bridgeSentIds) bị bỏ qua, không khóa phòng sang human', async (t) => {
  const { bridgeUrl, handoff } = await setupClosedLoop(t);

  await postJson(`${bridgeUrl}/api/bridge/session-event`, {
    accountId: 'nick_zalo_1',
    platform: 'zalo_personal',
    direction: 'inbound',
    threadId: 'th_echo_self',
    userId: 'u_es',
    text: 'Chào bạn',
    messageId: 'mes_1',
  });
  const pulled = await waitFor(async () => {
    const r = await getJson(`${bridgeUrl}/api/bridge/outbox/pull?platform=zalo_personal&accountId=nick_zalo_1`);
    return r.data.items.length ? r.data.items : null;
  });

  const selfEcho = await postJson(`${bridgeUrl}/api/bridge/session-event`, {
    accountId: 'nick_zalo_1',
    platform: 'zalo_personal',
    direction: 'outbound',
    threadId: 'th_echo_self',
    text: pulled[0].text,
    messageId: pulled[0].messageId,
  });
  assert.equal(selfEcho.data.action, 'ignored-bridge-echo');
  assert.equal(handoff.stateOf('zalo_personal:nick_zalo_1:th_echo_self'), 'bot');
});

test('T1402: 12. debouncer gom tin qua beforeEngine; isEcho bỏ qua debouncer & beforeEngine để chuyển human ngay', async (t) => {
  const beforeCalls = [];
  const debouncer = createDebouncer({ windowMs: 60 });
  const { bridgeUrl, handoff } = await setupClosedLoop(t, {
    debouncer,
    beforeEngine: async (chatId, merged) => {
      beforeCalls.push({ chatId, text: merged.text });
    },
  });

  await postJson(`${bridgeUrl}/api/bridge/session-event`, {
    accountId: 'nick_zalo_1',
    platform: 'zalo_personal',
    direction: 'inbound',
    threadId: 'th_deb',
    userId: 'u_deb',
    text: 'Báo giá 20kg',
    messageId: 'm_deb_1',
  });
  await postJson(`${bridgeUrl}/api/bridge/session-event`, {
    accountId: 'nick_zalo_1',
    platform: 'zalo_personal',
    direction: 'inbound',
    threadId: 'th_deb',
    userId: 'u_deb',
    text: 'tuyến Quảng Châu',
    messageId: 'm_deb_2',
  });

  await waitFor(() => (beforeCalls.length === 1 ? beforeCalls : null));
  assert.equal(beforeCalls[0].chatId, 'zalo_personal:nick_zalo_1:th_deb');
  assert.equal(beforeCalls[0].text, 'Báo giá 20kg\ntuyến Quảng Châu');

  const pulled = await waitFor(async () => {
    const r = await getJson(`${bridgeUrl}/api/bridge/outbox/pull?platform=zalo_personal&accountId=nick_zalo_1`);
    return r.data.items.length ? r.data.items : null;
  });
  assert.equal(pulled.length, 1);

  // Echo đi thẳng runTask -> engine.process, không qua debouncer hay beforeEngine
  await postJson(`${bridgeUrl}/api/bridge/session-event`, {
    accountId: 'nick_zalo_1',
    platform: 'zalo_personal',
    direction: 'outbound',
    threadId: 'th_deb',
    text: 'Để anh xử lý ca này',
    messageId: 'm_deb_owner',
  });
  await waitFor(() => handoff.stateOf('zalo_personal:nick_zalo_1:th_deb') === 'human');
  assert.equal(beforeCalls.length, 1);
  assert.equal(debouncer.pendingCount(), 0);
});

test('T1402: 13. Giới hạn outboxLimit, pull?limit, ack nhiều id và GET /api/bridge/stats', async (t) => {
  const { bridgeUrl } = await setupClosedLoop(t, { outboxLimit: 3 });

  for (let i = 1; i <= 5; i++) {
    const r = await postJson(`${bridgeUrl}/api/bridge/deliver`, {
      accountId: 'nick_zalo_1',
      platform: 'zalo_personal',
      threadId: 'th_ob',
      text: `Tin ${i}`,
      idemKey: `obk_${i}`,
    });
    assert.equal(r.data.sent, true);
  }

  const p2 = await getJson(`${bridgeUrl}/api/bridge/outbox/pull?platform=zalo_personal&accountId=nick_zalo_1&limit=2`);
  assert.equal(p2.data.items.length, 2);
  const pAll = await getJson(`${bridgeUrl}/api/bridge/outbox/pull?platform=zalo_personal&accountId=nick_zalo_1`);
  assert.equal(pAll.data.items.length, 3);
  assert.deepEqual(pAll.data.items.map((x) => x.text), ['Tin 3', 'Tin 4', 'Tin 5']);

  const ackMany = await postJson(`${bridgeUrl}/api/bridge/outbox/ack`, {
    accountId: 'nick_zalo_1',
    platform: 'zalo_personal',
    ids: [pAll.data.items[0].id, pAll.data.items[1].id],
  });
  assert.equal(ackMany.data.ackedCount, 2);
  assert.equal(ackMany.data.remaining, 1);

  const statsRes = await getJson(`${bridgeUrl}/api/bridge/stats?platform=zalo_personal&accountId=nick_zalo_1`);
  assert.equal(statsRes.status, 200);
  assert.equal(statsRes.data.accounts.length, 1);
  assert.equal(statsRes.data.accounts[0].sentLastMinute, 5);
});

test('T1402: 14. Điều I, VI & IX — giới hạn số dòng, 0 .sendText/.sendVoice, 0 dep ngoài, che bí mật & SĐT trong log lỗi', async (t) => {
  const gwSrc = readFileSync(join(process.cwd(), 'core/personal-bridge-gateway.js'), 'utf8');
  const srvSrc = readFileSync(join(process.cwd(), 'services/personal-bridge/server.js'), 'utf8');

  const gwLines = gwSrc.split('\n').length;
  const srvLines = srvSrc.split('\n').length;
  assert.ok(gwLines < 180, `core/personal-bridge-gateway.js đang ${gwLines} dòng (phải < 180)`);
  assert.ok(srvLines < 240, `services/personal-bridge/server.js đang ${srvLines} dòng (phải < 240)`);

  for (const [name, src] of [['gateway', gwSrc], ['server', srvSrc]]) {
    assert.equal(/\.sendText\s*\(/.test(src), false, `${name} không được gọi .sendText(`);
    assert.equal(/\.sendVoice\s*\(/.test(src), false, `${name} không được gọi .sendVoice(`);
    const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    for (const spec of imports) {
      assert.ok(spec.startsWith('node:') || spec.startsWith('.'), `${name} có dependency ngoài: ${spec}`);
    }
  }

  const logged = [];
  const logCapture = { error: (...a) => logged.push(a.join(' ')) };
  const app = createPersonalBridgeServer({
    secret: SECRET,
    wait: noWait,
    log: logCapture,
    accounts: [{
      accountId: 'nick_err',
      platform: 'zalo_personal',
      forwardToCore: async () => { throw new Error('Bearer secretToken1234567890 SĐT 0912345678'); },
    }],
  });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const url = `http://127.0.0.1:${app.server.address().port}`;

  const errRes = await postJson(`${url}/api/bridge/session-event`, {
    accountId: 'nick_err',
    platform: 'zalo_personal',
    direction: 'inbound',
    threadId: 'th_err',
    userId: 'u_err',
    text: 'Test error redaction',
    messageId: 'm_err_1',
  });
  assert.equal(errRes.status, 500);
  assert.equal(logged.length, 1);
  assert.equal(logged[0].includes('secretToken1234567890'), false);
  assert.equal(logged[0].includes('0912345678'), false);
});
