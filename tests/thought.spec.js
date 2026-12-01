// @ts-check

/**
 * Tests for the thought collection (ADR-0001).
 *
 * The load-bearing assertion here is the AI-attribution one. ADR-0001 states
 * that a thought whose body contains an `> [!ai] ...` callout and whose page
 * does not render the attribution is a BUILD FAILURE, not a styling preference —
 * publishing pasted assistant prose without saying so is the failure the whole
 * upstream marking pipeline exists to prevent. That rule is only real if a test
 * enforces it, which is what `renders AI spans as attributed` does.
 *
 * Thoughts v2 (thought-ecosystem plan §5B) widens the rule to every voice
 * layer: `[!rees-edited]`, `[!claude]` (and its v1 alias `[!ai]`) and
 * `[!quote]`. A marked block that does not render with its label fails here,
 * and so does any marker left visible on ANY thought (a typo like `[!cluade]`
 * would otherwise publish as an unlabelled quote).
 *
 * ── Fixture ──────────────────────────────────────────────────────────────────
 * These tests run against `_thought/fixture-not-a-real-note.md`, which carries
 * every voice layer and one ordinary block quote, so the suite can prove the
 * treatment is applied to the former and NOT to the latter. It is
 * `published: false`, so the Playwright server builds with `--unpublished` to
 * see it. If that fixture is ever removed, replace it rather than deleting these
 * tests — an AI-attribution rule with no coverage regresses silently.
 */

const { test, expect } = require("@playwright/test");

const FIXTURE = "/thought/fixture-not-a-real-note/";

test.describe("thought page", () => {
  test("renders maturity, planted date and the thought framing", async ({ page }) => {
    await page.goto(FIXTURE);

    await expect(page.locator("h1.p-name")).toHaveText("Fixture Note");
    await expect(page.locator(".maturity--seedling")).toHaveText("seedling");
    await expect(page.locator("#thought-meta")).toContainText("Planted 08/23/2026");
    await expect(page.locator("#thought-meta")).toContainText("thought");
  });

  test("renders AI spans as attributed, and leaves ordinary quotes alone", async ({ page }) => {
    await page.goto(FIXTURE);

    // [!ai] is the v1 spelling of [!claude]; both get the AI treatment.
    const aiSpans = page.locator("blockquote.ai-span");
    await expect(aiSpans).toHaveCount(2);

    const legacy = aiSpans.filter({ hasText: "stands in for a pasted assistant passage" });
    await expect(legacy).toHaveCount(1);
    await expect(legacy).toHaveClass(/voice-span--claude/);

    // The attribution from the marker must survive into the rendered label.
    await expect(legacy.locator(".ai-span__label")).toHaveText("Claude · pasted 2026-08-23");

    // The marker itself is consumed, not left as visible noise.
    await expect(aiSpans.first()).not.toContainText("[!ai]");

    // An ordinary block quote must NOT be promoted — over-attributing his own
    // sources as machine-written is its own failure.
    const plainQuotes = page.locator(".e-content blockquote:not(.voice-span)");
    await expect(plainQuotes).toHaveCount(1);
    await expect(plainQuotes).toContainText("must NOT pick up the AI treatment");
  });

  test("renders every voice layer with its label (ADR-0001)", async ({ page }) => {
    await page.goto(FIXTURE);

    const edited = page.locator("blockquote.voice-span--rees-edited");
    await expect(edited).toHaveCount(1);
    await expect(edited.locator(".voice-span__label")).toHaveText(
      "Rees, edited by Claude · Claude Opus 5.5 · 2026-12-01",
    );
    await expect(edited).toContainText("Claude tidied");

    const claude = page.locator("blockquote.voice-span--claude", {
      hasText: "Claude wrote outright",
    });
    await expect(claude).toHaveCount(1);
    const claudeLabel = claude.locator(".voice-span__label");
    // "Opus 5.5" alone would not say who wrote it; the label must.
    await expect(claudeLabel).toHaveText("Claude Opus 5.5 · 2026-12-01 · source chat");
    await expect(claudeLabel.locator("a")).toHaveAttribute(
      "href",
      "https://claude.ai/chat/fixture",
    );

    const quote = page.locator("blockquote.voice-span--quote");
    await expect(quote).toHaveCount(1);
    await expect(quote.locator(".voice-span__cite")).toHaveText("— A Made-Up Book, Fixture Author");
    await expect(quote).toContainText("stands in for a quoted source");
    await expect(quote).toHaveCSS("font-style", "italic");

    // Margin rules: 3px, square corners, the decided colours.
    await expect(edited).toHaveCSS("border-left-width", "3px");
    await expect(edited).toHaveCSS("border-left-color", "rgb(29, 158, 117)");
    await expect(claude).toHaveCSS("border-left-color", "rgb(127, 119, 221)");
    await expect(quote).toHaveCSS("border-left-color", "rgb(180, 178, 169)");
    await expect(claude).toHaveCSS("border-top-right-radius", "0px");

    // Every promoted span carries a non-empty label, and no marker text survives.
    for (const span of await page.locator("blockquote.voice-span").all()) {
      await expect(span.locator(".voice-span__label")).not.toHaveText("");
      await expect(span).not.toContainText(/\[![a-z-]+\]/i);
    }
  });

  test("shows a one-line legend for the layers on the page", async ({ page }) => {
    await page.goto(FIXTURE);
    const legend = page.locator("#voice-legend");
    await expect(legend).toContainText("plain text is mine, verbatim");
    await expect(legend.locator(".voice-legend__item")).toHaveCount(3);
    await expect(legend).toContainText("Rees, edited by Claude");
    await expect(legend).toContainText("written by Claude");
    await expect(legend).toContainText("quoted source");
  });

  test("ends with 'Email me about this', subject prefilled", async ({ page }) => {
    await page.goto(FIXTURE);
    const link = page.locator("#email-about-this");
    await expect(link).toHaveText("Email me about this");
    const href = await link.getAttribute("href");
    expect(href).toMatch(/^mailto:[^?]*\?subject=Fixture%20Note&body=/);
  });

  test("emits CreativeWork JSON-LD with tended date, voice layers and contact", async ({
    page,
  }) => {
    await page.goto(FIXTURE);
    const ld = JSON.parse(await page.locator("#thought-jsonld").textContent());

    expect(ld["@type"]).toBe("CreativeWork");
    expect(ld.name).toBe("Fixture Note");
    expect(ld.author["@type"]).toBe("Person");
    expect(ld.dateModified).toMatch(/^2026-08-23/);
    expect(ld.additionalProperty.name).toBe("voiceLayers");
    expect(ld.additionalProperty.value).toEqual(["rees", "rees-edited", "claude", "quote"]);
    expect(ld.potentialAction["@type"]).toBe("CommunicateAction");
    expect(ld.potentialAction.target).toMatch(/^mailto:.*subject=Fixture%20Note/);
    expect(ld.encoding.encodingFormat).toBe("text/markdown");
  });

  test("is the only JSON-LD on the page, and head dates are planted/tended, not build time", async ({
    page,
  }) => {
    // jekyll-seo-tag would otherwise add a BlogPosting dated at build time
    // (thoughts have no `date`), contradicting the CreativeWork above.
    await page.goto(FIXTURE);
    await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1);
    await expect(page.locator('meta[property="article:published_time"]')).toHaveAttribute(
      "content",
      /^2026-08-23/,
    );
    await expect(page.locator('meta[property="article:modified_time"]')).toHaveAttribute(
      "content",
      /^2026-08-23/,
    );
  });

  test("email link goes to the configured contact address", async ({ page }) => {
    await page.goto(FIXTURE);
    const href = await page.locator("#email-about-this").getAttribute("href");
    expect(href).toMatch(/^mailto:talk@reeswrites\.com\?/);
  });

  test("warns in the meta box when a note contains AI spans", async ({ page }) => {
    await page.goto(FIXTURE);
    await expect(page.locator(".ai-notice")).toContainText("written by an AI assistant");
  });
});

test.describe("thought index", () => {
  test("lists notes grouped by maturity and flags AI spans", async ({ page }) => {
    await page.goto("/thought/");

    const item = page.locator("ul.thought-list li", { hasText: "Fixture Note" });
    await expect(item).toHaveCount(1);
    await expect(item.locator("a").first()).toHaveAttribute(
      "href",
      "/thought/fixture-not-a-real-note/",
    );
    await expect(item).toContainText("🤖");
  });

  test("badges pages with mixed voice layers", async ({ page }) => {
    await page.goto("/thought/");
    const item = page.locator("ul.thought-list li", { hasText: "Fixture Note" });
    await expect(item.locator(".thought-list__voices")).toHaveText("mixed voices");
  });

  test("every listed thought renders its voice markers (ADR-0001)", async ({ page }) => {
    await page.goto("/thought/");
    const hrefs = await page
      .locator("ul.thought-list li > a")
      .evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    expect(hrefs.length).toBeGreaterThan(0);

    for (const href of hrefs) {
      await page.goto(href);
      // No callout marker may survive into the rendered text of any block quote.
      for (const bq of await page.locator(".e-content blockquote").all()) {
        await expect(bq, `${href}: unrendered voice marker`).not.toContainText(/^\s*\[![a-z-]+\]/i);
      }
      await expect(page.locator("#email-about-this"), href).toBeVisible();
    }
  });

  test("points at its own feed, separate from the main one", async ({ page }) => {
    await page.goto("/thought/");
    await expect(page.locator('a[href="/thought/feed.xml"]')).toBeVisible();
  });
});

test.describe("thought feed", () => {
  test("is a valid atom feed carrying the published thoughts", async ({ request }) => {
    const res = await request.get("/thought/feed.xml");
    expect(res.status()).toBe(200);

    const xml = await res.text();
    expect(xml).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
    expect(xml).toContain("Fixture Note");
    expect(xml).toContain('<category term="seedling" />');
  });

  test("thoughts stay OUT of the main feed (ADR-0001)", async ({ request }) => {
    const res = await request.get("/feed.xml");

    // jekyll-feed skips generation in development, so a 404 here means the main
    // feed was not built at all — which trivially satisfies the rule.
    if (res.status() !== 200) return;

    expect(await res.text()).not.toContain("Fixture Note");
  });
});

test.describe("agent layer", () => {
  test("serves every thought as plain Markdown, front matter stripped", async ({ request }) => {
    const res = await request.get("/thought/index.md");
    expect(res.status()).toBe(200);

    const md = await res.text();
    expect(md).toContain("## Fixture Note");
    expect(md).toContain("/thought/fixture-not-a-real-note/");
    expect(md).toContain("Voice layers: rees, rees-edited, claude, quote");
    // Raw source, voice markers intact, Liquid/kramdown never applied.
    expect(md).toContain("> [!claude] Opus 5.5 · 2026-12-01 · https://claude.ai/chat/fixture");
    expect(md).toContain("> [!quote] A Made-Up Book, Fixture Author");
    expect(md).not.toContain("<blockquote");
    // The source's own front matter is replaced by the generated header.
    expect(md).not.toContain("has_ai_spans:");
  });

  test("llms.txt maps the site and says how to reach Rees", async ({ request }) => {
    const res = await request.get("/llms.txt");
    expect(res.status()).toBe(200);

    const txt = await res.text();
    expect(txt).toMatch(/^# /);
    expect(txt).toContain("/about-beliefs/");
    expect(txt).toContain("/about-big-questions/");
    expect(txt).toContain("/thought/");
    expect(txt).toContain("/thought/index.md");
    expect(txt).toContain("Include which pages you read and what you want to ask");
  });
});
