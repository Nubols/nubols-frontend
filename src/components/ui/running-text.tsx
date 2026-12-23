import { cn } from '#nubols/lib/utils'

const CYCLE_S = 1.65

/**
 * The label of something still running: a light passes over it word by word.
 * Each word only changes its text colour. A gradient clipped to the text looks
 * smoother, but Windows draws clipped text with thinner strokes than the rows
 * around it.
 */
export function RunningText({ text, className }: { text: string; className?: string }) {
  const words = text.split(/(\s+)/)
  return <span className={cn('tool-activity-running', className)}>
    {words.map((word, index) => /^\s*$/.test(word) ? word
      : <span key={index} style={{ animationDelay: `${(index / words.length) * CYCLE_S * 0.6 - CYCLE_S}s` }}>{word}</span>)}
  </span>
}
