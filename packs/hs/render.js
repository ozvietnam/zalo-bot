// packs/hs/render.js — đổi kết quả JSON của Cổng OZ (MCP) thành chữ dễ đọc trên Zalo.
// Không bịa, không suy: chỉ hiển thị trường máy chủ trả về. Công cụ mới chưa có mẫu riêng vẫn hiển thị được
// nhờ bộ dựng chung (renderGeneric).
// Giao diện: mã HS in đậm, tiêu đề khối in đậm, cảnh báo màu — xem style.js.
import { fmtHs } from './format.js';
import { tenNuoc } from './input.js';
// Ngoại lệ có chủ ý với luật "gói chỉ import core/types.js": dùng đúng một bộ dò lộ của cửa gửi (Hiến pháp IX), không chép bản thứ hai.
import { findLeak, redact } from '../../core/redact.js';
import { cheSdt, DEFAULT_COMPANY_PHONES } from '../../core/sdt.js';
import { normVi } from '../../core/text.js';
import { hasInternalTerms, stripAngleAndCtrl } from '../../core/quyen-tool-policy.js';
import { b, balanceTags } from './style.js';
import { locCauHoiCong } from './cong-duyet-cau-hoi.js';
import { batNhanMucChot, docMucChot, dongMucChot, CAU_THU_LAI } from './muc-chot.js';

export const MAX_REPLY = 5600;   // ~3 tin Zalo

/** Bọc mã HS để nổi bật (chỉ khi là mã thật 6–8 số). */
const hs = (code) => {
  const clean = cleanSafe(code);
  if (!clean || clean.includes('***')) return '';
  const c = clean.replace(/\D/g, '');
  if (c.length === 6 || c.length === 8) return b(fmtHs(c));
  return c.length >= 4 && c.length <= 10 ? fmtHs(c) : '';
};

const LABELS = {
  hsCode: 'Mã HS', maHs: 'Mã HS', maDeXuat: 'Mã đề xuất', maKhai: 'Mã khai', maHaiQuan: 'Mã Hải quan áp',
  nameVi: 'Tên', tenVi: 'Tên', tenHang: 'Tên hàng', moTa: 'Mô tả', moTaEcus: 'Mô tả ECUS', moTaDayDu: 'Mô tả đầy đủ',
  customsDescription: 'Mô tả khai báo', banNhap: 'Bản nháp', cauHoi: 'Câu hỏi cần bổ sung',
  confidence: 'Độ tin cậy', doTinCay: 'Độ tin cậy', reasoning: 'Lý do', lyDo: 'Lý do', lapLuan: 'Lập luận',
  taxNkPreferential: 'NK ưu đãi (MFN)', taxNkTt: 'NK thông thường', taxVat: 'VAT', taxAcfta: 'ACFTA (biểu gốc)',
  unitVi: 'Đơn vị tính', donViTinh: 'Đơn vị tính',
  trangThai: 'Trạng thái', hieuLuc: 'Hiệu lực', soHieu: 'Số hiệu', ngayHieuLuc: 'Ngày hiệu lực',
  mucRuiRo: 'Mức rủi ro', den: 'Đèn rủi ro', nhanRuiRo: 'Rủi ro', ketLuan: 'Kết luận', tomTat: 'Tóm tắt', summary: 'Tóm tắt',
  canhBao: 'Cảnh báo', warnings: 'Cảnh báo', loi: 'Lỗi', thongBao: 'Thông báo', goiY: 'Gợi ý', maThayThe: 'Mã thay thế',
  canCu: 'Căn cứ', canCuPhapLy: 'Căn cứ pháp lý', girRulesApplied: 'Quy tắc GIR', vanBan: 'Văn bản', legalDocs: 'Văn bản',
  diemTuanThu: 'Điểm tuân thủ', compliance: 'Tuân thủ', score: 'Điểm', level: 'Mức',
  congVan: 'Bản nháp công văn', danY: 'Dàn ý lập luận', diemYeu: 'Điểm yếu', hoSoKemTheo: 'Hồ sơ kèm theo',
  dongHang: 'Dòng hàng', ketQua: 'Kết quả', ghiChu: 'Ghi chú', noteVi: 'Ghi chú', thuTuc: 'Thủ tục',
  kiemTraChuyenNganh: 'Kiểm tra chuyên ngành', giayPhep: 'Giấy phép', boQuanLy: 'Bộ quản lý', ministries: 'Bộ quản lý',
  content: 'Nội dung', noiDung: 'Nội dung', chapter: 'Chương', heading: 'Nhóm', chain: 'Cấp chú giải', source: 'Nguồn',
  dieu_kien: 'Điều kiện', dieuKien: 'Điều kiện', chinhSach: 'Chính sách', policyLines: 'Chính sách theo mã',
  policyLevel: 'Mức chính sách', vanBanQuanLy: 'Văn bản quản lý',
  sourceDocument: 'Nguồn', results: 'Kết quả', total: 'Tổng số', precedents: 'Tiền lệ', soThongBao: 'Số thông báo',
  ngayBanHanh: 'Ngày ban hành', coQuan: 'Cơ quan', tinhTrang: 'Tình trạng', thayThe: 'Thay thế bởi', suaDoi: 'Sửa đổi bởi',
  requiredDocuments: 'Chứng từ cần có', chungTu: 'Chứng từ', inspectionTypes: 'Loại kiểm tra', severity: 'Mức độ',
};

const SKIP = new Set(['nguon', 'chiPhi', 'nameZh', 'nameEn', 'levels', 'raw', 'isError', 'ok', 'id', 'sourceRefs',
  'relatedIds', 'origin', 'matchedBy', 'matchedAlias', 'verified', 'banQuyen', 'ghiCong', 'giayPhepNguon', 'embedding',
  'debug', 'timing', 'ms', 'version', 'phienBan', 'hoSoId', 'rankingSignals', 'found', 'coverage', 'parentCode',
  'noteType', 'level', 'noteEn', 'sourcePage', 'sen', 'nameZh', 'tenZh', 'cachDoc', 'treePath', 'siblingHsCodes', 'siblingGroupCodes']);

/** Điều kiện áp dụng của một dòng chính sách/giấy phép (Cổng có thể đặt tên dieu_kien hoặc dieuKien). */
const dieuKienOf = (o) => (o && typeof o === 'object' ? o.dieu_kien ?? o.dieuKien ?? null : null);

const label = (k) => LABELS[k] || String(k).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
const isHsKey = (k) => /^(hsCode|maHs|maDeXuat|maKhai|maHaiQuan|correctHs|candidateHs)$/.test(k);
// Chữ Hán/fullwidth — LLM backend của Cổng đôi khi lẫn vào lý do ("không dùng广泛 cho tủ điện").
const CJK = /[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/;
/** Câu dính ký tự Trung → bỏ cả mệnh đề đó (che tạm lỗi Cổng, chờ bên giữ hs-code-api sửa); không còn mệnh đề nào → '…'. */
function sachCau(s) {
  if (!CJK.test(s)) return s;
  const giu = String(s).split(/(?<=[.;!?])\s*/).filter((p) => !CJK.test(p));
  return giu.length ? giu.join(' ').trim() : '…';
}
export const clip = (s, n) => { const t = sachCau(String(s ?? '').replace(/\s+/g, ' ').trim()); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const scalar = (k, v) => {
  if (typeof v === 'boolean') return v ? 'có' : 'không';
  if (isHsKey(k)) {
    const c = cleanSafe(v);
    const d = c && !c.includes('***') ? c.replace(/\D/g, '') : '';
    return d.length >= 4 && d.length <= 10 ? fmtHs(d) : '—';
  }
  if (/confidence|doTinCay/i.test(k)) {
    if (typeof v === 'number') return Number.isFinite(v) && v >= 0 && v <= 100 ? `${v <= 1 ? Math.round(v * 100) : v}%` : '';
    if (typeof v === 'string' && /^\s*\d+(?:\.\d+)?%?\s*$/.test(v)) {
      const t = v.trim(), hasPct = t.endsWith('%'), n = Number(hasPct ? t.slice(0, -1) : t);
      return Number.isFinite(n) && n >= 0 && n <= 100 && !/^0\d/.test(t) ? `${hasPct ? n : (n <= 1 ? Math.round(n * 100) : n)}%` : '';
    }
    return '';
  }
  const s = cleanSafe(String(v).replace(/^[\s\-–]+/, ''));
  return s ? clip(s, 400) : '—';
};

/** Một dòng tóm tắt cho phần tử mảng là object (ưu tiên mã + tên). */
function itemLine(o) {
  if (o == null || typeof o !== 'object') return clip(cleanSafe(o), 300) || '—';
  const rawCode = o.hsCode || o.maHs || o.ma || o.soHieu || o.code;
  const code = cleanSafe(rawCode);
  const rawName = o.nameVi || o.tenVi || o.titleVi || o.ten || o.tenHang || o.title || o.tieuDe || o.moTa || o.messageVi || o.warningVi || o.noiDung || o.text || o.vi;
  const name = cleanSafe(String(rawName || '').replace(/^[\s\-–]+/, ''));
  const extra = [];
  const conf = (o.confidence != null || o.doTinCay != null) ? scalar('confidence', o.confidence ?? o.doTinCay) : '';
  if (conf) extra.push(conf);
  const tt = cleanSafe(o.trangThai);
  if (tt) extra.push(tt);
  const md = cleanSafe(o.mucDo || o.severity);
  if (md) extra.push(md);
  else if (/^(BLOCKING|NOTICE|WARNING|INFO)$/i.test(String(o.level || ''))) extra.push(String(o.level).toUpperCase());
  // Điều kiện phải đi CÙNG dòng: nghĩa vụ (vd giấy phép in) có thể chỉ áp cho một phần hàng thuộc mã.
  const dk = dieuKienOf(o);
  const dkClean = dk != null && dk !== '' ? cleanSafe(typeof dk === 'object' ? JSON.stringify(dk) : dk) : '';
  const dkText = dkClean ? ` — điều kiện: ${clip(dkClean, 300)}` : '';
  const noteClean = o.noteVi && o.noteVi !== rawName ? cleanSafe(o.noteVi) : '';
  const note = noteClean ? `: ${clip(noteClean, 300)}` : '';
  const isHsField = Boolean(o.hsCode || o.maHs);
  const hsDigits = isHsField && code && !code.includes('***') ? code.replace(/\D/g, '') : '';
  const codeShow = isHsField ? (hsDigits.length >= 4 && hsDigits.length <= 10 ? fmtHs(hsDigits) : '') : code;
  const head = [codeShow, name && clip(name, 260)].filter(Boolean).join(' — ');
  if (head) return `${extra.length ? `${head} (${extra.join(', ')})` : head}${dkText}${note}`;
  return Object.entries(o).filter(([k, v]) => !SKIP.has(k) && v != null && typeof v !== 'object').slice(0, 3)
    .map(([k, v]) => `${label(k)}: ${scalar(k, v)}`).join('; ');
}

/** Bộ dựng chung: duyệt object tối đa 3 tầng. */
export function renderGeneric(value, depth = 0, out = [], indent = '') {
  if (value == null) return out;
  if (typeof value !== 'object') { const s = cleanSafe(value); if (s) out.push(indent + clip(s, 600)); return out; }
  if (Array.isArray(value)) {
    for (const it of value.slice(0, 8)) out.push(`${indent}• ${itemLine(it)}`);
    if (value.length > 8) out.push(`${indent}… và ${value.length - 8} mục khác`);
    return out;
  }
  for (const [k, v] of Object.entries(value)) {
    if (SKIP.has(k) || v == null || v === '' || (Array.isArray(v) && !v.length)) continue;
    if (typeof v !== 'object') { out.push(`${indent}${label(k)}: ${scalar(k, v)}`); continue; }
    if (depth >= 2) { out.push(`${indent}${label(k)}: ${Array.isArray(v) ? `${v.length} mục` : itemLine(v)}`); continue; }
    if (Array.isArray(v) && v.every((x) => typeof x !== 'object')) {
      out.push(`${indent}${label(k)}: ${clip(v.map((x) => scalar(k, x)).join(', '), 500)}`);
      continue;
    }
    out.push(`${indent}${label(k)}:`);
    renderGeneric(v, depth + 1, out, `${indent}  `);
  }
  return out;
}

export const LOI_CONG = 'Cổng tra cứu gặp lỗi ở mục này, bạn thử lại sau ít phút nhé.';

// Chữ của lỗi hệ thống/truyền tải lọt vào thongBao: mã HTTP, MCP/JSON-RPC, mạng, stack, đường dẫn tệp mã.
const SYS_TEXT = /\bHTTP\s|\bMCP\s|JSON-RPC|\bE(?:CONN\w*|TIMEDOUT|NOTFOUND|AI_AGAIN|PIPE)\b|fetch failed|socket hang up|\bat\s+\S+\s+\(|[\w/.-]+\.(?:m?js|cjs|ts|py):\d+/i;
const DA_HOAN_DIEM = /ho[aà]n\s*[đd]i[eể]m|[đd]i[eể]m\s*[đd][aã]\s*(?:[đd][uư][oợ]c\s*)?ho[aà]n/i;
/** Câu dịch vụ của nhóm lỗi tài khoản OZ — dùng lại nguyên văn, không tự soạn câu khác. */
const CAU_TAI_KHOAN = 'Công cụ này cần tài khoản OZ — liên hệ quản trị bot để cấu hình.';
/** Mã lỗi Cổng OZ: tài khoản chưa đồng ý điều khoản thử nghiệm (OZV-2567). */
const CHUA_DONG_Y = /CHUA_DONG_Y/i;
const CHUA_DONG_Y_TB = /\bchua_dong_y\b|(?:dieu\s+khoan|ban)\s+thu\s+nghiem|\bchua\s+dong\s+y\b[\s\S]{0,80}\b(?:dieu\s+khoan|thu\s+nghiem|cong\s+oz)|\bm\d+-\d{4}(?:-\d+)?\b|dau\s+moi\s+oz/;
const hasInternalChuaDongY = (s) => CHUA_DONG_Y_TB.test(normVi(String(s ?? '').replace(/\\+[nrt]/gi, ' ')));
/** Cổng báo lỗi tài khoản "chưa đồng ý điều khoản" — quét đệ quy tối đa độ sâu 12 (giới hạn 512 nút) qua mọi chuỗi/mảng/object. */
export function laChuaDongY(r, depth = 0, seen = { n: 0 }) {
  if (r == null || depth > 12 || seen.n >= 512) return false;
  if (typeof r !== 'object') return typeof r === 'string' && (CHUA_DONG_Y.test(r) || hasInternalChuaDongY(r));
  seen.n += 1;
  const vals = Array.isArray(r) ? r : Object.values(r);
  for (const v of vals) {
    if (v == null) continue;
    if (typeof v === 'string') {
      if (CHUA_DONG_Y.test(v) || hasInternalChuaDongY(v)) return true;
    } else if (typeof v === 'object' && depth < 12 && laChuaDongY(v, depth + 1, seen)) {
      return true;
    }
  }
  return false;
}
/** Câu nghiệp vụ Cổng trả (gọi công cụ thành công, kể cả ok:false) được hiện cho khách nếu sạch; ngược lại null. */
export function businessText(s) {
  const raw = String(s ?? '').split(' | EN:')[0].trim();
  if (!raw || !isSafeText(raw)) return null;
  const c = cleanSafe(raw);
  return c || null;
}

const isSafeText = (s) => Boolean(s) && !hasInternalChuaDongY(s) && !hasInternalTerms(s) && !findLeak(s) && !SYS_TEXT.test(s);
export function cleanSafe(s) {
  const t = stripAngleAndCtrl(s == null ? '' : String(s)).trim();
  if (!isSafeText(t)) return '';
  const r = redact(t);
  const c = cheSdt(r, { allowPhones: DEFAULT_COMPANY_PHONES });
  return c === r.normalize('NFKC') ? r : c;
}

/** Dòng lỗi cho khách từ kết quả {ok:false, loi, thongBao}.
 *  - Lỗi truyền tải (gói bắt ngoại lệ → `transport: true`): câu cố định, chi tiết đã ở audit `tool` của lõi.
 *  - Lỗi nghiệp vụ (Cổng trả về, ví dụ "mã không tồn tại"): hiện như cũ, trừ khi chữ lộ nội bộ (businessText) → câu cố định.
 *  - Lỗi tài khoản CHUA_DONG_Y: thông báo gốc của Cổng chứa nội dung nội bộ (điều khoản thử nghiệm,
 *    đầu mối OZ) → KHÔNG hiện cho khách, chỉ trả câu dịch vụ của nhóm lỗi tài khoản (Hiến pháp IX).
 *  - `thongBaoKhach`: câu gói tự soạn, hiện nguyên văn. Hiến pháp IX. */
export function renderError(r) {
  const msg = String(r?.thongBao || r?.data?.thongBao || r?.text || '');
  const loi = [r?.loi, r?.error, r?.code, r?.data?.loi, r?.data?.error, r?.data?.code]
    .filter((v) => v != null && typeof v !== 'object').join(' ');
  const chuaDongY = laChuaDongY(r);
  const shown = r?.thongBaoKhach ? String(r.thongBaoKhach)
    : (chuaDongY ? CAU_TAI_KHOAN : (!r?.transport && businessText(msg)) || LOI_CONG);
  const lines = [`⚠️ ${clip(shown, 300)}`];
  // Nhánh tài khoản kiểm TRƯỚC nhánh hết điểm: mã CHUA_DONG_Y không chứa "DIEM", nhưng chặn cho
  // chắc để lỗi tài khoản không bao giờ rơi vào nhóm hết điểm.
  if (chuaDongY) {
    if (r?.thongBaoKhach) lines.push(CAU_TAI_KHOAN);   // không có thongBaoKhach thì dòng đầu đã là câu dịch vụ
  } else if (/DANG_NHAP|TAI_KHOAN|UNAUTH|401|403/i.test(`${loi} ${msg}`)) {
    lines.push(CAU_TAI_KHOAN);
  }
  if (!chuaDongY && /HET_DIEM|KHONG_DU_DIEM|DIEM/i.test(loi)) lines.push('Tài khoản OZ của bot đã hết điểm cho công cụ này.');
  if (r?.diemDaHoan && !DA_HOAN_DIEM.test(shown)) lines.push('Điểm đã được hoàn.');
  return lines.join('\n');
}

/**
 * Nhãn xuất xứ trong tin gửi khách — ĐÚNG MỘT cách nói cho mọi mẫu (issue #177, yêu cầu 3).
 * Khách đã nói nước → "xuất xứ JP". Khách chưa nói → nói rõ là giả định, kèm cách sửa,
 * vì mức thuế in ra phụ thuộc nước này (Điều III: số tiền phải có căn cứ trong lượt).
 */
export function nhanXuatXu(ma, giaDinh = false) {
  const c = cleanSafe(ma);
  const m = /^[A-Za-z]{2,3}$/.test(c) ? c.toUpperCase() : '';
  if (!m) return '';
  // KHÔNG dùng các câu kiểu "chưa có thông tin": bộ QA cấm (eval/qa-that/g4-mot-mot.json) vì khách
  // đọc tưởng tra cứu thất bại, trong khi thực tế mã và thuế đều đã tra được.
  //
  // Nhãn này NGẮN, đúng câu issue #177 yêu cầu ("ghi rõ giả định xuất xứ Trung Quốc"), và KHÔNG kèm
  // lời mời sửa. Lý do: nhãn nằm trong tiêu đề khối thuế, lượt nào cũng in. Hai lượt hỏi thuế liên
  // tiếp cùng một mã (ví dụ "HS 84137090" rồi "thuế bao nhiêu?") vốn đã giống nhau 0.77 — sát ngưỡng
  // 0.8 của lưới chống trùng ở cửa gửi (core/gate-decide.js) — nên mọi câu dài lặp y nguyên trong cả
  // hai lượt sẽ đẩy quá ngưỡng và tin thứ hai bị bỏ. Lời mời khách sửa nước đặt ở MỘT dòng riêng
  // (giong-quyen.js, và cảnh báo soát tờ khai ở packages.js gói 4), không nhồi vào tiêu đề.
  return giaDinh ? `giả định xuất xứ ${tenNuoc(m)}` : `xuất xứ ${m}`;
}

/** Các dòng "• …" thuế suất của một dòng biểu thuế (dùng chung cho gói 2 và form kết quả phân loại). */
function dongThueSuat(x, origin = 'CN') {
  const pct = (v) => {
    if (v == null || v === '') return '—';
    const s = cleanSafe(v);
    if (!s) return '—';
    return /^\d+(\.\d+)?$/.test(s) ? `${s}%` : s;
  };
  const l = [`• NK ưu đãi (MFN): ${pct(x.taxNkPreferential)}`];
  if (x.taxNkTt) l.push(`• NK thông thường: ${pct(x.taxNkTt)}`);
  const fo = x.acfta?.forOrigin || x.taxAcftaChina;
  if (fo) {
    const foOrigin = cleanSafe(fo.origin) || cleanSafe(origin) || 'CN';
    if (fo.eligible === true) l.push(`• ACFTA (C/O mẫu E, xuất xứ ${foOrigin}): ${pct(fo.rate)}`);
    else if (fo.eligible === false) l.push(`• {red}ACFTA xuất xứ ${foOrigin}: KHÔNG được hưởng → áp MFN{/red}`);
    else l.push(`• ACFTA xuất xứ ${foOrigin}: nhiều mức, cần tra dòng chi tiết`);
  }
  const vatNote = cleanSafe(x.vatReduction?.noteVi);
  if (x.taxVat) l.push(`• VAT: ${pct(x.taxVat)}${vatNote ? ` (${clip(vatNote, 160)})` : ''}`);
  return l;
}

/** Tra thuế: data có dạng /api/tax hoặc /api/search item. */export function renderTax(d, origin = 'CN') {
  if (!d || typeof d !== 'object') return null;
  const x = Array.isArray(d.results) ? d.results[0] : d;
  if (!x?.hsCode) return null;
  const hsClean = cleanSafe(x.hsCode);
  const hsDigits = hsClean && !hsClean.includes('***') ? hsClean.replace(/[.\s-]/g, '') : '';
  if (!/^\d{4,10}$/.test(hsDigits)) return null;
  const xName = cleanSafe(String(x.nameVi || '').replace(/^[\s\-–]+/, ''));
  const xUnit = cleanSafe(x.unitVi);
  const l = [`📦 ${hs(hsDigits)}${xName ? ` — ${clip(xName, 300)}` : ''}`];
  if (xUnit) l.push(`Đơn vị tính: ${xUnit}`);
  l.push('{b}💰 Thuế suất{/b}', ...dongThueSuat(x, origin));
  // Tóm tắt chính sách do AI của Cổng tổng hợp, chưa kiểm (nhanAi AI_CHUA_KIEM) không được dùng làm căn cứ → không hiện;
  // chính sách có căn cứ nằm ở mục "📋 Chính sách nhập khẩu" (renderPolicy).
  const w = x.warnings?.nhanAi === 'AI_CHUA_KIEM' ? null : x.warnings;
  const dkW = dieuKienOf(w) ?? dieuKienOf(x);
  const dkSafeW = cleanSafe(dkW != null && dkW !== '' ? (typeof dkW === 'object' ? JSON.stringify(dkW) : dkW) : '');
  const dkTextW = dkSafeW ? ` — điều kiện: ${clip(dkSafeW, 300)}` : '';
  const wSum = cleanSafe(w?.summary);
  const pByHs = cleanSafe(x.policyByHs);
  if (wSum) l.push(`${w.severity === 'HIGH' ? '{red}🔴{/red}' : '{orange}🟡{/orange}'} Lưu ý: ${clip(wSum, 300)}${dkTextW}`);
  else if (pByHs) l.push(`{orange}🟡 Lưu ý: ${clip(pByHs, 300)}{/orange}`);
  else if (x.hasPolicyWarning === false) l.push('Lưu ý: chưa có dữ liệu cảnh báo (không có nghĩa là không cần thủ tục).');
  return l.join('\n');
}

// Số hiệu văn bản: "36/2026/TT-BKHCN", "29/2025/TT-BKHCN-PL2", "37/2026/NĐ-CP".
const SO_HIEU = /\d{1,4}\/\d{4}\/[A-ZĐa-zđ0-9]+(?:-[A-ZĐa-zđ0-9]+)*/;
/** Văn bản gốc của một số hiệu (bỏ đuôi phụ lục "-PL2"). */
const goc = (s) => String(s || '').replace(/-PL\d+$/i, '');
const ngayVN = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : null; };

/**
 * Thủ tục nhập khẩu (tra_thu_tuc_nhap_khau) → { muc: [chính sách], vanBan: [{so, ten, tt}], cu } — chỉ dùng trường Cổng trả,
 * bỏ phần AI tổng hợp chưa kiểm (warnings) và dữ liệu kỹ thuật. null khi dữ liệu không đúng khuôn kết quả thủ tục.
 */
export function phanTichChinhSach(d) {
  if (!d || typeof d !== 'object') return null;
  if (!['kiemTraChuyenNganh', 'giayPhep', 'vanBanQuanLy', 'chinhSach'].some((k) => k in d)) return null;
  // Gộp theo văn bản gốc (bỏ "-PL2"); giữ bản có thông tin hiệu lực.
  const vb = new Map();
  for (const v of Array.isArray(d.vanBanQuanLy) ? d.vanBanQuanLy : []) {
    const so = cleanSafe(goc(v?.hieuLuc?.soHieu || v?.soHieu));
    if (!so) continue;
    if (!vb.has(so) || (!vb.get(so).hieuLuc && v.hieuLuc)) vb.set(so, { so, hieuLuc: v.hieuLuc || null });
  }
  /** Trạng thái hiệu lực của văn bản, viết bằng tiếng Việt. Rỗng = Cổng không nói (đừng bịa).
   *  Có cả `HET_HIEU_LUC_MOT_PHAN` (hết hiệu lực một phần) và `biBaiBoBoi`/`biTamNgungBoi`: bỏ qua hai
   *  trường này thì khách thấy một văn bản ĐÃ BỊ BÃI BỎ hiện như còn hiệu lực — lỗi pháp lý. */
  const trangThai = (so) => {
    const h = vb.get(goc(so))?.hieuLuc;
    if (!h?.tinhTrang) return '';
    if (h.tinhTrang === 'CON_HIEU_LUC') return 'còn hiệu lực';
    if (h.tinhTrang === 'HET_HIEU_LUC') {
      const thay = (h.biThayTheBoi || []).map(cleanSafe).filter(Boolean);
      return `hết hiệu lực${ngayVN(h.hetHieuLucTu) ? ` từ ${ngayVN(h.hetHieuLucTu)}` : ''}${thay.length ? `, thay bởi ${thay.join(', ')}` : ''}`;
    }
    if (h.tinhTrang === 'HET_HIEU_LUC_MOT_PHAN') {
      const bo = (h.biBaiBoBoi || []).map(cleanSafe).filter(Boolean);
      const ngung = (h.biTamNgungBoi || []).map(cleanSafe).filter(Boolean);
      return `hết hiệu lực một phần${bo.length ? `, đã bị bãi bỏ bởi ${bo.join(', ')}` : ''}${ngung.length ? `, tạm ngưng bởi ${ngung.join(', ')}` : ''}`;
    }
    return '';
  };
  const hetHieuLuc = (so) => /^hết hiệu lực/.test(trangThai(so));
  const muc = [];
  for (const p of d.chinhSach?.policyLines || []) {
    const raw = cleanSafe(p?.text);
    if (!raw) continue;
    let t = raw.replace(new RegExp(`\\s*[—–-]\\s*${SO_HIEU.source}\\s*$`), '').trim();
    // Ngoặc cuối chứa MỘT hoặc NHIỀU số hiệu văn bản ("(42/2019/TT-BCT & 34/2025/TT-BCT )") → bỏ:
    // mục "Văn bản dẫn tới chính sách" đã liệt kê, giữ lại chỉ là lặp lại (và có dấu cách thừa).
    let soDa = [];
    const ngoac = /\s*\(([^()]+)\)\s*$/.exec(t);
    if (ngoac) {
      const soTrong = ngoac[1].match(new RegExp(SO_HIEU.source, 'g')) || [];
      const bietDuoc = soTrong.length > 0 && soTrong.every((x) => vb.has(goc(x)));
      if (bietDuoc) { soDa = soTrong; t = t.slice(0, ngoac.index).trim(); }
    }
    // Văn bản gốc: ưu tiên trường có cấu trúc (`soHieu`) của Cổng; nếu không có thì lấy số hiệu CÒN
    // trong câu sau khi đã bỏ phần trích dẫn — không lấy từ câu đã bỏ, nếu không một dòng trích
    // nhiều văn bản sẽ bị gắn cảnh báo "đã hết hiệu lực" theo văn bản đầu tiên.
    const so = p.soHieu || (t.match(SO_HIEU) || [])[0] || null;
    if (so) soDa = [...new Set([...soDa, so])];
    // Cảnh báo "căn cứ đã hết hiệu lực" chỉ khi MỌI văn bản dòng này viện dẫn đều hết hiệu lực:
    // dòng trích hai văn bản (một còn hiệu lực, một đã bãi bỏ) thì không được gắn cảnh báo chung.
    if (soDa.length && soDa.every((x) => hetHieuLuc(x))) t += ' (căn cứ đã hết hiệu lực)';
    // Dòng chỉ có nhãn ("Danh mục liên quan") thì khách không hiểu phải làm gì → lấy lý do Cổng ghi kèm.
    const reason = cleanSafe(p.reasonVi);
    if (t.length < 25 && reason) t = `${t} — ${clip(reason, 200)}`;
    muc.push(clip(t, 260));
  }
  if (!muc.length) for (const k of d.kiemTraChuyenNganh || []) { const lb = cleanSafe(k?.label); if (lb) muc.push(clip(lb, 200)); }
  for (const g of d.giayPhep || []) {
    const ten = cleanSafe(typeof g === 'string' ? g : g?.ten || g?.label || g?.tenVi || g?.name);
    if (ten) muc.push(`Giấy phép: ${clip(ten, 200)}`);
  }
  const vanBan = [...vb.values()].map(({ so, hieuLuc: h }) => {
    const ten = cleanSafe(h?.ten);
    return { so, ten: ten ? clip(ten, 160) : null, tt: trangThai(so) };
  });
  // Cổng tự nói danh mục "chưa đối chiếu bản gốc" → không được khẳng định là đã dính chính sách.
  const lines = d.chinhSach?.policyLines || [];
  const chacChan = lines.some((p) => /chưa (?:xác minh|đối chiếu)|có thể thuộc diện|CÓ THỂ/i.test(String(p?.reasonVi || '')));
  return { muc: [...new Set(muc)], vanBan, cu: d.chinhSach?.policyBasisReview?.status === 'OUTDATED_BASIS', chacChan };
}

const CHUA_GHI_NHAN = 'Cổng OZ chưa ghi nhận chính sách quản lý chuyên ngành cho mã này (không có nghĩa là chắc chắn miễn thủ tục).';
const CANH_BAO_CU = '{orange}⚠️ Dữ liệu chính sách của mã này còn dẫn văn bản cũ — đối chiếu văn bản mới trước khi khai/đặt hàng.{/orange}';

/** Mục "📋 Chính sách nhập khẩu — <mã>" (gói 2): có dính chính sách không, là gì, văn bản nào dẫn tới. */
export function renderPolicy(d) {
  const cs = phanTichChinhSach(d);
  if (!cs) return null;
  const maClean = d.maHs ? cleanSafe(d.maHs) : '';
  const maDigits = maClean && !maClean.includes('***') ? maClean.replace(/[.\s-]/g, '') : '';
  const maFmt = /^\d{4,10}$/.test(maDigits) ? fmtHs(maDigits) : '';
  const l = [`{b}📋 Chính sách nhập khẩu${maFmt ? ` — ${maFmt}` : ''}{/b}`];
  if (!cs.muc.length) { l.push(`✅ ${CHUA_GHI_NHAN}`); return l.join('\n'); }
  // Cổng ghi "chưa đối chiếu bản gốc" thì không được khẳng định khách CHẮC chắn dính (Hiến chương VIII).
  l.push(cs.chacChan
    ? '{orange}⚠️ CÓ THỂ dính chính sách quản lý chuyên ngành — Cổng chưa đối chiếu bản gốc, nhân viên OZ cần xem lại:{/orange}'
    : '{red}⚠️ CÓ chính sách quản lý chuyên ngành:{/red}');
  for (const m of cs.muc) l.push(`• ${m}`);
  if (cs.vanBan.length) {
    l.push('{b}Văn bản dẫn tới chính sách:{/b}');
    for (const v of cs.vanBan) l.push(`• ${b(v.so)}${v.ten ? ` — ${v.ten}` : ''}${v.tt ? ` (${v.tt})` : ''}`);
  }
  if (cs.cu) l.push(CANH_BAO_CU);
  return l.join('\n');
}

// ——— Rủi ro nhãn hiệu (kiem_tra_shtt, kiem_tra_shtt_anh): xem ./render-shtt.js (tách ra để giữ Điều VI) ———

/** Dữ liệu một kết quả công cụ thành công ({ok, data}) — lỗi/không có → null. */
const duLieu = (r) => (r && r.ok !== false && !r.isError && !laChuaDongY(r) ? (r.data ?? r) : null);

/**
 * Form kết quả phân loại đầy đủ (mẫu chủ repo chọn 06/11) — code dựng, không qua AI biên tập:
 * 🔍 Hàng → ✅ Mã HS đề xuất (tên trong biểu, ĐVT, lý do) → 📝 Mô tả khai báo gợi ý → 💰 Thuế suất
 * → 🔴/✅ Chính sách quản lý (kèm văn bản) → 🔁 Mã khác cần cân nhắc → ⚠️ lưu ý. Mục nào Cổng lỗi/không có thì bỏ.
 * @param {{tenHang:string, maHs:string, phanLoai:object, thue?:object, thuTuc?:object, moTa?:object, xuatXu?:string}} o
 */
export function renderPhanLoaiDayDu({ tenHang, maHs, phanLoai, thue, thuTuc, moTa, xuatXu = 'CN', giaDinhXuatXu = false }) {
  const cleanPl = duLieu(phanLoai);
  const top = cleanPl && typeof cleanPl === 'object' ? cleanPl : {};
  const kq = top.ketQua && typeof top.ketQua === 'object' ? top.ketQua : top;
  const list = (Array.isArray(kq.results) && kq.results) || (Array.isArray(kq.suggestions) && kq.suggestions) || [];
  const maClean = cleanSafe(maHs);
  const maDigits = maClean && !maClean.includes('***') ? maClean.replace(/[.\s-]/g, '') : '';
  const maSach = /^\d{4,10}$/.test(maDigits) ? maDigits : '';
  const maCua = (x) => {
    const c = cleanSafe(x?.hs || x?.hsCode || x?.maHs);
    if (!c || c.includes('***')) return '';
    const d = c.replace(/[.\s-]/g, '');
    return /^\d{4,10}$/.test(d) ? d : '';
  };
  const lyDo = (x) => String(x?.reason || x?.reasoning || x?.lyDo || '').replace(/;?\s*Nguồn:.*$/i, '').trim();
  const chinh = (maSach && list.find((x) => maCua(x) === maSach)) || null;

  const ten = cleanSafe(tenHang) || 'Hàng tra cứu';
  const l = [`{b}🔍 Hàng:{/b} "${ten.length > 120 ? `${ten.slice(0, 120).replace(/\s+\S*$/, '')}…` : ten}"`, ''];
  const confVal = chinh?.confidence != null ? scalar('confidence', chinh.confidence) : '';
  const conf = confVal ? ` (${confVal})` : '';
  const mucFull = batNhanMucChot() ? docMucChot(phanLoai) : null;
  if (mucFull && !mucFull.daChot) {
    const chuyenGia = mucFull.muc === 'CAN_CHUYEN_GIA' || mucFull.muc === 'KHONG_RA_MA';
    l.push(`{b}${chuyenGia ? '🟠 Mã HS ứng viên' : '🟡 Mã HS đề xuất (chưa chốt)'}: ${maSach ? fmtHs(maSach) : '—'}{/b}${conf}`);
    const dong = dongMucChot(mucFull.muc);
    if (dong) l.push(dong);
  } else {
    l.push(`{b}✅ Mã HS đề xuất: ${maSach ? fmtHs(maSach) : '—'}{/b}${conf}`);
  }
  const t = duLieu(thue);
  const tx0 = t ? (Array.isArray(t.results) ? t.results[0] : t) : null;
  const tx = tx0?.hsCode ? tx0 : null;   // không đúng khuôn biểu thuế → bỏ mục thuế
  const txName = tx?.nameVi ? cleanSafe(String(tx.nameVi).replace(/^[\s\-–]+/, '')) : '';
  if (txName) l.push(`Tên trong biểu: ${clip(txName, 200)}`);
  const txUnit = cleanSafe(tx?.unitVi);
  if (txUnit) l.push(`Đơn vị tính: ${clip(txUnit, 80)}`);
  const ly = cleanSafe(lyDo(chinh) || lyDo(top) || lyDo(kq));
  if (ly) l.push(`Lý do: ${clip(ly, 300)}`);

  const mt = laChuaDongY(moTa) ? null : duLieu(moTa);
  const cauRaw = mt && String(mt.customsDescription || mt.moTaEcus || mt.moTa || mt.moTaBanNhap || mt.banNhapText || mt.banNhap || '').trim();
  const cau = cleanSafe(cauRaw);
  if (cau && cau !== 'true') {
    l.push('', '{b}📝 Mô tả khai báo gợi ý{/b}', clip(cau, 400));
    if (mt.banNhap === true) l.push('{orange}(Bản nháp — hồ sơ chưa đủ căn cứ, chưa dùng để khai){/orange}');
    const thieu = [
      ...(mt.descriptionMeta?.thieuTruong || []).map((x) => x?.labelVi),
      ...(Array.isArray(mt.cauHoi) ? mt.cauHoi.map((q) => (typeof q === 'string' ? q : q?.vi || q?.cauHoi || q?.questionVi || q?.nhanVi)) : []),
    ].map(cleanSafe).filter(Boolean);
    if (thieu.length) l.push(`Cần bổ sung: ${clip([...new Set(thieu)].join('; '), 300)}`);
  }

  // Khách chưa nói nước (`giaDinhXuatXu`) → nói rõ đây là GIẢ ĐỊNH, không in "xuất xứ CN" như dữ
  // kiện khách đã cung cấp (issue #177 yêu cầu 3; Điều III + Điều VIII).
  const xxNhan = xuatXu ? nhanXuatXu(xuatXu, giaDinhXuatXu) : '';
  if (tx) l.push('', `{b}💰 Thuế suất{/b}${xxNhan ? ` (${xxNhan})` : ''}`, ...dongThueSuat(tx, xuatXu));

  const cs = phanTichChinhSach(duLieu(thuTuc));
  if (cs) {
    if (cs.muc.length) {
      l.push('', cs.chacChan
        ? '{orange}⚠️{/orange} {b}Chính sách quản lý (có thể — Cổng chưa đối chiếu bản gốc){/b}'
        : '{red}🔴{/red} {b}Chính sách quản lý{/b}', ...cs.muc.map((m) => `• ${m}`));
      if (cs.vanBan.length) l.push(`• Văn bản: ${cs.vanBan.map((v) => `${v.so}${v.tt ? ` (${v.tt})` : ''}`).join(', ')}`);
      if (cs.cu) l.push(CANH_BAO_CU);
    } else {
      l.push('', '{b}✅ Chính sách quản lý{/b}', CHUA_GHI_NHAN);
    }
  }

  const khac = list.filter((x) => maCua(x) && maCua(x) !== maSach).slice(0, 3);
  if (khac.length) {
    l.push('', '{b}🔁 Mã khác cần cân nhắc{/b}');
    for (const x of khac) { const r = cleanSafe(lyDo(x)); l.push(`• ${b(fmtHs(maCua(x)))}${r ? ` — ${clip(r, 140)}` : ''}`); }
    l.push('Gõ mã 8 số để xem thuế + chính sách của mã đó.');
  }
  const cw = kq.confusionWarning;
  const cwRaw = typeof cw === 'string' ? cw : cw?.warningVi || cw?.messageVi || '';
  const cwText = cleanSafe(cwRaw);
  if (cwText) l.push('', `{orange}⚠️ ${clip(cwText, 240)}{/orange}`);
  return l.join('\n');
}
/** Danh sách mã từ tim_ma_hs. */
export function renderSearch(d) {
  const rows = d?.results || [];
  if (!rows.length) return null;
  const l = ['{b}🔎 Các mã phù hợp:{/b}'];
  for (const r of rows.slice(0, 8)) {
    const hsClean = cleanSafe(r.hsCode);
    const hsDigits = hsClean && !hsClean.includes('***') ? hsClean.replace(/\D/g, '') : '';
    if (!/^\d{4,10}$/.test(hsDigits)) continue;
    const fo = r.taxAcftaChina;
    const foRate = fo?.rate != null ? cleanSafe(fo.rate) : '';
    const acfta = fo ? (fo.eligible ? `ACFTA ${foRate || '—'}%` : 'ACFTA: không áp cho CN') : '';
    const name = cleanSafe(String(r.nameVi || '').replace(/^[\s\-–]+/, ''));
    const mfn = r.taxNkPreferential != null && r.taxNkPreferential !== '' ? cleanSafe(r.taxNkPreferential) : '';
    const vat = r.taxVat != null && r.taxVat !== '' ? cleanSafe(r.taxVat) : '';
    l.push(`• ${hs(hsDigits)}${name ? ` — ${clip(name, 160)}` : ''}`);
    l.push(`  MFN ${mfn || '—'}%${acfta ? ` · ${acfta}` : ''}${vat ? ` · VAT ${vat}` : ''}`);
  }
  const ca = (d.confusionAlerts || [])[0];
  const caWarn = cleanSafe(ca?.warningVi);
  if (caWarn) l.push(`{orange}⚠️ ${clip(caWarn, 240)}{/orange}`);
  return l.length > 1 ? l.join('\n') : null;
}

/**
 * Hiển thị một kết quả công cụ. renderer: tên bộ dựng riêng (tax/search) hoặc để trống → chung.
 */
export function renderResult(r, { title, renderer } = {}) {
  if (!r) return '⚠️ Không có kết quả.';
  const safeTitle = cleanSafe(title);
  if (r.ok === false || r.isError || laChuaDongY(r)) return (safeTitle ? `{b}${safeTitle}{/b}\n` : '') + renderError(r);
  const data = r.data ?? (r.text ? r.text : Object.fromEntries(Object.entries(r).filter(([k]) => !SKIP.has(k) && k !== 'text' && k !== 'data')));
  let body = null;
  if (renderer === 'tax') body = renderTax(data);
  if (renderer === 'search') body = renderSearch(data);
  if (renderer === 'policy') body = renderPolicy(data);   // tự có tiêu đề kèm mã HS
  const ownTitle = renderer === 'policy' && body;
  if (!body) body = typeof data === 'string' ? clip(cleanSafe(data), MAX_REPLY) : renderGeneric(data).join('\n');
  const warn = (r.canhBao || []).map((c) => cleanSafe(typeof c === 'string' ? c : c?.thongBao || c?.noteVi || c?.message)).filter(Boolean);
  const parts = [safeTitle && !ownTitle ? `{b}${safeTitle}{/b}` : null, body || '(không có dữ liệu)'];
  if (warn.length) parts.push(`{orange}⚠️ ${clip(warn.join('; '), 400)}{/orange}`);
  const diemRaw = r.chiPhi?.diem;
  const diemStr = String(diemRaw ?? '').trim();
  if (/^\d+(?:\.\d+)?$/.test(diemStr) && Number(diemStr) > 0 && Number(diemStr) < 10000) {
    parts.push(`({yellow}Trừ ${diemStr} điểm tài khoản OZ{/yellow})`);
  }
  return parts.filter(Boolean).join('\n');
}

/**
 * Kết quả phân loại (phan_loai_hs / ket_qua_phan_loai / bo_sung_du_kien) — GỌN cho Zalo:
 * trạng thái, tối đa 3 mã kèm lý do ngắn, tối đa 5 câu cần hỏi, văn bản căn cứ. Bỏ dữ liệu kỹ thuật (engine, dossier…).
 */
export function renderClassify(r, { title, hoSoThuocTinh = null } = {}) {
  if (!r) return '⚠️ Không có kết quả.';
  const safeTitle = cleanSafe(title);
  if (r.ok === false || r.isError || laChuaDongY(r)) return (safeTitle ? `${safeTitle}\n` : '') + renderError(r);
  const top = r.data && typeof r.data === 'object' ? r.data : r;
  const kq = top.ketQua && typeof top.ketQua === 'object' ? top.ketQua : top;
  const st = top.trangThai || r.trangThai;
  if (st === 'DANG_XU_LY') return `${safeTitle ? `${safeTitle}\n` : ''}⏳ Đang xử lý, bot sẽ gửi kết quả khi xong.`;
  if (st === 'LOI') {
    if (laChuaDongY(r) || laChuaDongY(top) || laChuaDongY(kq)) return (safeTitle ? `${safeTitle}\n` : '') + renderError(laChuaDongY(r) ? r : (laChuaDongY(top) ? top : kq));
    const tb = clip(businessText(top.thongBao) || 'Phân loại thất bại.', 200);
    return `${safeTitle ? `${safeTitle}\n` : ''}⚠️ ${tb}${top.daHoanDiem && !DA_HOAN_DIEM.test(tb) ? ' Điểm đã được hoàn.' : ''}`;
  }

  const status = String(kq.status || ''), kl = kq.hoSo?.ketLuan || top.hoSo?.ketLuan;
  const canHoi = st === 'CAN_DU_KIEN' || status === 'NEED_FACTS' || kl?.trangThai === 'THIEU_DU_KIEN';
  const canChuyenGia = status === 'NEEDS_EXPERT' || kq.nextAction?.type === 'HUMAN_REVIEW';
  const list = (Array.isArray(kq.results) && kq.results) || (Array.isArray(kq.suggestions) && kq.suggestions) || [];
  const l = [];
  if (safeTitle) l.push(`{b}${safeTitle}{/b}`);
  const muc = batNhanMucChot() ? docMucChot(r) : null;
  if (muc?.muc === 'THU_LAI' && !list.length) {
    l.push(CAU_THU_LAI);
    return l.join('\n');
  }

  if (list.length) {
    const head = canHoi ? 'Mã có thể (chưa chốt, cần thêm thông tin):' : canChuyenGia ? 'Mã có thể (cần chuyên gia xem lại):' : muc && !muc.daChot ? 'Mã đề xuất (CHƯA CHỐT, anh/chị cần xác nhận):' : '✅ Mã đề xuất:';
    l.push(`{b}${head}{/b}`);
    list.slice(0, 3).forEach((x, i) => {
      const codeClean = cleanSafe(x.hs || x.hsCode || x.maHs);
      const codeDigits = codeClean && !codeClean.includes('***') ? codeClean.replace(/[.\s-]/g, '') : '';
      const codeFmt = /^\d{4,10}$/.test(codeDigits) ? fmtHs(codeDigits) : '—';
      const confVal = x.confidence != null ? scalar('confidence', x.confidence) : '';
      const conf = confVal ? ` (${confVal})` : '';
      l.push(`${i + 1}. {b}${codeFmt}{/b}${conf}`);
      const why = cleanSafe(String(x.reason || x.reasoning || x.lyDo || '').replace(/;?\s*Nguồn:.*$/i, ''));
      if (why) l.push(`   ${clip(why, 180)}`);
    });
  } else if (pickCode(kq)) {
    l.push(`${muc && !muc.daChot ? 'Mã đề xuất (CHƯA CHỐT):' : '✅ Mã đề xuất:'} {b}${fmtHs(pickCode(kq))}{/b}`);
  }

  const rawQs = (Array.isArray(top.hoi) && top.hoi) || kq.nextAction?.questions || (Array.isArray(kl?.cauHoi) && kl.cauHoi) || [];
  const qs = locCauHoiCong(rawQs, { hoSoThuocTinh, results: list })
    .map((q) => cleanSafe(typeof q === 'string' ? q : q.questionVi || q.question || q.cauHoi || q.vi || q.nhanVi || ''))
    .filter(Boolean);
  if (canHoi && qs.length) {
    l.push('', '{b}❓ Cần bạn cho biết thêm:{/b}');
    qs.slice(0, 5).forEach((q, i) => l.push(`${i + 1}. ${clip(q, 160)}`));
  } else if (canChuyenGia && kq.nextAction?.reasonVi) {
    const rVi = cleanSafe(kq.nextAction.reasonVi);
    if (rVi) l.push('', `{orange}⚠️ ${clip(rVi, 220)}{/orange}`);
  }
  const cw = kq.confusionWarning;
  const cwText = cleanSafe(typeof cw === 'string' ? cw : cw?.warningVi || cw?.messageVi || '');
  if (cwText) l.push('', `{orange}⚠️ ${clip(cwText, 200)}{/orange}`);
  const vb = cleanSafe(kq.canCuPhapLy?.vanBan?.soHieu);
  if (vb) l.push('', `Căn cứ phân loại: {b}${vb}{/b}`);
  if (l.length <= (safeTitle ? 1 : 0)) l.push(clip(businessText(top.thongBao) || 'Chưa có kết quả rõ ràng.', 200));
  return l.join('\n');
}

function pickCode(d) {
  const c = cleanSafe(d?.maDeXuat || d?.hsCode || d?.maHs);
  const digits = c && !c.includes('***') ? c.replace(/[.\s-]/g, '') : '';
  return /^\d{8}$/.test(digits) ? digits : null;
}

/**
 * Rút gọn tin trả lời cho Zalo.
 * Phải cân bằng thẻ định dạng TRƯỚC khi cắt, nếu không người dùng sẽ thấy literal "{b}".
 */
export function clipReply(s) {
  const t = String(s || '');
  if (t.length <= MAX_REPLY) return t;
  const cut = balanceTags(t.slice(0, MAX_REPLY - 40));
  return `${cut}\n… (đã rút gọn, xem đầy đủ trên Cổng OZ)`;
}

// Dòng phòng vệ thương mại (CBPG, chống trợ cấp, tự vệ, chống lẩn tránh) trong kết quả thuế/thủ tục.
const PVTM = /chống bán phá giá|bán phá giá|\bCBPG\b|chống trợ cấp|biện pháp tự vệ|thuế tự vệ|chống lẩn tránh|phòng vệ thương mại|anti-?dumping|countervailing|safeguard|anti-?circumvention/i;
export const NHAC_PVTM = '⚖️ Phạm vi CBPG/tự vệ tính theo MÔ TẢ sản phẩm trong quyết định của Bộ Công Thương (dải độ dày, khổ, thành phần…), không chỉ theo mã HS — hàng gần ranh giới thì xin Cục Phòng vệ thương mại xác định bằng văn bản.';

/** Có dòng phòng vệ thương mại trong một trong các kết quả → trả câu nhắc phạm vi theo mô tả; không thì ''. */
export function nhacPhongVe(...results) {
  return results.some((r) => r && r.ok !== false && !r.isError && PVTM.test(JSON.stringify(r.data ?? r))) ? NHAC_PVTM : '';
}
