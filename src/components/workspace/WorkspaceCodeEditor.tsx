import { useLayoutEffect, useEffect, useRef } from 'react'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { LanguageDescription, syntaxHighlighting } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { Compartment } from '@codemirror/state'
import { EditorView, drawSelection, highlightSpecialChars, keymap, lineNumbers } from '@codemirror/view'
import { useThemePreference } from '#nubols/theme/theme'
import { codeForeground, codeTypography, editorSyntaxStyles } from '#nubols/lib/syntaxTheme'

interface Props {
  path: string
  content: string
  readOnly: boolean
  wrap?: boolean
  onChange: (content: string) => void
  onSave: (content: string) => void
}

const editorTheme = EditorView.theme({
  '&': {
    height: '100%',
    backgroundColor: 'transparent',
    color: 'inherit',
    fontSize: codeTypography.fontSize,
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { overflow: 'auto', fontFamily: codeTypography.fontFamily, lineHeight: codeTypography.lineHeight },
  '.cm-content': { minHeight: '100%', padding: '1rem 0' },
  '.cm-line': { padding: '0 1rem 0 .25rem' },
  // The gutter stays put while long lines scroll sideways under it, so it
  // needs the surface's colour (the workbench panel's), not transparent.
  '.cm-gutters': { backgroundColor: 'var(--color-surface-sidebar)', border: 'none', color: 'var(--color-text-disabled)' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 .75rem' },
  '.cm-cursor, .cm-dropCursor': { borderLeft: '1.5px solid var(--color-text-primary)' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'transparent' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: 'color-mix(in srgb, var(--color-control-primary) 22%, transparent)' },
})

export function WorkspaceCodeEditor({ path, content, readOnly, wrap = false, onChange, onSave }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const callbacks = useRef({ onChange, onSave })
  const editable = useRef(new Compartment())
  const highlighting = useRef(new Compartment())
  const language = useRef(new Compartment())
  const wrapping = useRef(new Compartment())
  const { resolvedTheme } = useThemePreference()
  useLayoutEffect(() => { callbacks.current = { onChange, onSave } }, [onChange, onSave])

  useEffect(() => {
    if (!host.current) return
    let mounted = true
    const editor = new EditorView({
      doc: content,
      parent: host.current,
      extensions: [
        highlightSpecialChars(),
        history(),
        drawSelection(),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        lineNumbers(),
        editorTheme,
        editable.current.of(EditorView.editable.of(!readOnly)),
        highlighting.current.of(syntaxHighlighting(editorSyntaxStyles[resolvedTheme])),
        language.current.of([]),
        wrapping.current.of(wrap ? EditorView.lineWrapping : []),
        keymap.of([{ key: 'Mod-s', run: current => { callbacks.current.onSave(current.state.doc.toString()); return true } }]),
        EditorView.updateListener.of(update => {
          if (update.docChanged) callbacks.current.onChange(update.state.doc.toString())
        }),
      ],
    })
    view.current = editor
    const description = LanguageDescription.matchFilename(languages, path.split('/').at(-1) ?? path)
    if (description) void description.load().then(support => {
      if (mounted) editor.dispatch({ effects: language.current.reconfigure(support) })
    }).catch(() => { /* Plain text remains editable if a language fails to load. */ })
    return () => { mounted = false; view.current = null; editor.destroy() }
    // A different tab mounts a fresh editor; updates to this tab are synchronized below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path])

  useEffect(() => {
    const editor = view.current
    if (!editor || editor.state.doc.toString() === content) return
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: content } })
  }, [content])

  useEffect(() => {
    view.current?.dispatch({ effects: editable.current.reconfigure(EditorView.editable.of(!readOnly)) })
  }, [readOnly])

  useEffect(() => {
    view.current?.dispatch({ effects: wrapping.current.reconfigure(wrap ? EditorView.lineWrapping : []) })
  }, [wrap])

  useEffect(() => {
    view.current?.dispatch({ effects: highlighting.current.reconfigure(syntaxHighlighting(editorSyntaxStyles[resolvedTheme])) })
  }, [resolvedTheme])

  return <div ref={host} aria-label={`Edit ${path}`} className="workspace-code-editor h-full min-h-0 w-full" style={{ color: codeForeground(resolvedTheme) }} />
}
