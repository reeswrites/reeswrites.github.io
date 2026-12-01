"use strict";

/**
 * Area pills on the Beliefs page (pages/about/Beliefs.md), on the shared
 * PillFilter (pill-filter.js, loaded first). One Area at a time; "All" clears.
 *
 * Markup:
 *   #belief-filter[hidden]                       — revealed here, so no-JS readers see every belief and no pills
 *   #belief-filter button.filter-pill[data-area] — "all", one per Area slug, "unsure"
 *   #belief-filter .belief-filter__count         — live "Showing n of m"
 *   ul.beliefs[data-filterable] > li.belief[data-areas="a|b"]  — open questions also carry "unsure"
 *   [data-filter-section="<list id>"]            — heading/intro hidden when that list shows nothing
 *   [data-filter-unfiltered-only]                — shown only under "All" (the taste pointer)
 *
 * State lives in ?area=<slug>.
 */
document.addEventListener("DOMContentLoaded", () => {
  const bar = document.getElementById("belief-filter");
  if (!bar || typeof PillFilter === "undefined") return;
  const count = bar.querySelector(".belief-filter__count");
  const sections = Array.from(document.querySelectorAll("[data-filter-section]"));

  PillFilter.create({
    root: document,
    pills: "#belief-filter .filter-pill",
    items: "ul.beliefs[data-filterable] > li.belief",
    param: "area",
    allValue: "all",
    valueOf: (btn) => btn.dataset.area,
    keysOf: (li) => (li.dataset.areas || "").split("|").filter(Boolean),
    onApply: ({ selected, shown, total }) => {
      document.querySelectorAll("[data-filter-unfiltered-only]").forEach((el) => {
        el.hidden = selected.size > 0;
      });
      if (count) count.textContent = `Showing ${shown} of ${total}`;
      document.querySelectorAll("ul.beliefs[data-filterable]").forEach((list) => {
        list.hidden = !list.querySelector(":scope > li.belief:not([hidden])");
      });
      sections.forEach((el) => {
        const list = document.getElementById(el.dataset.filterSection);
        el.hidden = !!list && list.hidden;
      });
    },
  });
  bar.hidden = false;
});
