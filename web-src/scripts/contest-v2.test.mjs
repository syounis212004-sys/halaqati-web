// Pure unit tests for Prayer Competitions V2 (G02 / DEC-06). No DOM, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../src/features/contests/rules.mjs';

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const validDraft = (overrides = {}) => ({
  p_op_id: uuid(1),
  name: 'فرسان الفجر الرمضانية',
  title: 'منافسة صلاة الفجر في المسجد',
  conditions: 'المواظبة على صلاة الفجر جماعة في المسجد طوال المدة المحددة.',
  reward: 'شهادات تقدير وجوائز تشجيعية للفائزين',
  starts_on: '2026-12-01',
  ends_on: '2026-12-30',
  scope_kind: 'halaqa',
  scope_ids: [uuid(10)],
  student_ids: null,
  prayers: ['fajr', 'isha'],
  winners_count: 3,
  tie_policy: 'shared_rank',
  excuse_policy: 'keep_in_denom',
  initial_grace_days: 7,
  edit_grace_days: 3,
  review_hours: 72,
  min_rate: '',
  min_coverage: '',
  approved_mosques: 'مسجد النور، مسجد الرحمة, مسجد النور',
  late_join_until: '',
  show_rank_to_guardian: true,
  achievement_certificates: false,
  ...overrides,
});

test('PRAYERS_V2 exposes the 5 daily prayers in order with Arabic labels', () => {
  assert.deepEqual(R.PRAYERS_V2, [
    { key: 'fajr', label: 'الفجر' },
    { key: 'dhuhr', label: 'الظهر' },
    { key: 'asr', label: 'العصر' },
    { key: 'maghrib', label: 'المغرب' },
    { key: 'isha', label: 'العشاء' },
  ]);
  assert.deepEqual(R.PRAYER_V2_KEYS, ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']);
  assert.equal(R.PRAYER_V2_LABEL.fajr, 'الفجر');
  assert.equal(R.PRAYER_V2_LABEL.isha, 'العشاء');
});

test('gazaTodayIso returns YYYY-MM-DD in Asia/Gaza timezone', () => {
  // 2026-12-01 22:30 UTC is 2026-12-02 00:30 in Asia/Gaza (UTC+2 in winter).
  assert.equal(R.gazaTodayIso(new Date('2026-12-01T22:30:00Z')), '2026-12-02');
  assert.equal(R.gazaTodayIso(new Date('2026-12-01T12:00:00Z')), '2026-12-01');
  assert.match(R.gazaTodayIso(), /^\d{4}-\d{2}-\d{2}$/);
  assert.throws(() => R.gazaTodayIso('not-a-date'));
});

test('newOpId generates unique valid v4 UUIDs', () => {
  const a = R.newOpId();
  const b = R.newOpId();
  assert.notEqual(a, b);
  assert.equal(R.isUuidV2(a), true);
  assert.equal(R.isUuidV2(b), true);
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
});

test('buildContestV2CreatePayload builds exact server payload with normalized fields', () => {
  const payload = R.buildContestV2CreatePayload(validDraft({
    starts_on: '٠١-١٢-٢٠٢٦',
    ends_on: '30-12-2026',
    prayers: ['isha', 'fajr'],
    min_rate: '80',
    min_coverage: '90',
    late_join_until: '05-12-2026',
  }));
  assert.deepEqual(payload, {
    p_op_id: uuid(1),
    p_meta: {
      name: 'فرسان الفجر الرمضانية',
      title: 'منافسة صلاة الفجر في المسجد',
      conditions: 'المواظبة على صلاة الفجر جماعة في المسجد طوال المدة المحددة.',
      reward: 'شهادات تقدير وجوائز تشجيعية للفائزين',
    },
    p_scope_kind: 'halaqa',
    p_scope_ids: [uuid(10)],
    p_student_ids: null,
    p_rules: {
      starts_on: '2026-12-01',
      ends_on: '2026-12-30',
      timezone: 'Asia/Gaza',
      prayers: ['fajr', 'isha'],
      excuse_policy: 'keep_in_denom',
      tie_policy: 'shared_rank',
      winners_count: 3,
      initial_grace_days: 7,
      edit_grace_days: 3,
      review_hours: 72,
      show_rank_to_guardian: true,
      achievement_certificates: false,
      min_rate: 80,
      min_coverage: 90,
      approved_mosques: ['مسجد النور', 'مسجد الرحمة'],
      late_join_until: '2026-12-05',
    },
  });
});

test('buildContestV2CreatePayload enforces R18 idempotency, dates, scope, students, and prayers', () => {
  assert.throws(() => R.buildContestV2CreatePayload(validDraft({ p_op_id: '' })), /p_op_id/);
  assert.throws(() => R.buildContestV2CreatePayload(validDraft({ p_op_id: 'bad-id' })), /p_op_id/);
  assert.throws(() => R.buildContestV2CreatePayload(validDraft({ name: 'أ' })), /اسم المسابقة/);
  assert.throws(() => R.buildContestV2CreatePayload(validDraft({ conditions: 'قصير' })), /الشروط/);
  assert.throws(() => R.buildContestV2CreatePayload(validDraft({ starts_on: '2026-12-20', ends_on: '2026-12-10' })), /قبل تاريخ البداية/);
  assert.throws(() => R.buildContestV2CreatePayload(validDraft({ starts_on: '2026-01-01', ends_on: '2027-01-05' })), /365/);
  assert.throws(() => R.buildContestV2CreatePayload(validDraft({ scope_kind: 'halaqa', scope_ids: [uuid(10), uuid(11)] })), /عنصرًا واحدًا/);
  assert.throws(() => R.buildContestV2CreatePayload(validDraft({ scope_ids: [] })), /نطاق/);
  assert.throws(() => R.buildContestV2CreatePayload(validDraft({ student_ids: [] })), /طالبًا/);
  assert.throws(() => R.buildContestV2CreatePayload(validDraft({ prayers: [] })), /صلاة/);
  assert.throws(() => R.buildContestV2CreatePayload(validDraft({ prayers: ['witr'] })), /صلاة/);
  assert.throws(() => R.buildContestV2CreatePayload(validDraft({ late_join_until: '2027-01-02' })), /ضمن مدة المسابقة/);
  assert.throws(() => R.buildContestV2CreatePayload(validDraft({ min_rate: '101' })), /0 و100/);

  const multi = R.buildContestV2CreatePayload(validDraft({
    scope_kind: 'multiple_halaqas',
    scope_ids: [uuid(12), uuid(11)],
    student_ids: [uuid(22), uuid(21)],
    approved_mosques: '',
  }));
  assert.deepEqual(multi.p_scope_ids, [uuid(11), uuid(12)]);
  assert.deepEqual(multi.p_student_ids, [uuid(21), uuid(22)]);
  assert.equal(multi.p_rules.approved_mosques, null);
});

test('buildPrayerRecordBatchItem validates fact/override status, mosque rule, and expected_revision', () => {
  const okMosque = R.buildPrayerRecordBatchItem({
    op_id: uuid(50),
    student_id: uuid(21),
    day: '2026-12-05',
    prayer: 'fajr',
    kind: 'fact',
    status: 'in_mosque',
    mosque: '  مسجد النور  ',
    expected_revision: 0,
  });
  assert.deepEqual(okMosque, {
    op_id: uuid(50),
    student_id: uuid(21),
    day: '2026-12-05',
    prayer: 'fajr',
    kind: 'fact',
    status: 'in_mosque',
    mosque: 'مسجد النور',
    expected_revision: 0,
  });

  const okOutside = R.buildPrayerRecordBatchItem({
    op_id: uuid(51),
    student_id: uuid(21),
    day: '2026-12-05',
    prayer: 'dhuhr',
    kind: 'fact',
    status: 'outside_mosque',
    mosque: null,
    expected_revision: 2,
  });
  assert.equal(okOutside.mosque, null);

  const okOverride = R.buildPrayerRecordBatchItem({
    op_id: uuid(52),
    student_id: uuid(21),
    day: '2026-12-05',
    prayer: 'asr',
    kind: 'override',
    status: 'excused',
    mosque: null,
    expected_revision: 1,
  });
  assert.equal(okOverride.kind, 'override');

  assert.throws(() => R.buildPrayerRecordBatchItem({ op_id: 'nope', student_id: uuid(21), day: '2026-12-05', prayer: 'fajr', kind: 'fact', status: 'not_prayed', expected_revision: 0 }), /op_id/);
  assert.throws(() => R.buildPrayerRecordBatchItem({ op_id: uuid(53), student_id: uuid(21), day: '05-12-2026', prayer: 'fajr', kind: 'fact', status: 'not_prayed', expected_revision: 0 }), /اليوم/);
  assert.throws(() => R.buildPrayerRecordBatchItem({ op_id: uuid(54), student_id: uuid(21), day: '2026-12-05', prayer: 'fajr', kind: 'fact', status: 'in_mosque', mosque: ' ', expected_revision: 0 }), /المسجد/);
  assert.throws(() => R.buildPrayerRecordBatchItem({ op_id: uuid(55), student_id: uuid(21), day: '2026-12-05', prayer: 'fajr', kind: 'fact', status: 'in_mosque', mosque: 'م'.repeat(121), expected_revision: 0 }), /120/);
  assert.throws(() => R.buildPrayerRecordBatchItem({ op_id: uuid(56), student_id: uuid(21), day: '2026-12-05', prayer: 'fajr', kind: 'fact', status: 'not_prayed', mosque: 'مسجد', expected_revision: 0 }), /المسجد/);
  assert.throws(() => R.buildPrayerRecordBatchItem({ op_id: uuid(57), student_id: uuid(21), day: '2026-12-05', prayer: 'fajr', kind: 'fact', status: 'excused', expected_revision: 0 }), /حالة الرصد/);
  assert.throws(() => R.buildPrayerRecordBatchItem({ op_id: uuid(58), student_id: uuid(21), day: '2026-12-05', prayer: 'fajr', kind: 'override', status: 'in_mosque', mosque: 'مسجد', expected_revision: 0 }), /الحكم الإضافي/);
  assert.throws(() => R.buildPrayerRecordBatchItem({ op_id: uuid(59), student_id: uuid(21), day: '2026-12-05', prayer: 'fajr', kind: 'fact', status: 'not_prayed', expected_revision: -1 }), /المراجعة/);
});

test('mergeContestV2DeltaPages applies upserts, deletes, and skips fallback pages', () => {
  const merged = R.mergeContestV2DeltaPages([
    {
      fallback_required: false,
      deletes: [],
      upserts: [
        { id: 's1', row: { id: 's1', rows: [{ student_id: 's1', name: 'بكر', prayer: 'isha', status: 'unrecorded' }, { student_id: 's1', name: 'بكر', prayer: 'fajr', status: 'in_mosque' }] } },
        { id: 's2', row: { id: 's2', rows: [{ student_id: 's2', name: 'أحمد', prayer: 'fajr', status: 'not_prayed' }] } },
      ],
    },
    { fallback_required: true, upserts: [{ id: 's3', row: { id: 's3', rows: [{ student_id: 's3', name: 'تامر', prayer: 'fajr' }] } }] },
    {
      fallback_required: false,
      deletes: ['s2'],
      upserts: [],
    },
  ]);
  assert.deepEqual(merged.map((c) => `${c.student_id}:${c.prayer}`), ['s1:fajr', 's1:isha']);
});

test('translateContestV2Error maps SQL/RPC errors to clear Arabic messages', () => {
  assert.match(R.translateContestV2Error({ code: '40001', message: 'revision mismatch' }), /حدّث كشف اليوم/);
  assert.match(R.translateContestV2Error({ code: '42501', message: 'permission denied' }), /صلاحية/);
  assert.match(R.translateContestV2Error({ status: 403, message: 'forbidden' }), /صلاحية/);
  assert.match(R.translateContestV2Error({ code: 'PGRST202', message: 'Could not find the function' }), /غير مفعّلة/);
  assert.match(R.translateContestV2Error({ message: 'day is suspended' }), /معلّق/);
  assert.match(R.translateContestV2Error({ message: 'invalid mosque name' }), /المسجد/);
  assert.match(R.translateContestV2Error({ message: 'past_window' }), /مهلة/);
  assert.match(R.translateContestV2Error({ code: '23505', message: 'duplicate key' }), /سابقًا/);
  assert.match(R.translateContestV2Error({ message: 'Failed to fetch' }), /الاتصال/);
  assert.equal(R.translateContestV2Error({ message: 'خطأ مخصص' }), 'خطأ مخصص');
  assert.equal(R.translateContestV2Error(null, 'تعذر'), 'تعذر');
});
