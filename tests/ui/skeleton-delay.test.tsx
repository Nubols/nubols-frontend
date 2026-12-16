import { expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { SkeletonWhen } from '../../src/components/ui/skeleton'

const card = <div className="card">Capability</div>

test('a delayed skeleton first keeps the space empty, with the layout', () => {
  const html = renderToStaticMarkup(<SkeletonWhen loading delayMs={350} label="Loading skills">{card}</SkeletonWhen>)
  expect(html).not.toContain('data-skeleton')
  expect(html).toContain('<div aria-busy="true" class="invisible"><div class="card">Capability</div></div>')
})

test('without a delay the skeleton shows at once, and loaded content as it is', () => {
  expect(renderToStaticMarkup(<SkeletonWhen loading label="Loading skills">{card}</SkeletonWhen>)).toContain('data-skeleton')
  expect(renderToStaticMarkup(<SkeletonWhen loading={false} delayMs={350}>{card}</SkeletonWhen>)).toBe('<div class="card">Capability</div>')
})
