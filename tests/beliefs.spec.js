// @ts-check

/**
 * Tests for the Beliefs page (pages/about/Beliefs.md), generated from
 * _data/beliefs.json: the public projection of the Notion Beliefs register,
 * built by lib/etl/sources/beliefs.py.
 *
 * Every expectation is derived from the data file at test time, so a fresh
 * export does not break the suite; only a template that stops honouring the
 * data does. The data file only ever holds shown rows (Public, Held or Open
 * question) and their resolved Revised history; that Dropped, Pending and
 * private rows never reach it is pinned in lib/tests/sources/test_beliefs.py.
 *
 * The load-bearing rule ("never show Claude's wording as mine"):
 *   - `quote` is Rees's words: verbatim, inside <q>, plain;
 *   - `label` (the register's Claim) is a label: .belief__label, never inside
 *     quote marks, never styled as his words; a row without a quote shows only
 *     the label;
 *   - the legend says which is which;
 *   - no notion.* URL is ever published.
 */

const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");

const PAGE = "/about-beliefs/";
const DATA = JSON.parse(
  fs.readFileSync(path.join(__dirname, "..", "_data", "beliefs.json"), "utf8"),
);
const SECTIONS = [
  { key: "held", list: "#beliefs-current" },
  { key: "taste", list: "#beliefs-taste", heading: "#matters-of-taste", title: "Matters of taste" },
  { key: "open", list: "#beliefs-unsure", heading: "#things-im-unsure-about", title: "Things I'm unsure about" },
];
const ALL = [...DATA.held, ...DATA.taste, ...DATA.open];
const WITH_HISTORY = ALL.filter((r) => r.history.length > 0);

const squash = (s) => s.replace(/\s+/g, " ").trim();

test.describe("beliefs page", () => {
  test("keeps the Nat Friedman credit", async ({ page }) => {
    await page.goto(PAGE);
    const credit = page.locator('#content a[href="http://nat.org/"]');
    await expect(credit).toHaveText("Nat Friedman’s");
    await expect(page.locator("#content")).toContainText("Some things I believe");
  });

  test("the legend says labels are labels and quoted text is mine", async ({ page }) => {
    await page.goto(PAGE);
    await expect(page.locator("#voice-legend")).toHaveText(
      "Headings are short labels; quoted text is mine, verbatim.",
    );
  });

  for (const { key, list, heading, title } of SECTIONS) {
    test(`lists every ${key} row once, in data order, in its own section`, async ({ page }) => {
      await page.goto(PAGE);
      const rows = DATA[key];
      const items = page.locator(`${list} > li.belief`);
      await expect(items).toHaveCount(rows.length);
      if (rows.length === 0) {
        if (heading) await expect(page.locator(heading)).toHaveCount(0);
        return;
      }
      expect(await items.evaluateAll((els) => els.map((e) => e.dataset.id))).toEqual(rows.map((r) => r.id));
      if (heading) {
        const h = page.locator(heading);
        await expect(h).toHaveText(title);
        const next = await h.evaluate((el) => el.nextElementSibling && el.nextElementSibling.id);
        expect(next).toBe(list.slice(1));
      }
    });
  }

  test("history rows are never listed as beliefs of their own", async ({ page }) => {
    await page.goto(PAGE);
    const listed = await page.locator("li.belief").evaluateAll((els) => els.map((e) => e.dataset.id));
    for (const r of WITH_HISTORY) for (const old of r.history) expect(listed).not.toContain(old.id);
  });

  test("each Revised row sits under the belief that replaced it, newest first, with its date", async ({ page }) => {
    test.skip(WITH_HISTORY.length === 0, "export has no public revisions");
    await page.goto(PAGE);
    for (const r of WITH_HISTORY) {
      const was = page.locator(`li.belief[data-id="${r.id}"] > .belief__was`);
      await expect(was).toHaveCount(r.history.length);
      expect(await was.evaluateAll((els) => els.map((e) => e.dataset.oldId))).toEqual(r.history.map((h) => h.id));
      for (const [i, old] of r.history.entries()) {
        const line = was.nth(i);
        await expect(line).toContainText("Earlier view");
        if (old.date) {
          await expect(line.locator("time")).toHaveAttribute("datetime", old.date);
        } else {
          await expect(line.locator("time")).toHaveCount(0);
        }
        if (old.quote) await expect(line.locator("q.belief__quote")).toHaveText(old.quote, { useInnerText: true });
        if (!old.label_is_quote) await expect(line.locator(".belief__label")).toHaveText(old.label);
      }
    }
  });

  test("quotes are his words verbatim; labels are labels, never quoted", async ({ page }) => {
    await page.goto(PAGE);
    for (const r of ALL) {
      const li = page.locator(`li.belief[data-id="${r.id}"]`);
      const label = li.locator(":scope > .belief__label");
      const quote = li.locator(":scope > .belief__words q.belief__quote");
      if (r.quote) {
        await expect(quote).toHaveCount(1);
        await expect(quote).toHaveText(r.quote, { useInnerText: true });
      } else {
        // No quote: only the label, never promoted into his words.
        await expect(quote).toHaveCount(0);
        await expect(li.locator(":scope > :not(.belief__was) q")).toHaveCount(0);
      }
      if (r.label_is_quote) {
        // His words already say it: shown once, as his.
        await expect(label).toHaveCount(0);
        continue;
      }
      await expect(label).toHaveCount(1);
      await expect(label).toHaveText(r.label);
      const style = await label.evaluate((el) => ({
        inQuote: !!el.closest("q, blockquote"),
        tag: el.tagName,
        weight: Number(getComputedStyle(el).fontWeight),
        italic: getComputedStyle(el).fontStyle === "italic",
        before: getComputedStyle(el, "::before").content,
      }));
      expect(style.inQuote, `label of ${r.id} must not sit inside quote marks`).toBe(false);
      expect(style.tag).not.toBe("Q");
      expect(style.weight).toBeGreaterThanOrEqual(600);
      expect(style.italic).toBe(false);
      expect(["none", "normal"]).toContain(style.before);
      expect(squash(await label.innerText())).not.toMatch(/^[“"]/);
    }
  });

  test("confidence shows only when stated", async ({ page }) => {
    await page.goto(PAGE);
    for (const r of ALL) {
      const conf = page.locator(`li.belief[data-id="${r.id}"] > .belief__meta .belief__confidence`);
      if (r.confidence) {
        await expect(conf).toHaveText(`confidence: ${r.confidence}`);
      } else {
        await expect(conf).toHaveCount(0);
      }
    }
  });

  test("publishes no notion.* URL, and its own links resolve", async ({ page, request }) => {
    const res = await page.goto(PAGE);
    const html = await res.text();
    expect(html).not.toMatch(/notion\./i);

    const hrefs = await page.locator("#content li.belief a[href^='/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    for (const href of hrefs) {
      const path = href.split("#")[0];
      let head = await request.head(path);
      // Extensionless permalinks (the anthologies) are served by GitHub Pages
      // but not by the local http.server, which only finds the .html file.
      // Same fallback as tests/big-questions.spec.js.
      if (head.status() === 404 && !path.endsWith("/")) head = await request.head(`${path}.html`);
      expect(head.status(), href).toBe(200);
    }
  });

  test("sources show the linked page's title, and Big Questions rows link that question's writing", async ({
    page,
  }) => {
    await page.goto(PAGE);
    await expect(page.locator("#content")).not.toContainText(/I wrote about this/i);
    await expect(page.locator("#content [data-unresolved]")).toHaveCount(0);

    const rowsWithSource = [...DATA.held, ...DATA.taste, ...DATA.open].filter(
      (r) => r.source && /^https?:\/\//i.test(r.source) && !/notion\./i.test(r.source),
    );
    const sources = page.locator("#content li.belief > .belief__sources");
    await expect(sources).toHaveCount(rowsWithSource.length);

    // Every link reads as a title, never a bare URL or path.
    for (const text of await sources.locator("a").allInnerTexts()) {
      expect(text.trim(), text).not.toMatch(/^(https?:|\/)/);
      expect(text.trim().length).toBeGreaterThan(0);
    }

    // A Big Questions source never links the page as a whole: it links the
    // question's own writing, then that question's anchor on the page.
    const bqLinks = page.locator("#content .belief__source--bq");
    const anchors = await bqLinks.evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    expect(anchors.length).toBe(rowsWithSource.filter((r) => /\/about-big-questions\/?$/.test(r.source)).length);
    await page.goto("/about-big-questions/");
    for (const href of anchors) {
      const id = href.split("#")[1];
      expect(id, href).toBeTruthy();
      await expect(page.locator(`section.big-question[id="${id}"]`), href).toHaveCount(1);
    }
  });
});
