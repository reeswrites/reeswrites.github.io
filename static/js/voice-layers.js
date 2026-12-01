/**
 * Voice layers (thought-ecosystem plan §5B), shared by posts and thoughts
 * (_layouts/post.html, _layouts/thought.html). Loaded at the end of <body>.
 *
 * Grammar: unmarked text is Rees verbatim; `> [!rees-edited]`,
 * `> [!claude] <model> · <date> · <chat link>`, `> [!quote] <source>`, and
 * `[!ai]` (v1 alias of [!claude]) promote a block quote inside .e-content.
 */
// Promote voice-layer callouts into margin-ruled, labelled spans.
// Same shape as post.html's ExternalLinksHandler: the markup arrives
// plain and JS classifies it. The marker text is human-readable on
// its own, so a no-JS reader still sees the attribution. An unknown
// marker (a typo like [!cluade]) is left visible on purpose, and the
// Playwright spec fails on any marker left unpromoted (ADR-0001).
class VoiceLayerHandler {
  static LAYERS = {
    "rees-edited": { layer: "rees-edited", legend: "Rees, edited by Claude" },
    claude: { layer: "claude", legend: "written by Claude" },
    ai: { layer: "claude", legend: "written by Claude" },
    quote: { layer: "quote", legend: "quoted source" },
  };

  constructor() {
    this.present = new Set();
    this.promote();
    this.legend();
  }

  promote() {
    document.querySelectorAll(".e-content blockquote").forEach((bq) => {
      const first = bq.firstElementChild;
      if (!first) return;

      // Kramdown joins the lines of a block quote into ONE <p>
      // separated by newlines (not <br>), so the marker has to be
      // sliced off the front of the markup rather than split out
      // of a list of lines.
      const html = first.innerHTML;
      const match = html.match(/^\s*\[!([a-z-]+)\]([^\n]*?)(?:\n|<br\s*\/?>|$)/i);
      if (!match) return;

      const kind = match[1].toLowerCase();
      const spec = VoiceLayerHandler.LAYERS[kind];
      if (!spec) return;

      first.innerHTML = html.slice(match[0].length);
      if (first.textContent.trim() === "") first.remove();

      const parts = this.parseHeader(match[2]);

      bq.classList.add("voice-span", `voice-span--${spec.layer}`);
      bq.dataset.voiceLayer = spec.layer;
      this.present.add(spec.layer);

      if (spec.layer === "quote") {
        const cite = document.createElement("footer");
        cite.className = "voice-span__label voice-span__cite";
        cite.append("— ");
        const c = document.createElement("cite");
        if (parts.length === 0) c.textContent = "quoted source";
        else this.fill(c, parts, "link");
        cite.append(c);
        bq.append(cite);
        return;
      }

      const label = document.createElement("div");
      label.className = "voice-span__label";

      if (kind === "ai") {
        // v1 alias: header is shown verbatim, as before.
        bq.classList.add("ai-span");
        label.classList.add("ai-span__label");
        if (parts.length === 0) label.textContent = "Written by an AI assistant";
        else this.fill(label, parts, "source chat");
      } else if (kind === "claude") {
        bq.classList.add("ai-span");
        label.classList.add("ai-span__label");
        if (parts.length === 0) {
          label.textContent = "Written by Claude";
        } else {
          // "[!claude] Opus 5.5 · ..." still has to say Claude.
          if (!/^claude\b/i.test(parts[0].text)) parts[0].text = `Claude ${parts[0].text}`;
          this.fill(label, parts, "source chat");
        }
      } else {
        label.textContent = "Rees, edited by Claude";
        if (parts.length > 0) {
          label.append(" · ");
          this.fill(label, parts, "source chat");
        }
      }

      bq.prepend(label);
    });
  }

  // "Opus 5.5 · 2026-12-01 · https://claude.ai/chat/x" → parts; a
  // part that is (or was autolinked to) an http(s) URL becomes a link.
  parseHeader(headerHtml) {
    const tmp = document.createElement("div");
    tmp.innerHTML = headerHtml;
    const hrefs = {};
    tmp.querySelectorAll("a[href]").forEach((a) => {
      hrefs[a.textContent.trim()] = a.getAttribute("href");
    });
    return tmp.textContent
      .split("·")
      .map((t) => t.trim())
      .filter((t) => t !== "")
      .map((t) => {
        const href = /^https?:\/\//i.test(t) ? t : hrefs[t];
        return { text: t, href: href && /^https?:\/\//i.test(href) ? href : null };
      });
  }

  fill(el, parts, linkText) {
    parts.forEach((p, i) => {
      if (i > 0) el.append(" · ");
      if (p.href) {
        const a = document.createElement("a");
        a.href = p.href;
        a.rel = "nofollow noopener";
        a.textContent = p.text === p.href ? linkText : p.text;
        el.append(a);
      } else {
        el.append(p.text);
      }
    });
  }

  // One line at the foot, only on pages that have marked layers.
  legend() {
    const el = document.getElementById("voice-legend");
    if (!el || this.present.size === 0) return;

    el.append("Voices: plain text is mine, verbatim");
    ["rees-edited", "claude", "quote"].forEach((layer) => {
      if (!this.present.has(layer)) return;
      const spec = Object.values(VoiceLayerHandler.LAYERS).find((s) => s.layer === layer);
      const item = document.createElement("span");
      item.className = `voice-legend__item voice-legend__item--${layer}`;
      item.dataset.voiceLayer = layer;
      const rule = document.createElement("span");
      rule.className = "voice-legend__rule";
      rule.setAttribute("aria-hidden", "true");
      item.append(rule, spec.legend);
      el.append(" · ", item);
    });
    el.append(".");
  }
}

new VoiceLayerHandler();
