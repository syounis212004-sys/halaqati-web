/* Halaqati Web — Phase 6 pure contracts: Org/Plans Attention summary from real loaded state. */

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function toUtcDay(raw) {
  const m = ISO_DATE_RE.exec(String(raw ?? '').trim().slice(0, 10));
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return Math.floor(dt.getTime() / 86400000);
}

export function daysUntilIsoDate(targetIso, todayIso) {
  const a = toUtcDay(targetIso);
  const b = toUtcDay(todayIso);
  if (a == null || b == null) return null;
  return a - b;
}

function planCoversStudent(plan, student, todayIso) {
  if (!plan || !student || !['active', 'paused', 'draft'].includes(plan.status)) return false;
  const start = String(plan.start_date || '').slice(0, 10);
  const end = plan.end_date ? String(plan.end_date).slice(0, 10) : '';
  if (todayIso && start && todayIso < start) return false;
  if (todayIso && end && todayIso > end) return false;
  if (plan.scope_type === 'category') {
    return Boolean(plan.category_id && plan.category_id === student.category_id);
  }
  if (plan.scope_type === 'halaqa') {
    return Boolean(plan.halaqa_id && plan.halaqa_id === student.halaqa_id);
  }
  return Boolean(plan.student_id && String(plan.student_id) === String(student.id));
}

export function areIdSetsEqual(a, b) {
  if (a == null && b == null) return true;
  if (!(a instanceof Set) || !(b instanceof Set)) return false;
  if (a.size !== b.size) return false;
  for (const id of a) {
    if (!b.has(id)) return false;
  }
  return true;
}

export function sortedIdSignature(ids) {
  if (ids == null) return null;
  const arr = ids instanceof Set ? [...ids] : (Array.isArray(ids) ? ids : []);
  return arr.map((v) => String(v)).sort().join('|');
}

export function computeNoPlanCount(students = [], smartPlans = null, todayIso = '', programHalaqaIds = null) {
  if (smartPlans === null || smartPlans === undefined) return null;
  const plans = Array.isArray(smartPlans) ? smartPlans : [];
  const progIds = programHalaqaIds instanceof Set
    ? programHalaqaIds
    : new Set(Array.isArray(programHalaqaIds) ? programHalaqaIds : []);
  let count = 0;
  for (const s of Array.isArray(students) ? students : []) {
    if (!s || !s.id || (s.status || 'active') !== 'active') continue;
    if (s.halaqa_id && progIds.has(s.halaqa_id)) continue;
    if (!plans.some((p) => planCoversStudent(p, s, todayIso))) count++;
  }
  return count;
}

export function computeNoGuardianCount(students = [], linkedGuardianIds = null) {
  if (linkedGuardianIds === null || linkedGuardianIds === undefined) return null;
  const linked = linkedGuardianIds instanceof Set
    ? new Set([...linkedGuardianIds].map((id) => String(id)))
    : (Array.isArray(linkedGuardianIds) ? new Set(linkedGuardianIds.map((id) => String(id))) : null);
  if (!linked) return null;
  let count = 0;
  for (const s of Array.isArray(students) ? students : []) {
    if (!s || !s.id || (s.status || 'active') !== 'active') continue;
    if (!linked.has(String(s.id))) count++;
  }
  return count;
}

export function computeRouteDoneCount(previews, error = null) {
  if (error || !Array.isArray(previews)) return null;
  let count = 0;
  for (const item of previews) {
    if (item && item.status === 'ROUTE_COMPLETE') count++;
  }
  return count;
}

export async function fetchAllStudentGuardianIds(dbClient, { pageSize = 1000, maxPages = 100 } = {}) {
  if (!dbClient || typeof dbClient.from !== 'function') {
    return { ok: false, error: new Error('Supabase client unavailable'), ids: null };
  }
  const size = Number.isFinite(pageSize) && pageSize > 0 ? Math.floor(pageSize) : 1000;
  const linked = new Set();
  let offset = 0;
  for (let page = 0; page < maxPages; page++) {
    const query = dbClient.from('student_guardians').select('student_id');
    const ordered = typeof query.order === 'function' ? query.order('student_id', { ascending: true }) : query;
    const res = await ordered.range(offset, offset + size - 1);
    if (!res || res.error) {
      return { ok: false, error: res?.error || new Error('student_guardians read failed'), ids: null };
    }
    const rows = Array.isArray(res.data) ? res.data : [];
    for (const row of rows) {
      if (row && row.student_id != null && String(row.student_id) !== '') {
        linked.add(String(row.student_id));
      }
    }
    if (rows.length < size) {
      return { ok: true, error: null, ids: linked };
    }
    offset += size;
  }
  return { ok: false, error: new Error('student_guardians pagination limit reached'), ids: null };
}

const toNonNegInt = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
const resolveNullableCount = (v) => (v === null || v === undefined ? null : toNonNegInt(v));

export function computeOrgAttentionSummary({
  todayIso,
  students = [],
  smartPlans = [],
  pendingApprovals,
  pendingApprovalsCount,
  noPlanCount = null,
  noGuardianCount = null,
  routeDoneCount = null,
} = {}) {
  const byId = new Map();
  let missingIdentityCount = 0;

  for (const s of Array.isArray(students) ? students : []) {
    if (!s || !s.id) continue;
    byId.set(String(s.id), s);
    if ((s.status || 'active') === 'active') {
      const missing = !String(s.national_id ?? '').trim()
        || !String(s.date_of_birth ?? '').trim()
        || !String(s.guardian_phone ?? '').trim()
        || !String(s.category_id ?? '').trim();
      if (missing) missingIdentityCount++;
    }
  }

  let plansEndingSoonCount = 0;
  let inactiveWithActivePlanCount = 0;
  for (const p of Array.isArray(smartPlans) ? smartPlans : []) {
    if (!p || p.status !== 'active') continue;
    const st = p.student_id ? byId.get(String(p.student_id)) : null;
    if (st && (st.status || 'active') !== 'active') {
      inactiveWithActivePlanCount++;
    }
    const left = daysUntilIsoDate(p.end_date, todayIso);
    if (left != null && left >= 0 && left <= 7) plansEndingSoonCount++;
  }

  const resolvedPending = pendingApprovalsCount !== undefined
    ? resolveNullableCount(pendingApprovalsCount)
    : (Array.isArray(pendingApprovals) ? pendingApprovals.length : null);
  const resolvedNoPlan = resolveNullableCount(noPlanCount);
  const resolvedNoGuardian = resolveNullableCount(noGuardianCount);
  const resolvedRouteDone = resolveNullableCount(routeDoneCount);

  const unavailableMetrics = [];
  if (resolvedPending === null) unavailableMetrics.push('pendingApprovalsCount');
  if (resolvedNoPlan === null) unavailableMetrics.push('noPlanCount');
  if (resolvedNoGuardian === null) unavailableMetrics.push('noGuardianCount');
  if (resolvedRouteDone === null) unavailableMetrics.push('routeDoneCount');

  const totalAttention = missingIdentityCount
    + plansEndingSoonCount
    + inactiveWithActivePlanCount
    + (resolvedPending ?? 0)
    + (resolvedNoPlan ?? 0)
    + (resolvedNoGuardian ?? 0)
    + (resolvedRouteDone ?? 0);

  return {
    noPlanCount: resolvedNoPlan,
    noGuardianCount: resolvedNoGuardian,
    routeDoneCount: resolvedRouteDone,
    missingIdentityCount,
    plansEndingSoonCount,
    inactiveWithActivePlanCount,
    pendingApprovalsCount: resolvedPending,
    unavailableMetrics,
    hasUnavailableMetrics: unavailableMetrics.length > 0,
    totalAttention,
  };
}
