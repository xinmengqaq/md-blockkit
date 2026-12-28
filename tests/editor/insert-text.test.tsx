import { createRef } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { act, DocumentEditor, fireEvent, render, screen } from '../helpers'
import type { DocumentEditorHandle, EditorEvent } from '@/editor'

import { preloadEditorFeatures } from '@/loader'

beforeAll(async () => {
  await preloadEditorFeatures(['code-block', 'table-block'])
})


const pointInElement = (element: HTMLElement, offset: number) => {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  let remaining = offset
  let last: { node: Node; offset: number } | null = null
  let node = walker.nextNode()
  while (node) {
    const length = node.textContent?.length ?? 0
    if (length === 0) {
      node = walker.nextNode()
      continue
    }
    if (remaining <= length) return { node, offset: remaining }
    remaining -= length
    last = { node, offset: length }
    node = walker.nextNode()
  }
  if (last) return last
  return { node: element, offset: element.childNodes.length }
}

const applySelection = (element: HTMLElement, start: number, end = start) => {
  const startPoint = pointInElement(element, start)
  const endPoint = pointInElement(element, end)
  const range = document.createRange()
  range.setStart(startPoint.node, startPoint.offset)
  range.setEnd(endPoint.node, endPoint.offset)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

const collapseCaretAt = (element: HTMLElement, offset: number) => {
  applySelection(element, offset, offset)
}

const applyDomRange = (
  startContainer: Node,
  startOffset: number,
  endContainer: Node,
  endOffset: number,
) => {
  const range = document.createRange()
  range.setStart(startContainer, startOffset)
  range.setEnd(endContainer, endOffset)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

const focusElement = (element: HTMLElement) => {
  act(() => {
    element.focus()
  })
}

const getCaretOffset = (editable: HTMLElement) => {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (!editable.contains(range.startContainer)) return null
  const before = document.createRange()
  before.selectNodeContents(editable)
  before.setEnd(range.startContainer, range.startOffset)
  return before.toString().length
}

const inputEvents = (spy: ReturnType<typeof vi.fn>) =>
  spy.mock.calls
    .map(([event]) => event as EditorEvent)
    .filter((event) => event.type === 'input')

const documentEvents = (spy: ReturnType<typeof vi.fn>) =>
  spy.mock.calls
    .map(([event]) => event as EditorEvent)
    .filter((event) => event.type === 'document')

const runInsert = (
  handle: DocumentEditorHandle,
  text: string,
  token: string,
) => {
  let result = false
  act(() => {
    result = handle.insertText(text, { expectedToken: token })
  })
  return result
}

describe('insertText：支持富文本可编辑文字区', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.getSelection()?.removeAllRanges()
  })

  it.each([
    {
      name: '段落',
      value: '段落内容',
      initial: '段落内容',
      offset: 4,
      blockType: 'paragraph',
      path: [0],
      expected: '段落内容X',
      expectedMarkdown: '段落内容X',
      expectedDocumentText: '段落内容X',
      textBefore: '段落内容X',
      textAfter: '',
    },
    {
      name: '标题',
      value: '# 标题内容',
      initial: '标题内容',
      offset: 2,
      blockType: 'heading',
      path: [0],
      expected: '标题X内容',
      expectedMarkdown: '# 标题X内容',
      expectedDocumentText: '标题X内容',
      textBefore: '标题X',
      textAfter: '内容',
    },
    {
      name: '引用',
      value: '> 引用内容',
      initial: '引用内容',
      offset: 2,
      blockType: 'quote',
      path: [0],
      expected: '引用X内容',
      expectedMarkdown: '> 引用X内容',
      expectedDocumentText: '引用X内容',
      textBefore: '引用X',
      textAfter: '内容',
    },
    {
      name: '列表项',
      value: '- 第一项\n- 第二项',
      initial: '第二项',
      offset: 2,
      blockType: 'unordered-list',
      path: [0],
      expected: '第二X项',
      expectedMarkdown: '- 第一项\n- 第二X项',
      expectedDocumentText: '第一项\n第二X项',
      textBefore: '第二X',
      textAfter: '项',
    },
    {
      name: '表格单元格',
      value: '| 甲 | 乙 |\n| --- | --- |\n| 丙 | 丁 |',
      initial: '丙',
      offset: 1,
      blockType: 'table',
      path: [0],
      expected: '丙X',
      expectedMarkdown: '| 甲 | 乙 |\n| --- | --- |\n| 丙X | 丁 |',
      expectedDocumentText: '甲\t乙\n丙X\t丁',
      textBefore: '丙X',
      textAfter: '',
    },
  ])(
    '$name：插入后更新模型与快照，onChange 单次通知并发出 command 文档事件',
    ({
      value,
      initial,
      offset,
      blockType,
      path,
      expected,
      expectedMarkdown,
      expectedDocumentText,
      textBefore,
      textAfter,
    }) => {
      const ref = createRef<DocumentEditorHandle>()
      const onChange = vi.fn()
      const events = vi.fn()
      render(
        <DocumentEditor
          ref={ref}
          value={value}
          onChange={onChange}
          onEditorEvent={events}
        />,
      )
      const element = screen.getByText(initial)
      focusElement(element)
      collapseCaretAt(element, offset)
      const token = ref.current!.getSelectionSnapshot()!.token
      events.mockClear()

      expect(runInsert(ref.current!, 'X', token)).toBe(true)

      expect(element.textContent).toBe(expected)
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onChange).toHaveBeenLastCalledWith(expectedMarkdown)
      expect(inputEvents(events)).toHaveLength(0)
      const docs = documentEvents(events)
      expect(docs).toHaveLength(1)
      expect(docs[0]).toMatchObject({
        type: 'document',
        source: 'command',
        blockType,
        blockPath: path,
        composing: false,
      })

      const snapshot = ref.current!.getSelectionSnapshot()!
      expect(snapshot.token).not.toBe(token)
      expect(snapshot.block).toEqual({ type: blockType, path })
      expect(snapshot.selection).toMatchObject({
        start: offset + 1,
        end: offset + 1,
        collapsed: true,
        textBefore,
        selectedText: '',
        textAfter,
      })
      expect(getCaretOffset(element)).toBe(offset + 1)
      expect(ref.current!.getDocumentSnapshot().blocks[0]).toMatchObject({
        type: blockType,
        text: expectedDocumentText,
      })
    },
  )

  it('详情摘要：插入后更新摘要内容与快照，保持嵌套块不变', () => {
    const value = `<details open>
<summary>摘要文字</summary>

内层段落

</details>`
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const events = vi.fn()
    render(
      <DocumentEditor
        ref={ref}
        value={value}
        onChange={onChange}
        onEditorEvent={events}
      />,
    )
    const summary = screen.getByLabelText('详情摘要')
    focusElement(summary)
    collapseCaretAt(summary, 2)
    const token = ref.current!.getSelectionSnapshot()!.token
    events.mockClear()

    expect(runInsert(ref.current!, 'X', token)).toBe(true)

    expect(summary.textContent).toBe('摘要X文字')
    expect(screen.getByText('内层段落')).toBeInTheDocument()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith(
      `<details open>
<summary>摘要X文字</summary>

内层段落
</details>`,
    )
    expect(documentEvents(events)[0]).toMatchObject({
      type: 'document',
      source: 'command',
      blockType: 'details',
      blockPath: [0],
    })
    const snapshot = ref.current!.getSelectionSnapshot()!
    expect(snapshot.block).toEqual({ type: 'details', path: [0] })
    expect(snapshot.selection).toMatchObject({
      start: 3,
      collapsed: true,
      textBefore: '摘要X',
      textAfter: '文字',
    })
    expect(ref.current!.getDocumentSnapshot().blocks[0]).toMatchObject({
      type: 'details',
      text: '摘要X文字\n内层段落',
    })
  })

  it('详情内嵌套块：按路径更新嵌套文字，onChange 单次通知', () => {
    const value = `<details open>
<summary>摘要文字</summary>

内层段落

</details>`
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const events = vi.fn()
    render(
      <DocumentEditor
        ref={ref}
        value={value}
        onChange={onChange}
        onEditorEvent={events}
      />,
    )
    const inner = screen.getByText('内层段落')
    focusElement(inner)
    collapseCaretAt(inner, 2)
    const token = ref.current!.getSelectionSnapshot()!.token
    events.mockClear()

    expect(runInsert(ref.current!, 'X', token)).toBe(true)

    expect(inner.textContent).toBe('内层X段落')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith(
      `<details open>
<summary>摘要文字</summary>

内层X段落
</details>`,
    )
    expect(documentEvents(events)[0]).toMatchObject({
      type: 'document',
      source: 'command',
      blockType: 'paragraph',
      blockPath: [0, 0],
    })
    const snapshot = ref.current!.getSelectionSnapshot()!
    expect(snapshot.block).toEqual({ type: 'paragraph', path: [0, 0] })
    expect(snapshot.selection).toMatchObject({
      start: 3,
      collapsed: true,
      textBefore: '内层X',
      textAfter: '段落',
    })
    expect(ref.current!.getDocumentSnapshot().blocks[0]).toMatchObject({
      type: 'details',
      children: [{ type: 'paragraph', text: '内层X段落' }],
    })
  })

  it('空段落中插入正常更新模型、快照与光标', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor ref={ref} value="" onChange={onChange} />,
    )
    const paragraph = container.querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    focusElement(paragraph)
    collapseCaretAt(paragraph, 0)
    const snapshot = ref.current!.getSelectionSnapshot()!
    expect(snapshot.selection).toMatchObject({
      start: 0,
      end: 0,
      collapsed: true,
      textBefore: '',
      textAfter: '',
    })

    expect(runInsert(ref.current!, '新内容', snapshot.token)).toBe(true)

    expect(paragraph.textContent).toBe('新内容')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('新内容')
    expect(ref.current!.getSelectionSnapshot()!.selection).toMatchObject({
      start: 3,
      end: 3,
      collapsed: true,
      atBlockEnd: true,
      textBefore: '新内容',
      textAfter: '',
    })
    expect(ref.current!.getDocumentSnapshot().blocks[0]).toEqual({
      type: 'paragraph',
      path: [0],
      text: '新内容',
    })
  })

  it('任务列表项插入保留块类型与勾选状态', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    render(<DocumentEditor ref={ref} value="- [ ] 待办" onChange={onChange} />)
    const item = screen.getByText('待办')
    focusElement(item)
    collapseCaretAt(item, 2)
    const token = ref.current!.getSelectionSnapshot()!.token

    expect(runInsert(ref.current!, '事项', token)).toBe(true)

    expect(item.textContent).toBe('待办事项')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('- [ ] 待办事项')
    expect(screen.getByRole('checkbox', { name: '任务 1' })).not.toBeChecked()
    const snapshot = ref.current!.getSelectionSnapshot()!
    expect(snapshot.block).toEqual({ type: 'task-list', path: [0] })
    expect(snapshot.selection).toMatchObject({
      start: 4,
      end: 4,
      collapsed: true,
      atBlockEnd: true,
      textBefore: '待办事项',
      textAfter: '',
    })
    expect(ref.current!.getDocumentSnapshot().blocks[0]).toMatchObject({
      type: 'task-list',
      text: '待办事项',
    })
  })
})

describe('insertText：选区、格式与字面规则', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.getSelection()?.removeAllRanges()
  })

  it('替换非折叠选区，光标落在插入内容末尾', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    render(<DocumentEditor ref={ref} value="你好小明！" onChange={onChange} />)
    const paragraph = screen.getByText('你好小明！')
    focusElement(paragraph)
    applySelection(paragraph, 2, 4)
    const token = ref.current!.getSelectionSnapshot()!.token

    expect(runInsert(ref.current!, '小李', token)).toBe(true)

    expect(paragraph.textContent).toBe('你好小李！')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('你好小李！')
    expect(getCaretOffset(paragraph)).toBe(4)
    expect(ref.current!.getSelectionSnapshot()!.selection).toMatchObject({
      start: 4,
      end: 4,
      collapsed: true,
      textBefore: '你好小李',
      selectedText: '',
      textAfter: '！',
    })
  })

  it('整段粗体从元素边界选区替换：继承粗体且不残留空标签', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const events = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="甲 **乙** 丙"
        onChange={onChange}
        onEditorEvent={events}
      />,
    )
    const paragraph = container.querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    const strong = paragraph.querySelector('strong')!
    focusElement(paragraph)
    applyDomRange(strong.firstChild!, 0, paragraph, 2)
    const before = ref.current!.getSelectionSnapshot()!
    expect(before.selection).toMatchObject({
      start: 2,
      end: 3,
      selectedText: '乙',
    })
    expect(before.formats.strong).toBe(true)
    events.mockClear()

    expect(runInsert(ref.current!, 'X', before.token)).toBe(true)

    expect(paragraph.innerHTML).toBe('甲 <strong>X</strong> 丙')
    expect(paragraph.querySelector('strong')?.textContent).toBe('X')
    expect(paragraph.querySelectorAll('strong')).toHaveLength(1)
    expect(paragraph.innerHTML).not.toContain('<strong></strong>')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('甲 **X** 丙')
    expect(onChange.mock.lastCall?.[0]).not.toContain('****')
    const after = ref.current!.getSelectionSnapshot()!
    expect(after.selection).toMatchObject({
      start: 3,
      end: 3,
      collapsed: true,
      textBefore: '甲 X',
      textAfter: ' 丙',
    })
    expect(after.formats.strong).toBe(true)
  })

  it('部分粗体从元素边界选区替换：继承粗体且不丢失格式', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const events = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="甲 **乙丙** 丁"
        onChange={onChange}
        onEditorEvent={events}
      />,
    )
    const paragraph = container.querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    const strong = paragraph.querySelector('strong')!
    focusElement(paragraph)
    applyDomRange(strong.firstChild!, 1, paragraph, 2)
    const before = ref.current!.getSelectionSnapshot()!
    expect(before.selection).toMatchObject({
      start: 3,
      end: 4,
      selectedText: '丙',
    })
    expect(before.formats.strong).toBe(true)
    events.mockClear()

    expect(runInsert(ref.current!, 'X', before.token)).toBe(true)

    expect(paragraph.innerHTML).toBe('甲 <strong>乙X</strong> 丁')
    expect(paragraph.querySelector('strong')?.textContent).toBe('乙X')
    expect(paragraph.querySelectorAll('strong')).toHaveLength(1)
    expect(paragraph.innerHTML).not.toContain('<strong></strong>')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('甲 **乙X** 丁')
    expect(onChange.mock.lastCall?.[0]).not.toContain('****')
    const after = ref.current!.getSelectionSnapshot()!
    expect(after.selection).toMatchObject({
      start: 4,
      end: 4,
      collapsed: true,
      textBefore: '甲 乙X',
      textAfter: ' 丁',
    })
    expect(after.formats.strong).toBe(true)
  })

  it('起点在祖先边界、终点在内联文本内时替换继承格式', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor ref={ref} value="甲 **乙** 丙" onChange={onChange} />,
    )
    const paragraph = container.querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    const strong = paragraph.querySelector('strong')!
    focusElement(paragraph)
    applyDomRange(paragraph, 1, strong.firstChild!, 1)
    const before = ref.current!.getSelectionSnapshot()!
    expect(before.selection).toMatchObject({
      start: 2,
      end: 3,
      selectedText: '乙',
    })
    expect(before.formats.strong).toBe(true)

    expect(runInsert(ref.current!, 'X', before.token)).toBe(true)

    expect(paragraph.innerHTML).toBe('甲 <strong>X</strong> 丙')
    expect(paragraph.querySelectorAll('strong')).toHaveLength(1)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('甲 **X** 丙')
    expect(onChange.mock.lastCall?.[0]).not.toContain('****')
  })

  it('从祖先边界完整选中单个内联元素时替换继承格式', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor ref={ref} value="甲 **乙** 丙" onChange={onChange} />,
    )
    const paragraph = container.querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    focusElement(paragraph)
    applyDomRange(paragraph, 1, paragraph, 2)
    const before = ref.current!.getSelectionSnapshot()!
    expect(before.selection).toMatchObject({
      start: 2,
      end: 3,
      selectedText: '乙',
    })
    expect(before.formats.strong).toBe(true)

    expect(runInsert(ref.current!, 'X', before.token)).toBe(true)

    expect(paragraph.innerHTML).toBe('甲 <strong>X</strong> 丙')
    expect(paragraph.querySelectorAll('strong')).toHaveLength(1)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('甲 **X** 丙')
    expect(onChange.mock.lastCall?.[0]).not.toContain('****')
  })

  it('内联元素边界范围内的整段替换不残留空标签', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor ref={ref} value="甲 **乙** 丙" onChange={onChange} />,
    )
    const paragraph = container.querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    focusElement(paragraph)
    applyDomRange(paragraph, 0, paragraph, 2)
    const before = ref.current!.getSelectionSnapshot()!
    expect(before.selection).toMatchObject({
      start: 0,
      end: 3,
      selectedText: '甲 乙',
    })
    expect(before.formats.strong).toBe(false)

    expect(runInsert(ref.current!, 'X', before.token)).toBe(true)

    expect(paragraph.innerHTML).toBe('X 丙')
    expect(paragraph.querySelector('strong')).toBeNull()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('X 丙')
    expect(onChange.mock.lastCall?.[0]).not.toContain('****')
  })

  it.each([
    {
      name: '内联元素前',
      offset: 1,
      expectedHtml: '甲 X<strong>乙</strong>',
      expectedMarkdown: '甲 X**乙**',
    },
    {
      name: '内联元素后',
      offset: 2,
      expectedHtml: '甲 <strong>乙</strong>X',
      expectedMarkdown: '甲 **乙**X',
    },
  ])(
    '折叠光标位于$name的祖先边界时保持普通插入格式',
    ({ offset, expectedHtml, expectedMarkdown }) => {
      const ref = createRef<DocumentEditorHandle>()
      const onChange = vi.fn()
      const { container } = render(
        <DocumentEditor ref={ref} value="甲 **乙**" onChange={onChange} />,
      )
      const paragraph = container.querySelector<HTMLElement>(
        '[data-editor-input]',
      )!
      focusElement(paragraph)
      applyDomRange(paragraph, offset, paragraph, offset)
      const before = ref.current!.getSelectionSnapshot()!
      expect(before.selection?.collapsed).toBe(true)
      expect(before.formats.strong).toBe(false)

      expect(runInsert(ref.current!, 'X', before.token)).toBe(true)

      expect(paragraph.innerHTML).toBe(expectedHtml)
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onChange).toHaveBeenLastCalledWith(expectedMarkdown)
      expect(ref.current!.getSelectionSnapshot()!.formats.strong).toBe(false)
    },
  )

  it('跨 <br> 从行尾选到下一行时替换同时移除换行', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value={'first  \nsecond'}
        onChange={onChange}
      />,
    )
    const paragraph = container.querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    expect(paragraph.innerHTML).toBe('first<br>second')
    const firstText = paragraph.firstChild!
    const secondText = paragraph.lastChild!
    focusElement(paragraph)
    applyDomRange(firstText, 5, secondText, 2)
    const before = ref.current!.getSelectionSnapshot()!
    expect(before.selection).toMatchObject({
      start: 5,
      end: 7,
      selectedText: 'se',
    })

    expect(runInsert(ref.current!, 'X', before.token)).toBe(true)

    expect(paragraph.innerHTML).toBe('firstXcond')
    expect(paragraph.textContent).toBe('firstXcond')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('firstXcond')
  })

  it('整行跨结尾 <br> 替换时移除换行', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor ref={ref} value={'a  \nb'} onChange={onChange} />,
    )
    const paragraph = container.querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    expect(paragraph.innerHTML).toBe('a<br>b')
    focusElement(paragraph)
    applyDomRange(paragraph.firstChild!, 0, paragraph, 2)
    const before = ref.current!.getSelectionSnapshot()!
    expect(before.selection?.collapsed).toBe(false)

    expect(runInsert(ref.current!, 'X', before.token)).toBe(true)

    expect(paragraph.innerHTML).toBe('Xb')
    expect(paragraph.textContent).toBe('Xb')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('Xb')
  })

  it('嵌套粗体内跨 <br> 替换时保留粗体并移除换行', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor ref={ref} value={'**甲  \n乙**'} onChange={onChange} />,
    )
    const paragraph = container.querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    const strong = paragraph.querySelector('strong')!
    expect(strong.innerHTML).toBe('甲<br>乙')
    focusElement(paragraph)
    applyDomRange(strong.firstChild!, 1, strong.lastChild!, 1)
    const before = ref.current!.getSelectionSnapshot()!
    expect(before.formats.strong).toBe(true)

    expect(runInsert(ref.current!, 'X', before.token)).toBe(true)

    expect(strong.innerHTML).toBe('甲X')
    expect(paragraph.innerHTML).toBe('<strong>甲X</strong>')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('**甲X**')
    expect(ref.current!.getSelectionSnapshot()!.formats.strong).toBe(true)
  })

  it.each([
    {
      name: '无样式 span',
      value: '前<span><img src="x" alt="a"></span>后',
      style: null,
    },
    {
      name: '带样式 span',
      value: '前<span style="color:#dc2626"><img src="x" alt="a"></span>后',
      style: 'color:#dc2626',
    },
  ])('插入文字不清除含图片的内联元素（$name）', ({ value, style }) => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor ref={ref} value={value} onChange={onChange} />,
    )
    const paragraph = container.querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    expect(paragraph.querySelector('img')).not.toBeNull()
    focusElement(paragraph)
    collapseCaretAt(paragraph, 0)
    const before = ref.current!.getSelectionSnapshot()!

    expect(runInsert(ref.current!, 'X', before.token)).toBe(true)

    const image = paragraph.querySelector('img')
    expect(image).not.toBeNull()
    expect(image).toHaveAttribute('src', 'x')
    const span = paragraph.querySelector('span')
    expect(span).not.toBeNull()
    expect(span?.querySelector('img')).toBe(image)
    if (style) expect(span).toHaveAttribute('style', style)
    expect(paragraph.textContent).toBe('X前后')
    expect(onChange).toHaveBeenCalledTimes(1)
    const markdown = onChange.mock.lastCall?.[0] as string
    expect(markdown).not.toBe('X前后')
    expect(markdown).toContain('<span')
    if (style) expect(markdown).toContain(style)
  })

  it('真正空的 span 内联元素仍被清理', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="前<span></span>后"
        onChange={onChange}
      />,
    )
    const paragraph = container.querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    expect(paragraph.querySelector('span')).not.toBeNull()
    focusElement(paragraph)
    collapseCaretAt(paragraph, 0)
    const before = ref.current!.getSelectionSnapshot()!

    expect(runInsert(ref.current!, 'X', before.token)).toBe(true)

    expect(paragraph.querySelector('span')).toBeNull()
    expect(paragraph.innerHTML).toBe('X前后')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('X前后')
  })

  it.each([
    { name: '尾随 <br>', value: '甲 <span>乙<br></span> 丙' },
    { name: '前导 <br>', value: '甲 <span><br>乙</span> 丙' },
    {
      name: '尾随图片',
      value: '甲 <span>乙<img src="x" alt="a"></span> 丙',
    },
    {
      name: '前导图片',
      value: '甲 <span><img src="x" alt="a">乙</span> 丙',
    },
    { name: '仅 <br>', value: '甲 <span><br></span> 丙' },
    {
      name: '仅图片',
      value: '甲 <span><img src="x" alt="a"></span> 丙',
    },
  ])('完整选中带非文本子节点的内联元素替换不残留（$name）', ({ value }) => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor ref={ref} value={value} onChange={onChange} />,
    )
    const paragraph = container.querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    expect(paragraph.querySelector('span')).not.toBeNull()
    focusElement(paragraph)
    applyDomRange(paragraph, 1, paragraph, 2)
    const before = ref.current!.getSelectionSnapshot()!
    expect(before.selection).not.toBeNull()

    expect(runInsert(ref.current!, 'X', before.token)).toBe(true)

    expect(paragraph.innerHTML).toBe('甲 <span>X</span> 丙')
    expect(paragraph.querySelector('span')?.innerHTML).toBe('X')
    expect(paragraph.querySelector('br')).toBeNull()
    expect(paragraph.querySelector('img')).toBeNull()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('甲 <span>X</span> 丙')
  })

  it.each([
    { name: '尾随 <br>', value: '甲 <span>乙<br></span> 丙' },
    {
      name: '尾随图片',
      value: '甲 <span>乙<img src="x" alt="a"></span> 丙',
    },
  ])('从内联文本内选到包含尾随非文本子节点的祖先边界（$name）', ({ value }) => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor ref={ref} value={value} onChange={onChange} />,
    )
    const paragraph = container.querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    const span = paragraph.querySelector('span')!
    focusElement(paragraph)
    applyDomRange(span.firstChild!, 0, paragraph, 2)
    const before = ref.current!.getSelectionSnapshot()!
    expect(before.selection?.collapsed).toBe(false)

    expect(runInsert(ref.current!, 'X', before.token)).toBe(true)

    expect(paragraph.innerHTML).toBe('甲 <span>X</span> 丙')
    expect(paragraph.querySelector('span')?.innerHTML).toBe('X')
    expect(paragraph.querySelector('br')).toBeNull()
    expect(paragraph.querySelector('img')).toBeNull()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('甲 <span>X</span> 丙')
  })

  it.each([
    { name: '前导 <br>', value: '甲 <span><br>乙</span> 丙' },
    {
      name: '前导图片',
      value: '甲 <span><img src="x" alt="a">乙</span> 丙',
    },
  ])('从祖先边界选到内联文本内且覆盖前导非文本子节点（$name）', ({ value }) => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor ref={ref} value={value} onChange={onChange} />,
    )
    const paragraph = container.querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    const span = paragraph.querySelector('span')!
    focusElement(paragraph)
    applyDomRange(paragraph, 1, span.lastChild!, 1)
    const before = ref.current!.getSelectionSnapshot()!
    expect(before.selection?.collapsed).toBe(false)

    expect(runInsert(ref.current!, 'X', before.token)).toBe(true)

    expect(paragraph.innerHTML).toBe('甲 <span>X</span> 丙')
    expect(paragraph.querySelector('span')?.innerHTML).toBe('X')
    expect(paragraph.querySelector('br')).toBeNull()
    expect(paragraph.querySelector('img')).toBeNull()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('甲 <span>X</span> 丙')
  })

  it.each([
    {
      format: 'strong',
      selector: 'strong',
      value: '**粗体**',
      start: 1,
      text: 'X',
      expectedMarkdown: '**粗X体**',
    },
    {
      format: 'em',
      selector: 'em',
      value: '*斜体*',
      start: 1,
      text: 'X',
      expectedMarkdown: '*斜X体*',
    },
    {
      format: 'u',
      selector: 'u',
      value: '<u>下划</u>',
      start: 1,
      text: 'X',
      expectedMarkdown: '<u>下X划</u>',
    },
    {
      format: 'del',
      selector: 'del,s',
      value: '~~删除~~',
      start: 1,
      text: 'X',
      expectedMarkdown: '~~删X除~~',
    },
    {
      format: 'code',
      selector: 'code',
      value: '`代码`',
      start: 1,
      text: 'X',
      expectedMarkdown: '`代X码`',
    },
    {
      format: 'link',
      selector: 'a',
      value: '[链接](https://example.com)',
      start: 1,
      text: 'X',
      expectedMarkdown: '[链X接](https://example.com)',
    },
  ])(
    '在 $format 内插入时继承当前行内格式',
    ({ format, selector, value, start, text, expectedMarkdown }) => {
      const ref = createRef<DocumentEditorHandle>()
      const onChange = vi.fn()
      const { container } = render(
        <DocumentEditor ref={ref} value={value} onChange={onChange} />,
      )
      const element = container.querySelector<HTMLElement>(selector)!
      const original = element.textContent ?? ''
      focusElement(element)
      collapseCaretAt(element, start)
      const token = ref.current!.getSelectionSnapshot()!.token

      expect(runInsert(ref.current!, text, token)).toBe(true)

      expect(element.textContent).toBe(
        `${original.slice(0, start)}${text}${original.slice(start)}`,
      )
      expect(container.querySelector(selector)).toBe(element)
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onChange).toHaveBeenLastCalledWith(expectedMarkdown)
      const formats = ref.current!.getSelectionSnapshot()!.formats
      expect(formats).toMatchObject({
        strong: format === 'strong',
        em: format === 'em',
        u: format === 'u',
        del: format === 'del',
        code: format === 'code',
        link: format === 'link',
      })
      expect(getCaretOffset(element)).toBe(start + text.length)
    },
  )

  it('把 <、& 等作为字面文本插入，不解析 HTML 或 Markdown', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    render(<DocumentEditor ref={ref} value="ab" onChange={onChange} />)
    const paragraph = screen.getByText('ab')
    focusElement(paragraph)
    collapseCaretAt(paragraph, 1)
    const token = ref.current!.getSelectionSnapshot()!.token

    expect(runInsert(ref.current!, '<b>&"</b>', token)).toBe(true)

    expect(paragraph.querySelector('b')).toBeNull()
    expect(paragraph.textContent).toBe('a<b>&"</b>b')
    expect(ref.current!.getDocumentSnapshot().blocks[0].text).toBe(
      'a<b>&"</b>b',
    )
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(getCaretOffset(paragraph)).toBe(10)
  })

  it('换行沿用纯文本粘贴规则生成 <br>，光标位于插入内容之后', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    render(<DocumentEditor ref={ref} value="ab" onChange={onChange} />)
    const paragraph = screen.getByText('ab')
    focusElement(paragraph)
    collapseCaretAt(paragraph, 1)
    const token = ref.current!.getSelectionSnapshot()!.token

    expect(runInsert(ref.current!, '一\n二', token)).toBe(true)

    expect(paragraph.innerHTML).toContain('a一<br>二b')
    expect(paragraph.textContent).toBe('a一二b')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('a一  \n二b')
    expect(ref.current!.getSelectionSnapshot()!.selection).toMatchObject({
      start: 3,
      end: 3,
      collapsed: true,
      textBefore: 'a一二',
      textAfter: 'b',
    })
  })

  it.each(['- ', '## ', '1. ', '> '])(
    '插入 %j 不触发 Markdown 快捷转换',
    (text) => {
      const ref = createRef<DocumentEditorHandle>()
      const onChange = vi.fn()
      const { container } = render(
        <DocumentEditor ref={ref} value="正文" onChange={onChange} />,
      )
      const paragraph = screen.getByText('正文')
      focusElement(paragraph)
      collapseCaretAt(paragraph, 0)
      const token = ref.current!.getSelectionSnapshot()!.token

      expect(runInsert(ref.current!, text, token)).toBe(true)

      expect(container.querySelector('ul, ol, h1, h2, blockquote')).toBeNull()
      expect(paragraph.textContent).toBe(`${text}正文`)
      expect(ref.current!.getSelectionSnapshot()!.block).toEqual({
        type: 'paragraph',
        path: [0],
      })
      expect(onChange).toHaveBeenCalledTimes(1)
    },
  )
})

describe('insertText：独立历史步骤', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.getSelection()?.removeAllRanges()
  })

  it('连续输入后 800ms 内插入独立成步，撤销只移除插入内容，重做正常', () => {
    let now = 1000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const events = vi.fn()
    render(
      <DocumentEditor
        ref={ref}
        value="甲"
        onChange={onChange}
        onEditorEvent={events}
      />,
    )
    const paragraph = screen.getByText('甲')
    focusElement(paragraph)
    paragraph.innerHTML = '甲乙'
    collapseCaretAt(paragraph, 2)
    fireEvent.input(paragraph, { inputType: 'insertText', data: '乙' })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('甲乙')

    now += 100
    const token = ref.current!.getSelectionSnapshot()!.token
    events.mockClear()
    onChange.mockClear()
    expect(runInsert(ref.current!, 'X', token)).toBe(true)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('甲乙X')
    expect(getCaretOffset(paragraph)).toBe(3)
    let docs = documentEvents(events)
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ type: 'document', source: 'command' })
    expect(inputEvents(events)).toHaveLength(0)

    events.mockClear()
    onChange.mockClear()
    fireEvent.keyDown(paragraph, { key: 'z', ctrlKey: true })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('甲乙')
    expect(paragraph.textContent).toBe('甲乙')
    docs = documentEvents(events)
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ type: 'document', source: 'undo' })

    events.mockClear()
    onChange.mockClear()
    fireEvent.keyDown(paragraph, {
      key: 'z',
      ctrlKey: true,
      shiftKey: true,
    })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('甲乙X')
    expect(paragraph.textContent).toBe('甲乙X')
    docs = documentEvents(events)
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ type: 'document', source: 'redo' })
  })

  it('成功后旧令牌永久失效，不能重复用于再次插入', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const events = vi.fn()
    render(
      <DocumentEditor
        ref={ref}
        value="原文"
        onChange={onChange}
        onEditorEvent={events}
      />,
    )
    const paragraph = screen.getByText('原文')
    focusElement(paragraph)
    collapseCaretAt(paragraph, 1)
    const token = ref.current!.getSelectionSnapshot()!.token

    expect(runInsert(ref.current!, 'A', token)).toBe(true)
    expect(paragraph.textContent).toBe('原A文')
    expect(ref.current!.getSelectionSnapshot()!.token).not.toBe(token)

    onChange.mockClear()
    events.mockClear()
    expect(runInsert(ref.current!, 'B', token)).toBe(false)
    expect(paragraph.textContent).toBe('原A文')
    expect(onChange).not.toHaveBeenCalled()
    expect(events).not.toHaveBeenCalled()
  })
})

describe('insertText：拒绝场景无副作用', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.getSelection()?.removeAllRanges()
  })

  it('失效令牌返回 false 且不改动 DOM、模型、onChange 与事件', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const events = vi.fn()
    render(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={onChange}
        onEditorEvent={events}
      />,
    )
    const paragraph = screen.getByText('正文内容')
    focusElement(paragraph)
    collapseCaretAt(paragraph, 1)
    const staleToken = ref.current!.getSelectionSnapshot()!.token
    collapseCaretAt(paragraph, 2)
    ref.current!.getSelectionSnapshot()
    events.mockClear()

    expect(runInsert(ref.current!, 'X', staleToken)).toBe(false)

    expect(paragraph.textContent).toBe('正文内容')
    expect(ref.current!.getDocumentSnapshot().blocks[0].text).toBe('正文内容')
    expect(onChange).not.toHaveBeenCalled()
    expect(events).not.toHaveBeenCalled()
  })

  it('无有效选区时返回 false 且无副作用', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const events = vi.fn()
    render(
      <DocumentEditor
        ref={ref}
        value="正文"
        onChange={onChange}
        onEditorEvent={events}
      />,
    )
    const paragraph = screen.getByText('正文')
    focusElement(paragraph)
    collapseCaretAt(paragraph, 1)
    const token = ref.current!.getSelectionSnapshot()!.token
    window.getSelection()?.removeAllRanges()
    events.mockClear()

    expect(runInsert(ref.current!, 'X', token)).toBe(false)
    expect(paragraph.textContent).toBe('正文')
    expect(onChange).not.toHaveBeenCalled()
    expect(events).not.toHaveBeenCalled()
  })

  it('组合输入中返回 false，不改动正文', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const events = vi.fn()
    render(
      <DocumentEditor
        ref={ref}
        value="正文"
        onChange={onChange}
        onEditorEvent={events}
      />,
    )
    const paragraph = screen.getByText('正文')
    focusElement(paragraph)
    collapseCaretAt(paragraph, 1)
    fireEvent.compositionStart(paragraph)
    const token = ref.current!.getSelectionSnapshot()!.token
    events.mockClear()

    expect(runInsert(ref.current!, 'X', token)).toBe(false)
    expect(paragraph.textContent).toBe('正文')
    expect(onChange).not.toHaveBeenCalled()
    expect(events).not.toHaveBeenCalled()
    fireEvent.compositionEnd(paragraph)
  })

  it.each([
    { name: 'readOnly', props: { readOnly: true } },
    { name: 'disabled', props: { disabled: true } },
    { name: 'reading mode', props: { mode: 'read' as const } },
  ])('$name 时返回 false 且无副作用', ({ props }) => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const events = vi.fn()
    render(
      <DocumentEditor
        ref={ref}
        value="正文"
        onChange={onChange}
        onEditorEvent={events}
        {...props}
      />,
    )
    const paragraph = screen.getByText('正文')
    focusElement(paragraph)
    collapseCaretAt(paragraph, 1)
    const snapshot = ref.current!.getSelectionSnapshot()
    expect(snapshot).not.toBeNull()
    expect(snapshot!.editable).toBe(false)
    const token = snapshot!.token
    events.mockClear()

    expect(runInsert(ref.current!, 'X', token)).toBe(false)
    expect(paragraph.textContent).toBe('正文')
    expect(onChange).not.toHaveBeenCalled()
    expect(events).not.toHaveBeenCalled()
  })

  it('代码块 textarea 返回 false，保持代码原文', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const events = vi.fn()
    render(
      <DocumentEditor
        ref={ref}
        value={'```ts\nabc\n```'}
        onChange={onChange}
        onEditorEvent={events}
      />,
    )
    const textarea = screen.getByLabelText('代码内容') as HTMLTextAreaElement
    focusElement(textarea)
    textarea.setSelectionRange(1, 1)
    act(() => document.dispatchEvent(new Event('selectionchange')))
    const snapshot = ref.current!.getSelectionSnapshot()!
    expect(snapshot.block).toEqual({ type: 'code', path: [0] })
    events.mockClear()

    expect(runInsert(ref.current!, 'X', snapshot.token)).toBe(false)

    expect(textarea.value).toBe('abc')
    expect(ref.current!.getDocumentSnapshot().blocks[0].text).toBe('abc')
    expect(onChange).not.toHaveBeenCalled()
    expect(events).not.toHaveBeenCalled()
  })

  it('存在聚焦挂起外部 value 时返回 false，不应用插入', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const events = vi.fn()
    const { rerender } = render(
      <DocumentEditor
        ref={ref}
        value="旧文档"
        onChange={onChange}
        onEditorEvent={events}
      />,
    )
    const paragraph = screen.getByText('旧文档')
    focusElement(paragraph)
    collapseCaretAt(paragraph, 1)
    rerender(
      <DocumentEditor
        ref={ref}
        value="挂起的外部文档"
        onChange={onChange}
        onEditorEvent={events}
      />,
    )
    expect(screen.getByText('旧文档')).toBe(paragraph)
    const token = ref.current!.getSelectionSnapshot()!.token
    events.mockClear()

    expect(runInsert(ref.current!, 'X', token)).toBe(false)
    expect(paragraph.textContent).toBe('旧文档')
    expect(ref.current!.getDocumentSnapshot().blocks[0].text).toBe('旧文档')
    expect(onChange).not.toHaveBeenCalled()
    expect(events).not.toHaveBeenCalled()
  })

  it('空文本返回 false 且无副作用', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const events = vi.fn()
    render(
      <DocumentEditor
        ref={ref}
        value="正文"
        onChange={onChange}
        onEditorEvent={events}
      />,
    )
    const paragraph = screen.getByText('正文')
    focusElement(paragraph)
    collapseCaretAt(paragraph, 1)
    const token = ref.current!.getSelectionSnapshot()!.token
    events.mockClear()

    expect(runInsert(ref.current!, '', token)).toBe(false)
    expect(paragraph.textContent).toBe('正文')
    expect(onChange).not.toHaveBeenCalled()
    expect(events).not.toHaveBeenCalled()
  })
})

describe('insertText：多实例隔离', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.getSelection()?.removeAllRanges()
  })

  it('另一实例的选区令牌不适用，成功插入只通知当前实例', () => {
    const firstRef = createRef<DocumentEditorHandle>()
    const secondRef = createRef<DocumentEditorHandle>()
    const firstOnChange = vi.fn()
    const secondOnChange = vi.fn()
    const firstEvents = vi.fn()
    const secondEvents = vi.fn()
    render(
      <>
        <DocumentEditor
          ref={firstRef}
          value="第一个"
          onChange={firstOnChange}
          onEditorEvent={firstEvents}
        />
        <DocumentEditor
          ref={secondRef}
          value="第二个"
          onChange={secondOnChange}
          onEditorEvent={secondEvents}
        />
      </>,
    )
    const first = screen.getByText('第一个')
    const second = screen.getByText('第二个')
    focusElement(second)
    collapseCaretAt(second, 1)
    const secondToken = secondRef.current!.getSelectionSnapshot()!.token
    firstEvents.mockClear()
    secondEvents.mockClear()

    expect(runInsert(firstRef.current!, 'X', secondToken)).toBe(false)
    expect(firstOnChange).not.toHaveBeenCalled()
    expect(secondOnChange).not.toHaveBeenCalled()
    expect(second.textContent).toBe('第二个')
    expect(firstEvents).not.toHaveBeenCalled()
    expect(secondEvents).not.toHaveBeenCalled()

    focusElement(first)
    collapseCaretAt(first, 1)
    const firstToken = firstRef.current!.getSelectionSnapshot()!.token
    firstEvents.mockClear()
    secondEvents.mockClear()
    expect(runInsert(firstRef.current!, 'X', firstToken)).toBe(true)
    expect(first.textContent).toBe('第X一个')
    expect(second.textContent).toBe('第二个')
    expect(firstOnChange).toHaveBeenCalledTimes(1)
    expect(secondOnChange).not.toHaveBeenCalled()
    expect(documentEvents(firstEvents)).toHaveLength(1)
    expect(documentEvents(secondEvents)).toHaveLength(0)
    expect(
      secondRef.current!.insertText('Y', { expectedToken: firstToken }),
    ).toBe(false)
    expect(second.textContent).toBe('第二个')
  })
})