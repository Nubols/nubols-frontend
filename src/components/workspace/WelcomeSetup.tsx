import { useCallback, useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Check, ShieldCheck, ShieldX } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '../ui/dialog'
import { Button } from '../ui/button'
import { ProviderSettings, type ProviderSettingsProps } from './ProviderSettings'
import type { RuntimeTransport } from '../../runtime/transport'
import type { ModelInfo, ReasoningEffort } from '../../lib/api'
import type { LocalProfile } from '../../lib/localProfile'
import { fetchPhoneAccess } from '../../lib/phoneAccess'
import { fieldControlVariants } from '../ui/form-variants'
import { SUBAGENTS_DESCRIPTION } from './LocalSettings'
import { Switch } from '../ui/switch'
import { RuntimeModelSelector } from '../ui/runtime-model-selector'
import { Surface } from '../ui/surface'
import { useEdgeFade } from '../../hooks/useEdgeFade'

const steps = ['Welcome', 'Your data', 'Providers', 'Ready']

export function WelcomeSetup({
  profile,
  environment = 'local',
  providerHostServices,
  transport,
  models,
  onRefreshModels,
  onComplete,
  runtimeModel,
  runtimeEffort,
  subagents = false,
  offerCloud = false,
}: {
  profile: LocalProfile
  environment?: 'local' | 'remote'
  providerHostServices?: ProviderSettingsProps['providerHostServices']
  transport: RuntimeTransport
  models: ModelInfo[]
  runtimeModel: string
  runtimeEffort: ReasoningEffort
  onRefreshModels: () => void
  onComplete: (profile: LocalProfile, options: { subagents: boolean; deviceName: string | null; cloud: boolean }) => void
  /** The runtime's current subagents setting. */
  subagents?: boolean
  /** Offers to log into Nubols Cloud once this ends. */
  offerCloud?: boolean
}) {
  const [step, setStep] = useState(0)
  // Null until typed, or where the runtime has no name to set.
  const [name, setName] = useState<string | null>(null)
  const [savedName, setSavedName] = useState('')
  useEffect(() => {
    if (environment !== 'local') return
    let current = true
    fetchPhoneAccess().then(access => { if (current) setSavedName(access.name ?? '') }).catch(() => { /* an older runtime */ })
    return () => { current = false }
  }, [environment])
  const [model, setModel] = useState(profile.defaultModel)
  const [effort, setEffort] = useState(profile.defaultEffort)
  const [cloud, setCloud] = useState(false)
  const [useSubagents, setUseSubagents] = useState(subagents)
  const reducedMotion = useReducedMotion()
  const fade = useEdgeFade<HTMLDivElement>('y')
  const scroller = useRef<HTMLDivElement | null>(null)
  const content = useCallback((element: HTMLDivElement | null) => { scroller.current = element; fade(element) }, [fade])
  // Each step starts at its top.
  const go = (next: number) => { setStep(next); scroller.current?.scrollTo({ top: 0 }) }
  const [providers, setProviders] = useState<string[]>([])
  const [error, setError] = useState('')
  const available = models.filter((item) =>
    providers.includes(item.provider ?? ''),
  )
  const finish = () => {
    try {
      onComplete({
        ...profile,
        defaultModel: model,
        defaultEffort: effort,
        welcomeComplete: true,
      }, { subagents: useSubagents, deviceName: name === null || name.trim() === savedName ? null : name.trim(), cloud })
    } catch {
      setError('Could not save setup on this device. Please try again.')
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) finish()
      }}
    >
      <DialogContent
        hideClose
        className="!border-0 !flex !flex-col !gap-0 w-[calc(100vw-2rem)] max-w-[var(--content-width-narrow)] h-[min(520px,calc(100dvh-5rem))] overflow-hidden rounded-[var(--radius-surface)] !bg-[var(--color-surface-glass)] p-5 !shadow-[var(--shadow-surface)] backdrop-blur-[var(--blur-overlay)] max-sm:!inset-0 max-sm:!translate-x-0 max-sm:!translate-y-0 max-sm:!h-dvh max-sm:!w-full max-sm:!max-w-none max-sm:!rounded-none max-sm:!bg-[var(--color-surface-page)] max-sm:!shadow-none max-sm:px-5 max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))] max-sm:pt-[max(1.5rem,env(safe-area-inset-top))]"
        overlayClassName="!bg-transparent !backdrop-blur-none"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <ol
          aria-label="Setup progress"
          className="relative flex shrink-0 gap-2"
        >
          <div aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5 bg-[var(--color-border-subtle)] [mask-image:linear-gradient(to_right,#000_0%,#000_calc(25%-6px),transparent_calc(25%-6px),transparent_calc(25%+2px),#000_calc(25%+2px),#000_calc(50%-4px),transparent_calc(50%-4px),transparent_calc(50%+4px),#000_calc(50%+4px),#000_calc(75%-2px),transparent_calc(75%-2px),transparent_calc(75%+6px),#000_calc(75%+6px),#000_100%)]">
            <motion.div
              className="h-full bg-[var(--color-text-primary)]"
              initial={false}
              animate={{ width: `calc(${(step + 1) * 25}% - ${6 - step * 2}px)` }}
              transition={{
                duration: reducedMotion ? 0 : 0.3,
                ease: 'easeInOut',
              }}
            />
          </div>
          {steps.map((label, index) => (
            <li
              key={label}
              aria-current={step === index ? 'step' : undefined}
              className={`min-w-0 flex-1 pt-2.5 text-ui-xs ${index <= step ? 'text-[var(--color-text-primary)]' : 'text-[var(--color-text-disabled)]'}`}
            >
              {label}
            </li>
          ))}
        </ol>
        <DialogTitle className="mt-5 text-lg max-sm:mt-8 max-sm:text-2xl">
          {step === 0
            ? 'Welcome to Nubols'
            : step === 1
              ? 'Your workspace, your data'
              : step === 2
                ? 'Connect your AI providers'
                : 'You’re ready'}
        </DialogTitle>
        <DialogDescription className="mt-2">
          {step === 0
            ? 'Make it yours. Everything can be changed later.'
            : step === 1
              ? 'What stays here and what gets sent.'
              : step === 2
                ? 'Connect now, or skip for later.'
                : 'Choose a model for new chats.'}
        </DialogDescription>
        {/* Fades at the top or bottom while more is past that edge; no scrollbar. */}
        <div ref={content} className="edge-fade-y scrollbar-none mt-4 -mx-1 min-h-0 flex-1 overflow-y-auto p-1">
          {step === 0 && environment === 'remote' && <p className="text-sm leading-6">Set up the model providers and defaults for this remote workspace. Your account identity is managed by your host.</p>}
          {step === 0 && environment === 'local' && (
            <label className="block text-sm">
              Name this device{' '}
              <span className="text-[var(--color-text-muted)]">(optional)</span>
              <input
                autoComplete="off"
                spellCheck={false}
                maxLength={60}
                value={name ?? savedName}
                onChange={(event) => setName(event.target.value)}
                className={`${fieldControlVariants({ size: 'default' })} mt-2 w-full`}
                placeholder="Home PC"
              />
              <span className="mt-2 block leading-6 text-[var(--color-text-muted)]">Your other devices show this name when you connect them.</span>
            </label>
          )}
          {step === 0 && environment === 'local' && offerCloud && (
            <label className="mt-6 flex items-start justify-between gap-4">
              <span className="space-y-1">
                <span className="block text-sm text-[var(--color-text-primary)]">Log into Nubols Cloud</span>
                <span className="block text-sm leading-6 text-[var(--color-text-muted)]">Have an account? Use your cloud workspace from here too. You log in when this setup ends, or later in Settings, Runtimes.</span>
              </span>
              <Switch aria-label="Log into Nubols Cloud" checked={cloud} onCheckedChange={setCloud} className="mt-0.5" />
            </label>
          )}
          {step === 1 && (
            <div className="space-y-3 text-sm leading-6">
              <Surface
                bordered
                variant="panel"
                density="compact"
                className="flex items-start gap-3 !bg-[var(--color-surface-field)]"
              >
                <ShieldCheck size={16} className="mt-1 shrink-0 text-[var(--color-status-success)]" />
                <p>{environment === 'remote'
                  ? 'Chats, files and provider credentials are stored in your remote workspace. Setup and new-chat preferences are saved in this browser for this workspace.'
                  : 'Chats, settings, and credentials stay on this device.'}</p>
              </Surface>
              <Surface
                bordered
                variant="panel"
                density="compact"
                className="flex items-start gap-3 !bg-[var(--color-surface-field)]"
              >
                <ShieldX size={16} className="mt-1 shrink-0 text-[var(--color-status-danger)]" />
                <p>
                  Messages and relevant context are sent to your chosen providers
                  and connected tools.
                </p>
              </Surface>
            </div>
          )}
          <div className={step === 2 ? '' : 'hidden'}>
            <ProviderSettings
              environment={environment}
              providerHostServices={providerHostServices}
              appearance="setup"
              transport={transport}
              onProviderConnected={onRefreshModels}
              onConnectionsChange={setProviders}
            />
          </div>
          {step === 3 && (
            <div className="space-y-5">
              <RuntimeModelSelector
                appearance="field"
                models={models}
                model={model || runtimeModel}
                modelOverride={model || null}
                inheritedModel={runtimeModel}
                reasoningEffort={effort ?? runtimeEffort}
                reasoningEffortOverride={effort}
                inheritedReasoningEffort={runtimeEffort}
                onSwitchModel={(choice) => {
                  setModel(choice === 'default' ? '' : choice)
                  setEffort(null)
                }}
                onSwitchReasoningEffort={(choice) =>
                  setEffort(choice === 'default' ? null : choice)
                }
              />
              <p className="text-sm text-[var(--color-text-muted)]">
                {available.length
                  ? 'Change it anytime in chat.'
                  : 'Connect a provider later in Settings.'}
              </p>
              <label className="flex items-start justify-between gap-4">
                <span className="space-y-1">
                  <span className="block text-sm text-[var(--color-text-primary)]">Subagents</span>
                  <span className="block text-sm text-[var(--color-text-muted)]">{SUBAGENTS_DESCRIPTION}</span>
                </span>
                <Switch aria-label="Subagents" checked={useSubagents} onCheckedChange={setUseSubagents} className="mt-0.5" />
              </label>
            </div>
          )}
        </div>
        {error && (
          <p
            role="alert"
            className="mt-3 text-sm text-[var(--color-status-danger)]"
          >
            {error}
          </p>
        )}
        <div className="mt-5 flex shrink-0 items-center justify-between gap-3 max-sm:border-t max-sm:border-[var(--color-border-subtle)] max-sm:pt-4">
          <Button variant="ghost" className="border-0" onClick={finish}>
            Skip setup
          </Button>
          <div className="flex gap-2">
            {step > 0 && (
              <Button
                variant="secondary"
                className="ui-border-control [--ui-border-color:var(--color-border-strong)]"
                onClick={() => go(step - 1)}
              >
                <ArrowLeft size={14} />
                Back
              </Button>
            )}
            <Button
              variant="secondary"
              className="ui-border-control [--ui-border-color:var(--color-border-strong)]"
              onClick={() =>
                step === 3 ? finish() : go(step + 1)
              }
            >
              {step === 3 ? (
                <>
                  <Check size={14} />
                  Start chatting
                </>
              ) : (
                <>
                  Continue
                  <ArrowRight size={14} />
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
