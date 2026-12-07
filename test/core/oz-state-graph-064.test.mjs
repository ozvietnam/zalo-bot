// Kiểm thử TDD cho Spec 064 (Issue #376 Chặng 3): OZ StateGraph 7 nút, ChatGraphAdapter & Tech Radar.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createChatGraphAdapter } from '../../core/chat-graph-adapter.js';
import { MAX_CLARIFY_TURNS } from '../../core/oz-state-graph.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function makeMemStore() {
  const m = new Map();
  return {
    sessions: {
      get: (k) => m.get(k) || null,
      set: (k, v) => { m.set(k, v); },
    },
  };
}

describe('Spec 064: OZ StateGraph 7 nút & ChatGraphAdapter', () => {
  it('1. Ca 3 vòng chuẩn: Vòng 1 INTERRUPTED (hỏi kèm chênh MFN) -> Vòng 2 N2b+N5 song song -> Vòng 3 N2c đọc Checkpoint', async () => {
    const store = makeMemStore();
    let classifyCalls = 0, activeParallel = 0, maxParallel = 0;
    const adapter = createChatGraphAdapter({
      backend: 'oz-native',
      store,
      async classify({ text, facts }) {
        classifyCalls++;
        if (!facts.dien_ap_van && !/\b\d+v\b/i.test(text)) {
          return {
            itemName: 'Van điện từ',
            resolvedHs8: null,
            nextAction: {
              questions: [{
                factKey: 'dien_ap_van',
                question: 'Van dùng điện áp mấy V và thân đồng hay gang để em chốt đúng thuế ạ?',
                tacDongThue: 'MFN chênh 0% và 10%',
                batBuoc: true,
              }],
            },
            evidence: [],
          };
        }
        return { itemName: 'Van điện từ thân đồng 24V', resolvedHs8: '8481.80.99', nextAction: null, evidence: ['84818099'] };
      },
      mcp: {
        async callTool(name, args) {
          activeParallel++;
          maxParallel = Math.max(maxParallel, activeParallel);
          await new Promise((r) => setTimeout(r, 20));
          activeParallel--;
          if (name === 'tra_thue') return { ok: true, hsCode: args.maHs || '84818099', taxNkPreferential: 0, taxAcfta: 0, taxVat: 8 };
          if (name === 'tra_thu_tuc_nhap_khau') return { ok: true, hsCode: args.maHs || '84818099', giayPhep: ['Không thuộc danh mục giấy phép nhập khẩu đặc biệt'] };
          return { ok: true, hsCode: args.maHs || '84818099', canhBao: 'Hàng OEM không logo thương hiệu nổi tiếng' };
        },
      },
      freightAdapter: {
        async quote() {
          activeParallel++;
          maxParallel = Math.max(maxParallel, activeParallel);
          await new Promise((r) => setTimeout(r, 20));
          activeParallel--;
          return { totalVnd: 1_850_000, evidence: [1_850_000] };
        },
      },
    });

    const t1 = await adapter.runTurn({ threadId: 'th-van-064', userMessage: 'Van điện từ nhập Trung Quốc thuế mấy % em ơi? Gọi 0912345678', channel: 'webchat' });
    assert.equal(t1.status, 'INTERRUPTED');
    assert.equal(t1.waitingFacts[0].factKey, 'dien_ap_van');
    assert.match(t1.replyText, /MFN chênh 0% và 10%/);
    assert.doesNotMatch(t1.replyText, /0912345678/);

    const t2 = await adapter.runTurn({ threadId: 'th-van-064', userMessage: '24V thân đồng lắp cho máy nén khí 20kg', channel: 'webchat' });
    assert.equal(t2.status, 'COMPLETED');
    assert.equal(t2.resolvedHs8, '8481.80.99');
    assert.ok(maxParallel >= 2, `N5 phải quạt song song Promise.all (maxParallel=${maxParallel})`);
    assert.match(t2.replyText, /8481\.80\.99/);
    assert.match(t2.replyText, /tham khảo/i);

    const beforeV3 = classifyCalls;
    const t3 = await adapter.runTurn({ threadId: 'th-van-064', userMessage: 'Có C/O form E thì thuế giảm còn bao nhiêu?', channel: 'webchat' });
    assert.equal(t3.status, 'COMPLETED');
    assert.equal(t3.resolvedHs8, '8481.80.99');
    assert.equal(classifyCalls, beforeV3, 'N2c phải đi đường nhanh đọc Checkpoint 0 gọi classify lại');
    assert.match(t3.replyText, /Form E.*0%|0%/i);
  });

  it('2. Trần cứng MAX_CLARIFY_TURNS = 2: quá 2 vòng hỏi vẫn thiếu -> cấm hỏi vòng 3, HANDOFF & trả dải an toàn', async () => {
    assert.equal(MAX_CLARIFY_TURNS, 2);
    const handoffs = [];
    const adapter = createChatGraphAdapter({
      backend: 'oz-native',
      store: makeMemStore(),
      classify: async ({ facts }) => ({
        itemName: 'Cụm van công nghiệp',
        resolvedHs8: null,
        candidateRange: { hsHints: ['8481.80', '8481.40'], mfnMin: 0, mfnMax: 10 },
        nextAction: {
          questions: [
            !facts.ap_suat
              ? { factKey: 'ap_suat', question: 'Cho em xin áp suất làm việc của van ạ?', batBuoc: true }
              : (!facts.chat_lieu
                ? { factKey: 'chat_lieu', question: 'Thân van bằng chất liệu gì ạ?', batBuoc: true }
                : { factKey: 'duong_kinh', question: 'Đường kính danh nghĩa bao nhiêu mm ạ?', batBuoc: true }),
          ],
        },
      }),
      onHandoffLead: async (lead) => { handoffs.push(lead); },
    });

    const r1 = await adapter.runTurn({ threadId: 'th-cap-2', userMessage: 'Van công nghiệp thuế bao nhiêu?', channel: 'zalo' });
    assert.equal(r1.status, 'INTERRUPTED');
    const r2 = await adapter.runTurn({ threadId: 'th-cap-2', userMessage: 'Anh chưa cầm catalog ở đây', channel: 'zalo' });
    assert.equal(r2.status, 'INTERRUPTED');
    const r3 = await adapter.runTurn({ threadId: 'th-cap-2', userMessage: 'Vẫn chưa có thông số đâu em', channel: 'zalo' });
    assert.equal(r3.status, 'HANDOFF');
    assert.equal(r3.waitingFacts.length, 0);
    assert.match(r3.replyText, /0%–10%|\/ban-le-tan|chuyên viên/i);
    assert.equal(handoffs.length, 1);
  });

  it('3. ChatGraphAdapter & Tech Radar: cấm tuyệt đối Mastra, tuân thủ trần dòng & 0 từ cấm', () => {
    assert.throws(() => createChatGraphAdapter({ backend: 'mastra' }), /OZ_TECH_RADAR_FORBIDDEN_BACKEND/);
    assert.throws(() => createChatGraphAdapter({ backend: '@mastra/core' }), /OZ_TECH_RADAR_FORBIDDEN_BACKEND/);
    const radar = JSON.parse(readFileSync(join(ROOT, 'docs/tech-radar.json'), 'utf8'));
    const entry = radar.radarItems.find((x) => x.id === 'zalo-bot:oz-stategraph-3-tier-brain');
    assert.ok(entry, 'Phải có mục zalo-bot:oz-stategraph-3-tier-brain trong docs/tech-radar.json');
    assert.ok(entry.daBo.some((s) => /mastra/i.test(s)));

    for (const [rel, max] of [['core/oz-state-graph.js', 255], ['core/chat-graph-adapter.js', 115], ['core/ai-live-v2-helper.js', 195]]) {
      const s = readFileSync(join(ROOT, rel), 'utf8');
      assert.ok((s.match(/\n/g) || []).length <= max, `${rel} vượt trần ${max} dòng`);
      assert.equal(/\.(?:sendText|sendVoice)\(/.test(s), false);
      assert.equal(/(oz-gold|to-khai|tờ khai|ecus)/i.test(s), false);
    }
    assert.equal((readFileSync(join(ROOT, 'services/webchat-demo/neural-wiring.js'), 'utf8').match(/\n/g) || []).length, 199);
  });
});
