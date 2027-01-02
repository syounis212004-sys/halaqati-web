/* Halaqati Web — Phase 4 pure contracts: Report Studio V2 templates, section filtering, formula-safe CSV, Word .doc & print CSS. */

export const DEFAULT_REPORT_SECTIONS = Object.freeze([
  Object.freeze({ key: 'summary', label: 'الملخص التنفيذي والمؤشرات' }),
  Object.freeze({ key: 'comparison', label: 'مقارنة الشهر الحالي بالسابق' }),
  Object.freeze({ key: 'students', label: 'جدول إنجاز الطلاب' }),
  Object.freeze({ key: 'attendance', label: 'الحضور والغياب' }),
  Object.freeze({ key: 'recitations', label: 'سجل التسميعات' }),
  Object.freeze({ key: 'notes', label: 'التوصيات والملاحظات' }),
]);

export const PAPER_SIZES = Object.freeze(['A4', 'Letter', 'A3']);
export const MARGIN_MM_MAP = Object.freeze({
  narrow: '8mm',
  balanced: '12mm',
  wide: '18mm',
});

const SECTION_KEYS = DEFAULT_REPORT_SECTIONS.map((s) => s.key);
const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const SECTION_CLASS_MAP = Object.freeze({
  summary: '.nr-kpis, .nr-kpi, .nr-summary, .pro-kpis, .pro-kpi',
  comparison: '.nr-comp, .nr-compare, .nr-cmps',
  students: '.nr-students, .student-report-card',
  attendance: '.nr-att',
  recitations: '.nr-rec',
  notes: '.nr-notes',
});

const SECTION_HEADING_RE = Object.freeze({
  summary: /(?:الملخص|المؤشرات)/,
  comparison: /مقارنة/,
  students: /(?:الطلاب|إنجاز)/,
  attendance: /(?:الحضور|الغياب)/,
  recitations: /التسميع/,
  notes: /(?:ملاحظات|توصيات)/,
});

function normalizePaper(raw) {
  const s = String(raw || 'A4').trim().toLowerCase();
  if (s === 'letter') return 'Letter';
  if (s === 'a3') return 'A3';
  return 'A4';
}

function normalizeMargins(raw) {
  const s = String(raw || 'balanced').trim().toLowerCase();
  if (s === 'narrow' || s === 'wide') return s;
  return 'balanced';
}

export function marginMmForTemplate(margins = 'balanced') {
  return MARGIN_MM_MAP[normalizeMargins(margins)] || '12mm';
}

export function normalizeReportTemplate(input) {
  const src = input && typeof input === 'object' ? input : {};
  const paper = normalizePaper(src.paper);
  const orientation = String(src.orientation || 'portrait').trim().toLowerCase() === 'landscape' ? 'landscape' : 'portrait';
  const margins = normalizeMargins(src.margins);
  const showHeader = typeof src.showHeader === 'boolean' ? src.showHeader : true;
  const showFooter = typeof src.showFooter === 'boolean' ? src.showFooter : true;
  const showSignatures = typeof src.showSignatures === 'boolean' ? src.showSignatures : false;
  const raw = typeof src.raw === 'boolean' ? src.raw : false;
  const sections = {};
  const rawSec = src.sections && typeof src.sections === 'object' ? src.sections : {};
  for (const key of SECTION_KEYS) {
    sections[key] = typeof rawSec[key] === 'boolean' ? rawSec[key] : true;
  }
  return { paper, orientation, margins, showHeader, showFooter, showSignatures, raw, sections };
}

export function escapeCsvCell(value) {
  const raw = String(value ?? '');
  const safe = FORMULA_PREFIX_RE.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) || safe !== raw ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function buildCsvWithBom(headers, rows) {
  const head = (Array.isArray(headers) ? headers : []).map(escapeCsvCell).join(',');
  const body = (Array.isArray(rows) ? rows : []).map((r) => (Array.isArray(r) ? r : []).map(escapeCsvCell).join(','));
  return '\uFEFF' + [head, ...body].join('\r\n');
}

export function buildPrintPageCss(paper = 'A4', orientation = 'portrait', margins = 'balanced') {
  const tpl = normalizeReportTemplate({ paper, orientation, margins });
  return `@page { size: ${tpl.paper} ${tpl.orientation}; margin: ${marginMmForTemplate(tpl.margins)}; }`;
}

export function buildSignatureBlockHtml() {
  return `<div class="p456-sig-block" data-report-role="signatures" dir="rtl"><div class="p456-sig-col"><b>اعتماد المحفّظ</b><span class="p456-sig-line"></span><small>الاسم / التوقيع</small></div><div class="p456-sig-col"><b>المشرف</b><span class="p456-sig-line"></span><small>الاسم / التوقيع</small></div><div class="p456-sig-col"><b>إدارة الجمعية</b><span class="p456-sig-line"></span><small>الختم / التوقيع</small></div></div>`;
}

function isProtectedBoundary(el) {
  if (!el || el.nodeType !== 1) return true;
  const tag = String(el.tagName || '').toLowerCase();
  if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') return true;
  const cls = el.classList;
  if (cls && (cls.contains('pro-section-title') || cls.contains('pro-head') || cls.contains('pro-footer') || cls.contains('p456-sig-block'))) {
    return true;
  }
  return false;
}

function tableMatchesHiddenSection(table, key) {
  const re = SECTION_HEADING_RE[key];
  if (!re || !table) return false;
  const capText = table.querySelector?.('caption')?.textContent || '';
  if (capText && re.test(capText)) return true;
  const headText = [...(table.querySelectorAll?.('thead th, tr:first-child th') || [])]
    .map((th) => String(th.textContent || '').trim())
    .join(' ');
  if (!headText) return false;
  // Avoid hiding the main multi-column student/halaqa summary table when toggling a single sub-section.
  const looksLikeMainSummary = /الحفظ/.test(headText) && /المراجعة/.test(headText) && /النقاط/.test(headText);
  if (key === 'attendance') return !looksLikeMainSummary && /حاضر/.test(headText) && /غائب/.test(headText);
  if (key === 'recitations') return !looksLikeMainSummary && /السورة|النطاق/.test(headText) && /الأخطاء|التقييم/.test(headText);
  if (key === 'comparison') return /السابق/.test(headText) && /الحالي/.test(headText);
  if (key === 'notes') return /ملاحظات|توصيات/.test(headText) && !/الطالب/.test(headText);
  return false;
}

export function applyTemplateToContainer(clone, template) {
  if (!clone || typeof clone.querySelectorAll !== 'function') return clone;
  const tpl = normalizeReportTemplate(template);

  if (!tpl.showHeader) {
    clone.querySelectorAll('.pro-head, .pro-meta, [data-report-role="header"]').forEach((el) => el.remove());
  }
  if (!tpl.showFooter) {
    clone.querySelectorAll('.pro-footer, [data-report-role="footer"]').forEach((el) => el.remove());
  }

  if (!tpl.raw) {
    for (const key of SECTION_KEYS) {
      if (tpl.sections[key] !== false) continue;

      clone.querySelectorAll(`[data-report-section="${key}"]`).forEach((el) => el.remove());

      const classSel = SECTION_CLASS_MAP[key];
      if (classSel) {
        clone.querySelectorAll(classSel).forEach((el) => el.remove());
      }

      const re = SECTION_HEADING_RE[key];
      if (re) {
        const headings = [...clone.querySelectorAll('.pro-section-title, h2, h3, h4')];
        for (const hd of headings) {
          if (!hd.isConnected) continue;
          const text = String(hd.textContent || '').trim();
          if (!re.test(text)) continue;
          const next = hd.nextElementSibling;
          if (next && !isProtectedBoundary(next)) {
            next.remove();
          }
          hd.remove();
        }
      }

      const tables = [...clone.querySelectorAll('table')];
      for (const tb of tables) {
        if (!tb.isConnected) continue;
        if (!tableMatchesHiddenSection(tb, key)) continue;
        const wrap = typeof tb.closest === 'function' ? tb.closest('.pro-table-wrap') : null;
        (wrap || tb).remove();
      }
    }
  }

  if (tpl.showSignatures && !clone.querySelector?.('.p456-sig-block')) {
    if (typeof clone.insertAdjacentHTML === 'function') {
      clone.insertAdjacentHTML('beforeend', buildSignatureBlockHtml());
    }
  } else if (!tpl.showSignatures) {
    clone.querySelectorAll?.('.p456-sig-block, [data-report-role="signatures"]').forEach((el) => el.remove());
  }

  return clone;
}

export function buildWordDocHtml(title, bodyHtml, template) {
  const tpl = normalizeReportTemplate(template);
  const pageCss = buildPrintPageCss(tpl.paper, tpl.orientation, tpl.margins);
  const heading = tpl.showHeader ? `<h1>${escHtml(title)}</h1>` : '';
  const baseBody = String(bodyHtml || '');
  const sig = tpl.showSignatures && !baseBody.includes('p456-sig-block') ? buildSignatureBlockHtml() : '';
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${escHtml(title)}</title><style>${pageCss}body{font-family:Cairo,Arial,sans-serif;direction:rtl;color:#132620}table{border-collapse:collapse;width:100%}th,td{border:1px solid #cbd5d1;padding:6px 8px;text-align:right}th{background:#0b5d4f;color:#fff}.p456-sig-block{display:table;width:100%;margin-top:24px;border-top:1px solid #cbd5d1;padding-top:14px;page-break-inside:avoid}.p456-sig-col{display:table-cell;width:33.3%;text-align:center;vertical-align:top;padding:0 10px}.p456-sig-line{display:block;height:28px;border-bottom:1px dashed #64748b;margin:8px 12px 4px}</style></head><body>${heading}${baseBody}${sig}</body></html>`;
}
