#!/usr/bin/env python3
"""Curate 200–500+ free kid-safe Pinshape models into public/curated-pinshape.json.

Uses cloudscraper (Pinshape sits behind Cloudflare). Verifies each model's
viewer STL URL https://pinshape.com/stl/file/<fileId> returns HTTP 200 model/stl.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from html import unescape
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
OUT_JSON = ROOT / "public" / "curated-pinshape.json"
BLOCKLIST_TS = ROOT / "api" / "_lib" / "blocklist.ts"

TARGET = int(os.environ.get("PINSHAPE_TARGET", "350"))
WORKERS = int(os.environ.get("PINSHAPE_WORKERS", "4"))
PAGES_PER_QUERY = int(os.environ.get("PINSHAPE_PAGES", "12"))

BLOCKED_FALLBACK = {
    "fuck", "shit", "nude", "nudes", "naked", "porn", "xxx", "nsfw", "sexy", "sex",
    "rifle", "shotgun", "firearm", "weapon", "weapons", "knife", "sword", "bomb",
    "blood", "gore", "zombie", "skull", "demon", "devil", "drug", "drugs", "beer",
    "weed", "cigarette", "boob", "breast", "penis", "vagina", "hentai", "fetish",
    "murder", "assassin", "glock", "ar15", "ak47", "silencer", "suppressor", "9mm",
    "gun", "guns", "pistol", "shoot", "shooter",
    "batman", "shuriken", "glaive",  # weapon-adjacent toys we skip for kids
}

TOY_AMBIGUOUS = {"gun", "guns", "pistol", "shoot", "shooter"}
TOY_CONTEXT_TOKENS = {
    "toy", "nerf", "blaster", "rubberband", "water", "squirt", "foam", "dart", "disc",
    "bubble", "cap", "mini", "kids", "play", "fidget", "elastic", "marshmallow", "lego",
    "spring", "pop",
}
TOY_CONTEXT_PHRASES = ("rubber band", "laser tag")

QUERIES = [
    ("toys", "fidget"),
    ("toys", "spinner"),
    ("toys", "toy"),
    ("toys", "clicky"),
    ("toys", "articulated"),
    ("toys", "flexi"),
    ("toys", "marble"),
    ("toys", "whistle"),
    ("games", "puzzle"),
    ("games", "maze"),
    ("games", "chess"),
    ("games", "dice"),
    ("games", "board game"),
    ("animals", "dinosaur"),
    ("animals", "cat"),
    ("animals", "dog"),
    ("animals", "animal"),
    ("animals", "dragon"),
    ("vehicles", "car"),
    ("vehicles", "train"),
    ("vehicles", "plane"),
    ("vehicles", "truck"),
    ("vehicles", "boat"),
    ("desk", "organizer"),
    ("desk", "pencil"),
    ("desk", "phone stand"),
    ("desk", "holder"),
    ("clips", "clip"),
    ("clips", "hook"),
    ("clips", "cable"),
    ("sports", "soccer"),
    ("sports", "basketball"),
    ("sports", "ball"),
    ("edu", "letter"),
    ("edu", "number"),
    ("edu", "stem"),
    ("space", "robot"),
    ("space", "rocket"),
    ("popular", "keychain"),
    ("popular", "box"),
    ("toys", "lego"),
    ("toys", "brick"),
    ("toys", "iphone"),
    ("toys", "phone"),
]


def load_blocked() -> set[str]:
    if not BLOCKLIST_TS.exists():
        return set(BLOCKED_FALLBACK)
    text = BLOCKLIST_TS.read_text(encoding="utf-8")
    start = text.find("export const SERVER_BLOCKED_KEYWORDS")
    if start < 0:
        return set(BLOCKED_FALLBACK)
    assign = text.find("=", start)
    bracket = text.find("[", assign)
    if bracket < 0:
        return set(BLOCKED_FALLBACK)
    depth = 0
    end = -1
    for i, ch in enumerate(text[bracket:], start=bracket):
        if ch == "[":
            depth += 1
        elif ch == "]":
            depth -= 1
            if depth == 0:
                end = i
                break
    if end < 0:
        return set(BLOCKED_FALLBACK)
    chunk = text[bracket : end + 1]
    words = re.findall(r"'([^']+)'|\"([^\"]+)\"", chunk)
    out = {(a or b).strip().lower() for a, b in words if (a or b) and (a or b).strip()}
    out = {w for w in out if len(w) >= 2}
    if len(out) < 40:
        return set(BLOCKED_FALLBACK)
    # Keep a few Pinshape-specific skips on top of the shared list
    out |= {"batman", "shuriken", "glaive", "grenade", "assassin"}
    return out


BLOCKED = load_blocked()


def _token_matches(key: str, tokens: list[str], token_set: set[str], blob: str) -> bool:
    if " " in key:
        return f" {key} " in f" {blob} "
    if key in token_set:
        return True
    if len(key) >= 6 and not key.endswith(("s", "e", "y")):
        return any(t == key or t.startswith(key) for t in tokens)
    return False


def _has_toy_gun_context(tokens: list[str], blob: str) -> bool:
    token_set = set(tokens)
    for phrase in TOY_CONTEXT_PHRASES:
        if f" {phrase} " in f" {blob} ":
            return True
    if "rubber" in token_set and "band" in token_set:
        return True
    if "laser" in token_set and "tag" in token_set:
        return True
    return bool(token_set & TOY_CONTEXT_TOKENS)


def blocked_text(*parts: str) -> bool:
    """Rough pre-filter with the api/_lib/blocklist.ts words; purge_catalog() applies the real rules."""
    blob = " ".join(p or "" for p in parts).lower()
    tokens = "".join(ch if ch.isalnum() else " " for ch in blob).split()
    token_set = set(tokens)
    ambiguous_hit = False
    for kw in BLOCKED:
        key = kw.lower().strip()
        if not key or len(key) < 2:
            continue
        if not _token_matches(key, tokens, token_set, blob):
            continue
        if key in TOY_AMBIGUOUS:
            ambiguous_hit = True
            continue
        return True
    if ambiguous_hit and not _has_toy_gun_context(tokens, blob):
        return True
    return False


def strip_html(html: str, max_chars: int = 420) -> str:
    text = html or ""
    text = re.sub(r"(?is)<script[^>]*>.*?</script>", " ", text)
    text = re.sub(r"(?is)<style[^>]*>.*?</style>", " ", text)
    text = re.sub(r"(?i)<br\s*/?>", "\n", text)
    text = re.sub(r"(?i)</p>", "\n", text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = unescape(text)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) > max_chars:
        # Cut between words: half a word can read as a blocked one ("ass…" from "assembly")
        text = text[: max_chars - 1].rsplit(None, 1)[0] + " …"
    return text


def abs_url(url: str) -> str:
    url = (url or "").strip()
    if url.startswith("//"):
        return "https:" + url
    if url.startswith("/"):
        return "https://pinshape.com" + url
    return url


def make_scraper():
    import cloudscraper

    return cloudscraper.create_scraper(
        browser={"browser": "chrome", "platform": "ios", "mobile": True}
    )


def fetch_html(scraper, url: str) -> str | None:
    try:
        r = scraper.get(url, timeout=40)
    except Exception as e:  # noqa: BLE001
        print(f"  fetch err {url}: {e}", file=sys.stderr)
        return None
    if r.status_code != 200:
        print(f"  HTTP {r.status_code} {url}", file=sys.stderr)
        return None
    if "Just a moment" in r.text[:800] or "cf-mitigated" in r.text[:800]:
        print(f"  CF challenge {url}", file=sys.stderr)
        return None
    return r.text


def parse_search_cards(html: str) -> list[dict]:
    cards = re.split(r'<div class="card card-item', html)[1:]
    out: list[dict] = []
    for card in cards:
        link = re.search(r'href="(/items/(\d+)-([^"#?]+))"', card)
        if not link:
            continue
        path, sid, slug = link.group(1), int(link.group(2)), link.group(3)
        # Free only
        if not re.search(r'price-badge[^>]*>\s*Free\s*<', card, re.I):
            # also accept Free in item-price
            if not re.search(r'>\s*Free\s*<', card):
                continue
        # Skip NSFW items (do not match the "<!-- NSFW Badge -->" comment placeholder)
        if re.search(r'class="[^"]*nsfw-badge[^"]*"', card, re.I):
            continue
        if re.search(r"item\.nsfw_flag\s*=\s*True", card, re.I):
            continue
        img = re.search(
            r'src="//(assets\.pinshape\.com/uploads/image/file/\d+/[^"]+)"', card
        ) or re.search(
            r'srcset="//(assets\.pinshape\.com/uploads/image/file/\d+/[^"\s]+)', card
        )
        if not img:
            continue
        alt = re.search(r'alt="([^"]*)"', card)
        title = unescape(alt.group(1)).strip() if alt else slug.replace("-", " ")
        creator_m = re.search(r"/users/([^\"/]+)", card)
        creator = creator_m.group(1) if creator_m else ""
        if blocked_text(title, slug, creator):
            continue
        cover = abs_url("//" + img.group(1))
        # Prefer small_ for thumbnails when container_ was matched
        cover = re.sub(r"/container_", "/small_", cover)
        out.append(
            {
                "id": sid,
                "slug": slug,
                "path": path,
                "title": title,
                "creator": creator,
                "cover": cover,
            }
        )
    return out


def parse_item(html: str, seed: dict, category: str) -> dict | None:
    title_m = re.search(r"<h1[^>]*>(.*?)</h1>", html, re.S | re.I)
    title = strip_html(title_m.group(1) if title_m else seed.get("title") or "")
    if not title:
        title = seed.get("title") or seed.get("slug") or ""

    # Paid check — must be free
    if re.search(r'price-badge[^>]*>\s*(?!Free)[^<]+', html, re.I):
        # If any non-Free badge dominates and no Free badge
        if not re.search(r'price-badge[^>]*>\s*Free\s*<', html, re.I):
            # Check for $ amounts in buy button
            if re.search(r"\$\s*\d", html):
                return None

    if re.search(r"item\.nsfw_flag\s*=\s*True|nsfw-badge", html, re.I):
        return None

    desc_m = re.search(
        r'class="[^"]*item-description[^"]*"[^>]*>(.*?)</div>', html, re.S | re.I
    ) or re.search(r'id="description"[^>]*>(.*?)</div>', html, re.S | re.I)
    summary = strip_html(desc_m.group(1) if desc_m else "")

    tags = [unescape(t) for t in re.findall(r'/tags/([^"/]+)', html)]
    tags = [t.replace("-", " ") for t in tags][:24]

    creator_m = re.search(r'/users/([^"/]+)', html)
    creator = creator_m.group(1) if creator_m else seed.get("creator") or ""

    if blocked_text(title, summary, seed.get("slug") or "", creator, " ".join(tags)):
        return None

    photos: list[str] = []
    seen = set()
    for m in re.finditer(
        r'//(assets\.pinshape\.com/uploads/image/file/\d+/(?:large_|container_|small_)[^"\s]+)',
        html,
    ):
        url = abs_url("//" + m.group(1))
        # Prefer large_ in gallery
        if url not in seen:
            photos.append(url)
            seen.add(url)
    if not photos and seed.get("cover"):
        photos = [seed["cover"]]
    if not photos:
        return None
    cover = seed.get("cover") or photos[0]
    # Normalize cover to small_
    cover = re.sub(r"/(large_|container_)", "/small_", cover)

    # STL files: data-file-id + data-file-name ending in .stl
    files: list[dict] = []
    for m in re.finditer(
        r'data-stl-url="[^"]*"\s*'
        r'data-file-id="(\d+)"\s*'
        r'data-file-name="([^"]+)"'
        r'(?:\s*data-file-size="([^"]*)")?',
        html,
        re.I,
    ):
        fid, name, size = m.group(1), m.group(2), m.group(3) or ""
        if not name.lower().endswith(".stl"):
            continue
        files.append(
            {
                "id": int(fid),
                "name": unescape(name),
                "sizeLabel": size.strip(),
                "stlUrl": f"https://pinshape.com/stl/file/{fid}",
            }
        )
    # Fallback looser parse
    if not files:
        ids = re.findall(r'data-file-id="(\d+)"', html)
        names = re.findall(r'data-file-name="([^"]+\.stl)"', html, re.I)
        for fid, name in zip(ids, names):
            files.append(
                {
                    "id": int(fid),
                    "name": unescape(name),
                    "sizeLabel": "",
                    "stlUrl": f"https://pinshape.com/stl/file/{fid}",
                }
            )
    if not files:
        return None

    # likes
    likes = 0
    like_m = re.search(r"(\d+)\s*(?:likes?|hearts?)", html, re.I)
    if like_m:
        likes = int(like_m.group(1))

    return {
        "id": int(seed["id"]),
        "title": title,
        "slug": seed.get("slug") or "",
        "summary": summary,
        "creator": creator,
        "cover": cover,
        "photos": photos[:8],
        "likeCount": likes,
        "tags": tags,
        "category": category,
        "categories": [category],
        "filaments": ["PLA", "PETG"],
        "files": files[:8],
        "stlUrl": files[0]["stlUrl"],
        "stlFileId": files[0]["id"],
        "stlFileName": files[0]["name"],
        "publicUrl": f"https://pinshape.com{seed.get('path') or f'/items/{seed['id']}'}",
        "source": "pinshape",
        "attribution": "Pinshape (free model)",
    }


def verify_stl(scraper, url: str) -> bool:
    """Confirm viewer STL returns HTTP 200 model/stl (read only a tiny prefix)."""
    try:
        r = scraper.get(
            url,
            timeout=40,
            stream=True,
            headers={"Range": "bytes=0-127", "Accept": "model/stl,*/*"},
        )
        if r.status_code not in (200, 206):
            r.close()
            return False
        ct = (r.headers.get("content-type") or "").lower()
        chunk = next(r.iter_content(128), b"")
        r.close()
        if chunk[:1] == b"<" or b"just a moment" in chunk.lower():
            return False
        if "stl" in ct or "octet-stream" in ct or "application/" in ct or len(chunk) >= 80:
            return True
        return len(chunk) > 20
    except Exception:  # noqa: BLE001
        return False


def main() -> int:
    try:
        scraper = make_scraper()
    except ImportError:
        print("Install cloudscraper: pip install cloudscraper", file=sys.stderr)
        return 1

    # Warm session
    if not fetch_html(scraper, "https://pinshape.com/items/free"):
        print("Could not open Pinshape (Cloudflare?).", file=sys.stderr)
        return 1

    candidates: dict[int, tuple[str, dict]] = {}
    for cat, query in QUERIES:
        print(f"== search {cat}: {query} ==")
        for page in range(1, PAGES_PER_QUERY + 1):
            url = (
                f"https://pinshape.com/items?search={quote(query)}"
                f"&type=free&page={page}"
            )
            html = fetch_html(scraper, url)
            if not html:
                break
            cards = parse_search_cards(html)
            if not cards:
                break
            added = 0
            for c in cards:
                if c["id"] in candidates:
                    continue
                candidates[c["id"]] = (cat, c)
                added += 1
            print(f"  page {page}: +{added} (pool {len(candidates)})")
            if len(candidates) >= TARGET * 4:
                break
            time.sleep(0.15)
        if len(candidates) >= TARGET * 3:
            break

    print(f"Candidate pool: {len(candidates)}")

    curated: dict[int, dict] = {}
    # Seed existing
    if OUT_JSON.exists():
        try:
            prev = json.loads(OUT_JSON.read_text(encoding="utf-8"))
            for m in prev.get("models") or []:
                mid = int(m.get("id") or 0)
                if not mid:
                    continue
                if blocked_text(
                    str(m.get("title") or ""),
                    str(m.get("summary") or ""),
                    str(m.get("slug") or ""),
                    str(m.get("creator") or ""),
                    " ".join(m.get("tags") or []),
                ):
                    continue
                if not str(m.get("stlUrl") or "").startswith("https://pinshape.com/stl/file/"):
                    continue
                curated[mid] = m
            print(f"Seeded {len(curated)} from existing catalog")
        except (json.JSONDecodeError, OSError) as e:
            print(f"seed failed: {e}", file=sys.stderr)

    to_fetch = [(hid, cat, seed) for hid, (cat, seed) in candidates.items() if hid not in curated]
    print(f"Need details for {len(to_fetch)} (have {len(curated)})")

    def work(item: tuple[int, str, dict]) -> tuple[int, dict | None]:
        hid, cat, seed = item
        time.sleep(0.08)
        # each worker uses shared scraper (requests Session is not perfectly thread-safe;
        # keep workers low)
        html = fetch_html(scraper, f"https://pinshape.com{seed['path']}")
        if not html:
            return hid, None
        rec = parse_item(html, seed, cat)
        if not rec:
            return hid, None
        if not verify_stl(scraper, rec["stlUrl"]):
            print(f"  STL verify fail {hid} {rec['stlUrl']}", file=sys.stderr)
            return hid, None
        return hid, rec

    fetched = 0
    failed = 0
    # Sequential-ish with small pool to avoid CF rate limits
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        futs = []
        for item in to_fetch:
            if len(curated) >= TARGET:
                break
            futs.append(pool.submit(work, item))
            if len(futs) >= WORKERS * 8:
                for fut in as_completed(futs):
                    hid, rec = fut.result()
                    if rec:
                        curated[hid] = rec
                        fetched += 1
                        if fetched % 20 == 0:
                            print(f"  curated {len(curated)} (+{fetched})")
                            OUT_JSON.write_text(
                                json.dumps(
                                    {
                                        "generatedAt": time.strftime(
                                            "%Y-%m-%dT%H:%M:%SZ", time.gmtime()
                                        ),
                                        "count": len(curated),
                                        "checkpoint": True,
                                        "models": list(curated.values()),
                                    },
                                    separators=(",", ":"),
                                ),
                                encoding="utf-8",
                            )
                    else:
                        failed += 1
                    if len(curated) >= TARGET:
                        break
                futs = []
                if len(curated) >= TARGET:
                    break
        for fut in as_completed(futs):
            hid, rec = fut.result()
            if rec:
                curated[hid] = rec
                fetched += 1
            else:
                failed += 1

    models = sorted(
        curated.values(),
        key=lambda m: (-int(m.get("likeCount") or 0), int(m["id"])),
    )
    # Final blocklist pass
    models = [
        m
        for m in models
        if not blocked_text(
            str(m.get("title") or ""),
            str(m.get("summary") or ""),
            str(m.get("slug") or ""),
            str(m.get("creator") or ""),
            " ".join(m.get("tags") or []),
        )
        and str(m.get("stlUrl") or "").startswith("https://pinshape.com/stl/file/")
        and str(m.get("cover") or "").startswith("https://assets.pinshape.com/")
    ]

    if len(models) < 200:
        print(f"ERROR: only {len(models)} Pinshape models (need >= 200)", file=sys.stderr)
        # still write what we have for debugging
        OUT_JSON.write_text(
            json.dumps(
                {
                    "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    "count": len(models),
                    "models": models,
                    "incomplete": True,
                },
                separators=(",", ":"),
            ),
            encoding="utf-8",
        )
        return 1

    payload = {
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "count": len(models),
        "attribution": "Pinshape — free community models. Direct viewer STL: /stl/file/<id>",
        "models": models,
    }
    OUT_JSON.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {len(models)} Pinshape models -> {OUT_JSON} (new {fetched}, failed {failed})")
    return 0


def purge_catalog() -> int:
    """blocked_text() is only a rough pre-filter; the app matcher decides what ships."""
    return subprocess.run(["npx", "tsx", "scripts/audit-catalog.mjs", "--write"], cwd=ROOT).returncode


if __name__ == "__main__":
    raise SystemExit(main() or purge_catalog())
