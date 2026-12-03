// Kiểm thử hợp đồng T1207: Cầu nối tách rời cho Nick Zalo & Facebook chính chủ (TDD đỏ-trước).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createPersonalBridge } from '../../services/personal-bridge/index.js';
import { openStore } from '../../core/store.js';
import { createHumanDetector } from '../../core/human-detector.js';
import { createGate } from '../../core/gate.js';
import { createHandoff } from '../../core/handoff.js';
import { createRegistry } from '../../core/registry.js';
import { createEngine } from '../../core/engine.js';
import { fakeChannel, fakeClock, fakeMcp } from '../helpers/fakes.mjs';

const silent = { info() {}, warn() {}, error() {}, log() {} };
const noWait = async () => {};

test('T1207: 1. excludedUsers chặn cả inbound và outbound theo userId/threadId, 0 gọi forwardToCore', async () => {
  const forwarded = [];
  const sent = [];
  const bridge = createPersonalBridge({
    accountId: 'nick_01',
    excludedUsers: ['uid_gia_dinh', 'thread_sep'],
    forwardToCore: async (u) => { forwarded.push(u); },
    sendViaSession: async (p) => { sent.push(p); return { messageId: 'b1' }; },
    wait: noWait,
  });

  const r1 = await bridge.handleSessionEvent({
    direction: 'inbound',
    threadId: 'th_bat_ky',
    userId: 'uid_gia_dinh',
    text: 'Tối về ăn cơm nhé',
    messageId: 'm_priv_1',
  });
  const r2 = await bridge.handleSessionEvent({
    direction: 'outbound',
    threadId: 'thread_sep',
    userId: 'owner',
    text: 'Dạ vâng anh',
    messageId: 'm_priv_2',
  });
  const r3 = await bridge.deliverOutbound({
    threadId: 'thread_sep',
    text: 'Tin bot không được gửi',
    idemKey: 'k_priv_1',
  });

  assert.deepEqual(r1, { action: 'ignored-private' });
  assert.deepEqual(r2, { action: 'ignored-private' });
  assert.deepEqual(r3, { sent: false, reason: 'excluded-private' });
  assert.equal(forwarded.length, 0);
  assert.equal(sent.length, 0);
});

test('T1207: 2. excludedUsers chuẩn hóa SĐT đa định dạng (0912345678, +84, 84, dấu chấm/cách)', async () => {
  const forwarded = [];
  const bridge = createPersonalBridge({
    accountId: 'nick_01',
    excludedUsers: ['0912345678'],
    forwardToCore: async (u) => { forwarded.push(u); },
    sendViaSession: async () => ({ messageId: 'b1' }),
    wait: noWait,
  });

  for (const [idx, phone] of ['+84 912 345 678', '84912345678', '0912.345.678', '0084912345678'].entries()) {
    const res = await bridge.handleSessionEvent({
      direction: 'inbound',
      threadId: `th_p_${idx}`,
      userId: `uid_${idx}`,
      phone,
      text: 'Tin riêng tư',
      messageId: `mp_${idx}`,
    });
    assert.deepEqual(res, { action: 'ignored-private' });
  }

  const outRes = await bridge.deliverOutbound({
    threadId: '+84 912 345 678',
    text: 'Không được gửi vào số loại trừ',
    idemKey: 'k_phone_1',
  });
  assert.deepEqual(outRes, { sent: false, reason: 'excluded-private' });

  const intlConfigBridge = createPersonalBridge({
    accountId: 'nick_01b',
    excludedUsers: ['+84 912 345 678'],
    forwardToCore: async (u) => { forwarded.push(u); },
    sendViaSession: async () => ({ messageId: 'b2' }),
    wait: noWait,
  });
  assert.deepEqual(await intlConfigBridge.deliverOutbound({
    threadId: '0912.345.678',
    text: 'Không gửi',
    idemKey: 'k_phone_2',
  }), { sent: false, reason: 'excluded-private' });
  assert.equal(forwarded.length, 0);
});

test('T1207: 3. Inbound chữ & ảnh chuẩn hóa đúng hợp đồng Update (chatType PRIVATE, hỗ trợ zalo_personal & fb_personal)', async () => {
  const forwarded = [];
  const zaloBridge = createPersonalBridge({
    accountId: 'sale_zalo_01',
    platform: 'zalo_personal',
    forwardToCore: async (u) => { forwarded.push(u); return { handled: 'hs' }; },
  });

  await zaloBridge.handleSessionEvent({
    direction: 'inbound',
    threadId: 'th_khach_1',
    userId: 'u_khach_1',
    userName: 'Anh Nam',
    text: 'Báo giá cước 100kg hàng nhựa',
    messageId: 'msg_z_1',
  });
  await zaloBridge.handleSessionEvent({
    direction: 'inbound',
    threadId: 'th_khach_1',
    userId: 'u_khach_1',
    userName: 'Anh Nam',
    photoUrl: 'https://cdn.example.test/bom.jpg',
    caption: 'máy bơm 3kW',
    messageId: 'msg_z_2',
  });

  const fbBridge = createPersonalBridge({
    accountId: 'sale_fb_01',
    platform: 'fb_personal',
    forwardToCore: async (u) => { forwarded.push(u); return { handled: 'hs' }; },
  });
  await fbBridge.handleSessionEvent({
    direction: 'inbound',
    threadId: 'th_fb_9',
    userId: 'u_fb_9',
    userName: 'Chị Lan',
    text: 'Hỏi mã HS van bi',
    messageId: 'msg_fb_1',
  });

  assert.equal(forwarded.length, 3);
  assert.equal(forwarded[0].event, 'message.text.received');
  assert.equal(forwarded[0].chatId, 'zalo_personal:sale_zalo_01:th_khach_1');
  assert.equal(forwarded[0].userId, 'u_khach_1');
  assert.equal(forwarded[0].userName, 'Anh Nam');
  assert.equal(forwarded[0].chatType, 'PRIVATE');
  assert.equal(forwarded[0].text, 'Báo giá cước 100kg hàng nhựa');
  assert.equal(forwarded[0].messageId, 'msg_z_1');
  assert.equal(forwarded[0].updateKey, 'zalo_personal:sale_zalo_01:msg_z_1');
  assert.equal(forwarded[0].isEcho, false);

  assert.equal(forwarded[1].event, 'message.photo.received');
  assert.equal(forwarded[1].photoUrl, 'https://cdn.example.test/bom.jpg');
  assert.equal(forwarded[1].caption, 'máy bơm 3kW');

  assert.equal(forwarded[2].chatId, 'fb_personal:sale_fb_01:th_fb_9');
  assert.equal(forwarded[2].updateKey, 'fb_personal:sale_fb_01:msg_fb_1');
});

test('T1207: 4. Chủ nick gõ tay phát isEcho: true, khóa phòng ownerActive và chặn cả inbound lẫn outbound', async () => {
  const forwarded = [];
  const sent = [];
  const bridge = createPersonalBridge({
    accountId: 'nick_02',
    platform: 'zalo_personal',
    forwardToCore: async (u) => { forwarded.push(u); },
    sendViaSession: async (p) => { sent.push(p); return { messageId: 'b_never' }; },
    wait: noWait,
  });

  const echoRes = await bridge.handleSessionEvent({
    direction: 'outbound',
    threadId: 'th_khach_2',
    text: 'Để anh kiểm tra cước cho em nhé',
    messageId: 'owner_m_1',
  });

  assert.equal(echoRes.action, 'owner-echo');
  assert.equal(forwarded.length, 1);
  assert.equal(forwarded[0].event, 'message.echo');
  assert.equal(forwarded[0].isEcho, true);
  assert.equal(forwarded[0].chatId, 'zalo_personal:nick_02:th_khach_2');
  assert.equal(forwarded[0].userId, 'owner:nick_02');
  assert.equal(forwarded[0].chatType, 'PRIVATE');
  assert.equal(forwarded[0].text, 'Để anh kiểm tra cước cho em nhé');
  assert.equal(forwarded[0].messageId, 'owner_m_1');
  assert.equal(forwarded[0].updateKey, 'zalo_personal:echo:nick_02:owner_m_1');

  const inBlocked = await bridge.handleSessionEvent({
    direction: 'inbound',
    threadId: 'th_khach_2',
    userId: 'u_khach_2',
    text: 'Dạ vâng anh',
    messageId: 'in_after_owner',
  });
  const outBlocked = await bridge.deliverOutbound({
    threadId: 'th_khach_2',
    text: 'Bot không được chen ngang',
    idemKey: 'idem_after_owner',
  });

  assert.equal(inBlocked.action, 'ignored-owner-active');
  assert.equal(forwarded.length, 1);
  assert.deepEqual(outBlocked, { sent: false, reason: 'owner-active' });
  assert.equal(sent.length, 0);
});

test('T1207: 5. Tích hợp core/human-detector.js & core/engine.js — chủ gõ tay chuyển phòng sang human và bot im 0 tin', async () => {
  const store = openStore(':memory:');
  const clock = fakeClock('2026-12-03T03:00:00.000Z');
  const channel = fakeChannel();
  const config = { staffChatId: 'STAFF_1', staffUsers: new Set(['nv1']), botNames: ['Bot OZ'] };
  const gate = createGate({ store, channel, now: clock.now });
  const handoff = createHandoff({ store, gate, config, now: clock.now });
  const detector = createHumanDetector({ store, config, now: clock.now });
  const pack = {
    id: 'bridge-test',
    ten: 'Bridge Test',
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

  const bridge = createPersonalBridge({
    accountId: 'nick_e2e',
    platform: 'fb_personal',
    forwardToCore: (u) => engine.process(u),
    sendViaSession: async () => ({ messageId: 'sess_1' }),
    wait: noWait,
  });

  // 1. Khách nhắn mới -> engine nhận đúng Update chữ và trả lời qua gate
  const r1 = await bridge.handleSessionEvent({
    direction: 'inbound',
    threadId: 'th_e2e',
    userId: 'u_e2e',
    userName: 'Anh Bình',
    text: 'Hỏi mã HS máy bơm nước',
    messageId: 'm_e2e_1',
  });
  assert.equal(r1.coreResult.handled, 'bridge-test');
  assert.equal(channel.sent.length, 1);
  assert.match(channel.sent[0].text, /Bot đáp: Hỏi mã HS máy bơm nước/);

  // 2. Chủ nick gõ tay -> bridge phát echo -> detector nhận ra người -> engine chuyển human, 0 tin mới
  const r2 = await bridge.handleSessionEvent({
    direction: 'outbound',
    threadId: 'th_e2e',
    text: 'Chào anh Bình, em là Thắng hỗ trợ trực tiếp nhé',
    messageId: 'm_owner_e2e',
  });
  assert.equal(detector.isHumanReply(r2.update), true);
  assert.equal(r2.coreResult.handled, 'human-echo-detected');
  assert.equal(handoff.stateOf('fb_personal:nick_e2e:th_e2e'), 'human');
  assert.equal(channel.sent.length, 1);

  // 3. Khách nhắn tiếp (kể cả qua bridge hoặc trực tiếp tới engine) -> bot im 100%
  const r3 = await bridge.handleSessionEvent({
    direction: 'inbound',
    threadId: 'th_e2e',
    userId: 'u_e2e',
    text: 'Cảm ơn anh Thắng',
    messageId: 'm_e2e_2',
  });
  assert.equal(r3.action, 'ignored-owner-active');
  assert.equal(channel.sent.length, 1);
});

test('T1207: 6. Tin outbound của chính cầu nối (trong bridgeSentIds) KHÔNG bị nhận nhầm là chủ gõ tay', async () => {
  const forwarded = [];
  const bridge = createPersonalBridge({
    accountId: 'nick_03',
    forwardToCore: async (u) => { forwarded.push(u); },
    sendViaSession: async () => ({ messageId: 'bridge_msg_777' }),
    wait: noWait,
  });

  const sentRes = await bridge.deliverOutbound({
    threadId: 'th_3',
    text: 'Chào anh, em gửi báo giá ạ',
    idemKey: 'idem_3',
  });
  assert.equal(sentRes.sent, true);
  assert.equal(sentRes.messageId, 'bridge_msg_777');

  const echoRes = await bridge.handleSessionEvent({
    direction: 'outbound',
    threadId: 'th_3',
    text: 'Chào anh, em gửi báo giá ạ',
    messageId: 'bridge_msg_777',
  });
  assert.equal(echoRes.action, 'ignored-bridge-echo');
  assert.equal(forwarded.length, 0);
  assert.equal(bridge.stats().ownerActiveCount, 0);

  // Khách nhắn tiếp vẫn qua được lõi bình thường
  const nextIn = await bridge.handleSessionEvent({
    direction: 'inbound',
    threadId: 'th_3',
    userId: 'u_3',
    text: 'Ok cảm ơn em',
    messageId: 'in_3',
  });
  assert.equal(nextIn.action, 'forwarded');
  assert.equal(forwarded.length, 1);
});

test('T1207: 7. Giới hạn bridgeSentIds tối đa 5000 phần tử chống rò rỉ bộ nhớ', async () => {
  let seq = 0;
  const bridge = createPersonalBridge({
    accountId: 'nick_mem',
    maxPerMinute: 10_000,
    maxPerHour: 10_000,
    forwardToCore: async () => {},
    sendViaSession: async () => ({ messageId: `bm_${++seq}` }),
    wait: noWait,
  });

  for (let i = 1; i <= 5010; i++) {
    const r = await bridge.deliverOutbound({
      threadId: 'th_mem',
      text: `Tin ${i}`,
      idemKey: `k_mem_${i}`,
    });
    assert.equal(r.sent, true);
  }

  assert.equal(bridge.stats().bridgeSentCount, 5000);
  // Tin mới nhất vẫn được nhận diện là của bridge; tin cũ nhất (bm_1) đã bị đẩy ra khỏi bộ nhớ đệm
  const newest = await bridge.handleSessionEvent({
    direction: 'outbound',
    threadId: 'th_mem',
    text: 'Tin 5010',
    messageId: 'bm_5010',
  });
  assert.equal(newest.action, 'ignored-bridge-echo');

  const evicted = await bridge.handleSessionEvent({
    direction: 'outbound',
    threadId: 'th_old_evicted',
    text: 'Tin 1',
    messageId: 'bm_1',
  });
  assert.equal(evicted.action, 'owner-echo');
});

test('T1207: 8. Độ trễ gõ tự nhiên luôn nằm trong đoạn [3000, 8000] ms', async () => {
  const waited = [];
  const makeBridge = (rnd) => createPersonalBridge({
    accountId: 'nick_delay',
    maxPerMinute: 30,
    forwardToCore: async () => {},
    sendViaSession: async ({ idemKey }) => ({ messageId: `m_${idemKey}` }),
    random: rnd,
    wait: async (ms) => { waited.push(ms); },
  });

  const minRes = await makeBridge(() => 0).deliverOutbound({ threadId: 't1', text: 'a', idemKey: 'k1' });
  const maxRes = await makeBridge(() => 0.999999).deliverOutbound({ threadId: 't1', text: 'b', idemKey: 'k2' });
  assert.equal(minRes.delayMs, 3000);
  assert.equal(maxRes.delayMs, 8000);

  const rndBridge = makeBridge(Math.random);
  for (let i = 0; i < 20; i++) {
    const r = await rndBridge.deliverOutbound({ threadId: 't1', text: `c${i}`, idemKey: `kr_${i}` });
    assert.equal(r.sent, true);
    assert.ok(Number.isInteger(r.delayMs));
    assert.ok(r.delayMs >= 3000 && r.delayMs <= 8000, `delayMs ngoài [3000, 8000]: ${r.delayMs}`);
  }
  assert.ok(waited.every((ms) => ms >= 3000 && ms <= 8000));
});

test('T1207: 9. Race condition — chủ nick gõ tay đúng lúc bridge đang chờ 5s → hủy gửi tức thì aborted-owner-typed', async () => {
  const sent = [];
  const forwarded = [];
  let releaseWait;
  let observedWaitMs = null;

  const bridge = createPersonalBridge({
    accountId: 'nick_race',
    forwardToCore: async (u) => { forwarded.push(u); },
    sendViaSession: async (p) => { sent.push(p); return { messageId: 'should_not_send' }; },
    random: () => 0.4, // 3000 + floor(0.4 * 5001) = 5000 ms
    wait: (ms) => new Promise((resolve) => {
      observedWaitMs = ms;
      releaseWait = resolve;
    }),
  });

  const pendingDeliver = bridge.deliverOutbound({
    threadId: 'th_race',
    text: 'Bot định trả lời sau 5s',
    idemKey: 'idem_race_1',
  });

  // Đợi microtask để deliverOutbound bước vào wait(5000)
  await Promise.resolve();
  assert.equal(observedWaitMs, 5000);

  // Chủ nick bất ngờ gõ tay ngay trong lúc cầu nối đang đợi 5s!
  const echoEv = await bridge.handleSessionEvent({
    direction: 'outbound',
    threadId: 'th_race',
    text: 'Anh đang trả lời khách đây',
    messageId: 'owner_race_mid',
  });
  assert.equal(echoEv.action, 'owner-echo');

  // Cho đồng hồ wait(5000) kết thúc -> phải hủy gửi im 100%
  releaseWait();
  const outRes = await pendingDeliver;
  assert.deepEqual(outRes, { sent: false, reason: 'aborted-owner-typed' });
  assert.equal(sent.length, 0);
});

test('T1207: 10. Vượt trần maxPerMinute (60s) bị chặn, gọi onRateLimited, qua 60s gửi lại bình thường', async () => {
  let t = 1_000_000;
  const rateEvents = [];
  const sent = [];
  const bridge = createPersonalBridge({
    accountId: 'nick_rpm',
    platform: 'zalo_personal',
    maxPerMinute: 3,
    maxPerHour: 60,
    now: () => t,
    wait: noWait,
    onRateLimited: (info) => rateEvents.push(info),
    sendViaSession: async (p) => { sent.push(p); return { messageId: `m_${sent.length}` }; },
  });

  for (let i = 1; i <= 3; i++) {
    const r = await bridge.deliverOutbound({ threadId: 'th_1', text: `Tin ${i}`, idemKey: `km_${i}` });
    assert.equal(r.sent, true);
    t += 5_000;
  }

  const blocked = await bridge.deliverOutbound({ threadId: 'th_1', text: 'Tin 4', idemKey: 'km_4' });
  assert.deepEqual(blocked, { sent: false, reason: 'rate-limited' });
  assert.equal(sent.length, 3);
  assert.equal(rateEvents.length, 1);
  assert.equal(rateEvents[0].accountId, 'nick_rpm');
  assert.equal(rateEvents[0].platform, 'zalo_personal');
  assert.equal(rateEvents[0].threadId, 'th_1');
  assert.equal(rateEvents[0].reason, 'max-per-minute');

  // Sau khi tin đầu tiên vượt quá cửa sổ 60_000 ms
  t = 1_000_000 + 60_001;
  const resumed = await bridge.deliverOutbound({ threadId: 'th_1', text: 'Tin 5', idemKey: 'km_5' });
  assert.equal(resumed.sent, true);
  assert.equal(sent.length, 4);
});

test('T1207: 11. Vượt trần maxPerHour (3600s) bị chặn, gọi onRateLimited, qua 1 giờ gửi lại bình thường', async () => {
  let t = 5_000_000;
  const rateEvents = [];
  const sent = [];
  const bridge = createPersonalBridge({
    accountId: 'nick_rph',
    platform: 'fb_personal',
    maxPerMinute: 100,
    maxPerHour: 4,
    now: () => t,
    wait: noWait,
    onRateLimited: (info) => rateEvents.push(info),
    sendViaSession: async (p) => { sent.push(p); return { messageId: `mh_${sent.length}` }; },
  });

  for (let i = 1; i <= 4; i++) {
    const r = await bridge.deliverOutbound({ threadId: 'th_h', text: `Tin ${i}`, idemKey: `kh_${i}` });
    assert.equal(r.sent, true);
    t += 120_000; // 2 phút/tin để không đụng trần phút
  }

  const blocked = await bridge.deliverOutbound({ threadId: 'th_h', text: 'Tin 5', idemKey: 'kh_5' });
  assert.deepEqual(blocked, { sent: false, reason: 'rate-limited' });
  assert.equal(sent.length, 4);
  assert.equal(rateEvents.length, 1);
  assert.equal(rateEvents[0].reason, 'max-per-hour');

  t = 5_000_000 + 3_600_001;
  const resumed = await bridge.deliverOutbound({ threadId: 'th_h', text: 'Tin 6', idemKey: 'kh_6' });
  assert.equal(resumed.sent, true);
  assert.equal(sent.length, 5);
});

test('T1207: 12. Chống gửi trùng theo idemKey — gọi lại không đợi, không gửi lại, không tốn quota', async () => {
  let waitCalls = 0;
  let sendCalls = 0;
  const bridge = createPersonalBridge({
    accountId: 'nick_idem',
    maxPerMinute: 2,
    wait: async () => { waitCalls++; },
    sendViaSession: async () => { sendCalls++; return { messageId: 'm_idem_1' }; },
  });

  const first = await bridge.deliverOutbound({ threadId: 'th_i', text: 'Xin chào', idemKey: 'dup_key_1' });
  const second = await bridge.deliverOutbound({ threadId: 'th_i', text: 'Xin chào', idemKey: 'dup_key_1' });

  assert.equal(first.sent, true);
  assert.equal(first.messageId, 'm_idem_1');
  assert.deepEqual(second, { sent: true, duplicate: true });
  assert.equal(waitCalls, 1);
  assert.equal(sendCalls, 1);
  assert.equal(bridge.stats().sentLastMinute, 1);
});

test('T1207: 13. releaseRoom(threadId) trả phòng về bot và stats() báo đúng số liệu theo thời gian', async () => {
  let t = 10_000_000;
  const forwarded = [];
  const bridge = createPersonalBridge({
    accountId: 'nick_rel',
    now: () => t,
    wait: noWait,
    forwardToCore: async (u) => { forwarded.push(u); },
    sendViaSession: async () => ({ messageId: 'm_rel_1' }),
  });

  await bridge.handleSessionEvent({
    direction: 'outbound',
    threadId: 'th_rel',
    text: 'Chủ đang nhắn',
    messageId: 'owner_rel_1',
  });
  assert.equal(bridge.stats().ownerActiveCount, 1);
  assert.deepEqual(await bridge.deliverOutbound({ threadId: 'th_rel', text: 'Chặn', idemKey: 'k_rel_1' }), {
    sent: false,
    reason: 'owner-active',
  });

  bridge.releaseRoom('th_rel');
  assert.equal(bridge.stats().ownerActiveCount, 0);

  const inAfter = await bridge.handleSessionEvent({
    direction: 'inbound',
    threadId: 'th_rel',
    userId: 'u_rel',
    text: 'Khách hỏi tiếp',
    messageId: 'in_rel_1',
  });
  const outAfter = await bridge.deliverOutbound({ threadId: 'th_rel', text: 'Bot trả lời lại', idemKey: 'k_rel_2' });
  assert.equal(inAfter.action, 'forwarded');
  assert.equal(forwarded.length, 2);
  assert.equal(outAfter.sent, true);
  assert.equal(bridge.stats().sentLastMinute, 1);
  assert.equal(bridge.stats().sentLastHour, 1);

  t += 65_000;
  assert.equal(bridge.stats().sentLastMinute, 0);
  assert.equal(bridge.stats().sentLastHour, 1);
});

test('T1207: 14. Điều I & Điều VI — < 240 dòng, 0 dependency ngoài, 0 gọi .sendText( hay .sendVoice(', () => {
  const src = readFileSync(join(process.cwd(), 'services/personal-bridge/index.js'), 'utf8');
  const lines = src.split('\n').length;
  assert.ok(lines < 240, `services/personal-bridge/index.js đang ${lines} dòng (phải < 240)`);
  assert.equal(/\.sendText\s*\(/.test(src), false, 'không được gọi .sendText(');
  assert.equal(/\.sendVoice\s*\(/.test(src), false, 'không được gọi .sendVoice(');

  const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
  for (const spec of imports) {
    assert.ok(spec.startsWith('node:') || spec.startsWith('.'), `phát hiện dependency ngoài: ${spec}`);
  }
});
