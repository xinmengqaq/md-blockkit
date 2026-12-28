import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  act,
  DocumentEditor,
  fireEvent,
  render,
  screen,
  within,
} from '../helpers'

import { preloadEditorFeatures } from '@/loader'

beforeAll(async () => {
  await preloadEditorFeatures(['image-block', 'table-block'])
})


type FrameRequestCallback = (time: number) => void

const placeCaretAtOffset = (editable: HTMLElement, offset: number) => {
  editable.focus()
  const walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT)
  let remaining = offset
  let node = walker.nextNode()
  while (node) {
    const length = node.textContent?.length ?? 0
    if (remaining <= length) break
    remaining -= length
    node = walker.nextNode()
  }
  const range = document.createRange()
  if (node) {
    range.setStart(node, remaining)
  } else {
    range.selectNodeContents(editable)
    range.collapse(false)
  }
  range.collapse(true)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
}

const placeCaretAtEnd = (editable: HTMLElement) => {
  editable.focus()
  const range = document.createRange()
  range.selectNodeContents(editable)
  range.collapse(false)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
}

const getCaretOffset = (editable: HTMLElement) => {
  const selection = window.getSelection()!
  const range = selection.getRangeAt(0)
  const before = document.createRange()
  before.selectNodeContents(editable)
  before.setEnd(range.startContainer, range.startOffset)
  return before.toString().length
}

describe('段落边界删除与对象保护（W3）', () => {
  let callbacks: FrameRequestCallback[] = []

  beforeEach(() => {
    callbacks = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      callbacks.push(callback)
      return callbacks.length
    })
  })

  afterEach(() => vi.restoreAllMocks())

  const flushFrames = () => {
    act(() => callbacks.splice(0).forEach((callback) => callback(0)))
  }

  it('普通段落 Enter 拆分后，在第二段开头 Backspace 应合并回原段并落在合并点', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="前半后半" onChange={onChange} />,
    )
    const paragraph = screen.getByText('前半后半')
    const blockId =
      paragraph.closest<HTMLElement>('[data-block-id]')!.dataset.blockId
    placeCaretAtOffset(paragraph, 2)
    fireEvent.keyDown(paragraph, { key: 'Enter' })
    flushFrames()

    const editables = container.querySelectorAll<HTMLElement>(
      '[data-editor-input]',
    )
    expect(editables).toHaveLength(2)
    onChange.mockClear()

    placeCaretAtOffset(editables[1], 0)
    const allowed = fireEvent.keyDown(editables[1], { key: 'Backspace' })
    flushFrames()

    expect(allowed).toBe(false)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('前半后半')
    const merged = container.querySelector<HTMLElement>('[data-editor-input]')!
    expect(container.querySelectorAll('[data-editor-input]')).toHaveLength(1)
    expect(
      merged.closest<HTMLElement>('[data-block-id]')!.dataset.blockId,
    ).toBe(blockId)
    expect(merged).toHaveTextContent('前半后半')
    expect(getCaretOffset(merged)).toBe(2)
  })

  it('段尾 Delete 应与下一段合并，保留前块 ID、单次提交并落在合并点', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value={'甲\n\n乙'} onChange={onChange} />,
    )
    const [first] = container.querySelectorAll<HTMLElement>(
      '[data-editor-input]',
    )
    const firstId =
      first.closest<HTMLElement>('[data-block-id]')!.dataset.blockId
    placeCaretAtEnd(first)

    const allowed = fireEvent.keyDown(first, { key: 'Delete' })
    flushFrames()

    expect(allowed).toBe(false)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('甲乙')
    const editables = container.querySelectorAll<HTMLElement>(
      '[data-editor-input]',
    )
    expect(editables).toHaveLength(1)
    expect(editables[0]).toHaveTextContent('甲乙')
    expect(
      editables[0].closest<HTMLElement>('[data-block-id]')!.dataset.blockId,
    ).toBe(firstId)
    expect(getCaretOffset(editables[0])).toBe(1)
  })

  it('合并不强制合并相邻同名行内标签，保留两侧原有格式', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value={'**甲**\n\n**乙**'} onChange={onChange} />,
    )
    const first = container.querySelector<HTMLElement>('[data-editor-input]')!
    placeCaretAtEnd(first)

    fireEvent.keyDown(first, { key: 'Delete' })
    flushFrames()

    expect(
      container.querySelector<HTMLElement>('[data-editor-input]')!.innerHTML,
    ).toBe('<strong>甲</strong><strong>乙</strong>')
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('段尾 Delete 遇到下一张图片时，第一键只选中图片，第二键再删除', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'正文\n\n![图](https://example.com/a.png)'}
        onChange={onChange}
      />,
    )
    const paragraph = screen.getByText('正文')
    placeCaretAtEnd(paragraph)

    const first = fireEvent.keyDown(paragraph, { key: 'Delete' })
    expect(first).toBe(false)
    expect(onChange).not.toHaveBeenCalled()
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(2)
    expect(container.querySelector('.is-multi-selected')).toContainElement(
      screen.getByRole('img', { name: '图' }),
    )

    fireEvent.keyDown(paragraph, { key: 'Delete' })
    expect(onChange).toHaveBeenLastCalledWith('正文')
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(1)
  })

  it('段首 Backspace 遇到上一张图片时，第一键只选中图片，第二键再删除', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'![图](https://example.com/a.png)\n\n正文'}
        onChange={onChange}
      />,
    )
    const paragraph = screen.getByText('正文')
    placeCaretAtOffset(paragraph, 0)

    const first = fireEvent.keyDown(paragraph, { key: 'Backspace' })
    expect(first).toBe(false)
    expect(onChange).not.toHaveBeenCalled()
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(2)
    expect(container.querySelector('.is-multi-selected')).toContainElement(
      screen.getByRole('img', { name: '图' }),
    )

    fireEvent.keyDown(paragraph, { key: 'Backspace' })
    expect(onChange).toHaveBeenLastCalledWith('正文')
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(1)
  })

  it.each([
    {
      name: '表格',
      value: '正文\n\n| A |\n| --- |\n| B |',
      findNext: (container: HTMLElement) =>
        container.querySelector('.block-editor__table')!,
    },
    {
      name: '分割线',
      value: '正文\n\n---',
      findNext: (container: HTMLElement) =>
        container.querySelector('.block-editor__divider')!,
    },
  ])(
    '段尾 Delete 遇到$name时第一键只选中对象、第二键删除',
    ({ value, findNext }) => {
      const onChange = vi.fn()
      const { container } = render(
        <DocumentEditor value={value} onChange={onChange} />,
      )
      const paragraph = screen.getByText('正文')
      placeCaretAtEnd(paragraph)

      fireEvent.keyDown(paragraph, { key: 'Delete' })
      expect(onChange).not.toHaveBeenCalled()
      const blockRow =
        findNext(container).closest<HTMLElement>('[data-block-id]')!
      expect(blockRow.classList.contains('is-multi-selected')).toBe(true)
      expect(container.querySelectorAll('[data-block-id]')).toHaveLength(2)

      fireEvent.keyDown(paragraph, { key: 'Delete' })
      expect(onChange).toHaveBeenLastCalledWith('正文')
      expect(container.querySelectorAll('[data-block-id]')).toHaveLength(1)
    },
  )

  it.each([
    { name: '标题', value: '正文\n\n# 标题' },
    { name: '引用', value: '正文\n\n> 引用' },
    { name: '列表', value: '正文\n\n- 列表项' },
  ])('段尾 Delete 遇到$name时不做段落合并', ({ value }) => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value={value} onChange={onChange} />,
    )
    const paragraph = screen.getByText('正文')
    placeCaretAtEnd(paragraph)

    fireEvent.keyDown(paragraph, { key: 'Delete' })

    expect(onChange).not.toHaveBeenCalled()
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(2)
  })

  it('非段落文本块开头 Backspace 不并入前一段', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value={'正文\n\n> 引用'} onChange={onChange} />,
    )
    const quote = screen.getByText('引用')
    placeCaretAtOffset(quote, 0)

    fireEvent.keyDown(quote, { key: 'Backspace' })

    expect(onChange).not.toHaveBeenCalled()
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(2)
  })

  it('空段落 Backspace 删除整块只提交一次，不叠加段落合并', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="甲" onChange={onChange} />,
    )
    const paragraph = screen.getByText('甲')
    placeCaretAtEnd(paragraph)
    fireEvent.keyDown(paragraph, { key: 'Enter' })
    flushFrames()
    onChange.mockClear()

    const empty = container.querySelectorAll<HTMLElement>(
      '[data-editor-input]',
    )[1]
    placeCaretAtOffset(empty, 0)
    fireEvent.keyDown(empty, { key: 'Backspace' })
    flushFrames()

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('甲')
    const merged = container.querySelectorAll<HTMLElement>(
      '[data-editor-input]',
    )
    expect(merged).toHaveLength(1)
    expect(getCaretOffset(merged[0])).toBe(1)
  })

  it('列表末项退出后生成段落并可继续输入，不触发段落合并', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value={'- 第一项\n- 临时项'} onChange={onChange} />,
    )
    const item = screen.getByText('临时项')
    item.innerHTML = ''
    fireEvent.input(item)

    fireEvent.keyDown(item, { key: 'Backspace' })
    flushFrames()
    onChange.mockClear()

    const paragraph = container.querySelector<HTMLElement>(
      '.block-editor__paragraph[data-editor-input]',
    )!
    paragraph.innerHTML = '继续'
    fireEvent.input(paragraph, { inputType: 'insertText' })

    expect(onChange).toHaveBeenLastCalledWith('- 第一项\n\n继续')
    expect(container.querySelectorAll('.block-editor__list')).toHaveLength(1)
    expect(within(container).getByText('继续')).toBeInTheDocument()
  })
})