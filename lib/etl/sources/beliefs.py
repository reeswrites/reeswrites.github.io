"""Beliefs register (Notion) → ``_data/beliefs.json``, the Beliefs page data.

The single source of truth is Rees's Notion "Beliefs register" data source
(``collection://4293f93c-a2bc-81c2-96d3-000b6130c322``; it replaced the old
Positions database, which no longer exists). Read only. The export is the
connector's query result saved by hand to the gitignored
``input/beliefs-register-YYYY-MM-DD.json``: either a bare list of rows or
``{"results": [rows]}``, each row keyed by Notion property name as the Notion
connector returns it (``Claim``, ``Status``, ``Kind``, ``Quote``, ``Public``
as ``"__YES__"``/``"__NO__"``, ``date:Date stated:start``, relations such as
``Supersedes`` as JSON-encoded lists of page URLs, ``url``).

Rules (decided by Rees, Dec 1):

* A row is **shown** only if ``Public`` is checked AND Status is Held or Open
  question. Dropped and Pending never leave this module, not even as history.
* **Revised** rows (Public too) appear only as history under the belief that
  replaced them, found through ``Supersedes`` / ``Superseded by``. Chains are
  followed (A revised → B revised → C held lists B then A under C, newest
  first). A Revised row whose replacement is not shown (private, Dropped,
  Pending, or itself an orphan) has nowhere to hang and is dropped; the run
  logs it.
* Kind = Taste → its own ``taste`` list; Status = Open question → ``open``;
  everything else shown → ``held``.
* **Quote is Rees's words; Claim is a label.** They stay in separate fields
  and are never merged. ``label_is_quote`` is set when the Quote says the same
  thing as the Claim word for word (the 2024 list), so the page can show his
  words once instead of twice. Quote is kept verbatim apart from Notion
  formatting: ``<br />`` becomes a line break, mentions and links become their
  text, markdown escapes are undone, and the "16. " list numbering the 2024
  page carried is dropped (numbering, not words).

Public projection only: an opaque id (a hash, not the page id), label, quote,
``label_is_quote``, date stated, confidence (Low/Medium/High; "Unstated" is
omitted) and a source link only when it is a public http(s) URL that is not a
Notion URL and not the Beliefs page itself. Shown rows (not their history)
also carry ``areas``, the register's ``Area`` multi-select in register order,
which the Beliefs page filters on (``[]`` when unset). No Notion URL, page id,
Notes, Moved by, Authorship or Concepts reach the output.
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
from typing import Any

from .. import intake, io

INPUT_NAME = "beliefs-register"
OUTPUT_NAME = "beliefs"

SHOWN_STATUSES = {"Held", "Open question"}
HISTORY_STATUS = "Revised"
SHOWN_CONFIDENCE = {"Low", "Medium", "High"}
SELF_PAGE = "/about-beliefs"

_NOTION_ID_RE = re.compile(r"([0-9a-f]{32})(?:[?#].*)?$", re.I)
_MENTION_RE = re.compile(r"<mention[^>]*>(.*?)</mention>", re.S)
_MD_LINK_RE = re.compile(r"\[([^\]]*)\]\([^)]*\)")
_TAG_RE = re.compile(r"<[^>]+>")
_MD_ESCAPE_RE = re.compile(r"\\([\\`*_{}\[\]()#+\-.!|~>])")
_LIST_NUMBER_RE = re.compile(r"^\d+\.\s+")


# ── Field readers ───────────────────────────────────────────────────────────


def page_key(url: str | None) -> str | None:
    """Normalise a Notion page URL (any host/path form) to its 32-hex page id."""
    if not url:
        return None
    m = _NOTION_ID_RE.search(url.replace("-", ""))
    return m.group(1).lower() if m else None


def opaque_id(key: str) -> str:
    """A stable public id that does not reveal the Notion page id."""
    return "b" + hashlib.sha256(key.encode()).hexdigest()[:10]


def relation(row: dict, name: str) -> list[str]:
    """A relation column as a list of page keys (connector gives a JSON string)."""
    raw = row.get(name)
    if not raw:
        return []
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except ValueError:
            raw = [raw]
    return [k for k in (page_key(u) for u in raw) if k]


def multi_select(row: dict, name: str) -> list[str]:
    """A multi-select column as a list of option names (connector gives a JSON string)."""
    raw = row.get(name)
    if not raw:
        return []
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except ValueError:
            raw = [raw]
    out: list[str] = []
    for value in raw if isinstance(raw, list) else [raw]:
        value = str(value).strip()
        if value and value not in out:
            out.append(value)
    return out


def is_public(row: dict) -> bool:
    return row.get("Public") in ("__YES__", True, "Yes", "true")


def clean_text(text: str | None) -> str:
    """Notion rich text → plain text, keeping line breaks. Words are untouched."""
    if not text:
        return ""
    text = re.sub(r"<br\s*/?>", "\n", text)
    text = _MENTION_RE.sub(r"\1", text)
    text = _MD_LINK_RE.sub(r"\1", text)
    text = _TAG_RE.sub("", text)
    text = _MD_ESCAPE_RE.sub(r"\1", text)
    lines = [line.strip() for line in text.split("\n")]
    return "\n".join(line for line in lines if line)


def clean_quote(text: str | None) -> str | None:
    """His verbatim words, minus the 2024 list's "16. " numbering."""
    text = clean_text(text)
    if not text:
        return None
    return "\n".join(_LIST_NUMBER_RE.sub("", line) for line in text.split("\n"))


def _same_words(a: str, b: str) -> bool:
    norm = lambda s: re.sub(r"\s+", " ", s).strip().rstrip(".").strip().lower()  # noqa: E731
    return norm(a) == norm(b)


def safe_link(url: str | None) -> str | None:
    """Keep a link only if it is public http(s), not Notion, not this page."""
    url = (url or "").strip()
    low = url.lower()
    if not (low.startswith("http://") or low.startswith("https://")):
        return None
    if "notion." in low:
        return None
    if low.rstrip("/").endswith(SELF_PAGE):
        return None
    return url


def date_stated(row: dict) -> str | None:
    value = row.get("date:Date stated:start") or None
    return value[:10] if value else None


def project(row: dict) -> dict:
    """One register row → its public fields (no history yet)."""
    label = clean_text(row.get("Claim")) or None
    quote = clean_quote(row.get("Quote"))
    first_line = quote.split("\n")[0] if quote else ""
    confidence = row.get("Confidence")
    return {
        "id": opaque_id(page_key(row.get("url")) or label or ""),
        "label": label,
        "quote": quote,
        "label_is_quote": bool(label and quote and _same_words(label, first_line)),
        "date": date_stated(row),
        "confidence": confidence.lower() if confidence in SHOWN_CONFIDENCE else None,
        "source": safe_link(row.get("Source link")),
    }


# ── Transform ───────────────────────────────────────────────────────────────


def _rows(raw: Any) -> list[dict]:
    if isinstance(raw, str):
        raw = json.loads(raw)
    if isinstance(raw, dict):
        raw = raw.get("results", [])
    return list(raw)


def _sort_key(item: dict) -> tuple:
    """2024 list first in its own order, then newest stated first, undated last."""
    return (
        item["_list_no"] is None,
        item["_list_no"] or 0,
        item["date"] is None,
        _neg_date(item["date"]),
        item["label"] or "",
    )


def _neg_date(d: str | None) -> str:
    # Descending date via character complement, so it sorts inside one tuple.
    return "".join(chr(0x7F - ord(c)) for c in (d or ""))


def transform_beliefs(raw: Any) -> dict:
    rows = _rows(raw)
    by_key: dict[str, dict] = {}
    for row in rows:
        key = page_key(row.get("url"))
        if key:
            by_key[key] = row

    public = {k: r for k, r in by_key.items() if is_public(r)}
    shown = {k: r for k, r in public.items() if r.get("Status") in SHOWN_STATUSES}
    revised = {k: r for k, r in public.items() if r.get("Status") == HISTORY_STATUS}

    # predecessors[k] = rows that k replaced, from either side of the relation.
    predecessors: dict[str, set[str]] = {
        k: set(relation(r, "Supersedes")) for k, r in by_key.items()
    }
    for k, r in by_key.items():
        for newer in relation(r, "Superseded by"):
            predecessors.setdefault(newer, set()).add(k)

    attached: set[str] = set()

    def history_of(head: str) -> list[dict]:
        """Walk back from a shown belief through public Revised rows only."""
        out: list[tuple[int, str]] = []
        seen = {head}
        frontier = [head]
        depth = 0
        while frontier:
            depth += 1
            nxt = []
            for k in frontier:
                for old in sorted(predecessors.get(k, ())):
                    if old in seen or old not in revised:
                        continue  # private/Dropped/Pending links end the chain
                    seen.add(old)
                    out.append((depth, old))
                    nxt.append(old)
            frontier = nxt
        out.sort(key=lambda t: (t[0], _neg_date(date_stated(revised[t[1]]))))
        attached.update(k for _, k in out)
        return [project(revised[k]) for _, k in out]

    sections: dict[str, list[dict]] = {"held": [], "taste": [], "open": []}
    for key, row in shown.items():
        item = project(row)
        item["areas"] = multi_select(row, "Area")
        item["history"] = history_of(key)
        m = _LIST_NUMBER_RE.match(clean_text(row.get("Quote")))
        item["_list_no"] = int(m.group(0).strip().rstrip(".")) if m else None
        if row.get("Status") == "Open question":
            sections["open"].append(item)
        elif row.get("Kind") == "Taste":
            sections["taste"].append(item)
        else:
            sections["held"].append(item)

    for items in sections.values():
        items.sort(key=_sort_key)
        for item in items:
            del item["_list_no"]

    orphans = sorted(
        (clean_text(revised[k].get("Claim")) for k in revised.keys() - attached)
    )
    for label in orphans:
        logging.warning(
            "beliefs: Revised row has no shown replacement, dropped: %s", label
        )
    no_area = sum(1 for items in sections.values() for i in items if not i["areas"])
    if no_area:
        logging.info("beliefs: %d shown rows have no Area", no_area)
    logging.info(
        "beliefs: %d rows, %d public; shown held=%d taste=%d open=%d; "
        "history=%d; orphans=%d",
        len(rows),
        len(public),
        len(sections["held"]),
        len(sections["taste"]),
        len(sections["open"]),
        len(attached),
        len(orphans),
    )
    return sections


def get_beliefs_data() -> None:
    # intake.load_latest splits the name on "-", which a hyphenated source
    # name breaks; list_dated_exports matches the exact prefix instead.
    exports = sorted(intake.list_dated_exports(INPUT_NAME, ".json"))
    if not exports:
        raise FileNotFoundError(f"No input/{INPUT_NAME}-YYYY-MM-DD.json export")
    raw = intake.get_data_from_file(exports[-1])
    io.save_formatted_data(OUTPUT_NAME, transform_beliefs(raw))
