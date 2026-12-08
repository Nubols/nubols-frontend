import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { capabilityKinds, capabilityMetadata, formatMetadataCount } from '../../src/components/ui/capability-metadata'
import { CapabilityCountChip, MetadataChip } from '../../src/components/ui/metadata-chip'

describe('capability metadata', () => {
  test('defines one canonical icon and explicit labels for every capability type', () => {
    expect(capabilityKinds).toEqual(['mcps', 'skills', 'commands', 'hooks', 'rules'])
    expect(Object.keys(capabilityMetadata)).toEqual(['capabilities', 'mcps', 'skills', 'commands', 'hooks', 'rules', 'tools'])
    for (const metadata of Object.values(capabilityMetadata)) {
      expect(metadata.icon).toBeTruthy()
      expect(metadata.singular.length).toBeGreaterThan(0)
      expect(metadata.plural.length).toBeGreaterThan(0)
    }
  })

  test('selects explicit singular and plural translations', () => {
    expect(formatMetadataCount(1, 'MCP', 'MCPs')).toBe('1 MCP')
    expect(formatMetadataCount(2, 'MCP', 'MCPs')).toBe('2 MCPs')
    expect(formatMetadataCount(0, 'Skill', 'Skills')).toBe('0 Skills')
  })

  test('renders one metadata-chip convention for labels and capability counts', () => {
    const label = renderToStaticMarkup(<MetadataChip>stdio</MetadataChip>)
    const singular = renderToStaticMarkup(<CapabilityCountChip kind="mcps" count={1} />)
    const plural = renderToStaticMarkup(<CapabilityCountChip kind="mcps" count={2} />)

    expect(label).toContain('control')
    expect(label).toContain('[--round:0.8]')
    expect(singular).toContain('1 MCP')
    expect(plural).toContain('2 MCPs')
    expect(singular).toContain('lucide-at-sign')
  })
})
