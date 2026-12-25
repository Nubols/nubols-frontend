import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { ContentContainer, PageHeader } from '../../src/components/ui/layout'
import { contentContainerVariants } from '../../src/components/ui/layout-variants'

describe('page layout primitives', () => {
  test('uses the canonical workspace width and responsive gutters', () => {
    const classes = contentContainerVariants()

    expect(classes).toContain('max-w-[var(--content-width-workspace)]')
    expect(classes).toContain('px-4')
    expect(classes).toContain('sm:px-6')
    expect(classes).toContain('lg:px-8')
  })

  test('supports semantic content widths without raw dimensions', () => {
    const markup = renderToStaticMarkup(<ContentContainer width="reading">Article</ContentContainer>)

    expect(markup).toContain('max-w-[var(--content-width-reading)]')
    expect(markup).not.toContain('max-w-[768px]')
  })

  test('renders one accessible page heading and a separate action region', () => {
    const markup = renderToStaticMarkup(
      <PageHeader eyebrow="Workspace" title="Capabilities" description="Build reusable workspace capabilities." action={<button>New MCP</button>} />,
    )

    expect(markup).toContain('<header')
    expect(markup).toContain('<h1')
    expect(markup).toContain('New MCP')
  })
})
