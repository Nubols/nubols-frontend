/**
 * The scripted model behind the playground and the e2e tests. It answers the
 * runtime like a real model would: streamed text, runs of tool calls, and
 * reactions to notices, hooks and steering.
 *
 * What it does depends on what started the current turn:
 * - a message containing "tools": a long run of reads, searches and commands;
 * - "write": a long answer streamed slowly (time to steer or stop it);
 * - "background": starts a background job; its notice starts another run;
 * - "quota": the provider's quota error ("background … quota": the job's
 *   notice run hits it instead);
 * - any other message: a short streamed answer;
 * - a terminal notice or the `play` webhook hook: a short run of tools.
 * A message sent while it works (steering) becomes the new start: it answers it.
 */
import type { ModelMessage, ModelRequest, ModelStep } from './harness'

type Event = Record<string, unknown>

/** The speed the fake model types and works at; tests make it faster. */
export interface Pace { chunkMs: number; toolMs: number }
export const PLAYGROUND_PACE: Pace = { chunkMs: 90, toolMs: 700 }

function words(text: string, pace: Pace): ModelStep {
  const chunks = text.match(/\S+\s*/g) ?? []
  const step: ModelStep = []
  for (let index = 0; index < chunks.length; index += 2)
    step.push({ event: { type: 'text', content: chunks.slice(index, index + 2).join('') }, delayMs: pace.chunkMs })
  return step
}

const tool = (name: string, args: Record<string, unknown>, pace: Pace, delayMs = pace.toolMs): ModelStep =>
  [{ event: { type: 'tool', name, args } as Event, delayMs }]

const text = (message: ModelMessage) => typeof message.content === 'string' ? message.content : JSON.stringify(message.content ?? '')

/** The message that started the current run: a user message, a notice or a hook. */
function trigger(messages: ModelMessage[]): { message: ModelMessage; steps: number } {
  let steps = 0
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index] as ModelMessage & { silent?: boolean; passive?: boolean }
    if (message.role === 'tool_result') steps++
    if (message.silent || message.passive) continue
    if (message.role === 'user' || message.role === 'event') return { message, steps }
  }
  return { message: messages[messages.length - 1], steps }
}

const LONG_RUN: ((pace: Pace) => ModelStep)[] = [
  pace => [...words('Let me look around the project first. ', pace), ...tool('list_files', { path: '.' }, pace)],
  pace => tool('read_file', { path: 'README.md' }, pace),
  pace => tool('read_file', { path: 'docs/guide.md' }, pace),
  pace => tool('search_files', { pattern: '^## |^###', path: '.' }, pace),
  pace => tool('search_files', { pattern: '^## |^###', path: 'docs' }, pace),
  pace => tool('search_files', { pattern: 'start' }, pace),
  pace => [...words('Now the sources. ', pace), ...tool('read_file', { path: 'src/server.ts' }, pace)],
  pace => tool('read_file', { path: 'src/client.ts' }, pace),
  pace => tool('bash', { cmd: 'sleep 2 && echo built', description: 'Build the project' }, pace),
  pace => tool('bash', { cmd: 'ls src', description: 'List the sources' }, pace),
  pace => words(
    'Here is what I found.\n\n## Summary\n\n- The README explains **setup** and **usage**.\n' +
    '- `src/server.ts` starts the server and `src/client.ts` calls it.\n- The build succeeds.\n\n' +
    '| File | Purpose |\n| --- | --- |\n| server.ts | Starts the server |\n| client.ts | Calls it |\n\nAnything else to check?', pace),
]

const SHORT_RUN = (reason: string): ((pace: Pace) => ModelStep)[] => [
  pace => [...words(`${reason} Let me check. `, pace), ...tool('read_file', { path: 'README.md' }, pace)],
  pace => tool('search_files', { pattern: 'TODO' }, pace),
  pace => tool('bash', { cmd: 'sleep 1 && echo checked', description: 'Check the project' }, pace),
  pace => words('All checked: nothing needs attention.', pace),
]

export const QUOTA_ERROR = 'You exceeded your current quota, please check your plan and billing details.'
const quotaError: ModelStep = [{ event: { type: 'error', message: QUOTA_ERROR } }]

export function fakeModel(pace: Pace = PLAYGROUND_PACE) {
  return (request: ModelRequest): ModelStep => {
    const { message, steps } = trigger(request.messages)
    // Only what the user or hook said: the runtime's notes (a steered message
    // arrives inside one that mentions "background") are not part of it.
    const said = text(message).replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim()
    const lastUser = [...request.messages].reverse().find(entry => entry.role === 'user')
    const userSaid = lastUser ? text(lastUser).replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '') : ''
    let run: ((pace: Pace) => ModelStep)[]
    if (message.role === 'event' && /\bquota\b/i.test(userSaid) && !(message as { hook?: string }).hook) {
      return quotaError
    } else if (message.role !== 'event' && /\bquota\b/i.test(said) && !/\bbackground\b/i.test(said)) {
      return quotaError
    } else if (message.role === 'event') {
      run = (message as { hook?: string }).hook ? SHORT_RUN('A webhook fired.') : SHORT_RUN('A background job finished.')
    } else if (/\btools\b/i.test(said)) {
      run = LONG_RUN
    } else if (/\bwrite\b/i.test(said)) {
      run = [pace => words(Array.from({ length: 8 }, (_, index) =>
        `Paragraph ${index + 1}. This answer streams slowly so you can steer or stop it while it writes. ` +
        'Every few words arrive with a short pause, like a real model typing.').join('\n\n'), { ...pace, chunkMs: pace.chunkMs * 2 })]
    } else if (/\bbackground\b/i.test(said)) {
      run = [
        pace => tool('bash', { cmd: 'sleep 4 && echo done', description: 'Long background job', background: true }, pace),
        pace => words('The job runs in the background; I will react when it finishes.', pace),
      ]
    } else {
      run = [pace => words(`You said: “${said.slice(0, 120)}”. This is the playground model; try a message with tools, write or background.`, pace)]
    }
    return run[Math.min(steps, run.length - 1)](pace)
  }
}
