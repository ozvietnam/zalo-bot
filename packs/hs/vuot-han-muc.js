// packs/hs/vuot-han-muc.js — dự phòng tra cứu miễn phí (tim_ma_hs + tra_thue) & che thông báo thô khi VUOT_HAN_MUC (Spec 051, 0-dep).
import { normVi } from '../../core/text.js';

export const CAU_VUOT_HAN_MUC = 'Công cụ phân loại chuyên sâu đang tạm chạm hạn mức lượt trong ngày — anh/chị thử lại sau hoặc nhắn chuyên viên OZ hỗ trợ ngay nhé.';

const TU_LOAI_TIM_HS = /(?<![\p{L}\p{N}])(?:mã\s*hs|hs\s*code|tham\s*khảo(?:\s+và\s+thuế)?|và\s+thuế(?:\s+nhập\s*khẩu)?|thuế\s+nhập\s*khẩu|thuế\s+suất|(?:nhập\s*(?:khẩu\s*)?)?từ\s+(?:trung\s*quốc|tq|hàn\s*quốc|nhật\s*bản|mỹ|đức|thái\s*lan)|nhập\s+khẩu|xuất\s+khẩu|thế\s+nào|bao\s+nhiêu)(?![\p{L}\p{N}])/giu;

/** Nhận diện lỗi chạm hạn mức lượt/ngày của Cổng OZ (`VUOT_HAN_MUC`) để che thông báo khóa nội bộ & kích hoạt tra cứu miễn phí. */
export function laVuotHanMuc(r) {
  if (!r || typeof r !== 'object' || (r.ok !== false && !r.isError)) return false;
  const loi = [r.loi, r.error, r.code, r.data?.loi, r.data?.error, r.data?.code]
    .filter((v) => v != null && typeof v !== 'object')
    .join(' ');
  if (/\bVUOT_HAN_MUC\b/i.test(loi)) return true;
  const msg = normVi([r.thongBao, r.data?.thongBao, r.text].filter((v) => typeof v === 'string').join(' '));
  return /\bda\s+dung\s+het\s+\d+\s+luot\s+hom\s+nay(?:\s+cho\s+khoa\s+nay)?\b/.test(msg);
}

/** Rút gọn cụm từ hỏi thuế/nguồn gốc để `tim_ma_hs` bám đúng tên hàng lõi. */
export function lamSachTuKhoaTimHs(tenHang) {
  const raw = String(tenHang || '').replace(/\s+/g, ' ').trim();
  const clean = raw.replace(TU_LOAI_TIM_HS, ' ').replace(/[^\p{L}\p{N}\s./+-]/gu, ' ').replace(/\s+/g, ' ').trim();
  return clean.length >= 2 ? clean : raw;
}

/** Khi `phan_loai_hs` trả `VUOT_HAN_MUC`, tự chuyển sang `tim_ma_hs` + `tra_thue` (0 điểm) để khách vẫn có mã HS & thuế tham khảo. */
export async function traDuPhongVuotHanMuc({
  tenHang, tenHien, cauMoi, ctx, has, xuatXuCuaMach, fmtHs, nhanXuatXu, renderResult, cleanSafe,
}) {
  if (!has(ctx, 'tim_ma_hs')) return null;
  const tuKhoa = lamSachTuKhoaTimHs(tenHang);
  if (tuKhoa.length < 2) return null;

  let timRes = await ctx.mcp.callTool('tim_ma_hs', { tuKhoa: tuKhoa.slice(0, 200), gioiHan: 3 }).catch(() => null);
  let rows = (timRes?.ok !== false && !timRes?.isError && Array.isArray(timRes?.data?.results)) ? timRes.data.results : [];
  if (!rows.length) {
    const tu = tuKhoa.split(/\s+/).filter(Boolean);
    if (tu.length > 4) {
      timRes = await ctx.mcp.callTool('tim_ma_hs', { tuKhoa: tu.slice(0, 4).join(' '), gioiHan: 3 }).catch(() => null);
      rows = (timRes?.ok !== false && !timRes?.isError && Array.isArray(timRes?.data?.results)) ? timRes.data.results : [];
    }
  }
  const hsRows = rows.filter((x) => {
    const d = String(x?.hsCode || '').replace(/\D/g, '');
    return d.length === 8 || d.length === 6;
  });
  if (!hsRows.length) return null;

  const topHs = String(hsRows[0].hsCode).replace(/\D/g, '');
  const { ma: xx, giaDinh: xxGiaDinh } = xuatXuCuaMach(ctx, String(tenHang || ''), cauMoi);
  const thue = (topHs.length === 8 && has(ctx, 'tra_thue'))
    ? await ctx.mcp.callTool('tra_thue', { maHs: topHs, xuatXu: xx }).catch(() => null)
    : null;

  if (ctx.session) {
    ctx.session.last = { ...(ctx.session.last || {}), tenHang, maHs: topHs.length === 8 ? topHs : (ctx.session.last?.maHs || null) };
  }

  const safeTitle = (cleanSafe ? cleanSafe(tenHien) : '') || String(tenHien || '').slice(0, 120);
  const parts = [
    `{b}🔎 Tra cứu nhanh biểu thuế: "${safeTitle}"{/b}`,
    renderResult(timRes, { renderer: 'search' }),
  ];
  if (thue && thue.ok !== false && !thue.isError) {
    parts.push(renderResult(thue, { title: `💰 Thuế tham khảo — ${fmtHs(topHs)} (${nhanXuatXu(xx, xxGiaDinh)})`, renderer: 'tax' }));
  }
  parts.push('{orange}ℹ️ Lượt phân loại chuyên sâu trong ngày đang tạm đầy — trên đây là mã & biểu thuế tra nhanh trực tiếp từ Cổng OZ để tham khảo (không thay thế ý kiến phân loại của Hải quan).{/orange}');
  return parts.filter(Boolean).join('\n\n');
}
