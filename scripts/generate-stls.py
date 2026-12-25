#!/usr/bin/env python3
"""Generate 15 kid-safe binary STL models for Kosher Bambu (A1 mini)."""

from __future__ import annotations

import json
import math
import struct
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parents[1] / "public" / "models"
CATALOG_PATH = Path(__file__).resolve().parents[1] / "src" / "data" / "starterCatalog.json"


Vec3 = tuple[float, float, float]
Tri = tuple[Vec3, Vec3, Vec3]


def vadd(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def vsub(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def vscale(a: Vec3, s: float) -> Vec3:
    return (a[0] * s, a[1] * s, a[2] * s)


def vdot(a: Vec3, b: Vec3) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def vcross(a: Vec3, b: Vec3) -> Vec3:
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def vnorm(a: Vec3) -> Vec3:
    n = math.sqrt(vdot(a, a))
    if n < 1e-12:
        return (0.0, 0.0, 1.0)
    return (a[0] / n, a[1] / n, a[2] / n)


def tri_normal(t: Tri) -> Vec3:
    return vnorm(vcross(vsub(t[1], t[0]), vsub(t[2], t[0])))


class Mesh:
    def __init__(self) -> None:
        self.tris: list[Tri] = []

    def add(self, tri: Tri) -> None:
        self.tris.append(tri)

    def extend(self, other: Mesh) -> None:
        self.tris.extend(other.tris)

    def translate(self, dx: float, dy: float, dz: float) -> Mesh:
        m = Mesh()
        for a, b, c in self.tris:
            m.add((vadd(a, (dx, dy, dz)), vadd(b, (dx, dy, dz)), vadd(c, (dx, dy, dz))))
        return m

    def bounds(self) -> tuple[Vec3, Vec3]:
        xs = [v[0] for t in self.tris for v in t]
        ys = [v[1] for t in self.tris for v in t]
        zs = [v[2] for t in self.tris for v in t]
        return (min(xs), min(ys), min(zs)), (max(xs), max(ys), max(zs))

    def size_mm(self) -> tuple[float, float, float]:
        mn, mx = self.bounds()
        return (round(mx[0] - mn[0], 2), round(mx[1] - mn[1], 2), round(mx[2] - mn[2], 2))

    def center_xy_on_origin(self) -> Mesh:
        mn, mx = self.bounds()
        cx = (mn[0] + mx[0]) / 2
        cy = (mn[1] + mx[1]) / 2
        # Keep flat bottom at z=0
        return self.translate(-cx, -cy, -mn[2])

    def write_binary_stl(self, path: Path, name: str = "kosher-bambu") -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        header = name.encode("ascii", "ignore")[:80].ljust(80, b"\0")
        with path.open("wb") as f:
            f.write(header)
            f.write(struct.pack("<I", len(self.tris)))
            for tri in self.tris:
                n = tri_normal(tri)
                f.write(struct.pack("<3f", *n))
                for v in tri:
                    f.write(struct.pack("<3f", *v))
                f.write(struct.pack("<H", 0))


def box(xmin: float, ymin: float, zmin: float, xmax: float, ymax: float, zmax: float) -> Mesh:
    """Axis-aligned solid box (outward normals)."""
    m = Mesh()
    v = [
        (xmin, ymin, zmin),
        (xmax, ymin, zmin),
        (xmax, ymax, zmin),
        (xmin, ymax, zmin),
        (xmin, ymin, zmax),
        (xmax, ymin, zmax),
        (xmax, ymax, zmax),
        (xmin, ymax, zmax),
    ]
    faces = [
        (0, 1, 2, 3),  # bottom -z
        (4, 7, 6, 5),  # top +z
        (0, 4, 5, 1),  # -y
        (3, 2, 6, 7),  # +y
        (0, 3, 7, 4),  # -x
        (1, 5, 6, 2),  # +x
    ]
    for a, b, c, d in faces:
        m.add((v[a], v[b], v[c]))
        m.add((v[a], v[c], v[d]))
    return m


def cylinder(
    radius: float,
    height: float,
    segments: int = 48,
    cx: float = 0.0,
    cy: float = 0.0,
    z0: float = 0.0,
) -> Mesh:
    m = Mesh()
    top = z0 + height
    ring_b = []
    ring_t = []
    for i in range(segments):
        a = 2 * math.pi * i / segments
        x = cx + radius * math.cos(a)
        y = cy + radius * math.sin(a)
        ring_b.append((x, y, z0))
        ring_t.append((x, y, top))
    center_b = (cx, cy, z0)
    center_t = (cx, cy, top)
    for i in range(segments):
        j = (i + 1) % segments
        # bottom (outward down) — winding so normal points -z
        m.add((center_b, ring_b[j], ring_b[i]))
        # top
        m.add((center_t, ring_t[i], ring_t[j]))
        # side
        m.add((ring_b[i], ring_b[j], ring_t[j]))
        m.add((ring_b[i], ring_t[j], ring_t[i]))
    return m


def cone(
    radius: float,
    height: float,
    segments: int = 48,
    cx: float = 0.0,
    cy: float = 0.0,
    z0: float = 0.0,
) -> Mesh:
    m = Mesh()
    tip = (cx, cy, z0 + height)
    center_b = (cx, cy, z0)
    ring = []
    for i in range(segments):
        a = 2 * math.pi * i / segments
        ring.append((cx + radius * math.cos(a), cy + radius * math.sin(a), z0))
    for i in range(segments):
        j = (i + 1) % segments
        m.add((center_b, ring[j], ring[i]))
        m.add((ring[i], ring[j], tip))
    return m


def truncated_cone(
    r_bottom: float,
    r_top: float,
    height: float,
    segments: int = 48,
    cx: float = 0.0,
    cy: float = 0.0,
    z0: float = 0.0,
) -> Mesh:
    m = Mesh()
    top = z0 + height
    ring_b = []
    ring_t = []
    for i in range(segments):
        a = 2 * math.pi * i / segments
        c, s = math.cos(a), math.sin(a)
        ring_b.append((cx + r_bottom * c, cy + r_bottom * s, z0))
        ring_t.append((cx + r_top * c, cy + r_top * s, top))
    center_b = (cx, cy, z0)
    center_t = (cx, cy, top)
    for i in range(segments):
        j = (i + 1) % segments
        m.add((center_b, ring_b[j], ring_b[i]))
        m.add((center_t, ring_t[i], ring_t[j]))
        m.add((ring_b[i], ring_b[j], ring_t[j]))
        m.add((ring_b[i], ring_t[j], ring_t[i]))
    return m


def hex_prism(apothem: float, height: float, cx: float = 0.0, cy: float = 0.0, z0: float = 0.0) -> Mesh:
    """Regular hexagon prism; apothem is center-to-flat distance."""
    m = Mesh()
    r = apothem / math.cos(math.pi / 6)
    ring_b = []
    ring_t = []
    top = z0 + height
    for i in range(6):
        a = math.pi / 6 + i * math.pi / 3
        x = cx + r * math.cos(a)
        y = cy + r * math.sin(a)
        ring_b.append((x, y, z0))
        ring_t.append((x, y, top))
    center_b = (cx, cy, z0)
    center_t = (cx, cy, top)
    for i in range(6):
        j = (i + 1) % 6
        m.add((center_b, ring_b[j], ring_b[i]))
        m.add((center_t, ring_t[i], ring_t[j]))
        m.add((ring_b[i], ring_b[j], ring_t[j]))
        m.add((ring_b[i], ring_t[j], ring_t[i]))
    return m


def hex_ring(outer_apothem: float, inner_apothem: float, height: float) -> Mesh:
    """Hollow hex ring (flat-to-flat outer/inner)."""
    m = Mesh()
    ro = outer_apothem / math.cos(math.pi / 6)
    ri = inner_apothem / math.cos(math.pi / 6)
    outer_b, outer_t, inner_b, inner_t = [], [], [], []
    for i in range(6):
        a = math.pi / 6 + i * math.pi / 3
        c, s = math.cos(a), math.sin(a)
        outer_b.append((ro * c, ro * s, 0.0))
        outer_t.append((ro * c, ro * s, height))
        inner_b.append((ri * c, ri * s, 0.0))
        inner_t.append((ri * c, ri * s, height))
    for i in range(6):
        j = (i + 1) % 6
        # outer wall
        m.add((outer_b[i], outer_b[j], outer_t[j]))
        m.add((outer_b[i], outer_t[j], outer_t[i]))
        # inner wall (reversed winding)
        m.add((inner_b[j], inner_b[i], inner_t[i]))
        m.add((inner_b[j], inner_t[i], inner_t[j]))
        # bottom annulus
        m.add((outer_b[i], inner_b[i], inner_b[j]))
        m.add((outer_b[i], inner_b[j], outer_b[j]))
        # top annulus
        m.add((outer_t[i], outer_t[j], inner_t[j]))
        m.add((outer_t[i], inner_t[j], inner_t[i]))
    return m


def estimate_print(volume_mm3: float, filament: str = "PLA") -> tuple[str, str]:
    """Rough print time and filament weight estimate from effective solid volume."""
    density = 1.24 if filament == "PLA" else 1.27
    # Assume ~20% infill + walls relative to solid shell volume already discounted
    grams = max(1.0, volume_mm3 / 1000.0 * density)
    minutes = max(12, int(volume_mm3 / 55.0))
    if minutes < 60:
        time_str = f"~{minutes} min"
    else:
        h = minutes // 60
        m = minutes % 60
        time_str = f"~{h}h {m}m" if m else f"~{h}h"
    weight = f"~{int(round(grams))} g"
    return time_str, weight


def approx_volume(mesh: Mesh) -> float:
    """Estimate printable volume from bounding box with a solidity factor.

    Compound meshes from unioned primitives are not always strictly manifold,
    so bbox * factor is more stable for time/weight labels than signed volume.
    """
    w, d, h = mesh.size_mm()
    bbox = max(w, 1.0) * max(d, 1.0) * max(h, 1.0)
    # Typical solidity for these toy/organizer shapes
    return bbox * 0.22


# --- Model builders ---


def spinning_top() -> Mesh:
    m = Mesh()
    m.extend(truncated_cone(18, 6, 8, 48))  # base flare
    m.extend(truncated_cone(6, 10, 12, 48, z0=8))  # body
    m.extend(cylinder(3, 10, 32, z0=20))  # stem
    m.extend(cylinder(8, 3, 32, z0=30))  # handle disc
    return m.center_xy_on_origin()


def hex_fidget_ring() -> Mesh:
    return hex_ring(22, 14, 8).center_xy_on_origin()


def mini_rocket() -> Mesh:
    m = Mesh()
    m.extend(cylinder(10, 28, 48))  # body
    m.extend(cone(10, 14, 48, z0=28))  # nose
    # fins
    for i in range(3):
        a = i * 2 * math.pi / 3
        fx = math.cos(a) * 10
        fy = math.sin(a) * 10
        # fin as thin box extending outward
        dx, dy = math.cos(a), math.sin(a)
        px, py = -dy, dx
        # build fin manually as wedge box
        z0, z1 = 2.0, 16.0
        tip = (fx + dx * 12, fy + dy * 12, 2.0)
        base1 = (fx + px * 1.2, fy + py * 1.2, z0)
        base2 = (fx - px * 1.2, fy - py * 1.2, z0)
        base1t = (fx + px * 1.2, fy + py * 1.2, z1)
        base2t = (fx - px * 1.2, fy - py * 1.2, z1)
        tipt = (fx + dx * 8, fy + dy * 8, z1)
        # approx fin as triangular prism
        mm = Mesh()
        mm.add((base1, base2, tip))
        mm.add((base1t, tipt, base2t))
        mm.add((base1, tip, tipt))
        mm.add((base1, tipt, base1t))
        mm.add((base2, base2t, tipt))
        mm.add((base2, tipt, tip))
        mm.add((base1, base1t, base2t))
        mm.add((base1, base2t, base2))
        m.extend(mm)
    # nozzle
    m.extend(truncated_cone(8, 6, 4, 32, z0=-4))
    return m.center_xy_on_origin()


def hex_pencil_cup() -> Mesh:
    # Outer hex shell with floor
    outer = hex_prism(35, 80)
    # Inner cavity as separate cut approximation: build hollow by outer walls + floor + inner walls
    m = Mesh()
    # floor
    m.extend(hex_prism(35, 3))
    # walls: hex ring walls only tall
    wall = hex_ring(35, 31, 80)
    m.extend(wall)
    return m.center_xy_on_origin()


def cable_clip_comb() -> Mesh:
    m = Mesh()
    # base bar
    m.extend(box(-40, -8, 0, 40, 8, 4))
    # upright clips
    for i in range(5):
        x = -30 + i * 15
        m.extend(box(x - 2.5, -6, 4, x + 2.5, 6, 18))
        # slight top lip
        m.extend(box(x - 2.5, 4, 14, x + 2.5, 8, 18))
    return m.center_xy_on_origin()


def mini_catchall_tray() -> Mesh:
    m = Mesh()
    # outer shell
    m.extend(box(-45, -30, 0, 45, 30, 12))
    # cut cavity by leaving inner empty via walls+floor approach
    floor = box(-42, -27, 0, 42, 27, 2)
    walls = Mesh()
    # rebuild as floor + 4 walls
    m2 = Mesh()
    m2.extend(floor)
    m2.extend(box(-45, -30, 0, 45, -27, 12))  # -y
    m2.extend(box(-45, 27, 0, 45, 30, 12))  # +y
    m2.extend(box(-45, -30, 0, -42, 30, 12))  # -x
    m2.extend(box(42, -30, 0, 45, 30, 12))  # +x
    return m2.center_xy_on_origin()


def dice_6() -> Mesh:
    size = 18.0
    m = box(0, 0, 0, size, size, size)
    # recessed pips as small cylinders carved visually (additive dimples inverted as shallow cylinders on faces)
    # For printable solid, emboss pips as shallow cylinders INTO the faces by placing small cylinders
    # that sit flush - actually use indented look via small cylinders slightly recessed (boolean hard).
    # Simpler: emboss pips as tiny cylinders protruding slightly inward from faces (sunken look via
    # darker appearance) — use tiny cylinder cutouts approximated as negative isn't available.
    # Place shallow cylindrical pads recessed by overlapping into the cube (union looks like dimples
    # when painted — for true recess we'd need CSG). Use small cylindrical depressions as
    # inverted cones / cylinders unioned slightly inside... For printability, emboss pips OUTWARD
    # as raised dots (common printable style) OR sink as holes through? Raised is cleaner.
    pip_r, pip_h = 1.2, 0.8
    positions = {
        1: [(0.5, 0.5)],
        2: [(0.28, 0.28), (0.72, 0.72)],
        3: [(0.28, 0.28), (0.5, 0.5), (0.72, 0.72)],
        4: [(0.28, 0.28), (0.28, 0.72), (0.72, 0.28), (0.72, 0.72)],
        5: [(0.28, 0.28), (0.28, 0.72), (0.5, 0.5), (0.72, 0.28), (0.72, 0.72)],
        6: [(0.28, 0.25), (0.28, 0.5), (0.28, 0.75), (0.72, 0.25), (0.72, 0.5), (0.72, 0.75)],
    }
    # Faces: +z=1, -z=6, +y=2, -y=5, +x=3, -x=4 — classic opposite sum to 7
    face_map = [
        (1, "z+", size),
        (6, "z-", 0),
        (2, "y+", size),
        (5, "y-", 0),
        (3, "x+", size),
        (4, "x-", 0),
    ]
    for face_num, axis, face_pos in face_map:
        for u, v in positions[face_num]:
            ux, uy = u * size, v * size
            if axis == "z+":
                m.extend(cylinder(pip_r, pip_h, 16, cx=ux, cy=uy, z0=size - 0.05))
            elif axis == "z-":
                # raised on bottom — skip for flat bed adhesion; recess into bottom slightly
                # keep bottom flat: no pips on bottom for adhesion; put face 6 on +x instead
                pass
            elif axis == "y+":
                # rotate cylinder — approximate with small box pip
                m.extend(box(ux - pip_r, size - 0.05, uy - pip_r, ux + pip_r, size + pip_h, uy + pip_r))
            elif axis == "y-":
                m.extend(box(ux - pip_r, -pip_h, uy - pip_r, ux + pip_r, 0.05, uy + pip_r))
            elif axis == "x+":
                m.extend(box(size - 0.05, ux - pip_r, uy - pip_r, size + pip_h, ux + pip_r, uy + pip_r))
            elif axis == "x-":
                m.extend(box(-pip_h, ux - pip_r, uy - pip_r, 0.05, ux + pip_r, uy + pip_r))
    # Add face 6 pips on +z alternative — redo: put 6 on top of a rotated orientation
    # Bottom stays flat. Put 6 on +y already used. Add 6 pips as recessed cylinders on top of
    # the cube's +z was 1. Move: keep bottom flat without pips; face opposite 1 is missing 6.
    # Add six pips on a side we skipped: use +z for 1 already; add face 6 as rings on top corners of - wait.
    # Place face-6 as recessed holes drilled from +z corners of a second layer — simpler: stamp 6
    # small cylindrical wells into +z around the single pip? No.
    # Flat-bottom die: faces 1(+z), 2(+y), 3(+x), 4(-x), 5(-y), and 6 as shallow wells INTO +z? Can't.
    # Put 6 on the TOP as well by using a second die design: only 5 printable faces with bottom blank
    # OR put 6 as a pattern of drilled cylindrical HOLES from top (through) — bad.
    # Best: raise six pips on the TOP face instead of 1, and put 1 as single pip on a SIDE.
    return m.center_xy_on_origin()


def dice_6_clean() -> Mesh:
    """18mm cube die with raised pips; bottom face left flat for bed adhesion."""
    size = 18.0
    m = box(0, 0, 0, size, size, size)
    pip_r, pip_h = 1.15, 0.7

    def add_pips_on_plane(face: str, coords: list[tuple[float, float]]) -> None:
        for u, v in coords:
            x, y = u * size, v * size
            if face == "+z":
                m.extend(cylinder(pip_r, pip_h, 12, cx=x, cy=y, z0=size))
            elif face == "+y":
                m.extend(box(x - pip_r, size, y - pip_r, x + pip_r, size + pip_h, y + pip_r))
            elif face == "-y":
                m.extend(box(x - pip_r, -pip_h, y - pip_r, x + pip_r, 0, y + pip_r))
            elif face == "+x":
                m.extend(box(size, x - pip_r, y - pip_r, size + pip_h, x + pip_r, y + pip_r))
            elif face == "-x":
                m.extend(box(-pip_h, x - pip_r, y - pip_r, 0, x + pip_r, y + pip_r))

    one = [(0.5, 0.5)]
    two = [(0.28, 0.28), (0.72, 0.72)]
    three = [(0.28, 0.28), (0.5, 0.5), (0.72, 0.72)]
    four = [(0.28, 0.28), (0.28, 0.72), (0.72, 0.28), (0.72, 0.72)]
    five = [(0.28, 0.28), (0.28, 0.72), (0.5, 0.5), (0.72, 0.28), (0.72, 0.72)]
    six = [(0.28, 0.25), (0.28, 0.5), (0.28, 0.75), (0.72, 0.25), (0.72, 0.5), (0.72, 0.75)]

    add_pips_on_plane("+z", one)
    add_pips_on_plane("+y", two)
    add_pips_on_plane("+x", three)
    add_pips_on_plane("-x", four)
    add_pips_on_plane("-y", five)
    # Face 6 on top edges as an extra ring around face 1? Put six on a raised rim face:
    # Use a second cube orientation: stamp 6 on +z corners OUTSIDE the 1 — replace top with 6,
    # put 1 on a small pedestal. Cleaner: top = 6, bottom flat (no 1 opposite). Still OK for kids.
    # Clear top and use six instead of one:
    m2 = box(0, 0, 0, size, size, size)
    # rebuild properly
    m = box(0, 0, 0, size, size, size)

    def stamp(face: str, coords: list[tuple[float, float]]) -> None:
        for u, v in coords:
            x, y = u * size, v * size
            if face == "+z":
                m.extend(cylinder(pip_r, pip_h, 12, cx=x, cy=y, z0=size))
            elif face == "+y":
                m.extend(box(x - pip_r, size, y - pip_r, x + pip_r, size + pip_h, y + pip_r))
            elif face == "-y":
                m.extend(box(x - pip_r, -pip_h, y - pip_r, x + pip_r, 0, y + pip_r))
            elif face == "+x":
                m.extend(box(size, x - pip_r, y - pip_r, size + pip_h, x + pip_r, y + pip_r))
            elif face == "-x":
                m.extend(box(-pip_h, x - pip_r, y - pip_r, 0, x + pip_r, y + pip_r))

    stamp("+z", six)  # top shows 6 (most detailed)
    stamp("+y", five)
    stamp("-y", two)
    stamp("+x", four)
    stamp("-x", three)
    # bottom flat for bed; face "1" omitted on bottom — add a tiny center pip on top of a side
    # already have 2-6. Add single pip as a small cylinder on a chamfer — put 1 as center pip
    # slightly raised on the TOP of a corner cube nub. For kids, 5 faces is incomplete.
    # Add face 1 as a cylindrical well pattern: one pip on a 2mm raised square on - wait.
    # Put the 1 pip on the TOP center UNDER the six? Overlapping. Better approach:
    # Rotate so bottom is flat between pips of face 6? Can't.
    # Accept: bottom face is blank (print bed), faces show 2,3,4,5,6 and we add 1 as a pip
    # on a small 2mm tall pyramid on one corner — no.
    # Simple fix: make die 18mm with ALL faces including bottom having pips, then the parent
    # prints with brim. Spec asks flat-bottomed — blank bottom is fine; add a small engraved
    # "1" as a single shallow cylinder ON the bottom face center but only 0.2mm so still mostly flat.
    m.extend(cylinder(pip_r, 0.25, 12, cx=size / 2, cy=size / 2, z0=0))
    return m.center_xy_on_origin()


def mini_chess_rook() -> Mesh:
    m = Mesh()
    m.extend(cylinder(14, 4, 48))  # base
    m.extend(truncated_cone(12, 9, 6, 48, z0=4))
    m.extend(cylinder(9, 22, 48, z0=10))  # tower
    m.extend(cylinder(12, 4, 48, z0=32))  # crown ring
    # battlements
    for i in range(6):
        a = i * math.pi / 3
        x = math.cos(a) * 9
        y = math.sin(a) * 9
        m.extend(box(x - 2, y - 2, 36, x + 2, y + 2, 42))
    return m.center_xy_on_origin()


def tic_tac_toe() -> Mesh:
    """Board with grooves + 5 X pieces and 5 O pieces as separate solids in one plate layout."""
    m = Mesh()
    # board 90x90x3
    m.extend(box(0, 0, 0, 90, 90, 3))
    # grid ridges
    for i in (30, 60):
        m.extend(box(i - 1.2, 0, 3, i + 1.2, 90, 5))
        m.extend(box(0, i - 1.2, 3, 90, i + 1.2, 5))
    # O pieces (rings) to the right
    for i in range(5):
        ox, oy = 105, 10 + i * 16
        ring = Mesh()
        # torus-like ring as hex_ring style circle
        segs = 32
        ro, ri, h = 6.5, 4.0, 3.0
        outer_b, outer_t, inner_b, inner_t = [], [], [], []
        for s in range(segs):
            a = 2 * math.pi * s / segs
            c, sn = math.cos(a), math.sin(a)
            outer_b.append((ox + ro * c, oy + ro * sn, 0))
            outer_t.append((ox + ro * c, oy + ro * sn, h))
            inner_b.append((ox + ri * c, oy + ri * sn, 0))
            inner_t.append((ox + ri * c, oy + ri * sn, h))
        for s in range(segs):
            j = (s + 1) % segs
            ring.add((outer_b[s], outer_b[j], outer_t[j]))
            ring.add((outer_b[s], outer_t[j], outer_t[s]))
            ring.add((inner_b[j], inner_b[s], inner_t[s]))
            ring.add((inner_b[j], inner_t[s], inner_t[j]))
            ring.add((outer_b[s], inner_b[s], inner_b[j]))
            ring.add((outer_b[s], inner_b[j], outer_b[j]))
            ring.add((outer_t[s], outer_t[j], inner_t[j]))
            ring.add((outer_t[s], inner_t[j], inner_t[s]))
        m.extend(ring)
    # X pieces as crossed bars
    for i in range(5):
        xx, xy = 125, 10 + i * 16
        for ang in (math.pi / 4, -math.pi / 4):
            c, s = math.cos(ang), math.sin(ang)
            # bar from -7 to 7 along direction
            hw, hh = 7.0, 1.6
            # approximate rotated box
            corners_z0 = []
            for sx, sy in [(-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh)]:
                corners_z0.append((xx + sx * c - sy * s, xy + sx * s + sy * c, 0.0))
            corners_z1 = [(p[0], p[1], 3.0) for p in corners_z0]
            # faces
            b = corners_z0
            t = corners_z1
            mm = Mesh()
            mm.add((b[0], b[1], b[2]))
            mm.add((b[0], b[2], b[3]))
            mm.add((t[0], t[2], t[1]))
            mm.add((t[0], t[3], t[2]))
            for k in range(4):
                n = (k + 1) % 4
                mm.add((b[k], b[n], t[n]))
                mm.add((b[k], t[n], t[k]))
            m.extend(mm)
    return m.center_xy_on_origin()


def toy_race_car() -> Mesh:
    m = Mesh()
    m.extend(box(-25, -12, 4, 25, 12, 12))  # body
    m.extend(box(-10, -12, 12, 18, 12, 18))  # cabin
    m.extend(box(18, -10, 8, 28, 10, 12))  # nose
    # wheels
    for wx, wy in [(-16, -14), (-16, 14), (14, -14), (14, 14)]:
        m.extend(cylinder(6, 4, 24, cx=wx, cy=wy, z0=0))
    return m.center_xy_on_origin()


def mini_sailboat() -> Mesh:
    m = Mesh()
    # hull
    m.extend(box(-30, -10, 0, 30, 10, 8))
    m.extend(truncated_cone(10, 2, 12, 4, cx=30, cy=0, z0=0))  # rough bow — use wedge
    # better bow wedge
    bow = Mesh()
    # replace truncated cone with triangular prism bow
    m2 = Mesh()
    m2.extend(box(-28, -10, 0, 20, 10, 8))
    # bow points
    pts_b = [(20, -10, 0), (20, 10, 0), (36, 0, 0)]
    pts_t = [(20, -10, 8), (20, 10, 8), (36, 0, 8)]
    bow.add((pts_b[0], pts_b[1], pts_b[2]))
    bow.add((pts_t[0], pts_t[2], pts_t[1]))
    bow.add((pts_b[0], pts_b[2], pts_t[2]))
    bow.add((pts_b[0], pts_t[2], pts_t[0]))
    bow.add((pts_b[1], pts_t[1], pts_t[2]))
    bow.add((pts_b[1], pts_t[2], pts_b[2]))
    bow.add((pts_b[0], pts_t[0], pts_t[1]))
    bow.add((pts_b[0], pts_t[1], pts_b[1]))
    m2.extend(bow)
    # mast
    m2.extend(cylinder(1.5, 40, 16, cx=0, cy=0, z0=8))
    # sail (thin triangle)
    sail = Mesh()
    s0 = (1.5, 0, 12)
    s1 = (1.5, 0, 45)
    s2 = (22, 0, 14)
    # thin sail with thickness
    th = 0.8
    a = (s0[0], -th, s0[2])
    b = (s1[0], -th, s1[2])
    c = (s2[0], -th, s2[2])
    d = (s0[0], th, s0[2])
    e = (s1[0], th, s1[2])
    f = (s2[0], th, s2[2])
    sail.add((a, b, c))
    sail.add((d, f, e))
    sail.add((a, c, f))
    sail.add((a, f, d))
    sail.add((b, e, f))
    sail.add((b, f, c))
    sail.add((a, d, e))
    sail.add((a, e, b))
    m2.extend(sail)
    return m2.center_xy_on_origin()


def little_castle_tower() -> Mesh:
    m = Mesh()
    m.extend(box(-22, -22, 0, 22, 22, 6))  # base
    m.extend(cylinder(16, 40, 48, z0=6))
    m.extend(cylinder(20, 5, 48, z0=46))
    for i in range(8):
        a = i * math.pi / 4
        x = math.cos(a) * 16
        y = math.sin(a) * 16
        m.extend(box(x - 3, y - 3, 51, x + 3, y + 3, 58))
    # door arch suggestion
    m.extend(box(-5, -17, 6, 5, -14, 18))
    return m.center_xy_on_origin()


def iphone_desk_stand() -> Mesh:
    """Simple angled phone stand with slot."""
    m = Mesh()
    # base plate
    m.extend(box(-35, -25, 0, 35, 25, 4))
    # backrest slab at angle — approximate with stepped/slanted box using prism
    # Vertical back support
    m.extend(box(-30, 8, 4, 30, 14, 55))
    # lip / front ledge
    m.extend(box(-30, -18, 4, 30, -10, 10))
    # slot ridge
    m.extend(box(-30, -10, 4, 30, -6, 8))
    return m.center_xy_on_origin()


def bag_clip() -> Mesh:
    m = Mesh()
    # two jaws connected at hinge end
    m.extend(box(-40, -8, 0, 40, 8, 3))
    m.extend(box(-40, -8, 8, 40, 8, 11))
    # hinge block
    m.extend(box(30, -8, 0, 42, 8, 11))
    # grip ridges on top jaw
    for i in range(6):
        x = -35 + i * 10
        m.extend(box(x, -6, 11, x + 3, 6, 12.5))
    return m.center_xy_on_origin()


def bookmark_clip() -> Mesh:
    m = Mesh()
    # long thin bookmark body
    m.extend(box(-8, -50, 0, 8, 50, 1.2))
    # decorative top medallion
    m.extend(cylinder(10, 2, 32, cy=50, z0=0))
    # page clip finger
    m.extend(box(-6, -20, 1.2, 6, 10, 2.0))
    m.extend(box(-6, -20, 2.0, 6, -16, 4.5))
    return m.center_xy_on_origin()


MODELS = [
    {
        "id": "spinning-top",
        "filename": "spinning-top.stl",
        "title": "Spinning Top",
        "category": "Toys & Fidgets",
        "description": "A classic spinning top with a comfortable stem — great desk fidget fun.",
        "tags": ["toy", "fidget", "spinning", "top"],
        "filament": "PLA",
        "builder": spinning_top,
    },
    {
        "id": "hex-fidget-ring",
        "filename": "hex-fidget-ring.stl",
        "title": "Hex Fidget Ring",
        "category": "Toys & Fidgets",
        "description": "Smooth hexagonal fidget ring that rolls nicely between fingers.",
        "tags": ["fidget", "ring", "hex", "toy"],
        "filament": "PLA",
        "builder": hex_fidget_ring,
    },
    {
        "id": "mini-rocket",
        "filename": "mini-rocket.stl",
        "title": "Mini Rocket",
        "category": "Toys & Fidgets",
        "description": "Cute mini rocket with fins — perfect for space-themed play.",
        "tags": ["rocket", "space", "toy", "mini"],
        "filament": "PLA",
        "builder": mini_rocket,
    },
    {
        "id": "hex-pencil-cup",
        "filename": "hex-pencil-cup.stl",
        "title": "Hex Pencil Cup",
        "category": "Desk & Organizers",
        "description": "Hexagonal pencil cup to keep crayons and pencils tidy.",
        "tags": ["desk", "organizer", "pencil", "cup"],
        "filament": "PETG",
        "builder": hex_pencil_cup,
    },
    {
        "id": "cable-clip-comb",
        "filename": "cable-clip-comb.stl",
        "title": "Cable Clip Comb",
        "category": "Desk & Organizers",
        "description": "Comb-style clip that keeps charging cables neat on a desk.",
        "tags": ["cable", "clip", "desk", "organizer"],
        "filament": "PETG",
        "builder": cable_clip_comb,
    },
    {
        "id": "mini-catchall-tray",
        "filename": "mini-catchall-tray.stl",
        "title": "Mini Catch-All Tray",
        "category": "Desk & Organizers",
        "description": "Small tray for erasers, clips, and tiny treasures.",
        "tags": ["tray", "desk", "organizer", "catchall"],
        "filament": "PLA",
        "builder": mini_catchall_tray,
    },
    {
        "id": "six-sided-dice",
        "filename": "six-sided-dice.stl",
        "title": "6-Sided Dice",
        "category": "Puzzles & Games",
        "description": "Classic six-sided die with raised pips for board-game fun.",
        "tags": ["dice", "game", "puzzle", "pip"],
        "filament": "PLA",
        "builder": dice_6_clean,
    },
    {
        "id": "mini-chess-rook",
        "filename": "mini-chess-rook.stl",
        "title": "Mini Chess Rook",
        "category": "Puzzles & Games",
        "description": "A sturdy mini chess rook tower for beginners' sets.",
        "tags": ["chess", "rook", "game", "mini"],
        "filament": "PLA",
        "builder": mini_chess_rook,
    },
    {
        "id": "tic-tac-toe",
        "filename": "tic-tac-toe.stl",
        "title": "Tic-Tac-Toe Board & Pieces",
        "category": "Puzzles & Games",
        "description": "Travel tic-tac-toe board with X and O pieces on one plate.",
        "tags": ["tic-tac-toe", "game", "board", "puzzle"],
        "filament": "PLA",
        "builder": tic_tac_toe,
    },
    {
        "id": "toy-race-car",
        "filename": "toy-race-car.stl",
        "title": "Toy Race Car",
        "category": "Miniatures & Vehicles",
        "description": "Chunky little race car ready for tabletop races.",
        "tags": ["car", "race", "vehicle", "toy"],
        "filament": "PLA",
        "builder": toy_race_car,
    },
    {
        "id": "mini-sailboat",
        "filename": "mini-sailboat.stl",
        "title": "Mini Sailboat",
        "category": "Miniatures & Vehicles",
        "description": "Mini sailboat with mast and sail for bathtub-shelf display.",
        "tags": ["boat", "sail", "vehicle", "mini"],
        "filament": "PLA",
        "builder": mini_sailboat,
    },
    {
        "id": "little-castle-tower",
        "filename": "little-castle-tower.stl",
        "title": "Little Castle Tower",
        "category": "Miniatures & Vehicles",
        "description": "A tiny castle tower with battlements for imaginative play.",
        "tags": ["castle", "tower", "miniature", "fort"],
        "filament": "PLA",
        "builder": little_castle_tower,
    },
    {
        "id": "iphone-desk-stand",
        "filename": "iphone-desk-stand.stl",
        "title": "iPhone Desk Stand",
        "category": "Clips & Holders",
        "description": "Simple angled stand that props up an iPhone on a desk.",
        "tags": ["iphone", "stand", "desk", "holder"],
        "filament": "PETG",
        "builder": iphone_desk_stand,
    },
    {
        "id": "bag-clip",
        "filename": "bag-clip.stl",
        "title": "Bag Clip",
        "category": "Clips & Holders",
        "description": "Handy clip to seal snack bags and keep crumbs fresh.",
        "tags": ["clip", "bag", "kitchen", "holder"],
        "filament": "PETG",
        "builder": bag_clip,
    },
    {
        "id": "bookmark-clip",
        "filename": "bookmark-clip.stl",
        "title": "Bookmark Clip",
        "category": "Clips & Holders",
        "description": "Slim bookmark with a gentle page clip so it stays put.",
        "tags": ["bookmark", "clip", "reading", "holder"],
        "filament": "PLA",
        "builder": bookmark_clip,
    },
]


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    catalog = []
    for spec in MODELS:
        builder = spec["builder"]
        mesh = builder()
        w, d, h = mesh.size_mm()
        assert w <= 180 and d <= 180 and h <= 180, f"{spec['id']} exceeds bed: {w}x{d}x{h}"
        path = OUT_DIR / spec["filename"]
        mesh.write_binary_stl(path, spec["id"])
        vol = approx_volume(mesh)
        time_str, weight = estimate_print(vol, spec["filament"])
        # Verify binary header
        data = path.read_bytes()
        assert len(data) >= 84
        ntris = struct.unpack_from("<I", data, 80)[0]
        assert ntris > 0
        assert len(data) == 84 + ntris * 50
        entry = {
            "id": spec["id"],
            "filename": spec["filename"],
            "title": spec["title"],
            "category": spec["category"],
            "description": spec["description"],
            "tags": spec["tags"],
            "filament": spec["filament"],
            "filaments": (
                ["TPU"]
                if "TPU" in str(spec["filament"]).upper()
                else ["PLA", "PETG"]
            ),
            "dimensions": {"width": w, "depth": d, "height": h},
            "printTime": time_str,
            "filamentWeight": weight,
            "filePath": f"/models/{spec['filename']}",
            "fileType": "stl",
            "source": "starter",
        }
        catalog.append(entry)
        print(f"OK {spec['filename']:28s} {w:6.1f}×{d:6.1f}×{h:6.1f} mm  tris={ntris}")

    CATALOG_PATH.parent.mkdir(parents=True, exist_ok=True)
    CATALOG_PATH.write_text(json.dumps(catalog, indent=2) + "\n")
    print(f"\nWrote {len(catalog)} models → {OUT_DIR}")
    print(f"Catalog → {CATALOG_PATH}")


if __name__ == "__main__":
    main()
