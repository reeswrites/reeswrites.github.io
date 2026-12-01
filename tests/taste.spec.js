// @ts-check
const { test, expect } = require("@playwright/test");

/**
 * Taste pages (/taste/ and /taste/<area>) characterization tests.
 *
 * Rendered from _data/taste.json via _includes/taste/area.html. The film page
 * also carries a "from my records" DataTable filtered to Letterboxd 4.5+.
 */

test("overview lists every area grouped by Life Dashboard group", async ({ page }) => {
  await page.goto("/taste/");
  await expect(page.locator("h1")).toHaveText("things i like");

  const groups = page.locator(".taste-grid");
  await expect(groups).toHaveCount(4);
  await expect(page.locator(".taste-card")).toHaveCount(16);

  // Every card links to a real area page.
  const hrefs = await page
    .locator(".taste-card")
    .evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect(new Set(hrefs).size).toBe(16);
  expect(hrefs).not.toContain("/taste/software");
  expect(hrefs).toContain("/taste/film");

  await expect(page.locator(".taste-thread")).toHaveCount(7);
  await expect(page.locator(".taste-status")).toHaveCount(0);
});

test("area page renders principles and liked only", async ({ page }) => {
  await page.goto("/taste/film");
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
  await page.goto("/taste/film");
  await expect(page.locator("a[href*='notion']")).toHaveCount(0);
  await expect(page.locator(".taste-area .badge", { hasText: "Notion" })).toHaveCount(0);

  const hrefs = await (async () => {
    await page.goto("/taste/");
    return page
      .locator(".taste-card")
      .evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  })();
  for (const href of ["/taste/", ...hrefs]) {
    const res = await request.get(href);
    expect(res.ok()).toBeTruthy();
    const html = await res.text();
    expect(html, href).not.toMatch(/notion\.(so|com)/i);
  }
});

test("principles not by Rees carry the Claude margin rule and a legend", async ({ page }) => {
  await page.goto("/taste/film");
  const claude = page.locator(".taste-principle.voice-span--claude");
  await expect(claude).toHaveCount(9);
  await expect(claude.first().locator(".voice-span__label")).toHaveText(/Written by Claude/i);
  const rule = await claude.first().evaluate((el) => getComputedStyle(el).borderLeftWidth);
  expect(rule).toBe("3px");

  const legend = page.locator(".voice-legend");
  await expect(legend).toHaveCount(1);
  await expect(legend).toContainText("written by Claude");
  await expect(legend.locator(".voice-legend__item--claude")).toHaveCount(1);
});

test("liked-list tag buttons filter items and write ?tag= to the URL", async ({ page }) => {
  await page.goto("/taste/film");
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
  await page.goto("/taste/film?tag=walk-and-talk");
  await expect(page.locator(".taste-liked__item").filter({ visible: true })).toHaveCount(4);
  await expect(page.locator(".taste-tag", { hasText: "Walk-and-talk" })).toHaveClass(/active/);
});

test("film records table only holds films rated 4.5 or higher", async ({ page }) => {
  await page.goto("/taste/film");
  const rows = page.locator("#myTable tbody tr[data-rating]");
  const ratings = await rows.evaluateAll((trs) =>
    trs.map((tr) => parseFloat(tr.dataset.rating || "0")),
  );
  expect(ratings.length).toBeGreaterThan(50);
  expect(Math.min(...ratings)).toBeGreaterThanOrEqual(4.5);
  await expect(page.locator("#data-filter-bar")).toBeVisible();
});

test("an area without records uses the plain page layout", async ({ page }) => {
  await page.goto("/taste/coffee");
  await expect(page.locator("#myTable")).toHaveCount(0);
  await expect(page.locator(".taste-principle")).toHaveCount(7);
});

test("nav 'things i like' has one submenu per group and marks the current area active", async ({
  page,
}) => {
  await page.goto("/taste/film");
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
