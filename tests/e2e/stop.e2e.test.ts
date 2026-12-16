/**
 * The Stop button stops a turn the user did not send in this tab: a hook's
 * run and a queued message. Driven through the UI only (sidebar, composer,
 * the Stop button), as a user.
 * Runs against a real runtime: `NUBOLS_BIN=… bun run test:e2e`.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { startHarness, sleep, waitFor, type Harness, type Page } from './harness'
import { fakeModel } from './fakeModel'

const suite = process.env.NUBOLS_BIN ? describe : describe.skip
const SHOTS = process.env.NUBOLS_E2E_SHOTS

suite('the Stop button', () => {
  let harness: Harness
  let page: Page
  // Slow enough to press Stop mid-run.
  beforeAll(async () => {
    harness = await startHarness(fakeModel({ chunkMs: 80, toolMs: 1500 }), { browser: true })
    page = harness.page!
  })
  afterAll(async () => { await harness?.close() })

  const text = () => page.evaluate<string>('[...document.querySelectorAll("[data-message-id]")].map(row => row.innerText).join("\\n")')
  const count = async (needle: string) => (await text()).split(needle).length - 1
  const shot = async (name: string) => { if (SHOTS) await page.screenshot(`${SHOTS}/${name}.png`) }
  const click = async (selector: string, what: string) => {
    const point = await waitFor(what, () => page.evaluate<{ x: number; y: number } | null>(`(() => {
      const element = document.querySelector(${JSON.stringify(selector)})
      if (!element) return null
      const box = element.getBoundingClientRect()
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    })()`))
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
      await page.send('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, button: 'left', clickCount: 1 })
  }
  const openChat = async (title: string) => {
    const point = await waitFor(`the "${title}" row`, () => page.evaluate<{ x: number; y: number } | null>(`(() => {
      const row = [...document.querySelectorAll('aside span')]
        .find(element => element.children.length === 0 && element.textContent?.trim().startsWith(${JSON.stringify(title)}))
      if (!row) return null
      const box = row.getBoundingClientRect()
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    })()`))
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
      await page.send('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, button: 'left', clickCount: 1 })
    await sleep(1200)
  }
  const send = async (message: string) => {
    await page.evaluate(`(() => {
      const textarea = document.querySelector('textarea')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(textarea, ${JSON.stringify(message)})
      textarea.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    await sleep(100)
    await click('button[aria-label="Send message"], button[aria-label="Queue message"]', 'the send button')
  }
  const stop = () => click('button[aria-label="Stop response"]', 'the Stop button')
  /** Nothing in the chat still runs: no "Working for", no running sheen. */
  const settled = () => page.evaluate<{ working: boolean; running: number }>(`({
    working: [...document.querySelectorAll('[data-message-id]')].some(row => row.innerText.includes('Working for')),
    running: document.querySelectorAll('[data-message-id] .tool-activity-running').length,
  })`)
  const idle = () => page.evaluate<boolean>(`Boolean(document.querySelector('button[aria-label="Send message"]'))`)

  test('stops a hook run', async () => {
    await (await harness.api('/chat/default', { message: 'Hello there' })).text()
    await page.goto('/')
    await openChat('Hello there')
    await waitFor('the first answer', async () => (await count('You said: “Hello there”')) === 1)

    await harness.fireHook('from the test')
    await waitFor('the hook run', async () => (await count('A webhook fired. Let me check.')) === 1, 30_000)
    await stop()
    await waitFor('the hook run to stop', idle, 10_000)
    await shot('hook-stopped')
    await sleep(4000)
    expect(await count('All checked: nothing needs attention.')).toBe(0)
    expect(await settled()).toEqual({ working: false, running: 0 })
  })

  test('stops a queued message once it runs', async () => {
    await send('Please write a long answer')
    await waitFor('the long answer', async () => (await count('Paragraph 1.')) === 1, 30_000)
    await send('Please write it again')
    await waitFor('the message to queue', () => page.evaluate<boolean>(`document.body.innerText.includes('Please write it again')`))
    // Stop the user's own answer: the queued message runs next.
    await stop()
    await waitFor('the queued message to run', async () => (await count('Paragraph 1.')) === 2, 30_000)
    await stop()
    await waitFor('the queued message to stop', idle, 10_000)
    await shot('queued-stopped')
    await sleep(4000)
    expect(await count('Paragraph 8.')).toBe(0)
    expect(await settled()).toEqual({ working: false, running: 0 })
  })
})
