import { afterEach, describe, expect, it, vi } from 'vitest'

import { act, DocumentEditor, fireEvent, render, screen } from '../helpers'

// 批次 A 基线：断言 v0.1.1 的“实际行为”，不是期望行为。
// 批次 B 修复对应缺陷时逐条改写为正确行为，避免顺手更新测试掩盖不兼容。

const mockFrames = () => {
  const frames: FrameRequestCallback[] = []
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frames.push(callback)
    return frames.length
  })
  return frames
}

const collapseCaretAt = (element: HTMLElement, offset: number) => {
  const text = element.firstChild
  if (!text) throw new Error('缺少可定位文字')
  const range = document.createRange()
  range.setStart(text, offset)
  range.collapse(true)
  window.getSelection()?.removeAllRanges()
  window.getSelection()?.addRange(range)
}

describe('基线：段中光标（P0-1）', () => {
  afterEach(() => vi.restoreAllMocks())

  it('提交后保留正在编辑的文字节点与段中光标，不依赖下一帧恢复', () => {
    const frames = mockFrames()
    render(<DocumentEditor value="甲乙丙" onChange={vi.fn()} />)
    const paragraph = screen.getByText('甲乙丙')
    paragraph.focus()
    // 模拟真实输入：DOM 已在段中插入 X，光标位于 X 之后。
    paragraph.innerHTML = '甲X乙丙'
    const editedText = paragraph.firstChild
    collapseCaretAt(paragraph, 2)

    fireEvent.input(paragraph)

    expect(paragraph.firstChild).toBe(editedText)
    expect(window.getSelection()?.anchorNode).toBe(editedText)
    expect(window.getSelection()?.anchorOffset).toBe(2)
    expect(frames).toHaveLength(0)
  })

  it('宿主同值回传不重建当前节点与选区', () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <DocumentEditor value="甲乙丙" onChange={onChange} />,
    )
    const paragraph = screen.getByText('甲乙丙')
    paragraph.focus()
    paragraph.innerHTML = '甲X乙丙'
    const editedText = paragraph.firstChild
    collapseCaretAt(paragraph, 2)
    fireEvent.input(paragraph)
    expect(onChange).toHaveBeenLastCalledWith('甲X乙丙')

    rerender(<DocumentEditor value="甲X乙丙" onChange={onChange} />)

    expect(paragraph.firstChild).toBe(editedText)
    expect(window.getSelection()?.anchorNode).toBe(editedText)
    expect(window.getSelection()?.anchorOffset).toBe(2)
  })

  it('聚焦时暂存外部值，失焦后整篇替换且旧选区不会写入新文档', () => {
    const frames = mockFrames()
    const { rerender } = render(
      <DocumentEditor value="旧文档" onChange={vi.fn()} />,
    )
    const oldParagraph = screen.getByText('旧文档')
    oldParagraph.focus()
    oldParagraph.innerHTML = '旧文档改'
    collapseCaretAt(oldParagraph, 2)
    fireEvent.input(oldParagraph)

    rerender(<DocumentEditor value="外部新文档" onChange={vi.fn()} />)
    expect(screen.getByText('旧文档改')).toBe(oldParagraph)

    oldParagraph.blur()
    act(() => frames.splice(0).forEach((callback) => callback(0)))

    const newParagraph = screen.getByText('外部新文档')
    expect(newParagraph).not.toBe(oldParagraph)
    expect(
      newParagraph.contains(window.getSelection()?.anchorNode ?? null),
    ).toBe(false)
  })
})

describe('基线：粘贴目标（P0-2）', () => {
  afterEach(() => vi.restoreAllMocks())

  it('光标在句中时粘贴普通文字应插入光标处，不新增块', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="你好！" onChange={onChange} />,
    )
    const paragraph = screen.getByText('你好！')
    paragraph.focus()
    collapseCaretAt(paragraph, 2)

    const allowed = fireEvent.paste(paragraph, {
      clipboardData: { types: ['text/plain'], getData: () => '世界' },
    })

    expect(allowed).toBe(false)
    expect(onChange).toHaveBeenLastCalledWith('你好世界！')
    expect(container.querySelectorAll('[data-editor-input]')).toHaveLength(1)
  })

  it('有文字选区时由编辑器接管并单次替换选区', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="你好小明！" onChange={onChange} />,
    )
    const paragraph = screen.getByText('你好小明！')
    paragraph.focus()
    const text = paragraph.firstChild!
    const range = document.createRange()
    range.setStart(text, 2)
    range.setEnd(text, 4)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)

    const allowed = fireEvent.paste(paragraph, {
      clipboardData: { types: ['text/plain'], getData: () => '小李' },
    })

    expect(allowed).toBe(false)
    expect(onChange).toHaveBeenLastCalledWith('你好小李！')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(container.querySelectorAll('[data-editor-input]')).toHaveLength(1)
  })
})

describe('基线：disabled 权限（P0-3）', () => {
  afterEach(() => vi.restoreAllMocks())

  it('disabled 时阻断文本输入和粘贴，块工具保持禁用', () => {
    const onChange = vi.fn()
    render(<DocumentEditor disabled value="前半后半" onChange={onChange} />)
    const paragraph = screen.getByText('前半后半')

    expect(paragraph).toHaveAttribute('contenteditable', 'false')
    expect(screen.getByRole('button', { name: '在此块后插入' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '打开块工具' })).toBeDisabled()

    paragraph.innerHTML = '被改了'
    fireEvent.input(paragraph)
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.paste(paragraph, {
      clipboardData: { types: ['text/plain'], getData: () => '粘贴' },
    })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('readOnly 会同时关闭输入与块工具（对照）', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor readOnly value="正文" onChange={onChange} />,
    )
    const paragraph = screen.getByText('正文')

    expect(paragraph).toHaveAttribute('contenteditable', 'false')
    expect(container.querySelector('.block-editor__insert-button')).toBeNull()

    fireEvent.paste(paragraph, {
      clipboardData: { types: ['text/plain'], getData: () => '粘贴' },
    })
    expect(onChange).not.toHaveBeenCalled()
  })
})
