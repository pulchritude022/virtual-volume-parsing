/* Stranraer Presbytery Archive — front-end. "Vellum & Ink".

   Zero dependencies. Fetches the JSON emitted by scripts/build_site.py and
   renders the overview, contents, records index, side-by-side viewer, entity
   pages, glossary, and the four data views (map / timeline / charts /
   network). Served as static files; needs http:// (fetch), so run a local
   server for local review — see README. */

'use strict';

/* ------------------------------------------------------------------ utils */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const el = (tag, attrs = {}, ...kids) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null) continue;
    if (k === 'class') node.className = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return node;
};

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function getJSON(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} — ${path}`);
  return res.json();
}

const qs = (k) => new URLSearchParams(location.search).get(k);

const SITE = {
  author: 'Aaron McCollough',
  company: 'Skyforward Design',
  companyUrl: 'https://skyforwarddesign.com/',
  email: 'aaron@skyforwarddesign.com',
};

function slugNumber(slug) {
  const m = /(\d+)/.exec(slug || '');
  return m ? parseInt(m[1], 10) : null;
}

/* Front-matter people sometimes carry an inline "# comment"; drop it. */
function cleanEntity(name) {
  return String(name).split('#')[0].replace(/\s+/g, ' ').trim();
}

const entityHref = (volId, kind, slug) =>
  `entity.html?vol=${encodeURIComponent(volId)}&kind=${kind}&slug=${encodeURIComponent(slug)}`;
const viewerHref = (volId, imgSlug) =>
  `viewer.html?vol=${encodeURIComponent(volId)}&img=${encodeURIComponent(imgSlug)}`;

/* Confidence can be a scalar ("high") or a per-folio object; summarise it. */
function confSummary(conf) {
  if (!conf) return null;
  if (typeof conf === 'string') return conf.split('—')[0].trim();
  const vals = Object.values(conf).map((v) => String(v).split('#')[0].split('—')[0].trim()).filter(Boolean);
  const rank = { high: 3, medium: 2, low: 1 };
  vals.sort((a, b) => (rank[a] || 0) - (rank[b] || 0));
  return vals[0] || null; // worst (most cautious) confidence
}

function confBadge(conf) {
  const c = confSummary(conf);
  if (!c) return null;
  return el('span', { class: `badge conf-${c.toLowerCase()}` }, c);
}

/* No status badge: the draft/reviewed workflow state is internal bookkeeping.
   Per-folio reading confidence is what a reader actually needs, and that is
   stated on the opening itself. */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* "1646-03-24" → "24 Mar 1646". Dates in the corpus can carry a trailing "?" or
   be partial ("1646-03"); render whatever is present without inventing detail. */
function prettyDate(iso) {
  if (!iso) return null;
  const q = /\?$/.test(iso) ? '?' : '';
  const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/.exec(String(iso));
  if (!m) return String(iso);
  const [, y, mo, d] = m;
  if (d) return `${parseInt(d, 10)} ${MONTHS[+mo - 1]} ${y}${q}`;
  if (mo) return `${MONTHS[+mo - 1]} ${y}${q}`;
  return `${y}${q}`;
}

const yearRange = (years) =>
  !years ? null : years[0] === years[1] ? String(years[0]) : `${years[0]}–${years[1]}`;

/* Volume titles are catalogued as "Stranraer Presbytery, Minutes (1641-1652)".
   That is the right form for a reference but a clumsy headline, so set it as
   a title would be set: "Stranraer Presbytery Minutes, 1641–1652". */
function displayTitle(title) {
  return String(title || '')
    .replace(/,\s*([^,(]+?)\s*\(([^)]+)\)\s*$/, ' $1, $2')
    .replace(/(\d{4})\s*-\s*(\d{4})/g, '$1–$2');
}

/* Rewrite the wiki's two link conventions into real site hrefs:
   - [text](entity:kind/slug)  -> entity.html?vol=...&kind=...&slug=...
   - bare `img_0153` citation tokens -> a link into the viewer at that opening */
function resolveWikiLinks(md, volId) {
  if (!md) return md;
  // Bracketed citation groups like "[img_153]" or "[img_4–10, img_153]" are
  // plain-text asides, not markdown links (no following "(...)") — swap their
  // brackets for parens first so the img_NNN auto-linking below can't nest a
  // markdown link inside an existing "[...]" and corrupt both.
  let out = md.replace(/\[(img_\d{1,4}[^\]]*)\]/g, '($1)');
  out = out.replace(/\(entity:(person|place|event)\/([a-z0-9-]+)\)/g,
    (_, kind, slug) => `(${entityHref(volId, kind, slug)})`);
  // Wiki prose cites plain page numbers (img_153); page slugs are zero-padded
  // to 4 digits (img_0153) — pad here so authoring stays terse.
  out = out.replace(/\bimg_(\d{1,4})\b/g, (_, n) =>
    `[img_${n}](${viewerHref(volId, `img_${n.padStart(4, '0')}`)})`);
  return out;
}

/* Tiny markdown renderer — enough for narratives, notes and glossary entries
   (bold, italic, code, links, headings, lists, paragraphs). Not general. */
function renderMarkdown(md) {
  if (!md) return '';
  const inline = (s) => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    // `text`/`href` are already HTML-escaped above — use as-is, re-escaping
    // would double-encode `&`.
    .replace(/\[([^\]]+)\]\(((?:https?:|entity\.html|viewer\.html|#)[^)]+)\)/g,
      (m, text, href) => `<a href="${href}"${/^https?:/.test(href) ? ' target="_blank" rel="noopener"' : ''}>${text}</a>`);

  const lines = md.replace(/\r\n/g, '\n').split('\n');
  let html = '';
  let list = null;       // 'ul' | 'ol' | null
  let para = [];
  const flushPara = () => { if (para.length) { html += `<p>${inline(para.join(' '))}</p>`; para = []; } };
  const closeList = () => { if (list) { html += `</${list}>`; list = null; } };

  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) { flushPara(); closeList(); continue; }

    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) { flushPara(); closeList(); html += `<h3>${inline(h[2])}</h3>`; continue; }

    const ol = /^\s*\d+\.\s+(.*)$/.exec(line);
    const ul = /^\s*[-*]\s+(.*)$/.exec(line);
    if (ol || ul) {
      flushPara();
      const want = ol ? 'ol' : 'ul';
      if (list !== want) { closeList(); html += `<${want}>`; list = want; }
      html += `<li>${inline((ol || ul)[1])}</li>`;
      continue;
    }
    // continuation line inside a list item → append to previous <li>
    if (list && /^\s{2,}\S/.test(raw)) {
      html = html.replace(/<\/li>$/, ' ' + inline(line.trim()) + '</li>');
      continue;
    }
    para.push(line.trim());
  }
  flushPara(); closeList();
  return html;
}

/* ------------------------------------------------------------------ theme */
/* prefers-color-scheme is the default signal; an explicit choice overrides it
   and persists. The <head> of every page applies the stored value before first
   paint (see the inline snippet) so there is no flash. */

const THEME_KEY = 'spa-theme';

function currentTheme() {
  const stored = localStorage.getItem(THEME_KEY);
  if (stored === 'light' || stored === 'dark') return stored;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  localStorage.setItem(THEME_KEY, t);
  const btn = $('#theme-toggle');
  if (btn) {
    btn.textContent = t === 'dark' ? 'Light' : 'Dark';
    btn.setAttribute('aria-label', `Switch to ${t === 'dark' ? 'light' : 'dark'} theme`);
  }
}

function initTheme() {
  applyTheme(currentTheme());
  const btn = $('#theme-toggle');
  if (btn) btn.addEventListener('click', () => applyTheme(currentTheme() === 'dark' ? 'light' : 'dark'));
}

/* --------------------------------------------------------- search palette */
/* One client-side index over people, places and events, matched on name *and*
   the spelling variants the manuscript actually uses ("M'Kie" finds "Mackie").
   Loaded lazily on first open, then cached — every page gets `/` for free. */

const SEARCH = { vol: null, rows: null, loading: null, sel: 0, open: false };

async function loadSearchRows(volId) {
  if (SEARCH.rows && SEARCH.vol === volId) return SEARCH.rows;
  if (SEARCH.loading) return SEARCH.loading;
  SEARCH.loading = (async () => {
    const idx = await getJSON(`data/${volId}/entities/index.json`);
    const rows = [];
    for (const [kind, key] of [['person', 'people'], ['place', 'places'], ['event', 'events']]) {
      for (const r of idx[key] || []) {
        rows.push({
          kind, slug: r.slug, name: cleanEntity(r.name), count: r.count,
          variants: (r.variants || []).map(cleanEntity),
          span: r.span, years: r.years, den: r.den, blurb: r.blurb,
          hay: (r.name + ' ' + (r.variants || []).join(' ')).toLowerCase(),
        });
      }
    }
    rows.sort((a, b) => b.count - a.count);
    SEARCH.rows = rows; SEARCH.vol = volId; SEARCH.loading = null;
    return rows;
  })();
  return SEARCH.loading;
}

/* Rank: exact name, then name prefix, then name substring, then variant hit.
   Mention count breaks ties, so the people who matter surface first. */
function searchRank(row, q) {
  const n = row.name.toLowerCase();
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  if (n.includes(q)) return 2;
  if (row.hay.includes(q)) return 3;
  return -1;
}

function searchMatches(q) {
  const rows = SEARCH.rows || [];
  if (!q) return rows.slice(0, 8);
  const scored = [];
  for (const r of rows) {
    const s = searchRank(r, q);
    if (s >= 0) scored.push([s, r]);
  }
  scored.sort((a, b) => a[0] - b[0] || b[1].count - a[1].count);
  return scored.slice(0, 40).map((x) => x[1]);
}

const KIND_SHORT = { person: 'Person', place: 'Place', event: 'Event' };

function paletteMarkup(volId) {
  const input = el('input', {
    type: 'search', placeholder: 'Search people, places, events…',
    'aria-label': 'Search the archive', autocomplete: 'off', spellcheck: 'false',
  });
  const list = el('div', { class: 'pal-list', role: 'listbox' });
  const count = el('span', {});
  const box = el('div', { class: 'pal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Search',
      onclick: (e) => e.stopPropagation() },
    el('div', { class: 'pal-top' },
      el('span', { class: 'glyph', 'aria-hidden': 'true' }, '⌕'),
      input,
      el('button', { class: 'esc', onclick: closePalette }, 'esc')),
    list,
    el('div', { class: 'pal-foot' },
      el('span', { class: 'k-nav' }, '↑↓ move'),
      el('span', { class: 'k-nav' }, '↵ open'),
      el('span', {}, 'esc close'),
      el('span', { class: 'spacer' }),
      count));

  const scrim = el('div', { class: 'pal-scrim', id: 'palette', onclick: closePalette }, box);

  // Rows currently on screen. Kept so moving the selection can retint the
  // existing nodes instead of rebuilding the list — rebuilding on hover
  // destroys the element between mousedown and mouseup, and the click never
  // fires. Only a change of query rebuilds.
  let hits = [];

  const highlight = (i, scroll) => {
    SEARCH.sel = Math.max(0, Math.min(i, hits.length - 1));
    const nodes = list.children;
    for (let n = 0; n < nodes.length; n++) nodes[n].classList.toggle('on', n === SEARCH.sel);
    if (scroll && nodes[SEARCH.sel]) nodes[SEARCH.sel].scrollIntoView({ block: 'nearest' });
  };

  const draw = () => {
    hits = searchMatches(input.value.trim().toLowerCase());
    SEARCH.sel = Math.min(SEARCH.sel, Math.max(0, hits.length - 1));
    count.textContent = SEARCH.rows
      ? `${hits.length}${hits.length === 40 ? '+' : ''} of ${SEARCH.rows.length}`
      : 'loading…';
    if (!hits.length) {
      list.replaceChildren(el('div', { class: 'pal-empty' },
        SEARCH.rows ? `Nothing matches “${input.value.trim()}”.` : 'Loading the index…'));
      return;
    }
    list.replaceChildren(...hits.map((r, i) => {
      const vars = r.variants.length ? r.variants.slice(0, 3).join(' · ') : null;
      return el('a', {
        class: 'pal-row' + (i === SEARCH.sel ? ' on' : ''),
        href: entityHref(volId, r.kind, r.slug), role: 'option',
        onmouseenter: () => highlight(i, false),
      },
        el('span', { class: 'kind' }, KIND_SHORT[r.kind]),
        el('span', {}, el('span', { class: 'nm' }, r.name),
          vars ? el('span', { class: 'var' }, vars) : null),
        el('span', { class: 'meta' },
          `${r.count} opening${r.count === 1 ? '' : 's'}${r.years ? ' · ' + yearRange(r.years) : ''}`));
    }));
    highlight(SEARCH.sel, true);
  };

  input.addEventListener('input', () => { SEARCH.sel = 0; draw(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); highlight(SEARCH.sel + 1, true); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); highlight(SEARCH.sel - 1, true); }
    else if (e.key === 'Enter') {
      const r = hits[SEARCH.sel];
      if (r) { e.preventDefault(); location.href = entityHref(volId, r.kind, r.slug); }
    }
  });

  scrim._focus = () => input.focus();
  scrim._draw = draw;
  return scrim;
}

function openPalette() {
  const volId = document.body.dataset.vol;
  if (!volId) return;
  let scrim = $('#palette');
  if (!scrim) { scrim = paletteMarkup(volId); document.body.append(scrim); }
  scrim.style.display = 'flex';
  SEARCH.open = true;
  SEARCH.sel = 0;
  scrim._draw();
  scrim._focus();
  loadSearchRows(volId).then(() => { if (SEARCH.open) scrim._draw(); }).catch(() => {});
}

function closePalette() {
  const scrim = $('#palette');
  if (scrim) scrim.style.display = 'none';
  SEARCH.open = false;
}

/* The header wraps to a different height on narrow screens, and the viewer's
   toolbar sticks directly below it. Measure both rather than hardcoding, so
   nothing ever sticks at the wrong offset or leaves a gap. */
function trackStickyOffsets() {
  const header = $('.topbar');
  if (!header) return;
  const apply = () => {
    const h = Math.round(header.getBoundingClientRect().height);
    document.documentElement.style.setProperty('--header-h', `${h}px`);
    const tb = $('.v-toolbar');
    const tbh = tb ? Math.round(tb.getBoundingClientRect().height) : 0;
    document.documentElement.style.setProperty('--sticky-top', `${h + tbh + 20}px`);
  };
  apply();
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(apply);
    ro.observe(header);
    const main = $('main');
    if (main) ro.observe(main);
  }
  addEventListener('resize', apply);
}

function initChrome() {
  initTheme();
  trackStickyOffsets();
  const trigger = $('#search-trigger');
  if (trigger) trigger.addEventListener('click', openPalette);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && SEARCH.open) { closePalette(); return; }
    if (e.key === '/' && !SEARCH.open && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName || '')) {
      e.preventDefault(); openPalette();
    }
  });
}

/* Every page needs the volume id on <body> so the palette (and the viewer's
   name resolution) can find the data without another round trip. */
async function resolveVolume() {
  const fromUrl = qs('vol');
  if (fromUrl) { document.body.dataset.vol = fromUrl; return fromUrl; }
  const { volumes } = await getJSON('data/volumes.json');
  const id = volumes && volumes[0] && volumes[0].id;
  if (id) document.body.dataset.vol = id;
  return id;
}

/* --------------------------------------------------------- shared renders */

/* Mention-density strip. Height and opacity both encode weight, so it stays
   readable at 14px tall and in greyscale. `den` is the 24-bucket histogram
   the builder emits alongside each entity summary. */
function denStrip(den, cls) {
  if (!den || !den.length) return null;
  const max = Math.max(1, ...den);
  return el('span', { class: 'den' + (cls ? ' ' + cls : ''), 'aria-hidden': 'true' },
    ...den.map((v) => el('span', {
      style: `height:${Math.max(6, Math.round((v / max) * 100))}%;opacity:${(0.16 + (v / max) * 0.84).toFixed(2)}`,
    })));
}

function meter(value, max, alt) {
  const pct = max ? Math.round((value / max) * 100) : 0;
  return el('span', { class: 'meter' + (alt ? ' alt' : ''), 'aria-hidden': 'true' },
    el('span', { style: `width:${pct}%` }));
}

function ruleHead(title, said, moreLabel, moreHref) {
  return el('div', { class: 'rule-head' },
    el('h2', {}, title),
    said ? el('p', { class: 'said' }, said) : null,
    el('span', { class: 'spacer' }),
    moreHref ? el('a', { class: 'more', href: moreHref }, moreLabel) : null);
}

function blockLabel(text, extra) {
  return el('div', { class: 'block-label' }, el('span', {}, text), ...(extra || []));
}

/* One footer for every page, mounted at boot by the dispatcher, so the byline,
   contact and rights line can never drift between pages. */
function renderFooter() {
  return el('footer', { class: 'footer' },
    el('div', { class: 'footer-main' },
      el('span', {},
        'Transcription, translation and site by ',
        el('b', {}, SITE.author), ' · ',
        el('a', { href: SITE.companyUrl, target: '_blank', rel: 'noopener' }, SITE.company)),
      el('span', { class: 'footer-sep', 'aria-hidden': 'true' }, '·'),
      el('a', { href: `mailto:${SITE.email}?subject=${encodeURIComponent('Manuscript transcription enquiry')}` },
        SITE.email)),
    el('div', { class: 'footer-fine' },
      'Manuscript images © National Records of Scotland (Crown copyright), shown via ',
      el('a', { href: 'https://www.scotlandspeople.gov.uk/', target: '_blank', rel: 'noopener' }, 'ScotlandsPeople'),
      ' within the twenty-image allowance. Transcriptions, translations and commentary are the ',
      'author’s own work. Source: ', el('span', { class: 'ref-inline' }, 'NRS CH2/341/1'), '.'));
}

/* User-facing load failure. Build instructions belong in the README, not in
   front of a reader who was sent a link. */
function errorCard(err, what) {
  return el('div', { class: 'callout' },
    el('b', {}, `The ${what} could not be loaded. `),
    'Please reload the page — if it keeps happening, ',
    el('a', { href: `mailto:${SITE.email}` }, 'let me know'), '.',
    err ? el('div', { class: 'err-detail' }, err.message ? err.message : String(err)) : null);
}

/* Mark the current page in the nav (the header markup is static in each HTML
   file, so the active state is applied here rather than duplicated by hand). */
function markNav() {
  const here = location.pathname.split('/').pop() || 'index.html';
  for (const a of $$('.navbar a[href]')) {
    if ((a.getAttribute('href') || '').split('?')[0] === here) a.classList.add('active');
  }
}

/* Thread the volume id through the static header links so navigating never
   drops it. */
function threadVolume(volId) {
  if (!volId) return;
  for (const a of $$('.navbar a[href], .brand')) {
    const href = a.getAttribute('href');
    if (!href || /^https?:/.test(href) || href.includes('vol=')) continue;
    a.setAttribute('href', `${href}${href.includes('?') ? '&' : '?'}vol=${encodeURIComponent(volId)}`);
  }
}

/* ---------------------------------------------------------------- overview */

async function initHome() {
  const root = $('#home');
  try {
    const volId = await resolveVolume();
    const { volumes } = await getJSON('data/volumes.json');
    const primary = volumes.find((v) => v.id === volId) || volumes[0];
    if (!primary) {
      root.replaceChildren(el('p', { class: 'empty' }, 'No volumes built yet. Run scripts/build_site.py.'));
      return;
    }
    const index = await getJSON(`data/${primary.id}/index.json`);
    threadVolume(primary.id);
    markNav();
    let glossaryTerms = 0;
    try {
      const g = await getJSON(`data/${primary.id}/glossary.json`);
      glossaryTerms = (g.terms || []).length;
    } catch { /* the glossary is optional */ }

    root.replaceChildren(
      renderHero(primary, index),
      renderExplore(index, glossaryTerms),
      renderEvents(primary.id, index),
      renderLeaders(primary.id, index),
      renderGenealogy(primary, index),
      renderMethodTeaser(),
      renderInvitation(),
      renderRights(),
      renderFooter());
    ensureLightbox();
  } catch (err) {
    root.replaceChildren(errorCard(err, 'archive'));
  }
}

/* Pick a licensed opening for the hero plate. Only the ≤20 openings the NRS
   allowance covers are published, so choose from those; take one from the
   middle of the run, which is a settled page of minutes rather than a
   flyleaf. */
function heroOpening(index) {
  const licensed = index.pages.filter((p) => p.image_available);
  if (!licensed.length) return null;
  return licensed[Math.min(licensed.length - 1, Math.floor(licensed.length / 2))];
}

function renderHero(v, index) {
  const done = v.transcribed_count || 0;
  const total = v.total_images || 0;
  const op = heroOpening(index);

  const figure = op
    ? el('figure', { class: 'hero-figure' },
        el('div', { class: 'hero-plate' },
          el('img', {
            src: `data/${v.id}/images/${op.slug}.jpg`,
            alt: `Manuscript opening, ${Array.isArray(op.folios_ref) ? 'folios ' + op.folios_ref.join('–') : 'image ' + op.image_number}`,
            loading: 'eager', onclick: (e) => openLightbox(e.target.src),
          })),
        el('figcaption', {},
          el('span', { class: 'fol' },
            Array.isArray(op.folios_ref) ? `f. ${op.folios_ref.join('–')}` : `img ${op.image_number}`),
          el('span', {},
            `${prettyDate(op.sitting_date) || 'Undated sitting'}. Reproduced by permission of the `,
            'National Records of Scotland (', v.reference || '', '). Crown copyright.')))
    : null;

  return el('section', { class: 'hero' },
    el('div', { class: 'hero-copy' },
      el('div', { class: 'eyebrow' }, 'National Records of Scotland · Presbytery minutes'),
      el('h1', {}, displayTitle(v.title || v.id)),
      el('p', { class: 'lede' },
        `Eleven years of church government in ${v.place || 'Galloway'}, transcribed opening by `,
        'opening: the planting of kirks, the subscription of the Covenant, refugees off the Irish ',
        'coast, and the discipline of ordinary people named nowhere else.'),
      // The site is also a worked example of the service; say so plainly rather
      // than leaving a reader to infer it from the commission block at the end.
      el('p', { class: 'lede-note' },
        'A finished worked example: what a bound, near-unreadable volume looks like once it has ',
        'been read, rendered, structured and published.'),
      el('div', { class: 'hero-actions' },
        el('a', { class: 'btn primary', href: `viewer.html?vol=${encodeURIComponent(v.id)}` }, 'Start reading →'),
        el('a', { class: 'btn', href: `browse.html?vol=${encodeURIComponent(v.id)}` }, 'Browse the index'),
        el('a', { class: 'btn', href: 'method.html' }, 'How it was made')),
      el('div', { class: 'stats' },
        stat(done, `of ${total} openings`),
        stat(index.people.length, 'people'),
        stat(index.places.length, 'places'),
        stat(index.events.length, 'events'))),
    figure);
}

function stat(n, label) {
  return el('div', { class: 'stat' },
    el('div', { class: 'n' }, String(n)),
    el('div', { class: 'l' }, label));
}

function renderEvents(volId, index) {
  const events = (index.events || []).slice(0, 6);
  if (!events.length) return null;
  const grid = el('div', { class: 'event-grid' });
  for (const e of events) {
    grid.append(el('a', { class: 'event-card', href: entityHref(volId, 'event', e.slug) },
      el('div', { class: 'top' },
        el('span', { class: 'when' }, yearRange(e.years) || ''),
        el('span', { class: 'spacer', style: 'flex:1' }),
        el('span', { class: 'arrow', 'aria-hidden': 'true' }, '→')),
      el('h3', {}, cleanEntity(e.name)),
      e.blurb ? el('p', { class: 'blurb' }, e.blurb) : null,
      el('div', { class: 'grow' }),
      denStrip(e.den),
      el('div', { class: 'foot' },
        el('span', {}, `${e.count} opening${e.count === 1 ? '' : 's'}`),
        e.span ? el('span', {}, '·') : null,
        e.span ? el('span', {}, e.span) : null)));
  }
  return el('section', { class: 'home-section' },
    ruleHead(`${index.events.length === 16 ? 'Sixteen' : index.events.length} events shape the volume`,
      'Named episodes the minutes return to again and again. The best way in.',
      `All ${index.events.length} events →`, `browse.html?vol=${encodeURIComponent(volId)}&kind=event`),
    grid);
}

function renderLeaders(volId, index) {
  const col = (title, items, kind, alt) => {
    const top = items.slice(0, 8);
    const max = top.length ? top[0].count : 1;
    return el('div', {},
      el('div', { class: 'rule-head', style: 'margin-bottom:6px' },
        el('h2', { style: 'font-size:var(--t-h3)' }, title),
        el('span', { class: 'spacer' }),
        el('a', { class: 'more', href: `browse.html?vol=${encodeURIComponent(volId)}&kind=${kind}` },
          `All ${items.length} →`)),
      ...top.map((p) => el('a', { class: 'lead-row', href: entityHref(volId, kind, p.slug) },
        el('span', {}, el('span', { class: 'nm' }, cleanEntity(p.name))),
        meter(p.count, max, alt),
        el('span', { class: 'ct' }, p.count))));
  };
  return el('section', { class: 'two-col' },
    col('Most-mentioned people', index.people || [], 'person', false),
    col('Places of business', index.places || [], 'place', true));
}

/* Seven doors into the same eleven years. Set on the hairline grid the event
   cards use, so the overview reads as one system rather than a stack of
   unrelated modules. */
const EXPLORE = [
  { href: 'contents.html', title: 'The openings',
    blurb: 'Every transcribed opening in order, grouped by year, with the date of the sitting it records.' },
  { href: 'viewer.html', title: 'Side-by-side viewer',
    blurb: 'Manuscript image, diplomatic transcription and modern English together. Arrow keys page through the volume.' },
  { href: 'browse.html', title: 'People, places & events',
    blurb: 'The full index. Every name gets a page: a written account where one exists, and a cited trail of every appearance.' },
  { href: 'map.html', title: 'Map of the Rhins',
    blurb: 'The parishes of the presbytery, sized by how often each is named in the minutes.' },
  { href: 'timeline.html', title: 'Timeline',
    blurb: 'The volume’s own pulse against the wars, purges and settlements happening around it.' },
  { href: 'charts.html', title: 'Charts & networks',
    blurb: 'What the court actually spent its time on, and who kept appearing alongside whom.' },
  { href: 'glossary.html', title: 'Glossary',
    blurb: 'The Scots, Latin and procedural vocabulary the register takes for granted.' },
];

function renderExplore(index, glossaryTerms) {
  const vol = encodeURIComponent(index.id);
  const items = EXPLORE.filter((c) => c.href !== 'glossary.html' || glossaryTerms);
  return el('section', { class: 'home-section' },
    ruleHead('Start anywhere', 'Seven ways into the same eleven years.'),
    el('div', { class: 'door-grid' },
      ...items.map((c) => el('a', { class: 'door', href: `${c.href}?vol=${vol}` },
        el('h3', {}, c.title),
        el('p', {}, c.blurb),
        el('span', { class: 'arrow', 'aria-hidden': 'true' }, '→')))));
}

/* Most readers arrive chasing a surname. Give them the door rather than making
   them find it: the volume's focus case, the family's own entry in the index,
   and the one controversy the surname turns on. */
function renderGenealogy(v, index) {
  const vol = encodeURIComponent(index.id);
  const surnameHits = (index.people || []).filter((p) => /m[a]?c\s?c[uo]ll/i.test(p.name));
  const ardwell = (index.events || []).find((e) => /Ardwell/i.test(e.name));
  const links = [
    surnameHits.length
      ? el('a', { class: 'btn', href: `browse.html?vol=${vol}&kind=person&q=cull` },
          `Every McCulloch in the volume (${surnameHits.length})`)
      : null,
    ardwell
      ? el('a', { class: 'btn', href: entityHref(index.id, 'event', ardwell.slug) }, cleanEntity(ardwell.name))
      : null,
    el('a', { class: 'btn', href: viewerHref(index.id, 'img_0002') }, 'Start at folio 1'),
  ].filter(Boolean);

  return el('section', { class: 'home-section' },
    el('div', { class: 'feature' },
      el('div', { class: 'feature-copy' },
        el('div', { class: 'eyebrow' }, 'For family historians'),
        el('h2', {}, 'Chasing a surname through eleven years'),
        el('p', {},
          'This volume was read for a reason. Its opening folios turn on ',
          el('b', {}, (v.focus_case || 'a single family’s case').replace(/\s*\([^)]*\)\s*$/, '')),
          ' — and the name recurs across the decade that follows, as heritors, elders, witnesses ',
          'and the accused. Because every mention is consolidated onto one page per person, a ',
          'surname the clerk spelled six different ways can be followed from first appearance to ',
          `last without reading all ${index.transcribed_count} openings to find it.`),
        el('p', {},
          'The same holds for every family in the record — Adair, Agnew, Kennedy, McDowall, Ross, ',
          'Gordon, Blair and several hundred more. Search the ',
          el('a', { href: `browse.html?vol=${vol}&kind=person` }, 'index of people'),
          ' for the name you are after.'),
        el('div', { class: 'btn-row' }, ...links))));
}

function renderMethodTeaser() {
  const steps = [
    ['Read', 'Each opening is transcribed diplomatically — original spelling, abbreviations expanded in brackets, doubtful readings marked rather than guessed — then translated into modern English.'],
    ['Structure', 'Names, places, dates, sums of money and themes are captured page by page, then consolidated across the volume so one person is one page no matter how many ways the clerk spelled them.'],
    ['Publish', 'The result is this: a cross-linked, cited archive a reader can search, follow and check back against the original manuscript.'],
  ];
  return el('section', { class: 'home-section' },
    ruleHead('How this was made', 'Three passes over the same volume.',
      'The method in full →', 'method.html'),
    el('div', { class: 'step-grid' },
      ...steps.map(([t, d], i) => el('div', { class: 'step' },
        el('div', { class: 'step-n' }, String(i + 1)),
        el('h3', {}, t),
        el('p', {}, d)))));
}

/* Why the volume was read, what the work produced, and an open door — not a
   sales page. */
function renderInvitation() {
  return el('section', { class: 'home-section' },
    el('div', { class: 'invite-card' },
      el('div', { class: 'eyebrow' }, 'About this project'),
      el('h2', {}, 'Why this volume was read'),
      el('p', {},
        'This began as family history — a McCollough/MacCulloch line in the Rhins of Galloway, ',
        'and a bound register nobody in the family could read. Reading it end to end turned out ',
        'to be worth doing for its own sake: eleven years of a Galloway community’s life that had ',
        'never been legible in full.'),
      el('p', {},
        'What came out of it is more than this website. Every opening exists as structured, ',
        'machine-readable data — the diplomatic and modern text folio by folio, its confidence ',
        'rating, the date of the sitting, and the people, places, sums and subjects named on it — ',
        'which is what makes the indexes, map, timeline and charts possible. ',
        el('a', { href: 'method.html' }, 'The method page'), ' sets out what the process produces.'),
      el('p', {},
        'If you have something similar — a register, a letter-book, a bundle of deeds, family or ',
        'estate papers, in secretary hand, Latin, Scots or old German script — I’d be glad to talk ',
        'about it. I’m interested in doing more of this, at whatever scale.'),
      el('div', { class: 'btn-row' },
        el('a', { class: 'btn primary', href: `mailto:${SITE.email}?subject=${encodeURIComponent('Manuscript transcription')}` },
          SITE.email),
        el('a', { class: 'btn', href: SITE.companyUrl, target: '_blank', rel: 'noopener' },
          SITE.company + ' ↗'))));
}

function renderRights() {
  return el('section', { class: 'rights' },
    el('div', { class: 'rights-inner' },
      el('p', { class: 'eyebrow', style: 'margin:0' }, 'Rights & access'),
      el('p', { class: 'body' },
        'Twenty openings are reproduced here under the National Records of Scotland allowance; ',
        'every other opening links out to ',
        el('a', { href: 'https://www.scotlandspeople.gov.uk/', target: '_blank', rel: 'noopener' }, 'ScotlandsPeople'),
        ', where the images may be consulted. Transcriptions and editorial matter are the work of ',
        'this project. Crown copyright material appears by permission.')));
}

/* ---------------------------------------------------------------- contents */

async function initContents() {
  const root = $('#contents');
  try {
    const volId = await resolveVolume();
    const index = await getJSON(`data/${volId}/index.json`);
    threadVolume(volId); markNav();
    root.replaceChildren(
      el('div', { class: 'page-head' },
        el('div', { class: 'eyebrow' }, 'Read'),
        el('h1', {}, 'Contents'),
        el('p', { class: 'lede' },
          `Every one of the ${index.pages.length} transcribed openings, in the order the clerk `,
          'wrote them, grouped by the year its minutes begin.')),
      renderContents(volId, index),
      renderFooter());
  } catch (err) {
    root.replaceChildren(errorCard(err, 'the contents'));
  }
}

function renderContents(volId, index) {
  const body = el('div', { class: 'page-body' });
  if (!index.pages.length) { body.append(el('p', { class: 'empty' }, 'Nothing transcribed yet.')); return body; }
  for (const g of groupByYear(index.pages, index.year_sections)) {
    const list = el('ul', { class: 'page-list' });
    for (const p of g.pages) list.append(el('li', {}, pageRow(volId, p)));
    body.append(el('div', { class: 'year-group' },
      el('h3', {}, g.year != null ? String(g.year) : 'Undated'),
      list));
  }
  return body;
}

function groupByYear(pages, yearSections) {
  const boundaries = Object.entries(yearSections || {})
    .map(([y, n]) => ({ year: parseInt(y, 10), start: n }))
    .sort((a, b) => a.start - b.start);
  const yearFor = (p) => {
    if (p.year != null) return p.year;
    let y = null;
    for (const b of boundaries) if (p.image_number >= b.start) y = b.year;
    return y;
  };
  const map = new Map();
  for (const p of pages) {
    const y = yearFor(p);
    if (!map.has(y)) map.set(y, []);
    map.get(y).push(p);
  }
  return [...map.entries()]
    .sort((a, b) => (a[0] ?? 1e9) - (b[0] ?? 1e9))
    .map(([year, ps]) => ({ year, pages: ps.sort((a, b) => (a.image_number || 0) - (b.image_number || 0)) }));
}

/* Titles read "CH2/341/1 — Image 47 (folios 46v–47), Jan–Mar 1643 — routine
   business; …". The reference and image number are already columns here, so
   show only the descriptive tail. */
function pageGloss(title) {
  if (!title) return '';
  const parts = String(title).split('—');
  return (parts.length > 2 ? parts.slice(2).join('—') : parts[parts.length - 1]).trim();
}

function pageRow(volId, p) {
  const folios = Array.isArray(p.folios_ref) ? `f. ${p.folios_ref.join('–')}` : '';
  return el('a', { class: 'page-row', href: viewerHref(volId, p.slug) },
    el('span', { class: 'imgno' }, `${p.image_number ?? '?'}`),
    el('span', { class: 'pt' },
      el('span', { class: 't' }, pageGloss(p.title) || p.slug),
      el('span', { class: 's' }, [folios, prettyDate(p.sitting_date)].filter(Boolean).join(' · '))),
    el('span', { class: 'side' },
      p.image_available ? el('span', { class: 'badge' }, 'image') : null,
      confBadge(p.confidence)));
}

/* ------------------------------------------------------------------ browse */
/* The full index. 662 people would bury the overview, so they live here behind
   a tab strip and a type-to-filter box. Rows carry the manuscript spelling
   variants, the folio span and a mention-density strip, so the index reads as
   evidence rather than a wall of names.

   Themes are the exception: they are tags applied per opening, not entities
   with pages of their own, so they render as flat tags and nothing about them
   looks clickable. */

const BROWSE_TABS = [
  { kind: 'all', label: 'All', hint:
    'Every person, place and controversy the transcribed openings name, consolidated across the whole run of minutes.' },
  { kind: 'event', label: 'Events', hint:
    'Storylines reconstructed across the volume — each written up and cited to the openings it came from.' },
  { kind: 'person', label: 'People', hint:
    'Every person the minutes name. Spelling variants are merged, so one person is one page however the clerk wrote them.' },
  { kind: 'place', label: 'Places', hint:
    'Parishes, lands, towns and countries named in the record.' },
  { kind: 'topic', label: 'Themes', hint:
    'The subject tags applied to each opening as it was transcribed — the raw vocabulary behind the charts. These are tags rather than pages: follow a person, place or event to read the record itself.' },
];

const BROWSE = { volId: null, rows: [], topics: [], kind: 'all', q: '', limit: 60 };

async function initBrowse() {
  const root = $('#browse');
  try {
    const volId = await resolveVolume();
    BROWSE.volId = volId;
    threadVolume(volId); markNav();
    // ?kind= selects a tab; ?q= pre-fills the filter, which is how the overview
    // links straight to a surname.
    const wanted = qs('kind') || qs('type');
    BROWSE.kind = BROWSE_TABS.some((t) => t.kind === wanted) ? wanted : 'all';
    BROWSE.q = qs('q') || '';
    root.replaceChildren(el('div', { class: 'spinner' }, 'Loading the index…'));
    const [rows, index] = await Promise.all([
      loadSearchRows(volId),
      getJSON(`data/${volId}/index.json`),
    ]);
    BROWSE.rows = rows;
    BROWSE.topics = index.topics || [];
    renderBrowse(root, index);
  } catch (err) {
    root.replaceChildren(errorCard(err, 'index'));
  }
}

function browseFiltered() {
  const q = BROWSE.q.trim().toLowerCase();
  let rows = BROWSE.rows;
  if (BROWSE.kind !== 'all' && BROWSE.kind !== 'topic') rows = rows.filter((r) => r.kind === BROWSE.kind);
  if (!q) return rows;
  return rows.filter((r) => searchRank(r, q) >= 0)
    .sort((a, b) => searchRank(a, q) - searchRank(b, q) || b.count - a.count);
}

function renderBrowse(root, index) {
  const counts = { all: BROWSE.rows.length, person: 0, place: 0, event: 0, topic: BROWSE.topics.length };
  for (const r of BROWSE.rows) counts[r.kind]++;

  const body = el('div', {});
  const foot = el('div', { class: 'rec-foot' });
  const hint = el('p', { class: 'browse-hint' });

  const filter = el('input', {
    class: 'rec-filter', type: 'search', value: BROWSE.q,
    'aria-label': 'Filter the index', autocomplete: 'off', spellcheck: 'false',
  });
  filter.addEventListener('input', () => { BROWSE.q = filter.value; BROWSE.limit = 60; draw(); });

  const tabs = el('div', { class: 'tabstrip', role: 'tablist' });
  const drawTabs = () => tabs.replaceChildren(...BROWSE_TABS.map((t) => el('button', {
    class: 'tab' + (t.kind === BROWSE.kind ? ' active' : ''),
    role: 'tab', 'aria-selected': t.kind === BROWSE.kind ? 'true' : 'false',
    onclick: () => {
      BROWSE.kind = t.kind; BROWSE.limit = 60;
      history.replaceState(null, '',
        `browse.html?vol=${encodeURIComponent(BROWSE.volId)}&kind=${t.kind}`
        + (BROWSE.q ? `&q=${encodeURIComponent(BROWSE.q)}` : ''));
      drawTabs(); draw();
    },
  }, t.label, el('span', { class: 'tab-n' }, String(counts[t.kind])))));

  const draw = () => {
    const tab = BROWSE_TABS.find((t) => t.kind === BROWSE.kind);
    hint.textContent = tab.hint;
    filter.placeholder = BROWSE.kind === 'topic'
      ? `Filter ${counts.topic} themes…`
      : 'Filter by name or variant…';

    // Themes: flat tags, no rows, no links.
    if (BROWSE.kind === 'topic') {
      const q = BROWSE.q.trim().toLowerCase();
      const hits = BROWSE.topics.filter((t) => !q || cleanEntity(t.name).toLowerCase().includes(q));
      body.replaceChildren(
        hits.length
          ? el('div', { class: 'chips', style: 'padding-top:18px' },
              ...hits.map((t) => el('span', { class: 'chip tag' },
                cleanEntity(t.name), el('span', { class: 'n' }, t.count))))
          : el('p', { class: 'empty', style: 'padding:34px 8px' }, `Nothing matches “${BROWSE.q.trim()}”.`));
      foot.replaceChildren(
        el('span', {}, `${hits.length} theme${hits.length === 1 ? '' : 's'}`),
        el('span', { class: 'spacer' }),
        el('span', { class: 'sorted' }, 'Tags, not pages — follow a person, place or event instead'));
      return;
    }

    const rows = browseFiltered();
    const shown = rows.slice(0, BROWSE.limit);
    body.replaceChildren(
      el('div', { class: 'rec-cols' },
        el('span', {}, 'Name & variants'),
        el('span', { class: 'c-kind' }, 'Kind'),
        el('span', { class: 'c-span' }, 'Folio span'),
        el('span', { class: 'c-den' }, 'Mentions across the volume'),
        el('span', { class: 'r' }, 'Count')),
      ...(shown.length
        ? shown.map((r) => el('a', { class: 'rec-row', href: entityHref(BROWSE.volId, r.kind, r.slug) },
            el('span', {},
              el('span', { class: 'nm' }, r.name),
              r.variants.length ? el('span', { class: 'var' }, r.variants.slice(0, 3).join(' · ')) : null),
            el('span', { class: 'kind' }, KIND_SHORT[r.kind]),
            el('span', { class: 'span' }, r.span || ''),
            denStrip(r.den, r.kind === 'place' ? 'alt' : null) || el('span', { class: 'den' }),
            el('span', { class: 'ct' }, r.count)))
        : [el('p', { class: 'empty', style: 'padding:34px 8px' }, `Nothing matches “${BROWSE.q.trim()}”.`)]));

    foot.replaceChildren(
      el('span', {}, `Showing ${shown.length} of ${rows.length} record${rows.length === 1 ? '' : 's'}`),
      el('span', { class: 'spacer' }),
      rows.length > shown.length
        ? el('button', { class: 'show-more', onclick: () => { BROWSE.limit += 120; draw(); } },
            `Show ${Math.min(120, rows.length - shown.length)} more →`)
        : el('span', { class: 'sorted' }, BROWSE.q ? 'Sorted by relevance' : 'Sorted by mention count'));
  };

  root.replaceChildren(
    el('div', { class: 'page-head' },
      el('div', { class: 'rec-head' },
        el('div', {},
          el('div', { class: 'eyebrow' }, 'Index'),
          el('h1', {}, 'Everyone and everything in the volume'),
          el('p', { class: 'lede' },
            `Every name, place, theme and controversy the ${index.transcribed_count} transcribed `,
            'openings contain. The filter matches manuscript spellings too, so ',
            el('em', {}, 'M’Kie'), ' finds ', el('em', {}, 'Mackie'), '.')),
        el('div', {}, filter))),
    el('div', { class: 'page-body' }, tabs, hint, body, foot),
    renderFooter());

  drawTabs();
  draw();
}


/* ------------------------------------------------------------------ viewer */

const VIEWER = { volId: null, index: null, order: [], pos: 0, mode: 'both', lookup: null };

/* Page front matter records a name as the clerk wrote it; the builder merges
   spellings onto one canonical entity. Normalise both ends the same way — drop
   editorial brackets, fold to letters and digits — so the two meet. */
function entityKey(name) {
  return cleanEntity(name).toLowerCase()
    .replace(/\[[^\]]*\]/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
}

/* Built from index.json, which the viewer has already fetched — no extra
   round trip just to link the names on a page. */
function entityLookup(index) {
  const m = new Map();
  for (const [kind, arr] of [['person', index.people], ['place', index.places], ['event', index.events]]) {
    for (const e of arr || []) {
      const k = entityKey(e.name);
      if (k && !m.has(k)) m.set(k, { kind, slug: e.slug, count: e.count });
    }
  }
  return m;
}

async function initViewer() {
  const root = $('#viewer');
  try {
    const volId = await resolveVolume();
    if (!volId) { root.replaceChildren(errorCard(null, 'viewer')); return; }
    const index = await getJSON(`data/${volId}/index.json`);
    VIEWER.volId = volId;
    VIEWER.index = index;
    VIEWER.order = index.pages.slice().sort((a, b) => (a.image_number || 0) - (b.image_number || 0));
    VIEWER.lookup = entityLookup(index);
    threadVolume(volId); markNav();
    if (!VIEWER.order.length) {
      root.replaceChildren(el('div', { class: 'callout' }, 'This volume has no transcribed pages yet.'));
      return;
    }
    const wanted = qs('img');
    const at = VIEWER.order.findIndex((p) => p.slug === wanted);
    VIEWER.pos = at >= 0 ? at : 0;
    document.addEventListener('keydown', onKey);
    await loadCurrent();
  } catch (err) {
    root.replaceChildren(errorCard(err, 'viewer'));
  }
}

let currentPage = null;

function onKey(e) {
  if (SEARCH.open) return;
  if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
  if (e.key === 'ArrowLeft') go(-1);
  else if (e.key === 'ArrowRight') go(1);
}

function go(delta) {
  const next = VIEWER.pos + delta;
  if (next < 0 || next >= VIEWER.order.length) return;
  VIEWER.pos = next;
  loadCurrent();
}

async function loadCurrent() {
  const meta = VIEWER.order[VIEWER.pos];
  const page = await getJSON(`data/${VIEWER.volId}/pages/${meta.slug}.json`);
  currentPage = page;
  history.replaceState(null, '', viewerHref(VIEWER.volId, meta.slug));
  document.title = `${pageGloss(page.title) || meta.slug} — Stranraer Presbytery Archive`;
  renderViewer(page);
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function renderViewer(page) {
  const root = $('#viewer');
  const hasPrev = VIEWER.pos > 0;
  const hasNext = VIEWER.pos < VIEWER.order.length - 1;

  const select = el('select', {
    class: 'page-select', 'aria-label': 'Jump to an opening',
    onchange: (e) => { VIEWER.pos = +e.target.value; loadCurrent(); },
  });
  VIEWER.order.forEach((p, i) => select.append(
    el('option', { value: i, selected: i === VIEWER.pos ? 'selected' : null },
      `${p.image_number ?? '?'} — ${pageGloss(p.title) || p.slug}`)));

  const folios = Array.isArray(page.folios_ref) ? `f. ${page.folios_ref.join('–')}` : `img ${page.image_number}`;

  const toolbar = el('div', { class: 'v-toolbar' },
    el('div', { class: 'v-toolbar-inner' },
      el('div', { class: 'pager' },
        el('button', { class: 'btn', disabled: hasPrev ? null : 'disabled',
          'aria-label': 'Previous opening', onclick: () => go(-1) }, '←'),
        el('button', { class: 'btn', disabled: hasNext ? null : 'disabled',
          'aria-label': 'Next opening', onclick: () => go(1) }, '→')),
      el('div', { class: 'v-where' },
        el('div', { class: 'fol' }, folios),
        el('div', { class: 'meta' },
          `Opening ${VIEWER.pos + 1} of ${VIEWER.order.length}`,
          page.sitting_date ? ` · ${prettyDate(page.sitting_date)}` : '',
          VIEWER.index.place ? ` · ${String(VIEWER.index.place).split(',')[0]}` : '')),
      el('span', { class: 'spacer' }),
      select,
      el('div', { class: 'segmented', role: 'group', 'aria-label': 'Transcription mode' },
        modeBtn('Diplomatic', 'diplomatic'),
        modeBtn('Modernised', 'modern'),
        modeBtn('Both', 'both')),
      el('span', { class: 'hintkeys' }, '← → to page')));

  const split = el('div', { class: 'v-split' },
    renderImagePane(page),
    renderTextPane(page));

  root.replaceChildren(toolbar, split, renderFooter());
  ensureLightbox();
}

function modeBtn(label, mode) {
  return el('button', { class: VIEWER.mode === mode ? 'active' : '',
    'aria-pressed': VIEWER.mode === mode ? 'true' : 'false',
    onclick: () => { VIEWER.mode = mode; renderViewer(currentPage); } }, label);
}

function renderImagePane(page) {
  const img = page.image || {};
  const licensed = VIEWER.order.filter((p) => p.image_available);
  const licIndex = licensed.findIndex((p) => p.slug === page.slug);

  const plate = img.available && img.href
    ? el('div', { class: 'v-plate' },
        el('img', {
          src: img.href, loading: 'lazy',
          alt: `Manuscript opening ${page.image_number}`,
          onclick: (e) => openLightbox(e.target.src),
        }))
    : el('div', { class: 'v-plate' },
        el('div', { class: 'locked' },
          el('div', { class: 'mark', 'aria-hidden': 'true' }, '⌸'),
          el('p', {},
            'This opening is outside the twenty images the National Records of Scotland ',
            'allowance lets us reproduce. The original is free to view on ScotlandsPeople ',
            'once you are signed in — open it in a second tab and read the two side by side.'),
          img.source_url
            ? el('a', { class: 'btn', href: img.source_url, target: '_blank', rel: 'noopener' },
                'Open on ScotlandsPeople ↗')
            : el('span', { class: 'empty' }, 'Source link unavailable.')));

  return el('div', { class: 'v-image' },
    el('div', { class: 'sticky' },
      plate,
      el('div', { class: 'v-cap' },
        el('span', { class: 'lic' },
          img.available ? `Licensed image ${licIndex + 1} of ${licensed.length}` : 'Not reproduced here'),
        el('span', { class: 'spacer' }),
        img.available
          ? el('button', { class: 'enlarge', onclick: () => openLightbox(img.href) }, 'Enlarge ⤢')
          : null),
      el('p', { class: 'v-rights' },
        `National Records of Scotland, ${VIEWER.index.reference || ''}, reproduced by permission. `,
        'Crown copyright. Openings beyond the licensed twenty are available at ',
        el('a', { href: img.source_url || 'https://www.scotlandspeople.gov.uk/', target: '_blank', rel: 'noopener' },
          'ScotlandsPeople'), '.')));
}

/* Editorial apparatus. The corpus marks uncertainty three ways inside square
   brackets; give each a distinct, quiet treatment so the brackets read as
   apparatus rather than noise. */
function bracketClass(inner) {
  const s = inner.trim();
  if (!s || /^[.…—\-\s]*$/.test(s) || /^illeg/i.test(s) || /^blank/i.test(s)) return 'illeg';
  if (s === '?' || /\?$/.test(s)) return 'unc';
  return 'ed';
}

/* Render diplomatic text: bracketed apparatus classified, and the names the
   page's front matter records underlined in gold where they occur. Names are
   linked only in the list below — inside the transcription they stay marks,
   not links, so the reading line is unbroken. */
function renderDiplomatic(text, names) {
  const pats = (names || [])
    .map(cleanEntity).filter((n) => n.length >= 4)
    .sort((a, b) => b.length - a.length)
    .slice(0, 40)
    .map((n) => esc(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const nameRe = pats.length ? new RegExp(`(${pats.join('|')})`, 'g') : null;

  return String(text).split(/(\[[^\]]*\])/g).map((part) => {
    if (/^\[[^\]]*\]$/.test(part)) {
      return `<span class="${bracketClass(part.slice(1, -1))}">${esc(part)}</span>`;
    }
    const safe = esc(part);
    return nameRe ? safe.replace(nameRe, '<span class="ent">$1</span>') : safe;
  }).join('');
}

function renderTextPane(page) {
  const showDip = VIEWER.mode !== 'modern';
  const showMod = VIEWER.mode !== 'diplomatic';
  const names = [...(page.people || []), ...(page.places || [])];

  const blocks = [];
  for (const f of page.folios || []) {
    blocks.push(el('div', { class: 'folio-block' },
      el('h3', { class: 'folio-title' }, f.label || 'Folio'),
      f.confidence ? el('div', { class: 'mono' }, `Reading confidence: ${f.confidence}`) : null,
      f.intro ? el('div', { class: 'folio-intro' }, f.intro) : null,
      showDip && f.diplomatic
        ? el('div', { class: 'diplomatic', html: renderDiplomatic(f.diplomatic, names) })
        : null,
      showMod && f.modern
        ? el('div', {},
            blockLabel('Modernised reading'),
            el('div', { class: 'modern', html: renderMarkdown(f.modern) }))
        : null));
  }
  if (!blocks.length) blocks.push(el('p', { class: 'empty' }, 'No transcription parsed for this opening.'));

  const notes = page.notes
    ? el('div', { class: 'notes' },
        el('details', { class: 'notes-details' },
          el('summary', {}, 'Notes & context'),
          el('div', { class: 'prose', html: renderMarkdown(resolveWikiLinks(page.notes, VIEWER.volId)) })))
    : null;

  return el('div', { class: 'v-text' },
    el('div', { class: 'block-label' },
      el('span', {}, showDip ? 'Diplomatic transcription' : 'Modernised reading'),
      el('span', { class: 'spacer' }),
      // Per-folio reading confidence is a feature of the work, so it is stated.
      // The internal draft/review workflow status is not the reader's business.
      el('span', { class: 'n' }, confSummary(page.confidence)
        ? `Reading confidence: ${confSummary(page.confidence)}` : '')),
    showDip ? apparatusKey() : null,
    ...blocks,
    renderPageMentions(page),
    notes);
}

function apparatusKey() {
  const k = (cls, mark, label) => el('span', { class: 'k' },
    el('span', { class: `s ${cls}` }, mark), ' ', label);
  return el('div', { class: 'apparatus' },
    el('span', { class: 'eyebrow faint' }, 'Apparatus'),
    k('ed', '[expansion]', 'editorial expansion'),
    k('unc', '[reading?]', 'uncertain'),
    k('illeg', '[illeg.]', 'not legible'),
    k('ent', 'name', 'indexed entity'));
}

function renderPageMentions(page) {
  const lookup = VIEWER.lookup || new Map();
  const rows = [];
  const add = (kind, items) => {
    for (const raw of items || []) {
      const name = cleanEntity(raw);
      const hit = lookup.get(entityKey(name));
      const kids = [
        el('span', { class: 'kind' }, KIND_SHORT[kind]),
        el('span', { class: 'nm' }, name),
      ];
      rows.push(hit
        ? el('a', { class: 'mention-row', href: entityHref(VIEWER.volId, hit.kind, hit.slug) }, ...kids,
            el('span', { class: 'note' }, `${hit.count} opening${hit.count === 1 ? '' : 's'} in all`))
        : el('div', { class: 'mention-row' }, ...kids));
    }
  };
  add('person', page.people);
  add('place', page.places);
  add('event', page.events);

  const wrap = el('div', { class: 'ent-block', id: 'page-mentions', style: 'margin-top:38px' },
    blockLabel('Mentioned on this opening'));
  if (!rows.length) wrap.append(el('p', { class: 'empty' }, 'No entities recorded for this opening.'));
  else wrap.append(...rows);

  // Themes are tags applied per opening, not entities with pages — render them
  // flat so nothing looks clickable that isn't.
  if ((page.topics || []).length) {
    wrap.append(el('div', { style: 'margin-top:22px' },
      el('div', { class: 'eyebrow faint', style: 'margin-bottom:10px' }, 'Themes'),
      el('div', { class: 'chips' },
        ...page.topics.map((t) => el('span', { class: 'chip tag' }, cleanEntity(t))))));
  }
  return wrap;
}

/* lightbox */
function ensureLightbox() {
  if ($('#lightbox')) return;
  const lb = el('div', { class: 'lightbox', id: 'lightbox', onclick: () => lb.classList.remove('open') },
    el('img', { src: '', alt: 'Manuscript opening, enlarged' }));
  document.body.append(lb);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') lb.classList.remove('open'); });
}
function openLightbox(src) {
  const lb = $('#lightbox');
  if (!lb || !src) return;
  $('img', lb).src = src;
  lb.classList.add('open');
}

/* ------------------------------------------------------------------ entity */

const KIND_LABEL = { person: 'Persons', place: 'Places', event: 'Events' };

async function initEntity() {
  const root = $('#entity');
  const kind = qs('kind');
  const slug = qs('slug');
  try {
    const volId = await resolveVolume();
    threadVolume(volId); markNav();
    if (!kind || !slug) { root.replaceChildren(el('p', { class: 'empty' }, 'No record specified.')); return; }
    const [e, index] = await Promise.all([
      getJSON(`data/${volId}/entities/${kind}/${slug}.json`),
      getJSON(`data/${volId}/index.json`),
    ]);
    document.title = `${cleanEntity(e.name)} — Stranraer Presbytery Archive`;
    root.replaceChildren(renderEntity(volId, e, index));
  } catch (err) {
    root.replaceChildren(errorCard(err, 'this record'));
  }
}

/* Density for an entity page is computed here rather than read from the
   summary index, so a deep link works without loading the 878-row index. */
function denFromMentions(mentions, totalImages, n = 24) {
  const den = new Array(n).fill(0);
  for (const m of mentions || []) {
    const num = m.image_number || slugNumber(m.slug);
    if (!num) continue;
    den[Math.min(n - 1, Math.max(0, Math.floor(((num - 1) / (totalImages || 1)) * n)))]++;
  }
  return den;
}

function renderEntity(volId, e, index) {
  const mentions = e.mentions || [];
  const years = mentions.map((m) => m.year).filter(Boolean);
  const folios = mentions.map((m) => m.folios_ref).filter(Boolean);
  const span = folios.length ? `f. ${folios[0][0]} – f. ${folios[folios.length - 1].slice(-1)[0]}` : null;
  const variants = (e.variants || []).map(cleanEntity).filter((v) => v !== cleanEntity(e.name));

  const facts = [
    `${e.count} opening${e.count === 1 ? '' : 's'}`,
    years.length ? `Active ${yearRange([Math.min(...years), Math.max(...years)])}` : null,
    span,
  ].filter(Boolean);

  const head = el('div', { class: 'entity-head' },
    el('h1', {}, cleanEntity(e.name)),
    variants.length ? el('p', { class: 'variants' }, variants.join(' · ')) : null,
    el('div', { class: 'facts' },
      ...facts.flatMap((f, i) => i ? [el('span', { class: 'dot' }, '·'), el('span', {}, f)] : [el('span', {}, f)])));

  const narrative = e.narrative
    ? el('div', { class: 'narrative', html: renderMarkdown(resolveWikiLinks(e.narrative, volId)) })
    : el('div', { class: 'narrative' },
        el('p', {},
          'No narrative has been written for this ', KIND_LABEL[e.kind] ? e.kind : 'record',
          ' yet. What follows is the evidence trail: every opening in which the name appears, ',
          'with links into the manuscript.'));

  const density = el('div', { class: 'ent-block' },
    blockLabel('Mention density across the volume'),
    denStrip(denFromMentions(mentions, index.total_images), 'tall'),
    el('div', { class: 'den-axis' },
      ...Object.keys(index.year_sections || {}).filter((_, i, a) => i % Math.ceil(a.length / 7) === 0)
        .map((y) => el('span', {}, y))));

  // Kin ties the manuscript itself states, with a citation to the opening.
  const kin = (e.kin || []).map((k) => el('div', { class: 'kin-row' },
    el('span', { class: 'rel' }, k.relation),
    el('span', { class: 'nm' }, k.slug
      ? el('a', { href: entityHref(volId, 'person', k.slug) }, cleanEntity(k.name))
      : cleanEntity(k.name)),
    k.cite != null
      ? el('a', { class: 'src', href: viewerHref(volId, `img_${String(k.cite).padStart(4, '0')}`) }, `img ${k.cite}`)
      : el('span', { class: 'src' }, ''),
    k.note ? el('span', { class: 'note' }, k.note) : null));
  const kinBlock = kin.length
    ? el('div', { class: 'ent-block' },
        blockLabel('Kinship & designation'),
        ...kin,
        el('p', { class: 'caveat', style: 'margin-top:14px' },
          'Relationships as the minutes themselves state them — the record gives fragments, ' +
          'not pedigrees. Each is cited to the opening that names it.'))
    : null;

  // Evidence trail: every opening, most recent first is wrong for a volume you
  // read forwards, so keep manuscript order.
  const SHOWN = 8;
  const evidence = el('div', {});
  const drawEvidence = (limit) => {
    evidence.replaceChildren(...mentions.slice(0, limit).map((m) => el('a', {
      class: 'evid-row', href: viewerHref(volId, m.slug),
    },
      el('span', {},
        el('span', { class: 'fol' }, Array.isArray(m.folios_ref) ? `f. ${m.folios_ref.join('–')}` : `img ${m.image_number}`),
        el('span', { class: 'date' }, prettyDate(m.sitting_date) || '')),
      el('span', { class: 'quote' }, pageGloss(m.title) || m.title || m.slug))));
  };
  drawEvidence(SHOWN);
  const evidHead = el('div', { class: 'block-label' },
    el('span', {}, 'Evidence trail'),
    el('span', { class: 'n' }, `${Math.min(SHOWN, mentions.length)} of ${mentions.length} shown`),
    el('span', { class: 'spacer' }));
  if (mentions.length > SHOWN) {
    evidHead.append(el('button', { class: 'more', onclick: (ev) => {
      drawEvidence(mentions.length);
      $('.n', evidHead).textContent = `all ${mentions.length} shown`;
      ev.target.remove();
    } }, `Show all ${mentions.length}`));
  }

  const glance = el('div', { class: 'glance' },
    el('span', { class: 'eyebrow faint' }, 'At a glance'),
    ...[
      ['Openings', e.count],
      ['Years active', years.length ? yearRange([Math.min(...years), Math.max(...years)]) : '—'],
      ['Events present at', `${(e.related_events || []).length} of ${index.events.length}`],
      ['People alongside', (e.related_people || []).length],
      ['Places alongside', (e.related_places || []).length],
    ].map(([k, v]) => el('div', { class: 'g-row' },
      el('span', { class: 'k' }, k), el('span', { class: 'v' }, String(v)))));

  const asideList = (label, items, max = 6) => {
    if (!items || !items.length) return null;
    return el('div', { class: 'aside-block' },
      el('div', { class: 'lbl' }, label),
      ...items.slice(0, max).map((r) => {
        const kids = [el('span', { class: 'nm' }, cleanEntity(r.name)),
          el('span', { class: 'n' }, `${r.count} together`)];
        return r.slug && r.kind
          ? el('a', { class: 'aside-row', href: entityHref(volId, r.kind, r.slug) }, ...kids)
          : el('div', { class: 'aside-row' }, ...kids);
      }));
  };

  const topics = (e.topics || []).slice(0, 12);

  return el('div', {},
    el('div', { class: 'page-body', style: 'padding-top:40px' },
    el('div', { class: 'crumbs' },
      el('a', { href: `browse.html?vol=${encodeURIComponent(volId)}&kind=${e.kind}` }, 'Index'),
      el('span', { class: 'sep' }, '/'),
      el('span', {}, KIND_LABEL[e.kind] || 'Records'),
      el('span', { class: 'sep' }, '/'),
      el('span', { class: 'here' }, cleanEntity(e.name))),
    el('div', { class: 'entity-grid' },
      el('div', { class: 'entity-main' },
        head, narrative, density, kinBlock,
        el('div', { class: 'ent-block' }, evidHead, evidence)),
      el('aside', { class: 'entity-aside' },
        glance,
        asideList('Appears with', [...(e.related_people || []), ...(e.related_places || [])]
          .sort((a, b) => b.count - a.count), 8),
        asideList('Events', e.related_events, 5),
        topics.length
          ? el('div', { class: 'aside-block' },
              el('div', { class: 'lbl' }, 'Recurring topics'),
              el('div', { class: 'chips', style: 'margin-top:10px' },
                ...topics.map((t) => el('span', { class: 'chip tag' },
                  cleanEntity(t.name), el('span', { class: 'n' }, t.count)))))
          : null,
        el('p', { class: 'caveat' },
          'Designations in the minutes are occupational, not genealogical, and spelling varies ',
          'from clerk to clerk. Entries sharing a name may conflate more than one person.')))),
    renderFooter());
}

/* ---------------------------------------------------------------- glossary */

async function initGlossary() {
  const root = $('#glossary');
  try {
    const volId = await resolveVolume();
    threadVolume(volId); markNav();
    const g = await getJSON(`data/${volId}/glossary.json`);
    root.replaceChildren(
      el('div', { class: 'page-head' },
        el('div', { class: 'eyebrow' }, 'Reference'),
        el('h1', {}, g.title || 'Glossary'),
        el('p', { class: 'lede' },
          `${g.terms.length} term${g.terms.length === 1 ? '' : 's'} — the Scots, Latin and `,
          'ecclesiastical-procedural vocabulary that recurs across the minutes.')),
      el('div', { class: 'page-body' },
        el('div', { class: 'glossary-list' },
          ...g.terms.map((t) => el('div', { class: 'glossary-term', id: t.slug },
            el('h3', {}, t.term),
            el('div', { class: 'prose', html: renderMarkdown(resolveWikiLinks(t.definition, g.volume)) }))))),
      renderFooter());
  } catch (err) {
    root.replaceChildren(errorCard(err, 'the glossary'));
  }
}

/* -------------------------------------------------------------------- map */

/* Schematic cartography of the Presbytery of Stranraer (the Rhins of
   Galloway) + the Glenluce charges and neighbouring Wigtown. Coordinates are
   hand-placed in the SVG's 640x840 space from the parishes' real relative
   positions — this is presentation geography, deliberately kept out of the
   record-data pipeline. `slug` joins each parish to its place-entity page and
   mention count (from index.json). `kind`: 'rhins' = a parish of this
   presbytery; 'neighbour' = context. */
const MAP_GEO = {
  viewBox: '0 0 640 840',
  parishes: [
    { name: 'New Luce',    slug: 'new-kirk-of-glenluce', x: 360, y: 160, kind: 'rhins' },
    { name: 'Kirkcolm',    slug: 'kirkcolm',   x: 150, y: 148, kind: 'rhins' },
    { name: 'Leswalt',     slug: 'leswalt',    x: 148, y: 270, kind: 'rhins' },
    { name: 'Inch',        slug: 'inch',       x: 256, y: 250, kind: 'rhins' },
    { name: 'Stranraer',   slug: 'stranraer',  x: 210, y: 330, kind: 'rhins' },
    { name: 'Portpatrick', slug: 'portpatrick',x: 118, y: 400, kind: 'rhins' },
    { name: 'Portmontgomery', slug: 'portmontgomery', x: 118, y: 476, kind: 'rhins' },
    { name: 'Stoneykirk',  slug: 'stoneykirk', x: 196, y: 512, kind: 'rhins' },
    { name: 'Kirkmaiden',  slug: 'kirkmaiden', x: 210, y: 720, kind: 'rhins' },
    { name: 'Glenluce',    slug: 'glenluce',   x: 340, y: 368, kind: 'rhins' },
    { name: 'Wigtown',     slug: 'wigtown',    x: 540, y: 350, kind: 'neighbour' },
  ],
  // Stylized landmass drawn tonally (no bright blue) for an engraved-map feel.
  // Luce Bay is carved into the outline itself as a real southern bay; Loch
  // Ryan is overlaid as a narrow northern sea inlet with Stranraer at its head.
  land: 'M96 150 C110 110 140 88 190 82 C260 74 330 78 396 100 '
      + 'C480 118 556 150 594 232 C608 300 600 356 566 408 '
      + 'C532 452 486 486 456 520 C444 556 434 604 428 646 '        // SE coast + east shore of Luce Bay
      + 'C388 588 372 512 352 460 C344 446 326 446 318 460 '        // up to the bay head (below Glenluce)
      + 'C300 512 290 588 282 646 C276 688 262 716 244 744 '        // down the west shore of the bay
      + 'C226 772 202 782 184 762 C166 742 176 668 164 604 '        // round the Mull of Galloway (Kirkmaiden)
      + 'C150 548 108 500 88 452 C72 388 68 300 74 236 '            // west coast (Irish Sea)
      + 'C80 190 84 166 96 150 Z',
  lochRyan: 'M160 56 C156 150 176 246 200 304 C224 246 238 150 234 62 '
          + 'C218 50 176 48 160 56 Z',
  luceBay: null,
};

async function initMap() {
  const root = $('#map');
  try {
    const volId = await resolveVolume();
    if (!volId) { root.replaceChildren(el('p', { class: 'empty' }, 'No volume available.')); return; }
    threadVolume(volId); markNav();
    const index = await getJSON(`data/${volId}/index.json`);
    root.replaceChildren(renderMap(volId, index));
  } catch (err) {
    root.replaceChildren(el('div', { class: 'callout' },
      el('b', {}, 'Could not load the map. '),
      'Run ', el('code', {}, 'python scripts/build_site.py'), ' and open over http. ',
      el('br'), esc(err.message)));
  }
}

function renderMap(volId, index) {
  const counts = {};
  for (const p of index.places || []) counts[p.slug] = p.count;
  const geo = MAP_GEO;
  const rhins = geo.parishes.filter((p) => counts[p.slug] || p.kind === 'rhins');
  const maxCount = Math.max(1, ...rhins.map((p) => counts[p.slug] || 0));
  const rFor = (c) => 7 + Math.sqrt(c || 0) / Math.sqrt(maxCount) * 23;
  const opFor = (c) => 0.28 + 0.62 * ((c || 0) / maxCount);

  // Build the SVG as a string (createElementNS avoided; one innerHTML set).
  const markers = geo.parishes.map((p) => {
    const c = counts[p.slug] || 0;
    const r = rFor(c);
    const neigh = p.kind === 'neighbour';
    const fill = neigh ? 'var(--ink3)' : 'var(--accent)';
    const href = `entity.html?vol=${encodeURIComponent(volId)}&kind=place&slug=${encodeURIComponent(p.slug)}`;
    const labelDy = -(r + 7);
    return `<a href="${href}" class="map-parish" aria-label="${esc(p.name)}, ${c} openings">
      <circle cx="${p.x}" cy="${p.y}" r="${r.toFixed(1)}" fill="${fill}" fill-opacity="${opFor(c).toFixed(2)}"
        stroke="${fill}" stroke-width="1.4"></circle>
      <circle cx="${p.x}" cy="${p.y}" r="2.4" fill="${fill}"></circle>
      <text x="${p.x}" y="${p.y + labelDy}" text-anchor="middle" class="map-label${neigh ? ' neigh' : ''}">${esc(p.name)}</text>
      <text x="${p.x}" y="${p.y + labelDy + 14}" text-anchor="middle" class="map-count">${c || '—'}</text>
    </a>`;
  }).join('');

  const svg = `<svg viewBox="${geo.viewBox}" class="map-svg" role="img" aria-label="Map of the parishes of the Presbytery of Stranraer">
    <rect x="0" y="0" width="640" height="840" fill="var(--map-sea)"></rect>
    <path d="${geo.land}" fill="var(--map-land)" stroke="var(--map-coast)" stroke-width="2"></path>
    ${geo.lochRyan ? `<path d="${geo.lochRyan}" fill="var(--map-sea)" stroke="var(--map-coast)" stroke-width="1.2"></path>` : ''}
    ${geo.luceBay ? `<path d="${geo.luceBay}" fill="var(--map-sea)" stroke="var(--map-coast)" stroke-width="1.2"></path>` : ''}
    <text x="204" y="200" class="map-water" transform="rotate(80 204 200)">Loch Ryan</text>
    <text x="352" y="574" class="map-water" text-anchor="middle">Luce Bay</text>
    <text x="60" y="340" class="map-water" transform="rotate(-90 60 340)">Irish Sea</text>
    <text x="602" y="486" class="map-water" text-anchor="end">the Machars →</text>
    ${markers}
  </svg>`;

  const head = el('div', { class: 'page-head' },
    el('div', { class: 'eyebrow' }, 'Map · the Rhins of Galloway'),
    el('h1', {}, 'The bounds of the presbytery'),
    el('p', { class: 'lede' },
      'The nine parishes of the Presbytery of Stranraer — the Rhins peninsula and the ' +
      'Glenluce charges to the east — with neighbouring Wigtown for context. Each marker ' +
      'is sized and shaded by how many openings name that place; click one to open its ' +
      'consolidated page. Positions are schematic.'));

  const wrap = el('div', { class: 'map-wrap' });
  wrap.innerHTML = svg;

  const legend = el('div', { class: 'map-legend' },
    el('span', { class: 'lbl' }, 'Marker size = openings that name the place'),
    el('div', { class: 'chips' },
      ...index.places.filter((p) => MAP_GEO.parishes.some((g) => g.slug === p.slug))
        .sort((a, b) => b.count - a.count)
        .map((p) => el('a', { class: 'chip',
          href: `entity.html?vol=${encodeURIComponent(volId)}&kind=place&slug=${encodeURIComponent(p.slug)}` },
          cleanEntity(p.name), el('span', { class: 'n' }, p.count)))));

  return el('div', {}, head,
    el('div', { class: 'page-body' }, el('div', { class: 'map-card' }, wrap), legend),
    renderFooter());
}

/* --------------------------------------------------------------- timeline */

/* National / covenanting-era events, dated to the month, for the timeline's
   upper track. Presentation context (not record data). `event` links a flag
   to a wiki event page where the volume documents the local reaction. */
const NATIONAL_EVENTS = [
  { t: 1643.67, label: 'Solemn League and Covenant', note: 'Scotland allies with the English Parliament' },
  { t: 1645.67, label: 'Philiphaugh', note: 'Montrose’s royalists routed; thanksgiving kept in the bounds' },
  { t: 1646.33, label: 'Charles I surrenders to the Scots' },
  { t: 1647.92, label: 'The Engagement', note: 'secret treaty to invade England for the King',
    event: 'the-post-engagement-purge-of-malignants' },
  { t: 1648.58, label: 'Preston', note: 'the Engager army destroyed' },
  { t: 1648.83, label: 'Covenant renewed', note: 'Solemn Acknowledgment; the purge of compliers',
    event: 'the-renewal-of-the-covenant-1648-1649' },
  { t: 1649.05, label: 'Charles I executed', note: '30 Jan 1649; the Act of Classes follows' },
  { t: 1650.67, label: 'Dunbar', note: 'Cromwell shatters the Scots army (3 Sep 1650)',
    event: 'the-dunbar-prisoners-relief' },
  { t: 1651.45, label: 'The Public Resolutions', note: 'readmitting malignants splits the Kirk',
    event: 'the-resolutioner-protester-schism' },
  { t: 1651.67, label: 'Worcester', note: 'the last Scots royalist army defeated' },
  { t: 1652.12, label: 'The Tender of Union', note: 'England moves to absorb Scotland',
    event: 'the-cromwellian-conquest-and-the-tender-of-union' },
];

const T_MIN = 1640.7, T_MAX = 1652.6;
const tx = (t) => ((t - T_MIN) / (T_MAX - T_MIN)) * 100;

async function initTimeline() {
  const root = $('#timeline');
  try {
    const volId = await resolveVolume();
    if (!volId) { root.replaceChildren(el('p', { class: 'empty' }, 'No volume available.')); return; }
    threadVolume(volId); markNav();
    const index = await getJSON(`data/${volId}/index.json`);
    root.replaceChildren(renderTimeline(volId, index));
  } catch (err) {
    root.replaceChildren(el('div', { class: 'callout' },
      el('b', {}, 'Could not load the timeline. '), esc(err.message)));
  }
}

function renderTimeline(volId, index) {
  // Volume "pulse": openings per year (page.year, falling back to year_sections).
  const groups = groupByYear(index.pages, index.year_sections)
    .filter((g) => g.year != null);
  const maxYear = Math.max(1, ...groups.map((g) => g.pages.length));
  const firstSlugForYear = (g) => g.pages[0] && g.pages[0].slug;

  const axis = el('div', { class: 'tl-axis' });
  // year gridlines + labels
  for (let y = 1641; y <= 1652; y++) {
    axis.append(el('div', { class: 'tl-year', style: `left:${tx(y)}%` },
      el('span', { class: 'tl-year-tick' }),
      el('span', { class: 'tl-year-lbl' }, String(y))));
  }

  // volume pulse: a bar per year under the axis
  const pulse = el('div', { class: 'tl-pulse' });
  for (const g of groups) {
    const h = 10 + Math.round((g.pages.length / maxYear) * 92);
    const left = tx(g.year), width = tx(g.year + 1) - tx(g.year);
    pulse.append(el('a', {
      class: 'tl-bar',
      href: `viewer.html?vol=${encodeURIComponent(volId)}&img=${encodeURIComponent(firstSlugForYear(g))}`,
      style: `left:${left}%; width:calc(${width}% - 4px); height:${h}px`,
      title: `${g.year}: ${g.pages.length} opening${g.pages.length === 1 ? '' : 's'}`,
    }, el('span', { class: 'tl-bar-n' }, g.pages.length)));
  }

  // National flags above the axis. Greedy lane-packing: sweeping left→right,
  // each flag takes the lowest lane whose previous flag is far enough away that
  // their cards can't collide; otherwise it starts a new (taller) lane. This
  // fans a dense cluster (1648–52) into a clean staircase instead of a pile-up.
  const MIN_SEP = 2.0;          // years; ~one card-width at the min chart width
  const laneLastT = [];
  const laneOf = {};
  NATIONAL_EVENTS.map((n, i) => ({ n, i })).sort((a, b) => a.n.t - b.n.t)
    .forEach(({ n, i }) => {
      let lane = laneLastT.findIndex((lt) => n.t - lt >= MIN_SEP);
      if (lane < 0) { lane = laneLastT.length; laneLastT.push(n.t); }
      else { laneLastT[lane] = n.t; }
      laneOf[i] = lane;
    });
  const maxLane = Math.max(0, ...Object.values(laneOf));
  // STEM_STEP must exceed the tallest card (~120px with a wrapped note + link)
  // so adjacent lanes never touch.
  const STEM_BASE = 92, STEM_STEP = 134, CARD_H = 128;
  const stemH = (lane) => STEM_BASE + lane * STEM_STEP;

  const flags = el('div', { class: 'tl-flags', style: `height:${stemH(maxLane) + CARD_H}px` });
  NATIONAL_EVENTS.forEach((n, i) => {
    const href = n.event ? `entity.html?vol=${encodeURIComponent(volId)}&kind=event&slug=${n.event}` : null;
    const card = el(href ? 'a' : 'div', {
      class: 'tl-flag',
      style: `left:${tx(n.t)}%; height:${stemH(laneOf[i])}px`,
      href,
    },
      el('span', { class: 'tl-flag-dot' }),
      el('span', { class: 'tl-flag-stem' }),
      el('span', { class: 'tl-flag-card' },
        el('b', {}, n.label),
        n.note ? el('span', { class: 'tl-flag-note' }, n.note) : null,
        n.event ? el('span', { class: 'tl-flag-go' }, 'see how the presbytery reacted →') : null));
    flags.append(card);
  });

  const chart = el('div', { class: 'tl-chart' }, flags, axis, pulse);

  const head = el('div', { class: 'page-head' },
    el('div', { class: 'eyebrow' }, 'Timeline · 1641–1652'),
    el('h1', {}, 'The record against the national storm'),
    el('p', { class: 'lede' },
      'The lower bars are the pulse of the presbytery — how many openings survive from each ' +
      'year. Above the line are the national convulsions of the covenanting revolution. ' +
      'The record visibly thickens as the crisis arrives: the purge of 1648–49, the ruin ' +
      'after Dunbar, and the schism of the final years. Flags with an arrow link to the ' +
      'presbytery’s own response.'));

  const legend = el('p', { class: 'hint', style: 'margin-top:18px' },
    'Bars link to the first opening of that year in the viewer; national flags with an arrow ' +
    'open the matching event page. Positions are to scale by date.');

  return el('div', {}, head,
    el('div', { class: 'page-body' }, el('div', { class: 'tl-card' }, chart), legend),
    renderFooter());
}

/* ---------------------------------------------------------------- charts */

/* One categorical ramp shared by the charts, the network and the map legend,
   so the four data views read as one system. Ordered by how often a slot gets
   used: oxblood and gold — the site's own accents — come first, then hues that
   hold their distinctness against a vellum ground. Two sets, because a ramp
   tuned for cream is muddy on near-black. */
const PALETTE_LIGHT = ['#7a2e2e', '#9a7b32', '#3f6f4a', '#41607d', '#74497e',
                       '#a85b4a', '#4f7f7a', '#8a6f3a', '#8f6a1c', '#556b7a'];
const PALETTE_DARK = ['#d98b76', '#c3a054', '#7bb98a', '#7fa6c8', '#b98cc4',
                      '#e0a08c', '#79b5ae', '#c2a26a', '#d9ad55', '#93a6b8'];

/* Read at draw time, not at module load, so redrawing after the theme toggle
   picks up the right ramp. */
const palette = () =>
  document.documentElement.getAttribute('data-theme') === 'dark' ? PALETTE_DARK : PALETTE_LIGHT;
const paletteAt = (i) => { const p = palette(); return p[((i % p.length) + p.length) % p.length]; };

/* First-match partition of every topic-mention into one thematic bucket, so
   the bars are a true distribution of what the court spent its time on. Order
   matters (a topic lands in the first bucket it matches). */
const WORK_CATEGORIES = [
  { key: 'Moral discipline', match: ['fornicat', 'adulter', 'incest', 'bigamy', 'paternit',
      'uncleann', 'cohabit', 'sabbath', 'drunken', 'alehouse', 'dicing', 'carding', 'slander',
      'calumny', 'defam', 'lying', 'witch', 'charming', 'riddle', 'divination', 'superstit',
      'scandal', 'repentance', 'sackcloth', 'satisfaction', 'purgation', 'penance', 'discipline',
      'excommunicat', 'contumacy', 'compurgation', 'usury', 'annualrent', 'clandestine', 'marriage'] },
  { key: 'Malignancy & the wars', match: ['malignan', 'engagement', 'covenant', 'protest',
      'resolution', 'union', 'levy', 'mobilis', 'committee-of-war', 'committee of war', 'western-assoc',
      'army', 'soldier', 'regiment', 'muster', 'quartering', 'montrose', 'seaforth', 'combat', 'duel',
      'assault', 'robbery', 'oppression', 'sedition', 'act of classes', 'act-of-classes', 'dunbar', 'cromwell'] },
  { key: 'Planting & kirk fabric', match: ['plant', 'admission', 'ordination', 'call', 'glebe',
      'manse', 'stipend', 'teind', 'mortification', 'kirk-repair', 'kirk fabric', 'kirk-fabric',
      'reparation', 'kirk-build', 'bridge', 'annexation', 'division', 'boundary', 'perambulation',
      'presentation', 'patronage', 'vacancy', 'transportation'] },
  { key: 'Poor, widows & orphans', match: ['poor', 'widow', 'orphan', 'refugee', 'charity',
      'contribution', 'collection', 'relief', 'beggar'] },
  { key: 'Ministry & examination', match: ['exercise', 'common-head', 'common head', 'privy-trial',
      'privy trial', 'visitation', 'testimonial', 'testificat', 'trial', 'probation', 'catech',
      'family-worship', 'family worship', 'doctrine', 'privy-censure', 'schoolmaster', 'schooling', 'school'] },
  { key: 'Courts & correspondence', match: ['correspond', 'ireland', 'ulster', 'dublin', 'synod',
      'general-assembly', 'general assembly', 'commission', 'supplication', 'appeal', 'appellation',
      'parliament', 'wigton', 'wigtown', 'letter', 'referral', 'remit', 'edinburgh'] },
  { key: 'Court procedure', match: ['moderator', 'clerk', 'register', 'sederunt', 'election',
      'office-rotation', 'office rotation', 'summons', 'citation', 'cited', 'process', 'libel',
      'witness', 'deposition', 'oath', 'session-book', 'session book', 'act ', 'legal', 'due-process'] },
];

const SIN_CATEGORIES = [
  { key: 'Sexual (fornication, adultery, incest)', color: 0, match: ['fornicat', 'adulter', 'incest', 'bigamy', 'paternit', 'uncleann', 'cohabit', 'clandestine'] },
  { key: 'Slander & seditious speech', color: 3, match: ['slander', 'calumny', 'defam', 'lying', 'sedition', 'contempt'] },
  { key: 'Violence (duel, combat, assault)', color: 5, match: ['duel', 'combat', 'assault', 'robbery', 'oppression', 'barn-breaking', 'tumult'] },
  { key: 'Sabbath & drink', color: 2, match: ['sabbath', 'drunken', 'alehouse', 'dicing', 'carding'] },
  { key: 'Witchcraft & superstition', color: 4, match: ['witch', 'charming', 'riddle', 'divination', 'superstit', 'sieve'] },
  { key: 'Usury & the moral economy', color: 8, match: ['usury', 'annualrent', 'engross'] },
];

function partition(topics, categories) {
  const totals = categories.map((c) => ({ ...c, count: 0, topics: 0 }));
  let uncategorized = 0, uncatTopics = 0;
  for (const t of topics) {
    const name = String(t.name).toLowerCase();
    const idx = categories.findIndex((c) => c.match.some((m) => name.includes(m)));
    if (idx >= 0) { totals[idx].count += t.count; totals[idx].topics += 1; }
    else { uncategorized += t.count; uncatTopics += 1; }
  }
  return { totals, uncategorized, uncatTopics };
}

async function initCharts() {
  const root = $('#charts');
  try {
    const volId = await resolveVolume();
    if (!volId) { root.replaceChildren(el('p', { class: 'empty' }, 'No volume available.')); return; }
    threadVolume(volId); markNav();
    const index = await getJSON(`data/${volId}/index.json`);
    let graph = null;
    try { graph = await getJSON(`data/${volId}/graph.json`); } catch { /* optional */ }
    root.replaceChildren(renderCharts(volId, index, graph));
  } catch (err) {
    root.replaceChildren(el('div', { class: 'callout' },
      el('b', {}, 'Could not load the charts. '), esc(err.message)));
  }
}

function barChart(title, hint, rows, opts = {}) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  const sec = el('div', { class: 'section chart-block' },
    el('h2', {}, title),
    hint ? el('p', { class: 'hint' }, hint) : null);
  const list = el('div', { class: 'bars' });
  rows.forEach((r, i) => {
    const pct = (r.count / max) * 100;
    const color = paletteAt(opts.color != null ? opts.color : (r.color != null ? r.color : i));
    list.append(el('div', { class: 'bar-row' },
      el('div', { class: 'bar-label', title: r.key }, r.key),
      el('div', { class: 'bar-track' },
        el('div', { class: 'bar-fill', style: `width:${pct}%; background:${color}` })),
      el('div', { class: 'bar-val' }, String(r.count))));
  });
  sec.append(list);
  return sec;
}

function renderCharts(volId, index, graph) {
  const topics = index.topics || [];
  const totalMentions = topics.reduce((s, t) => s + t.count, 0);

  const work = partition(topics, WORK_CATEGORIES);
  const workRows = work.totals.map((t) => ({ key: t.key, count: t.count }))
    .sort((a, b) => b.count - a.count);
  workRows.push({ key: 'Other / miscellaneous', count: work.uncategorized });

  const sin = partition(topics, SIN_CATEGORIES);
  const sinRows = sin.totals.map((t) => ({ key: t.key, count: t.count, color: t.color }))
    .sort((a, b) => b.count - a.count);

  const head = el('div', { class: 'page-head' },
    el('div', { class: 'eyebrow' }, 'Charts & networks'),
    el('h1', {}, 'The shape of eleven years'),
    el('p', { class: 'lede' },
      'What did a Scottish presbytery actually spend its time on? These charts count every ' +
      'theme tagged across the ' + index.transcribed_count + ' transcribed openings — ' +
      totalMentions.toLocaleString() + ' topic-mentions in all — and the network below maps ' +
      'who appears alongside whom.'));

  const c1 = barChart('The work of the court',
    'Every topic-mention sorted into one thematic bucket — a rough map of where the court’s ' +
    'attention went. Discipline of morals and the business of the wars dominate.',
    workRows);

  const c2 = barChart('The discipline of sin',
    'Within moral discipline, the kinds of sin brought before the presbytery. Sexual discipline ' +
    'is far and away the largest category — the parish sessions sent up their hardest cases.',
    sinRows);

  const net = graph ? renderNetwork(volId, graph) : null;

  return el('div', {}, head,
    el('div', { class: 'page-body' }, c1, c2, net || document.createComment('no graph')),
    renderFooter());
}

function renderNetwork(volId, graph) {
  const nodes = graph.nodes.slice();
  // Cluster colour by dominant event; order nodes around the ring by cluster
  // then by count so co-occurring people sit together and chords stay short.
  const events = [...new Set(nodes.map((n) => n.event).filter(Boolean))];
  const colorOf = (ev) => ev == null ? 'var(--ink3)' : paletteAt(events.indexOf(ev));
  nodes.sort((a, b) => {
    const ea = a.event || '~', eb = b.event || '~';
    if (ea !== eb) return ea < eb ? -1 : 1;
    return b.count - a.count;
  });

  const cx = 470, cy = 430, R = 250;
  const pos = {};
  const N = nodes.length;
  nodes.forEach((n, i) => {
    const ang = (i / N) * Math.PI * 2 - Math.PI / 2;
    pos[n.slug] = { x: cx + R * Math.cos(ang), y: cy + R * Math.sin(ang), ang };
  });
  const maxCount = Math.max(...nodes.map((n) => n.count));
  const rFor = (c) => 4 + Math.sqrt(c / maxCount) * 11;
  const maxW = Math.max(...graph.edges.map((e) => e.w));

  // edges as chords bowed toward the centre
  const edgeSvg = graph.edges.map((e) => {
    const a = pos[e.a], b = pos[e.b];
    if (!a || !b) return '';
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const ctrlX = cx + (mx - cx) * 0.3, ctrlY = cy + (my - cy) * 0.3;
    const nw = e.w / maxW;
    const op = (0.05 + 0.5 * Math.sqrt(nw)).toFixed(3);
    return `<path class="net-edge" data-a="${e.a}" data-b="${e.b}" data-w="${nw.toFixed(3)}" d="M${a.x.toFixed(1)} ${a.y.toFixed(1)} Q${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}" fill="none" stroke="var(--ink3)" stroke-opacity="${op}" stroke-width="${(0.4 + 1.8 * nw).toFixed(2)}"></path>`;
  }).join('');

  const nodeSvg = nodes.map((n) => {
    const p = pos[n.slug];
    const r = rFor(n.count);
    const left = Math.cos(p.ang) < 0;
    const lx = p.x + Math.cos(p.ang) * (r + 6);
    const ly = p.y + Math.sin(p.ang) * (r + 6);
    const deg = p.ang * 180 / Math.PI + (left ? 180 : 0);
    const nm = cleanEntity(n.name);
    const label = nm.length > 20 ? nm.slice(0, 19) + '…' : nm;
    const href = `entity.html?vol=${encodeURIComponent(volId)}&kind=person&slug=${encodeURIComponent(n.slug)}`;
    return `<a href="${href}" class="net-node" data-slug="${n.slug}">
      <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r.toFixed(1)}" fill="${colorOf(n.event)}" stroke="var(--bg)" stroke-width="1.2"></circle>
      <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" class="net-label" text-anchor="${left ? 'end' : 'start'}" transform="rotate(${deg.toFixed(1)} ${lx.toFixed(1)} ${ly.toFixed(1)})">${esc(label)}</text>
    </a>`;
  }).join('');

  const svg = `<svg viewBox="0 0 940 900" class="net-svg" role="img" aria-label="Co-occurrence network of the most-named people">
    <g class="net-edges">${edgeSvg}</g>
    <g class="net-nodes">${nodeSvg}</g>
  </svg>`;

  const legend = el('div', { class: 'net-legend chips' },
    ...events.map((ev, i) => el('span', { class: 'chip' },
      el('span', { class: 'net-swatch', style: `background:${paletteAt(i)}` }), shortEvent(ev))));

  const sec = el('div', { class: 'section' },
    el('h2', {}, 'Who appears with whom'),
    el('p', { class: 'hint' },
      'The 40 most-named people, placed on a ring and grouped by the controversy each is most ' +
      'entangled in; a chord joins two people for every opening that names them both (heavier = ' +
      'more often). Hover a name to isolate its ties; click to open the person. The dense core is ' +
      'the ministers, who sat together at every meeting.'));
  const wrap = el('div', { class: 'card net-card' });
  wrap.innerHTML = svg;
  sec.append(wrap, legend);

  // hover isolation — attach synchronously (the nodes already exist in this
  // detached subtree; listeners persist when it is inserted into the page).
  const svgEl = wrap.querySelector('svg');
  if (svgEl) {
    svgEl.querySelectorAll('.net-node').forEach((node) => {
      const slug = node.getAttribute('data-slug');
      node.addEventListener('mouseenter', () => {
        svgEl.classList.add('isolating');
        const nbrs = new Set([slug]);
        svgEl.querySelectorAll('.net-edge').forEach((ed) => {
          const on = ed.dataset.a === slug || ed.dataset.b === slug;
          if (on) {
            ed.classList.add('on');
            // Weight the highlight by the tie's strength: stronger co-occurrence
            // ties are drawn thicker and more opaque than incidental ones.
            const w = parseFloat(ed.dataset.w) || 0;
            ed.style.strokeOpacity = (0.32 + 0.6 * w).toFixed(3);
            ed.style.strokeWidth = (1.2 + 4.5 * w).toFixed(2);
            nbrs.add(ed.dataset.a); nbrs.add(ed.dataset.b);
          }
        });
        svgEl.querySelectorAll('.net-node').forEach((nd) => {
          const s = nd.dataset.slug;
          nd.classList.toggle('hi', nbrs.has(s));
          nd.classList.toggle('dim', !nbrs.has(s));
        });
      });
      node.addEventListener('mouseleave', () => {
        svgEl.classList.remove('isolating');
        svgEl.querySelectorAll('.net-edge.on').forEach((ed) => {
          ed.classList.remove('on'); ed.style.strokeOpacity = ''; ed.style.strokeWidth = '';
        });
        svgEl.querySelectorAll('.net-node.hi').forEach((nd) => nd.classList.remove('hi'));
        svgEl.querySelectorAll('.net-node.dim').forEach((nd) => nd.classList.remove('dim'));
      });
    });
  }

  return sec;
}

function shortEvent(ev) {
  if (!ev) return 'Other';
  return ev.replace(/^The /, '').replace(/:.*$/, '').replace(/\s*\(.*\)$/, '')
           .replace(/’s .*/, '’s case').slice(0, 34);
}

/* --------------------------------------------------------------- dispatch */

document.addEventListener('DOMContentLoaded', () => {
  initChrome();
  if ($('#home')) initHome();
  else if ($('#viewer')) initViewer();
  else if ($('#entity')) initEntity();
  else if ($('#browse')) initBrowse();
  else if ($('#glossary')) initGlossary();
  else if ($('#contents')) initContents();
  else if ($('#map')) initMap();
  else if ($('#timeline')) initTimeline();
  else if ($('#charts')) initCharts();
  else {
    // Static pages (method, 404) have no renderer of their own, but they still
    // want the volume threaded through the nav and the one shared footer.
    resolveVolume().then((volId) => { threadVolume(volId); markNav(); }).catch(() => {});
    const main = $('main');
    if (main && !$('.footer', main)) main.append(renderFooter());
  }
});
