import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import hs from '../../packs/hs/index.js';
import { renderError, renderClassify, renderResult } from '../../packs/hs/render.js';
import { CAU_VUOT_HAN_MUC, laVuotHanMuc, lamSachTuKhoaTimHs } from '../../packs/hs/vuot-han-muc.js';
import { ALL, turn } from '../../packs/hs/test/giup-duong-that-hs.mjs';
import { fakeMcp } from '../helpers/fakes.mjs';
import { hasInternalTerms } from '../../core/quyen-tool-policy.js';

const ROOT = join(import.meta.dirname, '..', '..');

const countLines = (rel) => {
  const s = readFileSync(join(ROOT, rel), 'utf8');
  return s.split('\n').length - (s.endsWith('\n') ? 1 : 0);
};

function makeHsCtx(script) {
  const store = {};
  const mcp = fakeMcp(script);
  return {
    store,
    calls: mcp.calls,
    ctx: {
      mcp,
      tools: new Set(ALL),
      vision: null,
      customer: null,
      history: () => [],
      session: { get: () => structuredClone(store), set: (p) => Object.assign(store, structuredClone(p)) },
      now: () => new Date('2026-12-06T08:00:00Z'),
      log: { info() {}, error() {}, warn() {} },
    },
  };
}

test('051: giữ ranh giới dòng tệp & nhận diện/che lỗi nội bộ VUOT_HAN_MUC', () => {
  assert.ok(countLines('packs/hs/vuot-han-muc.js') < 90);
  assert.equal(countLines('packs/hs/render.js'), 614);
  assert.equal(countLines('packs/hs/packages.js'), 729);
  assert.equal(countLines('core/quyen-tool-policy.js'), 229);

  const rawErr = {
    ok: false,
    isError: true,
    loi: 'VUOT_HAN_MUC',
    thongBao: 'Đã dùng hết 300 lượt hôm nay cho khoá này. Lượt mới mở lại sau 0 giờ.',
  };
  assert.equal(laVuotHanMuc(rawErr), true);
  assert.equal(laVuotHanMuc({ ok: true }), false);
  assert.equal(hasInternalTerms(rawErr.thongBao), true);
  assert.equal(hasInternalTerms('VUOT_HAN_MUC'), true);

  const rendered = renderError(rawErr);
  assert.equal(rendered, `⚠️ ${CAU_VUOT_HAN_MUC}`);
  assert.equal(rendered.includes('cho khoá này'), false);
  assert.equal(renderResult(rawErr, { title: 'Chính sách' }).includes('cho khoá này'), false);
  assert.equal(renderClassify(rawErr, { title: 'Phân loại' }).includes('cho khoá này'), false);

  assert.equal(
    lamSachTuKhoaTimHs('Bình giữ nhiệt inox 304 nhập từ Trung Quốc mã HS tham khảo và thuế thế nào em'),
    'Bình giữ nhiệt inox 304 em',
  );
  assert.equal(lamSachTuKhoaTimHs('van bi đồng thuế nhập khẩu từ Trung Quốc'), 'van bi đồng');
  assert.equal(lamSachTuKhoaTimHs('bếp từ đôi mặt kính'), 'bếp từ đôi mặt kính');
});

test('051: hs.handle tự lùi về tim_ma_hs + tra_thue miễn phí khi phan_loai_hs chạm VUOT_HAN_MUC', async () => {
  const { ctx, calls, store } = makeHsCtx({
    so_tay_questions: () => ({ ok: true, questions: [] }),
    phan_loai_hs: () => ({
      ok: false,
      isError: true,
      loi: 'VUOT_HAN_MUC',
      thongBao: 'Đã dùng hết 300 lượt hôm nay cho khoá này. Lượt mới mở lại sau 0 giờ.',
    }),
    tim_ma_hs: () => ({
      ok: true,
      data: {
        total: 2,
        results: [
          {
            hsCode: '96170010',
            nameVi: 'Bình thủy chân không đã lắp vỏ bằng thép không gỉ',
            taxNkPreferential: '30',
            taxAcftaChina: { origin: 'CN', eligible: true, rate: 0 },
            taxVat: '8/10',
          },
        ],
      },
    }),
    tra_thue: () => ({
      ok: true,
      data: { found: true, hsCode: '96170010', taxNkPreferential: '30', taxAcftaChina: { rate: 0 }, taxVat: '8/10' },
    }),
  });

  const res = await hs.handle(turn('Bình giữ nhiệt inox 304 nhập từ Trung Quốc mã HS tham khảo và thuế thế nào em?'), ctx);
  const reply = (res?.replies || []).map((r) => r.text).join('\n');

  assert.deepEqual(calls.map((c) => c.name), ['phan_loai_hs', 'tim_ma_hs', 'tra_thue']);
  assert.match(reply, /9617\.00\.10/);
  assert.match(reply, /MFN 30%|30%/);
  assert.match(reply, /ACFTA 0%|0%/);
  assert.equal(/cho kho[aá] n[aà]y|VUOT_HAN_MUC/i.test(reply), false);
  assert.equal(store.last?.maHs, '96170010');
});

test('051: khi cả phan_loai_hs và tim_ma_hs không ra mã vẫn che sạch VUOT_HAN_MUC', async () => {
  const { ctx } = makeHsCtx({
    so_tay_questions: () => ({ ok: true, questions: [] }),
    phan_loai_hs: () => ({
      ok: false,
      isError: true,
      loi: 'VUOT_HAN_MUC',
      thongBao: 'Đã dùng hết 300 lượt hôm nay cho khoá này.',
    }),
    tim_ma_hs: () => ({ ok: true, data: { total: 0, results: [] } }),
  });

  const res = await hs.handle(turn('mặt hàng xyz đặc thù mã HS thế nào'), ctx);
  const reply = (res?.replies || []).map((r) => r.text).join('\n');
  assert.equal(reply.includes(CAU_VUOT_HAN_MUC), true);
  assert.equal(/cho kho[aá] n[aà]y|VUOT_HAN_MUC/i.test(reply), false);
});
