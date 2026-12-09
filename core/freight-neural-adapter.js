// core/freight-neural-adapter.js — Đầu nối tra cước qua MCP / oz-freight-api kèm fallback về lookupFreightRate (T1303 + Spec 071).
import { redact } from './redact.js';
import { normVi } from './text.js';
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

const MODE_V2 = new Map([['road', 'land'], ['land', 'land'], ['sea', 'sea'], ['rail', 'rail'], ['air', 'air'], ['consol', 'consol'], ['all', 'all']]);
const VALID_KINDS = new Set(['kg', 'cbm', 'min', 'general']);
const FORMAL_FREIGHT_RE = /\b(?:chinh\s+ngach|to\s+khai|gom\s+cont)\b/;

function parseRoutePair(safeParams) {
  const parts = String(safeParams.route || '').split(/\s*(?:->|→|—|-)\s*/).filter(Boolean);
  return {
    from: safeParams.origin || parts[0] || 'Guangzhou',
    to: safeParams.dest || parts[1] || 'Hanoi',
  };
}

function normalizeRemote(raw, source, params, local) {
  if (!raw || typeof raw !== 'object' || raw.ok === false || raw.isError) return null;
  const d = raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data) ? { ...raw, ...raw.data } : raw;
  const kg = firstPosNum(params?.weightKg), cbm = firstPosNum(params?.volumeCbm);
  const qty = kg ?? cbm, isCbmOnly = cbm != null && kg == null;
  let unitPrice = firstPosNum(d.unitPrice, d.unitPriceVnd, d.donGia, d.donGiaVnd, d.rate);
  let totalVnd = firstPosNum(d.totalVnd, d.total, d.tongCuoc, d.tongTien, d.thanhTien, d.totalPrice);
  let opt = null;

  if (unitPrice == null && totalVnd == null && (Array.isArray(d.options) || d.de_xuat_nhanh)) {
    const fast = d.de_xuat_nhanh?.re_nhat || d.de_xuat_nhanh?.can_bang || null;
    opt = (fast?.carrier && Array.isArray(d.options) ? d.options.find((o) => o?.carrier === fast.carrier) : null) || d.options?.[0] || fast;
    unitPrice = firstPosNum(isCbmOnly ? opt?.don_gia_cbm_vnd : opt?.don_gia_kg_vnd, opt?.don_gia_kg_vnd, opt?.don_gia_cbm_vnd);
    totalVnd = firstPosNum(opt?.total_price_vnd, fast?.total_price_vnd);
  }
  if (totalVnd == null && unitPrice != null && qty != null) totalVnd = Math.round(unitPrice * qty);
  if (unitPrice == null && totalVnd != null) unitPrice = qty != null ? Math.round(totalVnd / qty) : (local.unitPrice ?? null);
  if (unitPrice == null && totalVnd == null) return null;

  const fallbackKind = isCbmOnly ? 'cbm' : (local.kind === 'min' && unitPrice === totalVnd ? 'min' : 'kg');
  const kind = VALID_KINDS.has(d.kind) ? d.kind : fallbackKind;
  const tierLabel = d.tierLabel ?? d.bacCuoc ?? d.tier ?? (opt?.carrier ? `${opt.carrier}${opt.total_days ? ` (~${opt.total_days} ngày)` : ''}` : local.tierLabel ?? null);

  return {
    ok: true, source, kind, unitPrice, totalVnd, tierLabel,
    evidence: buildEvidence(unitPrice, totalVnd, raw, local.evidence),
  };
}

/** Tạo đầu nối cước rút-cắm: ưu tiên MCP -> HTTP oz-freight-api v1/v2 -> bảng cước tĩnh local. */
export function createFreightNeuralAdapter({
  apiUrl = '',
  apiToken = '',
  mcpToolNames = ['tinh_cuoc_nhanh', 'oz_rates_tinh_nhanh', 'bao_cuoc_van_chuyen', 'tinh_cuoc_duong_bo'],
  formalMinKg = 100,
  fetchImpl = fetch,
  timeoutMs = 5000,
  log = console,
} = {}) {
  const baseUrl = typeof apiUrl === 'string' ? apiUrl.trim().replace(/\/+$/, '') : '';
  const token = typeof apiToken === 'string' ? apiToken.trim() : '';

  async function quote(params = {}, ctx = {}) {
    const safeParams = params && typeof params === 'object' ? params : {};
    const local = lookupFreightRate(safeParams);
    const kg = firstPosNum(safeParams.weightKg), cbm = firstPosNum(safeParams.volumeCbm);
    const localResult = () => ({
      ok: true,
      source: 'local-table',
      kind: local.kind,
      unitPrice: local.unitPrice,
      totalVnd: local.totalVnd,
      tierLabel: local.tierLabel,
      evidence: buildEvidence(local.unitPrice, local.totalVnd, local, local.evidence),
    });
    if (kg == null && cbm == null) return localResult();
    const isFormal = Boolean(safeParams.isFormal) || FORMAL_FREIGHT_RE.test(normVi(`${safeParams.rawText || ''} ${safeParams.itemName || ''} ${safeParams.note || ''}`));
    const allowLiveHttp = isFormal || cbm != null || (kg != null && kg >= formalMinKg);

    const { from, to } = parseRoutePair(safeParams);
    const mode = MODE_V2.get(String(safeParams.mode || '').toLowerCase()) || 'land';
    const payload = {
      route: safeParams.route, origin: safeParams.origin, dest: safeParams.dest, from, to, mode,
      weightKg: safeParams.weightKg ?? null, volumeCbm: safeParams.volumeCbm ?? null,
      weight_kg: kg ?? Math.round(cbm * 333 * 10) / 10,
      volume_cbm: cbm ?? Number((kg / 333).toFixed(3)),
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

    if (allowLiveHttp && baseUrl && typeof fetchImpl === 'function') {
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

    return localResult();
  }

  return { quote };
}
