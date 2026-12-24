# MakerWorld Cloudflare Worker (copy-paste)

Use this when Vercel’s datacenter IPs get **403** from MakerWorld. The Worker runs on Cloudflare’s edge and proxies search + design JSON to your Vercel app.

## 1. Create the Worker (iPhone-friendly)

1. Open [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Create Worker**.
2. Name it (e.g. `kosher-bambu-mw`) → **Deploy**.
3. Tap **Edit code**, delete the sample, paste the entire contents of [`worker.js`](./worker.js), then **Save and Deploy**.
4. (Optional) **Settings** → **Variables** → add `PROXY_SECRET` = a long random string.

Your Worker URL looks like: `https://kosher-bambu-mw.<your-subdomain>.workers.dev`

## 2. Smoke-test from Safari

Open:

```
https://kosher-bambu-mw.<your-subdomain>.workers.dev/health
```

You should see JSON with `"makerworldStatus": 200` (good) or `403` (Cloudflare→MakerWorld still blocked — try another account/region).

## 3. Wire Vercel

In the Vercel project → **Settings** → **Environment Variables**:

| Name | Value |
| --- | --- |
| `MAKERWORLD_PROXY_URL` | `https://kosher-bambu-mw.<your-subdomain>.workers.dev` (no trailing slash) |
| `MAKERWORLD_PROXY_SECRET` | Same as Worker `PROXY_SECRET` (if set) |

Redeploy. Kosher Bambu’s `/api/makerworld/search` and `/api/makerworld/design` will call the Worker first. If the Worker is unset or returns non-200, the app falls back to the **1,000+ curated catalog** in `public/curated-makerworld.json`.

## Routes

| Worker path | Upstream |
| --- | --- |
| `GET /health` | Probes MakerWorld (no secret required) |
| `GET /search?keyword=&limit=&offset=` | `…/search-service/select/design2` |
| `GET /design/:id` | `…/design-service/design/:id` |

When `PROXY_SECRET` is set, `/search` and `/design/:id` require header `X-Proxy-Secret`.
