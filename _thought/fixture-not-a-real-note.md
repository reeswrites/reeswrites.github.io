---
title: Fixture Note
slug: fixture-not-a-real-note
description: Test fixture. Not a real thought; excluded from production builds.
maturity: seedling
planted: 2026-08-23
tended: 2026-08-23
tags: [Testing]
has_ai_spans: true
voice_layers: [rees, rees-edited, claude, quote]

# NOT a real thought. This is the Playwright fixture for the thought
# collection (tests/thought.spec.js), kept in-tree so the AI-attribution
# assertion — which ADR-0001 makes a build failure — always has something to
# assert against. It carries all four voice layers (plan §5B): unmarked text
# (Rees verbatim), [!rees-edited], [!claude] (plus the v1 [!ai] alias) and
# [!quote], and one ordinary block quote that must stay unmarked.
#
# `published: false` keeps it out of every ordinary build, so it cannot reach
# the live site. The test server passes `--unpublished` to bring it back.
published: false
---

Fixture note. It exercises the thought collection, layout, index and feed,
and is excluded from production builds by `published: false`.

> [!ai] Claude · pasted 2026-08-23
> This paragraph stands in for a pasted assistant passage. It should render with
> the attributed AI treatment rather than as an ordinary block quote.

An ordinary quote, for contrast:

> This one is a normal block quote and must NOT pick up the AI treatment.

Unmarked text like this line is Rees, verbatim.

> [!rees-edited] Claude Opus 5.5 · 2026-12-01
> This paragraph stands in for something Rees wrote and Claude tidied. It must
> carry the teal edited-by-Claude rule.

Back to Rees, verbatim.

> [!claude] Opus 5.5 · 2026-12-01 · https://claude.ai/chat/fixture
> This paragraph stands in for text Claude wrote outright, with its source chat
> linked.

And Rees again, before a quote.

> [!quote] A Made-Up Book, Fixture Author
> This paragraph stands in for a quoted source and must show its citation.
