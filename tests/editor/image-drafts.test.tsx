import { waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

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
  await preloadEditorFeatures([
    'floating-overlays',
    'image-crop',
    'image-viewer',
    'image-block',
    'image-upload',
  ])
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

const mockUrls = () => {
  let count = 0
  vi.spyOn(URL, 'createObjectURL').mockImplementation(
    () => `blob:temp-${++count}`,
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

describe('图片草稿引用与释放通知', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('正文与历史都不可达时只通知一次，卸载不重复通知', async () => {
    const url = 'blob:host-draft'
    const onDraftRelease = vi.fn()
    const revoke = vi.fn()
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(revoke)
    const view = render(
      <DocumentEditor
        imageDrafts={new Map([[url, draftFor(url)]])}
        value={`![图片](${url})`}
        onChange={vi.fn()}
        onImageDraftRelease={onDraftRelease}
      />,
    )

    expect(onDraftRelease).not.toHaveBeenCalled()
    view.rerender(
      <DocumentEditor
        imageDrafts={new Map([[url, draftFor(url)]])}
        value="新文档"
        onChange={vi.fn()}
        onImageDraftRelease={onDraftRelease}
      />,
    )
    expect(onDraftRelease).toHaveBeenCalledTimes(1)
    expect(onDraftRelease).toHaveBeenCalledWith(url)
    expect(revoke).not.toHaveBeenCalledWith(url)

    view.rerender(
      <DocumentEditor
        imageDrafts={new Map([[url, draftFor(url)]])}
        value="另一份文档"
        onChange={vi.fn()}
        onImageDraftRelease={onDraftRelease}
      />,
    )
    expect(onDraftRelease).toHaveBeenCalledTimes(1)

    view.unmount()
    await Promise.resolve()
    expect(onDraftRelease).toHaveBeenCalledTimes(1)
    expect(revoke).not.toHaveBeenCalledWith(url)
  })

  it('同一 URL 进入新引用生命周期后可再次通知', () => {
    const url = 'blob:host-draft'
    const onDraftRelease = vi.fn()
    const view = render(
      <DocumentEditor
        imageDrafts={new Map([[url, draftFor(url)]])}
        value={`![图片](${url})`}
        onChange={vi.fn()}
        onImageDraftRelease={onDraftRelease}
      />,
    )
    view.rerender(
      <DocumentEditor
        imageDrafts={new Map([[url, draftFor(url)]])}
        value="空"
        onChange={vi.fn()}
        onImageDraftRelease={onDraftRelease}
      />,
    )
    expect(onDraftRelease).toHaveBeenCalledTimes(1)
    view.rerender(
      <DocumentEditor
        imageDrafts={new Map([[url, draftFor(url)]])}
        value={`![又出现](${url})`}
        onChange={vi.fn()}
        onImageDraftRelease={onDraftRelease}
      />,
    )
    view.rerender(
      <DocumentEditor
        imageDrafts={new Map([[url, draftFor(url)]])}
        value="再次空"
        onChange={vi.fn()}
        onImageDraftRelease={onDraftRelease}
      />,
    )
    expect(onDraftRelease).toHaveBeenCalledTimes(2)
    expect(onDraftRelease).toHaveBeenLastCalledWith(url)
  })

  it('删除图片后历史仍可撤销，不释放；卸载时释放剩余引用一次', async () => {
    const url = 'blob:host-draft'
    const onDraftRelease = vi.fn()
    const onChange = vi.fn()
    const view = render(
      <DocumentEditor
        imageDrafts={new Map([[url, draftFor(url)]])}
        value={'正文\n\n![图片](blob:host-draft)'}
        onChange={onChange}
        onImageDraftRelease={onDraftRelease}
      />,
    )

    fireEvent.click(screen.getByRole('img', { name: '图片' }))
    fireEvent.click(screen.getByRole('button', { name: '移除图片' }))
    const dialog = await screen.findByRole('dialog', { name: '移除正文图片' })
    fireEvent.click(within(dialog).getByRole('button', { name: '移除图片' }))
    expect(onDraftRelease).not.toHaveBeenCalled()
    expect(screen.queryByRole('img', { name: '图片' })).toBeNull()

    const paragraph = screen.getByText('正文')
    fireEvent.focus(paragraph)
    fireEvent.keyDown(paragraph, { key: 'z', ctrlKey: true })
    expect(screen.getByRole('img', { name: '图片' })).toBeInTheDocument()
    expect(onDraftRelease).not.toHaveBeenCalled()

    view.unmount()
    await Promise.resolve()
    expect(onDraftRelease).toHaveBeenCalledTimes(1)
    expect(onDraftRelease).toHaveBeenCalledWith(url)
  })

  it('卸载时解除剩余引用，未进入正文的宿主草稿不通知', async () => {
    const referenced = 'blob:referenced'
    const orphan = 'blob:orphan'
    const onDraftRelease = vi.fn()
    const view = render(
      <DocumentEditor
        imageDrafts={
          new Map([
            [referenced, draftFor(referenced)],
            [orphan, draftFor(orphan)],
          ])
        }
        value={`![图片](${referenced})`}
        onChange={vi.fn()}
        onImageDraftRelease={onDraftRelease}
      />,
    )
    view.unmount()
    await Promise.resolve()
    expect(onDraftRelease).toHaveBeenCalledTimes(1)
    expect(onDraftRelease).toHaveBeenCalledWith(referenced)
  })

  it('编辑器新建并通知宿主的草稿不可达时通知宿主但不自行 revoke', async () => {
    mockUrls()
    mockFrames()
    const onDraftRelease = vi.fn()
    const onDraftCreate = vi.fn()
    const revoke = vi.fn()
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(revoke)
    const view = render(
      <DocumentEditor
        value="正文"
        onChange={vi.fn()}
        onImageDraftCreate={onDraftCreate}
        onImageDraftRelease={onDraftRelease}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    const input = document.querySelector<HTMLInputElement>(
      'input[type="file"][accept*="image"]',
    )!
    fireEvent.change(input, {
      target: {
        files: [new File(['png'], 'a.png', { type: 'image/png' })],
      },
    })
    await waitFor(() => expect(onDraftCreate).toHaveBeenCalledTimes(1))
    const createdUrl = onDraftCreate.mock.calls[0][0].previewUrl as string
    expect(createdUrl).toBe('blob:temp-1')

    view.rerender(
      <DocumentEditor
        value="新文档"
        onChange={vi.fn()}
        onImageDraftCreate={onDraftCreate}
        onImageDraftRelease={onDraftRelease}
      />,
    )
    expect(onDraftRelease).toHaveBeenCalledTimes(1)
    expect(onDraftRelease).toHaveBeenCalledWith(createdUrl)
    expect(revoke).not.toHaveBeenCalledWith(createdUrl)
  })

  it('裁剪临时源地址由编辑器自行回收且不通知宿主', async () => {
    mockUrls()
    const url = 'blob:host-draft'
    const onDraftRelease = vi.fn()
    const revoke = vi.fn()
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(revoke)
    render(
      <DocumentEditor
        imageDrafts={new Map([[url, draftFor(url)]])}
        value={`![原图](${url})`}
        onChange={vi.fn()}
        onImageDraftRelease={onDraftRelease}
      />,
    )
    fireEvent.click(screen.getByRole('img', { name: '原图' }))
    fireEvent.click(screen.getByRole('button', { name: '裁剪图片' }))
    await screen.findByRole('toolbar', { name: '裁剪工具条' })
    fireEvent.keyDown(screen.getByRole('toolbar', { name: '裁剪工具条' }), {
      key: 'Escape',
    })
    expect(revoke).toHaveBeenCalledWith('blob:temp-1')
    expect(revoke).not.toHaveBeenCalledWith(url)
    expect(onDraftRelease).not.toHaveBeenCalled()
  })

  it('legacyImageFlow 的 GIF 预览地址取消后自行回收且不通知宿主', () => {
    mockUrls()
    const onDraftRelease = vi.fn()
    const revoke = vi.fn()
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(revoke)
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        legacyImageFlow
        value="正文"
        onChange={onChange}
        onImageDraftRelease={onDraftRelease}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    const input = container.querySelector<HTMLInputElement>(
      'input[type="file"][accept*="image"]',
    )!
    fireEvent.change(input, {
      target: {
        files: [new File(['GIF89a'], 'a.gif', { type: 'image/gif' })],
      },
    })
    expect(
      screen.getByRole('dialog', { name: '确认正文 GIF' }),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    fireEvent.click(screen.getByRole('button', { name: '放弃裁剪' }))
    expect(revoke).toHaveBeenCalledWith('blob:temp-1')
    expect(onDraftRelease).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
    act(() => {
      // 取消确认后不应留下草稿或修改
    })
  })
})