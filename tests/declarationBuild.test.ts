import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

test('package declarations omit source CSS imports and resolve internal type aliases', () => {
  const root = mkdtempSync(join(tmpdir(), 'nubols-declaration-test-'))
  try {
    mkdirSync(join(root, 'dist/types/runtime'), { recursive: true })
    mkdirSync(join(root, 'src/assets/fonts'), { recursive: true })
    const declaration = join(root, 'dist/types/runtime/index.d.ts')
    writeFileSync(declaration, `import '../index.css';\nexport { Button } from '#nubols/components/ui/button';\nexport type Label = string;\n`)
    const result = Bun.spawnSync([process.execPath, resolve(import.meta.dir, '../scripts/build-types.ts')], {
      cwd: root,
      stdout: 'pipe',
      stderr: 'pipe',
    })
    expect(result.exitCode).toBe(0)
    const output = readFileSync(declaration, 'utf8')
    expect(output).not.toContain('index.css')
    expect(output).not.toContain('#nubols/')
    expect(output).toContain("'../components/ui/button.js'")
    expect(output).toContain('export type Label = string;')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
