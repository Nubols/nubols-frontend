import { expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { LocalSettings } from '../../src/components/workspace/LocalSettings'

test('Models settings offer the send-messages switch, off until turned on', () => {
  const markup = renderToStaticMarkup(
    <LocalSettings section="models" profile={{ name: '', workspace: '', defaultModel: '', defaultEffort: null } as never} models={[]}
      runtimeModel="" runtimeEffort="medium" onSave={() => {}} sendMessages={false} onSendMessagesChange={() => {}} />,
  )
  expect(markup).toContain('Send messages between sessions')
  expect(markup).toContain('aria-label="Send messages between sessions"')
  expect(markup).toContain('aria-checked="false"')
})
