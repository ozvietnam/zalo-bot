// Tri thức & biểu giá tĩnh cho gói CSKH bốn nấc (Hiến pháp III & V).
// Mọi con số giá/cước/phí/học phí ở đây được nạp vào `evidence` để `gate.send` kiểm tra `moneyCheck: true`.

export const HOTLINE = '0972 433 318';

export const SAN_TMDT = Object.freeze({
  1688: { id: '1688', name: '1688.com', url: 'https://1688.com', desc: 'mua sỉ tận xưởng sản xuất nội địa Trung Quốc' },
  taobao: { id: 'taobao', name: 'Taobao.com', url: 'https://taobao.com', desc: 'mua lẻ, thử mẫu, thời trang đa dạng mẫu mã' },
  tmall: { id: 'tmall', name: 'Tmall.com', url: 'https://tmall.com', desc: 'hàng thương hiệu chính hãng có chứng từ' },
  alibaba: { id: 'alibaba', name: 'Alibaba.com', url: 'https://alibaba.com', desc: 'nhà xuất khẩu quốc tế lớn, hợp đồng B2B' },
});

export const BIEU_CUOC = Object.freeze({
  cuocToiThieu: 35000,
  nguongLoLonKg: 5000,
  nguongLoLonCbm: 30,
  bacKg: [
    { min: 0, max: 10, label: '< 10 kg', hn: 28000, hcm: 32000 },
    { min: 10, max: 100, label: '10–99 kg', hn: 25650, hcm: 29500 },
    { min: 100, max: 500, label: '100–499 kg', hn: 22000, hcm: 26000 },
    { min: 500, max: 5000, label: '500–4.999 kg', hn: 18500, hcm: 22500 },
  ],
  bacCbm: [
    { min: 0, max: 5, label: '< 5 m3', hn: 2400000, hcm: 2800000 },
    { min: 5, max: 30, label: '5–29 m3', hn: 2100000, hcm: 2500000 },
  ],
  duongBoVsBien: {
    bo: 'Đường bộ (3–5 ngày): tính theo kg, phù hợp hàng gọn, cần gấp hoặc lô vừa',
    bien: 'Đường biển (12–18 ngày): tính theo m3 (CBM), tối ưu chi phí cho hàng cồng kềnh hoặc lô lớn',
  },
});

export const TU_KHOA_NGANH = Object.freeze([
  { key: 'may hut chan khong', vi: 'máy hút chân không gia đình', zh: '家用真空机' },
  { key: 'ep nuoc mia', vi: 'máy ép nước mía', zh: '甘蔗榨汁机' },
  { key: 'balo hoc sinh', vi: 'balo học sinh', zh: '学生书包' },
  { key: 'do choi tre em', vi: 'đồ chơi trẻ em', zh: '儿童玩具' },
  { key: 'do gia dung', vi: 'đồ gia dụng', zh: '家居用品' },
  { key: 'quan ao', vi: 'quần áo thời trang', zh: '服装' },
  { key: 'may bom nuoc', vi: 'máy bơm nước', zh: '水泵' },
]);

export const CAM_NANG_NAC_2 = Object.freeze({
  url: 'https://uythacnhapkhau.com/cam-nang-tu-nhap-hang-1688',
  bonTieuChi: [
    'Biểu tượng Đầu trâu (牛头): xưởng sản xuất trực tiếp đã được Alibaba xác minh thực địa & vốn điều lệ',
    'Cấp bậc huân chương / từ 3 kim cương hoặc 1 vương miện trở lên',
    'Thâm niên hoạt động tối thiểu >= 3 năm trên sàn',
    'Tỷ lệ khách quay lại mua (回头率) đạt >= 20%',
  ],
  phanBiet: 'Tên nhà máy trực tiếp thường có 制造 / 厂 / 制衣 / 电子厂; công ty thương mại trung gian có 贸易 / 商贸.',
  timAnh: 'Mở app 1688/Taobao trên điện thoại (hoặc web máy tính), bấm biểu tượng máy ảnh trên thanh tìm kiếm và tải ảnh sản phẩm mẫu lên để lọc các xưởng trùng khớp ạ.',
  dichWeb: 'Anh/chị bật tính năng Dịch sang tiếng Việt tích hợp sẵn trên trình duyệt Google Chrome kết hợp tiện ích hỗ trợ đặt hàng của OZ để xem giá và thông số trên 1688/Taobao thuận tiện hơn ạ.',
});

export const DICH_VU_UY_THAC = Object.freeze({
  tyLe: '1%–3%',
  phiToiThieu: 2000000,
  damPhan: '3%–10%',
  namBuoc: [
    '1. Tiếp nhận bảng kê yêu cầu hàng hóa (RFQ) và thông số kỹ thuật',
    '2. Văn phòng OZ tại Quảng Châu/Bằng Tường tìm và so sánh 3–5 xưởng gốc uy tín',
    '3. Đàm phán giá sỉ tối ưu (mục tiêu tốt hơn 3%–10% so với giá niêm yết) & lấy mẫu kiểm tra chất lượng (ảnh/video)',
    '4. Ký hợp đồng ủy thác và thanh toán ngoại thương hợp pháp',
    '5. Vận chuyển chính ngạch về Việt Nam và xuất hóa đơn đỏ VAT đầy đủ cho doanh nghiệp',
  ],
  layMau: 'OZ hỗ trợ đặt hàng mẫu về kho tại Trung Quốc, chụp ảnh và quay video kiểm tra chất lượng thực tế trước khi anh/chị đặt cọc toàn bộ lô hàng ạ.',
  hoaDonVat: 'Ủy thác nhập khẩu chính ngạch qua OZ cam kết 100% có hóa đơn đỏ VAT đầu vào hợp pháp, thông quan chứng từ đầy đủ mang tên doanh nghiệp ạ.',
});

export const KHOA_HOC_1_1 = Object.freeze({
  maGoi: 'KHOA_1_1',
  ten: 'Khóa đào tạo nhập khẩu chính ngạch thực chiến 1-1',
  hocPhi: 15000000,
  soBuoi: 10,
  hinhThuc: 'Kèm 1-1 (1 giảng viên chuyên gia OZ kèm 1 học viên), Online Google Meet/Zoom hoặc Offline tại văn phòng OZ',
  hocPhan: [
    '1. Học phần 1: Săn nguồn 1688 OEM/ODM & đàm phán hợp đồng ngoại thương (Sales Contract, Invoice, Packing List)',
    '2. Học phần 2: Thanh toán quốc tế an toàn (T/T, L/C, Alipay doanh nghiệp) & kiểm soát rủi ro tỷ giá',
    '3. Học phần 3: Phân loại mã HS, tính thuế NK/VAT/TTĐB & thủ tục kiểm tra chất lượng chuyên ngành',
    '4. Học phần 4: Thực hành truyền hồ sơ khai báo hải quan điện tử VNACCS với dữ liệu thực tế',
    '5. Học phần 5: Quản trị chi phí logistics, chọn hãng tàu/forwarder & xử lý phân luồng Vàng/Đỏ',
  ],
  camKet: 'Hỗ trợ tư vấn trọn đời, đồng hành lô hàng đầu tiên; hoàn tiền 100% nếu sau buổi 2 thấy không phù hợp.',
});

export const NAP_DIEM_500K = Object.freeze({
  maGoi: 'NAP_DIEM_500K',
  ten: 'Gói nạp điểm tra cứu HS & thủ tục OZ (500 điểm)',
  soTien: 500000,
  soDiem: 500,
});

export function formatVnd(amount) {
  const n = Math.round(Number(amount) || 0);
  return `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} đ`;
}

export function formatPlatforms(normText) {
  if (/\b(mua le|thu vai mau|vay|thoi trang le|taobao)\b/.test(normText)) {
    return `• ${SAN_TMDT.taobao.name} (${SAN_TMDT.taobao.url}): phù hợp ${SAN_TMDT.taobao.desc}.`;
  }
  if (/\b(hang hieu|chinh hang|co giay to|tmall)\b/.test(normText)) {
    return `• ${SAN_TMDT.tmall.name} (${SAN_TMDT.tmall.url}): chuyên ${SAN_TMDT.tmall.desc}.`;
  }
  if (/\b(xuat khau|quoc te|b2b|alibaba)\b/.test(normText)) {
    return `• ${SAN_TMDT.alibaba.name} (${SAN_TMDT.alibaba.url}): phù hợp ${SAN_TMDT.alibaba.desc}.`;
  }
  return [
    `• Sỉ tận xưởng: ${SAN_TMDT[1688].name} (${SAN_TMDT[1688].url}) — ${SAN_TMDT[1688].desc}`,
    `• Mua lẻ/thử mẫu: ${SAN_TMDT.taobao.name} (${SAN_TMDT.taobao.url}) · Chính hãng: ${SAN_TMDT.tmall.name} (${SAN_TMDT.tmall.url}) · Quốc tế: ${SAN_TMDT.alibaba.name} (${SAN_TMDT.alibaba.url})`,
  ].join('\n');
}
