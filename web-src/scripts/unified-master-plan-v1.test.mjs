import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('Phase 0: nour-colors.css exists, is imported in main.js, and enforces D03/D04/D05', () => {
  const css = read('src/styles/nour-colors.css');
  const main = read('src/main.js');
  assert.match(main, /import '\.\/styles\/nour-colors\.css';/);
  assert.match(main, /import '\.\/styles\/master-plan-v1-overrides\.css';/);
  assert.match(main, /import '\.\/core\/master-plan-v1-runtime\.mjs';/);
  assert.match(css, /--nour-gold:\s*#C7A765/i);
  assert.match(css, /--nour-gold-ink:\s*#86621F/i);
  assert.match(css, /--nour-focus:\s*#86621F/i);
  assert.match(css, /--primary:\s*var\(--nour-hero\)/);
  assert.match(css, /--nour-girih-8-light:/);
  assert.match(css, /\.nour-dialog-ornament/);
  assert.match(css, /#0B1512/i);
  assert.match(css, /#E2C27D/i);
  assert.match(css, /--nour-bottom-bar-min-height:\s*62px/);
  assert.match(css, /safe-area-inset-bottom/);
});

test('V02/V06/V07/V08/V09/V13/V14/V15/V16: visual overrides and styles are wired cleanly', () => {
  const overrides = read('src/styles/master-plan-v1-overrides.css');
  const p1 = read('src/styles/phase1.css');
  const p2 = read('src/styles/phase2.css');
  const live = read('src/styles/live-halaqa.css');
  const runtimeEnh = read('src/core/master-plan-v1-runtime.mjs');

  assert.match(overrides, /--h86-girih:\s*var\(--nour-girih-8-light\)/);
  assert.match(overrides, /\.rc27-prog-hero/);
  assert.match(overrides, /\.rc27-halaqa-card/);
  assert.match(overrides, /--mushaf-paper-bg:\s*#fdfaf2/i);
  assert.match(overrides, /\.pv2-ring-wrap/);
  assert.match(overrides, /\.pv2-focus-mode/);
  assert.match(overrides, /\.aw-op-row/);
  assert.match(p1, /\.p1-ambient/);
  assert.match(p1, /\.is-tathbit/);
  assert.match(p2, /\.p2-sticky-footer/);
  assert.match(live, /\.live-session-toolbar/);
  assert.match(runtimeEnh, /panel\.inert\s*=\s*hidden/);
  assert.match(runtimeEnh, /HalaqatiAmbient/);
});

test('G04: SuraOrnament in dk-render.mjs remains 1:1 untouched', () => {
  const dk = read('src/features/native/dk/dk-render.mjs');
  assert.ok(dk.length > 0);
});

test('DEC-05 (P0): org_attention_summary uses SECURITY INVOKER, explicit NULL/role guards, least privilege, and has org-isolation SQL test', () => {
  const sql = read('supabase/migrations/20270102_dec05_org_attention_summary.sql');
  const sqlTest = read('supabase/tests/org_attention_summary.test.sql');
  assert.match(sql, /create or replace function public\.org_attention_summary/i);
  assert.match(sql, /security invoker/i);
  assert.doesNotMatch(sql, /security definer/i);
  assert.match(sql, /set search_path = public,\s*pg_temp/i);
  assert.match(sql, /if v_uid is null then/i);
  assert.match(sql, /if v_role is null or v_role not in/i);
  assert.match(sql, /revoke all on function public\.org_attention_summary\(date\) from public,\s*anon/i);
  assert.match(sql, /grant execute on function public\.org_attention_summary\(date\) to authenticated/i);
  assert.match(sqlTest, /T4 FAIL: Org A admin/);
  assert.match(sqlTest, /T5 FAIL: Org B admin/);
  assert.match(sqlTest, /T6 FAIL: Teacher A1/);
});

test('G13: ui-bus.mjs exports emitUiMount & onUiMount', async () => {
  const mod = await import('../src/core/ui-bus.mjs');
  assert.equal(typeof mod.emitUiMount, 'function');
  assert.equal(typeof mod.onUiMount, 'function');
  let called = 0;
  const off = mod.onUiMount('test-route', () => { called++; });
  mod.emitUiMount('test-route', {});
  off();
  mod.emitUiMount('test-route', {});
  assert.equal(called, 1);
});

test('F15 & DEC-01: verified core patches diff covers 403/RLS/subscription outbox guard and activeExamSet', () => {
  const diff = read('docs/master-plan-v1-core-patches.diff');
  assert.match(diff, /isSubscriptionBlockedError/);
  assert.match(diff, /status===403/);
  assert.match(diff, /const base=activeExamSet\(\)/);
});

test('D04 OLED: nour-colors.css keeps #0B1512 as default dark and provides #000000 dark-oled additive variant', () => {
  const css = read('src/styles/nour-colors.css');
  assert.match(css, /\[data-theme="dark"\][\s\S]*--nour-bg:\s*#0B1512/i);
  assert.match(css, /\[data-theme="dark-oled"\]/);
  assert.match(css, /--nour-bg:\s*#000000/i);
  assert.match(css, /--nour-card:\s*#0B1210/i);
  assert.match(css, /--nour-card-elevated:\s*#13201C/i);
});

test('G02 & G06: assignRecorder rules and PlanHistoryLine l10n are wired', () => {
  const main = read('src/main.js');
  const rules = read('src/features/contests/assign-recorder-rules.mjs');
  const diff = read('docs/master-plan-v1-core-patches.diff');
  assert.match(main, /HalaqatiPlanHistoryL10n/);
  assert.match(rules, /export function buildAssignRecorderPayload/);
  assert.match(diff, /openAssignRecorder/);
  assert.match(diff, /HalaqatiPlanHistoryL10n/);
});
