import { useEffect, useRef, useState } from 'react'
import { knownWorkspaceImage, readWorkspaceImage } from '#nubols/lib/workspaceFiles'

/** A workspace picture's URL: null while it loads, with why when it cannot show. */
export function useWorkspaceImage(path: string, revision?: string): { url: string | null; size: number; error: string } {
  const [state, setState] = useState<{ path: string; url: string | null; size: number; error: string }>({ path, url: null, size: 0, error: '' })
  const read = useRef({ path, revision })
  useEffect(() => {
    // A new revision of the same file: what was read before may be old.
    const fresh = read.current.path === path && read.current.revision !== revision
    read.current = { path, revision }
    let active = true
    let url: string | null = null
    let shown: Blob | undefined
    const show = (blob: Blob) => {
      if (blob === shown) return
      const previous = url
      shown = blob
      url = URL.createObjectURL(blob)
      setState({ path, url, size: blob.size, error: '' })
      if (previous) URL.revokeObjectURL(previous)
    }
    const known = knownWorkspaceImage(path)
    if (known) show(known)
    readWorkspaceImage(path, fresh).then(blob => { if (active) show(blob) }, reason => {
      if (active) setState({ path, url: null, size: 0, error: reason instanceof Error ? reason.message : String(reason) })
    })
    return () => { active = false; if (url) URL.revokeObjectURL(url) }
  }, [path, revision])
  return state.path === path ? state : { url: null, size: 0, error: '' }
}
