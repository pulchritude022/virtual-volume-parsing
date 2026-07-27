# Design overhaul — brief & prompt kit

Working notes for redesigning the Stranraer Presbytery Archive front-end
(`docs/*.html`, `docs/assets/style.css`, `docs/assets/app.js`).

---

## 1. What exists today

A dependency-free static site, ~526 lines of CSS and ~1,200 lines of vanilla JS,
rendered client-side from JSON that `scripts/build_site.py` emits into `docs/data/`.

Eight pages: **Overview, Contents, Viewer, Map, Timeline, Charts, Glossary, Entity**.
The palette is already archival (cream `#f7f4ee`, oxblood `#7a2e2e`, gold `#9a7b32`)
with a `prefers-color-scheme` dark variant. It is competent but generic — it reads
"tidy documentation site", not "scholarly digital edition".

### Honest problems (grounded in the built site)

| # | Problem | Where |
|---|---|---|
| 1 | **The chip wall.** The home page dumps 662 people, 200 places, 16 events as flat pill lists. It is an unnavigable page of nouns. | `app.js:283` `renderEntityIndex` |
| 2 | **No search, anywhere.** 256 openings, 862 entities, zero filter inputs. | site-wide |
| 3 | **The manuscript is invisible.** 20 licensed images are published, but nothing on the home page shows one. The most beautiful asset in the project never appears above the fold. | `index.html`, `renderImagePane` |
| 4 | **Diplomatic text is punished.** 0.82rem monospace in a sunken grey box — the transcription, the whole point of the project, is the least readable thing on screen. | `style.css:362` |
| 5 | **Everything is a rounded card.** Card, pane, glossary-term, page-row, kin-row, flag-card all share one 8–12px radius + 1px rule + soft shadow. No hierarchy. | throughout |
| 6 | **Type is undifferentiated.** One serif stack (falls back to Palatino on Windows), one sans, sizes clustered between 0.72–1.05rem. No editorial rhythm. | `:root` |
| 7 | **Four viz pages, four visual languages.** Map, Timeline, Charts, Network each invent their own color and label treatment. | `initMap`/`initTimeline`/`initCharts`/`renderNetwork` |
| 8 | **Nav doesn't scale.** Eight top-level links wrapping in a flex row; on mobile it becomes a two-line link soup. No theme toggle despite full dark support. | `.topbar` |
| 9 | **No identity.** No favicon, no OG card, no wordmark, no 404. | `docs/` |

### Hard constraints (do not break)

- **No build step, no framework, no npm.** Vanilla HTML/CSS/JS only. Regeneration is `python scripts/build_site.py`.
- **No external requests.** GitHub Pages, offline-capable. Self-host any font as `woff2` in `docs/assets/fonts/`; no CDN, no Google Fonts link.
- **Only 20 manuscript images may ever be displayed** (NRS Crown-copyright cap). Every other opening links out to ScotlandsPeople. Attribution stays visible.
- **The JSON contract is fixed** — redesign consumes `docs/data/`, it doesn't change what the builder emits.
- **Both themes must work.** Keep `prefers-color-scheme` and add an explicit toggle that overrides it.

---

## 2. Four theme directions

Pick one before prompting. Each is a complete position, not a palette swatch.

### A. **Vellum & Ink** — *the refined incumbent*
The current direction, executed with real editorial discipline. Warm paper ground,
oxblood used sparingly as a true accent (links and one state, nothing else), and
**rules instead of boxes** — hairline dividers, hanging indents, and whitespace carry
the structure so cards nearly disappear. A proper type scale (1.25 ratio), drop caps
on narrative openings, marginal notes set in the outer column on wide screens.

*Feels like:* a well-set scholarly edition from a university press.
*Type:* EB Garamond or Spectral for text; Inter or IBM Plex Sans for UI chrome.
*Risk:* lowest. Best choice if you want it beautiful without arguing about it.

### B. **The Session Book** — *manuscript-forward*
Lean all the way into the artifact. Deep iron-gall ink (`#1c2534`) on vellum, a
subtle paper grain, gold-leaf rules, and section headers set like folio headings.
The viewer becomes the centerpiece: image and transcription in a true bound-book
spread with a faint gutter. Diplomatic text upgraded from monospace to a
letterforms-respecting serif with editorial brackets in a distinct color, so
`[expansions]` and `[illeg.]` read as apparatus rather than noise.

*Feels like:* opening the volume itself.
*Type:* Cardo or Junicode (both have the medievalist glyph coverage) + a quiet sans.
*Risk:* pastiche if overplayed. Grain must stay near-invisible; no torn-edge PNGs, no sepia filters.

### C. **Exhibition** — *museum-dark, image-forward*
Near-black gallery chrome, generous margins, and the 20 licensed openings treated as
plates: full-bleed hero on the home page, captioned, with the transcription as wall
text. Data pages become exhibit panels. Light theme is the alternate, not the default.
Strong on a large monitor, striking to share.

*Feels like:* a digital exhibition from the NRS or a national library.
*Type:* a high-contrast display serif (Playfair, Bodoni-ish) for headings, neutral sans for body.
*Risk:* dark backgrounds fight long-form reading. Requires a "reading mode" for the viewer.

### D. **Digital Humanities Journal** — *data-forward, modern*
Cool neutrals, one confident accent, big clear sans headings, and the *evidence* is the
design: sparklines beside every entity, mention-density strips, a unified visual grammar
across map/timeline/charts/network sharing one sequential ramp and one categorical set.
The home page becomes a dashboard of the corpus, not a list of names.

*Feels like:* a Stanford/Cambridge DH project or a Pudding essay.
*Type:* Inter or Söhne-alike throughout, serif reserved for transcriptions only.
*Risk:* can read cold for a 17th-century church record; keep the manuscript present.

**Recommendation:** **A as the base, borrowing B's viewer treatment and D's unified data
grammar.** That combination fixes every problem in the table above without a costume change.

---

## 3. The prompt

Paste this into Claude Code from the repo root. Replace the bracketed theme line.

---

> **Redesign the Stranraer Presbytery Archive front-end.**
>
> This is a private-then-published digital edition of the Stranraer Presbytery minutes
> (CH2/341/1, 1641–1652): 256 transcribed manuscript openings, 662 people, 200 places,
> 16 named events, plus map, timeline, charts, co-occurrence network, and glossary pages.
> The front-end lives in `docs/` — hand-written HTML, one stylesheet, one vanilla JS file,
> reading JSON produced by `scripts/build_site.py`. Read `PLAN.md` and `DESIGN-BRIEF.md`
> first, then the eight HTML pages, `docs/assets/style.css`, and `docs/assets/app.js`.
>
> **Direction:** [PASTE THEME A / B / C / D DESCRIPTION HERE]
>
> **Goal:** it should look like a serious scholarly digital edition — the kind of thing a
> national archive or a university press would publish — not a documentation template.
> Restraint over decoration. Typography and spacing do the work; ornament is earned, never
> applied. Every visual choice should be defensible in one sentence.
>
> **Non-negotiable constraints**
> - No build step, no framework, no npm, no CDN. Vanilla HTML/CSS/JS only.
> - No external network requests. Self-host any webfont as `woff2` under `docs/assets/fonts/`
>   with `font-display: swap` and a sensible system fallback stack. Keep total added font
>   weight under ~200 KB; subset if needed.
> - Do not change what `scripts/build_site.py` emits. Consume the existing JSON shape.
>   If you genuinely need a new field, say so and stop rather than editing the builder silently.
> - Only the 20 openings under `data/*/public-images/` may ever be displayed (NRS Crown-copyright
>   cap). Every other page links out to ScotlandsPeople. Keep the attribution and the copyright
>   callout visible.
> - Both color schemes must be first-class. Keep `prefers-color-scheme` as the default signal
>   and add an explicit light/dark toggle in the header that overrides it and persists in
>   `localStorage`.
> - Accessibility is part of "beautiful": WCAG AA contrast in both themes, visible focus rings,
>   semantic landmarks and headings, keyboard-operable viewer, `prefers-reduced-motion` respected.
>
> **What to fix, in priority order**
> 1. **A real design system first.** Rewrite `:root` as a proper token set — a modular type
>    scale (one ratio, ~6 steps), a spacing scale, 2–3 elevation levels, 2 radii, and a single
>    accent with defined hover/active/focus states. Then rebuild components on those tokens.
>    No more one-size-fits-all card.
> 2. **Kill the chip wall.** The home page currently lists 662 people as flat pills. Replace it
>    with a designed overview: a hero that shows an actual licensed manuscript opening, the
>    corpus at a glance, the 16 events as the primary entry point (they are the best content),
>    and *curated* top people/places with an honest "browse all 662 →" that leads to a real
>    filterable index page. Long tails belong behind search, not on the front page.
> 3. **Add search.** A client-side filter over people/places/events/pages — instant, no
>    dependencies, matching on name and spelling variants (`config/aliases.yaml` variants are
>    already in the JSON). A header search field plus filtering on the index pages. `/` to focus,
>    Escape to clear, arrow keys to move through results.
> 4. **Make the viewer the best page on the site.** Image and transcription as a true spread.
>    Diplomatic text deserves better than 0.82rem monospace in a grey box — give it a readable
>    size, generous leading, and make editorial marks (`[expansion]`, `[?]`, `[illeg.]`) a
>    designed apparatus rather than visual noise. Keep the diplomatic/modern/both segmented
>    control, keyboard paging, and lightbox; make them feel deliberate.
> 5. **Unify the data pages.** Map, timeline, charts, and network must share one visual
>    language — one categorical palette, one sequential ramp, one label style, one hover/tooltip
>    pattern, one legend treatment. Right now they look like four different projects.
> 6. **Entity pages as encyclopedia articles.** Clear hierarchy: title, variants, narrative,
>    kinship, evidence trail, related entities. The narrative is the hero; the mention list is
>    apparatus. Add a mention-density strip so you can see *when* in the volume a person appears.
> 7. **Navigation that scales.** Eight top-level links don't fit. Group them, add the theme
>    toggle and search, and design a real mobile treatment — not a wrapped row of text links.
> 8. **Identity.** An SVG favicon, an OG/Twitter card image, a considered wordmark in the header,
>    and a 404 page.
>
> **Process**
> - Work through the pages in order: tokens & chrome → home → contents → entity → viewer →
>   glossary → the four data pages. Verify each in the browser preview (`.claude/launch.json`
>   defines the `site` server; run `python scripts/build_site.py` first so `docs/data/` exists)
>   before moving on. Check console for errors, check both themes, check 375px and 1440px widths.
> - Show me the home page and the viewer as screenshots before doing the data pages, so I can
>   redirect early.
> - Keep `style.css` organized and commented by section as it is now. Keep `app.js` structured
>   the same way — small named render functions, no framework creep, no inline styles except
>   where the layout is genuinely computed (the timeline packer, the network layout).
> - Don't touch `scripts/`, `data/`, `config/`, or anything outside `docs/`.
>
> **Definition of done:** every page looks intentional at 375px and 1440px, in both themes;
> no console errors; no external requests; search works; a first-time visitor understands what
> this archive is and finds something interesting within ten seconds of landing.

---

## 4. Add-on prompts (run after the main pass)

**Polish pass**
> Review the redesigned site with fresh eyes at 375px, 768px, and 1440px in both themes.
> Find the twenty smallest things that are still slightly wrong — inconsistent spacing,
> a rule that should be lighter, a heading a step too large, a hover state that doesn't
> match its siblings, an orphaned label. Fix them all. No new features.

**Motion pass**
> Add restrained motion: page-load fade for content panes, transition on theme toggle,
> hover/focus transitions unified to one duration and easing, and a subtle entrance for
> timeline bars and network nodes on first paint. Nothing bouncy, nothing over 200ms,
> all of it disabled under `prefers-reduced-motion`.

**Performance pass**
> The site renders 256 pages and 862 entities client-side from JSON. Audit for jank:
> lazy-render long lists, avoid layout thrash in the network and timeline renderers,
> defer non-critical JSON, and make sure first paint doesn't wait on the full index.
> Measure before and after.
