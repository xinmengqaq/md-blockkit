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
  await preloadEditorFeatures(['floating-overlays', 'image-block'])
})

const lazyUpload = vi.hoisted(() => {
  let release: () => void = () => {}
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return {
    importCount: 0,
    promise,
    release: () => release(),
  }
})

vi.mock('@/editor/interactions/imageUploadRuntime', async (importOriginal) => {
  lazyUpload.importCount += 1
  await lazyUpload.promise
  return importOriginal<
    typeof import('@/editor/interactions/imageUploadRuntime')
  >()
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

describe('裁剪入口惰性加载竞态', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('延迟加载期间新操作取消旧裁剪请求，后续裁剪仍可打开', async () => {
    const source = 'blob:source'
    let urlCount = 0
    vi.spyOn(URL, 'createObjectURL').mockImplementation(
      () => `blob:crop-${++urlCount}`,
    )
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    render(
      <DocumentEditor
        imageDrafts={new Map([[source, draftFor(source)]])}
        value={`![图](${source})`}
        onChange={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('img', { name: '图' }))
    fireEvent.click(screen.getByRole('button', { name: '裁剪图片' }))
    expect(lazyUpload.importCount).toBe(0)

    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    await act(async () => {
      lazyUpload.release()
      await lazyUpload.promise
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(lazyUpload.importCount).toBe(1)
    expect(screen.queryByRole('toolbar', { name: '裁剪工具条' })).toBeNull()

    fireEvent.click(screen.getByRole('img', { name: '图' }))
    fireEvent.click(screen.getByRole('button', { name: '裁剪图片' }))
    expect(
      await screen.findByRole('toolbar', { name: '裁剪工具条' }),
    ).toBeInTheDocument()
  })
})
