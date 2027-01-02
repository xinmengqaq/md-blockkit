import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import { act, DocumentEditor, fireEvent, render, screen } from '../helpers'

beforeAll(async () => {
  await preloadEditorFeatures(['floating-overlays', 'code-block', 'table-block'])
})

const mockFrames = () => {
  const frames: FrameRequestCallback[] = []
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frames.push(callback)
    return frames.length
  })
  return frames
}

const setCaret = (element: HTMLElement, offset: number) => {
  const text = element.firstChild
  if (!text) throw new Error('缺少可定位文字')
  const range = document.createRange()
  range.setStart(text, offset)
  range.collapse(true)
  window.getSelection()?.removeAllRanges()
  window.getSelection()?.addRange(range)
}

const selectText = (element: HTMLElement, start: number, end: number) => {
  const text = element.firstChild
  if (!text) throw new Error('缺少可选择文字')
  const range = document.createRange()
  range.setStart(text, start)
  range.setEnd(text, end)
  window.getSelection()?.removeAllRanges()
  window.getSelection()?.addRange(range)
}

const paste = (element: HTMLElement, data: Record<string, string>) =>
  fireEvent.paste(element, {
    clipboardData: {
      types: Object.keys(data),
      getData: (type: string) => data[type] ?? '',
    },
  })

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

describe('粘贴分流', () => {
  afterEach(() => vi.restoreAllMocks())

  it('折叠光标在段中粘贴普通文字应插入光标处，不新增块', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="你好！" onChange={onChange} />,
    )
    const paragraph = screen.getByText('你好！')
    paragraph.focus()
    setCaret(paragraph, 2)

    const allowed = paste(paragraph, { 'text/plain': '世界' })

    expect(allowed).toBe(false)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('你好世界！')
    expect(container.querySelectorAll('[data-editor-input]')).toHaveLength(1)
    expect(screen.getByText('你好世界！')).toBeInTheDocument()
    expect(getCaretOffset(paragraph)).toBe(4)
  })

  it('有文字选区时由编辑器替换选区并单次提交', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="你好小明！" onChange={onChange} />,
    )
    const paragraph = screen.getByText('你好小明！')
    paragraph.focus()
    selectText(paragraph, 2, 4)

    const allowed = paste(paragraph, { 'text/plain': '小李' })

    expect(allowed).toBe(false)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('你好小李！')
    expect(container.querySelectorAll('[data-editor-input]')).toHaveLength(1)
    expect(getCaretOffset(paragraph)).toBe(4)
  })

  it('粘贴两段普通文字应与当前段合并边界', () => {
    const frames = mockFrames()
    const onChange = vi.fn()
    render(<DocumentEditor value="甲乙" onChange={onChange} />)
    const paragraph = screen.getByText('甲乙')
    paragraph.focus()
    setCaret(paragraph, 1)

    paste(paragraph, { 'text/plain': '一\n\n二' })

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('甲一\n\n二乙')
    expect(screen.getByText('甲一')).toBeInTheDocument()
    const last = screen.getByText('二乙')
    act(() => frames.splice(0).forEach((callback) => callback(0)))
    expect(window.getSelection()?.anchorNode?.textContent).toBe('二乙')
    expect(window.getSelection()?.anchorOffset).toBe(1)
    expect(last).toBeInTheDocument()
  })

  it('段中粘贴结构块应保留前后正文并只提交一次', () => {
    const frames = mockFrames()
    const onChange = vi.fn()
    render(<DocumentEditor value="甲乙" onChange={onChange} />)
    const paragraph = screen.getByText('甲乙')
    paragraph.focus()
    setCaret(paragraph, 1)

    paste(paragraph, {
      'text/markdown': '## 标题\n\n| 列 |\n| --- |\n| 值 |',
    })

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(screen.getByText('甲')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '标题' })).toBeInTheDocument()
    expect(screen.getByText('值')).toBeInTheDocument()
    expect(screen.getByText('乙')).toBeInTheDocument()
    act(() => frames.splice(0).forEach((callback) => callback(0)))
    expect(window.getSelection()?.anchorNode?.textContent).toBe('乙')
    expect(window.getSelection()?.anchorOffset).toBe(0)
  })

  it('代码块粘贴交给 textarea 原文处理，不生成标题块', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'```ts\nconst a = 1\n```\n\n正文'}
        onChange={onChange}
      />,
    )
    const textarea = screen.getByLabelText('代码内容')

    const allowed = paste(textarea, { 'text/plain': '## 标题' })

    expect(allowed).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.queryByRole('heading', { name: '标题' })).toBeNull()
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(2)
  })

  it('表格单元格粘贴应在单元格内插入，不生成正文块', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'| 单元格 |\n| --- |\n\n正文'}
        onChange={onChange}
      />,
    )
    const cell = screen.getByText('单元格')
    cell.focus()
    setCaret(cell, 3)

    paste(cell, { 'text/plain': '新增' })

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('| 单元格新增 |\n| --- |\n\n正文')
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(2)
    expect(screen.getByText('单元格新增')).toBeInTheDocument()
    expect(getCaretOffset(cell)).toBe(5)
  })

  it('选中块后粘贴成功后替换选区', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value={'甲\n\n乙\n\n丙'} onChange={onChange} />,
    )
    const handles = screen.getAllByRole('button', { name: '打开块工具' })
    fireEvent.click(handles[0], { ctrlKey: true })
    fireEvent.click(handles[1], { ctrlKey: true })

    const allowed = paste(screen.getByText('甲'), { 'text/plain': '新内容' })

    expect(allowed).toBe(false)
    expect(onChange).toHaveBeenLastCalledWith('新内容\n\n丙')
    expect(
      screen.queryByRole('toolbar', { name: '批量块工具' }),
    ).not.toBeInTheDocument()
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(2)
  })

  it('选中块后粘贴失败应保留原内容与选区', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value={'甲\n\n乙\n\n丙'} onChange={onChange} />,
    )
    const handles = screen.getAllByRole('button', { name: '打开块工具' })
    fireEvent.click(handles[0], { ctrlKey: true })
    fireEvent.click(handles[1], { ctrlKey: true })

    const failed = paste(screen.getByText('甲'), { 'text/plain': '' })

    expect(failed).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByText('甲')).toBeInTheDocument()
    expect(screen.getByText('乙')).toBeInTheDocument()
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(3)
    expect(
      screen.getByRole('toolbar', { name: '批量块工具' }),
    ).toBeInTheDocument()
  })

  it('富文本粘贴保留安全格式并移除脚本', () => {
    const onChange = vi.fn()
    render(<DocumentEditor value="你好！" onChange={onChange} />)
    const paragraph = screen.getByText('你好！')
    paragraph.focus()
    setCaret(paragraph, 2)

    paste(paragraph, {
      'text/html': '<p><strong>世界</strong><script>alert(1)</script></p>',
      'text/plain': '世界',
    })

    expect(onChange).toHaveBeenLastCalledWith('你好**世界**！')
    expect(document.querySelector('script')).not.toBeInTheDocument()
    expect(screen.getByText('世界').tagName).toBe('STRONG')
  })

  it('保留普通文本粘贴中有意义的首尾空格', () => {
    const onChange = vi.fn()
    render(<DocumentEditor value="你好！" onChange={onChange} />)
    const paragraph = screen.getByText('你好！')
    paragraph.focus()
    setCaret(paragraph, 2)

    paste(paragraph, { 'text/plain': ' 世界 ' })

    expect(onChange).toHaveBeenLastCalledWith('你好 世界 ！')
  })

  it('legacyPaste 保留旧的块后插入行为', () => {
    const onChange = vi.fn()
    render(<DocumentEditor legacyPaste value="你好！" onChange={onChange} />)
    const paragraph = screen.getByText('你好！')
    paragraph.focus()
    setCaret(paragraph, 2)

    const allowed = paste(paragraph, { 'text/plain': '世界' })

    expect(allowed).toBe(false)
    expect(onChange).toHaveBeenLastCalledWith('你好！\n\n世界')
    expect(screen.getByText('世界')).toBeInTheDocument()
  })
})
