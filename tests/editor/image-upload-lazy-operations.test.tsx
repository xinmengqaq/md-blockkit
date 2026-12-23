import { waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import {
  act,
  createEvent,
  DocumentEditor,
  fireEvent,
  render,
  screen,
} from '../helpers'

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

const pngFile = (name: string) =>
  new File(['png'], name, { type: 'image/png' })

const pasteImage = (target: HTMLElement, file: File) => {
  fireEvent.paste(target, {
    clipboardData: {
      files: [file],
      items: [
        {
          kind: 'file',
          type: 'image/png',
          getAsFile: () => file,
        },
      ],
      types: ['Files'],
      getData: () => '',
    },
  })
}

const blockRect = (top: number, bottom: number): DOMRect =>
  ({
    x: 0,
    y: top,
    left: 0,
    top,
    right: 500,
    bottom,
    width: 500,
    height: bottom - top,
    toJSON: () => ({}),
  }) as DOMRect

const mockDropLayout = (container: HTMLElement) => {
  const editor = screen.getByLabelText('块状 Markdown 编辑器')
  const surface = container.querySelector<HTMLElement>(
    '.block-editor__document',
  )!
  vi.spyOn(editor, 'getBoundingClientRect').mockReturnValue(blockRect(0, 240))
  vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue(blockRect(0, 240))
  Array.from(
    container.querySelectorAll<HTMLElement>('[data-block-id]'),
  ).forEach((block) => {
    vi.spyOn(block, 'getBoundingClientRect').mockReturnValue(blockRect(0, 100))
  })
  return editor
}

const dropFile = (editor: HTMLElement, file: File) => {
  const transfer = {
    files: [file],
    items: [
      {
        kind: 'file',
        type: file.type,
        getAsFile: () => file,
      },
    ],
    types: ['Files'],
    dropEffect: 'none',
  }
  const event = createEvent.drop(editor, { clientX: 20, clientY: 200 })
  Object.defineProperty(event, 'dataTransfer', {
    configurable: true,
    value: transfer,
  })
  Object.defineProperty(event, 'clientX', {
    configurable: true,
    value: 20,
  })
  Object.defineProperty(event, 'clientY', {
    configurable: true,
    value: 200,
  })
  fireEvent(editor, event)
}

describe('粘贴/拖入图片惰性加载竞态', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('延迟加载时旧粘贴任务被后续拖入任务取消', async () => {
    let urlCount = 0
    vi.spyOn(URL, 'createObjectURL').mockImplementation(
      () => `blob:ops-${++urlCount}`,
    )
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="正文" onChange={onChange} />,
    )
    const editor = mockDropLayout(container)

    pasteImage(screen.getByText('正文'), pngFile('pasted.png'))
    await waitFor(() => expect(lazyUpload.importCount).toBe(1))

    dropFile(editor, pngFile('dropped.png'))

    await act(async () => {
      lazyUpload.release()
      await lazyUpload.promise
      await Promise.resolve()
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith('正文\n\n![](blob:ops-1)')
    })
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('预加载后连续粘贴仍只保留最新一次操作', async () => {
    lazyUpload.release()
    await preloadEditorFeatures(['image-upload'])
    const preview = 'blob:ops-preloaded'
    vi.spyOn(URL, 'createObjectURL').mockReturnValue(preview)
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const onChange = vi.fn()
    render(<DocumentEditor value="正文" onChange={onChange} />)

    const paragraph = screen.getByText('正文')
    pasteImage(paragraph, pngFile('first.png'))
    pasteImage(paragraph, pngFile('second.png'))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(`正文\n\n![](${preview})`)
    })
    expect(onChange).toHaveBeenCalledTimes(1)
  })
})
