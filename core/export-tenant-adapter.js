// Đầu nối cấu hình xuất khẩu đa khách thuê quốc tế & định tuyến công cụ nhẹ (0-dependency).
import { normVi } from './text.js';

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
  const cleaned = String(raw ?? '')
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

function scoreTool(tool, queryNorm, queryTokens) {
  if (!queryTokens.length) return 0;
  const nameNorm = normVi(String(tool?.name ?? '').replace(/_/g, ' '));
  const hayNorm = normVi(`${String(tool?.name ?? '').replace(/_/g, ' ')} ${tool?.description || ''}`);
  const nameWords = new Set(nameNorm.split(/[^a-z0-9]+/).filter(Boolean));
  const hayWords = new Set(hayNorm.split(/[^a-z0-9]+/).filter(Boolean));
  let score = 0;
  if (queryNorm.length >= 3 && nameNorm.includes(queryNorm)) score += 10;
  if (queryNorm.length >= 3 && hayNorm.includes(queryNorm)) score += 6;
  for (const tok of queryTokens) {
    if (nameWords.has(tok)) score += 5;
    else if (hayWords.has(tok)) score += 3;
    else if (tok.length >= 3 && hayNorm.includes(tok)) score += 1;
  }
  return score;
}

export function createTenantProfile({
  brandName = process.env.BOT_BRAND_NAME || 'AI Assistant',
  mcpEndpoint = process.env.MCP_SERVER_URL || '',
  timeZone = process.env.TENANT_TIMEZONE || DEFAULT_TIMEZONE,
  quietStartHour = 23,
  quietEndHour = 7,
  maxToolsPerTurn = 6,
} = {}) {
  const resolvedTimeZone = resolveTimeZone(timeZone);
  const cleanBrand = sanitizeBrand(brandName);
  const rawLimit = Number(maxToolsPerTurn);
  const limit = Number.isFinite(rawLimit) ? Math.max(0, Math.trunc(rawLimit)) : 6;
  const hourFormatter = new Intl.DateTimeFormat('en-US', { timeZone: resolvedTimeZone, hour: '2-digit', hourCycle: 'h23' });

  /** Kiểm tra Giờ Yên theo đúng múi giờ IANA của khách thuê (mặc định 23:00–07:00). */
  function isQuietHour(dateObj = new Date()) {
    if (quietStartHour === quietEndHour || dateObj === null) return false;
    const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
    if (Number.isNaN(d.getTime())) return false;
    const hour = Number(hourFormatter.format(d)) % 24;
    return quietStartHour > quietEndHour
      ? hour >= quietStartHour || hour < quietEndHour
      : hour >= quietStartHour && hour < quietEndHour;
  }

  /** Câu báo lỗi chung sạch 100%, không chứa URL/tên miền riêng và không vỡ thẻ màu. */
  const genericErrorMessage = () =>
    `{orange}⚠️ Hệ thống tra cứu ${cleanBrand} đang bận tạm thời{/orange}. Bạn thử lại sau ít phút nhé.`;

  /** Rút gọn danh sách 25+ công cụ MCP xuống tối đa maxToolsPerTurn công cụ sát câu hỏi nhất. */
  function selectRelevantTools(allTools, userText = '', stickyToolNames = []) {
    if (!Array.isArray(allTools) || allTools.length === 0 || limit === 0) return [];
    const queryNorm = normVi(userText);
    const queryTokens = [...new Set(queryNorm.split(/[^a-z0-9]+/).filter((t) => t.length >= 2))];
    const stickyRank = new Map();
    for (const name of Array.isArray(stickyToolNames) ? stickyToolNames : []) {
      if (typeof name === 'string' && !stickyRank.has(name)) stickyRank.set(name, stickyRank.size);
    }
    const scored = allTools.map((tool, idx) => ({
      tool, idx,
      sRank: stickyRank.has(tool?.name) ? stickyRank.get(tool.name) : Infinity,
      score: scoreTool(tool, queryNorm, queryTokens),
    }));
    scored.sort((a, b) => (a.sRank !== b.sRank ? a.sRank - b.sRank : b.score - a.score || a.idx - b.idx));
    return scored.slice(0, limit).map((x) => x.tool);
  }

  return {
    brandName: cleanBrand, mcpEndpoint: String(mcpEndpoint ?? '').trim(), timeZone: resolvedTimeZone,
    quietStartHour, quietEndHour, maxToolsPerTurn: limit, isQuietHour, genericErrorMessage, selectRelevantTools,
  };
}
