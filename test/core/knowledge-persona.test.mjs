// T1302: Bộ chuẩn nhân cách Bé Quyên (OZCharacterSchema) & Kho Tri Thức Một Chiều SQLite FTS5.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { QUYEN_PERSONA, validatePersona, buildQuyenSystemHeader } from '../../core/quyen-persona.js';
import { createKnowledgeHub } from '../../core/knowledge-hub.js';
import { decide, evidenceNumbers } from '../../core/gate-decide.js';

const ROOT = join(import.meta.dirname, '..', '..');
const KB_PATH = join(ROOT, 'core', 'knowledge', 'oz-tri-thuc-co-so.json');

test('QUYEN_PERSONA khớp OZCharacterSchema và đủ 4 nhóm bắt buộc', () => {
  const res = validatePersona(QUYEN_PERSONA);
  assert.equal(res.ok, true, `Lỗi lược đồ: ${res.errors.join('; ')}`);
  assert.equal(QUYEN_PERSONA.danhTinh.ten, 'Quyên (Lễ tân OZ)');
  assert.equal(QUYEN_PERSONA.danhTinh.toChuc, 'Công ty Cổ phần OZ Việt Nam');
  assert.deepEqual(QUYEN_PERSONA.danhTinh.xungHo, {
    botXung: 'em',
    goiNguoiDung: 'anh/chị',
    goiNguoiDungNhom: '@tên anh/chị',
  });
  for (const v of Object.values(QUYEN_PERSONA.giaTri)) assert.equal(v, true);
  for (const v of Object.values(QUYEN_PERSONA.gioiHan)) assert.equal(v, true);
  assert.ok(QUYEN_PERSONA.mucTheHienKenh.kenh11.doDaiToiDa >= 100);
  assert.ok(QUYEN_PERSONA.mucTheHienKenh.kenh11.doDaiToiDa <= 2000);
  for (const v of Object.values(QUYEN_PERSONA.mucTheHienKenh.kenhNhom)) assert.equal(v, true);
});

test('validatePersona từ chối lược đồ thiếu trường, sai hằng số hoặc dư thuộc tính', () => {
  const badFalse = structuredClone(QUYEN_PERSONA);
  badFalse.giaTri.trungThuc = false;
  badFalse.gioiHan.khongTuBiaSoLieu = false;
  const r1 = validatePersona(badFalse);
  assert.equal(r1.ok, false);
  assert.ok(r1.errors.length >= 2);

  const badExtra = structuredClone(QUYEN_PERSONA);
  badExtra.danhTinh.bietDanh = 'lạ';
  badExtra.mucTheHienKenh.kenh11.doDaiToiDa = 50;
  const r2 = validatePersona(badExtra);
  assert.equal(r2.ok, false);
  assert.ok(r2.errors.length >= 2);
});

test('buildQuyenSystemHeader phân biệt kênh 1-1 / nhóm và hỗ trợ nhân xưng từ accountConfig', () => {
  const h11 = buildQuyenSystemHeader({ channel: 'web_widget' });
  assert.match(h11, /Quyên \(Lễ tân OZ\)/);
  assert.match(h11, /Công ty Cổ phần OZ Việt Nam/);
  assert.match(h11, /"em"/);
  assert.match(h11, /anh\/chị/);

  const hGroup = buildQuyenSystemHeader({ channel: 'kenhNhom' });
  assert.match(hGroup, /@tên anh\/chị/);
  assert.match(hGroup, /ngắn gọn/i);

  const hCustom = buildQuyenSystemHeader({
    channel: 'zalo_personal',
    accountConfig: {
      accountId: 'nick-sale-1',
      platform: 'zalo_personal',
      persona: {
        ten: 'Quyên (Hỗ trợ riêng)',
        xungHo: { botXung: 'mình', goiNguoiDung: 'bạn', goiNguoiDungNhom: '@tên bạn' },
      },
    },
  });
  assert.match(hCustom, /Quyên \(Hỗ trợ riêng\)/);
  assert.match(hCustom, /"mình"/);
  assert.match(hCustom, /bạn/);
});

test('oz-tri-thuc-co-so.json nạp đủ 23 thẻ tri thức chuẩn OZ (12 cơ bản + 11 chuyên sâu 2026)', () => {
  const hub = createKnowledgeHub({ filePath: KB_PATH });
  try {
    assert.equal(hub.count, 23);
    assert.equal(hub.topics.length, 23);
  } finally {
    hub.close();
  }
});

test('createKnowledgeHub tìm FTS5 được bằng cả câu có dấu và câu bỏ dấu', () => {
  const hub = createKnowledgeHub({ filePath: KB_PATH });
  try {
    const coDau = hub.search('văn phòng OZ làm việc mấy giờ', { limit: 3 });
    const khongDau = hub.search('van phong lam viec may gio', { limit: 3 });
    assert.ok(coDau.length >= 1);
    assert.ok(khongDau.length >= 1);
    assert.equal(coDau[0].chuDe, khongDau[0].chuDe);
    assert.match(coDau[0].noiDung, /08:00/);
  } finally {
    hub.close();
  }
});

test('createKnowledgeHub tìm đúng các chủ đề XNK cốt lõi của OZ', () => {
  const hub = createKnowledgeHub({ filePath: KB_PATH });
  try {
    const cases = [
      ['so sánh cước đường bộ và đường biển', /18\.500/],
      ['C/O mẫu E ưu đãi thuế ACFTA', /ACFTA/i],
      ['đóng gỗ kiện dễ vỡ bảo hiểm hàng', /đóng gỗ/i],
      ['khiếu nại hàng móp vỡ thiếu kiện', /24[–-]48/],
      ['lọc xưởng uy tín trên 1688 đầu trâu', /Đầu trâu/i],
      ['ủy thác nhập khẩu chính ngạch 5 bước VAT', /2\.000\.000/],
      ['khóa học thực chiến XNK 1-1 học phí VNACCS', /15\.000\.000/],
      ['kiểm tra chất lượng NĐ 37/2026', /37\/2026/],
      ['chế tài vi phạm hải quan NĐ 169/2026', /169\/2026/],
      ['rủi ro SHTT nhãn hiệu phòng vệ thương mại CBPG', /CBPG/],
      ['giảm thuế GTGT VAT 8% đến 31/12/2026 mở ngày 04/01/2027 điều hòa 18.000 BTU theo 174/2025 và 66/2025', /204\/2025\/QH15.*174\/2025\/NĐ-CP.*181\/2025\/NĐ-CP.*66\/2025\/QH15/],
      ['pin lithium máy khoan có phải tách mã 8507 hay 8467.21.00 KTCL 36/2026 Class 9 UN3480 MSDS không em', /85\/2026\/TT-BTC.*8467\.21\.00.*8507\.60.*36\/2026\/TT-BKHCN/],
      ['đồ chơi trẻ em 9503 và nồi chiên không dầu 8516.60.90 cái nào tiền kiểm cái nào hậu kiểm theo 37/2026', /9503.*TIỀN KIỂM.*8516\.60\.90.*HẬU KIỂM/],
      ['đặt gia công OEM gắn logo nổi tiếng chưa có ủy quyền có rủi ro hải quan và xử phạt theo NĐ nào', /99\/2013\/NĐ-CP.*186\/2026\/NĐ-CP.*500 triệu/],
      ['hàng LCL cước âm -50 USD/CBM local charges THC CFS D/O CIC cộng vào trị giá tính thuế 39/2015', /167\/2025\/NĐ-CP.*39\/2015\/TT-BTC.*Đ\.15\.1/],
    ];
    for (const [q, expected] of cases) {
      const hits = hub.search(q, { limit: 3 });
      assert.ok(hits.length >= 1, `Không có kết quả cho: ${q}`);
      assert.match(`${hits[0].tieuDe} ${hits[0].noiDung}`, expected, `Top 1 lệch chủ đề cho: ${q}`);
    }
    const stopOnly = hub.search('và là cho em anh chị có không', { limit: 2 });
    assert.ok(Array.isArray(stopOnly));
  } finally {
    hub.close();
  }
});

test('createKnowledgeHub chịu được truy vấn ký tự đặc biệt FTS5 và giới hạn limit', () => {
  const hub = createKnowledgeHub({ filePath: KB_PATH });
  try {
    assert.deepEqual(hub.search('   ', { limit: 3 }), []);
    const special = hub.search('C/O mẫu E * (2026): OR NOT "test"?', { limit: 2 });
    assert.ok(Array.isArray(special));
    assert.ok(special.length <= 2);
  } finally {
    hub.close();
  }
});

test('createKnowledgeHub chặn tuyệt đối bản ghi nhanAi === AI_CHUA_KIEM khỏi FTS5 và verifiedNumbers', () => {
  const hub = createKnowledgeHub({
    cards: [
      {
        id: 'sach-1',
        chuDe: 'cuoc-sach',
        tieuDe: 'Cước chuẩn OZ đã kiểm',
        tuKhoa: ['cước chuẩn'],
        noiDung: 'Phí dịch vụ tối thiểu 2.000.000 đ/hợp đồng.',
        daKiemChung: true,
      },
      {
        id: 'ban-1',
        chuDe: 'cuoc-bia',
        tieuDe: 'Cước khuyến mãi bí mật',
        tuKhoa: ['khuyến mãi bí mật'],
        noiDung: 'Giảm sốc chỉ còn 777.000 đ/chuyến.',
        nhanAi: 'AI_CHUA_KIEM',
      },
    ],
  });
  try {
    assert.equal(hub.count, 1);
    assert.deepEqual(hub.topics, ['cuoc-sach']);
    const hits = hub.search('khuyến mãi bí mật 777000', { limit: 3 });
    assert.equal(hits.length, 0);
    assert.equal(hub.allVerifiedNumbers().includes(777000), false);
    assert.equal(hub.allVerifiedNumbers().includes(2000000), true);
  } finally {
    hub.close();
  }
});

test('formatContext tôn trọng maxChars và trả rỗng khi không có hits', () => {
  const hub = createKnowledgeHub({ filePath: KB_PATH });
  try {
    assert.equal(hub.formatContext([]), '');
    const hits = hub.search('ủy thác khóa học cước đường bộ', { limit: 5 });
    const ctx = hub.formatContext(hits, { maxChars: 240 });
    assert.ok(ctx.length > 0);
    assert.ok(ctx.length <= 240, `ctx.length=${ctx.length} vượt 240`);
  } finally {
    hub.close();
  }
});

test('allVerifiedNumbers cung cấp bằng chứng sạch cho moneyCheck trong gate-decide', () => {
  const hub = createKnowledgeHub({ filePath: KB_PATH });
  try {
    const nums = hub.allVerifiedNumbers();
    for (const expected of [18500, 32000, 35000, 2100000, 2800000, 2000000, 15000000, 500000]) {
      assert.ok(nums.includes(expected), `Thiếu số đã kiểm chứng ${expected}`);
    }
    const ev = evidenceNumbers(nums);
    assert.equal(ev.has(15000000), true);

    const baseMsg = {
      chatId: 'c1',
      kind: 'reply',
      inReplyToAt: '2026-12-04T03:00:00.000Z',
      pack: { moneyCheck: true },
      evidence: nums,
    };
    const okRes = decide({ ...baseMsg, text: 'Dạ học phí khóa 1-1 là 15.000.000 đ ạ.' }, { now: '2026-12-04T03:01:00.000Z' });
    assert.equal(okRes.decision, 'send');

    const badRes = decide({ ...baseMsg, text: 'Dạ phí làm nhanh là 999.000 đ ạ.' }, { now: '2026-12-04T03:01:00.000Z' });
    assert.equal(badRes.decision, 'reject');
    assert.equal(badRes.reason, 'money:999000');
  } finally {
    hub.close();
  }
});

test('kiểm tra giới hạn dòng và vệ sinh bảo mật cho 3 tệp sản xuất', () => {
  const specs = [
    ['core/quyen-persona.js', 130],
    ['core/knowledge-hub.js', 200],
    ['core/knowledge/oz-tri-thuc-co-so.json', 180],
  ];
  const sendRe = new RegExp('\\.send' + '(?:Text|Voice)\\(');
  const bannedRe = new RegExp(['oz-gold', 'to-khai', 'tờ ' + 'khai', 'ecus'].join('|'), 'i');
  const phoneRe = new RegExp('(?<!\\d)0\\d{9}(?!\\d)');
  const ipRe = /\b192\.168\.\d+\.\d+\b/;

  for (const [rel, maxLines] of specs) {
    const raw = readFileSync(join(ROOT, rel), 'utf8');
    const lines = raw.split('\n').length - (raw.endsWith('\n') ? 1 : 0);
    assert.ok(lines < maxLines, `${rel} dài ${lines} dòng (phải < ${maxLines})`);
    assert.equal(sendRe.test(raw), false, `${rel} vi phạm một cửa gửi`);
    assert.equal(bannedRe.test(raw), false, `${rel} chứa từ cấm`);
    assert.equal(phoneRe.test(raw), false, `${rel} chứa SĐT 10 số`);
    assert.equal(ipRe.test(raw), false, `${rel} chứa IP nội bộ`);
  }
});

test('close() đóng SQLite an toàn và gọi nhiều lần không lỗi', () => {
  const hub = createKnowledgeHub({ filePath: KB_PATH });
  hub.close();
  hub.close();
});

test('Spec 018 (ZALO-R3-07 #6): ưu tiên cụm số hiệu văn bản 174/2025/NĐ-CP trước mảnh năm 2025 rời rạc', () => {
  const hub = createKnowledgeHub({
    cards: [
      {
        id: 'other-2025',
        chuDe: 'khac-2025',
        tieuDe: 'Quy định mới năm 2025 về thuế hải quan NĐ-CP',
        tuKhoa: ['2025', 'NĐ-CP', 'quy định mới', 'hải quan', 'thuế'],
        noiDung: 'Hướng dẫn chung năm 2025 theo NĐ-CP cho hàng nhập khẩu phổ thông.',
      },
      {
        id: 'nd-174-2025',
        chuDe: 'vat-174',
        tieuDe: 'Chính sách theo 174/2025/NĐ-CP',
        tuKhoa: ['174/2025/NĐ-CP', 'vat'],
        noiDung: 'Giảm thuế GTGT còn 8% theo 174/2025/NĐ-CP.',
      },
    ],
  });
  try {
    const exact = hub.search('174/2025/NĐ-CP quy định mới hải quan hôm nay thế nào?', { limit: 2 });
    assert.ok(exact.length >= 1);
    assert.equal(exact[0].id, 'nd-174-2025');
  } finally {
    hub.close();
  }
});
