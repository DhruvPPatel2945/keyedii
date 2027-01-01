import { loadTemplates } from './templates.js';
import { SHARE_ICON_SVG, searchTemplates, shareTemplate } from './library-tools.js';

const cards = document.querySelector('#cards');
const filtersEl = document.querySelector('#filters');
const REEL_FEATURE_LS_KEY = 'cutsy_reel_featured_v1';

function readLocalReelFeatured() {
  try {
    const raw = localStorage.getItem(REEL_FEATURE_LS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalReelFeatured(ids) {
  try {
    localStorage.setItem(REEL_FEATURE_LS_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota
  }
}

let featuredOrder = readLocalReelFeatured();
let isAdminUser = false;
let baseVideoTemplates = [];
let videoTemplates = [];

function sortVideoTemplates() {
  const rank = new Map(featuredOrder.map((id, i) => [id, i]));
  return [...baseVideoTemplates].sort((a, b) => {
    const ra = rank.has(a.id) ? rank.get(a.id) : 9999;
    const rb = rank.has(b.id) ? rank.get(b.id) : 9999;
    if (ra !== rb) return ra - rb;
    return 0;
  });
}

const params = new URLSearchParams(window.location.search);
const initialTab = params.get('tab') === 'photos' ? 'photos' : 'reels';
const initialCat = params.get('cat') || 'All';
let activeTab = initialTab;
let searchQuery = '';
// Search swaps cards out of the DOM; keeping the nodes avoids reloading their images when they come back.
const cardNodes = new Map();

const sections = [
  {
    id: 'reels',
    deskLabel: 'Reel Templates',
    mobLabel: 'Reels',
    count: 12,
    icon: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="1.75" y="3" width="12.5" height="10" rx="2.2"/><path d="M6.75 6.2 10.2 8l-3.45 1.8z" fill="currentColor" stroke="none"/></svg>',
  },
  {
    id: 'photos',
    deskLabel: 'Photo Templates',
    mobLabel: 'Photos',
    count: 16,
    icon: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="2.2"/><circle cx="5.75" cy="6.25" r="1.1" fill="currentColor" stroke="none"/><path d="M3.2 11.6 6.4 8.7l2.2 2 1.8-1.5 2.4 2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  },
];

// Count SSG pre-rendered cards already in #cards (either already bucketed into columns or direct children)
const PAGE_SIZE = 12;
const getMasonryColCount = () => (window.innerWidth <= 760 ? 2 : 3);
const getCardWeight = cardEl => (parseFloat(cardEl.dataset.aspectRatio || '1.778') || 1.778) + 0.28;

let columnEls = [...cards.querySelectorAll(':scope > .video-masonry-col')];
let columnHeights = columnEls.map(col =>
  [...col.querySelectorAll(':scope > .card[data-template-id]')].reduce((acc, el) => acc + getCardWeight(el), 0)
);
let activeColCount = columnEls.length || getMasonryColCount();

function collectCardsInRenderOrder() {
  const all = [...cards.querySelectorAll('.card[data-template-id]')];
  return all.sort((a, b) => {
    const ia = Number(a.dataset.renderIdx ?? a.dataset.ssgIdx ?? 9999);
    const ib = Number(b.dataset.renderIdx ?? b.dataset.ssgIdx ?? 9999);
    return ia - ib;
  });
}

function distributeCardsIntoColumns(orderedCards, targetCols) {
  columnEls = Array.from({ length: targetCols }, () => {
    const col = document.createElement('div');
    col.className = 'video-masonry-col';
    return col;
  });
  columnHeights = new Array(targetCols).fill(0);
  for (let i = 0; i < orderedCards.length; i++) {
    const card = orderedCards[i];
    card.dataset.renderIdx = String(i);
    let shortest = 0;
    for (let k = 1; k < targetCols; k++) {
      if (columnHeights[k] < columnHeights[shortest]) shortest = k;
    }
    columnEls[shortest].append(card);
    columnHeights[shortest] += getCardWeight(card);
  }
  activeColCount = targetCols;
  cards.replaceChildren(...columnEls);
}

function ensureMasonryColumns(forceRebuild = false) {
  const targetCols = getMasonryColCount();
  if (!forceRebuild && columnEls.length === targetCols) return;
  const ordered = collectCardsInRenderOrder();
  cards.querySelector('.cutsy-cards-loader')?.remove();
  distributeCardsIntoColumns(ordered, targetCols);
}

function appendCardToShortestColumn(card, orderIdx) {
  ensureMasonryColumns(false);
  card.dataset.renderIdx = String(orderIdx);
  let shortest = 0;
  for (let k = 1; k < columnHeights.length; k++) {
    if (columnHeights[k] < columnHeights[shortest]) shortest = k;
  }
  columnEls[shortest].append(card);
  columnHeights[shortest] += getCardWeight(card);
}

const initialSsgCards = collectCardsInRenderOrder();
initialSsgCards.forEach((c, i) => {
  if (!c.dataset.renderIdx) c.dataset.renderIdx = String(i);
});
let visibleVideos = initialSsgCards.length;

const loadMore = document.createElement('button');
loadMore.type = 'button';
loadMore.textContent = 'Load more templates';
loadMore.hidden = true;
cards.after(loadMore);

function updateLoadMoreVisibility() {
  loadMore.hidden = Boolean(searchQuery) || activeTab === 'photos' || !videoTemplates.length || visibleVideos >= videoTemplates.length;
}

function syncCardOverlays(card, templateId) {
  const media = card.querySelector('.card-media') || card.querySelector('.art');
  if (!media) return;

  const isFeat = featuredOrder.includes(templateId);
  let fBadge = media.querySelector('.reel-featured-badge');
  if (isFeat && !fBadge) {
    fBadge = document.createElement('span');
    fBadge.className = 'reel-featured-badge';
    fBadge.textContent = 'Featured';
    media.append(fBadge);
  } else if (!isFeat && fBadge) {
    fBadge.remove();
  }

  if (!media.querySelector('.reel-share-btn')) {
    const title = card.querySelector('.card-title-link')?.textContent || 'Reel template';
    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.className = 'reel-share-btn';
    shareBtn.title = 'Share template';
    shareBtn.setAttribute('aria-label', 'Share ' + title);
    shareBtn.innerHTML = SHARE_ICON_SVG;
    shareBtn.onclick = () =>
      void shareTemplate({ title: title + ' · keyediii', path: '/video?template=' + encodeURIComponent(templateId) });
    media.append(shareBtn);
  }

  let starBtn = media.querySelector('.reel-admin-feature-btn');
  if (isAdminUser) {
    if (!starBtn) {
      starBtn = document.createElement('button');
      starBtn.type = 'button';
      media.append(starBtn);
    }
    starBtn.className = 'reel-admin-feature-btn' + (isFeat ? ' is-featured' : '');
    starBtn.setAttribute('aria-label', isFeat ? 'Unfeature template' : 'Feature template on top');
    starBtn.setAttribute('aria-pressed', String(isFeat));
    starBtn.title = isFeat ? 'Unfeature template' : 'Feature on top';
    starBtn.innerHTML =
      '<svg width="14" height="14" viewBox="0 0 16 16" fill="' +
      (isFeat ? 'currentColor' : 'none') +
      '" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="m8 2.1 1.75 3.6 3.95.55-2.85 2.75.7 3.95L8 11.1l-3.55 1.85.7-3.95L2.3 6.25l3.95-.55L8 2.1Z"/></svg>';
    starBtn.onclick = async e => {
      e.preventDefault();
      e.stopPropagation();
      const nextFeat = !featuredOrder.includes(templateId);
      featuredOrder = nextFeat
        ? [templateId, ...featuredOrder.filter(x => x !== templateId)]
        : featuredOrder.filter(x => x !== templateId);
      writeLocalReelFeatured(featuredOrder);
      videoTemplates = sortVideoTemplates();
      rerenderAllVideos();
      try {
        await fetch('/api/featured/toggle', {
          method: 'POST',
          credentials: 'include',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ templateId, kind: 'video', isFeatured: nextFeat }),
        });
      } catch {
        // Offline local preview keeps featuredOrder in localStorage
      }
    };
  } else if (starBtn) {
    starBtn.remove();
  }
}

function buildVideoCard(item, cardIndex) {
  const href = '/video?template=' + encodeURIComponent(item.id);
  const card = document.createElement('article');
  card.className = 'card';
  card.dataset.templateId = item.id;
  const pw = Number(item.previewWidth) || 360;
  const ph = Number(item.previewHeight) || 640;
  card.dataset.aspectRatio = (ph / Math.max(1, pw)).toFixed(4);
  const media = document.createElement('div');
  media.className = 'card-media';
  const artLink = document.createElement('a');
  artLink.className = 'card-art-link';
  artLink.href = href;
  artLink.setAttribute('aria-label', item.name);
  const art = document.createElement('div');
  art.className = 'art ' + item.id;
  art.dataset.template = item.id;
  art.style.aspectRatio = item.previewAspect || `${pw} / ${ph}`;
  const artwork = {
    'year-recap': ['src/cutsy/samples/16.jpg', 'src/cutsy/samples/15.jpg', 'src/cutsy/samples/2.jpg'],
    film: ['src/cutsy/samples/17.jpg', 'src/cutsy/samples/2.jpg', 'src/cutsy/samples/15.jpg'],
    siargao: ['src/cutsy/media/palms.webp', 'src/cutsy/media/tide.webp'],
  };
  const firstCover = item.covers?.[0];
  const hasSingleCover = Boolean(firstCover && /^(?:\/media\/covers\/|https?:\/\/)/i.test(firstCover));
  if (hasSingleCover) {
    const poster = new Image();
    poster.className = 'template-poster';
    poster.width = pw;
    poster.height = ph;
    poster.src = firstCover;
    poster.alt = '';
    if (cardIndex < 2) poster.setAttribute('fetchpriority', 'high');
    else poster.loading = 'lazy';
    poster.decoding = 'async';
    art.classList.add('rendered-template');
    art.append(poster);
  } else {
    for (const url of artwork[item.id] ?? item.covers ?? item.images.map(id => 'src/cutsy/samples/' + id + '.jpg')) {
      const img = new Image();
      img.src = url;
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      art.append(img);
    }
  }
  artLink.append(art);
  const kind = document.createElement('a');
  kind.className = 'kind';
  kind.href = href;
  kind.textContent = 'Use template';
  kind.insertAdjacentHTML('beforeend', '<svg class="action-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4"/></svg>');
  media.append(artLink, kind);
  const title = document.createElement('h3');
  const titleLink = document.createElement('a');
  titleLink.className = 'card-title-link';
  titleLink.href = href;
  titleLink.textContent = item.name;
  title.append(titleLink);
  const detail = document.createElement('small');
  detail.textContent = item.detail;
  card.append(media, title, detail);
  syncCardOverlays(card, item.id);
  return card;
}

function renderSearchResults() {
  for (const el of collectCardsInRenderOrder()) cardNodes.set(el.dataset.templateId, el);
  const results = searchTemplates(videoTemplates, searchQuery, t => ({ name: t.name, tags: t.tags, text: t.tagline }));
  const nodes = results.map((item, idx) => {
    if (!cardNodes.has(item.id)) cardNodes.set(item.id, buildVideoCard(item, idx));
    const node = cardNodes.get(item.id);
    syncCardOverlays(node, item.id);
    return node;
  });
  distributeCardsIntoColumns(nodes, getMasonryColCount());
  if (!nodes.length) {
    const empty = document.createElement('div');
    empty.className = 'cutsy-empty-state';
    empty.setAttribute('role', 'status');
    const msg = document.createElement('p');
    msg.textContent = `No reels found for “${searchQuery}”`;
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.textContent = 'Show all reels';
    clear.onclick = () => closeSearch();
    empty.append(msg, clear);
    cards.replaceChildren(empty);
  }
  updateLoadMoreVisibility();
}

function renderVideoCards() {
  if (!videoTemplates.length || searchQuery) return;
  cards.querySelector('.cutsy-cards-loader')?.remove();
  ensureMasonryColumns(false);
  const startIdx = visibleVideos;
  const nextVideos = videoTemplates.slice(startIdx, startIdx + PAGE_SIZE);
  for (let i = 0; i < nextVideos.length; i++) {
    appendCardToShortestColumn(buildVideoCard(nextVideos[i], startIdx + i), startIdx + i);
  }
  visibleVideos += nextVideos.length;
  updateLoadMoreVisibility();
}

function rerenderAllVideos() {
  if (!videoTemplates.length) return;
  if (searchQuery) {
    renderSearchResults();
    return;
  }
  const prevCount = Math.max(visibleVideos, PAGE_SIZE);
  const existingById = new Map(cardNodes);
  for (const el of collectCardsInRenderOrder()) existingById.set(el.dataset.templateId, el);
  const targetItems = videoTemplates.slice(0, prevCount);
  cards.querySelector('.cutsy-cards-loader')?.remove();

  // Reuse existing DOM nodes in sorted order inside shortest columns to avoid image reload
  const nextNodes = targetItems.map((item, idx) => {
    const node = existingById.get(item.id) || buildVideoCard(item, idx);
    if (existingById.has(item.id)) syncCardOverlays(node, item.id);
    return node;
  });
  distributeCardsIntoColumns(nextNodes, getMasonryColCount());
  visibleVideos = nextNodes.length;
  updateLoadMoreVisibility();
}

function hydrateOrSyncVideos() {
  if (searchQuery && videoTemplates.length) {
    renderSearchResults();
    return;
  }
  const existingCards = collectCardsInRenderOrder();
  if (!existingCards.length) {
    cards.querySelector('.cutsy-cards-loader')?.remove();
    const targetCount = Math.max(history.state?.visibleVideos || 0, PAGE_SIZE);
    while (visibleVideos < targetCount && visibleVideos < videoTemplates.length) {
      renderVideoCards();
    }
    return;
  }

  ensureMasonryColumns(false);
  const currentIds = existingCards.map(el => el.dataset.templateId);
  const expectedSlice = videoTemplates.slice(0, existingCards.length).map(t => t.id);
  const orderMatches =
    currentIds.length === expectedSlice.length && currentIds.every((id, i) => id === expectedSlice[i]);

  if (orderMatches) {
    for (const card of existingCards) {
      syncCardOverlays(card, card.dataset.templateId);
    }
    const extraTarget = history.state?.visibleVideos || 0;
    while (visibleVideos < extraTarget && visibleVideos < videoTemplates.length) {
      renderVideoCards();
    }
    updateLoadMoreVisibility();
  } else {
    rerenderAllVideos();
  }
}

window.addEventListener(
  'resize',
  () => {
    if (getMasonryColCount() !== activeColCount && collectCardsInRenderOrder().length) {
      ensureMasonryColumns(true);
    }
  },
  { passive: true }
);

window.addEventListener('cutsy:profile', e => {
  const nextAdmin = Boolean(e?.detail?.isAdmin);
  if (nextAdmin !== isAdminUser) {
    isAdminUser = nextAdmin;
    hydrateOrSyncVideos();
  }
});

loadMore.onclick = renderVideoCards;
new IntersectionObserver(
  entries => {
    if (entries.some(entry => entry.isIntersecting) && !loadMore.hidden) renderVideoCards();
  },
  { rootMargin: '250px' }
).observe(loadMore);

function selectTab(sectionId, category = 'All', shouldScroll = false) {
  activeTab = sectionId === 'photos' ? 'photos' : 'reels';
  cards.hidden = activeTab === 'photos';
  updateLoadMoreVisibility();
  filtersEl?.querySelectorAll('button').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.section === activeTab));
  });
  window.dispatchEvent(new CustomEvent('stillbook:tab', { detail: { tab: activeTab, category } }));
  if (shouldScroll) {
    document.querySelector('#templates')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

if (filtersEl) {
  const existingBtns = [...filtersEl.querySelectorAll('button[data-section]')];
  if (existingBtns.length >= 2) {
    for (const b of existingBtns) {
      b.onclick = () => selectTab(b.dataset.section);
    }
  } else {
    filtersEl.replaceChildren();
    for (const section of sections) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.section = section.id;
      b.insertAdjacentHTML('afterbegin', section.icon);
      const desk = document.createElement('span');
      desk.className = 'tab-desk';
      desk.textContent = section.deskLabel;
      const mob = document.createElement('span');
      mob.className = 'tab-mob';
      mob.textContent = section.mobLabel;
      const count = document.createElement('span');
      count.className = 'tab-count';
      count.textContent = String(section.count);
      b.append(desk, mob, count);
      b.onclick = () => selectTab(section.id);
      filtersEl.append(b);
    }
  }
}

// Search icon beside "Blank Collage": filters the reels here, the photo feed listens for the same event
const searchForm = document.querySelector('#tplSearch');
const searchInput = document.querySelector('#tplSearchInput');
const searchToggle = searchForm?.querySelector('.tpl-search-toggle');

function setSearchOpen(open) {
  searchForm?.closest('.section-bar')?.classList.toggle('is-searching', open);
  searchToggle?.setAttribute('aria-expanded', String(open));
}

function applySearch(value) {
  const next = value.trim();
  if (next === searchQuery) return;
  searchQuery = next;
  rerenderAllVideos();
  window.dispatchEvent(new CustomEvent('cutsy:template-search', { detail: { query: next } }));
}

function closeSearch() {
  if (!searchInput) return;
  searchInput.value = '';
  setSearchOpen(false);
  applySearch('');
}

if (searchForm && searchInput && searchToggle) {
  searchToggle.onclick = () => {
    setSearchOpen(true);
    searchInput.focus(); // must stay synchronous so iOS opens the keyboard
  };
  searchForm.querySelector('.tpl-search-close').onclick = () => {
    closeSearch();
    searchToggle.focus();
  };
  searchForm.onsubmit = e => {
    e.preventDefault();
    searchInput.blur();
  };
  searchInput.oninput = () => {
    applySearch(searchInput.value);
    // Keep the first results above the phone keyboard
    const bar = searchForm.closest('.section-bar');
    if (window.innerWidth <= 760 && bar.getBoundingClientRect().top > window.innerHeight * 0.3) {
      bar.scrollIntoView({ block: 'start' });
    }
  };
  searchInput.onkeydown = e => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    closeSearch();
    searchToggle.focus();
  };
  document.addEventListener('click', e => {
    if (!searchInput.value && !searchForm.contains(e.target)) setSearchOpen(false);
  });
  const setPlaceholder = tab => {
    searchInput.placeholder = tab === 'photos' ? 'Search photos' : 'Search reels';
  };
  setPlaceholder(initialTab);
  window.addEventListener('stillbook:tab', e => setPlaceholder(e.detail?.tab ?? e.detail));

  const cameBack = performance.getEntriesByType('navigation')[0]?.type === 'back_forward';
  if (cameBack && history.state?.templateSearch) {
    searchInput.value = history.state.templateSearch;
    setSearchOpen(true);
    applySearch(searchInput.value);
  }
}

// Synchronize initial tab & overlays without clearing SSG #cards
selectTab(initialTab, initialCat, false);

// Load catalog + featured/admin state asynchronously without blocking first paint or UI handlers
function loadVideoCatalog() {
  return loadTemplates()
    .then(all => {
      baseVideoTemplates = all.filter(item => Boolean(item.video));
      const reelsCountEl = filtersEl?.querySelector('button[data-section="reels"] .tab-count');
      if (reelsCountEl && reelsCountEl.textContent !== String(baseVideoTemplates.length)) {
        reelsCountEl.textContent = String(baseVideoTemplates.length);
      }
      videoTemplates = sortVideoTemplates();
      hydrateOrSyncVideos();
    })
    .catch(() => {
      cards.querySelector('.cutsy-cards-loader')?.remove();
      if (!collectCardsInRenderOrder().length && !cards.querySelector('.cutsy-empty-state')) {
        const empty = document.createElement('div');
        empty.className = 'cutsy-empty-state';
        empty.setAttribute('role', 'status');
        const msg = document.createElement('p');
        msg.textContent = 'Could not load video templates.';
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = 'Retry';
        retry.onclick = () => {
          empty.remove();
          void loadVideoCatalog();
        };
        empty.append(msg, retry);
        cards.append(empty);
      }
    });
}
const catalogReady = loadVideoCatalog();

Promise.all([
  catalogReady,
  fetch('/api/auth/me', { credentials: 'include' })
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null),
  fetch('/api/featured')
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null),
]).then(([, meRes, featRes]) => {
  let changed = false;
  if (meRes?.profile?.isAdmin && !isAdminUser) {
    isAdminUser = true;
    changed = true;
  }
  if (featRes && Array.isArray(featRes.videoFeatured)) {
    const nextStr = JSON.stringify(featRes.videoFeatured);
    if (nextStr !== JSON.stringify(featuredOrder)) {
      featuredOrder = featRes.videoFeatured;
      writeLocalReelFeatured(featuredOrder);
      videoTemplates = sortVideoTemplates();
      changed = true;
    }
  }
  if (changed) hydrateOrSyncVideos();
});

window.addEventListener('pagehide', () => {
  history.replaceState({ ...history.state, feedScroll: window.scrollY, visibleVideos, templateSearch: searchQuery }, '');
});
if (performance.getEntriesByType('navigation')[0]?.type === 'back_forward' && history.state?.feedScroll) {
  const target = history.state.feedScroll;
  let cancelled = false;
  let rafId = 0;
  let ticks = 0;
  const maxTicks = 3;
  const deadline = performance.now() + 300;
  const stop = () => {
    cancelled = true;
    if (rafId) cancelAnimationFrame(rafId);
  };
  const step = () => {
    if (cancelled) return;
    window.scrollTo(0, target);
    ticks += 1;
    if (ticks < maxTicks && performance.now() < deadline) {
      rafId = requestAnimationFrame(step);
    }
  };
  step();
  window.addEventListener('wheel', stop, { once: true, passive: true });
  window.addEventListener('touchstart', stop, { once: true, passive: true });
  window.addEventListener('keydown', stop, { once: true });
  window.setTimeout(stop, 320);
}

document.querySelector('#browsePhotosBtn')?.addEventListener('click', e => {
  e.preventDefault();
  selectTab('photos', 'All', true);
});
document.querySelector('#browseCommunityBtn')?.addEventListener('click', e => {
  e.preventDefault();
  selectTab('photos', 'Community', true);
});

const film = document.querySelector('#previewFilm');
const watch = document.querySelector('#watch');
const watchLabel = watch.querySelector('span');
function stopPreview(label = 'Play preview') {
  film.pause();
  film.hidden = true;
  watchLabel.textContent = label;
  watch.setAttribute('aria-pressed', 'false');
  scheduleSlide();
}
watch.setAttribute('aria-pressed', 'false');
watch.onclick = async () => {
  if (!film.hidden) {
    stopPreview();
    return;
  }
  film.currentTime = 0;
  film.hidden = false;
  watchLabel.textContent = 'Pause preview';
  watch.setAttribute('aria-pressed', 'true');
  scheduleSlide();
  try {
    await film.play();
  } catch {
    if (!film.hidden) stopPreview('Retry preview');
  }
};
film.onended = () => stopPreview();

const track = document.querySelector('.showcase-track');
const slides = [...track.children];
const controls = document.querySelector('.showcase-controls');
const dots = [...controls.querySelectorAll('.showcase-dot')];
const autoplay = controls.querySelector('.showcase-autoplay');
const mobile = window.matchMedia('(max-width: 760px)');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let playing = !reducedMotion.matches;
let inView = false;
let activeSlide = 0;
let slideTimer;

function scheduleSlide() {
  window.clearTimeout(slideTimer);
  if (
    !playing ||
    !mobile.matches ||
    !inView ||
    document.hidden ||
    !film.hidden ||
    track.contains(document.activeElement)
  ) {
    return;
  }
  slideTimer = window.setTimeout(() => showSlide((activeSlide + 1) % slides.length), 6500);
}

function setAutoplay(enabled) {
  playing = enabled;
  autoplay.toggleAttribute('data-running', enabled);
  autoplay.setAttribute('aria-label', enabled ? 'Pause automatic slides' : 'Start automatic slides');
  scheduleSlide();
}

function showSlide(index) {
  track.scrollTo({
    left: slides[index].offsetLeft - slides[0].offsetLeft,
    behavior: reducedMotion.matches ? 'auto' : 'smooth',
  });
}

function syncSlide() {
  const secondSlide = slides[1].offsetLeft - slides[0].offsetLeft;
  const next = mobile.matches && track.scrollLeft > secondSlide / 2 ? 1 : 0;
  if (next !== activeSlide && !film.hidden) stopPreview();
  activeSlide = next;
  dots.forEach((dot, i) => {
    if (i === activeSlide) dot.setAttribute('aria-current', 'true');
    else dot.removeAttribute('aria-current');
  });
  scheduleSlide();
}

dots.forEach((dot, i) =>
  dot.addEventListener('click', () => {
    setAutoplay(false);
    showSlide(i);
  })
);
autoplay.addEventListener('click', () => setAutoplay(!playing));
track.addEventListener('scroll', syncSlide, { passive: true });
track.addEventListener('touchstart', () => setAutoplay(false), { passive: true });
track.addEventListener('focusin', scheduleSlide);
track.addEventListener('focusout', () => window.requestAnimationFrame(scheduleSlide));
document.addEventListener('visibilitychange', scheduleSlide);
mobile.addEventListener('change', () => {
  controls.setAttribute('aria-hidden', String(!mobile.matches));
  syncSlide();
});
reducedMotion.addEventListener('change', () => setAutoplay(!reducedMotion.matches));
new IntersectionObserver(
  ([entry]) => {
    inView = entry.isIntersecting;
    scheduleSlide();
  },
  { threshold: 0.5 }
).observe(track);
controls.setAttribute('aria-hidden', String(!mobile.matches));
setAutoplay(playing);
