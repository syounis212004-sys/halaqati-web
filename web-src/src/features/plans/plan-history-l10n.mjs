/* G06: Centralized Arabic localization for plan history, archive lines,
   statuses, plan/phase types, actions, transitions, and period labels.
   Matches Halaqati Web conventions (native/plans.js, native/phases.js, rc27/guardian.js). */

export const AR_MONTHS = Object.freeze([
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
]);

export const PLAN_TYPE_AR = Object.freeze({
  hifz: 'حفظ',
  new_hifz: 'حفظ جديد',
  review: 'مراجعة',
  review_near: 'مراجعة قريبة',
  review_far: 'تثبيت',
  sard: 'سرد',
  tathbit: 'تثبيت',
  tilawah: 'تلاوة',
  test: 'اختبار',
});

export const PLAN_STATUS_AR = Object.freeze({
  draft: 'مسودة',
  not_started: 'لم تبدأ',
  scheduled: 'مجدولة',
  active: 'فعالة',
  paused: 'موقفة',
  ended: 'منتهية',
  completed: 'مكتملة',
  complete: 'مكتملة',
  complete_early: 'مكتملة مبكرًا',
  skipped: 'مستثناة',
  archived: 'مؤرشفة',
  cancelled: 'ملغاة',
  expired: 'منتهية',
  inactive: 'غير نشط',
  suspended: 'موقوف',
  withdrawn: 'منسحب',
});

export const PLAN_ACTION_AR = Object.freeze({
  created: 'إنشاء خطة',
  updated: 'تعديل خطة',
  activated: 'تفعيل خطة',
  paused: 'إيقاف مؤقت',
  resumed: 'استئناف خطة',
  archived: 'أرشفة خطة',
  restored: 'استعادة خطة',
  deleted: 'حذف خطة',
  completed: 'إتمام خطة',
  auto_extension: 'تمديد تلقائي',
  phase_started: 'بدء مرحلة',
  phase_completed: 'إنهاء مرحلة',
  phase_transition: 'انتقال بين مراحل',
  range_rebased: 'إعادة ضبط النطاق',
  override_applied: 'تجاوز فردي للطالب',
});

const norm = (v) => String(v ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');

export function localizePlanType(raw, fallback = 'خطة') {
  const k = norm(raw);
  return k ? (PLAN_TYPE_AR[k] || fallback) : fallback;
}

export function localizePlanStatus(raw, fallback = 'غير محدد') {
  const k = norm(raw);
  return k ? (PLAN_STATUS_AR[k] || fallback) : fallback;
}

export function localizePlanAction(raw, fallback = 'تحديث خطة') {
  const k = norm(raw);
  return k ? (PLAN_ACTION_AR[k] || fallback) : fallback;
}

export function formatPlanMonthAr(value, fallback = 'شهر سابق') {
  const m = String(value ?? '').trim().match(/^(\d{4})[-/](\d{1,2})/);
  if (!m) return fallback;
  const year = m[1];
  const monthIdx = Number(m[2]) - 1;
  if (!Number.isInteger(monthIdx) || monthIdx < 0 || monthIdx > 11) return fallback;
  return `${AR_MONTHS[monthIdx]} ${year}`;
}

export function formatPlanHistoryTransition(fromStatus, toStatus) {
  if (!fromStatus && !toStatus) return '';
  if (!fromStatus) return localizePlanStatus(toStatus);
  if (!toStatus) return localizePlanStatus(fromStatus);
  return `${localizePlanStatus(fromStatus)} ← ${localizePlanStatus(toStatus)}`;
}

/**
 * Formats a plan history / archive row into localized display fields.
 * Safe against raw English keys leaking into UI.
 */
export function formatPlanHistoryLine(row = {}) {
  const target = Number(row.target_pages) || 0;
  const done = Number(row.done_pages) || 0;
  const sardTarget = Number(row.sard_target_pages) || 0;
  const sardDone = Number(row.sard_done_pages) || 0;
  const pct = target > 0.001 ? Math.max(0, Math.min(100, (done * 100) / target)) : 0;
  const complete = done + 0.001 >= target && (sardTarget <= 0.001 || sardDone + 0.001 >= sardTarget);

  const typeLabel = localizePlanType(row.plan_type || row.phase_type, 'الخطة الذكية');
  const title = String(row.title || row.plan_title || '').trim() || `خطة ${typeLabel}`;
  const statusLabel = row.status
    ? localizePlanStatus(row.status, complete ? 'مكتملة' : 'منتهية')
    : (complete ? 'مكتملة' : 'منتهية');

  const monthLabel = formatPlanMonthAr(row.period_month || row.event_date || row.start_date);
  const actionLabel = row.event_type || row.action ? localizePlanAction(row.event_type || row.action) : '';
  const transitionLabel = (row.from_status || row.to_status)
    ? formatPlanHistoryTransition(row.from_status, row.to_status)
    : '';

  return {
    monthLabel,
    title,
    typeLabel,
    statusLabel,
    actionLabel,
    transitionLabel,
    complete,
    pct: Math.round(pct * 100) / 100,
    progressLabel: target > 0.001 ? `${typeLabel}: ${Math.round(done * 100) / 100} / ${Math.round(target * 100) / 100} ص · ${Math.round(pct * 100) / 100}٪` : '',
    sardLabel: (sardTarget > 0.001 || sardDone > 0.001) ? `السرد: ${Math.round(sardDone * 100) / 100} / ${Math.round(sardTarget * 100) / 100} ص` : '',
    qualityLabel: row.quality != null ? `${Math.round(Number(row.quality) * 100) / 100}٪` : '—',
  };
}
