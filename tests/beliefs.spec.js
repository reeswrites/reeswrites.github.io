// @ts-check

/**
 * The Beliefs page (pages/about/Beliefs.md) is hand-written by Rees. It is not
 * generated from _data/beliefs.json, and no Claude-worded labels appear on it.
 */

const { test, expect } = require("@playwright/test");

const PAGE = "/about-beliefs/";

test.describe("beliefs page", () => {
  test("is the hand-written list, with the Nat Friedman credit", async ({ page }) => {
    await page.goto(PAGE);
    await expect(page.locator('#content a[href="http://nat.org/"]')).toHaveText("Nat Friedman’s");
    const items = page.locator("#content ol:not(li ol) > li");
    await expect(items).toHaveCount(17);
    await expect(items.first()).toHaveText("The world is real but we have no way of proving it.");
  });

  test("shows no generated rows or labels", async ({ page }) => {
    await page.goto(PAGE);
    await expect(page.locator(".belief, .belief__label, #voice-legend, #matters-of-taste")).toHaveCount(0);
  });

  test("its post links resolve", async ({ page, request }) => {
    await page.goto(PAGE);
    const hrefs = await page
      .locator("#content li a[href^='/posts/']")
      .evaluateAll((as) => as.map((a) => a.getAttribute("href") || ""));
    expect(hrefs).toHaveLength(3);
    for (const href of hrefs) expect((await request.head(href)).status(), href).toBe(200);
  });
});
