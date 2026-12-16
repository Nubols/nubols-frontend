import { Check } from 'lucide-react'
import { cn } from '#nubols/lib/utils'
import type { CommandOutputItem } from '#nubols/lib/api'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '#nubols/components/ui/tooltip'
import { UsageStat } from './RuntimeCommandSnapshot'
import { useModelName } from '../../dashboard/modelPresentation'
import { sourcePresentation } from '../ui/model-icon-presentation'

interface Choice { value: string; label: string; description?: string }
interface Rule { name?: string; source?: string; scope?: string; overridden?: string[] }

/** Command names and descriptions; the name column fits the longest name, so none is cut. */
export function CommandList({ commands }: { commands: { name: string; description: string }[] }) {
  return (
    <div className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 px-3 pb-2">
      {commands.map(command => (
        <div key={command.name} className="col-span-2 grid grid-cols-subgrid py-1 leading-5 text-[var(--color-text-secondary)]">
          <code className="text-[var(--color-text-primary)]">/{command.name}</code>
          <span className="min-w-0">{command.description}</span>
        </div>
      ))}
    </div>
  )
}

// Agent names are file names ("reviewer"); shown capitalized, switched to as written.
const titleCase = (name: string) => name ? name[0].toUpperCase() + name.slice(1) : name

const pathTooltip = 'max-w-[min(36rem,calc(100vw-2rem))] break-all font-mono'

function Path({ path }: { path: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild><span className="block min-w-0 truncate font-mono text-ui-xs text-[var(--color-text-subtle)]">{path}</span></TooltipTrigger>
      <TooltipContent className={pathTooltip}>{path}</TooltipContent>
    </Tooltip>
  )
}

/** Active rules in the order they apply, each with where it comes from. */
function Rules({ rules }: { rules: Rule[] }) {
  if (rules.length === 0) return <p className="px-3 pb-3 text-[var(--color-text-subtle)]">No active rules.</p>
  return (
    <ol className="space-y-1 px-1.5 pb-2">
      {rules.map((rule, index) => (
        <li key={`${rule.source}-${index}`} className="flex min-w-0 gap-3 rounded-md px-1.5 py-1.5">
          <span className="w-4 shrink-0 text-right tabular-nums leading-5 text-[var(--color-text-subtle)]">{index + 1}</span>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2 leading-5">
              <span className="min-w-0 truncate text-[var(--color-text-primary)]">{rule.name}</span>
              {rule.scope && <span className="shrink-0 rounded bg-white/[0.06] px-1.5 text-ui-xs leading-5 text-[var(--color-text-muted)]">{rule.scope}</span>}
            </div>
            {rule.source && <Path path={rule.source} />}
            {rule.overridden?.map(path => <div key={path} className="flex min-w-0 gap-1.5 text-ui-xs text-[var(--color-text-subtle)]"><span className="shrink-0">Overrides</span><Path path={path} /></div>)}
          </div>
        </li>
      ))}
    </ol>
  )
}

/** The session's agent with its model, effort and tools, and the agents it can switch to. */
function Agents({ output }: { output: CommandOutputItem[] }) {
  const value = (label: string) => output.find(item => item.kind === 'field' && item.label === label)?.values ?? []
  const current = value('Agent')[0] ?? 'Default'
  const [model = '', provider = ''] = value('Model')
  const modelName = useModelName()
  const available = output
    .filter(item => item.kind === 'text' && item.label.startsWith('  '))
    .map(item => item.label.trim().replace(/\s*\(\/agent [^)]*\)$/, ''))
    .filter(Boolean)
  return (
    <div className="space-y-4 px-3 pb-3">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        <UsageStat label="Agent" value={titleCase(current)} detail="This session" />
        <UsageStat label="Model" value={model ? modelName(model) : 'None'} detail={provider ? sourcePresentation(provider, model).label.replace(/ API$/, '') : '—'} />
        <UsageStat label="Effort" value={(value('Effort')[0] ?? '—').replace(/^./, letter => letter.toUpperCase())} detail="Reasoning" />
        <UsageStat label="Tools" value={value('Tools')[0] ?? '0'} detail="Available" />
      </dl>
      {available.length > 0 && (
        <div className="border-t border-[var(--color-border-subtle)] pt-3">
          <div className="pb-2 text-ui-xs text-[var(--color-text-subtle)]">Switch with /agent &lt;name&gt;</div>
          <ul className="flex flex-wrap gap-1.5">
            {available.map(name => {
              const selected = name === current
              return (
                <li key={name} aria-current={selected || undefined} className={cn('flex items-center gap-1 rounded-md px-2 py-1 leading-5',
                  selected ? 'bg-white/[0.08] text-[var(--color-text-primary)]' : 'bg-white/[0.03] text-[var(--color-text-secondary)]')}>
                  {selected && <Check aria-hidden="true" className="size-3 shrink-0" />}
                  {titleCase(name)}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}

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
export function CommandOutput({ command, output, data, content }: { command?: string; output?: CommandOutputItem[]; data: Record<string, unknown>; content: string }) {
  if (command === 'rules' && Array.isArray(data.rules)) return <TooltipProvider delayDuration={300}><Rules rules={data.rules as Rule[]} /></TooltipProvider>
  if (command === 'agents' && output?.some(item => item.kind === 'field' && item.label === 'Model')) return <Agents output={output} />
  const choices = Array.isArray(data.choices) ? data.choices as Choice[] : null
  if (choices && choices.length > 0) {
    return <div className="px-1.5 pb-2"><Choices choices={choices} current={String(data.current ?? '')} usage={typeof data.usage === 'string' ? data.usage : undefined} /></div>
  }
  const items = output?.filter(item => item.kind === 'field' || item.kind === 'heading' || item.kind === 'list' || item.kind === 'text') ?? []
  // The card already has a title, so a heading that opens the result repeats it.
  if (items[0]?.kind === 'heading') items.shift()
  // Only commands (as from /commands): the same list as /help, spacing included.
  if (items.length > 0 && items.every(item => item.kind === 'list')) {
    return <CommandList commands={items.map(item => ({ name: item.label, description: item.values[0] ?? '' }))} />
  }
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
          // A run of listed commands is drawn once, as one list, at its first item.
          if (items[index - 1]?.kind === 'list') return null
          const run: CommandOutputItem[] = []
          for (let next = index; items[next]?.kind === 'list'; next++) run.push(items[next])
          return <div key={index} className="-mx-3"><CommandList commands={run.map(entry => ({ name: entry.label, description: entry.values[0] ?? '' }))} /></div>
        }
        const lines = item.label.split('\n').filter(line => line.trim())
        return lines.map((line, lineIndex) => <TextLine key={`${index}-${lineIndex}`} line={line} />)
      })}
    </div>
    </TooltipProvider>
  )
}
