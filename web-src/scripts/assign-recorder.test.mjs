import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateAssignRecorderDraft,
  buildAssignRecorderPayload,
} from '../src/features/contests/assign-recorder-rules.mjs';

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

test('G02: buildAssignRecorderPayload validates UUIDs, reason, active flag, and keeps idempotency key', () => {
  assert.deepEqual(validateAssignRecorderDraft({
    p_op: uuid(90),
    p_contest: uuid(91),
    p_user: uuid(92),
    p_reason: 'تعيين راصد بديل للفجر',
  }), {});

  const payload = buildAssignRecorderPayload({
    p_op: uuid(90),
    p_contest: uuid(91),
    p_user: `  ${uuid(92)}  `,
    p_active: true,
    p_reason: '  تعيين راصد بديل للفجر  ',
  });
  assert.deepEqual(payload, {
    p_op: uuid(90),
    p_contest: uuid(91),
    p_user: uuid(92),
    p_active: true,
    p_reason: 'تعيين راصد بديل للفجر',
  });

  const revoke = buildAssignRecorderPayload({
    p_op: uuid(93),
    p_contest: uuid(91),
    p_user: uuid(92),
    p_active: false,
    p_reason: 'انتهاء فترة التكليف',
  });
  assert.equal(revoke.p_active, false);

  assert.throws(() => buildAssignRecorderPayload({ p_op: 'bad', p_contest: uuid(91), p_user: uuid(92), p_reason: 'سبب صالح' }), /p_op/);
  assert.throws(() => buildAssignRecorderPayload({ p_op: uuid(90), p_contest: 'bad', p_user: uuid(92), p_reason: 'سبب صالح' }), /المسابقة/);
  assert.throws(() => buildAssignRecorderPayload({ p_op: uuid(90), p_contest: uuid(91), p_user: 'not-a-uuid', p_reason: 'سبب صالح' }), /الراصد/);
  assert.throws(() => buildAssignRecorderPayload({ p_op: uuid(90), p_contest: uuid(91), p_user: uuid(92), p_reason: 'لا' }), /سبب/);
});
