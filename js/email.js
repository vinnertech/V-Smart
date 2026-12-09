/**
 * Smart Productivity Toolkit - Email Templates, Contacts & Individual Recipient Composer
 */
window.SPT = window.SPT || {};

window.SPT.Email = (() => {
  'use strict';

  const { DB, Utils } = window.SPT;

  let templatesCache = [];
  let contactsCache = [];
  let listsCache = [];
  let recordsCache = [];

  const STARTER_PRESETS = [
    {
      name: 'Job Application',
      category: 'Career',
      tags: 'job, application',
      subject: 'Application for {{position}} at {{company}} – {{name}}',
      body: 'Dear Hiring Manager,\n\nI am writing to express my interest in the {{position}} role at {{company}}.\n\nWith my background in {{custom_field}}, I am confident I can contribute immediately to your team. Please find my details attached.\n\nBest regards,\n{{name}}\n{{date}}'
    },
    {
      name: 'Follow-Up Email',
      category: 'Business',
      tags: 'follow-up',
      subject: 'Following up on our conversation – {{company}}',
      body: 'Hi {{name}},\n\nI hope you are doing well. I wanted to follow up regarding {{custom_field}} for {{company}}.\n\nPlease let me know if you have any questions or would like to schedule a quick call.\n\nBest regards,'
    },
    {
      name: 'Meeting Request',
      category: 'Business',
      tags: 'meeting, schedule',
      subject: 'Meeting Request: {{company}} & {{custom_field}}',
      body: 'Hi {{name}},\n\nI would love to connect for a brief 15-minute meeting to discuss {{custom_field}} with {{company}}.\n\nAre you available this week? Let me know what time works best for you.\n\nThanks,'
    },
    {
      name: 'Payment Reminder',
      category: 'Finance',
      tags: 'invoice, payment',
      subject: 'Friendly Reminder: Invoice {{custom_field}} for {{company}}',
      body: 'Hello {{name}},\n\nThis is a gentle reminder regarding invoice {{custom_field}} dated {{date}} for {{company}}.\n\nPlease let us know if you need any additional details or another copy of the invoice.\n\nThank you!'
    },
    {
      name: 'Client Proposal',
      category: 'Sales',
      tags: 'proposal, client',
      subject: 'Proposal for {{company}} – {{custom_field}}',
      body: 'Hi {{name}},\n\nThank you for the opportunity to submit our proposal for {{company}}.\n\nScope Summary: {{custom_field}}\nDate: {{date}}\n\nWe look forward to your feedback.\n\nWarm regards,'
    },
    {
      name: 'Thank You Email',
      category: 'General',
      tags: 'thank-you',
      subject: 'Thank you, {{name}}!',
      body: 'Hi {{name}},\n\nThank you for your time and support regarding {{custom_field}} at {{company}}.\n\nWishing you a great week ahead!\n\nBest regards,'
    }
  ];

  // Template view state
  let tplSearch = '';
  let tplCat = '';
  let tplDraft = null;
  let tplPreviewId = null;

  // Contacts view state
  let contactSearch = '';
  let contactGroup = '';
  let contactDraft = null;
  let selectedContactIds = new Set();

  // Recipient List view state
  let activeListId = null;
  let selectedTemplateId = '';
  let recSearch = '';
  let recFilter = 'all'; // 'all' | 'valid' | 'invalid' | 'pending' | 'sent' | 'skipped'
  let selectedRecIds = new Set();
  let activeStepIndex = 0;

  async function loadData() {
    const [tpls, contacts, lists, recs] = await Promise.all([
      DB.getAll(DB.STORES.EMAIL_TEMPLATES),
      DB.getAll(DB.STORES.CONTACTS),
      DB.getAll(DB.STORES.RECIPIENT_LISTS),
      DB.getAll(DB.STORES.RECIPIENT_RECORDS)
    ]);
    templatesCache = tpls.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    contactsCache = contacts.sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
    listsCache = lists.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    recordsCache = recs;

    if (!activeListId && listsCache.length > 0) {
      activeListId = listsCache[0].id;
    }
    if (!selectedTemplateId && templatesCache.length > 0) {
      selectedTemplateId = templatesCache[0].id;
    }
  }

  // ==================== PLACEHOLDER & COMPOSE ENGINE ====================
  function resolvePlaceholders(text, recipient = {}) {
    const todayStr = Utils.formatDate(Date.now());
    const map = {
      name: recipient.name || '',
      email: recipient.email || '',
      company: recipient.company || '',
      position: recipient.position || '',
      date: todayStr,
      custom_field: recipient.custom_field || ''
    };
    const missing = new Set();
    const resolved = String(text || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (full, key) => {
      const k = key.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(map, k) && map[k]) {
        return map[k];
      }
      missing.add(key);
      return full;
    });
    return { resolved, missing: Array.from(missing) };
  }

  function buildComposeUrls({ to, cc, bcc, subject, body }) {
    const gmailParams = new URLSearchParams();
    gmailParams.set('view', 'cm');
    gmailParams.set('fs', '1');
    if (to) gmailParams.set('to', to);
    if (cc) gmailParams.set('cc', cc);
    if (bcc) gmailParams.set('bcc', bcc);
    if (subject) gmailParams.set('su', subject);
    if (body) gmailParams.set('body', body);
    const gmailUrl = `https://mail.google.com/mail/?${gmailParams.toString()}`;

    const mailtoParts = [];
    if (cc) mailtoParts.push(`cc=${encodeURIComponent(cc)}`);
    if (bcc) mailtoParts.push(`bcc=${encodeURIComponent(bcc)}`);
    if (subject) mailtoParts.push(`subject=${encodeURIComponent(subject)}`);
    if (body) mailtoParts.push(`body=${encodeURIComponent(body)}`);
    const mailtoUrl = `mailto:${encodeURIComponent(to || '')}${mailtoParts.length ? '?' + mailtoParts.join('&') : ''}`;

    return { gmailUrl, mailtoUrl };
  }

  async function openComposeForRecipient(rec, template) {
    if (!template) {
      Utils.showToast('Please select an email template first.', 'warning');
      return false;
    }
    if (!rec.valid) {
      Utils.showToast('Cannot compose for an invalid email address.', 'error');
      return false;
    }

    const subjRes = resolvePlaceholders(template.subject, rec);
    const bodyRes = resolvePlaceholders(template.body, rec);
    const allMissing = Array.from(new Set([...subjRes.missing, ...bodyRes.missing]));

    if (allMissing.length > 0) {
      const proceed = await Utils.confirmDialog({
        title: 'Missing Placeholder Values',
        message: `The following placeholders have no value for ${rec.email}: ${allMissing.map((m) => `{{${m}}}`).join(', ')}. Open compose window anyway?`,
        confirmText: 'Open Anyway',
        confirmVariant: 'warning'
      });
      if (!proceed) return false;
    }

    const bodyText = template.senderName
      ? `${bodyRes.resolved}\n\n— ${template.senderName}`
      : bodyRes.resolved;

    const { gmailUrl, mailtoUrl } = buildComposeUrls({
      to: rec.email,
      cc: template.cc || '',
      bcc: template.bcc || '',
      subject: subjRes.resolved,
      body: bodyText
    });

    const pref = window.SPT.State?.settings?.defaultEmailClient || 'gmail';
    if (pref === 'mailto') {
      window.location.href = mailtoUrl;
    } else {
      const win = window.open(gmailUrl, '_blank', 'noopener,noreferrer');
      if (!win) {
        Utils.showToast('Popup blocked — using mailto fallback', 'warning');
        window.location.href = mailtoUrl;
      }
    }

    // Only mark as "opened", NEVER automatically as "sent"
    if (rec.status === 'pending') {
      rec.status = 'opened';
      rec.updatedAt = Date.now();
      await DB.put(DB.STORES.RECIPIENT_RECORDS, rec);
    }
    if (window.SPT.App) window.SPT.App.recordRecent('template', template.id, template.name);
    return true;
  }

  // ==================== 1. EMAIL TEMPLATES VIEW ====================
  function renderTemplatesView() {
    const container = document.getElementById('view-email-templates');
    if (!container) return;

    const categories = Array.from(new Set(templatesCache.map((t) => t.category || 'General'))).sort();
    let list = templatesCache.filter((t) => {
      if (tplCat && (t.category || 'General') !== tplCat) return false;
      if (tplSearch.trim()) {
        const q = tplSearch.toLowerCase().trim();
        const hay = `${t.name} ${t.subject} ${t.body} ${(t.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    list.sort((a, b) => (a.pinned !== b.pinned ? (a.pinned ? -1 : 1) : (b.updatedAt || 0) - (a.updatedAt || 0)));

    const previewTpl = tplPreviewId ? templatesCache.find((t) => t.id === tplPreviewId) : null;
    const activeQuickTpl = templatesCache.find((t) => t.id === selectedTemplateId) || templatesCache[0] || STARTER_PRESETS[0];
    const hr = new Date().getHours();
    const e16Greeting = hr < 12 ? 'Good Morning' : hr < 17 ? 'Good Afternoon' : 'Good Evening';
    const e16Date = new Date().toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'short', day: 'numeric' });

    container.innerHTML = `
      ${tplDraft ? renderTemplateFormHtml(tplDraft) : ''}
      ${previewTpl ? renderTemplatePreviewHtml(previewTpl) : ''}

      <!-- CoverGen Welcome Card (Reference: email16.html) -->
      <div class="spt-e16-welcome mb-3">
        <div class="small opacity-75 fw-semibold">${e16Greeting}</div>
        <h4 class="fw-bold mb-1">Email Cover Letter Generator</h4>
        <div class="small opacity-90 mb-3"><i class="bi bi-calendar3 me-1"></i>${e16Date}</div>
        <div class="d-flex flex-wrap gap-2">
          <span class="spt-e16-chip"><i class="bi bi-bookmark"></i>${templatesCache.length} Templates</span>
          <span class="spt-e16-chip"><i class="bi bi-envelope"></i>${contactsCache.length} Contacts</span>
          <span class="spt-e16-chip"><i class="bi bi-clock"></i>Last updated: Today</span>
        </div>
      </div>

      <!-- CoverGen-Style Quick Email Composer & Statistics (Reference: email16.html) -->
      <div class="spt-card p-3 p-md-4 mb-4">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
          <div>
            <h5 class="fw-bold mb-0"><i class="bi bi-envelope-paper-fill text-primary me-2"></i>Email Templates &amp; Composer</h5>
            <small class="text-muted">Select a template tab below or compose custom email • Opens your email client via <code>mailto:</code></small>
          </div>
          <div class="d-flex flex-wrap gap-1" id="ecQuickTplPills">
            ${(templatesCache.length ? templatesCache : STARTER_PRESETS).slice(0, 6).map((t, i) => `
              <button type="button" class="btn btn-sm ${(t.id ? t.id === activeQuickTpl?.id : i === 0) ? 'btn-primary' : 'btn-outline-secondary'} rounded-pill px-3" data-ec-pick="${t.id || `preset_${i}`}">${Utils.escapeHtml(t.name)}</button>
            `).join('')}
          </div>
        </div>

        <div class="row g-2 mb-3">
          <div class="col-12 col-md-4">
            <label class="form-label small fw-semibold mb-1">To (Recipient Email)</label>
            <input type="text" class="form-control form-control-sm" id="ecQuickTo" placeholder="recipient@example.com (comma separated)" value="${Utils.escapeHtml(activeQuickTpl?.to || '')}">
          </div>
          <div class="col-12 col-md-8">
            <label class="form-label small fw-semibold mb-1">Subject <span class="text-muted fw-normal" id="ecSubCount">(${(activeQuickTpl?.subject || '').length} chars)</span></label>
            <input type="text" class="form-control form-control-sm" id="ecQuickSub" value="${Utils.escapeHtml(activeQuickTpl?.subject || '')}">
          </div>
          <div class="col-12">
            <label class="form-label small fw-semibold mb-1">Email Body</label>
            <textarea class="form-control form-control-sm" id="ecQuickBody" rows="6">${Utils.escapeHtml(activeQuickTpl?.body || '')}</textarea>
            <div class="d-flex justify-content-between align-items-center mt-1 small text-muted">
              <span><i class="bi bi-lightbulb text-warning me-1"></i>Tip: Personalize your email for better response rates.</span>
              <span id="ecBodyCounter">0 chars | 0 words | 0 lines</span>
            </div>
          </div>
        </div>

        <!-- 6-Card Statistics Grid (Reference: email16.html) -->
        <div class="row g-2 mb-3 small text-center" id="ecStatsGrid">
          <div class="col-4 col-md-2"><div class="spt-e16-stat"><div class="fw-bold" id="ecStatChars">0</div><div class="text-muted" style="font-size:0.7rem;">Characters</div></div></div>
          <div class="col-4 col-md-2"><div class="spt-e16-stat"><div class="fw-bold" id="ecStatWords">0</div><div class="text-muted" style="font-size:0.7rem;">Words</div></div></div>
          <div class="col-4 col-md-2"><div class="spt-e16-stat"><div class="fw-bold" id="ecStatLines">0</div><div class="text-muted" style="font-size:0.7rem;">Lines</div></div></div>
          <div class="col-4 col-md-2"><div class="spt-e16-stat"><div class="fw-bold text-truncate" id="ecStatTpl">${Utils.escapeHtml(activeQuickTpl?.name || 'Custom')}</div><div class="text-muted" style="font-size:0.7rem;">Template</div></div></div>
          <div class="col-4 col-md-2"><div class="spt-e16-stat"><div class="fw-bold" id="ecStatRead">1m</div><div class="text-muted" style="font-size:0.7rem;">Read Time</div></div></div>
          <div class="col-4 col-md-2"><div class="spt-e16-stat"><div class="fw-bold text-success" id="ecStatScore">80%</div><div class="text-muted" style="font-size:0.7rem;">Email Score</div></div></div>
        </div>

        <!-- Quick Actions (8-Button Grid matching email16.html) -->
        <div class="row g-2">
          <div class="col-3 col-md-auto flex-md-fill"><button type="button" class="btn btn-outline-secondary w-100 spt-e16-action-btn" id="ecCopyBtn"><i class="bi bi-clipboard"></i><span>Copy</span></button></div>
          <div class="col-3 col-md-auto flex-md-fill"><button type="button" class="btn btn-outline-secondary w-100 spt-e16-action-btn" id="ecPreviewBtn"><i class="bi bi-eye"></i><span>Preview</span></button></div>
          <div class="col-3 col-md-auto flex-md-fill"><button type="button" class="btn btn-primary w-100 spt-e16-action-btn" id="ecSendBtn"><i class="bi bi-envelope-arrow-up"></i><span>Send</span></button></div>
          <div class="col-3 col-md-auto flex-md-fill"><button type="button" class="btn btn-outline-secondary w-100 spt-e16-action-btn" id="ecExportTxtBtn"><i class="bi bi-download"></i><span>Export</span></button></div>
          <div class="col-4 col-md-auto flex-md-fill"><button type="button" class="btn btn-outline-primary w-100 spt-e16-action-btn" id="ecSaveTplBtn"><i class="bi bi-bookmark-plus"></i><span>Save Tpl</span></button></div>
          <div class="col-4 col-md-auto flex-md-fill"><button type="button" class="btn btn-outline-secondary w-100 spt-e16-action-btn" id="ecResetBtn"><i class="bi bi-arrow-counterclockwise"></i><span>Reset</span></button></div>
          <div class="col-4 col-md-auto flex-md-fill"><button type="button" class="btn btn-outline-secondary w-100 spt-e16-action-btn" id="ecShareBtn"><i class="bi bi-share"></i><span>Share</span></button></div>
        </div>
        <div id="ecLivePreviewBox" class="d-none mt-3 p-3 rounded-3 bg-body-tertiary border"></div>
      </div>

      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div>
          <h5 class="fw-bold mb-0">Email Templates</h5>
          <small class="text-muted">Create unlimited reusable templates with personalization placeholders like {{name}}, {{company}}, {{date}}.</small>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="tplNewBtn"><i class="bi bi-plus-lg me-1"></i>New Template</button>
      </div>

      <div class="spt-card p-3 mb-3">
        <div class="row g-2">
          <div class="col-12 col-md-7">
            <input type="search" class="form-control" id="tplSearchInput" placeholder="Search templates..." value="${Utils.escapeHtml(tplSearch)}">
          </div>
          <div class="col-12 col-md-5">
            <select class="form-select" id="tplCatFilter">
              <option value="">All Categories</option>
              ${categories.map((c) => `<option value="${Utils.escapeHtml(c)}" ${tplCat === c ? 'selected' : ''}>${Utils.escapeHtml(c)}</option>`).join('')}
            </select>
          </div>
        </div>
      </div>

      ${list.length === 0 ? `
        <div class="spt-empty-state">
          <i class="bi bi-envelope-paper"></i>
          <h6 class="fw-bold">No Email Templates Yet</h6>
          <p class="text-muted small mb-3">Create templates for job applications, follow-ups, invoices, or client outreach.</p>
          <button type="button" class="btn btn-primary btn-sm" id="tplEmptyNewBtn"><i class="bi bi-plus-lg me-1"></i>Create First Template</button>
        </div>
      ` : `
        <div class="row g-3">
          ${list.map((t) => `
            <div class="col-12 col-md-6 col-xl-4">
              <div class="spt-card spt-card-hover p-3 h-100 d-flex flex-column">
                <div class="d-flex align-items-start justify-content-between gap-2 mb-1">
                  <h6 class="fw-bold mb-0 text-truncate">
                    ${t.pinned ? '<i class="bi bi-pin-angle-fill text-primary me-1"></i>' : ''}
                    ${Utils.escapeHtml(t.name)}
                  </h6>
                  <button type="button" class="btn btn-sm p-0 border-0 bg-transparent ${t.favorite ? 'text-warning' : 'text-muted'}" data-tfav="${t.id}">
                    <i class="bi bi-star${t.favorite ? '-fill' : ''}"></i>
                  </button>
                </div>
                <div class="small fw-semibold text-primary text-truncate mb-1">${Utils.escapeHtml(t.subject)}</div>
                <div class="small text-muted mb-2 flex-grow-1" style="white-space: pre-line; max-height: 64px; overflow: hidden;">
                  ${Utils.escapeHtml(t.body)}
                </div>
                <div class="d-flex flex-wrap gap-1 mb-2">
                  <span class="badge bg-primary-subtle text-primary">${Utils.escapeHtml(t.category || 'General')}</span>
                  ${(t.tags || []).slice(0, 3).map((tag) => `<span class="badge bg-secondary-subtle text-secondary">#${Utils.escapeHtml(tag)}</span>`).join('')}
                </div>
                <div class="d-flex flex-wrap gap-1 pt-2 border-top">
                  <button class="btn btn-sm btn-primary flex-grow-1" data-tuse="${t.id}"><i class="bi bi-send me-1"></i>Use</button>
                  <button class="btn btn-sm btn-outline-whatsapp" data-twa="${t.id}" title="Share to WhatsApp"><i class="bi bi-whatsapp"></i></button>
                  <button class="btn btn-sm btn-outline-secondary" data-tprev="${t.id}" title="Preview"><i class="bi bi-eye"></i></button>
                  <button class="btn btn-sm btn-outline-secondary" data-tcopysub="${t.id}" title="Copy Subject"><i class="bi bi-type"></i></button>
                  <button class="btn btn-sm btn-outline-secondary" data-tcopybody="${t.id}" title="Copy Body"><i class="bi bi-clipboard"></i></button>
                  <button class="btn btn-sm btn-outline-secondary" data-tpin="${t.id}" title="Pin"><i class="bi bi-pin-angle"></i></button>
                  <button class="btn btn-sm btn-outline-secondary" data-tdup="${t.id}" title="Duplicate"><i class="bi bi-files"></i></button>
                  <button class="btn btn-sm btn-outline-secondary" data-tedit="${t.id}" title="Edit"><i class="bi bi-pencil"></i></button>
                  <button class="btn btn-sm btn-outline-danger" data-tdel="${t.id}" title="Delete"><i class="bi bi-trash"></i></button>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      `}
    `;

    bindTemplateEvents(container);
  }

  function renderTemplateFormHtml(d) {
    return `
      <div class="spt-card p-3 p-md-4 mb-4 border-primary">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <h5 class="fw-bold mb-0">${d.id ? 'Edit Email Template' : 'Create Email Template'}</h5>
          <div class="d-flex align-items-center gap-2">
            <select class="form-select form-select-sm" id="tfPresetSelect" style="width: auto;">
              <option value="">Load Starter Preset...</option>
              ${STARTER_PRESETS.map((p, i) => `<option value="${i}">${Utils.escapeHtml(p.name)}</option>`).join('')}
            </select>
            <button type="button" class="btn-close" id="tplCancelTop"></button>
          </div>
        </div>
        <form id="tplForm" class="row g-3">
          <div class="col-md-6">
            <label class="form-label small fw-semibold">Template Name *</label>
            <input type="text" class="form-control" id="tfName" required placeholder="e.g., Job Application" value="${Utils.escapeHtml(d.name)}">
          </div>
          <div class="col-md-3">
            <label class="form-label small fw-semibold">Category</label>
            <input type="text" class="form-control" id="tfCat" placeholder="Business, Career..." value="${Utils.escapeHtml(d.category)}">
          </div>
          <div class="col-md-3">
            <label class="form-label small fw-semibold">Tags (comma separated)</label>
            <input type="text" class="form-control" id="tfTags" placeholder="outreach, follow-up" value="${Utils.escapeHtml(d.tags)}">
          </div>
          <div class="col-md-6">
            <label class="form-label small fw-semibold">Default To (optional)</label>
            <input type="email" class="form-control" id="tfTo" placeholder="recipient@example.com" value="${Utils.escapeHtml(d.to)}">
          </div>
          <div class="col-md-6">
            <label class="form-label small fw-semibold">Sender Display Name (optional)</label>
            <input type="text" class="form-control" id="tfSender" placeholder="Your Name" value="${Utils.escapeHtml(d.senderName)}">
          </div>
          <div class="col-md-6">
            <label class="form-label small fw-semibold">CC (comma separated)</label>
            <input type="text" class="form-control" id="tfCc" value="${Utils.escapeHtml(d.cc)}">
          </div>
          <div class="col-md-6">
            <label class="form-label small fw-semibold">BCC (comma separated)</label>
            <input type="text" class="form-control" id="tfBcc" value="${Utils.escapeHtml(d.bcc)}">
          </div>
          <div class="col-12">
            <label class="form-label small fw-semibold">Email Subject *</label>
            <input type="text" class="form-control" id="tfSubject" required placeholder="Subject (supports {{name}}, {{company}}, {{date}})" value="${Utils.escapeHtml(d.subject)}">
          </div>
          <div class="col-12">
            <label class="form-label small fw-semibold">Email Body *</label>
            <textarea class="form-control" id="tfBody" rows="6" required placeholder="Hi {{name}},&#10;&#10;...">${Utils.escapeHtml(d.body)}</textarea>
            <div class="form-text">Supported placeholders: <code>{{name}}</code> <code>{{email}}</code> <code>{{company}}</code> <code>{{position}}</code> <code>{{date}}</code> <code>{{custom_field}}</code></div>
          </div>
          <div class="col-12 d-flex justify-content-end gap-2">
            <button type="button" class="btn btn-outline-secondary" id="tplCancelBtn">Cancel</button>
            <button type="submit" class="btn btn-primary"><i class="bi bi-check2 me-1"></i>Save Template</button>
          </div>
        </form>
      </div>
    `;
  }

  function renderTemplatePreviewHtml(t) {
    const sampleRec = {
      name: 'Alex Morgan',
      email: 'alex@acme.com',
      company: 'Acme Corp',
      position: 'Product Manager',
      custom_field: 'Project Alpha'
    };
    const subSample = resolvePlaceholders(t.subject, sampleRec).resolved;
    const bodySample = resolvePlaceholders(t.body, sampleRec).resolved;
    return `
      <div class="spt-card p-3 p-md-4 mb-4 bg-body-tertiary">
        <div class="d-flex justify-content-between align-items-center mb-2">
          <h6 class="fw-bold mb-0"><i class="bi bi-eye me-1 text-primary"></i>Preview: ${Utils.escapeHtml(t.name)}</h6>
          <div class="d-flex align-items-center gap-2">
            <button type="button" class="btn btn-sm btn-whatsapp" data-twa="${t.id}"><i class="bi bi-whatsapp me-1"></i>Share on WhatsApp</button>
            <button type="button" class="btn-close" id="tplClosePrevBtn"></button>
          </div>
        </div>
        <div class="small mb-1"><strong>Sample Subject:</strong> ${Utils.escapeHtml(subSample)}</div>
        ${t.to ? `<div class="small mb-1"><strong>To:</strong> ${Utils.escapeHtml(t.to)}</div>` : ''}
        ${t.cc ? `<div class="small mb-1"><strong>CC:</strong> ${Utils.escapeHtml(t.cc)}</div>` : ''}
        <pre class="p-3 rounded-3 border bg-body mt-2 mb-0 small" style="white-space: pre-wrap; font-family: inherit;">${Utils.escapeHtml(bodySample)}</pre>
        <div class="form-text mt-1">Preview rendered using sample values (Alex Morgan, Acme Corp, Project Alpha).</div>
      </div>
    `;
  }

  function bindTemplateEvents(container) {
    const startNew = () => {
      tplDraft = { id: null, name: '', subject: '', body: '', to: '', cc: '', bcc: '', senderName: '', category: 'General', tags: '' };
      renderTemplatesView();
    };
    container.querySelector('#tplNewBtn')?.addEventListener('click', startNew);
    container.querySelector('#tplEmptyNewBtn')?.addEventListener('click', startNew);
    container.querySelector('#tplCancelBtn')?.addEventListener('click', () => { tplDraft = null; renderTemplatesView(); });
    container.querySelector('#tplCancelTop')?.addEventListener('click', () => { tplDraft = null; renderTemplatesView(); });
    container.querySelector('#tplClosePrevBtn')?.addEventListener('click', () => { tplPreviewId = null; renderTemplatesView(); });

    container.querySelector('#tfPresetSelect')?.addEventListener('change', (e) => {
      const idx = parseInt(e.target.value, 10);
      if (Number.isNaN(idx) || !STARTER_PRESETS[idx]) return;
      const p = STARTER_PRESETS[idx];
      container.querySelector('#tfName').value = p.name;
      container.querySelector('#tfCat').value = p.category;
      container.querySelector('#tfTags').value = p.tags;
      container.querySelector('#tfSubject').value = p.subject;
      container.querySelector('#tfBody').value = p.body;
      Utils.showToast(`Loaded "${p.name}" preset — customize and save`, 'info');
    });

    container.querySelector('#tplSearchInput')?.addEventListener('input', (e) => { tplSearch = e.target.value; renderTemplatesView(); });
    container.querySelector('#tplCatFilter')?.addEventListener('change', (e) => { tplCat = e.target.value; renderTemplatesView(); });

    container.querySelector('#tplForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const now = Date.now();
      const existing = tplDraft.id ? templatesCache.find((t) => t.id === tplDraft.id) : null;
      const tags = container.querySelector('#tfTags').value.split(',').map((s) => s.trim()).filter(Boolean);
      const record = {
        id: existing ? existing.id : Utils.generateId('tpl'),
        name: container.querySelector('#tfName').value.trim(),
        category: container.querySelector('#tfCat').value.trim() || 'General',
        tags: Array.from(new Set(tags)),
        to: container.querySelector('#tfTo').value.trim(),
        cc: container.querySelector('#tfCc').value.trim(),
        bcc: container.querySelector('#tfBcc').value.trim(),
        senderName: container.querySelector('#tfSender').value.trim(),
        subject: container.querySelector('#tfSubject').value.trim(),
        body: container.querySelector('#tfBody').value,
        favorite: existing ? existing.favorite : false,
        pinned: existing ? existing.pinned : false,
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now
      };
      await DB.put(DB.STORES.EMAIL_TEMPLATES, record);
      if (existing) templatesCache = templatesCache.map((t) => (t.id === record.id ? record : t));
      else templatesCache.unshift(record);
      selectedTemplateId = record.id;
      tplDraft = null;
      Utils.showToast('Email template saved', 'success');
      renderTemplatesView();
    });

    container.querySelector('#ecQuickSub')?.addEventListener('input', updateQuickStats);
    container.querySelector('#ecQuickBody')?.addEventListener('input', updateQuickStats);
    function updateQuickStats() {
      const sub = container.querySelector('#ecQuickSub')?.value || '';
      const bodyTxt = container.querySelector('#ecQuickBody')?.value || '';
      const words = bodyTxt.trim() ? bodyTxt.trim().split(/\s+/).length : 0;
      const lines = bodyTxt ? bodyTxt.split(/\r?\n/).length : 0;
      const mins = Math.max(1, Math.ceil(words / 200));
      let score = 40;
      if (sub.trim().length >= 5) score += 25;
      if (words >= 15) score += 20;
      if (/regards|thanks|sincerely|best/i.test(bodyTxt)) score += 15;
      const setTxt = (id, v) => { const el = container.querySelector(`#${id}`); if (el) el.textContent = v; };
      setTxt('ecSubCount', `(${sub.length} chars)`);
      setTxt('ecBodyCounter', `${bodyTxt.length} chars | ${words} words | ${lines} lines`);
      setTxt('ecStatChars', String(bodyTxt.length));
      setTxt('ecStatWords', String(words));
      setTxt('ecStatLines', String(lines));
      setTxt('ecStatRead', `${mins}m`);
      setTxt('ecStatScore', `${Math.min(100, score)}%`);
    }
    updateQuickStats();

    container.querySelectorAll('[data-ec-pick]').forEach((b) => {
      b.addEventListener('click', () => {
        const key = b.getAttribute('data-ec-pick');
        let t = templatesCache.find((x) => x.id === key);
        if (!t && key.startsWith('preset_')) t = STARTER_PRESETS[Number(key.replace('preset_', ''))];
        if (!t) return;
        if (t.id) selectedTemplateId = t.id;
        container.querySelector('#ecQuickSub').value = t.subject || '';
        container.querySelector('#ecQuickBody').value = t.body || '';
        container.querySelector('#ecStatTpl').textContent = t.name || 'Custom';
        updateQuickStats();
      });
    });

    container.querySelector('#ecSendBtn')?.addEventListener('click', () => {
      const to = container.querySelector('#ecQuickTo')?.value.trim() || '';
      const subject = container.querySelector('#ecQuickSub')?.value || '';
      const bodyTxt = container.querySelector('#ecQuickBody')?.value || '';
      window.location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyTxt)}`;
    });
    container.querySelector('#ecCopyBtn')?.addEventListener('click', () => {
      const sub = container.querySelector('#ecQuickSub')?.value || '';
      const bodyTxt = container.querySelector('#ecQuickBody')?.value || '';
      Utils.copyToClipboard(`Subject: ${sub}\n\n${bodyTxt}`, 'Email copied to clipboard');
    });
    container.querySelector('#ecExportTxtBtn')?.addEventListener('click', () => {
      const sub = container.querySelector('#ecQuickSub')?.value || 'email';
      const bodyTxt = container.querySelector('#ecQuickBody')?.value || '';
      Utils.downloadFile('email-draft.txt', `Subject: ${sub}\n\n${bodyTxt}`, 'text/plain;charset=utf-8');
    });
    container.querySelector('#ecSaveTplBtn')?.addEventListener('click', async () => {
      const name = window.prompt('Save as Template Name:', 'Custom Email');
      if (!name || !name.trim()) return;
      const rec = {
        id: Utils.generateId('etpl'),
        name: name.trim(),
        category: 'General',
        tags: [],
        subject: container.querySelector('#ecQuickSub')?.value || '',
        body: container.querySelector('#ecQuickBody')?.value || '',
        to: container.querySelector('#ecQuickTo')?.value || '',
        cc: '', bcc: '', senderName: '', favorite: false, pinned: false,
        createdAt: Date.now(), updatedAt: Date.now()
      };
      await DB.put(DB.STORES.EMAIL_TEMPLATES, rec);
      templatesCache.unshift(rec);
      selectedTemplateId = rec.id;
      Utils.showToast('Saved as new email template', 'success');
      renderTemplatesView();
    });
    container.querySelector('#ecPreviewBtn')?.addEventListener('click', () => {
      const box = container.querySelector('#ecLivePreviewBox');
      if (!box) return;
      const to = container.querySelector('#ecQuickTo')?.value.trim() || '(No recipient)';
      const sub = container.querySelector('#ecQuickSub')?.value || '(No subject)';
      const bodyTxt = container.querySelector('#ecQuickBody')?.value || '';
      box.classList.toggle('d-none');
      box.innerHTML = `
        <div class="d-flex justify-content-between align-items-center mb-2">
          <strong class="small text-primary"><i class="bi bi-eye me-1"></i>Email Preview</strong>
          <button type="button" class="btn-close btn-sm" id="ecClosePrevBtn"></button>
        </div>
        <div class="small text-muted mb-1"><strong>To:</strong> ${Utils.escapeHtml(to)}</div>
        <div class="fw-bold mb-2"><strong>Subject:</strong> ${Utils.escapeHtml(sub)}</div>
        <div class="small" style="white-space:pre-line;">${Utils.escapeHtml(bodyTxt)}</div>
      `;
      box.querySelector('#ecClosePrevBtn')?.addEventListener('click', () => box.classList.add('d-none'));
    });
    container.querySelector('#ecResetBtn')?.addEventListener('click', () => {
      const t = templatesCache.find((x) => x.id === selectedTemplateId) || templatesCache[0] || STARTER_PRESETS[0];
      if (!t) return;
      container.querySelector('#ecQuickTo').value = t.to || '';
      container.querySelector('#ecQuickSub').value = t.subject || '';
      container.querySelector('#ecQuickBody').value = t.body || '';
      updateQuickStats();
      Utils.showToast('Reset to template', 'info');
    });
    container.querySelector('#ecShareBtn')?.addEventListener('click', async () => {
      const sub = container.querySelector('#ecQuickSub')?.value || '';
      const bodyTxt = container.querySelector('#ecQuickBody')?.value || '';
      if (navigator.share) {
        try { await navigator.share({ title: sub, text: `${sub}\n\n${bodyTxt}` }); return; } catch (_) {}
      }
      Utils.copyToClipboard(`${sub}\n\n${bodyTxt}`, 'Email copied to share');
    });

    container.querySelectorAll('[data-tuse]').forEach((b) => {
      b.addEventListener('click', () => {
        selectedTemplateId = b.getAttribute('data-tuse');
        window.SPT.App.navigate('recipient-lists');
      });
    });
    container.querySelectorAll('[data-tprev]').forEach((b) => {
      b.addEventListener('click', () => { tplPreviewId = b.getAttribute('data-tprev'); renderTemplatesView(); });
    });
    container.querySelectorAll('[data-twa]').forEach((b) => {
      b.addEventListener('click', () => {
        const t = templatesCache.find((x) => x.id === b.getAttribute('data-twa'));
        if (!t) return;
        const msg = `*${t.subject}*\n\n${t.body}`;
        window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
      });
    });
    container.querySelectorAll('[data-tcopysub]').forEach((b) => {
      b.addEventListener('click', () => {
        const t = templatesCache.find((x) => x.id === b.getAttribute('data-tcopysub'));
        if (t) Utils.copyToClipboard(t.subject, 'Subject copied');
      });
    });
    container.querySelectorAll('[data-tcopybody]').forEach((b) => {
      b.addEventListener('click', () => {
        const t = templatesCache.find((x) => x.id === b.getAttribute('data-tcopybody'));
        if (t) Utils.copyToClipboard(t.body, 'Body copied');
      });
    });
    container.querySelectorAll('[data-tfav]').forEach((b) => {
      b.addEventListener('click', async () => {
        const t = templatesCache.find((x) => x.id === b.getAttribute('data-tfav'));
        if (!t) return;
        t.favorite = !t.favorite;
        await DB.put(DB.STORES.EMAIL_TEMPLATES, t);
        renderTemplatesView();
      });
    });
    container.querySelectorAll('[data-tpin]').forEach((b) => {
      b.addEventListener('click', async () => {
        const t = templatesCache.find((x) => x.id === b.getAttribute('data-tpin'));
        if (!t) return;
        t.pinned = !t.pinned;
        await DB.put(DB.STORES.EMAIL_TEMPLATES, t);
        renderTemplatesView();
      });
    });
    container.querySelectorAll('[data-tdup]').forEach((b) => {
      b.addEventListener('click', async () => {
        const src = templatesCache.find((x) => x.id === b.getAttribute('data-tdup'));
        if (!src) return;
        const now = Date.now();
        const copy = { ...src, id: Utils.generateId('tpl'), name: `${src.name} (Copy)`, pinned: false, createdAt: now, updatedAt: now };
        await DB.put(DB.STORES.EMAIL_TEMPLATES, copy);
        templatesCache.unshift(copy);
        Utils.showToast('Template duplicated', 'success');
        renderTemplatesView();
      });
    });
    container.querySelectorAll('[data-tedit]').forEach((b) => {
      b.addEventListener('click', () => {
        const t = templatesCache.find((x) => x.id === b.getAttribute('data-tedit'));
        if (!t) return;
        tplDraft = { ...t, tags: (t.tags || []).join(', ') };
        renderTemplatesView();
      });
    });
    container.querySelectorAll('[data-tdel]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-tdel');
        const ok = await Utils.confirmDialog({ title: 'Delete Template', message: 'Delete this email template?', confirmText: 'Delete' });
        if (!ok) return;
        await DB.remove(DB.STORES.EMAIL_TEMPLATES, id);
        templatesCache = templatesCache.filter((t) => t.id !== id);
        Utils.showToast('Template deleted', 'success');
        renderTemplatesView();
      });
    });
  }

  // ==================== 2. EMAIL CONTACTS VIEW ====================
  function renderContactsView() {
    const container = document.getElementById('view-email-contacts');
    if (!container) return;

    const groups = Array.from(new Set(contactsCache.map((c) => c.group || 'General'))).sort();
    const filtered = contactsCache.filter((c) => {
      if (contactGroup && (c.group || 'General') !== contactGroup) return false;
      if (contactSearch.trim()) {
        const q = contactSearch.toLowerCase().trim();
        const hay = `${c.name} ${c.email} ${c.company} ${c.position} ${(c.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    container.innerHTML = `
      <div class="alert alert-info py-2 small mb-3">
        <i class="bi bi-info-circle me-1"></i>
        <strong>Contacts vs. Recipient Lists:</strong> Saved Contacts are your reusable address book. You can send selected contacts to a task-specific <strong>Recipient List</strong> anytime.
      </div>

      ${contactDraft ? `
        <div class="spt-card p-3 mb-3 border-primary">
          <h6 class="fw-bold mb-3">${contactDraft.id ? 'Edit Contact' : 'Add Email Contact'}</h6>
          <form id="contactForm" class="row g-2">
            <div class="col-md-4"><input type="email" class="form-control" id="cfEmail" required placeholder="Email *" value="${Utils.escapeHtml(contactDraft.email)}"></div>
            <div class="col-md-4"><input type="text" class="form-control" id="cfName" placeholder="Full Name" value="${Utils.escapeHtml(contactDraft.name)}"></div>
            <div class="col-md-4"><input type="text" class="form-control" id="cfCompany" placeholder="Company" value="${Utils.escapeHtml(contactDraft.company)}"></div>
            <div class="col-md-4"><input type="text" class="form-control" id="cfPosition" placeholder="Position / Role" value="${Utils.escapeHtml(contactDraft.position)}"></div>
            <div class="col-md-4"><input type="text" class="form-control" id="cfGroup" placeholder="Group (e.g. Clients)" value="${Utils.escapeHtml(contactDraft.group)}"></div>
            <div class="col-md-4"><input type="text" class="form-control" id="cfTags" placeholder="Tags (comma separated)" value="${Utils.escapeHtml(contactDraft.tags)}"></div>
            <div class="col-12 d-flex justify-content-end gap-2 mt-2">
              <button type="button" class="btn btn-sm btn-outline-secondary" id="cfCancelBtn">Cancel</button>
              <button type="submit" class="btn btn-sm btn-primary">Save Contact</button>
            </div>
          </form>
        </div>
      ` : ''}

      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div class="d-flex flex-wrap gap-2">
          <button class="btn btn-sm btn-primary" id="ctAddBtn"><i class="bi bi-person-plus me-1"></i>Add Contact</button>
          <label class="btn btn-sm btn-outline-secondary mb-0">
            <i class="bi bi-upload me-1"></i>Import CSV
            <input type="file" id="ctCsvInput" accept=".csv,.txt" hidden>
          </label>
          <button class="btn btn-sm btn-outline-secondary" id="ctPasteBtn"><i class="bi bi-clipboard-plus me-1"></i>Paste Emails</button>
          <button class="btn btn-sm btn-outline-secondary" id="ctExportBtn"><i class="bi bi-download me-1"></i>Export CSV</button>
        </div>
        <button class="btn btn-sm btn-success ${selectedContactIds.size ? '' : 'd-none'}" id="ctSendToListBtn">
          <i class="bi bi-send-plus me-1"></i>Use ${selectedContactIds.size} in Recipient List
        </button>
      </div>

      <div class="spt-card p-3 mb-3">
        <div class="row g-2">
          <div class="col-12 col-md-7"><input type="search" class="form-control" id="ctSearchInput" placeholder="Search name, email, company..." value="${Utils.escapeHtml(contactSearch)}"></div>
          <div class="col-12 col-md-5">
            <select class="form-select" id="ctGroupFilter">
              <option value="">All Groups</option>
              ${groups.map((g) => `<option value="${Utils.escapeHtml(g)}" ${contactGroup === g ? 'selected' : ''}>${Utils.escapeHtml(g)}</option>`).join('')}
            </select>
          </div>
        </div>
      </div>

      ${filtered.length === 0 ? `
        <div class="spt-empty-state">
          <i class="bi bi-person-lines-fill"></i>
          <h6 class="fw-bold">No Contacts Saved</h6>
          <p class="text-muted small mb-0">Add individual contacts, paste email addresses, or import a CSV file.</p>
        </div>
      ` : `
        <div class="spt-card overflow-hidden">
          <div class="table-responsive">
            <table class="table table-hover align-middle mb-0">
              <thead class="table-light">
                <tr>
                  <th style="width:36px;"><input type="checkbox" class="form-check-input" id="ctSelectAll"></th>
                  <th>Name</th>
                  <th>Email</th>
                  <th class="d-none d-md-table-cell">Company / Role</th>
                  <th class="d-none d-sm-table-cell">Group</th>
                  <th class="text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map((c) => `
                  <tr>
                    <td><input type="checkbox" class="form-check-input ct-cb" data-id="${c.id}" ${selectedContactIds.has(c.id) ? 'checked' : ''}></td>
                    <td class="fw-semibold">${Utils.escapeHtml(c.name || '—')}</td>
                    <td><span class="small">${Utils.escapeHtml(c.email)}</span></td>
                    <td class="d-none d-md-table-cell small text-muted">${Utils.escapeHtml([c.company, c.position].filter(Boolean).join(' • ') || '—')}</td>
                    <td class="d-none d-sm-table-cell"><span class="badge bg-secondary-subtle text-secondary">${Utils.escapeHtml(c.group || 'General')}</span></td>
                    <td class="text-end">
                      <button class="btn btn-sm btn-outline-secondary" data-ctedit="${c.id}" title="Edit"><i class="bi bi-pencil"></i></button>
                      <button class="btn btn-sm btn-outline-danger" data-ctdel="${c.id}" title="Delete"><i class="bi bi-trash"></i></button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `}
    `;

    bindContactEvents(container, filtered);
  }

  function bindContactEvents(container, filtered) {
    container.querySelector('#ctAddBtn')?.addEventListener('click', () => {
      contactDraft = { id: null, email: '', name: '', company: '', position: '', group: 'General', tags: '' };
      renderContactsView();
    });
    container.querySelector('#cfCancelBtn')?.addEventListener('click', () => { contactDraft = null; renderContactsView(); });

    container.querySelector('#ctSearchInput')?.addEventListener('input', (e) => { contactSearch = e.target.value; renderContactsView(); });
    container.querySelector('#ctGroupFilter')?.addEventListener('change', (e) => { contactGroup = e.target.value; renderContactsView(); });

    container.querySelector('#contactForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = container.querySelector('#cfEmail').value.trim().toLowerCase();
      if (!Utils.isValidEmail(email)) return Utils.showToast('Invalid email address format', 'error');

      const dup = contactsCache.find((c) => c.email.toLowerCase() === email && c.id !== contactDraft.id);
      if (dup) return Utils.showToast('A contact with this email already exists', 'warning');

      const now = Date.now();
      const existing = contactDraft.id ? contactsCache.find((c) => c.id === contactDraft.id) : null;
      const tags = container.querySelector('#cfTags').value.split(',').map((s) => s.trim()).filter(Boolean);
      const record = {
        id: existing ? existing.id : Utils.generateId('ct'),
        email,
        name: container.querySelector('#cfName').value.trim(),
        company: container.querySelector('#cfCompany').value.trim(),
        position: container.querySelector('#cfPosition').value.trim(),
        group: container.querySelector('#cfGroup').value.trim() || 'General',
        tags: Array.from(new Set(tags)),
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now
      };
      await DB.put(DB.STORES.CONTACTS, record);
      if (existing) contactsCache = contactsCache.map((c) => (c.id === record.id ? record : c));
      else contactsCache.push(record);
      contactDraft = null;
      Utils.showToast('Contact saved', 'success');
      renderContactsView();
    });

    container.querySelector('#ctCsvInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const text = await file.text();
      const rows = Utils.parseCsv(text);
      let added = 0;
      let skipped = 0;
      const existingEmails = new Set(contactsCache.map((c) => c.email.toLowerCase()));

      const startIdx = rows[0] && rows[0].some((h) => h.toLowerCase().includes('email')) ? 1 : 0;
      const headers = startIdx === 1 ? rows[0].map((h) => h.toLowerCase()) : [];
      const emailCol = headers.indexOf('email') !== -1 ? headers.indexOf('email') : 0;
      const nameCol = headers.indexOf('name');
      const compCol = headers.indexOf('company');
      const posCol = headers.indexOf('position');

      for (let i = startIdx; i < rows.length; i++) {
        const r = rows[i];
        const rawEmail = (r[emailCol] || '').trim().toLowerCase();
        if (!Utils.isValidEmail(rawEmail) || existingEmails.has(rawEmail)) {
          skipped++;
          continue;
        }
        existingEmails.add(rawEmail);
        const now = Date.now();
        const rec = {
          id: Utils.generateId('ct'),
          email: rawEmail,
          name: nameCol !== -1 ? (r[nameCol] || '') : (r[1] || ''),
          company: compCol !== -1 ? (r[compCol] || '') : '',
          position: posCol !== -1 ? (r[posCol] || '') : '',
          group: 'Imported',
          tags: [],
          createdAt: now,
          updatedAt: now
        };
        await DB.put(DB.STORES.CONTACTS, rec);
        contactsCache.push(rec);
        added++;
      }
      Utils.showToast(`Imported ${added} contacts (${skipped} invalid/duplicate skipped)`, 'success');
      e.target.value = '';
      renderContactsView();
    });

    container.querySelector('#ctPasteBtn')?.addEventListener('click', async () => {
      const raw = window.prompt('Paste multiple email addresses (comma, space, or newline separated):');
      if (!raw) return;
      const tokens = raw.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
      const existingEmails = new Set(contactsCache.map((c) => c.email.toLowerCase()));
      let added = 0;
      for (const em of tokens) {
        if (Utils.isValidEmail(em) && !existingEmails.has(em)) {
          existingEmails.add(em);
          const now = Date.now();
          const rec = { id: Utils.generateId('ct'), email: em, name: '', company: '', position: '', group: 'General', tags: [], createdAt: now, updatedAt: now };
          await DB.put(DB.STORES.CONTACTS, rec);
          contactsCache.push(rec);
          added++;
        }
      }
      Utils.showToast(`Added ${added} new valid contact(s)`, 'success');
      renderContactsView();
    });

    container.querySelector('#ctExportBtn')?.addEventListener('click', () => {
      const csv = Utils.toCsv(
        ['Email', 'Name', 'Company', 'Position', 'Group', 'Tags'],
        contactsCache.map((c) => [c.email, c.name, c.company, c.position, c.group, (c.tags || []).join(';')])
      );
      Utils.downloadFile('smart_toolkit_contacts.csv', csv, 'text/csv;charset=utf-8');
    });

    container.querySelector('#ctSelectAll')?.addEventListener('change', (e) => {
      if (e.target.checked) filtered.forEach((c) => selectedContactIds.add(c.id));
      else selectedContactIds.clear();
      renderContactsView();
    });

    container.querySelectorAll('.ct-cb').forEach((cb) => {
      cb.addEventListener('change', () => {
        const id = cb.getAttribute('data-id');
        if (cb.checked) selectedContactIds.add(id);
        else selectedContactIds.delete(id);
        const btn = container.querySelector('#ctSendToListBtn');
        if (btn) {
          btn.classList.toggle('d-none', selectedContactIds.size === 0);
          btn.innerHTML = `<i class="bi bi-send-plus me-1"></i>Use ${selectedContactIds.size} in Recipient List`;
        }
      });
    });

    container.querySelector('#ctSendToListBtn')?.addEventListener('click', async () => {
      const chosen = contactsCache.filter((c) => selectedContactIds.has(c.id));
      if (chosen.length === 0) return;
      await importIntoRecipientList(chosen.map((c) => ({
        email: c.email, name: c.name, company: c.company, position: c.position, custom_field: ''
      })), 'Contacts Selection');
      selectedContactIds.clear();
      window.SPT.App.navigate('recipient-lists');
    });

    container.querySelectorAll('[data-ctedit]').forEach((b) => {
      b.addEventListener('click', () => {
        const c = contactsCache.find((x) => x.id === b.getAttribute('data-ctedit'));
        if (c) {
          contactDraft = { ...c, tags: (c.tags || []).join(', ') };
          renderContactsView();
        }
      });
    });

    container.querySelectorAll('[data-ctdel]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-ctdel');
        await DB.remove(DB.STORES.CONTACTS, id);
        contactsCache = contactsCache.filter((c) => c.id !== id);
        selectedContactIds.delete(id);
        Utils.showToast('Contact deleted', 'success');
        renderContactsView();
      });
    });
  }

  // ==================== 3. RECIPIENT LISTS & COMPOSER VIEW ====================
  async function ensureActiveList(defaultName = 'Default Recipient List') {
    if (activeListId && listsCache.some((l) => l.id === activeListId)) {
      return listsCache.find((l) => l.id === activeListId);
    }
    const list = {
      id: Utils.generateId('rlist'),
      name: defaultName,
      templateId: selectedTemplateId || '',
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    await DB.put(DB.STORES.RECIPIENT_LISTS, list);
    listsCache.unshift(list);
    activeListId = list.id;
    return list;
  }

  async function importIntoRecipientList(entries, sourceLabel = 'Import') {
    const list = await ensureActiveList(`${sourceLabel} (${Utils.formatDate(Date.now())})`);
    const existingInList = new Set(
      recordsCache.filter((r) => r.listId === list.id).map((r) => r.email.toLowerCase())
    );
    let added = 0;
    let duplicates = 0;
    let invalidCount = 0;

    for (const entry of entries) {
      const email = String(entry.email || '').trim().toLowerCase();
      if (!email) continue;
      if (existingInList.has(email)) {
        duplicates++;
        continue;
      }
      existingInList.add(email);
      const valid = Utils.isValidEmail(email);
      if (!valid) invalidCount++;
      const rec = {
        id: Utils.generateId('rec'),
        listId: list.id,
        email,
        name: String(entry.name || '').trim(),
        company: String(entry.company || '').trim(),
        position: String(entry.position || '').trim(),
        custom_field: String(entry.custom_field || '').trim(),
        valid,
        status: valid ? 'pending' : 'invalid',
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      await DB.put(DB.STORES.RECIPIENT_RECORDS, rec);
      recordsCache.push(rec);
      added++;
    }

    Utils.showToast(`Added ${added} recipient(s) (${duplicates} duplicate(s) removed, ${invalidCount} invalid)`, 'success');
  }

  function renderRecipientListsView() {
    const container = document.getElementById('view-recipient-lists');
    if (!container) return;

    const currentList = listsCache.find((l) => l.id === activeListId) || null;
    const listRecords = currentList ? recordsCache.filter((r) => r.listId === currentList.id) : [];
    const validRecords = listRecords.filter((r) => r.valid);
    const sentCount = validRecords.filter((r) => r.status === 'sent').length;
    const skippedCount = validRecords.filter((r) => r.status === 'skipped').length;
    const openedCount = validRecords.filter((r) => r.status === 'opened').length;
    const pendingCount = validRecords.filter((r) => r.status === 'pending').length;

    const filtered = listRecords.filter((r) => {
      if (recFilter === 'valid' && !r.valid) return false;
      if (recFilter === 'invalid' && r.valid) return false;
      if (['pending', 'opened', 'sent', 'skipped'].includes(recFilter) && r.status !== recFilter) return false;
      if (recSearch.trim()) {
        const q = recSearch.toLowerCase().trim();
        if (!`${r.email} ${r.name} ${r.company}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });

    if (activeStepIndex >= validRecords.length) activeStepIndex = Math.max(0, validRecords.length - 1);
    const activeRecipient = validRecords[activeStepIndex] || null;
    const activeTemplate = templatesCache.find((t) => t.id === selectedTemplateId) || null;

    container.innerHTML = `
      <div class="alert alert-warning py-2 small mb-3">
        <i class="bi bi-shield-check me-1"></i>
        <strong>Responsible Use &amp; Manual Confirmation:</strong> Opening Gmail pre-fills your message for manual review and sending. This offline browser app cannot auto-send emails or detect delivery; use <strong>Mark as Sent</strong> after you send in Gmail.
      </div>

      <div class="spt-card p-3 mb-3">
        <div class="row g-2 align-items-end">
          <div class="col-12 col-md-4">
            <label class="form-label small fw-semibold mb-1">Active Recipient List</label>
            <div class="input-group input-group-sm">
              <select class="form-select" id="rlSelectList">
                ${listsCache.length === 0 ? '<option value="">No lists yet</option>' : listsCache.map((l) => `<option value="${l.id}" ${l.id === activeListId ? 'selected' : ''}>${Utils.escapeHtml(l.name)}</option>`).join('')}
              </select>
              <button class="btn btn-outline-primary" type="button" id="rlNewListBtn" title="New List"><i class="bi bi-plus-lg"></i></button>
              ${currentList ? '<button class="btn btn-outline-danger" type="button" id="rlDelListBtn" title="Delete List"><i class="bi bi-trash"></i></button>' : ''}
            </div>
          </div>
          <div class="col-12 col-md-4">
            <label class="form-label small fw-semibold mb-1">Email Template</label>
            <select class="form-select form-select-sm" id="rlSelectTpl">
              <option value="">-- Select Template --</option>
              ${templatesCache.map((t) => `<option value="${t.id}" ${t.id === selectedTemplateId ? 'selected' : ''}>${Utils.escapeHtml(t.name)}</option>`).join('')}
            </select>
          </div>
          <div class="col-12 col-md-4 d-flex flex-wrap gap-1 justify-content-md-end">
            <label class="btn btn-sm btn-primary mb-0">
              <i class="bi bi-file-earmark-arrow-up me-1"></i>Import JSON/CSV/TXT/XLSX
              <input type="file" id="rlImportFile" accept=".json,.csv,.txt,.xlsx,.xls" hidden>
            </label>
            <button type="button" class="btn btn-sm btn-outline-primary" id="rlPasteBtn"><i class="bi bi-clipboard-plus me-1"></i>Paste</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="rlManualAddBtn" title="Add Manual Recipient"><i class="bi bi-person-plus"></i></button>
          </div>
          <div class="col-12 d-flex flex-wrap align-items-center gap-2 pt-2 border-top">
            <span class="small text-muted">Sample Files:</span>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="rlSampleJsonBtn"><i class="bi bi-filetype-json me-1"></i>Sample JSON</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="rlSampleCsvBtn"><i class="bi bi-filetype-csv me-1"></i>Sample CSV</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="rlSampleTxtBtn"><i class="bi bi-file-text me-1"></i>Sample TXT</button>
          </div>
        </div>
      </div>

      <!-- Add Email Manually Inline (Reference: email16.html) -->
      <div class="spt-card p-3 mb-3">
        <h6 class="fw-bold mb-2"><i class="bi bi-person-plus text-primary me-1"></i>Add Email Manually</h6>
        <div class="input-group input-group-sm">
          <span class="input-group-text"><i class="bi bi-envelope-plus"></i></span>
          <input type="email" class="form-control" id="rlQuickEmailInput" placeholder="Enter email address (e.g. hr@company.com)">
          <button type="button" class="btn btn-primary fw-semibold" id="rlQuickAddBtn"><i class="bi bi-plus-lg me-1"></i>Add</button>
        </div>
      </div>

      ${validRecords.length > 0 ? `
        <div class="spt-card p-3 mb-3 border-primary">
          <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
            <div>
              <h6 class="fw-bold mb-0"><i class="bi bi-send-check text-primary me-1"></i>One-by-One Composer Workflow</h6>
              <small class="text-muted">
                ${validRecords.length} valid • <span class="text-success fw-semibold">${sentCount} sent</span> • <span class="text-info fw-semibold">${openedCount} opened</span> • <span class="text-secondary">${skippedCount} skipped</span> • <span class="text-warning fw-semibold">${pendingCount} pending</span>
              </small>
            </div>
            <div class="btn-group btn-group-sm">
              <button type="button" class="btn btn-outline-secondary" id="rlPrevBtn" ${activeStepIndex <= 0 ? 'disabled' : ''}><i class="bi bi-chevron-left"></i> Prev</button>
              <span class="btn btn-outline-secondary disabled">${activeStepIndex + 1} / ${validRecords.length}</span>
              <button type="button" class="btn btn-outline-secondary" id="rlNextBtn" ${activeStepIndex >= validRecords.length - 1 ? 'disabled' : ''}>Next <i class="bi bi-chevron-right"></i></button>
            </div>
          </div>

          <div class="progress mb-3" style="height: 8px;">
            <div class="progress-bar bg-success" style="width: ${Math.round((sentCount / validRecords.length) * 100)}%"></div>
            <div class="progress-bar bg-secondary" style="width: ${Math.round((skippedCount / validRecords.length) * 100)}%"></div>
          </div>

          ${activeRecipient ? `
            <div class="p-3 rounded-3 bg-body-tertiary d-flex flex-wrap align-items-center justify-content-between gap-2">
              <div>
                <div class="fw-bold">${Utils.escapeHtml(activeRecipient.email)} ${activeRecipient.name ? `<span class="text-muted fw-normal">(${Utils.escapeHtml(activeRecipient.name)})</span>` : ''}</div>
                <div class="small text-muted">Status: <span class="badge bg-secondary">${activeRecipient.status}</span></div>
              </div>
              <div class="d-flex flex-wrap gap-1">
                <button type="button" class="btn btn-sm btn-primary" id="rlSendCurrentBtn"><i class="bi bi-envelope-arrow-up me-1"></i>Open in Gmail</button>
                <button type="button" class="btn btn-sm btn-success" id="rlMarkSentBtn"><i class="bi bi-check2-circle me-1"></i>Mark as Sent</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="rlMarkSkipBtn">Skip</button>
                <button type="button" class="btn btn-sm btn-outline-primary" id="rlSendNextBtn">Send to Next Pending <i class="bi bi-skip-forward"></i></button>
              </div>
            </div>
          ` : ''}
        </div>
      ` : ''}

      <div class="spt-card p-3 mb-3">
        <div class="row g-2 align-items-center">
          <div class="col-12 col-md-4"><input type="search" class="form-control form-control-sm" id="rlSearchInput" placeholder="Search recipients..." value="${Utils.escapeHtml(recSearch)}"></div>
          <div class="col-6 col-md-3">
            <select class="form-select form-select-sm" id="rlFilterSelect">
              <option value="all" ${recFilter === 'all' ? 'selected' : ''}>All (${listRecords.length})</option>
              <option value="valid" ${recFilter === 'valid' ? 'selected' : ''}>Valid (${validRecords.length})</option>
              <option value="invalid" ${recFilter === 'invalid' ? 'selected' : ''}>Invalid (${listRecords.length - validRecords.length})</option>
              <option value="pending" ${recFilter === 'pending' ? 'selected' : ''}>Pending (${pendingCount})</option>
              <option value="sent" ${recFilter === 'sent' ? 'selected' : ''}>Marked Sent (${sentCount})</option>
              <option value="skipped" ${recFilter === 'skipped' ? 'selected' : ''}>Skipped (${skippedCount})</option>
            </select>
          </div>
          <div class="col-6 col-md-5 d-flex flex-wrap gap-1 justify-content-end">
            <button type="button" class="btn btn-sm btn-outline-secondary" id="rlExportBtn"><i class="bi bi-download me-1"></i>Export CSV</button>
            <button type="button" class="btn btn-sm btn-outline-danger ${selectedRecIds.size ? '' : 'd-none'}" id="rlRemoveSelBtn">Remove (${selectedRecIds.size})</button>
          </div>
        </div>
      </div>

      ${filtered.length === 0 ? `
        <div class="spt-empty-state">
          <i class="bi bi-send-check"></i>
          <h6 class="fw-bold">No Recipients in List</h6>
          <p class="text-muted small mb-0">Import a CSV/TXT/XLSX file, paste email addresses, or add recipients manually to start composing.</p>
        </div>
      ` : `
        <div class="spt-card overflow-hidden">
          <div class="table-responsive">
            <table class="table table-hover align-middle mb-0">
              <thead class="table-light">
                <tr>
                  <th style="width:36px;"><input type="checkbox" class="form-check-input" id="rlSelectAllCb"></th>
                  <th>#</th>
                  <th>Recipient</th>
                  <th>Template</th>
                  <th>Progress</th>
                  <th class="text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map((r, idx) => `
                  <tr>
                    <td><input type="checkbox" class="form-check-input rl-rec-cb" data-id="${r.id}" ${selectedRecIds.has(r.id) ? 'checked' : ''}></td>
                    <td class="small text-muted">${idx + 1}</td>
                    <td>
                      <div class="fw-semibold small">${Utils.escapeHtml(r.email)} ${r.valid ? '<span class="badge bg-success-subtle text-success ms-1">Valid</span>' : '<span class="badge bg-danger-subtle text-danger ms-1">Invalid</span>'}</div>
                      ${r.name || r.company ? `<div class="small text-muted">${Utils.escapeHtml([r.name, r.company].filter(Boolean).join(' • '))}</div>` : ''}
                    </td>
                    <td>
                      <select class="form-select form-select-sm rl-row-tpl" data-id="${r.id}" style="min-width:130px;">
                        ${templatesCache.map((t) => `<option value="${t.id}" ${t.id === selectedTemplateId ? 'selected' : ''}>${Utils.escapeHtml(t.name)}</option>`).join('')}
                      </select>
                    </td>
                    <td>
                      <select class="form-select form-select-sm rl-status-sel" data-id="${r.id}" style="width: 130px;" ${!r.valid ? 'disabled' : ''}>
                        <option value="pending" ${r.status === 'pending' ? 'selected' : ''}>Pending</option>
                        <option value="opened" ${r.status === 'opened' ? 'selected' : ''}>Opened</option>
                        <option value="sent" ${r.status === 'sent' ? 'selected' : ''}>Marked Sent</option>
                        <option value="skipped" ${r.status === 'skipped' ? 'selected' : ''}>Skipped</option>
                      </select>
                    </td>
                    <td class="text-end">
                      <div class="d-inline-flex gap-1">
                        <button class="btn btn-sm btn-primary" data-rlsend="${r.id}" ${!r.valid ? 'disabled' : ''} title="Send Email"><i class="bi bi-envelope-arrow-up"></i></button>
                        <button class="btn btn-sm btn-outline-secondary" data-rlcopy="${r.id}" title="Copy Email"><i class="bi bi-clipboard"></i></button>
                        <button class="btn btn-sm btn-outline-danger" data-rldel="${r.id}" title="Remove"><i class="bi bi-trash"></i></button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `}
    `;

    bindRecipientEvents(container, filtered, validRecords, activeRecipient, activeTemplate);
  }

  function bindRecipientEvents(container, filtered, validRecords, activeRecipient, activeTemplate) {
    container.querySelector('#rlSelectList')?.addEventListener('change', (e) => {
      activeListId = e.target.value;
      activeStepIndex = 0;
      selectedRecIds.clear();
      renderRecipientListsView();
    });

    container.querySelector('#rlNewListBtn')?.addEventListener('click', async () => {
      const name = window.prompt('New recipient list name:');
      if (!name || !name.trim()) return;
      const list = { id: Utils.generateId('rlist'), name: name.trim(), templateId: selectedTemplateId, createdAt: Date.now(), updatedAt: Date.now() };
      await DB.put(DB.STORES.RECIPIENT_LISTS, list);
      listsCache.unshift(list);
      activeListId = list.id;
      activeStepIndex = 0;
      renderRecipientListsView();
    });

    container.querySelector('#rlDelListBtn')?.addEventListener('click', async () => {
      if (!activeListId) return;
      const ok = await Utils.confirmDialog({ title: 'Delete Recipient List', message: 'Delete this list and all its recipient records?', confirmText: 'Delete' });
      if (!ok) return;
      await DB.remove(DB.STORES.RECIPIENT_LISTS, activeListId);
      const toDel = recordsCache.filter((r) => r.listId === activeListId);
      for (const r of toDel) await DB.remove(DB.STORES.RECIPIENT_RECORDS, r.id);
      recordsCache = recordsCache.filter((r) => r.listId !== activeListId);
      listsCache = listsCache.filter((l) => l.id !== activeListId);
      activeListId = listsCache[0]?.id || null;
      renderRecipientListsView();
    });

    container.querySelector('#rlSelectTpl')?.addEventListener('change', (e) => {
      selectedTemplateId = e.target.value;
    });

    container.querySelector('#rlQuickAddBtn')?.addEventListener('click', async () => {
      const emailEl = container.querySelector('#rlQuickEmailInput');
      const email = (emailEl?.value || '').trim().toLowerCase();
      if (!email || !Utils.isValidEmail(email)) return Utils.showToast('Please enter a valid email address', 'warning');
      await importIntoRecipientList([{ email }], 'Manual List');
      renderRecipientListsView();
    });
    container.querySelector('#rlSampleJsonBtn')?.addEventListener('click', () => {
      Utils.downloadFile('sample_emails.json', JSON.stringify(['hr@example.com', 'careers@company.in'], null, 2), 'application/json;charset=utf-8');
    });

    container.querySelector('#rlImportFile')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 10 * 1024 * 1024) return Utils.showToast('File too large (max 10 MB)', 'error');
      const ext = file.name.split('.').pop().toLowerCase();

      let rows = [];
      if (ext === 'json') {
        try {
          const parsed = JSON.parse(await file.text());
          const arr = Array.isArray(parsed) ? parsed : (parsed.emails || []);
          rows = arr.map((item) => (typeof item === 'string' ? [item] : [item.email || '', item.name || '', item.company || '']));
        } catch (_) {
          Utils.showToast('Invalid JSON file', 'danger');
          e.target.value = '';
          return;
        }
      } else if (ext === 'xlsx' || ext === 'xls') {
        if (typeof window.XLSX === 'undefined') {
          Utils.showToast('XLSX library unavailable offline. Please import CSV or TXT.', 'warning');
          e.target.value = '';
          return;
        }
        const buf = await file.arrayBuffer();
        const wb = window.XLSX.read(buf, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        rows = window.XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
      } else {
        const text = await file.text();
        if (ext === 'txt' && !text.includes(',')) {
          rows = text.split(/[\r\n;]+/).map((line) => [line.trim()]).filter((r) => r[0]);
        } else {
          rows = Utils.parseCsv(text);
        }
      }

      if (rows.length === 0) {
        Utils.showToast('No data found in file', 'warning');
        e.target.value = '';
        return;
      }

      const hasHeader = rows[0].some((h) => String(h).toLowerCase().includes('email'));
      const headers = hasHeader ? rows[0].map((h) => String(h).toLowerCase().trim()) : [];
      const emailIdx = headers.indexOf('email') !== -1 ? headers.indexOf('email') : 0;
      const nameIdx = headers.indexOf('name');
      const compIdx = headers.indexOf('company');
      const posIdx = headers.indexOf('position');
      const custIdx = headers.indexOf('custom_field');

      const entries = [];
      for (let i = hasHeader ? 1 : 0; i < rows.length; i++) {
        const r = rows[i];
        if (!r || r.length === 0) continue;
        entries.push({
          email: r[emailIdx] || '',
          name: nameIdx !== -1 ? r[nameIdx] : (r[1] || ''),
          company: compIdx !== -1 ? r[compIdx] : '',
          position: posIdx !== -1 ? r[posIdx] : '',
          custom_field: custIdx !== -1 ? r[custIdx] : ''
        });
      }

      await importIntoRecipientList(entries, file.name.replace(/\.[^.]+$/, ''));
      e.target.value = '';
      renderRecipientListsView();
    });

    container.querySelector('#rlPasteBtn')?.addEventListener('click', async () => {
      const raw = window.prompt('Paste email addresses (comma, space, or newline separated):');
      if (!raw) return;
      const tokens = raw.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
      await importIntoRecipientList(tokens.map((email) => ({ email })), 'Pasted List');
      renderRecipientListsView();
    });

    container.querySelector('#rlManualAddBtn')?.addEventListener('click', async () => {
      const email = window.prompt('Enter recipient email address:');
      if (!email) return;
      const name = window.prompt('Recipient name (optional):') || '';
      await importIntoRecipientList([{ email, name }], 'Manual Entry');
      renderRecipientListsView();
    });

    container.querySelector('#rlSampleCsvBtn')?.addEventListener('click', () => {
      const sampleCsv = Utils.toCsv(
        ['email', 'name', 'company', 'position', 'custom_field'],
        [
          ['alex.morgan@example.com', 'Alex Morgan', 'Acme Corp', 'Product Manager', 'Q4 Proposal'],
          ['priya.sharma@example.com', 'Priya Sharma', 'TechNova', 'Engineering Lead', 'Partnership Demo'],
          ['david.lee@example.com', 'David Lee', 'BrightSoft', 'Operations Director', 'Invoice #1042']
        ]
      );
      Utils.downloadFile('sample-email-recipients.csv', sampleCsv, 'text/csv;charset=utf-8');
      Utils.showToast('Sample Email CSV downloaded', 'success');
    });

    container.querySelector('#rlSampleTxtBtn')?.addEventListener('click', () => {
      const sampleTxt = [
        'alex.morgan@example.com',
        'priya.sharma@example.com',
        'david.lee@example.com'
      ].join('\n');
      Utils.downloadFile('sample-email-list.txt', sampleTxt, 'text/plain;charset=utf-8');
      Utils.showToast('Sample Email TXT downloaded', 'success');
    });

    container.querySelector('#rlPrevBtn')?.addEventListener('click', () => {
      if (activeStepIndex > 0) { activeStepIndex--; renderRecipientListsView(); }
    });
    container.querySelector('#rlNextBtn')?.addEventListener('click', () => {
      if (activeStepIndex < validRecords.length - 1) { activeStepIndex++; renderRecipientListsView(); }
    });

    container.querySelector('#rlSendCurrentBtn')?.addEventListener('click', async () => {
      if (activeRecipient) {
        await openComposeForRecipient(activeRecipient, activeTemplate);
        renderRecipientListsView();
      }
    });

    container.querySelector('#rlMarkSentBtn')?.addEventListener('click', async () => {
      if (!activeRecipient) return;
      activeRecipient.status = 'sent';
      activeRecipient.updatedAt = Date.now();
      await DB.put(DB.STORES.RECIPIENT_RECORDS, activeRecipient);
      if (activeStepIndex < validRecords.length - 1) activeStepIndex++;
      renderRecipientListsView();
    });

    container.querySelector('#rlMarkSkipBtn')?.addEventListener('click', async () => {
      if (!activeRecipient) return;
      activeRecipient.status = 'skipped';
      activeRecipient.updatedAt = Date.now();
      await DB.put(DB.STORES.RECIPIENT_RECORDS, activeRecipient);
      if (activeStepIndex < validRecords.length - 1) activeStepIndex++;
      renderRecipientListsView();
    });

    container.querySelector('#rlSendNextBtn')?.addEventListener('click', async () => {
      const nextIdx = validRecords.findIndex((r, idx) => idx >= activeStepIndex && r.status === 'pending');
      const targetIdx = nextIdx !== -1 ? nextIdx : validRecords.findIndex((r) => r.status === 'pending');
      if (targetIdx === -1) {
        Utils.showToast('All pending recipients processed!', 'success');
        return;
      }
      activeStepIndex = targetIdx;
      await openComposeForRecipient(validRecords[targetIdx], activeTemplate);
      renderRecipientListsView();
    });

    container.querySelector('#rlSearchInput')?.addEventListener('input', (e) => { recSearch = e.target.value; renderRecipientListsView(); });
    container.querySelector('#rlFilterSelect')?.addEventListener('change', (e) => { recFilter = e.target.value; renderRecipientListsView(); });

    container.querySelector('#rlExportBtn')?.addEventListener('click', () => {
      const csv = Utils.toCsv(
        ['Email', 'Name', 'Company', 'Position', 'Valid', 'Status'],
        filtered.map((r) => [r.email, r.name, r.company, r.position, r.valid ? 'Valid' : 'Invalid', r.status])
      );
      Utils.downloadFile('recipient_list.csv', csv, 'text/csv;charset=utf-8');
    });

    container.querySelector('#rlSelectAllCb')?.addEventListener('change', (e) => {
      if (e.target.checked) filtered.forEach((r) => selectedRecIds.add(r.id));
      else selectedRecIds.clear();
      renderRecipientListsView();
    });

    container.querySelectorAll('.rl-rec-cb').forEach((cb) => {
      cb.addEventListener('change', () => {
        const id = cb.getAttribute('data-id');
        if (cb.checked) selectedRecIds.add(id);
        else selectedRecIds.delete(id);
        const btn = container.querySelector('#rlRemoveSelBtn');
        if (btn) {
          btn.classList.toggle('d-none', selectedRecIds.size === 0);
          btn.textContent = `Remove (${selectedRecIds.size})`;
        }
      });
    });

    container.querySelector('#rlRemoveSelBtn')?.addEventListener('click', async () => {
      for (const id of selectedRecIds) await DB.remove(DB.STORES.RECIPIENT_RECORDS, id);
      recordsCache = recordsCache.filter((r) => !selectedRecIds.has(r.id));
      selectedRecIds.clear();
      Utils.showToast('Selected recipients removed', 'success');
      renderRecipientListsView();
    });

    container.querySelectorAll('.rl-status-sel').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const rec = recordsCache.find((r) => r.id === sel.getAttribute('data-id'));
        if (!rec) return;
        rec.status = sel.value;
        rec.updatedAt = Date.now();
        await DB.put(DB.STORES.RECIPIENT_RECORDS, rec);
        renderRecipientListsView();
      });
    });

    container.querySelectorAll('[data-rlsend]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-rlsend');
        const rec = recordsCache.find((r) => r.id === id);
        const rowTplSel = container.querySelector(`.rl-row-tpl[data-id="${id}"]`);
        const chosenTpl = (rowTplSel ? templatesCache.find((t) => t.id === rowTplSel.value) : null) || activeTemplate;
        if (rec) {
          await openComposeForRecipient(rec, chosenTpl);
          renderRecipientListsView();
        }
      });
    });

    container.querySelectorAll('[data-rlcopy]').forEach((b) => {
      b.addEventListener('click', () => {
        const rec = recordsCache.find((r) => r.id === b.getAttribute('data-rlcopy'));
        if (rec) Utils.copyToClipboard(rec.email, 'Email copied');
      });
    });

    container.querySelectorAll('[data-rldel]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-rldel');
        await DB.remove(DB.STORES.RECIPIENT_RECORDS, id);
        recordsCache = recordsCache.filter((r) => r.id !== id);
        selectedRecIds.delete(id);
        renderRecipientListsView();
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
    renderContactsView,
    renderRecipientListsView,
    openComposeForRecipient,
    getTemplates: () => templatesCache,
    getContacts: () => contactsCache,
    getRecipientRecords: () => recordsCache
  };
})();
