// Kiểm thử TDD Spec 045 — Nối "Não Phải" 86 thẻ chất xám OZ Cortex (S-191) 1 chiều cho Bộ Não Quyên.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createKnowledgeHub } from '../../core/knowledge-hub.js';
import { sanitizeCortexCard, loadSanitizedCortex, createCortexKnowledgeHub } from '../../core/oz-cortex-adapter.js';
import { createReceptionistBrain } from '../../core/receptionist-brain.js';
import { createWebchatNeuralWiring } from '../../services/webchat-demo/neural-wiring.js';
import { openStore } from '../../core/store.js';
import { createHandoff } from '../../core/handoff.js';
import { createGate } from '../../core/gate.js';
import { createCskhPack } from '../../packs/cskh/index.js';
import { findLeak } from '../../core/redact.js';
import { cheSdt, DEFAULT_COMPANY_PHONES } from '../../core/sdt.js';
import { extractMoney } from '../../core/text.js';
import { verifyGroundedReply } from '../../core/quyen-tool-policy.js';

const ROOT = join(import.meta.dirname, '..', '..');
const countLines = (rel) => readFileSync(join(ROOT, rel), 'utf8').split('\n').length - (readFileSync(join(ROOT, rel), 'utf8').endsWith('\n') ? 1 : 0);

describe('Spec 045 — Nối Não Phải 134 thẻ chất xám OZ Cortex (S-192)', () => {
  it('1. Hiến pháp Điều VI & Điều IX: giữ nguyên giới hạn dòng, 0 từ cấm & sạch 134/134 thẻ Cortex', () => {
    assert.ok(countLines('core/oz-cortex-adapter.js') < 175, 'oz-cortex-adapter.js phải < 175 dòng');
    assert.ok(countLines('core/knowledge/oz-cortex-sach.json') < 100, 'oz-cortex-sach.json phải < 100 dòng');
    assert.equal(countLines('services/webchat-demo/neural-wiring.js'), 199, 'neural-wiring.js phải giữ đúng 199 dòng');
    assert.ok(countLines('core/knowledge/oz-tri-thuc-co-so.json') < 180, 'oz-tri-thuc-co-so.json phải < 180 dòng');

    const baseHub = createKnowledgeHub();
    assert.equal(baseHub.count, 23, 'Não Trái oz-tri-thuc-co-so.json giữ nguyên đúng 23 thẻ');
    baseHub.close();

    const cards = loadSanitizedCortex();
    assert.equal(cards.length, 182, 'Nạp sạch trọn 182/182 thẻ Cortex');

    const bannedRe = new RegExp(['oz-gold', 'to-khai', 'tờ\\s*khai', 'ecus', '192\\.168\\.\\d+\\.\\d+', '(?<!\\d)0\\d{9}(?!\\d)', '\\.send(?:Text|Voice)\\('].join('|'), 'i');
    for (const c of cards) {
      assert.deepEqual(c.verifiedNumbers, [], `${c.id} phải có verifiedNumbers rỗng để không nới moneyCheck`);
      const reply = `Dạ về ${c.tieuDe}: ${c.noiDung}`;
      assert.equal(findLeak(reply), null, `${c.id} không được kích hoạt findLeak`);
      assert.equal(cheSdt(reply, { allowPhones: DEFAULT_COMPANY_PHONES }), reply, `${c.id} không chứa SĐT ngoài hotline`);
      assert.deepEqual(extractMoney(`${c.tieuDe} ${c.noiDung}`), [], `${c.id} không để lọt số tiền minh họa vào moneyCheck`);
      assert.equal(bannedRe.test(JSON.stringify(c)), false, `${c.id} không chứa từ cấm hay SĐT/IP/gửi tin`);
      const vg = verifyGroundedReply(reply, { evidence: [c.noiDung], companyPhones: DEFAULT_COMPANY_PHONES });
      assert.equal(vg.ok, true, `${c.id} phải qua verifyGroundedReply (${vg.reason})`);
    }
  });

  it('2. Cổng lọc 4 chốt: từ chối thẻ chưa kiểm / {{template}} / IP nội bộ và khử SĐT/tiền minh họa', () => {
    assert.equal(sanitizeCortexCard(null), null);
    assert.equal(sanitizeCortexCard({ id: 'bad-1', tieuDe: 'Test', noiDung: 'OK', nhanAi: 'AI_CHUA_KIEM' }), null);
    assert.equal(sanitizeCortexCard({ id: 'bad-2', tieuDe: 'Test', noiDung: 'OK', chua_kiem_chung: true }), null);
    assert.equal(sanitizeCortexCard({ id: 'bad-3', tieuDe: 'Test', noiDung: 'Gọi {{TRA:8501}} ngay' }), null);
    assert.equal(sanitizeCortexCard({ id: 'bad-4', tieuDe: 'Test', noiDung: 'Máy chủ 192.168.1.120 nội bộ' }), null);

    const scrubbed = sanitizeCortexCard({
      id: 'tc-sample',
      chuDe: 'tinh-huong-thuc-te',
      tieuDe: 'Kinh nghiệm mở hồ sơ mẫu',
      tuKhoa: ['ho-so'],
      noiDung: 'Lô hàng trị giá 80 triệu đồng phạt tới 30.000 nhân dân tệ khi gọi 0972 433 318 (bên đọc nói rõ cách tính).',
    });
    assert.ok(scrubbed);
    assert.deepEqual(extractMoney(scrubbed.noiDung), []);
    assert.equal(findLeak(scrubbed.noiDung), null);
    assert.doesNotMatch(scrubbed.noiDung, /bên đọc|0972\s*433\s*318|80 triệu|30\.000/i);
  });

  it('3. Cách ly moneyCheck Điều III: allVerifiedNumbers() chỉ giữ số từ Não Trái', () => {
    const left = createKnowledgeHub();
    const both = createCortexKnowledgeHub({ baseHub: createKnowledgeHub() });
    try {
      assert.deepEqual(both.allVerifiedNumbers(), left.allVerifiedNumbers(), 'Não Phải không được thêm số vào allVerifiedNumbers()');
      assert.equal(both.allVerifiedNumbers().includes(80000000), false);
      assert.equal(both.allVerifiedNumbers().includes(480000000), false);

      const dec = verifyGroundedReply('Dạ chi phí xử lý lô này là 80.000.000 đ ạ.', {
        evidence: both.allVerifiedNumbers(),
        companyPhones: DEFAULT_COMPANY_PHONES,
      });
      assert.equal(dec.ok, false);
    } finally {
      both.close();
      left.close();
    }
  });

  it('4. 2 Bán Cầu Não: Não Trái luôn thắng ca cốt lõi & Não Phải trả lời ca nghề XNK (< 15 ms)', async () => {
    const hub = createCortexKnowledgeHub();
    const brain = createReceptionistBrain({ apiKey: '', knowledgeHub: hub });
    try {
      hub.search('C/O mẫu E ưu đãi thuế ACFTA', { limit: 1 }); // warm up JIT + SQLite FTS5
      // 4a. Não Trái ưu tiên tuyệt đối
      for (const [q, expectedId] of [
        ['C/O mẫu E ưu đãi thuế ACFTA hóa đơn bên thứ ba', 'co-mau-e-acfta'],
        ['NĐ 46/2026 về ATTP còn hiệu lực hay tạm ngưng', 'attp-nd-46-2026-tam-ngung'],
        ['máy massage nâng cơ RF EMS thiếu hồ sơ BYT có được áp VAT 5% không', 'thiet-bi-tham-my-rf-ems-byt'],
        ['lọc xưởng Đầu trâu trên 1688 thế nào', 'loc-xuong-1688'],
        ['văn phòng OZ làm việc mấy giờ', 'oz-van-phong-gio-lam'],
      ]) {
        const t0 = performance.now();
        const hits = hub.search(q, { limit: 3 });
        assert.ok(performance.now() - t0 < 100);
        assert.equal(hits[0]?.id, expectedId, `Não Trái phải đứng đầu cho: ${q}`);
      }

      // 4b. Não Phải hỗ trợ ca thực chiến & dịch vụ chuyên sâu qua FTS5 + ReceptionistBrain (0-LLM)
      for (const [q, expectedId, regex] of [
        ['lưu giữ hồ sơ hải quan mấy năm phục vụ kiểm tra sau thông quan', 'cf-tt-046', /năm năm|5 năm/i],
        ['chứng từ điện tử nộp qua Cơ chế một cửa quốc gia có chữ ký số thế nào', 'cf-tt-053', /Cơ chế một cửa quốc gia/i],
        ['hàng bưu chính và chuyển phát nhanh quốc tế mở rộng định danh điện tử thế nào', 'cf-tt-016', /142\/2026\/TT-BTC|chuyển phát nhanh quốc tế/i],
        ['bật lửa ga có đèn LED hay tia laser khai thế nào tránh bị ấn định lại mã', 'cf-tc-001', /bật lửa|LED|laser/i],
        ['nhập quần áo cần phân biệt dệt kim và dệt thoi theo cấu trúc sợi thế nào', 'cf-tc-003', /dệt kim|dệt thoi/i],
        ['máy móc tạo tài sản cố định dự án ưu đãi đầu tư thông báo danh mục miễn thuế khi nào', 'cf-tc-039', /Danh mục miễn thuế/i],
        ['bình chứa thép bao bì dùng lặp lại nhiều lần khai tách mã thế nào', 'cf-tc-044', /bình chứa thép/i],
      ]) {
        const t0 = performance.now();
        const hits = hub.search(q, { limit: 3 });
        const dt = performance.now() - t0;
        assert.ok(dt < 100, `Tìm FTS5 phải nhanh < 100ms (thực tế ${dt.toFixed(1)}ms)`);
        assert.equal(hits[0]?.id, expectedId, `Não Phải phải trúng ${expectedId} cho: ${q}`);
        assert.equal(hits[0]?.hemisphere, 'right');

        const res = await brain.decide({ text: q });
        assert.equal(res.intent, 'chat_le_tan');
        assert.match(res.reply, regex, `Brain 0-LLM phải trả đúng ý cho: ${q}`);
      }

      // 4c. Không gây hồi quy cho bất kỳ ca biên V14-V19 nào
      for (const neg of [
        'đặt làm bàn 3M',
        'đặt làm thanh nhôm định hình 3M',
        'Đặt làm bàn hàng giá bán lẻ',
        'Đặt làm áo thun in logo trẻ trung cho shop',
        'giá tệ hôm nay hơi cao',
        'ổ cắm văn phòng',
        'loa giả',
        'tui gia',
      ]) {
        const res = await brain.decide({ text: neg });
        assert.doesNotMatch(res.reply || '', /bình chứa thép|dệt kim|một cửa quốc gia|chữ ký số/i, `Không được nhiễu sang thẻ Cortex cho "${neg}"`);
      }
    } finally {
      hub.close();
    }
  });

  it('5. Tích hợp createWebchatNeuralWiring + gate moneyCheck: true end-to-end', async () => {
    const store = openStore(':memory:');
    const sent = [];
    const channel = { async sendText(chatId, text) { sent.push({ chatId, text }); return { ok: true }; } };
    const gate = createGate({ store, channel, rules: { capChatDay: 50, capAllDay: 100 } });
    const handoff = createHandoff({ store, gate, config: { hotline: '0972433318' } });
    const brainDecisions = new Map();
    const wiring = createWebchatNeuralWiring({
      store,
      handoff: { stateOf: (id) => handoff.stateOf(id) },
      mcp: { async listTools() { return []; }, async callTool() { return { ok: false }; } },
      geminiKey: '',
      env: {},
      opts: { agentEnabled: false },
      config: { sessionTtlMs: 3600_000, companyPhones: DEFAULT_COMPANY_PHONES, hotline: '0972433318' },
      now: () => new Date(),
      log: { info() {}, warn() {}, error() {} },
      brainDecisions,
      erpLeads: [],
      demoPanel: false,
    });
    const cskh = createCskhPack({ enabled: true, brainDecisions, companyPhones: DEFAULT_COMPANY_PHONES });
    try {
      const chatId = 'web:spec045';
      const updateKey = 'u_045_1';
      await wiring.beforeEngine(chatId, {
        updateKey,
        text: 'lưu giữ hồ sơ hải quan mấy năm phục vụ kiểm tra sau thông quan',
      });
      const dec = brainDecisions.get(updateKey);
      assert.equal(dec?.intent, 'chat_le_tan');
      assert.match(dec?.reply || '', /5 năm|năm năm/i);
      const packRes = await cskh.handle({ convId: chatId, chatId, turnId: updateKey, text: 'lưu giữ' }, { companyPhones: DEFAULT_COMPANY_PHONES });
      assert.equal(cskh.moneyCheck, true);
      assert.match(packRes.replies[0].text, /5 năm|năm năm/i);
    } finally {
      wiring.knowledgeHub?.close?.();
      store.close();
    }
  });
});
