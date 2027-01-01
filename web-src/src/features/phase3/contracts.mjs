/* Halaqati Web — Phase 3 pure contracts: Subscription V2 (mirrors Android 2.91.70 + live sub_v2_* RPCs)
   and Word Lens Arabic Unicode helpers (mirrors MushafWordLens.kt). Zero DOM or network deps. */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const SUPPORTED_MONTHS = Object.freeze([1, 3, 6, 12]);
export const MAX_RECEIPT_BYTES = 262144; // matches live storage.buckets.subscription-receipts file_size_limit
export const ALLOWED_RECEIPT_MIME = Object.freeze(['image/jpeg', 'image/png', 'image/webp']);
const MIME_EXT = Object.freeze({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' });

export const SUBSCRIPTION_STATES = Object.freeze({
  exempt: Object.freeze({ wireValue: 'exempt', arabicLabel: 'معفى من الرسوم', badge: 'معفى', statusKind: 'info', isReadOnly: false }),
  trial: Object.freeze({ wireValue: 'trial', arabicLabel: 'فترة تجريبية', badge: 'تجريبي', statusKind: 'info', isReadOnly: false }),
  transition: Object.freeze({ wireValue: 'transition', arabicLabel: 'فترة انتقالية', badge: 'انتقالي', statusKind: 'warning', isReadOnly: false }),
  active: Object.freeze({ wireValue: 'active', arabicLabel: 'نشط', badge: 'نشط', statusKind: 'success', isReadOnly: false }),
  grace: Object.freeze({ wireValue: 'grace', arabicLabel: 'فترة سماح', badge: 'سماح', statusKind: 'warning', isReadOnly: false }),
  expired: Object.freeze({ wireValue: 'expired', arabicLabel: 'منتهٍ', badge: 'منتهٍ', statusKind: 'danger', isReadOnly: true }),
  pending: Object.freeze({ wireValue: 'pending', arabicLabel: 'قيد المراجعة', badge: 'مراجعة', statusKind: 'warning', isReadOnly: false }),
  account_restricted: Object.freeze({ wireValue: 'account_restricted', arabicLabel: 'حساب مقيد', badge: 'مقيّد', statusKind: 'danger', isReadOnly: true }),
});

export const PAYMENT_REQUEST_STATES = Object.freeze({
  pending: Object.freeze({ arabicLabel: 'قيد المراجعة', statusKind: 'warning' }),
  approved: Object.freeze({ arabicLabel: 'معتمد', statusKind: 'success' }),
  rejected: Object.freeze({ arabicLabel: 'مرفوض', statusKind: 'danger' }),
  unknown: Object.freeze({ arabicLabel: 'غير معروف', statusKind: 'neutral' }),
});

export const EXEMPTION_SCOPES = Object.freeze([
  Object.freeze({ value: 'halaqa', label: 'حلقة', filterLabel: 'حلقات' }),
  Object.freeze({ value: 'student', label: 'طالب', filterLabel: 'طلاب' }),
  Object.freeze({ value: 'guardian', label: 'ولي أمر', filterLabel: 'أولياء أمور' }),
  Object.freeze({ value: 'staff', label: 'محفظ / مشرف', filterLabel: 'الكادر' }),
]);

const VALID_EXEMPTION_SCOPE_SET = new Set(EXEMPTION_SCOPES.map((s) => s.value));

export const EXEMPTION_REASON_PRESETS = Object.freeze([
  'معفى من الرسوم بأمر من مسؤول النظام',
  'معفى بسبب تبرع كريم',
  'كفالة طالب / حالة خاصة',
  'كادر متطوع في الحلقات',
]);

export const EXEMPTION_PRECEDENCE_AR =
  'تُفحص الإعفاءات المباشرة على الحساب أولًا (ولي الأمر / الكادر / الطالب المستقل)، ثم إعفاء الحلقة النشط. حساب الطالب مستقل وإعفاء ولي الأمر لا يغيّر حالة حساب الطالب المستقل.';

export function isValidUuid(value) {
  return UUID_RE.test(String(value ?? '').trim());
}

export function resolveSubscriptionState(raw) {
  const key = String(raw ?? '').trim().toLowerCase();
  return SUBSCRIPTION_STATES[key] || SUBSCRIPTION_STATES.expired;
}

export function resolveRequestState(raw) {
  const key = String(raw ?? '').trim().toLowerCase();
  return PAYMENT_REQUEST_STATES[key] || PAYMENT_REQUEST_STATES.unknown;
}

export function subscriptionBadgeMeta(rawState, daysRemaining = null) {
  const st = resolveSubscriptionState(rawState);
  const d = Number(daysRemaining);
  const showDays = (st.wireValue === 'active' || st.wireValue === 'grace') && Number.isFinite(d) && d >= 0 && d <= 7;
  return {
    wireValue: st.wireValue,
    label: showDays ? `${Math.trunc(d)}ي` : st.badge,
    ariaLabel: showDays ? `${st.arabicLabel} (${Math.trunc(d)} يوم متبقٍ)` : st.arabicLabel,
    statusKind: st.statusKind,
    isReadOnly: st.isReadOnly,
  };
}

export function formatMoneyMinor(amountMinor, currency = 'ILS') {
  const n = Math.trunc(Number(amountMinor) || 0);
  const major = Math.trunc(n / 100);
  const minor = Math.abs(n % 100);
  const cur = String(currency || 'ILS').trim() || 'ILS';
  return minor === 0 ? `${major} ${cur}` : `${major}.${String(minor).padStart(2, '0')} ${cur}`;
}

export function validateReceiptFile(file) {
  if (!file) return { ok: false, error: 'اختر صورة الإيصال أولًا' };
  const mime = String(file.type || '').trim().toLowerCase();
  const size = Number(file.size || 0);
  if (!ALLOWED_RECEIPT_MIME.includes(mime)) {
    return { ok: false, error: 'صيغة الإيصال غير مدعومة (JPG / PNG / WebP فقط)' };
  }
  if (!Number.isFinite(size) || size <= 0) {
    return { ok: false, error: 'ملف الإيصال فارغ' };
  }
  if (size > MAX_RECEIPT_BYTES) {
    return { ok: false, error: 'حجم صورة الإيصال يتجاوز 256 ك.ب' };
  }
  return { ok: true, mime, ext: MIME_EXT[mime] };
}

export function buildReceiptStoragePath(accountId, receiptUuid, mime) {
  const uid = String(accountId ?? '').trim();
  const rid = String(receiptUuid ?? '').trim();
  const m = String(mime ?? '').trim().toLowerCase();
  if (!isValidUuid(uid) || !isValidUuid(rid)) throw new Error('معرّف مسار الإيصال غير صالح');
  const ext = MIME_EXT[m];
  if (!ext) throw new Error('صيغة الإيصال غير مدعومة');
  return `${uid}/${rid}.${ext}`;
}

const optStr = (v) => {
  const s = String(v ?? '').trim();
  return s || null;
};

export function buildSubmitRequestArgs({
  months,
  referenceCode = null,
  receiptObjectPath = null,
  note = null,
  idempotencyKey,
  paymentMethodId = null,
  senderInfo = null,
} = {}) {
  const m = Math.trunc(Number(months));
  if (!SUPPORTED_MONTHS.includes(m)) throw new Error('مدة الاشتراك غير مدعومة (1، 3، 6، 12 شهرًا)');
  if (!isValidUuid(idempotencyKey)) throw new Error('مفتاح عدم التكرار غير صالح');
  const path = optStr(receiptObjectPath);
  if (path && (path.includes('..') || path.startsWith('/'))) throw new Error('مسار الإيصال غير صالح');
  return {
    p_months: m,
    p_reference_code: optStr(referenceCode),
    p_receipt_object_path: path,
    p_note: optStr(note),
    p_idempotency_key: String(idempotencyKey).trim(),
    p_payment_method_id: optStr(paymentMethodId),
    p_sender_info: optStr(senderInfo),
  };
}

export function buildApproveRequestArgs({ requestId, verifiedRef, receivedMinor, note = null, idempotencyKey } = {}) {
  if (!isValidUuid(requestId)) throw new Error('معرّف الطلب غير صالح');
  const ref = String(verifiedRef ?? '').trim();
  if (!ref) throw new Error('رقم المرجع المؤكد مطلوب');
  const amount = Math.trunc(Number(receivedMinor));
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('المبلغ المستلم يجب أن يكون أكبر من صفر');
  if (!isValidUuid(idempotencyKey)) throw new Error('مفتاح عدم التكرار غير صالح');
  return {
    p_request_id: String(requestId).trim(),
    p_verified_ref: ref,
    p_received_minor: amount,
    p_note: optStr(note),
    p_idempotency_key: String(idempotencyKey).trim(),
  };
}

export function buildRejectRequestArgs({ requestId, reason, idempotencyKey } = {}) {
  if (!isValidUuid(requestId)) throw new Error('معرّف الطلب غير صالح');
  const cleanReason = String(reason ?? '').trim();
  if (cleanReason.length < 3 || cleanReason.length > 500) {
    throw new Error('سبب الرفض يجب أن يكون بين 3 و500 حرف');
  }
  if (!isValidUuid(idempotencyKey)) throw new Error('مفتاح عدم التكرار غير صالح');
  return {
    p_request_id: String(requestId).trim(),
    p_reason: cleanReason,
    p_idempotency_key: String(idempotencyKey).trim(),
  };
}

export function buildGrantExemptionArgs({ scope, targetId, reason, expiresAtIso = null, idempotencyKey } = {}) {
  const sc = String(scope ?? '').trim().toLowerCase();
  if (!VALID_EXEMPTION_SCOPE_SET.has(sc)) throw new Error('نطاق الإعفاء غير صالح');
  if (!isValidUuid(targetId)) throw new Error('معرّف الجهة المستهدفة غير صالح');
  const cleanReason = String(reason ?? '').trim();
  if (!cleanReason) throw new Error('سبب الإعفاء مطلوب');
  if (!isValidUuid(idempotencyKey)) throw new Error('مفتاح عدم التكرار غير صالح');
  return {
    p_scope: sc,
    p_target_id: String(targetId).trim(),
    p_reason: cleanReason,
    p_expires_at: optStr(expiresAtIso),
    p_idempotency_key: String(idempotencyKey).trim(),
  };
}

export function buildRevokeExemptionArgs({ exemptionId, reason = null, idempotencyKey } = {}) {
  if (!isValidUuid(exemptionId)) throw new Error('معرّف الإعفاء غير صالح');
  if (!isValidUuid(idempotencyKey)) throw new Error('مفتاح عدم التكرار غير صالح');
  return {
    p_exemption_id: String(exemptionId).trim(),
    p_reason: optStr(reason),
    p_idempotency_key: String(idempotencyKey).trim(),
  };
}

export function buildWhatsappUrl(rawPhone, text = '') {
  const digits = String(rawPhone ?? '').replace(/\D+/g, '');
  if (digits.length < 8 || digits.length > 15) return null;
  const q = String(text ?? '').trim();
  return q ? `https://wa.me/${digits}?text=${encodeURIComponent(q)}` : `https://wa.me/${digits}`;
}

/* ---------------------------------------------------------------------
   Word Lens Arabic Unicode helpers (mirrors MushafWordLens.kt)
   --------------------------------------------------------------------- */
export const TILAWAH_LENS_GROUPS = Object.freeze([
  Object.freeze({ key: 'LAHN_JALI', label: 'لحن جلي', shortBadge: 'ج', weight: '1.0', primaryCategory: 'word', accent: '#b91c1c' }),
  Object.freeze({ key: 'LAHN_KHAFI', label: 'لحن خفي', shortBadge: 'خ', weight: '0.5', primaryCategory: 'makharij', accent: '#b45309' }),
  Object.freeze({ key: 'GHUNNAH_MADD', label: 'غُنّة/مد', shortBadge: 'غ', weight: '0.25', primaryCategory: 'ghunnah', accent: '#0b5d4f' }),
]);

export function suggestWordMarkKind(codePoint) {
  const cp = Number(codePoint);
  if ((cp >= 0x064B && cp <= 0x065F) || cp === 0x0670 || (cp >= 0x06D6 && cp <= 0x06ED)) {
    return 'harakah';
  }
  return 'word';
}

export function segmentWordGlyphs(wordText) {
  const raw = String(wordText ?? '').trim();
  const out = [];
  let idx = 0;
  for (const ch of raw) {
    if (!ch.trim()) continue;
    const cp = ch.codePointAt(0);
    const suggestedKind = suggestWordMarkKind(cp);
    out.push({
      index: idx++,
      char: ch,
      codePoint: cp,
      isDiacritic: suggestedKind === 'harakah',
      suggestedKind,
    });
  }
  return out;
}
