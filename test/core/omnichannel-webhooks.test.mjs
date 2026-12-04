// test/core/omnichannel-webhooks.test.mjs — Kiểm thử bộ chia kênh multi-channel & webhook đa tài khoản (T1401).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHmac, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createChannel as createWebChatChannel } from '../../channels/web-chat.js';
import { createChannel as createMessengerChannel } from '../../channels/messenger.js';
import { createChannel as createZaloOaChannel } from '../../channels/zalo-oa.js';
import { createMultiChannel } from '../../channels/multi-channel.js';
import { createOmnichannelWebhooks } from '../../core/omnichannel-webhooks.js';
import { createDebouncer } from '../../core/debounce.js';
import { openStore } from '../../core/store.js';
import { createGate } from '../../core/gate.js';
import { createHandoff } from '../../core/handoff.js';
import { createQueue } from '../../core/queue.js';
import { createRegistry } from '../../core/registry.js';
import { createEngine } from '../../core/engine.js';
import { fakeClock, fakeMcp } from '../helpers/fakes.mjs';

const ROOT = join(import.meta.dirname, '..', '..');
const silent = { info() {}, warn() {}, error() {}, log() {} };

async function startHttp(t, handler) {
  const server = createServer((req, res) => {
    if (handler(req, res)) return;
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'unmatched-route' }));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  return `http://127.0.0.1:${server.address().port}`;
}

async function waitFor(fn, timeoutMs = 2000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const val = await fn();
    if (val) return val;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error('waitFor timed out');
}

function signFb(secret, bodyStr) {
  return 'sha256=' + createHmac('sha256', secret).update(bodyStr).digest('hex');
}

function signOaMac(appId, bodyStr, timestamp, secret) {
  return createHash('sha256').update(`${appId}${bodyStr}${timestamp}${secret}`).digest('hex');
}

test('T1401: multi-channel định tuyến đủ 6 tiền tố + defaultRoute và giữ nguyên web:<visitorId>', async () => {
  const calls = [];
  const webCh = createWebChatChannel({ secret: 'web-sec' });
  const spy = (label) => (accountId) => ({
    deliver: async (targetId, text) => { calls.push({ label, accountId, targetId, text }); },
    typing: async (targetId) => { calls.push({ label, typing: targetId }); },
  });
  const oaStatic = {
    deliver: async (targetId, text) => { calls.push({ label: 'oa-static', accountId: null, targetId, text }); },
  };
  const defCh = {
    deliver: async (targetId, text) => { calls.push({ label: 'default', accountId: null, targetId, text }); },
  };

  const mc = createMultiChannel({
    routes: {
      web: webCh,
      zaloOa: spy('zaloOa'),
      messenger: spy('messenger'),
      zaloPersonal: spy('zaloPersonal'),
      fbPersonal: spy('fbPersonal'),
    },
    defaultRoute: defCh,
  });

  assert.equal(mc.name, 'multi-channel');
  assert.equal(mc.maxText, 2000);
  assert.deepEqual(mc.capabilities, { detectsHumanReplies: true });

  // 1. web:* giữ nguyên chuỗi web:<visitorId>
  await mc.sendText('web:vis_khach_01', 'Chào bạn web');
  assert.equal(webCh.drainMessages('web:vis_khach_01', 0).length, 1);
  assert.equal(webCh.drainMessages('web:vis_khach_01', 0)[0].text, 'Chào bạn web');

  // 2. oa:* và zalo-oa:*
  await mc.sendText('oa:oa_acc_1:oa_user_1', 'Chào OA 1');
  await mc.sendText('zalo-oa:oa_acc_2:oa_user_2:sub', 'Chào OA 2');
  // 3. fb:* và messenger:*
  await mc.sendText('fb:fb_page_1:psid_101', 'Chào FB 1');
  await mc.sendText('messenger:fb_page_2:psid_202', 'Chào FB 2');
  // 4. zalo_personal:*
  await mc.sendText('zalo_personal:nick_z1:thread_z9', 'Chào nick Zalo');
  // 5. fb_personal:*
  await mc.sendText('fb_personal:nick_f1:thread_f9', 'Chào nick FB');
  // 6. Không tiền tố -> defaultRoute
  await mc.sendText('legacy_chat_999', 'Chào mặc định');

  assert.deepEqual(calls, [
    { label: 'zaloOa', accountId: 'oa_acc_1', targetId: 'oa_user_1', text: 'Chào OA 1' },
    { label: 'zaloOa', accountId: 'oa_acc_2', targetId: 'oa_user_2:sub', text: 'Chào OA 2' },
    { label: 'messenger', accountId: 'fb_page_1', targetId: 'psid_101', text: 'Chào FB 1' },
    { label: 'messenger', accountId: 'fb_page_2', targetId: 'psid_202', text: 'Chào FB 2' },
    { label: 'zaloPersonal', accountId: 'nick_z1', targetId: 'thread_z9', text: 'Chào nick Zalo' },
    { label: 'fbPersonal', accountId: 'nick_f1', targetId: 'thread_f9', text: 'Chào nick FB' },
    { label: 'default', accountId: null, targetId: 'legacy_chat_999', text: 'Chào mặc định' },
  ]);

  // Kiểm tra route dạng object tĩnh cho zaloOa
  const mcStatic = createMultiChannel({ routes: { zaloOa: oaStatic } });
  await mcStatic.sendText('oa:oa_acc_9:u_9', 'Qua object tĩnh');
  assert.deepEqual(calls.at(-1), { label: 'oa-static', accountId: null, targetId: 'u_9', text: 'Qua object tĩnh' });

  // Kiểm tra typing và nuốt lỗi
  await mc.typing('fb:fb_page_1:psid_101');
  assert.deepEqual(calls.at(-1), { label: 'messenger', typing: 'psid_101' });
  const badTypingMc = createMultiChannel({
    routes: { messenger: () => ({ deliver: async () => {}, typing: async () => { throw new Error('boom'); } }) },
  });
  await assert.doesNotReject(() => badTypingMc.typing('fb:p1:u1'));
});

test('T1401: multi-channel sendVoice dùng deliverVoice nếu có, fallback deliver text nếu chưa hỗ trợ', async () => {
  const voiceCalls = [];
  const textCalls = [];

  const mc = createMultiChannel({
    routes: {
      messenger: () => ({
        deliver: async (id, text) => textCalls.push({ id, text }),
      }),
      zaloPersonal: () => ({
        deliver: async (id, text) => textCalls.push({ id, text }),
        deliverVoice: async (id, url) => voiceCalls.push({ id, url }),
      }),
    },
  });

  await mc.sendVoice('zalo_personal:nick1:th1', 'https://cdn.example.test/v1.aac');
  assert.deepEqual(voiceCalls, [{ id: 'th1', url: 'https://cdn.example.test/v1.aac' }]);
  assert.equal(textCalls.length, 0);

  // Kênh không có deliverVoice -> fallback an toàn qua deliver
  await mc.sendVoice('fb:page1:psid1', 'https://cdn.example.test/v2.aac');
  assert.deepEqual(textCalls, [{ id: 'psid1', text: '🔊 Tin thoại: https://cdn.example.test/v2.aac' }]);

  // Lỗi thật từ kênh vẫn phải ném để gate ghi nhận retry
  const errMc = createMultiChannel({
    routes: {
      messenger: () => ({
        deliver: async () => { throw Object.assign(new Error('network fail'), { status: 502 }); },
      }),
    },
  });
  await assert.rejects(() => errMc.sendVoice('fb:p1:u1', 'https://cdn.example.test/v3.aac'), /network fail/);
});

test('T1401: createGate gửi tin qua multi-channel tới web-chat, messenger, zalo-oa mà không chạm .sendText(', async () => {
  const store = openStore(':memory:');
  const clock = fakeClock('2026-12-04T03:00:00.000Z');
  const fbSent = [];
  const oaSent = [];
  const webCh = createWebChatChannel({ secret: 'web-s' });
  const fbCh = createMessengerChannel({
    pageToken: 'tok-fb',
    fetchImpl: async (_url, init) => {
      fbSent.push(JSON.parse(init.body));
      return { ok: true, status: 200, json: async () => ({}), text: async () => '{}' };
    },
  });
  const oaCh = createZaloOaChannel({
    oaToken: 'tok-oa',
    fetchImpl: async (_url, init) => {
      oaSent.push(JSON.parse(init.body));
      return { ok: true, status: 200, json: async () => ({ error: 0 }) };
    },
  });

  const multi = createMultiChannel({
    routes: {
      web: webCh,
      messenger: () => fbCh,
      zaloOa: () => oaCh,
    },
  });

  const gate = createGate({ store, channel: multi, now: clock.now, rules: { quietHours: false } });

  const replyAt = clock.now().toISOString();
  const r1 = await gate.send({ idemKey: 'g-web-1', chatId: 'web:vis_gate_01', kind: 'reply', text: 'Chào khách web', inReplyToAt: replyAt });
  const r2 = await gate.send({ idemKey: 'g-fb-1', chatId: 'fb:page_a:psid_9', kind: 'reply', text: 'Chào khách FB', inReplyToAt: replyAt });
  const r3 = await gate.send({ idemKey: 'g-oa-1', chatId: 'oa:oa_a:oa_u_9', kind: 'reply', text: 'Chào khách OA', inReplyToAt: replyAt });

  assert.equal(r1.status, 'sent');
  assert.equal(r2.status, 'sent');
  assert.equal(r3.status, 'sent');
  assert.equal(webCh.drainMessages('web:vis_gate_01', 0)[0].text, 'Chào khách web');
  assert.equal(fbSent[0].recipient.id, 'psid_9');
  assert.equal(fbSent[0].message.text, 'Chào khách FB');
  assert.equal(oaSent[0].recipient.user_id, 'oa_u_9');
  assert.equal(oaSent[0].message.text, 'Chào khách OA');
  store.close();
});

test('T1401: Kiểm tĩnh Điều I & VI — 0 chuỗi .sendText(/.sendVoice( và giới hạn dòng tệp', () => {
  const files = [
    { path: 'channels/web-chat.js', maxLines: 200 },
    { path: 'channels/zalo-oa.js', maxLines: 280 },
    { path: 'channels/messenger.js', maxLines: 300 },
    { path: 'channels/multi-channel.js', maxLines: 150 },
    { path: 'core/omnichannel-webhooks.js', maxLines: 250 },
  ];

  for (const f of files) {
    const src = readFileSync(join(ROOT, f.path), 'utf8');
    const lines = src.split('\n').length;
    assert.ok(lines < f.maxLines, `${f.path} đang ${lines} dòng (phải < ${f.maxLines})`);
    assert.equal(/\.sendText\(/.test(src), false, `${f.path} không được chứa .sendText(`);
    assert.equal(/\.sendVoice\(/.test(src), false, `${f.path} không được chứa .sendVoice(`);
  }
});

test('T1401: GET /webhook/messenger/:accountId xử lý verifyChallenge 200/403 và tài khoản disabled/không tồn tại', async (t) => {
  const accounts = new Map([
    ['page_ok', { accountId: 'page_ok', enabled: true, verifyToken: 'vt_ok', appSecret: 'sec_ok' }],
    ['page_off', { accountId: 'page_off', enabled: false, verifyToken: 'vt_off', appSecret: 'sec_off' }],
  ]);

  const webhooks = createOmnichannelWebhooks({
    getAccount: (id) => accounts.get(id) ?? null,
    getMessengerChannel: (_id, acc) => createMessengerChannel({
      pageToken: 'pt',
      appSecret: acc.appSecret,
      verifyToken: acc.verifyToken,
    }),
    engine: { process: async () => ({}) },
    log: silent,
  });

  const base = await startHttp(t, webhooks.handler);

  const rOk = await fetch(`${base}/webhook/messenger/page_ok?hub.mode=subscribe&hub.verify_token=vt_ok&hub.challenge=ch_123`);
  assert.equal(rOk.status, 200);
  assert.equal(await rOk.text(), 'ch_123');

  const rBad = await fetch(`${base}/webhook/messenger/page_ok?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=ch_123`);
  assert.equal(rBad.status, 403);

  const rOff = await fetch(`${base}/webhook/messenger/page_off?hub.mode=subscribe&hub.verify_token=vt_off&hub.challenge=ch_123`);
  assert.equal(rOff.status, 403);

  const rMissing = await fetch(`${base}/webhook/messenger/page_unknown?hub.mode=subscribe&hub.verify_token=vt&hub.challenge=ch`);
  assert.equal(rMissing.status, 404);
});

test('T1401: POST /webhook/messenger/:accountId xác thực HMAC rawBody UTF-8, parseAll & gắn tiền tố fb:<accountId>:<chatId>', async (t) => {
  const secret = 'fb_secret_multi_01';
  const processed = [];
  const fbCh = createMessengerChannel({ pageToken: 'pt', appSecret: secret, verifyToken: 'vt' });

  const webhooks = createOmnichannelWebhooks({
    getAccount: (id) => (id === 'page_vn' ? { accountId: 'page_vn', enabled: true } : null),
    getMessengerChannel: () => fbCh,
    engine: { process: async (u) => { processed.push(u); return { ok: true }; } },
    log: silent,
  });

  const base = await startHttp(t, webhooks);

  const payload = {
    object: 'page',
    entry: [{
      messaging: [
        { sender: { id: 'psid_u1' }, recipient: { id: 'page_vn' }, message: { mid: 'm_1', text: 'Báo giá cước 50kg hàng đi Hà Nội' } },
        { sender: { id: 'psid_u2' }, recipient: { id: 'page_vn' }, message: { mid: 'm_2', text: 'Mã HS máy bơm nước' } },
      ],
    }],
  };
  const bodyStr = JSON.stringify(payload);

  // Sai HMAC -> 403
  const rBad = await fetch(`${base}/webhook/messenger/page_vn`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': 'sha256=deadbeef' },
    body: bodyStr,
  });
  assert.equal(rBad.status, 403);

  // Đúng HMAC trên raw Buffer UTF-8 -> 200 & parseAll đủ 2 event
  const rOk = await fetch(`${base}/webhook/messenger/page_vn`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': signFb(secret, bodyStr) },
    body: bodyStr,
  });
  assert.equal(rOk.status, 200);

  await waitFor(() => processed.length === 2);
  assert.equal(processed[0].chatId, 'fb:page_vn:psid_u1');
  assert.equal(processed[0].channel, 'messenger');
  assert.equal(processed[1].chatId, 'fb:page_vn:psid_u2');
  assert.equal(processed[1].text, 'Mã HS máy bơm nước');
});

test('T1401: POST /webhook/messenger/:accountId bỏ qua tài khoản disabled và isExcludedUser', async (t) => {
  const secret = 'fb_sec_excl';
  const processed = [];
  const fbCh = createMessengerChannel({ pageToken: 'pt', appSecret: secret });

  const accounts = {
    page_off: { accountId: 'page_off', enabled: false },
    page_on: { accountId: 'page_on', enabled: true },
  };

  const webhooks = createOmnichannelWebhooks({
    getAccount: (id) => accounts[id] ?? null,
    isExcludedUser: (accId, { userId }) => accId === 'page_on' && userId === 'psid_blocked',
    getMessengerChannel: () => fbCh,
    engine: { process: async (u) => { processed.push(u); return { ok: true }; } },
    log: silent,
  });

  const base = await startHttp(t, webhooks);

  const bodyOff = JSON.stringify({
    entry: [{ messaging: [{ sender: { id: 'psid_1' }, message: { mid: 'm_off', text: 'Alo' } }] }],
  });
  const resOff = await fetch(`${base}/webhook/messenger/page_off`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': signFb(secret, bodyOff) },
    body: bodyOff,
  });
  assert.equal(resOff.status, 200);
  const jsonOff = await resOff.json();
  assert.equal(jsonOff.skipped, 'account-disabled');

  const bodyMixed = JSON.stringify({
    entry: [{
      messaging: [
        { sender: { id: 'psid_blocked' }, recipient: { id: 'page_on' }, message: { mid: 'm_ex', text: 'Tin nội bộ riêng' } },
        { sender: { id: 'psid_normal' }, recipient: { id: 'page_on' }, message: { mid: 'm_ok', text: 'Khách hỏi giá' } },
      ],
    }],
  });
  const resOn = await fetch(`${base}/webhook/messenger/page_on`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': signFb(secret, bodyMixed) },
    body: bodyMixed,
  });
  assert.equal(resOn.status, 200);

  await waitFor(() => processed.length === 1);
  assert.equal(processed[0].chatId, 'fb:page_on:psid_normal');
});

test('T1401: Messenger isEcho nhân viên gõ tay nạp ngay (bỏ qua debouncer) -> handoff chuyển human tức thì (Điều II)', async (t) => {
  const secret = 'fb_sec_echo';
  const store = openStore(':memory:');
  t.after(() => store.close());
  const clock = fakeClock('2026-12-04T04:00:00.000Z');
  const fbCh = createMessengerChannel({
    pageToken: 'pt',
    appSecret: secret,
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => '{}' }),
  });
  const multi = createMultiChannel({ routes: { messenger: () => fbCh } });
  const gate = createGate({ store, channel: multi, now: clock.now, rules: { quietHours: false } });
  const config = { staffChatId: 'STAFF', staffUsers: new Set(), fbAppId: 'bot_app_id' };
  const handoff = createHandoff({ store, gate, config, now: clock.now });
  const queue = createQueue();
  const pack = {
    id: 'test-pack', ten: 'Test', version: '1', audience: 'public', priority: 50,
    match: () => true,
    handle: async () => ({ replies: [{ text: 'Bot trả lời' }] }),
  };
  const engine = createEngine({
    config, store, channel: multi, mcp: fakeMcp(), registry: createRegistry([pack]),
    gate, handoff, now: clock.now, log: silent, runTask: (k, fn) => queue.run(k, fn),
  });
  const debouncer = createDebouncer({ windowMs: 5000 });
  t.after(() => debouncer.flushAll());

  const webhooks = createOmnichannelWebhooks({
    getAccount: () => ({ accountId: 'page_1', enabled: true }),
    getMessengerChannel: () => fbCh,
    engine,
    debouncer,
    runTask: (k, fn) => queue.run(k, fn),
    log: silent,
  });

  const base = await startHttp(t, webhooks);

  const echoPayload = JSON.stringify({
    entry: [{
      messaging: [{
        sender: { id: 'page_1' },
        recipient: { id: 'psid_khach_9' },
        message: { mid: 'm_echo_1', is_echo: true, app_id: 'page_inbox_human', text: 'Em chào anh, để em kiểm tra đơn nhé' },
      }],
    }],
  });

  const res = await fetch(`${base}/webhook/messenger/page_1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': signFb(secret, echoPayload) },
    body: echoPayload,
  });
  assert.equal(res.status, 200);

  await waitFor(() => handoff.stateOf('fb:page_1:psid_khach_9') === 'human');
  assert.equal(debouncer.pendingCount(), 0);
});

test('T1401: Messenger khách gửi ảnh + chữ đi qua mediaMinio -> debouncer -> beforeEngine -> engine.process', async (t) => {
  const secret = 'fb_sec_pipe';
  const fbCh = createMessengerChannel({ pageToken: 'pt', appSecret: secret });
  const ingested = [];
  const beforeCalls = [];
  const engineCalls = [];
  const accObj = { accountId: 'page_pipe', enabled: true, persona: { tone: 'formal' } };
  const debouncer = createDebouncer({ windowMs: 40 });
  t.after(() => debouncer.flushAll());

  const webhooks = createOmnichannelWebhooks({
    getAccount: () => accObj,
    getMessengerChannel: () => fbCh,
    debouncer,
    mediaMinio: {
      ingestFromUrl: async (url, meta) => {
        ingested.push({ url, meta });
        return { ok: true, storageUri: 'minio://zalo-bot-media/2026/12/04/abc.jpg' };
      },
    },
    beforeEngine: async (chatId, merged, acc) => {
      beforeCalls.push({ chatId, text: merged.text, photoUrl: merged.photoUrl, acc });
    },
    engine: {
      process: async (merged) => { engineCalls.push(merged); return { handled: 'ok' }; },
    },
    log: silent,
  });

  const base = await startHttp(t, webhooks);

  const p1 = JSON.stringify({
    entry: [{ messaging: [{ sender: { id: 'psid_p1' }, recipient: { id: 'page_pipe' }, message: { mid: 'm_p1', text: 'Anh gửi ảnh tem hàng' } }] }],
  });
  const p2 = JSON.stringify({
    entry: [{ messaging: [{ sender: { id: 'psid_p1' }, recipient: { id: 'page_pipe' }, message: { mid: 'm_p2', attachments: [{ type: 'image', payload: { url: 'https://cdn.example.test/tem.jpg' } }] } }] }],
  });

  await fetch(`${base}/webhook/messenger/page_pipe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': signFb(secret, p1) },
    body: p1,
  });
  await fetch(`${base}/webhook/messenger/page_pipe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': signFb(secret, p2) },
    body: p2,
  });

  await waitFor(() => engineCalls.length === 1);
  assert.equal(ingested.length, 1);
  assert.equal(ingested[0].url, 'https://cdn.example.test/tem.jpg');
  assert.equal(ingested[0].meta.convId, 'fb:page_pipe:psid_p1');

  assert.equal(beforeCalls.length, 1);
  assert.equal(beforeCalls[0].chatId, 'fb:page_pipe:psid_p1');
  assert.equal(beforeCalls[0].acc, accObj);
  assert.equal(engineCalls[0].chatId, 'fb:page_pipe:psid_p1');
  assert.equal(engineCalls[0].text, 'Anh gửi ảnh tem hàng');
  assert.equal(engineCalls[0].photoUrl, 'https://cdn.example.test/tem.jpg');
});

test('T1401: POST /webhook/zalo-oa/:accountId kiểm MAC/secret, prefix oa:<accountId>:<chatId>, lỗi 403/400/413', async (t) => {
  const oaSecret = 'oa_secret_key_1';
  const appId = 'oa_app_9001';
  const oaCh = createZaloOaChannel({ oaToken: 'oa-tok', oaSecret, appId });
  const processed = [];

  const webhooks = createOmnichannelWebhooks({
    getAccount: (id) => (id === 'oa_main' ? { accountId: 'oa_main', enabled: true } : null),
    getZaloOaChannel: () => oaCh,
    engine: { process: async (u) => { processed.push(u); return { ok: true }; } },
    maxBodyBytes: 512,
    log: silent,
  });

  const base = await startHttp(t, webhooks);

  const payload = {
    event_name: 'user_send_text',
    app_id: appId,
    sender: { id: 'oa_khach_55', name: 'Chị Lan' },
    message: { msg_id: 'oa_m_1', text: 'Tư vấn nhập khẩu máy nén khí' },
  };
  const bodyStr = JSON.stringify(payload);
  const ts = '1733300000';
  const mac = signOaMac(appId, bodyStr, ts, oaSecret);

  // Chữ ký MAC hợp lệ
  const rMac = await fetch(`${base}/webhook/zalo-oa/oa_main`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-zevent-signature': `mac=${mac}`,
      'x-zevent-timestamp': ts,
    },
    body: bodyStr,
  });
  assert.equal(rMac.status, 200);
  await waitFor(() => processed.length === 1);
  assert.equal(processed[0].chatId, 'oa:oa_main:oa_khach_55');
  assert.equal(processed[0].channel, 'zalo-oa');

  // Sai chữ ký -> 403
  const rBadSig = await fetch(`${base}/webhook/zalo-oa/oa_main`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-oa-secret-token': 'wrong' },
    body: bodyStr,
  });
  assert.equal(rBadSig.status, 403);

  // Secret token đúng nhưng JSON hỏng -> 400
  const rBadJson = await fetch(`${base}/webhook/zalo-oa/oa_main`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-oa-secret-token': oaSecret },
    body: '{broken-json',
  });
  assert.equal(rBadJson.status, 400);

  // Vượt maxBodyBytes -> 413
  const rTooBig = await fetch(`${base}/webhook/zalo-oa/oa_main`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-oa-secret-token': oaSecret },
    body: JSON.stringify({ pad: 'x'.repeat(700) }),
  });
  assert.equal(rTooBig.status, 413);
});

test('T1401: POST /webhook/zalo-oa/:accountId xử lý oa_send_text isEcho tức thì & lọc disabled/excluded', async (t) => {
  const oaSecret = 'oa_secret_echo';
  const store = openStore(':memory:');
  t.after(() => store.close());
  const clock = fakeClock('2026-12-04T04:00:00.000Z');
  const oaCh = createZaloOaChannel({ oaToken: 'oa-tok', oaSecret });
  const multi = createMultiChannel({ routes: { zaloOa: () => oaCh } });
  const gate = createGate({ store, channel: multi, now: clock.now, rules: { quietHours: false } });
  const config = { staffChatId: 'STAFF', staffUsers: new Set(), zaloOaAppId: 'bot_oa_app' };
  const handoff = createHandoff({ store, gate, config, now: clock.now });
  const engine = createEngine({
    config, store, channel: multi, mcp: fakeMcp(), registry: createRegistry([]),
    gate, handoff, now: clock.now, log: silent,
  });
  const debouncer = createDebouncer({ windowMs: 5000 });
  t.after(() => debouncer.flushAll());

  const accounts = {
    oa_1: { accountId: 'oa_1', enabled: true },
    oa_off: { accountId: 'oa_off', enabled: false },
  };
  const webhooks = createOmnichannelWebhooks({
    getAccount: (id) => accounts[id] ?? null,
    isExcludedUser: (_id, { userId }) => userId === 'oa_vip_private',
    getZaloOaChannel: () => oaCh,
    engine,
    debouncer,
    log: silent,
  });
  const base = await startHttp(t, webhooks);

  // 1. Tài khoản disabled -> 200 skipped
  const rOff = await fetch(`${base}/webhook/zalo-oa/oa_off`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-oa-secret-token': oaSecret },
    body: JSON.stringify({ event_name: 'user_send_text', sender: { id: 'u1' }, message: { msg_id: 'm1', text: 'hi' } }),
  });
  assert.equal(rOff.status, 200);
  assert.equal((await rOff.json()).skipped, 'account-disabled');

  // 2. Excluded user -> không tạo conversation
  await fetch(`${base}/webhook/zalo-oa/oa_1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-oa-secret-token': oaSecret },
    body: JSON.stringify({ event_name: 'user_send_text', sender: { id: 'oa_vip_private' }, message: { msg_id: 'm_ex', text: 'tin riêng' } }),
  });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(store.convs.get('oa:oa_1:oa_vip_private'), null);

  // 3. oa_send_text (echo nhân viên) -> chuyển human tức thì, không qua debouncer
  const rEcho = await fetch(`${base}/webhook/zalo-oa/oa_1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-oa-secret-token': oaSecret },
    body: JSON.stringify({
      event_name: 'oa_send_text',
      app_id: 'human_oa_portal',
      recipient: { id: 'oa_khach_77' },
      sender: { id: 'oa_1' },
      message: { msg_id: 'oa_echo_77', text: 'Chào bạn, bên mình báo giá ngay ạ' },
    }),
  });
  assert.equal(rEcho.status, 200);
  await waitFor(() => handoff.stateOf('oa:oa_1:oa_khach_77') === 'human');
  assert.equal(debouncer.pendingCount(), 0);
});

test('T1401: Điều IX — log lỗi luôn bọc redact(), đường dẫn khác trả false, sai method trả 405', async (t) => {
  const secretToken = 'Bearer topSecretTokenValue1234567890abcdef';
  const loggedErrors = [];
  const fbCh = createMessengerChannel({ pageToken: 'pt', appSecret: 'sec_log' });

  const webhooks = createOmnichannelWebhooks({
    getAccount: () => ({ accountId: 'p1', enabled: true }),
    getMessengerChannel: () => fbCh,
    engine: {
      process: async () => {
        throw new Error(`Upstream failed with ${secretToken}`);
      },
    },
    log: {
      info() {},
      warn: (...a) => loggedErrors.push(a.join(' ')),
      error: (...a) => loggedErrors.push(a.join(' ')),
    },
  });

  const base = await startHttp(t, webhooks);

  // Đường dẫn không thuộc omnichannel-webhooks -> handler trả false -> server test trả 404
  const rOther = await fetch(`${base}/api/other/route`);
  assert.equal(rOther.status, 404);
  assert.equal((await rOther.json()).error, 'unmatched-route');

  // Sai method -> 405
  const r405Fb = await fetch(`${base}/webhook/messenger/p1`, { method: 'PUT' });
  assert.equal(r405Fb.status, 405);
  const r405Oa = await fetch(`${base}/webhook/zalo-oa/oa1`, { method: 'GET' });
  assert.equal(r405Oa.status, 405);

  // Lỗi từ engine bị redact trước khi log
  const bodyStr = JSON.stringify({
    entry: [{ messaging: [{ sender: { id: 'psid_log' }, message: { mid: 'm_log', text: 'test' } }] }],
  });
  await fetch(`${base}/webhook/messenger/p1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': signFb('sec_log', bodyStr) },
    body: bodyStr,
  });

  await waitFor(() => loggedErrors.length >= 1);
  assert.equal(loggedErrors[0].includes('topSecretTokenValue1234567890abcdef'), false);
  assert.equal(loggedErrors[0].includes('Bearer ***'), true);
});

test('T1401: Luồng E2E hoàn chỉnh Webhook -> Engine -> Gate -> MultiChannel -> đúng token từng Page/OA', async (t) => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const clock = fakeClock('2026-12-04T04:00:00.000Z');
  const sentOutbound = [];

  const fbPageA = createMessengerChannel({
    pageToken: 'page_tok_A',
    appSecret: 'sec_page_A',
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(init.body);
      if (body.message) sentOutbound.push({ kind: 'fb', auth: init.headers.Authorization, body });
      return { ok: true, status: 200, json: async () => ({}), text: async () => '{}' };
    },
  });
  const fbPageB = createMessengerChannel({
    pageToken: 'page_tok_B',
    appSecret: 'sec_page_B',
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(init.body);
      if (body.message) sentOutbound.push({ kind: 'fb', auth: init.headers.Authorization, body });
      return { ok: true, status: 200, json: async () => ({}), text: async () => '{}' };
    },
  });
  const oaMain = createZaloOaChannel({
    oaToken: 'oa_tok_main',
    oaSecret: 'sec_oa_main',
    fetchImpl: async (_url, init) => {
      sentOutbound.push({ kind: 'oa', token: init.headers.access_token, body: JSON.parse(init.body) });
      return { ok: true, status: 200, json: async () => ({ error: 0 }) };
    },
  });

  const fbMap = new Map([['page_a', fbPageA], ['page_b', fbPageB]]);
  const oaMap = new Map([['oa_main', oaMain]]);

  const multi = createMultiChannel({
    routes: {
      messenger: (id) => fbMap.get(id),
      zaloOa: (id) => oaMap.get(id),
    },
  });

  const gate = createGate({ store, channel: multi, now: clock.now, rules: { quietHours: false } });
  const config = { staffChatId: 'STAFF', staffUsers: new Set() };
  const handoff = createHandoff({ store, gate, config, now: clock.now });
  const queue = createQueue();
  const pack = {
    id: 'omni-echo', ten: 'Omni', version: '1', audience: 'public', priority: 50,
    match: () => true,
    handle: async (turn) => ({ replies: [{ text: `Đáp [${turn.convId}]: ${turn.text}` }] }),
  };
  const engine = createEngine({
    config, store, channel: multi, mcp: fakeMcp(), registry: createRegistry([pack]),
    gate, handoff, now: clock.now, log: silent, runTask: (k, fn) => queue.run(k, fn),
  });

  const webhooks = createOmnichannelWebhooks({
    getAccount: (id) => ({ accountId: id, enabled: true }),
    getMessengerChannel: (id) => fbMap.get(id) ?? null,
    getZaloOaChannel: (id) => oaMap.get(id) ?? null,
    engine,
    runTask: (k, fn) => queue.run(k, fn),
    log: silent,
  });

  const base = await startHttp(t, webhooks);

  const bA = JSON.stringify({ entry: [{ messaging: [{ sender: { id: 'u_shared' }, message: { mid: 'mA', text: 'Từ Page A' } }] }] });
  const bB = JSON.stringify({ entry: [{ messaging: [{ sender: { id: 'u_shared' }, message: { mid: 'mB', text: 'Từ Page B' } }] }] });
  const bOa = JSON.stringify({ event_name: 'user_send_text', sender: { id: 'u_shared' }, message: { msg_id: 'mOa', text: 'Từ OA' } });

  await fetch(`${base}/webhook/messenger/page_a`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': signFb('sec_page_A', bA) },
    body: bA,
  });
  await fetch(`${base}/webhook/messenger/page_b`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': signFb('sec_page_B', bB) },
    body: bB,
  });
  await fetch(`${base}/webhook/zalo-oa/oa_main`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-oa-secret-token': 'sec_oa_main' },
    body: bOa,
  });

  await waitFor(() => sentOutbound.length === 3);

  const outA = sentOutbound.find((x) => x.auth === 'Bearer page_tok_A');
  const outB = sentOutbound.find((x) => x.auth === 'Bearer page_tok_B');
  const outOa = sentOutbound.find((x) => x.token === 'oa_tok_main');

  assert.equal(outA.body.recipient.id, 'u_shared');
  assert.equal(outA.body.message.text, 'Đáp [fb:page_a:u_shared]: Từ Page A');

  assert.equal(outB.body.recipient.id, 'u_shared');
  assert.equal(outB.body.message.text, 'Đáp [fb:page_b:u_shared]: Từ Page B');

  assert.equal(outOa.body.recipient.user_id, 'u_shared');
  assert.equal(outOa.body.message.text, 'Đáp [oa:oa_main:u_shared]: Từ OA');
});
