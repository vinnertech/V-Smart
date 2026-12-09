/**
 * Smart Productivity Toolkit - WhatsApp Templates & Number List Manager
 */
window.SPT = window.SPT || {};

window.SPT.WhatsApp = (() => {
  'use strict';

  const { DB, Utils } = window.SPT;

  let templatesCache = [];
  let listsCache = [];
  let recordsCache = [];

  let tplSearch = '';
  let tplCat = '';
  let tplDraft = null;
  let tplPreviewId = null;

  let activeListId = null;
  let selectedTemplateId = '';
  let defaultCountryCode = '91';
  let waSubTab = 'send'; // 'send' | 'templates'
  let selectedRecIds = new Set();

  const WA_COUNTRY_CODES = [
    { c: '91', l: '+91 (India)' }, { c: '1', l: '+1 (US/CA)' }, { c: '44', l: '+44 (UK)' },
    { c: '971', l: '+971 (UAE)' }, { c: '61', l: '+61 (AU)' }, { c: '65', l: '+65 (SG)' },
    { c: '49', l: '+49 (DE)' }, { c: '33', l: '+33 (FR)' }, { c: '81', l: '+81 (JP)' }
  ];

  const WA_STARTER_PRESETS = [
    {
      name: 'Follow-Up Message',
      category: 'Business',
      tags: 'follow-up',
      body: 'Hi {{name}}, hope you are doing well! Following up regarding {{custom_field}} for {{company}}. Let me know a good time to connect.'
    },
    {
      name: 'Appointment Reminder',
      category: 'Reminder',
      tags: 'appointment, schedule',
      body: 'Hello {{name}}, this is a friendly reminder about your appointment on {{date}} ({{custom_field}}). Please reply if you need to reschedule.'
    },
    {
      name: 'Payment Reminder',
      category: 'Finance',
      tags: 'payment, invoice',
      body: 'Hi {{name}}, sharing a quick reminder for {{company}} regarding {{custom_field}} dated {{date}}. Thank you!'
    },
    {
      name: 'Order / Project Update',
      category: 'Updates',
      tags: 'status, update',
      body: 'Hello {{name}}, here is an update on {{custom_field}} for {{company}} as of {{date}}. Feel free to message back with any questions.'
    },
    {
      name: 'Quick Introduction',
      category: 'Outreach',
      tags: 'intro',
      body: 'Hi {{name}}, great connecting with you! Reaching out from {{company}} regarding {{custom_field}}.'
    }
  ];

  async function loadData() {
    const [tpls, lists, recs] = await Promise.all([
      DB.getAll(DB.STORES.WHATSAPP_TEMPLATES),
      DB.getAll(DB.STORES.WHATSAPP_LISTS),
      DB.getAll(DB.STORES.WHATSAPP_RECORDS)
    ]);
    templatesCache = tpls.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    listsCache = lists.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    recordsCache = recs;
    if (!activeListId && listsCache.length > 0) activeListId = listsCache[0].id;
    if (!selectedTemplateId && templatesCache.length > 0) selectedTemplateId = templatesCache[0].id;
  }

  function normalizePhone(raw, cc = defaultCountryCode) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return { digits: '', display: '', valid: false };
    const hasPlus = trimmed.startsWith('+');
    let digits = trimmed.replace(/\D/g, '');
    if (!hasPlus && digits.length === 10 && cc) {
      digits = `${cc.replace(/\D/g, '')}${digits}`;
    }
    const valid = digits.length >= 7 && digits.length <= 15;
    return {
      digits,
      display: digits ? `+${digits}` : trimmed,
      valid
    };
  }

  function resolvePlaceholders(text, rec = {}) {
    const todayStr = Utils.formatDate(Date.now());
    const map = {
      name: rec.name || '',
      phone: rec.displayPhone || rec.phone || '',
      company: rec.company || '',
      date: todayStr,
      custom_field: rec.custom_field || ''
    };
    const missing = new Set();
    const resolved = String(text || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (full, key) => {
      const k = key.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(map, k) && map[k]) return map[k];
      missing.add(key);
      return full;
    });
    return { resolved, missing: Array.from(missing) };
  }

  async function openWhatsAppForRecipient(rec, template) {
    if (!template) {
      Utils.showToast('Please select a WhatsApp template first.', 'warning');
      return false;
    }
    if (!rec.valid || !rec.digits) {
      Utils.showToast('Cannot open WhatsApp for an invalid phone number.', 'error');
      return false;
    }

    const { resolved, missing } = resolvePlaceholders(template.body, rec);
    if (missing.length > 0) {
      const ok = await Utils.confirmDialog({
        title: 'Missing Placeholder Values',
        message: `No value for ${missing.map((m) => `{{${m}}}`).join(', ')} on ${rec.displayPhone}. Open WhatsApp anyway?`,
        confirmText: 'Open Anyway',
        confirmVariant: 'warning'
      });
      if (!ok) return false;
    }

    const url = `https://wa.me/${encodeURIComponent(rec.digits)}?text=${encodeURIComponent(resolved)}`;
    window.open(url, '_blank', 'noopener,noreferrer');

    if (rec.status === 'pending') {
      rec.status = 'opened';
      rec.updatedAt = Date.now();
      await DB.put(DB.STORES.WHATSAPP_RECORDS, rec);
    }
    if (window.SPT.App) window.SPT.App.recordRecent('whatsapp', template.id, template.name);
    return true;
  }

  // ==================== 1. WHATSAPP TEMPLATES VIEW ====================
  function renderTemplatesView() {
    const container = document.getElementById('view-whatsapp-templates');
    if (!container) return;

    const categories = Array.from(new Set(templatesCache.map((t) => t.category || 'General'))).sort();
    const list = templatesCache.filter((t) => {
      if (tplCat && (t.category || 'General') !== tplCat) return false;
      if (tplSearch.trim()) {
        const q = tplSearch.toLowerCase().trim();
        if (!`${t.name} ${t.body} ${(t.tags || []).join(' ')}`.toLowerCase().includes(q)) return false;
      }
      return true;
    }).sort((a, b) => (a.pinned !== b.pinned ? (a.pinned ? -1 : 1) : (b.updatedAt || 0) - (a.updatedAt || 0)));

    const previewTpl = tplPreviewId ? templatesCache.find((t) => t.id === tplPreviewId) : null;

    container.innerHTML = `
      ${tplDraft ? renderFormHtml(tplDraft) : ''}
      ${previewTpl ? renderPreviewHtml(previewTpl) : ''}

      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div>
          <h5 class="fw-bold mb-0"><i class="bi bi-whatsapp text-success me-2"></i>WhatsApp Message Templates</h5>
          <small class="text-muted">Create reusable WhatsApp messages with <code>{{name}}</code>, <code>{{phone}}</code>, <code>{{company}}</code>, <code>{{date}}</code>, <code>{{custom_field}}</code>.</small>
        </div>
        <button type="button" class="btn btn-whatsapp btn-sm" id="waTplNewBtn"><i class="bi bi-plus-lg me-1"></i>New WA Template</button>
      </div>

      <div class="spt-card p-3 mb-3">
        <div class="row g-2">
          <div class="col-12 col-md-7"><input type="search" class="form-control" id="waTplSearch" placeholder="Search WhatsApp templates..." value="${Utils.escapeHtml(tplSearch)}"></div>
          <div class="col-12 col-md-5">
            <select class="form-select" id="waTplCatFilter">
              <option value="">All Categories</option>
              ${categories.map((c) => `<option value="${Utils.escapeHtml(c)}" ${tplCat === c ? 'selected' : ''}>${Utils.escapeHtml(c)}</option>`).join('')}
            </select>
          </div>
        </div>
      </div>

      ${list.length === 0 ? `
        <div class="spt-empty-state">
          <i class="bi bi-whatsapp text-success"></i>
          <h6 class="fw-bold">No WhatsApp Templates Yet</h6>
          <p class="text-muted small mb-3">Save quick WhatsApp messages for follow-ups, reminders, and customer updates.</p>
          <button type="button" class="btn btn-whatsapp btn-sm" id="waTplEmptyBtn"><i class="bi bi-plus-lg me-1"></i>Create First WA Template</button>
        </div>
      ` : `
        <div class="row g-3">
          ${list.map((t) => `
            <div class="col-12 col-md-6 col-xl-4">
              <div class="spt-card spt-card-hover p-3 h-100 d-flex flex-column">
                <div class="d-flex align-items-start justify-content-between gap-2 mb-2">
                  <h6 class="fw-bold mb-0 text-truncate">${t.pinned ? '<i class="bi bi-pin-angle-fill text-success me-1"></i>' : ''}${Utils.escapeHtml(t.name)}</h6>
                  <button type="button" class="btn btn-sm p-0 border-0 bg-transparent ${t.favorite ? 'text-warning' : 'text-muted'}" data-wafav="${t.id}"><i class="bi bi-star${t.favorite ? '-fill' : ''}"></i></button>
                </div>
                <div class="spt-wa-bubble mb-2 flex-grow-1" style="max-height: 92px; overflow: hidden;">${Utils.escapeHtml(t.body)}</div>
                <div class="d-flex flex-wrap gap-1 mb-2">
                  <span class="badge bg-success-subtle text-success">${Utils.escapeHtml(t.category || 'General')}</span>
                  ${(t.tags || []).slice(0, 3).map((tag) => `<span class="badge bg-secondary-subtle text-secondary">#${Utils.escapeHtml(tag)}</span>`).join('')}
                </div>
                <div class="d-flex flex-wrap gap-1 pt-2 border-top">
                  <button class="btn btn-sm btn-whatsapp flex-grow-1" data-wause="${t.id}"><i class="bi bi-chat-dots me-1"></i>Use</button>
                  <button class="btn btn-sm btn-outline-whatsapp" data-washare="${t.id}" title="Share on WhatsApp"><i class="bi bi-whatsapp"></i></button>
                  <button class="btn btn-sm btn-outline-secondary" data-waprev="${t.id}" title="Preview"><i class="bi bi-eye"></i></button>
                  <button class="btn btn-sm btn-outline-secondary" data-wacopy="${t.id}" title="Copy"><i class="bi bi-clipboard"></i></button>
                  <button class="btn btn-sm btn-outline-secondary" data-wapin="${t.id}" title="Pin"><i class="bi bi-pin-angle"></i></button>
                  <button class="btn btn-sm btn-outline-secondary" data-wadup="${t.id}" title="Duplicate"><i class="bi bi-files"></i></button>
                  <button class="btn btn-sm btn-outline-secondary" data-waedit="${t.id}" title="Edit"><i class="bi bi-pencil"></i></button>
                  <button class="btn btn-sm btn-outline-danger" data-wadel="${t.id}" title="Delete"><i class="bi bi-trash"></i></button>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      `}
    `;

    bindTemplateEvents(container);
  }

  function renderFormHtml(d) {
    return `
      <div class="spt-card p-3 p-md-4 mb-4 border-success">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <h5 class="fw-bold mb-0">${d.id ? 'Edit WhatsApp Template' : 'Create WhatsApp Template'}</h5>
          <div class="d-flex align-items-center gap-2">
            <select class="form-select form-select-sm" id="waPresetSelect" style="width: auto;">
              <option value="">Load Starter Preset...</option>
              ${WA_STARTER_PRESETS.map((p, i) => `<option value="${i}">${Utils.escapeHtml(p.name)}</option>`).join('')}
            </select>
            <button type="button" class="btn-close" id="waCancelTop"></button>
          </div>
        </div>
        <form id="waTplForm" class="row g-3">
          <div class="col-md-5"><label class="form-label small fw-semibold">Template Name *</label><input type="text" class="form-control" id="waName" required value="${Utils.escapeHtml(d.name)}"></div>
          <div class="col-md-4"><label class="form-label small fw-semibold">Category</label><input type="text" class="form-control" id="waCat" value="${Utils.escapeHtml(d.category)}"></div>
          <div class="col-md-3"><label class="form-label small fw-semibold">Tags</label><input type="text" class="form-control" id="waTags" value="${Utils.escapeHtml(d.tags)}"></div>
          <div class="col-12">
            <label class="form-label small fw-semibold">Message Body *</label>
            <textarea class="form-control" id="waBody" rows="5" required placeholder="Hi {{name}}, ...">${Utils.escapeHtml(d.body)}</textarea>
            <div class="form-text">Supports WhatsApp formatting (*bold*, _italic_) and placeholders: <code>{{name}}</code> <code>{{phone}}</code> <code>{{company}}</code> <code>{{date}}</code> <code>{{custom_field}}</code></div>
          </div>
          <div class="col-12 d-flex justify-content-end gap-2">
            <button type="button" class="btn btn-outline-secondary" id="waCancelBtn">Cancel</button>
            <button type="submit" class="btn btn-whatsapp"><i class="bi bi-check2 me-1"></i>Save WA Template</button>
          </div>
        </form>
      </div>
    `;
  }

  function renderPreviewHtml(t) {
    const sample = { name: 'Alex Morgan', displayPhone: '+919876543210', company: 'Acme Corp', custom_field: 'Order #402' };
    const resolved = resolvePlaceholders(t.body, sample).resolved;
    return `
      <div class="spt-card p-3 p-md-4 mb-4 bg-body-tertiary">
        <div class="d-flex justify-content-between align-items-center mb-2">
          <h6 class="fw-bold mb-0"><i class="bi bi-eye me-1 text-success"></i>Preview: ${Utils.escapeHtml(t.name)}</h6>
          <div class="d-flex gap-2">
            <button type="button" class="btn btn-sm btn-whatsapp" data-washare="${t.id}"><i class="bi bi-whatsapp me-1"></i>Open in WhatsApp</button>
            <button type="button" class="btn-close" id="waClosePrevBtn"></button>
          </div>
        </div>
        <div class="spt-wa-bubble">${Utils.escapeHtml(resolved)}</div>
      </div>
    `;
  }

  function bindTemplateEvents(container) {
    const startNew = () => { tplDraft = { id: null, name: '', category: 'General', tags: '', body: '' }; renderTemplatesView(); };
    container.querySelector('#waTplNewBtn')?.addEventListener('click', startNew);
    container.querySelector('#waTplEmptyBtn')?.addEventListener('click', startNew);
    container.querySelector('#waCancelBtn')?.addEventListener('click', () => { tplDraft = null; renderTemplatesView(); });
    container.querySelector('#waCancelTop')?.addEventListener('click', () => { tplDraft = null; renderTemplatesView(); });
    container.querySelector('#waClosePrevBtn')?.addEventListener('click', () => { tplPreviewId = null; renderTemplatesView(); });

    container.querySelector('#waPresetSelect')?.addEventListener('change', (e) => {
      const idx = parseInt(e.target.value, 10);
      if (Number.isNaN(idx) || !WA_STARTER_PRESETS[idx]) return;
      const p = WA_STARTER_PRESETS[idx];
      container.querySelector('#waName').value = p.name;
      container.querySelector('#waCat').value = p.category;
      container.querySelector('#waTags').value = p.tags;
      container.querySelector('#waBody').value = p.body;
      Utils.showToast(`Loaded "${p.name}" preset`, 'info');
    });

    container.querySelector('#waTplSearch')?.addEventListener('input', (e) => { tplSearch = e.target.value; renderTemplatesView(); });
    container.querySelector('#waTplCatFilter')?.addEventListener('change', (e) => { tplCat = e.target.value; renderTemplatesView(); });

    container.querySelector('#waTplForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const now = Date.now();
      const existing = tplDraft.id ? templatesCache.find((t) => t.id === tplDraft.id) : null;
      const tags = container.querySelector('#waTags').value.split(',').map((s) => s.trim()).filter(Boolean);
      const record = {
        id: existing ? existing.id : Utils.generateId('watpl'),
        name: container.querySelector('#waName').value.trim(),
        category: container.querySelector('#waCat').value.trim() || 'General',
        tags: Array.from(new Set(tags)),
        body: container.querySelector('#waBody').value,
        favorite: existing ? existing.favorite : false,
        pinned: existing ? existing.pinned : false,
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now
      };
      await DB.put(DB.STORES.WHATSAPP_TEMPLATES, record);
      if (existing) templatesCache = templatesCache.map((t) => (t.id === record.id ? record : t));
      else templatesCache.unshift(record);
      selectedTemplateId = record.id;
      tplDraft = null;
      Utils.showToast('WhatsApp template saved', 'success');
      renderTemplatesView();
    });

    container.querySelectorAll('[data-wause]').forEach((b) => {
      b.addEventListener('click', () => {
        selectedTemplateId = b.getAttribute('data-wause');
        window.SPT.App.navigate('whatsapp-numbers');
      });
    });
    container.querySelectorAll('[data-washare]').forEach((b) => {
      b.addEventListener('click', () => {
        const t = templatesCache.find((x) => x.id === b.getAttribute('data-washare'));
        if (t) window.open(`https://wa.me/?text=${encodeURIComponent(t.body)}`, '_blank', 'noopener,noreferrer');
      });
    });
    container.querySelectorAll('[data-waprev]').forEach((b) => {
      b.addEventListener('click', () => { tplPreviewId = b.getAttribute('data-waprev'); renderTemplatesView(); });
    });
    container.querySelectorAll('[data-wacopy]').forEach((b) => {
      b.addEventListener('click', () => {
        const t = templatesCache.find((x) => x.id === b.getAttribute('data-wacopy'));
        if (t) Utils.copyToClipboard(t.body, 'WhatsApp message copied');
      });
    });
    container.querySelectorAll('[data-wafav]').forEach((b) => {
      b.addEventListener('click', async () => {
        const t = templatesCache.find((x) => x.id === b.getAttribute('data-wafav'));
        if (!t) return;
        t.favorite = !t.favorite;
        await DB.put(DB.STORES.WHATSAPP_TEMPLATES, t);
        renderTemplatesView();
      });
    });
    container.querySelectorAll('[data-wapin]').forEach((b) => {
      b.addEventListener('click', async () => {
        const t = templatesCache.find((x) => x.id === b.getAttribute('data-wapin'));
        if (!t) return;
        t.pinned = !t.pinned;
        await DB.put(DB.STORES.WHATSAPP_TEMPLATES, t);
        renderTemplatesView();
      });
    });
    container.querySelectorAll('[data-wadup]').forEach((b) => {
      b.addEventListener('click', async () => {
        const src = templatesCache.find((x) => x.id === b.getAttribute('data-wadup'));
        if (!src) return;
        const now = Date.now();
        const copy = { ...src, id: Utils.generateId('watpl'), name: `${src.name} (Copy)`, pinned: false, createdAt: now, updatedAt: now };
        await DB.put(DB.STORES.WHATSAPP_TEMPLATES, copy);
        templatesCache.unshift(copy);
        Utils.showToast('WhatsApp template duplicated', 'success');
        renderTemplatesView();
      });
    });
    container.querySelectorAll('[data-waedit]').forEach((b) => {
      b.addEventListener('click', () => {
        const t = templatesCache.find((x) => x.id === b.getAttribute('data-waedit'));
        if (t) { tplDraft = { ...t, tags: (t.tags || []).join(', ') }; renderTemplatesView(); }
      });
    });
    container.querySelectorAll('[data-wadel]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-wadel');
        const ok = await Utils.confirmDialog({ title: 'Delete Template', message: 'Delete this WhatsApp template?', confirmText: 'Delete' });
        if (!ok) return;
        await DB.remove(DB.STORES.WHATSAPP_TEMPLATES, id);
        templatesCache = templatesCache.filter((t) => t.id !== id);
        renderTemplatesView();
      });
    });
  }

  // ==================== 2. WHATSAPP NUMBERS & LAUNCHER VIEW ====================
  async function ensureActiveList(defaultName = 'WhatsApp Number List') {
    if (activeListId && listsCache.some((l) => l.id === activeListId)) {
      return listsCache.find((l) => l.id === activeListId);
    }
    const list = { id: Utils.generateId('walist'), name: defaultName, createdAt: Date.now(), updatedAt: Date.now() };
    await DB.put(DB.STORES.WHATSAPP_LISTS, list);
    listsCache.unshift(list);
    activeListId = list.id;
    return list;
  }

  async function importNumbers(entries, sourceLabel = 'WhatsApp Import') {
    const list = await ensureActiveList(`${sourceLabel} (${Utils.formatDate(Date.now())})`);
    const existing = new Set(recordsCache.filter((r) => r.listId === list.id).map((r) => r.digits || r.phone));
    let added = 0, dupes = 0, invalid = 0;

    for (const entry of entries) {
      const rawPhone = String(entry.phone || '').trim();
      if (!rawPhone) continue;
      const norm = normalizePhone(rawPhone);
      const dedupeKey = norm.digits || rawPhone;
      if (existing.has(dedupeKey)) { dupes++; continue; }
      existing.add(dedupeKey);
      if (!norm.valid) invalid++;
      const rec = {
        id: Utils.generateId('warec'),
        listId: list.id,
        phone: rawPhone,
        digits: norm.digits,
        displayPhone: norm.display,
        name: String(entry.name || '').trim(),
        company: String(entry.company || '').trim(),
        custom_field: String(entry.custom_field || '').trim(),
        valid: norm.valid,
        status: norm.valid ? 'pending' : 'invalid',
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      await DB.put(DB.STORES.WHATSAPP_RECORDS, rec);
      recordsCache.push(rec);
      added++;
    }
    Utils.showToast(`Added ${added} number(s) (${dupes} duplicate(s) removed, ${invalid} invalid)`, 'success');
  }

  function renderNumbersView() {
    const container = document.getElementById('view-whatsapp-numbers');
    if (!container) return;

    const currentList = listsCache.find((l) => l.id === activeListId) || null;
    const listRecords = currentList ? recordsCache.filter((r) => r.listId === currentList.id) : recordsCache;
    const activeTpl = templatesCache.find((t) => t.id === selectedTemplateId) || templatesCache[0] || null;
    const ccOptions = (sel) => WA_COUNTRY_CODES.map((x) => `<option value="${x.c}" ${sel === x.c ? 'selected' : ''}>${x.l}</option>`).join('');

    container.innerHTML = `
      <!-- WhatsApp Summary Card (Exact email16.html Workflow) -->
      <div class="spt-card p-3 mb-3 d-flex align-items-center justify-content-between gap-2" style="background: linear-gradient(135deg, rgba(22,163,74,0.12), rgba(16,185,129,0.06)); border-color: rgba(22,163,74,0.25);">
        <div class="d-flex align-items-center gap-3">
          <span class="spt-stat-icon bg-success text-white"><i class="bi bi-whatsapp"></i></span>
          <div>
            <div class="fs-4 fw-bold lh-1">${listRecords.length}</div>
            <div class="small text-muted">Numbers ready</div>
          </div>
        </div>
        <button type="button" class="btn btn-sm btn-outline-secondary rounded-circle" id="waRefreshBtn" title="Refresh list" style="width:38px;height:38px;"><i class="bi bi-arrow-clockwise"></i></button>
      </div>

      <!-- WhatsApp Tabs: Send | Message Templates (Exact email16.html) -->
      <ul class="nav nav-tabs mb-3">
        <li class="nav-item">
          <button type="button" class="nav-link ${waSubTab === 'send' ? 'active fw-semibold' : ''}" data-watab="send">Send</button>
        </li>
        <li class="nav-item">
          <button type="button" class="nav-link ${waSubTab === 'templates' ? 'active fw-semibold' : ''}" data-watab="templates" id="waSwitchToTplBtn">Message Templates (${templatesCache.length})</button>
        </li>
      </ul>

      ${waSubTab === 'templates' ? `
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <p class="small text-muted mb-0"><i class="bi bi-info-circle me-1"></i>Manage your WhatsApp message templates</p>
          <button type="button" class="btn btn-whatsapp btn-sm fw-semibold" id="waSubNewTplBtn"><i class="bi bi-plus-lg me-1"></i>New Template</button>
        </div>
        <div class="row g-3">
          ${templatesCache.length === 0 ? '<div class="col-12"><div class="spt-empty-state"><i class="bi bi-chat-square-text"></i><h6>No WhatsApp templates yet</h6></div></div>' : templatesCache.map((t) => `
            <div class="col-12 col-md-6 col-xl-4">
              <div class="spt-card p-3 h-100 d-flex flex-column">
                <div class="d-flex justify-content-between align-items-start gap-2 mb-1">
                  <h6 class="fw-bold mb-0 text-truncate">${Utils.escapeHtml(t.name)}</h6>
                  <button type="button" class="btn btn-sm btn-outline-danger py-0 px-1" data-wasubdel="${t.id}" title="Delete"><i class="bi bi-trash"></i></button>
                </div>
                <p class="small text-muted flex-grow-1 mb-3" style="white-space:pre-line;">${Utils.escapeHtml(t.body.slice(0, 140))}</p>
                <div class="d-flex justify-content-between align-items-center pt-2 border-top">
                  <small class="text-muted">${t.body.length} chars</small>
                  <button type="button" class="btn btn-sm btn-whatsapp" data-wasubuse="${t.id}"><i class="bi bi-check2-square me-1"></i>Use</button>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      ` : `
        <!-- 1. Send Single Message Card (Exact email16.html) -->
        <div class="spt-card p-3 mb-3">
          <div class="fw-bold mb-2"><i class="bi bi-send text-success me-1"></i>Send Single Message</div>
          <div class="row g-2">
            <div class="col-5 col-sm-4">
              <label class="form-label small fw-semibold mb-1">Country Code</label>
              <select class="form-select form-select-sm" id="waSingleCc">${ccOptions(defaultCountryCode)}</select>
            </div>
            <div class="col-7 col-sm-8">
              <label class="form-label small fw-semibold mb-1">Phone Number (without country code)</label>
              <input type="tel" class="form-control form-control-sm" id="waSinglePhone" placeholder="e.g. 9876543210">
            </div>
            <div class="col-12">
              <label class="form-label small fw-semibold mb-1">Select Message Template</label>
              <select class="form-select form-select-sm" id="waSingleTplSel">
                <option value="">-- Custom Message --</option>
                ${templatesCache.map((t) => `<option value="${t.id}" ${t.id === activeTpl?.id ? 'selected' : ''}>${Utils.escapeHtml(t.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-12">
              <label class="form-label small fw-semibold mb-1">Message</label>
              <textarea class="form-control form-control-sm" id="waSingleMsg" rows="4" placeholder="Type your WhatsApp message...">${activeTpl ? Utils.escapeHtml(activeTpl.body) : ''}</textarea>
            </div>
            <div class="col-12 d-flex flex-wrap gap-2">
              <button type="button" class="btn btn-whatsapp fw-bold flex-fill" id="waSingleSendBtn"><i class="bi bi-whatsapp me-2"></i>Send via WhatsApp</button>
              <button type="button" class="btn btn-outline-secondary btn-sm" id="waSingleCopyBtn"><i class="bi bi-clipboard"></i></button>
              <button type="button" class="btn btn-outline-primary btn-sm" id="waSingleLinkBtn"><i class="bi bi-link-45deg"></i></button>
            </div>
          </div>
        </div>

        <!-- 2. Upload Numbers Dropzone (Exact email16.html) -->
        <div class="fw-bold mb-2"><i class="bi bi-cloud-upload text-success me-1"></i>Upload Numbers</div>
        <label class="spt-card p-4 mb-3 text-center d-block" style="border-style:dashed;cursor:pointer;">
          <i class="bi bi-cloud-upload fs-2 text-success"></i>
          <div class="fw-semibold mt-2">Upload JSON / CSV / TXT file with phone numbers</div>
          <small class="text-muted">Format: ["+911234567890", "+911234567891"] or without country code (will use +91)</small>
          <input type="file" id="waImportFile" accept=".json,.csv,.txt,.xlsx,.xls" hidden>
        </label>

        <!-- 3. Add Number Manually (Exact email16.html) -->
        <div class="fw-bold mb-2"><i class="bi bi-person-plus text-success me-1"></i>Add Number Manually</div>
        <div class="spt-card p-3 mb-3">
          <div class="row g-2 align-items-end">
            <div class="col-5 col-sm-4">
              <label class="form-label small fw-semibold mb-1">Country Code</label>
              <select class="form-select form-select-sm" id="waManualCc">${ccOptions(defaultCountryCode)}</select>
            </div>
            <div class="col-7 col-sm-8">
              <label class="form-label small fw-semibold mb-1">Phone Number (without country code)</label>
              <div class="input-group input-group-sm">
                <input type="tel" class="form-control" id="waManualPhone" placeholder="e.g. 9876543210">
                <button type="button" class="btn btn-whatsapp fw-semibold" id="waManualAddBtn"><i class="bi bi-plus-lg me-1"></i>Add</button>
              </div>
            </div>
          </div>
        </div>

        <!-- 4. Number List & Bulk Actions (Exact email16.html) -->
        <div class="fw-bold mb-2"><i class="bi bi-list-check text-success me-1"></i>Number List</div>
        <div class="d-flex flex-wrap align-items-center gap-2 mb-3">
          <button type="button" class="btn btn-sm btn-outline-secondary" id="waSampleJsonBtn"><i class="bi bi-download me-1"></i>Download Sample JSON</button>
          <button type="button" class="btn btn-sm btn-outline-danger ${selectedRecIds.size ? '' : 'd-none'}" id="waRemSelBtn"><i class="bi bi-trash me-1"></i>Delete Selected (${selectedRecIds.size})</button>
          <button type="button" class="btn btn-sm btn-outline-primary" id="waExportBtn"><i class="bi bi-download me-1"></i>Download Selected</button>
          <label class="ms-auto small d-inline-flex align-items-center gap-1 mb-0" style="cursor:pointer;">
            Select All <input type="checkbox" class="form-check-input" id="waSelAllCb" ${listRecords.length && selectedRecIds.size === listRecords.length ? 'checked' : ''}>
          </label>
        </div>

        ${listRecords.length === 0 ? `
          <div class="spt-empty-state">
            <i class="bi bi-whatsapp text-success"></i>
            <h6 class="fw-bold">No WhatsApp numbers yet</h6>
            <p class="text-muted small mb-0">Upload a JSON file or add numbers manually.</p>
          </div>
        ` : `
          <div class="spt-card p-2">
            <div class="d-flex justify-content-between align-items-center px-2 py-1 small text-muted border-bottom mb-1">
              <span><i class="bi bi-phone-check me-1"></i>${listRecords.length} numbers</span>
              <span>Select template &amp; send</span>
            </div>
            ${listRecords.map((r) => `
              <div class="d-flex flex-wrap align-items-center gap-2 p-2 border-bottom">
                <input type="checkbox" class="form-check-input wa-rec-cb" data-id="${r.id}" ${selectedRecIds.has(r.id) ? 'checked' : ''}>
                <span class="rounded-circle bg-success-subtle text-success d-inline-flex align-items-center justify-content-center flex-shrink-0" style="width:34px;height:34px;"><i class="bi bi-phone"></i></span>
                <div class="flex-grow-1 min-w-0">
                  <div class="fw-semibold small text-truncate">${Utils.escapeHtml(r.displayPhone)}</div>
                  ${r.name ? `<div class="small text-muted text-truncate">${Utils.escapeHtml(r.name)}</div>` : ''}
                </div>
                <select class="form-select form-select-sm wa-row-tpl" data-id="${r.id}" style="width:auto;max-width:160px;">
                  ${templatesCache.map((t) => `<option value="${t.id}" ${t.id === selectedTemplateId ? 'selected' : ''}>${Utils.escapeHtml(t.name)}</option>`).join('')}
                </select>
                <button type="button" class="btn btn-sm btn-whatsapp" data-wasend="${r.id}"><i class="bi bi-whatsapp me-1"></i>Send</button>
                <button type="button" class="btn btn-sm btn-outline-danger" data-wadelnum="${r.id}" title="Delete"><i class="bi bi-trash"></i></button>
              </div>
            `).join('')}
          </div>
        `}
      `}
    `;

    bindNumbersEvents(container, listRecords, activeTpl);
  }

  function bindNumbersEvents(container, listRecords, activeTpl) {
    container.querySelector('#waRefreshBtn')?.addEventListener('click', () => renderNumbersView());
    container.querySelectorAll('[data-watab]').forEach((b) => {
      b.addEventListener('click', () => {
        waSubTab = b.getAttribute('data-watab');
        renderNumbersView();
      });
    });

    container.querySelector('#waSubNewTplBtn')?.addEventListener('click', () => {
      window.SPT.App.navigate('whatsapp-templates');
    });
    container.querySelectorAll('[data-wasubuse]').forEach((b) => {
      b.addEventListener('click', () => {
        selectedTemplateId = b.getAttribute('data-wasubuse');
        waSubTab = 'send';
        renderNumbersView();
      });
    });
    container.querySelectorAll('[data-wasubdel]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-wasubdel');
        await DB.remove(DB.STORES.WHATSAPP_TEMPLATES, id);
        templatesCache = templatesCache.filter((t) => t.id !== id);
        renderNumbersView();
      });
    });

    // Single Send events
    container.querySelector('#waSingleTplSel')?.addEventListener('change', (e) => {
      selectedTemplateId = e.target.value;
      const tpl = templatesCache.find((t) => t.id === selectedTemplateId);
      const msgEl = container.querySelector('#waSingleMsg');
      if (tpl && msgEl) msgEl.value = tpl.body;
    });
    const buildSingleWaUrl = () => {
      const cc = container.querySelector('#waSingleCc')?.value || defaultCountryCode || '91';
      const rawPhone = container.querySelector('#waSinglePhone')?.value || '';
      const norm = normalizePhone(rawPhone, cc);
      if (!norm.valid) {
        Utils.showToast('Please enter a valid phone number', 'warning');
        return null;
      }
      const msg = container.querySelector('#waSingleMsg')?.value || '';
      return `https://wa.me/${norm.digits}${msg.trim() ? `?text=${encodeURIComponent(msg)}` : ''}`;
    };
    container.querySelector('#waSingleSendBtn')?.addEventListener('click', () => {
      const url = buildSingleWaUrl();
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    });
    container.querySelector('#waSingleLinkBtn')?.addEventListener('click', () => {
      const url = buildSingleWaUrl();
      if (url) Utils.copyToClipboard(url, 'WhatsApp link copied');
    });
    container.querySelector('#waSingleCopyBtn')?.addEventListener('click', () => {
      const msg = container.querySelector('#waSingleMsg')?.value || '';
      if (!msg.trim()) return Utils.showToast('Message is empty', 'warning');
      Utils.copyToClipboard(msg, 'WhatsApp message copied');
    });

    container.querySelector('#waManualAddBtn')?.addEventListener('click', async () => {
      const cc = container.querySelector('#waManualCc')?.value || defaultCountryCode || '91';
      const raw = (container.querySelector('#waManualPhone')?.value || '').trim();
      if (!raw) return Utils.showToast('Please enter a valid phone number', 'warning');
      defaultCountryCode = cc;
      await importNumbers([{ phone: raw.startsWith('+') ? raw : `+${cc}${raw.replace(/\D/g, '')}` }], 'WhatsApp List');
      renderNumbersView();
    });

    container.querySelector('#waImportFile')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const ext = file.name.split('.').pop().toLowerCase();
      let rows = [];
      if (ext === 'json') {
        try {
          const parsed = JSON.parse(await file.text());
          const arr = Array.isArray(parsed) ? parsed : (parsed.numbers || []);
          rows = arr.map((item) => (typeof item === 'string' ? [item] : [item.phone || item.number || '', item.name || '', item.company || '']));
        } catch (_) {
          Utils.showToast('Invalid JSON file', 'danger');
          e.target.value = ''; return;
        }
      } else if (ext === 'xlsx' || ext === 'xls') {
        if (typeof window.XLSX === 'undefined') {
          Utils.showToast('XLSX library unavailable offline. Use JSON, CSV or TXT.', 'warning');
          e.target.value = ''; return;
        }
        const buf = await file.arrayBuffer();
        const wb = window.XLSX.read(buf, { type: 'array' });
        rows = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
      } else {
        const text = await file.text();
        rows = (ext === 'txt' && !text.includes(','))
          ? text.split(/[\r\n;]+/).map((l) => [l.trim()]).filter((r) => r[0])
          : Utils.parseCsv(text);
      }
      if (!rows.length) { e.target.value = ''; return Utils.showToast('No data found in file', 'warning'); }
      const hasHeader = rows[0].some((h) => /phone|mobile|number|whatsapp/i.test(String(h)));
      const headers = hasHeader ? rows[0].map((h) => String(h).toLowerCase().trim()) : [];
      const phoneIdx = headers.findIndex((h) => /phone|mobile|number|whatsapp/.test(h));
      const pCol = phoneIdx !== -1 ? phoneIdx : 0;
      const nameIdx = headers.indexOf('name');
      const compIdx = headers.indexOf('company');

      const entries = [];
      for (let i = hasHeader ? 1 : 0; i < rows.length; i++) {
        const r = rows[i];
        if (!r || !r.length) continue;
        entries.push({
          phone: r[pCol] || '',
          name: nameIdx !== -1 ? r[nameIdx] : (r[1] || ''),
          company: compIdx !== -1 ? r[compIdx] : ''
        });
      }
      await importNumbers(entries, file.name.replace(/\.[^.]+$/, ''));
      e.target.value = '';
      renderNumbersView();
    });

    container.querySelector('#waSampleJsonBtn')?.addEventListener('click', () => {
      Utils.downloadFile('sample_whatsapp_numbers.json', JSON.stringify(['+919876543210', '+919123456789'], null, 2), 'application/json;charset=utf-8');
    });

    container.querySelector('#waExportBtn')?.addEventListener('click', () => {
      const chosen = selectedRecIds.size ? listRecords.filter((r) => selectedRecIds.has(r.id)) : listRecords;
      Utils.downloadFile('whatsapp_numbers.json', JSON.stringify(chosen.map((r) => r.displayPhone), null, 2), 'application/json;charset=utf-8');
    });

    container.querySelector('#waSelAllCb')?.addEventListener('change', (e) => {
      if (e.target.checked) listRecords.forEach((r) => selectedRecIds.add(r.id));
      else selectedRecIds.clear();
      renderNumbersView();
    });
    container.querySelectorAll('.wa-rec-cb').forEach((cb) => {
      cb.addEventListener('change', () => {
        const id = cb.getAttribute('data-id');
        if (cb.checked) selectedRecIds.add(id); else selectedRecIds.delete(id);
        renderNumbersView();
      });
    });
    container.querySelector('#waRemSelBtn')?.addEventListener('click', async () => {
      for (const id of selectedRecIds) await DB.remove(DB.STORES.WHATSAPP_RECORDS, id);
      recordsCache = recordsCache.filter((r) => !selectedRecIds.has(r.id));
      selectedRecIds.clear();
      renderNumbersView();
    });

    container.querySelectorAll('[data-wasend]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-wasend');
        const rec = recordsCache.find((r) => r.id === id);
        const rowTplSel = container.querySelector(`.wa-row-tpl[data-id="${id}"]`);
        const chosenTpl = (rowTplSel ? templatesCache.find((t) => t.id === rowTplSel.value) : null) || activeTpl;
        if (rec) { await openWhatsAppForRecipient(rec, chosenTpl); }
      });
    });
    container.querySelectorAll('[data-wadelnum]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-wadelnum');
        await DB.remove(DB.STORES.WHATSAPP_RECORDS, id);
        recordsCache = recordsCache.filter((r) => r.id !== id);
        selectedRecIds.delete(id);
        renderNumbersView();
      });
    });
  }

  async function init() {
    await loadData();
  }

  return {
    init,
    reload: loadData,
    renderTemplatesView,
    renderNumbersView,
    getTemplates: () => templatesCache,
    getRecords: () => recordsCache
  };
})();
