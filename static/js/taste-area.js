"use strict";

/**
 * Tag filter for the "already liked" list on a taste area page.
 *
 * Markup (from _includes/taste/area.html):
 *   .taste-tag-bar > button.taste-tag[data-tag]   — one per distinct tag
 *   .taste-tag-bar > .taste-tag-reset             — shown once a tag is active
 *   .taste-liked > li[data-tags="a|b"]            — pipe-joined lowercase tags
 *
 * Selecting several tags is OR (an item shows if it carries any of them).
 * State lives in ?tag=a,b via DataUrlState when present, plain URLSearchParams otherwise.
 */
const TasteArea = (() => {
  const _selected = new Set();

  function _params() {
    return new URLSearchParams(window.location.search);
  }

  function _writeParam(value) {
    if (window.DataUrlState && typeof DataUrlState.setParam === "function") {
      DataUrlState.setParam("tag", value);
      return;
    }
    const params = _params();
    if (value) params.set("tag", value);
    else params.delete("tag");
    const qs = params.toString();
    history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  }

  function _apply(root) {
    const items = root.querySelectorAll(".taste-liked__item");
    let shown = 0;
    items.forEach((li) => {
      const tags = (li.dataset.tags || "").split("|").filter(Boolean);
      const visible = _selected.size === 0 || tags.some((t) => _selected.has(t));
      li.hidden = !visible;
      if (visible) shown += 1;
    });
    root.querySelectorAll(".taste-tag").forEach((btn) => {
      const on = _selected.has(btn.dataset.tag);
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const reset = root.querySelector(".taste-tag-reset");
    if (reset) reset.classList.toggle("d-none", _selected.size === 0);
    const empty = root.querySelector(".taste-liked-empty");
    if (empty) empty.hidden = shown !== 0;
    _writeParam(Array.from(_selected).join(","));
  }

  function init(root) {
    root = root || document.querySelector(".taste-area");
    if (!root || !root.querySelector(".taste-tag-bar")) return;

    const list = root.querySelector(".taste-liked");
    if (list && !root.querySelector(".taste-liked-empty")) {
      const empty = document.createElement("p");
      empty.className = "taste-liked-empty text-muted small";
      empty.textContent = "Nothing carries every selected tag.";
      empty.hidden = true;
      list.insertAdjacentElement("afterend", empty);
    }

    root.querySelectorAll(".taste-tag").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tag = btn.dataset.tag;
        if (_selected.has(tag)) _selected.delete(tag);
        else _selected.add(tag);
        _apply(root);
      });
    });
    const reset = root.querySelector(".taste-tag-reset");
    if (reset) {
      reset.addEventListener("click", () => {
        _selected.clear();
        _apply(root);
      });
    }

    // Item badges double as filters.
    root.querySelectorAll(".taste-liked__tag").forEach((badge) => {
      badge.style.cursor = "pointer";
      badge.addEventListener("click", () => {
        _selected.clear();
        _selected.add(badge.textContent.trim().toLowerCase());
        _apply(root);
      });
    });

    const initial = (_params().get("tag") || "").split(",").filter(Boolean);
    initial.forEach((t) => _selected.add(t.toLowerCase()));
    if (initial.length) _apply(root);
  }

  return { init, _selected };
})();

document.addEventListener("DOMContentLoaded", () => TasteArea.init());
