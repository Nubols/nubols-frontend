import { useState } from 'react'
import { SearchField } from './search-field'
import type { ModelInfo } from '../../lib/api'
import { ModelOption } from './runtime-metadata'
import { filterModels, MODEL_SEARCH_THRESHOLD, shortModelName } from './runtime-metadata-utils'
import { chooseOption } from './selection'

export function ModelSearchField({ value, onChange, onSubmit }: {
  value: string
  onChange: (value: string) => void
  onSubmit?: () => void
}) {
  return <SearchField value={value} onChange={onChange} onSubmit={onSubmit} placeholder="Search models" />
}

export function ModelSearchEmpty() {
  return <p className="px-2.5 py-2 text-ui-sm text-[var(--color-text-disabled)]">No matching models</p>
}

export function ModelSelectionList({
  models,
  defaultModel,
  value,
  onChange,
  onClose,
  whyUnavailable,
}: {
  models: ModelInfo[]
  defaultModel: string
  value: string | null
  onChange: (value: string | 'default') => void
  /** Closes the popup when the current model is picked again. */
  onClose?: () => void
  /** Why a model the catalog does not list cannot be used, when known. */
  whyUnavailable?: (slug: string) => string | undefined
}) {
  // The list stays open after a change so effort can be tuned next.
  const choose = (selected: boolean, next: string) =>
    chooseOption({ selected, select: () => onChange(next), close: () => onClose?.(), keepOpen: true })
  const [query, setQuery] = useState('')
  const searchable = models.length > MODEL_SEARCH_THRESHOLD
  const activeQuery = searchable ? query : ''
  const defaultInfo = models.find((item) => item.slug === defaultModel) ?? { slug: defaultModel, display_name: undefined }
  const showDefault = Boolean(defaultModel) && filterModels([defaultInfo], activeQuery).length > 0
  // A chosen model that is gone stays listed, so the choice is still visible.
  const listed: ModelInfo[] = value && value !== defaultModel && !models.some((item) => item.slug === value) ? [{ slug: value } as ModelInfo, ...models] : models
  const others = filterModels(listed.filter((item) => item.slug !== defaultModel), activeQuery)
  return (
    <>
      {searchable ? (
        <ModelSearchField
          value={query}
          onChange={setQuery}
          onSubmit={() => {
            if (showDefault) onChange('default')
            else if (others[0]) onChange(others[0].slug)
          }}
        />
      ) : null}
      <div role="listbox" aria-label="Models" className="-mx-1.5 mt-1.5 max-h-52 overflow-y-auto">
        {showDefault ? (
          <ModelOption
            model={defaultModel}
            provider={defaultInfo.provider}
            title={defaultInfo.display_name?.trim() || shortModelName(defaultModel)}
            active={value === null || value === defaultModel}
            unavailable={whyUnavailable?.(defaultModel)}
            onClick={() => choose(value === null || value === defaultModel, 'default')}
          />
        ) : null}
        {others.map((item) => (
          <ModelOption
            key={`${item.provider}:${item.slug}`}
            model={item.slug}
            provider={item.provider}
            title={shortModelName(item.display_name || item.slug)}
            active={value === item.slug}
            unavailable={whyUnavailable?.(item.slug)}
            onClick={() => choose(value === item.slug, item.slug)}
          />
        ))}
        {!showDefault && others.length === 0 ? <ModelSearchEmpty /> : null}
      </div>
    </>
  )
}
