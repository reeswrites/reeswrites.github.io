---
title: Some Things I Believe
permalink: /about-beliefs/
layout: playful_page
started_at: "2024-07-14 12:49:00"
---

{%- comment -%}
Generated from _data/positions.json, a snapshot of the Notion Positions
database that a later Notion → site push replaces wholesale. Only the intro and
the credit are hand-written; everything below them comes from the data:
  - Current rows only. Superseded rows appear solely inside the "I used to
    think" line of the belief that replaced them; Proposed never renders.
  - Stance Wondering → "Things I'm unsure about"; every other stance above it.
  - Voice layers per row: see _includes/belief.html.
{%- endcomment -%}
{%- assign current = site.data.positions | where: "status", "Current" -%}
{%- assign has_edited = false -%}
{%- assign has_claude = false -%}
{%- assign n_unsure = 0 -%}
{%- for r in current -%}
{%- if r.stance == "Wondering" -%}{%- assign n_unsure = n_unsure | plus: 1 -%}{%- endif -%}
{%- case r.authorship -%}
{%- when "Rees" -%}
{%- when "Mixed" -%}{%- assign has_edited = true -%}
{%- else -%}{%- assign has_claude = true -%}
{%- endcase -%}
{%- endfor -%}

<style>
{% include voice-layers-css.html %}
            .beliefs { list-style: none; padding-left: 0; }
            .belief { margin: 0 0 1.1rem; }
            .belief > .belief__body { padding-left: calc(1rem + 3px); }
            .belief > .belief__body.voice-span { margin: 0; padding: 0.1rem 0 0.1rem 1rem; }
            .belief p { margin-bottom: 0; }
            .belief__was, .belief__his-words { font-size: 0.88em; margin-top: 0.25rem; }
            .belief__his-words { padding-left: calc(1rem + 3px); margin-top: 0.3rem; }
            .belief__stance, .belief__source { font-size: 0.85em; }
            .voice-legend { font-size: 0.9rem; }
</style>

Inspired by: [Nat Friedman's](http://nat.org/) "Some things I believe".

{% include voice-legend.html rees_edited=has_edited claude=has_claude %}

In no particular order:

<ul class="beliefs" id="beliefs-current">
{%- for r in current -%}
{%- unless r.stance == "Wondering" -%}{%- include belief.html row=r -%}{%- endunless -%}
{%- endfor -%}
</ul>

{% if n_unsure > 0 -%}
<h2 id="things-im-unsure-about" class="h4 mt-4">Things I'm unsure about</h2>

<ul class="beliefs" id="beliefs-unsure">
{%- for r in current -%}
{%- if r.stance == "Wondering" -%}{%- include belief.html row=r -%}{%- endif -%}
{%- endfor -%}
</ul>
{%- endif %}
