import { waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import {
  act,
  DocumentEditor,
  fireEvent,
  render,
  screen,
  type ImageDraft,
} from '../helpers'

beforeAll(async () => {
  await preloadEditorFeatures(['floating-overlays', 'image-crop', 'image-block', 'image-upload'])
})

const cropMock = vi.hoisted(() => ({
  createCroppedImageBlob: vi.fn(),
}))

const cropperState = vi.hoisted(() => ({
  props: null as null | {
    onCropComplete?: (area: unknown, pixels: unknown) => void
    onMediaLoaded?: (size: {
      naturalWidth: number
      naturalHeight: number
    }) => void
    initialCroppedAreaPercentages?: unknown
    aspect?: number
  },
}))

vi.mock('@/images/crop/cropImage', () => ({
  createCroppedImageBlob: cropMock.createCroppedImageBlob,
}))

vi.mock('react-easy-crop', async () => {
  const React = await import('react')
  const MockCropper = (props: typeof cropperState.props) => {
    cropperState.props = props
    React.useEffect(() => {
      props?.onMediaLoaded?.({ naturalWidth: 1000, naturalHeight: 500 })
      // eslint-disable-next-line react-hooks/exhaustive-deps -- mock only emulates initial media load
    }, [])
    return React.createElement('div', { 'data-testid': 'cropper' })
  }
  return { default: MockCropper }
})

const mockUrls = () => {
  let count = 0
  const spy = vi.spyOn(URL, 'createObjectURL').mockImplementation(
    () => `blob:url-${++count}`,
  )
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  return spy
}

const originalFile = (type = 'image/png', name = 'original.png') =>
  new File(['original-bytes'], name, { type })

const staticDraft = (
  previewUrl = 'blob:source',
  file = originalFile(),
): ImageDraft => ({
  id: `draft-${previewUrl}`,
  originalFile: file,
  uploadBlob: file,
  previewUrl,
  type: 'static',
})

const rect = (width: number, height: number) =>
  ({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: width,
    bottom: height,
    width,
    height,
    toJSON: () => ({}),
  }) as DOMRect

const cropBox = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('.block-editor__image-crop-box')!

const openInlineCrop = async (
  container: HTMLElement,
  name = '原图',
  natural = { width: 1080, height: 600 },
) => {
  fireEvent.click(screen.getByRole('img', { name }))
  fireEvent.click(screen.getByRole('button', { name: '裁剪图片' }))
  const workspace = await screen.findByRole('toolbar', { name: '裁剪工具条' })
  const cropImage = screen.getByRole('img', { name: '待裁剪原图' })
  Object.defineProperty(cropImage, 'naturalWidth', {
    configurable: true,
    value: natural.width,
  })
  Object.defineProperty(cropImage, 'naturalHeight', {
    configurable: true,
    value: natural.height,
  })
  fireEvent.load(cropImage)
  await waitFor(() => expect(cropBox(container)).toBeInTheDocument())
  return workspace
}

const resizeInlineCrop = (
  container: HTMLElement,
  halfWidth = true,
) => {
  const canvas = container.querySelector<HTMLElement>(
    '.block-editor__image-crop-canvas',
  )!
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(rect(300, 200))
  const handle = cropBox(container).querySelector<HTMLElement>(
    '[data-crop-handle="e"]',
  )!
  fireEvent.pointerDown(handle, { button: 0, clientX: 300, clientY: 100 })
  fireEvent.pointerMove(window, {
    clientX: halfWidth ? 150 : 0,
    clientY: 100,
  })
  fireEvent.pointerUp(window)
  return canvas
}

const moveInlineCrop = (canvas: HTMLElement, dx = 30) => {
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(rect(300, 200))
  const box = canvas.querySelector<HTMLElement>('.block-editor__image-crop-box')!
  fireEvent.pointerDown(box, { button: 0, clientX: 100, clientY: 100 })
  fireEvent.pointerMove(window, { clientX: 100 + dx, clientY: 100 })
  fireEvent.pointerUp(window)
}

describe('图片就地裁剪与弹窗同步', () => {
  beforeEach(() => {
    cropperState.props = null
    cropMock.createCroppedImageBlob.mockReset()
    cropMock.createCroppedImageBlob.mockResolvedValue(
      new Blob(['cropped'], { type: 'image/png' }),
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('有原图草稿时进入就地裁剪，未修改直接应用为无操作', async () => {
    const createUrl = mockUrls()
    const file = originalFile()
    const draft = staticDraft('blob:source', file)
    const onChange = vi.fn()
    const onDraftCreate = vi.fn()
    const { container } = render(
      <DocumentEditor
        imageDrafts={new Map([[draft.previewUrl, draft]])}
        value="![原图](blob:source)"
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )

    await openInlineCrop(container)
    expect(screen.queryByText('当前只有成品图片，只能基于当前成品调整，已裁掉区域无法恢复')).toBeNull()
    expect(
      screen.getByRole('button', { name: '更多设置…' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '重置为原图' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '应用裁剪' })).toBeInTheDocument()
    expect(createUrl).toHaveBeenCalledWith(file)

    fireEvent.click(screen.getByRole('button', { name: '应用裁剪' }))
    expect(
      screen.queryByRole('toolbar', { name: '裁剪工具条' }),
    ).toBeNull()
    expect(cropMock.createCroppedImageBlob).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
    expect(onDraftCreate).not.toHaveBeenCalled()
    expect(screen.getByRole('img', { name: '原图' })).toHaveAttribute(
      'src',
      'blob:source',
    )
    expect(createUrl).toHaveBeenCalledTimes(1)
  })

  it('拖动手柄与裁剪框后 Enter 应用一次，保留原文件并记住构图', async () => {
    const createUrl = mockUrls()
    const file = originalFile()
    const draft = staticDraft('blob:source', file)
    const onChange = vi.fn()
    const onDraftCreate = vi.fn()
    const { container } = render(
      <DocumentEditor
        imageDrafts={new Map([[draft.previewUrl, draft]])}
        value="![原图](blob:source)"
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )

    const workspace = await openInlineCrop(container)
    const canvas = resizeInlineCrop(container)
    expect(cropBox(container)).toHaveStyle({ width: '50%', height: '100%' })
    moveInlineCrop(canvas, 30)
    expect(cropBox(container)).toHaveStyle({
      left: '10%',
      width: '50%',
      height: '100%',
    })

    fireEvent.keyDown(workspace, { key: 'Enter' })
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(cropMock.createCroppedImageBlob).toHaveBeenCalledTimes(1)
    expect(cropMock.createCroppedImageBlob).toHaveBeenCalledWith(
      'blob:url-1',
      { x: 108, y: 0, width: 540, height: 600 },
      0,
      'image/png',
    )
    expect(onDraftCreate).toHaveBeenCalledTimes(1)
    expect(onDraftCreate.mock.calls[0][0]).toMatchObject({
      previewUrl: 'blob:url-2',
      type: 'static',
    })
    expect(onDraftCreate.mock.calls[0][0].originalFile).toBe(file)
    expect(onDraftCreate.mock.calls[0][0].uploadBlob).not.toBe(file)
    expect(onChange.mock.lastCall?.[0]).toContain('blob:url-2')
    expect(createUrl).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('img', { name: '原图' })).toHaveAttribute(
      'src',
      'blob:url-2',
    )

    // 再次裁剪恢复上次构图，不改动时应用仍是无操作
    fireEvent.click(screen.getByRole('img', { name: '原图' }))
    fireEvent.click(screen.getByRole('button', { name: '裁剪图片' }))
    await screen.findByRole('toolbar', { name: '裁剪工具条' })
    await waitFor(() =>
      expect(cropBox(container)).toHaveStyle({
        left: '10%',
        width: '50%',
        height: '100%',
      }),
    )
    expect(cropMock.createCroppedImageBlob).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: '应用裁剪' }))
    expect(cropMock.createCroppedImageBlob).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('重置为原图并应用时直接使用 originalFile 字节，不重新编码', async () => {
    mockUrls()
    const file = originalFile()
    const draft = staticDraft('blob:source', file)
    const onChange = vi.fn()
    const onDraftCreate = vi.fn()
    const { container } = render(
      <DocumentEditor
        imageDrafts={new Map([[draft.previewUrl, draft]])}
        value="![原图](blob:source)"
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )

    await openInlineCrop(container)
    resizeInlineCrop(container)
    expect(cropBox(container)).toHaveStyle({ width: '50%' })
    fireEvent.click(screen.getByRole('button', { name: '应用裁剪' }))
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(cropMock.createCroppedImageBlob).toHaveBeenCalledTimes(1)
    expect(onDraftCreate).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('img', { name: '原图' }))
    fireEvent.click(screen.getByRole('button', { name: '裁剪图片' }))
    await screen.findByRole('toolbar', { name: '裁剪工具条' })
    await waitFor(() =>
      expect(cropBox(container)).toHaveStyle({ width: '50%' }),
    )
    fireEvent.click(screen.getByRole('button', { name: '重置为原图' }))
    expect(cropBox(container)).toHaveStyle({ width: '100%', height: '100%' })
    fireEvent.click(screen.getByRole('button', { name: '应用裁剪' }))

    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(2))
    expect(cropMock.createCroppedImageBlob).toHaveBeenCalledTimes(1)
    expect(onDraftCreate).toHaveBeenCalledTimes(2)
    expect(onDraftCreate.mock.calls[1][0].originalFile).toBe(file)
    expect(onDraftCreate.mock.calls[1][0].uploadBlob).toBe(file)
  })

  it('就地裁剪修改后撤销一步恢复旧图', async () => {
    mockUrls()
    const file = originalFile()
    const draft = staticDraft('blob:source', file)
    const onChange = vi.fn()
    render(
      <DocumentEditor
        imageDrafts={new Map([[draft.previewUrl, draft]])}
        value={'正文\n\n![原图](blob:source)'}
        onChange={onChange}
      />,
    )
    fireEvent.click(screen.getByRole('img', { name: '原图' }))
    fireEvent.click(screen.getByRole('button', { name: '裁剪图片' }))
    await screen.findByRole('toolbar', { name: '裁剪工具条' })
    const cropImage = screen.getByRole('img', { name: '待裁剪原图' })
    Object.defineProperty(cropImage, 'naturalWidth', {
      configurable: true,
      value: 1080,
    })
    Object.defineProperty(cropImage, 'naturalHeight', {
      configurable: true,
      value: 600,
    })
    fireEvent.load(cropImage)
    const editor = document.querySelector<HTMLElement>('.block-editor')!
    await waitFor(() =>
      expect(cropBox(editor)).toBeInTheDocument(),
    )
    resizeInlineCrop(editor)
    fireEvent.click(screen.getByRole('button', { name: '应用裁剪' }))
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    const paragraph = screen.getByText('正文')
    fireEvent.focus(paragraph)
    fireEvent.keyDown(paragraph, { key: 'z', ctrlKey: true })
    expect(onChange).toHaveBeenLastCalledWith(
      '正文\n\n![原图](blob:source)',
    )
  })

  it('Esc 取消就地裁剪不改文档并回到图片', async () => {
    mockUrls()
    const draft = staticDraft()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        imageDrafts={new Map([[draft.previewUrl, draft]])}
        value="![原图](blob:source)"
        onChange={onChange}
      />,
    )
    const workspace = await openInlineCrop(container)
    resizeInlineCrop(container)
    fireEvent.keyDown(workspace, { key: 'Escape' })
    expect(
      screen.queryByRole('toolbar', { name: '裁剪工具条' }),
    ).toBeNull()
    expect(screen.getByRole('img', { name: '原图' })).toBeInTheDocument()
    expect(document.activeElement?.classList.contains('block-editor__image')).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
    expect(cropMock.createCroppedImageBlob).not.toHaveBeenCalled()
  })

  it('只有成品地址时说明限制，更多设置与就地裁剪同步并保留选区', async () => {
    mockUrls()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        blob: async () => new Blob(['remote-bytes'], { type: 'image/png' }),
      }),
    )
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value="![远程](https://example.com/remote.png)"
        onChange={onChange}
      />,
    )

    const workspace = await openInlineCrop(container, '远程', {
      width: 1000,
      height: 500,
    })
    const notice =
      '当前只有成品图片，只能基于当前成品调整，已裁掉区域无法恢复'
    expect(within(workspace).queryByText(notice)).toBeNull()
    expect(screen.getByText(notice)).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('https://example.com/remote.png')

    fireEvent.click(screen.getByRole('button', { name: '更多设置…' }))
    const dialog = await screen.findByRole('dialog', { name: '裁剪正文图片' })
    expect(within(dialog).getByText(notice)).toBeInTheDocument()
    expect(cropperState.props).not.toBeNull()
    expect(cropperState.props?.aspect).toBeCloseTo(2)
    expect(cropperState.props?.initialCroppedAreaPercentages).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 100,
    })
    await act(async () => {
      cropperState.props?.onCropComplete?.(
        { x: 10, y: 10, width: 50, height: 50 },
        { x: 100, y: 50, width: 500, height: 250 },
      )
      await Promise.resolve()
    })
    expect(
      within(dialog).getByRole('img', { name: '裁剪结果预览' }),
    ).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }))
    expect(
      screen.queryByRole('dialog', { name: '裁剪正文图片' }),
    ).toBeNull()
    expect(cropBox(container)).toHaveStyle({
      left: '10%',
      top: '10%',
      width: '50%',
      height: '50%',
    })

    fireEvent.click(screen.getByRole('button', { name: '应用裁剪' }))
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(cropMock.createCroppedImageBlob).toHaveBeenCalledWith(
      expect.any(String),
      { x: 100, y: 50, width: 500, height: 250 },
      0,
      'image/png',
    )
    expect(
      screen.getByRole('img', { name: '远程' }).getAttribute('src'),
    ).toContain('blob:url-')
  })

  it('处理中可取消，迟到结果不写回也不通知草稿', async () => {
    mockUrls()
    let resolveBlob!: (blob: Blob) => void
    cropMock.createCroppedImageBlob.mockImplementation(
      () =>
        new Promise<Blob>((resolve) => {
          resolveBlob = resolve
        }),
    )
    const draft = staticDraft()
    const onChange = vi.fn()
    const onDraftCreate = vi.fn()
    const { container } = render(
      <DocumentEditor
        imageDrafts={new Map([[draft.previewUrl, draft]])}
        value="![原图](blob:source)"
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )
    await openInlineCrop(container)
    resizeInlineCrop(container)
    const apply = screen.getByRole('button', { name: '应用裁剪' })
    fireEvent.click(apply)
    expect(apply).toBeDisabled()
    expect(apply).toHaveAttribute('aria-busy', 'true')
    fireEvent.click(apply)
    expect(cropMock.createCroppedImageBlob).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(
      screen.queryByRole('toolbar', { name: '裁剪工具条' }),
    ).toBeNull()

    await act(async () => {
      resolveBlob(new Blob(['late'], { type: 'image/png' }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(onChange).not.toHaveBeenCalled()
    expect(onDraftCreate).not.toHaveBeenCalled()
    expect(screen.getByRole('img', { name: '原图' })).toHaveAttribute(
      'src',
      'blob:source',
    )
  })

  it('应用处理中切换 disabled 时取消并忽略迟到结果', async () => {
    mockUrls()
    let resolveBlob!: (blob: Blob) => void
    cropMock.createCroppedImageBlob.mockImplementation(
      () =>
        new Promise<Blob>((resolve) => {
          resolveBlob = resolve
        }),
    )
    const draft = staticDraft()
    const onChange = vi.fn()
    const onDraftCreate = vi.fn()
    const { container, rerender } = render(
      <DocumentEditor
        imageDrafts={new Map([[draft.previewUrl, draft]])}
        value="![原图](blob:source)"
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )
    await openInlineCrop(container)
    resizeInlineCrop(container)
    fireEvent.click(screen.getByRole('button', { name: '应用裁剪' }))
    rerender(
      <DocumentEditor
        disabled
        imageDrafts={new Map([[draft.previewUrl, draft]])}
        value="![原图](blob:source)"
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )
    expect(
      screen.queryByRole('toolbar', { name: '裁剪工具条' }),
    ).toBeNull()
    await act(async () => {
      resolveBlob(new Blob(['late'], { type: 'image/png' }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(onChange).not.toHaveBeenCalled()
    expect(onDraftCreate).not.toHaveBeenCalled()
  })
})
