// Kiểm thử TDD Spec 020: ổn định agent Lễ tân cho câu XNK không dấu/sai chính tả & lọc nhiễu fallback (ZALO-R4-05).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createQuyenAgentLoop } from '../../core/quyen-agent-loop.js';
import { buildSafeFallbackFromTraces } from '../../core/quyen-tool-policy.js';

const jsonRes = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  async json() { return body; },
  async text() { return JSON.stringify(body); },
});

const TYPO_QUERY = '[QA-TEST-OZ] chi quyen oi em mun nhap lo may rua mat co pin lithium tu trung quoc ve thi thue va giay phep sao a, bao gia giup em nhe';

const SAMPLE_TOOLS = [
  { name: 'tim_ma_hs', description: 'Tìm mã HS', inputSchema: { type: 'object', properties: { tuKhoa: { type: 'string' } }, required: ['tuKhoa'] } },
  { name: 'tra_thue', description: 'Tra thuế', inputSchema: { type: 'object', properties: { maHs: { type: 'string' } }, required: ['maHs'] } },
  { name: 'tra_thu_tuc_nhap_khau', description: 'Tra thủ tục', inputSchema: { type: 'object', properties: { maHs: { type: 'string' } }, required: ['maHs'] } },
  { name: 'tra_cay_hs', description: 'Tra cây HS', inputSchema: { type: 'object', properties: { maHs: { type: 'string' } } } },
];

describe('Spec 020 — Ổn định agent cho câu không dấu & fallback sạch (ZALO-R4-05)', () => {
  it('1. buildSafeFallbackFromTraces chặn 49070060/84798950/90101000/85044020/Loại khác, bỏ SHTT OEM lạc đề và không cắt đứt giữa số', () => {
    const longPinNote = '[pin-lithium-8507] Pin lithium tách mã 8507.60. Vận chuyển hàng nguy hiểm Class 9 theo NĐ 34/2024/NĐ-CP (UN3480/UN3481) cần MSDS và báo cáo thử nghiệm UN38.3. ' + 'Chi tiết kỹ thuật an toàn đóng gói tiêu chuẩn quốc tế áp dụng từ 01/07/2026 tại các cửa khẩu đường bộ và hàng không và yêu cầu hồ sơ chứng từ khai báo hải quan đầy đủ từ 01/07/2026 trở đi.'.repeat(2);
    const shttNote = '[shtt-oem-2026] Đặt OEM hoặc nhập khẩu hàng gắn logo thương hiệu nổi tiếng chưa có ủy quyền là xâm phạm quyền theo Luật SHTT.';
    const fb = buildSafeFallbackFromTraces([
      {
        name: 'tim_ma_hs', ok: true, args: { tuKhoa: 'may rua mat co pin' },
        result: {
          results: [
            { hsCode: '49070060', nameVi: '- Giấy chứng nhận cổ phần, cổ phiếu hoặc trái phiếu và các loại chứng từ sở hữu tương tự' },
            { hsCode: '84798969', nameVi: '- - - - Loại khác' },
            { hsCode: '84798950', nameVi: '- - - Máy lắp ráp các bo mạch nhánh của bộ xử lý trung tâm (CPU) vào mặt sau bản mạch' },
            { hsCode: '90101000', nameVi: '- Máy và thiết bị sử dụng cho việc tráng tự động phim hoặc giấy ảnh' },
            { hsCode: '85044020', nameVi: '- - Máy nạp ắc qui, pin có công suất danh định trên 100 kVA' },
          ],
        },
      },
    ], { userText: TYPO_QUERY, knowledgeNotes: [longPinNote, shttNote] });

    for (const bad of ['49070060', '84798969', '84798950', '90101000', '85044020', 'xâm phạm quyền']) {
      assert.equal(fb.includes(bad), false, `Không được chứa "${bad}" trong: ${fb}`);
    }
    assert.doesNotMatch(fb, /từ 0(?:…|$|\.\.\.)/);
    assert.match(fb, /Class 9|UN3480/);
  });

  it('2. Dự phòng HTTP 503 ưu tiên gemini-3.5-flash trước gemini-flash-lite-latest', async () => {
    const calledModels = [];
    const agent = createQuyenAgentLoop({
      apiKey: 'fake',
      fetchImpl: async (url) => {
        const m = decodeURIComponent(url.split('/models/')[1].split(':')[0]);
        calledModels.push(m);
        if (m === 'gemini-3.5-flash-lite') return jsonRes({ error: { message: 'busy' } }, 503);
        return jsonRes({ candidates: [{ content: { role: 'model', parts: [{ text: 'Dạ anh/chị cần kiểm tra thêm thông số công suất sản phẩm giúp em ạ.' }] } }] });
      },
    });
    const r = await agent.run({ tenantId: 'oz-test', text: 'Hỏi nhập hàng chung', tools: SAMPLE_TOOLS, mcp: { async callTool() { return {}; } } });
    assert.equal(r.ok, true);
    assert.deepEqual(calledModels, ['gemini-3.5-flash-lite', 'gemini-3.5-flash']);
  });

  it('3. Cảnh báo tim_ma_hs nhiều từ không dấu, gỡ tim_ma_hs sau 2 lần gọi & vòng cuối tổng hợp không tools', async () => {
    const payloads = [];
    let turn = 0;
    const agent = createQuyenAgentLoop({
      apiKey: 'fake',
      maxRounds: 4,
      fetchImpl: async (_url, opts) => {
        const body = JSON.parse(opts.body);
        payloads.push(body);
        turn++;
        if (turn === 1) return jsonRes({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'tim_ma_hs', args: { tuKhoa: 'may rua mat co pin' } } }] } }] });
        if (turn === 2) return jsonRes({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'tim_ma_hs', args: { tuKhoa: 'máy rửa mặt' } } }] } }] });
        if (turn === 3) {
          const declNames = (body.tools?.[0]?.functionDeclarations || []).map((d) => d.name);
          assert.equal(declNames.includes('tim_ma_hs'), false, 'Sau 2 lần tim_ma_hs phải ẩn khỏi declarations');
          assert.ok(declNames.includes('tra_thue'), 'Vẫn phải giữ tra_thue để xác thực');
          return jsonRes({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'tra_thue', args: { maHs: '85437090', xuatXu: 'CN' } } }] } }] });
        }
        assert.equal('tools' in body, false, 'Vòng cuối đã có traces phải tổng hợp không kèm tools');
        return jsonRes({ candidates: [{ content: { role: 'model', parts: [{ text: 'Dạ mã gợi ý tham khảo 8543.70.90 có thuế NK ưu đãi 0% và VAT 8% ạ.' }] } }] });
      },
    });
    const res = await agent.run({ tenantId: 'oz-test',
      text: TYPO_QUERY,
      tools: SAMPLE_TOOLS,
      mcp: {
        async callTool(name) {
          if (name === 'tim_ma_hs') return { ok: true, results: [{ hsCode: '49070060', nameVi: 'Giấy chứng nhận cổ phần' }] };
          return { ok: true, data: { hsCode: '85437090', taxNkPreferential: 0, taxVat: '8%' } };
        },
      },
    });
    assert.equal(res.ok, true);
    assert.match(res.replyText, /8543\.70\.90/);
    assert.match(JSON.stringify(payloads[1].contents), /_canhBaoHeThong|không dấu/);
    assert.match(JSON.stringify(payloads[2].contents), /_luuYHeThong|tra_thue/);
  });

  it('4. Hỗ trợ tới 2 vòng tự sửa khi verifyGroundedReply chặn hs: và gợi ý cụ thể gọi tra_thue', async () => {
    let step = 0;
    const reqs = [];
    const agent = createQuyenAgentLoop({
      apiKey: 'fake',
      maxRounds: 5,
      fetchImpl: async (_u, opts) => {
        const b = JSON.parse(opts.body);
        reqs.push(b);
        step++;
        if (step === 1) return jsonRes({ candidates: [{ content: { role: 'model', parts: [{ text: 'Dạ gợi ý mã 8543.70.90 ạ.' }] } }] });
        if (step === 2) return jsonRes({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'tra_thue', args: { maHs: '85437090' } } }] } }] });
        if (step === 3) return jsonRes({ candidates: [{ content: { role: 'model', parts: [{ text: 'Dạ mã 8543.70.90 thuế 99% ạ.' }] } }] });
        return jsonRes({ candidates: [{ content: { role: 'model', parts: [{ text: 'Dạ mã gợi ý tham khảo 8543.70.90 có thuế NK 0% và VAT 8% ạ.' }] } }] });
      },
    });
    const res = await agent.run({ tenantId: 'oz-test',
      text: TYPO_QUERY,
      tools: SAMPLE_TOOLS,
      mcp: { async callTool() { return { ok: true, hsCode: '85437090', taxNkPreferential: 0, taxVat: '8%' }; } },
    });
    assert.equal(res.ok, true);
    assert.match(res.replyText, /8543\.70\.90/);
    assert.match(JSON.stringify(reqs[1].contents), /tra_thue|8543\.70\.90/);
  });
});
