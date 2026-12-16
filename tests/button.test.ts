import { describe, expect, test } from 'bun:test'
import { buttonVariants } from '../src/lib/buttonVariants'

describe('button variants', () => {
  test('exposes every canonical treatment', () => {
    expect(buttonVariants({ variant: 'primary' })).toContain('--color-control-primary')
    expect(buttonVariants({ variant: 'secondary' })).toContain('--color-control-glass')
    expect(buttonVariants({ variant: 'glass' })).toContain('--color-control-glass')
    expect(buttonVariants({ variant: 'ghost' })).toContain('--color-text-muted')
    expect(buttonVariants({ variant: 'danger' })).toContain('--color-status-danger')
  })

  test('exposes the complete size scale, each sized from its own type', () => {
    for (const size of ['compact', 'small', 'default', 'large', 'hero'] as const) {
      const classes = buttonVariants({ size })
      expect(classes).toContain('control')
      expect(classes).toMatch(/\[--pad:calc\(\d+\/1[24]\)\]/)
      expect(classes).toMatch(/\btext-(xs|sm)\b/)
    }
  })

  test('keeps the pill radius an explicit marketing exception', () => {
    expect(buttonVariants({ radius: 'marketing-pill' })).toContain('[--round:1]')
    expect(buttonVariants()).toContain('[--round:calc(12/17)]')
  })

  test('keeps keyboard focus visible', () => {
    const classes = buttonVariants()
    expect(classes).toContain('--focus-ring-width-strong')
    expect(classes).toContain('--focus-ring-color-strong')
  })
})
