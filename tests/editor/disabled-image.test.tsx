import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import { DocumentEditor } from '@/editor/DocumentEditor'

beforeAll(async () => {
  await preloadEditorFeatures(['floating-overlays', 'image-crop', 'image-block', 'image-upload'])
})

const cropMock = vi.hoisted(() => ({
  createCroppedImageBlob: vi.fn(),
}))

vi.mock('@/images/crop/cropImage', () => ({
  createCroppedImageBlob: cropMock.createCroppedImageBlob,
}))

vi.mock('react-easy-crop', async () => {
  const React = await import('react')
  const MockCropper = (props: {
    onCropComplete?: (area: unknown, pixels: unknown) => void
    onMediaLoaded?: (size: {
      naturalWidth: number
      naturalHeight: number
    }) => void
  }) => {
    const callbacksRef = React.useRef(props)
    callbacksRef.current = props
    React.useEffect(() => {
      const { onCropComplete, onMediaLoaded } = callbacksRef.current
      onMediaLoaded?.({ naturalWidth: 1000, naturalHeight: 500 })
      onCropComplete?.(
        { x: 0, y: 0, width: 1000, height: 500 },
        { x: 0, y: 0, width: 1000, height: 500 },
      )
    }, [])
    return React.createElement('div', { 'data-testid': 'cropper' })
  }
  return { default: MockCropper }
})

describe('disabled 与异步图片流程', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('裁剪生成期间切换 disabled 时取消并忽略迟到结果', async () => {
    const resolvers: Array<(blob: Blob) => void> = []
    cropMock.createCroppedImageBlob.mockImplementation(
      () =>
        new Promise<Blob>((resolve) => {
          resolvers.push(resolve)
        }),
    )
    const createUrl = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:preview')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const onChange = vi.fn()
    const onDraftCreate = vi.fn()
    const { container, rerender } = render(
      <DocumentEditor
        legacyImageFlow
        value="正文"
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    fireEvent.change(
      container.querySelector<HTMLInputElement>(
        'input[type="file"][accept*="image"]',
      )!,
      {
        target: {
          files: [new File(['png'], 'photo.png', { type: 'image/png' })],
        },
      },
    )
    const apply = await screen.findByRole('button', { name: '应用裁剪' })
    fireEvent.click(apply)
    expect(cropMock.createCroppedImageBlob).toHaveBeenCalled()

    rerender(
      <DocumentEditor
        disabled
        legacyImageFlow
        value="正文"
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )
    expect(
      screen.queryByRole('dialog', { name: '裁剪正文图片' }),
    ).not.toBeInTheDocument()

    await act(async () => {
      resolvers.forEach((resolve) =>
        resolve(new Blob(['cropped'], { type: 'image/png' })),
      )
      await Promise.resolve()
    })

    expect(onChange).not.toHaveBeenCalled()
    expect(onDraftCreate).not.toHaveBeenCalled()
    expect(createUrl).toHaveBeenCalledTimes(1)
  })

  it('重新裁剪读取原图期间切换 disabled 时不打开裁剪也不回写', async () => {
    let resolveFetch!: (response: unknown) => void
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise((resolve) => {
            resolveFetch = resolve
          }),
      ),
    )
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const onChange = vi.fn()
    const onDraftCreate = vi.fn()
    const { rerender } = render(
      <DocumentEditor
        legacyImageFlow
        value="![封面](https://example.com/a.png)"
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )

    fireEvent.click(screen.getByRole('img', { name: '封面' }))
    fireEvent.click(screen.getByRole('button', { name: '重新裁剪' }))
    expect(fetch).toHaveBeenCalledWith('https://example.com/a.png')

    rerender(
      <DocumentEditor
        disabled
        legacyImageFlow
        value="![封面](https://example.com/a.png)"
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )

    await act(async () => {
      resolveFetch({
        ok: true,
        blob: async () => new Blob(['png'], { type: 'image/png' }),
      })
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(
      screen.queryByRole('dialog', { name: '裁剪正文图片' }),
    ).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
    expect(onDraftCreate).not.toHaveBeenCalled()
  })
})
