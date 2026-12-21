/**
 * Smart Productivity Toolkit - Dashboard, Favorites, Global Search, Settings & About
 */
window.SPT = window.SPT || {};

window.SPT.Dashboard = (() => {
  'use strict';

  const { DB, Utils, CalcEngine } = window.SPT;

  const DEFAULT_WIDGETS = [
    { id: 'stats-notes', label: 'Total Saved Notes', visible: true, col: 'col-6 col-md-3' },
    { id: 'stats-links', label: 'Total Saved Links', visible: true, col: 'col-6 col-md-3' },
    { id: 'stats-templates', label: 'Saved Email Templates', visible: true, col: 'col-6 col-md-3' },
    { id: 'stats-recipients', label: 'Total Email Recipients', visible: true, col: 'col-6 col-md-3' },
    { id: 'quick-calc', label: 'Quick Calculator', visible: true, col: 'col-12 col-lg-6' },
    { id: 'recent-calcs', label: 'Recent Calculations', visible: true, col: 'col-12 col-lg-6' },
    { id: 'fav-notes', label: 'Favorite Notes', visible: true, col: 'col-12 col-md-6' },
    { id: 'fav-links', label: 'Favorite Links', visible: true, col: 'col-12 col-md-6' },
    { id: 'quick-email', label: 'Quick Email Composer', visible: true, col: 'col-12 col-lg-6' },
    { id: 'upcoming-events', label: 'Upcoming Events & Reminders', visible: true, col: 'col-12 col-lg-6' },
    { id: 'backup-widget', label: 'Backup & Restore', visible: true, col: 'col-12 col-lg-6' },
    { id: 'recently-used', label: 'Recently Used Items', visible: true, col: 'col-12 col-md-6' },
    { id: 'recently-modified', label: 'Recently Modified Content', visible: true, col: 'col-12 col-md-6' }
  ];

  let customizing = false;
  let homeCat = 'all';
  let homeSearch = '';

  const HOME_TILES = [
    { id: 'calc', cat: 'productivity', label: 'Calculator', icon: 'bi-calculator', tone: 'spt-tile-blue', nav: 'calculator' },
    { id: 'tools22', cat: 'productivity', label: '22 Tools', icon: 'bi-grid-3x3-gap-fill', tone: 'spt-tile-purple', action: 'tools22' },
    { id: 'note', cat: 'productivity', label: 'Create Note', icon: 'bi-journal-plus', tone: 'spt-tile-green', action: 'newNote' },
    { id: 'link', cat: 'productivity', label: 'Save Link', icon: 'bi-link-45deg', tone: 'spt-tile-cyan', action: 'newLink' },
    { id: 'etpl', cat: 'communication', label: 'Email Template', icon: 'bi-envelope-plus', tone: 'spt-tile-peach', nav: 'email-templates' },
    { id: 'elist', cat: 'communication', label: 'Import Email List', icon: 'bi-cloud-arrow-up', tone: 'spt-tile-cyan', nav: 'recipient-lists' },
    { id: 'wtpl', cat: 'communication', label: 'WA Template', icon: 'bi-whatsapp', tone: 'spt-tile-green', nav: 'whatsapp-templates' },
    { id: 'wnum', cat: 'communication', label: 'WA Numbers', icon: 'bi-telephone-fill', tone: 'spt-tile-blue', nav: 'whatsapp-numbers' },
    { id: 'vcf', cat: 'business', label: 'VCF Contacts', icon: 'bi-person-vcard', tone: 'spt-tile-purple', nav: 'vcf-contacts' },
    { id: 'vcard', cat: 'business', label: 'Visiting Card', icon: 'bi-credit-card-2-front', tone: 'spt-tile-pink', nav: 'visiting-card' },
    { id: 'erp', cat: 'business', label: 'Billing & POS', icon: 'bi-receipt-cutoff', tone: 'spt-tile-amber', nav: 'billing-erp' },
    { id: 'cal', cat: 'productivity', label: 'Calendar & Alarm', icon: 'bi-calendar-event', tone: 'spt-tile-blue', nav: 'calendar' },
    { id: 'conv', cat: 'productivity', label: 'Converter Studio', icon: 'bi-arrow-left-right', tone: 'spt-tile-cyan', nav: 'converter-studio' },
    { id: 'office', cat: 'productivity', label: 'Office & Code', icon: 'bi-folder2-open', tone: 'spt-tile-purple', nav: 'office-studio' },
    { id: 'webbuilder', cat: 'business', label: 'Website Builder', icon: 'bi-window-plus', tone: 'spt-tile-blue', nav: 'website-builder' },
    { id: 'aarti', cat: 'devotional', label: 'Aarti Sangrah', emoji: '🙏', tone: 'spt-tile-saffron', nav: 'aarti' },
    { id: 'bkp', cat: 'productivity', label: 'Create Backup', icon: 'bi-cloud-arrow-down', tone: 'spt-tile-cyan', action: 'backup' },
    { id: 'hist', cat: 'productivity', label: 'View History', icon: 'bi-clock-history', tone: 'spt-tile-gray', nav: 'calc-history' }
  ];

  function getGreeting() {
    const h = new Date().getHours();
    if (h < 12) return 'Good Morning';
    if (h < 17) return 'Good Afternoon';
    return 'Good Evening';
  }

  function getWidgetConfig() {
    const saved = window.SPT.State?.settings?.dashboardWidgets;
    if (Array.isArray(saved) && saved.length > 0) {
      // Merge any missing defaults
      const map = new Map(saved.map((w) => [w.id, w]));
      const merged = saved.filter((w) => DEFAULT_WIDGETS.some((d) => d.id === w.id));
      for (const d of DEFAULT_WIDGETS) {
        if (!map.has(d.id)) merged.push({ ...d });
      }
      return merged;
    }
    return DEFAULT_WIDGETS.map((w) => ({ ...w }));
  }

  async function saveWidgetConfig(widgets) {
    window.SPT.State.settings.dashboardWidgets = widgets;
    await window.SPT.App.saveSettings();
  }

  function renderWidgetBody(id) {
    const notes = window.SPT.Notes?.getNotes() || [];
    const links = window.SPT.Links?.getLinks() || [];
    const tpls = window.SPT.Email?.getTemplates() || [];
    const recs = window.SPT.Email?.getRecipientRecords() || [];
    const calcs = window.SPT.Calculator?.getHistory() || [];
    const recentItems = window.SPT.State?.recentItems || [];
    const settings = window.SPT.State?.settings || {};

    switch (id) {
      case 'stats-notes':
        return statCard('Total Saved Notes', notes.length, 'bi-journal-richtext', 'primary', 'notes');
      case 'stats-links':
        return statCard('Total Saved Links', links.filter((l) => !l.archived).length, 'bi-bookmark-star-fill', 'info', 'links');
      case 'stats-templates':
        return statCard('Email Templates', tpls.length, 'bi-envelope-paper-fill', 'success', 'email-templates');
      case 'stats-recipients':
        return statCard('Email Recipients', recs.length, 'bi-people-fill', 'warning', 'recipient-lists');

      case 'quick-calc':
        return `
          <div class="spt-card p-3 h-100">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <h6 class="fw-bold mb-0"><i class="bi bi-calculator me-1 text-primary"></i>Quick Calculator</h6>
              <button class="btn btn-sm btn-link p-0 text-decoration-none" data-nav="calculator">Full Calc</button>
            </div>
            <div class="input-group mb-2">
              <input type="text" class="form-control" id="dashQuickCalcInput" placeholder="e.g. (125 * 1.18) + sqrt(144)">
              <button class="btn btn-primary" type="button" id="dashQuickCalcBtn">=</button>
            </div>
            <div class="small text-muted" id="dashQuickCalcOut">Enter an expression and press Enter or =</div>
          </div>
        `;

      case 'recent-calcs':
        return `
          <div class="spt-card p-3 h-100">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <h6 class="fw-bold mb-0"><i class="bi bi-clock-history me-1 text-primary"></i>Recent Calculations</h6>
              <button class="btn btn-sm btn-link p-0 text-decoration-none" data-nav="calc-history">View All</button>
            </div>
            ${calcs.length === 0 ? '<div class="small text-muted">No calculations yet.</div>' : `
              <div class="d-flex flex-column gap-1">
                ${calcs.slice(0, 4).map((c) => `
                  <div class="d-flex justify-content-between align-items-center py-1 border-bottom small">
                    <span class="text-truncate me-2 text-muted">${Utils.escapeHtml(c.expression)}</span>
                    <span class="fw-bold flex-shrink-0">= ${Utils.escapeHtml(c.result)}</span>
                  </div>
                `).join('')}
              </div>
            `}
          </div>
        `;

      case 'fav-notes': {
        const favs = notes.filter((n) => n.favorite).slice(0, 4);
        return `
          <div class="spt-card p-3 h-100">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <h6 class="fw-bold mb-0"><i class="bi bi-star-fill me-1 text-warning"></i>Favorite Notes</h6>
              <button class="btn btn-sm btn-link p-0 text-decoration-none" data-nav="notes">All Notes</button>
            </div>
            ${favs.length === 0 ? '<div class="small text-muted">Star a note to see it here.</div>' : `
              <div class="d-flex flex-column gap-1">
                ${favs.map((n) => `
                  <button class="btn btn-sm btn-light text-start d-flex justify-content-between align-items-center" data-opennote="${n.id}">
                    <span class="text-truncate fw-semibold">${Utils.escapeHtml(n.title)}</span>
                    <small class="text-muted">${Utils.formatDate(n.updatedAt)}</small>
                  </button>
                `).join('')}
              </div>
            `}
          </div>
        `;
      }

      case 'fav-links': {
        const favs = links.filter((l) => l.favorite && !l.archived).slice(0, 4);
        return `
          <div class="spt-card p-3 h-100">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <h6 class="fw-bold mb-0"><i class="bi bi-bookmark-heart-fill me-1 text-danger"></i>Favorite Links</h6>
              <button class="btn btn-sm btn-link p-0 text-decoration-none" data-nav="links">All Links</button>
            </div>
            ${favs.length === 0 ? '<div class="small text-muted">Star a link to access it quickly.</div>' : `
              <div class="d-flex flex-column gap-1">
                ${favs.map((l) => `
                  <a href="${Utils.escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-light text-start d-flex justify-content-between align-items-center text-decoration-none">
                    <span class="text-truncate fw-semibold">${Utils.escapeHtml(l.title)}</span>
                    <i class="bi bi-box-arrow-up-right text-muted"></i>
                  </a>
                `).join('')}
              </div>
            `}
          </div>
        `;
      }

      case 'quick-email':
        return `
          <div class="spt-card p-3 h-100">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <h6 class="fw-bold mb-0"><i class="bi bi-envelope-arrow-up me-1 text-primary"></i>Quick Email Composer</h6>
              <button class="btn btn-sm btn-link p-0 text-decoration-none" data-nav="recipient-lists">Bulk Workflow</button>
            </div>
            <div class="row g-2">
              <div class="col-12 col-sm-6">
                <input type="email" class="form-control form-control-sm" id="dashEmailTo" placeholder="Recipient email...">
              </div>
              <div class="col-12 col-sm-6">
                <select class="form-select form-select-sm" id="dashEmailTpl">
                  <option value="">Select template...</option>
                  ${tpls.map((t) => `<option value="${t.id}">${Utils.escapeHtml(t.name)}</option>`).join('')}
                </select>
              </div>
              <div class="col-12 d-flex justify-content-end">
                <button class="btn btn-sm btn-primary" id="dashEmailOpenBtn"><i class="bi bi-send me-1"></i>Open in Gmail</button>
              </div>
            </div>
          </div>
        `;

      case 'upcoming-events': {
        const today = new Date().toISOString().slice(0, 10);
        const upcoming = (window.SPT.Calendar?.getEvents() || []).filter((e) => !e.completed && e.date >= today).slice(0, 4);
        return `
          <div class="spt-card p-3 h-100">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <h6 class="fw-bold mb-0"><i class="bi bi-calendar-event me-1 text-primary"></i>Upcoming Events &amp; Reminders</h6>
              <button class="btn btn-sm btn-link p-0 text-decoration-none" data-nav="calendar">Open Calendar</button>
            </div>
            ${upcoming.length === 0 ? '<div class="small text-muted">No upcoming events scheduled.</div>' : `
              <div class="d-flex flex-column gap-1">
                ${upcoming.map((e) => `
                  <div class="d-flex justify-content-between align-items-center small py-1 border-bottom">
                    <span class="text-truncate fw-semibold me-2">${Utils.escapeHtml(e.title)}</span>
                    <span class="text-muted flex-shrink-0">${Utils.escapeHtml(e.date)} ${Utils.escapeHtml(e.startTime || '')}</span>
                  </div>
                `).join('')}
              </div>
            `}
          </div>
        `;
      }

      case 'backup-widget':
        return `
          <div class="spt-card p-3 h-100 d-flex flex-column justify-content-between">
            <div>
              <div class="d-flex justify-content-between align-items-center mb-2">
                <h6 class="fw-bold mb-0"><i class="bi bi-cloud-arrow-down me-1 text-success"></i>Backup &amp; Restore</h6>
                <button class="btn btn-sm btn-link p-0 text-decoration-none" data-nav="backup">Manage</button>
              </div>
              <div class="small text-muted mb-2">
                Last Backup: <strong>${settings.lastBackupAt ? Utils.formatDateTime(settings.lastBackupAt) : 'Never'}</strong>
              </div>
            </div>
            <div class="d-flex gap-2">
              <button class="btn btn-sm btn-success" id="dashBackupNowBtn"><i class="bi bi-download me-1"></i>Create Backup</button>
              <button class="btn btn-sm btn-outline-secondary" data-nav="backup">Restore</button>
            </div>
          </div>
        `;

      case 'recently-used':
        return `
          <div class="spt-card p-3 h-100">
            <h6 class="fw-bold mb-2"><i class="bi bi-lightning-charge me-1 text-primary"></i>Recently Used Items</h6>
            ${recentItems.length === 0 ? '<div class="small text-muted">Items you open or create will appear here.</div>' : `
              <div class="d-flex flex-column gap-1">
                ${recentItems.slice(0, 5).map((r) => `
                  <div class="d-flex justify-content-between align-items-center small py-1 border-bottom">
                    <span class="text-truncate me-2"><span class="badge bg-secondary-subtle text-secondary me-1">${Utils.escapeHtml(r.type)}</span>${Utils.escapeHtml(r.label)}</span>
                    <small class="text-muted flex-shrink-0">${Utils.formatTime(r.at)}</small>
                  </div>
                `).join('')}
              </div>
            `}
          </div>
        `;

      case 'recently-modified': {
        const combined = [
          ...notes.map((n) => ({ kind: 'Note', title: n.title, at: n.updatedAt || n.createdAt })),
          ...links.map((l) => ({ kind: 'Link', title: l.title, at: l.updatedAt || l.createdAt })),
          ...tpls.map((t) => ({ kind: 'Template', title: t.name, at: t.updatedAt || t.createdAt }))
        ].sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 5);
        return `
          <div class="spt-card p-3 h-100">
            <h6 class="fw-bold mb-2"><i class="bi bi-pencil-square me-1 text-primary"></i>Recently Modified Content</h6>
            ${combined.length === 0 ? '<div class="small text-muted">No modified content yet.</div>' : `
              <div class="d-flex flex-column gap-1">
                ${combined.map((item) => `
                  <div class="d-flex justify-content-between align-items-center small py-1 border-bottom">
                    <span class="text-truncate me-2"><span class="badge bg-primary-subtle text-primary me-1">${item.kind}</span>${Utils.escapeHtml(item.title)}</span>
                    <small class="text-muted flex-shrink-0">${Utils.formatDate(item.at)}</small>
                  </div>
                `).join('')}
              </div>
            `}
          </div>
        `;
      }

      default:
        return '';
    }
  }

  function statCard(label, value, icon, color, navView) {
    return `
      <div class="spt-card spt-card-hover p-3 h-100" style="cursor:pointer;" data-nav="${navView}">
        <div class="d-flex align-items-center gap-3">
          <div class="spt-stat-icon bg-${color}-subtle text-${color}">
            <i class="bi ${icon}"></i>
          </div>
          <div class="min-w-0">
            <div class="fs-4 fw-bold lh-1 mb-1">${value}</div>
            <div class="small text-muted text-truncate">${label}</div>
          </div>
        </div>
      </div>
    `;
  }

  function getHomeTilesConfig() {
    const saved = window.SPT.State?.settings?.dashboardTiles;
    const byId = new Map(HOME_TILES.map((t) => [t.id, t]));
    if (Array.isArray(saved) && saved.length) {
      const merged = [];
      const seen = new Set();
      for (const s of saved) {
        const base = byId.get(s.id);
        if (base) {
          merged.push({ ...base, visible: s.visible !== false, priority: Boolean(s.priority) });
          seen.add(s.id);
        }
      }
      for (const base of HOME_TILES) {
        if (!seen.has(base.id)) merged.push({ ...base, visible: true, priority: false });
      }
      return merged;
    }
    return HOME_TILES.map((t) => ({ ...t, visible: true, priority: false }));
  }

  async function saveHomeTilesConfig(cfg) {
    window.SPT.State.settings.dashboardTiles = cfg.map((t) => ({
      id: t.id,
      visible: t.visible !== false,
      priority: Boolean(t.priority)
    }));
    await window.SPT.App.saveSettings();
  }

  function renderHomeTilesGrid() {
    const q = homeSearch.toLowerCase().trim();
    const configured = getHomeTilesConfig();
    const list = configured
      .filter((t) => {
        if (!t.visible) return false;
        if (homeCat !== 'all' && t.cat !== homeCat) return false;
        if (q && !t.label.toLowerCase().includes(q) && !t.cat.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => (b.priority ? 1 : 0) - (a.priority ? 1 : 0));
    if (!list.length) {
      return '<div class="text-center text-muted small py-3">No matching or visible modules. Use Customize Home to show modules.</div>';
    }
    return `
      <div class="spt-home-grid">
        ${list.map((t) => `
          <button type="button" class="spt-pastel-tile ${t.tone} position-relative" ${t.nav ? `data-nav="${t.nav}"` : `data-hact="${t.action}"`}>
            ${t.priority ? '<span class="position-absolute top-0 end-0 m-1 text-warning" style="font-size:0.7rem;" title="Priority">★</span>' : ''}
            ${t.emoji ? `<span class="spt-tile-emoji">${t.emoji}</span>` : `<i class="bi ${t.icon}"></i>`}
            <span>${Utils.escapeHtml(t.label)}</span>
          </button>
        `).join('')}
      </div>
    `;
  }

  function renderDashboardView() {
    const container = document.getElementById('view-dashboard');
    if (!container) return;

    const widgets = getWidgetConfig();
    const tileCfg = getHomeTilesConfig();
    const nowStr = new Date().toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

    container.innerHTML = `
      <div class="spt-hero-banner mb-3 d-flex flex-wrap align-items-center justify-content-between gap-3">
        <div class="d-flex align-items-center gap-3">
          <img src="./icons/vsmart-icon.svg" alt="V-SmartApp" width="60" height="60" class="rounded-4 border border-2 border-white border-opacity-50 shadow-sm flex-shrink-0">
          <div>
            <h4 class="fw-bold mb-0" style="font-size: 1.45rem; letter-spacing: -0.02em;">V-SmartApp</h4>
            <div class="small opacity-90 fw-medium">— by VinnerTECH —</div>
            <div class="mt-1 d-inline-block px-2 py-0 rounded-pill border border-white border-opacity-50 small" style="font-size: 0.78rem; background: rgba(255,255,255,0.12);">Offline Productivity Suite</div>
          </div>
        </div>
        <div class="small opacity-75 fw-medium d-none d-md-block text-end">
          <div>${getGreeting()}</div>
          <div>${Utils.escapeHtml(nowStr)}</div>
        </div>
      </div>

      <div class="d-flex flex-wrap gap-2 mb-3">
        <button type="button" class="btn btn-sm btn-outline-primary bg-body rounded-pill px-3 fw-semibold flex-fill flex-sm-grow-0" id="dashHeroSettingsBtn" data-nav="settings">
          <i class="bi bi-gear me-1"></i>Settings
        </button>
        <button type="button" class="btn btn-sm ${customizing ? 'btn-primary' : 'btn-outline-secondary bg-body'} rounded-pill px-3 fw-semibold flex-fill flex-sm-grow-0" id="dashCustomizeBtn">
          <i class="bi bi-star me-1 ${customizing ? '' : 'text-primary'}"></i>${customizing ? 'Done Customizing' : 'Customize Home'}
        </button>
      </div>

      ${customizing ? `
        <div class="spt-card p-3 mb-3 border-primary shadow-sm">
          <div class="d-flex justify-content-between align-items-center mb-2">
            <h6 class="fw-bold mb-0"><i class="bi bi-sliders text-primary me-1"></i>Customize Home Screen (Priority, Order &amp; Visibility)</h6>
            <div class="d-flex gap-1">
              <button type="button" class="btn btn-sm btn-outline-secondary" id="dashCustomizeResetBtn">Reset</button>
              <button type="button" class="btn btn-sm btn-primary" id="dashCustomizeDoneBtn">Done</button>
            </div>
          </div>
          <div class="small fw-bold text-muted text-uppercase mb-2">Quick Action Shortcuts</div>
          <div class="d-flex flex-column gap-1 mb-3" style="max-height: 260px; overflow-y: auto;">
            ${tileCfg.map((t, idx) => `
              <div class="d-flex align-items-center justify-content-between p-2 rounded-3 border bg-body-tertiary">
                <div class="form-check form-switch mb-0">
                  <input class="form-check-input dash-t-vis" type="checkbox" data-idx="${idx}" ${t.visible ? 'checked' : ''}>
                  <label class="form-check-label fw-semibold small">${Utils.escapeHtml(t.label)}</label>
                </div>
                <div class="btn-group btn-group-sm">
                  <button type="button" class="btn ${t.priority ? 'btn-warning text-dark' : 'btn-outline-secondary'} dash-t-pri" data-idx="${idx}" title="Pin Priority">★</button>
                  <button type="button" class="btn btn-outline-secondary dash-t-up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''}><i class="bi bi-arrow-up"></i></button>
                  <button type="button" class="btn btn-outline-secondary dash-t-down" data-idx="${idx}" ${idx === tileCfg.length - 1 ? 'disabled' : ''}><i class="bi bi-arrow-down"></i></button>
                </div>
              </div>
            `).join('')}
          </div>
          <div class="small fw-bold text-muted text-uppercase mb-2">Dashboard Widgets</div>
          <div class="d-flex flex-column gap-2">
            ${widgets.map((w, idx) => `
              <div class="d-flex align-items-center justify-content-between p-2 rounded-3 border bg-body-tertiary">
                <div class="form-check form-switch mb-0">
                  <input class="form-check-input dash-w-vis" type="checkbox" data-idx="${idx}" ${w.visible ? 'checked' : ''}>
                  <label class="form-check-label fw-semibold small">${Utils.escapeHtml(w.label)}</label>
                </div>
                <div class="btn-group btn-group-sm">
                  <button class="btn btn-outline-secondary dash-w-up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''}><i class="bi bi-arrow-up"></i></button>
                  <button class="btn btn-outline-secondary dash-w-down" data-idx="${idx}" ${idx === widgets.length - 1 ? 'disabled' : ''}><i class="bi bi-arrow-down"></i></button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <!-- Module Search & Category Filter + Quick Actions Grid -->
      <div class="spt-card p-3 mb-3">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
          <div class="small fw-bold text-muted text-uppercase">Quick Actions</div>
          <input type="search" class="form-control form-control-sm" id="dashModuleSearch" placeholder="Search app modules..." value="${Utils.escapeHtml(homeSearch)}" style="max-width:220px;">
        </div>
        <div class="d-flex flex-nowrap overflow-auto gap-1 mb-3 pb-1" style="scrollbar-width:thin;">
          ${[
            { id: 'all', label: 'All' },
            { id: 'productivity', label: 'Productivity' },
            { id: 'communication', label: 'Communication' },
            { id: 'business', label: 'Business Tools' },
            { id: 'devotional', label: 'Devotional' }
          ].map((c) => `
            <button type="button" class="btn btn-sm flex-shrink-0 rounded-pill px-3 ${homeCat === c.id ? 'btn-primary' : 'btn-outline-secondary'}" data-hcat="${c.id}">${c.label}</button>
          `).join('')}
        </div>
        <div id="dashTilesHost">${renderHomeTilesGrid()}</div>
      </div>

      <div class="row g-3">
        ${widgets.filter((w) => w.visible).map((w) => `
          <div class="${w.col}">
            ${renderWidgetBody(w.id)}
          </div>
        `).join('')}
      </div>
    `;

    bindDashboardEvents(container, widgets);
  }

  function bindDashboardEvents(container, widgets) {
    container.querySelector('#dashCustomizeBtn')?.addEventListener('click', () => {
      customizing = !customizing;
      renderDashboardView();
    });
    container.querySelector('#dashCustomizeDoneBtn')?.addEventListener('click', () => {
      customizing = false;
      renderDashboardView();
    });
    container.querySelector('#dashHeroSettingsBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      window.SPT.App.navigate('settings');
    });

    const bindTileEvents = (rootEl) => {
      rootEl.querySelectorAll('[data-nav]').forEach((el) => {
        el.addEventListener('click', () => window.SPT.App.navigate(el.getAttribute('data-nav')));
      });
      rootEl.querySelectorAll('[data-hact]').forEach((el) => {
        el.addEventListener('click', async () => {
          const act = el.getAttribute('data-hact');
          if (act === 'tools22') {
            await window.SPT.App.navigate('calculator');
            window.SPT.Calculator.openToolsHub();
          } else if (act === 'newNote') {
            await window.SPT.App.navigate('notes');
            window.SPT.Notes.createNewNote();
          } else if (act === 'newLink') {
            await window.SPT.App.navigate('links');
            window.SPT.Links.openNewLinkForm();
          } else if (act === 'backup') {
            window.SPT.Backup.exportFullJson();
          }
        });
      });
    };
    bindTileEvents(container);

    container.querySelectorAll('[data-hcat]').forEach((b) => {
      b.addEventListener('click', () => {
        homeCat = b.getAttribute('data-hcat');
        renderDashboardView();
      });
    });

    container.querySelector('#dashModuleSearch')?.addEventListener('input', (e) => {
      homeSearch = e.target.value;
      const host = container.querySelector('#dashTilesHost');
      if (host) {
        host.innerHTML = renderHomeTilesGrid();
        bindTileEvents(host);
      }
    });

    container.querySelector('#dashBackupNowBtn')?.addEventListener('click', () => window.SPT.Backup.exportFullJson());

    // Quick Calculator
    const runQuickCalc = async () => {
      const inp = container.querySelector('#dashQuickCalcInput');
      const out = container.querySelector('#dashQuickCalcOut');
      if (!inp || !out || !inp.value.trim()) return;
      try {
        const { formatted } = CalcEngine.evaluate(inp.value, { precision: window.SPT.State?.settings?.calcPrecision || 10 });
        out.innerHTML = `<span class="text-primary fw-bold fs-6">= ${Utils.escapeHtml(formatted)}</span>`;
        await window.SPT.Calculator.saveCalculation(inp.value, formatted, 'Quick Calc');
      } catch (err) {
        out.innerHTML = `<span class="text-danger">${Utils.escapeHtml(err.message)}</span>`;
      }
    };
    container.querySelector('#dashQuickCalcBtn')?.addEventListener('click', runQuickCalc);
    container.querySelector('#dashQuickCalcInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') runQuickCalc();
    });

    // Favorite notes open
    container.querySelectorAll('[data-opennote]').forEach((b) => {
      b.addEventListener('click', () => window.SPT.Notes.openNoteById(b.getAttribute('data-opennote')));
    });

    // Quick Email Composer
    container.querySelector('#dashEmailOpenBtn')?.addEventListener('click', async () => {
      const email = container.querySelector('#dashEmailTo')?.value.trim();
      const tplId = container.querySelector('#dashEmailTpl')?.value;
      if (!Utils.isValidEmail(email)) return Utils.showToast('Enter a valid recipient email', 'error');
      const tpl = window.SPT.Email.getTemplates().find((t) => t.id === tplId);
      if (!tpl) return Utils.showToast('Select an email template', 'warning');
      await window.SPT.Email.openComposeForRecipient({ email, valid: true, status: 'pending' }, tpl);
    });

    // Home tile customization
    container.querySelector('#dashCustomizeResetBtn')?.addEventListener('click', async () => {
      window.SPT.State.settings.dashboardTiles = null;
      window.SPT.State.settings.dashboardWidgets = null;
      await window.SPT.App.saveSettings();
      Utils.showToast('Home screen reset to default', 'info');
      renderDashboardView();
    });
    container.querySelectorAll('.dash-t-vis').forEach((cb) => {
      cb.addEventListener('change', async () => {
        const idx = parseInt(cb.getAttribute('data-idx'), 10);
        tileCfg[idx].visible = cb.checked;
        await saveHomeTilesConfig(tileCfg);
        renderDashboardView();
      });
    });
    container.querySelectorAll('.dash-t-pri').forEach((b) => {
      b.addEventListener('click', async () => {
        const idx = parseInt(b.getAttribute('data-idx'), 10);
        tileCfg[idx].priority = !tileCfg[idx].priority;
        await saveHomeTilesConfig(tileCfg);
        renderDashboardView();
      });
    });
    container.querySelectorAll('.dash-t-up').forEach((b) => {
      b.addEventListener('click', async () => {
        const idx = parseInt(b.getAttribute('data-idx'), 10);
        if (idx <= 0) return;
        [tileCfg[idx - 1], tileCfg[idx]] = [tileCfg[idx], tileCfg[idx - 1]];
        await saveHomeTilesConfig(tileCfg);
        renderDashboardView();
      });
    });
    container.querySelectorAll('.dash-t-down').forEach((b) => {
      b.addEventListener('click', async () => {
        const idx = parseInt(b.getAttribute('data-idx'), 10);
        if (idx >= tileCfg.length - 1) return;
        [tileCfg[idx + 1], tileCfg[idx]] = [tileCfg[idx], tileCfg[idx + 1]];
        await saveHomeTilesConfig(tileCfg);
        renderDashboardView();
      });
    });

    // Widget customization
    container.querySelectorAll('.dash-w-vis').forEach((cb) => {
      cb.addEventListener('change', async () => {
        const idx = parseInt(cb.getAttribute('data-idx'), 10);
        widgets[idx].visible = cb.checked;
        await saveWidgetConfig(widgets);
        renderDashboardView();
      });
    });
    container.querySelectorAll('.dash-w-up').forEach((b) => {
      b.addEventListener('click', async () => {
        const idx = parseInt(b.getAttribute('data-idx'), 10);
        if (idx <= 0) return;
        [widgets[idx - 1], widgets[idx]] = [widgets[idx], widgets[idx - 1]];
        await saveWidgetConfig(widgets);
        renderDashboardView();
      });
    });
    container.querySelectorAll('.dash-w-down').forEach((b) => {
      b.addEventListener('click', async () => {
        const idx = parseInt(b.getAttribute('data-idx'), 10);
        if (idx >= widgets.length - 1) return;
        [widgets[idx + 1], widgets[idx]] = [widgets[idx], widgets[idx + 1]];
        await saveWidgetConfig(widgets);
        renderDashboardView();
      });
    });
  }

  // ==================== FAVORITES VIEW ====================
  function renderFavoritesView() {
    const container = document.getElementById('view-favorites');
    if (!container) return;

    const favNotes = window.SPT.Notes.getNotes().filter((n) => n.favorite);
    const favLinks = window.SPT.Links.getLinks().filter((l) => l.favorite && !l.archived);
    const favTpls = window.SPT.Email.getTemplates().filter((t) => t.favorite);
    const favWaTpls = (window.SPT.WhatsApp?.getTemplates() || []).filter((t) => t.favorite);
    const favCalcs = window.SPT.Calculator.getHistory().filter((c) => c.favorite);

    const total = favNotes.length + favLinks.length + favTpls.length + favWaTpls.length + favCalcs.length;

    container.innerHTML = total === 0 ? `
      <div class="spt-empty-state">
        <i class="bi bi-star"></i>
        <h6 class="fw-bold">No Favorites Yet</h6>
        <p class="text-muted small mb-0">Star any Note, Link, Email Template, or Calculation to access it here.</p>
      </div>
    ` : `
      <div class="row g-3">
        ${favNotes.length ? `<div class="col-12 col-md-6"><div class="spt-card p-3"><h6 class="fw-bold mb-2"><i class="bi bi-journal-richtext text-primary me-1"></i>Favorite Notes (${favNotes.length})</h6>${favNotes.map((n) => `<div class="py-1 border-bottom small d-flex justify-content-between"><a href="#" class="text-decoration-none fw-semibold" data-fnote="${n.id}">${Utils.escapeHtml(n.title)}</a><span class="text-muted">${Utils.formatDate(n.updatedAt)}</span></div>`).join('')}</div></div>` : ''}
        ${favLinks.length ? `<div class="col-12 col-md-6"><div class="spt-card p-3"><h6 class="fw-bold mb-2"><i class="bi bi-bookmark-star text-info me-1"></i>Favorite Links (${favLinks.length})</h6>${favLinks.map((l) => `<div class="py-1 border-bottom small d-flex justify-content-between"><a href="${Utils.escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer" class="text-decoration-none fw-semibold text-truncate">${Utils.escapeHtml(l.title)}</a><i class="bi bi-box-arrow-up-right text-muted"></i></div>`).join('')}</div></div>` : ''}
        ${favTpls.length ? `<div class="col-12 col-md-6"><div class="spt-card p-3"><h6 class="fw-bold mb-2"><i class="bi bi-envelope-paper text-success me-1"></i>Favorite Email Templates (${favTpls.length})</h6>${favTpls.map((t) => `<div class="py-1 border-bottom small d-flex justify-content-between"><span class="fw-semibold">${Utils.escapeHtml(t.name)}</span><span class="text-muted text-truncate ms-2">${Utils.escapeHtml(t.subject)}</span></div>`).join('')}</div></div>` : ''}
        ${favWaTpls.length ? `<div class="col-12 col-md-6"><div class="spt-card p-3"><h6 class="fw-bold mb-2"><i class="bi bi-whatsapp text-success me-1"></i>Favorite WhatsApp Templates (${favWaTpls.length})</h6>${favWaTpls.map((t) => `<div class="py-1 border-bottom small d-flex justify-content-between"><span class="fw-semibold">${Utils.escapeHtml(t.name)}</span><span class="text-muted text-truncate ms-2">${Utils.escapeHtml(t.body)}</span></div>`).join('')}</div></div>` : ''}
        ${favCalcs.length ? `<div class="col-12 col-md-6"><div class="spt-card p-3"><h6 class="fw-bold mb-2"><i class="bi bi-calculator text-warning me-1"></i>Favorite Calculations (${favCalcs.length})</h6>${favCalcs.map((c) => `<div class="py-1 border-bottom small d-flex justify-content-between"><span class="text-muted">${Utils.escapeHtml(c.expression)}</span><span class="fw-bold">= ${Utils.escapeHtml(c.result)}</span></div>`).join('')}</div></div>` : ''}
      </div>
    `;

    container.querySelectorAll('[data-fnote]').forEach((a) => {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        window.SPT.Notes.openNoteById(a.getAttribute('data-fnote'));
      });
    });
  }

  // ==================== GLOBAL SEARCH VIEW ====================
  function renderGlobalSearchView() {
    const container = document.getElementById('view-global-search');
    if (!container) return;

    container.innerHTML = `
      <div class="spt-card p-3 mb-3">
        <div class="input-group input-group-lg">
          <span class="input-group-text bg-transparent"><i class="bi bi-search"></i></span>
          <input type="search" class="form-control" id="globalSearchInput" placeholder="Search notes, links, email templates, contacts, calculations...">
        </div>
      </div>
      <div id="globalSearchResults"></div>
    `;

    const input = container.querySelector('#globalSearchInput');
    const resultsEl = container.querySelector('#globalSearchResults');

    const runSearch = () => {
      const q = input.value.toLowerCase().trim();
      if (!q) {
        resultsEl.innerHTML = `<div class="spt-empty-state"><i class="bi bi-search"></i><h6 class="fw-bold">Search Everything</h6><p class="text-muted small mb-0">Type a keyword to search across all 5 modules locally.</p></div>`;
        return;
      }

      const notes = window.SPT.Notes.getNotes().filter((n) => `${n.title} ${Utils.stripHtml(n.content)}`.toLowerCase().includes(q));
      const links = window.SPT.Links.getLinks().filter((l) => `${l.title} ${l.url} ${l.description}`.toLowerCase().includes(q));
      const tpls = window.SPT.Email.getTemplates().filter((t) => `${t.name} ${t.subject} ${t.body}`.toLowerCase().includes(q));
      const waTpls = (window.SPT.WhatsApp?.getTemplates() || []).filter((t) => `${t.name} ${t.body}`.toLowerCase().includes(q));
      const contacts = window.SPT.Email.getContacts().filter((c) => `${c.name} ${c.email} ${c.company}`.toLowerCase().includes(q));
      const vcfContacts = (window.SPT.VcfContacts?.getContacts() || []).filter((c) => `${c.name} ${c.phone} ${c.email} ${c.company}`.toLowerCase().includes(q));
      const calEvents = (window.SPT.Calendar?.getEvents() || []).filter((e) => `${e.title} ${e.date} ${e.notes} ${e.category}`.toLowerCase().includes(q));
      const calcs = window.SPT.Calculator.getHistory().filter((c) => `${c.expression} ${c.result} ${c.type}`.toLowerCase().includes(q));

      const total = notes.length + links.length + tpls.length + waTpls.length + contacts.length + vcfContacts.length + calEvents.length + calcs.length;
      if (total === 0) {
        resultsEl.innerHTML = `<div class="spt-empty-state"><i class="bi bi-emoji-neutral"></i><h6 class="fw-bold">No Results for "${Utils.escapeHtml(q)}"</h6></div>`;
        return;
      }

      resultsEl.innerHTML = `
        <div class="small text-muted mb-2">Found ${total} matching item(s)</div>
        <div class="d-flex flex-column gap-3">
          ${notes.length ? `<div class="spt-card p-3"><h6 class="fw-bold">Notes (${notes.length})</h6>${notes.slice(0, 10).map((n) => `<div class="py-1 border-bottom small"><a href="#" class="fw-semibold text-decoration-none" data-gsnote="${n.id}">${Utils.escapeHtml(n.title)}</a></div>`).join('')}</div>` : ''}
          ${links.length ? `<div class="spt-card p-3"><h6 class="fw-bold">Links (${links.length})</h6>${links.slice(0, 10).map((l) => `<div class="py-1 border-bottom small"><a href="${Utils.escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer" class="fw-semibold text-decoration-none">${Utils.escapeHtml(l.title)}</a> <span class="text-muted">${Utils.escapeHtml(l.url)}</span></div>`).join('')}</div>` : ''}
          ${tpls.length ? `<div class="spt-card p-3"><h6 class="fw-bold">Email Templates (${tpls.length})</h6>${tpls.slice(0, 10).map((t) => `<div class="py-1 border-bottom small fw-semibold">${Utils.escapeHtml(t.name)} — <span class="text-muted fw-normal">${Utils.escapeHtml(t.subject)}</span></div>`).join('')}</div>` : ''}
          ${waTpls.length ? `<div class="spt-card p-3"><h6 class="fw-bold">WhatsApp Templates (${waTpls.length})</h6>${waTpls.slice(0, 10).map((t) => `<div class="py-1 border-bottom small fw-semibold">${Utils.escapeHtml(t.name)} — <span class="text-muted fw-normal">${Utils.escapeHtml(t.body)}</span></div>`).join('')}</div>` : ''}
          ${contacts.length ? `<div class="spt-card p-3"><h6 class="fw-bold">Contacts (${contacts.length})</h6>${contacts.slice(0, 10).map((c) => `<div class="py-1 border-bottom small">${Utils.escapeHtml(c.name || c.email)} <span class="text-muted">${Utils.escapeHtml(c.email)}</span></div>`).join('')}</div>` : ''}
          ${vcfContacts.length ? `<div class="spt-card p-3"><h6 class="fw-bold">VCF Contacts (${vcfContacts.length})</h6>${vcfContacts.slice(0, 10).map((c) => `<div class="py-1 border-bottom small">${Utils.escapeHtml(c.name)} <span class="text-muted">${Utils.escapeHtml(c.phone || c.email)}</span></div>`).join('')}</div>` : ''}
          ${calEvents.length ? `<div class="spt-card p-3"><h6 class="fw-bold">Calendar Events (${calEvents.length})</h6>${calEvents.slice(0, 10).map((e) => `<div class="py-1 border-bottom small">${Utils.escapeHtml(e.title)} <span class="text-muted">${Utils.escapeHtml(e.date)} ${Utils.escapeHtml(e.startTime || '')}</span></div>`).join('')}</div>` : ''}
          ${calcs.length ? `<div class="spt-card p-3"><h6 class="fw-bold">Calculations (${calcs.length})</h6>${calcs.slice(0, 10).map((c) => `<div class="py-1 border-bottom small">${Utils.escapeHtml(c.expression)} = <strong>${Utils.escapeHtml(c.result)}</strong></div>`).join('')}</div>` : ''}
        </div>
      `;

      resultsEl.querySelectorAll('[data-gsnote]').forEach((a) => {
        a.addEventListener('click', (e) => {
          e.preventDefault();
          window.SPT.Notes.openNoteById(a.getAttribute('data-gsnote'));
        });
      });
    };

    input.addEventListener('input', runSearch);
    runSearch();
    setTimeout(() => input.focus(), 50);
  }

  // ==================== SETTINGS VIEW ====================
  async function renderSettingsView() {
    const container = document.getElementById('view-settings');
    if (!container) return;

    const s = window.SPT.State.settings;
    const est = await DB.getStorageEstimate();
    const storageText = est.supported
      ? `${Utils.formatBytes(est.usage)} used of ${Utils.formatBytes(est.quota)}`
      : 'Storage estimate unavailable in this browser';

    container.innerHTML = `
      <div class="row g-3">
        <div class="col-12 col-lg-8">
          <div class="spt-card p-3 p-md-4">
            <h5 class="fw-bold mb-3">Application Preferences</h5>
            <div class="row g-3">
              <div class="col-md-6">
                <label class="form-label small fw-semibold">Theme</label>
                <select class="form-select" id="setTheme">
                  <option value="system" ${s.theme === 'system' ? 'selected' : ''}>System Default</option>
                  <option value="light" ${s.theme === 'light' ? 'selected' : ''}>Light Mode</option>
                  <option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>Dark Mode</option>
                </select>
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-semibold">Calculator Precision (Significant Digits)</label>
                <select class="form-select" id="setPrecision">
                  ${[6, 8, 10, 12, 14].map((p) => `<option value="${p}" ${Number(s.calcPrecision) === p ? 'selected' : ''}>${p} digits</option>`).join('')}
                </select>
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-semibold">Date Format</label>
                <select class="form-select" id="setDateFmt">
                  ${['YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY', 'MMM DD, YYYY'].map((f) => `<option value="${f}" ${s.dateFormat === f ? 'selected' : ''}>${f}</option>`).join('')}
                </select>
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-semibold">Time Format</label>
                <select class="form-select" id="setTimeFmt">
                  <option value="12h" ${s.timeFormat === '12h' ? 'selected' : ''}>12-hour (AM/PM)</option>
                  <option value="24h" ${s.timeFormat === '24h' ? 'selected' : ''}>24-hour</option>
                </select>
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-semibold">Default Email Composer</label>
                <select class="form-select" id="setEmailClient">
                  <option value="gmail" ${s.defaultEmailClient === 'gmail' ? 'selected' : ''}>Gmail Web Compose</option>
                  <option value="mailto" ${s.defaultEmailClient === 'mailto' ? 'selected' : ''}>Default Mail App (mailto:)</option>
                </select>
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-semibold">Backup Reminder Interval</label>
                <select class="form-select" id="setBackupDays">
                  <option value="7" ${Number(s.backupReminderDays) === 7 ? 'selected' : ''}>Every 7 days</option>
                  <option value="14" ${Number(s.backupReminderDays) === 14 ? 'selected' : ''}>Every 14 days</option>
                  <option value="30" ${Number(s.backupReminderDays) === 30 ? 'selected' : ''}>Every 30 days</option>
                  <option value="0" ${Number(s.backupReminderDays) === 0 ? 'selected' : ''}>Disabled</option>
                </select>
              </div>
            </div>
            <div class="mt-4 d-flex flex-wrap gap-2">
              <button type="button" class="btn btn-primary" id="setSaveBtn"><i class="bi bi-check2 me-1"></i>Save Settings</button>
              <button type="button" class="btn btn-outline-secondary" id="setResetInstallBtn">Reset Install Prompt Preference</button>
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-4">
          <div class="spt-card p-3 p-md-4 mb-3">
            <h6 class="fw-bold mb-2"><i class="bi bi-arrow-repeat me-1 text-success"></i>App Updates &amp; Smart Sync</h6>
            <p class="small text-muted mb-2">Automatically syncs new features when online. Use Force Sync to immediately pull the latest GitHub deployment.</p>
            <div class="d-flex flex-wrap gap-2">
              <button type="button" class="btn btn-sm btn-primary" id="setCheckUpdateBtn"><i class="bi bi-cloud-check me-1"></i>Check for Updates</button>
              <button type="button" class="btn btn-sm btn-outline-success" id="setForceSyncBtn"><i class="bi bi-arrow-clockwise me-1"></i>Force Sync Now</button>
            </div>
          </div>
          <div class="spt-card p-3 p-md-4 mb-3">
            <h6 class="fw-bold mb-2"><i class="bi bi-hdd me-1 text-primary"></i>Local Storage Usage</h6>
            <p class="small text-muted mb-2">${Utils.escapeHtml(storageText)}</p>
            <div class="alert alert-warning py-2 small mb-0">
              All data is stored locally in your browser's IndexedDB. Clearing browser site data without a backup will permanently erase your records.
            </div>
          </div>
          <div class="spt-card p-3 p-md-4 border-danger">
            <h6 class="fw-bold text-danger mb-2"><i class="bi bi-exclamation-triangle me-1"></i>Danger Zone</h6>
            <p class="small text-muted mb-3">Permanently wipe all notes, links, templates, contacts, and calculation history.</p>
            <button type="button" class="btn btn-outline-danger w-100" id="setClearAllBtn">Clear All Application Data</button>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#setSaveBtn')?.addEventListener('click', async () => {
      s.theme = container.querySelector('#setTheme').value;
      s.calcPrecision = parseInt(container.querySelector('#setPrecision').value, 10);
      s.dateFormat = container.querySelector('#setDateFmt').value;
      s.timeFormat = container.querySelector('#setTimeFmt').value;
      s.defaultEmailClient = container.querySelector('#setEmailClient').value;
      s.backupReminderDays = parseInt(container.querySelector('#setBackupDays').value, 10);
      await window.SPT.App.saveSettings();
      window.SPT.App.applyTheme(s.theme);
      Utils.showToast('Settings saved', 'success');
    });

    container.querySelector('#setResetInstallBtn')?.addEventListener('click', () => {
      localStorage.removeItem('spt_install_dismissed_until');
      localStorage.removeItem('spt_install_never');
      Utils.showToast('Install prompt preference reset', 'success');
    });

    container.querySelector('#setClearAllBtn')?.addEventListener('click', () => {
      window.SPT.Backup.clearAllDataWithConfirm();
    });
    container.querySelector('#setCheckUpdateBtn')?.addEventListener('click', async () => {
      await window.SPT.PWA?.checkForUpdates?.();
      Utils.showToast('Checked for latest app version!', 'info');
    });
    container.querySelector('#setForceSyncBtn')?.addEventListener('click', async () => {
      if (window.SPT.PWA?.forceSyncAndReload) {
        await window.SPT.PWA.forceSyncAndReload();
      } else {
        window.location.reload();
      }
    });
  }

  // ==================== ABOUT VIEW ====================
  function renderAboutView() {
    const container = document.getElementById('view-about');
    if (!container) return;

    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

    container.innerHTML = `
      <div class="spt-card p-3 p-md-4 mb-3">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
          <div class="d-flex flex-wrap align-items-center gap-3">
            <img src="./icons/vsmart-logo.svg" alt="V-SmartApp by VinnerTECH" style="max-height: 54px; width: auto;" class="rounded-3 bg-white p-1 shadow-sm">
            <div>
              <h4 class="fw-bold mb-0">V-SmartApp <span class="text-primary fs-6 fw-semibold">by VinnerTECH</span></h4>
              <div class="small text-muted">Version 2.4.0 • Engineered by <strong>Vinnertech Solution</strong></div>
              <div class="small"><a href="https://vinnertech.github.io/" target="_blank" rel="noopener noreferrer" class="text-decoration-none"><i class="bi bi-globe me-1"></i>https://vinnertech.github.io/</a></div>
            </div>
          </div>
          <img src="./icons/vinnertech-logo.png" alt="VinnerTECH" style="max-height: 36px; width: auto;" class="rounded bg-white p-1">
        </div>
        <p class="mb-2">
          A 100% client-side personal productivity suite combining an Advanced Scientific &amp; Utility Calculator, Rich Text Notes Manager, Smart Link Saver, Email Template &amp; Recipient Composer, and Full JSON/CSV Backup &amp; Restore.
        </p>
        <div class="alert alert-info small mb-0">
          <strong>Privacy Guarantee:</strong> Zero backend servers, zero tracking, and zero external accounts. Your data stays in IndexedDB on your device unless you explicitly export or share it.
        </div>
      </div>

      <div class="row g-3">
        <div class="col-12 col-md-6">
          <div class="spt-card p-3 p-md-4 h-100">
            <h6 class="fw-bold mb-2"><i class="bi bi-phone me-1 text-primary"></i>PWA &amp; Android Share Target</h6>
            <p class="small text-muted mb-2">
              Current Mode: <strong>${isStandalone ? 'Installed Standalone App' : 'Browser Tab'}</strong>
            </p>
            <ul class="small text-muted ps-3 mb-0">
              <li class="mb-1"><strong>HTTPS &amp; GitHub Pages Ready:</strong> Uses relative <code>./</code> paths so it deploys cleanly to <code>https://username.github.io/repo/</code> with full HTTPS support for Service Workers, offline caching, and Android <code>share_target</code>.</li>
              <li class="mb-1"><strong>Android Share Sheet:</strong> Once installed as a PWA on Android (Chrome/Edge), Smart Productivity Toolkit registers via <code>share_target</code> in <code>manifest.json</code> so you can share URLs directly from other apps.</li>
              <li><strong>iOS Safari:</strong> Use Share → Add to Home Screen to install.</li>
            </ul>
          </div>
        </div>
        <div class="col-12 col-md-6">
          <div class="spt-card p-3 p-md-4 h-100">
            <h6 class="fw-bold mb-2"><i class="bi bi-keyboard me-1 text-primary"></i>Desktop Keyboard Shortcuts</h6>
            <ul class="small text-muted ps-3 mb-0">
              <li class="mb-1"><kbd>Ctrl</kbd> + <kbd>K</kbd> — Open Global Search</li>
              <li class="mb-1"><kbd>Alt</kbd> + <kbd>1</kbd> — Dashboard</li>
              <li class="mb-1"><kbd>Alt</kbd> + <kbd>2</kbd> — Calculator</li>
              <li class="mb-1"><kbd>Alt</kbd> + <kbd>3</kbd> — Notes</li>
              <li class="mb-1"><kbd>Alt</kbd> + <kbd>4</kbd> — Link Saver</li>
              <li>In Calculator: <kbd>0-9</kbd>, <kbd>+ - * / ^ ( )</kbd>, <kbd>Enter</kbd> (=), <kbd>Backspace</kbd>, <kbd>Esc</kbd> (Clear)</li>
            </ul>
          </div>
        </div>
      </div>
    `;
  }

  function refreshIfVisible() {
    if (window.SPT.State?.currentView === 'dashboard') {
      renderDashboardView();
    }
  }

  return {
    renderDashboardView,
    renderFavoritesView,
    renderGlobalSearchView,
    renderSettingsView,
    renderAboutView,
    refreshIfVisible
  };
})();
