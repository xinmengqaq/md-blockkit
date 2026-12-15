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

  it('提交后正文节点被重建，光标塌到段首，等一帧才恢复到原偏移', () => {
    const frames = mockFrames()
    render(<DocumentEditor value="甲乙丙" onChange={vi.fn()} />)
    const paragraph = screen.getByText('甲乙丙')
    const originalText = paragraph.firstChild
    paragraph.focus()
    // 模拟真实输入：DOM 已在段中插入 X，光标位于 X 之后。
    paragraph.innerHTML = '甲X乙丙'
    collapseCaretAt(paragraph, 2)

    fireEvent.input(paragraph)

    // 缺陷：dangerouslySetInnerHTML 重设导致旧文字节点脱离。
    expect(paragraph.firstChild).not.toBe(originalText)
    // 原生光标随之塌到元素下标 0，也就是下一次输入的落点。
    expect(window.getSelection()?.anchorNode).toBe(paragraph)
    expect(window.getSelection()?.anchorOffset).toBe(0)
    expect(frames).toHaveLength(1)

    act(() => frames.splice(0).forEach((callback) => callback(0)))
    expect(window.getSelection()?.anchorNode?.textContent).toBe('甲X乙丙')
    expect(window.getSelection()?.anchorOffset).toBe(2)
  })
})

describe('基线：粘贴目标（P0-2）', () => {
  afterEach(() => vi.restoreAllMocks())

  it('光标在句中时粘贴普通文字，会新增块而不是插入句中', () => {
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
    expect(onChange).toHaveBeenLastCalledWith('你好！\n\n世界')
    expect(container.querySelectorAll('[data-editor-input]')).toHaveLength(2)
  })

  it('有文字选区时交给浏览器原生粘贴，编辑器不接管（旧版约定）', () => {
    const onChange = vi.fn()
    render(<DocumentEditor value="你好！" onChange={onChange} />)
    const paragraph = screen.getByText('你好！')
    paragraph.focus()
    const text = paragraph.firstChild!
    const range = document.createRange()
    range.setStart(text, 1)
    range.setEnd(text, 2)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)

    const allowed = fireEvent.paste(paragraph, {
      clipboardData: { types: ['text/plain'], getData: () => '世界' },
    })

    expect(allowed).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('基线：disabled 权限（P0-3）', () => {
  afterEach(() => vi.restoreAllMocks())

  it('disabled 时仍可输入和粘贴，块工具只是被禁用', () => {
    const onChange = vi.fn()
    render(<DocumentEditor disabled value="前半后半" onChange={onChange} />)
    const paragraph = screen.getByText('前半后半')

    expect(paragraph).toHaveAttribute('contenteditable', 'true')
    expect(screen.getByRole('button', { name: '在此块后插入' })).toBeDisabled()

    paragraph.innerHTML = '被改了'
    fireEvent.input(paragraph)
    expect(onChange).toHaveBeenLastCalledWith('被改了')

    fireEvent.paste(paragraph, {
      clipboardData: { types: ['text/plain'], getData: () => '粘贴' },
    })
    expect(onChange).toHaveBeenLastCalledWith('被改了\n\n粘贴')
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
