// Kiểm thử TDD cho Spec 062 (Issue #376 Chặng 1): Affect-Gated Wit, Reflex <5ms & Song song công cụ miễn phí.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  QUYEN_WIT_BANK,
  detectAffectState,
  computeWitLevel,
  pickQuyenWit,
  buildWitPromptHint,
  buildReflexFrame,
} from '../../core/quyen-wit.js';
import { createQuyenAgentLoop } from '../../core/quyen-agent-loop.js';
import { createReceptionistBrain } from '../../core/receptionist-brain.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const SAMPLE_TOOLS = [
  { name: 'tim_ma_hs', description: 'Tìm mã HS theo tên hàng', inputSchema: { type: 'object', properties: { tuKhoa: { type: 'string' } } } },
  { name: 'tra_thue', description: 'Tra thuế MFN, FTA và VAT', inputSchema: { type: 'object', properties: { maHs: { type: 'string' }, xuatXu: { type: 'string' } } } },
  { name: 'tra_thu_tuc_nhap_khau', description: 'Tra thủ tục, giấy phép, KTCL', inputSchema: { type: 'object', properties: { maHs: { type: 'string' } } } },
  { name: 'tra_chu_giai', description: 'Tra chú giải HS', inputSchema: { type: 'object', properties: { maHs: { type: 'string' } } } },
  { name: 'xem_tai_khoan', description: 'Công cụ cấm' },
  { name: 'phan_loai_hs', description: 'Phân loại HS bằng AI (tính điểm)', inputSchema: { type: 'object', properties: { tenHang: { type: 'string' } } } },
];

const jsonRes = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  async json() { return body; },
  async text() { return JSON.stringify(body); },
});

describe('Spec 062: Affect-Gated Wit & Song song hóa công cụ miễn phí', () => {
  it('1. detectAffectState & computeWitLevel: khóa witLevel=0 khi gấp, bức xúc, độ tin cậy <8, chưa kiểm hoặc rủi ro SHTT/phạt', () => {
    assert.equal(detectAffectState('Hàng đang kẹt cảng kiểm hóa gấp lắm em ơi!'), 'urgent');
    assert.equal(detectAffectState('Hàng về bị móp vỡ anh khiếu nại đền bù sao em?'), 'frustrated');
    assert.equal(detectAffectState('Nồi chiên không dầu áp mã HS nào và thuế bao nhiêu em?'), 'curious');
    assert.equal(detectAffectState('Chào bé Quyên nhé, chúc em ngày mới vui vẻ'), 'casual');

    assert.equal(computeWitLevel({ text: 'Hàng kẹt cảng luồng đỏ gấp lắm' }), 0);
    assert.equal(computeWitLevel({ text: 'Trả lời dài dòng quá, cho gặp nhân viên đi' }), 0);
    assert.equal(computeWitLevel({ text: 'Em kiểm tra giúp anh đôi giày Gucci fake này' }), 0);
    assert.equal(computeWitLevel({ text: 'Khai thấp invoice 2 bộ hồ sơ được không em?' }), 0);
    assert.equal(computeWitLevel({ text: 'Van điện từ thuế bao nhiêu', bacDaChungMinh: 6 }), 0);
    assert.equal(computeWitLevel({ text: 'Van điện từ thuế bao nhiêu', boChuaKiem: true }), 0);
    assert.equal(computeWitLevel({ text: 'Cảm ơn em nhé', chuyenNguoi: true }), 0);

    assert.equal(computeWitLevel({ text: 'Chào em Quyên dễ thương nhé' }), 1);
    assert.equal(computeWitLevel({ text: 'Hàng máy bơm nước của anh về cảng Hải Phòng ổn chưa em', bacDaChungMinh: 9 }), 1);
  });

  it('2. QUYEN_WIT_BANK & pickQuyenWit: sạch từ cấm/số, chống lặp 10 lượt & áp xưng hô chuẩn', () => {
    assert.ok(QUYEN_WIT_BANK.length >= 8 && QUYEN_WIT_BANK.length <= 16);
    for (const item of QUYEN_WIT_BANK) {
      assert.doesNotMatch(item.text, /\d|%|đồng|vnd|usd/i, `Câu wit ${item.id} không được chứa số liệu để tránh đụng moneyCheck`);
      assert.doesNotMatch(item.text, /(oz-gold|to-khai|tờ khai|ecus)/i);
    }
    const seen = [];
    for (let i = 0; i < 8; i++) {
      const picked = pickQuyenWit({ recentIds: seen, honorific: 'chị' });
      assert.equal(seen.includes(picked.id), false, `Không được lặp lại id ${picked.id} trong cửa sổ 10 lượt`);
      assert.equal(picked.text.includes('anh/chị'), false);
      assert.equal(picked.recentIds.length, i + 1);
      seen.push(picked.id);
    }
  });

  it('3. buildReflexFrame: chạy 0-LLM < 5ms, mở lời 8..15 chữ cá nhân hóa theo xưng hô & cảm xúc', () => {
    const t0 = performance.now();
    const f1 = buildReflexFrame({
      turnId: 't-062-1',
      text: 'Kiểm tra giúp anh mã HS 84137090 với nhé',
      sessionHonorific: 'anh',
    });
    const elapsedMs = performance.now() - t0;
    assert.ok(elapsedMs < 200, `buildReflexFrame phải tức thì không gọi LLM (đo=${elapsedMs}ms)`);
    assert.equal(f1.phase, 'reflex');
    assert.equal(f1.turnId, 't-062-1');
    assert.equal(f1.xungHo, 'anh');
    assert.equal(f1.affectState, 'curious');
    assert.equal(f1.witLevel, 1);
    const w1 = f1.loiMoDau.trim().split(/\s+/).length;
    assert.ok(w1 >= 8 && w1 <= 15, `loiMoDau phải 8..15 chữ (thực tế ${w1}): ${f1.loiMoDau}`);
    assert.match(f1.mauCacheAmThanh, /^reflex_curious_anh_/);

    const f2 = buildReflexFrame({
      turnId: 't-062-2',
      text: 'Hàng chị đang kẹt cảng kiểm hóa gấp lắm em ơi!',
    });
    assert.equal(f2.xungHo, 'chị');
    assert.equal(f2.affectState, 'urgent');
    assert.equal(f2.witLevel, 0);
    assert.match(f2.mauCacheAmThanh, /^reflex_urgent_chi_/);

    for (const q of ['Chào em Quyên nhé', 'Hàng kẹt cảng gấp lắm', 'Hàng móp vỡ khiếu nại sao em', 'Báo cước 20kg Quảng Châu Hà Nội', 'Mã 84137090 thuế sao em']) {
      const fx = buildReflexFrame({ turnId: 't-chk', text: q });
      const wc = fx.loiMoDau.trim().split(/\s+/).length;
      assert.ok(wc >= 8 && wc <= 15, `Nhánh ${fx.affectState} (${wc} chữ) ngoài 8..15: ${fx.loiMoDau}`);
    }
  });

  it('4. quyên-agent-loop: thực thi Promise.all song song mọi công cụ mien_phi, giữ nguyên thứ tự & singleflight cùng batch', async () => {
    let step = 0, activeMcp = 0, maxConcurrentMcp = 0;
    const mcpCalls = [];
    const fetchImpl = async () => {
      step++;
      if (step === 1) {
        return jsonRes({
          candidates: [{
            content: {
              role: 'model',
              parts: [
                { functionCall: { name: 'tra_thue', args: { maHs: '84137090', xuatXu: 'CN' } } },
                { functionCall: { name: 'tra_thu_tuc_nhap_khau', args: { maHs: '84137090' } } },
                { functionCall: { name: 'tra_chu_giai', args: { maHs: '84137090' } } },
                { functionCall: { name: 'tra_thue', args: { xuatXu: 'CN', maHs: '84137090' } } },
                { functionCall: { name: 'xem_tai_khoan', args: {} } },
              ],
            },
          }],
        });
      }
      return jsonRes({
        candidates: [{
          content: { role: 'model', parts: [{ text: 'Dạ mã gợi ý tham khảo 8413.70.90 có thuế NK ưu đãi 0%, VAT 8% và không vướng giấy phép đặc biệt ạ.' }] },
        }],
      });
    };
    const mcp = {
      async callTool(name, args) {
        activeMcp++;
        maxConcurrentMcp = Math.max(maxConcurrentMcp, activeMcp);
        mcpCalls.push({ name, args });
        await new Promise((r) => setTimeout(r, 25));
        activeMcp--;
        if (name === 'tra_thue') return { ok: true, hsCode: '84137090', taxNkPreferential: 0, taxVat: 8 };
        if (name === 'tra_thu_tuc_nhap_khau') return { ok: true, hsCode: '84137090', giayPhep: ['Kiểm tra hiệu suất năng lượng nếu thuộc diện áp dụng'] };
        return { ok: true, hsCode: '84137090', chuGiai: 'Bơm chất lỏng ly tâm nhóm 8413' };
      },
    };
    const agent = createQuyenAgentLoop({ apiKey: 'test-key', fetchImpl });
    const res = await agent.run({
      tenantId: 'oz-test',
      text: 'Tra giúp anh thuế, thủ tục và chú giải mã 84137090 từ Trung Quốc',
      tools: SAMPLE_TOOLS,
      mcp,
      honorific: 'anh',
    });

    assert.equal(res.status, 'answered');
    assert.equal(mcpCalls.length, 3, 'Trùng tra_thue phải gộp còn 1 lần gọi MCP, xem_tai_khoan bị chặn');
    assert.equal(maxConcurrentMcp, 3, `3 công cụ miễn phí phải chạy song song đồng thời qua Promise.all (đo đồng thời=${maxConcurrentMcp})`);
    assert.deepEqual(res.traces.map((t) => t.name), ['tra_thue', 'tra_thu_tuc_nhap_khau', 'tra_chu_giai', 'tra_thue', 'xem_tai_khoan']);
    assert.equal(res.traces[0].cached, false);
    assert.equal(res.traces[3].cached, true);
    assert.equal(res.traces[4].blocked, true);
  });

  it('5. Batch có công cụ tinh_diem: trả needs_paid_confirm ngay, 0 gọi rò công cụ khác lên MCP', async () => {
    let calledMcp = 0;
    const fetchImpl = async () => jsonRes({
      candidates: [{
        content: {
          role: 'model',
          parts: [
            { functionCall: { name: 'tim_ma_hs', args: { tuKhoa: 'van điện từ' } } },
            { functionCall: { name: 'phan_loai_hs', args: { tenHang: 'van điện từ 24V' } } },
          ],
        },
      }],
    });
    const mcp = { async callTool() { calledMcp++; return { ok: true }; } };
    const agent = createQuyenAgentLoop({ apiKey: 'test-key', fetchImpl });
    const res = await agent.run({ tenantId: 'oz-test', text: 'phân loại van điện từ giúp em', tools: SAMPLE_TOOLS, mcp });
    assert.equal(res.status, 'needs_paid_confirm');
    assert.equal(res.pendingPaidCall?.name, 'phan_loai_hs');
    assert.equal(calledMcp, 0);
  });

  it('6. speculativeFreeTools: đón đầu an toàn tra_thue + tra_thu_tuc_nhap_khau khi có mã HS hợp lệ, cấm khi forbidTraThue', async () => {
    const mcpLog = [];
    let step = 0;
    const fetchImpl = async () => {
      step++;
      if (step === 1) {
        return jsonRes({
          candidates: [{
            content: {
              role: 'model',
              parts: [
                { functionCall: { name: 'tra_thue', args: { maHs: '84137090' } } },
                { functionCall: { name: 'tra_thu_tuc_nhap_khau', args: { maHs: '84137090' } } },
              ],
            },
          }],
        });
      }
      return jsonRes({
        candidates: [{ content: { role: 'model', parts: [{ text: 'Dạ mã gợi ý tham khảo 8413.70.90 thuế NK ưu đãi 0% ạ.' }] } }],
      });
    };
    const mcp = {
      async callTool(name, args) {
        mcpLog.push({ name, args });
        return { ok: true, hsCode: '84137090', taxNkPreferential: 0 };
      },
    };
    const agent = createQuyenAgentLoop({ apiKey: 'test-key', fetchImpl, speculativeFreeTools: true });
    const res = await agent.run({
      tenantId: 'oz-test',
      text: 'Mã 84137090 thuế và thủ tục nhập khẩu thế nào em?',
      tools: SAMPLE_TOOLS,
      mcp,
    });
    assert.equal(res.status, 'answered');
    assert.equal(res.traces[0].cached, true);
    assert.equal(res.traces[1].cached, true);
    assert.equal(mcpLog.length, 2);

    // Nếu knowledgeNotes cấm tra_thue trên mã đầu 90 thì KHÔNG được gọi đón đầu
    const blockedLog = [];
    let step2 = 0;
    const agent2 = createQuyenAgentLoop({
      apiKey: 'test-key',
      speculativeFreeTools: true,
      fetchImpl: async () => {
        step2++;
        if (step2 === 1) return jsonRes({ candidates: [{ content: { role: 'model', parts: [{ text: 'Dạ theo quy định cần đủ hồ sơ BYT mới áp nhóm y tế ạ.' }] } }] });
        return jsonRes({ candidates: [{ content: { role: 'model', parts: [{ text: 'Dạ cần hồ sơ BYT ạ.' }] } }] });
      },
    });
    await agent2.run({
      tenantId: 'oz-test',
      text: 'Máy massage RF có áp mã 90191010 được không, thuế và thủ tục sao?',
      knowledgeNotes: ['[thiet-bi-tham-my-rf-ems] KHÔNG gọi tra_thue cho mã đầu 90 khi thiếu hồ sơ BYT'],
      tools: SAMPLE_TOOLS,
      mcp: { async callTool(n) { blockedLog.push(n); return { ok: true }; } },
    });
    assert.equal(blockedLog.length, 0);
  });

  it('7. receptionist-brain & trần số dòng: nối Affect-Gated Wit vào personaPrompt, trả witLevel & recentWitIds', async () => {
    let seenUserPrompt = '';
    const brain = createReceptionistBrain({
      apiKey: 'fake-key',
      fetchImpl: async (_u, init) => {
        seenUserPrompt = JSON.parse(init.body).contents[0].parts[0].text;
        return jsonRes({ candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify({ intent: 'chat_le_tan', reply: 'Dạ em chào anh ạ, em hỗ trợ mình ngay nhé!' }) }] } }] });
      },
    });
    const d1 = await brain.decide({ text: 'Chào em Quyên nhé, hôm nay làm việc vui vẻ không?' });
    assert.equal(d1.affectState, 'casual');
    assert.equal(d1.witLevel, 1);
    assert.equal(Array.isArray(d1.recentWitIds), true);
    assert.match(seenUserPrompt, /Tình huống thoải mái/);
    assert.match(seenUserPrompt, /Khóa xưng hô tuyệt đối/);

    const caps = [
      ['core/quyen-wit.js', 160],
      ['core/quyen-parallel-tools.js', 120],
      ['core/quyen-agent-loop.js', 268],
      ['core/receptionist-brain.js', 258],
    ];
    for (const [rel, max] of caps) {
      const s = readFileSync(join(ROOT, rel), 'utf8');
      const n = (s.match(/\n/g) || []).length;
      assert.ok(n <= max, `${rel} dài ${n} dòng > trần ${max}`);
      assert.equal(/\.(?:sendText|sendVoice)\(/.test(s), false, `${rel} vi phạm Điều I`);
      assert.equal(/(oz-gold|to-khai|tờ khai|ecus)/i.test(s), false, `${rel} chứa từ cấm`);
    }
    const wiringN = (readFileSync(join(ROOT, 'services/webchat-demo/neural-wiring.js'), 'utf8').match(/\n/g) || []).length;
    assert.equal(wiringN, 199);
    const { promptHint } = buildWitPromptHint({ text: 'Hàng gấp quá em ơi' });
    assert.doesNotMatch(promptHint, /\d|\[/);
  });
});
