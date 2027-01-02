/* Halaqati Web — Phase 6 UI: Compact Org & Plans Attention Banner computed strictly from live state and cached RPC counts. */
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
    pendingApprovalsCount: 0,
    guardAt: 0,
    guardBusy: false,
    linkedGuardianIds: null,
    routeDoneCount: 0,
  };

  function ensureOwner() {
    const key = ownerKey();
    if (cache.owner !== key) {
      cache.owner = key;
      cache.apprAt = 0;
      cache.apprBusy = false;
      cache.pendingApprovalsCount = 0;
      cache.guardAt = 0;
      cache.guardBusy = false;
      cache.linkedGuardianIds = null;
      cache.routeDoneCount = 0;
    }
  }

  function refreshLiveCounts() {
    ensureOwner();
    if (!isOnline() || !isMgr()) return;
    const activeOwner = cache.owner;
    const now = Date.now();

    if (!cache.apprBusy && now - cache.apprAt > 60000) {
      cache.apprBusy = true;
      cache.apprAt = now;
      Promise.resolve(db.rpc('rc_pending_requests'))
        .then((r) => {
          if (cache.owner !== activeOwner) return;
          const next = Array.isArray(r?.data) ? r.data.length : 0;
          const changed = next !== cache.pendingApprovalsCount;
          cache.pendingApprovalsCount = next;
          if (changed) remountBanner();
        })
        .catch(() => {})
        .finally(() => { if (cache.owner === activeOwner) cache.apprBusy = false; });
    }

    if (!cache.guardBusy && now - cache.guardAt > 300000) {
      cache.guardBusy = true;
      cache.guardAt = now;
      Promise.resolve(db.from('student_guardians').select('student_id').limit(5000))
        .then((r) => {
          if (cache.owner !== activeOwner || r?.error) return;
          const linked = new Set((r?.data || []).map((x) => x.student_id).filter(Boolean));
          if (!linked.size) return; // Empty read must never fabricate missing-guardian warnings.
          const changed = !cache.linkedGuardianIds || linked.size !== cache.linkedGuardianIds.size;
          cache.linkedGuardianIds = linked;
          if (changed) remountBanner();
        })
        .catch(() => {})
        .finally(() => { if (cache.owner === activeOwner) cache.guardBusy = false; });
    }
  }

  function computeNoGuardianCount(students) {
    if (!isMgr() || !cache.linkedGuardianIds || !cache.linkedGuardianIds.size) return 0;
    let count = 0;
    for (const s of students) {
      if (!s || !s.id || (s.status || 'active') !== 'active') continue;
      if (!cache.linkedGuardianIds.has(s.id)) count++;
    }
    return count;
  }

  function programHalaqaIds() {
    const ids = new Set();
    const list = window.RC27?.master?.halaqas || state.halaqas || [];
    for (const hq of list) {
      if (hq?.id && typeof rc27IsProgram === 'function' && rc27IsProgram(hq)) ids.add(hq.id);
    }
    return ids;
  }

  function buildAttentionEl() {
    ensureOwner();
    const students = state.students || [];
    const smartPlans = state.smartPlans || state.plans || [];
    const td = todayIso();
    const noPlanCount = typeof P6.computeNoPlanCount === 'function'
      ? P6.computeNoPlanCount(students, smartPlans, td, programHalaqaIds())
      : 0;
    const noGuardianCount = computeNoGuardianCount(students);

    const sum = P6.computeOrgAttentionSummary({
      todayIso: td,
      students,
      smartPlans,
      pendingApprovalsCount: isMgr() ? cache.pendingApprovalsCount : 0,
      noPlanCount,
      noGuardianCount,
      routeDoneCount: cache.routeDoneCount,
    });
    if (!sum.totalAttention) return null;

    // Prioritize Android OrgAttentionCard / PlansNeedAttentionCard metrics first.
    const chips = [];
    if (sum.noPlanCount) chips.push({ label: `${sum.noPlanCount} بدون خطة`, page: 'plans', cls: 'is-gold' });
    if (sum.noGuardianCount) chips.push({ label: `${sum.noGuardianCount} بلا ولي أمر`, page: 'students', cls: 'is-warn' });
    if (sum.routeDoneCount) chips.push({ label: `${sum.routeDoneCount} أتمّوا المسار`, page: 'plans', cls: 'is-gold' });
    if (sum.inactiveWithActivePlanCount) chips.push({ label: `${sum.inactiveWithActivePlanCount} غير نشط بخطة فعالة`, page: 'students', cls: 'is-warn' });
    if (sum.pendingApprovalsCount) chips.push({ label: `${sum.pendingApprovalsCount} طلبات موافقة معلّقة`, page: 'approvals', cls: 'is-gold' });
    if (sum.plansEndingSoonCount) chips.push({ label: `${sum.plansEndingSoonCount} خطة تنتهي خلال 7 أيام`, page: 'plans', cls: 'is-gold' });
    if (sum.missingIdentityCount) chips.push({ label: `${sum.missingIdentityCount} طالب بياناته ناقصة`, page: 'students', cls: '' });

    const el = document.createElement('section');
    el.className = 'p456-attention';
    el.setAttribute('aria-label', 'نقاط تحتاج متابعة');
    const title = document.createElement('b');
    title.className = 'p456-att-title';
    title.textContent = `متابعات تحتاج انتباهك (${sum.totalAttention})`;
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

  window.HalaqatiP6UI = { injectAttentionBanner, remountBanner };
})();
