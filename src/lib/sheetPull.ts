import { FLICK, HELD, selecting, START } from './drawerSwipe'

/** Something under the finger that takes a drag down itself: a slider, a terminal, a text being written, a list that is not at its top. */
function takesPull(target: EventTarget | null, root: HTMLElement): boolean {
  if (!(target instanceof Element)) return true
  if (target.closest('[data-no-swipe], [role="slider"], input[type="range"], .xterm')) return true
  if (document.activeElement?.contains(target) && document.activeElement.matches('input, textarea, [contenteditable="true"]')) return true
  for (let element: Element | null = target; element && element !== root; element = element.parentElement) {
    if (element.scrollTop > 0 || getComputedStyle(element).touchAction === 'none') return true
  }
  return false
}

/**
 * Closes a sheet that came from the bottom with a pull down: by its title, or
 * while the screen it shows is at its very top. Anywhere else the finger scrolls.
 */
export function sheetPull(root: HTMLElement, sheet: { byTitle: (y: number) => boolean; atTop: () => boolean; move: (down: number) => void; settle: (close: boolean) => void }): () => void {
  let from: { x: number; y: number; time: number } | null = null
  let start: number | null = null
  let last = { y: 0, time: 0, speed: 0 }

  const begin = (event: TouchEvent) => {
    if (start !== null) return cancel() // a second finger
    const touch = event.touches[0]
    const pulls = sheet.byTitle(touch.clientY) || (sheet.atTop() && !takesPull(event.target, root))
    from = event.touches.length === 1 && pulls ? { x: touch.clientX, y: touch.clientY, time: event.timeStamp } : null
  }
  const move = (event: TouchEvent) => {
    const touch = event.touches[0]
    if (from) {
      const x = touch.clientX - from.x, y = touch.clientY - from.y
      // From the first pixel, or the phone starts its own bounce and keeps the finger.
      if (y > Math.abs(x) && event.cancelable) event.preventDefault()
      if (Math.hypot(x, y) < START) return
      const { time } = from
      from = null
      if (y <= Math.abs(x) || !event.cancelable || event.timeStamp - time > HELD || selecting()) return
      start = touch.clientY // it starts where it is, without a jump
      last = { y: start, time: event.timeStamp, speed: 0 }
    }
    if (start === null) return
    event.preventDefault() // no scrolling, no tap at the end
    const elapsed = event.timeStamp - last.time
    if (elapsed > 0) last = { y: touch.clientY, time: event.timeStamp, speed: (touch.clientY - last.y) / elapsed }
    sheet.move(Math.max(0, touch.clientY - start))
  }
  const end = (event: TouchEvent) => {
    if (start !== null) {
      const speed = event.timeStamp - last.time > 100 ? 0 : last.speed // it stopped first
      sheet.settle(Math.abs(speed) > FLICK ? speed > 0 : last.y - start > root.clientHeight / 3)
    }
    start = from = null
  }
  const cancel = () => {
    if (start !== null) sheet.settle(false)
    start = from = null
  }
  root.addEventListener('touchstart', begin, { passive: true })
  root.addEventListener('touchmove', move, { passive: false })
  root.addEventListener('touchend', end)
  root.addEventListener('touchcancel', cancel)
  return () => {
    root.removeEventListener('touchstart', begin)
    root.removeEventListener('touchmove', move)
    root.removeEventListener('touchend', end)
    root.removeEventListener('touchcancel', cancel)
  }
}
