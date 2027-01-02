import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { makeTilawahV2, addTilawahMarks, toggleTilawahCorrection, normalizeHomeworkDone } from '../src/features/native/tilawah-editor.mjs';
import { scoreTilawahV2 } from '../src/features/native/tilawah-v2.mjs';

const revision='11111111-1111-4111-8111-111111111111';
const input={makharij:5,tajweed:5,waqf_ibtida:5,ward_reviewed:true,manual_jali_words:0,manual_jali_letters:0,manual_jali_harakat:0,manual_issue_keys:[],marks:[]};

test('new score uses correct version and explicit reviewed boolean',()=>{assert.equal(makeTilawahV2(input,null,revision).overall_score,100);assert.throws(()=>makeTilawahV2({...input,ward_reviewed:null},null,revision));});
test('repeated mark keeps category, counts correction historically, preserves unknown fields',()=>{let marks=addTilawahMarks([],['2:1:1','2:1:1'],2,'word');marks=addTilawahMarks(marks,['2:1:1'],2,'word');marks=addTilawahMarks(marks,['2:1:1'],2,'madd');marks=toggleTilawahCorrection(marks,'2:1:1:word');const a=makeTilawahV2({...input,marks},{version:2,revision:'old',future:{x:1}},revision);assert.equal(a.jali_words,2);assert.equal(a.lahn_khafi,1);assert.equal(a.overall_score,84);assert.equal(a.base_revision,'old');assert.deepEqual(a.future,{x:1});assert.deepEqual(a.issue_keys,['madd']);});
test('legacy record cannot convert and unrecognized mark survives',()=>{assert.throws(()=>makeTilawahV2(input,{version:1},revision));const unknown={category:'future',extra:42};assert.deepEqual(makeTilawahV2({...input,marks:[unknown]},null,revision).marks,[unknown]);});

// Load computeRecitationV7 / decorateRecForOffline from core/runtime.js
function loadCoreScoring(initialWindow = {}) {
  const core = fs.readFileSync(new URL('../src/core/runtime.js', import.meta.url), 'utf8');
  const start = core.indexOf('function recitationLineCountV6');
  const end = core.indexOf('function saveReportOffline', start);
  assert.ok(start >= 0 && end > start, 'core scoring block missing');
  const ctx = { Math, Number, Set, Array, String, Object, JSON, console, window: { ...initialWindow } };
  vm.runInNewContext(core.slice(start, end), ctx);
  return ctx;
}

// Load guardian helpers from features/guardian/runtime.js
function loadGuardianHelpers() {
  const src = fs.readFileSync(new URL('../src/features/guardian/runtime.js', import.meta.url), 'utf8');
  const ctx = {
    Math, Number, Set, Array, String, Object, Date, Error, Promise, RegExp, console,
    state: { profile: { role: 'guardian' }, user: { id: 'g1' }, students: [], guardianDashboards: {}, networkVerified: true },
    navigator: { onLine: true },
    window: {},
    monthStart: () => '2027-01-01',
    monthEnd: () => '2027-01-31',
    today: () => '2027-01-02',
    esc: (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  };
  vm.runInNewContext(src, ctx);
  return ctx.window;
}

test('R01-R05: computeRecitationV7 applies custom rules, failCap=passMark-0.1, overLimitPage, and pages<=0->not_rated', () => {
  const ctx = loadCoreScoring();
  const c = ctx.computeRecitationV7;
  const custom = {
    maxMistakesPerPage: 2,
    maxPromptsPerPage: 3,
    mistakePenalty: 10,
    promptPenalty: 2.5,
    passMark: 75,
    veryGoodMark: 85,
    excellent: 95,
  };

  // R01: custom penalties & thresholds
  const r1 = c(1, 1, 0, custom);
  assert.equal(r1.safety_percentage, 90);
  assert.equal(r1.evaluation, 'very_good');

  // R02: custom allowance allows 2 mistakes on 1 page
  const r2 = c(1, 2, 0, custom);
  assert.equal(r2.safety_percentage, 80);
  assert.equal(r2.evaluation, 'good');

  // R03: exceeding custom allowance caps at failCap = passMark - 0.1 = 74.9
  const r3 = c(1, 3, 0, custom);
  assert.equal(r3.safety_percentage, 70);
  assert.equal(r3.evaluation, 'repeat');
  const r3b = c({ pages_count: 2, mistakes: 0, prompts: 7 }, undefined, undefined, custom);
  assert.equal(r3b.safety_percentage, 74.9);
  assert.equal(r3b.evaluation, 'repeat');

  // R04: overLimitPage flag forces repeat and caps at failCap
  const r4 = c({ pages_count: 5, mistakes: 0, prompts: 1, overLimitPage: true }, undefined, undefined, custom);
  assert.equal(r4.safety_percentage, 74.9);
  assert.equal(r4.evaluation, 'repeat');

  // R05: pages <= 0 always returns 0 and not_rated (never 100 or excellent)
  for (const badPages of [0, -1, NaN]) {
    const r5 = c({ pages_count: badPages, mistakes: 0, prompts: 0 }, undefined, undefined, custom);
    assert.equal(r5.safety_percentage, 0);
    assert.equal(r5.evaluation, 'not_rated');
    assert.notEqual(r5.safety_percentage, 100);
  }
});

test('T04-T06: window.HalaqatiTeacherRules fallback, snapshot precedence (DEC-01), and _preserveScore', () => {
  const newRules = { recitation: { mistake_penalty: 10, prompt_penalty: 2, pass_mark: 60, very_good_mark: 75, excellent_mark: 85 } };
  const ctx = loadCoreScoring({ HalaqatiTeacherRules: newRules });

  // T04: primitive 3-arg call (like sessions/runtime.js) picks up window.HalaqatiTeacherRules
  const live = ctx.computeRecitationV7(1, 1, 0);
  assert.equal(live.safety_percentage, 90);
  assert.equal(live.evaluation, 'excellent');

  // T05: record with grading_rules_snapshot uses snapshot, NOT changed global teacher rules
  const oldSnap = { max_mistakes_per_page: 1, max_prompts_per_page: 2, mistake_penalty: 20, prompt_penalty: 5, pass_mark: 70, very_good_mark: 80, excellent_mark: 90 };
  const recWithSnap = { pages_count: 1, mistakes: 1, prompts: 0, selection_data: { grading_rules_snapshot: oldSnap } };
  const scoredSnap = ctx.decorateRecForOffline(recWithSnap);
  assert.equal(scoredSnap.safety_percentage, 80);
  assert.equal(scoredSnap.evaluation, 'very_good');

  // T06: _preserveScore leaves historical record score/eval untouched
  const legacyUntouched = { pages_count: 1, mistakes: 1, prompts: 0, safety_percentage: 80, evaluation: 'very_good', points: 0.75, scoring_version: 'V7', _preserveScore: true };
  const preserved = ctx.decorateRecForOffline(legacyUntouched);
  assert.equal(preserved.safety_percentage, 80);
  assert.equal(preserved.evaluation, 'very_good');
  assert.equal(preserved.points, 0.75);
  assert.equal(Object.hasOwn(preserved, '_preserveScore'), false);
});

test('E01: Tilawah V2 score stays 92% for all 5/5 + ward_reviewed=true + majorErrors=1', () => {
  assert.equal(scoreTilawahV2({ makharij: 5, tajweed: 5, waqf_ibtida: 5, ward_reviewed: true }, 1), 92);
  const marks = addTilawahMarks([], ['1:1:1'], 1, 'word');
  for (const hw of [null, true, false]) {
    const a = makeTilawahV2({ ...input, marks, homework_done: hw }, null, revision);
    assert.equal(a.overall_score, 92);
    assert.equal(a.homework_done, hw);
  }
});

test('R12: homework_done round-trips null/true/false distinctly with zero score impact', () => {
  assert.equal(normalizeHomeworkDone(true), true);
  assert.equal(normalizeHomeworkDone(false), false);
  assert.equal(normalizeHomeworkDone(null), null);
  assert.equal(normalizeHomeworkDone('true'), null);
  assert.equal(normalizeHomeworkDone(undefined), null);

  const aDefault = makeTilawahV2({ ...input }, null, revision);
  assert.equal(aDefault.homework_done, null);
  assert.equal(aDefault.overall_score, 100);

  const aTrue = makeTilawahV2({ ...input, homework_done: true }, aDefault, '22222222-2222-4222-8222-222222222222');
  assert.equal(aTrue.homework_done, true);
  assert.equal(aTrue.overall_score, 100);

  // Omitting homework_done on edit preserves previous boolean value
  const aPreserved = makeTilawahV2({ ...input }, aTrue, '33333333-3333-4333-8333-333333333333');
  assert.equal(aPreserved.homework_done, true);
  assert.equal(aPreserved.overall_score, 100);

  // Setting false explicitly updates cleanly
  const aFalse = makeTilawahV2({ ...input, homework_done: false }, aPreserved, '44444444-4444-4444-8444-444444444444');
  assert.equal(aFalse.homework_done, false);
  assert.equal(aFalse.overall_score, 100);

  // Explicit null clears back to null
  const aCleared = makeTilawahV2({ ...input, homework_done: null }, aFalse, '55555555-5555-4555-8555-555555555555');
  assert.equal(aCleared.homework_done, null);
  assert.equal(aCleared.overall_score, 100);
});

test('T22: guardian v13 overview fallback to v12, homework_done badge, month bounds, and child-switch race guard', async () => {
  const G = loadGuardianHelpers();

  // Month bounds & shifting (leap year & year boundary)
  assert.deepEqual({ ...G.halaqatiMonthBounds('2024-02') }, { month: '2024-02', from: '2024-02-01', to: '2024-02-29' });
  assert.deepEqual({ ...G.halaqatiMonthBounds('2027-02') }, { month: '2027-02', from: '2027-02-01', to: '2027-02-28' });
  assert.equal(G.halaqatiShiftMonth('2027-01', -1), '2026-12');
  assert.equal(G.halaqatiShiftMonth('2026-12', 1), '2027-01');

  // v13 success
  const calls13 = [];
  const res13 = await G.halaqatiLoadGuardianActivityOverview('s1', 'h1', '2027-01-02', {
    rpc: async (name) => {
      calls13.push(name);
      return { data: { tilawah_summary: [{ date: '2027-01-01', quality: 92, major: 1, minor: 0, ward_reviewed: true, homework_done: true }] }, error: null };
    },
  });
  assert.deepEqual(calls13, ['rc_guardian_activity_overview_v13']);
  assert.equal(res13.version, 'v13');
  assert.equal(res13.data.tilawah_summary[0].homework_done, true);

  // v13 missing -> falls back cleanly to v12
  const callsFallback = [];
  const res12 = await G.halaqatiLoadGuardianActivityOverview('s1', 'h1', '2027-01-02', {
    rpc: async (name) => {
      callsFallback.push(name);
      if (name === 'rc_guardian_activity_overview_v13') return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
      return { data: { ok: true }, error: null };
    },
  });
  assert.deepEqual(callsFallback, ['rc_guardian_activity_overview_v13', 'rc_guardian_activity_overview_v12']);
  assert.equal(res12.version, 'v12');
  assert.deepEqual({ ...res12.data }, { ok: true });

  // homework_done badge rendering: true / false / null (hidden)
  const html = G.halaqatiRenderTilawahSummary([
    { date: '2027-01-01', quality: 92, major: 1, homework_done: true },
    { date: '2027-01-02', quality: 84, major: 2, homework_done: false },
    { date: '2027-01-03', quality: 100, major: 0, homework_done: null },
  ]);
  assert.ok(html.includes('الواجب النظري: أُنجز'));
  assert.ok(html.includes('الواجب النظري: لم يُنجز'));
  assert.equal((html.match(/الواجب النظري:/g) || []).length, 2);

  // Child-switch race guard invalidates stale request when a newer request starts
  const guard = G.halaqatiCreateRaceGuard();
  const childA = guard.next();
  const childB = guard.next();
  assert.equal(childA(), false);
  assert.equal(childB(), true);
  guard.reset();
  assert.equal(childB(), false);
});
