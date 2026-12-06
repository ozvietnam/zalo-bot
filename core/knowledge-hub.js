// core/knowledge-hub.js — Kho Tri Thức Một Chiều dùng SQLite FTS5 + chuẩn hóa tiếng Việt (T1302).
// Đọc một chiều tri thức sạch từ core/knowledge; chặn tuyệt đối AI_CHUA_KIEM; cung cấp bằng chứng cho moneyCheck.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { normVi, extractMoney } from './text.js';
import { BIEU_CUOC, DICH_VU_UY_THAC, KHOA_HOC_1_1, NAP_DIEM_500K } from '../packs/cskh/data.js';

const DEFAULT_PATH = join(import.meta.dirname, 'knowledge', 'oz-tri-thuc-co-so.json');
const qTok = (t) => `"${String(t).replace(/"/g, '""')}"`;
const STOP_WORDS = new Set([
  'va', 'la', 'cho', 'em', 'anh', 'chi', 'co', 'khong', 'bi', 'nay', 'do', 've', 'tu', 'tai',
  'theo', 'nhu', 'the', 'nao', 'duoc', 'voi', 'hay', 'hoac', 'thi', 'ma', 'o', 'cua', 'giup', 'hoi',
]);

function basePackageNumbers() {
  const out = new Set([
    BIEU_CUOC.cuocToiThieu,
    DICH_VU_UY_THAC.phiToiThieu,
    KHOA_HOC_1_1.hocPhi,
    NAP_DIEM_500K.soTien,
  ]);
  for (const b of BIEU_CUOC.bacKg) { out.add(b.hn); out.add(b.hcm); }
  for (const b of BIEU_CUOC.bacCbm) { out.add(b.hn); out.add(b.hcm); }
  return out;
}

function loadCards(filePath, cardsArg, log) {
  let raw = cardsArg;
  if (raw === undefined) {
    try {
      raw = JSON.parse(readFileSync(filePath || DEFAULT_PATH, 'utf8'));
    } catch (err) {
      log?.warn?.('[knowledge-hub] Không đọc được tệp tri thức:', err?.message || String(err));
      return [];
    }
  }
  const list = Array.isArray(raw) ? raw : (Array.isArray(raw?.theTriThuc) ? raw.theTriThuc : (Array.isArray(raw?.cards) ? raw.cards : []));
  const clean = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    if (item.nhanAi === 'AI_CHUA_KIEM') continue;
    const tieuDe = String(item.tieuDe ?? item.title ?? '').trim();
    const noiDung = String(item.noiDung ?? item.content ?? '').trim();
    if (!tieuDe || !noiDung) continue;
    const tuKhoaArr = Array.isArray(item.tuKhoa) ? item.tuKhoa.map((x) => String(x ?? '').trim()).filter(Boolean)
      : String(item.tuKhoa ?? '').split(',').map((x) => x.trim()).filter(Boolean);
    const numSet = new Set(extractMoney(`${tieuDe} ${noiDung}`));
    if (Array.isArray(item.verifiedNumbers)) {
      for (const n of item.verifiedNumbers) if (Number.isFinite(n)) numSet.add(n);
    }
    clean.push({
      id: String(item.id ?? `card-${clean.length + 1}`),
      chuDe: String(item.chuDe ?? item.topic ?? 'chung'),
      tieuDe,
      tuKhoa: tuKhoaArr,
      noiDung,
      nguon: String(item.nguon ?? 'oz-tri-thuc-co-so'),
      verifiedNumbers: Object.freeze([...numSet]),
    });
  }
  return clean;
}

const DOC_RE = /(?<![\d/])(\d{1,5})\/(\d{4})(?:\/([A-ZĐƠƯĂÂÊÔa-zđơưăâêô0-9-]+))?/gu;
export const normHub = (s) => normVi(s)
  .replace(/(?<![\d.,])(\d+(?:[.,]\d+)?)\s*%/g, (_, n) => `${n.replace(/[.,]/g, '_')}pct`)
  .replace(/\bc\s*\/\s*o\b/g, 'co_xuat_xu')
  .replace(/\b(?:mau|form)\s+e\b/g, 'form_e')
  .replace(/(?<![\d/])(\d{1,4})\/(20\d{2})(?![\d/])/g, '$1_$2 $1 $2');

function buildQueries(query) {
  const raw = String(query ?? '').trim();
  if (!raw) return null;
  const docFull = [];
  const docBase = [];
  for (const m of raw.matchAll(DOC_RE)) {
    docBase.push(`${m[1]} ${m[2]}`);
    const full = m[3] ? normVi(`${m[1]} ${m[2]} ${m[3]}`).replace(/[^a-z0-9]+/g, ' ').trim() : '';
    if (full) docFull.push(full);
  }
  const stripped = docBase.length ? raw.replace(DOC_RE, ' ') : raw;
  const origRaw = [...new Set(stripped.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((t) => t.length >= 2))];
  const normRaw = [...new Set(normHub(stripped).split(/[^a-z0-9_]+/).filter((t) => t.length >= 2))];
  const origTokens = origRaw.filter((t) => !STOP_WORDS.has(normVi(t)));
  const normTokens = normRaw.filter((t) => !STOP_WORDS.has(t));
  const useOrig = origTokens.length ? origTokens : origRaw;
  const useNorm = normTokens.length ? normTokens : normRaw;
  const docPhrases = [...new Set([...docFull, ...docBase])];
  const allTokens = [...new Set([...docPhrases, ...useOrig, ...useNorm])];
  if (!allTokens.length) return null;
  const uniqBase = [...new Set(docBase)];
  const andParts = uniqBase.concat(useNorm).map(qTok);
  const docOr = docPhrases.length ? `(${docPhrases.map(qTok).join(' OR ')})` : null;
  const tokOr = [...new Set([...useOrig, ...useNorm])].map(qTok).join(' OR ');
  return {
    andExpr: andParts.length >= 2 ? andParts.join(' AND ') : null,
    docScopedExpr: docOr && tokOr ? `${docOr} AND (${tokOr})` : null,
    docExactExpr: docFull.length ? [...new Set(docFull)].map(qTok).join(' OR ') : null,
    docBaseExpr: uniqBase.length ? uniqBase.map(qTok).join(' OR ') : null,
    orExpr: allTokens.map(qTok).join(' OR '),
  };
}

/** Tạo Kho Tri Thức Một Chiều dùng SQLite FTS5 trong bộ nhớ. */
export function createKnowledgeHub({ filePath = DEFAULT_PATH, cards, log } = {}) {
  const validCards = loadCards(filePath, cards, log);
  const byId = new Map(validCards.map((c) => [c.id, c]));
  const topics = [...new Set(validCards.map((c) => c.chuDe))];

  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE VIRTUAL TABLE kb_fts USING fts5(id UNINDEXED, tieu_de, tu_khoa, noi_dung, tieu_de_norm, tu_khoa_norm, noi_dung_norm, tokenize = 'unicode61');`);

  const insert = db.prepare('INSERT INTO kb_fts (id, tieu_de, tu_khoa, noi_dung, tieu_de_norm, tu_khoa_norm, noi_dung_norm) VALUES (?, ?, ?, ?, ?, ?, ?)');
  for (const c of validCards) {
    const kw = c.tuKhoa.join(' ');
    insert.run(c.id, c.tieuDe, kw, c.noiDung, normHub(c.tieuDe), normHub(kw), normHub(c.noiDung));
  }

  const stmtSearch = db.prepare('SELECT id, bm25(kb_fts, 3.0, 2.5, 1.0, 3.0, 2.5, 1.0) AS score FROM kb_fts WHERE kb_fts MATCH ? ORDER BY score ASC LIMIT ?');

  let closed = false;

  function runMatch(expr, limit) {
    if (!expr) return [];
    try {
      return stmtSearch.all(expr, limit);
    } catch (err) {
      log?.warn?.('[knowledge-hub] Lỗi truy vấn FTS5:', err?.message || String(err));
      return [];
    }
  }

  function search(query, { limit = 3 } = {}) {
    if (closed) return [];
    const cap = Math.max(1, Math.min(20, Math.trunc(Number(limit) || 3)));
    const q = buildQueries(query);
    if (!q) return [];
    const seen = new Set();
    const hits = [];
    const addRows = (rows) => {
      for (const r of rows) {
        if (hits.length >= cap || seen.has(r.id)) continue;
        const card = byId.get(r.id);
        if (!card) continue;
        seen.add(r.id);
        hits.push({ ...card, tuKhoa: [...card.tuKhoa], verifiedNumbers: [...card.verifiedNumbers], score: r.score });
      }
    };
    if (q.andExpr) addRows(runMatch(q.andExpr, cap));
    if (hits.length < cap && q.docScopedExpr) addRows(runMatch(q.docScopedExpr, cap));
    if (hits.length < cap && q.docExactExpr) addRows(runMatch(q.docExactExpr, cap));
    if (hits.length < cap && q.docBaseExpr) addRows(runMatch(q.docBaseExpr, cap));
    if (hits.length < cap) addRows(runMatch(q.orExpr, cap * 2));
    return hits;
  }

  function formatContext(hits, { maxChars = 900 } = {}) {
    if (!Array.isArray(hits) || !hits.length || maxChars <= 0) return '';
    const cap = Math.max(1, Math.trunc(maxChars));
    const lines = [];
    let used = 0;
    for (const h of hits) {
      const line = `- [${h.chuDe}] ${h.tieuDe}: ${h.noiDung}`;
      const sep = lines.length ? 1 : 0;
      if (used + sep + line.length <= cap) {
        lines.push(line);
        used += sep + line.length;
      } else {
        if (!lines.length) return cap <= 1 ? line.slice(0, cap) : `${line.slice(0, cap - 1).trimEnd()}…`;
        break;
      }
    }
    return lines.join('\n');
  }

  function allVerifiedNumbers() {
    const all = basePackageNumbers();
    for (const c of validCards) for (const n of c.verifiedNumbers) all.add(n);
    return [...all].sort((a, b) => a - b);
  }

  function close() { if (!closed) { closed = true; db.close(); } }
  return { count: validCards.length, topics, search, formatContext, allVerifiedNumbers, close };
}
