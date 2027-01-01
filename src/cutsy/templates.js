// The home page only needs card metadata (id, name, detail, covers, aspect dimensions).
// The heavy per-template engine modules under /modules/templates/ are now
// fetched exclusively by video.html, so the cards stay cheap to render.
export const photoTemplates = [
  {id:'moodboard',name:'Weekend moodboard',kind:'Collage',detail:'3 photos · 4:5',images:[4,3,1]},
  {id:'postcard',name:'Wish you were here',kind:'Photo',detail:'Postcard · 4:5',images:[0]},
  {id:'strip',name:'Photo booth',kind:'Collage',detail:'3 photos · 2:3',images:[0,3,5]},
  {id:'cover',name:'Sunday cover',kind:'Photo',detail:'Magazine cover · 4:5',images:[5]}
];

let catalogPromise;

async function loadVideoCards() {
  if (!catalogPromise) {
    catalogPromise = fetch(window.__CUTSY_BASE__+'template-catalog.json')
      .then(res => (res.ok ? res.json() : []))
      .then(catalog =>
        (Array.isArray(catalog) ? catalog : []).map(item => {
          const previewWidth = Number(item.previewWidth) || 360;
          const previewHeight = Number(item.previewHeight) || 640;
          return {
            id: item.id,
            name: item.name,
            kind: 'Video',
            detail: item.detail,
            tagline: item.tagline || '',
            tags: item.tags || '',
            covers: Array.isArray(item.covers) ? item.covers : [],
            previewAspect: item.previewAspect || `${previewWidth} / ${previewHeight}`,
            previewWidth,
            previewHeight,
            video: true,
          };
        })
      )
      .catch(() => []);
  }
  return catalogPromise;
}

/** Video cards (from the lightweight catalog) followed by the static photo presets. */
export async function loadTemplates() {
  const videos = await loadVideoCards();
  return [...videos, ...photoTemplates];
}

// Back-compat: photo.js only needs the non-video presets synchronously.
export const templates = photoTemplates;
