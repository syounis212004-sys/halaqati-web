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
  SARD_READINESS_ERROR_AR,
  SARD_OUTBOX_PREFIX,
  sardOutboxKey,
  fetchAllSardRecitations,
  evaluateCasUpdateResult,
  createEmptyKhatmDraft,
  isSardNetworkError,
  readSardOutbox,
  enqueueSardOutboxItem,
  flushSardOutbox,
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

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(k); },
    keys: () => [...map.keys()],
  };
}

test('T10: fetchAllSardRecitations paginates beyond 1500 rows, surfaces recRes.error, and flags truncation', async () => {
  // 1) >1500 rows across multiple pages (pageSize 1000 => 1000 + 800 = 1800)
  const totalRows = 1800;
  const dataset = Array.from({ length: totalRows }, (_, i) => ({
    id: i + 1,
    activity_type: 'sard',
    start_page: (i % 604) + 1,
    end_page: (i % 604) + 1,
  }));
  const calls = [];
  const res = await fetchAllSardRecitations(async (from, to) => {
    calls.push([from, to]);
    return { data: dataset.slice(from, to + 1), error: null };
  }, { pageSize: 1000, maxRows: 20000 });
  assert.equal(res.ok, true);
  assert.equal(res.truncated, false);
  assert.equal(res.rows.length, 1800);
  assert.deepEqual(calls, [[0, 999], [1000, 1999]]);

  // 2) recRes.error returns explicit error state (never empty "not ready")
  const errRes = await fetchAllSardRecitations(async (from, to) => {
    if (from === 1000) return { data: null, error: { message: 'db timeout' } };
    return { data: dataset.slice(from, to + 1), error: null };
  }, { pageSize: 1000, maxRows: 20000 });
  assert.equal(errRes.ok, false);
  assert.equal(errRes.error, SARD_READINESS_ERROR_AR);
  assert.equal(errRes.error, 'تعذر التحقق من جاهزية السرد حالياً');
  assert.equal(errRes.rows.length, 0);

  // 3) Safety cap flags truncated: true instead of silently claiming completeness
  const truncRes = await fetchAllSardRecitations(async (from, to) => ({
    data: Array.from({ length: to - from + 1 }, (_, i) => ({ id: from + i + 1, activity_type: 'sard', start_page: 1, end_page: 1 })),
    error: null,
  }), { pageSize: 1000, maxRows: 2000 });
  assert.equal(truncRes.ok, true);
  assert.equal(truncRes.truncated, true);
  assert.equal(truncRes.rows.length, 2000);
});

test('T11: manual Sard approval preserves actor and timestamp without blocking incomplete juz', () => {
  const payload = buildSardJuzApprovalPayload({
    studentId: 'stu-incomplete',
    halaqaId: 'h-1',
    juz: 15,
    approvedOn: '2027-01-02',
    note: 'اعتماد يدوي من المحفظ',
    approvedBy: 'teacher-42',
    updatedAt: '2027-01-02T11:30:00Z',
  });
  assert.equal(payload.student_id, 'stu-incomplete');
  assert.equal(payload.juz, 15);
  assert.equal(payload.approved_by, 'teacher-42');
  assert.equal(payload.approved_on, '2027-01-02');
  assert.equal(payload.updated_at, '2027-01-02T11:30:00Z');

  // Defaults approved_on to valid ISO date when omitted
  const autoDate = buildSardJuzApprovalPayload({
    studentId: 'stu-2',
    juz: 1,
    approvedBy: 'teacher-9',
  });
  assert.equal(autoDate.approved_by, 'teacher-9');
  assert.equal(isStrictIsoDate(autoDate.approved_on), true);
  assert.equal('updated_at' in autoDate, false);
});

test('T12: evaluateCasUpdateResult detects 0-row concurrent update conflict', () => {
  const conflict = evaluateCasUpdateResult({ data: [], error: null });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.conflict, true);
  assert.equal(conflict.error, 'تم تعديل بيانات الطالب من جهاز آخر — يرجى إعادة التحميل والمحاولة مجدداً');

  const ok = evaluateCasUpdateResult({ data: [{ id: 'stu-1', updated_at: '2027-01-02T12:00:00Z' }], error: null });
  assert.equal(ok.ok, true);
  assert.equal(ok.conflict, false);
  assert.equal(ok.row.updated_at, '2027-01-02T12:00:00Z');

  const dbErr = evaluateCasUpdateResult({ data: null, error: { message: 'RLS denied' } });
  assert.equal(dbErr.ok, false);
  assert.equal(dbErr.conflict, false);
  assert.equal(dbErr.error, 'RLS denied');
});

test('T14: createEmptyKhatmDraft resets every KH field cleanly per student', () => {
  const studentA = { id: 'a', track_code: 'general_hifz' };
  const studentB = { id: 'b', track_code: 'tathbit' };
  const draftA = createEmptyKhatmDraft(studentA, 'req-a');
  // Mutate student A draft heavily
  draftA.surah = '2';
  draftA.ayah = '255';
  draftA.route = 'reverse_surahs_forward_ayahs';
  draftA.targetPages = '45';
  draftA.weekdays.push(5, 6);
  draftA.continuous = false;
  draftA.reason = 'سبب خاص بالطالب أ';
  draftA.confirmed = true;
  draftA.defer = true;
  draftA.error = 'خطأ قديم';
  draftA.err = 'خطأ قديم';
  draftA.busy = true;
  draftA.saving = true;

  const draftB = createEmptyKhatmDraft(studentB, 'req-b');
  assert.equal(draftB.student, studentB);
  assert.equal(draftB.requestId, 'req-b');
  assert.equal(draftB.expectedTrack, 'tathbit');
  assert.equal(draftB.surah, '1');
  assert.equal(draftB.ayah, '1');
  assert.equal(draftB.route, 'forward_surahs_forward_ayahs');
  assert.equal(draftB.targetPages, '20');
  assert.deepEqual(draftB.weekdays, [0, 1, 2, 3, 4]);
  assert.equal(draftB.continuous, true);
  assert.equal(draftB.reason, '');
  assert.equal(draftB.confirmed, false);
  assert.equal(draftB.defer, false);
  assert.equal(draftB.error, '');
  assert.equal(draftB.err, '');
  assert.equal(draftB.busy, false);
  assert.equal(draftB.saving, false);
});

test('Offline Sard outbox: account scoping, dedup, flush, owner isolation, and 403/network error retention (T08)', async () => {
  const storage = createMemoryStorage();
  assert.equal(sardOutboxKey('uid-1'), `${SARD_OUTBOX_PREFIX}uid-1`);
  assert.equal(sardOutboxKey(''), '');

  // Enqueue + dedup same (student_id, juz)
  enqueueSardOutboxItem(storage, 'uid-1', {
    id: 'q1', student_id: 's-1', halaqa_id: 'h-1', juz: 3, action: 'approve',
    approved_on: '2027-01-01', note: 'ملاحظة قديمة', approved_by: 'uid-1', queued_at: '2027-01-01T10:00:00Z',
  });
  enqueueSardOutboxItem(storage, 'uid-1', {
    id: 'q2', student_id: 's-1', halaqa_id: 'h-1', juz: 3, action: 'approve',
    approved_on: '2027-01-02', note: 'ملاحظة محدثة', approved_by: 'uid-1', queued_at: '2027-01-02T10:00:00Z',
  });
  enqueueSardOutboxItem(storage, 'uid-1', {
    id: 'q3', student_id: 's-1', halaqa_id: 'h-1', juz: 4, action: 'unapprove',
    approved_by: 'uid-1', queued_at: '2027-01-02T10:01:00Z',
  });
  enqueueSardOutboxItem(storage, 'uid-2', {
    id: 'q-other', student_id: 's-9', halaqa_id: 'h-9', juz: 1, action: 'approve',
    approved_on: '2027-01-02', approved_by: 'uid-2',
  });

  const q1 = readSardOutbox(storage, 'uid-1');
  assert.equal(q1.length, 2);
  assert.equal(q1[0].note, 'ملاحظة محدثة');
  assert.equal(readSardOutbox(storage, 'uid-2').length, 1);

  // Error classification
  assert.equal(isSardNetworkError({ status: 403, message: 'Forbidden' }), false);
  assert.equal(isSardNetworkError({ code: '42501', message: 'row-level security policy violation' }), false);
  assert.equal(isSardNetworkError(new TypeError('Failed to fetch')), true);

  // Owner isolation: flushing uid-1 while signed in as uid-2 MUST abort without touching queue
  const aborted = await flushSardOutbox({
    storage,
    ownerUid: 'uid-1',
    getCurrentUid: () => 'uid-2',
    execItem: async () => { throw new Error('must not execute'); },
  });
  assert.equal(aborted.aborted, true);
  assert.equal(aborted.reason, 'owner_mismatch');
  assert.equal(readSardOutbox(storage, 'uid-1').length, 2);

  // Flush with 403 rejection on juz 3 and success on juz 4: keep juz 3 as status:'error', remove juz 4
  const partial = await flushSardOutbox({
    storage,
    ownerUid: 'uid-1',
    getCurrentUid: () => 'uid-1',
    execItem: async (item) => {
      if (item.juz === 3) return { error: { status: 403, message: 'تم رفض الصلاحية أو الاشتراك منتهٍ' } };
      return { error: null };
    },
  });
  assert.equal(partial.ok, false);
  assert.equal(partial.synced, 1);
  assert.equal(partial.failed, 1);
  assert.equal(partial.pending, 1);
  const afterPartial = readSardOutbox(storage, 'uid-1');
  assert.equal(afterPartial.length, 1);
  assert.equal(afterPartial[0].juz, 3);
  assert.equal(afterPartial[0].status, 'error');
  assert.match(afterPartial[0].last_error, /الصلاحية/);

  // Transient network failure keeps item pending (not error)
  const netFail = await flushSardOutbox({
    storage,
    ownerUid: 'uid-1',
    getCurrentUid: () => 'uid-1',
    execItem: async () => { throw new TypeError('Failed to fetch'); },
  });
  assert.equal(netFail.pending, 1);
  assert.equal(readSardOutbox(storage, 'uid-1')[0].status, 'pending');

  // Final confirmed flush removes item and cleans key
  const done = await flushSardOutbox({
    storage,
    ownerUid: 'uid-1',
    getCurrentUid: () => 'uid-1',
    execItem: async () => ({ error: null }),
  });
  assert.equal(done.ok, true);
  assert.equal(done.synced, 1);
  assert.equal(done.pending, 0);
  assert.equal(readSardOutbox(storage, 'uid-1').length, 0);
  // uid-2 queue must remain completely untouched
  assert.equal(readSardOutbox(storage, 'uid-2').length, 1);
});
