// @ts-check

/**
 * URL stability (thought-ecosystem plan, workstream G): "every existing
 * /posts/… URL keeps resolving; no redirect is broken".
 *
 * tests/fixtures/sitemap-urls.json is a frozen baseline taken from a
 * production build of origin/master BEFORE posts joined the garden: every
 * <loc> in sitemap.xml plus every jekyll-redirect-from stub (redirects.json).
 * New pages need not be added to it; nothing in it may stop resolving.
 *
 * The test server is `python3 -m http.server`, which does not do what GitHub
 * Pages does for extensionless URLs (/activity → activity.html), so a 404 (or
 * a 301 to a same-named directory, as for /articles) on such a path is retried
 * with ".html" — the file Pages serves for it.
 *
 * To re-baseline (only when a URL is removed on purpose):
 *   JEKYLL_ENV=production bundle exec jekyll build -d <dir>
 * then regenerate the file from <dir>/sitemap.xml and <dir>/redirects.json.
 */

const { test, expect } = require("@playwright/test");
const BASELINE = require("./fixtures/sitemap-urls.json");

const ORIGIN = "https://reeswrites.com";
const CHUNKS = 8;

/** GET a site path the way GitHub Pages would resolve it. */
async function fetchPath(request, path) {
  let res = await request.get(encodeURI(path), { maxRedirects: 0 });
  const last = path.split("/").pop() || "";
  if ([301, 404].includes(res.status()) && last !== "" && !last.includes(".")) {
    res = await request.get(encodeURI(`${path}.html`), { maxRedirects: 0 });
  }
  return res;
}

function chunk(list, n) {
  const size = Math.ceil(list.length / n);
  return Array.from({ length: n }, (_, i) => list.slice(i * size, (i + 1) * size));
}

test.describe("URL stability against the pre-G sitemap", () => {
  test("baseline is non-trivial", () => {
    expect(BASELINE.sitemap.length).toBeGreaterThan(300);
    expect(Object.keys(BASELINE.redirects).length).toBeGreaterThan(0);
  });

  chunk(BASELINE.sitemap, CHUNKS).forEach((paths, i) => {
    test(`sitemap paths resolve (batch ${i + 1}/${CHUNKS})`, async ({ request }) => {
      const results = await Promise.all(
        paths.map(async (p) => [p, (await fetchPath(request, p)).status()]),
      );
      const broken = results.filter(([, status]) => status !== 200);
      expect(broken, "baseline URLs that no longer resolve").toEqual([]);
    });
  });

  test("every redirect stub still points at a page that resolves", async ({ request }) => {
    const results = await Promise.all(
      Object.entries(BASELINE.redirects).map(async ([from, to]) => {
        const stub = await fetchPath(request, from);
        if (stub.status() !== 200) return [from, `stub ${stub.status()}`];
        const body = await stub.text();
        const m = body.match(/http-equiv="refresh" content="0; url=([^"]+)"/);
        if (!m) return [from, "no meta refresh"];
        const target = m[1].replace(ORIGIN, "");
        if (target !== to) return [from, `now points at ${target}, baseline ${to}`];
        const res = await fetchPath(request, target);
        return [from, res.status() === 200 ? "ok" : `target ${res.status()}`];
      }),
    );
    expect(results.filter(([, r]) => r !== "ok")).toEqual([]);
  });
});
