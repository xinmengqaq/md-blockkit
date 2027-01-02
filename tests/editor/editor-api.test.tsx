import { StrictMode, createRef, useLayoutEffect, useRef } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  act,
  DocumentEditor,
  fireEvent,
  render,
  screen,
} from '../helpers'
import type {
  DocumentEditorHandle,
  EditorEvent,
} from '@/editor'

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

const applySelection = (
  element: HTMLElement,
  start: number,
  end = start,
  options: { dispatch?: boolean } = {},
) => {
  const startPoint = pointInElement(element, start)
  const endPoint = pointInElement(element, end)
  const range = document.createRange()
  range.setStart(startPoint.node, startPoint.offset)
  range.setEnd(endPoint.node, endPoint.offset)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
  if (options.dispatch) {
    act(() => document.dispatchEvent(new Event('selectionchange')))
  }
}

const applyTextSelection = (
  textNode: Node,
  start: number,
  end: number,
  options: { dispatch?: boolean } = {},
) => {
  const range = document.createRange()
  range.setStart(textNode, start)
  range.setEnd(textNode, end)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
  if (options.dispatch) {
    act(() => document.dispatchEvent(new Event('selectionchange')))
  }
}

const clearSelection = (dispatch = false) => {
  window.getSelection()?.removeAllRanges()
  if (dispatch) {
    act(() => document.dispatchEvent(new Event('selectionchange')))
  }
}

const collapseCaretAt = (element: HTMLElement, offset: number) => {
  applySelection(element, offset, offset)
}

const inputEvents = (spy: ReturnType<typeof vi.fn>) =>
  spy.mock.calls
    .map(([event]) => event as EditorEvent)
    .filter((event) => event.type === 'input')

const documentEvents = (spy: ReturnType<typeof vi.fn>) =>
  spy.mock.calls
    .map(([event]) => event as EditorEvent)
    .filter((event) => event.type === 'document')

const selectionEvents = (spy: ReturnType<typeof vi.fn>) =>
  spy.mock.calls
    .map(([event]) => event as EditorEvent)
    .filter((event) => event.type === 'selection')

const mockFrames = () => {
  const frames: FrameRequestCallback[] = []
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frames.push(callback)
    return frames.length
  })
  return frames
}

type ScrollIntoViewCall = {
  element: HTMLElement
  options: boolean | ScrollIntoViewOptions | undefined
}

const installScrollIntoViewSpy = () => {
  const calls: ScrollIntoViewCall[] = []
  const original = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'scrollIntoView',
  )
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    writable: true,
    value(this: HTMLElement, options?: boolean | ScrollIntoViewOptions) {
      calls.push({ element: this, options })
    },
  })
  return {
    calls,
    restore: () => {
      if (original) {
        Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', original)
      } else {
        delete (HTMLElement.prototype as { scrollIntoView?: unknown })
          .scrollIntoView
      }
    },
  }
}

describe('编辑器反射句柄：选区快照', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    clearSelection()
  })

  it.each([
    {
      name: '段落',
      value: '段落内容',
      initial: '段落内容',
      type: 'paragraph',
    },
    {
      name: '标题',
      value: '# 标题内容',
      initial: '标题内容',
      type: 'heading',
    },
    {
      name: '引用',
      value: '> 引用内容',
      initial: '引用内容',
      type: 'quote',
    },
  ])('读取$name的块类型、路径、选区偏移和前后文本', ({
    value,
    initial,
    type,
  }) => {
    const ref = createRef<DocumentEditorHandle>()
    render(<DocumentEditor ref={ref} value={value} onChange={vi.fn()} />)
    const element = screen.getByText(initial)
    element.focus()
    applySelection(element, 1, 3, { dispatch: true })

    const snapshot = ref.current!.getSelectionSnapshot()
    expect(snapshot).not.toBeNull()
    expect(snapshot!.block).toEqual({ type, path: [0] })
    expect(snapshot!.focused).toBe(true)
    expect(snapshot!.editable).toBe(true)
    expect(snapshot!.composing).toBe(false)
    expect(snapshot!.selection).toMatchObject({
      start: 1,
      end: 3,
      collapsed: false,
      atBlockEnd: false,
      textBefore: initial.slice(0, 1),
      selectedText: initial.slice(1, 3),
      textAfter: initial.slice(3),
    })
    expect(
      snapshot!.selection!.textBefore +
        snapshot!.selection!.selectedText +
        snapshot!.selection!.textAfter,
    ).toBe(initial)
    expect(snapshot!.formats).toEqual({
      strong: false,
      em: false,
      u: false,
      del: false,
      code: false,
      link: false,
    })
  })

  it('读取列表项的块类型和路径，选区文本来自当前列表项', () => {
    const ref = createRef<DocumentEditorHandle>()
    render(
      <DocumentEditor
        ref={ref}
        value={'- 第一项\n- 第二项'}
        onChange={vi.fn()}
      />,
    )
    const item = screen.getByText('第二项')
    item.focus()
    applySelection(item, 1, 2, { dispatch: true })

    const snapshot = ref.current!.getSelectionSnapshot()
    expect(snapshot?.block).toEqual({ type: 'unordered-list', path: [0] })
    expect(snapshot?.selection).toMatchObject({
      start: 1,
      end: 2,
      collapsed: false,
      atBlockEnd: false,
      textBefore: '第',
      selectedText: '二',
      textAfter: '项',
    })
  })

  it('读取表格单元格的块类型和路径', () => {
    const ref = createRef<DocumentEditorHandle>()
    render(
      <DocumentEditor
        ref={ref}
        value={'| 甲 | 乙 |\n| --- | --- |\n| 丙 | 丁 |'}
        onChange={vi.fn()}
      />,
    )
    const cell = screen.getByText('丙')
    act(() => cell.focus())
    applySelection(cell, 0, 1, { dispatch: true })

    const snapshot = ref.current!.getSelectionSnapshot()
    expect(snapshot?.block).toEqual({ type: 'table', path: [0] })
    expect(snapshot?.selection).toMatchObject({
      start: 0,
      end: 1,
      textBefore: '',
      selectedText: '丙',
      textAfter: '',
      atBlockEnd: true,
    })
  })

  it('读取详情摘要与详情内嵌套块的路径和偏移', () => {
    const value = `<details open>
<summary>摘要文字</summary>

内层段落

</details>`
    const ref = createRef<DocumentEditorHandle>()
    const { container } = render(
      <DocumentEditor ref={ref} value={value} onChange={vi.fn()} />,
    )
    const summary = container.querySelector<HTMLElement>(
      '[data-details-summary-input]',
    )!
    summary.focus()
    applySelection(summary, 0, 2, { dispatch: true })
    expect(ref.current!.getSelectionSnapshot()).toMatchObject({
      block: { type: 'details', path: [0] },
      selection: {
        start: 0,
        end: 2,
        selectedText: '摘要',
        textBefore: '',
        textAfter: '文字',
      },
    })

    const inner = screen.getByText('内层段落')
    inner.focus()
    collapseCaretAt(inner, 2)
    expect(ref.current!.getSelectionSnapshot()).toMatchObject({
      block: { type: 'paragraph', path: [0, 0] },
      selection: {
        start: 2,
        end: 2,
        collapsed: true,
        atBlockEnd: false,
        textBefore: '内层',
        selectedText: '',
        textAfter: '段落',
      },
    })
  })

  it('支持折叠光标与块尾判断', () => {
    const ref = createRef<DocumentEditorHandle>()
    render(<DocumentEditor ref={ref} value="正文内容" onChange={vi.fn()} />)
    const paragraph = screen.getByText('正文内容')
    paragraph.focus()

    collapseCaretAt(paragraph, 2)
    let snapshot = ref.current!.getSelectionSnapshot()!
    expect(snapshot.selection).toMatchObject({
      start: 2,
      end: 2,
      collapsed: true,
      atBlockEnd: false,
      textBefore: '正文',
      selectedText: '',
      textAfter: '内容',
    })

    collapseCaretAt(paragraph, 4)
    snapshot = ref.current!.getSelectionSnapshot()!
    expect(snapshot.selection).toMatchObject({
      start: 4,
      end: 4,
      collapsed: true,
      atBlockEnd: true,
      textBefore: '正文内容',
      selectedText: '',
      textAfter: '',
    })
  })

  it('支持代码块 textarea 的选区读取', () => {
    const ref = createRef<DocumentEditorHandle>()
    render(
      <DocumentEditor
        ref={ref}
        value={'```ts\nconst a = 1\n```'}
        onChange={vi.fn()}
      />,
    )
    const textarea = screen.getByLabelText('代码内容') as HTMLTextAreaElement
    textarea.focus()
    textarea.setSelectionRange(2, 5)
    act(() => document.dispatchEvent(new Event('selectionchange')))

    let snapshot = ref.current!.getSelectionSnapshot()!
    expect(snapshot.block).toEqual({ type: 'code', path: [0] })
    expect(snapshot.focused).toBe(true)
    expect(snapshot.editable).toBe(true)
    expect(snapshot.selection).toEqual({
      start: 2,
      end: 5,
      collapsed: false,
      atBlockEnd: false,
      textBefore: 'co',
      selectedText: 'nst',
      textAfter: ' a = 1',
    })
    expect(snapshot.formats).toEqual({
      strong: false,
      em: false,
      u: false,
      del: false,
      code: false,
      link: false,
    })

    textarea.setSelectionRange(textarea.value.length, textarea.value.length)
    snapshot = ref.current!.getSelectionSnapshot()!
    expect(snapshot.selection).toMatchObject({
      collapsed: true,
      atBlockEnd: true,
      textBefore: 'const a = 1',
      selectedText: '',
      textAfter: '',
    })
  })

  it('在选区与光标处读取行内格式，并复用行内格式判断', () => {
    const ref = createRef<DocumentEditorHandle>()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value={
          '**粗体** *斜体* <u>下划</u> ~~删除~~ `代码` [链接](https://example.com)'
        }
        onChange={vi.fn()}
      />,
    )
    const cases = [
      ['strong', 'strong'],
      ['em', 'em'],
      ['u', 'u'],
      ['del', 'del,s'],
      ['code', 'code'],
      ['link', 'a'],
    ] as const
    for (const [format, selector] of cases) {
      const element = container.querySelector<HTMLElement>(selector)!
      element.focus()
      const textNode = element.firstChild!
      applyTextSelection(textNode, 0, 2, { dispatch: true })
      const selected = ref.current!.getSelectionSnapshot()!
      const expected = {
        strong: false,
        em: false,
        u: false,
        del: false,
        code: false,
        link: false,
      }
      expected[format] = true
      expect(selected.formats).toEqual(expected)

      applyTextSelection(textNode, 1, 1, { dispatch: true })
      const caret = ref.current!.getSelectionSnapshot()!
      expect(caret.selection?.collapsed).toBe(true)
      expect(caret.formats).toEqual(expected)
    }
  })

  it('无选区、选区在另一实例时返回 null，且不影响另一实例', () => {
    const firstRef = createRef<DocumentEditorHandle>()
    const secondRef = createRef<DocumentEditorHandle>()
    const firstEvents = vi.fn()
    const secondEvents = vi.fn()
    render(
      <>
        <DocumentEditor
          ref={firstRef}
          value="第一个"
          onChange={vi.fn()}
          onEditorEvent={firstEvents}
        />
        <DocumentEditor
          ref={secondRef}
          value="第二个"
          onChange={vi.fn()}
          onEditorEvent={secondEvents}
        />
      </>,
    )
    expect(firstRef.current!.getSelectionSnapshot()).toBeNull()
    expect(secondRef.current!.getSelectionSnapshot()).toBeNull()

    const second = screen.getByText('第二个')
    second.focus()
    applySelection(second, 0, 1, { dispatch: true })
    expect(firstRef.current!.getSelectionSnapshot()).toBeNull()
    expect(secondRef.current!.getSelectionSnapshot()?.block).toEqual({
      type: 'paragraph',
      path: [0],
    })
    expect(secondRef.current!.getSelectionSnapshot()?.selection?.selectedText).toBe(
      '第',
    )
    expect(
      selectionEvents(firstEvents).some(
        (event) => event.blockType !== null,
      ),
    ).toBe(false)
    expect(selectionEvents(secondEvents).length).toBeGreaterThan(0)

    clearSelection(true)
    expect(secondRef.current!.getSelectionSnapshot()).toBeNull()
  })

  it('宿主布局阶段聚焦、改选区与查询时监听已就绪且令牌不复用', () => {
    const events = vi.fn()
    const tokens: string[] = []
    const focusedStates: boolean[] = []
    let handle: DocumentEditorHandle | null = null
    const LayoutHost = () => {
      const ref = useRef<DocumentEditorHandle>(null)
      const wrapperRef = useRef<HTMLDivElement>(null)
      useLayoutEffect(() => {
        handle = ref.current
        const paragraph = wrapperRef.current!.querySelector<HTMLElement>(
          '[data-editor-input]',
        )!
        paragraph.focus()
        const text = paragraph.firstChild!
        const caret = (offset: number) => {
          const range = document.createRange()
          range.setStart(text, offset)
          range.collapse(true)
          const selection = window.getSelection()
          selection?.removeAllRanges()
          selection?.addRange(range)
        }
        caret(1)
        const first = ref.current!.getSelectionSnapshot()!
        focusedStates.push(first.focused)
        tokens.push(first.token)
        caret(2)
        tokens.push(ref.current!.getSelectionSnapshot()!.token)
      }, [])
      return (
        <div ref={wrapperRef}>
          <DocumentEditor
            ref={ref}
            value="正文内容"
            onChange={vi.fn()}
            onEditorEvent={events}
          />
        </div>
      )
    }
    const { container } = render(<LayoutHost />)
    expect(focusedStates).toEqual([true])
    expect(tokens).toHaveLength(2)
    expect(tokens[1]).not.toBe(tokens[0])
    expect(
      events.mock.calls
        .map(([event]) => event as EditorEvent)
        .filter((event) => event.type === 'focus'),
    ).toHaveLength(1)

    const snapshotAfterRender = handle!.getSelectionSnapshot()!
    expect(snapshotAfterRender.token).toBe(tokens[1])
    expect(snapshotAfterRender.focused).toBe(true)

    const paragraph = container.querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    applySelection(paragraph, 1, 1)
    const backToken = handle!.getSelectionSnapshot()!.token
    expect(backToken).not.toBe(tokens[1])
    expect(backToken).not.toBe(tokens[0])
  })

  it.each([
    ['常规', false],
    ['StrictMode', true],
  ])(
    '非规范初始 value 在%s下宿主布局阶段聚焦查询正常且 revision 保持 0',
    (_name, strict) => {
      const events = vi.fn()
      let captured: {
        snapshot: ReturnType<DocumentEditorHandle['getSelectionSnapshot']>
        paragraph: HTMLElement
        blockId: string
        revision: number
        handle: DocumentEditorHandle
      } | null = null
      const LayoutHost = () => {
        const ref = useRef<DocumentEditorHandle>(null)
        const wrapperRef = useRef<HTMLDivElement>(null)
        useLayoutEffect(() => {
          const paragraph = wrapperRef.current!.querySelector<HTMLElement>(
            '[data-editor-input]',
          )!
          paragraph.focus()
          const range = document.createRange()
          range.setStart(paragraph.firstChild!, 1)
          range.collapse(true)
          const selection = window.getSelection()
          selection?.removeAllRanges()
          selection?.addRange(range)
          const handle = ref.current!
          captured = {
            snapshot: handle.getSelectionSnapshot(),
            paragraph,
            blockId: paragraph
              .closest('[data-block-id]')!
              .getAttribute('data-block-id')!,
            revision: handle.getDocumentSnapshot().revision,
            handle,
          }
        }, [])
        return (
          <div ref={wrapperRef}>
            <DocumentEditor
              ref={ref}
              value={'旧文档\n'}
              onChange={vi.fn()}
              onEditorEvent={events}
            />
          </div>
        )
      }
      const host = <LayoutHost />
      const { container } = render(
        strict ? <StrictMode>{host}</StrictMode> : host,
      )
      expect(captured).not.toBeNull()
      expect(captured!.snapshot).not.toBeNull()
      expect(captured!.snapshot!.focused).toBe(true)
      expect(captured!.snapshot!.block).toEqual({
        type: 'paragraph',
        path: [0],
      })
      expect(captured!.revision).toBe(0)
      expect(documentEvents(events)).toHaveLength(0)
      expect(captured!.handle.getDocumentSnapshot().revision).toBe(0)

      const paragraphAfter = container.querySelector<HTMLElement>(
        '[data-editor-input]',
      )!
      expect(paragraphAfter).toBe(captured!.paragraph)
      expect(paragraphAfter.isConnected).toBe(true)
      expect(
        paragraphAfter
          .closest('[data-block-id]')!
          .getAttribute('data-block-id'),
      ).toBe(captured!.blockId)
      const snapshotAfter = captured!.handle.getSelectionSnapshot()
      expect(snapshotAfter).not.toBeNull()
      expect(snapshotAfter!.focused).toBe(true)
    },
  )
})

describe('编辑器反射句柄：令牌', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    clearSelection()
  })

  it('状态未变时重复查询令牌相同，重复 selectionchange 不误换令牌', () => {
    const ref = createRef<DocumentEditorHandle>()
    const events = vi.fn()
    render(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={vi.fn()}
        onEditorEvent={events}
      />,
    )
    const paragraph = screen.getByText('正文内容')
    paragraph.focus()
    applySelection(paragraph, 1, 1, { dispatch: true })
    const first = ref.current!.getSelectionSnapshot()!.token
    expect(ref.current!.getSelectionSnapshot()!.token).toBe(first)

    events.mockClear()
    act(() => document.dispatchEvent(new Event('selectionchange')))
    expect(ref.current!.getSelectionSnapshot()!.token).toBe(first)
    expect(selectionEvents(events)).toHaveLength(0)
  })

  it('选区、内容、焦点、组合输入、撤销重做、模式与只读禁用变化都会让旧令牌永久失效', () => {
    const ref = createRef<DocumentEditorHandle>()
    const { rerender } = render(
      <DocumentEditor ref={ref} value="正文内容" onChange={vi.fn()} />,
    )
    const paragraph = screen.getByText('正文内容')
    paragraph.focus()
    applySelection(paragraph, 1, 1)
    const initialToken = ref.current!.getSelectionSnapshot()!.token

    applySelection(paragraph, 2, 2)
    const movedToken = ref.current!.getSelectionSnapshot()!.token
    expect(movedToken).not.toBe(initialToken)
    applySelection(paragraph, 1, 1)
    const backToken = ref.current!.getSelectionSnapshot()!.token
    expect(backToken).not.toBe(initialToken)
    expect(backToken).not.toBe(movedToken)

    fireEvent.blur(paragraph, { relatedTarget: document.body })
    const blurredSnapshot = ref.current!.getSelectionSnapshot()
    expect(blurredSnapshot).not.toBeNull()
    expect(blurredSnapshot!.focused).toBe(false)
    expect(blurredSnapshot!.token).not.toBe(backToken)
    fireEvent.focus(paragraph)
    applySelection(paragraph, 1, 1)
    const refocusedToken = ref.current!.getSelectionSnapshot()!.token
    expect(refocusedToken).not.toBe(backToken)
    expect(refocusedToken).not.toBe(blurredSnapshot!.token)

    fireEvent.compositionStart(paragraph)
    const composingToken = ref.current!.getSelectionSnapshot()!.token
    expect(composingToken).not.toBe(refocusedToken)
    fireEvent.compositionEnd(paragraph)
    const composedToken = ref.current!.getSelectionSnapshot()!.token
    expect(composedToken).not.toBe(composingToken)
    expect(composedToken).not.toBe(refocusedToken)
    fireEvent.input(paragraph, { inputType: 'insertCompositionText' })

    paragraph.innerHTML = '正文内容改'
    collapseCaretAt(paragraph, 4)
    fireEvent.input(paragraph, { inputType: 'insertText', data: '改' })
    const typedToken = ref.current!.getSelectionSnapshot()!.token
    expect(typedToken).not.toBe(composedToken)

    fireEvent.keyDown(paragraph, { key: 'z', ctrlKey: true })
    collapseCaretAt(paragraph, 1)
    const undoneToken = ref.current!.getSelectionSnapshot()!.token
    expect(undoneToken).not.toBe(typedToken)
    expect(undoneToken).not.toBe(initialToken)

    fireEvent.keyDown(paragraph, { key: 'z', ctrlKey: true, shiftKey: true })
    collapseCaretAt(paragraph, 1)
    const redoneToken = ref.current!.getSelectionSnapshot()!.token
    expect(redoneToken).not.toBe(undoneToken)
    expect(redoneToken).not.toBe(initialToken)

    const selectToken = () => {
      collapseCaretAt(paragraph, 1)
      return ref.current!.getSelectionSnapshot()!.token
    }
    const beforeProps = selectToken()
    rerender(
      <DocumentEditor ref={ref} value="正文内容" onChange={vi.fn()} readOnly />,
    )
    const readOnlyToken = selectToken()
    expect(readOnlyToken).not.toBe(beforeProps)
    rerender(
      <DocumentEditor ref={ref} value="正文内容" onChange={vi.fn()} />,
    )
    const editableAgainToken = selectToken()
    expect(editableAgainToken).not.toBe(readOnlyToken)
    expect(editableAgainToken).not.toBe(beforeProps)

    rerender(
      <DocumentEditor ref={ref} value="正文内容" onChange={vi.fn()} disabled />,
    )
    const disabledToken = selectToken()
    expect(disabledToken).not.toBe(editableAgainToken)
    rerender(
      <DocumentEditor ref={ref} value="正文内容" onChange={vi.fn()} />,
    )
    const enabledToken = selectToken()
    expect(enabledToken).not.toBe(disabledToken)

    rerender(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={vi.fn()}
        mode="read"
      />,
    )
    const readModeToken = selectToken()
    expect(readModeToken).not.toBe(enabledToken)
    rerender(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={vi.fn()}
        mode="edit"
      />,
    )
    const editModeToken = selectToken()
    expect(editModeToken).not.toBe(readModeToken)
    expect(editModeToken).not.toBe(enabledToken)
  })

  it('外部待应用 value 到达时立即失效，且回到原状态也不恢复旧令牌', () => {
    const ref = createRef<DocumentEditorHandle>()
    const { rerender } = render(
      <DocumentEditor ref={ref} value="旧文档" onChange={vi.fn()} />,
    )
    const paragraph = screen.getByText('旧文档')
    paragraph.focus()
    collapseCaretAt(paragraph, 1)
    const before = ref.current!.getSelectionSnapshot()!.token

    rerender(<DocumentEditor ref={ref} value="外部新文档" onChange={vi.fn()} />)
    expect(screen.getByText('旧文档')).toBe(paragraph)
    const pending = ref.current!.getSelectionSnapshot()!.token
    expect(pending).not.toBe(before)

    rerender(<DocumentEditor ref={ref} value="旧文档" onChange={vi.fn()} />)
    const reverted = ref.current!.getSelectionSnapshot()!.token
    expect(reverted).not.toBe(before)
  })

  it('多实例令牌互不相同且状态变化互不串扰', () => {
    const firstRef = createRef<DocumentEditorHandle>()
    const secondRef = createRef<DocumentEditorHandle>()
    render(
      <>
        <DocumentEditor ref={firstRef} value="第一个" onChange={vi.fn()} />
        <DocumentEditor ref={secondRef} value="第二个" onChange={vi.fn()} />
      </>,
    )
    const first = screen.getByText('第一个')
    const second = screen.getByText('第二个')
    first.focus()
    collapseCaretAt(first, 1)
    const firstToken = firstRef.current!.getSelectionSnapshot()!.token

    second.focus()
    collapseCaretAt(second, 1)
    const secondToken = secondRef.current!.getSelectionSnapshot()!.token
    expect(secondToken).not.toBe(firstToken)

    first.focus()
    collapseCaretAt(first, 1)
    const firstAgain = firstRef.current!.getSelectionSnapshot()!.token
    expect(firstAgain).not.toBe(firstToken)
    expect(firstAgain).not.toBe(secondToken)
  })
})

describe('编辑器反射句柄：文档快照', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    clearSelection()
  })

  it('返回纯文本摘要、嵌套 children，并按 revision 缓存', () => {
    const value = `# 标题

段落含 **粗体**

- 第一项
- 第二项

| 甲 | 乙 |
| --- | --- |
| 丙 | 丁 |

<details open>
<summary>详情摘要</summary>

详情子段

</details>`
    const ref = createRef<DocumentEditorHandle>()
    render(<DocumentEditor ref={ref} value={value} onChange={vi.fn()} />)

    const snapshot = ref.current!.getDocumentSnapshot()
    expect(typeof snapshot.revision).toBe('number')
    expect(snapshot.blocks.map((block) => block.type)).toEqual([
      'heading',
      'paragraph',
      'unordered-list',
      'table',
      'details',
    ])
    expect(snapshot.blocks[0]).toEqual({
      type: 'heading',
      path: [0],
      headingLevel: 1,
      text: '标题',
    })
    expect(snapshot.blocks[1]).toEqual({
      type: 'paragraph',
      path: [1],
      text: '段落含 粗体',
    })
    expect(snapshot.blocks[2]).toEqual({
      type: 'unordered-list',
      path: [2],
      text: '第一项\n第二项',
    })
    expect(snapshot.blocks[3]).toEqual({
      type: 'table',
      path: [3],
      text: '甲\t乙\n丙\t丁',
    })
    expect(snapshot.blocks[4]).toEqual({
      type: 'details',
      path: [4],
      text: '详情摘要\n详情子段',
      children: [{ type: 'paragraph', path: [4, 0], text: '详情子段' }],
    })

    const cached = ref.current!.getDocumentSnapshot()
    expect(cached).toBe(snapshot)
    expect(cached.blocks).toBe(snapshot.blocks)
    const shortcuts = ref.current!.getShortcuts()
    expect(ref.current!.getShortcuts()).toBe(shortcuts)
    expect(shortcuts.map((item) => item.id)).toContain('editor:save')
  })

  it('快照为多层嵌套详情的子块生成连续路径', () => {
    const value = `<details open>
<summary>外层摘要</summary>

## 内层标题

<details open>
<summary>内层摘要</summary>

内层段落

</details>

</details>`
    const ref = createRef<DocumentEditorHandle>()
    render(<DocumentEditor ref={ref} value={value} onChange={vi.fn()} />)

    const snapshot = ref.current!.getDocumentSnapshot()
    expect(snapshot.blocks).toHaveLength(1)
    expect(snapshot.blocks[0]).toMatchObject({
      type: 'details',
      path: [0],
    })
    expect(snapshot.blocks[0].children).toHaveLength(2)
    expect(snapshot.blocks[0].children![0]).toMatchObject({
      type: 'heading',
      path: [0, 0],
      headingLevel: 2,
      text: '内层标题',
    })
    expect(snapshot.blocks[0].children![1]).toMatchObject({
      type: 'details',
      path: [0, 1],
    })
    expect(snapshot.blocks[0].children![1].children).toEqual([
      { type: 'paragraph', path: [0, 1, 0], text: '内层段落' },
    ])
  })

  it('内容变化后 revision 推进并返回新的快照对象', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    render(
      <DocumentEditor ref={ref} value="原文" onChange={onChange} />,
    )
    const before = ref.current!.getDocumentSnapshot()
    expect(before.blocks[0].text).toBe('原文')

    const paragraph = screen.getByText('原文')
    paragraph.focus()
    paragraph.innerHTML = '新原文'
    collapseCaretAt(paragraph, 3)
    fireEvent.input(paragraph, { inputType: 'insertText', data: '新' })

    const after = ref.current!.getDocumentSnapshot()
    expect(after).not.toBe(before)
    expect(after.revision).toBeGreaterThan(before.revision)
    expect(after.blocks[0].text).toBe('新原文')
    expect(before.blocks[0].text).toBe('原文')
  })
})

describe('编辑器反射句柄：标题定位', () => {
  let restoreScrollIntoView: (() => void) | null = null

  afterEach(() => {
    restoreScrollIntoView?.()
    restoreScrollIntoView = null
    vi.restoreAllMocks()
    clearSelection()
  })

  const mockScrollIntoView = () => {
    const mocked = installScrollIntoViewSpy()
    restoreScrollIntoView = mocked.restore
    return mocked.calls
  }

  it('有效标题按默认或指定选项滚动，支持详情内标题', () => {
    const value = `# 一级标题

段落

## 二级标题

<details open>
<summary>详情摘要</summary>

### 详情标题

详情内段落

</details>`
    const ref = createRef<DocumentEditorHandle>()
    render(<DocumentEditor ref={ref} value={value} onChange={vi.fn()} />)
    const calls = mockScrollIntoView()

    expect(ref.current!.scrollToHeading([0])).toBe(true)
    expect(calls).toEqual([
      {
        element: screen.getByText('一级标题'),
        options: { behavior: 'auto', block: 'start', inline: 'nearest' },
      },
    ])

    expect(
      ref.current!.scrollToHeading([2], {
        behavior: 'smooth',
        align: 'center',
      }),
    ).toBe(true)
    expect(calls[1]).toEqual({
      element: screen.getByText('二级标题'),
      options: { behavior: 'smooth', block: 'center', inline: 'nearest' },
    })

    expect(ref.current!.scrollToHeading([3, 0])).toBe(true)
    expect(calls[2]).toEqual({
      element: screen.getByText('详情标题'),
      options: { behavior: 'auto', block: 'start', inline: 'nearest' },
    })
  })

  it('路径无效、越界或目标不是标题时返回 false 且不滚动', () => {
    const value = `# 标题

段落

- 列表项

<details open>
<summary>详情摘要</summary>

内层段落

</details>`
    const ref = createRef<DocumentEditorHandle>()
    render(<DocumentEditor ref={ref} value={value} onChange={vi.fn()} />)
    const calls = mockScrollIntoView()

    const invalidPaths: readonly (readonly number[])[] = [
      [],
      [99],
      [-1],
      [1.5],
      [Number.NaN],
      [1],
      [2],
      [3],
      [0, 0],
      [3, 0],
    ]
    for (const path of invalidPaths) {
      expect(ref.current!.scrollToHeading(path)).toBe(false)
    }
    expect(
      ref.current!.scrollToHeading(null as unknown as readonly number[]),
    ).toBe(false)
    expect(calls).toHaveLength(0)
  })

  it('折叠详情内的标题返回 false，不改变详情展开状态', () => {
    const value = `<details>
<summary>折叠详情</summary>

## 折叠内标题

</details>`
    const ref = createRef<DocumentEditorHandle>()
    const { container } = render(
      <DocumentEditor ref={ref} value={value} onChange={vi.fn()} />,
    )
    const calls = mockScrollIntoView()

    expect(ref.current!.scrollToHeading([0, 0])).toBe(false)
    expect(calls).toHaveLength(0)
    expect(container.querySelector('details')).not.toHaveAttribute('open')
    expect(screen.queryByText('折叠内标题')).toBeNull()
  })

  it.each([
    { name: '阅读模式', mode: 'read' as const, readOnly: false, disabled: false },
    { name: '只读', mode: 'edit' as const, readOnly: true, disabled: false },
    { name: '禁用', mode: 'edit' as const, readOnly: false, disabled: true },
  ])('$name下可定位标题', ({ mode, readOnly, disabled }) => {
    const ref = createRef<DocumentEditorHandle>()
    render(
      <DocumentEditor
        ref={ref}
        value={'# 模式标题\n\n正文'}
        onChange={vi.fn()}
        mode={mode}
        readOnly={readOnly}
        disabled={disabled}
      />,
    )
    const calls = mockScrollIntoView()

    expect(ref.current!.scrollToHeading([0])).toBe(true)
    expect(calls).toHaveLength(1)
    expect(calls[0].element).toBe(screen.getByText('模式标题'))
  })

  it('滚动标题不改变正文、选区、焦点与历史', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const events = vi.fn()
    render(
      <DocumentEditor
        ref={ref}
        value={'# 标题\n\n正文'}
        onChange={onChange}
        onEditorEvent={events}
      />,
    )
    const paragraph = screen.getByText('正文')
    paragraph.focus()
    paragraph.innerHTML = '正文改'
    collapseCaretAt(paragraph, 3)
    fireEvent.input(paragraph, { inputType: 'insertText', data: '改' })
    events.mockClear()
    onChange.mockClear()
    applySelection(paragraph, 1, 2, { dispatch: true })
    events.mockClear()

    const selectionBefore = ref.current!.getSelectionSnapshot()
    const snapshotBefore = ref.current!.getDocumentSnapshot()
    const calls = mockScrollIntoView()

    expect(ref.current!.scrollToHeading([0])).toBe(true)
    expect(calls).toHaveLength(1)
    expect(onChange).not.toHaveBeenCalled()
    expect(events).not.toHaveBeenCalled()
    expect(paragraph.textContent).toBe('正文改')
    expect(document.activeElement).toBe(paragraph)
    expect(ref.current!.getSelectionSnapshot()).toEqual(selectionBefore)
    expect(ref.current!.getDocumentSnapshot()).toBe(snapshotBefore)

    fireEvent.keyDown(paragraph, { key: 'z', ctrlKey: true })
    expect(paragraph.textContent).toBe('正文')
  })

  it('多实例标题定位互不影响', () => {
    const firstRef = createRef<DocumentEditorHandle>()
    const secondRef = createRef<DocumentEditorHandle>()
    render(
      <>
        <DocumentEditor
          ref={firstRef}
          value="# 第一个标题"
          onChange={vi.fn()}
        />
        <DocumentEditor
          ref={secondRef}
          value="# 第二个标题"
          onChange={vi.fn()}
        />
      </>,
    )
    const calls = mockScrollIntoView()
    const firstHeading = screen.getByText('第一个标题')
    const secondHeading = screen.getByText('第二个标题')

    expect(firstRef.current!.scrollToHeading([0])).toBe(true)
    expect(calls).toHaveLength(1)
    expect(calls[0].element).toBe(firstHeading)

    expect(secondRef.current!.scrollToHeading([0])).toBe(true)
    expect(calls).toHaveLength(2)
    expect(calls[1].element).toBe(secondHeading)
    expect(calls[1].element).not.toBe(firstHeading)
  })
})

describe('编辑器反射句柄：轻量事件', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    clearSelection()
  })

  it('真实输入只发一次带 insertedText 的 input，不发额外 document', () => {
    const ref = createRef<DocumentEditorHandle>()
    const events = vi.fn()
    render(
      <DocumentEditor
        ref={ref}
        value="初始"
        onChange={vi.fn()}
        onEditorEvent={events}
      />,
    )
    const paragraph = screen.getByText('初始')
    paragraph.focus()
    events.mockClear()
    paragraph.innerHTML = '初始a'
    collapseCaretAt(paragraph, 3)
    fireEvent.input(paragraph, { inputType: 'insertText', data: 'a' })

    const inputs = inputEvents(events)
    expect(inputs).toHaveLength(1)
    expect(inputs[0]).toMatchObject({
      type: 'input',
      source: 'type',
      insertedText: 'a',
      revision: 1,
      focused: true,
      composing: false,
      blockType: 'paragraph',
      blockPath: [0],
      selection: { start: 3, end: 3, collapsed: true, atBlockEnd: true },
    })
    expect(documentEvents(events)).toHaveLength(0)

    events.mockClear()
    paragraph.innerHTML = '初始'
    collapseCaretAt(paragraph, 1)
    fireEvent.input(paragraph, {
      inputType: 'deleteContentBackward',
      data: null,
    })
    const deletions = inputEvents(events)
    expect(deletions).toHaveLength(1)
    expect(deletions[0]).toMatchObject({
      source: 'delete',
      revision: 2,
    })
    expect(deletions[0].insertedText).toBeUndefined()
    expect(documentEvents(events)).toHaveLength(0)
  })

  it('输入法组合期间不发真实输入，上屏只发一次带 insertedText 的 input', () => {
    const onChange = vi.fn()
    const events = vi.fn()
    render(
      <DocumentEditor value="初始" onChange={onChange} onEditorEvent={events} />,
    )
    const paragraph = screen.getByText('初始')
    paragraph.focus()
    events.mockClear()

    fireEvent.compositionStart(paragraph)
    const startEvents = events.mock.calls
      .map(([event]) => event as EditorEvent)
      .filter((event) => event.type === 'composition')
    expect(startEvents).toHaveLength(1)
    expect(startEvents[0]).toMatchObject({ composing: true, focused: true })

    paragraph.innerHTML = '初始ni'
    fireEvent.input(paragraph, { inputType: 'insertCompositionText' })
    paragraph.innerHTML = '初始泥'
    fireEvent.input(paragraph, { inputType: 'insertCompositionText' })
    expect(inputEvents(events)).toHaveLength(0)
    expect(onChange).not.toHaveBeenCalled()

    collapseCaretAt(paragraph, 3)
    fireEvent.compositionEnd(paragraph)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('初始泥')

    const allEvents = events.mock.calls.map(([event]) => event as EditorEvent)
    const composition = allEvents.filter((event) => event.type === 'composition')
    expect(composition).toHaveLength(2)
    expect(composition[1]).toMatchObject({ composing: false })
    const inputs = allEvents.filter((event) => event.type === 'input')
    expect(inputs).toHaveLength(1)
    expect(inputs[0]).toMatchObject({
      source: 'type',
      insertedText: '泥',
      revision: 1,
      composing: false,
    })

    paragraph.innerHTML = '初始泥'
    fireEvent.input(paragraph, { inputType: 'insertCompositionText' })
    expect(inputEvents(events)).toHaveLength(1)
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('选区变化只发一次 selection，重复 selectionchange 不重复通知', () => {
    const events = vi.fn()
    render(
      <DocumentEditor
        value="正文内容"
        onChange={vi.fn()}
        onEditorEvent={events}
      />,
    )
    const paragraph = screen.getByText('正文内容')
    paragraph.focus()
    events.mockClear()

    applySelection(paragraph, 0, 2, { dispatch: true })
    let selections = selectionEvents(events)
    expect(selections).toHaveLength(1)
    expect(selections[0]).toMatchObject({
      type: 'selection',
      blockType: 'paragraph',
      blockPath: [0],
      selection: { start: 0, end: 2, collapsed: false, atBlockEnd: false },
    })

    act(() => document.dispatchEvent(new Event('selectionchange')))
    expect(selectionEvents(events)).toHaveLength(1)

    applySelection(paragraph, 1, 3, { dispatch: true })
    selections = selectionEvents(events)
    expect(selections).toHaveLength(2)
    expect(selections[1].selection).toMatchObject({ start: 1, end: 3 })
  })

  it('焦点进出编辑器发 focus/blur，块之间切换不重复发', () => {
    const events = vi.fn()
    render(
      <>
        <button type="button">外部</button>
        <DocumentEditor
          value={'甲\n\n乙'}
          onChange={vi.fn()}
          onEditorEvent={events}
        />
      </>,
    )
    const [first, second] = screen.getAllByText(/^[甲乙]$/)
    events.mockClear()

    first.focus()
    expect(
      events.mock.calls
        .map(([event]) => event as EditorEvent)
        .filter((event) => event.type === 'focus'),
    ).toHaveLength(1)
    expect(
      (events.mock.calls[0][0] as EditorEvent).focused,
    ).toBe(true)

    events.mockClear()
    second.focus()
    expect(
      events.mock.calls
        .map(([event]) => event as EditorEvent)
        .filter((event) => event.type === 'focus' || event.type === 'blur'),
    ).toHaveLength(0)

    events.mockClear()
    screen.getByRole('button', { name: '外部' }).focus()
    const blurEvents = events.mock.calls
      .map(([event]) => event as EditorEvent)
      .filter((event) => event.type === 'blur')
    expect(blurEvents).toHaveLength(1)
    expect(blurEvents[0].focused).toBe(false)
  })

  it('外部 value 不一致（含聚焦挂起）发 document external', () => {
    const frames = mockFrames()
    const events = vi.fn()
    const ref = createRef<DocumentEditorHandle>()
    const { rerender } = render(
      <DocumentEditor
        ref={ref}
        value="旧文档"
        onChange={vi.fn()}
        onEditorEvent={events}
      />,
    )
    events.mockClear()
    rerender(
      <DocumentEditor
        ref={ref}
        value="全新文档"
        onChange={vi.fn()}
        onEditorEvent={events}
      />,
    )
    let docs = documentEvents(events)
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({
      type: 'document',
      source: 'external',
      revision: 1,
    })
    expect(ref.current!.getDocumentSnapshot().blocks[0].text).toBe('全新文档')

    events.mockClear()
    rerender(
      <DocumentEditor
        ref={ref}
        value="旧文档"
        onChange={vi.fn()}
        onEditorEvent={events}
      />,
    )
    expect(documentEvents(events)).toHaveLength(1)

    events.mockClear()
    rerender(
      <DocumentEditor
        ref={ref}
        value="旧文档二"
        onChange={vi.fn()}
        onEditorEvent={events}
      />,
    )
    expect(documentEvents(events)).toHaveLength(1)

    events.mockClear()
    const paragraph = screen.getByText('旧文档二')
    paragraph.focus()
    collapseCaretAt(paragraph, 1)
    rerender(
      <DocumentEditor
        ref={ref}
        value="挂起的外部文档"
        onChange={vi.fn()}
        onEditorEvent={events}
      />,
    )
    docs = documentEvents(events)
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ type: 'document', source: 'external' })
    expect(screen.getByText('旧文档二')).toBe(paragraph)

    events.mockClear()
    paragraph.blur()
    act(() => frames.splice(0).forEach((callback) => callback(0)))
    expect(screen.getByText('挂起的外部文档')).toBeInTheDocument()
    expect(documentEvents(events)).toHaveLength(0)
  })

  it('挂载非规范外部 value 不发 external，StrictMode 下也不重复', () => {
    const events = vi.fn()
    const ref = createRef<DocumentEditorHandle>()
    const { rerender } = render(
      <StrictMode>
        <DocumentEditor
          ref={ref}
          value="* 项"
          onChange={vi.fn()}
          onEditorEvent={events}
        />
      </StrictMode>,
    )
    expect(documentEvents(events)).toHaveLength(0)
    expect(ref.current!.getDocumentSnapshot().blocks[0].text).toBe('项')

    rerender(
      <StrictMode>
        <DocumentEditor
          ref={ref}
          value="* 新项"
          onChange={vi.fn()}
          onEditorEvent={events}
        />
      </StrictMode>,
    )
    const docs = documentEvents(events)
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ type: 'document', source: 'external' })
    expect(docs[0].revision).toBe(ref.current!.getDocumentSnapshot().revision)
    expect(ref.current!.getDocumentSnapshot().blocks[0].text).toBe('新项')
  })

  it('非规范外部 value 更新只发一条 external 且 revision 与快照一致', () => {
    const events = vi.fn()
    const ref = createRef<DocumentEditorHandle>()
    const { rerender } = render(
      <DocumentEditor
        ref={ref}
        value="旧文档"
        onChange={vi.fn()}
        onEditorEvent={events}
      />,
    )
    events.mockClear()
    rerender(
      <DocumentEditor
        ref={ref}
        value="新文档\n"
        onChange={vi.fn()}
        onEditorEvent={events}
      />,
    )
    const docs = documentEvents(events)
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ type: 'document', source: 'external' })
    const snapshot = ref.current!.getDocumentSnapshot()
    expect(docs[0].revision).toBe(snapshot.revision)
    expect(snapshot.blocks[0].text).toContain('新文档')
  })

  it('挂起外部值期间发生内部输入，失焦应用时仍发 document external', () => {
    const frames = mockFrames()
    const events = vi.fn()
    const ref = createRef<DocumentEditorHandle>()
    const { rerender } = render(
      <DocumentEditor
        ref={ref}
        value="旧文档"
        onChange={vi.fn()}
        onEditorEvent={events}
      />,
    )
    const paragraph = screen.getByText('旧文档')
    paragraph.focus()
    collapseCaretAt(paragraph, 1)
    events.mockClear()

    rerender(
      <DocumentEditor
        ref={ref}
        value="挂起的外部文档"
        onChange={vi.fn()}
        onEditorEvent={events}
      />,
    )
    expect(documentEvents(events)).toHaveLength(1)

    paragraph.innerHTML = '旧文档改'
    collapseCaretAt(paragraph, 4)
    fireEvent.input(paragraph, { inputType: 'insertText', data: '改' })
    expect(inputEvents(events)).toHaveLength(1)
    expect(documentEvents(events)).toHaveLength(1)

    events.mockClear()
    paragraph.blur()
    act(() => frames.splice(0).forEach((callback) => callback(0)))
    expect(screen.getByText('挂起的外部文档')).toBeInTheDocument()
    const docs = documentEvents(events)
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ type: 'document', source: 'external' })
    const snapshot = ref.current!.getDocumentSnapshot()
    expect(docs[0].revision).toBe(snapshot.revision)
    expect(snapshot.blocks[0].text).toBe('挂起的外部文档')
  })

  it('代码区原生撤销重做标记为 undo/redo 且 revision 与快照一致', () => {
    const events = vi.fn()
    const ref = createRef<DocumentEditorHandle>()
    render(
      <DocumentEditor
        ref={ref}
        value={'```ts\nabc\n```'}
        onChange={vi.fn()}
        onEditorEvent={events}
      />,
    )
    const textarea = screen.getByLabelText('代码内容') as HTMLTextAreaElement
    textarea.focus()
    fireEvent.change(textarea, { target: { value: 'abcd' } })
    expect(ref.current!.getDocumentSnapshot().blocks[0].text).toBe('abcd')
    events.mockClear()

    fireEvent.keyDown(textarea, { key: 'z', ctrlKey: true, keyCode: 90 })
    expect(textarea.value).toBe('abc')
    let docs = documentEvents(events)
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ type: 'document', source: 'undo' })
    expect(docs[0].revision).toBe(ref.current!.getDocumentSnapshot().revision)
    expect(ref.current!.getDocumentSnapshot().blocks[0].text).toBe('abc')

    events.mockClear()
    fireEvent.keyDown(textarea, {
      key: 'z',
      ctrlKey: true,
      shiftKey: true,
      keyCode: 90,
    })
    expect(textarea.value).toBe('abcd')
    docs = documentEvents(events)
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ type: 'document', source: 'redo' })
    expect(docs[0].revision).toBe(ref.current!.getDocumentSnapshot().revision)
    expect(ref.current!.getDocumentSnapshot().blocks[0].text).toBe('abcd')
  })

  it('段落原生 historyUndo/historyRedo 输入事件标记为 undo/redo', () => {
    const events = vi.fn()
    const ref = createRef<DocumentEditorHandle>()
    render(
      <DocumentEditor
        ref={ref}
        value="正文"
        onChange={vi.fn()}
        onEditorEvent={events}
      />,
    )
    const paragraph = screen.getByText('正文')
    paragraph.focus()
    events.mockClear()

    paragraph.innerHTML = '正文改'
    fireEvent.input(paragraph, { inputType: 'historyUndo' })
    let docs = documentEvents(events)
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ type: 'document', source: 'undo' })
    expect(docs[0].revision).toBe(ref.current!.getDocumentSnapshot().revision)
    expect(ref.current!.getDocumentSnapshot().blocks[0].text).toBe('正文改')

    events.mockClear()
    paragraph.innerHTML = '正文再改'
    fireEvent.input(paragraph, { inputType: 'historyRedo' })
    docs = documentEvents(events)
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ type: 'document', source: 'redo' })
    expect(docs[0].revision).toBe(ref.current!.getDocumentSnapshot().revision)
    expect(ref.current!.getDocumentSnapshot().blocks[0].text).toBe('正文再改')
  })

  it('代码区原生 historyUndo/historyRedo 输入事件标记为 undo/redo', () => {
    const events = vi.fn()
    const ref = createRef<DocumentEditorHandle>()
    render(
      <DocumentEditor
        ref={ref}
        value={'```ts\nabc\n```'}
        onChange={vi.fn()}
        onEditorEvent={events}
      />,
    )
    const textarea = screen.getByLabelText('代码内容') as HTMLTextAreaElement
    textarea.focus()
    events.mockClear()

    fireEvent.input(textarea, {
      target: { value: 'abcd' },
      inputType: 'historyUndo',
    })
    expect(ref.current!.getDocumentSnapshot().blocks[0].text).toBe('abcd')
    let docs = documentEvents(events)
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ type: 'document', source: 'undo' })
    expect(docs[0].revision).toBe(ref.current!.getDocumentSnapshot().revision)

    events.mockClear()
    fireEvent.input(textarea, {
      target: { value: 'abcde' },
      inputType: 'historyRedo',
    })
    expect(ref.current!.getDocumentSnapshot().blocks[0].text).toBe('abcde')
    docs = documentEvents(events)
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ type: 'document', source: 'redo' })
    expect(docs[0].revision).toBe(ref.current!.getDocumentSnapshot().revision)
  })

  it('代码区组合期间 Ctrl+Z 不标记 undo 且上屏仍发 input', () => {
    const onChange = vi.fn()
    const events = vi.fn()
    render(
      <DocumentEditor
        value={'```ts\nabc\n```'}
        onChange={onChange}
        onEditorEvent={events}
      />,
    )
    const textarea = screen.getByLabelText('代码内容') as HTMLTextAreaElement
    textarea.focus()
    events.mockClear()

    fireEvent.compositionStart(textarea)
    textarea.value = 'abcd'
    fireEvent.keyDown(textarea, { key: 'z', ctrlKey: true, keyCode: 90 })
    fireEvent.compositionEnd(textarea)

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('```ts\nabcd\n```')
    expect(inputEvents(events)).toHaveLength(1)
    expect(inputEvents(events)[0]).toMatchObject({
      type: 'input',
      source: 'type',
      insertedText: 'd',
    })
    expect(
      documentEvents(events).filter((event) => event.source === 'undo'),
    ).toHaveLength(0)
  })

  it('撤销、重做和结构命令通过 source 区分 document 事件', () => {
    const events = vi.fn()
    render(
      <DocumentEditor
        value="前半后半"
        onChange={vi.fn()}
        onEditorEvent={events}
      />,
    )
    const paragraph = screen.getByText('前半后半')
    paragraph.focus()
    collapseCaretAt(paragraph, 2)
    events.mockClear()

    fireEvent.keyDown(paragraph, { key: 'Enter' })
    let docs = documentEvents(events)
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ type: 'document', source: 'command' })

    events.mockClear()
    fireEvent.keyDown(paragraph, { key: 'z', ctrlKey: true })
    docs = documentEvents(events)
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ type: 'document', source: 'undo' })

    events.mockClear()
    fireEvent.keyDown(paragraph, { key: 'z', ctrlKey: true, shiftKey: true })
    docs = documentEvents(events)
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ type: 'document', source: 'redo' })
  })

  it('多实例事件只通知本实例', () => {
    const firstEvents = vi.fn()
    const secondEvents = vi.fn()
    render(
      <>
        <DocumentEditor
          value="甲"
          onChange={vi.fn()}
          onEditorEvent={firstEvents}
        />
        <DocumentEditor
          value="乙"
          onChange={vi.fn()}
          onEditorEvent={secondEvents}
        />
      </>,
    )
    const second = screen.getByText('乙')
    second.focus()
    applySelection(second, 0, 1, { dispatch: true })
    second.innerHTML = '乙a'
    collapseCaretAt(second, 2)
    fireEvent.input(second, { inputType: 'insertText', data: 'a' })

    expect(inputEvents(secondEvents)).toHaveLength(1)
    expect(inputEvents(firstEvents)).toHaveLength(0)
    expect(selectionEvents(firstEvents)).toHaveLength(0)
    expect(
      firstEvents.mock.calls
        .map(([event]) => event as EditorEvent)
        .filter((event) => event.type === 'focus'),
    ).toHaveLength(0)
  })
})