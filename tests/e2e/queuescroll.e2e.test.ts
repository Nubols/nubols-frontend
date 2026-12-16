/**
 * Queued messages going into a chat scrolled to the bottom: the chat only
 * moves up (the new rows and the stream), never down and back while the
 * queue empties. Driven through the UI only, as a user.
 * Runs against a real runtime: `NUBOLS_BIN=… bun run test:e2e`.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { startHarness, sleep, waitFor, type Harness, type Page } from './harness'
import { fakeModel } from './fakeModel'

const suite = process.env.NUBOLS_BIN ? describe : describe.skip

suite('queued messages', () => {
  let harness: Harness
  let page: Page
  beforeAll(async () => {
    harness = await startHarness(fakeModel({ chunkMs: 40, toolMs: 600 }), { browser: true })
    page = harness.page!
  })
  afterAll(async () => { await harness?.close() })

  const text = () => page.evaluate<string>('[...document.querySelectorAll("[data-message-id]")].map(row => row.innerText).join("\\n")')
  const count = async (needle: string) => (await text()).split(needle).length - 1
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

  test('four short messages queued at the bottom of a long answer', async () => {
    // A short window, so the long answer scrolls.
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 520, deviceScaleFactor: 1, mobile: false })
    await page.goto('/')
    await clickSidebar('New Session')
    await send('Please write a long answer')
    await waitFor('the long answer to fill the screen', () => page.evaluate<boolean>(`(() => {
      const viewport = document.querySelector('[data-workspace-kind="chat"] [data-scroll-viewport]')
      return viewport.scrollHeight > viewport.clientHeight + 100
    })()`), 30_000)
    for (const message of ['Hello there', 'Hello there', 'Hello there', 'Hello there']) {
      await send(message)
      await sleep(250)
    }
    // Every frame: where the chat is scrolled, and whether a turn still runs.
    await page.evaluate(`(() => {
      window.__frames = []
      const viewport = document.querySelector('[data-workspace-kind="chat"] [data-scroll-viewport]')
      const tick = () => {
        window.__frames.push({
          top: viewport.scrollTop,
          busy: Boolean(document.querySelector('button[aria-label="Queue message"], button[aria-label="Stop response"]')),
        })
        if (!window.__stop) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })()`)
    await waitFor('the four answers', async () => (await count('You said: “Hello there”')) === 4, 90_000)
    await waitFor('the turn to end', () => page.evaluate<boolean>(`!document.querySelector('button[aria-label="Stop response"]')`), 30_000)
    await sleep(800)
    const frames = await page.evaluate<{ top: number; busy: boolean }[]>(`(window.__stop = true, window.__frames)`)
    // While the queue empties the chat never moves down (scrollTop going back).
    const downWhileBusy = frames.slice(1).flatMap((frame, index) =>
      frames[index].busy && frame.busy && frame.top < frames[index].top - 1 ? [Math.round(frames[index].top - frame.top)] : [])
    expect({ frames: frames.length > 30, downWhileBusy }).toEqual({ frames: true, downWhileBusy: [] })
  })
})
