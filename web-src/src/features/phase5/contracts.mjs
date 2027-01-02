/* Halaqati Web — Phase 5 pure contracts: Subscription V2 Admin payment method CRUD & receipt hygiene. */

const METHOD_CODE_RE = /^[a-z0-9_]{2,40}$/;

export function validatePaymentMethodInput(input) {
  const src = input && typeof input === 'object' ? input : {};
  const code = String(src.code ?? '').trim().toLowerCase();
  const kind = String(src.kind ?? 'wallet').trim().toLowerCase();
  const titleAr = String(src.titleAr ?? src.title_ar ?? '').trim();
  const accountName = String(src.accountName ?? src.account_name ?? '').trim().slice(0, 120);
  const accountValue = String(src.accountValue ?? src.account_value ?? '').trim().slice(0, 120);
  const branchOrNote = String(src.branchOrNote ?? src.branch_or_note ?? '').trim().slice(0, 240);
  const sortOrder = Math.trunc(Number(src.sortOrder ?? src.sort_order ?? 0)) || 0;
  const enabled = src.enabled !== false;

  if (!METHOD_CODE_RE.test(code)) return { ok: false, error: 'الرمز يجب أن يكون 2–40 حرفًا إنجليزيًا صغيرًا أو أرقامًا أو _' };
  if (kind !== 'wallet' && kind !== 'bank') return { ok: false, error: 'النوع يجب أن يكون محفظة (wallet) أو بنك (bank)' };
  if (titleAr.length < 2 || titleAr.length > 80) return { ok: false, error: 'العنوان العربي يجب أن يكون بين 2 و80 حرفًا' };
  return {
    ok: true,
    value: { code, kind, titleAr, accountName, accountValue, branchOrNote, sortOrder, enabled },
  };
}

export function buildUpsertPaymentMethodArgs(value) {
  const chk = validatePaymentMethodInput(value);
  if (!chk.ok) throw new Error(chk.error);
  const v = chk.value;
  return {
    p_code: v.code,
    p_kind: v.kind,
    p_title_ar: v.titleAr,
    p_account_name: v.accountName,
    p_account_value: v.accountValue,
    p_branch_or_note: v.branchOrNote,
    p_sort_order: v.sortOrder,
    p_enabled: v.enabled,
  };
}

export function formatBytesAr(bytes) {
  const b = Number(bytes) || 0;
  if (b <= 0) return '0 ك.ب';
  return `${Math.max(1, Math.ceil(b / 1024))} ك.ب`;
}

export function summarizeReceiptStats(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const activeCount = Math.max(0, Math.trunc(Number(r.active_count) || 0));
  const decidedActiveCount = Math.max(0, Math.trunc(Number(r.decided_active_count) || 0));
  const purgeableCount = Math.max(0, Math.trunc(Number(r.purgeable_30d_count) || 0));
  const purgedCount = Math.max(0, Math.trunc(Number(r.purged_count) || 0));
  const totalBytes = Math.max(0, Math.trunc(Number(r.total_bytes) || 0));
  const purgeableBytes = Math.max(0, Math.trunc(Number(r.purgeable_bytes) || 0));
  return {
    activeCount,
    decidedActiveCount,
    purgeableCount,
    purgedCount,
    totalBytes,
    purgeableBytes,
    totalSizeLabel: formatBytesAr(totalBytes),
    purgeableSizeLabel: formatBytesAr(purgeableBytes),
  };
}

export function isReceiptPurgeableState(rawState) {
  const s = String(rawState ?? '').trim().toLowerCase();
  return s === 'approved' || s === 'rejected';
}

export function formatPurgeResultAr(res) {
  const r = res && typeof res === 'object' ? res : {};
  const purged = Math.max(0, Math.trunc(Number(r.purged_count) || 0));
  const failed = Math.max(0, Math.trunc(Number(r.failed_count) || 0));
  const scanned = Math.max(0, Math.trunc(Number(r.scanned_count) || 0));
  if (scanned === 0 && purged === 0) return 'لا توجد إيصالات أقدم من 30 يومًا للتنظيف.';
  if (failed > 0) return `تم تنظيف ${purged} إيصال، وتعذر تنظيف ${failed} إيصال.`;
  return `تم تنظيف ${purged} إيصال من التخزين بنجاح.`;
}

/** Resolve decided receipts RPC result without swallowing errors into an empty state (F13 / E06). */
export function resolveDecidedReceiptsState(dRes, friendlyErrFn = null) {
  if (dRes?.error) {
    const msg = typeof friendlyErrFn === 'function' ? friendlyErrFn(dRes.error) : '';
    return {
      ok: false,
      items: [],
      error: String(msg || dRes.error?.message || dRes.error || '').trim() || 'تعذر تحميل سجل الإيصالات المحسومة.',
    };
  }
  const items = Array.isArray(dRes?.data?.items)
    ? dRes.data.items
    : (Array.isArray(dRes?.data) ? dRes.data : []);
  return { ok: true, items, error: '' };
}

/** Compute batch purge message and remaining count without claiming full completion when 51+ exist (F13 / T20). */
export function computePurgeBatchSummary(batchRes, remainingRes = null, batchLimit = 50) {
  const r = batchRes && typeof batchRes === 'object' ? batchRes : {};
  const purged = Math.max(0, Math.trunc(Number(r.purged_count) || 0));
  const failed = Math.max(0, Math.trunc(Number(r.failed_count) || 0));
  const scanned = Math.max(0, Math.trunc(Number(r.scanned_count) || 0));
  const lim = Math.max(1, Math.trunc(Number(batchLimit) || 50));

  let remainingCount = null;
  let hasMore = false;
  if (remainingRes && !remainingRes.error) {
    const remItems = Array.isArray(remainingRes?.data?.items)
      ? remainingRes.data.items
      : (Array.isArray(remainingRes?.data) ? remainingRes.data : []);
    remainingCount = remItems.length;
    hasMore = remainingCount > 0;
  } else if (scanned >= lim) {
    hasMore = true;
  }

  const remainingIsAtLeast = remainingCount != null && remainingCount >= lim;
  const remLabel = remainingCount != null
    ? (remainingIsAtLeast ? `${remainingCount}+` : String(remainingCount))
    : 'المزيد';

  let message;
  if (scanned === 0 && purged === 0 && !hasMore) {
    message = 'لا توجد إيصالات أقدم من 30 يومًا للتنظيف.';
  } else if (failed > 0 && hasMore) {
    message = `تم تنظيف ${purged} إيصال، وتعذر تنظيف ${failed} إيصال، وتبقّى ${remLabel} إيصال قابل للتنظيف.`;
  } else if (failed > 0) {
    message = `تم تنظيف ${purged} إيصال، وتعذر تنظيف ${failed} إيصال.`;
  } else if (hasMore) {
    message = `تم تنظيف ${purged} إيصال في هذه الدفعة. لا يزال هناك ${remLabel} إيصال قابل للتنظيف.`;
  } else {
    message = `تم تنظيف ${purged} إيصال من التخزين بنجاح.`;
  }

  return { purged, failed, scanned, remainingCount, remainingIsAtLeast, hasMore, message };
}
