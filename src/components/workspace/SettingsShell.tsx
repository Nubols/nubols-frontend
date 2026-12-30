import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { X } from 'lucide-react'
import { LayoutGroup, motion, useReducedMotion } from 'framer-motion'
import { cn } from '#nubols/lib/utils'
import { Button, IconButton } from '#nubols/components/ui/button'
import { ScrollArea } from '#nubols/components/ui/scroll-area'
import { SearchField } from '#nubols/components/ui/search-field'
import { TooltipProvider } from '#nubols/components/ui/tooltip'
import { floatingSurfaceVariants } from '../ui/floating-variants'

export interface SettingsSection {
  id: string
  label: string
  group: string
  icon: ReactNode
  /** Other words that find it. */
  keywords?: string
  /** Something waits there: said beside it. */
  notice?: string
}

export interface SettingsShellProps {
  title?: string
  sections: SettingsSection[]
  activeSection: string
  onSectionChange: (section: string) => void
  onClose: () => void
  children: ReactNode
}

/**
 * Shared settings frame for the standalone runtime and Cloud host.
 *
 * The shell owns navigation, sizing, scrolling, and focus-friendly controls;
 * each host owns the actual settings content and persistence. Keeping those
 * responsibilities separate lets Cloud add account/org settings without
 * duplicating the runtime settings layout.
 */
export function SettingsShell({
  title = 'Settings',
  sections,
  activeSection,
  onSectionChange,
  onClose,
  children,
}: SettingsShellProps) {
  const [query, setQuery] = useState('')
  const reduceMotion = useReducedMotion()
  const mobileNav = useRef<HTMLElement>(null)
  const [overflow, setOverflow] = useState({ left: false, right: false })
  useEffect(() => {
    const nav = mobileNav.current
    if (!nav) return
    const update = () => setOverflow({ left: nav.scrollLeft > 1, right: nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 1 })
    const observer = new ResizeObserver(update)
    observer.observe(nav)
    for (const child of nav.children) observer.observe(child)
    nav.addEventListener('scroll', update, { passive: true })
    update()
    return () => { observer.disconnect(); nav.removeEventListener('scroll', update) }
  }, [sections])
  // Opened at a later page, a phone's tabs start out of sight of it.
  useEffect(() => {
    const nav = mobileNav.current
    const tab = nav?.querySelector<HTMLElement>('[aria-current=page]')
    if (nav && tab) nav.scrollLeft = tab.offsetLeft - (nav.clientWidth - tab.offsetWidth) / 2
  }, [activeSection])
  const normalizedQuery = query.trim().toLowerCase()
  const groups = useMemo(() => {
    const visible = normalizedQuery
      ? sections.filter(section => `${section.label} ${section.keywords ?? ''}`.toLowerCase().includes(normalizedQuery))
      : sections
    return visible.reduce<Record<string, SettingsSection[]>>((result, section) => {
      ;(result[section.group] ??= []).push(section)
      return result
    }, {})
  }, [normalizedQuery, sections])

  const noticed = sections.find(section => section.notice && Object.values(groups).flat().includes(section))
  const shell = useRef<HTMLElement>(null)

  return (
    <TooltipProvider delayDuration={250}>
      <section
      ref={shell}
      aria-label={title}
      className="settings-shell ui-border-surface relative flex h-[100dvh] w-full max-w-5xl flex-col overflow-hidden rounded-[var(--radius-large)] bg-[var(--color-surface-overlay)] text-[var(--color-text-primary)] shadow-[var(--shadow-surface)] sm:h-[min(720px,calc(100vh-2rem))] sm:flex-row"
    >
      <header className="flex h-12 max-sm:h-14 shrink-0 items-center px-4 pr-12 sm:hidden">
        <h2 className="text-ui-lg font-semibold text-[var(--color-text-primary)]">{title}</h2>
      </header>

      <aside className="settings-sidebar ui-border-sidebar flex w-full shrink-0 flex-col bg-[var(--color-surface-sidebar)] sm:w-56 sm:p-2">
        <SearchField value={query} onChange={setQuery} label="Search settings" className="hidden sm:flex" />

        <div className="relative border-b border-[var(--color-border-subtle)] sm:hidden">
        <LayoutGroup>
        <nav
          ref={mobileNav}
          aria-label="Settings sections"
          className="flex min-w-0 overflow-x-auto px-4 scrollbar-none"
        >
          {sections.map(section => (
            <Button
              key={section.id}
              variant="ghost"
              aria-current={activeSection === section.id ? 'page' : undefined}
              onClick={() => onSectionChange(section.id)}
              className={cn(
                ' relative h-(--control-height-lg) shrink-0 rounded-none border-0 bg-transparent px-5 text-ui-lg hover:bg-transparent',
                activeSection === section.id
                  ? 'text-[var(--color-text-primary)]'
                  : 'text-[var(--color-text-muted)] hover:bg-transparent hover:text-[var(--color-text-primary)]',
              )}
            >
              {section.label}
              {section.notice && <NoticeDot text={section.notice} />}
              {activeSection === section.id && <motion.span
                layoutId="settings-mobile-tab-underline"
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-[var(--color-text-primary)]"
                transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
              />}
            </Button>
          ))}
        </nav>
        </LayoutGroup>
        <div aria-hidden="true" className={cn('pointer-events-none absolute bottom-0 left-0 top-0 w-10 bg-gradient-to-r from-[var(--color-surface-sidebar)] to-transparent transition-opacity duration-200 motion-reduce:transition-none', overflow.left ? 'opacity-100' : 'opacity-0')} />
        <div aria-hidden="true" className={cn('pointer-events-none absolute bottom-0 right-0 top-0 w-10 bg-gradient-to-l from-[var(--color-surface-sidebar)] to-transparent transition-opacity duration-200 motion-reduce:transition-none', overflow.right ? 'opacity-100' : 'opacity-0')} />
        </div>

        <ScrollArea className="mt-4 hidden min-h-0 flex-1 sm:block">
          <nav aria-label="Settings sections" className="pr-1">
            {Object.entries(groups).map(([group, items]) => (
              <div key={group} className="mb-5 last:mb-0">
                {/* As a machine's name in the sidebar, starting where the icons below do. */}
                <p className="flex h-(--control-height-md) select-none items-center pl-[calc((var(--control-height-md)-15px)/2+0.125rem)] text-ui-md font-medium text-[var(--color-text-disabled)]">
                  {group}
                </p>
                <div className="space-y-0.5">
                  {items.map(section => (
                    <Button
                      key={section.id}
                      variant="ghost"
                      aria-current={activeSection === section.id ? 'page' : undefined}
                      data-settings-section={section.id}
                      onClick={() => onSectionChange(section.id)}
                      className={cn(
                        // Its own icon column and label: no `control` padding or baseline.
                        'ml-0.5 h-(--control-height-md) w-[calc(100%-0.125rem)] items-center justify-start gap-0 p-0 text-left text-ui-sm',
                        activeSection === section.id
                          ? 'bg-[var(--color-surface-selected)] text-[var(--color-text-primary)]'
                          : 'text-[var(--color-text-muted)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]',
                      )}
                    >
                      <span className="flex size-(--control-height-md) shrink-0 items-center justify-center" aria-hidden="true">
                        {section.icon}
                      </span>
                      <span className="truncate pr-2">{section.label}</span>
                      {section.notice && <NoticeDot text={section.notice} className="ml-auto mr-3" />}
                    </Button>
                  ))}
                </div>
              </div>
            ))}
            {Object.keys(groups).length === 0 && (
              <p className="px-2 py-3 text-ui-sm text-[var(--color-text-disabled)]">No settings found.</p>
            )}
          </nav>
        </ScrollArea>
      </aside>

      {noticed?.notice && <Notice key={noticed.id} shell={shell} section={noticed.id} text={noticed.notice} layout={normalizedQuery} />}

      <IconButton
        onClick={onClose}
        label="Close settings"
        variant="ghost"
        className="absolute right-2 top-2 max-sm:top-[9px] z-10 flex h-[var(--control-height-field)] w-[var(--control-height-field)] cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]"
      >
        <X size={16} className="max-sm:size-5" />
      </IconButton>

      {/* The app's thin scrollbar, starting below the close button, which on a
          phone is in the header above (Radix positions it inline, hence the
          important offsets). */}
      <ScrollArea
        className="min-h-0 min-w-0 flex-1 bg-[var(--color-surface-settings)] [--color-control-glass-hover:var(--color-surface-control-hover)] [--color-control-glass:var(--color-surface-control)]"
        viewportClassName="overscroll-contain"
        scrollbarClassName="!top-0 !bottom-0 mr-0.5 sm:!top-12 sm:!bottom-2"
      >
        <div className="w-full p-4 sm:p-8">
          {children}
        </div>
      </ScrollArea>
      </section>
    </TooltipProvider>
  )
}

function NoticeDot({ text, className }: { text: string; className?: string }) {
  return <span className={cn('flex shrink-0 items-center', className)}>
    <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--color-status-info)]" /><span className="sr-only">{text}</span>
  </span>
}

/**
 * A notice, open beside its page in the sidebar for as long as it holds. Only
 * drawn: a real tooltip that stays open would take Escape from Settings.
 */
function Notice({ shell, section, text, layout }: { shell: RefObject<HTMLElement | null>; section: string; text: string; layout: string }) {
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null)
  useEffect(() => {
    const frame = shell.current
    const item = frame?.querySelector<HTMLElement>(`[data-settings-section="${CSS.escape(section)}"]`)
    if (!frame || !item) return
    const update = () => {
      const outer = frame.getBoundingClientRect(), inner = item.getBoundingClientRect()
      setPlace(inner.width ? { left: inner.right - outer.left + 10, top: inner.top - outer.top + inner.height / 2 } : null)
    }
    // Once Settings has finished opening: until then it is drawn smaller.
    const timer = window.setTimeout(update, 300)
    const observer = new ResizeObserver(update)
    observer.observe(frame)
    frame.addEventListener('scroll', update, true)
    return () => { window.clearTimeout(timer); observer.disconnect(); frame.removeEventListener('scroll', update, true) }
  }, [shell, section, layout])
  return place && <div role="status" style={place}
    className={cn(floatingSurfaceVariants({ kind: 'tooltip' }), 'pointer-events-none absolute -translate-y-1/2 whitespace-nowrap text-[var(--color-text-primary)]')}>{text}</div>
}
