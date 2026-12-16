// Serve with `bun run dev`, then open /tests/submenuSafeArea.browser.html.
import { createRoot } from 'react-dom/client'
import { HoverMenu } from '../src/components/ui/hover-menu'
import '../src/index.css'

// Headless browsers report (hover: none): force the desktop flyout mode under test.
const media = window.matchMedia.bind(window)
window.matchMedia = query => media(query.replace(/,\s*\(hover: none\)/, ''))

const leaf = (label: string) => ({ label, onSelect: () => {} })
createRoot(document.getElementById('root')!).render(
  <div className="p-10" style={{ width: 240 }}>
    <HoverMenu onDone={() => {}} items={[
      leaf('Analytics'),
      { label: 'Automation', submenu: ['Workflows', 'Triggers', 'Schedules', 'Approvals', 'Templates'].map(leaf) },
      leaf('Integrations'),
      { label: 'Security', submenu: ['Policies', 'Audit'].map(leaf) },
      leaf('Changelog'),
    ]} />
  </div>,
)

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
let last: Element | null = null
/** Real-browser-like pointer input: over/out on element changes, then a move. */
function moveTo(x: number, y: number) {
  const el = document.elementFromPoint(x, y)
  const init = { bubbles: true, clientX: x, clientY: y, pointerType: 'mouse', isPrimary: true }
  if (el !== last) {
    last?.dispatchEvent(new PointerEvent('pointerout', { ...init, relatedTarget: el }))
    el?.dispatchEvent(new PointerEvent('pointerover', { ...init, relatedTarget: last }))
    last = el
  }
  ;(el ?? document).dispatchEvent(new PointerEvent('pointermove', init))
}
const row = (label: string) => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(el => el.textContent?.includes(label))!
const center = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }
const openFlyout = () => document.querySelector('[aria-expanded="true"]')?.textContent ?? null
/** Moves in small steps, like a hand, without resting. */
async function glide(from: { x: number; y: number }, to: { x: number; y: number }, steps = 12) {
  for (let i = 1; i <= steps; i++) { moveTo(from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps); await wait(8) }
}

async function run() {
  await wait(300)
  const automation = center(row('Automation'))
  moveTo(automation.x, automation.y); await wait(30)
  assert(openFlyout()?.includes('Automation'), 'hovering an item opens its flyout')

  // Diagonal through Integrations to the bottom of the flyout: stays open.
  const templates = center(row('Templates'))
  await glide(automation, templates)
  assert(openFlyout()?.includes('Automation'), 'flyout survives a diagonal move across other items')

  // Resting on empty space inside the polygon keeps the flyout open.
  const gap = { x: row('Automation').closest('[role="menu"]')!.getBoundingClientRect().right + 3, y: center(row('Security')).y }
  await glide(templates, automation)
  await glide(automation, gap, 6)
  await wait(120)
  assert(openFlyout()?.includes('Automation'), 'resting on empty space inside the polygon keeps the flyout open')

  // Back on the trigger, then straight down: leaves the polygon, closes at once.
  await glide(gap, automation)
  moveTo(automation.x - 60, center(row('Integrations')).y); await wait(16)
  assert(openFlyout() === null, 'leaving the polygon closes the flyout')

  // Resting inside the polygon for 50ms hands over to the item under the cursor.
  moveTo(automation.x, automation.y); await wait(30)
  const security = center(row('Security'))
  const towards = { x: security.x + 70, y: security.y }
  moveTo(automation.x + 40, automation.y + 4); moveTo(towards.x, towards.y)
  assert(openFlyout()?.includes('Automation'), 'still inside the polygon')
  await wait(80)
  assert(openFlyout()?.includes('Security'), 'resting 50ms switches to the hovered submenu')

  document.getElementById('results')!.textContent = 'PASS: five-point polygon keeps diagonal moves and rests in gaps; leaving closes; 50ms rest on an item switches'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.stack}` })
