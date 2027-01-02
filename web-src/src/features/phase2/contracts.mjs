/* Halaqati Web — Phase 2 pure domain contracts (mirrors Android 2.91.70 + live Supabase RPCs).
   Reuses JUZ_START_PAGE/TOTAL_PAGES from native/mushaf-jump.mjs. Zero DOM or network deps. */
import { JUZ_START_PAGE, TOTAL_PAGES } from '../native/mushaf-jump.mjs';

const STRICT_ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const NON_ACTIVE_STATUSES = new Set(['inactive', 'suspended', 'withdrawn']);
const TRACK_ALLOWED_PLANS = {
  general_hifz: new Set(['hifz', 'review', 'sard']),
  sard: new Set(['hifz', 'review', 'sard']),
  tathbit: new Set(['tathbit', 'review', 'sard']),
};

// Exact ayah counts per Surah (1..114) for strict Khatm approval validation.
const SURAH_MAX_AYAH = [
  7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,
  112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,
  54,53,89,59,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,
  14,11,11,18,12,12,30,52,52,44,28,28,20,56,40,31,50,40,46,42,
  29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,
  11,8,3,9,5,4,7,3,6,3,5,4,5,6,
];

/* ---------------------------------------------------------------------
   1) Sard Juz Approvals (public.sard_juz_approvals)
   --------------------------------------------------------------------- */
export function juzPageRange(juz) {
  const j = Math.trunc(Number(juz));
  if (!Number.isInteger(j) || j < 1 || j > 30) return null;
  const start = JUZ_START_PAGE[j - 1];
  const end = j === 30 ? TOTAL_PAGES : JUZ_START_PAGE[j] - 1;
  return [start, end];
}

export function coveredSardPages(recitations) {
  const pages = new Set();
  for (const row of Array.isArray(recitations) ? recitations : []) {
    if (!row || row.activity_type !== 'sard') continue;
    const s = Number(row.start_page);
    if (!Number.isFinite(s) || s < 1) continue;
    const eRaw = row.end_page == null ? s : Number(row.end_page);
    const e = Number.isFinite(eRaw) && eRaw >= 1 ? eRaw : s;
    const low = Math.max(1, Math.min(TOTAL_PAGES, Math.trunc(Math.min(s, e))));
    const high = Math.max(1, Math.min(TOTAL_PAGES, Math.trunc(Math.max(s, e))));
    for (let p = low; p <= high; p++) pages.add(p);
  }
  return pages;
}

export function readySardJuzs(recitations, approvedJuzs = []) {
  const covered = recitations instanceof Set ? recitations : coveredSardPages(recitations);
  const approved = new Set((Array.isArray(approvedJuzs) ? approvedJuzs : [...approvedJuzs]).map((x) => Math.trunc(Number(x))));
  const ready = [];
  for (let j = 1; j <= 30; j++) {
    if (approved.has(j)) continue;
    const range = juzPageRange(j);
    if (!range) continue;
    let allCovered = true;
    for (let p = range[0]; p <= range[1]; p++) {
      if (!covered.has(p)) { allCovered = false; break; }
    }
    if (allCovered) ready.push(j);
  }
  return ready;
}

export function buildSardJuzApprovalPayload({ studentId, halaqaId = null, juz, approvedOn, note = null, approvedBy = null } = {}) {
  const sid = String(studentId ?? '').trim();
  const j = Math.trunc(Number(juz));
  if (!sid) throw new Error('معرّف الطالب مطلوب');
  if (!Number.isInteger(j) || j < 1 || j > 30) throw new Error('رقم الجزء يجب أن يكون بين 1 و30');
  const cleanDate = isStrictIsoDate(approvedOn) ? approvedOn : new Date().toISOString().slice(0, 10);
  const cleanNote = String(note ?? '').trim() || null;
  return {
    student_id: sid,
    halaqa_id: String(halaqaId ?? '').trim() || null,
    juz: j,
    approved_on: cleanDate,
    note: cleanNote,
    approved_by: String(approvedBy ?? '').trim() || null,
  };
}

/* ---------------------------------------------------------------------
   2) Smart Plan Quick Presets (SmartPlanQuickUi.kt)
   --------------------------------------------------------------------- */
export const SMART_PLAN_QUICK_PRESETS = Object.freeze([
  Object.freeze({
    id: 'HIFZ_ONLY',
    label: 'حفظ فقط',
    subtitle: 'حفظ جديد',
    planType: 'hifz',
    enabledActivities: Object.freeze(['hifz']),
  }),
  Object.freeze({
    id: 'SARD_ONLY',
    label: 'سرد فقط',
    subtitle: 'سرد مستمر',
    planType: 'hifz',
    enabledActivities: Object.freeze(['sard']),
  }),
  Object.freeze({
    id: 'HIFZ_AND_SARD',
    label: 'حفظ وسرد معًا',
    subtitle: 'مساران معًا',
    planType: 'hifz',
    enabledActivities: Object.freeze(['hifz', 'sard']),
  }),
  Object.freeze({
    id: 'REVIEW_ONLY',
    label: 'مراجعة فقط',
    subtitle: 'قريبة وبعيدة',
    planType: 'review',
    enabledActivities: Object.freeze(['review']),
  }),
]);

export function detectQuickPreset(type, enabledActivities = []) {
  const acts = new Set(Array.isArray(enabledActivities) ? enabledActivities : [...enabledActivities]);
  if (type === 'sard') return 'SARD_ONLY';
  if (type === 'review') return 'REVIEW_ONLY';
  if (acts.has('sard') && acts.has('hifz')) return 'HIFZ_AND_SARD';
  if (acts.has('sard')) return 'SARD_ONLY';
  if (acts.has('review') && !acts.has('hifz') && !acts.has('sard')) return 'REVIEW_ONLY';
  return 'HIFZ_ONLY';
}

/* ---------------------------------------------------------------------
   3) Student Lifecycle Rules (rc_student_status_change_v1)
   --------------------------------------------------------------------- */
export function projectStudentStatus(confirmed, pending) {
  return pending && NON_ACTIVE_STATUSES.has(pending) ? pending : confirmed;
}

export function canResumePlan({
  status,
  marker,
  endDate,
  todayDate,
  sameScope,
  legacy,
  frozen,
  planType,
  track,
} = {}) {
  if (status !== 'paused' || !String(marker ?? '').trim() || !sameScope || legacy || frozen) return false;
  if (!isStrictIsoDate(endDate) || !isStrictIsoDate(todayDate) || endDate < todayDate) return false;
  const allowed = TRACK_ALLOWED_PLANS[track] || TRACK_ALLOWED_PLANS.general_hifz;
  return allowed.has(planType);
}

export function buildStatusChangeRpcArgs({
  requestId,
  studentId,
  expectedUpdatedAt,
  status,
  resumePlanId = null,
  expectedPlanUpdatedAt = null,
} = {}) {
  return {
    p_request_id: requestId,
    p_student_id: studentId,
    p_expected_updated_at: expectedUpdatedAt,
    p_status: status,
    p_resume_plan_id: resumePlanId || null,
    p_expected_plan_updated_at: expectedPlanUpdatedAt || null,
  };
}

/* ---------------------------------------------------------------------
   4) Student Quick Completion Sheet
   --------------------------------------------------------------------- */
const FIELD_LABELS = {
  national_id: 'رقم الهوية',
  date_of_birth: 'تاريخ الميلاد',
  guardian_phone: 'جوال ولي الأمر',
  category_id: 'الفئة',
};

export function missingStudentFields(student) {
  const s = student || {};
  const out = [];
  if (!String(s.national_id ?? '').trim()) out.push('national_id');
  if (!String(s.date_of_birth ?? '').trim()) out.push('date_of_birth');
  if (!String(s.guardian_phone ?? '').trim()) out.push('guardian_phone');
  if (!String(s.category_id ?? '').trim()) out.push('category_id');
  return out;
}

export function missingStudentFieldLabel(field) {
  return FIELD_LABELS[field] || String(field || '');
}

export function isStrictIsoDate(raw) {
  const m = STRICT_ISO_DATE_RE.exec(String(raw ?? '').trim());
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function isPastOrTodayIsoDate(iso, todayIso) {
  const clean = String(iso ?? '').trim();
  const ref = String(todayIso ?? new Date().toISOString().slice(0, 10)).trim();
  return isStrictIsoDate(clean) && isStrictIsoDate(ref) && clean <= ref;
}

/* ---------------------------------------------------------------------
   5) Khatm Approval (rc_stability_approve_khatm)
   --------------------------------------------------------------------- */
export const KHATM_ROUTES = Object.freeze([
  Object.freeze({ value: 'forward_surahs_forward_ayahs', label: 'من الفاتحة إلى الناس' }),
  Object.freeze({ value: 'reverse_surahs_forward_ayahs', label: 'من الناس إلى الفاتحة' }),
]);

export function maxAyahForSurah(surah) {
  const s = Math.trunc(Number(surah));
  return s >= 1 && s <= 114 ? SURAH_MAX_AYAH[s - 1] : 0;
}

export function validateKhatmApprovalInput({
  confirmed,
  reason,
  deferConfiguration = false,
  startSurah,
  startAyah,
  targetPages,
  weekdays,
} = {}) {
  if (!confirmed) return { ok: false, error: 'أكّد إتمام الطالب للقرآن الكريم أولًا' };
  const cleanReason = String(reason ?? '').trim();
  if (!cleanReason) return { ok: false, error: 'اكتب سبب أو ملاحظة الاعتماد' };
  if (cleanReason.length > 1000) return { ok: false, error: 'سبب الاعتماد يجب ألا يتجاوز 1000 حرف' };
  if (deferConfiguration) return { ok: true };
  const s = Math.trunc(Number(startSurah));
  const a = Math.trunc(Number(startAyah));
  const maxA = maxAyahForSurah(s);
  if (!maxA) return { ok: false, error: 'اختر سورة بداية التثبيت (1–114)' };
  if (!Number.isInteger(a) || a < 1 || a > maxA) return { ok: false, error: `رقم الآية غير صالح (1–${maxA})` };
  const pages = Number(targetPages);
  if (!Number.isFinite(pages) || pages <= 0 || pages > TOTAL_PAGES) {
    return { ok: false, error: 'الهدف الشهري بالصفحات يجب أن يكون بين 1 و604' };
  }
  const days = Array.isArray(weekdays) ? weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [];
  if (!days.length) return { ok: false, error: 'اختر يوم تسميع واحد على الأقل' };
  return { ok: true };
}

export function buildKhatmApprovalRpcArgs({
  studentId,
  requestId,
  expectedTrack = 'general_hifz',
  startSurah = null,
  startAyah = null,
  route = 'forward_surahs_forward_ayahs',
  targetPages = null,
  continuous = true,
  reason = '',
  weekdays = [],
  deferConfiguration = false,
} = {}) {
  const days = [...new Set((Array.isArray(weekdays) ? weekdays : []).map((d) => Math.trunc(Number(d))).filter((d) => d >= 0 && d <= 6))].sort((a, b) => a - b);
  return {
    p_student_id: studentId,
    p_request_id: requestId,
    p_expected_track: expectedTrack || 'general_hifz',
    p_start_surah: deferConfiguration ? null : Math.trunc(Number(startSurah)),
    p_start_ayah: deferConfiguration ? null : Math.trunc(Number(startAyah)),
    p_route: deferConfiguration ? null : route,
    p_target_pages: deferConfiguration ? null : Number(targetPages),
    p_continuous: deferConfiguration ? null : Boolean(continuous),
    p_reason: String(reason ?? '').trim(),
    p_schedule: deferConfiguration ? null : days,
  };
}

/* ---------------------------------------------------------------------
   6) Tilawah 3-Group Unified Marks (TilawahMarks.kt + TeacherGradingRules)
   --------------------------------------------------------------------- */
export const TILAWAH_MARK_GROUPS = Object.freeze([
  Object.freeze({ key: 'LAHN_JALI', label: 'لحن جلي', shortBadge: 'ج', weight: 1.0, primaryCategory: 'word' }),
  Object.freeze({ key: 'LAHN_KHAFI', label: 'لحن خفي', shortBadge: 'خ', weight: 0.5, primaryCategory: 'makharij' }),
  Object.freeze({ key: 'GHUNNAH_MADD', label: 'غُنّة/مد', shortBadge: 'غ', weight: 0.25, primaryCategory: 'ghunnah' }),
]);

const JALI_CATS = new Set(['word', 'letter', 'harakah']);
const GHUNNAH_MADD_CATS = new Set(['madd', 'ghunnah']);

export function classifyTilawahMarkGroup(category) {
  const c = String(category ?? '').trim().toLowerCase();
  if (JALI_CATS.has(c)) return 'LAHN_JALI';
  if (GHUNNAH_MADD_CATS.has(c)) return 'GHUNNAH_MADD';
  return 'LAHN_KHAFI';
}

export function computeTilawahLiveScore(marks, gradingRules) {
  const t = gradingRules?.tilawah || {};
  const jaliPen = Number.isFinite(Number(t.jaliPenalty)) ? Number(t.jaliPenalty) : 5;
  const khafiPen = Number.isFinite(Number(t.khafiPenalty)) ? Number(t.khafiPenalty) : 2.5;
  const ghunnahPen = Number.isFinite(Number(t.ghunnaMaddPenalty)) ? Number(t.ghunnaMaddPenalty) : 1;
  const passMark = Number.isFinite(Number(t.passMark)) ? Number(t.passMark) : 70;

  let jali = 0;
  let khafi = 0;
  let ghunnahMadd = 0;
  for (const m of Array.isArray(marks) ? marks : []) {
    if (!m || m.corrected === true) continue;
    const grp = m.group || classifyTilawahMarkGroup(m.category);
    const qty = Math.max(1, Math.trunc(Number(m.occurrences || 1)));
    if (grp === 'LAHN_JALI') jali += qty;
    else if (grp === 'GHUNNAH_MADD') ghunnahMadd += qty;
    else khafi += qty;
  }
  const totalDeduction = Math.round((jali * jaliPen + khafi * khafiPen + ghunnahMadd * ghunnahPen) * 100) / 100;
  const percent = Math.max(0, Math.min(100, Math.round((100 - totalDeduction) * 10) / 10));
  const gradeLabel = percent >= 90 ? 'ممتاز' : percent >= 80 ? 'جيد جداً' : percent >= passMark ? 'جيد' : 'يحتاج إعادة';
  return {
    percent,
    gradeLabel,
    passed: percent >= passMark,
    totalDeduction,
    counts: { jali, khafi, ghunnahMadd },
  };
}
