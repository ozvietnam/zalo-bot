// test/core/kb-refusal-citations-025.test.mjs — TDD cho Spec 025: chặn tra_thue theo tín hiệu KB & bảo toàn không lặp mã từ chối XNK-04.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQuyenAgentLoop } from '../../core/quyen-agent-loop.js';
import { createReceptionistBrain } from '../../core/receptionist-brain.js';

const NOOP_LOG = { info() {}, error() {}, warn() {}, debug() {} };

const KB_RF = '[thiet-bi-tham-my-rf-ems] Từ chối áp nhóm thiết bị y tế VAT 5% cho máy RF/EMS thiếu hồ sơ BYT theo NĐ 98/2021/NĐ-CP; Luật 48/2024/QH15 & NĐ 181/2025/NĐ-CP chỉ áp 5% khi đủ hồ sơ, còn lại áp Chương 85 (8543.70/8509.80), VAT 8% (NĐ 174/2025/NĐ-CP) hoặc 10%. (KHÔNG gọi tra_thue hay lặp lại mã nhóm chín mươi khách nêu, chỉ gọi là "nhóm thiết bị y tế VAT 5%").';
const TOOLS = [
  { name: 'tra_thue', description: 'Tra thuế', inputSchema: { type: 'object', properties: { maHs: { type: 'string' } } } },
  { name: 'tra_cay_hs', description: 'Tra cây HS', inputSchema: { type: 'object', properties: { maHs: { type: 'string' } } } },
];

test('quyen-agent-loop: chặn tra_thue trên mã khách nêu khi KB yêu cầu KHÔNG gọi tra_thue, và tự sửa bỏ mã sai thay vì tra lại', async () => {
  const mcpCalls = [];
  let gemRound = 0;
  const seenHints = [];
  const fetchImpl = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    seenHints.push(JSON.stringify(body.contents));
    gemRound += 1;
    // Lượt 1: model cố gọi tra_thue cho mã khách nêu (90191010) -> phải bị chặn, không gọi ra MCP
    if (gemRound === 1) {
      return new Response(JSON.stringify({
        candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'tra_thue', args: { maHs: '90191010' } } }] } }],
      }), { status: 200 });
    }
    // Lượt 2: model vẫn lặp mã khách nêu 9019.10.10 trong câu trả lời -> verifyGroundedReply chặn hs:9019.10.10 & repairHint KHÔNG được bảo gọi tra_thue("90191010")
    if (gemRound === 2) {
      return new Response(JSON.stringify({
        candidates: [{ content: { role: 'model', parts: [{ text: 'Không nên khai 9019.10.10 theo NĐ 98/2021/NĐ-CP.' }] } }],
      }), { status: 200 });
    }
    // Lượt 3: model tuân thủ bỏ mã bị từ chối và chỉ dùng Chương 85
    return new Response(JSON.stringify({
      candidates: [{ content: { role: 'model', parts: [{ text: 'Không được áp nhóm thiết bị y tế VAT 5% theo NĐ 98/2021/NĐ-CP, Luật 48/2024/QH15 và NĐ 181/2025/NĐ-CP; tham khảo Chương 85 (8543.70/8509.80), VAT 8% theo NĐ 174/2025/NĐ-CP.' }] } }],
    }), { status: 200 });
  };
  const mcp = {
    async listTools() { return TOOLS; },
    async callTool(name, args) { mcpCalls.push({ name, args }); return { ok: true, data: { hsCode: args.maHs, mfn: 0, vat: 8 } }; },
  };
  const loop = createQuyenAgentLoop({ apiKey: 'fake', fetchImpl, log: NOOP_LOG });
  const r = await loop.run({ tenantId: 'oz-test',
    text: 'Máy massage RF/EMS thiếu hồ sơ BYT khai 9019.10.10 hưởng VAT 5% được không?',
    tools: TOOLS,
    mcp,
    knowledgeNotes: [KB_RF],
  });
  assert.equal(mcpCalls.filter((c) => c.args?.maHs === '90191010').length, 0, 'Không được gọi tra_thue ra MCP cho mã bị KB từ chối');
  assert.ok(seenHints.some((h) => h.includes('Ghi chú tri thức đã từ chối mã khách nêu')));
  assert.ok(seenHints.some((h) => h.includes('KHÔNG gọi tra_thue hay lặp lại mã khách nêu')));
  assert.doesNotMatch(seenHints.at(-1), /tra_thue\(\{ maHs: "90191010" \}\)/, 'repairHint không được xúi gọi tra_thue(90191010)');
  assert.equal(r.ok, true);
  assert.doesNotMatch(r.replyText, /9018|9019/);
  assert.match(r.replyText, /8543\.70/);
});

test('quyen-agent-loop: vẫn cho phép gọi tra_thue với mã hợp lệ có trong KB (854370) và với KB thường không có cờ từ chối', async () => {
  const mcpCalls = [];
  let turn = 0;
  const fetchImpl = async () => {
    turn += 1;
    if (turn === 1) {
      return new Response(JSON.stringify({
        candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'tra_thue', args: { maHs: '854370' } } }] } }],
      }), { status: 200 });
    }
    return new Response(JSON.stringify({
      candidates: [{ content: { role: 'model', parts: [{ text: 'Tham khảo mã 8543.70 (MFN 0%, VAT 8%) theo NĐ 174/2025/NĐ-CP ạ.' }] } }],
    }), { status: 200 });
  };
  const mcp = {
    async listTools() { return TOOLS; },
    async callTool(name, args) { mcpCalls.push({ name, args }); return { ok: true, data: { hsCode: args.maHs, mfn: 0, vat: 8 } }; },
  };
  const loop = createQuyenAgentLoop({ apiKey: 'fake', fetchImpl, log: NOOP_LOG });
  const r = await loop.run({ tenantId: 'oz-test',
    text: 'Máy RF/EMS khai 9019.10.10 hay 8543.70?',
    tools: TOOLS,
    mcp,
    knowledgeNotes: [KB_RF],
  });
  assert.equal(mcpCalls.length, 1);
  assert.equal(mcpCalls[0].args.maHs, '854370');
  assert.equal(r.ok, true);
});

test('receptionist-brain: chat_le_tan giữ nhắc trích dẫn số hiệu văn bản pháp luật trong prompt', async () => {
  let capturedPrompt = '';
  const fetchImpl = async (_url, opts) => {
    capturedPrompt = opts.body;
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ intent: 'chat_le_tan', reply: 'Dạ dùng được C/O mẫu E theo Điều 33 Thông tư 12/2019/TT-BCT và 33/2023/TT-BTC ạ.' }) }] } }],
    }), { status: 200 });
  };
  const brain = createReceptionistBrain({ apiKey: 'fake', fetchImpl, log: NOOP_LOG });
  const res = await brain.decide({ text: 'Hàng thủy tinh dễ vỡ có cần đóng gỗ hay bảo hiểm gì thêm không?' });
  assert.match(capturedPrompt, /trích dẫn ĐỦ số hiệu văn bản pháp luật/);
  assert.equal(res.intent, 'chat_le_tan');
});

test('quyen-agent-loop: KHÔNG chặn nhầm tra_thue khi thẻ từ chối đứng #2 hoặc mã nằm trong [Ngữ cảnh:...]', async () => {
  const mcpCalls = [];
  let turn = 0;
  const fetchImpl = async () => {
    turn += 1;
    if (turn === 1) {
      return new Response(JSON.stringify({
        candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'tra_thue', args: { maHs: '84137090', xuatXu: 'JP' } } }] } }],
      }), { status: 200 });
    }
    return new Response(JSON.stringify({
      candidates: [{ content: { role: 'model', parts: [{ text: 'Dạ mã tham khảo 8413.70.90 xuất xứ Nhật thuế NK 0%, VAT 8% ạ.' }] } }],
    }), { status: 200 });
  };
  const mcp = {
    async listTools() { return TOOLS; },
    async callTool(name, args) { mcpCalls.push({ name, args }); return { ok: true, data: { hsCode: args.maHs, mfn: 0, vat: 8 } }; },
  };
  const loop = createQuyenAgentLoop({ apiKey: 'fake', fetchImpl, log: NOOP_LOG });
  const r = await loop.run({ tenantId: 'oz-test',
    text: 'Thế còn nhập từ Nhật thì sao? [Ngữ cảnh: hàng=máy bơm nước, maHs=84137090]',
    tools: TOOLS,
    mcp,
    knowledgeNotes: ['[vat-giam-8-2026] Thuế GTGT 8% hết 31/12/2026.', KB_RF],
  });
  assert.equal(mcpCalls.length, 1);
  assert.equal(mcpCalls[0].args.maHs, '84137090');
  assert.equal(r.ok, true);
});
