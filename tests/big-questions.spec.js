// @ts-check

/**
 * The Big Questions page (pages/about/Big Questions.md) is hand-written by
 * Rees. It is not generated from _data/big_questions.json, and no
 * Claude-worded questions appear on it. The "part of a Big Question" notes on
 * posts and anthologies follow the links on this page.
 */

const { test, expect } = require("@playwright/test");

const PAGE = "/about-big-questions/";
const NOTE = 'a[href^="/about-big-questions"]:text-is("Big Question")';

test.describe("big questions page", () => {
  test("is the hand-written list, with the Tracy Durnell credit", async ({ page }) => {
    await page.goto(PAGE);
    await expect(page.locator('#content a[href="https://tracydurnell.com/questions/"]')).toHaveText(
      "Tracy Durnell’s page",
    );
    const questions = page.locator("#content p > strong");
    await expect(questions).toHaveCount(4);
    await expect(questions.first()).toHaveText("How can we connect to people (at scale)?");
    await expect(page.locator("#content ul > li")).toHaveCount(10);
  });

  test("shows no generated or Claude-worded questions", async ({ page }) => {
    await page.goto(PAGE);
    await expect(page.locator(".big-question, .sub-question, .voice-span, #voice-legend")).toHaveCount(0);
  });

  test("its links resolve", async ({ page, request }) => {
    await page.goto(PAGE);
    const hrefs = await page
      .locator("#content ul > li a")
      .evaluateAll((as) => as.map((a) => a.getAttribute("href") || ""));
    expect(hrefs).toHaveLength(10);
    for (const href of hrefs) {
      let res = await request.head(href);
      // GitHub Pages serves /anthologies/foo from foo.html; the test server does not.
      if (res.status() === 404 && !href.endsWith("/")) res = await request.head(`${href}.html`);
      expect(res.status(), href).toBe(200);
    }
  });

  test("a listed post and a listed anthology say they are part of a Big Question", async ({ page }) => {
    for (const url of ["/posts/teaching-children-ethics/", "/anthologies/abolishing-romance.html"]) {
      await page.goto(url);
      await expect(page.locator(NOTE), url).toHaveCount(1);
    }
  });

  test("a post that is not listed does not", async ({ page }) => {
    await page.goto("/posts/relationship-ontology/");
    await expect(page.locator(NOTE)).toHaveCount(0);
  });
});
