import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_REPORT_SECTIONS,
  normalizeReportTemplate,
  escapeCsvCell,
  buildCsvWithBom,
  buildPrintPageCss,
  buildWordDocHtml,
} from '../src/features/phase4/contracts.mjs';
import {
  validatePaymentMethodInput,
  buildUpsertPaymentMethodArgs,
  formatBytesAr,
  summarizeReceiptStats,
} from '../src/features/phase5/contracts.mjs';
import {
  computeOrgAttentionSummary,
  daysUntilIsoDate,
} from '../src/features/phase6/contracts.mjs';
import { isPositionalWordLabel, formatWordRefLabel } from '../src/features/phase3/contracts.mjs';

test('Word Lens detects DigitalKhatt positional aria-label and formats clean ref', () => {
  assert.equal(isPositionalWordLabel('كلمة 2 من الآية 9 من سورة ص'), true);
  assert.equal(isPositionalWordLabel('كلمة ٢ من الآية ٩ من سورة ص'), true);
  assert.equal(isPositionalWordLabel('مَا'), false);
  assert.equal(isPositionalWordLabel('وَٱلْقُرْءَانِ'), false);
  assert.equal(formatWordRefLabel('38:9:2', 'كلمة 2 من الآية 9 من سورة ص'), 'كلمة 2 من الآية 9 من سورة ص');
  assert.equal(formatWordRefLabel('38:9:2', ''), 'سورة 38 · آية 9 · كلمة 2');
});

test('Phase 4 Report Studio normalizes per-type templates and neutralizes CSV formula injection', () => {
  assert.ok(DEFAULT_REPORT_SECTIONS.length >= 4);
  const tpl = normalizeReportTemplate({ paper: 'LETTER', orientation: 'landscape', sections: { summary: false, unknown: true } });
  assert.equal(tpl.paper, 'Letter');
  assert.equal(tpl.orientation, 'landscape');
  assert.equal(tpl.sections.summary, false);
  assert.equal(tpl.sections.students, true);
  assert.equal('unknown' in tpl.sections, false);

  assert.equal(escapeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
  assert.equal(escapeCsvCell('+1+2'), `"'+1+2"`);
  assert.equal(escapeCsvCell('أحمد, علي'), `"أحمد, علي"`);
  const csv = buildCsvWithBom(['الطالب', 'الصفحات'], [['سالم', 12], ['=SUM(A1)', 3]]);
  assert.ok(csv.startsWith('\uFEFFالطالب,الصفحات\r\n'));
  assert.ok(csv.includes(`"'=SUM(A1)",3`));

  const pageCss = buildPrintPageCss('Letter', 'landscape');
  assert.equal(pageCss, '@page { size: Letter landscape; margin: 12mm; }');
  const docHtml = buildWordDocHtml('تقرير الحلقات', '<table><tr><td>1</td></tr></table>', tpl);
  assert.ok(docHtml.includes('dir="rtl"'));
  assert.ok(docHtml.includes('size: Letter landscape'));
});

test('Phase 5 payment method validation matches live sub_v2_upsert_payment_method constraints', () => {
  const ok = validatePaymentMethodInput({
    code: ' PalPay_01 ',
    kind: 'wallet',
    titleAr: 'محفظة بال باي',
    accountName: 'محمد',
    accountValue: '0590000000',
    branchOrNote: 'تحويل مباشر',
    sortOrder: 1,
    enabled: true,
  });
  assert.equal(ok.ok, true);
  const args = buildUpsertPaymentMethodArgs(ok.value);
  assert.equal(args.p_code, 'palpay_01');
  assert.equal(args.p_kind, 'wallet');
  assert.equal(args.p_enabled, true);

  assert.equal(validatePaymentMethodInput({ code: 'bad code!', kind: 'wallet', titleAr: 'عنوان' }).ok, false);
  assert.equal(validatePaymentMethodInput({ code: 'bank1', kind: 'crypto', titleAr: 'عنوان' }).ok, false);
  assert.equal(validatePaymentMethodInput({ code: 'b1', kind: 'bank', titleAr: 'أ' }).ok, false);

  assert.equal(formatBytesAr(0), '0 ك.ب');
  assert.equal(formatBytesAr(1536), '2 ك.ب');
  const sum = summarizeReceiptStats({ active_count: 5, purgeable_30d_count: 2, total_bytes: 51200, purgeable_bytes: 20480 });
  assert.equal(sum.activeCount, 5);
  assert.equal(sum.purgeableCount, 2);
  assert.equal(sum.totalSizeLabel, '50 ك.ب');
});

test('Phase 6 attention summary computes exact counts strictly from real state', () => {
  assert.equal(daysUntilIsoDate('2027-01-05', '2027-01-02'), 3);
  assert.equal(daysUntilIsoDate('invalid', '2027-01-02'), null);

  const summary = computeOrgAttentionSummary({
    todayIso: '2027-01-02',
    students: [
      { id: 's1', status: 'active', national_id: '', date_of_birth: '2012-01-01', guardian_phone: '059', category_id: 'c1' },
      { id: 's2', status: 'suspended', national_id: '123', date_of_birth: '2012-01-01', guardian_phone: '059', category_id: 'c1' },
      { id: 's3', status: 'active', national_id: '456', date_of_birth: '2012-01-01', guardian_phone: '059', category_id: 'c1' },
    ],
    smartPlans: [
      { id: 'p1', student_id: 's1', status: 'active', end_date: '2027-01-06' }, // ending soon (4d)
      { id: 'p2', student_id: 's2', status: 'active', end_date: '2027-01-30' }, // inactive student with active plan!
      { id: 'p3', student_id: 's3', status: 'completed', end_date: '2027-01-03' }, // completed — ignored
    ],
    pendingApprovals: [{ id: 'a1' }, { id: 'a2' }],
  });
  assert.equal(summary.missingIdentityCount, 1);
  assert.equal(summary.plansEndingSoonCount, 1);
  assert.equal(summary.inactiveWithActivePlanCount, 1);
  assert.equal(summary.pendingApprovalsCount, 2);
  assert.equal(summary.totalAttention, 5);
});
