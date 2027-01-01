# Kosher Bambu

Kid-safe, iPhone-first Progressive Web App for browsing and sharing printable models to a **Bambu Lab A1 mini** (180×180×180 mm). Looks like a kid-safe Bambu Handy: live **MakerWorld** photos (filtered), optional live **Thingiverse** search, **Pinshape** free STLs, **NASA** & **Smithsonian** packs, a **5,000+ curated** A1 mini catalog, and 1-tap **Send to Printer**.

## Features

- **5,000+ curated MakerWorld models** in a compact `public/curated-makerworld.json` (~2.6 MB raw / ~0.9 MB gzip; fetched at runtime — not inlined in the JS bundle), with printable GLB URLs in a lazy `public/curated-makerworld-glb.json` sidecar, ~50 top popular `.glb` meshes in `public/mw-meshes/`, OSS-resized cover thumbs, and a compiled blocklist so kid-mode filtering stays under ~2 ms even at 5k+ models
- **Pinshape** curated pack (`public/curated-pinshape.json`) of free kid-safe models — viewer STLs at `pinshape.com/stl/file/<id>` (CORS `*`) for direct iPhone Three.js preview + Web Share; live search via `/api/pinshape/*` with curated fallback when Cloudflare blocks datacenter IPs
- **NASA & Space** curated pack (`public/curated-nasa.json`) from [NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources) (public domain)
- **Smithsonian** curated pack (`public/curated-smithsonian.json`) from the [Smithsonian 3D API](https://3d-api.si.edu/api-docs/) (CC0 Open Access) — browser fetches CORS-enabled packages and unpacks watertight `.zip` → `.stl` with `fflate` (no Vercel proxy; SI WAF blocks datacenter IPs)
- **Live MakerWorld** via Vercel Edge proxies (`/api/makerworld/*`), optional **Cloudflare Worker** (`MAKERWORLD_PROXY_URL`) when datacenter IPs are blocked
- **Live Thingiverse** (optional) via `/api/thingiverse/*` when `THINGIVERSE_API_TOKEN` is set — kid UI stays clean if unset
- **Server-side NSFW + keyword filter**, repeated in the browser with the same code (`api/_lib/blocklist.ts`); models removed by hand are listed in `api/_lib/blockedModels.ts` so live search cannot bring them back (plus Parent Mode custom keywords / hidden model IDs on-device)
- **15 offline starter binary STL models** with Three.js canvas thumbnails
- **Model detail**: swipeable photo gallery + interactive 3D on a 180×180 mm build plate
- **Send to Printer**: MakerWorld GLB → binary `.stl`, Thingiverse / Pinshape / NASA / Smithsonian `.stl` → iOS Share Sheet (Companion / BamBuddy)
- **Parent Mode**: PIN, uploads, keywords, hidden IDs, **Live Sources Status**, A1 mini LAN guide — all **IndexedDB**
- **PWA** with offline caching of the app shell, curated catalog, and starter models

## Tech

- Vite + React + TypeScript + Tailwind CSS
- Vercel Serverless/Edge Functions under `api/` (Hobby-friendly)
- Three.js (`STLLoader`, `GLTFLoader`, `STLExporter`, `OrbitControls`)
- IndexedDB via `idb` · `jszip` for MakerWorld GLB packages
- Optional Cloudflare Worker: `cloudflare-worker/worker.js` (copy-paste)

## Develop

```bash
npm install
npm run generate:stls   # regenerate public/models/*.stl + catalog metadata
npm run verify:stls     # validate binary STLs + bed fit
npm run curate:makerworld  # refresh public/curated-makerworld.json (needs MakerWorld API access)
npm run curate:pinshape    # refresh public/curated-pinshape.json (needs cloudscraper for CF)
npm run curate:nasa-smithsonian  # refresh public/curated-nasa.json + curated-smithsonian.json
npm run test:keywords   # kid-safety filter tests
npm run test:catalog    # fail if any saved model is unsafe
npm run purge:catalog   # remove unsafe saved models
npm run dev             # Vite + local /api/* middleware
npm run build
```

Local API proxies are provided by `vite.makerworld-api.ts` (same safety rules as production).

## API routes

| Route | Purpose |
| --- | --- |
| `GET /api/makerworld/search` | Proxied search + kid-safe filter (`keyword`, `category`, `limit`, `offset`); uses Worker when `MAKERWORLD_PROXY_URL` is set; `curatedFallback` on upstream failure |
| `GET /api/makerworld/design?id=` | Design detail, A1 mini profile, signed GLB zip URL |
| `GET /api/makerworld/glb?url=` | GLB `.zip` bytes — **only** `makerworld.bblmw.com` |
| `GET /api/thingiverse/search` | Live Thingiverse search (`q`, `category`, `sort`, `page`, `per_page`) |
| `GET /api/thingiverse/thing?id=` | Thing details, gallery, printable `.stl`/`.3mf` list |
| `GET /api/thingiverse/download?url=&filename=` | Stream STL/3MF — **only** `cdn.thingiverse.com` / `api.thingiverse.com` |
| `GET /api/pinshape/search` | Live Pinshape HTML search + kid-safe filter; `curatedFallback` when Cloudflare blocks |
| `GET /api/pinshape/item?id=` | Pinshape item detail + viewer STL file list (`/stl/file/<id>`) |
| `GET /api/pack-stl?url=&filename=` | **NASA-only fallback** STL proxy (`raw.githubusercontent.com/nasa/…`). Primary path is browser CORS fetch; Smithsonian is never proxied |
| `GET /api/sources/status` | Parent Mode indicators (no secrets) |

## Environment variables (Vercel)

| Name | Required | Purpose |
| --- | --- | --- |
| `THINGIVERSE_API_TOKEN` | No | Enables live Thingiverse search/download |
| `MAKERWORLD_PROXY_URL` | No | Cloudflare Worker base URL for MakerWorld |
| `MAKERWORLD_PROXY_SECRET` | No | Sent as `X-Proxy-Secret` when the Worker requires it |

## Deploy

Connect the GitHub repo to Vercel. Framework: Vite. Output: `dist/`. The `api/` folder deploys as Serverless/Edge Functions automatically.

Do **not** publish via Grok Build — merge to `main` and let Vercel auto-deploy.

See `cloudflare-worker/README.md` for the iPhone copy-paste Worker setup.
