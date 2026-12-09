// packs/cskh/neural-hook.js — Khâu nối Agent đa công cụ & ngữ cảnh 3 tầng cho packs/cskh (Spec 013).
import { cheSdt, DEFAULT_COMPANY_PHONES } from '../../core/sdt.js';
import { redact } from '../../core/redact.js';
import { normVi } from '../../core/text.js';
import { firstValidHs } from '../../core/neural-context.js';
import { stripUnverifiedAiBlocks, verifyGroundedReply } from '../../core/quyen-tool-policy.js';
import { currentTenant } from '../../core/cache-singleflight.js';
import { lookupFreightRate } from './router.js';

const COMPANY_PHONES = DEFAULT_COMPANY_PHONES;
const maskSafe = (s, allowPhones = COMPANY_PHONES) => cheSdt(redact(String(s ?? '')), { allowPhones });
const PRONOUN_OR_QTY_RE = /^(?:nay|do|kia|vua roi|tren|moi|\d+(?:[.,]\d+)?\s*(?:kg|tan|cbm|m3|khoi))(?:\s|$)/;

export function resolveContextItem(routeItemName, activeItem) {
  const candidate = String(routeItemName || '').trim();
  if (!candidate) return activeItem || null;
  if (activeItem && PRONOUN_OR_QTY_RE.test(normVi(candidate))) return activeItem;
  return candidate;
}

export async function runFreightQuote(turn, ctx, params, freightMcpTool, freightAdapter) {
  if (typeof freightAdapter?.quote === 'function') {
    try { return await freightAdapter.quote({ ...params, rawText: params?.rawText ?? (turn?.text || turn?.caption || '') }, ctx); } catch (e) { ctx.log?.error?.(`[cskh] lỗi freightAdapter: ${redact(e?.message || 'err')}`); }
  }
  const local = lookupFreightRate(params);
  const canMcp = ctx?.tools?.has?.(freightMcpTool) && typeof ctx?.mcp?.callTool === 'function';
  if (!canMcp || local.kind === 'general') return local;
  try {
    const r = await ctx.mcp.callTool(freightMcpTool, {
      route: params.route, mode: params.mode, weightKg: params.weightKg, volumeCbm: params.volumeCbm,
      itemType: params.itemName || 'hàng tổng hợp',
    });
    const unitPrice = Number(r?.unitPriceVnd ?? r?.donGia ?? 0);
    const totalVnd = Number(r?.totalVnd ?? r?.tongCuoc ?? 0);
    if (r?.ok !== false && Number.isFinite(totalVnd) && totalVnd > 0) {
      return { ...local, unitPrice: unitPrice > 0 ? unitPrice : local.unitPrice, totalVnd, evidence: [r, unitPrice, totalVnd, ...local.evidence] };
    }
  } catch (e) {
    ctx.log?.error?.(`[cskh] lỗi gọi công cụ ${freightMcpTool}: ${redact(e?.message || 'err')}`);
  }
  return local;
}

export async function runHsAgentTurn(turn, ctx, bd, agentLoop, snap) {
  const allowPhones = bd.companyPhones?.size ? bd.companyPhones : COMPANY_PHONES;
  const res = await agentLoop.run({
    text: bd.enrichedText || turn.text || '',
    tools: Array.isArray(bd.toolsList) ? bd.toolsList : [],
    mcp: ctx.mcp,
    recentMessages: snap?.recentMessages || bd.recentMessages || [],
    knowledgeNotes: bd.knowledgeNotes || [],
    contextText: bd.contextText || '',
    personaPrompt: bd.personaPrompt || '',
    pendingPaidCall: snap?.pendingPaidCall || null,
    nowIso: ctx.now?.().toISOString?.(),
    companyPhones: allowPhones,
    honorific: bd.xungHoKhach || null,
    tenantId: currentTenant()?.tenantId || ctx?.tenantId || 'oz-vn',
  });
  const sess = ctx.session?.get?.() || {};
  const next = {};
  if (res.status === 'needs_paid_confirm' && res.pendingPaidCall) {
    next.pendingPaidCall = res.pendingPaidCall;
    next.choKhachTraLoi = true;
  } else if (res.clearPending || res.status === 'job_started') {
    next.pendingPaidCall = null;
    next.choKhachTraLoi = false;
  }
  const hs = (res.traces || []).map((t) => firstValidHs(t?.args?.maHs || t?.result?.hsCode || t?.result?.maHs || '')).find(Boolean)
    || firstValidHs(res.replyText || '') || snap?.activeHs || null;
  const item = (res.traces || []).map((t) => t?.args?.tuKhoa || t?.args?.tenHang).find(Boolean) || snap?.activeItem || null;
  if (hs || item) next.last = { ...(sess.last || {}), ...(hs ? { maHs: hs } : {}), ...(item ? { tenHang: item } : {}) };
  if (item && !sess.hoSo?.moTa) next.hoSo = { ...(sess.hoSo || {}), moTa: item };
  if (Object.keys(next).length) ctx.session?.set?.(next);
  const interests = (item || hs) ? [{ ...(item ? { mon: maskSafe(item, allowPhones).slice(0, 80) } : {}), ...(hs ? { hs } : {}) }] : [];
  const ev = [...(bd.evidence || []), ...(res.evidence || [])];
  if (res.status === 'job_started' && res.job) return { replies: [{ text: res.replyText }], evidence: ev, handoff: null, labels: ['hs-agent'], jobs: [res.job], interests };
  return { replies: res.replyText ? [{ text: res.replyText }] : [], evidence: ev, handoff: null, labels: ['hs-agent'], interests };
}

export function runHsJobResult(job, res, ctx, opts = {}) {
  const allowPhones = opts?.companyPhones?.size ? opts.companyPhones : COMPANY_PHONES;
  const sess = ctx?.session?.get?.() || {};
  ctx?.session?.set?.({ pendingPaidCall: null, choKhachTraLoi: false });
  if (res == null) {
    return {
      replies: [{ text: `Dạ yêu cầu phân loại lượt ${job.maLuot} đang xử lý quá thời gian chờ nên chưa có kết quả tự động ạ. Anh/chị nhắn em tên hàng hoặc chuyển chuyên viên OZ kiểm tra tiếp nhé.` }],
      evidence: [job.maLuot], handoff: null, labels: ['hs-agent'],
    };
  }
  const clean = stripUnverifiedAiBlocks({ ...res, maLuot: job.maLuot }) || {};
  const row = clean.data && typeof clean.data === 'object' ? clean.data : clean;
  const hs = firstValidHs(row.maHs || row.hsCode || row.maDeXuat || '');
  const ten = String(row.tenHang || row.nameVi || job.context?.args?.tenHang || '').trim();
  const lines = [`Dạ đã có kết quả phân loại tham khảo cho lượt ${job.maLuot}${ten ? ` (${ten})` : ''} ạ:`];
  if (hs) lines.push(`• Mã HS đề xuất: ${hs}`);
  if (row.taxNkPreferential != null) lines.push(`• Thuế NK ưu đãi: ${String(row.taxNkPreferential).replace(/%+$/, '')}%`);
  if (row.taxVat != null) lines.push(`• VAT: ${String(row.taxVat).replace(/%+$/, '')}%`);
  if (row.thongBao || row.lyDo || row.moTa) lines.push(`• Ghi chú: ${String(row.thongBao || row.lyDo || row.moTa).trim().slice(0, 300)}`);
  lines.push('(Mã HS là gợi ý tham khảo, anh/chị đối chiếu thực tế khi khai báo nhé ạ.)');
  const evidence = [clean, job.context?.args].filter(Boolean);
  const v = verifyGroundedReply(lines.join('\n'), {
    evidence,
    traces: [{ name: job.resultTool || 'ket_qua_phan_loai', ok: true, result: clean }],
    allowPhones,
  });
  const replyText = v.ok ? v.text : v.fallbackText;
  if (hs || ten) {
    ctx?.session?.set?.({
      last: { ...(sess.last || {}), ...(hs ? { maHs: hs } : {}), ...(ten ? { tenHang: ten } : {}) },
      ...(ten && !sess.hoSo?.moTa ? { hoSo: { ...(sess.hoSo || {}), moTa: ten } } : {}),
    });
  }
  const interests = (ten || hs) ? [{ ...(ten ? { mon: maskSafe(ten, allowPhones).slice(0, 80) } : {}), ...(hs ? { hs } : {}) }] : [];
  return { replies: [{ text: replyText }], evidence, handoff: null, labels: ['hs-agent'], interests };
}
