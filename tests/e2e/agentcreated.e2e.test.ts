/**
 * A message from the Agents page opens its chat, and the agent it creates is on
 * the page when the user comes back.
 * Runs against a real runtime: `NUBOLS_BIN=… bun run test:e2e`.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { startHarness, waitFor, sleep, type Harness, type Page } from './harness'

const suite = process.env.NUBOLS_BIN ? describe : describe.skip
const SHOTS = process.env.NUBOLS_E2E_SHOTS

suite('the Agents page', () => {
  let harness: Harness
  let page: Page
  beforeAll(async () => {
    harness = await startHarness(({ messages }) => messages.some(message => message.role === 'tool_result')
      ? [{ event: { type: 'text', content: 'Created **helper**.\n\n' + Array.from({ length: 12 }, (_, index) => `- Note ${index + 1} about it.`).join('\n') } }]
      : [{ event: { type: 'tool', name: 'edit_file', args: { path: '../state/agents/helper.md', new_text: '---\ndescription: Helps out\n---\n\nHelp.\n' } } }],
    { browser: true })
    page = harness.page!
  })
  afterAll(async () => { await harness?.close() })

  const cards = () => page.evaluate<string[]>('[...document.querySelectorAll("article h2")].map(title => title.textContent)')

  const openAgents = () => waitFor('the Agents entry', () => page.evaluate<boolean>(`(() => {
    const entry = [...document.querySelectorAll('aside button')].find(button => button.textContent.trim() === 'Agents')
    entry?.click()
    return Boolean(entry)
  })()`))

  test('shows an agent its chat created', async () => {
    await page.goto('/')
    await openAgents()
    await waitFor('the cards', async () => (await cards()).includes('Configurer'))
    expect(await cards()).not.toContain('Helper')
    await page.evaluate(`(() => {
      const textarea = document.querySelector('textarea')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(textarea, 'Create an agent')
      textarea.dispatchEvent(new Event('input', { bubbles: true }))
      return new Promise(done => requestAnimationFrame(() => { document.querySelector('button[aria-label="Send message"]').click(); done(true) }))
    })()`)
    await waitFor('the answer', () => page.evaluate<boolean>(`document.body.innerText.includes('Note 12 about it')`))
    await sleep(600)
    if (SHOTS) await page.screenshot(`${SHOTS}/agents-page-chat.png`)
    // The chat opened in place of the page, whose list is up to date on return.
    expect(await cards()).toEqual([])
    await openAgents()
    await waitFor('the new card', async () => (await cards()).includes('Helper'), 5_000)
    if (SHOTS) await page.screenshot(`${SHOTS}/agents-page-after.png`)
  }, 60_000)
})
