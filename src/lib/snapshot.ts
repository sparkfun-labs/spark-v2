/**
 * Draws an element into a PNG, pictures included. Token and card images come from hosts that send no CORS
 * headers, so each one is fetched through /api/img and swapped in as a data URL for the time of the drawing.
 */
const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = reject
    r.readAsDataURL(blob)
  })

const TRANSPARENT = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='

export async function snapshot(node: HTMLElement): Promise<Blob> {
  const { toBlob } = await import('html-to-image')
  const swaps: [HTMLImageElement, string][] = []
  await Promise.all(
    [...node.querySelectorAll('img')].map(async (img) => {
      const src = img.currentSrc || img.src
      if (!src || src.startsWith('data:') || new URL(src, location.href).origin === location.origin) return
      const res = await fetch(`/api/img?u=${encodeURIComponent(src)}`).catch(() => null)
      if (!res?.ok) return
      const data = await toDataUrl(await res.blob())
      swaps.push([img, img.getAttribute('src') ?? src])
      img.src = data
      await img.decode().catch(() => {})
    }),
  )
  // Entrance animations would restart from their first frame in the copy: they are frozen at their end instead
  node.classList.add('snapshotting')
  try {
    const blob = await toBlob(node, {
      pixelRatio: 2,
      imagePlaceholder: TRANSPARENT,
      filter: (n) => !(n instanceof HTMLElement && n.dataset.snapshot === 'skip'),
    })
    if (!blob) throw new Error('Could not draw this slide')
    return blob
  } finally {
    node.classList.remove('snapshotting')
    for (const [img, src] of swaps) img.src = src
  }
}

/** Copies the element as a PNG; where the clipboard takes no images, downloads it instead. Returns what happened. */
export async function copySnapshot(node: HTMLElement, filename: string): Promise<'copied' | 'downloaded'> {
  const blob = snapshot(node)
  try {
    // The promise keeps the user's click as the gesture Safari asks for
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    return 'copied'
  } catch {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(await blob)
    a.download = filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
    return 'downloaded'
  }
}
