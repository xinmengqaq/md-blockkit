import { waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { text } from '@/text'
import { act, DocumentEditor, fireEvent, render, screen } from '../helpers'

const loadState = vi.hoisted(() => ({
  importCount: 0,
  failNext: true,
}))

vi.mock('@/editor/blocks/CodeBlock', async (importOriginal) => {
  loadState.importCount += 1
  if (loadState.failNext) {
    loadState.failNext = false
    throw new Error('chunk load failed')
  }
  return importOriginal<typeof import('@/editor/blocks/CodeBlock')>()
})

describe('块组件加载失败重试', () => {
  it('首次加载失败后显示失败占位，不自动重试，点击重试后渲染成功', async () => {
    const { container } = render(
      <DocumentEditor
        value={'```ts\nconst a = 1\n```'}
        onChange={vi.fn()}
      />,
    )

    expect(await screen.findByText(text.lazyBlock.loadFailed)).toBeInTheDocument()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(loadState.importCount).toBe(1)
    expect(
      container.querySelector('[data-block-load-failed="code"]'),
    ).not.toBeNull()
    expect(
      container.querySelector('.block-editor__code-textarea'),
    ).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: text.lazyBlock.retry }))

    await waitFor(() => {
      expect(
        container.querySelector('.block-editor__code-textarea'),
      ).not.toBeNull()
    })
    expect(loadState.importCount).toBe(2)
    expect(
      container.querySelector('[data-block-load-failed]'),
    ).toBeNull()
  })
})
