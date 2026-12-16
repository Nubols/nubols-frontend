/**
 * A new chat opened while another chat is still answering shows only its own
 * rows. Driven through the UI only (sidebar clicks, the composer), as a user.
 * Runs against a real runtime: `NUBOLS_BIN=… bun run test:e2e`.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { startHarness, sleep, waitFor, type Harness, type Page } from './harness'
import { fakeModel } from './fakeModel'

const suite = process.env.NUBOLS_BIN ? describe : describe.skip
const SHOTS = process.env.NUBOLS_E2E_SHOTS

suite('a new chat', () => {
  let harness: Harness
  let page: Page
  // Slow enough that the long answer is still streaming when the new chat opens.
  beforeAll(async () => {
    harness = await startHarness(fakeModel({ chunkMs: 120, toolMs: 900 }), { browser: true })
    page = harness.page!
  })
  afterAll(async () => { await harness?.close() })

  const text = () => page.evaluate<string>('[...document.querySelectorAll("[data-message-id]")].map(row => row.innerText).join("\\n")')
  const count = async (needle: string) => (await text()).split(needle).length - 1
  const shot = async (name: string) => { if (SHOTS) await page.screenshot(`${SHOTS}/${name}.png`) }
  /** Clicks the sidebar entry with this exact text, as the user does. */
  const clickSidebar = async (label: string) => {
    const point = await waitFor(`the "${label}" entry`, () => page.evaluate<{ x: number; y: number } | null>(`(() => {
      const entry = [...document.querySelectorAll('aside span, aside button')]
        .find(element => element.textContent?.trim() === ${JSON.stringify(label)})
      if (!entry) return null
      const box = entry.getBoundingClientRect()
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    })()`))
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
      await page.send('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, button: 'left', clickCount: 1 })
    await sleep(800)
  }
  /** Types into the composer and sends it, or queues it while a run is going. */
  const send = async (message: string) => {
    await waitFor('the composer', () => page.evaluate<boolean>(`Boolean(document.querySelector('textarea'))`))
    await page.evaluate(`(() => {
      const textarea = document.querySelector('textarea')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(textarea, ${JSON.stringify(message)})
      textarea.dispatchEvent(new Event('input', { bubbles: true }))
      return new Promise(done => requestAnimationFrame(() => {
        document.querySelector('button[aria-label="Send message"], button[aria-label="Queue message"]').click()
        done(true)
      }))
    })()`)
  }

  test('opened while another chat streams a queued answer', async () => {
    await page.goto('/')
    await clickSidebar('New Session')
    await send('Start a background job')
    await waitFor('the job to start', async () => (await count('Running in background')) >= 1, 30_000)
    await send('Please write a long answer')
    await waitFor('the long answer to stream', async () => (await count('Paragraph 1.')) === 1, 30_000)

    await clickSidebar('New Session')
    await send('Hello there')
    await waitFor('the new chat\'s answer', async () => (await count('You said: “Hello there”')) === 1, 30_000)
    await shot('new-chat-while-other-streams')
    // Only the new chat's rows: nothing from the chat still answering.
    expect(await count('Please write a long answer')).toBe(0)
    expect(await count('Paragraph 1.')).toBe(0)
    expect(await count('Start a background job')).toBe(0)
    expect(await count('Hello there')).toBeGreaterThanOrEqual(1)
  })
})
