import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const adminPath = path.resolve(__dirname, '../src/features/rc50/admin.js');
const donorPath = path.resolve(__dirname, '../src/features/rc50/donor.js');
const adminSrc = fs.readFileSync(adminPath, 'utf8');
const donorSrc = fs.readFileSync(donorPath, 'utf8');

function createHarness(rpcHandler) {
  const calls = [];
  const sheets = [];
  const toasts = [];
  const els = new Map();
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pages = {};
  const R = {
    pages,
    cache: {},
    e: esc,
    rpc: async (name, args) => {
      calls.push({ name, args });
      return rpcHandler ? rpcHandler(name, args) : null;
    },
    monthLabel: m => String(m || ''),
    num: v => String(Number(v) || 0),
    score: v => `${v} / 100`,
    pct: v => `${v}%`,
    medal: r => `#${r}`,
    amount: (a, c) => `${a || ''} ${c || ''}`.trim(),
    seg: (items, cur, fn) => `<div class="seg" data-cur="${cur}" data-fn="${fn}">${items.map(([v, l]) => `<button data-v="${v}">${esc(l)}</button>`).join('')}</div>`,
    pills: (items, cur, fn) => `<div class="pills" data-cur="${cur}" data-fn="${fn}">${items.map(([v, l]) => `<button data-v="${v}">${esc(l)}</button>`).join('')}</div>`,
    monthPicker: (keys, cur) => `<div class="mp" data-cur="${cur}">${keys.join(',')}</div>`,
    card: inner => `<section class="dn-card">${inner}</section>`,
    tile: (l, v) => `<div>${esc(l)}:${esc(v)}</div>`,
    bar: (l, v) => `<div>${esc(l)}:${esc(v)}</div>`,
    empty: t => `<div class="dn-empty">${esc(t)}</div>`,
    btn: (l, fn, kind, disabled) => `<button data-fn="${esc(fn)}" data-kind="${kind || ''}"${disabled ? ' disabled' : ''}>${esc(l)}</button>`,
    sheet: (id, title, body, footer) => { sheets.push({ id, title, body, footer }); },
    closeSheet: id => { sheets.push({ id, closed: true }); },
    toast: msg => { toasts.push(msg); },
    cached: async (_k, _ttl, fn) => fn(),
    bust: () => {},
    page: (id, def) => { pages[id] = def; }
  };
  const ctx = {
    window: { RC50: R, NX: { confirm: () => {} } },
    state: { profile: { role: 'admin', full_name: 'مدير الاختبار' }, halaqas: [] },
    document: {
      getElementById: id => els.get(id) || null,
      querySelectorAll: () => []
    },
    render: async () => {},
    go: () => {},
    setTimeout: fn => { fn(); return 0; },
    clearTimeout: () => {},
    Date, Math, Number, String, Array, Object, Boolean, RegExp, JSON, Promise, console, encodeURIComponent
  };
  vm.createContext(ctx);
  vm.runInContext(adminSrc, ctx, { filename: 'admin.js' });
  vm.runInContext(donorSrc, ctx, { filename: 'donor.js' });
  return { R, calls, sheets, toasts, els, ctx };
}

test('no private schema calls or native prompt/confirm dialogs in rc50 admin/donor', () => {
  for (const [name, src] of [['admin.js', adminSrc], ['donor.js', donorSrc]]) {
    assert.ok(!src.includes('halaqati_awards_private'), `${name} must not call private schema`);
    assert.ok(!/\bwindow\.prompt\b/.test(src), `${name} must not use window.prompt`);
    assert.ok(!/\bwindow\.confirm\b/.test(src), `${name} must not use window.confirm`);
  }
});

test('helpers: tracksForType, countMissing, reasonOk, awErr translations', () => {
  const { R } = createHarness();
  const h = R.awV2Helpers;
  assert.deepEqual(Array.from(h.tracksForType('regular'), t => t[0]), ['general_hifz', 'tathbit', 'attendance', 'behavior', 'improvement']);
  assert.deepEqual(Array.from(h.tracksForType('program'), t => t[0]), ['program', 'attendance', 'behavior', 'improvement']);

  assert.equal(h.countMissing([
    { grade: { state: 'incomplete', missing: ['exam'] } },
    { grade: { state: 'excluded', missing: ['exam'] } },
    { grade: { state: 'eligible', missing: [] } }
  ]), 1);

  assert.equal(h.reasonOk('  '), false);
  assert.equal(h.reasonOk('ab'), false);
  assert.equal(h.reasonOk('abc'), true);
  assert.equal(h.reasonOk('a'.repeat(1000)), true);
  assert.equal(h.reasonOk('a'.repeat(1001)), false);

  for (const [raw, expectedPart] of [
    ['current month is preliminary', 'أولي'],
    ['results changed; reload', 'تغيّرت النتائج'],
    ['archive changed; recompute draft', 'الأرشيف'],
    ['legacy approved month preserved', 'RC46'],
    ['invalid review', 'غير صالحة'],
    ['not allowed', 'صلاحية'],
    ['reopen approved scope first', 'أعد فتحه'],
    ['reviewed scopes changed; reload', 'النطاقات المسودة']
  ]) {
    assert.ok(h.awErr(new Error(raw)).includes(expectedPart), `Expected translation for "${raw}"`);
  }
});

test('admin awards defaults to V2, renders draft + missing + exceptional approve, and keeps RC46 mode', async () => {
  const { R, calls, sheets, els } = createHarness(async (name, args) => {
    if (name === 'rc_awards_v2_context') return [{ id: 'h1', name: 'حلقة النور', type: 'regular', role: 'admin' }];
    if (name === 'rc_awards_v2_snapshot') {
      return {
        month: args.p_month,
        halaqa_id: args.p_halaqa,
        track: args.p_track,
        status: 'draft',
        run_id: 42,
        needs_recompute: false,
        rows: [
          { student_id: 's1', name: 'أحمد', category_id: 'c1', category_name: 'المستوى 1', rank: 1, winner: true, grade: { score: 95, state: 'eligible', missing: [], unmet: [] }, metrics: { attendance: 100 } },
          { student_id: 's2', name: 'سالم', category_id: 'c1', category_name: 'المستوى 1', rank: null, winner: false, grade: { score: null, state: 'incomplete', missing: ['exam'], unmet: [] }, metrics: {} }
        ]
      };
    }
    if (name === 'rc_awards_v2_review') return { status: 'approved' };
    if (name === 'rc_awards_v2_month_review') {
      return args.p_expected == null
        ? { month: args.p_month, scopes: [{ id: 42, halaqa_id: 'h1', halaqa_name: 'حلقة النور', track: 'general_hifz', missing: 1 }] }
        : { month: args.p_month, approved: 1 };
    }
    if (name === 'rc46_award_months') return [];
    return null;
  });

  R.aw.v2Month = '2026-11';
  const html = await R.pages.awards.render();
  assert.ok(html.includes('التكريم الشهري V2'));
  assert.ok(html.includes('التكريم السابق (RC46)'));
  assert.ok(html.includes('رقم التشغيل: #42'));
  assert.ok(html.includes('بيانات ناقصة: 1'));
  assert.ok(html.includes('اعتماد استثنائي بسبب'));
  assert.ok(calls.some(c => c.name === 'rc_awards_v2_context'));
  assert.ok(calls.some(c => c.name === 'rc_awards_v2_snapshot' && c.args.p_month === '2026-11-01' && c.args.p_track === 'general_hifz'));

  // Trigger exceptional approve modal and submit valid reason
  R.awV2Approve();
  const approveSheet = sheets.find(s => s.id === 'awV2Approve');
  assert.ok(approveSheet && approveSheet.body.includes('تحذير'));
  els.set('awV2ApproveReason', { value: 'اعتماد استثنائي موثق للجنة', focus: () => {} });
  els.set('awV2ApproveOk', { disabled: false, classList: { add: () => {}, remove: () => {} }, setAttribute: () => {} });
  els.set('awV2ApproveErr', { hidden: true, textContent: '' });
  await R.awV2ReasonSubmit('awV2Approve');
  const revCall = calls.find(c => c.name === 'rc_awards_v2_review');
  assert.deepEqual({ ...revCall.args }, {
    p_month: '2026-11-01',
    p_halaqa: 'h1',
    p_track: 'general_hifz',
    p_expected: 42,
    p_action: 'approve',
    p_student: null,
    p_reason: 'اعتماد استثنائي موثق للجنة'
  });

  // Trigger row exclude action
  R.awV2RowAction(0, 'exclude');
  els.set('awV2RowActReason', { value: 'استبعاد لمراجعة التقييم', focus: () => {} });
  els.set('awV2RowActOk', { disabled: false, classList: { add: () => {}, remove: () => {} }, setAttribute: () => {} });
  els.set('awV2RowActErr', { hidden: true, textContent: '' });
  await R.awV2ReasonSubmit('awV2RowAct');
  const exCall = calls.find(c => c.name === 'rc_awards_v2_review' && c.args.p_action === 'exclude');
  assert.equal(exCall.args.p_student, 's1');
  assert.equal(exCall.args.p_expected, 42);

  // Trigger month preview & batch approve
  await R.awV2MonthPreview();
  const mSheet = sheets.find(s => s.id === 'awV2MonthOk');
  assert.ok(mSheet && mSheet.body.includes('حلقة النور'));
  els.set('awV2MonthOkReason', { value: 'اعتماد جماعي للشهر المغلق', focus: () => {} });
  els.set('awV2MonthOkOk', { disabled: false, classList: { add: () => {}, remove: () => {} }, setAttribute: () => {} });
  els.set('awV2MonthOkErr', { hidden: true, textContent: '' });
  await R.awV2ReasonSubmit('awV2MonthOk');
  const batchCall = calls.find(c => c.name === 'rc_awards_v2_month_review' && Array.isArray(c.args.p_expected));
  assert.deepEqual(Array.from(batchCall.args.p_expected), [42]);
  assert.equal(batchCall.args.p_reason, 'اعتماد جماعي للشهر المغلق');

  // Switch to RC46 fallback
  R.awMode('rc46');
  const rc46Html = await R.pages.awards.render();
  assert.ok(rc46Html.includes('التكريم السابق (RC46)'));
  assert.ok(calls.some(c => c.name === 'rc46_award_months'));
});

test('approved scope compute requires reopen reason via rc_awards_v2_compute', async () => {
  const { R, calls, sheets, els } = createHarness(async name => {
    if (name === 'rc_awards_v2_context') return [{ id: 'h1', name: 'برنامج الصيف', type: 'program', role: 'admin' }];
    if (name === 'rc_awards_v2_snapshot') return { month: '2026-11-01', halaqa_id: 'h1', track: 'program', status: 'approved', run_id: 99, rows: [] };
    if (name === 'rc_awards_v2_compute') return { status: 'draft', run_id: 100 };
    return null;
  });
  R.aw.v2Month = '2026-11';
  await R.pages.awards.render();
  await R.awV2Compute();
  const reopenSheet = sheets.find(s => s.id === 'awV2Reopen');
  assert.ok(reopenSheet, 'expected reopen modal for approved scope');
  els.set('awV2ReopenReason', { value: 'تصحيح رصد الحضور بعد المراجعة', focus: () => {} });
  els.set('awV2ReopenOk', { disabled: false, classList: { add: () => {}, remove: () => {} }, setAttribute: () => {} });
  els.set('awV2ReopenErr', { hidden: true, textContent: '' });
  await R.awV2ReasonSubmit('awV2Reopen');
  const cCall = calls.find(c => c.name === 'rc_awards_v2_compute');
  assert.deepEqual({ ...cCall.args }, {
    p_month: '2026-11-01',
    p_halaqa: 'h1',
    p_track: 'program',
    p_expected: 99,
    p_reopen_reason: 'تصحيح رصد الحضور بعد المراجعة'
  });
});

test('stale generation guard discards out-of-order snapshot response', async () => {
  let resolveFirst, markStarted;
  const firstStarted = new Promise(res => { markStarted = res; });
  const { R } = createHarness(async (name, args) => {
    if (name === 'rc_awards_v2_context') return [{ id: 'h1', name: 'حلقة 1', type: 'regular', role: 'admin' }];
    if (name === 'rc_awards_v2_snapshot') {
      if (args.p_month === '2026-10-01') {
        markStarted();
        return new Promise(res => { resolveFirst = () => res({ status: 'draft', run_id: 1, rows: [{ student_id: 'old', name: 'قديم', grade: {} }] }); });
      }
      return { status: 'draft', run_id: 2, rows: [{ student_id: 'new', name: 'جديد', grade: {} }] };
    }
    return null;
  });
  R.aw.v2Month = '2026-10';
  const p1 = R.pages.awards.render();
  await firstStarted;
  R.aw.v2Month = '2026-11';
  const html2 = await R.pages.awards.render();
  resolveFirst();
  const html1 = await p1;
  assert.equal(html1, '');
  assert.ok(html2.includes('جديد'));
  assert.equal(R.aw.v2Snap.run_id, 2);
});

test('donor_awards falls back to V2 approved snapshot when RC46 has no months', async () => {
  const { R, calls } = createHarness(async name => {
    if (name === 'rc46_award_months') return [];
    if (name === 'rc_awards_v2_context') return [{ id: 'h1', name: 'حلقة الإيمان', type: 'regular', role: 'donor' }];
    if (name === 'rc_awards_v2_snapshot') {
      return {
        status: 'approved',
        run_id: 7,
        rows: [{ student_id: 's1', name: 'يوسف', category_name: 'فئة أ', rank: 1, winner: true, grade: { score: 98, state: 'eligible' } }]
      };
    }
    if (name === 'rc83_donor_award_photos') return {};
    return null;
  });
  const html = await R.pages.donor_awards.render();
  assert.ok(html.includes('يوسف'));
  assert.ok(html.includes('المستوى الذهبي'));
  assert.ok(calls.some(c => c.name === 'rc83_donor_award_photos'));
  assert.ok(calls.some(c => c.name === 'rc_awards_v2_snapshot'));
});
