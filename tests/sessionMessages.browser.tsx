import { createRoot } from 'react-dom/client'
import { MessageBubble } from '../src/components/chat/MessageBubble'
import { chatMessagesFromHistory } from '../src/hooks/useChat'
import '../src/index.css'

const [incoming] = chatMessagesFromHistory([{
  role: 'event', event: 'message', source: 'message:chat-123#1',
  content: 'Message from session "Math Research"\nHello from research\n\nSent by session "chat-123". If you have the send_message tool, you can reply with it to that session.',
}])
const [sent] = chatMessagesFromHistory([{
  role: 'assistant', content: '', tool_calls: [
    { id: 'send', name: 'send_message', args: { session: 'chat-123', message: 'Please check the proof.' }, result: { ok: true, session: 'chat-123', title: 'Math Research' } },
    { id: 'list', name: 'list_sessions', args: {}, result: { sessions: [{ id: 'chat-123', title: 'Math Research' }] } },
  ],
}])
createRoot(document.getElementById('root')!).render(<><MessageBubble message={incoming}/><MessageBubble message={sent}/></>)
const check = async () => {
  await new Promise(resolve => setTimeout(resolve, 200))
  const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
  assert(document.querySelectorAll('[data-hook-row]').length === 1, 'one incoming message heading')
  assert(document.body.textContent?.includes('Message from Math Research'), 'readable sender')
  assert(document.body.textContent?.includes('Sent message: Math Research'), 'readable recipient')
  for (const button of document.querySelectorAll<HTMLButtonElement>('button[aria-expanded="false"]')) button.click()
  await new Promise(resolve => setTimeout(resolve, 400))
  const text = document.body.textContent!
  assert(text.includes('Hello from research') && text.includes('Please check the proof.'), 'incoming and outgoing bodies')
  assert(!text.includes('Sent by session') && !text.includes('message:chat-123#1'), 'routing instructions hidden')
  document.getElementById('results')!.textContent = 'PASS: one message heading, sender and recipient titles, readable tool bodies, routing instructions hidden'
}
void check().catch(error => { document.getElementById('results')!.textContent = 'FAIL: ' + error.message })
