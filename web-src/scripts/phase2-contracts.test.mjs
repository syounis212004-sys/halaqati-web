import test from 'node:test';
import assert from 'node:assert/strict';

import {
  juzPageRange,
  coveredSardPages,
  readySardJuzs,
  buildSardJuzApprovalPayload,
  SMART_PLAN_QUICK_PRESETS,
  detectQuickPreset,
  projectStudentStatus,
  canResumePlan,
  buildStatusChangeRpcArgs,
  missingStudentFields,
  missingStudentFieldLabel,
  isStrictIsoDate,
  validateKhatmApprovalInput,
  buildKhatmApprovalRpcArgs,
  TILAWAH_MARK_GROUPS,
  classifyTilawahMarkGroup,
  computeTilawahLiveScore,
} from '../src/features/phase2/contracts.mjs';

test('juzPageRange returns exact Madani 604-page boundaries', () => {
  assert.deepEqual(juzPageRange(1), [1, 21]);
  assert.deepEqual(juzPageRange(2), [22, 41]);
  assert.deepEqual(juzPageRange(29), [562, 581]);
  assert.deepEqual(juzPageRange(30), [582, 604]);
  assert.equal(juzPageRange(0), null);
  assert.equal(juzPageRange(31), null);
});

test('coveredSardPages and readySardJuzs detect full-juz Sard coverage and skip approved juzs', () => {
  const recs = [
    { activity_type: 'sard', start_page: 1, end_page: 10 },
    { activity_type: 'sard', start_page: 11, end_page: 21 },
    { activity_type: 'sard', start_page: 22, end_page: 41 },
    { activity_type: 'new_hifz', start_page: 42, end_page: 61 }, // not sard!
  ];
  const covered = coveredSardPages(recs);
  assert.equal(covered.size, 41);
  assert.deepEqual(readySardJuzs(recs, [1]), [2]);
  assert.deepEqual(readySardJuzs(recs, []), [1, 2]);
});

test('buildSardJuzApprovalPayload validates juz 1..30 and required studentId', () => {
  const p = buildSardJuzApprovalPayload({
    studentId: '11111111-2222-3333-4444-555555555555',
    halaqaId: 'h-1',
    juz: 30,
    approvedOn: '2027-01-01',
    note: '  ممتاز  ',
    approvedBy: 'u-1',
  });
  assert.equal(p.juz, 30);
  assert.equal(p.note, 'ممتاز');
  assert.equal(p.approved_on, '2027-01-01');
  assert.throws(() => buildSardJuzApprovalPayload({ studentId: 's-1', juz: 31 }));
  assert.throws(() => buildSardJuzApprovalPayload({ studentId: '', juz: 1 }));
});

test('SMART_PLAN_QUICK_PRESETS and detectQuickPreset preserve Hifz/Sard contract', () => {
  assert.equal(SMART_PLAN_QUICK_PRESETS.length, 4);
  assert.equal(detectQuickPreset('hifz', ['hifz']), 'HIFZ_ONLY');
  assert.equal(detectQuickPreset('hifz', ['sard']), 'SARD_ONLY');
  assert.equal(detectQuickPreset('sard', []), 'SARD_ONLY');
  assert.equal(detectQuickPreset('hifz', ['hifz', 'sard']), 'HIFZ_AND_SARD');
  assert.equal(detectQuickPreset('review', ['review']), 'REVIEW_ONLY');
});

test('StudentLifecycleRules project pending deactivation and build exact RPC payload', () => {
  assert.equal(projectStudentStatus('active', 'suspended'), 'suspended');
  assert.equal(projectStudentStatus('suspended', 'active'), 'suspended'); // never promise activation optimistically
  assert.equal(
    canResumePlan({
      status: 'paused',
      marker: 'm1',
      endDate: '2027-02-01',
      todayDate: '2027-01-01',
      sameScope: true,
      legacy: false,
      frozen: false,
      planType: 'hifz',
      track: 'general_hifz',
    }),
    true
  );
  assert.equal(
    canResumePlan({
      status: 'paused',
      marker: 'm1',
      endDate: '2026-12-01',
      todayDate: '2027-01-01',
      sameScope: true,
      legacy: false,
      frozen: false,
      planType: 'hifz',
      track: 'general_hifz',
    }),
    false
  );
  const args = buildStatusChangeRpcArgs({
    requestId: 'req-1',
    studentId: 'stu-1',
    expectedUpdatedAt: '2027-01-01T10:00:00Z',
    status: 'suspended',
  });
  assert.deepEqual(args, {
    p_request_id: 'req-1',
    p_student_id: 'stu-1',
    p_expected_updated_at: '2027-01-01T10:00:00Z',
    p_status: 'suspended',
    p_resume_plan_id: null,
    p_expected_plan_updated_at: null,
  });
});

test('missingStudentFields and isStrictIsoDate match StudentQuickCompletionSheet', () => {
  assert.deepEqual(
    missingStudentFields({ national_id: '12345', date_of_birth: '', guardian_phone: '  ', category_id: null }),
    ['date_of_birth', 'guardian_phone', 'category_id']
  );
  assert.equal(missingStudentFieldLabel('national_id'), 'رقم الهوية');
  assert.equal(isStrictIsoDate('2027-01-01'), true);
  assert.equal(isStrictIsoDate('2027-02-30'), false);
  assert.equal(isStrictIsoDate('01-01-2027'), false);
});

test('validateKhatmApprovalInput and buildKhatmApprovalRpcArgs match rc_stability_approve_khatm', () => {
  const valid = validateKhatmApprovalInput({
    confirmed: true,
    reason: 'أتم القرآن الكريم كاملًا',
    deferConfiguration: false,
    startSurah: 1,
    startAyah: 1,
    targetPages: 20,
    weekdays: [0, 1, 2, 3, 4],
  });
  assert.equal(valid.ok, true);

  assert.equal(
    validateKhatmApprovalInput({ confirmed: false, reason: 'سبب', deferConfiguration: true }).ok,
    false
  );
  assert.equal(
    validateKhatmApprovalInput({ confirmed: true, reason: 'سبب', deferConfiguration: false, startSurah: 1, startAyah: 99, targetPages: 20, weekdays: [0] }).ok,
    false
  );
  assert.equal(
    validateKhatmApprovalInput({ confirmed: true, reason: 'أ'.repeat(1001), deferConfiguration: false, startSurah: 1, startAyah: 1, targetPages: 20, weekdays: [0] }).ok,
    false
  );

  const args = buildKhatmApprovalRpcArgs({
    studentId: 'stu-1',
    requestId: 'req-1',
    expectedTrack: 'general_hifz',
    startSurah: 2,
    startAyah: 1,
    route: 'forward_surahs_forward_ayahs',
    targetPages: 15,
    continuous: true,
    reason: 'ختم مبارك',
    weekdays: [0, 2, 4],
    deferConfiguration: false,
  });
  assert.equal(args.p_student_id, 'stu-1');
  assert.equal(args.p_start_surah, 2);
  assert.equal(args.p_target_pages, 15);
  assert.deepEqual(args.p_schedule, [0, 2, 4]);
});

test('Tilawah 3-group classification and live score respect custom TeacherGradingRules', () => {
  assert.equal(TILAWAH_MARK_GROUPS.length, 3);
  assert.equal(classifyTilawahMarkGroup('word'), 'LAHN_JALI');
  assert.equal(classifyTilawahMarkGroup('makharij'), 'LAHN_KHAFI');
  assert.equal(classifyTilawahMarkGroup('ghunnah'), 'GHUNNAH_MADD');
  assert.equal(classifyTilawahMarkGroup('madd'), 'GHUNNAH_MADD');

  const marks = [
    { category: 'word', corrected: false },
    { category: 'makharij', corrected: false },
    { category: 'madd', corrected: false },
    { category: 'word', corrected: true }, // corrected rows stay visible but should count accurately per history flag
  ];
  const score = computeTilawahLiveScore(marks, { tilawah: { jaliPenalty: 5, khafiPenalty: 2.5, ghunnaMaddPenalty: 1, passMark: 70 } });
  // 1 active jali (5) + 1 khafi (2.5) + 1 ghunnah/madd (1) = 8.5 deduction => 91.5%
  assert.equal(score.counts.jali, 1);
  assert.equal(score.counts.khafi, 1);
  assert.equal(score.counts.ghunnahMadd, 1);
  assert.equal(score.totalDeduction, 8.5);
  assert.equal(score.percent, 91.5);
  assert.equal(score.passed, true);
});
