// Định tuyến 4 nấc CSKH, phân tích thông số hàng/cước/RFQ và tra bảng cước chuẩn (Điều VI).
import { normVi } from '../../core/text.js';
import { cheSdt } from '../../core/sdt.js';
import { extractPhone } from '../../core/customers.js';
import { BIEU_CUOC, HOTLINE, TU_KHOA_NGANH } from './data.js';

const COMPANY_PHONES = new Set([HOTLINE]);

const RE_PROHIBITED = /\b(vu khi|sung dan|sung hoi|chat no|thuoc no|phao hoa|phao no|ma tuy|chat cam|nga voi|te giac|dong vat quy hiem|hang quoc cam)\b/;
const RE_FIXED_TOPUP = /\b(nap diem|mua diem|goi diem|goi tra cuu|nap 500k|goi 500|500\.000)\b/;
const RE_TIER4 = /\b(khoa hoc|khoa dao tao|lop day|dao tao|1 kem 1|1-1|hoc phi|hoc phan|khai giang|xep lich|hoc thu|vnaccs|tu lam thu tuc|day nghe|day tu nhap|thuc hanh truyen)\b/;
const RE_TIER4_HANDOFF = /\b(xep lich|khai giang|buoi toi|lich hoc|hoc thu|hoa don|vat)\b/;
const RE_TIER4_REGISTER = /\b(dang ky|chot hoc|dong hoc phi|thanh toan|vietqr|chuyen khoan)\b/;

const RE_TIER3_DEAL = /\b(dong y thue|dong y chot|chot dich vu|ky hop dong|hop dong mau|hop dong uy thac|den van phong|gui hop dong)\b/;
const RE_TIER3 = /\b(uy thac|tim nguon tron goi|dich vu tim nguon|tim xuong|gia cong|theo mau rieng|phi dich vu|phi tim|dam phan ho|dam phan gia|dam phan.*gia|gia re hon|gia tren web|lay mau|kiem tra mau|hoa don do|rfq|tron goi tu a|lam tron goi|thue oz)\b/;
const RE_ESCALATE_N3 = /\b(phuc tap qua|kho qua|so bi lua|lam giup tron goi)\b/;

const RE_TIER2_HANDOFF = /\b(khoa tai khoan|bi khoa|dong bang|khong xac thuc|alipay|tham dinh xuong|kiem tra nha may|factory audit|doc quyen mau ma)\b/;
const RE_TIER2 = /\b(tim.*bang (?:hinh )?anh|hinh anh tren (?:1688|taobao)|tu khoa tieng trung|tieng trung la|dich tu khoa|dau trau|nguon uy tin|xuong uy tin|shop uy tin|loc xuong|tranh bi lua|phan biet.*thuong mai|thuong mai trung gian|dich tu dong|dich trang web|tien ich dat hang|cam nang|tu mua hang|tu tim nguon)\b/;

const RE_TIER1_FREIGHT = /(?:\b(?:cuoc|van chuyen|gia ship|duong bo|duong bien|tieu ngach|fcl|container|ddp|mac ca|giam cuoc|gia dai ly|chiet khau)\b|\d+(?:[.,]\d+)?\s*(?:kg|kilo|cbm|m3|khoi|tan)\b)/;
const RE_TIER1_PLATFORM = /\b(san nao|trang nao|1688|taobao|tmall|alibaba|mua si.*o dau|mua le.*o dau|hang hieu.*o dau|xem o dau|xem o san)\b/;
const RE_WEB_GREETING = /^(?:xin chao|chao(?:\s+(?:em|anh|chi|shop|ad|oz|ban))?|hello|hi|alo|tu van(?:\s+giup.*)?|ben minh (?:co|lam) dich vu gi)(?:\s+(?:a|nhe|nha))?$/;

const parseNum = (s) => Number(String(s).replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.'));

export function parseFreightParams(rawText) {
  const t = normVi(rawText);
  const mTon = /(\d+(?:[.,]\d+)?)\s*tan\b/.exec(t);
  const mKg = /(\d+(?:[.,]\d+)?)\s*(?:kg|kilo|can)\b/.exec(t);
  const mCbm = /(\d+(?:[.,]\d+)?)\s*(?:m3|cbm|khoi)\b/.exec(t);
  const weightKg = mTon ? parseNum(mTon[1]) * 1000 : (mKg ? parseNum(mKg[1]) : null);
  const volumeCbm = mCbm ? parseNum(mCbm[1]) : null;

  const origin = /\bdong hung\b/.test(t) ? 'Đông Hưng' : (/\bbang tuong\b/.test(t) ? 'Bằng Tường' : 'Quảng Châu');
  const dest = /\b(sai gon|tp\s*hcm|tphcm|hcm)\b/.test(t) ? 'TP.HCM' : 'Hà Nội';
  const hasBo = /\bduong bo\b/.test(t);
  const hasBien = /\bduong bien\b/.test(t);
  const mode = hasBo && hasBien ? 'compare' : (hasBien ? 'sea' : 'road');

  const isLargeWeight = weightKg != null && weightKg >= BIEU_CUOC.nguongLoLonKg;
  const isLargeCbm = volumeCbm != null && volumeCbm >= BIEU_CUOC.nguongLoLonCbm;
  const isFcl = /\b(fcl|nguyen cont|nguyen container|container 20|container 40|20ft|40ft)\b/.test(t);
  const isDdp = /\bddp\b|\bbao tron thue\b/.test(t);
  const isDangerous = /\b(hoa chat|nguy hiem|pin lithium|pin nang luong|de chay|tuoi song|bao quan lanh)\b/.test(t);
  const isBargain = /\b(bot gia|giam cuoc|mac ca|gia dai ly|chiet khau)\b/.test(t);

  const itemMatch = /(?:nhap|chuyen|bao gia|lo|hang)\s+(?:\d+(?:[.,]\d+)?\s*(?:kg|tan|m3|khoi)\s+)?([a-z0-9\s]{3,40}?)(?=\s+(?:tu|ve|di|bao nhieu|gia|chinh ngach|$))/i.exec(t);
  const rawItem = itemMatch ? itemMatch[1].trim() : null;
  const itemName = rawItem ? (cheSdt(rawItem).replace(/\s*\*+$/, '').trim() || null) : null;

  return {
    weightKg,
    volumeCbm,
    origin,
    dest,
    route: `${origin} - ${dest}`,
    mode,
    itemName,
    isFcl,
    isDdp,
    isDangerous,
    isBargain,
    isLargeOrSpecial: isLargeWeight || isLargeCbm || isFcl || isDdp || isDangerous || isBargain,
  };
}

export function lookupFreightRate(params) {
  const isHcm = params.dest === 'TP.HCM';
  if (params.weightKg != null) {
    if (params.weightKg > 0 && params.weightKg < 1) {
      return {
        kind: 'min',
        unitPrice: BIEU_CUOC.cuocToiThieu,
        totalVnd: BIEU_CUOC.cuocToiThieu,
        tierLabel: '< 1 kg (mức tối thiểu)',
        evidence: [BIEU_CUOC.cuocToiThieu, params.weightKg],
      };
    }
    const tier = BIEU_CUOC.bacKg.find((b) => params.weightKg >= b.min && params.weightKg < b.max) || BIEU_CUOC.bacKg.at(-1);
    const unitPrice = isHcm ? tier.hcm : tier.hn;
    const totalVnd = Math.round(params.weightKg * unitPrice);
    return { kind: 'kg', unitPrice, totalVnd, tierLabel: tier.label, evidence: [tier, unitPrice, totalVnd, params.weightKg] };
  }
  if (params.volumeCbm != null) {
    const tier = BIEU_CUOC.bacCbm.find((b) => params.volumeCbm >= b.min && params.volumeCbm < b.max) || BIEU_CUOC.bacCbm.at(-1);
    const unitPrice = isHcm ? tier.hcm : tier.hn;
    const totalVnd = Math.round(params.volumeCbm * unitPrice);
    return { kind: 'cbm', unitPrice, totalVnd, tierLabel: tier.label, evidence: [tier, unitPrice, totalVnd, params.volumeCbm] };
  }
  return { kind: 'general', unitPrice: null, totalVnd: null, tierLabel: null, evidence: [BIEU_CUOC] };
}

export function lookupChineseKeyword(rawText) {
  const t = normVi(rawText);
  return TU_KHOA_NGANH.find((item) => t.includes(item.key)) ?? null;
}

export function extractRfqItem(rawText) {
  const nfc = String(rawText ?? '').normalize('NFC').trim();
  const ascii = nfc.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  const m = /\b(?:tim xuong gia cong|tim xuong|gia cong|tim nguon|lo hang|lo|uy thac nhap|uy thac)\s+(?:san xuat\s+)?(.+?)(?=\s*(?:so luong|theo mau|gui toi|so anh|so chi|so dt|sdt|dien thoai|0\d{8}|,|$))/i.exec(ascii);
  const start = m ? m.index + m[0].indexOf(m[1]) : 0;
  const end = m ? start + m[1].length : Math.min(nfc.length, 80);
  const rawProd = nfc.slice(start, end).replace(/^(?:lô này|lô hàng|lo nay|lo hang)\s+/i, '').trim().slice(0, 80);
  const productName = cheSdt(rawProd).replace(/[\s,;-]*\*+\s*$/, '').trim() || 'Lô hàng ủy thác';
  const qtyM = /(\d+(?:[.,]\d+)?)\s*(?:cai|chiec|bo|sp|san pham|kg|tan)\b/i.exec(ascii);
  const qty = qtyM ? nfc.slice(qtyM.index, qtyM.index + qtyM[0].length) : null;
  const mon = cheSdt(qty ? `${productName} (${qty})` : productName);
  return { productName, qty, mon };
}

export function routeCskh(turn, ctx) {
  const raw = String(turn?.text || turn?.caption || '');
  const t = normVi(raw);
  const session = ctx?.session?.get?.() ?? {};

  if (!t) {
    if (turn?.photoUrl && session.cskhActive) return { tier: 2, intent: 'photo-guide', params: {} };
    return null;
  }
  if (RE_PROHIBITED.test(t)) return { tier: 0, intent: 'prohibited', params: {} };

  const hasTier4 = RE_TIER4.test(t) || /\bday hoc\b/.test(t);
  const hasFreight = RE_TIER1_FREIGHT.test(t) && /\b(cuoc|van chuyen|gia|bao gia)\b/.test(t);
  if (hasTier4 && hasFreight) {
    return { tier: 1, intent: 'multi-1-4', multiTier: ['nac1', 'nac4'], params: parseFreightParams(raw) };
  }

  if (RE_FIXED_TOPUP.test(t)) {
    return {
      tier: 4,
      intent: 'nap-diem',
      wantsHandoff: RE_TIER4_HANDOFF.test(t),
      params: {},
    };
  }
  if (hasTier4) {
    return {
      tier: 4,
      intent: 'khoa-hoc',
      wantsHandoff: RE_TIER4_HANDOFF.test(t),
      wantsRegister: RE_TIER4_REGISTER.test(t),
      params: {},
    };
  }
  if (RE_TIER3_DEAL.test(t) || (session.cskhTier === 3 && /\b(dong y|chot|ok|gui hop dong|0\d{9})\b/.test(t))) {
    return { tier: 3, intent: 'chot-uy-thac', params: extractRfqItem(raw) };
  }
  if (RE_TIER3.test(t) || (session.cskhTier === 2 && RE_ESCALATE_N3.test(t))) {
    const hasPhone = Boolean(extractPhone(raw, COMPANY_PHONES));
    const isInfoOnly = /\b(quy trinh|phi dich vu|cam ket|lay mau|hoa don)\b/.test(t);
    if (hasPhone && !isInfoOnly) return { tier: 3, intent: 'chot-uy-thac', params: extractRfqItem(raw) };
    const isRfq = /\b(so luong|gia cong|theo mau|can tim xuong)\b/.test(t) && !isInfoOnly;
    return { tier: 3, intent: isRfq ? 'rfq' : 'tu-van', params: extractRfqItem(raw) };
  }
  if (RE_TIER2_HANDOFF.test(t)) return { tier: 2, intent: 'handoff', params: {} };
  if (RE_TIER2.test(t)) return { tier: 2, intent: 'huong-dan', params: { keyword: lookupChineseKeyword(raw) } };
  if (turn?.photoUrl && /\b(tim|xuong|nguon|1688|taobao|cuoc)\b/.test(t)) {
    return { tier: 2, intent: 'photo-guide', params: {} };
  }
  if (RE_TIER1_FREIGHT.test(t) || RE_TIER1_PLATFORM.test(t)) {
    return { tier: 1, intent: RE_TIER1_FREIGHT.test(t) ? 'bao-cuoc' : 'link-san', params: parseFreightParams(raw) };
  }
  const isWebChat = turn?.channel === 'web-chat' || String(turn?.chatId || '').startsWith('web:');
  if (isWebChat && !session.hoSo?.moTa && RE_WEB_GREETING.test(t.trim())) {
    return { tier: 0, intent: 'web-greeting', params: {} };
  }
  return null;
}
