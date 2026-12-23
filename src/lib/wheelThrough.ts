import type { WheelEvent } from 'react'

/**
 * For a box floating over a page: the wheel moves the page behind it, unless
 * something in the box under the cursor has more to scroll than fits.
 */
export function wheelThrough(event: WheelEvent<HTMLElement>, page: HTMLElement | null) {
  if (!page || event.defaultPrevented || event.ctrlKey || !event.deltaY) return
  // Menus opened from the box are its React children but not inside it.
  if (!event.currentTarget.contains(event.target as Node)) return
  for (let element = event.target as HTMLElement | null; element && element !== event.currentTarget; element = element.parentElement) {
    if (element.scrollHeight > element.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(element).overflowY)) return
  }
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? page.clientHeight : 1
  page.scrollBy({ top: event.deltaY * unit })
}
