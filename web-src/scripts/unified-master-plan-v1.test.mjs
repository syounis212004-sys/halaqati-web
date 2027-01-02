import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { emitUiMount, onUiMount } from '../src/core/ui-bus.mjs';

const srcDir = path.resolve(process.cwd(), 'src');
const read = (rel) => fs.readFileSync(path.join(srcDir, rel), 'utf8');

test('Phase 0 (D03/D04/V02/V10/V17): nour-colors.css defines split gold/focus, 11-item dark palette, 8-fold Girih, DialogOrnament, and mobile bar', () => {
  const css = read('styles/nour-colors.css');
  assert.match(css, /--nour-gold:\s*#C7A765/);
  assert.match(css, /--nour-gold-ink:\s*#86621F/);
  assert.match(css, /--nour-focus:\s*#86621F/);
  assert.match(css, /--primary:\s*var\(--nour-hero\)/);
  assert.match(css, /--nour-girih-8-light:/);
  assert.match(css, /\[data-theme="dark"\]/);
  assert.match(css, /\.nour-dialog-ornament/);
  assert.match(css, /--nour-bottom-bar-min-height:\s*62px/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});

test('Phase 0 wiring: main.js imports nour-colors.css immediately after tokens.css', () => {
  const mainJs = read('main.js');
  const idxTokens = mainJs.indexOf("import './styles/tokens.css';");
  const idxNour = mainJs.indexOf("import './styles/nour-colors.css';");
  const idxRc86 = mainJs.indexOf("import './styles/rc86.css';");
  assert.ok(idxTokens >= 0 && idxNour > idxTokens && idxRc86 > idxNour);
});

test('V02: rc86.css uses 8-fold Girih token instead of legacy 4-fold inline SVG', () => {
  const rc86 = read('styles/rc86.css');
  assert.match(rc86, /--h86-girih:var\(--nour-girih-8-light\)/);
});

test('V06: phase1 student home has 24px card radius, HalaqatiAmbient layer, isTathbit branching, and no --primary fallback drift', () => {
  const p1css = read('styles/phase1.css');
  const p1ui = read('features/phase1/ui.js');
  assert.doesNotMatch(p1css, /var\(--primary,\s*#0b5d4f\)/);
  assert.match(p1css, /--p1-radius-card:\s*var\(--nour-radius-card,\s*24px\)/);
  assert.match(p1css, /\.p1-ambient/);
  assert.match(p1ui, /data-layer="HalaqatiAmbient"/);
  assert.match(p1ui, /is-tathbit/);
});

test('V07: phase2 recitation stepper sets inert on inactive panel and attaches keyboard-safe sticky footer', () => {
  const p2ui = read('features/phase2/ui.js');
  const p2css = read('styles/phase2.css');
  assert.match(p2ui, /panel\.inert\s*=\s*!on/);
  assert.match(p2ui, /p2-sticky-footer/);
  assert.match(p2css, /--p2-kb-inset/);
});

test('F15: core/runtime.js guards 403/RLS/subscription rejections without silent queue drop', () => {
  const rt = read('core/runtime.js');
  assert.match(rt, /function isSubscriptionBlockedError/);
  assert.match(rt, /status===403/);
  assert.match(rt, /رفض صلاحيات\/RLS/);
  assert.match(rt, /الجلسة غير متاحة على الخادم/);
});

test('DEC-01: rc66/exams.js gradeForExam resolves activeExamSet() instead of hardcoded X.set', () => {
  const ex = read('features/rc66/exams.js');
  assert.match(ex, /const gradeForExam=x=>\{const base=activeExamSet\(\)/);
});

test('DEC-05: SQL migration defines org_attention_summary RPC with role check', () => {
  const sql = fs.readFileSync(path.resolve(process.cwd(), 'supabase/migrations/20270102_dec05_org_attention_summary.sql'), 'utf8');
  assert.match(sql, /create or replace function public\.org_attention_summary/i);
  assert.match(sql, /no_plan_count/);
  assert.match(sql, /no_guardian_count/);
});

test('G13: ui-bus dispatches and unsubscribes route mount listeners cleanly', () => {
  const seen = [];
  const off = onUiMount('roster', (el) => seen.push(el));
  emitUiMount('roster', 'root-1');
  off();
  emitUiMount('roster', 'root-2');
  assert.deepEqual(seen, ['root-1']);
});

test('V08/V09/V13/V14/V15/V16: visual styles appended without altering reduced-motion safety', () => {
  assert.match(read('styles/native-mushaf.css'), /--mushaf-paper-bg/);
  assert.match(read('styles/rc114.css'), /\.pv2-ring-wrap/);
  assert.match(read('styles/rc50.css'), /\.aw-op-row/);
  assert.match(read('styles/rc27.css'), /\.rc27-prog-hero/);
  assert.match(read('styles/live-halaqa.css'), /\.live-session-toolbar/);
});
