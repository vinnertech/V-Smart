/**
 * Smart Productivity Toolkit - Shared Utilities, Security & UI Helpers
 */
window.SPT = window.SPT || {};

window.SPT.Utils = (() => {
  'use strict';

  function generateId(prefix = 'id') {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID()}`;
    }
    const rand = Math.random().toString(36).slice(2, 10);
    return `${prefix}_${Date.now().toString(36)}_${rand}`;
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const ALLOWED_TAGS = new Set([
    'P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE',
    'H1', 'H2', 'H3', 'H4', 'UL', 'OL', 'LI', 'A', 'MARK',
    'CODE', 'PRE', 'BLOCKQUOTE', 'DIV', 'SPAN', 'INPUT', 'LABEL', 'HR'
  ]);

  const ALLOWED_STYLE_PROPS = new Set(['background-color', 'color', 'text-decoration']);

  function sanitizeStyle(styleText) {
    if (!styleText) return '';
    const safeParts = [];
    const declarations = String(styleText).split(';');
    for (const decl of declarations) {
      const idx = decl.indexOf(':');
      if (idx === -1) continue;
      const prop = decl.slice(0, idx).trim().toLowerCase();
      const val = decl.slice(idx + 1).trim();
      if (ALLOWED_STYLE_PROPS.has(prop) && /^[#a-zA-Z0-9(),.\s%-]+$/.test(val) && !/url\s*\(/i.test(val)) {
        safeParts.push(`${prop}: ${val}`);
      }
    }
    return safeParts.join('; ');
  }

  function sanitizeRichHtml(dirtyHtml) {
    if (!dirtyHtml) return '';
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${dirtyHtml}</div>`, 'text/html');
    const root = doc.body.firstElementChild;
    if (!root) return '';

    function cleanNode(node) {
      const children = Array.from(node.childNodes);
      for (const child of children) {
        if (child.nodeType === Node.COMMENT_NODE) {
          child.remove();
          continue;
        }
        if (child.nodeType === Node.ELEMENT_NODE) {
          const tag = child.tagName.toUpperCase();
          if (!ALLOWED_TAGS.has(tag)) {
            if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH'].includes(tag)) {
              child.remove();
            } else {
              // Unwrap disallowed formatting containers while keeping safe text
              cleanNode(child);
              const frag = doc.createDocumentFragment();
              while (child.firstChild) frag.appendChild(child.firstChild);
              child.replaceWith(frag);
            }
            continue;
          }

          // Clean attributes
          const attrs = Array.from(child.attributes);
          for (const attr of attrs) {
            const name = attr.name.toLowerCase();
            if (name.startsWith('on')) {
              child.removeAttribute(attr.name);
              continue;
            }
            if (tag === 'A' && name === 'href') {
              if (!isValidUrl(attr.value, { allowMailto: true })) {
                child.removeAttribute('href');
              } else {
                child.setAttribute('target', '_blank');
                child.setAttribute('rel', 'noopener noreferrer');
              }
            } else if (tag === 'INPUT') {
              if (name === 'type' && attr.value.toLowerCase() === 'checkbox') {
                // allowed
              } else if (name === 'checked' || name === 'class') {
                // allowed
              } else {
                child.removeAttribute(attr.name);
              }
            } else if (name === 'style') {
              const safeStyle = sanitizeStyle(attr.value);
              if (safeStyle) child.setAttribute('style', safeStyle);
              else child.removeAttribute('style');
            } else if (name === 'class') {
              const safeClass = attr.value.replace(/[^a-zA-Z0-9_\-\s]/g, '');
              if (safeClass) child.setAttribute('class', safeClass);
              else child.removeAttribute('class');
            } else if (name === 'data-checked' && (attr.value === 'true' || attr.value === 'false')) {
              // allowed
            } else {
              child.removeAttribute(attr.name);
            }
          }

          if (tag === 'INPUT' && child.getAttribute('type') !== 'checkbox') {
            child.remove();
            continue;
          }

          cleanNode(child);
        }
      }
    }

    cleanNode(root);
    return root.innerHTML;
  }

  function stripHtml(html) {
    if (!html) return '';
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
    return (doc.body.textContent || '').replace(/\u00A0/g, ' ').trim();
  }

  function isValidUrl(value, opts = {}) {
    if (!value || typeof value !== 'string') return false;
    const trimmed = value.trim();
    if (!trimmed) return false;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return true;
      if (opts.allowMailto && parsed.protocol === 'mailto:') return true;
      return false;
    } catch (_) {
      return false;
    }
  }

  function normalizeUrl(value) {
    if (!value || typeof value !== 'string') return '';
    let trimmed = value.trim();
    if (!trimmed) return '';
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && /^[\w-]+(\.[\w-]+)+/.test(trimmed)) {
      trimmed = `https://${trimmed}`;
    }
    try {
      const u = new URL(trimmed);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      return u.href;
    } catch (_) {
      return '';
    }
  }

  function extractUrlsFromText(text) {
    if (!text || typeof text !== 'string') return [];
    const regex = /https?:\/\/[^\s<>"'`)\]]+/gi;
    const matches = text.match(regex) || [];
    const valid = [];
    const seen = new Set();
    for (const m of matches) {
      const cleaned = m.replace(/[.,;!?]+$/, '');
      if (isValidUrl(cleaned) && !seen.has(cleaned)) {
        seen.add(cleaned);
        valid.push(cleaned);
      }
    }
    return valid;
  }

  function isValidEmail(email) {
    if (!email || typeof email !== 'string') return false;
    const trimmed = email.trim();
    if (trimmed.length > 254) return false;
    return /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/.test(trimmed);
  }

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    const input = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      if (inQuotes) {
        if (ch === '"') {
          if (input[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\n') {
        row.push(field.trim());
        if (row.some((cell) => cell !== '')) rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
    row.push(field.trim());
    if (row.some((cell) => cell !== '')) rows.push(row);
    return rows;
  }

  function toCsv(headers, rows) {
    const escapeCell = (val) => {
      let s = val === null || val === undefined ? '' : String(val);
      // Prevent CSV formula injection when opened in Excel
      if (/^[=+\-@\t\r]/.test(s)) {
        s = `'${s}`;
      }
      if (/[",\n]/.test(s)) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };
    const lines = [headers.map(escapeCell).join(',')];
    for (const r of rows) {
      lines.push(r.map(escapeCell).join(','));
    }
    return lines.join('\r\n');
  }

  function getSettingsSnapshot() {
    return window.SPT.State?.settings || {
      dateFormat: 'YYYY-MM-DD',
      timeFormat: '12h'
    };
  }

  function formatDate(ts, formatOverride) {
    if (!ts) return '—';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '—';
    const fmt = formatOverride || getSettingsSnapshot().dateFormat || 'YYYY-MM-DD';
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    if (fmt === 'DD/MM/YYYY') return `${dd}/${mm}/${yyyy}`;
    if (fmt === 'MM/DD/YYYY') return `${mm}/${dd}/${yyyy}`;
    if (fmt === 'MMM DD, YYYY') return `${months[d.getMonth()]} ${dd}, ${yyyy}`;
    return `${yyyy}-${mm}-${dd}`;
  }

  function formatTime(ts, formatOverride) {
    if (!ts) return '—';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '—';
    const fmt = formatOverride || getSettingsSnapshot().timeFormat || '12h';
    const hh24 = d.getHours();
    const min = String(d.getMinutes()).padStart(2, '0');
    if (fmt === '24h') {
      return `${String(hh24).padStart(2, '0')}:${min}`;
    }
    const ampm = hh24 >= 12 ? 'PM' : 'AM';
    const hh12 = hh24 % 12 || 12;
    return `${hh12}:${min} ${ampm}`;
  }

  function formatDateTime(ts) {
    if (!ts) return '—';
    return `${formatDate(ts)} ${formatTime(ts)}`;
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
  }

  function debounce(fn, delay = 300) {
    let timer = null;
    const debounced = (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delay);
    };
    debounced.cancel = () => clearTimeout(timer);
    return debounced;
  }

  function showToast(message, type = 'info', undoCallback = null) {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const iconMap = {
      success: 'bi-check-circle-fill text-success',
      error: 'bi-exclamation-triangle-fill text-danger',
      warning: 'bi-exclamation-circle-fill text-warning',
      info: 'bi-info-circle-fill text-primary'
    };

    const toastEl = document.createElement('div');
    toastEl.className = 'spt-toast shadow-lg';
    toastEl.setAttribute('role', 'status');

    const icon = document.createElement('i');
    icon.className = `bi ${iconMap[type] || iconMap.info} fs-5 flex-shrink-0`;

    const msgSpan = document.createElement('span');
    msgSpan.className = 'spt-toast-msg flex-grow-1';
    msgSpan.textContent = message;

    toastEl.appendChild(icon);
    toastEl.appendChild(msgSpan);

    if (typeof undoCallback === 'function') {
      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'btn btn-sm btn-outline-primary ms-2 fw-semibold';
      undoBtn.textContent = 'Undo';
      undoBtn.addEventListener('click', () => {
        undoCallback();
        toastEl.remove();
      });
      toastEl.appendChild(undoBtn);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn-close btn-close-sm ms-1';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.addEventListener('click', () => toastEl.remove());
    toastEl.appendChild(closeBtn);

    container.appendChild(toastEl);
    setTimeout(() => {
      toastEl.classList.add('spt-toast-hide');
      setTimeout(() => toastEl.remove(), 250);
    }, undoCallback ? 6000 : 3500);
  }

  function confirmDialog({
    title = 'Confirm Action',
    message = 'Are you sure you want to proceed?',
    confirmText = 'Confirm',
    confirmVariant = 'danger',
    cancelText = 'Cancel'
  } = {}) {
    return new Promise((resolve) => {
      const modalEl = document.getElementById('sptConfirmModal');
      if (!modalEl) {
        resolve(window.confirm(message));
        return;
      }
      document.getElementById('sptConfirmTitle').textContent = title;
      document.getElementById('sptConfirmMessage').textContent = message;
      const okBtn = document.getElementById('sptConfirmOkBtn');
      const cancelBtn = document.getElementById('sptConfirmCancelBtn');
      okBtn.textContent = confirmText;
      okBtn.className = `btn btn-${confirmVariant}`;
      cancelBtn.textContent = cancelText;

      let settled = false;
      const modal = window.bootstrap ? window.bootstrap.Modal.getOrCreateInstance(modalEl) : null;

      const cleanup = (result) => {
        if (settled) return;
        settled = true;
        okBtn.removeEventListener('click', onOk);
        cancelBtn.removeEventListener('click', onCancel);
        modalEl.removeEventListener('hidden.bs.modal', onHide);
        if (modal) modal.hide();
        else modalEl.style.display = 'none';
        resolve(result);
      };

      const onOk = () => cleanup(true);
      const onCancel = () => cleanup(false);
      const onHide = () => cleanup(false);

      okBtn.addEventListener('click', onOk);
      cancelBtn.addEventListener('click', onCancel);
      modalEl.addEventListener('hidden.bs.modal', onHide);

      if (modal) modal.show();
      else modalEl.style.display = 'block';
    });
  }

  async function copyToClipboard(text, label = 'Copied to clipboard') {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      showToast(label, 'success');
      return true;
    } catch (_) {
      showToast('Failed to copy to clipboard', 'error');
      return false;
    }
  }

  function downloadFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const loadedScripts = new Map();
  function loadScriptOnce(src) {
    if (loadedScripts.has(src)) return loadedScripts.get(src);
    const p = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => resolve(true);
      s.onerror = () => {
        loadedScripts.delete(src);
        reject(new Error(`Failed to load offline library: ${src}`));
      };
      document.head.appendChild(s);
    });
    loadedScripts.set(src, p);
    return p;
  }

  return {
    generateId,
    escapeHtml,
    sanitizeRichHtml,
    stripHtml,
    isValidUrl,
    normalizeUrl,
    extractUrlsFromText,
    isValidEmail,
    parseCsv,
    toCsv,
    formatDate,
    formatTime,
    formatDateTime,
    formatBytes,
    debounce,
    showToast,
    confirmDialog,
    copyToClipboard,
    downloadFile,
    loadScriptOnce
  };
})();
