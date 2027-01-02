/* Halaqati Web — Phase 5 UI: Subscription V2 Owner Admin Console Complete
   (Payment method upsert, receipt storage stats, decided receipts audit, styled owner dialogs). */
(function () {
  'use strict';
  if (typeof window.NX === 'undefined' || typeof state === 'undefined') return;
  const NX = window.NX;
  const P5 = window.HalaqatiPhase5;
  const P3 = window.HalaqatiPhase3;
  const P1 = window.HalaqatiPhase1;
  if (!P5) return;

  const h = NX.h || ((v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const say = (m) => { try { toast(m); } catch (_e) { console.log(m); } };
  const online = () => navigator.onLine && state.networkVerified !== false && !state.offline && typeof db !== 'undefined';
  const friendlyErr = (e) => (P3?.friendlySubV2Error ? P3.friendlySubV2Error(e) : (P1?.friendlyPhase1RpcError ? P1.friendlyPhase1RpcError(e) : String(e?.message || e || 'تعذر تنفيذ العملية')));
  const fmtDate = (iso) => (iso ? String(iso).slice(0, 10) : '—');

  async function callReceiptEdgeFn(body) {
    if (window.HalaqatiP3UI?.invokeReceiptFn) {
      return window.HalaqatiP3UI.invokeReceiptFn(body);
    }
    if (!online()) throw new Error('العملية تتطلب اتصالًا بالإنترنت.');
    if (!db.functions || typeof db.functions.invoke !== 'function') {
      throw new Error('خدمة التحقق من الإيصالات غير متاحة حاليًا.');
    }
    const res = await db.functions.invoke('halaqati-receipt-verify', { body });
    if (res?.data?.error) throw new Error(String(res.data.error));
    if (res?.error) {
      try {
        if (res.error.context && typeof res.error.context.json === 'function') {
          const j = await res.error.context.clone().json();
          if (j?.error) throw new Error(String(j.error));
        }
      } catch (inner) {
        if (inner !== res.error && inner?.message) throw inner;
      }
      throw res.error;
    }
    return res?.data || {};
  }

  const PM = { code: '', kind: 'wallet', titleAr: '', accountName: '', accountValue: '', branchOrNote: '', sortOrder: '0', enabled: true, saving: false, err: '' };
  const ST = { loading: false, busy: false, stats: null, decided: [], decidedErr: '', lastPurge: null, err: '', reqSeq: 0 };
  const PURGE_BATCH_LIMIT = 50;
  const PURGE_OLDER_DAYS = 30;

  function openPaymentMethodEditor(existing = null) {
    const m = existing || {};
    PM.code = m.code || '';
    PM.kind = m.kind || 'wallet';
    PM.titleAr = m.title_ar || '';
    PM.accountName = m.account_name || '';
    PM.accountValue = m.account_value || '';
    PM.branchOrNote = m.branch_or_note || '';
    PM.sortOrder = String(m.sort_order ?? 0);
    PM.enabled = m.enabled !== false;
    PM.saving = false;
    PM.err = '';
    paintPaymentMethodDlg();
  }

  function paintPaymentMethodDlg() {
    const body = `<div class="p456-stack">
      <div class="p456-two">
        <div class="p456-field"><label for="p5PmCode">الرمز (a-z / 0-9 / _)</label><input id="p5PmCode" dir="ltr" value="${h(PM.code)}" oninput="HalaqatiP5UI.setPm('code',this.value)"></div>
        <div class="p456-field"><label for="p5PmKind">النوع</label><select id="p5PmKind" onchange="HalaqatiP5UI.setPm('kind',this.value)"><option value="wallet" ${PM.kind === 'wallet' ? 'selected' : ''}>محفظة إلكترونية</option><option value="bank" ${PM.kind === 'bank' ? 'selected' : ''}>حساب بنكي</option></select></div>
      </div>
      <div class="p456-field"><label for="p5PmTitle">العنوان بالعربية</label><input id="p5PmTitle" value="${h(PM.titleAr)}" oninput="HalaqatiP5UI.setPm('titleAr',this.value)"></div>
      <div class="p456-two">
        <div class="p456-field"><label for="p5PmAccName">اسم صاحب الحساب</label><input id="p5PmAccName" value="${h(PM.accountName)}" oninput="HalaqatiP5UI.setPm('accountName',this.value)"></div>
        <div class="p456-field"><label for="p5PmAccVal">رقم المحفظة / IBAN</label><input id="p5PmAccVal" dir="ltr" value="${h(PM.accountValue)}" oninput="HalaqatiP5UI.setPm('accountValue',this.value)"></div>
      </div>
      <div class="p456-field"><label for="p5PmNote">ملاحظة أو فرع البنك</label><input id="p5PmNote" value="${h(PM.branchOrNote)}" oninput="HalaqatiP5UI.setPm('branchOrNote',this.value)"></div>
      <div class="p456-two">
        <div class="p456-field"><label for="p5PmSort">الترتيب</label><input id="p5PmSort" type="number" value="${h(PM.sortOrder)}" oninput="HalaqatiP5UI.setPm('sortOrder',this.value)"></div>
        <label class="p456-check"><input type="checkbox" ${PM.enabled ? 'checked' : ''} onchange="HalaqatiP5UI.setPm('enabled',this.checked)"><span>مفعّلة للعرض</span></label>
      </div>
      ${PM.err ? NX.notice(h(PM.err), 'danger') : ''}
    </div>`;
    NX.dialog('p5PmDlg', 'إضافة / تعديل طريقة دفع', body, {
      cls: 'ngm-dlg',
      footer: `${NX.btn('إلغاء', { kind: 'text', disabled: PM.saving, onclick: "NX.closeDialog('p5PmDlg')" })}
        ${NX.btn(PM.saving ? 'جارٍ الحفظ…' : 'حفظ الطريقة', { disabled: PM.saving, onclick: 'HalaqatiP5UI.savePm()' })}`,
    });
  }

  async function savePm() {
    if (PM.saving) return;
    if (!online()) { PM.err = 'تحتاج اتصالًا بالإنترنت.'; return paintPaymentMethodDlg(); }
    const chk = P5.validatePaymentMethodInput(PM);
    if (!chk.ok) { PM.err = chk.error; return paintPaymentMethodDlg(); }
    PM.saving = true; PM.err = ''; paintPaymentMethodDlg();
    try {
      const args = P5.buildUpsertPaymentMethodArgs(chk.value);
      const r = await db.rpc('sub_v2_upsert_payment_method', args);
      if (r.error) throw r.error;
      NX.closeDialog('p5PmDlg');
      say('تم حفظ طريقة الدفع بنجاح');
      if (window.HalaqatiP3UI?.adminTab) window.HalaqatiP3UI.adminTab('methods');
    } catch (e) {
      PM.err = friendlyErr(e);
      PM.saving = false;
      paintPaymentMethodDlg();
    }
  }

  async function openReceiptStats(opts = {}) {
    const keepLastPurge = Boolean(opts && opts.keepLastPurge);
    const seq = ++ST.reqSeq;
    ST.loading = true;
    ST.busy = false;
    ST.stats = null;
    ST.decided = [];
    ST.decidedErr = '';
    if (!keepLastPurge) ST.lastPurge = null;
    ST.err = '';
    paintReceiptStatsDlg();
    if (!online()) { ST.loading = false; ST.err = 'تحتاج اتصالًا بالإنترنت.'; return paintReceiptStatsDlg(); }
    try {
      const [sRes, dRes] = await Promise.all([
        db.rpc('sub_v2_receipt_storage_stats'),
        db.rpc('sub_v2_decided_requests_with_receipts', { p_limit: 25 }),
      ]);
      if (seq !== ST.reqSeq) return;
      if (sRes.error) throw sRes.error;
      ST.stats = P5.summarizeReceiptStats(sRes.data);
      const decidedState = P5.resolveDecidedReceiptsState
        ? P5.resolveDecidedReceiptsState(dRes, friendlyErr)
        : (dRes.error
          ? { ok: false, items: [], error: friendlyErr(dRes.error) }
          : { ok: true, items: dRes.data?.items || (Array.isArray(dRes.data) ? dRes.data : []), error: '' });
      ST.decided = decidedState.items;
      ST.decidedErr = decidedState.ok ? '' : decidedState.error;
    } catch (e) {
      if (seq !== ST.reqSeq) return;
      ST.err = friendlyErr(e);
    }
    if (seq !== ST.reqSeq) return;
    ST.loading = false;
    paintReceiptStatsDlg();
  }

  function previewDecidedReceipt(idx) {
    const r = ST.decided[idx];
    if (!r?.id) return;
    if (window.HalaqatiP3UI?.previewReceipt) {
      window.HalaqatiP3UI.previewReceipt(r.id, `إيصال: ${r.requester_name || ''}`);
      return;
    }
    callReceiptEdgeFn({ action: 'signed_url', request_id: r.id })
      .then((d) => {
        if (d?.signed_url) window.open(d.signed_url, '_blank', 'noopener,noreferrer');
      })
      .catch((e) => { ST.err = friendlyErr(e); paintReceiptStatsDlg(); });
  }

  function purgeOneReceipt(idx) {
    const r = ST.decided[idx];
    if (!r?.id || ST.busy) return;
    NX.confirm(
      'حذف صورة الإيصال',
      `هل تريد حذف صورة إيصال «${r.requester_name || r.account_id}» نهائيًا من التخزين؟ سيبقى سجل الطلب المالي محفوظًا.`,
      'حذف الصورة',
      async () => {
        if (ST.busy) return;
        ST.busy = true; ST.err = ''; paintReceiptStatsDlg();
        try {
          await callReceiptEdgeFn({ action: 'purge_receipt', request_id: r.id });
          say('تم حذف صورة الإيصال وتوفير المساحة');
          await openReceiptStats();
        } catch (e) {
          ST.err = friendlyErr(e);
          ST.busy = false;
          paintReceiptStatsDlg();
        }
      },
      { danger: true },
    );
  }

  function purgeExpiredReceipts() {
    if (ST.busy) return;
    const count = ST.stats?.purgeableCount || 0;
    NX.confirm(
      'تنظيف الإيصالات القديمة',
      `سيتم حذف صور الإيصالات المحسومة الأقدم من ${PURGE_OLDER_DAYS} يومًا (دفعة بحد أقصى ${PURGE_BATCH_LIMIT} إيصال في كل مرة)${count > 0 ? ` — المتاح تقريبًا: ${count} إيصال` : ''}. لن تُمسّ أي طلبات معلّقة أو سجلات مالية.`,
      'تنظيف الآن',
      async () => {
        if (ST.busy) return;
        ST.busy = true; ST.err = ''; paintReceiptStatsDlg();
        try {
          const data = await callReceiptEdgeFn({
            action: 'purge_expired_receipts',
            older_than_days: PURGE_OLDER_DAYS,
            limit: PURGE_BATCH_LIMIT,
          });
          let remRes = null;
          try {
            remRes = await db.rpc('sub_v2_list_purgeable_receipts', {
              p_older_than_days: PURGE_OLDER_DAYS,
              p_limit: PURGE_BATCH_LIMIT,
            });
          } catch (_remErr) {
            remRes = null;
          }
          const summary = P5.computePurgeBatchSummary
            ? P5.computePurgeBatchSummary(data, remRes, PURGE_BATCH_LIMIT)
            : {
                purged: Number(data?.purged_count) || 0,
                failed: Number(data?.failed_count) || 0,
                scanned: Number(data?.scanned_count) || 0,
                remainingCount: null,
                hasMore: (Number(data?.scanned_count) || 0) >= PURGE_BATCH_LIMIT,
                message: P5.formatPurgeResultAr ? P5.formatPurgeResultAr(data) : 'اكتمل تنظيف الدفعة الحالية من الإيصالات.',
              };
          ST.lastPurge = summary;
          say(summary.message);
          await openReceiptStats({ keepLastPurge: true });
        } catch (e) {
          ST.err = friendlyErr(e);
          ST.busy = false;
          paintReceiptStatsDlg();
        }
      },
      { danger: true },
    );
  }

  function paintReceiptStatsDlg() {
    const s = ST.stats;
    const lp = ST.lastPurge;
    const hasMoreToPurge = Boolean(lp?.hasMore || (s && s.purgeableCount > 0));
    const purgeBtnLabel = ST.busy
      ? 'جارٍ التنظيف…'
      : (lp?.hasMore
        ? `تنظيف الدفعة التالية${lp.remainingCount != null ? ` (${lp.remainingIsAtLeast ? `${lp.remainingCount}+` : lp.remainingCount} متبقٍ)` : ''}`
        : `تنظيف الإيصالات الأقدم من ${PURGE_OLDER_DAYS} يومًا${s?.purgeableCount > 0 ? ` (${s.purgeableCount})` : ''}`);

    const decidedSection = ST.decidedErr
      ? `<div class="p3-method" role="alert">
          <div class="p3-stack">
            <b>تعذر تحميل سجل الإيصالات المحسومة</b>
            <small class="p3-note">${h(ST.decidedErr)}</small>
            ${NX.btn('إعادة المحاولة', { kind: 'outlined', small: true, disabled: ST.busy, onclick: 'HalaqatiP5UI.openReceiptStats()' })}
          </div>
        </div>`
      : (ST.decided.length ? `<div class="p456-stack">${ST.decided.map((r, idx) => {
          const rawState = r.status || r.state || '';
          const stMeta = P3?.resolveRequestState ? P3.resolveRequestState(rawState) : { arabicLabel: rawState || 'غير معروف', statusKind: 'neutral' };
          const canPurge = P5.isReceiptPurgeableState ? P5.isReceiptPurgeableState(rawState) : true;
          return `<div class="p3-method">
            <div class="p3-method-head">
              <b>${h(r.requester_name || r.account_id)}</b>
              ${NX.pill(h(stMeta.arabicLabel), stMeta.statusKind)}
            </div>
            <small class="p3-note">${h(fmtDate(r.reviewed_at || r.created_at))} · مرجع: ${h(r.reference_code || '—')} · ${h(P5.formatBytesAr(r.receipt_size_bytes || 0))}</small>
            <div class="p3-tabs">
              ${NX.btn('معاينة', { kind: 'outlined', small: true, disabled: ST.busy, onclick: `HalaqatiP5UI.previewDecided(${idx})` })}
              ${canPurge ? NX.btn('حذف الصورة', { kind: 'danger', small: true, disabled: ST.busy, onclick: `HalaqatiP5UI.purgeOne(${idx})` }) : ''}
            </div>
          </div>`;
        }).join('')}</div>` : '<p class="p3-note">لا توجد إيصالات محسومة محفوظة.</p>');

    const body = ST.loading
      ? NX.skeleton(2)
      : `<div class="p456-stack">
          ${s ? `<div class="p456-kpi-grid">
            <div class="p456-kpi"><b>${s.activeCount}</b><small>إيصالات محفوظة</small></div>
            <div class="p456-kpi"><b>${h(s.totalSizeLabel)}</b><small>الحجم الكلي</small></div>
            <div class="p456-kpi is-gold"><b>${s.purgeableCount}</b><small>قابلة للتنظيف (30 يوم)</small></div>
            <div class="p456-kpi"><b>${s.purgedCount}</b><small>منظّفة مسبقًا</small></div>
          </div>` : ''}
          ${lp ? NX.notice(h(lp.message), (lp.hasMore || lp.failed > 0) ? 'warning' : 'info') : ''}
          ${(s || lp?.hasMore) ? `<div class="p456-actions">
            ${NX.btn(purgeBtnLabel, {
              kind: 'danger',
              full: true,
              disabled: ST.busy || !hasMoreToPurge,
              onclick: 'HalaqatiP5UI.purgeExpired()',
            })}
          </div>` : ''}
          ${decidedSection}
          ${ST.err ? NX.notice(h(ST.err), 'danger') : ''}
        </div>`;
    NX.dialog('p5ReceiptDlg', 'تخزين إيصالات الاشتراك', body, {
      cls: 'ngm-dlg',
      footer: NX.btn('إغلاق', { kind: 'text', disabled: ST.busy, onclick: "NX.closeDialog('p5ReceiptDlg')" }),
    });
  }

  // Inject quick Owner Billing buttons inside the Subscription V2 Admin tab when present
  function enhanceSubAdminTab() {
    const dlg = document.getElementById('p3SubDlg');
    if (!dlg || !dlg.open) return;
    if (!dlg.querySelector('#p3WaInput') || dlg.querySelector('.p5-admin-bar')) return;
    const bar = document.createElement('div');
    bar.className = 'p456-actions p5-admin-bar';
    const b1 = document.createElement('button');
    b1.type = 'button'; b1.className = 'nx-btn nx-filled'; b1.textContent = '+ إضافة / تعديل طريقة دفع';
    b1.addEventListener('click', () => openPaymentMethodEditor(null));
    const b2 = document.createElement('button');
    b2.type = 'button'; b2.className = 'nx-btn nx-outlined'; b2.textContent = 'إحصائيات تخزين الإيصالات';
    b2.addEventListener('click', openReceiptStats);
    bar.append(b1, b2);
    dlg.querySelector('#p3WaInput').closest('.p3-stack')?.prepend(bar);
  }

  let raf = 0;
  const mo = new MutationObserver(() => {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; enhanceSubAdminTab(); });
  });
  if (document.body) mo.observe(document.body, { childList: true, subtree: true });
  else document.addEventListener('DOMContentLoaded', () => mo.observe(document.body, { childList: true, subtree: true }));

  window.HalaqatiP5UI = {
    openPaymentMethodEditor,
    setPm(k, v) { PM[k] = v; },
    savePm,
    openReceiptStats,
    previewDecided: previewDecidedReceipt,
    purgeOne: purgeOneReceipt,
    purgeExpired: purgeExpiredReceipts,
  };
})();
