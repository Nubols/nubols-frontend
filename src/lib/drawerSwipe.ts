import { speedometer } from './glide'

/** What a swipe moves: a drawer at one side of the screen. */
export interface SwipedDrawer {
  isOpen: () => boolean
  width: () => number
  /** Follows the finger: how much of the drawer shows, in pixels. */
  move: (shown: number) => void
  /** The finger left, at that speed (px/ms) towards where it goes. */
  settle: (open: boolean, speed: number) => void
}

export const START = 8 // px before a touch is a swipe or a scroll
export const HELD = 400 // ms: a finger held still selects text or opens a menu
export const FLICK = 0.3 // px/ms that open or close it whatever the distance

export const selecting = () => {
  const field = document.activeElement
  if (field instanceof HTMLTextAreaElement || (field instanceof HTMLInputElement && field.type === 'text')) {
    if (field.selectionStart !== field.selectionEnd) return true
  }
  return document.getSelection()?.isCollapsed === false
}

/** Something under the finger that moves sideways itself: a wide table, a slider, the cursor of a text being written. */
function movesItself(target: EventTarget | null, root: HTMLElement, direction: 1 | -1): boolean {
  if (!(target instanceof Element)) return true
  if (target.closest('[data-no-swipe], [role="slider"], input[type="range"]')) return true
  if (document.activeElement !== document.body && document.activeElement?.contains(target) && document.activeElement.matches('input, textarea, [contenteditable="true"]')) return true
  for (let element: Element | null = target; element && element !== root; element = element.parentElement) {
    const style = getComputedStyle(element)
    if (style.touchAction === 'none') return true
    const more = element.scrollWidth - element.clientWidth
    if (more > 1 && /auto|scroll/.test(style.overflowX) && (direction === 1 ? element.scrollLeft > 0 : element.scrollLeft < more - 1)) return true
  }
  return false
}

/** A file with long lines is read back and forth: at its end, one swipe more does nothing. */
const inWideFile = (target: EventTarget | null) => {
  const file = target instanceof Element && target.closest('.cm-scroller')
  return file && file.scrollWidth - file.clientWidth > 1
}

/**
 * Opens the left drawer with a swipe to the right anywhere in `root`, and the
 * right one, when there is one, with a swipe to the left. The opposite closes them.
 */
export function drawerSwipe(root: HTMLElement, left: () => SwipedDrawer | null, right: () => SwipedDrawer | null): () => void {
  let from: { x: number; y: number; time: number; target: EventTarget | null } | null = null
  // `toward` is the direction that opens it.
  let dragged: { drawer: SwipedDrawer; toward: 1 | -1; wasOpen: boolean; x: number } | null = null
  let swallowing = false
  let shown = 0
  const finger = speedometer()

  const drawerFor = (direction: 1 | -1) => {
    const other = right(), sidebar = left()
    if (sidebar?.isOpen()) return direction === -1 ? { drawer: sidebar, toward: 1 as const, wasOpen: true } : null
    if (other?.isOpen()) return direction === 1 ? { drawer: other, toward: -1 as const, wasOpen: true } : null
    if (direction === 1) return sidebar && { drawer: sidebar, toward: 1 as const, wasOpen: false }
    return other && { drawer: other, toward: -1 as const, wasOpen: false }
  }
  const start = (event: TouchEvent) => {
    if (dragged) return stop() // a second finger
    swallowing = false
    const touch = event.touches[0]
    from = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY, time: event.timeStamp, target: event.target } : null
  }
  const move = (event: TouchEvent) => {
    if (swallowing) event.preventDefault()
    const touch = event.touches[0]
    if (from) {
      const x = touch.clientX - from.x, y = touch.clientY - from.y, direction = x > 0 ? 1 : -1
      if (Math.hypot(x, y) < START) return
      const { time, target } = from
      from = null
      if (Math.abs(x) < Math.abs(y) * 1.5 || !event.cancelable || movesItself(target, root, direction)) return
      const found = event.timeStamp - time > HELD || selecting() || inWideFile(target) ? null : drawerFor(direction)
      if (!found) {
        // Nothing moves sideways here: the browser would go back a page.
        event.preventDefault()
        swallowing = true
        return
      }
      dragged = { ...found, x: touch.clientX } // it starts where it is, without a jump
      finger.start(touch.clientX, event.timeStamp)
    }
    if (!dragged) return
    event.preventDefault() // no scrolling, no tap at the end
    const width = dragged.drawer.width()
    finger.move(touch.clientX, event.timeStamp)
    shown = Math.min(width, Math.max(0, (dragged.wasOpen ? width : 0) + (touch.clientX - dragged.x) * dragged.toward))
    dragged.drawer.move(shown)
  }
  const end = (event: TouchEvent) => {
    if (dragged) {
      const speed = finger.speed(event.timeStamp) * dragged.toward
      const open = Math.abs(speed) > FLICK ? speed > 0 : shown > dragged.drawer.width() / 2
      dragged.drawer.settle(open, open ? speed : -speed)
    }
    dragged = from = null
  }
  const stop = () => {
    dragged?.drawer.settle(dragged.wasOpen, 0)
    dragged = from = null
  }
  root.addEventListener('touchstart', start, { passive: true })
  root.addEventListener('touchmove', move, { passive: false })
  root.addEventListener('touchend', end)
  root.addEventListener('touchcancel', stop)
  return () => {
    root.removeEventListener('touchstart', start)
    root.removeEventListener('touchmove', move)
    root.removeEventListener('touchend', end)
    root.removeEventListener('touchcancel', stop)
  }
}
