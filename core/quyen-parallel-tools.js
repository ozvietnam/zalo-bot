// core/quyen-parallel-tools.js — Thực thi song song Promise.all công cụ miễn phí & gọi đón đầu an toàn (Spec 062 + 069).
import { applyHonorific } from './quyen-soul.js';
import { tenantKey } from './cache-singleflight.js';
import { extractSpeculativeTargets } from './live-lifecycle-kit.js';

/** Gọi đón đầu song song HS + số hiệu văn bản quy phạm vào cache/inflight trong giới hạn timeoutMs (4500ms). */
export function prewarmSpeculativeFreeTools(opts = {}) {
  const { enabled = false, mcp = null, declarations = [], userText = '', forbidTraThue = false, isRejectedUserHs = null, effTenant = '', locale = 'vi-VN', dateKey = '', cache = null, inflight = null, invokeMcp = null, timeoutMs = 4500 } = opts;
  if (!enabled || !mcp?.callTool || !cache || !inflight || !invokeMcp) return null;
  const { targets } = extractSpeculativeTargets(userText, { forbidTraThue, isRejectedUserHs, allowedTools: declarations, timeoutMs });
  if (!targets.length) return null;
  const effMs = Math.max(20, Math.trunc(Number(timeoutMs) || 4500));
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(new Error('prewarm-timeout')), effMs);
  const tasks = targets.map(({ name, args }) => {
    const key = tenantKey({ tenantId: effTenant, locale, dateKey, toolName: name, args });
    if (cache.has(key) || inflight.has(key)) return null;
    let onAbort;
    const raceTo = new Promise((_, rej) => { onAbort = () => rej(new Error('prewarm-timeout')); ctrl.signal.addEventListener('abort', onAbort, { once: true }); });
    const run = Promise.resolve().then(() => invokeMcp(mcp, name, args, { signal: ctrl.signal, timeoutMs: effMs }));
    const p = Promise.race([run, raceTo]).then((r) => { if (r && r.ok !== false && r.cleaned?.ok !== false) cache.set(key, r); return r; }).catch(() => ({ ok: false, cleaned: { ok: false, error: 'prewarm-error' } })).finally(() => { ctrl.signal.removeEventListener('abort', onAbort); inflight.delete(key); });
    inflight.set(key, p);
    return p;
  }).filter(Boolean);
  return tasks.length ? Promise.all(tasks).finally(() => clearTimeout(timer)) : (clearTimeout(timer), null);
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
