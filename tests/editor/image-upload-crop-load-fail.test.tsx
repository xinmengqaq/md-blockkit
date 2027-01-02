import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import { text } from '@/text'
import {
  DocumentEditor,
  fireEvent,
  render,
  screen,
  type ImageDraft,
} from '../helpers'

beforeAll(async () => {
  await preloadEditorFeatures(['floating-overlays', 'image-block'])
})

const loadState = vi.hoisted(() => ({
  importCount: 0,
  failNext: true,
}))

vi.mock('@/editor/interactions/imageUploadRuntime', async (importOriginal) => {
  loadState.importCount += 1
  if (loadState.failNext) {
    loadState.failNext = false
    throw new Error('image upload chunk load failed')
  }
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

describe('裁剪入口加载失败重试', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('裁剪模块加载失败给出错误提示，再次点击裁剪可重试成功', async () => {
    const source = 'blob:source-fail'
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:crop-source')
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

    expect(await screen.findByText(text.image.uploadLoadFailed)).toBeInTheDocument()
    expect(loadState.importCount).toBe(1)
    expect(screen.queryByRole('toolbar', { name: '裁剪工具条' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '裁剪图片' }))
    expect(
      await screen.findByRole('toolbar', { name: '裁剪工具条' }),
    ).toBeInTheDocument()
    expect(loadState.importCount).toBe(2)
  })
})
