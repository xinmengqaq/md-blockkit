import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { setBlockIdFactory } from '@/model/blockModel'
import { preloadEditorFeatures } from '@/loader'
import { act, DocumentEditor } from '../helpers'

beforeAll(async () => {
  await preloadEditorFeatures(['code-block', 'table-block', 'image-block'])
})

const resetBlockIds = () => {
  let next = 0
  setBlockIdFactory(() => `ssr-block-${++next}`)
}

const value = `\`\`\`ts
const a = 1
\`\`\`

| A | B |
| --- | --- |
| C | D |

![封面](https://example.com/a.png)`

describe('惰性块服务端渲染与水合', () => {
  afterEach(() => {
    setBlockIdFactory()
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  it('预加载后服务端与水合首帧均输出占位，水合后切换为真实块且无恢复错误', async () => {
    resetBlockIds()
    const markup = renderToString(
      <DocumentEditor value={value} onChange={vi.fn()} />,
    )
    expect(markup).toContain('data-block-loading="code"')
    expect(markup).toContain('data-block-loading="table"')
    expect(markup).toContain('data-block-loading="image"')

    resetBlockIds()
    const container = document.createElement('div')
    container.innerHTML = markup
    document.body.appendChild(container)
    const recoverableErrors: unknown[] = []
    const root = await act(async () =>
      hydrateRoot(
        container,
        <DocumentEditor value={value} onChange={vi.fn()} />,
        {
          onRecoverableError: (error) => recoverableErrors.push(error),
        },
      ),
    )

    await waitFor(() => {
      expect(
        container.querySelector('.block-editor__code-textarea'),
      ).not.toBeNull()
      expect(container.querySelector('th')).not.toBeNull()
      expect(container.querySelector('img')).not.toBeNull()
    })
    expect(container.querySelectorAll('[data-block-loading]')).toHaveLength(0)
    expect(recoverableErrors).toEqual([])

    await act(async () => root.unmount())
  })
})
