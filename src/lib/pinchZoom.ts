interface Point { x: number; y: number }
/** How far the image is from the middle of the screen, and its size against the one that fits. */
export interface Zoom extends Point { scale: number }

export const FITS: Zoom = { x: 0, y: 0, scale: 1 }
const LEAST = 0.8 // a little under its size, to feel that it ends there

/** Two fingers went from `from` to `to`: what was between them still is. Points count from the middle of the screen. */
export function pinched(start: Zoom, from: Point, to: Point, ratio: number, most: number): Zoom {
  const scale = Math.min(most, Math.max(LEAST, start.scale * ratio)), grown = scale / start.scale
  return { scale, x: to.x - (from.x - start.x) * grown, y: to.y - (from.y - start.y) * grown }
}

/** Never smaller than it fits, nor away from an edge of the screen it could reach. */
export function settled(zoom: Zoom, image: { width: number; height: number }, screen: { width: number; height: number }): Zoom {
  const scale = Math.max(1, zoom.scale)
  const within = (value: number, size: number, room: number) => {
    const most = Math.max(0, (size * scale - room) / 2)
    return Math.min(most, Math.max(-most, value)) || 0
  }
  return { scale, x: within(zoom.x, image.width, screen.width), y: within(zoom.y, image.height, screen.height) }
}

/** Zooms `image`, centred on the screen, with two fingers anywhere, and moves it with one once it is zoomed. */
export function pinchZoom(image: HTMLElement, size: { width: number; height: number }, screen: { width: number; height: number }, most: number, animate: boolean): () => void {
  let zoom = FITS
  let start: { zoom: Zoom; middle: Point; apart: number; fingers: number } | null = null

  const place = (next: Zoom, moving: boolean) => {
    zoom = next
    image.style.transition = moving && animate ? 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)' : ''
    image.style.transform = zoom.scale === 1 && !zoom.x && !zoom.y ? '' : `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})`
    if (image.parentElement) image.parentElement.style.overflow = zoom.scale > 1 ? 'visible' : ''
  }
  const read = (touches: TouchList) => {
    const [a, b = a] = touches
    return {
      middle: { x: (a.clientX + b.clientX - screen.width) / 2, y: (a.clientY + b.clientY - screen.height) / 2 },
      apart: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
      fingers: Math.min(2, touches.length),
    }
  }
  // Also when a finger comes or goes: the rest carry on from where the image is.
  const begin = (event: TouchEvent) => { start = event.touches.length ? { zoom, ...read(event.touches) } : null }
  const move = (event: TouchEvent) => {
    if (!start || (start.fingers === 1 && zoom.scale <= 1)) return
    if (event.cancelable) event.preventDefault() // neither the page's own zoom nor a tap at the end
    const now = read(event.touches)
    if (start.fingers === 2) place(pinched(start.zoom, start.middle, now.middle, now.apart / start.apart, most), false)
    else place(settled(pinched(start.zoom, start.middle, now.middle, 1, most), size, screen), false)
  }
  const end = (event: TouchEvent) => {
    if (start?.fingers === 2) place(settled(zoom, size, screen), true)
    begin(event)
  }
  document.addEventListener('touchstart', begin, { passive: true })
  document.addEventListener('touchmove', move, { passive: false })
  document.addEventListener('touchend', end)
  document.addEventListener('touchcancel', end)
  return () => {
    document.removeEventListener('touchstart', begin)
    document.removeEventListener('touchmove', move)
    document.removeEventListener('touchend', end)
    document.removeEventListener('touchcancel', end)
    const was = zoom.scale > 1
    place(FITS, true)
    // It shrinks back while the viewer closes: cutting it at once would show.
    if (was && image.parentElement) image.parentElement.style.overflow = 'visible'
  }
}
