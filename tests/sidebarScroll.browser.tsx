import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Sidebar } from '../src/components/layout/Sidebar'
import '../src/index.css'
const noop = () => {}
export function App() {
  const [runtime, setRuntime] = useState('local')
  return <><button id="switch" onClick={() => setRuntime(value => value === 'local' ? 'cloud' : 'local')}>Switch</button><div className="flex h-[300px] w-full">
    <Sidebar key={runtime} directory={{id:runtime,label:runtime,peers:[],manage:noop,open:noop}}
      chats={Array.from({length:60}, (_,i) => ({name:'chat-'+i,display_name:'Conversation '+i}))}
      activeChat={null} activeView="sessions" onSelect={noop} onNew={noop} onNewInProject={noop}
      onDelete={async()=>{}} onDeleteProject={async()=>{}} onToggleHooks={async()=>{}}
      onAgents={noop} onConnections={noop} onSearch={noop} onSettings={noop}
      brandLabel="Nubols" identityLabel="Test" identityInitial="T" externalNavigation={[]} overShader={false}/>
  </div></>
}
createRoot(document.getElementById('root')!).render(<App/>)
const pause = () => new Promise(resolve => setTimeout(resolve, 600))
const run = async () => {
  await pause()
  const viewport = () => document.querySelector<HTMLElement>('aside [data-scroll-viewport]')!
  viewport().scrollTop = 300
  await pause()
  const previous = viewport().scrollTop
  if (previous < 100) throw new Error('fixture did not scroll')
  document.getElementById('switch')!.click()
  await pause()
  if (viewport().scrollTop !== 0) throw new Error('new runtime inherited another runtime scroll')
  document.getElementById('switch')!.click()
  await pause()
  if (Math.abs(viewport().scrollTop - previous)>1) throw new Error('scroll position lost after remount')
  document.getElementById('results')!.textContent='PASS: sidebar scroll restored per runtime after remount'
}
void run().catch(error=>{document.getElementById('results')!.textContent='FAIL: '+error.message})
