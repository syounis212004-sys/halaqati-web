/* Halaqati Web — Phase 1 runtime UI:
   • Student self-access home screen (StudentHomeScreen parity) + instant ID retry
   • Student / guardian self photo upload (update_student_photo_self + student-photos bucket)
   • Per-teacher isolated grading rules (get_my_grading_rules / save_my_grading_rules)
   • Self-delete account flow (self_delete_account, non-admin only, typed confirmation "حذف")
   Only calls existing verified live Supabase RPCs. */
(function () {
  'use strict';
  if (typeof window.NX === 'undefined' || typeof state === 'undefined') return;

  const NX = window.NX;
  const P1 = window.HalaqatiPhase1;
  if (!P1) return;

  const h = NX.h || ((v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const ic = (name, size) => (typeof NX.icon === 'function' ? NX.icon(name, size) : '');
  const say = (m) => { try { toast(m); } catch (_e) { console.log(m); } };
  const online = () => navigator.onLine && state.networkVerified !== false && !state.offline && typeof db !== 'undefined';
  const role = () => state.profile?.role;
  const uid = () => state.user?.id || state.profile?.id || '';
  const fmtNum = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return '0';
    return new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 1 }).format(n);
  };
  const fmtStat = (v) => {
    if (v == null || v === '') return '—';
    const n = Number(v);
    if (!Number.isFinite(n)) return '—';
    return new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 1 }).format(n);
  };
  const cacheKey = (name) => `halaqati_p1_${uid()}_${name}`;

  const PHRASE_LIST = [
    'خيركم من تعلّم القرآن وعلّمه',
    'القرآن شافع مشفّع لصاحبه يوم القيامة',
    'ثابر على وردك اليومي ولو صفحة واحدة',
    'مع السفرة الكرام البررة لمن أتقن وتعهّد',
  ];

  /* =====================================================================
     1) Student Photo Self-Upload (student + linked guardian)
     ===================================================================== */
  function base64ToUint8(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function saveStudentPhotoSelf(studentId, dataUrlOrEmpty) {
    if (!online()) throw new Error('تعديل صورة الطالب يحتاج اتصالًا بالإنترنت');
    const st = (state.students || []).find((x) => String(x.id) === String(studentId));
    const prevPath = st?.photo_path || (SH.summary && String(SH.summary.studentId) === String(studentId) ? SH.summary.photoPath : '') || '';
    let targetPath = null;
    if (dataUrlOrEmpty) {
      const checked = P1.validateStudentPhotoDataUrl(dataUrlOrEmpty);
      if (!checked.ok) throw new Error(checked.error);
      const path = `${studentId}/avatar_${Date.now()}.${checked.ext}`;
      if (!P1.isValidStudentPhotoStoragePath(studentId, path)) {
        throw new Error('مسار الصورة غير صالح');
      }
      const bytes = base64ToUint8(checked.base64);
      const up = await db.storage.from('student-photos').upload(path, bytes, {
        contentType: checked.mime,
        upsert: true,
      });
      if (up.error) throw up.error;
      targetPath = path;
    }
    const r = await db.rpc('update_student_photo_self', {
      p_student_id: studentId,
      p_photo_path: targetPath,
    });
    if (r.error) throw new Error(P1.friendlyPhase1RpcError(r.error));
    if (r.data === false) throw new Error('تعذر تحديث صورة الطالب');
    if (prevPath && prevPath !== targetPath && !String(prevPath).startsWith('data:') && P1.isValidStudentPhotoStoragePath(studentId, prevPath)) {
      try {
        await db.storage.from('student-photos').remove([prevPath]);
      } catch (_e) {}
    }
    if (st) st.photo_path = targetPath;
    if (!state.photoUrls) state.photoUrls = {};
    if (targetPath && dataUrlOrEmpty) {
      state.photoUrls[studentId] = dataUrlOrEmpty;
    } else {
      delete state.photoUrls[studentId];
    }
    return targetPath;
  }

  const PHOTO = { busy: false };
  async function pickPhoto(studentId, inputEl) {
    const file = inputEl?.files?.[0];
    if (!file || PHOTO.busy) return;
    if (!window.RC86?.photo) return say('أداة ضغط الصور غير متاحة حاليًا');
    PHOTO.busy = true;
    try {
      const dataUrl = await window.RC86.photo(file, { size: 384, square: true, limit: 110000 });
      await saveStudentPhotoSelf(studentId, dataUrl);
      say('تم تحديث صورة الطالب بنجاح');
      if (role() === 'student') await loadStudentHome(true);
      render();
    } catch (e) {
      say(P1.friendlyPhase1RpcError(e));
    } finally {
      PHOTO.busy = false;
      if (inputEl) inputEl.value = '';
    }
  }

  function removePhoto(studentId) {
    if (PHOTO.busy) return;
    NX.confirm('إزالة صورة الطالب', 'هل تريد إزالة صورة الطالب الحالية؟', 'إزالة الصورة', async () => {
      if (PHOTO.busy) return;
      PHOTO.busy = true;
      try {
        await saveStudentPhotoSelf(studentId, null);
        say('تمت إزالة صورة الطالب');
        if (role() === 'student') await loadStudentHome(true);
        render();
      } catch (e) {
        say(P1.friendlyPhase1RpcError(e));
      } finally {
        PHOTO.busy = false;
      }
    }, { danger: true });
  }

  /* =====================================================================
     2) Student Self-Home Screen (role === 'student')
     ===================================================================== */
  let stHomeGen = 0;
  const EXAM_MODE_LABELS = {
    hifz: 'حفظ',
    tajweed: 'تجويد',
    hifz_tajweed: 'حفظ وتجويد',
    sard: 'سرد',
    test: 'اختبار',
  };
  const ERR_TYPE_LABELS = { mistake: 'خطأ', prompt: 'تلقين' };
  const ERR_KIND_LABELS = {
    word: 'كلمة',
    harakah: 'تشكيل / حركة',
    ayah_start: 'رأس آية',
    ayahstart: 'رأس آية',
  };

  const SH = {
    status: 'idle', // idle | loading | loaded | unlinked | error
    error: '',
    overviewError: '',
    rankError: '',
    ownerId: '',
    summary: null,
    mushafErrors: [],
    mushafErrorsStatus: 'idle', // idle | loading | loaded | error
    mushafErrorsError: '',
    exams: [],
    examsStatus: 'idle', // idle | loading | loaded | error
    examsError: '',
    linkBusy: false,
    linkMsg: '',
    linkErr: false,
  };

  function resetStudentHomeState(owner) {
    SH.ownerId = owner;
    SH.summary = readStudentSnapshot();
    SH.status = SH.summary ? 'loaded' : 'idle';
    SH.error = '';
    SH.overviewError = '';
    SH.rankError = '';
    SH.mushafErrors = [];
    SH.mushafErrorsStatus = 'idle';
    SH.mushafErrorsError = '';
    SH.exams = [];
    SH.examsStatus = 'idle';
    SH.examsError = '';
  }

  function surahLabel(surahNo) {
    const n = Number(surahNo);
    if (!Number.isFinite(n) || n < 1 || n > 114) return 'سورة غير محددة';
    const msList = window.HalaqatiMushafState?.SURAHS;
    if (Array.isArray(msList) && msList[n - 1]) {
      const item = msList[n - 1];
      const name = typeof item === 'string' ? item : (item.name || item.name_ar || item.arabicName || '');
      if (name) return `سورة ${name}`;
    }
    const gList = typeof surahs !== 'undefined' && Array.isArray(surahs) ? surahs : (Array.isArray(window.surahs) ? window.surahs : null);
    if (gList && gList[n - 1]) return `سورة ${gList[n - 1]}`;
    return `سورة ${n}`;
  }

  function parseAyahRef(ayahKey, wordId) {
    const raw = String(ayahKey || wordId || '').trim();
    const parts = raw.split(':');
    const surahNo = Number(parts[0]);
    const ayahNo = Number(parts[1]);
    return {
      surah: Number.isFinite(surahNo) && surahNo > 0 ? surahNo : null,
      ayah: Number.isFinite(ayahNo) && ayahNo > 0 ? ayahNo : null,
    };
  }

  function extractMushafErrorRows(entries) {
    const out = [];
    for (const row of Array.isArray(entries) ? entries : []) {
      const sd = row?.selection_data && typeof row.selection_data === 'object' ? row.selection_data : null;
      if (!sd) continue;
      const se = Array.isArray(row.sessions) ? row.sessions[0] : row.sessions;
      const date = String(se?.session_date || row.created_at || '').slice(0, 10);
      const rawMarks = Array.isArray(sd.mushaf_marks?.marks)
        ? sd.mushaf_marks.marks
        : Array.isArray(sd.mushaf_marks_v1?.marks)
          ? sd.mushaf_marks_v1.marks
          : Array.isArray(sd.marks)
            ? sd.marks
            : [];
      for (const mk of rawMarks) {
        if (!mk || typeof mk !== 'object') continue;
        const ref = parseAyahRef(mk.ayah_key, mk.id);
        const typeKey = String(mk.type || 'mistake').toLowerCase();
        const kindKey = String(mk.kind || 'word').toLowerCase();
        out.push({
          surah: ref.surah ?? (Number(row.start_surah) || null),
          ayah: ref.ayah ?? (Number(row.start_ayah) || null),
          page: Number.isFinite(Number(mk.page)) && Number(mk.page) > 0 ? Number(mk.page) : null,
          typeKey,
          typeLabel: ERR_TYPE_LABELS[typeKey] || 'ملاحظة',
          kindLabel: ERR_KIND_LABELS[kindKey] || 'كلمة',
          date,
        });
      }
    }
    return out;
  }

  function isMissingTableError(error) {
    const code = String(error?.code || '').trim();
    const msg = String(error?.message || error || '');
    return code === '42P01' || code === 'PGRST205' || /relation .* does not exist|Could not find the table/i.test(msg);
  }

  async function fetchStudentMushafErrors(sid, owner, gen) {
    SH.mushafErrorsStatus = 'loading';
    SH.mushafErrorsError = '';
    try {
      const res = await db.from('recitation_entries')
        .select('id, activity_type, created_at, mistakes, prompts, start_surah, start_ayah, selection_data, sessions(session_date)')
        .eq('student_id', sid)
        .order('created_at', { ascending: false })
        .limit(60);
      if (owner !== uid() || gen !== stHomeGen) return;
      if (res.error) throw res.error;
      SH.mushafErrors = extractMushafErrorRows(res.data);
      SH.mushafErrorsStatus = 'loaded';
    } catch (e) {
      if (owner !== uid() || gen !== stHomeGen) return;
      SH.mushafErrors = [];
      SH.mushafErrorsStatus = 'error';
      SH.mushafErrorsError = P1.friendlyPhase1RpcError(e) || 'تعذر تحميل فهرس أخطاء المصحف حالياً';
    }
  }

  async function fetchStudentExams(sid, owner, gen) {
    SH.examsStatus = 'loading';
    SH.examsError = '';
    try {
      const res = await db.from('student_exams')
        .select('id, label, mode, exam_date, score, pass_mark, passed, attempt, notes')
        .eq('student_id', sid)
        .order('exam_date', { ascending: false })
        .limit(20);
      if (owner !== uid() || gen !== stHomeGen) return;
      if (res.error) {
        if (!isMissingTableError(res.error)) throw res.error;
        const fallback = await db.from('recitation_entries')
          .select('id, activity_type, pages_count, safety_percentage, evaluation, mistakes, prompts, teacher_note, created_at, sessions(session_date)')
          .eq('student_id', sid)
          .eq('activity_type', 'test')
          .order('created_at', { ascending: false })
          .limit(20);
        if (owner !== uid() || gen !== stHomeGen) return;
        if (fallback.error) throw fallback.error;
        SH.exams = (Array.isArray(fallback.data) ? fallback.data : []).map((r) => {
          const se = Array.isArray(r.sessions) ? r.sessions[0] : r.sessions;
          const sc = r.safety_percentage == null ? null : Number(r.safety_percentage);
          return {
            id: r.id,
            label: 'اختبار تسميع',
            mode: 'test',
            exam_date: String(se?.session_date || r.created_at || '').slice(0, 10),
            score: Number.isFinite(sc) ? sc : null,
            pass_mark: null,
            passed: r.evaluation === 'repeat' ? false : (r.evaluation && r.evaluation !== 'not_rated' ? true : null),
            attempt: null,
            notes: r.teacher_note || '',
          };
        });
        SH.examsStatus = 'loaded';
        return;
      }
      SH.exams = Array.isArray(res.data) ? res.data : [];
      SH.examsStatus = 'loaded';
    } catch (e) {
      if (owner !== uid() || gen !== stHomeGen) return;
      SH.exams = [];
      SH.examsStatus = 'error';
      SH.examsError = P1.friendlyPhase1RpcError(e) || 'تعذر تحميل الاختبارات حالياً';
    }
  }

  function readStudentSnapshot() {
    try {
      const raw = localStorage.getItem(cacheKey('student_home'));
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (_e) {
      return null;
    }
  }

  function writeStudentSnapshot(data) {
    try {
      localStorage.setItem(cacheKey('student_home'), JSON.stringify(data));
    } catch (_e) {}
  }

  async function loadStudentHome(force = false) {
    const owner = uid();
    if (!owner || role() !== 'student') return;
    if (SH.ownerId !== owner) resetStudentHomeState(owner);
    if (!online()) {
      SH.status = SH.summary ? 'loaded' : 'error';
      SH.error = SH.summary ? '' : 'اتصل بالإنترنت لتحميل بياناتك لأول مرة.';
      return;
    }
    if (SH.status === 'loading' && !force) return;
    const gen = ++stHomeGen;
    const isStale = () => owner !== uid() || gen !== stHomeGen;
    SH.status = SH.summary ? 'loaded' : 'loading';
    SH.error = '';
    SH.overviewError = '';
    SH.rankError = '';
    try {
      const chRes = await db.rpc('guardian_children');
      if (isStale()) return;
      if (chRes.error) throw chRes.error;
      const children = Array.isArray(chRes.data) ? chRes.data : [];
      if (!children.length) {
        SH.summary = null;
        SH.status = 'unlinked';
        try { localStorage.removeItem(cacheKey('student_home')); } catch (_e) {}
        return;
      }
      const me = children[0];
      const sid = String(me.student_id || me.id || '');
      const monthStr = new Date().toISOString().slice(0, 7) + '-01';
      const todayStr = new Date().toISOString().slice(0, 10);

      const ovRes = await db.rpc('guardian_child_overview', {
        p_student_id: sid,
        p_today: todayStr,
      });
      if (isStale()) return;

      const ovNorm = ovRes.error ? null : P1.normalizeStudentOverview(ovRes.data);
      if (ovRes.error || !ovNorm) {
        SH.overviewError = ovRes.error
          ? (P1.friendlyPhase1RpcError(ovRes.error) || 'تعذر تحميل الإحصائيات حالياً')
          : 'تعذر تحميل الإحصائيات حالياً';
      }

      const resolvedTrack = String(ovNorm?.trackCode || me.track_code || me.track || 'general_hifz');
      const boardTrack = resolvedTrack === 'tathbit' ? 'tathbit' : 'hifz';
      const boardRes = await db.rpc('guardian_competition_board_range', {
        p_student_id: sid,
        p_track: boardTrack,
        p_scope: 'halaqa',
        p_from: monthStr,
        p_to: todayStr,
      });
      if (isStale()) return;

      let rankNorm = { rank_no: null, rank: null, total_students: null, totalStudents: null, points: null };
      if (boardRes.error) {
        SH.rankError = P1.friendlyPhase1RpcError(boardRes.error) || 'تعذر تحميل الترتيب حالياً';
      } else {
        rankNorm = P1.normalizeStudentRank(boardRes.data, sid);
      }

      let photoUrl = (state.photoUrls && state.photoUrls[sid]) || '';
      const photoPath = me.photo_path || ovNorm?.photoPath || '';
      if (!photoUrl && photoPath) {
        if (String(photoPath).startsWith('data:image/')) {
          photoUrl = photoPath;
        } else {
          try {
            const sg = await db.storage.from('student-photos').createSignedUrl(photoPath, 3600);
            if (isStale()) return;
            if (sg.data?.signedUrl) {
              photoUrl = sg.data.signedUrl;
              if (!state.photoUrls) state.photoUrls = {};
              state.photoUrls[sid] = photoUrl;
            }
          } catch (_e) {
            if (isStale()) return;
          }
        }
      }

      const summary = {
        studentId: sid,
        fullName: ovNorm?.fullName || me.full_name || state.profile?.full_name || 'طالب',
        halaqaName: ovNorm?.halaqaName || me.halaqa_name || '',
        trackCode: resolvedTrack,
        photoPath,
        photoUrl,
        hifzPages: ovNorm ? ovNorm.hifzPages : null,
        reviewPages: ovNorm ? ovNorm.reviewPages : null,
        sardPages: ovNorm ? ovNorm.sardPages : null,
        tathbitPages: ovNorm ? ovNorm.tathbitPages : null,
        presentDays: ovNorm ? ovNorm.presentDays : null,
        absentDays: ovNorm ? ovNorm.absentDays : null,
        points: ovNorm?.points ?? rankNorm.points ?? null,
        rank: rankNorm.rank_no,
        totalStudents: rankNorm.total_students,
        updatedAt: ovNorm?.updated_at || new Date().toISOString(),
      };
      SH.summary = summary;
      SH.status = 'loaded';
      if (ovNorm && !SH.overviewError) writeStudentSnapshot(summary);

      await Promise.all([
        fetchStudentMushafErrors(sid, owner, gen),
        fetchStudentExams(sid, owner, gen),
      ]);
      if (isStale()) return;
    } catch (e) {
      if (isStale()) return;
      SH.error = P1.friendlyPhase1RpcError(e);
      SH.status = SH.summary ? 'loaded' : 'error';
    }
  }

  function paintMushafErrorsDlg() {
    let body = '';
    if (SH.mushafErrorsStatus === 'loading') {
      body = `<div class="p1-stack">${NX.skeleton(2)}</div>`;
    } else if (SH.mushafErrorsStatus === 'error') {
      body = `<div class="p1-stack">
        ${NX.notice(h(SH.mushafErrorsError || 'تعذر تحميل فهرس أخطاء المصحف حالياً'), 'danger')}
        ${NX.btn('إعادة المحاولة', { kind: 'outlined', full: true, cls: 'p1-btn-press', onclick: 'HalaqatiP1UI.reloadMushafErrors()' })}
      </div>`;
    } else if (!SH.mushafErrors.length) {
      body = `<div class="p1-stack">
        <p class="p1-danger-note">لا توجد أخطاء مصحف مسجّلة لك حالياً.</p>
      </div>`;
    } else {
      body = `<div class="p1-glist" role="list" aria-label="فهرس أخطاء المصحف">
        ${SH.mushafErrors.map((err) => {
          const loc = [err.surah ? surahLabel(err.surah) : 'موضع غير محدد', err.ayah ? `الآية ${fmtNum(err.ayah)}` : '', err.page ? `ص ${fmtNum(err.page)}` : ''].filter(Boolean).join(' · ');
          const badgeStyle = err.typeKey === 'mistake' ? 'background:rgba(180,35,24,0.12);color:var(--danger,#b42318)' : '';
          return `<div class="p1-grow" role="listitem">
            <div class="p1-gmeta">
              <b>${h(loc)}</b>
              <small>${h([err.kindLabel, err.date].filter(Boolean).join(' · '))}</small>
            </div>
            <span class="p1-gbadge" style="${badgeStyle}">${h(err.typeLabel)}</span>
          </div>`;
        }).join('')}
      </div>`;
    }
    NX.dialog('p1MushafErrDlg', 'فهرس أخطاء المصحف', body, {
      cls: 'nx-small-dlg',
      footer: `${NX.btn('إغلاق', { kind: 'text', onclick: "NX.closeDialog('p1MushafErrDlg')" })}`,
    });
  }

  async function openMushafErrors() {
    paintMushafErrorsDlg();
    const sid = SH.summary?.studentId;
    if (!sid || !online()) return;
    if (SH.mushafErrorsStatus === 'idle' || SH.mushafErrorsStatus === 'error') {
      const owner = uid();
      const gen = stHomeGen;
      await fetchStudentMushafErrors(sid, owner, gen);
      if (owner === uid() && gen === stHomeGen && document.getElementById('p1MushafErrDlg')) {
        paintMushafErrorsDlg();
      }
    }
  }

  async function reloadMushafErrors() {
    const sid = SH.summary?.studentId;
    if (!sid || !online()) return;
    const owner = uid();
    const gen = stHomeGen;
    SH.mushafErrorsStatus = 'loading';
    paintMushafErrorsDlg();
    await fetchStudentMushafErrors(sid, owner, gen);
    if (owner === uid() && gen === stHomeGen && document.getElementById('p1MushafErrDlg')) {
      paintMushafErrorsDlg();
    }
  }

  function studentExamsSectionHtml() {
    let inner = '';
    if (SH.examsStatus === 'loading' || SH.examsStatus === 'idle') {
      inner = NX.skeleton(1);
    } else if (SH.examsStatus === 'error') {
      inner = `<div class="p1-stack">
        ${NX.notice(h(SH.examsError || 'تعذر تحميل الاختبارات حالياً'), 'danger')}
        ${NX.btn('إعادة المحاولة', { kind: 'outlined', full: true, cls: 'p1-btn-press', onclick: 'HalaqatiP1UI.refreshStudentHome()' })}
      </div>`;
    } else if (!SH.exams.length) {
      inner = `<p class="p1-danger-note">لا توجد اختبارات مسجّلة حالياً.</p>`;
    } else {
      inner = `<div class="p1-glist" role="list" aria-label="نتائج الاختبارات">
        ${SH.exams.map((ex) => {
          const modeLabel = EXAM_MODE_LABELS[ex.mode] || ex.mode || 'اختبار';
          const statusLabel = ex.passed === true ? 'ناجح' : (ex.passed === false ? 'لم يجتز' : 'مسجّل');
          const badgeStyle = ex.passed === false ? 'background:rgba(180,35,24,0.12);color:var(--danger,#b42318)' : '';
          const meta = [modeLabel, ex.exam_date || '', ex.attempt > 1 ? `المحاولة ${fmtNum(ex.attempt)}` : ''].filter(Boolean).join(' · ');
          const scoreTxt = ex.score != null ? `${fmtStat(ex.score)}%` : '—';
          return `<div class="p1-grow" role="listitem">
            <div class="p1-gmeta">
              <b>${h(ex.label || 'اختبار')}</b>
              <small>${h(meta)}</small>
              ${ex.notes ? `<small>${h(ex.notes)}</small>` : ''}
            </div>
            <div class="p1-stack" style="align-items:flex-end;gap:4px;flex-shrink:0">
              <span class="p1-kpi-val" style="font-size:18px">${h(scoreTxt)}</span>
              <span class="p1-gbadge" style="${badgeStyle}">${h(statusLabel)}</span>
            </div>
          </div>`;
        }).join('')}
      </div>`;
    }
    return NX.card(`<div class="p1-stack">
      <h3 style="margin:0">الاختبارات</h3>
      ${inner}
    </div>`);
  }

  async function studentRetryLink() {
    const inp = document.getElementById('p1StudentLinkNid');
    const checked = P1.validateInstantLinkInput({ role: 'student', nationalId: inp?.value || '' });
    if (!checked.ok) {
      SH.linkErr = true;
      SH.linkMsg = checked.error;
      render();
      return;
    }
    if (!online()) {
      SH.linkErr = true;
      SH.linkMsg = 'الربط يحتاج اتصالًا بالإنترنت.';
      render();
      return;
    }
    SH.linkBusy = true;
    SH.linkMsg = '';
    SH.linkErr = false;
    render();
    try {
      const r = await db.rpc('rc_request_student_link', { p_national_id: checked.nationalId });
      if (r.error) throw r.error;
      if (r.data?.ok !== true) {
        SH.linkErr = true;
        SH.linkMsg = r.data?.error || 'تعذر ربط الحساب برقم الهوية';
      } else {
        SH.linkMsg = 'تم ربط حسابك بالطالب بنجاح.';
        await loadStudentHome(true);
      }
    } catch (e) {
      SH.linkErr = true;
      SH.linkMsg = P1.friendlyPhase1RpcError(e);
    } finally {
      SH.linkBusy = false;
      render();
    }
  }

  const CAMERA_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M9 3 7.17 5H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2h-3.17L15 3H9zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/></svg>';

  function studentHomeHtml() {
    if (SH.status === 'idle') {
      loadStudentHome(false).then(() => {
        if (state.page === 'home' && role() === 'student') render();
      });
      return `<div class="p1-student-home">${NX.skeleton(3)}</div>`;
    }
    if (SH.status === 'loading') {
      return `<div class="p1-student-home">${NX.skeleton(3)}</div>`;
    }
    if (SH.status === 'unlinked') {
      return `<div class="p1-student-home p1-enter">
        ${NX.card(`<div class="p1-stack">
          <h2>ربط حساب الطالب</h2>
          <p class="p1-danger-note">حسابك غير مرتبط بملف طالب بعد. أدخل رقم الهوية المسجّل في الحلقة للربط الفوري.</p>
          <div class="p1-field"><label for="p1StudentLinkNid">رقم هوية الطالب</label><input id="p1StudentLinkNid" type="text" inputmode="numeric" placeholder="أدخل رقم الهوية"></div>
          ${SH.linkMsg ? NX.notice(h(SH.linkMsg), SH.linkErr ? 'danger' : 'success') : ''}
          ${NX.btn(SH.linkBusy ? 'جارٍ الربط…' : 'ربط الحساب فورًا', { full: true, disabled: SH.linkBusy, cls: 'p1-btn-press', onclick: 'HalaqatiP1UI.studentRetryLink()' })}
        </div>`)}
      </div>`;
    }
    if (SH.status === 'error' || !SH.summary) {
      return `<div class="p1-student-home p1-enter">
        ${NX.notice(h(SH.error || 'تعذر تحميل الإحصائيات حالياً'), 'danger')}
        ${NX.btn('إعادة المحاولة', { kind: 'outlined', full: true, cls: 'p1-btn-press', onclick: 'HalaqatiP1UI.refreshStudentHome()' })}
      </div>`;
    }
    const s = SH.summary;
    const initial = window.RC86?.initial ? window.RC86.initial(s.fullName) : (String(s.fullName || 'ط').charAt(0) || 'ط');
    const photoSrc = (state.photoUrls && state.photoUrls[s.studentId]) || s.photoUrl || '';
    const safeSrc = typeof safeImgSrc === 'function' ? safeImgSrc(photoSrc) : (String(photoSrc).startsWith('data:image/') || String(photoSrc).startsWith('https://') ? photoSrc : '');
    const trackLabel = s.trackCode === 'tathbit' ? 'مسار التثبيت' : 'مسار الحفظ العام';
    const showTathbit = s.trackCode === 'tathbit' || (s.tathbitPages != null && s.tathbitPages > 0);
    const phrase = PHRASE_LIST[Math.floor(Date.now() / 86400000) % PHRASE_LIST.length];
    const sidEsc = h(s.studentId);
    const errCount = SH.mushafErrorsStatus === 'loaded' && SH.mushafErrors.length ? ` (${fmtNum(SH.mushafErrors.length)})` : '';

    return `<div class="p1-student-home p1-enter">
      ${SH.error ? NX.notice(h(SH.error), 'warning') : ''}
      <section class="p1-student-hero" aria-label="ملخص الطالب">
        <div class="p1-avatar-wrap">
          ${safeSrc ? `<img class="p1-avatar-img" src="${h(safeSrc)}" alt="صورة ${h(s.fullName)}">` : `<span class="p1-avatar-fallback" aria-hidden="true">${h(initial)}</span>`}
          <label class="p1-avatar-btn" title="تغيير الصورة" aria-label="تغيير صورة الطالب">
            ${CAMERA_SVG}
            <input type="file" accept="image/jpeg,image/png,image/webp" hidden onchange="HalaqatiP1UI.pickPhoto('${sidEsc}',this)">
          </label>
        </div>
        <div class="p1-hero-copy">
          <h2>${h(s.fullName)}</h2>
          <div class="p1-hero-meta">${h([trackLabel, s.halaqaName].filter(Boolean).join(' · '))}</div>
          <div class="p1-hero-phrase">${h(phrase)}</div>
        </div>
      </section>

      ${SH.overviewError ? NX.card(`<div class="p1-stack">
        ${NX.notice(h(`تعذر تحميل الإحصائيات حالياً: ${SH.overviewError}`), 'danger')}
        ${NX.btn('إعادة المحاولة', { kind: 'outlined', full: true, cls: 'p1-btn-press', onclick: 'HalaqatiP1UI.refreshStudentHome()' })}
      </div>`) : `<div class="p1-kpi-grid" role="list" aria-label="إحصائيات الشهر">
        ${showTathbit ? `<div class="p1-kpi" role="listitem"><span class="p1-kpi-label">التثبيت (صفحات)</span><span class="p1-kpi-val">${fmtStat(s.tathbitPages)}</span></div>` : ''}
        <div class="p1-kpi" role="listitem"><span class="p1-kpi-label">الحفظ (صفحات)</span><span class="p1-kpi-val">${fmtStat(s.hifzPages)}</span></div>
        <div class="p1-kpi" role="listitem"><span class="p1-kpi-label">المراجعة (صفحات)</span><span class="p1-kpi-val">${fmtStat(s.reviewPages)}</span></div>
        <div class="p1-kpi" role="listitem"><span class="p1-kpi-label">السرد (صفحات)</span><span class="p1-kpi-val">${fmtStat(s.sardPages)}</span></div>
        <div class="p1-kpi" role="listitem"><span class="p1-kpi-label">النقاط والترتيب</span><span class="p1-kpi-val">${fmtStat(s.points)}</span>${s.rank != null ? `<span class="p1-kpi-sub">المركز ${fmtNum(s.rank)}${s.totalStudents != null ? ' من ' + fmtNum(s.totalStudents) : ''}</span>` : (SH.rankError ? `<span class="p1-kpi-sub">الترتيب غير متاح</span>` : '')}</div>
        <div class="p1-kpi" role="listitem"><span class="p1-kpi-label">أيام الحضور</span><span class="p1-kpi-val">${fmtStat(s.presentDays)}</span></div>
        <div class="p1-kpi" role="listitem"><span class="p1-kpi-label">أيام الغياب</span><span class="p1-kpi-val">${fmtStat(s.absentDays)}</span></div>
      </div>`}

      ${studentExamsSectionHtml()}

      ${NX.card(`<div class="p1-photo-actions">
        ${NX.btn(`فهرس أخطاء المصحف${errCount}`, { kind: 'tonal', cls: 'p1-btn-press', onclick: 'HalaqatiP1UI.openMushafErrors()' })}
        ${NX.btn('تحديث البيانات', { kind: 'outlined', icon: 'Refresh', cls: 'p1-btn-press', onclick: 'HalaqatiP1UI.refreshStudentHome()' })}
        ${safeSrc ? NX.btn('إزالة الصورة', { kind: 'text', cls: 'p1-btn-press', onclick: `HalaqatiP1UI.removePhoto('${sidEsc}')` }) : ''}
        ${NX.btn('الإعلانات والمنتدى', { kind: 'tonal', cls: 'p1-btn-press', onclick: "go('community')" })}
        ${NX.btn('الإعدادات', { kind: 'text', cls: 'p1-btn-press', onclick: "go('settings')" })}
      </div>`)}
    </div>`;
  }

  /* =====================================================================
     3) Teacher Grading Rules (Settings card + modal)
     ===================================================================== */
  const GR = { tab: 'recitation', draft: null, saving: false, loaded: false, err: '' };

  function readCachedGradingRules() {
    try {
      const raw = localStorage.getItem(cacheKey('grading_rules'));
      return raw ? P1.teacherGradingRulesFromJson(JSON.parse(raw)) : P1.DEFAULT_TEACHER_GRADING_RULES;
    } catch (_e) {
      return P1.DEFAULT_TEACHER_GRADING_RULES;
    }
  }

  function writeCachedGradingRules(rules) {
    try {
      localStorage.setItem(cacheKey('grading_rules'), JSON.stringify(P1.teacherGradingRulesToJson(rules)));
    } catch (_e) {}
  }

  async function loadTeacherGradingRules() {
    const owner = uid();
    const cached = readCachedGradingRules();
    if (!owner || !online()) return cached;
    try {
      const r = await db.rpc('get_my_grading_rules');
      if (owner !== uid()) return null;
      if (!r.error && r.data && typeof r.data === 'object') {
        const parsed = P1.teacherGradingRulesFromJson(r.data);
        writeCachedGradingRules(parsed);
        GR.loaded = true;
        return parsed;
      }
    } catch (_e) {}
    return cached;
  }

  async function openGradingRules() {
    const owner = uid();
    GR.err = '';
    GR.tab = 'recitation';
    GR.draft = JSON.parse(JSON.stringify(readCachedGradingRules()));
    paintGradingDlg();
    if (online()) {
      const loaded = await loadTeacherGradingRules();
      if (owner !== uid() || !loaded) return;
      GR.draft = JSON.parse(JSON.stringify(loaded));
      if (document.getElementById('p1GradingDlg')) paintGradingDlg();
    }
  }

  function grInput(section, key, label, value, step = '1', min = '0', max = '100') {
    const id = `p1gr_${section}_${key}`;
    return `<div class="p1-field">
      <label for="${id}">${h(label)}</label>
      <input id="${id}" type="number" step="${step}" min="${min}" max="${max}" value="${h(value)}"
        oninput="HalaqatiP1UI.grField('${section}','${key}',this.value)">
    </div>`;
  }

  function paintGradingDlg() {
    const d = P1.normalizeTeacherGradingRules(GR.draft || P1.DEFAULT_TEACHER_GRADING_RULES);
    const tabs = [
      ['recitation', 'التسميع والحفظ'],
      ['exams', 'الاختبارات'],
      ['tilawah', 'التلاوة والتجويد'],
    ];
    let fields = '';
    let preview = '';
    if (GR.tab === 'recitation') {
      const r = d.recitation;
      fields = `<div class="p1-rules-grid">
        ${grInput('recitation', 'maxMistakesPerPage', 'أقصى أخطاء للصفحة', r.maxMistakesPerPage, '1', '0', '15')}
        ${grInput('recitation', 'maxPromptsPerPage', 'أقصى تلقينات للصفحة', r.maxPromptsPerPage, '1', '0', '30')}
        ${grInput('recitation', 'mistakePenalty', 'خصم الخطأ (%)', r.mistakePenalty, '0.5', '0', '100')}
        ${grInput('recitation', 'promptPenalty', 'خصم التلقين (%)', r.promptPenalty, '0.5', '0', '100')}
        ${grInput('recitation', 'passMark', 'حد النجاح / جيد (%)', r.passMark, '1', '0', '100')}
        ${grInput('recitation', 'veryGoodMark', 'حد جيد جدًا (%)', r.veryGoodMark, '1', '0', '100')}
        ${grInput('recitation', 'excellentMark', 'حد ممتاز (%)', r.excellentMark, '1', '0', '100')}
      </div>`;
      preview = `<div class="p1-tier-preview" aria-label="معاينة حدود التقدير">
        <div class="p1-tier-item"><b>ممتاز</b><small>≥ ${r.excellentMark}%</small></div>
        <div class="p1-tier-item"><b>جيد جدًا</b><small>${r.veryGoodMark}% – ${Math.max(r.veryGoodMark, r.excellentMark - 1)}%</small></div>
        <div class="p1-tier-item"><b>جيد</b><small>${r.passMark}% – ${Math.max(r.passMark, r.veryGoodMark - 1)}%</small></div>
        <div class="p1-tier-item"><b>إعادة</b><small>&lt; ${r.passMark}%</small></div>
      </div>`;
    } else if (GR.tab === 'exams') {
      const e = d.exams;
      fields = `<div class="p1-rules-grid">
        ${grInput('exams', 'passMark', 'حد النجاح (%)', e.passMark, '1', '0', '100')}
        ${grInput('exams', 'goodMark', 'حد جيد (%)', e.goodMark, '1', '0', '100')}
        ${grInput('exams', 'veryGoodMark', 'حد جيد جدًا (%)', e.veryGoodMark, '1', '0', '100')}
        ${grInput('exams', 'excellentMark', 'حد ممتاز (%)', e.excellentMark, '1', '0', '100')}
        ${grInput('exams', 'mistakeWeight', 'وزن الخطأ', e.mistakeWeight, '0.5', '0', '50')}
        ${grInput('exams', 'hesitationWeight', 'وزن التردد', e.hesitationWeight, '0.5', '0', '50')}
        ${grInput('exams', 'promptWeight', 'وزن التلقين', e.promptWeight, '0.5', '0', '50')}
      </div>`;
    } else {
      const t = d.tilawah;
      fields = `<div class="p1-rules-grid">
        ${grInput('tilawah', 'jaliPenalty', 'خصم اللحن الجلي', t.jaliPenalty, '0.5', '0', '50')}
        ${grInput('tilawah', 'khafiPenalty', 'خصم اللحن الخفي', t.khafiPenalty, '0.5', '0', '50')}
        ${grInput('tilawah', 'ghunnaMaddPenalty', 'خصم الغنة والمد', t.ghunnaMaddPenalty, '0.5', '0', '50')}
        ${grInput('tilawah', 'passMark', 'حد النجاح (%)', t.passMark, '1', '0', '100')}
      </div>`;
    }

    const body = `<div class="p1-stack">
      <p class="p1-danger-note">تُحفظ هذه المعايير لحسابك فقط وتُزامَن عبر Supabase لتبقى معك على كل أجهزتك.</p>
      <div class="p1-rules-tabs" role="tablist">
        ${tabs.map(([id, label]) => `<button type="button" role="tab" class="p1-rules-tab" aria-selected="${GR.tab === id}" onclick="HalaqatiP1UI.grTab('${id}')">${label}</button>`).join('')}
      </div>
      ${fields}
      ${preview}
      ${GR.err ? NX.notice(h(GR.err), 'danger') : ''}
    </div>`;

    NX.dialog('p1GradingDlg', 'معايير التقييم الخاصة بي', body, {
      cls: 'ngm-dlg',
      footer: `${NX.btn('إعادة الافتراضي', { kind: 'text', disabled: GR.saving, onclick: 'HalaqatiP1UI.grReset()' })}
        ${NX.btn('إلغاء', { kind: 'text', disabled: GR.saving, onclick: "NX.closeDialog('p1GradingDlg')" })}
        ${NX.btn(GR.saving ? 'جارٍ الحفظ…' : 'حفظ المعايير', { disabled: GR.saving, cls: 'p1-btn-press', onclick: 'HalaqatiP1UI.grSave()' })}`,
    });
  }

  async function saveGradingRules() {
    if (GR.saving) return;
    if (!online()) {
      GR.err = 'حفظ معايير التقييم يحتاج اتصالًا بالإنترنت للمزامنة مع حسابك.';
      paintGradingDlg();
      return;
    }
    GR.saving = true;
    GR.err = '';
    paintGradingDlg();
    try {
      const clean = P1.normalizeTeacherGradingRules(GR.draft);
      const wire = P1.teacherGradingRulesToJson(clean);
      const r = await db.rpc('save_my_grading_rules', { p_settings: wire });
      if (r.error) throw r.error;
      const saved = r.data && typeof r.data === 'object' ? P1.teacherGradingRulesFromJson(r.data) : clean;
      writeCachedGradingRules(saved);
      NX.closeDialog('p1GradingDlg');
      say('تم حفظ معايير التقييم الخاصة بك');
    } catch (e) {
      GR.err = P1.friendlyPhase1RpcError(e);
    } finally {
      GR.saving = false;
      if (document.getElementById('p1GradingDlg')) paintGradingDlg();
    }
  }

  /* =====================================================================
     4) Self-Delete Account (non-admin only, explicit typed "حذف")
     ===================================================================== */
  const SD = { typed: '', busy: false, err: '' };
  function openSelfDelete() {
    if (role() === 'admin') {
      return say('لا يمكن لمسؤول النظام حذف حسابه من داخل التطبيق.');
    }
    SD.typed = '';
    SD.busy = false;
    SD.err = '';
    NX.dialog(
      'p1SelfDelDlg',
      'حذف حسابي نهائيًا',
      `<div class="p1-stack">
        <p class="p1-danger-note">سيتم حذف حساب الدخول الخاص بك نهائيًا وفصله عن أي طلاب مرتبطين به. تبقى السجلات التعليمية التاريخية محفوظة. لا يمكن التراجع عن هذا الإجراء.</p>
        <div class="p1-field">
          <label for="p1SelfDelInput">اكتب «حذف» للتأكيد</label>
          <input id="p1SelfDelInput" type="text" autocomplete="off" oninput="HalaqatiP1UI.sdTyped(this.value)">
        </div>
        ${SD.err ? NX.notice(h(SD.err), 'danger') : ''}
      </div>`,
      {
        cls: 'nx-small-dlg',
        footer: `${NX.btn('إلغاء', { kind: 'text', onclick: "NX.closeDialog('p1SelfDelDlg')" })}
          ${NX.btn('حذف حسابي نهائيًا', { id: 'p1SelfDelGo', kind: 'danger', disabled: true, onclick: 'HalaqatiP1UI.sdConfirm()' })}`,
      }
    );
  }

  async function confirmSelfDelete() {
    if (SD.busy || !P1.canConfirmAccountDelete(SD.typed, role())) return;
    if (!online()) {
      say('حذف الحساب يحتاج اتصالًا مباشرًا بالإنترنت.');
      return;
    }
    SD.busy = true;
    const btn = document.getElementById('p1SelfDelGo');
    if (btn) btn.disabled = true;
    try {
      const r = await db.rpc('self_delete_account');
      if (r.error) throw r.error;
      if (r.data === false) throw new Error('تعذر حذف الحساب حاليًا. حاول لاحقًا.');
      NX.closeDialog('p1SelfDelDlg');
      say('تم حذف الحساب نهائيًا');
      if (typeof logout === 'function') await logout();
      else location.reload();
    } catch (e) {
      SD.busy = false;
      if (btn) btn.disabled = false;
      say(P1.friendlyPhase1RpcError(e));
    }
  }

  /* =====================================================================
     5) Wire Settings cards, Student nav/render, and Guardian photo control
     ===================================================================== */
  const STUDENT_BLOCKED_PAGES = new Set([
    'students', 'plans', 'sessions', 'reports', 'users', 'org',
    'approvals', 'management', 'staff', 'donor', 'observer',
  ]);
  if (typeof window.go === 'function' && !window.go.__p1StudentGuard) {
    const prevGo = window.go;
    const guardedGo = function (page) {
      if (role() === 'student' && STUDENT_BLOCKED_PAGES.has(String(page || ''))) {
        say('هذه الصفحة مخصصة لطاقم الحلقة فقط');
        return prevGo.call(this, 'home');
      }
      return prevGo.apply(this, arguments);
    };
    guardedGo.__p1StudentGuard = true;
    window.go = guardedGo;
  }

  if (typeof window.navItems === 'function') {
    const prevNavItems = window.navItems;
    window.navItems = function () {
      if (role() === 'student') return P1.studentNavItems(state.notificationUnread || 0);
      return prevNavItems.apply(this, arguments);
    };
  }

  if (typeof window.mobileNavItems === 'function') {
    const prevMobileNavItems = window.mobileNavItems;
    window.mobileNavItems = function () {
      if (role() === 'student') return P1.studentMobileNavItems();
      return prevMobileNavItems.apply(this, arguments);
    };
  }

  if (typeof window.settingsPage === 'function') {
    const prevSettings = window.settingsPage;
    window.settingsPage = function () {
      const base = prevSettings.apply(this, arguments);
      const r = role();
      const extra = [];
      if (r === 'teacher' || r === 'supervisor' || r === 'admin') {
        extra.push(NX.card(
          `<div class="p1-stack">
            <h3 style="margin:0">معايير التقييم الخاصة بي</h3>
            <p class="p1-danger-note">خصّص خصومات الأخطاء والتلقين وحدود التقدير للتسميع والاختبارات والتلاوة لحسابك.</p>
            ${NX.btn('إدارة معايير التقييم', { kind: 'tonal', icon: 'Tune', full: true, cls: 'p1-btn-press', onclick: 'HalaqatiP1UI.openGradingRules()' })}
          </div>`,
          { cls: 'nt-outline' }
        ));
      }
      if (r && r !== 'admin') {
        extra.push(NX.card(
          `<div class="p1-stack">
            <h3 style="margin:0;color:var(--danger,#b42318)">حذف الحساب</h3>
            <p class="p1-danger-note">يحذف حساب الدخول نهائيًا مع الإبقاء على السجلات التعليمية التاريخية.</p>
            ${NX.btn('حذف حسابي نهائيًا', { kind: 'danger', full: true, cls: 'p1-btn-press', onclick: 'HalaqatiP1UI.openSelfDelete()' })}
          </div>`,
          { cls: 'nt-outline p1-danger-card' }
        ));
      }
      if (!extra.length) return base;
      return `${base}<section class="p1-section" style="margin-block-start:16px">${extra.join('')}</section>`;
    };
  }

  if (typeof window.render === 'function') {
    const prevRender = window.render;
    window.render = async function () {
      if (role() === 'student' && state.page === 'home') {
        buildNav();
        if (typeof setFab === 'function') setFab();
        const t = document.getElementById('pageTitle');
        if (t) t.textContent = 'الرئيسية';
        const c = document.getElementById('content');
        if (c) c.innerHTML = studentHomeHtml();
        return;
      }
      const res = await prevRender.apply(this, arguments);
      // Add self-photo button on guardian profile view
      if (role() === 'guardian' && state.page === 'profile') {
        const sid = state.selectedStudentId || (typeof activeStudents === 'function' ? activeStudents()[0]?.id : null);
        const content = document.getElementById('content');
        if (sid && content && !document.getElementById('p1GuardianPhotoBox')) {
          const box = document.createElement('div');
          box.id = 'p1GuardianPhotoBox';
          box.style.marginBlockStart = '12px';
          const hasPhoto = Boolean(state.photoUrls && state.photoUrls[sid]);
          box.innerHTML = NX.card(`<div class="p1-photo-actions">
            <label class="nx-btn nx-btn-outlined p1-btn-press" style="cursor:pointer;display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border-radius:999px">
              ${CAMERA_SVG}<span>تغيير صورة الطالب</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" hidden onchange="HalaqatiP1UI.pickPhoto('${h(sid)}',this)">
            </label>
            ${hasPhoto ? NX.btn('إزالة الصورة', { kind: 'text', cls: 'p1-btn-press', onclick: `HalaqatiP1UI.removePhoto('${h(sid)}')` }) : ''}
          </div>`);
          content.prepend(box);
        }
      }
      return res;
    };
  }

  window.HalaqatiP1UI = {
    loadStudentHome,
    refreshStudentHome: async () => { await loadStudentHome(true); render(); },
    openMushafErrors,
    reloadMushafErrors,
    studentRetryLink,
    pickPhoto,
    removePhoto,
    loadTeacherGradingRules,
    openGradingRules,
    grTab(tab) { GR.tab = tab; paintGradingDlg(); },
    grField(section, key, val) {
      if (!GR.draft) GR.draft = JSON.parse(JSON.stringify(P1.DEFAULT_TEACHER_GRADING_RULES));
      GR.draft = {
        ...GR.draft,
        [section]: { ...GR.draft[section], [key]: val },
      };
      if (section === 'recitation') {
        const d = P1.normalizeTeacherGradingRules(GR.draft).recitation;
        const pv = document.querySelector('#p1GradingDlg .p1-tier-preview');
        if (pv) {
          pv.innerHTML = `<div class="p1-tier-item"><b>ممتاز</b><small>≥ ${d.excellentMark}%</small></div>
            <div class="p1-tier-item"><b>جيد جدًا</b><small>${d.veryGoodMark}% – ${Math.max(d.veryGoodMark, d.excellentMark - 1)}%</small></div>
            <div class="p1-tier-item"><b>جيد</b><small>${d.passMark}% – ${Math.max(d.passMark, d.veryGoodMark - 1)}%</small></div>
            <div class="p1-tier-item"><b>إعادة</b><small>&lt; ${d.passMark}%</small></div>`;
        }
      }
    },
    grReset() { GR.draft = JSON.parse(JSON.stringify(P1.DEFAULT_TEACHER_GRADING_RULES)); GR.err = ''; paintGradingDlg(); },
    grSave: saveGradingRules,
    openSelfDelete,
    sdTyped(v) {
      SD.typed = v;
      const b = document.getElementById('p1SelfDelGo');
      if (b) b.disabled = !P1.canConfirmAccountDelete(v, role());
    },
    sdConfirm: confirmSelfDelete,
  };
})();
