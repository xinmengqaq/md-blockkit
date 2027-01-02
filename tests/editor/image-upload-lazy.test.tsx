import { waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import { act, DocumentEditor, fireEvent, render, screen } from '../helpers'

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

const getFileInput = (container: HTMLElement) =>
  container.querySelector<HTMLInputElement>(
    'input[type="file"][accept*="image"]',
  )!

describe('图片上传按需加载', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('初始挂载与打开选择器不加载，首次选择图片时加载并执行', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:lazy-image')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="正文" onChange={onChange} />,
    )

    expect(lazyUpload.importCount).toBe(0)

    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    await Promise.resolve()
    expect(lazyUpload.importCount).toBe(0)
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.change(getFileInput(container), {
      target: {
        files: [new File(['png'], 'photo.png', { type: 'image/png' })],
      },
    })

    await waitFor(() => expect(lazyUpload.importCount).toBe(1))
    expect(onChange).not.toHaveBeenCalled()

    await act(async () => {
      lazyUpload.release()
      await lazyUpload.promise
    })

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith('正文\n\n![](blob:lazy-image)')
    })
    expect(lazyUpload.importCount).toBe(1)

    const result = await preloadEditorFeatures(['image-upload'])
    expect(result).toEqual({ loaded: ['image-upload'], failed: [] })
    expect(lazyUpload.importCount).toBe(1)
  })
})
