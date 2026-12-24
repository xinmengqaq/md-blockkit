import { waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  act,
  createEvent,
  DocumentEditor,
  fireEvent,
  render,
  screen,
} from '../helpers'

import { preloadEditorFeatures } from '@/loader'

beforeAll(async () => {
  await preloadEditorFeatures([
    'floating-overlays',
    'code-block',
    'table-block',
    'image-block',
    'image-upload',
  ])
})


type DragType = 'dragEnter' | 'dragOver' | 'dragLeave' | 'drop'

const mockUrls = () => {
  let count = 0
  vi.spyOn(URL, 'createObjectURL').mockImplementation(
    () => `blob:image-${++count}`,
  )
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
}

const pngFile = (name = 'photo.png', type = 'image/png') =>
  new File(['png-bytes'], name, { type })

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
  const blocks = Array.from(
    container.querySelectorAll<HTMLElement>('[data-block-id]'),
  )
  blocks.forEach((block, index) => {
    vi.spyOn(block, 'getBoundingClientRect').mockReturnValue(
      blockRect(index * 120, index * 120 + 100),
    )
  })
  return { editor, blocks }
}

const makeTransfer = (files: File[]) => ({
  files,
  items: files.map((file) => ({
    kind: 'file',
    type: file.type,
    getAsFile: () => file,
  })),
  types: ['Files'],
  dropEffect: 'none',
})

const fireDrag = (
  type: DragType,
  element: HTMLElement,
  dataTransfer: unknown,
  coords: { clientX?: number; clientY?: number } = {},
) => {
  const event = createEvent[type](element, {
    clientX: coords.clientX ?? 20,
    clientY: coords.clientY ?? 20,
  })
  Object.defineProperty(event, 'dataTransfer', {
    configurable: true,
    value: dataTransfer,
  })
  Object.defineProperty(event, 'clientX', {
    configurable: true,
    value: coords.clientX ?? 20,
  })
  Object.defineProperty(event, 'clientY', {
    configurable: true,
    value: coords.clientY ?? 20,
  })
  return fireEvent(element, event)
}

const pasteImages = (
  element: HTMLElement,
  files: File[],
  clipboardExtra: Record<string, unknown> = {},
) =>
  fireEvent.paste(element, {
    clipboardData: {
      files,
      items: [
        ...files.map((file) => ({
          kind: 'file',
          type: file.type,
          getAsFile: () => file,
        })),
        { kind: 'string', type: 'text/html' },
      ],
      types: ['Files', 'text/html', 'text/plain'],
      getData: () => '',
      ...clipboardExtra,
    },
  })

const setCaret = (element: HTMLElement, offset: number) => {
  const textNode = element.firstChild
  if (!textNode) throw new Error('缺少文本节点')
  const range = document.createRange()
  range.setStart(textNode, offset)
  range.collapse(true)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

const selectTextRange = (element: HTMLElement, start: number, end: number) => {
  const textNode = element.firstChild
  if (!textNode) throw new Error('缺少文本节点')
  const range = document.createRange()
  range.setStart(textNode, start)
  range.setEnd(textNode, end)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

describe('粘贴图片文件', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('优先取图片文件并忽略同一剪贴板里的 HTML img 与文本', async () => {
    mockUrls()
    const onChange = vi.fn()
    const onDraftCreate = vi.fn()
    const validateFile = vi.fn(() => true)
    render(
      <DocumentEditor
        value="当前段落"
        validateFile={validateFile}
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )
    const paragraph = screen.getByText('当前段落')
    const file = pngFile()

    pasteImages(paragraph, [file], {
      getData: (type: string) =>
        type === 'text/html'
          ? '<img src="https://example.com/html.png">'
          : '不应随图片插入',
    })

    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(onChange).toHaveBeenLastCalledWith(
      '当前段落\n\n![](blob:image-1)',
    )
    expect(onChange.mock.lastCall?.[0]).not.toContain('html.png')
    expect(onChange.mock.lastCall?.[0]).not.toContain('不应随图片插入')
    expect(validateFile).toHaveBeenCalledWith({
      file,
      purpose: 'image',
      action: 'insert',
    })
    expect(onDraftCreate).toHaveBeenCalledTimes(1)
  })

  it('光标处粘贴拆段，保留前后文字并合并一步撤销', async () => {
    mockUrls()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="甲乙丙丁" onChange={onChange} />,
    )
    const paragraph = screen.getByText('甲乙丙丁')
    paragraph.focus()
    setCaret(paragraph, 2)

    pasteImages(paragraph, [pngFile()])
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(onChange).toHaveBeenLastCalledWith(
      '甲乙\n\n![](blob:image-1)\n\n丙丁',
    )
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(3)

    const paragraphAfter = screen.getByText('甲乙')
    fireEvent.focus(paragraphAfter)
    fireEvent.keyDown(paragraphAfter, { key: 'z', ctrlKey: true })
    expect(onChange).toHaveBeenLastCalledWith('甲乙丙丁')
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(1)
  })

  it('选中文字时用图片替换选区并保留两侧文字与格式', async () => {
    mockUrls()
    const onChange = vi.fn()
    render(<DocumentEditor value="甲乙丙丁" onChange={onChange} />)
    const paragraph = screen.getByText('甲乙丙丁')
    paragraph.focus()
    selectTextRange(paragraph, 1, 3)

    pasteImages(paragraph, [pngFile()])
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(onChange).toHaveBeenLastCalledWith(
      '甲\n\n![](blob:image-1)\n\n丁',
    )
    expect(screen.getByText('甲')).toBeInTheDocument()
    expect(screen.getByText('丁')).toBeInTheDocument()
  })

  it('空段落和末尾临时草稿位置直接替代为空位', async () => {
    mockUrls()
    const onChange = vi.fn()
    const emptyRender = render(
      <DocumentEditor value="" onChange={onChange} />,
    )
    const emptyParagraph = emptyRender.container.querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    pasteImages(emptyParagraph, [pngFile()])
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(onChange).toHaveBeenLastCalledWith('![](blob:image-1)')
    expect(emptyRender.container.querySelectorAll('[data-block-id]')).toHaveLength(
      1,
    )
    emptyRender.unmount()

    mockUrls()
    const tailOnChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value="![一](https://example.com/1.png)"
        onChange={tailOnChange}
      />,
    )
    const image = screen.getByRole('img', { name: '一' })
    fireEvent.click(image)
    fireEvent.keyDown(image.closest('figure')!, { key: 'Enter' })
    const draftEditable = container.querySelectorAll<HTMLElement>(
      '[data-editor-input]',
    )[0]
    expect(draftEditable).toBeDefined()
    pasteImages(draftEditable, [pngFile()])
    await waitFor(() => expect(tailOnChange).toHaveBeenCalledTimes(1))
    expect(tailOnChange).toHaveBeenLastCalledWith(
      '![一](https://example.com/1.png)\n\n![](blob:image-1)',
    )
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(2)
  })

  it('多张图片保持顺序且一次粘贴只提交一步', async () => {
    mockUrls()
    const onChange = vi.fn()
    render(<DocumentEditor value="正文" onChange={onChange} />)
    const paragraph = screen.getByText('正文')
    paragraph.focus()
    setCaret(paragraph, 2)

    pasteImages(paragraph, [
      pngFile('a.png'),
      pngFile('b.webp', 'image/webp'),
    ])
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(onChange).toHaveBeenLastCalledWith(
      '正文\n\n![](blob:image-1)\n\n![](blob:image-2)',
    )
    const paragraphAfter = screen.getByText('正文')
    fireEvent.focus(paragraphAfter)
    fireEvent.keyDown(paragraphAfter, { key: 'z', ctrlKey: true })
    expect(onChange).toHaveBeenLastCalledWith('正文')
  })

  it('代码输入区粘贴图片不创建图片块，表格单元格内插在块后', async () => {
    mockUrls()
    const onChange = vi.fn()
    const codeRender = render(
      <DocumentEditor
        value={'```ts\nconst a = 1\n```\n\n正文'}
        onChange={onChange}
      />,
    )
    const textarea = codeRender.container.querySelector<HTMLTextAreaElement>(
      '.block-editor__code-textarea',
    )!
    pasteImages(textarea, [pngFile()])
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(onChange).not.toHaveBeenCalled()
    expect(
      codeRender.container.querySelectorAll('[data-block-id]'),
    ).toHaveLength(2)
    codeRender.unmount()

    mockUrls()
    const tableOnChange = vi.fn()
    const tableRender = render(
      <DocumentEditor
        value={'| 单元格 |\n| --- |\n\n正文'}
        onChange={tableOnChange}
      />,
    )
    const cell = screen.getByText('单元格')
    cell.focus()
    pasteImages(cell, [pngFile()])
    await waitFor(() => expect(tableOnChange).toHaveBeenCalledTimes(1))
    const tableResult = tableOnChange.mock.lastCall?.[0] as string
    expect(tableResult).toContain('| 单元格 |')
    expect(tableResult.indexOf('| 单元格 |')).toBeLessThan(
      tableResult.indexOf('blob:image-1'),
    )
    expect(tableResult.indexOf('blob:image-1')).toBeLessThan(
      tableResult.indexOf('正文'),
    )
    expect(tableRender.container.querySelectorAll('[data-block-id]')).toHaveLength(
      3,
    )
  })

  it('多块选区用图片替换所选块', async () => {
    mockUrls()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value={'甲\n\n乙\n\n丙'} onChange={onChange} />,
    )
    const handles = screen.getAllByRole('button', { name: '打开块工具' })
    fireEvent.click(handles[0], { ctrlKey: true })
    fireEvent.click(handles[1], { ctrlKey: true })

    pasteImages(screen.getByText('甲'), [pngFile()])
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(onChange).toHaveBeenLastCalledWith('![](blob:image-1)\n\n丙')
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(2)
    expect(screen.queryByRole('toolbar', { name: '批量块工具' })).toBeNull()
  })

  it('图片块或分割线选区聚焦时图片插在其后', async () => {
    mockUrls()
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value={'![图](https://example.com/1.png)\n\n正文'}
        onChange={onChange}
      />,
    )
    pasteImages(screen.getByRole('img', { name: '图' }), [pngFile()])
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(onChange).toHaveBeenLastCalledWith(
      '![图](https://example.com/1.png)\n\n![](blob:image-1)\n\n正文',
    )
  })

  it('单块分割线选区聚焦时插在其后而不是替换分割线', async () => {
    mockUrls()
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value={'正文\n\n---\n\n尾'}
        onChange={onChange}
      />,
    )
    const handles = screen.getAllByRole('button', { name: '打开块工具' })
    fireEvent.click(handles[1], { ctrlKey: true })
    pasteImages(screen.getByLabelText('块状 Markdown 编辑器'), [pngFile()])
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(onChange).toHaveBeenLastCalledWith(
      '正文\n\n---\n\n![](blob:image-1)\n\n尾',
    )
  })

  it('没有有效目标时不回退插到文末，拒绝时不拆段不建草稿', async () => {
    mockUrls()
    const onChange = vi.fn()
    const onDraftCreate = vi.fn()
    const validateFile = vi.fn(() => ({
      allowed: false,
      reason: '图片不合格',
    }))
    render(
      <DocumentEditor
        value="甲乙"
        validateFile={validateFile}
        onChange={onChange}
        onImageDraftCreate={onDraftCreate}
      />,
    )
    const editor = screen.getByLabelText('块状 Markdown 编辑器')
    window.getSelection()?.removeAllRanges()
    const allowed = pasteImages(editor, [pngFile()])
    expect(allowed).toBe(false)
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByText('甲乙')).toBeInTheDocument()

    const paragraph = screen.getByText('甲乙')
    paragraph.focus()
    setCaret(paragraph, 1)
    pasteImages(paragraph, [pngFile()])
    expect(await screen.findByRole('alert')).toHaveTextContent('图片不合格')
    expect(onChange).not.toHaveBeenCalled()
    expect(onDraftCreate).not.toHaveBeenCalled()
    expect(screen.getByText('甲乙')).toBeInTheDocument()
  })

  it('只读和 disabled 时粘贴图片不生效', async () => {
    const onChange = vi.fn()
    const first = render(
      <DocumentEditor readOnly value="只读" onChange={onChange} />,
    )
    pasteImages(screen.getByText('只读'), [pngFile()])
    first.unmount()
    render(<DocumentEditor disabled value="禁用" onChange={onChange} />)
    const editor = screen.getByLabelText('块状 Markdown 编辑器')
    pasteImages(editor, [pngFile()])
    await act(async () => {
      await Promise.resolve()
    })
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('拖入图片文件', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('仅在图片文件拖入时显示最近块边界的整行插入线', () => {
    const { container } = render(
      <DocumentEditor value={'第一段\n\n第二段'} onChange={vi.fn()} />,
    )
    const { editor } = mockDropLayout(container)
    const imageTransfer = makeTransfer([pngFile()])
    const textTransfer = makeTransfer([
      new File(['txt'], 'note.txt', { type: 'text/plain' }),
    ])

    const nonImageAllowed = fireDrag('dragOver', editor, textTransfer, {
      clientY: 20,
    })
    expect(nonImageAllowed).toBe(true)
    expect(
      container.querySelector('[data-file-drop-boundary]'),
    ).toBeNull()

    fireDrag('dragOver', editor, imageTransfer, { clientY: 20 })
    const topLine = container.querySelector<HTMLElement>(
      '[data-file-drop-boundary]',
    )!
    expect(topLine).toHaveAttribute('data-file-drop-boundary', '0')
    expect(topLine).toHaveStyle({ top: '0px', left: '0px', width: '500px' })

    fireDrag('dragOver', editor, imageTransfer, { clientY: 80 })
    expect(
      container.querySelector('[data-file-drop-boundary]'),
    ).toHaveAttribute('data-file-drop-boundary', '1')
    expect(
      container.querySelector<HTMLElement>('[data-file-drop-boundary]'),
    ).toHaveStyle({ top: '120px' })

    fireDrag('dragOver', editor, imageTransfer, { clientY: 200 })
    expect(
      container.querySelector('[data-file-drop-boundary]'),
    ).toHaveAttribute('data-file-drop-boundary', '2')
    expect(
      container.querySelector<HTMLElement>('[data-file-drop-boundary]'),
    ).toHaveStyle({ top: '220px' })

    fireDrag('dragLeave', editor, imageTransfer, { clientY: 200 })
    expect(container.querySelector('[data-file-drop-boundary]')).toBeNull()
    void editor
  })

  it('拖入首尾与块间可按落点插入多张图片，一次提交一步撤销', async () => {
    mockUrls()
    const onChange = vi.fn()
    const { container, unmount } = render(
      <DocumentEditor value={'第一段\n\n第二段'} onChange={onChange} />,
    )
    const { editor } = mockDropLayout(container)

    const prevented = fireDrag(
      'drop',
      editor,
      makeTransfer([pngFile('top.png')]),
      { clientX: 20, clientY: 10 },
    )
    expect(prevented).toBe(false)
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(onChange).toHaveBeenLastCalledWith(
      '![](blob:image-1)\n\n第一段\n\n第二段',
    )
    unmount()

    mockUrls()
    const secondChange = vi.fn()
    const second = render(
      <DocumentEditor value={'第一段\n\n第二段'} onChange={secondChange} />,
    )
    const { editor: secondEditor } = mockDropLayout(second.container)
    fireDrag(
      'drop',
      secondEditor,
      makeTransfer([pngFile('a.png'), pngFile('b.webp', 'image/webp')]),
      { clientX: 20, clientY: 110 },
    )
    await waitFor(() => expect(secondChange).toHaveBeenCalledTimes(1))
    expect(secondChange).toHaveBeenLastCalledWith(
      '第一段\n\n![](blob:image-1)\n\n![](blob:image-2)\n\n第二段',
    )
    const paragraph = screen.getByText('第一段')
    fireEvent.focus(paragraph)
    fireEvent.keyDown(paragraph, { key: 'z', ctrlKey: true })
    expect(secondChange).toHaveBeenLastCalledWith('第一段\n\n第二段')
    second.unmount()

    mockUrls()
    const tailChange = vi.fn()
    const third = render(
      <DocumentEditor value={'第一段\n\n第二段'} onChange={tailChange} />,
    )
    const { editor: thirdEditor } = mockDropLayout(third.container)
    fireDrag('drop', thirdEditor, makeTransfer([pngFile()]), {
      clientX: 20,
      clientY: 220,
    })
    await waitFor(() => expect(tailChange).toHaveBeenCalledTimes(1))
    expect(tailChange).toHaveBeenLastCalledWith(
      '第一段\n\n第二段\n\n![](blob:image-1)',
    )
  })

  it('拖到空段落上直接替代空位', async () => {
    mockUrls()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="" onChange={onChange} />,
    )
    const { editor } = mockDropLayout(container)
    fireDrag('drop', editor, makeTransfer([pngFile()]), {
      clientX: 20,
      clientY: 40,
    })
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(onChange).toHaveBeenLastCalledWith('![](blob:image-1)')
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(1)
  })

  it('拖入时只在落点显示处理中，被拒绝时原文不变并在原落点给出原因', async () => {
    mockUrls()
    let resolveValidation!: (value: {
      allowed: boolean
      reason: string
    }) => void
    const validateFile = vi.fn(
      () =>
        new Promise<{ allowed: boolean; reason: string }>((resolve) => {
          resolveValidation = resolve
        }),
    )
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'第一段\n\n第二段'}
        validateFile={validateFile}
        onChange={onChange}
      />,
    )
    const { editor } = mockDropLayout(container)
    fireDrag('drop', editor, makeTransfer([pngFile()]), {
      clientX: 20,
      clientY: 50,
    })
    const processing = container.querySelector<HTMLElement>(
      '[data-image-operation-status="processing"]',
    )!
    expect(processing).toHaveTextContent('处理中')
    expect(processing).toHaveStyle({ left: '28px', top: '58px' })
    expect(validateFile).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: 'image', action: 'insert' }),
    )

    await act(async () => {
      resolveValidation({ allowed: false, reason: '超出尺寸限制' })
      await Promise.resolve()
      await Promise.resolve()
    })
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('超出尺寸限制')
    expect(alert).toHaveStyle({ left: '28px', top: '58px' })
    expect(onChange).not.toHaveBeenCalled()
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(2)
  })

  it('校验期间目标块被删除时静默丢弃旧结果', async () => {
    let resolveValidation!: (value: {
      allowed: boolean
      reason: string
    }) => void
    const validateFile = vi.fn(
      () =>
        new Promise<{ allowed: boolean; reason: string }>((resolve) => {
          resolveValidation = resolve
        }),
    )
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'第一段\n\n第二段'}
        validateFile={validateFile}
        onChange={onChange}
      />,
    )
    const { editor } = mockDropLayout(container)
    fireDrag('drop', editor, makeTransfer([pngFile()]), {
      clientX: 20,
      clientY: 220,
    })
    const handles = screen.getAllByRole('button', { name: '打开块工具' })
    fireEvent.click(handles[1])
    fireEvent.click(screen.getByRole('menuitem', { name: '删除块' }))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('第一段')

    await act(async () => {
      resolveValidation({ allowed: false, reason: '不应出现' })
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByText('处理中')).toBeNull()
  })

  it('disabled 时拖入不显示插入线也不插入', async () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        disabled
        value="正文"
        onChange={onChange}
      />,
    )
    const editor = screen.getByLabelText('块状 Markdown 编辑器')
    const allowed = fireDrag(
      'dragOver',
      editor,
      makeTransfer([pngFile()]),
      { clientY: 20 },
    )
    expect(allowed).toBe(true)
    expect(container.querySelector('[data-file-drop-boundary]')).toBeNull()
    fireDrag('drop', editor, makeTransfer([pngFile()]), {
      clientX: 20,
      clientY: 20,
    })
    await act(async () => {
      await Promise.resolve()
    })
    expect(onChange).not.toHaveBeenCalled()
  })
})