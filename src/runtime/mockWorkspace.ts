import type { TerminalItem, WorkspaceChange, WorkspaceFileContent, WorkspaceFileEntry } from '../lib/api'

export const mockWorkspaceTerminals: (TerminalItem & { output: string })[] = [
  { name: 'dev-server', command: 'bun run dev', description: 'Frontend development server', running: true, started_at_ms: Date.now() - 90000,
    output: '$ bun run dev\nVITE ready in 482 ms\n\n  Local: http://localhost:5173/\n\n[vite] updated src/components/layout/Sidebar.tsx\n' },
  { name: 'unit-tests', command: 'bun test', description: 'Shared UI tests', running: false, exit_code: 0, started_at_ms: Date.now() - 60000,
    output: '$ bun test\n\n(pass) sidebar navigation\n(pass) message editing\n(pass) workspace file preview\n\n270 pass\n0 fail\n' },
  { name: 'release-build', command: 'bun run build', description: 'Production package build', running: false, exit_code: 0, started_at_ms: Date.now() - 30000,
    output: '$ bun run build\n\nChecking TypeScript...\nBuilding runtime-ui.css...\nGenerating package declarations...\n\nBuild complete.\n' },
]

const initialFiles: Record<string, string> = {
  'nubols-frontend/README.md': '# Nubols UI\n\nThe shared interface for Desktop and Cloud.\n\n## Development\n\nRun `bun run dev` to open the preview.\n',
  'nubols-frontend/package.json': '{\n  "name": "@nebula/runtime-ui",\n  "private": true,\n  "scripts": { "test": "bun test", "dev": "vite" }\n}\n',
  'nubols-frontend/src/components/layout/Sidebar.tsx': 'export function Sidebar() {\n  return <nav aria-label="Sessions">Workspace sessions</nav>\n}\n',
  'nubols-frontend/src/components/chat/MessageBubble.tsx': 'export function MessageBubble({ text }: { text: string }) {\n  return <div className="text-surface">{text}</div>\n}\n',
  'nubols-frontend/src/components/workspace/SettingsShell.tsx': 'export function SettingsShell() {\n  return <section aria-label="Settings">Workspace preferences</section>\n}\n',
  'nubols-frontend/src/theme/colors.css': ':root {\n  --color-surface-panel: #151515;\n  --color-text-primary: #f4f6f8;\n}\n',
  'nubols-frontend/tests/sidebar.test.ts': 'import { expect, test } from "bun:test"\n\ntest("sidebar has sessions", () => {\n  expect(["Design review", "Release notes"]).toHaveLength(2)\n})\n',
  // Long names in a nested folder, as phone screenshots and uploads arrive.
  'nubols-frontend/docs/screenshots/6663300542600011-IMG_1211.png': '',
  'nubols-frontend/docs/screenshots/6682057174194523-IMG_1215-sidebar-cut-off.png': '',
  'nubols-frontend/docs/mobile-layout.md': '# Phone layout\n\n- Keep labels readable.\n- Use consistent form fields.\n- Preserve horizontal scrolling in code and tables.\n',
  'nubols-agent/README.md': '# Nubols Agent\n\nA local runtime for your files and workflows.\n',
  'nubols-agent/docs/terminals.md': '# Terminals\n\nUse `/terminal` to list sessions. Press Escape twice to return to the chat.\n',
}

/** Stands in for a screenshot: a drawing, as the preview has no real files. */
const previewPicture = (file: string) => {
  const hue = [...file].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 360
  return `<svg xmlns="http://www.w3.org/2000/svg" width="780" height="480"><rect width="780" height="480" fill="hsl(${hue} 45% 22%)"/><circle cx="560" cy="170" r="90" fill="hsl(${hue} 70% 62%)"/><path d="M0 480 260 210 430 380 560 280 780 480Z" fill="hsl(${hue} 50% 40%)"/></svg>`
}

/** In-memory workspace fixtures. No disk reads, shell commands or external APIs. */
export function createMockWorkspace(chat: string, extraChanges: () => WorkspaceChange[] = () => []) {
  const files = new Map(Object.entries(initialFiles))
  const terminals = mockWorkspaceTerminals.map(terminal => ({ ...terminal }))
  const changes: WorkspaceChange[] = [
    { id: 'preview-sidebar', session: chat, run_id: 'preview-layout', path: 'nubols-frontend/src/components/layout/Sidebar.tsx', operation: 'modify', status: 'applied', patch: '@@ -1,3 +1,3 @@\n export function Sidebar() {\n-  return <nav>Sessions</nav>\n+  return <nav aria-label="Sessions">Workspace sessions</nav>\n }\n' },
    { id: 'preview-mobile-guide', session: chat, run_id: 'preview-layout', path: 'nubols-frontend/docs/mobile-layout.md', operation: 'create', status: 'applied', patch: '@@ -0,0 +1,5 @@\n+# Phone layout\n+\n+- Keep labels readable.\n+- Use consistent form fields.\n+- Preserve horizontal scrolling in code and tables.\n' },
    { id: 'preview-colors', session: chat, run_id: 'preview-layout', path: 'nubols-frontend/src/theme/colors.css', operation: 'modify', status: 'applied', patch: '@@ -1,4 +1,4 @@\n :root {\n-  --color-surface-panel: #111111;\n+  --color-surface-panel: #151515;\n   --color-text-primary: #f4f6f8;\n }\n' },
  ]
  const cleanPath = (value: string) => value.replace(/^\/workspace\/?/, '').replace(/^\.\/?/, '').replace(/\/$/, '')
  const fileResponse = (path: string): WorkspaceFileContent => ({ path, content: files.get(path)!, size: new TextEncoder().encode(files.get(path)!).length })
  return (path: string, init?: RequestInit): Response | undefined => {
    const url = new URL(path, 'https://preview.nubols.local')
    const route = url.pathname
    const method = init?.method?.toUpperCase() ?? 'GET'
    if (route === '/workspace/files') {
      const folder = cleanPath(url.searchParams.get('path') ?? '.')
      const prefix = folder ? `${folder}/` : ''
      const entries = new Map<string, WorkspaceFileEntry>()
      for (const [file, content] of files) {
        if (!file.startsWith(prefix)) continue
        const tail = file.slice(prefix.length), name = tail.split('/')[0]
        entries.set(name, { name, path: `${prefix}${name}`, type: tail.includes('/') ? 'directory' : 'file', size: tail.includes('/') ? 0 : new TextEncoder().encode(content).length })
      }
      return Response.json({ entries: [...entries.values()].sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name)) })
    }
    if (route === '/workspace/file') {
      const body = method === 'PUT' ? JSON.parse(String(init?.body ?? '{}')) : null
      const file = cleanPath(body?.path ?? url.searchParams.get('path') ?? '')
      if (!files.has(file)) return Response.json({ error: 'Preview file not found' }, { status: 404 })
      if (body) {
        if (body.expected_content !== files.get(file)) return Response.json({ error: 'Preview file changed; reload before saving.' }, { status: 409 })
        files.set(file, String(body.content))
      }
      return Response.json(fileResponse(file))
    }
    if (route === '/workspace/raw') {
      const file = cleanPath(url.searchParams.get('path') ?? '')
      if (!files.has(file)) return Response.json({ error: 'Preview file not found' }, { status: 404 })
      return /\.png$/.test(file)
        ? new Response(previewPicture(file), { headers: { 'Content-Type': 'image/svg+xml' } })
        : new Response(files.get(file), { headers: { 'Content-Type': file.endsWith('.svg') ? 'image/svg+xml' : 'application/octet-stream' } })
    }
    if (route === '/workspace/rename' && method === 'POST') {
      const body = JSON.parse(String(init?.body ?? '{}')) as { path: string; name: string }
      const from = cleanPath(body.path), to = [...from.split('/').slice(0, -1), body.name].join('/')
      if ([...files.keys()].some(file => file === to || file.startsWith(`${to}/`))) return Response.json({ error: 'A file or folder with this name already exists.' }, { status: 409 })
      for (const [file, content] of [...files]) if (file === from || file.startsWith(`${from}/`)) {
        files.delete(file)
        files.set(to + file.slice(from.length), content)
      }
      return Response.json({ path: to })
    }
    if (route === '/changes') return Response.json({ changes: [...extraChanges(), ...changes] })
    const changeMatch = route.match(/^\/changes\/([^/]+)(?:\/(revert|unrevert))?$/)
    const change = changes.find(item => item.id === changeMatch?.[1])
    if (change) {
      if (method === 'POST' && changeMatch?.[2]) change.status = changeMatch[2] === 'revert' ? 'reverted' : 'applied'
      return Response.json({ ok: true, change })
    }
    if (/^\/chat\/[^/]+\/system-prompt$/.test(route)) {
      const instructions = '# Preview system instructions\n\nYou help review the shared UI workspace.\n\n## Workflow\nRead the relevant files, make focused changes, and report checks.\n\n## Permissions\nAsk before destructive actions. Preserve unrelated work.\n\n## Response style\nUse clear explanations and link to changed files.\n'
      const project = '## Instructions from /workspace/AGENTS.md\n\nRun the related tests before finishing.\n'
      return Response.json({ chat, system_prompt: `${instructions}\n---\n\n${project}`, parts: [
        { kind: 'instructions', name: 'Nubols', path: '', text: instructions },
        { kind: 'project', name: 'AGENTS.md', path: '/workspace/AGENTS.md', text: project },
      ], tools: [{ name: 'read_file', description: 'Read a workspace file.' }, { name: 'search_files', description: 'Find matching text in the workspace.' }, { name: 'edit_file', description: 'Apply a focused file edit.' }] })
    }
    const stop = route.match(/^\/chat\/[^/]+\/terminals\/([^/]+)\/stop$/)
    if (stop && method === 'POST') {
      const terminal = terminals.find(item => item.name === decodeURIComponent(stop[1]))
      if (!terminal) return Response.json({ error: 'Preview terminal not found' }, { status: 404 })
      terminal.running = false
      terminal.exit_code = 130
      return Response.json({ ok: true })
    }
    if (/^\/chat\/[^/]+\/terminals$/.test(route)) return Response.json({ items: terminals.map(({ name, command, description, running, started_at_ms, exit_code }) => ({ name, command, description, running, started_at_ms, exit_code })) })
    return undefined
  }
}
