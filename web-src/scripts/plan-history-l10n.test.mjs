import test from 'node:test';
import assert from 'node:assert/strict';
import {
  localizePlanType,
  localizePlanStatus,
  localizePlanAction,
  formatPlanMonthAr,
  formatPlanHistoryTransition,
  formatPlanHistoryLine,
} from '../src/features/plans/plan-history-l10n.mjs';

test('G06: localizePlanType maps all known plan/activity keys and never leaks unknown English tokens', () => {
  assert.equal(localizePlanType('hifz'), 'حفظ');
  assert.equal(localizePlanType('new_hifz'), 'حفظ جديد');
  assert.equal(localizePlanType('review'), 'مراجعة');
  assert.equal(localizePlanType('review_near'), 'مراجعة قريبة');
  assert.equal(localizePlanType('review_far'), 'تثبيت');
  assert.equal(localizePlanType('sard'), 'سرد');
  assert.equal(localizePlanType('tathbit'), 'تثبيت');
  assert.equal(localizePlanType('unknown_type'), 'خطة');
  assert.equal(localizePlanType(''), 'خطة');
});

test('G06: localizePlanStatus maps lifecycle/membership statuses safely', () => {
  assert.equal(localizePlanStatus('active'), 'فعالة');
  assert.equal(localizePlanStatus('paused'), 'موقفة');
  assert.equal(localizePlanStatus('completed'), 'مكتملة');
  assert.equal(localizePlanStatus('archived'), 'مؤرشفة');
  assert.equal(localizePlanStatus('withdrawn'), 'منسحب');
  assert.equal(localizePlanStatus('something_new'), 'غير محدد');
});

test('G06: localizePlanAction and transitions render crisp Arabic', () => {
  assert.equal(localizePlanAction('auto_extension'), 'تمديد تلقائي');
  assert.equal(localizePlanAction('phase_transition'), 'انتقال بين مراحل');
  assert.equal(localizePlanAction('range_rebased'), 'إعادة ضبط النطاق');
  assert.equal(formatPlanHistoryTransition('active', 'paused'), 'فعالة ← موقفة');
  assert.equal(formatPlanHistoryTransition('', 'archived'), 'مؤرشفة');
});

test('G06: formatPlanMonthAr formats ISO months in Arabic', () => {
  assert.equal(formatPlanMonthAr('2026-11-01'), 'نوفمبر 2026');
  assert.equal(formatPlanMonthAr('2027/01'), 'يناير 2027');
  assert.equal(formatPlanMonthAr('invalid'), 'شهر سابق');
  assert.equal(formatPlanMonthAr('2027-13'), 'شهر سابق');
});

test('G06: formatPlanHistoryLine localizes review/sard/tathbit archive rows without English leakage', () => {
  const line = formatPlanHistoryLine({
    period_month: '2026-11-01',
    plan_type: 'review',
    target_pages: 20,
    done_pages: 20,
    sard_target_pages: 25,
    sard_done_pages: 25,
    quality: 94.5,
  });
  assert.equal(line.monthLabel, 'نوفمبر 2026');
  assert.equal(line.typeLabel, 'مراجعة');
  assert.equal(line.title, 'خطة مراجعة');
  assert.equal(line.statusLabel, 'مكتملة');
  assert.equal(line.progressLabel, 'مراجعة: 20 / 20 ص · 100٪');
  assert.equal(line.sardLabel, 'السرد: 25 / 25 ص');
  assert.equal(line.qualityLabel, '94.5٪');
  assert.doesNotMatch(JSON.stringify(line), /\b(review|hifz|sard|tathbit|active|paused|archived|completed)\b/i);
});
