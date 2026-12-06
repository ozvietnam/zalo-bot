// Văn bản tiếng Việt: chuẩn hoá, độ giống, tách số tiền, nhận tin chào kết, chia tin dài.

export const normVi = (s) =>
  String(s ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\u034F\u061C\u115F\u1160\u180B-\u180F\u2800\u3164\uFE00-\uFE0F\uFFA0\u{E0020}-\u{E007F}\u{E0100}-\u{E01EF}]/gu, '')
    .replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();

const words = (s) => new Set(normVi(s).split(/[^a-z0-9]+/).filter(Boolean));

/** Độ giống theo tập từ đã chuẩn hoá, 0..1. Rỗng thì 0. */
export function jaccard(a, b) {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter += 1;
  return inter / (A.size + B.size - inter);
}

// Số: 25.650 | 25,650 | 1,5 | 800. Chỉ `.` và `,` ngăn nghìn/thập phân; dấu cách KHÔNG ngăn nghìn
// (giới hạn đã biết: "25 650đ" ra [650], đổi lại "mua 3 250.000đ" ra [250000]).
const NUM = String.raw`\d+(?:[.,]\d+)*`;
const PFX = String.raw`[¥$₫€£₩]|(?<![\p{L}\p{N}])(?:chf|vnđ|vnd|aud|cad|sgd|euro|eur|usd|gbp|jpy|krw|cny|rmb|ndt|hkd|thb|twd|myr|aed)(?![\p{L}])`;
const UNIT = String.raw`(?:tỷ|tỉ|triệu|nghìn|ngàn)(?:\s*(?:đồng|vnđ|vnd|đ|₫))?|nhân dân tệ|tr|tệ|vnđ|vnd|đồng|đ|₫|euro|eur|usd|gbp|jpy|krw|cny|rmb|ndt|hkd|thb|chf|aud|cad|sgd|twd|myr|aed|k|\$|¥|€|£|₩`;
const MONEY_RE = new RegExp(
  String.raw`(?<![\p{N}.,])(?:(${PFX})\s*(${NUM})|(${NUM})\s*(${UNIT})(?![\p{L}\p{N}])|(?<![\p{L}])(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*d(?![\p{L}\p{N}]))`,
  'giu',
);

function parseNum(raw) {
  const t = raw.replace(/\s+/g, '');
  const parts = t.split(/[.,]/);
  if (parts.length === 1) return Number(t);
  const last = parts[parts.length - 1];
  // Nhóm cuối 3 chữ số: mọi dấu là ngăn nghìn. Ngược lại: dấu cuối là thập phân.
  if (last.length === 3) return Number(parts.join(''));
  return Number(parts.slice(0, -1).join('') + '.' + last);
}

const MULT = { k: 1_000, nghìn: 1_000, ngàn: 1_000, tr: 1_000_000, 'triệu': 1_000_000, 'tỷ': 1_000_000_000, 'tỉ': 1_000_000_000 };
const FABRIC_VOCAB = String.raw`(?:vải|vai|sợi\s*chỉ|soi\s*chi|sợi|soi|nylon|ni[\s-]*lông|polyester|oxford|canvas|cordura|bạt|bat|dù|du|lưới|luoi|chỉ\s*(?:may|thêu|dệt|khâu|nhựa|nylon|polyester)|chi\s*(?:may|theu|det|khau|nhua|nylon|polyester)|dệt|det|denier)`, STRICT_DENIER_VOCAB = String.raw`(?:${FABRIC_VOCAB}|chống\s*thấm|chong\s*tham|pu|pvc|balo|ba\s*lô|ba\s*lo|lều|leu|vali|va\s*li|áo\s*(?:chống\s*nắng|khoác|mưa|gió|phao|bảo\s*hộ)|ao\s*(?:chong\s*nang|khoac|mua|gio|phao|bao\s*ho)|túi\s*(?:vải|dù|trống|đeo)|túi|tui|dây(?:\s*đai)?|day(?:\s*dai)?|đai|dai|chống\s*nước|chong\s*nuoc|trượt\s*nước|truot\s*nuoc|phủ\s*(?:pu|pvc|bạc)|cán\s*(?:pu|pvc|màng)|vỏ(?:\s*(?:ghế|đệm|nệm|gối|chăn|bọc))?|vo(?:\s*(?:ghe|dem|nem|goi|chan|boc))?|ghế\s*xếp|ghe\s*xep|ống\s*phi|ong\s*phi|góc|goc)`;
const SOFT_DENIER_VOCAB = String.raw`(?:áo\s*khoác|ao\s*khoac|tạp\s*dề|tap\s*de|áo|ao|quần|quan|rèm(?:\s*cửa)?|rem(?:\s*cua)?|giày|giay|dép|dep|mũ|nón|găng|gang|đệm|dem|nệm|nem|ghế|ghe|nhựa|nhua|vỏ|vo|máy\s*in|may\s*in|bản\s*vẽ|ban\s*ve)`;
const PRICE_KW = String.raw`(?:giá|gia|phí|phi|cước|cuoc|tiền|tien|cọc|coc|mua|bán|ban|trả|tra|còn|con|giảm|giam|nộp|nop|(?<!(?:áo|ao|quần|quan|váy|vay|bộ|bo|mùa|mua|đồ|do)\s)thu(?!\s+(?:đông|dong|nhập|nhap|hồi|hoi|gọn|gon|nhỏ|nho|hẹp|hep|hoạch|hoach)(?![\p{L}\p{N}]))|cần|can)(?![\p{L}\p{N}])`;
const PRICE_LINK = String.raw`(?:bán|ban|mua|nhập|nhap|sỉ|si|lẻ|le|tổng\s*cộng|tong\s*cong|cộng|cong|tạm\s*tính|tam\s*tinh|của|cua|là|la|chỉ|chi|khoảng|khoang|tầm|tam|bằng|bang)(?![\p{L}\p{N}])`;
const DENIER_SEP = String.raw`[\s,.;:()\[\]/%–—=-]`;
const FABRIC_BEFORE_RE = new RegExp(String.raw`(?:^|[^\p{L}\p{N}])${FABRIC_VOCAB}(?:${DENIER_SEP}+(?!${PRICE_KW})[\p{L}\p{N}]+){0,8}${DENIER_SEP}*$`, 'iu');
const STRICT_DENIER_BEFORE_RE = new RegExp(String.raw`(?:^|[^\p{L}\p{N}])${STRICT_DENIER_VOCAB}(?:${DENIER_SEP}+(?!${PRICE_KW})[\p{L}\p{N}]+){0,10}${DENIER_SEP}*$`, 'iu');
const SOFT_DENIER_BEFORE_RE = new RegExp(String.raw`(?:^|[^\p{L}\p{N}])${SOFT_DENIER_VOCAB}(?:${DENIER_SEP}+(?!${PRICE_KW})[\p{L}\p{N}]+){0,10}${DENIER_SEP}*$`, 'iu');
const DENIER_AFTER_RE = new RegExp(String.raw`^${DENIER_SEP}*(?:(?!${PRICE_KW})[\p{L}\p{N}]+${DENIER_SEP}+){0,10}(?:${STRICT_DENIER_VOCAB}|${SOFT_DENIER_VOCAB})(?![\p{L}\p{N}])`, 'iu');
const AFTER_CURRENCY_RE = /^\s*(?:là|la|=|:|-|–|—|giá|gia|chỉ|chi|khoảng|khoang|tầm|tam)?\s*\d[\d.,]*\s*(?:k|tr|triệu|trieu|nghìn|nghin|ngàn|ngan|tỷ|tỉ|đồng|vnđ|vnd|đ|₫)(?![\p{L}\p{N}])/iu, PER_UNIT_AFTER_RE = /^\s*\/\s*(?:cái|cai|chiếc|chiec|bộ|bo|sp|sản\s*phẩm|san\s*pham|kg|ký|ky|tấn|tan|m3|cbm|khối|khoi|mét|met|m|cặp|cap|đôi|doi|hộp|hop|thùng|thung|kiện|kien|gói|goi|lô|lo|chai|lọ|viên|vien|túi|tui|áo|ao|quần|quan|lần|lan|lượt|luot|ngày|ngay|tháng|thang|người|nguoi|vé|ve|tờ|to|cuốn|cuon|quyển|quyen|cây|cay|con)(?![\p{L}\p{N}])/iu;
const PRICE_TAIL_RE = new RegExp(String.raw`(?:^|[^\p{L}\p{N}])${PRICE_KW}(?:${DENIER_SEP}+${PRICE_LINK}){0,3}${DENIER_SEP}*$`, 'iu');
const HAS_PRICE_BEFORE_RE = new RegExp(String.raw`(?:^|[^\p{L}\p{N}])(?:giá|gia|phí|phi|cước|cuoc|tiền|tien|tổng(?!\s*(?:hợp|hop)\b)|tong(?!\s*hop\b)|cọc|coc|mua|bán|ban|trả|tra|còn|con|giảm|giam|nộp|nop|(?<!(?:áo|ao|quần|quan|váy|vay|bộ|bo|mùa|mua|đồ|do)\s)thu(?!\s+(?:đông|dong|nhập|nhap|hồi|hoi|gọn|gon|nhỏ|nho|hẹp|hep|hoạch|hoach)(?![\p{L}\p{N}]))|cần|can)(?![\p{L}\p{N}])(?:${DENIER_SEP}+[\p{L}\p{N}]+){0,20}${DENIER_SEP}*$`, 'iu');

/** Số tiền (số, theo thứ tự xuất hiện) đi kèm đơn vị tiền. "%" không phải tiền. */
export function extractMoney(s) {
  const str = String(s ?? '').normalize('NFC');
  const out = [];
  for (const m of str.matchAll(MONEY_RE)) {
    const raw = m[2] ?? m[3] ?? m[5];
    if (m[5] !== undefined) {
      const before = str.slice(Math.max(0, m.index - 120), m.index), after = str.slice(m.index + m[0].length, m.index + m[0].length + 36), hasUnitPrice = PER_UNIT_AFTER_RE.test(after), isBigVnd = /[.,]\d{3}$/.test(raw) || parseNum(raw) >= 10000;
      const hasLink = /(?<!\b(?:sợi|soi|cuộn|cuon)\s+)(?:chỉ|chi|là|la|bằng|bang|khoảng|khoang|tầm|tam|=|:)(?:\s+(?:khoảng|khoang|tầm|tam|cỡ|co))?\s*$/iu.test(before) || /(?:giá|gia)\s+(?:của|cua)(?:\s+[\p{L}\p{N}]+){1,18}\s*(?<!\b(?:vải|vai|sợi|soi|chỉ|chi|nylon|polyester|oxford|canvas|cordura|bạt|bat|denier)\s*)$/iu.test(before);
      const isFabricDenier = FABRIC_BEFORE_RE.test(before) && !hasLink && parseNum(raw) < 50000, isStrict = (STRICT_DENIER_BEFORE_RE.test(before) && !(HAS_PRICE_BEFORE_RE.test(before) && hasLink)) || isFabricDenier;
      if (!/d$/i.test(m[0]) || (!hasUnitPrice && ((m[0].endsWith('D') && !HAS_PRICE_BEFORE_RE.test(before)) || (parseNum(raw) < 100 && !HAS_PRICE_BEFORE_RE.test(before)) || (isStrict && (!isBigVnd || isFabricDenier)) || (!isBigVnd && (AFTER_CURRENCY_RE.test(after) || (!HAS_PRICE_BEFORE_RE.test(before) && SOFT_DENIER_BEFORE_RE.test(before)) || (!PRICE_TAIL_RE.test(before) && DENIER_AFTER_RE.test(after))))))) continue;
    }
    if ((m[4] ?? '').toLowerCase() === 'đồng') {
      if (/^\s*(?:ý|hồ|phục|nghiệp|đội|chí|bộ|tình|thời|loạt|hương|màu|tâm|thuận|minh|dạng|nhất|cấu|hành|kiểm|tháp|nai|bằng|loại|cấp|trục|điệu|phẳng|sở|bào)(?![\p{L}\p{N}])/iu.test(str.slice(m.index + m[0].length, m.index + m[0].length + 14))) continue;
    }
    let v = parseNum(raw);
    const u4 = (m[4] ?? '').toLowerCase();
    const mult = MULT[u4] ?? MULT[/^(tỷ|tỉ|triệu|nghìn|ngàn)/.exec(u4)?.[1]] ?? 1;
    if (mult > 1) v = Math.round(v * mult);
    if (Number.isFinite(v)) out.push(v);
  }
  return out;
}

const CLOSER_EMOJI = /[👍🙏👌❤😊😁🥰☺💯️\u{1F3FB}-\u{1F3FF}]/gu;
const CLOSER_RE = /^(?:(?:ok|oke|okie|okay|vang|da|cam on|thanks|thank you|thx)(?: |$))+(?:a|nhe|nha)?$/;

/** Tin chào kết ngắn ("ok ạ", "cảm ơn nhé", "👍"): không cần bot trả lời nữa. */
export function isCloser(s) {
  const raw = String(s ?? '');
  if (!raw.trim() || raw.length > 40 || /\d/.test(raw)) return false;
  const hasEmoji = new RegExp(CLOSER_EMOJI.source, 'u').test(raw);
  const rest = normVi(raw.replace(CLOSER_EMOJI, ' ').replace(/[^\p{L}\p{N}\s]/gu, ' '));
  if (!rest) return hasEmoji;
  return CLOSER_RE.test(rest);
}

/** Chia văn bản thành đoạn ≤ max ký tự, ưu tiên cắt ở dòng trống rồi xuống dòng. (Sao từ lib/zalo.js.) */
export function splitText(text, max = 2000) {
  const s = String(text ?? '').trim();
  if (!s) return [];
  if (s.length <= max) return [s];
  const out = [];
  let rest = s;
  while (rest.length > max) {
    let cut = rest.lastIndexOf('\n\n', max);
    if (cut < max * 0.5) cut = rest.lastIndexOf('\n', max);
    if (cut < max * 0.5) cut = rest.lastIndexOf(' ', max);
    if (cut <= 0) cut = max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}
