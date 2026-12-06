// Kiểm thử TDD Spec 056 — Tổng hợp & Kế thừa Bùi Tâm, Fanpage fange (v1.45), Hermes CSKH & 8 thẻ cf-hm-201-01..08.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BUI_TAM_PERSONA,
  BUI_TAM_STYLE_RULES,
  ICON_ACK_REPLY,
  FORBIDDEN_CSKH_QUESTION_RE,
  isMetaSystemOrAutoEcho,
  isMetaCommentMarkerOnly,
  stripMetaCommentMarkers,
  isIconOrStickerOnly,
  nhanDienChanDungKhach,
  nhanDienPhanDoi,
} from '../../core/hermes-cskh-playbook.js';
import { QUYEN_PERSONA, PERSONA_PRESETS, resolvePersonaPreset, validatePersona, buildQuyenSystemHeader } from '../../core/quyen-persona.js';
import { createHumanDetector } from '../../core/human-detector.js';
import { createChannel as createMessengerChannel } from '../../channels/messenger.js';
import { createCskhPack } from '../../packs/cskh/index.js';
import { chamDiemPhanLan, buildAgentBriefingCard, formatBriefingCardPrompt, estimateTokens } from '../../core/triage-router.js';
import { createCortexKnowledgeHub, loadSanitizedCortex } from '../../core/oz-cortex-adapter.js';
import { createReceptionistBrain } from '../../core/receptionist-brain.js';
import { verifyGroundedReply } from '../../core/quyen-tool-policy.js';
import { DEFAULT_COMPANY_PHONES } from '../../core/sdt.js';
import { extractMoney } from '../../core/text.js';

const ROOT = join(import.meta.dirname, '..', '..');
const countLines = (rel) => readFileSync(join(ROOT, rel), 'utf8').split('\n').length - (readFileSync(join(ROOT, rel), 'utf8').endsWith('\n') ? 1 : 0);

describe('Spec 056 — Kế thừa Bùi Tâm, Fanpage fange & Hermes 201', () => {
  it('1. Điều VI & IX: kiểm trần dòng tất cả tệp chạm & BUI_TAM_PERSONA hợp chuẩn OZCharacterSchema', () => {
    for (const [rel, max] of [
      ['core/hermes-cskh-playbook.js', 179],
      ['core/quyen-persona.js', 160],
      ['core/human-detector.js', 110],
      ['channels/messenger.js', 295],
      ['packs/cskh/index.js', 260],
      ['packs/cskh/router.js', 218],
      ['core/receptionist-brain.js', 258],
      ['core/triage-router.js', 239],
      ['core/oz-cortex-adapter.js', 173],
      ['services/omnichannel/server.js', 295],
    ]) {
      const n = countLines(rel);
      assert.ok(n <= max, `${rel} dài ${n} dòng > trần ${max}`);
      const src = readFileSync(join(ROOT, rel), 'utf8');
      assert.equal(/\b192\.168\.\d+\.\d+\b/.test(src), false, `${rel} rò IP nội bộ`);
    }
    assert.equal(countLines('services/webchat-demo/neural-wiring.js'), 199);

    assert.equal(validatePersona(BUI_TAM_PERSONA).ok, true);
    assert.equal(PERSONA_PRESETS.quyen, QUYEN_PERSONA);
    assert.equal(PERSONA_PRESETS['bui-tam'], BUI_TAM_PERSONA);
    assert.equal(resolvePersonaPreset(null, 'kenh11'), 'quyen');
    assert.equal(resolvePersonaPreset(null, 'messenger'), 'bui-tam');
    assert.equal(resolvePersonaPreset({ persona: { preset: 'bui-tam' } }, 'kenh11'), 'bui-tam');

    const quyenHeader = buildQuyenSystemHeader({ channel: 'kenh11' });
    assert.match(quyenHeader, /Quyên \(Lễ tân OZ\)/);
    assert.doesNotMatch(quyenHeader, /Bùi Tâm/);

    const btHeader = buildQuyenSystemHeader({ channel: 'messenger' });
    assert.match(btHeader, /Bùi Tâm/);
    assert.ok(btHeader.includes('dùng hay bán'));
    assert.ok(BUI_TAM_STYLE_RULES.includes('Fanpage Messenger'));
  });

  it('2. Luật Fanpage fange: chống PHÒNG-NGƯỜI-GIẢ, ĐẾM=0 ⇒ IM & cửa sổ 24 giờ Meta', async () => {
    const detector = createHumanDetector({ config: { fbAppId: 'bot-app' } });
    assert.equal(detector.isHumanReply({ isEcho: true, appId: 'other', text: 'Bạn đang phản hồi bình luận của khách hàng.' }), false);
    assert.equal(detector.isHumanReply({ isEcho: true, appId: 'other', text: 'You are responding to a user comment' }), false);
    assert.equal(detector.isHumanReply({ isEcho: true, appId: 'other', text: 'Đây là OZ Việt Nam — đội hỗ trợ nhập hàng Trung Quốc' }), false);
    assert.equal(detector.isHumanReply({ isEcho: true, appId: 'other', raw: { message: { metadata: 'AUTO_REPLY' } }, text: 'Chào anh/chị' }), false);
    assert.equal(detector.isHumanReply({ isEcho: true, appId: 'other', text: 'Chờ em kiểm tra kho báo giá anh ngay nhé' }), true);

    assert.equal(isMetaSystemOrAutoEcho('Facebook tạo đoạn chat này vì khách đã bình luận về bài viết của bạn.'), true);
    assert.equal(isMetaCommentMarkerOnly('Bạn đang phản hồi bình luận\nXem bình luận'), true);
    assert.equal(isMetaCommentMarkerOnly('Bạn đang phản hồi bình luận\nBáo giá 50kg về HN'), false);
    assert.equal(stripMetaCommentMarkers('Bạn đang phản hồi bình luận\nBáo giá 50kg về HN'), 'Báo giá 50kg về HN');

    const ch = createMessengerChannel({
      pageToken: 'secret-tok',
      fetchImpl: async () => new Response(JSON.stringify({
        error: { message: 'This message is sent outside of allowed window.', code: 10, error_subcode: 2018278 },
      }), { status: 400 }),
    });
    const parsedMarker = ch.parse({
      entry: [{ messaging: [{ sender: { id: 'psid-1' }, message: { mid: 'm-1', text: 'Facebook tạo đoạn chat này vì khách đã bình luận về bài viết của bạn.' } }] }],
    });
    assert.equal(parsedMarker.isCommentMarker, true);
    await assert.rejects(() => ch.deliver('psid-1', 'Xin chào'), (err) => err.outside24hWindow === true && err.tamThoi === false);
  });

  it('3. CSKH Fanpage: IM với comment-marker, đáp ấm 👍/[nhãn dán], không đẩy STK ngân hàng trực tiếp lên Page', async () => {
    const pack = createCskhPack({ enabled: true });
    const ctx = { cskhEnabled: true, session: { get: () => ({}), set: () => {} } };

    assert.equal(pack.match({ text: 'Bạn đang phản hồi bình luận', isCommentMarker: true }, ctx), true);
    const rMarker = await pack.handle({ convId: 'fb:p1:u1', chatId: 'fb:p1:u1', channel: 'messenger', text: 'Bạn đang phản hồi bình luận', isCommentMarker: true }, ctx);
    assert.deepEqual(rMarker.replies, []);

    assert.equal(isIconOrStickerOnly('👍'), true);
    assert.equal(isIconOrStickerOnly('[nhãn dán]'), true);
    assert.equal(isIconOrStickerOnly('!!!!!!!!!!!!!!!!!!!!'), false);
    const rIcon = await pack.handle({ convId: 'fb:p1:u1', chatId: 'fb:p1:u1', channel: 'messenger', text: '👍' }, ctx);
    assert.equal(rIcon.replies[0]?.text, ICON_ACK_REPLY);

    const rMixed = await pack.handle({ convId: 'fb:p1:u2', chatId: 'fb:p1:u2', channel: 'messenger', text: 'Bạn đang phản hồi bình luận\nTôi muốn nạp điểm 500k' }, ctx);
    assert.equal(rMixed.handoff?.reason, 'cskh-nac-4-dang-ky-khoa-hoc');
    assert.equal(/STK|VietQR/i.test(rMixed.replies[0]?.text || ''), false);
    assert.match(rMixed.replies[0]?.text || '', /500\.000/);

    const rWeb = await pack.handle({ convId: 'web:u2', chatId: 'web:u2', channel: 'web-chat', text: 'Tôi muốn nạp điểm 500k' }, ctx);
    assert.match(rWeb.replies[0]?.text || '', /500\.000/);
  });

  it('4. Hermes Triage & BriefingCard: nhận diện thụ động chân dung, đồng điệu phản đối & lọc câu hỏi cấm', () => {
    assert.equal(nhanDienChanDungKhach('Anh nhập lô máy về bán sỉ và xuất VAT công ty'), 'DN_BAN');
    assert.equal(nhanDienChanDungKhach('Mình mua 1 chiếc dùng gia đình thôi'), 'CA_NHAN');
    assert.equal(nhanDienChanDungKhach('Báo cước 50kg về Hà Nội'), 'CHUA_RO');
    assert.equal(nhanDienPhanDoi('Sao giá cao thế em, sợ lỗ lắm')?.loai, 'CHE_DAT');
    assert.equal(nhanDienPhanDoi('Sợ sai mẫu hàng kém lắm')?.loai, 'SO_SAI_MAU');
    assert.equal(nhanDienPhanDoi('bớt xạo đi, sao hỏi lại thế')?.loai, 'TIEU_CUC_MO_HO');
    assert.equal(FORBIDDEN_CSKH_QUESTION_RE.test('anh mua dung hay ban vay'), true);

    const triage = chamDiemPhanLan({ text: 'Báo cước vận chuyển lô 500kg nhập về bán sỉ từ Quảng Châu về Hà Nội nhưng sao cước cao thế em?' });
    assert.equal(triage.lane, 'VIP_CHOT_NONG');
    assert.equal(triage.chanDung, 'DN_BAN');
    assert.equal(triage.phanDoi?.loai, 'CHE_DAT');

    const card = buildAgentBriefingCard({
      convId: 'fb:p1:u9',
      triage,
      khachNguCanh: {
        briefingCard: {
          next_best_questions: [
            'Anh mua dùng hay bán ạ?',
            'Ngân sách của anh tầm bao nhiêu ạ?',
            'Anh/chị cho em xin số điện thoại để chuyên viên bên em gửi báo giá chi tiết nhé ạ?',
          ],
        },
      },
    });
    assert.ok(estimateTokens(JSON.stringify(card)) <= 800);
    assert.equal(card.next_best_questions.some((q) => FORBIDDEN_CSKH_QUESTION_RE.test(q)), false);
    const promptBlock = formatBriefingCardPrompt(card);
    assert.match(promptBlock, /Chân dung: DN_BAN/);
    assert.match(promptBlock, /Đồng điệu:/);
  });

  it('5. Cortex 190 thẻ (8 thẻ cf-hm-201-01..08): 0 CJK, 0 tiền rò, truy vấn tự nhiên + offlineFallback 👍', async () => {
    const cards = loadSanitizedCortex();
    assert.equal(cards.length, 190);
    const ids = new Set(cards.map((c) => c.id));
    const cjkRe = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/;
    for (let i = 1; i <= 8; i++) {
      const id = `cf-hm-201-0${i}`;
      assert.equal(ids.has(id), true, `Thiếu ${id}`);
    }
    for (const c of cards) {
      assert.equal(cjkRe.test(JSON.stringify(c)), false, `${c.id} chứa CJK`);
      assert.deepEqual(extractMoney(`${c.tieuDe} ${c.noiDung}`), [], `${c.id} lọt số tiền`);
      assert.equal(verifyGroundedReply(`Dạ về ${c.tieuDe}: ${c.noiDung}`, { evidence: [c.noiDung], companyPhones: DEFAULT_COMPANY_PHONES }).ok, true);
    }

    const hub = createCortexKnowledgeHub();
    const brain = createReceptionistBrain({ apiKey: '', knowledgeHub: hub });
    try {
      const iconDec = await brain.decide({ text: '👍', channel: 'messenger' });
      assert.equal(iconDec.intent, 'chat_le_tan');
      assert.equal(iconDec.reply, ICON_ACK_REPLY);
      assert.match(iconDec.personaPrompt || '', /Bùi Tâm/);

      for (const [q, expectedId] of [
        ['Cảnh giác bẫy giá đặt cọc giữ đơn trên sàn 1688 Trung Quốc khi mua máy móc', 'cf-hm-201-01'],
        ['Mô tả màu ánh inox hoặc tấm phủ inox có phải thép không gỉ nguyên chất khi áp mã HS', 'cf-hm-201-02'],
        ['Phân biệt năng suất đầu ra mỗi giờ và công suất điện tiêu thụ máy móc khi tra HS', 'cf-hm-201-03'],
        ['Bốn đợt cao điểm hàng Trung Quốc dễ ùn cửa khẩu và thiếu vỏ container là khi nào', 'cf-hm-201-05'],
        ['Khách hỏi mua lẻ một chiếc có hỗ trợ vận chuyển và chi phí đơn lẻ thế nào', 'cf-hm-201-06'],
      ]) {
        const hits = hub.search(q, { limit: 3 });
        assert.equal(hits[0]?.id, expectedId, `Phải trúng ${expectedId} cho "${q}", thực nhận: ${hits[0]?.id}`);
      }
    } finally {
      hub.close();
    }
  });
});
