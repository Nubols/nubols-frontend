import { useMemo, useState } from 'react'
import { SettingsPage } from '#nubols/components/ui/settings-layout'
import { FormMessage } from '#nubols/components/ui/form'
import { inheritedEffort, inheritedModel } from '#nubols/lib/inheritedDefaults'
import { useListedConnection } from '#nubols/hooks/useConnection'
import { EMPTY_PROFILE, readLocalProfile, saveLocalProfile, type LocalProfile } from '#nubols/lib/localProfile'
import type { PhoneAccount } from '#nubols/lib/phoneAccess'
import { ModelCatalogContext, ProviderConfigurationContext, UnavailableProvidersContext } from '#nubols/lib/providerConfigurationContext'
import { LocalSettings } from './LocalSettings'
import { ProviderSettings } from './ProviderSettings'
import { SkeletonWhen } from '#nubols/components/ui/skeleton'
import { useMachineSettings } from '#nubols/hooks/useMachineSettings'
import { PROVIDERS_DESCRIPTION } from '#nubols/lib/settingsText'
import type { SettingsMachine } from './SettingsMachines'

const TITLES: Record<string, string> = { general: 'General', providers: 'Providers', models: 'Sessions' }

function readProfile(machine: SettingsMachine): LocalProfile {
  try { return machine.preferences ? { ...readLocalProfile(machine.preferences), defaultModel: '', defaultEffort: null } : { ...EMPTY_PROFILE } } catch { return { ...EMPTY_PROFILE } }
}

/** General, Providers or Sessions of a machine that is not the one in use. */
export function OtherMachineSettings({ machine, section, phoneAccount, onConfigureProvider }: {
  machine: SettingsMachine
  section: string
  phoneAccount?: PhoneAccount
  onConfigureProvider: () => void
}) {
  const { models, unavailable, refreshModels, agents, defaults, folder, save, error, loading } = useMachineSettings(machine.transport)
  const [profile, setProfile] = useState(() => readProfile(machine))
  const availability = useMemo(() => ({ reasons: unavailable, refresh: () => { void refreshModels().catch(() => {}) } }), [unavailable, refreshModels])
  const offline = useListedConnection(machine.id) === 'offline'
  function update(next: LocalProfile) {
    const kept = { ...next, defaultModel: '', defaultEffort: null }
    if (machine.preferences) saveLocalProfile(machine.preferences, kept)
    setProfile(kept)
    if (next.defaultModel || next.defaultEffort) void save({
      ...(next.defaultModel ? { model: next.defaultModel } : {}), ...(next.defaultEffort ? { reasoning_effort: next.defaultEffort } : {}),
    })
  }
  if (offline) return <SettingsPage title={TITLES[section] ?? ''}>
    <p role="status" className="text-ui-sm leading-5 text-[var(--color-text-muted)]">Can’t reach {machine.label}. Check that it’s on and awake.</p>
  </SettingsPage>
  return <ProviderConfigurationContext.Provider value={onConfigureProvider}>
      <ModelCatalogContext.Provider value={models}>
        <UnavailableProvidersContext.Provider value={availability}>
          {section === 'providers'
            ? <SettingsPage title="Providers" description={PROVIDERS_DESCRIPTION}>
                <ProviderSettings transport={machine.transport} environment={machine.environment} providerHostServices={machine.providerHostServices}
                  onProviderConnected={availability.refresh} />
              </SettingsPage>
            : <SkeletonWhen loading={loading && section === 'models'} delayMs={200} label="Loading settings"><LocalSettings key={section} section={section} environment={machine.environment} transport={machine.transport} profile={profile} models={models}
                runtimeModel={inheritedModel(agents, null) || models[0]?.slug || ''} runtimeEffort={inheritedEffort(agents, null)}
                workspaceRoot={folder} onSave={update}
                hideThinking={defaults ? defaults.hide_thinking ?? false : null} onHideThinkingChange={hide_thinking => void save({ hide_thinking })}
                subagents={defaults ? defaults.subagents ?? false : null} onSubagentsChange={subagents => void save({ subagents })}
                sendMessages={defaults ? defaults.send_message ?? false : null} onSendMessagesChange={send_message => void save({ send_message })}
                phoneAccount={phoneAccount} machine={machine}>
                {error && <FormMessage tone="danger" role="alert">{error}</FormMessage>}
                {section === 'general' && machine.general}
              </LocalSettings></SkeletonWhen>}
        </UnavailableProvidersContext.Provider>
      </ModelCatalogContext.Provider>
    </ProviderConfigurationContext.Provider>
}
