---
title: Some Things I Believe
permalink: /about-beliefs/
layout: playful_page
started_at: "2024-07-14 12:49:00"
---

{%- comment -%}
Generated from _data/beliefs.json, the public projection of the Notion
"Beliefs register" (lib/etl/sources/beliefs.py; `prepare beliefs`). Only the
intro, the credit, the legend and the taste pointer are hand-written; the rest
is the data:
  - held: Public Held rows (not Taste), the 2024 list first;
  - open: Public Open question rows, under "Things I'm unsure about";
  - each row's Revised history, already resolved by the ETL.
  - taste (Kind Taste) rows are not here: they render on /taste/ under
    "What draws me in", and this page only points there.
Dropped and Pending rows never reach the data file.
Voices (thought-ecosystem plan §5B): the quoted text is Rees verbatim; the bold
lines are labels, never styled as his words. See _includes/belief.html; the
row styles live in static/css/theme.css ("Belief rows").

Area pills: one per register Area among the shown rows (count desc, then name),
plus "All" and "Unsure" (the open questions). static/js/beliefs-filter.js on
the shared static/js/pill-filter.js filters by each row's data-areas and
writes ?area=<slug>. The bar is `hidden` until that script runs, so without
JavaScript every belief shows and no pills do.
{%- endcomment -%}
{%- assign b = site.data.beliefs -%}
{%- assign shown = b.held | concat: b.open -%}
{%- assign all_areas = "" | split: "" -%}
{%- for r in shown -%}{%- assign all_areas = all_areas | concat: r.areas -%}{%- endfor -%}
{%- assign pill_keys = "" | split: "" -%}
{%- assign uniq_areas = all_areas | uniq -%}
{%- for a in uniq_areas -%}
{%- assign n = 0 -%}
{%- for x in all_areas -%}{%- if x == a -%}{%- assign n = n | plus: 1 -%}{%- endif -%}{%- endfor -%}
{%- assign k = 9999 | minus: n | append: "|" | append: n | append: "|" | append: a -%}
{%- assign pill_keys = pill_keys | push: k -%}
{%- endfor -%}
{%- assign pill_keys = pill_keys | sort -%}

Inspired by: [Nat Friedman's](http://nat.org/) "Some things I believe".

{% include belief-legend.html id="voice-legend" %}

<div id="belief-filter" class="belief-filter" hidden>
<div class="belief-filter__pills" role="group" aria-label="Filter beliefs by area">
<button type="button" class="btn btn-sm btn-outline-secondary filter-pill" data-area="all" aria-pressed="true">All <span class="filter-pill__count">{{ shown.size }}</span></button>
{%- for k in pill_keys -%}
{%- assign parts = k | split: "|" %}
<button type="button" class="btn btn-sm btn-outline-secondary filter-pill" data-area="{{ parts[2] | slugify }}" aria-pressed="false">{{ parts[2] | escape }} <span class="filter-pill__count">{{ parts[1] }}</span></button>
{%- endfor %}
{% if b.open.size > 0 -%}
<button type="button" class="btn btn-sm btn-outline-secondary filter-pill" data-area="unsure" aria-pressed="false">Unsure <span class="filter-pill__count">{{ b.open.size }}</span></button>
{%- endif %}
</div>
<p class="belief-filter__count" aria-live="polite">Showing {{ shown.size }} of {{ shown.size }}</p>
</div>

<p data-filter-section="beliefs-current">In no particular order:</p>

<ul class="beliefs" id="beliefs-current" data-filterable>
{%- for r in b.held -%}{%- include belief.html row=r -%}{%- endfor -%}
</ul>

{% if b.taste.size > 0 -%}
<p class="beliefs-taste-pointer" data-filter-unfiltered-only>What draws me in — likes and pulls rather than beliefs — lives with my <a href="/taste/#what-draws-me-in">taste hubs</a>.</p>
{%- endif %}

{% if b.open.size > 0 -%}
<h2 id="things-im-unsure-about" class="h4 mt-4" data-filter-section="beliefs-unsure">Things I'm unsure about</h2>

<ul class="beliefs" id="beliefs-unsure" data-filterable>
{%- for r in b.open -%}{%- include belief.html row=r extra_keys="unsure" -%}{%- endfor -%}
</ul>
{%- endif %}

<script src="/static/js/pill-filter.js" defer></script>
<script src="/static/js/beliefs-filter.js" defer></script>
