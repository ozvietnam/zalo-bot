import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loaiTruongCamErp, createKhachApiAdapter } from '../../core/khach-api-adapter.js';
import { QUYEN_WIT_BANK, computeWitLevel } from '../../core/quyen-wit.js';
import { createReceptionistBrain } from '../../core/receptionist-brain.js';

test('[ZALO-066-P2-01] lọc trọn dạng viết dính 500RMB/RMB500/300CNY/200NDT và ¥1200 không sót đuôi số', async () => {
  const scrubbed = loaiTruongCamErp({
    tinNhan: 'Xưởng báo 500RMB, RMB500, 300CNY, 200NDT và ¥1200, CN¥500',
    tomTatCuoc: 'Tỷ giá tính 100tệ, còn dịch vụ tệ thì giữ nguyên',
  });
  assert.equal(/rmb|cny|ndt|¥|1200|100tệ/i.test(scrubbed.tinNhan), false, `Còn sót chuỗi cấm: ${scrubbed.tinNhan}`);
  assert.equal(scrubbed.tinNhan.includes('200'), false, `"¥1200" không được sót "200": ${scrubbed.tinNhan}`);
  assert.match(scrubbed.tomTatCuoc, /dịch vụ tệ/, 'Không được lọc nhầm tiếng Việt lành tính');
  const cleanSuffix = loaiTruongCamErp({ tinNhan: 'Giá RMB500k và abc123rmb456def' }).tinNhan;
  assert.equal(cleanSuffix, 'Giá [ngoai-te]500k và abc123[ngoai-te]456def');

  let sent = null;
  const api = createKhachApiAdapter({
    baseUrl: 'http://khach-api.local',
    internalKey: 'k1',
    fetchImpl: async (_url, init) => {
      sent = JSON.parse(init.body);
      return { ok: true, status: 200, json: async () => ({ id: 'l1' }), text: async () => '{}' };
    },
  });
  await api.capNhatLuot({
    kenh: 'zalo-bot',
    dinhDanhKenh: '100099887766',
    tinNhan: 'Báo giá 500RMB hoặc RMB500 / 300CNY / 200NDT / ¥1200',
  });
  assert.equal(sent.dinhDanhKenh, '100099887766');
  assert.equal(/rmb|cny|ndt|¥|200/i.test(sent.tinNhan), false);
});

test('[ZALO-066-P2-02] witLevel=0 với nhãn hiệu Gucci/SHTT và bỏ câu nhạy cảm ở wit-luong-xanh', async () => {
  for (const text of [
    'Nhập túi xách da nhãn hiệu Gucci số lượng 50 chiếc',
    'Áo phông thương hiệu Nike chính hãng cần kiểm tra SHTT',
    'Đồng hồ Rolex bảo hộ độc quyền nhập khẩu chính ngạch',
    'Túi Louis Vuitton có cần giấy ủy quyền hãng không em?',
  ]) {
    assert.equal(computeWitLevel({ text }), 0, `Phải khóa witLevel=0 cho: ${text}`);
  }

  const brain = createReceptionistBrain({ apiKey: '' });
  const dec = await brain.decide({ text: 'Nhập túi xách da nhãn hiệu Gucci số lượng 50 chiếc' });
  assert.equal(dec.witLevel, 0, 'Lễ tân phải khóa hài hước với câu hỏi nhãn hiệu Gucci');

  const lx = QUYEN_WIT_BANK.find((x) => x.id === 'wit-luong-xanh');
  assert.ok(lx);
  assert.equal(/cà phê|chờ cảng|luồng xanh/i.test(lx.text), false, 'Không chứa cụm nhạy cảm cà phê/chờ cảng/luồng xanh');
});

test('[ZALO-066-P3-01/02] câu từ chối nhẹ "thôi ạ" / "không cần nữa" thoát hs_lookup & wiki đồng bộ Spec 066', async () => {
  const brain = createReceptionistBrain({ apiKey: '' });
  const hsSession = { hasOpenQuestion: true, phase: 'need_spec', item: 'máy nén khí' };
  for (const phrase of ['thôi', 'thôi ạ', 'không cần nữa', 'ok cảm ơn', 'tạm dừng', 'bỏ qua']) {
    const r = await brain.decide({ text: phrase, hsSession });
    assert.notEqual(r.intent, 'hs_lookup', `"${phrase}" không được kẹt ở hs_lookup`);
  }
  for (const specAttr of ['thời trang', 'dạng thỏi', 'thỏi son']) {
    const r = await brain.decide({ text: specAttr, hsSession });
    assert.equal(r.intent, 'hs_lookup', `"${specAttr}" là thông số hàng hóa, không được bị nhận nhầm thành "thôi"`);
  }

  const tienDo = fs.readFileSync(new URL('../../docs/wiki/tien-do.md', import.meta.url), 'utf8');
  const logMd = fs.readFileSync(new URL('../../docs/wiki/log.md', import.meta.url), 'utf8');
  assert.equal(tienDo.includes('`T6601`–`T6606` (Spec 066') && tienDo.includes('PR #383'), true, 'tien-do.md phải ghi PR #383 @ cb68eb0 cho Spec 066');
  assert.equal(logMd.includes('## 2026-12-09 — Spec 066') && logMd.includes('PR #383'), true, 'log.md phải ghi PR #383 @ cb68eb0 cho Spec 066');
});
