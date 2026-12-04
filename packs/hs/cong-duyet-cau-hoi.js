// packs/hs/cong-duyet-cau-hoi.js — Cổng duyệt câu hỏi ra cho khách: loại câu trùng thông số/vật lý & giữ câu phân nhánh mã (Spec 015).
import { norm } from './input.js';

const BRANCH_TYPES = new Set(['PHAN_BIET_NHOM', 'PHAN_NHOM_6', 'DONG_8', 'CHON_DONG_8']);
const POWER_RE = /\b(?:cong\s*suat|bao\s*nhieu\s*(?:w|kw|hp))\b/;
const VOLT_RE = /\b(?:dien\s*ap|hieu\s*dien\s*the|bao\s*nhieu\s*v)\b/;
const PHASE_RE = /\b(?:so\s*pha|1\s*pha|3\s*pha)\b/;
const RPM_RE = /\b(?:vong\s*\/\s*phut|toc\s*do\s*quay|\brpm\b)\b/;
const MATERIAL_RE = /\b(?:chat\s*lieu|vat\s*lieu)\b/;
const USAGE_RE = /\b(?:cong\s*dung|ung\s*dung|muc\s*dich\s*su\s*dung|dung\s*(?:de|cho)|lap\s*(?:cho|vao)|may\s*hay\s*thiet\s*bi)\b/;

function asEntry(q) {
  if (typeof q === 'string') return { raw: q, text: q.trim(), khoa: '', loai: '' };
  if (!q || typeof q !== 'object') return null;
  const text = String(q.questionVi || q.question || q.cauHoi || q.vi || q.nhanVi || '').trim();
  if (!text) return null;
  return { raw: q, text, khoa: String(q.khoa || q.key || '').trim(), loai: String(q.loai || '').trim() };
}

function shouldDropQuestion(entry, hs, hasBranching) {
  const n = norm(entry.text);
  const k = norm(entry.khoa);
  const da = hs?.daNeu || {};
  if ((k === 'power' || k === 'cong suat' || POWER_RE.test(n)) && da.congSuat) return true;
  if ((k === 'voltage' || k === 'dien ap' || VOLT_RE.test(n)) && da.dienAp) return true;
  if ((k === 'phasecount' || k === 'so pha' || PHASE_RE.test(n)) && (hs?.dongDien === 'DC' || Boolean(hs?.soPha))) return true;
  if ((k === 'rpm' || k === 'vong quay' || RPM_RE.test(n)) && (da.vongQuay || (entry.loai === 'TRUONG_KHAI' && hasBranching))) return true;
  if ((k === 'material' || k === 'chat lieu' || MATERIAL_RE.test(n)) && da.chatLieu) return true;
  if ((k === 'usage' || k === 'cong dung' || USAGE_RE.test(n)) && da.congDung) return true;
  return false;
}

function groundedUsageQuestion(results = []) {
  for (const item of Array.isArray(results) ? results : []) {
    const conds = Array.isArray(item?.conditions) ? item.conditions : [];
    for (const c of conds) {
      if (String(c?.status || '').toUpperCase() !== 'UNKNOWN') continue;
      const fNorm = norm(c?.fact || '');
      if (USAGE_RE.test(fNorm)) {
        return {
          khoa: 'congDungThucTe',
          loai: 'DONG_8',
          questionVi: 'Hàng dùng/lắp cụ thể cho máy hay thiết bị nào (công dụng thực tế)?',
        };
      }
    }
  }
  return null;
}

/** Lọc danh sách câu hỏi từ Cổng trước khi hiển thị: không hỏi lại thông số đã có hay hỏi pha cho DC. */
export function locCauHoiCong(rawQuestions = [], { hoSoThuocTinh = null, results = [], maxQuestions = 5 } = {}) {
  const entries = (Array.isArray(rawQuestions) ? rawQuestions : []).map(asEntry).filter(Boolean);
  if (!entries.length) {
    const extra = !hoSoThuocTinh?.daNeu?.congDung ? groundedUsageQuestion(results) : null;
    return extra ? [extra] : [];
  }

  const hasBranching = entries.some((e) => BRANCH_TYPES.has(e.loai));
  const kept = [];
  const seen = new Set();

  for (const e of entries) {
    if (hoSoThuocTinh && shouldDropQuestion(e, hoSoThuocTinh, hasBranching)) continue;
    const key = norm(e.text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    kept.push(e.raw);
  }

  if (hoSoThuocTinh && !hoSoThuocTinh.daNeu?.congDung && !kept.some((q) => USAGE_RE.test(norm(typeof q === 'string' ? q : q.questionVi)))) {
    const usageQ = groundedUsageQuestion(results);
    if (usageQ && !seen.has(norm(usageQ.questionVi))) kept.push(usageQ);
  }

  if (!kept.length) return entries.slice(0, 2).map((e) => e.raw);
  return kept.slice(0, maxQuestions);
}
