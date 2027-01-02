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

const pngFile = (name: string) =>
  new File(['png'], name, { type: 'image/png' })

const changeFiles = (container: HTMLElement, files: File[]) => {
  fireEvent.change(getFileInput(container), { target: { files } })
}

describe('图片上传延迟加载竞态', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('延迟加载期间再次打开选择器会取消旧选图任务', async () => {
    let urlCount = 0
    vi.spyOn(URL, 'createObjectURL').mockImplementation(
      () => `blob:race-${++urlCount}`,
    )
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="正文" onChange={onChange} />,
    )

    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    changeFiles(container, [pngFile('old.png')])
    await waitFor(() => expect(lazyUpload.importCount).toBe(1))
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))

    await act(async () => {
      lazyUpload.release()
      await lazyUpload.promise
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(onChange).not.toHaveBeenCalled()

    changeFiles(container, [pngFile('new.png')])
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith('正文\n\n![](blob:race-1)')
    })
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('预加载后相同操作仍取消旧任务并只保留新图', async () => {
    lazyUpload.release()
    await preloadEditorFeatures(['image-upload'])
    expect(lazyUpload.importCount).toBe(1)

    let urlCount = 0
    vi.spyOn(URL, 'createObjectURL').mockImplementation(
      () => `blob:preloaded-${++urlCount}`,
    )
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="正文" onChange={onChange} />,
    )

    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    changeFiles(container, [pngFile('old.png')])
    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))

    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(onChange).not.toHaveBeenCalled()

    changeFiles(container, [pngFile('new.png')])
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(
        '正文\n\n![](blob:preloaded-1)',
      )
    })
    expect(onChange).toHaveBeenCalledTimes(1)
  })
})
