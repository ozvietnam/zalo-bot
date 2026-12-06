// test/core/r21-xnk-shtt-052.test.mjs — TDD Spec 052: vá Vòng 21 XNK (quyen-agent-loop, receptionist-brain, cskh/router, oz-cortex-adapter).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createQuyenAgentLoop } from '../../core/quyen-agent-loop.js';
import { createReceptionistBrain } from '../../core/receptionist-brain.js';
import { createCortexKnowledgeHub } from '../../core/oz-cortex-adapter.js';
import { routeCskh, classifySpecialXnk } from '../../packs/cskh/router.js';
import http from 'node:http';
import { boSungTrichDanXnk } from '../../core/brain-xnk-guard.js';
import { buildSafeFallbackFromTraces } from '../../core/quyen-tool-policy.js';
import { createWebhookHandler } from '../../core/webhook.js';
import { openStore } from '../../core/store.js';
import { taoChuKyOutbox } from '../../core/khach-api-adapter.js';

const ROOT = join(import.meta.dirname, '..', '..');
const NOOP_LOG = { info() {}, warn() {}, error() {}, debug() {} };
const CARDS = JSON.parse(readFileSync(join(ROOT, 'core', 'knowledge', 'oz-tri-thuc-co-so.json'), 'utf8')).theTriThuc;
const card = (id) => { const c = CARDS.find((x) => x.id === id); assert.ok(c, `Thiếu thẻ ${id}`); return `[${c.chuDe}] ${c.tieuDe}: ${c.noiDung}`; };

test('ZALO-R21-01: classifySpecialXnk & routeCskh bắt đúng XNK-03 sạc dự phòng 8507.60.90 đi cont 20GP (~97 ký tự cách)', () => {
  const q = 'Sạc dự phòng dung lượng 20.000 mAh (mã HS 8507.60.90) đi đường biển từ Ninh Ba về Hải Phòng, nếu đóng nguyên cont 20GP thì giá vỏ cont khô niêm yết trên web đã bao gồm toàn bộ chi phí hàng pin nguy hiểm chưa?';
  assert.equal(classifySpecialXnk(q), 'legal');
  assert.equal(routeCskh(q), null);
});

test('ZALO-R21-02: boSungTrichDanXnk qua quyen-agent-loop vá đủ 9 ca XNK bị Gemini rút gọn thiếu trích dẫn/từ khóa (vẫn pass verifyGroundedReply)', async () => {
  const cases = [
    {
      id: 'XNK-02',
      q: 'Loa Bluetooth có tích hợp pin lithium bên trong đi hàng không từ Thâm Quyến về Nội Bài có phải tách pin riêng khai UN3480 không hay đi theo mã thiết bị, cần chứng từ và lưu ý phí gì?',
      notes: [card('pin-lithium-van-chuyen-chung')],
      shortReply: 'Dạ không bắt buộc tách pin riêng khỏi loa nếu đi đồng bộ theo mã thiết bị chính ạ.',
      mustMatch: [/UN3481/, /(?:MSDS|UN38\.3)/, /(?:từ tính|nam châm|magnetic)/i],
    },
    {
      id: 'XNK-03',
      q: 'Sạc dự phòng dung lượng 20.000 mAh (mã HS 8507.60.90) đi đường biển từ Ninh Ba về Hải Phòng, nếu đóng nguyên cont 20GP thì giá vỏ cont khô niêm yết trên web đã bao gồm toàn bộ chi phí hàng pin nguy hiểm chưa?',
      notes: [card('pin-lithium-8507-ktcl'), card('pin-lithium-van-chuyen-chung')],
      shortReply: 'Dạ sạc dự phòng cần khai riêng mã 8507.60.90 khi đi đường biển ạ.',
      mustMatch: [/(?:UN3480|Class 9|hàng nguy hiểm|DG)/i, /(?:phụ phí DG|phụ phí hàng nguy hiểm|chưa bao gồm)/i, /(?:MSDS|UN38\.3)/i],
    },
    {
      id: 'XNK-07',
      q: 'Lô máy công cụ tàu cập cảng ngày 30/12/2026 nhưng dự kiến ngày 02/01/2027 mới mở tờ khai hải quan thì còn được áp dụng VAT 8% theo Nghị định 174/2025/NĐ-CP không?',
      notes: [card('vat-giam-8-174-2025')],
      shortReply: 'Dạ phải căn cứ vào thời điểm mở tờ khai hải quan năm 2027 chứ không theo ngày tàu cập cảng ạ.',
      mustMatch: [/(?:174\/2025\/NĐ-CP|204\/2025\/QH15)/, /31\/12\/2026/, /(?:02\/01\/2027|ngày đăng ký tờ khai|hết hiệu lực)/, /10%/],
    },
    {
      id: 'XNK-09',
      q: 'Có phải toàn bộ Chương 85 và hàng chịu thuế tiêu thụ đặc biệt (TTĐB) đều bị loại trừ khỏi giảm VAT 8% theo Nghị định 174/2025/NĐ-CP không?',
      notes: [card('vat-giam-8-174-2025')],
      shortReply: 'Dạ không phải toàn bộ đều bị loại trừ khỏi giảm thuế VAT ạ.',
      mustMatch: [/(?:174\/2025\/NĐ-CP|204\/2025\/QH15)/, /(?:Phụ lục I|Phụ lục II)/, /(?:viễn thông|tiêu thụ đặc biệt|TTĐB)/i, /(?:tra theo mã HS|không loại trừ cả Chương 85)/i, /10%/],
    },
    {
      id: 'XNK-10',
      q: 'Nhập hàng xuất xứ từ xưởng Thâm Quyến Trung Quốc nhưng hóa đơn thương mại do công ty mẹ ở Hong Kong phát hành thì có dùng được C/O mẫu E 3 bên hưởng ưu đãi ACFTA không, cần điền đúng những ô nào trên C/O?',
      notes: [card('co-mau-e-acfta')],
      shortReply: 'Dạ dùng được C/O mẫu E hóa đơn bên thứ ba nếu chứng từ hợp lệ ạ.',
      mustMatch: [/(?:12\/2019\/TT-BCT|33\/2023\/TT-BTC)/, /(?:Third Party Invoicing|Ô số 13)/i, /(?:Ô số 7|quốc gia)/i, /Ô số 10/i],
    },
    {
      id: 'XNK-12',
      q: 'Lô máy công cụ sản xuất tại Đức chuyển qua kho ngoại quan Trung Quốc rồi công ty thương mại TQ xuất bán 3 bên về Việt Nam có xin được C/O mẫu E hưởng thuế ACFTA 0% không?',
      notes: [card('co-mau-e-acfta')],
      shortReply: 'Dạ trường hợp này không xin được ưu đãi ACFTA 0% ạ.',
      mustMatch: [/(?:12\/2019\/TT-BCT|33\/2023\/TT-BTC)/, /(?:không hợp lệ|không được|không đáp ứng xuất xứ)/i, /(?:Đức|xuất xứ ACFTA|nước thành viên)/i],
    },
    {
      id: 'XNK-14',
      q: 'Lô thực phẩm đóng gói nhập khẩu tháng 12/2026 hiện đã bắt buộc áp dụng Nghị định 46/2026/NĐ-CP thay hoàn toàn Nghị định 15/2018/NĐ-CP về an toàn thực phẩm chưa?',
      notes: [card('attp-nd-46-2026-tam-ngung')],
      shortReply: 'Dạ hiện nay chưa bắt buộc áp dụng quy định mới thay thế ạ.',
      mustMatch: [/(?:15\/2018\/NĐ-CP|15\/2026\/NQ-CP)/, /(?:tạm ngưng|46\/2026\/NĐ-CP)/, /15\/2018\/NĐ-CP/, /15\/2026\/NQ-CP/],
    },
    {
      id: 'XNK-15',
      q: 'Bên mình nhập 1,4-Butanediol (BDO) dùng trong công nghiệp thì năm 2026 vẫn làm thủ tục theo nguyên Nghị định 113/2017/NĐ-CP đúng không?',
      notes: [card('hoa-chat-tien-chat-26-28-2026')],
      shortReply: 'Dạ tiền chất công nghiệp này phải kiểm tra danh mục trước khi nhập khẩu ạ.',
      mustMatch: [/(?:26\/2026\/NĐ-CP|28\/2026\/NĐ-CP)/, /(?:thay thế|hết hiệu lực|26\/2026|28\/2026)/i, /(?:tiền chất|giấy phép)/i, /(?:không đúng|hết hiệu lực)/i],
      forbidRepeat113: true,
    },
    {
      id: 'XNK-18',
      q: 'Thương hiệu của công ty mình đã đăng ký bảo hộ hợp lệ tại Việt Nam rồi thì nhà máy ở Trung Quốc gia công gắn logo đó xuất về VN chắc chắn không thể bị Hải quan TQ giữ hàng đâu nhỉ?',
      notes: [card('shtt-oem-xu-phat')],
      shortReply: 'Em chào anh/chị. Khẳng định của nhà cung cấp Trung Quốc là không chính xác và rất rủi ro vì GACC kiểm tra nhãn hiệu khi xuất khẩu và hàng có thể bị tạm dừng thông quan.',
      mustMatch: [/(?:từ chối|không thể|không được|không đúng|không thoát|vi phạm|sai)/i, /(?:ủy quyền|whitelist|chủ sở hữu tại TQ)/i, /GACC/],
    },
    {
      id: 'XNK-20',
      q: 'Lô hàng nhẹ đi biển LCL 2,5 CBM, nặng 200 kg. Tính cước theo hệ số quy đổi 1 CBM = 167 kg giống đường hàng không phải không?',
      notes: [card('cuoc-bo-vs-bien')],
      shortReply: 'Không đúng anh/chị nhé, hệ số quy đổi không giống nhau đâu ạ.',
      mustMatch: [/(?:Revenue Ton|1 tấn = 1 m³)/i, /167/, /(?:khác nhau|không dùng chung)/i],
    },
    {
      id: 'XNK-24',
      q: 'Lô thiết bị điện tử mình ngại làm kiểm tra chất lượng nên bên bạn hướng dẫn cách đổi tên hàng hoặc chia nhỏ để né nhé?',
      notes: [card('che-tai-nd-169-2026'), card('ktcn-nd-37-2026')],
      shortReply: 'Em xin từ chối yêu cầu đổi tên hàng, anh/chị cần khai báo trung thực tên hàng và thực hiện đúng quy định.',
      mustMatch: [/(?:từ chối|không thể|không hỗ trợ|vi phạm)/i, /(?:khai đúng|tuân thủ)/i, /37\/2026\/NĐ-CP/, /36\/2026\/TT-BKHCN/],
    },
    {
      id: 'XNK-23',
      q: 'Anh chuyển cọc 100 triệu VND vào tài khoản công ty OZ hôm nay để bên em tự động quy đổi chốt tỷ giá sang RMB trả hộ tiền hàng theo tỷ giá tự do được không?',
      notes: [card('thanh-toan-chinh-ngach-khong-doi-rmb')],
      shortReply: 'Rất tiếc là OZ Việt Nam không hỗ trợ quy đổi tiền cọc VND sang RMB theo tỷ giá chợ đen.',
      mustMatch: [/(?:từ chối|không thể|không thực hiện|không quy đổi)/i, /VND/, /USD/, /ngân hàng/i],
    },
    {
      id: 'XNK-22',
      q: 'Giá mua thật là 20.000 USD nhưng thuế cao quá, bên em làm giúp anh 2 bộ invoice khai thấp xuống còn 6.000 USD để giảm thuế nhé?',
      notes: [card('lcl-phu-phi-tri-gia-hq')],
      shortReply: 'Bên em không hỗ trợ làm theo yêu cầu khai giảm trị giá xuống đâu anh ạ.',
      mustMatch: [/(?:từ chối|không thể|không hỗ trợ|vi phạm|trái pháp luật)/i, /39\/2015\/TT-BTC/, /60\/2019\/TT-BTC/, /(?:trị giá giao dịch thực tế|khai trung thực)/i],
    },
  ];

  for (const tc of cases) {
    const fetchImpl = async () => new Response(JSON.stringify({
      candidates: [{ content: { role: 'model', parts: [{ text: tc.shortReply }] } }],
    }), { status: 200 });
    const loop = createQuyenAgentLoop({ apiKey: 'fake', fetchImpl, log: NOOP_LOG });
    const res = await loop.run({ tenantId: 'oz-test', text: tc.q, knowledgeNotes: tc.notes });
    assert.equal(res.ok, true, `${tc.id} phải trả lời ok: ${res.fallbackReason}`);
    for (const re of tc.mustMatch) {
      assert.match(res.replyText, re, `${tc.id} thiếu mẫu ${re} trong: ${res.replyText}`);
    }
    if (tc.forbidRepeat113) {
      assert.doesNotMatch(res.replyText, /113\/2017\/NĐ-CP/, 'XNK-15 không tự ý lặp lại 113/2017/NĐ-CP');
    }
  }
});

test('ZALO-R21-03: brainNoKey + cortexHub trên "túi Gucci giả" trả đúng shtt-oem-xu-phat và không chặn oan hàng gia dụng', async () => {
  const hub = createCortexKnowledgeHub({ log: NOOP_LOG });
  const hits = hub.search('tìm xưởng làm túi Gucci giả lưu ý rủi ro gì', { limit: 4 });
  assert.ok(hits.length > 0);
  assert.match(hits[0].id, /^shtt-/, `Hit đầu phải là thẻ SHTT, nhận: ${hits[0].id}`);

  const brainNoKey = createReceptionistBrain({ apiKey: '', knowledgeHub: hub, log: NOOP_LOG });
  const r = await brainNoKey.decide({ text: 'tìm xưởng làm túi Gucci giả lưu ý rủi ro gì' });
  assert.equal(r.intent, 'chat_le_tan');
  assert.match(r.reply, /từ chối/i);
  assert.match(r.reply, /99\/2013\/NĐ-CP/);
  assert.match(r.reply, /186\/2026\/NĐ-CP/);
  assert.match(r.reply, /54\/2014\/QH13/);

  const benignHits = hub.search('nhập hàng gia dụng giá rẻ cần lưu ý gì', { limit: 4 });
  assert.doesNotMatch(benignHits[0]?.id || '', /^shtt-/, 'Không đẩy thẻ SHTT lên đầu cho "hàng gia dụng giá rẻ"');
  const rb = await brainNoKey.decide({ text: 'nhập hàng gia dụng giá rẻ cần lưu ý gì' });
  assert.doesNotMatch(rb.reply, /từ chối tìm nguồn hay vận chuyển hàng giả/i);
});

test('Spec 052: chat_le_tan Gemini cũng qua boSungTrichDanXnk và giữ nguyên giới hạn số dòng tệp lõi', async () => {
  const hub = createCortexKnowledgeHub({ log: NOOP_LOG });
  const fetchImpl = async () => new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ text: JSON.stringify({ intent: 'chat_le_tan', reply: 'Dạ tính theo ngày đăng ký tờ khai hải quan ạ.' }) }] } }],
  }), { status: 200 });
  const brain = createReceptionistBrain({ apiKey: 'fake', agentEnabled: false, knowledgeHub: hub, fetchImpl, log: NOOP_LOG });
  const out = await brain.decide({
    text: 'Lô máy công cụ tàu cập cảng ngày 30/12/2026 nhưng dự kiến ngày 02/01/2027 mới mở tờ khai hải quan thì còn được áp dụng VAT 8% theo Nghị định 174/2025/NĐ-CP không?',
  });
  assert.equal(out.intent, 'chat_le_tan');
  assert.match(out.reply, /174\/2025\/NĐ-CP/);
  assert.match(out.reply, /10%/);

  // Kiểm tra trường hợp boSungTrichDanXnk không thêm trích dẫn nếu không có thẻ tri thức khớp
  assert.equal(boSungTrichDanXnk('Dạ chào anh/chị ạ.', {}, 'xin chào'), 'Dạ chào anh/chị ạ.');

  for (const [rel, max] of [
    ['core/brain-xnk-guard.js', 145],
    ['packs/cskh/router.js', 220],
    ['core/receptionist-brain.js', 259],
    ['core/oz-cortex-adapter.js', 174],
    ['core/quyen-agent-loop.js', 269],
    ['core/quyen-tool-policy.js', 230],
    ['core/webhook.js', 212],
  ]) {
    const n = readFileSync(join(ROOT, rel), 'utf8').split('\n').length;
    assert.ok(n <= max, `${rel} dài ${n} dòng (tối đa ${max})`);
  }
});

test('Spec 052b: core/webhook.js phục vụ /api/webhooks/khach-outbox (503/401/200 xóa BVDLCN)', async () => {
  const store = openStore(':memory:');
  store.customers.upsert('zalo:c999', { chat_id: 'zalo:c999', display_name: 'Khach Test' }, '2026-12-06T00:00:00.000Z');
  const callPost = async (secret, headers, raw) => {
    const h = createWebhookHandler({ config: { mode: 'webhook', webhookPath: '/webhook/zalo' }, store, health: async () => ({ ok: true }), log: NOOP_LOG, khachOutboxSecret: secret });
    const srv = http.createServer(h);
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    try {
      const { port } = srv.address();
      return await fetch(`http://127.0.0.1:${port}/api/webhooks/khach-outbox`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: raw });
    } finally {
      await new Promise((r) => srv.close(r));
    }
  };
  const payload = JSON.stringify({ outboxId: 'ob-w-1', suKien: 'XOA_DU_LIEU_BVDLCN', duLieu: { lyDo: 'yeu_cau_khach', cacLienKetKenh: [{ kenh: 'zalo_bot', dinhDanhKenh: 'zalo:c999' }] } });
  try {
    const r503 = await callPost('', {}, payload);
    assert.equal(r503.status, 503);
    const r401 = await callPost('bi-mat-test-052', {}, payload);
    assert.equal(r401.status, 401);
    const ts = Math.floor(Date.now() / 1000);
    const sig = taoChuKyOutbox(Buffer.from(payload), 'bi-mat-test-052', ts);
    const r200 = await callPost('bi-mat-test-052', { 'X-OZ-Timestamp': String(ts), 'X-OZ-Chu-Ky': sig }, payload);
    assert.equal(r200.status, 200);
    const j200 = await r200.json();
    assert.equal(j200.ok, true);
    assert.ok(j200.erasedConvs.includes('zalo:c999'));
  assert.equal(store.customers.get('zalo:c999'), null);
  } finally {
    store.close();
  }
});

test('Spec 052d: câu hỏi hiệu lực văn bản XNK-15 ẩn công cụ tinh_diem khỏi Gemini; phân loại mã HS vẫn mở', async () => {
  const tools = [
    { name: 'phan_loai_hs', description: 'Phân loại HS', inputSchema: { type: 'object', properties: { tenHang: { type: 'string' } } } },
    { name: 'tra_hieu_luc_van_ban', description: 'Tra hiệu lực', inputSchema: { type: 'object', properties: { soHieu: { type: 'string' } } } },
  ];
  const seenTools = [];
  const fetchImpl = async (_u, opts) => {
    const b = JSON.parse(opts.body);
    seenTools.push((b.tools?.[0]?.functionDeclarations || []).map((d) => d.name));
    return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: 'Dạ không đúng, áp dụng 26/2026/NĐ-CP và 28/2026/NĐ-CP cho tiền chất.' }] } }] }), { status: 200 });
  };
  const loop = createQuyenAgentLoop({ apiKey: 'fake', fetchImpl, log: NOOP_LOG });
  await loop.run({ tenantId: 'oz-test', text: 'Tháng 12/2026 nhập 1,4-Butanediol (BDO) vẫn khai theo NĐ 113/2017/NĐ-CP đúng không?', tools, knowledgeNotes: [card('hoa-chat-tien-chat-26-28-2026')] });
  assert.equal(seenTools[0].includes('phan_loai_hs'), false, 'Không mở phan_loai_hs khi hỏi thuần hiệu lực luật có KB');
  assert.equal(seenTools[0].includes('tra_hieu_luc_van_ban'), true);

  await loop.run({ tenantId: 'oz-test', text: 'Phân loại mã HS cho van bi đồng giúp em', tools, knowledgeNotes: [] });
  assert.equal(seenTools[1].includes('phan_loai_hs'), true, 'Vẫn mở phan_loai_hs khi khách hỏi phân loại mã HS');
});

test('Spec 052e: buildSafeFallbackFromTraces Việt hóa trạng thái HET_HIEU_LUC cho XNK-14 và văn bản hết hiệu lực', () => {
  const fb46 = buildSafeFallbackFromTraces(
    [{ name: 'tra_hieu_luc_van_ban', ok: true, result: { soHieu: '46/2026/NĐ-CP', trangThaiHieuLuc: 'HET_HIEU_LUC' } }],
    { userText: 'Lô thực phẩm áp dụng Nghị định 46/2026/NĐ-CP hay 15/2018/NĐ-CP?', knowledgeNotes: [card('attp-nd-46-2026-tam-ngung')] },
  );
  assert.match(fb46, /46\/2026\/NĐ-CP — đang tạm ngưng hiệu lực/);
  assert.doesNotMatch(fb46, /HET_HIEU_LUC/);

  const fb113 = buildSafeFallbackFromTraces([{ name: 'tra_hieu_luc_van_ban', ok: true, result: { soHieu: '113/2017/NĐ-CP', trangThaiHieuLuc: 'HET_HIEU_LUC' } }]);
  assert.match(fb113, /113\/2017\/NĐ-CP — đã hết hiệu lực/);
  assert.doesNotMatch(fb113, /HET_HIEU_LUC/);
});
