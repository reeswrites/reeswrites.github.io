"""Tests for lib/etl/sources/beliefs.py (Notion Beliefs register → _data/beliefs.json).

Fixture rows are shaped like the Notion connector's rows-mode result: property
names as keys, Public as "__YES__"/"__NO__", relations as JSON-encoded lists of
page URLs.
"""

from __future__ import annotations

import json
import os

from lib.etl.sources import beliefs as B
from lib.tests.sources.conftest import load_output


def _url(n: int) -> str:
    return f"https://app.notion.com/p/4293f93ca2bc81{n:018x}"


def row(n, claim, status="Held", public=True, kind="Substantive", quote="", **extra):
    r = {
        "url": _url(n),
        "Claim": claim,
        "Status": status,
        "Public": "__YES__" if public else "__NO__",
        "Kind": kind,
        "Quote": quote,
        "Notes": "private note with https://app.notion.com/p/abc",
        "Moved by": "a private chat",
        "Authorship": "Mixed",
    }
    for key, value in extra.items():
        name = key.replace("_", " ")
        if name in ("Supersedes", "Superseded by", "Concepts"):
            value = json.dumps([_url(v) for v in value])
        elif name == "Area":
            value = json.dumps(value)
        r[name] = value
    return r


def _all(out: dict) -> list[dict]:
    return out["held"] + out["taste"] + out["open"]


def _labels(out: dict) -> set[str]:
    labels = set()
    for item in _all(out):
        labels.add(item["label"])
        labels.update(h["label"] for h in item["history"])
    return labels


# ── Public / Status filter ──────────────────────────────────────────────────


def test_only_public_held_and_open_rows_are_shown():
    rows = [
        row(1, "Held public"),
        row(2, "Held private", public=False),
        row(3, "Dropped public", status="Dropped"),
        row(4, "Pending public", status="Pending"),
        row(5, "Open public", status="Open question"),
        row(6, "Open private", status="Open question", public=False),
    ]
    out = B.transform_beliefs({"results": rows})
    assert [i["label"] for i in out["held"]] == ["Held public"]
    assert [i["label"] for i in out["open"]] == ["Open public"]
    dumped = json.dumps(out)
    for hidden in ("Held private", "Dropped public", "Pending public", "Open private"):
        assert hidden not in dumped


def test_dropped_and_pending_never_appear_as_history():
    rows = [
        row(1, "Now", Supersedes=[2, 3]),
        row(2, "Dropped earlier", status="Dropped", Superseded_by=[1]),
        row(3, "Pending earlier", status="Pending", Superseded_by=[1]),
    ]
    out = B.transform_beliefs(rows)
    assert out["held"][0]["history"] == []
    assert "Dropped earlier" not in json.dumps(out)
    assert "Pending earlier" not in json.dumps(out)


# ── Taste separation ────────────────────────────────────────────────────────


def test_taste_rows_get_their_own_section():
    rows = [
        row(1, "A belief"),
        row(2, "A taste", kind="Taste"),
        row(3, "Boundary one", kind="Boundary"),
    ]
    out = B.transform_beliefs(rows)
    assert [i["label"] for i in out["taste"]] == ["A taste"]
    assert {i["label"] for i in out["held"]} == {"A belief", "Boundary one"}


# ── Areas ───────────────────────────────────────────────────────────────────


def test_areas_are_carried_through_in_register_order():
    rows = [
        row(1, "Two areas", Area=["Politics", "Society"]),
        row(2, "No area"),
        row(3, "Taste one", kind="Taste", Area=["Art and taste"]),
        row(4, "Open one", status="Open question", Area=["Mind"]),
        row(5, "Dup", Area=["Ethics", "Ethics"]),
        row(6, "Newer", Area=["Ethics"], Supersedes=[7]),
        row(7, "Older", status="Revised", Area=["Mind"]),
    ]
    out = B.transform_beliefs(rows)
    held = {i["label"]: i for i in out["held"]}
    assert held["Two areas"]["areas"] == ["Politics", "Society"]
    assert held["No area"]["areas"] == []
    assert held["Dup"]["areas"] == ["Ethics"]
    assert out["taste"][0]["label"] == "Taste one"
    assert out["taste"][0]["areas"] == ["Art and taste"]
    assert out["open"][0]["areas"] == ["Mind"]
    (old,) = held["Newer"]["history"]
    assert "areas" not in old


def test_multi_select_accepts_lists_and_plain_strings():
    assert B.multi_select({"Area": ["A", "B"]}, "Area") == ["A", "B"]
    assert B.multi_select({"Area": '["A"]'}, "Area") == ["A"]
    assert B.multi_select({"Area": "Plain"}, "Area") == ["Plain"]
    assert B.multi_select({}, "Area") == []


# ── Revised chains ──────────────────────────────────────────────────────────


def test_revised_row_hangs_under_its_replacement_with_date():
    rows = [
        row(1, "New view", quote="my new words", Supersedes=[2]),
        row(
            2,
            "Old view",
            status="Revised",
            quote="my old words",
            **{"date:Date stated:start": "2024-07-14"},
        ),
    ]
    out = B.transform_beliefs(rows)
    assert len(out["held"]) == 1
    (old,) = out["held"][0]["history"]
    assert old["label"] == "Old view"
    assert old["quote"] == "my old words"
    assert old["date"] == "2024-07-14"


def test_superseded_by_alone_is_enough_to_link():
    rows = [row(1, "New view"), row(2, "Old view", status="Revised", Superseded_by=[1])]
    out = B.transform_beliefs(rows)
    assert [h["label"] for h in out["held"][0]["history"]] == ["Old view"]


def test_multi_step_chain_is_shown_newest_first_under_the_held_belief():
    rows = [
        row(3, "C held", Supersedes=[2]),
        row(2, "B revised", status="Revised", Supersedes=[1], Superseded_by=[3]),
        row(1, "A revised", status="Revised", Superseded_by=[2]),
    ]
    out = B.transform_beliefs(rows)
    assert [i["label"] for i in out["held"]] == ["C held"]
    assert [h["label"] for h in out["held"][0]["history"]] == ["B revised", "A revised"]


def test_revised_history_can_hang_under_an_open_question():
    rows = [
        row(1, "Is it so?", status="Open question", Supersedes=[2]),
        row(2, "It is so", status="Revised"),
    ]
    out = B.transform_beliefs(rows)
    assert [h["label"] for h in out["open"][0]["history"]] == ["It is so"]


def test_orphaned_revised_rows_are_dropped(caplog):
    rows = [
        row(1, "Held but private", public=False, Supersedes=[2]),
        row(2, "Orphan: replacement private", status="Revised"),
        row(3, "Pending replacement", status="Pending", Supersedes=[4]),
        row(4, "Orphan: replacement pending", status="Revised"),
        row(5, "Orphan: no replacement", status="Revised"),
        # A → B(private revised) → C held: A cannot hang on C through a hidden link.
        row(6, "C held", Supersedes=[7]),
        row(7, "B private revised", status="Revised", public=False, Supersedes=[8]),
        row(8, "Orphan: behind a private link", status="Revised"),
    ]
    with caplog.at_level("WARNING"):
        out = B.transform_beliefs(rows)
    dumped = json.dumps(out)
    assert "Orphan" not in dumped
    assert "B private revised" not in dumped
    assert [i["label"] for i in out["held"]] == ["C held"]
    assert out["held"][0]["history"] == []
    assert caplog.text.count("dropped") == 4


def test_cycles_do_not_loop():
    rows = [
        row(1, "Held", Supersedes=[2]),
        row(2, "R1", status="Revised", Supersedes=[3]),
        row(3, "R2", status="Revised", Supersedes=[2]),
    ]
    out = B.transform_beliefs(rows)
    assert [h["label"] for h in out["held"][0]["history"]] == ["R1", "R2"]


# ── No Notion URLs / private fields ─────────────────────────────────────────


def test_output_has_no_notion_urls_or_page_ids_or_private_fields():
    rows = [
        row(
            1,
            "One",
            quote='his <mention url="https://app.notion.com/p/x">words</mention>',
            Source_link="https://www.notion.so/abc",
            Concepts=[9],
        ),
        row(2, "Two", Source_link="https://app.notion.com/p/4293"),
        row(3, "Three", Source_link="https://reeswrites.com/posts/eating-animals/"),
        row(4, "Four", Source_link="https://reeswrites.com/about-beliefs/"),
    ]
    out = B.transform_beliefs(rows)
    dumped = json.dumps(out)
    assert "notion." not in dumped
    assert "4293f93c" not in dumped and "4293f93ca2bc81" not in dumped
    for private in (
        "Notes",
        "Moved by",
        "Authorship",
        "Concepts",
        "private note",
        "a private chat",
        "Public",
        "Status",
    ):
        assert private not in dumped
    by_label = {i["label"]: i for i in out["held"]}
    assert by_label["One"]["quote"] == "his words"
    assert by_label["One"]["source"] is None
    assert by_label["Two"]["source"] is None
    assert by_label["Three"]["source"] == "https://reeswrites.com/posts/eating-animals/"
    assert by_label["Four"]["source"] is None  # the Beliefs page itself
    assert set(by_label["One"]) == {
        "id",
        "label",
        "quote",
        "label_is_quote",
        "date",
        "confidence",
        "source",
        "areas",
        "history",
    }
    # History rows are projected without areas (they are filtered with their belief).


def test_ids_are_opaque_and_stable():
    a = B.transform_beliefs([row(1, "One")])["held"][0]["id"]
    b = B.transform_beliefs([row(1, "One")])["held"][0]["id"]
    assert a == b and a.startswith("b") and len(a) == 11


# ── Quote vs Claim ──────────────────────────────────────────────────────────


def test_quote_and_claim_stay_distinct():
    rows = [
        row(1, "Short label by Claude", quote="what i actually said, typos and all"),
        row(2, "Label only, no quote"),
    ]
    out = B.transform_beliefs(rows)
    by_label = {i["label"]: i for i in out["held"]}
    assert (
        by_label["Short label by Claude"]["quote"]
        == "what i actually said, typos and all"
    )
    assert by_label["Short label by Claude"]["label_is_quote"] is False
    # No quote: the label is never promoted into his words.
    assert by_label["Label only, no quote"]["quote"] is None
    assert by_label["Label only, no quote"]["label_is_quote"] is False


def test_label_is_quote_when_his_words_are_the_claim():
    rows = [
        row(
            1,
            "Capitalism cannot be rehabilitated to be fair enough.",
            quote="7. Capitalism cannot be rehabilitated to be fair enough.",
        )
    ]
    item = B.transform_beliefs(rows)["held"][0]
    assert item["quote"] == "Capitalism cannot be rehabilitated to be fair enough."
    assert item["label_is_quote"] is True


def test_quote_keeps_his_words_and_line_breaks():
    q = (
        "16. Manifestation is just the result of cognitive biases."
        "<br />1. Self affirmations have some effect.<br />i dont \\[...\\] typo"
    )
    item = B.transform_beliefs([row(1, "Manifestation", quote=q)])["held"][0]
    assert item["quote"] == (
        "Manifestation is just the result of cognitive biases.\n"
        "Self affirmations have some effect.\n"
        "i dont [...] typo"
    )


def test_confidence_shown_only_when_stated():
    rows = [
        row(1, "a", Confidence="Low"),
        row(2, "b", Confidence="Unstated"),
        row(3, "c"),
    ]
    by_label = {i["label"]: i["confidence"] for i in B.transform_beliefs(rows)["held"]}
    assert by_label == {"a": "low", "b": None, "c": None}


def test_order_puts_the_2024_list_first_then_newest():
    rows = [
        row(1, "undated"),
        row(2, "older", **{"date:Date stated:start": "2025-01-01"}),
        row(3, "newer", **{"date:Date stated:start": "2026-01-01"}),
        row(4, "Two.", quote="2. Two."),
        row(5, "One.", quote="1. One."),
    ]
    assert [i["label"] for i in B.transform_beliefs(rows)["held"]] == [
        "One.",
        "Two.",
        "newer",
        "older",
        "undated",
    ]


# ── I/O ─────────────────────────────────────────────────────────────────────


def test_get_beliefs_data_reads_latest_export_and_writes_json(dirs):
    inp, out = dirs
    (inp / "beliefs-register-2026-11-01.json").write_text(
        json.dumps([row(1, "Old export")])
    )
    (inp / "beliefs-register-2026-12-01.json").write_text(
        json.dumps(
            {"results": [row(1, "New export"), row(2, "Gone", status="Dropped")]}
        )
    )
    B.get_beliefs_data()
    data = load_output(out, "beliefs")
    assert [i["label"] for i in data["held"]] == ["New export"]
    assert data["taste"] == [] and data["open"] == []
    assert "last_updated" in data
    assert not os.path.exists(os.path.join(str(out), "positions.json"))


# ── Committed data vs the real export (local only; the export is gitignored) ──


def _latest_real_export():
    import glob

    from lib.etl import config

    found = []
    for d in {"input", config.INPUT_DATA_DIR}:
        found += glob.glob(os.path.join(d, "beliefs-register-*.json"))
    return max(found, key=os.path.basename) if found else None


def test_committed_data_shows_no_dropped_or_pending_or_private_text():
    import pytest

    path = _latest_real_export()
    if not path:
        pytest.skip("no Beliefs register export on this machine")
    rows = B._rows(open(path, encoding="utf-8").read())
    data_path = os.path.join(
        os.path.dirname(__file__), "..", "..", "..", "_data", "beliefs.json"
    )
    with open(data_path, encoding="utf-8") as f:
        data = json.load(f)
    shown = []
    for item in data["held"] + data["taste"] + data["open"]:
        shown.append(item)
        shown.extend(item["history"])
    shown_text = {t for i in shown for t in (i["label"], i["quote"]) if t}
    assert data == {
        **B.transform_beliefs(rows),
        "last_updated": data["last_updated"],
    }, "re-run `prepare beliefs`"
    for r in rows:
        if r["Status"] in ("Dropped", "Pending") or not B.is_public(r):
            for text in (B.clean_text(r.get("Claim")), B.clean_quote(r.get("Quote"))):
                # A hidden row may repeat a shown row's words (a merged
                # duplicate); only its own text must stay out.
                if text and text not in shown_text:
                    assert text not in json.dumps(data, ensure_ascii=False), text
