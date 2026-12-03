// Kiểm thử TDD cho đầu nối xuất khẩu đa khách thuê (core/export-tenant-adapter.js) & sổ radar 14 ngày (docs/tech-radar.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_TIMEZONE,
  resolveTimeZone,
  createTenantProfile,
} from '../../core/export-tenant-adapter.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const MOCK_26_TOOLS = [
  { name: 'phan_loai_hs', description: 'Phân loại mã HS hàng hóa xuất nhập khẩu từ mô tả chi tiết' },
  { name: 'tim_ma_hs', description: 'Tìm kiếm nhanh mã HS trong biểu thuế xuất nhập khẩu' },
  { name: 'tra_thue', description: 'Tra cứu thuế nhập khẩu ưu đãi, thuế VAT và biểu thuế FTA' },
  { name: 'tra_thu_tuc_nhap_khau', description: 'Tra cứu thủ tục hải quan, giấy phép nhập khẩu và kiểm tra chuyên ngành' },
  { name: 'tra_chong_ban_pha_gia', description: 'Tra cứu thuế chống bán phá giá, thuế tự vệ và chống trợ cấp' },
  { name: 'so_sanh_ma_hs', description: 'So sánh mã HS giữa các phân nhóm về thuế suất và chú giải' },
  { name: 'kiem_tra_shtt', description: 'Kiểm tra nhãn hiệu và bảo hộ sở hữu trí tuệ hải quan' },
  { name: 'tra_co_form', description: 'Tra cứu quy tắc xuất xứ C/O theo hiệp định thương mại tự do' },
  { name: 'tinh_thue_lo_hang', description: 'Tính tổng tiền thuế dự kiến cho lô hàng nhập khẩu' },
  { name: 'tra_van_ban_phap_luat', description: 'Tra cứu nghị định, thông tư hướng dẫn luật hải quan' },
  { name: 'tra_tien_le_phan_loai', description: 'Tra cứu thông báo kết quả phân loại trước của Tổng cục Hải quan' },
  { name: 'tra_chu_giai_hs', description: 'Đọc chú giải pháp lý Phần, Chương và Phân nhóm HS' },
  { name: 'tra_ma_loai_hinh', description: 'Tra cứu mã loại hình tờ khai xuất khẩu, nhập khẩu' },
  { name: 'tra_cang_cua_khau', description: 'Danh mục mã cảng biển, sân bay và cửa khẩu quốc tế' },
  { name: 'tra_ty_gia_hai_quan', description: 'Tra cứu tỷ giá tính thuế hải quan cập nhật hằng tuần' },
  { name: 'kiem_tra_cam_nhap', description: 'Kiểm tra danh mục hàng cấm xuất khẩu, cấm nhập khẩu, hàng cũ' },
  { name: 'tra_thue_ttdb', description: 'Tra cứu biểu thuế tiêu thụ đặc biệt theo mặt hàng' },
  { name: 'tra_thue_bvmt', description: 'Tra cứu biểu thuế bảo vệ môi trường' },
  { name: 'tra_thue_xuat_khau', description: 'Tra cứu biểu thuế xuất khẩu và điều kiện hoàn thuế' },
  { name: 'tra_incoterms', description: 'Giải thích điều kiện giao hàng quốc tế Incoterms 2020' },
  { name: 'kiem_tra_nhan_hang_hoa', description: 'Kiểm tra quy định ghi nhãn hàng hóa nhập khẩu bắt buộc' },
  { name: 'tra_che_tai_vi_pham', description: 'Tra cứu mức xử phạt vi phạm hành chính lĩnh vực hải quan' },
  { name: 'tra_hs_theo_anh', description: 'Trích xuất thông số kỹ thuật từ ảnh nhãn phụ hoặc catalog' },
  { name: 'ket_qua_phan_loai', description: 'Lấy kết quả phiên phân loại bất đồng bộ theo mã lượt' },
  { name: 'so_tay_questions', description: 'Lấy danh sách câu hỏi làm rõ thông số hàng hóa theo nhóm HS' },
  { name: 'tra_ho_so_hoan_thue', description: 'Hướng dẫn bộ chứng từ hoàn thuế nhập khẩu tái xuất' },
];

test('1. DEFAULT_TIMEZONE mặc định là Asia/Ho_Chi_Minh và Giờ Yên mặc định 23:00–07:00 khớp UTC', () => {
  assert.equal(DEFAULT_TIMEZONE, 'Asia/Ho_Chi_Minh');
  const savedTz = process.env.TZ;
  try {
    for (const hostTz of ['UTC', 'America/New_York']) {
      process.env.TZ = hostTz;
      const profile = createTenantProfile({ timeZone: 'Asia/Ho_Chi_Minh' });
      assert.equal(profile.quietStartHour, 23);
      assert.equal(profile.quietEndHour, 7);
      // 22:59 VN = 15:59 UTC -> ngoài giờ yên
      assert.equal(profile.isQuietHour(new Date('2026-12-03T15:59:00Z')), false);
      // 23:00 VN = 16:00 UTC -> vào giờ yên
      assert.equal(profile.isQuietHour(new Date('2026-12-03T16:00:00Z')), true);
      // 00:00 VN = 17:00 UTC -> giữa đêm giờ yên (kiểm tra mốc 00h không lệch 24h)
      assert.equal(profile.isQuietHour(new Date('2026-12-03T17:00:00Z')), true);
      // 06:59 VN = 23:59 UTC -> còn trong giờ yên
      assert.equal(profile.isQuietHour(new Date('2026-12-03T23:59:00Z')), true);
      // 07:00 VN = 00:00 UTC -> hết giờ yên
      assert.equal(profile.isQuietHour(new Date('2026-12-04T00:00:00Z')), false);
    }
  } finally {
    if (savedTz === undefined) delete process.env.TZ;
    else process.env.TZ = savedTz;
  }
});

test('2. isQuietHour: múi giờ quốc tế America/Los_Angeles (PST UTC-8 tháng 12)', () => {
  const profile = createTenantProfile({ timeZone: 'America/Los_Angeles' });
  assert.equal(profile.timeZone, 'America/Los_Angeles');
  assert.equal(profile.isQuietHour(new Date('2026-12-04T06:59:00Z')), false); // 22:59 LA
  assert.equal(profile.isQuietHour(new Date('2026-12-04T07:00:00Z')), true);  // 23:00 LA
  assert.equal(profile.isQuietHour(new Date('2026-12-04T14:59:00Z')), true);  // 06:59 LA
  assert.equal(profile.isQuietHour(new Date('2026-12-04T15:00:00Z')), false); // 07:00 LA
});

test('3. isQuietHour: múi giờ quốc tế Europe/Berlin (CET UTC+1 tháng 12)', () => {
  const profile = createTenantProfile({ timeZone: 'Europe/Berlin' });
  assert.equal(profile.timeZone, 'Europe/Berlin');
  assert.equal(profile.isQuietHour(new Date('2026-12-03T21:59:00Z')), false); // 22:59 Berlin
  assert.equal(profile.isQuietHour(new Date('2026-12-03T22:00:00Z')), true);  // 23:00 Berlin
  assert.equal(profile.isQuietHour(new Date('2026-12-04T05:59:00Z')), true);  // 06:59 Berlin
  assert.equal(profile.isQuietHour(new Date('2026-12-04T06:00:00Z')), false); // 07:00 Berlin
});

test('4. isQuietHour: múi giờ quốc tế Asia/Tokyo (JST UTC+9)', () => {
  const profile = createTenantProfile({ timeZone: 'Asia/Tokyo' });
  assert.equal(profile.timeZone, 'Asia/Tokyo');
  assert.equal(profile.isQuietHour(new Date('2026-12-03T13:59:00Z')), false); // 22:59 Tokyo
  assert.equal(profile.isQuietHour(new Date('2026-12-03T14:00:00Z')), true);  // 23:00 Tokyo
  assert.equal(profile.isQuietHour(new Date('2026-12-03T21:59:00Z')), true);  // 06:59 Tokyo
  assert.equal(profile.isQuietHour(new Date('2026-12-03T22:00:00Z')), false); // 07:00 Tokyo
});

test('5. isQuietHour: khoảng giờ trong ngày (1..6) và tắt Giờ Yên khi quietStartHour === quietEndHour', () => {
  const daytime = createTenantProfile({
    timeZone: 'Asia/Ho_Chi_Minh',
    quietStartHour: 1,
    quietEndHour: 6,
  });
  assert.equal(daytime.isQuietHour(new Date('2026-12-03T17:59:00Z')), false); // 00:59 VN
  assert.equal(daytime.isQuietHour(new Date('2026-12-03T18:00:00Z')), true);  // 01:00 VN
  assert.equal(daytime.isQuietHour(new Date('2026-12-03T22:59:00Z')), true);  // 05:59 VN
  assert.equal(daytime.isQuietHour(new Date('2026-12-03T23:00:00Z')), false); // 06:00 VN

  const disabled = createTenantProfile({
    timeZone: 'Asia/Ho_Chi_Minh',
    quietStartHour: 0,
    quietEndHour: 0,
  });
  assert.equal(disabled.isQuietHour(new Date('2026-12-03T17:00:00Z')), false);
  assert.equal(disabled.isQuietHour(new Date('2026-12-03T03:00:00Z')), false);
});

test('6. resolveTimeZone & createTenantProfile: múi giờ rỗng hoặc sai chuẩn IANA rơi an toàn về Asia/Ho_Chi_Minh (Điều VII)', () => {
  assert.equal(resolveTimeZone(''), 'Asia/Ho_Chi_Minh');
  assert.equal(resolveTimeZone('   '), 'Asia/Ho_Chi_Minh');
  assert.equal(resolveTimeZone(null), 'Asia/Ho_Chi_Minh');
  assert.equal(resolveTimeZone('Mars/Olympus_Mons'), 'Asia/Ho_Chi_Minh');
  assert.equal(resolveTimeZone('UTC+99', 'Europe/Berlin'), 'Europe/Berlin');
  assert.equal(resolveTimeZone('Bad/Zone', 'Also/Bad'), 'Asia/Ho_Chi_Minh');

  const profile = createTenantProfile({ timeZone: 'Not_A_Valid/Timezone' });
  assert.equal(profile.timeZone, 'Asia/Ho_Chi_Minh');
  assert.equal(profile.isQuietHour(new Date('2026-12-03T16:30:00Z')), true); // 23:30 VN
});

test('7. genericErrorMessage: câu chuẩn sạch với thương hiệu mặc định và thương hiệu khách thuê', () => {
  const def = createTenantProfile({ brandName: '' });
  assert.equal(
    def.genericErrorMessage(),
    '{orange}⚠️ Hệ thống tra cứu AI Assistant đang bận tạm thời{/orange}. Bạn thử lại sau ít phút nhé.',
  );

  const custom = createTenantProfile({ brandName: 'Global Customs Desk' });
  assert.equal(
    custom.genericErrorMessage(),
    '{orange}⚠️ Hệ thống tra cứu Global Customs Desk đang bận tạm thời{/orange}. Bạn thử lại sau ít phút nhé.',
  );
});

test('8. genericErrorMessage: khử ký tự điều khiển, cắt <= 60 ký tự, bỏ thẻ {...} và không lộ URL/tên miền nội bộ', () => {
  const dirty = createTenantProfile({
    brandName: '  Acme\r\n\t{red}Trade{/red}{broken   https://mcp.internal.local:8443/v1  ' + 'X'.repeat(80),
    mcpEndpoint: 'https://secret-gateway.internal.local/mcp',
  });
  const msg = dirty.genericErrorMessage();
  assert.equal(msg.includes('\n'), false);
  assert.equal(msg.includes('\r'), false);
  assert.equal(msg.includes('\t'), false);
  assert.equal(msg.includes('{red}'), false);
  assert.equal(msg.includes('{broken'), false);
  assert.equal(msg.includes('internal.local'), false);
  assert.equal(msg.includes('http'), false);
  // Chỉ còn đúng 1 cặp thẻ màu {orange}...{/orange} ở ngoài cùng
  assert.deepEqual(msg.match(/\{[^}]*\}/g), ['{orange}', '{/orange}']);
  assert.ok(dirty.brandName.length <= 60, `brandName vượt 60 ký tự: ${dirty.brandName.length}`);
});

test('9. selectRelevantTools: rút 26 công cụ xuống 6 công cụ khớp tiếng Việt không dấu và có dấu', () => {
  assert.equal(MOCK_26_TOOLS.length, 26);
  const profile = createTenantProfile({ maxToolsPerTurn: 6 });

  const cbpg = profile.selectRelevantTools(MOCK_26_TOOLS, 'chong ban pha gia thep cuon');
  assert.equal(cbpg.length, 6);
  assert.equal(cbpg[0].name, 'tra_chong_ban_pha_gia');

  const gp = profile.selectRelevantTools(MOCK_26_TOOLS, 'xin giấy phép nhập khẩu cần hồ sơ gì');
  assert.equal(gp.length, 6);
  assert.ok(gp.slice(0, 2).some((t) => t.name === 'tra_thu_tuc_nhap_khau'));

  const cmp = profile.selectRelevantTools(MOCK_26_TOOLS, 'so sánh mã hs 84137090 và 84138119');
  assert.equal(cmp.length, 6);
  assert.equal(cmp[0].name, 'so_sanh_ma_hs');
});

test('10. selectRelevantTools: luôn ưu tiên giữ stickyToolNames trước (tối đa maxToolsPerTurn)', () => {
  const profile = createTenantProfile({ maxToolsPerTurn: 6 });
  const chosen = profile.selectRelevantTools(
    MOCK_26_TOOLS,
    'chong ban pha gia',
    ['ket_qua_phan_loai', 'so_tay_questions'],
  );
  assert.equal(chosen.length, 6);
  const names = chosen.map((t) => t.name);
  assert.deepEqual(names.slice(0, 2), ['ket_qua_phan_loai', 'so_tay_questions']);
  assert.ok(names.includes('tra_chong_ban_pha_gia'));

  // Khi stickyToolNames nhiều hơn maxToolsPerTurn thì cắt đúng maxToolsPerTurn
  const small = createTenantProfile({ maxToolsPerTurn: 2 });
  const capped = small.selectRelevantTools(
    MOCK_26_TOOLS,
    'so sánh mã hs',
    ['tra_thue', 'kiem_tra_shtt', 'tra_co_form'],
  );
  assert.equal(capped.length, 2);
  assert.deepEqual(capped.map((t) => t.name), ['tra_thue', 'kiem_tra_shtt']);
});

test('11. selectRelevantTools: giữ đúng thứ tự gốc ổn định khi bằng điểm & an toàn với đầu vào rỗng', () => {
  const profile = createTenantProfile({ maxToolsPerTurn: 6 });
  const run1 = profile.selectRelevantTools(MOCK_26_TOOLS, '');
  const run2 = profile.selectRelevantTools(MOCK_26_TOOLS, '');
  assert.deepEqual(run1.map((t) => t.name), MOCK_26_TOOLS.slice(0, 6).map((t) => t.name));
  assert.deepEqual(run1, run2);

  assert.deepEqual(profile.selectRelevantTools(null, 'tra thue'), []);
  assert.deepEqual(profile.selectRelevantTools([], 'tra thue'), []);
});

test('12. docs/tech-radar.json: đúng chuẩn VIP 14 ngày (2026-12-03 -> 2026-12-17), Giờ Yên 23:00-07:00, không lộ IP/khóa', () => {
  const raw = readFileSync(join(ROOT, 'docs', 'tech-radar.json'), 'utf8');
  const radar = JSON.parse(raw);
  assert.equal(radar.schemaVersion, '1.1.0');
  assert.equal(radar.repo, 'zalo-bot');
  assert.equal(radar.updatedAt, '2026-12-03');
  assert.ok(Array.isArray(radar.invariants) && radar.invariants.length >= 3);
  assert.ok(Array.isArray(radar.radarItems) && radar.radarItems.length >= 1);

  const item = radar.radarItems.find((x) => x.id === 'zalo-bot:export-grade-agent-core');
  assert.ok(item, 'phải có mục zalo-bot:export-grade-agent-core');
  assert.equal(item.reviewCycleDays, 14);
  assert.equal(item.lastReviewedAt, '2026-12-03');
  assert.equal(item.xemLaiNgay, '2026-12-17');
  assert.ok(raw.includes('23:00-07:00'), 'tech-radar.json phải ghi rõ Giờ Yên 23:00-07:00');
  assert.doesNotMatch(raw, /\b192\.168\.\d+\.\d+|\b10\.\d+\.\d+\.\d+\b|\bsk-[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9]{20,}/);
});

test('13. core/export-tenant-adapter.js: gọn < 120 dòng (< 300 dòng Điều VI), không gọi .sendText/.sendVoice, không lộ tên miền riêng', () => {
  const src = readFileSync(join(ROOT, 'core', 'export-tenant-adapter.js'), 'utf8');
  const lineCount = (src.match(/\n/g) || []).length;
  assert.ok(lineCount < 120, `core/export-tenant-adapter.js dài ${lineCount} dòng (yêu cầu < 120, Điều VI < 300)`);
  assert.equal(src.includes('.sendText('), false, 'không được gọi .sendText (Điều I)');
  assert.equal(src.includes('.sendVoice('), false, 'không được gọi .sendVoice (Điều I)');
  assert.doesNotMatch(src, /uythacnhapkhau\.com|ngantin\.vn|\b192\.168\.\d+\.\d+/i);
});
