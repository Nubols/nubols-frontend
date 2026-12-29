/**
 * The Subagents switch on Settings → Sessions: off by default, and the choice
 * is the runtime's, so it stays after a reload. Driven through the UI only.
 * Runs against a real runtime: `NUBOLS_BIN=… bun run test:e2e`.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { startHarness, sleep, waitFor, type Harness, type Page } from './harness'
import { fakeModel } from './fakeModel'

const suite = process.env.NUBOLS_BIN ? describe : describe.skip

suite('the Subagents setting', () => {
  let harness: Harness
  let page: Page
  beforeAll(async () => {
    harness = await startHarness(fakeModel(), { browser: true })
    page = harness.page!
  })
  afterAll(async () => { await harness?.close() })

  const clickWhere = async (what: string, find: string) => {
    const point = await waitFor(what, () => page.evaluate<{ x: number; y: number } | null>(`(() => {
      const element = (${find})
      if (!element) return null
      const box = element.getBoundingClientRect()
      return box.width ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : null
    })()`))
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
      await page.send('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, button: 'left', clickCount: 1 })
    await sleep(400)
  }
  const byText = (selector: string, text: string) =>
    `[...document.querySelectorAll(${JSON.stringify(selector)})].find(element => element.textContent?.trim() === ${JSON.stringify(text)} && element.getBoundingClientRect().width > 0)`
  const openSessionsSettings = async () => {
    await clickWhere('the account menu', `document.querySelector('button[aria-haspopup="dialog"] .bg-gradient-to-br')?.closest('button')`)
    await clickWhere('Settings in the menu', byText('[role="menuitem"]', 'Settings'))
    await clickWhere('the Sessions section', byText('.settings-sidebar button', 'Sessions'))
  }
  const switchState = () => waitFor('the Subagents switch', () => page.evaluate<string | null>(
    `(() => { const s = document.querySelector('button[role="switch"][aria-label="Subagents"]'); return s && !s.disabled ? s.getAttribute('data-state') : null })()`))

  test('is off by default and keeps the choice after a reload', async () => {
    await page.goto('/')
    await sleep(3000)
    await openSessionsSettings()
    expect(await switchState()).toBe('unchecked')
    await clickWhere('the Subagents switch', `document.querySelector('button[role="switch"][aria-label="Subagents"]')`)
    await waitFor('the switch turns on', async () => (await switchState()) === 'checked' || null)

    await page.goto('/')
    await sleep(3000)
    await openSessionsSettings()
    expect(await switchState()).toBe('checked')
  }, 120_000)
})
