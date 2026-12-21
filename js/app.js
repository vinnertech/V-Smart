/**
 * Smart Productivity Toolkit - Application Bootstrap, Router & Theme Controller
 */
window.SPT = window.SPT || {};

window.SPT.State = {
  currentView: 'dashboard',
  settings: {
    theme: 'system',
    calcPrecision: 10,
    dateFormat: 'YYYY-MM-DD',
    timeFormat: '12h',
    defaultEmailClient: 'gmail',
    backupReminderDays: 14,
    lastBackupAt: null,
    lastBackupSize: 0,
    dashboardWidgets: null
  },
  recentItems: []
};

window.SPT.App = (() => {
  'use strict';

  const { DB, Utils } = window.SPT;

  const VIEW_TITLES = {
    'dashboard': 'Dashboard',
    'calculator': 'Smart Calculator',
    'calc-history': 'Calculation History',
    'notes': 'Notes Manager',
    'links': 'Smart Link Saver',
    'calendar': 'Smart Calendar & Alarms',
    'email-templates': 'Email Templates',
    'email-contacts': 'Email Contacts',
    'recipient-lists': 'Recipient Lists & Composer',
    'whatsapp-templates': 'WhatsApp Templates',
    'whatsapp-numbers': 'WhatsApp Numbers & Composer',
    'vcf-contacts': 'VCF Contact Editor & Share',
    'visiting-card': 'Digital Visiting Card',
    'billing-erp': 'Billing, POS & Inventory ERP',
    'aarti': 'Marathi Aarti Sangrah',
    'converter-studio': 'Converter Studio',
    'office-studio': 'Office & Code File Studio',
    'website-builder': 'Visual Website Builder',
    'favorites': 'Favorites',
    'global-search': 'Global Search',
    'backup': 'Backup & Restore',
    'settings': 'Settings',
    'about': 'About Application'
  };

  async function loadSettings() {
    const saved = await DB.get(DB.STORES.APP_SETTINGS, 'userSettings');
    if (saved && saved.value) {
      window.SPT.State.settings = { ...window.SPT.State.settings, ...saved.value };
    }
    const recent = await DB.get(DB.STORES.APP_SETTINGS, 'recentItems');
    if (recent && Array.isArray(recent.value)) {
      window.SPT.State.recentItems = recent.value;
    }
  }

  async function saveSettings() {
    await DB.put(DB.STORES.APP_SETTINGS, {
      key: 'userSettings',
      value: window.SPT.State.settings
    });
  }

  async function recordRecent(type, id, label) {
    const list = window.SPT.State.recentItems.filter((r) => !(r.type === type && r.id === id));
    list.unshift({ type, id, label: String(label || id), at: Date.now() });
    window.SPT.State.recentItems = list.slice(0, 15);
    await DB.put(DB.STORES.APP_SETTINGS, {
      key: 'recentItems',
      value: window.SPT.State.recentItems
    });
  }

  function applyTheme(themePref) {
    const pref = themePref || window.SPT.State.settings.theme || 'system';
    let resolved = pref;
    if (pref === 'system') {
      resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.setAttribute('data-bs-theme', resolved);
    const icon = document.getElementById('themeToggleIcon');
    if (icon) {
      icon.className = resolved === 'dark' ? 'bi bi-sun-fill' : 'bi bi-moon-stars-fill';
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', resolved === 'dark' ? '#131c31' : '#4f46e5');
    }
  }

  let lastBackPressAt = 0;

  function setupBackButtonHandling() {
    if (!window.history || typeof window.history.pushState !== 'function') return;
    const initView = window.SPT.State.currentView || 'dashboard';
    window.history.replaceState({ sptGuard: true, view: 'dashboard' }, '', window.location.href);
    window.history.pushState({ view: initView }, '', window.location.href);

    window.addEventListener('popstate', async (ev) => {
      // 1. Close any open modal first
      const openModal = document.querySelector('.modal.show');
      if (openModal && window.bootstrap) {
        window.bootstrap.Modal.getInstance(openModal)?.hide();
        window.history.pushState({ view: window.SPT.State.currentView }, '', window.location.href);
        return;
      }

      const cur = window.SPT.State.currentView || 'dashboard';

      // 2. Step back out of module sub-views first (Aarti reading, Converter tool)
      if (cur === 'aarti' && window.SPT.Aarti?.isReadingOpen?.()) {
        window.SPT.Aarti.closeReading();
        window.history.pushState({ view: 'aarti' }, '', window.location.href);
        return;
      }
      if (cur === 'converter-studio' && window.SPT.ConverterStudio?.isToolOpen?.()) {
        window.SPT.ConverterStudio.closeTool();
        window.history.pushState({ view: 'converter-studio' }, '', window.location.href);
        return;
      }

      // 3. Navigate back through view history toward dashboard
      if (cur !== 'dashboard') {
        const target = (ev.state && ev.state.view && VIEW_TITLES[ev.state.view] && ev.state.view !== cur)
          ? ev.state.view
          : 'dashboard';
        await navigate(target, { fromPopState: true });
        if (target === 'dashboard') {
          window.history.replaceState({ sptGuard: true, view: 'dashboard' }, '', window.location.href);
          window.history.pushState({ view: 'dashboard' }, '', window.location.href);
        }
        return;
      }

      // 4. On Home Screen (dashboard): require 2nd back tap within 2.2s to exit
      if (ev.state?.sptGuard) {
        const now = Date.now();
        if (now - lastBackPressAt < 2200) {
          return; // Allow browser/PWA to exit
        }
        lastBackPressAt = now;
        Utils.showToast('Press back again to exit V-SmartApp', 'info');
        window.history.pushState({ view: 'dashboard' }, '', window.location.href);
      }
    });
  }

  async function navigate(viewId, opts = {}) {
    const { fromPopState = false } = opts;
    if (!VIEW_TITLES[viewId]) viewId = 'dashboard';
    const prevView = window.SPT.State.currentView;

    // Never lose unsaved note content when switching views
    if (prevView === 'notes' && viewId !== 'notes' && window.SPT.Notes) {
      await window.SPT.Notes.flushPendingSave();
    }

    if (!fromPopState && prevView !== viewId && window.history?.pushState) {
      window.history.pushState({ view: viewId }, '', window.location.href);
    }

    window.SPT.State.currentView = viewId;

    document.querySelectorAll('.spt-view').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${viewId}`);
    });

    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-view') === viewId);
    });

    const titleEl = document.getElementById('topbarTitle');
    if (titleEl) titleEl.textContent = VIEW_TITLES[viewId];

    renderView(viewId);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function renderView(viewId) {
    switch (viewId) {
      case 'dashboard': window.SPT.Dashboard.renderDashboardView(); break;
      case 'calculator': window.SPT.Calculator.renderCalculatorView(); break;
      case 'calc-history': window.SPT.Calculator.renderHistoryView(); break;
      case 'notes': window.SPT.Notes.renderNotesView(); break;
      case 'links': window.SPT.Links.renderLinksView(); break;
      case 'calendar': window.SPT.Calendar.renderCalendarView(); break;
      case 'email-templates': window.SPT.Email.renderTemplatesView(); break;
      case 'email-contacts': window.SPT.Email.renderContactsView(); break;
      case 'recipient-lists': window.SPT.Email.renderRecipientListsView(); break;
      case 'whatsapp-templates': window.SPT.WhatsApp.renderTemplatesView(); break;
      case 'whatsapp-numbers': window.SPT.WhatsApp.renderNumbersView(); break;
      case 'vcf-contacts': window.SPT.VcfContacts.renderVcfView(); break;
      case 'visiting-card': window.SPT.VisitingCard.renderVisitingCardView(); break;
      case 'billing-erp': window.SPT.ErpUi.renderErpView(); break;
      case 'aarti': window.SPT.Aarti.renderAartiView(); break;
      case 'converter-studio': window.SPT.ConverterStudio.renderView(); break;
      case 'office-studio': window.SPT.OfficeCodeStudio.renderView(); break;
      case 'website-builder': window.SPT.WebsiteBuilder.renderView(); break;
      case 'favorites': window.SPT.Dashboard.renderFavoritesView(); break;
      case 'global-search': window.SPT.Dashboard.renderGlobalSearchView(); break;
      case 'backup': window.SPT.Backup.renderBackupView(); break;
      case 'settings': window.SPT.Dashboard.renderSettingsView(); break;
      case 'about': window.SPT.Dashboard.renderAboutView(); break;
    }
  }

  async function reloadAllModules() {
    await loadSettings();
    applyTheme(window.SPT.State.settings.theme);
    await Promise.all([
      window.SPT.Calculator.reload(),
      window.SPT.Notes.reload(),
      window.SPT.Links.reload(),
      window.SPT.Email.reload(),
      window.SPT.WhatsApp.reload(),
      window.SPT.VcfContacts.reload(),
      window.SPT.VisitingCard.reload(),
      window.SPT.Calendar.reload(),
      window.SPT.ErpStore ? window.SPT.ErpStore.reload() : Promise.resolve(),
      window.SPT.Aarti ? window.SPT.Aarti.reload() : Promise.resolve(),
      window.SPT.ConverterStudio ? window.SPT.ConverterStudio.reload() : Promise.resolve(),
      window.SPT.OfficeCodeStudio ? window.SPT.OfficeCodeStudio.reload() : Promise.resolve(),
      window.SPT.WebsiteBuilder ? window.SPT.WebsiteBuilder.reload() : Promise.resolve()
    ]);
  }

  function handleUrlParams() {
    const params = new URLSearchParams(window.location.search);
    const shareTitle = params.get('share_title');
    const shareText = params.get('share_text');
    const shareUrl = params.get('share_url');
    const viewParam = params.get('view');
    const actionParam = params.get('action');

    if (shareTitle || shareText || shareUrl) {
      navigate('links');
      window.SPT.Links.handleIncomingShare({
        title: shareTitle || '',
        text: shareText || '',
        url: shareUrl || ''
      });
      window.history.replaceState({}, document.title, window.location.pathname);
      return;
    }

    if (viewParam && VIEW_TITLES[viewParam]) {
      navigate(viewParam);
      if (viewParam === 'notes' && actionParam === 'new') {
        window.SPT.Notes.createNewNote();
      } else if (viewParam === 'links' && actionParam === 'new') {
        window.SPT.Links.openNewLinkForm();
      } else if (viewParam === 'calendar') {
        const evtId = params.get('event');
        const notifAct = params.get('notifAction');
        if (evtId && notifAct && window.SPT.Calendar) {
          window.SPT.Calendar.handleNotificationAction(notifAct, evtId, 'reminder');
        }
      }
      window.history.replaceState({}, document.title, window.location.pathname);
    } else {
      navigate('dashboard');
    }
  }

  function bindGlobalUi() {
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigate(btn.getAttribute('data-view'));
      });
    });

    document.getElementById('topbarSearchBtn')?.addEventListener('click', () => navigate('global-search'));

    document.getElementById('themeToggleBtn')?.addEventListener('click', async () => {
      const current = document.documentElement.getAttribute('data-bs-theme');
      const next = current === 'dark' ? 'light' : 'dark';
      window.SPT.State.settings.theme = next;
      applyTheme(next);
      await saveSettings();
    });

    document.getElementById('sidebarCollapseBtn')?.addEventListener('click', () => {
      document.getElementById('desktopSidebar')?.classList.toggle('collapsed');
      document.getElementById('appShell')?.classList.toggle('sidebar-collapsed');
    });

    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (window.SPT.State.settings.theme === 'system') applyTheme('system');
    });

    // Global Desktop Shortcuts
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        navigate('global-search');
      } else if (e.altKey && e.key === '1') {
        e.preventDefault(); navigate('dashboard');
      } else if (e.altKey && e.key === '2') {
        e.preventDefault(); navigate('calculator');
      } else if (e.altKey && e.key === '3') {
        e.preventDefault(); navigate('notes');
      } else if (e.altKey && e.key === '4') {
        e.preventDefault(); navigate('links');
      }
    });
  }

  async function updateStorageBadge() {
    const el = document.getElementById('sidebarStorageBadge');
    if (!el) return;
    const est = await DB.getStorageEstimate();
    if (est.supported) {
      el.textContent = `Local: ${Utils.formatBytes(est.usage)}`;
    }
  }

  function hideSplashScreen() {
    const splash = document.getElementById('sptSplashScreen');
    if (splash) splash.classList.add('hidden');
  }

  async function init() {
    // Failsafe: never allow splash screen to block the UI for more than 1.5 seconds
    const splashFailsafe = setTimeout(hideSplashScreen, 1500);
    try {
      await DB.open();
      await loadSettings();
      applyTheme(window.SPT.State.settings.theme);
      bindGlobalUi();

      const params = new URLSearchParams(window.location.search);
      const viewParam = params.get('view');

      // Priority-load core modules needed for initial screen, then hide splash immediately
      const corePromise = Promise.all([
        window.SPT.Calculator.init(),
        window.SPT.Notes.init(),
        window.SPT.Links.init(),
        window.SPT.Calendar.init()
      ]);

      // Non-blocking background initialization for remaining modules
      const bgPromise = Promise.allSettled([
        window.SPT.Email.init(),
        window.SPT.WhatsApp.init(),
        window.SPT.VcfContacts.init(),
        window.SPT.VisitingCard.init(),
        window.SPT.ErpStore ? window.SPT.ErpStore.init() : Promise.resolve(),
        window.SPT.Aarti ? window.SPT.Aarti.init() : Promise.resolve(),
        window.SPT.ConverterStudio ? window.SPT.ConverterStudio.init() : Promise.resolve(),
        window.SPT.OfficeCodeStudio ? window.SPT.OfficeCodeStudio.init() : Promise.resolve(),
        window.SPT.WebsiteBuilder ? window.SPT.WebsiteBuilder.init() : Promise.resolve()
      ]).then(() => {
        if (window.SPT.State.currentView === 'dashboard' && window.SPT.Dashboard) {
          window.SPT.Dashboard.refreshIfVisible();
        } else if (['email-templates', 'email-contacts', 'recipient-lists', 'whatsapp-templates', 'whatsapp-numbers', 'vcf-contacts', 'visiting-card', 'billing-erp', 'aarti', 'converter-studio', 'office-studio', 'website-builder'].includes(window.SPT.State.currentView)) {
          renderView(window.SPT.State.currentView);
        }
      });

      if (viewParam && ['email-templates', 'email-contacts', 'recipient-lists', 'whatsapp-templates', 'whatsapp-numbers', 'vcf-contacts', 'visiting-card', 'billing-erp', 'aarti', 'converter-studio', 'office-studio', 'website-builder'].includes(viewParam)) {
        await Promise.all([corePromise, bgPromise]);
      } else {
        await corePromise;
      }

      handleUrlParams();
      setupBackButtonHandling();
      window.SPT.PWA.init();
      updateStorageBadge();
      window.SPT.Backup.checkBackupReminder();
    } catch (err) {
      console.error('Initialization error:', err);
      Utils.showToast(`Startup warning: ${err.message}`, 'error');
      bindGlobalUi();
      navigate('dashboard');
    } finally {
      clearTimeout(splashFailsafe);
      requestAnimationFrame(hideSplashScreen);
    }
  }

  document.addEventListener('DOMContentLoaded', init);

  return {
    navigate,
    saveSettings,
    applyTheme,
    recordRecent,
    reloadAllModules
  };
})();
