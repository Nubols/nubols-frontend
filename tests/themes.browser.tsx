// Serve with `bun run dev`, then open /tests/themes.browser.html.
// Every theme can be picked, reaches the page, and keeps its text readable.
import { createRoot } from 'react-dom/client'
import { AppearanceSettings } from '../src/components/workspace/AppearanceSettings'
import { codeForeground, prismSyntaxStyle } from '../src/lib/prismStyle'
import { CODE_THEMES, initializeTheme, THEMES } from '../src/theme/theme'
import '../src/index.css'

localStorage.clear()
initializeTheme()
const page = document.documentElement
createRoot(document.getElementById('root')!).render(<div className="min-h-screen bg-[var(--color-surface-page)] p-6"><AppearanceSettings /></div>)

const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const wait = () => new Promise(resolve => setTimeout(resolve, 60))
const choice = (group: string, name: string) => document.querySelector<HTMLElement>(`[role="radiogroup"][aria-label="${group}"] [aria-label="${name}"]`)!
const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
const light = (color: string) => {
  canvas.fillStyle = color
  canvas.fillRect(0, 0, 1, 1)
  const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map(value => value / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => { const [low, high] = [light(a), light(b)].sort((x, y) => x - y); return (high + 0.05) / (low + 0.05) }
const color = (name: string) => getComputedStyle(page).getPropertyValue(`--color-${name}`).trim()

async function run() {
  await wait()
  const faint: string[] = []
  for (const mode of ['dark', 'light'] as const) {
    choice('Color mode', mode === 'dark' ? 'Dark' : 'Light').click()
    await wait()
    for (const theme of [...THEMES[mode]].reverse()) {
      choice(`${mode === 'dark' ? 'Dark' : 'Light'} theme`, theme.label).click()
      await wait()
      const where = `${mode} ${theme.id}`
      assert(page.dataset.theme === mode && (page.dataset.palette ?? 'nubols') === theme.id, `${where} is applied`)
      assert(color('surface-page') === theme.page, `${where}: the page colour in theme.ts matches the stylesheet: ${color('surface-page')}`)
      assert(document.querySelector<HTMLMetaElement>('meta[name=theme-color]')!.content === theme.page, `${where} colours the browser too`)
      const preview = choice(`${mode === 'dark' ? 'Dark' : 'Light'} theme`, theme.label).querySelector('[data-theme-preview]')!
      assert(getComputedStyle(preview).getPropertyValue('--color-surface-page').trim() === theme.page, `${where}: its preview shows its own colours`)
      // Borders can be off, so blocks, the message box and side panels must show by fill alone.
      for (const surface of ['sidebar', 'panel']) {
        const ratio = contrast(color(`surface-${surface}`), color('surface-page'))
        if (ratio < 1.04) faint.push(`${where}: ${surface} on the page ${ratio.toFixed(3)}`)
      }
      // Fields and pickers have no outline either.
      for (const control of ['control', 'input', 'overlay-field']) for (const surface of ['panel', 'overlay']) {
        // The composer's own fill is not used on menus and dialogs.
        if (control === 'input' && surface === 'overlay') continue
        const ratio = contrast(color(`surface-${control}`), color(`surface-${surface}`))
        if (ratio < (control === 'control' && surface === 'overlay' ? 1.03 : 1.07)) faint.push(`${where}: ${control} on ${surface} ${ratio.toFixed(3)}`)
      }
      for (const surface of ['page', 'sidebar', 'panel', 'overlay']) {
        for (const [text, least] of [['text-primary', 7], ['text-secondary', 7], ['text-muted', 4.5], ['text-subtle', 3.6], ['accent', 3.6]] as const) {
          const ratio = contrast(color(text), color(`surface-${surface}`))
          if (ratio < least) faint.push(`${where}: ${text} on ${surface} ${ratio.toFixed(2)}`)
        }
      }
      for (const { id } of CODE_THEMES) if (id !== 'nubols') {
        const style = prismSyntaxStyle(mode, id)
        for (const [token, ink] of [['text', codeForeground(mode, id)], ...['comment', 'keyword', 'string', 'number', 'function', 'property', 'url'].map(name => [name, String(style[name].color)])]) {
          const ratio = contrast(ink, color('surface-panel'))
          if (ratio < (token === 'comment' ? 2.7 : 4.5)) faint.push(`${where}: code ${id} ${token} ${ratio.toFixed(2)}`)
        }
      }
    }
  }
  assert(!faint.length, `readable text and visible surfaces:\n${faint.join('\n')}`)
  choice('Light theme', 'Paper').click()
  await wait()
  choice('Color mode', 'Dark').click()
  await wait()
  choice('Dark theme', 'OLED').click()
  choice('Code colors', 'Earth').click()
  await wait()
  choice('Color mode', 'Light').click()
  await wait()
  assert(page.dataset.palette === 'paper' && localStorage.getItem('nubols-page-dark') === '#000000', 'each mode remembers its own theme')
  choice('Color mode', 'System').click()
  await wait()
  assert(choice('Dark theme', 'OLED').ariaChecked === 'true' && choice('Light theme', 'Paper').ariaChecked === 'true', 'both are offered when the system decides')
  assert(choice('Code colors', 'Earth').ariaChecked === 'true', 'the code colours are kept')
  choice('Color mode', 'Dark').click()
  await wait()
}
run().then(() => { document.getElementById('results')!.textContent = 'PASS' }, error => { document.getElementById('results')!.textContent = `FAIL ${error.message}` })
