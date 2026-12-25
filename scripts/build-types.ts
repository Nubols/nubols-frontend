import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, relative, resolve } from 'node:path'

async function rewrite(directory: string): Promise<void> {
  for (const file of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, file.name)
    if (file.isDirectory()) { await rewrite(path); continue }
    if (!file.name.endsWith('.d.ts')) continue
    const source = await readFile(path, 'utf8')
    // Styles are shipped separately as runtime-ui.css, not under dist/types.
    const declarations = source.replace(/^import (['"])[^'"]+\.css\1;\r?\n/gm, '')
    const next = declarations.replace(/(['"])#nubols\/([^'"]+)\1/g, (_match, quote, module) => {
      const target = resolve('dist/types', module)
      const imported = relative(dirname(path), target).replaceAll('\\', '/')
      return `${quote}${imported.startsWith('.') ? imported : `./${imported}`}.js${quote}`
    })
    await writeFile(path, next)
  }
}
await rewrite(resolve('dist/types'))
await mkdir('dist/licenses', { recursive: true })
