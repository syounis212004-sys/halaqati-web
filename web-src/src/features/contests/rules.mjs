/* Halaqati web RC114: contest rules (port of Android ContestRules.kt). Pure logic, no DOM; the server enforces the same limits. */
export const STATUS_LABEL = { pending: 'بانتظار المدير', approved: 'معتمدة', rejected: 'مرفوضة' };
export const STATUSES = ['pending', 'approved', 'rejected'];
export const LIMITS = { name: [3, 80], title: [3, 120], conditions: [10, 2000], reward: [3, 500], reason: [3, 500] };
export const NO_HALAQA_MESSAGE = 'لم يُربط حسابك بأي حلقة بعد. سيحدد مدير النظام حلقتك عند مراجعة المسابقة.';

export const statusOf = (v) => { const s = String(v == null ? '' : v).trim().toLowerCase(); return STATUSES.includes(s) ? s : 'pending'; };

export const creatorLabel = (role) => ({ teacher: 'المحفظ', supervisor: 'المشرف', admin: 'مدير النظام' })[role] || 'المانح';

export const noHalaqaMessage = (role) => role === 'observer' ? NO_HALAQA_MESSAGE
  : role === 'admin' ? 'لا توجد حلقة فعّالة لإنشاء مسابقة لها.'
  : 'لا توجد حلقة مرتبطة بحسابك لإنشاء مسابقة. تواصل مع مدير النظام لربطك بحلقتك.';

const pad = (n, w = 2) => String(n).padStart(w, '0');
export const formatDate = (y, m, d) => `${pad(d)}-${pad(m)}-${pad(y, 4)}`;
export const dateError = (which) => `تاريخ ${which} غير صالح. اكتبه هكذا: 01-12-2026 (يوم-شهر-سنة)`;

/** Day-month-year or year-month-day, separators - / . , Arabic-Indic or Persian digits, invisible direction marks ignored. */
export function parseDate(raw) {
  const t = String(raw == null ? '' : raw).replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x6F0))
    .replace(/[‎-‏‪-‮⁦-⁩\s]/g, '');
  const m = /^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})$/.exec(t);
  if (!m) return null;
  const a = m[1], b = Number(m[2]), c = m[3];
  let y, mo, d;
  if (a.length === 4 && c.length <= 2) { y = Number(a); mo = b; d = Number(c); }
  else if (c.length === 4 && a.length <= 2) { y = Number(c); mo = b; d = Number(a); }
  else return null;
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1) return null;
  if (d > new Date(Date.UTC(y, mo, 0)).getUTCDate()) return null;
  return { y, m: mo, d };
}

const iso = (p) => `${pad(p.y, 4)}-${pad(p.m)}-${pad(p.d)}`;
/** ISO (2026-12-01) for the database; null when empty; the text unchanged when it is not a date (validate reports it). */
export function normalizeDate(raw) {
  const t = raw == null ? '' : String(raw).trim();
  if (!t) return null;
  const p = parseDate(t);
  return p ? iso(p) : t;
}

/** Field key -> Arabic message. Empty object = valid. */
export function validate(d) {
  const e = {};
  const check = (key, label, v, [min, max]) => {
    const n = String(v == null ? '' : v).trim().length;
    if (n === 0) e[key] = `${label} مطلوب`;
    else if (n < min) e[key] = `${label} قصير جدًا (الحد الأدنى ${min} أحرف)`;
    else if (n > max) e[key] = `${label} طويل جدًا (الحد الأقصى ${max} حرفًا)`;
  };
  check('name', 'اسم المسابقة', d.name, LIMITS.name);
  check('title', 'العنوان', d.title, LIMITS.title);
  check('conditions', 'الشروط', d.conditions, LIMITS.conditions);
  check('reward', 'المكافأة', d.reward, LIMITS.reward);
  const s = String(d.startsOn || '').trim() ? parseDate(d.startsOn) : null;
  const en = String(d.endsOn || '').trim() ? parseDate(d.endsOn) : null;
  if (String(d.startsOn || '').trim() && !s) e.startsOn = dateError('البداية');
  if (String(d.endsOn || '').trim() && !en) e.endsOn = dateError('النهاية');
  if (s && en && iso(en) < iso(s)) e.endsOn = 'تاريخ النهاية قبل تاريخ البداية';
  return e;
}

export const canTransition = (from, to) => from === 'pending' && (to === 'approved' || to === 'rejected');

/** null when the decision may be sent; otherwise 'transition', 'reason' or 'halaqa'. */
export function decisionError(from, to, reason, halaqaId) {
  if (!canTransition(from, to)) return 'transition';
  const n = String(reason == null ? '' : reason).trim().length;
  if (to === 'rejected' && (n < LIMITS.reason[0] || n > LIMITS.reason[1])) return 'reason';
  if (to === 'approved' && !String(halaqaId == null ? '' : halaqaId).trim()) return 'halaqa';
  return null;
}

export const pickerState = (ids) => ids.length === 0 ? 'none' : ids.length === 1 ? 'single' : 'choose';
export const filterByStatus = (items, status) => status ? items.filter((c) => c.status === status) : items;

/** Exact argument names of contest_submit (migration 20261126). */
export const buildSubmitArgs = (d, halaqaId) => ({
  p_name: String(d.name).trim(), p_title: String(d.title).trim(), p_conditions: String(d.conditions).trim(), p_reward: String(d.reward).trim(),
  p_halaqa: halaqaId || null, p_starts_on: normalizeDate(d.startsOn), p_ends_on: normalizeDate(d.endsOn),
});
/** Exact argument names of contest_decide. Only a donor is linked to the halaqa by an approval. */
export const buildDecideArgs = (id, approve, reason, halaqaId, linkDonor) => ({
  p_id: id, p_status: approve ? 'approved' : 'rejected', p_reason: String(reason || '').trim() || null,
  p_halaqa: halaqaId || null, p_link_donor: !!(approve && linkDonor),
});

/* ======================== Prayer Competitions V2 (Pro) ======================== */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const PRAYERS_V2 = Object.freeze([
  Object.freeze({ key: 'fajr', label: 'الفجر' }),
  Object.freeze({ key: 'dhuhr', label: 'الظهر' }),
  Object.freeze({ key: 'asr', label: 'العصر' }),
  Object.freeze({ key: 'maghrib', label: 'المغرب' }),
  Object.freeze({ key: 'isha', label: 'العشاء' }),
]);
export const PRAYER_V2_KEYS = Object.freeze(PRAYERS_V2.map((p) => p.key));
export const PRAYER_V2_LABEL = Object.freeze(Object.fromEntries(PRAYERS_V2.map((p) => [p.key, p.label])));

export const PRAYER_V2_FACT_STATUSES = Object.freeze(['in_mosque', 'outside_mosque', 'not_prayed']);
export const PRAYER_V2_OVERRIDE_STATUSES = Object.freeze(['excused', 'condition_unmet', 'none']);
export const PRAYER_V2_STATUS_LABEL = Object.freeze({
  unrecorded: 'غير مرصودة',
  qualified: 'محقق للشروط',
  in_mosque: 'في المسجد',
  outside_mosque: 'خارج المسجد',
  not_prayed: 'لم يصلِّ',
  excused: 'بعذر',
  condition_unmet: 'لم يحقق الشروط',
  suspended: 'معلّقة',
  none: 'إزالة الحكم الإضافي',
});

export const CONTEST_V2_SCOPE_KINDS = Object.freeze([
  Object.freeze({ key: 'halaqa', label: 'حلقة' }),
  Object.freeze({ key: 'multiple_halaqas', label: 'عدة حلقات' }),
  Object.freeze({ key: 'center', label: 'مركز' }),
  Object.freeze({ key: 'association', label: 'جمعية' }),
]);
export const CONTEST_V2_TIE_POLICIES = Object.freeze([
  Object.freeze({ key: 'shared_rank', label: 'مراكز مشتركة' }),
  Object.freeze({ key: 'streak_then_shared', label: 'الأطول استمرارًا ثم التعادل' }),
  Object.freeze({ key: 'rate_then_shared', label: 'النسبة ثم التعادل' }),
]);
export const CONTEST_V2_EXCUSE_POLICIES = Object.freeze([
  Object.freeze({ key: 'keep_in_denom', label: 'احتساب العذر دون نقطة' }),
  Object.freeze({ key: 'exclude_from_denom', label: 'استبعاد العذر من المقام' }),
]);
export const CONTEST_V2_STATUS_LABEL = Object.freeze({
  active: 'نشطة',
  upcoming: 'قادمة',
  paused: 'موقوفة مؤقتًا',
  in_review: 'قيد المراجعة',
  finalized: 'معتمدة',
  archived: 'مؤرشفة',
  cancelled: 'ملغاة',
  pending: 'بانتظار الاعتماد',
  rejected: 'مرفوضة',
});
export const CONTEST_V2_LIMITS = Object.freeze({
  ...LIMITS,
  mosque: 120,
  maxDays: 365,
  maxScopeIds: 500,
  maxBatch: 100,
  winners: [1, 5000],
  graceDays: [0, 365],
  reviewHours: [1, 8760],
  pct: [0, 100],
});

const SCOPE_KEY_SET = new Set(CONTEST_V2_SCOPE_KINDS.map((s) => s.key));
const TIE_KEY_SET = new Set(CONTEST_V2_TIE_POLICIES.map((s) => s.key));
const EXCUSE_KEY_SET = new Set(CONTEST_V2_EXCUSE_POLICIES.map((s) => s.key));
const PRAYER_KEY_SET = new Set(PRAYER_V2_KEYS);

export const isUuidV2 = (v) => UUID_RE.test(String(v == null ? '' : v).trim());

/** Current calendar day in Asia/Gaza as ISO YYYY-MM-DD. */
export function gazaTodayIso(nowDate = new Date()) {
  const d = nowDate instanceof Date ? nowDate : new Date(nowDate);
  if (Number.isNaN(d.getTime())) throw new Error('تاريخ غير صالح');
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Gaza', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** RFC-4122 v4 UUID for idempotency keys (crypto.randomUUID with safe fallback). */
export function newOpId() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const isIsoDay = (v) => {
  const s = String(v == null ? '' : v).trim();
  if (!ISO_DAY_RE.test(s)) return false;
  const p = parseDate(s);
  return !!p && iso(p) === s;
};
const dayDiffInclusive = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000) + 1;
const parseOptInt = (v) => {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const n = Number(String(v).trim());
  return Number.isInteger(n) ? n : NaN;
};
const cleanList = (v) => Array.isArray(v)
  ? [...new Set(v.map((x) => String(x == null ? '' : x).trim()).filter(Boolean))]
  : [];

/** Field -> Arabic message map for the 3-step Prayer V2 creation wizard. Empty object = valid. */
export function validateContestV2Draft(draft) {
  const d = draft && typeof draft === 'object' ? draft : {};
  const e = {};
  const opId = String(d.p_op_id ?? d.op_id ?? '').trim();
  if (!isUuidV2(opId)) e.p_op_id = 'معرّف عدم التكرار (p_op_id) غير صالح';

  const checkText = (k, label, raw, [min, max]) => {
    const n = String(raw == null ? '' : raw).trim().length;
    if (n === 0) e[k] = `${label} مطلوب`;
    else if (n < min) e[k] = `${label} قصير جدًا (الحد الأدنى ${min} أحرف)`;
    else if (n > max) e[k] = `${label} طويل جدًا (الحد الأقصى ${max} حرفًا)`;
  };
  checkText('name', 'اسم المسابقة', d.name, LIMITS.name);
  checkText('title', 'العنوان', d.title, LIMITS.title);
  checkText('conditions', 'الشروط', d.conditions, LIMITS.conditions);
  checkText('reward', 'المكافأة', d.reward, LIMITS.reward);

  const startsOn = normalizeDate(d.starts_on ?? d.startsOn);
  const endsOn = normalizeDate(d.ends_on ?? d.endsOn);
  if (!startsOn || !isIsoDay(startsOn)) e.starts_on = dateError('البداية');
  if (!endsOn || !isIsoDay(endsOn)) e.ends_on = dateError('النهاية');
  if (!e.starts_on && !e.ends_on) {
    const span = dayDiffInclusive(startsOn, endsOn);
    if (span < 1) e.ends_on = 'تاريخ النهاية قبل تاريخ البداية';
    else if (span > CONTEST_V2_LIMITS.maxDays) e.ends_on = `مدة المسابقة لا تتجاوز ${CONTEST_V2_LIMITS.maxDays} يومًا`;
  }

  const scopeKind = String(d.scope_kind ?? d.scopeKind ?? 'halaqa').trim();
  if (!SCOPE_KEY_SET.has(scopeKind)) e.scope_kind = 'نوع النطاق غير صالح';
  const scopeIds = cleanList(d.scope_ids ?? d.scopeIds);
  if (scopeIds.length === 0) e.scope_ids = 'اختر نطاق المسابقة';
  else if (scopeIds.length > CONTEST_V2_LIMITS.maxScopeIds) e.scope_ids = `الحد الأقصى للنطاقات ${CONTEST_V2_LIMITS.maxScopeIds}`;
  else if (scopeKind !== 'multiple_halaqas' && scopeIds.length !== 1) e.scope_ids = 'اختر عنصرًا واحدًا لهذا النوع من النطاق';
  else if (!scopeIds.every(isUuidV2)) e.scope_ids = 'معرّفات النطاق غير صالحة';

  const studentIdsRaw = d.student_ids ?? d.studentIds;
  if (studentIdsRaw !== null && studentIdsRaw !== undefined) {
    const sIds = cleanList(studentIdsRaw);
    if (!Array.isArray(studentIdsRaw) || sIds.length === 0) e.student_ids = 'اختر طالبًا واحدًا على الأقل أو فعّل خيار جميع الطلاب';
    else if (!sIds.every(isUuidV2)) e.student_ids = 'معرّفات الطلاب غير صالحة';
  }

  const prayers = cleanList(d.prayers);
  if (prayers.length === 0 || !prayers.every((p) => PRAYER_KEY_SET.has(p))) e.prayers = 'اختر صلاة واحدة صالحة على الأقل';

  const winners = parseOptInt(d.winners_count ?? 3);
  if (winners === null || Number.isNaN(winners) || winners < 1 || winners > 5000) e.winners_count = 'عدد المكرمين بين 1 و5000';
  const initialGrace = parseOptInt(d.initial_grace_days ?? 7);
  if (initialGrace === null || Number.isNaN(initialGrace) || initialGrace < 0 || initialGrace > 365) e.initial_grace_days = 'مهلة الرصد بين 0 و365 يومًا';
  const editGrace = parseOptInt(d.edit_grace_days ?? 3);
  if (editGrace === null || Number.isNaN(editGrace) || editGrace < 0 || editGrace > 365) e.edit_grace_days = 'مهلة التعديل بين 0 و365 يومًا';
  const reviewHours = parseOptInt(d.review_hours ?? 72);
  if (reviewHours === null || Number.isNaN(reviewHours) || reviewHours < 1 || reviewHours > 8760) e.review_hours = 'مدة المراجعة بين 1 و8760 ساعة';

  const minRate = parseOptInt(d.min_rate);
  if (minRate !== null && (Number.isNaN(minRate) || minRate < 0 || minRate > 100)) e.min_rate = 'الحد الأدنى للنسبة بين 0 و100';
  const minCov = parseOptInt(d.min_coverage);
  if (minCov !== null && (Number.isNaN(minCov) || minCov < 0 || minCov > 100)) e.min_coverage = 'الحد الأدنى للتغطية بين 0 و100';

  const tie = String(d.tie_policy ?? 'shared_rank').trim();
  if (!TIE_KEY_SET.has(tie)) e.tie_policy = 'سياسة التعادل غير صالحة';
  const excuse = String(d.excuse_policy ?? 'keep_in_denom').trim();
  if (!EXCUSE_KEY_SET.has(excuse)) e.excuse_policy = 'سياسة الأعذار غير صالحة';

  const lateRaw = d.late_join_until;
  if (lateRaw !== null && lateRaw !== undefined && String(lateRaw).trim() !== '') {
    const lateIso = normalizeDate(lateRaw);
    if (!isIsoDay(lateIso)) e.late_join_until = dateError('آخر موعد للانضمام');
    else if (!e.starts_on && !e.ends_on && (lateIso < startsOn || lateIso > endsOn)) {
      e.late_join_until = 'آخر موعد للانضمام يجب أن يكون ضمن مدة المسابقة';
    }
  }
  return e;
}

/** Exact validated argument object for public.contest_v2_create (R18 idempotency enforced). */
export function buildContestV2CreatePayload(draft) {
  const errs = validateContestV2Draft(draft);
  const firstKey = Object.keys(errs)[0];
  if (firstKey) throw new Error(errs[firstKey]);
  const d = draft;
  const opId = String(d.p_op_id ?? d.op_id).trim();
  const scopeKind = String(d.scope_kind ?? d.scopeKind ?? 'halaqa').trim();
  const scopeIds = cleanList(d.scope_ids ?? d.scopeIds).sort();
  const studentIdsRaw = d.student_ids ?? d.studentIds;
  const studentIds = studentIdsRaw === null || studentIdsRaw === undefined ? null : cleanList(studentIdsRaw).sort();
  const prayers = PRAYER_V2_KEYS.filter((k) => cleanList(d.prayers).includes(k));
  const mosques = Array.isArray(d.approved_mosques)
    ? [...new Set(d.approved_mosques.map((m) => String(m || '').trim()).filter(Boolean))]
    : typeof d.approved_mosques === 'string'
      ? [...new Set(d.approved_mosques.split(/[،,]/).map((m) => m.trim()).filter(Boolean))]
      : [];
  const lateRaw = d.late_join_until;
  const lateJoinUntil = lateRaw !== null && lateRaw !== undefined && String(lateRaw).trim() !== ''
    ? normalizeDate(lateRaw) : null;
  const minRate = parseOptInt(d.min_rate);
  const minCov = parseOptInt(d.min_coverage);

  return {
    p_op_id: opId,
    p_meta: {
      name: String(d.name).trim(),
      title: String(d.title).trim(),
      conditions: String(d.conditions).trim(),
      reward: String(d.reward).trim(),
    },
    p_scope_kind: scopeKind,
    p_scope_ids: scopeIds,
    p_student_ids: studentIds,
    p_rules: {
      starts_on: normalizeDate(d.starts_on ?? d.startsOn),
      ends_on: normalizeDate(d.ends_on ?? d.endsOn),
      timezone: String(d.timezone || 'Asia/Gaza').trim() || 'Asia/Gaza',
      prayers,
      excuse_policy: String(d.excuse_policy ?? 'keep_in_denom').trim(),
      tie_policy: String(d.tie_policy ?? 'shared_rank').trim(),
      winners_count: parseOptInt(d.winners_count ?? 3),
      initial_grace_days: parseOptInt(d.initial_grace_days ?? 7),
      edit_grace_days: parseOptInt(d.edit_grace_days ?? 3),
      review_hours: parseOptInt(d.review_hours ?? 72),
      show_rank_to_guardian: !!d.show_rank_to_guardian,
      achievement_certificates: !!d.achievement_certificates,
      min_rate: minRate,
      min_coverage: minCov,
      approved_mosques: mosques.length ? mosques : null,
      late_join_until: lateJoinUntil,
    },
  };
}

/** Validates one item for public.contest_v2_record_batch (matches Android enqueueContestV2Record). */
export function buildPrayerRecordBatchItem({ op_id, student_id, day, prayer, kind, status, mosque = null, expected_revision } = {}) {
  const op = String(op_id == null ? '' : op_id).trim();
  const sid = String(student_id == null ? '' : student_id).trim();
  const dayStr = String(day == null ? '' : day).trim();
  const p = String(prayer == null ? '' : prayer).trim();
  const k = String(kind == null ? '' : kind).trim();
  const st = String(status == null ? '' : status).trim();
  if (!isUuidV2(op)) throw new Error('معرّف العملية (op_id) غير صالح');
  if (!isUuidV2(sid)) throw new Error('معرّف الطالب غير صالح');
  if (!isIsoDay(dayStr)) throw new Error('تاريخ اليوم غير صالح (YYYY-MM-DD)');
  if (!PRAYER_KEY_SET.has(p)) throw new Error('اسم الصلاة غير صالح');
  if (k !== 'fact' && k !== 'override') throw new Error('نوع الرصد غير صالح');
  if (k === 'fact' && !PRAYER_V2_FACT_STATUSES.includes(st)) throw new Error('حالة الرصد غير صالحة');
  if (k === 'override' && !PRAYER_V2_OVERRIDE_STATUSES.includes(st)) throw new Error('حالة الحكم الإضافي غير صالحة');
  if (!Number.isInteger(expected_revision) || expected_revision < 0) throw new Error('رقم المراجعة المتوقع غير صالح');
  const trimmedMosque = mosque == null ? '' : String(mosque).trim();
  if (st === 'in_mosque') {
    if (!trimmedMosque) throw new Error('اسم المسجد مطلوب عند اختيار الصلاة في المسجد');
    if (trimmedMosque.length > CONTEST_V2_LIMITS.mosque) throw new Error(`اسم المسجد طويل جدًا (الحد الأقصى ${CONTEST_V2_LIMITS.mosque} حرفًا)`);
    return { op_id: op, student_id: sid, day: dayStr, prayer: p, kind: k, status: st, mosque: trimmedMosque, expected_revision };
  }
  if (trimmedMosque) throw new Error('لا يُرسل اسم المسجد إلا لحالة الصلاة في المسجد');
  return { op_id: op, student_id: sid, day: dayStr, prayer: p, kind: k, status: st, mosque: null, expected_revision };
}

/** Merges cursor-paginated contest_v2_delta pages into a flat list of student-prayer cells. */
export function mergeContestV2DeltaPages(pages) {
  const byStudent = new Map();
  for (const page of Array.isArray(pages) ? pages : []) {
    if (!page || page.fallback_required) continue;
    for (const delId of Array.isArray(page.deletes) ? page.deletes : []) {
      byStudent.delete(String(delId));
    }
    for (const entry of Array.isArray(page.upserts) ? page.upserts : []) {
      const id = String(entry?.id ?? entry?.row?.id ?? '');
      const cells = entry?.row?.rows;
      if (id && Array.isArray(cells)) byStudent.set(id, cells.slice());
    }
    if (!Array.isArray(page.upserts) && Array.isArray(page.rows)) {
      for (const cell of page.rows) {
        const sid = String(cell?.student_id ?? '');
        if (!sid) continue;
        const list = byStudent.get(sid) || [];
        const idx = list.findIndex((c) => c.prayer === cell.prayer);
        if (idx >= 0) list[idx] = cell;
        else list.push(cell);
        byStudent.set(sid, list);
      }
    }
  }
  const order = new Map(PRAYER_V2_KEYS.map((k, i) => [k, i]));
  const out = [];
  for (const cells of byStudent.values()) out.push(...cells);
  out.sort((a, b) => {
    const nc = String(a.name || '').localeCompare(String(b.name || ''), 'ar');
    if (nc !== 0) return nc;
    return (order.get(a.prayer) ?? 99) - (order.get(b.prayer) ?? 99);
  });
  return out;
}

/** Clear Arabic messages for Prayer Competitions V2 RPC / validation errors. */
export function translateContestV2Error(err, fallback = 'تعذر تنفيذ العملية') {
  const code = String(err?.code ?? err?.sqlState ?? '').trim();
  const status = Number(err?.status || 0);
  const msg = String(err?.message ?? err?.details ?? (typeof err === 'string' ? err : '')).trim();
  if (code === '40001' || /revision|conflict|تعارض|تغيّر السجل/i.test(msg)) {
    return 'تغيّر السجل لدى راصد آخر قبل الحفظ. حدّث كشف اليوم ثم أعد المحاولة.';
  }
  if (code === '42501' || status === 403 || code === 'PGRST301' || /permission denied|not authorized|forbidden|scope|نطاق|صلاحية/i.test(msg)) {
    return 'ليس لديك صلاحية تنفيذ هذا الإجراء أو أن السجل خارج نطاقك.';
  }
  if (code === 'PGRST202' || /Could not find the function|disabled|غير مفعّلة|no mock contest_v2_/i.test(msg)) {
    return 'مسابقات الصلاة (V2) غير مفعّلة على الخادم حاليًا.';
  }
  if (/suspend|معلّق|موقوف/i.test(msg)) {
    return 'الرصد معلّق لهذه الصلاة أو المسابقة حاليًا.';
  }
  if (/mosque|مسجد/i.test(msg)) {
    return 'تحقق من اسم المسجد (مطلوب عند اختيار «في المسجد» وضمن المساجد المعتمدة إن وُجدت).';
  }
  if (/window|grace|closed|past_window|مهلة|مغلق|منته/i.test(msg)) {
    return 'انتهت مهلة الرصد أو التعديل لهذا اليوم؛ يمكنك تقديم طلب تصحيح للمراجعة.';
  }
  if (code === '23505' || /duplicate|already exists/i.test(msg)) {
    return 'تم تسجيل هذه العملية سابقًا.';
  }
  if (/network|fetch|offline|اتصال|Failed to fetch/i.test(msg)) {
    return 'تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت ثم أعد المحاولة.';
  }
  return msg || fallback;
}
