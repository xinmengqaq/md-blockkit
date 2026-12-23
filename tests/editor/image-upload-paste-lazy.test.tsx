import { waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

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

describe('图片粘贴按需加载', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('首次粘贴图片时才加载图片处理模块并完成插入', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:paste-image')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const onChange = vi.fn()
    render(<DocumentEditor value="正文" onChange={onChange} />)

    expect(lazyUpload.importCount).toBe(0)
    pasteImage(screen.getByText('正文'))

    await waitFor(() => expect(lazyUpload.importCount).toBe(1))
    expect(onChange).not.toHaveBeenCalled()

    await act(async () => {
      lazyUpload.release()
      await lazyUpload.promise
    })

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(
        '正文\n\n![](blob:paste-image)',
      )
    })
    expect(lazyUpload.importCount).toBe(1)
  })
})
