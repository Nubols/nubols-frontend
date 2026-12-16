/**
 * Whether this browser renders without a GPU (software WebGL, or WebGL
 * refused for performance). The shader shows a still image then, and the
 * page is marked with data-software-renderer so costly effects such as
 * backdrop blur can switch off in CSS.
 */
function detectSoftwareRenderer(): boolean {
  if (typeof document === 'undefined') return false
  const probe = document.createElement('canvas')
  const gl = probe.getContext('webgl2', { failIfMajorPerformanceCaveat: true })
  if (!gl) return true
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  if (!ext) return false
  const renderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) as string
  return /swiftshader|software|llvmpipe|mesa offscreen|microsoft basic/i.test(renderer)
}

export const IS_SOFTWARE_RENDERER = detectSoftwareRenderer()
if (IS_SOFTWARE_RENDERER) document.documentElement.dataset.softwareRenderer = ''

/** The backdrop behind settings, image previews and dialogs: black with a
 *  blur, or a plain darker black without a GPU (see index.css). */
export const MODAL_BACKDROP = 'modal-backdrop'
