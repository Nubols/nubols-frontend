import { useState } from 'react'
import { SettingsPage, SettingsRow, SettingsSection } from '#nubols/components/ui/settings-layout'
import { ThemeModePicker } from '#nubols/components/ui/theme-mode-picker'
import { CodeThemePicker, ThemePicker } from '#nubols/components/ui/theme-picker'
import { Switch } from '#nubols/components/ui/switch'
import { ContextSelect } from '#nubols/components/ui/context-select'
import { getRuntimeHostServices } from '#nubols/runtime/hostServices'
import { useBorderPreference, useThemePreference } from '#nubols/theme/theme'

const ZOOM_LEVELS = [75, 80, 90, 100, 110, 125, 150, 175, 200]

export function AppearanceSettings() {
  const { zoom } = getRuntimeHostServices()
  const [percent, setPercent] = useState(() => Math.round((zoom?.get() ?? 1) * 100))
  const { preference, resolvedTheme, setPreference } = useThemePreference()
  const { enabled: bordersEnabled, setEnabled: setBordersEnabled } = useBorderPreference()

  return (
    <SettingsPage title="Appearance">
      <SettingsSection>
        <SettingsRow
          label="Color mode"
          description={preference === 'system' ? `Follows your system, currently ${resolvedTheme}.` : `Always ${preference}.`}
        >
          <ThemeModePicker value={preference} onChange={setPreference} />
        </SettingsRow>
        <div className="space-y-4 py-3.5">
          <div>
            <h3 className="text-ui-md text-[var(--color-text-primary)]">Theme</h3>
            <p className="mt-0.5 mobile-secondary text-ui-sm leading-5 text-[var(--color-text-muted)]">Dark and light mode each remember their own.</p>
          </div>
          <ThemePicker />
        </div>
        <div className="space-y-4 py-3.5">
          <div>
            <h3 className="text-ui-md text-[var(--color-text-primary)]">Code colors</h3>
            <p className="mt-0.5 mobile-secondary text-ui-sm leading-5 text-[var(--color-text-muted)]">For code in chats, changes, files and the editor.</p>
          </div>
          <CodeThemePicker />
        </div>
        <SettingsRow label="Surface borders" description="A thin outline around controls and panels.">
          <Switch aria-label="Surface borders" checked={bordersEnabled} onCheckedChange={setBordersEnabled} />
        </SettingsRow>
        {zoom && (
          <SettingsRow label="Zoom" description="Makes everything in the app larger or smaller.">
            <div className="w-full sm:w-28">
              <ContextSelect ariaLabel="Zoom" side="bottom" contentWidth="w-28" value={String(percent)}
                options={ZOOM_LEVELS.map(level => ({ value: String(level), label: `${level}%` }))}
                onChange={value => { setPercent(Number(value)); void zoom.set(Number(value) / 100) }} />
            </div>
          </SettingsRow>
        )}
      </SettingsSection>
    </SettingsPage>
  )
}
