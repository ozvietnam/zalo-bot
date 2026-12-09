// core/ai-live-v2-helper.js — Hỗ trợ hợp đồng ai-live-v2: nén khẩu ngữ <=45 chữ, màn hình, khử nhiễm ngữ cảnh & nhớ phiên (Spec 063).
import { chuanHoaCauDoc } from './giong-noi.js';
import { redact, findLeak } from './redact.js';
import { cheSdt, DEFAULT_COMPANY_PHONES } from './sdt.js';
import { firstValidHs } from './neural-context.js';
import { stripAngleAndCtrl } from './quyen-tool-policy.js';
import { resolveConversationHonorific, applyHonorific } from './quyen-soul.js';
import { buildReflexFrame, detectAffectState, computeWitLevel } from './quyen-wit.js';
import { buildQuyenSystemHeader } from './quyen-persona.js';
import { currentTenant } from './cache-singleflight.js';
import { createChatGraphAdapter } from './chat-graph-adapter.js';
import { compressKeepingMandatory, createSafeSentenceStreamer, selectLiveToolBudget } from './live-lifecycle-kit.js';

const FORBIDDEN_LIVE_KEY_RE = /^(?:__proto__|constructor|prototype|priceCny|rmb|orderLedger|tk131|tk331|noteNoiBo|rawPhone|cccd|passport)$/i;
const MANDATORY_LEGAL_RE = /đã hết hiệu lực|đang tạm ngưng hiệu lực/i;
const SAFE_LIVE_TEXT = 'Dạ em chưa đủ dữ kiện xác thực từ hệ thống, để em chuyển chuyên viên OZ hỗ trợ trực tiếp mình nhé.';

/** Chuẩn hóa xưng hô về ASCII khớp hợp đồng ozvietnam/ai-live#620 ('anh' | 'chi' | 'anh_chi'). */
export function toAsciiXungHo(xh) {
  const n = String(xh ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim();
  if (n === 'anh') return 'anh';
  if (n === 'chi') return 'chi';
  return 'anh_chi';
}

function cleanScalar(val, companyPhones, maxLen = 220) {
  const s = stripAngleAndCtrl(cheSdt(redact(String(val ?? '')), { allowPhones: companyPhones })).trim().slice(0, maxLen);
  if (!s || findLeak(s) || /(?:priceCny|orderLedger|tk131|tk331|noteNoiBo)/i.test(s)) return '';
  return s;
}

function stripErpKeys(val, depth = 0) {
  if (val == null || typeof val !== 'object' || depth > 8) return val;
  if (Array.isArray(val)) return val.slice(0, 16).map((x) => stripErpKeys(x, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(val)) {
    if (!FORBIDDEN_LIVE_KEY_RE.test(k)) out[k] = stripErpKeys(v, depth + 1);
  }
  return out;
}

/** Khử nhiễm nguCanhKhach & factKeyDaBiet từ ai-live (<=800 token), không nâng thành evidence. */
export function sanitizeLiveBriefing({ nguCanhKhach = null, factKeyDaBiet = null, companyPhones = DEFAULT_COMPANY_PHONES } = {}) {
  const cleanCard = stripErpKeys(nguCanhKhach);
  const rawXungHo = cleanScalar(cleanCard?.who_and_source?.xungHo || cleanCard?.xungHo, companyPhones, 24).toLowerCase();
  const xungHoGoiY = rawXungHo === 'anh' || rawXungHo === 'chị' ? rawXungHo : (rawXungHo === 'chi' ? 'chị' : null);
  const lines = [];
  if (cleanCard && typeof cleanCard === 'object') {
    if (Array.isArray(cleanCard.verified_facts)) {
      for (const f of cleanCard.verified_facts.slice(0, 8)) {
        const txt = cleanScalar(f, companyPhones, 180);
        if (txt) lines.push(`DuKien: ${txt}`);
      }
    }
    for (const [k, v] of Object.entries(cleanCard)) {
      if (k === 'who_and_source' || k === 'verified_facts' || v == null || typeof v === 'object') continue;
      const txt = cleanScalar(v, companyPhones, 160);
      if (txt) lines.push(`${cleanScalar(k, companyPhones, 40)}: ${txt}`);
    }
  }
  const facts = {};
  const srcFacts = stripErpKeys(factKeyDaBiet);
  if (srcFacts && typeof srcFacts === 'object' && !Array.isArray(srcFacts)) {
    for (const [k, v] of Object.entries(srcFacts).slice(0, 12)) {
      const ck = cleanScalar(k, companyPhones, 48);
      const cv = cleanScalar(v, companyPhones, 140);
      if (ck && cv) { facts[ck] = cv; lines.push(`Fact ${ck}: ${cv}`); }
    }
  }
  return { xungHoGoiY, facts, contextText: lines.join('\n').slice(0, 3200) };
}

/** Nén câu trả lời hiển thị thành <=45 chữ khẩu ngữ Live, luôn giữ nguyên cụm hiệu lực pháp luật. */
export function compressLiveSpeech(displayText, { maxWords = 45, companyPhones = DEFAULT_COMPANY_PHONES, honorific = null } = {}) {
  const raw = applyHonorific(String(displayText ?? ''), honorific)
    .replace(/\{(?:\/?(?:b|i|u|orange|red|green))\}/gi, '')
    .replace(/\*{2,3}([^*\n]+)\*{2,3}/g, '$1')
    .replace(/\([^()\n]{18,}\)/g, '')
    .split('\n').map((l) => l.trim().replace(/^[•*-]\s*/, '')).filter((l) => l && !/^(?:Căn cứ|Lưu ý tham khảo|\(Mã HS)/i.test(l))
    .join('. ');
  const clauses = raw.split(/(?<=[.!?])\s+/).map((c) => c.trim()).filter(Boolean);
  const mand = clauses.find((c) => MANDATORY_LEGAL_RE.test(c));
  const picked = mand ? [mand, ...clauses.filter((c) => c !== mand).slice(0, 1)] : clauses.slice(0, 2);
  let spoken = chuanHoaCauDoc(picked.map((x) => x.replace(/\.+$/, '')).filter(Boolean).join('. ') || raw).replace(/\.{2,}/g, '.');
  let words = spoken.split(/\s+/).filter(Boolean);
  if (words.length > maxWords) {
    if (mand && !MANDATORY_LEGAL_RE.test(words.slice(0, maxWords).join(' '))) {
      const sub = mand.split(/[,;]+/).map((p) => p.trim()).filter(Boolean);
      spoken = chuanHoaCauDoc(compressKeepingMandatory(sub.find((p) => MANDATORY_LEGAL_RE.test(p)) || mand, maxWords));
      words = spoken.split(/\s+/).filter(Boolean);
    }
    if (words.length > maxWords) spoken = compressKeepingMandatory(spoken, maxWords).replace(/[,:;.\-]+$/, '');
  }
  const safe = cheSdt(redact(spoken), { allowPhones: companyPhones }).trim();
  return !safe || findLeak(safe) ? chuanHoaCauDoc(SAFE_LIVE_TEXT) : safe;
}

/** Tách thẻ manHinh { noiDung, canCu } sạch số hiệu/bảng số liệu cho màn hình AI Live. */
export function extractLiveScreenCard(displayText, manHinhRaw = null, { companyPhones = DEFAULT_COMPANY_PHONES } = {}) {
  const srcNoiDung = manHinhRaw?.noiDung != null ? manHinhRaw.noiDung : displayText;
  const noiDung = cheSdt(redact(stripAngleAndCtrl(String(srcNoiDung ?? ''))), { allowPhones: companyPhones }).trim();
  const docs = String(displayText ?? '').match(/\b\d{1,4}\/\d{4}\/[A-ZĐƠƯĂÂÊÔ0-9-]+\b/gu) || [];
  const rawCanCu = Array.isArray(manHinhRaw?.canCu) ? manHinhRaw.canCu : docs;
  const canCu = [...new Set(rawCanCu.map((x) => cleanScalar(x, companyPhones, 120)).filter(Boolean))].slice(0, 6);
  return { noiDung: !noiDung || findLeak(noiDung) ? SAFE_LIVE_TEXT : noiDung, canCu };
}

/** Dựng cặp handler onReflex & onAsk cho createAiLiveBridge gắn nhớ phiên & StateGraph tùy chọn. */
export function createNeuralAiLiveHandlers({ store, receptionBrain, agentLoop, mcp, cskhRef, engineRef, longTermMemory = null, config, opts, env, companyPhones, now, geminiKey }) {
  const sessGet = (k) => (typeof store?.sessions?.get === 'function' ? (store.sessions.get(k, config?.sessionTtlMs || 7200_000, now().toISOString()) || {}) : {});
  const sessSet = (k, v) => { if (typeof store?.sessions?.set === 'function') store.sessions.set(k, v, now().toISOString()); };
  const graphEnabled = Boolean(opts?.chatGraphEnabled ?? (env?.OZ_CHAT_GRAPH_ENABLED === '1'));
  const chatGraph = graphEnabled ? createChatGraphAdapter({ store, mcp, companyPhones, sessionTtlMs: config?.sessionTtlMs || 7200_000, now }) : null;

  function resolveSessionState(phienKey, cauHoi, lichSuPhien, ctxSan) {
    const sessKey = `ailive:${phienKey}`;
    const ltm = longTermMemory?.prepareTurn?.({ convId: sessKey, channel: 'ai-live', rawText: cauHoi, sessionTtlMs: config?.sessionTtlMs || 7200_000 }) || null;
    const sess = ltm?.sess && Object.keys(ltm.sess).length ? ltm.sess : sessGet(sessKey);
    const msgs = Array.isArray(lichSuPhien) ? lichSuPhien.map((x) => ({ speaker: x?.speaker === 'bot' || x?.role === 'assistant' ? 'bot' : 'khach', text: String(x?.text ?? x?.content ?? ''), untrusted: true })) : [];
    const xh = resolveConversationHonorific({ rawText: cauHoi, recentMessages: msgs, sessionHonorific: sess.xungHoKhach || ctxSan.xungHoGoiY });
    return { sessKey, sess, msgs, xh, ltmPrompt: ltm?.ltmPrompt || '' };
  }

  function onReflex({ turnId = '', cauHoi = '', phienKey = 'anon', lichSuPhien = [], nguCanhKhach = null, factKeyDaBiet = null } = {}) {
    const ctxSan = sanitizeLiveBriefing({ nguCanhKhach, factKeyDaBiet, companyPhones });
    const { sess, msgs, xh } = resolveSessionState(phienKey, cauHoi, lichSuPhien, ctxSan);
    const frame = buildReflexFrame({ turnId, text: cauHoi, sessionHonorific: xh || sess.xungHoKhach, recentMessages: msgs });
    return { ...frame, xungHo: toAsciiXungHo(frame.xungHo) };
  }

  async function onAsk({ hopDong = 'ai-live-v1', turnId = '', kenh = 'live', cauHoi = '', phienKey = 'anon', lichSuPhien = [], nguCanhKhach = null, factKeyDaBiet = null, streamDeltas = false, emitDelta = null, emitProgress = null } = {}) {
    const ctxSan = sanitizeLiveBriefing({ nguCanhKhach, factKeyDaBiet, companyPhones });
    const { sessKey, sess, msgs, xh, ltmPrompt } = resolveSessionState(phienKey, cauHoi, lichSuPhien, ctxSan);
    const histCtx = msgs.slice(-6).filter((m) => m.text.trim()).map((m) => `${m.speaker === 'bot' ? 'Bot' : 'Khach'}: ${m.text}`).join('\n');
    const contextText = [ctxSan.contextText, ltmPrompt, histCtx].filter(Boolean).join('\n').slice(0, 3200);
    const ch = kenh === 'live' ? 'kenhNhom' : 'kenh11';
    const hsSession = { hasOpenQuestion: Boolean(sess.choBoSung), lastHs: sess.last?.maHs || null, xungHoKhach: xh || null, recentWitIds: sess.recentWitIds || [] };
    const dec = await receptionBrain.decide({ text: cauHoi, recentMessages: msgs, hsSession, contextText, channel: ch, companyPhones });
    const lockedXh = dec.xungHoKhach || xh || null;
    const budget = selectLiveToolBudget(cauHoi, { hopDong, intent: dec.intent, chatGraphEnabled: Boolean(chatGraph), hasImage: false });
    const wantStream = Boolean(streamDeltas || opts?.streamDeltas) && hopDong === 'ai-live-v2';
    const sendProgress = (names) => { if (wantStream && emitProgress) emitProgress({ message: 'Đang tra cứu Cổng OZ', toolNames: names }); };
    let out = { vanBanHienThi: dec.reply || 'Dạ em đã ghi nhận câu hỏi ạ, anh/chị nhắn rõ mặt hàng hoặc nhu cầu giúp em nhé!', loai: dec.intent || 'chat_le_tan', congCu: [], bangChungCongCu: dec.evidence || [], state: dec.intent === 'handoff_staff' ? 'human' : 'bot', chuyenNguoi: dec.intent === 'handoff_staff', chuDe: dec.intent || 'chat' };
    if (chatGraph && (dec.intent === 'hs_agent' || dec.intent === 'hs_lookup') && hopDong === 'ai-live-v2' && budget.useChatGraph) {
      sendProgress(['chat_graph']);
      const gRes = await chatGraph.runTurn({ threadId: phienKey, userMessage: cauHoi, channel: kenh, honorific: lockedXh, resumeValue: ctxSan.facts });
      out = { vanBanHienThi: gRes.replyText, loai: dec.intent, congCu: gRes.toolCalls.map((c) => c.name), bangChungCongCu: gRes.evidence, state: gRes.status === 'HANDOFF' ? 'human' : 'bot', chuyenNguoi: gRes.status === 'HANDOFF', chuDe: 'hs' };
    } else if ((dec.intent === 'hs_agent' || dec.intent === 'hs_lookup') && (geminiKey || opts?.duPhong)) {
      sendProgress(budget.targets?.length ? budget.targets.map((t) => t.name) : budget.stickyToolNames);
      const res = await agentLoop.run({
        text: cauHoi, mcp, recentMessages: msgs, knowledgeNotes: dec.knowledgeNotes || [], contextText,
        personaPrompt: dec.personaPrompt || buildQuyenSystemHeader({ channel: ch, customerHonorific: lockedXh }), nowIso: now().toISOString(), companyPhones,
        honorific: lockedXh, maxToolsPerTurn: budget.maxToolsPerTurn, speculativeFreeTools: opts?.speculativeFreeTools ?? (hopDong === 'ai-live-v2'),
        tenantId: currentTenant()?.tenantId || opts?.tenantId || env?.OZ_TENANT_ID || 'oz-vn',
      });
      out = { vanBanHienThi: res.replyText, loai: dec.intent, congCu: res.toolCalls.map((c) => c.name), bangChungCongCu: res.evidence, state: 'bot', chuyenNguoi: false, chuDe: 'hs' };
    } else if (dec.intent === 'cskh_rule' && cskhRef?.current) {
      sendProgress(['cskh']);
      let memSess = { ...sess };
      const r = await cskhRef.current.handle({ text: cauHoi, channel: 'web-chat', chatId: sessKey, convId: sessKey, turnId: `ai-${Date.now()}` }, { mcp, tools: (await engineRef?.current?.tools?.()) ?? new Set(), companyPhones, session: { get: () => memSess, set: (p) => { memSess = { ...memSess, ...p }; } }, now, log: console });
      out = { vanBanHienThi: r?.replies?.[0]?.text || dec.reply || '', loai: 'cskh_rule', congCu: [], bangChungCongCu: r?.evidence || [], state: 'bot', chuyenNguoi: Boolean(r?.handoff), chuDe: 'cskh' };
    }
    const hs8 = firstValidHs(out.vanBanHienThi || '');
    const factKeyMoi = { ...(hs8 ? { ma_hs: hs8 } : {}) };
    const mergedFacts = { ...(sess.liveFacts || {}), ...ctxSan.facts, ...factKeyMoi };
    if (lockedXh || dec.recentWitIds || Object.keys(mergedFacts).length) {
      sessSet(sessKey, { ...sess, ...(lockedXh ? { xungHoKhach: lockedXh } : {}), ...(dec.recentWitIds ? { recentWitIds: dec.recentWitIds } : {}), liveFacts: mergedFacts });
    }
    longTermMemory?.recordTurnSummary?.({ convId: sessKey, channel: kenh === 'live' ? 'ai_live' : 'ai-live', cauHoi, replyText: out.vanBanHienThi, xungHo: lockedXh, facts: mergedFacts });
    const affectState = dec.affectState || detectAffectState(cauHoi, { chuyenNguoi: out.chuyenNguoi });
    const witLevel = computeWitLevel({ text: cauHoi, knowledgeNotes: dec.knowledgeNotes || [], affectState, chuyenNguoi: out.chuyenNguoi });
    const shown = applyHonorific(out.vanBanHienThi, lockedXh);
    if (wantStream && emitDelta && shown) {
      const st = createSafeSentenceStreamer({ maxLiveWords: kenh === 'live' ? 45 : 120, holdbackChars: 24, companyPhones, turnId });
      for (const f of [...st.push(shown), ...st.flush().frames]) {
        emitDelta({ seq: f.seq, text: f.text, speechText: f.displayOnly ? '' : chuanHoaCauDoc(f.speechText || f.text), displayOnly: Boolean(f.displayOnly) });
      }
    }
    return {
      ...out,
      vanBanHienThi: shown,
      xungHo: lockedXh,
      affectState,
      witLevel,
      factKeyMoi,
      manHinh: extractLiveScreenCard(shown, null, { companyPhones }),
    };
  }
  return { onReflex, onAsk };
}
