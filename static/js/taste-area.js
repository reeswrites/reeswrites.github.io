"use strict";

/**
 * Tag filter for the "already liked" list on a taste area page, on the shared
 * PillFilter (pill-filter.js, loaded first).
 *
 * Markup (from _includes/taste/area.html):
 *   .taste-tag-bar > button.taste-tag[data-tag]   — one per distinct tag
 *   .taste-tag-bar > .taste-tag-reset             — shown once a tag is active
 *   .taste-liked > li[data-tags="a|b"]            — pipe-joined lowercase tags
 *
 * Selecting several tags is OR (an item shows if it carries any of them).
 * State lives in ?tag=a,b.
 */
const TasteArea = (() => {
  function init(root) {
    root = root || document.querySelector(".taste-area");
    if (!root || !root.querySelector(".taste-tag-bar")) return null;

    const list = root.querySelector(".taste-liked");
    let empty = root.querySelector(".taste-liked-empty");
    if (list && !empty) {
      empty = document.createElement("p");
      empty.className = "taste-liked-empty text-muted small";
      empty.textContent = "Nothing carries every selected tag.";
      empty.hidden = true;
      list.insertAdjacentElement("afterend", empty);
    }
    const reset = root.querySelector(".taste-tag-reset");

    const filter = PillFilter.create({
      root,
      pills: ".taste-tag",
      items: ".taste-liked__item",
      param: "tag",
      multi: true,
      valueOf: (btn) => btn.dataset.tag,
      keysOf: (li) => (li.dataset.tags || "").split("|").filter(Boolean),
      onApply: ({ selected, shown }) => {
        if (reset) reset.classList.toggle("d-none", selected.size === 0);
        if (empty) empty.hidden = shown !== 0;
      },
    });

    if (reset) reset.addEventListener("click", () => filter.clear());

    // Item badges double as filters.
    root.querySelectorAll(".taste-liked__tag").forEach((badge) => {
      badge.style.cursor = "pointer";
      badge.addEventListener("click", () => filter.set([badge.textContent.trim().toLowerCase()]));
    });
    return filter;
  }

  return { init };
})();

document.addEventListener("DOMContentLoaded", () => TasteArea.init());
