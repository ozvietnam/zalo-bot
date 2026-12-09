// Kiểm thử TDD (Đỏ-trước) cho Spec 070: Khớp 1-1 streamDeltas: true & luồng 4 pha NDJSON với ai-live PR #626.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWebchatDemoApp } from '../../services/webchat-demo/server.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const jsonRes = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('Spec 070: Khớp 4 pha NDJSON streamDeltas: true với ai-live', () => {
  it('1. streamDeltas: true phát đủ reflex -> progress -> delta (tách câu + displayOnly + chuanHoaCauDoc) -> final và turnId thuần chữ', async (t) => {
    let step = 0;
    const app = await createWebchatDemoApp({
      port: 0,
      dataDir: ':memory:',
      demoPanel: true,
      aiLiveKey: 'live-070-key',
      geminiKey: 'fake-gem-070',
      brainFetch: async () => jsonRes({ candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify({ intent: 'hs_agent', reply: 'Đang kiểm tra' }) }] } }] }),
      agentFetch: async () => {
        step++;
        if (step === 1) {
          return jsonRes({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'tra_thue', args: { maHs: '84137090' } } }] } }] });
        }
        return jsonRes({
          candidates: [{
            content: {
              role: 'model',
              parts: [{
                text: 'Dạ mã HS 8413.70.90 có thuế nhập khẩu ưu đãi 0%, Form E 0%, VAT 8% anh nhé. Ngoài ra cần kiểm tra kỹ nhãn mác hàng hóa khi nhập khẩu về cảng và chuẩn bị đầy đủ chứng từ xuất xứ cùng hợp đồng thương mại bản gốc để làm thủ tục thông quan chính ngạch thuận lợi nhất ạ.',
              }],
            },
          }],
        });
      },
      mcp: {
        async listTools() {
          return [{ name: 'tim_ma_hs' }, { name: 'tra_thue' }, { name: 'tra_thu_tuc_nhap_khau' }, { name: 'tra_chu_giai' }];
        },
        async callTool(name) {
          if (name === 'tra_thue') return { ok: true, data: { hsCode: '84137090', taxNkPreferential: 0, taxVat: 8 } };
          return { ok: true };
        },
      },
    });
    t.after(() => app.close());
    await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${app.server.address().port}`;

    // 1a) Gửi kèm streamDeltas: true và bỏ trống turnId -> phải phát 4 pha & turnId dạng luot-<10 chữ>
    const res4 = await fetch(`${base}/api/brain/ai-live-v2`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer live-070-key' },
      body: JSON.stringify({ hopDong: 'ai-live-v2', kenh: 'live', cauHoi: 'Mã 84137090 thuế thế nào em?', phienKey: 'p-070-4pha', streamDeltas: true }),
    });
    const frames4 = (await res4.text()).trim().split('\n').map((l) => JSON.parse(l));
    const phases4 = frames4.map((x) => x.phase);
    assert.equal(phases4[0], 'reflex');
    assert.ok(phases4.includes('progress'), `Thiếu pha progress: ${phases4.join(',')}`);
    const deltas = frames4.filter((x) => x.phase === 'delta');
    assert.ok(deltas.length >= 2, `Phải tách thành >= 2 delta theo câu (đo=${deltas.length})`);
    assert.equal(phases4.at(-1), 'final');

    const rx = frames4[0];
    assert.match(rx.turnId, /^luot-[a-z]{10}$/, `turnId mặc định phải thuần chữ không chứa >=8 số: ${rx.turnId}`);
    assert.equal(deltas[0].displayOnly, false);
    assert.match(deltas[0].speechText, /tám bốn một ba/, `speechText delta[0] phải chuẩn hóa đọc HS: ${deltas[0].speechText}`);
    const overBudget = deltas.find((d) => d.displayOnly === true);
    assert.ok(overBudget, 'Câu vượt quá 45 chữ phải được đánh dấu displayOnly: true');
    assert.equal(overBudget.speechText, '', 'Delta displayOnly: true phải giữ speechText rỗng để ai-live không đọc TTS quá trần');

    // 1b) Gửi lại cùng endpoint nhưng KHÔNG truyền streamDeltas -> giữ nguyên 2 pha [reflex, final]
    step = 0;
    const res2 = await fetch(`${base}/api/brain/ai-live-v2`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer live-070-key' },
      body: JSON.stringify({ hopDong: 'ai-live-v2', turnId: 'luot-customtest', kenh: 'live', cauHoi: 'Mã 84137090 thuế sao em?', phienKey: 'p-070-2pha' }),
    });
    const frames2 = (await res2.text()).trim().split('\n').map((l) => JSON.parse(l));
    assert.deepEqual(frames2.map((x) => x.phase), ['reflex', 'final']);
    assert.equal(frames2[0].turnId, 'luot-customtest');
  });

  it('2. Giữ nguyên trần dòng core/ai-live-v2-helper.js <= 195, core/ai-live-bridge.js <= 255 & neural-wiring.js === 199', () => {
    const count = (rel) => (readFileSync(join(ROOT, rel), 'utf8').match(/\n/g) || []).length;
    assert.ok(count('core/ai-live-v2-helper.js') <= 195, `ai-live-v2-helper.js=${count('core/ai-live-v2-helper.js')}`);
    assert.ok(count('core/ai-live-bridge.js') <= 255, `ai-live-bridge.js=${count('core/ai-live-bridge.js')}`);
    assert.equal(count('services/webchat-demo/neural-wiring.js'), 199);
  });
});
