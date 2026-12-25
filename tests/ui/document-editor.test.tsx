import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { DocumentAdvanced, DocumentBody, DocumentEditor, DocumentField, DocumentIdentity, DocumentLayout, DocumentPanel, DocumentPanelGroup, DocumentSection } from '../../src/components/ui/document-editor'

describe('document editor primitives', () => {
  test('renders borderless identity fields and a plain writing surface that scrolls on its own', () => {
    const html = renderToStaticMarkup(
      <DocumentEditor>
        <DocumentIdentity name="" description="" onNameChange={() => {}} onDescriptionChange={() => {}} />
        <DocumentSection title="Instructions">
          <DocumentBody placeholder="Describe the role." />
        </DocumentSection>
        <DocumentAdvanced><button type="button">Tools</button></DocumentAdvanced>
      </DocumentEditor>,
    )

    expect(html).toContain('aria-label="Name"')
    expect(html).toContain('placeholder="Title"')
    expect(html).toContain('placeholder="Description..."')
    expect(html).toContain('placeholder="Describe the role."')
    expect(html).toContain('resize-none')
    expect(html).toContain('data-scroll-viewport')
    expect(html).toContain('edge-fade-y')
    expect(html).not.toContain('Advanced settings')
    expect(html).not.toContain('ui-border-surface')
  })

  test('can omit descriptions for formats that do not persist them', () => {
    const html = renderToStaticMarkup(
      <DocumentIdentity name="rule" description="ignored" showDescription={false} onNameChange={() => {}} onDescriptionChange={() => {}} />,
    )
    expect(html).not.toContain('aria-label="Description"')
  })

  test('puts settings in a side panel with labels above full-width controls', () => {
    const html = renderToStaticMarkup(
      <DocumentLayout aside={<DocumentPanel><DocumentPanelGroup title="Runtime"><DocumentField title="Model" description="Used by this agent."><button type="button">GPT</button></DocumentField></DocumentPanelGroup></DocumentPanel>}>
        <DocumentBody placeholder="Body" />
      </DocumentLayout>,
    )
    expect(html).toContain('class="document-layout"')
    expect(html).toContain('<aside aria-label="Settings"')
    expect(html.indexOf('Model')).toBeLessThan(html.indexOf('>GPT<'))
    expect(html).toContain('[&amp;&gt;*]:!w-full')
  })

  test('associates an optional control label and description without changing unassociated fields', () => {
    const html = renderToStaticMarkup(
      <DocumentField htmlFor="tools" title="Included tools" description="One tool per line.">
        <textarea id="tools" aria-describedby="tools-description" />
      </DocumentField>,
    )
    expect(html).toContain('<label for="tools"')
    expect(html).toContain('id="tools-description"')
    expect(html).toContain('aria-describedby="tools-description"')
    const plain = renderToStaticMarkup(<DocumentField title="Custom control"><button type="button">Choose</button></DocumentField>)
    expect(plain).toContain('<p')
    expect(plain).not.toContain('<label')
    expect(plain).not.toContain('id=')
  })

  test('a document without settings keeps a single column', () => {
    const html = renderToStaticMarkup(<DocumentLayout><DocumentBody placeholder="Body" /></DocumentLayout>)
    expect(html).not.toContain('<aside')
  })
})
