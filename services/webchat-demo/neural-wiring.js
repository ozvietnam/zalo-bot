// services/webchat-demo/neural-wiring.js — Nối bộ não Bé Quyên với FTS5, Spec 009 Agent, Cước, oz-khach-api & Triage 4 làn (T1305/Spec 048).
import { createKnowledgeHub } from '../../core/knowledge-hub.js';
import { createCortexKnowledgeHub } from '../../core/oz-cortex-adapter.js';
import { createNeuralContext } from '../../core/neural-context.js';
import { createQuyenAgentLoop } from '../../core/quyen-agent-loop.js';
import { currentTenant } from '../../core/cache-singleflight.js';
import { createFreightNeuralAdapter } from '../../core/freight-neural-adapter.js';
import { createAiLiveBridge } from '../../core/ai-live-bridge.js';
import { createReceptionistBrain, VERIFIED_OZ_EVIDENCE } from '../../core/receptionist-brain.js';
import { QUYEN_PERSONA, buildQuyenSystemHeader, isMetaCommentMarkerOnly, isMessengerOrFanpage } from '../../core/quyen-persona.js';
import { classifyTool } from '../../core/quyen-tool-policy.js';
import { createAttributionStore, docAttributionAnToan, trichNguoiGioiThieu } from '../../core/attribution-store.js';
import { createKhachApiAdapter, createKhachOutboxWebhookHandler, chuanKenhKhachApi } from '../../core/khach-api-adapter.js';
import { chamDiemPhanLan, SPAM_STATIC_REPLY, buildAgentBriefingCard, formatBriefingCardPrompt } from '../../core/triage-router.js';
import { redact } from '../../core/redact.js';
import { cheSdt, DEFAULT_COMPANY_PHONES } from '../../core/sdt.js';

export function createErpLeadClient({ env, opts, erpLeads, triageByConv = null, now, log }) {
  const hookUrl = (opts.erpWebhookUrl ?? env.ERP_LEAD_WEBHOOK_URL ?? '').trim();
  const hookToken = (opts.erpWebhookToken ?? env.ERP_LEAD_WEBHOOK_TOKEN ?? '').trim();
  const fetchFn = opts.erpFetch ?? fetch;
  return {
    async createDraftOrder(payload) {
      const lane = payload?.triageLane || triageByConv?.get?.(payload?.query?.threadId) || null;
      if (lane === 'SPAM_DO_GIA' || lane === 'TU_PHUC_VU_NUOI_DUONG') {
        return { ok: true, mode: 'suppressed-by-triage', triageLane: lane, externalId: payload.externalId };
      }
      const sanitized = {
        ...payload, ...(lane ? { triageLane: lane } : {}),
        phone: payload.phone ? cheSdt(String(payload.phone)) : null, hasPhone: Boolean(payload.phone), receivedAt: now().toISOString(),
      };
      erpLeads.unshift(sanitized);
      if (erpLeads.length > 30) erpLeads.length = 30;
      if (hookUrl && hookToken && typeof fetchFn === 'function') {
        try {
          const r = await fetchFn(hookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hookToken}` },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(5000),
          });
          return { ok: r.ok, mode: 'demo+erp-webhook', status: r.status, externalId: payload.externalId };
        } catch (e) { log?.warn?.('[erp-lead] webhook:', redact(e?.message)); }
      }
      return { ok: true, mode: 'demo-captured', externalId: payload.externalId };
    },
  };
}

export function createWebchatNeuralWiring({ store, identityStitch, handoff, mcp, geminiKey, env, opts, config, now, log, brainDecisions, erpLeads, demoPanel }) {
  const companyPhones = config?.companyPhones?.size ? config.companyPhones : DEFAULT_COMPANY_PHONES;
  const knowledgeHub = createCortexKnowledgeHub({ baseHub: createKnowledgeHub({ log }), log });
  const neuralContext = createNeuralContext({ store, identityStitch, sessionTtlMs: config.sessionTtlMs, companyPhones, hotline: config?.hotline, now });
  const agentLoop = createQuyenAgentLoop({
    apiKey: geminiKey,
    models: ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-lite-latest'],
    maxRounds: 6,
    fetchImpl: opts.agentFetch ?? opts.brainFetch ?? fetch,
    companyPhones, duPhong: opts.duPhong ?? null, uuTien: opts.uuTien ?? 'gemini', speculativeFreeTools: true,
    log,
  });
  const freightAdapter = createFreightNeuralAdapter({ apiUrl: env.OZ_RATES_URL || env.OZ_FREIGHT_API_URL || '', apiToken: env.OZ_RATES_TOKEN || '', fetchImpl: opts.freightFetch ?? fetch, log });
  const receptionBrain = createReceptionistBrain({
    apiKey: geminiKey,
    fetchImpl: opts.brainFetch,
    knowledgeHub,
    agentEnabled: opts.agentEnabled !== undefined ? Boolean(opts.agentEnabled) : Boolean(geminiKey || opts.duPhong),
    companyPhones, duPhong: opts.duPhong ?? null, uuTien: opts.uuTien ?? 'gemini', speculativeFreeTools: true,
    hotline: config?.hotline,
    log,
  });
  const triageByConv = new Map();
  const khachRoomState = new Map();
  const triageStats = { VIP_CHOT_NONG: 0, TIEM_NANG_HOI_GAN: 0, TU_PHUC_VU_NUOI_DUONG: 0, SPAM_DO_GIA: 0 };
  const khachApi = opts.khachApi ?? createKhachApiAdapter({
    env, baseUrl: opts.khachApiUrl, internalKey: opts.khachApiKey, tenantId: opts.khachTenantId ?? env.OZ_KHACH_TENANT_ID,
    fetchImpl: opts.khachFetch ?? fetch, now: () => now().getTime(), log,
  });
  const ownsAttrStore = !opts.attributionStore;
  const attributionStore = opts.attributionStore ?? createAttributionStore({ dbPath: opts.attributionDbPath ?? ':memory:', now });
  const khachOutboxWebhook = createKhachOutboxWebhookHandler({
    outboxSecret: opts.khachOutboxSecret ?? env.OZ_KHACH_OUTBOX_SECRET ?? '', store, identityStitch, attributionStore, khachApi, now, log,
  });
  const erpLeadClient = createErpLeadClient({ env, opts, erpLeads, triageByConv, now, log });
  const engineRef = { current: null }, cskhRef = { current: null };
  const setCapMap = (m, k, v) => { if (m.size > 500) m.clear(); m.set(k, v); };

  function syncAttribution({ convId, visitorId = null, channel = 'web-chat', attribution = null, referralNote = null } = {}) {
    if (!convId) return null;
    const row = attributionStore.recordTouch({ convId, visitorId: visitorId || convId, channel, attribution, referralNote });
    if (khachApi.bat && (attribution || referralNote)) {
      void khachApi.ghiSuKienTruyNguyen({
        kenh: chuanKenhKhachApi(channel), dinhDanhKenh: convId, cuocId: khachRoomState.get(convId)?.cuocId,
        attribution: { ...(attribution || {}), ...(referralNote ? { referralNote } : {}) }, thuTuCham: 'INTERACTION_TOUCH',
      }).catch(() => {});
    }
    return row;
  }

  async function beforeEngine(chatId, merged, acc = null) {
    if (merged.isEcho || handoff.stateOf(chatId) !== 'bot' || merged.isCommentMarker || (!merged.photoUrl && !merged.voiceUrl && isMetaCommentMarkerOnly(merged.text))) return;
    const rawText = merged.text || merged.caption || '';
    const channel = merged.channel || (chatId.startsWith('fb:') ? 'messenger' : chatId.startsWith('oa:') ? 'zalo-oa' : 'web-chat');
    const attr = docAttributionAnToan(merged.attribution || (merged.pageUrl ? { landingUrl: merged.pageUrl } : null));
    const refNote = trichNguoiGioiThieu(rawText, companyPhones);
    const attrRow = (attr || refNote) ? syncAttribution({ convId: chatId, visitorId: merged.userId, channel, attribution: attr, referralNote: refNote }) : attributionStore.getByConv(chatId);
    let room = khachRoomState.get(chatId) || null;
    if (khachApi.bat) {
      const kenh = chuanKenhKhachApi(channel);
      const [khachNguCanh, khachSnapshot] = await Promise.all([
        khachApi.layNguCanh({ kenh, dinhDanhKenh: chatId }).catch(() => null),
        khachApi.laySnapshot({ kenh, dinhDanhKenh: chatId }).catch(() => null),
      ]);
      if (khachNguCanh?.trangThaiPhong === 'HUMAN' || khachSnapshot?.trangThaiPhong === 'HUMAN') {
        await handoff?.toHuman?.(chatId, 'khach-api', 'remote-human', { chatId });
        return;
      }
      room = { cuocId: khachNguCanh?.cuocId ?? room?.cuocId ?? null, phienBan: khachNguCanh?.phienBan ?? room?.phienBan ?? null, nguCanh: khachNguCanh, snapshot: khachSnapshot };
      setCapMap(khachRoomState, chatId, room);
    }
    const sess = store.sessions.get(chatId, config.sessionTtlMs, now().toISOString());
    const snap = neuralContext.capture(chatId, { session: sess });
    const triage = chamDiemPhanLan({ text: rawText, hasPhoto: Boolean(merged.photoUrl), channel, attribution: attr || attrRow?.lastTouch || null, neuralSnapshot: snap, khachSnapshot: room?.snapshot || null, hasPhone: snap.hasPhone });
    triageStats[triage.lane] = (triageStats[triage.lane] || 0) + 1;
    setCapMap(triageByConv, chatId, triage.lane);
    if (triage.lane === 'SPAM_DO_GIA') {
      if (brainDecisions.size > 500) brainDecisions.clear();
      brainDecisions.set(merged.updateKey, { intent: 'chat_le_tan', reply: SPAM_STATIC_REPLY, evidence: [], companyPhones, triage, isSpamStatic: true });
      return;
    }
    const briefingCard = buildAgentBriefingCard({ convId: chatId, triage, neuralSnapshot: snap, attributionRow: attrRow, khachNguCanh: room?.nguCanh || null, khachSnapshot: room?.snapshot || null, trangThaiPhong: 'MO', allowPhones: companyPhones });
    const contextText = [neuralContext.formatPromptContext(snap), formatBriefingCardPrompt(briefingCard, companyPhones), room?.nguCanh?.nguCanhLoiNhac ? String(room.nguCanh.nguCanhLoiNhac).slice(0, 700) : ''].filter(Boolean).join('\n').slice(0, 2400);
    const enrichedText = neuralContext.enrichQuery(rawText, snap);
    const hasOpenQuestion = Boolean(sess?.choBoSung || sess?.hoiLai || sess?.choXacNhanAnh || sess?.hoSo?.choTraLoi || (sess?.hoSo?.moTa && sess?.banDayDuPhanLoai) || sess?.choKhachTraLoi || sess?.choKetQuaGoi1 != null || snap?.openHsQuestion);
    const dec = await receptionBrain.decide({ text: enrichedText, hasPhoto: Boolean(merged.photoUrl), recentMessages: snap.recentMessages, hsSession: { hasOpenQuestion, lastHs: sess?.last?.maHs || null, xungHoKhach: sess?.xungHoKhach || null, recentWitIds: sess?.recentWitIds || [] }, summary: snap.episodicSummary || '', neuralSnapshot: snap, contextText, channel: merged?.chatType === 'GROUP' ? 'kenhNhom' : (isMessengerOrFanpage(channel, chatId) ? (isMessengerOrFanpage(channel) ? channel : 'messenger') : 'kenh11'), accountConfig: acc, companyPhones });
    if (store?.sessions?.set && ((dec?.xungHoKhach && dec.xungHoKhach !== sess?.xungHoKhach) || dec?.recentWitIds?.at?.(-1) !== sess?.recentWitIds?.at?.(-1))) store.sessions.set(chatId, { ...sess, ...(dec.xungHoKhach ? { xungHoKhach: dec.xungHoKhach } : {}), ...(dec.recentWitIds ? { recentWitIds: dec.recentWitIds } : {}) }, now().toISOString()); if (brainDecisions.size > 500) brainDecisions.clear();
    brainDecisions.set(merged.updateKey, {
      ...dec, companyPhones, enrichedText, contextText, triage, briefingCard, recentMessages: snap.recentMessages,
      evidence: [VERIFIED_OZ_EVIDENCE, knowledgeHub.allVerifiedNumbers(), ...(dec.evidence || []), ...snap.recentMessages.filter((m) => m.speaker === 'bot').map((m) => m.text)],
    });
  }

  async function onTurnDone({ chatId, merged, state } = {}) {
    const st = state || handoff?.stateOf?.(chatId) || (merged?.isEcho ? 'human' : 'bot'); if (!khachApi.bat || !chatId || st === 'blocked') return null;
    const channel = merged?.channel || (chatId.startsWith('fb:') ? 'messenger' : chatId.startsWith('oa:') ? 'zalo-oa' : 'web-chat');
    const room = khachRoomState.get(chatId) || {}, isEcho = Boolean(merged?.isEcho), isHuman = isEcho || st === 'human';
    const lastBot = isHuman ? '' : ([...(store?.messages?.recent?.(chatId, 2) || [])].reverse().find((m) => m.speaker === 'bot')?.text || '');
    const r = await khachApi.capNhatLuot({
      kenh: chuanKenhKhachApi(channel), dinhDanhKenh: chatId, cuocId: room.cuocId ?? undefined, phienBan: room.phienBan ?? undefined,
      nguon: isEcho ? 'human' : (isHuman ? 'khach' : 'bot'), trangThaiPhong: isHuman ? 'HUMAN' : 'MO',
      tinNhan: String(redact(lastBot || merged?.text || '[luot]')).slice(0, 1000), idemKey: merged?.updateKey || undefined,
    });
    if (r?.xungDotHuman) await handoff?.toHuman?.(chatId, 'khach-api', 'phien-ban-cu-human', { chatId });
    else if (r?.ok) setCapMap(khachRoomState, chatId, { ...room, cuocId: r.cuocId ?? room.cuocId ?? null, phienBan: r.phienBan ?? room.phienBan ?? null });
    return r;
  }

  const aiLiveKey = opts.aiLiveKey ?? (env.AI_LIVE_BRAIN_KEY || env.ZALO_BOT_NAO_KEY || '');
  const aiLiveBridge = createAiLiveBridge({
    apiKey: aiLiveKey, allowDemoNoAuth: opts.allowDemoAiLive ?? (demoPanel && !aiLiveKey), companyPhones, now, log,
    async onAsk({ kenh, cauHoi, phienKey, lichSuPhien }) {
      const recentMessages = lichSuPhien.map((x) => ({ speaker: x?.speaker === 'bot' || x?.role === 'assistant' ? 'bot' : 'khach', text: String(x?.text ?? x?.content ?? ''), untrusted: true }));
      const untrustedContext = recentMessages.slice(-6).filter((m) => m.text.trim()).map((m) => `${m.speaker === 'bot' ? 'Bot' : 'Khach'}: ${m.text}`).join('\n');
      const ch = kenh === 'live' ? 'kenhNhom' : 'kenh11';
      const dec = await receptionBrain.decide({ text: cauHoi, recentMessages, contextText: untrustedContext, channel: ch, companyPhones });
      if ((dec.intent === 'hs_agent' || dec.intent === 'hs_lookup') && (geminiKey || opts.duPhong)) {
        const res = await agentLoop.run({ text: cauHoi, mcp, recentMessages, knowledgeNotes: dec.knowledgeNotes || [], contextText: untrustedContext, personaPrompt: buildQuyenSystemHeader({ channel: ch, customerHonorific: dec.xungHoKhach }), nowIso: now().toISOString(), companyPhones, honorific: dec.xungHoKhach || null, tenantId: currentTenant()?.tenantId || opts.tenantId || env.OZ_TENANT_ID || 'oz-vn' });
        return { vanBanHienThi: res.replyText, loai: dec.intent, congCu: res.toolCalls.map((c) => c.name), bangChungCongCu: res.evidence, state: 'bot', chuyenNguoi: false };
      }
      if (dec.intent === 'cskh_rule' && cskhRef.current) {
        let memSess = {};
        const r = await cskhRef.current.handle({ text: cauHoi, channel: 'web-chat', chatId: `ailive:${phienKey}`, convId: `ailive:${phienKey}`, turnId: `ai-${Date.now()}` }, { mcp, tools: (await engineRef.current?.tools?.()) ?? new Set(), companyPhones, session: { get: () => memSess, set: (p) => { memSess = { ...memSess, ...p }; } }, now, log });
        return { vanBanHienThi: r?.replies?.[0]?.text || dec.reply || '', loai: 'cskh_rule', congCu: [], bangChungCongCu: r?.evidence || [], state: 'bot', chuyenNguoi: Boolean(r?.handoff) };
      }
      return { vanBanHienThi: dec.reply || 'Dạ em đã ghi nhận câu hỏi ạ, anh/chị nhắn rõ mặt hàng hoặc nhu cầu giúp em nhé!', loai: dec.intent || 'chat_le_tan', congCu: [], bangChungCongCu: dec.evidence || [], state: dec.intent === 'handoff_staff' ? 'human' : 'bot', chuyenNguoi: dec.intent === 'handoff_staff' };
    },
  });

  async function getNeuralStatus() {
    const toolSet = (await engineRef.current?.tools?.().catch(() => null)) ?? null;
    const names = toolSet ? [...toolSet] : [];
    return {
      ok: true, persona: QUYEN_PERSONA.danhTinh.ten, mcpConnected: names.length > 0, mcpToolCount: names.length,
      freeTools: names.filter((n) => classifyTool(n) === 'mien_phi').length, paidTools: names.filter((n) => classifyTool(n) === 'tinh_diem').length,
      knowledgeCards: knowledgeHub.count, knowledgeTopics: knowledgeHub.topics, geminiConfigured: Boolean(geminiKey), aiLiveBridgeReady: true, receptionConsole: '/ban-le-tan',
      channelsReady: ['web-chat', 'zalo-bot', 'zalo-oa', 'messenger', 'zalo_personal', 'fb_personal'],
      freightMode: env.OZ_RATES_URL || env.OZ_FREIGHT_API_URL ? 'oz-freight-api+mcp+table' : 'mcp+table',
      erpWebhookConfigured: Boolean((opts.erpWebhookUrl ?? env.ERP_LEAD_WEBHOOK_URL) && (opts.erpWebhookToken ?? env.ERP_LEAD_WEBHOOK_TOKEN)),
      khachApiEnabled: khachApi.bat, triageStats: { ...triageStats },
    };
  }

  const honorificOf = (cid) => (cid ? store?.sessions?.get?.(cid, config.sessionTtlMs, now().toISOString())?.xungHoKhach || null : null);
  return {
    knowledgeHub, neuralContext, agentLoop, freightAdapter, receptionBrain, erpLeadClient, khachApi, attributionStore, khachOutboxWebhook,
    syncAttribution, onTurnDone, beforeEngine, aiLiveBridge, getNeuralStatus, honorificOf, setEngine(e) { engineRef.current = e; },
    setCskhPack(p) { cskhRef.current = p; }, close() { knowledgeHub.close(); if (ownsAttrStore) attributionStore.close(); },
  };
}
