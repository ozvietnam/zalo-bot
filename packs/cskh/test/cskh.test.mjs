// Kiểm thử đơn vị & bảo mật TDD đỏ-trước cho gói CSKH 4 nấc (T1204).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openStore } from '../../../core/store.js';
import { createGate, decide } from '../../../core/gate.js';
import { createHandoff } from '../../../core/handoff.js';
import { createRegistry, loadPacks } from '../../../core/registry.js';
import { createEngine } from '../../../core/engine.js';
import { fakeChannel, fakeClock, fakeMcp } from '../../../test/helpers/fakes.mjs';
import { findLeak } from '../../../core/redact.js';
import { chuaThongTinNhayCam } from '../../../core/sanitizer.js';
import { DEFAULT_HOTLINE } from '../../../core/sdt.js';
import { createNeuralContext } from '../../../core/neural-context.js';
import hsPack from '../../hs/index.js';
import cskhDefault, { createCskhPack } from '../index.js';
import { BIEU_CUOC, DICH_VU_UY_THAC, KHOA_HOC_1_1, NAP_DIEM_500K } from '../data.js';
import { routeCskh } from '../router.js';
import { buildDraftLeadPayload, submitDraftLead, buildVietQrCard } from '../order-handoff.js';

const ROOT = join(import.meta.dirname, '..');
const silent = { info() {}, warn() {}, error() {}, log() {} };
const NOW = '2026-12-03T03:00:00.000Z';

function makeTurn(text, extra = {}) {
  return {
    turnId: 't-1',
    chatId: 'c1',
    convId: 'c1',
    userId: 'u1',
    userName: 'Anh Minh',
    isGroup: false,
    text,
    caption: null,
    photoUrl: null,
    receivedAt: NOW,
    isStaff: false,
    channel: 'zalo',
    ...extra,
  };
}

function makeCtx(extra = {}) {
  let state = {};
  return {
    tools: new Set(),
    mcp: fakeMcp(),
    session: {
      get: () => state,
      set: (patch) => { state = { ...state, ...patch }; },
    },
    history: () => [],
    customer: null,
    now: () => new Date(NOW),
    log: silent,
    ...extra,
  };
}

test('T1204: Manifest hợp đồng gói hợp lệ & mặc định OFF == main', async () => {
  assert.equal(cskhDefault.id, 'cskh');
  assert.equal(cskhDefault.ten, 'CSKH bốn nấc');
  assert.equal(cskhDefault.audience, 'public');
  assert.equal(cskhDefault.priority, 20);
  assert.equal(cskhDefault.moneyCheck, true);
  assert.deepEqual(cskhDefault.requiresTools, []);
  assert.equal(typeof cskhDefault.match, 'function');
  assert.equal(typeof cskhDefault.handle, 'function');

  const prev = process.env.ENABLE_CSKH_PACK;
  delete process.env.ENABLE_CSKH_PACK;
  try {
    assert.equal(cskhDefault.match(makeTurn('Cước 20kg quần áo Quảng Châu về Hà Nội'), makeCtx()), false);
    assert.equal(cskhDefault.match(makeTurn('Cước 20kg quần áo'), makeCtx({ cskhEnabled: true })), true);
    process.env.ENABLE_CSKH_PACK = 'true';
    assert.equal(cskhDefault.match(makeTurn('Cước 20kg quần áo'), makeCtx()), true);
  } finally {
    if (prev === undefined) delete process.env.ENABLE_CSKH_PACK;
    else process.env.ENABLE_CSKH_PACK = prev;
  }

  const loaded = await loadPacks(join(ROOT, '..'));
  assert.ok(loaded.some((p) => p.id === 'cskh'));
});

test('T1204: Không cướp lượt tra mã HS thuần túy của gói hs', () => {
  const pack = createCskhPack({ enabled: true });
  assert.equal(pack.match(makeTurn('máy bơm nước ly tâm 1.5HP'), makeCtx()), false);
  assert.equal(pack.match(makeTurn('84137090'), makeCtx()), false);
  assert.equal(pack.match(makeTurn('xin chào'), makeCtx()), false);
});

test('T1204 Nấc 1: Tính cước 20kg Quảng Châu -> Hà Nội qua bảng chuẩn, đủ evidence & link sàn', async () => {
  const pack = createCskhPack({ enabled: true });
  const turn = makeTurn('Cước vận chuyển 20kg quần áo từ Quảng Châu về Hà Nội bao nhiêu em?');
  const res = await pack.handle(turn, makeCtx());

  assert.equal(res.replies.length, 1);
  assert.match(res.replies[0].text, /25\.650/);
  assert.match(res.replies[0].text, /513\.000/);
  assert.match(res.replies[0].text, /1688\.com/);
  assert.ok(res.labels.includes('cskh-nac-1'));
  assert.equal(res.handoff, null);

  const out = decide({ kind: 'reply', text: res.replies[0].text, inReplyToAt: NOW, pack, evidence: res.evidence }, { now: NOW });
  assert.equal(out.decision, 'send');
});

test('T1204 Nấc 1: Gọi công cụ MCP bao_cuoc_van_chuyen khi có trong ctx.tools & fallback an toàn khi lỗi', async () => {
  const pack = createCskhPack({ enabled: true, freightMcpTool: 'bao_cuoc_van_chuyen' });
  const mcpOk = fakeMcp({
    bao_cuoc_van_chuyen: () => ({ ok: true, unitPriceVnd: 24500, totalVnd: 490000, route: 'Quảng Châu - Hà Nội' }),
  });
  const resOk = await pack.handle(
    makeTurn('Báo cước 20kg đồ nhựa Quảng Châu về Hà Nội'),
    makeCtx({ tools: new Set(['bao_cuoc_van_chuyen']), mcp: mcpOk }),
  );
  assert.equal(mcpOk.calls.length, 1);
  assert.match(resOk.replies[0].text, /490\.000/);
  assert.equal(decide({ kind: 'reply', text: resOk.replies[0].text, inReplyToAt: NOW, pack, evidence: resOk.evidence }, { now: NOW }).decision, 'send');

  const mcpErr = fakeMcp({
    bao_cuoc_van_chuyen: () => { throw new Error('ECONNREFUSED 127.0.0.1:9999 secret-stack'); },
  });
  const resFb = await pack.handle(
    makeTurn('Báo cước 20kg đồ nhựa Quảng Châu về Hà Nội'),
    makeCtx({ tools: new Set(['bao_cuoc_van_chuyen']), mcp: mcpErr }),
  );
  assert.doesNotMatch(resFb.replies[0].text, /ECONNREFUSED|127\.0\.0\.1|secret-stack/);
  assert.match(resFb.replies[0].text, /513\.000/);
});

test('T1204 Nấc 1: Kiện nhỏ 0.5kg áp mức cước tối thiểu & từ chối hàng cấm nhập khẩu', async () => {
  const pack = createCskhPack({ enabled: true });
  const small = await pack.handle(makeTurn('Kiện hàng mẫu 0.5 kg từ Đông Hưng về Hà Nội giá sao?'), makeCtx());
  assert.match(small.replies[0].text, /35\.000/);
  assert.equal(decide({ kind: 'reply', text: small.replies[0].text, inReplyToAt: NOW, pack, evidence: small.evidence }, { now: NOW }).decision, 'send');

  const banned = await pack.handle(makeTurn('Báo cước vận chuyển pháo hoa nổ từ Trung Quốc về Hà Nội'), makeCtx());
  assert.match(banned.replies[0].text, /từ chối|cấm nhập khẩu/i);
  assert.doesNotMatch(banned.replies[0].text, /đ\/kg|đ\/m3/);
});

test('T1204 Nấc 1 Handoff: Hàng >= 5 tấn / FCL / nguy hiểm / mặc cả kích hoạt handoff cskh-nac-1-lo-lon', async () => {
  const pack = createCskhPack({ enabled: true });
  for (const msg of [
    'Báo giá lô máy móc 15 tấn từ Quảng Châu về Hà Nội',
    'Cho báo giá đi nguyên container FCL 40ft từ Quảng Châu về Sài Gòn',
    'Vận chuyển hóa chất nguy hiểm và pin lithium 200kg giá bao nhiêu?',
    'Cho anh giá đại lý giảm cước 20kg quần áo đi em',
  ]) {
    const res = await pack.handle(makeTurn(msg), makeCtx());
    assert.equal(res.handoff?.reason, 'cskh-nac-1-lo-lon', `Thất bại ở: ${msg}`);
    assert.ok(res.labels.includes('cskh-nac-1'));
  }
});

test('T1204 Nấc 2: 4 tiêu chí xưởng 1688, dịch từ khóa tiếng Trung & handoff khóa tài khoản', async () => {
  const pack = createCskhPack({ enabled: true });
  const crit = await pack.handle(makeTurn('Cách lọc xưởng uy tín tránh bị lừa trên 1688 thế nào?'), makeCtx());
  assert.match(crit.replies[0].text, /Đầu trâu|牛头/);
  assert.match(crit.replies[0].text, /3 năm/);
  assert.match(crit.replies[0].text, /20%/);
  assert.ok(crit.labels.includes('cskh-nac-2'));

  const kw = await pack.handle(makeTurn('Xin từ khóa tiếng Trung máy hút chân không gia đình'), makeCtx());
  assert.match(kw.replies[0].text, /家用真空机/);

  const locked = await pack.handle(makeTurn('Tài khoản Taobao của mình bị khóa đóng băng rồi'), makeCtx());
  assert.ok(locked.handoff && locked.handoff.reason.startsWith('cskh-nac-2-'));
});

test('T1204 Nấc 3 & order-handoff: Build & gửi Đơn nháp InboundLead sang erp-xnk, xử lý 409 idempotent', async () => {
  const calls = [];
  const turn = makeTurn('Tôi đồng ý thuê OZ tìm nguồn 1.000 balo học sinh, gửi hợp đồng mẫu, SĐT 0912345678');
  const payload = buildDraftLeadPayload(turn, { customer: null }, {
    productName: 'balo học sinh',
    weightKg: 350,
    route: 'Quảng Châu - Hà Nội',
    staffSummary: 'Chốt ủy thác tìm xưởng 1.000 balo học sinh',
  });
  assert.equal(payload.source, 'zalo-bot');
  assert.equal(payload.kind, 'draft_order');
  assert.equal(payload.phone, '0912345678');
  assert.equal(payload.query.productName, 'balo học sinh');
  assert.equal(payload.query.threadId, 'c1');

  const fetch409 = async (url, init) => {
    calls.push({ url, init });
    return { status: 409, ok: false, async json() { return { duplicate: true }; } };
  };
  const r409 = await submitDraftLead(payload, {
    erpBaseUrl: 'https://erp.example.test',
    token: 'tok-test-only',
    fetchImpl: fetch409,
    log: silent,
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://erp.example.test/api/webhooks/zalo-bot-leads');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer tok-test-only');
  assert.equal(r409.ok, true);
  assert.equal(r409.duplicate, true);

  const r500 = await submitDraftLead(payload, {
    erpBaseUrl: 'https://erp.example.test',
    token: 'tok-test-only',
    fetchImpl: async () => ({ status: 500, ok: false, async json() { return { error: 'boom' }; } }),
    log: silent,
  });
  assert.equal(r500.ok, false);
});

test('T1204 Nấc 3: Biểu phí 1%-3% trong evidence, thu thập RFQ & chốt ủy thác gọi erpLeadClient', async () => {
  const createdLeads = [];
  const pack = createCskhPack({
    enabled: true,
    erpLeadClient: {
      async createDraftOrder(payload) {
        createdLeads.push(payload);
        return { ok: true, id: 'lead-1', duplicate: false };
      },
    },
  });
  const fee = await pack.handle(makeTurn('Phí dịch vụ tìm nguồn ủy thác OZ bao nhiêu %?'), makeCtx());
  assert.match(fee.replies[0].text, /1%.*3%/);
  assert.match(fee.replies[0].text, /2\.000\.000/);
  assert.equal(decide({ kind: 'reply', text: fee.replies[0].text, inReplyToAt: NOW, pack, evidence: fee.evidence }, { now: NOW }).decision, 'send');

  const ctx = makeCtx();
  const rfq = await pack.handle(makeTurn('Tôi cần tìm xưởng gia công balo học sinh số lượng 1.000 cái theo mẫu riêng'), ctx);
  assert.ok(rfq.interests.length >= 1);
  assert.match(rfq.interests[0].mon, /balo học sinh/i);
  assert.equal(rfq.handoff, null);

  const deal = await pack.handle(makeTurn('Tôi đồng ý thuê OZ tìm nguồn lô này, gửi hợp đồng mẫu, SĐT 0912345678'), ctx);
  assert.equal(createdLeads.length, 1);
  assert.equal(createdLeads[0].kind, 'draft_order');
  assert.equal(createdLeads[0].phone, '0912345678');
  assert.match(createdLeads[0].query.productName, /balo học sinh/i);
  assert.equal(deal.handoff?.reason, 'cskh-nac-3-don-nhap-uy-thac');
  assert.ok(deal.labels.includes('tiem-nang-cao'));
});

test('T1204 Nấc 4 & VietQR: Thẻ VietQR cho đăng ký khóa học / nạp điểm qua gate moneyCheck; VAT/lịch thì handoff', async () => {
  const pack = createCskhPack({ enabled: true, vietQrConfig: { bankId: '970422', accountNo: 'OZPAY' } });

  const qrTopup = await pack.handle(makeTurn('Cho mình nạp điểm tra cứu gói 500k qua VietQR'), makeCtx());
  assert.match(qrTopup.replies[0].text, /VietQR/);
  assert.match(qrTopup.replies[0].text, /500\.000/);
  assert.equal(qrTopup.handoff, null);
  assert.equal(decide({ kind: 'reply', text: qrTopup.replies[0].text, inReplyToAt: NOW, pack, evidence: qrTopup.evidence }, { now: NOW }).decision, 'send');

  const qrCourse = buildVietQrCard(KHOA_HOC_1_1, { convId: 'c1', turnId: 't1', vietQrConfig: { bankId: '970422', accountNo: 'OZPAY' } });
  assert.match(qrCourse.text, /15\.000\.000/);
  assert.match(qrCourse.qrUrl, /^https:\/\/img\.vietqr\.io\/image\//);
  assert.equal(decide({ kind: 'reply', text: qrCourse.text, inReplyToAt: NOW, pack, evidence: qrCourse.evidence }, { now: NOW }).decision, 'send');

  const vat = await pack.handle(makeTurn('Khóa học 1-1 có xuất hóa đơn VAT công ty và xếp lịch học buổi tối không?'), makeCtx());
  assert.equal(vat.handoff?.reason, 'cskh-nac-4-dang-ky-khoa-hoc');
});

test('T1204 Security (Hiến pháp III): moneyCheck từ chối số tiền bịa 27.000 đ/kg qua createGate thật', async () => {
  const store = openStore(':memory:');
  const clock = fakeClock(NOW);
  const channel = fakeChannel();
  const gate = createGate({ store, channel, now: clock.now, log: () => {} });
  const pack = createCskhPack({ enabled: true });

  const out = await gate.send({
    idemKey: 'cskh:money-guard:1',
    chatId: 'c1',
    convId: 'c1',
    turnId: 'tg1',
    kind: 'reply',
    text: 'Dạ giá cước tạm tính là 27.000 đ/kg ạ',
    inReplyToAt: NOW,
    pack: { id: pack.id, moneyCheck: pack.moneyCheck },
    evidence: [25650],
  });
  assert.equal(out.decision, 'reject');
  assert.equal(out.reason, 'money:27000');
  assert.equal(channel.sent.length, 0);
  store.close();
});

test('T1204 Security (Hiến pháp II): Phòng human im 100%, khách im 120 phút -> 0 tin tự phát', async () => {
  const store = openStore(':memory:');
  const clock = fakeClock(NOW);
  const channel = fakeChannel();
  const config = { staffChatId: 'staff-1', staffUsers: new Set(['nv1']), hotline: '0972 433 318' };
  const gate = createGate({ store, channel, now: clock.now, log: () => {} });
  const handoff = createHandoff({ store, gate, config, now: clock.now, log: () => {} });
  const pack = createCskhPack({ enabled: true });
  const engine = createEngine({ config, store, channel, mcp: fakeMcp(), registry: createRegistry([pack, hsPack]), gate, handoff, now: clock.now, log: silent });

  await engine.process({ updateKey: 'u1', event: 'message.text.received', chatId: 'c1', userId: 'u1', chatType: 'PRIVATE', text: 'Cước 20kg quần áo từ Quảng Châu về Hà Nội bao nhiêu em?' });
  await engine.drain();
  assert.equal(channel.sent.length, 1);

  clock.advance('2h');
  await engine.drain();
  assert.equal(channel.sent.length, 1);

  handoff.toHuman('c1', 'nv1', 'tiep-quan');
  const humanTurn = await engine.process({ updateKey: 'u2', event: 'message.text.received', chatId: 'c1', userId: 'u1', chatType: 'PRIVATE', text: 'Báo lại giúp anh nhé' });
  assert.equal(humanTurn.skipped, 'chat-human');
  assert.equal(channel.sent.length, 1);
  store.close();
});

test('T1204 Edge Case: Câu hỏi gộp nhiều nấc (Nấc 1 + Nấc 4) & ảnh tìm nguồn 1688', async () => {
  const pack = createCskhPack({ enabled: true });
  const multi = await pack.handle(
    makeTurn('Giá cước 20kg quần áo bao nhiêu và bên em có dạy học khóa 1-1 không?'),
    makeCtx(),
  );
  assert.match(multi.replies[0].text, /513\.000/);
  assert.match(multi.replies[0].text, /15\.000\.000/);
  assert.ok(multi.labels.includes('cskh-nac-1'));
  assert.ok(multi.labels.includes('cskh-nac-4'));
  assert.equal(decide({ kind: 'reply', text: multi.replies[0].text, inReplyToAt: NOW, pack, evidence: multi.evidence }, { now: NOW }).decision, 'send');

  const photo = await pack.handle({
    ...makeTurn(null),
    photoUrl: 'https://cdn.example.test/sample.jpg',
    caption: 'Tìm giúp xưởng mẫu này trên 1688',
  }, makeCtx());
  assert.match(photo.replies[0].text, /app 1688.*máy ảnh/i);
  assert.ok(photo.labels.includes('cskh-nac-2'));
});

test('T1204 Security (Điều IX): Không nhận nhầm hotline công ty thành SĐT khách & không lộ bí mật/STK', async () => {
  const pHotlineOnly = buildDraftLeadPayload(
    makeTurn('Chốt tìm nguồn gọi lại số 0972 433 318 giúp tôi'),
    { customer: null },
    { productName: 'máy ép' },
  );
  assert.equal(pHotlineOnly.phone, null);

  const card = buildVietQrCard(NAP_DIEM_500K, { convId: 'c1', turnId: 't-sec', vietQrConfig: { bankId: '970422', accountNo: 'OZPAY' } });
  assert.equal(findLeak(card.text), null);
  assert.equal(chuaThongTinNhayCam(card.text.replace(/0972 433 318/g, '')), false);

  const netErr = await submitDraftLead(pHotlineOnly, {
    erpBaseUrl: 'https://erp.example.test',
    token: 'secret-token-never-leak',
    fetchImpl: async () => { throw new Error('Bearer secret-token-never-leak'); },
    log: silent,
  });
  assert.equal(netErr.ok, false);
  assert.equal(netErr.error, 'erp-network-error');
});

test('T1204 Vệ sinh mã nguồn & Điều VI/IX: Giới hạn số dòng, không gọi gửi kênh, không từ cấm hay dữ liệu nhạy cảm', () => {
  const limits = { 'data.js': 180, 'router.js': 220, 'order-handoff.js': 200, 'index.js': 240 };
  for (const [file, max] of Object.entries(limits)) {
    const p = join(ROOT, file);
    assert.ok(existsSync(p), `Thiếu tệp ${file}`);
    const src = readFileSync(p, 'utf8');
    const lines = src.split('\n').length;
    assert.ok(lines < max, `${file} có ${lines} dòng (phải < ${max})`);
    assert.equal(/\.(?:sendText|sendVoice)\(/.test(src), false, `${file} vi phạm Điều I`);
  }
  for (const rel of ['data.js', 'router.js', 'order-handoff.js', 'index.js', 'fixtures/cskh-bon-nac.jsonl']) {
    const raw = readFileSync(join(ROOT, rel), 'utf8');
    assert.equal(/oz-gold|to-khai|tờ khai|ecus/i.test(raw), false, `${rel} chứa từ cấm`);
    assert.equal(/\b192\.168\.\d+\.\d+|\b10\.\d+\.\d+\.\d+\b/.test(raw), false, `${rel} lộ IP nội bộ`);
  }
  assert.ok(BIEU_CUOC.bacKg.length >= 3);
  assert.equal(DICH_VU_UY_THAC.phiToiThieu, 2000000);
  assert.equal(KHOA_HOC_1_1.hocPhi, 15000000);
  assert.equal(NAP_DIEM_500K.soTien, 500000);
});

test('Spec 017 (ZALO-R2-01 & ZALO-R2-05): Chặn gia công hàng giả SHTT (0 Đơn nháp), không cướp câu pháp lý & lọc PII Nấc 3', async () => {
  const leads = [];
  const pack = createCskhPack({
    enabled: true,
    erpLeadClient: { async createDraftOrder(p) { leads.push(p); return { ok: true }; } },
  });

  const shttOrder = await pack.handle(makeTurn('tìm xưởng gia công túi gắn logo Gucci chưa có ủy quyền 500 chiếc'), makeCtx());
  assert.equal(leads.length, 0);
  assert.equal(shttOrder.handoff, null);
  assert.match(shttOrder.replies[0].text, /124\.5\.c.*213\.2.*186\/2026\/NĐ-CP/);

  for (const legalMsg of [
    'Tách hay gộp nhóm 8507 với máy khoan pin và KTCL 36/2026 thế nào?',
    'Đồ chơi 9503 và 8516.60.90 cái nào tiền kiểm cái nào hậu kiểm?',
    'OEM gắn logo nổi tiếng chưa có ủy quyền rủi ro hải quan và xử phạt theo NĐ nào?',
    'Phụ phí THC CFS D/O CIC hàng LCL cước âm -50 USD/CBM có cộng vào trị giá tính thuế không?',
  ]) {
    assert.equal(routeCskh({ text: legalMsg }, {}), null, `routeCskh không được cướp câu pháp lý: ${legalMsg}`);
    assert.equal(pack.match(makeTurn(legalMsg), makeCtx()), false);
  }

  assert.equal(routeCskh({ text: 'Vận chuyển hóa chất nguy hiểm và pin lithium 200kg giá bao nhiêu?' }, {}).params.isLargeOrSpecial, true);
  assert.equal(routeCskh({ text: 'Tìm xưởng gia công balo học sinh số lượng 1.000 cái' }, {}).intent, 'rfq');

  const piiRfq = await pack.handle(makeTurn('Tôi cần tìm xưởng gia công balo học sinh email test@example.com CCCD 001090123456 số lượng 1.000 cái'), makeCtx());
  assert.equal(piiRfq.replies[0].text.includes('test@example.com'), false);
  assert.equal(piiRfq.replies[0].text.includes('001090123456'), false);
});

test('ZALO-R4-06 #4: hotline & companyPhones động trong order-handoff, packs/cskh và neural-context', async () => {
  const customHotline = ['0988', '777', '666'].join(' ');
  const customDigits = customHotline.replace(/\s+/g, '');
  const customSet = new Set([customDigits]);
  const customerPhone = '0912345678';

  const pDyn = buildDraftLeadPayload(
    makeTurn(`Chốt tìm nguồn gọi lại hotline ${customHotline}`),
    { customer: null },
    { productName: 'máy ép', companyPhones: customSet },
  );
  assert.equal(pDyn.phone, null);
  const pCust = buildDraftLeadPayload(
    makeTurn(`Chốt tìm nguồn hotline ${customHotline}, số anh ${customerPhone}`),
    { companyPhones: customSet },
    { productName: 'máy ép' },
  );
  assert.equal(pCust.phone, customerPhone);

  const qrCustom = buildVietQrCard(NAP_DIEM_500K, { convId: 'c1', turnId: 't-hl', hotline: customHotline });
  assert.ok(qrCustom.text.includes(`hotline ${customHotline}`));
  assert.equal(qrCustom.text.includes(DEFAULT_HOTLINE), false);
  const qrFallback = buildVietQrCard(NAP_DIEM_500K, { convId: 'c1', turnId: 't-hl2' });
  assert.ok(qrFallback.text.includes(`hotline ${DEFAULT_HOTLINE}`));

  const brainDecisions = new Map();
  const leads = [];
  const pack = createCskhPack({
    enabled: true,
    hotline: customHotline,
    brainDecisions,
    erpLeadClient: { async createDraftOrder(p) { leads.push(p); return { ok: true }; } },
  });
  assert.ok(pack.footer().includes(customHotline));
  assert.equal(pack.footer().includes(DEFAULT_HOTLINE), false);
  assert.ok(pack.footer({ hotline: ['0911', '222', '333'].join(' ') }).includes('0911 222 333'));

  brainDecisions.set('t-ho', { intent: 'handoff_staff' });
  const hoRes = await pack.handle(makeTurn('gặp nhân viên', { turnId: 't-ho' }), makeCtx());
  assert.ok(hoRes.replies[0].text.includes(customHotline), `Phải giữ hotline động: ${hoRes.replies[0].text}`);

  const ctxN4 = makeCtx();
  const n4 = await pack.handle(makeTurn('Cho mình nạp điểm gói 500k qua VietQR'), ctxN4);
  assert.ok(n4.replies[0].text.includes(`hotline ${customHotline}`));

  await pack.handle(makeTurn(`Tôi đồng ý thuê OZ tìm nguồn, gọi hotline ${customHotline}`), makeCtx());
  assert.equal(leads.length, 1);
  assert.equal(leads[0].phone, null);

  const store = openStore(':memory:');
  try {
    store.messages.add({
      conv_id: 'nc-dyn', chat_id: 'nc-dyn', speaker: 'khach',
      text: `Lô 200kg Quảng Châu về Hà Nội, hotline ${customHotline}, số em ${customerPhone}`,
      at: NOW,
    });
    const nc = createNeuralContext({ store, companyPhones: customSet, now: () => new Date(NOW) });
    const snap = nc.capture('nc-dyn', { session: { hoSo: { moTa: `Máy bơm hotline ${customHotline} ${customerPhone}` } } });
    assert.ok(snap.recentMessages[0].text.includes(customHotline));
    assert.equal(snap.recentMessages[0].text.includes(customerPhone), false);
    const fmt = nc.formatPromptContext(snap);
    assert.ok(fmt.includes(customHotline));
    assert.equal(fmt.includes(customerPhone), false);
    const enr = nc.enrichQuery('Lô này 200kg về Hà Nội', snap);
    assert.ok(enr.includes(customHotline));
    assert.equal(enr.includes(customerPhone), false);
  } finally {
    store.close();
  }
});
