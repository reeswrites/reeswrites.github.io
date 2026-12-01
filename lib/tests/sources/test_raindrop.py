"""Tests for the Raindrop saves source (lib/etl/sources/raindrop.py)."""

from __future__ import annotations

import json
import os

import pytest

import lib.etl.sources.raindrop as rd
from lib.etl import config
from lib.etl.sources import SOURCE_MAP

from .conftest import load_output

HUBS = {
    "recipes",
    "youtube",
    "film",
    "music",
    "books",
    "board-games",
    "video-games",
    "anime",
    "coffee",
    "art",
    "elsewhere",
}
YUMMY, ART, POETRY, THOUGHT, MOVING = 73109363, 73122700, 73246018, 73109272, 73109373

_next_id = iter(range(1000, 100000))


def raw(link, title="A title", created="Sat, 01 Aug 2026 12:58:45 GMT", **extra):
    item = {
        "bookmark_id": next(_next_id),
        "title": title,
        "link": link,
        "created": created,
    }
    item.update(extra)
    return item


def domain_of(link, cid=THOUGHT, **extra):
    out = rd.build_saves({cid: [raw(link, **extra)]}, HUBS)
    assert len(out["saves"]) == 1
    return out["saves"][0]["domain"]


# ── Domain rules ───────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    "link,expected",
    [
        ("https://damndelicious.net/2014/06/20/avocado-pasta/", "recipes"),
        ("https://www.youtube.com/watch?v=abc", "youtube"),
        ("https://m.youtube.com/watch?v=abc", "youtube"),
        ("https://youtu.be/abc", "youtube"),
        ("https://letterboxd.com/film/x/", "film"),
        ("https://www.imdb.com/title/tt1/", "film"),
        ("https://mubi.com/films/x", "film"),
        ("https://artist.bandcamp.com/album/x", "music"),
        ("https://open.spotify.com/album/x", "music"),
        ("https://music.apple.com/us/album/x", "music"),
        ("https://soundcloud.com/x/y", "music"),
        ("https://www.goodreads.com/book/show/1", "books"),
        ("https://bookshop.org/p/books/x", "books"),
        ("https://openlibrary.org/works/OL1W", "books"),
        ("https://boardgamegeek.com/boardgame/1/x", "board-games"),
        ("https://store.steampowered.com/app/1/", "video-games"),
        ("https://someone.itch.io/game", "video-games"),
        ("https://myanimelist.net/anime/1", "anime"),
        ("https://anilist.co/anime/1", "anime"),
        ("https://example.com/essay", "elsewhere"),
        ("https://www.apple.com/music", "elsewhere"),
        ("https://notyoutube.com/x", "elsewhere"),
    ],
)
def test_host_rules(link, expected):
    assert domain_of(link) == expected


def test_reaction_rules():
    assert domain_of("https://example.com/soup", cid=YUMMY) == "recipes"
    assert domain_of("https://i.pinimg.com/736x/a.jpg", cid=ART) == "art"
    assert domain_of("https://example.com/poem", cid=POETRY) == "art"
    # A reaction rule beats a host rule.
    assert domain_of("https://www.youtube.com/watch?v=cook", cid=YUMMY) == "recipes"


def test_hub_tag_overrides_every_rule():
    assert (
        domain_of("https://www.youtube.com/watch?v=x", tags=["hub:coffee"]) == "coffee"
    )
    assert (
        domain_of("https://example.com", cid=YUMMY, tags=["pinterest", "hub:Film"])
        == "film"
    )


def test_rule_to_unknown_hub_falls_back_to_elsewhere():
    out = rd.build_saves({THOUGHT: [raw("https://www.youtube.com/watch?v=x")]}, {"art"})
    assert out["saves"][0]["domain"] == "elsewhere"
    # An override naming a hub that doesn't exist is ignored, not invented.
    assert domain_of("https://example.com", tags=["hub:not-a-hub"]) == "elsewhere"


# ── Fail closed ────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    "item",
    [
        raw("https://www.notion.so/page-abc"),
        raw("https://notion.so/page-abc"),
        raw("https://someone.notion.site/page"),
        raw("https://www.notion.com/x"),
        raw("javascript:alert(1)"),
        raw("ftp://example.com/file"),
        raw("mailto:a@example.com"),
        raw("example.com/no-scheme"),
        raw("https://example.com/x", title=""),
        raw("https://example.com/x", title="   "),
        {"bookmark_id": 1, "link": "https://example.com/no-title", "created": ""},
    ],
)
def test_fail_closed_drops(item):
    assert rd.build_saves({THOUGHT: [item]}, HUBS)["saves"] == []


def test_hold_list_removes_items(tmp_path):
    keep, hold = raw("https://example.com/a"), raw("https://example.com/b")
    (tmp_path / rd.HOLD_FILENAME).write_text(
        f"# held for a name\n{hold['bookmark_id']}\n\n"
    )
    held = rd.load_hold_ids(str(tmp_path))
    out = rd.build_saves({THOUGHT: [keep, hold]}, HUBS, held)
    assert [s["id"] for s in out["saves"]] == [str(keep["bookmark_id"])]


def test_unknown_collection_is_ignored():
    assert rd.build_saves({12345: [raw("https://example.com")]}, HUBS)["saves"] == []


# ── Output shape ───────────────────────────────────────────────────────────


# ── Image (pin) detection ──────────────────────────────────────────────────


@pytest.mark.parametrize(
    "link,rtype,expected",
    [
        ("https://i.pinimg.com/736x/1c/79/b5/abc.jpg", None, True),
        ("https://i.pinimg.com/originals/abc", None, True),
        ("https://example.com/photo.JPG", None, True),
        ("https://example.com/a/b.jpeg?w=400", None, True),
        ("https://example.com/x.png", "article", True),
        ("https://example.com/x.webp", None, True),
        ("https://example.com/x.gif", None, True),
        ("https://example.com/gallery", "image", True),
        ("https://www.pinterest.com/pin/123/", None, False),
        ("https://pin.it/abc", None, False),
        ("https://example.com/jpg-essay", None, False),
        ("https://example.com/post.html", "article", False),
    ],
)
def test_image_detection(link, rtype, expected):
    assert rd.is_image_save(link, rtype) is expected


def test_image_flag_only_on_images_and_url_kept():
    pin = raw("https://i.pinimg.com/736x/aa/bb.jpg", title="Cool Art pin", type="image")
    essay = raw("https://example.com/essay", type="article")
    out = rd.build_saves({ART: [pin, essay]}, HUBS)
    by_url = {s["url"]: s for s in out["saves"]}
    assert by_url[pin["link"]]["image"] is True
    assert "image" not in by_url[essay["link"]]


def test_output_has_only_public_fields():
    item = raw(
        "https://www.youtube.com/watch?v=x",
        tags=["IFTTT", "private-tag"],
        type="video",
        collection_id=THOUGHT,
        excerpt="secret",
        note="secret note",
    )
    out = rd.build_saves({THOUGHT: [item]}, HUBS, generated="2026-12-01")
    assert set(out) == {"generated", "reactions", "saves"}
    save = out["saves"][0]
    assert set(save) == {
        "id",
        "title",
        "url",
        "host",
        "reaction",
        "reaction_label",
        "saved",
        "domain",
    }
    assert save["host"] == "youtube.com"
    assert save["reaction"] == "thought-provoking"
    blob = json.dumps(out)
    for leaked in (
        "IFTTT",
        "private-tag",
        "secret",
        "collection_id",
        "bookmark_id",
        "tags",
    ):
        assert leaked not in blob
    assert out["reactions"] == [
        {"slug": "thought-provoking", "label": "thought-provoking", "count": 1}
    ]


@pytest.mark.parametrize(
    "created,expected",
    [
        ("Sat, 01 Aug 2026 12:58:45 GMT", "2026-08-01"),
        ("Sun, 28 Jul 2024 21:25:47 GMT", "2024-07-28"),
        ("2026-08-01T23:30:00.000Z", "2026-08-01"),
        ("2026-08-01T23:30:00-05:00", "2026-08-02"),
        ("", ""),
        ("not a date", ""),
    ],
)
def test_date_parsing(created, expected):
    assert rd.parse_saved_date(created) == expected


def test_sorted_newest_first_across_collections():
    out = rd.build_saves(
        {
            THOUGHT: [
                raw("https://example.com/old", created="Mon, 01 Jan 2024 00:00:00 GMT"),
                raw("https://example.com/new", created="Tue, 01 Sep 2026 00:00:00 GMT"),
            ],
            MOVING: [
                raw("https://example.com/mid", created="Wed, 01 Jan 2025 00:00:00 GMT")
            ],
        },
        HUBS,
    )
    assert [s["saved"] for s in out["saves"]] == [
        "2026-09-01",
        "2025-01-01",
        "2024-01-01",
    ]


# ── End to end via SOURCE_MAP ──────────────────────────────────────────────


def test_get_raindrop_data_reads_cache_and_never_writes_token(tmp_path, monkeypatch):
    site = tmp_path / "site"
    cache = site / "input" / "raindrop"
    out = site / "_data"
    cache.mkdir(parents=True)
    out.mkdir()
    (out / "taste.json").write_text(json.dumps({"areas": [{"key": "recipes"}]}))
    (cache / f"{YUMMY}.json").write_text(
        json.dumps([raw("https://damndelicious.net/x", title="Pasta")])
    )
    monkeypatch.setattr(config, "SITE_ROOT", str(site))
    monkeypatch.setattr(config, "OUTPUT_DATA_DIR", str(out))
    monkeypatch.setenv(rd.TOKEN_ENV, "tok-SECRET-123")

    def fake_fetch(cid, token):
        assert token == "tok-SECRET-123"
        return (
            [
                rd._to_raw(
                    {
                        "_id": 9,
                        "title": "Pasta",
                        "link": "https://damndelicious.net/x",
                        "created": "2026-08-01T12:00:00.000Z",
                        "tags": ["hub:recipes"],
                    },
                    cid,
                )
            ]
            if cid == YUMMY
            else []
        )

    monkeypatch.setattr(rd, "fetch_collection", fake_fetch)
    SOURCE_MAP["raindrop"]()

    data = load_output(out, "saves")
    assert [(s["title"], s["domain"], s["saved"]) for s in data["saves"]] == [
        ("Pasta", "recipes", "2026-08-01")
    ]
    cached = json.loads((cache / f"{YUMMY}.json").read_text())
    assert cached[0]["created"] == "Sat, 01 Aug 2026 12:00:00 GMT"
    for root, _, files in os.walk(site):
        for name in files:
            assert "tok-SECRET-123" not in open(os.path.join(root, name)).read()


def test_no_token_skips_fetch(tmp_path, monkeypatch):
    monkeypatch.delenv(rd.TOKEN_ENV, raising=False)
    monkeypatch.setattr(rd, "fetch_collection", lambda *a: pytest.fail("fetched"))
    assert rd.fetch_raindrop_cache(str(tmp_path)) is False
