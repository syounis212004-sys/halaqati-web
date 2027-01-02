/* Halaqati Web — Phase 4 UI: Report Studio V2 (live report_v2_source_capabilities,
   account/role-scoped templates, verified-preview guard, real section & column filtering,
   isolated iframe print, formula-safe CSV, real OOXML .docx, and template-aware Excel .xlsx). */
(function () {
  'use strict';
  if (typeof window.NX === 'undefined' || typeof state === 'undefined') return;
  const NX = window.NX;
  const P4 = window.HalaqatiPhase4;
  if (!P4) return;

  const h = NX.h || ((v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const say = (m) => { try { toast(m); } catch (_e) { console.log(m); } };
  const online = () => navigator.onLine && state.networkVerified !== false && !state.offline && typeof db !== 'undefined';
  const rType = () => state.reportType || 'halaqa';
  const MISSING_MSG = P4.MISSING_PREVIEW_ERROR_AR || 'لا توجد معاينة جاهزة للتصدير — أنشئ التقرير أولاً';
  const DOCX_MIME = P4.DOCX_MIME || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const scopeUid = () => String(state.user?.id || state.profile?.id || 'anon').replace(/[^a-zA-Z0-9_-]/g, '');
  const scopeRole = () => String(state.profile?.role || 'anon').replace(/[^a-zA-Z0-9_-]/g, '');
  const tplKey = (type) => `halaqati_p4_tpl_${scopeUid()}_${scopeRole()}_${type || 'halaqa'}`;

  function loadTemplate(type) {
    try {
      const raw = localStorage.getItem(tplKey(type));
      return P4.normalizeReportTemplate(raw ? JSON.parse(raw) : null);
    } catch (_e) {
      return P4.normalizeReportTemplate(null);
    }
  }
  function saveTemplate(type, nextTpl) {
    try { localStorage.setItem(tplKey(type), JSON.stringify(P4.normalizeReportTemplate(nextTpl))); } catch (_e) {}
  }

  let caps = null;
  let tpl = loadTemplate(rType());
  let busy = false;
  let cancelFlag = false;

  function loadJsZip() {
    if (typeof window.JSZip === 'function') return Promise.resolve(window.JSZip);
    return new Promise((res, rej) => {
      const existing = document.getElementById('halaqati-jszip-lib');
      if (existing) {
        existing.addEventListener('load', () => (typeof window.JSZip === 'function' ? res(window.JSZip) : rej(new Error('تعذر تهيئة مكتبة JSZip'))), { once: true });
        existing.addEventListener('error', () => rej(new Error('تعذر تحميل مكتبة JSZip')), { once: true });
        return;
      }
      const s = document.createElement('script');
      s.id = 'halaqati-jszip-lib';
      s.src = new URL('./core/jszip.min.js', document.baseURI).href;
      s.onload = () => (typeof window.JSZip === 'function' ? res(window.JSZip) : rej(new Error('تعذر تهيئة مكتبة JSZip')));
      s.onerror = () => rej(new Error('تعذر تحميل مكتبة JSZip'));
      document.head.appendChild(s);
    });
  }

  function syncWithNativeReport() {
    if (window.NR && window.NR.S) {
      window.NR.S.paper = tpl.paper;
      window.NR.S.orientation = tpl.orientation;
      if (typeof window.NR.live === 'function') {
        try { window.NR.live(); } catch (_e) {}
      }
    }
  }

  async function openStudioV2() {
    tpl = loadTemplate(rType());
    busy = false;
    cancelFlag = false;
    paintStudioDlg();
    if (online() && !caps) {
      try {
        const r = await db.rpc('report_v2_source_capabilities');
        if (!r.error && r.data) { caps = r.data; paintStudioDlg(); }
      } catch (_e) {}
    }
  }

  function applyPrintStyle() {
    let el = document.getElementById('p4PrintPageStyle');
    if (!el) {
      el = document.createElement('style');
      el.id = 'p4PrintPageStyle';
      document.head.appendChild(el);
    }
    el.textContent = P4.buildPrintPageCss(tpl.paper, tpl.orientation, tpl.margins);
  }

  function downloadBlob(content, mime, filename) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
  }

  function getPreviewArea() {
    const primary = document.getElementById('reportExportArea');
    if (primary) return primary;
    const alt = document.querySelector('.nr-results');
    if (!alt) return null;
    if (alt.querySelector('table tbody tr, .nr-li')) return alt;
    return null;
  }

  function hasVerifiedPreview() {
    if (typeof reportKey === 'function' && state.reportLoadedKey !== reportKey()) {
      return false;
    }
    const area = getPreviewArea();
    if (!area) return false;
    if (area.querySelector('table tbody tr, .nr-li')) return true;
    if (area.querySelector('.report-empty-pro, .nx-empty')) return false;
    return String(area.textContent || '').trim().length > 0;
  }

  function collectHiddenColumns(area) {
    const hidden = new Set(tpl.hiddenColumns || []);
    if (area && typeof area.querySelectorAll === 'function') {
      area.querySelectorAll('table thead th, table tr:first-child th').forEach((th) => {
        if (th.style && th.style.display === 'none') {
          const label = String(th.textContent || '').trim();
          if (label) hidden.add(label);
        }
      });
    }
    return [...hidden];
  }

  function getEffectiveTemplate() {
    const area = getPreviewArea();
    return P4.normalizeReportTemplate({
      ...tpl,
      hiddenColumns: collectHiddenColumns(area),
    });
  }

  function reportTitle() {
    return tpl.title || (window.NR?.S?.title) || `تقرير حلقاتي — ${rType()}`;
  }

  function buildTemplateOpts() {
    const effective = getEffectiveTemplate();
    const selectedTables = P4.DEFAULT_REPORT_SECTIONS
      .filter((s) => effective.raw || effective.sections[s.key] !== false)
      .map((s) => s.key);
    return P4.buildExcelTemplateOptions(effective, {
      title: reportTitle(),
      header: effective.header || window.NR?.S?.title || '',
      footer: effective.footer || window.NR?.S?.footer || '',
      selectedTables,
    });
  }

  function buildFilteredClone() {
    if (!hasVerifiedPreview()) return null;
    const area = getPreviewArea();
    if (!area) return null;
    const effective = getEffectiveTemplate();
    const clone = area.cloneNode(true);
    clone.removeAttribute?.('id');
    clone.style.transform = '';
    clone.dataset.orientation = effective.orientation;
    // Drop cells explicitly hidden by inline style before applying template rules.
    clone.querySelectorAll('table').forEach((tb) => {
      const ths = [...tb.querySelectorAll('thead th, tr:first-child th')];
      const drop = [];
      ths.forEach((th, i) => {
        if (th.style && th.style.display === 'none') drop.push(i);
      });
      for (let k = drop.length - 1; k >= 0; k--) {
        const idx = drop[k];
        [...(tb.rows || tb.querySelectorAll('tr'))].forEach((tr) => {
          const cell = tr.cells ? tr.cells[idx] : tr.children?.[idx];
          if (cell && (!tr.cells || tr.cells.length === ths.length)) cell.remove();
        });
      }
    });
    return P4.applyTemplateToContainer(clone, effective);
  }

  function extractVisibleTable(table, effectiveTpl) {
    const headers = [...table.querySelectorAll('thead th, tr:first-child th')].map((x) => x.textContent.trim());
    const rows = [...table.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td,th')].map((td) => td.textContent.trim()));
    return P4.filterTableByTemplate({ headers, rows }, effectiveTpl);
  }

  function collectTableRows() {
    if (!hasVerifiedPreview()) return null;
    const filtered = buildFilteredClone();
    if (!filtered) return null;
    const effective = getEffectiveTemplate();
    const tables = [...filtered.querySelectorAll('table')];
    if (tables.length === 1) {
      const t = extractVisibleTable(tables[0], effective);
      const headers = t.headers.length ? t.headers : ['بيان'];
      return { headers, rows: t.rows };
    }
    if (tables.length > 1) {
      const rows = [];
      let headers = [];
      for (const table of tables) {
        const t = extractVisibleTable(table, effective);
        if (!headers.length && t.headers.length) headers = t.headers;
        else if (t.headers.length) rows.push(t.headers);
        for (const r of t.rows) rows.push(r);
      }
      return { headers: headers.length ? headers : ['بيان'], rows };
    }
    const items = [...filtered.querySelectorAll('.nr-li')].map((el) => [
      el.querySelector('b')?.textContent?.trim() || '',
      el.querySelector('small')?.textContent?.trim() || '',
    ]);
    if (items.length) return { headers: ['الاسم', 'التفاصيل'], rows: items };
    const fallbackRows = P4.buildTextFallbackRows(filtered.textContent);
    if (!fallbackRows.length) return null;
    return { headers: ['البند', 'التقرير'], rows: fallbackRows };
  }

  function collectDocxSnapshot() {
    if (!hasVerifiedPreview()) return null;
    const filtered = buildFilteredClone();
    if (!filtered) return null;
    const effective = getEffectiveTemplate();
    const headerText = effective.header || filtered.querySelector('.pro-head-title p')?.textContent?.trim() || window.NR?.S?.title || '';
    const footerText = effective.footer || filtered.querySelector('.pro-footer span')?.textContent?.trim() || window.NR?.S?.footer || '';

    const tables = [...filtered.querySelectorAll('table')]
      .filter((tb) => !tb.closest?.('.p456-sig-block'))
      .map((tb) => {
        const t = extractVisibleTable(tb, effective);
        const titleEl = tb.closest?.('.pro-table-wrap')?.previousElementSibling;
        const tbTitle = titleEl && (titleEl.classList?.contains('pro-section-title') || /^H[2-4]$/.test(titleEl.tagName))
          ? titleEl.textContent.trim()
          : '';
        return { title: tbTitle, headers: t.headers, rows: t.rows };
      })
      .filter((t) => t.headers.length || t.rows.length);

    let snapshot;
    if (tables.length) {
      snapshot = { title: reportTitle(), headerText, footerText, tables, template: effective };
    } else {
      const items = [...filtered.querySelectorAll('.nr-li')].map((el) => [
        el.querySelector('b')?.textContent?.trim() || '',
        el.querySelector('small')?.textContent?.trim() || '',
      ]);
      if (items.length) {
        snapshot = { title: reportTitle(), headerText, footerText, headers: ['الاسم', 'التفاصيل'], rows: items, template: effective };
      } else {
        const text = String(filtered.textContent || '').trim();
        snapshot = { title: reportTitle(), headerText, footerText, text, template: effective };
      }
    }
    return P4.hasValidReportSnapshot(snapshot) ? snapshot : null;
  }

  function exportCsv() {
    if (busy) return;
    if (!hasVerifiedPreview()) {
      say(MISSING_MSG);
      return;
    }
    const data = collectTableRows();
    if (!data || !P4.hasValidReportSnapshot(data)) {
      say(MISSING_MSG);
      return;
    }
    busy = true; cancelFlag = false; paintStudioDlg();
    setTimeout(() => {
      if (cancelFlag) { busy = false; return paintStudioDlg(); }
      const csv = P4.buildCsvWithBom(data.headers, data.rows);
      downloadBlob(csv, 'text/csv;charset=utf-8', `halaqati-${rType()}-${new Date().toISOString().slice(0, 10)}.csv`);
      busy = false;
      say('تم تصدير ملف CSV متوافق مع Excel العربي');
      paintStudioDlg();
    }, 60);
  }

  async function exportExcel() {
    if (busy) return;
    if (!hasVerifiedPreview()) {
      say(MISSING_MSG);
      return;
    }
    if (typeof window.exportReportsExcel !== 'function') {
      say('مصدّر Excel (.xlsx) غير متاح حاليًا — جهّز التقرير أو استخدم CSV');
      return;
    }
    syncWithNativeReport();
    const effective = getEffectiveTemplate();
    const templateOpts = buildTemplateOpts();
    const origRowsFn = typeof window.reportExportRows === 'function' ? window.reportExportRows : null;
    busy = true; paintStudioDlg();
    try {
      if (origRowsFn && effective.hiddenColumns.length) {
        window.reportExportRows = function (...args) {
          const rows = origRowsFn.apply(this, args);
          return P4.filterRowsByTemplate(rows, effective);
        };
      }
      await window.exportReportsExcel(templateOpts);
    } catch (e) {
      say('تعذر تصدير Excel: ' + (e?.message || e));
    } finally {
      if (origRowsFn) window.reportExportRows = origRowsFn;
      busy = false;
      paintStudioDlg();
    }
  }

  async function exportWord() {
    if (busy) return;
    if (!hasVerifiedPreview()) {
      say(MISSING_MSG);
      return;
    }
    const snapshot = collectDocxSnapshot();
    if (!snapshot) {
      say(MISSING_MSG);
      return;
    }
    busy = true; cancelFlag = false; paintStudioDlg();
    try {
      const JSZipCtor = await loadJsZip();
      if (cancelFlag) return;
      const blob = await P4.buildDocxBlob(snapshot, JSZipCtor, snapshot.template);
      if (cancelFlag) return;
      downloadBlob(blob, DOCX_MIME, `halaqati-${rType()}-${new Date().toISOString().slice(0, 10)}.docx`);
      say('تم تصدير مستند Word (.docx)');
    } catch (e) {
      say('تعذر تصدير مستند Word (.docx): ' + (e?.message || e));
    } finally {
      busy = false;
      paintStudioDlg();
    }
  }

  function buildIsolatedPrintHtml(filtered) {
    const pageCss = P4.buildPrintPageCss(tpl.paper, tpl.orientation, tpl.margins);
    const title = reportTitle();
    const styles = [...document.querySelectorAll('style')]
      .filter((s) => s.id !== 'p4PrintPageStyle')
      .map((s) => s.textContent || '')
      .join('\n');
    const links = [...document.querySelectorAll('link[rel="stylesheet"]')]
      .map((lnk) => lnk.href)
      .filter((href) => href && (href.startsWith(location.origin) || href.startsWith('/') || href.startsWith('./')))
      .map((href) => `<link rel="stylesheet" href="${h(href)}">`)
      .join('\n');
    return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${h(title)}</title>${links}<style>${styles}\n${pageCss}\nhtml,body{background:#fff!important;color:#132620!important;direction:rtl;margin:0;padding:0;font-family:Cairo,Arial,sans-serif}.p456-print-sheet{padding:4mm;max-width:100%;box-sizing:border-box}.nrp-sheet{transform:none!important;width:100%!important;max-width:100%!important}.p456-sig-block{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-top:20px;padding-top:14px;border-top:1px solid #cbd5d1;break-inside:avoid;page-break-inside:avoid}.p456-sig-col{display:flex;flex-direction:column;align-items:center;text-align:center;gap:4px;font-size:12px}.p456-sig-line{display:block;width:100%;height:28px;border-bottom:1px dashed #64748b}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head><body><main class="p456-print-sheet" data-orientation="${h(tpl.orientation)}">${filtered.innerHTML}</main></body></html>`;
  }

  function printFiltered() {
    if (!hasVerifiedPreview()) {
      say(MISSING_MSG);
      return;
    }
    const filtered = buildFilteredClone();
    if (!filtered) {
      say(MISSING_MSG);
      return;
    }
    syncWithNativeReport();
    applyPrintStyle();
    NX.closeDialog('p4StudioDlg');
    const html = buildIsolatedPrintHtml(filtered);
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
    let done = false;
    const cleanup = () => { if (done) return; done = true; setTimeout(() => frame.remove(), 600); };
    frame.onload = () => {
      try {
        const w = frame.contentWindow;
        const d = w.document;
        const start = () => { try { w.focus(); w.print(); } catch (_e) { say('تعذر فتح نافذة الطباعة'); } finally { cleanup(); } };
        if (d.fonts?.ready) d.fonts.ready.then(start).catch(start);
        else setTimeout(start, 80);
      } catch (_e) {
        say('تعذر فتح نافذة الطباعة');
        cleanup();
      }
    };
    document.body.appendChild(frame);
    frame.srcdoc = html;
    setTimeout(cleanup, 15000);
  }

  function paintStudioDlg() {
    const capTxt = caps
      ? `مصادر V2 الذرّية: ${caps.atomicSourcesEnabled ? 'متاحة' : 'وضع التوافق'} · المخطط v${h(caps.schemaVersion || 1)}`
      : 'اضغط تصدير أو خصّص أقسام التقرير واحفظ القالب لهذا النوع.';
    const secHtml = P4.DEFAULT_REPORT_SECTIONS.map((s) =>
      `<label class="p456-check"><input type="checkbox" ${tpl.sections[s.key] ? 'checked' : ''} ${tpl.raw ? 'disabled' : ''} onchange="HalaqatiP4UI.toggleSec('${s.key}',this.checked)"><span>${h(s.label)}</span></label>`
    ).join('');
    const hasXlsx = typeof window.exportReportsExcel === 'function';
    const canExport = hasVerifiedPreview();
    const body = `<div class="p456-stack">
      <div class="p456-cap-pill">${h(capTxt)}</div>
      ${!canExport ? `<div class="p456-cap-pill" role="status" aria-live="polite">${h(MISSING_MSG)}</div>` : ''}
      <div class="p456-three">
        <div class="p456-field"><label for="p4Paper">مقاس الورق</label><select id="p4Paper" onchange="HalaqatiP4UI.setPaper(this.value)"><option value="A4" ${tpl.paper === 'A4' ? 'selected' : ''}>A4</option><option value="Letter" ${tpl.paper === 'Letter' ? 'selected' : ''}>Letter</option><option value="A3" ${tpl.paper === 'A3' ? 'selected' : ''}>A3</option></select></div>
        <div class="p456-field"><label for="p4Orient">الاتجاه</label><select id="p4Orient" onchange="HalaqatiP4UI.setOrient(this.value)"><option value="portrait" ${tpl.orientation === 'portrait' ? 'selected' : ''}>عمودي</option><option value="landscape" ${tpl.orientation === 'landscape' ? 'selected' : ''}>أفقي</option></select></div>
        <div class="p456-field"><label for="p4Margins">الهوامش</label><select id="p4Margins" onchange="HalaqatiP4UI.setMargins(this.value)"><option value="narrow" ${tpl.margins === 'narrow' ? 'selected' : ''}>ضيّقة (8مم)</option><option value="balanced" ${tpl.margins === 'balanced' ? 'selected' : ''}>متوازنة (12مم)</option><option value="wide" ${tpl.margins === 'wide' ? 'selected' : ''}>واسعة (18مم)</option></select></div>
      </div>
      <div class="p456-sec-grid">
        <label class="p456-check"><input type="checkbox" ${tpl.showHeader ? 'checked' : ''} onchange="HalaqatiP4UI.toggleOpt('showHeader',this.checked)"><span>إظهار الترويسة</span></label>
        <label class="p456-check"><input type="checkbox" ${tpl.showFooter ? 'checked' : ''} onchange="HalaqatiP4UI.toggleOpt('showFooter',this.checked)"><span>إظهار التذييل</span></label>
        <label class="p456-check"><input type="checkbox" ${tpl.showSignatures ? 'checked' : ''} onchange="HalaqatiP4UI.toggleOpt('showSignatures',this.checked)"><span>إضافة التوقيعات والاعتماد</span></label>
        <label class="p456-check"><input type="checkbox" ${tpl.raw ? 'checked' : ''} onchange="HalaqatiP4UI.toggleRaw(this.checked)"><span>وضع خام (كل الأقسام)</span></label>
      </div>
      <div><b class="p456-subhead">الأقسام والجداول المحفوظة لنوع «${h(rType())}»</b><div class="p456-sec-grid${tpl.raw ? ' is-raw' : ''}">${secHtml}</div></div>
      ${busy ? `<div class="p456-progress"><span>جارٍ تجهيز الملف…</span><button type="button" class="nx-btn nx-text" onclick="HalaqatiP4UI.cancel()">إلغاء</button></div>` : ''}
      <div class="p456-actions">
        ${NX.btn('حفظ القالب', { kind: 'tonal', small: true, onclick: 'HalaqatiP4UI.save()' })}
        ${hasXlsx ? NX.btn('تصدير Excel (.xlsx)', { kind: 'outlined', small: true, disabled: busy || !canExport, onclick: 'HalaqatiP4UI.exportExcel()' }) : ''}
        ${NX.btn('تصدير CSV (Excel)', { kind: 'outlined', small: true, disabled: busy || !canExport, onclick: 'HalaqatiP4UI.exportCsv()' })}
        ${NX.btn('تصدير Word (.docx)', { kind: 'outlined', small: true, disabled: busy || !canExport, onclick: 'HalaqatiP4UI.exportWord()' })}
        ${NX.btn('طباعة بالإعدادات', { kind: 'filled', small: true, disabled: busy || !canExport, onclick: 'HalaqatiP4UI.print()' })}
      </div>
    </div>`;
    NX.dialog('p4StudioDlg', 'أستوديو التقارير V2', body, {
      cls: 'ngm-dlg',
      footer: NX.btn('إغلاق', { kind: 'text', onclick: "NX.closeDialog('p4StudioDlg')" }),
    });
  }

  function injectReportsButton() {
    document.querySelectorAll('.nr-studio').forEach((root) => {
      if (root.querySelector('.p456-studio-btn')) return;
      const head = root.querySelector('.nr-head, .nr-sec');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'p456-studio-btn';
      b.textContent = 'أستوديو التقارير V2 · قوالب وتصدير';
      b.addEventListener('click', openStudioV2);
      if (head) head.before(b);
      else root.prepend(b);
    });
  }

  let raf = 0;
  const mo = new MutationObserver(() => {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; injectReportsButton(); });
  });
  if (document.body) mo.observe(document.body, { childList: true, subtree: true });
  else document.addEventListener('DOMContentLoaded', () => mo.observe(document.body, { childList: true, subtree: true }));

  window.HalaqatiP4UI = {
    openStudioV2,
    hasVerifiedPreview,
    collectTableRows,
    collectDocxSnapshot,
    buildTemplateOpts,
    toggleSec(k, v) { tpl.sections[k] = Boolean(v); },
    toggleOpt(k, v) {
      if (['showHeader', 'showFooter', 'showSignatures'].includes(k)) tpl[k] = Boolean(v);
    },
    toggleRaw(v) { tpl.raw = Boolean(v); paintStudioDlg(); },
    setPaper(v) {
      tpl = P4.normalizeReportTemplate({ ...tpl, paper: v });
      syncWithNativeReport();
    },
    setOrient(v) {
      tpl = P4.normalizeReportTemplate({ ...tpl, orientation: v });
      syncWithNativeReport();
    },
    setMargins(v) {
      tpl = P4.normalizeReportTemplate({ ...tpl, margins: v });
    },
    save() {
      saveTemplate(rType(), tpl);
      syncWithNativeReport();
      applyPrintStyle();
      say('تم حفظ قالب التقرير لهذا النوع');
    },
    cancel() { cancelFlag = true; busy = false; paintStudioDlg(); },
    exportCsv,
    exportExcel,
    exportWord,
    print: printFiltered,
  };
})();
