"""Tests for the Notion taste-hub parser (lib/etl/sources/taste.py)."""

from __future__ import annotations

import json
import os

import lib.etl.sources.taste as taste
from lib.etl.sources import SOURCE_MAP

from .conftest import _FakeResponse, load_output

# ── Block builders ─────────────────────────────────────────────────────────


def rt(text, bold=False, italic=False, strike=False, href=None):
    return {
        "type": "text",
        "plain_text": text,
        "href": href,
        "annotations": {"bold": bold, "italic": italic, "strikethrough": strike},
    }


def block(kind, rich, **extra):
    body = {"rich_text": rich}
    body.update(extra.pop("body", {}))
    b = {"type": kind, kind: body, "id": f"id-{kind}-{len(rich)}"}
    b.update(extra)
    return b


def heading(text, level=2, toggle=False):
    kind = f"heading_{level}"
    return {
        "type": kind,
        kind: {"rich_text": [rt(text)], "is_toggleable": toggle},
        "id": text,
    }


def para(*rich):
    return block("paragraph", list(rich))


def bullet(*rich, children=None):
    b = block("bulleted_list_item", list(rich))
    if children:
        b["children"] = children
        b["has_children"] = True
    return b


def todo(text, checked=False):
    return block("to_do", [rt(text)], body={"checked": checked})


def table(header, rows, has_header=True):
    cells = [header] + rows
    return {
        "type": "table",
        "table": {"has_column_header": has_header},
        "id": "tbl",
        "children": [
            {"type": "table_row", "table_row": {"cells": [[rt(c)] for c in row]}}
            for row in cells
        ],
    }


def callout(text):
    return block("callout", [rt(text)])


# ── Rich text helpers ──────────────────────────────────────────────────────


def test_bold_lead_splits_title_and_body():
    title, body = taste._rich_bold_lead(
        [rt("Form first. ", bold=True), rt("Plot second.")]
    )
    assert title == "Form first"
    assert body == "Plot second."


def test_bold_lead_absent_returns_full_text():
    assert taste._rich_bold_lead([rt("just prose")]) == ("", "just prose")


def test_classify_heading():
    assert taste.classify_heading("The taste, consolidated") == "principles"
    assert taste.classify_heading("## Already liked".strip("# ")) == "liked"
    assert taste.classify_heading("Ruled out") == "ruled_out"
    assert taste.classify_heading("Hard no") == "ruled_out"
    assert taste.classify_heading("In their own words") == "quotes"
    assert taste.classify_heading("Gaps to fill") == "gaps"
    assert taste.classify_heading("13. Gaps to fill") == "gaps"
    assert taste.classify_heading("Next") == "gaps"
    assert taste.classify_heading("Queued up — with links") == "queue"
    assert taste.classify_heading("Log") == "skip"
    assert taste.classify_heading("DC field tests") == "skip"


# ── transform_taste_page ───────────────────────────────────────────────────


def _film_page():
    return [
        callout("Hub, not a scaffold. AI-generated."),
        heading("Where this starts"),
        para(
            rt("Form first. Plot second.", bold=True),
            rt(" Narrative is a means to an end."),
        ),
        para(
            rt("The scale runs high.", bold=True),
            rt(" 4.5 and 5 are the real endorsements."),
        ),
        para(rt("A plain paragraph with no bold lead is commentary, not a principle.")),
        heading("Already liked"),
        table(
            ["Show", "Tags"],
            [["Death Parade", "Psychological"], ["Erased", "Mystery, Thriller"]],
        ),
        para(rt("Seven Deadly Sins · Naruto · Death Note")),
        heading("In their own words"),
        para(
            rt("Parasite (5)", bold=True),
            rt(" — "),
            rt('"the vertical staging."', italic=True),
        ),
        heading("Ruled out"),
        table(
            ["Thing", "Why"],
            [["Poor Things", "Beautiful, but the themes did not interest you."]],
        ),
        bullet(rt("SubwayTakes — premise-first, format is the joke")),
        heading("Log"),
        table(["Date", "Film"], [["—", "—"]]),
        heading("Gaps to fill"),
        todo("Write up the eight."),
        todo("Export the watchlist.", checked=True),
        para(
            rt("See "),
            rt(
                "Cinema as Poetry",
                href="https://reeswrites.com/posts/cinema-as-poetry/",
            ),
        ),
    ]


def test_transform_reads_every_section():
    area = taste.transform_taste_page(
        "Film", "🎬", "https://notion/film", "media", _film_page()
    )

    assert area["key"] == "film"
    assert area["group"] == "media"
    assert area["hidden"] is False
    assert area["status"] == "hub"
    assert area["summary"] == "Hub, not a scaffold. AI-generated."

    assert area["principles"] == [
        {"title": "Form first. Plot second", "body": "Narrative is a means to an end."},
        {
            "title": "The scale runs high",
            "body": "4.5 and 5 are the real endorsements.",
        },
    ]

    names = [x["name"] for x in area["liked"]]
    assert names == [
        "Death Parade",
        "Erased",
        "Seven Deadly Sins",
        "Naruto",
        "Death Note",
    ]
    assert area["liked"][1]["tags"] == ["Mystery", "Thriller"]

    assert area["quotes"] == [
        {"subject": "Parasite (5)", "text": "the vertical staging."}
    ]

    assert area["ruled_out"] == [
        {
            "name": "Poor Things",
            "why": "Beautiful, but the themes did not interest you.",
        },
        {"name": "SubwayTakes", "why": "premise-first, format is the joke"},
    ]

    assert area["gaps"] == [
        {"text": "Write up the eight.", "done": False},
        {"text": "Export the watchlist.", "done": True},
    ]
    assert area["links"] == [
        {
            "label": "Cinema as Poetry",
            "url": "https://reeswrites.com/posts/cinema-as-poetry/",
        }
    ]


def test_placeholder_log_rows_are_skipped_even_in_liked_sections():
    blocks = [
        heading("Inventory"),
        table(["Wine", "Type"], [["—", "—"], ["Aveleda Fonte", "White"]]),
    ]
    area = taste.transform_taste_page("Wine", "🍷", "", "food & drinks", blocks)
    assert area["liked"] == [
        {"name": "Aveleda Fonte", "note": "Type: White", "tags": []}
    ]


def test_toggle_headings_become_principles():
    blocks = [
        heading("The rules"),
        {
            "type": "heading_3",
            "heading_3": {
                "rich_text": [rt("1. Something has to compound")],
                "is_toggleable": True,
            },
            "id": "t1",
            "children": [para(rt("A curve that goes up and does not come back down."))],
        },
    ]
    area = taste.transform_taste_page("Video Games", "🎮", "", "playing", blocks)
    assert area["principles"] == [
        {
            "title": "Something has to compound",
            "body": "A curve that goes up and does not come back down.",
        }
    ]


def test_scaffold_status_and_plain_bullet_principles():
    blocks = [
        callout("Scaffold, not a hub. AI-generated."),
        para(rt("Principles:")),
        bullet(rt("Functional and/or giftable things")),
    ]
    area = taste.transform_taste_page("Crafting", "🪡", "", "playing", blocks)
    assert area["hidden"] is True
    assert area["status"] == "scaffold"
    assert area["summary"] == "Scaffold, not a hub. AI-generated."
    assert area["principles"] == [
        {"title": "Functional and/or giftable things", "body": ""}
    ]


def test_struck_items_are_dropped_from_liked_and_done_in_gaps():
    blocks = [
        heading("Keep buying"),
        bullet(rt("Old snack", strike=True)),
        bullet(rt("Moonions", bold=True), rt(" — onion-ring corn puffs")),
        heading("Gaps"),
        bullet(rt("Resolve the contradiction.", strike=True)),
    ]
    area = taste.transform_taste_page("Snacks", "🍿", "", "food & drinks", blocks)
    assert area["liked"] == [
        {"name": "Moonions", "note": "onion-ring corn puffs", "tags": []}
    ]
    assert area["gaps"] == [{"text": "Resolve the contradiction.", "done": True}]


def test_queue_reads_bullets_and_unchecked_todos():
    blocks = [
        heading("Buy next"),
        bullet(
            rt("Super Auto Pets", bold=True), rt(" — free, arrange a team and watch")
        ),
        todo("Beau Miles — A Mile an Hour"),
        todo("Already watched", checked=True),
    ]
    area = taste.transform_taste_page("Video Games", "🎮", "", "playing", blocks)
    assert area["queue"] == [
        {"name": "Super Auto Pets", "note": "free, arrange a team and watch"},
        {"name": "Beau Miles", "note": "A Mile an Hour"},
    ]


def test_parse_root_page_groups_children_by_heading():
    blocks = [
        heading("Areas of Intention", level=1),
        heading("Food / Drinks"),
        {"type": "child_page", "id": "p1", "child_page": {"title": "Coffee"}},
        heading("Media"),
        {"type": "child_page", "id": "p2", "child_page": {"title": "Film"}},
        heading("Doing (Making/Playing)", level=3),
        {"type": "child_page", "id": "p3", "child_page": {"title": "Board Games"}},
    ]
    assert taste.parse_root_page(blocks) == [
        ("p1", "Coffee", "food & drinks"),
        ("p2", "Film", "media"),
        ("p3", "Board Games", "playing"),
    ]


# ── Fetch + save (network stubbed) ─────────────────────────────────────────


def test_get_taste_data_writes_output(dirs, monkeypatch):
    _inp, out = dirs
    monkeypatch.setenv("NOTION_TOKEN", "secret")
    monkeypatch.setenv("NOTION_TASTE_ROOT_PAGE_ID", "root")

    children = {
        "root": [
            heading("Media"),
            {"type": "child_page", "id": "film", "child_page": {"title": "Film"}},
        ],
        "film": [
            heading("Where this starts"),
            para(rt("Form first.", bold=True), rt(" Plot second.")),
            {
                "type": "toggle",
                "toggle": {"rich_text": [rt("more")]},
                "id": "tg",
                "has_children": True,
            },
        ],
        "tg": [para(rt("nested"))],
    }

    def fake_get(url, headers=None, params=None, timeout=None):
        assert headers["Authorization"] == "Bearer secret"
        if url.endswith("/pages/film"):
            return _FakeResponse(
                {"icon": {"type": "emoji", "emoji": "🎬"}, "url": "https://n/film"}
            )
        block_id = url.split("/blocks/")[1].split("/")[0]
        return _FakeResponse({"results": children[block_id], "has_more": False})

    monkeypatch.setattr(taste.requests, "get", fake_get)

    SOURCE_MAP["taste"]("taste")
    data = load_output(out, "taste")
    assert data["groups"] == ["media"]
    assert data["areas"][0]["name"] == "Film"
    assert data["areas"][0]["icon"] == "🎬"
    assert data["areas"][0]["principles"] == [
        {"title": "Form first", "body": "Plot second.", "authorship": "claude"}
    ]
    assert "last_updated" in data


def test_rerun_keeps_hand_maintained_principles(dirs, monkeypatch):
    """principles are edited by hand in _data/taste.json; a refresh keeps them."""
    _inp, out = dirs
    monkeypatch.setenv("NOTION_TOKEN", "secret")
    monkeypatch.setenv("NOTION_TASTE_ROOT_PAGE_ID", "root")

    existing = {
        "areas": [
            {
                "key": "film",
                "principles": [{"title": "My own words", "body": "kept"}],
                "liked": [{"name": "Stale", "note": "", "tags": []}],
            }
        ],
        "groups": ["media"],
    }
    with open(os.path.join(str(out), "taste.json"), "w", encoding="utf-8") as f:
        json.dump(existing, f)

    children = {
        "root": [
            heading("Media"),
            {"type": "child_page", "id": "film", "child_page": {"title": "Film"}},
            {"type": "child_page", "id": "tea", "child_page": {"title": "Tea"}},
        ],
        "film": [
            heading("Where this starts"),
            para(rt("Notion title.", bold=True), rt(" Notion body.")),
            heading("Already liked"),
            bullet(rt("Fresh", bold=True), rt(" — from notion")),
        ],
        "tea": [
            heading("Where this starts"),
            para(rt("New hub.", bold=True), rt(" First draft.")),
        ],
    }

    def fake_get(url, headers=None, params=None, timeout=None):
        if "/pages/" in url:
            return _FakeResponse({"icon": None, "url": ""})
        block_id = url.split("/blocks/")[1].split("/")[0]
        return _FakeResponse({"results": children[block_id], "has_more": False})

    monkeypatch.setattr(taste.requests, "get", fake_get)

    taste.get_taste_data("taste")
    data = load_output(out, "taste")
    film, tea = data["areas"]
    # Kept principles with no authorship fail toward "not his".
    assert film["principles"] == [
        {"title": "My own words", "body": "kept", "authorship": "claude"}
    ]
    assert film["liked"] == [{"name": "Fresh", "note": "from notion", "tags": []}]
    # A hub that is not in the file yet gets Notion's principles as a first draft.
    assert tea["principles"] == [
        {"title": "New hub", "body": "First draft.", "authorship": "claude"}
    ]


def test_rerun_keeps_hand_set_rees_authorship(dirs, monkeypatch):
    """A principle Rees marked authorship=rees stays rees across a refresh."""
    _inp, out = dirs
    monkeypatch.setenv("NOTION_TOKEN", "secret")
    monkeypatch.setenv("NOTION_TASTE_ROOT_PAGE_ID", "root")
    existing = {
        "areas": [
            {
                "key": "film",
                "principles": [{"title": "Mine", "body": "b", "authorship": "rees"}],
            }
        ]
    }
    with open(os.path.join(str(out), "taste.json"), "w", encoding="utf-8") as f:
        json.dump(existing, f)
    children = {
        "root": [
            heading("Media"),
            {"type": "child_page", "id": "film", "child_page": {"title": "Film"}},
        ],
        "film": [heading("Where this starts"), para(rt("X.", bold=True), rt(" y"))],
    }

    def fake_get(url, headers=None, params=None, timeout=None):
        if "/pages/" in url:
            return _FakeResponse({"icon": None, "url": ""})
        block_id = url.split("/blocks/")[1].split("/")[0]
        return _FakeResponse({"results": children[block_id], "has_more": False})

    monkeypatch.setattr(taste.requests, "get", fake_get)
    taste.get_taste_data("taste")
    film = load_output(out, "taste")["areas"][0]
    assert film["principles"] == [{"title": "Mine", "body": "b", "authorship": "rees"}]


def _full_data():
    film = taste.transform_taste_page(
        "Film", "🎬", "https://www.notion.so/film-123", "media", _film_page()
    )
    software = taste.transform_taste_page(
        "Software", "", "https://www.notion.so/sw", "work", _film_page()
    )
    return {"areas": [film, software], "groups": ["media", "work"], "last_updated": "2026-01-01"}


def test_project_public_drops_unpublished_fields_and_notion_urls():
    out = taste.project_public(_full_data())
    film = out["areas"][0]
    assert set(film) == {"key", "name", "icon", "group", "hidden", "principles", "liked"}
    for gone in ("notion_url", "summary", "ruled_out", "quotes", "queue", "gaps", "links", "status"):
        assert gone not in film
    assert film["liked"] and film["principles"]
    blob = json.dumps(out)
    assert "notion.so" not in blob and "notion.com" not in blob
    assert out["last_updated"] == "2026-01-01"


def test_project_public_drops_hidden_areas_and_empty_groups():
    out = taste.project_public(_full_data())
    assert [a["key"] for a in out["areas"]] == ["film"]
    assert out["groups"] == ["media"]


def test_project_public_defaults_authorship_to_claude():
    data = _full_data()
    data["areas"][0]["principles"] = [
        {"title": "a", "body": ""},
        {"title": "b", "body": "", "authorship": "rees"},
        {"title": "c", "body": "", "authorship": "bogus"},
    ]
    got = [p["authorship"] for p in taste.project_public(data)["areas"][0]["principles"]]
    assert got == ["claude", "rees", "claude"]


def test_saved_file_has_no_notion_strings(dirs, monkeypatch):
    _inp, out = dirs
    monkeypatch.setenv("NOTION_TOKEN", "secret")
    monkeypatch.setenv("NOTION_TASTE_ROOT_PAGE_ID", "root")
    children = {
        "root": [
            heading("Media"),
            {"type": "child_page", "id": "film", "child_page": {"title": "Film"}},
        ],
        "film": _film_page(),
    }

    def fake_get(url, headers=None, params=None, timeout=None):
        if "/pages/" in url:
            return _FakeResponse(
                {"icon": None, "url": "https://www.notion.so/film-abc"}
            )
        block_id = url.split("/blocks/")[1].split("/")[0]
        return _FakeResponse({"results": children[block_id], "has_more": False})

    monkeypatch.setattr(taste.requests, "get", fake_get)
    taste.get_taste_data("taste")
    raw = open(os.path.join(str(out), "taste.json"), encoding="utf-8").read()
    assert "notion.so" not in raw and "notion.com" not in raw
    assert "ruled_out" not in raw and "notion_url" not in raw


def test_missing_token_raises(monkeypatch):
    monkeypatch.delenv("NOTION_TOKEN", raising=False)
    try:
        taste.fetch_block_children("x")
    except ValueError as e:
        assert "NOTION_TOKEN" in str(e)
    else:
        raise AssertionError("expected ValueError")
