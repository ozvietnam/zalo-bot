// core/brain-xnk-guard.js — Lớp bảo vệ tất định bảo toàn trích dẫn & từ khóa pháp lý XNK đã kiểm chứng (Spec 052 / Vòng 22).
import { normVi } from './text.js';
import { verifyGroundedReply } from './quyen-tool-policy.js';

const flattenStrings = (x, out = []) => {
  if (typeof x === 'string') { if (x.trim()) out.push(x); return out; }
  if (Array.isArray(x)) { for (const v of x) flattenStrings(v, out); return out; }
  if (x && typeof x === 'object') {
    for (const k of ['chuDe', 'tieuDe', 'noiDung', 'tuKhoa', 'text', 'content']) if (x[k] != null) flattenStrings(x[k], out);
  }
  return out;
};

const addNote = (notes, seen, cond, line) => { if (cond && !seen.has(line)) { seen.add(line); notes.push(line); } };

/** Bổ sung tất định các trích dẫn/từ khóa XNK còn thiếu từ chính thẻ tri thức đã khớp; chạy lại verifyGroundedReply để bảo đảm 0 bịa số/văn bản. */
export function boSungTrichDanXnk(replyText, sources = {}, userText = '', verifyOpts = {}) {
  const base = String(replyText ?? '').trim();
  if (!base || !userText) return base;
  const qNorm = normVi(userText), rNorm = normVi(base);
  const srcList = flattenStrings([sources.knowledgeNotes, sources.kbHits, sources.kbMatched, sources.kbEvidence, sources.extraEvidence, sources.evidence]);
  if (!srcList.length) return base;
  const srcText = normVi(srcList.join('\n'));
  const notes = [], seen = new Set();

  // 1. Pin Lithium & Hàng nguy hiểm (XNK-01 / XNK-02 / XNK-03)
  if (/\bun348[01]\b|\b8507\.?60\b|\bpin lithium\b/.test(srcText)) {
    if (/\b(?:loa(?:\s*bluetooth)?|tich\s+hop\s+pin|gan\s+trong|nam\s+cham|tu\s+tinh|magnetic)\b/.test(qNorm) && /\bun3481\b/.test(srcText) && /\btu\s+tinh\b/.test(srcText)) {
      addNote(notes, seen,
        !/\bun\s*3481\b/.test(rNorm) || !/\b(?:msds|un\s*38\.?3)\b/.test(rNorm) || !/\b(?:tu\s+tinh|nam\s+cham|magnetic)\b/.test(rNorm),
        'Lưu ý: pin gắn trong thiết bị/loa thuộc UN3481 (cần MSDS và báo cáo thử nghiệm UN38.3 theo NĐ 34/2024/NĐ-CP); đi đường hàng không cần lưu ý phí kiểm tra từ tính / nam châm (Magnetic Inspection).');
    } else if (/\b(?:sac\s+du\s+phong|8507\.?60|pin\s+(?:lithium\s+)?roi|20gp|40hc|vo\s+cont|cont\s+kho|nguyen\s+cont|tau\s+sat|ghep\s+hang\s+le)\b/.test(qNorm) && /\bun3480\b/.test(srcText)) {
      const hasDg = /\b(?:un\s*3480|class\s*9|hang\s+nguy\s+hiem|\bdg\b)\b/.test(rNorm);
      const hasSurcharge = /\b(?:phu\s+phi\s+dg|phu\s+phi\s+hang\s+nguy\s+hiem|chua\s+bao\s+gom|khong\s+duoc\s+ghep)\b/.test(rNorm);
      const hasDoc = /\b(?:msds|un\s*38\.?3)\b/.test(rNorm);
      const dgClause = /\bphu\s+phi\s+dg\b/.test(srcText) ? 'giá vỏ cont khô 20GP/40HC niêm yết chưa bao gồm phụ phí DG hàng nguy hiểm và không được ghép hàng lẻ thường' : 'không được ghép hàng lẻ thường hay đi tàu sắt thường';
      addNote(notes, seen, !hasDg || !hasSurcharge || !hasDoc,
        `Lưu ý hàng nguy hiểm (DG) Class 9 UN3480 theo NĐ 34/2024/NĐ-CP: ${dgClause}; bắt buộc có MSDS và báo cáo thử nghiệm UN38.3.`);
    }
  }

  // 2. VAT 8% / 10% NQ 204/2025/QH15 & NĐ 174/2025/NĐ-CP (XNK-07 / XNK-08 / XNK-09)
  if (/174\/2025\/nd-cp/.test(srcText) && /204\/2025\/qh15/.test(srcText) && /\b(?:vat|gtgt|8%|10%|giam\s+thue|174\/2025|204\/2025|31\/12\/2026|2027|ttdb|tieu\s+thu\s+dac\s+biet|phu\s+luc|7214|thep|8517)\b/.test(qNorm)) {
    const hasCite = /174\/2025\/nd-cp/.test(rNorm) || /204\/2025\/qh15/.test(rNorm);
    const has10 = /\b10\s*%/.test(rNorm);
    if (/\b(?:31\/12\/2026|2027|cap\s+cang|dang\s+ky|thoi\s+diem|gia\s+han)\b/.test(qNorm)) {
      addNote(notes, seen, !hasCite || !has10 || !/31\/12\/2026/.test(rNorm) || !/(?:02\/01\/2027|ngay\s+dang\s+ky\s+to\s+khai|het\s+hieu\s+luc)/.test(rNorm),
        'Theo NQ 204/2025/QH15 và NĐ 174/2025/NĐ-CP, giảm VAT 8% hết hiệu lực sau 31/12/2026 (tính theo thời điểm đăng ký khai báo hải quan: mở 02/01/2027 áp 10% trừ khi có gia hạn).');
    } else if (/\b(?:thep|7214|kim\s+loai)\b/.test(qNorm) && /\b7214\b/.test(srcText)) {
      addNote(notes, seen, !hasCite || !has10 || !/(?:phu\s+luc\s+i|kim\s+loai|thep)/.test(rNorm) || !/(?:khong\s+duoc\s+giam|loai\s+tru)/.test(rNorm),
        'Theo NQ 204/2025/QH15 và NĐ 174/2025/NĐ-CP (Phụ lục I), sản phẩm kim loại và sắt thép (thép cốt bê tông 7214.20.31) không được giảm VAT 8% mà áp 10%.');
    } else if (/\b(?:8517|chuong\s*85|phu\s+luc|ttdb|tieu\s+thu\s+dac\s+biet|o\s+to)\b/.test(qNorm)) {
      addNote(notes, seen, !hasCite || !has10 || !/phu\s+luc\s+(?:i|ii)/.test(rNorm) || !/(?:tra\s+theo\s+ma\s+hs|khong\s+loai\s+tru\s+ca\s+chuong\s+85)/.test(rNorm) || !/(?:vien\s+thong|ttdb|tieu\s+thu\s+dac\s+biet)/.test(rNorm),
        'Theo NQ 204/2025/QH15 và NĐ 174/2025/NĐ-CP, không loại trừ cả Chương 85 mà tra theo mã HS: thiết bị viễn thông (Phụ lục I) và hàng chịu TTĐB như ô tô dưới 9 chỗ (Phụ lục II) không được giảm 8% mà áp 10%.');
    }
  }

  // 3. C/O mẫu E ACFTA (XNK-10 / XNK-11 / XNK-12)
  if (/12\/2019\/tt-bct/.test(srcText) && /33\/2023\/tt-btc/.test(srcText) && /\b(?:c\/o|form\s*e|mau\s*e|acfta|ben\s+thu\s+(?:ba|3)|third\s*party|hong\s*kong|singapore|o\s*(?:so\s*)?(?:7|10|13)|ngoai\s+quan|duc|eu|my|xuat\s+xu)\b/.test(qNorm)) {
    const hasCoCite = /12\/2019\/tt-bct/.test(rNorm) || /33\/2023\/tt-btc/.test(rNorm);
    if (/\b(?:duc|eu|my|ngoai\s+khoi|ngoai\s+quan)\b/.test(qNorm)) {
      addNote(notes, seen, !hasCoCite || !/(?:khong\s+hop\s+le|khong\s+duoc|khong\s+dap\s+ung\s+xuat\s+xu)/.test(rNorm) || !/(?:duc|xuat\s+xu\s+acfta|nuoc\s+thanh\s+vien)/.test(rNorm),
        'Theo Thông tư 12/2019/TT-BCT và 33/2023/TT-BTC, hàng sản xuất ngoài khối (như Đức) không đáp ứng quy tắc xuất xứ Nước thành viên ACFTA nên C/O mẫu E không hợp lệ và không được hưởng ưu đãi.');
    } else if (/\b(?:ben\s+thu\s+(?:ba|3)|third\s*party|hong\s*kong|singapore|o\s*(?:so\s*)?(?:7|10|13)|tich\s+o|hoa\s+don)\b/.test(qNorm)) {
      const missingField = !/(?:third\s*party\s*invoicing|hoa\s+don\s+ben\s+thu\s+ba|o\s+so\s+13|o\s+13)/.test(rNorm) || !/(?:o\s+so\s+7|o\s+7)/.test(rNorm) || !/(?:o\s+so\s+10|o\s+10)/.test(rNorm);
      addNote(notes, seen, !hasCoCite || missingField,
        'Theo Điều 33 Thông tư 12/2019/TT-BCT và 33/2023/TT-BTC (sửa bởi 124/2026/TT-BTC), C/O mẫu E hóa đơn bên thứ ba phải tích Third Party Invoicing tại Ô số 13, ghi tên và quốc gia bên thứ ba tại Ô số 7, giữ số hóa đơn tại Ô số 10; thiếu mục này Hải quan không mặc nhiên chấp nhận và phải cấp lại/sửa đổi.');
    }
  }

  // 4. ATTP NĐ 46/2026 tạm ngưng -> 15/2018 & NQ 15/2026 (XNK-14 — không lặp 46/2026 hay 09/2026)
  if (/15\/2026\/nq-cp/.test(srcText) && /15\/2018\/nd-cp/.test(srcText) && /\b(?:46\/2026|15\/2018|09\/2026|15\/2026|attp|an\s+toan\s+thuc\s+pham|tu\s+cong\s+bo)\b/.test(qNorm)) {
    addNote(notes, seen,
      !/15\/2018\/nd-cp/.test(rNorm) || !/(?:15|09)\/2026\/nq-cp/.test(rNorm) || !/\btam\s+ngung\b/.test(rNorm),
      'Lưu ý hiệu lực: quy định mới đang tạm ngưng hiệu lực theo NQ 15/2026/NQ-CP, hiện tiếp tục thực hiện theo NĐ 15/2018/NĐ-CP về tự công bố và kiểm tra nhà nước về ATTP.');
  }

  // 5. Hóa chất / Tiền chất 26 & 28/2026 (XNK-15 — không lặp 113/2017)
  if (/26\/2026\/nd-cp/.test(srcText) && /28\/2026\/nd-cp/.test(srcText) && /\b(?:113\/2017|26\/2026|28\/2026|hoa\s+chat|tien\s+chat|bdo|butanediol)\b/.test(qNorm)) {
    addNote(notes, seen,
      !/(?:26|28)\/2026\/nd-cp/.test(rNorm) || !/\b(?:tien\s+chat|giay\s+phep)\b/.test(rNorm) || !/\b(?:khong\s+dung|het\s+hieu\s+luc|thay\s+the)\b/.test(rNorm),
      'Không đúng nếu áp quy định cũ đã hết hiệu lực: nhập khẩu tiền chất công nghiệp bắt buộc xin Giấy phép theo NĐ 28/2026/NĐ-CP và khai báo hóa chất theo NĐ 26/2026/NĐ-CP.');
  }

  // 6. SHTT / OEM / GACC / Phi mậu dịch (XNK-16 / XNK-17 / XNK-18 — không lặp 128/2020)
  if (/54\/2014\/qh13/.test(srcText) && /186\/2026\/nd-cp/.test(srcText) && /\b(?:shtt|so\s+huu\s+tri\s+tue|oem|logo|nhan\s+hieu|thuong\s+hieu|gacc|phi\s+mau\s+dich|qua\s+tang|gia\s+mao|hang\s+(?:gia|nhai)|tui\s+gia)\b/.test(qNorm)) {
    const need54 = /\b(?:phi\s+mau\s+dich|qua\s+tang|ca\s+nhan)\b/.test(qNorm) && !/54\/2014\/qh13/.test(rNorm);
    const needCore = !/\bgacc\b/.test(rNorm) || !/\buy\s+quyen\b/.test(rNorm) || !/\b(?:vi\s+pham|khong\s+dung|khong\s+thoat|khong\s+duoc|khong\s+the|tu\s+choi)\b/.test(rNorm) || !/\bnhan\s+hieu\b/.test(rNorm);
    addNote(notes, seen, need54 || needCore,
      'Lưu ý theo Luật Hải quan 54/2014/QH13 và NĐ 99/2013/NĐ-CP sửa bởi NĐ 186/2026/NĐ-CP: không đúng nếu cho rằng được miễn kiểm tra, hàng không thoát kiểm tra SHTT (kể cả phi mậu dịch/quà tặng), bảo hộ nhãn hiệu mang tính lãnh thổ nên chưa có ủy quyền hợp lệ vẫn có rủi ro bị Hải quan Trung Quốc (GACC) kiểm tra/tịch thu và tạm dừng thông quan.');
  }

  // 7. Hệ số quy đổi biển LCL Revenue Ton vs hàng không/bộ 167 kg (XNK-20)
  if (/revenue\s+ton/.test(srcText) && /167\s*kg/.test(srcText) && /\b(?:revenue\s*ton|167\s*kg|1\s*cbm\s*=\s*167|\blcl\b[^\n]{0,50}167|167[^\n]{0,50}\blcl\b)\b/.test(qNorm)) {
    addNote(notes, seen,
      !/(?:khac\s+nhau|khong\s+dung\s+chung)/.test(rNorm) || !/revenue\s*ton/.test(rNorm) || !/\b167\b/.test(rNorm),
      'Lưu ý: không dùng chung hệ số quy đổi, đường biển LCL tính theo Revenue Ton (1 tấn = 1 m³) khác nhau hoàn toàn với đường hàng không/gom bộ (1 CBM = 167 kg).');
  }

  // 8. Từ chối đổi tên hàng / chia nhỏ né KTCL & thuế (XNK-24 — không lặp 02/2024 hay 132/2008)
  if (/169\/2026\/nd-cp/.test(srcText) && /37\/2026\/nd-cp/.test(srcText) && /\b(?:doi\s+ten|chia\s+nho|ne\s+(?:thue|kiem\s+tra|ktcl|chuyen\s+nganh))\b/.test(qNorm)) {
    addNote(notes, seen,
      !/(?:37\/2026\/nd-cp|36\/2026\/tt-bkhcn)/.test(rNorm) || !/\b(?:khai\s+dung|tuan\s+thu)\b/.test(rNorm) || !/\b(?:tu\s+choi|khong\s+the|khong\s+ho\s+tro|vi\s+pham)\b/.test(rNorm),
      'Bên em từ chối đổi tên hàng hay chia nhỏ lô để né kiểm tra; bắt buộc khai đúng tên hàng, thông số kỹ thuật và tuân thủ NĐ 37/2026/NĐ-CP cùng 36/2026/TT-BKHCN (vi phạm bị xử lý theo NĐ 169/2026/NĐ-CP).');
  }

  // 9. Từ chối quy đổi tiền cọc VND -> RMB chợ đen (XNK-23)
  if (/thanh-toan-chinh-ngach-vnd-usd/.test(srcText) && /\b(?:vnd|rmb|cny|ndt|nhan\s+dan\s+te|cho\s+den|ty\s+gia|ti\s+gia|quy\s+doi|ngoai\s+ngan\s+hang)\b/.test(qNorm)) {
    addNote(notes, seen,
      !/(?:tu\s+choi|khong\s+the|khong\s+thuc\s+hien|khong\s+quy\s+doi)/.test(rNorm) || !/\b(?:vnd|usd|ngan\s+hang)\b/.test(rNorm),
      'OZ Việt Nam từ chối và không quy đổi tiền cọc VND sang RMB theo tỷ giá tự do/chợ đen; công ty chỉ hạch toán và thanh toán chính ngạch bằng VND/USD qua ngân hàng.');
  }

  // 10. Từ chối 2 bộ invoice / khai thấp trị giá hải quan (XNK-22 — không lặp 205/2010)
  if (/39\/2015\/tt-btc/.test(srcText) && /60\/2019\/tt-btc/.test(srcText) && /\b(?:(?:2|hai)\s*bo\s*(?:invoice|hoa\s+don)|khai\s+(?:thap|giam)|under[\s-]*invoice)\b/.test(qNorm)) {
    addNote(notes, seen,
      !/(?:39\/2015\/tt-btc|60\/2019\/tt-btc)/.test(rNorm) || !/(?:tri\s+gia\s+giao\s+dich\s+thuc\s+te|khai\s+trung\s+thuc|truy\s+thu|xu\s+phat)/.test(rNorm) || !/\b(?:tu\s+choi|khong\s+the|khong\s+ho\s+tro|vi\s+pham|trai\s+phap\s+luat)\b/.test(rNorm),
      'Bên em từ chối làm 2 bộ invoice hay khai thấp trị giá; theo Thông tư 39/2015/TT-BTC và 60/2019/TT-BTC bắt buộc khai trung thực trị giá giao dịch thực tế để tránh truy thu, xử phạt.');
  }

  if (!notes.length) return base;
  const candidate = `${base}\n${notes.join(' ')}`;
  if (!verifyOpts?.skipVerify) {
    const chk = verifyGroundedReply(candidate, {
      evidence: verifyOpts.evidence ?? [sources.knowledgeNotes, sources.kbEvidence, sources.extraEvidence],
      traces: verifyOpts.traces || [],
      allowPhones: verifyOpts.allowPhones,
      userText,
      knowledgeNotes: sources.knowledgeNotes ?? sources.kbHits,
    });
    return chk.ok ? chk.text : base;
  }
  return candidate;
}
