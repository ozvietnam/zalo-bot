// packs/hs/ho-so-thuoc-tinh.js — Bóc & hợp nhất thông số kỹ thuật có cấu trúc từ lời khách + hồ sơ mạch (Spec 015).
import { norm } from './input.js';
import { daNeu, CONG_SUAT_RE, DIEN_AP_RE } from './ky-luat-hoi.js';

const DC_RE = /\b(?:1\s*chieu|mot\s*chieu|\bdien\s*1\s*chieu\b|\bvdc\b|\bdc\b|\bbldc\b)\b/;
const AC_RE = /\b(?:xoay\s*chieu|\bvac\b|\bac\b|\b[13]\s*pha\b)\b/;
const PHA_RE = /\b([13])\s*pha\b/;
const RPM_RE = /\b(\d+(?:[.,]\d+)?)\s*(?:rpm|vong\s*\/\s*(?:phut|p)|v\/p)\b/;

function parseNum(raw) {
  const n = Number(String(raw ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function toWatts(value, unit) {
  const u = String(unit || '').toLowerCase();
  if (u === 'kw') return value * 1000;
  if (u === 'hp' || u.includes('mã lực') || u.includes('ma luc')) return Math.round(value * 745.7 * 100) / 100;
  return value;
}

/** Bóc thuộc tính kỹ thuật có cấu trúc (công suất W, điện áp V, dòng điện DC/AC, số pha, vòng/phút) từ tin + hồ sơ. */
export function rutHoSoThuocTinh(text = '', { hoSo = null } = {}) {
  const h = hoSo && typeof hoSo === 'object' ? hoSo : {};
  const gop = [text, h.moTa, h.chatLieu, h.congDung, h.thongSo, h.model, ...(Array.isArray(h.sua) ? h.sua : [])]
    .map((x) => String(x || '').trim()).filter(Boolean).join(' ');
  const gopNorm = norm(gop);
  const da = daNeu(String(text || ''), h);

  const mP = gop.match(CONG_SUAT_RE);
  const valP = mP ? parseNum(mP[1]) : null;
  const congSuat = mP && valP != null
    ? { raw: mP[0].trim(), value: valP, unit: mP[2], watts: toWatts(valP, mP[2]) }
    : null;

  const mV = gop.match(DIEN_AP_RE);
  const valV = mV ? parseNum(mV[1]) : null;
  const dienAp = mV && valV != null
    ? { raw: mV[0].trim(), volts: valV, unit: mV[2] }
    : null;

  const dongDien = DC_RE.test(gopNorm) ? 'DC' : (AC_RE.test(gopNorm) ? 'AC' : null);
  const mPha = gopNorm.match(PHA_RE);
  const soPha = dongDien === 'DC' ? 'KHONG_AP_DUNG' : (mPha ? mPha[1] : null);

  const mRpm = gopNorm.match(RPM_RE);
  const vongQuay = mRpm ? parseNum(mRpm[1]) : null;

  return {
    dongDien,
    soPha,
    congSuat,
    dienAp,
    vongQuay,
    congDung: Boolean(da.congDung),
    daNeu: {
      ...da,
      dongDien: Boolean(dongDien),
      soPha: Boolean(soPha),
      vongQuay: vongQuay != null,
    },
  };
}
