import { Slot } from '@radix-ui/react-slot'
import type { VariantProps } from 'class-variance-authority'
import { forwardRef, useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { usePhone } from '#nubols/hooks/usePhone'
import { cn } from '#nubols/lib/utils'
import { contentContainerVariants, pageHeaderVariants } from './layout-variants'

export interface ContentContainerProps
  extends HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof contentContainerVariants> {
  asChild?: boolean
}

export const ContentContainer = forwardRef<HTMLDivElement, ContentContainerProps>(function ContentContainer(
  { asChild = false, className, gutter, spacing, width, ...props },
  ref,
) {
  const Component = asChild ? Slot : 'div'
  return <Component ref={ref} className={cn(contentContainerVariants({ gutter, spacing, width }), className)} {...props} />
})

const TITLE = 'text-2xl font-semibold text-white/90 max-sm:flex max-sm:h-(--page-button) max-sm:items-center max-sm:justify-center max-sm:px-14 max-sm:text-ui-lg'

export interface PageHeaderProps
  extends Omit<HTMLAttributes<HTMLElement>, 'title'>,
    VariantProps<typeof pageHeaderVariants> {
  eyebrow?: ReactNode
  title: ReactNode
  /** Beside the title, as the choice of a machine. */
  aside?: ReactNode
  description?: ReactNode
  action?: ReactNode
}

/**
 * A page's title. On phones it stays between the round buttons while the page
 * scrolls below it, as in Settings: it is drawn over the page, in what holds its
 * scrolling part (as PageClose). Its ground shows once something is below it.
 */
function PageTitle({ className, children }: { className?: string; children: ReactNode }) {
  const phone = usePhone()
  const mark = useRef<HTMLSpanElement>(null)
  const [page, setPage] = useState<HTMLElement | null>(null)
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    if (!phone || !page) return
    const follow = (event: Event) => {
      if (event.target instanceof HTMLElement && event.target.contains(mark.current)) setScrolled(event.target.scrollTop > 4)
    }
    // A scroll does not bubble, but it can be caught on its way down.
    page.addEventListener('scroll', follow, { capture: true, passive: true })
    return () => page.removeEventListener('scroll', follow, { capture: true })
  }, [phone, page])
  return <>
    <span hidden ref={node => { mark.current = node; if (node) setPage(node.closest<HTMLElement>('[data-page-corner], [data-workspace-surface]')) }} />
    {phone && page
      ? <>
        <div aria-hidden="true" className="h-(--page-button)" />
        {createPortal(<div data-page-title data-scrolled={scrolled || undefined} className="group/title page-heading pointer-events-none absolute inset-x-0 top-0 z-10 h-[calc(var(--page-top)+var(--page-button)+1.25rem)]">
          <span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(color-mix(in_srgb,var(--color-surface-page)_92%,transparent),color-mix(in_srgb,var(--color-surface-page)_82%,transparent)_45%,color-mix(in_srgb,var(--color-surface-page)_40%,transparent)_75%,transparent)] opacity-0 transition-opacity duration-200 group-data-scrolled/title:opacity-100" />
          <h1 className={cn(TITLE, 'absolute inset-x-0 top-(--page-top) [&>*]:pointer-events-auto')}>{children}</h1>
        </div>, page)}
      </>
      : <h1 className={cn(TITLE, className)}>{children}</h1>}
  </>
}

export const PageHeader = forwardRef<HTMLElement, PageHeaderProps>(function PageHeader(
  { action, aside, children, className, description, eyebrow, responsive, spacing, title, ...props },
  ref,
) {
  return (
    <header ref={ref} className={cn(pageHeaderVariants({ responsive, spacing }), className)} {...props}>
      <div className="page-heading min-w-0 max-sm:text-center">
        {eyebrow && <p className="text-ui-xs font-semibold uppercase tracking-[0.2em] text-white/35">{eyebrow}</p>}
        {aside
          ? <div className={cn('flex min-w-0 flex-wrap items-center gap-x-2 max-sm:flex-col max-sm:pb-2', eyebrow && 'mt-1')}><PageTitle>{title}</PageTitle>{aside}</div>
          : <PageTitle className={eyebrow ? 'mt-1' : undefined}>{title}</PageTitle>}
        {description && <p className="mt-1 max-w-3xl text-sm text-white/45 max-sm:mx-auto max-sm:max-w-xs max-sm:text-balance">{description}</p>}
        {children}
      </div>
      {action && <div className="relative z-10 shrink-0 max-sm:self-center">{action}</div>}
    </header>
  )
})
