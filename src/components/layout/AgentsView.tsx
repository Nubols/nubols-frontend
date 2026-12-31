import { EffortSlider } from '../ui/effort-slider'
import { useModelAccent } from '#nubols/hooks/useModelAccent'
import { useDeferredValue, useEffect, useMemo, useRef, useState, useId, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ChevronDown, ChevronsUpDown, Plus, Wrench, RotateCcw } from 'lucide-react'
import { MultiSelect } from '#nubols/components/ui/multi-select'
import { Popover, PopoverContent, PopoverTrigger } from '#nubols/components/ui/popover'
import { chooseOption } from '../ui/selection'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '#nubols/components/ui/tooltip'
import { Button } from '#nubols/components/ui/button'
import { PageClose } from '#nubols/components/ui/page-close'
import { PageDelete, PageNew, PageSave } from '#nubols/components/ui/page-save'
import { PhonePage } from '#nubols/components/ui/phone-page'
import { useComposerHeight } from '#nubols/hooks/useComposerHeight'
import { NARROW_QUERY, usePhone } from '#nubols/hooks/usePhone'
import { DocumentAsideContext } from '#nubols/hooks/documentAside'
import { useMediaQuery } from '#nubols/hooks/useMediaQuery'
import { ContentContainer, PageHeader } from '#nubols/components/ui/layout'
import { HelpHint } from '#nubols/components/ui/help-hint'
import { capabilityHelp } from '#nubols/lib/capabilityHelp'
import { ScrollArea } from '#nubols/components/ui/scroll-area'
import { Switch } from '#nubols/components/ui/switch'
import { useStable } from '#nubols/hooks/useStable'
import { useEdgeFade } from '#nubols/hooks/useEdgeFade'
import { withBaseInstructions, withDraftChanges, draftFromAgent, emptyDraft, isBuiltInAgent, toMarkdown, type AgentChange, type AgentDraft } from '#nubols/lib/agentDocument'
import { useAgentEdits } from '#nubols/hooks/useAgentEdits'
import { ordinaryPolicies, shownPolicy, type ToolPolicies } from '#nubols/lib/toolPolicy'
import { AgentCard } from './AgentCard'
import { AgentIconPicker } from '../ui/agent-icon'
import { ToolPolicyPicker } from '../ui/tool-policy-picker'
import { AgentDeleteButton, DELETE_NOTE } from './AgentDeleteButton'
import { formatName } from './formatName'
import { wheelThrough } from '#nubols/lib/wheelThrough'
import { DocumentAside, DocumentBody, DocumentEditor, DocumentField, DocumentIdentity, DocumentLayout, DocumentPanel, DocumentPanelGroup, DocumentSection } from '#nubols/components/ui/document-editor'
import { SecurityModeSelect } from '#nubols/components/ui/security-mode-select'
import { capabilityMetadata } from '../ui/capability-metadata'
import { ModelIdentity, ModelOption } from '../ui/runtime-metadata'
import { effortLabel, filterModels, MODEL_SEARCH_THRESHOLD, modelDisplayName, modelForSlug, modelName } from '../ui/runtime-metadata-utils'
import { ModelSearchEmpty, ModelSearchField } from '../ui/model-select'
import { Checkbox } from '../ui/form'
import { ChatPanel } from '#nubols/components/layout/ChatPanel'
import { SkeletonWhen } from '#nubols/components/ui/skeleton'
import { PLACEHOLDER_AGENTS } from '#nubols/lib/placeholders'
import { useRemembered } from '#nubols/hooks/useRemembered'
import { deleteCapability, fetchConfigurationDocument, fetchCapabilities, isCapabilityCatalog, runtimeTransport, type AgentInfo, type CapabilityCatalog, type McpInfo, type ModelInfo, type ReasoningEffort, type ReasoningEffortChoice, saveAgent } from '#nubols/lib/api'
import type { RuntimeTransport } from '#nubols/runtime/transport'
import type { ChatMessage } from '#nubols/hooks/useChat'
import { cn } from '#nubols/lib/utils'

interface Props {
  initialCreating?: boolean
  agents: AgentInfo[]
  /** The agents are still loading: the list shows as a skeleton. */
  agentsLoading?: boolean
  mcps: McpInfo[]
  /** The machine whose agents these are; the one in use by default. */
  owner?: RuntimeTransport
  /** Beside the title, to choose another machine. */
  machineMenu?: ReactNode
  /** Why these agents cannot be changed from here: they are only shown. */
  locked?: string
  /** In place of the list, when the machine cannot be reached. */
  unreachable?: string
  /** Starts a chat with Configurer, which opens in place of this page. Without it there is no message box. */
  onSend?: (text: string) => void
  onRefreshAgents: () => Promise<void>
  reasoningEffort: ReasoningEffort
  reasoningEffortOverride: ReasoningEffort | null
  inheritedReasoningEffort: ReasoningEffort
  onSwitchReasoningEffort: (effort: ReasoningEffortChoice) => void
  models: ModelInfo[]
  model: string
  modelOverride: string | null
  inheritedModel: string
  onSwitchModel: (model: string | 'default') => void
}

const NO_MESSAGES: ChatMessage[] = []
/** Nothing shows under the message box, as in a chat. */
const UNDER_BOX = <div aria-hidden="true" className="chat-bottom-fade pointer-events-none absolute inset-x-0 bottom-0 z-10 h-36" />

const FALLBACK_TOOL_NAMES = [
  'bash', 'control_subagent', 'create_subagent', 'edit_file', 'list_files',
  'list_sessions', 'list_subagents', 'load_mcp', 'load_skill', 'read_file', 'search_files', 'send_message',
  'update_subagent', 'web_fetch', 'web_search', 'workspace_changes',
]

export function AgentsView({
  initialCreating = false,
  agents: savedAgents, agentsLoading = false, mcps,
  owner = runtimeTransport(), machineMenu, locked, unreachable, onSend, onRefreshAgents, reasoningEffort,
  reasoningEffortOverride, inheritedReasoningEffort, onSwitchReasoningEffort,
  models, model, modelOverride, inheritedModel, onSwitchModel,
}: Props) {
  const [creating, setCreating] = useState(initialCreating)
  const [documentRevision, setDocumentRevision] = useState('missing')
  const editorRequest = useRef(0)
  /** The editor shows the listed agent while its file is still on the way. */
  const [loadingFile, setLoadingFile] = useState(false)
  const [editingName, setEditingName] = useState<string | null>(null)
  const [draft, setDraft] = useState<AgentDraft>(emptyDraft)
  const [originalDraft, setOriginalDraft] = useState<AgentDraft | null>(null)
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  /** What went wrong on the catalog: opening, saving a card, deleting. */
  const [problem, setProblem] = useState<string | null>(null)
  const { agents, edit } = useAgentEdits(savedAgents, onRefreshAgents, setProblem, owner)
  const scrollRef = useRef<HTMLDivElement>(null)
  const catalogScrollTop = useRef(0)
  const reduceMotion = useReducedMotion()
  const phone = usePhone(), narrow = useMediaQuery(NARROW_QUERY)
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const [capabilities, setCapabilities] = useRemembered<CapabilityCatalog | null, CapabilityCatalog>(owner, 'capabilities', null, isCapabilityCatalog)
  useEffect(() => { void fetchCapabilities([], owner).then(setCapabilities).catch(() => {}) }, [owner, setCapabilities])

  const hasChanges = editingName !== null && originalDraft !== null
    ? JSON.stringify(draft) !== JSON.stringify(originalDraft)
    : true
  const toolNames = Array.from(new Set([
    ...FALLBACK_TOOL_NAMES,
    ...(capabilities?.tools ?? []).map(tool => tool.name).filter(name => !name.startsWith('mcp:')),
    ...agents.flatMap(agent => Object.keys(agent.tools ?? {})),
    ...Object.keys(draft.tools),
  ])).sort().join('\n')
  const availableToolNames = useMemo(() => toolNames.split('\n'), [toolNames])

  const update = <K extends keyof AgentDraft>(key: K, value: AgentDraft[K]) =>
    setDraft(prev => ({ ...prev, [key]: value }))

  // Only Default has ordinary tools: any other agent has just the ones it lists.
  const defaultAgent = editingName === 'Default' ? agents.find(agent => agent.name === 'Default') : undefined
  const ordinaryTools = defaultAgent && ordinaryPolicies(defaultAgent.ordinary_tools ?? defaultAgent.tools ?? {})
  const profile = agents.find(agent => agent.name === 'Default')
  // Runtimes from before v0.4.0 keep no icon and cannot delete an agent.
  const currentRuntime = profile?.icon !== undefined
  const defaultModel = profile?.model || models[0]?.slug || ''
  const defaultEffort = profile?.reasoning_effort ?? 'medium'
  const defaultSecurity = profile?.security_mode ?? 'default'
  const defaults = useMemo(() => ({ model: defaultModel, effort: defaultEffort, securityMode: defaultSecurity }), [defaultModel, defaultEffort, defaultSecurity])

  const showEditor = () => {
    if (phone) return
    catalogScrollTop.current = scrollRef.current?.scrollTop ?? 0
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: 0 }))
  }

  const closeEditor = () => {
    editorRequest.current++
    setLoadingFile(false)
    setDocumentRevision('missing')
    setCreating(false); setEditingName(null); setDraft(emptyDraft()); setOriginalDraft(null); setFeedback(null)
    if (!phone) requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: catalogScrollTop.current }))
  }

  const openAgent = async (agent: AgentInfo) => {
    const request = ++editorRequest.current
    setProblem(null)
    // The list has all of the agent, so it opens at once. The file follows with
    // the revision a save needs; what was changed meanwhile stays.
    const listed = draftFromAgent(agent)
    setLoadingFile(true); setDocumentRevision('missing')
    showEditor(); setCreating(true); setEditingName(agent.name)
    setDraft(listed); setOriginalDraft(listed); setFeedback(null)
    if (locked) return
    try {
      const doc = await fetchConfigurationDocument('agents', agent.name, undefined, owner)
      if (request !== editorRequest.current) return
      const source = doc.agent ? { ...doc.agent, name: agent.name,
        ...(agent.name === 'Default' ? { profile: doc.agent } : {}) } : agent
      const nextDraft = draftFromAgent(source)
      setDocumentRevision(doc.revision); setLoadingFile(false)
      setDraft(current => withDraftChanges(nextDraft, listed, current)); setOriginalDraft(nextDraft)
    } catch (error) {
      if (request === editorRequest.current) setFeedback(`Could not load the latest ${formatName(agent.name)}, so it can't be saved. Close it and open it again. (${error instanceof Error ? error.message : String(error)})`)
    }
  }

  const removeAgent = async (name: string) => {
    setProblem(null)
    try {
      const document = await fetchConfigurationDocument('agents', name, undefined, owner)
      if (!document.exists) throw new Error('its file is in another folder. Delete it there.')
      await deleteCapability('agents', name, document.revision, undefined, owner)
      if (editingName === name) closeEditor()
      await onRefreshAgents()
    } catch (error) {
      const message = `Could not delete ${formatName(name)}: ${error instanceof Error ? error.message : String(error)}`
      setProblem(message)
      setFeedback(message)
    }
  }

  const openCard = useStable((agent: AgentInfo) => { void openAgent(agent) })
  const changeCard = useStable((agent: AgentInfo, change: AgentChange) => { void edit(agent, change) })
  const removeCard = useStable((agent: AgentInfo) => { void removeAgent(agent.name) })
  // The cards are built right after the page, in the background: together with
  // it they held up the composer, which is sliding into place.
  const cardsReady = useDeferredValue(true, false)

  const submit = async () => {
    const name = editingName ?? draft.name.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-')
    if (!name) {
      setFeedback('Add an agent name before saving.')
      return
    }
    setSaving(true)
    setFeedback(null)
    try {
      await saveAgent(name, toMarkdown({ ...draft, name }), documentRevision, owner)
      await onRefreshAgents()
      setFeedback(`${editingName ? 'Saved changes to' : 'Saved'} ${formatName(name)}.`)
      setDraft(emptyDraft())
      setOriginalDraft(null)
      setCreating(false)
      setEditingName(null)
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Failed to save agent.')
    } finally {
      setSaving(false)
    }
  }

  // On phones an agent opens on a page of its own, over the list.
  // Its end clears the message box, however high that is.
  const box = useComposerHeight(scrollRef, phone && Boolean(onSend))
  const beginNew = () => { editorRequest.current++; setLoadingFile(false); setDocumentRevision('missing'); showEditor(); setCreating(true); setEditingName(null); setDraft(emptyDraft()); setOriginalDraft(null); setFeedback(null) }
  const inPlace = creating && !phone
  const inPanel = inPlace && !narrow
  const deletable = !locked && currentRuntime && editingName !== null && !isBuiltInAgent(editingName)
  const title = <span className="flex min-w-0 items-center gap-1.5"><span className="truncate">{locked ? 'Agent' : `${editingName ? 'Edit' : 'Create'} Agent`}</span><HelpHint label={capabilityHelp.agents.question}>{capabilityHelp.agents.text}</HelpHint></span>
  const note = locked && !unreachable && <div className="shader-legible mb-4 text-ui-sm leading-5 text-[var(--color-text-secondary)]"><p>{locked}</p></div>
  const save = !locked && <PageSave onClick={submit} saving={saving} disabled={saving || loadingFile || (editingName !== null && !hasChanges)}>
    {editingName ? 'Save changes' : 'Save agent'}
  </PageSave>
  const editor = (
    <AgentBuilder
      readOnly={Boolean(locked)}
      key={editingName ?? 'new-agent'}
      draft={draft}
      mcps={mcps}
      feedback={feedback}
      toolNames={availableToolNames}
      capabilities={capabilities}
      models={models}
      defaultModel={defaults.model}
      inheritedReasoningEffort={defaults.effort}
      onUpdate={update}
      ordinaryTools={ordinaryTools}
      editingName={editingName}
      currentRuntime={currentRuntime}
      shipped={profile?.instructions}
    />
  )

  return (
    <TooltipProvider delayDuration={350}>
    <DocumentAsideContext.Provider value={slot}>
    <div data-beside={inPanel ? 'panel' : undefined} data-workspace-surface={inPlace ? 'page' : 'shader'} className={cn('relative flex flex-1 flex-col h-full w-full min-w-0 overflow-hidden', inPlace && 'bg-[var(--color-surface-page)]')}>
      <div className="relative flex flex-col h-full min-h-0">
      <div ref={scrollRef} className="caption-scroll-viewport h-full overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable]">
        <div className="w-full flex justify-center">
        <ContentContainer asChild gutter="workspace" spacing="pageWithFooter" width="workspace" style={box ? { paddingBottom: box + 16 } : undefined}>
        <motion.main
          key={inPlace ? `editor:${editingName ?? 'new'}` : 'catalog'}
          initial={reduceMotion ? false : { opacity: 0, y: 6, filter: 'blur(2px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className={inPlace ? 'document-layout-frame' : undefined}>
          <PageHeader
            title={inPlace
              ? title
              : 'Agents'}
            aside={inPlace ? undefined : machineMenu}
            description={inPlace ? undefined : 'Reusable configurations for focused sessions.'}
            responsive={inPlace ? false : undefined}
            action={inPlace ? (
              <div className="document-header-actions flex items-center gap-2">
                {deletable && <AgentDeleteButton name={editingName!} onDelete={() => { void removeAgent(editingName!) }} className="mr-auto" />}
                {save}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <PageClose onClick={closeEditor} label="Close agent builder" />
                  </TooltipTrigger>
                  <TooltipContent side="bottom">{locked ? 'Close' : 'Close & Discard changes'}</TooltipContent>
                </Tooltip>
              </div>
            ) : phone || locked || unreachable ? undefined : (
              <Button
                onClick={beginNew}
                variant="primary"
                className="gap-1.5 pl-2"
              >
                <Plus size={14} /> New Agent
              </Button>
            )}
          />
          </div>

          {note}
          {inPlace ? editor : unreachable ? (
            <div role="status" className="shader-legible text-ui-sm leading-5 text-[var(--color-text-secondary)]"><p>{unreachable}</p></div>
          ) : (
            <>
            {problem && <p role="alert" className="mb-3 rounded-[var(--radius-control)] bg-[var(--color-surface-panel)] px-3 py-2 text-ui-sm text-[var(--color-status-danger)]">{problem}</p>}
            <SkeletonWhen loading={agentsLoading} label="Loading agents">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {cardsReady && (agentsLoading ? PLACEHOLDER_AGENTS : agents).map((agent, index) => <AgentCard key={agent.name} agent={agent} defaults={defaults} models={models} toolNames={availableToolNames} index={index} reduceMotion={Boolean(reduceMotion)} readOnly={Boolean(locked)}
                onOpen={openCard} onChange={changeCard} onDelete={removeCard} />)}
              {!agentsLoading && agents.length === 0 && (
                <div className="col-span-full flex min-h-[170px] items-center justify-center rounded-[var(--radius-surface)] bg-black/20 p-10 text-center text-xs font-medium text-[var(--color-text-secondary)] backdrop-blur-md">
                  No agents are configured yet.
                </div>
              )}
            </div>
            </SkeletonWhen>
            </>
          )}
        </motion.main>
        </ContentContainer>
        </div>
      </div>

      {phone && !locked && !unreachable && <PageNew label="New Agent" onClick={beginNew} />}
      {phone && <PhonePage open={creating} title={title} backLabel="Back to agents" under={scrollRef} onNew={locked || unreachable ? undefined : beginNew} unsaved={!locked && !saving && (editingName ? hasChanges : JSON.stringify(draft) !== JSON.stringify(emptyDraft()))} onBack={closeEditor} bottom={(box || 32) + (deletable ? 84 : 24)}
        overlay={<>{onSend && UNDER_BOX}{save}{deletable && <PageDelete title={`Delete ${formatName(editingName!)}?`} description={DELETE_NOTE} onDelete={() => { void removeAgent(editingName!) }} />}</>}>
        {note}
        {editor}
      </PhonePage>}
      {/* On phones nothing shows under the message box, as in a chat. */}
      {phone && onSend && UNDER_BOX}
      {onSend && <div onWheel={event => wheelThrough(event, scrollRef.current)}
        // With a phone's keyboard the box needs more than that.
        className="absolute inset-x-0 bottom-0 h-[42%] min-h-[280px] max-sm:has-[textarea:focus]:h-full pointer-events-none z-20">
        <div className="h-full pointer-events-none">
          <ChatPanel
            chatName={null}
            messages={NO_MESSAGES}
            loading={false}
            streaming={false}
            pendingInput={null}
            session={null}
            agents={agents}
            pendingAgent="configurer"
            onSend={onSend}
            onAbort={() => {}}
            onRespond={() => {}}
            onSwitchAgent={() => {}}
            lockedAgent="configurer"
            reasoningEffort={reasoningEffort}
            reasoningEffortOverride={reasoningEffortOverride}
            inheritedReasoningEffort={inheritedReasoningEffort}
            onSwitchReasoningEffort={onSwitchReasoningEffort}
            models={models}
            model={model}
            modelOverride={modelOverride}
            inheritedModel={inheritedModel}
            onSwitchModel={onSwitchModel}
            compactEmpty
            inputPlaceholder="Describe to create a new agent"
          />
        </div>
      </div>}
      </div>
    </div>
    {!phone && !narrow && <DocumentAside open={inPanel} onSlot={setSlot} />}
    </DocumentAsideContext.Provider>
    </TooltipProvider>
  )
}

function AgentBuilder({
  draft, mcps, capabilities, models, defaultModel, inheritedReasoningEffort, feedback, editingName, toolNames, ordinaryTools, currentRuntime, shipped, readOnly, onUpdate,
}: {
  /** It can be read here, not changed. */
  readOnly: boolean
  draft: AgentDraft
  mcps: McpInfo[]
  capabilities: CapabilityCatalog | null
  models: ModelInfo[]
  defaultModel: string
  inheritedReasoningEffort: ReasoningEffort
  feedback: string | null
  editingName: string | null
  toolNames: string[]
  ordinaryTools?: ToolPolicies
  onUpdate: <K extends keyof AgentDraft>(key: K, value: AgentDraft[K]) => void
  currentRuntime: boolean
  /** Nubols' own instructions. Runtimes from before v0.4.0 do not send them, leave them out or fill in {{date}} and {{model}}. */
  shipped?: string
}) {
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const setInstructions = ({ prompt, baseInstructions }: Pick<AgentDraft, 'prompt' | 'baseInstructions'>) => {
    onUpdate('prompt', prompt)
    onUpdate('baseInstructions', baseInstructions)
  }
  const selectedModel = draft.model || defaultModel
  const selectedModelInfo = modelForSlug(models, selectedModel)
  const effortOptions = selectedModelInfo?.reasoning_efforts?.length
    ? selectedModelInfo.reasoning_efforts
    : FALLBACK_EFFORTS
  const toolCount = Object.values(draft.tools).filter(shownPolicy).length
  const toolSummary = ordinaryTools && !Object.keys(draft.tools).length ? 'Default tools' : `${toolCount || 'No'} ${toolCount === 1 ? 'tool' : 'tools'}`
  const McpIcon = capabilityMetadata.mcps.icon
  const SkillIcon = capabilityMetadata.skills.icon
  const HookIcon = capabilityMetadata.hooks.icon
  const RuleIcon = capabilityMetadata.rules.icon

  const settings = (
    <DocumentPanel>
      <DocumentPanelGroup title="Runtime">
        <DocumentField title="Model" description="Model and reasoning effort used by this agent.">
          <AgentRuntimeSelect
            model={draft.model}
            effort={draft.reasoningEffort}
            defaultModel={defaultModel}
            isDefaultAgent={editingName === 'Default'}
            models={models}
            effortOptions={effortOptions}
            inheritedEffort={inheritedReasoningEffort}
            onModelChange={value => {
              onUpdate('model', value)
              const nextModel = value || defaultModel
              const nextEfforts = modelForSlug(models, nextModel)?.reasoning_efforts ?? FALLBACK_EFFORTS
              if (draft.reasoningEffort !== 'default' && !nextEfforts.includes(draft.reasoningEffort)) {
                onUpdate('reasoningEffort', 'default')
                onUpdate('thinking', false)
              }
            }}
            onEffortChange={value => {
              onUpdate('reasoningEffort', value)
              onUpdate('thinking', value !== 'default')
            }}
          />
        </DocumentField>
        <DocumentField title="Security mode" description="Filesystem access and tool approvals.">
          <SecurityModeSelect mode={draft.securityMode} appearance="row" onChange={value => onUpdate('securityMode', value)} />
        </DocumentField>
      </DocumentPanelGroup>

      <DocumentPanelGroup title="Capabilities">
        <DocumentField title="MCP servers" description="Outside services whose tools it can use.">
          <SkeletonWhen loading={capabilities === null} label="Loading capabilities"><MultiSelect appearance="row" icon={<McpIcon size={14} />} options={mcps.map(mcp => ({ value: mcp.name, label: formatName(mcp.name), description: mcp.transport }))} value={draft.mcps} onChange={value => onUpdate('mcps', value)} placeholder="None" empty="No MCP servers yet. Add one in Capabilities." /></SkeletonWhen>
        </DocumentField>
        {editingName === 'Default' && <DocumentField title="Skill inheritance" description="Whether it gets every skill or only those you pick.">
          <Checkbox appearance="field" checked={draft.inheritSkills} onChange={e => onUpdate('inheritSkills', e.target.checked)} label={draft.inheritSkills ? 'All workspace skills' : 'Selected skills only'} />
        </DocumentField>}
        <DocumentField title="Skills" description="Procedures it loads only when a task needs them.">
          <SkeletonWhen loading={capabilities === null} label="Loading capabilities"><MultiSelect appearance="row" icon={<SkillIcon size={14} />} options={(capabilities?.skills ?? []).map(item => ({ value: item.name, label: formatName(item.name), description: item.description }))} value={draft.skills} onChange={value => onUpdate('skills', value)} placeholder={draft.inheritSkills ? 'All workspace skills' : 'None'} empty="No skills yet. Add one in Capabilities." disabled={draft.inheritSkills} /></SkeletonWhen>
        </DocumentField>
        <DocumentField title="Hooks" description="Events that can start work automatically.">
          <SkeletonWhen loading={capabilities === null} label="Loading capabilities"><MultiSelect appearance="row" icon={<HookIcon size={14} />} options={(capabilities?.hooks ?? []).map(item => ({ value: item.name, label: formatName(item.name), description: item.event }))} value={draft.hooks} onChange={value => onUpdate('hooks', value)} placeholder="None" empty="No hooks yet. Add one in Capabilities." /></SkeletonWhen>
        </DocumentField>
        <DocumentField title="Rules" description="Guidance it always has, in every message.">
          <SkeletonWhen loading={capabilities === null} label="Loading capabilities"><MultiSelect appearance="row" icon={<RuleIcon size={14} />} options={(capabilities?.rules ?? []).map(item => ({ value: item.name, label: formatName(item.name), description: 'Reusable workspace rule' }))} value={draft.rules} onChange={value => onUpdate('rules', value)} placeholder="None" empty="No rules yet. Add one in Capabilities." /></SkeletonWhen>
        </DocumentField>
        <DocumentField title="Tools" description="Built-in actions, like editing files.">
          <ToolPolicyPicker names={toolNames} tools={draft.tools} ordinary={ordinaryTools} onChange={tools => onUpdate('tools', tools)}>
            <button type="button" className="mobile-control ui-border-control flex h-[var(--control-height-field)] w-full items-center justify-between gap-2 rounded-[var(--radius-control)] bg-[var(--color-surface-field)] px-3 text-ui-sm font-medium text-[var(--color-text-secondary)] outline-none transition-colors duration-[var(--motion-duration-fast)] hover:bg-[var(--color-surface-field-focus)] hover:text-[var(--color-text-primary)] focus-visible:[outline:var(--focus-ring-width)_solid_var(--focus-ring-color-strong)] focus-visible:outline-offset-1">
              <span className="flex min-w-0 items-center gap-2"><Wrench size={14} className="shrink-0 text-[var(--color-text-muted)]" /><span className="truncate">{toolSummary}</span></span><ChevronsUpDown size={13} className="shrink-0 text-[var(--color-text-disabled)]" />
            </button>
          </ToolPolicyPicker>
        </DocumentField>
      </DocumentPanelGroup>

      <DocumentPanelGroup title="Overrides">
        <button
          type="button"
          aria-expanded={advancedOpen}
          aria-controls="advanced-runtime-settings"
          onClick={() => setAdvancedOpen(open => !open)}
          className="-mx-2 flex w-[calc(100%+1rem)] items-center justify-between gap-2 rounded-[var(--radius-control)] px-2 py-2 text-left outline-none transition-colors hover:bg-[var(--color-surface-hover)] focus-visible:[outline:var(--focus-ring-width)_solid_var(--focus-ring-color-strong)] focus-visible:outline-offset-1"
        >
          <span>
            <span className="block text-ui-sm font-medium text-[var(--color-text-primary)]">Runtime overrides</span>
            <span className="mt-0.5 block text-ui-xs text-[var(--color-text-subtle)]">{draft.temperature || draft.maxTokens || draft.contextLimit || draft.autoSummarize ? 'Customized' : 'Using defaults'}</span>
          </span>
          <ChevronDown size={13} className={cn('shrink-0 text-[var(--color-text-disabled)] transition-transform duration-[var(--motion-duration-deliberate)] ease-[var(--motion-ease-emphasized)]', advancedOpen && 'rotate-180')} />
        </button>
        <div
          id="advanced-runtime-settings"
          aria-hidden={!advancedOpen}
          inert={!advancedOpen}
          className={cn(
            'grid transition-[grid-template-rows,opacity] duration-[var(--motion-duration-slow)] ease-[var(--motion-ease-emphasized)] motion-reduce:transition-none',
            advancedOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
          )}
        >
          <div className="overflow-hidden">
            <div className="grid gap-3 pb-1 pt-2">
              <Field label="Temperature"><input value={draft.temperature} onChange={e => onUpdate('temperature', e.target.value)} placeholder="Use model default" className={inputClass} /></Field>
              <Field label="Maximum output tokens"><input value={draft.maxTokens} onChange={e => onUpdate('maxTokens', e.target.value.replace(/\D/g, ''))} placeholder="Use configured default" className={inputClass} /></Field>
              <Field label="Context limit"><input value={draft.contextLimit} onChange={e => onUpdate('contextLimit', e.target.value.replace(/\D/g, ''))} placeholder="Use configured default" className={inputClass} /></Field>
              <Checkbox appearance="field" className="!bg-[var(--color-surface-input)] hover:!bg-[var(--color-surface-input)]" checked={draft.autoSummarize} onChange={e => onUpdate('autoSummarize', e.target.checked)} label="Summarize long sessions" />
            </div>
          </div>
        </div>
      </DocumentPanelGroup>
    </DocumentPanel>
  )

  return (
    <DocumentEditor>
      <DocumentLayout aside={<div className="contents" inert={readOnly}>{settings}</div>}>
        <DocumentIdentity inert={readOnly}
          icon={currentRuntime && <AgentIconPicker agent={draft} onChange={change => 'icon' in change ? onUpdate('icon', change.icon) : onUpdate('color', change.color)} className="size-10 [&>svg]:size-[18px] sm:[&>svg]:size-6" />}
          name={editingName ? formatName(editingName) : draft.name}
          description={draft.description}
          nameDisabled={Boolean(editingName)}
          onNameChange={value => onUpdate('name', value)}
          descriptionPlaceholder="What is this agent for?"
          onDescriptionChange={value => onUpdate('description', value)}
        />
        <DocumentSection title="Instructions" className="flex flex-1 flex-col"
          description={shipped !== undefined ? <><HelpHint label="About the date variable" term={<code>{'{{date}}'}</code>}>Changes once a day. The first message of a chat after that misses the provider’s cache, so the whole conversation is read again at full price. Without it, the agent can still check the date with a command.</HelpHint> and <code>{'{{model}}'}</code> become today’s date and the current model.</> : undefined}
          action={!readOnly && editingName === 'Default' && shipped !== undefined && (!draft.baseInstructions || draft.prompt.trim()) && (
            <Button variant="ghost" size="compact" className="shrink-0 gap-1.5 text-ui-xs" onClick={() => setInstructions({ prompt: '', baseInstructions: true })}>
              <RotateCcw size={13} /> Reset to original
            </Button>
          )}>
          {shipped !== undefined && <BaseInstructions readOnly={readOnly} checked={draft.baseInstructions} text={shipped} onChange={checked => setInstructions(withBaseInstructions(draft, checked, shipped))} />}
          <DocumentBody readOnly={readOnly} value={draft.prompt} onChange={event => onUpdate('prompt', event.target.value)} placeholder="What should this agent always know, and how should it behave? Add its role, knowledge, rules and limits." />
        </DocumentSection>
        {feedback && <p className="mt-5 text-ui-sm text-[var(--color-status-danger)]">{feedback}</p>}
      </DocumentLayout>
    </DocumentEditor>
  )
}

/** Whether the agent's text is added to Nubols' own instructions, which can be read here, or takes their place. */
function BaseInstructions({ readOnly, checked, text, onChange }: { readOnly: boolean; checked: boolean; text: string; onChange: (checked: boolean) => void }) {
  const [shown, setShown] = useState(false)
  const fade = useEdgeFade<HTMLDivElement>('y')
  const id = useId()
  return (
    <div className="mb-4 shrink-0 border-y border-[var(--color-border-subtle)] py-3">
      <div className="flex items-center justify-between gap-6">
        <div className="min-w-0">
          <label htmlFor={id} className="cursor-pointer text-ui-md text-[var(--color-text-primary)]">Start with Nubols’ own instructions</label>
          <p className="mt-0.5 text-ui-sm leading-5 text-[var(--color-text-subtle)]">
            {checked ? 'Your text below is added after them. ' : 'Only your text below is used.'}
            {checked && <button type="button" aria-expanded={shown} onClick={() => setShown(value => !value)}
              className="cursor-pointer rounded-sm text-[var(--color-text-secondary)] underline decoration-[var(--color-border-focus)] underline-offset-[3px] outline-none transition-colors hover:text-[var(--color-text-primary)] focus-visible:ring-1 focus-visible:ring-[var(--focus-ring-color)]">{shown ? 'Hide them' : 'Read them'}</button>}
          </p>
        </div>
        <Switch id={id} disabled={readOnly} checked={checked} onCheckedChange={onChange} />
      </div>
      {checked && shown && (
        <ScrollArea type="auto" className="mt-3" viewportRef={fade} viewportClassName="edge-fade-y max-h-72">
          <div role="region" aria-label="Nubols’ own instructions" className="whitespace-pre-wrap break-words pr-4 text-ui-md leading-6 text-[var(--color-text-muted)]">{text.trim()}</div>
        </ScrollArea>
      )}
    </div>
  )
}

const FALLBACK_EFFORTS = ['low', 'medium', 'high', 'xhigh']

function AgentRuntimeSelect({ model, effort, defaultModel, isDefaultAgent, models, effortOptions, inheritedEffort, onModelChange, onEffortChange }: {
  model: string
  effort: string
  defaultModel: string
  /** The Default agent's own model is the default one. */
  isDefaultAgent: boolean
  models: ModelInfo[]
  effortOptions: string[]
  inheritedEffort: ReasoningEffort
  onModelChange: (value: string) => void
  onEffortChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const selected = model || defaultModel
  const usesDefault = !model || (isDefaultAgent && model === defaultModel)
  const chooseDefault = () => onModelChange(isDefaultAgent ? defaultModel : '')
  const selectedInfo = modelForSlug(models, selected)
  const accent = useModelAccent(selected, selectedInfo?.provider)
  const searchable = models.length > MODEL_SEARCH_THRESHOLD
  const activeQuery = searchable ? query : ''
  const showDefault = filterModels([modelForSlug(models, defaultModel) ?? { slug: defaultModel }], activeQuery).length > 0
  const otherModels = filterModels(models.filter(option => option.slug !== defaultModel), activeQuery)
  const defaultEffort = (effortOptions.includes(inheritedEffort) ? inheritedEffort : effortOptions[0]) ?? 'low'
  const effectiveEffort = effort === 'default' ? defaultEffort : effort
  return (
    <Popover open={open} onOpenChange={next => { setOpen(next); if (!next) setQuery('') }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Model and reasoning: ${selected}, ${effortLabel(effort)}`}
          className="mobile-control ui-border-control flex h-[var(--control-height-field)] w-full min-w-0 items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-surface-field)] px-3 text-left text-ui-sm text-white/80 outline-none transition-colors hover:bg-[var(--color-surface-field-focus)] focus-visible:[outline:var(--focus-ring-width)_solid_var(--focus-ring-color-strong)] focus-visible:outline-offset-1"
        >
          <ModelIdentity model={selected} name={selectedInfo?.display_name} provider={selectedInfo?.provider} effort={effectiveEffort} className="min-w-0" />
          <span className="flex-1 text-[var(--color-text-subtle)]">{(isDefaultAgent || (!model && effort === 'default')) && '(Default)'}</span>
          <ChevronsUpDown size={13} className="shrink-0 text-[var(--color-text-disabled)]" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="bottom" align="end" className="w-80 max-w-[calc(100vw-1rem)] p-0">
        <div className="px-3 pt-3">
          {searchable ? (
            <ModelSearchField
              value={query}
              onChange={setQuery}
              onSubmit={() => {
                if (showDefault) chooseDefault()
                else if (otherModels[0]) onModelChange(otherModels[0].slug)
              }}
            />
          ) : null}
          <div role="listbox" aria-label="Models" className="-mx-1.5 mt-1.5 max-h-52 overflow-y-auto">
            {showDefault ? (
              <ModelOption
                active={usesDefault}
                model={defaultModel}
                provider={modelForSlug(models, defaultModel)?.provider}
                title={`Default · ${modelDisplayName(models, defaultModel)}`}
                onClick={() => chooseOption({ selected: usesDefault, select: chooseDefault, close: () => setOpen(false), keepOpen: true })}
              />
            ) : null}
            {!showDefault && otherModels.length === 0 ? <ModelSearchEmpty /> : null}
            {otherModels.map(option => (
              <ModelOption
                key={option.slug}
                active={model === option.slug}
                model={option.slug}
                provider={option.provider}
                title={modelName(option.display_name || option.slug)}
                onClick={() => chooseOption({ selected: model === option.slug, select: () => onModelChange(option.slug), close: () => setOpen(false), keepOpen: true })}
              />
            ))}
          </div>
        </div>
        <div className="px-3 pb-3 pt-3">
          <p className="text-ui-sm font-medium text-white/75">{effortLabel(effectiveEffort)}</p>
          <EffortSlider
            options={effortOptions}
            value={effectiveEffort}
            onChange={onEffortChange}
            label="Reasoning effort"
            valueText={effortLabel(effectiveEffort)}
            accent={accent}
            className="mt-2"
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}


function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="block text-ui-2xs uppercase tracking-widest font-semibold text-white/35 mb-1.5">{label}</span>{children}</label>
}

const inputClass = 'ui-border-control h-[var(--control-height-field)] w-full rounded-[var(--radius-control)] bg-[var(--color-surface-input)] px-3 py-2 text-ui-sm text-white/80 placeholder:text-[var(--color-text-disabled)] outline-none focus-visible:[outline:var(--focus-ring-width)_solid_var(--focus-ring-color-strong)] focus-visible:outline-offset-1'
