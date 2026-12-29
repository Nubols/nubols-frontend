import type { ReasoningEffort } from './api'

export interface LocalProfile {
  defaultModel: string
  defaultEffort: ReasoningEffort | null
  workspace: string
  welcomeComplete: boolean
}
export const PROFILE_KEY = 'nubols.local-profile.v1'
export const EMPTY_PROFILE: LocalProfile = {
  defaultModel: '',
  defaultEffort: null,
  workspace: '.',
  welcomeComplete: false,
}

export function readLocalProfile(
  storage: Pick<Storage, 'getItem'>,
): LocalProfile {
  try {
    const value = JSON.parse(storage.getItem(PROFILE_KEY) ?? 'null')
    if (!value || typeof value !== 'object') return { ...EMPTY_PROFILE }
    return {
      defaultEffort:
        typeof value.defaultEffort === 'string' &&
        ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'].includes(
          value.defaultEffort,
        )
          ? (value.defaultEffort as ReasoningEffort)
          : null,
      defaultModel:
        typeof value.defaultModel === 'string'
          ? value.defaultModel.slice(0, 200)
          : '',
      workspace:
        typeof value.workspace === 'string' && value.workspace.trim()
          ? value.workspace
          : '.',
      welcomeComplete: value.welcomeComplete === true,
    }
  } catch {
    return { ...EMPTY_PROFILE }
  }
}

export function saveLocalProfile(
  storage: Pick<Storage, 'setItem'>,
  profile: LocalProfile,
) {
  storage.setItem(PROFILE_KEY, JSON.stringify(profile))
}
