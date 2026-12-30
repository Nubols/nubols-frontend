import { expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { ModelSelectionList } from '../../src/components/ui/model-select'
import { RuntimeModelSelector } from '../../src/components/ui/runtime-model-selector'
import { TooltipProvider } from '../../src/components/ui/tooltip'
import { filterModels } from '../../src/components/ui/runtime-metadata-utils'

const models = [
  { slug: 'gpt-5.6-luna', provider: 'codex', display_name: 'GPT-5.6 Luna' },
]

test('shared ChatInput picker renders model and reasoning standalone', () => {
  const html = renderToStaticMarkup(
    <RuntimeModelSelector
      models={models}
      model="gpt-5.6-luna"
      onSwitchModel={() => {}}
      onSwitchReasoningEffort={() => {}}
    />,
  )
  expect(html).toContain('Model and reasoning: gpt-5.6-luna, Medium')
  expect(html).not.toContain('<select')
})

test('shared choices show the concrete inherited model', () => {
  const html = renderToStaticMarkup(
    <TooltipProvider>
      <ModelSelectionList
        models={models}
        defaultModel="gpt-5.6-luna"
        value={null}
        onChange={() => {}}
      />
    </TooltipProvider>,
  )
  expect(html).not.toContain('Runtime default')
  expect(html).toContain('Codex source')
  expect(html).not.toContain('Unknown source')
})

test('reasoning defaults respect the selected model’s supported levels', () => {
  const html = renderToStaticMarkup(
    <RuntimeModelSelector
      models={[
        {
          slug: 'deepseek-v4-flash',
          reasoning_efforts: ['low', 'high', 'max'],
        },
      ]}
      model="deepseek-v4-flash"
      inheritedReasoningEffort="medium"
      onSwitchModel={() => {}}
      onSwitchReasoningEffort={() => {}}
    />,
  )
  expect(html).toContain('Model and reasoning: deepseek-v4-flash, Low')
})

const catalog = Array.from({ length: 10 }, (_, index) => ({
  slug: `opencode-go/model-${index}`,
  provider: 'opencode-go',
  display_name: `Model ${index}`,
}))

test('long catalogs offer model search; short ones stay compact', () => {
  const render = (items: typeof catalog) => renderToStaticMarkup(
    <TooltipProvider>
      <ModelSelectionList models={items} defaultModel={items[0].slug} value={null} onChange={() => {}} />
    </TooltipProvider>,
  )
  expect(render(catalog)).toContain('aria-label="Search models"')
  expect(render(catalog.slice(0, 3))).not.toContain('Search models')
})

test('model search matches every term across name, slug and provider', () => {
  const models = [
    { slug: 'claude-agent/claude-haiku-5-5', provider: 'claude-agent', display_name: 'Claude Haiku 5.5' },
    { slug: 'opencode-go/kimi-k2.6', provider: 'opencode-go', display_name: 'Kimi K2.6' },
    { slug: 'openai-chatgpt/gpt-5.6', provider: 'openai-chatgpt' },
  ]
  expect(filterModels(models, '').length).toBe(3)
  expect(filterModels(models, '  HAIKU ').map(model => model.slug)).toEqual(['claude-agent/claude-haiku-5-5'])
  expect(filterModels(models, 'opencode kimi').map(model => model.slug)).toEqual(['opencode-go/kimi-k2.6'])
  expect(filterModels(models, 'claude kimi')).toEqual([])
})

test('an empty catalog reads as loading until the runtime answers, then asks for a provider', async () => {
  const { ModelCatalogPendingContext } = await import('../../src/lib/providerConfigurationContext')
  const noop = () => {}
  const pending = renderToStaticMarkup(
    <ModelCatalogPendingContext.Provider value={true}>
      <RuntimeModelSelector models={[]} onSwitchModel={noop} onSwitchReasoningEffort={noop} />
    </ModelCatalogPendingContext.Provider>,
  )
  expect(pending).toContain('Loading models')
  expect(pending).not.toContain('Configure your provider')
  const answered = renderToStaticMarkup(
    <RuntimeModelSelector models={[]} onSwitchModel={noop} onSwitchReasoningEffort={noop} />,
  )
  expect(answered).toContain('Configure your provider')
})

test('a model whose provider is not connected leads to the providers, when there is a way', () => {
  const render = (onConfigure?: () => void) => renderToStaticMarkup(
    <TooltipProvider>
      <ModelSelectionList models={models} defaultModel="" value={null} onChange={() => {}} whyUnavailable={() => 'Codex is not connected'} onConfigure={onConfigure} />
    </TooltipProvider>,
  )
  expect(render()).toContain('disabled=""')
  expect(render(() => {})).not.toContain('disabled=""')
  expect(render(() => {})).toMatch(/>Codex is not <span[^>]*underline[^>]*>connected</)
})
