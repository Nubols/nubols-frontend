import { createRoot } from 'react-dom/client'
import { Sidebar } from '../src/components/layout/Sidebar'
import { TooltipProvider } from '../src/components/ui/tooltip'
import { createHttpRuntimeTransport } from '../src/runtime/transport'
import '../src/index.css'
const noop = () => {}
const nothing = async () => {}
const gone = createHttpRuntimeTransport('http://gone.test', { fetch: (() => Promise.reject(new TypeError('no answer'))) as unknown as typeof fetch })
createRoot(document.getElementById('root')!).render(<TooltipProvider><div className="flex h-[300px] w-full">
  <Sidebar directory={{ id: 'local', label: 'Local', manage: noop, open: noop, peers: [{ id: 'cloud', label: 'Nubols Cloud', transport: gone }] }}
    connection="online" chats={[{ name: 'a', display_name: 'A session' }]} activeChat={null} activeView="sessions" onSelect={noop} onNew={noop} onNewInProject={noop}
    onDelete={nothing} onDeleteProject={nothing} onToggleHooks={nothing} onAgents={noop} onConnections={noop} onSearch={noop} onSettings={noop}
    brandLabel="Nubols" identityLabel="Test" identityInitial="T" externalNavigation={[]} overShader={false} />
</div></TooltipProvider>)
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const run = async () => {
  const header = (name: string) => [...document.querySelectorAll<HTMLElement>('aside button[aria-expanded]')].find(item => item.textContent?.startsWith(name))
  const status = (name: string) => header(name)?.querySelector('.sr-only')?.textContent
  const color = (name: string) => getComputedStyle(header(name)!.querySelector('[aria-hidden="true"]')!).backgroundColor
  for (let i = 0; i < 100 && status('Nubols Cloud') !== 'Offline'; i++) await pause(100)
  if (status('Local') !== 'Online') throw new Error('Local: ' + status('Local'))
  if (status('Nubols Cloud') !== 'Offline') throw new Error('Nubols Cloud: ' + status('Nubols Cloud'))
  if (color('Local') === color('Nubols Cloud')) throw new Error('both dots are ' + color('Local'))
  const dot = header('Nubols Cloud')!.querySelector('.sr-only')!.parentElement!
  dot.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse' }))
  await pause(900)
  if (document.querySelector('[role=tooltip]')?.textContent !== 'Offline') throw new Error('no tooltip')
  const tip = document.querySelector('[data-radix-popper-content-wrapper]')!.getBoundingClientRect()
  const gap = dot.querySelector('[aria-hidden="true"]')!.getBoundingClientRect().top - tip.bottom
  if (gap < 0 || gap > 10) throw new Error(`the tooltip is ${gap}px from the dot`)
  document.getElementById('results')!.textContent = 'PASS: each runtime shows whether it answers'
}
void run().catch(error => { document.getElementById('results')!.textContent = 'FAIL: ' + error.message })
