"use strict";

/**
 * PillFilter: a row of toggle buttons ("pills") that filters a set of items,
 * with the selection mirrored in the URL as ?<param>=a,b.
 *
 * Shared by the taste area pages (taste-area.js: liked-list tags, several at
 * once, OR) and the Beliefs page (beliefs-filter.js: one Area at a time, with
 * an "All" pill). Pills are real <button>s, so Enter and Space work; each
 * carries aria-pressed and the `active` class while selected. Items are
 * hidden with the `hidden` attribute, so without JavaScript nothing is.
 *
 *   PillFilter.create({
 *     root,                 // element the selectors are scoped to
 *     pills: ".x-pill",     // the buttons
 *     items: ".x-item",     // what gets shown/hidden
 *     param: "tag",         // URL query key
 *     valueOf: (btn) => btn.dataset.tag,
 *     keysOf: (item) => [...],   // values an item matches
 *     multi: true,          // false: picking a pill replaces the selection
 *     allValue: "all",      // optional pill value meaning "no filter"
 *     onApply: ({ selected, shown, total }) => {},
 *   })
 *
 * State lives in ?<param>= via DataUrlState when the page has it, plain
 * URLSearchParams otherwise. Values in the URL that match no pill are ignored.
 */
const PillFilter = (() => {
  function readParam(param) {
    return new URLSearchParams(window.location.search).get(param) || "";
  }

  function writeParam(param, value) {
    if (window.DataUrlState && typeof DataUrlState.setParam === "function") {
      DataUrlState.setParam(param, value);
      return;
    }
    const params = new URLSearchParams(window.location.search);
    if (value) params.set(param, value);
    else params.delete(param);
    const qs = params.toString();
    history.replaceState(null, "", (qs ? `?${qs}` : window.location.pathname) + window.location.hash);
  }

  function create(opts) {
    const { root, param, valueOf, keysOf, multi = false, allValue = null, onApply } = opts;
    const selected = new Set();
    const pills = Array.from(root.querySelectorAll(opts.pills));
    const items = Array.from(root.querySelectorAll(opts.items));
    const known = new Set(pills.map(valueOf).filter((v) => v !== allValue));

    function apply({ write = true } = {}) {
      let shown = 0;
      items.forEach((el) => {
        const visible = selected.size === 0 || keysOf(el).some((k) => selected.has(k));
        el.hidden = !visible;
        if (visible) shown += 1;
      });
      pills.forEach((btn) => {
        const v = valueOf(btn);
        const on = v === allValue ? selected.size === 0 : selected.has(v);
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-pressed", on ? "true" : "false");
      });
      if (write) writeParam(param, Array.from(selected).join(","));
      if (onApply) onApply({ selected, shown, total: items.length });
    }

    function toggle(value) {
      if (value === allValue || value == null) {
        selected.clear();
      } else if (multi) {
        if (selected.has(value)) selected.delete(value);
        else selected.add(value);
      } else {
        const was = selected.has(value);
        selected.clear();
        if (!was) selected.add(value);
      }
      apply();
    }

    function set(values) {
      selected.clear();
      values.filter((v) => known.has(v)).forEach((v) => selected.add(v));
      apply();
    }

    pills.forEach((btn) => btn.addEventListener("click", () => toggle(valueOf(btn))));

    const initial = readParam(param)
      .split(",")
      .map((v) => v.trim().toLowerCase())
      .filter((v) => known.has(v));
    initial.slice(0, multi ? undefined : 1).forEach((v) => selected.add(v));
    apply({ write: initial.length > 0 });

    return { apply, toggle, set, clear: () => set([]), selected };
  }

  return { create };
})();

// Shared global for taste-area.js and beliefs-filter.js (classic scripts).
window.PillFilter = PillFilter;
