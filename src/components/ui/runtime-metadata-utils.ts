import type { ModelInfo } from '#nubols/lib/api'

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

/**
 * A model's name as shown to people, from its catalog name or, without one, its
 * ID: claude-haiku-5-5 is "Claude Haiku 5.5" and GPT-6.3-Astra is "GPT-6.3
 * Astra". Other IDs, such as a local server's, and dated ones stay as they are.
 */
export function modelName(model: string): string {
  const name = model.trim()
  if (!name) return 'Default model'
  const short = name.slice(name.lastIndexOf('/') + 1)
  return /^(claude-|gemini-|gpt-\d)\S*$/i.test(short) && !/\d{4}/.test(short) ? tidyModelName(short) : short
}

/** A model's catalog name (Claude Opus 5.5), falling back to its ID. */
export function modelDisplayName(models: Array<Pick<ModelInfo, 'slug' | 'display_name'>>, slug: string): string {
  return modelName(models.find(model => model.slug === slug)?.display_name?.trim() || slug)
}

export function effortLabel(effort: string): string {
  if (!effort) return 'Default'
  return effort === 'xhigh' ? 'XHigh' : effort[0].toUpperCase() + effort.slice(1)
}

export function modelForSlug(models: ModelInfo[], slug: string): ModelInfo | undefined {
  return models.find(model => model.slug === slug)
}

// Pickers show a search field once a catalog is long enough to scan slowly.
export const MODEL_SEARCH_THRESHOLD = 8

// Every whitespace-separated term must appear in the model's name, slug or
// provider, ignoring case. "opencode kimi" matches opencode-go/kimi-k2.6.
export function filterModels(models: ModelInfo[], query: string): ModelInfo[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return models
  return models.filter(model => {
    const haystack = [model.display_name, modelName(model.display_name || model.slug), model.slug, model.provider, model.provider?.replace(/-/g, ' ')]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    return terms.every(term => haystack.includes(term))
  })
}

export function securityModeLabel(mode: string) {
  if (mode === 'sandbox') return 'Sandbox'
  if (mode === 'full') return 'Full access'
  return 'Default'
}
