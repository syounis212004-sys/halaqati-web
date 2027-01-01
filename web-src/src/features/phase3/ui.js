/* Halaqati Web — Phase 3 UI runtime:
   • Full Android-parity Mushaf Word Lens (Hifz + Tilawah/Tajweed, letter/harakah breakdown, Unicode auto-suggest)
   • Subscription V2 Header Badge + User Billing Dialog + Owner Admin Console
   Calls ONLY live verified Supabase sub_v2_* RPCs and subscription-receipts bucket. */
(function () {
  'use strict';
  if (typeof window.NX === 'undefined' || typeof state === 'undefined') return;

  const NX = window.NX;
  const P3 = window.HalaqatiPhase3;
  const P1 = window.HalaqatiPhase1;
  if (!P3) return;

  const h = NX.h || ((v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const say = (m) => { try { toast(m); } catch (_e) { console.log(m); } };
  const online = () => navigator.onLine && state.networkVerified !== false && !state.offline && typeof db !== 'undefined';
  const uid = () => state.user?.id || state.profile?.id || '';
  const friendlyErr = (e) => (P1?.friendlyPhase1RpcError ? P1.friendlyPhase1RpcError(e) : String(e?.message || e || 'تعذر تنفيذ العملية'));
  const makeUuid = () => (crypto?.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16); }));
  const fmtDate = (iso) => (iso ? String(iso).slice(0, 10) : '—');
  const copyText = async (txt) => {
    try { await navigator.clipboard.writeText(txt); say('تم النسخ'); }
    catch (_e) { say('تعذر النسخ التلقائي'); }
  };

  /* -------------------------------------------------------------------
     1) Full Mushaf Word Lens (MushafWordLens.kt parity — Hifz & Tilawah)
     ------------------------------------------------------------------- */
  let lensEl = null;
  let lensTrigger = null;
  let lensState = null;

  function closeWordLens(restoreFocus = false) {
    if (lensEl) { lensEl.remove(); lensEl = null; }
    if (restoreFocus && lensTrigger && lensTrigger.isConnected) {
      try { lensTrigger.focus(); } catch (_e) {}
    }
    lensTrigger = null;
    lensState = null;
  }

  function renderWordLens() {
    if (!lensState) return;
    const S = lensState;
    const ctx = S.ctx;
    const glyphs = S.glyphs;
    const isPrompt = !ctx.tilawahMode && ctx.markType === 'prompt';
    const selCls = ctx.tilawahMode ? '' : isPrompt ? 'is-prompt' : 'is-mistake';

    const glyphBtns = glyphs.length
      ? glyphs.map((g, i) => `<button type="button" class="p3-glyph-btn ${S.selected === i ? `is-selected ${selCls}` : ''}" data-glyph="${i}" aria-pressed="${S.selected === i}" aria-label="${g.isDiacritic ? 'حركة' : 'حرف'} ${h(g.char)}"><span lang="ar">${h(g.char)}</span><small>${g.isDiacritic ? 'حركة' : 'حرف'}</small></button>`).join('')
      : `<span class="p3-note">تعذر تفصيل أحرف هذه الكلمة</span>`;

    const kindRow = `<div class="p3-kind-row" role="group" aria-label="نوع التحديد">
      ${[['word', 'كلمة'], ['harakah', 'حركة'], ['ayah_start', 'بداية آية']].map(([k, lbl]) =>
        `<button type="button" class="p3-kind-chip" data-kind="${k}" aria-pressed="${S.kind === k}">${lbl}</button>`
      ).join('')}
    </div>`;

    let tilawahBlock = '';
    if (ctx.tilawahMode) {
      const existing = Array.isArray(ctx.existingMarks) ? ctx.existingMarks : [];
      tilawahBlock = `
        <div class="p3-tgroup-list" role="radiogroup" aria-label="تصنيف خطأ التلاوة">
          ${P3.TILAWAH_LENS_GROUPS.map((g) =>
            `<button type="button" class="p3-tgroup-row" role="radio" aria-checked="${S.tilawahGroup === g.key}" data-tgroup="${g.key}" style="--p3-accent:${g.accent}">
              <span class="p3-tgroup-badge">${g.shortBadge}</span><b>${g.label}</b><span class="p3-tgroup-weight">-${g.weight}</span>
            </button>`
          ).join('')}
        </div>
        <div class="p3-field"><label for="p3LensNote">ملاحظة مختصرة (اختياري)</label><input id="p3LensNote" type="text" maxlength="500" value="${h(S.note)}"></div>
        ${existing.length ? `<div class="p3-stack">${existing.map((m) =>
          `<div class="p3-existing-mark"><span>${h((ctx.categories && ctx.categories[m.category]) || m.category || 'علامة')} · ${m.correction_state === 'corrected' ? 'مصححة' : 'مفتوحة'}</span></div>`
        ).join('')}</div>` : ''}`;
    }

    const html = `<div class="p3-lens-card" role="dialog" aria-modal="true" aria-label="عدسة الكلمة">
      <div class="p3-lens-head">
        <div><h3>عدسة الكلمة</h3><small>${ctx.tilawahMode ? 'وضع التلاوة والتجويد' : isPrompt ? 'تلقين' : 'خطأ'}${ctx.page ? ` · ص ${ctx.page}` : ''}</small></div>
        ${NX.btn('إغلاق', { kind: 'text', small: true, onclick: 'HalaqatiP3UI.closeWordLens(true)' })}
      </div>
      <div class="p3-lens-canvas">
        <div class="p3-lens-word-big" lang="ar">${h(ctx.wordText || '—')}</div>
        <div class="p3-glyph-strip">${glyphBtns}</div>
        <div class="p3-glyph-nav">
          <button type="button" data-nav="-1" ${glyphs.length ? '' : 'disabled'}>الرمز السابق</button>
          <span class="p3-glyph-count">${S.selected < 0 ? 0 : S.selected + 1}/${glyphs.length}</span>
          <button type="button" data-nav="1" ${glyphs.length ? '' : 'disabled'}>الرمز التالي</button>
        </div>
      </div>
      ${kindRow}
      ${tilawahBlock}
      <div class="p3-lens-foot">
        <button type="button" class="nx-btn nx-text" data-cancel="1">إلغاء</button>
        <button type="button" class="nx-btn nx-filled" data-apply="1">اعتماد التحديد</button>
      </div>
    </div>`;

    if (!lensEl) {
      lensEl = document.createElement('div');
      lensEl.className = 'p3-lens-backdrop';
      lensEl.addEventListener('click', (e) => { if (e.target === lensEl) closeWordLens(true); });
      document.body.appendChild(lensEl);
    }
    lensEl.innerHTML = html;

    lensEl.querySelectorAll('[data-glyph]').forEach((b) => {
      b.addEventListener('click', () => {
        const i = Number(b.dataset.glyph);
        S.selected = i;
        const g = glyphs[i];
        if (g && (S.kind === 'word' || S.kind === 'harakah')) S.kind = g.suggestedKind;
        renderWordLens();
      });
    });
    lensEl.querySelectorAll('[data-nav]').forEach((b) => {
      b.addEventListener('click', () => {
        if (!glyphs.length) return;
        const dir = Number(b.dataset.nav);
        S.selected = dir < 0 ? (S.selected <= 0 ? glyphs.length - 1 : S.selected - 1) : (S.selected >= glyphs.length - 1 ? 0 : S.selected + 1);
        const g = glyphs[S.selected];
        if (g && (S.kind === 'word' || S.kind === 'harakah')) S.kind = g.suggestedKind;
        renderWordLens();
      });
    });
    lensEl.querySelectorAll('[data-kind]').forEach((b) => {
      b.addEventListener('click', () => { S.kind = b.dataset.kind; renderWordLens(); });
    });
    lensEl.querySelectorAll('[data-tgroup]').forEach((b) => {
      b.addEventListener('click', () => { S.tilawahGroup = b.dataset.tgroup; renderWordLens(); });
    });
    const noteEl = lensEl.querySelector('#p3LensNote');
    if (noteEl) noteEl.addEventListener('input', () => { S.note = noteEl.value; });
    lensEl.querySelector('[data-cancel]')?.addEventListener('click', () => closeWordLens(true));
    lensEl.querySelector('[data-apply]')?.addEventListener('click', () => {
      if (ctx.tilawahMode) {
        const grp = P3.TILAWAH_LENS_GROUPS.find((x) => x.key === S.tilawahGroup) || P3.TILAWAH_LENS_GROUPS[0];
        if (typeof ctx.applyTilawah === 'function') ctx.applyTilawah(grp.primaryCategory, false);
        else {
          const sel = document.querySelector('.hm-tilawah-category select');
          if (sel && [...sel.options].some((o) => o.value === grp.primaryCategory)) {
            sel.value = grp.primaryCategory;
            sel.dispatchEvent(new Event('change', { bubbles: true }));
          }
          if (ctx.el) ctx.el.click();
        }
      } else if (typeof ctx.applyKind === 'function') {
        ctx.applyKind(S.kind);
      } else if (ctx.el) {
        ctx.el.click();
      }
      say(ctx.tilawahMode ? 'تم تسجيل علامة التلاوة' : 'تم اعتماد تحديد الكلمة');
      closeWordLens(true);
    });
  }

  function openWordLens(ctx) {
    if (!ctx) return;
    closeWordLens(false);
    lensTrigger = ctx.el || document.activeElement || null;
    const glyphs = P3.segmentWordGlyphs(ctx.wordText || '');
    const initGroup = ctx.selectedCategory && window.HalaqatiPhase2?.classifyTilawahMarkGroup
      ? window.HalaqatiPhase2.classifyTilawahMarkGroup(ctx.selectedCategory)
      : 'LAHN_JALI';
    lensState = {
      ctx,
      glyphs,
      selected: glyphs.length ? 0 : -1,
      kind: 'word',
      tilawahGroup: initGroup,
      note: '',
    };
    renderWordLens();
  }

  /* -------------------------------------------------------------------
     2) Subscription V2 Client + Owner Admin Console
     ------------------------------------------------------------------- */
  const SUB = {
    status: null,
    config: null,
    history: [],
    isOwner: false,
    loadedUid: '',
    loading: false,
    submitting: false,
    err: '',
    tab: 'overview',
    adminTab: 'pending',
    pending: [],
    exemptions: [],
    exScope: 'halaqa',
    exQuery: '',
    exTargets: [],
    exReason: P3.EXEMPTION_REASON_PRESETS[0],
    adminMethods: [],
    supportWa: '',
    form: { months: 1, paymentMethodId: '', referenceCode: '', senderInfo: '', note: '', file: null, idempotencyKey: makeUuid() },
  };

  function updateHeaderBadge() {
    const bar = document.querySelector('#app header.topbar');
    if (!bar) return;
    let btn = document.getElementById('p3SubBadge');
    if (!uid()) { if (btn) btn.remove(); return; }
    if (!SUB.status) { if (btn) btn.remove(); return; }
    const meta = P3.subscriptionBadgeMeta(SUB.status.state, SUB.status.days_remaining);
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'p3SubBadge';
      btn.type = 'button';
      btn.addEventListener('click', () => openSubscriptionDialog());
      const syncBtn = document.getElementById('syncBadge');
      if (syncBtn) bar.insertBefore(btn, syncBtn);
      else bar.appendChild(btn);
    }
    btn.className = `p3-sub-badge ${meta.statusKind === 'danger' ? 'is-danger' : meta.statusKind === 'warning' ? 'is-warning' : ''}`;
    btn.setAttribute('aria-label', `الاشتراك: ${meta.ariaLabel}`);
    btn.textContent = meta.label;
  }

  async function refreshBadgeStatus() {
    const curUid = uid();
    if (!curUid) {
      if (SUB.loadedUid || SUB.status) {
        SUB.status = null; SUB.config = null; SUB.history = []; SUB.pending = []; SUB.exemptions = []; SUB.isOwner = false; SUB.loadedUid = '';
        updateHeaderBadge();
      }
      return;
    }
    if (SUB.loadedUid && SUB.loadedUid !== curUid) {
      SUB.status = null; SUB.config = null; SUB.history = []; SUB.pending = []; SUB.exemptions = []; SUB.isOwner = false; SUB.loadedUid = '';
      updateHeaderBadge();
    }
    if (!online()) return;
    if (SUB.loadedUid === curUid && SUB.status) return updateHeaderBadge();
    try {
      const r = await db.rpc('sub_v2_status');
      if (!r.error && r.data && uid() === curUid) {
        SUB.status = r.data;
        SUB.loadedUid = curUid;
        updateHeaderBadge();
      }
    } catch (_e) {}
  }

  async function openSubscriptionDialog(initialTab = 'overview') {
    SUB.tab = initialTab;
    SUB.err = '';
    SUB.loading = true;
    paintSubscriptionDlg();
    if (!online()) {
      SUB.loading = false;
      SUB.err = 'العمليات المالية للاشتراك تتطلب اتصالًا بالإنترنت.';
      return paintSubscriptionDlg();
    }
    try {
      const [stR, cfgR, histR, ownR] = await Promise.all([
        db.rpc('sub_v2_status'),
        db.rpc('sub_v2_payment_config'),
        db.rpc('sub_v2_history', { p_limit: 20, p_cursor_created_at: null, p_cursor_id: null }),
        db.rpc('sub_v2_is_owner'),
      ]);
      if (stR.error) throw stR.error;
      SUB.status = stR.data || null;
      SUB.loadedUid = uid();
      SUB.config = !cfgR.error && cfgR.data ? cfgR.data : { payment_methods: [], support_whatsapp: null };
      SUB.history = !histR.error && histR.data?.items ? histR.data.items : Array.isArray(histR.data) ? histR.data : [];
      SUB.isOwner = ownR.data === true;
      SUB.supportWa = SUB.config.support_whatsapp || '';
      if (!SUB.form.paymentMethodId && SUB.config.payment_methods?.length) {
        SUB.form.paymentMethodId = SUB.config.payment_methods[0].id || '';
      }
      updateHeaderBadge();
    } catch (e) {
      SUB.err = friendlyErr(e);
    }
    SUB.loading = false;
    paintSubscriptionDlg();
  }

  async function loadAdminData() {
    if (!SUB.isOwner || !online()) return;
    try {
      if (SUB.adminTab === 'pending') {
        const r = await db.rpc('sub_v2_pending_requests', { p_limit: 30, p_cursor_created_at: null, p_cursor_id: null });
        if (r.error) throw r.error;
        SUB.pending = r.data?.items || (Array.isArray(r.data) ? r.data : []);
      } else if (SUB.adminTab === 'exemptions') {
        const r = await db.rpc('sub_v2_list_exemptions', { p_scope: null, p_include_revoked: false, p_limit: 40, p_cursor_created_at: null, p_cursor_id: null });
        if (r.error) throw r.error;
        SUB.exemptions = r.data?.items || (Array.isArray(r.data) ? r.data : []);
      } else if (SUB.adminTab === 'methods') {
        const r = await db.rpc('sub_v2_list_payment_methods_admin');
        if (r.error) throw r.error;
        SUB.adminMethods = r.data?.payment_methods || [];
        SUB.supportWa = r.data?.support_whatsapp || '';
      }
    } catch (e) {
      SUB.err = friendlyErr(e);
    }
    paintSubscriptionDlg();
  }

  function paintSubscriptionDlg() {
    const st = SUB.status;
    const stMeta = st ? P3.resolveSubscriptionState(st.state) : null;
    const tabs = [
      ['overview', 'حالة الاشتراك'],
      ['pay', 'تجديد وتحويل'],
      ['history', 'السجل'],
      ...(SUB.isOwner ? [['admin', 'إدارة الاشتراكات']] : []),
    ];
    let body = `<div class="p3-tabs" role="tablist">${tabs.map(([k, l]) =>
      `<button type="button" class="p3-tab" role="tab" aria-selected="${SUB.tab === k}" onclick="HalaqatiP3UI.subTab('${k}')">${l}</button>`
    ).join('')}</div>`;

    if (SUB.loading) {
      body += NX.skeleton(3);
    } else if (SUB.tab === 'overview') {
      const ex = st?.exemption;
      const wa = P3.buildWhatsappUrl(SUB.config?.support_whatsapp, 'مرحبًا، أحتاج مساعدة بخصوص اشتراك حلقاتي');
      body += st
        ? NX.card(`<div class="p3-stack">
            <div class="p3-method-head"><b>${h(stMeta.arabicLabel)}</b>${NX.pill(h(stMeta.badge), stMeta.statusKind)}</div>
            <p class="p3-note">ينتهي في: <b>${h(fmtDate(st.active_until || st.grace_until || st.trial_end))}</b>${st.days_remaining != null ? ` · المتبقي: <b>${h(st.days_remaining)} يوم</b>` : ''}</p>
            ${ex ? NX.notice(`إعفاء نشط: ${h(ex.reason || 'معفى')}`, 'info') : ''}
            ${st.pending_request ? NX.notice('يوجد طلب تجديد قيد المراجعة حاليًا.', 'warning') : ''}
            ${wa ? `<a class="nx-btn nx-outlined" href="${h(wa)}" target="_blank" rel="noopener noreferrer">تواصل عبر واتساب الدعم</a>` : ''}
          </div>`)
        : NX.empty('تعذر جلب حالة الاشتراك حاليًا');
      if (st?.quotes?.length) {
        body += `<div class="p3-grid-2">${st.quotes.map((q) =>
          `<button type="button" class="p3-quote" aria-pressed="${SUB.form.months === Number(q.months)}" onclick="HalaqatiP3UI.subPickMonths(${Number(q.months)})"><b>${h(q.label_ar || `${q.months} أشهر`)}</b><small>${h(P3.formatMoneyMinor(q.amount_minor, q.currency))}</small></button>`
        ).join('')}</div>`;
      }
    } else if (SUB.tab === 'pay') {
      const methods = SUB.config?.payment_methods || [];
      body += `<div class="p3-stack">
        <div class="p3-grid-2">${P3.SUPPORTED_MONTHS.map((m) => {
          const q = (st?.quotes || []).find((x) => Number(x.months) === m);
          return `<button type="button" class="p3-quote" aria-pressed="${SUB.form.months === m}" onclick="HalaqatiP3UI.subPickMonths(${m})"><b>${m === 1 ? 'شهر واحد' : m === 3 ? '3 أشهر' : m === 6 ? '6 أشهر' : 'سنة (12 شهرًا)'}</b><small>${h(q ? P3.formatMoneyMinor(q.amount_minor, q.currency) : 'حسب تسعيرة الخادم')}</small></button>`;
        }).join('')}</div>
        ${methods.length ? methods.map((m) =>
          `<div class="p3-method">
            <div class="p3-method-head"><b>${h(m.title_ar)}</b>${NX.btn('نسخ الرقم', { kind: 'text', small: true, onclick: `HalaqatiP3UI.copy('${h(m.account_value || '')}')` })}</div>
            <span class="p3-note">${h(m.account_name || '')} · <code>${h(m.account_value || '')}</code></span>
            ${m.branch_or_note ? `<small class="p3-note">${h(m.branch_or_note)}</small>` : ''}
          </div>`
        ).join('') : NX.notice('لم تُضبط طرق دفع بعد؛ تواصل مع إدارة المنصة.', 'info')}
        <div class="p3-field"><label for="p3PayRef">رقم مرجع التحويل</label><input id="p3PayRef" value="${h(SUB.form.referenceCode)}" oninput="HalaqatiP3UI.subField('referenceCode',this.value)"></div>
        <div class="p3-field"><label for="p3PaySender">اسم المرسِل / رقم المحفظة</label><input id="p3PaySender" value="${h(SUB.form.senderInfo)}" oninput="HalaqatiP3UI.subField('senderInfo',this.value)"></div>
        <div class="p3-field"><label for="p3PayFile">صورة الإيصال (JPG/PNG/WebP ≤ 256 ك.ب)</label><input id="p3PayFile" type="file" accept="image/jpeg,image/png,image/webp" onchange="HalaqatiP3UI.subFile(this.files[0])"></div>
        <div class="p3-field"><label for="p3PayNote">ملاحظة (اختياري)</label><textarea id="p3PayNote" rows="2" oninput="HalaqatiP3UI.subField('note',this.value)">${h(SUB.form.note)}</textarea></div>
        ${NX.btn(SUB.submitting ? 'جارٍ إرسال الطلب…' : 'إرسال طلب التجديد', { full: true, disabled: SUB.submitting, onclick: 'HalaqatiP3UI.subSubmit()' })}
      </div>`;
    } else if (SUB.tab === 'history') {
      body += SUB.history.length
        ? `<div class="p3-stack">${SUB.history.map((it) => {
            const rm = P3.resolveRequestState(it.state || it.status);
            return `<div class="p3-method"><div class="p3-method-head"><b>${h(it.months || 1)} شهر · ${h(P3.formatMoneyMinor(it.amount_minor, it.currency))}</b>${NX.pill(h(rm.arabicLabel), rm.statusKind)}</div><small class="p3-note">${h(fmtDate(it.created_at))}${it.reference_code ? ` · مرجع: ${h(it.reference_code)}` : ''}${it.rejection_reason ? ` · سبب الرفض: ${h(it.rejection_reason)}` : ''}</small></div>`;
          }).join('')}</div>`
        : NX.empty('لا توجد طلبات سابقة.');
    } else if (SUB.tab === 'admin' && SUB.isOwner) {
      body += `<div class="p3-tabs">
        ${[['pending', 'الطلبات المعلّقة'], ['exemptions', 'الإعفاءات'], ['methods', 'طرق الدفع والدعم']].map(([k, l]) =>
          `<button type="button" class="p3-tab" aria-selected="${SUB.adminTab === k}" onclick="HalaqatiP3UI.adminTab('${k}')">${l}</button>`
        ).join('')}
      </div>`;
      if (SUB.adminTab === 'pending') {
        body += SUB.pending.length
          ? `<div class="p3-stack">${SUB.pending.map((it) =>
              `<div class="p3-method">
                <div class="p3-method-head"><b>${h(it.requester_name || it.account_id)}</b><span>${h(P3.formatMoneyMinor(it.amount_minor, it.currency))} (${h(it.months)}ش)</span></div>
                <small class="p3-note">مرجع: ${h(it.reference_code || '—')} · المرسِل: ${h(it.sender_info || '—')}</small>
                <div class="p3-tabs">
                  ${NX.btn('اعتماد', { small: true, onclick: `HalaqatiP3UI.approveReq('${h(it.id)}','${h(it.reference_code || '')}',${Number(it.amount_minor) || 0})` })}
                  ${NX.btn('رفض', { kind: 'danger', small: true, onclick: `HalaqatiP3UI.rejectReq('${h(it.id)}')` })}
                </div>
              </div>`
            ).join('')}</div>`
          : NX.empty('لا توجد طلبات معلّقة.');
      } else if (SUB.adminTab === 'exemptions') {
        body += `<div class="p3-stack">
          <p class="p3-note">${h(P3.EXEMPTION_PRECEDENCE_AR)}</p>
          <div class="p3-grid-2">
            <div class="p3-field"><label for="p3ExScope">النطاق</label><select id="p3ExScope" onchange="HalaqatiP3UI.exScope(this.value)">${P3.EXEMPTION_SCOPES.map((s) => `<option value="${s.value}" ${SUB.exScope === s.value ? 'selected' : ''}>${s.label}</option>`).join('')}</select></div>
            <div class="p3-field"><label for="p3ExQ">بحث عن جهة</label><input id="p3ExQ" value="${h(SUB.exQuery)}" oninput="HalaqatiP3UI.exQuery(this.value)"></div>
          </div>
          ${NX.btn('بحث ومنح إعفاء', { kind: 'outlined', small: true, onclick: 'HalaqatiP3UI.exSearch()' })}
          ${SUB.exTargets.map((t) =>
            `<div class="p3-method"><div class="p3-method-head"><b>${h(t.label)}</b>${NX.btn('منح إعفاء', { small: true, onclick: `HalaqatiP3UI.grantEx('${h(t.id)}')` })}</div><small class="p3-note">${h(t.subtitle || '')}</small></div>`
          ).join('')}
          ${SUB.exemptions.map((e) =>
            `<div class="p3-method"><div class="p3-method-head"><b>${h(e.target_label || e.target_id)} (${h(e.scope)})</b>${NX.btn('إلغاء', { kind: 'danger', small: true, onclick: `HalaqatiP3UI.revokeEx('${h(e.id)}')` })}</div><small class="p3-note">${h(e.reason || '')}</small></div>`
          ).join('')}
        </div>`;
      } else {
        body += `<div class="p3-stack">
          <div class="p3-field"><label for="p3WaInput">رقم واتساب الدعم</label><input id="p3WaInput" dir="ltr" value="${h(SUB.supportWa)}" oninput="HalaqatiP3UI.subWa(this.value)"></div>
          ${NX.btn('حفظ رقم واتساب الدعم', { kind: 'outlined', small: true, onclick: 'HalaqatiP3UI.saveWa()' })}
          ${SUB.adminMethods.map((m) =>
            `<div class="p3-method"><b>${h(m.title_ar)}</b><small class="p3-note">${h(m.account_name)} · ${h(m.account_value)} · ${m.enabled ? 'مفعّل' : 'موقوف'}</small></div>`
          ).join('')}
        </div>`;
      }
    }

    if (SUB.err) body += NX.notice(h(SUB.err), 'danger');
    NX.dialog('p3SubDlg', 'الاشتراك والفوترة', `<div class="p3-stack">${body}</div>`, {
      cls: 'ngm-dlg',
      footer: NX.btn('إغلاق', { kind: 'text', onclick: "NX.closeDialog('p3SubDlg')" }),
    });
  }

  async function subSubmit() {
    if (SUB.submitting || !online()) return;
    SUB.err = '';
    let receiptPath = null;
    try {
      if (SUB.form.file) {
        const chk = P3.validateReceiptFile(SUB.form.file);
        if (!chk.ok) throw new Error(chk.error);
        receiptPath = P3.buildReceiptStoragePath(uid(), makeUuid(), chk.mime);
        const up = await db.storage.from('subscription-receipts').upload(receiptPath, SUB.form.file, { contentType: chk.mime, upsert: false });
        if (up.error) throw up.error;
      }
      const args = P3.buildSubmitRequestArgs({
        months: SUB.form.months,
        referenceCode: SUB.form.referenceCode,
        receiptObjectPath: receiptPath,
        note: SUB.form.note,
        idempotencyKey: SUB.form.idempotencyKey,
        paymentMethodId: SUB.form.paymentMethodId,
        senderInfo: SUB.form.senderInfo,
      });
      SUB.submitting = true;
      paintSubscriptionDlg();
      const r = await db.rpc('sub_v2_submit_request', args);
      if (r.error) throw r.error;
      SUB.form.referenceCode = '';
      SUB.form.note = '';
      SUB.form.file = null;
      SUB.form.idempotencyKey = makeUuid();
      say('تم إرسال طلب التجديد بنجاح');
      SUB.submitting = false;
      return openSubscriptionDialog('history');
    } catch (e) {
      SUB.err = friendlyErr(e);
      SUB.submitting = false;
      paintSubscriptionDlg();
    }
  }

  async function approveReq(reqId, refCode, amountMinor) {
    const ref = window.prompt('أكّد رقم المرجع المستلم:', refCode || '') || '';
    if (!ref.trim()) return;
    try {
      const args = P3.buildApproveRequestArgs({ requestId: reqId, verifiedRef: ref, receivedMinor: Math.max(1, amountMinor || 100), idempotencyKey: makeUuid() });
      const r = await db.rpc('sub_v2_approve_request', args);
      if (r.error) throw r.error;
      say('تم اعتماد الطلب وتفعيل الاشتراك');
      loadAdminData();
    } catch (e) { SUB.err = friendlyErr(e); paintSubscriptionDlg(); }
  }

  async function rejectReq(reqId) {
    const reason = window.prompt('سبب رفض الطلب (3–500 حرف):', '') || '';
    if (!reason.trim()) return;
    try {
      const args = P3.buildRejectRequestArgs({ requestId: reqId, reason, idempotencyKey: makeUuid() });
      const r = await db.rpc('sub_v2_reject_request', args);
      if (r.error) throw r.error;
      say('تم رفض الطلب');
      loadAdminData();
    } catch (e) { SUB.err = friendlyErr(e); paintSubscriptionDlg(); }
  }

  async function exSearch() {
    try {
      const r = await db.rpc('sub_v2_search_exemption_targets', { p_scope: SUB.exScope, p_query: SUB.exQuery.trim() });
      if (r.error) throw r.error;
      SUB.exTargets = Array.isArray(r.data) ? r.data : [];
      paintSubscriptionDlg();
    } catch (e) { SUB.err = friendlyErr(e); paintSubscriptionDlg(); }
  }

  async function grantEx(targetId) {
    const reason = window.prompt('سبب الإعفاء:', SUB.exReason) || '';
    if (!reason.trim()) return;
    try {
      const args = P3.buildGrantExemptionArgs({ scope: SUB.exScope, targetId, reason, idempotencyKey: makeUuid() });
      const r = await db.rpc('grant_exemption', args);
      if (r.error) throw r.error;
      say('تم منح الإعفاء بنجاح');
      SUB.exTargets = [];
      loadAdminData();
    } catch (e) { SUB.err = friendlyErr(e); paintSubscriptionDlg(); }
  }

  function revokeEx(exemptionId) {
    NX.confirm('إلغاء الإعفاء', 'هل أنت متأكد من إلغاء هذا الإعفاء؟', 'إلغاء الإعفاء', async () => {
      try {
        const args = P3.buildRevokeExemptionArgs({ exemptionId, reason: 'إلغاء إداري', idempotencyKey: makeUuid() });
        const r = await db.rpc('revoke_exemption', args);
        if (r.error) throw r.error;
        say('أُلغي الإعفاء');
        loadAdminData();
      } catch (e) { SUB.err = friendlyErr(e); paintSubscriptionDlg(); }
    }, { danger: true });
  }

  async function saveWa() {
    try {
      const r = await db.rpc('sub_v2_set_support_whatsapp', { p_whatsapp: SUB.supportWa.trim() || null });
      if (r.error) throw r.error;
      say('تم حفظ رقم واتساب الدعم');
    } catch (e) { SUB.err = friendlyErr(e); paintSubscriptionDlg(); }
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && lensEl) {
      e.preventDefault();
      e.stopPropagation();
      closeWordLens(true);
    }
  });

  // Periodic lightweight check for header badge after login
  setInterval(refreshBadgeStatus, 15000);
  if (document.readyState === 'complete') setTimeout(refreshBadgeStatus, 1200);
  else window.addEventListener('load', () => setTimeout(refreshBadgeStatus, 1200));

  window.HalaqatiP3UI = {
    openWordLens,
    closeWordLens,
    openSubscriptionDialog,
    refreshBadgeStatus,
    subTab(t) { SUB.tab = t; SUB.err = ''; paintSubscriptionDlg(); if (t === 'admin') loadAdminData(); },
    adminTab(t) { SUB.adminTab = t; SUB.err = ''; loadAdminData(); },
    subPickMonths(m) { SUB.form.months = Number(m); paintSubscriptionDlg(); },
    subField(k, v) { SUB.form[k] = v; },
    subFile(f) { SUB.form.file = f || null; },
    subSubmit,
    approveReq,
    rejectReq,
    exScope(v) { SUB.exScope = v; SUB.exTargets = []; },
    exQuery(v) { SUB.exQuery = v; },
    exSearch,
    grantEx,
    revokeEx,
    subWa(v) { SUB.supportWa = v; },
    saveWa,
    copy: copyText,
  };
})();
