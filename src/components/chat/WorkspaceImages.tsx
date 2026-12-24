import { memo, useContext, useMemo } from 'react'
import { ImagePreview } from './ImagePreview'
import { useWorkspaceImage } from '#nubols/hooks/useWorkspaceImage'
import { WorkspacePathContext } from '#nubols/lib/fileLinks'
import { isImagePath, mentionedImages } from '#nubols/lib/workspaceFiles'

/** A reply that lists a whole folder of pictures shows the first ones. */
const MOST_IMAGES = 12

/** A workspace picture, drawn like one the user sent. Nothing shows for one that is not there. */
export function WorkspaceImage({ path, label }: { path: string; label?: string }) {
  const { url } = useWorkspaceImage(path)
  if (!url) return null
  return <ImagePreview src={url} label={label || path.split('/').at(-1)!} filePath={path} className="size-20 rounded-xl border border-[var(--color-border-default)]" />
}

/** The pictures a reply names, below its text. */
export const MentionedImages = memo(function MentionedImages({ markdown }: { markdown: string }) {
  const resolve = useContext(WorkspacePathContext)
  const paths = useMemo(() => {
    if (!resolve) return []
    const found = mentionedImages(markdown).map(resolve).filter((path): path is string => path !== null && isImagePath(path))
    return [...new Set(found)].slice(0, MOST_IMAGES)
  }, [markdown, resolve])
  if (paths.length === 0) return null
  return <div data-reply-images className="mt-2 flex max-w-full flex-wrap gap-2 empty:hidden">{paths.map(path => <WorkspaceImage key={path} path={path} />)}</div>
})
