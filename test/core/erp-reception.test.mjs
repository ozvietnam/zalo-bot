// Kiểm thử T1208: API Bàn Lễ Tân Đa Kênh cho erp-xnk (core/erp-reception.js, TDD đỏ-trước).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openStore } from '../../core/store.js';
import { createGate } from '../../core/gate.js';
import { createHandoff, HUMAN_IDLE_MS, TICKET_FORWARD_MS } from '../../core/handoff.js';
import { createRegistry } from '../../core/registry.js';
import { createEngine } from '../../core/engine.js';
import { createIdentityStitch } from '../../core/identity-stitch.js';
import { createErpReceptionHandler } from '../../core/erp-reception.js';
import { fakeChannel, fakeClock, fakeMcp } from '../helpers/fakes.mjs';

const TOKEN = 'test-erp-reception-token-012';
const FAKE_PHONE = '0912345678';
const silent = { info() {}, warn() {}, error() {}, log() {} };

async function startReception(t, opts = {}) {
  const store = opts.store ?? openStore(':memory:');
  if (!opts.store) t.after(() => store.close());
  const clock = opts.clock ?? fakeClock('2026-12-03T03:00:00.000Z');
  const channel = opts.channel ?? fakeChannel();
  const gate = opts.gate ?? createGate({ store, channel, now: clock.now, log: () => {} });
  const config = opts.config ?? { staffChatId: 'STAFF_GRP', staffUsers: new Set(['nv-01']) };
  const handoff = opts.handoff ?? createHandoff({ store, gate, config, now: clock.now });
  const identityStitch = opts.identityStitch ?? null;

  const handler = createErpReceptionHandler({
    adminToken: opts.adminToken !== undefined ? opts.adminToken : TOKEN,
    store,
    handoff,
    gate,
    identityStitch,
    maxBodyBytes: opts.maxBodyBytes ?? 64_000,
    now: clock.now,
    log: silent,
  });

  const server = createServer((req, res) => handler(req, res));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    handler.closeStreams?.();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  });

  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, store, clock, channel, gate, handoff, handler, config };
}

function authHeaders(extra = {}) {
  return { authorization: `Bearer ${TOKEN}`, ...extra };
}

async function apiJson(base, path, { method = 'GET', headers = {}, body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(3000),
  });
  const data = await res.json();
  return { status: res.status, headers: res.headers, data };
}

test('T1208: fail-closed trả 503 reception-not-configured khi thiếu adminToken', async (t) => {
  const { base } = await startReception(t, { adminToken: '' });
  const r1 = await apiJson(base, '/api/staff/convs', { headers: authHeaders() });
  assert.equal(r1.status, 503);
  assert.deepEqual(r1.data, { ok: false, error: 'reception-not-configured' });

  const r2 = await apiJson(base, '/api/staff/convs/c1/state', {
    method: 'POST',
    headers: authHeaders({ 'x-staff-id': 'nv-01' }),
    body: { action: 'claim' },
  });
  assert.equal(r2.status, 503);
  assert.equal(r2.data.error, 'reception-not-configured');
});

test('T1208: trả 401 unauthorized khi thiếu hoặc sai Bearer token, và 404 route lạ khi đúng token', async (t) => {
  const { base } = await startReception(t);

  const noAuth = await apiJson(base, '/api/staff/convs');
  assert.equal(noAuth.status, 401);
  assert.deepEqual(noAuth.data, { ok: false, error: 'unauthorized' });

  const basic = await apiJson(base, '/api/staff/convs', { headers: { authorization: `Basic ${TOKEN}` } });
  assert.equal(basic.status, 401);

  const wrongLen = await apiJson(base, '/api/staff/convs', { headers: { authorization: 'Bearer short' } });
  assert.equal(wrongLen.status, 401);

  const wrongSameLen = await apiJson(base, '/api/staff/convs', {
    headers: { authorization: `Bearer ${'x'.repeat(TOKEN.length)}` },
  });
  assert.equal(wrongSameLen.status, 401);

  const notFound = await apiJson(base, '/api/staff/unknown', { headers: authHeaders() });
  assert.equal(notFound.status, 404);
});

test('T1208: route ghi bắt buộc X-Staff-Id (400) và từ chối body sai/thiếu trường/quá giới hạn', async (t) => {
  const { base } = await startReception(t, { maxBodyBytes: 64 });

  const noStaffState = await apiJson(base, '/api/staff/convs/c1/state', {
    method: 'POST',
    headers: authHeaders(),
    body: { action: 'claim' },
  });
  assert.equal(noStaffState.status, 400);
  assert.equal(noStaffState.data.error, 'missing-staff-id');

  const blankStaffReply = await apiJson(base, '/api/staff/convs/c1/reply', {
    method: 'POST',
    headers: authHeaders({ 'x-staff-id': '   ' }),
    body: { text: 'chào', idemKey: 'k1' },
  });
  assert.equal(blankStaffReply.status, 400);
  assert.equal(blankStaffReply.data.error, 'missing-staff-id');

  const badAction = await apiJson(base, '/api/staff/convs/c1/state', {
    method: 'POST',
    headers: authHeaders({ 'x-staff-id': 'nv-01' }),
    body: { action: 'delete-all' },
  });
  assert.equal(badAction.status, 400);

  const badJson = await apiJson(base, '/api/staff/convs/c1/state', {
    method: 'POST',
    headers: authHeaders({ 'x-staff-id': 'nv-01' }),
    body: '{bad-json',
  });
  assert.equal(badJson.status, 400);

  const missingText = await apiJson(base, '/api/staff/convs/c1/reply', {
    method: 'POST',
    headers: authHeaders({ 'x-staff-id': 'nv-01' }),
    body: { text: '  ', idemKey: 'k1' },
  });
  assert.equal(missingText.status, 400);

  const missingIdem = await apiJson(base, '/api/staff/convs/c1/reply', {
    method: 'POST',
    headers: authHeaders({ 'x-staff-id': 'nv-01' }),
    body: { text: 'hello' },
  });
  assert.equal(missingIdem.status, 400);

  const tooBig = await apiJson(base, '/api/staff/convs/c1/reply', {
    method: 'POST',
    headers: authHeaders({ 'x-staff-id': 'nv-01' }),
    body: { text: 'a'.repeat(120), idemKey: 'k-big' },
  });
  assert.equal(tooBig.status, 413);
});

test('T1208: store.listConvs sắp thứ tự mới nhất trước và handler rơi an toàn [] khi store thiếu listConvs', async (t) => {
  const { base, store, clock } = await startReception(t);
  store.convs.upsertSeen('zb_old', 'zb_old', 'u1', 'Cũ', '2026-12-03T01:00:00.000Z');
  store.convs.upsertSeen('web:vis_new', 'web:vis_new', 'visitor:vis_new', 'Mới', '2026-12-03T02:30:00.000Z');
  store.convs.setState('fb:state_only', 'fb:state_only', 'human', 'nv-01', 'test', '2026-12-03T02:00:00.000Z');

  assert.deepEqual(store.listConvs(10).map((r) => r.conv_id), ['web:vis_new', 'fb:state_only', 'zb_old']);

  const r = await apiJson(base, '/api/staff/convs', { headers: authHeaders() });
  assert.equal(r.status, 200);
  assert.equal(r.data.ok, true);
  assert.equal(r.data.total, 3);
  assert.deepEqual(r.data.items.map((x) => x.convId), ['web:vis_new', 'fb:state_only', 'zb_old']);
  assert.deepEqual(r.data.items.map((x) => x.channel), ['web-chat', 'messenger', 'zalo-bot']);

  // Fallback khi store không có listConvs
  const minimalStore = {
    convs: { get: () => null },
    chats: { get: () => null },
    customers: { get: () => null },
    tickets: { openFor: () => null },
    messages: { recent: () => [] },
    audit: { add: () => {} },
  };
  const hFallback = createErpReceptionHandler({
    adminToken: TOKEN,
    store: minimalStore,
    handoff: { stateOf: () => 'bot' },
    gate: { send: async () => ({ decision: 'send' }) },
    now: clock.now,
    log: silent,
  });
  const srv = createServer((req, res) => hFallback(req, res));
  await new Promise((r0) => srv.listen(0, '127.0.0.1', r0));
  t.after(() => new Promise((r0) => srv.close(r0)));
  const fbRes = await apiJson(`http://127.0.0.1:${srv.address().port}`, '/api/staff/convs', { headers: authHeaders() });
  assert.equal(fbRes.status, 200);
  assert.deepEqual(fbRes.data, { ok: true, items: [], total: 0 });
});

test('T1208: GET /api/staff/convs suy đủ 4 mặt trận, lọc state/channel/q/limit và che SĐT + bí mật (Điều IX)', async (t) => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const clock = fakeClock('2026-12-03T03:00:00.000Z');
  const stitch = createIdentityStitch({ store, now: clock.now });
  t.after(() => stitch.close());

  const { base, handoff } = await startReception(t, { store, clock, identityStitch: stitch });
  const at = clock.now().toISOString();

  store.convs.upsertSeen('web:vis_01', 'web:vis_01', 'visitor:vis_01', 'Anh Minh', '2026-12-03T02:55:00.000Z');
  store.customers.upsert('web:vis_01', { chat_id: 'web:vis_01', display_name: 'Anh Minh', phone: FAKE_PHONE, turns: 2 }, at);
  store.messages.add({ conv_id: 'web:vis_01', chat_id: 'web:vis_01', speaker: 'khach', text: `Số em ${FAKE_PHONE} Bearer tokensecret123`, at });
  stitch.observeTurn({ convId: 'web:vis_01', channel: 'web-chat', displayName: 'Anh Minh', text: `số ${FAKE_PHONE}` });

  store.convs.upsertSeen('messenger:fb_02', 'messenger:fb_02', 'u_fb_2', 'Chị Lan', '2026-12-03T02:50:00.000Z');
  handoff.toHuman('messenger:fb_02', 'nv-01', 'can-tu-van');

  store.convs.upsertSeen('oa:oa_03', 'oa:oa_03', 'u_oa_3', 'Bác Hùng', '2026-12-03T02:45:00.000Z');
  handoff.block('oa:oa_03', 'nv-01', 'spam');

  store.convs.upsertSeen('zalo_personal:zp_04', 'zalo_personal:zp_04', 'u_zp_4', 'Cô Hoa', '2026-12-03T02:40:00.000Z');
  store.convs.upsertSeen('fb_personal:fp_05', 'fb_personal:fp_05', 'u_fp_5', 'Chú Nam', '2026-12-03T02:35:00.000Z');
  store.convs.upsertSeen('zb_06', 'zb_06', 'u_zb_6', 'Khách Zalo', '2026-12-03T02:30:00.000Z');
  store.convs.upsertSeen('fb:short_07', 'fb:short_07', 'u_fb_7', 'Anh Tùng', '2026-12-03T02:25:00.000Z');
  store.convs.upsertSeen('zalo-oa:long_08', 'zalo-oa:long_08', 'u_oa_8', 'Chị Đào', '2026-12-03T02:20:00.000Z');

  // Lọc tất cả & kiểm che SĐT + secret
  const all = await apiJson(base, '/api/staff/convs?state=all&limit=3', { headers: authHeaders() });
  assert.equal(all.status, 200);
  assert.equal(all.data.total, 8);
  assert.equal(all.data.items.length, 3);
  const serialized = JSON.stringify(all.data);
  assert.equal(serialized.includes(FAKE_PHONE), false, 'không được lộ SĐT thô trong danh sách');
  assert.equal(serialized.includes('tokensecret123'), false, 'không được lộ Bearer token trong preview');
  assert.equal(all.data.items[0].maskedPhone, '***');
  assert.equal('phone' in all.data.items[0], false);
  assert.match(all.data.items[0].lastMessagePreview, /\*\*\*/);

  // Tìm theo q = SĐT thô vẫn tìm ra được đúng khách nhưng đầu ra vẫn che
  const byPhone = await apiJson(base, `/api/staff/convs?q=${FAKE_PHONE}`, { headers: authHeaders() });
  assert.equal(byPhone.status, 200);
  assert.equal(byPhone.data.total, 1);
  assert.equal(byPhone.data.items[0].convId, 'web:vis_01');
  assert.equal(JSON.stringify(byPhone.data).includes(FAKE_PHONE), false);

  // Tìm theo tên không phân biệt hoa thường + lọc state + channel
  const byName = await apiJson(base, '/api/staff/convs?q=lan&state=human&channel=messenger', { headers: authHeaders() });
  assert.equal(byName.data.total, 1);
  assert.equal(byName.data.items[0].convId, 'messenger:fb_02');

  const blocked = await apiJson(base, '/api/staff/convs?state=blocked&channel=zalo-oa', { headers: authHeaders() });
  assert.equal(blocked.data.total, 1);
  assert.equal(blocked.data.items[0].convId, 'oa:oa_03');

  const zp = await apiJson(base, '/api/staff/convs?channel=zalo_personal', { headers: authHeaders() });
  assert.equal(zp.data.items[0].convId, 'zalo_personal:zp_04');
  const fp = await apiJson(base, '/api/staff/convs?channel=fb_personal', { headers: authHeaders() });
  assert.equal(fp.data.items[0].convId, 'fb_personal:fp_05');
  const fbShort = await apiJson(base, '/api/staff/convs?channel=messenger', { headers: authHeaders() });
  assert.deepEqual(fbShort.data.items.map((x) => x.convId), ['messenger:fb_02', 'fb:short_07']);
  const oaLong = await apiJson(base, '/api/staff/convs?channel=zalo-oa', { headers: authHeaders() });
  assert.deepEqual(oaLong.data.items.map((x) => x.convId), ['oa:oa_03', 'zalo-oa:long_08']);
});

test('T1208: GET /api/staff/convs tôn trọng idle timeout 2 giờ của handoff.stateOf', async (t) => {
  const { base, store, clock, handoff } = await startReception(t);
  store.convs.upsertSeen('web:vis_idle', 'web:vis_idle', 'visitor:vis_idle', 'Khách Lặng', clock.now().toISOString());
  handoff.toHuman('web:vis_idle', 'nv-01', 'erp-claim');

  const before = await apiJson(base, '/api/staff/convs?state=human', { headers: authHeaders() });
  assert.equal(before.data.total, 1);

  clock.advance(HUMAN_IDLE_MS + 1000);
  const afterHuman = await apiJson(base, '/api/staff/convs?state=human', { headers: authHeaders() });
  assert.equal(afterHuman.data.total, 0);

  const afterBot = await apiJson(base, '/api/staff/convs?state=bot', { headers: authHeaders() });
  assert.equal(afterBot.data.total, 1);
  assert.equal(afterBot.data.items[0].state, 'bot');
});

test('T1208: GET /api/staff/convs/:convId/messages giải mã convId có dấu ":" và ghép hồ sơ/phiếu/identity', async (t) => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const clock = fakeClock('2026-12-03T04:00:00.000Z');
  const stitch = createIdentityStitch({ store, now: clock.now });
  t.after(() => stitch.close());
  const { base, handoff } = await startReception(t, { store, clock, identityStitch: stitch });

  const convId = 'g1:u1';
  const at1 = '2026-12-03T04:00:00.000Z';
  const at2 = '2026-12-03T04:01:00.000Z';
  store.convs.upsertSeen(convId, 'g1', 'u1', 'Chị Thảo', at1);
  store.customers.upsert(convId, { chat_id: 'g1', display_name: 'Chị Thảo', phone: FAKE_PHONE, note: `Ghi chú ${FAKE_PHONE}`, labels: [{ nhan: 'co-sdt', nguon: 'auto', at: at1 }], turns: 2 }, at2);
  store.tickets.open(convId, 'g1', 'xin-nguoi', at1);
  handoff.toHuman(convId, 'nv-01', 'xin-nguoi');
  store.messages.add({ conv_id: convId, chat_id: 'g1', speaker: 'khach', speaker_id: 'u1', text: 'Tin 1', at: at1 });
  store.messages.add({ conv_id: convId, chat_id: 'g1', speaker: 'nhan-vien', speaker_id: 'nv-01', text: `Tin 2 ${FAKE_PHONE} Bearer hideMeSecret99`, at: at2 });
  stitch.observeTurn({ convId, channel: 'zalo-bot', displayName: 'Chị Thảo', text: `số ${FAKE_PHONE}` });

  const encoded = encodeURIComponent(convId);
  const res = await apiJson(base, `/api/staff/convs/${encoded}/messages?limit=1`, { headers: authHeaders() });
  assert.equal(res.status, 200);
  assert.equal(res.data.ok, true);
  assert.equal(res.data.convId, convId);
  assert.equal(res.data.state, 'human');
  assert.equal(res.data.ticket.status, 'open');
  assert.equal(res.data.customer.hasPhone, true);
  assert.equal(res.data.customer.maskedPhone, '***');
  assert.equal('phone' in res.data.customer, false);
  assert.equal(res.data.customer.note.includes(FAKE_PHONE), false);
  assert.equal(res.data.identity.hasPhone, true);
  assert.equal(res.data.messages.length, 1);
  assert.equal(res.data.messages[0].text.includes('Bearer ***'), true);
  assert.equal(res.data.messages[0].text.includes(FAKE_PHONE), false);
  assert.equal(JSON.stringify(res.data).includes(FAKE_PHONE), false);
});

test('T1208: POST .../state claim / release / block đồng bộ handoff và tickets', async (t) => {
  const { base, store, clock, handoff } = await startReception(t);
  const convId = 'web:vis_state_1';
  store.convs.upsertSeen(convId, convId, 'visitor:vis_state_1', 'Khách State', clock.now().toISOString());
  const tk = store.tickets.open(convId, convId, 'khach-xin-nguoi', clock.now().toISOString());
  assert.equal(tk.status, 'open');

  // Claim
  const rClaim = await apiJson(base, `/api/staff/convs/${encodeURIComponent(convId)}/state`, {
    method: 'POST',
    headers: authHeaders({ 'x-staff-id': 'nv-09', 'x-staff-name': encodeURIComponent('Hằng') }),
    body: { action: 'claim', reason: 'erp-nhan-phong' },
  });
  assert.equal(rClaim.status, 200);
  assert.deepEqual(rClaim.data, { ok: true, convId, state: 'human' });
  assert.equal(handoff.stateOf(convId), 'human');
  const claimedTk = store.tickets.openFor(convId);
  assert.equal(claimedTk.status, 'claimed');
  assert.equal(claimedTk.claimed_by, 'nv-09');
  assert.ok(claimedTk.claimed_at);

  // Release -> trả bot và đóng ticket
  clock.advance('5m');
  const rRelease = await apiJson(base, `/api/staff/convs/${encodeURIComponent(convId)}/state`, {
    method: 'POST',
    headers: authHeaders({ 'x-staff-id': 'nv-09' }),
    body: { action: 'release' },
  });
  assert.equal(rRelease.status, 200);
  assert.deepEqual(rRelease.data, { ok: true, convId, state: 'bot' });
  assert.equal(handoff.stateOf(convId), 'bot');
  assert.equal(store.tickets.openFor(convId), null);

  // Block
  const rBlock = await apiJson(base, `/api/staff/convs/${encodeURIComponent(convId)}/state`, {
    method: 'POST',
    headers: authHeaders({ 'x-staff-id': 'nv-09' }),
    body: { action: 'block', reason: 'spam-quang-cao' },
  });
  assert.equal(rBlock.status, 200);
  assert.deepEqual(rBlock.data, { ok: true, convId, state: 'blocked' });
  assert.equal(handoff.stateOf(convId), 'blocked');
});

test('T1208: POST .../reply đi qua duy nhất gate.send, ghi nhan-vien, chuyển human → tin khách kế bot im & chuyển phiếu Zalo song song', async (t) => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const clock = fakeClock('2026-12-03T03:00:00.000Z');
  const channel = fakeChannel();
  const config = { staffChatId: 'STAFF_GRP', staffUsers: new Set(['nv-01']) };
  const gate = createGate({ store, channel, now: clock.now, log: () => {} });
  const handoff = createHandoff({ store, gate, config, now: clock.now });
  const pack = {
    id: 'hs',
    ten: 'HS Test',
    version: '1',
    audience: 'public',
    priority: 50,
    match: () => true,
    async handle() { return { replies: [{ text: 'Bot không được nói khi human' }] }; },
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

  const { base } = await startReception(t, { store, clock, channel, gate, handoff, config });
  const convId = 'web:vis_reply_1';
  store.convs.upsertSeen(convId, convId, 'visitor:vis_reply_1', 'Khách Web', clock.now().toISOString());
  // Mở sẵn phiếu Zalo nhóm (chứng minh cơ chế song song phiếu nhóm Zalo không mất)
  await handoff.open(convId, 'tu-van-don', { chatId: convId });
  const sentBeforeReply = channel.sent.length; // 1 tin mở phiếu vào STAFF_GRP

  // 1. Nhân viên gõ trả lời từ Bàn Lễ Tân
  const r = await apiJson(base, `/api/staff/convs/${encodeURIComponent(convId)}/reply`, {
    method: 'POST',
    headers: authHeaders({ 'x-staff-id': 'nv-01', 'x-staff-name': 'Minh CSKH' }),
    body: { text: 'Chào anh, em Minh phụ trách đơn này ạ', idemKey: 'erp-msg-1' },
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.ok, true);
  assert.equal(r.data.decision, 'send');
  assert.ok(r.data.outboxId);
  assert.equal(r.data.state, 'human');

  // Kênh nhận đúng 1 tin mới tới chatId khách
  assert.equal(channel.sent.length, sentBeforeReply + 1);
  assert.deepEqual(channel.sent.at(-1), { chatId: convId, text: 'Chào anh, em Minh phụ trách đơn này ạ' });

  // Bảng messages ghi speaker = 'nhan-vien'
  const msgs = store.messages.recent(convId, 10);
  assert.equal(msgs.at(-1).speaker, 'nhan-vien');
  assert.equal(msgs.at(-1).speaker_id, 'nv-01');
  assert.equal(msgs.at(-1).text, 'Chào anh, em Minh phụ trách đơn này ạ');

  // 2. Khách nhắn tiếp sau cửa sổ gộp 5 phút -> bot IM 100% và chuyển tiếp phiếu vào nhóm Zalo song song
  clock.advance(TICKET_FORWARD_MS + 1000);
  const nextTurn = await engine.process({
    updateKey: 'upd-after-erp-reply',
    event: 'message.text.received',
    chatId: convId,
    userId: 'visitor:vis_reply_1',
    userName: 'Khách Web',
    chatType: 'PRIVATE',
    text: 'Cho anh xin báo giá container 40ft',
    channel: 'web-chat',
  });
  assert.equal(nextTurn.skipped, 'chat-human');
  // Không có tin bot nào gửi tới khách; tin mới nhất gửi đi là tin gộp vào STAFF_GRP
  assert.equal(channel.sent.some((m) => m.text.includes('Bot không được nói')), false);
  assert.equal(channel.sent.at(-1).chatId, 'STAFF_GRP');
  assert.match(channel.sent.at(-1).text, /container 40ft/);
});

test('T1208: POST .../reply chống gửi trùng theo idemKey và chỉ gọi touch khi phòng đã là human', async (t) => {
  const { base, store, clock, channel, handoff } = await startReception(t);
  const convId = 'zb_dup_1';
  store.convs.upsertSeen(convId, convId, 'u_dup_1', 'Khách Dup', clock.now().toISOString());

  // Lần 1: chuyển sang human
  const r1 = await apiJson(base, `/api/staff/convs/${convId}/reply`, {
    method: 'POST',
    headers: authHeaders({ 'x-staff-id': 'nv-02' }),
    body: { text: 'Tin một', idemKey: 'idem-same' },
  });
  assert.equal(r1.status, 200);
  assert.equal(r1.data.decision, 'send');
  assert.equal(channel.sent.length, 1);

  // Gửi trùng idemKey -> gate chặn gửi trùng, không gửi thêm lên kênh
  const rDup = await apiJson(base, `/api/staff/convs/${convId}/reply`, {
    method: 'POST',
    headers: authHeaders({ 'x-staff-id': 'nv-02' }),
    body: { text: 'Tin một', idemKey: 'idem-same' },
  });
  assert.equal(rDup.status, 200);
  assert.equal(rDup.data.ok, true);
  assert.equal(channel.sent.length, 1);

  // Lần 2 khi phòng đã ở human -> dùng touch (không ghi thêm audit state-change)
  clock.advance('90m');
  const r2 = await apiJson(base, `/api/staff/convs/${convId}/reply`, {
    method: 'POST',
    headers: authHeaders({ 'x-staff-id': 'nv-02' }),
    body: { text: 'Tin hai', idemKey: 'idem-second' },
  });
  assert.equal(r2.status, 200);
  assert.equal(r2.data.decision, 'send');
  assert.equal(channel.sent.length, 2);

  const audits = store.audit.byChat(convId, 50);
  const stateChanges = audits.filter((a) => a.type === 'state-change');
  const touches = audits.filter((a) => a.type === 'handoff-touch');
  assert.equal(stateChanges.length, 1);
  assert.ok(touches.length >= 1);

  // Kiểm touch đã gia hạn bộ đếm lặng 2h (trôi thêm 40 phút nữa tổng 130 phút từ lúc đầu nhưng mới 40 phút từ r2 -> vẫn human!)
  clock.advance('40m');
  assert.equal(handoff.stateOf(convId), 'human');
});

test('T1208: POST .../reply phòng nhóm dùng đúng chat_id của nhóm khi gửi qua gate.send', async (t) => {
  const { base, store, clock, channel, handoff } = await startReception(t);
  const convId = 'grp_100:user_9';
  store.convs.upsertSeen(convId, 'grp_100', 'user_9', 'Anh Đức', clock.now().toISOString());

  const r = await apiJson(base, `/api/staff/convs/${encodeURIComponent(convId)}/reply`, {
    method: 'POST',
    headers: authHeaders({ 'x-staff-id': 'nv-05' }),
    body: { text: '@Anh Đức Em gửi báo giá nhóm ạ', idemKey: 'grp-reply-1' },
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.decision, 'send');
  assert.equal(r.data.state, 'human');
  assert.deepEqual(channel.sent, [{ chatId: 'grp_100', text: '@Anh Đức Em gửi báo giá nhóm ạ' }]);
  assert.equal(handoff.stateOf(convId), 'human');
});

test('T1208: GET /api/staff/stream phát SSE real-time cho state-change và staff-reply và đóng sạch', async (t) => {
  const { base, store, clock, handler } = await startReception(t);
  const convId = 'web:vis_sse_1';
  store.convs.upsertSeen(convId, convId, 'visitor:vis_sse_1', 'Khách SSE', clock.now().toISOString());

  const ac = new AbortController();
  t.after(() => ac.abort());
  const sseRes = await fetch(`${base}/api/staff/stream`, {
    headers: authHeaders(),
    signal: ac.signal,
  });
  assert.equal(sseRes.status, 200);
  assert.match(sseRes.headers.get('content-type'), /text\/event-stream/);
  assert.match(sseRes.headers.get('cache-control'), /no-cache/);

  const reader = sseRes.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  async function readUntil(pred) {
    const deadline = Date.now() + 3000;
    while (!pred(buf)) {
      if (Date.now() > deadline) throw new Error(`SSE timeout, received:\n${buf}`);
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
    }
    return buf;
  }

  await readUntil((s) => s.includes(': connected'));

  await apiJson(base, `/api/staff/convs/${encodeURIComponent(convId)}/state`, {
    method: 'POST',
    headers: authHeaders({ 'x-staff-id': 'nv-03' }),
    body: { action: 'claim', reason: 'test-sse' },
  });
  await readUntil((s) => s.includes('"type":"state-change"'));

  await apiJson(base, `/api/staff/convs/${encodeURIComponent(convId)}/reply`, {
    method: 'POST',
    headers: authHeaders({ 'x-staff-id': 'nv-03' }),
    body: { text: 'Phản hồi SSE', idemKey: 'sse-1' },
  });
  await readUntil((s) => s.includes('"type":"staff-reply"'));

  const events = buf
    .split('\n\n')
    .map((b) => b.trim())
    .filter((b) => b.startsWith('data: '))
    .map((b) => JSON.parse(b.slice(6)));
  assert.equal(events[0].type, 'state-change');
  assert.equal(events[0].convId, convId);
  assert.equal(events[0].state, 'human');
  assert.equal(events[1].type, 'staff-reply');
  assert.equal(events[1].convId, convId);
  assert.equal(events[1].by, 'nv-03');

  handler.closeStreams();
  await reader.cancel();
});

test('T1208: tuân thủ Điều VI (< 260 dòng, 0 dependency) & Điều I (0 gọi .sendText/.sendVoice) & Điều IX', () => {
  const src = readFileSync(join(process.cwd(), 'core/erp-reception.js'), 'utf8');
  const lines = (src.match(/\n/g) || []).length;
  assert.ok(lines < 260, `core/erp-reception.js đang ${lines} dòng (phải < 260)`);
  assert.equal(/\.sendText\(/.test(src), false, 'không được có .sendText(');
  assert.equal(/\.sendVoice\(/.test(src), false, 'không được có .sendVoice(');
  assert.equal(/\b192\.168\./.test(src), false, 'không được chứa IP nội bộ');
});
