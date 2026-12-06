// Đầu nối cấu hình xuất khẩu đa khách thuê quốc tế & định tuyến công cụ nhẹ (0-dependency).
import { getLocalParts, isQuietMinuteWindow, nextLocalBoundaryUtc, rankToolsCausalBm25 } from './cache-singleflight.js';
import { redact } from './redact.js';

export const DEFAULT_TIMEZONE = 'Asia/Ho_Chi_Minh';

/** Kiểm tra múi giờ IANA hợp lệ; rỗng hoặc sai chuẩn rơi an toàn về fallback (Điều VII). */
export function resolveTimeZone(tz, fallback = DEFAULT_TIMEZONE) {
  const candidate = typeof tz === 'string' ? tz.trim() : '';
  if (candidate) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: candidate });
      return candidate;
    } catch {
      // Múi giờ sai chuẩn IANA -> dùng fallback bên dưới, không ném lỗi.
    }
  }
  const fb = typeof fallback === 'string' && fallback.trim() ? fallback.trim() : DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: fb });
    return fb;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

function sanitizeBrand(raw) {
  const pre = String(raw ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[<>]/g, ' ');
  const cleaned = redact(pre)
    .replace(/(?:^|\s)(?:\.{0,2}\/|~\/|\\\\|[a-zA-Z]:[\\/])\S*/g, ' ')
    .replace(/\/(?:Users|home|opt|var|etc|root|tmp|private)\b\S*/gi, ' ')
    .replace(/\*{2,}|\[(?:REDACTED|PATH|STACK)\]/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g, ' ')
    .replace(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)+\b/gi, ' ')
    .replace(/\{[^}]*\}|[{}]/g, '')
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
    .trim();
  return cleaned || 'AI Assistant';
}

export function createTenantProfile({
  brandName = process.env.BOT_BRAND_NAME || 'AI Assistant',
  mcpEndpoint = process.env.MCP_SERVER_URL || '',
  timeZone = process.env.TENANT_TIMEZONE || DEFAULT_TIMEZONE,
  quietStartHour = 23,
  quietEndHour = 7,
  quietStartMinute = null,
  quietEndMinute = null,
  maxToolsPerTurn = 6,
} = {}) {
  const resolvedTimeZone = resolveTimeZone(timeZone);
  const cleanBrand = sanitizeBrand(brandName);
  const rawLimit = Number(maxToolsPerTurn);
  const limit = Number.isFinite(rawLimit) ? Math.max(0, Math.trunc(rawLimit)) : 6;
  const normMin = (m) => ((Math.trunc(Number(m) || 0) % 1440) + 1440) % 1440;
  const startMin = normMin(quietStartMinute != null ? quietStartMinute : Number(quietStartHour) * 60);
  const endMin = normMin(quietEndMinute != null ? quietEndMinute : Number(quietEndHour) * 60);

  /** Kiểm tra Giờ Yên 2 bước IANA DST-safe [startMin, endMin) theo múi giờ khách thuê. */
  function isQuietHour(dateObj = new Date()) {
    if (startMin === endMin || dateObj === null) return false;
    const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
    if (Number.isNaN(d.getTime())) return false;
    const { minuteOfDay } = getLocalParts(resolvedTimeZone, d);
    return isQuietMinuteWindow(minuteOfDay, startMin, endMin);
  }

  /** Mã ngày YYYY-MM-DD, mốc 00:00 kế tiếp & mốc hết Giờ Yên theo DST IANA 2 bước. */
  const localDateKey = (dateObj = new Date()) => getLocalParts(resolvedTimeZone, dateObj).dateKey;
  const nextLocalMidnightUtc = (dateObj = new Date()) => nextLocalBoundaryUtc(resolvedTimeZone, dateObj, 0);
  const nextQuietEndUtc = (dateObj = new Date()) => nextLocalBoundaryUtc(resolvedTimeZone, dateObj, endMin);

  /** Câu báo lỗi chung sạch 100%, không chứa URL/tên miền riêng và không vỡ thẻ màu. */
  const genericErrorMessage = () =>
    `{orange}⚠️ Hệ thống tra cứu ${cleanBrand} đang bận tạm thời{/orange}. Bạn thử lại sau ít phút nhé.`;

  /** Tầng 0 Causal Precondition Gate + Tầng 1 BM25 rút gọn xuống <= maxToolsPerTurn công cụ. */
  function selectRelevantTools(allTools, userText = '', stickyToolNames = [], opts = {}) {
    return rankToolsCausalBm25(allTools, userText, stickyToolNames, { limit, ...opts });
  }

  return {
    brandName: cleanBrand, mcpEndpoint: String(mcpEndpoint ?? '').trim(), timeZone: resolvedTimeZone,
    quietStartHour, quietEndHour, quietStartMinute: startMin, quietEndMinute: endMin, maxToolsPerTurn: limit,
    isQuietHour, localDateKey, nextLocalMidnightUtc, nextQuietEndUtc, genericErrorMessage, selectRelevantTools,
  };
}
