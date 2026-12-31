---
description: Test fixture. Not a real post; excluded from production builds.
layout: post
links:
  citations: []
  external: []
  internal: []
publish_datetime: '2026-12-01T11:23:30-05:00'
published: false
slug: fixture-garden-post
supersedes: 2020-01-01-fixture-superseded-post
tags:
- Testing
- '2026'
tended: 2026-12-01
title: Fixture Garden Post
type: article
voice_layers:
- rees
- rees-edited
- claude
- quote
---

Fixture post. Unmarked text like this line is Rees, verbatim. It links to a
real post with Liquid: [What is play?]({% post_url 2025-08-24-What-is-play %}).

> This one is a normal block quote and must NOT pick up a voice treatment.

> [!rees-edited] Claude Opus 5.5 · 2026-12-01
> This paragraph stands in for something Rees wrote and Claude tidied.

> [!claude] Opus 5.5 · 2026-12-01 · https://claude.ai/chat/fixture-post
> This paragraph stands in for text Claude wrote outright.

> [!quote] A Made-Up Essay, Fixture Author
> This paragraph stands in for a quoted source.

> [!cluade] Opus 5.5
> A typo'd marker: it must stay visible so a spec catches it.

{% include embed.html provider="youtube" id="fixture00000" url="https://www.youtube.com/watch?v=fixture00000" title="A fixture video" %}

Back to Rees, verbatim, at the end.