/** What a swipe moves: a drawer at the left of the screen. */
export interface SwipedDrawer {
  isOpen: () => boolean
  width: () => number
  /** Follows the finger: how much of the drawer shows, in pixels. */
  move: (shown: number) => void
  /** The finger left. */
  settle: (open: boolean) => void
}

const START = 8 // px before a touch is a swipe or a scroll
const HELD = 400 // ms: a finger held still selects text or opens a menu
const FLICK = 0.3 // px/ms that open or close it whatever the distance

const selecting = () => {
  const field = document.activeElement
  if (field instanceof HTMLTextAreaElement || (field instanceof HTMLInputElement && field.type === 'text')) {
    if (field.selectionStart !== field.selectionEnd) return true
  }
  return document.getSelection()?.isCollapsed === false
}

/** Something under the finger that moves sideways itself: a wide table, a slider, a terminal, the cursor of a text being written. */
function movesItself(target: EventTarget | null, root: HTMLElement, direction: 1 | -1): boolean {
  if (!(target instanceof Element)) return true
  if (target.closest('[data-no-swipe], [role="slider"], input[type="range"], [data-workbench-panel], .xterm')) return true
  if (document.activeElement !== document.body && document.activeElement?.contains(target) && document.activeElement.matches('input, textarea, [contenteditable="true"]')) return true
  for (let element: Element | null = target; element && element !== root; element = element.parentElement) {
    const style = getComputedStyle(element)
    if (style.touchAction === 'none') return true
    const more = element.scrollWidth - element.clientWidth
    if (more > 1 && /auto|scroll/.test(style.overflowX) && (direction === 1 ? element.scrollLeft > 0 : element.scrollLeft < more - 1)) return true
  }
  return false
}

/** Opens the drawer with a swipe to the right anywhere in `root`, and closes it with one to the left. */
export function drawerSwipe(root: HTMLElement, drawer: SwipedDrawer): () => void {
  let from: { x: number; y: number; time: number; open: boolean; target: EventTarget | null } | null = null
  let dragging = false
  let swallowing = false
  let shown = 0
  let last = { x: 0, time: 0, speed: 0 }

  const start = (event: TouchEvent) => {
    if (dragging) return stop() // a second finger
    swallowing = false
    const touch = event.touches[0]
    from = event.touches.length === 1
      ? { x: touch.clientX, y: touch.clientY, time: event.timeStamp, open: drawer.isOpen(), target: event.target } : null
  }
  const move = (event: TouchEvent) => {
    if (swallowing) event.preventDefault()
    if (!from) return
    const touch = event.touches[0]
    if (!dragging) {
      const x = touch.clientX - from.x, y = touch.clientY - from.y
      if (Math.hypot(x, y) < START) return
      if (Math.abs(x) < Math.abs(y) * 1.5 || !event.cancelable || movesItself(from.target, root, x > 0 ? 1 : -1)) { from = null; return }
      if (from.open === x > 0 || event.timeStamp - from.time > HELD || selecting()) {
        // Nothing moves sideways here: the browser would go back a page.
        event.preventDefault()
        swallowing = true
        from = null
        return
      }
      dragging = true
      from.x = touch.clientX // it starts where it is, without a jump
      last = { x: touch.clientX, time: event.timeStamp, speed: 0 }
    }
    event.preventDefault() // no scrolling, no tap at the end
    const width = drawer.width(), elapsed = event.timeStamp - last.time
    if (elapsed > 0) last = { x: touch.clientX, time: event.timeStamp, speed: (touch.clientX - last.x) / elapsed }
    shown = Math.min(width, Math.max(0, (from.open ? width : 0) + touch.clientX - from.x))
    drawer.move(shown)
  }
  const end = (event: TouchEvent) => {
    if (dragging) {
      const speed = event.timeStamp - last.time > 100 ? 0 : last.speed // it stopped first
      drawer.settle(Math.abs(speed) > FLICK ? speed > 0 : shown > drawer.width() / 2)
    }
    dragging = false
    from = null
  }
  const stop = () => {
    if (dragging && from) drawer.settle(from.open)
    dragging = false
    from = null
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
