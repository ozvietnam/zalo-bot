// Kiểm thử T1403: Giao diện Bàn Lễ Tân Đa Kênh độc lập (public/reception/index.html + app.js) & luồng HTTP thật với core/erp-reception.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import vm from 'node:vm';
import { openStore } from '../../core/store.js';
import { createGate } from '../../core/gate.js';
import { createHandoff } from '../../core/handoff.js';
import { createIdentityStitch } from '../../core/identity-stitch.js';
import { createErpReceptionHandler } from '../../core/erp-reception.js';
import { fakeChannel, fakeClock } from '../helpers/fakes.mjs';

const ROOT = process.cwd();
const HTML_PATH = join(ROOT, 'public', 'reception', 'index.html');
const JS_PATH = join(ROOT, 'public', 'reception', 'app.js');
const TOKEN = 'test-reception-console-token-1403';
const SAMPLE_PHONE = '0912345678';
const silent = { info() {}, warn() {}, error() {}, log() {} };

function createMockDom({ search = '', dataset = {} } = {}) {
  const nodes = new Map();
  const makeNode = (tag, id = '') => {
    const clsSet = new Set();
    const n = {
      tagName: tag.toUpperCase(), id, value: '', hidden: false, disabled: false,
      scrollTop: 0, scrollHeight: 100, children: [], dataset: id === 'html' ? { ...dataset } : {},
      _text: '',
      classList: {
        add: (...cs) => cs.forEach((c) => clsSet.add(c)),
        contains: (c) => clsSet.has(c),
      },
      set className(v) { clsSet.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => clsSet.add(c)); },
      get className() { return [...clsSet].join(' '); },
      set textContent(v) { n._text = String(v ?? ''); n.children = []; },
      get textContent() { return n._text || n.children.map((c) => c.textContent).join(' '); },
      get lastChild() { return n.children.at(-1) ?? null; },
      append(...args) { n.children.push(...args); },
      replaceChildren(...args) { n.children = [...args]; n._text = ''; },
      requestSubmit() { return n.onsubmit?.({ preventDefault() {} }); },
    };
    if (id) nodes.set(id, n);
    return n;
  };
  const ids = [
    'connBadge', 'staffBadge', 'toggleAuthBtn', 'authBar', 'staffIdInp', 'staffNameInp',
    'tokenInp', 'logoutBtn', 'authNote', 'qInp', 'refreshBtn', 'channelSel', 'stateSel',
    'convCount', 'modeTag', 'convList', 'roomTitle', 'roomSub', 'btnClaim', 'btnRelease',
    'btnBlock', 'msgList', 'replyForm', 'replyInp', 'sendBtn', 'actionStatus', 'profileBody',
  ];
  ids.forEach((id) => makeNode('div', id));
  nodes.get('channelSel').value = 'all';
  nodes.get('stateSel').value = 'all';
  const htmlEl = makeNode('html', 'html');
  const bodyEl = makeNode('body', 'body');
  const listeners = new Map();
  const storeMap = new Map();
  const timers = { intervals: new Map(), nextId: 1 };

  const doc = {
    documentElement: htmlEl,
    body: bodyEl,
    hidden: false,
    getElementById: (id) => nodes.get(id) ?? null,
    createElement: (tag) => makeNode(tag),
    addEventListener: (ev, fn) => { listeners.set(ev, [...(listeners.get(ev) || []), fn]); },
    dispatchVisibility(hidden) {
      doc.hidden = hidden;
      for (const fn of listeners.get('visibilitychange') || []) fn();
    },
  };
  const storage = {
    getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
    setItem: (k, v) => storeMap.set(k, String(v)),
    removeItem: (k) => storeMap.delete(k),
  };
  return { doc, nodes, storage, timers, search };
}

function runAppInSandbox({ search = '', dataset = {}, fetchImpl }) {
  const dom = createMockDom({ search, dataset });
  const appSrc = readFileSync(JS_PATH, 'utf8');
  const ctx = {
    window: { location: { search } },
    document: dom.doc,
    sessionStorage: dom.storage,
    fetch: fetchImpl,
    URLSearchParams,
    AbortController,
    TextDecoder,
    Intl,
    encodeURIComponent,
    setTimeout,
    clearTimeout,
    setInterval(fn, ms) {
      const id = dom.timers.nextId++;
      dom.timers.intervals.set(id, { fn, ms });
      return id;
    },
    clearInterval(id) { dom.timers.intervals.delete(id); },
  };
  vm.runInNewContext(appSrc, ctx, { filename: 'public/reception/app.js' });
  return dom;
}

async function startLiveServer(t, opts = {}) {
  const store = opts.store ?? openStore(':memory:');
  if (!opts.store) t.after(() => store.close());
  const clock = opts.clock ?? fakeClock('2026-12-04T03:00:00.000Z');
  const channel = opts.channel ?? fakeChannel();
  const gate = createGate({ store, channel, now: clock.now, log: () => {} });
  const config = { staffChatId: 'STAFF_GRP', staffUsers: new Set(['nv-01']) };
  const handoff = createHandoff({ store, gate, config, now: clock.now });
  const stitch = createIdentityStitch({ store, now: clock.now });
  t.after(() => stitch.close());

  const reception = createErpReceptionHandler({
    adminToken: TOKEN, store, handoff, gate, identityStitch: stitch, now: clock.now, log: silent,
  });
  const html = readFileSync(HTML_PATH, 'utf8');
  const js = readFileSync(JS_PATH, 'utf8');

  const server = createServer((req, res) => {
    const path = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    if (req.method === 'GET' && path === '/ban-le-tan') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(html);
    }
    if (req.method === 'GET' && path === '/reception/app.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      return res.end(js);
    }
    if (path.startsWith('/api/staff/')) return reception(req, res);
    res.writeHead(404);
    res.end('not-found');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(async () => {
    reception.closeStreams?.();
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, store, clock, channel, gate, handoff, stitch, reception };
}

test('T1403-01: kiểm tra cú pháp JS của app.js và giới hạn số dòng index.html (<180) & app.js (<245)', () => {
  execFileSync(process.execPath, ['--check', JS_PATH], { stdio: 'pipe' });
  const htmlLines = (readFileSync(HTML_PATH, 'utf8').match(/\n/g) || []).length;
  const jsLines = (readFileSync(JS_PATH, 'utf8').match(/\n/g) || []).length;
  assert.ok(htmlLines > 80 && htmlLines < 180, `index.html đang ${htmlLines} dòng (phải < 180)`);
  assert.ok(jsLines > 100 && jsLines < 245, `app.js đang ${jsLines} dòng (phải < 245)`);
});

test('T1403-02: vệ sinh DOM & an toàn tuyệt đối (0 innerHTML, 0 .sendText/, 0 IP nội bộ, 0 từ cấm)', () => {
  const banned = new RegExp(['oz-gold', 'to-khai', 'tờ ' + 'khai', 'ecus'].join('|'), 'i');
  for (const [label, file] of [['index.html', HTML_PATH], ['app.js', JS_PATH]]) {
    const src = readFileSync(file, 'utf8');
    assert.equal(/\.(?:innerHTML|outerHTML)\b|insertAdjacentHTML\b/.test(src), false, `${label} cấm innerHTML/outerHTML/insertAdjacentHTML`);
    assert.equal(/\b(?:eval|Function)\s*\(|document\.write/.test(src), false, `${label} cấm eval/Function/document.write`);
    assert.equal(/\.send(?:Text|Voice)\(/.test(src), false, `${label} cấm .sendText(/.sendVoice(`);
    assert.equal(/\b192\.168\./.test(src), false, `${label} không được chứa IP nội bộ`);
    assert.equal(banned.test(src), false, `${label} chứa từ cấm`);
  }
  const jsSrc = readFileSync(JS_PATH, 'utf8');
  assert.match(jsSrc, /createElement/);
  assert.match(jsSrc, /textContent/);
  assert.match(jsSrc, /replaceChildren/);
  assert.equal(/params\.get\(['"]token['"]\)/.test(jsSrc), false, 'tuyệt đối không đọc token từ URL query');
});

test('T1403-03: HTML có đủ màu OZ (#0f2942/#ea580c), responsive chống tràn ngang, 6 kênh & nút thao tác', () => {
  const html = readFileSync(HTML_PATH, 'utf8');
  assert.match(html, /#0f2942/);
  assert.match(html, /#ea580c/);
  assert.match(html, /overflow-x:\s*hidden/);
  assert.match(html, /@media\s*\(max-width:/);
  for (const ch of ['web-chat', 'zalo-bot', 'zalo-oa', 'messenger', 'zalo_personal', 'fb_personal']) {
    assert.equal(html.includes(`value="${ch}"`), true, `thiếu bộ lọc kênh ${ch}`);
  }
  for (const st of ['all', 'bot', 'human', 'blocked', 'ticket']) {
    assert.equal(html.includes(`value="${st}"`), true, `thiếu bộ lọc trạng thái ${st}`);
  }
  assert.match(html, /Nhận phòng/);
  assert.match(html, /Trả lại Bot/);
  assert.match(html, /Chặn/);
});

test('T1403-04: chế độ mặc định yêu cầu đăng nhập, lưu sessionStorage & gửi Bearer token đúng chuẩn', async () => {
  const calls = [];
  const dom = runAppInSandbox({
    fetchImpl: async (url, opts = {}) => {
      calls.push({ url, headers: opts.headers || {} });
      if (url.endsWith('/stream')) return { ok: false, status: 500, body: null };
      if (url.includes('/messages')) {
        return { ok: true, status: 200, json: async () => ({ ok: true, convId: 'web:v1', state: 'bot', messages: [], customer: null, ticket: null }) };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true, items: [{ convId: 'web:v1', channel: 'web-chat', state: 'bot', lastMessagePreview: 'Chào' }], total: 1 }) };
    },
  });

  assert.equal(calls.length, 0, 'chưa đăng nhập không được gọi API');
  assert.equal(dom.nodes.get('authBar').hidden, false);

  dom.nodes.get('staffIdInp').value = 'nv-07';
  dom.nodes.get('staffNameInp').value = 'Nguyễn An';
  dom.nodes.get('tokenInp').value = TOKEN;
  await dom.nodes.get('authBar').onsubmit({ preventDefault() {} });
  await new Promise((r) => setTimeout(r, 20));

  assert.equal(dom.storage.getItem('oz_rcp_token'), TOKEN);
  assert.equal(dom.storage.getItem('oz_rcp_staff_id'), 'nv-07');
  assert.equal(calls[0].url.startsWith('/api/staff/convs?'), true);
  assert.equal(calls[0].headers.Authorization, `Bearer ${TOKEN}`);
});

test('T1403-05: chế độ ?demo=1&embed=1 ẩn topbar, dùng /demo-api/staff không cần Bearer & gửi x-staff-name encoded', async () => {
  const calls = [];
  const dom = runAppInSandbox({
    search: '?demo=1&embed=1',
    fetchImpl: async (url, opts = {}) => {
      calls.push({ url, method: opts.method || 'GET', headers: opts.headers || {} });
      if (url.endsWith('/stream')) return { ok: false, status: 500, body: null };
      if (url.includes('/messages')) {
        return { ok: true, status: 200, json: async () => ({ ok: true, convId: 'web:d1', state: 'bot', messages: [], customer: null, ticket: null }) };
      }
      if (url.includes('/state')) return { ok: true, status: 200, json: async () => ({ ok: true, convId: 'web:d1', state: 'human' }) };
      return { ok: true, status: 200, json: async () => ({ ok: true, items: [{ convId: 'web:d1', channel: 'web-chat', state: 'bot' }], total: 1 }) };
    },
  });
  await new Promise((r) => setTimeout(r, 20));

  assert.equal(dom.doc.documentElement.classList.contains('is-embed'), true);
  assert.equal(dom.nodes.get('authBar').hidden, true);
  assert.equal(calls[0].url.startsWith('/demo-api/staff/convs?'), true);
  assert.equal('Authorization' in calls[0].headers, false);

  await dom.nodes.get('btnClaim').onclick();
  const postCall = calls.find((c) => c.method === 'POST');
  assert.ok(postCall);
  assert.equal(postCall.headers['x-staff-id'], 'nv-demo');
  assert.equal(postCall.headers['x-staff-name'], encodeURIComponent('Lễ tân OZ'));
});

test('T1403-06: lọc phiếu mở, gỡ thẻ {b}/{orange}, chống XSS bằng textContent & tạm dừng polling khi ẩn tab', async () => {
  const urls = [];
  const dom = runAppInSandbox({
    search: '?demo=1',
    fetchImpl: async (url) => {
      urls.push(url);
      if (url.endsWith('/stream')) return { ok: false, status: 500, body: null };
      if (url.includes('/messages')) {
        return {
          ok: true, status: 200,
          json: async () => ({
            ok: true, convId: 'zb_1', state: 'bot',
            ticket: { id: 9, status: 'open', reason: 'xin-nguoi' },
            customer: { maskedPhone: '***', labels: [{ nhan: 'co-sdt' }], interests: [{ mon: 'máy bơm', hs: '84137090' }] },
            messages: [{ speaker: 'bot', text: '{b}Mã HS{/b} {orange}8413.70.90{/orange} <script>alert(1)</script>', at: '2026-12-04T03:00:00.000Z' }],
          }),
        };
      }
      return {
        ok: true, status: 200,
        json: async () => ({
          ok: true,
          items: [
            { convId: 'zb_1', channel: 'zalo-bot', state: 'bot', ticket: { id: 9, status: 'open' }, lastMessagePreview: '{b}Chào anh{/b}' },
            { convId: 'web:no_tk', channel: 'web-chat', state: 'bot', ticket: null, lastMessagePreview: 'Không phiếu' },
          ],
          total: 2,
        }),
      };
    },
  });
  await new Promise((r) => setTimeout(r, 20));

  const msgText = dom.nodes.get('msgList').children[0].children[1].textContent;
  assert.equal(msgText.includes('{b}'), false);
  assert.equal(msgText.includes('{orange}'), false);
  assert.equal(msgText.includes('<script>alert(1)</script>'), true, 'HTML lạ giữ dạng chữ thuần textContent, không thực thi');
  assert.equal(dom.nodes.get('msgList').children[0].children[1].children.length, 0);

  dom.nodes.get('stateSel').value = 'ticket';
  dom.nodes.get('stateSel').onchange();
  await new Promise((r) => setTimeout(r, 20));
  const convUrls = urls.filter((u) => u.includes('/convs?'));
  assert.equal(convUrls.at(-1).includes('state=all'), true, 'lọc ticket phải hỏi API state=all rồi lọc phía client');
  assert.equal(dom.nodes.get('convList').children.length, 1);
  assert.equal(dom.timers.intervals.size, 1, 'fallback polling 3s bật khi SSE lỗi');

  dom.doc.dispatchVisibility(true);
  assert.equal(dom.timers.intervals.size, 0, 'ẩn trang phải tắt polling ngay');
});

test('T1403-07: HTTP thật — phục vụ /ban-le-tan & /reception/app.js và chặn 401 khi sai token', async (t) => {
  const { base } = await startLiveServer(t);
  const page = await fetch(`${base}/ban-le-tan`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  const html = await page.text();
  assert.match(html, /\/reception\/app\.js/);

  const js = await fetch(`${base}/reception/app.js`);
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type'), /javascript/);

  const unauth = await fetch(`${base}/api/staff/convs`, { headers: { Authorization: 'Bearer wrong-token' } });
  assert.equal(unauth.status, 401);
});

test('T1403-08: HTTP thật — tải danh sách đa 6 kênh, lọc kênh & tìm kiếm, che SĐT *** trong hồ sơ', async (t) => {
  const { base, store, clock, stitch } = await startLiveServer(t);
  const at = clock.now().toISOString();
  store.convs.upsertSeen('web:w1', 'web:w1', 'v1', 'Anh Minh', at);
  store.customers.upsert('web:w1', { chat_id: 'web:w1', display_name: 'Anh Minh', phone: SAMPLE_PHONE, labels: [{ nhan: 'uy-thac' }], interests: [{ mon: 'máy nén khí', hs: '84148090' }], turns: 3 }, at);
  stitch.observeTurn({ convId: 'web:w1', channel: 'web-chat', displayName: 'Anh Minh', text: `số ${SAMPLE_PHONE}` });
  store.convs.upsertSeen('zb_2', 'zb_2', 'u2', 'Chị Hoa', at);
  store.convs.upsertSeen('oa:o3', 'oa:o3', 'u3', 'Anh Tuấn', at);
  store.convs.upsertSeen('messenger:m4', 'messenger:m4', 'u4', 'Chị Lan', at);
  store.convs.upsertSeen('zalo_personal:zp5', 'zalo_personal:zp5', 'u5', 'Chú Hùng', at);
  store.convs.upsertSeen('fb_personal:fp6', 'fb_personal:fp6', 'u6', 'Cô Mai', at);

  const auth = { Authorization: `Bearer ${TOKEN}` };
  const all = await fetch(`${base}/api/staff/convs?state=all&channel=all&limit=50`, { headers: auth }).then((r) => r.json());
  assert.equal(all.ok, true);
  assert.equal(all.total, 6);
  assert.equal(JSON.stringify(all).includes(SAMPLE_PHONE), false);

  const webOnly = await fetch(`${base}/api/staff/convs?channel=web-chat&q=Minh`, { headers: auth }).then((r) => r.json());
  assert.equal(webOnly.total, 1);
  assert.equal(webOnly.items[0].maskedPhone, '***');
  assert.equal(webOnly.items[0].labels[0].nhan, 'uy-thac');
  assert.equal(webOnly.items[0].interests[0].mon, 'máy nén khí');
});

test('T1403-09: HTTP thật — nhân viên tải tin, nhận phòng (claim), trả lời qua gate.send & trả lại bot (release)', async (t) => {
  const { base, store, clock, channel, handoff } = await startLiveServer(t);
  const convId = 'web:vis_flow_1';
  const at = clock.now().toISOString();
  store.convs.upsertSeen(convId, convId, 'vis_flow_1', 'Anh Dũng', at);
  store.messages.add({ conv_id: convId, chat_id: convId, speaker: 'khach', text: 'Cho anh gặp chuyên viên', at });
  store.tickets.open(convId, convId, 'khach-xin-nguoi', at);

  const auth = { Authorization: `Bearer ${TOKEN}` };
  const msgs0 = await fetch(`${base}/api/staff/convs/${encodeURIComponent(convId)}/messages?limit=50`, { headers: auth }).then((r) => r.json());
  assert.equal(msgs0.ok, true);
  assert.equal(msgs0.ticket.status, 'open');
  assert.equal(msgs0.messages.length, 1);

  const writeHeaders = { ...auth, 'Content-Type': 'application/json', 'x-staff-id': 'nv-01', 'x-staff-name': encodeURIComponent('Anh Thắng') };
  const claimRes = await fetch(`${base}/api/staff/convs/${encodeURIComponent(convId)}/state`, {
    method: 'POST', headers: writeHeaders, body: JSON.stringify({ action: 'claim', reason: 'erp-claim' }),
  }).then((r) => r.json());
  assert.equal(claimRes.state, 'human');
  assert.equal(handoff.stateOf(convId), 'human');
  assert.equal(store.tickets.openFor(convId).status, 'claimed');

  const replyRes = await fetch(`${base}/api/staff/convs/${encodeURIComponent(convId)}/reply`, {
    method: 'POST', headers: writeHeaders, body: JSON.stringify({ text: 'Chào anh Dũng, em hỗ trợ ngay ạ', idemKey: 'rcp-flow-1' }),
  }).then((r) => r.json());
  assert.equal(replyRes.decision, 'send');
  assert.equal(channel.sent.at(-1).text, 'Chào anh Dũng, em hỗ trợ ngay ạ');
  assert.equal(store.messages.recent(convId, 10).at(-1).speaker, 'nhan-vien');

  const releaseRes = await fetch(`${base}/api/staff/convs/${encodeURIComponent(convId)}/state`, {
    method: 'POST', headers: writeHeaders, body: JSON.stringify({ action: 'release' }),
  }).then((r) => r.json());
  assert.equal(releaseRes.state, 'bot');
  assert.equal(handoff.stateOf(convId), 'bot');
  assert.equal(store.tickets.openFor(convId), null);
});

test('T1403-10: HTTP thật — luồng SSE /api/staff/stream với Authorization Bearer phát sự kiện tức thì & block phòng', async (t) => {
  const { base, store, clock, handoff, reception } = await startLiveServer(t);
  const convId = 'messenger:fb_sse_1';
  store.convs.upsertSeen(convId, convId, 'u_sse', 'Khách FB', clock.now().toISOString());

  const ac = new AbortController();
  t.after(() => ac.abort());
  const sseRes = await fetch(`${base}/api/staff/stream`, { headers: { Authorization: `Bearer ${TOKEN}` }, signal: ac.signal });
  assert.equal(sseRes.status, 200);
  const reader = sseRes.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  const readUntil = async (pred) => {
    const end = Date.now() + 3000;
    while (!pred(buf)) {
      if (Date.now() > end) throw new Error(`SSE timeout: ${buf}`);
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
    }
  };
  await readUntil((s) => s.includes(': connected'));

  const blockRes = await fetch(`${base}/api/staff/convs/${encodeURIComponent(convId)}/state`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json', 'x-staff-id': 'nv-02', 'x-staff-name': encodeURIComponent('Hằng') },
    body: JSON.stringify({ action: 'block', reason: 'erp-block' }),
  }).then((r) => r.json());
  assert.equal(blockRes.state, 'blocked');
  assert.equal(handoff.stateOf(convId), 'blocked');

  await readUntil((s) => s.includes('"type":"state-change"') && s.includes('"state":"blocked"'));
  reception.closeStreams();
  await reader.cancel();
});
