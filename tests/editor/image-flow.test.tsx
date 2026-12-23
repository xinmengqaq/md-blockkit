import { waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import {
  act,
  DocumentEditor,
  fireEvent,
  render,
  screen,
  within,
} from '../helpers'

beforeAll(async () => {
  await preloadEditorFeatures(['floating-overlays', 'image-crop', 'image-block', 'image-upload'])
})

const mockUrls = () => {
  let count = 0
  vi.spyOn(URL, 'createObjectURL').mockImplementation(
    () => `blob:image-${++count}`,
  )
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
}

const mockFrames = () => {
  const frames: FrameRequestCallback[] = []
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frames.push(callback)
    return frames.length
  })
  return frames
}

const flushFrames = (frames: FrameRequestCallback[]) => {
  act(() => {
    frames.splice(0).forEach((callback) => callback(0))
  })
}

const getFileInput = (container: HTMLElement) =>
  container.querySelector<HTMLInputElement>(
    'input[type="file"][accept*="image"]',
  )!

const pngFile = (name = 'photo.png', type = 'image/png', body = 'png') =>
  new File([body], name, { type })

describe('图片进入统一流程', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('顶部上传多张图片按顺序插入、选中首图、合并为一步撤销', async () => {
    mockUrls()
    const frames = mockFrames()
    const onChange = vi.fn()
    const onDraftCreate = vi.fn()
    const first = pngFile('first.png')
    const second = pngFile('second.webp', 'image/webp')
    const { container } = render(
      <DocumentEditor
        value="正文"
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    fireEvent.change(getFileInput(container), {
      target: { files: [first, second] },
    })

    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(onChange).toHaveBeenLastCalledWith(
      '正文\n\n![](blob:image-1)\n\n![](blob:image-2)',
    )
    expect(onDraftCreate).toHaveBeenCalledTimes(2)
    expect(onDraftCreate.mock.calls[0][0].originalFile).toBe(first)
    expect(onDraftCreate.mock.calls[1][0].originalFile).toBe(second)
    expect(onDraftCreate.mock.calls[0][0].previewUrl).toBe('blob:image-1')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(3)

    flushFrames(frames)
    expect(container.querySelectorAll('img')[0].closest('figure')).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(
      screen.getByRole('toolbar', { name: '图片工具' }),
    ).toBeInTheDocument()

    const paragraph = screen.getByText('正文')
    fireEvent.focus(paragraph)
    fireEvent.keyDown(paragraph, { key: 'z', ctrlKey: true })
    expect(onChange).toHaveBeenLastCalledWith('正文')
    expect(container.querySelectorAll('img')).toHaveLength(0)
  })

  it('部分文件被拒绝时仅给出原因，不影响其余图片插入', async () => {
    mockUrls()
    const onChange = vi.fn()
    const onDraftCreate = vi.fn()
    const validateFile = vi.fn(
      (request: { file: File; purpose: string; action: string }) => {
        expect(Object.keys(request).sort()).toEqual(['action', 'file', 'purpose'])
        expect(request.purpose).toBe('image')
        expect(request.action).toBe('insert')
        if (request.file.name === 'big.png') {
          return { allowed: false, reason: '文件超过 2 MiB' }
        }
        return true
      },
    )
    const small = pngFile('small.png')
    const big = pngFile('big.png')
    const { container } = render(
      <DocumentEditor
        value="正文"
        validateFile={validateFile}
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    fireEvent.change(getFileInput(container), {
      target: { files: [big, small] },
    })

    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(onChange).toHaveBeenLastCalledWith('正文\n\n![](blob:image-1)')
    expect(validateFile).toHaveBeenCalledTimes(2)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '文件超过 2 MiB',
    )
    expect(onDraftCreate).toHaveBeenCalledTimes(1)
    expect(onDraftCreate.mock.calls[0][0].originalFile).toBe(small)
  })

  it('全部文件被拒绝时不改正文也不建草稿', async () => {
    const onChange = vi.fn()
    const onDraftCreate = vi.fn()
    const validateFile = vi.fn(() => ({
      allowed: false,
      reason: '只允许上传站点图片',
    }))
    const { container } = render(
      <DocumentEditor
        value="正文"
        validateFile={validateFile}
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    fireEvent.change(getFileInput(container), {
      target: { files: [pngFile()] },
    })

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '只允许上传站点图片',
    )
    expect(onChange).not.toHaveBeenCalled()
    expect(onDraftCreate).not.toHaveBeenCalled()
    expect(screen.getByText('正文')).toBeInTheDocument()
  })

  it('技术检查和解码失败不调用宿主校验，失败后可重试', async () => {
    mockUrls()
    const onChange = vi.fn()
    const validateFile = vi.fn(() => true)
    const { container } = render(
      <DocumentEditor
        value="正文"
        validateFile={validateFile}
        onChange={onChange}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    fireEvent.change(getFileInput(container), {
      target: { files: [new File([], 'empty.png', { type: 'image/png' })] },
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '图片文件不能为空，请重新选择',
    )
    expect(validateFile).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    fireEvent.change(getFileInput(container), {
      target: {
        files: [new File(['pdf'], 'doc.pdf', { type: 'application/pdf' })],
      },
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '请选择 JPG、JPEG、PNG、WebP 或 GIF 格式的图片',
    )
    expect(validateFile).not.toHaveBeenCalled()

    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockRejectedValue(new Error('decode failed')),
    )
    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    fireEvent.change(getFileInput(container), {
      target: { files: [pngFile('broken.png')] },
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '图片无法解码，请重新选择',
    )
    expect(validateFile).toHaveBeenCalledTimes(1)
    expect(onChange).not.toHaveBeenCalled()

    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockResolvedValue({ width: 2, height: 2, close: () => {} }),
    )
    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    fireEvent.change(getFileInput(container), {
      target: { files: [pngFile('ok.png')] },
    })
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(onChange).toHaveBeenLastCalledWith('正文\n\n![](blob:image-1)')
  })

  it('宿主校验抛错按本次失败提示，后续重试仍可成功', async () => {
    mockUrls()
    const onChange = vi.fn()
    const validateFile = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error('network')
      })
      .mockResolvedValue(true)
    const { container } = render(
      <DocumentEditor
        value="正文"
        validateFile={validateFile}
        onChange={onChange}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    fireEvent.change(getFileInput(container), {
      target: { files: [pngFile()] },
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '文件校验失败，请重试',
    )
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    fireEvent.change(getFileInput(container), {
      target: { files: [pngFile()] },
    })
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(onChange).toHaveBeenLastCalledWith('正文\n\n![](blob:image-1)')
  })

  it('空文档中的空段落被第一张图片直接替代', async () => {
    mockUrls()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="" onChange={onChange} />,
    )

    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    fireEvent.change(getFileInput(container), {
      target: { files: [pngFile()] },
    })

    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(onChange).toHaveBeenLastCalledWith('![](blob:image-1)')
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(1)
  })

  it('异步校验期间切换文档会静默丢弃旧结果并清除处理中提示', async () => {
    let resolveValidation!: (value: boolean) => void
    const validateFile = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveValidation = resolve
        }),
    )
    const onChange = vi.fn()
    const onDraftCreate = vi.fn()
    const { container, rerender } = render(
      <DocumentEditor
        value="旧文档"
        validateFile={validateFile}
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    fireEvent.change(getFileInput(container), {
      target: { files: [pngFile()] },
    })
    await waitFor(() => expect(validateFile).toHaveBeenCalled())
    expect(screen.getByText('处理中')).toBeInTheDocument()

    rerender(
      <DocumentEditor
        value="新文档"
        validateFile={validateFile}
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )
    expect(screen.queryByText('处理中')).not.toBeInTheDocument()

    await act(async () => {
      resolveValidation(true)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(onChange).not.toHaveBeenCalled()
    expect(onDraftCreate).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('新文档')).toBeInTheDocument()
  })

  it('异步校验期间目标块被删除时静默丢弃且不显示失效错误', async () => {
    let resolveValidation!: (value: boolean) => void
    const validateFile = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveValidation = resolve
        }),
    )
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value={'第一段\n\n第二段'}
        validateFile={validateFile}
        onChange={onChange}
      />,
    )
    const first = screen.getByText('第一段')
    fireEvent.click(
      within(first.closest<HTMLElement>('[data-block-id]')!).getByRole(
        'button',
        { name: '在此块后插入' },
      ),
    )
    fireEvent.click(screen.getByRole('menuitem', { name: '上传图片' }))
    const input = document.querySelector<HTMLInputElement>(
      'input[type="file"][accept*="image"]',
    )!
    fireEvent.change(input, { target: { files: [pngFile()] } })
    await waitFor(() => expect(validateFile).toHaveBeenCalled())

    const firstBlock = first.closest<HTMLElement>('[data-block-id]')!
    fireEvent.click(
      within(firstBlock).getByRole('button', { name: '打开块工具' }),
    )
    fireEvent.click(screen.getByRole('menuitem', { name: '删除块' }))

    await act(async () => {
      resolveValidation(false)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText('处理中')).not.toBeInTheDocument()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('第二段')
  })

  it('更换图片成功后保留对齐/宽度/替代文本/位置，撤销恢复旧图', async () => {
    mockUrls()
    const frames = mockFrames()
    const onChange = vi.fn()
    const onDraftCreate = vi.fn()
    const validateFile = vi.fn(() => true)
    const replacement = pngFile('new.png')
    render(
      <DocumentEditor
        value={
          '正文\n\n<p style="text-align:center"><img src="https://example.com/old.png" alt="旧封面" style="width:63%"></p>'
        }
        validateFile={validateFile}
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )

    const image = screen.getByRole('img', { name: '旧封面' })
    fireEvent.click(image)
    fireEvent.click(screen.getByRole('button', { name: '更换图片' }))
    expect(screen.getByRole('toolbar', { name: '图片工具' })).toBeInTheDocument()
    const input = document.querySelector<HTMLInputElement>(
      'input[type="file"][accept*="image"]',
    )!
    fireEvent.change(input, { target: { files: [replacement] } })

    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(validateFile).toHaveBeenCalledWith(
      expect.objectContaining({
        file: replacement,
        purpose: 'image',
        action: 'replace',
      }),
    )
    expect(onChange).toHaveBeenLastCalledWith(
      '正文\n\n<p style="text-align:center"><img src="blob:image-1" alt="旧封面" style="width:63%"></p>',
    )
    expect(onDraftCreate.mock.calls[0][0].originalFile).toBe(replacement)
    flushFrames(frames)

    const paragraph = screen.getByText('正文')
    fireEvent.focus(paragraph)
    fireEvent.keyDown(paragraph, { key: 'z', ctrlKey: true })
    expect(onChange).toHaveBeenLastCalledWith(
      '正文\n\n<p style="text-align:center"><img src="https://example.com/old.png" alt="旧封面" style="width:63%"></p>',
    )
  })

  it('取消更换或校验失败都保留旧图和选中状态', async () => {
    mockUrls()
    const onChange = vi.fn()
    const validateFile = vi.fn(() => ({
      allowed: false,
      reason: '新图不符合要求',
    }))
    render(
      <DocumentEditor
        value="![旧封面](https://example.com/old.png)"
        validateFile={validateFile}
        onChange={onChange}
      />,
    )

    fireEvent.click(screen.getByRole('img', { name: '旧封面' }))
    fireEvent.click(screen.getByRole('button', { name: '更换图片' }))
    const input = document.querySelector<HTMLInputElement>(
      'input[type="file"][accept*="image"]',
    )!
    fireEvent(input, new Event('cancel', { bubbles: true }))
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('img', { name: '旧封面' })).toBeInTheDocument()
    expect(screen.getByRole('toolbar', { name: '图片工具' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '更换图片' }))
    fireEvent.change(input, { target: { files: [pngFile('bad.png')] } })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '新图不符合要求',
    )
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('img', { name: '旧封面' })).toBeInTheDocument()
    expect(screen.getByRole('toolbar', { name: '图片工具' })).toBeInTheDocument()
  })

  it('默认流程直接插入 GIF 并禁用裁剪入口说明原因', async () => {
    mockUrls()
    const frames = mockFrames()
    const onChange = vi.fn()
    const onDraftCreate = vi.fn()
    const gif = new File(['GIF89a'], 'anim.gif', { type: 'image/gif' })
    const { container } = render(
      <DocumentEditor
        value="正文"
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    fireEvent.change(getFileInput(container), {
      target: { files: [gif] },
    })
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onDraftCreate.mock.calls[0][0].type).toBe('gif')
    expect(onDraftCreate.mock.calls[0][0].originalFile).toBe(gif)

    flushFrames(frames)
    const crop = screen.getByRole('button', {
      name: '裁剪图片（GIF 不支持裁剪）',
    })
    expect(crop).toBeDisabled()
    expect(crop).toHaveAttribute('title', 'GIF 不支持裁剪')
  })

  it('legacyImageFlow 仍走 GIF 确认与裁剪弹窗的旧流程', async () => {
    mockUrls()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        legacyImageFlow
        value="正文"
        onChange={onChange}
      />,
    )
    expect(getFileInput(container)).not.toHaveAttribute('multiple')

    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    fireEvent.change(getFileInput(container), {
      target: { files: [new File(['GIF89a'], 'anim.gif', { type: 'image/gif' })] },
    })
    expect(
      screen.getByRole('dialog', { name: '确认正文 GIF' }),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '确认 GIF' }))
    expect(onChange).toHaveBeenLastCalledWith('正文\n\n![](blob:image-2)')
  })
})
