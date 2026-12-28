import { hydrateRoot } from 'react-dom/client'
import { renderToStaticMarkup, renderToString } from 'react-dom/server'
import { waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { CodeBlock } from '@/editor/blocks/CodeBlock'
import type { EditorKeymap } from '@/editor/keymap/resolve'
import { preloadCodeLanguages } from '@/loader'
import { act, render } from '../helpers'

const keymap: EditorKeymap = {
  matches: () => false,
  matchesExplicit: () => false,
  matchIndex: () => -1,
  matchedKey: () => null,
  matchesDefault: () => false,
  usesDefaultKeys: () => false,
}

const codeBlock = {
  id: 'code-1',
  type: 'code' as const,
  language: 'js',
  code: 'const a = 1',
}

const renderCodeBlock = () => (
  <CodeBlock
    block={codeBlock}
    disabled={false}
    keymap={keymap}
    onChange={vi.fn()}
    readOnly={false}
  />
)

describe('CodeBlock 服务端渲染', () => {
  it('服务端预加载语言前后均输出转义纯文本，客户端加载后高亮', async () => {
    const beforePreload = renderToStaticMarkup(renderCodeBlock())
    expect(beforePreload).toContain('const a = 1')
    expect(beforePreload).toContain('role="combobox"')
    expect(beforePreload).toContain('JavaScript')
    expect(beforePreload).not.toContain('role="listbox"')
    expect(beforePreload).not.toContain('token')

    const result = await preloadCodeLanguages(['js'])
    expect(result.loaded).toEqual(['javascript'])
    expect(result.failed).toEqual([])

    const afterPreload = renderToStaticMarkup(renderCodeBlock())
    expect(afterPreload).toBe(beforePreload)
    expect(afterPreload).not.toContain('token')

    const { container } = render(renderCodeBlock())
    await waitFor(() => {
      expect(
        container.querySelector('.block-editor__code-highlight .token'),
      ).not.toBeNull()
    })
  })

  it('服务端预加载语言后 hydrate 不产生 mismatch 并在客户端高亮', async () => {
    await preloadCodeLanguages(['js'])
    const markup = renderToString(renderCodeBlock())
    expect(markup).toContain('const a = 1')
    expect(markup).not.toContain('token')

    const container = document.createElement('div')
    container.innerHTML = markup
    document.body.appendChild(container)
    const recoverableErrors: unknown[] = []
    const root = await act(async () =>
      hydrateRoot(container, renderCodeBlock(), {
        onRecoverableError: (error) => recoverableErrors.push(error),
      }),
    )

    await waitFor(() => {
      expect(container.querySelector('.token')).not.toBeNull()
    })
    expect(recoverableErrors).toEqual([])

    await act(async () => root.unmount())
    container.remove()
  })
})
