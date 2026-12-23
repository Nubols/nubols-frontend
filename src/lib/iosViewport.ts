/**
 * iOS can leave the page shifted after the phone is turned, or after the
 * keyboard closes: everything is drawn in place but taps land above it. The
 * app never scrolls the page itself, so once nothing is being typed, any
 * offset is that leftover and is put back.
 */
export function settleViewport(): () => void {
  const viewport = window.visualViewport
  if (!viewport || !window.matchMedia('(pointer: coarse)').matches) return () => {}
  const timers = new Set<number>()
  const typing = () => {
    const field = document.activeElement
    return field instanceof HTMLElement && (field.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(field.tagName))
  }
  const settle = () => {
    if (typing() || viewport.scale !== 1) return
    // Moving away and back makes Safari recompute where taps land, even when
    // it reports no offset.
    window.scrollTo(0, 1)
    window.scrollTo(0, 0)
  }
  // Safari reports the turn before it has laid the page out again.
  const later = () => {
    for (const delay of [50, 350, 800]) {
      const timer = window.setTimeout(() => { timers.delete(timer); settle() }, delay)
      timers.add(timer)
    }
  }
  const turned = window.matchMedia('(orientation: portrait)')
  turned.addEventListener('change', later)
  document.addEventListener('focusout', later)
  return () => {
    turned.removeEventListener('change', later)
    document.removeEventListener('focusout', later)
    timers.forEach(timer => window.clearTimeout(timer))
  }
}
