import { expect, test } from 'bun:test'
import { isMockRuntimePreviewMode } from '../src/runtime/mockRuntime'
import { workspacePreviewScenario, workspacePreviewScenarios } from '../src/preview/scenarios'

test('every gallery screen maps to a runtime fixture or a settings page', () => {
  expect(new Set(workspacePreviewScenarios.map(scenario => scenario.value)).size).toBe(workspacePreviewScenarios.length)
  for (const scenario of workspacePreviewScenarios) {
    expect(isMockRuntimePreviewMode(scenario.value) || Boolean(scenario.settingsSection) || Boolean(scenario.workbenchView)).toBe(true)
  }
})

test('settings previews keep the requested settings section', () => {
  for (const section of ['appearance', 'providers', 'models', 'general']) {
    expect(workspacePreviewScenario(section).settingsSection).toBe(section)
  }
  expect(workspacePreviewScenario('workspace-settings').settingsSection).toBe('workspace')
  expect(workspacePreviewScenario('settings').settingsSection).toBeUndefined()
})

test('missing or unknown preview names fall back to the workspace', () => {
  expect(workspacePreviewScenario(null).value).toBe('workspace')
  expect(workspacePreviewScenario('does-not-exist').value).toBe('workspace')
})
