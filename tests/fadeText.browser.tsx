// Serve with `bun run dev`, then open /tests/fadeText.browser.html.
// One-line text fades where it is cut off, and only then.
import { createRoot } from 'react-dom/client'
import { CutStart } from '../src/components/ui/cut-start'
import { RunningText } from '../src/components/ui/running-text'
import '../src/index.css'

const long = 'Rework the release pipeline so nothing runs twice'
export function App() {
  return <div className="w-64 space-y-2 bg-[var(--color-surface-panel)] p-4 text-sm text-[var(--color-text-primary)]">
    <p id="cut" className="truncate">{long}</p>
    <p id="fits" className="truncate">Short title</p>
    <div className="flex gap-2"><span id="flex" className="min-w-0 truncate">{long}</span><span>12s</span></div>
    <p id="start" className="flex"><CutStart>src/components/workspace/panels/files/</CutStart><span className="shrink-0">index.tsx</span></p>
    <p id="whole" className="flex"><CutStart>src/</CutStart><span className="shrink-0">index.tsx</span></p>
    <p id="middle" className="truncate starts-cut">{long}</p>
    <div className="truncate"><RunningText text={long} /></div>
    <div className="truncate"><RunningText text="Short label" /></div>
    <p id="lines" className="line-clamp-3 leading-5">{`${long}. `.repeat(4)}</p>
    <p id="two" className="line-clamp-3 leading-5">{long}</p>
    <button id="grows" className="block w-full truncate text-left">{long}</button>
  </div>
}
createRoot(document.getElementById('root')!).render(<App />)

const pause = () => new Promise(resolve => setTimeout(resolve, 300))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const mask = (element: Element) => getComputedStyle(element).maskImage
async function run() {
  await pause()
  const at = (id: string) => document.getElementById(id)!
  assert(mask(at('cut')).includes('to left') && mask(at('flex')).includes('to left'), `cut-off text fades at its end: ${mask(at('cut'))}`)
  assert(mask(at('start').firstElementChild!).includes('to right'), 'a path cut at its start fades there')
  assert(at('start').lastElementChild!.getBoundingClientRect().right <= at('start').getBoundingClientRect().right + 1, 'its file name stays whole')
  assert(mask(at('whole').firstElementChild!) === 'none', 'and one that fits does not')
  assert((mask(at('middle')).match(/transparent|rgba\(0, 0, 0, 0\)/g) ?? []).length === 2, `a text from the middle of a longer one fades at both ends: ${mask(at('middle'))}`)
  assert(mask(at('fits')) === 'none', `text that fits does not: ${mask(at('fits'))}`)
  const [running, short] = document.querySelectorAll('.tool-activity-running')
  assert(mask(running) !== 'none' && mask(short) === 'none', 'the same for a running label')
  assert(at('lines').clientHeight === 60 && mask(at('lines')).includes('to left'), `the third line of a longer text fades: ${at('lines').clientHeight} ${mask(at('lines'))}`)
  assert(mask(at('two')) === 'none', 'a text that fits in three lines does not')
  at('grows').style.width = '600px'
  await pause()
  assert(mask(at('grows')) === 'none', 'the fade goes when the text gets room')
  document.getElementById('results')!.textContent = 'PASS: cut-off text fades'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.message}` })
