import { cn } from '#nubols/lib/utils'

/**
 * The label of something still running: a light sweeps over it. The light is a
 * second, brighter copy of the text drawn on top (see index.css). Clipping a
 * gradient to the text itself would make Windows draw thinner strokes than in
 * the rows around it.
 */
export function RunningText({ text, className }: { text: string; className?: string }) {
  return <span data-text={text} className={cn('tool-activity-running', className)}>{text}</span>
}
