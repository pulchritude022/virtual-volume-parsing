# Plan of attack — Scottish church records → transcriptions → private wiki

**Goal.** Turn 257 page-images of the *Stranraer Presbytery minutes, 1641–1652* (ScotlandsPeople
Virtual Volume CH2/341/1) into (1) accurate transcriptions/translations as markdown "raw source
material", (2) a corrected, human-reviewed corpus, and (3) a cross-linked, Wikipedia-style **private**
wiki of the people, places, and events — with the original image shown side-by-side with its
transcription for review. Built for **this volume first, but structured to generalise** to more
volumes and to the ~1796 German-handwriting journal later.

## Decisions locked in (2026-07-12)
- **Acquisition:** automate via Dad's own logged-in session cookie, fetched **slowly**. Browser-drive
  fallback if the cookie approach breaks. *(Validated working — see Status.)*
- **Transcription engine:** **Claude Opus vision**, primed by `reference/scottish-secretary-hand.md`.
- **Hosting:** **fully private** (private repo + local viewer). Not published. This also sidesteps the
  NRS 20-image public-display cap on Crown-copyright images.
- **Scope:** complete CH2/341/1 well; keep code volume-generic.

## Key facts established
- Images are **free to view** when logged in; the credit charge only applies to the site's "save a
  copy" button, which we do not use. No public API exists.
- Each "image" is a **two-page opening** (~500 MS pages across 257 images).
- Image endpoint: `/images/<opaque-token>`; the token is embedded per-page in the viewer HTML and
  requires the `SSESS…` session cookie (anonymous requests get 403).
- Copyright: personal/non-commercial research use (incl. downloading) is permitted; **public
  re-display capped at 20 images** — hence "private".

---

## Stages

### Stage 0 — Acquisition  ✅ mechanism proven
- `scripts/fetch_images.py` — slow, resumable, stdlib-only. Writes `data/<vol>/images/img_NNNN.jpg`
  + `manifest.json` (image #, token, bytes, sha256, provenance).
- **Next:** run the full 1–257 pull (≈40–60 min at 6–12 s/image).

### Stage 1 — Raw transcription
- Per image, Claude Opus vision → `data/<vol>/transcriptions/img_NNNN.md` with a fixed contract:
  - **Diplomatic** transcription (faithful spelling, expansions in `[ ]`, `[?]`/`[illeg.]` marks),
    per page (left `Nr` / right `Nv` since each image = two pages).
  - **Modern English** translation.
  - **Notes**: Latin/Scots glosses, historical/biographical context, damage, uncertainties.
  - **Front-matter**: image #, folio numbers, year, confidence, people/places/dates seen.
- Calibrate on ~5 representative pages first; compare against Dad's 14 Gemini pages; refine the
  prompt + reference guide. Then batch all 257.
- *Open question:* multi-pass / ensemble for hard pages (a second Opus pass or cross-check).

### Stage 2 — Human review & correction loop
- Local static side-by-side viewer (image ⟷ transcription) reading the manifest + .md files.
- Dad flags errors/omissions; corrections captured back into the .md (+ a changelog).
- This is the "go over them together, point out flaws, collect feedback, update" workflow.

### Stage 3 — Structured extraction  ✅ mechanical extraction + events done
- `scripts/build_site.py` extracts people/places (front-matter, per page) into consolidated,
  cross-linked, cited entity records under `docs/data/<vol>/entities/{person,place,event}/`,
  with co-occurrence ("related_*") computed generically across all three kinds.
- **Events/controversies are a first-class kind, computed automatically, never hand-tagged.**
  `config/events.yaml` declares each event (name, image range, matching people/topic keywords);
  `compute_page_events()` classifies every page at build time from data Stage 1 already produced.
  Add an event → rebuild → every past *and future* transcribed page is reclassified for free.
- **Spelling-variant fragmentation fixed via `config/aliases.yaml`** (e.g. "Livingston"/
  "Livingstone", "Barneill"/"Balneil") — a normalised-key → canonical-key map, so real manuscript
  spelling variance no longer splits one person into two entity pages.

### Stage 3b — Narrative synthesis (LLM-authored, human-reviewable)  🟢 pilot done
- `data/<vol>/wiki/{person,place,event}/<slug>.md` — a Wikipedia-style biographical/narrative
  synthesis per entity, written once (by Claude, from the corpus + existing page notes) and
  attached to the mechanically-extracted JSON on every build — same review posture as a
  transcription, not hand-maintained duplicate data.
- Cross-references use a `entity:kind/slug` markdown-link scheme and bare `img_NNN` citation
  tokens; both are resolved to real hrefs client-side (`resolveWikiLinks()` in `app.js`) so
  authoring stays terse (no manual href-building, no zero-padding required).
- **Piloted on ~15-20 major entities** (the 5 configured events + the dozen most-recurring
  people + core parishes) per the "focus first" scope decision (2026-07-13). Minor one-off
  entities still render as a plain evidence index (mentions + co-occurrence, no prose) until a
  narrative is written for them.
- `data/<vol>/glossary.md` — Scots/Latin/ecclesiastical-procedural terms, parsed the same way.

### Stage 4 — Wiki generation  🟢 interactive wiki live
- Dependency-free static site (`docs/index.html`, `contents.html`, `viewer.html`, `records.html`,
  `entity.html`, `glossary.html`, `map.html`, `timeline.html`, `charts.html`, `404.html`) renders
  the side-by-side viewer, a curated overview, a filterable records index, cross-linked entity
  pages (narrative + cited evidence trail + related entities), a glossary, and four data views.
  No framework, no build tooling — regenerate with `python scripts/build_site.py`.
- **Next:** write narratives for the remaining recurring entities as more images are transcribed.

### Stage 4b — Design overhaul ("Vellum & Ink")  🟢 done 2026-07-26
Rebuilt the front-end around a real design system. See `DESIGN-BRIEF.md` for the brief and the
three other directions that were considered.
- **Tokens first.** `docs/assets/style.css` opens with a single token block (surface/ink ramp,
  one accent, a modular type scale, two radii) and every component is built on it. Light and
  dark are both first-class: `prefers-color-scheme` is the default signal and an explicit
  header toggle overrides it, persisted in `localStorage` and applied before first paint.
- **Self-hosted type.** EB Garamond / Inter / IBM Plex Mono as woff2 under `docs/assets/fonts/`,
  split by `unicode-range` so only the latin subset (~220 KB) loads unless a page needs
  latin-ext. **No external requests anywhere on the site** — it works offline.
- **The chip wall is gone.** The overview was a flat list of 662 names; it is now a hero built
  on a licensed opening, the sixteen events as cards (each with its own narrative blurb, date
  range and mention-density strip), and curated leaderboards that link out to the full index.
- **Search.** `/` anywhere opens a palette that matches names *and* the manuscript spelling
  variants from `config/aliases.yaml` — "barneill" finds "James Ross of Balneil".
- **`records.html`** is the new filterable index of all ~860 persons/places/events, with
  variants, folio span and density per row.
- **The viewer reads like an edition.** Image and text as a true spread; the diplomatic
  transcription is set in the reading serif at 20px rather than 0.82rem monospace, and the
  bracketed apparatus is classified (`[expansion]` / `[reading?]` / `[illeg.]`) with a key.
- **One visual language across the data views.** Map, timeline, charts and network share a
  single categorical ramp (theme-aware), one label style and one hairline treatment.
- Accessibility: WCAG AA contrast in both themes, visible focus rings, `prefers-reduced-motion`
  respected, keyboard-operable viewer and palette. Verified at 375px and 1440px.

**Merged with the outward-facing showcase pass (2026-07-27).** That work landed on `main` against
the old stylesheet; its *content* was carried across onto the new system rather than its markup:
the seven-door explore grid, the family-historian entry point, the three-pass method teaser, the
commission block, `method.html`, the byline/contact/rights footer (rendered once and mounted on
every page, static ones included), and reader-facing load errors in place of build instructions.
Three fixes from that pass were adopted outright: themes now render as flat dashed tags wherever
they appear, since they are per-opening tags and not entities with pages; the internal
`draft-needs-review` badge is gone while per-folio reading confidence stays; and page entities
resolve through a lookup built from `index.json`, which the viewer has already fetched — so the
viewer links every name on an opening with **no extra request**. `records.html` was folded into
`browse.html` (the name `main` links to) and gained that pass's tab strip, `?kind=` and `?q=`
parameters, and a Themes tab.

**One additive change to `scripts/build_site.py`** was needed and is intentional: `_summ()` now
also emits `variants`, `span`, `years`, `den` (a 24-bucket mention histogram) and `blurb` (the
first sentence of the wiki narrative) for each entity summary. All five are derived from data
the builder already had in memory — no new extraction, no front-matter changes. The heavy
columns land in `entities/index.json` (loaded only by the records index and the search palette);
`index.json` keeps the lean four so the overview's payload stays small.

### Stage 5 — Hosting
- **Split by copyright, decided 2026-07-12:** the **images** stay private (gitignored, never
  embedded; the site links back to ScotlandsPeople) while the **transcriptions/translations** — the
  project's own work — can be published. The image-free site is therefore GitHub-Pages-safe and
  stays within the NRS 20-image public cap.
- **20-image publication, decided 2026-07-15:** NRS permits displaying up to 20 Crown-copyright
  images. The first 20 transcribed openings (imgs 2–21) are committed under
  `data/<vol>/public-images/` (the ONLY images un-gitignored) and embedded in the published viewer
  with NRS attribution; `config/volumes.yaml: public_images` sets the range and `build_site.py`
  copies only that set into `docs/` on every build. All other openings keep their ScotlandsPeople
  link. This stays exactly within the 20-image cap.
- Pages-ready via `docs/` + `.nojekyll`. Publishing is a deliberate opt-in (Settings → Pages →
  Deploy from a branch → `/docs`); until then it runs locally via `http.server`. Revisit showing
  images publicly only if NRS permission is obtained.

---

## Immediate next steps
1. `git init`, first commit of the scaffold (secrets + images gitignored).
2. Run `fetch_images.py --start 1 --end 5` as a live smoke test, then the full pull.
3. Build the Stage-1 transcription prompt + run the ~5-page calibration; review output format with
   Aaron/Dad before batching.

## Open questions to confirm with Dad
- Can he share his 14 already-translated (Gemini) pages? Great as a calibration gold-set.
- Desired depth of "biographical sketches" — strictly evidenced from the records, or also weaving in
  external genealogical/DNA context (McMaster/McCreary/MacDowall, haplogroup R-FTD50311)?
- Priority order: the MacCulloch case (folios 1–14) first, or straight sequential?
