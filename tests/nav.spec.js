// @ts-check
const { test, expect } = require("@playwright/test");

/**
 * Navbar structure characterization tests.
 *
 * Covers the top-level dropdown labels and the nested "misc" dropdown, whose
 * submenus (fitness, collaging my writing) are implemented in menu.html since
 * Bootstrap 5 has no native submenu support.
 *
 * Every page includes the same cached menu, so the home page is enough.
 */

const FITNESS_HREFS = [
  "/data/fitness",
  "/data/steps",
  "/data/lifting",
  "/data/cardio",
  "/data/swimming-times",
];
const CONSUMED_HREFS = [
  "/data/overview",
  "/data/beer",
  "/data/books-read",
  "/data/movies",
  "/data/listening",
  "/data/tv",
];

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

const topToggles = (page) =>
  page.locator(
    ".navbar > .container-fluid > .navbar-collapse > .navbar-nav > .nav-item > .nav-link",
  );

test("top-level nav labels: 'things i consumed' and 'misc' present, 'personal datasets' and 'collaging my writing' gone", async ({
  page,
}) => {
  const labels = (await topToggles(page).allInnerTexts()).map((t) => t.trim());
  expect(labels).toContain("things i consumed");
  expect(labels).toContain("misc");
  expect(labels).toContain("things i like");
  // misc sits right before the RSS link.
  expect(labels.indexOf("misc")).toBe(labels.length - 2);
  expect(labels).not.toContain("personal datasets");
  expect(labels).not.toContain("collaging my writing");
});

test("'things i consumed' holds only media pages, no fitness pages", async ({ page }) => {
  const menu = page
    .locator(".navbar .nav-item.dropdown", { hasText: "things i consumed" })
    .locator("> .dropdown-menu");
  for (const href of CONSUMED_HREFS) {
    await expect(menu.locator(`a[href='${href}']`)).toHaveCount(1);
  }
  for (const href of FITNESS_HREFS) {
    await expect(menu.locator(`a[href='${href}']`)).toHaveCount(0);
  }
});

test("'misc' has fitness and collaging submenus with the right links", async ({ page }) => {
  const misc = page.locator(".navbar .nav-item.dropdown", {
    has: page.locator("> .nav-link", { hasText: /^\s*misc\s*$/ }),
  });
  const submenus = misc.locator("> .dropdown-menu > .dropdown-submenu");
  await expect(submenus).toHaveCount(2);

  const fitness = submenus.filter({ hasText: "fitness" });
  for (const href of FITNESS_HREFS) {
    await expect(fitness.locator(`a[href='${href}']`)).toHaveCount(1);
  }

  const collage = submenus.filter({ hasText: "collaging my writing" });
  await expect(collage.locator("a[href^='/anthologies/']")).toHaveCount(10);
});

test("hovering 'misc' then 'fitness' reveals the fitness submenu", async ({ page }) => {
  const misc = page.locator(".navbar .nav-item.dropdown", {
    has: page.locator("> .nav-link", { hasText: /^\s*misc\s*$/ }),
  });
  await misc.locator("> .nav-link").hover();
  const fitnessToggle = misc.locator(".dropdown-submenu > .dropdown-toggle", {
    hasText: "fitness",
  });
  await expect(fitnessToggle).toBeVisible();

  const stepsLink = misc.locator("a[href='/data/steps']");
  await expect(stepsLink).toBeHidden();
  await fitnessToggle.hover();
  await expect(stepsLink).toBeVisible();
  await expect(fitnessToggle).toHaveAttribute("aria-expanded", "true");
});

test("clicking a submenu toggle opens it without closing the misc dropdown", async ({ page }) => {
  const misc = page.locator(".navbar .nav-item.dropdown", {
    has: page.locator("> .nav-link", { hasText: /^\s*misc\s*$/ }),
  });
  await misc.locator("> .nav-link").click();
  const collageToggle = misc.locator(".dropdown-submenu > .dropdown-toggle", {
    hasText: "collaging my writing",
  });
  await expect(collageToggle).toBeVisible();

  await collageToggle.click();
  await expect(misc.locator("> .dropdown-menu")).toBeVisible();
  await expect(misc.locator("a[href='/anthologies/abolishing-romance']")).toBeVisible();

  // Clicking again closes just the submenu.
  await collageToggle.click();
  await expect(misc.locator("a[href='/anthologies/abolishing-romance']")).toBeHidden();
  await expect(misc.locator("> .dropdown-menu")).toBeVisible();
});

test("opening one submenu closes the other", async ({ page }) => {
  const misc = page.locator(".navbar .nav-item.dropdown", {
    has: page.locator("> .nav-link", { hasText: /^\s*misc\s*$/ }),
  });
  await misc.locator("> .nav-link").click();
  await misc.locator(".dropdown-submenu > .dropdown-toggle", { hasText: "fitness" }).click();
  await expect(misc.locator("a[href='/data/steps']")).toBeVisible();

  await misc
    .locator(".dropdown-submenu > .dropdown-toggle", { hasText: "collaging my writing" })
    .click();
  await expect(misc.locator("a[href='/anthologies/abolishing-romance']")).toBeVisible();
  await expect(misc.locator("a[href='/data/steps']")).toBeHidden();
});

test("fitness page marks misc + fitness active; media page marks things i consumed active", async ({
  page,
}) => {
  await page.goto("/data/lifting.html");
  const misc = page.locator(".navbar .nav-item.dropdown", {
    has: page.locator("> .nav-link", { hasText: /^\s*misc\s*$/ }),
  });
  await expect(misc.locator("> .nav-link")).toHaveClass(/active/);
  await expect(
    misc.locator(".dropdown-submenu > .dropdown-toggle", { hasText: "fitness" }),
  ).toHaveClass(/active/);
  const consumed = page.locator(".navbar .nav-item.dropdown", { hasText: "things i consumed" });
  await expect(consumed.locator("> .nav-link")).not.toHaveClass(/active/);

  await page.goto("/data/movies.html");
  await expect(consumed.locator("> .nav-link")).toHaveClass(/active/);
  await expect(misc.locator("> .nav-link")).not.toHaveClass(/active/);
});
