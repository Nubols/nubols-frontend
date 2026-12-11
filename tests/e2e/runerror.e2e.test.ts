/**
 * A run the provider fails (for example a used-up quota) keeps showing its
 * error after the user switches chats and comes back. Driven through the UI
 * only. Runs against a real runtime: `NUBOLS_BIN=… bun run test:e2e`.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { startHarness, sleep, waitFor, type Harness, type ModelRequest, type Page } from './harness'
import { fakeModel } from './fakeModel'

const suite = process.env.NUBOLS_BIN ? describe : describe.skip
const SHOTS = process.env.NUBOLS_E2E_SHOTS
const QUOTA = 'You exceeded your current quota, please check your plan and billing details.'

/** The playground model, except that "quota" messages, and the notice run
 *  after a "failing job", hit the provider's quota error. */
function quotaModel() {
  const base = fakeModel({ chunkMs: 40, toolMs: 300 })
  const said = (request: ModelRequest) => request.messages.filter(message => message.role === 'user').map(message => String(message.content ?? ''))
  return (request: ModelRequest) => {
    const last = [...request.messages].reverse().find(message => message.role === 'user' || message.role === 'event')
    const users = said(request)
    const fails = (last?.role === 'user' && /\bquota\b/i.test(String(last.content ?? '')))
      || (last?.role === 'event' && /finished/i.test(String(last.content ?? '')) && /failing job/i.test(users[users.length - 1] ?? ''))
    return fails ? [{ event: { type: 'error', message: QUOTA } }] : base(request)
  }
}

suite('a failed run', () => {
  let harness: Harness
  let page: Page
  beforeAll(async () => {
    harness = await startHarness(quotaModel(), { browser: true })
    page = harness.page!
  })
  afterAll(async () => { await harness?.close() })

  const text = () => page.evaluate<string>('[...document.querySelectorAll("[data-message-id]")].map(row => row.innerText).join("\\n")')
  const count = async (needle: string) => (await text()).split(needle).length - 1
  const shot = async (name: string) => { if (SHOTS) await page.screenshot(`${SHOTS}/${name}.png`) }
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
  /** Leaves for a fresh chat, then opens this one again from the sidebar. */
  const switchAwayAndBack = async (title: string) => {
    await clickSidebar('New Session')
    await send('Hello there')
    await waitFor('the other chat\'s answer', async () => (await count('You said: “Hello there”')) === 1, 30_000)
    await clickSidebar(title)
    await waitFor(`"${title}" to open`, async () => (await count(title)) >= 1, 20_000)
    await sleep(1000)
  }

  test('a message the provider fails', async () => {
    await page.goto('/')
    await clickSidebar('New Session')
    await send('quota check')
    await waitFor('the error', async () => (await count(QUOTA)) === 1, 30_000)
    await shot('error-live')
    await switchAwayAndBack('quota check')
    await shot('error-after-switch')
    expect(await count(QUOTA)).toBe(1)
  })

  test('a notice run the provider fails', async () => {
    await clickSidebar('New Session')
    await send('Start a background failing job')
    await waitFor('the job to start', async () => (await count('Running in background')) >= 1, 30_000)
    await waitFor('the job\'s reply', async () => (await count('I will react when it finishes')) === 1, 30_000)
    expect(await count(QUOTA)).toBe(0)
    await waitFor('the notice run\'s error', async () => (await count(QUOTA)) === 1, 30_000)
    await shot('notice-error-live')
    await switchAwayAndBack('Start a background failing job')
    await shot('notice-error-after-switch')
    expect(await count(QUOTA)).toBe(1)
  })
})
