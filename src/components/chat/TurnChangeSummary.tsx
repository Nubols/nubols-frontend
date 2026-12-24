import { ChevronRight, FileCode2 } from 'lucide-react'
import type { WorkspaceChange } from '#nubols/lib/api'
import { parseUnifiedDiff } from '#nubols/lib/toolPresentation'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '#nubols/components/ui/tooltip'

interface ChangedFileSummary {
  path: string
  changeId: string
  additions: number
  removals: number
}

function summarizeFiles(changes: WorkspaceChange[]): ChangedFileSummary[] {
  const files = new Map<string, ChangedFileSummary>()
  for (const change of changes) {
    const summary = files.get(change.path) ?? { path: change.path, changeId: change.id, additions: 0, removals: 0 }
    summary.changeId = change.id
    const lines = parseUnifiedDiff(change.patch ?? '')
    summary.additions += lines.filter(line => line.kind === 'add').length
    summary.removals += lines.filter(line => line.kind === 'remove').length
    files.set(change.path, summary)
  }
  return [...files.values()]
}

export function TurnChangeSummary({
  changes,
  onOpenChange,
}: {
  changes: WorkspaceChange[]
  onOpenChange?: (changeId: string) => void
}) {
  const files = summarizeFiles(changes)
  if (files.length === 0) return null

  const openFirst = () => onOpenChange?.(files[0].changeId)

  return (
    <section aria-label="Files changed in this turn" className="mt-1 mb-1 w-full overflow-hidden rounded-xl bg-[var(--color-surface-panel)]">
      <header className="flex min-h-(--control-height-md) items-center justify-between gap-3 px-3 py-1">
        <span className="text-ui-xs leading-6 font-mono text-white/40 select-none">
          Changed {files.length} {files.length === 1 ? 'file' : 'files'}
        </span>
        {onOpenChange && (
          <button
            type="button"
            onClick={openFirst}
            className="shrink-0 rounded-md bg-transparent text-ui-xs text-white/40 transition-colors hover:bg-transparent hover:text-white/70"
          >
            View changes
          </button>
        )}
      </header>
      <TooltipProvider delayDuration={300}>
        {files.map(file => {
          return (
            <button
              key={file.path}
              type="button"
              data-file-path={file.path}
              onClick={() => onOpenChange?.(file.changeId)}
              disabled={!onOpenChange}
              aria-label={`View diff for ${file.path}`}
              className="group/changed-file block w-full min-w-0 text-left transition-colors hover:bg-[var(--color-surface-hover)] disabled:cursor-default"
            >
              <span className="flex min-h-10 min-w-0 items-center px-3 py-2">
              <span className="icon-row flex w-full min-w-0 gap-2 text-ui-sm">
                <FileCode2 className="shrink-0 text-[var(--color-text-subtle)]" />
                <FilePathLabel path={file.path} />
                <span className="shrink-0 font-mono text-ui-xs text-[var(--color-status-success)]">+{file.additions}</span>
                <span className="shrink-0 font-mono text-ui-xs text-[var(--color-status-danger)]">−{file.removals}</span>
                <ChevronRight className="shrink-0 text-[var(--color-text-disabled)]" />
              </span>
              </span>
            </button>
          )
        })}
      </TooltipProvider>
    </section>
  )
}

// The file name always shows; a long directory is cut from its start, so the
// end of the path (the part that tells files apart) stays readable.
function FilePathLabel({ path }: { path: string }) {
  const slash = path.lastIndexOf('/')
  const directory = slash >= 0 ? path.slice(0, slash + 1) : ''
  const name = slash >= 0 ? path.slice(slash + 1) : path
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="flex min-w-0 flex-1 text-[var(--color-text-secondary)] group-hover/changed-file:text-[var(--color-text-primary)]">
          {directory && (
            <span className="min-w-0 shrink truncate text-[var(--color-text-subtle)] [direction:rtl]">
              <bdi>{directory}</bdi>
            </span>
          )}
          <span className="max-w-full shrink-0 truncate">{name}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-[min(36rem,calc(100vw-2rem))] break-all font-mono">{path}</TooltipContent>
    </Tooltip>
  )
}
