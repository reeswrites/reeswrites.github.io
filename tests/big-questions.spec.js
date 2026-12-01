// @ts-check

/**
 * Tests for the Big Questions page (pages/about/Big Questions.md), generated
 * from _data/big_questions.json, a snapshot from Notion.
 *
 * Expectations come from the data file at test time, so a new snapshot does
 * not break the suite. What it pins down:
 *   - every question renders, in order, with its sub-questions and writing;
 *   - sub-questions worded by Rees (`wording: "rees"`) are plain; machine
 *     wording is not his words, so it carries the claude voice-layer rule and
 *     label (thought-ecosystem plan §5B), with a one-line legend;
 *   - `was` (an earlier wording) shows as "earlier: …" only when it differs;
 *   - links to this site resolve, and no notion.* URL is ever published.
 */

const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");

const PAGE = "/about-big-questions/";
const QUESTIONS = JSON.parse(
  fs.readFileSync(path.join(__dirname, "..", "_data", "big_questions.json"), "utf8"),
);
const SITE = "https://reeswrites.com";

/** Where the template points a data URL: own-site URLs become root-relative. */
const SITE_HOST = new URL(SITE).host;
const expectedHref = (u) => {
  // Compare parsed hosts, not a string prefix: "https://reeswrites.com.evil.example"
  // must not count as this site (mirrors the "/"-or-end check in _includes/site-href.html).
  const parsed = new URL(u);
  if (parsed.protocol !== "https:" || parsed.host.toLowerCase() !== SITE_HOST) return u;
  return u.slice(SITE.length) || "/";
};
const isPublic = (u) => typeof u === "string" && /^https?:\/\//i.test(u) && !/notion\./i.test(u);

test.describe("big questions page", () => {
  test("keeps the Tracy Durnell credit and the intro", async ({ page }) => {
    await page.goto(PAGE);
    await expect(page.locator('#content a[href="https://tracydurnell.com/questions/"]')).toHaveText(
      "Tracy Durnell’s page",
    );
    await expect(page.locator("#content")).toContainText("A lot of my writing is an effort to understand the world");
  });

  test("renders every big question with its sub-questions, in order", async ({ page }) => {
    await page.goto(PAGE);
    const sections = page.locator("#big-questions > section.big-question");
    await expect(sections).toHaveCount(QUESTIONS.length);

    for (const [i, q] of QUESTIONS.entries()) {
      const s = sections.nth(i);
      await expect(s.locator(".big-question__question")).toHaveText(q.question);
      await expect(s).toHaveAttribute("data-status", q.status || "");
      const subs = s.locator(".sub-question__text");
      await expect(subs).toHaveCount(q.sub_questions.length);
      expect(await subs.allTextContents()).toEqual(q.sub_questions.map((x) => x.text));
    }
  });

  test("shows an earlier wording only when the question was reworded", async ({ page }) => {
    await page.goto(PAGE);
    const sections = page.locator("#big-questions > section.big-question");
    for (const [i, q] of QUESTIONS.entries()) {
      const was = sections.nth(i).locator(".big-question__was");
      if (q.was && q.was !== q.question) {
        await expect(was).toHaveText(`earlier: ${q.was}`);
      } else {
        await expect(was).toHaveCount(0);
      }
    }
  });

  test("marks machine wording with the Claude rule and label, and leaves his plain", async ({ page }) => {
    await page.goto(PAGE);
    const sections = page.locator("#big-questions > section.big-question");
    for (const [i, q] of QUESTIONS.entries()) {
      const items = sections.nth(i).locator("li.sub-question");
      for (const [j, sq] of q.sub_questions.entries()) {
        const li = items.nth(j);
        const style = await li.evaluate((el) => {
          const cs = getComputedStyle(el);
          return { width: cs.borderLeftWidth, style: cs.borderLeftStyle };
        });
        if (sq.wording === "rees") {
          await expect(li).toHaveAttribute("data-wording", "rees");
          await expect(li).not.toHaveClass(/voice-span/);
          await expect(li.locator(".voice-span__label")).toHaveCount(0);
          expect(style.style).toBe("none");
        } else {
          await expect(li).toHaveAttribute("data-wording", "machine");
          await expect(li).toHaveClass(/voice-span--claude/);
          await expect(li.locator(".voice-span__label")).toHaveText("Worded by Claude");
          expect(style).toEqual({ width: "3px", style: "solid" });
        }
      }
    }
  });

  test("has a one-line voice legend when machine wording is present", async ({ page }) => {
    await page.goto(PAGE);
    const anyMachine = QUESTIONS.some((q) => q.sub_questions.some((s) => s.wording !== "rees"));
    const legend = page.locator("#voice-legend");
    if (!anyMachine) {
      await expect(legend).toHaveCount(0);
      return;
    }
    await expect(legend).toContainText("plain text is mine, verbatim");
    await expect(legend.locator(".voice-legend__item--claude")).toHaveText("worded by Claude");
  });

  test("links every post, and the ones on this site resolve", async ({ page, request }) => {
    await page.goto(PAGE);
    const sections = page.locator("#big-questions > section.big-question");
    const local = new Set();

    for (const [i, q] of QUESTIONS.entries()) {
      const links = sections.nth(i).locator("a.big-question__post");
      const expected = q.posts.filter((p) => isPublic(p.url));
      await expect(links).toHaveCount(expected.length);
      for (const [k, p] of expected.entries()) {
        const href = expectedHref(p.url);
        await expect(links.nth(k)).toHaveAttribute("href", href);
        await expect(links.nth(k)).toHaveText(p.title);
        if (href.startsWith("/")) local.add(href);
      }
      for (const sq of q.sub_questions) {
        for (const l of sq.links.filter((x) => isPublic(x.url))) {
          const href = expectedHref(l.url);
          if (href.startsWith("/")) local.add(href);
        }
      }
    }

    expect(local.size).toBeGreaterThan(0);
    for (const href of local) {
      let res = await request.head(href);
      // GitHub Pages serves /anthologies/foo from foo.html; the static test
      // server does not, so try the file it would map to.
      if (res.status() === 404 && !href.endsWith("/")) res = await request.head(`${href}.html`);
      expect(res.status(), href).toBe(200);
    }
  });

  test("publishes no notion.* URL", async ({ page }) => {
    const res = await page.goto(PAGE);
    expect(await res.text()).not.toMatch(/notion\./i);
  });
});
