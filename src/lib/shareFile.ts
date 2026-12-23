export async function shareOrDownloadFile(opts: {
  blob: Blob
  fileName: string
  title: string
  text?: string
}): Promise<'shared' | 'downloaded'> {
  const file = new File([opts.blob], opts.fileName, {
    type: opts.blob.type || guessMime(opts.fileName),
  })

  const canShareFiles =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    (!navigator.canShare || navigator.canShare({ files: [file] }))

  if (canShareFiles) {
    try {
      await navigator.share({
        files: [file],
        title: opts.title,
        text: opts.text ?? `Send ${opts.title} to your printer`,
      })
      return 'shared'
    } catch (err) {
      // User cancelled share sheet — don't fall through to download
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err
      }
      // Fall through to download on share failure
    }
  }

  downloadBlob(opts.blob, opts.fileName)
  return 'downloaded'
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

function guessMime(name: string): string {
  const lower = name.toLowerCase()
  if (lower.endsWith('.stl')) return 'model/stl'
  if (lower.endsWith('.3mf')) return 'model/3mf'
  return 'application/octet-stream'
}

export async function fetchModelBlob(filePath: string): Promise<Blob> {
  const res = await fetch(filePath)
  if (!res.ok) throw new Error(`Could not load file (${res.status})`)
  return res.blob()
}
