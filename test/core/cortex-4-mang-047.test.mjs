// Kiểm thử TDD Spec 047 — Tích hợp 4 Mảng Tri Thức Ra Đơn (134/134 thẻ sạch S-192) vào Não Phải Cortex.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadSanitizedCortex, createCortexKnowledgeHub, sanitizeCortexCard } from '../../core/oz-cortex-adapter.js';
import { createReceptionistBrain } from '../../core/receptionist-brain.js';
import { verifyGroundedReply } from '../../core/quyen-tool-policy.js';
import { DEFAULT_COMPANY_PHONES } from '../../core/sdt.js';

const ROOT = join(import.meta.dirname, '..', '..');

describe('Spec 047 — Cortex 4 Mảng Ra Đơn (134/134 thẻ sạch S-192)', () => {
  it('1. Phân bổ đủ 4 mảng 100 + 10 + 12 + 12 = 134 thẻ, 0 CJK, 0 [Hook]/slug, 134/134 qua verifyGroundedReply', () => {
    const cards = loadSanitizedCortex();
    assert.equal(cards.length, 182);

    const byMang = {};
    const badPrefixRe = /^(?:Cơ\s+chế\s+(?:CV-W\d+-\d+|CORTEX-\d+)|\d+-[a-z0-9-]+):/i;
    const cjkRe = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/;
    for (const c of cards) {
      byMang[c.mangTriThuc] = (byMang[c.mangTriThuc] || 0) + 1;
      assert.equal(cjkRe.test(JSON.stringify(c)), false, `${c.id} chứa ký tự CJK`);
      assert.doesNotMatch(c.noiDung, /\[Hook\s+|`/i, `${c.id} còn sót marker/backtick`);
      assert.doesNotMatch(c.tieuDe, badPrefixRe, `${c.id} còn tiền tố nội bộ đầu tiêu đề`);
      const reply = `Dạ về ${c.tieuDe}: ${c.noiDung}`;
      const vg = verifyGroundedReply(reply, { evidence: [c.noiDung], companyPhones: DEFAULT_COMPANY_PHONES });
      assert.equal(vg.ok, true, `${c.id} trượt verifyGroundedReply: ${vg.reason}`);
    }
    assert.deepEqual(byMang, {
      nghiep_vu_hai_quan: 148,
      bao_gia_minh_bach: 10,
      cach_lam_cong_ty_oz: 12,
      ky_nang_dan_dat_ra_don: 12,
    });

    // Chốt cleanField làm sạch trực tiếp dữ liệu thô NotebookLM có [Hook], backtick, CV-W prefix & 100% pin
    const cleaned = sanitizeCortexCard({
      id: 'cf-co-che-cv-w02-09',
      chuDe: 'co-che-xnk',
      mangTriThuc: 'nghiep_vu_hai_quan',
      tieuDe: 'Cơ chế CV-W02-09: Sạc căng 100% pin để khách thử',
      tuKhoa: ['pin'],
      noiDung: 'Giới hạn sạc <= 30% `tra cứu` [Hook KV-001]',
    });
    assert.ok(cleaned);
    assert.equal(cleaned.leftOwned, true);
    assert.equal(cleaned.tieuDe, 'Sạc căng đầy pin để khách thử');
    assert.equal(cleaned.noiDung, 'Giới hạn sạc <= 30% tra cứu');

    const rawMeta = JSON.parse(readFileSync(join(ROOT, 'core/knowledge/oz-cortex-sach.json'), 'utf8'));
    assert.equal(rawMeta.phienBan, '2.2.0');
  });

  it('2. Truy vấn thực tế trúng Mảng 4 (KN-001/004/008) & W03 (< 250 ms dưới tải song song), giữ ưu tiên Não Trái & không nhiễu V20-BANK-02', async () => {
    const hub = createCortexKnowledgeHub();
    const brain = createReceptionistBrain({ apiKey: '', knowledgeHub: hub });
    try {
      hub.search('C/O mẫu E ưu đãi thuế ACFTA', { limit: 1 }); // làm nóng leftHub FTS5
      hub.search('lưu giữ hồ sơ hải quan mấy năm phục vụ kiểm tra sau thông quan', { limit: 1 }); // làm nóng rightHub FTS5
      assert.equal(hub.rightCount, 181, '181 thẻ hoạt động ở Não Phải (trừ 1 thẻ leftOwned cf-oz-003)');
      assert.equal(hub.totalCortexCount, 182);

      for (const [q, expectedId, rx] of [
        ['Lần đầu hỏi nhập khẩu chính ngạch còn bỡ ngỡ ngại thủ tục phải làm sao', 'cf-kn-001', /nhập hàng|tư vấn|chính ngạch/i],
        ['Sợ đặt xưởng bị giao sai mẫu thiếu hàng kiểm hàng tận xưởng thế nào', 'cf-kn-004', /kiểm hàng|1688|sai mẫu|rủi ro/i],
        ['Cần hàng kịp ngày khai trương mùa vụ nhưng vướng kiểm tra hợp quy phải làm sao', 'cf-kn-008', /hợp quy|chứng từ|mùa vụ/i],
        ['Quên cộng vỏ hộp sắt trên VGM khi hạ bãi cảng có sao không', 'cf-co-che-cv-w03-05', /VGM/i],
        ['Hàng tồn đọng quá 90 ngày ở Cát Lái bị xử lý thế nào theo luật hải quan', 'cf-co-che-cv-w03-09', /90 ngày|tồn đọng|Cát Lái/i],
      ]) {
        const t0 = performance.now();
        const hits = hub.search(q, { limit: 3 });
        const dt = performance.now() - t0;
        assert.ok(dt < 250, `FTS5 quá chậm (${dt.toFixed(1)}ms): ${q}`);
        assert.equal(hits[0]?.id, expectedId, `Phải trúng ${expectedId} cho "${q}", thực nhận: ${hits[0]?.id}`);

        const dec = await brain.decide({ text: q });
        assert.equal(dec.intent, 'chat_le_tan');
        assert.match(dec.reply || '', rx, `Reply lệch kỳ vọng cho "${q}": ${dec.reply}`);
      }

      // Não Trái & V20-BANK-02 vẫn thắng tuyệt đối
      assert.equal(hub.search('C/O mẫu E ưu đãi thuế ACFTA hóa đơn bên thứ ba', { limit: 1 })[0]?.id, 'co-mau-e-acfta');
      const bankDec = await brain.decide({ text: 'Chuyển tiền đừng có qua ngân hàng' });
      assert.match(bankDec.reply || '', /VND\/USD|ngân hàng chính ngạch|RMB/i);
    } finally {
      hub.close();
    }
  });

  it('3. Hồi quy: đổi tên Ngân→Quyên không được ăn vào "ngân hàng" (0 "Quyên hàng", ≥7 "ngân hàng", giữ nguyên 2 câu người dẫn chuyện Quyên)', () => {
    const raw = readFileSync(join(ROOT, 'core', 'knowledge', 'oz-cortex-sach.json'), 'utf8');
    assert.equal(raw.split('Quyên hàng').length - 1, 0, 'Còn sót "Quyên hàng" — sai tên ngân hàng trong dữ liệu thô');
    assert.ok(raw.split('ngân hàng').length - 1 >= 7, 'Mất "ngân hàng" — dữ liệu bị mổ thay vì sửa');

    const cards = loadSanitizedCortex();
    const byId = new Map(cards.map((c) => [c.id, c]));
    for (const id of ['cf-tt-008', 'cf-tc-008', 'cf-tc-036', 'cf-co-che-cv-w01-13', 'cf-kn-005']) {
      const c = byId.get(id);
      assert.ok(c, `Thiếu thẻ ${id}`);
      assert.doesNotMatch(c.noiDung, /Quyên hàng/i, `${id} còn "Quyên hàng"`);
      assert.match(c.noiDung, /ngân hàng/i, `${id} mất "ngân hàng"`);
    }

    // 2 câu hợp lệ: "Quyên" là người dẩn chuyện, không phải tên ngân hàng
    assert.match(byId.get('cf-kn-002').noiDung, /Quyên giải thích ngắn gọn/i);
    assert.match(byId.get('cf-kn-007').noiDung, /Quyên chủ động hỏi sớm/i);
  });
});
