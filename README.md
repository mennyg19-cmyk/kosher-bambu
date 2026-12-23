# Kosher Bambu

Kid-safe, iPhone-first Progressive Web App for browsing and sharing printable models to a **Bambu Lab A1 mini** (180×180×180 mm). Looks like a kid-safe Bambu Handy: live **MakerWorld** photos (filtered), offline starter STLs, and 1-tap **Send to Printer**.

## Features

- **Live MakerWorld kid-safe catalog** via Vercel Edge proxies (`/api/makerworld/*`) plus a **curated real-photo fallback** (~100 A1 mini models with local GLB meshes) when MakerWorld blocks datacenter IPs
- **Server-side NSFW + keyword filter** (plus Parent Mode custom keywords / hidden model IDs on-device)
- **15 offline starter binary STL models** with Three.js canvas thumbnails
- **Model detail**: swipeable photo gallery + interactive 3D (GLB) on a 180×180 mm build plate
- **Send to Printer**: download MakerWorld GLB zip → convert to binary `.stl` in-browser → iOS Share Sheet (Companion / BamBuddy)
- **Parent Mode**: PIN (salted SHA-256), uploads, keyword edits, hide MakerWorld IDs, A1 mini LAN guide — all **IndexedDB**, zero database
- **PWA** with offline caching of the app shell and starter models

## Tech

- Vite + React + TypeScript + Tailwind CSS
- Vercel Serverless Functions under `api/` (Hobby-friendly)
- Three.js (`STLLoader`, `GLTFLoader`, `STLExporter`, `OrbitControls`)
- IndexedDB via `idb` · `jszip` for MakerWorld GLB packages

## Develop

```bash
npm install
npm run generate:stls   # regenerate public/models/*.stl + catalog metadata
npm run verify:stls     # validate binary STLs + bed fit
npm run dev             # Vite + local /api/makerworld middleware
npm run build
```

Local MakerWorld proxies are provided by `vite.makerworld-api.ts` (same safety rules as production).

## API routes

| Route | Purpose |
| --- | --- |
| `GET /api/makerworld/search` | Proxied search + kid-safe filter (`keyword`, `category`, `limit`, `offset`) |
| `GET /api/makerworld/design?id=` | Design detail, A1 mini profile, signed GLB zip URL |
| `GET /api/makerworld/glb?url=` | GLB `.zip` bytes — **only** `makerworld.bblmw.com` |

## Deploy

Connect the GitHub repo to Vercel. Framework: Vite. Output: `dist/`. The `api/` folder deploys as Serverless Functions automatically. No environment variables required.

Do **not** publish via Grok Build — merge to `main` and let Vercel auto-deploy.
