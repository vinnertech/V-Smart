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

  return {
    loadPdfLib,
    loadPdfJs,
    loadJSZip,
    loadXLSX,
    loadMammoth,
    loadMarked,
    sanitizeEntryName,
    buildDocxBlobFromHtml,
    numberToWords,
    calculateGst,
    UNIT_DEFS,
    convertUnit
  };
})();
