/**
 * A running turn shown again after switching chats or reopening the app keeps
 * the chat's history and shows once (no saved copy next to the live one).
 * Runs against a real runtime: `NUBOLS_BIN=… bun run test:e2e`.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { startHarness, sleep, waitFor, type Harness, type Page } from './harness'
import { fakeModel } from './fakeModel'

const suite = process.env.NUBOLS_BIN ? describe : describe.skip
const SHOTS = process.env.NUBOLS_E2E_SHOTS

suite('a rejoined run', () => {
  let harness: Harness
  let page: Page
  // Slow enough that the run is still going while the test switches and resumes.
  beforeAll(async () => {
    harness = await startHarness(fakeModel({ chunkMs: 60, toolMs: 900 }), { browser: true })
    page = harness.page!
  })
  afterAll(async () => { await harness?.close() })

  // The chat's rows only, not the sidebar or composer.
  const text = () => page.evaluate<string>('[...document.querySelectorAll("[data-message-id]")].map(row => row.innerText).join("\\n")')
  const count = async (needle: string) => (await text()).split(needle).length - 1
  const shot = async (name: string) => { if (SHOTS) await page.screenshot(`${SHOTS}/${name}.png`) }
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
  /** Types into the composer and sends, as the user does, once the last reply has ended. */
  const send = async (message: string) => {
    await waitFor('the last reply to end', () => page.evaluate('document.querySelector("textarea")?.placeholder === "Send a message…"'))
    return page.evaluate(`(() => {
    const textarea = document.querySelector('textarea')
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(textarea, ${JSON.stringify(message)})
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    return new Promise(done => requestAnimationFrame(() => {
      document.querySelector('button[aria-label="Send message"]').click()
      done(true)
    }))
  })()`)
  }
  /** The app going to the background and coming back (phone lock, tab switch). */
  const reopen = async () => {
    await page.evaluate(`(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
      document.dispatchEvent(new Event('visibilitychange'))
    })()`)
    await sleep(1800)
    await page.evaluate(`(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
      document.dispatchEvent(new Event('visibilitychange'))
    })()`)
    await sleep(1500)
  }
  const expectOnce = async (needles: string[]) => {
    const shown = await text()
    for (const needle of needles) expect({ needle, times: shown.split(needle).length - 1 }).toEqual({ needle, times: 1 })
  }

  test('switching chats and reopening during a run the user started', async () => {
    await (await harness.api('/chat/default', { message: 'Hello there' })).text()
    await (await harness.api('/chat/other', { message: 'A second chat' })).text()
    await page.goto('/')
    await openChat('Hello there')
    await waitFor('the first answer', async () => (await count('You said: “Hello there”')) === 1)

    await send('Run the tools tour')
    await waitFor('the run to be under way', async () => (await count('Let me look around the project first.')) >= 1)
    await sleep(2500)

    await openChat('A second chat')
    await openChat('Hello there')
    await shot('user-run-switched')
    await expectOnce(['You said: “Hello there”', 'Run the tools tour', 'Let me look around the project first.'])

    await reopen()
    await shot('user-run-reopened')
    await expectOnce(['You said: “Hello there”', 'Run the tools tour', 'Let me look around the project first.'])
    await waitFor('the run to finish', async () => (await count('Anything else to check?')) === 1, 60_000)
    await expectOnce(['You said: “Hello there”', 'Run the tools tour', 'Let me look around the project first.'])
  })

  test('switching chats and reopening during a background notice run and a hook run', async () => {
    await send('Start a background job')
    await waitFor('the notice run', async () => (await count('A background job finished. Let me check.')) >= 1, 30_000)

    await openChat('A second chat')
    await openChat('Hello there')
    await shot('notice-run-switched')
    await expectOnce(['You said: “Hello there”', "Terminal 'bash-1' finished", 'A background job finished. Let me check.'])

    await reopen()
    await shot('notice-run-reopened')
    await expectOnce(['You said: “Hello there”', "Terminal 'bash-1' finished", 'A background job finished. Let me check.'])
    await waitFor('the notice run to finish', async () => (await count('All checked: nothing needs attention.')) === 1, 60_000)

    await harness.fireHook('from the test')
    await waitFor('the hook run', async () => (await count('A webhook fired. Let me check.')) >= 1, 30_000)
    await openChat('A second chat')
    await openChat('Hello there')
    await reopen()
    await shot('hook-run-reopened')
    await expectOnce(['You said: “Hello there”', "Terminal 'bash-1' finished", 'A webhook fired. Let me check.'])
    // The hook's own row: once, titled with the hook's name.
    expect(await page.evaluate<number>(`document.querySelectorAll('[data-hook-row]').length`)).toBe(2)
    await waitFor('the hook run to finish', async () => (await count('All checked: nothing needs attention.')) === 2, 60_000)
    await expectOnce(['You said: “Hello there”', "Terminal 'bash-1' finished", 'A webhook fired. Let me check.'])
  })
})
