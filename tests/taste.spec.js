// @ts-check
const { test, expect } = require("@playwright/test");

const fs = require("fs");
const path = require("path");

/**
 * Taste pages (/taste/ and /taste/<area>) characterization tests.
 *
 * Rendered from _data/taste.json via _includes/taste/area.html. The film page
 * also carries a "from my records" DataTable filtered to Letterboxd 4.5+.
 * Saves (_data/saves.json, Raindrop) render via _includes/taste/saves.html;
 * art and elsewhere are saves-only hubs (front matter `saves_hub: true`).
 *
 * URLs: area permalinks are extensionless (/taste/film), which Jekyll writes
 * as taste/film.html. GitHub Pages serves that at both /taste/film and
 * /taste/film.html; the repo's own `python3 -m http.server` only at the
 * latter. So, like the /data/*.html specs, navigation uses `.html` while
 * href assertions keep the canonical extensionless form.
 */

const ROOT = path.join(__dirname, "..");
const beliefs = JSON.parse(fs.readFileSync(path.join(ROOT, "_data", "beliefs.json"), "utf8"));
const saves = JSON.parse(fs.readFileSync(path.join(ROOT, "_data", "saves.json"), "utf8"));
const movies = JSON.parse(
  fs.readFileSync(path.join(ROOT, "_data", "media", "movies.json"), "utf8"),
).watched;
/** Served file for a canonical page href. */
const served = (href) => (href.endsWith("/") ? href : `${href}.html`);

test("overview lists every area grouped by Life Dashboard group", async ({ page }) => {
  await page.goto("/taste/");
  await expect(page.locator("h1")).toHaveText("things i like");

  // Four Life Dashboard groups plus the saves-only hubs (art, elsewhere).
  const groups = page.locator(".taste-grid");
  await expect(groups).toHaveCount(5);
  await expect(page.locator(".taste-card")).toHaveCount(18);
  await expect(page.locator(".taste-grid[data-group='saved'] .taste-card")).toHaveCount(2);

  // Every card links to a real area page.
  const hrefs = await page
    .locator(".taste-card")
    .evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect(new Set(hrefs).size).toBe(18);
  expect(hrefs).not.toContain("/taste/software");
  expect(hrefs).toContain("/taste/film");
  expect(hrefs).toContain("/taste/art");
  expect(hrefs).toContain("/taste/elsewhere");

  await expect(page.locator(".taste-thread")).toHaveCount(7);
  await expect(page.locator(".taste-status")).toHaveCount(0);
});

test("area page renders principles and liked only", async ({ page }) => {
  await page.goto("/taste/film.html");
  await expect(page.locator("h1")).toHaveText("film");

  await expect(page.locator(".taste-principle")).toHaveCount(9);
  await expect(page.locator(".taste-principle__title").first()).toContainText("manifesto");

  await expect(page.locator(".taste-liked__item")).toHaveCount(28);
  // Ruled out, quotes, queue, gaps and the AI summary stay unpublished.
  for (const sel of [
    ".taste-ruled-out",
    ".taste-quote",
    ".taste-queue",
    ".taste-gap",
    ".taste-summary",
    ".taste-status",
  ]) {
    await expect(page.locator(sel)).toHaveCount(0);
  }
});

test("no Notion badge or Notion URL on any taste page", async ({ page, request }) => {
  await page.goto("/taste/film.html");
  await expect(page.locator("a[href*='notion']")).toHaveCount(0);
  await expect(page.locator(".taste-area .badge", { hasText: "Notion" })).toHaveCount(0);

  const hrefs = await (async () => {
    await page.goto("/taste/");
    return page
      .locator(".taste-card")
      .evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  })();
  for (const href of ["/taste/", ...hrefs]) {
    const res = await request.get(served(href));
    expect(res.ok()).toBeTruthy();
    const html = await res.text();
    expect(html, href).not.toMatch(/notion\.(so|com)/i);
  }
});

test("principles not by Rees carry the Claude margin rule and a legend", async ({ page }) => {
  await page.goto("/taste/film.html");
  const claude = page.locator(".taste-principle.voice-span--claude");
  await expect(claude).toHaveCount(9);
  await expect(claude.first().locator(".voice-span__label")).toHaveText("My view · worded by Claude");
  const rule = await claude.first().evaluate((el) => getComputedStyle(el).borderLeftWidth);
  expect(rule).toBe("3px");

  const legend = page.locator(".voice-legend");
  await expect(legend).toHaveCount(1);
  await expect(legend).toContainText("my view, worded by Claude");
  await expect(legend.locator(".voice-legend__item--claude")).toHaveCount(1);
});

test("liked-list tag buttons filter items and write ?tag= to the URL", async ({ page }) => {
  await page.goto("/taste/film.html");
  const items = page.locator(".taste-liked__item");
  const visible = () => items.filter({ visible: true });

  await page.locator(".taste-tag", { hasText: "Documentary" }).click();
  await expect(visible()).toHaveCount(2);
  await expect(page).toHaveURL(/tag=documentary/);
  await expect(page.locator(".taste-tag-reset")).toBeVisible();

  // Second tag is OR.
  await page.locator(".taste-tag", { hasText: "Satire" }).click();
  await expect(visible()).toHaveCount(5);

  await page.locator(".taste-tag-reset").click();
  await expect(visible()).toHaveCount(28);
  await expect(page).not.toHaveURL(/tag=/);
});

test("?tag= in the URL pre-applies the filter on load", async ({ page }) => {
  await page.goto("/taste/film.html?tag=walk-and-talk");
  await expect(page.locator(".taste-liked__item").filter({ visible: true })).toHaveCount(4);
  await expect(page.locator(".taste-tag", { hasText: "Walk-and-talk" })).toHaveClass(/active/);
});

test("film records table only holds films rated 4.5 or higher", async ({ page }) => {
  await page.goto("/taste/film.html");
  // DataTables pages at 25 and detaches off-page rows, so count through its
  // API once the table exists (scripts run after first paint), not the DOM.
  await page.waitForFunction(() => window.DataTable?.isDataTable("#myTable"));
  const ratings = await page.evaluate(() =>
    new DataTable.Api("#myTable")
      .rows()
      .nodes()
      .toArray()
      .map((tr) => parseFloat(tr.dataset.rating || "0")),
  );
  const expected = movies.filter((m) => parseFloat(m.rating || "0") >= 4.5).length;
  expect(expected).toBeGreaterThan(50);
  expect(ratings.length).toBe(expected);
  expect(Math.min(...ratings)).toBeGreaterThanOrEqual(4.5);
  await expect(page.locator("#data-filter-bar")).toBeVisible();
});

test("an area without records uses the plain page layout", async ({ page }) => {
  await page.goto("/taste/coffee.html");
  await expect(page.locator("#myTable")).toHaveCount(0);
  await expect(page.locator(".taste-principle")).toHaveCount(7);
});

test("nav 'things i like' has one submenu per group and marks the current area active", async ({
  page,
}) => {
  await page.goto("/taste/film.html");
  const like = page.locator(".navbar .nav-item.dropdown", {
    has: page.locator("> .nav-link", { hasText: /^\s*things i like\s*$/ }),
  });
  await expect(like.locator("> .nav-link")).toHaveClass(/active/);

  const submenus = like.locator("> .dropdown-menu > .dropdown-submenu");
  await expect(submenus).toHaveCount(4);
  await expect(submenus.locator("a[href='/taste/film']")).toHaveClass(/active/);
  await expect(submenus.filter({ hasText: "media" }).locator("> .dropdown-toggle")).toHaveClass(
    /active/,
  );
  await expect(like.locator("a[href='/taste/']")).toHaveCount(1);
});

test("nav lists the saves-only hubs after the groups", async ({ page }) => {
  await page.goto("/taste/art.html");
  const like = page.locator(".navbar .nav-item.dropdown", {
    has: page.locator("> .nav-link", { hasText: /^\s*things i like\s*$/ }),
  });
  await expect(like.locator("> .nav-link")).toHaveClass(/active/);
  await expect(like.locator("> .dropdown-menu > li > a[href='/taste/art']")).toHaveClass(/active/);
  await expect(like.locator("> .dropdown-menu > li > a[href='/taste/elsewhere']")).toHaveCount(1);
});

// ── Saves (Raindrop) ─────────────────────────────────────────────────────────

const savesFor = (key) => saves.saves.filter((s) => s.domain === key);

test("a hub shows a Saved section grouped by reaction, after the hub's own content", async ({
  page,
}) => {
  const expected = savesFor("recipes");
  expect(expected.length).toBeGreaterThan(0);
  await page.goto("/taste/recipes.html");

  const section = page.locator(".taste-saves[data-hub='recipes']");
  await expect(section.locator("h4")).toContainText("Things I saved");
  await expect(section).toContainText("grouped by how they hit me");
  await expect(section.locator(".taste-save")).toHaveCount(expected.length);

  // Comes after the area and the records table.
  const after = await page.evaluate(() => {
    const s = document.querySelector(".taste-saves");
    const a = document.querySelector(".taste-area");
    return !!(a && s && a.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(after).toBe(true);

  // One group per reaction present, in reactions order, with counts.
  const order = saves.reactions
    .map((r) => r.slug)
    .filter((slug) => expected.some((s) => s.reaction === slug));
  const groups = section.locator(".taste-saves__group");
  await expect(groups).toHaveCount(order.length);
  expect(await groups.evaluateAll((els) => els.map((e) => e.dataset.reaction))).toEqual(order);
  for (const slug of order) {
    const n = expected.filter((s) => s.reaction === slug).length;
    await expect(section.locator(`[data-reaction='${slug}'] .taste-saves__reaction`)).toContainText(
      `(${n})`,
    );
  }

  // Each text item: title linked to the url (new tab, noopener), host, saved date.
  const firstSave = order
    .map((slug) => expected.find((s) => s.reaction === slug && !s.image))
    .find(Boolean);
  const first = section.locator(".taste-saves__list .taste-save", {
    has: page.locator(`a[href="${firstSave.url}"]`),
  });
  const link = first.locator("a.taste-save__title");
  await expect(link).toHaveText(firstSave.title);
  await expect(link).toHaveAttribute("rel", /noopener/);
  await expect(first.locator(".taste-save__host")).toHaveText(firstSave.host);
  await expect(first.locator("time")).toHaveAttribute("datetime", firstSave.saved);
  const rels = await section.locator("a").evaluateAll((as) => as.map((a) => a.rel));
  expect(rels.every((r) => r.includes("noopener"))).toBe(true);
});

for (const key of ["art", "elsewhere"]) {
  test(`saves-only hub /taste/${key} renders its saves and no principles`, async ({ page }) => {
    const expected = savesFor(key);
    expect(expected.length).toBeGreaterThan(0);
    const res = await page.goto(`/taste/${key}.html`);
    expect(res?.ok()).toBe(true);
    await expect(page.locator("h1")).toHaveText(key);
    await expect(page.locator(".taste-principle")).toHaveCount(0);
    await expect(page.locator(`.taste-saves[data-hub='${key}'] .taste-save`)).toHaveCount(
      expected.length,
    );
  });
}

test("no saves link or text points at Notion", async ({ request }) => {
  for (const href of ["/taste/", "/taste/recipes", "/taste/art", "/taste/elsewhere"]) {
    const html = await (await request.get(served(href))).text();
    expect(html, href).not.toMatch(/notion\.(so|com|site)/i);
  }
  expect(JSON.stringify(saves)).not.toMatch(/notion\.(so|com|site)/i);
});

// ── Pins (image saves) ───────────────────────────────────────────────────────

test("pins render as lazy fixed-size thumbnails and never hold up the page", async ({ page }) => {
  const pins = savesFor("art").filter((s) => s.image);
  expect(pins.length).toBeGreaterThan(0);
  // No network to the image host: every pin request fails.
  let pinRequests = 0;
  await page.route(/^https?:\/\/([a-z0-9-]+\.)*pinimg\.com\//, (route) => {
    pinRequests += 1;
    return route.abort();
  });
  await page.goto("/taste/art.html", { waitUntil: "load" });
  expect(await page.evaluate(() => document.readyState)).toBe("complete");
  await expect(page.locator(".taste-saves h4")).toContainText("Things I saved");

  const imgs = page.locator(".taste-saves__pins img");
  await expect(imgs).toHaveCount(pins.length);
  const attrs = await imgs.evaluateAll((els) =>
    els.map((i) => ({
      loading: i.getAttribute("loading"),
      decoding: i.getAttribute("decoding"),
      width: i.getAttribute("width"),
      height: i.getAttribute("height"),
      referrer: i.getAttribute("referrerpolicy"),
      linked: i.closest("a")?.getAttribute("href") === i.getAttribute("src"),
    })),
  );
  for (const a of attrs) {
    expect(a).toEqual({
      loading: "lazy",
      decoding: "async",
      width: "160",
      height: "160",
      referrer: "no-referrer",
      linked: true,
    });
  }
  // Nothing preloads an image.
  await expect(page.locator("link[rel=preload][as=image]")).toHaveCount(0);

  // A failed image is swapped for its title, no page error.
  const firstPin = page.locator(".taste-save--pin").first();
  await firstPin.scrollIntoViewIfNeeded();
  await expect(firstPin.locator("img")).toBeHidden();
  await expect(firstPin.locator(".taste-save__pin-fallback")).toBeVisible();
  await expect(firstPin.locator(".taste-save__pin-fallback")).toHaveText(pins[0].title);
  expect(pinRequests).toBeGreaterThan(0);
});

test("overview has 'What draws me in': every taste row, labels as labels, quotes verbatim", async ({ page }) => {
  const rows = beliefs.taste;
  test.skip(rows.length === 0, "no taste rows in the register export");
  await page.goto("/taste/");
  const section = page.locator("section.taste-draws");
  await expect(section.locator("h4#what-draws-me-in")).toHaveText("What draws me in");
  await expect(section.locator(".voice-legend")).toHaveText("Headings are short labels; quoted text is mine, verbatim.");
  const items = section.locator("ul.beliefs > li.belief");
  expect(await items.evaluateAll((els) => els.map((e) => e.dataset.id))).toEqual(rows.map((r) => r.id));
  for (const r of rows) {
    const li = section.locator(`li.belief[data-id="${r.id}"]`);
    const label = li.locator(":scope > .belief__label");
    const quote = li.locator(":scope > .belief__words q.belief__quote");
    if (r.quote) await expect(quote).toHaveText(r.quote, { useInnerText: true });
    else await expect(li.locator("q")).toHaveCount(0);
    if (r.label_is_quote) {
      await expect(label).toHaveCount(0);
      continue;
    }
    await expect(label).toHaveText(r.label);
    const style = await label.evaluate((el) => ({
      inQuote: !!el.closest("q, blockquote"),
      weight: Number(getComputedStyle(el).fontWeight),
      italic: getComputedStyle(el).fontStyle === "italic",
    }));
    expect(style).toEqual({ inQuote: false, weight: style.weight, italic: false });
    expect(style.weight).toBeGreaterThanOrEqual(600);
    expect((await label.innerText()).trim()).not.toMatch(/^[“"]/);
  }
  await expect(section.locator("[data-unresolved]")).toHaveCount(0);
});
