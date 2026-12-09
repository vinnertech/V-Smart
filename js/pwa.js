/**
 * VinnerTECH - PWA Registration, Offline & Direct Install Manager
 */
window.SPT = window.SPT || {};

window.SPT.PWA = (() => {
  'use strict';

  const { Utils } = window.SPT;
  let deferredPrompt = null;
  let installedRelated = false;

  function isStandalone() {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches ||
      window.navigator.standalone === true
    );
  }

  function isAppInstalled() {
    if (isStandalone()) return true;
    if (installedRelated) return true;
    return false;
  }

  function updateInstallButtonsVisibility() {
    const topBtn = document.getElementById('topbarInstallBtn');
    const sideBtn = document.getElementById('sidebarInstallBtn');
    const visible = !isAppInstalled();
    if (topBtn) topBtn.classList.toggle('d-none', !visible);
    if (sideBtn) sideBtn.classList.toggle('d-none', !visible);
  }

  async function detectRelatedInstalledApps() {
    if (typeof navigator.getInstalledRelatedApps === 'function') {
      try {
        const apps = await navigator.getInstalledRelatedApps();
        if (Array.isArray(apps) && apps.length > 0) {
          installedRelated = true;
          updateInstallButtonsVisibility();
          return true;
        }
      } catch (_) {}
    }
    return false;
  }

  async function triggerInstall() {
    if (isAppInstalled()) {
      Utils.showToast('VinnerTECH is already installed on this device.', 'info');
      updateInstallButtonsVisibility();
      return;
    }
    if (!deferredPrompt) {
      if (!window.isSecureContext || window.location.protocol === 'file:') {
        Utils.showToast('PWA installation requires HTTPS (GitHub Pages) or http://localhost.', 'warning');
      } else {
        Utils.showToast('Click the Install icon in your browser address bar or browser menu (⋮ → Install VinnerTECH).', 'info');
      }
      return;
    }

    // Trigger browser's native 1-tap Add to Home Screen / Install dialog directly
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      deferredPrompt = null;
      installedRelated = true;
      updateInstallButtonsVisibility();
    }
  }

  function maybeShowInstallPromotion() {
    if (isAppInstalled()) return;
    if (localStorage.getItem('spt_install_never') === '1') return;
    const cooldownUntil = Number(localStorage.getItem('spt_install_dismissed_until') || '0');
    if (Date.now() < cooldownUntil) return;
    if (!deferredPrompt) return;

    const modalEl = document.getElementById('sptInstallModal');
    if (!modalEl || !window.bootstrap) return;
    setTimeout(() => {
      if (!isAppInstalled() && deferredPrompt) {
        window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
      }
    }, 3500);
  }

  let swReg = null;

  function checkForUpdates() {
    if (swReg && navigator.onLine) {
      return swReg.update().catch(() => {});
    }
    return Promise.resolve();
  }

  async function forceSyncAndReload() {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
    } catch (_) {}
    window.location.reload();
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;
    const triggerReload = () => {
      if (refreshing) return;
      refreshing = true;
      if (Utils?.showToast) Utils.showToast('New update synced — refreshing...', 'info');
      setTimeout(() => window.location.reload(), 300);
    };

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) triggerReload();
    });
    navigator.serviceWorker.addEventListener('message', (ev) => {
      if (ev.data && ev.data.type === 'SW_ACTIVATED' && ev.data.version) {
        const prevVer = localStorage.getItem('spt_sw_version');
        localStorage.setItem('spt_sw_version', ev.data.version);
        if (prevVer && prevVer !== ev.data.version) triggerReload();
      }
    });

    window.addEventListener('load', async () => {
      try {
        const reg = await navigator.serviceWorker.register('./service-worker.js', { updateViaCache: 'none' });
        swReg = reg;
        if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        reg.update().catch(() => {});

        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') checkForUpdates();
        });
        window.addEventListener('online', checkForUpdates);
        setInterval(() => {
          if (document.visibilityState === 'visible') checkForUpdates();
        }, 90 * 1000);

        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (!newWorker) return;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              newWorker.postMessage({ type: 'SKIP_WAITING' });
            }
          });
        });
      } catch (_) {}
    });
  }

  async function init() {
    const syncOnlineStatus = () => {
      document.body.classList.toggle('is-offline', !navigator.onLine);
    };
    window.addEventListener('online', syncOnlineStatus);
    window.addEventListener('offline', syncOnlineStatus);
    syncOnlineStatus();

    updateInstallButtonsVisibility();
    await detectRelatedInstalledApps();
    registerServiceWorker();

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      if (!isAppInstalled()) {
        updateInstallButtonsVisibility();
        maybeShowInstallPromotion();
      }
    });

    window.addEventListener('appinstalled', () => {
      deferredPrompt = null;
      installedRelated = true;
      updateInstallButtonsVisibility();
      const modalEl = document.getElementById('sptInstallModal');
      if (modalEl && window.bootstrap) {
        const inst = window.bootstrap.Modal.getInstance(modalEl);
        if (inst) inst.hide();
      }
      Utils.showToast('VinnerTECH added to your Home Screen!', 'success');
    });

    document.getElementById('topbarInstallBtn')?.addEventListener('click', triggerInstall);
    document.getElementById('sidebarInstallBtn')?.addEventListener('click', triggerInstall);

    const modalEl = document.getElementById('sptInstallModal');
    document.getElementById('installPromptNowBtn')?.addEventListener('click', async () => {
      if (modalEl && window.bootstrap) window.bootstrap.Modal.getOrCreateInstance(modalEl).hide();
      await triggerInstall();
    });
    document.getElementById('installPromptLaterBtn')?.addEventListener('click', () => {
      localStorage.setItem('spt_install_dismissed_until', String(Date.now() + 7 * 86400000));
      if (modalEl && window.bootstrap) window.bootstrap.Modal.getOrCreateInstance(modalEl).hide();
    });
    document.getElementById('installPromptNeverBtn')?.addEventListener('click', () => {
      localStorage.setItem('spt_install_never', '1');
      if (modalEl && window.bootstrap) window.bootstrap.Modal.getOrCreateInstance(modalEl).hide();
    });
  }

  return {
    init,
    triggerInstall,
    isAppInstalled,
    checkForUpdates,
    forceSyncAndReload
  };
})();
