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
| Beliefs, Big Questions *(exist)* | `pages/about/Beliefs.md`, `Big Questions.md` | Natural entry points for "what does Rees think"; Beliefs is generated from the Notion Beliefs register (`_data/beliefs.json`) |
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
*Built 2026-12-01 (merged, #11): callouts, margin rules + dark variants, legend, "Email me
about this" (`_config.yml` `contact_email` = talk@reeswrites.com), `voice_layers` + "mixed
voices" index badge, fixture with all four layers. Since workstream G the same rendering
serves posts (`_includes/garden/`, `static/js/voice-layers.js`, CSS in `static/css/theme.css`).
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
*Built 2026-12-01 for thoughts (merged, #11): `/thought/index.md` (one combined Markdown copy,
since GitHub Pages' safe mode allows no per-document generator plugin; built from the raw
source via `include_relative` in root `thoughts-as-markdown.txt`), CreativeWork JSON-LD with a
`CommunicateAction` (schema.org has no `ContactAction`), `/llms.txt`. Extended to posts in
workstream G (see its Status). Not done: saves in llms.txt (A not built), Beliefs/Big
Questions linking into thoughts.*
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

### F. Lineage and structure
*Plan only (added 2026-12-01). Build after B/C merge; independent of A.*

**Goal.** Show how his thinking moves, not just where it stands: a page per concept with its
lineage, belief timelines that keep superseded stances and say what moved them, and the
Beliefs and Big Questions pages refreshed as the way in. Same beacon logic as §1: a visitor
(or their agent) sees what he thinks *now*, what he used to think, and why it changed, so the
email they send is sharper.

**Source of truth: Notion, read-only from here.** All under Home. Schemas verified Dec 1.

| Notion | Data source | Fields this workstream reads |
|---|---|---|
| **Concepts** | `collection://4293f93c-a2bc-81a5-ada7-000b05f6723d` | Concept (title), Aliases, Current conception ("Rees's words where possible"), Lineage (URL of the lineage page), Split from / Split into (self-relations), Positions, Questions, Status (Proposed · Confirmed · Dormant), Authorship (Rees · Mixed · AI), **Public** |
| **Beliefs register** (replaces Positions, which no longer exists) | `collection://4293f93c-a2bc-81c2-96d3-000b6130c322` | Claim (title; a **label**, not his words), Status (Held · Revised · Dropped · Pending · Open question), Kind (Substantive · Boundary · Taste), Confidence (Low · Medium · High · Unstated), Quote (**his words, verbatim**; may be empty), Source link, Date stated, Concepts, Supersedes / Superseded by, **Public**. Also Area, Authorship, Source, Moved by (+ link), Notes, which the site does not read. Single source for the Beliefs page: `lib/etl/sources/beliefs.py` → `_data/beliefs.json` (shown = Public ∧ Status ∈ {Held, Open question}; Taste its own section; Revised only as history under its shown replacement, orphans dropped; Dropped/Pending never). |
| **Questions** (Research Log) | `collection://41c3f93c-a2bc-809c-b5f1-000b9ebc1cdc` | Title, Asked on, Theme, Related / Related to, Post (published post URL), Written about? — **no Public field** |
| Lineage pages | one Notion page per concept (e.g. "Pleasure: lineage") | Prose compiled by Claude from his notes: Now / History / Boundary beliefs / For Rees to check |

Beliefs register on Dec 1: 113 rows (45 Held·Public incl. 14 Taste, 3 Open question·Public, 5 Revised·Public,
3 Revised·private, 5 Open question·private, 51 Pending, 1 Dropped); seeded Concepts include Love, Pleasure, Unbundling.
Where F1–F3 below say "Positions", read "Beliefs register" (Stance → Status, His words → Quote, Since → Date stated).

#### F1. Export: Notion → `_data/lineage.json` (+ generated concept stubs)
- New ETL source `lib/etl/sources/notion_lineage.py`, run **locally** like the other sources
  (no new workflow, no scheduled run). Token from `NOTION_TOKEN` in the environment (or the
  existing `.env`, already gitignored); never committed. An internal integration shared with
  the three databases only.
- **Fail closed, row by row.** A Concept is exported only if `Public` ✓ and Status ∈
  {Confirmed, Dormant}. A Position only if `Public` ✓, Status ∈ {Current, Superseded}, and at
  least one of its Concepts is exported. `Proposed` never leaves Notion, whatever `Public` says.
- **Questions have no `Public` flag.** Export a Question only when a public Concept or
  Position links it, and only Title, Asked on (month precision) and Post. Never Trigger or
  Returns to (those quote chats). See open question 4.
- **Links.** Never emit a `notion.so`/`notion.com` URL. `Moved by link`, `Source` and `Post`
  pass only if they point at reeswrites.com or a public non-Notion URL; otherwise keep the
  `Moved by` text and drop the link. Notion `<mention>`s become plain text.
- **Private people.** Reuse workstream A's name scan on Claim, His words, Moved by and
  Current conception; a hit holds the row (and logs it) rather than redacting.
- **Supersession chains.** Follow `Supersedes`/`Superseded by` to build one chain per belief
  (oldest → current). A private link inside a chain becomes a gap marker
  `{ "hidden": true, "since": "<year>" }` so the timeline can say "an earlier view isn't
  public" without leaking it. Cycles or two Current rows in one chain fail the export.
- **Voice layers.** Map `Authorship` to the §5B layers: Rees → `rees`, Mixed → `rees-edited`,
  AI → `claude`. `His words` is always `rees` (verbatim); the Claim and Current conception
  carry the row's Authorship. Unknown/empty Authorship → `claude` (principle: when unsure, not
  his).
- **Lineage page bodies are not exported in v1.** They are Claude-compiled and full of
  "For Rees to check". Same rule as the Notion taste hubs (§5B): they come over after Rees
  rewrites them, and until then anything taken from them carries the *Claude* rule. v1 builds
  the lineage timeline from Positions rows only, which already hold dates, stances, his
  words and what moved them.
- Output: `_data/lineage.json` = `{ generated, concepts: [...], chains: [...], questions:
  [...] }`, keyed by slug (from Concept title; Aliases kept for redirects later). GitHub Pages'
  safe mode can't generate pages from data, so the ETL also writes one stub per concept,
  `_concept/<slug>.md` (frontmatter `concept: <slug>` only, body empty), committed like data.
  A concept that stops being public has its stub deleted on the next run.

#### F2. Pages
- **Collection** `concept` → `/concept/:name/`, layout `_layouts/concept.html`. Index at
  `/concept/` grouped by Status (live · dormant), and family trees from Split from/into.
- **Concept page** (top to bottom):
  1. Title, aliases, last-changed date (latest `Since`).
  2. **Now:** Current conception, with its voice-layer rule; then the Current positions as
     cards: Claim, stance chip, Kind tag, Since, "His words" as a plain verbatim quote.
  3. **Lineage timeline:** vertical, oldest at bottom → newest at top (or a toggle). Each
     version is a node: date, stance chip, claim, his words. Superseded nodes are drawn with
     a strikethrough-free "was" label and full-strength text (per the dimming rule: only
     *done* things dim; an old belief is history, not gone). Between nodes, a "moved by"
     connector with the event (book, chat, save, person) and its link when public.
     Substantive and Boundary changes get separate lanes (two columns on desktop, interleaved
     with a tag on mobile), since the lineage pages show they move differently.
  4. **Split from / into:** small family tree linking sibling concept pages.
  5. **Open questions** under this concept (Questions linked), each linking its post if
     written, else marked "not written about yet: ask him" (ties to the email affordance).
  6. Writing on it: thoughts and posts whose tags or backlinks hit the concept or its aliases.
  7. Legend + "Email me about this" footer and CreativeWork JSON-LD, reusing §5B/§5C parts.
- **Belief timeline view** (`/beliefs/timeline/` or a tab on the Beliefs page): every chain,
  newest change first, filterable by concept and by Kind. Answers "what has Rees changed
  his mind about lately, and why".
- **Refreshed Beliefs page** (`pages/about/Beliefs.md`). Keep the hand-written list as is
  (it is his, verbatim, and predates the databases). Add above it a short "Where I stand
  now" block generated from Current public positions, grouped by concept, each linking its
  concept page; and an "I changed my mind" strip of the latest 3 supersessions. No rewrite of
  his list. Note: the main checkout has uncommitted edits to this file (Dec 1), so rebase
  on whatever lands first.
- **Refreshed Big Questions page.** Keep his bolded questions and post lists. Under each,
  add the concepts it touches (links) and open Research Log questions linked to those
  concepts, marked written / not yet. Mapping Big Question → concepts lives in the page's
  frontmatter (hand-kept, a few lines), not inferred.
- **Agent layer:** `/concept/index.md` (one combined Markdown copy, same pattern as
  `/thought/index.md`) with each chain as dated lines and voice layers marked; add Concepts
  and the belief timeline to `/llms.txt`.
- Menu: add "concepts" under "about me & my site" next to Beliefs and Big Questions.

#### F3. Tests
- **pytest** `lib/tests/sources/test_notion_lineage.py`, fixture JSON shaped like the Notion
  API (no network):
  - Proposed rows and `Public` ✗ rows never appear in output; a Public Position whose only
    Concept is private is dropped.
  - No output string contains `notion.so` / `notion.com`; mentions flattened.
  - Chains: correct order; private middle link → gap marker; cycle and double-Current fail.
  - Authorship → voice-layer mapping, including empty → `claude`.
  - Question export carries only Title / Asked on (month) / Post.
  - Name-scan hit holds the row.
  - Stubs: one `_concept/*.md` per public concept; removed concept's stub deleted.
- **Playwright** `tests/concept.spec.js` against a committed fixture
  (`_data/lineage.fixture.json` + `_concept/fixture-concept.md`, `published: false`, served
  via `--unpublished`, same trick as the thought fixture):
  - Concept page shows Now, current position cards, and a timeline with a superseded node,
    its "moved by" event, and a hidden-gap marker.
  - Every non-Rees text block carries its voice-layer rule and label (ADR-0001 rule extends
    here: an unrendered layer is a failure).
  - Substantive/Boundary lanes both render; split-from/into links resolve.
  - Beliefs page still contains his list unchanged (snapshot of the hand-written part) plus
    the generated block; Big Questions shows concept links.
  - `/concept/index.md` and `/llms.txt` list the concept; no `notion.` URL anywhere in `_site`.
  - Light and dark screenshots checked by eye before marking ready.
- Production build (no `--unpublished`) contains no fixture concept.

#### F4. Order of work (each a small PR)
1. F1 export + pytest (data only, no pages).
2. Concept layout + collection + concept.spec.js on the fixture.
3. Belief timeline + Beliefs refresh.
4. Big Questions refresh + agent layer + menu.

## Posts are the evergreen end of one garden (decided Dec 1, 2026)

Decided by Rees in a claude.ai chat on 2026-12-01. Where this conflicts with anything above
(e.g. §3 treating posts as a separate "dated, finished" surface), this section wins.

- **One garden, different maturity.** Posts and thoughts are the same garden at different
  stages: seedling → budding → evergreen. Posts are the evergreen end. They get everything
  thoughts get: maturity badges, voice layers (margin rules, §5B), the agent layer (JSON-LD,
  `llms.txt`, `/index.md` copies, "Email me about this"; §5C), and links to their
  Beliefs/Concepts lineage (§5F).
- **Notion is the only editing source, for posts too.** All 325 posts were copied into a
  Notion garden database on Dec 1 (Source = "Site import"). The site becomes push-only
  output: once the push pipeline lands, nobody edits `_posts/` by hand.
- **Revision rule.** In Rees's words: *"there could be some revisions in place, but if
  there's a larger update, I would probably just create a new document or something, or like
  my belief would change and the lineage would be different."* So: small fixes are made in
  place; a change of mind is a **new entry**, and the old entry stays up, marked
  "superseded by" with a link to the new one (lineage records the change).
- **Publishing rule.** Otto may synthesize and draft, but nothing goes live without Rees. In
  his words: *"things can be synthesized and stuff like that, but it'll never be published
  without me, right?"* So:
  - `Publish` in the Notion garden database is ticked only by Rees. AI-made or AI-edited
    entries always start with `Publish` unticked.
  - The push pipeline (§5D) only pushes entries with `Publish` ticked by Rees.
  - Republishing counts as publishing: any change to an already-published entry whose last
    editor isn't Rees (or that Otto touched) is held, not pushed, until he approves it in chat.
  - Mirrors the Trust ladder row "Publishing to the live site" (Never climbs).

### G. Unify posts and thoughts (Claude Code)
- One rendering path for `_posts/` and `_thought/`: maturity badge, voice layers (margin
  rules), and a "superseded by" banner linking the newer entry.
- Extend the agent layer (§5C) to posts: JSON-LD, `/index.md` copies, `llms.txt` entries,
  "Email me about this".
- Keep URLs stable: every existing `/posts/…` URL keeps resolving; no redirect is broken.
- Tests: Playwright coverage for a post with a maturity badge, a voice-layered block and a
  superseded-by banner; a URL-stability check against the current sitemap.
- Open question: does the Notion push for posts **overwrite** existing `_posts/` files in
  place, or **generate** them from scratch each time? (Also §7 Q7.)

**Status (built 2026-12-01, draft PR "Posts join the garden"):**
- One rendering path: `_includes/garden/` (setup, jsonld, maturity, ai-notice, foot,
  supersession, resolve) used by `_layouts/post.html` and `_layouts/thought.html`;
  `static/js/voice-layers.js`; one CSS home in `static/css/theme.css` ("The garden").
- Agent layer for posts: one `BlogPosting` JSON-LD per post (seo-tag's dropped),
  "Email me about this", `/posts/index.md` + one copy per year at `/posts/<year>/index.md`
  (root `posts-as-markdown*.txt`; all posts in one file would be ~1.6 MB). **A new year
  needs a new `posts-as-markdown-<year>.txt`** (the spec fails until it exists). ~30 posts
  whose file names contain `, ? : " ! '` (refused by Jekyll's include tags) appear in the
  copies as rendered HTML; the push can fix this by writing safe file names.
- URL stability: `tests/fixtures/sitemap-urls.json` (400 sitemap paths + 12 redirects from
  pre-G master) checked by `tests/url-stability.spec.js`.
- **Front matter for the Notion push** (one place; also commented in `_config.yml`):
  - `maturity`: seedling | budding | evergreen. Posts default to evergreen.
  - `voice_layers`: `[rees, rees-edited, claude, quote]`. Markers found in the body are
    added even if undeclared, so attribution never degrades to "his".
  - `superseded_by`: the newer entry — a site URL (`/posts/x/`, `/thought/y/`), a post
    slug, a `post_url` target (`2025-08-24-What-is-play`) or a thought name. Shows a banner
    at the top and goes into JSON-LD as `additionalProperty` `supersededBy` (schema.org has
    no creative-work term for it). An unresolvable value fails `tests/garden.spec.js`.
  - `supersedes`: the older entry, same forms; a "Replaces" line and JSON-LD `isBasedOn`.
  - `tended`: last meaningful revision → JSON-LD `dateModified` (else `last_modified_at`,
    `updated_at`, then the post date).
- Not done: the Notion → `_posts/` push itself; Q7 stays open.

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
4. Research Log Questions have no `Public` field. Plan (§5F1) exports only titles of
   questions linked from public concepts/positions. Add a `Public` checkbox instead?
5. Dormant concepts: show them (marked dormant) or hide until revived? Plan shows them.
6. Lineage page prose: wait for your rewrite (plan default), or show it now under the
   *Claude* rule?
7. Notion push for posts: overwrite existing `_posts/` files in place, or generate them from
   scratch? (See "Posts are the evergreen end of one garden", workstream G.)
