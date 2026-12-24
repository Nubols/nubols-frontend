// Serve with `bun run dev`, then open /tests/fileListRemount.browser.html.
// The Files panel is built again when the workspace folder or the runtime
// changes. That must never leave the app on its error screen.
import { Component, StrictMode, useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { WorkspaceWorkbench } from '../src/components/workspace/Workbench'
import { configureRuntimeTransport } from '../src/lib/api'
import { createMockRuntimeTransport } from '../src/runtime/mockRuntime'
import '../src/index.css'

configureRuntimeTransport(createMockRuntimeTransport('workspace'))
let failure = ''
class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: Error) { failure ||= error.message }
  render() { return this.state.failed ? null : this.props.children }
}
const set: { current: (roots: string[], generation?: number) => void } = { current: () => {} }
export function App() {
  const [{ roots, generation }, update] = useState({ roots: ['/workspace'], generation: 0 })
  useEffect(() => { set.current = (roots, generation = 0) => update({ roots, generation }) }, [])
  return <div className="flex h-[500px]">{roots.map((root, index) =>
    <WorkspaceWorkbench key={`${index}:${generation}`} view="files" active chatName="a" workspaceRoot={root} onClose={() => {}} />)}</div>
}
// Development builds run in Strict Mode, which mounts everything twice.
const app = <Boundary><App /></Boundary>
createRoot(document.getElementById('root')!).render(location.search.includes('plain') ? app : <StrictMode>{app}</StrictMode>)

const pause = (ms = 250) => new Promise(resolve => setTimeout(resolve, ms))
async function run() {
  const step = async (label: string, roots: string[], generation = 0) => {
    set.current(roots, generation)
    await pause()
    if (failure) throw new Error(`${label}: ${failure}`)
  }
  await pause(1500)
  for (let i = 0; i < 3; i++) {
    await step(`another folder, round ${i + 1}`, ['/workspace/a'])
    await step(`back, round ${i + 1}`, ['/workspace'])
  }
  for (let i = 1; i < 4; i++) await step(`another runtime, round ${i}`, ['/workspace'], i)
  await step('closed', [])
  await step('opened again', ['/workspace'])
  await step('a second list beside it', ['/workspace', '/workspace/a'])
  await step('one of them rebuilt', ['/workspace/b', '/workspace/a'])
  await step('and a third', ['/workspace/b', '/workspace/a', '/workspace'])
  // What the drag library leaves behind when another copy of it still runs.
  await step('closed again', [])
  Object.assign(window, { __isReactDndBackendSetUp: true })
  await step('beside a running drag engine', ['/workspace/b', '/workspace/a', '/workspace'], 9)
  if (document.querySelectorAll('[role=tree]').length !== 3) throw new Error('every list shows')
  document.getElementById('results')!.textContent = 'PASS: file list rebuilds'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.message}` })
