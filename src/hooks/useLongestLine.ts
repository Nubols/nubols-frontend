import { useLayoutEffect, type RefObject } from 'react'

/** Longer than this, some line fills the width anyway. */
const MAX_LENGTH = 2000

const texts = new Map<Element, HTMLElement>()
let observer: ResizeObserver | null = null

/** The width of the longest line, without the spaces that end it; 0 when it cannot be told. */
function longestLine(element: HTMLElement): number {
  const text = element.firstChild
  if (!(text instanceof Text) || text.length > MAX_LENGTH) return 0
  const range = document.createRange()
  let left = Infinity, right = -Infinity
  for (const word of text.data.matchAll(/\S+/g)) {
    range.setStart(text, word.index)
    range.setEnd(text, word.index + word[0].length)
    for (const rect of range.getClientRects()) { left = Math.min(left, rect.left); right = Math.max(right, rect.right) }
  }
  return right > left ? Math.ceil(right - left) : 0
}

/** All together, before the frame is drawn: one layout for every message on the page. */
function fit(entries: ResizeObserverEntry[]) {
  const elements = entries.flatMap(entry => texts.get(entry.target) ?? [])
  for (const element of elements) element.style.width = ''
  const widths = elements.map(longestLine)
  elements.forEach((element, index) => { if (widths[index]) element.style.width = `${widths[index]}px` })
}

/**
 * Text that wraps is as wide as the room it had, which leaves a gap after its
 * longest line. This makes it as wide as that line: the lines stay the same.
 * `row` is an ancestor as wide as that room, whatever the text's own width.
 */
export function useLongestLine(ref: RefObject<HTMLElement | null>, row: string, text: string) {
  useLayoutEffect(() => {
    const element = ref.current, target = element?.closest(row)
    if (!element || !target || typeof ResizeObserver === 'undefined') return
    observer ??= new ResizeObserver(fit)
    texts.set(target, element)
    observer.observe(target)
    return () => { observer?.unobserve(target); texts.delete(target); element.style.width = '' }
  }, [ref, row, text])
}
