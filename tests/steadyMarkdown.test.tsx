import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import { steadyMarkdown } from '../src/lib/steadyMarkdown'

const REPLIES = {
  'bold, lists and a table': `I'm Claude, built on the **Claude Agent SDK**. Here's the *short* answer.

| ID | Product | Price |
|----|:-------:|------:|
| 1 | **Mouse** | $25.00 |
| 2 | \`Hub\` | $35.00 |

- **Highest revenue:** the 27" Monitor, at $8,800.
- **Most sold:** the Hub (150 units).
  - nested *item* with \`code\`

**Next steps**

1. Open [the file](src/lib/api.ts:12) and read it.
2. Run \`bun test\` twice.`,
  'a list right after its line': `These are the options:
- one thing
- another **thing**

And then:
1. first
2. second

## A heading

Some text with ~~old~~ new words, 5 * 3 and snake_case_name.

> A quote with **bold** in it.

---

The end, see [docs](https://example.com/a?b=c).`,
  'code and tasks': `Run this:

\`\`\`bash
make test
\`\`\`

- [ ] to do
- [x] done

Use \`a | b\` as a note.`,
  'Spanish': `Los arándanos pasan de **verde** a *rojizo*. ¿Por qué?

**Antocianinas:** cambian con el **pH**:
- ácido: rojo
- neutro: morado`,
}

/** The text and the blocks that a reader sees, in order. */
const seen = (markdown: string) => {
  const html = renderToStaticMarkup(<ReactMarkdown remarkPlugins={[remarkGfm, [remarkMath, { singleDollarTextMath: false }]]}>{markdown}</ReactMarkdown>)
  const blocks = [...html.matchAll(/<(h[1-6]|table|th|ul|ol|li|pre|blockquote|hr|input|strong|em|del|code|a)\b/g)].map(match => match[1])
  return { text: html.replace(/<[^>]+>/g, '').replace(/\s+/g, ''), blocks: blocks.join(' ') }
}
/** How often what was already shown changed while the reply was written. */
const changes = (reply: string, shown: (markdown: string) => string) => {
  const whole = seen(reply), bad: string[] = []
  for (let length = 1; length <= reply.length; length++) {
    const now = seen(shown(reply.slice(0, length)))
    if (!whole.text.startsWith(now.text) || !whole.blocks.startsWith(now.blocks)) bad.push(JSON.stringify(reply.slice(Math.max(0, length - 24), length)))
  }
  return bad
}

describe('a reply that is still being written', () => {
  for (const [name, reply] of Object.entries(REPLIES)) test(`shows nothing that changes later: ${name}`, () => {
    if (process.env.COUNT) console.log(name, 'raw', changes(reply, text => text).length, 'steady', changes(reply, steadyMarkdown).length, 'of', reply.length)
    expect(changes(reply, steadyMarkdown)).toEqual([])
  })
  test('waits for a formula to be whole', () => {
    expect(steadyMarkdown('So $$\\frac{a}')).toBe('So ')
    expect(steadyMarkdown('So $$x$$ is')).toBe('So $$x$$ is')
    expect(steadyMarkdown('So \\(x')).toBe('So ')
  })
  test('goes on after marks that never close', () => {
    expect(steadyMarkdown('kill `$$` and 5*3 _x')).toBe('kill `$$` and 5*3 _x_')
    expect(steadyMarkdown('a $$ ' + 'word '.repeat(200))).toContain('word word')
    expect(steadyMarkdown('one [two\nthree')).toBe('one [two\nthree')
    expect(steadyMarkdown('see [1] too')).toBe('see [1] too')
  })
})
