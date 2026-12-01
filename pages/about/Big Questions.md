---
title: Big Questions
permalink: /about-big-questions/
layout: playful_page
started_at: "2024-05-04 10:25:00"
---

{%- comment -%}
Generated from _data/big_questions.json, a snapshot from Notion that a later
Notion → site push replaces wholesale. Only the intro and the credit are
hand-written. Per question:
  - `was`: the question's earlier wording on this page. Shown small as
    "earlier: …" only when it differs from the current wording (`status`
    "reworded"; a "kept" question has was == question, a "new" one has none).
  - `status` (new | reworded | kept) is carried as data-status, not shown.
  - Sub-questions: `wording: rees` is his phrasing, plain; anything else is
    machine wording and carries the claude voice-layer rule and label.
  - Links go through _includes/site-href.html (no notion.* URLs; this site's
    own URLs become root-relative).
{%- endcomment -%}
{%- assign has_machine = false -%}
{%- for q in site.data.big_questions -%}
{%- for s in q.sub_questions -%}
{%- unless s.wording == "rees" -%}{%- assign has_machine = true -%}{%- endunless -%}
{%- endfor -%}
{%- endfor -%}

<style>
            /* Voice-layer look: static/css/theme.css ("The garden"). */
            .big-question { margin: 0 0 2rem; }
            .big-question__question { font-size: 1.2rem; font-weight: 700; margin-bottom: 0.2rem; }
            .big-question__was { font-size: 0.85rem; margin-bottom: 0.5rem; }
            .sub-questions { list-style: none; padding-left: 0; margin: 0.5rem 0 0.6rem; }
            .sub-question { padding-left: calc(1rem + 3px); margin: 0 0 0.45rem; }
            .sub-question.voice-span { margin: 0 0 0.45rem; padding: 0 0 0 1rem; }
            .sub-question .voice-span__label { display: inline; margin: 0 0.45rem 0 0; font-size: 0.72rem; }
            .sub-question__links { font-size: 0.9em; }
            .big-question__posts { font-size: 0.92rem; margin-bottom: 0; }
            .voice-legend { font-size: 0.9rem; }
</style>

Inspired by [Tracy Durnell's page](https://tracydurnell.com/questions/) of the same name.

A lot of my writing is an effort to understand the world around me. These questions are not always at the forefront of my mind while writing, but I think they do help trace an undercurrent to a lot of my work on this site.

I have the more central questions bolded, with the various articles that I have written and deemed to fall under that question. I also identified a sub-question that I think was at the center of each post.

{% include voice-legend.html claude=has_machine claude_text="worded by Claude" %}

<div class="big-questions" id="big-questions">
{%- for q in site.data.big_questions -%}
<section class="big-question" id="{{ q.question | slugify }}" data-status="{{ q.status }}">
<h2 class="big-question__question">{{ q.question | escape }}</h2>
{%- if q.was and q.was != q.question -%}
<p class="big-question__was">earlier: {{ q.was | escape }}</p>
{%- endif -%}
{%- if q.sub_questions.size > 0 -%}
<ul class="sub-questions">
{%- for s in q.sub_questions -%}
{%- if s.wording == "rees" -%}
<li class="sub-question" data-wording="rees">
{%- else -%}
<li class="sub-question voice-span voice-span--claude" data-wording="machine"><span class="voice-span__label">Worded by Claude</span>
{%- endif -%}
<span class="sub-question__text">{{ s.text | escape }}</span>
{%- assign _shown = 0 -%}
{%- for l in s.links -%}
{%- include site-href.html url=l.url -%}
{%- if safe_href != "" -%}
{%- if _shown == 0 %} <span class="sub-question__links">→ {% else %}, {% endif -%}
<a href="{{ safe_href }}">{{ l.title | escape }}</a>
{%- assign _shown = _shown | plus: 1 -%}
{%- endif -%}
{%- endfor -%}
{%- if _shown > 0 -%}</span>{%- endif -%}
</li>
{%- endfor -%}
</ul>
{%- endif -%}
{%- assign _shown = 0 -%}
{%- for p in q.posts -%}
{%- include site-href.html url=p.url -%}
{%- if safe_href != "" -%}
{%- if _shown == 0 -%}<p class="big-question__posts">Writing on it: {% else %} · {% endif -%}
<a class="big-question__post" href="{{ safe_href }}">{{ p.title | escape }}</a>
{%- assign _shown = _shown | plus: 1 -%}
{%- endif -%}
{%- endfor -%}
{%- if _shown > 0 -%}</p>{%- endif -%}
</section>
{%- endfor -%}
</div>
