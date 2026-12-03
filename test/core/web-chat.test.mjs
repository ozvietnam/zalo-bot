// Kiểm thử T1202: Kênh hộp chat Website channels/web-chat.js (TDD đỏ-trước).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createChannel, WEB_CHAT_MAX_TEXT } from '../../channels/web-chat.js';
import { convIdOf } from '../../core/conv.js';
import { openStore } from '../../core/store.js';
import { createHumanDetector } from '../../core/human-detector.js';
import { createGate } from '../../core/gate.js';
import { createRegistry } from '../../core/registry.js';
import { createHandoff } from '../../core/handoff.js';
import { createEngine } from '../../core/engine.js';
import { fakeClock, fakeMcp } from '../helpers/fakes.mjs';

const silent = { info() {}, warn() {}, error() {}, log() {} };

test('T1202: tuân thủ hợp đồng contracts/channel.md (name, maxText 4000, capabilities, getMe, typing)', async () => {
  const ch = createChannel({ secret: 'web-sec-123' });
  assert.equal(ch.name, 'web-chat');
  assert.equal(ch.maxText, 4000);
  assert.equal(WEB_CHAT_MAX_TEXT, 4000);
  assert.deepEqual(ch.capabilities, { detectsHumanReplies: true });
  assert.equal(typeof ch.parse, 'function');
  assert.equal(typeof ch.sendText, 'function');
  assert.equal(typeof ch.typing, 'function');
  assert.equal(typeof ch.getMe, 'function');
  assert.equal(typeof ch.verifyWebhook, 'function');
  assert.equal(typeof ch.drainMessages, 'function');

  const me = await ch.getMe();
  assert.ok(me && typeof me.id === 'string' && typeof me.name === 'string');
  await assert.doesNotReject(() => ch.typing('web:vis_abc123'));
});

test('T1202: verifyWebhook kiểm header x-webchat-secret theo thời gian hằng, chống mảng/số/thiếu secret', () => {
  const ch = createChannel({ secret: 'secret-web-oz-99' });
  assert.equal(ch.verifyWebhook({ headers: { 'x-webchat-secret': 'secret-web-oz-99' } }), true);
  assert.equal(ch.verifyWebhook({ headers: { 'X-Webchat-Secret': 'secret-web-oz-99' } }), true);
  assert.equal(ch.verifyWebhook({ headers: { 'x-webchat-secret': 'wrong-secret' } }), false);
  assert.equal(ch.verifyWebhook({ headers: { 'x-webchat-secret': ['secret-web-oz-99'] } }), false);
  assert.equal(ch.verifyWebhook({ headers: { 'x-webchat-secret': 12345 } }), false);
  assert.equal(ch.verifyWebhook({ headers: {} }), false);
  assert.equal(ch.verifyWebhook(null), false);

  const open = createChannel({ secret: '' });
  assert.equal(open.verifyWebhook({ headers: { 'x-webchat-secret': '' } }), false);
});

test('T1202: parse chuẩn hoá tin chữ của khách vãng lai theo đúng Update contract', () => {
  const ch = createChannel({ secret: 'sec' });
  const raw = {
    eventId: 'evt-web-001',
    visitorId: 'vis_alpha_01',
    userName: 'Anh Tuấn',
    text: 'Báo giá cước 50kg hàng nhựa',
    pageUrl: 'https://uythacnhapkhau.com/bao-gia',
  };
  const u = ch.parse(raw);
  assert.equal(u.updateKey, 'evt-web-001');
  assert.equal(u.event, 'message.text.received');
  assert.equal(u.chatId, 'web:vis_alpha_01');
  assert.equal(u.userId, 'visitor:vis_alpha_01');
  assert.equal(u.userName, 'Anh Tuấn');
  assert.equal(u.chatType, 'PRIVATE');
  assert.equal(u.text, 'Báo giá cước 50kg hàng nhựa');
  assert.equal(u.photoUrl, null);
  assert.equal(u.isEcho, false);
  assert.equal(u.channel, 'web-chat');
  assert.equal(u.raw, raw);
});

test('T1202: parse tin ảnh + caption và tự sinh sha1 ổn định khi thiếu eventId', () => {
  const ch = createChannel({ secret: 'sec' });
  const p1 = {
    visitorId: 'vis_photo_01',
    photoUrl: 'https://cdn.example.test/pump.jpg',
    caption: 'bơm chìm 2kW',
  };
  const p2 = {
    caption: 'bơm chìm 2kW',
    photoUrl: 'https://cdn.example.test/pump.jpg',
    visitorId: 'vis_photo_01',
  };
  const u1 = ch.parse(p1);
  const u2 = ch.parse(p2);

  assert.equal(u1.event, 'message.photo.received');
  assert.equal(u1.photoUrl, 'https://cdn.example.test/pump.jpg');
  assert.equal(u1.caption, 'bơm chìm 2kW');
  assert.match(u1.updateKey, /^[0-9a-f]{40}$/);
  assert.equal(u1.updateKey, u2.updateKey);
});

test('T1202: từ chối visitorId không hợp lệ hoặc payload rỗng', () => {
  const ch = createChannel({ secret: 'sec' });
  assert.equal(ch.parse(null), null);
  assert.equal(ch.parse({}), null);
  assert.equal(ch.parse({ visitorId: 'short', text: 'hi' }), null);
  assert.equal(ch.parse({ visitorId: '../etc/passwd', text: 'hi' }), null);
  assert.equal(ch.parse({ visitorId: 'vis:with:colon', text: 'hi' }), null);
  assert.equal(ch.parse({ visitorId: 'a'.repeat(81), text: 'hi' }), null);
  assert.equal(ch.parse({ visitorId: 'vis_valid_1' }), null);
});

test('T1202: cô lập phiên tuyệt đối giữa hai khách vãng lai A và B (Session Isolation)', async () => {
  const ch = createChannel({ secret: 'sec' });
  const uA = ch.parse({ eventId: 'eA', visitorId: 'vis_khach_A', text: 'hỏi hàng A' });
  const uB = ch.parse({ eventId: 'eB', visitorId: 'vis_khach_B', text: 'hỏi hàng B' });

  assert.equal(uA.chatId, 'web:vis_khach_A');
  assert.equal(uB.chatId, 'web:vis_khach_B');
  assert.notEqual(uA.userId, uB.userId);
  assert.equal(convIdOf(uA), 'web:vis_khach_A');
  assert.equal(convIdOf(uB), 'web:vis_khach_B');

  await ch.sendText(uA.chatId, 'Trả lời riêng cho khách A');
  assert.deepEqual(ch.drainMessages(uB.chatId, 0), []);
  const boxA = ch.drainMessages(uA.chatId, 0);
  assert.equal(boxA.length, 1);
  assert.equal(boxA[0].text, 'Trả lời riêng cho khách A');
});

test('T1202: sendText cân bằng & bỏ thẻ định dạng qua balanceTags + plain, không gọi fetch ngoài', async () => {
  const origFetch = globalThis.fetch;
  let fetchCalled = 0;
  globalThis.fetch = async () => {
    fetchCalled++;
    throw new Error('không được gọi mạng ngoài');
  };
  try {
    const ch = createChannel({ secret: 'sec' });
    await ch.sendText('web:vis_abc123', '{b}Mã HS gợi ý:{/b} {green}8413.70.90');
    const msgs = ch.drainMessages('web:vis_abc123', 0);
    assert.equal(msgs.length, 1);
    assert.equal(msgs[0].text, 'Mã HS gợi ý: 8413.70.90');
    assert.equal(fetchCalled, 0);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('T1202: drainMessages phân trang theo afterSeq và giới hạn maxBufferPerChat', async () => {
  const ch = createChannel({ secret: 'sec', maxBufferPerChat: 3 });
  const chatId = 'web:vis_buf_01';

  for (let i = 1; i <= 5; i++) {
    await ch.sendText(chatId, `tin số ${i}`);
  }

  const all = ch.drainMessages(chatId, 0);
  assert.equal(all.length, 3);
  assert.deepEqual(all.map((m) => m.text), ['tin số 3', 'tin số 4', 'tin số 5']);

  const afterFourth = ch.drainMessages(chatId, all[1].seq);
  assert.equal(afterFourth.length, 1);
  assert.equal(afterFourth[0].text, 'tin số 5');
});

test('T1202: onDeliver callback nhận entry chuẩn khi gửi tin qua SSE/WebSocket', async () => {
  const delivered = [];
  const ch = createChannel({
    secret: 'sec',
    onDeliver: async (entry) => {
      delivered.push(entry);
    },
  });

  await ch.sendText('web:vis_sse_01', '{b}Xin chào{/b}');
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].chatId, 'web:vis_sse_01');
  assert.equal(delivered[0].text, 'Xin chào');
  assert.equal(typeof delivered[0].seq, 'number');
  assert.ok(Date.parse(delivered[0].at) > 0);
});

test('T1202: role === "staff" gắn isEcho: true tương thích 100% với core/human-detector.js', () => {
  const ch = createChannel({ secret: 'sec' });
  const store = openStore(':memory:');
  const now = new Date('2026-12-03T07:00:00.000Z');
  const detector = createHumanDetector({ store, config: {}, now: () => now });

  const staffEcho = ch.parse({
    eventId: 'staff-msg-1',
    visitorId: 'vis_alpha_01',
    role: 'staff',
    staffId: 'nv-hang',
    userName: 'Hằng CSKH',
    text: 'Chào anh, em hỗ trợ đơn hàng ngay ạ',
  });

  assert.equal(staffEcho.isEcho, true);
  assert.equal(staffEcho.event, 'message.echo');
  assert.equal(staffEcho.chatId, 'web:vis_alpha_01');
  assert.equal(staffEcho.userId, 'nv-hang');
  assert.equal(staffEcho.chatType, 'PRIVATE');
  assert.equal(convIdOf(staffEcho), 'web:vis_alpha_01');
  assert.equal(detector.isHumanReply(staffEcho), true);

  store.outbox.insert({
    idem_key: 'web:bot:1',
    conv_id: 'web:vis_alpha_01',
    chat_id: 'web:vis_alpha_01',
    kind: 'reply',
    text: '{b}Bot OZ:{/b} Đã tiếp nhận yêu cầu',
    decision: 'send',
    status: 'sent',
    created_at: now.toISOString(),
    sent_at: now.toISOString(),
  });
  const botEcho = ch.parse({
    eventId: 'bot-echo-1',
    visitorId: 'vis_alpha_01',
    role: 'staff',
    text: 'Bot OZ: Đã tiếp nhận yêu cầu',
  });
  assert.equal(detector.isHumanReply(botEcho), false);
});

test('T1202: tích hợp trọn vòng engine + gate + handoff — nhân viên gõ tay từ Bàn Lễ Tân làm bot im 100%, không ảnh hưởng khách khác', async () => {
  const store = openStore(':memory:');
  const clock = fakeClock('2026-12-03T03:00:00.000Z');
  const ch = createChannel({ secret: 'sec' });
  const config = { staffChatId: 'STAFF_GRP', staffUsers: new Set(['nv1']) };
  const gate = createGate({ store, channel: ch, now: clock.now });
  const handoff = createHandoff({ store, gate, config, now: clock.now });
  const pack = {
    id: 'web-test',
    ten: 'Web Test',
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
    channel: ch,
    mcp: fakeMcp(),
    registry: createRegistry([pack]),
    gate,
    handoff,
    now: clock.now,
    log: silent,
  });

  // 1. Khách A nhắn qua web-chat -> bot trả lời qua cửa
  await engine.process({ eventId: 'a-1', visitorId: 'vis_khach_A', text: 'Hỏi cước đi Hà Nội' });
  assert.equal(ch.drainMessages('web:vis_khach_A', 0).length, 1);

  // 2. Nhân viên gõ tay từ Bàn Lễ Tân cho khách A -> bot chuyển human và im 100%
  const echoRes = await engine.process({
    eventId: 's-1',
    visitorId: 'vis_khach_A',
    role: 'staff',
    staffId: 'nv-01',
    text: 'Chào anh, em là Huy nhân viên OZ hỗ trợ trực tiếp nhé',
  });
  assert.equal(echoRes.handled, 'human-echo-detected');
  assert.equal(handoff.stateOf('web:vis_khach_A'), 'human');
  assert.equal(ch.drainMessages('web:vis_khach_A', 0).length, 1);

  // 3. Khách A nhắn tiếp -> bot im hoàn toàn (Điều II)
  const nextA = await engine.process({ eventId: 'a-2', visitorId: 'vis_khach_A', text: 'Alo còn đó không' });
  assert.equal(nextA.skipped, 'chat-human');
  assert.equal(ch.drainMessages('web:vis_khach_A', 0).length, 1);

  // 4. Khách B ở phiên khác vẫn được bot trả lời bình thường
  await engine.process({ eventId: 'b-1', visitorId: 'vis_khach_B', text: 'Hỏi mã HS máy bơm' });
  const boxB = ch.drainMessages('web:vis_khach_B', 0);
  assert.equal(boxB.length, 1);
  assert.equal(boxB[0].text, 'Bot đáp: Hỏi mã HS máy bơm');
});

test('T1202: Điều VI & Điều I — channels/web-chat.js < 200 dòng, không gọi .sendText(', () => {
  const src = readFileSync(join(process.cwd(), 'channels/web-chat.js'), 'utf8');
  const lines = (src.match(/\n/g) || []).length;
  assert.ok(lines < 200, `channels/web-chat.js đang ${lines} dòng (phải < 200)`);
  assert.equal(/\.sendText\(/.test(src), false, 'không được có lời gọi .sendText(');
});
