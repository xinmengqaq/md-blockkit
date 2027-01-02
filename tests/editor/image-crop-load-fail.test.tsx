import { waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import { text } from '@/text'
import {
  act,
  DocumentEditor,
  fireEvent,
  render,
  screen,
  type ImageDraft,
} from '../helpers'

const loadState = vi.hoisted(() => ({
  importCount: 0,
  failNext: true,
}))

vi.mock('@/images/crop/ImageCropDialog', async (importOriginal) => {
  loadState.importCount += 1
  if (loadState.failNext) {
    loadState.failNext = false
    throw new Error('crop chunk load failed')
  }
  return importOriginal<typeof import('@/images/crop/ImageCropDialog')>()
})

vi.mock('react-easy-crop', async () => {
  const React = await import('react')
  const MockCropper = () =>
    React.createElement('div', { 'data-testid': 'cropper' })
  return { default: MockCropper }
})

const draftFor = (url: string): ImageDraft => {
  const file = new File(['original'], 'original.png', { type: 'image/png' })
  return {
    id: `id-${url}`,
    originalFile: file,
    uploadBlob: file,
    previewUrl: url,
    type: 'static',
  }
}

describe('裁剪弹窗组件加载失败重试', () => {
  beforeAll(async () => {
    await preloadEditorFeatures([
      'floating-overlays',
      'image-block',
      'image-upload',
    ])
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('失败提示可关闭，重新打开裁剪弹窗时重新加载并显示', async () => {
    let urlCount = 0
    vi.spyOn(URL, 'createObjectURL').mockImplementation(
      () => `blob:crop-${++urlCount}`,
    )
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const source = 'blob:source'
    render(
      <DocumentEditor
        imageDrafts={new Map([[source, draftFor(source)]])}
        value={`![原图](${source})`}
        onChange={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('img', { name: '原图' }))
    fireEvent.click(screen.getByRole('button', { name: '裁剪图片' }))
    await screen.findByRole('toolbar', { name: '裁剪工具条' })
    fireEvent.click(screen.getByRole('button', { name: '更多设置…' }))

    expect(
      await screen.findByText(text.image.cropLoadFailed),
    ).toBeInTheDocument()
    const errorDialog = screen.getByRole('dialog', {
      name: text.image.cropDialogTitle,
    })
    expect(
      within(errorDialog).getByRole('button', { name: text.lazyBlock.retry }),
    ).toBeInTheDocument()
    expect(
      within(errorDialog).getByRole('button', {
        name: text.image.cropDialogCancel,
      }),
    ).toBeInTheDocument()
    expect(
      within(errorDialog).queryByRole('button', {
        name: text.image.cropDialogApply,
      }),
    ).toBeNull()
    expect(loadState.importCount).toBe(1)

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(loadState.importCount).toBe(1)

    fireEvent.click(
      within(errorDialog).getByRole('button', {
        name: text.image.cropDialogCancel,
      }),
    )
    await waitFor(() =>
      expect(screen.queryByText(text.image.cropLoadFailed)).toBeNull(),
    )

    fireEvent.click(screen.getByRole('button', { name: '更多设置…' }))
    await waitFor(() => {
      const dialog = screen.getByRole('dialog', {
        name: text.image.cropDialogTitle,
      })
      expect(
        within(dialog).getByRole('button', {
          name: text.image.cropDialogApply,
        }),
      ).toBeInTheDocument()
    })
    expect(loadState.importCount).toBe(2)
  })
})
