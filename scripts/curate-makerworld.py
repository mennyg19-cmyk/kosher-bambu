#!/usr/bin/env python3
"""Curate 5000+ kid-safe A1 mini MakerWorld models into public/curated-makerworld.json.

Keeps ~80–100 top popular .glb meshes in public/mw-meshes/ for instant local fallback.
Remaining models store real makerworld.bblmw.com cover/gallery/GLB zip URLs (no local mesh).
Summaries are stripped to plain text and truncated for iPhone Safari fetch size.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor, as_completed
from io import BytesIO
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
OUT_JSON = ROOT / "public" / "curated-makerworld.json"
LEGACY_JSON = ROOT / "src" / "data" / "curated-makerworld.json"
MESH_DIR = ROOT / "public" / "mw-meshes"
BLOCKLIST_TS = ROOT / "api" / "_lib" / "blocklist.ts"

UA = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
    "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
)

# Fallback if blocklist.ts cannot be parsed — keep in sync with SERVER_BLOCKED_KEYWORDS
BLOCKED_FALLBACK = {
    "fuck", "fck", "fuk", "shit", "sh1t", "asshole", "a$$", "bastard", "bitch", "damn",
    "crap", "piss", "dick", "cock", "pussy", "cunt", "whore", "slut", "bollocks", "bugger",
    "wanker", "tosser", "arsehole", "nude", "nudes", "naked", "porn", "porno", "xxx", "nsfw",
    "sexy", "sex", "sexual", "erotic", "erotica", "boob", "boobs", "breast", "breasts",
    "nipple", "nipples", "penis", "vagina", "vulva", "genital", "genitals", "buttocks",
    "thong", "lingerie", "bikini", "onlyfans", "hentai", "fetish", "bdsm", "orgasm",
    "masturbat", "intercourse", "blowjob", "handjob", "dildo", "vibrator", "condom",
    "pinup", "pin-up", "waifu", "anime", "anime girl", "ecchi", "lewd", "nsfl", "statue",
    "bust", "figurine nude", "female torso", "rifle", "shotgun",
    "firearm", "ammo", "ammunition", "bullet", "bullets", "knife", "knives", "dagger",
    "sword", "machete", "grenade", "bomb", "bombs", "explosive", "explosives", "weapon",
    "weapons", "kill", "killing", "murder", "assassin", "blood", "bloody", "gore", "gory",
    "torture", "violence", "violent", "stab", "stabbing", "warhead",
    "missile", "tank-gun", "glock", "ar15", "ak47", "silencer", "suppressor", "9mm",
    "gun", "guns", "pistol", "shoot", "shooter",
    "horror", "scary", "creepy", "zombie", "skull", "skeleton",
    "demon", "devil", "satan", "ghost", "haunt", "drug", "drugs", "cocaine", "heroin",
    "meth", "methamphetamine", "cannabis", "marijuana", "weed", "vape", "vaping",
    "cigarette", "cigarettes", "tobacco", "alcoholic", "drinking alcohol", "beer", "vodka",
    "whiskey", "whisky", "drunk", "high-af", "bong", "joint-weed", "nazi", "racist",
    "racism", "hate", "slur",
}

# Toy-gun exception — keep in sync with api/_lib/blocklist.ts
TOY_AMBIGUOUS = {"gun", "guns", "pistol", "shoot", "shooter"}
TOY_CONTEXT_TOKENS = {
    "toy", "nerf", "blaster", "rubberband", "water", "squirt", "foam", "dart", "disc",
    "bubble", "cap", "mini", "kids", "play", "fidget", "elastic", "marshmallow", "lego",
    "spring", "pop",
}
TOY_CONTEXT_PHRASES = ("rubber band", "laser tag")

CATEGORIES = [
    ("popular", "kids toy fidget fun print in place"),
    ("toys", "fidget toy kids spinner"),
    ("games", "puzzle game board dice kids"),
    ("animals", "animal dinosaur cute kids toy"),
    ("vehicles", "car truck train plane miniature kids"),
    ("desk", "desk organizer holder stand tray"),
    ("clips", "clip cable holder hook bag"),
    ("sports", "sports ball soccer basketball kids"),
    ("edu", "educational stem math science kids school"),
    ("space", "space robot rocket astronaut kids toy"),
]

# Extra keyword sweeps to reach 5000+ unique A1 mini models
EXTRA_QUERIES = [
    ("toys", "print in place fidget"),
    ("toys", "clicky fidget"),
    ("toys", "marble run kids"),
    ("toys", "building brick compatible"),
    ("toys", "lego compatible brick"),
    ("toys", "toy gun kids"),
    ("toys", "water gun squirt"),
    ("toys", "rubber band gun"),
    ("toys", "nerf blaster foam"),
    ("toys", "foam dart pistol"),
    ("toys", "disc shooter kids"),
    ("toys", "marshmallow shooter"),
    ("toys", "articulated flexi dragon"),
    ("toys", "articulated flexi animal"),
    ("toys", "flexi print in place"),
    ("toys", "spinner ring fidget"),
    ("toys", "pop it fidget"),
    ("toys", "stress relief fidget"),
    ("toys", "whistle toy kids"),
    ("toys", "yo yo toy print"),
    ("toys", "slingshot kids toy"),
    ("toys", "dummy iphone"),
    ("toys", "fake iphone kids toy"),
    ("toys", "iphone 16 dummy"),
    ("toys", "iphone 15 dummy"),
    ("toys", "iphone 14 dummy"),
    ("toys", "toy smartphone pretend"),
    ("toys", "dummy phone prop"),
    ("toys", "fake android phone toy"),
    ("toys", "action figure kids"),
    ("toys", "miniature dollhouse"),
    ("toys", "rubber duck print"),
    ("games", "chess checkers kids"),
    ("games", "tic tac toe 3d"),
    ("games", "maze puzzle print"),
    ("games", "board game token"),
    ("games", "dominoes set print"),
    ("games", "jenga tower blocks"),
    ("games", "connect four kids"),
    ("games", "dice set polyhedral"),
    ("games", "card holder game"),
    ("games", "puzzle box secret"),
    ("animals", "cute cat dog print"),
    ("animals", "dinosaur figure kids"),
    ("animals", "farm animal toy"),
    ("animals", "bird fish toy"),
    ("animals", "penguin polar bear"),
    ("animals", "elephant giraffe zebra"),
    ("animals", "unicorn pony cute"),
    ("animals", "octopus tentacle toy"),
    ("animals", "frog turtle lizard"),
    ("animals", "butterfly insect toy"),
    ("vehicles", "race car miniature"),
    ("vehicles", "train locomotive kids"),
    ("vehicles", "airplane model pla"),
    ("vehicles", "boat ship miniature"),
    ("vehicles", "truck dump excavator"),
    ("vehicles", "motorcycle bike toy"),
    ("vehicles", "helicopter toy kids"),
    ("vehicles", "tank toy kids"),
    ("vehicles", "bus school toy"),
    ("desk", "pencil holder organizer"),
    ("desk", "phone stand desk"),
    ("desk", "cable management clip"),
    ("desk", "tray catchall desk"),
    ("desk", "pen box school"),
    ("desk", "headphone stand desk"),
    ("desk", "monitor stand riser"),
    ("desk", "sticky note holder"),
    ("desk", "sd card holder"),
    ("desk", "usb cable organizer"),
    ("clips", "bag clip print"),
    ("clips", "hook wall hanging"),
    ("clips", "chip bag clip"),
    ("clips", "cable clip desk"),
    ("clips", "backpack hook"),
    ("clips", "key hook wall"),
    ("clips", "towel hook bath"),
    ("clips", "cord wrap clip"),
    ("sports", "soccer ball keychain"),
    ("sports", "basketball hoop mini"),
    ("sports", "football helmet toy"),
    ("sports", "baseball bat stand"),
    ("sports", "tennis racket mini"),
    ("sports", "golf tee holder"),
    ("sports", "hockey puck toy"),
    ("edu", "geometry math model"),
    ("edu", "letter number learning"),
    ("edu", "solar system planet"),
    ("edu", "molecule chemistry model"),
    ("edu", "abacus counting kids"),
    ("edu", "clock learning kids"),
    ("edu", "map puzzle geography"),
    ("edu", "braille alphabet"),
    ("space", "satellite space station"),
    ("space", "robot figure kids"),
    ("space", "rocket ship toy"),
    ("space", "astronaut figure"),
    ("space", "mars rover model"),
    ("space", "ufo spaceship kids"),
    ("popular", "handy gadget utility"),
    ("popular", "keychain cute"),
    ("popular", "box hinge print in place"),
    ("popular", "storage box lid"),
    ("popular", "multitool gadget"),
    ("popular", "mini vase decor"),
    ("popular", "planter pot small"),
    ("popular", "cookie cutter kids"),
]

TARGET_MODELS = int(os.environ.get("CURATE_TARGET", "5200"))
LOCAL_MESH_COUNT = int(os.environ.get("CURATE_LOCAL_MESHES", "80"))
MAX_GLB_BYTES = 420_000
SUMMARY_MAX_CHARS = int(os.environ.get("CURATE_SUMMARY_CHARS", "120"))
PHOTOS_MAX = int(os.environ.get("CURATE_PHOTOS_MAX", "2"))
TAGS_MAX = int(os.environ.get("CURATE_TAGS_MAX", "6"))
CDN_PREFIX = "https://makerworld.bblmw.com"
OUT_GLB_JSON = ROOT / "public" / "curated-makerworld-glb.json"
SEARCH = "https://makerworld.com/api/v1/search-service/select/design2"
DESIGN = "https://makerworld.com/api/v1/design-service/design"
DETAIL_WORKERS = int(os.environ.get("CURATE_WORKERS", "10"))
SEARCH_OFFSET_CAP = int(os.environ.get("CURATE_SEARCH_OFFSET_CAP", "400"))


def load_blocked() -> set[str]:
    """Parse quoted keyword strings from api/_lib/blocklist.ts array only."""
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
    import re

    words = re.findall(r"'([^']+)'|\"([^\"]+)\"", chunk)
    out = {(a or b).strip().lower() for a, b in words if (a or b) and (a or b).strip()}
    # Drop accidental empties / non-keywords
    out = {w for w in out if len(w) >= 2}
    if len(out) < 40:
        return set(BLOCKED_FALLBACK)
    return out


BLOCKED = load_blocked()


def curl_bytes(url: str, accept: str = "*/*", method: str = "GET") -> tuple[int, bytes]:
    cmd = [
        "curl", "-sS", "-L", "--max-time", "40",
        "-A", UA,
        "-H", f"Accept: {accept}",
        "-H", "Accept-Language: en-US,en;q=0.9",
        "-H", "Referer: https://makerworld.com/en",
        "-w", "\n%{http_code}",
    ]
    if method == "HEAD":
        cmd += ["-I", "-X", "HEAD"]
    cmd.append(url)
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
        print(f"  HTTP {code} {url[:100]}", file=sys.stderr)
        return None
    try:
        return json.loads(body.decode("utf-8"))
    except json.JSONDecodeError:
        return None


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
        if not url.lower().split("?")[0].endswith(".zip"):
            # still allow if path contains glb zip markers
            if "glb" not in url.lower() and "compress" not in url.lower():
                # MakerWorld signed URLs usually end with .zip
                if ".zip" not in url.lower():
                    continue
        if f.get("compressType") == "high_compression_glb":
            high = url
        elif f.get("compressType") == "low_compression_glb":
            low = url
        elif not low:
            low = url
    out = []
    # Prefer low_compression for quality when remote; high for smaller local meshes
    if low:
        out.append(low)
    if high and high not in out:
        out.append(high)
    return out


def verify_url_ok(url: str) -> bool:
    """Confirm makerworld.bblmw.com asset returns HTTP 200."""
    if not url.startswith("https://makerworld.bblmw.com/"):
        return False
    code, _ = curl_bytes(url, "*/*", method="HEAD")
    if code == 200:
        return True
    # Some CDN endpoints reject HEAD — try a tiny ranged GET via curl max-time
    code, body = curl_bytes(url, "application/zip,image/*,*/*")
    return code == 200 and len(body) > 50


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


def strip_html_summary(html: str, max_chars: int = SUMMARY_MAX_CHARS) -> str:
    """Plain-text summary for compact curated JSON (iPhone Safari)."""
    import re

    text = html or ""
    text = re.sub(r"(?is)<script[^>]*>.*?</script>", " ", text)
    text = re.sub(r"(?is)<style[^>]*>.*?</style>", " ", text)
    text = re.sub(r"(?is)<boostme\b[^>]*>.*?</boostme>", " ", text)
    text = re.sub(r"(?i)<br\s*/?>", " ", text)
    text = re.sub(r"(?i)</p>", " ", text)
    text = re.sub(r"(?i)</li>", " ", text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = (
        text.replace("\xa0", " ")
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", '"')
        .replace("&#39;", "'")
    )
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) > max_chars:
        # Cut between words: half a word can read as a blocked one ("ass…" from "assembly")
        text = text[: max_chars - 1].rsplit(None, 1)[0] + " …"
    return text


def short_cdn_url(url: str) -> str:
    """Store paths relative to makerworld CDN to shrink JSON."""
    if url.startswith(CDN_PREFIX):
        return url[len(CDN_PREFIX) :] or "/"
    return url


def normalize_filaments(
    explicit: str,
    title: str = "",
    summary: str = "",
    tags: list[str] | None = None,
) -> list[str]:
    """Normalize to PLA / PETG / TPU for catalog filters."""
    import re

    blob = " ".join([explicit or "", title or "", summary or "", " ".join(tags or [])])
    found: list[str] = []
    for label, pat in (
        ("TPU", re.compile(r"\btpu\b|thermoplastic\s*polyurethane|\bflex(ible)?\b", re.I)),
        ("PETG", re.compile(r"\bpetg\b", re.I)),
        ("PLA", re.compile(r"\bpla\b", re.I)),
    ):
        if pat.search(blob) and label not in found:
            found.append(label)
    if found:
        if found == ["TPU"]:
            return ["TPU"]
        if "TPU" in found:
            return found
        # Mentions rigid types — also allow the other common rigid option on A1 mini
        for extra in ("PLA", "PETG"):
            if extra not in found:
                found.append(extra)
        return [t for t in ("PLA", "PETG", "TPU") if t in found]
    return ["PLA", "PETG"]


def extract_design(raw: dict, category: str) -> dict | None:
    if raw.get("nsfw") is True:
        return None
    title = str(raw.get("title") or "")
    summary = str(raw.get("summary") or "")
    slug = str(raw.get("slug") or "")
    tags = [str(t) for t in (raw.get("tags") or [])]
    creator = str((raw.get("designCreator") or {}).get("name") or "")
    categories_raw = raw.get("categories") or raw.get("designCategories") or []
    cat_names: list[str] = []
    if isinstance(categories_raw, list):
        for c in categories_raw:
            if isinstance(c, dict):
                cat_names.append(str(c.get("name") or c.get("title") or ""))
            else:
                cat_names.append(str(c))
    if blocked_text(title, summary, slug, creator, " ".join(tags), " ".join(cat_names)):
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
            glb_candidates = urls + [u for u in glb_candidates if u not in urls]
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

    filament_label = " / ".join(sorted(filament_types)) if filament_types else "PLA"
    filaments = normalize_filaments(filament_label, title, summary, tags)

    return {
        "id": int(raw["id"]),
        "title": title,
        "slug": slug,
        "summary": strip_html_summary(summary),
        "creator": creator,
        "cover": photos[0],
        "photos": photos[:PHOTOS_MAX],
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
            "filament": filament_label,
            "filamentColors": colors[:6],
            "plateCount": plates_n,
        },
        "filaments": filaments,
        "meshPath": None,
        "glbZipUrl": glb_candidates[0],
        "_glbUrls": glb_candidates,
    }


def _write_checkpoint(curated: dict[int, dict]) -> None:
    """Best-effort mid-run save (does not prune meshes)."""
    try:
        models = []
        for m in curated.values():
            row = {k: v for k, v in m.items() if k != "_glbUrls"}
            if "categories" not in row:
                row["categories"] = [row.get("category") or "popular"]
            models.append(row)
        models.sort(key=lambda x: (-int(x.get("likeCount") or 0), int(x["id"])))
        payload = {
            "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "count": len(models),
            "checkpoint": True,
            "models": models,
        }
        OUT_JSON.write_text(json.dumps(payload), encoding="utf-8")
    except OSError as e:
        print(f"  checkpoint failed: {e}", file=sys.stderr)


def download_mesh(model: dict, prefer_high: bool = True) -> bool:
    dest = MESH_DIR / f"{model['id']}.glb"
    if dest.exists() and dest.stat().st_size > 1000:
        model["meshPath"] = f"/mw-meshes/{model['id']}.glb"
        return True
    urls = list(model.get("_glbUrls") or [])
    if prefer_high and len(urls) > 1:
        # try high-compression first for size
        urls = list(reversed(urls))
    for url in urls:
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
        model["meshPath"] = f"/mw-meshes/{model['id']}.glb"
        print(f"  mesh {model['id']} {len(glb)} bytes")
        return True
    return False


def collect_candidate_ids() -> list[tuple[int, str, dict]]:
    """Return list of (id, category, hit) from search sweeps."""
    seen: set[int] = set()
    candidates: list[tuple[int, str, dict]] = []
    sweeps = list(CATEGORIES) + EXTRA_QUERIES
    for cat, keyword in sweeps:
        print(f"== search {cat}: {keyword} ==")
        offset = 0
        empty_pages = 0
        while offset < SEARCH_OFFSET_CAP and len(candidates) < TARGET_MODELS * 4:
            url = f"{SEARCH}?keyword={quote(keyword)}&limit=40&offset={offset}"
            data = curl_json(url)
            offset += 40
            if not data:
                time.sleep(0.3)
                empty_pages += 1
                if empty_pages >= 3:
                    break
                continue
            hits = data.get("hits") or []
            if not hits:
                break
            empty_pages = 0
            added = 0
            for hit in hits:
                hid = int(hit.get("id") or 0)
                if not hid or hid in seen:
                    continue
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
                seen.add(hid)
                candidates.append((hid, cat, hit))
                added += 1
            print(f"  offset {offset-40}: +{added} (pool {len(candidates)})")
            time.sleep(0.08)
        if len(candidates) >= TARGET_MODELS * 3:
            break
    print(f"Candidate pool: {len(candidates)}")
    return candidates


def fetch_detail(hid: int, cat: str) -> dict | None:
    detail = curl_json(f"{DESIGN}/{hid}")
    if not detail:
        return None
    return extract_design(detail, cat)


def main() -> int:
    MESH_DIR.mkdir(parents=True, exist_ok=True)
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)

    # Seed from existing curated JSON if present (preserve good work)
    curated: dict[int, dict] = {}
    for path in (OUT_JSON, LEGACY_JSON):
        if path.exists():
            try:
                prev = json.loads(path.read_text(encoding="utf-8"))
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
                    if not m.get("a1MiniCompatible"):
                        continue
                    cover = str(m.get("cover") or "")
                    if not cover.startswith("https://makerworld.bblmw.com/"):
                        continue
                    # Ensure glbZipUrl or meshPath
                    mesh = MESH_DIR / f"{mid}.glb"
                    if mesh.exists() and mesh.stat().st_size > 1000:
                        m["meshPath"] = f"/mw-meshes/{mid}.glb"
                    # Compact seeded summaries / galleries for 5k+ catalog size
                    m["summary"] = strip_html_summary(str(m.get("summary") or ""))
                    photos = m.get("photos") or []
                    if isinstance(photos, list) and len(photos) > PHOTOS_MAX:
                        m["photos"] = photos[:PHOTOS_MAX]
                    if "filaments" not in m or not m.get("filaments"):
                        m["filaments"] = normalize_filaments(
                            str((m.get("a1Mini") or {}).get("filament") or ""),
                            str(m.get("title") or ""),
                            str(m.get("summary") or ""),
                            list(m.get("tags") or []),
                        )
                    curated[mid] = m
                print(f"Seeded {len(curated)} from {path.name}")
            except (json.JSONDecodeError, OSError) as e:
                print(f"Could not seed {path}: {e}", file=sys.stderr)

    candidates = collect_candidate_ids()
    # Prefer not-yet-curated, then by likeCount from hit
    def cand_key(item: tuple[int, str, dict]) -> tuple[int, int]:
        hid, _, hit = item
        known = 1 if hid in curated else 0
        likes = int(hit.get("likeCount") or 0)
        return (known, -likes)

    candidates.sort(key=cand_key)

    need = max(0, TARGET_MODELS - len(curated))
    print(f"Need ~{need} more details (have {len(curated)})")

    to_fetch = [(hid, cat) for hid, cat, _ in candidates if hid not in curated]
    fetched = 0
    failed = 0

    def work(pair: tuple[int, str]) -> tuple[int, str, dict | None]:
        hid, cat = pair
        time.sleep(0.05)  # light pacing inside workers
        try:
            return hid, cat, fetch_detail(hid, cat)
        except Exception as e:  # noqa: BLE001
            print(f"  detail error {hid}: {e}", file=sys.stderr)
            return hid, cat, None

    with ThreadPoolExecutor(max_workers=DETAIL_WORKERS) as pool:
        futures = []
        for pair in to_fetch:
            if len(curated) >= TARGET_MODELS and fetched > need + 50:
                break
            futures.append(pool.submit(work, pair))
            # Submit in waves to avoid stampeding
            if len(futures) >= DETAIL_WORKERS * 20:
                for fut in as_completed(futures):
                    hid, cat, rec = fut.result()
                    if rec:
                        if hid in curated:
                            cats = curated[hid].setdefault("categories", [curated[hid].get("category", cat)])
                            if cat not in cats:
                                cats.append(cat)
                        else:
                            rec["categories"] = [cat]
                            curated[hid] = rec
                            fetched += 1
                            if fetched % 25 == 0:
                                print(f"  curated {len(curated)} (+{fetched} new)")
                    else:
                        failed += 1
                    if len(curated) >= TARGET_MODELS:
                        break
                futures = []
                if len(curated) >= TARGET_MODELS:
                    break
        for fut in as_completed(futures):
            hid, cat, rec = fut.result()
            if rec:
                if hid in curated:
                    cats = curated[hid].setdefault("categories", [curated[hid].get("category", cat)])
                    if cat not in cats:
                        cats.append(cat)
                else:
                    rec["categories"] = [cat]
                    curated[hid] = rec
                    fetched += 1
                    if fetched % 25 == 0:
                        print(f"  curated {len(curated)} (+{fetched} new)")
                        # checkpoint so a crash doesn't lose hours of detail fetches
                        _write_checkpoint(curated)
            else:
                failed += 1

    print(f"After details: {len(curated)} models (new {fetched}, failed {failed})")
    _write_checkpoint(curated)

    # Backfill glbZipUrl for seeded models that only have local meshes
    missing_glb = [
        mid
        for mid, m in curated.items()
        if not str(m.get("glbZipUrl") or "").startswith("https://makerworld.bblmw.com/")
        and not (m.get("_glbUrls") or [])
    ]
    print(f"Backfilling glbZipUrl for {len(missing_glb)} models…")
    with ThreadPoolExecutor(max_workers=DETAIL_WORKERS) as pool:
        futs = {pool.submit(fetch_detail, mid, curated[mid].get("category") or "popular"): mid for mid in missing_glb}
        for fut in as_completed(futs):
            mid = futs[fut]
            rec = fut.result()
            if not rec:
                continue
            if rec.get("glbZipUrl"):
                curated[mid]["glbZipUrl"] = rec["glbZipUrl"]
            if rec.get("_glbUrls"):
                curated[mid]["_glbUrls"] = rec["_glbUrls"]
            # refresh photos if empty
            if rec.get("photos") and not curated[mid].get("photos"):
                curated[mid]["photos"] = rec["photos"]

    # Verify cover + glbZipUrl; drop broken remote URLs
    models = list(curated.values())
    cleaned: dict[int, dict] = {}
    for m in models:
        mid = int(m["id"])
        cover = str(m.get("cover") or "")
        glb = str(m.get("glbZipUrl") or "")
        urls = m.get("_glbUrls") or ([glb] if glb else [])
        if not glb and urls:
            glb = str(urls[0])
            m["glbZipUrl"] = glb
        # Prefer existing mesh if present
        mesh_file = MESH_DIR / f"{mid}.glb"
        if mesh_file.exists() and mesh_file.stat().st_size > 1000:
            m["meshPath"] = f"/mw-meshes/{mid}.glb"
        if not cover.startswith("https://makerworld.bblmw.com/"):
            continue
        if not str(m.get("glbZipUrl") or "").startswith("https://makerworld.bblmw.com/"):
            # Must have a remote zip for Send-to-Printer when local mesh is pruned
            continue
        if "categories" not in m:
            m["categories"] = [m.get("category") or "popular"]
        cleaned[mid] = m

    curated = cleaned
    print(f"After URL sanity: {len(curated)}")

    # Spot-check a sample of remote GLB URLs (full verify of 1000 would be slow)
    sample = sorted(curated.values(), key=lambda m: -int(m.get("likeCount") or 0))[:30]
    ok_glb = 0
    for m in sample:
        url = str(m.get("glbZipUrl") or "")
        if not url:
            # local only
            if m.get("meshPath"):
                ok_glb += 1
            continue
        if verify_url_ok(url):
            ok_glb += 1
        else:
            print(f"  WARN glb not 200: {m['id']}")
    print(f"GLB sample OK {ok_glb}/{len(sample)}")

    # Download local meshes for top popular models
    ranked = sorted(curated.values(), key=lambda m: (-int(m.get("likeCount") or 0), int(m["id"])))
    keep_ids: set[int] = set()
    for m in ranked[:LOCAL_MESH_COUNT]:
        mid = int(m["id"])
        if download_mesh(m, prefer_high=True):
            keep_ids.add(mid)
        else:
            # still keep model with remote glb
            m["meshPath"] = None
        m.pop("_glbUrls", None)

    top_ids = {int(m["id"]) for m in ranked[:LOCAL_MESH_COUNT]}

    for m in ranked[LOCAL_MESH_COUNT:]:
        m["meshPath"] = None
        m.pop("_glbUrls", None)

    # Re-assign meshPath for tops that have files
    for m in ranked[:LOCAL_MESH_COUNT]:
        mid = int(m["id"])
        path = MESH_DIR / f"{mid}.glb"
        if path.exists() and path.stat().st_size > 1000:
            m["meshPath"] = f"/mw-meshes/{mid}.glb"
            keep_ids.add(mid)
        else:
            m["meshPath"] = None

    # Only prune meshes after a successful 5000+ catalog is ready
    if len(ranked) >= 5000:
        for path in list(MESH_DIR.glob("*.glb")):
            try:
                mid = int(path.stem)
            except ValueError:
                continue
            if mid not in keep_ids and mid not in top_ids:
                path.unlink(missing_ok=True)
                print(f"  pruned orphan mesh {mid}")
    else:
        print("Skipping mesh prune — catalog below target", file=sys.stderr)

    models = ranked
    for m in models:
        m.pop("_glbUrls", None)
        if "categories" not in m:
            m["categories"] = [m.get("category") or "popular"]
        m["summary"] = strip_html_summary(str(m.get("summary") or ""))
        tags = m.get("tags") or []
        if isinstance(tags, list) and len(tags) > TAGS_MAX:
            m["tags"] = tags[:TAGS_MAX]
        if m.get("meshPath") in (None, ""):
            m["meshPath"] = None

    # Drop any still-blocked (paranoia)
    models = [
        m
        for m in models
        if not blocked_text(
            str(m.get("title") or ""),
            str(m.get("summary") or ""),
            str(m.get("slug") or ""),
            str(m.get("creator") or ""),
            " ".join(m.get("tags") or []),
            " ".join(m.get("categories") or []),
        )
        and str(m.get("cover") or "").startswith("https://makerworld.bblmw.com/")
        and (m.get("meshPath") or str(m.get("glbZipUrl") or "").startswith("https://makerworld.bblmw.com/"))
    ]

    if len(models) < 5000:
        print(f"ERROR: only {len(models)} models (need >= 5000). Not overwriting outputs.", file=sys.stderr)
        return 1

    # Compact list catalog + separate GLB sidecar (iPhone Safari first paint)
    glb_map: dict[str, str] = {}
    compact_models: list[dict] = []
    for m in models:
        cover = str(m.get("cover") or "")
        glb = str(m.get("glbZipUrl") or "")
        row: dict = {
            "id": m["id"],
            "title": m.get("title") or "",
            "slug": m.get("slug") or "",
            "cover": short_cdn_url(cover),
            "likeCount": int(m.get("likeCount") or 0),
            "printCount": int(m.get("printCount") or 0),
            "downloadCount": int(m.get("downloadCount") or 0),
            "creator": m.get("creator") or "",
            "category": m.get("category") or "popular",
        }
        tags = list(m.get("tags") or [])[:TAGS_MAX]
        if tags:
            row["tags"] = tags
        if m.get("filaments"):
            row["filaments"] = m["filaments"]
        summary = strip_html_summary(str(m.get("summary") or ""))
        if summary:
            row["summary"] = summary
        cats = list(dict.fromkeys(m.get("categories") or [row["category"]]))
        if cats != [row["category"]]:
            row["categories"] = cats
        if m.get("meshPath"):
            row["meshPath"] = m["meshPath"]
        # photos + a1Mini + glbZipUrl omitted from main list JSON
        if glb.startswith(CDN_PREFIX):
            glb_map[str(m["id"])] = short_cdn_url(glb)
        compact_models.append(row)

    generated = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    payload = {
        "generatedAt": generated,
        "count": len(compact_models),
        "localMeshCount": sum(1 for m in compact_models if m.get("meshPath")),
        "cdn": CDN_PREFIX,
        "glbIndex": "/curated-makerworld-glb.json",
        "models": compact_models,
    }
    glb_payload = {"cdn": CDN_PREFIX, "count": len(glb_map), "u": glb_map}

    OUT_JSON.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    OUT_GLB_JSON.write_text(
        json.dumps(glb_payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8"
    )
    LEGACY_JSON.parent.mkdir(parents=True, exist_ok=True)
    LEGACY_JSON.write_text(
        json.dumps(
            {
                "generatedAt": generated,
                "note": "Catalog moved to /public/curated-makerworld.json — fetched at runtime.",
                "models": [],
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    mesh_bytes = sum(p.stat().st_size for p in MESH_DIR.glob("*.glb"))
    main_mb = OUT_JSON.stat().st_size / 1e6
    glb_mb = OUT_GLB_JSON.stat().st_size / 1e6
    print(
        f"Wrote {len(compact_models)} models "
        f"({payload['localMeshCount']} local meshes, {mesh_bytes/1e6:.1f} MB) -> {OUT_JSON} "
        f"({main_mb:.2f} MB) + GLB index {glb_mb:.2f} MB"
    )
    return 0


def purge_catalog() -> int:
    """blocked_text() is only a rough pre-filter; the app matcher decides what ships."""
    return subprocess.run(["npx", "tsx", "scripts/audit-catalog.mjs", "--write"], cwd=ROOT).returncode


if __name__ == "__main__":
    raise SystemExit(main() or purge_catalog())
