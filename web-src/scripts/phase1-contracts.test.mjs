import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_TEACHER_GRADING_RULES,
  normalizeNationalId,
  validateInstantLinkInput,
  normalizeTeacherGradingRules,
  normalizeGradingRules,
  teacherGradingRulesFromJson,
  teacherGradingRulesToJson,
  computeRecitationSafetyWithRules,
  buildGradingRulesSnapshot,
  resolveEffectiveGradingRules,
  normalizeStudentOverview,
  normalizeStudentRank,
  isStudentSelfRole,
  allowsOperationalProfile,
  studentNavItems,
  studentMobileNavItems,
  validateStudentPhotoDataUrl,
  isValidStudentPhotoStoragePath,
  canCreateHalaqa,
  canConfirmAccountDelete,
  normalizeGuardianLinks,
  friendlyPhase1RpcError,
} from '../src/features/phase1/contracts.mjs';

test('normalizeNationalId converts Arabic-Indic and Extended digits and strips whitespace', () => {
  assert.equal(normalizeNationalId(' ٩٠١ ٢٣٤ ٥٦٧ '), '901234567');
  assert.equal(normalizeNationalId('۰۱۲۳۴۵۶۷۸۹'), '0123456789');
  assert.equal(normalizeNationalId(null), '');
  assert.equal(normalizeNationalId('abc-123'), 'abc-123');
});

test('validateInstantLinkInput enforces 5-20 digits and valid roles', () => {
  assert.deepEqual(validateInstantLinkInput({ role: 'guardian', nationalId: '٤٠٠١٢٣٤٥٦' }), {
    ok: true,
    role: 'guardian',
    nationalId: '400123456',
  });
  assert.deepEqual(validateInstantLinkInput({ role: 'student', nationalId: '12345' }), {
    ok: true,
    role: 'student',
    nationalId: '12345',
  });
  assert.equal(validateInstantLinkInput({ role: 'admin', nationalId: '400123456' }).ok, false);
  assert.equal(validateInstantLinkInput({ role: 'guardian', nationalId: '1234' }).ok, false);
  assert.equal(validateInstantLinkInput({ role: 'student', nationalId: '123456789012345678901' }).ok, false);
  assert.equal(validateInstantLinkInput({ role: 'student', nationalId: '40012-3456' }).ok, false);
});

test('teacher grading rules normalize out-of-range values and keep monotonic thresholds', () => {
  const dirty = {
    recitation: {
      max_mistakes_per_page: 99,
      max_prompts_per_page: -3,
      mistake_penalty: Number.NaN,
      prompt_penalty: 150,
      pass_mark: 85,
      very_good_mark: 70,
      excellent_mark: 60,
    },
    exams: {
      pass_mark: 80,
      good_mark: 70,
      very_good_mark: 60,
      excellent_mark: 50,
      mistake_weight: -5,
      hesitation_weight: 80,
      prompt_weight: 'bad',
    },
    tilawah: {
      jali_penalty: 100,
      khafi_penalty: -1,
      ghunna_madd_penalty: Infinity,
      pass_mark: 120,
    },
  };
  const r = teacherGradingRulesFromJson(dirty);
  assert.equal(r.recitation.maxMistakesPerPage, 15);
  assert.equal(r.recitation.maxPromptsPerPage, 0);
  assert.equal(r.recitation.mistakePenalty, 20);
  assert.equal(r.recitation.promptPenalty, 100);
  assert.equal(r.recitation.passMark, 85);
  assert.equal(r.recitation.veryGoodMark, 85);
  assert.equal(r.recitation.excellentMark, 85);
  assert.equal(r.exams.goodMark, 80);
  assert.equal(r.exams.veryGoodMark, 80);
  assert.equal(r.exams.excellentMark, 80);
  assert.equal(r.exams.mistakeWeight, 0);
  assert.equal(r.exams.hesitationWeight, 50);
  assert.equal(r.exams.promptWeight, 0.5);
  assert.equal(r.tilawah.jaliPenalty, 50);
  assert.equal(r.tilawah.khafiPenalty, 0);
  assert.equal(r.tilawah.ghunnaMaddPenalty, 1);
  assert.equal(r.tilawah.passMark, 100);

  const wire = teacherGradingRulesToJson(DEFAULT_TEACHER_GRADING_RULES);
  assert.equal(wire.version, 1);
  assert.equal(wire.recitation.pass_mark, 70);
  assert.equal(wire.exams.excellent_mark, 95);
  assert.equal(wire.tilawah.jali_penalty, 5);
});

test('computeRecitationSafetyWithRules computes safety and Arabic grade label', () => {
  const res = computeRecitationSafetyWithRules(
    { pages: 2, mistakes: 1, prompts: 2 },
    DEFAULT_TEACHER_GRADING_RULES
  );
  // 100 - (20*1 + 5*2) / 2 = 85
  assert.equal(res.safety, 85);
  assert.equal(res.label, 'جيد جداً');
  assert.equal(res.passed, true);

  const fail = computeRecitationSafetyWithRules(
    { pages: 1, mistakes: 3, prompts: 4 },
    DEFAULT_TEACHER_GRADING_RULES
  );
  assert.equal(fail.safety, 20);
  assert.equal(fail.label, 'يحتاج إعادة');
  assert.equal(fail.passed, false);

  const empty = computeRecitationSafetyWithRules({ pages: 0, mistakes: 0, prompts: 0 });
  assert.equal(empty.safety, 0);
  assert.equal(empty.evaluation, 'not_rated');
  assert.equal(empty.grade, 'غير مقيّم');
  assert.equal(empty.passed, false);
});

test('normalizeTeacherGradingRules is immutable and does not mutate input', () => {
  const input = { recitation: { maxMistakesPerPage: -2 } };
  const snap = JSON.stringify(input);
  const out = normalizeTeacherGradingRules(input);
  assert.equal(JSON.stringify(input), snap);
  assert.equal(out.recitation.maxMistakesPerPage, 0);
});

test('student self-access policy and navigation lists isolate student role', () => {
  assert.equal(isStudentSelfRole({ role: 'student' }), true);
  assert.equal(isStudentSelfRole({ role: 'guardian' }), false);
  assert.equal(allowsOperationalProfile({ active: true, approval_status: 'approved', frozen: false }), true);
  assert.equal(allowsOperationalProfile({ active: false, approval_status: 'approved', frozen: false }), false);
  assert.equal(allowsOperationalProfile({ active: true, approval_status: 'pending', frozen: false }), false);
  assert.equal(allowsOperationalProfile({ active: true, approval_status: 'approved', frozen: true }), false);

  const navIds = studentNavItems(3).map(([id]) => id);
  assert.deepEqual(navIds, ['home', 'notifications', 'community', 'settings']);
  assert.equal(studentNavItems(3)[1][1], 'الإشعارات (3)');
  assert.deepEqual(
    studentMobileNavItems().map(([id]) => id),
    ['home', 'community', 'notifications', 'settings', 'more']
  );
});

test('student photo validators reject traversal, wrong prefix, bad mime, and oversized payloads', () => {
  const sid = '11111111-2222-3333-4444-555555555555';
  assert.equal(isValidStudentPhotoStoragePath(sid, `${sid}/photo_1.jpg`), true);
  assert.equal(isValidStudentPhotoStoragePath(sid, `${sid}/../other/photo.jpg`), false);
  assert.equal(isValidStudentPhotoStoragePath(sid, `99999999-2222-3333-4444-555555555555/photo.jpg`), false);
  assert.equal(isValidStudentPhotoStoragePath(sid, ''), true);
  assert.equal(isValidStudentPhotoStoragePath('not-a-uuid', 'not-a-uuid/a.jpg'), false);

  assert.equal(validateStudentPhotoDataUrl('data:image/jpeg;base64,/9j/4AAQ').ok, true);
  assert.equal(validateStudentPhotoDataUrl('data:image/svg+xml;base64,PHN2Zz4=').ok, false);
  assert.equal(validateStudentPhotoDataUrl('https://evil.example/a.jpg').ok, false);
  assert.equal(validateStudentPhotoDataUrl('data:image/png;base64,' + 'A'.repeat(250000)).ok, false);
});

test('canCreateHalaqa allows admin, supervisor, and active approved teacher with association', () => {
  assert.equal(canCreateHalaqa({ role: 'admin', active: true, approval_status: 'approved' }), true);
  assert.equal(canCreateHalaqa({ role: 'supervisor', active: true, approval_status: 'approved' }), true);
  assert.equal(
    canCreateHalaqa({ role: 'teacher', active: true, approval_status: 'approved', association_id: 'assoc-1' }),
    true
  );
  assert.equal(
    canCreateHalaqa({ role: 'teacher', active: true, approval_status: 'approved', association_id: null }),
    false
  );
  assert.equal(canCreateHalaqa({ role: 'guardian', active: true, approval_status: 'approved' }), false);
  assert.equal(canCreateHalaqa({ role: 'teacher', active: true, approval_status: 'pending', association_id: 'a' }), false);
});

test('canConfirmAccountDelete requires exact word and blocks admin self-delete', () => {
  assert.equal(canConfirmAccountDelete('حذف', 'guardian'), true);
  assert.equal(canConfirmAccountDelete(' حذف ', 'teacher'), true);
  assert.equal(canConfirmAccountDelete('delete', 'guardian'), false);
  assert.equal(canConfirmAccountDelete('حذف', 'admin'), false);
  assert.equal(canConfirmAccountDelete('', 'student'), false);
});

test('normalizeGuardianLinks preserves multiple equal links, deduplicates, and puts primary first', () => {
  const accounts = [
    { id: 'g1', full_name: 'أبو أحمد', email: 'a@example.com', phone: '0599' },
    { id: 'g2', full_name: 'أم أحمد', email: 'b@example.com', phone: '0598' },
  ];
  const links = normalizeGuardianLinks(
    [
      { guardian_id: 'g2', is_primary: false, relation: 'أم' },
      { guardian_id: 'g1', is_primary: true, relation: 'ولي أمر' },
      { guardian_id: 'g2', is_primary: false, relation: 'أم' },
      { guardian_id: '', is_primary: false },
    ],
    accounts
  );
  assert.equal(links.length, 2);
  assert.equal(links[0].guardian_id, 'g1');
  assert.equal(links[0].is_primary, true);
  assert.equal(links[0].full_name, 'أبو أحمد');
  assert.equal(links[1].guardian_id, 'g2');
  assert.equal(links[1].is_primary, false);
  assert.equal(links[1].full_name, 'أم أحمد');
});

test('friendlyPhase1RpcError maps database codes to clear Arabic messages', () => {
  assert.match(friendlyPhase1RpcError({ code: 'PGRST202', message: 'Could not find the function' }), /ترحيل/);
  assert.match(friendlyPhase1RpcError({ code: '42501', message: 'denied' }), /صلاحية/);
  assert.match(friendlyPhase1RpcError({ message: 'direct custom error' }), /direct custom error/);
});

test('T01: normalizeStudentOverview and normalizeStudentRank parse nested live Supabase payloads', () => {
  const raw = {
    student: {
      id: 'st-1',
      full_name: 'أحمد محمد',
      track: 'tathbit',
      category_name: 'الأشبال',
      halaqa_name: 'حلقة النور',
      halaqa_id: 'h-1',
      halaqa_type: 'memorization',
    },
    today: {
      session_exists: true,
      session_started: true,
      attendance: 'present',
      recited: true,
      pages: 2,
      ranges: [{ activity: 'tathbit', start_surah: 2, start_ayah: 1, end_surah: 2, end_ayah: 15, pages: 2 }],
    },
    month: {
      hifz: 12,
      review: 6,
      sard: 4,
      tathbit: 10,
      points: 25,
      quality: 94.5,
      mistakes: 1,
      present: 7,
      absent: 1,
      excused: 0,
      late: 2,
      sessions: 8,
    },
    plan: {
      id: 'pl-1',
      type: 'tathbit',
      title: 'خطة يناير',
      start_date: '2027-01-01',
      end_date: '2027-01-31',
      target_pages: 20,
      done_pages: 10,
      sard_target_pages: 5,
      activities: [{ key: 'tathbit', label: 'التثبيت', target_pages: 20, done_pages: 10 }],
    },
    latest: [{ date: '2027-01-02', activity: 'tathbit', pages: 2, evaluation: 'excellent', mistakes: 0, prompts: 0, quality: 100 }],
    updated_at: '2027-01-02T10:00:00Z',
  };
  const ov = normalizeStudentOverview(raw);
  assert.equal(ov.student.id, 'st-1');
  assert.equal(ov.student.full_name, 'أحمد محمد');
  assert.equal(ov.student.track, 'tathbit');
  assert.equal(ov.month.hifz, 12);
  assert.equal(ov.month.review, 6);
  assert.equal(ov.month.sard, 4);
  assert.equal(ov.month.tathbit, 10);
  assert.equal(ov.month.present, 7);
  assert.equal(ov.month.absent, 1);
  assert.equal(ov.month.excused, 0);
  assert.equal(ov.month.late, 2);
  assert.equal(ov.month.sessions, 8);
  assert.equal(ov.hifzPages, 12);
  assert.equal(ov.tathbitPages, 10);
  assert.equal(ov.presentDays, 7);
  assert.equal(ov.plan.target_pages, 20);
  assert.equal(ov.latest.length, 1);

  const board = [
    { rank_no: 1, total_students: 20, student_id: 'st-9', points: 40, pages: 20, is_my_child: false },
    { rank_no: 3, total_students: 20, student_id: 'st-1', points: 25, pages: 12, is_my_child: true, avg_pages: 1.5 },
  ];
  const rk = normalizeStudentRank(board, 'st-1');
  assert.equal(rk.rank_no, 3);
  assert.equal(rk.rank, 3);
  assert.equal(rk.total_students, 20);
  assert.equal(rk.totalStudents, 20);
  assert.equal(rk.points, 25);
});

test('T02: normalizeStudentOverview distinguishes unavailable null from confirmed zero', () => {
  assert.equal(normalizeStudentOverview(null), null);
  assert.equal(normalizeStudentOverview(undefined), null);
  assert.equal(normalizeStudentOverview('bad'), null);

  const partial = normalizeStudentOverview({
    student: { id: 'st-2', full_name: 'سالم' },
    month: { hifz: 0, present: 0 },
  });
  assert.equal(partial.month.hifz, 0);
  assert.equal(partial.month.present, 0);
  assert.equal(partial.month.review, null);
  assert.equal(partial.month.tathbit, null);
  assert.equal(partial.month.absent, null);
  assert.equal(partial.month.points, null);

  const emptyRank = normalizeStudentRank([], 'st-2');
  assert.equal(emptyRank.rank_no, null);
  assert.equal(emptyRank.total_students, null);
  assert.equal(emptyRank.points, null);
});

test('R08: nested overview and rank fields take precedence over flat fallbacks', () => {
  const both = normalizeStudentOverview({
    hifz_pages: 99,
    present_days: 99,
    full_name: 'اسم قديم',
    student: { full_name: 'اسم حديث', track: 'general_hifz' },
    month: { hifz: 12, present: 7 },
  });
  assert.equal(both.fullName, 'اسم حديث');
  assert.equal(both.month.hifz, 12);
  assert.equal(both.month.present, 7);

  const flatOnly = normalizeStudentOverview({
    student_id: 'st-flat',
    full_name: 'طالب قديم',
    track_code: 'general_hifz',
    hifz_pages: 5,
    month_review_pages: 3,
    present_days: 4,
    absent_days: 1,
  });
  assert.equal(flatOnly.studentId, 'st-flat');
  assert.equal(flatOnly.month.hifz, 5);
  assert.equal(flatOnly.month.review, 3);
  assert.equal(flatOnly.month.present, 4);
  assert.equal(flatOnly.month.absent, 1);

  const rankBoth = normalizeStudentRank([{ student_id: 'st-1', rank_no: 2, rank: 9, total_students: 15 }], 'st-1');
  assert.equal(rankBoth.rank_no, 2);
  assert.equal(rankBoth.total_students, 15);

  const rankFlat = normalizeStudentRank([{ student_id: 'st-1', rank: 4 }], 'st-1');
  assert.equal(rankFlat.rank_no, 4);
  assert.equal(rankFlat.total_students, 1);
});

test('R01: computeRecitationSafetyWithRules returns not_rated and 0 when pages <= 0', () => {
  for (const pages of [0, -2, Number.NaN, null]) {
    const r = computeRecitationSafetyWithRules({ pages, mistakes: 0, prompts: 0 }, DEFAULT_TEACHER_GRADING_RULES);
    assert.equal(r.safety, 0);
    assert.equal(r.evaluation, 'not_rated');
    assert.equal(r.grade, 'غير مقيّم');
    assert.equal(r.label, 'غير مقيّم');
    assert.equal(r.passed, false);
  }
});

test('R02: computeRecitationSafetyWithRules uses custom mistakePenalty and reconciles excellent alias', () => {
  const rules = normalizeGradingRules({
    recitation: {
      mistakePenalty: 10,
      promptPenalty: 5,
      passMark: 70,
      veryGoodMark: 80,
      excellent: 90,
      maxMistakesPerPage: 1,
      maxPromptsPerPage: 2,
    },
  });
  assert.equal(rules.recitation.excellentMark, 90);
  const res = computeRecitationSafetyWithRules({ pages: 1, mistakes: 1, prompts: 0 }, rules);
  assert.equal(res.safety, 90);
  assert.equal(res.evaluation, 'excellent');
  assert.equal(res.grade, 'ممتاز');
  assert.equal(res.passed, true);
  assert.equal(res.overLimit, false);

  const aliasSnake = normalizeGradingRules({ recitation: { excellent_mark: 95, pass_mark: 75 } });
  assert.equal(aliasSnake.recitation.excellentMark, 95);
  assert.equal(aliasSnake.recitation.passMark, 75);
});

test('R03: overLimitPage and per-page limits cap safety at failCap = passMark - 0.1', () => {
  const rules = normalizeGradingRules({
    recitation: {
      mistakePenalty: 5,
      promptPenalty: 2,
      passMark: 75,
      veryGoodMark: 85,
      excellentMark: 92,
      maxMistakesPerPage: 1,
      maxPromptsPerPage: 2,
    },
  });
  // Explicit overLimitPage flag overrides high raw safety (95 -> 74.9)
  const flagged = computeRecitationSafetyWithRules({ pages: 1, mistakes: 1, prompts: 0, overLimitPage: true }, rules);
  assert.equal(flagged.overLimit, true);
  assert.equal(flagged.failCap, 74.9);
  assert.equal(flagged.safety, 74.9);
  assert.equal(flagged.passed, false);
  assert.equal(flagged.evaluation, 'repeat');

  // Exceeding maxMistakesPerPage (2 > 1 on 1 page) triggers failCap (90 -> 74.9)
  const overMist = computeRecitationSafetyWithRules({ pages: 1, mistakes: 2, prompts: 0 }, rules);
  assert.equal(overMist.overLimit, true);
  assert.equal(overMist.safety, 74.9);
  assert.equal(overMist.passed, false);
  assert.equal(overMist.evaluation, 'repeat');

  // Exceeding maxPromptsPerPage (3 > 2 on 1 page) triggers failCap (94 -> 74.9)
  const overPrompt = computeRecitationSafetyWithRules({ pages: 1, mistakes: 0, prompts: 3 }, rules);
  assert.equal(overPrompt.overLimit, true);
  assert.equal(overPrompt.safety, 74.9);
  assert.equal(overPrompt.passed, false);
});

test('R04/T06: buildGradingRulesSnapshot and resolveEffectiveGradingRules enforce DEC-01', () => {
  const oldRules = normalizeGradingRules({
    recitation: { mistakePenalty: 10, passMark: 70, veryGoodMark: 80, excellentMark: 90 },
  });
  const newRules = normalizeGradingRules({
    recitation: { mistakePenalty: 25, passMark: 80, veryGoodMark: 88, excellentMark: 95 },
  });
  const snapshot = buildGradingRulesSnapshot(oldRules, '2027-01-01T00:00:00Z');
  assert.equal(snapshot.rules_version, 'teacher_v1');
  assert.equal(snapshot.captured_at, '2027-01-01T00:00:00Z');
  assert.equal(snapshot.recitation.mistakePenalty, 10);

  // Existing entry with snapshot keeps historical coefficients
  const resolvedExisting = resolveEffectiveGradingRules(
    { id: 'rec-1', selection_data: { grading_rules_snapshot: snapshot } },
    newRules
  );
  assert.equal(resolvedExisting.recitation.mistakePenalty, 10);
  assert.equal(resolvedExisting.recitation.passMark, 70);

  // Legacy entry without snapshot returns null so historical scores are not silently mutated
  const resolvedLegacy = resolveEffectiveGradingRules({ id: 'rec-legacy', selection_data: {} }, newRules);
  assert.equal(resolvedLegacy, null);

  // New entry (no existingEntry) uses current rules
  const resolvedNew = resolveEffectiveGradingRules(null, newRules);
  assert.equal(resolvedNew.recitation.mistakePenalty, 25);
  assert.equal(resolvedNew.recitation.passMark, 80);
});
