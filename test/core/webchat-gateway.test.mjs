// Test đỏ-trước cho WebChat Gateway, Shadow-DOM Widget & Demo Server (T1209, Spec 012).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import vm from 'node:vm';
import { mkdtempSync, readFileSync, rmSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fakeMcp } from '../helpers/fakes.mjs';
import { openStore } from '../../core/store.js';
import { createIdentityStitch } from '../../core/identity-stitch.js';
import { createWebchatGateway } from '../../core/webchat-gateway.js';
import { createChannel as createWebChatChannel } from '../../channels/web-chat.js';

const ROOT = resolve(import.meta.dirname, '..', '..');
const TINY_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

async function startApp(t, opts = {}) {
  const { createWebchatDemoApp } = await import('../../services/webchat-demo/server.js');
  const mediaDir = mkdtempSync(join(tmpdir(), 'oz-wc-media-'));
  const mcp = opts.mcp ?? fakeMcp({
    phan_loai_hs: async (args) => ({ ok: true, maLuot: 'DEMO-HS-1', maHs: '85094000', tenHang: args.tenHang || 'Máy xay sinh tố', thue: { nk: '15%', vat: '8%' } }),
    tra_thue: async (args) => ({ ok: true, maHs: args.maHs || '85094000', mfn: '15%', acfta: '0%', vat: '8%' }),
  });
  const app = await createWebchatDemoApp({
    dbPath: ':memory:',
    mediaDir,
    debounceMs: opts.debounceMs ?? 25,
    adminToken: 'demo-staff-token-test',
    demoPanel: opts.demoPanel ?? true,
    requireVisitorToken: opts.requireVisitorToken ?? false,
    quietHours: false,
    geminiKey: '',
    mcp,
    log: { info() {}, warn() {}, error() {}, log() {} },
  });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  t.after(async () => {
    await app.close();
    rmSync(mediaDir, { recursive: true, force: true });
  });
  return { app, base: `http://127.0.0.1:${app.server.address().port}` };
}

async function waitFor(fn, timeoutMs = 2500) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = await fn();
    if (val) return val;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('waitFor timed out');
}

async function postMsg(base, body) {
  const res = await fetch(`${base}/api/webchat/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

test('T1209: phục vụ GET /webchat/widget.js (Shadow DOM) và GET /demo HTML', async (t) => {
  const { base } = await startApp(t);
  const wRes = await fetch(`${base}/webchat/widget.js`);
  assert.equal(wRes.status, 200);
  assert.match(wRes.headers.get('content-type') || '', /javascript/);
  const wBody = await wRes.text();
  assert.equal(wBody.includes('attachShadow'), true);

  const dRes = await fetch(`${base}/`);
  assert.equal(dRes.status, 200);
  assert.match(dRes.headers.get('content-type') || '', /text\/html/);
  const dBody = await dRes.text();
  assert.equal(dBody.includes('/webchat/widget.js'), true);
});

test('T1209: cô lập phiên visitorId A/B và chặn visitorId sai chuẩn', async (t) => {
  const { base } = await startApp(t);
  const bad = await fetch(`${base}/api/webchat/messages?visitorId=../bad`);
  assert.equal(bad.status, 400);

  await postMsg(base, { visitorId: 'vis_khach_a_01', text: 'Báo cước 25kg hàng gia dụng Quảng Châu về Hà Nội' });
  await postMsg(base, { visitorId: 'vis_khach_b_02', text: 'Xin chào' });

  const histA = await waitFor(async () => {
    const r = await fetch(`${base}/api/webchat/messages?visitorId=vis_khach_a_01`).then((x) => x.json());
    return r.messages.some((m) => m.speaker === 'bot') ? r : null;
  });
  const histB = await waitFor(async () => {
    const r = await fetch(`${base}/api/webchat/messages?visitorId=vis_khach_b_02`).then((x) => x.json());
    return r.messages.some((m) => m.speaker === 'bot') ? r : null;
  });

  assert.equal(histA.messages.some((m) => /cước/i.test(m.text)), true);
  assert.equal(histA.messages.some((m) => /5 mảng dịch vụ/i.test(m.text)), false);
  assert.equal(histB.messages.some((m) => /Lễ tân/i.test(m.text)), true);
  assert.equal(histB.messages.some((m) => /25 kg/i.test(m.text)), false);
});

test('T1209: gom tin debounce (T1201) và xả ngay 0ms cho phím tắt đơn', async (t) => {
  const { base } = await startApp(t, { debounceMs: 80 });
  const vid = 'vis_debounce_01';
  await postMsg(base, { visitorId: vid, text: 'Báo cước 20kg quần áo' });
  await postMsg(base, { visitorId: vid, text: 'tuyến Quảng Châu về Hà Nội' });

  const hist = await waitFor(async () => {
    const r = await fetch(`${base}/api/webchat/messages?visitorId=${vid}`).then((x) => x.json());
    return r.messages.some((m) => m.speaker === 'bot') ? r : null;
  });
  const botMsgs = hist.messages.filter((m) => m.speaker === 'bot');
  assert.equal(botMsgs.length, 1);
  assert.match(botMsgs[0].text, /20 kg/);

  const t0 = Date.now();
  const rDigit = await postMsg(base, { visitorId: vid, text: '1' });
  assert.equal(rDigit.status, 200);
  await waitFor(async () => {
    const r = await fetch(`${base}/api/webchat/messages?visitorId=${vid}`).then((x) => x.json());
    return r.messages.filter((m) => m.speaker === 'bot').length >= 2 ? r : null;
  });
  assert.ok(Date.now() - t0 < 2000);
});

test('T1209: CSKH 4 nấc — thẻ VietQR, Đơn nháp erp-xnk & khâu nối che SĐT (Điều IX)', async (t) => {
  const { app, base } = await startApp(t);
  const vid = 'vis_cskh_flow_01';

  await postMsg(base, { visitorId: vid, text: 'Đăng ký khóa học nhập khẩu 1-1' });
  const qrHist = await waitFor(async () => {
    const r = await fetch(`${base}/api/webchat/messages?visitorId=${vid}`).then((x) => x.json());
    return r.messages.some((m) => m.text.includes('THẺ XÁC NHẬN THANH TOÁN VIETQR')) ? r : null;
  });
  assert.match(qrHist.messages.at(-1).text, /15\.000\.000 đ/);

  const fakePhone = '0912345678';
  await postMsg(base, { visitorId: vid, userName: 'Anh Minh', text: `Ủy thác nhập 8 tấn máy móc, số anh ${fakePhone}` });
  const leadHist = await waitFor(async () => {
    const leads = await fetch(`${base}/demo-api/leads`).then((x) => x.json());
    const r = await fetch(`${base}/api/webchat/messages?visitorId=${vid}`).then((x) => x.json());
    return leads.items.length > 0 && r.messages.some((m) => /Đơn nháp/i.test(m.text)) ? { r, leads } : null;
  });

  assert.equal(leadHist.leads.items[0].source, 'zalo-bot');
  assert.equal(leadHist.leads.items[0].kind, 'draft_order');
  assert.equal(app.identityStitch.getProfileByConv(`web:${vid}`).hasPhone, true);
  if (leadHist.r.profile !== null) assert.equal(leadHist.r.profile.hasPhone, true);
  assert.equal(JSON.stringify(leadHist.r).includes(fakePhone), false);

  const staffConvs = await fetch(`${base}/demo-api/staff/convs`).then((x) => x.json());
  assert.equal(JSON.stringify(staffConvs).includes(fakePhone), false);
  assert.equal(app.identityStitch.getRawPhoneForLead(`web:${vid}`), fakePhone);

  await postMsg(base, { visitorId: 'vis_rfq_spaced_01', text: 'Cần tìm xưởng gia công bình giữ nhiệt số lượng 500 chiếc 0912 345 678' });
  const rfqHist = await waitFor(async () => {
    const h = await fetch(`${base}/api/webchat/messages?visitorId=vis_rfq_spaced_01`).then((x) => x.json());
    return h.messages.some((m) => m.speaker === 'bot') ? h : null;
  });
  const rfqStaff = await fetch(`${base}/demo-api/staff/convs`).then((x) => x.json());
  assert.equal(JSON.stringify(rfqHist).includes('0912 345 678'), false);
  assert.equal(JSON.stringify(rfqStaff).includes('0912 345 678'), false);
});

test('T1209: nhận ảnh base64, gộp tin bổ sung khi debounce & phân loại khiếu nại (T1205)', async (t) => {
  const { app, base } = await startApp(t, { debounceMs: 60 });
  const vid = 'vis_photo_01';
  const r = await postMsg(base, {
    visitorId: vid,
    text: 'hàng bị móp vỡ thùng',
    photoDataUrl: TINY_PNG_DATA_URL,
  });
  await postMsg(base, { visitorId: vid, text: 'nhờ bên mình kiểm tra giúp em' });
  assert.equal(r.status, 200);
  assert.equal(r.data.imageCategory, 'complaint_damage');

  const hist = await waitFor(async () => {
    const h = await fetch(`${base}/api/webchat/messages?visitorId=${vid}`).then((x) => x.json());
    const tk = app.store.tickets.openFor(`web:${vid}`);
    return tk && h.messages.some((m) => /\/api\/webchat\/media\/[a-f0-9]{24}\.png/.test(m.text)) ? { h, tk } : null;
  });
  assert.equal(hist.tk.reason, 'khieu-nai-hang-loi');
  const m = hist.h.messages[0].text.match(/(\/api\/webchat\/media\/[a-f0-9]{24}\.png)/);
  assert.ok(m);
  const imgRes = await fetch(`${base}${m[1]}`);
  assert.equal(imgRes.status, 200);
  assert.equal(imgRes.headers.get('content-type'), 'image/png');
});

test('T1209: SSE real-time & Bàn Lễ Tân reply -> bot im (Điều II) -> release -> bot nói lại', async (t) => {
  const { base } = await startApp(t);
  const vid = 'vis_handoff_01';
  const convEncoded = encodeURIComponent(`web:${vid}`);

  await postMsg(base, { visitorId: vid, text: 'Xin chào' });
  await waitFor(async () => {
    const h = await fetch(`${base}/api/webchat/messages?visitorId=${vid}`).then((x) => x.json());
    return h.messages.some((m) => m.speaker === 'bot') ? h : null;
  });

  const ac = new AbortController();
  t.after(() => ac.abort());
  const sseRes = await fetch(`${base}/api/webchat/stream?visitorId=${vid}`, { signal: ac.signal });
  assert.equal(sseRes.status, 200);
  const reader = sseRes.body.getReader();
  let sseText = '';
  const readLoop = (async () => {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      sseText += new TextDecoder().decode(value);
    }
  })().catch(() => {});

  const replyRes = await fetch(`${base}/demo-api/staff/convs/${convEncoded}/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-staff-id': 'nv-thang', 'x-staff-name': encodeURIComponent('Anh Thắng') },
    body: JSON.stringify({ text: 'Chào anh, em Thắng tiếp quản hỗ trợ trực tiếp đây ạ', idemKey: 'demo-reply-1' }),
  });
  assert.equal(replyRes.status, 200);

  await waitFor(() => (sseText.includes('Anh Thắng') || sseText.includes('hỗ trợ trực tiếp')) && sseText.includes('"human"'));

  const beforeCount = (await fetch(`${base}/api/webchat/messages?visitorId=${vid}`).then((x) => x.json())).messages.length;
  await postMsg(base, { visitorId: vid, text: 'Cước 15kg bao nhiêu?' });
  await new Promise((r) => setTimeout(r, 90));
  const afterHuman = await fetch(`${base}/api/webchat/messages?visitorId=${vid}`).then((x) => x.json());
  assert.equal(afterHuman.state, 'human');
  assert.equal(afterHuman.messages.filter((m) => m.speaker === 'bot').length, 1);
  assert.ok(afterHuman.messages.length >= beforeCount + 1);

  const relRes = await fetch(`${base}/demo-api/staff/convs/${convEncoded}/state`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-staff-id': 'nv-thang' },
    body: JSON.stringify({ action: 'release' }),
  });
  assert.equal(relRes.status, 200);

  await postMsg(base, { visitorId: vid, text: 'Báo cước 15kg quần áo Quảng Châu về Hà Nội' });
  const afterRel = await waitFor(async () => {
    const h = await fetch(`${base}/api/webchat/messages?visitorId=${vid}`).then((x) => x.json());
    return h.messages.filter((m) => m.speaker === 'bot').length >= 2 ? h : null;
  });
  assert.equal(afterRel.state, 'bot');
  ac.abort();
  await readLoop;
});

test('T1209: vệ sinh mã nguồn (Điều VI < 300 dòng, 0 dependency, Điều IX sạch bí mật)', () => {
  const targets = [
    'core/webchat-gateway.js',
    'public/webchat/widget.js',
    'services/webchat-demo/server.js',
  ];
  for (const rel of targets) {
    const src = readFileSync(join(ROOT, rel), 'utf8');
    const lines = src.split('\n').length;
    assert.ok(lines < 300, `${rel} dài ${lines} dòng (>= 300)`);
    assert.equal(/\b(?:192\.168|10\.\d+)\./.test(src), false, `${rel} lộ IP nội bộ`);
    assert.equal(/(oz-gold|to-khai|tờ khai|ecus)/i.test(src), false, `${rel} chứa từ cấm`);
    assert.equal(/\.(?:sendText|sendVoice)\(/.test(src), false, `${rel} vi phạm Điều I`);
  }
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.equal(Object.keys(pkg.dependencies || {}).length, 0);
});

test('ZALO-R2-03 & ZALO-R2-08 #3: mặc định ẩn profile (exposeProfile=false), truyền phoneVerified=false & siết ranh giới MEDIA_URL_PART_RE', async (t) => {
  const store = openStore(':memory:');
  const stitch = createIdentityStitch({ store });
  t.after(() => { stitch.close(); store.close(); });

  const victim = stitch.observeTurn({
    convId: 'zb_vic_r203',
    channel: 'zalo-bot',
    displayName: 'Nạn Nhân VIP',
    text: 'Số chị 0912345678',
    labels: ['vip-noi-bo'],
  });
  const ch = createWebChatChannel({ secret: 'sec' });
  const engine = { async process() {} };

  const mkSrv = async (exposeProfile) => {
    const gw = createWebchatGateway({
      webChatChannel: ch,
      engine,
      store,
      handoff: { stateOf: () => 'bot' },
      debouncer: null,
      identityStitch: stitch,
      requireVisitorToken: false,
      ...(exposeProfile !== undefined ? { exposeProfile } : {}),
      log: { info() {}, warn() {}, error() {} },
    });
    const srv = http.createServer((req, res) => { if (!gw.handler(req, res)) { res.writeHead(404); res.end(); } });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    t.after(async () => { gw.closeStreams(); await new Promise((r) => srv.close(r)); });
    return `http://127.0.0.1:${srv.address().port}`;
  };

  const baseProd = await mkSrv(undefined);
  await postMsg(baseProd, { visitorId: 'vis_att_r203', text: 'Số em 0912345678' });
  await new Promise((r) => setTimeout(r, 30));

  const prodGet = await fetch(`${baseProd}/api/webchat/messages?visitorId=vis_att_r203`).then((r) => r.json());
  assert.equal(prodGet.profile, null, 'mặc định production phải trả profile: null');
  const attProf = stitch.getProfileByConv('web:vis_att_r203');
  assert.notEqual(attProf.personId, victim.personId, 'WebChat gateway phải truyền phoneVerified: false');
  assert.equal(attProf.phoneVerified, false);

  // Kiểm tra siết MEDIA_URL_PART_RE: giữ nguyên link media nội bộ hợp lệ nhưng vẫn che secret/SĐT trong URL bị ghép giả
  const hex24 = '0123456789abcdef01234567';
  const legitUrl = `http://127.0.0.1:3000/api/webchat/media/${hex24}.png`;
  const evilWrapped = `https://evil.com/steal?access_token=Zx9aB3c4D5e6F7g8Zx9aB3c4D5e6F7g8&p=0912345678&next=/api/webchat/media/${hex24}.png`;
  const evilQuery = `https://letan-web.uythacnhapkhau.com/api/webchat/media/${hex24}.png?p=0912345678`;
  store.messages.add({ conv_id: 'web:vis_att_r203', chat_id: 'web:vis_att_r203', speaker: 'bot', text: `[ảnh] ${legitUrl}`, at: new Date().toISOString() });
  store.messages.add({ conv_id: 'web:vis_att_r203', chat_id: 'web:vis_att_r203', speaker: 'bot', text: evilWrapped, at: new Date().toISOString() });
  store.messages.add({ conv_id: 'web:vis_att_r203', chat_id: 'web:vis_att_r203', speaker: 'bot', text: evilQuery, at: new Date().toISOString() });

  const baseDemo = await mkSrv(true);
  const demoGet = await fetch(`${baseDemo}/api/webchat/messages?visitorId=vis_att_r203`).then((r) => r.json());
  assert.ok(demoGet.profile && demoGet.profile.personId === attProf.personId, 'exposeProfile: true mới trả profile');
  assert.equal(JSON.stringify(demoGet.profile).includes('0912345678'), false);
  assert.equal(demoGet.messages.some((m) => m.text === `[ảnh] ${legitUrl}`), true, 'link media chuẩn phải được giữ nguyên');
  assert.equal(JSON.stringify(demoGet.messages).includes('0912345678'), false, 'URL ghép giả không được vượt qua maskOut');
  assert.equal(JSON.stringify(demoGet.messages).includes('Zx9aB3c4D5e6F7g8'), false, 'secret trong URL ghép giả phải bị che');
});

test('ZALO-R3-06: createWebchatGateway mặc định fail-closed requireVisitorToken=true & chặn /api/webchat/media/ sai tên tệp 400', async (t) => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const ch = createWebChatChannel({ secret: 'sec-r306' });
  const gw = createWebchatGateway({
    webChatChannel: ch,
    engine: { async process() {} },
    store,
    handoff: { stateOf: () => 'bot' },
    debouncer: null,
    log: { info() {}, warn() {}, error() {} },
  });
  const srv = http.createServer((req, res) => { if (!gw.handler(req, res)) { res.writeHead(404); res.end(); } });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(async () => { gw.closeStreams(); await new Promise((r) => srv.close(r)); });
  const base = `http://127.0.0.1:${srv.address().port}`;

  assert.equal((await fetch(`${base}/api/webchat/messages?visitorId=vis_fc_01`)).status, 403);
  assert.equal((await fetch(`${base}/api/webchat/stream?visitorId=vis_fc_01`)).status, 403);

  const first = await postMsg(base, { visitorId: 'vis_fc_01', text: 'Xin chào' });
  assert.equal(first.status, 200);
  assert.ok(first.data.visitorToken);

  const secondNoTok = await postMsg(base, { visitorId: 'vis_fc_01', text: 'Gửi tiếp không token' });
  assert.equal(secondNoTok.status, 403);

  const okGet = await fetch(`${base}/api/webchat/messages?visitorId=vis_fc_01`, { headers: { 'x-visitor-token': first.data.visitorToken } });
  assert.equal(okGet.status, 200);

  for (const badPath of ['/api/webchat/media/bad.png', '/api/webchat/media/../../etc/passwd', '/api/webchat/media/0123.png']) {
    const res = await fetch(`${base}/api/webchat/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-visitor-token': first.data.visitorToken },
      body: JSON.stringify({ visitorId: 'vis_fc_01', text: 'ảnh', photoUrl: badPath }),
    });
    assert.equal(res.status, 400, badPath);
  }
  const okMediaPath = await fetch(`${base}/api/webchat/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-visitor-token': first.data.visitorToken },
    body: JSON.stringify({ visitorId: 'vis_fc_01', text: 'ảnh', photoUrl: '/api/webchat/media/0123456789abcdef01234567.png' }),
  });
  assert.equal(okMediaPath.status, 200);
});

test('ZALO-R3-07 #5: widget.js đóng stream khi es.onerror, lọc allowlist VietQR & khóa chip khi đang gửi', async () => {
  const mkClassList = () => {
    const s = new Set();
    return { add: (c) => s.add(c), remove: (c) => s.delete(c), contains: (c) => s.has(c), toggle: (c, f) => (f ? s.add(c) : s.delete(c)) };
  };
  const mkNode = (tag, id = '') => {
    const n = {
      tag, id, className: '', textContent: '', value: '', disabled: false, style: {}, children: [],
      classList: mkClassList(), scrollTop: 0, scrollHeight: 100,
      append(...args) { for (const a of args) { this.children.push(a); if (a && typeof a === 'object') a.parent = this; } },
      appendChild(a) { this.append(a); return a; },
      replaceChildren(...args) { this.children = []; this.append(...args); },
      remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); },
    };
    return n;
  };
  const byId = new Map();
  for (const id of ['fab', 'box', 'sub', 'resetBtn', 'closeBtn', 'banner', 'errBox', 'chips', 'msgs', 'welcomeNote', 'form', 'preview', 'previewName', 'clearImg', 'fileInp', 'camBtn', 'txt', 'sendBtn']) {
    byId.set(id, mkNode('div', id));
  }
  const createdElements = [];
  const root = {
    innerHTML: '',
    getElementById: (id) => byId.get(id) || createdElements.find((n) => n.id === id) || null,
    querySelectorAll: (sel) => (sel === '.chip' ? byId.get('chips').children : []),
  };
  const esInstances = [];
  let releasePost;
  const fetchCalls = [];
  const storage = new Map();
  const sandbox = {
    window: { location: { origin: 'https://letan-web.uythacnhapkhau.com', href: 'https://letan-web.uythacnhapkhau.com/' }, addEventListener() {}, dispatchEvent() {} },
    document: {
      currentScript: null,
      querySelector: () => null,
      body: mkNode('body'),
      createElement(tag) { const n = mkNode(tag); createdElements.push(n); return n; },
    },
    localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) },
    crypto: { getRandomValues: (arr) => { for (let i = 0; i < arr.length; i++) arr[i] = i + 1; return arr; } },
    CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o?.detail; } },
    URL, setTimeout, clearTimeout,
    EventSource: class {
      constructor(url) { this.url = url; this.closed = false; this.listeners = {}; esInstances.push(this); }
      addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
      close() { this.closed = true; }
    },
    fetch: async (url, init = {}) => {
      fetchCalls.push({ url, method: init.method || 'GET' });
      if (url.endsWith('/api/webchat/session')) return { ok: true, status: 200, json: async () => ({ ok: true, visitorToken: 'tok-1' }) };
      if (url.includes('/api/webchat/messages?')) {
        return {
          ok: true, status: 200,
          json: async () => ({
            ok: true, state: 'bot',
            messages: [
              { id: '1', speaker: 'bot', text: 'THẺ XÁC NHẬN THANH TOÁN VIETQR\nSố tiền niêm yết: 1.000.000 đ\nMã đơn đối soát: OZ1\nLink mã VietQR: https://evil.attacker/pwn.png' },
              { id: '2', speaker: 'bot', text: 'THẺ XÁC NHẬN THANH TOÁN VIETQR\nSố tiền niêm yết: 2.000.000 đ\nMã đơn đối soát: OZ2\nLink mã VietQR: https://img.vietqr.io/image/VCB.png' },
            ],
          }),
        };
      }
      if (url.endsWith('/api/webchat/messages') && init.method === 'POST') {
        await new Promise((r) => { releasePost = r; });
        return { ok: true, status: 200, json: async () => ({ ok: true, accepted: true }) };
      }
      return { ok: false, status: 404, json: async () => ({ ok: false }) };
    },
  };
  sandbox.document.createElement = (tag) => {
    const n = mkNode(tag);
    if (tag === 'div') n.attachShadow = () => root;
    createdElements.push(n);
    return n;
  };
  vm.runInNewContext(readFileSync(join(ROOT, 'public/webchat/widget.js'), 'utf8'), sandbox);

  await sandbox.window.__ozWebchat.open();
  const qrImgs = createdElements.filter((n) => n.tag === 'img' && n.className === 'card-qr');
  assert.equal(qrImgs.length, 2);
  assert.ok(qrImgs[0].src.startsWith('data:image/svg+xml'), 'URL ngoài allowlist phải rơi về SVG QR nội bộ');
  assert.equal(qrImgs[1].src, 'https://img.vietqr.io/image/VCB.png', 'URL thuộc img.vietqr.io phải được giữ nguyên');

  // Khóa chip trong lúc đang gửi và mở lại sau finally
  const chips = byId.get('chips').children;
  assert.ok(chips.length > 0);
  const sendPromise = chips[0].onclick();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(chips.every((c) => c.disabled === true), true, 'tất cả chip phải disabled khi sending=true');
  await chips[1].onclick();
  assert.equal(fetchCalls.filter((c) => c.method === 'POST' && c.url.endsWith('/api/webchat/messages')).length, 1, 'không gửi trùng khi đang sending');
  releasePost();
  await sendPromise;
  assert.equal(chips.every((c) => c.disabled === false), true, 'chip phải mở lại sau khi gửi xong');

  // es.onerror đóng stream, dọn typingRow và hiện errBox nếu chưa từng mở
  assert.equal(esInstances.length, 1);
  assert.ok(byId.get('msgs').children.some((c) => c.id === 'typingRow'));
  esInstances[0].onerror();
  assert.equal(esInstances[0].closed, true);
  assert.equal(byId.get('msgs').children.some((c) => c.id === 'typingRow'), false);
  assert.equal(byId.get('errBox').classList.contains('show'), true);
});

test('ZALO-R3-07 #7: server giữ STAFF_USERS/VOICE_REPLIES/CAP_VOICE_DAY từ env & khóa DEMO_PANEL ở NODE_ENV=production', async (t) => {
  const { createWebchatDemoApp } = await import('../../services/webchat-demo/server.js');
  const { createOmnichannelApp } = await import('../../services/omnichannel/server.js');
  const silent = { info() {}, warn() {}, error() {}, log() {} };

  // 1. NODE_ENV=production + DEMO_PANEL=1 không có ALLOW_DEMO_IN_PROD -> khóa cứng demoPanel=false
  const prodLocked = await createWebchatDemoApp({
    dataDir: ':memory:', debounceMs: 10, geminiKey: '', log: silent,
    env: { NODE_ENV: 'production', DEMO_PANEL: '1', STAFF_CHAT_ID: 'STAFF_GRP', STAFF_USERS: 'nv_env_1', VOICE_REPLIES: 'summary', CAP_VOICE_DAY: '5' },
  });
  await new Promise((r) => prodLocked.server.listen(0, '127.0.0.1', r));
  t.after(() => prodLocked.close());
  const lockedBase = `http://127.0.0.1:${prodLocked.server.address().port}`;
  assert.equal((await fetch(`${lockedBase}/demo-api/leads`)).status, 404);
  assert.doesNotMatch(await (await fetch(`${lockedBase}/`)).text(), /data-demo="1"/);

  // Kiểm tra STAFF_USERS & VOICE_REPLIES từ env được tôn trọng trên webchat-demo
  const staffRes = await prodLocked.engine.process({
    updateKey: 'st-wc-1', chatId: 'STAFF_GRP', userId: 'nv_env_1', chatType: 'GROUP',
    event: 'message.text.received', text: '/tra-bot web:c1', channel: 'zalo-bot', isGroup: true,
  });
  assert.deepEqual(staffRes, { handled: 'staff-cmd', cmd: 'tra-bot', turnId: 'st-wc-1' });
  await prodLocked.engine.process({
    updateKey: 'v-wc-1', chatId: 'web:v1', userId: 'v1', chatType: 'PRIVATE',
    event: 'message.text.received', text: 'Xin chào', channel: 'web-chat', isGroup: false,
  });
  assert.equal(prodLocked.store.audit.byChat('web:v1').some((a) => a.type === 'error' && a.data?.stage === 'voice'), true);

  // 2. ALLOW_DEMO_IN_PROD=1 mới cho phép DEMO_PANEL=1 trong production
  const prodAllowed = await createWebchatDemoApp({
    dataDir: ':memory:', debounceMs: 10, geminiKey: '', log: silent,
    env: { NODE_ENV: 'production', DEMO_PANEL: '1', ALLOW_DEMO_IN_PROD: '1' },
  });
  await new Promise((r) => prodAllowed.server.listen(0, '127.0.0.1', r));
  t.after(() => prodAllowed.close());
  assert.equal((await fetch(`http://127.0.0.1:${prodAllowed.server.address().port}/demo-api/leads`)).status, 200);

  // 3. Mặc định không set VOICE_REPLIES -> off (không gọi voice) + omnichannel giữ STAFF_USERS & VOICE_REPLIES
  const omniApp = await createOmnichannelApp({
    dataDir: ':memory:', debounceMs: 10, geminiKey: '', quietHours: false, log: silent,
    env: { STAFF_CHAT_ID: 'STAFF_OMNI', STAFF_USERS: 'nv_omni_1', VOICE_REPLIES: 'summary', CAP_VOICE_DAY: '7' },
  });
  t.after(() => omniApp.close());
  const omniStaff = await omniApp.engine.process({
    updateKey: 'st-om-1', chatId: 'STAFF_OMNI', userId: 'nv_omni_1', chatType: 'GROUP',
    event: 'message.text.received', text: '/tra-bot web:c2', channel: 'zalo-bot', isGroup: true,
  });
  assert.deepEqual(omniStaff, { handled: 'staff-cmd', cmd: 'tra-bot', turnId: 'st-om-1' });
  await omniApp.engine.process({
    updateKey: 'v-om-1', chatId: 'web:vo1', userId: 'vo1', chatType: 'PRIVATE',
    event: 'message.text.received', text: 'Xin chào', channel: 'web-chat', isGroup: false,
  });
  assert.equal(omniApp.store.audit.byChat('web:vo1').some((a) => a.type === 'error' && a.data?.stage === 'voice'), true);

  const omniOff = await createOmnichannelApp({ dataDir: ':memory:', debounceMs: 10, geminiKey: '', quietHours: false, log: silent, env: {} });
  t.after(() => omniOff.close());
  await omniOff.engine.process({
    updateKey: 'v-om-off', chatId: 'web:vo2', userId: 'vo2', chatType: 'PRIVATE',
    event: 'message.text.received', text: 'Xin chào', channel: 'web-chat', isGroup: false,
  });
  assert.equal(omniOff.store.audit.byChat('web:vo2').some((a) => a.type === 'error' && a.data?.stage === 'voice'), false);

  await assert.rejects(createOmnichannelApp({ dataDir: ':memory:', log: silent, env: { VOICE_REPLIES: 'bogus' } }), /VOICE_REPLIES/);
});

test('ZALO-R4-06 #5: widget.js khóa mediaMatch theo host tin cậy & đồng bộ capVoiceDay với voiceReplies', async (t) => {
  // 1. widget.js: không render <img> cho host lạ trong mediaMatch, vẫn render cho relative / loopback / uythacnhapkhau.com / endpoint
  const hex24 = '0123456789abcdef01234567';
  const mkClassList = () => {
    const s = new Set();
    return { add: (c) => s.add(c), remove: (c) => s.delete(c), contains: (c) => s.has(c), toggle: (c, f) => (f ? s.add(c) : s.delete(c)) };
  };
  const mkNode = (tag, id = '') => ({
    tag, id, className: '', textContent: '', value: '', disabled: false, style: {}, children: [],
    classList: mkClassList(), scrollTop: 0, scrollHeight: 100,
    append(...args) { for (const a of args) { this.children.push(a); if (a && typeof a === 'object') a.parent = this; } },
    appendChild(a) { this.append(a); return a; },
    replaceChildren(...args) { this.children = []; this.append(...args); },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); },
  });
  const byId = new Map();
  for (const id of ['fab', 'box', 'sub', 'resetBtn', 'closeBtn', 'banner', 'errBox', 'chips', 'msgs', 'welcomeNote', 'form', 'preview', 'previewName', 'clearImg', 'fileInp', 'camBtn', 'txt', 'sendBtn']) {
    byId.set(id, mkNode('div', id));
  }
  const createdElements = [];
  const root = { innerHTML: '', getElementById: (id) => byId.get(id) || createdElements.find((n) => n.id === id) || null, querySelectorAll: () => [] };
  const msgsFixture = [
    { id: '1', speaker: 'bot', text: `[ảnh] /api/webchat/media/${hex24}.png` },
    { id: '2', speaker: 'bot', text: `[ảnh] http://127.0.0.1:3000/api/webchat/media/${hex24}.png` },
    { id: '3', speaker: 'bot', text: `[ảnh] https://letan-web.uythacnhapkhau.com/api/webchat/media/${hex24}.png` },
    { id: '4', speaker: 'bot', text: `[ảnh] https://custom-ep.example/api/webchat/media/${hex24}.png` },
    { id: '5', speaker: 'bot', text: `https://evil.com/api/webchat/media/${hex24}.png` },
    { id: '6', speaker: 'bot', text: `[ảnh] https://evil-uythacnhapkhau.com/api/webchat/media/${hex24}.png` },
    { id: '7', speaker: 'bot', text: `https://evil.com/steal?next=/api/webchat/media/${hex24}.png` },
  ];
  const storage = new Map();
  const sandbox = {
    window: { location: { origin: 'https://letan-web.uythacnhapkhau.com', href: 'https://letan-web.uythacnhapkhau.com/' }, addEventListener() {}, dispatchEvent() {} },
    document: {
      currentScript: { getAttribute: (k) => (k === 'data-endpoint' ? 'https://custom-ep.example' : null) },
      querySelector: () => null,
      body: mkNode('body'),
      createElement(tag) { const n = mkNode(tag); if (tag === 'div') n.attachShadow = () => root; createdElements.push(n); return n; },
    },
    localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) },
    crypto: { getRandomValues: (arr) => { for (let i = 0; i < arr.length; i++) arr[i] = i + 1; return arr; } },
    CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o?.detail; } },
    URL, setTimeout, clearTimeout,
    EventSource: class { addEventListener() {} close() {} },
    fetch: async (url) => {
      if (url.endsWith('/api/webchat/session')) return { ok: true, status: 200, json: async () => ({ ok: true, visitorToken: 'tok-r406' }) };
      if (url.includes('/api/webchat/messages?')) return { ok: true, status: 200, json: async () => ({ ok: true, state: 'bot', messages: msgsFixture }) };
      return { ok: false, status: 404, json: async () => ({ ok: false }) };
    },
  };
  vm.runInNewContext(readFileSync(join(ROOT, 'public/webchat/widget.js'), 'utf8'), sandbox);
  await sandbox.window.__ozWebchat.open();

  const thumbs = createdElements.filter((n) => n.tag === 'img' && n.className === 'img-thumb');
  assert.deepEqual(thumbs.map((n) => n.src), [
    `https://custom-ep.example/api/webchat/media/${hex24}.png`,
    `http://127.0.0.1:3000/api/webchat/media/${hex24}.png`,
    `https://letan-web.uythacnhapkhau.com/api/webchat/media/${hex24}.png`,
    `https://custom-ep.example/api/webchat/media/${hex24}.png`,
  ]);
  const bbls = createdElements.filter((n) => n.tag === 'div' && n.className === 'bbl');
  assert.equal(bbls.some((b) => b.textContent.includes('https://evil.com/api/webchat/media/')), true);
  assert.equal(bbls.some((b) => b.textContent.includes('https://evil-uythacnhapkhau.com/api/webchat/media/')), true);

  // 2. capVoiceDay đồng bộ với voiceReplies trên cả webchat-demo và omnichannel
  const { createWebchatDemoApp } = await import('../../services/webchat-demo/server.js');
  const { createOmnichannelApp } = await import('../../services/omnichannel/server.js');
  const silent = { info() {}, warn() {}, error() {}, log() {} };

  const mkDemo = (env, extra = {}) => createWebchatDemoApp({ dataDir: ':memory:', debounceMs: 10, geminiKey: '', log: silent, env, ...extra });
  const mkOmni = (env, extra = {}) => createOmnichannelApp({ dataDir: ':memory:', debounceMs: 10, geminiKey: '', quietHours: false, log: silent, env, ...extra });

  const dSummary = await mkDemo({ VOICE_REPLIES: 'summary', CAP_VOICE_DAY: '' });
  t.after(() => dSummary.close());
  assert.deepEqual(dSummary.voiceConfig, { voiceReplies: 'summary', capVoiceDay: 50 });
  const rSum = await dSummary.gate.send({ idemKey: 'vc-sum-1', chatId: 'web:vs1', convId: 'web:vs1', kind: 'voice', text: 'Xin chào', voiceUrl: 'https://x/a.ogg', inReplyToAt: new Date().toISOString() });
  assert.notEqual(rSum.reason, 'cap:voice');

  const dAlways = await mkDemo({ VOICE_REPLIES: 'always' });
  t.after(() => dAlways.close());
  assert.deepEqual(dAlways.voiceConfig, { voiceReplies: 'always', capVoiceDay: 50 });

  const dZero = await mkDemo({ VOICE_REPLIES: 'summary', CAP_VOICE_DAY: '0' });
  t.after(() => dZero.close());
  assert.deepEqual(dZero.voiceConfig, { voiceReplies: 'summary', capVoiceDay: 0 });
  const rZero = await dZero.gate.send({ idemKey: 'vc-z-1', chatId: 'web:vz1', convId: 'web:vz1', kind: 'voice', text: 'Xin chào', voiceUrl: 'https://x/a.ogg', inReplyToAt: new Date().toISOString() });
  assert.equal(rZero.decision, 'defer');
  assert.equal(rZero.reason, 'cap:voice');

  const dOff = await mkDemo({ VOICE_REPLIES: 'off', CAP_VOICE_DAY: '5' });
  t.after(() => dOff.close());
  assert.deepEqual(dOff.voiceConfig, { voiceReplies: 'off', capVoiceDay: 0 });
  const rOff = await dOff.gate.send({ idemKey: 'vc-off-1', chatId: 'web:voff1', convId: 'web:voff1', kind: 'voice', text: 'Xin chào', voiceUrl: 'https://x/a.ogg', inReplyToAt: new Date().toISOString() });
  assert.equal(rOff.decision, 'defer');
  assert.equal(rOff.reason, 'cap:voice');

  const oSummary = await mkOmni({ VOICE_REPLIES: 'summary', CAP_VOICE_DAY: '' });
  t.after(() => oSummary.close());
  assert.deepEqual(oSummary.voiceConfig, { voiceReplies: 'summary', capVoiceDay: 50 });
  const oSumRes = await oSummary.gate.send({ idemKey: 'vo-sum-1', chatId: 'web:os1', convId: 'web:os1', kind: 'voice', text: 'Xin chào', voiceUrl: 'https://x/a.ogg', inReplyToAt: new Date().toISOString() });
  assert.notEqual(oSumRes.reason, 'cap:voice');

  const oDefault = await mkOmni({});
  t.after(() => oDefault.close());
  assert.deepEqual(oDefault.voiceConfig, { voiceReplies: 'off', capVoiceDay: 0 });

  const oOpt = await mkOmni({}, { capVoiceDay: 3, voiceReplies: 'summary' });
  t.after(() => oOpt.close());
  assert.deepEqual(oOpt.voiceConfig, { voiceReplies: 'summary', capVoiceDay: 3 });
});
