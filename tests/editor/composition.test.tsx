import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import {
  createEvent,
  DocumentEditor,
  editableCases,
  fireEvent,
  render,
  screen,
  selectText,
} from '../helpers'

beforeAll(async () => {
  await preloadEditorFeatures([
    'floating-overlays',
    'image-crop',
    'image-viewer',
    'code-block',
    'table-block',
    'image-block',
  ])
})

const paste = (element: HTMLElement, data: Record<string, string>) =>
  fireEvent.paste(element, {
    clipboardData: {
      types: Object.keys(data),
      getData: (type: string) => data[type] ?? '',
    },
  })

describe('输入法组合与交互冲突（B6）', () => {
  afterEach(() => vi.restoreAllMocks())

  it.each(editableCases)(
    '$name 组合期间不提交、Enter 不拆分，确认一次且迟到 input 不重复提交',
    ({ value, initial, changed, expected }) => {
      const onChange = vi.fn()
      render(<DocumentEditor value={value} onChange={onChange} />)
      const editable = screen.getByText(initial)
      editable.focus()

      fireEvent.compositionStart(editable)
      editable.innerHTML = changed
      fireEvent.input(editable, { inputType: 'insertCompositionText' })
      expect(onChange).not.toHaveBeenCalled()

      const allowed = fireEvent.keyDown(editable, {
        key: 'Enter',
        isComposing: true,
      })
      expect(allowed).toBe(true)
      expect(onChange).not.toHaveBeenCalled()

      fireEvent.compositionEnd(editable)
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onChange).toHaveBeenLastCalledWith(expected)

      editable.innerHTML = changed
      fireEvent.input(editable, { inputType: 'insertCompositionText' })
      expect(onChange).toHaveBeenCalledTimes(1)

      fireEvent.keyDown(editable, { key: 'z', ctrlKey: true })
      expect(onChange).toHaveBeenLastCalledWith(value)
    },
  )

  it('段落组合确认后可一步撤销到组合前内容', () => {
    const onChange = vi.fn()
    render(<DocumentEditor value="原文" onChange={onChange} />)
    const paragraph = screen.getByText('原文')
    paragraph.focus()

    fireEvent.compositionStart(paragraph)
    paragraph.innerHTML = 'ni'
    fireEvent.input(paragraph, { inputType: 'insertCompositionText' })
    paragraph.innerHTML = '你好'
    fireEvent.input(paragraph, { inputType: 'insertCompositionText' })
    fireEvent.compositionEnd(paragraph)
    paragraph.innerHTML = '你好'
    fireEvent.input(paragraph, { inputType: 'insertCompositionText' })

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('你好')

    fireEvent.keyDown(paragraph, { key: 'z', ctrlKey: true })
    expect(paragraph).toHaveTextContent('原文')
    expect(onChange).toHaveBeenLastCalledWith('原文')

    fireEvent.keyDown(paragraph, {
      key: 'z',
      ctrlKey: true,
      shiftKey: true,
    })
    expect(paragraph).toHaveTextContent('你好')
  })

  it('组合期间 Escape 不关闭快捷键抽屉，确认后 Escape 正常关闭', () => {
    render(<DocumentEditor value="正文" onChange={vi.fn()} />)
    const paragraph = screen.getByText('正文')
    fireEvent.click(screen.getByRole('button', { name: '打开快捷键概览' }))
    expect(
      screen.getByRole('dialog', { name: '快捷键概览' }),
    ).toBeInTheDocument()

    fireEvent.compositionStart(paragraph)
    const composingEscape = createEvent.keyDown(paragraph, {
      key: 'Escape',
      isComposing: true,
    })
    fireEvent(paragraph, composingEscape)
    expect(composingEscape.defaultPrevented).toBe(false)
    expect(
      screen.getByRole('dialog', { name: '快捷键概览' }),
    ).toBeInTheDocument()

    fireEvent.compositionEnd(paragraph)
    fireEvent.keyDown(paragraph, { key: 'Escape' })
    expect(
      screen.queryByRole('dialog', { name: '快捷键概览' }),
    ).not.toBeInTheDocument()
  })

  it('组合期间 Escape 不关闭文字菜单与插入菜单', () => {
    const { unmount } = render(
      <DocumentEditor value="正文" onChange={vi.fn()} />,
    )
    const paragraph = screen.getByText('正文')
    selectText(paragraph)
    fireEvent.contextMenu(paragraph, { clientX: 20, clientY: 20 })
    const textMenu = screen.getByRole('menu', { name: '文字操作' })

    fireEvent.compositionStart(paragraph)
    fireEvent.keyDown(textMenu, { key: 'Escape', isComposing: true })
    expect(
      screen.getByRole('menu', { name: '文字操作' }),
    ).toBeInTheDocument()

    fireEvent.compositionEnd(paragraph)
    fireEvent.keyDown(textMenu, { key: 'Escape' })
    expect(
      screen.queryByRole('menu', { name: '文字操作' }),
    ).not.toBeInTheDocument()
    unmount()

    render(<DocumentEditor value="正文" onChange={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: '在此块后插入' }))
    const menu = screen.getByRole('menu')
    const firstItem = screen.getByRole('menuitem', { name: '段落' })
    fireEvent.compositionStart(firstItem)
    fireEvent.keyDown(firstItem, { key: 'Escape', isComposing: true })
    expect(menu).toBeInTheDocument()
    expect(screen.getByRole('menu')).toBeInTheDocument()

    fireEvent.compositionEnd(firstItem)
    fireEvent.keyDown(firstItem, { key: 'Escape' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('组合期间 Escape 不清除块选择也不删除已选对象', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="正文" onChange={onChange} />,
    )
    const handles = screen.getAllByRole('button', { name: '打开块工具' })
    fireEvent.click(handles[0], { ctrlKey: true })
    expect(container.querySelector('.is-multi-selected')).toBeInTheDocument()

    const paragraph = screen.getByText('正文')
    fireEvent.compositionStart(paragraph)
    fireEvent.keyDown(paragraph, { key: 'Escape', isComposing: true })
    expect(container.querySelector('.is-multi-selected')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.compositionEnd(paragraph)
    fireEvent.keyDown(paragraph, { key: 'Escape' })
    expect(container.querySelector('.is-multi-selected')).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('组合期间 Backspace 不删除边界选中的对象', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'正文\n\n![图](https://example.com/a.png)'}
        onChange={onChange}
      />,
    )
    const paragraph = screen.getByText('正文')
    paragraph.focus()
    const range = document.createRange()
    range.selectNodeContents(paragraph)
    range.collapse(false)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
    fireEvent.keyDown(paragraph, { key: 'Delete' })
    expect(container.querySelector('.is-multi-selected')).toBeInTheDocument()

    fireEvent.compositionStart(paragraph)
    fireEvent.keyDown(paragraph, { key: 'Backspace', isComposing: true })
    expect(onChange).not.toHaveBeenCalled()
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(2)
    fireEvent.compositionEnd(paragraph)
  })

  it('代码区组合期间保留草稿、Escape 不失焦，确认只提交一次且迟到变更不重复', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor value={'```ts\nconst a = 1\n```'} onChange={onChange} />,
    )
    const textarea = screen.getByLabelText('代码内容') as HTMLTextAreaElement
    textarea.focus()

    fireEvent.compositionStart(textarea)
    textarea.value = 'const 你好 = 1'
    fireEvent.input(textarea)
    expect(onChange).not.toHaveBeenCalled()
    expect(textarea.value).toBe('const 你好 = 1')

    const escape = fireEvent.keyDown(textarea, {
      key: 'Escape',
      isComposing: true,
    })
    expect(escape).toBe(true)
    expect(textarea).toHaveFocus()

    fireEvent.compositionEnd(textarea)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('```ts\nconst 你好 = 1\n```')

    textarea.value = 'const 你好 = 1'
    fireEvent.input(textarea)
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('原生输入控件中的 Ctrl+Z 保留浏览器行为，不触发文档撤销', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value={'![封面](https://example.com/a.png)\n\n正文'}
        onChange={onChange}
      />,
    )
    const paragraph = screen.getByText('正文')
    paragraph.focus()
    paragraph.innerHTML = '正文改'
    fireEvent.input(paragraph, { inputType: 'insertText' })
    expect(onChange).toHaveBeenLastCalledWith(
      '![封面](https://example.com/a.png)\n\n正文改',
    )
    onChange.mockClear()

    fireEvent.click(screen.getByRole('img', { name: '封面' }))
    const altInput = screen.getByLabelText('图片替代文本')
    altInput.focus()
    const allowed = fireEvent.keyDown(altInput, { key: 'z', ctrlKey: true })

    expect(allowed).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('粘贴类似快捷语法的普通文本不触发 Markdown 转换', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="正文" onChange={onChange} />,
    )
    const paragraph = screen.getByText('正文')
    paragraph.focus()
    const range = document.createRange()
    range.selectNodeContents(paragraph)
    range.collapse(false)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)

    paste(paragraph, { 'text/plain': '---' })

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('正文---')
    expect(container.querySelector('hr.block-editor__divider')).toBeNull()
    expect(container.querySelectorAll('[data-editor-input]')).toHaveLength(1)
  })
})