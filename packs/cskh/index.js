// packs/cskh/index.js — Gói CSKH bốn nấc & Bộ Điều Phối Thần Kinh Quyên (T1204 + Spec 013).
// Mặc định OFF (`OFF == main`) trừ khi bật `enabled: true`, `ENABLE_CSKH_PACK=1/true/yes` hoặc `ctx.cskhEnabled`.
import { normVi } from '../../core/text.js';
import { cheSdt, buildCompanyPhoneSet, DEFAULT_COMPANY_PHONES, DEFAULT_HOTLINE } from '../../core/sdt.js';
import { redact } from '../../core/redact.js';
import { ICON_ACK_REPLY, isMetaCommentMarkerOnly, stripMetaCommentMarkers, isIconOrStickerOnly, isMessengerOrFanpage } from '../../core/hermes-cskh-playbook.js';
import { resolveConversationHonorific, applyHonorific } from '../../core/quyen-soul.js';
import { BIEU_CUOC, CAM_NANG_NAC_2, DICH_VU_UY_THAC, KHOA_HOC_1_1, NAP_DIEM_500K, formatVnd, formatPlatforms } from './data.js';
import { routeCskh } from './router.js';
import { buildDraftLeadPayload, submitDraftLead, buildVietQrCard } from './order-handoff.js';
import { resolveContextItem, runFreightQuote, runHsAgentTurn, runHsJobResult } from './neural-hook.js';

const maskSafe = (s, allowPhones = DEFAULT_COMPANY_PHONES) => cheSdt(redact(String(s ?? '')), { allowPhones });
const out = (text, labels = [], extra = {}) => ({
  replies: text ? [{ text }] : [],
  evidence: [],
  handoff: null,
  labels,
  ...extra,
});

async function handleTier1(turn, ctx, route, { freightMcpTool, erpLeadClient, freightAdapter = null, activeItem = null, allowPhones = DEFAULT_COMPANY_PHONES }) {
  const p = { ...route.params, itemName: resolveContextItem(route.params?.itemName, activeItem) };
  const safeItem = p.itemName ? maskSafe(p.itemName, allowPhones).trim() : null;
  const tNorm = normVi(turn.text || '');
  const labels = ['cskh-nac-1'];
  if (route.intent === 'link-san') {
    return out(`Dạ gợi ý sàn TMĐT Trung Quốc phù hợp nhu cầu của anh/chị:\n${formatPlatforms(tNorm)}`, labels);
  }
  if (p.isLargeOrSpecial) {
    labels.push('tiem-nang-cao');
    const payload = buildDraftLeadPayload(turn, ctx, {
      productName: safeItem || 'Lô hàng lớn / đặc biệt', route: p.route,
      weightKg: p.weightKg, volumeCbm: p.volumeCbm, staffSummary: `Nấc 1 lô lớn/đặc biệt: ${maskSafe(turn.text, allowPhones)}`,
      companyPhones: allowPhones,
    });
    if (payload.phone || (p.weightKg ?? 0) >= BIEU_CUOC.nguongLoLonKg || (p.volumeCbm ?? 0) >= BIEU_CUOC.nguongLoLonCbm || p.isFcl) {
      await submitDraftLead(payload, { erpLeadClient, log: ctx.log });
    }
    return out('Dạ lô hàng quy mô lớn / hàng đặc biệt hoặc đề nghị mức cước riêng cần chuyên viên cước OZ lập đơn nháp và báo giá tối ưu theo chuyến ạ.', labels, {
      evidence: [BIEU_CUOC], handoff: { reason: 'cskh-nac-1-lo-lon' }, interests: safeItem ? [{ mon: safeItem }] : [],
    });
  }
  const quote = await runFreightQuote(turn, ctx, p, freightMcpTool, freightAdapter);
  if (p.mode === 'compare') {
    return out([
      'Dạ so sánh tuyến vận chuyển Trung Quốc → Việt Nam:',
      `• ${BIEU_CUOC.duongBoVsBien.bo} (tham khảo từ ${formatVnd(18500)}/kg đến ${formatVnd(28000)}/kg về Hà Nội).`,
      `• ${BIEU_CUOC.duongBoVsBien.bien} (tham khảo từ ${formatVnd(2100000)}/m3 đến ${formatVnd(2800000)}/m3 về Hà Nội).`,
      'Giá cước tạm tính chưa bao gồm phí đóng gói gia cố (nếu có) và thuế nhập khẩu chính ngạch.',
    ].join('\n'), labels, { evidence: [BIEU_CUOC] });
  }
  if (quote.kind === 'general') {
    return out([
      'Dạ cước vận chuyển Trung Quốc → Việt Nam tạm tính theo bậc:',
      `• Đường bộ theo kg (${p.route}): từ ${formatVnd(18500)}/kg đến ${formatVnd(32000)}/kg; kiện nhỏ < 1 kg tối thiểu ${formatVnd(BIEU_CUOC.cuocToiThieu)}.`,
      `• Đường biển/lô cồng kềnh theo m3 (CBM): từ ${formatVnd(2100000)}/m3 đến ${formatVnd(2800000)}/m3.`,
      'Anh/chị cho em biết loại hàng và khối lượng (kg hoặc m3) cụ thể để em tính cước tạm tính chính xác nhé.',
    ].join('\n'), labels, { evidence: [BIEU_CUOC] });
  }
  const qtyText = quote.kind === 'cbm' ? `${p.volumeCbm} m3 (CBM)` : `${p.weightKg} kg`;
  const rateText = quote.kind === 'min' ? `mức tối thiểu ${formatVnd(quote.unitPrice)}` : `${formatVnd(quote.unitPrice)}/${quote.kind === 'cbm' ? 'm3' : 'kg'}`;
  const itemNote = safeItem ? ` cho mặt hàng ${safeItem.slice(0, 60)}` : '';
  return out([
    `Dạ cước tạm tính${itemNote} (${qtyText} tuyến ${p.route}, bậc ${quote.tierLabel}):`,
    `• Đơn giá áp dụng: ${rateText}`,
    `• Tổng cước tạm tính: ${formatVnd(quote.totalVnd)}`,
    'Lưu ý: Giá cước tạm tính chưa bao gồm phí đóng gói gia cố (nếu có) và thuế nhập khẩu chính ngạch (nếu đi chính ngạch).',
    formatPlatforms(tNorm),
  ].join('\n'), labels, { evidence: quote.evidence, interests: safeItem ? [{ mon: safeItem }] : [] });
}

function handleTier2(turn, route) {
  const t = normVi(turn.text || turn.caption || '');
  const labels = ['cskh-nac-2'];
  if (route.intent === 'handoff') {
    const reason = /\b(tham dinh xuong|nha may|factory audit)\b/.test(t) ? 'cskh-nac-2-tham-dinh-xuong' : 'cskh-nac-2-ket-tai-khoan';
    return out('Dạ trường hợp tài khoản sàn bị đóng băng, vướng thanh toán hoặc cần thẩm định xưởng thực địa tại Trung Quốc, anh/chị có thể chuyển sang Gói ủy thác trọn gói (Nấc 3) hoặc trao đổi trực tiếp chuyên viên nguồn hàng OZ ạ.', labels, { handoff: { reason } });
  }
  if (route.intent === 'photo-guide' || /\b(hinh anh|bang anh|may anh)\b/.test(t)) {
    return out(`Dạ để tìm bằng hình ảnh: ${CAM_NANG_NAC_2.timAnh} Cẩm nang chi tiết: ${CAM_NANG_NAC_2.url}`, labels);
  }
  if (route.params?.keyword || /\b(tu khoa|tieng trung)\b/.test(t)) {
    const kw = route.params?.keyword;
    return out(kw
      ? `Dạ từ khóa tiếng Trung cho "${kw.vi}" là: "${kw.zh}". Anh/chị copy cụm "${kw.zh}" dán vào ô tìm kiếm trên 1688.com hoặc Taobao.com để xem đúng xưởng gốc ạ.`
      : 'Dạ anh/chị dùng Google Dịch từ khóa sang tiếng Trung giản thể hoặc bấm tìm kiếm bằng máy ảnh trên app 1688.com ạ. Nhắn tên mặt hàng cụ thể để em gửi từ khóa chuẩn nhé.', labels);
  }
  if (/\b(phan biet|thuong mai|trung gian)\b/.test(t)) {
    return out(`Dạ cách phân biệt xưởng trực tiếp và công ty thương mại trên 1688:\n• ${CAM_NANG_NAC_2.phanBiet}\n• Kết hợp lọc 4 tiêu chí uy tín: Đầu trâu (牛头), thâm niên >= 3 năm, huân chương/kim cương và tỷ lệ mua lại >= 20%.`, labels);
  }
  if (/\b(dich tu dong|dich trang web|tien ich)\b/.test(t)) return out(`Dạ ${CAM_NANG_NAC_2.dichWeb}`, labels);
  if (/\bcam nang\b/.test(t)) return out(`Dạ em gửi anh/chị cẩm nang tự tìm nguồn hàng 1688/Taobao từ A-Z tại đây ạ: ${CAM_NANG_NAC_2.url}`, labels);
  return out(['Dạ bộ 4 tiêu chí lọc xưởng uy tín tránh rủi ro trên 1688 (kèm biểu tượng Đầu trâu 牛头):', ...CAM_NANG_NAC_2.bonTieuChi.map((x) => `• ${x}`), `Xem cẩm nang hướng dẫn đầy đủ tại: ${CAM_NANG_NAC_2.url}`].join('\n'), labels);
}

async function handleTier3(turn, ctx, route, { erpLeadClient, allowPhones = DEFAULT_COMPANY_PHONES }) {
  const t = normVi(turn.text || '');
  const labels = ['cskh-nac-3'];
  const ev = [DICH_VU_UY_THAC, DICH_VU_UY_THAC.phiToiThieu];
  if (route.intent === 'chot-uy-thac') {
    labels.push('tiem-nang-cao');
    const productName = maskSafe(ctx.session.get().rfqProduct || route.params.productName || 'Lô hàng ủy thác', allowPhones).trim() || 'Lô hàng ủy thác';
    const payload = buildDraftLeadPayload(turn, ctx, { productName, staffSummary: `Chốt ủy thác Nấc 3: ${productName}`, companyPhones: allowPhones });
    await submitDraftLead(payload, { erpLeadClient, log: ctx.log });
    return out(`Dạ em đã tiếp nhận chốt dịch vụ ủy thác (${productName}) và tạo Đơn nháp chuyển bộ phận kinh doanh OZ gửi hợp đồng mẫu và gọi chốt cùng anh/chị ạ.`, labels, {
      evidence: ev, handoff: { reason: 'cskh-nac-3-don-nhap-uy-thac' }, interests: [{ mon: productName }],
    });
  }
  if (route.intent === 'rfq') {
    labels.push('tiem-nang-cao');
    const safeProd = maskSafe(route.params.productName, allowPhones).trim() || 'Lô hàng ủy thác';
    const safeMon = maskSafe(route.params.mon, allowPhones).trim() || safeProd;
    ctx.session.set({ cskhTier: 3, rfqProduct: safeProd });
    return out(`Dạ em đã ghi nhận yêu cầu tìm xưởng: ${safeMon}. Anh/chị gửi thêm thông số kỹ thuật, ảnh mẫu và SĐT liên hệ (hoặc nhắn xác nhận) để em tạo Đơn nháp chuyển chuyên viên ủy thác OZ báo giá và gửi hợp đồng mẫu nhé.`, labels, {
      evidence: ev, interests: [{ mon: safeMon }],
    });
  }
  if (/\b(phi|bao nhieu %|bieu phi)\b/.test(t)) return out(`Dạ biểu phí dịch vụ tìm nguồn & ủy thác nhập khẩu chính ngạch của OZ từ ${DICH_VU_UY_THAC.tyLe} giá trị lô hàng (tối thiểu ${formatVnd(DICH_VU_UY_THAC.phiToiThieu)}/hợp đồng).`, labels, { evidence: ev });
  if (/\b(re hon|dam phan|cam ket)\b/.test(t)) return out(`Dạ văn phòng OZ tại Trung Quốc đàm phán trực tiếp với xưởng bằng tiếng Trung, mục tiêu tối ưu giá sỉ tốt hơn giá niêm yết web từ ${DICH_VU_UY_THAC.damPhan} cho các đơn hàng số lượng lớn ạ.`, labels, { evidence: ev });
  if (/\b(lay mau|kiem tra chat luong)\b/.test(t)) return out(`Dạ ${DICH_VU_UY_THAC.layMau}`, labels);
  if (/\b(hoa don|vat)\b/.test(t)) return out(`Dạ ${DICH_VU_UY_THAC.hoaDonVat}`, labels);
  return out(['Dạ quy trình dịch vụ tìm nguồn & ủy thác trọn gói 5 bước của OZ:', ...DICH_VU_UY_THAC.namBuoc, `Biểu phí dịch vụ từ ${DICH_VU_UY_THAC.tyLe} (tối thiểu ${formatVnd(DICH_VU_UY_THAC.phiToiThieu)}/hợp đồng).`].join('\n'), labels, { evidence: ev });
}

function handleTier4(turn, route, vietQrConfig, hotline = DEFAULT_HOTLINE) {
  const t = normVi(turn.text || '');
  const labels = ['cskh-nac-4'];
  const isMessenger = isMessengerOrFanpage(turn?.channel, turn?.chatId || turn?.convId);
  if (route.intent === 'nap-diem') {
    if (route.wantsHandoff || isMessenger) {
      const msg = isMessenger
        ? `Dạ gói nạp điểm tra cứu tự động là ${formatVnd(NAP_DIEM_500K.soTien)} ạ. Để bảo mật trên Fanpage, em chuyển chuyên viên OZ gửi thông tin kích hoạt qua Zalo/hotline chính thức (${hotline}) cho anh/chị nhé ạ.`
        : `Dạ yêu cầu xuất hóa đơn VAT / tư vấn gói nạp điểm ${formatVnd(NAP_DIEM_500K.soTien)} đã được chuyển chuyên viên hỗ trợ trực tiếp ạ.`;
      return out(msg, labels, { evidence: [NAP_DIEM_500K, NAP_DIEM_500K.soTien], handoff: { reason: 'cskh-nac-4-dang-ky-khoa-hoc' } });
    }
    const card = buildVietQrCard(NAP_DIEM_500K, { convId: turn.convId, turnId: turn.turnId, vietQrConfig, hotline });
    return out(card.text, labels, { evidence: card.evidence });
  }
  if (route.wantsHandoff || (isMessenger && route.wantsRegister)) {
    const card = !isMessenger && route.wantsRegister ? buildVietQrCard(KHOA_HOC_1_1, { convId: turn.convId, turnId: turn.turnId, vietQrConfig, hotline }) : null;
    const text = card
      ? `${card.text}\nĐồng thời em chuyển tư vấn viên đào tạo xếp lịch học và hỗ trợ hóa đơn VAT cho anh/chị ạ.`
      : (isMessenger && route.wantsRegister
        ? `Dạ em đã ghi nhận đăng ký ${KHOA_HOC_1_1.ten} (${formatVnd(KHOA_HOC_1_1.hocPhi)}). Để bảo mật giao dịch trên Fanpage, chuyên viên đào tạo OZ sẽ liên hệ xếp lịch và gửi hướng dẫn qua Zalo/hotline chính thức (${hotline}) ngay ạ.`
        : `Dạ em đã tiếp nhận yêu cầu xếp lịch / xuất hóa đơn VAT cho khóa đào tạo 1-1 (${formatVnd(KHOA_HOC_1_1.hocPhi)}). Chuyên viên đào tạo OZ sẽ hỗ trợ anh/chị ngay qua hotline ạ.`);
    return out(text, labels, { evidence: [KHOA_HOC_1_1, KHOA_HOC_1_1.hocPhi], handoff: { reason: 'cskh-nac-4-dang-ky-khoa-hoc' } });
  }
  if (route.wantsRegister) {
    const card = buildVietQrCard(KHOA_HOC_1_1, { convId: turn.convId, turnId: turn.turnId, vietQrConfig, hotline });
    return out(card.text, labels, { evidence: card.evidence });
  }
  if (/\bhoc phi\b/.test(t)) return out(`Dạ học phí khóa đào tạo nhập khẩu thực chiến 1 kèm 1 là ${formatVnd(KHOA_HOC_1_1.hocPhi)} (${KHOA_HOC_1_1.soBuoi} buổi kèm 1-1). ${KHOA_HOC_1_1.camKet}`, labels, { evidence: [KHOA_HOC_1_1, KHOA_HOC_1_1.hocPhi] });
  if (/\b(thuc hanh|vnaccs|hai quan)\b/.test(t)) return out('Dạ có ạ! Học phần 4 hướng dẫn thực hành trực tiếp quy trình khai báo hải quan điện tử VNACCS với bộ chứng từ và dữ liệu thực tế cùng giảng viên 1-1.', labels);
  return out([`Dạ ${KHOA_HOC_1_1.ten} (${KHOA_HOC_1_1.hinhThuc}) gồm 5 học phần:`, ...KHOA_HOC_1_1.hocPhan, `Học phí niêm yết: ${formatVnd(KHOA_HOC_1_1.hocPhi)}. ${KHOA_HOC_1_1.camKet}`].join('\n'), labels, { evidence: [KHOA_HOC_1_1, KHOA_HOC_1_1.hocPhi] });
}

export function createCskhPack({ enabled = true, freightMcpTool = 'bao_cuoc_van_chuyen', erpLeadClient = null, vietQrConfig = {}, brainDecisions = null, agentLoop = null, freightAdapter = null, neuralContext = null, companyPhones = null, hotline = DEFAULT_HOTLINE } = {}) {
  const defaultHotline = String(hotline || vietQrConfig?.hotline || '').trim() || DEFAULT_HOTLINE;
  const allowPhones = companyPhones?.size ? companyPhones : (defaultHotline !== DEFAULT_HOTLINE ? buildCompanyPhoneSet([defaultHotline]) : DEFAULT_COMPANY_PHONES);
  const hotlineOf = (ctx, bd) => String(bd?.hotline || ctx?.hotline || '').trim() || defaultHotline;
  const phonesOf = (ctx, bd) => (bd?.companyPhones?.size ? bd.companyPhones : ctx?.companyPhones?.size ? ctx.companyPhones : (ctx?.hotline || bd?.hotline) ? buildCompanyPhoneSet([hotlineOf(ctx, bd), ...allowPhones]) : allowPhones);
  const isEnabled = (ctx) => ctx?.cskhEnabled !== false && (Boolean(enabled) || /^(1|true|yes)$/i.test(process.env.ENABLE_CSKH_PACK || '') || Boolean(ctx?.cskhEnabled));
  return {
    id: 'cskh', ten: 'CSKH bốn nấc', version: '1.1.0', audience: 'public', moneyCheck: true, requiresTools: [], priority: 20,
    cauDangTra(turn, ctx, info) {
      const msg = info?.congCham ? 'Dạ hệ thống tra cứu đang hơi chậm chút, anh/chị chờ em thêm lát nữa nhé ạ.' : 'Dạ em đang kiểm tra thông tin từ Cổng OZ giúp anh/chị ạ, chờ em một chút nhé.';
      return applyHonorific(msg, resolveConversationHonorific({ rawText: turn?.text || '', sessionHonorific: ctx?.session?.get?.()?.xungHoKhach }));
    },
    match(turn, ctx) {
      if (!isEnabled(ctx)) return false;
      const bd = brainDecisions?.get?.(turn?.turnId);
      if (bd) return bd.intent !== 'hs_lookup';
      if (!turn?.photoUrl && !turn?.voiceUrl && (turn?.isCommentMarker || isMetaCommentMarkerOnly(turn?.text) || isIconOrStickerOnly(turn?.text))) return true;
      return Boolean(routeCskh(turn, { ...ctx, companyPhones: phonesOf(ctx) }));
    },
    async handle(turn, ctx) {
      const bd = brainDecisions?.get?.(turn?.turnId) ?? null;
      if (bd) brainDecisions.delete(turn.turnId);
      if (!turn?.photoUrl && !turn?.voiceUrl && (turn?.isCommentMarker || isMetaCommentMarkerOnly(turn?.text))) return out('', ['fb-comment-marker']);
      const stripped = typeof turn?.text === 'string' ? stripMetaCommentMarkers(turn.text) : turn?.text;
      const cleanTurn = stripped === turn?.text ? turn : { ...turn, text: stripped };
      const turnPhones = phonesOf(ctx, bd);
      const turnHotline = hotlineOf(ctx, bd);
      const sessBefore = ctx.session?.get?.() || {};
      const snap = neuralContext?.capture?.(cleanTurn?.convId, { session: sessBefore, companyPhones: turnPhones }) ?? null;
      const xh = bd?.xungHoKhach || resolveConversationHonorific({ rawText: cleanTurn?.text, recentMessages: snap?.recentMessages, sessionHonorific: sessBefore?.xungHoKhach });
      if (xh && xh !== sessBefore?.xungHoKhach) ctx.session?.set?.({ xungHoKhach: xh });
      const fin = (r) => (xh && r?.replies?.length ? { ...r, replies: r.replies.map((m) => (m?.text ? { ...m, text: applyHonorific(m.text, xh) } : m)) } : r);
      if (bd?.intent === 'hs_agent' && typeof agentLoop?.run === 'function') return fin(await runHsAgentTurn(cleanTurn, ctx, { ...bd, companyPhones: turnPhones, xungHoKhach: xh }, agentLoop, snap));
      if (sessBefore.pendingPaidCall || sessBefore.choKhachTraLoi) ctx.session?.set?.({ pendingPaidCall: null, choKhachTraLoi: false });
      if (!cleanTurn?.photoUrl && !cleanTurn?.voiceUrl && isIconOrStickerOnly(cleanTurn?.text)) return fin(out(ICON_ACK_REPLY, ['cskh-icon']));
      if (bd?.intent === 'handoff_staff') return fin(out(maskSafe(bd.reply || `Dạ em kết nối chuyên viên OZ hỗ trợ trực tiếp anh/chị ngay ạ (hotline ${turnHotline}).`, turnPhones), ['le-tan-oz'], { evidence: bd.evidence || [], handoff: { reason: 'le-tan-chuyen-nhan-vien' } }));
      if (bd?.intent === 'chat_le_tan' && bd.reply) return fin(out(maskSafe(bd.reply, turnPhones), ['le-tan-oz'], { evidence: bd.evidence || [] }));
      const route = routeCskh(cleanTurn, { ...ctx, companyPhones: turnPhones });
      if (!route) return fin(bd?.reply ? out(maskSafe(bd.reply, turnPhones), ['le-tan-oz'], { evidence: bd.evidence || [] }) : out('', []));
      if (route.intent === 'prohibited') return fin(out('Dạ mặt hàng này thuộc danh mục cấm nhập khẩu theo quy định pháp luật Việt Nam nên OZ xin phép từ chối cung cấp dịch vụ vận chuyển và tìm nguồn ạ.', []));
      if (route.intent === 'shtt-prohibited') return fin(out('Dạ theo Luật SHTT (Đ.124.5.c, Đ.213.2) và NĐ 99/2013/NĐ-CP (sửa đổi bởi NĐ 186/2026/NĐ-CP), hàng gắn nhãn hiệu/logo khi chưa có ủy quyền là hành vi xâm phạm quyền hoặc giả mạo nhãn hiệu. OZ xin phép từ chối tìm xưởng, gia công và nhận ủy thác đối với mặt hàng này ạ.', ['tu-choi-shtt']));
      if (route.intent === 'web-greeting') {
        return fin(out([
          'Dạ em là Quyên ở quầy Lễ tân OZ Việt Nam ạ! Em hỗ trợ mình 5 mảng chính:',
          '1️⃣ Báo cước vận chuyển Trung Quốc → Việt Nam & gợi ý sàn 1688/Taobao/Tmall',
          '2️⃣ Cẩm nang tự tìm xưởng gốc uy tín & dịch từ khóa tiếng Trung',
          '3️⃣ Dịch vụ tìm nguồn & ủy thác nhập khẩu chính ngạch trọn gói (xuất VAT)',
          '4️⃣ Khóa đào tạo XNK thực chiến 1 kèm 1 (hoặc nạp điểm tra cứu tự động)',
          '5️⃣ Tra cứu mã HS, thuế nhập khẩu/VAT & thủ tục kiểm tra chuyên ngành',
          'Anh/chị đang quan tâm mặt hàng nào hay cần em tính khâu nào cứ nhắn ngay bên dưới nhé!',
        ].join('\n'), ['le-tan-oz']));
      }
      ctx.session?.set?.({ cskhActive: true, cskhTier: route.tier });
      const t1Opts = { freightMcpTool, erpLeadClient, freightAdapter, activeItem: snap?.activeItem || null, allowPhones: turnPhones };
      if (route.intent === 'multi-1-4') {
        const r1 = await handleTier1(cleanTurn, ctx, { ...route, intent: 'bao-cuoc' }, t1Opts);
        const r4 = handleTier4(cleanTurn, { tier: 4, intent: 'khoa-hoc', wantsHandoff: false, wantsRegister: false }, vietQrConfig, turnHotline);
        return fin(out(`${r1.replies[0].text}\n\n---\n${r4.replies[0].text}`, [...new Set([...r1.labels, ...r4.labels])], {
          evidence: [...r1.evidence, ...r4.evidence], handoff: r1.handoff || r4.handoff || null,
        }));
      }
      if (route.tier === 1) return fin(await handleTier1(cleanTurn, ctx, route, t1Opts));
      if (route.tier === 2) return fin(handleTier2(cleanTurn, route));
      if (route.tier === 3) {
        const r3 = route.intent === 'chot-uy-thac' && !route.params?.productName && snap?.activeItem
          ? { ...route, params: { ...route.params, productName: snap.activeItem } }
          : route;
        return fin(await handleTier3(cleanTurn, ctx, r3, { erpLeadClient, allowPhones: turnPhones }));
      }
      return fin(handleTier4(cleanTurn, route, vietQrConfig, turnHotline));
    },
    onJobResult(job, res, ctx) { return runHsJobResult(job, res, ctx, { companyPhones: phonesOf(ctx) }); },
    footer(ctx) { return `Cần báo cước, tìm nguồn 1688, ủy thác hoặc khóa học 1-1 cứ nhắn em (hotline ${hotlineOf(ctx)}) ạ.`; },
  };
}

export default createCskhPack({ enabled: false });
