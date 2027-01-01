/* Local keyediii navigation drawer + profile pill fallback. */
(function () {
  var header = document.querySelector('.site-header');
  if (!header) return;
  var trigger = header.querySelector('.site-menu-toggle');
  if (!trigger) {
    trigger = document.createElement('button');
    trigger.className = 'site-menu-toggle';
    trigger.type = 'button';
    trigger.setAttribute('aria-label', 'Open menu');
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.innerHTML = '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14"/></svg>';
    header.prepend(trigger);
  }
  var chevron = '<svg class="drawer-group-chevron" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>';
  var drawer = document.createElement('dialog');
  drawer.className = 'site-menu-drawer';
  drawer.setAttribute('aria-label', 'keyediii menu');
  drawer.innerHTML =
    '<div class="menu-heading"><strong>keyediii</strong><button type="button" aria-label="Close menu">Close</button></div>' +
    '<nav class="drawer-primary-nav" aria-label="Explore keyediii"><a href="/#templates">Reel templates</a><a href="/?tab=photos#templates">Photo templates</a><a href="/studio">Collage studio</a><a href="/planner">IG Feed Planner</a><a href="/?tab=photos&cat=Community#templates">Community</a></nav>' +
    '<details class="drawer-group"><summary class="drawer-group-summary"><span>Help &amp; Info</span>' + chevron + '</summary>' +
    '<nav class="drawer-group-links" aria-label="Information"><a href="/about">About keyediii</a><a href="/help">Help &amp; FAQs</a><a href="/creator-guide">Creator guide</a></nav></details>' +
    '<details class="drawer-group"><summary class="drawer-group-summary"><span>Legal</span>' + chevron + '</summary>' +
    '<nav class="drawer-group-links" aria-label="Legal"><a href="/privacy">Privacy Policy</a><a href="/terms">Terms of Service</a><a href="/cookies">Cookie Policy</a><a href="/dmca">DMCA &amp; Copyright</a><a href="/community-guidelines">Community Guidelines</a></nav></details>' +
    '<div class="menu-pwa-controls"><button type="button" class="menu-pwa-btn" id="menu-install-app-btn"><span><strong>Install keyediii App</strong><small>Add to Home Screen for quick launch</small></span></button></div>';
  document.body.appendChild(drawer);
  trigger.onclick = function () { drawer.showModal(); };
  drawer.querySelector('.menu-heading button').onclick = function () { drawer.close(); };
  drawer.addEventListener('click', function (ev) {
    if (ev.target === drawer || ev.target.closest('a')) drawer.close();
  });
  var installBtn = drawer.querySelector('#menu-install-app-btn');
  if (installBtn) installBtn.onclick = function () {
    drawer.close();
    if (window.__cutsyDeferredInstall) {
      window.__cutsyDeferredInstall.prompt().catch(function () {});
      window.__cutsyDeferredInstall = null;
    }
  };
  var slot = document.getElementById('nav-profile-slot');
  if (slot) slot.addEventListener('click', function (ev) {
    if (ev.target.closest('button.header-signin-pill')) window.__cutsyNavigate('/studio');
  });
})();
