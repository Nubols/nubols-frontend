import type { PlanWindow } from '#nubols/lib/api'

export function planWindowLabel(window: Pick<PlanWindow, 'id' | 'windowMinutes'>): string {
  const minutes = window.windowMinutes || (window.id === 'five_hour' ? 300 : window.id === 'seven_day' ? 10_080 : Number.parseInt(window.id, 10))
  if (!Number.isFinite(minutes) || minutes <= 0) return 'Usage window'
  if (minutes === 10_080) return 'Weekly window'
  if (minutes === 43_200) return 'Monthly window'
  if (minutes % 1440 === 0) return `${minutes / 1440}-day window`
  if (minutes % 60 === 0) return `${minutes / 60}-hour window`
  return `${minutes}-minute window`
}
