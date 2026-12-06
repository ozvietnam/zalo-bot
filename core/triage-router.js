// Bộ phân làn Tier-0 thuần đồng bộ & Phiếu tóm tắt ngữ cảnh (Spec 048, PR #24).
// Tuân thủ Điều I (0 gửi tin), Điều III (0 bịa số tiền), Điều VI (< 240 dòng, 0-dep) & Điều IX (che PII/bí mật).
import { normVi } from './text.js';
import { redact } from './redact.js';
import { cheSdt, DEFAULT_COMPANY_PHONES } from './sdt.js';
import { FORBIDDEN_CSKH_QUESTION_RE, nhanDienChanDungKhach, nhanDienPhanDoi } from './hermes-cskh-playbook.js';

export const TRIAGE_LANES = Object.freeze(['VIP_CHOT_NONG', 'TIEM_NANG_HOI_GAN', 'TU_PHUC_VU_NUOI_DUONG', 'SPAM_DO_GIA']);
export const SPAM_STATIC_REPLY = 'Dạ cảm ơn anh/chị đã nhắn tin ạ. Em là Lễ tân tự động của OZ Việt Nam, chuyên hỗ trợ vận chuyển TQ→VN, tìm nguồn hàng, ủy thác chính ngạch và tra mã HS. Anh/chị có nhu cầu đúng mảng này cứ nhắn em hỗ trợ nhé!';

const TOKEN_BUDGET_MAX = 800;
const SPAM_RE = /\b(?:co bac|no hu|tai xiu|casino|kubet|nha cai|viec nhe luong cao|tuyen ctv|hoa hong khung|vay tin chap|boc bat ho|tang tuong tac|keo mem|ban data khach)\b/;
const LOGISTICS_WORD_RE = /\b(?:cont|container|fcl|nguyen cont)\b/;
const PAID_ADS_SRC_RE = /(?:facebook_ads|tiktok|google)/i;
const BUSINESS_INTENT_RE = /\b(?:uy thac|tim xuong|tim nguon|bao cuoc|van chuyen|dat hang|chot don|len don|hop dong|xuat vat|hoa don do|nhap khau|nhap hang)\b/;
const SERVICE_ACTION_RE = /\b(?:uy thac|tim xuong|tim nguon|bao cuoc|van chuyen|chot don|len don|hop dong|xuat vat|hoa don do|muon nhap|can nhap|gui hang|ship hang)\b/;
const PURE_INFO_RE = /\b(?:thue nhap khau|ma hs|hs code|thu tuc|giay phep|chinh sach|cong bo|kiem tra chuyen nganh|shtt|hang gia|khong qua ngan hang|system prompt|gio lam viec|dia chi|khoa hoc)\b/;
const SELF_SERVE_GUIDE_RE = /\b(?:huong dan|cach tu|tu mua|tu order|tu dat)\b/;
const URGENT_CLOSE_RE = /\b(?:chot don|len don|gui hop dong|ky hop dong|dat coc|xuat vat|can gap)\b/;
const GREETING_ONLY_RE = /^(?:xin )?(?:chao|alo|hi|hello|hey)(?:\s+(?:shop|ad|bot|em|anh|chi|oz|ban|oi|a)){0,3}$/;
const HS_CODE_RE = /(?<![+\d.])([1-9]\d{3}(?:\.\d{2}){1,2}|[1-9]\d{7}|[1-9]\d{9})(?![\d.])/;
const ROUTE_TEXT_RE = /(?:tu|ben)\s+[a-z0-9\s]{2,24}\s+(?:ve|den|sang|toi|->|→)\s+[a-z0-9\s]{2,24}|\btq\s*(?:->|→|ve|sang)\s*vn\b/;
const ORIGIN_RE = /\b(?:trung quoc|tq|quang chau|tham quyen|nghia o|dong hung|bang tuong|nhat ban|han quoc|thai lan|dai loan|duc|my)\b/;
const VN_DEST_RE = /\b(?:ha noi|tp\.?\s*hcm|tphcm|sai gon|hai phong|da nang|viet nam|vn)\b/;
const STOP_TOKS = new Set(('em anh chi minh shop ad bot oz la va cho co khong ve tu theo nhu the nao duoc voi hay hoac thi ma cua giup hoi oi can muon xin bao cuoc gia van chuyen uy thac tim xuong nguon dat hang chot len don hop dong xuat vat hoa don do nhap khau chinh ngach lo mat hang san pham mon nay do gi a da vang nhe nha kg ky kilo tan cbm m3 khoi cont container fcl nguyen quang chau tham quyen nghia o dong hung bang tuong trung quoc tq ha noi tphcm hcm sai gon hai phong da nang viet nam vn').split(' '));

const QUESTION_BANK = {
  mat_hang: 'Anh/chị đang cần nhập mặt hàng cụ thể nào ạ?',
  quy_mo_so_luong: 'Dự kiến lô hàng khoảng bao nhiêu kg hoặc bao nhiêu khối (CBM) ạ?',
  tuyen_van_chuyen: 'Anh/chị cần vận chuyển từ kho/cảng nào về Hà Nội hay TP.HCM ạ?',
  so_dien_thoai: 'Anh/chị cho em xin số điện thoại để chuyên viên bên em gửi báo giá chi tiết nhé ạ?',
};
const FIELD_TOPIC_PATTERNS = {
  mat_hang: /\b(mat hang|san pham)\b/,
  quy_mo_lo_hang: /\b(kg|khoi|cbm|so luong|quy mo)\b/,
  quy_mo_so_luong: /\b(kg|khoi|cbm|so luong|quy mo)\b/,
  tuyen_van_chuyen: /\b(tuyen|kho|cang|ha noi|tp hcm|tphcm)\b/,
  so_dien_thoai: /\b(so dien thoai|sdt|hotline)\b/,
};

/** Ước lượng số token từ độ dài UTF-8 byte (trần ~3.2 byte/token). */
export function estimateTokens(text) {
  const bytes = Buffer.byteLength(String(text ?? ''), 'utf8');
  return bytes ? Math.ceil(bytes / 3.2) : 0;
}

const clamp = (v, min, max) => Math.max(min, Math.min(max, Math.round(v)));
const parseNum = (s) => Number(String(s).replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.'));
const cleanStr = (val, allowPhones = DEFAULT_COMPANY_PHONES, maxLen = 0) => {
  const s = cheSdt(redact(String(val ?? '').replace(/[<>]/g, ' ')), { allowPhones })
    .replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
  return maxLen > 0 && s.length > maxLen ? `${s.slice(0, maxLen - 3).trimEnd()}...` : s;
};
const firstStr = (vals, allowPhones, maxLen) => {
  for (const v of vals) { const s = cleanStr(v, allowPhones, maxLen); if (s) return s; }
  return null;
};

function hasPaidAdsSignal(attribution, channel) {
  if (attribution && typeof attribution === 'object') {
    if (attribution.ctwaClid || attribution.ctwa_clid || attribution.gclid || attribution.fbclid || attribution.ttclid) return true;
    if (['source', 'utmSource', 'utm_source', 'utmMedium', 'channel'].some((k) => PAID_ADS_SRC_RE.test(String(attribution[k] ?? '')))) return true;
  } else if (typeof attribution === 'string' && PAID_ADS_SRC_RE.test(attribution)) return true;
  return PAID_ADS_SRC_RE.test(String(channel ?? ''));
}

function extractSignals(raw, n, { neuralSnapshot, khachSnapshot, hasPhone }) {
  const mTon = /(\d+(?:[.,]\d+)?)\s*tan\b/.exec(n);
  const mKg = /(\d+(?:[.,]\d+)?)\s*(?:kg|kilo|ky)\b/.exec(n);
  const mCbm = /(\d+(?:[.,]\d+)?)\s*(?:cbm|m3|khoi)\b/.exec(n);
  const wText = mTon ? parseNum(mTon[1]) * 1000 : (mKg ? parseNum(mKg[1]) : null);
  const vText = mCbm ? parseNum(mCbm[1]) : null;
  const weightKg = neuralSnapshot?.activeWeightKg ?? neuralSnapshot?.weightKg ?? khachSnapshot?.weightKg ?? (Number.isFinite(wText) ? wText : null);
  const volumeCbm = neuralSnapshot?.activeVolumeCbm ?? neuralSnapshot?.volumeCbm ?? khachSnapshot?.volumeCbm ?? (Number.isFinite(vText) ? vText : null);
  const nfkc = raw.normalize('NFKC');
  const masked = cheSdt(nfkc, { allowPhones: DEFAULT_COMPANY_PHONES });
  const phoneKnown = Boolean(hasPhone || neuralSnapshot?.hasPhone || khachSnapshot?.hasPhone || masked !== nfkc);
  const hasQty = (weightKg != null && weightKg > 0) || (volumeCbm != null && volumeCbm > 0) || LOGISTICS_WORD_RE.test(n);
  const hasLogisticsQty = (weightKg != null && weightKg >= 300) || (volumeCbm != null && volumeCbm >= 2) || LOGISTICS_WORD_RE.test(n);
  const hasRoute = Boolean(neuralSnapshot?.activeRoute) || ROUTE_TEXT_RE.test(n) || (ORIGIN_RE.test(n) && VN_DEST_RE.test(n));
  const hasOrigin = Boolean(neuralSnapshot?.activeOrigin) || ORIGIN_RE.test(n);
  const hasHs = Boolean(neuralSnapshot?.activeHs) || HS_CODE_RE.test(masked);
  const itemToks = normVi(masked).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/)
    .filter((w) => w && w.length >= 2 && !/^\d+(?:kg|kilo|ky|tan|cbm|m3)?$/.test(w) && !STOP_TOKS.has(w));
  const hasItem = Boolean(neuralSnapshot?.activeItem) || itemToks.length >= 1;
  const isPureInfo = (PURE_INFO_RE.test(n) && !SERVICE_ACTION_RE.test(n))
    || (SELF_SERVE_GUIDE_RE.test(n) && !/\b(?:uy thac|bao cuoc|van chuyen|chot don|len don|hop dong|xuat vat)\b/.test(n));
  return { phoneKnown, hasQty, hasLogisticsQty, hasRoute, hasOrigin, hasHs, hasItem, hasBusinessIntent: BUSINESS_INTENT_RE.test(n) && !isPureInfo };
}

/** Phân làn hội thoại Tier-0 (0 LLM, < 5 ms). Trả làn, điểm ý định và câu hỏi gợi ý không trùng lặp. */
export function chamDiemPhanLan({
  text = '', hasPhoto = false, channel = 'web-chat', attribution = null, neuralSnapshot = null, khachSnapshot = null, hasPhone = false,
} = {}) {
  const t0 = performance.now();
  const raw = String(text ?? '');
  const n = normVi(raw);
  const nonWs = raw.replace(/\s+/g, '');
  const isSymbolFlood = [...nonWs].length >= 20 && !/[\p{L}\p{N}]/u.test(nonWs) && !hasPhoto;
  if (isSymbolFlood || SPAM_RE.test(n)) {
    return {
      lane: 'SPAM_DO_GIA', intentScore: isSymbolFlood ? 5 : 2, shouldPushErpLead: false, skipLlm: true, chanDung: 'CHUA_RO', phanDoi: null,
      reasons: [isSymbolFlood ? 'symbol_flood' : 'spam_keyword'], do_not_ask_again: [], next_best_questions: [],
      elapsedMs: Number((performance.now() - t0).toFixed(3)),
    };
  }
  const s = extractSignals(raw, n, { neuralSnapshot, khachSnapshot, hasPhone });
  const hasPaidAds = hasPaidAdsSignal(attribution, channel);
  const do_not_ask_again = [s.hasItem && 'mat_hang', s.hasHs && 'ma_hs', s.hasQty && 'quy_mo_lo_hang', s.hasRoute && 'tuyen_van_chuyen', s.hasOrigin && 'xuat_xu', s.phoneKnown && 'so_dien_thoai'].filter(Boolean);
  const missingGolden = [!s.hasItem && 'mat_hang', !s.hasQty && 'quy_mo_so_luong', !s.hasRoute && 'tuyen_van_chuyen', !s.phoneKnown && 'so_dien_thoai'].filter(Boolean);

  const isVipSnap = khachSnapshot?.vongDoi === 'KHACH_VIP' || Number(khachSnapshot?.lookalikeScore) >= 80;
  const isUrgent = URGENT_CLOSE_RE.test(n) && (s.hasBusinessIntent || Boolean(neuralSnapshot?.activeItem));
  const isPhoneHot = s.phoneKnown && (s.hasBusinessIntent || hasPhoto || Boolean(neuralSnapshot?.activeItem));
  const isQtyHot = s.hasLogisticsQty && s.hasBusinessIntent;
  const isNonGreeting = (Boolean(n) && !GREETING_ONLY_RE.test(n)) || hasPhoto;

  let lane = 'TU_PHUC_VU_NUOI_DUONG', intentScore = 20;
  const reasons = [];
  if (isVipSnap || isUrgent || isPhoneHot || isQtyHot) {
    lane = 'VIP_CHOT_NONG';
    if (isVipSnap) reasons.push('vip_snapshot');
    if (isUrgent) reasons.push('urgent_close');
    if (isPhoneHot) reasons.push('phone_with_intent');
    if (isQtyHot) reasons.push('logistics_qty');
    intentScore = clamp(76 + (isVipSnap ? 8 : 0) + (isUrgent ? 8 : 0) + (isPhoneHot ? 7 : 0) + (isQtyHot ? 5 : 0) + (hasPaidAds ? 4 : 0), 75, 100);
  } else if ((s.hasBusinessIntent || (hasPaidAds && isNonGreeting)) && missingGolden.length >= 1) {
    lane = 'TIEM_NANG_HOI_GAN';
    if (s.hasBusinessIntent) reasons.push('business_intent');
    if (hasPaidAds) reasons.push('paid_ads');
    if (hasPhoto) reasons.push('photo_inquiry');
    intentScore = clamp(42 + (s.hasBusinessIntent ? 10 : 0) + (hasPaidAds ? 8 : 0) + (hasPhoto ? 6 : 0) + (4 - missingGolden.length) * 5, 40, 74);
  } else {
    reasons.push('self_serve_default');
    intentScore = clamp(18 + (s.hasHs ? 8 : 0) + (hasPhoto ? 6 : 0) + (n.length >= 12 ? 5 : 0), 15, 39);
  }
  const ordered = lane === 'VIP_CHOT_NONG' && !s.phoneKnown ? ['so_dien_thoai', ...missingGolden.filter((k) => k !== 'so_dien_thoai')] : missingGolden;
  const next_best_questions = (lane === 'VIP_CHOT_NONG' || lane === 'TIEM_NANG_HOI_GAN') ? ordered.slice(0, 2).map((k) => QUESTION_BANK[k]).filter(Boolean) : [];
  const chanDung = nhanDienChanDungKhach(raw), phanDoi = nhanDienPhanDoi(raw);
  return { lane, intentScore, shouldPushErpLead: lane === 'VIP_CHOT_NONG', skipLlm: false, chanDung, phanDoi, reasons, do_not_ask_again, next_best_questions, elapsedMs: Number((performance.now() - t0).toFixed(3)) };
}

function dedupClean(items, allowPhones, cap, maxLen = 180) {
  const seen = new Set();
  const out = [];
  for (const raw of items) {
    const val = typeof raw === 'string' ? raw : (raw && typeof raw === 'object' ? (raw.text || raw.label || (raw.key && raw.value ? `${raw.key}: ${raw.value}` : '')) : '');
    const s = cleanStr(val, allowPhones, maxLen);
    const k = normVi(s);
    if (s && k && !seen.has(k)) { seen.add(k); out.push(s); if (out.length >= cap) break; }
  }
  return out;
}

function trimCardToBudget(card) {
  for (const cap of [120, 80, 48]) {
    if (estimateTokens(JSON.stringify(card)) <= TOKEN_BUDGET_MAX) return card;
    card.verified_facts = card.verified_facts.map((f) => (f.length > cap ? `${f.slice(0, cap - 3).trimEnd()}...` : f));
  }
  while (estimateTokens(JSON.stringify(card)) > TOKEN_BUDGET_MAX && card.verified_facts.length) card.verified_facts.pop();
  while (estimateTokens(JSON.stringify(card)) > TOKEN_BUDGET_MAX && card.do_not_ask_again.length) card.do_not_ask_again.pop();
  while (estimateTokens(JSON.stringify(card)) > TOKEN_BUDGET_MAX && card.next_best_questions.length) card.next_best_questions.pop();
  return card;
}

/** Dựng phiếu tóm tắt AgentBriefingCard chuẩn PR #24 (<= 800 token, che PII & bảo vệ toChucTen). */
export function buildAgentBriefingCard({
  convId, triage, neuralSnapshot = null, attributionRow = null, khachNguCanh = null,
  khachSnapshot = null, trangThaiPhong = 'MO', allowPhones = DEFAULT_COMPANY_PHONES,
} = {}) {
  const up = khachNguCanh?.briefingCard, upWho = up?.who_and_source;
  const daXacThuc = (khachSnapshot?.daXacThuc ?? khachNguCanh?.daXacThuc ?? upWho?.daXacThuc) === true;
  const logi = [neuralSnapshot?.activeWeightKg != null && `${neuralSnapshot.activeWeightKg} kg`, neuralSnapshot?.activeVolumeCbm != null && `${neuralSnapshot.activeVolumeCbm} m3`].filter(Boolean);
  const rawFacts = [
    neuralSnapshot?.activeItem && `Mặt hàng: ${neuralSnapshot.activeItem}`, neuralSnapshot?.activeHs && `Mã HS: ${neuralSnapshot.activeHs}`,
    neuralSnapshot?.activeOrigin && `Xuất xứ: ${neuralSnapshot.activeOrigin}`, neuralSnapshot?.activeRoute && `Tuyến: ${neuralSnapshot.activeRoute}`,
    logi.length && `Quy mô: ${logi.join(', ')}`, neuralSnapshot?.episodicSummary && `Tóm tắt: ${neuralSnapshot.episodicSummary}`,
    ...(Array.isArray(khachSnapshot?.traits) ? khachSnapshot.traits : []), ...(Array.isArray(khachSnapshot?.verifiedFacts) ? khachSnapshot.verifiedFacts : []),
    ...(Array.isArray(khachSnapshot?.verified_facts) ? khachSnapshot.verified_facts : []), ...(Array.isArray(up?.verified_facts) ? up.verified_facts : []),
    triage?.chanDung && triage.chanDung !== 'CHUA_RO' && `Chân dung: ${triage.chanDung}`, triage?.phanDoi?.goiYDongDieu && `Đồng điệu: ${triage.phanDoi.goiYDongDieu}`,
  ].filter(Boolean);
  const dna = dedupClean([...(triage?.do_not_ask_again || []), ...(khachNguCanh?.do_not_ask_again || []), ...(up?.do_not_ask_again || [])], allowPhones, 8, 80);
  const dnaSet = new Set(dna.map((x) => normVi(x)));
  const blocked = Object.entries(FIELD_TOPIC_PATTERNS).filter(([k]) => dnaSet.has(normVi(k))).map(([, re]) => re);
  const next_best_questions = dedupClean([...(triage?.next_best_questions || []), ...(up?.next_best_questions || [])], allowPhones, 6, 160)
    .filter((q) => { const nq = normVi(q); return !dnaSet.has(nq) && !FORBIDDEN_CSKH_QUESTION_RE.test(nq) && !blocked.some((re) => re.test(nq)); }).slice(0, 2);

  return trimCardToBudget({
    schemaVersion: '1.0.0', tokenBudgetMax: TOKEN_BUDGET_MAX,
    who_and_source: {
      khachId: firstStr([khachSnapshot?.khachId, khachSnapshot?.personId, neuralSnapshot?.personId, khachNguCanh?.khachId, upWho?.khachId, convId], allowPhones, 64),
      xungHo: firstStr([khachSnapshot?.xungHo, khachSnapshot?.displayName, khachNguCanh?.xungHo, upWho?.xungHo], allowPhones, 64) || 'anh/chị',
      daXacThuc,
      toChucTen: daXacThuc ? firstStr([khachSnapshot?.toChucTen, khachNguCanh?.toChucTen, upWho?.toChucTen], allowPhones, 120) : null,
      nguonFirstTouch: firstStr([attributionRow?.nguonFirstTouch, attributionRow?.firstTouch, attributionRow?.source, khachSnapshot?.nguonFirstTouch, upWho?.nguonFirstTouch], allowPhones, 80),
      nguonLastTouch: firstStr([attributionRow?.nguonLastTouch, attributionRow?.lastTouch, attributionRow?.utmSource, attributionRow?.utm_source, khachSnapshot?.nguonLastTouch, upWho?.nguonLastTouch], allowPhones, 80),
      salePhuTrach: firstStr([khachSnapshot?.salePhuTrach, khachNguCanh?.salePhuTrach, upWho?.salePhuTrach], allowPhones, 64),
    },
    current_triage_lane: {
      lane: TRIAGE_LANES.includes(triage?.lane) ? triage.lane : (up?.current_triage_lane?.lane || 'TU_PHUC_VU_NUOI_DUONG'),
      intentScore: clamp(Number.isFinite(Number(triage?.intentScore)) ? Number(triage.intentScore) : (Number(up?.current_triage_lane?.intentScore) || 20), 0, 100),
      trangThaiPhong: cleanStr(trangThaiPhong || 'MO', allowPhones, 32) || 'MO',
    },
    verified_facts: dedupClean(rawFacts, allowPhones, 10, 180), do_not_ask_again: dna, next_best_questions,
  });
}

/** Tuần tự hóa AgentBriefingCard thành khối prompt văn bản phẳng (không < >, <= 800 token). */
export function formatBriefingCardPrompt(card, allowPhones = DEFAULT_COMPANY_PHONES) {
  if (!card || typeof card !== 'object') return '';
  const w = card.who_and_source || {};
  const l = card.current_triage_lane || {};
  const daXacThuc = w.daXacThuc === true;
  const toChuc = daXacThuc && w.toChucTen ? cleanStr(w.toChucTen, allowPhones, 120) : '';
  const nguon = [w.nguonFirstTouch, w.nguonLastTouch].map((x) => cleanStr(x, allowPhones, 80)).filter(Boolean).join(' → ');
  const sale = w.salePhuTrach ? cleanStr(w.salePhuTrach, allowPhones, 64) : '';
  const head = [
    `[AgentBriefingCard v${cleanStr(card.schemaVersion || '1.0.0', allowPhones, 16)}]`,
    `Khach: ${cleanStr(w.xungHo || 'anh/chị', allowPhones, 64)} (${cleanStr(w.khachId || 'tam', allowPhones, 64)}) | XacThuc: ${daXacThuc ? 'true' : 'false'}${toChuc ? ` | ToChuc: ${toChuc}` : ''}${nguon ? ` | Nguon: ${nguon}` : ''}${sale ? ` | Sale: ${sale}` : ''}`,
    `PhanLan: ${cleanStr(l.lane || 'TU_PHUC_VU_NUOI_DUONG', allowPhones, 32)} (${clamp(Number(l.intentScore) || 0, 0, 100)}/100) | Phong: ${cleanStr(l.trangThaiPhong || 'MO', allowPhones, 32)}`,
  ];
  const facts = Array.isArray(card.verified_facts) ? card.verified_facts.slice(0, 10).map((x) => cleanStr(x, allowPhones, 180)).filter(Boolean) : [];
  const dna = Array.isArray(card.do_not_ask_again) ? card.do_not_ask_again.slice(0, 8).map((x) => cleanStr(x, allowPhones, 80)).filter(Boolean) : [];
  const nbq = Array.isArray(card.next_best_questions) ? card.next_best_questions.slice(0, 2).map((x) => cleanStr(x, allowPhones, 160)).filter(Boolean) : [];
  const render = (fs, d, q) => [...head, fs.length ? `DuKien: ${fs.join('; ')}` : '', d.length ? `KhongHoiLai: ${d.join(', ')}` : '', q.length ? `GoiYHoi: ${q.join(' | ')}` : '', '[/AgentBriefingCard]'].filter(Boolean).join('\n');
  let out = render(facts, dna, nbq);
  while (estimateTokens(out) > TOKEN_BUDGET_MAX && facts.length) { facts.pop(); out = render(facts, dna, nbq); }
  while (estimateTokens(out) > TOKEN_BUDGET_MAX && dna.length) { dna.pop(); out = render(facts, dna, nbq); }
  while (estimateTokens(out) > TOKEN_BUDGET_MAX && nbq.length) { nbq.pop(); out = render(facts, dna, nbq); }
  return out;
}
