const PWA_DISMISS_KEY = 'cutsy_pwa_banner_dismissed_at';
const PWA_INSTALLED_KEY = 'cutsy_pwa_installed';
const PUSH_SUB_KEY = 'cutsy_push_subscribed';
const PUSH_TOPIC_KEY = 'cutsy_push_topic';
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
}

function getEnv() {
  const ua = typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '';
  const isStandalone = Boolean(
    typeof window !== 'undefined' &&
      (window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true)
  );
  const isIos =
    typeof navigator !== 'undefined' &&
    (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints || 0) > 1));
  const isIosChrome = isIos && /CriOS/i.test(ua);
  const isInAppBrowser = /Instagram|FBAN|FBAV|TikTok|Snapchat|Line\/|MicroMessenger/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const platformTag = isStandalone && isIos ? 'ios-pwa' : isAndroid ? 'android' : !isIos && !/Mobile|Tablet/i.test(ua) ? 'desktop' : 'web';
  return {
    ua,
    isStandalone,
    isIos,
    isIosChrome,
    isIosSafari: isIos && !isIosChrome && !isInAppBrowser,
    isInAppBrowser,
    isAndroid,
    platformTag,
  };
}

let deferredInstallPrompt = null;
let cachedPublicKeyPromise = null;
let menuInstallBtn = null;
let menuPushBtn = null;
let menuPushMeta = null;

function isPwaInstalled() {
  const env = getEnv();
  return env.isStandalone || readStorage(PWA_INSTALLED_KEY) === '1';
}

function urlBase64ToUint8Array(base64String) {
  const clean = String(base64String || '').trim();
  const padding = '='.repeat((4 - (clean.length % 4)) % 4);
  const base64 = (clean + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function fetchPushPublicKey() {
  if (!cachedPublicKeyPromise) {
    cachedPublicKeyPromise = fetch('/api/push/public-key', { credentials: 'same-origin' })
      .then(res => (res.ok ? res.json() : { enabled: false, publicKey: null }))
      .then(data => ({
        enabled: Boolean(data?.enabled && data?.publicKey),
        publicKey: data?.publicKey ? String(data.publicKey) : null,
      }))
      .catch(() => ({ enabled: false, publicKey: null }));
  }
  return cachedPublicKeyPromise;
}

async function getSwRegistration() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration('/');
    if (existing) return existing;
    return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch {
    return null;
  }
}

async function getExistingPushSubscription() {
  if (typeof window === 'undefined' || !('PushManager' in window) || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const reg = await Promise.race([
      getSwRegistration(),
      new Promise(resolve => setTimeout(() => resolve(null), 1500)),
    ]);
    if (!reg?.pushManager) return null;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

function normalizeTopic(raw) {
  if (raw === 'reels' || raw === 'photos' || raw === 'all') return raw;
  return 'all';
}

async function enableTemplateAlerts(topic = 'all') {
  const env = getEnv();
  if (typeof window === 'undefined' || !('Notification' in window) || !('PushManager' in window) || !('serviceWorker' in navigator)) {
    return { ok: false, reason: env.isIos && !env.isStandalone ? 'ios-install-required' : 'unsupported' };
  }
  if (Notification.permission === 'denied') {
    return { ok: false, reason: 'denied' };
  }
  const keyInfo = await fetchPushPublicKey();
  if (!keyInfo.enabled || !keyInfo.publicKey) {
    return { ok: false, reason: 'unavailable' };
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') {
    await refreshMenuControls();
    return { ok: false, reason: perm };
  }
  const reg = await getSwRegistration();
  if (!reg?.pushManager) {
    return { ok: false, reason: 'sw-unavailable' };
  }
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(keyInfo.publicKey),
    });
  }
  const cleanTopic = normalizeTopic(topic);
  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({
      subscription: sub.toJSON(),
      topic: cleanTopic,
      platform: env.platformTag,
    }),
  });
  if (!res.ok) {
    return { ok: false, reason: 'server-error' };
  }
  writeStorage(PUSH_SUB_KEY, '1');
  writeStorage(PUSH_TOPIC_KEY, cleanTopic);
  await refreshMenuControls();
  return { ok: true, topic: cleanTopic };
}

async function disableTemplateAlerts() {
  const sub = await getExistingPushSubscription();
  if (sub) {
    await fetch('/api/push/unsubscribe', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ endpoint: sub.endpoint }),
    }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  writeStorage(PUSH_SUB_KEY, null);
  writeStorage(PUSH_TOPIC_KEY, null);
  await refreshMenuControls();
  return { ok: true };
}

function getIosShareSvg() {
  return '<svg class="pwa-share-svg" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 1.8v7.4"/><path d="M5.2 4.5 8 1.8l2.8 2.7"/><path d="M3.5 6.8H2.8a1.3 1.3 0 0 0-1.3 1.3v5.1a1.3 1.3 0 0 0 1.3 1.3h10.4a1.3 1.3 0 0 0 1.3-1.3V8.1a1.3 1.3 0 0 0-1.3-1.3h-.7"/></svg>';
}

function getBellSvg() {
  return '<svg width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6.2A4 4 0 1 0 4 6.2c0 4.2-1.7 5.4-1.7 5.4h11.4S12 10.4 12 6.2"/><path d="M6.8 13.5a1.3 1.3 0 0 0 2.4 0"/></svg>';
}

function getInstallPhoneSvg() {
  return '<svg width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="1.8" width="10" height="12.4" rx="2.1"/><path d="M8 5.2v4.3M6 7.7 8 9.8l2-2.1"/></svg>';
}

function closeBanner() {
  document.querySelector('.pwa-install-banner')?.remove();
}

function dismissBannerWithCooldown() {
  writeStorage(PWA_DISMISS_KEY, String(Date.now()));
  closeBanner();
}

function isBannerDismissedRecently() {
  const raw = Number(readStorage(PWA_DISMISS_KEY) || 0);
  if (!raw) return false;
  return Date.now() - raw < DISMISS_COOLDOWN_MS;
}

function buildInstallGuideContent(env) {
  if (env.isInAppBrowser) {
    return {
      title: 'Open in Safari or Chrome',
      note: 'To install keyediii as an app, tap ... and choose Open in Safari / Chrome.',
      steps: [],
    };
  }
  if (env.isIosChrome) {
    return {
      title: 'Install keyediii on iPhone',
      note: 'Opens full-screen like an app & unlocks new template alerts.',
      steps: [
        `Tap the ${getIosShareSvg()} <strong>Share</strong> icon in the <strong>top-right address bar</strong>`,
        'Tap <strong>Add to Home Screen</strong> &rarr; <strong>Add</strong>',
      ],
    };
  }
  if (env.isIosSafari || env.isIos) {
    return {
      title: 'Install keyediii on iPhone',
      note: 'Opens full-screen like an app & unlocks new template alerts.',
      steps: [
        `Tap the ${getIosShareSvg()} <strong>Share</strong> icon at the <strong>bottom</strong> of Safari`,
        'Tap <strong>Add to Home Screen</strong> &rarr; <strong>Add</strong>',
      ],
    };
  }
  return {
    title: 'Install keyediii App',
    note: 'Use the browser menu or address-bar install button to add keyediii as an app.',
    steps: [],
  };
}

function renderUnifiedBanner(opts) {
  closeBanner();
  const banner = document.createElement('aside');
  banner.className = 'pwa-install-banner';
  banner.setAttribute('role', 'region');
  banner.setAttribute('aria-label', opts.ariaLabel || 'keyediii App');

  const iconHtml = opts.kind === 'alerts' ? getBellSvg() : getInstallPhoneSvg();
  const stepsHtml =
    Array.isArray(opts.steps) && opts.steps.length
      ? `<ol class="pwa-guide-steps">${opts.steps.map(s => `<li>${s}</li>`).join('')}</ol>`
      : '';

  banner.innerHTML =
    `<div class="pwa-install-icon" aria-hidden="true">${iconHtml}</div>` +
    `<div class="pwa-install-copy">` +
    `<strong>${opts.title}</strong>` +
    (opts.subtitle ? `<span>${opts.subtitle}</span>` : '') +
    stepsHtml +
    (opts.note ? `<small class="pwa-guide-note">${opts.note}</small>` : '') +
    (opts.showActions
      ? `<div class="pwa-install-actions">` +
        (opts.primaryLabel ? `<button type="button" class="pwa-install-cta" data-pwa-primary>${opts.primaryLabel}</button>` : '') +
        (opts.secondaryLabel ? `<button type="button" class="pwa-install-secondary" data-pwa-secondary>${opts.secondaryLabel}</button>` : '') +
        `</div>`
      : '') +
    `</div>` +
    `<button type="button" class="pwa-install-dismiss" aria-label="Not now">` +
    `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3.5 3.5 12.5 12.5M12.5 3.5l-9 9"/></svg>` +
    `</button>`;

  const dismissBtn = banner.querySelector('.pwa-install-dismiss');
  dismissBtn?.addEventListener('click', () => {
    if (opts.onDismiss) opts.onDismiss();
    else dismissBannerWithCooldown();
  });

  const primaryBtn = banner.querySelector('[data-pwa-primary]');
  if (primaryBtn && opts.onPrimary) {
    primaryBtn.addEventListener('click', () => void opts.onPrimary(banner, primaryBtn));
  }
  const secondaryBtn = banner.querySelector('[data-pwa-secondary]');
  if (secondaryBtn && opts.onSecondary) {
    secondaryBtn.addEventListener('click', () => void opts.onSecondary(banner, secondaryBtn));
  }

  document.body.append(banner);
  return banner;
}

async function promptInstallFromControl() {
  const env = getEnv();
  if (deferredInstallPrompt) {
    try {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        writeStorage(PWA_INSTALLED_KEY, '1');
      }
    } catch {}
    deferredInstallPrompt = null;
    closeBanner();
    await refreshMenuControls();
    return;
  }
  const guide = buildInstallGuideContent(env);
  renderUnifiedBanner({
    kind: 'install',
    ariaLabel: guide.title,
    title: guide.title,
    subtitle: guide.steps.length ? '' : guide.note,
    steps: guide.steps,
    note: guide.steps.length ? guide.note : '',
    showActions: true,
    secondaryLabel: 'Not now',
    onSecondary: () => closeBanner(),
    onDismiss: () => closeBanner(),
  });
}

async function refreshMenuControls() {
  if (!menuInstallBtn && !menuPushBtn) return;
  const env = getEnv();
  const installed = isPwaInstalled();

  if (menuInstallBtn) {
    menuInstallBtn.hidden = installed;
  }

  if (menuPushBtn && menuPushMeta) {
    const hasNotificationApi = typeof window !== 'undefined' && 'Notification' in window && 'PushManager' in window;
    if (env.isIos && !env.isStandalone) {
      menuPushBtn.dataset.pushState = 'ios-install-required';
      menuPushMeta.textContent = 'Install app to Home Screen to unlock alerts';
      return;
    }
    if (!hasNotificationApi) {
      menuPushBtn.dataset.pushState = 'unsupported';
      menuPushMeta.textContent = 'Not supported in this browser';
      return;
    }
    if (Notification.permission === 'denied') {
      menuPushBtn.dataset.pushState = 'denied';
      menuPushMeta.textContent = 'Blocked in browser settings';
      return;
    }
    const [sub, keyInfo] = await Promise.all([getExistingPushSubscription(), fetchPushPublicKey()]);
    if (sub && Notification.permission === 'granted') {
      const savedTopic = readStorage(PUSH_TOPIC_KEY) || 'all';
      menuPushBtn.dataset.pushState = 'subscribed';
      menuPushMeta.textContent = `On (${savedTopic === 'all' ? 'All templates' : savedTopic}) · Tap to turn off`;
    } else if (!keyInfo.enabled) {
      menuPushBtn.dataset.pushState = 'unavailable';
      menuPushMeta.textContent = 'Alerts currently offline';
    } else {
      menuPushBtn.dataset.pushState = 'off';
      menuPushMeta.textContent = 'Off · Tap to enable trending alerts';
    }
  }
}

const header = document.querySelector('.site-header');
if (header) {
  let trigger = header.querySelector('.site-menu-toggle');
  if (!trigger) {
    trigger = document.createElement('button');
    trigger.className = 'site-menu-toggle';
    trigger.type = 'button';
    trigger.setAttribute('aria-label', 'Open menu');
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.innerHTML = '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14"/></svg>';
    header.prepend(trigger);
  }
  const drawer = document.createElement('dialog');
  drawer.className = 'site-menu-drawer';
  drawer.setAttribute('aria-label', 'keyediii menu');
  const chevronSvg = '<svg class="drawer-group-chevron" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>';
  drawer.innerHTML =
    '<div class="menu-heading"><strong>keyediii</strong><button type="button" aria-label="Close menu">Close</button></div>' +
    '<nav class="drawer-primary-nav" aria-label="Explore keyediii"><a href="/#templates">Reel templates</a><a href="/?tab=photos#templates">Photo templates</a><a href="/studio">Collage studio</a><a href="/planner">IG Feed Planner</a><a href="/?tab=photos&cat=Community#templates">Community</a></nav>' +
    '<details class="drawer-group">' +
    `<summary class="drawer-group-summary"><span>Help &amp; Info</span>${chevronSvg}</summary>` +
    '<nav class="drawer-group-links" aria-label="Information"><a href="/about">About keyediii</a><a href="/help">Help &amp; FAQs</a><a href="/creator-guide">Creator guide</a></nav>' +
    '</details>' +
    '<details class="drawer-group">' +
    `<summary class="drawer-group-summary"><span>Legal</span>${chevronSvg}</summary>` +
    '<nav class="drawer-group-links" aria-label="Legal"><a href="/privacy">Privacy Policy</a><a href="/terms">Terms of Service</a><a href="/cookies">Cookie Policy</a><a href="/dmca">DMCA &amp; Copyright</a><a href="/community-guidelines">Community Guidelines</a></nav>' +
    '</details>' +
    '<div class="menu-pwa-controls">' +
    `<button type="button" class="menu-pwa-btn" id="menu-install-app-btn">${getInstallPhoneSvg()}<span><strong>Install keyediii App</strong><small>Faster launch &amp; offline shell</small></span></button>` +
    `<button type="button" class="menu-pwa-btn" id="menu-push-alerts-btn" data-push-state="off">${getBellSvg()}<span><strong>Template Alerts</strong><small id="menu-push-alerts-meta">Checking alert status...</small></span></button>` +
    '</div>';
  const currentPath = (window.location.pathname.replace(/\.html$/i, '').replace(/\/+$/, '') || '/').toLowerCase();
  drawer.querySelectorAll('details.drawer-group a[href]').forEach(link => {
    const hrefPath = (link.getAttribute('href') || '').split(/[?#]/)[0].replace(/\/+$/, '').toLowerCase();
    if (hrefPath && hrefPath === currentPath) {
      link.setAttribute('aria-current', 'page');
      link.classList.add('is-active');
      const grp = link.closest('details.drawer-group');
      if (grp) grp.open = true;
    }
  });
  document.body.append(drawer);
  menuInstallBtn = drawer.querySelector('#menu-install-app-btn');
  menuPushBtn = drawer.querySelector('#menu-push-alerts-btn');
  menuPushMeta = drawer.querySelector('#menu-push-alerts-meta');

  trigger.onclick = () => {
    void refreshMenuControls();
    drawer.showModal();
  };
  drawer.querySelector('.menu-heading button').onclick = () => drawer.close();
  drawer.addEventListener('click', event => {
    if (event.target === drawer || event.target.closest('a')) drawer.close();
  });

  menuInstallBtn?.addEventListener('click', () => {
    drawer.close();
    void promptInstallFromControl();
  });

  menuPushBtn?.addEventListener('click', async () => {
    const state = menuPushBtn?.dataset.pushState || 'off';
    if (state === 'ios-install-required') {
      drawer.close();
      await promptInstallFromControl();
      return;
    }
    if (state === 'subscribed') {
      if (menuPushMeta) menuPushMeta.textContent = 'Turning off...';
      await disableTemplateAlerts();
      return;
    }
    if (state === 'denied') {
      if (menuPushMeta) menuPushMeta.textContent = 'Blocked in browser settings';
      return;
    }
    if (menuPushMeta) menuPushMeta.textContent = 'Enabling...';
    const result = await enableTemplateAlerts('all');
    if (!result.ok && menuPushMeta) {
      if (result.reason === 'ios-install-required') {
        menuPushMeta.textContent = 'Install app to Home Screen to unlock alerts';
      } else if (result.reason === 'denied') {
        menuPushMeta.textContent = 'Blocked in browser settings';
      } else if (result.reason === 'unavailable') {
        menuPushMeta.textContent = 'Alerts currently offline';
      } else {
        menuPushMeta.textContent = 'Off · Tap to enable trending alerts';
      }
    }
  });

  void refreshMenuControls();

  // Fallback for static SEO landing pages without feed.js / app.js auth modal mount
  const slot = document.getElementById('nav-profile-slot');
  if (slot) {
    slot.addEventListener('click', event => {
      const target = event.target instanceof Element ? event.target.closest('button.header-signin-pill') : null;
      if (target && target.dataset.authBound !== '1') {
        window.location.href = '/studio';
      }
    });
  }
}

// Conservative Service Worker registration
if ('serviceWorker' in navigator && !navigator.webdriver) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  });
} else if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
}

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  writeStorage(PWA_INSTALLED_KEY, null);
  void refreshMenuControls();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  writeStorage(PWA_INSTALLED_KEY, '1');
  closeBanner();
  void refreshMenuControls();
});

window.cutsyPwa = {
  getEnv,
  enableTemplateAlerts,
  disableTemplateAlerts,
  promptInstallFromControl,
  fetchPushPublicKey,
};

window.cutsyNotifyExportComplete = async (meta = {}) => {
  if (typeof window === 'undefined') return;
  if (isBannerDismissedRecently()) return;
  if (document.querySelector('.pwa-install-banner')) return;

  const env = getEnv();
  const topic = normalizeTopic(meta?.source);
  const installed = isPwaInstalled();
  const hasPushApi = 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator;
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';

  const [sub, keyInfo] = await Promise.all([
    hasPushApi ? getExistingPushSubscription() : Promise.resolve(null),
    fetchPushPublicKey(),
  ]);
  if (document.querySelector('.pwa-install-banner') || isBannerDismissedRecently()) return;

  const canOfferAlerts = hasPushApi && !sub && perm !== 'denied' && keyInfo.enabled;

  // 1. In-App Browsers (Instagram, TikTok, Facebook, etc.)
  if (!installed && env.isInAppBrowser) {
    const guide = buildInstallGuideContent(env);
    renderUnifiedBanner({
      kind: 'install',
      ariaLabel: guide.title,
      title: guide.title,
      subtitle: guide.note,
      showActions: true,
      secondaryLabel: 'Not now',
      onSecondary: () => dismissBannerWithCooldown(),
    });
    return;
  }

  // 2. iOS Safari or iOS Chrome outside Home Screen PWA
  if (!installed && env.isIos && !env.isStandalone) {
    const guide = buildInstallGuideContent(env);
    renderUnifiedBanner({
      kind: 'install',
      ariaLabel: guide.title,
      title: guide.title,
      steps: guide.steps,
      note: guide.note,
      showActions: true,
      secondaryLabel: 'Not now',
      onSecondary: () => dismissBannerWithCooldown(),
    });
    return;
  }

  // 3. Standalone Installed PWA (including iOS 16.4+ Home Screen App)
  if (installed) {
    if (!canOfferAlerts) return;
    renderUnifiedBanner({
      kind: 'alerts',
      ariaLabel: 'Template Alerts',
      title: 'Export saved!',
      subtitle: 'Get alerts for new trending templates?',
      showActions: true,
      primaryLabel: 'Enable Alerts',
      secondaryLabel: 'Not now',
      onPrimary: async (_banner, btn) => {
        btn.disabled = true;
        btn.textContent = 'Enabling...';
        const res = await enableTemplateAlerts(topic);
        if (res.ok) {
          closeBanner();
        } else {
          btn.disabled = false;
          btn.textContent = res.reason === 'denied' ? 'Blocked in settings' : 'Try again';
        }
      },
      onSecondary: () => dismissBannerWithCooldown(),
    });
    return;
  }

  // 4. Desktop / Android Browser (not installed): unified card — never stack 2 banners
  if (canOfferAlerts) {
    renderUnifiedBanner({
      kind: 'alerts',
      ariaLabel: 'Export saved & Template Alerts',
      title: 'Export saved!',
      subtitle: 'Get alerts for new trending templates?',
      showActions: true,
      primaryLabel: 'Enable Alerts',
      secondaryLabel: deferredInstallPrompt ? 'Install App' : 'Not now',
      onPrimary: async (_banner, btn) => {
        btn.disabled = true;
        btn.textContent = 'Enabling...';
        const res = await enableTemplateAlerts(topic);
        if (res.ok) {
          closeBanner();
        } else {
          btn.disabled = false;
          btn.textContent = res.reason === 'denied' ? 'Blocked in settings' : 'Enable Alerts';
        }
      },
      onSecondary: deferredInstallPrompt
        ? () => void promptInstallFromControl()
        : () => dismissBannerWithCooldown(),
    });
    return;
  }

  // Fallback Install App card when already subscribed or push unavailable on server
  renderUnifiedBanner({
    kind: 'install',
    ariaLabel: 'Install keyediii App',
    title: 'Install keyediii App',
    subtitle: deferredInstallPrompt
      ? 'Add to your home screen for faster offline access.'
      : 'Save keyediii on your home screen as an app.',
    showActions: Boolean(deferredInstallPrompt),
    primaryLabel: deferredInstallPrompt ? 'Install App' : '',
    onPrimary: deferredInstallPrompt ? () => void promptInstallFromControl() : undefined,
  });
};

// Branded keyediii Dual-Card Logo Transition Loader (Home / Reels / Photos / Community / PWA)
let pageLoaderEl = null;
let pageLoaderTimer = null;
let pageLoaderDelayTimer = null;
let pendingTargetUrl = null;
let pendingOriginUrl = null;
let pendingAt = 0;
let vignetteActive = false;
let vignetteFallbackTimer = null;
let isUnloading = false;

function hasVignetteHash() {
  return window.location.hash.includes('google_vignette');
}

function clearLoaderTimers() {
  if (pageLoaderDelayTimer) {
    clearTimeout(pageLoaderDelayTimer);
    pageLoaderDelayTimer = null;
  }
  if (pageLoaderTimer) {
    clearTimeout(pageLoaderTimer);
    pageLoaderTimer = null;
  }
}

function clearVignetteFallback() {
  if (vignetteFallbackTimer) {
    clearTimeout(vignetteFallbackTimer);
    vignetteFallbackTimer = null;
  }
}

function ensurePageLoader() {
  if (pageLoaderEl && pageLoaderEl.isConnected) return pageLoaderEl;
  const el = document.createElement('div');
  el.id = 'cutsy-page-loader';
  el.className = 'cutsy-page-loader';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-label', 'Loading');
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML =
    '<div class="cutsy-brand-loader-mark" aria-hidden="true">' +
    '<span class="cutsy-loader-glow"></span>' +
    '<svg class="cutsy-brand-svg" viewBox="0 0 64 64" width="52" height="52" fill="none">' +
    '<defs>' +
    '<clipPath id="cutsyNavFrontClip"><rect x="21" y="8" width="34" height="42" rx="5"/></clipPath>' +
    '<linearGradient id="cutsyNavSweep" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0%" stop-color="#ffffff" stop-opacity="0"/>' +
    '<stop offset="48%" stop-color="#ffffff" stop-opacity="0.72"/>' +
    '<stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>' +
    '</linearGradient>' +
    '</defs>' +
    '<g class="cutsy-card-group">' +
    '<rect class="cutsy-card-back" x="12" y="15" width="34" height="42" rx="5" fill="#f6f5ef" stroke="#20241e" stroke-width="3.5" stroke-linejoin="round"/>' +
    '<g class="cutsy-card-front">' +
    '<rect x="21" y="8" width="34" height="42" rx="5" fill="#e1f49b" stroke="#20241e" stroke-width="3.5" stroke-linejoin="round"/>' +
    '<g clip-path="url(#cutsyNavFrontClip)">' +
    '<rect class="cutsy-card-shimmer" x="2" y="-4" width="22" height="72" fill="url(#cutsyNavSweep)"/>' +
    '</g>' +
    '</g>' +
    '</g>' +
    '</svg>' +
    '</div>';
  document.body.append(el);
  pageLoaderEl = el;
  return el;
}

function hideTransitionLoader() {
  clearLoaderTimers();
  if (!pageLoaderEl) return;
  pageLoaderEl.classList.remove('is-visible');
  pageLoaderEl.setAttribute('aria-hidden', 'true');
}

function showTransitionLoader() {
  if (isUnloading || document.visibilityState === 'hidden' || hasVignetteHash()) return;
  const el = ensurePageLoader();
  el.classList.add('is-visible');
  el.setAttribute('aria-hidden', 'false');
  if (pageLoaderTimer) clearTimeout(pageLoaderTimer);
  pageLoaderTimer = setTimeout(hideTransitionLoader, 4500);
}

function isTemplateTransitionUrl(url) {
  if (url.origin !== window.location.origin) return false;
  if (url.href === window.location.href) return false;
  const path = url.pathname;
  if (/^\/video\/?$/i.test(path) && url.searchParams.has('template')) return true;
  if (/^\/photo\/?$/i.test(path) && url.searchParams.has('template')) return true;
  if (/^\/t\/[^/]+/i.test(path)) return true;
  if (/^\/studio\/?$/i.test(path)) return true;
  return false;
}

function handleVignetteOrHistoryChange() {
  hideTransitionLoader();
  if (hasVignetteHash()) {
    if (pendingTargetUrl && Date.now() - pendingAt <= 4000) {
      vignetteActive = true;
      clearVignetteFallback();
    }
    return;
  }
  if (vignetteActive) {
    vignetteActive = false;
    const target = pendingTargetUrl;
    const originUrl = pendingOriginUrl;
    pendingTargetUrl = null;
    pendingOriginUrl = null;
    pendingAt = 0;
    if (target && originUrl) {
      clearVignetteFallback();
      vignetteFallbackTimer = setTimeout(() => {
        vignetteFallbackTimer = null;
        if (!isUnloading && (window.location.pathname + window.location.search) === originUrl) {
          window.location.assign(target);
        }
      }, 450);
    }
  }
}

document.addEventListener('click', event => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const target = event.target instanceof Element ? event.target.closest('a[href]') : null;
  if (!target) return;
  if (target.hasAttribute('download')) return;
  const targetAttr = (target.getAttribute('target') || '').trim().toLowerCase();
  if (targetAttr && targetAttr !== '_self') return;
  const rawHref = target.getAttribute('href') || '';
  if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return;
  let parsed;
  try {
    parsed = new URL(target.href, window.location.href);
  } catch {
    return;
  }
  if (!isTemplateTransitionUrl(parsed)) return;
  clearVignetteFallback();
  clearLoaderTimers();
  vignetteActive = false;
  pendingTargetUrl = parsed.href;
  pendingOriginUrl = window.location.pathname + window.location.search;
  const capturedAt = Date.now();
  pendingAt = capturedAt;
  pageLoaderDelayTimer = setTimeout(() => {
    pageLoaderDelayTimer = null;
    if (pendingAt !== capturedAt) return;
    if (event.defaultPrevented || isUnloading || vignetteActive || document.visibilityState === 'hidden' || hasVignetteHash()) {
      return;
    }
    showTransitionLoader();
  }, 220);
}, true);

window.addEventListener('hashchange', handleVignetteOrHistoryChange);
window.addEventListener('popstate', handleVignetteOrHistoryChange);
window.addEventListener('beforeunload', () => {
  clearVignetteFallback();
});
window.addEventListener('pagehide', () => {
  isUnloading = true;
  if (pageLoaderDelayTimer) {
    clearTimeout(pageLoaderDelayTimer);
    pageLoaderDelayTimer = null;
  }
  clearVignetteFallback();
});
window.addEventListener('pageshow', () => {
  isUnloading = false;
  vignetteActive = false;
  pendingTargetUrl = null;
  pendingOriginUrl = null;
  pendingAt = 0;
  clearVignetteFallback();
  hideTransitionLoader();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') hideTransitionLoader();
});

window.cutsyShowLoader = showTransitionLoader;
window.cutsyHideLoader = hideTransitionLoader;
