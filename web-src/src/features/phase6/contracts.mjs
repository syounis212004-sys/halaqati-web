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

export function computeNoPlanCount(students = [], smartPlans = [], todayIso = '', programHalaqaIds = null) {
  const plans = Array.isArray(smartPlans) ? smartPlans : [];
  if (!plans.length) return 0;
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

const toNonNegInt = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);

export function computeOrgAttentionSummary({
  todayIso,
  students = [],
  smartPlans = [],
  pendingApprovals = [],
  pendingApprovalsCount = null,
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

  const resolvedPending = pendingApprovalsCount != null
    ? toNonNegInt(pendingApprovalsCount)
    : (Array.isArray(pendingApprovals) ? pendingApprovals.length : 0);
  const resolvedNoPlan = noPlanCount != null ? toNonNegInt(noPlanCount) : 0;
  const resolvedNoGuardian = noGuardianCount != null ? toNonNegInt(noGuardianCount) : 0;
  const resolvedRouteDone = routeDoneCount != null ? toNonNegInt(routeDoneCount) : 0;

  const totalAttention = missingIdentityCount
    + plansEndingSoonCount
    + inactiveWithActivePlanCount
    + resolvedPending
    + resolvedNoPlan
    + resolvedNoGuardian
    + resolvedRouteDone;

  return {
    noPlanCount: resolvedNoPlan,
    noGuardianCount: resolvedNoGuardian,
    routeDoneCount: resolvedRouteDone,
    missingIdentityCount,
    plansEndingSoonCount,
    inactiveWithActivePlanCount,
    pendingApprovalsCount: resolvedPending,
    totalAttention,
  };
}
