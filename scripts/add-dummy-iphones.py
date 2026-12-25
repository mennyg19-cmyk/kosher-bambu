#!/usr/bin/env python3
"""Fetch A1 mini dummy/toy iPhone (and toy smartphone) models; merge into curated JSON."""
from __future__ import annotations

import importlib.util
import json
import re
import sys
import time
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
CURATE_PATH = ROOT / "scripts" / "curate-makerworld.py"
OUT = ROOT / "public" / "curated-makerworld.json"

spec = importlib.util.spec_from_file_location("curate_mw", CURATE_PATH)
curate = importlib.util.module_from_spec(spec)
assert spec.loader is not None
spec.loader.exec_module(curate)

QUERIES = [
    "dummy iphone",
    "fake iphone",
    "toy iphone",
    "iphone 16 dummy",
    "iphone 15 dummy",
    "iphone 17 dummy",
    "iphone mockup",
    "fake phone kids",
    "iphone replica",
    "toy smartphone pretend",
    "fake phone 17",
    "mini iphone toy",
    "iphone prop dummy",
    "dummy phone toy",
]

# Strong positive signals — toy / dummy / replica phones (not cases)
POSITIVE = re.compile(
    r"\b("
    r"dummy|fake\s*phone|fakephone|iphake|toy\s*(iphone|phone|smartphone)|"
    r"replica|mockup|prop\b|prank|pretend|lifesize|life\s*size|"
    r"dimensionally\s+accurate|non[-\s]?functional|kids\s+toy|"
    r"print\s*in\s*place.*iphone|iphone.*print\s*in\s*place|"
    r"weighted\s+iphone|iphone\s+duo|duo\s+replica|pear\s+phone|"
    r"itoy|phony\s+phone|mini\s+iphone|worlds?\s+smallest\s+iphone"
    r")\b",
    re.I,
)

# Must look phone-related
PHONEISH = re.compile(
    r"\b(iphone|phone|smartphone|pixel|galaxy|oneplus|brick\s+telephone|flip\s+phone)\b",
    re.I,
)

# Phone cases / shells (EN + common CN)
CASE_NEG = re.compile(
    r"(phone\s*case|iphone\s*case|magsafe\s*case|silicone\s*case|tpu\s*case|"
    r"protective\s*case|case\s+for\s+iphone|手机壳|保護殼|保护壳|保護套|保护套|"
    r"cover\s+for\s+iphone|frameless\s+cover|voronoi\s+case|"
    r"tpu\s*\+\s*pla|builtin\s+stand.*case)",
    re.I,
)

# Noise from loose keyword search
NOISE_NEG = re.compile(
    r"\b(biplane|frog|snake|sonny\s+angel|motorcycle|finder\s+guy|"
    r"dog\s+with|monitor\s+buddy|cat\s+decor|money\s+and|"
    r"niknak|keychain\s+cute|fidget\s+toy\s+snake)\b",
    re.I,
)


def blob_of(title: str, summary: str, tags: list[str], slug: str = "") -> str:
    return " ".join([title or "", summary or "", slug or "", " ".join(tags or [])])


def is_toy_or_dummy_phone(title: str, summary: str, tags: list[str], slug: str = "") -> bool:
    blob = blob_of(title, summary, tags, slug)
    if CASE_NEG.search(blob) or NOISE_NEG.search(blob):
        return False
    if not PHONEISH.search(blob):
        return False
    # Require a clear dummy/toy/replica signal OR title is explicitly a phone model mock
    if POSITIVE.search(blob):
        return True
    # Titles like "iPhone 16 Pro Dummy" already caught; also allow
    # "iPhone 17 Pro" style ONLY when summary/tags say dummy/fake/toy/replica
    soft = re.search(r"\b(dummy|fake|toy|replica|mockup|prop|prank|pretend)\b", blob, re.I)
    return bool(soft)


def collect_ids() -> list[int]:
    seen: set[int] = set()
    for q in QUERIES:
        url = f"{curate.SEARCH}?keyword={quote(q)}&limit=40&offset=0&orderBy=score"
        data = curate.curl_json(url)
        for h in (data or {}).get("hits") or []:
            hid = int(h.get("id") or 0)
            if hid:
                seen.add(hid)
        time.sleep(0.08)
    return sorted(seen)


def main() -> int:
    ids = collect_ids()
    print(f"Search pool: {len(ids)}")

    payload = json.loads(OUT.read_text(encoding="utf-8"))
    existing: dict[int, dict] = {
        int(m["id"]): m for m in (payload.get("models") or []) if m.get("id")
    }

    added = 0
    skipped = 0
    for hid in ids:
        if hid in existing:
            skipped += 1
            continue
        detail = curate.curl_json(f"{curate.DESIGN}/{hid}")
        if not detail:
            skipped += 1
            continue
        rec = curate.extract_design(detail, "toys")
        if not rec:
            skipped += 1
            continue
        if not is_toy_or_dummy_phone(
            rec["title"],
            rec.get("summary") or "",
            rec.get("tags") or [],
            rec.get("slug") or "",
        ):
            print(f"  skip {hid}: {rec['title'][:70]}")
            skipped += 1
            continue
        if curate.blocked_text(
            rec["title"],
            rec.get("summary") or "",
            rec.get("slug") or "",
            rec.get("creator") or "",
            " ".join(rec.get("tags") or []),
        ):
            skipped += 1
            continue
        tags = list(rec.get("tags") or [])
        lower = {x.lower() for x in tags}
        boost = ["dummy", "toy", "fake phone", "kids"]
        title_l = rec["title"].lower()
        if "iphone" in title_l or "iphone" in (rec.get("summary") or "").lower():
            boost.insert(0, "iphone")
        for t in boost:
            if t not in lower:
                tags.append(t)
                lower.add(t)
        rec["tags"] = tags[:24]
        rec["categories"] = ["toys", "desk"]
        rec["category"] = "toys"
        rec.pop("_glbUrls", None)
        existing[hid] = rec
        added += 1
        print(f"  + {hid}: {rec['title'][:70]}")
        time.sleep(0.05)

    models = list(existing.values())
    models.sort(key=lambda x: (-int(x.get("likeCount") or 0), int(x["id"])))
    out = {
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "count": len(models),
        "localMeshCount": payload.get("localMeshCount", 0),
        "models": models,
    }
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Done. added={added} total={len(models)} skipped={skipped}")

    # Sanity: curated search hits for iphone/dummy
    q_terms = ("iphone", "dummy iphone", "fake iphone")
    for q in q_terms:
        ql = q.lower()
        hits = [
            m
            for m in models
            if ql in f"{m.get('title','')} {' '.join(m.get('tags') or [])} {m.get('summary','')}".lower()
        ]
        print(f"  search {q!r}: {len(hits)} curated hits")
        for m in hits[:5]:
            print(f"    - {m['id']}: {m['title'][:60]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
