import { expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import { splitMarkdown } from '../src/lib/markdownChunks'

const reply = `Intro with **bold**.

# Heading

- one

  Still in the first item

- two
  \`\`\`js
  const a = 1

  Text = 'inside code'
  \`\`\`

After the list
wraps here

1. first

2. second

| a | b |
| - | - |
| 1 | 2 |

**Title**

\`\`\`md
Paragraph in code

Another one
\`\`\`

$$
x

Y
$$

> quote

> again

Last paragraph`

const html = (text: string) => renderToStaticMarkup(<ReactMarkdown remarkPlugins={[remarkGfm, [remarkMath, { singleDollarTextMath: false }]]}>{text}</ReactMarkdown>)
const squash = (text: string) => text.replace(/>\n+</g, '><')

test('pieces render like the whole reply at every point of the stream', () => {
  for (let end = 1; end <= reply.length; end += 7) {
    const text = reply.slice(0, end)
    expect(squash(splitMarkdown(text).map(html).join(''))).toBe(squash(html(text)))
  }
})

test('text added at the end only changes the last piece', () => {
  let before: string[] = []
  for (const word of reply.match(/\S+\s*/g)!) {
    const after = splitMarkdown(before.join('\n') + word)
    expect(after.slice(0, before.length - 1)).toEqual(before.slice(0, -1))
    before = after
  }
  expect(before.length).toBe(5)
})

test('link and footnote definitions keep the text whole', () => {
  expect(splitMarkdown('See [docs][1].\n\nMore text\n\n[1]: https://example.com')).toHaveLength(1)
})
