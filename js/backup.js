/**
 * Smart Productivity Toolkit - Backup, Export & Restore System
 */
window.SPT = window.SPT || {};

window.SPT.Backup = (() => {
  'use strict';

  const { DB, Utils } = window.SPT;

  let pendingBackup = null; // { raw, counts, fileSize, exportedAt }

  const STORE_LABELS = {
    calculations: 'Calculation History',
    notes: 'Notes',
    noteCategories: 'Note Categories',
    noteTags: 'Note Tags',
    links: 'Saved Links',
    linkCategories: 'Link Categories',
    emailTemplates: 'Email Templates',
    contacts: 'Email Contacts',
    recipientLists: 'Recipient Lists',
    recipientRecords: 'Recipient Records',
    whatsappTemplates: 'WhatsApp Templates',
    whatsappLists: 'WhatsApp Lists',
    whatsappRecords: 'WhatsApp Numbers',
    vcfContacts: 'VCF / Phone Contacts',
    calendarEvents: 'Calendar & Reminders',
    alarms: 'Alarms',
    digitalCards: 'Digital Visiting Cards',
    digitalCardCategories: 'Visiting Card Categories',
    digitalCardTemplates: 'Visiting Card Templates',
    appSettings: 'App Settings',
    erpBusinessSettings: 'ERP Business Settings',
    erpCategories: 'ERP Categories',
    erpProducts: 'ERP Products & Services',
    erpCustomers: 'ERP Customers',
    erpSuppliers: 'ERP Suppliers',
    erpInvoices: 'ERP Invoices',
    erpPayments: 'ERP Payments',
    erpPurchases: 'ERP Purchases',
    erpInventoryMovements: 'ERP Stock Movements',
    erpBatches: 'ERP Pharmacy Batches',
    erpExpenses: 'ERP Expenses',
    erpKotOrders: 'ERP Restaurant KOTs',
    erpServiceJobs: 'ERP Service Jobs',
    erpAccounts: 'ERP Chart of Accounts',
    erpJournalEntries: 'ERP Journal Entries',
    erpQuotations: 'ERP Quotations & Estimates',
    erpReturns: 'ERP Sales & Purchase Returns',
    erpPaymentAllocations: 'ERP Payment Allocations',
    erpAuditLogs: 'ERP Audit Logs',
    workspaceFolders: 'Office & Code Folders',
    workspaceFiles: 'Office & Code Files',
    converterPrefs: 'Converter Studio Preferences',
    websiteProjects: 'Website Builder Projects',
    websiteAssets: 'Website Builder Assets',
    websiteTemplates: 'Website Custom Templates'
  };

  async function exportFullJson() {
    const data = await DB.exportAllStores();
    delete data.backups; // Avoid recursive backup bloat
    const now = Date.now();
    const payload = {
      app: 'SmartProductivityToolkit',
      schemaVersion: 1,
      exportedAt: new Date(now).toISOString(),
      data
    };
    const jsonStr = JSON.stringify(payload, null, 2);
    const size = new Blob([jsonStr]).size;
    const filename = `spt-backup-${new Date(now).toISOString().slice(0, 10)}.json`;
    Utils.downloadFile(filename, jsonStr, 'application/json;charset=utf-8');

    // Record backup metadata
    const meta = { id: Utils.generateId('bkp'), createdAt: now, size, filename };
    await DB.put(DB.STORES.BACKUPS, meta);
    window.SPT.State.settings.lastBackupAt = now;
    window.SPT.State.settings.lastBackupSize = size;
    await window.SPT.App.saveSettings();

    Utils.showToast(`Full backup exported (${Utils.formatBytes(size)})`, 'success');
    if (window.SPT.State.currentView === 'backup') renderBackupView();
  }

  function validateBackupPayload(parsed) {
    if (!parsed || typeof parsed !== 'object') return false;
    if (parsed.app !== 'SmartProductivityToolkit' || !parsed.data || typeof parsed.data !== 'object') return false;
    return true;
  }

  async function restoreFromPending(mode, selectedStores) {
    if (!pendingBackup) return;
    const data = pendingBackup.raw.data;

    if (mode === 'replace') {
      const ok = await Utils.confirmDialog({
        title: 'Overwrite Existing Data?',
        message: 'Full Replace will erase existing data in the selected stores and replace it with the backup. This cannot be undone.',
        confirmText: 'Replace & Restore',
        confirmVariant: 'danger'
      });
      if (!ok) return;
    } else {
      const ok = await Utils.confirmDialog({
        title: 'Confirm Merge Restore',
        message: `Restore ${selectedStores.length} selected data category(ies) and skip duplicate IDs?`,
        confirmText: 'Restore Now',
        confirmVariant: 'primary'
      });
      if (!ok) return;
    }

    let restoredCount = 0;
    for (const storeName of selectedStores) {
      const items = data[storeName];
      if (!Array.isArray(items)) continue;
      if (mode === 'replace') {
        await DB.clearStore(storeName);
        await DB.bulkPut(storeName, items);
        restoredCount += items.length;
      } else {
        const existing = await DB.getAll(storeName);
        const keyProp = storeName === 'appSettings' ? 'key' : 'id';
        const existingKeys = new Set(existing.map((e) => e[keyProp]));
        const toInsert = items.filter((item) => item && item[keyProp] && !existingKeys.has(item[keyProp]));
        await DB.bulkPut(storeName, toInsert);
        restoredCount += toInsert.length;
      }
    }

    // Reload all module caches
    await window.SPT.App.reloadAllModules();
    pendingBackup = null;
    Utils.showToast(`Restored ${restoredCount} record(s) successfully`, 'success');
    renderBackupView();
  }

  async function clearAllDataWithConfirm() {
    const ok = await Utils.confirmDialog({
      title: 'Clear ALL Application Data',
      message: 'This will permanently delete all calculations, notes, links, email templates, contacts, recipient lists, and settings from this device. Export a backup first if needed.',
      confirmText: 'Yes, Wipe Everything',
      confirmVariant: 'danger'
    });
    if (!ok) return;

    await DB.clearAllStores();
    await window.SPT.App.reloadAllModules();
    Utils.showToast('All local application data cleared', 'info');
    window.SPT.App.navigate('dashboard');
  }

  function renderBackupView() {
    const container = document.getElementById('view-backup');
    if (!container) return;

    const s = window.SPT.State?.settings || {};

    container.innerHTML = `
      <div class="row g-3">
        <div class="col-12 col-lg-6">
          <div class="spt-card p-3 p-md-4 h-100">
            <h5 class="fw-bold mb-2"><i class="bi bi-cloud-arrow-down-fill text-success me-2"></i>Create Backup &amp; Export</h5>
            <p class="small text-muted mb-3">
              Last Backup: <strong>${s.lastBackupAt ? Utils.formatDateTime(s.lastBackupAt) : 'Never'}</strong>
              ${s.lastBackupSize ? `(${Utils.formatBytes(s.lastBackupSize)})` : ''}
            </p>
            <div class="d-grid gap-2 mb-3">
              <button type="button" class="btn btn-success btn-lg" id="bkpExportJsonBtn">
                <i class="bi bi-file-earmark-code me-2"></i>Download Full JSON Backup
              </button>
            </div>
            <div class="small fw-bold text-muted text-uppercase mb-2">Individual Module Exports</div>
            <div class="d-flex flex-wrap gap-2">
              <button type="button" class="btn btn-sm btn-outline-secondary" id="bkpExpContactsCsv"><i class="bi bi-filetype-csv me-1"></i>Contacts CSV</button>
              <button type="button" class="btn btn-sm btn-outline-secondary" id="bkpExpLinksCsv"><i class="bi bi-filetype-csv me-1"></i>Links CSV</button>
              <button type="button" class="btn btn-sm btn-outline-secondary" id="bkpExpNotesTxt"><i class="bi bi-file-text me-1"></i>Notes TXT</button>
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-6">
          <div class="spt-card p-3 p-md-4 h-100">
            <h5 class="fw-bold mb-2"><i class="bi bi-cloud-arrow-up-fill text-primary me-2"></i>Restore from Backup</h5>
            <p class="small text-muted mb-3">Select a previously exported <code>.json</code> backup file to validate, preview, and restore full or selected data.</p>
            <label class="btn btn-outline-primary w-100 py-3 mb-3">
              <i class="bi bi-folder2-open me-2"></i>Choose Backup JSON File
              <input type="file" id="bkpRestoreFile" accept=".json,application/json" hidden>
            </label>

            ${pendingBackup ? `
              <div class="p-3 rounded-3 border bg-body-tertiary">
                <div class="d-flex justify-content-between align-items-center mb-2">
                  <strong class="small text-success"><i class="bi bi-check-circle-fill me-1"></i>Valid Backup File</strong>
                  <small class="text-muted">${Utils.formatBytes(pendingBackup.fileSize)}</small>
                </div>
                <div class="small text-muted mb-2">Exported: ${Utils.formatDateTime(pendingBackup.exportedAt)}</div>
                <div class="mb-3" style="max-height: 190px; overflow-y: auto;">
                  ${Object.entries(STORE_LABELS).map(([key, label]) => {
                    const count = Array.isArray(pendingBackup.raw.data[key]) ? pendingBackup.raw.data[key].length : 0;
                    return `
                      <div class="form-check small">
                        <input class="form-check-input bkp-store-cb" type="checkbox" value="${key}" id="bkpCb_${key}" ${count > 0 ? 'checked' : ''}>
                        <label class="form-check-label d-flex justify-content-between" for="bkpCb_${key}">
                          <span>${label}</span>
                          <span class="badge bg-secondary">${count}</span>
                        </label>
                      </div>
                    `;
                  }).join('')}
                </div>
                <div class="d-flex flex-wrap gap-2">
                  <button type="button" class="btn btn-sm btn-primary flex-fill" id="bkpMergeBtn">Merge (Skip Duplicates)</button>
                  <button type="button" class="btn btn-sm btn-danger flex-fill" id="bkpReplaceBtn">Full Replace</button>
                </div>
              </div>
            ` : ''}
          </div>
        </div>
      </div>

      <div class="spt-card p-3 p-md-4 mt-3 border-danger">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
          <div>
            <h6 class="fw-bold text-danger mb-1">Clear All Application Data</h6>
            <div class="small text-muted">Removes all local records from IndexedDB on this device.</div>
          </div>
          <button type="button" class="btn btn-outline-danger btn-sm" id="bkpClearAllBtn"><i class="bi bi-trash me-1"></i>Clear All Data</button>
        </div>
      </div>
    `;

    bindBackupEvents(container);
  }

  function bindBackupEvents(container) {
    container.querySelector('#bkpExportJsonBtn')?.addEventListener('click', exportFullJson);

    container.querySelector('#bkpExpContactsCsv')?.addEventListener('click', () => {
      const contacts = window.SPT.Email.getContacts();
      const csv = Utils.toCsv(
        ['Email', 'Name', 'Company', 'Position', 'Group', 'Tags'],
        contacts.map((c) => [c.email, c.name, c.company, c.position, c.group, (c.tags || []).join(';')])
      );
      Utils.downloadFile('contacts_export.csv', csv, 'text/csv;charset=utf-8');
    });

    container.querySelector('#bkpExpLinksCsv')?.addEventListener('click', () => {
      const links = window.SPT.Links.getLinks();
      const csv = Utils.toCsv(
        ['Title', 'URL', 'Category', 'Tags', 'Description', 'Created'],
        links.map((l) => [l.title, l.url, l.category, (l.tags || []).join(';'), l.description, Utils.formatDate(l.createdAt)])
      );
      Utils.downloadFile('links_export.csv', csv, 'text/csv;charset=utf-8');
    });

    container.querySelector('#bkpExpNotesTxt')?.addEventListener('click', () => {
      const notes = window.SPT.Notes.getNotes();
      const txt = notes.map((n) => `# ${n.title}\nCategory: ${n.category}\nUpdated: ${Utils.formatDateTime(n.updatedAt)}\n\n${Utils.stripHtml(n.content)}\n\n${'-'.repeat(40)}\n`).join('\n');
      Utils.downloadFile('notes_export.txt', txt || 'No notes.', 'text/plain;charset=utf-8');
    });

    container.querySelector('#bkpRestoreFile')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 25 * 1024 * 1024) {
        Utils.showToast('Backup file too large (max 25 MB)', 'error');
        e.target.value = '';
        return;
      }
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!validateBackupPayload(parsed)) {
          Utils.showToast('Invalid or unrecognized backup file structure', 'error');
          e.target.value = '';
          return;
        }
        pendingBackup = {
          raw: parsed,
          fileSize: file.size,
          exportedAt: parsed.exportedAt
        };
        renderBackupView();
      } catch (_) {
        Utils.showToast('Corrupted JSON backup file', 'error');
      }
      e.target.value = '';
    });

    const getSelectedStores = () => Array.from(container.querySelectorAll('.bkp-store-cb:checked')).map((cb) => cb.value);

    container.querySelector('#bkpMergeBtn')?.addEventListener('click', () => {
      const sel = getSelectedStores();
      if (sel.length === 0) return Utils.showToast('Select at least one data category', 'warning');
      restoreFromPending('merge', sel);
    });

    container.querySelector('#bkpReplaceBtn')?.addEventListener('click', () => {
      const sel = getSelectedStores();
      if (sel.length === 0) return Utils.showToast('Select at least one data category', 'warning');
      restoreFromPending('replace', sel);
    });

    container.querySelector('#bkpClearAllBtn')?.addEventListener('click', clearAllDataWithConfirm);
  }

  function checkBackupReminder() {
    const s = window.SPT.State?.settings;
    if (!s || !s.backupReminderDays || s.backupReminderDays <= 0) return;
    const totalItems = (window.SPT.Notes?.getNotes().length || 0) + (window.SPT.Links?.getLinks().length || 0);
    if (totalItems === 0) return;
    const last = s.lastBackupAt || 0;
    const diffDays = (Date.now() - last) / 86400000;
    if (diffDays >= s.backupReminderDays) {
      setTimeout(() => {
        Utils.showToast('Reminder: Create a local JSON backup of your data.', 'warning');
      }, 2500);
    }
  }

  return {
    renderBackupView,
    exportFullJson,
    clearAllDataWithConfirm,
    checkBackupReminder
  };
})();
