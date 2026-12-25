import { createElement, useMemo, useRef, useState, type ReactNode } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { Bot, ChevronRight, FileText, FolderCog, List, type LucideIcon } from 'lucide-react'
import { capabilityMetadata } from '../ui/capability-metadata'
import { OverflowText } from '#nubols/components/ui/overflow-text'
import { ScrollArea } from '#nubols/components/ui/scroll-area'
import { toolIconFor } from '../ui/tool-icons'
import type { SystemPromptPayload } from '#nubols/lib/api'
import { contextSections, lineCount, toolSections, type PromptSection } from '#nubols/lib/systemPromptSections'
import { cn } from '#nubols/lib/utils'
import { NumberedCodeContent } from './NumberedCodeContent'

const icons: Record<string, LucideIcon> = {
  instructions: List,
  agent: Bot,
  session: FolderCog,
  project: FileText,
  rules: capabilityMetadata.rules.icon,
  skills: capabilityMetadata.skills.icon,
  mcps: capabilityMetadata.mcps.icon,
}
const iconFor = (section: PromptSection) => section.kind === 'tool' ? toolIconFor(section.title) : icons[section.kind] ?? FileText

/** Everything the model is sent before the chat, one row per piece; a row opens to its text. */
export function SystemPromptSections({ payload }: { payload: SystemPromptPayload }) {
  const context = useMemo(() => contextSections(payload), [payload])
  const tools = useMemo(() => toolSections(payload.tools), [payload])
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set())
  const toggle = (ids: string[], expand: boolean) => setOpen(current => {
    const next = new Set(current)
    for (const id of ids) if (expand) next.add(id); else next.delete(id)
    return next
  })
  const group = (title: string, sections: PromptSection[]) => (
    <SectionGroup title={title} count={sections.length} expanded={sections.every(section => open.has(section.id))}
      onToggleAll={expand => toggle(sections.map(section => section.id), expand)}>
      {sections.map(section => <PromptSectionRow key={section.id} section={section} open={open.has(section.id)}
        onToggle={() => toggle([section.id], !open.has(section.id))} />)}
    </SectionGroup>
  )
  return (
    // The titles that stay in view would cover a scrollbar.
    <ScrollArea className="min-h-0 min-w-0 flex-1" viewportClassName="[&>div]:!block" scrollbarClassName="hidden">
      {group('Context', context)}
      {tools.length > 0 && group('Tools', tools)}
    </ScrollArea>
  )
}

function SectionGroup({ title, count, expanded, onToggleAll, children }: {
  title: string; count: number; expanded: boolean; onToggleAll: (expand: boolean) => void; children: ReactNode
}) {
  return (
    <section aria-label={title} className="pb-3">
      <div className="flex h-(--control-height-lg) items-center gap-2 pl-3 pr-1.5">
        <h3 className="text-ui-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">{title}</h3>
        <span className="text-ui-xs tabular-nums text-[var(--color-text-disabled)]">{count}</span>
        <button type="button" onClick={() => onToggleAll(!expanded)}
          className="ml-auto cursor-pointer rounded-md px-1.5 py-1 text-ui-xs text-[var(--color-text-muted)] outline-none transition-colors hover:text-[var(--color-text-primary)] focus-visible:ring-1 focus-visible:ring-[var(--focus-ring-color)]">
          {expanded ? 'Collapse all' : 'Expand all'}
        </button>
      </div>
      <div className="border-y border-[var(--color-border-subtle)] [&>*+*]:border-t [&>*+*]:border-[var(--color-border-subtle)]">{children}</div>
    </section>
  )
}

function PromptSectionRow({ section, open, onToggle }: { section: PromptSection; open: boolean; onToggle: () => void }) {
  const reduceMotion = useReducedMotion()
  const rowRef = useRef<HTMLDivElement>(null)
  const lines = lineCount(section.text)
  const press = () => {
    // Closed from the middle of a long text, its row stays where the pointer is.
    const row = rowRef.current
    const viewport = row?.closest<HTMLElement>('[data-scroll-viewport]')
    if (open && row && viewport && row.getBoundingClientRect().top < viewport.getBoundingClientRect().top) row.scrollIntoView({ block: 'start' })
    onToggle()
  }
  return (
    <div ref={rowRef} data-prompt-section={section.kind}>
      {/* The title stays in view while its text scrolls under it. */}
      <button type="button" aria-expanded={open} onClick={press}
        className={cn('group/section sticky top-0 z-10 flex h-(--control-height-lg) w-full cursor-pointer items-center gap-2 bg-[var(--color-surface-sidebar)] pl-2 pr-3 text-left outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring-color)]',
          open && 'shadow-[inset_0_-1px_0_var(--color-border-subtle)]')}>
        <span aria-hidden="true" className="absolute inset-0 transition-colors group-hover/section:bg-[var(--color-surface-hover)]" />
        <ChevronRight aria-hidden="true" size={14} className={cn('relative shrink-0 text-[var(--color-text-muted)] transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-90')} />
        {createElement(iconFor(section), { 'aria-hidden': true, size: 15, className: 'relative shrink-0 text-[var(--color-text-secondary)]' })}
        <span className="relative max-w-[60%] shrink-0 truncate text-ui-md font-medium text-[var(--color-text-primary)]">{section.title}</span>
        <OverflowText className="relative min-w-0 flex-1 text-ui-xs text-[var(--color-text-muted)]" text={section.detail} />
        <span className="relative shrink-0 text-ui-xs tabular-nums text-[var(--color-text-disabled)]">{lines} {lines === 1 ? 'line' : 'lines'}</span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={reduceMotion ? false : { height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden">
            <NumberedCodeContent content={section.text} language={section.language} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
