/**
 * iOS zooms the page in when a field with text under 16px takes focus (the
 * code editor's 12px, compact inputs) and leaves it zoomed. maximum-scale=1
 * stops that zoom; on iOS people can still pinch to zoom, since Safari
 * ignores the limit for gestures. Android honours the limit and would lose
 * pinch zoom, so only iOS gets it.
 *
 * Returns a function that restores the page's own viewport.
 */
export function preventIosInputZoom(): () => void {
  if (typeof document === 'undefined' || !isIos()) return () => {}
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')
  if (!meta || /maximum-scale/.test(meta.content)) return () => {}
  const original = meta.content
  meta.content = `${original}, maximum-scale=1`
  return () => { meta.content = original }
}

function isIos(): boolean {
  const { userAgent, maxTouchPoints } = navigator
  // iPadOS reports a Mac; a Mac with a touch screen does not exist.
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)
}
