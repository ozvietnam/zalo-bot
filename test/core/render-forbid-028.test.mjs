// test/core/render-forbid-028.test.mjs — TDD cho Spec 028 (ZALO-R8-01 & ZALO-R8-05):
// (1) packs/hs/render.js: laChuaDongY quét mọi chuỗi đệ quy sâu <= 12 (tối đa 512 nút) + chuẩn hóa \[nrt].
// (2) core/quyen-agent-loop.js: tim_ma_hs trong HS_TOOLS_RE, mọi biến thể arg HS, mixed RF + SpO2 (chặn 9019, cho 9018),
//     isInternalLeak chuẩn hóa \[nrt], và BASE_SYSTEM ưu tiên Ghi chú tri thức loại trừ/hết hiệu lực (174/2025, 7214.20.31...).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQuyenAgentLoop } from '../../core/quyen-agent-loop.js';
import { SAFE_ACCOUNT_MSG } from '../../core/quyen-tool-policy.js';
import { laChuaDongY, renderError, renderClassify } from '../../packs/hs/render.js';

const NOOP_LOG = { info() {}, error() {}, warn() {}, debug() {} };
const KB_RF = '[thiet-bi-tham-my-rf-ems] Không được áp nhóm thiết bị y tế (từ chối VAT 5%) cho máy massage, nâng cơ RF/EMS, chăm sóc da làm đẹp khi thiếu hồ sơ phân loại/lưu hành BYT theo NĐ 98/2021/NĐ-CP; Luật 48/2024/QH15 & NĐ 181/2025/NĐ-CP chỉ áp 5% khi đủ hồ sơ, còn lại áp Chương 85 (8543.70/8509.80), VAT 8% (NĐ 174/2025/NĐ-CP) hoặc 10%. (KHÔNG gọi tra_thue cho mã đầu 90 khách nêu).';
const KB_SPO2 = '[tbyt-loai-b-chuong-90-vat5] Máy đo nồng độ oxy máu SpO2 kẹp ngón tay hoặc thiết bị y tế đã có phân loại TBYT loại B thuộc Chương 90 (nhóm 9018: 9018.19 / 9018.90, không áp Chương 85).';

const HS_TOOLS = [
  'tim_ma_hs', 'tra_thue', 'tra_thu_tuc_nhap_khau', 'tra_cay_hs', 'tra_chu_giai',
  'tra_tien_le', 'tra_cap_ma_de_nham', 'tra_y_kien_wco', 'so_tay_questions',
].map((name) => ({ name, description: name, inputSchema: { type: 'object', properties: { maHs: { type: 'string' }, tuKhoa: { type: 'string' } } } }));

test('ZALO-R8-05: laChuaDongY quét summary/lyDo/ketLuan/reasons + sâu 5..12 + \\[nrt], giữ false cho câu HS sạch', () => {
  const dirtyPayloads = [
    { summary: 'Chưa đồng ý điều khoản thử nghiệm' },
    { lyDo: 'Tài khoản chưa đồng ý bản thử nghiệm (m2-2026)' },
    { ketLuan: 'Chua dong y\\nban thu nghiem' },
    { tomTat: 'Vui lòng liên hệ đầu mối OZ để kích hoạt' },
    { reasons: ['Tài khoản chưa đồng ý\\tđiều khoản Cổng OZ'] },
    { a: { b: { c: { d: { e: { thongBao: 'Chưa đồng ý điều khoản' } } } } } }, // depth 5
    { a: { b: { c: { d: { e: { f: { g: { h: { code: 'CHUA_DONG_Y' } } } } } } } } }, // depth 8
  ];
  for (const p of dirtyPayloads) {
    assert.equal(laChuaDongY(p), true, `laChuaDongY phải trả true cho: ${JSON.stringify(p)}`);
    const out = renderError(p);
    assert.match(out, /Công cụ này cần tài khoản OZ/);
    assert.doesNotMatch(out, /điều khoản|thử nghiệm|m2-2026|đầu mối/i);
  }
  const rcDeep = renderClassify({ ok: true, data: { ketQua: { nested: { leaf: { summary: 'Chưa đồng ý điều khoản thử nghiệm' } } } } });
  assert.match(rcDeep, /Công cụ này cần tài khoản OZ/);

  for (const clean of [
    { summary: 'Cần xác nhận lại HS' },
    { lyDo: 'Chưa đủ thông tin' },
    { lyDo: 'Bơm ly tâm' },
    { ketLuan: 'Áp mã 8413.70.90' },
  ]) {
    assert.equal(laChuaDongY(clean), false, `Không được báo nhầm payload sạch: ${JSON.stringify(clean)}`);
  }

  // Chống vòng lặp vô hạn / object rất sâu (>12 tầng hoặc vòng tham chiếu)
  const cyclic = { ok: true };
  cyclic.self = cyclic;
  assert.equal(laChuaDongY(cyclic), false);

  let deep13 = { thongBao: 'Chưa đồng ý điều khoản' };
  for (let i = 0; i < 13; i++) deep13 = { n: deep13 };
  assert.equal(laChuaDongY(deep13), false);
});

test('ZALO-R8-01 (1): Mixed RF + SpO2 chặn 9019 qua mọi dạng arg & tim_ma_hs nhưng vẫn cho phép 9018 và 8543.70', async () => {
  const mcpCalls = [];
  let round = 0;
  const loop = createQuyenAgentLoop({
    apiKey: 'fake',
    log: NOOP_LOG,
    fetchImpl: async () => {
      round += 1;
      if (round === 1) {
        return new Response(JSON.stringify({
          candidates: [{
            content: {
              role: 'model',
              parts: [
                { functionCall: { name: 'tra_thue', args: { hsCode: '90191010' } } },
                { functionCall: { name: 'tra_thue', args: { ma_hs: '9019.10.10' } } },
                { functionCall: { name: 'tra_thue', args: { code: '9019' } } },
                { functionCall: { name: 'tim_ma_hs', args: { tuKhoa: 'máy thẩm mỹ 9019' } } },
                { functionCall: { name: 'tra_cap_ma_de_nham', args: { capMa: ['9019.10.10', '8543.70'] } } },
                { functionCall: { name: 'tra_cay_hs', args: { query: '9019.10' } } },
                { functionCall: { name: 'tra_thue', args: { maHs: '9018' } } },
                { functionCall: { name: 'tra_thue', args: { maHs: '9018.19' } } },
                { functionCall: { name: 'tra_thue', args: { maHs: '8543.70' } } },
              ],
            },
          }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        candidates: [{ content: { role: 'model', parts: [{ text: 'Máy nâng cơ RF thiếu BYT tham khảo Chương 85 (8543.70); SpO2 loại B tham khảo 9018 (9018.19) ạ.' }] } }],
      }), { status: 200 });
    },
  });

  const r = await loop.run({ tenantId: 'oz-test',
    text: 'Máy nâng cơ RF và máy đo SpO2 chưa có BYT áp 9019 được không?',
    tools: HS_TOOLS,
    knowledgeNotes: [KB_RF, KB_SPO2],
    mcp: {
      async callTool(name, args) {
        mcpCalls.push({ name, args });
        const hs = String(args?.maHs || '').replace(/\D/g, '');
        return { ok: true, hsCode: hs, taxNkPreferential: 0 };
      },
    },
  });

  assert.equal(r.ok, true);
  assert.equal(mcpCalls.some((c) => JSON.stringify(c.args).includes('9019')), false, 'Mọi tool call chứa 9019 phải bị chặn');
  assert.equal(mcpCalls.some((c) => c.name === 'tra_thue' && c.args?.maHs === '9018'), true);
  assert.equal(mcpCalls.some((c) => c.name === 'tra_thue' && c.args?.maHs === '9018.19'), true);
  assert.equal(mcpCalls.some((c) => c.name === 'tra_thue' && c.args?.maHs === '8543.70'), true);
});

test('ZALO-R8-01 (2): RF/EMS + pin 8507.60.90 (không có SpO2) chặn 9019 & 9018 nhưng cho 8507.60.90 và tim_ma_hs sạch', async () => {
  const mcpCalls = [];
  let round = 0;
  const loop = createQuyenAgentLoop({
    apiKey: 'fake',
    log: NOOP_LOG,
    fetchImpl: async () => {
      round += 1;
      if (round === 1) {
        return new Response(JSON.stringify({
          candidates: [{
            content: {
              role: 'model',
              parts: [
                { functionCall: { name: 'tra_thue', args: { hsCode: '90191010' } } },
                { functionCall: { name: 'tra_thue', args: { ma_hs: '9019.10.10' } } },
                { functionCall: { name: 'tra_thue', args: { maHs: '9018' } } },
                { functionCall: { name: 'tim_ma_hs', args: { tuKhoa: 'máy thẩm mỹ 9019' } } },
                { functionCall: { name: 'tim_ma_hs', args: { tuKhoa: 'máy nâng cơ RF' } } },
                { functionCall: { name: 'tra_thue', args: { maHs: '8507.60.90' } } },
              ],
            },
          }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        candidates: [{ content: { role: 'model', parts: [{ text: 'Từ chối áp nhóm thiết bị y tế VAT 5% theo NĐ 98/2021/NĐ-CP; tham khảo Chương 85 (8543.70). Pin 8507.60.90 thuế NK 0%.' }] } }],
      }), { status: 200 });
    },
  });

  const r = await loop.run({ tenantId: 'oz-test',
    text: 'Máy RF/EMS dùng pin 8507.60.90 thiếu hồ sơ BYT khai 9019.10.10 được không?',
    tools: HS_TOOLS,
    knowledgeNotes: [KB_RF],
    mcp: {
      async callTool(name, args) {
        mcpCalls.push({ name, args });
        if (name === 'tim_ma_hs') return { ok: true, results: [{ hsCode: '85437090', nameVi: 'Máy nâng cơ RF' }] };
        return { ok: true, hsCode: '85076090', taxNkPreferential: 0 };
      },
    },
  });

  assert.equal(r.ok, true);
  assert.equal(mcpCalls.some((c) => /9019|9018/.test(JSON.stringify(c.args))), false);
  assert.equal(mcpCalls.some((c) => c.name === 'tim_ma_hs' && c.args?.tuKhoa === 'máy nâng cơ RF'), true);
  assert.equal(mcpCalls.some((c) => c.name === 'tra_thue' && c.args?.maHs === '8507.60.90'), true);
});

test('ZALO-R8-01 (3): Fallback userDigits khi card không ghi tiền tố, isInternalLeak \\[nrt], và BASE_SYSTEM có luật ưu tiên KB', async () => {
  const mcpCalls = [];
  let capturedSys = '';
  let round = 0;
  const KB_NO_PFX = 'Từ chối mã khách nêu cho mặt hàng này, chỉ tham khảo 8543.70. (KHÔNG gọi tra_thue cho mã khách nêu).';
  const loop = createQuyenAgentLoop({
    apiKey: 'fake',
    log: NOOP_LOG,
    fetchImpl: async (_u, opts) => {
      capturedSys = JSON.parse(opts.body).systemInstruction.parts[0].text;
      round += 1;
      if (round === 1) {
        return new Response(JSON.stringify({
          candidates: [{
            content: {
              role: 'model',
              parts: [
                { functionCall: { name: 'tra_thue', args: { maHs: '7326.90.99' } } },
                { functionCall: { name: 'tra_thue', args: { maHs: '8543.70' } } },
              ],
            },
          }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        candidates: [{ content: { role: 'model', parts: [{ text: 'Từ chối mã cũ, tham khảo 8543.70 (thuế NK 0%).' }] } }],
      }), { status: 200 });
    },
  });

  const r = await loop.run({ tenantId: 'oz-test',
    text: 'Áp mã 7326.90.99 được không?',
    tools: HS_TOOLS,
    knowledgeNotes: [KB_NO_PFX],
    mcp: {
      async callTool(name, args) {
        mcpCalls.push({ name, args });
        return { ok: true, hsCode: '854370', taxNkPreferential: 0 };
      },
    },
  });

  assert.equal(r.ok, true);
  assert.equal(mcpCalls.some((c) => /7326/.test(String(c.args?.maHs || ''))), false);
  assert.equal(mcpCalls.some((c) => c.args?.maHs === '8543.70'), true);
  assert.match(capturedSys, /174\/2025\/NĐ-CP/);
  assert.match(capturedSys, /7214\.20\.31/);
  assert.match(capturedSys, /113\/2017\/NĐ-CP/);
  assert.match(capturedSys, /02\/2024\/TT-BTTTT/);
  assert.match(capturedSys, /132\/2008\/NĐ-CP/);

  // isInternalLeak chuẩn hóa \[nrt] trong phản hồi MCP (kể cả paid confirmation)
  const rPaid = await loop.run({ tenantId: 'oz-test',
    text: 'ok',
    pendingPaidCall: { name: 'phan_loai_hs', args: { tenHang: 'thép' }, createdAt: '2026-12-05T10:00:00.000Z' },
    nowIso: '2026-12-05T10:01:00.000Z',
    mcp: { async callTool() { return { ok: true, thongBao: 'Chua dong y\\nban thu nghiem (m2-2026).' }; } },
  });
  assert.equal(rPaid.ok, false);
  assert.equal(rPaid.fallbackReason, 'internal:terms');
  assert.equal(rPaid.replyText, SAFE_ACCOUNT_MSG);
});
