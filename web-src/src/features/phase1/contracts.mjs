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

  const rPass = clamp(readNum(rIn.passMark, d.recitation.passMark), 0, 100);
  const rVg = clamp(readNum(rIn.veryGoodMark, d.recitation.veryGoodMark), rPass, 100);
  const rEx = clamp(readNum(rIn.excellentMark, d.recitation.excellentMark), rVg, 100);

  const ePass = clamp(readNum(eIn.passMark, d.exams.passMark), 0, 100);
  const eGood = clamp(readNum(eIn.goodMark, d.exams.goodMark), ePass, 100);
  const eVg = clamp(readNum(eIn.veryGoodMark, d.exams.veryGoodMark), eGood, 100);
  const eEx = clamp(readNum(eIn.excellentMark, d.exams.excellentMark), eVg, 100);

  return Object.freeze({
    recitation: Object.freeze({
      maxMistakesPerPage: clamp(readInt(rIn.maxMistakesPerPage, d.recitation.maxMistakesPerPage), 0, 15),
      maxPromptsPerPage: clamp(readInt(rIn.maxPromptsPerPage, d.recitation.maxPromptsPerPage), 0, 30),
      mistakePenalty: clamp(readNum(rIn.mistakePenalty, d.recitation.mistakePenalty), 0, 100),
      promptPenalty: clamp(readNum(rIn.promptPenalty, d.recitation.promptPenalty), 0, 100),
      passMark: rPass,
      veryGoodMark: rVg,
      excellentMark: rEx,
    }),
    exams: Object.freeze({
      passMark: ePass,
      goodMark: eGood,
      veryGoodMark: eVg,
      excellentMark: eEx,
      mistakeWeight: clamp(readNum(eIn.mistakeWeight, d.exams.mistakeWeight), 0, 50),
      hesitationWeight: clamp(readNum(eIn.hesitationWeight, d.exams.hesitationWeight), 0, 50),
      promptWeight: clamp(readNum(eIn.promptWeight, d.exams.promptWeight), 0, 50),
    }),
    tilawah: Object.freeze({
      jaliPenalty: clamp(readNum(tIn.jaliPenalty, d.tilawah.jaliPenalty), 0, 50),
      khafiPenalty: clamp(readNum(tIn.khafiPenalty, d.tilawah.khafiPenalty), 0, 50),
      ghunnaMaddPenalty: clamp(readNum(tIn.ghunnaMaddPenalty, d.tilawah.ghunnaMaddPenalty), 0, 50),
      passMark: clamp(readNum(tIn.passMark, d.tilawah.passMark), 0, 100),
    }),
  });
}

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

export function computeRecitationSafetyWithRules({ pages = 0, mistakes = 0, prompts = 0 } = {}, rules) {
  const n = normalizeTeacherGradingRules(rules).recitation;
  const p = Math.max(0, readNum(pages, 0));
  const m = Math.max(0, readNum(mistakes, 0));
  const pr = Math.max(0, readNum(prompts, 0));
  const safety = p <= 0 ? 100 : clamp(Math.round((100 - (n.mistakePenalty * m + n.promptPenalty * pr) / p) * 10) / 10, 0, 100);
  const label = safety >= n.excellentMark ? 'ممتاز' : safety >= n.veryGoodMark ? 'جيد جداً' : safety >= n.passMark ? 'جيد' : 'يحتاج إعادة';
  return { safety, label, passed: safety >= n.passMark };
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
