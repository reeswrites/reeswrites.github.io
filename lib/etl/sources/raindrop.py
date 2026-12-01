"""Raindrop saves — the links Rees kept, grouped by how they hit him.

Thought-ecosystem plan §5A. Each "Liked" sub-collection in Raindrop is a
reaction (yummy, moving, thought-provoking, ...). This module turns those
collections into ``_data/saves.json``, which the taste hubs render as a
"Things I saved" section, each save filed under one hub (``domain``).

Two layers:

* **fetch** (network, optional): reads each collection through the Raindrop
  REST API with the token in ``RAINDROP_TOKEN`` and writes the raw arrays to
  ``input/raindrop/<collection_id>.json`` (gitignored). The token is only ever
  sent as a request header: it is never logged and never written anywhere. With
  no token, fetch is skipped and the existing cache is used.
* **build** (pure): raw cache → public projection. Per save, ONLY id, title,
  url, host, reaction, reaction_label, saved (YYYY-MM-DD) and domain, plus
  ``image: true`` when the url is the image itself (a pin; see is_image_save),
  which the hubs render as a lazy thumbnail. Tags are read for ``hub:<key>``
  overrides and then dropped. Newest first.

Fail closed: a save is dropped when its url is not http(s), its host is a
Notion host, it has no title, or its bookmark_id is in the optional hold list
``input/raindrop/hold_ids.txt`` (one id per line, ``#`` comments allowed).

Domain assignment, first match wins:
  1. a ``hub:<key>`` tag naming a valid hub
  2. REACTION_DOMAINS (the reaction itself names a domain)
  3. HOST_DOMAINS (host or any subdomain of it)
  4. "elsewhere"
A rule that points at a hub key not in ``_data/taste.json`` (and not one of the
saves-only hubs) falls through to "elsewhere" rather than inventing a hub.
"""

from __future__ import annotations

import json
import logging
import os
from datetime import datetime, timezone
from email.utils import format_datetime, parsedate_to_datetime
from typing import Iterable
from urllib.parse import urlparse

import requests

from .. import config, io

# ── Rules (decided by the owner, Dec 1) ─────────────────────────────────────

#: Raindrop collection id → (reaction slug, label)
COLLECTIONS: dict[int, tuple[str, str]] = {
    73193846: ("aesthetically-pleasing", "aesthetically pleasing"),
    73122700: ("art", "art"),
    73109174: ("cool-or-interesting", "cool or interesting"),
    73245969: ("cute", "cute"),
    73131227: ("entertaining", "entertaining"),
    73109315: ("inspiration-or-to-emulate", "inspiration or to emulate"),
    73109343: ("learned-something", "learned something"),
    73109373: ("moving", "moving"),
    73246018: ("poetry", "poetry"),
    73109272: ("thought-provoking", "thought-provoking"),
    73245980: ("want-to-make", "want to make"),
    73109380: ("want-to-think-about", "want to think about"),
    73109363: ("yummy", "yummy"),
}

#: reaction slug → hub key
REACTION_DOMAINS: dict[str, str] = {
    "yummy": "recipes",
    "art": "art",
    "poetry": "art",
}

#: host (matches itself and any subdomain) → hub key
HOST_DOMAINS: dict[str, str] = {
    # recipes
    "damndelicious.net": "recipes",
    "cooking.nytimes.com": "recipes",
    "seriouseats.com": "recipes",
    "bonappetit.com": "recipes",
    "allrecipes.com": "recipes",
    "budgetbytes.com": "recipes",
    "smittenkitchen.com": "recipes",
    "minimalistbaker.com": "recipes",
    "justonecookbook.com": "recipes",
    "thewoksoflife.com": "recipes",
    "maangchi.com": "recipes",
    "food52.com": "recipes",
    "epicurious.com": "recipes",
    # youtube
    "youtube.com": "youtube",
    "youtu.be": "youtube",
    # film
    "letterboxd.com": "film",
    "imdb.com": "film",
    "mubi.com": "film",
    # music
    "bandcamp.com": "music",
    "spotify.com": "music",
    "music.apple.com": "music",
    "soundcloud.com": "music",
    # books
    "goodreads.com": "books",
    "bookshop.org": "books",
    "openlibrary.org": "books",
    # board games
    "boardgamegeek.com": "board-games",
    # video games
    "steampowered.com": "video-games",
    "store.steampowered.com": "video-games",
    "itch.io": "video-games",
    # anime
    "myanimelist.net": "anime",
    "anilist.co": "anime",
}

#: hubs that hold saves only (no Notion principles, not in _data/taste.json)
SAVES_ONLY_HUBS = ("art", "elsewhere")
FALLBACK_DOMAIN = "elsewhere"
OVERRIDE_TAG_PREFIX = "hub:"

#: fail closed on these hosts (and their subdomains)
BLOCKED_HOSTS = ("notion.so", "notion.com", "notion.site")

#: direct-image saves (pins): rendered as lazy thumbnails, flagged ``image: true``
IMAGE_HOSTS = ("i.pinimg.com",)
IMAGE_EXTENSIONS = (".jpg", ".jpeg", ".png", ".webp", ".gif")
IMAGE_TYPE = "image"

# ── Paths and constants ────────────────────────────────────────────────────

SAVES_OUTPUT_NAME = "saves"
RAINDROP_API_ROOT = "https://api.raindrop.io/rest/v1"
TOKEN_ENV = "RAINDROP_TOKEN"
HOLD_FILENAME = "hold_ids.txt"
_PER_PAGE = 50


def cache_dir() -> str:
    return os.path.join(config.SITE_ROOT, "input", "raindrop")


# ── Helpers ────────────────────────────────────────────────────────────────


def _host(url: str) -> str:
    host = (urlparse(url).hostname or "").lower()
    return host[4:] if host.startswith("www.") else host


def _host_matches(host: str, domain: str) -> bool:
    return host == domain or host.endswith("." + domain)


def _lookup_host(host: str) -> str | None:
    # Longest (most specific) rule first, so music.apple.com beats apple.com.
    for domain in sorted(HOST_DOMAINS, key=len, reverse=True):
        if _host_matches(host, domain):
            return HOST_DOMAINS[domain]
    return None


def parse_saved_date(value: str) -> str:
    """RFC-1123 ("Sat, 01 Aug 2026 12:58:45 GMT") or ISO-8601 → YYYY-MM-DD (UTC)."""
    value = (value or "").strip()
    if not value:
        return ""
    try:
        dt = parsedate_to_datetime(value)
    except (TypeError, ValueError):
        try:
            dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return ""
    if dt.tzinfo is not None:
        dt = dt.astimezone(timezone.utc)
    return dt.strftime("%Y-%m-%d")


def load_hub_keys() -> set[str]:
    """Hub keys the site has pages for: _data/taste.json areas + saves-only hubs."""
    path = os.path.join(config.OUTPUT_DATA_DIR, "taste.json")
    keys: set[str] = set(SAVES_ONLY_HUBS)
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            keys |= {
                a.get("key") for a in json.load(f).get("areas", []) if a.get("key")
            }
    return keys


def assign_domain(
    url: str, reaction: str, tags: Iterable[str], hub_keys: set[str]
) -> str:
    for tag in tags or []:
        if isinstance(tag, str) and tag.lower().startswith(OVERRIDE_TAG_PREFIX):
            key = tag[len(OVERRIDE_TAG_PREFIX) :].strip().lower()
            if key in hub_keys:
                return key
    for candidate in (REACTION_DOMAINS.get(reaction), _lookup_host(_host(url))):
        if candidate and candidate in hub_keys:
            return candidate
    return FALLBACK_DOMAIN


def is_image_save(url: str, raindrop_type: str | None = None) -> bool:
    """A save whose url is the image itself: pin host, image extension, or type."""
    if (raindrop_type or "").lower() == IMAGE_TYPE:
        return True
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    if any(_host_matches(host, h) for h in IMAGE_HOSTS):
        return True
    return parsed.path.lower().endswith(IMAGE_EXTENSIONS)


def _drop_reason(raw: dict, held: set[str]) -> str | None:
    url = (raw.get("link") or "").strip()
    if urlparse(url).scheme not in ("http", "https"):
        return "non-http url"
    host = _host(url)
    if not host:
        return "no host"
    if any(_host_matches(host, b) for b in BLOCKED_HOSTS):
        return "notion host"
    if not (raw.get("title") or "").strip():
        return "no title"
    if str(raw.get("bookmark_id")) in held:
        return "held"
    return None


def load_hold_ids(directory: str) -> set[str]:
    path = os.path.join(directory, HOLD_FILENAME)
    if not os.path.exists(path):
        return set()
    with open(path, encoding="utf-8") as f:
        return {
            line.split("#", 1)[0].strip() for line in f if line.split("#", 1)[0].strip()
        }


# ── Build (pure) ───────────────────────────────────────────────────────────


def build_saves(
    raw_by_collection: dict[int, list[dict]],
    hub_keys: set[str],
    held: set[str] | None = None,
    generated: str | None = None,
) -> dict:
    """Raw Raindrop arrays (keyed by collection id) → the public saves projection."""
    held = held or set()
    saves: list[dict] = []
    seen: set[tuple[str, str]] = set()
    dropped: dict[str, int] = {}
    for cid, items in raw_by_collection.items():
        if int(cid) not in COLLECTIONS:
            continue
        slug, label = COLLECTIONS[int(cid)]
        for raw in items or []:
            reason = _drop_reason(raw, held)
            if reason:
                dropped[reason] = dropped.get(reason, 0) + 1
                continue
            bid = str(raw.get("bookmark_id"))
            if (bid, slug) in seen:
                continue
            seen.add((bid, slug))
            url = raw["link"].strip()
            save = {
                "id": bid,
                "title": raw["title"].strip(),
                "url": url,
                "host": _host(url),
                "reaction": slug,
                "reaction_label": label,
                "saved": parse_saved_date(raw.get("created", "")),
                "domain": assign_domain(url, slug, raw.get("tags") or [], hub_keys),
            }
            if is_image_save(url, raw.get("type")):
                save["image"] = True
            saves.append(save)
    for reason, n in sorted(dropped.items()):
        logging.info(f"raindrop: dropped {n} save(s): {reason}")
    saves.sort(key=lambda s: (s["saved"], s["id"]), reverse=True)

    counts: dict[str, int] = {}
    for s in saves:
        counts[s["reaction"]] = counts.get(s["reaction"], 0) + 1
    reactions = [
        {"slug": slug, "label": label, "count": counts[slug]}
        for slug, label in sorted(COLLECTIONS.values())
        if counts.get(slug)
    ]
    return {
        "generated": generated or datetime.today().strftime("%Y-%m-%d"),
        "reactions": reactions,
        "saves": saves,
    }


def read_cache(directory: str) -> dict[int, list[dict]]:
    out: dict[int, list[dict]] = {}
    for cid in COLLECTIONS:
        path = os.path.join(directory, f"{cid}.json")
        if not os.path.exists(path):
            logging.warning(f"raindrop: no cache for collection {cid}")
            continue
        with open(path, encoding="utf-8") as f:
            out[cid] = json.load(f)
    return out


# ── Fetch (network) ────────────────────────────────────────────────────────


def _to_raw(item: dict, cid: int) -> dict:
    """One Raindrop API item → the raw cache shape (same as the existing files)."""
    created = item.get("created", "")
    try:
        created = format_datetime(
            datetime.fromisoformat(created.replace("Z", "+00:00")), usegmt=True
        )
    except (ValueError, AttributeError):
        pass
    raw = {
        "bookmark_id": item.get("_id"),
        "title": item.get("title", ""),
        "link": item.get("link", ""),
        "collection_id": cid,
        "created": created,
    }
    if item.get("type"):
        raw["type"] = item["type"]
    if item.get("tags"):
        raw["tags"] = list(item["tags"])
    return raw


def fetch_collection(cid: int, token: str) -> list[dict]:
    items: list[dict] = []
    page = 0
    while True:
        resp = requests.get(
            f"{RAINDROP_API_ROOT}/raindrops/{cid}",
            headers={"Authorization": f"Bearer {token}"},
            params={"perpage": _PER_PAGE, "page": page},
            timeout=30,
        )
        resp.raise_for_status()
        batch = resp.json().get("items", [])
        items.extend(_to_raw(i, cid) for i in batch)
        if len(batch) < _PER_PAGE:
            return items
        page += 1


def fetch_raindrop_cache(directory: str) -> bool:
    """Refresh the raw cache from the API. Returns False (no-op) without a token."""
    token = os.environ.get(TOKEN_ENV)
    if not token:
        logging.info(f"raindrop: {TOKEN_ENV} not set, using the cache")
        return False
    os.makedirs(directory, exist_ok=True)
    for cid in COLLECTIONS:
        items = fetch_collection(cid, token)
        with open(os.path.join(directory, f"{cid}.json"), "w", encoding="utf-8") as f:
            json.dump(items, f, indent=2, ensure_ascii=False)
        logging.info(f"raindrop: collection {cid}: {len(items)} saves")
    return True


def get_raindrop_data(_source_name: str | None = None) -> None:
    """Raindrop Liked collections → ``_data/saves.json`` (fetch if a token is set)."""
    directory = cache_dir()
    fetch_raindrop_cache(directory)
    data = build_saves(read_cache(directory), load_hub_keys(), load_hold_ids(directory))
    io.save_formatted_data(SAVES_OUTPUT_NAME, data)
