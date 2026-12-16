import { describe, expect, test } from 'bun:test'
import { buttonVariants } from '../../src/lib/buttonVariants'
import {
  dialogContentClassName,
  dialogDescriptionClassName,
  dialogOverlayClassName,
} from '../../src/components/ui/dialog-styles'

describe('dialog primitives', () => {
  test('uses the shared borderless overlay surface anatomy', () => {
    expect(dialogOverlayClassName).toContain('modal-backdrop')
    expect(dialogContentClassName).toContain('bg-[var(--color-surface-overlay)]')
    expect(dialogContentClassName).toContain('rounded-[var(--radius-large)]')
    expect(dialogContentClassName).not.toContain('border')
    expect(dialogDescriptionClassName).toContain('text-[var(--color-text-secondary)]')
  })

  test('uses canonical danger and cancel button treatments', () => {
    expect(buttonVariants({ variant: 'danger' })).toContain('bg-[var(--color-status-danger-surface-muted)]')
    expect(buttonVariants({ variant: 'ghost' })).toContain('text-[var(--color-text-muted)]')
  })
})
