import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_REPORT_SECTIONS,
  DOCX_MIME,
  MISSING_PREVIEW_ERROR_AR,
  normalizeReportTemplate,
  escapeCsvCell,
  escapeXml,
  buildCsvWithBom,
  buildPrintPageCss,
  buildWordDocHtml,
  hasValidReportSnapshot,
  buildTextFallbackRows,
  filterTableByTemplate,
  filterRowsByTemplate,
  buildExcelTemplateOptions,
  buildDocxEntries,
  buildDocxBlob,
} from '../src/features/phase4/contracts.mjs';
import {
  validatePaymentMethodInput,
  buildUpsertPaymentMethodArgs,
  formatBytesAr,
  summarizeReceiptStats,
} from '../src/features/phase5/contracts.mjs';
import {
  computeOrgAttentionSummary,
  computeNoPlanCount,
  computeNoGuardianCount,
  computeRouteDoneCount,
  areIdSetsEqual,
  sortedIdSignature,
  fetchAllStudentGuardianIds,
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

test('T15: export snapshot validation blocks missing or empty previews with Arabic error', () => {
  assert.equal(MISSING_PREVIEW_ERROR_AR, 'لا توجد معاينة جاهزة للتصدير — أنشئ التقرير أولاً');
  assert.equal(hasValidReportSnapshot(null), false);
  assert.equal(hasValidReportSnapshot(undefined), false);
  assert.equal(hasValidReportSnapshot({}), false);
  assert.equal(hasValidReportSnapshot({ headers: ['أ'], rows: [] }), false);
  assert.equal(hasValidReportSnapshot({ text: '   ' }), false);
  assert.equal(hasValidReportSnapshot({ headers: ['الطالب'], rows: [['أحمد']] }), true);
  assert.equal(hasValidReportSnapshot({ tables: [{ headers: ['الاسم'], rows: [['سالم']] }] }), true);
  assert.equal(hasValidReportSnapshot({ text: 'تقرير نصي مكتمل' }), true);
});

test('T16: text fallback and OOXML export preserve 500+ character reports without 200-char truncation', () => {
  const longText = 'تقرير حلقة النور '.repeat(45).trim();
  assert.ok(longText.length > 500);
  const rows = buildTextFallbackRows(longText);
  assert.equal(rows.length, 1);
  assert.equal(rows[0][1], longText);
  assert.ok(rows[0][1].length > 500);

  const entries = buildDocxEntries({ title: 'تقرير طويل', text: longText, template: { paper: 'A4' } });
  assert.ok(entries['word/document.xml'].includes(longText));
});

test('T17 & R06: OOXML .docx entries, RTL Arabic, template filtering, XML/CSV escaping, and Excel opts', async () => {
  const tpl = normalizeReportTemplate({
    paper: 'A3',
    orientation: 'landscape',
    margins: 'wide',
    showHeader: true,
    showFooter: true,
    showSignatures: true,
    hiddenColumns: ['الجوال', 'ملاحظات سرية'],
    sections: { attendance: false, notes: false },
    header: 'مركز الفرقان <فرع 1> & شركاه',
    footer: 'صدر آليًا "حلقاتي"',
  });
  assert.deepEqual(tpl.hiddenColumns, ['الجوال', 'ملاحظات سرية']);

  // CSV formula injection & BOM
  const csv = buildCsvWithBom(
    ['الطالب', 'صيغة', 'موجب', 'سالب', 'علامة', 'جدولة', 'سطر'],
    [['سالم', '=1+1', '+2', '-3', '@SUM(A1)', '\tcmd', '\rfoo']],
  );
  assert.ok(csv.startsWith('\uFEFF'));
  for (const dangerous of ["'=1+1", "'+2", "'-3", "'@SUM(A1)", "'\tcmd", "'\rfoo"]) {
    assert.ok(csv.includes(dangerous), `Expected CSV to neutralize ${JSON.stringify(dangerous)}`);
  }

  // XML escaping
  assert.equal(escapeXml(`a & b < c > d "e" 'f'\u0000`), 'a &amp; b &lt; c &gt; d &quot;e&quot; &apos;f&apos;');

  // Column hiding in tables & row objects
  const filteredTable = filterTableByTemplate(
    {
      headers: ['الطالب', 'الجوال', 'الصفحات'],
      rows: [['أحمد', '0599999999', '12']],
    },
    tpl,
  );
  assert.deepEqual(filteredTable.headers, ['الطالب', 'الصفحات']);
  assert.deepEqual(filteredTable.rows, [['أحمد', '12']]);

  const filteredObjs = filterRowsByTemplate(
    [{ 'الطالب': 'أحمد', 'الجوال': '0599999999', 'الصفحات': 12 }],
    tpl,
  );
  assert.deepEqual(filteredObjs, [{ 'الطالب': 'أحمد', 'الصفحات': 12 }]);

  const excelOpts = buildExcelTemplateOptions(tpl, { title: 'تقرير الشهر', selectedTables: ['students'] });
  assert.deepEqual(excelOpts.hiddenColumns, ['الجوال', 'ملاحظات سرية']);
  assert.deepEqual(excelOpts.selectedTables, ['students']);
  assert.equal(excelOpts.showSignatures, true);
  assert.equal(excelOpts.title, 'تقرير الشهر');

  // OOXML entries
  const entries = buildDocxEntries({
    title: 'تقرير <الطلاب> & الحلقات',
    sections: [
      {
        key: 'students',
        title: 'جدول الطلاب',
        table: {
          headers: ['الطالب', 'الجوال', 'الصفحات'],
          rows: [['أحمد & علي', '0599999999', '12']],
        },
      },
      {
        key: 'attendance',
        title: 'قسم الحضور المخفي',
        table: { headers: ['الطالب', 'حاضر'], rows: [['أحمد', '5']] },
      },
    ],
    template: tpl,
    createdAt: '2027-01-02T00:00:00.000Z',
  });

  const requiredParts = [
    '[Content_Types].xml',
    '_rels/.rels',
    'word/document.xml',
    'word/styles.xml',
    'word/_rels/document.xml.rels',
    'docProps/core.xml',
  ];
  for (const part of requiredParts) {
    assert.ok(typeof entries[part] === 'string' && entries[part].startsWith('<?xml'), `Missing XML part ${part}`);
  }

  const docXml = entries['word/document.xml'];
  const stylesXml = entries['word/styles.xml'];
  assert.ok(docXml.includes('<w:bidi/>'));
  assert.ok(docXml.includes('<w:jc w:val="right"/>'));
  assert.ok(docXml.includes('Cairo'));
  assert.ok(stylesXml.includes('Cairo'));
  assert.ok(docXml.includes('w:w="23811" w:h="16838" w:orient="landscape"')); // A3 landscape in twips
  assert.ok(docXml.includes('w:top="1020"')); // wide margin (18mm)
  assert.ok(docXml.includes('تقرير &lt;الطلاب&gt; &amp; الحلقات'));
  assert.ok(docXml.includes('أحمد &amp; علي'));
  assert.ok(docXml.includes('اعتماد المحفّظ')); // signatures
  assert.ok(docXml.includes('مركز الفرقان &lt;فرع 1&gt; &amp; شركاه')); // header
  assert.ok(docXml.includes('صدر آليًا &quot;حلقاتي&quot;')); // footer
  assert.equal(docXml.includes('0599999999'), false); // hidden column excluded
  assert.equal(docXml.includes('الجوال'), false); // hidden header excluded
  assert.equal(docXml.includes('قسم الحضور المخفي'), false); // hidden section excluded

  // Missing JSZip throws explicit error rather than emitting HTML .doc
  await assert.rejects(() => buildDocxBlob({ title: 'اختبار', text: 'نص' }, null), /JSZip/);

  // Real ZIP signature test using a minimal JSZip double verifying exact MIME & entries
  const captured = new Map();
  class FakeJSZip {
    file(name, data) { captured.set(name, data); return this; }
    async generateAsync(opts) {
      assert.equal(opts.type, 'blob');
      assert.equal(opts.mimeType, DOCX_MIME);
      return { size: captured.size, type: opts.mimeType, entries: [...captured.keys()] };
    }
  }
  const fakeBlob = await buildDocxBlob({ title: 'اختبار', text: 'بيان' }, FakeJSZip);
  assert.equal(fakeBlob.type, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.deepEqual(fakeBlob.entries.sort(), requiredParts.sort());
});

test('T09: empty student_guardians returns N unlinked students; failed read returns null', async () => {
  const students = [
    { id: 's1', status: 'active' },
    { id: 's2', status: 'active' },
    { id: 's3', status: 'suspended' },
  ];
  assert.equal(computeNoGuardianCount(students, new Set()), 2);
  assert.equal(computeNoGuardianCount(students, new Set(['s1'])), 1);
  assert.equal(computeNoGuardianCount(students, null), null);
  assert.equal(computeNoGuardianCount(students, undefined), null);

  // Pagination past 1000 rows (F16)
  const calls = [];
  const rowsAll = Array.from({ length: 2305 }, (_, i) => ({ student_id: `st-${i}` }));
  const mockDbOk = {
    from(table) {
      assert.equal(table, 'student_guardians');
      return {
        select(cols) {
          assert.equal(cols, 'student_id');
          return {
            order() { return this; },
            async range(from, to) {
              calls.push([from, to]);
              return { data: rowsAll.slice(from, to + 1), error: null };
            },
          };
        },
      };
    },
  };
  const okRes = await fetchAllStudentGuardianIds(mockDbOk);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.ids.size, 2305);
  assert.deepEqual(calls, [[0, 999], [1000, 1999], [2000, 2999]]);

  // Failed page returns ok:false, ids:null (never partial/0)
  const mockDbErr = {
    from() {
      return {
        select() {
          return {
            order() { return this; },
            async range(from) {
              if (from >= 1000) return { data: null, error: { message: 'boom' } };
              return { data: rowsAll.slice(0, 1000), error: null };
            },
          };
        },
      };
    },
  };
  const errRes = await fetchAllStudentGuardianIds(mockDbErr);
  assert.equal(errRes.ok, false);
  assert.equal(errRes.ids, null);
});

test('R11: membership equality detects ID swap with identical Set.size and preserves null vs 0', () => {
  assert.equal(areIdSetsEqual(new Set(['a', 'b']), new Set(['a', 'c'])), false);
  assert.equal(areIdSetsEqual(new Set(['a', 'b']), new Set(['b', 'a'])), true);
  assert.equal(areIdSetsEqual(null, new Set()), false);
  assert.equal(areIdSetsEqual(null, null), true);
  assert.notEqual(sortedIdSignature(new Set(['a', 'b'])), sortedIdSignature(new Set(['a', 'c'])));
  assert.equal(sortedIdSignature(new Set(['b', 'a'])), sortedIdSignature(new Set(['a', 'b'])));

  const summary = computeOrgAttentionSummary({
    todayIso: '2027-01-02',
    students: [{ id: 's1', status: 'active', national_id: '1', date_of_birth: '2012-01-01', guardian_phone: '059', category_id: 'c1' }],
    smartPlans: [],
    pendingApprovalsCount: null,
    noPlanCount: 0,
    noGuardianCount: null,
    routeDoneCount: null,
  });
  assert.equal(summary.noPlanCount, 0);
  assert.equal(summary.pendingApprovalsCount, null);
  assert.equal(summary.noGuardianCount, null);
  assert.equal(summary.routeDoneCount, null);
  assert.equal(summary.hasUnavailableMetrics, true);
  assert.deepEqual(summary.unavailableMetrics.sort(), ['noGuardianCount', 'pendingApprovalsCount', 'routeDoneCount']);
  assert.equal(summary.totalAttention, 0);
  assert.equal(computeNoPlanCount([{ id: 's1', status: 'active' }], null, '2027-01-02'), null);
  assert.equal(computeNoPlanCount([{ id: 's1', status: 'active' }], [], '2027-01-02'), 1);
});

test('T21: routeDoneCount returns null on error/missing and never hardcodes 0', () => {
  assert.equal(computeRouteDoneCount(null), null);
  assert.equal(computeRouteDoneCount(undefined), null);
  assert.equal(computeRouteDoneCount([], new Error('network')), null);
  assert.equal(computeRouteDoneCount([]), 0);
  assert.equal(
    computeRouteDoneCount([
      { status: 'ROUTE_COMPLETE', studentName: 'سالم' },
      { status: 'STALE_END', studentName: 'خالد' },
      { status: 'ROUTE_COMPLETE', studentName: 'عمر' },
    ]),
    2,
  );
});
