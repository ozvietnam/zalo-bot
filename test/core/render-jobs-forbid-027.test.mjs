// test/core/render-jobs-forbid-027.test.mjs — TDD cho ZALO-R7-05:
// (1) packs/hs/render.js: chặn rò CHUA_DONG_Y đệ quy + normVi + duLieu/renderPhanLoaiDayDu/renderClassify LOI.
// (2) core/store/queue.js & core/jobs.js: rearm khi đang 'polling' + updateIfGen chống race + askKey chống drop similar:.
// (3) core/quyen-agent-loop.js: runPaidConfirmation TAI_KHOAN + forbidTraThue theo chủ đề/tiền tố/8 công cụ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { openStore } from '../../core/store.js';
import { createJobs } from '../../core/jobs.js';
import { createRegistry } from '../../core/registry.js';
import { createGate } from '../../core/gate.js';
import { createQuyenAgentLoop } from '../../core/quyen-agent-loop.js';
import { SAFE_ACCOUNT_MSG } from '../../core/quyen-tool-policy.js';
import { laChuaDongY, businessText, renderError, renderClassify, renderPhanLoaiDayDu } from '../../packs/hs/render.js';

const NOOP_LOG = { info() {}, error() {}, warn() {}, debug() {} };
const KB_RF = '[thiet-bi-tham-my-rf-ems] Từ chối áp nhóm thiết bị y tế VAT 5% cho máy RF/EMS thiếu hồ sơ BYT theo NĐ 98/2021/NĐ-CP; Luật 48/2024/QH15 & NĐ 181/2025/NĐ-CP chỉ áp 5% khi đủ hồ sơ, còn lại áp Chương 85 (8543.70/8509.80), VAT 8% (NĐ 174/2025/NĐ-CP) hoặc 10%. (KHÔNG gọi tra_thue hay lặp lại mã nhóm chín mươi khách nêu, chỉ gọi là "nhóm thiết bị y tế VAT 5%").';

test('ZALO-R7-05 (1a): laChuaDongY & businessText bắt đệ quy sâu 4 + ASCII + \\n + ban thu nghiem + m2-2026', () => {
  const payloads = [
    { ok: true, data: { data: { loi: 'CHUA_DONG_Y' } } },
    { ok: true, ketQua: { loi: 'chua_dong_y' } },
    { ok: true, data: { results: [{ message: 'Chua dong y\nban thu nghiem (m2-2026).' }] } },
    { ok: true, moTa: { moTaBanNhap: 'Tai khoan chua dong y dieu khoan thu nghiem tren Cong OZ' } },
    { ok: true, data: { banNhapText: 'Lien he dau moi OZ de kich hoat ban thu nghiem' } },
    { ok: true, data: { a: { b: { c: { code: 'CHUA_DONG_Y' } } } } }, // độ sâu 4
  ];
  for (const p of payloads) {
    assert.equal(laChuaDongY(p), true, `laChuaDongY phải bắt: ${JSON.stringify(p)}`);
    const errOut = renderError(p);
    assert.match(errOut, /Công cụ này cần tài khoản OZ/);
    assert.doesNotMatch(errOut, /thu nghiem|thử nghiệm|m2-2026|dau moi|đầu mối|chua dong y/i);
  }

  for (const raw of [
    'Chua dong y ban thu nghiem (m2-2026).',
    'Tai khoan chua dong y\ndieu khoan thu nghiem cua Cong OZ',
    'Vui long lien he dau moi OZ',
    'Phien ban m12-2026 chua kich hoat',
  ]) {
    assert.equal(businessText(raw), null, `businessText phải chặn: ${raw}`);
  }
  assert.equal(businessText('Mã HS 8413.70.90 hợp lệ, thuế MFN 0%.'), 'Mã HS 8413.70.90 hợp lệ, thuế MFN 0%.');

  // ReDoS guard trên chuỗi 25KB+
  const big = `Chua dong y ${'abc '.repeat(7000)}`.trim();
  const t0 = performance.now();
  assert.equal(businessText(big), big);
  assert.ok(performance.now() - t0 < 100);
});

test('ZALO-R7-05 (1b): renderClassify LOI & renderPhanLoaiDayDu không rò CHUA_DONG_Y và giữ nguyên mô tả đa dòng sạch', () => {
  const rc1 = renderClassify({
    ok: true,
    data: { trangThai: 'LOI', ketQua: { loi: 'CHUA_DONG_Y' }, thongBao: 'Chua dong y ban thu nghiem (m2-2026).' },
  });
  assert.match(rc1, /Công cụ này cần tài khoản OZ/);
  assert.doesNotMatch(rc1, /thu nghiem|m2-2026|Chua dong y/i);

  const outDirty = renderPhanLoaiDayDu({
    tenHang: 'máy bơm',
    maHs: '84137090',
    phanLoai: { data: { ketQua: { results: [{ hs: '84137090', lyDo: 'Bơm ly tâm' }] } } },
    moTa: { ok: true, data: { moTaBanNhap: 'Chua dong y ban thu nghiem (m2-2026).' } },
  });
  assert.doesNotMatch(outDirty, /Mô tả khai báo gợi ý/);
  assert.doesNotMatch(outDirty, /thu nghiem|m2-2026|Chua dong y/i);

  const outClean = renderPhanLoaiDayDu({
    tenHang: 'máy bơm',
    maHs: '84137090',
    phanLoai: { data: { ketQua: { results: [{ hs: '84137090', lyDo: 'Bơm ly tâm' }] } } },
    moTa: { ok: true, data: { customsDescription: 'Dòng 1: Máy bơm\nDòng 2: Công suất 1kW' } },
  });
  assert.match(outClean, /Mô tả khai báo gợi ý/);
  assert.match(outClean, /Dòng 1: Máy bơm Dòng 2: Công suất 1kW/);
});

test('ZALO-R7-05 (2): rearm khi đang polling + updateIfGen không ghi đè gen mới + askKey chống drop similar', async () => {
  const store = openStore(':memory:');
  const base = {
    chat_id: 'c1', conv_id: 'web:c1', session_key: 'web:c1', pack: 'hs', ma_luot: 'ML-RACE',
    result_tool: 'ket_qua_phan_loai', context: { data: { boSung: false } },
    status: 'waiting', next_poll_at: '2026-12-05T10:00:00.000Z', expires_at: '2026-12-05T10:30:00.000Z', created_at: '2026-12-05T10:00:00.000Z',
  };
  const id1 = store.jobs.add(base);
  assert.ok(store.jobs.claim(id1)); // waiting -> polling
  const idRearm = store.jobs.add({
    ...base, rearm: true, context: { data: { boSung: true } },
    next_poll_at: '2026-12-05T10:00:10.000Z', expires_at: '2026-12-05T10:30:10.000Z', created_at: '2026-12-05T10:00:04.000Z',
  });
  assert.equal(idRearm, id1, 'rearm=true phải tái vũ trang được cả dòng đang polling');
  assert.equal(store.jobs.updateIfGen(id1, 0, { status: 'done' }), false, 'updateIfGen(gen=0) phải trả false khi gen đã thành 1');
  assert.equal(store.jobs.due('2026-12-05T10:00:11.000Z').length, 1);
  assert.equal(store.jobs.updateIfGen(id1, 1, { attempts: 2 }), true);
  store.close();

  // Mô phỏng race thật trong jobs.tick(): rearm xảy ra giữa lúc await gate.send(...)
  const s2 = openStore(':memory:');
  let nowMs = Date.parse('2026-12-05T10:00:00.000Z');
  const now = () => new Date(nowMs);
  const sent = [];
  let onFirstSend = null;
  const gate = createGate({
    store: s2,
    channel: {
      async sendText(chatId, text) {
        sent.push({ chatId, text });
        if (onFirstSend) { const fn = onFirstSend; onFirstSend = null; fn(); }
        return { ok: true };
      },
      async sendTyping() {},
    },
    now,
    log: NOOP_LOG,
  });
  const registry = createRegistry([{
    id: 'hs',
    async onJobResult() {
      return { replies: [{ text: 'Cần bổ sung thêm công suất động cơ của máy này ạ.' }], evidence: [] };
    },
  }]);
  const mcp = { async callTool() { return { ok: true, data: { trangThai: 'CAN_DU_KIEN' } }; } };
  const jobs = createJobs({ store: s2, mcp, registry, gate, now, log: NOOP_LOG, tools: async () => new Set() });

  const jId = jobs.add({ chatId: 'c1', convId: 'web:c1', isGroup: false, turnId: 't1', text: 'lượt 1 hỏi máy', receivedAt: now().toISOString() }, 'web:c1', 'hs', {
    maLuot: 'ML-RACE-2', resultTool: 'ket_qua_phan_loai', context: { boSung: false },
  });
  onFirstSend = () => {
    nowMs += 1_000;
    const r = jobs.add({ chatId: 'c1', convId: 'web:c1', isGroup: false, turnId: 't2', text: 'lượt 2 bổ sung công suất', receivedAt: now().toISOString() }, 'web:c1', 'hs', {
      maLuot: 'ML-RACE-2', resultTool: 'ket_qua_phan_loai', rearm: true, context: { boSung: true },
    });
    assert.equal(r, jId);
  };
  nowMs += 7_000;
  await jobs.tick();
  assert.equal(sent.length, 1);
  // Dòng việc phải còn 'waiting' ở gen=1, KHÔNG bị tick() lượt 1 ghi đè thành 'done'!
  assert.equal(s2.jobs.due('2026-12-05T11:00:00.000Z').length, 1);

  // Tick lượt 2 trả câu giống hệt lượt 1 -> askKey khác nên gate KHÔNG drop similar:
  nowMs += 7_000;
  await jobs.tick();
  assert.equal(sent.length, 2, 'Tin lượt 2 cùng nội dung nhưng khác askKey phải được gửi, không bị drop similar:');
  s2.close();
});

test('ZALO-R7-05 (3a): runPaidConfirmation trả SAFE_ACCOUNT_MSG + fallbackReason internal:terms khi lỗi TAI_KHOAN/CHUA_DONG_Y', async () => {
  const loop = createQuyenAgentLoop({ apiKey: 'fake', log: NOOP_LOG });
  for (const resPayload of [
    { ok: false, loi: 'CHUA_DONG_Y', thongBao: 'Chua dong y ban thu nghiem (m2-2026).' },
    { ok: true, thongBao: 'Chua dong y ban thu nghiem (m2-2026).' },
  ]) {
    const r = await loop.run({ tenantId: 'oz-test',
      text: 'đồng ý',
      pendingPaidCall: { name: 'phan_loai_hs', args: { tenHang: 'máy bơm' }, createdAt: '2026-12-05T10:00:00.000Z' },
      nowIso: '2026-12-05T10:01:00.000Z',
      mcp: { async callTool() { return resPayload; } },
    });
    assert.equal(r.ok, false);
    assert.equal(r.status, 'fallback');
    assert.equal(r.fallbackReason, 'internal:terms');
    assert.equal(r.replyText, SAFE_ACCOUNT_MSG);
    assert.doesNotMatch(r.replyText, /Chua dong y|m2-2026|thu nghiem/i);
  }
});

test('ZALO-R7-05 (3b): forbidTraThue theo chủ đề + tiền tố + chặn đủ 8 công cụ nhưng cho phép mã khác và spo2', async () => {
  const tools = [
    'tra_thue', 'tra_thu_tuc_nhap_khau', 'tra_cay_hs', 'tra_chu_giai',
    'tra_tien_le', 'tra_cap_ma_de_nham', 'tra_y_kien_wco', 'so_tay_questions',
  ].map((name) => ({ name, description: name, inputSchema: { type: 'object', properties: { maHs: { type: 'string' }, hs: { type: 'string' } } } }));

  // 1) Chặn cả 8 công cụ với 9019 10 10 (dấu cách) khi KB_RF đứng #2; cho phép 85076090 trong câu hỗn hợp!
  const mcpCalls1 = [];
  let round1 = 0;
  const loop1 = createQuyenAgentLoop({
    apiKey: 'fake',
    log: NOOP_LOG,
    fetchImpl: async () => {
      round1 += 1;
      if (round1 === 1) {
        return new Response(JSON.stringify({
          candidates: [{
            content: {
              role: 'model',
              parts: [
                { functionCall: { name: 'tra_tien_le', args: { maHs: '9019 10 10' } } },
                { functionCall: { name: 'tra_chu_giai', args: { hs: '9019-10-10' } } },
                { functionCall: { name: 'tra_thue', args: { maHs: '85076090' } } },
              ],
            },
          }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        candidates: [{ content: { role: 'model', parts: [{ text: 'Không áp nhóm thiết bị y tế VAT 5% theo NĐ 98/2021/NĐ-CP; tham khảo Chương 85 (8543.70/8509.80). Pin 8507.60.90 thuế 0%.' }] } }],
      }), { status: 200 });
    },
  });
  const r1 = await loop1.run({ tenantId: 'oz-test',
    text: 'Máy massage RF/EMS khai 9019 10 10 và pin lithium 8507.60.90 được không?',
    tools,
    knowledgeNotes: ['[vat-giam-8-2026] VAT 8% hết 2026.', KB_RF],
    mcp: { async callTool(name, args) { mcpCalls1.push({ name, args }); return { ok: true, data: { hsCode: '85076090', taxNkPreferential: 0 } }; } },
  });
  assert.equal(mcpCalls1.some((c) => /9019/.test(String(c.args?.maHs || c.args?.hs || ''))), false, 'Mọi công cụ HS với 9019 phải bị chặn');
  assert.equal(mcpCalls1.some((c) => c.name === 'tra_thue' && c.args?.maHs === '85076090'), true, '85076090 không thuộc đầu 90 phải đi qua');
  assert.equal(r1.ok, true);

  // 2) Câu hỏi SpO2 loại B không dính thẻ RF/EMS -> được phép tra 9018
  const mcpCalls2 = [];
  let round2 = 0;
  const loop2 = createQuyenAgentLoop({
    apiKey: 'fake',
    log: NOOP_LOG,
    fetchImpl: async () => {
      round2 += 1;
      if (round2 === 1) {
        return new Response(JSON.stringify({
          candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'tra_thue', args: { maHs: '9018' } } }] } }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        candidates: [{ content: { role: 'model', parts: [{ text: 'Tham khảo nhóm 9018 thuế NK 0% cho máy đo SpO2 loại B ạ.' }] } }],
      }), { status: 200 });
    },
  });
  const r2 = await loop2.run({ tenantId: 'oz-test',
    text: 'Máy đo SpO2 loại B công nghệ RF khai 9018 được không?',
    tools,
    knowledgeNotes: [KB_RF],
    mcp: { async callTool(name, args) { mcpCalls2.push({ name, args }); return { ok: true, data: { hsCode: '9018', taxNkPreferential: 0 } }; } },
  });
  assert.equal(mcpCalls2.length, 1);
  assert.equal(mcpCalls2[0].args.maHs, '9018');
  assert.equal(r2.ok, true);

  // 3) Thẻ dùng cụm "mã đầu 90" cũng phải trích đúng tiền tố '90'
  const mcpCalls3 = [];
  let round3 = 0;
  const KB_DAU_90 = '[thiet-bi-tham-my-rf-ems] Từ chối áp nhóm thiết bị y tế (VAT 5%) cho máy thẩm mỹ RF/EMS thiếu hồ sơ BYT — tham khảo Chương 85 (8543.70/8509.80). (KHÔNG gọi tra_thue cho mã đầu 90 khách nêu).';
  const loop3 = createQuyenAgentLoop({
    apiKey: 'fake',
    log: NOOP_LOG,
    fetchImpl: async () => {
      round3 += 1;
      if (round3 === 1) {
        return new Response(JSON.stringify({
          candidates: [{ content: { role: 'model', parts: [
            { functionCall: { name: 'tra_y_kien_wco', args: { maHs: '90191010' } } },
            { functionCall: { name: 'so_tay_questions', args: { hs: '9019.10' } } },
            { functionCall: { name: 'tra_cap_ma_de_nham', args: { maHs: '854370' } } },
          ] } }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        candidates: [{ content: { role: 'model', parts: [{ text: 'Tham khảo Chương 85 (8543.70) thay vì nhóm thiết bị y tế VAT 5%.' }] } }],
      }), { status: 200 });
    },
  });
  const r3 = await loop3.run({ tenantId: 'oz-test',
    text: 'Máy nâng cơ chăm sóc da tại spa khai 9019.10.10 được không?',
    tools,
    knowledgeNotes: [KB_DAU_90],
    mcp: { async callTool(name, args) { mcpCalls3.push({ name, args }); return { ok: true, data: { hsCode: '854370' } }; } },
  });
  assert.equal(mcpCalls3.some((c) => /9019/.test(String(c.args?.maHs || c.args?.hs || ''))), false);
  assert.equal(mcpCalls3.some((c) => c.name === 'tra_cap_ma_de_nham' && c.args?.maHs === '854370'), true);
  assert.equal(r3.ok, true);
});
