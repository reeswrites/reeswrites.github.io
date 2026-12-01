"""Taste hubs — the Life Dashboard area pages in Notion, flattened for the site.

Each child page of the Life Dashboard (Coffee, Film, Board Games, ...) is a
"taste hub": a set of principles about what I like in that area, the things
already liked, the things ruled out, quotes in my own words, and open gaps.
The pages are prose with a loose but consistent set of headings, so this module
turns a Notion block tree into a fixed record shape by classifying each heading
into one of a handful of sections and then reading the blocks under it.

The full parse (``transform_taste_page``) yields a record per area with
summary, ruled_out, quotes, queue, gaps, links and a Notion URL. None of that
is saved. The repo is public, so ``_data/taste.json`` holds only a PUBLIC
PROJECTION (``project_public``): what the site renders and nothing else::

    {
      "areas": [
        {
          "key": "film", "name": "Film", "icon": "🎬", "group": "media",
          "hidden": false,
          "principles": [{"title": "...", "body": "...", "authorship": "claude"}],
          "liked":      [{"name": "...", "note": "...", "tags": [...]}]
        }
      ],
      "groups": ["food & drinks", "media", "playing", "style"],
      "last_updated": "YYYY-MM-DD"
    }

Hidden areas (``HIDDEN_AREAS``) are dropped entirely. ``authorship`` is "rees"
or "claude" (thought-ecosystem plan §5B): Notion-parsed principles default to
"claude" because the prose is not reliably in his own voice; flip one to
"rees" by hand once it is.

Reads ``NOTION_TOKEN`` and ``NOTION_TASTE_ROOT_PAGE_ID`` from the environment.
The fetch is a full pull each run (about twenty small pages), no cache.

``principles`` are hand-maintained in ``_data/taste.json`` (rewritten in the
blog's own voice, with their ``authorship``), so a re-run refreshes every other
field from Notion and keeps the existing principles for any area already in the
file. A brand-new area gets its principles parsed from Notion as a first draft.
"""

from __future__ import annotations

import json
import logging
import os
import re
from typing import Any, Iterator

import requests

from .. import config, io

NOTION_API_ROOT = "https://api.notion.com/v1"
NOTION_VERSION = "2022-06-28"
TASTE_OUTPUT_NAME = "taste"

# Root page headings → group slugs. Anything else falls back to the lowercased heading.
GROUP_ALIASES = {
    "food / drinks": "food & drinks",
    "doing (making/playing)": "playing",
}

# Areas fetched but not published: the nav, overview and page stubs skip them.
HIDDEN_AREAS = {"crafting", "software", "writing"}

# Heading text → section kind. Checked in order; first match wins. Anything
# unmatched is read as "principles" when its paragraphs lead with bold text.
_SECTION_RULES: list[tuple[str, re.Pattern]] = [
    ("quotes", re.compile(r"own words", re.I)),
    (
        "ruled_out",
        re.compile(
            r"ruled out|hard no|tried, no|rejected|not for me|tried and judged", re.I
        ),
    ),
    ("gaps", re.compile(r"gaps|open items|open questions|^next$|to fill", re.I)),
    (
        "liked",
        re.compile(
            r"already liked|on the shelf|keep buying|certified fresh|underrated|"
            r"fun to watch|smart ya|what is on record|^inventory$|recently played|"
            r"classics",
            re.I,
        ),
    ),
    (
        "queue",
        re.compile(
            r"queued|want to try|candidate|buy next|seeking|want list|wanted|"
            r"reading queue|"
            r"up next|also worth a look|stretches|under \$|\$15 and up|free —|pipeline",
            re.I,
        ),
    ),
    (
        "skip",
        re.compile(
            r"^log$|^\d+\. log$|field tests|addresses|experiments|live right now|"
            r"data currency|source note|original note|archived|corrections|symptom log",
            re.I,
        ),
    ),
]

_TRAILING_PUNCT = re.compile(r"[.:—–-]\s*$")
_SPLIT_DASH = re.compile(r"\s+[—–]\s+")
_LEADING_NUMBER = re.compile(r"^\d+\.\s*")


# ── Rich text ──────────────────────────────────────────────────────────────


def _rich_plain(rich: list[dict]) -> str:
    return "".join(r.get("plain_text", "") for r in rich or []).strip()


def _rich_bold_lead(rich: list[dict]) -> tuple[str, str]:
    """Split a rich-text run into (bold lead, remainder).

    The lead is the maximal run of bold segments at the start of the text; the
    hub pages write every principle as ``**Title.** Body...`` so the lead is
    the title. Returns ("", full text) when the text does not start bold.
    """
    rich = rich or []
    lead: list[str] = []
    i = 0
    while i < len(rich):
        r = rich[i]
        text = r.get("plain_text", "")
        if r.get("annotations", {}).get("bold") or (lead and not text.strip()):
            lead.append(text)
            i += 1
        else:
            break
    if not lead:
        return "", _rich_plain(rich)
    title = _TRAILING_PUNCT.sub("", "".join(lead).strip()).strip()
    body = _rich_plain(rich[i:])
    return title, body


def _rich_links(rich: list[dict]) -> list[dict]:
    return [
        {"label": r.get("plain_text", "").strip(), "url": r["href"]}
        for r in rich or []
        if r.get("href") and r.get("plain_text", "").strip()
    ]


def _rich_is_struck(rich: list[dict]) -> bool:
    texty = [r for r in rich or [] if r.get("plain_text", "").strip()]
    return bool(texty) and all(
        r.get("annotations", {}).get("strikethrough") for r in texty
    )


def _strip_quotes(text: str) -> str:
    text = text.strip()
    for pair in (('"', '"'), ("“", "”"), ("'", "'")):
        if text.startswith(pair[0]) and text.endswith(pair[1]) and len(text) > 1:
            text = text[1:-1].strip()
    return text


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


# ── Block helpers ──────────────────────────────────────────────────────────


def _block_rich(block: dict) -> list[dict]:
    body = block.get(block.get("type"), {}) or {}
    return body.get("rich_text", []) or []


def _table_rows(block: dict) -> list[list[list[dict]]]:
    """Rows of a table block as lists of cells (each cell a rich-text list)."""
    rows = []
    for child in block.get("children", []) or []:
        if child.get("type") == "table_row":
            rows.append(child["table_row"].get("cells", []))
    return rows


def _table_records(block: dict) -> list[dict]:
    """A table with a header row → list of {header: rich_text} dicts."""
    rows = _table_rows(block)
    if not rows:
        return []
    has_header = block.get("table", {}).get("has_column_header", True)
    if has_header and len(rows) > 1:
        headers = [_rich_plain(c) or f"col{i}" for i, c in enumerate(rows[0])]
        body = rows[1:]
    else:
        headers = [f"col{i}" for i in range(len(rows[0]))]
        body = rows
    records = []
    for row in body:
        rec = {}
        for i, cell in enumerate(row):
            rec[headers[i] if i < len(headers) else f"col{i}"] = cell
        records.append(rec)
    return records


def _is_placeholder_row(rec: dict) -> bool:
    return all(_rich_plain(v) in ("", "—", "-") for v in rec.values())


# ── Section readers ────────────────────────────────────────────────────────


def _read_principles(blocks: list[dict]) -> list[dict]:
    out = []
    for b in blocks:
        t = b.get("type")
        if t in ("paragraph", "bulleted_list_item", "numbered_list_item", "callout"):
            rich = _block_rich(b)
            if _rich_is_struck(rich):
                continue
            title, body = _rich_bold_lead(rich)
            if title:
                out.append({"title": title, "body": body})
            elif t in ("bulleted_list_item", "numbered_list_item") and body:
                # Plain rule lists (Crafting: "Principles:" + bullets).
                out.append({"title": body, "body": _children_text(b)})
        elif t in ("heading_1", "heading_2", "heading_3") and b.get(t, {}).get(
            "is_toggleable"
        ):
            # Toggle headings (Video Games rules): heading = title, children = body.
            title = _LEADING_NUMBER.sub("", _rich_plain(_block_rich(b)))
            out.append({"title": title, "body": _children_text(b)})
    return out


def _children_text(block: dict) -> str:
    parts = []
    for c in block.get("children", []) or []:
        if c.get("type") in (
            "paragraph",
            "bulleted_list_item",
            "numbered_list_item",
            "quote",
            "to_do",
        ):
            text = _rich_plain(_block_rich(c))
            if text:
                parts.append(text)
    return " ".join(parts)


def _read_liked(blocks: list[dict]) -> list[dict]:
    out = []
    for b in blocks:
        t = b.get("type")
        if t == "table":
            for rec in _table_records(b):
                if _is_placeholder_row(rec):
                    continue
                keys = list(rec.keys())
                name = _rich_plain(rec[keys[0]])
                if not name:
                    continue
                tags: list[str] = []
                notes = []
                for k in keys[1:]:
                    val = _rich_plain(rec[k])
                    if k.lower() in ("tags", "genre", "genres"):
                        tags = [
                            x.strip()
                            for x in val.split(",")
                            if x.strip() and x.strip() != "—"
                        ]
                    elif val and val != "—":
                        notes.append(
                            val if k.startswith("col") or k == "Note" else f"{k}: {val}"
                        )
                out.append({"name": name, "note": "; ".join(notes), "tags": tags})
        elif t in ("bulleted_list_item", "numbered_list_item", "paragraph"):
            rich = _block_rich(b)
            if _rich_is_struck(rich):
                continue
            title, body = _rich_bold_lead(rich)
            text = _rich_plain(rich)
            if not text or text.endswith(":"):
                continue
            if title:
                out.append(
                    {"name": title, "note": body.lstrip("—–- ").strip(), "tags": []}
                )
            elif t != "paragraph":
                # "Show · Show · Show" one-liners (anime classics) and plain bullets.
                for name in [n.strip() for n in text.split(" · ")]:
                    if name:
                        out.append(
                            {"name": name, "note": _children_text(b), "tags": []}
                        )
            else:
                # Plain prose paragraphs inside a liked section are commentary; keep the
                # "A · B · C" catalogue form only.
                if " · " in text:
                    for name in [n.strip() for n in text.split(" · ")]:
                        if name:
                            out.append({"name": name, "note": "", "tags": []})
    return out


def _read_ruled_out(blocks: list[dict]) -> list[dict]:
    out = []
    for b in blocks:
        t = b.get("type")
        if t == "table":
            for rec in _table_records(b):
                if _is_placeholder_row(rec):
                    continue
                vals = [_rich_plain(v) for v in rec.values()]
                if vals and vals[0]:
                    out.append(
                        {"name": vals[0], "why": "; ".join(v for v in vals[1:] if v)}
                    )
        elif t in ("bulleted_list_item", "numbered_list_item", "paragraph"):
            rich = _block_rich(b)
            text = _rich_plain(rich)
            if (
                not text
                or text.lower().startswith("nothing recorded")
                or text.startswith("(")
            ):
                continue
            title, body = _rich_bold_lead(rich)
            if title:
                out.append({"name": title, "why": body.lstrip("—–- ").strip()})
            else:
                parts = _SPLIT_DASH.split(text, maxsplit=1)
                out.append(
                    {
                        "name": parts[0].strip(),
                        "why": parts[1].strip() if len(parts) > 1 else "",
                    }
                )
    return out


def _read_quotes(blocks: list[dict]) -> list[dict]:
    out = []
    for b in blocks:
        if b.get("type") not in ("paragraph", "quote", "bulleted_list_item"):
            continue
        rich = _block_rich(b)
        subject, body = _rich_bold_lead(rich)
        text = _strip_quotes(body.lstrip("—–- ").strip())
        if not text:
            continue
        if subject:
            out.append({"subject": subject, "text": text})
        elif b.get("type") == "quote":
            out.append({"subject": "", "text": text})
    return out


def _read_gaps(blocks: list[dict]) -> list[dict]:
    out = []
    for b in blocks:
        t = b.get("type")
        if t == "to_do":
            text = _rich_plain(_block_rich(b))
            if text:
                done = bool(b["to_do"].get("checked")) or _rich_is_struck(
                    _block_rich(b)
                )
                out.append({"text": text, "done": done})
        elif t in ("bulleted_list_item", "numbered_list_item"):
            text = _rich_plain(_block_rich(b))
            if text:
                out.append({"text": text, "done": _rich_is_struck(_block_rich(b))})
        elif t == "paragraph":
            rich = _block_rich(b)
            title, body = _rich_bold_lead(rich)
            if title and body:
                out.append({"text": f"{title}. {body}", "done": _rich_is_struck(rich)})
    return out


def _read_queue(blocks: list[dict]) -> list[dict]:
    out = []
    for b in blocks:
        t = b.get("type")
        if t == "table":
            for rec in _table_records(b):
                if _is_placeholder_row(rec):
                    continue
                vals = [_rich_plain(v) for v in rec.values()]
                if vals and vals[0]:
                    out.append(
                        {"name": vals[0], "note": "; ".join(v for v in vals[1:] if v)}
                    )
        elif t in ("bulleted_list_item", "numbered_list_item", "to_do"):
            rich = _block_rich(b)
            if _rich_is_struck(rich) or (t == "to_do" and b["to_do"].get("checked")):
                continue
            title, body = _rich_bold_lead(rich)
            text = _rich_plain(rich)
            if not text or text.startswith("("):
                continue
            if title:
                out.append({"name": title, "note": body.lstrip("—–- ").strip()})
            else:
                parts = _SPLIT_DASH.split(text, maxsplit=1)
                note = parts[1].strip() if len(parts) > 1 else _children_text(b)
                out.append({"name": parts[0].strip(), "note": note})
    return out


_READERS = {
    "principles": _read_principles,
    "liked": _read_liked,
    "ruled_out": _read_ruled_out,
    "quotes": _read_quotes,
    "gaps": _read_gaps,
    "queue": _read_queue,
}


def classify_heading(text: str) -> str:
    """Map a heading to a section kind ("principles" when nothing else matches)."""
    clean = _LEADING_NUMBER.sub("", text.strip())
    for kind, rx in _SECTION_RULES:
        if rx.search(clean):
            return kind
    return "principles"


# ── Page → area ────────────────────────────────────────────────────────────


def _sections(blocks: list[dict]) -> Iterator[tuple[str, str, list[dict]]]:
    """Yield (kind, heading, blocks) for each heading-delimited run of blocks.

    Toggle headings keep their children with them (they are principles in their
    own right) and do not start a new section. The run before the first heading
    is yielded as ("preamble", "", blocks).
    """
    kind, heading, run = "preamble", "", []
    for b in blocks:
        t = b.get("type")
        if t in ("heading_1", "heading_2", "heading_3") and not b.get(t, {}).get(
            "is_toggleable"
        ):
            yield kind, heading, run
            heading = _rich_plain(_block_rich(b))
            kind, run = classify_heading(heading), []
        else:
            run.append(b)
    yield kind, heading, run


def _preamble_summary(blocks: list[dict]) -> str:
    for b in blocks:
        if b.get("type") in ("paragraph", "quote"):
            text = _rich_plain(_block_rich(b))
            if text and not text.endswith(":"):
                return text
    for b in blocks:
        if b.get("type") == "callout":
            text = _rich_plain(_block_rich(b))
            if text:
                return text
    return ""


def _status(blocks: list[dict], principles: int) -> str:
    for b in blocks:
        if b.get("type") == "callout":
            text = _rich_plain(_block_rich(b)).lower()
            if "scaffold, not a hub" in text:
                return "scaffold"
            if "hub, not a scaffold" in text:
                return "hub"
    return "hub" if principles >= 3 else "stub"


def _collect_links(blocks: list[dict]) -> list[dict]:
    seen, out = set(), []
    for b in _walk(blocks):
        for link in _rich_links(_block_rich(b)):
            if link["url"] in seen:
                continue
            seen.add(link["url"])
            out.append(link)
    return out


def _walk(blocks: list[dict]) -> Iterator[dict]:
    for b in blocks:
        yield b
        yield from _walk(b.get("children", []) or [])


def transform_taste_page(
    title: str, icon: str, url: str, group: str, blocks: list[dict]
) -> dict:
    """Turn one area page's block tree into an area record."""
    area: dict[str, Any] = {
        "key": slugify(title),
        "name": title,
        "icon": icon or "",
        "group": group,
        "notion_url": url,
        "summary": "",
        "principles": [],
        "liked": [],
        "ruled_out": [],
        "quotes": [],
        "queue": [],
        "gaps": [],
        "links": [],
    }
    for kind, _heading, run in _sections(blocks):
        if kind == "preamble":
            area["summary"] = _preamble_summary(run)
            area["principles"].extend(_read_principles(run))
            continue
        if kind == "skip":
            continue
        area[kind].extend(_READERS[kind](run))
    # Dedupe liked/ruled out by name, keeping the first mention.
    for field in ("liked", "ruled_out", "queue"):
        seen, kept = set(), []
        for item in area[field]:
            k = item["name"].lower()
            if k in seen:
                continue
            seen.add(k)
            kept.append(item)
        area[field] = kept
    area["status"] = _status(blocks, len(area["principles"]))
    area["links"] = _collect_links(blocks)
    area["hidden"] = area["key"] in HIDDEN_AREAS
    return area


def parse_root_page(blocks: list[dict]) -> list[tuple[str, str, str]]:
    """Read the Life Dashboard root → [(child page id, title, group)] in page order."""
    group, out = "", []
    for b in blocks:
        t = b.get("type")
        if t in ("heading_1", "heading_2", "heading_3"):
            raw = _rich_plain(_block_rich(b)).strip().lower()
            group = GROUP_ALIASES.get(raw, raw)
        elif t == "child_page":
            out.append((b["id"], b["child_page"].get("title", ""), group))
    return out


# ── Notion API ─────────────────────────────────────────────────────────────


def _notion_headers() -> dict:
    token = os.environ.get("NOTION_TOKEN")
    if not token:
        logging.error("Missing env var: NOTION_TOKEN")
        raise ValueError("Missing Notion env var: NOTION_TOKEN")
    return {"Authorization": f"Bearer {token}", "Notion-Version": NOTION_VERSION}


def fetch_block_children(
    block_id: str, depth: int = 0, max_depth: int = 4
) -> list[dict]:
    """All children of a block, recursively attaching ``children`` to nested blocks."""
    blocks: list[dict] = []
    cursor = None
    while True:
        params = {"page_size": 100}
        if cursor:
            params["start_cursor"] = cursor
        resp = requests.get(
            f"{NOTION_API_ROOT}/blocks/{block_id}/children",
            headers=_notion_headers(),
            params=params,
            timeout=30,
        )
        resp.raise_for_status()
        payload = resp.json()
        blocks.extend(payload.get("results", []))
        if not payload.get("has_more"):
            break
        cursor = payload.get("next_cursor")
    if depth < max_depth:
        for b in blocks:
            if b.get("has_children") and b.get("type") not in (
                "child_page",
                "child_database",
            ):
                b["children"] = fetch_block_children(b["id"], depth + 1, max_depth)
    return blocks


def fetch_page(page_id: str) -> dict:
    resp = requests.get(
        f"{NOTION_API_ROOT}/pages/{page_id}", headers=_notion_headers(), timeout=30
    )
    resp.raise_for_status()
    return resp.json()


def _page_icon(page: dict) -> str:
    icon = page.get("icon") or {}
    return icon.get("emoji", "") if icon.get("type") == "emoji" else ""


def fetch_taste_areas(root_page_id: str | None = None) -> dict:
    root_page_id = root_page_id or os.environ.get("NOTION_TASTE_ROOT_PAGE_ID")
    if not root_page_id:
        logging.error("Missing env var: NOTION_TASTE_ROOT_PAGE_ID")
        raise ValueError("Missing Notion env var: NOTION_TASTE_ROOT_PAGE_ID")
    root_blocks = fetch_block_children(root_page_id, max_depth=0)
    areas, groups = [], []
    for page_id, title, group in parse_root_page(root_blocks):
        page = fetch_page(page_id)
        blocks = fetch_block_children(page_id)
        area = transform_taste_page(
            title, _page_icon(page), page.get("url", ""), group, blocks
        )
        areas.append(area)
        if group and group not in groups:
            groups.append(group)
        logging.info(
            f"taste: {title}: {len(area['principles'])} principles, "
            f"{len(area['liked'])} liked, {len(area['ruled_out'])} ruled out"
        )
    return {"areas": areas, "groups": groups}


HAND_MAINTAINED_FIELDS = ("principles",)


def _load_existing() -> dict:
    path = os.path.join(config.OUTPUT_DATA_DIR, f"{TASTE_OUTPUT_NAME}.json")
    if not os.path.exists(path):
        return {}
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def keep_hand_maintained(fresh: dict, existing: dict) -> dict:
    """Copy hand-maintained fields from the existing file onto freshly fetched areas.

    Areas are matched by ``key``. An area with no existing counterpart keeps
    whatever Notion produced, so a new hub still arrives with a first draft.
    """
    by_key = {a.get("key"): a for a in existing.get("areas", [])}
    for area in fresh.get("areas", []):
        old = by_key.get(area.get("key"))
        if not old:
            continue
        for field in HAND_MAINTAINED_FIELDS:
            if field in old:
                area[field] = old[field]
    return fresh


AUTHORSHIPS = ("rees", "claude")
DEFAULT_AUTHORSHIP = "claude"  # fail toward "not his"


def _public_principle(p: dict) -> dict:
    authorship = p.get("authorship")
    return {
        "title": p.get("title", ""),
        "body": p.get("body", ""),
        "authorship": authorship if authorship in AUTHORSHIPS else DEFAULT_AUTHORSHIP,
    }


def _public_liked(item: dict) -> dict:
    return {
        "name": item.get("name", ""),
        "note": item.get("note", ""),
        "tags": list(item.get("tags", [])),
    }


def project_public(data: dict) -> dict:
    """The only shape that is saved: fields the site renders, no hidden areas.

    Drops notion_url, summary, ruled_out, quotes, queue, gaps, links, status,
    and every area in HIDDEN_AREAS (or flagged hidden). Groups that end up with
    no visible area are dropped too.
    """
    areas = []
    for a in data.get("areas", []):
        if a.get("hidden") or a.get("key") in HIDDEN_AREAS:
            continue
        areas.append(
            {
                "key": a.get("key", ""),
                "name": a.get("name", ""),
                "icon": a.get("icon", ""),
                "group": a.get("group", ""),
                "hidden": False,  # pages/menu filter on `hidden: false`
                "principles": [_public_principle(p) for p in a.get("principles", [])],
                "liked": [_public_liked(i) for i in a.get("liked", [])],
            }
        )
    used = {a["group"] for a in areas}
    out = {
        "areas": areas,
        "groups": [g for g in data.get("groups", []) if g in used],
    }
    if data.get("last_updated"):
        out["last_updated"] = data["last_updated"]
    return out


def get_taste_data(_source_name: str | None = None) -> None:
    """Pull every Life Dashboard area page from Notion → ``_data/taste.json``."""
    fresh = keep_hand_maintained(fetch_taste_areas(), _load_existing())
    io.save_formatted_data(TASTE_OUTPUT_NAME, project_public(fresh))
