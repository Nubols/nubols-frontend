import type { ComponentType } from 'react'

export interface ClaudeSetupProps {
  action: 'install' | 'login'
  onExit: (result: { code?: number | null; reason?: string | null; error?: string }) => void
}

/** Capabilities supplied by the application hosting the shared UI. */
export interface RuntimeHostServices {
  /** Native setup runs the official CLI in the same environment as the runtime. */
  claudeSetup?: ComponentType<ClaudeSetupProps>
  /** The same for Google's Antigravity CLI. Without it, the panel explains the steps instead. */
  antigravitySetup?: ComponentType<ClaudeSetupProps>
  claudeEnvironmentLabel?: string
  openExternalUrl?: (url: string) => Promise<void>
  interceptExternalLinks?: boolean
  /** Where new chats of this computer start until another folder is chosen; else the runtime's own. */
  readonly defaultFolder?: string
  chooseDirectory?: () => Promise<string | null>
  /** Native hosts can reference existing files without uploading runtime copies. */
  chooseAttachments?: () => Promise<{ file: File; path: string }[]>
  readClipboardImage?: () => Promise<File | null>
  /** Without it, menus leave Paste to the keyboard: browsers ask before every read. */
  readClipboardText?: () => Promise<string>
  /** Shows a file of the runtime in this computer's file manager. Absent when the runtime is elsewhere. */
  revealFile?: (path: string) => Promise<void>
  /** What this computer calls its file manager: "File Explorer", "Finder". */
  fileManagerName?: string
  /** Asks where to save a file. Without it the browser downloads it. */
  saveFile?: (name: string, content: Blob) => Promise<void>
  /** Scales the whole window (1 is 100%). Browsers have their own zoom, so only native apps supply it. */
  zoom?: { get: () => number; set: (factor: number) => Promise<void> }
  /** Native apps show the workspace's own menu wherever the web view would show its default one. */
  replaceContextMenu?: boolean
  preferences?: Pick<Storage, 'getItem' | 'setItem'>
}

const browserPreferences: Pick<Storage, 'getItem' | 'setItem'> = {
  getItem: key => globalThis.localStorage?.getItem(key) ?? null,
  setItem: (key, value) => globalThis.localStorage?.setItem(key, value),
}
let services: RuntimeHostServices = {}

/** Like RuntimeTransport, one host is active in each application surface. */
export function configureRuntimeHostServices(next: RuntimeHostServices): void {
  services = next
}

export function getRuntimeHostServices(): RuntimeHostServices & {
  preferences: Pick<Storage, 'getItem' | 'setItem'>
} {
  return { ...services, preferences: services.preferences ?? browserPreferences }
}
