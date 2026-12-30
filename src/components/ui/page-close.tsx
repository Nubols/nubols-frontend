import { X } from 'lucide-react'
import { forwardRef, useState, type ButtonHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import { usePhone } from '#nubols/hooks/usePhone'
import { IconButton } from './button'

/**
 * The X of a page opened from another, for its header's actions. On phones it
 * stays in the page's top right corner while it scrolls, across from the button
 * that opens the sidebar. A host marks what holds its scrolling page with
 * `data-page-corner`.
 */
export const PageClose = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { label: string }>(function PageClose(props, ref) {
  const phone = usePhone()
  const [page, setPage] = useState<HTMLElement | null>(null)
  if (phone && page) return createPortal(
    <IconButton ref={ref} variant="primary" {...props}
      className="absolute right-4 top-(--page-edge) z-20 size-(--page-button) !rounded-full shadow-[var(--shadow-surface)]"><X size={20} /></IconButton>, page)
  return <>
    <span hidden ref={mark => { if (mark) setPage(mark.closest<HTMLElement>('[data-workspace-surface], [data-page-corner]')) }} />
    <IconButton ref={ref} variant="primary" {...props}><X size={16} /></IconButton>
  </>
})
