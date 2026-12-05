// Định tuyến 4 nấc CSKH, phân tích thông số hàng/cước/RFQ và tra bảng cước chuẩn (Điều VI).
import { normVi } from '../../core/text.js';
import { cheSdt, DEFAULT_COMPANY_PHONES } from '../../core/sdt.js';
import { extractPhone } from '../../core/customers.js';
import { BIEU_CUOC, HOTLINE, TU_KHOA_NGANH } from './data.js';

const BRANDS = 'gucci|louis vuitton|lv|chanel|dior|nike|adidas|apple|iphone|hermes|prada|rolex|burberry|balenciaga|samsung|sony|ysl|lacoste|cartier|versace|fendi|coach|michael kors|zara|uniqlo|supreme|puma|converse|vans|crocs|jordan|omega|new balance';
const RE_PROHIBITED = /\b(vu khi|sung dan|sung hoi|chat no|thuoc no|phao hoa|phao no|ma tuy|chat cam|nga voi|te giac|dong vat quy hiem|hang quoc cam)\b/;
const RE_VI_COUNTERFEIT = /(?<![\p{L}\p{N}])(?:hàng|đồ)\s+(?:giả|nhái)(?![\p{L}\p{N}])(?!\s+da(?![\p{L}\p{N}]))/u;
const RE_SHTT_PREVENTION = /\b(?:phan biet|tranh mua|cach loc)\b/;
const RE_SHTT_ORDER = /\b(?:gia cong|lam hang|tim xuong|tim nguon|dat xuong|san xuat|dat hang|dat lam|xuong may|dat may|nhap\s*(?:si|lo)|ban\s*si|lay\s*si|dat\s*si|may\s+(?:ao|quan|tui|balo|vay|dam|do|mac|mu|non|giay|dep))\b/;
const RE_NO_AUTH = /\b(?:chua|khong)\s+(?:co\s+|duoc\s+|xin\s+)?(?:giay(?:\s+to)?\s+)?uy quyen\b/;
const RE_FAMOUS_OR_3P = new RegExp(String.raw`\b(?:${BRANDS}|noi tieng|hang hieu|thuong hieu lon|ben thu (?:ba|3))\b`);
const RE_SHTT_COUNTERFEIT = (() => {
  const noCh = String.raw`(?![^\n]*(?<!\b(?:khong|chua|phi|gia|nhai|giong|nhu|tuong tu|gia lam(?:\s+hang)?|lam gia(?:\s+hang)?)\s+)\bchinh hang\b)`;
  return new RegExp([
    String.raw`\b(?:fake|super[\s-]*fake|replica(?:\s*1\s*[:-]\s*1)?|rep\s*1\s*[:-]\s*1|(?:hang|do|loai)\s+(?:nhai|rep|1\s*[:-]\s*1)|(?:tui(?:\s+xach)?|vi|balo|that lung|kinh|giay(?:\s+dep)?|sneaker|boot|giay\s+(?:the\s+thao|da)|ao|quan(?:\s+ao)?|dong ho|dep|mu|non|phu kien|trang suc|nuoc hoa|my pham|${BRANDS})\s+(?:rep|1\s*[:-]\s*1))\b`,
    String.raw`\b(?:gia mao nhan hieu|hang gia mao|nhai (?:thuong hieu|nhan hieu|logo)|(?:gia (?:lam|dang)|giong) (?:hang )?chinh hang)\b|\blogo\s+(?:(?:thuong hieu|nhan hieu)\s+)?noi tieng\b|(?<!\b(?:duong|van chuyen|gui|cuoc|di|bay)\s+hang\s)\b(?:khong|chua|phi)\s+chinh\s+hang\b|\b(?:khong|chua|phi)\s+chinh\s+hang\b[^\n]{0,50}\b(?:${BRANDS}|noi tieng)\b|\b(?:${BRANDS}|noi tieng)\b[^\n]{0,40}\b(?:khong|chua|phi)\s+chinh\s+hang\b`,
    String.raw`\b(?:gan|in|dinh|theu|khac|co)\s+(?:nhan hieu|thuong hieu|logo)\b${noCh}[^\n]{0,30}\b(?:${BRANDS}|noi tieng)\b|\b(?:gan|(?<!\b(?:mayx|may|muc|giay|dau|ban|made)\s+)in|dinh|theu|khac)\b${noCh}[^\n]{0,30}\b(?:${BRANDS})\b`,
  ].join('|'));
})();
const RE_BRAND_NO_CH = new RegExp(String.raw`\b(?:${BRANDS})\b(?![^\n]*(?<!\b(?:khong|chua|phi|gia|nhai|giong|nhu|tuong tu|gia lam(?:\s+hang)?|lam gia(?:\s+hang)?)\s+)\bchinh hang\b)`);
const RE_LEGAL_CUSTOMS_QUERY = new RegExp([
  String.raw`\b(?:tach\s*(?:ma|lo|rieng)|gop\s*(?:ma|chung)|ap\s*ma|nhom\s+\d{4}|chu\s*giai\s*(?:phan|chuong|\d))\b`,
  String.raw`\btach\b[\s\S]{0,30}\b(?:ma|hs|nhom|\d{4})\b|\bgop\b[\s\S]{0,30}\b(?:ma|hs|nhom|\d{4})\b`,
  String.raw`\b\d{4}(?:\.\d{2}){0,2}\s*vs\b|\bvs\s*\d{4}|\b(?:ma\s*hs|pin|lo\s*nuong|noi\s*chien|tien\s*kiem|hau\s*kiem)\b[\s\S]{0,30}\bvs\b`,
  String.raw`\b(?:ktcl|ktcn|tien kiem|hau kiem|qcvn|hop quy|kiem tra chuyen nganh|36\/2026|37\/2026)\b`,
  String.raw`\bkiem tra chat luong\b[\s\S]{0,25}\b(?:nhap khau|hai quan|thong quan|nha nuoc|rui ro|nghi dinh|thong tu|37\/2026|36\/2026|qcvn|hop quy)\b`,
  String.raw`\b(?:nhan\s*(?:nl|nang luong)|dan nhan nang luong|04\/2017|1725\/qd|khai bao hoa chat|26\/2026|chuong\s*(?:28|29))\b`,
  String.raw`\b(?:class\s*9|un\s*3480|un\s*3481|un\s*38\.?3|msds|34\/2024|giay to.*hang nguy hiem|hang nguy hiem.*(?:giay to|thu tuc|khai bao|van chuyen))\b`,
  String.raw`\b(?:rui ro.*hai quan|hai quan.*rui ro|xu phat|bi phat|muc phat|nghi dinh|theo nd|nd nao|luat shtt|so huu tri tue|99\/2013|186\/2026|128\/2020|169\/2026|06\/2026|tam dung thong quan)\b`,
  String.raw`\b(?:khai sai|vnaccs|xuat xu)\b|\bgia cong\b[^\n]{0,60}\b(?:giay phep|thue|mien thue|ktcl|thu tuc)\b|\bmien thue\b[^\n]{0,60}\b(?:giay phep|ktcl|thu tuc)\b|\b(?:c\/o\s+mau\s+[a-z0-9-]+|co\s+mau\s+(?:[a-z]|ak|aj|ai|vk|cptpp|eur|rcep))\b`,
  String.raw`(?:\b(?:gtgt|giam\s*(?:thue\s*)?vat|31\/12\/2026|04\/01\/2027|174\/2025|204\/2025|181\/2025|353\/nq|66\/2025|ttdb|tieu thu dac biet|btu)\b|\bvat\s*(?:8|10)%(?![a-z0-9])|(?:8|10)%\s*vat\b)`,
  String.raw`(?:mo\b[\s\S]{0,16}|dang ky\b[\s\S]{0,25})\b(?:2027|qua ngay|31\/12\/2026|vat)\b`,
  String.raw`\b(?:tri gia tinh thue|tri gia hai quan|local\s*charges?|cuoc am|cic|thc|cfs|d\/o|39\/2015|167\/2025|tham van gia)\b`,
  String.raw`\b(?:phu phi|lcl)\b[\s\S]{0,40}\b(?:tri gia|tinh thue|cong vao)\b`,
  String.raw`\b(?:quy doi|ty gia|doi tien)\b[^\n]{0,40}\b(?:vnd|rmb|cny|ndt|usd|(?<!\b(?:quoc|thuc|kinh|y|tinh|hau|co|sinh|tri|chi)\s+)te)\b|\bvnd\b[^\n]{0,30}\b(?:rmb|cny|ndt|(?<!\b(?:quoc|thuc|kinh|y|tinh|hau|co|sinh|tri|chi)\s+)te)\b|\b(?:rmb|cny|ndt|(?<!\b(?:quoc|thuc|kinh|y|tinh|hau|co|sinh|tri|chi)\s+)te)\s+(?:sang|ra|ve)\s+vnd\b`,
].join('|'));
const RE_SHTT_RISK = /\b(?:rui ro|xu phat|bi phat|muc phat|nghi dinh|theo nd|nd nao|luat shtt|so huu tri tue|vi pham|co sao|hai quan)\b/;

export function classifySpecialXnk(t, rawText = '') {
  const norm = normVi(t || rawText);
  const rawLower = String(rawText || t || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
  const baseLegal = norm.replace(/\[ngu canh:[^\]]*\]/g, ' ').trim();
  const isPureFreight = RE_TIER1_FREIGHT.test(baseLegal) && /\b(?:cuoc|van chuyen|gia ship)\b/.test(baseLegal)
    && !/\b(?:thue|uu dai|c\/o|co mau|quy tac|giay phep|ktcl|phat|nghi dinh|khai sai|hai quan|tri gia|vnaccs)\b/.test(baseLegal);
  const legalNorm = isPureFreight ? baseLegal.replace(/\bxuat xu\b/g, ' ') : baseLegal;
  const isLegal = RE_LEGAL_CUSTOMS_QUERY.test(legalNorm);
  const normVerb = normVi(rawLower
    .replace(/(?<![\p{L}\p{N}])(?:gần|định|khác)(?![\p{L}\p{N}])/gu, '_')
    .replace(/(?<![\p{L}\p{N}])máy(?![\p{L}\p{N}])/gu, 'mayx')
    .replace(/(?<![\p{L}\p{N}])vì(?![\p{L}\p{N}])/gu, 'vix')
    .replace(/(?<![\p{L}\p{N}])(?:thiết\s+bị|công\s+nghệ|kỹ\s+thuật)\s+in\b/gu, '_in_')
    .replace(/\bin\s+(?:nhiệt|laser|phun|kim|3d|ấn|hóa\s+đơn|tem)\b/giu, '_in_')
    .replace(/\bgắn\s+(?:điện\s+thoại|máy|xe|tường|cổng|cho|lên|vào)\b/giu, '_gan_'));
  const isShtt = !(RE_SHTT_PREVENTION.test(norm) && !RE_SHTT_ORDER.test(normVerb)) && (
    RE_VI_COUNTERFEIT.test(rawLower) || RE_SHTT_COUNTERFEIT.test(normVerb)
    || (RE_SHTT_ORDER.test(normVerb) && RE_BRAND_NO_CH.test(normVerb))
    || (RE_NO_AUTH.test(norm) && RE_FAMOUS_OR_3P.test(norm))
  );
  if (isShtt) return (isLegal || RE_SHTT_RISK.test(legalNorm)) ? 'legal' : 'shtt-prohibited';
  return isLegal ? 'legal' : null;
}
const RE_FIXED_TOPUP = /\b(nap diem|mua diem|goi diem|goi tra cuu|nap 500k|goi 500|500\.000)\b/;
export const RE_TIER4_COURSE_ONLY = /\b(khoa hoc|khoa dao tao|lop day|dao tao|1 kem 1|1-1|hoc phi|hoc phan|khai giang|xep lich|hoc thu|day hoc|day nghe|day tu nhap|thuc hanh truyen)\b/;
const RE_TIER4 = /\b(khoa hoc|khoa dao tao|lop day|dao tao|1 kem 1|1-1|hoc phi|hoc phan|khai giang|xep lich|hoc thu|tu lam thu tuc|day nghe|day tu nhap|thuc hanh truyen)\b/;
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

export function parseFreightParams(rawText, allowPhones = DEFAULT_COMPANY_PHONES) {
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
  const itemName = rawItem ? (cheSdt(rawItem, { allowPhones }).replace(/\s*\*+$/, '').trim() || null) : null;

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

export function extractRfqItem(rawText, allowPhones = DEFAULT_COMPANY_PHONES) {
  const nfc = String(rawText ?? '').normalize('NFC').trim();
  const ascii = nfc.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  const m = /\b(?:tim xuong gia cong|tim xuong|gia cong|tim nguon|lo hang|lo|uy thac nhap|uy thac)\s+(?:san xuat\s+)?(.+?)(?=\s*(?:so luong|theo mau|gui toi|so anh|so chi|so dt|sdt|dien thoai|0\d{8}|,|$))/i.exec(ascii);
  const start = m ? m.index + m[0].indexOf(m[1]) : 0;
  const end = m ? start + m[1].length : Math.min(nfc.length, 80);
  const rawProd = nfc.slice(start, end).replace(/^(?:lô này|lô hàng|lo nay|lo hang)\s+/i, '').trim().slice(0, 80);
  const productName = cheSdt(rawProd, { allowPhones }).replace(/[\s,;-]*\*+\s*$/, '').trim() || 'Lô hàng ủy thác';
  const qtyM = /(\d+(?:[.,]\d+)?)\s*(?:cai|chiec|bo|sp|san pham|kg|tan)\b/i.exec(ascii);
  const qty = qtyM ? nfc.slice(qtyM.index, qtyM.index + qtyM[0].length) : null;
  const mon = cheSdt(qty ? `${productName} (${qty})` : productName, { allowPhones });
  return { productName, qty, mon };
}

export function routeCskh(turn, ctx) {
  const raw = String(turn?.text || turn?.caption || '');
  const t = normVi(raw);
  const session = ctx?.session?.get?.() ?? {};
  const allowPhones = ctx?.companyPhones?.size ? ctx.companyPhones : (turn?.companyPhones?.size ? turn.companyPhones : DEFAULT_COMPANY_PHONES);

  if (!t) {
    if (turn?.photoUrl && session.cskhActive) return { tier: 2, intent: 'photo-guide', params: {} };
    return null;
  }
  if (RE_PROHIBITED.test(t)) return { tier: 0, intent: 'prohibited', params: {} };
  const special = classifySpecialXnk(t, raw);
  if (special === 'shtt-prohibited') return { tier: 0, intent: 'shtt-prohibited', params: {} };
  if (special === 'legal' && !RE_TIER4_COURSE_ONLY.test(t)) return null;

  const hasTier4 = RE_TIER4.test(t) || /\bday hoc\b/.test(t);
  const hasFreight = RE_TIER1_FREIGHT.test(t) && /\b(cuoc|van chuyen|gia|bao gia)\b/.test(t);
  if (hasTier4 && hasFreight) {
    return { tier: 1, intent: 'multi-1-4', multiTier: ['nac1', 'nac4'], params: parseFreightParams(raw, allowPhones) };
  }

  if (RE_FIXED_TOPUP.test(t)) return { tier: 4, intent: 'nap-diem', wantsHandoff: RE_TIER4_HANDOFF.test(t), params: {} };
  if (hasTier4) return { tier: 4, intent: 'khoa-hoc', wantsHandoff: RE_TIER4_HANDOFF.test(t), wantsRegister: RE_TIER4_REGISTER.test(t), params: {} };
  if (RE_TIER3_DEAL.test(t) || (session.cskhTier === 3 && (/\b(dong y|chot|ok|gui hop dong)\b/.test(t) || Boolean(extractPhone(raw, allowPhones))))) {
    return { tier: 3, intent: 'chot-uy-thac', params: extractRfqItem(raw, allowPhones) };
  }
  if (RE_TIER3.test(t) || (session.cskhTier === 2 && RE_ESCALATE_N3.test(t))) {
    const hasPhone = Boolean(extractPhone(raw, allowPhones));
    const isInfoOnly = /\b(quy trinh|phi dich vu|cam ket|lay mau|hoa don)\b/.test(t);
    if (hasPhone && !isInfoOnly) return { tier: 3, intent: 'chot-uy-thac', params: extractRfqItem(raw, allowPhones) };
    const isRfq = /\b(so luong|gia cong|theo mau|can tim xuong)\b/.test(t) && !isInfoOnly;
    return { tier: 3, intent: isRfq ? 'rfq' : 'tu-van', params: extractRfqItem(raw, allowPhones) };
  }
  if (RE_TIER2_HANDOFF.test(t)) return { tier: 2, intent: 'handoff', params: {} };
  if (RE_TIER2.test(t)) return { tier: 2, intent: 'huong-dan', params: { keyword: lookupChineseKeyword(raw) } };
  if (turn?.photoUrl && /\b(tim|xuong|nguon|1688|taobao|cuoc)\b/.test(t)) {
    return { tier: 2, intent: 'photo-guide', params: {} };
  }
  if (RE_TIER1_FREIGHT.test(t) || RE_TIER1_PLATFORM.test(t)) {
    return { tier: 1, intent: RE_TIER1_FREIGHT.test(t) ? 'bao-cuoc' : 'link-san', params: parseFreightParams(raw, allowPhones) };
  }
  const isWebChat = turn?.channel === 'web-chat' || String(turn?.chatId || '').startsWith('web:');
  if (isWebChat && !session.hoSo?.moTa && RE_WEB_GREETING.test(t.trim())) {
    return { tier: 0, intent: 'web-greeting', params: {} };
  }
  return null;
}
