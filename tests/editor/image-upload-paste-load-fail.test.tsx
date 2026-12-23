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

const pasteImage = (target: HTMLElement) => {
  const file = new File(['png'], 'paste.png', { type: 'image/png' })
  fireEvent.paste(target, {
    clipboardData: {
      items: [
        {
          kind: 'file',
          type: 'image/png',
          getAsFile: () => file,
        },
      ],
      files: [file],
      types: ['Files'],
      getData: () => '',
    },
  })
}

describe('图片粘贴 runtime 加载失败', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('粘贴图片加载失败给出错误提示，再次粘贴重试并成功', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:paste-retry')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const onChange = vi.fn()
    render(<DocumentEditor value="正文" onChange={onChange} />)

    pasteImage(screen.getByText('正文'))

    expect(await screen.findByText(text.image.uploadLoadFailed)).toBeInTheDocument()
    expect(loadState.importCount).toBe(1)
    expect(onChange).not.toHaveBeenCalled()

    pasteImage(screen.getByText('正文'))

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith('正文\n\n![](blob:paste-retry)')
    })
    expect(loadState.importCount).toBe(2)
  })
})
