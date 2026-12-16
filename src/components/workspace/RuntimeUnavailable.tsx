import type { ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '#nubols/components/ui/button'

export function RuntimeUnavailable({ checking, onRetry, error, actions }: { checking: boolean; onRetry: () => void; error?: string; actions?: ReactNode }) {
  return (
    <div className="relative z-[2] flex h-[var(--runtime-viewport-height,100dvh)] w-full items-center justify-center px-6">
      <div className="w-full max-w-[var(--content-width-narrow)] rounded-[var(--radius-surface)] bg-[var(--color-surface-glass)] p-4 shadow-[var(--shadow-surface)] backdrop-blur-[var(--blur-overlay)]">
        <h1 className="text-lg font-medium text-white/90">{checking ? 'Starting Nubols' : 'Nubols runtime unavailable'}</h1>
        <p className="mt-2 text-ui-md leading-6 text-white/45">
          {checking ? 'Starting your local runtime…' : error ?? 'Start the local runtime, then reconnect this interface.'}
        </p>
        {!checking && !error && <code className="mt-4 block rounded-xl bg-black/30 px-4 py-3 text-ui-sm text-white/65">nubols --serve</code>}
        <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={onRetry} disabled={checking}>
          <RefreshCw size={13} className={checking ? 'animate-spin' : ''} />
          {checking ? 'Connecting…' : 'Try again'}
        </Button>
        {!checking && actions}
        </div>
      </div>
    </div>
  )
}
