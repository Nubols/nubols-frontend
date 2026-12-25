import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import { codeForeground, prismSyntaxStyle } from '#nubols/lib/prismStyle'
import { cn } from '#nubols/lib/utils'
import {
  CODE_THEMES, setCodeTheme, setPalette, THEMES, useCodeTheme, usePalette, useThemePreference,
  type ResolvedTheme, type ThemeOption,
} from '#nubols/theme/theme'

function Choice({ label, selected, onSelect, children }: {
  label: string
  selected: boolean
  onSelect: () => void
  children: ReactNode
}) {
  return (
    <button type="button" role="radio" aria-checked={selected} aria-label={label} onClick={onSelect}
      className="group min-w-0 rounded-[var(--radius-surface)] text-left outline-none">
      <span className={cn('block overflow-hidden rounded-[var(--radius-surface)] ring-1 transition-shadow group-focus-visible:ring-2 group-focus-visible:ring-[var(--focus-ring-color-strong)]',
        selected ? 'ring-2 ring-[var(--color-text-primary)]' : 'ring-[var(--color-border-default)] group-hover:ring-[var(--color-border-focus)]')}>
        {children}
      </span>
      <span className={cn('mt-1.5 flex h-5 items-center gap-1 text-ui-sm', selected ? 'text-[var(--color-text-primary)]' : 'text-[var(--color-text-muted)]')}>
        <span className="truncate">{label}</span>
        {selected && <Check size={13} className="shrink-0" aria-hidden="true" />}
      </span>
    </button>
  )
}

function Choices({ label, children }: { label: string; children: ReactNode }) {
  return <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-x-3 gap-y-2.5 sm:grid-cols-4">{children}</div>
}

/** The app in small, in the theme's own colours. */
function ThemePreview({ mode, id }: { mode: ResolvedTheme; id: string }) {
  return (
    <span aria-hidden="true" data-theme-preview={mode} data-palette={id} className="flex h-20 bg-[var(--color-surface-page)]">
      <span className="flex w-1/4 flex-col gap-1.5 border-r border-[var(--color-border-default)] bg-[var(--color-surface-sidebar)] p-2">
        <span className="h-1 rounded-full bg-[var(--color-text-muted)]" />
        <span className="h-1 w-3/4 rounded-full bg-[var(--color-text-disabled)]" />
        <span className="h-1 w-5/6 rounded-full bg-[var(--color-text-disabled)]" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1.5 p-2">
        <span className="h-2.5 w-1/2 self-end rounded bg-[var(--color-surface-raised)]" />
        <span className="h-1 w-5/6 rounded-full bg-[var(--color-text-secondary)]" />
        <span className="h-1 w-2/5 rounded-full bg-[var(--color-accent)]" />
        <span className="mt-auto flex h-4 items-center justify-end rounded bg-[var(--color-surface-input)] px-1">
          <span className="size-2 rounded-full bg-[var(--color-control-primary)]" />
        </span>
      </span>
    </span>
  )
}

function ModeThemes({ mode }: { mode: ResolvedTheme }) {
  const chosen = usePalette(mode)
  const show = (themes: readonly ThemeOption[]) => themes.map(({ id, label }) => (
    <Choice key={id} label={label} selected={id === chosen} onSelect={() => setPalette(mode, id)}>
      <ThemePreview mode={mode} id={id} />
    </Choice>
  ))
  const variants = THEMES[mode].filter(theme => theme.variant)
  return (
    <>
      <Choices label={`${mode === 'dark' ? 'Dark' : 'Light'} theme`}>{show(THEMES[mode].filter(theme => !theme.variant))}</Choices>
      {variants.length > 0 && (
        <div>
          <p className="mb-2 mobile-secondary text-ui-sm text-[var(--color-text-muted)]">Nubols variants, to try out</p>
          <Choices label="Nubols variants">{show(variants)}</Choices>
        </div>
      )}
    </>
  )
}

/** The themes of the mode in use, or of both when the system decides. */
export function ThemePicker() {
  const { preference } = useThemePreference()
  if (preference !== 'system') return <ModeThemes mode={preference} />
  return (['dark', 'light'] as const).map(mode => (
    <section key={mode} className="space-y-4">
      <h4 className="text-ui-sm text-[var(--color-text-secondary)]">{mode === 'dark' ? 'When dark' : 'When light'}</h4>
      <ModeThemes mode={mode} />
    </section>
  ))
}

const SAMPLE: readonly (readonly [string, string?])[][] = [
  [['// greet', 'comment']],
  [['const', 'keyword'], [' name '], ['=', 'operator'], [' '], ["'Ada'", 'string']],
  [['if', 'keyword'], [' (count '], ['>', 'operator'], [' '], ['3', 'number'], [')']],
  [['  say', 'function'], ['(user.'], ['name', 'property'], [')']],
]

export function CodeThemePicker() {
  const chosen = useCodeTheme()
  const { resolvedTheme } = useThemePreference()
  return (
    <div role="radiogroup" aria-label="Code colors" className="grid grid-cols-1 gap-x-3 gap-y-2.5 min-[420px]:grid-cols-2 sm:grid-cols-3">
      {CODE_THEMES.map(({ id, label }) => {
        const style = prismSyntaxStyle(resolvedTheme, id)
        return (
          <Choice key={id} label={label} selected={id === chosen} onSelect={() => setCodeTheme(id)}>
            <span aria-hidden="true" className="block overflow-hidden bg-[var(--color-surface-panel)] px-3 py-2.5 font-mono text-ui-xs leading-4 whitespace-pre"
              style={{ color: codeForeground(resolvedTheme, id) }}>
              {SAMPLE.map((line, index) => (
                <span key={index} className="block">
                  {line.map(([text, token], part) => <span key={part} style={token ? { color: style[token]?.color } : undefined}>{text}</span>)}
                </span>
              ))}
            </span>
          </Choice>
        )
      })}
    </div>
  )
}
