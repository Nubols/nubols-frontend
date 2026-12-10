/**
 * The playground: a real runtime answered by the fake model, and the dev page
 * pointed at it, for testing the chat by hand (writing, tool runs, steering,
 * stopping, hooks, notices, switching chats, reopening the app).
 *
 *   NUBOLS_BIN=~/nubols-agent/nubols bun run playground
 *
 * Open the printed URL. The Playground panel at the top right starts each
 * scenario; everything else is the normal UI. Ctrl+C stops it all.
 */
import { startHarness } from './harness'
import { fakeModel } from './fakeModel'

const port = Number(process.env.PLAYGROUND_PORT ?? 5200)
// Without its page the playground is useless: stop everything, say why.
const harness = await startHarness(fakeModel(), { webPort: port, onWebExit: () => void harness.close().then(() => process.exit(1)) })
console.log(`Playground ready: ${harness.url}`)
console.log('Ctrl+C to stop.')
const stop = async () => { await harness.close(); process.exit(0) }
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
await new Promise(() => {})
