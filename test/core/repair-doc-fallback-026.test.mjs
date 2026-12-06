// test/core/repair-doc-fallback-026.test.mjs — TDD cho Spec 026: tự sửa doc: chỉ rõ văn bản cần bỏ và fallback đủ câu sạch chỉ dẫn nội bộ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQuyenAgentLoop } from '../../core/quyen-agent-loop.js';
import { buildSafeFallbackFromTraces } from '../../core/quyen-tool-policy.js';

const NOOP_LOG = { info() {}, error() {}, warn() {}, debug() {} };
const KB_RF = '[thiet-bi-tham-my-rf-ems] Từ chối áp nhóm thiết bị y tế (VAT 5%) cho máy thẩm mỹ RF/EMS thiếu hồ sơ BYT — tham khảo Chương 85 (8543.70/8509.80): Từ chối áp nhóm thiết bị y tế VAT 5% cho máy RF/EMS thiếu hồ sơ BYT theo NĐ 98/2021/NĐ-CP; Luật 48/2024/QH15 & NĐ 181/2025/NĐ-CP chỉ áp 5% khi đủ hồ sơ, còn lại áp Chương 85 (8543.70/8509.80), VAT 8% (NĐ 174/2025/NĐ-CP) hoặc 10%. (KHÔNG gọi tra_thue hay lặp lại mã nhóm chín mươi khách nêu, chỉ gọi là "nhóm thiết bị y tế VAT 5%").';

test('quyen-agent-loop: khi verifyGroundedReply chặn doc:, repairHint nêu đúng văn bản cần BỎ HẲN và không rò model turn bị chặn', async () => {
  const seenBodies = [];
  let turn = 0;
  const fetchImpl = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    seenBodies.push(body.contents);
    turn += 1;
    if (turn === 1) {
      return new Response(JSON.stringify({
        candidates: [{ content: { role: 'model', parts: [{ text: 'Không được áp VAT 5% theo Thông tư 14/2018/TT-BYT và NĐ 98/2021/NĐ-CP; tham khảo Chương 85 (8543.70/8509.80).' }] } }],
      }), { status: 200 });
    }
    return new Response(JSON.stringify({
      candidates: [{ content: { role: 'model', parts: [{ text: 'Dạ không được áp nhóm thiết bị y tế VAT 5% khi thiếu hồ sơ BYT theo NĐ 98/2021/NĐ-CP, Luật 48/2024/QH15 và NĐ 181/2025/NĐ-CP; anh/chị tham khảo Chương 85 (8543.70/8509.80), VAT 8% theo NĐ 174/2025/NĐ-CP ạ.' }] } }],
    }), { status: 200 });
  };
  const mcp = { async listTools() { return []; }, async callTool() { return { ok: true }; } };
  const loop = createQuyenAgentLoop({ apiKey: 'fake', fetchImpl, log: NOOP_LOG });
  const r = await loop.run({ tenantId: 'oz-test',
    text: 'Máy massage RF/EMS thiếu hồ sơ BYT khai 9019.10.10 hưởng VAT 5% được không?',
    tools: [],
    mcp,
    knowledgeNotes: [KB_RF],
  });
  assert.equal(r.ok, true);
  assert.equal(turn, 2);
  const retryContents = seenBodies[1];
  assert.equal(retryContents.some((c) => c.role === 'model'), false, 'Không đẩy model turn chưa kiểm vào contents');
  const joined = JSON.stringify(retryContents);
  assert.match(joined, /BỎ HẲN văn bản 14\/2018\/TT-BYT/);
  assert.doesNotMatch(r.replyText, /14\/2018\/TT-BYT|9019|9018/);
});

test('buildSafeFallbackFromTraces: giữ đủ VAT 8% (NĐ 174/2025/NĐ-CP) hoặc 10% và ẩn chỉ dẫn nội bộ KHÔNG gọi tra_thue', () => {
  const fb = buildSafeFallbackFromTraces([], {
    userText: 'Máy massage nâng cơ RF/EMS thiếu hồ sơ BYT khai 9019.10.10 hưởng VAT 5% được không?',
    knowledgeNotes: [KB_RF],
  });
  assert.match(fb, /NĐ 98\/2021\/NĐ-CP/);
  assert.match(fb, /174\/2025\/NĐ-CP/);
  assert.match(fb, /hoặc 10%\./);
  assert.doesNotMatch(fb, /KHÔNG gọi tra_thue|nhóm chín mươi/);
});
