/* Halaqati Web — Phase 3 pure contracts: Subscription V2 (mirrors Android 2.91.70 + live sub_v2_* RPCs)
   and Word Lens Arabic Unicode helpers (mirrors MushafWordLens.kt). Zero DOM or network deps. */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const SUPPORTED_MONTHS = Object.freeze([1, 3, 6, 12]);
export const MAX_RECEIPT_BYTES = 262144; // matches live storage.buckets.subscription-receipts file_size_limit
export const MAX_SOURCE_RECEIPT_BYTES = 12 * 1024 * 1024; // 12 MB client-side input cap before compression
export const TARGET_RECEIPT_BYTES = 20 * 1024; // 20 KB compression target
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

const SUB_V2_ERROR_MAP = Object.freeze({
  DECISION_CONFLICT: 'تعارض مع قرار سابق لهذا الطلب. حدّث القائمة وتحقّق من الحالة.',
  IDEMPOTENCY_CONFLICT: 'تم إرسال مفتاح طلب مختلف لنفس العملية. أعد المحاولة بعد تحديث الصفحة.',
  PENDING_ALREADY_EXISTS: 'لديك طلب تجديد قيد المراجعة بالفعل. انتظر البت فيه أولًا.',
  RECEIPT_NOT_VERIFIED: 'يجب فحص الإيصال والتحقق منه أولًا قبل اعتماد الطلب.',
  RECEIPT_NOT_FOUND: 'تعذر العثور على صورة الإيصال في التخزين.',
  RECEIPT_PURGED: 'تم حذف صورة هذا الإيصال مسبقًا.',
  AMOUNT_MISMATCH: 'المبلغ المستلم لا يطابق قيمة الطلب المطلوبة.',
  ACCOUNT_EXEMPT: 'هذا الحساب معفى من الرسوم ولا يحتاج إلى تجديد أو اعتماد.',
  ACCOUNT_NOT_ELIGIBLE: 'هذا الحساب غير مؤهل لطلبات الاشتراك المدفوعة حاليًا.',
  ROLE_CHANGED: 'تغيّر دور الحساب بعد إرسال الطلب؛ ارفض الطلب واطلب إعادة الإرسال.',
  REQUEST_NOT_PENDING: 'هذا الطلب لم يعد قيد المراجعة.',
  REQUEST_NOT_FOUND: 'لم يتم العثور على الطلب المطلوب.',
  PROOF_REQUIRED: 'أدخل رقم مرجع التحويل أو أرفق صورة الإيصال لإرسال الطلب.',
  INVALID_REFERENCE: 'رقم مرجع التحويل غير صالح (تحقّق من الطول والأحرف المسموحة).',
  VERIFIED_REFERENCE_REQUIRED: 'رقم المرجع المؤكد مطلوب وبصيغة صالحة.',
  INVALID_RECEIPT_PATH: 'مسار صورة الإيصال غير صالح. أعد اختيار الصورة والمحاولة.',
  INVALID_PAYMENT_METHOD: 'طريقة الدفع المختارة غير متاحة حاليًا. اختر طريقة أخرى.',
  INVALID_REASON: 'سبب الرفض يجب أن يكون بين 3 و500 حرف.',
  INVALID_CURSOR: 'تعذر متابعة تحميل الصفحة التالية. أعد فتح السجل.',
  INVALID_REQUEST: 'بيانات الطلب غير مكتملة أو غير صالحة.',
  INVALID_SCOPE: 'نطاق الإعفاء المحدد غير صالح.',
  EXPIRY_MUST_BE_FUTURE: 'تاريخ انتهاء الإعفاء يجب أن يكون في المستقبل.',
  TARGET_NOT_FOUND_OR_ROLE_MISMATCH: 'الجهة المستهدفة غير موجودة أو لا تطابق النطاق المختار.',
  OWNER_REQUIRED: 'هذا الإجراء متاح لمالك المنصة فقط.',
  CANNOT_PURGE_PENDING: 'لا يمكن حذف صورة إيصال لطلب لا يزال قيد المراجعة.',
  INVALID_SIZE: 'حجم صورة الإيصال غير مقبول (الحد الأقصى 256 ك.ب).',
  INVALID_IMAGE_CONTENT: 'محتوى الملف ليس صورة JPG/PNG/WebP صالحة.',
  RECEIPT_DELETE_FAILED: 'تعذر حذف صورة الإيصال من التخزين حاليًا.',
  INVALID_ACTION: 'إجراء التحقق من الإيصال غير مدعوم.',
  AUTH_REQUIRED: 'انتهت جلسة الدخول. سجّل الدخول مجددًا.',
  FORBIDDEN: 'لا تملك صلاحية تنفيذ هذا الإجراء.',
});

export function friendlySubV2Error(error) {
  const code = String(error?.code || '').trim().toUpperCase();
  const rawMsg = String(error?.message || error?.error || error || '').trim();
  const upperMsg = rawMsg.toUpperCase();
  for (const [key, ar] of Object.entries(SUB_V2_ERROR_MAP)) {
    if (upperMsg === key || upperMsg.includes(key)) return ar;
  }
  if (code === '23505') return 'يوجد سجل مطابق بالفعل أو تعارض في عدم التكرار.';
  if (code === 'PGRST202' || /COULD NOT FIND THE FUNCTION|PGRST202/i.test(rawMsg)) {
    return 'خدمة الاشتراكات غير مفعّلة على الخادم بعد. تحقّق من الترحيل.';
  }
  if (code === '42501') return 'لا تملك صلاحية تنفيذ هذا الإجراء.';
  return rawMsg || 'تعذر تنفيذ العملية حاليًا.';
}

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

export function parseMajorToMinor(raw) {
  const clean = String(raw ?? '')
    .trim()
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
    .replace(/[٬,]/g, '')
    .replace(/٫/g, '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(clean)) return null;
  const [majStr, fracStr = ''] = clean.split('.');
  const minor = Number(majStr) * 100 + Number(fracStr.padEnd(2, '0'));
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

export function validateSourceReceiptFile(file) {
  if (!file) return { ok: false, error: 'اختر صورة الإيصال أولًا' };
  const mime = String(file.type || '').trim().toLowerCase();
  const size = Number(file.size || 0);
  if (!ALLOWED_RECEIPT_MIME.includes(mime)) {
    return { ok: false, error: 'صيغة الإيصال غير مدعومة (JPG / PNG / WebP فقط)' };
  }
  if (!Number.isFinite(size) || size <= 0) {
    return { ok: false, error: 'ملف الإيصال فارغ' };
  }
  if (size > MAX_SOURCE_RECEIPT_BYTES) {
    return { ok: false, error: 'حجم الصورة الأصلية يتجاوز 12 م.ب' };
  }
  return { ok: true, mime, ext: MIME_EXT[mime] };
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
  const uid = String(accountId ?? '').trim().toLowerCase();
  const rid = String(receiptUuid ?? '').trim().toLowerCase();
  const m = String(mime ?? '').trim().toLowerCase();
  if (!isValidUuid(uid) || !isValidUuid(rid)) throw new Error('معرّف مسار الإيصال غير صالح');
  const ext = MIME_EXT[m];
  if (!ext) throw new Error('صيغة الإيصال غير مدعومة');
  return `${uid}/${rid}/receipt.${ext}`;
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

export function isPositionalWordLabel(text) {
  const s = String(text ?? '').trim();
  return /^كلمة\s+[٠-٩0-9]+\s+من\s+الآية/.test(s);
}

export function formatWordRefLabel(wordId, rawLabel = '') {
  const clean = String(rawLabel ?? '').trim();
  if (clean && isPositionalWordLabel(clean)) return clean;
  const parts = String(wordId ?? '').split(':').map((x) => Number(x));
  if (parts.length === 3 && parts.every((n) => Number.isInteger(n) && n > 0)) {
    return `سورة ${parts[0]} · آية ${parts[1]} · كلمة ${parts[2]}`;
  }
  return clean || 'كلمة قرآنية';
}

export function segmentWordGlyphs(wordText) {
  const raw = String(wordText ?? '').trim();
  if (!raw || isPositionalWordLabel(raw)) return [];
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

const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
export function toArabicDigits(value) {
  return String(value ?? '').replace(/[0-9]/g, (d) => AR_DIGITS[Number(d)]);
}

/** Exact Android MushafWordLens header pill: "آية ٢٣ · ك ١٢" */
export function formatLensHeaderPill(wordId) {
  const parts = String(wordId ?? '').split(':').map((x) => Number(x));
  if (parts.length === 3 && parts.every((n) => Number.isInteger(n) && n > 0)) {
    return `آية ${toArabicDigits(parts[1])} · ك ${toArabicDigits(parts[2])}`;
  }
  return '';
}

/** Exact Android glyph counter pill: "٠/١٨" or "٣/١٨" */
export function formatGlyphCounter(selectedIndex, total) {
  const n = Math.max(0, Math.trunc(Number(total) || 0));
  const sel = Number(selectedIndex);
  const shown = Number.isInteger(sel) && sel >= 0 && sel < n ? sel + 1 : 0;
  return `${toArabicDigits(shown)}/${toArabicDigits(n)}`;
}

/** Exact port of Android MushafWordLens.kt resolveInkHit + nearestInk (0.48 * separation). */
export function resolveWordInkHit(point, boxes) {
  if (!point || !Array.isArray(boxes) || !boxes.length) return -1;
  for (let i = boxes.length - 1; i >= 0; i--) {
    const b = boxes[i];
    if (b && point.x >= b.left && point.x <= b.right && point.y >= b.top && point.y <= b.bottom) return i;
  }
  const centres = boxes.map((b) => ({ x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 }));
  let best = -1;
  let bestDist = Infinity;
  for (let i = 0; i < centres.length; i++) {
    const d = Math.hypot(centres[i].x - point.x, centres[i].y - point.y);
    if (d < bestDist) { bestDist = d; best = i; }
  }
  if (best < 0) return -1;
  let sep = Infinity;
  for (let j = 0; j < centres.length; j++) {
    if (j === best) continue;
    const d = Math.hypot(centres[j].x - centres[best].x, centres[j].y - centres[best].y);
    if (d < sep) sep = d;
  }
  return Number.isFinite(sep) && bestDist < sep * 0.48 ? best : -1;
}

/* ---------------------------------------------------------------------
   V2.1 Task 1.3 (F08, F11/G05), Task 2.1 (G04) & Backlog G14 helpers
   --------------------------------------------------------------------- */

/** Guard against stale async responses and account switches (F08 / T03 / R09). */
export function isCurrentRequestGuard({ requestUid, currentUid, requestSeq, currentSeq, dialogOpen = true } = {}) {
  const reqU = String(requestUid ?? '').trim();
  const curU = String(currentUid ?? '').trim();
  if (!reqU || !curU || reqU !== curU) return false;
  if (!Number.isInteger(requestSeq) || !Number.isInteger(currentSeq) || requestSeq !== currentSeq) return false;
  return Boolean(dialogOpen);
}

/** Deduplicate paginated rows by id while preserving order (F11 / G05 / T18 / R10). */
export function mergePaginatedById(existing, incoming) {
  const out = [];
  const seen = new Set();
  const pushItem = (it) => {
    if (!it || typeof it !== 'object') return;
    const id = it.id != null ? String(it.id).trim() : '';
    if (id) {
      if (seen.has(id)) return;
      seen.add(id);
    }
    out.push(it);
  };
  if (Array.isArray(existing)) for (const it of existing) pushItem(it);
  if (Array.isArray(incoming)) for (const it of incoming) pushItem(it);
  return out;
}

/**
 * Safely drain cursor-paginated RPC pages ({ items, next_cursor: { created_at, id } | null }).
 * Stops on null cursor, empty page, repeated cursor, abort signal, or maxPages cap.
 */
export async function fetchAllCursorPages(
  fetchPage,
  { pageSize = 30, maxPages = 20, initialCursor = null, initialItems = [] } = {},
) {
  if (typeof fetchPage !== 'function') throw new TypeError('fetchPage must be a function');
  const limit = Math.max(1, Math.trunc(Number(pageSize) || 30));
  const cap = Math.max(1, Math.trunc(Number(maxPages) || 20));
  let items = mergePaginatedById([], initialItems);
  let cursor = initialCursor && initialCursor.created_at && initialCursor.id
    ? { created_at: initialCursor.created_at, id: initialCursor.id }
    : null;
  const seenCursors = new Set();
  if (cursor) seenCursors.add(`${cursor.created_at}|${cursor.id}`);
  let pagesFetched = 0;

  while (pagesFetched < cap) {
    const res = await fetchPage({ limit, cursor });
    if (res && res.aborted) {
      return { items, nextCursor: cursor, pagesFetched, aborted: true, exhausted: false };
    }
    const pageItems = Array.isArray(res?.items) ? res.items : (Array.isArray(res) ? res : []);
    items = mergePaginatedById(items, pageItems);
    pagesFetched += 1;

    const next = res?.next_cursor || res?.nextCursor || null;
    if (!pageItems.length || !next || !next.created_at || !next.id) {
      return { items, nextCursor: null, pagesFetched, aborted: false, exhausted: true };
    }
    const cKey = `${next.created_at}|${next.id}`;
    if (seenCursors.has(cKey)) {
      return { items, nextCursor: null, pagesFetched, aborted: false, exhausted: true };
    }
    seenCursors.add(cKey);
    cursor = { created_at: next.created_at, id: next.id };
  }

  return { items, nextCursor: cursor, pagesFetched, aborted: false, exhausted: false };
}

/** Strip internal version token (V2 / v2) from user-visible exemption reasons (G14). */
export function cleanExemptionReason(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return '';
  let cleaned = raw
    .replace(/\(\s*v2\s*\)/gi, ' ')
    .replace(/\[\s*v2\s*\]/gi, ' ')
    .replace(/(^|[\s\-–—·/:,;])v2(?=$|[\s\-–—·/:,;])/gi, '$1 ');
  cleaned = cleaned
    .replace(/\s*([\-–—·/])\s*(?=[\-–—·/]|$)/g, ' ')
    .replace(/^\s*[\-–—·/:,;]+\s*/, '')
    .replace(/\s*[\-–—·/:,;]+\s*$/, '')
    .replace(/\s*:\s*/g, ': ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned;
}

/** Format a concise Arabic label describing a selected glyph focus inside Tilawah Word Lens (G04). */
export function formatTilawahGlyphFocusLabel(index, codePoint) {
  const idx = Math.trunc(Number(index));
  const cp = Number(codePoint);
  if (!Number.isInteger(idx) || idx < 0 || !Number.isFinite(cp) || cp <= 0) return '';
  const kind = suggestWordMarkKind(cp);
  const pos = toArabicDigits(idx + 1);
  let ch = '';
  try { ch = String.fromCodePoint(cp); } catch (_e) { ch = ''; }
  const glyphShown = kind === 'harakah' ? `\u25CC${ch}` : ch;
  const kindAr = kind === 'harakah' ? 'حركة' : 'حرف';
  return `${kindAr} ${pos}${glyphShown ? ` (${glyphShown})` : ''}`.slice(0, 80);
}
