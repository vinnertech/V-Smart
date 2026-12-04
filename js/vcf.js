/**
 * VinnerTECH - VCF (vCard) Contact Backup Viewer, Editor, Share & Exporter
 */
window.SPT = window.SPT || {};

window.SPT.VcfContacts = (() => {
  'use strict';

  const { DB, Utils } = window.SPT;

  let contactsCache = [];
  let searchQuery = '';
  let draft = null;
  let selectedIds = new Set();

  async function loadData() {
    const all = await DB.getAll(DB.STORES.VCF_CONTACTS);
    contactsCache = all.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }

  // ==================== vCard (.vcf) PARSER & GENERATOR ====================
  function decodeQuotedPrintable(str) {
    try {
      const cleaned = str.replace(/=\r?\n/g, '');
      const bytes = [];
      for (let i = 0; i < cleaned.length; i++) {
        if (cleaned[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(cleaned.slice(i + 1, i + 3))) {
          bytes.push(parseInt(cleaned.slice(i + 1, i + 3), 16));
          i += 2;
        } else {
          bytes.push(cleaned.charCodeAt(i));
        }
      }
      return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
    } catch (_) {
      return str;
    }
  }

  function unescapeVcf(val) {
    return String(val || '')
      .replace(/\\n/gi, '\n')
      .replace(/\\,/g, ',')
      .replace(/\\;/g, ';')
      .replace(/\\\\/g, '\\')
      .trim();
  }

  function escapeVcf(val) {
    return String(val || '')
      .replace(/\\/g, '\\\\')
      .replace(/\r?\n/g, '\\n')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .trim();
  }

  function parseVcf(vcfText) {
    if (!vcfText || typeof vcfText !== 'string') return [];
    // Unfold RFC 2426 / 6350 folded lines (CRLF/LF followed by space or tab)
    const normalized = vcfText
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .replace(/\n[ \t]/g, '');

    const lines = normalized.split('\n');
    const cards = [];
    let current = null;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      if (/^BEGIN:VCARD$/i.test(line)) {
        current = {
          name: '',
          phone: '',
          phone2: '',
          email: '',
          company: '',
          title: '',
          address: '',
          notes: ''
        };
        continue;
      }

      if (/^END:VCARD$/i.test(line)) {
        if (current && (current.name || current.phone || current.email)) {
          if (!current.name) current.name = current.phone || current.email || 'Unnamed Contact';
          cards.push(current);
        }
        current = null;
        continue;
      }

      if (!current) continue;

      const colonIdx = line.indexOf(':');
      if (colonIdx === -1) continue;

      const propPart = line.slice(0, colonIdx);
      let valPart = line.slice(colonIdx + 1);

      const propSegments = propPart.split(';');
      const propName = propSegments[0].replace(/^item\d+\./i, '').toUpperCase();
      const isQP = propSegments.some((s) => /ENCODING=QUOTED-PRINTABLE/i.test(s));
      if (isQP) valPart = decodeQuotedPrintable(valPart);

      switch (propName) {
        case 'FN':
          current.name = unescapeVcf(valPart);
          break;
        case 'N':
          if (!current.name) {
            const parts = valPart.split(';').map(unescapeVcf).filter(Boolean);
            // N:Last;First;Middle;Prefix;Suffix
            if (parts.length >= 2) current.name = `${parts[1]} ${parts[0]}`.trim();
            else if (parts.length === 1) current.name = parts[0];
          }
          break;
        case 'TEL': {
          const tel = unescapeVcf(valPart);
          if (tel) {
            if (!current.phone) current.phone = tel;
            else if (!current.phone2 && tel !== current.phone) current.phone2 = tel;
          }
          break;
        }
        case 'EMAIL': {
          const em = unescapeVcf(valPart);
          if (em && !current.email) current.email = em;
          break;
        }
        case 'ORG':
          current.company = unescapeVcf(valPart.split(';')[0]);
          break;
        case 'TITLE':
          current.title = unescapeVcf(valPart);
          break;
        case 'ADR':
          if (!current.address) {
            current.address = valPart.split(';').map(unescapeVcf).filter(Boolean).join(', ');
          }
          break;
        case 'NOTE':
          current.notes = unescapeVcf(valPart);
          break;
      }
    }

    return cards;
  }

  function toVcfString(contacts) {
    return contacts.map((c) => {
      const nameParts = (c.name || '').trim().split(/\s+/);
      const first = nameParts[0] || '';
      const last = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '';
      const lines = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `N:${escapeVcf(last)};${escapeVcf(first)};;;`,
        `FN:${escapeVcf(c.name || c.phone || c.email || 'Contact')}`
      ];
      if (c.phone) lines.push(`TEL;TYPE=CELL:${c.phone.trim()}`);
      if (c.phone2) lines.push(`TEL;TYPE=WORK:${c.phone2.trim()}`);
      if (c.email) lines.push(`EMAIL;TYPE=INTERNET:${c.email.trim()}`);
      if (c.company) lines.push(`ORG:${escapeVcf(c.company)}`);
      if (c.title) lines.push(`TITLE:${escapeVcf(c.title)}`);
      if (c.address) lines.push(`ADR;TYPE=HOME:;;${escapeVcf(c.address)};;;;`);
      if (c.notes) lines.push(`NOTE:${escapeVcf(c.notes)}`);
      lines.push('END:VCARD');
      return lines.join('\r\n');
    }).join('\r\n');
  }

  function formatContactShareText(c) {
    return [
      c.name ? `Name: ${c.name}` : '',
      c.phone ? `Phone: ${c.phone}` : '',
      c.phone2 ? `Alt Phone: ${c.phone2}` : '',
      c.email ? `Email: ${c.email}` : '',
      c.company ? `Company: ${c.company}` : '',
      c.title ? `Title: ${c.title}` : '',
      c.address ? `Address: ${c.address}` : '',
      c.notes ? `Notes: ${c.notes}` : ''
    ].filter(Boolean).join('\n');
  }

  async function shareContact(c) {
    const text = formatContactShareText(c);
    const vcfBlob = new Blob([toVcfString([c])], { type: 'text/vcard' });
    const safeName = (c.name || 'contact').replace(/[^a-z0-9]/gi, '_');
    const vcfFile = new File([vcfBlob], `${safeName}.vcf`, { type: 'text/vcard' });

    if (navigator.share) {
      try {
        if (navigator.canShare && navigator.canShare({ files: [vcfFile] })) {
          await navigator.share({ title: c.name || 'Contact', text, files: [vcfFile] });
          return;
        }
        await navigator.share({ title: c.name || 'Contact', text });
        return;
      } catch (_) {}
    }
    Utils.copyToClipboard(text, 'Contact details copied for sharing');
  }

  async function pickDeviceContacts() {
    if (!('contacts' in navigator) || typeof navigator.contacts?.select !== 'function') {
      Utils.showToast('Device Contact Picker is only supported in Chrome on Android. Use "Upload .VCF File" to import contacts.', 'info');
      return;
    }
    try {
      const picked = await navigator.contacts.select(['name', 'email', 'tel'], { multiple: true });
      if (!Array.isArray(picked) || picked.length === 0) return;
      let added = 0;
      const now = Date.now();
      for (const p of picked) {
        const name = (p.name && p.name[0]) || '';
        const phone = (p.tel && p.tel[0]) || '';
        const phone2 = (p.tel && p.tel[1]) || '';
        const email = (p.email && p.email[0]) || '';
        if (!name && !phone && !email) continue;
        const rec = {
          id: Utils.generateId('vcf'),
          name: name || phone || email,
          phone,
          phone2,
          email,
          company: '',
          title: '',
          address: '',
          notes: 'Imported from Device Contacts',
          createdAt: now,
          updatedAt: now
        };
        await DB.put(DB.STORES.VCF_CONTACTS, rec);
        contactsCache.push(rec);
        added++;
      }
      contactsCache.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      Utils.showToast(`Imported ${added} contact(s) from device`, 'success');
      renderVcfView();
    } catch (err) {
      Utils.showToast(err?.message || 'Could not access device contacts', 'warning');
    }
  }

  // ==================== VIEW RENDERING ====================
  function renderVcfView() {
    const container = document.getElementById('view-vcf-contacts');
    if (!container) return;

    const filtered = contactsCache.filter((c) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return `${c.name} ${c.phone} ${c.phone2} ${c.email} ${c.company} ${c.title} ${c.notes}`.toLowerCase().includes(q);
    });

    container.innerHTML = `
      ${draft ? renderFormHtml(draft) : ''}

      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div>
          <h5 class="fw-bold mb-0"><i class="bi bi-person-vcard-fill text-primary me-2"></i>VCF Contact Backup Editor &amp; Share</h5>
          <small class="text-muted">Upload a <code>.vcf</code> backup file, view &amp; edit contacts, share directly, or download updated <code>.vcf</code>.</small>
        </div>
        <div class="d-flex flex-wrap gap-2">
          <label class="btn btn-sm btn-primary mb-0">
            <i class="bi bi-upload me-1"></i>Upload .VCF File
            <input type="file" id="vcfUploadInput" accept=".vcf,.vcard,text/vcard" hidden>
          </label>
          <button type="button" class="btn btn-sm btn-outline-primary" id="vcfPickDeviceBtn"><i class="bi bi-phone me-1"></i>Device Contacts</button>
          <button type="button" class="btn btn-sm btn-outline-success" id="vcfAddNewBtn"><i class="bi bi-person-plus me-1"></i>Add Contact</button>
        </div>
      </div>

      <div class="spt-card p-3 mb-3">
        <div class="row g-2 align-items-center">
          <div class="col-12 col-md-5">
            <input type="search" class="form-control form-control-sm" id="vcfSearchInput" placeholder="Search name, phone, email, company..." value="${Utils.escapeHtml(searchQuery)}">
          </div>
          <div class="col-12 col-md-7 d-flex flex-wrap gap-1 justify-content-md-end">
            <button type="button" class="btn btn-sm btn-outline-secondary" id="vcfSampleBtn"><i class="bi bi-download me-1"></i>Sample .VCF</button>
            <button type="button" class="btn btn-sm btn-success" id="vcfExportBtn" ${contactsCache.length === 0 ? 'disabled' : ''}><i class="bi bi-file-earmark-person me-1"></i>Download Updated .VCF (${contactsCache.length})</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="vcfExportCsvBtn" ${contactsCache.length === 0 ? 'disabled' : ''}><i class="bi bi-filetype-csv me-1"></i>CSV</button>
            <button type="button" class="btn btn-sm btn-outline-danger ${selectedIds.size ? '' : 'd-none'}" id="vcfDelSelBtn">Delete (${selectedIds.size})</button>
            <button type="button" class="btn btn-sm btn-outline-danger" id="vcfClearAllBtn" ${contactsCache.length === 0 ? 'disabled' : ''} title="Clear Workspace"><i class="bi bi-trash"></i></button>
          </div>
        </div>
      </div>

      ${filtered.length === 0 ? `
        <div class="spt-empty-state">
          <i class="bi bi-person-vcard"></i>
          <h6 class="fw-bold">No VCF Contacts Loaded</h6>
          <p class="text-muted small mb-3">Upload your phone's <code>.vcf</code> contact backup to inspect, edit, share, and re-export it cleanly.</p>
          <div class="d-flex justify-content-center gap-2">
            <label class="btn btn-primary btn-sm mb-0">
              <i class="bi bi-upload me-1"></i>Upload .VCF File
              <input type="file" id="vcfEmptyUploadInput" accept=".vcf,.vcard,text/vcard" hidden>
            </label>
            <button type="button" class="btn btn-outline-secondary btn-sm" id="vcfEmptySampleBtn">Download Sample .VCF</button>
          </div>
        </div>
      ` : `
        <div class="spt-card overflow-hidden">
          <div class="table-responsive">
            <table class="table table-hover align-middle mb-0">
              <thead class="table-light">
                <tr>
                  <th style="width:36px;"><input type="checkbox" class="form-check-input" id="vcfSelAllCb"></th>
                  <th>Contact</th>
                  <th>Phone(s)</th>
                  <th class="d-none d-md-table-cell">Email</th>
                  <th class="d-none d-lg-table-cell">Company / Title</th>
                  <th class="text-end">Share &amp; Edit</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map((c) => {
                  const waDigits = (c.phone || '').replace(/\D/g, '');
                  return `
                    <tr>
                      <td><input type="checkbox" class="form-check-input vcf-cb" data-id="${c.id}" ${selectedIds.has(c.id) ? 'checked' : ''}></td>
                      <td>
                        <div class="fw-semibold">${Utils.escapeHtml(c.name)}</div>
                        ${c.notes ? `<div class="small text-muted text-truncate" style="max-width:200px;">${Utils.escapeHtml(c.notes)}</div>` : ''}
                      </td>
                      <td class="small">
                        ${c.phone ? `<div>${Utils.escapeHtml(c.phone)}</div>` : ''}
                        ${c.phone2 ? `<div class="text-muted">${Utils.escapeHtml(c.phone2)}</div>` : ''}
                      </td>
                      <td class="d-none d-md-table-cell small">${Utils.escapeHtml(c.email || '—')}</td>
                      <td class="d-none d-lg-table-cell small text-muted">${Utils.escapeHtml([c.company, c.title].filter(Boolean).join(' • ') || '—')}</td>
                      <td class="text-end">
                        <div class="d-inline-flex gap-1">
                          <button class="btn btn-sm btn-primary" data-vshare="${c.id}" title="Share Contact"><i class="bi bi-share"></i></button>
                          ${waDigits.length >= 7 ? `<a class="btn btn-sm btn-whatsapp" href="https://wa.me/${waDigits}" target="_blank" rel="noopener noreferrer" title="WhatsApp"><i class="bi bi-whatsapp"></i></a>` : ''}
                          ${c.email ? `<a class="btn btn-sm btn-outline-primary" href="mailto:${encodeURIComponent(c.email)}" title="Email"><i class="bi bi-envelope"></i></a>` : ''}
                          <button class="btn btn-sm btn-outline-secondary" data-vedit="${c.id}" title="Edit"><i class="bi bi-pencil"></i></button>
                          <button class="btn btn-sm btn-outline-danger" data-vdel="${c.id}" title="Delete"><i class="bi bi-trash"></i></button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `}
    `;

    bindEvents(container, filtered);
  }

  function renderFormHtml(d) {
    return `
      <div class="spt-card p-3 p-md-4 mb-4 border-primary">
        <div class="d-flex justify-content-between align-items-center mb-3">
          <h5 class="fw-bold mb-0">${d.id ? 'Edit VCF Contact' : 'Add New Contact'}</h5>
          <button type="button" class="btn-close" id="vcfFormCloseTop"></button>
        </div>
        <form id="vcfContactForm" class="row g-3">
          <div class="col-md-4"><label class="form-label small fw-semibold">Full Name *</label><input type="text" class="form-control" id="vfName" required value="${Utils.escapeHtml(d.name)}"></div>
          <div class="col-md-4"><label class="form-label small fw-semibold">Primary Phone</label><input type="text" class="form-control" id="vfPhone" placeholder="+919876543210" value="${Utils.escapeHtml(d.phone)}"></div>
          <div class="col-md-4"><label class="form-label small fw-semibold">Secondary Phone</label><input type="text" class="form-control" id="vfPhone2" value="${Utils.escapeHtml(d.phone2)}"></div>
          <div class="col-md-4"><label class="form-label small fw-semibold">Email</label><input type="email" class="form-control" id="vfEmail" value="${Utils.escapeHtml(d.email)}"></div>
          <div class="col-md-4"><label class="form-label small fw-semibold">Company / Organization</label><input type="text" class="form-control" id="vfCompany" value="${Utils.escapeHtml(d.company)}"></div>
          <div class="col-md-4"><label class="form-label small fw-semibold">Job Title / Role</label><input type="text" class="form-control" id="vfTitle" value="${Utils.escapeHtml(d.title)}"></div>
          <div class="col-md-6"><label class="form-label small fw-semibold">Address</label><input type="text" class="form-control" id="vfAddress" value="${Utils.escapeHtml(d.address)}"></div>
          <div class="col-md-6"><label class="form-label small fw-semibold">Notes</label><input type="text" class="form-control" id="vfNotes" value="${Utils.escapeHtml(d.notes)}"></div>
          <div class="col-12 d-flex justify-content-end gap-2">
            <button type="button" class="btn btn-outline-secondary" id="vcfFormCancelBtn">Cancel</button>
            <button type="submit" class="btn btn-primary"><i class="bi bi-check2 me-1"></i>Save Contact</button>
          </div>
        </form>
      </div>
    `;
  }

  async function handleVcfFileUpload(file) {
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) return Utils.showToast('VCF file too large (max 15 MB)', 'error');
    const text = await file.text();
    const parsed = parseVcf(text);
    if (parsed.length === 0) {
      Utils.showToast('No valid vCard contacts found in this .vcf file', 'warning');
      return;
    }

    if (contactsCache.length > 0) {
      const replace = await Utils.confirmDialog({
        title: `Loaded ${parsed.length} Contact(s) from .VCF`,
        message: 'Do you want to REPLACE your current VCF workspace with this file, or Cancel to merge?',
        confirmText: 'Replace Workspace',
        confirmVariant: 'warning',
        cancelText: 'Merge Instead'
      });
      if (replace) {
        await DB.clearStore(DB.STORES.VCF_CONTACTS);
        contactsCache = [];
      }
    }

    const now = Date.now();
    const existingKeys = new Set(contactsCache.map((c) => `${(c.name || '').toLowerCase()}|${(c.phone || '').replace(/\D/g, '')}|${(c.email || '').toLowerCase()}`));
    let added = 0, skipped = 0;

    for (const c of parsed) {
      const key = `${(c.name || '').toLowerCase()}|${(c.phone || '').replace(/\D/g, '')}|${(c.email || '').toLowerCase()}`;
      if (existingKeys.has(key)) { skipped++; continue; }
      existingKeys.add(key);
      const rec = {
        id: Utils.generateId('vcf'),
        ...c,
        createdAt: now,
        updatedAt: now
      };
      await DB.put(DB.STORES.VCF_CONTACTS, rec);
      contactsCache.push(rec);
      added++;
    }
    contactsCache.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    Utils.showToast(`Loaded ${added} contact(s) from .vcf (${skipped} duplicate(s) skipped)`, 'success');
    renderVcfView();
  }

  function downloadSampleVcf() {
    const sample = toVcfString([
      { name: 'Alex Morgan', phone: '+14155552671', phone2: '', email: 'alex.morgan@example.com', company: 'Acme Corp', title: 'Product Manager', address: '123 Market St, San Francisco', notes: 'Sample contact' },
      { name: 'Priya Sharma', phone: '+919876543210', phone2: '', email: 'priya.sharma@example.com', company: 'Vinnertech Solution', title: 'Engineering Lead', address: '', notes: 'Sample contact' }
    ]);
    Utils.downloadFile('sample-contacts.vcf', sample, 'text/vcard;charset=utf-8');
    Utils.showToast('Sample .vcf file downloaded', 'success');
  }

  function bindEvents(container, filtered) {
    container.querySelector('#vcfUploadInput')?.addEventListener('change', async (e) => {
      await handleVcfFileUpload(e.target.files?.[0]);
      e.target.value = '';
    });
    container.querySelector('#vcfEmptyUploadInput')?.addEventListener('change', async (e) => {
      await handleVcfFileUpload(e.target.files?.[0]);
      e.target.value = '';
    });

    container.querySelector('#vcfPickDeviceBtn')?.addEventListener('click', pickDeviceContacts);
    container.querySelector('#vcfSampleBtn')?.addEventListener('click', downloadSampleVcf);
    container.querySelector('#vcfEmptySampleBtn')?.addEventListener('click', downloadSampleVcf);

    container.querySelector('#vcfAddNewBtn')?.addEventListener('click', () => {
      draft = { id: null, name: '', phone: '', phone2: '', email: '', company: '', title: '', address: '', notes: '' };
      renderVcfView();
    });
    container.querySelector('#vcfFormCancelBtn')?.addEventListener('click', () => { draft = null; renderVcfView(); });
    container.querySelector('#vcfFormCloseTop')?.addEventListener('click', () => { draft = null; renderVcfView(); });

    container.querySelector('#vcfContactForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = container.querySelector('#vfEmail').value.trim();
      if (email && !Utils.isValidEmail(email)) return Utils.showToast('Invalid email format', 'error');

      const now = Date.now();
      const existing = draft.id ? contactsCache.find((c) => c.id === draft.id) : null;
      const rec = {
        id: existing ? existing.id : Utils.generateId('vcf'),
        name: container.querySelector('#vfName').value.trim(),
        phone: container.querySelector('#vfPhone').value.trim(),
        phone2: container.querySelector('#vfPhone2').value.trim(),
        email,
        company: container.querySelector('#vfCompany').value.trim(),
        title: container.querySelector('#vfTitle').value.trim(),
        address: container.querySelector('#vfAddress').value.trim(),
        notes: container.querySelector('#vfNotes').value.trim(),
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now
      };
      await DB.put(DB.STORES.VCF_CONTACTS, rec);
      if (existing) contactsCache = contactsCache.map((c) => (c.id === rec.id ? rec : c));
      else contactsCache.push(rec);
      contactsCache.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      draft = null;
      Utils.showToast('Contact saved', 'success');
      renderVcfView();
    });

    container.querySelector('#vcfSearchInput')?.addEventListener('input', (e) => { searchQuery = e.target.value; renderVcfView(); });

    container.querySelector('#vcfExportBtn')?.addEventListener('click', () => {
      if (contactsCache.length === 0) return;
      const vcf = toVcfString(contactsCache);
      Utils.downloadFile(`vinnertech-contacts-${new Date().toISOString().slice(0, 10)}.vcf`, vcf, 'text/vcard;charset=utf-8');
      Utils.showToast(`Exported ${contactsCache.length} contact(s) to .vcf`, 'success');
    });

    container.querySelector('#vcfExportCsvBtn')?.addEventListener('click', () => {
      if (contactsCache.length === 0) return;
      const csv = Utils.toCsv(
        ['Name', 'Phone', 'Secondary Phone', 'Email', 'Company', 'Title', 'Address', 'Notes'],
        contactsCache.map((c) => [c.name, c.phone, c.phone2, c.email, c.company, c.title, c.address, c.notes])
      );
      Utils.downloadFile('vinnertech-vcf-contacts.csv', csv, 'text/csv;charset=utf-8');
    });

    container.querySelector('#vcfSelAllCb')?.addEventListener('change', (e) => {
      if (e.target.checked) filtered.forEach((c) => selectedIds.add(c.id));
      else selectedIds.clear();
      renderVcfView();
    });

    container.querySelectorAll('.vcf-cb').forEach((cb) => {
      cb.addEventListener('change', () => {
        const id = cb.getAttribute('data-id');
        if (cb.checked) selectedIds.add(id); else selectedIds.delete(id);
        const btn = container.querySelector('#vcfDelSelBtn');
        if (btn) { btn.classList.toggle('d-none', selectedIds.size === 0); btn.textContent = `Delete (${selectedIds.size})`; }
      });
    });

    container.querySelector('#vcfDelSelBtn')?.addEventListener('click', async () => {
      const ok = await Utils.confirmDialog({ title: 'Delete Selected Contacts', message: `Delete ${selectedIds.size} selected contact(s)?`, confirmText: 'Delete' });
      if (!ok) return;
      for (const id of selectedIds) await DB.remove(DB.STORES.VCF_CONTACTS, id);
      contactsCache = contactsCache.filter((c) => !selectedIds.has(c.id));
      selectedIds.clear();
      renderVcfView();
    });

    container.querySelector('#vcfClearAllBtn')?.addEventListener('click', async () => {
      const ok = await Utils.confirmDialog({ title: 'Clear VCF Workspace', message: 'Remove all contacts from the VCF workspace?', confirmText: 'Clear All' });
      if (!ok) return;
      await DB.clearStore(DB.STORES.VCF_CONTACTS);
      contactsCache = [];
      selectedIds.clear();
      renderVcfView();
    });

    container.querySelectorAll('[data-vshare]').forEach((b) => {
      b.addEventListener('click', () => {
        const c = contactsCache.find((x) => x.id === b.getAttribute('data-vshare'));
        if (c) shareContact(c);
      });
    });

    container.querySelectorAll('[data-vedit]').forEach((b) => {
      b.addEventListener('click', () => {
        const c = contactsCache.find((x) => x.id === b.getAttribute('data-vedit'));
        if (c) { draft = { ...c }; renderVcfView(); }
      });
    });

    container.querySelectorAll('[data-vdel]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-vdel');
        await DB.remove(DB.STORES.VCF_CONTACTS, id);
        contactsCache = contactsCache.filter((c) => c.id !== id);
        selectedIds.delete(id);
        renderVcfView();
      });
    });
  }

  async function init() {
    await loadData();
  }

  return {
    init,
    reload: loadData,
    renderVcfView,
    parseVcf,
    toVcfString,
    getContacts: () => contactsCache
  };
})();
