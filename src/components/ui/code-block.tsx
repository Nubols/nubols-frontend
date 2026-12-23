import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { Check, Copy } from 'lucide-react'
import { PrismLight } from 'react-syntax-highlighter'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '#nubols/components/ui/tooltip'
import { codeLanguage } from '#nubols/lib/codeLanguages'
import { codeTypography, prismSyntaxStyle } from '#nubols/lib/prismStyle'
import { cn } from '#nubols/lib/utils'
import { useThemePreference } from '#nubols/theme/theme'

type CopyState = 'idle' | 'copied' | 'failed'

/**
 * An icon button that copies text, with the app's tooltip. The tooltip and the
 * accessible name follow the result: Copied, or how to copy by hand.
 */
export function CopyButton({ text, label = 'Copy', className, iconSize = 14, children }: {
  /** The text, or how to get it when the button is pressed. */
  text: string | ((button: HTMLElement) => string)
  label?: string
  className?: string
  iconSize?: number
  children?: (state: CopyState) => ReactNode
}) {
  const [state, setState] = useState<CopyState>('idle')
  const [hovered, setHovered] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = async (button: HTMLElement) => {
    clearTimeout(timer.current)
    try {
      await navigator.clipboard.writeText(typeof text === 'string' ? text : text(button))
      setState('copied')
    } catch {
      setState('failed')
    }
    timer.current = setTimeout(() => setState('idle'), 2000)
  }
  const tip = state === 'copied' ? 'Copied' : state === 'failed' ? 'Could not copy. Select the text to copy it.' : label
  return (
    <TooltipProvider delayDuration={250} disableHoverableContent>
      <Tooltip open={hovered || state !== 'idle'} onOpenChange={setHovered}>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={tip}
            onClick={event => { void copy(event.currentTarget) }}
            className={cn(
              'inline-flex shrink-0 cursor-pointer select-none items-center justify-center rounded-md text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]',
              className,
            )}
          >
            {children ? children(state) : state === 'copied'
              ? <Check size={iconSize} className="text-[var(--color-status-success)]" />
              : <Copy size={iconSize} />}
          </button>
        </TooltipTrigger>
        <TooltipContent side="top">{tip}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

type Highlighter = ComponentType<Record<string, unknown> & { children?: string }>

/**
 * A highlighted code block with its language and a copy button. Shared by chat
 * messages and the documentation site so both look and copy the same way.
 */
export function CodeBlock({ code, language, highlighter, className }: {
  code: string
  language?: string
  highlighter?: Highlighter
  className?: string
}) {
  const { resolvedTheme } = useThemePreference()
  const Highlight = (highlighter ?? PrismLight) as Highlighter
  const label = (language ?? '').trim()
  const prism = highlighter ? label : codeLanguage(label)
  return (
    <div
      data-markdown-code-block="true"
      className={cn('group/code relative my-3 w-full min-w-0 max-w-full overflow-hidden rounded-xl bg-[var(--color-surface-panel)]', className)}
    >
      <div className="flex min-h-(--control-height-md) items-center justify-between py-1 pl-3 pr-1.5">
        <span className="select-none font-mono text-ui-xs leading-6 text-[var(--color-text-subtle)]">{label}</span>
        <CopyButton text={code} label="Copy code" className="size-(--control-height-xs)" iconSize={13} />
      </div>
      <Highlight
        language={prism || 'text'}
        style={prismSyntaxStyle(resolvedTheme)}
        customStyle={{
          ...codeTypography,
          textShadow: 'none',
          margin: 0,
          padding: '0 0.75rem 0.75rem',
          background: 'transparent',
          maxWidth: '100%',
          overflowX: 'auto',
        }}
        codeTagProps={{ style: { fontFamily: 'inherit', textShadow: 'none', background: 'transparent', padding: 0 } }}
      >
        {code}
      </Highlight>
    </div>
  )
}
