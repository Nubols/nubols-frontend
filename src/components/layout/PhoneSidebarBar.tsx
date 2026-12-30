import { MoreHorizontal, Search, Settings, SquarePen } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button, IconButton } from '#nubols/components/ui/button'
import { HoverMenu, type HoverMenuItem } from '#nubols/components/ui/hover-menu'
import { Popover, PopoverContent, PopoverTrigger } from '#nubols/components/ui/popover'
import { cn } from '#nubols/lib/utils'

const tabClassName = (active: boolean) => cn(
  'h-auto min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl border-0 px-0.5 py-2 [&_svg]:size-5',
  active ? 'bg-[var(--color-surface-selected)] text-[var(--color-text-primary)]' : 'text-[var(--color-text-muted)]',
)
const Tab = ({ icon, label }: { icon: ReactNode; label: string }) => <>
  <span aria-hidden="true">{icon}</span><span className="w-full truncate text-center text-ui-xs font-medium leading-4">{label}</span>
</>

/** The sidebar's pages, menu, settings, search and new session on a phone: at the bottom, in reach of the thumb. */
export function PhoneSidebarBar({ pages, machine, menu, onMenuDone, onSettings, onSearch, onNew }: {
  pages: { id: string; label: string; icon: ReactNode; active: boolean; onSelect: () => void }[]
  /** The name of the device this app runs on. */
  machine: string
  menu: HoverMenuItem[]
  onMenuDone: () => void
  onSettings: () => void
  onSearch: () => void
  onNew: () => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  return (
    <div className="flex shrink-0 flex-col gap-2 border-t border-[var(--color-border-default)] px-3 pt-2 pb-[max(var(--page-edge),env(safe-area-inset-bottom))]">
      <nav aria-label="Pages" className="flex gap-1">
        {pages.map(page => (
          <Button key={page.id} variant="ghost" aria-current={page.active ? 'page' : undefined} onClick={page.onSelect} className={tabClassName(page.active)}>
            <Tab icon={page.icon} label={page.label} />
          </Button>
        ))}
        <Popover open={menuOpen} onOpenChange={setMenuOpen}>
          <PopoverTrigger asChild>
            <Button variant="ghost" className={tabClassName(menuOpen)}><Tab icon={<MoreHorizontal />} label="More" /></Button>
          </PopoverTrigger>
          <PopoverContent side="top" align="end" sideOffset={8} className="w-56 p-1.5"
            // Settings, opened from here, may already hold the focus.
            onCloseAutoFocus={event => { if (document.activeElement?.closest('[aria-modal="true"]')) event.preventDefault() }}>
            <div className="mb-1 border-b border-[var(--color-border-subtle)] px-2 py-2">
              <p className="truncate text-ui-sm font-medium text-[var(--color-text-primary)]">{machine}</p>
            </div>
            <HoverMenu items={menu} onDone={() => { setMenuOpen(false); onMenuDone() }} />
          </PopoverContent>
        </Popover>
      </nav>
      <div className="flex gap-2">
        <IconButton label="Settings" variant="ghost" onClick={onSettings} className="size-12 shrink-0 rounded-full border-0 bg-[var(--color-surface-field)]"><Settings size={20} /></IconButton>
        <Button variant="ghost" data-sidebar-search onClick={onSearch}
          // Exactly like Search's own field, which takes its place.
          className="h-12 min-w-0 flex-1 items-center justify-start gap-[11px] rounded-full border-0 bg-[var(--color-surface-field)] px-4 font-medium [&_svg]:!size-[17px] text-[var(--color-text-muted)]">
          <Search aria-hidden="true" size={17} className="shrink-0" />Search
        </Button>
        <IconButton label="New Session" variant="primary" onClick={onNew} className="size-12 shrink-0 rounded-full"><SquarePen size={20} /></IconButton>
      </div>
    </div>
  )
}
