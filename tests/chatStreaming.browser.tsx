// Isolated streaming-completion and empty-chat layout regression.
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ChatPanel } from '../src/components/layout/ChatPanel'
import { useChat, type ChatMessage } from '../src/hooks/useChat'
import { MessageBubble } from '../src/components/chat/MessageBubble'
import { configureRuntimeHostServices } from '../src/runtime/hostServices'
import { configureRuntimeTransport, type Message } from '../src/lib/api'
import '../src/index.css'
let history: Message[] = []
let finish = () => {}
const noop = () => {}
const opened: string[] = []
configureRuntimeHostServices({ interceptExternalLinks: true, openExternalUrl: async url => { opened.push(url) } })
const searchTool = { type: 'tool_call' as const, id: 'web', name: 'WebSearch', args: { query: 'fixture' }, result: { output: 'Search output' } }
const change = { id: 'diff', path: 'sample.py', operation: 'modify', status: 'applied', patch: '@@ -1 +1 @@\n-old\n+new\n' }
const editTool = { type: 'tool_call' as const, id: 'edit', name: 'EditFile', args: { path: 'sample.py' }, result: { change } }
configureRuntimeTransport({
  request: async path => Response.json(path.split('?')[0] === '/chat/review' ? { messages: history } : path.includes('/workspace/changes/') ? { change } : []),
  reconnectingStream: () => ({ cancel() {} }),
  stream(path, options) {
    if (!options.init?.body) { if (path.endsWith('/stream')) queueMicrotask(() => options.onCompleteStatus?.(204)); return { cancel() {} } }
    const emit = options.onEvent as (event: unknown) => void
    setTimeout(() => {
      history = [{ role: 'user', content: 'Hello', created_at_ms: 1, request_id: 'run', history_start_index: 0, history_end_index: 0 }]
      emit({ type: 'user_accepted', message_index: 0, created_at_ms: 1, request_id: 'run' })
      emit({ type: 'tool_call', id: 'web', name: 'WebSearch', args: searchTool.args })
      emit({ type: 'tool_result', id: 'web', name: 'WebSearch', result: searchTool.result })
      emit({ type: 'text', content: 'A streaming answer' })
      finish = () => {
        emit({ type: 'text', content: ' ends here. [Documentation](https://example.com/docs)' })
        history.push({ role: 'assistant', content: '', tool_calls: [searchTool], created_at_ms: 2, history_start_index: 1, history_end_index: 2 })
        history.push({ role: 'assistant', content: 'A streaming answer ends here. [Documentation](https://example.com/docs)', created_at_ms: 3, history_start_index: 3, history_end_index: 3, history_revision: 'saved' })
        options.onDone?.()
      }
    }, 0)
    return { cancel() {} }
  },
})
export function App() {
  const [name, setName] = useState<string | null>(null)
  const [long, setLong] = useState(false)
  const chat = useChat(name)
  const shown: ChatMessage[] = long ? [...chat.messages, { id: 'long', role: 'assistant', blocks: [{ type: 'text', content: 'A long paragraph.\n\n'.repeat(80) }] }] : chat.messages
  return <><div className="runtime-main-pane flex h-[700px] w-full" style={{ '--desktop-titlebar-height': '36px' } as React.CSSProperties}>
    <ChatPanel chatName={name} {...chat} messages={shown} rows={shown} pendingInput={null} session={null} agents={[]} pendingAgent={null} onSend={text => chat.send(text)} onAbort={chat.abort} onRespond={noop} onSwitchAgent={noop} onFork={async () => {}} />
  </div><section id="tool-only"><MessageBubble message={{ id: 'tool-only', role: 'assistant', blocks: [searchTool], createdAtMs: 2 }} /></section><section id="diff"><MessageBubble message={{ id: 'diff', role: 'assistant', blocks: [editTool] }} /></section><button id="start" onClick={() => { setName('review'); void chat.send('Hello', 'review') }}>Start reply</button><button id="finish" onClick={() => finish()}>Finish reply</button><button id="long" onClick={() => setLong(true)}>Long transcript</button></>
}
createRoot(document.getElementById('root')!).render(<App />)
const pause = () => new Promise(resolve => setTimeout(resolve, 150))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
async function run() {
  await pause(); await pause()
  const empty = document.querySelector<HTMLElement>('[data-empty="true"]')!
  const scroll = document.querySelector<HTMLElement>('[data-scroll-viewport]')!
  const diagnostics = `empty ${empty.scrollHeight}/${empty.clientHeight}, transcript ${scroll.scrollHeight}/${scroll.clientHeight}`
  document.getElementById('results')!.textContent = diagnostics
  empty.scrollTop = 100
  assert(empty.scrollTop === 0, `empty chat should not scroll: ${diagnostics}`)
  document.getElementById('start')!.click(); await pause()
  const reply = [...document.querySelectorAll('[data-message-id]')].at(-1)!
  assert(reply.textContent?.includes('A streaming answer'), 'streaming answer visible')
  assert(!reply.querySelector('[aria-label="Fork chat from this message"]'), 'fork hidden during streaming')
  assert(!reply.querySelector('time,[aria-label="Copy message"],[aria-label="Good response"],[aria-label="Bad response"]'), 'no time or message buttons while streaming')
  assert(!document.querySelector('#tool-only time,#tool-only [aria-label="Good response"],#tool-only [aria-label="Fork chat from this message"]'), 'tool-only messages have no action footer')
  const tool = reply.querySelector<HTMLButtonElement>('button[aria-expanded]')!
  tool.click(); await pause()
  const toolOutput = reply.querySelector('.tool-output-scroller')!
  assert(getComputedStyle(toolOutput.querySelector('pre')!).fontSize === '11px', 'formatted tool output uses Raw typography')
  document.getElementById('finish')!.click(); await pause(); await pause()
  const saved = [...document.querySelectorAll('[data-message-id]')].at(-1)!
  assert(saved === reply && reply.isConnected, 'completion preserves the rendered reply node')
  assert(tool.isConnected && tool.getAttribute('aria-expanded') === 'true' && saved.querySelector('.tool-output-scroller') === toolOutput, 'open tool card keeps its node and expanded state at completion')
  assert(saved.textContent?.includes('A streaming answer ends here.'), 'complete text retained')
  assert(saved.querySelector('[aria-label="Fork chat from this message"]:not(:disabled)'), 'fork available after durable completion')
  saved.querySelector<HTMLAnchorElement>('a')!.click(); await pause()
  assert(opened[0] === 'https://example.com/docs', 'Markdown href opens through native host service')
  tool.click(); await pause(); await pause()
  assert(scroll.scrollHeight === scroll.clientHeight, 'short transcript has no caption overflow')
  document.getElementById('long')!.click(); await pause()
  assert(scroll.scrollHeight > scroll.clientHeight, 'long transcript remains scrollable')
  document.querySelector<HTMLButtonElement>('#diff button[aria-expanded]')!.click(); await pause(); await pause()
  const lastDiffLine = [...document.querySelectorAll('#diff [data-diff-kind]')].at(-1)!
  const diffScroller = document.querySelector('#diff .tool-output-scroller')!
  assert(lastDiffLine && Math.abs(lastDiffLine.getBoundingClientRect().bottom - diffScroller.getBoundingClientRect().bottom) < 1, 'no padding between the final diff row and Revert footer')
  assert(getComputedStyle(lastDiffLine).fontSize === '11px', 'tool diff typography matches Raw output')
  document.getElementById('results')!.textContent = 'PASS: tool-only/streaming footers absent; open tool nodes stable at completion; native Markdown links; Raw-matched fonts; diff footer has no gap; short/long scrolling'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.stack}` })
