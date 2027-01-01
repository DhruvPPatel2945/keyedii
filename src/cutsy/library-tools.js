// Shared by the home page (library.js), the photo feed bundle and video.html. Keep it dependency-free.

const HINGLISH_SYNONYMS = {
  shaadi: 'wedding', shadi: 'wedding', vivah: 'wedding', marriage: 'wedding',
  janamdin: 'birthday', janmdin: 'birthday', bday: 'birthday',
  pyaar: 'love', pyar: 'love', ishq: 'love', mohabbat: 'love', couple: 'love',
  dost: 'friends', dosti: 'friends', yaar: 'friends', friend: 'friends',
  gaana: 'lyrics', gana: 'lyrics', song: 'lyrics', music: 'lyrics',
  safar: 'travel', ghumna: 'travel', trip: 'travel',
  saal: 'year', khana: 'food', barish: 'rain', baarish: 'rain',
};

const STOP_WORDS = new Set([
  'template', 'templates', 'reel', 'reels', 'the', 'a', 'an', 'of', 'for', 'with', 'and',
  'ka', 'ki', 'ke', 'wala', 'wali', 'vala', 'vali',
]);

const normalize = text =>
  String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();

// Collapses common Hinglish spelling variants: tujh/tuj, pyaar/pyar, wala/vala, mohabbat/mohabat.
const fold = word =>
  word
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/w/g, 'v')
    .replace(/ph/g, 'f')
    .replace(/([bcdgjkt])h/g, '$1')
    .replace(/(.)\1+/g, '$1');

function editDistance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

function isFuzzyPrefix(query, word) {
  if (query.length < 4 || word.length < 3) return false;
  const allowed = query.length >= 7 ? 2 : 1;
  for (let len = query.length - 1; len <= query.length + 1; len++) {
    if (editDistance(query, word.slice(0, len)) <= allowed) return true;
  }
  return false;
}

// Strictest test first. A looser test only runs for a word that nothing matched more strictly.
const MATCH_TESTS = [
  (q, w) => w.startsWith(q),
  (q, w) => fold(w).startsWith(fold(q)),
  (q, w) => q.length >= 3 && w.includes(q),
  (q, w) => isFuzzyPrefix(fold(q), fold(w)),
];

/**
 * Ranks items for a query. `getFields(item)` returns { name, tags, text }: name counts most, then tags, then text.
 * Items matching every word win; if there are none, items matching at least half of the words are returned.
 */
export function searchTemplates(items, query, getFields) {
  const allWords = normalize(query).split(' ').filter(Boolean);
  if (!allWords.length) return [...items];
  const meaningful = allWords.filter(w => !STOP_WORDS.has(w));
  const words = meaningful.length ? meaningful : allWords;

  const docs = items.map(item => {
    const f = getFields(item);
    const list = value => normalize(Array.isArray(value) ? value.join(' ') : value).split(' ').filter(Boolean);
    return { item, fields: [[list(f.name), 6], [list(f.tags), 3], [list(f.text), 1]], score: 0, hits: 0 };
  });

  for (const word of words) {
    const synonym = Object.hasOwn(HINGLISH_SYNONYMS, word) ? HINGLISH_SYNONYMS[word] : null;
    for (const test of MATCH_TESTS) {
      let found = false;
      for (const doc of docs) {
        let best = 0;
        for (const [fieldWords, weight] of doc.fields) {
          for (const w of fieldWords) {
            if (w === word) best = Math.max(best, weight * 1.5);
            else if (test(word, w)) best = Math.max(best, weight);
            else if (synonym && w === synonym) best = Math.max(best, weight * 0.75);
          }
        }
        if (best) {
          doc.score += best;
          doc.hits += 1;
          found = true;
        }
      }
      if (found) break;
    }
  }

  const full = docs.filter(d => d.hits === words.length);
  const matched = full.length ? full : docs.filter(d => d.hits > 0 && d.hits >= words.length / 2);
  return matched.sort((a, b) => b.score - a.score).map(d => d.item);
}

export const SHARE_ICON_SVG =
  '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 9.8V2.2M5.2 4.8 8 2l2.8 2.8M3.2 8.2v4.1c0 .8.6 1.5 1.5 1.5h6.6c.9 0 1.5-.7 1.5-1.5V8.2"/></svg>';

let toastTimer;
function showToast(text) {
  let toast = document.querySelector('.share-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'share-toast';
    toast.setAttribute('role', 'status');
    document.body.append(toast);
  }
  toast.textContent = text;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 1800);
}

/** Phones and tablets get the system share sheet; desktop copies the link. Call directly from a click handler. */
export async function shareTemplate({ title, path }) {
  const url = new URL(path, window.location.origin).href;
  if (typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ title, url });
      return;
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    showToast('Link copied');
  } catch {
    window.prompt('Copy this link', url);
  }
}
