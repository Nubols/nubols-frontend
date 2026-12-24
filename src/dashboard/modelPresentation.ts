import { useContext, useEffect, useMemo, useState } from 'react'
import { companyPresentation } from '../components/ui/model-icon-presentation'
import { iconAccent } from '#nubols/lib/iconAccent'
import { ModelCatalogContext } from '#nubols/lib/providerConfigurationContext'

const UPPER = new Set(['gpt', 'glm', 'gpt-oss'])

/**
 * A readable name for a model ID with no catalog entry: claude-opus-5-5 is
 * "Claude Opus 5.5", gpt-5.2-codex is "GPT-5.2 Codex", kimi-k2.6 is
 * "Kimi K2.6". A trailing date stamp is dropped. Pure, for tests.
 */
export function tidyModelName(id: string): string {
  const slug = id.trim().slice(id.trim().lastIndexOf('/') + 1)
  // Requests saved without a model name, such as Claude Code's own default.
  if (!slug || slug === 'unknown') return 'Model not recorded'
  if (/^o\d/i.test(slug)) return slug
  const parts = slug.split('-').filter(part => !/^\d{8}$/.test(part))
  const words: string[] = []
  for (const part of parts) {
    const previous = words.at(-1)
    if (previous && /^\d+$/.test(part) && /\d$/.test(previous) && !previous.includes('.')) {
      words[words.length - 1] = `${previous}.${part}`
    } else if (UPPER.has(part.toLowerCase())) {
      words.push(part.toUpperCase())
    } else {
      words.push(/^\d/.test(part) ? part : part[0].toUpperCase() + part.slice(1))
    }
  }
  // GPT's version stays attached: GPT-5.2, not GPT 5.2.
  return words.join(' ').replace(/^GPT (\d)/, 'GPT-$1')
}

/** Names models the way the model picker does, falling back to a tidied ID. */
export function useModelName(): (model: string) => string {
  const catalog = useContext(ModelCatalogContext)
  return useMemo(() => (model: string) => {
    const id = model.trim()
    const entry = catalog.find(item => item.slug === id || item.slug.endsWith(`/${id}`) || id.endsWith(`/${item.slug}`))
    return entry?.display_name?.trim() || tidyModelName(id)
  }, [catalog])
}

type Rgb = [number, number, number]

function parseColor(color: string): Rgb | null {
  const hex = /^#([0-9a-f]{6})$/i.exec(color.trim())
  if (hex) return [0, 2, 4].map(at => parseInt(hex[1].slice(at, at + 2), 16)) as Rgb
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(color.trim())
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null
}

function toHsl([r, g, b]: Rgb): Rgb {
  const [red, green, blue] = [r / 255, g / 255, b / 255]
  const max = Math.max(red, green, blue)
  const min = Math.min(red, green, blue)
  const lightness = (max + min) / 2
  if (max === min) return [0, 0, lightness]
  const delta = max - min
  const saturation = delta / (1 - Math.abs(2 * lightness - 1))
  const hue = max === red ? ((green - blue) / delta) % 6 : max === green ? (blue - red) / delta + 2 : (red - green) / delta + 4
  return [(hue * 60 + 360) % 360, saturation, lightness]
}

// Each further model from the same company gets the next tone of its colour:
// lighter, darker, more vivid, then paler and deeper.
const TONES: Array<[lightness: number, saturation: number]> = [
  [0, 0], [0.14, -0.1], [-0.14, 0.08], [0.06, 0.25], [0.24, -0.25], [-0.24, 0],
]
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/** The base colour shifted to its index-th tone, as an hsl() string. Pure, for tests. */
export function modelTone(base: string, index: number): string {
  const rgb = parseColor(base)
  if (!rgb) return base
  const [hue, saturation, lightness] = toHsl(rgb)
  const [shiftLightness, shiftSaturation] = TONES[index % TONES.length]
  const s = saturation === 0 ? 0 : clamp(saturation + shiftSaturation, 0.15, 1)
  const l = clamp(lightness + shiftLightness, 0.3, 0.85)
  return `hsl(${hue.toFixed(1)} ${(s * 100).toFixed(1)}% ${(l * 100).toFixed(1)}%)`
}

// Logos with no colour of their own (OpenAI's black and white) chart in grey,
// as their effort bar does.
const NEUTRAL = 'rgb(168 168 168)'

/**
 * A colour per model from its company's logo, as the effort bar uses, with
 * models of the same company told apart by tone. Models come in display
 * order; the first of each company keeps the logo's own colour.
 */
export function useModelColors(models: ReadonlyArray<{ provider: string; model: string }>): (provider: string, model: string) => string {
  const assets = useMemo(() => [...new Set(models.map(item => companyPresentation(item.provider, item.model).asset).filter((asset): asset is string => Boolean(asset)))], [models])
  const [accents, setAccents] = useState<Record<string, string | null>>({})
  useEffect(() => {
    let active = true
    void Promise.all(assets.map(async asset => [asset, await iconAccent(asset)] as const)).then(found => {
      if (active) setAccents(Object.fromEntries(found))
    })
    return () => { active = false }
  }, [assets])
  return useMemo(() => {
    const colors = new Map<string, string>()
    const used = new Map<string, number>()
    for (const { provider, model } of models) {
      const presentation = companyPresentation(provider, model)
      const base = (presentation.asset ? accents[presentation.asset] : presentation.color) ?? NEUTRAL
      const index = used.get(base) ?? 0
      used.set(base, index + 1)
      colors.set(`${provider}:${model}`.toLowerCase(), modelTone(base, index))
    }
    return (provider: string, model: string) => colors.get(`${provider}:${model}`.toLowerCase()) ?? NEUTRAL
  }, [models, accents])
}
