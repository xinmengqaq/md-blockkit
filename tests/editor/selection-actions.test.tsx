import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import {
  act,
  DocumentEditor,
  fireEvent,
  render,
  screen,
  within,
  type ImageDraft,
} from '../helpers'

beforeAll(async () => {
  await preloadEditorFeatures(['floating-overlays', 'code-block', 'table-block', 'image-block', 'image-upload'])
})

const mockFrames = () => {
  const frames: FrameRequestCallback[] = []
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frames.push(callback)
    return frames.length
  })
  return frames
}

const flushFrames = (frames: FrameRequestCallback[]) => {
  act(() => frames.splice(0).forEach((callback) => callback(0)))
}

const flushAsync = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

const mockClipboard = (options?: {
  write?: () => Promise<void>
  writeText?: () => Promise<void>
}) => {
  const write = vi.fn<(...args: unknown[]) => Promise<void>>(
    options?.write ?? (async () => {}),
  )
  const writeText = vi.fn<(...args: unknown[]) => Promise<void>>(
    options?.writeText ?? (async () => {}),
  )
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { write, writeText },
  })
  return { write, writeText }
}

const selectByHandles = (...indices: number[]) => {
  const handles = screen.getAllByRole('button', { name: '打开块工具' })
  indices.forEach((index) => {
    fireEvent.click(handles[index], { ctrlKey: true })
  })
}

const getCaretOffset = (element: HTMLElement) => {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (!element.contains(range.startContainer)) return null
  const before = document.createRange()
  before.selectNodeContents(element)
  before.setEnd(range.startContainer, range.startOffset)
  return before.toString().length
}

describe('多选成组操作', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('复制所选块应写入 Markdown 纯文本和富文本，跨实例粘贴生成新块 ID', async () => {
    class FakeClipboardItem {
      data: Record<string, Blob>
      constructor(data: Record<string, Blob>) {
        this.data = data
      }
    }
    vi.stubGlobal('ClipboardItem', FakeClipboardItem)
    const { write } = mockClipboard()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'# 标题\n\n第一段\n\n第二段'}
        onChange={onChange}
      />,
    )
    selectByHandles(0, 1)
    expect(screen.getByLabelText('已选择 2 个块')).toHaveTextContent('2')

    fireEvent.click(screen.getByRole('button', { name: '复制所选块' }))
    await flushAsync()

    expect(write).toHaveBeenCalledTimes(1)
    const items = write.mock.calls[0]?.[0] as FakeClipboardItem[]
    const item = items[0]!
    expect(Object.keys(item.data)).toEqual(
      expect.arrayContaining(['text/plain', 'text/html']),
    )
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByText('已复制 2 个块')).toBeInTheDocument()

    const sourceIds = new Set(
      Array.from(container.querySelectorAll<HTMLElement>('[data-block-id]')).map(
        (block) => block.dataset.blockId,
      ),
    )
    const second = render(
      <DocumentEditor value="目标段落" onChange={vi.fn()} />,
    )
    const target = second.container.querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    fireEvent.paste(target, {
      clipboardData: {
        types: ['text/plain'],
        getData: () => '# 标题\n\n第一段',
      },
    })
    const pastedIds = Array.from(
      second.container.querySelectorAll<HTMLElement>('[data-block-id]'),
    )
      .map((block) => block.dataset.blockId)
      .filter((id): id is string => Boolean(id))
    expect(pastedIds.length).toBe(3)
    pastedIds.forEach((id) => expect(sourceIds.has(id)).toBe(false))
    expect(
      within(second.container).getByRole('heading', { name: '标题' }),
    ).toBeInTheDocument()
  })

  it('剪贴板只支持纯文本时复制应写入 Markdown 源码', async () => {
    vi.stubGlobal('ClipboardItem', undefined)
    const { writeText } = mockClipboard()
    render(<DocumentEditor value={'# 标题\n\n第一段'} onChange={vi.fn()} />)
    selectByHandles(0, 1)

    fireEvent.click(screen.getByRole('button', { name: '复制所选块' }))
    await flushAsync()

    expect(writeText).toHaveBeenCalledWith('# 标题\n\n第一段')
  })

  it('剪切成功后删除所选块，一次撤销恢复顺序与选区', async () => {
    const frames = mockFrames()
    vi.stubGlobal('ClipboardItem', undefined)
    const { writeText } = mockClipboard()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value={'甲\n\n乙\n\n丙'} onChange={onChange} />,
    )
    selectByHandles(0, 1)

    fireEvent.click(screen.getByRole('button', { name: '剪切所选块' }))
    await flushAsync()
    flushFrames(frames)

    expect(writeText).toHaveBeenCalledWith('甲\n\n乙')
    expect(onChange).toHaveBeenLastCalledWith('丙')
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(1)
    expect(screen.getByText('丙')).toHaveFocus()

    fireEvent.keyDown(screen.getByText('丙'), { key: 'z', ctrlKey: true })
    expect(onChange).toHaveBeenLastCalledWith('甲\n\n乙\n\n丙')
    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(2)
    expect(screen.getByLabelText('已选择 2 个块')).toHaveTextContent('2')

    fireEvent.keyDown(screen.getByText('丙'), {
      key: 'z',
      ctrlKey: true,
      shiftKey: true,
    })
    expect(onChange).toHaveBeenLastCalledWith('丙')
    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(0)
    expect(
      screen.queryByRole('toolbar', { name: '批量块工具' }),
    ).not.toBeInTheDocument()
  })

  it('剪切写入失败时保留正文和选区，可重试', async () => {
    vi.stubGlobal('ClipboardItem', undefined)
    const writeText = vi
      .fn()
      .mockRejectedValueOnce(new Error('denied'))
      .mockResolvedValueOnce(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value={'甲\n\n乙\n\n丙'} onChange={onChange} />,
    )
    selectByHandles(0, 1)

    fireEvent.click(screen.getByRole('button', { name: '剪切所选块' }))
    await flushAsync()

    expect(onChange).not.toHaveBeenCalled()
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(3)
    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(2)
    expect(
      screen.getByText('剪切失败，内容未删除，请重试'),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '剪切所选块' }))
    await flushAsync()
    expect(onChange).toHaveBeenLastCalledWith('丙')
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(1)
  })

  it('创建副本应插入到选区后、ID 独立并聚焦最后一个文本副本末尾', () => {
    const frames = mockFrames()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value={'甲\n\n乙\n\n丙'} onChange={onChange} />,
    )
    selectByHandles(0, 1)

    fireEvent.click(screen.getByRole('button', { name: '创建副本' }))
    flushFrames(frames)

    expect(onChange).toHaveBeenLastCalledWith('甲\n\n乙\n\n甲\n\n乙\n\n丙')
    const blocks = Array.from(
      container.querySelectorAll<HTMLElement>('[data-block-id]'),
    )
    expect(blocks).toHaveLength(5)
    expect(new Set(blocks.map((block) => block.dataset.blockId)).size).toBe(5)
    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(0)
    const copies = screen.getAllByText('乙')
    expect(copies).toHaveLength(2)
    expect(copies[1]).toHaveFocus()
    expect(getCaretOffset(copies[1])).toBe(1)
  })

  it('非文本块创建副本后选中副本', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'![图](https://example.com/a.png)\n\n正文'}
        onChange={onChange}
      />,
    )
    const handles = screen.getAllByRole('button', { name: '打开块工具' })
    fireEvent.click(handles[0])
    fireEvent.click(screen.getByRole('menuitem', { name: '创建副本' }))

    expect(screen.getAllByRole('img', { name: '图' })).toHaveLength(2)
    const selected = container.querySelectorAll('.is-multi-selected')
    expect(selected).toHaveLength(1)
    expect(selected[0]).toContainElement(
      screen.getAllByRole('img', { name: '图' })[1],
    )
    expect(screen.getByLabelText('已选择 1 个块')).toHaveTextContent('1')
    expect(onChange).toHaveBeenLastCalledWith(
      '![图](https://example.com/a.png)\n\n![图](https://example.com/a.png)\n\n正文',
    )
  })

  it('多选创建副本共享本地图片时不重复释放草稿', async () => {
    const previewUrl = 'blob:shared-draft'
    const draft: ImageDraft = {
      id: 'shared-draft',
      originalFile: new File(['source'], 'shared.webp', {
        type: 'image/webp',
      }),
      previewUrl,
      type: 'static',
      uploadBlob: new Blob(['cropped'], { type: 'image/webp' }),
    }
    const onDraftRelease = vi.fn()
    render(
      <DocumentEditor
        imageDrafts={new Map([[previewUrl, draft]])}
        value={`![待保存图片](${previewUrl})\n\n正文`}
        onChange={vi.fn()}
        onImageDraftRelease={onDraftRelease}
      />,
    )
    selectByHandles(0)
    fireEvent.click(screen.getByRole('button', { name: '创建副本' }))
    expect(screen.getAllByRole('img', { name: '待保存图片' })).toHaveLength(2)

    fireEvent.click(screen.getAllByRole('img', { name: '待保存图片' })[0])
    fireEvent.click(screen.getByRole('button', { name: '移除图片' }))
    fireEvent.click(
      within(
        await screen.findByRole('dialog', { name: '移除正文图片' }),
      ).getByRole('button', { name: '移除图片' }),
    )

    expect(screen.getAllByRole('img', { name: '待保存图片' })).toHaveLength(1)
    expect(onDraftRelease).not.toHaveBeenCalled()
  })

  it('多选移动应显示落点，键盘确认后保持顺序，撤销恢复顺序与选区', () => {
    const frames = mockFrames()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'甲\n\n乙\n\n丙\n\n丁'}
        onChange={onChange}
      />,
    )
    selectByHandles(0, 1)

    fireEvent.click(screen.getByRole('button', { name: '移动所选块' }))
    expect(screen.getByText(/选择移动落点/)).toBeInTheDocument()
    const firstTarget = screen.getByRole('button', { name: '移动到第 4 块前' })
    expect(firstTarget).toHaveAttribute('aria-current', 'true')

    const confirm = screen.getByRole('button', { name: '确认移动' })
    expect(confirm).toHaveFocus()
    fireEvent.keyDown(confirm, { key: 'ArrowDown' })
    expect(screen.getByRole('button', { name: '移动到末尾' })).toHaveAttribute(
      'aria-current',
      'true',
    )
    expect(screen.getByText(/落点：移动到末尾/)).toBeInTheDocument()

    fireEvent.keyDown(confirm, { key: 'Enter' })
    flushFrames(frames)

    expect(onChange).toHaveBeenLastCalledWith('丙\n\n丁\n\n甲\n\n乙')
    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: '移动到末尾' })).toBeNull()
    expect(screen.getByText('甲')).toHaveFocus()

    fireEvent.keyDown(screen.getByText('甲'), { key: 'z', ctrlKey: true })
    expect(onChange).toHaveBeenLastCalledWith('甲\n\n乙\n\n丙\n\n丁')
    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(2)
  })

  it('移动按 Esc 或点击落点取消不修改文档、不产生历史', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value={'甲\n\n乙\n\n丙'} onChange={onChange} />,
    )
    selectByHandles(0, 1)
    fireEvent.click(screen.getByRole('button', { name: '移动所选块' }))

    fireEvent.keyDown(screen.getByRole('button', { name: '确认移动' }), {
      key: 'Escape',
    })
    expect(onChange).not.toHaveBeenCalled()
    expect(
      container.querySelectorAll('.block-editor__drop-target'),
    ).toHaveLength(0)
    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(2)
    expect(screen.queryByText(/选择移动落点/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '移动所选块' }))
    fireEvent.click(screen.getByRole('button', { name: '移动到末尾' }))
    expect(onChange).toHaveBeenLastCalledWith('丙\n\n甲\n\n乙')
  })

  it('批量转换只提供所选块共同支持的目标', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value={'# 标题\n\n> 引用'} onChange={onChange} />,
    )
    selectByHandles(0, 1)
    fireEvent.click(screen.getByRole('button', { name: '批量转换' }))
    const menu = screen.getByRole('menu', { name: '批量转换' })
    expect(within(menu).getByRole('menuitem', { name: '切换为一级标题' })).toBeInTheDocument()
    fireEvent.click(
      within(menu).getByRole('menuitem', { name: '切换为二级标题' }),
    )

    expect(onChange).toHaveBeenLastCalledWith('## 标题\n\n## 引用')
    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(2)
  })

  it('包含图片或表格的多选不应提供会丢弃内容的转换', () => {
    const onChange = vi.fn()
    const { unmount } = render(
      <DocumentEditor
        value={'![图](https://example.com/a.png)\n\n正文'}
        onChange={onChange}
      />,
    )
    selectByHandles(0, 1)
    const imageConvert = screen.getByRole('button', {
      name: /^批量转换（/,
    })
    expect(imageConvert).toBeDisabled()
    expect(imageConvert).toHaveAttribute(
      'aria-label',
      expect.stringContaining('图片内容无法保留'),
    )
    expect(
      screen.getByRole('button', { name: /^批量转换为段落/ }),
    ).toBeDisabled()
    expect(onChange).not.toHaveBeenCalled()
    unmount()

    render(
      <DocumentEditor value={'| A |\n| --- |\n\n正文'} onChange={onChange} />,
    )
    selectByHandles(0, 1)
    const tableConvert = screen.getByRole('button', {
      name: /^批量转换（/,
    })
    expect(tableConvert).toBeDisabled()
    expect(tableConvert).toHaveAttribute(
      'aria-label',
      expect.stringContaining('表格内容无法保留'),
    )
    expect(onChange).not.toHaveBeenCalled()
  })

  it('包含代码块的多选转换应保留代码内容', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value={'```\nconst a = <b>\n```\n\n正文'}
        onChange={onChange}
      />,
    )
    selectByHandles(0, 1)
    fireEvent.click(screen.getByRole('button', { name: '批量转换为段落' }))

    expect(screen.queryByLabelText('代码内容')).toBeNull()
    expect(screen.getByText('const a = <b>')).toBeInTheDocument()
    expect(onChange).toHaveBeenCalled()
  })

  it('删除后聚焦后继块开头并支持一次撤销恢复顺序与选区', () => {
    const frames = mockFrames()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'甲\n\n乙\n\n丙\n\n丁'}
        onChange={onChange}
      />,
    )
    selectByHandles(1, 2)
    fireEvent.click(screen.getByRole('button', { name: '批量删除' }))
    flushFrames(frames)

    expect(onChange).toHaveBeenLastCalledWith('甲\n\n丁')
    const successor = screen.getByText('丁')
    expect(successor).toHaveFocus()
    expect(getCaretOffset(successor)).toBe(0)

    fireEvent.keyDown(successor, { key: 'z', ctrlKey: true })
    expect(onChange).toHaveBeenLastCalledWith('甲\n\n乙\n\n丙\n\n丁')
    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(2)
    expect(screen.getByLabelText('已选择 2 个块')).toHaveTextContent('2')

    fireEvent.keyDown(screen.getByText('丁'), {
      key: 'z',
      ctrlKey: true,
      shiftKey: true,
    })
    expect(onChange).toHaveBeenLastCalledWith('甲\n\n丁')
    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(0)
  })

  it('删除末尾选区后聚焦前一块末尾，删除全部后可立即输入', () => {
    const frames = mockFrames()
    const onChange = vi.fn()
    const first = render(
      <DocumentEditor value={'甲\n\n乙\n\n丙'} onChange={onChange} />,
    )
    selectByHandles(1, 2)
    fireEvent.click(screen.getByRole('button', { name: '批量删除' }))
    flushFrames(frames)
    const previous = screen.getByText('甲')
    expect(previous).toHaveFocus()
    expect(getCaretOffset(previous)).toBe(1)
    first.unmount()

    const second = render(
      <DocumentEditor value={'甲\n\n乙'} onChange={onChange} />,
    )
    selectByHandles(0, 1)
    fireEvent.click(screen.getByRole('button', { name: '批量删除' }))
    flushFrames(frames)
    expect(onChange).toHaveBeenLastCalledWith('')
    const editable = second.container.querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    expect(editable).toHaveFocus()
    editable.innerHTML = '新正文'
    fireEvent.input(editable)
    expect(onChange).toHaveBeenLastCalledWith('新正文')
  })

  it('删除后遇到非文本后继块应选中该块', () => {
    const { container } = render(
      <DocumentEditor
        value={'正文\n\n![图](https://example.com/a.png)'}
        onChange={vi.fn()}
      />,
    )
    selectByHandles(0)
    fireEvent.click(screen.getByRole('button', { name: '批量删除' }))

    const blocks = container.querySelectorAll<HTMLElement>(
      '.block-editor__block',
    )
    expect(blocks).toHaveLength(1)
    expect(blocks[0]).toHaveClass('is-multi-selected')
    expect(screen.getByLabelText('已选择 1 个块')).toHaveTextContent('1')
  })

  it('点击末块下方空白提供输入位置，未输入离开不改 Markdown 不产生历史', () => {
    const frames = mockFrames()
    const onChange = vi.fn()
    const { container } = render(
      <>
        <button type="button">外部</button>
        <DocumentEditor value="甲" onChange={onChange} />
      </>,
    )
    const documentSurface = container.querySelector<HTMLElement>(
      '.block-editor__document',
    )!
    fireEvent.click(documentSurface)
    flushFrames(frames)

    expect(onChange).not.toHaveBeenCalled()
    let editables = container.querySelectorAll<HTMLElement>('[data-editor-input]')
    expect(editables).toHaveLength(2)
    expect(editables[1]).toHaveFocus()

    editables[1].blur()
    flushFrames(frames)
    expect(onChange).not.toHaveBeenCalled()
    editables = container.querySelectorAll<HTMLElement>('[data-editor-input]')
    expect(editables).toHaveLength(1)
    expect(screen.getByText('甲')).toBeInTheDocument()
  })

  it('空白点击命中编辑器根节点时也提供输入位置', () => {
    const frames = mockFrames()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="甲" onChange={onChange} />,
    )
    const editor = screen.getByLabelText('块状 Markdown 编辑器')
    const lastBlock = container.querySelector<HTMLElement>(
      '.block-editor__block',
    )!
    vi.spyOn(lastBlock, 'getBoundingClientRect').mockReturnValue({
      left: 20,
      top: 20,
      right: 520,
      bottom: 50,
      width: 500,
      height: 30,
      x: 20,
      y: 20,
      toJSON: () => undefined,
    })
    const documentSurface = container.querySelector<HTMLElement>(
      '.block-editor__document',
    )!
    vi.spyOn(documentSurface, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 600,
      bottom: 400,
      width: 600,
      height: 400,
      x: 0,
      y: 0,
      toJSON: () => undefined,
    })

    fireEvent.click(editor, { clientX: 100, clientY: 120 })
    flushFrames(frames)

    const editables = container.querySelectorAll<HTMLElement>(
      '[data-editor-input]',
    )
    expect(editables).toHaveLength(2)
    expect(editables[1]).toHaveFocus()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('点击空白后输入应只产生一次提交并可一步撤销', () => {
    const frames = mockFrames()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="甲" onChange={onChange} />,
    )
    const documentSurface = container.querySelector<HTMLElement>(
      '.block-editor__document',
    )!
    fireEvent.click(documentSurface)
    flushFrames(frames)

    const editables = container.querySelectorAll<HTMLElement>(
      '[data-editor-input]',
    )
    const draft = editables[1]
    draft.innerHTML = '尾巴'
    fireEvent.input(draft, { inputType: 'insertText', data: '尾巴' })
    expect(onChange).toHaveBeenLastCalledWith('甲\n\n尾巴')

    fireEvent.keyDown(draft, { key: 'z', ctrlKey: true })
    expect(onChange).toHaveBeenLastCalledWith('甲')
    expect(
      container.querySelectorAll('[data-editor-input]'),
    ).toHaveLength(1)
  })

  it('多选时只显示一组公共工具并隐藏文字菜单和图片工具条', () => {
    const { container } = render(
      <DocumentEditor value="甲乙丙" onChange={vi.fn()} />,
    )
    const paragraph = screen.getByText('甲乙丙')
    paragraph.focus()
    const text = paragraph.firstChild!
    const range = document.createRange()
    range.setStart(text, 0)
    range.setEnd(text, 1)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
    act(() => document.dispatchEvent(new Event('selectionchange')))
    expect(
      screen.queryByRole('toolbar', { name: '文字工具' }),
    ).not.toBeInTheDocument()
    fireEvent.contextMenu(paragraph, { clientX: 20, clientY: 20 })
    expect(screen.getByRole('menu', { name: '文字操作' })).toBeInTheDocument()

    selectByHandles(0)

    expect(screen.queryByRole('menu', { name: '文字操作' })).toBeNull()
    expect(
      container.querySelectorAll('[role="toolbar"]'),
    ).toHaveLength(1)
    expect(screen.getByLabelText('已选择 1 个块')).toHaveTextContent('1')
  })
})
