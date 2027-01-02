import { readFileSync } from 'node:fs'
import { StrictMode, createRef, type RefObject } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { act, DocumentEditor, fireEvent, render, screen } from '../helpers'
import type { DocumentEditorHandle, EditorEvent } from '@/editor'

import { preloadEditorFeatures } from '@/loader'

beforeAll(async () => {
  await preloadEditorFeatures(['code-block', 'table-block'])
})


const rect = (left: number, top: number, width: number, height: number) =>
  ({
    bottom: top + height,
    height,
    left,
    right: left + width,
    toJSON: () => ({}),
    top,
    width,
    x: left,
    y: top,
  }) as DOMRect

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

const collapseCaretAt = (element: HTMLElement, offset: number) => {
  applySelection(element, offset, offset)
}

const fireSelectionChange = () => {
  act(() => document.dispatchEvent(new Event('selectionchange')))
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

const setDomCaret = (element: HTMLElement, offset: number) => {
  applyDomRange(element, offset, element, offset)
}

const selectionEvents = (spy: ReturnType<typeof vi.fn>) =>
  spy.mock.calls
    .map(([event]) => event as EditorEvent)
    .filter((event) => event.type === 'selection')

const focusAt = (element: HTMLElement, offset: number) => {
  act(() => {
    element.focus()
  })
  collapseCaretAt(element, offset)
}

const tokenOf = (ref: RefObject<DocumentEditorHandle | null>) =>
  ref.current!.getSelectionSnapshot()!.token

const showDecoration = (
  handle: DocumentEditorHandle,
  token: string,
  text = '建议文本',
  className?: string,
) => {
  let status: ReturnType<DocumentEditorHandle['setCaretDecoration']> =
    'invalid'
  act(() => {
    status = handle.setCaretDecoration({ token, text, className })
  })
  return status
}

const clearDecoration = (handle: DocumentEditorHandle) => {
  act(() => {
    handle.clearCaretDecoration()
  })
}

const rootOf = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('.block-editor')!

const layerOf = (root: HTMLElement) =>
  root.querySelector<HTMLElement>('.block-editor__caret-decoration')

type Geometry = {
  editor: DOMRect
  editable: DOMRect
  parent: DOMRect
  scroll?: DOMRect
  caret: DOMRect
  textWidth: (text: string) => number
}

const defaultGeometry = (): Geometry => ({
  caret: rect(100, 34, 0, 28),
  editable: rect(20, 30, 500, 28),
  editor: rect(0, 0, 600, 400),
  parent: rect(20, 30, 500, 28),
  textWidth: (text) => text.length * 10,
})

const originalRangeRect = Object.getOwnPropertyDescriptor(
  Range.prototype,
  'getBoundingClientRect',
)
const originalRangeRects = Object.getOwnPropertyDescriptor(
  Range.prototype,
  'getClientRects',
)

const installRangeGeometry = (caret: () => DOMRect) => {
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
    configurable: true,
    value: caret,
  })
  if (!originalRangeRects) {
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value: () => [],
    })
  }
}

const installGeometry = (geometry: Geometry = defaultGeometry()) => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: HTMLElement) {
      if (this.classList.contains('block-editor__caret-decoration')) {
        return rect(0, 0, geometry.textWidth(this.textContent ?? ''), 20)
      }
      if (this.classList.contains('block-editor')) return geometry.editor
      if (this.classList.contains('block-editor__table-scroll')) {
        return geometry.scroll ?? rect(0, 0, 0, 0)
      }
      if (
        this.matches('[data-editor-input], [data-details-summary-input]')
      ) {
        return geometry.editable
      }
      if (this.classList.contains('block-editor__block-content')) {
        return geometry.parent
      }
      return rect(0, 0, 0, 0)
    },
  )
  installRangeGeometry(() => geometry.caret)
  return geometry
}

const originalFontsDescriptor = Object.getOwnPropertyDescriptor(
  document,
  'fonts',
)
const originalVisibilityState = Object.getOwnPropertyDescriptor(
  document,
  'visibilityState',
)
const originalHidden = Object.getOwnPropertyDescriptor(document, 'hidden')

const stubFonts = (fonts: EventTarget & { ready: Promise<void> }) => {
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: fonts,
  })
}

const setDocumentHidden = (hidden: boolean) => {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: hidden ? 'hidden' : 'visible',
  })
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    value: hidden,
  })
}

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = []
  observed: Element[] = []
  disconnected = false
  private callback: ResizeObserverCallback

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback
    FakeResizeObserver.instances.push(this)
  }

  observe(target: Element) {
    this.observed.push(target)
  }

  unobserve() {}

  disconnect() {
    this.disconnected = true
  }

  trigger() {
    this.callback([], this as unknown as ResizeObserver)
  }
}

const inputEvents = (spy: ReturnType<typeof vi.fn>) =>
  spy.mock.calls
    .map(([event]) => event as EditorEvent)
    .filter((event) => event.type === 'input')

const renderTableEditor = () => {
  const geometry = defaultGeometry()
  geometry.editor = rect(0, 0, 600, 400)
  geometry.editable = rect(20, 30, 680, 28)
  geometry.parent = rect(20, 30, 680, 28)
  geometry.scroll = rect(20, 30, 520, 40)
  geometry.caret = rect(420, 34, 0, 28)
  installGeometry(geometry)
  const ref = createRef<DocumentEditorHandle>()
  const onChange = vi.fn()
  const onEnd = vi.fn()
  const { container } = render(
    <DocumentEditor
      ref={ref}
      value={'| 甲 | 乙 |\n| --- | --- |\n| 丙 | 丁 |'}
      onChange={onChange}
      onCaretDecorationEnd={onEnd}
    />,
  )
  const scroll = container.querySelector<HTMLElement>(
    '.block-editor__table-scroll',
  )!
  scroll.style.overflowX = 'auto'
  const cell = screen.getByText('丙')
  focusAt(cell, 0)
  return { cell, container, geometry, onChange, onEnd, ref, scroll }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.getSelection()?.removeAllRanges()
  if (originalFontsDescriptor) {
    Object.defineProperty(document, 'fonts', originalFontsDescriptor)
  } else {
    Reflect.deleteProperty(document, 'fonts')
  }
  if (originalVisibilityState) {
    Object.defineProperty(
      document,
      'visibilityState',
      originalVisibilityState,
    )
  } else {
    Reflect.deleteProperty(document, 'visibilityState')
  }
  if (originalHidden) {
    Object.defineProperty(document, 'hidden', originalHidden)
  } else {
    Reflect.deleteProperty(document, 'hidden')
  }
  if (originalRangeRect) {
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', originalRangeRect)
  } else {
    Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect')
  }
  if (originalRangeRects) {
    Object.defineProperty(Range.prototype, 'getClientRects', originalRangeRects)
  } else {
    Reflect.deleteProperty(Range.prototype, 'getClientRects')
  }
})

describe('光标装饰：显示、内容与样式', () => {
  it('有效折叠选区显示在编辑器根内，只渲染纯文本和类名，不改模型与事件', () => {
    const geometry = installGeometry()
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const events = vi.fn()
    const onEnd = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={onChange}
        onEditorEvent={events}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 2)
    const token = tokenOf(ref)
    const beforeSnapshot = ref.current!.getSelectionSnapshot()!
    events.mockClear()

    const text = '<b>**建议**</b>'
    expect(showDecoration(ref.current!, token, text, 'host-hint')).toBe('shown')

    const root = rootOf(container)
    const layer = layerOf(root)
    expect(layer).not.toBeNull()
    expect(layer!.parentElement).toBe(root)
    expect(layer!.getAttribute('aria-hidden')).toBe('true')
    expect(layer!.className).toBe(
      'block-editor__caret-decoration host-hint',
    )
    expect(layer!.textContent).toBe(text)
    expect(layer!.children).toHaveLength(0)
    expect(layer!.closest('[contenteditable], [data-editor-input]')).toBeNull()
    expect(layer!.closest('.block-editor__document')).toBeNull()
    expect(layer!.style.left).toBe(
      `${geometry.caret.right - geometry.editor.left}px`,
    )
    expect(layer!.style.top).toBe(
      `${geometry.caret.top - geometry.editor.top}px`,
    )
    expect(layer!.style.lineHeight).toBe(`${geometry.caret.height}px`)

    expect(onChange).not.toHaveBeenCalled()
    expect(events).not.toHaveBeenCalled()
    expect(onEnd).not.toHaveBeenCalled()
    expect(paragraph.innerHTML).toBe('正文内容')
    const snapshotAfter = ref.current!.getSelectionSnapshot()!
    expect(snapshotAfter.token).toBe(token)
    expect(snapshotAfter.selection).toEqual(beforeSnapshot.selection)
    expect(ref.current!.getDocumentSnapshot().blocks[0]).toEqual({
      text: '正文内容',
      type: 'paragraph',
      path: [0],
    })
  })

  it('再次调用替换当前装饰；同步 invalid/no-space 清除旧装饰且不回调', () => {
    const geometry = installGeometry()
    const ref = createRef<DocumentEditorHandle>()
    const onEnd = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={vi.fn()}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 2)
    const token = tokenOf(ref)
    const root = rootOf(container)

    expect(showDecoration(ref.current!, token, 'A', 'one')).toBe('shown')
    expect(showDecoration(ref.current!, token, 'BB', 'two')).toBe('shown')
    const replaced = layerOf(root)
    expect(root.querySelectorAll('.block-editor__caret-decoration')).toHaveLength(1)
    expect(replaced!.textContent).toBe('BB')
    expect(replaced!.className).toBe('block-editor__caret-decoration two')
    expect(onEnd).not.toHaveBeenCalled()
    expect(tokenOf(ref)).toBe(token)

    geometry.caret = rect(500, 34, 0, 28)
    expect(showDecoration(ref.current!, token, 'BBBB')).toBe('no-space')
    expect(layerOf(root)).toBeNull()
    expect(onEnd).not.toHaveBeenCalled()
    expect(tokenOf(ref)).toBe(token)

    expect(showDecoration(ref.current!, token, 'BB')).toBe('shown')
    expect(layerOf(root)?.textContent).toBe('BB')
    expect(showDecoration(ref.current!, 'stale-token', 'CC')).toBe('invalid')
    expect(layerOf(root)).toBeNull()
    expect(onEnd).not.toHaveBeenCalled()
    expect(tokenOf(ref)).toBe(token)
  })

  it('空间不足返回 no-space 且不显示，刚好放得下时显示', () => {
    const geometry = installGeometry()
    geometry.caret = rect(505, 34, 0, 28)
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const events = vi.fn()
    const onEnd = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={onChange}
        onEditorEvent={events}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 2)
    const token = tokenOf(ref)
    events.mockClear()

    expect(showDecoration(ref.current!, token, '建议文本')).toBe('no-space')
    expect(layerOf(rootOf(container))).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
    expect(events).not.toHaveBeenCalled()
    expect(onEnd).not.toHaveBeenCalled()
    expect(tokenOf(ref)).toBe(token)

    geometry.caret = rect(480, 34, 0, 28)
    expect(showDecoration(ref.current!, token, '建议文本')).toBe('shown')
    expect(layerOf(rootOf(container))?.textContent).toBe('建议文本')
  })

  it('多行文本按单行渲染，样式限定在编辑器作用域且不参与文档流', () => {
    const ref = createRef<DocumentEditorHandle>()
    const { container } = render(
      <DocumentEditor ref={ref} value="正文内容" onChange={vi.fn()} />,
    )
    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 2)
    const token = tokenOf(ref)

    expect(showDecoration(ref.current!, token, '第一行\n第二行')).toBe('shown')
    const layer = layerOf(rootOf(container))!
    expect(layer.textContent).toBe('第一行\n第二行')
    expect(layer.style.width).toBe('')
    expect(layer.style.position).toBe('')

    const css = readFileSync('src/editor/styles/layout.css', 'utf8')
    const rule = css.match(/\.block-editor__caret-decoration\s*\{[^}]*\}/)
    expect(rule).not.toBeNull()
    expect(rule![0]).toContain('position: absolute')
    expect(rule![0]).toContain('white-space: nowrap')
    expect(rule![0]).toContain('pointer-events: none')
    expect(rule![0]).toContain('user-select: none')
    expect(rule![0]).toContain('var(--mbk-color-text-subtle)')
    expect(rule![0]).toContain('--mbk-caret-decoration-color')
  })

  it.each([
    { initial: '段落内容', name: '段落', offset: 2, value: '段落内容' },
    { initial: '标题内容', name: '标题', offset: 2, value: '# 标题内容' },
    { initial: '引用内容', name: '引用', offset: 2, value: '> 引用内容' },
    {
      initial: '第二项',
      name: '列表项',
      offset: 2,
      value: '- 第一项\n- 第二项',
    },
    { initial: '待办', name: '任务列表项', offset: 1, value: '- [ ] 待办' },
    { initial: '丙', name: '表格单元格', offset: 0, value: '| 甲 | 乙 |\n| --- | --- |\n| 丙 | 丁 |' },
    {
      initial: '摘要文字',
      name: '详情摘要',
      offset: 2,
      value: `<details open>
<summary>摘要文字</summary>

内层段落

</details>`,
    },
    {
      initial: '内层段落',
      name: '详情嵌套块',
      offset: 2,
      value: `<details open>
<summary>摘要文字</summary>

内层段落

</details>`,
    },
  ])('支持富文本可编辑文字区：$name', ({ value, initial, offset }) => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const onEnd = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value={value}
        onChange={onChange}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const element = screen.getByText(initial)
    focusAt(element, offset)
    const token = tokenOf(ref)

    expect(showDecoration(ref.current!, token, '提示')).toBe('shown')
    expect(layerOf(rootOf(container))?.textContent).toBe('提示')
    expect(onChange).not.toHaveBeenCalled()
    expect(onEnd).not.toHaveBeenCalled()
  })
})

describe('光标装饰：无效请求', () => {
  it('旧令牌或非折叠选区返回 invalid 且无浮层、无回调、不改正文', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const onEnd = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={onChange}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 1)
    const staleToken = tokenOf(ref)
    collapseCaretAt(paragraph, 2)
    expect(showDecoration(ref.current!, staleToken, '提示')).toBe('invalid')
    expect(layerOf(rootOf(container))).toBeNull()
    expect(onEnd).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
    expect(paragraph.textContent).toBe('正文内容')

    const current = tokenOf(ref)
    applySelection(paragraph, 0, 2)
    expect(showDecoration(ref.current!, current, '提示')).toBe('invalid')
    expect(layerOf(rootOf(container))).toBeNull()
    expect(onEnd).not.toHaveBeenCalled()
    expect(ref.current!.getDocumentSnapshot().blocks[0].text).toBe('正文内容')
  })

  it('组合输入中返回 invalid，结束后可用新令牌显示', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onEnd = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={vi.fn()}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 2)
    const token = tokenOf(ref)

    fireEvent.compositionStart(paragraph)
    expect(showDecoration(ref.current!, token, '提示')).toBe('invalid')
    expect(layerOf(rootOf(container))).toBeNull()
    expect(onEnd).not.toHaveBeenCalled()

    fireEvent.compositionEnd(paragraph)
    const composedToken = tokenOf(ref)
    expect(composedToken).not.toBe(token)
    expect(showDecoration(ref.current!, composedToken, '提示')).toBe('shown')
    expect(layerOf(rootOf(container))?.textContent).toBe('提示')
  })

  it.each([
    { name: '只读', props: { readOnly: true } },
    { name: '禁用', props: { disabled: true } },
    { name: '阅读模式', props: { mode: 'read' as const } },
  ])('$name 时返回 invalid 且无副作用', ({ props }) => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const onEnd = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={onChange}
        onCaretDecorationEnd={onEnd}
        {...props}
      />,
    )
    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 2)
    const token = ref.current!.getSelectionSnapshot()?.token ?? 'token'

    expect(showDecoration(ref.current!, token, '提示')).toBe('invalid')
    expect(layerOf(rootOf(container))).toBeNull()
    expect(onEnd).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
    expect(paragraph.textContent).toBe('正文内容')
  })

  it('聚焦时存在挂起外部 value 返回 invalid 且不应用替换', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onEnd = vi.fn()
    const { rerender } = render(
      <DocumentEditor
        ref={ref}
        value="旧文档"
        onChange={vi.fn()}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const paragraph = screen.getByText('旧文档')
    focusAt(paragraph, 1)
    const token = tokenOf(ref)
    rerender(
      <DocumentEditor
        ref={ref}
        value="挂起的外部文档"
        onChange={vi.fn()}
        onCaretDecorationEnd={onEnd}
      />,
    )
    expect(screen.getByText('旧文档')).toBe(paragraph)

    expect(showDecoration(ref.current!, token, '提示')).toBe('invalid')
    expect(layerOf(rootOf(document.body))).toBeNull()
    expect(onEnd).not.toHaveBeenCalled()
    expect(paragraph.textContent).toBe('旧文档')
  })

  it('代码块 textarea 无可定位 Range，返回 invalid', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const onEnd = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value={'```ts\nabc\n```'}
        onChange={onChange}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const textarea = screen.getByLabelText('代码内容') as HTMLTextAreaElement
    textarea.focus()
    textarea.setSelectionRange(1, 1)
    act(() => document.dispatchEvent(new Event('selectionchange')))
    const token = ref.current!.getSelectionSnapshot()!.token

    expect(showDecoration(ref.current!, token, '提示')).toBe('invalid')
    expect(layerOf(rootOf(container))).toBeNull()
    expect(onEnd).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
    expect(textarea.value).toBe('abc')
  })

  it('空文本与无选区时返回 invalid', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onEnd = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="正文"
        onChange={vi.fn()}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const paragraph = screen.getByText('正文')
    focusAt(paragraph, 1)
    const token = tokenOf(ref)

    expect(showDecoration(ref.current!, token, '')).toBe('invalid')
    window.getSelection()?.removeAllRanges()
    expect(showDecoration(ref.current!, token, '提示')).toBe('invalid')
    expect(layerOf(rootOf(container))).toBeNull()
    expect(onEnd).not.toHaveBeenCalled()
  })

  it.each([
    {
      name: '只选中 <br>',
      value: 'a  \nb',
      select: (paragraph: HTMLElement) =>
        applyDomRange(paragraph.firstChild!, 1, paragraph.lastChild!, 0),
    },
    {
      name: '整选空内联',
      value: '前<span></span>后',
      select: (paragraph: HTMLElement) =>
        applyDomRange(paragraph, 1, paragraph, 2),
    },
    {
      name: '只选中 <img>',
      value: '前<img src="x" alt="a">后',
      select: (paragraph: HTMLElement) =>
        applyDomRange(paragraph, 1, paragraph, 2),
    },
  ])('$name 的 DOM 非折叠选区不能被当作折叠光标，返回 invalid', ({
    value,
    select,
  }) => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const onEnd = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value={value}
        onChange={onChange}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const paragraph = container.querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    act(() => paragraph.focus())
    select(paragraph)
    const snapshot = ref.current!.getSelectionSnapshot()!
    expect(snapshot.selection).toMatchObject({
      start: 1,
      end: 1,
      collapsed: false,
    })

    expect(showDecoration(ref.current!, snapshot.token, '提示')).toBe(
      'invalid',
    )
    expect(layerOf(rootOf(container))).toBeNull()
    expect(onEnd).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('光标装饰：显示后失效与自动隐藏', () => {
  it('输入后隐藏、通知 invalid 一次，旧令牌失效且不重复回调', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const events = vi.fn()
    const onEnd = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={onChange}
        onEditorEvent={events}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 2)
    const token = tokenOf(ref)
    expect(showDecoration(ref.current!, token, '提示')).toBe('shown')
    expect(layerOf(rootOf(container))).not.toBeNull()
    events.mockClear()

    paragraph.innerHTML = '正文X内容'
    collapseCaretAt(paragraph, 3)
    fireEvent.input(paragraph, { inputType: 'insertText', data: 'X' })

    expect(layerOf(rootOf(container))).toBeNull()
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenLastCalledWith('invalid')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(inputEvents(events)).toHaveLength(1)
    const nextToken = tokenOf(ref)
    expect(nextToken).not.toBe(token)
    expect(showDecoration(ref.current!, token, '提示')).toBe('invalid')
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(layerOf(rootOf(container))).toBeNull()

    fireSelectionChange()
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('选区移动后隐藏并通知 invalid 一次，新令牌可再次显示', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const onEnd = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={onChange}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 2)
    const token = tokenOf(ref)
    expect(showDecoration(ref.current!, token, '提示')).toBe('shown')

    applySelection(paragraph, 1, 1)
    fireSelectionChange()

    expect(layerOf(rootOf(container))).toBeNull()
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenLastCalledWith('invalid')
    expect(onChange).not.toHaveBeenCalled()
    const nextToken = tokenOf(ref)
    expect(nextToken).not.toBe(token)
    fireSelectionChange()
    expect(onEnd).toHaveBeenCalledTimes(1)

    expect(showDecoration(ref.current!, nextToken, '新提示')).toBe('shown')
    expect(layerOf(rootOf(container))?.textContent).toBe('新提示')
  })

  it.each([
    {
      before: 'a',
      after: 'b',
      name: '跨 <br>',
      value: 'a  \nb',
    },
    {
      before: '前',
      after: '后',
      name: '跨 <img>',
      value: '前<img src="x" alt="a">后',
    },
    {
      before: '前',
      after: '后',
      name: '跨空内联',
      value: '前<span></span>后',
    },
  ])(
    '$name 移动光标即使文本偏移相同也失效隐藏、发 selection 并拒绝旧令牌',
    ({ value, before, after }) => {
      const ref = createRef<DocumentEditorHandle>()
      const onChange = vi.fn()
      const events = vi.fn()
      const onEnd = vi.fn()
      const { container } = render(
        <DocumentEditor
          ref={ref}
          value={value}
          onChange={onChange}
          onEditorEvent={events}
          onCaretDecorationEnd={onEnd}
        />,
      )
      const paragraph = container.querySelector<HTMLElement>(
        '[data-editor-input]',
      )!
      const initialHtml = paragraph.innerHTML
      act(() => paragraph.focus())
      setDomCaret(paragraph, 1)
      const beforeSnapshot = ref.current!.getSelectionSnapshot()!
      const token = beforeSnapshot.token
      expect(beforeSnapshot.selection).toMatchObject({
        start: 1,
        end: 1,
        collapsed: true,
        textBefore: before,
        textAfter: after,
      })
      expect(showDecoration(ref.current!, token, '提示')).toBe('shown')
      expect(layerOf(rootOf(container))).not.toBeNull()
      events.mockClear()

      setDomCaret(paragraph, 2)
      fireSelectionChange()

      expect(layerOf(rootOf(container))).toBeNull()
      expect(onEnd).toHaveBeenCalledTimes(1)
      expect(onEnd).toHaveBeenLastCalledWith('invalid')
      const selections = selectionEvents(events)
      expect(selections).toHaveLength(1)
      expect(selections[0]).toMatchObject({
        type: 'selection',
        blockType: 'paragraph',
        blockPath: [0],
      })
      const afterSnapshot = ref.current!.getSelectionSnapshot()!
      expect(afterSnapshot.selection).toMatchObject({
        start: 1,
        end: 1,
        collapsed: true,
        textBefore: before,
        textAfter: after,
      })
      expect(afterSnapshot.token).not.toBe(token)

      let inserted = true
      act(() => {
        inserted = ref.current!.insertText('X', { expectedToken: token })
      })
      expect(inserted).toBe(false)
      expect(paragraph.innerHTML).toBe(initialHtml)
      expect(onChange).not.toHaveBeenCalled()
      expect(showDecoration(ref.current!, token, '提示')).toBe('invalid')
      expect(onEnd).toHaveBeenCalledTimes(1)
    },
  )

  it('元素失焦后隐藏并通知 invalid 一次', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onEnd = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={vi.fn()}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 2)
    const token = tokenOf(ref)
    expect(showDecoration(ref.current!, token, '提示')).toBe('shown')

    fireEvent.blur(paragraph, { relatedTarget: document.body })

    expect(layerOf(rootOf(container))).toBeNull()
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenLastCalledWith('invalid')
    const blurredToken = ref.current!.getSelectionSnapshot()?.token ?? null
    if (blurredToken) expect(blurredToken).not.toBe(token)
  })

  it('窗口失焦与页面隐藏后旧令牌失效，恢复后新令牌可用', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const onEnd = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={onChange}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 2)
    const token = tokenOf(ref)

    expect(showDecoration(ref.current!, token, '提示')).toBe('shown')
    act(() => {
      window.dispatchEvent(new Event('blur'))
    })
    expect(layerOf(rootOf(container))).toBeNull()
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenLastCalledWith('invalid')
    const blurredToken = tokenOf(ref)
    expect(blurredToken).not.toBe(token)
    expect(showDecoration(ref.current!, token, '提示')).toBe('invalid')
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(ref.current!.insertText('X', { expectedToken: token })).toBe(false)

    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(showDecoration(ref.current!, blurredToken, '提示')).toBe('shown')
    setDocumentHidden(true)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(layerOf(rootOf(container))).toBeNull()
    expect(onEnd).toHaveBeenCalledTimes(2)
    expect(onEnd).toHaveBeenLastCalledWith('invalid')
    const hiddenToken = tokenOf(ref)
    expect(hiddenToken).not.toBe(blurredToken)
    expect(showDecoration(ref.current!, blurredToken, '提示')).toBe('invalid')
    expect(onEnd).toHaveBeenCalledTimes(2)

    setDocumentHidden(false)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(showDecoration(ref.current!, hiddenToken, '提示')).toBe('shown')
    act(() => {
      window.dispatchEvent(new Event('blur'))
    })
    expect(layerOf(rootOf(container))).toBeNull()
    expect(onEnd).toHaveBeenCalledTimes(3)
    expect(onEnd).toHaveBeenLastCalledWith('invalid')
    expect(tokenOf(ref)).not.toBe(hiddenToken)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('同一轮失焦与页面隐藏只失效一次，回调内缓存的令牌保持稳定', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const tokensInCallback: string[] = []
    const onEnd = vi.fn(() => {
      tokensInCallback.push(ref.current!.getSelectionSnapshot()!.token)
    })
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={onChange}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 2)
    const token = tokenOf(ref)
    expect(showDecoration(ref.current!, token, '提示')).toBe('shown')

    act(() => {
      window.dispatchEvent(new Event('blur'))
    })
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenLastCalledWith('invalid')
    const afterBlur = tokenOf(ref)
    expect(afterBlur).not.toBe(token)
    expect(tokensInCallback).toEqual([afterBlur])

    setDocumentHidden(true)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('blur'))
    })
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(tokenOf(ref)).toBe(afterBlur)
    expect(tokenOf(ref)).toBe(tokensInCallback[0])

    setDocumentHidden(false)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('focus'))
    })
    expect(tokenOf(ref)).toBe(afterBlur)

    expect(showDecoration(ref.current!, afterBlur, '提示')).toBe('shown')
    setDocumentHidden(true)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(onEnd).toHaveBeenCalledTimes(2)
    expect(onEnd).toHaveBeenLastCalledWith('invalid')
    const afterHidden = tokenOf(ref)
    expect(afterHidden).not.toBe(afterBlur)
    act(() => {
      window.dispatchEvent(new Event('blur'))
    })
    expect(onEnd).toHaveBeenCalledTimes(2)
    expect(tokenOf(ref)).toBe(afterHidden)
    expect(layerOf(rootOf(container))).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('组合输入开始隐藏并失效，提交不重复回调', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const onEnd = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={onChange}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 2)
    const token = tokenOf(ref)
    expect(showDecoration(ref.current!, token, '提示')).toBe('shown')

    fireEvent.compositionStart(paragraph)
    expect(layerOf(rootOf(container))).toBeNull()
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenLastCalledWith('invalid')
    expect(tokenOf(ref)).not.toBe(token)

    fireEvent.compositionEnd(paragraph)
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(layerOf(rootOf(container))).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it.each([
    { name: '模式切换到阅读', next: { mode: 'read' as const } },
    { name: '切换到只读', next: { readOnly: true } },
    { name: '切换到禁用', next: { disabled: true } },
  ])('$name 后隐藏并使旧令牌失效', ({ next }) => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const onEnd = vi.fn()
    const renderEditor = (extra: Record<string, unknown> = {}) => (
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={onChange}
        onCaretDecorationEnd={onEnd}
        {...extra}
      />
    )
    const { container, rerender } = render(
      renderEditor(next.mode ? { mode: 'edit' } : {}),
    )
    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 2)
    const token = tokenOf(ref)
    expect(showDecoration(ref.current!, token, '提示')).toBe('shown')

    rerender(renderEditor(next))

    expect(layerOf(rootOf(container))).toBeNull()
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenLastCalledWith('invalid')
    expect(onChange).not.toHaveBeenCalled()
    expect(showDecoration(ref.current!, token, '提示')).toBe('invalid')
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('未聚焦时外部 value 替换隐藏并失效', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const onEnd = vi.fn()
    const { container, rerender } = render(
      <DocumentEditor
        ref={ref}
        value="旧文档"
        onChange={onChange}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const paragraph = screen.getByText('旧文档')
    collapseCaretAt(paragraph, 1)
    const token = tokenOf(ref)
    expect(showDecoration(ref.current!, token, '提示')).toBe('shown')

    rerender(
      <DocumentEditor
        ref={ref}
        value="外部新文档"
        onChange={onChange}
        onCaretDecorationEnd={onEnd}
      />,
    )

    expect(screen.getByText('外部新文档')).toBeInTheDocument()
    expect(layerOf(rootOf(container))).toBeNull()
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenLastCalledWith('invalid')
    expect(onChange).not.toHaveBeenCalled()
    expect(showDecoration(ref.current!, token, '提示')).toBe('invalid')
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('聚焦挂起的 value 到达时立即隐藏并失效，失焦应用后不重复回调', () => {
    const frames: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback)
      return frames.length
    })
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const events = vi.fn()
    const onEnd = vi.fn()
    const { container, rerender } = render(
      <DocumentEditor
        ref={ref}
        value="旧文档"
        onChange={onChange}
        onEditorEvent={events}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const paragraph = screen.getByText('旧文档')
    focusAt(paragraph, 1)
    const token = tokenOf(ref)
    expect(showDecoration(ref.current!, token, '提示')).toBe('shown')
    events.mockClear()

    rerender(
      <DocumentEditor
        ref={ref}
        value="挂起的外部文档"
        onChange={onChange}
        onEditorEvent={events}
        onCaretDecorationEnd={onEnd}
      />,
    )

    expect(screen.getByText('旧文档')).toBe(paragraph)
    expect(layerOf(rootOf(container))).toBeNull()
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenLastCalledWith('invalid')
    expect(tokenOf(ref)).not.toBe(token)
    expect(showDecoration(ref.current!, token, '提示')).toBe('invalid')
    expect(onEnd).toHaveBeenCalledTimes(1)

    paragraph.blur()
    act(() => frames.splice(0).forEach((callback) => callback(0)))
    expect(screen.getByText('挂起的外部文档')).toBeInTheDocument()
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('撤销与重做都会隐藏并失效，旧令牌不可复用', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const onEnd = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="甲"
        onChange={onChange}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const paragraph = screen.getByText('甲')
    focusAt(paragraph, 1)
    paragraph.innerHTML = '甲乙'
    collapseCaretAt(paragraph, 2)
    fireEvent.input(paragraph, { inputType: 'insertText', data: '乙' })
    expect(onChange).toHaveBeenLastCalledWith('甲乙')

    const undoToken = tokenOf(ref)
    expect(showDecoration(ref.current!, undoToken, '提示')).toBe('shown')
    fireEvent.keyDown(paragraph, { key: 'z', ctrlKey: true })
    expect(paragraph.textContent).toBe('甲')
    expect(layerOf(rootOf(container))).toBeNull()
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenLastCalledWith('invalid')
    expect(onChange).toHaveBeenLastCalledWith('甲')
    expect(showDecoration(ref.current!, undoToken, '提示')).toBe('invalid')
    expect(onEnd).toHaveBeenCalledTimes(1)

    collapseCaretAt(paragraph, 1)
    const redoToken = tokenOf(ref)
    expect(showDecoration(ref.current!, redoToken, '提示')).toBe('shown')
    fireEvent.keyDown(paragraph, {
      key: 'z',
      ctrlKey: true,
      shiftKey: true,
    })
    expect(paragraph.textContent).toBe('甲乙')
    expect(layerOf(rootOf(container))).toBeNull()
    expect(onEnd).toHaveBeenCalledTimes(2)
    expect(onEnd).toHaveBeenLastCalledWith('invalid')
    expect(onChange).toHaveBeenLastCalledWith('甲乙')
    expect(showDecoration(ref.current!, redoToken, '提示')).toBe('invalid')
    expect(onEnd).toHaveBeenCalledTimes(2)
  })

  it('clearCaretDecoration 隐藏且不回调，无装饰时安全 no-op', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const onEnd = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={onChange}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const root = rootOf(container)
    clearDecoration(ref.current!)
    expect(layerOf(root)).toBeNull()
    expect(onEnd).not.toHaveBeenCalled()

    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 2)
    const token = tokenOf(ref)
    expect(showDecoration(ref.current!, token, '提示')).toBe('shown')
    clearDecoration(ref.current!)
    expect(layerOf(root)).toBeNull()
    expect(onEnd).not.toHaveBeenCalled()
    expect(tokenOf(ref)).toBe(token)
    clearDecoration(ref.current!)
    expect(layerOf(root)).toBeNull()
    expect(onEnd).not.toHaveBeenCalled()

    expect(showDecoration(ref.current!, token, '再显示')).toBe('shown')
    expect(layerOf(root)?.textContent).toBe('再显示')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('尺寸变化仍放得下时重测定位，变窄后自动隐藏并通知 no-space 一次', () => {
    FakeResizeObserver.instances = []
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    const geometry = installGeometry()
    const ref = createRef<DocumentEditorHandle>()
    const onEnd = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={vi.fn()}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 2)
    const token = tokenOf(ref)
    expect(showDecoration(ref.current!, token, '建议文本')).toBe('shown')
    const root = rootOf(container)
    const layer = layerOf(root)!
    expect(layer.style.left).toBe('100px')
    expect(layer.style.top).toBe('34px')

    expect(FakeResizeObserver.instances).toHaveLength(1)
    const observer = FakeResizeObserver.instances[0]!
    expect(observer.observed).toContain(root)
    expect(observer.observed).toContain(paragraph)
    expect(observer.observed).toContain(paragraph.parentElement)

    geometry.caret = rect(130, 50, 0, 28)
    act(() => observer.trigger())
    expect(layerOf(root)).toBe(layer)
    expect(layer.style.left).toBe('130px')
    expect(layer.style.top).toBe('50px')
    expect(layer.style.lineHeight).toBe('28px')
    expect(onEnd).not.toHaveBeenCalled()

    geometry.caret = rect(500, 50, 0, 28)
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(layerOf(root)).toBeNull()
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenLastCalledWith('no-space')
    expect(observer.disconnected).toBe(true)
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('字体加载导致空间不足时自动隐藏并通知 no-space 一次', () => {
    let resolveFonts: () => void = () => {}
    const fontsReady = new Promise<void>((resolve) => {
      resolveFonts = resolve
    })
    const fonts = Object.assign(new EventTarget(), { ready: fontsReady })
    stubFonts(fonts)
    const geometry = installGeometry()
    const ref = createRef<DocumentEditorHandle>()
    const onEnd = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={vi.fn()}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 2)
    const token = tokenOf(ref)
    expect(showDecoration(ref.current!, token, '建议文本')).toBe('shown')
    const root = rootOf(container)

    geometry.textWidth = () => 1000
    act(() => {
      fonts.dispatchEvent(new Event('loadingdone'))
    })
    expect(layerOf(root)).toBeNull()
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenLastCalledWith('no-space')
    act(() => {
      fonts.dispatchEvent(new Event('loadingdone'))
      resolveFonts()
    })
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('卸载时清理尺寸与字体监听', () => {
    FakeResizeObserver.instances = []
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    const fonts = Object.assign(new EventTarget(), {
      ready: new Promise<void>(() => {}),
    })
    stubFonts(fonts)
    installGeometry()
    const ref = createRef<DocumentEditorHandle>()
    const onEnd = vi.fn()
    const { unmount } = render(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={vi.fn()}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 2)
    const token = tokenOf(ref)
    expect(showDecoration(ref.current!, token, '建议文本')).toBe('shown')
    const observer = FakeResizeObserver.instances[0]!

    unmount()
    expect(observer.disconnected).toBe(true)
    expect(() => {
      window.dispatchEvent(new Event('resize'))
      fonts.dispatchEvent(new Event('loadingdone'))
    }).not.toThrow()
    expect(onEnd).not.toHaveBeenCalled()
  })

  it('onCaretDecorationEnd 使用最新回调', () => {
    const firstEnd = vi.fn()
    const secondEnd = vi.fn()
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const renderEditor = (onCaretDecorationEnd: (reason: string) => void) => (
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={onChange}
        onCaretDecorationEnd={onCaretDecorationEnd}
      />
    )
    const { rerender } = render(renderEditor(firstEnd))
    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 2)
    const token = tokenOf(ref)
    expect(showDecoration(ref.current!, token, '提示')).toBe('shown')

    rerender(renderEditor(secondEnd))
    paragraph.innerHTML = '正文X内容'
    collapseCaretAt(paragraph, 3)
    fireEvent.input(paragraph, { inputType: 'insertText', data: 'X' })

    expect(firstEnd).not.toHaveBeenCalled()
    expect(secondEnd).toHaveBeenCalledTimes(1)
    expect(secondEnd).toHaveBeenLastCalledWith('invalid')
  })
})

describe('光标装饰：表格滚动视口', () => {
  it('可用右边界裁剪到最近横向滚动视口与编辑器内容右边界', () => {
    const { container, geometry, onEnd, ref } = renderTableEditor()
    const root = rootOf(container)
    const token = tokenOf(ref)

    // td 内容右边界 700、视口右边界 540、光标右侧 420：视口只允许 120
    expect(showDecoration(ref.current!, token, 'X'.repeat(15))).toBe(
      'no-space',
    )
    expect(layerOf(root)).toBeNull()
    expect(onEnd).not.toHaveBeenCalled()

    expect(showDecoration(ref.current!, token, 'X'.repeat(10))).toBe('shown')
    const layer = layerOf(root)!
    expect(layer.style.left).toBe('420px')
    expect(
      parseFloat(layer.style.left) + geometry.textWidth('X'.repeat(10)),
    ).toBeLessThanOrEqual(540)
    expect(onEnd).not.toHaveBeenCalled()

    // 滚动容器右边界放大到 700 时仍受编辑器内容右边界 600 裁剪
    geometry.caret = rect(520, 34, 0, 28)
    geometry.scroll = rect(20, 30, 680, 40)
    expect(showDecoration(ref.current!, token, 'X'.repeat(10))).toBe(
      'no-space',
    )
    expect(layerOf(root)).toBeNull()
    expect(onEnd).not.toHaveBeenCalled()
  })

  it('表格横向滚动后重测定位，滚出可见区时隐藏并回调 no-space 一次', () => {
    const { container, geometry, onEnd, ref, scroll } = renderTableEditor()
    const root = rootOf(container)
    const token = tokenOf(ref)
    expect(showDecoration(ref.current!, token, '提示提示')).toBe('shown')
    const layer = layerOf(root)!
    expect(layer.style.left).toBe('420px')

    geometry.caret = rect(380, 34, 0, 28)
    act(() => {
      scroll.dispatchEvent(new Event('scroll'))
    })
    expect(layerOf(root)).toBe(layer)
    expect(layer.style.left).toBe('380px')
    expect(onEnd).not.toHaveBeenCalled()

    geometry.caret = rect(10, 34, 0, 28)
    act(() => {
      scroll.dispatchEvent(new Event('scroll'))
    })
    expect(layerOf(root)).toBeNull()
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenLastCalledWith('no-space')
    act(() => {
      scroll.dispatchEvent(new Event('scroll'))
    })
    expect(onEnd).toHaveBeenCalledTimes(1)
  })
})

describe('光标装饰：编辑器根节点滚动', () => {
  it('根节点自身滚动时按滚动内容坐标定位并随滚动重测更新', () => {
    const geometry = installGeometry()
    geometry.caret = rect(100, 40, 0, 28)
    const ref = createRef<DocumentEditorHandle>()
    const onChange = vi.fn()
    const onEnd = vi.fn()
    const { container } = render(
      <DocumentEditor
        ref={ref}
        value="正文内容"
        onChange={onChange}
        onCaretDecorationEnd={onEnd}
      />,
    )
    const root = rootOf(container)
    root.style.overflowX = 'auto'
    root.style.overflowY = 'auto'
    root.scrollLeft = 100
    root.scrollTop = 50
    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 2)
    const token = tokenOf(ref)
    expect(showDecoration(ref.current!, token, '建议文本')).toBe('shown')
    const layer = layerOf(root)!
    expect(layer.style.left).toBe('200px')
    expect(layer.style.top).toBe('90px')

    geometry.caret = rect(80, 50, 0, 28)
    root.scrollLeft = 120
    root.scrollTop = 70
    act(() => {
      root.dispatchEvent(new Event('scroll'))
    })
    expect(layerOf(root)).toBe(layer)
    expect(layer.style.left).toBe('200px')
    expect(layer.style.top).toBe('120px')
    expect(onEnd).not.toHaveBeenCalled()

    // 根节点作为裁剪祖先时按视口 Rect 判断光标是否可见
    geometry.caret = rect(-20, 50, 0, 28)
    root.scrollLeft = 300
    act(() => {
      root.dispatchEvent(new Event('scroll'))
    })
    expect(layerOf(root)).toBeNull()
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenLastCalledWith('no-space')
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('光标装饰：多实例与 StrictMode', () => {
  it('多实例装饰互不串扰，另一实例令牌不能驱动本实例', () => {
    const firstRef = createRef<DocumentEditorHandle>()
    const secondRef = createRef<DocumentEditorHandle>()
    const firstOnChange = vi.fn()
    const secondOnChange = vi.fn()
    const firstEnd = vi.fn()
    const secondEnd = vi.fn()
    const { container } = render(
      <>
        <DocumentEditor
          ref={firstRef}
          value="第一个"
          onChange={firstOnChange}
          onCaretDecorationEnd={firstEnd}
        />
        <DocumentEditor
          ref={secondRef}
          value="第二个"
          onChange={secondOnChange}
          onCaretDecorationEnd={secondEnd}
        />
      </>,
    )
    const roots = Array.from(
      container.querySelectorAll<HTMLElement>('.block-editor'),
    )
    const first = screen.getByText('第一个')
    const second = screen.getByText('第二个')

    focusAt(first, 1)
    const firstToken = tokenOf(firstRef)
    expect(showDecoration(firstRef.current!, firstToken, '甲提示')).toBe('shown')
    expect(layerOf(roots[0])?.textContent).toBe('甲提示')
    expect(layerOf(roots[1])).toBeNull()

    expect(showDecoration(secondRef.current!, firstToken, '乙提示')).toBe(
      'invalid',
    )
    expect(layerOf(roots[0])?.textContent).toBe('甲提示')
    expect(layerOf(roots[1])).toBeNull()
    expect(firstEnd).not.toHaveBeenCalled()
    expect(secondEnd).not.toHaveBeenCalled()

    focusAt(second, 1)
    expect(layerOf(roots[0])).toBeNull()
    expect(firstEnd).toHaveBeenCalledTimes(1)
    expect(firstEnd).toHaveBeenLastCalledWith('invalid')
    const secondToken = tokenOf(secondRef)
    expect(showDecoration(secondRef.current!, secondToken, '乙提示')).toBe(
      'shown',
    )
    expect(layerOf(roots[1])?.textContent).toBe('乙提示')
    expect(secondEnd).not.toHaveBeenCalled()

    second.innerHTML = '第二X个'
    collapseCaretAt(second, 3)
    fireEvent.input(second, { inputType: 'insertText', data: 'X' })
    expect(layerOf(roots[1])).toBeNull()
    expect(secondEnd).toHaveBeenCalledTimes(1)
    expect(secondEnd).toHaveBeenLastCalledWith('invalid')
    expect(firstEnd).toHaveBeenCalledTimes(1)
    expect(first.textContent).toBe('第一个')
    expect(secondOnChange).toHaveBeenCalledTimes(1)
    expect(firstOnChange).not.toHaveBeenCalled()
  })

  it('StrictMode 下显示、自动隐藏与回调保持一次', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onEnd = vi.fn()
    const { container } = render(
      <StrictMode>
        <DocumentEditor
          ref={ref}
          value="正文内容"
          onChange={vi.fn()}
          onCaretDecorationEnd={onEnd}
        />
      </StrictMode>,
    )
    const paragraph = screen.getByText('正文内容')
    focusAt(paragraph, 2)
    const token = tokenOf(ref)
    expect(showDecoration(ref.current!, token, '提示')).toBe('shown')
    expect(layerOf(rootOf(container))?.textContent).toBe('提示')

    paragraph.innerHTML = '正文X内容'
    collapseCaretAt(paragraph, 3)
    fireEvent.input(paragraph, { inputType: 'insertText', data: 'X' })
    expect(layerOf(rootOf(container))).toBeNull()
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenLastCalledWith('invalid')
  })
})