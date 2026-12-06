// Kiểm thử Spec 048: Suy nguyên nguồn khách đa kênh & First-Touch / Last-Touch attribution.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import vm from 'node:vm';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  ATTR_KEYS,
  docAttributionAnToan,
  suyuanNguonChinh,
  trichNguoiGioiThieu,
  createAttributionStore,
} from '../../core/attribution-store.js';
import { chuanHoaReferralMeta, parse, parseAll } from '../../channels/messenger.js';
import { mergeUpdates } from '../../core/debounce.js';
import { openStore } from '../../core/store.js';
import { createGate } from '../../core/gate.js';
import { createRegistry } from '../../core/registry.js';
import { createEngine } from '../../core/engine.js';
import { createChannel as createWebChatChannel } from '../../channels/web-chat.js';
import { createWebchatGateway } from '../../core/webchat-gateway.js';
import { fakeChannel, fakeClock, fakeMcp } from '../helpers/fakes.mjs';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('048-1: docAttributionAnToan lọc whitelist, cắt control char/< >, đọc query URL & giữ Meta referral', () => {
  assert.equal(ATTR_KEYS.includes('ctwa_clid'), true);
  assert.equal(docAttributionAnToan(null), null);
  assert.equal(docAttributionAnToan([]), null);
  assert.equal(docAttributionAnToan({ unknownKey: 'ignored', evil: '<script>' }), null);

  const clean = docAttributionAnToan({
    utm_source: '  facebook\x00<script>  ',
    landingUrl: 'https://uythacnhapkhau.com/bao-gia?utm_campaign=tet_2026&fbclid=fb_999&ignored=1',
    adId: 'ad_123',
    kenhCon: 'facebook_ads',
    extraGarbage: 'drop-me',
  });
  assert.deepEqual(clean, {
    utm_source: 'facebookscript',
    utm_campaign: 'tet_2026',
    fbclid: 'fb_999',
    landingUrl: 'https://uythacnhapkhau.com/bao-gia?utm_campaign=tet_2026&fbclid=fb_999&ignored=1',
    kenhCon: 'facebook_ads',
    adId: 'ad_123',
  });

  const fromPageUrl = docAttributionAnToan({
    pageUrl: 'https://uythacnhapkhau.com/lo-hang?utm_source=tiktok&ttclid=tt_111&utm_medium=cpc',
    utm_source: 'override_src',
  });
  assert.equal(fromPageUrl.utm_source, 'override_src');
  assert.equal(fromPageUrl.ttclid, 'tt_111');
  assert.equal(fromPageUrl.utm_medium, 'cpc');

  const longVal = 'a'.repeat(500);
  assert.equal(docAttributionAnToan({ ref: longVal }).ref.length, 400);
});

test('048-2: suyuanNguonChinh chuẩn hoá đúng nguồn chính, kênh con & tag', () => {
  assert.deepEqual(suyuanNguonChinh(null), { nguonChinh: 'truc_tiep', kenhCon: 'direct', tag: 'direct' });
  assert.deepEqual(suyuanNguonChinh({ adId: 'ad_123', kenhCon: 'facebook_ads' }), {
    nguonChinh: 'facebook', kenhCon: 'facebook_ads', tag: 'facebook_ads:ad_123',
  });
  assert.deepEqual(suyuanNguonChinh({ postId: 'post_88', kenhCon: 'facebook_post' }), {
    nguonChinh: 'facebook', kenhCon: 'facebook_post', tag: 'facebook_post:post_88',
  });
  assert.deepEqual(suyuanNguonChinh({ refTag: 'bao-gia-hn', kenhCon: 'messenger_referral' }), {
    nguonChinh: 'facebook', kenhCon: 'messenger_referral', tag: 'messenger_referral:bao-gia-hn',
  });
  assert.deepEqual(suyuanNguonChinh({ replyToMid: 'mid.9', kenhCon: 'messenger_reply' }), {
    nguonChinh: 'facebook', kenhCon: 'messenger_reply', tag: 'messenger_reply',
  });
  assert.deepEqual(suyuanNguonChinh({ utm_source: 'tiktok', utm_campaign: 'sale_t12' }), {
    nguonChinh: 'tiktok', kenhCon: 'web_utm', tag: 'tiktok:sale_t12',
  });
  assert.deepEqual(suyuanNguonChinh({ ttclid: 'tt_1', utm_campaign: 'vid_1' }), {
    nguonChinh: 'tiktok', kenhCon: 'tiktok_ads', tag: 'tiktok_ads:vid_1',
  });
  assert.deepEqual(suyuanNguonChinh({ gclid: 'gc_1' }), {
    nguonChinh: 'google', kenhCon: 'google_ads', tag: 'google_ads',
  });
  assert.deepEqual(suyuanNguonChinh({ utm_source: 'zalo_oa' }), {
    nguonChinh: 'gioi_thieu', kenhCon: 'web_utm', tag: 'web_utm:zalo_oa',
  });
  assert.deepEqual(suyuanNguonChinh({ referrer: 'https://www.partner.vn/bai-viet' }), {
    nguonChinh: 'gioi_thieu', kenhCon: 'web_referrer', tag: 'web_referrer:partner.vn',
  });
});

test('048-3: trichNguoiGioiThieu nhận diện lời giới thiệu & che SĐT/PII', () => {
  assert.equal(trichNguoiGioiThieu('Em được anh Minh giới thiệu qua hỏi cước'), 'Minh');
  assert.equal(trichNguoiGioiThieu('Bên cty Đại Phát chỉ qua bên mình'), 'cty Đại Phát');
  assert.equal(trichNguoiGioiThieu('Cty Đại Phát chỉ qua bên mình'), 'Đại Phát');
  assert.equal(trichNguoiGioiThieu('Em được Nam giới thiệu ạ'), 'Nam');
  const masked = trichNguoiGioiThieu('Chị Lan 0912345678 giới thiệu em qua');
  assert.equal(masked.includes('0912345678'), false);
  assert.match(masked, /\*\*\*/);
  assert.equal(trichNguoiGioiThieu('Chào shop báo giá giúp em'), null);
});

test('048-4: createAttributionStore giữ first_touch bất biến & không ghi đè direct lên last_touch', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'oz-attr-048-'));
  let tick = 0;
  const store = createAttributionStore({
    dbPath: join(dir, 'attr.db'),
    now: () => new Date(Date.UTC(2026, 11, 6, 6, tick++, 0)),
  });
  t.after(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });

  const r1 = store.recordTouch({
    convId: 'web:vis_1', visitorId: 'vis_1',
    attribution: { utm_source: 'facebook', fbclid: 'fb_1', utm_campaign: 'c1' },
  });
  assert.equal(r1.nguonFirstTouch, 'facebook_ads:c1');
  assert.equal(r1.nguonLastTouch, 'facebook_ads:c1');
  const firstSeen = r1.firstSeenAt;

  // Chạm tiếp theo chỉ có landingUrl (direct) -> KHÔNG ghi đè last_touch non-direct
  const r2 = store.recordTouch({
    convId: 'web:vis_1', visitorId: 'vis_1',
    attribution: { landingUrl: 'https://uythacnhapkhau.com/lien-he' },
  });
  assert.equal(r2.nguonFirstTouch, 'facebook_ads:c1');
  assert.equal(r2.nguonLastTouch, 'facebook_ads:c1');
  assert.equal(r2.firstSeenAt, firstSeen);

  // Chạm quảng cáo Google + lời giới thiệu -> cập nhật last_touch & referralNote, giữ nguyên first_touch
  const r3 = store.recordTouch({
    convId: 'web:vis_1', visitorId: 'vis_1',
    attribution: { gclid: 'g_99' },
    referralNote: 'Anh Hùng 0912345678',
  });
  assert.equal(r3.nguonFirstTouch, 'facebook_ads:c1');
  assert.equal(r3.nguonLastTouch, 'google_ads');
  assert.equal(r3.referralNote.includes('0912345678'), false);
  assert.match(r3.referralNote, /Hùng/);

  // Chạm tiếp theo referralNote=null -> COALESCE giữ referral_note cũ
  const r4 = store.recordTouch({ convId: 'web:vis_1', visitorId: 'vis_1', attribution: { ttclid: 'tt_2' } });
  assert.equal(r4.nguonLastTouch, 'tiktok_ads');
  assert.match(r4.referralNote, /Hùng/);

  assert.equal(store.getByConv('web:vis_1').nguonFirstTouch, 'facebook_ads:c1');
  assert.equal(store.erase('web:vis_1'), true);
  assert.equal(store.erase('web:vis_1'), false);
  assert.equal(store.getByConv('web:vis_1'), null);
});

test('048-5: Messenger parse postback, referral, ads_context_data, reply_to & bỏ qua delivery/read', () => {
  const payload = {
    object: 'page',
    entry: [{
      id: 'fb_page_2002',
      messaging: [
        { sender: { id: 'fb_user_1' }, recipient: { id: 'fb_page_2002' }, delivery: { mids: ['m1'] } },
        { sender: { id: 'fb_user_1' }, recipient: { id: 'fb_page_2002' }, read: { watermark: 1 } },
        {
          sender: { id: 'fb_user_1' }, recipient: { id: 'fb_page_2002' },
          postback: {
            title: 'Nhận báo giá', payload: 'GET_QUOTE',
            referral: { ref: 'btn_start', source: 'ADS', ad_id: 'ad_777', ctwa_clid: 'ctwa_1', ads_context_data: { ad_title: 'Cước 1688 siêu rẻ', post_id: 'p_55' } },
          },
        },
        {
          sender: { id: 'fb_user_2' }, recipient: { id: 'fb_page_2002' },
          referral: { ref: 'qr_brochure', source: 'SHORTLINK', referer_uri: 'https://m.me/oz?ref=qr_brochure' },
        },
        {
          sender: { id: 'fb_user_3' }, recipient: { id: 'fb_page_2002' },
          message: { mid: 'mid.r1', text: 'Giá sao shop?', reply_to: { mid: 'mid.orig.99' } },
        },
      ],
    }],
  };

  const all = parseAll(payload);
  assert.equal(all.length, 3);
  assert.equal(all[0].event, 'message.postback.received');
  assert.equal(all[0].text, 'Nhận báo giá');
  assert.equal(all[0].attribution.kenhCon, 'facebook_ads');
  assert.equal(all[0].attribution.adId, 'ad_777');
  assert.equal(all[0].attribution.postId, 'p_55');
  assert.equal(all[0].attribution.ctwaClid, 'ctwa_1');
  assert.equal(all[0].attribution.adTitle, 'Cước 1688 siêu rẻ');

  assert.equal(all[1].event, 'message.referral.received');
  assert.equal(all[1].text, 'Xin chào (qr_brochure)');
  assert.equal(all[1].attribution.kenhCon, 'messenger_referral');
  assert.equal(all[1].attribution.refTag, 'qr_brochure');

  assert.equal(all[2].event, 'message.text.received');
  assert.equal(all[2].attribution.kenhCon, 'messenger_reply');
  assert.equal(all[2].attribution.replyToMid, 'mid.orig.99');

  const directStandalone = parse({
    sender: { id: 'fb_user_9' }, recipient: { id: 'fb_page_2002' },
    referral: { source: 'ADS', ads_context_data: { ad_title: 'Tư vấn ủy thác' } },
  });
  assert.equal(directStandalone.event, 'message.referral.received');
  assert.equal(directStandalone.text, 'Tư vấn ủy thác');
  assert.equal(chuanHoaReferralMeta({}, { text: 'bình thường' }), null);
});

test('048-6: engine.js xử lý message.postback.received & message.referral.received như tin văn bản', async () => {
  const store = openStore();
  const clock = fakeClock('2026-12-06T03:00:00.000Z');
  const channel = fakeChannel();
  const seen = [];
  const spy = {
    id: 'spy', ten: 'Spy', version: '1', audience: 'public', priority: 50, match: () => true,
    async handle(turn) { seen.push(turn.text); return { replies: [{ text: `OK:${turn.text}` }], evidence: [] }; },
  };
  const engine = createEngine({
    config: {}, store, channel, mcp: fakeMcp({}), vision: null,
    registry: createRegistry([spy]), gate: createGate({ store, channel, now: clock.now }),
    now: clock.now, log: { info() {}, error() {} },
  });

  await engine.process({ updateKey: 'pb-1', event: 'message.postback.received', chatId: 'fb_1', userId: 'fb_1', chatType: 'PRIVATE', text: 'Nhận báo giá' });
  await engine.process({ updateKey: 'rf-1', event: 'message.referral.received', chatId: 'fb_2', userId: 'fb_2', chatType: 'PRIVATE', text: 'Xin chào (qr)' });
  assert.deepEqual(seen, ['Nhận báo giá', 'Xin chào (qr)']);
  store.close();
});

test('048-7: debounce mergeUpdates giữ attribution và pageUrl khi có', () => {
  const merged = mergeUpdates([
    { updateKey: 'k1', event: 'message.text.received', chatId: 'c1', userId: 'u1', chatType: 'PRIVATE', text: 'Alo', pageUrl: 'https://oz.vn/?utm_source=fb', attribution: { utm_source: 'fb' } },
    { updateKey: 'k2', event: 'message.text.received', chatId: 'c1', userId: 'u1', chatType: 'PRIVATE', text: 'báo giá' },
  ]);
  assert.deepEqual(merged.attribution, { utm_source: 'fb' });
  assert.equal(merged.pageUrl, 'https://oz.vn/?utm_source=fb');

  const plain = mergeUpdates([{ updateKey: 'k3', event: 'message.text.received', chatId: 'c1', userId: 'u1', chatType: 'PRIVATE', text: 'Hi' }]);
  assert.equal('attribution' in plain, false);
  assert.equal('pageUrl' in plain, false);
});

test('048-8: webchat-gateway ghi attribution ở /session & /messages, đính vào update', async (t) => {
  const store = openStore(':memory:');
  const attrStore = createAttributionStore();
  const callbacks = [];
  const engineCalls = [];
  t.after(() => { attrStore.close(); store.close(); });

  const gw = createWebchatGateway({
    webChatChannel: createWebChatChannel({ secret: 's' }),
    engine: { async process(u) { engineCalls.push(u); } },
    store,
    handoff: { stateOf: () => 'bot' },
    debouncer: null,
    attributionStore: attrStore,
    onAttribution: async (ev) => { callbacks.push(ev); if (ev.attribution.utm_source === 'err') throw new Error('boom'); },
    requireVisitorToken: false,
    log: { info() {}, warn() {}, error() {} },
  });
  const srv = http.createServer((req, res) => { if (!gw.handler(req, res)) { res.writeHead(404); res.end(); } });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(async () => { gw.closeStreams(); await new Promise((r) => srv.close(r)); });
  const base = `http://127.0.0.1:${srv.address().port}`;

  const sesRes = await fetch(`${base}/api/webchat/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      visitorId: 'vis_attr_01',
      attribution: { utm_source: 'facebook', fbclid: 'fb_99', landingUrl: 'https://uythacnhapkhau.com/?utm_campaign=c_fb' },
    }),
  });
  assert.equal(sesRes.status, 200);
  const saved = attrStore.getByConv('web:vis_attr_01');
  assert.equal(saved.nguonFirstTouch, 'facebook_ads:c_fb');
  assert.equal(callbacks.length, 1);

  const msgRes = await fetch(`${base}/api/webchat/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      visitorId: 'vis_attr_01',
      text: 'Cho em hỏi giá cước',
      pageUrl: 'https://uythacnhapkhau.com/bang-gia?gclid=gc_88',
    }),
  });
  assert.equal(msgRes.status, 200);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(attrStore.getByConv('web:vis_attr_01').nguonFirstTouch, 'facebook_ads:c_fb');
  assert.equal(attrStore.getByConv('web:vis_attr_01').nguonLastTouch, 'google_ads');
  assert.equal(engineCalls[0].attribution.gclid, 'gc_88');
});

test('048-9: widget.js thu thập utm/clid/referrer vào sessionStorage oz_webchat_attr & gửi trong /session', async () => {
  const mkNode = (tag, id = '') => ({
    tag, id, className: '', textContent: '', value: '', disabled: false, style: {}, children: [],
    classList: { add() {}, remove() {}, contains: () => false, toggle() {} },
    append(...a) { this.children.push(...a); }, appendChild(a) { this.append(a); return a; }, replaceChildren(...a) { this.children = [...a]; },
  });
  const byId = new Map(['fab', 'box', 'sub', 'resetBtn', 'closeBtn', 'banner', 'errBox', 'chips', 'msgs', 'welcomeNote', 'form', 'preview', 'previewName', 'clearImg', 'fileInp', 'camBtn', 'txt', 'sendBtn'].map((id) => [id, mkNode('div', id)]));
  const root = { innerHTML: '', getElementById: (id) => byId.get(id) || null, querySelectorAll: () => [] };
  const ls = new Map(), ss = new Map(), sessionBodies = [];
  const sandbox = {
    window: { location: { origin: 'https://uythacnhapkhau.com', href: 'https://uythacnhapkhau.com/?utm_source=tiktok&utm_campaign=tet&ttclid=tt_7' }, addEventListener() {}, dispatchEvent() {} },
    document: { referrer: 'https://tiktok.com/@oz', currentScript: null, querySelector: () => null, body: mkNode('body'), createElement: (t) => ({ ...mkNode(t), attachShadow: () => root }) },
    localStorage: { getItem: (k) => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) },
    sessionStorage: { getItem: (k) => ss.get(k) ?? null, setItem: (k, v) => ss.set(k, String(v)) },
    crypto: { getRandomValues: (a) => a.fill(5) },
    CustomEvent: class {}, URL, setTimeout, clearTimeout,
    EventSource: class { addEventListener() {} close() {} },
    fetch: async (url, init = {}) => {
      if (url.endsWith('/api/webchat/session')) {
        sessionBodies.push(JSON.parse(init.body));
        return { ok: true, status: 200, json: async () => ({ ok: true, visitorToken: 'tok-w' }) };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true, state: 'bot', messages: [] }) };
    },
  };
  vm.runInNewContext(readFileSync(join(ROOT, 'public/webchat/widget.js'), 'utf8'), sandbox);
  const stored = JSON.parse(ss.get('oz_webchat_attr'));
  assert.equal(stored.utm_source, 'tiktok');
  assert.equal(stored.ttclid, 'tt_7');
  assert.equal(stored.referrer, 'https://tiktok.com/@oz');

  // Giả lập đổi URL trang sau khi đã lưu sessionStorage -> vẫn giữ attribution landing ban đầu
  sandbox.window.location.href = 'https://uythacnhapkhau.com/lien-he';
  await sandbox.window.__ozWebchat.open();
  assert.equal(sessionBodies.length, 1);
  assert.equal(sessionBodies[0].attribution.utm_source, 'tiktok');
  assert.equal(sessionBodies[0].attribution.ttclid, 'tt_7');
});

test('048-10: giới hạn số dòng các tệp sở hữu', () => {
  const nl = (rel) => (readFileSync(join(ROOT, rel), 'utf8').match(/\n/g) || []).length;
  const sp = (rel) => readFileSync(join(ROOT, rel), 'utf8').split('\n').length;
  assert.ok(nl('core/attribution-store.js') < 175);
  assert.ok(nl('channels/messenger.js') < 292);
  assert.equal(nl('core/engine.js'), 341);
  assert.ok(nl('core/debounce.js') < 155);
  assert.ok(sp('core/webchat-gateway.js') < 300);
  assert.ok(sp('public/webchat/widget.js') < 300);
});
