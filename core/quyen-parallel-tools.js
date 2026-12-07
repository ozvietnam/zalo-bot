// core/quyen-parallel-tools.js — Thực thi song song Promise.all công cụ miễn phí & gọi đón đầu an toàn (Spec 062).
import { applyHonorific } from './quyen-soul.js';
import { tenantKey } from './cache-singleflight.js';

const SPEC_HS_RE = /\b(\d{4}(?:\.\d{2}){1,2}|\d{6,8})\b/;
const SPEC_TAX_RE = /\b(?:thue|mfn|acfta|vat|gtgt)\b/;
const SPEC_POLICY_RE = /\b(?:thu\s+tuc|giay\s+phep|ktcl|ktcn|kiem\s+tra|chinh\s+sach)\b/;

/** Gọi đón đầu tối đa tra_thue + tra_thu_tuc_nhap_khau vào cache/inflight song song vòng LLM đầu khi đã rõ mã HS hợp lệ. */
export function prewarmSpeculativeFreeTools(opts = {}) {
  const { enabled = false, mcp = null, declarations = [], userText = '', normText = '', forbidTraThue = false, isRejectedUserHs = null, effTenant = '', locale = 'vi-VN', dateKey = '', cache = null, inflight = null, invokeMcp = null } = opts;
  if (!enabled || !mcp?.callTool || !cache || !inflight || !invokeMcp || forbidTraThue) return null;
  const m = SPEC_HS_RE.exec(String(userText || ''));
  if (!m) return null;
  const hs = m[1].replace(/\D/g, '');
  if ((hs.length !== 6 && hs.length !== 8) || /^20[1-3]\d(?:0[1-9]|1[0-2])/.test(hs)) return null;
  if (typeof isRejectedUserHs === 'function' && isRejectedUserHs(hs)) return null;
  const allowed = new Set((Array.isArray(declarations) ? declarations : []).map((d) => d?.name).filter(Boolean));
  const targets = [];
  if (SPEC_TAX_RE.test(normText) && allowed.has('tra_thue')) targets.push('tra_thue');
  if (SPEC_POLICY_RE.test(normText) && allowed.has('tra_thu_tuc_nhap_khau')) targets.push('tra_thu_tuc_nhap_khau');
  if (!targets.length) return null;
  const tasks = targets.map((name) => {
    const args = { maHs: hs }, key = tenantKey({ tenantId: effTenant, locale, dateKey, toolName: name, args });
    if (cache.has(key) || inflight.has(key)) return null;
    const p = invokeMcp(mcp, name, args).then((r) => { cache.set(key, r); return r; }).catch(() => ({ ok: false, cleaned: { ok: false, error: 'prewarm-error' } })).finally(() => { inflight.delete(key); });
    inflight.set(key, p);
    return p;
  }).filter(Boolean);
  return tasks.length ? Promise.all(tasks) : null;
}

/** Chặn trước công cụ cam/tinh_diem/mã cấm, rồi chạy Promise.all mọi công cụ mien_phi còn lại giữ đúng thứ tự gốc. */
export async function runParallelToolBatch(opts = {}) {
  const {
    fnCalls = [], replyRaw = '', nowStr = '', effTenant = '', locale = 'vi-VN', cache, inflight, mcp,
    honorific = null, extraEvidence = [], traces = [], toolCalls = [], forbidTraThue = false, isRejectedUserHs = null,
    classifyTool, collectArgHs, invokeMcp, sanitizeToolPayload, wrapResp, paidConfirmText, paidLabels = {},
    collectEvidenceFromTraces, hasViDiacRe, timCount = 0,
  } = opts;
  const dateKey = String(nowStr || '').slice(0, 10);
  const items = fnCalls.map((p) => ({
    name: String(p.functionCall?.name || '').trim(),
    args: p.functionCall?.args && typeof p.functionCall.args === 'object' ? p.functionCall.args : {},
  }));

  for (const it of items) {
    if (classifyTool(it.name) !== 'tinh_diem') continue;
    return {
      timCount,
      paidConfirm: {
        ok: true, status: 'needs_paid_confirm', replyText: applyHonorific(paidConfirmText(it.name), honorific),
        evidence: collectEvidenceFromTraces(traces, extraEvidence), toolCalls, traces,
        pendingPaidCall: { name: it.name, args: it.args, reason: replyRaw || paidLabels[it.name] || it.name, createdAt: nowStr },
        clearPending: false, job: null, fallbackReason: null,
      },
    };
  }

  const jobs = new Map();
  const plan = items.map((it) => {
    const tier = classifyTool(it.name);
    if (tier === 'cam') return { kind: 'cam', ...it, tier };
    if (forbidTraThue && tier === 'mien_phi' && collectArgHs(it.args, it.name).some((d) => isRejectedUserHs(d))) {
      return { kind: 'rejected_hs', ...it, tier };
    }
    const key = tenantKey({ tenantId: effTenant, locale, dateKey, toolName: it.name, args: it.args });
    const hit = cache.get(key) || inflight.get(key);
    if (hit) return { kind: 'free', ...it, tier, key, cached: true, promise: Promise.resolve(hit) };
    const p = invokeMcp(mcp, it.name, it.args).then((res) => { cache.set(key, res); return res; }).finally(() => { inflight.delete(key); });
    inflight.set(key, p);
    jobs.set(key, p);
    return { kind: 'free', ...it, tier, key, cached: false, promise: p };
  });

  if (jobs.size) await Promise.all(jobs.values());

  const responseParts = [];
  let nextTim = timCount;
  for (const step of plan) {
    if (step.kind === 'cam') {
      traces.push({ name: step.name, args: step.args, tier: step.tier, ok: false, blocked: true, result: null });
      responseParts.push({ functionResponse: { name: step.name, response: { ok: false, error: 'Công cụ không được phép gọi.' } } });
      continue;
    }
    if (step.kind === 'rejected_hs') {
      responseParts.push({ functionResponse: { name: step.name, response: { ok: false, error: 'Ghi chú tri thức đã từ chối mã khách nêu; KHÔNG tra hay lặp lại mã này, trả lời trực tiếp theo Ghi chú tri thức.' } } });
      continue;
    }
    const { ok, cleaned } = await step.promise;
    toolCalls.push({ name: step.name, args: step.args, tier: step.tier, cached: step.cached });
    traces.push({ name: step.name, args: step.args, tier: step.tier, ok, result: cleaned, cached: step.cached });
    const resp = wrapResp(sanitizeToolPayload(cleaned));
    if (step.name === 'tim_ma_hs') {
      nextTim++;
      const qStr = String(step.args?.tuKhoa || '').trim();
      if (qStr.includes(' ') && !hasViDiacRe.test(qStr)) resp._canhBaoHeThong = 'Từ khóa tim_ma_hs chưa có dấu tiếng Việt dễ ra sai mã; lần tới dùng tiếng Việt CÓ DẤU hoặc tra_thue/tra_cay_hs.';
      if (nextTim >= 2) resp._luuYHeThong = 'Đã tra tim_ma_hs 2 lần; đừng lặp lại tim_ma_hs, hãy dùng tra_thue/tra_cay_hs/tra_thu_tuc_nhap_khau để xác thực mã phù hợp hoặc trả lời/hỏi lại.';
    }
    responseParts.push({ functionResponse: { name: step.name, response: resp } });
  }
  return { timCount: nextTim, responseParts, paidConfirm: null };
}
