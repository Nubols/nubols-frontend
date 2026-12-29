/**
 * Where the item held in the sidebar was grabbed: the pointer's distance from
 * its top, and its height. Set when a drag starts. `slip` is how far the
 * pointer moved before that. `y` is where the pointer
 * is, and `slot` the place in its list that a held session last opened.
 */
export const hold: { current: { offset: number; height: number; startY: number; slip: number; list: Element | null; y: number; slot: number } | null } = { current: null }

/**
 * An item's place in the layout, read from the page: dnd-kit's own
 * measurements lag behind when a list changes mid-drag (a session moving
 * into a folder shifts every row below it). Slides in progress, on the item
 * and on the folders around it, are left out, so this is the slot itself.
 */
export function layoutRect(node: HTMLElement) {
  const rect = node.getBoundingClientRect()
  let y = 0
  for (let element: HTMLElement | null = node; element && !element.hasAttribute('data-navigation-sidebar'); element = element.parentElement) {
    const transform = getComputedStyle(element).transform
    if (transform && transform !== 'none') y += new DOMMatrixReadOnly(transform).m42
  }
  return { top: rect.top - y, bottom: rect.bottom - y, left: rect.left, right: rect.right, height: rect.height }
}
