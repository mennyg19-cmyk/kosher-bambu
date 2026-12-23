#!/usr/bin/env python3
"""Verify starter STL files are valid binary STLs within A1 mini bed limits."""

from __future__ import annotations

import json
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / "public" / "models"
CATALOG = ROOT / "src" / "data" / "starterCatalog.json"
BED = 180.0


def bounds_from_binary(data: bytes) -> tuple[float, float, float, int]:
    if len(data) < 84:
        raise ValueError("file too small")
    n = struct.unpack_from("<I", data, 80)[0]
    expected = 84 + n * 50
    if len(data) != expected:
        raise ValueError(f"size mismatch: got {len(data)} expected {expected} (tris={n})")
    minx = miny = minz = float("inf")
    maxx = maxy = maxz = float("-inf")
    for i in range(n):
        base = 84 + i * 50 + 12
        for v in range(3):
            o = base + v * 12
            x, y, z = struct.unpack_from("<3f", data, o)
            minx, maxx = min(minx, x), max(maxx, x)
            miny, maxy = min(miny, y), max(maxy, y)
            minz, maxz = min(minz, z), max(maxz, z)
    return maxx - minx, maxy - miny, maxz - minz, n


def main() -> int:
    catalog = json.loads(CATALOG.read_text())
    assert len(catalog) == 15, f"expected 15 catalog entries, got {len(catalog)}"
    errors = []
    for entry in catalog:
        path = MODELS / entry["filename"]
        if not path.exists():
            errors.append(f"missing {path}")
            continue
        data = path.read_bytes()
        # Reject ASCII solid header-only without binary layout
        try:
            w, d, h, n = bounds_from_binary(data)
        except ValueError as e:
            errors.append(f"{path.name}: {e}")
            continue
        if n < 4:
            errors.append(f"{path.name}: too few triangles ({n})")
        if w > BED or d > BED or h > BED:
            errors.append(f"{path.name}: exceeds bed {w:.2f}x{d:.2f}x{h:.2f}")
        cw, cd, ch = (
            entry["dimensions"]["width"],
            entry["dimensions"]["depth"],
            entry["dimensions"]["height"],
        )
        if abs(cw - round(w, 2)) > 0.05 or abs(cd - round(d, 2)) > 0.05 or abs(ch - round(h, 2)) > 0.05:
            errors.append(
                f"{path.name}: catalog dims {cw}x{cd}x{ch} != actual {round(w,2)}x{round(d,2)}x{round(h,2)}"
            )
        print(f"OK {path.name:28s} {w:6.2f}×{d:6.2f}×{h:6.2f} mm  tris={n}")

    stl_files = sorted(MODELS.glob("*.stl"))
    if len(stl_files) != 15:
        errors.append(f"expected 15 stl files, found {len(stl_files)}")

    if errors:
        print("\nFAILURES:", file=sys.stderr)
        for e in errors:
            print(f"  - {e}", file=sys.stderr)
        return 1
    print("\nAll 15 starter STLs verified.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
