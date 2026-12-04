// Kiểm thử TDD Spec 015: Chuẩn hóa Luồng Lễ Tân — Hải Quan (rutHoSoThuocTinh, pickHs/CAN_DU_KIEN, locCauHoiCong, WebChat E2E).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWebchatDemoApp } from '../../services/webchat-demo/server.js';
import { PACKAGES, pickHs } from '../../packs/hs/packages.js';
import { rutHoSoThuocTinh } from '../../packs/hs/ho-so-thuoc-tinh.js';
import { locCauHoiCong } from '../../packs/hs/cong-duyet-cau-hoi.js';

const silent = { info() {}, warn() {}, error() {}, log() {} };

const LIVE_MOTOR_RESULT = {
  ok: true,
  maLuot: '2bebcb35-6f2b-48c5-94fe-511b297021e8',
  trangThai: 'CAN_DU_KIEN',
  hoi: [
    {
      khoa: 'kieuDongCoDien',
      loai: 'DONG_8',
      canCu: 'ranh-gioi-pn6',
      trich: '8501102 Động cơ bước',
      llmCungHoi: true,
      questionVi: 'Động cơ là động cơ bước, động cơ hướng trục (quay đĩa) hay loại khác?',
    },
    {
      khoa: 'power',
      loai: 'TRUONG_KHAI',
      canCu: 'truong-khai-nhom',
      trich: 'Công suất (W, kW, HP)',
      questionVi: 'Công suất của hàng là gì? (W, kW, HP)',
    },
    {
      khoa: 'rpm',
      loai: 'TRUONG_KHAI',
      canCu: 'truong-khai-nhom',
      trich: 'Vòng/phút (rpm)',
      questionVi: 'Vòng/phút của hàng là gì?',
    },
    {
      khoa: 'phaseCount',
      loai: 'TRUONG_KHAI',
      canCu: 'truong-khai-nhom',
      trich: 'Số pha (1 pha/3 pha)',
      questionVi: 'Số pha của hàng là gì? (1 pha/3 pha)',
    },
  ],
  ketQua: {
    status: 'NEED_FACTS',
    results: [
      {
        hs: '850110',
        hsLevel: 6,
        confidence: 60,
        reason: 'Hồ sơ thiếu dữ kiện quyết định mã: Loại động cơ (có chổi than hay không chổi than); Ứng dụng cụ thể của động cơ',
        conditions: [
          { fact: 'Loại động cơ (có chổi than hay không chổi than)', status: 'UNKNOWN', evidence: '' },
          { fact: 'Ứng dụng cụ thể của động cơ', status: 'UNKNOWN', evidence: '' },
        ],
      },
    ],
    candidates: {
      headings: ['8501', '8537'],
      precedentCodes: [{ hs: '85013160', ozCount: 13 }, { hs: '85011049', ozCount: 1 }],
    },
    dossier: {
      mic: { pages: [{ hsCode: '8501101000', name: 'DC Micro Motor 24V' }] },
    },
    canCuPhapLy: { vanBan: { soHieu: '85/2026/TT-BTC' } },
  },
};

test('015-1: rutHoSoThuocTinh bóc chuẩn công suất W/kW/HP, điện áp V, dòng điện DC/AC, số pha và vòng/phút', () => {
  const dc = rutHoSoThuocTinh('phân loại hs code động cơ điện 1 chiều 24 v, 2.2w');
  assert.equal(dc.congSuat.watts, 2.2);
  assert.equal(dc.dienAp.volts, 24);
  assert.equal(dc.dongDien, 'DC');
  assert.equal(dc.soPha, 'KHONG_AP_DUNG');
  assert.equal(dc.daNeu.congSuat, true);
  assert.equal(dc.daNeu.dienAp, true);

  const kw = rutHoSoThuocTinh('động cơ xoay chiều 3 pha 0.75kW 380V 1500 rpm', { hoSo: { congDung: 'bơm nước công nghiệp' } });
  assert.equal(kw.congSuat.watts, 750);
  assert.equal(kw.dienAp.volts, 380);
  assert.equal(kw.dongDien, 'AC');
  assert.equal(kw.soPha, '3');
  assert.equal(kw.vongQuay, 1500);
  assert.equal(kw.daNeu.congDung, true);

  const hp = rutHoSoThuocTinh('motor 1.5HP 3000 vòng/phút');
  assert.ok(Math.abs(hp.congSuat.watts - 1118.55) < 0.1);
  assert.equal(hp.vongQuay, 3000);
});

test('015-2: pickHs và PACKAGES[0].xong KHÔNG rò mã 85013160 hay gọi tra_thue khi trạng thái là CAN_DU_KIEN', async () => {
  assert.equal(pickHs(LIVE_MOTOR_RESULT), null, 'CAN_DU_KIEN có mã 6 số + precedentCodes 85013160 phải trả null');
  assert.equal(pickHs({ data: { x: { y: { hsCode: '85044090' } } } }), '85044090', 'giữ tương thích fallback khi không có kết quả phân loại mới');

  const toolCalls = [];
  const session = {};
  const ctx = {
    tools: new Set(['phan_loai_hs', 'ket_qua_phan_loai', 'bo_sung_du_kien', 'tra_thue', 'tra_thu_tuc_nhap_khau']),
    session,
    log: silent,
    mcp: {
      async callTool(name, args) {
        toolCalls.push({ name, args });
        return { ok: true, data: { hsCode: args.maHs, taxNkPreferential: '20' } };
      },
    },
  };

  // Thậm chí khi Cổng trả mã ứng viên 8 số ở CAN_DU_KIEN vẫn không tự động tra thuế/thủ tục và không chốt last.maHs
  const canDuKien8So = {
    ok: true,
    maLuot: 'ML-8-CAN-DU-KIEN',
    trangThai: 'CAN_DU_KIEN',
    hoi: [{ questionVi: 'Bơm ly tâm hay bơm piston?' }],
    ketQua: { status: 'NEED_FACTS', results: [{ hs: '84137090', reason: 'Nếu là bơm ly tâm.' }], canCuPhapLy: { vanBan: { soHieu: '85/2026/TT-BTC' } } },
  };
  const out = await PACKAGES[0].xong(canDuKien8So, { tenHang: 'máy bơm', cauMoi: 'máy bơm' }, ctx);
  assert.equal(toolCalls.length, 0, 'CAN_DU_KIEN tuyệt đối không tự gọi tra_thue hoặc tra_thu_tuc_nhap_khau');
  assert.equal(session.last?.maHs, null, 'chưa chốt mã thì last.maHs phải là null');
  assert.ok(session.chiTiet?.text, 'phải lưu bản chi tiết căn cứ cho lệnh chi tiết');
  assert.match(out, /85\/2026\/TT-BTC/);

  const outMotor = await PACKAGES[0].xong(LIVE_MOTOR_RESULT, { tenHang: 'động cơ điện 1 chiều 24 v, 2.2w', cauMoi: 'phân loại hs code động cơ điện 1 chiều 24 v, 2.2w' }, { ...ctx, session: {} });
  assert.doesNotMatch(outMotor, /8501\.?31\.?60/, 'tuyệt đối không rò 8501.31.60');
});

test('015-3: locCauHoiCong bỏ câu hỏi trùng công suất & số pha DC, chỉ giữ câu phân nhánh mã + công dụng thực tế', () => {
  const hsThuocTinh = rutHoSoThuocTinh('phân loại hs code động cơ điện 1 chiều 24 v, 2.2w');
  const out = locCauHoiCong(LIVE_MOTOR_RESULT.hoi, {
    hoSoThuocTinh: hsThuocTinh,
    results: LIVE_MOTOR_RESULT.ketQua.results,
  });
  const texts = out.map((x) => (typeof x === 'string' ? x : x.questionVi));
  assert.ok(texts.some((t) => /động cơ bước/i.test(t)), 'phải giữ câu hỏi kiểu động cơ bước/hướng trục');
  assert.ok(texts.some((t) => /công dụng thực tế|máy hay thiết bị nào/i.test(t)), 'phải bổ sung câu hỏi công dụng thực tế từ UNKNOWN condition');
  assert.equal(texts.some((t) => /công suất/i.test(t)), false, 'đã nêu 2.2w thì không hỏi lại công suất');
  assert.equal(texts.some((t) => /số pha/i.test(t)), false, 'động cơ 1 chiều (DC) không hỏi 1 pha/3 pha');
  assert.equal(texts.some((t) => /vòng\/phút/i.test(t)), false, 'ẩn trường khai rpm khi câu DONG_8 đang mở');

  // Chốt an toàn: nếu lọc hết thì vẫn giữ tối đa 2 câu đầu để không im lặng
  const fallbackOut = locCauHoiCong([{ khoa: 'power', loai: 'TRUONG_KHAI', questionVi: 'Công suất là gì?' }], { hoSoThuocTinh: hsThuocTinh });
  assert.equal(fallbackOut.length, 1);
});

test('015-4 E2E WebChat: động cơ điện 1 chiều 24V 2.2W trả gọn đúng 8501.10, không 8501.31.60, "chi tiết" xem được căn cứ', async (t) => {
  const mcpCalls = [];
  let nowMs = Date.parse('2026-12-04T09:00:00+07:00');
  const clock = () => new Date(nowMs);
  const app = await createWebchatDemoApp({
    dataDir: ':memory:',
    debounceMs: 10,
    requireVisitorToken: false,
    geminiKey: '',
    now: clock,
    log: silent,
    mcp: {
      async listTools() {
        return [{ name: 'phan_loai_hs' }, { name: 'ket_qua_phan_loai' }, { name: 'bo_sung_du_kien' }, { name: 'tra_thue' }, { name: 'tra_thu_tuc_nhap_khau' }];
      },
      async callTool(name, args) {
        mcpCalls.push({ name, args });
        if (name === 'phan_loai_hs') return { ok: true, data: { maLuot: LIVE_MOTOR_RESULT.maLuot, trangThai: 'DANG_XU_LY' } };
        if (name === 'ket_qua_phan_loai') return LIVE_MOTOR_RESULT;
        throw new Error(`Không được gọi ${name} khi đang CAN_DU_KIEN`);
      },
    },
  });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const vid = 'vis_motor_015';

  const r1 = await fetch(`${base}/api/webchat/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorId: vid, text: 'phân loại hs code động cơ điện 1 chiều 24 v, 2.2w' }),
  });
  assert.equal(r1.status, 200);

  let msgs = [];
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 40));
    nowMs += 7_000;
    await app.engine.drain();
    const h = await (await fetch(`${base}/api/webchat/messages?visitorId=${vid}`)).json();
    msgs = h.messages || [];
    if (msgs.some((m) => m.speaker === 'bot' && /8501\.10/.test(m.text))) break;
  }

  const replyBot = msgs.find((m) => m.speaker === 'bot' && /8501\.10/.test(m.text));
  assert.ok(replyBot, `phải có tin gợi ý 8501.10, nhận: ${JSON.stringify(msgs)}`);
  assert.ok(replyBot.text.split('\n').length <= 10, `tin WebChat quá dài: ${replyBot.text}`);
  assert.match(replyBot.text, /Động cơ là động cơ bước/i);
  assert.match(replyBot.text, /máy hay thiết bị nào|công dụng thực tế/i);
  assert.doesNotMatch(replyBot.text, /Công suất của hàng là gì|Số pha của hàng là gì|8501\.31\.60/);
  assert.equal(mcpCalls.some((c) => c.name === 'tra_thue' || c.name === 'tra_thu_tuc_nhap_khau'), false);

  nowMs += 70_000;
  await fetch(`${base}/api/webchat/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorId: vid, text: 'chi tiết' }),
  });
  let detailMsg = null;
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 80));
    nowMs += 2_000;
    await app.engine.drain();
    const h = await (await fetch(`${base}/api/webchat/messages?visitorId=${vid}`)).json();
    detailMsg = (h.messages || []).find((m) => m.speaker === 'bot' && /85\/2026\/TT-BTC/.test(m.text));
    if (detailMsg) break;
  }
  assert.ok(detailMsg, 'gõ "chi tiết" phải mở được căn cứ 85/2026/TT-BTC');
  assert.doesNotMatch(detailMsg.text, /8501\.31\.60/);
});
