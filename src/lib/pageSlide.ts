import { glide } from './glide'
import { SHEET_EASE, SHEET_MS } from './sheet'

export interface PageSlide {
  /** From 0, the list, to 1, the page. `motion`: at once, as a tap does, or from a finger's speed. */
  place: (shown: number, motion: boolean | number) => void
  /** Goes back to the list, unless a swipe already has, and tells when it is there. */
  leave: (gone: () => void) => () => void
  destroy: () => void
}

/**
 * On phones, a page that comes from the right over the list it was opened from,
 * which moves a little aside. The sidebar's button changes into the arrow back
 * (SidebarLayout). Not through React: it follows a finger.
 */
export function pageSlide(page: HTMLElement, list: HTMLElement | null, still: boolean): PageSlide {
  const layout = page.closest('[data-page-layout]')
  const menu = layout?.querySelector<HTMLElement>('[data-page-menu]'), arrow = layout?.querySelector<HTMLElement>('[data-page-back]')
  // The list's title does not move with it (PageTitle), so it fades as the page's own comes.
  const listTitle = [...layout?.querySelectorAll<HTMLElement>('[data-page-title]') ?? []].find(title => !page.contains(title) && title.parentElement?.contains(page))
  let at = 0, restsAt = 0, resting = 0

  const place: PageSlide['place'] = (shown, motion) => {
    const { ms, ease } = still || motion === false ? { ms: 0, ease: '' }
      : typeof motion === 'number' ? glide((shown - at) * page.clientWidth, motion)
      : { ms: SHEET_MS, ease: `cubic-bezier(${SHEET_EASE.join(',')})` }
    at = shown
    restsAt = performance.now() + ms
    const move = (part: HTMLElement, transform: string) => {
      part.style.transition = ms ? `transform ${ms}ms ${ease}` : 'none'
      part.style.transform = transform
    }
    const fade = (part: HTMLElement | null | undefined, opacity: number) => {
      if (!part) return
      part.style.transition = ms ? `opacity ${ms * 0.6}ms ease-out` : 'none'
      part.style.opacity = String(Math.min(1, Math.max(0, opacity)))
    }
    page.dataset.moving = ''
    move(page, `translateX(${(1 - shown) * 100}%)`)
    if (list) { list.style.visibility = ''; move(list, `translateX(${shown * -30}%)`) }
    fade(page.querySelector('h1'), (shown - 0.4) * 2)
    fade(listTitle, 1 - shown * 1.7)
    fade(menu, 1 - shown)
    fade(arrow, shown)
    window.clearTimeout(resting)
    if (shown === 0 || shown === 1) resting = window.setTimeout(() => {
      // At rest it is no layer of its own, and the list under it is not drawn.
      if (shown === 1) { delete page.dataset.moving; page.style.transform = '' }
      if (list) { list.style.transform = list.style.transition = ''; list.style.visibility = shown === 1 ? 'hidden' : '' }
    }, ms)
  }
  return {
    place,
    leave(gone) {
      if (at !== 0) place(0, true)
      const timer = window.setTimeout(gone, Math.max(0, restsAt - performance.now()))
      return () => window.clearTimeout(timer)
    },
    destroy() {
      window.clearTimeout(resting)
      if (list) list.style.transform = list.style.transition = list.style.visibility = ''
      for (const part of [menu, arrow, listTitle]) if (part) part.style.opacity = part.style.transition = ''
    },
  }
}
