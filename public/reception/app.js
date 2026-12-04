(() => {
  'use strict';
  const params = new URLSearchParams(window.location.search);
  const isDemo = params.get('demo') === '1' || document.documentElement.dataset.demo === '1' || document.body?.dataset?.demo === '1';
  const isEmbed = params.get('embed') === '1' || document.documentElement.dataset.embed === '1' || document.body?.dataset?.embed === '1';
  if (isEmbed) document.documentElement.classList.add('is-embed');

  const API = isDemo ? '/demo-api/staff' : '/api/staff';
  const KEYS = { token: 'oz_rcp_token', id: 'oz_rcp_staff_id', name: 'oz_rcp_staff_name' };
  const CH = { 'web-chat': 'WebChat', 'zalo-bot': 'Zalo Bot', 'zalo-oa': 'Zalo OA', messenger: 'Messenger', zalo_personal: 'Zalo CN', fb_personal: 'FB CN' };
  const ST = { bot: 'Bot trực', human: 'Nhân viên', blocked: 'Đã chặn' };
  const TAG_RE = /\{\/?(?:b|bold|i|italic|u|underline|s|strike|red|orange|yellow|green|black|big|small|medium|list|olist|ind[1-3]?)\}/gi;

  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const kv = (k, v, vc = '') => { const r = el('div', 'kv'); r.append(el('span', '', k), el('span', vc, v)); return r; };
  const sGet = (k, fb = '') => { try { return sessionStorage.getItem(k) || fb; } catch { return fb; } };
  const sSet = (k, v) => { try { v ? sessionStorage.setItem(k, v) : sessionStorage.removeItem(k); } catch {} };
  const cleanTag = (s) => String(s ?? '').replace(TAG_RE, '');
  const fmtTime = (iso) => {
    if (!iso) return '';
    try { return new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }).format(new Date(iso)); }
    catch { return ''; }
  };

  const S = {
    token: isDemo ? '' : sGet(KEYS.token), staffId: sGet(KEYS.id, isDemo ? 'nv-demo' : ''),
    staffName: sGet(KEYS.name, isDemo ? 'Lễ tân OZ' : ''), convs: [], selectedId: '', detail: null,
    sseCtrl: null, pollId: null, searchTimer: null, busy: false,
  };
  const hasAuth = () => (isDemo ? Boolean(S.staffId) : Boolean(S.token && S.staffId));
  const reqHeaders = (write = false) => {
    const h = !isDemo && S.token ? { Authorization: `Bearer ${S.token}` } : {};
    if (write) { h['Content-Type'] = 'application/json'; h['x-staff-id'] = S.staffId; if (S.staffName) h['x-staff-name'] = encodeURIComponent(S.staffName); }
    return h;
  };
  const setConn = (t, c = '') => { const b = $('connBadge'); b.textContent = t; b.className = c ? `badge ${c}` : 'badge'; };

  function syncAuthUi(msg = '') {
    $('staffIdInp').value = S.staffId; $('staffNameInp').value = S.staffName;
    $('tokenInp').hidden = isDemo; $('logoutBtn').hidden = isDemo;
    $('modeTag').textContent = isDemo ? 'Chế độ Demo' : 'API trực tiếp';
    $('staffBadge').textContent = S.staffId ? `${S.staffName || S.staffId} (${S.staffId})` : 'Chưa đăng nhập';
    $('authBar').hidden = isDemo ? true : hasAuth(); $('authNote').textContent = msg;
    if (!hasAuth()) setConn('Chưa đăng nhập', 'warn');
  }

  function handle401() {
    if (isDemo) return;
    S.token = ''; sSet(KEYS.token, ''); stopSync();
    syncAuthUi('Token hết hạn hoặc không hợp lệ (401).'); $('authBar').hidden = false;
  }

  async function apiJson(path, opts = {}) {
    const res = await fetch(`${API}${path}`, { ...opts, headers: reqHeaders(opts.method === 'POST') });
    const data = await res.json().catch(() => ({ ok: false, error: 'invalid-response' }));
    if (res.status === 401 && !isDemo) { handle401(); throw new Error('unauthorized'); }
    if (!res.ok || data.ok === false) throw new Error(data.error || `http-${res.status}`);
    return data;
  }

  function renderConvs() {
    $('convCount').textContent = `${S.convs.length} hội thoại`;
    if (!S.convs.length) return $('convList').replaceChildren(el('div', 'empty', hasAuth() ? 'Không có hội thoại phù hợp bộ lọc.' : 'Nhập mã nhân viên và Bearer token để kết nối.'));
    $('convList').replaceChildren(...S.convs.map((it) => {
      const card = el('div', `conv-item${it.convId === S.selectedId ? ' active' : ''}`);
      card.onclick = () => void selectConv(it.convId);
      const top = el('div', 'conv-top'), bot = el('div', 'conv-bot'), left = el('div', 'chips');
      top.append(el('span', 'conv-name', it.displayName || it.convId), el('span', `pill ${it.state || 'bot'}`, ST[it.state] || it.state));
      left.append(el('span', 'pill ch', CH[it.channel] || it.channel));
      if (it.ticket) left.append(el('span', 'pill tk', `🎫 ${it.ticket.status === 'claimed' ? 'Đã nhận' : 'Phiếu mở'}`));
      if (it.maskedPhone) left.append(el('span', 'pill', it.maskedPhone));
      bot.append(left, el('span', '', fmtTime(it.lastMessageAt)));
      card.append(top, el('div', 'conv-prev', cleanTag(it.lastMessagePreview) || '(chưa có tin nhắn)'), bot);
      return card;
    }));
  }

  function renderChipCard(title, items, emptyText, mapFn) {
    const card = el('div', 'card'), wrap = el('div', 'chips');
    card.append(el('h3', '', title), wrap);
    if (items.length) { for (const x of items) { const t = mapFn(x); if (t) wrap.append(el('span', 'chip', t)); } }
    else wrap.append(el('span', 'status-msg', emptyText));
    return card;
  }

  function renderProfile(detail) {
    const box = $('profileBody');
    if (!detail) return box.replaceChildren(el('div', 'empty', 'Chưa có hồ sơ được chọn.'));
    const active = S.convs.find((c) => c.convId === detail.convId), cust = detail.customer || {}, idn = detail.identity || {};
    const info = el('div', 'card');
    info.append(el('h3', '', 'Thông tin liên hệ'),
      kv('Khách hàng', cust.displayName || idn.displayName || active?.displayName || 'Khách mới'),
      kv('Số ĐT (che)', cust.maskedPhone || idn.maskedPhone || active?.maskedPhone || 'Chưa có'),
      kv('Kênh', CH[active?.channel] || active?.channel || '—'), kv('Trạng thái', ST[detail.state] || detail.state),
      kv('Mã người (ID)', idn.personId || active?.personId || '—'), kv('Số lượt chat', String(cust.turns ?? 0)));
    if (cust.note) info.append(el('div', 'status-msg', `Ghi chú: ${cust.note}`));
    const tkCard = el('div', 'card');
    tkCard.append(el('h3', '', 'Phiếu hỗ trợ'));
    if (detail.ticket) {
      const t = detail.ticket;
      tkCard.append(kv(`Phiếu #${t.id}`, t.status, 'pill tk'), kv('Lý do', t.reason || '—'));
      if (t.claimedBy) tkCard.append(kv('Phụ trách', t.claimedBy));
    } else tkCard.append(el('div', 'status-msg', 'Không có phiếu đang mở.'));
    const labels = cust.labels?.length ? cust.labels : (idn.labels || active?.labels || []);
    const interests = cust.interests?.length ? cust.interests : (idn.interests || active?.interests || []);
    box.replaceChildren(info, tkCard,
      renderChipCard('Nhãn phân loại', labels, 'Chưa gắn nhãn.', (lb) => (typeof lb === 'string' ? lb : (lb?.nhan || lb?.name || ''))),
      renderChipCard('Món quan tâm', interests, 'Chưa ghi nhận mặt hàng.', (it) => (typeof it === 'string' ? it : [it?.mon || it?.name, it?.hs ? `(${it.hs})` : ''].filter(Boolean).join(' '))));
  }

  function renderRoom(detail) {
    S.detail = detail; const has = Boolean(detail);
    $('btnClaim').disabled = !has || S.busy || detail?.state === 'human';
    $('btnRelease').disabled = !has || S.busy || detail?.state === 'bot';
    $('btnBlock').disabled = !has || S.busy || detail?.state === 'blocked';
    $('sendBtn').disabled = !has || S.busy;
    if (!has) {
      $('roomTitle').textContent = 'Chọn một hội thoại'; $('roomSub').textContent = 'Chưa chọn phòng';
      $('msgList').replaceChildren(el('div', 'empty', 'Chọn hội thoại ở cột trái để xem lịch sử tin nhắn.'));
      return renderProfile(null);
    }
    const active = S.convs.find((c) => c.convId === detail.convId), msgsEl = $('msgList');
    $('roomTitle').textContent = detail.customer?.displayName || active?.displayName || detail.convId;
    $('roomSub').textContent = `${CH[active?.channel] || active?.channel || ''} · ${detail.convId} · ${ST[detail.state] || detail.state}`;
    if (!detail.messages?.length) msgsEl.replaceChildren(el('div', 'empty', 'Phòng chưa có tin nhắn nào.'));
    else {
      msgsEl.replaceChildren(...detail.messages.map((m) => {
        const sp = m.speaker === 'khach' ? 'khach' : (m.speaker === 'nhan-vien' ? 'nhan-vien' : 'bot');
        const row = el('div', `msg-row ${sp}`), who = sp === 'khach' ? 'Khách' : (sp === 'nhan-vien' ? `Chuyên viên${m.speakerId ? ` (${m.speakerId})` : ''}` : 'Bot OZ');
        row.append(el('div', 'msg-who', `${who} · ${fmtTime(m.at)}`), el('div', 'msg-bbl', cleanTag(m.text) || '(trống)'));
        return row;
      }));
      msgsEl.scrollTop = msgsEl.scrollHeight;
    }
    renderProfile(detail);
  }

  async function loadMessages(convId) {
    if (!hasAuth() || !convId) return;
    const data = await apiJson(`/convs/${encodeURIComponent(convId)}/messages?limit=50`);
    if (convId === S.selectedId) renderRoom(data);
  }
  async function loadConvs(keepSel = true) {
    if (!hasAuth()) return renderConvs();
    const st = $('stateSel').value, q = $('qInp').value.trim();
    const qp = new URLSearchParams({ state: st === 'ticket' ? 'all' : st, channel: $('channelSel').value, limit: '50' });
    if (q) qp.set('q', q);
    const data = await apiJson(`/convs?${qp.toString()}`);
    S.convs = st === 'ticket' ? (data.items || []).filter((x) => Boolean(x.ticket)) : (data.items || []);
    if (!keepSel || !S.convs.some((x) => x.convId === S.selectedId)) S.selectedId = S.convs[0]?.convId || '';
    renderConvs();
    if (S.selectedId) await loadMessages(S.selectedId); else renderRoom(null);
  }
  const selectConv = (convId) => { S.selectedId = convId; renderConvs(); return loadMessages(convId).catch((e) => { $('actionStatus').textContent = `Lỗi tải tin: ${e.message}`; }); };

  async function runBusy(fn, errPrefix) {
    if (!S.selectedId || S.busy) return;
    S.busy = true; renderRoom(S.detail);
    try { await fn(); } catch (e) { $('actionStatus').textContent = `${errPrefix}: ${e.message}`; }
    finally { S.busy = false; renderRoom(S.detail); }
  }
  const changeState = (action) => runBusy(async () => {
    const reason = action === 'claim' ? 'erp-claim' : (action === 'block' ? 'erp-block' : undefined);
    const r = await apiJson(`/convs/${encodeURIComponent(S.selectedId)}/state`, { method: 'POST', body: JSON.stringify({ action, ...(reason ? { reason } : {}) }) });
    $('actionStatus').textContent = `Đã cập nhật trạng thái: ${ST[r.state] || r.state}`;
    await loadConvs(true);
  }, 'Không đổi được trạng thái');
  const sendReply = (e) => {
    e.preventDefault();
    const inp = $('replyInp'), text = inp.value.trim();
    if (!text) return;
    return runBusy(async () => {
      const idemKey = `rcp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const r = await apiJson(`/convs/${encodeURIComponent(S.selectedId)}/reply`, { method: 'POST', body: JSON.stringify({ text, idemKey }) });
      inp.value = '';
      $('actionStatus').textContent = r.decision === 'send' ? 'Đã gửi tin qua cổng OZ.' : `Kết quả gửi: ${r.decision || r.reason || 'ok'}`;
      await loadConvs(true);
    }, 'Lỗi gửi tin');
  };

  const stopSync = () => { if (S.sseCtrl) { S.sseCtrl.abort(); S.sseCtrl = null; } if (S.pollId) { clearInterval(S.pollId); S.pollId = null; } };
  const startPolling = () => {
    if (S.pollId || document.hidden || !hasAuth()) return;
    setConn('Polling 3s', 'warn');
    S.pollId = setInterval(() => { if (!document.hidden && hasAuth()) void loadConvs(true).catch(() => {}); }, 3000);
  };
  async function startSse() {
    stopSync();
    if (document.hidden || !hasAuth()) return;
    const ctrl = new AbortController(); S.sseCtrl = ctrl;
    try {
      const res = await fetch(`${API}/stream`, { headers: reqHeaders(false), signal: ctrl.signal });
      if (res.status === 401 && !isDemo) return handle401();
      if (!res.ok || !res.body) throw new Error(`sse-${res.status}`);
      setConn(isDemo ? 'SSE Demo' : 'SSE trực tiếp', 'live');
      const reader = res.body.getReader(), dec = new TextDecoder();
      let buf = '';
      while (!ctrl.signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split('\n\n'); buf = parts.pop() || '';
        if (parts.some((f) => f.split('\n').some((l) => l.startsWith('data: ')))) await loadConvs(true);
      }
      if (!ctrl.signal.aborted && !document.hidden) startPolling();
    } catch { if (!ctrl.signal.aborted && !document.hidden) startPolling(); }
  }
  const connectAll = () => (!hasAuth() ? renderConvs() : void loadConvs(true).then(() => startSse()).catch((e) => { $('actionStatus').textContent = `Lỗi kết nối: ${e.message}`; }));
  $('toggleAuthBtn').onclick = () => { if (!isDemo) $('authBar').hidden = !$('authBar').hidden; };
  $('logoutBtn').onclick = () => {
    S.token = S.staffId = S.staffName = S.selectedId = ''; S.convs = [];
    Object.values(KEYS).forEach((k) => sSet(k, ''));
    stopSync(); syncAuthUi('Đã xoá phiên đăng nhập.'); renderConvs(); renderRoom(null);
  };
  $('authBar').onsubmit = (e) => {
    e.preventDefault();
    S.staffId = $('staffIdInp').value.trim(); S.staffName = $('staffNameInp').value.trim();
    if (!isDemo) S.token = $('tokenInp').value.trim();
    if (!hasAuth()) return syncAuthUi('Vui lòng nhập đủ Mã NV và Bearer Token.');
    sSet(KEYS.id, S.staffId); sSet(KEYS.name, S.staffName); if (!isDemo) sSet(KEYS.token, S.token);
    syncAuthUi(''); connectAll();
  };
  $('refreshBtn').onclick = () => void loadConvs(true).catch(() => {});
  $('channelSel').onchange = $('stateSel').onchange = () => void loadConvs(false).catch(() => {});
  $('qInp').oninput = () => { clearTimeout(S.searchTimer); S.searchTimer = setTimeout(() => void loadConvs(false).catch(() => {}), 250); };
  $('btnClaim').onclick = () => void changeState('claim');
  $('btnRelease').onclick = () => void changeState('release');
  $('btnBlock').onclick = () => void changeState('block');
  $('replyForm').onsubmit = (e) => void sendReply(e);
  $('replyInp').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('replyForm').requestSubmit(); } };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stopSync(); setConn('Tạm dừng (ẩn)'); } else if (hasAuth()) connectAll();
  });
  syncAuthUi(''); connectAll();
})();
