/* Halaqati Web — Phase 6 UI: Compact Org & Plans Attention Banner computed strictly from live state.
   DEC-05 note: an optional server-side aggregate RPC (e.g. org_attention_summary) can later replace
   multi-query client reads and the 120-day/5000-row route preview scan without changing this UI contract. */
(function () {
  'use strict';
  if (typeof window.NX === 'undefined' || typeof state === 'undefined') return;
  const P6 = window.HalaqatiPhase6;
  if (!P6) return;

  const isStaff = () => ['admin', 'supervisor', 'teacher'].includes(state.profile?.role);
  const isMgr = () => ['admin', 'supervisor'].includes(state.profile?.role);
  const isOnline = () => navigator.onLine && state.networkVerified !== false && !state.offline && typeof db !== 'undefined';
  const todayIso = () => (typeof today === 'function' ? today() : new Date().toISOString().slice(0, 10));
  const ownerKey = () => `${state.user?.id || ''}|${state.profile?.role || ''}`;

  const cache = {
    owner: '',
    apprAt: 0,
    apprBusy: false,
    pendingApprovalsCount: null, // null = unknown/loading/error, 0 = confirmed empty
    pendingApprovalsError: false,
    guardAt: 0,
    guardBusy: false,
    linkedGuardianIds: null, // null = unknown/loading/error, Set() = confirmed empty
    guardianError: false,
    routeAt: 0,
    routeBusy: false,
    routeDoneCount: null, // null = unknown/loading/error/unavailable, never hardcoded 0
    routeDoneError: false,
  };

  function ensureOwner() {
    const key = ownerKey();
    if (cache.owner !== key) {
      cache.owner = key;
      cache.apprAt = 0;
      cache.apprBusy = false;
      cache.pendingApprovalsCount = null;
      cache.pendingApprovalsError = false;
      cache.guardAt = 0;
      cache.guardBusy = false;
      cache.linkedGuardianIds = null;
      cache.guardianError = false;
      cache.routeAt = 0;
      cache.routeBusy = false;
      cache.routeDoneCount = null;
      cache.routeDoneError = false;
    }
  }

  function refreshLiveCounts({ force = false } = {}) {
    ensureOwner();
    if (!isOnline() || !isMgr()) return;
    const activeOwner = cache.owner;
    const now = Date.now();

    if (!cache.apprBusy && (force || now - cache.apprAt > 60000)) {
      cache.apprBusy = true;
      cache.apprAt = now;
      Promise.resolve(db.rpc('rc_pending_requests'))
        .then((r) => {
          if (cache.owner !== activeOwner) return;
          if (!r || r.error || !Array.isArray(r.data)) {
            const changed = cache.pendingApprovalsCount !== null || !cache.pendingApprovalsError;
            cache.pendingApprovalsCount = null;
            cache.pendingApprovalsError = true;
            if (changed) remountBanner();
            return;
          }
          const next = r.data.length;
          const changed = next !== cache.pendingApprovalsCount || cache.pendingApprovalsError;
          cache.pendingApprovalsCount = next;
          cache.pendingApprovalsError = false;
          if (changed) remountBanner();
        })
        .catch(() => {
          if (cache.owner !== activeOwner) return;
          const changed = cache.pendingApprovalsCount !== null || !cache.pendingApprovalsError;
          cache.pendingApprovalsCount = null;
          cache.pendingApprovalsError = true;
          if (changed) remountBanner();
        })
        .finally(() => { if (cache.owner === activeOwner) cache.apprBusy = false; });
    }

    if (!cache.guardBusy && (force || now - cache.guardAt > 300000)) {
      cache.guardBusy = true;
      cache.guardAt = now;
      P6.fetchAllStudentGuardianIds(db, { pageSize: 1000 })
        .then((res) => {
          if (cache.owner !== activeOwner) return;
          if (!res || !res.ok || !(res.ids instanceof Set)) {
            const changed = cache.linkedGuardianIds !== null || !cache.guardianError;
            cache.linkedGuardianIds = null;
            cache.guardianError = true;
            if (changed) remountBanner();
            return;
          }
          const changed = !P6.areIdSetsEqual(cache.linkedGuardianIds, res.ids) || cache.guardianError;
          cache.linkedGuardianIds = res.ids;
          cache.guardianError = false;
          if (changed) remountBanner();
        })
        .catch(() => {
          if (cache.owner !== activeOwner) return;
          const changed = cache.linkedGuardianIds !== null || !cache.guardianError;
          cache.linkedGuardianIds = null;
          cache.guardianError = true;
          if (changed) remountBanner();
        })
        .finally(() => { if (cache.owner === activeOwner) cache.guardBusy = false; });
    }

    if (!cache.routeBusy && (force || now - cache.routeAt > 300000)) {
      if (typeof window.rc27RebasePreviews !== 'function' || state.smartPlansAvailable !== true) {
        if (cache.routeDoneCount !== null) {
          cache.routeDoneCount = null;
          remountBanner();
        }
      } else {
        cache.routeBusy = true;
        cache.routeAt = now;
        Promise.resolve()
          .then(() => window.rc27RebasePreviews())
          .then((prevs) => {
            if (cache.owner !== activeOwner) return;
            const next = P6.computeRouteDoneCount(prevs);
            const failed = next === null;
            const changed = next !== cache.routeDoneCount || failed !== cache.routeDoneError;
            cache.routeDoneCount = next;
            cache.routeDoneError = failed;
            if (changed) remountBanner();
          })
          .catch(() => {
            if (cache.owner !== activeOwner) return;
            const changed = cache.routeDoneCount !== null || !cache.routeDoneError;
            cache.routeDoneCount = null;
            cache.routeDoneError = true;
            if (changed) remountBanner();
          })
          .finally(() => { if (cache.owner === activeOwner) cache.routeBusy = false; });
      }
    }
  }

  function computeNoGuardianCount(students) {
    if (!isMgr()) return 0;
    return P6.computeNoGuardianCount(students, cache.linkedGuardianIds);
  }

  function programHalaqaIds() {
    const ids = new Set();
    const list = window.RC27?.master?.halaqas || state.halaqas || [];
    for (const hq of list) {
      if (hq?.id && typeof rc27IsProgram === 'function' && rc27IsProgram(hq)) ids.add(hq.id);
    }
    return ids;
  }

  function resolvedSmartPlansForCount() {
    if (state.smartPlansAvailable === true) return Array.isArray(state.smartPlans) ? state.smartPlans : [];
    if (state.smartPlansAvailable === false) return null;
    if (Array.isArray(state.smartPlans) && state.smartPlans.length > 0) return state.smartPlans;
    return null;
  }

  function buildAttentionEl() {
    ensureOwner();
    const students = state.students || [];
    const smartPlans = resolvedSmartPlansForCount();
    const td = todayIso();
    const noPlanCount = P6.computeNoPlanCount(students, smartPlans, td, programHalaqaIds());
    const noGuardianCount = computeNoGuardianCount(students);

    const sum = P6.computeOrgAttentionSummary({
      todayIso: td,
      students,
      smartPlans: smartPlans || [],
      pendingApprovalsCount: isMgr() ? cache.pendingApprovalsCount : 0,
      noPlanCount,
      noGuardianCount,
      routeDoneCount: isMgr() ? cache.routeDoneCount : 0,
    });

    const mgr = isMgr();
    const anyError = mgr && (cache.pendingApprovalsError || cache.guardianError || cache.routeDoneError);

    // Prioritize Android OrgAttentionCard / PlansNeedAttentionCard metrics first.
    const chips = [];
    if (sum.noPlanCount != null && sum.noPlanCount > 0) chips.push({ label: `${sum.noPlanCount} بدون خطة`, page: 'plans', cls: 'is-gold' });
    if (sum.noGuardianCount != null && sum.noGuardianCount > 0) chips.push({ label: `${sum.noGuardianCount} بلا ولي أمر`, page: 'students', cls: 'is-warn' });
    else if (mgr && cache.guardianError) chips.push({ label: 'بلا ولي أمر: غير متاح', page: 'students', cls: 'is-warn' });
    if (sum.routeDoneCount != null && sum.routeDoneCount > 0) chips.push({ label: `${sum.routeDoneCount} أتمّوا المسار`, page: 'plans', cls: 'is-gold' });
    else if (mgr && cache.routeDoneError) chips.push({ label: 'أتمّوا المسار: غير متاح', page: 'plans', cls: '' });
    if (sum.inactiveWithActivePlanCount > 0) chips.push({ label: `${sum.inactiveWithActivePlanCount} غير نشط بخطة فعالة`, page: 'students', cls: 'is-warn' });
    if (sum.pendingApprovalsCount != null && sum.pendingApprovalsCount > 0) chips.push({ label: `${sum.pendingApprovalsCount} طلبات موافقة معلّقة`, page: 'approvals', cls: 'is-gold' });
    else if (mgr && cache.pendingApprovalsError) chips.push({ label: 'طلبات الموافقة: غير متاح', page: 'approvals', cls: 'is-warn' });
    if (sum.plansEndingSoonCount > 0) chips.push({ label: `${sum.plansEndingSoonCount} خطة تنتهي خلال 7 أيام`, page: 'plans', cls: 'is-gold' });
    if (sum.missingIdentityCount > 0) chips.push({ label: `${sum.missingIdentityCount} طالب بياناته ناقصة`, page: 'students', cls: '' });

    if (!sum.totalAttention && !chips.length) return null;

    const el = document.createElement('section');
    el.className = 'p456-attention';
    el.setAttribute('aria-label', 'نقاط تحتاج متابعة');
    const title = document.createElement('b');
    title.className = 'p456-att-title';
    title.textContent = sum.hasUnavailableMetrics && mgr
      ? `متابعات تحتاج انتباهك (${sum.totalAttention > 0 ? sum.totalAttention : '—'})`
      : `متابعات تحتاج انتباهك (${sum.totalAttention})`;
    const row = document.createElement('div');
    row.className = 'p456-att-chips';
    chips.forEach((c) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `p456-att-chip ${c.cls}`;
      btn.textContent = c.label;
      btn.addEventListener('click', () => { if (typeof go === 'function') go(c.page); });
      row.appendChild(btn);
    });
    if (anyError) {
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'p456-att-chip';
      retryBtn.textContent = 'إعادة المحاولة';
      retryBtn.addEventListener('click', () => refreshLiveCounts({ force: true }));
      row.appendChild(retryBtn);
    }
    el.append(title, row);
    return el;
  }

  function isTargetPage(content) {
    return state.page === 'org'
      || Boolean(content.querySelector('.rc85-org, .org-portal, .np-toolbar, .nh-home, .nh-grid, .dashboard-hero'));
  }

  function remountBanner() {
    const content = document.getElementById('content');
    if (!content) return;
    const existing = content.querySelector('.p456-attention');
    if (existing) existing.remove();
    if (!isStaff() || !isTargetPage(content)) return;
    const card = buildAttentionEl();
    if (card) content.prepend(card);
  }

  function injectAttentionBanner() {
    ensureOwner();
    const content = document.getElementById('content');
    if (!content) return;
    const existing = content.querySelector('.p456-attention');
    if (!isStaff() || !isTargetPage(content)) {
      if (existing) existing.remove();
      return;
    }
    refreshLiveCounts();
    if (existing) return;
    const card = buildAttentionEl();
    if (card) content.prepend(card);
  }

  let raf = 0;
  const mo = new MutationObserver(() => {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; injectAttentionBanner(); });
  });
  if (document.body) mo.observe(document.body, { childList: true, subtree: true });
  else document.addEventListener('DOMContentLoaded', () => mo.observe(document.body, { childList: true, subtree: true }));

  window.HalaqatiP6UI = { injectAttentionBanner, remountBanner, refreshLiveCounts };
})();
