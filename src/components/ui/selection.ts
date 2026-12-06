/** Shared behavior for popup selectors (pickers, dropdowns, option menus). */

/** How a popup list marks its current option. PopoverContent scrolls it into view on open. */
export const SELECTED_OPTION_SELECTOR = '[aria-selected="true"], [aria-checked="true"], [aria-current="true"]'

/**
 * Picks an option in a popup selector. Picking the current option again only
 * closes the popup: there is nothing to change, so a tap on it must still
 * dismiss it. `keepOpen` keeps the popup open after a real change, for popups
 * with more settings below the list.
 */
export function chooseOption({ selected, select, close, keepOpen = false }: {
  selected: boolean
  select: () => void
  close: () => void
  keepOpen?: boolean
}) {
  if (selected) {
    close()
    return
  }
  select()
  if (!keepOpen) close()
}

interface ScrollBox {
  scrollTop: number
  scrollHeight: number
  clientHeight: number
  parentElement: ScrollBox | null
  getBoundingClientRect(): { top: number; height: number }
}

/**
 * Centers `option` in each scrollable ancestor up to and including `root`.
 * Unlike scrollIntoView, it never scrolls the page behind the popup.
 */
export function centerOptionInScrollers(option: ScrollBox, root: ScrollBox) {
  for (let box = option.parentElement; box; box = box.parentElement) {
    const max = box.scrollHeight - box.clientHeight
    if (max > 0) {
      const target = option.getBoundingClientRect()
      const offset = target.top - box.getBoundingClientRect().top + box.scrollTop
      box.scrollTop = Math.round(Math.min(max, Math.max(0, offset - (box.clientHeight - target.height) / 2)))
    }
    if (box === root) break
  }
}

/** Scrolls the current option inside `root`, if any, into view. */
export function revealSelectedOption(root: Element) {
  const option = root.querySelector(SELECTED_OPTION_SELECTOR)
  if (option) centerOptionInScrollers(option as unknown as ScrollBox, root as unknown as ScrollBox)
}
