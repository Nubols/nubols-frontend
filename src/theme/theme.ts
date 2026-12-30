import { useCallback, useSyncExternalStore } from 'react'

export type ThemePreference = 'dark' | 'light' | 'system'
export type ResolvedTheme = Exclude<ThemePreference, 'system'>
export type BorderPreference = 'on' | 'off'

export const THEME_STORAGE_KEY = 'nubols-color-mode'
export const BORDER_STORAGE_KEY = 'nubols-borders'
const THEME_CHANGE_EVENT = 'nubols-theme-change'
const BORDER_CHANGE_EVENT = 'nubols-border-change'
const SYSTEM_THEME_QUERY = '(prefers-color-scheme: dark)'

/**
 * The themes of each mode; the first is the mode's own. `page` repeats
 * `--color-surface-page` from themes.css for the browser and the desktop
 * window, which are coloured before the stylesheet is read.
 */
export interface ThemeOption { id: string; label: string; page: string }
export const THEMES: Record<ResolvedTheme, readonly ThemeOption[]> = {
  dark: [
    { id: 'nubols', label: 'Nubols', page: '#080808' },
    { id: 'nubols-soft', label: 'Nubols Soft', page: '#121212' },
    { id: 'nubols-cool', label: 'Nubols Cool', page: '#090b0e' },
    { id: 'nubols-warm', label: 'Nubols Warm', page: '#0c0a09' },
    { id: 'oled', label: 'OLED', page: '#000000' },
    { id: 'slate', label: 'Slate', page: '#222529' },
    { id: 'midnight', label: 'Midnight', page: '#0a0f1d' },
    { id: 'pine', label: 'Pine', page: '#09130f' },
    { id: 'umber', label: 'Umber', page: '#15100c' },
    { id: 'plum', label: 'Plum', page: '#150e16' },
  ],
  light: [
    { id: 'nubols', label: 'Nubols', page: '#ffffff' },
    { id: 'soft', label: 'Nubols Soft', page: '#f5f5f5' },
    { id: 'paper', label: 'Paper', page: '#f8f3ea' },
    { id: 'mist', label: 'Mist', page: '#ecf1f8' },
    { id: 'sage', label: 'Sage', page: '#ebf4ec' },
    { id: 'snow', label: 'Snow', page: '#ffffff' },
    { id: 'linen', label: 'Linen', page: '#ffffff' },
    { id: 'sky', label: 'Sky', page: '#ffffff' },
    { id: 'mint', label: 'Mint', page: '#ffffff' },
    { id: 'lavender', label: 'Lavender', page: '#ffffff' },
    { id: 'rose', label: 'Rose', page: '#ffffff' },
    { id: 'silver', label: 'Silver', page: '#e9ecf0' },
  ],
}

export type CodeThemeId = 'nubols' | 'dusk' | 'vivid' | 'earth' | 'glacier' | 'ink'
export const CODE_THEMES: readonly { id: CodeThemeId; label: string }[] = [
  { id: 'nubols', label: 'Nubols' },
  { id: 'dusk', label: 'Dusk' },
  { id: 'vivid', label: 'Vivid' },
  { id: 'earth', label: 'Earth' },
  { id: 'glacier', label: 'Glacier' },
  { id: 'ink', label: 'Ink' },
]

export const PALETTE_STORAGE_KEYS: Record<ResolvedTheme, string> = { dark: 'nubols-theme-dark', light: 'nubols-theme-light' }
/** The chosen themes' page colours, for the desktop's startup-theme.js. */
export const PAGE_STORAGE_KEYS: Record<ResolvedTheme, string> = { dark: 'nubols-page-dark', light: 'nubols-page-light' }
export const CODE_STORAGE_KEY = 'nubols-code-theme'

export function setBrowserChromeColor(color: string): void {
  if (typeof document === 'undefined') return
  const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (themeColor) {
    themeColor.content = color
    return
  }
  const nextThemeColor = document.createElement('meta')
  nextThemeColor.name = 'theme-color'
  nextThemeColor.content = color
  document.head.appendChild(nextThemeColor)
}

function isThemePreference(value: string | null): value is ThemePreference {
  return value === 'dark' || value === 'light' || value === 'system'
}

function isBorderPreference(value: string | null): value is BorderPreference {
  return value === 'on' || value === 'off'
}

export function getThemePreference(): ThemePreference {
  if (typeof window === 'undefined') return 'dark'
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY)
    return isThemePreference(stored) ? stored : 'dark'
  } catch {
    return 'dark'
  }
}

export function resolveTheme(preference: ThemePreference): ResolvedTheme {
  if (preference !== 'system') return preference
  if (typeof window === 'undefined') return 'dark'
  return window.matchMedia(SYSTEM_THEME_QUERY).matches ? 'dark' : 'light'
}

function stored(key: string): string | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function store(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Storage denied: the choice lasts as long as this page.
  }
}

/** The theme chosen for a mode. */
export function getPalette(mode: ResolvedTheme): string {
  const id = stored(PALETTE_STORAGE_KEYS[mode])
  return THEMES[mode].some(theme => theme.id === id) ? id! : THEMES[mode][0].id
}

export function setPalette(mode: ResolvedTheme, id: string): void {
  const theme = THEMES[mode].find(option => option.id === id)
  if (!theme || typeof window === 'undefined') return
  store(PALETTE_STORAGE_KEYS[mode], id)
  store(PAGE_STORAGE_KEYS[mode], theme.page)
  applyTheme()
  window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT))
}

export function getCodeTheme(): CodeThemeId {
  const id = stored(CODE_STORAGE_KEY)
  return CODE_THEMES.find(theme => theme.id === id)?.id ?? 'nubols'
}

export function setCodeTheme(id: CodeThemeId): void {
  if (typeof window === 'undefined') return
  store(CODE_STORAGE_KEY, id)
  window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT))
}

export function applyTheme(preference: ThemePreference = getThemePreference()): ResolvedTheme {
  const resolved = resolveTheme(preference)
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = resolved
    document.documentElement.dataset.themePreference = preference
    document.documentElement.style.colorScheme = resolved
    const palette = getPalette(resolved)
    if (palette === THEMES[resolved][0].id) delete document.documentElement.dataset.palette
    else document.documentElement.dataset.palette = palette
    const { page } = THEMES[resolved].find(theme => theme.id === palette)!
    setBrowserChromeColor(page)
    // A theme's page colour can change with an update.
    if (![null, page].includes(stored(PAGE_STORAGE_KEYS[resolved]))) store(PAGE_STORAGE_KEYS[resolved], page)
  }
  return resolved
}

export function initializeTheme(): ResolvedTheme {
  return applyTheme(getThemePreference())
}

export function setThemePreference(preference: ThemePreference): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference)
  } catch {
    // Private browsing and embedded runtimes may deny storage. The active
    // document should still honor the user's choice for this session.
  }
  applyTheme(preference)
  window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: preference }))
}

function subscribeToTheme(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined
  const media = window.matchMedia(SYSTEM_THEME_QUERY)
  const handlePreferenceChange = () => {
    applyTheme(getThemePreference())
    callback()
  }
  const handleSystemChange = () => {
    if (getThemePreference() !== 'system') return
    applyTheme('system')
    callback()
  }

  window.addEventListener('storage', handlePreferenceChange)
  window.addEventListener(THEME_CHANGE_EVENT, handlePreferenceChange)
  media.addEventListener('change', handleSystemChange)
  return () => {
    window.removeEventListener('storage', handlePreferenceChange)
    window.removeEventListener(THEME_CHANGE_EVENT, handlePreferenceChange)
    media.removeEventListener('change', handleSystemChange)
  }
}

export function useThemePreference() {
  const preference = useSyncExternalStore(
    subscribeToTheme,
    getThemePreference,
    () => 'dark' as ThemePreference,
  )
  const setPreference = useCallback((nextPreference: ThemePreference) => {
    setThemePreference(nextPreference)
  }, [])

  return {
    preference,
    resolvedTheme: resolveTheme(preference),
    setPreference,
  }
}

export function usePalette(mode: ResolvedTheme): string {
  return useSyncExternalStore(subscribeToTheme, () => getPalette(mode), () => THEMES[mode][0].id)
}

export function useCodeTheme(): CodeThemeId {
  return useSyncExternalStore(subscribeToTheme, getCodeTheme, () => 'nubols' as CodeThemeId)
}

/** Off until the user turns them on. */
export function getBorderPreference(): BorderPreference {
  if (typeof window === 'undefined') return 'off'
  try {
    const stored = window.localStorage.getItem(BORDER_STORAGE_KEY)
    return isBorderPreference(stored) ? stored : 'off'
  } catch {
    return 'off'
  }
}

export function applyBorderPreference(preference: BorderPreference = getBorderPreference()): BorderPreference {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.borders = preference
  }
  return preference
}

export function initializeBorders(): BorderPreference {
  return applyBorderPreference(getBorderPreference())
}

export function setBorderPreference(preference: BorderPreference): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(BORDER_STORAGE_KEY, preference)
  } catch {
    // The active document should still honor the user's choice for this session.
  }
  applyBorderPreference(preference)
  window.dispatchEvent(new CustomEvent(BORDER_CHANGE_EVENT, { detail: preference }))
}

function subscribeToBorders(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined
  const handleChange = () => {
    applyBorderPreference(getBorderPreference())
    callback()
  }
  window.addEventListener('storage', handleChange)
  window.addEventListener(BORDER_CHANGE_EVENT, handleChange)
  return () => {
    window.removeEventListener('storage', handleChange)
    window.removeEventListener(BORDER_CHANGE_EVENT, handleChange)
  }
}

export function useBorderPreference() {
  const preference = useSyncExternalStore(
    subscribeToBorders,
    getBorderPreference,
    () => 'off' as BorderPreference,
  )
  const setEnabled = useCallback((enabled: boolean) => {
    setBorderPreference(enabled ? 'on' : 'off')
  }, [])

  return {
    preference,
    enabled: preference === 'on',
    setEnabled,
  }
}
