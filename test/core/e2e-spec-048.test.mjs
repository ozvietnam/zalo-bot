// E2E Spec 048: nối oz-khach-api + vá rơi nguồn WebChat/Messenger + phân luồng 4 làn & webhook BVDLCN (HTTP thật port 0).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHmac } from 'node:crypto';
import { createWebchatDemoApp } from '../../services/webchat-demo/server.js';
import { createOmnichannelApp } from '../../services/omnichannel/server.js';
import { taoChuKyOutbox } from '../../core/khach-api-adapter.js';
import { SPAM_STATIC_REPLY } from '../../core/triage-router.js';

const silent = { info() {}, warn() {}, error() {} };
const waitFor = async (fn, ms = 4000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('timeout waitFor E2E 048');
};

test('E2E Spec 048: WebChat UTM/ttclid, SPAM 0-LLM, oz-khach-api 409 HUMAN, BVDLCN outbox & Messenger referral', async (t) => {
  const recorded = { truyNguyen: [], capNhat: [] };
  let force409Conv = null;
  let forceRemoteHumanConv = null;
  const mockKhachSrv = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    res.setHeader('Content-Type', 'application/json');
    if (req.headers.authorization !== 'Bearer oz-khach-e2e-key') {
      res.writeHead(401); res.end(JSON.stringify({ ok: false, loi: 'UNAUTHORIZED' })); return;
    }
    if (url.pathname === '/api/v1/khach/ngu-canh') {
      const isHuman = body.dinhDanhKenh === forceRemoteHumanConv;
      res.writeHead(200);
      res.end(JSON.stringify({
        ok: true, timThay: true, cuocId: '11111111-1111-4111-8111-111111111111', khachId: '22222222-2222-4222-8222-222222222222',
        phienBan: 2, trangThaiPhong: isHuman ? 'HUMAN' : 'MO', daXacThuc: true, coSalePhuTrach: false,
        nguCanhLoiNhac: 'Từng hỏi cước Quảng Châu về Hà Nội',
      }));
      return;
    }
    if (url.pathname === '/api/v1/khach/snapshot') {
      const dd = url.searchParams.get('dinhDanhKenh');
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true, daXacThuc: true, vongDoi: 'DANG_HOI_GIA', trangThaiPhong: dd === forceRemoteHumanConv ? 'HUMAN' : 'MO' }));
      return;
    }
    if (url.pathname === '/api/v1/khach/truy-nguyen-nguon') {
      recorded.truyNguyen.push(body);
      res.writeHead(200); res.end(JSON.stringify({ ok: true })); return;
    }
    if (url.pathname === '/api/v1/khach/cap-nhat-luot') {
      recorded.capNhat.push(body);
      if (body.dinhDanhKenh === force409Conv) {
        res.writeHead(409);
        res.end(JSON.stringify({ ok: false, loi: 'PHIEN_BAN_CU_HUMAN', trangThaiPhong: 'HUMAN', phienBanHienTai: 9 }));
        return;
      }
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true, cuocId: '11111111-1111-4111-8111-111111111111', phienBan: (body.phienBan || 1) + 1 }));
      return;
    }
    res.writeHead(404); res.end(JSON.stringify({ ok: false }));
  });
  await new Promise((r) => mockKhachSrv.listen(0, '127.0.0.1', r));
  t.after(() => mockKhachSrv.close());
  const khachUrl = `http://127.0.0.1:${mockKhachSrv.address().port}`;

  let geminiCalls = 0;
  const outboxSecret = 'oz-outbox-secret-048';
  const app = await createWebchatDemoApp({
    dataDir: ':memory:', debounceMs: 10, requireVisitorToken: false, adminToken: 'adm-048', log: silent,
    geminiKey: 'fake-gemini-key', khachApiUrl: khachUrl, khachApiKey: 'oz-khach-e2e-key', khachOutboxSecret: outboxSecret,
    mcp: { async listTools() { return [{ name: 'phan_loai_hs' }]; }, async callTool() { return { ok: true }; } },
    brainFetch: async () => {
      geminiCalls++;
      return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"intent":"chat_le_tan","reply":"Dạ em đã ghi nhận nhu cầu lô 500kg ạ!"}' }] } }] }) };
    },
  });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  t.after(async () => { await app.close(); });
  const base = `http://127.0.0.1:${app.server.address().port}`;

  // 1. Webchat /session với UTM + ttclid -> lưu FIRST_TOUCH bất biến & hiện ở /api/staff/convs
  const sRes = await fetch(`${base}/api/webchat/session`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorId: 'vis_048_utm', utm_source: 'tiktok', utm_campaign: 'tet_2027', ttclid: 'tt_abc', landingUrl: 'https://uythacnhapkhau.com/?ttclid=tt_abc' }),
  });
  assert.equal(sRes.status, 200);

  // 2. SPAM_DO_GIA -> trả lời tĩnh 0 cuộc gọi Gemini
  const spamBefore = geminiCalls;
  await fetch(`${base}/api/webchat/messages`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorId: 'vis_048_spam', text: 'Tuyển CTV việc nhẹ lương cao nổ hũ kubet 2026' }),
  });
  await waitFor(() => app.store.messages.recent('web:vis_048_spam', 10).some((m) => m.speaker === 'bot'));
  const spamMsgs = app.store.messages.recent('web:vis_048_spam', 10);
  assert.equal(geminiCalls, spamBefore, 'SPAM_DO_GIA không được gọi LLM');
  assert.equal(spamMsgs.find((m) => m.speaker === 'bot').text, SPAM_STATIC_REPLY);

  // 3. Lượt thường + mô phỏng 409 PHIEN_BAN_CU_HUMAN -> ép chuyển local sang HUMAN
  force409Conv = 'web:vis_048_utm';
  await fetch(`${base}/api/webchat/messages`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorId: 'vis_048_utm', text: 'Báo cước 500kg đồ gia dụng từ Quảng Châu về Hà Nội' }),
  });
  await waitFor(() => app.handoff.stateOf('web:vis_048_utm') === 'human');
  assert.equal(app.handoff.stateOf('web:vis_048_utm'), 'human');

  // Kiểm tra /api/staff/convs trả attribution FIRST_TOUCH cho lễ tân ERP
  const staffConvs = await (await fetch(`${base}/api/staff/convs`, { headers: { Authorization: 'Bearer adm-048' } })).json();
  const visRow = staffConvs.items.find((x) => x.convId === 'web:vis_048_utm');
  assert.ok(visRow?.attribution?.nguonFirstTouch, 'ERP reception phải thấy nguồn FIRST_TOUCH');

  // Kiểm tra remote HUMAN từ ngu-canh -> bot im 0 tin (Điều II)
  forceRemoteHumanConv = 'web:vis_048_remote_human';
  await fetch(`${base}/api/webchat/messages`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorId: 'vis_048_remote_human', text: 'Alo bên mình ơi' }),
  });
  await waitFor(() => app.handoff.stateOf('web:vis_048_remote_human') === 'human');
  assert.equal(app.store.messages.recent('web:vis_048_remote_human', 10).filter((m) => m.speaker === 'bot').length, 0);

  // 4. Outbox webhook XOA_DU_LIEU_BVDLCN ký X-OZ-Chu-Ky + X-OZ-Timestamp xóa sạch dữ liệu visitor
  const obPayload = JSON.stringify({
    outboxId: 'ob_e2e_048', suKien: 'XOA_DU_LIEU_BVDLCN',
    duLieu: { lyDo: 'YEU_CAU_XOA_BVDLCN', cacLienKetKenh: [{ kenh: 'web_letan', dinhDanhKenh: 'vis_048_utm' }] },
  });
  const tsSec = String(Math.floor(Date.now() / 1000));
  const badOb = await fetch(`${base}/api/webhooks/khach-outbox`, { method: 'POST', headers: { 'X-OZ-Chu-Ky': 'sha256=deadbeef', 'X-OZ-Timestamp': tsSec }, body: obPayload });
  assert.equal(badOb.status, 401);
  const okOb = await fetch(`${base}/api/webhooks/khach-outbox`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-OZ-Timestamp': tsSec, 'X-OZ-Chu-Ky': taoChuKyOutbox(obPayload, outboxSecret, tsSec) },
    body: obPayload,
  });
  assert.equal(okOb.status, 200);
  assert.equal(app.store.messages.recent('web:vis_048_utm', 10).length, 0);

  // 5. Messenger postback referral & is_echo + human follow-up qua Omnichannel Hub nối oz-khach-api
  const fbSecret = 'fb-app-sec-048';
  const omni = await createOmnichannelApp({
    dataDir: ':memory:', accountsDbPath: ':memory:', debounceMs: 10, adminToken: 'omni-048', log: silent, geminiKey: '',
    fbPageToken: 'ptok_048', fbAppSecret: fbSecret, fbVerifyToken: 'vtok_048',
    env: {
      FB_PAGE_ID: 'pg_048', FB_PAGE_TOKEN: 'ptok_048', FB_APP_SECRET: fbSecret, FB_VERIFY_TOKEN: 'vtok_048',
      OZ_KHACH_API_URL: khachUrl, OZ_KHACH_INTERNAL_KEY: 'oz-khach-e2e-key',
    },
  });
  await new Promise((r) => omni.server.listen(0, '127.0.0.1', r));
  t.after(async () => { await omni.close(); });
  const omniBase = `http://127.0.0.1:${omni.server.address().port}`;
  const sendFb = (entry) => {
    const body = JSON.stringify({ object: 'page', entry: [entry] });
    const sig = 'sha256=' + createHmac('sha256', fbSecret).update(body).digest('hex');
    return fetch(`${omniBase}/webhook/messenger/pg_048`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': sig }, body,
    });
  };
  const fbRes = await sendFb({
    id: 'pg_048',
    messaging: [{
      sender: { id: 'psid_fb_048' }, recipient: { id: 'pg_048' },
      postback: {
        title: 'Bắt đầu tư vấn', payload: 'GET_STARTED',
        referral: { source: 'ADS', type: 'OPEN_THREAD', ad_id: 'ad_778899', ctwa_clid: 'ctwa_abc', ads_context_data: { post_id: 'post_55', ad_title: 'Nhập khẩu chính ngạch' } },
      },
    }],
  });
  assert.equal(fbRes.status, 200);
  const convRow = await waitFor(async () => {
    const r = await (await fetch(`${omniBase}/api/staff/convs`, { headers: { Authorization: 'Bearer omni-048' } })).json();
    return r.items.find((x) => String(x.convId).includes('psid_fb_048') && x.attribution);
  });
  assert.match(convRow.attribution.nguonFirstTouch, /^facebook_ads/);
  const detail = await (await fetch(`${omniBase}/api/staff/convs/${encodeURIComponent(convRow.convId)}/messages`, { headers: { Authorization: 'Bearer omni-048' } })).json();
  assert.equal(detail.attribution.firstTouch.adId, 'ad_778899');
  assert.equal(detail.attribution.firstTouch.ctwaClid, 'ctwa_abc');

  // 6. Nhân viên rep trực tiếp trên Fanpage (is_echo: true) -> đẩy nguon:'human', trangThaiPhong:'HUMAN'; tin khách tiếp theo đẩy nguon:'khach', trangThaiPhong:'HUMAN'
  recorded.capNhat.length = 0;
  const echoRes = await sendFb({
    id: 'pg_048',
    messaging: [{
      sender: { id: 'pg_048' }, recipient: { id: 'psid_fb_048' },
      message: { is_echo: true, mid: 'm_echo_048', text: 'Chào anh, em là Minh sale OZ hỗ trợ mình ạ.' },
    }],
  });
  assert.equal(echoRes.status, 200);
  await waitFor(() => recorded.capNhat.some((c) => c.nguon === 'human' && c.trangThaiPhong === 'HUMAN'));

  recorded.capNhat.length = 0;
  const custRes = await sendFb({
    id: 'pg_048',
    messaging: [{
      sender: { id: 'psid_fb_048' }, recipient: { id: 'pg_048' },
      message: { mid: 'm_cust_048', text: 'Ok em gửi báo giá giúp anh nhé' },
    }],
  });
  assert.equal(custRes.status, 200);
  const followUpTurn = await waitFor(() => recorded.capNhat.find((c) => c.dinhDanhKenh === convRow.convId));
  assert.equal(followUpTurn.nguon, 'khach');
  assert.equal(followUpTurn.trangThaiPhong, 'HUMAN');
});
