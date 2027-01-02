/* G02: Prayer Competitions V2 — Recorder Assignment validation & payload builder
   for public.contest_v2_assign_recorder. Exposed alongside ContestRules in main.js. */
import { isUuidV2, LIMITS } from './rules.mjs';

/** Validates recorder assignment input. Returns empty object when valid. */
export function validateAssignRecorderDraft(draft) {
  const d = draft && typeof draft === 'object' ? draft : {};
  const e = {};
  const opId = String(d.p_op ?? d.op_id ?? '').trim();
  if (!isUuidV2(opId)) e.p_op = 'معرّف عدم التكرار (p_op) غير صالح';
  const contestId = String(d.p_contest ?? d.contest_id ?? '').trim();
  if (!isUuidV2(contestId)) e.p_contest = 'معرّف المسابقة غير صالح';
  const userId = String(d.p_user ?? d.user_id ?? '').trim();
  if (!isUuidV2(userId)) e.p_user = 'معرّف الراصد (UUID) غير صالح';
  const reason = String(d.p_reason ?? d.reason ?? '').trim();
  if (reason.length < LIMITS.reason[0] || reason.length > LIMITS.reason[1]) {
    e.p_reason = `اكتب سبب التعيين أو الإلغاء (${LIMITS.reason[0]}–${LIMITS.reason[1]} حرفًا)`;
  }
  return e;
}

/** Exact validated payload for public.contest_v2_assign_recorder. */
export function buildAssignRecorderPayload(draft) {
  const errs = validateAssignRecorderDraft(draft);
  const firstKey = Object.keys(errs)[0];
  if (firstKey) throw new Error(errs[firstKey]);
  const d = draft;
  return {
    p_op: String(d.p_op ?? d.op_id).trim(),
    p_contest: String(d.p_contest ?? d.contest_id).trim(),
    p_user: String(d.p_user ?? d.user_id).trim(),
    p_active: d.p_active !== false && d.active !== false,
    p_reason: String(d.p_reason ?? d.reason).trim(),
  };
}
