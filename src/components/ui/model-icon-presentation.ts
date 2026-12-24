// Which logo represents a model: its company (who made it) and its source
// (how it is reached: a subscription product, an API key, a router...).
import { Globe2, Server, Sparkles } from 'lucide-react'
import companyClaude from '#nubols/assets/model-icons/companies/claude.svg'
import companyDeepseek from '#nubols/assets/model-icons/companies/deepseek.svg'
import companyGemini from '#nubols/assets/model-icons/companies/gemini.svg'
import companyGrok from '#nubols/assets/model-icons/companies/grok.svg'
import companyHy from '#nubols/assets/model-icons/companies/hy.svg'
import companyKimi from '#nubols/assets/model-icons/companies/kimi.svg'
import companyKimiLight from '#nubols/assets/model-icons/companies/kimi-light.svg'
import companyLongcat from '#nubols/assets/model-icons/companies/longcat.svg'
import companyMeituan from '#nubols/assets/model-icons/companies/meituan.svg'
import companyMeta from '#nubols/assets/model-icons/companies/meta.svg'
import companyMinimax from '#nubols/assets/model-icons/companies/minimax.svg'
import companyMoonshot from '#nubols/assets/model-icons/companies/moonshot.svg'
import companyNvidia from '#nubols/assets/model-icons/companies/nvidia.svg'
import companyOpenai from '#nubols/assets/model-icons/companies/openai.svg'
import companyQwen from '#nubols/assets/model-icons/companies/qwen.svg'
import companyXiaomi from '#nubols/assets/model-icons/companies/xiaomi.svg'
import companyZai from '#nubols/assets/model-icons/companies/zai.svg'
import sourceAnthropic from '#nubols/assets/model-icons/sources/anthropic.svg'
import sourceAntigravity from '#nubols/assets/model-icons/sources/antigravity.svg'
import sourceAzure from '#nubols/assets/model-icons/sources/azure.svg'
import sourceBedrock from '#nubols/assets/model-icons/sources/bedrock.svg'
import sourceClaudeCode from '#nubols/assets/model-icons/sources/claude-code.svg'
import sourceCodex from '#nubols/assets/model-icons/sources/codex.svg'
import sourceFirecrawl from '#nubols/assets/model-icons/sources/firecrawl.svg'
import sourceOllama from '#nubols/assets/model-icons/sources/ollama.svg'
import sourceOpenCode from '#nubols/assets/model-icons/sources/opencode.svg'
import sourceOpenRouter from '#nubols/assets/model-icons/sources/openrouter.svg'
import sourceVertex from '#nubols/assets/model-icons/sources/vertex.svg'

export type IconPresentation = {
  asset?: string
  lightAsset?: string
  icon?: typeof Sparkles
  color?: string
  label: string
  themeClassName?: string
}

// Providers the user added have their own ids; their type decides the icon.
let addedProviders = new Map<string, { type: string; name: string }>()
export function setAddedProviders(providers: { id: string; display_name?: string; type?: string }[]) {
  addedProviders = new Map(providers.flatMap(provider => provider.type
    ? [[provider.id, { type: provider.type, name: provider.display_name ?? provider.id }]] : []))
}

// Where a model runs, decided by the provider the runtime reports: a
// subscription sign-in (/auth claude, /auth chatgpt) shows that product, a
// direct API key shows the company. The model name is only a fallback for
// callers that do not know the provider.
export function sourcePresentation(provider: string | undefined, model: string): IconPresentation {
  const providerIdentity = provider?.trim().toLowerCase() ?? ''
  const modelIdentity = model.trim().toLowerCase()
  const added = addedProviders.get(providerIdentity)
  if (added) return { ...sourcePresentation(added.type, model), label: added.name }
  switch (providerIdentity) {
    case 'custom':
      return { icon: Server, label: 'Custom server' }
    case 'azure':
      return { asset: sourceAzure, label: 'Azure OpenAI' }
    case 'amazon-bedrock':
      return { asset: sourceBedrock, label: 'Amazon Bedrock' }
    case 'google-vertex':
      return { asset: sourceVertex, label: 'Vertex AI' }
    case 'claude-agent':
    case 'claude-code':
      return { asset: sourceClaudeCode, label: 'Claude Code' }
    case 'antigravity':
      return { asset: sourceAntigravity, label: 'Antigravity' }
    case 'anthropic':
      return { asset: sourceAnthropic, label: 'Anthropic API' }
    case 'codex':
    case 'openai-chatgpt':
      return { asset: sourceCodex, label: 'Codex' }
    case 'openai':
      return { asset: companyOpenai, label: 'OpenAI API', themeClassName: 'model-icon-invert-dark' }
    case 'ollama':
      return { asset: sourceOllama, label: 'Ollama' }
    case 'firecrawl':
      return { asset: sourceFirecrawl, label: 'Firecrawl' }
  }
  if (providerIdentity.includes('opencode')) {
    return { asset: sourceOpenCode, label: 'OpenCode Go', themeClassName: 'model-icon-invert-light' }
  }
  if (providerIdentity.includes('openrouter')) return { asset: sourceOpenRouter, label: 'OpenRouter' }
  if (providerIdentity) {
    if (providerIdentity.includes('google') || providerIdentity.includes('gemini')) {
      return { icon: Globe2, color: '#4285f4', label: 'Google' }
    }
    return { icon: Globe2, label: provider ?? 'Unknown source' }
  }
  if (modelIdentity.includes('opencode')) {
    return { asset: sourceOpenCode, label: 'OpenCode Go', themeClassName: 'model-icon-invert-light' }
  }
  if (modelIdentity.includes('codex') || /^(?:gpt-\d|o[134](?:-|$))/.test(modelIdentity)) {
    return { asset: sourceCodex, label: 'Codex' }
  }
  if (modelIdentity.includes('claude')) return { asset: sourceClaudeCode, label: 'Claude Code' }
  if (modelIdentity.includes('gemini')) return { icon: Globe2, color: '#4285f4', label: 'Google' }
  return { icon: Globe2, label: 'Unknown source' }
}

export function companyPresentation(provider: string | undefined, model: string): IconPresentation {
  const providerIdentity = provider?.trim().toLowerCase() ?? ''
  const modelIdentity = model.trim().toLowerCase()
  const identity = `${providerIdentity} ${modelIdentity}`

  if (identity.includes('glm') || identity.includes('zhipu') || identity.includes('z.ai')) {
    return { asset: companyZai, label: 'Z.ai', themeClassName: 'model-icon-invert-dark' }
  }
  if (identity.includes('deepseek')) return { asset: companyDeepseek, label: 'DeepSeek' }
  if (identity.includes('minimax')) return { asset: companyMinimax, label: 'MiniMax' }
  if (identity.includes('longcat')) return { asset: companyLongcat, label: 'LongCat' }
  if (identity.includes('meituan')) return { asset: companyMeituan, label: 'Meituan' }
  if (identity.includes('kimi')) {
    return { asset: companyKimi, lightAsset: companyKimiLight, label: 'Kimi' }
  }
  if (identity.includes('moonshot')) return { asset: companyMoonshot, label: 'Moonshot' }
  if (identity.includes('qwen')) return { asset: companyQwen, label: 'Qwen' }
  if (identity.includes('mimo')) return { asset: companyXiaomi, label: 'MiMo' }
  if (identity.includes('hy3') || identity.includes('hy4') || identity.includes('hunyuan')) {
    return { asset: companyHy, label: 'Hunyuan' }
  }
  if (identity.includes('grok') || identity.includes('xai')) {
    return { asset: companyGrok, label: 'Grok', themeClassName: 'model-icon-invert-dark' }
  }
  if (identity.includes('anthropic') || identity.includes('claude')) {
    return { asset: companyClaude, label: 'Claude' }
  }
  if (identity.includes('google') || identity.includes('gemini') || providerIdentity === 'antigravity') {
    return { asset: companyGemini, label: 'Gemini' }
  }
  if (identity.includes('muse-spark') || identity.includes('meta')) {
    return { asset: companyMeta, label: 'Meta' }
  }
  if (identity.includes('nemotron') || identity.includes('nvidia')) {
    return { asset: companyNvidia, label: 'NVIDIA' }
  }
  if (identity.includes('gpt-') || identity.includes('openai') || providerIdentity === 'codex') {
    return { asset: companyOpenai, label: 'OpenAI', themeClassName: 'model-icon-invert-dark' }
  }
  return { icon: Sparkles, label: provider || 'Unknown provider' }
}
