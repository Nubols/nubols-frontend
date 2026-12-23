// The right panel in the desktop app: its tools share the window buttons' row
// and drop below it only when they would run into them.
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { WorkbenchMenu, type WorkbenchView } from '../src/components/workspace/WorkbenchMenu'
import { windowChromeStyle } from '../src/lib/windowChrome'
import '../src/index.css'

localStorage.removeItem('nubols.workbench.width')
export function App() {
  const [view, setView] = useState<WorkbenchView | null>('files')
  return <div style={windowChromeStyle('controls-right', { extraRightControls: 1 })} className="relative flex h-[600px] w-full justify-end bg-black">
    <WorkbenchMenu open onOpenChange={() => {}} tabs={['files']} activeView={view} onSelect={setView} onSelectTab={setView} overShader={false} hideToggle>
      <div id="content" className="h-full border-t border-white/20 p-3 text-white">Content</div>
    </WorkbenchMenu>
    <div id="controls" className="absolute right-0 top-0 z-[130] h-9 w-44 bg-red-500/30" />
  </div>
}
createRoot(document.getElementById('root')!).render(<App />)

const pause = (ms = 350) => new Promise(resolve => setTimeout(resolve, ms))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
const press = async (key: string) => {
  document.querySelector('[role=separator]')!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); await pause()
}
async function run() {
  await pause()
  await press('End')
  assert(box('[role=toolbar]').top === 0 && box('[role=toolbar]').right <= box('#controls').left, 'a wide panel puts the tools beside the window buttons')
  assert(box('#content').top === box('#controls').bottom, 'with no space below them')
  const first = document.querySelector('[role=toolbar] button')!.getBoundingClientRect()
  assert(document.elementFromPoint(first.x + 16, first.y + 4)?.closest('[role=toolbar]'), 'and they can be clicked')
  const row = box('[role=toolbar]')
  assert(first.top - row.top === 4 && row.bottom - first.bottom === 4 && first.left - box('#workspace-tools-sidebar').left === 4, 'the same space above, below and beside the first one')
  await press('Home')
  assert(box('[role=toolbar]').top >= box('#controls').bottom, 'a narrow panel moves them below')
  assert(box('#content').top === box('[role=toolbar]').bottom, 'again with no space below them')
  if (location.hash !== '#narrow') await press('End')
  document.getElementById('results')!.textContent = 'PASS: tools beside the window buttons, below them when narrow'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.stack}` })
