import { createRoot } from 'react-dom/client'
import { UserMessageContent } from '../src/components/chat/UserMessageContent'
import { configureRuntimeTransport } from '../src/lib/api'
import '../src/index.css'

configureRuntimeTransport({
  request: async () => Response.json({ commands: [{ name: 'usage', kind: 'builtin', description: 'Usage' }] }),
} as never)
createRoot(document.getElementById('root')!).render(<div style={{ display: 'grid', justifyItems: 'start', gap: 8 }}>
  <UserMessageContent content="/usage 30d" /><UserMessageContent content="usage 30d" />
</div>)
const check = async () => {
  for (let i = 0; i < 50 && !document.querySelector('[data-command]'); i++) await new Promise(resolve => setTimeout(resolve, 100))
  const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
  const [command, plain] = [...document.querySelectorAll<HTMLElement>('.text-surface')]
  assert(command.querySelector('[data-command]'), 'the command is recognized')
  const sizes = `${command.getBoundingClientRect().height} and ${plain.getBoundingClientRect().height}`
  assert(command.getBoundingClientRect().height === plain.getBoundingClientRect().height, `same height as a normal message: ${sizes}`)
  assert(getComputedStyle(command.firstElementChild!).color !== getComputedStyle(plain.firstElementChild!).color, 'commands keep their blue')
  document.getElementById('results')!.textContent = `PASS: a command's box matches a normal message (${sizes} px) and stays blue`
}
void check().catch(error => { document.getElementById('results')!.textContent = 'FAIL: ' + error.message })
