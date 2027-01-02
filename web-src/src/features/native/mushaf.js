/* Halaqati interactive mushaf v2: a full 15-line page with marking tools (tap a word, drag to highlight, eraser, undo/redo).
 * The component owns only its DOM. Marks and history live in the HalaqatiMushafState session the caller keeps; mark deltas are reported through
 * opts.onMark({mist, prompt}) and the caller turns them into the recitation counters. No storage, no Supabase, no Quran text typed in this repo.
 * opts: { session, loader?, getRange():range|null, getCounters():{mistakes,prompts}, getV6():{safety,label}|null (the official score), onMark(delta) } */
(function (root) {
  'use strict';

  var S = root.HalaqatiMushafState;
  var DKX = root.HalaqatiDk || null; // DigitalKhatt engine (primary viewer); the QCF page below stays as the automatic fallback
  if (!S) return;
  var H = function (v) { return S.escapeHtml(v); };
  var sharedLoader = S.createPageLoader(), fontLoader = S.createFontLoader(), basmalaCache = null;
    var KINDS = [['word', 'كلمة'], ['harakah', 'حركة'], ['ayah_start', 'بداية آية']];
  var ICONS = {
    tap: 'M9 11.24V7.5a2.5 2.5 0 0 1 5 0v3.74c1.21-.81 2-2.18 2-3.74C16 5.01 13.99 3 11.5 3S7 5.01 7 7.5c0 1.56.79 2.93 2 3.74zm9.84 4.63-4.54-2.26a1 1 0 0 0-.44-.1h-.67V7.5a1.5 1.5 0 0 0-3 0v10.74l-3.43-.72c-.08-.01-.15-.03-.24-.03-.31 0-.59.13-.79.33l-.79.8 4.94 4.94c.27.27.65.44 1.06.44h6.79c.75 0 1.33-.55 1.44-1.28l.75-5.27c.01-.07.02-.14.02-.2 0-.62-.38-1.16-.91-1.38z',
    highlight: 'M6 14l3 3v5h6v-5l3-3V9H6zm5-12h2v3h-2zM3.5 5.88l1.41-1.41 2.12 2.12L5.62 8zm13.46.71 2.12-2.12 1.41 1.41L18.38 8z',
    erase: 'M16.24 3.56l4.95 4.94c.78.79.78 2.05 0 2.84L12 20.53a4.008 4.008 0 0 1-5.66 0L2.81 17c-.78-.79-.78-2.05 0-2.84l10.6-10.6c.79-.78 2.05-.78 2.83 0zM4.22 15.58l3.54 3.53c.78.79 2.04.79 2.83 0l3.53-3.53-4.95-4.95-4.95 4.95z',
    undo: 'M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z'
  };
  var icon = function (name, flip) { return '<svg viewBox="0 0 24 24" aria-hidden="true"' + (flip ? ' style="transform:scaleX(-1)"' : '') + '><path d="' + ICONS[name] + '"/></svg>'; };
  function digits(n) { return String(n == null ? '' : n).replace(/\d/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[+d]; }); }

  function mount(container, opts) {
    if (!container || !opts || !opts.session) return null;
    var session = opts.session, loader = opts.loader || sharedLoader;
    var ui = { tool: 'tap', type: 'mistake', data: null, lines: null, loading: false, error: null, token: 0, drag: null, pressTimer: 0, outsideTimer: 0, focusId: null, dead: false, raf: 0, engine: 'qcf', dkOff: false };
    var tilawahPast = [], tilawahFuture = [], outsideAt = 0, MAX_TW_UNDO = 50, MAJOR_CATS = ['word', 'letter', 'harakah'], LONG_PRESS_MS = 320;

    container.innerHTML =
      '<div class="hm-mushaf-root" dir="rtl">' +
        '<div class="hm-nav" role="toolbar" aria-label="تنقل المصحف">' +
          '<button type="button" class="hm-pagebtn hm-icon" data-act="close" aria-label="إغلاق المصحف"><span aria-hidden="true">✕</span></button>' +
          '<button type="button" class="hm-pagebtn hm-icon" data-act="bookmark" aria-pressed="false" aria-label="إضافة علامة مرجعية" hidden><span aria-hidden="true">☆</span></button>' +
          '<span class="hm-grow"></span>' +
          '<button type="button" class="hm-pagebtn hm-icon" data-act="prev" aria-label="الصفحة السابقة"><span aria-hidden="true">›</span></button>' +
          '<button type="button" class="hm-pagebtn hm-counter" data-act="jumpdlg" aria-haspopup="dialog" aria-label="الانتقال إلى صفحة أو سورة أو جزء"><b data-pagecount>١</b><span>/ ٦٠٤</span></button>' +
          '<button type="button" class="hm-pagebtn hm-icon" data-act="next" aria-label="الصفحة التالية"><span aria-hidden="true">‹</span></button>' +
          '<span class="hm-grow"></span>' +
          '<button type="button" class="hm-pagebtn hm-jump" data-act="range" hidden>إلى المقرر</button>' +
        '</div>' +
        '<div class="hm-score" data-score></div>' +
        '<div class="hm-pagewrap"><div class="hm-page" role="group" aria-label="صفحة المصحف">' +
          '<div class="hm-page-head"><span data-surah></span><span class="hm-inrange" data-inrange></span><span data-juz></span></div>' +
          '<div class="hm-lines" data-lines></div>' +
          '<button type="button" class="hm-pagebtn hm-zoomreset" data-act="zoomreset" hidden>إعادة الحجم</button>' +
          '<div class="hm-page-foot" data-foot></div>' +
        '</div></div>' +
        '<div class="hm-credit" data-credit>خطوط المصحف: مجمع الملك فهد لطباعة المصحف الشريف · عبر Quran Foundation</div>' +
        '<div class="hm-bottom">' +
        '<div class="hm-types" role="group" aria-label="نوع العلامة">' +
          '<button type="button" class="hm-type is-mistake" data-type="mistake" aria-pressed="true"><span class="hm-swatch" aria-hidden="true"></span><span>خطأ</span><b data-count="mistakes">٠</b></button>' +
          '<button type="button" class="hm-type is-prompt" data-type="prompt" aria-pressed="false"><span class="hm-swatch" aria-hidden="true"></span><span>تلقين</span><b data-count="prompts">٠</b></button>' +
        '</div>' +
        '<div class="hm-dock" role="toolbar" aria-label="أدوات التعليم">' +
          '<button type="button" class="hm-tool" data-tool="tap" aria-pressed="true" title="لمس كلمة (T)">' + icon('tap') + '<span>لمس</span></button>' +
          '<button type="button" class="hm-tool" data-tool="highlight" aria-pressed="false" title="تظليل بالسحب (H)">' + icon('highlight') + '<span>تظليل</span></button>' +
          '<button type="button" class="hm-tool" data-tool="erase" aria-pressed="false" title="ممحاة (E)">' + icon('erase') + '<span>ممحاة</span></button>' +
          '<button type="button" class="hm-tool" data-act="undo" title="تراجع (Ctrl+Z)" aria-label="تراجع">' + icon('undo') + '</button>' +
          '<button type="button" class="hm-tool" data-act="redo" title="إعادة (Ctrl+Shift+Z)" aria-label="إعادة">' + icon('undo', true) + '</button>' +
        '</div>' +
        '</div>' +
        '<div class="hm-live" aria-live="polite" data-live></div>' +
      '</div>';

    var $ = function (sel) { return container.querySelector(sel); };
    if (opts.tilawah) {
      $('.hm-mushaf-root').classList.add('is-tilawah');
      var types = $('.hm-types'); types.hidden = true;
      var chips = document.createElement('div');
      chips.className = 'hm-tw-cats';
      chips.setAttribute('role', 'group');
      chips.setAttribute('aria-label', 'تصنيفات أخطاء التلاوة الرئيسية');
      MAJOR_CATS.forEach(function (cat) {
        if (!Object.hasOwn(opts.tilawah.categories, cat)) return;
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'hm-tw-chip is-' + cat;
        b.setAttribute('data-tw-cat', cat);
        b.setAttribute('aria-pressed', 'false');
        b.innerHTML = '<span class="hm-tw-dot" aria-hidden="true"></span><span data-tw-label="' + cat + '">' + H(opts.tilawah.categories[cat]) + ' · ٠</span>';
        chips.appendChild(b);
      });
      var label = document.createElement('label');
      label.className = 'hm-tilawah-category';
      label.dataset.p2TilawahReady = '1';
      label.textContent = 'نوع علامة التلاوة ';
      var select = document.createElement('select');
      select.setAttribute('aria-label', 'نوع علامة التلاوة');
      Object.entries(opts.tilawah.categories).forEach(function (pair) {
        var o = document.createElement('option');
        o.value = pair[0];
        o.textContent = pair[1];
        select.appendChild(o);
      });
      label.appendChild(select);
      types.before(chips);
      types.before(label);
      ui.tilawahCategory = select.value;
      var selectTilawahCat = function (cat) {
        if (!cat || !Object.hasOwn(opts.tilawah.categories, cat)) return;
        ui.tilawahCategory = cat;
        if (select.value !== cat) select.value = cat;
        if (ui.tool === 'erase') setTool('tap');
        else updateHud();
      };
      select.addEventListener('change', function () { selectTilawahCat(select.value); });
      chips.addEventListener('click', function (e) {
        var b = e.target.closest('[data-tw-cat]');
        if (b) selectTilawahCat(b.getAttribute('data-tw-cat'));
      });
      var tapLbl = $('[data-tool="tap"] span'), hlLbl = $('[data-tool="highlight"] span'), erLbl = $('[data-tool="erase"] span');
      if (tapLbl) tapLbl.textContent = 'لمس';
      if (hlLbl) hlLbl.textContent = 'نطاق';
      if (erLbl) erLbl.textContent = 'محو';
      var hint = document.createElement('small');
      hint.className = 'hm-tw-hint';
      hint.textContent = 'المس لإضافة أو إزالة العلامة · مطولًا للتكرار والتفاصيل';
      $('.hm-bottom').appendChild(hint);
    }
    $('[data-act="close"]').hidden = !(typeof opts.onClose === 'function' || container.closest('dialog'));
    var linesEl = $('[data-lines]'), pageEl = $('.hm-page'), liveEl = $('[data-live]'), countEl = $('[data-pagecount]'), creditEl = $('[data-credit]');

    function curRange() { try { return (opts.getRange && opts.getRange()) || null; } catch (_e) { return null; } }
    function rangeStartPage() { var r = curRange(); if (!r) return null; if (r.startSurah) return S.resolvePageForAyah(r.startSurah, r.startAyah || 1); return r.startPage ? S.clampPage(Math.min(+r.startPage, +(r.endPage || r.startPage))) : null; }
    function wordAllowed(id, page) {
      var r = curRange();
      if (!r) return true;
      var parsed = S.parseWordId(id);
      if (!parsed) return false;
      var useRange = r.startSurah || (r.selectedSurahs && r.selectedSurahs.length) ? r : Object.assign({}, r, { page: page || session.getState().page });
      return S.isAyahInRange(parsed.surah, parsed.ayah, useRange);
    }
    function showOutsideMsg() {
      var now = Date.now();
      if (now - outsideAt < 1400) return;
      outsideAt = now;
      var msg = opts.tilawah ? 'اختر كلمة ضمن نطاق القراءة' : 'الموضع خارج المقرر';
      liveEl.textContent = msg;
      var scoreEl = $('[data-score]');
      if (scoreEl) {
        var note = scoreEl.querySelector('.hm-outside-msg');
        if (!note) {
          note = document.createElement('small');
          note.className = 'hm-outside-msg';
          note.setAttribute('role', 'status');
          scoreEl.appendChild(note);
        }
        note.textContent = msg;
        clearTimeout(ui.outsideTimer);
        ui.outsideTimer = setTimeout(function () { if (note && note.parentNode) note.remove(); }, 1800);
      }
    }
    function cloneRows(rows) {
      try { return JSON.parse(JSON.stringify(rows || [])); }
      catch (_e) { return (rows || []).map(function (m) { return m && typeof m === 'object' ? Object.assign({}, m) : m; }); }
    }
    function runTilawah(fn) {
      if (!opts.tilawah) return false;
      var before = cloneRows(opts.tilawah.rows());
      var ok = fn();
      if (ok) {
        var after = opts.tilawah.rows();
        if (JSON.stringify(before) !== JSON.stringify(after)) {
          tilawahPast.push(before);
          if (tilawahPast.length > MAX_TW_UNDO) tilawahPast.shift();
          tilawahFuture = [];
        }
      }
      return ok;
    }
    function tilawahCount(rows, cat) {
      var sum = 0;
      for (var i = 0; i < (rows || []).length; i++) {
        var m = rows[i];
        if (m && m.category === cat) sum += Number.isInteger(m.occurrences) && m.occurrences > 0 ? m.occurrences : 1;
      }
      return sum;
    }
    function counters() {
      var c = session.getCounts().total, ext = opts.getCounters ? opts.getCounters() : null;
      return ext ? { mistakes: ext.mistakes, prompts: ext.prompts, marked: c } : { mistakes: c.mistakes, prompts: c.prompts, marked: c };
    }

    // ---- hud: counts on the type buttons, score preview, undo/redo state, page number
    function updateHud() {
      var c = counters(), page = session.getState().page, start = rangeStartPage();
      container.querySelector('[data-count="mistakes"]').textContent = digits(c.mistakes);
      container.querySelector('[data-count="prompts"]').textContent = digits(c.prompts);
      container.querySelectorAll('[data-type]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-type') === ui.type)); });
      container.querySelectorAll('[data-tool]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-tool') === ui.tool)); });
      $('[data-act="undo"]').disabled = opts.tilawah ? (!tilawahPast.length || typeof opts.tilawah.setRows !== 'function') : !session.canUndo();
      $('[data-act="redo"]').disabled = opts.tilawah ? (!tilawahFuture.length || typeof opts.tilawah.setRows !== 'function') : !session.canRedo();
      $('[data-act="prev"]').disabled = page <= 1; $('[data-act="next"]').disabled = page >= 604;
      var jump = $('[data-act="range"]'); jump.hidden = !(start && start !== page);
      countEl.textContent = digits(page);
      if (J) { var bm = $('[data-act="bookmark"]'), on = marks.indexOf(page) >= 0; bm.setAttribute('aria-pressed', String(on)); bm.setAttribute('aria-label', on ? 'إزالة العلامة المرجعية' : 'إضافة علامة مرجعية'); bm.firstChild.textContent = on ? '★' : '☆'; }
      var v = opts.getV6 ? opts.getV6() : null, html;
      if (opts.tilawah) {
        var rows = opts.tilawah.rows();
        container.querySelectorAll('[data-tw-cat]').forEach(function (b) {
          var cat = b.getAttribute('data-tw-cat');
          b.setAttribute('aria-pressed', String(ui.tilawahCategory === cat && ui.tool !== 'erase'));
          var lbl = b.querySelector('[data-tw-label]');
          if (lbl) lbl.textContent = (opts.tilawah.categories[cat] || cat) + ' · ' + digits(tilawahCount(rows, cat));
        });
        $('[data-score]').textContent = 'علامات التلاوة: ' + digits(rows.length) + ' · المس لإضافة أو إزالة العلامة · مطولًا للتكرار والتفاصيل';
        return;
      }
      if (v) {
        var over = session.overLimitPages();
        html = '<span>التقدير: <b>' + digits(v.safety) + '٪ ' + H(v.label || '') + '</b></span>' +
          '<small>' + (v.pages ? 'محسوب على ' + digits(Math.round(v.pages * 100) / 100) + ' صفحة: ' + digits(c.mistakes) + ' أخطاء و' + digits(c.prompts) + ' تلقينات. ' : '') + 'الحد الأعلى للصفحة: خطأ (جملة) وتلقينان</small>' +
          (over.length ? '<small class="hm-over" role="status">تنبيه: ' + over.map(function (o) { return 'صفحة ' + digits(o.page) + ' فيها ' + digits(o.mistakes) + ' أخطاء و' + digits(o.prompts) + ' تلقينات'; }).join('، ') + ' (فوق الحد، فالنتيجة إعادة)</small>' : '');
      } else html = '<small>اختر المقرر أولاً ليظهر التقدير.</small>';
      $('[data-score]').innerHTML = html;
    }

    function undoRedo(kind) {
      if (opts.tilawah) {
        if (typeof opts.tilawah.setRows !== 'function') return;
        var src = kind === 'undo' ? tilawahPast : tilawahFuture;
        var dst = kind === 'undo' ? tilawahFuture : tilawahPast;
        var snap = src.pop(); if (!snap) return;
        dst.push(cloneRows(opts.tilawah.rows()));
        opts.tilawah.setRows(cloneRows(snap));
        paintMarks();
        liveEl.textContent = kind === 'undo' ? 'تراجع' : 'إعادة';
        return;
      }
      var r = kind === 'undo' ? session.undo() : session.redo(); if (!r) return;
      applyResult({ delta: r.delta, changed: 1 }, kind === 'undo' ? 'تراجع' : 'إعادة');
      if (r.page && r.page !== session.getState().page) { loadPage(r.page); liveEl.textContent += '. انتقلنا إلى صفحة ' + r.page; }
    }
    function announce(r, what) { if (r && r.changed) { var c = counters(); liveEl.textContent = what + '. أخطاء ' + c.mistakes + '، تلقين ' + c.prompts; } }
    function applyResult(r, what) {
      if (r && r.delta && (r.delta.mist || r.delta.prompt) && typeof opts.onMark === 'function') opts.onMark({ mist: r.delta.mist, prompt: r.delta.prompt });
      paintMarks(); announce(r, what);
    }

    // ---- page rendering
    function pageWords() { return ui.lines ? [].concat.apply([], ui.lines.map(function (l) { return l.words; })) : []; }
    function renderPage() {
      var st = session.getState(), surahId = ui.lines && pageWords()[0] ? pageWords()[0].surah : null, info = surahId ? S.getSurah(surahId) : null;
      $('[data-surah]').textContent = info ? 'سورة ' + info.name : '';
      $('[data-juz]').textContent = ui.data && ui.data.juz ? 'الجزء ' + digits(ui.data.juz) : (ui.engine === 'dk' && J ? 'الجزء ' + digits(J.juzOfPage(st.page, layoutObj())) : '');
      $('[data-foot]').textContent = digits(st.page);
      if (ui.engine === 'dk') creditEl.innerHTML = DK_CREDIT; else creditEl.textContent = QCF_CREDIT;
      if (ui.engine === 'dk' && dkc && dkc.active && !ui.loading && !ui.error) { ui.focusId = pageWords()[0] ? pageWords()[0].id : null; paintMarks(); return; }
      if (ui.loading) { linesEl.innerHTML = '<div class="hm-status" role="status" style="grid-row:1 / -1">جارٍ تحميل صفحة ' + H(digits(st.page)) + '…</div>'; return; }
      if (ui.error || !ui.lines) {
        linesEl.innerHTML = '<div class="hm-error" role="alert" style="grid-row:1 / -1"><p>تعذّر عرض صفحة ' + H(digits(st.page)) + '.</p><p>' + H(ui.error || 'تأكد من الاتصال بالإنترنت.') + ' يمكنك متابعة التسميع بالعدّادات اليدوية دون المصحف.</p><button type="button" class="hm-pagebtn" data-act="retry">إعادة المحاولة</button></div>';
        return;
      }
      linesEl.classList.remove('is-dk');
      var first = true, page = st.page, opening = S.isOpeningPage(page), shown = ui.lines;
      if (opening) shown = shown.filter(function (l) { return l.kind !== 'empty'; });
      linesEl.classList.toggle('is-opening', opening);
      linesEl.innerHTML = shown.map(function (l) {
        if (l.kind === 'banner') return '<div class="hm-line is-banner"><span class="hm-frame" role="img" aria-label="سورة ' + H((S.getSurah(l.surah) || {}).name || '') + '"><span class="hm-sname" aria-hidden="true">surah</span><span class="hm-sname" aria-hidden="true">' + H(String(l.surah).padStart(3, '0')) + '</span></span></div>';
        if (l.kind === 'basmala') return '<div class="hm-line is-basmala" role="img" aria-label="بسم الله الرحمن الرحيم" style="font-family:qcf-v2-p1">' + (basmalaCache || []).map(function (g) { return '<span aria-hidden="true">' + H(g) + '</span>'; }).join('') + '</div>';
        if (l.kind === 'empty') return '<div class="hm-line"></div>';
        return '<div class="hm-line' + (S.isCenteredLine(page, l.n) ? ' is-center' : '') + '">' + l.items.map(function (w) {
          var fam = 'style="font-family:qcf-v2-p' + (+w.fontPage || page) + '"';
          if (w.end) return '<span class="hm-end" aria-hidden="true" ' + fam + '>' + H(w.glyph) + '</span>';
          var tab = first ? 0 : -1; first = false;
          return '<span class="hm-word" lang="ar" role="button" tabindex="' + tab + '" aria-label="' + H(w.text) + '" data-wid="' + H(w.id) + '" ' + fam + '>' + H(w.glyph) + '</span>';
        }).join('') + '</div>';
      }).join('');
      ui.focusId = pageWords()[0] ? pageWords()[0].id : null;
      fit(); paintMarks();
    }

    // one size for the whole page (CSS); only a line wider than the text block is made smaller, by one ratio
    function fit() {
      if (ui.engine === 'dk') return;
      linesEl.querySelectorAll('.hm-line').forEach(function (row) {
        row.style.fontSize = '';
        if (!row.querySelector('.hm-word')) return;
        var natural = 0, gap = parseFloat(getComputedStyle(row).columnGap) || 0;
        for (var i = 0; i < row.children.length; i++) natural += row.children[i].getBoundingClientRect().width;
        natural += gap * Math.max(0, row.children.length - 1);
        var k = S.overflowScale(natural, row.getBoundingClientRect().width);
        if (k < 1) row.style.fontSize = 'calc(1em * ' + k + ')';
      });
    }

    function paintMarks() {
      var range = curRange(), page = session.getState().page, byId = {}, total = 0, inside = 0;
      pageWords().forEach(function (w) { byId[w.id] = w; });
      linesEl.querySelectorAll('.hm-word').forEach(function (el) {
        var id = el.getAttribute('data-wid'), w = byId[id];
        var allowed = wordAllowed(id, page);
        el.classList.toggle('is-outside', !!range && !allowed);
        if (range) { total++; if (allowed) inside++; }
        if (opts.tilawah) {
          var marks = opts.tilawah.rows().filter(function (x) { return x.word_id === id && x.page === page; });
          el.classList.remove('is-mistake', 'is-prompt', 'is-harakah', 'is-ayah-start');
          el.classList.toggle('is-tw-marked', marks.length > 0);
          el.classList.toggle('is-corrected', marks.length > 0 && marks.every(function (x) { return x.correction_state === 'corrected'; }));
          if (marks.length) {
            var seen = {}, segs = [];
            marks.forEach(function (x) {
              if (x.correction_state === 'corrected' || seen[x.category]) return;
              seen[x.category] = true;
              var maj = MAJOR_CATS.indexOf(x.category) >= 0;
              segs.push({ key: x.category, color: 'var(--tw-' + (maj ? x.category : 'minor') + ')', dashed: !maj });
            });
            if (marks.some(function (x) { return x.correction_state === 'corrected'; })) segs.push({ key: 'corrected', color: 'var(--tw-corrected)', dashed: false });
            var n = segs.length, wPct = (100 / n).toFixed(3);
            el.setAttribute('data-tw-bars', segs.map(function (s) { return s.key; }).join(','));
            el.style.backgroundImage = segs.map(function (s) {
              return s.dashed ? 'repeating-linear-gradient(to right,' + s.color + ' 0 5px,transparent 5px 8px)' : 'linear-gradient(' + s.color + ',' + s.color + ')';
            }).join(',');
            el.style.backgroundSize = segs.map(function () { return wPct + '% max(2.5px, 7%)'; }).join(',');
            el.style.backgroundPosition = segs.map(function (_s, i) { return (n > 1 ? (i * 100 / (n - 1)).toFixed(3) : '0') + '% 96%'; }).join(',');
            el.style.backgroundRepeat = segs.map(function () { return 'no-repeat'; }).join(',');
            el.setAttribute('aria-label', (w ? w.text : '') + ' — ' + marks.map(function (x) { return (opts.tilawah.categories[x.category] || x.category) + (x.correction_state === 'corrected' ? ' مصححة' : ''); }).join('، '));
          } else {
            el.removeAttribute('data-tw-bars');
            el.style.backgroundImage = ''; el.style.backgroundSize = ''; el.style.backgroundPosition = ''; el.style.backgroundRepeat = '';
            if (w) el.setAttribute('aria-label', w.text);
          }
          return;
        }
        var m = session.getMark(id);
        el.classList.toggle('is-mistake', !!m && m.type === 'mistake');
        el.classList.toggle('is-prompt', !!m && m.type === 'prompt');
        el.classList.toggle('is-harakah', !!m && m.kind === 'harakah');
        el.classList.toggle('is-ayah-start', !!m && m.kind === 'ayah_start');
        if (m) el.setAttribute('aria-label', (w ? w.text : '') + ' — ' + (m.type === 'mistake' ? 'خطأ' : 'تلقين') + (m.kind === 'harakah' ? ' في الحركة' : m.kind === 'ayah_start' ? ' في بداية الآية' : ''));
        else if (w) el.setAttribute('aria-label', w.text);
      });
      var chip = $('[data-inrange]'); if (chip) chip.textContent = !total || !inside ? '' : inside === total ? 'ضمن المقرر' : 'جزء من المقرر';
      updateHud();
    }

    // the glyph fonts (page font, surah names, page-1 font for the basmala) must be ready before the page is drawn
    function prepareGlyphs(data, p) {
      var fams = {}; (data.items || []).forEach(function (w) { fams[+w.fontPage || p] = 1; });
      var needsBasmala = S.isOpeningPage(p) ? false : S.buildPageLines(data).lines.some(function (l) { return l.kind === 'basmala'; });
      var jobs = Object.keys(fams).map(function (n) { return fontLoader.loadPageFont(+n); });
      jobs.push(fontLoader.loadSurahNames());
      if (needsBasmala || S.buildPageLines(data).lines.some(function (l) { return l.kind === 'basmala'; })) {
        jobs.push(fontLoader.loadPageFont(1));
        if (!basmalaCache) jobs.push(Promise.resolve(loader.loadPage(1)).then(function (r) {
          if (r && r.ok) basmalaCache = (r.data.words || []).filter(function (w) { return w.ayah_key === '1:1'; }).slice(0, 4).map(function (w) { return w.glyph; });
        }));
      }
      return Promise.all(jobs).then(function (r) {
        var bad = r.filter(function (x) { return x && x.ok === false && /qcf-v2-p/.test(x.family || ''); });
        if (bad.length) return 'تعذر تحميل خط الصفحة. تأكد من الاتصال بالإنترنت (تُحفظ الخطوط بعد أول تحميل).';
        return null;
      }).catch(function () { return 'تعذر تحميل خط الصفحة'; });
    }

    function loadQcf(p, token) {
      if (dkc) dkc.clear();
      ui.engine = 'qcf'; ui.loading = true; ui.error = null; renderPage(); updateHud();
      return Promise.resolve().then(function () { return loader.loadPage(p); }).catch(function () { return { ok: false, error: 'تعذر تحميل بيانات الصفحة' }; }).then(function (res) {
        if (ui.dead || token !== ui.token) return res;
        if (res && res.ok) {
          return prepareGlyphs(res.data, p).then(function (fe) {
            if (ui.dead || token !== ui.token) return res;
            ui.loading = false;
            if (fe) { ui.data = null; ui.lines = null; ui.error = fe; }
            else { ui.data = res.data; ui.lines = S.buildPageLines(res.data).lines; ui.error = null; loader.prefetchNext(p); }
            renderPage(); updateHud(); return res;
          });
        }
        else { ui.loading = false; ui.data = null; ui.lines = null; ui.error = (res && res.error) || 'تعذر تحميل بيانات الصفحة'; }
        renderPage(); updateHud();
        return res;
      });
    }

    function loadPage(n) {
      var prev = session.getState().page, token = ++ui.token, p = session.setPage(n), dir = p === prev ? 0 : (p > prev ? 1 : -1);
      closeKinds();
      if (!dkc || ui.dkOff || !DKX.enabled()) return loadQcf(p, token);
      if (!dkc.active) { ui.engine = 'dk'; ui.loading = true; ui.error = null; renderPage(); }
      updateHud();
      return DKX.pack.available().then(function (ok) {
        if (ui.dead || token !== ui.token) return null;
        if (!ok) { ui.dkOff = true; return loadQcf(p, token); }   // no pack in this deployment: the QCF mushaf works as before
        return dkc.show(p, { dir: dir, isStale: function () { return ui.dead || token !== ui.token; } }).then(function (shown) {
          if (ui.dead || token !== ui.token) return null;
          if (!shown) return loadQcf(p, token);                   // this page could not be served by the pack: QCF takes over for it
          ui.engine = 'dk'; ui.loading = false; ui.error = null; ui.data = null; renderPage(); updateHud();
          return { ok: true };
        });
      });
    }

    // ---- tools
    function wordEl(id) { return linesEl.querySelector('.hm-word[data-wid="' + id + '"]'); }
    function wordAt(x, y) { var el = document.elementFromPoint(x, y); return el && el.closest ? el.closest('.hm-word') : null; }
    function previewSpan(ids) { linesEl.querySelectorAll('.is-preview').forEach(function (e) { e.classList.remove('is-preview'); }); (ids || []).forEach(function (id) { var e = wordEl(id); if (e) e.classList.add('is-preview'); }); }
    function setTool(t) { ui.tool = t; linesEl.classList.toggle('is-drag', t !== 'tap'); updateHud(); }
    function setType(t) { ui.type = t; updateHud(); }
    var NAME = { mistake: 'خطأ', prompt: 'تلقين' };
    function changeTilawah(ids, erase) {
      if (runTilawah(function () { return opts.tilawah.change(ids, session.getState().page, ui.tilawahCategory, erase); })) {
        paintMarks();
        liveEl.textContent = erase ? 'مُسحت علامات التلاوة' : 'تم تسجيل علامة التلاوة';
      }
    }
    function toggleTilawah(id) {
      var page = session.getState().page, cat = ui.tilawahCategory;
      var fn = typeof opts.tilawah.toggle === 'function'
        ? function () { return opts.tilawah.toggle(id, page, cat); }
        : function () { return opts.tilawah.change([id], page, cat, false); };
      if (runTilawah(fn)) {
        paintMarks();
        liveEl.textContent = 'تم تحديث علامة التلاوة';
      }
    }
    function spanTilawah(ids) {
      var page = session.getState().page, cat = ui.tilawahCategory;
      var fn = typeof opts.tilawah.span === 'function'
        ? function () { return opts.tilawah.span(ids, page, cat); }
        : function () { return opts.tilawah.change(ids, page, cat, false); };
      if (runTilawah(fn)) {
        paintMarks();
        liveEl.textContent = 'تم تظليل ' + digits(ids.length) + ' كلمة';
      }
    }
    function actOnWord(id) {
      var page = session.getState().page;
      if (ui.tool !== 'erase' && !wordAllowed(id, page)) { showOutsideMsg(); return; }
      if (opts.tilawah) {
        if (ui.tool === 'erase') return changeTilawah([id], true);
        if (ui.tool === 'highlight') return spanTilawah([id]);
        return toggleTilawah(id);
      }
      if (ui.tool === 'erase') return applyResult(session.eraseWords([id]), 'مُسحت العلامة');
      if (ui.tool === 'highlight') return applyResult(session.markSpan([id], ui.type, { page: page }), 'تم وضع علامة ' + NAME[ui.type]);
      return applyResult(session.markWord(id, ui.type, { page: page }), 'تم تبديل علامة ' + NAME[ui.type]);
    }

    function closeKinds() { var k = pageEl.querySelector('.hm-kinds'); if (k) k.remove(); }
    function lensContext(el) {
      var id = el.getAttribute('data-wid'), page = session.getState().page;
      var qcfWord = ui.engine !== 'dk' ? pageWords().find(function (w) { return w.id === id; }) : null;
      var rawLabel = (el.getAttribute('aria-label') || '').split(' — ')[0];
      var existing = opts.tilawah ? opts.tilawah.rows().filter(function (x) { return x.word_id === id && x.page === page; }) : [];
      var existingHifz = !opts.tilawah ? session.getMark(id) : null;
      var dkInk = dkc && dkc.active && typeof dkc.getWordInk === 'function' ? dkc.getWordInk(id) : null;
      var ayahStartId = String(id || '').replace(/:\d+$/, ':1');
      var allowAyahStart = !!wordEl(ayahStartId);
      return {
        id: id,
        el: el,
        wordText: qcfWord && qcfWord.text ? qcfWord.text : rawLabel,
        page: page,
        loader: loader,
        dkInk: dkInk,
        savedFocus: existingHifz && existingHifz.focus ? existingHifz.focus : null,
        allowAyahStart: allowAyahStart,
        tilawahMode: !!opts.tilawah,
        markType: existingHifz ? existingHifz.type : ui.type,
        categories: opts.tilawah ? opts.tilawah.categories : null,
        selectedCategory: ui.tilawahCategory,
        existingMarks: existing,
        getExistingMarks: function () {
          return opts.tilawah ? opts.tilawah.rows().filter(function (x) { return x.word_id === id && x.page === page; }) : [];
        },
        tilawahOps: opts.tilawah ? {
          add: function (cat, details) {
            if (!wordAllowed(id, page)) { showOutsideMsg(); return false; }
            var ok = runTilawah(function () {
              return typeof opts.tilawah.add === 'function' ? opts.tilawah.add([id], page, cat, details) : opts.tilawah.change([id], page, cat, false);
            });
            if (ok) { paintMarks(); liveEl.textContent = 'تم تسجيل علامة التلاوة'; }
            return ok;
          },
          correct: function (markId) {
            if (typeof opts.tilawah.correct !== 'function') return false;
            var ok = runTilawah(function () { return opts.tilawah.correct(markId); });
            if (ok) { paintMarks(); liveEl.textContent = 'تم تحديث حالة التصحيح'; }
            return ok;
          },
          remove: function (markId) {
            if (typeof opts.tilawah.remove !== 'function') return false;
            var ok = runTilawah(function () { return opts.tilawah.remove(markId); });
            if (ok) { paintMarks(); liveEl.textContent = 'تم حذف العلامة'; }
            return ok;
          },
          setOccurrences: function (markId, count) {
            if (typeof opts.tilawah.setOccurrences !== 'function') return false;
            var ok = runTilawah(function () { return opts.tilawah.setOccurrences(markId, count); });
            if (ok) { paintMarks(); liveEl.textContent = 'تم تعديل عدد التكرارات'; }
            return ok;
          }
        } : null,
        applyKind: function (kind, focus) {
          if (opts.tilawah) {
            if (!wordAllowed(id, page)) { showOutsideMsg(); return false; }
            var cat = (kind === 'harakah' || kind === 'word') && opts.tilawah.categories && Object.hasOwn(opts.tilawah.categories, kind) ? kind : ui.tilawahCategory;
            var sel = container.querySelector('.hm-tilawah-category select');
            if (sel && cat) { sel.value = cat; ui.tilawahCategory = cat; sel.dispatchEvent(new Event('change', { bubbles: true })); }
            return toggleTilawah(id);
          }
          var targetId = kind === 'ayah_start' && allowAyahStart ? ayahStartId : id;
          if (!wordAllowed(targetId, page)) { showOutsideMsg(); return false; }
          applyResult(session.markWord(targetId, ui.type, { page: page, kind: kind, focus: kind === 'ayah_start' ? null : focus || null, replace: true }), 'تم وضع علامة ' + NAME[ui.type]);
        },
        applyTilawah: function (cat, erase) {
          if (!opts.tilawah) return false;
          if (!erase && !wordAllowed(id, page)) { showOutsideMsg(); return false; }
          var sel = container.querySelector('.hm-tilawah-category select');
          if (sel && cat) { sel.value = cat; ui.tilawahCategory = cat; sel.dispatchEvent(new Event('change', { bubbles: true })); }
          return changeTilawah([id], !!erase);
        },
        removeExistingWordMarks: function () {
          if (!opts.tilawah) return false;
          return changeTilawah([id], true);
        }
      };
    }
    function openLensDirect(el) {
      closeKinds();
      if (root.HalaqatiP3UI && root.HalaqatiP3UI.openWordLens) {
        root.HalaqatiP3UI.openWordLens(lensContext(el));
        return;
      }
      openKinds(el);
    }
    function openKinds(el) {
      closeKinds();
      var ctx = lensContext(el), r = el.getBoundingClientRect(), p = pageEl.getBoundingClientRect(), box = document.createElement('div');
      box.className = 'hm-kinds p3-kinds'; box.setAttribute('role', 'menu'); box.setAttribute('aria-label', 'خيارات تعليم الكلمة');
      box.innerHTML = KINDS.map(function (k) { return '<button type="button" role="menuitem" data-kind="' + k[0] + '">' + k[1] + '</button>'; }).join('') +
        (root.HalaqatiP3UI && root.HalaqatiP3UI.openWordLens ? '<button type="button" role="menuitem" class="p3-lens-trigger" data-lens="1" aria-label="تكبير الكلمة">عدسة</button>' : '');
      var top = r.top - p.top - 58;
      if (top < 6) top = Math.min(p.height - 62, r.bottom - p.top + 8);
      box.style.top = Math.max(4, top) + 'px';
      box.style.left = Math.min(Math.max(6, (r.left + r.width / 2) - p.left - 115), Math.max(6, p.width - 256)) + 'px';
      box.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        if (b.hasAttribute('data-lens')) { closeKinds(); root.HalaqatiP3UI.openWordLens(ctx); return; }
        if (b.hasAttribute('data-kind')) { ctx.applyKind(b.getAttribute('data-kind')); closeKinds(); }
      });
      pageEl.appendChild(box);
      var f = box.querySelector('button'); if (f) f.focus();
    }

    // ---- pointer: tap, long press (opens Word Lens / TilawahWordEditor directly like Android APK), drag span
    linesEl.addEventListener('pointerdown', function (e) {
      var w = e.target.closest && e.target.closest('.hm-word'); if (!w) return;
      if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
      clearTimeout(ui.pressTimer); closeKinds();
      var id = w.getAttribute('data-wid'), page = session.getState().page;
      ui.drag = { x: e.clientX, y: e.clientY, t: Date.now(), anchor: id, current: id, moved: false, long: false };
      if (ui.tool === 'tap') {
        ui.pressTimer = setTimeout(function () {
          if (ui.drag && !ui.drag.moved) {
            ui.drag.long = true;
            if (!wordAllowed(id, page)) { showOutsideMsg(); return; }
            openLensDirect(w);
          }
        }, LONG_PRESS_MS);
      } else {
        try { linesEl.setPointerCapture(e.pointerId); } catch (_e) {}
        previewSpan(ui.tool === 'highlight' && !wordAllowed(id, page) ? [] : [id]);
      }
    });
    linesEl.addEventListener('dblclick', function (e) {
      var w = e.target.closest && e.target.closest('.hm-word'); if (!w) return;
      e.stopPropagation();
      if (!wordAllowed(w.getAttribute('data-wid'), session.getState().page)) { showOutsideMsg(); return; }
      openLensDirect(w);
    });
    linesEl.addEventListener('pointermove', function (e) {
      var d = ui.drag; if (!d) return;
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) { d.moved = true; clearTimeout(ui.pressTimer); }
      if (ui.tool !== 'tap' && d.moved) {
        var w = wordAt(e.clientX, e.clientY);
        if (w) {
          d.current = w.getAttribute('data-wid');
          var span = S.spanBetween(ui.lines, d.anchor, d.current), page = session.getState().page;
          if (ui.tool === 'highlight') span = span.filter(function (x) { return wordAllowed(x, page); });
          previewSpan(span);
        }
      }
    });
    function endPointer(e, cancelled) {
      var d = ui.drag; ui.drag = null; clearTimeout(ui.pressTimer);
      if (!d || cancelled) { previewSpan([]); return; }
      if (d.long) return;
      if (ui.tool === 'tap') { if (S.isTapGesture(d, { x: e.clientX, y: e.clientY, t: Date.now(), cancelled: false })) actOnWord(d.anchor); return; }
      var page = session.getState().page, ids = S.spanBetween(ui.lines, d.anchor, d.current); previewSpan([]);
      if (!ids.length) return;
      if (ui.tool === 'highlight') {
        ids = ids.filter(function (x) { return wordAllowed(x, page); });
        if (!ids.length) { showOutsideMsg(); return; }
      }
      if (opts.tilawah) return ui.tool === 'erase' ? changeTilawah(ids, true) : spanTilawah(ids);
      if (ui.tool === 'erase') applyResult(session.eraseWords(ids), 'مُسحت العلامات');
      else applyResult(session.markSpan(ids, ui.type, { page: page }), 'تم تظليل ' + ids.length + ' كلمة');
    }
    linesEl.addEventListener('pointerup', function (e) { endPointer(e, false); });
    linesEl.addEventListener('pointercancel', function (e) { endPointer(e, true); });
    linesEl.addEventListener('contextmenu', function (e) { if (e.target.closest && e.target.closest('.hm-word')) e.preventDefault(); });

    linesEl.addEventListener('focusin', function (e) {
      var w = e.target.closest && e.target.closest('.hm-word'); if (!w || w.getAttribute('data-wid') === ui.focusId) return;
      var cur = wordEl(ui.focusId); if (cur) cur.setAttribute('tabindex', '-1');
      w.setAttribute('tabindex', '0'); ui.focusId = w.getAttribute('data-wid');
    });
    // ---- buttons, page input, keyboard
    container.addEventListener('click', function (e) {
      var t = e.target.closest('[data-tool],[data-type],[data-act]'); if (!t) return;
      if (t.hasAttribute('data-tool')) return setTool(t.getAttribute('data-tool'));
      if (t.hasAttribute('data-type')) return setType(t.getAttribute('data-type'));
      var a = t.getAttribute('data-act'), page = session.getState().page;
      if (a === 'prev') loadPage(page - 1); else if (a === 'next') loadPage(page + 1); else if (a === 'retry') loadPage(page);
      else if (a === 'range') loadPage(rangeStartPage() || page);
      else if (a === 'jumpdlg') openJump();
      else if (a === 'close') { if (typeof opts.onClose === 'function') opts.onClose(); else { var dlg = container.closest('dialog'); if (dlg) dlg.close(); } }
      else if (a === 'zoomreset') { if (dkc) dkc.resetZoom(); }
      else if (a === 'bookmark') { marks = J.toggleBookmark(marks, page); J.saveBookmarks(undefined, marks); updateHud(); liveEl.textContent = marks.indexOf(page) >= 0 ? 'أُضيفت علامة مرجعية للصفحة ' + digits(page) : 'أُزيلت العلامة المرجعية'; }
      else if (a === 'undo' || a === 'redo') undoRedo(a);
    });
    function focusWord(id) {
      var el = id && wordEl(id); if (!el) return;
      var cur = wordEl(ui.focusId); if (cur) cur.setAttribute('tabindex', '-1');
      el.setAttribute('tabindex', '0'); ui.focusId = id; el.focus();
    }
    function moveFocus(dir) {
      var words = pageWords(), i = words.findIndex(function (w) { return w.id === ui.focusId; });
      if (i === -1) return;
      if (dir === 'next') return focusWord((words[i + 1] || words[i]).id);
      if (dir === 'prev') return focusWord((words[i - 1] || words[i]).id);
      var line = ui.lines.findIndex(function (l) { return l.words.some(function (w) { return w.id === ui.focusId; }); }), step = dir === 'down' ? 1 : -1;
      for (var j = line + step; j >= 0 && j < ui.lines.length; j += step) if (ui.lines[j].words.length) {
        var idx = Math.min(ui.lines[line].words.findIndex(function (w) { return w.id === ui.focusId; }), ui.lines[j].words.length - 1);
        return focusWord(ui.lines[j].words[idx].id);
      }
    }
    container.addEventListener('keydown', function (e) {
      var t = e.target;
      if(t&&t.tagName==='SELECT')return;
      if (t && t.tagName === 'INPUT') { if (e.key === 'Enter') { e.preventDefault(); t.blur(); } return; }
      if (e.key === 'Escape' && pageEl.querySelector('.hm-kinds')) { e.preventDefault(); e.stopPropagation(); closeKinds(); var f = wordEl(ui.focusId); if (f) f.focus(); return; }
      if ((e.key === 'Enter' || e.key === ' ') && t && t.classList && t.classList.contains('hm-word')) { e.preventDefault(); if (e.repeat) return; actOnWord(t.getAttribute('data-wid')); return; }
      var a = S.shortcutAction(e); if (!a) return;
      e.preventDefault();
      if (a.type === 'type') setType(a.value); else if (a.type === 'tool') setTool(a.value);
      else if (a.type === 'undo' || a.type === 'redo') undoRedo(a.type);
      else if (a.type === 'move' && t && t.classList && t.classList.contains('hm-word')) moveFocus(a.value);
    });

    // ---- jump dialog (RC114, port of Android MushafJump): page / surahs / juz tabs, the assigned range as a card, bookmarks, jump to an ayah
    var J = root.HalaqatiMushafJump || null, marks = [], jump = { tab: 'page', picked: null, q: '' };
    if (J) { marks = J.loadBookmarks(); $('[data-act="bookmark"]').hidden = false; }
    function layoutObj() { return root.HALAQATI_QURAN_LAYOUT || null; }
    function openJump() {
      if (!J || ui.dead) return;
      var d = document.getElementById('hmJump');
      if (!d) { d = document.createElement('dialog'); d.id = 'hmJump'; d.className = 'hm-jump-dlg'; d.setAttribute('aria-labelledby', 'hmJumpT'); document.body.appendChild(d); d.addEventListener('click', function (e) { if (e.target === d) d.close(); }); }
      jump.tab = 'page'; jump.picked = null; jump.q = '';
      var go = function (p) { if (d.open) d.close(); if (!ui.dead && p) loadPage(p); };
      function paint() {
        var page = session.getState().page, lay = layoutObj(), info = S.getSurah((pageWords()[0] || {}).surah), rp = J.rangePages(rangeStartPage(), (function () { var r = curRange(); return r ? (r.endSurah ? S.resolvePageForAyah(r.endSurah, r.endAyah || 1) : r.endPage) : null; })());
        var tabs = [['page', 'الصفحة'], ['surahs', 'السور'], ['juz', 'الأجزاء']];
        var range = rp.length ? '<section class="hm-jump-range" aria-label="ضمن المقرر"><div class="hm-jump-rhead"><b>ضمن المقرر</b><span>' + (rp.length === 1 ? 'صفحة ' + digits(rp[0]) : 'ص ' + digits(rp[0]) + ' ← ' + digits(rp[rp.length - 1]) + ' (' + digits(rp.length) + ' صفحة)') + '</span></div><div class="hm-jump-chips">' +
          (rp.length <= 12 ? rp.map(function (p) { return '<button type="button" class="hm-chip' + (p === page ? ' on' : '') + '" data-go="' + p + '"' + (p === page ? ' aria-current="true"' : '') + '>' + digits(p) + '</button>'; }).join('') : '<button type="button" class="hm-chip" data-go="' + rp[0] + '">أول المقرر</button><button type="button" class="hm-chip" data-go="' + rp[rp.length - 1] + '">آخر المقرر</button>') + '</div></section>' : '';
        var pane;
        if (jump.tab === 'page') {
          pane = '<div class="hm-jump-row"><label for="hmJumpPage">رقم الصفحة (١–٦٠٤)</label><input id="hmJumpPage" class="hm-pageinput" type="text" inputmode="numeric" dir="ltr" value="' + page + '" aria-describedby="hmJumpPageE"><button type="button" class="hm-pagebtn" data-act2="gopage">انتقال</button></div><div id="hmJumpPageE" class="hm-jump-err" role="alert"></div>' +
            '<input id="hmJumpSlider" class="hm-jump-slider" type="range" min="1" max="604" value="' + page + '" aria-label="تحديد الصفحة بالشريط">' +
            (marks.length ? '<h4>العلامات المرجعية</h4><div class="hm-jump-chips">' + marks.map(function (p) { return '<button type="button" class="hm-chip' + (p === page ? ' on' : '') + '" data-go="' + p + '">ص ' + digits(p) + '</button>'; }).join('') + '</div>' : '<p class="hm-jump-hint">لا علامات مرجعية بعد. استعمل زر «☆ علامة» لحفظ الصفحة.</p>');
        } else if (jump.tab === 'surahs') {
          var list = J.filterSurahs(S.SURAHS, jump.q);
          pane = '<label for="hmJumpQ">ابحث عن سورة</label><input id="hmJumpQ" class="hm-jump-q" type="search" value="' + H(jump.q) + '" autocomplete="off"><ul class="hm-jump-list">' + (list.length ? list.map(function (sn) {
            var open = jump.picked === sn.id;
            return '<li><button type="button" class="hm-surah' + (open ? ' on' : '') + '" data-surah="' + sn.id + '" aria-expanded="' + open + '"><span class="hm-snum" aria-hidden="true">' + digits(sn.id) + '</span><b>' + H(sn.name) + '</b><small>' + digits(sn.ayahs) + ' آية · ص ' + digits(S.resolvePageForAyah(sn.id, 1)) + '</small></button>' +
              (open ? '<div class="hm-jump-ayah"><label for="hmJumpAyah">رقم الآية (١–' + digits(sn.ayahs) + ')</label><div class="hm-jump-row"><input id="hmJumpAyah" class="hm-pageinput" type="text" inputmode="numeric" dir="ltr" aria-describedby="hmJumpAyahE"><button type="button" class="hm-pagebtn" data-act2="goayah">اذهب إلى الآية</button><button type="button" class="hm-pagebtn" data-go="' + S.resolvePageForAyah(sn.id, 1) + '">بداية السورة</button></div><div id="hmJumpAyahE" class="hm-jump-err" role="alert"></div></div>' : '') + '</li>';
          }).join('') : '<li class="hm-jump-hint">لا توجد سورة بهذا الاسم.</li>') + '</ul>';
        } else {
          var cur = J.juzOfPage(page, lay);
          pane = '<div class="hm-juz-grid">' + Array.apply(null, Array(30)).map(function (_x, i) { var j = i + 1, p = J.juzStartPage(j, lay); return '<button type="button" class="hm-juz' + (j === cur ? ' on' : '') + '" data-go="' + p + '"' + (j === cur ? ' aria-current="true"' : '') + '><b>' + digits(j) + '</b><small>ص ' + digits(p) + '</small></button>'; }).join('') + '</div><p class="hm-jump-hint">اضغط الجزء للانتقال إلى أول صفحة فيه.</p>';
        }
        d.innerHTML = '<div class="hm-jump-body" dir="rtl"><header><div><h3 id="hmJumpT">الانتقال</h3><small>' + H(J.hereLabel(page, info ? info.name : '', lay)) + '</small></div><button type="button" class="hm-pagebtn" data-act2="close">إغلاق</button></header>' + range +
          '<div class="hm-jump-tabs" role="tablist">' + tabs.map(function (t) { return '<button type="button" role="tab" id="hmJumpTab-' + t[0] + '" aria-selected="' + (jump.tab === t[0]) + '" data-tab="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div><div class="hm-jump-pane" role="tabpanel" aria-labelledby="hmJumpTab-' + jump.tab + '">' + pane + '</div></div>';
      }
      d.onclick = function (e) {
        if (e.target === d) return d.close();
        var t = e.target.closest('button'); if (!t) return;
        if (t.hasAttribute('data-go')) return go(+t.getAttribute('data-go'));
        if (t.hasAttribute('data-tab')) { jump.tab = t.getAttribute('data-tab'); paint(); var tb = d.querySelector('[data-tab="' + jump.tab + '"]'); if (tb) tb.focus(); return; }
        if (t.hasAttribute('data-surah')) { var id = +t.getAttribute('data-surah'); jump.picked = jump.picked === id ? null : id; paint(); var a = d.querySelector('#hmJumpAyah') || d.querySelector('[data-surah="' + id + '"]'); if (a) a.focus(); return; }
        var act = t.getAttribute('data-act2');
        if (act === 'close') return d.close();
        if (act === 'gopage') { var p = J.parsePage(d.querySelector('#hmJumpPage').value), er = d.querySelector('#hmJumpPageE'); if (!p) { er.textContent = 'اكتب رقم صفحة بين ١ و٦٠٤'; return; } return go(p); }
        if (act === 'goayah') { var sn = S.getSurah(jump.picked), ay = sn && J.parseAyah(d.querySelector('#hmJumpAyah').value, sn.ayahs), ee = d.querySelector('#hmJumpAyahE'); if (!ay) { ee.textContent = 'اكتب رقم آية بين ١ و' + digits(sn ? sn.ayahs : 0); return; } return go(S.resolvePageForAyah(sn.id, ay)); }
      };
      d.oninput = function (e) {
        if (e.target.id === 'hmJumpSlider') { var f = d.querySelector('#hmJumpPage'); if (f) f.value = e.target.value; }
        else if (e.target.id === 'hmJumpQ') { jump.q = e.target.value; var pos = e.target.selectionStart; paint(); var q = d.querySelector('#hmJumpQ'); if (q) { q.focus(); try { q.setSelectionRange(pos, pos); } catch (_e) {} } }
      };
      d.onkeydown = function (e) { if (e.key === 'Enter' && e.target.id === 'hmJumpPage') { e.preventDefault(); var b = d.querySelector('[data-act2="gopage"]'); if (b) b.click(); } else if (e.key === 'Enter' && e.target.id === 'hmJumpAyah') { e.preventDefault(); var g = d.querySelector('[data-act2="goayah"]'); if (g) g.click(); } };
      paint(); if (!d.open) d.showModal();
    }

    // ---- DigitalKhatt controller: stage, zoom, swipe and page-turn motion live in dk/dk-view.mjs; the marks and tools above work on its .hm-word layer
    var dkc = null;
    if (DKX && DKX.createDkController && DKX.pack) {
      dkc = DKX.createDkController({
        pack: DKX.pack, container: container, rootEl: $('.hm-mushaf-root'), linesEl: linesEl, wrapEl: $('.hm-pagewrap'), S: S, digits: digits,
        hooks: {
          getTool: function () { return ui.tool; },
          cancelGesture: function () { clearTimeout(ui.pressTimer); ui.drag = null; previewSpan([]); closeKinds(); },
          setLines: function (lines) { ui.lines = lines; },
          onStage: function () { ui.engine = 'dk'; ui.loading = false; ui.error = null; ui.data = null; renderPage(); },
          canTurn: function (dir) { var p = session.getState().page + dir; return p >= 1 && p <= 604; },
          onTurn: function (dir) { loadPage(session.getState().page + dir); },
          onZoom: function (z) { var b = $('[data-act="zoomreset"]'); if (b) b.hidden = !z; }
        }
      });
    }
    // attribution required by the font licence (OFL 1.1) and the layout project; the Latin names are isolated so the Arabic sentence keeps its order
    var DK_CREDIT = 'خط المصحف <bdi dir="ltr">Madina</bdi>: © <bdi dir="ltr">2020-2025 Amine Anane</bdi> و <bdi dir="ltr">Tarteel Inc.</bdi>، رخصة <bdi dir="ltr">SIL Open Font License 1.1</bdi>. تخطيط الصفحات والأسطر: مشروع <bdi dir="ltr">DigitalKhatt (digitalkhatt.org)</bdi>، على طبعة المصحف المدني 1421هـ.';
    var QCF_CREDIT = creditEl.textContent;

    var ro = typeof ResizeObserver === 'function' ? new ResizeObserver(function () { cancelAnimationFrame(ui.raf); ui.raf = requestAnimationFrame(function () { if (ui.dead) return; if (ui.engine === 'dk' && dkc && dkc.active) { dkc.relayout(); paintMarks(); } else if (ui.lines) fit(); }); }) : null;
    if (ro) ro.observe(pageEl);

    var inst = {
      loadPage: loadPage, refresh: paintMarks,
      destroy: function () { ui.dead = true; if (dkc) dkc.destroy(); clearTimeout(ui.pressTimer); clearTimeout(ui.outsideTimer); if (ro) ro.disconnect(); var jd = document.getElementById('hmJump'); if (jd && jd.open) jd.close(); }
    };
    updateHud();
    loadPage(session.getState().page || rangeStartPage() || 1);
    return inst;
  }

  var api = { mount: mount };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HalaqatiMushaf = api;
})(typeof window !== 'undefined' ? window : globalThis);
