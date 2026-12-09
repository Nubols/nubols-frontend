import { useState } from 'react'
import { Tabs, TabsList } from '../components/ui/tabs'
import { WorkspaceTab } from '../components/ui/workspace-tab'
import { ScrollArea } from '../components/ui/scroll-area'
import { mockWorkspaceTerminals } from '../runtime/mockWorkspace'

/** Host-owned preview slot. Sample output only: never starts a real process. */
export function PreviewTerminal() {
  const [selected, setSelected] = useState(mockWorkspaceTerminals[0].name)
  const terminal = mockWorkspaceTerminals.find(item => item.name === selected)!
  return <section aria-label="Preview terminal" className="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--color-surface-sidebar)]">
    <Tabs value={selected} onValueChange={setSelected} className="min-w-0 shrink-0">
      <TabsList aria-label="Preview terminals" variant="panel" className="flex w-full justify-start rounded-none border-b border-[var(--color-border-subtle)] bg-transparent">
        {mockWorkspaceTerminals.map(item => <WorkspaceTab key={item.name} value={item.name} label={item.name} selected={selected === item.name} />)}
      </TabsList>
    </Tabs>
    <p className="px-3 py-2 text-xs text-[var(--color-text-muted)]">{terminal.description} · {terminal.running ? 'Running' : `Exited ${terminal.exit_code}`} · sample output</p>
    <ScrollArea className="min-h-0 flex-1" viewportClassName="!overflow-x-auto">
      <pre className="min-w-max p-3 font-mono text-sm leading-6 text-[var(--color-text-primary)]">{terminal.output}</pre>
    </ScrollArea>
  </section>
}
