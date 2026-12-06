// core/mcp.js — MCP client (Streamable HTTP JSON-RPC 2.0, hỗ trợ 2025-06-18 stateful & 2026-07-28 Stateless Core + Tasks + MRTR Elicitation).
import { normVi } from './text.js';

export const MCP_PROTOCOL_2025 = '2025-06-18';
export const MCP_PROTOCOL_2026 = '2026-07-28';

const FLAT_TYPES = new Set(['string', 'number', 'integer', 'boolean']);
const SENSITIVE_FIELD_RE = /\b(?:password|passcode|passwd|mat khau|secret|bi mat|token|api key|private key|auth key|bearer|cookie|cvv|cvc|card number|credit card|otp|pin code|ma pin|cccd|cmnd|passport|ho chieu|ssn|so tai khoan)\b/;
const hasSensitiveField = (s) => SENSITIVE_FIELD_RE.test(normVi(String(s ?? '').replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2').replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, '$1 $2').replace(/[_-]+/g, ' ')));

/** Rào schema phẳng 1 cấp cho MRTR Elicitation: chỉ nhận kiểu nguyên thủy, cấm lồng nhau/$ref/trường nhạy cảm. */
export function validateElicitationSchema(schema) {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return { ok: false, reason: 'schema-not-object' };
  if (schema.$ref || schema.$defs || schema.definitions || schema.oneOf || schema.anyOf || schema.allOf || schema.not) {
    return { ok: false, reason: 'nested-or-combinator-forbidden' };
  }
  if (String(schema.type || '').toLowerCase() !== 'object') return { ok: false, reason: 'root-must-be-object' };
  const props = schema.properties;
  if (!props || typeof props !== 'object' || Array.isArray(props) || Object.keys(props).length === 0) {
    return { ok: false, reason: 'empty-properties' };
  }
  if (hasSensitiveField(schema.title) || hasSensitiveField(schema.description)) {
    return { ok: false, reason: 'sensitive-schema-metadata-forbidden' };
  }
  for (const [k, def] of Object.entries(props)) {
    if (!def || typeof def !== 'object' || Array.isArray(def)) return { ok: false, reason: `invalid-prop:${k}` };
    if (def.$ref || def.properties || def.items || def.oneOf || def.anyOf || def.allOf) {
      return { ok: false, reason: `nested-prop-forbidden:${k}` };
    }
    const t = String(def.type || '').toLowerCase();
    if (!FLAT_TYPES.has(t)) return { ok: false, reason: `non-primitive-type:${k}:${t}` };
    if (hasSensitiveField(k) || hasSensitiveField(def.title) || hasSensitiveField(def.description)) {
      return { ok: false, reason: `sensitive-field-forbidden:${k}` };
    }
  }
  return { ok: true, reason: null };
}

export function createMcpClient({
  url = 'https://mcp.uythacnhapkhau.com/mcp',
  token = '',
  authHeader = 'Authorization',
  fetchImpl = fetch,
  clientName = 'oz-zalo-bot',
  clientVersion = '2.0.0',
  clientCapabilities = {},
  protocolVersion = MCP_PROTOCOL_2025,
  stateless = protocolVersion === MCP_PROTOCOL_2026,
  fallbackToStateful = true,
  deterministicTools = protocolVersion === MCP_PROTOCOL_2026,
  toolsTtlMs = 10 * 60 * 1000,
  log = console,
} = {}) {
  let activeProtocol = String(protocolVersion || MCP_PROTOCOL_2025);
  let forcedStateful = !stateless && activeProtocol !== MCP_PROTOCOL_2026;
  let sessionId = null;
  let initPromise = null;
  let nextId = 1;
  let toolsCache = null;
  let toolsAt = 0;
  let effectiveTtlMs = toolsTtlMs;
  let cacheScope = null;

  const isStateless = () => !forcedStateful && activeProtocol === MCP_PROTOCOL_2026;

  function headers(method, params) {
    const h = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': activeProtocol,
      ...(method ? { 'mcp-method': String(method) } : {}),
      ...(params?.name ? { 'mcp-name': String(params.name) } : {}),
    };
    if (token) h[authHeader] = authHeader.toLowerCase() === 'authorization' ? `Bearer ${token}` : token;
    if (sessionId) h['Mcp-Session-Id'] = sessionId;
    return h;
  }

  function withClientMeta(method, params) {
    if (!isStateless() || method === 'initialize' || method === 'notifications/initialized') return params;
    const base = params && typeof params === 'object' && !Array.isArray(params) ? params : {};
    return {
      ...base,
      _meta: {
        ...(base._meta || {}),
        'io.modelcontextprotocol/clientinfo': { name: clientName, version: clientVersion },
        'io.modelcontextprotocol/clientcapabilities': clientCapabilities,
      },
    };
  }

  async function post(body, { timeoutMs = 60000 } = {}) {
    const res = await fetchImpl(url, {
      method: 'POST', headers: headers(body?.method, body?.params), body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs),
    });
    const sid = res.headers?.get?.('mcp-session-id');
    if (sid) sessionId = sid;
    if (res.status === 202) return null;
    const text = await res.text();
    if (!res.ok) {
      const err = new Error(res.status === 401 || res.status === 403
        ? `MCP từ chối truy cập (HTTP ${res.status}) — kiểm tra OZ_MCP_TOKEN`
        : `MCP lỗi HTTP ${res.status}`);
      err.status = res.status;
      err.body = text.slice(0, 300);
      throw err;
    }
    const ct = res.headers?.get?.('content-type') || '';
    return ct.includes('text/event-stream') ? parseSse(text, body.id) : JSON.parse(text || 'null');
  }

  async function rpc(method, params, opts) {
    const id = nextId++;
    const payloadParams = withClientMeta(method, params);
    let msg;
    try {
      msg = await post({ jsonrpc: '2.0', id, method, params: payloadParams }, opts);
    } catch (e) {
      if (isStateless() && fallbackToStateful && (e.status === 400 || e.status === 404) && method !== 'initialize') {
        forcedStateful = true;
        activeProtocol = MCP_PROTOCOL_2025;
        initPromise = null;
        await init();
        msg = await post({ jsonrpc: '2.0', id: nextId++, method, params }, opts);
      } else if ((e.status === 404 || e.status === 400) && method !== 'initialize' && sessionId) {
        sessionId = null; initPromise = null;
        await init();
        msg = await post({ jsonrpc: '2.0', id: nextId++, method, params }, opts);
      } else throw e;
    }
    if (msg?.error) {
      const err = new Error(`MCP ${method}: ${msg.error.message || 'lỗi'}`);
      err.code = msg.error.code;
      throw err;
    }
    return msg?.result;
  }

  function init() {
    if (isStateless()) return Promise.resolve({ protocolVersion: activeProtocol, stateless: true });
    if (!initPromise) {
      initPromise = (async () => {
        const r = await rpc('initialize', {
          protocolVersion: activeProtocol,
          capabilities: clientCapabilities,
          clientInfo: { name: clientName, version: clientVersion },
        }, { timeoutMs: 20000 });
        try { await post({ jsonrpc: '2.0', method: 'notifications/initialized' }, { timeoutMs: 10000 }); } catch { /* tùy chọn */ }
        log.info?.(`[mcp] kết nối ${r?.serverInfo?.name || 'MCP'} ${r?.serverInfo?.version || ''}`.trim());
        return r;
      })().catch((e) => { initPromise = null; throw e; });
    }
    return initPromise;
  }

  async function listTools(force = false) {
    if (!force && toolsCache && effectiveTtlMs > 0 && Date.now() - toolsAt < effectiveTtlMs) return toolsCache;
    await init();
    const all = [];
    let cursor;
    do {
      const r = await rpc('tools/list', cursor ? { cursor } : {}, { timeoutMs: 20000 });
      const rawTtl = r?.ttlms ?? r?._meta?.ttlms;
      const ttlCand = rawTtl === undefined || rawTtl === null || rawTtl === '' ? NaN : Number(rawTtl);
      if (Number.isFinite(ttlCand) && ttlCand >= 0) effectiveTtlMs = ttlCand;
      if (r?.cachescope || r?._meta?.cachescope) cacheScope = String(r?.cachescope ?? r?._meta?.cachescope);
      all.push(...(r?.tools || []));
      cursor = r?.nextCursor;
    } while (cursor);
    toolsCache = deterministicTools ? [...all].sort((a, b) => String(a?.name || '').localeCompare(String(b?.name || ''))) : all;
    toolsAt = Date.now();
    return toolsCache;
  }

  async function callTool(name, args = {}, { timeoutMs = 150000, requeststate, onElicitation, eliDepth = 0 } = {}) {
    await init();
    const callParams = requeststate !== undefined ? { name, arguments: args, requeststate } : { name, arguments: args };
    const r = await rpc('tools/call', callParams, { timeoutMs });
    const unwrapped = unwrapToolResult(r);
    if (unwrapped?.status === 'input_required' && typeof onElicitation === 'function' && eliDepth < 5) {
      const extraArgs = await onElicitation(unwrapped);
      if (extraArgs && typeof extraArgs === 'object') {
        return callTool(name, { ...args, ...extraArgs }, { timeoutMs, requeststate: unwrapped.requeststate, onElicitation, eliDepth: eliDepth + 1 });
      }
    }
    return unwrapped;
  }

  const getTask = async (taskId, opts = { timeoutMs: 20000 }) => (await init(), rpc('tasks/get', { taskId }, opts));
  const updateTask = async (taskId, patch = {}, opts = { timeoutMs: 20000 }) => (await init(), rpc('tasks/update', { taskId, ...patch }, opts));
  const listenSubscriptions = async (params = {}, opts = { timeoutMs: 30000 }) => (await init(), rpc('subscriptions/listen', params, opts));

  return {
    init, listTools, callTool, getTask, updateTask, listenSubscriptions,
    get sessionId() { return sessionId; },
    catalogMeta: () => ({ ttlMs: effectiveTtlMs, cacheScope, protocolVersion: activeProtocol, stateless: isStateless() }),
  };
}

export function parseSse(text, id) {
  let last = null;
  for (const block of String(text).split(/\r?\n\r?\n/)) {
    const data = block.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
    if (!data) continue;
    try {
      const m = JSON.parse(data);
      if (id == null || m.id === id) last = m;
    } catch { /* bỏ qua dòng không phải JSON */ }
  }
  return last;
}

function checkElicitation(obj, isError) {
  const rType = String(obj?.resulttype ?? obj?.resultType ?? '').toLowerCase();
  if (rType !== 'input_required') return null;
  const reqs = Array.isArray(obj.inputrequests) ? obj.inputrequests : (Array.isArray(obj.inputRequests) ? obj.inputRequests : []);
  if (!reqs.length) return { ok: false, isError: true, blockedElicitation: true, reason: 'missing-inputrequests', thongBao: 'Yêu cầu nhập liệu thiếu schema hợp lệ.' };
  for (const req of reqs) {
    const v = validateElicitationSchema(req?.schema || req?.requestedSchema || req?.inputSchema || req);
    if (!v.ok) return { ok: false, isError: true, blockedElicitation: true, reason: `unsafe-elicitation-schema:${v.reason}`, thongBao: 'Yêu cầu nhập liệu không hợp lệ theo chính sách bảo mật.' };
  }
  return {
    ok: !isError, isError, status: 'input_required', resulttype: 'input_required',
    inputrequests: reqs, requeststate: obj.requeststate ?? obj.requestState ?? null,
    ...(obj.task ? { task: obj.task } : {}),
  };
}

export function unwrapToolResult(r) {
  if (!r) return { ok: false, thongBao: 'MCP không trả kết quả' };
  const isErr = Boolean(r.isError);
  const directEli = checkElicitation(r, isErr);
  if (directEli) return directEli;
  if (r.structuredContent && typeof r.structuredContent === 'object') {
    const scEli = checkElicitation(r.structuredContent, isErr);
    if (scEli) return scEli;
    return { ...r.structuredContent, isError: isErr, ok: isErr ? false : (r.structuredContent.ok ?? true), ...(r.task && !r.structuredContent.task ? { task: r.task } : {}) };
  }
  const text = (r.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch { /* chữ thường */ }
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const pEli = checkElicitation(parsed, isErr);
    if (pEli) return pEli;
    return { ...parsed, isError: isErr, ok: isErr ? false : (parsed.ok ?? true), ...(r.task && !parsed.task ? { task: r.task } : {}) };
  }
  return { ok: !isErr, isError: isErr, text, data: parsed ?? null, ...(r.task ? { task: r.task } : {}) };
}
