/* Halaqati Web — Phase 1 pure domain contracts (mirrors Android 2.91.70 + live Supabase RPCs).
   Zero DOM or network dependencies so unit tests run directly in Node. */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NID_RE = /^[0-9]{5,20}$/;
const ALLOWED_PHOTO_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_PHOTO_DATA_URL_LEN = 220000;

export const DEFAULT_TEACHER_GRADING_RULES = Object.freeze({
  recitation: Object.freeze({
    maxMistakesPerPage: 1,
    maxPromptsPerPage: 2,
    mistakePenalty: 20,
    promptPenalty: 5,
    passMark: 70,
    veryGoodMark: 80,
    excellentMark: 90,
  }),
  exams: Object.freeze({
    passMark: 80,
    goodMark: 85,
    veryGoodMark: 90,
    excellentMark: 95,
    mistakeWeight: 2,
    hesitationWeight: 1,
    promptWeight: 0.5,
  }),
  tilawah: Object.freeze({
    jaliPenalty: 5,
    khafiPenalty: 2.5,
    ghunnaMaddPenalty: 1,
    passMark: 70,
  }),
});

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

const readNum = (raw, fallback) => {
  if (raw == null || raw === '') return fallback;
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
  return Number.isFinite(n) ? n : fallback;
};

const readInt = (raw, fallback) => {
  const n = readNum(raw, fallback);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
};

const readOptNum = (raw) => {
  if (raw == null || raw === '' || typeof raw === 'boolean') return null;
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
  return Number.isFinite(n) ? n : null;
};

export function normalizeNationalId(raw) {
  return String(raw ?? '')
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
    .replace(/\s+/g, '');
}

export function validateInstantLinkInput({ role, nationalId }) {
  if (role !== 'guardian' && role !== 'student') {
    return { ok: false, error: 'نوع الحساب غير صالح للربط الفوري' };
  }
  const clean = normalizeNationalId(nationalId);
  if (!NID_RE.test(clean)) {
    return { ok: false, error: 'رقم هوية الطالب يجب أن يتكون من 5 إلى 20 رقمًا' };
  }
  return { ok: true, role, nationalId: clean };
}

export function normalizeTeacherGradingRules(input) {
  const src = input && typeof input === 'object' ? input : {};
  const d = DEFAULT_TEACHER_GRADING_RULES;
  const rIn = src.recitation && typeof src.recitation === 'object' ? src.recitation : {};
  const eIn = src.exams && typeof src.exams === 'object' ? src.exams : {};
  const tIn = src.tilawah && typeof src.tilawah === 'object' ? src.tilawah : {};

  const rPass = clamp(readNum(rIn.passMark ?? rIn.pass_mark, d.recitation.passMark), 0, 100);
  const rVg = clamp(readNum(rIn.veryGoodMark ?? rIn.very_good_mark ?? rIn.very_good, d.recitation.veryGoodMark), rPass, 100);
  const rEx = clamp(readNum(rIn.excellentMark ?? rIn.excellent_mark ?? rIn.excellent, d.recitation.excellentMark), rVg, 100);

  const ePass = clamp(readNum(eIn.passMark ?? eIn.pass_mark, d.exams.passMark), 0, 100);
  const eGood = clamp(readNum(eIn.goodMark ?? eIn.good_mark ?? eIn.good, d.exams.goodMark), ePass, 100);
  const eVg = clamp(readNum(eIn.veryGoodMark ?? eIn.very_good_mark ?? eIn.very_good, d.exams.veryGoodMark), eGood, 100);
  const eEx = clamp(readNum(eIn.excellentMark ?? eIn.excellent_mark ?? eIn.excellent, d.exams.excellentMark), eVg, 100);

  return Object.freeze({
    recitation: Object.freeze({
      maxMistakesPerPage: clamp(readInt(rIn.maxMistakesPerPage ?? rIn.max_mistakes_per_page, d.recitation.maxMistakesPerPage), 0, 15),
      maxPromptsPerPage: clamp(readInt(rIn.maxPromptsPerPage ?? rIn.max_prompts_per_page, d.recitation.maxPromptsPerPage), 0, 30),
      mistakePenalty: clamp(readNum(rIn.mistakePenalty ?? rIn.mistake_penalty, d.recitation.mistakePenalty), 0, 100),
      promptPenalty: clamp(readNum(rIn.promptPenalty ?? rIn.prompt_penalty, d.recitation.promptPenalty), 0, 100),
      passMark: rPass,
      veryGoodMark: rVg,
      excellentMark: rEx,
    }),
    exams: Object.freeze({
      passMark: ePass,
      goodMark: eGood,
      veryGoodMark: eVg,
      excellentMark: eEx,
      mistakeWeight: clamp(readNum(eIn.mistakeWeight ?? eIn.mistake_weight, d.exams.mistakeWeight), 0, 50),
      hesitationWeight: clamp(readNum(eIn.hesitationWeight ?? eIn.hesitation_weight, d.exams.hesitationWeight), 0, 50),
      promptWeight: clamp(readNum(eIn.promptWeight ?? eIn.prompt_weight, d.exams.promptWeight), 0, 50),
    }),
    tilawah: Object.freeze({
      jaliPenalty: clamp(readNum(tIn.jaliPenalty ?? tIn.jali_penalty, d.tilawah.jaliPenalty), 0, 50),
      khafiPenalty: clamp(readNum(tIn.khafiPenalty ?? tIn.khafi_penalty, d.tilawah.khafiPenalty), 0, 50),
      ghunnaMaddPenalty: clamp(readNum(tIn.ghunnaMaddPenalty ?? tIn.ghunna_madd_penalty, d.tilawah.ghunnaMaddPenalty), 0, 50),
      passMark: clamp(readNum(tIn.passMark ?? tIn.pass_mark, d.tilawah.passMark), 0, 100),
    }),
  });
}

export const normalizeGradingRules = normalizeTeacherGradingRules;

export function teacherGradingRulesFromJson(json) {
  if (!json || typeof json !== 'object') return DEFAULT_TEACHER_GRADING_RULES;
  const r = json.recitation && typeof json.recitation === 'object' ? json.recitation : {};
  const e = json.exams && typeof json.exams === 'object' ? json.exams : {};
  const t = json.tilawah && typeof json.tilawah === 'object' ? json.tilawah : {};
  return normalizeTeacherGradingRules({
    recitation: {
      maxMistakesPerPage: r.max_mistakes_per_page,
      maxPromptsPerPage: r.max_prompts_per_page,
      mistakePenalty: r.mistake_penalty,
      promptPenalty: r.prompt_penalty,
      passMark: r.pass_mark,
      veryGoodMark: r.very_good_mark,
      excellentMark: r.excellent_mark,
    },
    exams: {
      passMark: e.pass_mark,
      goodMark: e.good_mark,
      veryGoodMark: e.very_good_mark,
      excellentMark: e.excellent_mark,
      mistakeWeight: e.mistake_weight,
      hesitationWeight: e.hesitation_weight,
      promptWeight: e.prompt_weight,
    },
    tilawah: {
      jaliPenalty: t.jali_penalty,
      khafiPenalty: t.khafi_penalty,
      ghunnaMaddPenalty: t.ghunna_madd_penalty,
      passMark: t.pass_mark,
    },
  });
}

export function teacherGradingRulesToJson(rules) {
  const n = normalizeTeacherGradingRules(rules);
  return {
    version: 1,
    recitation: {
      max_mistakes_per_page: n.recitation.maxMistakesPerPage,
      max_prompts_per_page: n.recitation.maxPromptsPerPage,
      mistake_penalty: n.recitation.mistakePenalty,
      prompt_penalty: n.recitation.promptPenalty,
      pass_mark: n.recitation.passMark,
      very_good_mark: n.recitation.veryGoodMark,
      excellent_mark: n.recitation.excellentMark,
    },
    exams: {
      pass_mark: n.exams.passMark,
      good_mark: n.exams.goodMark,
      very_good_mark: n.exams.veryGoodMark,
      excellent_mark: n.exams.excellentMark,
      mistake_weight: n.exams.mistakeWeight,
      hesitation_weight: n.exams.hesitationWeight,
      prompt_weight: n.exams.promptWeight,
    },
    tilawah: {
      jali_penalty: n.tilawah.jaliPenalty,
      khafi_penalty: n.tilawah.khafiPenalty,
      ghunna_madd_penalty: n.tilawah.ghunnaMaddPenalty,
      pass_mark: n.tilawah.passMark,
    },
  };
}

export function computeRecitationSafetyWithRules(input = {}, rules) {
  const src = input && typeof input === 'object' ? input : {};
  const n = normalizeTeacherGradingRules(rules).recitation;
  const p = Math.max(0, readNum(src.pages, 0));
  const rawLines = readOptNum(src.heardLines ?? src.heard_lines);
  const lines = rawLines != null ? Math.max(0, rawLines) : p * 15;
  const failCap = Math.max(0, Math.round((n.passMark - 0.1) * 10) / 10);

  if (p <= 0 || lines <= 0) {
    return {
      safety: 0,
      evaluation: 'not_rated',
      grade: 'غير مقيّم',
      label: 'غير مقيّم',
      passed: false,
      overLimit: false,
      failCap,
    };
  }

  const m = Math.max(0, readNum(src.mistakes, 0));
  const pr = Math.max(0, readNum(src.prompts, 0));
  const allowance = Math.max(1, Math.ceil(lines / 15 - 1e-9));
  const explicitOver = Boolean(
    src.overLimitPage ||
    src.over_limit_page ||
    (Array.isArray(src.overLimitPages) && src.overLimitPages.length > 0) ||
    (Array.isArray(src.over_limit_pages) && src.over_limit_pages.length > 0)
  );
  const overByCount = m > allowance * n.maxMistakesPerPage || pr > allowance * n.maxPromptsPerPage;
  const overLimit = explicitOver || overByCount;

  const penalty = n.mistakePenalty * m + n.promptPenalty * pr;
  const rawSafety = rawLines != null ? 100 - (15 * penalty) / lines : 100 - penalty / p;
  const capped = overLimit ? Math.min(rawSafety, failCap) : rawSafety;
  const safety = clamp(Math.round(capped * 10) / 10, 0, 100);

  let evaluation;
  let grade;
  if (overLimit || safety < n.passMark) {
    evaluation = 'repeat';
    grade = 'يحتاج إعادة';
  } else if (safety >= n.excellentMark) {
    evaluation = 'excellent';
    grade = 'ممتاز';
  } else if (safety >= n.veryGoodMark) {
    evaluation = 'very_good';
    grade = 'جيد جداً';
  } else {
    evaluation = 'good';
    grade = 'جيد';
  }

  return {
    safety,
    evaluation,
    grade,
    label: grade,
    passed: evaluation !== 'repeat',
    overLimit,
    failCap,
  };
}

export function buildGradingRulesSnapshot(rules, capturedAt = new Date().toISOString()) {
  const n = normalizeTeacherGradingRules(rules);
  return Object.freeze({
    rules_version: 'teacher_v1',
    captured_at: String(capturedAt || new Date().toISOString()),
    recitation: n.recitation,
    exams: n.exams,
    tilawah: n.tilawah,
  });
}

export function resolveEffectiveGradingRules(existingEntry, currentRules) {
  if (existingEntry) {
    const snap = existingEntry.selection_data?.grading_rules_snapshot
      ?? existingEntry.grading_rules_snapshot
      ?? null;
    if (snap && typeof snap === 'object') {
      return normalizeTeacherGradingRules(snap);
    }
    // DEC-01: legacy records without a frozen snapshot keep null so historical scores are not silently mutated.
    return null;
  }
  return normalizeTeacherGradingRules(currentRules);
}

/**
 * Normalizes public.guardian_child_overview(p_student_id, p_today) payload.
 * Reads live nested student/today/month/plan/latest fields first, falling back to flat fields only when absent.
 * Preserves null for unavailable metrics instead of fabricating 0.
 */
export function normalizeStudentOverview(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const s = raw.student && typeof raw.student === 'object' ? raw.student : {};
  const t = raw.today && typeof raw.today === 'object' ? raw.today : {};
  const m = raw.month && typeof raw.month === 'object' ? raw.month : {};
  const plan = raw.plan && typeof raw.plan === 'object' ? {
    id: raw.plan.id ?? null,
    type: raw.plan.type ?? null,
    title: raw.plan.title ?? null,
    start_date: raw.plan.start_date ?? null,
    end_date: raw.plan.end_date ?? null,
    target_pages: readOptNum(raw.plan.target_pages),
    done_pages: readOptNum(raw.plan.done_pages),
    sard_target_pages: readOptNum(raw.plan.sard_target_pages),
    activities: Array.isArray(raw.plan.activities) ? raw.plan.activities : [],
  } : null;

  const student = {
    id: s.id ?? raw.student_id ?? null,
    full_name: s.full_name ?? raw.full_name ?? null,
    track: s.track ?? raw.track_code ?? raw.track ?? null,
    category_name: s.category_name ?? raw.category_name ?? null,
    halaqa_name: s.halaqa_name ?? raw.halaqa_name ?? null,
    halaqa_id: s.halaqa_id ?? raw.halaqa_id ?? null,
    halaqa_type: s.halaqa_type ?? raw.halaqa_type ?? null,
    photo_path: s.photo_path ?? raw.photo_path ?? null,
  };

  const today = {
    session_exists: t.session_exists ?? raw.session_exists ?? null,
    session_started: t.session_started ?? raw.session_started ?? null,
    attendance: t.attendance ?? raw.today_attendance ?? null,
    recited: t.recited ?? raw.today_recited ?? null,
    pages: readOptNum(t.pages ?? raw.today_pages),
    ranges: Array.isArray(t.ranges) ? t.ranges : [],
  };

  const month = {
    hifz: readOptNum(m.hifz ?? raw.hifz_pages ?? raw.month_hifz_pages),
    review: readOptNum(m.review ?? raw.review_pages ?? raw.month_review_pages),
    sard: readOptNum(m.sard ?? raw.sard_pages ?? raw.month_sard_pages),
    tathbit: readOptNum(m.tathbit ?? raw.tathbit_pages ?? raw.month_tathbit_pages),
    points: readOptNum(m.points ?? raw.points ?? raw.month_points),
    quality: readOptNum(m.quality ?? raw.quality ?? raw.month_quality),
    mistakes: readOptNum(m.mistakes ?? raw.mistakes ?? raw.month_mistakes),
    present: readOptNum(m.present ?? raw.present_days ?? raw.month_present),
    absent: readOptNum(m.absent ?? raw.absent_days ?? raw.month_absent),
    excused: readOptNum(m.excused ?? raw.excused_days ?? raw.month_excused),
    late: readOptNum(m.late ?? raw.late_days ?? raw.month_late),
    sessions: readOptNum(m.sessions ?? raw.sessions ?? raw.month_sessions),
  };

  const latest = Array.isArray(raw.latest) ? raw.latest : [];

  return {
    student,
    today,
    month,
    plan,
    latest,
    updated_at: raw.updated_at ?? null,
    // Convenience camelCase aliases for UI summary binding
    studentId: student.id,
    fullName: student.full_name,
    halaqaName: student.halaqa_name,
    trackCode: student.track,
    photoPath: student.photo_path,
    hifzPages: month.hifz,
    reviewPages: month.review,
    sardPages: month.sard,
    tathbitPages: month.tathbit,
    presentDays: month.present,
    absentDays: month.absent,
    excusedDays: month.excused,
    lateDays: month.late,
    sessionsCount: month.sessions,
    points: month.points,
    quality: month.quality,
    mistakes: month.mistakes,
  };
}

/**
 * Normalizes public.guardian_competition_board_range rows for a student.
 * Reads rank_no and total_students first, falling back to rank only when rank_no is absent.
 */
export function normalizeStudentRank(rows, studentId) {
  const list = Array.isArray(rows) ? rows : [];
  const sid = String(studentId ?? '').trim();
  const row = list.find((r) => r && sid && String(r.student_id) === sid)
    || (!sid ? list.find((r) => r && r.is_my_child === true) : null)
    || null;
  if (!row) {
    const fallbackTotal = list.length > 0 ? (readOptNum(list[0]?.total_students) ?? list.length) : null;
    return {
      rank_no: null,
      rank: null,
      total_students: fallbackTotal,
      totalStudents: fallbackTotal,
      points: null,
      pages: null,
      avg_pages: null,
    };
  }
  const rankNo = readOptNum(row.rank_no ?? row.rank);
  const total = readOptNum(row.total_students) ?? (list.length > 0 ? list.length : null);
  return {
    rank_no: rankNo,
    rank: rankNo,
    total_students: total,
    totalStudents: total,
    points: readOptNum(row.points),
    pages: readOptNum(row.pages),
    avg_pages: readOptNum(row.avg_pages),
  };
}

export function isStudentSelfRole(profile) {
  return profile?.role === 'student';
}

export function allowsOperationalProfile(profile) {
  return Boolean(profile && profile.active === true && profile.approval_status === 'approved' && !profile.frozen);
}

export function studentNavItems(unread = 0) {
  const count = Math.max(0, readInt(unread, 0));
  return [
    ['home', 'الرئيسية'],
    ['notifications', count > 0 ? `الإشعارات (${count})` : 'الإشعارات'],
    ['community', 'الإعلانات ومنتدى الحلقة'],
    ['settings', 'الإعدادات'],
  ];
}

export function studentMobileNavItems() {
  return [
    ['home', 'الرئيسية'],
    ['community', 'الإعلانات'],
    ['notifications', 'الإشعارات'],
    ['settings', 'الإعدادات'],
    ['more', 'المزيد'],
  ];
}

export function isValidStudentPhotoStoragePath(studentId, storagePath) {
  const sid = String(studentId ?? '').trim();
  if (!UUID_RE.test(sid)) return false;
  const clean = String(storagePath ?? '').trim();
  if (!clean) return true;
  if (clean.includes('..') || clean.includes('\\')) return false;
  return clean.startsWith(`${sid}/`) && clean.length > sid.length + 1;
}

export function validateStudentPhotoDataUrl(dataUrl) {
  const raw = String(dataUrl ?? '').trim();
  if (!raw) return { ok: false, error: 'اختر صورة صالحة' };
  if (raw.length > MAX_PHOTO_DATA_URL_LEN) {
    return { ok: false, error: 'حجم الصورة أكبر من الحد المسموح بعد الضغط' };
  }
  const match = /^data:([a-z0-9/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(raw);
  if (!match) return { ok: false, error: 'صيغة الصورة غير صالحة' };
  const mime = match[1].toLowerCase();
  if (!ALLOWED_PHOTO_MIMES.has(mime)) {
    return { ok: false, error: 'نوع الصورة غير مدعوم. اختر JPEG أو PNG أو WEBP.' };
  }
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  return { ok: true, mime, ext, base64: match[2].replace(/\s+/g, '') };
}

export function canCreateHalaqa(profile) {
  if (!allowsOperationalProfile(profile)) return false;
  if (profile.role === 'admin' || profile.role === 'supervisor') return true;
  return profile.role === 'teacher' && Boolean(String(profile.association_id || '').trim());
}

export function canConfirmAccountDelete(typedText, role) {
  if (role === 'admin') return false;
  return String(typedText ?? '').trim() === 'حذف';
}

export function normalizeGuardianLinks(rows, guardianAccounts = []) {
  const byId = new Map();
  for (const a of Array.isArray(guardianAccounts) ? guardianAccounts : []) {
    if (a && a.id) byId.set(String(a.id), a);
  }
  const seen = new Set();
  const out = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const gid = String(row?.guardian_id ?? '').trim();
    if (!gid || seen.has(gid)) continue;
    seen.add(gid);
    const acc = byId.get(gid) || null;
    out.push({
      guardian_id: gid,
      is_primary: Boolean(row?.is_primary),
      relation: String(row?.relation || 'ولي أمر'),
      full_name: acc?.full_name || row?.full_name || acc?.email || 'ولي أمر',
      email: acc?.email || '',
      phone: acc?.phone || '',
    });
  }
  return out.sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.full_name.localeCompare(b.full_name, 'ar'));
}

export function friendlyPhase1RpcError(error) {
  const code = String(error?.code || '').trim();
  const msg = String(error?.message || error || '').trim();
  if (code === 'PGRST202' || /Could not find the function|PGRST202/i.test(msg)) {
    return 'الدالة المطلوبة غير مفعّلة على الخادم بعد. تحقّق من تطبيق الترحيل أولًا.';
  }
  if (code === '42501') {
    return 'لا تملك صلاحية تنفيذ هذا الإجراء.';
  }
  return msg || 'تعذر تنفيذ العملية حاليًا.';
}
