/* keyediii local/free edition bootstrap: assets, local API shim, navigation. */
(function () {
  var BASE = new URL('src/cutsy/', document.baseURI).href;
  window.__CUTSY_BASE__ = BASE;
  window.__CUTSY_MODS__ = BASE + 'modules/';
  window.__CUTSY_LOCAL__ = true;
  var baseEl = document.querySelector('base');
  if (baseEl) baseEl.target = '_self';
  document.title = 'keyediii — Free Instagram Story Collage & Reel Templates';

  // Restore original favicon, PWA manifest and iOS splash icons locally.
  function headLink(rel, href, extra) {
    var l = document.createElement('link');
    l.rel = rel;
    l.href = BASE + href;
    if (extra) Object.keys(extra).forEach(function (k) { l.setAttribute(k, extra[k]); });
    document.head.appendChild(l);
  }
  headLink('icon', 'favicon.ico', { sizes: 'any' });
  headLink('icon', 'icons/icon-48.png', { type: 'image/png', sizes: '48x48' });
  headLink('icon', 'icons/icon-96.png', { type: 'image/png', sizes: '96x96' });
  headLink('icon', 'favicon.svg', { type: 'image/svg+xml' });
  headLink('apple-touch-icon', 'icons/icon-192.png', { sizes: '180x180' });
  headLink('manifest', 'manifest.webmanifest');
  [
    ['apple-splash-750x1334.png', 375, 667, 2], ['apple-splash-1125x2436.png', 375, 812, 3],
    ['apple-splash-1170x2532.png', 390, 844, 3], ['apple-splash-1179x2556.png', 393, 852, 3],
    ['apple-splash-828x1792.png', 414, 896, 2], ['apple-splash-1242x2688.png', 414, 896, 3],
    ['apple-splash-1284x2778.png', 428, 926, 3], ['apple-splash-1290x2796.png', 430, 932, 3],
    ['apple-splash-1206x2622.png', 402, 874, 3], ['apple-splash-1320x2868.png', 440, 956, 3]
  ].forEach(function (s) {
    headLink('apple-touch-startup-image', 'splash/' + s[0], {
      media: 'screen and (device-width: ' + s[1] + 'px) and (device-height: ' + s[2] + 'px) and (-webkit-device-pixel-ratio: ' + s[3] + ') and (orientation: portrait)'
    });
  });

  // ---------- local storage helpers ----------
  var LS_FEAT = 'cutsy_local_featured_v1';
  var LS_STICKERS = 'cutsy_stickers_catalog_v1';
  var FEATURED_SEED = null;
  var STICKERS_SEED = null;

  function readJSON(key, fallback) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
    catch (e) { return fallback; }
  }
  function writeJSON(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }
  function json(status, obj) {
    return new Response(JSON.stringify(obj), { status: status, headers: { 'content-type': 'application/json' } });
  }

  // ---------- local API shim ----------
  var nativeFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var urlStr = typeof input === 'string' ? input : (input && input.url) || String(input);
    var u;
    try { u = new URL(urlStr, location.href); } catch (e) { return nativeFetch(input, init); }
    var p = u.pathname;
    if (p.indexOf('/api/') !== 0 && p !== '/api') return nativeFetch(input, init);
    var ep = p.replace(/^\/api/, '');
    var method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    // Health returns unavailable on purpose so the app enables its full built-in
    // local/offline community database, profiles, bookmarks and publishing.
    if (ep === '/health') return Promise.resolve(json(503, { ok: false, local: true }));

    if (ep === '/auth/me') {
      var session = readJSON('stillbook_demo_session_id_v1', null);
      var profiles = readJSON('stillbook_demo_profiles_v1', []);
      var profile = session && profiles.find(function (x) { return x.id === session; });
      return Promise.resolve(json(200, { profile: profile || null }));
    }
    if (ep === '/featured' || ep === '/featured/toggle') {
      if (!FEATURED_SEED) FEATURED_SEED = nativeFetch(BASE + 'featured.json').then(function (r) { return r.json(); }).catch(function () { return { overrides: {}, photoFeatured: [], videoFeatured: [] }; });
      return FEATURED_SEED.then(function (seed) {
        var overrides = Object.assign({}, seed.overrides || {}, readJSON(LS_FEAT, {}));
        if (method === 'POST') {
          var body = {};
          try { body = JSON.parse((init && init.body) || '{}'); } catch (e) {}
          if (body.templateId) {
            overrides[body.templateId] = !!body.isFeatured;
            writeJSON(LS_FEAT, overrides);
          }
        }
        return json(200, Object.assign({}, seed, { overrides: overrides }));
      });
    }
    if (ep === '/stickers/index') {
      if (!STICKERS_SEED) STICKERS_SEED = nativeFetch(BASE + 'stickers-catalog.json').then(function (r) { return r.json(); }).catch(function () { return { categories: [], items: [], totalStickers: 0 }; });
      return STICKERS_SEED.then(function (cat) {
        return json(200, {
          version: 2,
          updatedAt: new Date().toISOString(),
          manifestHash: 'local',
          totalStickers: cat.totalStickers || (cat.items || []).length,
          categories: cat.categories || [],
          blockedIds: [],
          cdnBase: BASE.replace(/\/$/, ''),
          token: 'local-free'
        });
      });
    }
    if (ep === '/stickers/items') {
      if (!STICKERS_SEED) STICKERS_SEED = nativeFetch(BASE + 'stickers-catalog.json').then(function (r) { return r.json(); }).catch(function () { return { categories: [], items: [], totalStickers: 0 }; });
      return STICKERS_SEED.then(function (cat) {
        var catId = u.searchParams.get('cat') || '';
        var q = (u.searchParams.get('q') || '').toLowerCase();
        var offset = Math.max(0, parseInt(u.searchParams.get('offset') || '0', 10) || 0);
        var limit = Math.max(1, Math.min(200, parseInt(u.searchParams.get('limit') || '60', 10) || 60));
        var items = (cat.items || []).filter(function (it) {
          if (catId && it[0].split('-')[0] !== catId) return false;
          if (q && (String(it[1]) + ' ' + String(it[0])).toLowerCase().indexOf(q) < 0) return false;
          return true;
        });
        var slice = items.slice(offset, offset + limit);
        return json(200, { cdnBase: '', total: items.length, hasMore: offset + slice.length < items.length, items: slice });
      });
    }
    if (ep === '/cutout') return Promise.resolve(json(404, { error: 'Use local AI cutout' }));
    if (ep === '/push/public-key') return Promise.resolve(json(200, { enabled: false, publicKey: null }));
    if (ep === '/client-error' || ep === '/push/unsubscribe') return Promise.resolve(json(200, { ok: true }));
    if (ep === '/push/subscribe') return Promise.resolve(json(503, { ok: false }));
    // Everything else falls back to the app's built-in local data & blob downloads.
    return Promise.resolve(json(503, { ok: false, local: true }));
  };

  // Keep beacon errors local.
  if (navigator.sendBeacon) {
    var origBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url, data) {
      if (String(url).indexOf('/api/') === 0) return true;
      return origBeacon(url, data);
    };
  }

  // ---------- route mapping ----------
  var VEIL_CSS = '#cutsy-nav-veil{position:fixed;inset:0;z-index:9999;background:#f8f7f3;display:flex;align-items:center;justify-content:center;transition:opacity .12s ease}' +
    '#cutsy-nav-veil[hidden]{display:none!important}' +
    '.cutsy-nav-spinner{width:26px;height:26px;border-radius:50%;border:3px solid rgba(28,59,46,.14);border-top-color:#1c3b2e;animation:cutsySpin .7s linear infinite}' +
    '@keyframes cutsySpin{to{transform:rotate(360deg)}}';
  var veilStyle = document.createElement('style');
  veilStyle.setAttribute('data-cutsy-nav-style', '1');
  veilStyle.textContent = VEIL_CSS;
  document.head.appendChild(veilStyle);

  function showVeil() {
    var veil = document.getElementById('cutsy-nav-veil');
    if (!veil) {
      veil = document.createElement('div');
      veil.id = 'cutsy-nav-veil';
      veil.innerHTML = '<div class="cutsy-nav-spinner" aria-hidden="true"></div>';
      document.body.appendChild(veil);
    }
    veil.hidden = false;
  }
  function hideVeil() {
    var veil = document.getElementById('cutsy-nav-veil');
    if (veil) veil.hidden = true;
  }
  window.__cutsyShowLoading = showVeil;
  window.__cutsyHideLoading = hideVeil;
  showVeil();
  setTimeout(hideVeil, 8000);

  var STATIC_PAGES = {};
  [
    'about', 'help', 'creator-guide', 'privacy', 'terms', 'cookies', 'dmca', 'community-guidelines',
    'planner', 'tools/photo-cutout', 'tools/instagram-story-collage-maker', 'tools/music-story-card-maker',
    'tools/photo-booth-strip-maker', 'tools/polaroid-story-maker', 'tools/ig-carousel-scrapbook',
    'tools/y2k-digicam-story-editor', 'tools/receipt-story-widget-maker',
    'templates/scrapbook-instagram-story', 'templates/music-card-story', 'templates/photo-booth-strip',
    'templates/y2k-collage-story', 'templates/ootd-story-templates', 'templates/photo-dump-story'
  ].forEach(function (k) { STATIC_PAGES[k] = true; });

  function mapRoute(pathname, search, hash) {
    var path = (pathname || '/').replace(/\/+$/, '') || '/';
    var params = new URLSearchParams(search || '');
    var page = params.get('page');
    if (page) return { page: page, params: params, hash: hash || '' };
    if (path === '/' || path === '/index.html') return { page: 'home', params: params, hash: hash || '' };
    if (path === '/studio') return { page: 'studio', params: params, hash: hash || '' };
    if (path === '/video' || path === '/photo') return { page: 'video', params: params, hash: hash || '' };
    if (path === '/planner') return { page: 'planner', params: params, hash: hash || '' };
    if (path.charAt(0) === '/' && STATIC_PAGES[path.slice(1)]) return { page: path.slice(1), params: params, hash: hash || '' };
    if (page === 'share' || /^\/t\//.test(path)) {
      var slug = params.get('share') || params.get('slug') || (path.match(/^\/t\/([^/]+)/) || [])[1] || '';
      params.set('share', slug);
      return { page: 'studio', params: params, hash: hash || '' };
    }
    if (page === 'profile' || /^\/@/.test(path)) {
      var user = (path.match(/^\/@([^/]+)/) || [])[1] || params.get('profile') || '';
      params.set('profile', decodeURIComponent(user).replace(/^@/, ''));
      return { page: 'studio', params: params, hash: hash || '' };
    }
    return { page: 'home', params: params, hash: hash || '' };
  }

  function rewriteHref(href) {
    try {
      if (/^(https?:|mailto:|tel:|data:|blob:|javascript:)/i.test(href)) return href;
      if (href.charAt(0) !== '/') return href;
      var u = new URL(href, 'https://cutsy.local/');
      if (u.host !== 'cutsy.local') return href;
      var path = u.pathname.replace(/\/+$/, '') || '/';
      var q = new URLSearchParams(u.search);
      var shareMatch = path.match(/^\/t\/([^/]+)/);
      var profileMatch = path.match(/^\/@([^/]+)/);
      if (shareMatch) { q.set('page', 'studio'); q.set('share', decodeURIComponent(shareMatch[1])); }
      else if (profileMatch) { q.set('page', 'studio'); q.set('profile', decodeURIComponent(profileMatch[1])); }
      else q.set('page', path === '/' || path === '/index.html' ? 'home' : path.replace(/^\//, ''));
      var baseDir = window.generatorName ? location.pathname : '/';
      return location.origin + baseDir + '?' + q.toString() + u.hash;
    } catch (e) { return href; }
  }

  function reloadPage() {
    window.__cutsyLoaderNonce = (window.__cutsyLoaderNonce || 0) + 1;
    window.__cutsyLoadToken = (window.__cutsyLoadToken || 0) + 1;
    showVeil();
    var s = document.createElement('script');
    s.src = BASE + 'app-loader.js?r=' + window.__cutsyLoaderNonce;
    document.body.appendChild(s);
    setTimeout(function () {
      var hash = location.hash ? location.hash.slice(1) : '';
      var el = hash && document.getElementById(hash);
      if (el) el.scrollIntoView();
      else window.scrollTo(0, 0);
    }, 120);
  }
  window.__cutsyReloadPage = reloadPage;

  window.__cutsyNavigate = function (href) {
    var mapped = rewriteHref(href);
    try {
      var u = new URL(mapped, location.href);
      if (u.origin !== location.origin) { location.href = mapped; return; }
      var next = u.pathname + u.search + u.hash;
      if (next !== location.pathname + location.search + location.hash) history.pushState({}, '', next);
    } catch (e) {}
    reloadPage();
  };

  window.addEventListener('popstate', function () { reloadPage(); });

  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target instanceof Element ? e.target.closest('a[href]') : null;
    if (!a || a.hasAttribute('download')) return;
    if ((a.getAttribute('target') || '').toLowerCase() === '_blank') return;
    var raw = a.getAttribute('href') || '';
    if (!raw || raw.charAt(0) === '#') return;
    var mapped = rewriteHref(raw);
    if (mapped !== raw) {
      a.setAttribute('href', mapped);
      e.preventDefault();
      window.__cutsyNavigate(mapped);
      return;
    }
    // external / other links unchanged
  }, true);

  window.addEventListener('load', function () {
    if (location.hash) {
      var el = document.getElementById(location.hash.slice(1));
      if (el) setTimeout(function () { el.scrollIntoView(); }, 100);
    }
  });

  // Static-host 404 fallback: /404.html?route=<path> -> proper ?page=... URL
  var routeFrom404 = new URLSearchParams(location.search).get('route');
  if (routeFrom404) {
    var mapped404 = mapRoute('/' + routeFrom404.replace(/^\/+/, ''), '', '');
    var q404 = new URLSearchParams(location.search);
    q404.delete('route');
    q404.set('page', mapped404.page);
    history.replaceState({}, '', location.pathname + '?' + q404.toString() + location.hash);
  }

  window.__cutsyMapRoute = mapRoute;
  window.__cutsyRewriteHref = rewriteHref;
})();
