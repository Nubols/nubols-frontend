import { expect, test } from 'bun:test'
import {
  EMPTY_PROFILE,
  PROFILE_KEY,
  readLocalProfile,
  saveLocalProfile,
} from '../src/lib/localProfile'

test('fresh profiles need setup; completing or skipping survives reload', () => {
  const entries = new Map<string, string>()
  const storage = {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => {
      entries.set(key, value)
    },
  }
  expect(readLocalProfile(storage).welcomeComplete).toBe(false)
  saveLocalProfile(storage, {
    ...EMPTY_PROFILE,
    defaultModel: 'my-model',
    workspace: '/home/jorge/project',
    welcomeComplete: true,
  })
  expect(readLocalProfile(storage)).toEqual({
    defaultModel: 'my-model',
    defaultEffort: null,
    workspace: '/home/jorge/project',
    welcomeComplete: true,
  })
})

test('malformed preferences cannot suppress setup or become active settings', () => {
  for (const data of [
    'broken JSON',
    'null',
    JSON.stringify({
      defaultModel: [],
      workspace: '',
      welcomeComplete: 'true',
    }),
  ]) {
    expect(readLocalProfile({ getItem: () => data })).toEqual(EMPTY_PROFILE)
  }
})

test('profile loading ignores unknown fields including credentials', () => {
  expect(
    readLocalProfile({
      getItem: () =>
        JSON.stringify({
          ...EMPTY_PROFILE,
          api_key: 'example',
          token: 'example',
        }),
    }),
  ).toEqual(EMPTY_PROFILE)
})

test('storage failures do not silently mark setup as complete', () => {
  expect(() =>
    saveLocalProfile(
      {
        setItem: () => {
          throw new Error('Storage unavailable')
        },
      },
      { ...EMPTY_PROFILE, welcomeComplete: true },
    ),
  ).toThrow('Storage unavailable')
  expect(
    readLocalProfile({
      getItem: () => {
        throw new Error('Storage unavailable')
      },
    }),
  ).toEqual(EMPTY_PROFILE)
})

test('updates use an app profile key rather than a release or chat identifier', () => {
  let writtenKey = ''
  saveLocalProfile(
    {
      setItem: (key) => {
        writtenKey = key
      },
    },
    EMPTY_PROFILE,
  )
  expect(writtenKey).toBe(PROFILE_KEY)
  expect(writtenKey).toBe('nubols.local-profile.v1')
})

test('reasoning preferences survive reload and invalid levels are ignored', () => {
  expect(
    readLocalProfile({
      getItem: () =>
        JSON.stringify({ ...EMPTY_PROFILE, defaultEffort: 'high' }),
    }).defaultEffort,
  ).toBe('high')
  expect(
    readLocalProfile({
      getItem: () => JSON.stringify({ defaultEffort: 'invalid' }),
    }).defaultEffort,
  ).toBe(null)
})
