import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Badge, StatusBadge } from '../../src/components/ui/badge'
import { EmptyState, LoadingState, Spinner } from '../../src/components/ui/state'

describe('status and feedback primitives', () => {
  test('renders borderless semantic badges and optional status dots', () => {
    const badge = renderToStaticMarkup(<Badge tone="info">3 MCPs</Badge>)
    const status = renderToStaticMarkup(<StatusBadge tone="success">Ready</StatusBadge>)

    expect(badge).toContain('bg-[var(--color-status-info-surface)]')
    expect(badge).not.toContain('border')
    expect(status).toContain('bg-[var(--color-status-success-strong)]')
    expect(status).toContain('Ready')
  })

  test('keeps empty card states equal to the canonical card height', () => {
    const markup = renderToStaticMarkup(<EmptyState title="No skills configured" />)

    expect(markup).toContain('min-h-[164px]')
    expect(markup).toContain('bg-[var(--color-surface-glass-subtle)]')
  })

  test('uses one accessible spinner without a nested ring', () => {
    const spinner = renderToStaticMarkup(<Spinner label="Starting Nubols" />)
    const state = renderToStaticMarkup(<LoadingState appearance="surface" label="Loading workspaces" />)

    expect(spinner).toContain('role="status"')
    expect(spinner).toContain('h-[19px]')
    expect(state).toContain('Loading workspaces')
    expect(state).toContain('motion-reduce:animate-none')
  })
})
