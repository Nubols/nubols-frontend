/**
 * The playground's Fire hook button: the runtime sends the hook to its chat
 * named "default", and the playground opens that chat so the run is seen,
 * whichever chat was open. Driven through the UI only, as a user.
 * Runs against a real runtime: `NUBOLS_BIN=… bun run test:e2e`.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { startHarness, sleep, waitFor, type Harness, type Page } from './harness'
import { fakeModel } from './fakeModel'

const suite = process.env.NUBOLS_BIN ? describe : describe.skip
const SHOTS = process.env.NUBOLS_E2E_SHOTS

suite('Fire hook in the playground', () => {
  let harness: Harness
  let page: Page
  beforeAll(async () => {
    harness = await startHarness(fakeModel({ chunkMs: 40, toolMs: 600 }), { browser: true })
    page = harness.page!
  })
  afterAll(async () => { await harness?.close() })

  const text = () => page.evaluate<string>('[...document.querySelectorAll("[data-message-id]")].map(row => row.innerText).join("\\n")')
  const count = async (needle: string) => (await text()).split(needle).length - 1
  const shot = async (name: string) => { if (SHOTS) await page.screenshot(`${SHOTS}/${name}.png`) }
  /** Clicks the first element matching `find` (a function body over `element`), as the user does. */
  const clickWhere = async (what: string, selector: string, match: string) => {
    const point = await waitFor(what, () => page.evaluate<{ x: number; y: number } | null>(`(() => {
      const element = [...document.querySelectorAll(${JSON.stringify(selector)})].find(element => ${match})
      if (!element) return null
      const box = element.getBoundingClientRect()
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    })()`))
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
      await page.send('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, button: 'left', clickCount: 1 })
    await sleep(800)
  }
  const send = async (message: string) => {
    await waitFor('the composer', () => page.evaluate<boolean>(`Boolean(document.querySelector('textarea'))`))
    await page.evaluate(`(() => {
      const textarea = document.querySelector('textarea')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(textarea, ${JSON.stringify(message)})
      textarea.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    await sleep(100)
    await clickWhere('the send button', 'button[aria-label="Send message"]', 'true')
  }

  test('opens the chat the hook runs in', async () => {
    await page.goto('/')
    await clickWhere('New Session', 'aside span, aside button', 'element.textContent?.trim() === "New Session"')
    await send('Hello there')
    await waitFor('the answer', async () => (await count('You said: “Hello there”')) === 1, 30_000)

    await clickWhere('the Fire hook button', 'button', 'element.textContent === "Fire hook"')
    await waitFor('the hook run in view', async () => (await count('A webhook fired. Let me check.')) === 1, 30_000)
    await shot('fire-hook-opened')
    // The hook's chat is open: the chat the user was in is not shown.
    expect(await count('You said: “Hello there”')).toBe(0)
  })
})
