import { Check } from 'lucide-react'
import { cn } from '#nubols/lib/utils'
import type { CommandOutputItem } from '#nubols/lib/api'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '#nubols/components/ui/tooltip'

interface Choice { value: string; label: string; description?: string }

const looksLikePath = (value: string) => value.startsWith('/') || value.startsWith('~/') || /^[A-Za-z]:\\/.test(value)
const problem = /^(Unknown|Invalid|Cannot|No active session|Subagents are not available)/

/** A labelled value, such as "Directory /path"; long paths keep their full text in a tooltip. */
function Field({ label, values }: { label: string; values: string[] }) {
  const text = values.join(' · ')
  const path = values.length === 1 && looksLikePath(text)
  const value = <span className={cn('min-w-0 truncate text-[var(--color-text-primary)]', path && 'font-mono text-ui-xs')}>{text}</span>
  return (
    <div className="flex min-w-0 items-baseline gap-3 py-0.5 leading-5">
      <span className="w-20 shrink-0 text-[var(--color-text-subtle)]">{label}</span>
      {path ? (
        <Tooltip>
          <TooltipTrigger asChild>{value}</TooltipTrigger>
          <TooltipContent className="max-w-[min(36rem,calc(100vw-2rem))] break-all font-mono">{text}</TooltipContent>
        </Tooltip>
      ) : value}
    </div>
  )
}

function TextLine({ line }: { line: string }) {
  const usage = /^Usage:\s*(.+)$/.exec(line.trim())
  if (usage) {
    return <div className="flex min-w-0 items-baseline gap-2 py-0.5 leading-5 text-[var(--color-text-subtle)]">
      <span className="shrink-0">Usage</span>
      <code className="min-w-0 break-words rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-ui-xs text-[var(--color-text-secondary)]">{usage[1]}</code>
    </div>
  }
  const added = /^Added to (safe|unsafe) list: (.+)$/.exec(line.trim())
  if (added) {
    return <div className="flex min-w-0 items-baseline gap-2 py-0.5 leading-5 text-[var(--color-text-secondary)]">
      <span className="shrink-0">Added to the {added[1]} list</span>
      <code className="min-w-0 break-all rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-ui-xs text-[var(--color-text-primary)]">{added[2]}</code>
    </div>
  }
  if (line.startsWith('  ')) {
    const item = line.trim()
    const empty = /^No .*\.$/.test(item)
    return <div className={cn('py-0.5 leading-5', empty ? 'text-[var(--color-text-subtle)]' : 'flex items-center gap-2 text-[var(--color-text-primary)]')}>
      {!empty && <span aria-hidden="true" className="size-1 shrink-0 rounded-full bg-[var(--color-text-subtle)]" />}
      {item}
    </div>
  }
  return <p className={cn('py-0.5 leading-5 break-words', problem.test(line) ? 'text-[var(--color-status-danger)]' : 'text-[var(--color-text-secondary)]')}>{line}</p>
}

/** Options such as /effort or /security without a value: the current one is marked. */
function Choices({ choices, current, usage }: { choices: Choice[]; current: string; usage?: string }) {
  return (
    <div>
      <ul className="space-y-0.5">
        {choices.map(choice => {
          const selected = choice.value === current
          return (
            <li key={choice.value} aria-current={selected || undefined} className={cn('flex items-start gap-2 rounded-md px-2 py-1.5', selected && 'bg-white/[0.05]')}>
              <Check aria-hidden="true" className={cn('mt-0.5 size-3.5 shrink-0', selected ? 'text-[var(--color-text-primary)]' : 'invisible')} />
              <span className="min-w-0">
                <span className={cn('block leading-5', selected ? 'text-[var(--color-text-primary)]' : 'text-[var(--color-text-secondary)]')}>{choice.label}</span>
                {choice.description && <span className="block leading-5 text-[var(--color-text-subtle)]">{choice.description}</span>}
              </span>
            </li>
          )
        })}
      </ul>
      {usage && <div className="px-2 pt-2"><TextLine line={`Usage: ${usage}`} /></div>}
    </div>
  )
}

/**
 * A command result drawn from its structured output: fields as labelled rows,
 * headings as section labels, listed commands, and text lines (usage hints,
 * problems and indented list items get their own look).
 */
export function CommandOutput({ output, data, content }: { output?: CommandOutputItem[]; data: Record<string, unknown>; content: string }) {
  const choices = Array.isArray(data.choices) ? data.choices as Choice[] : null
  if (choices && choices.length > 0) {
    return <div className="px-1.5 pb-2"><Choices choices={choices} current={String(data.current ?? '')} usage={typeof data.usage === 'string' ? data.usage : undefined} /></div>
  }
  const items = output?.filter(item => item.kind === 'field' || item.kind === 'heading' || item.kind === 'list' || item.kind === 'text') ?? []
  // The card already has a title, so a heading that opens the result repeats it.
  if (items[0]?.kind === 'heading') items.shift()
  if (items.length === 0) {
    return <div className="whitespace-pre-wrap break-words px-3 pb-3 leading-5 text-[var(--color-text-secondary)]">{content.trim()}</div>
  }
  return (
    <TooltipProvider delayDuration={300}>
    <div className="px-3 pb-3">
      {items.map((item, index) => {
        if (item.kind === 'field') return <Field key={index} label={item.label} values={item.values} />
        if (item.kind === 'heading') {
          return <div key={index} role="heading" aria-level={4} className="pt-2 pb-1 text-ui-xs font-medium text-[var(--color-text-subtle)] first:pt-0">{item.label.replace(/:$/, '')}</div>
        }
        if (item.kind === 'list') {
          return <div key={index} className="flex min-w-0 gap-3 py-0.5 leading-5 text-[var(--color-text-secondary)]">
            <code className="w-24 shrink-0 truncate text-[var(--color-text-primary)]">/{item.label}</code>
            <span className="min-w-0">{item.values[0]}</span>
          </div>
        }
        const lines = item.label.split('\n').filter(line => line.trim())
        return lines.map((line, lineIndex) => <TextLine key={`${index}-${lineIndex}`} line={line} />)
      })}
    </div>
    </TooltipProvider>
  )
}
