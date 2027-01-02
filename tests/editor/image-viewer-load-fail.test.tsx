import { waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import { text } from '@/text'
import { act, DocumentEditor, fireEvent, render, screen } from '../helpers'

const loadState = vi.hoisted(() => ({
  importCount: 0,
  failNext: true,
}))

vi.mock('@/editor/blocks/image/ImageViewer', async (importOriginal) => {
  loadState.importCount += 1
  if (loadState.failNext) {
    loadState.failNext = false
    throw new Error('viewer chunk load failed')
  }
  return importOriginal<typeof import('@/editor/blocks/image/ImageViewer')>()
})

describe('大图查看组件加载失败重试', () => {
  beforeAll(async () => {
    await preloadEditorFeatures(['floating-overlays', 'image-block'])
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('失败提示可关闭，重新打开时重新加载并显示查看器', async () => {
    render(
      <DocumentEditor
        defaultMode="read"
        showModeToggle
        value="![封面](https://example.com/a.png)"
        onChange={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('img', { name: '封面' }))

    expect(
      await screen.findByText(text.image.viewerLoadFailed),
    ).toBeInTheDocument()
    const errorDialog = screen.getByRole('dialog', {
      name: text.image.viewerLabel,
    })
    expect(
      within(errorDialog).getByRole('button', { name: text.lazyBlock.retry }),
    ).toBeInTheDocument()
    expect(
      within(errorDialog).getByRole('button', { name: text.image.viewerClose }),
    ).toBeInTheDocument()
    expect(
      within(errorDialog).queryByRole('img', { name: '封面' }),
    ).toBeNull()
    expect(loadState.importCount).toBe(1)

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(loadState.importCount).toBe(1)

    fireEvent.click(
      within(errorDialog).getByRole('button', { name: text.image.viewerClose }),
    )
    await waitFor(() =>
      expect(screen.queryByText(text.image.viewerLoadFailed)).toBeNull(),
    )

    fireEvent.click(screen.getByRole('img', { name: '封面' }))
    await waitFor(() => {
      const viewerDialog = screen.getByRole('dialog', {
        name: text.image.viewerLabel,
      })
      expect(
        within(viewerDialog).getByRole('img', { name: '封面' }),
      ).toBeInTheDocument()
    })
    expect(loadState.importCount).toBe(2)
  })
})
