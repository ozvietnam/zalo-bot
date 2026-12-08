// Kiểm thử TDD Spec 065 — Trí nhớ dài hạn >= 2 năm, nối mạch phiên > 2h, đa kênh & đồng bộ oz-khach-api.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import vm from 'node:vm';
import { openStore } from '../../core/store.js';
import { createIdentityStitch } from '../../core/identity-stitch.js';
import { createMemorySummary } from '../../core/memory-summary.js';
import { createHandoff } from '../../core/handoff.js';
import { createEngine } from '../../core/engine.js';
import { createRegistry } from '../../core/registry.js';
import { createGate } from '../../core/gate.js';
import hsPack from '../../packs/hs/index.js';
import { createCskhPack } from '../../packs/cskh/index.js';
import { createWebchatNeuralWiring } from '../../services/webchat-demo/neural-wiring.js';
import { createKhachOutboxWebhookHandler, taoChuKyOutbox } from '../../core/khach-api-adapter.js';
import { createLongTermMemory, LONG_TERM_RETENTION_MS, CONTINUITY_WINDOW_MS } from '../../core/long-term-memory.js';

const ROOT = resolve(import.meta.dirname, '..', '..');
const makeClock = (start = '2026-12-08T10:30:00.000Z') => {
  let ms = Date.parse(start);
  return { now: () => new Date(ms), tick(delta) { ms += delta; }, set(iso) { ms = Date.parse(iso); } };
};
const countLines = (rel) => (readFileSync(join(ROOT, rel), 'utf8').match(/\n/g) || []).length;

function makeMemoryHarness({ clock, khachApi = null } = {}) {
  const store = openStore(':memory:');
  const stitch = createIdentityStitch({ dbPath: ':memory:', store, now: clock.now });
  const ltm = createLongTermMemory({ dbPath: ':memory:', store, identityStitch: stitch, now: clock.now });
  const sent = [];
  const channel = {
    name: 'web-chat',
    async sendText(chatId, text) { sent.push({ chatId, text }); return { ok: true }; },
    async typing() {},
  };
  const gate = createGate({ store, channel, now: clock.now, rules: { capChatDay: 200, capGroupDay: 500, capAllDay: 5000, directReplyMs: 600_000 } });
  const handoff = createHandoff({ store, gate, config: { staffChatId: 'staff', staffUsers: new Set() }, now: clock.now });
  const brainDecisions = new Map();
  const erpLeads = [];
  const config = { sessionTtlMs: 7_200_000, hotline: '0972433318', companyPhones: new Set(['0972433318']), botNames: ['Lễ tân OZ'], rateLimitPerMin: 50 };
  const mcpCalls = [];
  const mcp = {
    async listTools() { return [{ name: 'phan_loai_hs' }, { name: 'bo_sung_du_kien' }, { name: 'tra_thue' }]; },
    async callTool(name, args) {
      mcpCalls.push({ name, args });
      if (name === 'phan_loai_hs' || name === 'bo_sung_du_kien') {
        const s = String(args?.tenHang || args?.boSung || '').toLowerCase();
        if (s.includes('ấm tử sa') || s.includes('am tu sa') || name === 'bo_sung_du_kien') {
          return {
            ok: true,
            maLuot: 'L-AMTUSA',
            status: 'CAN_DU_KIEN',
            maDeXuat: '69120000',
            tenHang: 'Ấm tử sa bằng sứ',
            cauHoi: ['Ấm tử sa dùng cho bàn ăn/nhà bếp hay trang trí?'],
            deXuat: [{ maHs: '69120000', xacSuat: 60, lyDo: 'Bộ đồ ăn/nhà bếp bằng gốm sứ' }],
          };
        }
        if (s.includes('máy nén khí')) {
          return { ok: true, maLuot: 'L-MNK', status: 'CHOT_MA', maDeXuat: '84148041', tenHang: 'Máy nén khí trục vít 15kW', deXuat: [{ maHs: '84148041', xacSuat: 95, lyDo: 'Máy nén khí' }] };
        }
        return {
          ok: true,
          maLuot: 'L-TRACHAT',
          status: 'CAN_DU_KIEN',
          maDeXuat: '21012090',
          tenHang: args?.tenHang || '',
          cauHoi: ['Loại trà nào?'],
          deXuat: [{ maHs: '21012090', xacSuat: 40, lyDo: 'Chiết xuất pha trà' }],
        };
      }
      return { ok: true };
    },
  };
  const wiring = createWebchatNeuralWiring({
    store, identityStitch: stitch, handoff, mcp, geminiKey: '',
    env: {}, opts: { agentEnabled: false, longTermMemory: ltm, ...(khachApi ? { khachApi } : {}) },
    config, now: clock.now, log: { info() {}, warn() {}, error() {} }, brainDecisions, erpLeads, demoPanel: false,
  });
  const cskhPack = createCskhPack({ enabled: true, brainDecisions, agentLoop: wiring.agentLoop, freightAdapter: wiring.freightAdapter, neuralContext: wiring.neuralContext });
  const engine = createEngine({ config, store, channel, mcp, registry: createRegistry([cskhPack, hsPack]), gate, handoff, now: clock.now, log: { info() {}, warn() {}, error() {} } });
  wiring.setEngine(engine);
  wiring.setCskhPack(cskhPack);
  return { store, stitch, ltm, sent, mcpCalls, wiring, engine, handoff, gate };
}

describe('Spec 065 — Trí nhớ dài hạn >= 2 năm & khôi phục phiên liên mạch', () => {
  it('1. Tái hiện ca thật "ấm tử sa": vượt TTL 2h (4h30) quay lại gõ "pha trà" vẫn nhớ hồ sơ & xưng anh', async (t) => {
    assert.ok(LONG_TERM_RETENTION_MS >= 730 * 86_400_000, 'Retention dài hạn phải >= 2 năm (730 ngày)');
    assert.ok(CONTINUITY_WINDOW_MS >= 24 * 3600_000, 'Cửa sổ nối phiên phải >= 24 giờ');
    const clock = makeClock('2026-12-08T03:25:00.000Z');
    const h = makeMemoryHarness({ clock });
    t.after(() => { h.wiring.close(); h.ltm.close(); h.stitch.close(); h.store.close(); });

    const chatId = 'web:vis_amtusa_065';
    const send = async (text, idx) => {
      const merged = { updateKey: `u-${idx}`, channel: 'web-chat', chatType: 'PRIVATE', event: 'message.text.received', chatId, userId: 'vis_amtusa_065', text, receivedAt: clock.now().toISOString() };
      await h.wiring.beforeEngine(chatId, merged);
      await h.engine.process(merged);
      await h.wiring.onTurnDone({ chatId, merged, state: 'bot' });
    };

    await send('Chào Quyên, tư vấn nhập khẩu hàng hóa chính ngạch giúp anh nhé', 1);
    clock.tick(5 * 60_000);
    await send('mã hs hàng của ấm tử sa', 2);
    clock.tick(111 * 60_000); // +111 phút (trong TTL 2h)
    await send('vật liệu làm ấm bằng sứ', 3);

    // Chạm 4 giờ 25 phút sau (>= 2h SESSION_TTL_MS): store.sessions hết hạn!
    clock.tick((4 * 60 + 25) * 60_000);
    assert.deepEqual(h.store.sessions.get(chatId, 7_200_000, clock.now().toISOString()), {});

    const callsBefore = h.mcpCalls.length;
    await send('pha trà', 4);
    const hsCall = h.mcpCalls.slice(callsBefore).find((c) => c.name === 'phan_loai_hs');
    assert.ok(hsCall, 'Phải gọi phan_loai_hs nối tiếp hồ sơ sau khi quay lại > 2h');
    assert.match(hsCall.args.tenHang, /ấm tử sa/i, `Phải giữ nguyên mô tả "ấm tử sa", nhận: ${hsCall.args.tenHang}`);
    assert.notEqual(hsCall.args.tenHang.trim(), 'pha trà', 'Không được rơi về phân loại trần chữ "pha trà"');
    const lastBot = h.sent.at(-1)?.text || '';
    assert.doesNotMatch(lastBot, /2101\.20|\bBạn muốn tra cứu/i, 'Không được phân loại nhầm sang 2101.20 hoặc hỏi ngược kiểu người lạ mất ngữ cảnh');
    assert.equal(h.wiring.honorificOf(chatId), 'anh', 'Phải khôi phục xưng hô anh đã khóa trước đó');
  });

  it('2. Khách quay lại sau 2 năm 15 ngày (745 ngày) vẫn nhớ mặt hàng/HS, tên, xưng hô, tuyến & đóng câu hỏi treo cũ', async (t) => {
    const clock = makeClock('2026-12-08T08:00:00.000Z');
    const h = makeMemoryHarness({ clock });
    t.after(() => { h.wiring.close(); h.ltm.close(); h.stitch.close(); h.store.close(); });

    const chatId = 'zalo:khach_2nam_01';
    const turn1 = { updateKey: 'z-1', channel: 'zalo-bot', chatType: 'PRIVATE', event: 'message.text.received', chatId, userId: 'z_u1', text: 'Chào em, anh là Hùng bên công ty Minh Phát, nhờ tra mã HS máy nén khí trục vít 15kW tuyến Quảng Châu về Hà Nội và đi chính ngạch xuất VAT', receivedAt: clock.now().toISOString() };
    await h.wiring.beforeEngine(chatId, turn1);
    await h.engine.process(turn1);
    h.store.sessions.set(chatId, {
      xungHoKhach: 'anh',
      choBoSung: { maLuot: 'OLD-2Y', tenHang: 'Máy nén khí trục vít 15kW' },
      last: { maHs: '84148041', tenHang: 'Máy nén khí trục vít 15kW' },
    }, clock.now().toISOString());
    await h.wiring.onTurnDone({ chatId, merged: turn1, state: 'bot' });

    // Tua thời gian tới 2 năm + 15 ngày (745 ngày)
    clock.tick(745 * 86_400_000);
    const turn2 = { updateKey: 'z-2', channel: 'zalo-bot', chatType: 'PRIVATE', event: 'message.text.received', chatId, userId: 'z_u1', text: 'Chào Quyên, dạo này bên em vẫn làm tuyến đó chứ?', receivedAt: clock.now().toISOString() };
    await h.wiring.beforeEngine(chatId, turn2);

    const recalled = h.ltm.recall(chatId);
    assert.ok(recalled, 'Sau 745 ngày (> 2 năm) phải vẫn đọc được hồ sơ ký ức');
    assert.equal(recalled.honorific, 'anh');
    assert.match(recalled.customerName || '', /Hùng/i);
    assert.match(recalled.companyName || '', /Minh Phát/i);
    assert.ok(recalled.items.some((x) => /máy nén khí/i.test(x.tenHang || '') || x.maHs === '84148041'));
    assert.ok(recalled.routes.some((r) => /Quảng Châu.*Hà Nội/i.test(r)));

    const restoredSess = h.store.sessions.get(chatId, 7_200_000, clock.now().toISOString());
    assert.equal(restoredSess.xungHoKhach, 'anh', 'Sau 2 năm vẫn phải nhớ xưng hô anh');
    assert.equal(restoredSess.choBoSung, undefined, 'Câu hỏi treo 2 năm trước phải đóng lại để không kẹt hội thoại mới');
    assert.equal(restoredSess.last?.maHs, '84148041', 'Vẫn phải nhớ mã HS từng làm để trả lời nhanh');
  });

  it('3. Đồng bộ mọi kênh (Zalo Bot / Messenger) < 12 tin & gộp đa kênh qua SĐT', async (t) => {
    const clock = makeClock('2026-12-08T09:00:00.000Z');
    const h = makeMemoryHarness({ clock });
    t.after(() => { h.wiring.close(); h.ltm.close(); h.stitch.close(); h.store.close(); });

    const fbId = 'fb:page1:cust99';
    const mTurn = { updateKey: 'fb-1', channel: 'messenger', chatType: 'PRIVATE', event: 'message.text.received', chatId: fbId, userId: 'cust99', text: 'Chị muốn nhập đèn led nhà xưởng 200W tuyến Bằng Tường về TP.HCM, sđt chị 0912345678', receivedAt: clock.now().toISOString() };
    h.stitch.observeTurn({ convId: fbId, channel: 'messenger', text: mTurn.text, phoneVerified: true });
    await h.wiring.beforeEngine(fbId, mTurn);
    await h.engine.process(mTurn);
    await h.wiring.onTurnDone({ chatId: fbId, merged: mTurn, state: 'bot' });

    const profileFb = h.stitch.getProfileByConv(fbId);
    assert.ok(profileFb?.summary, 'Messenger chỉ 1 lượt (< 12 tin) vẫn phải lưu summary vào identityStitch');
    assert.equal(profileFb.summary.includes('0912345678'), false, 'Điều IX: cấm lộ SĐT thô trong summary');

    // Sau 180 ngày, khách nhắn từ Zalo dùng cùng SĐT → tự hợp nhất ký ức 2 năm
    clock.tick(180 * 86_400_000);
    const zlId = 'zl_user_99';
    h.stitch.observeTurn({ convId: zlId, channel: 'zalo-bot', text: 'Chị gửi lại sđt 0912345678 nhé', phoneVerified: true });
    const zlTurn = { updateKey: 'zl-2', channel: 'zalo-bot', chatType: 'PRIVATE', event: 'message.text.received', chatId: zlId, userId: 'zl_user_99', text: 'Cho chị hỏi lại hàng lần trước', receivedAt: clock.now().toISOString() };
    await h.wiring.beforeEngine(zlId, zlTurn);
    const firstTurnSess = h.store.sessions.get(zlId, 86_400_000, clock.now().toISOString());
    assert.equal(firstTurnSess?.xungHoKhach, 'chị', 'Ngay lượt quay lại đầu tiên trên kênh mới phải khôi phục xungHoKhach');
    assert.match(firstTurnSess?.episodicSummary || '', /đèn LED/i, 'Ngay lượt quay lại đầu tiên trên kênh mới phải khôi phục episodicSummary');
    const mergedRec = h.ltm.recall(zlId);
    assert.equal(mergedRec?.honorific, 'chị');
    assert.ok(mergedRec?.items?.some((x) => /đèn led/i.test(x.tenHang || '')), 'Phải thấy mặt hàng đã hỏi từ Messenger');

    // Gộp kênh thứ 3 đã có mặt hàng riêng vào personId đã có targetRow → phải giữ đủ cả 2 mặt hàng
    const oaId = 'oa_user_88';
    h.ltm.recordTurnSummary({ convId: oaId, channel: 'zalo-oa', cauHoi: 'Chị nhập khẩu quạt ly tâm 300W', replyText: 'Dạ chị' });
    h.stitch.observeTurn({ convId: oaId, channel: 'zalo-oa', text: 'SĐT chị 0912345678', phoneVerified: true });
    await h.wiring.beforeEngine(oaId, { updateKey: 'oa-2', channel: 'zalo-oa', chatType: 'PRIVATE', event: 'message.text.received', chatId: oaId, userId: 'oa_user_88', text: 'Kiểm tra giúp chị', receivedAt: clock.now().toISOString() });
    const oaRec = h.ltm.recall(oaId);
    assert.ok(oaRec?.items?.some((x) => /đèn led/i.test(x.tenHang || '')) && oaRec?.items?.some((x) => /quạt ly tâm/i.test(x.tenHang || '')), 'Hợp nhất vào targetRow sẵn có không được làm rơi mặt hàng từ kênh phụ');
  });

  it('4. Đồng bộ 2 chiều oz-khach-api: đẩy tomTatCuoc/xacThucDinhDanh & hồi sinh lạnh khi SQLite trống', async (t) => {
    const clock = makeClock('2026-12-08T10:00:00.000Z');
    const pushedTurns = [], verifiedIdentities = [];
    const khachApiA = {
      bat: true,
      async layNguCanh() { return { ok: true, timThay: false, cuocId: null, phienBan: null, trangThaiPhong: 'MO', nguCanhLoiNhac: '', briefingCard: null }; },
      async laySnapshot() { return null; },
      async capNhatLuot(payload) { pushedTurns.push(payload); return { ok: true, cuocId: '01a256b0-4ba6-799d-8809-2f3672f6974b', phienBan: 2 }; },
      async xacThucDinhDanh(payload) { verifiedIdentities.push(payload); return { ok: true }; },
      async ghiSuKienTruyNguyen() { return { ok: true }; },
    };
    const hA = makeMemoryHarness({ clock, khachApi: khachApiA });
    t.after(() => { hA.wiring.close(); hA.ltm.close(); hA.stitch.close(); hA.store.close(); });

    const chatId = 'web:vis_sync_01';
    const turnA = { updateKey: 's-1', channel: 'web-chat', chatType: 'PRIVATE', event: 'message.text.received', chatId, userId: 'vis_sync_01', text: 'Anh là Tuấn, cần tìm xưởng 1688 máy đóng gói chân không 500kg về Hà Nội', receivedAt: clock.now().toISOString() };
    await hA.wiring.beforeEngine(chatId, turnA);
    await hA.engine.process(turnA);
    await hA.wiring.onTurnDone({ chatId, merged: turnA, state: 'bot' });

    assert.equal(pushedTurns.length, 1);
    assert.ok(pushedTurns[0].tomTatCuoc, 'capNhatLuot phải đẩy tomTatCuoc sang oz-khach-api');
    assert.ok(Array.isArray(pushedTurns[0].matHangQuanTam) && pushedTurns[0].matHangQuanTam.length >= 1, 'Phải đẩy matHangQuanTam');
    assert.ok(verifiedIdentities.some((v) => v.xungHo === 'anh' && /Tuấn/i.test(v.tenHienThi || '')), 'Phải gọi xacThucDinhDanh đồng bộ xưng hô & tên');

    // Khởi tạo instance B với SQLite trống hoàn toàn (giả lập redeploy/mất cache cục bộ) → hồi sinh từ oz-khach-api!
    const khachApiB = {
      bat: true,
      async layNguCanh() {
        return {
          ok: true, timThay: true, cuocId: '01a256b0-4ba6-799d-8809-2f3672f6974b', phienBan: 2, trangThaiPhong: 'MO',
          nguCanhLoiNhac: 'Khách quan tâm máy đóng gói chân không 500kg về Hà Nội',
          briefingCard: {
            who_and_source: { xungHo: 'anh', toChucTen: null, khachTen: 'Tuấn' },
            verified_facts: [{ mon: 'máy đóng gói chân không' }],
          },
        };
      },
      async laySnapshot() {
        return { ok: true, xungHo: 'anh', tomTatSuKien: '- Nhu cầu mặt hàng: máy đóng gói chân không\n- Tuyến vận chuyển: Trung Quốc → Hà Nội' };
      },
      async capNhatLuot() { return { ok: true }; },
      async xacThucDinhDanh() { return { ok: true }; },
      async ghiSuKienTruyNguyen() { return { ok: true }; },
    };
    const hB = makeMemoryHarness({ clock, khachApi: khachApiB });
    t.after(() => { hB.wiring.close(); hB.ltm.close(); hB.stitch.close(); hB.store.close(); });

    const turnB = { updateKey: 's-2', channel: 'web-chat', chatType: 'PRIVATE', event: 'message.text.received', chatId, userId: 'vis_sync_01', text: 'Em kiểm tra tiếp giúp nhé', receivedAt: clock.now().toISOString() };
    await hB.wiring.beforeEngine(chatId, turnB);
    assert.equal(hB.wiring.honorificOf(chatId), 'anh', 'SQLite trống vẫn hồi sinh đúng xưng hô anh từ oz-khach-api');
    assert.match(hB.ltm.recall(chatId)?.summaryText || '', /máy đóng gói chân không/i);
  });

  it('5. Chặn mặt hàng rác từ câu chào "hàng hóa chính ngạch" & widget.js giữ visitorId khi retry 403', async () => {
    const ms = createMemorySummary({ maxRecentTurns: 1, maxBullets: 8 });
    const sum = ms.buildEpisodicSummary([
      { speaker: 'khach', text: 'Chào Quyên, tư vấn nhập khẩu hàng hóa chính ngạch giúp mình nhé' },
      { speaker: 'khach', text: 'tin gần' },
    ]);
    assert.equal(sum.includes('hóa chính ngạch giúp mình'), false, `Không được trích câu chào thành tên hàng: ${sum}`);
    assert.match(sum, /Chính ngạch/i, 'Phải ghi nhận yêu cầu Nhập khẩu chính ngạch');

    // Kiểm tra widget.js: khi API trả 403 rồi /session chấp nhận authTok cũ → không được sinh genVid() mới!
    const storage = new Map([['oz_webchat_vid', 'vis_giu_nguyen_123456'], ['oz_webchat_tok', 'tok_cu_abc']]);
    const fetchCalls = [];
    let msgTry = 0;
    const elements = new Map();
    const mkNode = (id = '') => {
      const n = {
        id, style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
        children: [], append(...c) { this.children.push(...c); }, appendChild(c) { this.children.push(c); return c; }, replaceChildren(...c) { this.children = [...c]; },
        remove() {}, addEventListener() {}, querySelectorAll: () => [],
      };
      if (id) elements.set(id, n);
      return n;
    };
    const shadow = { innerHTML: '', getElementById: (id) => elements.get(id) || mkNode(id), querySelectorAll: () => [] };
    const sandbox = {
      window: { location: { href: 'https://uythacnhapkhau.com/', origin: 'https://uythacnhapkhau.com' }, addEventListener() {}, dispatchEvent() {} },
      document: { currentScript: { getAttribute: () => 'https://letan-web.uythacnhapkhau.com' }, referrer: '', body: { appendChild() {} }, createElement: () => ({ attachShadow: () => shadow, className: '', style: {}, append() {}, appendChild() {} }), querySelector: () => null },
      localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: (k) => storage.delete(k) },
      sessionStorage: { getItem: () => null, setItem() {} },
      crypto: { getRandomValues: (a) => a.fill(9) },
      EventSource: class { close() {} addEventListener() {} },
      CustomEvent: class { constructor(t, d) { this.type = t; this.detail = d?.detail; } },
      URL,
      fetch: async (url, init = {}) => {
        fetchCalls.push({ url, init });
        if (url.includes('/api/webchat/session')) {
          return { ok: true, status: 200, json: async () => ({ ok: true, visitorId: 'vis_giu_nguyen_123456', visitorToken: 'tok_moi_xyz' }) };
        }
        msgTry += 1;
        if (msgTry === 1) return { ok: false, status: 403, json: async () => ({ ok: false, error: 'expired' }) };
        return { ok: true, status: 200, json: async () => ({ ok: true, state: 'bot', messages: [] }) };
      },
      setTimeout, clearTimeout,
    };
    sandbox.window.window = sandbox.window;
    vm.runInNewContext(readFileSync(join(ROOT, 'public/webchat/widget.js'), 'utf8'), sandbox);
    await sandbox.window.__ozWebchat.open();
    const sessCall = fetchCalls.find((c) => c.url.includes('/api/webchat/session'));
    assert.ok(sessCall, 'Phải gọi /api/webchat/session khi làm mới');
    assert.equal(sessCall.init?.headers?.['x-visitor-token'], 'tok_cu_abc', 'Phải gửi kèm token cũ khi làm mới phiên');
    assert.equal(storage.get('oz_webchat_tok'), 'tok_moi_xyz', 'Phải lưu lại visitorToken mới sau khi phục hồi 403');
    assert.equal(msgTry, 2, 'Phải gọi lại /api/webchat/messages thành công lần 2 sau 403');
    assert.equal(storage.get('oz_webchat_vid'), 'vis_giu_nguyen_123456', 'Không được tự xóa visitorId cũ khi server xác nhận token hợp lệ');
  });

  it('6. BVDLCN xóa sạch ký ức dài hạn, Điều IX an toàn và giữ đúng trần dòng mã', async (t) => {
    const clock = makeClock('2026-12-08T10:00:00.000Z');
    const store = openStore(':memory:');
    const stitch = createIdentityStitch({ dbPath: ':memory:', store, now: clock.now });
    const ltm = createLongTermMemory({ dbPath: ':memory:', store, identityStitch: stitch, now: clock.now });
    t.after(() => { ltm.close(); stitch.close(); store.close(); });

    const cid = 'web:vis_erase_01';
    ltm.recordTurnSummary({ convId: cid, channel: 'web-chat', cauHoi: 'Anh tên Long, sđt 0987654321 hỏi ấm tử sa 69120000', replyText: 'Dạ vâng anh' });
    assert.ok(ltm.recall(cid));
    assert.equal(JSON.stringify(ltm.recall(cid)).includes('0987654321'), false);

    const secret = 'bvdlcn-secret-test';
    const handler = createKhachOutboxWebhookHandler({ outboxSecret: secret, store, identityStitch: stitch, longTermMemory: ltm, now: clock.now });
    const body = JSON.stringify({ suKien: 'XOA_DU_LIEU_BVDLCN', outboxId: 'ob-erase-1', duLieu: { cacLienKetKenh: [{ kenh: 'web_letan', dinhDanhKenh: 'vis_erase_01' }] } });
    const ts = String(Math.floor(clock.now().getTime() / 1000));
    const sig = taoChuKyOutbox(body, secret, ts);
    const { Readable } = await import('node:stream');
    const req = Object.assign(Readable.from([Buffer.from(body)]), { method: 'POST', url: '/api/webhooks/khach-outbox', headers: { 'x-oz-chu-ky': sig, 'x-oz-timestamp': ts } });
    let statusCode = 0;
    const res = { writeHead(c) { statusCode = c; }, end() {} };
    handler(req, res);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(statusCode, 200);
    assert.equal(ltm.recall(cid), null, 'Webhook BVDLCN phải xóa sạch dữ liệu trong longTermMemory');

    // Kiểm tra xóa theo phòng nhóm (/xoa-du-lieu ghi chat_id='g1', conv_id='g1:u1') + không xóa nhầm tạo mới cùng ms
    ltm.recordTurnSummary({ convId: 'g1:u1', channel: 'zalo-bot', cauHoi: 'Anh Bình hỏi đèn pin 85131090', replyText: 'Dạ anh' });
    ltm.recordTurnSummary({ convId: 'g1:u2', channel: 'zalo-bot', cauHoi: 'Chị Hoa hỏi kính mắt 90049090', replyText: 'Dạ chị' });
    const eraseIso = clock.now().toISOString();
    store.audit.add({ at: eraseIso, turn_id: 't-del-1', conv_id: 'g1:u1', chat_id: 'g1', type: 'erase', data: { by: 'staff1' } });
    clock.tick(1);
    store.audit.add({ at: clock.now().toISOString(), turn_id: 't-del-2', conv_id: 'g1:u1', chat_id: 'g1', type: 'erase', data: { by: 'staff1' } });
    assert.equal(ltm.recall('g1:u1'), null, 'Xóa dữ liệu trong nhóm phải xóa sạch LTM của g1:u1');
    assert.ok(ltm.recall('g1:u2'), 'Xóa dữ liệu của g1:u1 trong nhóm không được xóa của g1:u2');
    // Tạo lại cùng 1 ms phải được giữ lại (r.at > up)
    ltm.recordTurnSummary({ convId: 'g1:u3', channel: 'zalo-bot', cauHoi: 'Anh Nam hỏi máy in 84433210', replyText: 'Dạ anh' });
    store.audit.add({ at: clock.now().toISOString(), turn_id: 't-del-3', conv_id: 'g1:u3', chat_id: 'g1', type: 'erase', data: { by: 'staff1' } });
    assert.ok(ltm.recall('g1:u3'), 'Bản ghi tạo cùng ms không được bị r.at > up xóa nhầm');

    assert.equal(countLines('services/webchat-demo/neural-wiring.js'), 199, 'neural-wiring.js phải giữ đúng 199 dòng');
    assert.equal(countLines('core/khach-api-adapter.js'), 267, 'khach-api-adapter.js phải giữ đúng 267 dòng');
    assert.ok(countLines('core/long-term-memory.js') < 260, 'core/long-term-memory.js phải < 260 dòng');
  });
});
