/* Loads the requested keyediii page fragment, styles and ES modules. */
(function () {
  var BASE = window.__CUTSY_BASE__;
  var route = window.__cutsyMapRoute(location.pathname, location.search, location.hash);
  var pageKey = route.page || 'home';
  var loadToken = window.__cutsyLoadToken;
  function isCurrent() { return !loadToken || loadToken === window.__cutsyLoadToken; }
  if (!/^[a-z0-9/_-]+$/i.test(pageKey)) pageKey = 'home';

  var PAGES = {
    home: { css: ['site-header.css', 'studio.css', 'feed.css'], modules: ['library.js', 'modules/collage/feed.js'] },
    studio: { css: ['site-header.css', 'feed.css', 'collage.css'], modules: ['modules/collage/app.js'] },
    video: { css: ['site-header.css', 'studio.css', 'feed.css', 'style.css'], modules: ['modules/components/studio.js', 'modules/components/header-auth.js'] },
    planner: { css: ['site-header.css', 'feed.css', 'collage.css'], modules: ['modules/collage/app.js'] }
  };
  var cfg = PAGES[pageKey] || { css: ['site-header.css', 'studio.css', 'feed.css'], modules: ['modules/collage/feed.js'] };

  var root = document.getElementById('cutsy-root');
  if (!root) return;
  document.title = 'keyediii — Free Instagram Story Collage & Reel Templates';

  // Styles
  var oldCss = Array.prototype.slice.call(document.querySelectorAll('link[data-cutsy-page-css]'));
  var pendingCss = [];
  cfg.css.forEach(function (f) {
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.setAttribute('data-cutsy-page-css', '1');
    link.href = BASE + f;
    pendingCss.push(new Promise(function (resolve) {
      var done = false;
      function finish() { if (!done) { done = true; resolve(); } }
      link.addEventListener('load', finish);
      link.addEventListener('error', finish);
      setTimeout(finish, 1200);
    }));
    document.head.appendChild(link);
  });

  function hideLoading() { if (isCurrent() && window.__cutsyHideLoading) window.__cutsyHideLoading(); }

  // Keep the veil up until React replaces the static SSR loading skeleton.
  function waitForContent() {
    return new Promise(function (resolve) {
      var start = Date.now();
      function check() {
        if (!isCurrent()) return resolve();
        if (!document.querySelector('#cutsy-root .cutsy-loader-card')) return resolve();
        if (Date.now() - start > 3000) return resolve();
        setTimeout(check, 40);
      }
      check();
    });
  }

  // Fallback for unknown static pages / direct profile & share links
  function fallbackMarkup(kind) {
    var title = kind === 'profile' ? '@' + (route.user || 'you') : 'Shared template';
    return '<main class="library" style="padding-block:48px"><h1 style="font:500 40px/1.1 Georgia,serif;margin:0 0 12px">' + title.replace(/[<>&]/g, '') + '</h1>' +
      '<p style="color:var(--muted)">This page lives locally in your browser. Open the Collage Studio or browse templates to start creating.</p>' +
      '<p><a class="create-blank-btn" href="' + window.__cutsyRewriteHref('/studio') + '">Open Collage Studio</a></p></main>';
  }

  Promise.all([
    fetch(BASE + 'pages/' + pageKey + '.html').then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }),
    Promise.all(pendingCss)
  ])
    .then(function (result) {
      if (!isCurrent()) return;
      var html = result[0];
      oldCss.forEach(function (l) { l.remove(); });
      root.innerHTML = html;
      // Re-execute inline scripts from the fragment (innerHTML does not run them)
      var scripts = Array.prototype.slice.call(root.querySelectorAll('script'));
      scripts.forEach(function (old) {
        if (old.type && old.type !== 'text/javascript' && old.type !== 'module') return;
        var s = document.createElement('script');
        if (old.type) s.type = old.type;
        if (old.src) s.src = old.src;
        else s.textContent = old.textContent.replace(/\/library-tools\.js/g, BASE + 'library-tools.js');
        old.parentNode.replaceChild(s, old);
      });
      // Share button on video page
      var shareBtn = document.getElementById('studio-share-btn');
      if (shareBtn) shareBtn.addEventListener('click', function () {
        var tpl = new URLSearchParams(location.search).get('template') || '';
        var url = location.origin + location.pathname + '?page=video' + (tpl ? '&template=' + encodeURIComponent(tpl) : '');
        if (navigator.share) navigator.share({ title: document.title, url: url }).catch(function () {});
        else if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { shareBtn.querySelector('span').textContent = 'Copied!'; setTimeout(function () { shareBtn.querySelector('span').textContent = 'Share'; }, 1500); });
      });
      // Load page modules sequentially (nonce busts module cache on in-page reloads)
      var nonce = window.__cutsyLoaderNonce ? ('?r=' + window.__cutsyLoaderNonce) : '';
      return cfg.modules.reduce(function (p, m) {
        return p.then(function () { return isCurrent() ? import(BASE + m + nonce) : null; });
      }, Promise.resolve());
    })
    .then(waitForContent)
    .then(hideLoading)
    .catch(function (err) {
      if (!isCurrent()) return;
      console.warn('[keyediii] page load:', pageKey, err);
      root.innerHTML = fallbackMarkup(pageKey);
      hideLoading();
    });
})();
