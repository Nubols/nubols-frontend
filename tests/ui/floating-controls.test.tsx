import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { ContextSelect } from '../../src/components/ui/context-select'
import { MultiSelect } from '../../src/components/ui/multi-select'
import { floatingSurfaceVariants, menuItemVariants } from '../../src/components/ui/floating-variants'
import { scrollAreaScrollbarClassName, scrollAreaThumbClassName } from '../../src/components/ui/scroll-area-variants'

describe('floating controls', () => {
  test('uses one shared optional border for tooltips and popovers', () => {
    const tooltip = floatingSurfaceVariants({ kind: 'tooltip' })
    const popover = floatingSurfaceVariants({ kind: 'popover' })

    expect(tooltip).toContain('bg-[var(--color-surface-overlay)]')
    expect(popover).toContain('bg-[var(--color-surface-overlay)]')
    expect(tooltip).toContain('ui-border-floating')
    expect(popover).toContain('ui-border-floating')
  })

  test('shares semantic selected and focus states across menu options', () => {
    expect(menuItemVariants({ selected: true })).toContain('bg-[var(--color-surface-selected)]')
    expect(menuItemVariants({ selected: false })).toContain('hover:bg-[var(--color-surface-menu-hover)]')
    expect(menuItemVariants()).toContain('focus-visible:bg-[var(--color-surface-menu-hover)]')
  })

  test('aligns select triggers with the approved translucent field treatment', () => {
    const context = renderToStaticMarkup(<ContextSelect value="one" options={[{ value: 'one', label: 'One' }]} onChange={() => {}} ariaLabel="Example" />)
    const multi = renderToStaticMarkup(<MultiSelect options={[]} value={[]} onChange={() => {}} />)

    expect(context).toContain('aria-label="Example"')
    expect(context).toContain('bg-[var(--color-surface-field)]')
    expect(multi).toContain('bg-[var(--color-surface-field)]')
  })

  test('keeps the runtime scrollbar subtle and tokenized', () => {
    expect(scrollAreaThumbClassName).toContain('bg-[var(--color-border-default)]')
    expect(scrollAreaScrollbarClassName).toContain('w-2')
  })
})
