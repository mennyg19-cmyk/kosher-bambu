#!/usr/bin/env python3
"""Add normalized filaments[] to public/curated-makerworld.json from a1Mini + text."""
from __future__ import annotations

import importlib.util
import json
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "curated-makerworld.json"
CURATE_PATH = ROOT / "scripts" / "curate-makerworld.py"

spec = importlib.util.spec_from_file_location("curate_mw", CURATE_PATH)
curate = importlib.util.module_from_spec(spec)
assert spec.loader is not None
spec.loader.exec_module(curate)


def main() -> int:
    payload = json.loads(OUT.read_text(encoding="utf-8"))
    models = payload.get("models") or []
    for m in models:
        explicit = ""
        a1 = m.get("a1Mini") or {}
        if isinstance(a1, dict):
            explicit = str(a1.get("filament") or "")
        m["filaments"] = curate.normalize_filaments(
            explicit,
            str(m.get("title") or ""),
            str(m.get("summary") or ""),
            list(m.get("tags") or []),
        )
    payload["count"] = len(models)
    payload["generatedAt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    from collections import Counter

    c = Counter(tuple(m["filaments"]) for m in models)
    print(f"Backfilled {len(models)} models")
    for k, n in c.most_common(10):
        print(f"  {list(k)}: {n}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
