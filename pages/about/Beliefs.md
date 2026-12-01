---
title: Some Things I Believe
permalink: /about-beliefs/
layout: playful_page
started_at: "2024-07-14 12:49:00"
---

{%- comment -%}
Generated from _data/beliefs.json, the public projection of the Notion
"Beliefs register" (lib/etl/sources/beliefs.py; `prepare beliefs`). Only the
intro, the credit and the legend are hand-written; the rest is the data:
  - held: Public Held rows (not Taste), the 2024 list first;
  - taste: Public Held rows of Kind Taste, their own section;
  - open: Public Open question rows, under "Things I'm unsure about";
  - each row's Revised history, already resolved by the ETL.
Dropped and Pending rows never reach the data file.
Voices (thought-ecosystem plan §5B): the quoted text is Rees verbatim; the bold
lines are labels, never styled as his words. See _includes/belief.html.
{%- endcomment -%}
{%- assign b = site.data.beliefs -%}

<style>
{% include voice-layers-css.html %}
            .beliefs { list-style: none; padding-left: 0; }
            .belief { margin: 0 0 1.1rem; }
            .belief p { margin-bottom: 0; }
            .belief__label { font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; font-weight: 600; font-size: 0.88em; }
            .belief__label + .belief__words { margin-top: 0.15rem; }
            .belief__quote { font-style: normal; }
            .belief__meta, .belief__was, .belief__sources { font-size: 0.85em; }
            .belief__sources { margin-top: 0.15rem; margin-bottom: 0; }
            .belief__meta { color: #555; margin-top: 0.15rem; }
            .belief__was { margin-top: 0.3rem; padding-left: 0.9rem; border-left: 2px solid #ccc; }
            .belief__was .belief__label { font-size: 1em; }
            [data-bs-theme="dark"] .belief__meta { color: #b5b5b5; }
            [data-bs-theme="dark"] .belief__was { border-left-color: #555; }
            .voice-legend { font-size: 0.9rem; }
</style>

Inspired by: [Nat Friedman's](http://nat.org/) "Some things I believe".

<p id="voice-legend" class="voice-legend">Headings are short labels; quoted text is mine, verbatim.</p>

In no particular order:

<ul class="beliefs" id="beliefs-current">
{%- for r in b.held -%}{%- include belief.html row=r -%}{%- endfor -%}
</ul>

{% if b.taste.size > 0 -%}
<h2 id="matters-of-taste" class="h4 mt-4">Matters of taste</h2>

<ul class="beliefs" id="beliefs-taste">
{%- for r in b.taste -%}{%- include belief.html row=r -%}{%- endfor -%}
</ul>
{%- endif %}

{% if b.open.size > 0 -%}
<h2 id="things-im-unsure-about" class="h4 mt-4">Things I'm unsure about</h2>

<ul class="beliefs" id="beliefs-unsure">
{%- for r in b.open -%}{%- include belief.html row=r -%}{%- endfor -%}
</ul>
{%- endif %}
