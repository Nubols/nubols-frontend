import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { AppearanceSettings } from '../../src/components/workspace/AppearanceSettings'
import { configureRuntimeHostServices } from '../../src/runtime/hostServices'
import { ThemeModePicker } from '../../src/components/ui/theme-mode-picker'
import { getBorderPreference, getThemePreference, resolveTheme } from '../../src/theme/theme'

describe('color mode', () => {
  test('offers every supported preference as a segmented choice', () => {
    const markup = renderToStaticMarkup(<AppearanceSettings />)

    expect(markup).toContain('Color mode')
    expect(markup).toContain('role="radiogroup"')
    for (const label of ['System', 'Light', 'Dark']) expect(markup).toContain(`aria-label="${label}"`)
    // One each for the mode, its theme and the code colours.
    expect(markup.match(/role="radio" aria-checked="true"/g)?.length).toBe(3)
  })

  test('zoom is offered where the app can scale its window, with the saved level', () => {
    expect(renderToStaticMarkup(<AppearanceSettings />)).not.toContain('Zoom')
    configureRuntimeHostServices({ zoom: { get: () => 1.1, set: async () => {} } })
    const markup = renderToStaticMarkup(<AppearanceSettings />)
    configureRuntimeHostServices({})
    expect(markup).toContain('aria-label="Zoom"')
    expect(markup).toContain('110%')
    expect(markup.indexOf('aria-label="Zoom"')).toBeGreaterThan(markup.indexOf('aria-label="Surface borders"'))
    expect(markup.indexOf('aria-label="Zoom"')).toBeLessThan(markup.indexOf('>Theme<'))
  })

  test('the shared picker selects each supported mode', () => {
    for (const value of ['system', 'light', 'dark'] as const) {
      const markup = renderToStaticMarkup(<ThemeModePicker value={value} onChange={() => {}} />)
      expect(markup.match(/aria-checked="true"/g)?.length).toBe(1)
      expect(markup).toContain(`aria-checked="true" aria-label="${value[0].toUpperCase() + value.slice(1)}"`)
    }
  })

  test('resolves explicit preferences without requiring a browser', () => {
    expect(resolveTheme('dark')).toBe('dark')
    expect(resolveTheme('light')).toBe('light')
  })

  test('defaults to dark mode and no borders without a saved preference', () => {
    expect(getThemePreference()).toBe('dark')
    expect(getBorderPreference()).toBe('off')
  })
})
