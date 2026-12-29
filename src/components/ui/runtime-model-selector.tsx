import { EffortSlider } from './effort-slider'
import { useModelAccent } from '#nubols/hooks/useModelAccent'
import { useContext, useState, useEffect } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '../../lib/utils'
import type {
  ModelInfo,
  ReasoningEffort,
  ReasoningEffortChoice,
} from '../../lib/api'
import { Popover, PopoverContent, PopoverTrigger } from './popover'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from './tooltip'
import { ModelIdentity } from './runtime-metadata'
import { ModelSelectionList } from './model-select'
import { effortLabel } from './runtime-metadata-utils'

import { Skeleton } from '#nubols/components/ui/skeleton'
import { PLACEHOLDER_MODEL } from '#nubols/lib/placeholders'
import { ModelCatalogPendingContext, ProviderConfigurationContext, UnavailableProvidersContext } from '#nubols/lib/providerConfigurationContext'

export function RuntimeModelSelector({
  models = [],
  model = '',
  modelOverride = null,
  inheritedModel = '',
  reasoningEffort = 'medium',
  reasoningEffortOverride = null,
  inheritedReasoningEffort = 'medium',
  streaming = false,
  appearance = 'compact',
  inherits = false,
  onSwitchModel,
  onSwitchReasoningEffort,
}: {
  models?: ModelInfo[]
  model?: string
  modelOverride?: string | null
  inheritedModel?: string
  reasoningEffort?: ReasoningEffort
  reasoningEffortOverride?: ReasoningEffort | null
  inheritedReasoningEffort?: ReasoningEffort
  streaming?: boolean
  appearance?: 'compact' | 'field' | 'card'
  /** Neither the model nor the effort is the agent's own: marked as the default. */
  inherits?: boolean
  onSwitchModel: (choice: string | 'default') => void
  onSwitchReasoningEffort: (choice: ReasoningEffortChoice) => void
}) {
  const configureProvider = useContext(ProviderConfigurationContext)
  const catalogPending = useContext(ModelCatalogPendingContext)
  const [runtimeOpen, setRuntimeOpen] = useState(false)
  // Effort options follow the selected model's reasoning_efforts when the
  // runtime advertises them; otherwise fall back to the standard levels.
  const preferredModel = inheritedModel || model
  // The chat's real model, also when its provider is off and the catalog does
  // not list it: another name here would hide why the chat cannot answer.
  const defaultModel = preferredModel || models[0]?.slug || ''
  const hasModelOverride = Boolean(modelOverride)
  const selectedModel = hasModelOverride ? modelOverride! : defaultModel
  const { reasons, refresh } = useContext(UnavailableProvidersContext)
  const whyUnavailable = (slug: string) => models.some((item) => item.slug === slug) ? undefined : reasons.get(slug.split('/')[0])
  const unavailable = whyUnavailable(selectedModel)
  // The chosen models the catalog leaves out stay in the list, with their provider's icon.
  const missing = [...new Set([defaultModel, selectedModel])].filter((slug) => slug && !models.some((item) => item.slug === slug))
    .map((slug) => ({ slug, provider: reasons.has(slug.split('/')[0]) ? slug.split('/')[0] : undefined }) as ModelInfo)
  const choices = missing.length ? [...missing, ...models] : models
  const usingDefaultModel =
    !hasModelOverride || modelOverride === defaultModel
  const activeModel = choices.find((m) => m.slug === selectedModel)
  const selectedProvider = activeModel?.provider
  const accent = useModelAccent(selectedModel, selectedProvider)
  const effortOptions = activeModel?.reasoning_efforts?.length
    ? activeModel.reasoning_efforts
    : EFFORTS

  // The default effort must belong to the active model's supported set. A
  // hardcoded "medium" misrepresents models that omit it (for example
  // deepseek-v4-flash -> low/high/max), so fall back to the model's first
  // supported level when the inherited value is not accepted.
  const effectiveEffort: ReasoningEffort =
    reasoningEffortOverride !== null
      ? reasoningEffort
      : effortOptions.includes(inheritedReasoningEffort)
        ? inheritedReasoningEffort
        : ((effortOptions[0] as ReasoningEffort | undefined) ??
          inheritedReasoningEffort)

  const [draftEffort, setDraftEffort] =
    useState<ReasoningEffort>(effectiveEffort)

  useEffect(() => {
    const timer = window.setTimeout(() => setDraftEffort(effectiveEffort), 0)
    return () => window.clearTimeout(timer)
  }, [effectiveEffort])
  useEffect(() => {
    if (draftEffort === effectiveEffort || !onSwitchReasoningEffort) return
    const timer = window.setTimeout(
      () => onSwitchReasoningEffort(draftEffort),
      120,
    )
    return () => window.clearTimeout(timer)
  }, [draftEffort, effectiveEffort, onSwitchReasoningEffort])
  useEffect(() => {
    if (!streaming) return
    const timer = window.setTimeout(() => setRuntimeOpen(false), 0)
    return () => window.clearTimeout(timer)
  }, [streaming])
  if (models.length === 0 && catalogPending) {
    // The selector itself, with a model of a typical name, as a skeleton.
    return (
      <Skeleton label="Loading models">
        <ModelCatalogPendingContext.Provider value={false}>
          <RuntimeModelSelector models={[PLACEHOLDER_MODEL]} model={PLACEHOLDER_MODEL.slug} reasoningEffort={reasoningEffort}
            appearance={appearance} inherits={inherits} onSwitchModel={onSwitchModel} onSwitchReasoningEffort={onSwitchReasoningEffort} />
        </ModelCatalogPendingContext.Provider>
      </Skeleton>
    )
  }
  if (models.length === 0) {
    return (
      <a
        href="#settings/providers"
        onClick={(event) => {
          if (!configureProvider) return
          event.preventDefault()
          configureProvider()
        }}
        className={cn(
          'inline-flex items-center text-ui-sm text-[var(--color-text-muted)] underline underline-offset-4 transition-colors hover:text-[var(--color-text-primary)]',
          appearance === 'field'
            ? 'ui-border-control h-[var(--control-height-field)] w-full rounded-[var(--radius-control)] bg-[var(--color-surface-field)] px-3'
            : cn('h-(--control-height-xs) px-2', appearance === 'card' && 'text-ui-xs max-sm:text-ui-sm'),
        )}
      >
        Configure your provider
      </a>
    )
  }
  return (
    // Its own provider, as settings and onboarding have none around it. In the
    // composer it appears at once, like the tooltips of the controls beside it.
    <TooltipProvider delayDuration={appearance === 'compact' ? 0 : 250} disableHoverableContent>
      {/* Modal in settings, so its list scrolls over the dialog. Elsewhere a tap on another control opens that one at once. */}
      <Popover modal={appearance === 'field'} open={runtimeOpen} onOpenChange={next => {
        setRuntimeOpen(next)
        // It may be running by now.
        if (next && unavailable) refresh()
      }}>
        <Tooltip open={runtimeOpen ? false : undefined}>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <button
                type="button"
                disabled={streaming || !selectedModel}
                aria-label={`Model and reasoning: ${selectedModel}, ${effortLabel(effectiveEffort)}${unavailable ? `. ${unavailable}` : ''}`}
                className={cn(
                  appearance === 'field'
                    ? 'mobile-control ui-border-control flex h-[var(--control-height-field)] w-full min-w-0 items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-surface-field)] px-3 text-left text-ui-sm text-[var(--color-text-secondary)] outline-none transition-colors hover:bg-[var(--color-surface-field-focus)] focus-visible:[outline:var(--focus-ring-width)_solid_var(--focus-ring-color-strong)] focus-visible:outline-offset-1 disabled:opacity-40'
                    : appearance === 'card'
                      ? 'mobile-control mobile-card-control flex h-(--control-height-xs) min-w-0 items-center gap-1.5 rounded-lg px-2 text-ui-xs outline-none transition-colors hover:bg-white/[0.06] hover:text-white/90 focus-visible:[outline:var(--focus-ring-width)_solid_var(--focus-ring-color-strong)] disabled:opacity-40'
                      : 'mobile-control mobile-compact-control flex h-(--control-height-xs) max-w-60 items-center gap-1.5 rounded-lg px-2 text-ui-sm font-medium sm:px-2.5 text-white/60 transition-colors duration-150 hover:bg-white/[0.06] hover:text-white/90 disabled:opacity-40',
                  runtimeOpen && appearance !== 'field' && 'bg-white/[0.06] text-white/90',
                )}
              >
                <ModelIdentity
                  model={selectedModel}
                  name={activeModel?.display_name}
                  provider={selectedProvider}
                  effort={effectiveEffort}
                  unavailable={Boolean(unavailable)}
                  className={appearance === 'field' ? 'min-w-0 flex-1' : appearance === 'card' ? 'min-w-0' : 'max-sm:[&>span:not(:first-child)]:hidden'}
                />
                {inherits && <span className="shrink-0 text-[var(--color-text-subtle)]">(Default)</span>}
                {appearance !== 'card' && <ChevronDown
                  size={11}
                  className={cn(
                    'shrink-0 transition-transform duration-150',
                    appearance === 'compact' && 'hidden sm:block',
                    runtimeOpen && 'rotate-180',
                  )}
                />}
              </button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="top">
            {unavailable ? `${unavailable}. Start it or choose another model.` : 'Select model and reasoning effort'}
          </TooltipContent>
        </Tooltip>

        <PopoverContent
          side="top"
          align="start"
          className="w-72 max-w-[calc(100vw-1rem)] p-0"
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          <div className="px-3 pt-3">
            <ModelSelectionList
              models={choices}
              defaultModel={defaultModel}
              value={usingDefaultModel ? null : modelOverride}
              onChange={onSwitchModel}
              whyUnavailable={whyUnavailable}
              onConfigure={configureProvider ? () => { setRuntimeOpen(false); configureProvider() } : undefined}
              onClose={() => setRuntimeOpen(false)}
            />
          </div>

          <div className="px-3 pb-3 pt-3">
            <div className="flex items-center justify-between">
              <div className="mobile-menu-label text-ui-sm font-medium text-white/75">
                {reasoningEffortOverride === null
                  ? effortOptions.includes(inheritedReasoningEffort)
                    ? `Default · ${effortLabel(inheritedReasoningEffort)}`
                    : effortLabel(effectiveEffort)
                  : effortLabel(reasoningEffort)}
              </div>
              {reasoningEffortOverride !== null &&
                effortOptions.includes(inheritedReasoningEffort) && (
                  <button
                    type="button"
                    onClick={() => onSwitchReasoningEffort('default')}
                    className="mobile-menu-description rounded-md px-1.5 py-1 text-ui-xs text-white/40 transition-colors hover:bg-white/[0.05] hover:text-white/70"
                  >
                    Use default
                  </button>
                )}
            </div>
            <EffortSlider
              options={effortOptions as ReasoningEffort[]}
              value={draftEffort}
              onChange={setDraftEffort}
              label="Reasoning effort"
              valueText={effortLabel(effectiveEffort)}
              accent={accent}
              className="mt-2"
            />
          </div>
        </PopoverContent>
      </Popover>
    </TooltipProvider>
  )
}
const EFFORTS: ReasoningEffort[] = ['low', 'medium', 'high', 'xhigh']
