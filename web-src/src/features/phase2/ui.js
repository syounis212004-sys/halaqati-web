/* Halaqati Web — Phase 2 UI runtime:
   • Sard Juz Approvals (public.sard_juz_approvals)
   • Student Lifecycle Dialog (public.rc_student_status_change_v1)
   • Student Quick Completion Sheet (missing national_id / dob / guardian_phone / category_id)
   • Khatm Approval Dialog (public.rc_stability_khatm_capabilities + public.rc_stability_approve_khatm)
   • Smart Plan Quick Presets (4 Emerald/Gold preset cards)
   • Progressive Collapsible Mushaf Dock + 3-Group Tilawah Strip + Word Lens Popover
   • 2-Step Recitation Progress Indicator + Phase 1 TeacherGradingRules live safety hint
   Calls ONLY live verified Supabase tables/RPCs. */
(function () {
  'use strict';
  if (typeof window.NX === 'undefined' || typeof state === 'undefined') return;

  const NX = window.NX;
  const P2 = window.HalaqatiPhase2;
  const P1 = window.HalaqatiPhase1;
  if (!P2) return;

  const h = NX.h || ((v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const say = (m) => { try { toast(m); } catch (_e) { console.log(m); } };
  const online = () => navigator.onLine && state.networkVerified !== false && !state.offline && typeof db !== 'undefined';
  const role = () => state.profile?.role;
  const isStaff = () => ['admin', 'supervisor', 'teacher'].includes(role());
  const todayIso = () => (typeof today === 'function' ? today() : new Date().toISOString().slice(0, 10));
  const findStudent = (sid) => (state.students || []).find((s) => String(s.id) === String(sid)) || null;
  const friendlyErr = (e) => (P1?.friendlyPhase1RpcError ? P1.friendlyPhase1RpcError(e) : String(e?.message || e || 'تعذر تنفيذ العملية'));
  const makeUuid = () => (crypto?.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16); }));
  const DAYS_AR = [['0', 'الأحد'], ['1', 'الاثنين'], ['2', 'الثلاثاء'], ['3', 'الأربعاء'], ['4', 'الخميس'], ['5', 'الجمعة'], ['6', 'السبت']];

  const readTeacherRules = () => {
    try {
      const uid = state.user?.id || state.profile?.id || '';
      const raw = uid ? localStorage.getItem(`halaqati_p1_${uid}_grading_rules`) : null;
      return raw && P1?.teacherGradingRulesFromJson ? P1.teacherGradingRulesFromJson(JSON.parse(raw)) : P1?.DEFAULT_TEACHER_GRADING_RULES || null;
    } catch (_e) {
      return null;
    }
  };

  /* -------------------------------------------------------------------
     1) Sard Juz Approvals (public.sard_juz_approvals) + Offline Outbox
     ------------------------------------------------------------------- */
  const SJ = {
    sid: '',
    student: null,
    approved: new Map(),
    ready: new Set(),
    loading: false,
    saving: false,
    syncing: false,
    loadSeq: 0,
    err: '',
    readinessError: '',
    readinessTruncated: false,
    offlineMode: false,
    note: '',
    selectedJuz: null,
  };

  const currentUid = () => String(state.user?.id || state.profile?.id || '').trim();
  const safeStorage = () => {
    try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (_e) { return null; }
  };
  const readOutbox = () => (P2.readSardOutbox ? P2.readSardOutbox(safeStorage(), currentUid()) : []);
  const pendingForStudent = (studentId) => {
    const map = new Map();
    for (const item of readOutbox()) {
      if (String(item.student_id) === String(studentId)) map.set(Number(item.juz), item);
    }
    return map;
  };
  const actorLabel = (actorId) => {
    const id = String(actorId ?? '').trim();
    if (!id) return 'غير محدد';
    if (id === currentUid() && state.profile?.full_name) return `${state.profile.full_name} (أنت)`;
    const lists = [state.teachers, state.profiles, state.supervisors, state.users];
    for (const list of lists) {
      if (!Array.isArray(list)) continue;
      const hit = list.find((u) => u && String(u.id || u.user_id) === id);
      if (hit?.full_name || hit?.name) return String(hit.full_name || hit.name);
    }
    return id.length > 12 ? `${id.slice(0, 8)}…` : id;
  };
  const isSardDlgOpen = () => Boolean(SJ.sid && document.getElementById('p2SardDlg')?.open !== false && document.getElementById('p2SardDlg'));

  let sardOnlineBound = false;
  let sardSyncInFlight = null;

  async function flushSardOutboxNow({ silent = false } = {}) {
    const ownerUid = currentUid();
    if (!ownerUid || !P2.flushSardOutbox) return null;
    if (sardSyncInFlight) return sardSyncInFlight;
    const queue = readOutbox();
    if (!queue.length) return { ok: true, synced: 0, failed: 0, pending: 0, items: [] };
    if (!online()) {
      if (!silent) say('لا يوجد اتصال حالياً — ستتم المزامنة تلقائياً عند عودة الإنترنت');
      return { ok: false, synced: 0, failed: 0, pending: queue.length, items: queue };
    }
    SJ.syncing = true;
    if (isSardDlgOpen()) paintSardJuzDlg();
    sardSyncInFlight = P2.flushSardOutbox({
      storage: safeStorage(),
      ownerUid,
      getCurrentUid: currentUid,
      formatError: friendlyErr,
      execItem: async (item) => {
        if (item.action === 'unapprove' || item.action === 'revoke') {
          return db.from('sard_juz_approvals').delete().eq('student_id', item.student_id).eq('juz', item.juz);
        }
        const payload = P2.buildSardJuzApprovalPayload({
          studentId: item.student_id,
          halaqaId: item.halaqa_id,
          juz: item.juz,
          approvedOn: item.approved_on,
          note: item.note,
          approvedBy: item.approved_by || ownerUid,
        });
        return db.from('sard_juz_approvals').upsert(payload, { onConflict: 'student_id,juz' }).select().single();
      },
    }).then(async (res) => {
      SJ.syncing = false;
      sardSyncInFlight = null;
      if (res.aborted) return res;
      if (res.synced > 0 && isSardDlgOpen() && SJ.student) {
        try {
          const apRes = await db.from('sard_juz_approvals')
            .select('id,student_id,halaqa_id,juz,approved_on,note,approved_by')
            .eq('student_id', SJ.student.id);
          if (!apRes.error && SJ.student) {
            const map = new Map();
            for (const row of apRes.data || []) map.set(Number(row.juz), row);
            SJ.approved = map;
            SJ.offlineMode = false;
          }
        } catch (_e) {}
      }
      if (!silent || res.synced > 0 || res.failed > 0) {
        if (res.synced > 0 && res.failed === 0) say(`تمت مزامنة ${res.synced} من اعتمادات السرد بنجاح`);
        else if (res.failed > 0) say(`تعذرت مزامنة ${res.failed} عنصر — تم الاحتفاظ بها للمراجعة وإعادة المحاولة`);
      }
      if (isSardDlgOpen()) paintSardJuzDlg();
      return res;
    }).catch((err) => {
      SJ.syncing = false;
      sardSyncInFlight = null;
      if (!silent) say(friendlyErr(err));
      if (isSardDlgOpen()) paintSardJuzDlg();
      return null;
    });
    return sardSyncInFlight;
  }

  function bindSardOnlineListener() {
    if (sardOnlineBound || typeof window === 'undefined' || !window.addEventListener) return;
    sardOnlineBound = true;
    window.addEventListener('online', () => {
      if (currentUid() && readOutbox().length > 0) {
        flushSardOutboxNow({ silent: true });
      }
    });
  }
  bindSardOnlineListener();

  async function openSardJuzApprovals(studentId) {
    const st = findStudent(studentId);
    if (!st) return say('الطالب غير موجود');
    bindSardOnlineListener();
    const seq = ++SJ.loadSeq;
    SJ.sid = st.id;
    SJ.student = st;
    SJ.approved = new Map();
    SJ.ready = new Set();
    SJ.loading = true;
    SJ.saving = false;
    SJ.err = '';
    SJ.readinessError = '';
    SJ.readinessTruncated = false;
    SJ.offlineMode = false;
    SJ.note = '';
    SJ.selectedJuz = null;
    paintSardJuzDlg();
    if (!online()) {
      SJ.loading = false;
      SJ.offlineMode = true;
      SJ.readinessError = P2.SARD_READINESS_ERROR_AR || 'تعذر التحقق من جاهزية السرد حالياً';
      return paintSardJuzDlg();
    }
    try {
      const fetchRecitations = P2.fetchAllSardRecitations
        ? P2.fetchAllSardRecitations((from, to) =>
            db.from('recitation_entries')
              .select('activity_type,start_page,end_page')
              .eq('student_id', st.id)
              .eq('activity_type', 'sard')
              .order('id', { ascending: true })
              .range(from, to)
          )
        : db.from('recitation_entries')
            .select('activity_type,start_page,end_page')
            .eq('student_id', st.id)
            .eq('activity_type', 'sard')
            .order('id', { ascending: true })
            .range(0, 999)
            .then((r) => (r.error ? { ok: false, rows: [], truncated: false, error: P2.SARD_READINESS_ERROR_AR || 'تعذر التحقق من جاهزية السرد حالياً' } : { ok: true, rows: r.data || [], truncated: false, error: '' }));

      const [apRes, recRes] = await Promise.all([
        db.from('sard_juz_approvals').select('id,student_id,halaqa_id,juz,approved_on,note,approved_by').eq('student_id', st.id),
        fetchRecitations,
      ]);
      if (SJ.sid !== st.id || SJ.loadSeq !== seq) return;
      if (apRes.error) throw apRes.error;
      const map = new Map();
      for (const row of apRes.data || []) map.set(Number(row.juz), row);
      SJ.approved = map;

      if (!recRes || !recRes.ok) {
        SJ.ready = new Set();
        SJ.readinessError = recRes?.error || 'تعذر التحقق من جاهزية السرد حالياً';
        SJ.readinessTruncated = false;
      } else {
        SJ.readinessError = '';
        SJ.readinessTruncated = Boolean(recRes.truncated);
        SJ.ready = new Set(P2.readySardJuzs(recRes.rows || [], [...map.keys()]));
      }
    } catch (e) {
      if (SJ.sid !== st.id || SJ.loadSeq !== seq) return;
      SJ.err = friendlyErr(e);
      SJ.readinessError = 'تعذر التحقق من جاهزية السرد حالياً';
    }
    SJ.loading = false;
    paintSardJuzDlg();
  }

  function paintSardJuzDlg() {
    const st = SJ.student || {};
    const outboxAll = readOutbox();
    const pendingTotal = outboxAll.length;
    const errorTotal = outboxAll.filter((x) => x.status === 'error').length;
    const pendingMap = pendingForStudent(st.id);
    const approvedCount = SJ.approved.size;
    const readyCount = SJ.ready.size;

    const cells = [];
    for (let j = 1; j <= 30; j++) {
      const ap = SJ.approved.get(j);
      const pending = pendingMap.get(j);
      const isRd = SJ.ready.has(j);
      let cls = '';
      let sub = '';
      if (pending) {
        cls = pending.status === 'error' ? 'is-error' : (pending.action === 'approve' ? 'is-approved' : '');
        sub = pending.status === 'error' ? 'خطأ مزامنة' : (pending.action === 'approve' ? 'بانتظار' : 'إلغاء معلق');
      } else if (ap) {
        cls = 'is-approved';
        sub = 'معتمد';
      } else if (!SJ.readinessError && isRd) {
        cls = 'is-ready';
        sub = 'جاهز';
      }
      const badgeStyle = pending ? (pending.status === 'error' ? ' style="border-color:#b91c1c;color:#991b1b;"' : ' style="border-style:dashed;"') : '';
      cells.push(`<button type="button" class="p2-juz-cell ${cls}"${badgeStyle} onclick="HalaqatiP2UI.sjPick(${j})" aria-label="الجزء ${j} ${sub || (SJ.readinessError ? 'تعذر التحقق' : 'قيد الإنجاز')}"><b>${j}</b>${sub ? `<small>${sub}</small>` : ''}</button>`);
    }

    const syncBanner = pendingTotal > 0
      ? `<div class="p2-card" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border:1px solid ${errorTotal ? '#fca5a5' : 'var(--p2-gold, #b45309)'};border-radius:10px;" role="status" aria-live="polite">
          <span><b>بانتظار المزامنة: ${pendingTotal}</b>${errorTotal ? ` · <span style="color:#991b1b;">فشل مزامنة: ${errorTotal}</span>` : ''}</span>
          ${NX.btn(SJ.syncing ? 'جارٍ المزامنة…' : 'مزامنة الآن', { kind: 'outlined', small: true, disabled: SJ.syncing || !online(), onclick: 'HalaqatiP2UI.sjSyncNow()' })}
        </div>`
      : '';

    let detail = '';
    if (SJ.selectedJuz) {
      const j = SJ.selectedJuz;
      const range = P2.juzPageRange(j);
      const ap = SJ.approved.get(j);
      const pending = pendingMap.get(j);
      const pendingNotice = pending
        ? NX.notice(
            pending.status === 'error'
              ? `تعذرت مزامنة ${pending.action === 'approve' ? 'اعتماد' : 'إلغاء اعتماد'} الجزء ${j}: ${h(pending.last_error || 'رفض الخادم الطلب')}`
              : `طلب ${pending.action === 'approve' ? 'اعتماد' : 'إلغاء اعتماد'} الجزء ${j} محفوظ محلياً (${h(String(pending.queued_at || '').slice(0, 16).replace('T', ' '))}) بانتظار المزامنة.`,
            pending.status === 'error' ? 'danger' : 'warning'
          )
        : '';

      if (ap && !(pending && pending.action !== 'approve')) {
        const ts = ap.updated_at ? ` · آخر تحديث: ${h(String(ap.updated_at).slice(0, 16).replace('T', ' '))}` : '';
        detail = NX.card(`<div class="p2-stack">
          <b>الجزء ${j} (ص ${range[0]}–${range[1]}) — معتمد بتاريخ ${h(ap.approved_on || '')}</b>
          <small class="p2-note">بواسطة: <b>${h(actorLabel(ap.approved_by))}</b>${ts}</small>
          ${ap.note ? `<small class="p2-note">${h(ap.note)}</small>` : ''}
          ${pendingNotice}
          ${isStaff() ? NX.btn('إلغاء الاعتماد', { kind: 'danger', small: true, disabled: SJ.saving, onclick: `HalaqatiP2UI.sjRevoke(${j})` }) : ''}
        </div>`);
      } else {
        const pendingApprove = pending && pending.action === 'approve';
        const manualHint = !SJ.readinessError && !SJ.ready.has(j) && !SJ.readinessTruncated
          ? '<small class="p2-note">الجزء غير مكتمل السرد بعد، ويمكن للمحفظ اعتماده يدوياً مع تسجيل المعرّف والتاريخ.</small>'
          : '';
        detail = NX.card(`<div class="p2-stack">
          <b>اعتماد الجزء ${j} (ص ${range[0]}–${range[1]})</b>
          ${manualHint}
          ${pendingNotice}
          ${pendingApprove ? `<small class="p2-note">مجدول بواسطة: <b>${h(actorLabel(pending.approved_by))}</b> · بتاريخ ${h(pending.approved_on || '')}</small>` : ''}
          <div class="p2-field"><label for="p2SjNote">ملاحظة الاعتماد (اختياري)</label><input id="p2SjNote" type="text" value="${h(SJ.note || pending?.note || '')}" oninput="HalaqatiP2UI.sjNote(this.value)"></div>
          ${NX.btn(SJ.saving ? 'جارٍ الاعتماد…' : (pendingApprove ? `تحديث اعتماد الجزء ${j}` : `اعتماد الجزء ${j}`), { full: true, disabled: SJ.saving || !isStaff(), onclick: `HalaqatiP2UI.sjApprove(${j})` })}
          ${pendingApprove && isStaff() ? NX.btn('إلغاء الاعتماد المعلق', { kind: 'danger', small: true, disabled: SJ.saving, onclick: `HalaqatiP2UI.sjRevoke(${j})` }) : ''}
        </div>`);
      }
    }

    const readinessText = SJ.readinessError
      ? ` · <span style="color:#991b1b;">${h(SJ.readinessError)}</span>`
      : (readyCount ? ` · جاهز للاعتماد: <b>${readyCount}</b>` : '');
    const body = `<div class="p2-stack">
      <p class="p2-note">الطالب: <b>${h(st.full_name || '')}</b> · معتمد: <b>${approvedCount}/30</b>${readinessText}</p>
      ${syncBanner}
      ${SJ.offlineMode ? NX.notice('وضع عدم الاتصال — يمكنك الاعتماد أو إلغاء الاعتماد الآن وسيُحفظ الطلب في قائمة المزامنة.', 'warning') : ''}
      ${SJ.readinessError && !SJ.offlineMode ? NX.notice(h(SJ.readinessError), 'danger') : ''}
      ${SJ.readinessTruncated ? NX.notice('تم الوصول إلى الحد الأقصى لسجلات السرد (20,000 سجل) — قد لا تكون مؤشرات الجاهزية مكتملة، لكن الاعتماد اليدوي متاح.', 'warning') : ''}
      <div class="p2-juz-legend"><span><i class="p2-dot is-approved"></i>معتمد</span><span><i class="p2-dot is-ready"></i>جاهز (مكتمل السرد)</span><span><i class="p2-dot"></i>غير مكتمل</span></div>
      ${SJ.loading ? NX.skeleton(2) : `<div class="p2-juz-grid">${cells.join('')}</div>`}
      ${detail}
      ${SJ.err ? NX.notice(h(SJ.err), 'danger') : ''}
    </div>`;
    NX.dialog('p2SardDlg', 'اعتماد أجزاء السرد', body, {
      cls: 'ngm-dlg',
      footer: NX.btn('إغلاق', { kind: 'text', onclick: "NX.closeDialog('p2SardDlg')" }),
    });
  }

  function queueSardAction(action, juz, { approvedOn = null, note = null } = {}) {
    const ownerUid = currentUid();
    if (!ownerUid || !P2.enqueueSardOutboxItem || !SJ.student) {
      SJ.err = 'تعذر حفظ الطلب محلياً: معرّف المستخدم غير متوفر.';
      return false;
    }
    P2.enqueueSardOutboxItem(safeStorage(), ownerUid, {
      id: makeUuid(),
      student_id: SJ.student.id,
      halaqa_id: SJ.student.halaqa_id || null,
      juz,
      action,
      approved_on: action === 'approve' ? (approvedOn || todayIso()) : null,
      note: action === 'approve' ? (String(note ?? '').trim() || null) : null,
      approved_by: ownerUid,
      queued_at: new Date().toISOString(),
    });
    return true;
  }

  async function sjApprove(juz) {
    if (SJ.saving || !SJ.student || !isStaff()) return;
    const actor = currentUid() || null;
    const approvedOn = todayIso();
    const note = SJ.note;
    SJ.saving = true;
    SJ.err = '';
    paintSardJuzDlg();
    if (!online()) {
      const queued = queueSardAction('approve', juz, { approvedOn, note });
      if (queued) {
        SJ.note = '';
        say(`حُفظ اعتماد الجزء ${juz} محلياً بانتظار المزامنة`);
      }
      SJ.saving = false;
      return paintSardJuzDlg();
    }
    try {
      const payload = P2.buildSardJuzApprovalPayload({
        studentId: SJ.student.id,
        halaqaId: SJ.student.halaqa_id,
        juz,
        approvedOn,
        note,
        approvedBy: actor,
      });
      const r = await db.from('sard_juz_approvals').upsert(payload, { onConflict: 'student_id,juz' }).select().single();
      if (r.error) throw r.error;
      if (P2.removeSardOutboxItem && actor) P2.removeSardOutboxItem(safeStorage(), actor, SJ.student.id, juz);
      SJ.approved.set(juz, r.data || payload);
      SJ.ready.delete(juz);
      SJ.note = '';
      say(`تم اعتماد الجزء ${juz} بنجاح`);
    } catch (e) {
      if (P2.isSardNetworkError?.(e)) {
        const queued = queueSardAction('approve', juz, { approvedOn, note });
        if (queued) {
          SJ.note = '';
          say(`تعذر الاتصال — حُفظ اعتماد الجزء ${juz} بانتظار المزامنة`);
        }
      } else {
        SJ.err = friendlyErr(e);
      }
    }
    SJ.saving = false;
    paintSardJuzDlg();
  }

  function sjRevoke(juz) {
    const ap = SJ.approved.get(juz);
    const pending = SJ.student ? pendingForStudent(SJ.student.id).get(juz) : null;
    if ((!ap && !pending) || !SJ.student || !isStaff()) return;
    NX.confirm('إلغاء اعتماد الجزء', `إلغاء اعتماد الجزء ${juz} للطالب ${SJ.student.full_name}؟`, 'إلغاء الاعتماد', async () => {
      SJ.saving = true;
      SJ.err = '';
      paintSardJuzDlg();
      const actor = currentUid();
      // If only a queued offline approval exists and no server row exists, remove it locally
      if (!ap && pending && pending.action === 'approve' && P2.removeSardOutboxItem && actor) {
        P2.removeSardOutboxItem(safeStorage(), actor, SJ.student.id, juz);
        say(`أُلغي اعتماد الجزء ${juz} من قائمة المزامنة`);
        SJ.saving = false;
        return paintSardJuzDlg();
      }
      if (!online()) {
        if (queueSardAction('unapprove', juz)) {
          say(`حُفظ إلغاء اعتماد الجزء ${juz} محلياً بانتظار المزامنة`);
        }
        SJ.saving = false;
        return paintSardJuzDlg();
      }
      try {
        const r = await db.from('sard_juz_approvals').delete().eq('student_id', SJ.student.id).eq('juz', juz);
        if (r.error) throw r.error;
        if (P2.removeSardOutboxItem && actor) P2.removeSardOutboxItem(safeStorage(), actor, SJ.student.id, juz);
        SJ.approved.delete(juz);
        say(`أُلغي اعتماد الجزء ${juz}`);
      } catch (e) {
        if (P2.isSardNetworkError?.(e)) {
          if (queueSardAction('unapprove', juz)) {
            say(`تعذر الاتصال — حُفظ إلغاء اعتماد الجزء ${juz} بانتظار المزامنة`);
          }
        } else {
          SJ.err = friendlyErr(e);
        }
      }
      SJ.saving = false;
      paintSardJuzDlg();
    }, { danger: true });
  }

  /* -------------------------------------------------------------------
     2) Student Lifecycle Dialog (rc_student_status_change_v1)
     ------------------------------------------------------------------- */
  const LC = { student: null, status: 'active', saving: false, err: '', eligiblePlans: [], pausedCount: 0, resumePlanId: '' };
  const LC_OPTS = [
    ['active', 'نشط', 'يظهر في الحضور اليومي والتقارير'],
    ['inactive', 'غير نشط', 'إيقاف مؤقت للخطط النشطة دون حذف التاريخ'],
    ['suspended', 'موقوف', 'إيقاف مؤقت مع الاحتفاظ بجميع السجلات'],
    ['withdrawn', 'منسحب', 'أرشفة الطالب مع حفظ التقارير والتسميعات'],
  ];

  function loadStudentLifecyclePlans(st) {
    const allPlans = state.smartPlans || state.plans || [];
    const mine = (Array.isArray(allPlans) ? allPlans : []).filter((p) => p && String(p.student_id) === String(st.id));
    const paused = mine.filter((p) => p.status === 'paused');
    const todayDate = todayIso();
    const track = st.track_code === 'sard' ? 'general_hifz' : (st.track_code || 'general_hifz');
    const eligible = paused.filter((p) => P2.canResumePlan({
      status: p.status,
      marker: p.student_status_paused_at || p.settings?.student_status_paused_at || '',
      endDate: p.end_date ? String(p.end_date).slice(0, 10) : '',
      todayDate,
      sameScope: p.scope_type === 'student' && String(p.student_id) === String(st.id) && String(p.halaqa_id) === String(st.halaqa_id),
      legacy: Boolean(p.legacy),
      frozen: Boolean(p.frozen_at || p.frozenAt),
      planType: p.plan_type,
      track,
    }));
    return { pausedCount: paused.length, eligiblePlans: eligible };
  }

  function openLifecycleDialog(studentId) {
    const st = findStudent(studentId);
    if (!st) return say('الطالب غير موجود');
    const { pausedCount, eligiblePlans } = loadStudentLifecyclePlans(st);
    LC.student = st;
    LC.status = st.status || 'active';
    LC.saving = false;
    LC.err = '';
    LC.pausedCount = pausedCount;
    LC.eligiblePlans = eligiblePlans;
    LC.resumePlanId = '';
    paintLifecycleDlg();
  }

  function paintLifecycleDlg() {
    const st = LC.student || {};
    const reactivating = (st.status || 'active') !== 'active' && LC.status === 'active';
    let resumeHtml = '';
    if (reactivating) {
      if (LC.eligiblePlans.length) {
        resumeHtml = `<div class="p2-stack" role="radiogroup" aria-label="استئناف الخطة عند إعادة التفعيل">
          <small class="p2-note">توجد خطط متوقفة مؤهلة للاستئناف:</small>
          <label class="p2-check"><input type="radio" name="p2LcResume" value="" ${!LC.resumePlanId ? 'checked' : ''} onchange="HalaqatiP2UI.lcResume('')"><span>إنشاء خطة جديدة لاحقًا</span></label>
          ${LC.eligiblePlans.map((p) => {
            const label = p.title || p.plan_type || 'خطة موقوفة';
            const end = p.end_date ? String(p.end_date).slice(0, 10) : '';
            return `<label class="p2-check"><input type="radio" name="p2LcResume" value="${h(p.id)}" ${LC.resumePlanId === p.id ? 'checked' : ''} onchange="HalaqatiP2UI.lcResume('${h(p.id)}')"><span>استئناف: <b>${h(label)}</b>${end ? ` (حتى ${h(end)})` : ''}</span></label>`;
          }).join('')}
        </div>`;
      } else if (LC.pausedCount > 0) {
        resumeHtml = NX.notice('توجد خطط متوقفة سابقًا ولكن لا توجد خطة مؤهلة للاستئناف (منتهية الصلاحية أو غير مطابقة للنطاق/المسار). يمكنك إعادة تفعيل الطالب وإنشاء خطة جديدة لاحقًا.', 'warning');
      }
    }
    const body = `<div class="p2-stack">
      <p class="p2-note">تغيير حالة الطالب <b>${h(st.full_name || '')}</b> يتم عبر عقد الخادم الآمن <code>rc_student_status_change_v1</code> مع حفظ التاريخ كاملًا.</p>
      <div class="p2-stack">${LC_OPTS.map(([val, label, desc]) =>
        `<button type="button" class="p2-preset-card ${LC.status === val ? 'is-active' : ''}" onclick="HalaqatiP2UI.lcPick('${val}')"><b>${label}</b><small>${desc}</small></button>`
      ).join('')}</div>
      ${resumeHtml}
      ${LC.err ? NX.notice(h(LC.err), 'danger') : ''}
    </div>`;
    NX.dialog('p2LifecycleDlg', 'دورة حياة الطالب', body, {
      cls: 'nx-small-dlg',
      footer: `${NX.btn('إلغاء', { kind: 'text', disabled: LC.saving, onclick: "NX.closeDialog('p2LifecycleDlg')" })}
        ${NX.btn(LC.saving ? 'جارٍ الحفظ…' : 'تطبيق الحالة', { kind: LC.status === 'active' ? 'filled' : 'danger', disabled: LC.saving || LC.status === st.status, onclick: 'HalaqatiP2UI.lcSave()' })}`,
    });
  }

  function lcSave() {
    const st = LC.student;
    if (!st || LC.saving || LC.status === st.status) return;
    const run = async () => {
      if (!online()) {
        LC.err = 'تغيير حالة الطالب يتطلب اتصالًا بالخادم لتأكيد السجلات.';
        return paintLifecycleDlg();
      }
      LC.saving = true;
      LC.err = '';
      paintLifecycleDlg();
      try {
        let expectedAt = st.updated_at || null;
        if (!expectedAt) {
          const fresh = await db.from('students').select('updated_at').eq('id', st.id).single();
          if (fresh.error || !fresh.data?.updated_at) throw fresh.error || new Error('تعذر التحقق من تاريخ آخر تحديث للطالب');
          expectedAt = fresh.data.updated_at;
          st.updated_at = expectedAt;
        }
        let resumePlanId = null;
        let expectedPlanUpdatedAt = null;
        if (LC.status === 'active' && LC.resumePlanId) {
          const plan = LC.eligiblePlans.find((p) => String(p.id) === String(LC.resumePlanId));
          if (!plan) throw new Error('الخطة المختارة لم تعد مؤهلة للاستئناف');
          let planUpdatedAt = plan.updated_at || null;
          if (!planUpdatedAt) {
            const fp = await db.from('smart_plans').select('updated_at').eq('id', plan.id).single();
            if (fp.error || !fp.data?.updated_at) throw fp.error || new Error('تعذر التحقق من تاريخ آخر تحديث للخطة');
            planUpdatedAt = fp.data.updated_at;
            plan.updated_at = planUpdatedAt;
          }
          resumePlanId = plan.id;
          expectedPlanUpdatedAt = planUpdatedAt;
        }
        const args = P2.buildStatusChangeRpcArgs({
          requestId: makeUuid(),
          studentId: st.id,
          expectedUpdatedAt: expectedAt,
          status: LC.status,
          resumePlanId,
          expectedPlanUpdatedAt,
        });
        const r = await db.rpc('rc_student_status_change_v1', args);
        if (r.error) throw r.error;
        if (r.data && r.data.ok === false) {
          if (r.data.conflict && typeof loadAll === 'function') await loadAll(true);
          throw new Error(r.data.error || 'تعذر تغيير حالة الطالب');
        }
        st.status = r.data?.status || LC.status;
        NX.closeDialog('p2LifecycleDlg');
        say('تم تحديث حالة الطالب بنجاح');
        if (typeof loadAll === 'function') await loadAll(true);
        render();
      } catch (e) {
        LC.err = friendlyErr(e);
        LC.saving = false;
        paintLifecycleDlg();
      }
    };
    if (LC.status !== 'active') {
      NX.confirm('تأكيد تغيير الحالة', `سيتم تحويل «${st.full_name}» إلى حالة غير نشطة وإيقاف الخطط الجارية مؤقتًا.`, 'تأكيد', run, { danger: true });
    } else {
      run();
    }
  }

  /* -------------------------------------------------------------------
     3) Student Quick Completion Sheet
     ------------------------------------------------------------------- */
  const QC = { student: null, draft: {}, expectedUpdatedAt: null, conflict: false, saving: false, err: '' };

  function openQuickCompletion(studentId) {
    const st = findStudent(studentId);
    if (!st) return say('الطالب غير موجود');
    QC.student = st;
    QC.expectedUpdatedAt = st.updated_at || null;
    QC.conflict = false;
    QC.draft = {
      national_id: st.national_id || '',
      date_of_birth: st.date_of_birth ? String(st.date_of_birth).slice(0, 10) : '',
      guardian_phone: st.guardian_phone || '',
      category_id: st.category_id || '',
    };
    QC.saving = false;
    QC.err = '';
    paintQuickCompletionDlg();
  }

  async function qcRefresh() {
    const st = QC.student;
    if (!st || QC.saving) return;
    if (!online()) {
      QC.err = 'إعادة التحميل تحتاج اتصالًا بالإنترنت.';
      return paintQuickCompletionDlg();
    }
    QC.saving = true;
    QC.err = '';
    paintQuickCompletionDlg();
    try {
      const fresh = await db.from('students').select('*').eq('id', st.id).single();
      if (fresh.error) throw fresh.error;
      if (fresh.data) {
        Object.assign(st, fresh.data);
        QC.expectedUpdatedAt = fresh.data.updated_at || null;
        QC.draft = {
          national_id: st.national_id || '',
          date_of_birth: st.date_of_birth ? String(st.date_of_birth).slice(0, 10) : '',
          guardian_phone: st.guardian_phone || '',
          category_id: st.category_id || '',
        };
      }
      QC.conflict = false;
      say('تم تحديث بيانات الطالب');
    } catch (e) {
      QC.err = friendlyErr(e);
    }
    QC.saving = false;
    paintQuickCompletionDlg();
  }

  function paintQuickCompletionDlg() {
    const st = QC.student || {};
    const missing = P2.missingStudentFields(st);
    const done = 4 - missing.length;
    const cats = (state.categories || []).filter((c) => c.active !== false && (!st.halaqa_id || c.halaqa_id === st.halaqa_id));
    const conflictBox = QC.conflict
      ? `<div class="p2-stack">${NX.notice(h(QC.err || 'تم تعديل بيانات الطالب من جهاز آخر — يرجى إعادة التحميل والمحاولة مجدداً'), 'danger')}${NX.btn('إعادة التحميل', { kind: 'outlined', small: true, disabled: QC.saving, onclick: 'HalaqatiP2UI.qcRefresh()' })}</div>`
      : (QC.err ? NX.notice(h(QC.err), 'danger') : '');
    const body = `<div class="p2-stack">
      <p class="p2-note">اكتمال بيانات <b>${h(st.full_name || '')}</b>: <b>${done}/4</b>${missing.length ? ` · الناقص: ${h(missing.map(P2.missingStudentFieldLabel).join('، '))}` : ' · جميع الحقول مكتملة'}</p>
      <div class="p2-progress"><i style="transform:scaleX(${Math.max(0.05, done / 4)})"></i></div>
      <div class="p2-field"><label for="p2QcNid">رقم الهوية</label><input id="p2QcNid" inputmode="numeric" value="${h(QC.draft.national_id)}" oninput="HalaqatiP2UI.qcSet('national_id',this.value)"></div>
      <div class="p2-field"><label for="p2QcDob">تاريخ الميلاد</label><input id="p2QcDob" type="date" max="${todayIso()}" value="${h(QC.draft.date_of_birth)}" onchange="HalaqatiP2UI.qcSet('date_of_birth',this.value)"></div>
      <div class="p2-field"><label for="p2QcPhone">جوال ولي الأمر</label><input id="p2QcPhone" type="tel" inputmode="tel" value="${h(QC.draft.guardian_phone)}" oninput="HalaqatiP2UI.qcSet('guardian_phone',this.value)"></div>
      <div class="p2-field"><label for="p2QcCat">الفئة</label><select id="p2QcCat" onchange="HalaqatiP2UI.qcSet('category_id',this.value)"><option value="">بدون فئة</option>${cats.map((c) => `<option value="${h(c.id)}" ${QC.draft.category_id === c.id ? 'selected' : ''}>${h(c.name)}</option>`).join('')}</select></div>
      ${conflictBox}
    </div>`;
    NX.dialog('p2QcDlg', 'استكمال بيانات الطالب', body, {
      cls: 'nx-small-dlg',
      footer: `${NX.btn('إلغاء', { kind: 'text', disabled: QC.saving, onclick: "NX.closeDialog('p2QcDlg')" })}
        ${QC.conflict ? NX.btn('إعادة التحميل', { kind: 'outlined', disabled: QC.saving, onclick: 'HalaqatiP2UI.qcRefresh()' }) : ''}
        ${NX.btn(QC.saving ? 'جارٍ الحفظ…' : 'حفظ البيانات', { disabled: QC.saving || QC.conflict, onclick: 'HalaqatiP2UI.qcSave()' })}`,
    });
  }

  async function qcSave() {
    const st = QC.student;
    if (!st || QC.saving) return;
    const nid = P1?.normalizeNationalId ? P1.normalizeNationalId(QC.draft.national_id) : String(QC.draft.national_id || '').replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776)).replace(/\s+/g, '');
    if (nid && !/^[0-9]{5,20}$/.test(nid)) {
      QC.err = 'رقم الهوية يجب أن يتكون من 5 إلى 20 رقمًا';
      return paintQuickCompletionDlg();
    }
    const dob = String(QC.draft.date_of_birth || '').trim();
    const validDob = P2.isPastOrTodayIsoDate ? P2.isPastOrTodayIsoDate(dob, todayIso()) : (P2.isStrictIsoDate(dob) && dob <= todayIso());
    if (dob && !validDob) {
      QC.err = 'تاريخ الميلاد غير صالح أو في المستقبل (YYYY-MM-DD)';
      return paintQuickCompletionDlg();
    }
    if (!online()) {
      QC.err = 'حفظ استكمال البيانات يحتاج اتصالًا بالإنترنت.';
      return paintQuickCompletionDlg();
    }
    const expectedUpdatedAt = QC.expectedUpdatedAt || st.updated_at || null;
    QC.saving = true;
    QC.conflict = false;
    QC.err = '';
    paintQuickCompletionDlg();
    try {
      const patch = {
        national_id: nid || null,
        date_of_birth: dob || null,
        guardian_phone: String(QC.draft.guardian_phone || '').trim() || null,
        category_id: String(QC.draft.category_id || '').trim() || null,
        updated_at: new Date().toISOString(),
      };
      let query = db.from('students').update(patch).eq('id', st.id);
      if (expectedUpdatedAt) query = query.eq('updated_at', expectedUpdatedAt);
      const r = await query.select('id, updated_at');
      const cas = P2.evaluateCasUpdateResult
        ? P2.evaluateCasUpdateResult(r)
        : (r.error ? { ok: false, conflict: false, error: friendlyErr(r.error) }
          : (Array.isArray(r.data) && r.data.length === 0
            ? { ok: false, conflict: true, error: 'تم تعديل بيانات الطالب من جهاز آخر — يرجى إعادة التحميل والمحاولة مجدداً' }
            : { ok: true, conflict: false, row: Array.isArray(r.data) ? r.data[0] : r.data }));
      if (!cas.ok) {
        if (cas.conflict) {
          QC.conflict = true;
          QC.err = cas.error;
          QC.saving = false;
          return paintQuickCompletionDlg();
        }
        throw r.error || new Error(cas.error);
      }
      Object.assign(st, patch, cas.row || {});
      QC.expectedUpdatedAt = cas.row?.updated_at || patch.updated_at;
      NX.closeDialog('p2QcDlg');
      say('تم استكمال بيانات الطالب بنجاح');
      render();
    } catch (e) {
      QC.err = friendlyErr(e);
      QC.saving = false;
      paintQuickCompletionDlg();
    }
  }

  /* -------------------------------------------------------------------
     4) Khatm Approval Dialog (rc_stability_approve_khatm)
     ------------------------------------------------------------------- */
  const makeKhDraft = (st = null, reqId = '') => (
    P2.createEmptyKhatmDraft
      ? P2.createEmptyKhatmDraft(st, reqId)
      : {
          student: st,
          requestId: reqId,
          expectedTrack: st?.track_code || 'general_hifz',
          enabled: true,
          deferAllowed: false,
          defer: false,
          surah: '1',
          ayah: '1',
          targetPages: '20',
          route: 'forward_surahs_forward_ayahs',
          continuous: true,
          weekdays: [0, 1, 2, 3, 4],
          reason: '',
          confirmed: false,
          saving: false,
          busy: false,
          err: '',
          error: '',
        }
  );
  const KH = makeKhDraft(null, '');
  const setKhErr = (msg) => { KH.err = msg; KH.error = msg; };
  const setKhBusy = (flag) => { KH.saving = Boolean(flag); KH.busy = Boolean(flag); };

  async function openKhatmApproval(studentId) {
    const st = findStudent(studentId);
    if (!st) return say('الطالب غير موجود');
    const reqId = makeUuid();
    Object.assign(KH, makeKhDraft(st, reqId));
    paintKhatmDlg();
    if (online()) {
      try {
        const cap = await db.rpc('rc_stability_khatm_capabilities');
        if (KH.requestId !== reqId) return;
        if (!cap.error && cap.data) {
          if (cap.data.enabled === false) KH.enabled = false;
          if (cap.data.transition_only === true || cap.data.defer_allowed === true) KH.deferAllowed = true;
          paintKhatmDlg();
        }
      } catch (_e) {}
    }
  }

  function paintKhatmDlg() {
    const st = KH.student || {};
    const maxA = P2.maxAyahForSurah(KH.surah) || 7;
    const surahList = window.HalaqatiMushafState?.SURAHS || window.QURAN_SURAHS || [];
    const surahs = surahList.length
      ? surahList.map((s) => `<option value="${s.id}" ${String(s.id) === String(KH.surah) ? 'selected' : ''}>${s.id}. ${h(s.name)}</option>`).join('')
      : Array.from({ length: 114 }, (_, i) => `<option value="${i + 1}" ${String(i + 1) === String(KH.surah) ? 'selected' : ''}>سورة ${i + 1}</option>`).join('');
    const inactiveWarn = st.status && st.status !== 'active' ? NX.notice('لا يمكن اعتماد الختم لطالب غير نشط.', 'warning') : '';
    const disabledBanner = !KH.enabled ? NX.notice('ميزة اعتماد الختم غير مفعّلة حاليًا من الخادم.', 'warning') : '';
    const body = `<div class="p2-stack">
      <p class="p2-note">اعتماد ختم القرآن للطالب <b>${h(st.full_name || '')}</b> ونقله إلى مسار التثبيت مع حفظ تاريخ الحفظ كاملًا.</p>
      ${disabledBanner}${inactiveWarn}
      ${KH.deferAllowed ? `<label class="p2-check"><input type="checkbox" ${KH.defer ? 'checked' : ''} onchange="HalaqatiP2UI.khSet('defer',this.checked)"><span>اعتماد الختم الآن وإعداد خطة التثبيت لاحقًا</span></label>` : ''}
      ${!KH.defer ? `<div class="p2-two">
        <div class="p2-field"><label for="p2KhSurah">بداية التثبيت (السورة)</label><select id="p2KhSurah" onchange="HalaqatiP2UI.khSet('surah',this.value)">${surahs}</select></div>
        <div class="p2-field"><label for="p2KhAyah">رقم الآية (1–${maxA})</label><input id="p2KhAyah" type="number" min="1" max="${maxA}" value="${h(KH.ayah)}" oninput="HalaqatiP2UI.khSet('ayah',this.value)"></div>
      </div>
      <div class="p2-two">
        <div class="p2-field"><label for="p2KhPages">الهدف الشهري (صفحات)</label><input id="p2KhPages" type="number" min="1" max="604" value="${h(KH.targetPages)}" oninput="HalaqatiP2UI.khSet('targetPages',this.value)"></div>
        <div class="p2-field"><label for="p2KhRoute">اتجاه التثبيت</label><select id="p2KhRoute" onchange="HalaqatiP2UI.khSet('route',this.value)">${P2.KHATM_ROUTES.map((r) => `<option value="${r.value}" ${KH.route === r.value ? 'selected' : ''}>${r.label}</option>`).join('')}</select></div>
      </div>
      <label class="p2-check"><input type="checkbox" ${KH.continuous ? 'checked' : ''} onchange="HalaqatiP2UI.khSet('continuous',this.checked)"><span>تفعيل التثبيت المستمر</span></label>
      <div><small class="p2-note">أيام التسميع:</small><div class="p2-days">${DAYS_AR.map(([d, lbl]) => `<button type="button" class="p2-day" aria-pressed="${KH.weekdays.includes(Number(d))}" onclick="HalaqatiP2UI.khDay(${d})">${lbl}</button>`).join('')}</div></div>` : ''}
      <div class="p2-field"><label for="p2KhReason">سبب أو ملاحظة الاعتماد</label><textarea id="p2KhReason" rows="2" maxlength="1000" oninput="HalaqatiP2UI.khSet('reason',this.value)">${h(KH.reason)}</textarea></div>
      <label class="p2-check"><input type="checkbox" ${KH.confirmed ? 'checked' : ''} onchange="HalaqatiP2UI.khSet('confirmed',this.checked)"><span>أؤكد تحقق المحفظ من إتمام الطالب للقرآن الكريم</span></label>
      ${KH.err ? NX.notice(h(KH.err), 'danger') : ''}
    </div>`;
    const blocked = KH.saving || !KH.enabled || (st.status && st.status !== 'active');
    NX.dialog('p2KhatmDlg', 'اعتماد ختم القرآن', body, {
      cls: 'ngm-dlg',
      footer: `${NX.btn('إلغاء', { kind: 'text', disabled: KH.saving, onclick: "NX.closeDialog('p2KhatmDlg')" })}
        ${NX.btn(KH.saving ? 'جارٍ الاعتماد…' : 'اعتماد الختم', { disabled: blocked, onclick: 'HalaqatiP2UI.khSave()' })}`,
    });
  }

  async function khSave() {
    if (KH.saving || !KH.student || !KH.enabled) return;
    if (KH.student.status && KH.student.status !== 'active') {
      setKhErr('لا يمكن اعتماد الختم لطالب غير نشط.');
      return paintKhatmDlg();
    }
    const chk = P2.validateKhatmApprovalInput({
      confirmed: KH.confirmed,
      reason: KH.reason,
      deferConfiguration: KH.defer,
      startSurah: KH.surah,
      startAyah: KH.ayah,
      targetPages: KH.targetPages,
      weekdays: KH.weekdays,
    });
    if (!chk.ok) {
      setKhErr(chk.error);
      return paintKhatmDlg();
    }
    if (!online()) {
      setKhErr('اعتماد الختم يتطلب اتصالًا مباشرًا بالخادم.');
      return paintKhatmDlg();
    }
    setKhBusy(true);
    setKhErr('');
    paintKhatmDlg();
    try {
      let r;
      const expectedTrack = KH.expectedTrack || KH.student.track_code || 'general_hifz';
      if (KH.defer) {
        if ((KH.student.track_code || 'general_hifz') !== 'general_hifz') {
          throw new Error('تغير مسار الطالب؛ حدّث البيانات');
        }
        r = await db.rpc('rc_stability_approve_khatm_transition', {
          p_student_id: KH.student.id,
          p_request_id: KH.requestId,
          p_reason: String(KH.reason ?? '').trim(),
        });
      } else {
        const args = P2.buildKhatmApprovalRpcArgs({
          studentId: KH.student.id,
          requestId: KH.requestId,
          expectedTrack,
          startSurah: KH.surah,
          startAyah: KH.ayah,
          route: KH.route,
          targetPages: KH.targetPages,
          continuous: KH.continuous,
          reason: KH.reason,
          weekdays: KH.weekdays,
          deferConfiguration: false,
        });
        r = await db.rpc('rc_stability_approve_khatm', args);
      }
      if (r.error) throw r.error;
      if (r.data && r.data.ok === false) throw new Error(r.data.error || 'تعذر اعتماد الختم');
      NX.closeDialog('p2KhatmDlg');
      say('تم اعتماد ختم القرآن بنجاح');
      if (typeof loadAll === 'function') await loadAll(true);
      render();
    } catch (e) {
      setKhErr(friendlyErr(e));
      setKhBusy(false);
      paintKhatmDlg();
    }
  }

  /* -------------------------------------------------------------------
     5) Smart Plan Quick Presets Modal
     ------------------------------------------------------------------- */
  const PRESET_ACTIVITY_MAP = { hifz: 'new_hifz', review: 'review_near', sard: 'sard' };
  const PRESET_ACTIVITY_ITEMS = [
    ['new_hifz', 'حفظ جديد'],
    ['review_near', 'مراجعة قريبة'],
    ['sard', 'سرد'],
  ];

  function openQuickPlanPresets(studentId) {
    const cards = P2.SMART_PLAN_QUICK_PRESETS.map((p) =>
      `<button type="button" class="p2-preset-card" onclick="HalaqatiP2UI.pickPreset('${h(studentId || '')}','${p.id}')"><b>${h(p.label)}</b><small>${h(p.subtitle)}</small></button>`
    ).join('');
    NX.dialog('p2PresetDlg', 'قوالب الخطة السريعة', `<div class="p2-stack"><p class="p2-note">اختر نوع الخطة لفتح نموذج الإنشاء جاهزًا بالإعدادات المناسبة.</p><div class="p2-preset-grid">${cards}</div></div>`, {
      cls: 'nx-small-dlg',
      footer: NX.btn('إغلاق', { kind: 'text', onclick: "NX.closeDialog('p2PresetDlg')" }),
    });
  }

  function applyPresetActivitiesToForm(preset) {
    const form = document.getElementById('smartPlanForm');
    if (!form) return;
    const desired = new Set((preset.enabledActivities || []).map((a) => PRESET_ACTIVITY_MAP[a] || a));
    let box = document.getElementById('p2PresetActivities');
    if (!box) {
      box = document.createElement('section');
      box.id = 'p2PresetActivities';
      box.className = 'np-es';
      box.innerHTML = `<h4>الأنشطة المفعّلة في القالب</h4>
        <input type="hidden" id="spEnabledActivities" name="enabled_activities" value="">
        <div class="p2-days">${PRESET_ACTIVITY_ITEMS.map(([val, lbl]) =>
          `<label class="p2-check"><input type="checkbox" data-p2-act="${val}" value="${val}"><span>${lbl}</span></label>`
        ).join('')}</div>
        <small class="p2-note" id="p2PresetActNote"></small>`;
      const titleField = document.getElementById('spTitle')?.closest('label');
      if (titleField) titleField.after(box);
      else form.querySelector('.nx-dlg-content')?.prepend(box);
      box.addEventListener('change', syncPresetActivitiesState);
    }
    box.querySelectorAll('input[data-p2-act]').forEach((cb) => {
      cb.checked = desired.has(cb.dataset.p2Act);
    });
    box.dataset.presetId = preset.id;
    syncPresetActivitiesState();
  }

  function syncPresetActivitiesState() {
    const box = document.getElementById('p2PresetActivities');
    if (!box) return;
    const active = [...box.querySelectorAll('input[data-p2-act]:checked')].map((cb) => cb.dataset.p2Act);
    const hidden = document.getElementById('spEnabledActivities');
    if (hidden) hidden.value = active.join(',');
    const form = document.getElementById('smartPlanForm');
    if (form) form.dataset.p2EnabledActivities = active.join(',');
    const note = document.getElementById('p2PresetActNote');
    if (note) {
      const labels = active.map((k) => PRESET_ACTIVITY_ITEMS.find(([v]) => v === k)?.[1] || k);
      note.textContent = labels.length ? `الأنشطة المفعّلة: ${labels.join(' + ')}` : 'اختر نشاطًا واحدًا على الأقل.';
    }
    const sardFields = document.getElementById('spSardWeekFields');
    if (sardFields) sardFields.classList.toggle('hidden', !active.includes('sard'));
  }

  async function pickPreset(studentId, presetId) {
    const preset = P2.SMART_PLAN_QUICK_PRESETS.find((x) => x.id === presetId);
    NX.closeDialog('p2PresetDlg');
    if (typeof openPlan !== 'function') return;
    await openPlan(studentId || '');
    if (!preset) return;
    const typeEl = document.getElementById('spType');
    if (typeEl && [...typeEl.options].some((o) => o.value === preset.planType)) {
      typeEl.value = preset.planType;
      typeEl.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const titleEl = document.getElementById('spTitle');
    const presetLabels = new Set(P2.SMART_PLAN_QUICK_PRESETS.map((x) => x.label));
    if (titleEl && (!titleEl.value.trim() || presetLabels.has(titleEl.value.trim()))) titleEl.value = preset.label;
    applyPresetActivitiesToForm(preset);
  }

  /* -------------------------------------------------------------------
     6) Word Lens Popover + Collapsible Mushaf Dock + 2-Step Recitation Enhancer
     ------------------------------------------------------------------- */
  let lensEl = null;
  let lensTriggerEl = null;
  function closeWordLens(restoreFocus = false) {
    if (lensEl) { lensEl.remove(); lensEl = null; }
    if (restoreFocus && lensTriggerEl && lensTriggerEl.isConnected) {
      try { lensTriggerEl.focus(); } catch (_e) {}
    }
    lensTriggerEl = null;
  }

  function showWordLens(wordEl) {
    if (window.HalaqatiP3UI?.openWordLens) {
      closeWordLens(false);
      return window.HalaqatiP3UI.openWordLens({
        id: wordEl.getAttribute('data-wid') || '',
        el: wordEl,
        wordText: (wordEl.getAttribute('aria-label') || wordEl.textContent || 'كلمة').split(' — ')[0],
        tilawahMode: Boolean(document.querySelector('.hm-tilawah-category')),
      });
    }
    closeWordLens(false);
    lensTriggerEl = wordEl;
    const label = wordEl.getAttribute('aria-label') || wordEl.textContent || 'كلمة';
    const wid = wordEl.getAttribute('data-wid') || '';
    const d = document.createElement('div');
    d.className = 'p2-word-lens';
    d.setAttribute('role', 'dialog');
    d.setAttribute('aria-label', 'عدسة الكلمة');
    d.innerHTML = `<div class="p2-lens-head"><span class="p2-lens-word" lang="ar">${h(label)}</span>${NX.btn('إغلاق', { kind: 'text', small: true, onclick: 'HalaqatiP2UI.closeWordLens(true)' })}</div>
      <div class="p2-tilawah-groups">${P2.TILAWAH_MARK_GROUPS.map((g) =>
        `<button type="button" class="p2-tchip" data-p2-cat="${g.primaryCategory}"><span class="p2-tbadge">${g.shortBadge}</span><span>${g.label}</span></button>`
      ).join('')}</div>`;
    d.querySelectorAll('[data-p2-cat]').forEach((btn) => {
      btn.addEventListener('click', () => window.HalaqatiP2UI.applyLensMark(wid, btn.dataset.p2Cat));
    });
    document.body.appendChild(d);
    lensEl = d;
  }

  function enhanceMushafDom() {
    document.querySelectorAll('.hm-dock').forEach((dock) => {
      if (dock.dataset.p2DockReady) return;
      dock.dataset.p2DockReady = '1';
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'p2-dock-toggle';
      toggle.setAttribute('aria-expanded', 'true');
      toggle.textContent = 'إخفاء أدوات التعليم ▾';
      toggle.addEventListener('click', () => {
        const collapsed = dock.classList.toggle('p2-dock-collapsed');
        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.textContent = collapsed ? 'إظهار أدوات التعليم ▴' : 'إخفاء أدوات التعليم ▾';
      });
      dock.parentElement?.insertBefore(toggle, dock);
    });

    document.querySelectorAll('.hm-tilawah-category').forEach((lbl) => {
      if (lbl.dataset.p2TilawahReady) return;
      lbl.dataset.p2TilawahReady = '1';
      const select = lbl.querySelector('select');
      if (!select) return;
      const strip = document.createElement('div');
      strip.className = 'p2-tilawah-groups';
      strip.setAttribute('role', 'group');
      strip.setAttribute('aria-label', 'تصنيف علامات التلاوة الموحد');
      const sync = () => {
        const activeGrp = P2.classifyTilawahMarkGroup(select.value);
        strip.querySelectorAll('.p2-tchip').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.group === activeGrp)));
      };
      strip.innerHTML = P2.TILAWAH_MARK_GROUPS.map((g) =>
        `<button type="button" class="p2-tchip" data-group="${g.key}" aria-pressed="false"><span class="p2-tbadge">${g.shortBadge}</span><span>${g.label}</span></button>`
      ).join('');
      strip.querySelectorAll('.p2-tchip').forEach((btn, idx) => {
        btn.addEventListener('click', () => {
          const cat = P2.TILAWAH_MARK_GROUPS[idx].primaryCategory;
          if ([...select.options].some((o) => o.value === cat)) {
            select.value = cat;
            select.dispatchEvent(new Event('change', { bubbles: true }));
          }
          sync();
        });
      });
      select.addEventListener('change', sync);
      sync();
      lbl.after(strip);
    });
  }

  const recStepByState = new WeakMap();
  let recStepSeq = 0;

  function getActiveRecStateKey() {
    const rec = window.NSR?.R?.rec;
    return rec && typeof rec === 'object' ? rec : null;
  }

  function applyRecitationStep(body, bar, step, { focusTab = false } = {}) {
    const st = Number(step) === 1 ? 1 : 0;
    const recKey = getActiveRecStateKey();
    if (recKey) recStepByState.set(recKey, st);
    bar.dataset.activeStep = String(st);
    const numEl = bar.querySelector('[data-p2-step-num]');
    if (numEl) numEl.textContent = st === 0 ? '1/2' : '2/2';
    const fillEl = bar.querySelector('[data-p2-step-fill]');
    if (fillEl) fillEl.style.transform = st === 0 ? 'scaleX(0.5)' : 'scaleX(1)';
    bar.querySelectorAll('[role="tab"][data-p2-step]').forEach((tab) => {
      const on = Number(tab.dataset.p2Step) === st;
      tab.classList.toggle('is-on', on);
      tab.setAttribute('aria-selected', String(on));
      tab.setAttribute('tabindex', on ? '0' : '-1');
      if (on && focusTab) {
        try { tab.focus(); } catch (_e) {}
      }
    });
    const panels = [...body.querySelectorAll(':scope > .p2-step-panel[role="tabpanel"]')];
    let activePanel = null;
    panels.forEach((panel) => {
      const idx = Number(panel.dataset.p2StepPanel);
      const on = idx === st;
      panel.hidden = !on;
      panel.setAttribute('aria-hidden', String(!on));
      panel.classList.toggle('is-active', on);
      if (on) {
        panel.style.display = 'flex';
        panel.style.flexDirection = 'column';
        panel.style.gap = '12px';
        activePanel = panel;
      } else {
        panel.style.display = '';
        panel.style.flexDirection = '';
        panel.style.gap = '';
      }
    });
    if (activePanel && typeof activePanel.scrollIntoView === 'function') {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      try { activePanel.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' }); } catch (_e) {}
    }
  }

  function enhanceRecitationDialog() {
    document.querySelectorAll('.nr-rec-dlg, #nrRecDlg, #recDlg, .nx-dlg').forEach((dlg) => {
      const title = dlg.querySelector('h2,h3,.nx-dlg-title')?.textContent || '';
      if (!/تسميع|تسجيل/.test(title)) return;
      const body = dlg.querySelector('.nx-dlg-content') || dlg;
      if (body.querySelector('.p2-step-bar')) return;

      const children = [...body.children].filter((el) =>
        !el.classList.contains('nr-dlg-sub') && !el.classList.contains('nx-notice')
      );
      const step0Els = [];
      const step1Els = [];
      children.forEach((el) => {
        if (el.matches('.nr-lab, .nr-types, .nr-range')) step0Els.push(el);
        else if (el.matches('.nr-cnt-row, .nr-tilawah, .nr-eval, #nrEval') || Boolean(el.querySelector?.('#nrRecNote, textarea'))) step1Els.push(el);
      });
      if (!step0Els.length || !step1Els.length) return;

      const uid = ++recStepSeq;
      const tab0Id = `p2StepTab-${uid}-0`;
      const tab1Id = `p2StepTab-${uid}-1`;
      const panel0Id = `p2StepPanel-${uid}-0`;
      const panel1Id = `p2StepPanel-${uid}-1`;

      const panel0 = document.createElement('div');
      panel0.className = 'p2-step-panel';
      panel0.id = panel0Id;
      panel0.dataset.p2StepPanel = '0';
      panel0.setAttribute('role', 'tabpanel');
      panel0.setAttribute('aria-labelledby', tab0Id);

      const panel1 = document.createElement('div');
      panel1.className = 'p2-step-panel';
      panel1.id = panel1Id;
      panel1.dataset.p2StepPanel = '1';
      panel1.setAttribute('role', 'tabpanel');
      panel1.setAttribute('aria-labelledby', tab1Id);

      // Anchor insertion before the first step0/step1 node so headers/errors stay above
      const anchor = step0Els[0];
      anchor.before(panel0, panel1);
      step0Els.forEach((el) => panel0.appendChild(el));
      step1Els.forEach((el) => panel1.appendChild(el));

      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'p2-action-btn is-gold';
      nextBtn.textContent = 'التالي: المصحف / التقييم / الحفظ ←';
      nextBtn.addEventListener('click', () => applyRecitationStep(body, bar, 1));
      panel0.appendChild(nextBtn);

      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'p2-action-btn';
      prevBtn.textContent = '→ السابق: بيانات التسميع';
      prevBtn.addEventListener('click', () => applyRecitationStep(body, bar, 0));
      panel1.appendChild(prevBtn);

      const rules = readTeacherRules();
      const recHint = rules?.recitation
        ? `الحد المخصص: ${rules.recitation.maxMistakesPerPage} أخطاء / ${rules.recitation.maxPromptsPerPage} تلقينات · نجاح ≥ ${rules.recitation.passMark}%`
        : 'الخطوة 1: بيانات التسميع · الخطوة 2: المصحف / التقييم / الحفظ';
      const bar = document.createElement('div');
      bar.className = 'p2-step-bar';
      bar.innerHTML = `<div class="p2-step-row"><span>خطوات التسميع</span><span data-p2-step-num>1/2</span></div>
        <div class="p2-progress"><i data-p2-step-fill style="transform:scaleX(0.5)"></i></div>
        <div class="p2-step-pills" role="tablist" aria-label="الانتقال بين خطوات التسميع">
          <button type="button" role="tab" id="${tab0Id}" aria-controls="${panel0Id}" aria-selected="true" tabindex="0" class="p2-step-pill is-on" data-p2-step="0">1. بيانات التسميع</button>
          <button type="button" role="tab" id="${tab1Id}" aria-controls="${panel1Id}" aria-selected="false" tabindex="-1" class="p2-step-pill" data-p2-step="1">2. المصحف / التقييم / الحفظ</button>
        </div>
        <small class="p2-note">${h(recHint)}</small>`;

      const tabs = [...bar.querySelectorAll('[role="tab"][data-p2-step]')];
      tabs.forEach((btn) => {
        btn.addEventListener('click', () => applyRecitationStep(body, bar, btn.dataset.p2Step));
        btn.addEventListener('keydown', (e) => {
          const cur = Number(btn.dataset.p2Step);
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            applyRecitationStep(body, bar, Math.min(1, cur + 1), { focusTab: true });
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            applyRecitationStep(body, bar, Math.max(0, cur - 1), { focusTab: true });
          } else if (e.key === 'Home') {
            e.preventDefault();
            applyRecitationStep(body, bar, 0, { focusTab: true });
          } else if (e.key === 'End') {
            e.preventDefault();
            applyRecitationStep(body, bar, 1, { focusTab: true });
          }
        });
      });

      body.prepend(bar);
      const recKey = getActiveRecStateKey();
      const initialStep = recKey && recStepByState.has(recKey) ? recStepByState.get(recKey) : 0;
      applyRecitationStep(body, bar, initialStep);
    });
  }

  function enhanceStudentDetailAndPlans() {
    if (!isStaff()) return;
    // Inject compact 4-button Phase 2 action strip inside student detail panel
    document.querySelectorAll('.ns-dstack').forEach((stack) => {
      if (stack.querySelector('.p2-action-strip')) return;
      const editBtn = stack.querySelector('[onclick*="openStudent("]');
      const m = editBtn ? /openStudent\('([^']+)'\)/.exec(editBtn.getAttribute('onclick') || '') : null;
      if (!m) return;
      const sid = m[1];
      const strip = document.createElement('div');
      strip.className = 'p2-action-strip';
      const actions = [
        ['أجزاء السرد', true, () => openSardJuzApprovals(sid)],
        ['اعتماد الختم', true, () => openKhatmApproval(sid)],
        ['دورة الحياة', false, () => openLifecycleDialog(sid)],
        ['استكمال البيانات', false, () => openQuickCompletion(sid)],
      ];
      actions.forEach(([label, gold, fn]) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = gold ? 'p2-action-btn is-gold' : 'p2-action-btn';
        btn.textContent = label;
        btn.addEventListener('click', fn);
        strip.appendChild(btn);
      });
      const manageCard = editBtn.closest('.nx-card');
      if (manageCard) manageCard.after(strip);
      else stack.appendChild(strip);
    });

    // Inject Quick Presets button on Smart Plans page toolbar
    document.querySelectorAll('.np-toolbar').forEach((tb) => {
      if (tb.dataset.p2PresetReady) return;
      tb.dataset.p2PresetReady = '1';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'p2-action-btn is-gold';
      b.textContent = 'قوالب الخطة السريعة';
      b.onclick = () => openQuickPlanPresets('');
      tb.after(b);
    });
  }

  let obsTimer = 0;
  function scheduleEnhance() {
    if (obsTimer) return;
    obsTimer = requestAnimationFrame(() => {
      obsTimer = 0;
      enhanceMushafDom();
      enhanceRecitationDialog();
      enhanceStudentDetailAndPlans();
    });
  }

  const mo = new MutationObserver(scheduleEnhance);
  if (document.body) mo.observe(document.body, { childList: true, subtree: true });
  else document.addEventListener('DOMContentLoaded', () => mo.observe(document.body, { childList: true, subtree: true }));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && lensEl) {
      e.stopPropagation();
      closeWordLens(true);
    }
  });

  window.HalaqatiP2UI = {
    openSardJuzApprovals,
    sjPick(juz) { if (SJ.selectedJuz !== juz) SJ.note = ''; SJ.selectedJuz = juz; paintSardJuzDlg(); },
    sjNote(v) { SJ.note = v; },
    sjApprove,
    sjRevoke,
    sjSyncNow: () => flushSardOutboxNow({ silent: false }),
    openLifecycleDialog,
    lcPick(status) { LC.status = status; LC.err = ''; if (status !== 'active') LC.resumePlanId = ''; paintLifecycleDlg(); },
    lcResume(planId) { LC.resumePlanId = planId || ''; },
    lcSave,
    openQuickCompletion,
    qcSet(k, v) { QC.draft[k] = v; },
    qcRefresh,
    qcSave,
    openKhatmApproval,
    khSet(k, v) { KH[k] = v; if (k === 'surah') KH.ayah = '1'; if (k === 'defer' || k === 'surah') paintKhatmDlg(); },
    khDay(d) {
      const n = Number(d);
      KH.weekdays = KH.weekdays.includes(n) ? KH.weekdays.filter((x) => x !== n) : [...KH.weekdays, n].sort((a, b) => a - b);
      paintKhatmDlg();
    },
    khSave,
    openQuickPlanPresets,
    pickPreset,
    showWordLens,
    closeWordLens,
    applyLensMark(wid, category) {
      const sel = document.querySelector('.hm-tilawah-category select');
      if (sel && [...sel.options].some((o) => o.value === category)) {
        sel.value = category;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
      const w = wid ? document.querySelector(`.hm-word[data-wid="${CSS.escape ? CSS.escape(wid) : wid}"]`) : null;
      if (w) w.click();
      closeWordLens(false);
    },
  };
})();
