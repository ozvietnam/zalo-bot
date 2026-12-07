// TDD Spec 060: Cá tính Bé Quyên, Khóa xưng hô bền theo khách, Dự phòng LLM2 & Sửa lỗi chuỗi phiên thật.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  QUYEN_STYLE_RULES,
  detectCustomerHonorific,
  resolveConversationHonorific,
  applyHonorific,
} from '../../core/quyen-soul.js';
import { buildQuyenSystemHeader } from '../../core/quyen-persona.js';
import { createReceptionistBrain } from '../../core/receptionist-brain.js';
import { createQuyenAgentLoop } from '../../core/quyen-agent-loop.js';
import { createKnowledgeHub } from '../../core/knowledge-hub.js';
import { createLlm2 } from '../../packs/hs/llm2.js';
import { createWebchatDemoApp } from '../../services/webchat-demo/server.js';
import { LENH_DAU_RE } from '../../packs/hs/ky-luat-hoi.js';
import { parseFreightParams } from '../../packs/cskh/router.js';
import { cauDangTra } from '../../packs/hs/dang-tra.js';

const ROOT = join(import.meta.dirname, '..', '..');
const silent = { info() {}, warn() {}, error() {}, log() {} };

describe('Spec 060 — Cá tính Bé Quyên, Khóa xưng hô & Dự phòng LLM2', () => {
  it('1. detectCustomerHonorific & resolveConversationHonorific nhận đúng, nhớ bền, không bắt nhầm', () => {
    assert.equal(detectCustomerHonorific('tra cưu giúp anh hs code đèn led cầm tay'), 'anh');
    assert.equal(detectCustomerHonorific('Chị muốn nhập lô túi vải về Hà Nội'), 'chị');
    assert.equal(detectCustomerHonorific('báo giá giúp chi nhé'), 'chị');

    for (const neutral of [
      'tư vấn giúp anh/chị lô hàng này',
      'em gửi ảnh sản phẩm nhé',
      'tài liệu tiếng Anh có cần dịch không',
      'chỉ muốn hỏi cước 20kg',
      'chi phí dịch vụ bao nhiêu',
      'gặp anh Thắng hoặc chị Mai Docs giúp mình',
      'Báo cước 25kg hàng gia dụng Quảng Châu về Hà Nội',
    ]) {
      assert.equal(detectCustomerHonorific(neutral), null, `Không được bắt nhầm: ${neutral}`);
    }

    const memAnh = resolveConversationHonorific({
      rawText: 'Hướng dẫn tìm xưởng uy tín và ủy thác nhập khẩu',
      recentMessages: [{ speaker: 'khach', text: 'tra cưu giúp anh hs code đèn led cầm tay' }],
    });
    assert.equal(memAnh, 'anh');

    const memSess = resolveConversationHonorific({
      rawText: 'Báo cước 25kg hàng gia dụng Quảng Châu về Hà Nội',
      sessionHonorific: 'chị',
    });
    assert.equal(memSess, 'chị');
  });

  it('2. applyHonorific chuẩn hóa anh/chị, Cần bạn và sửa nhầm chiều mà không hỏng tiếng Anh/ảnh', () => {
    const sample = 'Dạ anh/chị chờ em nhé. Anh/chị kiểm tra lại tài liệu tiếng Anh và ảnh mẫu giúp em.\n❓ Cần bạn cho biết thêm: công suất?';
    const asAnh = applyHonorific(sample, 'anh');
    assert.equal(asAnh.includes('anh/chị'), false);
    assert.equal(asAnh.includes('Cần bạn cho biết thêm'), false);
    assert.match(asAnh, /Dạ anh chờ em nhé/);
    assert.match(asAnh, /Anh kiểm tra lại tài liệu tiếng Anh và ảnh mẫu/);
    assert.match(asAnh, /Cần anh cho biết thêm/);

    assert.equal(applyHonorific('Dạ chào chị, tài liệu tiếng Anh bên nước Anh ạ.', 'anh'), 'Dạ chào anh, tài liệu tiếng Anh bên nước Anh ạ.');
    assert.equal(applyHonorific('Dạ chào anh ạ, anh/chị đợi nhé.', 'chị'), 'Dạ chào chị ạ, chị đợi nhé.');
    assert.equal(applyHonorific(sample, null), sample);
  });

  it('3. QUYEN_STYLE_RULES & buildQuyenSystemHeader mang hồn Bé Quyên, khóa xưng hô và tách bạch Bùi Tâm', () => {
    assert.match(QUYEN_STYLE_RULES, /Quyên/);
    assert.match(QUYEN_STYLE_RULES, /Chứng từ|chứng từ/);
    const header = buildQuyenSystemHeader({ channel: 'kenh11', customerHonorific: 'anh' });
    assert.match(header, /gọi khách là "anh"/);
    assert.match(header, /không rập khuôn/i);
    assert.doesNotMatch(header, /Bùi Tâm/);

    const btHeader = buildQuyenSystemHeader({ channel: 'messenger', customerHonorific: 'chị' });
    assert.match(btHeader, /Bùi Tâm/);
    assert.match(btHeader, /gọi khách là "chị"/);
  });

  it('4. LLM2 dự phòng cứu sống receptionist-brain, quyen-agent-loop & webchat-demo khi Gemini 503', async (t) => {
    const hub = createKnowledgeHub({ filePath: join(ROOT, 'core', 'knowledge', 'oz-tri-thuc-co-so.json') });
    t.after(() => hub.close());

    const failingGemini = async () => new Response('upstream overload', { status: 503 });
    const llm2Calls = [];
    const fakeLlm2Fetch = async (_url, init) => {
      const body = JSON.parse(init.body);
      llm2Calls.push(body);
      if (String(body.messages?.[1]?.content || '').includes('[Kết quả tra_hieu_luc_van_ban]')) {
        return new Response(JSON.stringify({
          choices: [{ message: { content: 'Dạ chị ơi, theo kết quả tra cứu thì NĐ 174/2025/NĐ-CP đang còn hiệu lực ạ.' } }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (body.tools?.length) {
        return new Response(JSON.stringify({
          choices: [{
            message: {
              content: '',
              tool_calls: [{ id: 'tc1', function: { name: 'tra_hieu_luc_van_ban', arguments: JSON.stringify({ soHieu: '174/2025/NĐ-CP' }) } }],
            },
          }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({
        choices: [{
          message: {
            content: JSON.stringify({
              intent: 'chat_le_tan',
              reply: 'Dạ anh yên tâm, xưởng 1688 uy tín thì em ưu tiên lọc shop Đầu trâu hoạt động tối thiểu 3 năm và tỷ lệ mua lại từ 20% trở lên ạ!',
            }),
          },
        }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    const duPhong = createLlm2({ baseUrl: 'https://llm2.example.test/v1', apiKey: 'test-llm2', model: 'minimax/MiniMax-M3.1-Flash', fetchImpl: fakeLlm2Fetch, log: silent });

    const brain = createReceptionistBrain({ apiKey: 'fake-gem', knowledgeHub: hub, fetchImpl: failingGemini, duPhong, log: silent });
    const dec = await brain.decide({ text: 'Hướng dẫn anh tìm xưởng uy tín và ủy thác nhập khẩu nhé' });
    assert.equal(dec.intent, 'chat_le_tan');
    assert.equal(dec.xungHoKhach, 'anh');
    assert.match(dec.reply, /Đầu trâu/);
    assert.equal(llm2Calls.length >= 1, true);

    const noKbBrain = createReceptionistBrain({ apiKey: 'fake-gem', knowledgeHub: null, fetchImpl: failingGemini, duPhong, log: silent });
    const decTier2 = await noKbBrain.decide({ text: 'tìm hiểu cẩm nang tự tìm nguồn 1688' });
    assert.equal(decTier2.intent, 'chat_le_tan');
    assert.match(decTier2.reply, /20%/);

    const uyThacDuPhong = createLlm2({
      baseUrl: 'https://llm2.example.test/v1', apiKey: 'test-llm2', model: 'minimax/MiniMax-M3.1-Flash', log: silent,
      fetchImpl: async () => new Response(JSON.stringify({
        choices: [{ message: { content: JSON.stringify({ intent: 'chat_le_tan', reply: 'Dạ anh yên tâm, dịch vụ ủy thác chính ngạch OZ thu phí 1%-3% và đàm phán xưởng tốt hơn 3%-10% ạ!' }) } }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    });
    const noKbUyThac = createReceptionistBrain({ apiKey: 'fake-gem', knowledgeHub: null, fetchImpl: failingGemini, duPhong: uyThacDuPhong, log: silent });
    const decTier3 = await noKbUyThac.decide({ text: 'làm trọn gói từ a đến z bên mình thế nào anh muốn hỏi' });
    assert.equal(decTier3.intent, 'chat_le_tan');
    assert.match(decTier3.reply, /1%-3%/);

    const loop = createQuyenAgentLoop({ apiKey: 'fake-gem', fetchImpl: failingGemini, duPhong, log: silent });
    const mcp = {
      async listTools() { return [{ name: 'tra_hieu_luc_van_ban', description: 'Tra hiệu lực', inputSchema: { type: 'object', properties: { soHieu: { type: 'string' } } } }]; },
      async callTool() { return { ok: true, soHieu: '174/2025/NĐ-CP', trangThai: 'CON_HIEU_LUC' }; },
    };
    const agentRes = await loop.run({
      text: 'Kiểm tra giúp anh văn bản 174/2025/NĐ-CP còn hiệu lực không',
      mcp,
      knowledgeNotes: ['[vat] NĐ 174/2025/NĐ-CP đang còn hiệu lực'],
      tenantId: 'oz-vn',
      honorific: 'anh',
    });
    assert.equal(agentRes.ok, true);
    assert.match(agentRes.replyText, /174\/2025\/NĐ-CP/);
    assert.equal(/\bchị\b/i.test(agentRes.replyText), false);
    assert.match(agentRes.replyText, /\banh\b/i);

    const app = await createWebchatDemoApp({
      dataDir: ':memory:',
      geminiKey: 'fake-gem',
      brainFetch: failingGemini,
      agentFetch: failingGemini,
      duPhong,
      debounceMs: 5,
      requireVisitorToken: false,
      log: silent,
    });
    t.after(() => app.close());
    await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${app.server.address().port}`;
    await fetch(`${base}/api/webchat/messages`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorId: 'vis_060_llm2', text: 'Hướng dẫn tìm xưởng uy tín 1688 giúp anh với' }),
    });
    let hist = null;
    for (let i = 0; i < 40; i++) {
      const r = await fetch(`${base}/api/webchat/messages?visitorId=vis_060_llm2`).then((x) => x.json());
      if (r.messages.some((m) => m.speaker === 'bot')) { hist = r; break; }
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.ok(hist);
    const botTxt = hist.messages.find((m) => m.speaker === 'bot').text;
    assert.match(botTxt, /Đầu trâu/);
    assert.equal(botTxt.includes('anh/chị'), false);
  });

  it('5. Sửa lỗi cắt tên hàng phiên ...2478 & cá nhân hóa câu đang tra', () => {
    const cleaned = 'tra cưu giúp anh hs code đèn led cầm tay cho trẻ con cầm đi ngủ cho đỡ sợ ma.'.replace(LENH_DAU_RE, '').trim();
    assert.equal(cleaned, 'đèn led cầm tay cho trẻ con cầm đi ngủ cho đỡ sợ ma.');
    assert.equal('tra sứ đồ gốm'.replace(LENH_DAU_RE, '').trim(), 'tra sứ đồ gốm');

    const fp = parseFreightParams('Báo cước 25kg hàng gia dụng Quảng Châu về Hà Nội');
    assert.equal(fp.itemName, 'gia dụng');
    assert.equal(fp.route, 'Quảng Châu - Hà Nội');

    assert.equal(cauDangTra({}, null, { congCu: 'phan_loai_hs' }).includes('anh/chị'), true);
    const waitAnh = cauDangTra({ text: 'tra giúp anh mã hs máy bơm' }, null, { congCu: 'phan_loai_hs' });
    assert.equal(waitAnh.includes('anh/chị'), false);
    assert.match(waitAnh, /cho anh,/);
  });

  it('6. Trần dòng & vệ sinh từ cấm toàn bộ tệp Spec 060', () => {
    const caps = [
      ['core/quyen-soul.js', 165],
      ['core/quyen-persona.js', 129],
      ['core/receptionist-brain.js', 258],
      ['core/quyen-agent-loop.js', 268],
      ['packs/cskh/router.js', 218],
      ['packs/hs/ky-luat-hoi.js', 299],
      ['services/omnichannel/server.js', 295],
      ['services/webchat-demo/server.js', 299],
      ['core/webchat-gateway.js', 299],
    ];
    for (const [rel, max] of caps) {
      const s = readFileSync(join(ROOT, rel), 'utf8');
      const count = s.split('\n').length - (s.endsWith('\n') ? 1 : 0);
      assert.ok(count <= max, `${rel} dài ${count} dòng > trần ${max}`);
      assert.equal(/\.(?:sendText|sendVoice)\(/.test(s), false, `${rel} vi phạm Điều I`);
      assert.equal(/\b(?:192\.168|10\.\d+)\./.test(s), false, `${rel} lộ IP`);
    }
    const wiringLines = readFileSync(join(ROOT, 'services/webchat-demo/neural-wiring.js'), 'utf8').split('\n').length - 1;
    assert.equal(wiringLines, 199);

    const banned = /(oz-gold|to-khai|tờ khai|ecus)/i;
    for (const rel of ['core/quyen-soul.js', 'core/quyen-persona.js', 'core/receptionist-brain.js', 'core/webchat-gateway.js', 'packs/cskh/index.js', 'services/webchat-demo/server.js']) {
      assert.equal(banned.test(readFileSync(join(ROOT, rel), 'utf8')), false, `${rel} chứa từ cấm`);
    }
  });
});
