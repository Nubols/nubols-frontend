import { LayoutGroup, motion, useReducedMotion } from 'framer-motion'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { IconButton } from '#nubols/components/ui/button'
import { cn } from '#nubols/lib/utils'

/**
 * Page arrows and up to five page numbers around the current one, the
 * current one underlined. `id` keeps the underline's slide to this pager.
 */
export function Pagination({ id, label, page, pages, onPage, className }: {
  id: string
  label: string
  page: number
  pages: number
  onPage: (page: number) => void
  className?: string
}) {
  const reducedMotion = useReducedMotion()
  const first = Math.max(1, Math.min(page - 2, pages - 4))
  const numbers = Array.from({ length: Math.min(5, pages) }, (_, index) => first + index)
  return (
    <LayoutGroup id={id}>
      <nav aria-label={label} className={cn('flex h-12 shrink-0 items-center justify-center gap-1 pt-2 sm:gap-2', className)}>
        <div className="size-(--control-height-sm)">{page > 1 && <IconButton variant="ghost" size="small" className="rounded-md" label="Previous page" onClick={() => onPage(page - 1)}><ChevronLeft size={16} /></IconButton>}</div>
        {numbers.map(number => (
          <button key={number} type="button" aria-label={`Page ${number}`} aria-current={number === page ? 'page' : undefined} onClick={() => onPage(number)} className={cn('relative grid size-(--control-height-sm) cursor-pointer place-items-center text-xs tabular-nums outline-none transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--color-border-focus)]', number === page ? 'text-[var(--color-text-primary)]' : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]')}>
            {number}
            {number === page && <motion.span
              aria-hidden="true"
              layoutId="selected-page-underline"
              // It slides to another number, not after the pager when that moves (a keyboard).
              layoutDependency={page}
              className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-[var(--color-text-primary)]"
              transition={{ duration: reducedMotion ? 0 : 0.26, ease: [0.22, 1, 0.36, 1] }}
            />}
          </button>
        ))}
        <div className="size-(--control-height-sm)">{page < pages && <IconButton variant="ghost" size="small" className="rounded-md" label="Next page" onClick={() => onPage(page + 1)}><ChevronRight size={16} /></IconButton>}</div>
      </nav>
    </LayoutGroup>
  )
}
