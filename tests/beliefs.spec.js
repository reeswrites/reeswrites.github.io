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
 *
 * Taste rows (Kind = Taste) live on /taste/ under "What draws me in"
 * (tests/taste.spec.js); this page only points there. Area pills filter the
 * page by the register's Area (static/js/beliefs-filter.js on pill-filter.js).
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
  { key: "open", list: "#beliefs-unsure", heading: "#things-im-unsure-about", title: "Things I'm unsure about" },
];
// The rows this page shows (taste rows live on /taste/).
const ALL = [...DATA.held, ...DATA.open];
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

    const rowsWithSource = ALL.filter(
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

// ── Taste rows moved to /taste/ ─────────────────────────────────────────────

test.describe("beliefs page: taste pointer", () => {
  test("has no taste section, and one line pointing to /taste/#what-draws-me-in", async ({ page }) => {
    await page.goto(PAGE);
    await expect(page.locator("#matters-of-taste, #beliefs-taste")).toHaveCount(0);
    await expect(page.locator("#content")).not.toContainText("Matters of taste");
    for (const r of DATA.taste) await expect(page.locator(`li.belief[data-id="${r.id}"]`)).toHaveCount(0);
    const pointer = page.locator("#content .beliefs-taste-pointer");
    await expect(pointer).toHaveCount(DATA.taste.length > 0 ? 1 : 0);
    if (DATA.taste.length === 0) return;
    await expect(pointer.locator("a")).toHaveAttribute("href", "/taste/#what-draws-me-in");
  });
});

// ── Area pills ──────────────────────────────────────────────────────────────

/** Jekyll's default `slugify`. */
const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
const AREA_COUNTS = new Map();
for (const r of ALL) for (const a of r.areas) AREA_COUNTS.set(a, (AREA_COUNTS.get(a) || 0) + 1);
const AREAS = [...AREA_COUNTS.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
const idsWithArea = (name) => ALL.filter((r) => r.areas.includes(name)).map((r) => r.id);
const visibleIds = (page) =>
  page.locator("ul.beliefs > li.belief").evaluateAll((els) =>
    els.filter((e) => e.offsetParent !== null).map((e) => e.dataset.id),
  );

test.describe("beliefs page: area pills", () => {
  test("one pill per Area present, plus All and Unsure, with counts from the data", async ({ page }) => {
    await page.goto(PAGE);
    const pills = page.locator("#belief-filter .filter-pill");
    await expect(page.locator("#belief-filter")).toBeVisible();
    const expected = [
      { area: "all", text: `All ${ALL.length}` },
      ...AREAS.map(([name, n]) => ({ area: slug(name), text: `${name} ${n}` })),
      ...(DATA.open.length ? [{ area: "unsure", text: `Unsure ${DATA.open.length}` }] : []),
    ];
    const got = await pills.evaluateAll((els) =>
      els.map((e) => ({ area: e.dataset.area, text: e.textContent.replace(/\s+/g, " ").trim() })),
    );
    expect(got).toEqual(expected);
    for (const btn of await pills.all()) expect(await btn.evaluate((e) => e.tagName)).toBe("BUTTON");
    await expect(pills.first()).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".belief-filter__count")).toHaveText(`Showing ${ALL.length} of ${ALL.length}`);
    await expect(page.locator(".belief-filter__count")).toHaveAttribute("aria-live", "polite");
  });

  test("clicking an Area shows exactly its beliefs and writes ?area=", async ({ page }) => {
    await page.goto(PAGE);
    for (const [name] of AREAS) {
      const pill = page.locator(`#belief-filter .filter-pill[data-area="${slug(name)}"]`);
      await pill.click();
      await expect(pill).toHaveAttribute("aria-pressed", "true");
      await expect(page).toHaveURL(new RegExp(`[?&]area=${slug(name)}(&|$)`));
      const want = idsWithArea(name);
      expect((await visibleIds(page)).sort(), name).toEqual([...want].sort());
      await expect(page.locator(".belief-filter__count")).toHaveText(`Showing ${want.length} of ${ALL.length}`);
      // A section heading with nothing visible under it hides.
      const openShown = DATA.open.some((r) => r.areas.includes(name));
      await expect(page.locator("#things-im-unsure-about")).toBeVisible({ visible: openShown });
      const heldShown = DATA.held.some((r) => r.areas.includes(name));
      await expect(page.locator('[data-filter-section="beliefs-current"]')).toBeVisible({ visible: heldShown });
      await expect(page.locator(".beliefs-taste-pointer")).toBeHidden();
    }
    await page.locator('#belief-filter .filter-pill[data-area="all"]').click();
    expect(await visibleIds(page)).toHaveLength(ALL.length);
    await expect(page).not.toHaveURL(/area=/);
  });

  test("?area= in the URL loads pre-filtered", async ({ page }) => {
    const [name] = AREAS[AREAS.length - 1];
    await page.goto(`${PAGE}?area=${slug(name)}`);
    await expect(page.locator(`#belief-filter .filter-pill[data-area="${slug(name)}"]`)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.locator(".belief-filter__count")).toHaveText(
      `Showing ${idsWithArea(name).length} of ${ALL.length}`,
    );
    expect((await visibleIds(page)).sort()).toEqual(idsWithArea(name).sort());
  });

  test("Unsure shows only the open questions", async ({ page }) => {
    test.skip(DATA.open.length === 0, "no open questions");
    await page.goto(`${PAGE}?area=unsure`);
    expect(await visibleIds(page)).toEqual(DATA.open.map((r) => r.id));
    await expect(page.locator("#things-im-unsure-about")).toBeVisible();
    await expect(page.locator('[data-filter-section="beliefs-current"]')).toBeHidden();
    await expect(page.locator("#beliefs-current")).toBeHidden();
  });

  test("history lines move with their belief", async ({ page }) => {
    test.skip(WITH_HISTORY.length === 0, "export has no public revisions");
    const r = WITH_HISTORY.find((x) => x.areas.length) || WITH_HISTORY[0];
    const other = AREAS.find(([name]) => !r.areas.includes(name));
    await page.goto(PAGE);
    const was = page.locator(`li.belief[data-id="${r.id}"] > .belief__was`);
    if (r.areas.length) {
      await page.locator(`#belief-filter .filter-pill[data-area="${slug(r.areas[0])}"]`).click();
      for (const line of await was.all()) await expect(line).toBeVisible();
    }
    if (other) {
      await page.locator(`#belief-filter .filter-pill[data-area="${slug(other[0])}"]`).click();
      for (const line of await was.all()) await expect(line).toBeHidden();
    }
  });

  test("pills work from the keyboard and show focus", async ({ page }) => {
    const [name] = AREAS[0];
    await page.goto(PAGE);
    const pill = page.locator(`#belief-filter .filter-pill[data-area="${slug(name)}"]`);
    await pill.focus();
    await page.keyboard.press("Enter");
    await expect(pill).toHaveAttribute("aria-pressed", "true");
    expect((await visibleIds(page)).sort()).toEqual(idsWithArea(name).sort());
    await page.keyboard.press("Shift+Tab");
    const all = page.locator('#belief-filter .filter-pill[data-area="all"]');
    await expect(all).toBeFocused();
    const outline = await all.evaluate((e) => getComputedStyle(e).outlineStyle);
    expect(outline).not.toBe("none");
    await page.keyboard.press("Space");
    await expect(all).toHaveAttribute("aria-pressed", "true");
    expect(await visibleIds(page)).toHaveLength(ALL.length);
  });

  test("pills wrap at phone width without horizontal scroll", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(PAGE);
    await expect(page.locator("#belief-filter")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe("beliefs page without JavaScript", () => {
  test("shows every belief and no pills", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
    const page = await context.newPage();
    await page.goto(`${PAGE}?area=unsure`);
    await expect(page.locator("#belief-filter")).toBeHidden();
    const items = page.locator("ul.beliefs > li.belief");
    await expect(items).toHaveCount(ALL.length);
    for (const item of await items.all()) await expect(item).toBeVisible();
    await expect(page.locator("#things-im-unsure-about")).toBeVisible();
    await context.close();
  });
});
