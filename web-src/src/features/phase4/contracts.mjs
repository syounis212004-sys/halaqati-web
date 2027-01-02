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

export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const MISSING_PREVIEW_ERROR_AR = 'لا توجد معاينة جاهزة للتصدير — أنشئ التقرير أولاً';

const SECTION_KEYS = DEFAULT_REPORT_SECTIONS.map((s) => s.key);
const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const XML_INVALID_CTRL_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F]/g;
const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function escapeXml(value) {
  return String(value ?? '')
    .replace(XML_INVALID_CTRL_RE, '')
    .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
}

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

function normalizeHiddenColumns(input) {
  const list = input instanceof Set ? [...input] : (Array.isArray(input) ? input : []);
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const clean = String(raw ?? '').trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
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
  const hiddenColumns = normalizeHiddenColumns(src.hiddenColumns);
  const title = typeof src.title === 'string' ? src.title.trim() : '';
  const header = typeof src.header === 'string' ? src.header.trim() : '';
  const footer = typeof src.footer === 'string' ? src.footer.trim() : '';
  return { paper, orientation, margins, showHeader, showFooter, showSignatures, raw, sections, hiddenColumns, title, header, footer };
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

  if (tpl.hiddenColumns.length) {
    const hiddenSet = new Set(tpl.hiddenColumns);
    for (const tb of clone.querySelectorAll('table')) {
      const ths = [...tb.querySelectorAll('thead th, tr:first-child th')];
      ths.forEach((th, idx) => {
        if (!hiddenSet.has(String(th.textContent || '').trim())) return;
        for (const tr of tb.rows || tb.querySelectorAll('tr')) {
          const cell = tr.cells ? tr.cells[idx] : tr.children?.[idx];
          if (cell && (!tr.cells || tr.cells.length === ths.length)) cell.remove();
        }
      });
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

export function hasValidReportSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return false;
  if (Array.isArray(snapshot.rows) && snapshot.rows.length > 0) return true;
  if (Array.isArray(snapshot.tables) && snapshot.tables.some((t) => Array.isArray(t?.rows) && t.rows.length > 0)) return true;
  if (Array.isArray(snapshot.sections)) {
    for (const sec of snapshot.sections) {
      if (!sec) continue;
      if (Array.isArray(sec.table?.rows) && sec.table.rows.length > 0) return true;
      if (Array.isArray(sec.tables) && sec.tables.some((t) => Array.isArray(t?.rows) && t.rows.length > 0)) return true;
      if (Array.isArray(sec.paragraphs) && sec.paragraphs.some((p) => String(p ?? '').trim().length > 0)) return true;
    }
  }
  if (Array.isArray(snapshot.paragraphs) && snapshot.paragraphs.some((p) => String(p ?? '').trim().length > 0)) return true;
  if (typeof snapshot.text === 'string' && snapshot.text.trim().length > 0) return true;
  return false;
}

export function buildTextFallbackRows(text) {
  const clean = String(text ?? '').trim();
  if (!clean) return [];
  return [['التقرير', clean]];
}

export function filterTableByTemplate(table, template) {
  const tpl = normalizeReportTemplate(template);
  const headers = Array.isArray(table?.headers) ? table.headers.map((x) => String(x ?? '').trim()) : [];
  const rows = Array.isArray(table?.rows) ? table.rows : [];
  if (!tpl.hiddenColumns.length || !headers.length) {
    return { headers, rows: rows.map((r) => (Array.isArray(r) ? r.slice() : [])) };
  }
  const hiddenSet = new Set(tpl.hiddenColumns);
  const keepIdx = [];
  headers.forEach((hd, i) => {
    if (!hiddenSet.has(hd)) keepIdx.push(i);
  });
  return {
    headers: keepIdx.map((i) => headers[i]),
    rows: rows.map((r) => {
      const arr = Array.isArray(r) ? r : [];
      return arr.length === headers.length ? keepIdx.map((i) => arr[i]) : arr.slice();
    }),
  };
}

export function filterRowsByTemplate(rows, template) {
  const tpl = normalizeReportTemplate(template);
  const list = Array.isArray(rows) ? rows : [];
  if (!tpl.hiddenColumns.length) return list.map((r) => ({ ...r }));
  const hiddenSet = new Set(tpl.hiddenColumns);
  return list.map((row) => {
    const out = {};
    for (const [k, v] of Object.entries(row || {})) {
      if (!hiddenSet.has(String(k).trim())) out[k] = v;
    }
    return out;
  });
}

export function buildExcelTemplateOptions(template, meta = {}) {
  const tpl = normalizeReportTemplate(template);
  const selectedTables = Array.isArray(meta.selectedTables)
    ? meta.selectedTables
    : SECTION_KEYS.filter((k) => tpl.raw || tpl.sections[k] !== false);
  return {
    paper: tpl.paper,
    orientation: tpl.orientation,
    margins: tpl.margins,
    showHeader: tpl.showHeader,
    showFooter: tpl.showFooter,
    showSignatures: tpl.showSignatures,
    raw: tpl.raw,
    sections: { ...tpl.sections },
    hiddenColumns: tpl.hiddenColumns.slice(),
    selectedTables,
    title: String(meta.title ?? tpl.title ?? '').trim(),
    header: String(meta.header ?? tpl.header ?? '').trim(),
    footer: String(meta.footer ?? tpl.footer ?? '').trim(),
  };
}

const PAPER_TWIPS = Object.freeze({
  A4: [11906, 16838],
  Letter: [12240, 15840],
  A3: [16838, 23811],
});

const MARGIN_TWIPS = Object.freeze({
  narrow: 454,
  balanced: 680,
  wide: 1020,
});

function wRun(text, { bold = false, size = 22, color = '132620' } = {}) {
  const b = bold ? '<w:b/><w:bCs/>' : '';
  return `<w:r><w:rPr><w:rFonts w:ascii="Cairo" w:hAnsi="Cairo" w:cs="Cairo" w:eastAsia="Cairo"/>${b}<w:color w:val="${color}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:rtl/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

function wPara(text, { style = '', bold = false, size = 22, color = '132620', align = 'right', spaceAfter = 100 } = {}) {
  const pStyle = style ? `<w:pStyle w:val="${style}"/>` : '';
  return `<w:p><w:pPr>${pStyle}<w:bidi/><w:jc w:val="${align}"/><w:spacing w:after="${spaceAfter}"/></w:pPr>${wRun(text, { bold, size, color })}</w:p>`;
}

function wTable(table, tpl) {
  const filtered = filterTableByTemplate(table, tpl);
  if (!filtered.headers.length && !filtered.rows.length) return '';
  const border = '<w:top w:val="single" w:sz="4" w:color="CBD5D1"/><w:bottom w:val="single" w:sz="4" w:color="CBD5D1"/><w:left w:val="single" w:sz="4" w:color="CBD5D1"/><w:right w:val="single" w:sz="4" w:color="CBD5D1"/>';
  const tblPr = `<w:tblPr><w:bidiVisual/><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${border}<w:insideH w:val="single" w:sz="4" w:color="CBD5D1"/><w:insideV w:val="single" w:sz="4" w:color="CBD5D1"/></w:tblBorders></w:tblPr>`;
  const rowsXml = [];
  if (filtered.headers.length) {
    const cells = filtered.headers.map((hd) =>
      `<w:tc><w:tcPr><w:shd w:val="clear" w:fill="0B5D4F"/></w:tcPr>${wPara(hd, { bold: true, size: 20, color: 'FFFFFF', spaceAfter: 40 })}</w:tc>`
    ).join('');
    rowsXml.push(`<w:tr>${cells}</w:tr>`);
  }
  for (const row of filtered.rows) {
    const cells = row.map((val) =>
      `<w:tc><w:tcPr/>${wPara(String(val ?? ''), { size: 20, spaceAfter: 40 })}</w:tc>`
    ).join('');
    rowsXml.push(`<w:tr>${cells}</w:tr>`);
  }
  return `<w:tbl>${tblPr}${rowsXml.join('')}</w:tbl>${wPara('', { spaceAfter: 120 })}`;
}

function wSignatures() {
  const cols = [
    ['اعتماد المحفّظ', 'الاسم / التوقيع'],
    ['المشرف', 'الاسم / التوقيع'],
    ['إدارة الجمعية', 'الختم / التوقيع'],
  ];
  const cells = cols.map(([label, sub]) =>
    `<w:tc><w:tcPr/>${wPara(label, { bold: true, size: 20, align: 'center', spaceAfter: 240 })}${wPara('________________', { size: 18, color: '64748B', align: 'center', spaceAfter: 40 })}${wPara(sub, { size: 18, color: '64748B', align: 'center', spaceAfter: 40 })}</w:tc>`
  ).join('');
  return `<w:tbl><w:tblPr><w:bidiVisual/><w:tblW w:w="5000" w:type="pct"/></w:tblPr><w:tr>${cells}</w:tr></w:tbl>`;
}

export function buildDocxEntries(snapshot = {}, templateOverride = null) {
  const src = snapshot && typeof snapshot === 'object' ? snapshot : {};
  const tpl = normalizeReportTemplate(templateOverride || src.template);
  const [shortSide, longSide] = PAPER_TWIPS[tpl.paper] || PAPER_TWIPS.A4;
  const pgW = tpl.orientation === 'landscape' ? longSide : shortSide;
  const pgH = tpl.orientation === 'landscape' ? shortSide : longSide;
  const mar = MARGIN_TWIPS[tpl.margins] || MARGIN_TWIPS.balanced;
  const created = String(src.createdAt || new Date().toISOString());
  const title = String(src.title || tpl.title || 'تقرير حلقاتي').trim();
  const headerText = String(tpl.header || src.headerText || src.subtitle || '').trim();
  const footerText = String(tpl.footer || src.footerText || '').trim();

  const parts = [];
  if (tpl.showHeader) {
    parts.push(wPara(title, { style: 'Heading1', bold: true, size: 32, color: '0B5D4F', spaceAfter: 80 }));
    if (headerText) parts.push(wPara(headerText, { size: 20, color: '4B635B', spaceAfter: 160 }));
  }

  const sectionEnabled = (key) => tpl.raw || !key || tpl.sections[key] !== false;
  if (Array.isArray(src.sections) && src.sections.length) {
    for (const sec of src.sections) {
      if (!sec || !sectionEnabled(sec.key)) continue;
      if (sec.title) parts.push(wPara(sec.title, { style: 'Heading2', bold: true, size: 26, color: '0B5D4F', spaceAfter: 80 }));
      for (const p of Array.isArray(sec.paragraphs) ? sec.paragraphs : []) {
        if (String(p ?? '').trim()) parts.push(wPara(String(p), { size: 22, spaceAfter: 80 }));
      }
      if (sec.table) parts.push(wTable(sec.table, tpl));
      for (const tb of Array.isArray(sec.tables) ? sec.tables : []) {
        if (tb?.title) parts.push(wPara(tb.title, { bold: true, size: 22, color: '0B5D4F', spaceAfter: 60 }));
        if (tb) parts.push(wTable(tb, tpl));
      }
    }
  } else if (Array.isArray(src.tables) && src.tables.length) {
    for (const tb of src.tables) {
      if (!tb || !sectionEnabled(tb.sectionKey)) continue;
      if (tb.title) parts.push(wPara(tb.title, { style: 'Heading2', bold: true, size: 24, color: '0B5D4F', spaceAfter: 60 }));
      parts.push(wTable(tb, tpl));
    }
  } else if (Array.isArray(src.headers) || Array.isArray(src.rows)) {
    parts.push(wTable({ headers: src.headers || [], rows: src.rows || [] }, tpl));
  }

  if (Array.isArray(src.paragraphs) && src.paragraphs.length) {
    for (const p of src.paragraphs) {
      if (String(p ?? '').trim()) parts.push(wPara(String(p), { size: 22, spaceAfter: 80 }));
    }
  } else if (typeof src.text === 'string' && src.text.trim()) {
    for (const line of src.text.trim().split(/\r?\n/)) {
      if (line.trim()) parts.push(wPara(line.trim(), { size: 22, spaceAfter: 80 }));
    }
  }

  if (tpl.showFooter && footerText) {
    parts.push(wPara(footerText, { size: 18, color: '64748B', align: 'center', spaceAfter: 120 }));
  }
  if (tpl.showSignatures) {
    parts.push(wSignatures());
  }

  const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const CT_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';
  const CORE_NS = 'http://schemas.openxmlformats.org/package/2006/metadata/core-properties';
  const DOC_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

  return {
    '[Content_Types].xml':
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
      + `<Types xmlns="${CT_NS}">`
      + `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`
      + `<Default Extension="xml" ContentType="application/xml"/>`
      + `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>`
      + `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>`
      + `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>`
      + `</Types>`,
    '_rels/.rels':
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
      + `<Relationships xmlns="${REL_NS}">`
      + `<Relationship Id="rId1" Type="${DOC_REL}/officeDocument" Target="word/document.xml"/>`
      + `<Relationship Id="rId2" Type="${REL_NS}/metadata/core-properties" Target="docProps/core.xml"/>`
      + `</Relationships>`,
    'word/_rels/document.xml.rels':
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
      + `<Relationships xmlns="${REL_NS}">`
      + `<Relationship Id="rId1" Type="${DOC_REL}/styles" Target="styles.xml"/>`
      + `</Relationships>`,
    'word/styles.xml':
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
      + `<w:styles xmlns:w="${W_NS}">`
      + `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Cairo" w:hAnsi="Cairo" w:cs="Cairo" w:eastAsia="Cairo"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:rtl/><w:lang w:val="ar-SA" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>`
      + `<w:pPrDefault><w:pPr><w:bidi/><w:jc w:val="right"/></w:pPr></w:pPrDefault></w:docDefaults>`
      + `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:bidi/><w:jc w:val="right"/></w:pPr></w:style>`
      + `<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:bidi/><w:jc w:val="right"/><w:spacing w:after="100"/></w:pPr><w:rPr><w:rFonts w:ascii="Cairo" w:hAnsi="Cairo" w:cs="Cairo" w:eastAsia="Cairo"/><w:b/><w:bCs/><w:color w:val="0B5D4F"/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr></w:style>`
      + `<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:pPr><w:bidi/><w:jc w:val="right"/><w:spacing w:after="80"/></w:pPr><w:rPr><w:rFonts w:ascii="Cairo" w:hAnsi="Cairo" w:cs="Cairo" w:eastAsia="Cairo"/><w:b/><w:bCs/><w:color w:val="0B5D4F"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:style>`
      + `</w:styles>`,
    'word/document.xml':
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
      + `<w:document xmlns:w="${W_NS}"><w:body>${parts.join('')}`
      + `<w:sectPr><w:pgSz w:w="${pgW}" w:h="${pgH}" w:orient="${tpl.orientation}"/>`
      + `<w:pgMar w:top="${mar}" w:right="${mar}" w:bottom="${mar}" w:left="${mar}" w:header="454" w:footer="454" w:gutter="0"/>`
      + `<w:bidi/></w:sectPr></w:body></w:document>`,
    'docProps/core.xml':
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
      + `<cp:coreProperties xmlns:cp="${CORE_NS}" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">`
      + `<dc:title>${escapeXml(title)}</dc:title>`
      + `<dc:creator>Halaqati</dc:creator>`
      + `<dcterms:created xsi:type="dcterms:W3CDTF">${escapeXml(created)}</dcterms:created>`
      + `<dcterms:modified xsi:type="dcterms:W3CDTF">${escapeXml(created)}</dcterms:modified>`
      + `</cp:coreProperties>`,
  };
}

export async function buildDocxBlob(snapshot, JSZipCtor, templateOverride = null) {
  if (typeof JSZipCtor !== 'function') {
    throw new Error('مكتبة JSZip غير متاحة لإنشاء مستند Word (.docx)');
  }
  const zip = new JSZipCtor();
  const entries = buildDocxEntries(snapshot, templateOverride);
  for (const [name, xml] of Object.entries(entries)) {
    zip.file(name, xml);
  }
  return await zip.generateAsync({ type: 'blob', mimeType: DOCX_MIME });
}
