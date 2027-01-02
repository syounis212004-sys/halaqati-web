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
  const friendlyErr = (e) => (P3?.friendlySubV2Error ? P3.friendlySubV2Error(e) : (P1?.friendlyPhase1RpcError ? P1.friendlyPhase1RpcError(e) : String(e?.message || e || 'تعذر تنفيذ العملية')));
  const makeUuid = () => (crypto?.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16); }));
  const fmtDate = (iso) => (iso ? String(iso).slice(0, 10) : '—');
  const fmtKb = (bytes) => {
    const b = Number(bytes) || 0;
    if (b <= 0) return '0 ك.ب';
    return `${Math.max(1, Math.ceil(b / 1024))} ك.ب`;
  };
  const copyText = async (txt, okMsg = 'تم النسخ') => {
    const value = String(txt ?? '');
    if (!value) return false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(value);
        say(okMsg);
        return true;
      }
    } catch (_e) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      ta.style.pointerEvents = 'none';
      document.body.appendChild(ta);
      ta.select();
      const copied = typeof document.execCommand === 'function' && document.execCommand('copy');
      ta.remove();
      if (copied) {
        say(okMsg);
        return true;
      }
    } catch (_e) {}
    say(`تعذر النسخ التلقائي — القيمة: ${value}`);
    return false;
  };

  /* -------------------------------------------------------------------
     1) Exact Android-Parity Word Lens (MushafWordLens.kt + TilawahWordEditor)
     ------------------------------------------------------------------- */
  let lensDlg = null;
  let lensTrigger = null;
  let lensState = null;
  let lensLoadSeq = 0;

  function closeWordLens(restoreFocus = false) {
    lensLoadSeq++;
    if (lensDlg) {
      try { if (lensDlg.open) lensDlg.close(); } catch (_e) {}
      lensDlg.remove();
      lensDlg = null;
    }
    if (restoreFocus && lensTrigger && lensTrigger.isConnected) {
      try { lensTrigger.focus(); } catch (_e) {}
    }
    lensTrigger = null;
    lensState = null;
  }

  function lensInkColor(S) {
    if (S.ctx.tilawahMode) return '#0f4f43';
    return S.ctx.markType === 'prompt' ? '#2563eb' : S.ctx.markType === 'mistake' ? '#b91c1c' : '#0f4f43';
  }

  function lensGlyphCount(S) {
    return S.dkInk && Array.isArray(S.dkInk.parts) && S.dkInk.parts.length ? S.dkInk.parts.length : S.glyphs.length;
  }

  function ensureLensDialog() {
    if (!lensDlg) {
      lensDlg = document.createElement('dialog');
      lensDlg.className = 'p3-lens-dlg';
      lensDlg.setAttribute('aria-label', 'تكبير الكلمة');
      lensDlg.addEventListener('click', (e) => { if (e.target === lensDlg) closeWordLens(true); });
      lensDlg.addEventListener('cancel', (e) => { e.preventDefault(); closeWordLens(true); });
      document.body.appendChild(lensDlg);
    }
    return lensDlg;
  }

  /** Renders DigitalKhatt vector outlines onto a Canvas 2D matching Android MushafWordLens.kt (fit centered, highlight box, solid/dashed underline, persistent tap & drag hit test). */
  function mountDkCanvas(cv, S, onSelect) {
    const dk = S.dkInk;
    if (!cv || !dk || !dk.parts || !dk.parts.length) return null;
    const isPrompt = !S.ctx.tilawahMode && S.ctx.markType === 'prompt';
    const inkColor = lensInkColor(S);
    const neutralInk = document.body.classList.contains('dark') ? '#eaf3f0' : '#18362e';
    const pad = 10;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const cssW = Math.max(200, Math.floor(cv.clientWidth || cv.parentElement?.clientWidth || 320));
    const cssH = Math.max(88, Math.floor(cv.clientHeight || 116));
    cv.width = Math.round(cssW * dpr);
    cv.height = Math.round(cssH * dpr);

    // Transform each command list into normalized page-space (translate x,yo; scale line.xscale,-1) and compute union bounds
    const transformed = [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const part of dk.parts) {
      const sx = part.scale || 1;
      const cmds = [];
      for (const c of part.cmds) {
        if (c[0] === 'M') {
          const x = (c[1] + part.x) * sx, y = -(c[2] + part.yo);
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
          cmds.push(['M', x, y]);
        } else if (c[0] === 'C') {
          const pts = [
            (c[1] + part.x) * sx, -(c[2] + part.yo),
            (c[3] + part.x) * sx, -(c[4] + part.yo),
            (c[5] + part.x) * sx, -(c[6] + part.yo),
          ];
          for (let i = 0; i < 6; i += 2) {
            if (pts[i] < minX) minX = pts[i]; if (pts[i] > maxX) maxX = pts[i];
            if (pts[i + 1] < minY) minY = pts[i + 1]; if (pts[i + 1] > maxY) maxY = pts[i + 1];
          }
          cmds.push(['C', ...pts]);
        } else {
          cmds.push(['Z']);
        }
      }
      transformed.push({ cp: part.cp, cmds });
    }
    const bw = Math.max(1, maxX - minX), bh = Math.max(1, maxY - minY);
    const scale = Math.min((cssW - pad * 2) / bw, (cssH - pad * 2) / bh);
    const offX = (cssW - bw * scale) / 2 - minX * scale;
    const offY = (cssH - bh * scale) / 2 - minY * scale;

    const boxes = [];
    const paths = transformed.map((t) => {
      const p2 = new Path2D();
      let l = Infinity, r = -Infinity, tp = Infinity, b = -Infinity;
      for (const c of t.cmds) {
        if (c[0] === 'M') {
          const x = c[1] * scale + offX, y = c[2] * scale + offY;
          p2.moveTo(x, y);
          if (x < l) l = x; if (x > r) r = x; if (y < tp) tp = y; if (y > b) b = y;
        } else if (c[0] === 'C') {
          const x1 = c[1] * scale + offX, y1 = c[2] * scale + offY;
          const x2 = c[3] * scale + offX, y2 = c[4] * scale + offY;
          const x = c[5] * scale + offX, y = c[6] * scale + offY;
          p2.bezierCurveTo(x1, y1, x2, y2, x, y);
          if (x < l) l = x; if (x > r) r = x; if (y < tp) tp = y; if (y > b) b = y;
          if (x1 < l) l = x1; if (x1 > r) r = x1; if (y1 < tp) tp = y1; if (y1 > b) b = y1;
          if (x2 < l) l = x2; if (x2 > r) r = x2; if (y2 < tp) tp = y2; if (y2 > b) b = y2;
        } else {
          p2.closePath();
        }
      }
      boxes.push({ left: l, right: r, top: tp, bottom: b });
      return { p2, box: { left: l, right: r, top: tp, bottom: b }, cp: t.cp };
    });

    const c = cv.getContext('2d');
    if (!c) return null;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const redraw = (selIdx) => {
      c.clearRect(0, 0, cssW, cssH);
      paths.forEach((it, i) => {
        if (i === selIdx) {
          c.save();
          c.fillStyle = inkColor;
          c.globalAlpha = 0.14;
          const b = it.box, pd = 3;
          c.beginPath();
          if (c.roundRect) c.roundRect(b.left - pd, b.top - pd, b.right - b.left + pd * 2, b.bottom - b.top + pd * 2, 5);
          else c.rect(b.left - pd, b.top - pd, b.right - b.left + pd * 2, b.bottom - b.top + pd * 2);
          c.fill();
          c.restore();
        }
        c.fillStyle = i === selIdx ? inkColor : neutralInk;
        c.fill(it.p2);
        if (i === selIdx) {
          c.save();
          c.strokeStyle = inkColor;
          c.lineWidth = 2.2;
          if (isPrompt) c.setLineDash([5, 3]);
          c.beginPath();
          c.moveTo(it.box.left, it.box.bottom + 3);
          c.lineTo(it.box.right, it.box.bottom + 3);
          c.stroke();
          c.restore();
        }
      });
    };
    redraw(S.selected);

    if (!onSelect) return redraw;
    const hitAt = (e) => {
      const rect = cv.getBoundingClientRect();
      return P3.resolveWordInkHit({ x: e.clientX - rect.left, y: e.clientY - rect.top }, boxes);
    };
    let dragging = false;
    let activePointerId = null;
    const endDrag = () => { dragging = false; activePointerId = null; };
    cv.addEventListener('pointerdown', (e) => {
      if (e.button && e.button !== 0) return;
      dragging = true;
      activePointerId = e.pointerId;
      try { cv.setPointerCapture(e.pointerId); } catch (_e) {}
      const hit = hitAt(e);
      if (hit >= 0) {
        const next = hit === S.selected ? -1 : hit;
        if (navigator.vibrate) try { navigator.vibrate(6); } catch (_e) {}
        onSelect(next, next >= 0 ? dk.parts[next]?.cp : null, redraw);
      }
    });
    cv.addEventListener('pointermove', (e) => {
      if (!dragging || (activePointerId != null && e.pointerId !== activePointerId)) return;
      const hit = hitAt(e);
      if (hit >= 0 && hit !== S.selected) {
        if (navigator.vibrate) try { navigator.vibrate(6); } catch (_e) {}
        onSelect(hit, dk.parts[hit]?.cp, redraw);
      }
    });
    cv.addEventListener('pointerup', endDrag);
    cv.addEventListener('pointercancel', endDrag);
    cv.addEventListener('lostpointercapture', endDrag);
    return redraw;
  }

  function renderTilawahEditor(S) {
    const ctx = S.ctx;
    const dlg = ensureLensDialog();
    const pill = P3.formatLensHeaderPill(ctx.id);
    const marks = typeof ctx.getExistingMarks === 'function' ? ctx.getExistingMarks() : (Array.isArray(ctx.existingMarks) ? ctx.existingMarks : []);
    const cats = [
      { key: 'word', label: 'كلمة', cls: 'is-tw-word' },
      { key: 'letter', label: 'حرف', cls: 'is-tw-letter' },
      { key: 'harakah', label: 'حركة', cls: 'is-tw-harakah' },
    ];
    const hasDk = Boolean(S.dkInk && S.dkInk.parts && S.dkInk.parts.length);
    const total = lensGlyphCount(S);
    const inkColor = lensInkColor(S);
    const glyphCpAt = (idx) => {
      if (idx < 0 || idx >= total) return null;
      return hasDk ? S.dkInk.parts[idx]?.cp : S.glyphs[idx]?.codePoint;
    };
    const activeCp = glyphCpAt(S.selected);
    const activeFocusLabel = S.selected >= 0 && activeCp != null
      ? (P3.formatTilawahGlyphFocusLabel ? P3.formatTilawahGlyphFocusLabel(S.selected, activeCp) : '')
      : '';
    const suggestedCat = S.selected >= 0 && activeCp != null
      ? (P3.suggestWordMarkKind(activeCp) === 'harakah' ? 'harakah' : 'letter')
      : null;

    const wordBox = hasDk
      ? `<canvas class="p3-lens-dk-cv is-compact" style="cursor:pointer" aria-label="معاينة الكلمة المكبّرة — اضغط لتحديد موضع الحرف أو الحركة"></canvas>`
      : S.resolvedWord
        ? `<div class="p3-lens-word-hero is-compact" lang="ar">${h(S.resolvedWord)}</div>`
        : '';

    const html = `<div class="p3-lens-card p3-lens-tw" dir="rtl">
      <div class="p3-lens-head">
        <h3>تحديد موضع الخطأ</h3>
        ${pill ? `<span class="p3-lens-pill">${h(pill)}</span>` : ''}
        <button type="button" class="p3-lens-x" data-cancel="1" aria-label="إغلاق">×</button>
      </div>
      <div class="p3-lens-body">
        ${wordBox ? `<div class="p3-lens-stage is-compact">${wordBox}${activeFocusLabel ? `<span class="p3-lens-active-chip" data-tw-focus-chip="1" style="--p3-ink:${inkColor}">${h(activeFocusLabel)}</span>` : `<span class="p3-lens-active-chip" data-tw-focus-chip="1" style="--p3-ink:${inkColor}" hidden></span>`}</div>` : ''}
        ${total > 0 ? `<div class="p3-lens-nav">
          <button type="button" data-tw-nav="-1">الرمز السابق</button>
          <span class="p3-lens-counter" data-tw-counter="1">${P3.formatGlyphCounter(S.selected, total)}</span>
          <button type="button" data-tw-nav="1">الرمز التالي</button>
        </div>` : ''}
        <p class="p3-lens-hint">${activeFocusLabel ? `الموضع المحدد: ${h(activeFocusLabel)} — اختر نوع العلامة لتسجيله.` : 'اضغط على حرف أو حركة لتحديد الموضع، أو سجّل خطأ إضافيًا هنا إذا تكرر أثناء القراءة.'}</p>
        <div class="p3-tw-add-row">
          ${cats.map((c) => `<button type="button" class="p3-tw-add-btn ${c.cls}" data-tw-add="${c.key}" aria-pressed="${suggestedCat === c.key}">+ ${c.label}</button>`).join('')}
        </div>
        <button type="button" class="p3-tw-details-toggle" data-tw-details="1">${S.twDetails ? 'إخفاء التفاصيل' : 'إضافة تصنيف أو ملاحظة'}</button>
        ${S.twDetails ? `<div class="p3-tw-details">
          <div class="p3-field"><label for="p3TwSub">التصنيف الفرعي</label><input id="p3TwSub" type="text" maxlength="80" value="${h(S.twSubtype)}"></div>
          <div class="p3-field"><label for="p3TwNote">ملاحظة</label><input id="p3TwNote" type="text" maxlength="500" value="${h(S.note)}"></div>
        </div>` : ''}
        ${marks.length ? `<div class="p3-tw-marks">
          <b>العلامات المسجلة</b>
          ${marks.map((m) => {
            const catLbl = (ctx.categories && ctx.categories[m.category]) || m.category;
            const occ = Number(m.occurrences) || 1;
            const isCorr = m.correction_state === 'corrected';
            return `<div class="p3-tw-mark-item">
              <div class="p3-tw-mark-meta"><span>${h(catLbl)} × ${P3.toArabicDigits(occ)} · ${isCorr ? 'صُحح' : 'مفتوح'}</span>${m.subtype ? `<small>${h(m.subtype)}</small>` : ''}</div>
              <div class="p3-tw-mark-actions">
                <button type="button" data-tw-correct="${h(m.mark_id)}">${isCorr ? 'إعادة فتح' : 'تم التصحيح'}</button>
                <button type="button" class="is-danger" data-tw-remove="${h(m.mark_id)}">حذف</button>
                ${occ > 1 ? `<button type="button" data-tw-occ-id="${h(m.mark_id)}" data-tw-occ-val="${occ - 1}">إنقاص تكرار</button><button type="button" data-tw-occ-id="${h(m.mark_id)}" data-tw-occ-val="1">اعتماد خطأ واحد</button>` : ''}
              </div>
            </div>`;
          }).join('')}
        </div>` : ''}
      </div>
      <div class="p3-lens-foot p3-tw-foot">
        <button type="button" class="p3-lens-cancel" data-cancel="1">تم</button>
      </div>
    </div>`;

    dlg.innerHTML = html;
    if (!dlg.open && typeof dlg.showModal === 'function') dlg.showModal();

    let dkRedraw = null;
    const syncTwSelectionUi = () => {
      const cp = glyphCpAt(S.selected);
      const lbl = S.selected >= 0 && cp != null && P3.formatTilawahGlyphFocusLabel
        ? P3.formatTilawahGlyphFocusLabel(S.selected, cp)
        : '';
      const sug = S.selected >= 0 && cp != null
        ? (P3.suggestWordMarkKind(cp) === 'harakah' ? 'harakah' : 'letter')
        : null;
      const counterEl = dlg.querySelector('[data-tw-counter]');
      if (counterEl) counterEl.textContent = P3.formatGlyphCounter(S.selected, total);
      const chipEl = dlg.querySelector('[data-tw-focus-chip]');
      if (chipEl) {
        chipEl.textContent = lbl;
        chipEl.hidden = !lbl;
      }
      const hintEl = dlg.querySelector('.p3-lens-hint');
      if (hintEl) {
        hintEl.textContent = lbl
          ? `الموضع المحدد: ${lbl} — اختر نوع العلامة لتسجيله.`
          : 'اضغط على حرف أو حركة لتحديد الموضع، أو سجّل خطأ إضافيًا هنا إذا تكرر أثناء القراءة.';
      }
      dlg.querySelectorAll('[data-tw-add]').forEach((btn) => {
        btn.setAttribute('aria-pressed', String(sug === btn.dataset.twAdd));
      });
      if (typeof dkRedraw === 'function') dkRedraw(S.selected);
    };

    const applyTwGlyphSelect = (idx, cp, redraw) => {
      if (typeof redraw === 'function') dkRedraw = redraw;
      S.selected = idx;
      if (idx >= 0 && cp != null) {
        S.kind = P3.suggestWordMarkKind(cp);
        S.focus = { index: idx, cp };
      } else {
        S.kind = null;
        S.focus = null;
      }
      syncTwSelectionUi();
    };

    if (hasDk) {
      dkRedraw = mountDkCanvas(dlg.querySelector('.p3-lens-dk-cv'), S, applyTwGlyphSelect);
    }

    dlg.querySelectorAll('[data-tw-nav]').forEach((b) => {
      b.addEventListener('click', () => {
        if (!total) return;
        const dir = Number(b.dataset.twNav);
        const nextIdx = dir < 0
          ? (S.selected <= 0 ? total - 1 : S.selected - 1)
          : (S.selected >= total - 1 ? 0 : S.selected + 1);
        applyTwGlyphSelect(nextIdx, glyphCpAt(nextIdx), dkRedraw);
      });
    });

    dlg.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', () => closeWordLens(true)));
    dlg.querySelector('[data-tw-details]')?.addEventListener('click', () => { S.twDetails = !S.twDetails; renderWordLens(); });
    const subIn = dlg.querySelector('#p3TwSub');
    if (subIn) subIn.addEventListener('input', () => { S.twSubtype = subIn.value; });
    const noteIn = dlg.querySelector('#p3TwNote');
    if (noteIn) noteIn.addEventListener('input', () => { S.note = noteIn.value; });

    dlg.querySelectorAll('[data-tw-add]').forEach((b) => {
      b.addEventListener('click', () => {
        const cat = b.dataset.twAdd;
        const cp = glyphCpAt(S.selected);
        const focus = S.selected >= 0 && cp != null
          ? { index: S.selected, cp }
          : (S.focus || null);
        const focusLabel = focus && P3.formatTilawahGlyphFocusLabel
          ? P3.formatTilawahGlyphFocusLabel(focus.index, focus.cp)
          : '';
        const subtypeVal = String(S.twSubtype || '').trim() || (cat !== 'word' ? focusLabel : '');
        const ok = ctx.tilawahOps?.add
          ? ctx.tilawahOps.add(cat, { note: S.note, subtype: subtypeVal, focus })
          : (typeof ctx.applyTilawah === 'function' ? ctx.applyTilawah(cat, false) : false);
        if (ok) {
          say(focusLabel && cat !== 'word' ? `تم تسجيل علامة التلاوة (${focusLabel})` : 'تم تسجيل علامة التلاوة');
          renderWordLens();
        }
      });
    });
    dlg.querySelectorAll('[data-tw-correct]').forEach((b) => {
      b.addEventListener('click', () => {
        if (ctx.tilawahOps?.correct && ctx.tilawahOps.correct(b.dataset.twCorrect)) renderWordLens();
      });
    });
    dlg.querySelectorAll('[data-tw-remove]').forEach((b) => {
      b.addEventListener('click', () => {
        if (ctx.tilawahOps?.remove && ctx.tilawahOps.remove(b.dataset.twRemove)) { say('حُذفت العلامة'); renderWordLens(); }
      });
    });
    dlg.querySelectorAll('[data-tw-occ-id]').forEach((b) => {
      b.addEventListener('click', () => {
        if (ctx.tilawahOps?.setOccurrences && ctx.tilawahOps.setOccurrences(b.dataset.twOccId, Number(b.dataset.twOccVal))) renderWordLens();
      });
    });
  }

  function renderWordLens() {
    if (!lensState) return;
    const S = lensState;
    if (S.ctx.tilawahMode) { renderTilawahEditor(S); return; }

    const ctx = S.ctx;
    const dlg = ensureLensDialog();
    const hasDk = Boolean(S.dkInk && S.dkInk.parts && S.dkInk.parts.length);
    const total = lensGlyphCount(S);
    const pill = P3.formatLensHeaderPill(ctx.id);
    const allowAyahStart = ctx.allowAyahStart !== false;
    const canApply = S.kind === 'ayah_start' || (S.selected >= 0 && S.selected < total && S.kind != null);
    const inkColor = lensInkColor(S);
    const isPrompt = ctx.markType === 'prompt';

    let stageInner;
    if (S.loadingWord && !hasDk) {
      stageInner = `<div class="p3-lens-loading" role="status">جارٍ تحميل رسم الكلمة…</div>`;
    } else if (hasDk) {
      stageInner = `<canvas class="p3-lens-dk-cv" aria-label="الكلمة المكبّرة"></canvas>`;
    } else if (S.resolvedWord) {
      const activeG = S.selected >= 0 && S.glyphs[S.selected] ? S.glyphs[S.selected] : null;
      stageInner = `<div class="p3-lens-word-hero" lang="ar">${h(S.resolvedWord)}</div>${activeG ? `<span class="p3-lens-active-chip" style="--p3-ink:${inkColor}">${activeG.isDiacritic ? 'حركة: \u25CC' + h(activeG.char) : 'حرف: ' + h(activeG.char)}</span>` : ''}`;
    } else {
      stageInner = `<div class="p3-lens-ref-badge">${h(P3.formatWordRefLabel(ctx.id, ctx.rawLabel || ctx.wordText))}</div>
        <small class="p3-note">${S.wordError ? h(S.wordError) : 'اختر رأس آية أو حدّد نوع العلامة.'}</small>`;
    }

    const chipLabels = [['word', 'حرف'], ['harakah', 'حركة'], ['ayah_start', 'رأس آية']];
    const html = `<div class="p3-lens-card ${isPrompt ? 'is-prompt' : 'is-mistake'}" dir="rtl">
      <div class="p3-lens-head">
        <h3>تكبير الكلمة</h3>
        ${pill ? `<span class="p3-lens-pill">${h(pill)}</span>` : ''}
        <button type="button" class="p3-lens-x" data-cancel="1" aria-label="إغلاق">×</button>
      </div>
      <div class="p3-lens-body">
        <div class="p3-lens-stage">${stageInner}</div>
        <div class="p3-lens-nav">
          <button type="button" data-nav="-1" ${total ? '' : 'disabled'}>الرمز السابق</button>
          <span class="p3-lens-counter">${P3.formatGlyphCounter(S.selected, total)}</span>
          <button type="button" data-nav="1" ${total ? '' : 'disabled'}>الرمز التالي</button>
        </div>
        <div class="p3-lens-kinds" role="group" aria-label="نوع التحديد">
          ${chipLabels.map(([k, lbl]) => {
            const dis = k === 'ayah_start' && !allowAyahStart;
            return `<button type="button" class="p3-lens-kind" data-kind="${k}" aria-pressed="${S.kind === k}" ${dis ? 'disabled' : ''}>${lbl}</button>`;
          }).join('')}
        </div>
      </div>
      <div class="p3-lens-foot">
        <button type="button" class="p3-lens-cancel" data-cancel="1">إلغاء</button>
        <button type="button" class="p3-lens-apply" data-apply="1" ${canApply ? '' : 'disabled'}>اعتماد التحديد</button>
      </div>
    </div>`;

    const prevFocus = document.activeElement && dlg.contains(document.activeElement)
      ? (document.activeElement.dataset.nav != null ? `[data-nav="${document.activeElement.dataset.nav}"]`
        : document.activeElement.dataset.kind != null ? `[data-kind="${document.activeElement.dataset.kind}"]`
          : '')
      : '';
    dlg.innerHTML = html;
    if (!dlg.open && typeof dlg.showModal === 'function') dlg.showModal();
    if (prevFocus) dlg.querySelector(prevFocus)?.focus();

    let dkRedraw = null;
    const syncLensControls = () => {
      const counterEl = dlg.querySelector('.p3-lens-counter');
      if (counterEl) counterEl.textContent = P3.formatGlyphCounter(S.selected, total);
      dlg.querySelectorAll('.p3-lens-kind').forEach((b) => {
        b.setAttribute('aria-pressed', String(S.kind === b.dataset.kind));
      });
      const applyBtn = dlg.querySelector('.p3-lens-apply');
      const nowCanApply = S.kind === 'ayah_start' || (S.selected >= 0 && S.selected < total && S.kind != null);
      if (applyBtn) applyBtn.disabled = !nowCanApply;
      if (typeof dkRedraw === 'function') dkRedraw(S.selected);
    };

    if (hasDk) {
      dkRedraw = mountDkCanvas(dlg.querySelector('.p3-lens-dk-cv'), S, (idx, cp, redraw) => {
        dkRedraw = redraw;
        S.selected = idx;
        if (idx >= 0 && (S.kind == null || S.kind === 'word' || S.kind === 'harakah') && cp != null) {
          S.kind = P3.suggestWordMarkKind(cp);
        }
        syncLensControls();
      });
    }

    dlg.querySelectorAll('[data-nav]').forEach((b) => {
      b.addEventListener('click', () => {
        if (!total) return;
        const dir = Number(b.dataset.nav);
        S.selected = dir < 0 ? (S.selected <= 0 ? total - 1 : S.selected - 1) : (S.selected >= total - 1 ? 0 : S.selected + 1);
        const cp = hasDk ? S.dkInk.parts[S.selected]?.cp : S.glyphs[S.selected]?.codePoint;
        if (cp != null && (S.kind == null || S.kind === 'word' || S.kind === 'harakah')) S.kind = P3.suggestWordMarkKind(cp);
        if (hasDk) syncLensControls();
        else renderWordLens();
      });
    });
    dlg.querySelectorAll('[data-kind]').forEach((b) => {
      b.addEventListener('click', () => {
        S.kind = b.dataset.kind;
        syncLensControls();
      });
    });
    dlg.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', () => closeWordLens(true)));
    dlg.querySelector('[data-apply]')?.addEventListener('click', () => {
      const nowCanApply = S.kind === 'ayah_start' || (S.selected >= 0 && S.selected < total && S.kind != null);
      if (!nowCanApply) return;
      const focus = S.kind !== 'ayah_start' && S.selected >= 0
        ? { index: S.selected, cp: (hasDk ? S.dkInk.parts[S.selected]?.cp : S.glyphs[S.selected]?.codePoint) || 0 }
        : null;
      if (typeof ctx.applyKind === 'function') ctx.applyKind(S.kind, focus);
      else if (ctx.el) ctx.el.click();
      say('تم اعتماد تحديد الكلمة');
      closeWordLens(true);
    });
  }

  async function resolveRealWordText(ctx, seq) {
    const loader = ctx.loader || (window.HalaqatiMushafState?.createPageLoader ? window.HalaqatiMushafState.createPageLoader() : null);
    if (!loader || !ctx.page || !ctx.id) return;
    try {
      const res = await loader.loadPage(Number(ctx.page));
      if (seq !== lensLoadSeq || !lensState) return;
      const list = (res && res.ok && res.data && (res.data.words || res.data.items)) || [];
      const found = list.find((w) => w && w.id === ctx.id && w.text);
      lensState.loadingWord = false;
      if (found && !P3.isPositionalWordLabel(found.text)) {
        lensState.resolvedWord = found.text;
        lensState.glyphs = P3.segmentWordGlyphs(found.text);
        const sf = ctx.savedFocus;
        if (sf && Number.isInteger(sf.index) && lensState.glyphs[sf.index]?.codePoint === sf.cp) {
          lensState.selected = sf.index;
        }
      } else {
        lensState.wordError = 'تعذر تحميل نص الكلمة في وضع عدم الاتصال.';
      }
      renderWordLens();
    } catch (_e) {
      if (seq !== lensLoadSeq || !lensState) return;
      lensState.loadingWord = false;
      lensState.wordError = 'تعذر تحميل رسم الكلمة؛ تأكد من الاتصال أول مرة لحفظ الصفحة.';
      renderWordLens();
    }
  }

  function openWordLens(ctx) {
    if (!ctx) return;
    closeWordLens(false);
    const seq = ++lensLoadSeq;
    lensTrigger = ctx.el || document.activeElement || null;
    const rawText = String(ctx.wordText || '').trim();
    const hasDk = Boolean(ctx.dkInk && Array.isArray(ctx.dkInk.parts) && ctx.dkInk.parts.length);
    const isPositional = !rawText || P3.isPositionalWordLabel(rawText);
    const glyphs = isPositional ? [] : P3.segmentWordGlyphs(rawText);

    // Match Android MushafWordLens.kt: restore saved focus only if codepoint matches; otherwise start unselected (0/N)
    let initSelected = -1;
    const sf = ctx.savedFocus;
    if (hasDk && sf && Number.isInteger(sf.index) && ctx.dkInk.parts[sf.index]?.cp === sf.cp) initSelected = sf.index;
    else if (!hasDk && sf && Number.isInteger(sf.index) && glyphs[sf.index]?.codePoint === sf.cp) initSelected = sf.index;

    lensState = {
      ctx: { ...ctx, rawLabel: rawText },
      dkInk: hasDk ? ctx.dkInk : null,
      resolvedWord: isPositional ? '' : rawText,
      loadingWord: !hasDk && isPositional && Boolean(ctx.page && ctx.id),
      wordError: '',
      glyphs,
      selected: initSelected,
      focus: initSelected >= 0
        ? { index: initSelected, cp: (hasDk ? ctx.dkInk.parts[initSelected]?.cp : glyphs[initSelected]?.codePoint) || 0 }
        : null,
      kind: null, // Android exact behavior: Apply button stays disabled until user selects a chip or glyph!
      twDetails: false,
      twSubtype: '',
      note: '',
    };
    renderWordLens();
    if (lensState.loadingWord) resolveRealWordText(ctx, seq);
  }

  /* -------------------------------------------------------------------
     2) Subscription V2 Client + Owner Admin Console
     ------------------------------------------------------------------- */
  const SUB_STALE_MS = 60_000;
  const INTENT_PREFIX = 'halaqati_sub_intent_v2_';
  const COMPRESS_DIMS = [960, 800, 640, 480, 320];
  const COMPRESS_QUALS = [0.58, 0.45, 0.32, 0.22, 0.14];

  const SUB = {
    status: null,
    config: null,
    history: [],
    historyCursor: null,
    historyLoadingMore: false,
    isOwner: false,
    loadedUid: '',
    lastFetchedAt: 0,
    loading: false,
    adminLoading: false,
    submitting: false,
    compressing: false,
    verifyingId: '',
    err: '',
    tab: 'overview',
    adminTab: 'pending',
    pending: [],
    pendingCursor: null,
    pendingLoadingMore: false,
    exemptions: [],
    exemptionsCursor: null,
    exemptionsLoadingMore: false,
    exFilterScope: '',
    exFilterText: '',
    exScope: 'halaqa',
    exQuery: '',
    exTargets: [],
    exReason: P3.EXEMPTION_REASON_PRESETS[0],
    adminMethods: [],
    supportWa: '',
    receiptMeta: null, // { file, origBytes, compBytes, origName, previewUrl }
    form: {
      months: 1,
      paymentMethodId: '',
      referenceCode: '',
      senderInfo: '',
      note: '',
      receiptPath: null,
      idempotencyKey: makeUuid(),
    },
  };

  let approveModal = null;
  let rejectModal = null;
  let grantExModal = null;
  let subDlgBound = false;
  let openSeq = 0;
  let adminSeq = 0;
  let historySeq = 0;
  let badgeSeq = 0;
  let exSearchSeq = 0;

  const isSubDlgOpen = () => {
    const dlg = document.getElementById('p3SubDlg');
    return Boolean(dlg && dlg.open);
  };
  const guardOk = (requestUid, requestSeq, currentSeq, requireOpen = true) => (
    P3.isCurrentRequestGuard
      ? P3.isCurrentRequestGuard({ requestUid, currentUid: uid(), requestSeq, currentSeq, dialogOpen: requireOpen ? isSubDlgOpen() : true })
      : (Boolean(requestUid) && uid() === requestUid && requestSeq === currentSeq && (!requireOpen || isSubDlgOpen()))
  );
  const bumpSubSeqs = () => { openSeq++; adminSeq++; historySeq++; exSearchSeq++; };
  const closeAdminModals = () => {
    approveModal = null;
    rejectModal = null;
    grantExModal = null;
    try { NX.closeDialog?.('p3ApproveDlg'); } catch (_e) {}
    try { NX.closeDialog?.('p3RejectDlg'); } catch (_e) {}
    try { NX.closeDialog?.('p3GrantExDlg'); } catch (_e) {}
  };
  const formatPriceCopyValue = (q) => {
    if (!q) return '';
    const minor = Math.max(0, Math.trunc(Number(q.amount_minor) || 0));
    return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
  };

  const isObserverAccount = () => state.profile?.role === 'observer' || SUB.status?.role === 'observer';
  const isPayBlockedState = (raw) => raw === 'account_restricted' || raw === 'exempt';
  const scopeLabelAr = (sc) => P3.EXEMPTION_SCOPES.find((x) => x.value === sc)?.label || sc || '—';
  const intentKey = (u) => `${INTENT_PREFIX}${u}`;

  function revokeReceiptPreview() {
    if (SUB.receiptMeta?.previewUrl) {
      try { URL.revokeObjectURL(SUB.receiptMeta.previewUrl); } catch (_e) {}
    }
    SUB.receiptMeta = null;
  }

  function loadPendingIntent(u) {
    if (!u) return null;
    try {
      const raw = localStorage.getItem(intentKey(u));
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (!obj || !P3.isValidUuid(obj.idemUuid)) return null;
      return obj;
    } catch (_e) {
      return null;
    }
  }

  function savePendingIntent() {
    const u = uid();
    if (!u) return;
    try {
      const payload = {
        idemUuid: SUB.form.idempotencyKey,
        months: Number(SUB.form.months) || 1,
        paymentMethodId: SUB.form.paymentMethodId || '',
        referenceCode: SUB.form.referenceCode || '',
        senderInfo: SUB.form.senderInfo || '',
        note: SUB.form.note || '',
        receiptPath: SUB.form.receiptPath || null,
      };
      localStorage.setItem(intentKey(u), JSON.stringify(payload));
    } catch (_e) {}
  }

  function clearPendingIntent(u = uid()) {
    if (!u) return;
    try { localStorage.removeItem(intentKey(u)); } catch (_e) {}
  }

  function resetIntentOnEdit() {
    if (SUB.form.receiptPath) {
      SUB.form.receiptPath = null;
      SUB.form.idempotencyKey = makeUuid();
    }
    savePendingIntent();
  }

  function restoreIntentForUser(u) {
    const saved = loadPendingIntent(u);
    if (!saved) return;
    SUB.form.idempotencyKey = saved.idemUuid;
    SUB.form.months = P3.SUPPORTED_MONTHS.includes(Number(saved.months)) ? Number(saved.months) : 1;
    SUB.form.paymentMethodId = saved.paymentMethodId || '';
    SUB.form.referenceCode = saved.referenceCode || '';
    SUB.form.senderInfo = saved.senderInfo || '';
    SUB.form.note = saved.note || '';
    SUB.form.receiptPath = saved.receiptPath || null;
  }

  function resetSubState() {
    revokeReceiptPreview();
    closeAdminModals();
    SUB.status = null;
    SUB.config = null;
    SUB.history = [];
    SUB.historyCursor = null;
    SUB.historyLoadingMore = false;
    SUB.pending = [];
    SUB.pendingCursor = null;
    SUB.pendingLoadingMore = false;
    SUB.exemptions = [];
    SUB.exemptionsCursor = null;
    SUB.exemptionsLoadingMore = false;
    SUB.exTargets = [];
    SUB.adminMethods = [];
    SUB.supportWa = '';
    SUB.isOwner = false;
    SUB.loadedUid = '';
    SUB.lastFetchedAt = 0;
    SUB.loading = false;
    SUB.adminLoading = false;
    SUB.verifyingId = '';
    SUB.err = '';
    SUB.form = {
      months: 1,
      paymentMethodId: '',
      referenceCode: '',
      senderInfo: '',
      note: '',
      receiptPath: null,
      idempotencyKey: makeUuid(),
    };
  }

  function ensureAccountIsolated(curUid = uid()) {
    const hasOwnerOrUserData = Boolean(
      SUB.loadedUid || SUB.status || SUB.isOwner
      || SUB.pending.length || SUB.exemptions.length || SUB.adminMethods.length
      || SUB.history.length,
    );
    if (!curUid) {
      if (hasOwnerOrUserData) {
        bumpSubSeqs();
        badgeSeq++;
        resetSubState();
        updateHeaderBadge();
      }
      return false;
    }
    if (SUB.loadedUid && SUB.loadedUid !== curUid) {
      bumpSubSeqs();
      badgeSeq++;
      resetSubState();
      updateHeaderBadge();
      return true;
    }
    return false;
  }

  async function extractEdgeFnError(res) {
    if (res?.data?.error) return { error: String(res.data.error), message: String(res.data.error) };
    const err = res?.error;
    if (!err) return null;
    try {
      if (err.context && typeof err.context.json === 'function') {
        const body = await err.context.clone().json();
        if (body?.error) return { error: String(body.error), message: String(body.error) };
      }
    } catch (_e) {}
    return err;
  }

  async function invokeReceiptFn(body) {
    if (!online()) throw new Error('العملية تتطلب اتصالًا بالإنترنت.');
    if (!db.functions || typeof db.functions.invoke !== 'function') {
      throw new Error('خدمة التحقق من الإيصالات غير متاحة حاليًا.');
    }
    const res = await db.functions.invoke('halaqati-receipt-verify', { body });
    const parsedErr = await extractEdgeFnError(res);
    if (parsedErr) throw parsedErr;
    return res?.data || {};
  }

  function decodeImageSource(file) {
    if (typeof createImageBitmap === 'function') {
      return createImageBitmap(file).then((bmp) => ({
        src: bmp,
        w: bmp.width,
        h: bmp.height,
        cleanup: () => { try { bmp.close?.(); } catch (_e) {} },
      }));
    }
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        resolve({
          src: img,
          w: img.naturalWidth || img.width,
          h: img.naturalHeight || img.height,
          cleanup: () => { try { URL.revokeObjectURL(url); } catch (_e) {} },
        });
      };
      img.onerror = () => {
        try { URL.revokeObjectURL(url); } catch (_e) {}
        reject(new Error('تعذر قراءة ملف الصورة.'));
      };
      img.src = url;
    });
  }

  function canvasToJpegBlob(canvas, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('تعذر ضغط صورة الإيصال.'));
      }, 'image/jpeg', quality);
    });
  }

  async function compressReceiptImage(file) {
    const chk = P3.validateSourceReceiptFile(file);
    if (!chk.ok) throw new Error(chk.error);

    const decoded = await decodeImageSource(file);
    let bestBlob = null;
    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('تعذر تهيئة ضغط الصورة في المتصفح.');

      for (const maxDim of COMPRESS_DIMS) {
        const scale = Math.min(1, maxDim / Math.max(decoded.w, decoded.h, 1));
        const tw = Math.max(1, Math.round(decoded.w * scale));
        const th = Math.max(1, Math.round(decoded.h * scale));
        canvas.width = tw;
        canvas.height = th;
        // Flatten PNG/WebP transparency onto crisp white paper background
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, tw, th);
        ctx.drawImage(decoded.src, 0, 0, tw, th);

        for (const q of COMPRESS_QUALS) {
          const blob = await canvasToJpegBlob(canvas, q);
          if (!bestBlob || blob.size < bestBlob.size) bestBlob = blob;
          if (blob.size <= P3.TARGET_RECEIPT_BYTES) {
            return new File([blob], 'receipt.jpg', { type: 'image/jpeg' });
          }
        }
      }
    } finally {
      decoded.cleanup();
    }

    if (!bestBlob) throw new Error('تعذر ضغط صورة الإيصال.');
    if (bestBlob.size > P3.MAX_RECEIPT_BYTES) {
      throw new Error(`تعذر تصغير الصورة دون 256 ك.ب (${fmtKb(bestBlob.size)}). جرّب صورة أوضح أو مقتصّة.`);
    }
    return new File([bestBlob], 'receipt.jpg', { type: 'image/jpeg' });
  }

  async function handleReceiptFileChange(file) {
    SUB.err = '';
    if (!file) {
      revokeReceiptPreview();
      resetIntentOnEdit();
      paintSubscriptionDlg();
      return;
    }
    SUB.compressing = true;
    paintSubscriptionDlg();
    try {
      const compressed = await compressReceiptImage(file);
      const chk = P3.validateReceiptFile(compressed);
      if (!chk.ok) throw new Error(chk.error);
      revokeReceiptPreview();
      SUB.receiptMeta = {
        file: compressed,
        origBytes: Number(file.size) || 0,
        compBytes: compressed.size,
        origName: String(file.name || 'receipt.jpg'),
        previewUrl: URL.createObjectURL(compressed),
      };
      // Changing the image invalidates any previously uploaded receipt path for this intent
      resetIntentOnEdit();
    } catch (e) {
      revokeReceiptPreview();
      SUB.err = friendlyErr(e);
    }
    SUB.compressing = false;
    paintSubscriptionDlg();
  }

  function clearReceiptFile() {
    revokeReceiptPreview();
    SUB.err = '';
    resetIntentOnEdit();
    paintSubscriptionDlg();
  }

  async function previewReceipt(requestId, title = 'معاينة الإيصال') {
    if (!requestId) return;
    NX.dialog('p3ReceiptPreviewDlg', h(title), `<div class="p3-stack">${NX.skeleton(2)}</div>`, {
      cls: 'ngm-dlg',
      footer: NX.btn('إغلاق', { kind: 'text', onclick: "NX.closeDialog('p3ReceiptPreviewDlg')" }),
    });
    try {
      const data = await invokeReceiptFn({ action: 'signed_url', request_id: requestId });
      const url = String(data?.signed_url || '').trim();
      if (!url) throw new Error('RECEIPT_NOT_FOUND');
      const body = `<div class="p3-stack">
        <div class="p3-img-preview-wrap">
          <img class="p3-img-preview" src="${h(url)}" alt="صورة إيصال التحويل" loading="eager">
        </div>
        <p class="p3-note">الرابط صالح لمدة 5 دقائق لأغراض المراجعة فقط.</p>
      </div>`;
      NX.dialog('p3ReceiptPreviewDlg', h(title), body, {
        cls: 'ngm-dlg',
        footer: `<a class="nx-btn nx-outlined" href="${h(url)}" target="_blank" rel="noopener noreferrer">فتح بالحجم الكامل</a>
          ${NX.btn('إغلاق', { kind: 'text', onclick: "NX.closeDialog('p3ReceiptPreviewDlg')" })}`,
      });
    } catch (e) {
      NX.dialog('p3ReceiptPreviewDlg', h(title), NX.notice(h(friendlyErr(e)), 'danger'), {
        cls: 'ngm-dlg',
        footer: NX.btn('إغلاق', { kind: 'text', onclick: "NX.closeDialog('p3ReceiptPreviewDlg')" }),
      });
    }
  }

  async function verifyPendingReceipt(requestId) {
    const ownerUid = uid();
    if (!ownerUid || !requestId || SUB.verifyingId) return;
    const seq = openSeq;
    SUB.verifyingId = requestId;
    SUB.err = '';
    paintSubscriptionDlg();
    try {
      const data = await invokeReceiptFn({ action: 'verify', request_id: requestId });
      if (!guardOk(ownerUid, seq, openSeq, true)) return;
      const dup = Number(data?.duplicate_count) || 0;
      say(dup > 0 ? `تم فحص الإيصال — تحذير: مكرر (${dup})!` : `تم التحقق من الإيصال بنجاح (${fmtKb(data?.size_bytes || 0)})`);
      SUB.verifyingId = '';
      await loadAdminData();
      return;
    } catch (e) {
      if (!guardOk(ownerUid, seq, openSeq, true)) return;
      SUB.err = friendlyErr(e);
    }
    SUB.verifyingId = '';
    paintSubscriptionDlg();
  }

  function updateHeaderBadge() {
    const bar = document.querySelector('#app header.topbar');
    if (!bar) return;
    let btn = document.getElementById('p3SubBadge');
    const curUid = uid();
    if (SUB.loadedUid && SUB.loadedUid !== curUid) {
      resetSubState();
    }
    if (!curUid || isObserverAccount() || !SUB.status) {
      if (btn) btn.remove();
      return;
    }
    const meta = P3.subscriptionBadgeMeta(SUB.status.state, SUB.status.days_remaining);
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'p3SubBadge';
      btn.type = 'button';
      btn.addEventListener('click', () => openSubscriptionDialog(SUB.isOwner ? 'admin' : 'overview'));
      const syncBtn = document.getElementById('syncBadge');
      if (syncBtn) bar.insertBefore(btn, syncBtn);
      else bar.appendChild(btn);
    }
    btn.className = `p3-sub-badge ${meta.statusKind === 'danger' ? 'is-danger' : meta.statusKind === 'warning' ? 'is-warning' : ''}`;
    btn.setAttribute('aria-label', `الاشتراك: ${meta.ariaLabel}`);
    btn.textContent = meta.label;
  }

  async function refreshBadgeStatus(force = false) {
    const curUid = uid();
    ensureAccountIsolated(curUid);
    if (!curUid || !online()) return;
    const isFresh = SUB.loadedUid === curUid && SUB.status && (Date.now() - SUB.lastFetchedAt < SUB_STALE_MS);
    if (!force && isFresh) {
      updateHeaderBadge();
      return;
    }
    const seq = ++badgeSeq;
    const ownerUid = curUid;
    try {
      const [stR, ownR] = await Promise.all([
        db.rpc('sub_v2_status'),
        db.rpc('sub_v2_is_owner'),
      ]);
      if (!guardOk(ownerUid, seq, badgeSeq, false)) return;
      if (!stR.error && stR.data) {
        SUB.status = stR.data;
        SUB.isOwner = !ownR.error && ownR?.data === true;
        SUB.loadedUid = ownerUid;
        SUB.lastFetchedAt = Date.now();
        updateHeaderBadge();
      }
    } catch (_e) {}
  }

  function bindSubDlgClose() {
    if (subDlgBound) return;
    const dlg = document.getElementById('p3SubDlg');
    if (!dlg) return;
    subDlgBound = true;
    dlg.addEventListener('close', () => {
      bumpSubSeqs();
      SUB.loading = false;
      SUB.adminLoading = false;
      SUB.historyLoadingMore = false;
      SUB.pendingLoadingMore = false;
      SUB.exemptionsLoadingMore = false;
      revokeReceiptPreview();
      refreshBadgeStatus(true);
    });
  }

  async function openSubscriptionDialog(initialTab = null) {
    const ownerUid = uid();
    if (ownerUid && SUB.loadedUid !== ownerUid) {
      bumpSubSeqs();
      resetSubState();
      updateHeaderBadge();
      restoreIntentForUser(ownerUid);
    } else if (!ownerUid) {
      bumpSubSeqs();
      resetSubState();
      updateHeaderBadge();
    } else if (!SUB.receiptMeta && !SUB.form.referenceCode && !SUB.form.note) {
      restoreIntentForUser(ownerUid);
    }

    const seq = ++openSeq;
    adminSeq++; // cancel any prior admin fetch
    SUB.tab = initialTab || (SUB.isOwner ? 'admin' : 'overview');
    SUB.err = '';
    SUB.loading = true;
    paintSubscriptionDlg();
    if (!ownerUid || !online()) {
      SUB.loading = false;
      SUB.err = !ownerUid
        ? 'سجّل الدخول أولًا لعرض تفاصيل الاشتراك.'
        : 'العمليات المالية للاشتراك تتطلب اتصالًا بالإنترنت.';
      return paintSubscriptionDlg();
    }
    try {
      const [stR, cfgR, histR, ownR] = await Promise.all([
        db.rpc('sub_v2_status'),
        db.rpc('sub_v2_payment_config'),
        db.rpc('sub_v2_history', { p_limit: 20, p_cursor_created_at: null, p_cursor_id: null }),
        db.rpc('sub_v2_is_owner'),
      ]);
      if (!guardOk(ownerUid, seq, openSeq, true)) return;
      if (stR.error) throw stR.error;
      SUB.status = stR.data || null;
      SUB.loadedUid = ownerUid;
      SUB.lastFetchedAt = Date.now();
      SUB.config = !cfgR.error && cfgR.data ? cfgR.data : { payment_methods: [], support_whatsapp: null };
      const histItems = !histR.error && histR.data?.items ? histR.data.items : Array.isArray(histR.data) ? histR.data : [];
      SUB.history = P3.mergePaginatedById ? P3.mergePaginatedById([], histItems) : histItems;
      SUB.historyCursor = !histR.error && histR.data?.next_cursor ? histR.data.next_cursor : null;
      SUB.isOwner = !ownR.error && ownR.data === true;
      SUB.supportWa = SUB.config.support_whatsapp || '';

      const methods = SUB.config.payment_methods || [];
      if (methods.length && !methods.some((m) => m.id === SUB.form.paymentMethodId)) {
        SUB.form.paymentMethodId = methods[0].id || '';
      }
      if (!initialTab && SUB.isOwner) SUB.tab = 'admin';
      if (SUB.tab === 'pay' && isPayBlockedState(SUB.status?.state)) SUB.tab = 'overview';

      updateHeaderBadge();
      if (SUB.tab === 'admin' && SUB.isOwner) {
        SUB.loading = false;
        await loadAdminData();
        return;
      }
      if (!SUB.isOwner && SUB.tab === 'admin') SUB.tab = 'overview';
    } catch (e) {
      if (!guardOk(ownerUid, seq, openSeq, true)) return;
      SUB.err = friendlyErr(e);
    }
    if (!guardOk(ownerUid, seq, openSeq, true)) return;
    SUB.loading = false;
    paintSubscriptionDlg();
  }

  async function loadMoreHistory() {
    const ownerUid = uid();
    if (!ownerUid || SUB.loadedUid !== ownerUid || SUB.historyLoadingMore || !SUB.historyCursor || !online()) return;
    const seq = ++historySeq;
    const cursorSnapshot = { created_at: SUB.historyCursor.created_at, id: SUB.historyCursor.id };
    SUB.historyLoadingMore = true;
    SUB.err = '';
    paintSubscriptionDlg();
    try {
      const r = await db.rpc('sub_v2_history', {
        p_limit: 20,
        p_cursor_created_at: cursorSnapshot.created_at,
        p_cursor_id: cursorSnapshot.id,
      });
      if (!guardOk(ownerUid, seq, historySeq, true)) return;
      if (r.error) throw r.error;
      const items = r.data?.items || (Array.isArray(r.data) ? r.data : []);
      SUB.history = P3.mergePaginatedById
        ? P3.mergePaginatedById(SUB.history, items)
        : [...SUB.history, ...items];
      SUB.historyCursor = r.data?.next_cursor || null;
    } catch (e) {
      if (!guardOk(ownerUid, seq, historySeq, true)) return;
      SUB.err = friendlyErr(e);
    }
    if (!guardOk(ownerUid, seq, historySeq, true)) return;
    SUB.historyLoadingMore = false;
    paintSubscriptionDlg();
  }

  async function loadAdminData() {
    const ownerUid = uid();
    if (!ownerUid || SUB.loadedUid !== ownerUid || !SUB.isOwner || !online()) return;
    const seq = ++adminSeq;
    const targetTab = SUB.adminTab;
    const targetScope = SUB.exFilterScope || null;
    SUB.adminLoading = true;
    SUB.err = '';
    paintSubscriptionDlg();
    try {
      if (targetTab === 'pending') {
        const res = await P3.fetchAllCursorPages(
          async ({ limit, cursor }) => {
            const r = await db.rpc('sub_v2_pending_requests', {
              p_limit: limit,
              p_cursor_created_at: cursor?.created_at || null,
              p_cursor_id: cursor?.id || null,
            });
            if (!guardOk(ownerUid, seq, adminSeq, true)) return { aborted: true };
            if (r.error) throw r.error;
            return r.data;
          },
          { pageSize: 30, maxPages: 20 },
        );
        if (res.aborted || !guardOk(ownerUid, seq, adminSeq, true)) return;
        SUB.pending = res.items;
        SUB.pendingCursor = res.nextCursor || null;
      } else if (targetTab === 'exemptions') {
        const res = await P3.fetchAllCursorPages(
          async ({ limit, cursor }) => {
            const r = await db.rpc('sub_v2_list_exemptions', {
              p_scope: targetScope,
              p_include_revoked: false,
              p_limit: limit,
              p_cursor_created_at: cursor?.created_at || null,
              p_cursor_id: cursor?.id || null,
            });
            if (!guardOk(ownerUid, seq, adminSeq, true)) return { aborted: true };
            if (r.error) throw r.error;
            return r.data;
          },
          { pageSize: 50, maxPages: 20 },
        );
        if (res.aborted || !guardOk(ownerUid, seq, adminSeq, true)) return;
        SUB.exemptions = res.items;
        SUB.exemptionsCursor = res.nextCursor || null;
      } else if (targetTab === 'methods') {
        const r = await db.rpc('sub_v2_list_payment_methods_admin');
        if (!guardOk(ownerUid, seq, adminSeq, true)) return;
        if (r.error) throw r.error;
        SUB.adminMethods = r.data?.payment_methods || [];
        SUB.supportWa = r.data?.support_whatsapp || '';
      }
    } catch (e) {
      if (!guardOk(ownerUid, seq, adminSeq, true)) return;
      SUB.err = friendlyErr(e);
    }
    if (!guardOk(ownerUid, seq, adminSeq, true)) return;
    SUB.adminLoading = false;
    paintSubscriptionDlg();
  }

  async function loadMoreAdminPending() {
    const ownerUid = uid();
    if (!ownerUid || SUB.loadedUid !== ownerUid || !SUB.isOwner || !SUB.pendingCursor || SUB.pendingLoadingMore || !online()) return;
    const seq = ++adminSeq;
    const startCursor = { created_at: SUB.pendingCursor.created_at, id: SUB.pendingCursor.id };
    SUB.pendingLoadingMore = true;
    SUB.err = '';
    paintSubscriptionDlg();
    try {
      const res = await P3.fetchAllCursorPages(
        async ({ limit, cursor }) => {
          const r = await db.rpc('sub_v2_pending_requests', {
            p_limit: limit,
            p_cursor_created_at: cursor?.created_at || null,
            p_cursor_id: cursor?.id || null,
          });
          if (!guardOk(ownerUid, seq, adminSeq, true)) return { aborted: true };
          if (r.error) throw r.error;
          return r.data;
        },
        { pageSize: 30, maxPages: 20, initialCursor: startCursor, initialItems: SUB.pending },
      );
      if (res.aborted || !guardOk(ownerUid, seq, adminSeq, true)) return;
      SUB.pending = res.items;
      SUB.pendingCursor = res.nextCursor || null;
    } catch (e) {
      if (!guardOk(ownerUid, seq, adminSeq, true)) return;
      SUB.err = friendlyErr(e);
    }
    if (!guardOk(ownerUid, seq, adminSeq, true)) return;
    SUB.pendingLoadingMore = false;
    paintSubscriptionDlg();
  }

  async function loadMoreAdminExemptions() {
    const ownerUid = uid();
    if (!ownerUid || SUB.loadedUid !== ownerUid || !SUB.isOwner || !SUB.exemptionsCursor || SUB.exemptionsLoadingMore || !online()) return;
    const seq = ++adminSeq;
    const targetScope = SUB.exFilterScope || null;
    const startCursor = { created_at: SUB.exemptionsCursor.created_at, id: SUB.exemptionsCursor.id };
    SUB.exemptionsLoadingMore = true;
    SUB.err = '';
    paintSubscriptionDlg();
    try {
      const res = await P3.fetchAllCursorPages(
        async ({ limit, cursor }) => {
          const r = await db.rpc('sub_v2_list_exemptions', {
            p_scope: targetScope,
            p_include_revoked: false,
            p_limit: limit,
            p_cursor_created_at: cursor?.created_at || null,
            p_cursor_id: cursor?.id || null,
          });
          if (!guardOk(ownerUid, seq, adminSeq, true)) return { aborted: true };
          if (r.error) throw r.error;
          return r.data;
        },
        { pageSize: 50, maxPages: 20, initialCursor: startCursor, initialItems: SUB.exemptions },
      );
      if (res.aborted || !guardOk(ownerUid, seq, adminSeq, true)) return;
      SUB.exemptions = res.items;
      SUB.exemptionsCursor = res.nextCursor || null;
    } catch (e) {
      if (!guardOk(ownerUid, seq, adminSeq, true)) return;
      SUB.err = friendlyErr(e);
    }
    if (!guardOk(ownerUid, seq, adminSeq, true)) return;
    SUB.exemptionsLoadingMore = false;
    paintSubscriptionDlg();
  }

  function currentQuoteForMonths(months) {
    const q = (SUB.status?.quotes || []).find((x) => Number(x.months) === Number(months));
    return q || null;
  }

  function buildPaySupportWaUrl() {
    const q = currentQuoteForMonths(SUB.form.months);
    const amtText = q ? P3.formatMoneyMinor(q.amount_minor, q.currency) : `${SUB.form.months} شهر`;
    const method = (SUB.config?.payment_methods || []).find((m) => m.id === SUB.form.paymentMethodId);
    const msg = [
      'مرحبًا، أحتاج مساعدة بخصوص تجديد اشتراك حلقاتي.',
      `المدة: ${SUB.form.months} شهر`,
      `المبلغ: ${amtText}`,
      method ? `طريقة الدفع: ${method.title_ar}` : '',
      SUB.form.referenceCode?.trim() ? `المرجع: ${SUB.form.referenceCode.trim()}` : '',
    ].filter(Boolean).join('\n');
    return P3.buildWhatsappUrl(SUB.config?.support_whatsapp, msg);
  }

  function computePayGuards() {
    const hasPending = Boolean(SUB.status?.pending_request_id || SUB.status?.pending_request);
    const hasProof = Boolean(
      String(SUB.form.referenceCode || '').trim()
      || SUB.receiptMeta?.file
      || SUB.form.receiptPath,
    );
    const blocked = isPayBlockedState(SUB.status?.state);
    return { hasPending, hasProof, blocked };
  }

  function syncPaySubmitBtn() {
    const btn = document.getElementById('p3PaySubmitBtn');
    const hint = document.getElementById('p3PayGuardHint');
    if (!btn) return;
    const { hasPending, hasProof, blocked } = computePayGuards();
    btn.disabled = SUB.submitting || SUB.compressing || blocked || hasPending || !hasProof;
    if (hint) {
      hint.textContent = hasPending
        ? 'لديك طلب تجديد قيد المراجعة حاليًا.'
        : !hasProof
          ? 'أدخل رقم مرجع التحويل أو أرفق صورة الإيصال لتفعيل الإرسال.'
          : '';
      hint.hidden = !hint.textContent;
    }
  }

  function renderPriceCopyRow() {
    const q = currentQuoteForMonths(SUB.form.months);
    if (!q) return '';
    const amt = P3.formatMoneyMinor(q.amount_minor, q.currency);
    return `<div class="p3-method-head p3-price-copy-row">
      <span class="p3-note">المبلغ المطلوب (${h(q.label_ar || `${q.months} شهر`)}): <b class="p3-amount-strong" dir="ltr">${h(amt)}</b></span>
      <button type="button" class="nx-btn nx-text" aria-label="نسخ المبلغ ${h(amt)}" onclick="HalaqatiP3UI.copyAmount(${Number(q.months)})">نسخ المبلغ</button>
    </div>`;
  }

  function paintSubscriptionDlg() {
    const st = SUB.status;
    const stMeta = st ? P3.resolveSubscriptionState(st.state) : null;
    const payBlocked = Boolean(st && isPayBlockedState(st.state));
    const tabs = [
      ['overview', 'حالة الاشتراك'],
      ...(!payBlocked ? [['pay', 'تجديد وتحويل']] : []),
      ['history', 'السجل'],
      ...(SUB.isOwner ? [['admin', 'إدارة الاشتراكات']] : []),
    ];
    if (SUB.tab === 'pay' && payBlocked) SUB.tab = 'overview';

    let body = `<div class="p3-tabs" role="tablist">${tabs.map(([k, l]) =>
      `<button type="button" class="p3-tab" role="tab" aria-selected="${SUB.tab === k}" onclick="HalaqatiP3UI.subTab('${k}')">${l}</button>`
    ).join('')}</div>`;

    if (SUB.loading) {
      body += NX.skeleton(3);
    } else if (SUB.tab === 'overview') {
      const rawExReason = st?.exemption_reason || st?.exemption?.reason || '';
      const exReason = P3.cleanExemptionReason ? P3.cleanExemptionReason(rawExReason) : rawExReason;
      const exScope = st?.exemption_scope || st?.exemption?.scope || '';
      const exExp = st?.exemption_expires_at || st?.exemption?.expires_at || '';
      const wa = P3.buildWhatsappUrl(SUB.config?.support_whatsapp, 'مرحبًا، أحتاج مساعدة بخصوص اشتراك حلقاتي');
      body += st
        ? NX.card(`<div class="p3-stack">
            <div class="p3-method-head"><b>${h(stMeta.arabicLabel)}</b>${NX.pill(h(stMeta.badge), stMeta.statusKind)}</div>
            <p class="p3-note">ينتهي في: <b>${h(fmtDate(st.active_until || st.grace_until || st.trial_end))}</b>${st.days_remaining != null ? ` · المتبقي: <b>${h(st.days_remaining)} يوم</b>` : ''}</p>
            ${(rawExReason || exScope) ? NX.notice(`إعفاء نشط${exScope ? ` (${h(scopeLabelAr(exScope))})` : ''}${exReason ? `: ${h(exReason)}` : ''}${exExp ? ` · ينتهي: ${h(fmtDate(exExp))}` : ' · دائم'}`, 'info') : ''}
            ${st.state === 'account_restricted' ? NX.notice('هذا الحساب مقيّد حاليًا ولا يمكن تقديم طلب تجديد. تواصل مع إدارة المنصة.', 'danger') : ''}
            ${st.pending_request ? NX.notice('يوجد طلب تجديد قيد المراجعة حاليًا.', 'warning') : ''}
            ${wa ? `<a class="nx-btn nx-outlined" href="${h(wa)}" target="_blank" rel="noopener noreferrer">تواصل عبر واتساب الدعم</a>` : ''}
          </div>`)
        : NX.empty('تعذر جلب حالة الاشتراك حاليًا');
      if (!payBlocked && st?.quotes?.length) {
        body += `<div class="p3-grid-2">${st.quotes.map((q) =>
          `<button type="button" class="p3-quote" aria-pressed="${SUB.form.months === Number(q.months)}" onclick="HalaqatiP3UI.subPickMonths(${Number(q.months)})"><b>${h(q.label_ar || `${q.months} أشهر`)}</b><small>${h(P3.formatMoneyMinor(q.amount_minor, q.currency))}</small></button>`
        ).join('')}</div>${renderPriceCopyRow()}`;
      }
    } else if (SUB.tab === 'pay') {
      const methods = SUB.config?.payment_methods || [];
      const waPay = buildPaySupportWaUrl();
      const { hasPending, hasProof, blocked } = computePayGuards();
      const rm = SUB.receiptMeta;
      body += `<div class="p3-stack">
        ${hasPending ? NX.notice('لديك طلب تجديد قيد المراجعة بالفعل. انتظر قرار المراجعة قبل إرسال طلب جديد.', 'warning') : ''}
        <div class="p3-grid-2">${P3.SUPPORTED_MONTHS.map((m) => {
          const q = currentQuoteForMonths(m);
          return `<button type="button" class="p3-quote" aria-pressed="${SUB.form.months === m}" onclick="HalaqatiP3UI.subPickMonths(${m})"><b>${m === 1 ? 'شهر واحد' : m === 3 ? '3 أشهر' : m === 6 ? '6 أشهر' : 'سنة (12 شهرًا)'}</b><small>${h(q ? P3.formatMoneyMinor(q.amount_minor, q.currency) : 'حسب تسعيرة الخادم')}</small></button>`;
        }).join('')}</div>
        ${renderPriceCopyRow()}
        ${methods.length ? `<div class="p3-stack" role="radiogroup" aria-label="اختر طريقة الدفع">${methods.map((m, idx) => {
          const checked = SUB.form.paymentMethodId === m.id;
          return `<div class="p3-method p3-method-radio" role="radio" tabindex="0" aria-checked="${checked}" onclick="HalaqatiP3UI.subPickMethodIdx(${idx})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();HalaqatiP3UI.subPickMethodIdx(${idx});}">
            <div class="p3-method-head">
              <span class="p3-radio-title"><span class="p3-radio-dot" aria-hidden="true"></span><b>${h(m.title_ar)}</b></span>
              ${NX.btn('نسخ الرقم', { kind: 'text', small: true, onclick: `event.stopPropagation();HalaqatiP3UI.copyMethodIdx(${idx})` })}
            </div>
            <span class="p3-note">${h(m.account_name || '')} · <code>${h(m.account_value || '')}</code></span>
            ${m.branch_or_note ? `<small class="p3-note">${h(m.branch_or_note)}</small>` : ''}
          </div>`;
        }).join('')}</div>` : NX.notice('لم تُضبط طرق دفع بعد؛ تواصل مع إدارة المنصة.', 'info')}
        <div class="p3-field"><label for="p3PayRef">رقم مرجع التحويل</label><input id="p3PayRef" value="${h(SUB.form.referenceCode)}" oninput="HalaqatiP3UI.subField('referenceCode',this.value)"></div>
        <div class="p3-field"><label for="p3PaySender">اسم المرسِل / رقم المحفظة</label><input id="p3PaySender" value="${h(SUB.form.senderInfo)}" oninput="HalaqatiP3UI.subField('senderInfo',this.value)"></div>
        <div class="p3-field">
          <label for="p3PayFile">صورة الإيصال (تُضغط تلقائيًا إلى ≤ 20 ك.ب · حد الإدخال 12 م.ب)</label>
          <input id="p3PayFile" type="file" accept="image/jpeg,image/png,image/webp" onchange="HalaqatiP3UI.subFile(this.files[0])">
          ${SUB.compressing ? `<small class="p3-note" role="status">جارٍ ضغط صورة الإيصال…</small>` : ''}
          ${rm ? `<div class="p3-receipt-preview">
            <img src="${h(rm.previewUrl)}" alt="معاينة الإيصال المختار" class="p3-receipt-thumb">
            <div class="p3-receipt-meta">
              <b>${h(rm.origName)}</b>
              <small>${h(fmtKb(rm.origBytes))} ← <b>${h(fmtKb(rm.compBytes))}</b> (جاهز للرفع)</small>
            </div>
            <button type="button" class="nx-btn nx-text" onclick="HalaqatiP3UI.clearReceipt()">إزالة</button>
          </div>` : (SUB.form.receiptPath ? NX.notice('تم رفع الإيصال مسبقًا لهذه المحاولة — أعد الإرسال لإكمال الطلب.', 'info') : '')}
        </div>
        <div class="p3-field"><label for="p3PayNote">ملاحظة (اختياري)</label><textarea id="p3PayNote" rows="2" oninput="HalaqatiP3UI.subField('note',this.value)">${h(SUB.form.note)}</textarea></div>
        <small id="p3PayGuardHint" class="p3-note" ${(!hasPending && hasProof) ? 'hidden' : ''}>${hasPending ? 'لديك طلب تجديد قيد المراجعة حاليًا.' : (!hasProof ? 'أدخل رقم مرجع التحويل أو أرفق صورة الإيصال لتفعيل الإرسال.' : '')}</small>
        <button id="p3PaySubmitBtn" type="button" class="nx-btn nx-filled nx-full" ${(SUB.submitting || SUB.compressing || blocked || hasPending || !hasProof) ? 'disabled' : ''} onclick="HalaqatiP3UI.subSubmit()">${SUB.submitting ? 'جارٍ إرسال الطلب…' : 'إرسال طلب التجديد'}</button>
        ${waPay ? `<a class="nx-btn nx-outlined" href="${h(waPay)}" target="_blank" rel="noopener noreferrer">إرسال تفاصيل الطلب عبر واتساب الدعم</a>` : ''}
      </div>`;
    } else if (SUB.tab === 'history') {
      body += SUB.history.length
        ? `<div class="p3-stack">${SUB.history.map((it) => {
            const rm = P3.resolveRequestState(it.status || it.state);
            const hasRec = Boolean(it.receipt_object_path) && !it.receipt_purged_at;
            return `<div class="p3-method">
              <div class="p3-method-head"><b>${h(it.months || 1)} شهر · ${h(P3.formatMoneyMinor(it.amount_minor, it.currency))}</b>${NX.pill(h(rm.arabicLabel), rm.statusKind)}</div>
              <small class="p3-note">${h(fmtDate(it.created_at))}${it.payment_method_title ? ` · ${h(it.payment_method_title)}` : ''}${it.reference_code ? ` · مرجع: ${h(it.reference_code)}` : ''}</small>
              ${it.rejection_reason ? `<small class="p3-note p3-mismatch">سبب الرفض: ${h(it.rejection_reason)}</small>` : ''}
              ${hasRec ? `<div class="p3-tabs">${NX.btn('معاينة الإيصال', { kind: 'text', small: true, onclick: `HalaqatiP3UI.previewReceipt('${h(it.id)}','إيصال طلب التجديد')` })}</div>` : ''}
            </div>`;
          }).join('')}
          ${SUB.historyCursor ? `<div class="p3-load-more">${NX.btn(SUB.historyLoadingMore ? 'جارٍ التحميل…' : 'تحميل المزيد', { kind: 'outlined', full: true, disabled: SUB.historyLoadingMore, onclick: 'HalaqatiP3UI.loadMoreHistory()' })}</div>` : ''}
          </div>`
        : NX.empty('لا توجد طلبات سابقة.');
    } else if (SUB.tab === 'admin' && SUB.isOwner) {
      body += `<div class="p3-tabs">
        ${[['pending', 'الطلبات المعلّقة'], ['exemptions', 'الإعفاءات'], ['methods', 'طرق الدفع والدعم']].map(([k, l]) =>
          `<button type="button" class="p3-tab" aria-selected="${SUB.adminTab === k}" onclick="HalaqatiP3UI.adminTab('${k}')">${l}</button>`
        ).join('')}
      </div>`;
      if (SUB.adminTab === 'pending') {
        body += SUB.adminLoading && !SUB.pending.length
          ? NX.skeleton(2)
          : SUB.pending.length
            ? `<div class="p3-stack">${SUB.pending.map((it, idx) => {
                const hasRec = Boolean(it.receipt_object_path) && !it.receipt_purged_at;
                const dupCount = Math.max(0, Math.trunc(Number(it.receipt_duplicate_count) || 0));
                const isVerifying = SUB.verifyingId === it.id;
                return `<div class="p3-method">
                  <div class="p3-method-head">
                    <b>${h(it.requester_name || it.account_id)}${it.requester_role_label ? ` <span class="p3-role-tag">(${h(it.requester_role_label)})</span>` : ''}</b>
                    <span class="p3-amount-strong">${h(P3.formatMoneyMinor(it.amount_minor, it.currency))} (${h(it.months)}ش)</span>
                  </div>
                  <small class="p3-note">${h(fmtDate(it.created_at))}${it.payment_method_title ? ` · ${h(it.payment_method_title)}` : ''} · مرجع: ${h(it.reference_code || '—')} · المرسِل: ${h(it.sender_info || '—')}</small>
                  ${it.note ? `<small class="p3-note">ملاحظة: ${h(it.note)}</small>` : ''}
                  ${(hasRec || dupCount > 0) ? `<div class="p3-badges-row">
                    ${hasRec ? (it.receipt_verified
                      ? `<span class="p3-badge-chip p3-badge-ok">إيصال متحقق · ${h(fmtKb(it.receipt_size_bytes || 0))}</span>`
                      : `<span class="p3-badge-chip p3-badge-wait">بانتظار فحص الإيصال</span>`) : ''}
                    ${dupCount > 0 ? `<span class="p3-badge-chip p3-badge-dup">مكرر (${dupCount})</span>` : ''}
                  </div>` : ''}
                  <div class="p3-tabs">
                    ${hasRec ? NX.btn('معاينة الإيصال', { kind: 'outlined', small: true, onclick: `HalaqatiP3UI.previewReceiptIdx(${idx})` }) : ''}
                    ${hasRec ? NX.btn(isVerifying ? 'جارٍ الفحص…' : 'فحص الإيصال', { kind: 'outlined', small: true, disabled: isVerifying, onclick: `HalaqatiP3UI.verifyReqIdx(${idx})` }) : ''}
                    ${NX.btn('اعتماد', { small: true, onclick: `HalaqatiP3UI.approveReqIdx(${idx})` })}
                    ${NX.btn('رفض', { kind: 'danger', small: true, onclick: `HalaqatiP3UI.rejectReqIdx(${idx})` })}
                  </div>
                </div>`;
              }).join('')}
              ${SUB.pendingCursor ? `<div class="p3-load-more">${NX.btn(SUB.pendingLoadingMore ? 'جارٍ التحميل…' : 'تحميل المزيد', { kind: 'outlined', full: true, disabled: SUB.pendingLoadingMore, onclick: 'HalaqatiP3UI.loadMorePending()' })}</div>` : ''}
              </div>`
            : NX.empty('لا توجد طلبات معلّقة.');
      } else if (SUB.adminTab === 'exemptions') {
        const qNorm = String(SUB.exFilterText || '').trim().toLowerCase();
        const filteredEx = SUB.exemptions.filter((e) => {
          if (!qNorm) return true;
          const hay = `${e.target_label || ''} ${e.target_id || ''} ${e.reason || ''} ${scopeLabelAr(e.scope)}`.toLowerCase();
          return hay.includes(qNorm);
        });
        body += `<div class="p3-stack">
          <p class="p3-note">${h(P3.EXEMPTION_PRECEDENCE_AR)}</p>
          <div class="p3-grid-2">
            <div class="p3-field"><label for="p3ExScope">نطاق البحث للمنح</label><select id="p3ExScope" onchange="HalaqatiP3UI.exScope(this.value)">${P3.EXEMPTION_SCOPES.map((s) => `<option value="${s.value}" ${SUB.exScope === s.value ? 'selected' : ''}>${s.label}</option>`).join('')}</select></div>
            <div class="p3-field"><label for="p3ExQ">بحث عن جهة</label><input id="p3ExQ" value="${h(SUB.exQuery)}" oninput="HalaqatiP3UI.exQuery(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();HalaqatiP3UI.exSearch();}"></div>
          </div>
          ${NX.btn('بحث ومنح إعفاء', { kind: 'outlined', small: true, onclick: 'HalaqatiP3UI.exSearch()' })}
          ${SUB.exTargets.map((t, idx) =>
            `<div class="p3-method"><div class="p3-method-head"><b>${h(t.label)}</b>${NX.btn('منح إعفاء', { small: true, onclick: `HalaqatiP3UI.grantExIdx(${idx})` })}</div><small class="p3-note">${h(t.subtitle || '')}</small></div>`
          ).join('')}
          <hr class="p3-sep">
          <div class="p3-field"><label for="p3ExFilter">تصفية الإعفاءات النشطة</label><input id="p3ExFilter" placeholder="اسم الجهة أو السبب…" value="${h(SUB.exFilterText)}" oninput="HalaqatiP3UI.exFilterText(this.value)"></div>
          <div class="p3-chips-row" role="group" aria-label="تصفية حسب النطاق">
            <button type="button" class="p3-chip" aria-pressed="${!SUB.exFilterScope}" onclick="HalaqatiP3UI.exFilterScope('')">الكل</button>
            ${P3.EXEMPTION_SCOPES.map((s) =>
              `<button type="button" class="p3-chip" aria-pressed="${SUB.exFilterScope === s.value}" onclick="HalaqatiP3UI.exFilterScope('${s.value}')">${s.filterLabel}</button>`
            ).join('')}
          </div>
          ${SUB.adminLoading && !SUB.exemptions.length ? NX.skeleton(2) : (filteredEx.length ? filteredEx.map((e) => {
            const cleanReason = P3.cleanExemptionReason ? P3.cleanExemptionReason(e.reason || '') : (e.reason || '');
            return `<div class="p3-method">
              <div class="p3-method-head"><b>${h(e.target_label || e.target_id)} (${h(scopeLabelAr(e.scope))})</b>${NX.btn('إلغاء', { kind: 'danger', small: true, onclick: `HalaqatiP3UI.revokeEx('${h(e.id)}')` })}</div>
              ${cleanReason ? `<small class="p3-note">${h(cleanReason)}</small>` : ''}
              <small class="p3-note">${e.expires_at ? `ينتهي في: ${h(fmtDate(e.expires_at))}` : 'إعفاء دائم'}</small>
            </div>`;
          }).join('') : NX.empty('لا توجد إعفاءات نشطة مطابقة.'))}
          ${SUB.exemptionsCursor ? `<div class="p3-load-more">${NX.btn(SUB.exemptionsLoadingMore ? 'جارٍ التحميل…' : 'تحميل المزيد', { kind: 'outlined', full: true, disabled: SUB.exemptionsLoadingMore, onclick: 'HalaqatiP3UI.loadMoreExemptions()' })}</div>` : ''}
        </div>`;
      } else {
        body += `<div class="p3-stack">
          <div class="p3-field"><label for="p3WaInput">رقم واتساب الدعم</label><input id="p3WaInput" dir="ltr" value="${h(SUB.supportWa)}" oninput="HalaqatiP3UI.subWa(this.value)"></div>
          ${NX.btn('حفظ رقم واتساب الدعم', { kind: 'outlined', small: true, onclick: 'HalaqatiP3UI.saveWa()' })}
          ${SUB.adminMethods.map((m, idx) =>
            `<div class="p3-method"><div class="p3-method-head"><b>${h(m.title_ar)}</b>${NX.btn('تعديل', { kind: 'outlined', small: true, onclick: `HalaqatiP3UI.editMethodIdx(${idx})` })}</div><small class="p3-note">${h(m.account_name)} · ${h(m.account_value)} · ${m.enabled ? 'مفعّل' : 'موقوف'}</small></div>`
          ).join('')}
        </div>`;
      }
    }

    if (SUB.err) body += NX.notice(h(SUB.err), 'danger');
    NX.dialog('p3SubDlg', 'الاشتراك والفوترة', `<div class="p3-stack">${body}</div>`, {
      cls: 'ngm-dlg',
      footer: NX.btn('إغلاق', { kind: 'text', onclick: "NX.closeDialog('p3SubDlg')" }),
    });
    bindSubDlgClose();
  }

  async function subSubmit() {
    const ownerUid = uid();
    if (!ownerUid || SUB.submitting || SUB.compressing || !online()) return;
    if (SUB.loadedUid && SUB.loadedUid !== ownerUid) { ensureAccountIsolated(ownerUid); return; }
    const seq = openSeq;
    const { hasPending, hasProof, blocked } = computePayGuards();
    if (blocked) { SUB.err = 'هذا الحساب غير متاح لتقديم طلب تجديد.'; return paintSubscriptionDlg(); }
    if (hasPending) { SUB.err = 'لديك طلب تجديد قيد المراجعة بالفعل.'; return paintSubscriptionDlg(); }
    if (!hasProof) { SUB.err = 'أدخل رقم مرجع التحويل أو أرفق صورة الإيصال أولًا.'; return paintSubscriptionDlg(); }

    SUB.err = '';
    SUB.submitting = true;
    savePendingIntent();
    paintSubscriptionDlg();

    try {
      let receiptPath = SUB.form.receiptPath || null;
      if (!receiptPath && SUB.receiptMeta?.file) {
        const chk = P3.validateReceiptFile(SUB.receiptMeta.file);
        if (!chk.ok) throw new Error(chk.error);
        // Live server requires {lower(uid)}/{lower(idempotency_key)}/receipt.{ext}
        receiptPath = P3.buildReceiptStoragePath(ownerUid, SUB.form.idempotencyKey, chk.mime);
        const up = await db.storage.from('subscription-receipts').upload(receiptPath, SUB.receiptMeta.file, {
          contentType: chk.mime,
          upsert: false,
        });
        if (!guardOk(ownerUid, seq, openSeq, false)) { SUB.submitting = false; return; }
        if (up.error && !/already exists|duplicate/i.test(String(up.error.message || ''))) {
          throw up.error;
        }
        SUB.form.receiptPath = receiptPath;
        savePendingIntent();
      }

      const args = P3.buildSubmitRequestArgs({
        months: SUB.form.months,
        referenceCode: SUB.form.referenceCode,
        receiptObjectPath: receiptPath,
        note: SUB.form.note,
        idempotencyKey: SUB.form.idempotencyKey,
        paymentMethodId: SUB.form.paymentMethodId || null,
        senderInfo: SUB.form.senderInfo,
      });
      const r = await db.rpc('sub_v2_submit_request', args);
      if (uid() !== ownerUid) { SUB.submitting = false; return; }
      if (r.error) throw r.error;

      const submittedId = r.data?.id || '';
      clearPendingIntent(ownerUid);
      if (!guardOk(ownerUid, seq, openSeq, true)) { SUB.submitting = false; return; }
      revokeReceiptPreview();
      SUB.form.referenceCode = '';
      SUB.form.note = '';
      SUB.form.receiptPath = null;
      SUB.form.idempotencyKey = makeUuid();

      if (receiptPath && submittedId) {
        try {
          await invokeReceiptFn({ action: 'verify', request_id: submittedId });
          if (!guardOk(ownerUid, seq, openSeq, true)) { SUB.submitting = false; return; }
          say('تم إرسال طلب التجديد والتحقق من الإيصال بنجاح');
        } catch (_vErr) {
          if (!guardOk(ownerUid, seq, openSeq, true)) { SUB.submitting = false; return; }
          say('تم إرسال الطلب، وسيُفحص الإيصال تلقائيًا عند المراجعة');
        }
      } else {
        say('تم إرسال طلب التجديد بنجاح');
      }

      SUB.submitting = false;
      return openSubscriptionDialog('history');
    } catch (e) {
      if (uid() !== ownerUid) { SUB.submitting = false; return; }
      const msg = String(e?.message || e || '').toUpperCase();
      if (msg.includes('PENDING_ALREADY_EXISTS') || msg.includes('ACCOUNT_EXEMPT')) {
        clearPendingIntent(ownerUid);
      }
      SUB.submitting = false;
      if (!guardOk(ownerUid, seq, openSeq, true)) return;
      SUB.err = friendlyErr(e);
      paintSubscriptionDlg();
    }
  }

  /* ---- Styled Owner Admin Modals (Zero window.prompt) ---- */
  function openApproveModal(item) {
    if (!item?.id) return;
    const expectedMinor = Math.max(0, Math.trunc(Number(item.amount_minor) || 0));
    const majorInit = expectedMinor > 0
      ? (expectedMinor % 100 === 0 ? String(expectedMinor / 100) : (expectedMinor / 100).toFixed(2))
      : '';
    approveModal = {
      item,
      expectedMinor,
      currency: item.currency || 'ILS',
      verifiedRef: String(item.reference_code || ''),
      receivedAmount: majorInit,
      note: '',
      idemKey: makeUuid(),
      saving: false,
      err: '',
    };
    paintApproveModal();
  }

  function approveValidationState() {
    if (!approveModal) return { valid: false, receivedMinor: null, mismatch: false };
    const refOk = String(approveModal.verifiedRef || '').trim().length > 0;
    const receivedMinor = P3.parseMajorToMinor(approveModal.receivedAmount);
    const mismatch = receivedMinor != null && approveModal.expectedMinor > 0 && receivedMinor !== approveModal.expectedMinor;
    return { valid: refOk && receivedMinor != null && !mismatch, receivedMinor, mismatch };
  }

  function syncApproveModalUi() {
    const v = approveValidationState();
    const btn = document.getElementById('p3AppConfirmBtn');
    const warn = document.getElementById('p3AppMismatch');
    if (btn) btn.disabled = approveModal.saving || !v.valid;
    if (warn) {
      warn.hidden = !v.mismatch;
      if (v.mismatch) {
        warn.textContent = `تنبيه: المبلغ المدخل (${P3.formatMoneyMinor(v.receivedMinor, approveModal.currency)}) لا يطابق قيمة الطلب (${P3.formatMoneyMinor(approveModal.expectedMinor, approveModal.currency)}).`;
      }
    }
  }

  function paintApproveModal() {
    if (!approveModal) return;
    const it = approveModal.item;
    const needsVerify = Boolean(it.receipt_object_path) && !it.receipt_purged_at && !it.receipt_verified;
    const v = approveValidationState();
    const body = `<div class="p3-stack">
      <div class="p3-method">
        <b>${h(it.requester_name || it.account_id)}${it.requester_role_label ? ` (${h(it.requester_role_label)})` : ''}</b>
        <small class="p3-note">${h(it.months)} شهر · المطلوب: <b>${h(P3.formatMoneyMinor(approveModal.expectedMinor, approveModal.currency))}</b></small>
      </div>
      ${needsVerify ? NX.notice('تنبيه: لم يُفحص الإيصال بعد. اضغط «فحص الإيصال» من قائمة الطلبات قبل الاعتماد.', 'warning') : ''}
      <div class="p3-field"><label for="p3AppRef">رقم المرجع المؤكد</label><input id="p3AppRef" value="${h(approveModal.verifiedRef)}" oninput="HalaqatiP3UI.appField('verifiedRef',this.value)"></div>
      <div class="p3-field">
        <label for="p3AppAmt">المبلغ المستلم (${h(approveModal.currency)})</label>
        <input id="p3AppAmt" dir="ltr" inputmode="decimal" value="${h(approveModal.receivedAmount)}" oninput="HalaqatiP3UI.appField('receivedAmount',this.value)">
        <small id="p3AppMismatch" class="p3-note p3-mismatch" ${v.mismatch ? '' : 'hidden'}>${v.mismatch ? `تنبيه: المبلغ المدخل (${h(P3.formatMoneyMinor(v.receivedMinor, approveModal.currency))}) لا يطابق قيمة الطلب (${h(P3.formatMoneyMinor(approveModal.expectedMinor, approveModal.currency))}).` : ''}</small>
      </div>
      <div class="p3-field"><label for="p3AppNote">ملاحظة إدارية (اختياري)</label><textarea id="p3AppNote" rows="2" oninput="HalaqatiP3UI.appField('note',this.value)">${h(approveModal.note)}</textarea></div>
      ${approveModal.err ? NX.notice(h(approveModal.err), 'danger') : ''}
    </div>`;
    NX.dialog('p3ApproveDlg', 'اعتماد طلب التجديد', body, {
      cls: 'ngm-dlg',
      footer: `${NX.btn('إلغاء', { kind: 'text', disabled: approveModal.saving, onclick: "NX.closeDialog('p3ApproveDlg')" })}
        <button id="p3AppConfirmBtn" type="button" class="nx-btn nx-filled" ${(approveModal.saving || !v.valid) ? 'disabled' : ''} onclick="HalaqatiP3UI.submitApprove()">${approveModal.saving ? 'جارٍ الاعتماد…' : 'تأكيد الاعتماد'}</button>`,
    });
  }

  async function submitApprove() {
    const ownerUid = uid();
    if (!ownerUid || !approveModal || approveModal.saving) return;
    const seq = openSeq;
    const v = approveValidationState();
    if (!v.valid) return;
    approveModal.saving = true;
    approveModal.err = '';
    paintApproveModal();
    try {
      const args = P3.buildApproveRequestArgs({
        requestId: approveModal.item.id,
        verifiedRef: approveModal.verifiedRef,
        receivedMinor: v.receivedMinor,
        note: approveModal.note,
        idempotencyKey: approveModal.idemKey,
      });
      const r = await db.rpc('sub_v2_approve_request', args);
      if (!guardOk(ownerUid, seq, openSeq, true)) return;
      if (r.error) throw r.error;
      NX.closeDialog('p3ApproveDlg');
      approveModal = null;
      say('تم اعتماد الطلب وتفعيل الاشتراك');
      loadAdminData();
    } catch (e) {
      if (!guardOk(ownerUid, seq, openSeq, true) || !approveModal) return;
      approveModal.err = friendlyErr(e);
      approveModal.saving = false;
      paintApproveModal();
    }
  }

  function openRejectModal(item) {
    if (!item?.id) return;
    rejectModal = { item, reason: '', idemKey: makeUuid(), saving: false, err: '' };
    paintRejectModal();
  }

  function syncRejectModalUi() {
    if (!rejectModal) return;
    const len = String(rejectModal.reason || '').trim().length;
    const ok = len >= 3 && len <= 500;
    const btn = document.getElementById('p3RejConfirmBtn');
    const cnt = document.getElementById('p3RejCount');
    if (btn) btn.disabled = rejectModal.saving || !ok;
    if (cnt) {
      cnt.textContent = `${len} / 500 حرف (الحد الأدنى 3)`;
      cnt.className = `p3-char-count ${ok ? '' : 'is-err'}`;
    }
  }

  function paintRejectModal() {
    if (!rejectModal) return;
    const it = rejectModal.item;
    const len = String(rejectModal.reason || '').trim().length;
    const ok = len >= 3 && len <= 500;
    const body = `<div class="p3-stack">
      <div class="p3-method">
        <b>${h(it.requester_name || it.account_id)}</b>
        <small class="p3-note">${h(it.months)} شهر · ${h(P3.formatMoneyMinor(it.amount_minor, it.currency))}${it.reference_code ? ` · مرجع: ${h(it.reference_code)}` : ''}</small>
      </div>
      <div class="p3-field">
        <label for="p3RejReason">سبب رفض الطلب</label>
        <textarea id="p3RejReason" rows="3" maxlength="500" placeholder="مثال: صورة الإيصال غير واضحة أو المرجع غير مطابق" oninput="HalaqatiP3UI.rejField(this.value)">${h(rejectModal.reason)}</textarea>
        <small id="p3RejCount" class="p3-char-count ${ok ? '' : 'is-err'}">${len} / 500 حرف (الحد الأدنى 3)</small>
      </div>
      ${rejectModal.err ? NX.notice(h(rejectModal.err), 'danger') : ''}
    </div>`;
    NX.dialog('p3RejectDlg', 'رفض طلب التجديد', body, {
      cls: 'ngm-dlg',
      footer: `${NX.btn('إلغاء', { kind: 'text', disabled: rejectModal.saving, onclick: "NX.closeDialog('p3RejectDlg')" })}
        <button id="p3RejConfirmBtn" type="button" class="nx-btn nx-danger" ${(rejectModal.saving || !ok) ? 'disabled' : ''} onclick="HalaqatiP3UI.submitReject()">${rejectModal.saving ? 'جارٍ الرفض…' : 'تأكيد الرفض'}</button>`,
    });
  }

  async function submitReject() {
    const ownerUid = uid();
    if (!ownerUid || !rejectModal || rejectModal.saving) return;
    const seq = openSeq;
    const len = String(rejectModal.reason || '').trim().length;
    if (len < 3 || len > 500) return;
    rejectModal.saving = true;
    rejectModal.err = '';
    paintRejectModal();
    try {
      const args = P3.buildRejectRequestArgs({
        requestId: rejectModal.item.id,
        reason: rejectModal.reason,
        idempotencyKey: rejectModal.idemKey,
      });
      const r = await db.rpc('sub_v2_reject_request', args);
      if (!guardOk(ownerUid, seq, openSeq, true)) return;
      if (r.error) throw r.error;
      NX.closeDialog('p3RejectDlg');
      rejectModal = null;
      say('تم رفض الطلب');
      loadAdminData();
    } catch (e) {
      if (!guardOk(ownerUid, seq, openSeq, true) || !rejectModal) return;
      rejectModal.err = friendlyErr(e);
      rejectModal.saving = false;
      paintRejectModal();
    }
  }

  function openGrantExModal(target) {
    if (!target?.id) return;
    grantExModal = {
      target,
      scope: SUB.exScope,
      reason: P3.EXEMPTION_REASON_PRESETS[0] || '',
      expiresDate: '',
      idemKey: makeUuid(),
      saving: false,
      err: '',
    };
    paintGrantExModal();
  }

  function parseExpiryIso(dateStr) {
    const s = String(dateStr || '').trim();
    if (!s) return { ok: true, iso: null };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return { ok: false, iso: null };
    const d = new Date(`${s}T23:59:59Z`);
    if (Number.isNaN(d.getTime()) || d.getTime() <= Date.now()) return { ok: false, iso: null };
    return { ok: true, iso: d.toISOString() };
  }

  function syncGrantExUi() {
    if (!grantExModal) return;
    const reasonOk = String(grantExModal.reason || '').trim().length > 0;
    const expOk = parseExpiryIso(grantExModal.expiresDate).ok;
    const btn = document.getElementById('p3GrConfirmBtn');
    if (btn) btn.disabled = grantExModal.saving || !reasonOk || !expOk;
    const expHint = document.getElementById('p3GrExpHint');
    if (expHint) expHint.hidden = expOk;
  }

  function paintGrantExModal() {
    if (!grantExModal) return;
    const reasonOk = String(grantExModal.reason || '').trim().length > 0;
    const expOk = parseExpiryIso(grantExModal.expiresDate).ok;
    const body = `<div class="p3-stack">
      <div class="p3-method">
        <div class="p3-method-head"><b>${h(grantExModal.target.label || grantExModal.target.id)}</b>${NX.pill(h(scopeLabelAr(grantExModal.scope)), 'info')}</div>
        ${grantExModal.target.subtitle ? `<small class="p3-note">${h(grantExModal.target.subtitle)}</small>` : ''}
      </div>
      <div class="p3-chips-row" role="group" aria-label="أسباب جاهزة">
        ${P3.EXEMPTION_REASON_PRESETS.map((preset, idx) =>
          `<button type="button" class="p3-chip" aria-pressed="${grantExModal.reason === preset}" onclick="HalaqatiP3UI.grPreset(${idx})">${h(preset)}</button>`
        ).join('')}
      </div>
      <div class="p3-field"><label for="p3GrReason">سبب الإعفاء</label><input id="p3GrReason" value="${h(grantExModal.reason)}" oninput="HalaqatiP3UI.grField('reason',this.value)"></div>
      <div class="p3-field">
        <label for="p3GrExp">تاريخ انتهاء الإعفاء (اختياري — اتركه فارغًا لإعفاء دائم)</label>
        <input id="p3GrExp" type="date" dir="ltr" value="${h(grantExModal.expiresDate)}" oninput="HalaqatiP3UI.grField('expiresDate',this.value)">
        <small id="p3GrExpHint" class="p3-note p3-mismatch" ${expOk ? 'hidden' : ''}>يجب اختيار تاريخ مستقبلي صالح.</small>
      </div>
      ${grantExModal.err ? NX.notice(h(grantExModal.err), 'danger') : ''}
    </div>`;
    NX.dialog('p3GrantExDlg', 'منح إعفاء من الرسوم', body, {
      cls: 'ngm-dlg',
      footer: `${NX.btn('إلغاء', { kind: 'text', disabled: grantExModal.saving, onclick: "NX.closeDialog('p3GrantExDlg')" })}
        <button id="p3GrConfirmBtn" type="button" class="nx-btn nx-filled" ${(grantExModal.saving || !reasonOk || !expOk) ? 'disabled' : ''} onclick="HalaqatiP3UI.submitGrantEx()">${grantExModal.saving ? 'جارٍ المنح…' : 'تأكيد منح الإعفاء'}</button>`,
    });
  }

  async function submitGrantEx() {
    const ownerUid = uid();
    if (!ownerUid || !grantExModal || grantExModal.saving) return;
    const seq = openSeq;
    const exp = parseExpiryIso(grantExModal.expiresDate);
    if (!String(grantExModal.reason || '').trim() || !exp.ok) return;
    grantExModal.saving = true;
    grantExModal.err = '';
    paintGrantExModal();
    try {
      const args = P3.buildGrantExemptionArgs({
        scope: grantExModal.scope,
        targetId: grantExModal.target.id,
        reason: grantExModal.reason,
        expiresAtIso: exp.iso,
        idempotencyKey: grantExModal.idemKey,
      });
      const r = await db.rpc('grant_exemption', args);
      if (!guardOk(ownerUid, seq, openSeq, true)) return;
      if (r.error) throw r.error;
      NX.closeDialog('p3GrantExDlg');
      grantExModal = null;
      say('تم منح الإعفاء بنجاح');
      SUB.exTargets = [];
      loadAdminData();
    } catch (e) {
      if (!guardOk(ownerUid, seq, openSeq, true) || !grantExModal) return;
      grantExModal.err = friendlyErr(e);
      grantExModal.saving = false;
      paintGrantExModal();
    }
  }

  async function exSearch() {
    const ownerUid = uid();
    if (!ownerUid || SUB.loadedUid !== ownerUid || !SUB.isOwner || !online()) return;
    const seq = ++exSearchSeq;
    try {
      const r = await db.rpc('sub_v2_search_exemption_targets', { p_scope: SUB.exScope, p_query: SUB.exQuery.trim() });
      if (!guardOk(ownerUid, seq, exSearchSeq, true)) return;
      if (r.error) throw r.error;
      SUB.exTargets = Array.isArray(r.data) ? r.data : [];
      paintSubscriptionDlg();
    } catch (e) {
      if (!guardOk(ownerUid, seq, exSearchSeq, true)) return;
      SUB.err = friendlyErr(e);
      paintSubscriptionDlg();
    }
  }

  function revokeEx(exemptionId) {
    const ownerUid = uid();
    if (!ownerUid || SUB.loadedUid !== ownerUid || !SUB.isOwner) return;
    NX.confirm('إلغاء الإعفاء', 'هل أنت متأكد من إلغاء هذا الإعفاء؟', 'إلغاء الإعفاء', async () => {
      if (uid() !== ownerUid) return;
      const seq = openSeq;
      try {
        const args = P3.buildRevokeExemptionArgs({ exemptionId, reason: 'إلغاء إداري', idempotencyKey: makeUuid() });
        const r = await db.rpc('revoke_exemption', args);
        if (!guardOk(ownerUid, seq, openSeq, true)) return;
        if (r.error) throw r.error;
        say('أُلغي الإعفاء');
        loadAdminData();
      } catch (e) {
        if (!guardOk(ownerUid, seq, openSeq, true)) return;
        SUB.err = friendlyErr(e);
        paintSubscriptionDlg();
      }
    }, { danger: true });
  }

  async function saveWa() {
    const ownerUid = uid();
    if (!ownerUid || SUB.loadedUid !== ownerUid || !SUB.isOwner) return;
    const seq = openSeq;
    try {
      const r = await db.rpc('sub_v2_set_support_whatsapp', { p_whatsapp: SUB.supportWa.trim() || null });
      if (!guardOk(ownerUid, seq, openSeq, true)) return;
      if (r.error) throw r.error;
      say('تم حفظ رقم واتساب الدعم');
    } catch (e) {
      if (!guardOk(ownerUid, seq, openSeq, true)) return;
      SUB.err = friendlyErr(e);
      paintSubscriptionDlg();
    }
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && lensDlg && lensDlg.open) {
      e.preventDefault();
      e.stopPropagation();
      closeWordLens(true);
    }
  });

  // Periodic lightweight check for header badge after login (refreshes when stale > 60s)
  setInterval(() => refreshBadgeStatus(false), 15000);
  if (document.readyState === 'complete') setTimeout(() => refreshBadgeStatus(false), 1200);
  else window.addEventListener('load', () => setTimeout(() => refreshBadgeStatus(false), 1200));

  window.HalaqatiP3UI = {
    openWordLens,
    closeWordLens,
    openSubscriptionDialog,
    refreshBadgeStatus,
    invokeReceiptFn,
    previewReceipt,
    previewReceiptIdx(i) { const it = SUB.pending[i]; if (it) previewReceipt(it.id, `إيصال: ${it.requester_name || ''}`); },
    verifyReqIdx(i) { const it = SUB.pending[i]; if (it) verifyPendingReceipt(it.id); },
    subTab(t) {
      if (ensureAccountIsolated()) { openSubscriptionDialog(t); return; }
      SUB.tab = t; SUB.err = ''; paintSubscriptionDlg(); if (t === 'admin') loadAdminData();
    },
    adminTab(t) {
      if (ensureAccountIsolated()) { openSubscriptionDialog('admin'); return; }
      SUB.adminTab = t; SUB.err = ''; loadAdminData();
    },
    subPickMonths(m) { SUB.form.months = Number(m); resetIntentOnEdit(); paintSubscriptionDlg(); },
    subPickMethodIdx(i) {
      const m = (SUB.config?.payment_methods || [])[i];
      if (!m) return;
      SUB.form.paymentMethodId = m.id || '';
      resetIntentOnEdit();
      paintSubscriptionDlg();
    },
    copyMethodIdx(i) {
      const m = (SUB.config?.payment_methods || [])[i];
      if (m?.account_value) copyText(String(m.account_value));
    },
    copyAmount(months = SUB.form.months) {
      const q = currentQuoteForMonths(months);
      if (!q) return;
      const numeric = formatPriceCopyValue(q);
      const display = P3.formatMoneyMinor(q.amount_minor, q.currency);
      if (numeric) copyText(numeric, `تم نسخ المبلغ: ${display}`);
    },
    subField(k, v) { SUB.form[k] = v; resetIntentOnEdit(); syncPaySubmitBtn(); },
    subFile: handleReceiptFileChange,
    clearReceipt: clearReceiptFile,
    subSubmit,
    loadMoreHistory,
    loadMorePending: loadMoreAdminPending,
    loadMoreExemptions: loadMoreAdminExemptions,
    approveReqIdx(i) { const it = SUB.pending[i]; if (it) openApproveModal(it); },
    appField(k, v) { if (!approveModal) return; approveModal[k] = v; syncApproveModalUi(); },
    submitApprove,
    rejectReqIdx(i) { const it = SUB.pending[i]; if (it) openRejectModal(it); },
    rejField(v) { if (!rejectModal) return; rejectModal.reason = v; syncRejectModalUi(); },
    submitReject,
    editMethodIdx(i) { const m = SUB.adminMethods[i]; if (m && window.HalaqatiP5UI?.openPaymentMethodEditor) window.HalaqatiP5UI.openPaymentMethodEditor(m); },
    exScope(v) { SUB.exScope = v; SUB.exTargets = []; },
    exQuery(v) { SUB.exQuery = v; },
    exFilterScope(v) {
      if (ensureAccountIsolated()) { openSubscriptionDialog('admin'); return; }
      SUB.exFilterScope = v; SUB.exemptionsCursor = null; loadAdminData();
    },
    exFilterText(v) { SUB.exFilterText = v; paintSubscriptionDlg(); },
    exSearch,
    grantExIdx(i) { const t = SUB.exTargets[i]; if (t) openGrantExModal(t); },
    grPreset(i) {
      if (!grantExModal) return;
      grantExModal.reason = P3.EXEMPTION_REASON_PRESETS[i] || '';
      paintGrantExModal();
    },
    grField(k, v) { if (!grantExModal) return; grantExModal[k] = v; syncGrantExUi(); },
    submitGrantEx,
    revokeEx,
    subWa(v) { SUB.supportWa = v; },
    saveWa,
    copy: copyText,
  };
})();
