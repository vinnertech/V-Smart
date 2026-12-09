/**
 * V-SmartApp by VinnerTECH - Shared Offline Studio Core
 * Reusable lazy-loaders for local vendor libs, OOXML DOCX builder, Number-to-Words,
 * GST & Unit conversion engines, and safe ZIP/filename helpers.
 */
window.SPT = window.SPT || {};

window.SPT.StudioCore = (() => {
  'use strict';

  const { Utils } = window.SPT;

  // ==================== OFFLINE VENDOR LAZY LOADERS ====================
  async function loadPdfLib() {
    if (typeof window.PDFLib !== 'undefined') return window.PDFLib;
    await Utils.loadScriptOnce('./vendor/pdf-lib.min.js');
    if (typeof window.PDFLib === 'undefined') throw new Error('PDFLib failed to initialize.');
    return window.PDFLib;
  }

  async function loadPdfJs() {
    if (typeof window.pdfjsLib !== 'undefined') return window.pdfjsLib;
    await Utils.loadScriptOnce('./vendor/pdf.min.js');
    if (typeof window.pdfjsLib === 'undefined') throw new Error('PDF.js failed to initialize.');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.js';
    return window.pdfjsLib;
  }

  async function loadJSZip() {
    if (typeof window.JSZip !== 'undefined') return window.JSZip;
    await Utils.loadScriptOnce('./vendor/jszip.min.js');
    if (typeof window.JSZip === 'undefined') throw new Error('JSZip failed to initialize.');
    return window.JSZip;
  }

  async function loadXLSX() {
    if (typeof window.XLSX !== 'undefined') return window.XLSX;
    await Utils.loadScriptOnce('./vendor/xlsx.full.min.js');
    if (typeof window.XLSX === 'undefined') throw new Error('SheetJS (XLSX) failed to initialize.');
    return window.XLSX;
  }

  async function loadMammoth() {
    if (typeof window.mammoth !== 'undefined') return window.mammoth;
    await Utils.loadScriptOnce('./vendor/mammoth.browser.min.js');
    if (typeof window.mammoth === 'undefined') throw new Error('Mammoth.js failed to initialize.');
    return window.mammoth;
  }

  async function loadMarked() {
    if (typeof window.marked !== 'undefined') return window.marked;
    await Utils.loadScriptOnce('./vendor/marked.min.js');
    if (typeof window.marked === 'undefined') throw new Error('Marked.js failed to initialize.');
    return window.marked;
  }

  // ==================== SAFE FILENAME & PATH SANITIZER ====================
  function sanitizeEntryName(name) {
    const clean = String(name || 'file')
      .replace(/\\/g, '/')
      .split('/')
      .filter((seg) => seg && seg !== '.' && seg !== '..')
      .join('/');
    return clean || 'file';
  }

  // ==================== GENUINE OOXML DOCX BUILDER (via JSZip) ====================
  function escapeXml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function htmlToDocxParagraphXml(html) {
    const doc = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html');
    const blocks = [];

    const buildRuns = (node, state = {}) => {
      if (node.nodeType === 3) {
        const txt = node.nodeValue || '';
        if (!txt) return '';
        const rPr = [];
        if (state.bold) rPr.push('<w:b/>');
        if (state.italic) rPr.push('<w:i/>');
        if (state.underline) rPr.push('<w:u w:val="single"/>');
        if (state.strike) rPr.push('<w:strike/>');
        const rPrXml = rPr.length ? `<w:rPr>${rPr.join('')}</w:rPr>` : '';
        return `<w:r>${rPrXml}<w:t xml:space="preserve">${escapeXml(txt)}</w:t></w:r>`;
      }
      if (node.nodeType !== 1) return '';
      const tag = node.tagName.toUpperCase();
      if (tag === 'BR') return '<w:r><w:br/></w:r>';
      const next = {
        bold: state.bold || tag === 'B' || tag === 'STRONG',
        italic: state.italic || tag === 'I' || tag === 'EM',
        underline: state.underline || tag === 'U',
        strike: state.strike || tag === 'S' || tag === 'STRIKE' || tag === 'DEL'
      };
      let out = '';
      for (const ch of node.childNodes) out += buildRuns(ch, next);
      return out;
    };

    const walk = (el) => {
      for (const node of el.childNodes) {
        if (node.nodeType === 3) {
          const t = node.nodeValue.trim();
          if (t) blocks.push(`<w:p><w:r><w:t xml:space="preserve">${escapeXml(t)}</w:t></w:r></w:p>`);
          continue;
        }
        if (node.nodeType !== 1) continue;
        const tag = node.tagName.toUpperCase();
        if (['H1', 'H2', 'H3', 'H4'].includes(tag)) {
          const sz = tag === 'H1' ? 40 : tag === 'H2' ? 32 : tag === 'H3' ? 28 : 24;
          const inner = buildRuns(node, { bold: true });
          blocks.push(`<w:p><w:r><w:rPr><w:b/><w:sz w:val="${sz}"/></w:rPr></w:r>${inner}</w:p>`);
        } else if (tag === 'UL' || tag === 'OL') {
          let idx = 1;
          for (const li of node.querySelectorAll(':scope > li')) {
            const prefix = tag === 'OL' ? `${idx++}. ` : '• ';
            blocks.push(`<w:p><w:r><w:t xml:space="preserve">${escapeXml(prefix)}</w:t></w:r>${buildRuns(li)}</w:p>`);
          }
        } else if (tag === 'TABLE') {
          const rows = Array.from(node.querySelectorAll('tr'));
          if (rows.length) {
            const trXml = rows.map((tr) => {
              const cells = Array.from(tr.querySelectorAll('th,td'));
              const tcXml = cells.map((td) => `<w:tc><w:p>${buildRuns(td, { bold: td.tagName === 'TH' })}</w:p></w:tc>`).join('');
              return `<w:tr>${tcXml}</w:tr>`;
            }).join('');
            blocks.push(`<w:tbl><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="CCCCCC"/><w:left w:val="single" w:sz="4" w:color="CCCCCC"/><w:bottom w:val="single" w:sz="4" w:color="CCCCCC"/><w:right w:val="single" w:sz="4" w:color="CCCCCC"/><w:insideH w:val="single" w:sz="4" w:color="CCCCCC"/><w:insideV w:val="single" w:sz="4" w:color="CCCCCC"/></w:tblBorders></w:tblPr>${trXml}</w:tbl>`);
          }
        } else if (['P', 'DIV', 'BLOCKQUOTE', 'PRE', 'LI'].includes(tag)) {
          const align = node.style?.textAlign;
          const jc = align && ['center', 'right', 'both', 'justify'].includes(align)
            ? `<w:pPr><w:jc w:val="${align === 'justify' ? 'both' : align}"/></w:pPr>`
            : '';
          blocks.push(`<w:p>${jc}${buildRuns(node)}</w:p>`);
        } else {
          walk(node);
        }
      }
    };

    walk(doc.body);
    if (!blocks.length) blocks.push('<w:p><w:r><w:t></w:t></w:r></w:p>');
    return blocks.join('');
  }

  async function buildDocxBlobFromHtml(html) {
    const JSZip = await loadJSZip();
    const zip = new JSZip();
    const bodyXml = htmlToDocxParagraphXml(html);

    zip.file('[Content_Types].xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
      + '</Types>'
    );

    zip.folder('_rels').file('.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
      + '</Relationships>'
    );

    zip.folder('word').file('document.xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
      + `<w:body>${bodyXml}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body>`
      + '</w:document>'
    );

    const u8 = await zip.generateAsync({ type: 'uint8array' });
    return new Blob([u8], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    });
  }

  // ==================== NUMBER TO WORDS (INDIAN & INTERNATIONAL) ====================
  const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function threeDigitsToWords(n) {
    let s = '';
    const h = Math.floor(n / 100);
    const rem = n % 100;
    if (h > 0) s += `${ONES[h]} Hundred `;
    if (rem > 0) {
      s += rem < 20 ? ONES[rem] : `${TENS[Math.floor(rem / 10)]}${rem % 10 ? ` ${ONES[rem % 10]}` : ''}`;
    }
    return s.trim();
  }

  function twoDigitsToWords(n) {
    if (n === 0) return '';
    return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
  }

  function numberToWords(amount, { system = 'indian', currency = true, majorUnit = 'Rupees', minorUnit = 'Paise' } = {}) {
    const num = Number(amount);
    if (!Number.isFinite(num)) return 'Invalid number';
    const negative = num < 0;
    const abs = Math.abs(num);
    const intPart = Math.floor(abs);
    const decPart = Math.round((abs - intPart) * 100);

    const convertInt = (n) => {
      if (n === 0) return 'Zero';
      if (system === 'indian') {
        const parts = [];
        const kharab = Math.floor(n / 1e11); n %= 1e11;
        const arab = Math.floor(n / 1e9); n %= 1e9;
        const crore = Math.floor(n / 1e7); n %= 1e7;
        const lakh = Math.floor(n / 1e5); n %= 1e5;
        const thousand = Math.floor(n / 1e3); n %= 1e3;
        const hundred = n;
        if (kharab) parts.push(`${twoDigitsToWords(kharab)} Kharab`);
        if (arab) parts.push(`${twoDigitsToWords(arab)} Arab`);
        if (crore) parts.push(`${threeDigitsToWords(crore)} Crore`);
        if (lakh) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
        if (thousand) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
        if (hundred) parts.push(threeDigitsToWords(hundred));
        return parts.join(' ').trim();
      }
      const scales = ['', 'Thousand', 'Million', 'Billion', 'Trillion'];
      const parts = [];
      let idx = 0;
      let val = n;
      while (val > 0 && idx < scales.length) {
        const chunk = val % 1000;
        if (chunk > 0) parts.unshift(`${threeDigitsToWords(chunk)}${scales[idx] ? ` ${scales[idx]}` : ''}`);
        val = Math.floor(val / 1000);
        idx++;
      }
      return parts.join(' ').trim();
    };

    let res = convertInt(intPart);
    if (currency) {
      res += ` ${majorUnit}`;
      if (decPart > 0) res += ` and ${twoDigitsToWords(decPart)} ${minorUnit}`;
      res += ' Only';
    } else if (decPart > 0) {
      res += ` Point ${String(decPart).padStart(2, '0').split('').map((d) => ONES[Number(d)] || 'Zero').join(' ')}`;
    }
    return negative ? `Minus ${res}` : res;
  }

  // ==================== GST & PERCENTAGE ENGINE ====================
  function calculateGst({ amount, rate, mode = 'exclusive' }) {
    const val = Number(amount) || 0;
    const r = Math.max(0, Number(rate) || 0);
    let taxable = 0;
    let gst = 0;
    let total = 0;
    if (mode === 'inclusive') {
      taxable = val / (1 + r / 100);
      gst = val - taxable;
      total = val;
    } else {
      taxable = val;
      gst = (val * r) / 100;
      total = taxable + gst;
    }
    const round2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
    const half = round2(gst / 2);
    return {
      taxable: round2(taxable),
      gst: round2(gst),
      cgst: half,
      sgst: round2(gst - half),
      igst: round2(gst),
      total: round2(total)
    };
  }

  // ==================== UNIT & MEASUREMENT ENGINE ====================
  const UNIT_DEFS = {
    length: {
      label: 'Length',
      base: 'm',
      units: {
        mm: { name: 'Millimeter (mm)', factor: 0.001 },
        cm: { name: 'Centimeter (cm)', factor: 0.01 },
        m: { name: 'Meter (m)', factor: 1 },
        km: { name: 'Kilometer (km)', factor: 1000 },
        in: { name: 'Inch (in)', factor: 0.0254 },
        ft: { name: 'Foot (ft)', factor: 0.3048 },
        yd: { name: 'Yard (yd)', factor: 0.9144 },
        mi: { name: 'Mile (mi)', factor: 1609.344 }
      }
    },
    weight: {
      label: 'Weight',
      base: 'kg',
      units: {
        mg: { name: 'Milligram (mg)', factor: 0.000001 },
        g: { name: 'Gram (g)', factor: 0.001 },
        kg: { name: 'Kilogram (kg)', factor: 1 },
        t: { name: 'Metric Tonne (t)', factor: 1000 },
        lb: { name: 'Pound (lb)', factor: 0.45359237 },
        oz: { name: 'Ounce (oz)', factor: 0.0283495231 }
      }
    },
    area: {
      label: 'Area / Land',
      base: 'sqft',
      units: {
        sqft: { name: 'Square Feet (sq.ft)', factor: 1 },
        sqm: { name: 'Square Meter (sq.m)', factor: 10.7639104 },
        sqyd: { name: 'Square Yard (sq.yd)', factor: 9 },
        acre: { name: 'Acre', factor: 43560 },
        hectare: { name: 'Hectare', factor: 107639.104 },
        guntha: { name: 'Guntha (1089 sq.ft)', factor: 1089 },
        bigha: { name: 'Bigha (Configurable, default 27225 sq.ft)', factor: 27225 }
      }
    },
    volume: {
      label: 'Volume',
      base: 'l',
      units: {
        ml: { name: 'Milliliter (ml)', factor: 0.001 },
        l: { name: 'Liter (L)', factor: 1 },
        m3: { name: 'Cubic Meter (m³)', factor: 1000 },
        gal: { name: 'US Gallon (gal)', factor: 3.785411784 }
      }
    },
    digital: {
      label: 'Digital Storage',
      base: 'byte',
      units: {
        bit: { name: 'Bit', factor: 0.125 },
        byte: { name: 'Byte', factor: 1 },
        kb: { name: 'Kilobyte (KB, 1024)', factor: 1024 },
        mb: { name: 'Megabyte (MB)', factor: 1048576 },
        gb: { name: 'Gigabyte (GB)', factor: 1073741824 },
        tb: { name: 'Terabyte (TB)', factor: 1099511627776 }
      }
    },
    temperature: {
      label: 'Temperature',
      base: 'c',
      units: {
        c: { name: 'Celsius (°C)' },
        f: { name: 'Fahrenheit (°F)' },
        k: { name: 'Kelvin (K)' }
      }
    }
  };

  function convertUnit(category, value, from, to, customBighaSqft = 27225) {
    const val = Number(value);
    if (!Number.isFinite(val)) return NaN;
    if (category === 'temperature') {
      let c = val;
      if (from === 'f') c = (val - 32) * (5 / 9);
      else if (from === 'k') c = val - 273.15;
      if (to === 'c') return c;
      if (to === 'f') return (c * 9) / 5 + 32;
      if (to === 'k') return c + 273.15;
      return c;
    }
    const cat = UNIT_DEFS[category];
    if (!cat) return NaN;
    const fFactor = (category === 'area' && from === 'bigha') ? (Number(customBighaSqft) || 27225) : cat.units[from]?.factor;
    const tFactor = (category === 'area' && to === 'bigha') ? (Number(customBighaSqft) || 27225) : cat.units[to]?.factor;
    if (!fFactor || !tFactor) return NaN;
    return (val * fFactor) / tFactor;
  }

  const loadedCss = new Set();
  function loadCssOnce(href) {
    if (loadedCss.has(href)) return;
    loadedCss.add(href);
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.appendChild(link);
  }

  let cmPromise = null;
  async function loadCodeMirror() {
    if (typeof window.CodeMirror !== 'undefined') return window.CodeMirror;
    if (cmPromise) return cmPromise;
    cmPromise = (async () => {
      loadCssOnce('./vendor/codemirror/codemirror.min.css');
      loadCssOnce('./vendor/codemirror/dracula.min.css');
      loadCssOnce('./vendor/codemirror/foldgutter.min.css');
      await Utils.loadScriptOnce('./vendor/codemirror/codemirror.min.js');
      await Promise.all([
        Utils.loadScriptOnce('./vendor/codemirror/xml.min.js'),
        Utils.loadScriptOnce('./vendor/codemirror/javascript.min.js'),
        Utils.loadScriptOnce('./vendor/codemirror/css.min.js'),
        Utils.loadScriptOnce('./vendor/codemirror/htmlmixed.min.js'),
        Utils.loadScriptOnce('./vendor/codemirror/markdown.min.js'),
        Utils.loadScriptOnce('./vendor/codemirror/sql.min.js'),
        Utils.loadScriptOnce('./vendor/codemirror/clike.min.js'),
        Utils.loadScriptOnce('./vendor/codemirror/php.min.js'),
        Utils.loadScriptOnce('./vendor/codemirror/closebrackets.min.js'),
        Utils.loadScriptOnce('./vendor/codemirror/matchbrackets.min.js'),
        Utils.loadScriptOnce('./vendor/codemirror/foldcode.min.js'),
        Utils.loadScriptOnce('./vendor/codemirror/foldgutter.min.js')
      ]);
      if (typeof window.CodeMirror === 'undefined') throw new Error('CodeMirror failed to initialize.');
      return window.CodeMirror;
    })();
    return cmPromise;
  }

  // ==================== SHARED MULTI-PAGE PDF ENGINE ====================
  const PAGE_SIZES = {
    a4: [595.28, 841.89],
    a5: [419.53, 595.28],
    letter: [612, 792]
  };

  function toWinAnsiSafe(str) {
    // PDFLib StandardFonts support WinAnsi; replace unsupported chars cleanly so encodeText never crashes
    return String(str ?? '')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/\u2022/g, '*')
      .replace(/\u20B9/g, 'Rs.')
      .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
  }

  function wrapLine(text, font, size, maxWidth) {
    const words = toWinAnsiSafe(text).split(/\s+/).filter(Boolean);
    if (!words.length) return [''];
    const lines = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (font.widthOfTextAtSize(test, size) <= maxWidth) {
        cur = test;
      } else {
        if (cur) lines.push(cur);
        // Break oversized single word if needed
        if (font.widthOfTextAtSize(w, size) > maxWidth) {
          let chunk = '';
          for (const ch of w) {
            if (font.widthOfTextAtSize(chunk + ch, size) > maxWidth) {
              if (chunk) lines.push(chunk);
              chunk = ch;
            } else chunk += ch;
          }
          cur = chunk;
        } else {
          cur = w;
        }
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  async function exportDocumentPdf({
    html = '',
    title = 'Document',
    pageSize = 'a4',
    orientation = 'portrait',
    marginPt = 42,
    headerText = '',
    footerText = '',
    showPageNumbers = true
  } = {}) {
    const PDFLib = await loadPdfLib();
    const pdfDoc = await PDFLib.PDFDocument.create();
    const fontReg = await pdfDoc.embedFont(PDFLib.StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(PDFLib.StandardFonts.HelveticaBold);

    const base = PAGE_SIZES[pageSize] || PAGE_SIZES.a4;
    const pageW = orientation === 'landscape' ? base[1] : base[0];
    const pageH = orientation === 'landscape' ? base[0] : base[1];
    const m = Math.max(20, Number(marginPt) || 42);
    const usableW = pageW - m * 2;
    const topStart = pageH - m - (headerText ? 16 : 0);
    const bottomLimit = m + (footerText || showPageNumbers ? 18 : 0);

    let page = pdfDoc.addPage([pageW, pageH]);
    let y = topStart;

    const newPage = () => {
      page = pdfDoc.addPage([pageW, pageH]);
      y = topStart;
    };

    const ensureSpace = (neededH) => {
      if (y - neededH < bottomLimit) newPage();
    };

    const parsed = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html');

    const drawTextBlock = (text, size, bold = false, extraGap = 5) => {
      const f = bold ? fontBold : fontReg;
      const lineH = size * 1.38;
      const wrapped = wrapLine(text, f, size, usableW);
      for (const ln of wrapped) {
        ensureSpace(lineH);
        page.drawText(ln, { x: m, y: y - size, size, font: f, color: PDFLib.rgb(0.1, 0.1, 0.12) });
        y -= lineH;
      }
      y -= extraGap;
    };

    const drawTable = (tableEl) => {
      const rows = Array.from(tableEl.querySelectorAll('tr'));
      if (!rows.length) return;
      const colCount = Math.max(1, ...rows.map((r) => r.querySelectorAll('th,td').length));
      const colW = usableW / colCount;
      for (const tr of rows) {
        const cells = Array.from(tr.querySelectorAll('th,td'));
        const isHdr = cells.some((c) => c.tagName === 'TH');
        const cellLines = cells.map((c) => wrapLine(c.textContent || '', isHdr ? fontBold : fontReg, 9.5, colW - 8));
        const maxLines = Math.max(1, ...cellLines.map((l) => l.length));
        const rowH = maxLines * 13 + 8;
        ensureSpace(rowH);
        cells.forEach((_, idx) => {
          const cx = m + idx * colW;
          page.drawRectangle({
            x: cx,
            y: y - rowH,
            width: colW,
            height: rowH,
            borderColor: PDFLib.rgb(0.75, 0.78, 0.82),
            borderWidth: 0.7,
            color: isHdr ? PDFLib.rgb(0.94, 0.96, 0.98) : undefined
          });
          let cy = y - 12;
          for (const ln of cellLines[idx]) {
            page.drawText(ln, { x: cx + 4, y: cy, size: 9.5, font: isHdr ? fontBold : fontReg });
            cy -= 13;
          }
        });
        y -= rowH;
      }
      y -= 8;
    };

    const drawImage = async (imgEl) => {
      const src = imgEl.getAttribute('src') || '';
      if (!src.startsWith('data:image/')) return;
      try {
        const img = new Image();
        await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = src; });
        const c = document.createElement('canvas');
        c.width = img.naturalWidth || 300;
        c.height = img.naturalHeight || 200;
        c.getContext('2d').drawImage(img, 0, 0);
        const blob = await new Promise((res) => c.toBlob(res, 'image/png', 1));
        const embedded = await pdfDoc.embedPng(await blob.arrayBuffer());
        const scale = Math.min(1, usableW / embedded.width, 260 / embedded.height);
        const w = embedded.width * scale;
        const h = embedded.height * scale;
        ensureSpace(h + 8);
        page.drawImage(embedded, { x: m, y: y - h, width: w, height: h });
        y -= (h + 10);
      } catch (_) {}
    };

    const walk = async (root) => {
      for (const node of root.childNodes) {
        if (node.nodeType === 3) {
          const t = (node.nodeValue || '').trim();
          if (t) drawTextBlock(t, 11, false, 4);
          continue;
        }
        if (node.nodeType !== 1) continue;
        const tag = node.tagName.toUpperCase();
        if (node.classList?.contains('spt-page-break') || (tag === 'HR' && node.classList?.contains('page-break'))) {
          newPage();
        } else if (tag === 'HR') {
          ensureSpace(12);
          page.drawLine({ start: { x: m, y: y - 4 }, end: { x: pageW - m, y: y - 4 }, thickness: 0.7, color: PDFLib.rgb(0.8, 0.8, 0.8) });
          y -= 12;
        } else if (tag === 'H1') drawTextBlock(node.textContent || '', 18, true, 7);
        else if (tag === 'H2') drawTextBlock(node.textContent || '', 15, true, 6);
        else if (tag === 'H3' || tag === 'H4') drawTextBlock(node.textContent || '', 13, true, 5);
        else if (tag === 'TABLE') drawTable(node);
        else if (tag === 'IMG') await drawImage(node);
        else if (tag === 'UL' || tag === 'OL') {
          let idx = 1;
          for (const li of node.querySelectorAll(':scope > li')) {
            const pfx = tag === 'OL' ? `${idx++}. ` : '* ';
            drawTextBlock(pfx + (li.textContent || ''), 11, false, 3);
          }
        } else if (['P', 'DIV', 'BLOCKQUOTE', 'PRE', 'LI'].includes(tag)) {
          if (node.querySelector && node.querySelector('img,table,.spt-page-break')) {
            await walk(node);
          } else {
            const t = (node.textContent || '').trim();
            if (t) drawTextBlock(t, 11, false, 5);
          }
        } else {
          await walk(node);
        }
      }
    };

    await walk(parsed.body);

    const pages = pdfDoc.getPages();
    const total = pages.length;
    pages.forEach((pg, i) => {
      if (headerText) {
        pg.drawText(toWinAnsiSafe(headerText), { x: m, y: pageH - m + 4, size: 8.5, font: fontReg, color: PDFLib.rgb(0.45, 0.45, 0.48) });
      }
      if (footerText) {
        pg.drawText(toWinAnsiSafe(footerText), { x: m, y: m - 12, size: 8.5, font: fontReg, color: PDFLib.rgb(0.45, 0.45, 0.48) });
      }
      if (showPageNumbers) {
        const label = `Page ${i + 1} of ${total}`;
        const lw = fontReg.widthOfTextAtSize(label, 8.5);
        pg.drawText(label, { x: pageW - m - lw, y: m - 12, size: 8.5, font: fontReg, color: PDFLib.rgb(0.45, 0.45, 0.48) });
      }
    });

    const bytes = await pdfDoc.save();
    return { bytes, pageCount: total, blob: new Blob([bytes], { type: 'application/pdf' }) };
  }

  async function exportTablePdf({
    sheets = [],
    pageSize = 'a4',
    orientation = 'landscape',
    marginPt = 28,
    repeatHeader = true,
    title = ''
  } = {}) {
    const PDFLib = await loadPdfLib();
    const pdfDoc = await PDFLib.PDFDocument.create();
    const fontReg = await pdfDoc.embedFont(PDFLib.StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(PDFLib.StandardFonts.HelveticaBold);

    const base = PAGE_SIZES[pageSize] || PAGE_SIZES.a4;
    const pageW = orientation === 'landscape' ? base[1] : base[0];
    const pageH = orientation === 'landscape' ? base[0] : base[1];
    const m = Math.max(16, Number(marginPt) || 28);
    const usableW = pageW - m * 2;
    const minColW = 68;
    const maxColsPerSlice = Math.max(1, Math.floor(usableW / minColW));
    const rowH = 18;
    const topStart = pageH - m - 20;
    const bottomLimit = m + 18;

    for (const sheet of sheets) {
      const rows = sheet.rows || [];
      if (!rows.length) continue;
      const totalCols = Math.max(1, ...rows.map((r) => r.length));

      // Split columns horizontally into slices so wide sheets (e.g. 20 cols) never clip!
      for (let cStart = 0; cStart < totalCols; cStart += maxColsPerSlice) {
        const cEnd = Math.min(totalCols, cStart + maxColsPerSlice);
        const sliceCols = cEnd - cStart;
        const colW = usableW / sliceCols;

        let page = pdfDoc.addPage([pageW, pageH]);
        let y = topStart;

        const drawHeaderBanner = () => {
          const hdr = `${title ? `${title} - ` : ''}${sheet.name || 'Sheet'} (Cols ${cStart + 1}-${cEnd})`;
          page.drawText(toWinAnsiSafe(hdr), { x: m, y: pageH - m + 2, size: 9.5, font: fontBold, color: PDFLib.rgb(0.2, 0.25, 0.35) });
        };

        const drawRow = (rowArr, isHeaderRow) => {
          for (let ci = 0; ci < sliceCols; ci++) {
            const cx = m + ci * colW;
            const raw = toWinAnsiSafe(rowArr[cStart + ci] ?? '');
            const f = isHeaderRow ? fontBold : fontReg;
            let txt = raw;
            while (txt.length > 1 && f.widthOfTextAtSize(txt, 8.5) > colW - 6) {
              txt = txt.slice(0, -1);
            }
            page.drawRectangle({
              x: cx,
              y: y - rowH,
              width: colW,
              height: rowH,
              borderColor: PDFLib.rgb(0.8, 0.82, 0.85),
              borderWidth: 0.5,
              color: isHeaderRow ? PDFLib.rgb(0.92, 0.95, 0.98) : undefined
            });
            if (txt) page.drawText(txt, { x: cx + 3, y: y - 12.5, size: 8.5, font: f });
          }
          y -= rowH;
        };

        drawHeaderBanner();
        if (repeatHeader && rows.length > 0) drawRow(rows[0], true);

        const startRowIdx = repeatHeader ? 1 : 0;
        for (let r = startRowIdx; r < rows.length; r++) {
          if (y - rowH < bottomLimit) {
            page = pdfDoc.addPage([pageW, pageH]);
            y = topStart;
            drawHeaderBanner();
            if (repeatHeader && rows.length > 0) drawRow(rows[0], true);
          }
          drawRow(rows[r], false);
        }
      }
    }

    const pages = pdfDoc.getPages();
    if (!pages.length) pdfDoc.addPage([pageW, pageH]);
    const allPages = pdfDoc.getPages();
    const total = allPages.length;
    allPages.forEach((pg, i) => {
      const label = `Page ${i + 1} of ${total}`;
      const lw = fontReg.widthOfTextAtSize(label, 8.5);
      pg.drawText(label, { x: pageW - m - lw, y: m - 12, size: 8.5, font: fontReg, color: PDFLib.rgb(0.45, 0.45, 0.48) });
    });

    const bytes = await pdfDoc.save();
    return { bytes, pageCount: total, blob: new Blob([bytes], { type: 'application/pdf' }) };
  }

  // ==================== SHARED CLIPBOARD SERVICE (WORD / EXCEL) ====================
  function parseTabularData({ html = '', text = '' } = {}) {
    if (html && /<table[\s>]/i.test(html) && typeof DOMParser !== 'undefined') {
      try {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const table = doc.querySelector('table');
        if (table) {
          const rows = Array.from(table.querySelectorAll('tr')).map((tr) =>
            Array.from(tr.querySelectorAll('th,td')).map((cell) => String(cell.textContent || '').replace(/\s+/g, ' ').trim())
          ).filter((r) => r.length > 0);
          if (rows.length > 0) return rows;
        }
      } catch (_) {}
    }

    const raw = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    if (!raw.trim()) return [];
    const lines = raw.split('\n');
    // Trim trailing empty newline typical of Excel/Sheets copy
    if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();

    if (raw.includes('\t')) {
      return lines.map((ln) => ln.split('\t').map((c) => c.trim()));
    }
    if (lines.length >= 1 && lines.some((ln) => ln.includes(','))) {
      const csvRows = Utils.parseCsv(lines.join('\n'));
      if (csvRows.length) return csvRows;
    }
    return lines.map((ln) => [ln]);
  }

  function buildTableClipboardPayload(rows2d) {
    const tsv = rows2d.map((r) => r.map((c) => String(c ?? '').replace(/\t|\r|\n/g, ' ')).join('\t')).join('\n');
    const html = `<table class="table table-bordered table-sm my-2" style="border-collapse:collapse;width:100%;"><tbody>${rows2d.map((r, ri) =>
      `<tr>${r.map((c) => `<${ri === 0 ? 'th' : 'td'} style="border:1px solid #cbd5e1;padding:4px 8px;">${Utils.escapeHtml(c)}</${ri === 0 ? 'th' : 'td'}>`).join('')}</tr>`
    ).join('')}</tbody></table>`;
    return { text: tsv, html };
  }

  function sanitizePastedHtmlForWord(html) {
    if (!html || typeof DOMParser === 'undefined') return Utils.escapeHtml(html || '');
    const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
    const ALLOWED = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'SUB', 'SUP', 'H1', 'H2', 'H3', 'H4', 'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'A', 'IMG', 'SPAN', 'DIV', 'HR', 'BLOCKQUOTE']);
    const cleanNode = (node) => {
      if (node.nodeType === 3) return;
      if (node.nodeType !== 1) { node.remove(); return; }
      const tag = node.tagName.toUpperCase();
      if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED'].includes(tag)) { node.remove(); return; }
      Array.from(node.childNodes).forEach(cleanNode);
      if (!ALLOWED.has(tag)) {
        const frag = doc.createDocumentFragment();
        while (node.firstChild) frag.appendChild(node.firstChild);
        node.replaceWith(frag);
        return;
      }
      for (const attr of Array.from(node.attributes)) {
        const name = attr.name.toLowerCase();
        if (name.startsWith('on')) node.removeAttribute(attr.name);
        else if (name === 'href' && !/^https?:|^mailto:/i.test(attr.value)) node.removeAttribute(attr.name);
        else if (name === 'src' && !/^data:image\/|^https?:/i.test(attr.value)) node.removeAttribute(attr.name);
      }
      if (tag === 'TABLE') node.className = 'table table-bordered table-sm my-2';
    };
    Array.from(doc.body.childNodes).forEach(cleanNode);
    return doc.body.innerHTML;
  }

  return {
    loadPdfLib,
    loadPdfJs,
    loadJSZip,
    loadXLSX,
    loadMammoth,
    loadMarked,
    loadCodeMirror,
    PdfEngine: { PAGE_SIZES, exportDocumentPdf, exportTablePdf },
    ClipboardService: { parseTabularData, buildTableClipboardPayload, sanitizePastedHtmlForWord },
    sanitizeEntryName,
    buildDocxBlobFromHtml,
    numberToWords,
    calculateGst,
    UNIT_DEFS,
    convertUnit
  };
})();
