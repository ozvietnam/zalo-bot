import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createWebchatDemoApp } from '../../services/webchat-demo/server.js';

const ROOT = process.cwd();

test('Spec 072: docs/ROADMAP.md gọn <= 80 dòng & <= 8 KB và trỏ lịch sử docs/lich-su/roadmap-2026.md', () => {
  const roadmapPath = path.join(ROOT, 'docs', 'ROADMAP.md');
  const historyPath = path.join(ROOT, 'docs', 'lich-su', 'roadmap-2026.md');
  assert.ok(fs.existsSync(roadmapPath), 'docs/ROADMAP.md phải tồn tại');
  const raw = fs.readFileSync(roadmapPath, 'utf8');
  const bytes = Buffer.byteLength(raw, 'utf8');
  const lines = raw.split(/\r?\n/).length;

  assert.ok(lines <= 80, `docs/ROADMAP.md dài ${lines} dòng (phải <= 80 dòng)`);
  assert.ok(bytes <= 8 * 1024, `docs/ROADMAP.md nặng ${bytes} B (phải <= 8192 B)`);
  assert.match(raw, /lich-su\/roadmap-2026\.md/, 'docs/ROADMAP.md phải dẫn link sang docs/lich-su/roadmap-2026.md');

  assert.ok(fs.existsSync(historyPath), 'docs/lich-su/roadmap-2026.md phải tồn tại');
  const hist = fs.readFileSync(historyPath, 'utf8');
  assert.match(hist, /\|\s*\*\*001\*\*\s*\|/);
  assert.match(hist, /\|\s*\*\*071\*\*\s*\|/);
});

test('Spec 072: tổng token ghi chép nóng <= 10.000 token và .gitignore chặn :memory:', () => {
  const candidates = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'README.md', 'docs/activeContext.md', 'docs/ROADMAP.md', 'HANDOFF.md', 'HANDOFF-LIVE.md'];
  let totalBytes = 0;
  for (const rel of candidates) {
    const fp = path.join(ROOT, rel);
    if (fs.existsSync(fp)) totalBytes += fs.statSync(fp).size;
  }
  const tokensEst = Math.round(totalBytes / 3.5);
  assert.ok(tokensEst <= 10000, `Tổng ghi chép nóng ước tính ${tokensEst} token (phải <= 10000)`);

  const gi = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
  assert.match(gi, /^:memory:\//m, '.gitignore phải chặn thư mục :memory:/');
});

test('Spec 072: createWebchatDemoApp với dataDir=":memory:" không tạo thư mục :memory: trên đĩa', async () => {
  const tmpCwd = fs.mkdtempSync(path.join(os.tmpdir(), 'zb-hygiene-072-'));
  const prevCwd = process.cwd();
  let app = null;
  try {
    process.chdir(tmpCwd);
    app = await createWebchatDemoApp({
      dataDir: ':memory:',
      voiceReplies: 'on',
      env: { NODE_ENV: 'test', GEMINI_API_KEY: 'dummy-key-for-path-check' },
      log: { warn() {}, error() {}, info() {} },
    });
    assert.equal(fs.existsSync(path.join(tmpCwd, ':memory:')), false, 'Không được tạo thư mục :memory: ngoài ổ đĩa khi dataDir=":memory:"');
  } finally {
    await app?.close?.();
    process.chdir(prevCwd);
    fs.rmSync(tmpCwd, { recursive: true, force: true });
  }
});
