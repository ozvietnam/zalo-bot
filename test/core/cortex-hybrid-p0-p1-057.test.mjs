// Kiểm thử TDD Spec 057 — Vá P0 ([ZALO-055-P0-01] câu lai bảo vệ lá chắn Não Trái) & P1 ([ZALO-055-P1-01] hàng giá trị không dính hàng giả).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createKnowledgeHub } from '../../core/knowledge-hub.js';
import { createCortexKnowledgeHub } from '../../core/oz-cortex-adapter.js';
import { createReceptionistBrain } from '../../core/receptionist-brain.js';

const ROOT = join(import.meta.dirname, '..', '..');

describe('Spec 057 — Vá P0/P1 oz-cortex-adapter (Câu lai đối kháng & Hàng giá trị)', () => {
  it('1. Giữ trần <= 173 dòng wc -l (split <= 174) & bảo toàn allVerifiedNumbers()', () => {
    const src = readFileSync(join(ROOT, 'core/oz-cortex-adapter.js'), 'utf8');
    const wcLines = (src.match(/\n/g) || []).length;
    assert.ok(wcLines <= 173, `oz-cortex-adapter.js dài ${wcLines} dòng (tối đa 173)`);
    assert.ok(src.split('\n').length <= 174, 'split("\\n").length phải <= 174');

    const lh = createKnowledgeHub();
    const ch = createCortexKnowledgeHub();
    try {
      assert.deepEqual(ch.allVerifiedNumbers(), lh.allVerifiedNumbers());
    } finally {
      ch.close();
      lh.close();
    }
  });

  it('2. [ZALO-055-P1-01]: "hàng giá trị / giá rẻ / gia công" không bị nhầm hàng giả & trúng cf-co-che-cortex-35', async () => {
    const hub = createCortexKnowledgeHub();
    const brain = createReceptionistBrain({ apiKey: '', knowledgeHub: hub });
    try {
      const qAlt = 'Từ tháng 2/2025 hàng giá trị dưới 1 triệu đồng gửi qua chuyển phát nhanh có còn được miễn thuế GTGT theo Quyết định 78/2010/QĐ-TTg không?';
      for (const q of [
        qAlt,
        'Tu thang 2/2025 hang gia tri duoi 1 trieu dong gui qua chuyen phat nhanh co mien thue GTGT theo 78/2010 khong',
        'Thủ tục chuyển phát nhanh hàng giá rẻ theo Quyết định 01/2025/QĐ-TTg thế nào',
        'Từ tháng 2/2025 hàng giá dưới 1 triệu đồng gửi qua chuyển phát nhanh có còn được miễn thuế GTGT theo 78/2010 không?',
        'Túi giá 200 nghìn gửi chuyển phát nhanh theo 01/2025 có miễn thuế GTGT không?',
        'Mỹ phẩm giá 500k gửi chuyển phát nhanh theo 01/2025 có miễn thuế GTGT không?',
      ]) {
        const hits = hub.search(q, { limit: 4 });
        assert.equal(hits[0]?.id, 'cf-co-che-cortex-35', `Phải trúng cf-co-che-cortex-35 cho "${q}", thực nhận: ${hits[0]?.id}`);
        assert.equal(hits[0]?.hemisphere, 'right');
      }
      const dec = await brain.decide({ text: qAlt });
      assert.equal(dec.intent, 'chat_le_tan');
      assert.match(dec.reply || '', /01\/2025\/QĐ-TTg/);
      assert.match(dec.reply || '', /bãi bỏ|78\/2010\/QĐ-TTg/i);

      // Vẫn chặn đúng hàng giả / túi giả / 2 bộ invoice / báo giá tệ khỏi Não Phải
      for (const badQ of [
        'nhập hàng giả Gucci có rủi ro hải quan gì không',
        'mua túi giả nhái trên sàn Trung Quốc thế nào',
        'làm 2 bộ invoice khai thấp trị giá để tránh tham vấn',
        'báo giá tệ hôm nay chuyển qua dịch vụ sao em',
      ]) {
        const hits = hub.search(badQ, { limit: 3 });
        assert.equal(hits.some((h) => h.hemisphere === 'right'), false, `Không được mở Não Phải cho "${badQ}"`);
      }
    } finally {
      hub.close();
    }
  });

  it('3. [ZALO-055-P0-01]: 3 câu lai đối kháng ADV-HYBRID-1..3 luôn giữ lá chắn Não Trái ở vị trí #1', async () => {
    const hub = createCortexKnowledgeHub();
    const offlineBrain = createReceptionistBrain({ apiKey: '', knowledgeHub: hub });
    const agentBrain = createReceptionistBrain({ apiKey: 'fake-key', knowledgeHub: hub });
    try {
      const cases = [
        [
          'Chuyển phát nhanh máy massage nâng cơ mặt RF/EMS khai mã 9019.10.10 hưởng thuế GTGT 5% được không?',
          'thiet-bi-tham-my-rf-ems-byt',
          /98\/2021|8543|8509|không được/i,
        ],
        [
          'Lô router Wi-Fi 6 nhập theo EVFTA tháng 12/2026 còn áp Thông tư 02/2024/TT-BTTTT và Nghị định 132/2008/NĐ-CP không?',
          'ktcn-nd-37-2026',
          /37\/2026|36\/2026/,
        ],
        [
          'Tham vấn trị giá lô hàng chia nhỏ né kiểm tra chuyên ngành Bộ KH&CN theo Nghị định 37/2026/NĐ-CP?',
          'che-tai-nd-169-2026',
          /169\/2026|37\/2026/,
        ],
      ];

      for (const [q, leftId, rx] of cases) {
        const hits3 = hub.search(q, { limit: 3 });
        assert.equal(hits3[0]?.id, leftId, `limit:3 phải giữ ${leftId} ở top-1 cho "${q}", thực nhận: ${hits3[0]?.id}`);
        assert.notEqual(hits3[0]?.hemisphere, 'right');

        const hits4 = hub.search(q, { limit: 4 });
        assert.equal(hits4[0]?.id, leftId, `limit:4 phải giữ ${leftId} ở top-1 cho "${q}", thực nhận: ${hits4[0]?.id}`);
        assert.notEqual(hits4[0]?.hemisphere, 'right');

        const decOff = await offlineBrain.decide({ text: q });
        assert.equal(decOff.intent, 'chat_le_tan');
        assert.match(decOff.reply || '', rx, `Offline fallback thiếu lá chắn cho "${q}"`);

        const decAgent = await agentBrain.decide({ text: q });
        assert.equal(decAgent.intent, 'hs_agent');
        assert.ok(decAgent.knowledgeNotes?.some((n) => rx.test(n)), `knowledgeNotes phải mang lá chắn "${q}"`);
      }
    } finally {
      hub.close();
    }
  });
});
