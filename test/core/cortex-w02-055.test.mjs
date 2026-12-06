// Kiểm thử TDD Spec 055 — Tích hợp 182/182 thẻ sạch CORTEX-W02 (+48 cụm SHTT/KTCL/FTA/Trị giá/Logistics) vào Não Phải.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createKnowledgeHub } from '../../core/knowledge-hub.js';
import { loadSanitizedCortex, createCortexKnowledgeHub } from '../../core/oz-cortex-adapter.js';
import { createReceptionistBrain } from '../../core/receptionist-brain.js';
import { verifyGroundedReply } from '../../core/quyen-tool-policy.js';
import { DEFAULT_COMPANY_PHONES } from '../../core/sdt.js';
import { extractMoney } from '../../core/text.js';

const ROOT = join(import.meta.dirname, '..', '..');

describe('Spec 055 — CORTEX-W02 182/182 thẻ sạch (+48 cụm Thuế/FTA/SHTT/KTCL/Logistics)', () => {
  it('1. Đủ 182 thẻ (181 hoạt động + 48 thẻ cf-co-che-cortex-01..48), 0 tag nội bộ, 0 tiêu đề cụt, 0 văn bản hết hiệu lực & giữ sạch allVerifiedNumbers', () => {
    const raw = readFileSync(join(ROOT, 'core/knowledge/oz-cortex-sach.json'), 'utf8');
    const json = JSON.parse(raw);
    assert.equal(json.phienBan, '2.2.0');
    assert.equal(json.theTriThuc.length, 182);
    assert.doesNotMatch(raw, /VONG_DAO_SAU_|2026-12-06-ord-06/i, 'Không được rò tag mẻ nội bộ');
    assert.doesNotMatch(raw, /mức\s+quy\s+định\s+theo\s+hồ\s+sơ|tra\s+tại\s+biểu\s+thuế\s+trên\s+Cổng\s+OZ/i, 'Còn sót chuỗi placeholder thô');

    const cards = loadSanitizedCortex();
    assert.equal(cards.length, 182);
    const ids = new Set(cards.map((c) => c.id));
    for (let i = 1; i <= 48; i++) {
      const id = `cf-co-che-cortex-${String(i).padStart(2, '0')}`;
      assert.equal(ids.has(id), true, `Thiếu thẻ mới ${id}`);
    }

    const negRe = /hết hiệu lực|tạm ngưng|thay thế|bị hủy|bãi bỏ|ngưng áp dụng|tránh nhầm/i;
    const staleDocs = ['43/2017', '111/2021', '46/2026', '02/2024', '29/2025', '38/2018', '128/2020', '78/2010'];
    const cjkRe = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/;
    const shortTailRe = /\s(?!vì|và|là|để|gì|có|từ|về|ra|bộ|lô|mã|số|ô|ở|bị|do|nợ|hạ|đi|áp|kỳ|tờ|ba|lẻ|cũ|mơ|sợ|em|ty|lỗ|rõ|kỹ|nữ|cổ|tự|sở|vụ|lệ|tô|tử|tư|ta|gỗ|tế|rẻ)[a-zà-ỹ]{1,2}$/u;

    for (const c of cards) {
      const full = `${c.tieuDe} ${c.noiDung} ${(c.tuKhoa || []).join(' ')}`;
      assert.equal(cjkRe.test(full), false, `${c.id} chứa CJK`);
      assert.equal(shortTailRe.test(c.tieuDe.trim()), false, `${c.id} có tiêu đề nghi bị cắt cụt: "${c.tieuDe}"`);
      assert.deepEqual(extractMoney(`${c.tieuDe} ${c.noiDung}`), [], `${c.id} lọt số tiền`);
      for (const doc of staleDocs) {
        if (full.includes(doc)) {
          assert.match(full, negRe, `${c.id} nhắc văn bản hết hiệu lực/tạm ngưng ${doc} nhưng thiếu từ phủ định`);
        }
      }
      const vg = verifyGroundedReply(`Dạ về ${c.tieuDe}: ${c.noiDung}`, {
        evidence: [c.noiDung],
        companyPhones: DEFAULT_COMPANY_PHONES,
      });
      assert.equal(vg.ok, true, `${c.id} trượt verifyGroundedReply: ${vg.reason}`);
    }

    const leftHub = createKnowledgeHub();
    const cortexHub = createCortexKnowledgeHub();
    try {
      assert.equal(cortexHub.rightCount, 181);
      assert.equal(cortexHub.totalCortexCount, 182);
      assert.deepEqual(cortexHub.allVerifiedNumbers(), leftHub.allVerifiedNumbers(), 'Não Phải không được bơm thêm số vào allVerifiedNumbers()');
    } finally {
      cortexHub.close();
      leftHub.close();
    }
  });

  it('2. Truy vấn tự nhiên CORTEX-W02 trúng đúng Não Phải (< 150 ms) & ra câu chat_le_tan hợp lệ, đồng thời bảo toàn ưu tiên Não Trái', async () => {
    const hub = createCortexKnowledgeHub();
    const brain = createReceptionistBrain({ apiKey: '', knowledgeHub: hub });
    try {
      hub.search('C/O mẫu E ưu đãi thuế ACFTA', { limit: 1 });
      hub.search('REX tự chứng nhận xuất xứ EVFTA', { limit: 1 });

      const w02Queries = [
        ['Hàng đi EU theo EVFTA dùng mã REX tự chứng nhận xuất xứ trên hóa đơn thế nào', /REX|EVFTA|xuất xứ/i],
        ['Xuất xứ CPTPP dùng chứng từ tự chứng nhận xuất xứ thế nào khi nhập khẩu', /CPTPP|xuất xứ/i],
        ['Áp dụng quy tắc xuất xứ RCEP với ngưỡng DVC hoặc cộng gộp vùng thế nào', /RCEP|DVC|xuất xứ/i],
        ['Nợ C/O chậm nộp tối đa 30 ngày khi thông quan có được hoàn thuế ưu đãi không', /30 ngày|C\/O|thuế/i],
        ['Tham vấn trị giá hải quan trong thời hạn 30 ngày cần chứng từ gì', /30 ngày|tham vấn|trị giá/i],
        ['Thuế GTGT hàng chuyển phát nhanh theo Quyết định 01/2025/QĐ-TTg', /chuyển phát nhanh|01\/2025|thuế/i],
        ['Phân biệt phí DEM DET và Storage lưu container lưu bãi ngoài cảng thế nào', /DEM|DET|Storage|lưu/i],
        ['Container lạnh Reefer gắn Data Logger mất nhiệt dọc đường kiểm tra gì', /Reefer|Data Logger|nhiệt/i],
        ['Nhập khẩu song song hàng chính hãng có vi phạm SHTT không cần hồ sơ gì', /nhập khẩu song song|chính hãng|hết quyền/i],
      ];

      for (const [q, rx] of w02Queries) {
        const t0 = performance.now();
        const hits3 = hub.search(q, { limit: 3 });
        const dt = performance.now() - t0;
        assert.ok(dt < 150, `FTS5 quá chậm (${dt.toFixed(1)}ms): ${q}`);
        assert.ok(hits3.length > 0, `Không có kết quả cho "${q}"`);
        assert.equal(hits3[0].hemisphere, 'right', `limit:3 phải trúng Não Phải cho "${q}", thực nhận: ${hits3[0]?.id} (${hits3[0]?.hemisphere})`);
        const hits4 = hub.search(q, { limit: 4 });
        assert.equal(hits4[0]?.hemisphere, 'right', `limit:4 phải trúng Não Phải cho "${q}", thực nhận: ${hits4[0]?.id} (${hits4[0]?.hemisphere})`);

        const dec = await brain.decide({ text: q });
        assert.equal(dec.intent, 'chat_le_tan', `Intent lệch cho "${q}": ${dec.intent}`);
        assert.match(dec.reply || '', rx, `Reply lệch kỳ vọng cho "${q}": ${dec.reply}`);
      }

      // Bảo toàn ưu tiên Não Trái (gồm cả câu giao thoa từ khóa giữa Não Trái & W02)
      for (const [q, leftId] of [
        ['C/O mẫu E 3 bên hưởng ưu đãi thuế ACFTA hóa đơn Hong Kong', 'co-mau-e-acfta'],
        ['Thực phẩm nhập khẩu áp dụng Nghị định 46/2026 tạm ngưng hay 15/2018', 'attp-nd-46-2026-tam-ngung'],
        ['Đặt gia công OEM túi nhái thương hiệu giả bị xử phạt thế nào', 'shtt-oem-xu-phat'],
        ['Chuyển tiền hàng nhập khẩu qua ngân hàng hay đổi RMB chợ đen', 'thanh-toan-chinh-ngach-khong-doi-rmb'],
        ['Hàng lẻ LCL cước biển 0 USD bị tham vấn trị giá hải quan', 'lcl-phu-phi-tri-gia-hq'],
        ['Hàng lẻ LCL bị tham vấn trị giá hải quan về phí THC CFS D/O CIC', 'lcl-phu-phi-tri-gia-hq'],
        ['Hàng chuyển phát nhanh có được giảm thuế VAT xuống 8% không', 'vat-giam-8-174-2025'],
        ['Thực phẩm chức năng gửi chuyển phát nhanh áp dụng NĐ 46/2026 hay 15/2018', 'attp-nd-46-2026-tam-ngung'],
        ['Hàng phi mậu dịch nhập khẩu song song gắn logo nổi tiếng bị xử phạt theo NĐ 186/2026', 'shtt-oem-xu-phat'],
      ]) {
        const hits = hub.search(q, { limit: 3 });
        assert.equal(hits[0]?.id, leftId, `Não Trái phải giữ ${leftId} ở top-1 cho "${q}", thực nhận: ${hits[0]?.id} (${hits[0]?.hemisphere})`);
        assert.notEqual(hits[0]?.hemisphere, 'right', `Não Phải không được cướp "${q}"`);
      }
    } finally {
      hub.close();
    }
  });
});
