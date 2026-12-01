# Plan — the thought ecosystem on reeswrites.com

Status: **plan only.** Drafted 2026-12-01 from a claude.ai chat with Rees, written for a
future Claude Code session to pick up. Nothing here is built yet unless marked *exists*.

Companion docs:
- Principles: Notion, Home / "Thought ecosystem principles"
- Publishing pipeline (how a Notion note becomes a thought): `exo-me/docs/plans/garden-gate.md` (§0 has the Dec 1 decisions)
- This repo: `docs/adr/0001-thoughts-are-a-collection-not-a-post-kind.md`
- Otto build board cards: "Garden gate", "Public saves: taste page…", "Idea: public read-only Exo tier…"

---

## 1. The vision, in Rees's words

> "my digital garden could be a way for other people and their agents to meet me and dialogue"
>
> "context for my beliefs and thoughts can be retrieved from my site and then the person could maybe email me"
>
> "they could have a bit of dialogue with it and sharpen their approach and email me"
>
> "their agent should know to give whatever context necessary"

So the site is a **beacon and a meeting place**, not a content business: people (and their
agents) find his thinking, get context in his own words, sharpen what they want to ask, and
email him. It never speaks *for* him.

## 2. Principles (summary — the Notion page is canonical)

1. Unfinished is publishable.
2. Share, don't convince.
3. Every word attributed (voice layers below). AI text is never counted as his.
4. Each layer has its own default; publish by choice.
5. Tend, don't post. No cadence.
6. Write for fit, welcome reach.
7. Show inputs as taste and as sources.
8. Agent-readable.

**Voice layers** (block-level): *Rees, verbatim* · *Rees, edited by Claude* · *Claude* (links
its source chat only if Rees chooses) · *quoted source* (cited).

## 3. What exists today (verified 2026-12-01)

| Surface | Path | What it is |
|---|---|---|
| Posts *(exists)* | `_posts/` (~322), `/posts/…` | Dated, finished writing; main feed |
| Thoughts *(exists)* | `_thought/` (2 seedlings + 1 test fixture), `/thought/:name/`, `pages/writing/thoughts.html`, `thought-feed.xml` | Undated, tended, maturity badge (seedling/budding/evergreen); `_layouts/thought.html` renders `> [!ai]` blocks as attributed AI spans; `tests/thought.spec.js` |
| Data pages *(exists)* | `pages/data/*` (listening, movies, tv, books_read, beer, fitness…) | **What he consumed** — logs and ratings, ETL in `lib/etl/sources/` (lastfm, letterboxd, trakt, goodreads, untappd, apple, google) |
| Inventory *(exists)* | `pages/inventory/*` | **What he owns** |
| Anthologies *(exists)* | `pages/anthologies/*` | Hand-curated reading paths through his writing |
| Beliefs, Big Questions *(exist)* | `pages/about/Beliefs.md`, `Big Questions.md` | Natural entry points for "what does Rees think" |
| Graph, topics, stats, backlinks *(exist)* | `pages/writing/*`, `_data/graph.json`, `backlinks.json` | Navigation across writing |
| robots.txt *(exists)* | `/robots.txt` | Already allows all AI crawlers incl. ClaudeBot, GPTBot, PerplexityBot; `Content-Signal: search=yes, ai-train=yes, ai-input=yes`; sitemap |
| Taste hubs *(exist, but in Notion only)* | Notion: Film and Recipes hubs (Aug 26) | Built from Exo data in his "exploration mapping" layout; not on the site |

Not present: any Raindrop source, a saves/taste page, `llms.txt`, Markdown copies of pages,
JSON-LD, or a per-page "email me" affordance.

## 4. What's new and how it differs from what exists

| New thing | Differs from | How |
|---|---|---|
| **Saves / taste page** | Data pages | Data pages are *what he consumed* (logs, ratings). Saves are *what he chose to keep and how it hit him* — grouped by reaction (thought-provoking, aesthetically-pleasing, moving, learned-something…), the structure of his Raindrop "Liked" collection. |
| **Thoughts v2** | Thoughts v1 | v1 has one AI label for pasted blocks. v2 has four voice layers, an "email me about this" ending, and machine-readable attribution. |
| **Agent layer** | robots.txt | robots.txt already lets agents in. This adds things worth reading once they arrive: Markdown copies, structured data, a short "how to reach Rees" note for agents. |
| **Conversation over the garden** (later) | Everything | A visitor or their agent can question his published words before emailing. Read-only, grounded, cited. Depends on a public Exo tier (Exo board card). |

## 5. Workstreams (pick up in this order)

### A. Saves / taste page (board card "Public saves")
- New ETL source `lib/etl/sources/raindrop.py` → `_data/saves.json`. Reads Raindrop via API
  token (secret, never committed) or via each collection's RSS once public.
- Batch 1 collections (ids): Liked sub-collections 73193846 aesthetically-pleasing, 73122700 art,
  73109174 cool-or-interesting, 73245969 cute, 73131227 entertaining, 73109315
  inspiration-or-to-emulate, 73109343 learned-something, 73109373 moving, 73246018 poetry,
  73109272 thought-provoking, 73245980 want-to-make, 73109380 want-to-think-about,
  73109363 yummy; plus X Bookmarks 73184065 and Substack 73185195.
- **Not** in batch 1: Gift Ideas, Shopping, Searches, Tattoo Inspiration, Unsorted.
- Name scan done Dec 1: batch 1 needs no redactions. Re-scan new saves for private people's
  names in his notes before each build; fail closed (hold the item) on a hit.
- **Decided (Rees, Dec 1): taste hubs per domain** (Film, Music, Books, Food, Art…), each
  combining what he consumed (the existing data pages' sources) with what he saved, the saves
  grouped by reaction. Model the layout on the Notion Film/Recipes hubs (Aug 26,
  "exploration mapping"). Saves that fit no domain go on a catch-all "elsewhere" hub.
  Masonry like the other data pages. Each saved item: title, source, his note if any.
- Raindrop "Public Page" toggles happen **after** this page ships (UI-only; Rees or Claude
  in Chrome).

### B. Thoughts v2
*Built 2026-12-01 (draft PR, branch `thoughts-v2-agent-layer`): callouts, margin rules + dark
variants, legend, "Email me about this" (address in `_config.yml` `contact_email`, empty until
Rees picks one), `voice_layers` + "mixed voices" index badge, fixture with all four layers.
Not done: taste hubs from Notion (waits on Rees's rewrite).*
- Extend the `[!ai]` callout grammar to the four voice layers, e.g. `> [!rees-edited]`,
  `> [!claude] <model> · <date> · <chat link?>`, `> [!quote] <source>`; unmarked text = Rees
  verbatim. Keep `[!ai]` working as an alias of `[!claude]`.
- Rule from ADR-0001 holds: a thought containing a callout whose layer doesn't render is a
  **build failure** (assert in `tests/thought.spec.js`).
- Footer on every thought: "Email me about this" (mailto with the page title prefilled), also
  emitted as JSON-LD so agents can find it.
- Frontmatter gains `voice_layers: [...]` so indexes can badge mixed pages.
- **Look — decided Dec 1 (Rees picked "margin rules"):** Rees verbatim is plain text, no
  mark. Each other layer gets a 3px left rule, square corners: *edited by Claude* teal
  (#1D9E75), *Claude* purple (#7F77DD) with slightly muted text, *source* gray (#B4B2A9) in
  italics with the citation. A one-line legend at the foot of any page that has marked
  layers. This extends the existing `blockquote.ai-span` purple rule in `_layouts/thought.html`
  rather than replacing it; keep dark-mode variants.
- Taste hubs from Notion come over too, but only after Rees rewrites their AI-written text
  closer to his voice; until then that text carries the *Claude* rule.

### C. Agent layer
*Built 2026-12-01 for thoughts (same draft PR): `/thought/index.md` (one combined Markdown copy,
since GitHub Pages' safe mode allows no per-document generator plugin; built from the raw
source via `include_relative` in root `thoughts-as-markdown.txt`), CreativeWork JSON-LD with a
`CommunicateAction` (schema.org has no `ContactAction`), `/llms.txt`. Not done: Markdown copies
of posts, saves in llms.txt (A not built), Beliefs/Big Questions linking into thoughts.*
- A plain Markdown copy of each thought and post (e.g. `/thought/:name/index.md`).
- JSON-LD on thoughts: `CreativeWork` with `author`, `dateModified` (last tended), voice
  layers, and the contact action.
- `/llms.txt`: short map — Beliefs, Big Questions, thoughts index, saves, how to reach him
  ("include which pages you read and what you want to ask"). Cheap; note that most AI
  search bots don't read it yet (Ahrefs, mid-2026), so don't over-invest.
- Make Beliefs and Big Questions link into the thoughts they summarize.

### D. Notion → `_thought/` push (owned by exo-me, garden-gate.md)
- One-way push of notes Rees approves (Otto proposes in check-ins + a Publish checkbox).
- Writes `_thought/<slug>.md` with frontmatter per ADR-0001 plus `voice_layers`.
- Not built here; this repo only has to accept the files and pass tests.

### E. Later: conversation over the garden
- Public, unauthenticated, read-only Exo tier serving only `published`/`profile`-graded rows
  (exo-me `serve-manifest.json` zone_exposure, ADR-0019; read-only per ADR-0006; review
  ADR-0007 before exposing to strangers).
- Answers only from his published words, cites them, labels voice layers, says plainly when
  he hasn't written about something ("ask him"), and helps the visitor sharpen a question.
  The garden never forwards conversations; the visitor's agent decides what to email.

## 6. Constraints for whoever builds this
- Tests: Playwright spec per new page, pytest per new ETL source (match `tests/` and
  `lib/tests/`). Not done until green.
- Go easy on GitHub Actions minutes: no new scheduled workflows without asking Rees; prefer
  running ETL locally or in existing runs.
- Attribution never silently degrades to "his"; when unsure, label it as not his.
- Nothing becomes public on Raindrop before workstream A ships.
- Rees approves via chat; summarize PRs in chat rather than sending him links.

## 7. Open questions for Rees
1. ~~Saves as one page or per-domain hubs?~~ **Decided Dec 1: per-domain taste hubs** (§5A).
2. ~~Notion Film/Recipes hubs on the site?~~ **Yes, after he rewrites them closer to his voice** (§5B).
3. ~~Voice-layer look?~~ **Decided Dec 1: margin rules** (§5B).
