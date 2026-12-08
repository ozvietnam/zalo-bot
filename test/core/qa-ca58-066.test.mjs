import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHmac } from 'node:crypto';
import { openStore } from '../../core/store.js';
import { createGate } from '../../core/gate.js';
import { createHandoff } from '../../core/handoff.js';
import { createIdentityStitch } from '../../core/identity-stitch.js';
import { createAttributionStore } from '../../core/attribution-store.js';
import { createLongTermMemory } from '../../core/long-term-memory.js';
import { createKhachApiAdapter, createKhachOutboxWebhookHandler, loaiTruongCamErp } from '../../core/khach-api-adapter.js';
import { createReceptionistBrain } from '../../core/receptionist-brain.js';
import { createOzStateGraph } from '../../core/oz-state-graph.js';
import { renderPhanLoaiGiongQuyen } from '../../packs/hs/giong-quyen.js';
import { compressLiveSpeech } from '../../core/ai-live-v2-helper.js';

const NOW_ISO = '2026-12-09T01:00:00.000Z';

test('[ZALO-065-P1-01] /xoa-du-lieu xoá sạch LTM > 20 audit, identityStitch, attribution và sessions', async () => {
  const store = openStore(':memory:');
  const sent = [];
  const channel = { async sendText(chatId, text) { sent.push({ chatId, text }); return { messageId: `m-${sent.length}` }; } };
  const gate = createGate({ store, channel, now: () => new Date(NOW_ISO) });
  const handoff = createHandoff({
    store, gate,
    config: { staffChatId: 'g1', staffUsers: new Set(['staff1']), bannedPatterns: [], botNames: ['Bot OZ'] },
    now: () => new Date(NOW_ISO),
  });
  const stitch = createIdentityStitch({ store });
  const attribution = createAttributionStore({ store });
  const ltm = createLongTermMemory({ store, identityStitch: stitch });

  const cid = 'zalo:user_erase_1';
  store.chats.upsertSeen(cid, 'private', 'Anh An', NOW_ISO);
  store.convs.upsertSeen(cid, cid, 'u1', 'Anh An', NOW_ISO);
  store.messages.add({
    conv_id: cid, chat_id: cid, speaker: 'khach', text: 'Nhập máy CNC', at: '2026-12-09T00:00:00.000Z',
  });
  store.customers.upsert(cid, { chat_id: cid, display_name: 'Anh An', interests: [{ mon: 'máy CNC', hs: '84571000', at: NOW_ISO }] }, NOW_ISO);
  store.sessions.set(cid, { step: 'active', last: { tenHang: 'máy CNC', maHs: '84571000' } }, NOW_ISO);
  store.sessions.set(`graph:${cid}`, { resolvedHs8: '84571000' }, NOW_ISO);
  store.sessions.set(`ailive:${cid}`, { stage: 'waiting' }, NOW_ISO);

  stitch.observeTurn({ convId: cid, channel: 'zalo-bot', text: '0912345678', phoneVerified: true, displayName: 'Anh An' });
  attribution.recordTouch({ convId: cid, channel: 'web-chat', attribution: { utm_source: 'ads-google', gclid: '123' } });
  ltm.finishTurn({
    chatId: cid,
    merged: { channel: 'zalo-bot', text: 'Tra mã HS máy CNC 84571000 tuyến Quảng Châu về Hải Phòng' },
  });
  assert.ok(ltm.recall(cid)?.summaryText.includes('CNC'));

  const cmdRes = await handoff.command({
    turnId: 't_erase', chatId: 'g1', userId: 'staff1', userName: 'Staff',
    text: `/xoa-du-lieu ${cid}`,
  });
  assert.equal(cmdRes.ok, true);

  // Chèn 25 audit khác vào cùng nhóm g1 để đẩy record erase vượt quá cửa sổ LIMIT 20 cũ
  for (let i = 0; i < 25; i += 1) {
    store.audit.add({
      at: `2026-12-09T02:${String(i).padStart(2, '0')}:00.000Z`,
      turn_id: `t_${i}`, conv_id: 'other_conv', chat_id: 'g1', type: 'note', data: { i },
    });
  }

  assert.equal(ltm.recall(cid), null, 'LTM phải trống vĩnh viễn sau /xoa-du-lieu dù > 20 audit nhóm');
  assert.equal(stitch.getProfileByConv(cid), null, 'identityStitch phải xoá sạch sau /xoa-du-lieu');
  assert.equal(attribution.getByConv(cid), null, 'attributionStore phải xoá sạch sau /xoa-du-lieu');
  assert.deepEqual(store.sessions.get(cid, 999999, NOW_ISO), {});
  assert.deepEqual(store.sessions.get(`graph:${cid}`, 999999, NOW_ISO), {});
  assert.deepEqual(store.sessions.get(`ailive:${cid}`, 999999, NOW_ISO), {});
  ltm.close(); attribution.close(); stitch.close(); store.close();
});

test('[ZALO-065-P1-01] webhook XOA_DU_LIEU_BVDLCN xoá chéo conv dùng chung khachId + graph/ailive + hook RAM', async () => {
  const store = openStore(':memory:');
  const stitch = createIdentityStitch({ store });
  const attribution = createAttributionStore({ store });
  const ltm = createLongTermMemory({ store, identityStitch: stitch });
  const ramErased = [];
  const convA = 'zalo:bvdlcn_a';
  const convB = 'web:bvdlcn_b';
  const khachId = 'kh-shared-bvdlcn';

  store.sessions.set(convA, { step: 1 }, NOW_ISO);
  store.sessions.set(`graph:${convA}`, { resolvedHs8: '94054290' }, NOW_ISO);
  store.sessions.set(`ailive:${convB}`, { stage: 's1' }, NOW_ISO);
  stitch.observeTurn({ convId: convA, channel: 'zalo-bot', text: '0988777666', phoneVerified: true, displayName: 'Chị Lan' });
  stitch.observeTurn({ convId: convB, channel: 'web-chat', text: '0988777666', phoneVerified: true, displayName: 'Chị Lan' });
  attribution.recordTouch({ convId: convA, attribution: { utm_source: 'fb' } });
  const roomState = new Map([[convA, { nguCanh: { khachId } }], [convB, { nguCanh: { khachId } }]]);
  await ltm.finishTurn({ chatId: convA, merged: { channel: 'zalo-bot', text: 'Tra mã HS đèn LED 94054290' }, khachRoomState: roomState });
  await ltm.finishTurn({ chatId: convB, merged: { channel: 'web-chat', text: 'Tra mã HS cáp đồng 85444919' }, khachRoomState: roomState });
  assert.ok(ltm.recall(convB)?.summaryText.includes('cáp đồng') || ltm.recall(convB)?.summaryText.includes('LED'));

  const handler = createKhachOutboxWebhookHandler({
    outboxSecret: 'test-secret',
    store,
    identityStitch: stitch,
    attributionStore: attribution,
    longTermMemory: ltm,
    onErase: (cid) => ramErased.push(cid),
  });
  const body = JSON.stringify({
    outboxId: 'outbox-1',
    suKien: 'XOA_DU_LIEU_BVDLCN',
    duLieu: { khachId, cacLienKetKenh: [{ kenh: 'zalo_bot', dinhDanhKenh: convA }], lyDo: 'Khách yêu cầu xoá' },
  });
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = `sha256=${createHmac('sha256', 'test-secret').update(`${ts}.${body}`).digest('hex')}`;

  let status = 0;
  const req = {
    method: 'POST', url: '/api/webhooks/khach-outbox',
    headers: { 'x-oz-timestamp': ts, 'x-oz-chu-ky': sig },
    on(ev, cb) { if (ev === 'data') cb(Buffer.from(body)); if (ev === 'end') cb(); },
  };
  const res = {
    writeHead(s) { status = s; },
    end() {},
  };
  assert.equal(handler(req, res), true);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(status, 200);
  assert.equal(ltm.recall(convA), null, 'convA LTM phải bị xoá');
  assert.equal(ltm.recall(convB), null, 'convB dùng chung khachId cũng phải bị xoá');
  assert.equal(stitch.getProfileByConv(convB), null);
  assert.deepEqual(store.sessions.get(`graph:${convA}`, 999999, NOW_ISO), {});
  assert.deepEqual(store.sessions.get(`ailive:${convB}`, 999999, NOW_ISO), {});
  assert.ok(ramErased.includes(convA) && ramErased.includes(convB));
  const webhookSrc = fs.readFileSync(new URL('../../core/webhook.js', import.meta.url), 'utf8');
  assert.match(webhookSrc, /identityStitch|longTermMemory/, 'core/webhook.js phải truyền bộ nhớ vào createKhachOutboxWebhookHandler');
  ltm.close(); attribution.close(); stitch.close(); store.close();
});

test('[ZALO-065-P1-02] chặn chiếm tài khoản & rò trí nhớ qua SĐT chưa xác thực trên zalo-bot/messenger/zalo-oa', async () => {
  const stitch = createIdentityStitch();
  const ltm = createLongTermMemory({ identityStitch: stitch });

  const owner = stitch.observeTurn({
    convId: 'zalo:owner_01', channel: 'zalo-bot', text: '0911222333',
    phoneVerified: true, displayName: 'Chị Mai',
  });
  assert.equal(owner.phoneVerified, true);
  await ltm.finishTurn({
    chatId: 'zalo:owner_01',
    merged: { channel: 'zalo-bot', text: 'Em bên Công ty Mai Vàng muốn tra mã HS biến áp 3 pha 85043300 từ Thâm Quyến về Hải Phòng' },
  });
  assert.ok(ltm.recall('zalo:owner_01')?.summaryText.includes('85043300'));

  for (const [convId, channel] of [
    ['zalo:attacker_zb', 'zalo-bot'],
    ['fb:attacker_msg', 'messenger'],
    ['oa:attacker_oa', 'zalo-oa'],
  ]) {
    const hijack = stitch.observeTurn({
      convId, channel, text: 'SĐT em là 0911222333', displayName: 'Kẻ Mạo Danh',
    });
    assert.equal(hijack.phoneVerified, false, `${channel} chưa xác thực phải có phoneVerified=false`);
    assert.notEqual(hijack.personId, owner.personId, `${channel} không được nối chung personId khi chưa xác thực`);
    assert.equal(ltm.recall(convId), null, `${channel} không được đọc trí nhớ 2 năm của nạn nhân`);
  }
  assert.equal(stitch.getProfileByConv('zalo:owner_01').displayName, 'Chị Mai', 'Hồ sơ chủ SĐT không được bị ghi đè');

  // Sau khi xác thực OTP/link thật mới được phép nối
  const linked = stitch.verifyPhone('zalo:attacker_zb', '0911222333');
  assert.equal(linked.phoneVerified, true);
  assert.equal(linked.personId, owner.personId);
  ltm.close(); stitch.close();
});

test('[ZALO-065-P2-01] câu lịch sự ngắn thoát hs_lookup & chuỗi RMB/CNY/NDT bị lọc trước khi gọi oz-khach-api', async () => {
  const brain = createReceptionistBrain({ apiKey: '' });
  const hsSession = { hasOpenQuestion: true, phase: 'need_spec', item: 'máy nén khí' };
  for (const phrase of ['để anh xem lại', 'chờ anh chút', 'đợi xíu', 'thank you', 'nghĩ lại đã']) {
    const r = await brain.decide({ text: phrase, hsSession });
    assert.notEqual(r.intent, 'hs_lookup', `"${phrase}" không được kẹt ở hs_lookup`);
  }

  const scrubbed = loaiTruongCamErp({
    tinNhan: 'Báo giá 500 RMB hay 200 nhân dân tệ, tầm ¥1200',
    tomTatCuoc: 'Khách quy đổi 300 CNY / 5 vạn tệ NDT',
    matHangQuanTam: ['máy cắt giá 1000¥'],
    price_cny: 100,
    giaRmb: 50,
    loai_tien: 'CNY',
  });
  assert.equal('price_cny' in scrubbed, false);
  assert.equal('giaRmb' in scrubbed, false);
  assert.equal('loai_tien' in scrubbed, false);
  assert.equal(/rmb|cny|ndt|nhân dân tệ|¥/i.test(JSON.stringify(scrubbed)), false);

  let sentBody = null, verifyBody = null;
  const api = createKhachApiAdapter({
    baseUrl: 'http://khach-api.local',
    internalKey: 't1',
    fetchImpl: async (url, init) => {
      const p = JSON.parse(init.body);
      if (String(url).includes('xac-thuc-dinh-danh')) verifyBody = p;
      else sentBody = p;
      return { ok: true, status: 200, json: async () => ({ id: 'luot-1' }), text: async () => JSON.stringify({ id: 'luot-1' }) };
    },
  });
  await api.capNhatLuot({
    kenh: 'messenger', dinhDanhKenh: '100012345678',
    tinNhan: 'Giá xưởng báo 800 RMB và ¥1200 nhân dân tệ',
    tomTatCuoc: 'Khách gửi báo giá CNY',
    matHangQuanTam: ['bơm nước 500 NDT'],
  });
  assert.equal(sentBody.dinhDanhKenh, '100012345678', 'dinhDanhKenh số 12 chữ số không được bị redact thành ***');
  assert.equal(/rmb|cny|ndt|nhân dân tệ|¥/i.test(JSON.stringify(sentBody)), false);

  await api.xacThucDinhDanh({
    kenh: 'webchat', dinhDanhKenh: '100012345678',
    sdt: '0912345678', email: 'khach@example.com',
    dongYBvdlcn: true, tenHienThi: 'Anh Hùng',
  });
  assert.equal(verifyBody.dinhDanhKenh, '100012345678');
  assert.equal(verifyBody.sdt, '0912345678', 'xacThucDinhDanh phải giữ nguyên sdt gửi CRM');
  assert.equal(verifyBody.email, 'khach@example.com', 'xacThucDinhDanh phải giữ nguyên email gửi CRM');
  const wiringSrc = fs.readFileSync(new URL('../../services/webchat-demo/neural-wiring.js', import.meta.url), 'utf8');
  assert.match(wiringSrc, /createAttributionStore\(\{[^}]*\bstore\b/, 'neural-wiring.js phải truyền store vào createAttributionStore');
});

test('[ZALO-064-P2-02] StateGraph hỏi tiếp thuế MFN / VAT không bỏ sót MFN 10% và VAT 8%', async () => {
  const store = openStore(':memory:');
  const mcp = {
    async callTool(name) {
      if (name === 'tim_ma_hs') return { ok: true, results: [{ hsCode: '84148099', nameVi: 'Máy nén khí' }] };
      if (name === 'tra_thue') return { ok: true, data: { taxNkPreferential: 10, taxAcfta: 0, taxVat: 8 } };
      if (name === 'tra_thu_tuc_nhap_khau') return { ok: true, items: [] };
      if (name === 'nhan_dien_thuong_hieu') return { ok: true, matches: [] };
      return { ok: true };
    },
  };
  const graph = createOzStateGraph({ store, mcp });
  const s1 = await graph.runTurn({ threadId: 'conv-tax-1', userMessage: 'Tra mã HS máy nén khí trục vít' });
  assert.equal(s1.status, 'COMPLETED');
  assert.match(s1.replyText, /10%/);

  const sMfn = await graph.runTurn({ threadId: 'conv-tax-1', userMessage: 'Thuế MFN nhập khẩu ưu đãi là bao nhiêu?' });
  assert.equal(sMfn.status, 'COMPLETED');
  assert.match(sMfn.replyText, /10%/, 'Phải trả rõ thuế MFN 10% thay vì chỉ Form E 0%');

  const sVat = await graph.runTurn({ threadId: 'conv-tax-1', userMessage: 'Thuế VAT hàng này bao nhiêu phần trăm?' });
  assert.equal(sVat.status, 'COMPLETED');
  assert.match(sVat.replyText, /8%/, 'Phải trả rõ thuế VAT 8%');
  store.close();
});

test('[ZALO-065-P3-01/02] sạch dấu câu trùng giong-quyen / ai-live-v2-helper và widget.js không dùng void', () => {
  const reply = renderPhanLoaiGiongQuyen({
    tenHang: 'Máy ép thuỷ lực',
    maHs: '84629100',
    phanLoai: { results: [{ hs: '84629100', nameVi: 'Máy ép thuỷ lực' }] },
    thue: { ok: true, data: { hsCode: '84629100', taxNkPreferential: 5, taxVat: 10 } },
    thuTuc: {
      ok: true,
      data: {
        chinhSach: { policyLines: [{ text: 'Có thể: cấm nhập khẩu nếu máy đã qua sử dụng trên 10 năm' }] },
      },
    },
  });
  assert.equal(reply.includes('Có thể:'), false, 'Không lặp dấu hai chấm Lưu ý: Có thể:');

  const live = compressLiveSpeech('Dạ mã gợi ý cho máy là 84629100.\nThuế nhập khẩu 5%.', { honorific: 'anh' });
  assert.equal(live.includes('..'), false, 'Không xuất hiện hai dấu chấm liền nhau');

  const widgetSrc = fs.readFileSync(new URL('../../public/webchat/widget.js', import.meta.url), 'utf8');
  assert.equal(widgetSrc.includes('void connectStream'), false, 'Không dùng void connectStream()');
});
