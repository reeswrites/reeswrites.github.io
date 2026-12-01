// @ts-check

/**
 * Tests for the Beliefs page (pages/about/Beliefs.md), generated from
 * _data/positions.json, a snapshot of the Notion Positions database.
 *
 * Every expectation is derived from the data file at test time, so a fresh
 * Notion → site push (a new snapshot) does not break the suite; only a
 * template that stops honouring the data does.
 *
 * The load-bearing rules (thought-ecosystem plan §5B/§5F, ADR-0001):
 *   - only Current rows are listed; a Superseded row appears solely inside the
 *     "I used to think" line of the belief that replaced it;
 *   - text that is not Rees's carries its voice-layer rule and label
 *     (Mixed → "Rees, edited by Claude", AI or unknown → "Written by Claude");
 *   - his_words is always his verbatim, plain, outside any rule;
 *   - no notion.* URL is ever published.
 */

const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");

const PAGE = "/about-beliefs/";
const ROWS = JSON.parse(
  fs.readFileSync(path.join(__dirname, "..", "_data", "positions.json"), "utf8"),
);
const BY_ID = new Map(ROWS.map((r) => [r.id, r]));
const CURRENT = ROWS.filter((r) => r.status === "Current");
const SURE = CURRENT.filter((r) => r.stance !== "Wondering");
const UNSURE = CURRENT.filter((r) => r.stance === "Wondering");
const SUPERSEDED = ROWS.filter((r) => r.status === "Superseded");
const SUPERSEDING = CURRENT.filter((r) => (r.supersedes || []).length > 0);

/** Authorship → voice layer, same mapping as _includes/belief.html. */
const layerOf = (r) =>
  r.authorship === "Rees" ? "rees" : r.authorship === "Mixed" ? "rees-edited" : "claude";
const LABEL = { "rees-edited": "Rees, edited by Claude", claude: "Written by Claude" };

/** A link the template is allowed to publish: http(s), never notion.*. */
const isPublic = (u) => typeof u === "string" && /^https?:\/\//i.test(u) && !/notion\./i.test(u);

const squash = (s) => s.replace(/\s+/g, " ").trim();

test.describe("beliefs page", () => {
  test("keeps the Nat Friedman credit", async ({ page }) => {
    await page.goto(PAGE);
    const credit = page.locator('#content a[href="http://nat.org/"]');
    await expect(credit).toHaveText("Nat Friedman’s");
    await expect(page.locator("#content")).toContainText("Some things I believe");
  });

  test("lists every Current belief once, Wondering ones under “Things I'm unsure about”", async ({ page }) => {
    await page.goto(PAGE);

    const sure = page.locator("#beliefs-current > li.belief");
    await expect(sure).toHaveCount(SURE.length);
    expect(await sure.evaluateAll((els) => els.map((e) => e.dataset.id))).toEqual(SURE.map((r) => r.id));

    const unsure = page.locator("#beliefs-unsure > li.belief");
    await expect(unsure).toHaveCount(UNSURE.length);
    if (UNSURE.length > 0) {
      expect(await unsure.evaluateAll((els) => els.map((e) => e.dataset.id))).toEqual(UNSURE.map((r) => r.id));
      // The heading introduces the Wondering list and nothing else.
      const heading = page.locator("#things-im-unsure-about");
      await expect(heading).toHaveText("Things I'm unsure about");
      const next = await heading.evaluate((h) => h.nextElementSibling && h.nextElementSibling.id);
      expect(next).toBe("beliefs-unsure");
      await expect(page.locator("#beliefs-unsure > li[data-stance='Wondering']")).toHaveCount(UNSURE.length);
    }
  });

  test("superseded beliefs are never listed as current", async ({ page }) => {
    await page.goto(PAGE);
    const listedTexts = await page.locator("li.belief .belief__text").allTextContents();
    for (const old of SUPERSEDED) {
      await expect(page.locator(`li.belief[data-id="${old.id}"]`)).toHaveCount(0);
      expect(listedTexts).not.toContain(old.claim);
      if (old.his_words) expect(listedTexts).not.toContain(old.his_words);
    }
  });

  test("every superseding belief says what I used to think, when, and what moved it", async ({ page }) => {
    test.skip(SUPERSEDING.length === 0, "snapshot has no supersessions");
    await page.goto(PAGE);

    for (const r of SUPERSEDING) {
      const li = page.locator(`li.belief[data-id="${r.id}"]`);
      for (const sid of r.supersedes) {
        const old = BY_ID.get(sid);
        if (!old) {
          // An earlier view outside the snapshot is a gap, never a leak.
          await expect(li.locator(".belief__was--hidden")).toHaveCount(1);
          continue;
        }
        const was = li.locator(`.belief__was[data-old-id="${sid}"]`);
        await expect(was).toHaveCount(1);
        await expect(was).toContainText("I used to think");
        await expect(was.locator(".belief__was-claim")).toHaveText(old.claim);
        if (old.since) await expect(was.locator("time")).toHaveAttribute("datetime", old.since);
        if (r.moved_by) {
          const moved = was.locator(".belief__moved-by");
          expect(squash(await moved.innerText())).toBe(squash(r.moved_by));
          const link = moved.locator("a");
          if (isPublic(r.moved_by_link)) {
            await expect(link).toHaveCount(1);
          } else {
            await expect(link).toHaveCount(0);
          }
        }
      }
    }
  });

  test("his_words appear verbatim, plain and outside any voice rule", async ({ page }) => {
    await page.goto(PAGE);
    for (const r of CURRENT.filter((x) => x.his_words)) {
      const li = page.locator(`li.belief[data-id="${r.id}"]`);
      const words = li.locator(".belief__his-words q, .belief__text--his-words");
      await expect(words).toHaveCount(1);
      await expect(words).toHaveText(r.his_words);
      const insideRule = await words.evaluate((el) => !!el.closest(".voice-span"));
      expect(insideRule, `his words for ${r.id} must not sit inside a voice rule`).toBe(false);
    }
  });

  test("Mixed and AI rows carry their margin rule and label; Rees rows carry none", async ({ page }) => {
    await page.goto(PAGE);
    for (const r of CURRENT) {
      const layer = layerOf(r);
      const li = page.locator(`li.belief[data-id="${r.id}"]`);
      await expect(li).toHaveAttribute("data-voice-layer", layer);
      const body = li.locator(".belief__body");
      if (layer === "rees") {
        await expect(li.locator(".voice-span")).toHaveCount(0);
        continue;
      }
      await expect(body).toHaveClass(new RegExp(`voice-span--${layer}`));
      await expect(body.locator(".voice-span__label")).toHaveText(LABEL[layer]);
      const rule = await body.evaluate((el) => getComputedStyle(el).borderLeftWidth);
      expect(rule).toBe("3px");
    }
  });

  test("shows the voice legend exactly when a marked layer is present", async ({ page }) => {
    await page.goto(PAGE);
    const layers = new Set(CURRENT.map(layerOf));
    const legend = page.locator("#voice-legend");
    if (!layers.has("rees-edited") && !layers.has("claude")) {
      await expect(legend).toHaveCount(0);
      return;
    }
    await expect(legend).toContainText("plain text is mine, verbatim");
    await expect(legend.locator(".voice-legend__item--rees-edited")).toHaveCount(layers.has("rees-edited") ? 1 : 0);
    await expect(legend.locator(".voice-legend__item--claude")).toHaveCount(layers.has("claude") ? 1 : 0);
  });

  test("publishes no notion.* URL, and its own links resolve", async ({ page, request }) => {
    const res = await page.goto(PAGE);
    const html = await res.text();
    expect(html).not.toMatch(/notion\./i);

    const hrefs = await page.locator("#content li.belief a[href^='/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    for (const href of hrefs) {
      const head = await request.head(href);
      expect(head.status(), href).toBe(200);
    }
  });
});
