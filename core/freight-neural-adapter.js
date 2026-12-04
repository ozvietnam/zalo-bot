// core/freight-neural-adapter.js — Đầu nối tra cước qua MCP / oz-freight-api kèm fallback về lookupFreightRate (T1303).
import { redact } from './redact.js';
import { lookupFreightRate } from '../packs/cskh/router.js';
import { BIEU_CUOC } from '../packs/cskh/data.js';

function firstPosNum(...vals) {
  for (const v of vals) {
    if (v == null || v === '') continue;
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

function findMcpTool(tools, candidates) {
  if (!tools || !Array.isArray(candidates)) return null;
  if (typeof tools.has === 'function') {
    for (const name of candidates) if (tools.has(name)) return name;
    return null;
  }
  if (Array.isArray(tools)) {
    const names = new Set(tools.map((t) => (typeof t === 'string' ? t : t?.name)).filter(Boolean));
    for (const name of candidates) if (names.has(name)) return name;
  }
  return null;
}

function buildEvidence(unitPrice, totalVnd, raw, localEvidence = []) {
  return [unitPrice, totalVnd, raw, BIEU_CUOC, ...(Array.isArray(localEvidence) ? localEvidence : [])]
    .filter((x) => x !== undefined && x !== null);
}

function normalizeRemote(raw, source, params, local) {
  if (!raw || typeof raw !== 'object' || raw.ok === false || raw.isError) return null;
  const d = raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data) ? { ...raw, ...raw.data } : raw;
  let unitPrice = firstPosNum(d.unitPrice, d.unitPriceVnd, d.donGia, d.donGiaVnd, d.rate);
  let totalVnd = firstPosNum(d.totalVnd, d.total, d.tongCuoc, d.tongTien, d.thanhTien, d.totalPrice);
  const qty = firstPosNum(params?.weightKg, params?.volumeCbm);

  if (totalVnd == null && unitPrice != null && qty != null) totalVnd = Math.round(unitPrice * qty);
  if (unitPrice == null && totalVnd != null) unitPrice = qty != null ? Math.round(totalVnd / qty) : (local.unitPrice ?? null);
  if (unitPrice == null && totalVnd == null) return null;

  const fallbackKind = local.kind !== 'general'
    ? local.kind
    : (params?.volumeCbm != null && params?.weightKg == null ? 'cbm' : 'kg');
  const kind = typeof d.kind === 'string' && d.kind ? d.kind : fallbackKind;
  const tierLabel = d.tierLabel ?? d.bacCuoc ?? d.tier ?? local.tierLabel ?? null;

  return {
    ok: true,
    source,
    kind,
    unitPrice,
    totalVnd,
    tierLabel,
    evidence: buildEvidence(unitPrice, totalVnd, raw, local.evidence),
  };
}

/** Tạo đầu nối cước rút-cắm: ưu tiên MCP -> HTTP oz-freight-api -> bảng cước tĩnh local. */
export function createFreightNeuralAdapter({
  apiUrl = '',
  apiToken = '',
  mcpToolNames = ['tinh_cuoc_nhanh', 'oz_rates_tinh_nhanh', 'bao_cuoc_van_chuyen', 'tinh_cuoc_duong_bo'],
  fetchImpl = fetch,
  timeoutMs = 5000,
  log = console,
} = {}) {
  const baseUrl = typeof apiUrl === 'string' ? apiUrl.trim().replace(/\/+$/, '') : '';
  const token = typeof apiToken === 'string' ? apiToken.trim() : '';

  async function quote(params = {}, ctx = {}) {
    const safeParams = params && typeof params === 'object' ? params : {};
    const local = lookupFreightRate(safeParams);
    const payload = {
      route: safeParams.route,
      origin: safeParams.origin,
      dest: safeParams.dest,
      mode: safeParams.mode,
      weightKg: safeParams.weightKg ?? null,
      volumeCbm: safeParams.volumeCbm ?? null,
      itemType: safeParams.itemName || 'hàng tổng hợp',
    };

    const mcpTool = findMcpTool(ctx?.tools, mcpToolNames);
    if (mcpTool && typeof ctx?.mcp?.callTool === 'function') {
      try {
        const raw = await ctx.mcp.callTool(mcpTool, payload);
        const normalized = normalizeRemote(raw, 'mcp', safeParams, local);
        if (normalized) return normalized;
      } catch (e) {
        log?.warn?.(`[freight-adapter] lỗi MCP ${mcpTool}:`, redact(e?.message));
      }
    }

    if (baseUrl && typeof fetchImpl === 'function') {
      try {
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = /^Bearer\s+/i.test(token) ? token : `Bearer ${token}`;
        const res = await fetchImpl(`${baseUrl}/api/mcp/tinh-nhanh`, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          ...(typeof AbortSignal?.timeout === 'function' ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
        });
        if (res?.ok) {
          const raw = await res.json().catch(() => null);
          const normalized = normalizeRemote(raw, 'oz-freight-api', safeParams, local);
          if (normalized) return normalized;
        }
      } catch (e) {
        log?.warn?.('[freight-adapter] lỗi HTTP oz-freight-api:', redact(e?.message));
      }
    }

    return {
      ok: true,
      source: 'local-table',
      kind: local.kind,
      unitPrice: local.unitPrice,
      totalVnd: local.totalVnd,
      tierLabel: local.tierLabel,
      evidence: buildEvidence(local.unitPrice, local.totalVnd, local, local.evidence),
    };
  }

  return { quote };
}
