// services/webchat-demo/neural-wiring.js — Nối bộ não Bé Quyên với Kho tri thức FTS5, Spec 009 Agent, Cước OZ Rates & ai-live-v1 (T1305).
import { createKnowledgeHub } from '../../core/knowledge-hub.js'; import { createCortexKnowledgeHub } from '../../core/oz-cortex-adapter.js';
import { createNeuralContext } from '../../core/neural-context.js';
import { createQuyenAgentLoop } from '../../core/quyen-agent-loop.js'; import { currentTenant } from '../../core/cache-singleflight.js';
import { createFreightNeuralAdapter } from '../../core/freight-neural-adapter.js';
import { createAiLiveBridge } from '../../core/ai-live-bridge.js';
import { createReceptionistBrain, VERIFIED_OZ_EVIDENCE } from '../../core/receptionist-brain.js';
import { QUYEN_PERSONA, buildQuyenSystemHeader } from '../../core/quyen-persona.js';
import { classifyTool } from '../../core/quyen-tool-policy.js';
import { redact } from '../../core/redact.js';
import { cheSdt, DEFAULT_COMPANY_PHONES } from '../../core/sdt.js';

export function createErpLeadClient({ env, opts, erpLeads, now, log, companyPhones = DEFAULT_COMPANY_PHONES }) {
  const hookUrl = (opts.erpWebhookUrl ?? env.ERP_LEAD_WEBHOOK_URL ?? '').trim();
  const hookToken = (opts.erpWebhookToken ?? env.ERP_LEAD_WEBHOOK_TOKEN ?? '').trim();
  const fetchFn = opts.erpFetch ?? fetch;
  return {
    async createDraftOrder(payload) {
      const sanitized = { ...payload, phone: payload.phone ? cheSdt(String(payload.phone)) : null, hasPhone: Boolean(payload.phone), receivedAt: now().toISOString() };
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
    companyPhones,
    log,
  });
  const freightAdapter = createFreightNeuralAdapter({
    apiUrl: env.OZ_RATES_URL || env.OZ_FREIGHT_API_URL || '',
    apiToken: env.OZ_RATES_TOKEN || '',
    fetchImpl: opts.freightFetch ?? fetch,
    log,
  });
  const receptionBrain = createReceptionistBrain({
    apiKey: geminiKey,
    fetchImpl: opts.brainFetch,
    knowledgeHub,
    agentEnabled: opts.agentEnabled !== undefined ? Boolean(opts.agentEnabled) : Boolean(geminiKey),
    companyPhones,
    hotline: config?.hotline,
    log,
  });
  const erpLeadClient = createErpLeadClient({ env, opts, erpLeads, now, log, companyPhones });
  const engineRef = { current: null };
  const cskhRef = { current: null };

  async function beforeEngine(chatId, merged) {
    if (merged.isEcho || handoff.stateOf(chatId) !== 'bot') return;
    const sess = store.sessions.get(chatId, config.sessionTtlMs, now().toISOString());
    const snap = neuralContext.capture(chatId, { session: sess });
    const contextText = neuralContext.formatPromptContext(snap);
    const rawText = merged.text || merged.caption || '';
    const enrichedText = neuralContext.enrichQuery(rawText, snap);
    const dec = await receptionBrain.decide({
      text: enrichedText,
      hasPhoto: Boolean(merged.photoUrl),
      recentMessages: snap.recentMessages,
      hsSession: {
        hasOpenQuestion: Boolean(
          sess?.choBoSung || sess?.hoiLai || sess?.choXacNhanAnh || sess?.hoSo?.choTraLoi
          || (sess?.hoSo?.moTa && sess?.banDayDuPhanLoai)
          || sess?.choKhachTraLoi || sess?.choKetQuaGoi1 != null || Boolean(snap?.openHsQuestion),
        ),
        lastHs: sess?.last?.maHs || null,
      },
      summary: snap.episodicSummary || '',
      neuralSnapshot: snap,
      contextText,
      channel: 'kenh11',
      companyPhones,
    });
    if (brainDecisions.size > 500) brainDecisions.clear();
    brainDecisions.set(merged.updateKey, {
      ...dec,
      companyPhones,
      enrichedText,
      contextText,
      recentMessages: snap.recentMessages,
      evidence: [VERIFIED_OZ_EVIDENCE, knowledgeHub.allVerifiedNumbers(), ...(dec.evidence || []), ...snap.recentMessages.filter((m) => m.speaker === 'bot').map((m) => m.text)],
    });
  }

  const aiLiveKey = opts.aiLiveKey ?? (env.AI_LIVE_BRAIN_KEY || env.ZALO_BOT_NAO_KEY || '');
  const aiLiveBridge = createAiLiveBridge({
    apiKey: aiLiveKey,
    allowDemoNoAuth: opts.allowDemoAiLive ?? (demoPanel && !aiLiveKey),
    companyPhones,
    now,
    log,
    async onAsk({ kenh, cauHoi, phienKey, lichSuPhien }) {
      const recentMessages = lichSuPhien.map((x) => ({
        speaker: x?.speaker === 'bot' || x?.role === 'assistant' ? 'bot' : 'khach',
        text: String(x?.text ?? x?.content ?? ''),
        untrusted: true,
      }));
      const untrustedContext = recentMessages
        .slice(-6)
        .filter((m) => m.text.trim())
        .map((m) => `${m.speaker === 'bot' ? 'Bot' : 'Khach'}: ${m.text}`)
        .join('\n');
      const ch = kenh === 'live' ? 'kenhNhom' : 'kenh11';
      const dec = await receptionBrain.decide({
        text: cauHoi, recentMessages, contextText: untrustedContext, channel: ch, companyPhones,
      });
      if ((dec.intent === 'hs_agent' || dec.intent === 'hs_lookup') && geminiKey) {
        const res = await agentLoop.run({
          text: cauHoi,
          mcp,
          recentMessages,
          knowledgeNotes: dec.knowledgeNotes || [],
          contextText: untrustedContext,
          personaPrompt: buildQuyenSystemHeader({ channel: ch }),
          nowIso: now().toISOString(),
          companyPhones, tenantId: currentTenant()?.tenantId || opts.tenantId || env.OZ_TENANT_ID || 'oz-vn',
        });
        return {
          vanBanHienThi: res.replyText, loai: dec.intent, congCu: res.toolCalls.map((c) => c.name),
          bangChungCongCu: res.evidence, state: 'bot', chuyenNguoi: false,
        };
      }
      if (dec.intent === 'cskh_rule' && cskhRef.current) {
        let memSess = {};
        const r = await cskhRef.current.handle(
          { text: cauHoi, channel: 'web-chat', chatId: `ailive:${phienKey}`, convId: `ailive:${phienKey}`, turnId: `ai-${Date.now()}` },
          { mcp, tools: (await engineRef.current?.tools?.()) ?? new Set(), companyPhones, session: { get: () => memSess, set: (p) => { memSess = { ...memSess, ...p }; } }, now, log },
        );
        return { vanBanHienThi: r?.replies?.[0]?.text || dec.reply || '', loai: 'cskh_rule', congCu: [], bangChungCongCu: r?.evidence || [], state: 'bot', chuyenNguoi: Boolean(r?.handoff) };
      }
      return {
        vanBanHienThi: dec.reply || 'Dạ em đã ghi nhận câu hỏi ạ, anh/chị nhắn rõ mặt hàng hoặc nhu cầu giúp em nhé!',
        loai: dec.intent || 'chat_le_tan',
        congCu: [],
        bangChungCongCu: dec.evidence || [],
        state: dec.intent === 'handoff_staff' ? 'human' : 'bot',
        chuyenNguoi: dec.intent === 'handoff_staff',
      };
    },
  });

  async function getNeuralStatus() {
    const toolSet = (await engineRef.current?.tools?.().catch(() => null)) ?? null;
    const names = toolSet ? [...toolSet] : [];
    const freeTools = names.filter((n) => classifyTool(n) === 'mien_phi').length;
    const paidTools = names.filter((n) => classifyTool(n) === 'tinh_diem').length;
    return {
      ok: true,
      persona: QUYEN_PERSONA.danhTinh.ten,
      mcpConnected: names.length > 0,
      mcpToolCount: names.length,
      freeTools,
      paidTools,
      knowledgeCards: knowledgeHub.count,
      knowledgeTopics: knowledgeHub.topics,
      geminiConfigured: Boolean(geminiKey),
      aiLiveBridgeReady: true,
      receptionConsole: '/ban-le-tan',
      channelsReady: ['web-chat', 'zalo-bot', 'zalo-oa', 'messenger', 'zalo_personal', 'fb_personal'],
      freightMode: env.OZ_RATES_URL || env.OZ_FREIGHT_API_URL ? 'oz-freight-api+mcp+table' : 'mcp+table',
      erpWebhookConfigured: Boolean((opts.erpWebhookUrl ?? env.ERP_LEAD_WEBHOOK_URL) && (opts.erpWebhookToken ?? env.ERP_LEAD_WEBHOOK_TOKEN)),
    };
  }

  return {
    knowledgeHub,
    neuralContext,
    agentLoop,
    freightAdapter,
    receptionBrain,
    erpLeadClient,
    beforeEngine,
    aiLiveBridge,
    getNeuralStatus,
    setEngine(e) { engineRef.current = e; },
    setCskhPack(p) { cskhRef.current = p; },
    close() { knowledgeHub.close(); },
  };
}
