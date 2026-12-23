import { waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { text } from '@/text'
import { DocumentEditor, fireEvent, render, screen } from '../helpers'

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

const getFileInput = (container: HTMLElement) =>
  container.querySelector<HTMLInputElement>(
    'input[type="file"][accept*="image"]',
  )!

describe('图片上传 runtime 加载失败', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('选择图片时加载失败给出错误提示，再次操作重试并成功', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:retry-image')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="正文" onChange={onChange} />,
    )

    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    fireEvent.change(getFileInput(container), {
      target: {
        files: [new File(['png'], 'photo.png', { type: 'image/png' })],
      },
    })

    expect(await screen.findByText(text.image.uploadLoadFailed)).toBeInTheDocument()
    expect(loadState.importCount).toBe(1)
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '上传图片' }))
    fireEvent.change(getFileInput(container), {
      target: {
        files: [new File(['png'], 'photo.png', { type: 'image/png' })],
      },
    })

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith('正文\n\n![](blob:retry-image)')
    })
    expect(loadState.importCount).toBe(2)
  })
})
