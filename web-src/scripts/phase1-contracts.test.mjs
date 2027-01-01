import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_TEACHER_GRADING_RULES,
  normalizeNationalId,
  validateInstantLinkInput,
  normalizeTeacherGradingRules,
  teacherGradingRulesFromJson,
  teacherGradingRulesToJson,
  computeRecitationSafetyWithRules,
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
  assert.equal(empty.safety, 100);
  assert.equal(empty.passed, true);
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
