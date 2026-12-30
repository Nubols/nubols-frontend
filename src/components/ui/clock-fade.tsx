import { cn } from '#nubols/lib/utils'

/**
 * On an iPhone's web app the page is drawn behind the clock (elsewhere this has
 * no height). Every page has a light one, which leaves the shader in sight
 * (SidebarLayout); a chat, whose text scrolls under the clock, adds a `strong`
 * one of its own color. Elsewhere the title's ground is there (PageTitle).
 */
export function ClockFade({ strong = false }: { strong?: boolean }) {
  return <div aria-hidden="true" className={cn('pointer-events-none absolute inset-x-0 top-0 h-[calc(env(safe-area-inset-top,0px)*1.35)] sm:hidden',
    strong
      ? 'z-10 bg-[linear-gradient(color-mix(in_srgb,var(--color-surface-page)_88%,transparent)_45%,color-mix(in_srgb,var(--color-surface-page)_45%,transparent)_78%,transparent)]'
      : 'z-20 bg-[linear-gradient(color-mix(in_srgb,var(--color-surface-page)_62%,transparent),color-mix(in_srgb,var(--color-surface-page)_48%,transparent)_45%,color-mix(in_srgb,var(--color-surface-page)_18%,transparent)_75%,transparent)]')} />
}
