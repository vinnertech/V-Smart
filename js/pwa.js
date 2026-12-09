/**
 * VinnerTECH - PWA Registration, Offline & Direct Install Manager
 */
window.SPT = window.SPT || {};

window.SPT.PWA = (() => {
  'use strict';

  const { Utils } = window.SPT;
  let deferredPrompt = window.__vsmartDeferredPrompt || null;
  let installedRelated = false;

  function isIOS() {
    const ua = navigator.userAgent || '';
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function isStandalone() {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches ||
      window.navigator.standalone === true
    );
  }

  function isAppInstalled() {
    return isStandalone() || installedRelated;
  }

  function updateInstallButtonsVisibility() {
    const topBtn = document.getElementById('topbarInstallBtn');
    const sideBtn = document.getElementById('sidebarInstallBtn');
    const visible = !isAppInstalled();
    if (topBtn) topBtn.classList.toggle('d-none', !visible);
    if (sideBtn) sideBtn.classList.toggle('d-none', !visible);
  }

  function showIosInstallGuide() {
    const iosModal = document.getElementById('sptIosGuideModal');
    if (iosModal && window.bootstrap) {
      window.bootstrap.Modal.getOrCreateInstance(iosModal).show();
    } else {
      Utils.showToast('Tap Share -> Add to Home Screen -> Add to install V-SmartApp on iPhone/iPad.', 'info');
    }
  }

  async function triggerInstall() {
    if (isAppInstalled()) {
      Utils.showToast('V-SmartApp is already installed on this device.', 'info');
      updateInstallButtonsVisibility();
      return;
    }

    if (isIOS()) {
      showIosInstallGuide();
      return;
    }

    const promptEvt = deferredPrompt || window.__vsmartDeferredPrompt;
    if (!promptEvt) {
      if (!window.isSecureContext || window.location.protocol === 'file:') {
        Utils.showToast('PWA installation requires HTTPS (GitHub Pages) or http://localhost.', 'warning');
      } else {
        Utils.showToast('Tap your browser menu (⋮) -> "Install app" or "Add to Home screen" to install V-SmartApp.', 'info');
      }
      return;
    }

    // Trigger browser's native 1-tap Add to Home Screen / Install dialog directly
    try {
      await promptEvt.prompt();
      const { outcome } = await promptEvt.userChoice;
      deferredPrompt = null;
      window.__vsmartDeferredPrompt = null;
      if (outcome === 'accepted') {
        installedRelated = true;
        updateInstallButtonsVisibility();
      }
    } catch (_) {
      Utils.showToast('Tap your browser menu (⋮) -> "Install app" to install V-SmartApp.', 'info');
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

  function setupFileLaunchConsumer() {
    if (!('launchQueue' in window) || typeof window.launchQueue.setConsumer !== 'function') return;
    window.launchQueue.setConsumer(async (launchParams) => {
      if (!launchParams || !Array.isArray(launchParams.files) || !launchParams.files.length) return;
      for (const handle of launchParams.files) {
        try {
          if (window.SPT.OfficeCodeStudio?.openExternalFileHandle) {
            await window.SPT.OfficeCodeStudio.openExternalFileHandle(handle);
          } else {
            window.__vsmartPendingHandles = window.__vsmartPendingHandles || [];
            window.__vsmartPendingHandles.push(handle);
          }
        } catch (err) {
          if (Utils?.showToast) Utils.showToast(`Could not open file: ${err.message}`, 'warning');
        }
      }
    });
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

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      window.__vsmartDeferredPrompt = e;
      if (!isAppInstalled()) {
        updateInstallButtonsVisibility();
        maybeShowInstallPromotion();
      }
    });

    updateInstallButtonsVisibility();
    registerServiceWorker();
    setupFileLaunchConsumer();

    if (deferredPrompt && !isAppInstalled()) {
      maybeShowInstallPromotion();
    }

    window.addEventListener('appinstalled', () => {
      deferredPrompt = null;
      window.__vsmartDeferredPrompt = null;
      installedRelated = true;
      updateInstallButtonsVisibility();
      const modalEl = document.getElementById('sptInstallModal');
      if (modalEl && window.bootstrap) {
        const inst = window.bootstrap.Modal.getInstance(modalEl);
        if (inst) inst.hide();
      }
      Utils.showToast('V-SmartApp added to your Home Screen!', 'success');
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
