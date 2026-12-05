// Kiểm thử E2E T1404: Hợp nhất Omnichannel Hub (WebChat, Messenger, Zalo OA, Nick CN, Bàn Lễ Tân /ban-le-tan, Identity Stitch, ai-live-v1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createOmnichannelApp } from '../../services/omnichannel/server.js';
import { createWebchatDemoApp } from '../../services/webchat-demo/server.js';

const ROOT = process.cwd();
const ADMIN_TOKEN = 'omni-e2e-admin-secret';
const BRIDGE_SECRET = 'omni-e2e-bridge-secret';
const FB_APP_SECRET = 'fb-app-secret-e2e';
const FB_VERIFY = 'fb-verify-e2e';
const OA_SECRET = 'oa-secret-e2e';
const SAMPLE_PHONE = '0987654321';
const silent = { info() {}, warn() {}, error() {}, log() {} };

const signFb = (rawBody) => 'sha256=' + createHmac('sha256', FB_APP_SECRET).update(rawBody).digest('hex');
const signOa = (appId, rawBody, ts) => createHash('sha256').update(`${appId}${rawBody}${ts}${OA_SECRET}`).digest('hex');

function makeClock(start = '2026-12-04T09:00:00+07:00') {
  let ms = Date.parse(start);
  const now = () => new Date(ms);
  now.advance = (d) => { ms += d; };
  return now;
}

async function startApp(extra = {}) {
  const clock = makeClock();
  const outboundFb = [];
  const outboundOa = [];
  const outboundBridge = [];
  const mcpCalls = [];

  const app = await createOmnichannelApp({
    dataDir: ':memory:',
    debounceMs: 15,
    requireVisitorToken: false,
    adminToken: ADMIN_TOKEN,
    geminiKey: '',
    now: clock,
    log: silent,
    mcp: {
      async listTools() { return [{ name: 'phan_loai_hs' }, { name: 'tra_cuoc' }]; },
      async callTool(name, args) { mcpCalls.push({ name, args }); return { ok: true, maHs: '85094000' }; },
    },
    env: {
      ZALO_BOT_NAO_KEY: 'zalo-bao-nao-key-e2e',
      WEBCHAT_ALLOWED_ORIGINS: 'https://uythacnhapkhau.com',
      ...(extra.env || {}),
    },
    getAccount: async (accountId) => {
      if (accountId === 'fanpage-a') return { accountId, platform: 'fb_page', accessToken: 'fb-tok-a', webhookSecret: FB_APP_SECRET, verifyToken: FB_VERIFY, enabled: true, updatedAt: '1' };
      if (accountId === 'oa-main') return { accountId, platform: 'zalo_oa', externalId: 'oa-main', accessToken: 'oa-tok-a', webhookSecret: OA_SECRET, enabled: true, updatedAt: '1' };
      return null;
    },
    channelFetch: async (url, init) => {
      const body = init?.body ? JSON.parse(init.body) : {};
      const headers = init?.headers || {};
      if (String(url).includes('graph.facebook.com')) outboundFb.push({ url, headers, body });
      else if (String(url).includes('openapi.zalo.me')) outboundOa.push({ url, headers, body });
      return new Response(JSON.stringify({ message_id: 'm_1', error: 0 }), { status: 200 });
    },
    personalBridgeSecret: BRIDGE_SECRET,
    personalBridgeTargets: {
      'zalo_personal:nick-a': {
        async deliverOutbound(payload) { outboundBridge.push(payload); return { ok: true, sent: true }; },
      },
    },
    ...extra,
  });

  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const { port } = app.server.address();
  return { app, base: `http://127.0.0.1:${port}`, outboundFb, outboundOa, outboundBridge, clock };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('E2E 1: WebChat + CORS whitelist + Bàn Lễ Tân /ban-le-tan & nhân viên trả lời làm bot im', async () => {
  const { app, base } = await startApp();
  try {
    const uiRes = await fetch(`${base}/ban-le-tan`);
    assert.equal(uiRes.status, 200);
    assert.match(await uiRes.text(), /Bàn Lễ Tân Đa Kênh/);
    assert.equal((await fetch(`${base}/ban-le-tan/app.js`)).status, 200);
    assert.equal((await fetch(`${base}/reception/app.js`)).status, 200);
    assert.equal((await fetch(`${base}/webchat/widget.js`)).status, 200);

    const optRes = await fetch(`${base}/api/webchat/messages`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://uythacnhapkhau.com' },
    });
    assert.equal(optRes.status, 204);
    assert.equal(optRes.headers.get('access-control-allow-origin'), 'https://uythacnhapkhau.com');

    const post = await fetch(`${base}/api/webchat/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorId: 'vis_e2e_001', text: 'Xin chào em muốn tư vấn nhập hàng từ Trung Quốc' }),
    });
    assert.equal(post.status, 200);
    await wait(90);

    const hist1 = await (await fetch(`${base}/api/webchat/messages?visitorId=vis_e2e_001`)).json();
    assert.ok(hist1.messages.some((m) => m.speaker === 'bot'), 'bot phải trả lời lượt chào WebChat');

    const claim = await fetch(`${base}/api/staff/convs/web%3Avis_e2e_001/state`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ADMIN_TOKEN}`, 'Content-Type': 'application/json', 'x-staff-id': 'nv-01' },
      body: JSON.stringify({ action: 'claim' }),
    });
    assert.equal(claim.status, 200);

    const reply = await fetch(`${base}/api/staff/convs/web%3Avis_e2e_001/reply`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ADMIN_TOKEN}`, 'Content-Type': 'application/json', 'x-staff-id': 'nv-01', 'x-staff-name': encodeURIComponent('Anh Thắng') },
      body: JSON.stringify({ text: 'Chào bạn, bên mình hỗ trợ ngay nhé', idemKey: 'idem-e2e-1' }),
    });
    assert.equal(reply.status, 200);

    const countBefore = app.store.messages.recent('web:vis_e2e_001', 20).filter((m) => m.speaker === 'bot').length;
    await fetch(`${base}/api/webchat/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorId: 'vis_e2e_001', text: 'Nhờ kiểm tra thêm mã này ạ' }),
    });
    await wait(90);
    const countAfter = app.store.messages.recent('web:vis_e2e_001', 20).filter((m) => m.speaker === 'bot').length;
    assert.equal(countAfter, countBefore, 'bot phải im 0 tin khi nhân viên đang cầm phòng');
  } finally {
    await app.close();
  }
});

test('E2E 2: Messenger webhook GET challenge + POST webhook trả lời qua multiChannel', async () => {
  const { app, base, outboundFb } = await startApp();
  try {
    const chRes = await fetch(`${base}/webhook/messenger/fanpage-a?hub.mode=subscribe&hub.verify_token=${FB_VERIFY}&hub.challenge=123456`);
    assert.equal(chRes.status, 200);
    assert.equal(await chRes.text(), '123456');

    const raw = JSON.stringify({
      object: 'page',
      entry: [{
        id: 'fanpage-a',
        messaging: [{ sender: { id: 'psid-99' }, recipient: { id: 'fanpage-a' }, timestamp: 1733280000000, message: { mid: 'mid.fb.1', text: 'Chào shop báo giá nhập khẩu tiểu ngạch ạ' } }],
      }],
    });
    const postRes = await fetch(`${base}/webhook/messenger/fanpage-a`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': signFb(raw) },
      body: raw,
    });
    assert.equal(postRes.status, 200);
    await wait(110);

    assert.ok(outboundFb.length >= 1, 'phản hồi Messenger phải đi qua multiChannel tới Graph API');
    assert.equal(outboundFb[0].body.recipient.id, 'psid-99');
    assert.ok(String(outboundFb[0].url).includes('fb-tok-a') || String(outboundFb[0].headers?.Authorization || '').includes('fb-tok-a'));
  } finally {
    await app.close();
  }
});

test('E2E 3: Zalo OA isEcho chuyển human tức thì -> khách nhắn tiếp bot im 100%', async () => {
  const { app, base, outboundOa } = await startApp();
  try {
    const ts = '1733280001000';
    const echoRaw = JSON.stringify({
      app_id: 'oa-main',
      event_name: 'oa_send_text',
      sender: { id: 'oa-main' },
      recipient: { id: 'uid-oa-9' },
      message: { msg_id: 'oa_echo_1', text: 'Nhân viên đang trực hỗ trợ anh' },
      timestamp: ts,
    });
    const r1 = await fetch(`${base}/webhook/zalo-oa/oa-main`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-zevent-timestamp': ts, 'x-zevent-signature': `mac=${signOa('oa-main', echoRaw, ts)}` },
      body: echoRaw,
    });
    assert.equal(r1.status, 200);
    await wait(60);
    assert.equal(app.handoff.stateOf('oa:oa-main:uid-oa-9'), 'human');

    const custRaw = JSON.stringify({
      app_id: 'oa-main',
      event_name: 'user_send_text',
      sender: { id: 'uid-oa-9' },
      recipient: { id: 'oa-main' },
      message: { msg_id: 'oa_cust_2', text: 'Gửi em báo giá nha' },
      timestamp: ts,
    });
    await fetch(`${base}/webhook/zalo-oa/oa-main`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-zevent-timestamp': ts, 'x-zevent-signature': `mac=${signOa('oa-main', custRaw, ts)}` },
      body: custRaw,
    });
    await wait(100);
    assert.equal(outboundOa.length, 0, 'bot không được trả lời sau khi thấy oa_send_text echo');
  } finally {
    await app.close();
  }
});

test('E2E 4: Cầu nối Nick cá nhân (/api/personal-bridge/inbound) & isEcho nhường chủ nick', async () => {
  const { app, base, outboundBridge } = await startApp();
  try {
    const r1 = await fetch(`${base}/api/personal-bridge/inbound`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${BRIDGE_SECRET}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        updateKey: 'pb_e2e_1',
        chatId: 'zalo_personal:nick-a:thread-77',
        userId: 'khach-77',
        userName: 'Anh Minh',
        text: 'Xin chào em muốn tìm nguồn hàng và báo giá vận chuyển',
        isEcho: false,
      }),
    });
    assert.equal(r1.status, 200);
    await wait(100);
    assert.ok(outboundBridge.length >= 1, 'phải đẩy tin ra qua bridge deliverOutbound');
    assert.equal(outboundBridge[0].threadId, 'thread-77');

    const beforeEchoCount = outboundBridge.length;
    await fetch(`${base}/api/personal-bridge/inbound`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${BRIDGE_SECRET}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        updateKey: 'pb_e2e_echo',
        chatId: 'zalo_personal:nick-a:thread-77',
        text: 'Để em gọi trực tiếp cho anh nhé',
        isEcho: true,
      }),
    });
    await wait(60);
    assert.equal(app.handoff.stateOf('zalo_personal:nick-a:thread-77'), 'human');

    await fetch(`${base}/api/personal-bridge/inbound`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${BRIDGE_SECRET}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        updateKey: 'pb_e2e_3',
        chatId: 'zalo_personal:nick-a:thread-77',
        text: 'Ok em gọi số này nha',
        isEcho: false,
      }),
    });
    await wait(90);
    assert.equal(outboundBridge.length, beforeEchoCount, 'chủ nick gõ tay rồi bot phải im 0 tin');
  } finally {
    await app.close();
  }
});

test('E2E 5: Cross-channel identity stitch + ZALO_BOT_NAO_KEY ai-live-v1 + Livesite demo /ban-le-tan', async () => {
  const { app, base } = await startApp();
  const demoApp = await createWebchatDemoApp({
    dataDir: ':memory:',
    debounceMs: 15,
    demoPanel: true,
    requireVisitorToken: false,
    geminiKey: '',
    log: silent,
    env: { ZALO_BOT_NAO_KEY: 'demo-zalo-nao-key' },
  });
  await new Promise((r) => demoApp.server.listen(0, '127.0.0.1', r));
  const demoBase = `http://127.0.0.1:${demoApp.server.address().port}`;
  try {
    // Khâu nối SĐT giữa WebChat và Nick Zalo cá nhân (ZALO-R2-03: WebChat chưa xác thực chỉ lưu leadPhone an toàn)
    await fetch(`${base}/api/webchat/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorId: 'vis_stitch_01', userName: 'Chị Lan', text: `Số của chị là ${SAMPLE_PHONE}` }),
    });
    await wait(80);
    await fetch(`${base}/api/personal-bridge/inbound`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${BRIDGE_SECRET}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        updateKey: 'pb_stitch_1',
        chatId: 'zalo_personal:nick-a:thread-stitch',
        userName: 'Lan XNK',
        text: `Nhắn lại qua Zalo nhé số ${SAMPLE_PHONE}`,
      }),
    });
    await wait(80);

    const pWebBefore = app.identityStitch.getProfileByConv('web:vis_stitch_01');
    const pZaloBefore = app.identityStitch.getProfileByConv('zalo_personal:nick-a:thread-stitch');
    assert.ok(pWebBefore?.personId && pZaloBefore?.personId);
    assert.notEqual(pWebBefore.personId, pZaloBefore.personId, 'WebChat chưa xác thực không được tự gộp sang Zalo cá nhân');
    assert.equal(pWebBefore.phoneVerified, false);
    assert.equal(app.identityStitch.getRawPhoneForLead('web:vis_stitch_01'), SAMPLE_PHONE);

    const wcGet = await (await fetch(`${base}/api/webchat/messages?visitorId=vis_stitch_01`)).json();
    assert.equal(wcGet.profile, null, 'GET /api/webchat/messages mặc định phải trả profile: null');

    // Sau bước xác thực OTP / Bàn Lễ Tân mới gộp chung personId đa kênh
    app.identityStitch.verifyPhone('web:vis_stitch_01', SAMPLE_PHONE);
    const pWeb = app.identityStitch.getProfileByConv('web:vis_stitch_01');
    const pZalo = app.identityStitch.getProfileByConv('zalo_personal:nick-a:thread-stitch');
    assert.equal(pWeb.personId, pZalo.personId, 'sau verifyPhone phải gộp chung 1 personId đa kênh');
    assert.equal(pWeb.phoneVerified, true);
    assert.ok(!JSON.stringify(pWeb).includes(SAMPLE_PHONE), 'hồ sơ trả ra phải che SĐT thô');

    // /api/brain/ai-live-v1 nhận ZALO_BOT_NAO_KEY
    const denied = await fetch(`${base}/api/brain/ai-live-v1`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cauHoi: 'Thủ tục nhập khẩu là gì' }),
    });
    assert.equal(denied.status, 401);

    const allowed = await fetch(`${base}/api/brain/ai-live-v1`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer zalo-bao-nao-key-e2e' },
      body: JSON.stringify({ kenh: 'web-1-1', phienKey: 'p-1', cauHoi: 'Ủy thác nhập khẩu OZ tính phí thế nào?' }),
    });
    assert.equal(allowed.status, 200);
    const aiBody = await allowed.json();
    assert.equal(aiBody.ok, true);

    // /health & /metrics trên Omnichannel Hub
    const hRes = await (await fetch(`${base}/health`)).json();
    assert.equal(hRes.service, 'oz-omnichannel-hub');
    assert.equal((await fetch(`${base}/metrics`)).status, 200);

    // Livesite Demo /ban-le-tan có data-demo="1" & /demo-api/neural-status có receptionConsole
    const demoRcp = await (await fetch(`${demoBase}/ban-le-tan`)).text();
    assert.match(demoRcp, /data-demo="1"/);
    const ns = await (await fetch(`${demoBase}/demo-api/neural-status`)).json();
    assert.equal(ns.receptionConsole, '/ban-le-tan');
    assert.equal(ns.channelsReady.length, 6);

    // Điều I: không có .sendText( hay .sendVoice( trong services/
    for (const rel of ['services/omnichannel/channels-setup.js', 'services/omnichannel/server.js', 'services/webchat-demo/server.js']) {
      const code = readFileSync(join(ROOT, rel), 'utf8');
      assert.ok(!code.includes('.sendText(') && !code.includes('.sendVoice('), `${rel} vi phạm Điều I`);
      assert.ok(code.split('\n').length < 300, `${rel} vượt 300 dòng (Điều VI)`);
    }
  } finally {
    await demoApp.close();
    await app.close();
  }
});

test('E2E 6: Dùng createChannelAccounts thật (CHANNEL_ACCOUNTS_KEY), fallback default đa nền tảng & /metrics?since= sai 400', async () => {
  const clock = makeClock();
  const keyHex = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const outboundFb = [];
  const outboundOa = [];
  const app = await createOmnichannelApp({
    dataDir: ':memory:',
    accountsDbPath: ':memory:',
    debounceMs: 15,
    adminToken: ADMIN_TOKEN,
    geminiKey: '',
    now: clock,
    log: silent,
    mcp: { async listTools() { return [{ name: 'phan_loai_hs' }]; }, async callTool() { return { ok: true }; } },
    env: {
      CHANNEL_ACCOUNTS_KEY: keyHex,
      FB_PAGE_TOKEN: 'fb-env-def',
      FB_APP_SECRET: FB_APP_SECRET,
      FB_VERIFY_TOKEN: FB_VERIFY,
      ZALO_OA_ACCESS_TOKEN: 'oa-env-def',
      ZALO_OA_SECRET: OA_SECRET,
      ZALO_OA_APP_ID: 'oa-default-id',
    },
    channelFetch: async (url, init) => {
      const body = init?.body ? JSON.parse(init.body) : {};
      if (String(url).includes('graph.facebook.com')) outboundFb.push({ url, body });
      else if (String(url).includes('openapi.zalo.me')) outboundOa.push({ url, body });
      return new Response(JSON.stringify({ message_id: 'm_env', error: 0 }), { status: 200 });
    },
  });
  app.adapters.channelAccounts.upsertAccount({
    accountId: 'page-db',
    platform: 'fb_page',
    externalId: 'page-db',
    accessToken: 'fb-db-tok',
    webhookSecret: FB_APP_SECRET,
    excludedUsers: ['vip-excluded'],
    enabled: true,
  });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  try {
    // 1. User nằm trong excludedUsers của DB bị chặn im lặng
    const excludedRaw = JSON.stringify({
      object: 'page',
      entry: [{ id: 'page-db', messaging: [{ sender: { id: 'vip-excluded' }, recipient: { id: 'page-db' }, timestamp: 1733280000000, message: { mid: 'mid.ex.1', text: 'Xin chào' } }] }],
    });
    const exRes = await fetch(`${base}/webhook/messenger/page-db`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': signFb(excludedRaw) },
      body: excludedRaw,
    });
    assert.equal(exRes.status, 200);
    await wait(70);
    assert.equal(outboundFb.length, 0, 'user bị loại trừ trong DB không được nhận tin trả lời');

    // 2. Fallback accountId='default' phân biệt FB vs Zalo OA khi cả 2 env đều set
    const ts = '1733280005000';
    const oaDefRaw = JSON.stringify({
      app_id: 'oa-default-id',
      event_name: 'user_send_text',
      sender: { id: 'uid-oa-def' },
      recipient: { id: 'oa-default-id' },
      message: { msg_id: 'oa_def_1', text: 'Xin chào em cần tìm nguồn hàng' },
      timestamp: ts,
    });
    const oaRes = await fetch(`${base}/webhook/zalo-oa/default`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-zevent-timestamp': ts, 'x-zevent-signature': `mac=${signOa('oa-default-id', oaDefRaw, ts)}` },
      body: oaDefRaw,
    });
    assert.equal(oaRes.status, 200);
    await wait(90);
    assert.ok(outboundOa.length >= 1, 'fallback default Zalo OA phải trả lời đúng qua OpenAPI thay vì nhầm FB');

    // 3. /metrics?since= sai ISO trả 400
    assert.equal((await fetch(`${base}/metrics?since=not-a-date`)).status, 400);
  } finally {
    await app.close();
  }
});

test('E2E 7 (ZALO-R4-06 #5): omnichannel đồng bộ capVoiceDay theo VOICE_REPLIES & CAP_VOICE_DAY', async () => {
  const { app: summaryApp } = await startApp({ env: { VOICE_REPLIES: 'summary', CAP_VOICE_DAY: '' } });
  try {
    assert.deepEqual(summaryApp.voiceConfig, { voiceReplies: 'summary', capVoiceDay: 50 });
    const res = await summaryApp.gate.send({
      idemKey: 'e2e-v-1', chatId: 'web:e2e-v', convId: 'web:e2e-v',
      kind: 'voice', text: 'Xin chào', voiceUrl: 'https://x/v.ogg', inReplyToAt: new Date().toISOString(),
    });
    assert.notEqual(res.reason, 'cap:voice');
  } finally {
    await summaryApp.close();
  }

  const { app: zeroApp } = await startApp({ env: { VOICE_REPLIES: 'summary', CAP_VOICE_DAY: '0' } });
  try {
    assert.deepEqual(zeroApp.voiceConfig, { voiceReplies: 'summary', capVoiceDay: 0 });
    const res = await zeroApp.gate.send({
      idemKey: 'e2e-v-0', chatId: 'web:e2e-v0', convId: 'web:e2e-v0',
      kind: 'voice', text: 'Xin chào', voiceUrl: 'https://x/v.ogg', inReplyToAt: new Date().toISOString(),
    });
    assert.equal(res.decision, 'defer');
    assert.equal(res.reason, 'cap:voice');
  } finally {
    await zeroApp.close();
  }
});
