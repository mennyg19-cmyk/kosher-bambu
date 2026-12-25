/** Verified App Store links (itunes search + HTTP 200 on apps.apple.com). */
export const PRINTER_BRIDGE_APPS = [
  {
    name: '3D Printer Companion',
    blurb: 'Best for .stl from Kosher Bambu — connect over LAN, slice, and print.',
    url: 'https://apps.apple.com/us/app/3d-printer-companion/id6826910585',
  },
  {
    name: 'BamBuddy',
    blurb: 'Great for pre-sliced .3mf / .gcode jobs over the same LAN connection.',
    url: 'https://apps.apple.com/us/app/bambuddy/id6790214398',
  },
] as const

const STEPS: Array<{ title: string; body: string; links?: typeof PRINTER_BRIDGE_APPS }> = [
  {
    title: 'Add Kosher Bambu to your Home Screen',
    body: 'In Safari, open Kosher Bambu → tap the Share button → Add to Home Screen → Add. Launch it from the new icon like a regular app (works offline for the starter pack and curated catalog).',
  },
  {
    title: 'One-time A1 mini setup (LAN)',
    body: 'On the printer touchscreen: Settings → Network → turn on LAN Only Mode (note the IP). Then Settings → Device → enable Developer Mode so LAN apps can connect. Also note the Access Code shown under Network / LAN — you will enter the IP and Access Code in the iPhone bridge app.',
  },
  {
    title: 'Install an iPhone printer bridge app',
    body: 'Install one of these App Store apps, then add your A1 mini with the printer IP and Access Code. Kosher Bambu shares the printable file; the bridge app talks to the printer on your Wi‑Fi.',
    links: PRINTER_BRIDGE_APPS,
  },
  {
    title: 'Print any model in 2 taps',
    body: 'In Kosher Bambu, open a model → tap Send to Printer → in the iOS Share Sheet pick 3D Printer Companion or BamBuddy → slice (if needed) and start the print on your A1 mini.',
  },
]

interface Props {
  /** Compact header when embedded in Parent Mode */
  embedded?: boolean
  onClose?: () => void
}

export function HowToPrint({ embedded = false, onClose }: Props) {
  return (
    <div className={embedded ? 'flex flex-col gap-3' : 'flex min-h-full flex-col bg-bambu-bg'}>
      {!embedded && (
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-bambu-line/60 bg-bambu-bg/95 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur">
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-bambu-ink shadow-sm"
            aria-label="Close How to Print"
          >
            ←
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold text-bambu-ink">How to Print</h1>
            <p className="text-xs text-bambu-muted">iPhone → A1 mini in a few steps</p>
          </div>
        </header>
      )}

      <div
        className={
          embedded
            ? 'flex flex-col gap-3'
            : 'flex flex-col gap-3 px-4 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]'
        }
      >
        {embedded && (
          <>
            <h2 className="text-base font-bold text-bambu-ink">How to Print</h2>
            <p className="text-sm text-bambu-muted">
              Kid-safe browsing in Kosher Bambu; printing uses your iPhone’s LAN bridge app — no
              cloud account required.
            </p>
          </>
        )}

        {STEPS.map((s, i) => (
          <div key={s.title} className="rounded-2xl bg-white p-4 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wide text-bambu-green">
              Step {i + 1}
            </p>
            <h3 className="mt-1 font-bold text-bambu-ink">{s.title}</h3>
            <p className="mt-1 text-sm leading-relaxed text-bambu-ink/80">{s.body}</p>
            {s.links && (
              <ul className="mt-3 flex flex-col gap-2">
                {s.links.map((app) => (
                  <li key={app.url}>
                    <a
                      href={app.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex flex-col rounded-xl border border-bambu-line/70 bg-bambu-bg/80 px-3 py-2.5 active:scale-[0.99]"
                    >
                      <span className="text-sm font-bold text-bambu-green">{app.name}</span>
                      <span className="text-[11px] leading-snug text-bambu-muted">{app.blurb}</span>
                      <span className="mt-1 text-[10px] font-semibold text-bambu-ink/60">
                        Open in App Store →
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
