# Kosher Bambu

Kid-safe, iPhone-first Progressive Web App for browsing and sharing printable models to a **Bambu Lab A1 mini** (180×180×180 mm). Built as a lightweight Bambu Handy–style library with **zero backend** — everything persists on-device via IndexedDB.

## Features

- **15 starter binary STL models** across Toys, Desk, Puzzles, Miniatures, and Clips — sized for the A1 mini
- **Interactive Three.js previews** on a 180×180 mm build-plate grid with filament color swatches
- **Strict blocked-keyword filter** (Parent Mode editable) for search, catalog, and uploads
- **Parent Mode** with first-time PIN setup (salted SHA-256), uploads (`.stl` / `.3mf`), hide/edit library, keyword management, and LAN printer setup guide
- **Send to Printer** via the iOS Share Sheet (`navigator.share`) for handoff to 3D Printer Companion or BamBuddy
- **PWA** with offline caching of the app shell and starter models

## Tech

- Vite + React + TypeScript + Tailwind CSS
- Three.js (`STLLoader`, `OrbitControls`)
- IndexedDB via `idb`
- Static deploy on Vercel (`vercel.json`)

## Develop

```bash
npm install
npm run generate:stls   # regenerate public/models/*.stl + catalog metadata
npm run verify:stls     # validate binary STLs + bed fit
npm run dev
npm run build
```

## Deploy

Connect the GitHub repo to Vercel. Output directory is `dist/`. No environment variables or backend required.
