import { waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { act, DocumentEditor, fireEvent, render, screen } from '../helpers'

const lazyEditOnly = vi.hoisted(() => ({
  floatingOverlays: 0,
  markdownImport: 0,
  imageCrop: 0,
  imageUpload: 0,
}))

vi.mock('@/editor/lazy/floatingOverlays', async (importOriginal) => {
  lazyEditOnly.floatingOverlays += 1
  return importOriginal<typeof import('@/editor/lazy/floatingOverlays')>()
})

vi.mock('@/markdown/markdownImport', async (importOriginal) => {
  lazyEditOnly.markdownImport += 1
  return importOriginal<typeof import('@/markdown/markdownImport')>()
})

vi.mock('@/images/crop/ImageCropDialog', async (importOriginal) => {
  lazyEditOnly.imageCrop += 1
  return importOriginal<typeof import('@/images/crop/ImageCropDialog')>()
})

vi.mock('@/editor/interactions/imageUploadRuntime', async (importOriginal) => {
  lazyEditOnly.imageUpload += 1
  return importOriginal<typeof import('@/editor/interactions/imageUploadRuntime')>()
})

const value = `正文

\`\`\`ts
const a = 1
\`\`\`

| A | B |
| --- | --- |
| C | D |

![封面](https://example.com/a.png)

<details>
<summary>详情</summary>

内部内容

</details>`

const expectNoEditOnlyChunks = () => {
  expect(lazyEditOnly).toEqual({
    floatingOverlays: 0,
    markdownImport: 0,
    imageCrop: 0,
    imageUpload: 0,
  })
}

describe('只读与阅读模式不加载编辑专用能力', () => {
  it('readOnly 初始打开不触发编辑专用惰性 chunk，同时保留正文渲染', async () => {
    const { container } = render(
      <DocumentEditor value={value} onChange={vi.fn()} readOnly />,
    )

    await waitFor(() => {
      expect(container.querySelector('.block-editor__code-textarea')).not.toBeNull()
    })
    expect(await screen.findByText('A')).toBeInTheDocument()
    expect(await screen.findByRole('img', { name: '封面' })).toBeInTheDocument()
    expect(container.querySelector('details')).not.toBeNull()
    expectNoEditOnlyChunks()
  })

  it('阅读模式初始打开不加载编辑专用 chunk，仍可复制代码并查看大图', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    render(
      <DocumentEditor
        value={value}
        onChange={vi.fn()}
        defaultMode="read"
        showModeToggle
      />,
    )

    expect(await screen.findByRole('button', { name: '复制代码' })).toBeInTheDocument()
    expect(await screen.findByText('A')).toBeInTheDocument()
    expect(await screen.findByRole('img', { name: '封面' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '复制代码' }))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(writeText).toHaveBeenCalledWith('const a = 1')

    fireEvent.click(screen.getByRole('img', { name: '封面' }))
    expect(
      await screen.findByRole('dialog', { name: '查看大图' }),
    ).toBeInTheDocument()
    expectNoEditOnlyChunks()
  })
})
