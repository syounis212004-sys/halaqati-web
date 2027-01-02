/* Halaqati Web — Phase 4 UI: Report Studio V2 (live report_v2_source_capabilities,
   account/role-scoped templates, real section filtering, isolated iframe print,
   formula-safe CSV, Word .doc, and live Excel .xlsx export). */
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
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
  }

  function buildFilteredClone() {
    const area = document.getElementById('reportExportArea') || document.querySelector('.nr-results');
    if (!area) return null;
    const clone = area.cloneNode(true);
    clone.removeAttribute?.('id');
    clone.style.transform = '';
    clone.dataset.orientation = tpl.orientation;
    return P4.applyTemplateToContainer(clone, tpl);
  }

  function collectTableRows() {
    const filtered = buildFilteredClone();
    if (!filtered) return { headers: ['البيان', 'القيمة'], rows: [['لا توجد معاينة جاهزة', 'أنشئ التقرير أولًا']] };
    const tables = [...filtered.querySelectorAll('table')];
    if (tables.length === 1) {
      const table = tables[0];
      const headers = [...table.querySelectorAll('thead th, tr:first-child th')].map((x) => x.textContent.trim());
      const rows = [...table.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td,th')].map((td) => td.textContent.trim()));
      return { headers: headers.length ? headers : ['بيان'], rows };
    }
    if (tables.length > 1) {
      const rows = [];
      let headers = [];
      for (const table of tables) {
        const ths = [...table.querySelectorAll('thead th, tr:first-child th')].map((x) => x.textContent.trim());
        if (!headers.length && ths.length) headers = ths;
        else if (ths.length) rows.push(ths);
        for (const tr of table.querySelectorAll('tbody tr')) {
          rows.push([...tr.querySelectorAll('td,th')].map((td) => td.textContent.trim()));
        }
      }
      return { headers: headers.length ? headers : ['بيان'], rows };
    }
    const items = [...filtered.querySelectorAll('.nr-li')].map((el) => [el.querySelector('b')?.textContent?.trim() || '', el.querySelector('small')?.textContent?.trim() || '']);
    return { headers: ['الاسم', 'التفاصيل'], rows: items.length ? items : [['التقرير', filtered.textContent.trim().slice(0, 200)]] };
  }

  function exportCsv() {
    if (busy) return;
    busy = true; cancelFlag = false; paintStudioDlg();
    setTimeout(() => {
      if (cancelFlag) { busy = false; return paintStudioDlg(); }
      const { headers, rows } = collectTableRows();
      const csv = P4.buildCsvWithBom(headers, rows);
      downloadBlob(csv, 'text/csv;charset=utf-8', `halaqati-${rType()}-${new Date().toISOString().slice(0, 10)}.csv`);
      busy = false;
      say('تم تصدير ملف CSV متوافق مع Excel العربي');
      paintStudioDlg();
    }, 60);
  }

  function exportExcel() {
    if (busy) return;
    if (typeof window.exportReportsExcel !== 'function') {
      say('مصدّر Excel (.xlsx) غير متاح حاليًا — جهّز التقرير أو استخدم CSV');
      return;
    }
    syncWithNativeReport();
    try {
      const res = window.exportReportsExcel();
      if (res && typeof res.catch === 'function') {
        res.catch((e) => say('تعذر تصدير Excel: ' + (e?.message || e)));
      }
    } catch (e) {
      say('تعذر تصدير Excel: ' + (e?.message || e));
    }
  }

  function exportWord() {
    if (busy) return;
    busy = true; cancelFlag = false; paintStudioDlg();
    setTimeout(() => {
      if (cancelFlag) { busy = false; return paintStudioDlg(); }
      const filtered = buildFilteredClone();
      const inner = filtered ? filtered.innerHTML : '<p>لا توجد معاينة محمّلة بعد. اضغط تجهيز التقرير أولًا.</p>';
      const html = P4.buildWordDocHtml(`تقرير حلقاتي — ${rType()}`, inner, tpl);
      downloadBlob(html, 'application/msword;charset=utf-8', `halaqati-${rType()}-${new Date().toISOString().slice(0, 10)}.doc`);
      busy = false;
      say('تم تصدير مستند Word (.doc)');
      paintStudioDlg();
    }, 60);
  }

  function buildIsolatedPrintHtml(filtered) {
    const pageCss = P4.buildPrintPageCss(tpl.paper, tpl.orientation, tpl.margins);
    const title = `تقرير حلقاتي — ${rType()}`;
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
    const filtered = buildFilteredClone();
    if (!filtered) {
      say('جهّز التقرير أولًا قبل الطباعة');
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
    const body = `<div class="p456-stack">
      <div class="p456-cap-pill">${h(capTxt)}</div>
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
        ${hasXlsx ? NX.btn('تصدير Excel (.xlsx)', { kind: 'outlined', small: true, disabled: busy, onclick: 'HalaqatiP4UI.exportExcel()' }) : ''}
        ${NX.btn('تصدير CSV (Excel)', { kind: 'outlined', small: true, disabled: busy, onclick: 'HalaqatiP4UI.exportCsv()' })}
        ${NX.btn('تصدير Word', { kind: 'outlined', small: true, disabled: busy, onclick: 'HalaqatiP4UI.exportWord()' })}
        ${NX.btn('طباعة بالإعدادات', { kind: 'filled', small: true, disabled: busy, onclick: 'HalaqatiP4UI.print()' })}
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
