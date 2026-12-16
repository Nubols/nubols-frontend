import { describe, expect, mock, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { HoverMenu } from '../../src/components/ui/hover-menu'
import { ModelSelectionList } from '../../src/components/ui/model-select'
import { TooltipProvider } from '../../src/components/ui/tooltip'
import { centerOptionInScrollers, chooseOption, revealSelectedOption, SELECTED_OPTION_SELECTOR } from '../../src/components/ui/selection'

describe('chooseOption', () => {
  test('picking the current option again closes without a change', () => {
    const select = mock(() => {})
    const close = mock(() => {})
    chooseOption({ selected: true, select, close })
    expect(select).not.toHaveBeenCalled()
    expect(close).toHaveBeenCalledTimes(1)
  })

  test('closes even in popups that stay open after a change', () => {
    const select = mock(() => {})
    const close = mock(() => {})
    chooseOption({ selected: true, select, close, keepOpen: true })
    expect(select).not.toHaveBeenCalled()
    expect(close).toHaveBeenCalledTimes(1)
  })

  test('a new option selects and closes, unless asked to stay open', () => {
    const order: string[] = []
    chooseOption({ selected: false, select: () => order.push('select'), close: () => order.push('close') })
    expect(order).toEqual(['select', 'close'])
    const close = mock(() => {})
    chooseOption({ selected: false, select: () => {}, close, keepOpen: true })
    expect(close).not.toHaveBeenCalled()
  })
})

// A list of `count` rows of `row` px inside a scroller of `height` px, laid out from y = 100.
function scroller(count: number, row: number, height: number, selected: number) {
  const list = {
    scrollTop: 0,
    scrollHeight: count * row,
    clientHeight: height,
    parentElement: null,
    getBoundingClientRect: () => ({ top: 100, height }),
  }
  const option = {
    scrollTop: 0, scrollHeight: row, clientHeight: row,
    parentElement: list,
    getBoundingClientRect: () => ({ top: 100 + selected * row - list.scrollTop, height: row }),
  }
  return { list, option }
}

describe('scroll to the selected option', () => {
  test('centers an option below the fold', () => {
    const { list, option } = scroller(20, 30, 200, 10)
    centerOptionInScrollers(option, list)
    expect(list.scrollTop).toBe(10 * 30 - (200 - 30) / 2)
  })

  test('stays within the scroll range at either end', () => {
    const first = scroller(20, 30, 200, 0)
    centerOptionInScrollers(first.option, first.list)
    expect(first.list.scrollTop).toBe(0)
    const last = scroller(20, 30, 200, 19)
    centerOptionInScrollers(last.option, last.list)
    expect(last.list.scrollTop).toBe(20 * 30 - 200)
  })

  test('does not scroll past the popup root', () => {
    const { list, option } = scroller(20, 30, 200, 10)
    const page = { ...scroller(100, 30, 200, 0).list }
    const root = { ...list, parentElement: page }
    option.parentElement = root
    centerOptionInScrollers(option, root)
    expect(page.scrollTop).toBe(0)
    expect(root.scrollTop).toBeGreaterThan(0)
  })

  test('finds the option through the shared marker and ignores lists with none', () => {
    const { list, option } = scroller(20, 30, 200, 10)
    const queries: string[] = []
    const root = (found: unknown) => ({ ...list, querySelector: (selector: string) => { queries.push(selector); return found } }) as unknown as Element
    revealSelectedOption(root(null))
    revealSelectedOption(root(option))
    expect(queries).toEqual([SELECTED_OPTION_SELECTOR, SELECTED_OPTION_SELECTOR])
    expect(list.scrollTop).toBe(215)
  })
})

describe('selectors mark their current option', () => {
  test('model list', () => {
    const html = renderToStaticMarkup(
      <TooltipProvider>
        <ModelSelectionList models={[{ slug: 'a' }, { slug: 'b' }] as never} defaultModel="a" value="b" onChange={() => {}} />
      </TooltipProvider>,
    )
    expect(html).toContain('role="listbox"')
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1)
    expect(html).toMatch(/aria-selected="true"[^>]*>(?:(?!<button).)*>b</)
  })

  test('hover menu', () => {
    const html = renderToStaticMarkup(
      <HoverMenu onDone={() => {}} items={[{ label: 'One', onSelect: () => {} }, { label: 'Two', active: true, onSelect: () => {} }]} />,
    )
    expect(html.match(/aria-current="true"/g)).toHaveLength(1)
  })
})
