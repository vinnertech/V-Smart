/**
 * V-SmartApp by VinnerTECH - Barcode Generation, Label Printing & Camera/USB/BT Scanning
 */
window.SPT = window.SPT || {};

window.SPT.ErpBarcode = (() => {
  'use strict';

  const { Utils, ErpStore } = window.SPT;

  const SUPPORTED_FORMATS = [
    { id: 'CODE128', label: 'Code 128 (Universal / Alphanumeric)' },
    { id: 'EAN13', label: 'EAN-13 (13-digit Retail)' },
    { id: 'EAN8', label: 'EAN-8 (8-digit Compact)' },
    { id: 'CODE39', label: 'Code 39' },
    { id: 'ITF14', label: 'ITF-14' }
  ];

  // Minimal pure-JS Code 128B fallback table (used only if JsBarcode CDN is unavailable offline)
  const C128B_PATTERNS = [
    '11011001100','11001101100','11001100110','10010011000','10010001100','10001001100','10011001000','10011000100',
    '10001100100','11001001000','11001000100','11000100100','10110011100','10011011100','10011001110','10111001100',
    '10011101100','10011100110','11001110010','11001011100','11001001110','11011100100','11001110100','11101101110',
    '11101001100','11100101100','11100100110','11101100100','11100110100','11100110010','11011011000','11011000110',
    '11000110110','10100011000','10001011000','10001000110','10110001000','10001101000','10001100010','11010001000',
    '11000101000','11000100010','10110111000','10110001110','10001101110','10111011000','10111000110','10001110110',
    '11101110110','11010001110','11000101110','11011101000','11011100010','11011101110','11101011000','11101000110',
    '11100010110','11101101000','11101100010','11100011010','11101111010','11001000010','11110001010','10100110000',
    '10100001100','10010110000','10010000110','10000101100','10000100110','10110010000','10110000100','10011010000',
    '10011000010','10000110100','10000110010','11000010010','11001010000','11110111010','11000010100','10001111010',
    '10100111100','10010111100','10010011110','10111100100','10011110100','10011110010','11110100100','11110010100',
    '11110010010','11011011110','11011110110','11110110110','10101111000','10100011110','10001011110','10111101000',
    '10111100010','11110101000','11110100010','10111011110','10111101110','11101011110','11110101110','11010000100',
    '11010010000','11010011100','1100011101011'
  ];

  function renderFallbackCode128Svg(text, height = 56) {
    const clean = String(text || '0000').replace(/[^\x20-\x7E]/g, '') || '0000';
    let checksum = 104;
    const codes = [104];
    for (let i = 0; i < clean.length; i++) {
      const code = clean.charCodeAt(i) - 32;
      codes.push(code);
      checksum += code * (i + 1);
    }
    codes.push(checksum % 103);
    codes.push(106);
    const bits = codes.map((c) => C128B_PATTERNS[c] || '').join('');
    const barW = 1.6;
    const quiet = 10;
    const width = Math.ceil(bits.length * barW + quiet * 2);
    let rects = '';
    for (let i = 0; i < bits.length; i++) {
      if (bits[i] === '1') {
        rects += `<rect x="${(quiet + i * barW).toFixed(2)}" y="4" width="${barW}" height="${height}" fill="#000"/>`;
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height + 22}" width="${width}" height="${height + 22}" style="background:#fff;max-width:100%;">
      <rect width="100%" height="100%" fill="#fff"/>${rects}
      <text x="${width / 2}" y="${height + 18}" text-anchor="middle" font-family="monospace" font-size="11" fill="#000">${Utils.escapeHtml(clean)}</text>
    </svg>`;
  }

  function computeEan13CheckDigit(first12) {
    let sum = 0;
    for (let i = 0; i < 12; i++) {
      const d = Number(first12[i]);
      sum += i % 2 === 0 ? d : d * 3;
    }
    return String((10 - (sum % 10)) % 10);
  }

  function isBarcodeDuplicate(code, ignoreProductId = '') {
    const target = String(code || '').trim().toLowerCase();
    if (!target) return false;
    for (const p of ErpStore.getProducts()) {
      if (p.id !== ignoreProductId && String(p.barcode || '').trim().toLowerCase() === target) return true;
      for (const v of p.variations || []) {
        if (String(v.barcode || '').trim().toLowerCase() === target) return true;
      }
    }
    return false;
  }

  function generateInternalBarcode(format = 'EAN13', sku = '') {
    let candidate = '';
    for (let tries = 0; tries < 25; tries++) {
      if (format === 'EAN13') {
        // Internal prefix 200-299 reserved by GS1 for in-store / internal use
        const body = '200' + String(Math.floor(100000000 + Math.random() * 899999999));
        candidate = body + computeEan13CheckDigit(body);
      } else if (format === 'EAN8') {
        const body = '20' + String(Math.floor(10000 + Math.random() * 89999));
        let sum = 0;
        for (let i = 0; i < 7; i++) sum += Number(body[i]) * (i % 2 === 0 ? 3 : 1);
        candidate = body + String((10 - (sum % 10)) % 10);
      } else if (sku && tries === 0) {
        candidate = String(sku).trim().toUpperCase();
      } else {
        candidate = `VSM-${Date.now().toString(36).toUpperCase().slice(-5)}${Math.floor(10 + Math.random() * 89)}`;
      }
      if (!isBarcodeDuplicate(candidate)) return candidate;
    }
    return `VSM-${Date.now().toString(36).toUpperCase()}`;
  }

  function renderBarcodeInto(containerEl, code, format = 'CODE128', opts = {}) {
    if (!containerEl) return false;
    const val = String(code || '').trim();
    if (!val) {
      containerEl.innerHTML = '<div class="small text-muted">Enter or generate a barcode</div>';
      return false;
    }
    if (typeof window.JsBarcode === 'function') {
      try {
        containerEl.innerHTML = '<svg></svg>';
        const svg = containerEl.querySelector('svg');
        window.JsBarcode(svg, val, {
          format,
          width: opts.width || 1.8,
          height: opts.height || 52,
          displayValue: opts.displayValue !== false,
          fontSize: 12,
          margin: 6,
          background: '#ffffff',
          lineColor: '#000000'
        });
        svg.style.maxWidth = '100%';
        svg.style.height = 'auto';
        return true;
      } catch (_) {
        // If format validation fails (e.g. non-13 digits for EAN13), try CODE128 via JsBarcode
        if (format !== 'CODE128') {
          try {
            window.JsBarcode(containerEl.querySelector('svg'), val, {
              format: 'CODE128',
              width: opts.width || 1.8,
              height: opts.height || 52,
              displayValue: true,
              fontSize: 12,
              margin: 6,
              background: '#ffffff',
              lineColor: '#000000'
            });
            return true;
          } catch (_) {}
        }
      }
    }
    // Pure JS Code 128B SVG fallback
    containerEl.innerHTML = renderFallbackCode128Svg(val, opts.height || 52);
    return true;
  }

  function downloadBarcodePng(containerEl, filename = 'barcode.png') {
    const svg = containerEl?.querySelector('svg');
    if (!svg) return Utils.showToast('Generate a barcode first', 'warning');
    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(svg);
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = (img.width || 240) * 2;
      canvas.height = (img.height || 90) * 2;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      Utils.showToast('Barcode PNG downloaded', 'success');
    };
    img.src = url;
  }

  function printBarcodeLabels({ items = [], format = 'CODE128', labelSize = '50x25', showName = true, showSku = true, showPrice = true }) {
    if (!items.length) return Utils.showToast('No barcode items selected to print', 'warning');
    const win = window.open('', '_blank', 'width=850,height=700');
    if (!win) return Utils.showToast('Popup blocked — allow popups to print labels', 'warning');

    const sizeCss = labelSize === '38x25'
      ? 'width:38mm;height:25mm;padding:2mm;'
      : (labelSize === 'a4-grid' ? 'width:48mm;height:28mm;padding:2.5mm;' : 'width:50mm;height:25mm;padding:2mm;');

    const tmp = document.createElement('div');
    const labelsHtml = [];
    for (const item of items) {
      const qty = Math.max(1, Math.min(200, parseInt(item.copies, 10) || 1));
      renderBarcodeInto(tmp, item.barcode, format, { width: 1.4, height: 34 });
      const svgMarkup = tmp.innerHTML;
      for (let i = 0; i < qty; i++) {
        labelsHtml.push(`
          <div class="lbl-card">
            ${showName ? `<div class="lbl-name">${Utils.escapeHtml(item.name)}</div>` : ''}
            <div class="lbl-svg">${svgMarkup}</div>
            <div class="lbl-meta">
              ${showSku && item.sku ? `<span>${Utils.escapeHtml(item.sku)}</span>` : ''}
              ${showPrice ? `<strong>${ErpStore.formatMoney(item.price)}</strong>` : ''}
            </div>
          </div>
        `);
      }
    }

    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Barcode Labels</title>
      <style>
        body { font-family: Arial, sans-serif; margin: 6mm; background: #fff; color: #000; }
        .grid { display: flex; flex-wrap: wrap; gap: 3mm; }
        .lbl-card { ${sizeCss} border: 1px dashed #cbd5e1; box-sizing: border-box; display: flex; flex-direction: column; justify-content: space-between; align-items: center; text-align: center; page-break-inside: avoid; }
        .lbl-name { font-size: 9px; font-weight: bold; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
        .lbl-svg svg { max-width: 100%; max-height: 13mm; height: auto; }
        .lbl-meta { font-size: 8.5px; display: flex; justify-content: space-between; width: 100%; gap: 4px; }
        @media print { .lbl-card { border: none; } }
      </style>
    </head><body><div class="grid">${labelsHtml.join('')}</div><script>window.onload=function(){window.print();};</script></body></html>`;
    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  // ---- Camera Barcode Scanner Modal (Native BarcodeDetector + Html5Qrcode fallback) ----
  function openCameraScanner(onDetected) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      Utils.showToast('Camera scanning is not supported on this browser or requires HTTPS.', 'error');
      return;
    }

    let modalEl = document.getElementById('erpCamScanModal');
    if (!modalEl) {
      modalEl = document.createElement('div');
      modalEl.className = 'modal fade';
      modalEl.id = 'erpCamScanModal';
      modalEl.tabIndex = -1;
      modalEl.innerHTML = `
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content rounded-4">
            <div class="modal-header">
              <h5 class="modal-title fw-bold"><i class="bi bi-camera-video me-2 text-primary"></i>Camera Barcode Scanner</h5>
              <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
            </div>
            <div class="modal-body text-center">
              <div id="erpCamStatus" class="small text-muted mb-2">Starting camera...</div>
              <video id="erpCamVideo" playsinline autoplay muted class="w-100 rounded-3 border bg-dark" style="max-height:300px;object-fit:cover;"></video>
              <div id="erpHtml5QrRegion" class="d-none"></div>
              <div class="small text-muted mt-2">Supports EAN-13, EAN-8, UPC-A, UPC-E, Code 128, Code 39, ITF &amp; QR Code.</div>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(modalEl);
    }

    const statusEl = modalEl.querySelector('#erpCamStatus');
    const videoEl = modalEl.querySelector('#erpCamVideo');
    const qrRegionEl = modalEl.querySelector('#erpHtml5QrRegion');
    const modal = bootstrap.Modal.getOrCreateInstance(modalEl);

    let stream = null;
    let rafId = null;
    let html5Scanner = null;
    let active = true;

    const stopAll = async () => {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        stream = null;
      }
      if (html5Scanner) {
        try { await html5Scanner.stop(); } catch (_) {}
        html5Scanner = null;
      }
    };

    modalEl.addEventListener('hidden.bs.modal', stopAll, { once: true });
    modal.show();

    const handleCode = (rawCode) => {
      if (!active || !rawCode) return;
      stopAll();
      modal.hide();
      onDetected(String(rawCode).trim());
    };

    (async () => {
      if ('BarcodeDetector' in window) {
        try {
          videoEl.classList.remove('d-none');
          qrRegionEl.classList.add('d-none');
          const detector = new window.BarcodeDetector({
            formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code']
          });
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
          videoEl.srcObject = stream;
          statusEl.textContent = 'Point camera at a barcode...';
          const tick = async () => {
            if (!active) return;
            if (videoEl.readyState >= 2) {
              try {
                const barcodes = await detector.detect(videoEl);
                if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
                  handleCode(barcodes[0].rawValue);
                  return;
                }
              } catch (_) {}
            }
            rafId = requestAnimationFrame(tick);
          };
          rafId = requestAnimationFrame(tick);
          return;
        } catch (err) {
          statusEl.textContent = `Camera error: ${err.message || 'Permission denied'}`;
        }
      }

      if (typeof window.Html5Qrcode === 'function') {
        try {
          videoEl.classList.add('d-none');
          qrRegionEl.classList.remove('d-none');
          html5Scanner = new window.Html5Qrcode('erpHtml5QrRegion');
          await html5Scanner.start(
            { facingMode: 'environment' },
            { fps: 10, qrbox: { width: 250, height: 140 } },
            (decodedText) => handleCode(decodedText),
            () => {}
          );
          statusEl.textContent = 'Point camera at a barcode...';
          return;
        } catch (err) {
          statusEl.textContent = `Scanner unavailable: ${err.message || 'Camera permission denied'}`;
          return;
        }
      }

      statusEl.innerHTML = '<span class="text-danger">Camera barcode detection is not supported in this browser. Use a USB/Bluetooth scanner or manual barcode entry.</span>';
    })();
  }

  return {
    SUPPORTED_FORMATS,
    isBarcodeDuplicate,
    generateInternalBarcode,
    renderBarcodeInto,
    downloadBarcodePng,
    printBarcodeLabels,
    openCameraScanner
  };
})();
