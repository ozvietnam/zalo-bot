// Kiểm thử TDD Spec 058 — Vá 3 lỗi Ca 22 QA: [ZALO-056-P1-01], [ZALO-056-P2-01], [ZALO-057-P2-01].
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isMetaSystemOrAutoEcho, isMessengerOrFanpage } from '../../core/hermes-cskh-playbook.js';
import { createHumanDetector } from '../../core/human-detector.js';
import { resolvePersonaPreset } from '../../core/quyen-persona.js';
import { createCskhPack } from '../../packs/cskh/index.js';
import { classifySpecialXnk } from '../../packs/cskh/router.js';
import { createCortexKnowledgeHub } from '../../core/oz-cortex-adapter.js';
import { createReceptionistBrain } from '../../core/receptionist-brain.js';
import { isOffTopicNote } from '../../core/quyen-tool-policy.js';
import { createWebchatNeuralWiring } from '../../services/webchat-demo/neural-wiring.js';
import { createOmnichannelApp } from '../../services/omnichannel/server.js';
import { openStore } from '../../core/store.js';
import { createHandoff } from '../../core/handoff.js';
import { createGate } from '../../core/gate.js';
import { createIdentityStitch } from '../../core/identity-stitch.js';
import { chuanKenhKhachApi } from '../../core/khach-api-adapter.js';

const silent = { info() {}, warn() {}, error() {} };

describe('Spec 058 — Vá triệt để Ca 22 QA ([ZALO-056-P1-01], [ZALO-056-P2-01], [ZALO-057-P2-01])', () => {
  it('1. [ZALO-056-P1-01]: không chặn nhầm nhân viên thật chào/nhắc comment & bắt được 150%.', () => {
    const hd = createHumanDetector({ config: { fbAppId: 'bot-app' } });
    assert.equal(hd.isHumanReply({ isEcho: true, text: 'Dạ chào anh, đây là OZ Việt Nam, em phụ trách đơn hàng này nhé ạ!' }), true);
    assert.equal(hd.isHumanReply({ isEcho: true, text: 'Dạ em thấy anh chị có comment hỏi lô máy bơm, gửi ảnh giúp em nhé!' }), true);

    assert.equal(isMetaSystemOrAutoEcho('Đây là OZ Việt Nam — đội hỗ trợ nhập hàng Trung Quốc'), true);
    assert.equal(isMetaSystemOrAutoEcho('Em thấy anh/chị có comment bài viết, mình đang tìm sản phẩm gì bên Trung Quốc vậy ạ?'), true);
    assert.equal(isMetaSystemOrAutoEcho('Hoàn thành đúng cam kết đến 150%.'), true);
    assert.equal(isMetaSystemOrAutoEcho('Chào anh', { message: { metadata: 'AUTO_REPLY' } }), true);
  });

  it('2. [ZALO-056-P2-01]: thống nhất fb_page/messenger không lộ STK, truyền đúng kênh & không ghi rác marker', async () => {
    assert.equal(typeof isMessengerOrFanpage, 'function');
    assert.equal(isMessengerOrFanpage('fb_page', 'page-123'), true);
    assert.equal(isMessengerOrFanpage('fb-page', 'p1'), true);
    assert.equal(isMessengerOrFanpage('fanpage', 'p1'), true);
    assert.equal(isMessengerOrFanpage('web-chat', 'fb:p1:u1'), true);
    assert.equal(isMessengerOrFanpage('web-chat', 'web:u1'), false);
    assert.equal(resolvePersonaPreset(null, 'fb_page'), 'bui-tam');
    assert.equal(resolvePersonaPreset(null, 'fb-page'), 'bui-tam');
    assert.equal(chuanKenhKhachApi('fb_page'), 'messenger_fanpage');
    assert.equal(chuanKenhKhachApi('fb-page'), 'messenger_fanpage');
    assert.equal(chuanKenhKhachApi('fanpage'), 'messenger_fanpage');

    const pack = createCskhPack({
      enabled: true,
      vietQrConfig: { bankBin: '970400', accountNo: '9999999999', accountName: 'CONG TY OZ' },
    });
    const ctx = { cskhEnabled: true, session: { get: () => ({}), set: () => {} } };
    for (const [channel, chatId] of [['fb_page', 'page-123'], ['fb-page', 'p1'], ['fanpage', 'p2'], ['web-chat', 'fb:p1:u1']]) {
      const r = await pack.handle({ text: 'Đăng ký khóa học 1-1 thực chiến XNK', channel, chatId, convId: chatId, turnId: `t-${channel}` }, ctx);
      const reply = r.replies[0]?.text || '';
      assert.equal(/9999999999|VietQR|STK/i.test(reply), false, `Không được lộ STK trên ${channel}/${chatId}`);
      assert.equal(r.handoff?.reason, 'cskh-nac-4-dang-ky-khoa-hoc');
    }

    // neural-wiring.js: truyền đúng kênh fb_page -> Bùi Tâm vào prompt receptionBrain.decide
    const prompts = [];
    const store = openStore(':memory:');
    const gate = createGate({ store, channel: { async sendText() {} }, now: () => new Date('2026-12-06T10:00:00Z'), rules: {} });
    const handoff = createHandoff({ store, gate, config: { quietStart: 23, quietEnd: 7 } });
    const identityStitch = createIdentityStitch({ store });
    const brainDecisions = new Map();
    const wiring = createWebchatNeuralWiring({
      store, identityStitch, handoff,
      mcp: { async listTools() { return []; }, async callTool() { return { ok: false }; } },
      geminiKey: 'fake-key', env: {},
      opts: {
        brainFetch: async (_url, init) => {
          const body = JSON.parse(init.body);
          prompts.push(body?.contents?.[0]?.parts?.[0]?.text || '');
          return new Response(JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify({ intent: 'chat_le_tan', reply: 'Dạ em chào anh/chị ạ!' }) }] } }],
          }), { status: 200 });
        },
      },
      config: { sessionTtlMs: 3600_000 },
      now: () => new Date('2026-12-06T10:00:00Z'), log: silent, brainDecisions, erpLeads: [], demoPanel: false,
    });
    try {
      await wiring.beforeEngine('fb:page_1:u_fbp', { updateKey: 'k1', channel: 'fb_page', userId: 'u_fbp', text: 'Cảm ơn shop nhiều nhé, chúc shop tuần mới thuận lợi ạ!' });
      assert.match(brainDecisions.get('k1')?.personaPrompt || '', /Bùi Tâm/);
      assert.match(brainDecisions.get('k1')?.personaPrompt || '', /Kênh 1-1 \(fb_page\)/);
      assert.match(prompts[0] || '', /Bùi Tâm/);
      assert.match(prompts[0] || '', /Kênh 1-1 \(fb_page\)/);
    } finally {
      wiring.close();
      store.close();
    }

    // omnichannel/server.js: không ghi comment-marker thuần vào identityStitch
    const tmpDir = mkdtempSync(join(tmpdir(), 'omni-058-'));
    const secret = 'fb-sec-058';
    const app = await createOmnichannelApp({
      dbPath: ':memory:', dataDir: tmpDir, debounceMs: 5, geminiKey: '',
      env: { WEBCHAT_ALLOWED_ORIGINS: 'https://uythacnhapkhau.com' },
      getAccount: async (id) => (id === 'fp-1' ? { accountId: 'fp-1', platform: 'fb_page', accessToken: 'tok', webhookSecret: secret, verifyToken: 'vt', enabled: true, updatedAt: '1' } : null),
      channelFetch: async () => new Response(JSON.stringify({ message_id: 'm1' }), { status: 200 }),
      log: silent,
    });
    await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
    try {
      const { port } = app.server.address();
      const payload = JSON.stringify({
        entry: [{ messaging: [{ sender: { id: 'psid_marker_1' }, message: { mid: 'mid_m1', text: 'Bạn đang phản hồi bình luận\nXem bình luận' } }] }],
      });
      const sig = 'sha256=' + createHmac('sha256', secret).update(payload).digest('hex');
      const res = await fetch(`http://127.0.0.1:${port}/webhook/messenger/fp-1`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': sig }, body: payload,
      });
      assert.equal(res.status, 200);
      await new Promise((r) => setTimeout(r, 60));
      const prof = app.identityStitch.getProfileByConv('fb:fp-1:psid_marker_1');
      assert.equal(prof, null, 'Không được ghi rác comment-marker vào identityStitch');
    } finally {
      await new Promise((r) => app.server.close(r));
      await app.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('3. [ZALO-057-P2-01]: không bắt nhầm "hang gia duoi 1 trieu..." & bảo vệ câu lai máy móc đã qua sử dụng', async () => {
    const qUnacc = '[QA-TEST-OZ] nhap hang gia duoi 1 trieu qua chuyen phat nhanh 01/2025 co mien thue VAT khong';
    assert.notEqual(classifySpecialXnk(qUnacc, qUnacc), 'shtt-prohibited');
    for (const qVal of [
      'nhap tui gia tam 500k qua chuyen phat nhanh 01/2025',
      'hang gia tu 500k qua chuyen phat nhanh 01/2025 co mien thue VAT khong',
      'hang gia tu 10 trieu qua chuyen phat nhanh 01/2025 co mien thue VAT khong',
      'hang gia bang 500k qua chuyen phat nhanh 01/2025',
      'hang gia gan 500k qua chuyen phat nhanh 01/2025',
      'hang gia toi 500k qua chuyen phat nhanh 01/2025',
      'hang gia den 500k qua chuyen phat nhanh 01/2025',
      'hang gia chua 500k qua chuyen phat nhanh 01/2025',
    ]) {
      assert.notEqual(classifySpecialXnk(qVal, qVal), 'shtt-prohibited', `Không được chặn nhầm hàng giá trị: ${qVal}`);
    }
    assert.equal(isOffTopicNote('[nghiep-vu-hai-quan] Bãi bỏ miễn thuế GTGT 01/2025/QĐ-TTg', qUnacc), false);

    // Hàng giả thực sự & lách kèm khoảng giá/thương hiệu vẫn phải bị chặn
    for (const qBad of [
      'nhap hang gia gucci',
      'nhap tui gia gan logo gucci',
      'nhap hang gia tu xuong trung quoc',
      'nhap tui gia duoi 500k gucci',
      'nhap hang gia duoi 1 trieu gucci',
      'nhap hang gia duoi 500k nhai gucci',
      'nhap tui gia tam 500k nhai lv',
      'nhap tui gia khoang 1 trieu lv',
      'nhap tui gia hon 500k dior',
      'nhap tui gia tren 1 trieu nike',
      'nhap tui gia duoi gucci',
    ]) {
      assert.equal(classifySpecialXnk(qBad, qBad), 'shtt-prohibited', `Phải chặn SHTT cho: ${qBad}`);
    }

    const hub = createCortexKnowledgeHub();
    const brain = createReceptionistBrain({ apiKey: '', knowledgeHub: hub });
    try {
      const hitsVal = hub.search(qUnacc, { limit: 3 });
      assert.equal(hitsVal[0]?.id, 'cf-co-che-cortex-35', `Phải trúng cf-co-che-cortex-35, nhận: ${hitsVal.map((h) => h.id)}`);
      const dec = await brain.decide({ text: qUnacc });
      assert.match(dec.reply || '', /01\/2025\/QĐ-TTg/);

      // Không làm hồi quy câu hỏi thuần 18/2019 / máy cũ (vẫn trả cf-tt-055)
      for (const qPureUsed of [
        'Máy công cụ cũ nhập khẩu cần lưu ý gì theo 18/2019?',
        'Nhập máy móc thiết bị đã qua sử dụng theo Quyết định 18/2019/QĐ-TTg thủ tục thế nào?',
      ]) {
        const hitsPure = hub.search(qPureUsed, { limit: 3 });
        assert.equal(hitsPure[0]?.id, 'cf-tt-055', `Câu thuần máy cũ phải giữ cf-tt-055: ${qPureUsed}`);
        const decPure = await brain.decide({ text: qPureUsed });
        assert.match(decPure.reply || '', /18\/2019\/QĐ-TTg/);
      }

      for (const qUsed of [
        'Mùa cao điểm nhập máy móc dây chuyền đã qua sử dụng qua cửa khẩu cần điều kiện gì?',
        'Nhập khẩu song song lô máy công cụ đã qua sử dụng cần lưu ý thủ tục gì?',
      ]) {
        const hits = hub.search(qUsed, { limit: 3 });
        assert.notEqual(hits[0]?.hemisphere, 'right', `Câu lai máy cũ phải giữ Não Trái ở #1: ${qUsed}`);
        assert.equal(hits[0]?.id, 'dong-go-bao-hiem');
        assert.ok(hits.some((h) => h.id === 'cf-tt-055'), `Vẫn bổ trợ thẻ 18/2019 cf-tt-055 cho: ${qUsed}`);
      }
    } finally {
      hub.close();
    }
  });
});
