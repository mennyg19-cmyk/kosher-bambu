#!/usr/bin/env python3
"""Fetch a kid-safe MakerWorld catalog + compact GLB meshes from this VM."""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import zipfile
from io import BytesIO
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT_JSON = ROOT / "src" / "data" / "curated-makerworld.json"
MESH_DIR = ROOT / "public" / "mw-meshes"

UA = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
    "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
)

# Keep in sync with api/_lib/blocklist.ts (subset used for titles/tags)
BLOCKED = {
    "fuck", "shit", "bitch", "dick", "cock", "pussy", "nude", "naked", "porn", "nsfw",
    "sexy", "sex", "sexual", "erotic", "bikini", "lingerie", "hentai", "waifu", "anime",
    "pinup", "statue", "bust", "gun", "pistol", "rifle", "knife", "sword", "weapon",
    "gore", "horror", "zombie", "skull", "demon", "drug", "beer", "vodka", "nazi",
}

CATEGORIES = [
    ("toys", "fidget toy kids spinner"),
    ("games", "puzzle game board dice kids"),
    ("animals", "animal dinosaur cute kids toy"),
    ("vehicles", "car truck train plane miniature kids"),
    ("desk", "desk organizer holder stand tray"),
    ("clips", "clip cable holder hook bag"),
    ("sports", "sports ball soccer basketball kids"),
    ("popular", "kids toy fidget fun print in place"),
]

TARGET_PER_CAT = 16
MAX_GLB_BYTES = 420_000
SEARCH = "https://makerworld.com/api/v1/search-service/select/design2"
DESIGN = "https://makerworld.com/api/v1/design-service/design"


def curl_bytes(url: str, accept: str = "*/*") -> tuple[int, bytes]:
    cmd = [
        "curl", "-sS", "-L", "--max-time", "40",
        "-A", UA,
        "-H", f"Accept: {accept}",
        "-H", "Accept-Language: en-US,en;q=0.9",
        "-H", "Referer: https://makerworld.com/en",
        "-w", "\n%{http_code}",
        url,
    ]
    proc = subprocess.run(cmd, capture_output=True)
    if proc.returncode != 0:
        return 0, b""
    raw = proc.stdout
    if b"\n" not in raw:
        return 0, b""
    body, _, code_s = raw.rpartition(b"\n")
    try:
        code = int(code_s.decode().strip())
    except ValueError:
        return 0, b""
    return code, body


def curl_json(url: str) -> dict | None:
    code, body = curl_bytes(url, "application/json")
    if code != 200:
        print(f"  HTTP {code} {url[:90]}", file=sys.stderr)
        return None
    try:
        return json.loads(body.decode("utf-8"))
    except json.JSONDecodeError:
        return None


def blocked_text(*parts: str) -> bool:
    blob = " ".join(p or "" for p in parts).lower()
    tokens = "".join(ch if ch.isalnum() else " " for ch in blob).split()
    for kw in BLOCKED:
        if " " in kw:
            if kw in blob:
                return True
        elif kw in tokens:
            return True
    return False


def is_a1_mini(mi: dict) -> bool:
    comps = []
    primary = mi.get("compatibility")
    if isinstance(primary, dict):
        comps.append(primary)
    other = mi.get("otherCompatibility") or []
    if isinstance(other, list):
        comps.extend([c for c in other if isinstance(c, dict)])
    for c in comps:
        if c.get("devModelName") == "N1" or c.get("devProductName") == "A1 mini":
            return True
    return False


def pick_glb_urls(ext: dict) -> list[str]:
    files = ext.get("extensionModelFileList") or []
    high = None
    low = None
    for f in files:
        if not isinstance(f, dict):
            continue
        url = f.get("modelFile") or ""
        if not url.startswith("https://makerworld.bblmw.com/"):
            continue
        if f.get("compressType") == "high_compression_glb":
            high = url
        elif f.get("compressType") == "low_compression_glb":
            low = url
    out = []
    if high:
        out.append(high)
    if low:
        out.append(low)
    return out


def unzip_glb(zip_bytes: bytes) -> bytes | None:
    try:
        zf = zipfile.ZipFile(BytesIO(zip_bytes))
    except zipfile.BadZipFile:
        return None
    names = [n for n in zf.namelist() if n.lower().endswith(".glb")]
    if not names:
        return None
    prefer = next((n for n in names if "input_plate_1" in n.lower()), names[0])
    return zf.read(prefer)


def format_duration(seconds: int) -> str:
    if seconds <= 0:
        return "—"
    h, rem = divmod(seconds, 3600)
    m = round(rem / 60)
    if h <= 0:
        return f"~{m}m"
    return f"~{h}h {m}m"


def extract_design(raw: dict, category: str) -> dict | None:
    if raw.get("nsfw") is True:
        return None
    title = str(raw.get("title") or "")
    summary = str(raw.get("summary") or "")
    slug = str(raw.get("slug") or "")
    tags = [str(t) for t in (raw.get("tags") or [])]
    creator = str((raw.get("designCreator") or {}).get("name") or "")
    if blocked_text(title, summary, slug, creator, " ".join(tags)):
        return None

    photos: list[str] = []
    seen = set()
    for url in [raw.get("coverUrl"), raw.get("cover")]:
        if isinstance(url, str) and url.startswith("https://makerworld.bblmw.com/") and url not in seen:
            photos.append(url)
            seen.add(url)
    ext = raw.get("designExtension") or {}
    for pic in ext.get("design_pictures") or []:
        url = (pic or {}).get("url")
        if isinstance(url, str) and url.startswith("https://makerworld.bblmw.com/") and url not in seen:
            photos.append(url)
            seen.add(url)
    if not photos:
        return None

    instances = raw.get("instances") or []
    a1 = False
    glb_candidates: list[str] = []
    print_s = 0
    weight = 0
    filament_types: set[str] = set()
    colors: list[str] = []
    plates_n = 1
    for inst in instances:
        extension = (inst or {}).get("extention") or {}
        mi = extension.get("modelInfo") or {}
        inst_a1 = is_a1_mini(mi)
        a1 = a1 or inst_a1
        urls = pick_glb_urls(extension)
        if inst_a1:
            glb_candidates = urls + glb_candidates
        elif not glb_candidates:
            glb_candidates = urls
        plates = mi.get("plates") or []
        if inst_a1 or print_s == 0:
            print_s = 0
            weight = 0
            filament_types = set()
            colors = []
            plates_n = len(plates) or 1
            for plate in plates:
                print_s += int(plate.get("prediction") or 0)
                weight += int(float(plate.get("weight") or 0))
                for fil in plate.get("filaments") or []:
                    if fil.get("type"):
                        filament_types.add(str(fil["type"]))
                    if fil.get("color") and len(colors) < 6:
                        colors.append(str(fil["color"]))

    if not a1:
        return None
    if not glb_candidates:
        return None

    return {
        "id": int(raw["id"]),
        "title": title,
        "slug": slug,
        "summary": summary,
        "creator": creator,
        "cover": photos[0],
        "photos": photos[:12],
        "likeCount": int(raw.get("likeCount") or 0),
        "printCount": int(raw.get("printCount") or 0),
        "downloadCount": int(raw.get("downloadCount") or 0),
        "tags": tags[:24],
        "category": category,
        "a1MiniCompatible": True,
        "a1Mini": {
            "printTime": format_duration(print_s),
            "printTimeSeconds": print_s,
            "weightGrams": weight,
            "filament": " / ".join(sorted(filament_types)) if filament_types else "PLA",
            "filamentColors": colors,
            "plateCount": plates_n,
        },
        "meshPath": f"/mw-meshes/{int(raw['id'])}.glb",
        "_glbUrls": glb_candidates,
    }


def download_mesh(model: dict) -> bool:
    dest = MESH_DIR / f"{model['id']}.glb"
    if dest.exists() and dest.stat().st_size > 1000:
        return True
    for url in model.get("_glbUrls") or []:
        code, body = curl_bytes(url, "application/zip,application/octet-stream,*/*")
        if code != 200 or len(body) < 100:
            continue
        glb = unzip_glb(body)
        if not glb:
            continue
        if len(glb) > MAX_GLB_BYTES:
            print(f"  skip {model['id']} glb {len(glb)} bytes too large")
            continue
        dest.write_bytes(glb)
        print(f"  mesh {model['id']} {len(glb)} bytes")
        return True
    return False


def main() -> int:
    MESH_DIR.mkdir(parents=True, exist_ok=True)
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)

    curated: dict[int, dict] = {}
    for cat, keyword in CATEGORIES:
        print(f"== {cat} ==")
        got = 0
        offset = 0
        seen_ids: set[int] = set()
        while got < TARGET_PER_CAT and offset < 80:
            url = f"{SEARCH}?keyword={keyword.replace(' ', '%20')}&limit=24&offset={offset}"
            data = curl_json(url)
            offset += 24
            if not data:
                time.sleep(0.4)
                continue
            hits = data.get("hits") or []
            if not hits:
                break
            for hit in hits:
                if got >= TARGET_PER_CAT:
                    break
                hid = int(hit.get("id") or 0)
                if not hid or hid in seen_ids:
                    continue
                seen_ids.add(hid)
                if hit.get("nsfw") is True:
                    continue
                title = str(hit.get("title") or "")
                tags = [str(t) for t in (hit.get("tags") or [])]
                creator = str((hit.get("designCreator") or {}).get("name") or "")
                if blocked_text(title, str(hit.get("slug") or ""), creator, " ".join(tags)):
                    continue
                cover = hit.get("coverPortrait") or hit.get("cover") or hit.get("coverLandscape") or ""
                if not str(cover).startswith("https://makerworld.bblmw.com/"):
                    continue

                if hid in curated:
                    # already have mesh from another category
                    if cat not in curated[hid].get("categories", [curated[hid]["category"]]):
                        curated[hid].setdefault("categories", [curated[hid]["category"]]).append(cat)
                    got += 1
                    continue

                detail = curl_json(f"{DESIGN}/{hid}")
                time.sleep(0.12)
                if not detail:
                    continue
                rec = extract_design(detail, cat)
                if not rec:
                    continue
                if not download_mesh(rec):
                    continue
                rec.pop("_glbUrls", None)
                rec["categories"] = [cat]
                curated[hid] = rec
                got += 1
                print(f"  + {hid} {title[:50]} ({got}/{TARGET_PER_CAT})")
        print(f"  category {cat}: {got}")

    models = sorted(curated.values(), key=lambda m: (-m["likeCount"], m["id"]))
    # strip helper
    for m in models:
        m.pop("_glbUrls", None)
        if "categories" not in m:
            m["categories"] = [m["category"]]
    OUT_JSON.write_text(json.dumps({"generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "models": models}, indent=2))
    total_mesh = sum((MESH_DIR / f"{m['id']}.glb").stat().st_size for m in models)
    print(f"Wrote {len(models)} models, meshes {total_mesh/1e6:.1f} MB -> {OUT_JSON}")
    return 0 if len(models) >= 80 else 1


if __name__ == "__main__":
    raise SystemExit(main())
