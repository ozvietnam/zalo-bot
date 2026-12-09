// core/live-lifecycle-kit.js — Kit #63 (ai-live-v2 <8s, prewarm, streamer an toàn) & Kit #60 (lọc rác vi mô, Spec 069).
import { normVi } from './text.js';
import { redact, findLeak } from './redact.js';
import { cheSdt, DEFAULT_COMPANY_PHONES } from './sdt.js';

const MANDATORY_LEGAL_RE = /đã hết hiệu lực|đang tạm ngưng hiệu lực/i;
const DOC_FULL_RE = /(?<![\p{L}\d/])\d{1,5}\/(?:19|20)\d{2}\/[A-ZĐƠƯĂÂÊÔa-zđơưăâêô][A-ZĐƠƯĂÂÊÔa-zđơưăâêô0-9-]*(?![\p{L}\d/])/gu;
const DOC_SHORT_RE = /\b(?:nghi\s+dinh|thong\s+tu(?:\s+lien\s+tich)?|quyet\s+dinh|nghi\s+quyet|nd|tt|qd|nq)\s*(?:so\s*)?\d{1,5}(?:\/(?:19|20)\d{2})?\b|\b\d{1,5}\/(?:19|20)\d{2}\b/;
const LEGAL_SIGNAL_RE = /\b(?:chu\s+giai|hieu\s+luc|het\s+hieu\s+luc|tam\s+ngung|van\s+ban|nghi\s+dinh|thong\s+tu|quyet\s+dinh|nghi\s+quyet|qcvn|tcvn|luat|ktcl|ktcn|tien\s+kiem|hau\s+kiem|tach\s+ma|gop\s+ma|nhom\s+\d{4}|cas|hoa\s+chat|phap\s+ly|de\s+nham|nham\s+ma|phan\s+biet|tien\s+le|tb-tchq|c\/o|form\s*e|acfta|cbpg|shtt|tri\s+gia)\b/;
const SPEC_TAX_RE = /\b(?:thue|mfn|acfta|vat|gtgt|form\s*e|c\/o|uu\s+dai)\b/;
const SPEC_POLICY_RE = /\b(?:thu\s+tuc|giay\s+phep|ktcl|ktcn|kiem\s+tra|chinh\s+sach|dieu\s+kien|cong\s+bo|hop\s+quy)\b/;
const NOTE_SIGNAL_RE = /\b(?:chu\s+giai|mo\s+ta|phan\s+nhom|nhom\s+\d{4})\b/;
const MULTI_INTENT_RE = /\b(?:so\s+sanh|khac\s+nhau|phan\s+biet|vua\s+.{1,30}\bvua|dong\s+thoi|ket\s+hop)\b/;
const CORE_STICKY = Object.freeze(['tim_ma_hs', 'tra_thue', 'tra_thu_tuc_nhap_khau']);
const LEGAL_STICKY = Object.freeze(['tra_hieu_luc_van_ban', 'hoi_phap_luat', 'tra_thu_tuc_nhap_khau', 'tra_thue', 'tim_ma_hs']);
const FORBIDDEN_TOOLS = new Set(['gui_phan_hoi', 'bao_loi', 'yeu_cau_dat_qua_oz', 'yeu_cau_chuyen_gia_oz', 'xem_tai_khoan', 'bo_sung_du_kien', 'ket_qua_phan_loai', 'ket_qua_soat']);
const FREE_SPEC_TOOLS = new Set(['tra_thue', 'tra_thu_tuc_nhap_khau', 'tra_hieu_luc_van_ban', 'hoi_phap_luat', 'tra_chu_giai']);

const PHONE_SPAN_RE = /(?<!\d)(?:(?:\+|00)84[\s.-]?(?:\(\s*0\s*\)\s*)?|0)(?:[35789](?:[\s.-]?\d){8}|2(?:[\s.-]?\d){8,9})(?!\d)/g;
const DATE_SPAN_RE = /\b(?:(?:19|20)\d{2}[/-](?:0?[1-9]|1[0-2])[/-](?:0?[1-9]|[12]\d|3[01])|(?:0?[1-9]|[12]\d|3[01])[/-](?:0?[1-9]|1[0-2])[/-](?:19|20)\d{2})\b/g;
const UNIT_NUMBER_RE = /(?<![\d.])\d+(?:[.,]\d+)?\s*(?:v|vac|vdc|w|kw|mw|a|ma|ah|mah|wh|kwh|hz|khz|mhz|ghz|mm|cm|m|km|g|kg|mg|ml|l|lit|bar|psi|pa|kpa|mpa|rpm|cbm|m3|btu|db|gb|mb|tb)(?![\p{L}\d])/giu;
const HS_CAND_RE = /(?<!\d)(\d{4}(?:\.\d{2}){1,2}|\d{6,8})(?!\d)/g;
const ABBR = new Set(['tp', 'tx', 'tt', 'vd', 'v.v', 'mr', 'mrs', 'ms', 'dr', 'ths', 'ts', 'pgs', 'gs', 'ltd', 'inc', 'vs', 'etc', 'fig', 'art', 'sec', 'ch']);
const PROMPT_LEAK_RE = /===\s*LUẬT\s+BẮT\s+BUỘC\s*===|\b(?:LUẬT\s+XƯƠNG\s+SỐNG|CẤU\s+TRÚC\s+SYSTEM\s+PROMPT|OZ_MCP_TOKEN|COOKIE_SECRET)\b|<\/?(?:ngu_canh_khach_khong_tin_cay|system|developer)\b/i;
const LAN_TAIL_RE = new RegExp(String.raw`\b192(?:\.${'168'}(?:\.\d{0,3}(?:\.\d{0,3})?)?)?$`);
const PENDING_TAILS = [/\bBearer(?:\s+\S*)?$/i, /\b(?:AIza|sk-|gh[pousr]_|github_pat_|eyJ|AKIA|ASIA|xox[abp]-)[0-9A-Za-z_.:+/=-]*$/i, /\/(?:Users|home|opt|usr|etc|var|srv|root|tmp)(?:\/[^\s)'"`<>]*)?$/i, /(?:\+|00)84[\s.-]?(?:\(\s*0\s*\)\s*)?[\d\s.-]{0,12}$/, /\b0[235789][\s.-]?\d{1,10}(?:[\s.-]\d{0,4})?$/, LAN_TAIL_RE, /===[^\n]{0,32}$/, /<\/?(?:ngu_canh_khach_khong_tin_cay|system|developer)[^>]*$/i];
const SAFE_LIVE_TEXT = 'Dạ em chưa đủ dữ kiện xác thực từ hệ thống, để em chuyển chuyên viên OZ hỗ trợ trực tiếp mình nhé.';

/** Trích xuất đồng thời mã HS 6/8 số & số hiệu văn bản quy phạm để đón đầu ở t=0. */
export function extractSpeculativeTargets(cauHoi = '', opts = {}) {
  const raw = String(cauHoi ?? '').normalize('NFC').trim(), norm = normVi(raw);
  const timeoutMs = Number(opts.timeoutMs) > 0 ? Math.trunc(Number(opts.timeoutMs)) : 4500;
  const forbidTraThue = Boolean(opts.forbidTraThue), isRej = typeof opts.isRejectedUserHs === 'function' ? opts.isRejectedUserHs : null;
  const allowed = opts.allowedTools instanceof Set ? opts.allowedTools : (Array.isArray(opts.allowedTools) ? new Set(opts.allowedTools.map((t) => (typeof t === 'string' ? t : t?.name)).filter(Boolean)) : null);
  const canCall = (n) => FREE_SPEC_TOOLS.has(n) && !FORBIDDEN_TOOLS.has(n) && (!allowed || allowed.has(n));
  const docNumbers = [...new Set((raw.match(DOC_FULL_RE) || []).map((d) => { const p = d.trim().split('/'); return p.length < 3 ? d.trim() : `${p[0]}/${p[1]}/${p.slice(2).join('/').toUpperCase()}`; }))];
  const masked = raw.replace(DOC_FULL_RE, ' ').replace(PHONE_SPAN_RE, ' ').replace(DATE_SPAN_RE, ' ').replace(UNIT_NUMBER_RE, ' ');
  const hsCodes = [];
  for (const m of masked.matchAll(HS_CAND_RE)) {
    const d = m[1].replace(/\D/g, ''), ch = Number(d.slice(0, 2));
    if ((d.length === 6 || d.length === 8) && !/^20[1-3]\d(?:0[1-9]|1[0-2])/.test(d) && ch >= 1 && ch <= 97 && !isRej?.(d) && !hsCodes.includes(d)) hsCodes.push(d);
  }
  const hasLegalSignal = docNumbers.length > 0 || DOC_SHORT_RE.test(norm) || LEGAL_SIGNAL_RE.test(norm);
  const targets = [], seen = new Set();
  const push = (name, args, reason) => { const k = `${name}:${JSON.stringify(args)}`; if (canCall(name) && !seen.has(k)) { seen.add(k); targets.push({ name, args, tier: 'mien_phi', reason, timeoutMs }); } };
  if (hsCodes.length > 0 && !forbidTraThue) {
    const tax = SPEC_TAX_RE.test(norm), pol = SPEC_POLICY_RE.test(norm), note = NOTE_SIGNAL_RE.test(norm);
    for (const hs of hsCodes.slice(0, 2)) {
      if (tax || !pol) push('tra_thue', { maHs: hs, ...(opts.xuatXu ? { xuatXu: String(opts.xuatXu) } : {}) }, 'hs-tax-prewarm');
      if (pol || !tax) push('tra_thu_tuc_nhap_khau', { maHs: hs }, 'hs-policy-prewarm');
      if (note) push('tra_chu_giai', { maHs: hs }, 'hs-note-prewarm');
    }
  }
  for (const soHieu of docNumbers.slice(0, 4)) push('tra_hieu_luc_van_ban', { soHieu }, 'doc-validity-prewarm');
  if (hasLegalSignal && raw) push('hoi_phap_luat', { cauHoi: raw.slice(0, 400) }, 'legal-query-prewarm');
  return { hsCodes, docNumbers, hasHsSignal: hsCodes.length > 0, hasLegalSignal, forbidTraThue, timeoutMs, targets };
}

/** Chọn ngân sách 4/6 công cụ & mở khóa chatGraph cho tra HS đơn (không bị !geminiKey chặn). */
export function selectLiveToolBudget(cauHoi = '', opts = {}) {
  const raw = String(cauHoi ?? '').normalize('NFC').trim(), norm = normVi(raw);
  const hopDong = opts.hopDong || 'ai-live-v2', intent = String(opts.intent || '').trim();
  const spec = extractSpeculativeTargets(raw, opts);
  const needsLegalBudget = spec.hasLegalSignal || spec.docNumbers.length > 0 || MULTI_INTENT_RE.test(norm) || spec.hsCodes.length > 1;
  const maxToolsPerTurn = hopDong === 'ai-live-v2' ? (needsLegalBudget ? 6 : 4) : 6;
  const stickyToolNames = needsLegalBudget ? [...LEGAL_STICKY] : [...CORE_STICKY];
  const canGraphIntent = !intent || intent === 'hs_lookup' || (intent === 'hs_agent' && !spec.hasHsSignal);
  const useChatGraph = Boolean(opts.chatGraphEnabled !== false && hopDong === 'ai-live-v2' && canGraphIntent && !needsLegalBudget && !opts.hasImage);
  return { hopDong, maxToolsPerTurn, stickyToolNames, needsLegalBudget, useChatGraph, ...spec };
}

function isProtectedDot(s, i) {
  const prev = s[i - 1] || '', next = s[i + 1] || '';
  if ((/\d/.test(prev) && /\d/.test(next)) || prev === '.' || next === '.' || (next && !/[\s"')\]”’»]/.test(next))) return true;
  const m = /([\p{L}.]+)$/u.exec(s.slice(Math.max(0, i - 16), i));
  if (!m) return false;
  const tok = m[1], lo = tok.toLowerCase(), after = s.slice(i + 1);
  return ABBR.has(lo) || (tok.length === 1 && /^[A-ZĐ]$/.test(tok) && /^\s+\d/.test(after)) || (lo === 'no' && /^\s+\d/.test(after));
}

function splitSentences(text) {
  const s = String(text ?? '').trim(), out = [];
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if ((ch !== '.' && ch !== '!' && ch !== '?' && ch !== '…') || (ch === '.' && isProtectedDot(s, i))) continue;
    if (s[i + 1] && !/\s/.test(s[i + 1])) continue;
    const seg = s.slice(start, i + 1).trim();
    if (seg) out.push(seg);
    let next = i + 1;
    while (next < s.length && /\s/.test(s[next])) next++;
    start = next; i = next - 1;
  }
  if (s.slice(start).trim()) out.push(s.slice(start).trim());
  return out;
}

/** Rút gọn khẩu ngữ giữ trọn cụm hiệu lực pháp luật trong maxWords (kể cả khi mở đầu dài). */
export function compressKeepingMandatory(text, maxWords = 45) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const sentences = splitSentences(clean), mand = sentences.find((c) => MANDATORY_LEGAL_RE.test(c)) || null;
  let spoken = (mand ? [mand, ...sentences.filter((c) => c !== mand).slice(0, 1)] : sentences.slice(0, 2)).join(' ').trim() || clean;
  let words = spoken.split(/\s+/).filter(Boolean);
  if (words.length > maxWords) {
    if (mand && !MANDATORY_LEGAL_RE.test(words.slice(0, maxWords).join(' '))) {
      spoken = mand.split(/[,;]+/).map((x) => x.trim()).find((x) => MANDATORY_LEGAL_RE.test(x)) || mand;
      words = spoken.split(/\s+/).filter(Boolean);
    }
    if (words.length > maxWords) {
      const m = MANDATORY_LEGAL_RE.exec(spoken);
      if (m) {
        const pre = spoken.slice(0, m.index).trim().split(/\s+/).filter(Boolean), tail = spoken.slice(m.index).trim().split(/\s+/).filter(Boolean);
        spoken = tail.length <= maxWords ? [...pre.slice(-Math.max(0, maxWords - tail.length)), ...tail].join(' ') : tail.slice(0, maxWords).join(' ');
      } else spoken = words.slice(0, maxWords).join(' ');
      spoken = spoken.replace(/[,:;\-]+$/, '');
    }
  }
  return spoken.trim();
}

/** Streamer phát câu NDJSON an toàn: giữ holdbackChars chống cắt đôi SĐT/bí mật qua chunk. */
export function createSafeSentenceStreamer({ maxLiveWords = 45, holdbackChars = 24, companyPhones = DEFAULT_COMPANY_PHONES, turnId = '' } = {}) {
  const hold = Math.max(12, Math.trunc(Number(holdbackChars) || 24)), cap = Math.max(10, Math.trunc(Number(maxLiveWords) || 45));
  const safeMask = (s) => cheSdt(redact(String(s ?? '')), { allowPhones: companyPhones });
  const hasLeakAny = (s) => Boolean(findLeak(s) || PROMPT_LEAK_RE.test(String(s ?? '').normalize('NFC')));
  let buf = '', rawAll = '', tail = '', seq = 0, usedWords = 0, blocked = false;
  const parts = [];
  const pendingIdx = (s) => {
    const u = s.toUpperCase(), b = u.lastIndexOf('-----BEGIN');
    let best = b >= 0 && u.indexOf('-----END', b + 10) === -1 ? b : -1;
    for (const re of PENDING_TAILS) { const m = re.exec(s); if (m && (best === -1 || m.index < best)) best = m.index; }
    return best;
  };
  const emitDelta = (sentence) => {
    const rawS = String(sentence ?? '').trim(), masked = safeMask(rawS).trim(), ctx = tail ? `${tail} ${rawS}` : rawS;
    if (!masked || hasLeakAny(rawS) || hasLeakAny(masked) || hasLeakAny(ctx)) blocked = true;
    const finalTxt = blocked ? SAFE_LIVE_TEXT : masked;
    parts.push(finalTxt); tail = rawS.slice(-64);
    const w = finalTxt.split(/\s+/).filter(Boolean).length, hasMand = MANDATORY_LEGAL_RE.test(finalTxt);
    let speechText = '';
    if (usedWords + w <= cap) { speechText = finalTxt; usedWords += w; }
    else if (hasMand) { speechText = compressKeepingMandatory(finalTxt, Math.max(cap - usedWords, 14)); usedWords += speechText.split(/\s+/).filter(Boolean).length; }
    return { phase: 'delta', ...(turnId ? { turnId } : {}), seq: seq++, text: finalTxt, speechText, displayOnly: !speechText, hasMandatoryLegal: hasMand };
  };
  return {
    push(chunk) {
      if (blocked || chunk == null || !String(chunk)) return [];
      const s = String(chunk); rawAll += s; buf += s;
      const out = [];
      for (;;) {
        const pi = pendingIdx(buf), effHold = pi >= 0 ? Math.max(hold, 96, buf.length - pi) : hold, limit = buf.length - effHold;
        let splitAt = -1;
        for (let i = 0; i < limit; i++) {
          const ch = buf[i];
          if ((ch !== '.' && ch !== '!' && ch !== '?' && ch !== '…') || (ch === '.' && isProtectedDot(buf, i)) || (buf[i + 1] && !/\s/.test(buf[i + 1]))) continue;
          let e = i + 1; while (e < limit && /\s/.test(buf[e])) e++;
          if (buf.length - e >= effHold) { splitAt = e; break; }
        }
        if (splitAt <= 0) break;
        const head = buf.slice(0, splitAt).trim(); buf = buf.slice(splitAt);
        if (head) out.push(emitDelta(head));
        if (blocked) { buf = ''; break; }
      }
      return out;
    },
    flush(meta = {}) {
      const frames = [];
      if (!blocked && buf.trim()) for (const s of splitSentences(buf.trim())) { frames.push(emitDelta(s)); if (blocked) break; }
      buf = '';
      const fullClean = safeMask(rawAll).trim(), globalLeak = blocked || hasLeakAny(rawAll) || hasLeakAny(fullClean);
      const vanBanHienThi = globalLeak || !fullClean ? (parts.length && !globalLeak ? parts.join(' ') : SAFE_LIVE_TEXT) : fullClean;
      const loiNoi = globalLeak ? SAFE_LIVE_TEXT : compressKeepingMandatory(vanBanHienThi, cap);
      return { frames, finalFrame: { phase: 'final', ...(turnId ? { turnId } : {}), ok: meta.ok !== false, hopDong: 'ai-live-v2', loiNoi, vanBanHienThi, leakedBlocked: globalLeak, ...meta } };
    },
  };
}

const STICKER_RE = /^\[(?:sticker|nhan dan|nhãn dán|emoji|icon|reaction)\]$/iu;
const COMMENT_MARKER_RE = /^(?:ban dang phan hoi binh luan\b|you are responding to a user comment\b|facebook tao doan chat nay vi\b|xem binh luan$|view comment$|da (?:binh luan ve bai viet|tra loi ve mot bai viet))/i;
const AUTO_ECHO_RE = /\b(?:ban dang phan hoi binh luan\b|you are responding to a user comment\b|facebook tao doan chat nay vi\b|day la oz viet nam[\s\-—–:,]+doi ho tro nhap hang trung quoc\b|em thay anh[\s/]+chi co comment\b[^\n]{0,80}\btim san pham gi ben trung quoc vay a\b)\b/i;
const SPAM_KW_RE = /\b(?:co bac|no hu|tai xiu|casino|kubet|nha cai|viec nhe luong cao|tuyen ctv|hoa hong khung|vay tin chap|boc bat ho|tang tuong tac|keo mem|ban data khach)\b/;
const XNK_KEEP_RE = /\b(?:van|bi|ong|bom|da|chi|ban|nha|on|den|pin|led|pvc|cnc|hs|vat|co|air|sea|fcl|lcl|cont|kg|cbm)\b/;
const FILLER_W = new Set(['alo', 'hi', 'hello', 'hey', 'chao', 'xin', 'da', 'vang', 'uh', 'um', 'u', 'ok', 'oke', 'okay', 'k', 'kk', 'thanks', 'thank', 'tks', 'cam', 'on', 'shop', 'ad', 'bot', 'oz', 'em', 'anh', 'chi', 'ban', 'minh', 'oi', 'a', 'nha', 'nhe', 'roi', 'vang a']);

export function isMicroNoiseText(rawText) {
  const raw = String(rawText ?? '').trim();
  if (!raw || STICKER_RE.test(raw)) return true;
  const compact = raw.replace(/\s+/g, '');
  if (!compact || (!/[\p{L}\p{N}]/u.test(compact) && [...compact].length <= 16)) return true;
  if (raw.length > 24 || /\d/.test(raw) || raw.includes('@') || /(?:https?:\/\/|www\.)/i.test(raw) || /(?:đá|chỉ|bàn|nhà|ổn|van|bi|ống|bơm|đèn)/i.test(raw)) return false;
  const cleaned = normVi(raw).replace(/\bcam on\b/g, 'thanks').replace(/\bxin chao\b/g, 'chao').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return true;
  const words = cleaned.split(' ');
  return words.length <= 3 && !words.some((w) => XNK_KEEP_RE.test(w) && !FILLER_W.has(w)) && words.every((w) => FILLER_W.has(w));
}

/** Bộ lọc rác vi mô tầng 1 trước long-term-memory & oz-khach-api (Kit #60). */
export function filterMicroConversationNoise(events = [], opts = {}) {
  const kept = [], dropped = [], seenGreet = new Map();
  for (const ev of (Array.isArray(events) ? events : [])) {
    if (!ev || typeof ev !== 'object') continue;
    const text = String(ev.noiDungDaLoc ?? ev.noiDung ?? ev.text ?? '').trim(), norm = normVi(text);
    const hasCargo = Boolean(ev.hasPhoto || ev.hasAudio || ev.trangThaiLoHang);
    const isEcho = Boolean(ev.is_echo ?? ev.isEcho), isStaff = Boolean(ev.isHumanStaff || ev.nguon === 'human' || ev.loai === 'TIN_NHAN_HUMAN');
    const isAutoMeta = String(ev.metadata ?? '').trim().toUpperCase() === 'AUTO_REPLY' || AUTO_ECHO_RE.test(norm);
    let reason = null;
    if (ev.triageLane === 'SPAM_DO_GIA' || ev.lane === 'SPAM_DO_GIA' || SPAM_KW_RE.test(norm) || (!hasCargo && !/[\p{L}\p{N}]/u.test(text.replace(/\s+/g, '')) && text.replace(/\s+/g, '').length >= 20)) reason = 'spam_do_gia';
    else if (ev.isCommentMarker || ev.loai === 'comment-marker' || (!hasCargo && norm && norm.split('\n').every((l) => COMMENT_MARKER_RE.test(l.trim())))) reason = 'comment_marker';
    else if (isEcho && (!isStaff || isAutoMeta || opts.dropAllEcho)) reason = 'is_echo';
    else if (isAutoMeta) reason = 'auto_echo_meta';
    else if (!hasCargo && isMicroNoiseText(text)) reason = STICKER_RE.test(text) || !/[\p{L}\p{N}]/u.test(text) ? 'empty_or_sticker' : 'micro_filler';
    else if ((ev.nguon === 'bot' || ev.loai === 'TIN_NHAN_BOT' || ev.speaker === 'bot') && /\b(?:da em chao|chao anh chi|da em nhan duoc tin hieu|em co the ho tro gi)\b/.test(norm) && norm.length <= 220) {
      const ck = String(ev.cuocId ?? ev.convId ?? '_global'), set = seenGreet.get(ck) || new Set();
      if (set.has(norm)) reason = 'repeated_bot_greeting'; else { set.add(norm); seenGreet.set(ck, set); }
    }
    if (reason) dropped.push({ ...ev, noiseDecision: 'DROP', reason }); else kept.push({ ...ev, noiseDecision: 'KEEP', reason: 'meaningful_event' });
  }
  return { kept, dropped, stats: { total: kept.length + dropped.length, kept: kept.length, dropped: dropped.length } };
}
