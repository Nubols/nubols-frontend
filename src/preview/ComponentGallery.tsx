import { useState, type ReactNode } from 'react'
import { FileText, MoreHorizontal, Settings, Trash2 } from 'lucide-react'
import {
  Badge, Button, Card, Checkbox, ContextSelect, EmptyState, Field, FormMessage, IconButton,
  Input, LinkButton, LoadingState, ScrollArea, SegmentedControl, StatusBadge, Surface, Switch,
  Tabs, TabsContent, TabsList, TabsTrigger, Textarea, Tooltip, TooltipContent, TooltipProvider,
  TooltipTrigger,
} from '../runtime/primitives'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '../components/ui/alert-dialog'
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader,
  DialogTitle, DialogTrigger,
} from '../components/ui/dialog'
import { CodeBlock } from '../components/ui/code-block'
import { EffortSlider } from '../components/ui/effort-slider'
import { HoverMenu } from '../components/ui/hover-menu'
import { MultiSelect } from '../components/ui/multi-select'
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover'
import { RuntimeModelSelector } from '../components/ui/runtime-model-selector'
import { SearchField } from '../components/ui/search-field'
import { UsageMeter } from '../components/ui/usage-meter'
import { setBorderPreference, useBorderPreference, useThemePreference } from '../theme/theme'
import WorkspaceScreenPreview from './WorkspaceScreenPreview'
import themeCss from '../index.css?raw'

const themes = [
  { value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'system', label: 'System' },
] as const
const borderOptions = [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] as const
const buttonSizes = ['default', 'compact', 'large', 'hero'] as const
const messageTones = ['neutral', 'success', 'warning', 'danger'] as const
const buttonVariants = ['primary', 'secondary', 'recessed', 'glass', 'ghost', 'danger'] as const
const tones = ['neutral', 'info', 'success', 'warning', 'danger'] as const
const options = [{ value: 'workspace', label: 'Workspace' }, { value: 'project', label: 'Project' }]
const toolOptions = [{ value: 'read', label: 'Read files' }, { value: 'search', label: 'Search' }]
const efforts = ['low', 'medium', 'high'] as const
const models = [
  { slug: 'claude-opus-5-5', display_name: 'Claude Opus 5.5', provider: 'anthropic' },
  { slug: 'gpt-5.6-luna', display_name: 'GPT-5.6 Luna', provider: 'openai' },
]
const colorTokens = [...new Set(Array.from(themeCss.matchAll(/^\s*(--color-[\w-]+)\s*:/gm), match => match[1]))]

function Sample({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return (
    <section id={id} className="min-w-0 space-y-3">
      <h2 className="text-base font-semibold">{title}</h2>
      <Card className="space-y-4">{children}</Card>
    </section>
  )
}

export default function ComponentGallery() {
  const { preference: theme, setPreference: setTheme } = useThemePreference()
  const { preference: borders } = useBorderPreference()
  const [scope, setScope] = useState('workspace')
  const [tools, setTools] = useState(['read'])
  const [effort, setEffort] = useState<(typeof efforts)[number]>('medium')
  const [model, setModel] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuResult, setMenuResult] = useState('')

  return (
    <main className="mx-auto max-w-[1520px] space-y-8 px-4 py-8 sm:px-8">
      <header className="space-y-4">
        <h1 className="text-3xl font-semibold">Shared UI components</h1>
        <div className="grid max-w-sm grid-cols-2 gap-4">
          <SegmentedControl ariaLabel="Preview theme" options={themes} value={theme} onValueChange={setTheme} />
          <SegmentedControl ariaLabel="Preview borders" options={borderOptions} value={borders} onValueChange={setBorderPreference} />
        </div>
      </header>
      <WorkspaceScreenPreview />
      <details className="space-y-4">
        <summary className="cursor-pointer text-lg font-semibold">Primitive reference</summary>
        <div className="grid gap-6 md:grid-cols-2">
          <Sample title="Buttons" id="buttons">
            {buttonSizes.map(size => (
              <div key={size} className="flex flex-wrap items-center gap-2">
                <span className="w-16 text-xs">{size}</span>
                {buttonVariants.map(variant => <Button key={variant} variant={variant} size={size}>{variant}</Button>)}
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-2">
              <Button disabled>Disabled</Button>
              <LinkButton href="#colors" radius="marketing-pill">View colors</LinkButton>
              <TooltipProvider delayDuration={150}>
                <Tooltip>
                  <TooltipTrigger asChild><IconButton label="Settings" variant="ghost"><Settings size={16} /></IconButton></TooltipTrigger>
                  <TooltipContent>Settings</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
          </Sample>
          <Sample title="Form controls">
            <Field label="Workspace name" required description="Shown in the sidebar."><Input required placeholder="My workspace" /></Field>
            <Field label="Name with error" error="That name is already in use."><Input defaultValue="Demo" /></Field>
            <Field label="Instructions"><Textarea placeholder="Describe the workflow…" /></Field>
            <Input aria-label="Disabled field" disabled placeholder="Disabled field" />
            <SearchField value={query} onChange={setQuery} placeholder="Search projects" />
            <div className="flex flex-wrap items-center gap-4">
              <Checkbox label="Remember this workspace" defaultChecked />
              <label className="flex items-center gap-2 text-xs"><Switch defaultChecked /> Notifications</label>
            </div>
          </Sample>
          <Sample title="Pickers and contextual menus">
            <div className="grid gap-3 sm:grid-cols-2">
              <ContextSelect value={scope} options={options} onChange={setScope} ariaLabel="Workspace scope" side="bottom" />
              <MultiSelect value={tools} options={toolOptions} onChange={setTools} />
            </div>
            <RuntimeModelSelector models={models} modelOverride={model} onSwitchModel={choice => setModel(choice === 'default' ? null : choice)} reasoningEffort={effort} reasoningEffortOverride={effort} onSwitchReasoningEffort={choice => { if (choice === 'low' || choice === 'medium' || choice === 'high') setEffort(choice) }} />
            <EffortSlider options={efforts} value={effort} onChange={setEffort} label="Reasoning effort" valueText={effort} />
            <div className="flex flex-wrap items-center gap-3">
              <Popover open={menuOpen} onOpenChange={setMenuOpen}>
                <PopoverTrigger asChild><Button><MoreHorizontal size={15} /> Contextual actions</Button></PopoverTrigger>
                <PopoverContent aria-label="Contextual actions" className="min-w-40">
                  <HoverMenu onDone={() => setMenuOpen(false)} items={[
                    { label: 'Rename', icon: <FileText size={14} />, onSelect: () => setMenuResult('Rename selected') },
                    { label: 'Move to', submenu: [{ label: 'Archive', onSelect: () => setMenuResult('Archive selected') }] },
                    { label: 'Unavailable', disabled: true },
                    { label: 'Remove', icon: <Trash2 size={14} />, tone: 'danger', separated: true, onSelect: () => setMenuResult('Remove selected') },
                  ]} />
                </PopoverContent>
              </Popover>
              <span role="status" className="text-xs">{menuResult}</span>
            </div>
          </Sample>
          <Sample title="Tabs and dialogs">
            <Tabs defaultValue="overview">
              <TabsList aria-label="Workspace views">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="files">Files</TabsTrigger>
                <TabsTrigger value="history" disabled>History</TabsTrigger>
              </TabsList>
              <TabsContent value="overview" className="pt-2 text-xs">Workspace overview</TabsContent>
              <TabsContent value="files" className="pt-2 text-xs">Workspace files</TabsContent>
            </Tabs>
            <div className="flex flex-wrap gap-3">
              <Dialog>
                <DialogTrigger asChild><Button>Open dialog</Button></DialogTrigger>
                <DialogContent>
                  <DialogHeader><DialogTitle>Rename workspace</DialogTitle><DialogDescription>Change the name in the sidebar.</DialogDescription></DialogHeader>
                  <Field label="Name"><Input defaultValue="Demo" /></Field>
                  <DialogFooter><DialogClose asChild><Button variant="primary">Done</Button></DialogClose></DialogFooter>
                </DialogContent>
              </Dialog>
              <AlertDialog>
                <AlertDialogTrigger asChild><Button variant="danger">Open confirmation</Button></AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader><AlertDialogTitle>Remove this workspace?</AlertDialogTitle><AlertDialogDescription>This is a preview. No workspace will be removed.</AlertDialogDescription></AlertDialogHeader>
                  <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction variant="danger">Remove</AlertDialogAction></AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </Sample>
          <Sample title="Status and feedback">
            <div className="flex flex-wrap gap-2">
              {tones.map(tone => <Badge key={tone} tone={tone}>{tone}</Badge>)}
              <StatusBadge tone="success">Running</StatusBadge>
            </div>
            {messageTones.map(tone => <FormMessage key={tone} tone={tone} appearance="surface">{tone} message</FormMessage>)}
            <div className="flex flex-wrap gap-4">{[35, 78, 95].map(percent => <UsageMeter key={percent} label={percent + '% used'} percent={percent} />)}</div>
            <LoadingState label="Loading workspaces…" />
            <EmptyState title="No sessions" description="Start a chat to see it here." />
          </Sample>
          <Sample title="Surfaces, scrolling and code">
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
              {(['panel', 'settings', 'raised', 'recessed', 'glass', 'glass-subtle'] as const).map(variant => <Surface key={variant} variant={variant}>{variant}</Surface>)}
            </div>
            <ScrollArea className="h-24">
              <ul className="space-y-2 py-2 text-xs">{Array.from({ length: 10 }, (_, index) => <li key={index}>Session {index + 1}</li>)}</ul>
            </ScrollArea>
            <CodeBlock code="nubols --help" language="bash" />
          </Sample>
        </div>
      </details>
      <Sample title="Color variables" id="colors">
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {colorTokens.map(token => (
            <li key={token} className="flex min-w-0 items-center gap-2">
              <span className="size-7 shrink-0 rounded border border-[var(--color-border-strong)]" style={{ backgroundColor: 'var(' + token + ')' }} />
              <code className="break-all text-xs">{token}</code>
            </li>
          ))}
        </ul>
      </Sample>
    </main>
  )
}
