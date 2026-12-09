// core/oz-state-graph.js — Đồ thị hội thoại 7 nút OZ StateGraph (0-dependency, Spec 064 / Issue #376 Chặng 3).
import { redact, findLeak } from './redact.js';
import { cheSdt, DEFAULT_COMPANY_PHONES } from './sdt.js';
import { normVi } from './text.js';
import { boSungTrichDanXnk } from './brain-xnk-guard.js';
import { resolveConversationHonorific, applyHonorific } from './quyen-soul.js';
import { detectAffectState, computeWitLevel } from './quyen-wit.js';
import { stripAngleAndCtrl, stripUnverifiedAiBlocks, collectEvidenceFromTraces, verifyGroundedReply, buildSafeFallbackFromTraces } from './quyen-tool-policy.js';

export const MAX_CLARIFY_TURNS = 2;
const BAD_KEY_RE = /^(?:__proto__|constructor|prototype)$/;
const NEW_QUERY_RE = /\b(?:hang\s+moi|mon\s+khac|doi\s+mon|tim\s+hang\s+khac|hoi\s+mon\s+khac)\b/;
const FOLLOWUP_TAX_RE = /\b(?:form\s*e|c\/o|acfta|mfn|vat|gtgt|uu\s+dai|giam\s+con|thue)\b/;

const maskStr = (v, allowPhones) => stripAngleAndCtrl(cheSdt(redact(String(v ?? '')), { allowPhones })).trim();

function safeAssignFacts(dst, src, allowPhones) {
  const out = { ...dst };
  if (!src || typeof src !== 'object' || Array.isArray(src)) return out;
  for (const [k, v] of Object.entries(src)) {
    const ck = maskStr(k, allowPhones).slice(0, 64);
    const cv = maskStr(v, allowPhones).slice(0, 240);
    if (ck && cv && !BAD_KEY_RE.test(ck) && !findLeak(cv)) out[ck] = cv;
  }
  return out;
}

function extractInlineFacts(text, pendingFactKey, allowPhones) {
  const out = {};
  const clean = maskStr(text, allowPhones).slice(0, 400);
  if (pendingFactKey && clean && !BAD_KEY_RE.test(pendingFactKey)) out[pendingFactKey] = clean;
  const nv = normVi(clean);
  const volt = /\b(\d+(?:[.,]\d+)?\s*(?:v|kw|w|bar|mpa|kg|cbm|m3))\b/i.exec(clean);
  if (volt) out.thong_so_so = volt[1];
  const mat = /\b(dong|thep|inox|gang|nhua|nhom|go|silicon|cao su)\b/.exec(nv);
  if (mat) out.chat_lieu = mat[1];
  const kgM = /(\d+(?:[.,]\d+)?)\s*kg\b/i.exec(nv);
  if (kgM) out.weightKg = Number(kgM[1].replace(',', '.'));
  const m3M = /(\d+(?:[.,]\d+)?)\s*(?:m3|cbm)\b/i.exec(nv);
  if (m3M) out.volumeCbm = Number(m3M[1].replace(',', '.'));
  return out;
}

/** Tạo động cơ đồ thị trạng thái 7 nút N1..N7 (0 thư viện ngoài, giữ Checkpoint & Interrupt/Resume). */
export function createOzStateGraph({
  store = null,
  mcp = null,
  classify = null,
  freightAdapter = null,
  onHandoffLead = null,
  companyPhones = DEFAULT_COMPANY_PHONES,
  sessionTtlMs = 7_200_000,
  now = () => new Date(),
} = {}) {
  const memFallback = new Map();
  const keyOf = (tid) => `graph:${String(tid || 'anon').slice(0, 120)}`;
  const loadCp = (tid) => {
    const k = keyOf(tid), iso = now().toISOString();
    const s = typeof store?.sessions?.get === 'function' ? store.sessions.get(k, sessionTtlMs, iso) : memFallback.get(k);
    return {
      facts: s?.facts && typeof s.facts === 'object' ? { ...s.facts } : {},
      pendingInterrupt: s?.pendingInterrupt || null,
      clarifyTurns: Number(s?.clarifyTurns) || 0,
      resolvedHs8: s?.resolvedHs8 || null,
      itemName: s?.itemName || null,
      origin: s?.origin || 'CN',
      xungHoKhach: s?.xungHoKhach || null,
      evidence: Array.isArray(s?.evidence) ? s.evidence : [],
    };
  };
  const saveCp = (tid, cp) => {
    const k = keyOf(tid), iso = now().toISOString();
    if (typeof store?.sessions?.set === 'function') store.sessions.set(k, cp, iso);
    else { if (memFallback.size > 500) memFallback.clear(); memFallback.set(k, cp); }
  };

  async function defaultClassify({ text }) {
    if (!mcp?.callTool) return { itemName: text.slice(0, 60), resolvedHs8: null, nextAction: null, evidence: [] };
    const r = stripUnverifiedAiBlocks(await mcp.callTool('tim_ma_hs', { tuKhoa: text.slice(0, 120) }).catch(() => null)) || {};
    const top = Array.isArray(r.results) ? r.results[0] : r;
    const hs = String(top?.hsCode || top?.maHs || '').trim() || null;
    return { itemName: top?.nameVi || top?.tenHang || text.slice(0, 60), resolvedHs8: hs && hs.replace(/\D/g, '').length >= 8 ? hs : null, nextAction: r.nextAction || null, evidence: [r] };
  }

  async function fanOutToolsN5({ hs8, origin, itemName, facts, isFollowUpTax, rawText = '' }) {
    const reqs = [];
    if (mcp?.callTool) {
      reqs.push(mcp.callTool('tra_thue', { maHs: hs8, xuatXu: origin }).then((r) => ({ name: 'tra_thue', args: { maHs: hs8, xuatXu: origin }, tier: 'mien_phi', ok: r?.ok !== false, result: stripUnverifiedAiBlocks(r) })).catch(() => null));
      if (!isFollowUpTax) {
        reqs.push(mcp.callTool('tra_thu_tuc_nhap_khau', { maHs: hs8 }).then((r) => ({ name: 'tra_thu_tuc_nhap_khau', args: { maHs: hs8 }, tier: 'mien_phi', ok: r?.ok !== false, result: stripUnverifiedAiBlocks(r) })).catch(() => null));
        reqs.push(mcp.callTool('nhan_dien_thuong_hieu', { titleVi: itemName || hs8 }).then((r) => ({ name: 'nhan_dien_thuong_hieu', args: { titleVi: itemName || hs8 }, tier: 'mien_phi', ok: r?.ok !== false, result: stripUnverifiedAiBlocks(r) })).catch(() => null));
      }
    }
    if (!isFollowUpTax && freightAdapter?.quote && (facts.weightKg || facts.volumeCbm)) {
      reqs.push(freightAdapter.quote({ weightKg: facts.weightKg, volumeCbm: facts.volumeCbm, itemName, rawText }, {}).then((r) => ({ name: 'bao_cuoc_van_chuyen', args: {}, tier: 'mien_phi', ok: true, result: stripUnverifiedAiBlocks(r) })).catch(() => null));
    }
    const done = (await Promise.all(reqs)).filter(Boolean);
    return { traces: done, toolCalls: done.map((x) => ({ name: x.name, args: x.args, tier: x.tier })) };
  }

  function formatCompletedN6({ text, hs8, itemName, isFollowUpTax, traces, extraEv, honorific }) {
    const evidence = collectEvidenceFromTraces(traces, extraEv);
    const taxRow = traces.find((t) => t.name === 'tra_thue')?.result || {};
    const polRow = traces.find((t) => t.name === 'tra_thu_tuc_nhap_khau')?.result || {};
    const shttRow = traces.find((t) => t.name === 'nhan_dien_thuong_hieu')?.result || {};
    const frRow = traces.find((t) => t.name === 'bao_cuoc_van_chuyen')?.result || null;
    const taxD = taxRow.data || taxRow, polD = polRow.data || polRow;
    const mfn = taxD.taxNkPreferential ?? taxD.mfn, fta = taxD.taxAcfta ?? taxD.formE, vat = taxD.taxVat ?? taxD.vat;
    const parts = [];
    if (isFollowUpTax && (mfn != null || fta != null || vat != null)) {
      parts.push(`Dạ với mã tham khảo ${hs8}${itemName ? ` (${itemName})` : ''}, thuế NK ưu đãi MFN ${mfn != null ? `${mfn}%` : 'theo biểu'}${fta != null ? `, khi có C/O Form E (ACFTA) còn ${fta}%` : ''}${vat != null ? `, VAT ${vat}%` : ''} ạ.`);
    } else {
      parts.push(`Dạ mã HS gợi ý tham khảo cho ${itemName || 'mặt hàng'} là ${hs8}:`);
      if (mfn != null || fta != null || vat != null) {
        parts.push(`• Thuế tham khảo: NK ưu đãi ${mfn != null ? `${mfn}%` : 'theo biểu'}${fta != null ? ` · C/O Form E ${fta}%` : ''}${vat != null ? ` · VAT ${vat}%` : ''}.`);
      }
      const gp = Array.isArray(polD.giayPhep) && polD.giayPhep.length ? polD.giayPhep.slice(0, 2).join('; ') : '';
      if (gp) parts.push(`• Thủ tục/KTCL: ${gp}.`);
      if (shttRow?.canhBao) parts.push(`• Lưu ý SHTT: ${shttRow.canhBao}.`);
      if (frRow?.totalVnd) parts.push(`• Cước dự kiến: ${frRow.totalVnd} đ.`);
    }
    parts.push('(Mã HS trên là gợi ý tham khảo, anh/chị đối chiếu thực tế khi khai báo nhé ạ.)');
    const rawReply = parts.join('\n');
    const v = verifyGroundedReply(rawReply, { evidence, traces, allowPhones: companyPhones, userText: text });
    const grounded = v.ok ? boSungTrichDanXnk(v.text, { extraEvidence: evidence }, text, { evidence, traces, allowPhones: companyPhones }) : v.fallbackText;
    const safe = applyHonorific(maskStr(grounded, companyPhones), honorific);
    return { replyText: safe, evidence };
  }

  async function runTurn({ threadId = 'anon', userMessage = '', channel = 'webchat', honorific = null, resumeValue = null } = {}) {
    // N1: Nạp Checkpoint & che PII hai chiều trước mọi bước AI/MCP
    let cp = loadCp(threadId);
    const cleanMsg = maskStr(userMessage, companyPhones).slice(0, 1500);
    const normText = normVi(cleanMsg);
    const lockedXh = resolveConversationHonorific({ rawText: cleanMsg, sessionHonorific: honorific || cp.xungHoKhach });
    const affectState = detectAffectState(cleanMsg);
    const witLevel = computeWitLevel({ text: cleanMsg, affectState });

    // N2: Định tuyến 0-LLM (N2b Interrupt/Resume hoặc N2c Fast-path câu hỏi nối tiếp)
    if (resumeValue && typeof resumeValue === 'object') cp.facts = safeAssignFacts(cp.facts, resumeValue, companyPhones);
    const isFollowUpTax = Boolean(cp.resolvedHs8) && !cp.pendingInterrupt && FOLLOWUP_TAX_RE.test(normText) && !NEW_QUERY_RE.test(normText);
    if (cp.pendingInterrupt?.waitingFacts?.length && !NEW_QUERY_RE.test(normText)) {
      const wf = cp.pendingInterrupt.waitingFacts[0];
      cp.facts = safeAssignFacts(cp.facts, extractInlineFacts(cleanMsg, wf?.factKey, companyPhones), companyPhones);
      cp.pendingInterrupt = null;
    } else if (NEW_QUERY_RE.test(normText)) {
      cp = { facts: {}, pendingInterrupt: null, clarifyTurns: 0, resolvedHs8: null, itemName: null, origin: 'CN', xungHoKhach: lockedXh, evidence: [] };
    } else {
      cp.facts = safeAssignFacts(cp.facts, extractInlineFacts(cleanMsg, null, companyPhones), companyPhones);
    }
    if (lockedXh) cp.xungHoKhach = lockedXh;

    let cls = { itemName: cp.itemName, resolvedHs8: cp.resolvedHs8, nextAction: null, candidateRange: null, evidence: [] };
    if (!isFollowUpTax) {
      // N3: Gọi phân loại + hợp đồng câu hỏi
      const runCls = typeof classify === 'function' ? classify : defaultClassify;
      cls = await runCls({ text: cleanMsg, facts: cp.facts, threadId, channel, honorific: lockedXh }) || {};
      if (cls.itemName) cp.itemName = maskStr(cls.itemName, companyPhones).slice(0, 100);
      if (cls.resolvedHs8) cp.resolvedHs8 = String(cls.resolvedHs8).trim();
    }

    // N4: Chưa chốt mã 8 số -> Hỏi tối đa MAX_CLARIFY_TURNS = 2 vòng hoặc Handoff
    if (!cp.resolvedHs8) {
      const qs = Array.isArray(cls.nextAction?.questions) ? cls.nextAction.questions.filter((q) => q?.factKey && q?.batBuoc !== false && !cp.facts[q.factKey]) : [];
      if (qs.length && cp.clarifyTurns < MAX_CLARIFY_TURNS) {
        const q0 = qs[0];
        cp.clarifyTurns += 1;
        cp.pendingInterrupt = { waitingFacts: [q0] };
        saveCp(threadId, cp);
        const rawSpread = q0.tacDongThue || q0.mfnSpread;
        const spread = rawSpread ? ` (${maskStr(rawSpread, companyPhones)})` : '';
        const qReply = applyHonorific(`${maskStr(q0.question, companyPhones)}${spread}`, lockedXh);
        return { status: 'INTERRUPTED', replyText: qReply, waitingFacts: [q0], resolvedHs8: null, facts: cp.facts, evidence: cp.evidence, toolCalls: [], clarifyTurns: cp.clarifyTurns, affectState, witLevel };
      }
      const rMin = cls.candidateRange?.mfnMin ?? 0, rMax = cls.candidateRange?.mfnMax ?? 10;
      const hints = Array.isArray(cls.candidateRange?.hsHints) && cls.candidateRange.hsHints.length ? ` (nhóm gợi ý ${cls.candidateRange.hsHints.join(', ')})` : '';
      const handoffReply = applyHonorific(`Dạ chưa đủ thông số kỹ thuật để chốt mã HS 8 số chính xác${hints}; mức thuế NK ưu đãi tham khảo trong dải ${rMin}%–${rMax}%. Em chuyển chuyên viên OZ tại /ban-le-tan kiểm tra trực tiếp cho anh/chị ngay nhé.`, lockedXh);
      cp.pendingInterrupt = null;
      saveCp(threadId, cp);
      if (typeof onHandoffLead === 'function') await onHandoffLead({ threadId, itemName: cp.itemName, facts: cp.facts, reason: 'max-clarify-turns', channel });
      return { status: 'HANDOFF', replyText: handoffReply, waitingFacts: [], resolvedHs8: null, facts: cp.facts, evidence: cp.evidence, toolCalls: [], clarifyTurns: cp.clarifyTurns, affectState, witLevel: 0 };
    }

    // N5 -> N6 -> N7: Quạt song song Promise.all, kiểm chứng 0-token & lưu Checkpoint
    const { traces, toolCalls } = await fanOutToolsN5({ hs8: cp.resolvedHs8, origin: cp.origin, itemName: cp.itemName, facts: cp.facts, isFollowUpTax, rawText: cleanMsg });
    const { replyText, evidence } = formatCompletedN6({ text: cleanMsg, hs8: cp.resolvedHs8, itemName: cp.itemName, isFollowUpTax, traces, extraEv: [...(cls.evidence || []), ...cp.evidence], honorific: lockedXh });
    cp.pendingInterrupt = null;
    cp.evidence = evidence.slice(-8);
    saveCp(threadId, cp);
    return { status: 'COMPLETED', replyText, waitingFacts: [], resolvedHs8: cp.resolvedHs8, facts: cp.facts, evidence, toolCalls, clarifyTurns: cp.clarifyTurns, affectState, witLevel };
  }

  return { runTurn, getCheckpoint: loadCp };
}
