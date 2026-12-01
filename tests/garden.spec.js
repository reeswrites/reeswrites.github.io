// @ts-check

/**
 * Posts in the garden (thought-ecosystem plan, workstream G): posts are the
 * evergreen end of the same garden as thoughts, rendered through the same
 * includes (_includes/garden/). tests/thought.spec.js covers thoughts; this
 * spec covers what posts gained and the build checks for both.
 *
 * ── Fixtures ─────────────────────────────────────────────────────────────────
 *   _posts/2026-11-30-fixture-garden-post.md    every voice layer, an ordinary
 *       quote, an unknown marker, Liquid in the body, `supersedes:`, `tended:`
 *   _posts/2020-01-01-fixture-superseded-post.md  `superseded_by:` + a
 *       maturity override
 * Both are `published: false`: the test server builds with `--unpublished`,
 * and the "production build" block below builds without it to prove they
 * never reach the live site. Replace them rather than delete these tests.
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const { test, expect } = require("@playwright/test");

const ROOT = path.join(__dirname, "..");
const FIXTURE = "/posts/fixture-garden-post/";
const OLD_FIXTURE = "/posts/fixture-superseded-post/";
const REAL = "/posts/what-is-play/";
const KNOWN_MARKERS = new Set(["rees-edited", "claude", "ai", "quote"]);

/** The single JSON-LD record on the page (fails if there is not exactly one). */
async function jsonld(page) {
  const blocks = page.locator('script[type="application/ld+json"]');
  await expect(blocks).toHaveCount(1);
  return JSON.parse(await blocks.textContent());
}

/** additionalProperty is one object or a list (same thing in JSON-LD). */
function prop(ld, name) {
  return [].concat(ld.additionalProperty).find((p) => p.name === name);
}

/** Front matter of every post and thought source, as raw text. */
function sources() {
  return ["_posts", "_thought"].flatMap((dir) =>
    fs
      .readdirSync(path.join(ROOT, dir))
      .filter((f) => f.endsWith(".md"))
      .map((f) => {
        const text = fs.readFileSync(path.join(ROOT, dir, f), "utf8");
        const [, fm = "", ...rest] = text.split("---");
        return { dir, file: f, fm, body: rest.join("---") };
      }),
  );
}

function urlOf({ dir, file, fm }) {
  const slug = (fm.match(/^slug:\s*(.+)$/m) || [])[1]?.trim();
  const stem = file.replace(/\.md$/, "");
  if (dir === "_thought") return `/thought/${slug || stem}/`;
  return `/posts/${slug || stem.replace(/^\d{4}-\d{1,2}-\d{1,2}-/, "")}/`;
}

test.describe("post page", () => {
  test("shows a maturity badge, evergreen by default", async ({ page }) => {
    await page.goto(FIXTURE);
    await expect(page.locator("#post-meta .maturity--evergreen")).toHaveText("evergreen");
    await expect(page.locator("#post-meta")).toContainText("Tended 12/01/2026");

    await page.goto(REAL);
    await expect(page.locator("#post-meta .maturity")).toHaveText("evergreen");
    await expect(page.locator("#post-meta .maturity--evergreen")).toHaveCSS(
      "border-top-left-radius",
      /px/,
    );
  });

  test("front matter overrides the evergreen default", async ({ page }) => {
    await page.goto(OLD_FIXTURE);
    await expect(page.locator("#post-meta .maturity--budding")).toHaveText("budding");
  });

  test("renders every voice layer with label and margin rule", async ({ page }) => {
    await page.goto(FIXTURE);

    const edited = page.locator("blockquote.voice-span--rees-edited");
    await expect(edited).toHaveCount(1);
    await expect(edited.locator(".voice-span__label")).toHaveText(
      "Rees, edited by Claude · Claude Opus 5.5 · 2026-12-01",
    );
    await expect(edited).toHaveCSS("border-left-width", "3px");
    await expect(edited).toHaveCSS("border-left-color", "rgb(29, 158, 117)");

    const claude = page.locator("blockquote.voice-span--claude");
    await expect(claude).toHaveCount(1);
    await expect(claude.locator(".voice-span__label")).toHaveText(
      "Claude Opus 5.5 · 2026-12-01 · source chat",
    );
    await expect(claude.locator(".voice-span__label a")).toHaveAttribute(
      "href",
      "https://claude.ai/chat/fixture-post",
    );
    await expect(claude).toHaveCSS("border-left-color", "rgb(127, 119, 221)");

    const quote = page.locator("blockquote.voice-span--quote");
    await expect(quote).toHaveCount(1);
    await expect(quote.locator(".voice-span__cite")).toHaveText(
      "— A Made-Up Essay, Fixture Author",
    );
    await expect(quote).toHaveCSS("border-left-color", "rgb(180, 178, 169)");
    await expect(quote).toHaveCSS("font-style", "italic");

    // The ordinary quote stays an ordinary quote.
    const plain = page.locator(".e-content blockquote:not(.voice-span)", {
      hasText: "normal block quote",
    });
    await expect(plain).toHaveCount(1);

    await expect(page.locator(".ai-notice")).toContainText("Parts of this post were written");
  });

  test("leaves an unknown marker visible, so a typo cannot pass as his", async ({ page }) => {
    await page.goto(FIXTURE);
    const typo = page.locator(".e-content blockquote", { hasText: "must stay visible" });
    await expect(typo).toContainText("[!cluade]");
    await expect(typo).not.toHaveClass(/voice-span/);
  });

  test("ends with the voice legend and 'Email me about this'", async ({ page }) => {
    await page.goto(FIXTURE);
    const legend = page.locator("#voice-legend");
    await expect(legend).toContainText("plain text is mine, verbatim");
    await expect(legend.locator(".voice-legend__item")).toHaveCount(3);

    const href = await page.locator("#email-about-this").getAttribute("href");
    expect(href).toMatch(/^mailto:talk@reeswrites\.com\?subject=Fixture%20Garden%20Post&body=/);

    // A post with no marked layers has no legend, but still the email link.
    await page.goto(REAL);
    await expect(page.locator("#voice-legend")).toBeEmpty();
    await expect(page.locator("#voice-legend")).toBeHidden();
    expect(await page.locator("#email-about-this").getAttribute("href")).toMatch(
      /^mailto:talk@reeswrites\.com\?subject=/,
    );
  });

  test("emits exactly one BlogPosting JSON-LD with the right dates", async ({ page }) => {
    await page.goto(FIXTURE);
    const ld = await jsonld(page);
    expect(ld["@type"]).toBe("BlogPosting");
    expect(ld.name).toBe("Fixture Garden Post");
    expect(ld.author).toMatchObject({ "@type": "Person", email: "talk@reeswrites.com" });
    expect(ld.datePublished).toMatch(/^2026-11-30/);
    expect(ld.dateModified).toMatch(/^2026-12-01/); // tended
    expect(ld.creativeWorkStatus).toBe("evergreen");
    expect(prop(ld, "voiceLayers").value).toEqual(["rees", "rees-edited", "claude", "quote"]);
    expect(ld.contributor.name).toBe("Claude");
    expect(ld.potentialAction["@type"]).toBe("CommunicateAction");
    expect(ld.potentialAction.target).toMatch(
      /^mailto:talk@reeswrites\.com\?subject=Fixture%20Garden%20Post/,
    );
    expect(ld.encoding.contentUrl).toBe("https://reeswrites.com/posts/2026/index.md");

    await page.goto(REAL);
    const real = await jsonld(page);
    expect(real["@type"]).toBe("BlogPosting");
    expect(real.datePublished).toMatch(/^2025-08-24/);
    // Not tended, but it carries the older `updated_at`, which counts.
    expect(real.dateModified).toMatch(/^2025-11-08/);
    expect(prop(real, "voiceLayers").value).toEqual(["rees"]);
    expect(real.contributor).toBeUndefined();
    // seo-tag's meta tags stay; only its JSON-LD went.
    await expect(page.locator('meta[property="article:published_time"]')).toHaveAttribute(
      "content",
      /^2025-08-24/,
    );
  });
});

test.describe("superseded by", () => {
  test("the older entry links the newer one in a banner and in JSON-LD", async ({ page }) => {
    await page.goto(OLD_FIXTURE);
    const banner = page.locator("#superseded-banner");
    await expect(banner).toBeVisible();
    await expect(banner).not.toHaveClass(/unresolved/);
    await expect(banner).toContainText("This post has been superseded by");
    const link = banner.locator('a[rel="successor-version"]');
    await expect(link).toHaveText("Fixture Garden Post");
    await expect(link).toHaveAttribute("href", FIXTURE);

    const ld = await jsonld(page);
    const sup = prop(ld, "supersededBy");
    expect(sup.value).toBe(`https://reeswrites.com${FIXTURE}`);
    expect(sup.valueReference.name).toBe("Fixture Garden Post");
  });

  test("the newer entry says what it replaces", async ({ page }) => {
    await page.goto(FIXTURE);
    await expect(page.locator("#superseded-banner")).toHaveCount(0);
    const line = page.locator("#supersedes-line");
    await expect(line).toContainText("Replaces");
    await expect(line.locator('a[rel="predecessor-version"]')).toHaveAttribute("href", OLD_FIXTURE);
    await expect(line.locator("a")).toHaveText("Fixture Superseded Post");

    const ld = await jsonld(page);
    expect(ld.isBasedOn.url).toBe(`https://reeswrites.com${OLD_FIXTURE}`);
  });

  test("every superseded_by / supersedes in the repo resolves (build check)", async ({ page }) => {
    const refs = sources().filter(({ fm }) => /^(superseded_by|supersedes):/m.test(fm));
    expect(refs.length).toBeGreaterThanOrEqual(2); // the fixtures, at least
    for (const src of refs) {
      const url = urlOf(src);
      await page.goto(url);
      await expect(
        page.locator(".garden-banner--unresolved"),
        `${src.file}: unresolved ref`,
      ).toHaveCount(0);
      if (/^superseded_by:/m.test(src.fm)) {
        await expect(page.locator("#superseded-banner a"), url).not.toHaveText("");
      }
      if (/^supersedes:/m.test(src.fm)) {
        await expect(page.locator("#supersedes-line a"), url).not.toHaveText("");
      }
    }
  });
});

test.describe("voice markers (build check)", () => {
  test("no real post or thought uses an unknown voice marker", () => {
    const bad = [];
    for (const { dir, file, body } of sources()) {
      if (file.includes("fixture")) continue; // the post fixture has a typo on purpose
      for (const m of body.matchAll(/^\s*>\s*\[!([A-Za-z-]+)\]/gm)) {
        if (!KNOWN_MARKERS.has(m[1].toLowerCase())) bad.push(`${dir}/${file}: [!${m[1]}]`);
      }
    }
    expect(bad).toEqual([]);
  });
});

test.describe("agent layer for posts", () => {
  test("/posts/index.md lists every post and links a copy per year", async ({ request }) => {
    const res = await request.get("/posts/index.md");
    expect(res.status()).toBe(200);
    const md = await res.text();
    expect(md).toContain(
      "[Fixture Garden Post](https://reeswrites.com/posts/fixture-garden-post/)",
    );
    expect(md).not.toContain("MISSING");

    const years = [...md.matchAll(/^## (\d{4}) \((\d+) posts\)/gm)];
    expect(years.length).toBeGreaterThan(5);
    for (const [, year, count] of years) {
      const copy = await request.get(`/posts/${year}/index.md`);
      expect(copy.status(), `/posts/${year}/index.md`).toBe(200);
      const text = await copy.text();
      expect(text, year).not.toContain("Liquid error");
      // Every post of that year is in its copy (bodies have their own ## headings).
      const entries = text.match(/^- URL: https:\/\/reeswrites\.com\/posts\//gm) || [];
      expect(entries.length, year).toBe(Number(count));
    }
  });

  test("the year copy carries the fixture with markers intact and Liquid rendered", async ({
    request,
  }) => {
    const md = await (await request.get("/posts/2026/index.md")).text();
    const start = md.indexOf("## Fixture Garden Post");
    expect(start).toBeGreaterThan(-1);
    const end = md.indexOf("\n## ", start + 1);
    const entry = md.slice(start, end === -1 ? undefined : end);

    expect(entry).toContain("- Maturity: evergreen");
    expect(entry).toContain("- Voice layers: rees, rees-edited, claude, quote");
    expect(entry).toContain(
      "- Replaces: Fixture Superseded Post (https://reeswrites.com/posts/fixture-superseded-post/)",
    );
    expect(entry).toContain(
      "> [!claude] Opus 5.5 · 2026-12-01 · https://claude.ai/chat/fixture-post",
    );
    expect(entry).toContain("> [!quote] A Made-Up Essay, Fixture Author");
    expect(entry).toContain("> [!rees-edited] Claude Opus 5.5 · 2026-12-01");
    // Liquid ran: post_url resolved, the embed became a Markdown link.
    expect(entry).toContain("[What is play?](/posts/what-is-play/)");
    expect(entry).toContain(
      "Embedded YouTube video: [A fixture video](https://www.youtube.com/watch?v=fixture00000)",
    );
    expect(entry).not.toContain("{%");
    expect(entry).not.toContain("{{");
    expect(entry).not.toContain("<iframe");
    // Front matter replaced by the generated header.
    expect(entry).not.toContain("voice_layers:");

    // The superseded fixture lives in the 2020 copy.
    const md2020 = await (await request.get("/posts/2020/index.md")).text();
    expect(md2020).toContain(
      "- Superseded by: Fixture Garden Post (https://reeswrites.com/posts/fixture-garden-post/)",
    );
  });

  test("llms.txt links the posts Markdown copy", async ({ request }) => {
    const txt = await (await request.get("/llms.txt")).text();
    expect(txt).toContain("https://reeswrites.com/posts/index.md");
  });
});

test.describe("production build (no --unpublished)", () => {
  test.describe.configure({ mode: "serial", timeout: 180_000 });

  /** @type {string} */
  let site;

  test.beforeAll(() => {
    site = fs.mkdtempSync(path.join(os.tmpdir(), "garden-prod-"));
    execFileSync("bundle", ["exec", "jekyll", "build", "-d", site], {
      cwd: ROOT,
      env: { ...process.env, JEKYLL_ENV: "production" },
      stdio: "pipe",
    });
  });

  test.afterAll(() => {
    if (site) fs.rmSync(site, { recursive: true, force: true });
  });

  const read = (rel) => fs.readFileSync(path.join(site, rel), "utf8");

  test("fixtures are absent everywhere a reader or agent looks", () => {
    for (const slug of ["fixture-garden-post", "fixture-superseded-post"]) {
      expect(fs.existsSync(path.join(site, "posts", slug)), slug).toBe(false);
      expect(read("sitemap.xml"), "sitemap").not.toContain(slug);
      expect(read("feed.xml"), "feed").not.toContain(slug);
      expect(read("posts/index.md"), "posts index.md").not.toContain(slug);
      expect(read("posts/2026/index.md"), "2026 copy").not.toContain(slug);
      expect(read("posts/2020/index.md"), "2020 copy").not.toContain(slug);
      expect(read("llms.txt"), "llms.txt").not.toContain(slug);
    }
    expect(read("thought/index.md")).not.toContain("Fixture Note");
  });

  test("real posts still get the garden: badge, one JSON-LD, Markdown copy", () => {
    const html = read("posts/what-is-play/index.html");
    expect(html).toContain('<span class="maturity maturity--evergreen">evergreen</span>');
    expect((html.match(/application\/ld\+json/g) || []).length).toBe(1);
    expect(read("posts/2025/index.md")).toContain("## What is play?");
  });
});
