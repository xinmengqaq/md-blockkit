import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import {
  act,
  createEvent,
  DocumentEditor,
  fireEvent,
  render,
  screen,
  selectContents,
  selectText,
} from '../helpers'

beforeAll(async () => {
  await preloadEditorFeatures(['floating-overlays'])
})

const openTextMenu = (element: HTMLElement) => {
  fireEvent.contextMenu(element, { clientX: 40, clientY: 30 })
  return screen.getByRole('menu', { name: '文字操作' })
}

const selectRange = (element: HTMLElement, start: number, end: number) => {
  const text = element.firstChild
  if (!text) throw new Error('缺少可选择文字')
  const range = document.createRange()
  range.setStart(text, start)
  range.setEnd(text, end)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
  act(() => document.dispatchEvent(new Event('selectionchange')))
}

describe('文字右键菜单', () => {
  afterEach(() => vi.restoreAllMocks())

  it('选中文字不再自动显示工具条或菜单', () => {
    render(<DocumentEditor value="正文" onChange={vi.fn()} />)

    selectText(screen.getByText('正文'))

    expect(
      screen.queryByRole('toolbar', { name: '文字工具' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('menu', { name: '文字操作' })).toBeNull()
  })

  it('选中文字后在选区内右键显示文字菜单并保留原选区', () => {
    render(<DocumentEditor value="正文内容" onChange={vi.fn()} />)
    const paragraph = screen.getByText('正文内容')
    selectRange(paragraph, 0, 2)
    const before = window.getSelection()?.toString()

    const menu = openTextMenu(paragraph)

    expect(menu).toHaveStyle({ position: 'fixed' })
    expect(window.getSelection()?.toString()).toBe(before)
    const bold = screen.getByRole('menuitem', { name: '加粗' })
    expect(bold).toBeInTheDocument()
    expect(bold).toHaveFocus()
    expect(document.activeElement).not.toBe(paragraph)
    expect(screen.getByRole('menuitem', { name: '剪切' })).toBeInTheDocument()
  })

  it('文字菜单打开后按 Enter 执行菜单项且不拆分正文，Esc 关闭并恢复选区', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="正文" onChange={onChange} />,
    )
    const paragraph = screen.getByText('正文')
    selectRange(paragraph, 0, 2)
    openTextMenu(paragraph)

    const bold = screen.getByRole('menuitem', { name: '加粗' })
    expect(bold).toHaveFocus()
    fireEvent.keyDown(bold, { key: 'ArrowDown' })
    const italic = screen.getByRole('menuitem', { name: '斜体' })
    expect(italic).toHaveFocus()
    fireEvent.keyDown(italic, { key: 'Enter' })

    expect(onChange).toHaveBeenLastCalledWith('*正文*')
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(1)
    expect(screen.getByRole('menu', { name: '文字操作' })).toBeInTheDocument()
    expect(italic).toHaveFocus()
    expect(window.getSelection()?.toString()).toBe('正文')

    fireEvent.keyDown(italic, { key: 'Escape' })
    expect(screen.queryByRole('menu', { name: '文字操作' })).toBeNull()
    expect(paragraph).toHaveFocus()
    expect(window.getSelection()?.toString()).toBe('正文')
  })

  it('右键不自动扩词，也不改变已有选区', () => {
    render(<DocumentEditor value="右键测试" onChange={vi.fn()} />)
    const paragraph = screen.getByText('右键测试')
    selectRange(paragraph, 0, 2)

    openTextMenu(paragraph)

    expect(window.getSelection()?.toString()).toBe('右键')
  })

  it('右键落在选区外时按目标块打开块菜单，并清除旧文字选区', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor value={'第一段\n\n第二段'} onChange={onChange} />,
    )
    const first = screen.getByText('第一段')
    selectText(first)

    const second = screen.getByText('第二段')
    fireEvent.contextMenu(second, { clientX: 30, clientY: 60 })

    expect(screen.queryByRole('menu', { name: '文字操作' })).toBeNull()
    expect(screen.getByRole('menu', { name: '块操作' })).toBeInTheDocument()
    expect(second.closest('[data-block-id]')).toHaveAttribute(
      'data-selected',
      'true',
    )
    expect(window.getSelection()?.rangeCount ?? 0).toBe(0)
  })

  it('格式开关保留选区并保持菜单打开，支持连续切换并显示激活态', () => {
    const onChange = vi.fn()
    render(<DocumentEditor value="正文" onChange={onChange} />)
    const paragraph = screen.getByText('正文')
    selectText(paragraph)
    openTextMenu(paragraph)

    const bold = screen.getByRole('menuitem', { name: '加粗' })
    expect(bold).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(bold)

    expect(onChange).toHaveBeenLastCalledWith('**正文**')
    expect(screen.getByRole('menu', { name: '文字操作' })).toBeInTheDocument()
    expect(
      screen.getByRole('menuitem', { name: '加粗' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(window.getSelection()?.toString()).toBe('正文')

    fireEvent.click(screen.getByRole('menuitem', { name: '斜体' }))
    expect(screen.getByRole('menu', { name: '文字操作' })).toBeInTheDocument()
    expect(
      screen.getByRole('menuitem', { name: '斜体' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      screen.getByRole('menuitem', { name: '加粗' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(window.getSelection()?.toString()).toBe('正文')
    expect(paragraph.querySelector('strong em, em strong')).not.toBeNull()

    fireEvent.click(screen.getByRole('menuitem', { name: '加粗' }))
    expect(
      screen.getByRole('menuitem', { name: '加粗' }),
    ).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('menu', { name: '文字操作' })).toBeInTheDocument()
  })

  it('段中部分选区连续应用多个格式后可逐个取消，不嵌套同名标签或残留空标签', () => {
    const onChange = vi.fn()
    render(<DocumentEditor value="甲乙丙丁" onChange={onChange} />)
    const paragraph = screen.getByText('甲乙丙丁')
    selectRange(paragraph, 1, 3)
    openTextMenu(paragraph)

    const toggle = (name: string) =>
      fireEvent.click(screen.getByRole('menuitem', { name }))

    toggle('加粗')
    expect(paragraph.innerHTML).toBe('甲<strong>乙丙</strong>丁')
    expect(screen.getByRole('menuitem', { name: '加粗' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(window.getSelection()?.toString()).toBe('乙丙')

    toggle('斜体')
    toggle('下划线')
    toggle('删除线')
    toggle('行内代码')

    const names = ['加粗', '斜体', '下划线', '删除线', '行内代码']
    names.forEach((name) => {
      expect(screen.getByRole('menuitem', { name })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
    })
    expect(paragraph.textContent).toBe('甲乙丙丁')
    expect(window.getSelection()?.toString()).toBe('乙丙')
    expect(
      Array.from(
        paragraph.querySelectorAll('strong,b,em,i,u,s,del,code'),
      ).every((element) => Boolean(element.textContent)),
    ).toBe(true)

    toggle('加粗')
    expect(screen.getByRole('menuitem', { name: '加粗' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(screen.getByRole('menuitem', { name: '斜体' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(paragraph.querySelector('strong,b')).toBeNull()
    expect(paragraph.textContent).toBe('甲乙丙丁')
    expect(window.getSelection()?.toString()).toBe('乙丙')

    toggle('加粗')
    expect(screen.getByRole('menuitem', { name: '加粗' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(paragraph.querySelectorAll('strong,b')).toHaveLength(1)
    expect(paragraph.querySelector('strong strong, strong b, b strong')).toBeNull()
    expect(
      Array.from(
        paragraph.querySelectorAll('strong,b,em,i,u,s,del,code'),
      ).every((element) => Boolean(element.textContent)),
    ).toBe(true)
    expect(onChange).toHaveBeenCalled()
  })

  it('跨内联标签的部分选区应用格式时不生成嵌套标签和空标签', () => {
    const onChange = vi.fn()
    render(<DocumentEditor value="甲**乙**丙丁" onChange={onChange} />)
    const paragraph = screen
      .getByText('乙')
      .closest('[data-editor-input]') as HTMLElement
    const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT)
    const textNodes: Node[] = []
    while (walker.nextNode()) textNodes.push(walker.currentNode)
    const strongText = textNodes[1]!
    const tailText = textNodes[2]!
    const range = document.createRange()
    range.setStart(strongText, 0)
    range.setEnd(tailText, 1)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    act(() => document.dispatchEvent(new Event('selectionchange')))

    openTextMenu(paragraph)
    fireEvent.click(screen.getByRole('menuitem', { name: '加粗' }))

    expect(paragraph.textContent).toBe('甲乙丙丁')
    expect(paragraph.querySelectorAll('strong')).toHaveLength(1)
    expect(paragraph.querySelector('strong')?.textContent).toBe('乙丙')
    expect(paragraph.querySelector('strong strong')).toBeNull()
    expect(
      Array.from(paragraph.querySelectorAll('strong,b')).every((element) =>
        Boolean(element.textContent),
      ),
    ).toBe(true)
    expect(screen.getByRole('menuitem', { name: '加粗' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('部分选区重复设置链接与取消链接不产生嵌套、重复或空标签', () => {
    const onChange = vi.fn()
    const prompt = vi.spyOn(window, 'prompt')
    render(<DocumentEditor value="甲乙丙丁" onChange={onChange} />)
    const paragraph = screen.getByText('甲乙丙丁')
    selectRange(paragraph, 1, 3)
    openTextMenu(paragraph)

    prompt.mockReturnValue('https://example.com/a')
    fireEvent.click(screen.getByRole('menuitem', { name: '设置链接' }))
    expect(paragraph.innerHTML).toBe(
      '甲<a href="https://example.com/a">乙丙</a>丁',
    )
    expect(screen.queryByRole('menu', { name: '文字操作' })).toBeNull()

    openTextMenu(paragraph)
    expect(screen.getByRole('menuitem', { name: '设置链接' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    prompt.mockReturnValue('https://example.com/b')
    fireEvent.click(screen.getByRole('menuitem', { name: '设置链接' }))
    expect(paragraph.querySelectorAll('a')).toHaveLength(1)
    expect(paragraph.querySelector('a')?.getAttribute('href')).toBe(
      'https://example.com/b',
    )
    expect(paragraph.querySelector('a a')).toBeNull()
    expect(paragraph.innerHTML).toBe(
      '甲<a href="https://example.com/b">乙丙</a>丁',
    )

    openTextMenu(paragraph)
    fireEvent.click(screen.getByRole('menuitem', { name: '取消链接' }))
    expect(paragraph.querySelector('a')).toBeNull()
    expect(paragraph.innerHTML).toBe('甲乙丙丁')
    expect(paragraph.querySelectorAll('*')).toHaveLength(0)
    expect(onChange).toHaveBeenLastCalledWith('甲乙丙丁')
  })

  it('部分选区覆盖已有链接时取消链接会完整移除该链接', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value={'[甲乙丙](https://example.com/a)'}
        onChange={onChange}
      />,
    )
    const link = screen.getByRole('link', { name: '甲乙丙' })
    selectRange(link, 0, 1)
    openTextMenu(link)

    expect(screen.getByRole('menuitem', { name: '设置链接' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    fireEvent.click(screen.getByRole('menuitem', { name: '取消链接' }))

    expect(screen.queryByRole('link')).toBeNull()
    expect(onChange).toHaveBeenLastCalledWith('甲乙丙')
  })

  it('点击菜单外部关闭文字菜单', () => {
    render(
      <>
        <button type="button">外部操作</button>
        <DocumentEditor value="正文" onChange={vi.fn()} />
      </>,
    )
    const paragraph = screen.getByText('正文')
    selectText(paragraph)
    openTextMenu(paragraph)

    fireEvent.pointerDown(screen.getByRole('button', { name: '外部操作' }))

    expect(screen.queryByRole('menu', { name: '文字操作' })).toBeNull()
    expect(window.getSelection()?.rangeCount).toBe(0)
  })

  it('设置链接和取消链接沿用现有校验流程', () => {
    const onChange = vi.fn()
    vi.spyOn(window, 'prompt').mockReturnValue('https://example.com/article')
    const { unmount } = render(
      <DocumentEditor value="正文" onChange={onChange} />,
    )
    const paragraph = screen.getByText('正文')
    selectText(paragraph)
    openTextMenu(paragraph)

    fireEvent.click(screen.getByRole('menuitem', { name: '设置链接' }))
    expect(onChange).toHaveBeenLastCalledWith(
      '[正文](https://example.com/article)',
    )
    expect(screen.queryByRole('menu', { name: '文字操作' })).toBeNull()

    unmount()
    render(
      <DocumentEditor
        value="[正文](https://example.com/article)"
        onChange={onChange}
      />,
    )
    const linked = screen.getByText('正文')
    selectText(linked)
    openTextMenu(linked)
    fireEvent.click(screen.getByRole('menuitem', { name: '取消链接' }))
    expect(onChange).toHaveBeenLastCalledWith('正文')
  })

  it('拒绝危险链接协议并保留文字菜单', () => {
    const onChange = vi.fn()
    vi.spyOn(window, 'prompt').mockReturnValue('javascript:alert(1)')
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => undefined)
    render(<DocumentEditor value="正文" onChange={onChange} />)
    const paragraph = screen.getByText('正文')
    selectText(paragraph)
    openTextMenu(paragraph)

    fireEvent.click(screen.getByRole('menuitem', { name: '设置链接' }))

    expect(onChange).not.toHaveBeenCalled()
    expect(alert).toHaveBeenCalledOnce()
    expect(screen.getByRole('menu', { name: '文字操作' })).toBeInTheDocument()
  })

  it('文字颜色和背景高亮复用预设色板', () => {
    const onChange = vi.fn()
    const { unmount } = render(
      <DocumentEditor value="正文" onChange={onChange} />,
    )
    let paragraph = screen.getByText('正文')
    selectText(paragraph)
    openTextMenu(paragraph)

    fireEvent.click(screen.getByRole('menuitem', { name: '文字颜色' }))
    const red = screen.getByRole('button', { name: '文字颜色 #dc2626' })
    fireEvent.click(red)
    expect(onChange).toHaveBeenLastCalledWith(
      '<span style="color:#dc2626">正文</span>',
    )

    unmount()
    render(<DocumentEditor value="正文" onChange={onChange} />)
    paragraph = screen.getByText('正文')
    selectText(paragraph)
    openTextMenu(paragraph)
    fireEvent.click(screen.getByRole('menuitem', { name: '背景高亮' }))
    fireEvent.click(screen.getByRole('button', { name: '背景高亮 #fef3c7' }))
    expect(onChange).toHaveBeenLastCalledWith(
      '<span style="background-color:#fef3c7">正文</span>',
    )
  })

  it('清除当前文字的行内格式', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value={'**<u><span style="color:#dc2626">正文</span></u>**'}
        onChange={onChange}
      />,
    )
    const paragraph = screen.getByText('正文')
    selectText(paragraph)
    openTextMenu(paragraph)

    fireEvent.click(screen.getByRole('menuitem', { name: '清除格式' }))

    expect(onChange).toHaveBeenLastCalledWith('正文')
  })

  it('清除跨多个行内节点的格式', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="**粗体** *斜体*" onChange={onChange} />,
    )
    const editable = container.querySelector<HTMLElement>('[data-editor-input]')!
    selectContents(editable)
    openTextMenu(editable)

    fireEvent.click(screen.getByRole('menuitem', { name: '清除格式' }))

    expect(onChange).toHaveBeenLastCalledWith('粗体 斜体')
  })

  it('Esc 关闭当前层，先收颜色面板再关菜单，并保留正文', () => {
    render(<DocumentEditor value="正文" onChange={vi.fn()} />)
    const paragraph = screen.getByText('正文')
    selectText(paragraph)
    const menu = openTextMenu(paragraph)

    fireEvent.click(screen.getByRole('menuitem', { name: '文字颜色' }))
    expect(
      screen.getByRole('button', { name: '文字颜色 #dc2626' }),
    ).toBeInTheDocument()

    fireEvent.keyDown(menu, { key: 'Escape' })
    expect(
      screen.queryByRole('button', { name: '文字颜色 #dc2626' }),
    ).toBeNull()
    expect(screen.getByRole('menu', { name: '文字操作' })).toBeInTheDocument()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu', { name: '文字操作' })).toBeNull()
    expect(screen.getByText('正文')).toBeInTheDocument()
  })

  it('输入法组合态 Esc 不关闭文字菜单', () => {
    render(<DocumentEditor value="正文" onChange={vi.fn()} />)
    const paragraph = screen.getByText('正文')
    selectText(paragraph)
    const menu = openTextMenu(paragraph)

    const composing = createEvent.keyDown(menu, {
      key: 'Escape',
      isComposing: true,
    })
    fireEvent(menu, composing)
    expect(composing.defaultPrevented).toBe(false)
    expect(screen.getByRole('menu', { name: '文字操作' })).toBeInTheDocument()

    fireEvent.keyDown(menu, { key: 'Escape' })
    expect(screen.queryByRole('menu', { name: '文字操作' })).toBeNull()
  })

  it('编辑器外选区和只读状态不显示文字菜单', () => {
    const { rerender } = render(
      <>
        <span>外部文字</span>
        <DocumentEditor value="正文" onChange={vi.fn()} />
      </>,
    )
    selectText(screen.getByText('外部文字'))
    expect(screen.queryByRole('menu')).toBeNull()

    rerender(<DocumentEditor value="正文" onChange={vi.fn()} readOnly />)
    fireEvent.contextMenu(screen.getByText('正文'), {
      clientX: 10,
      clientY: 10,
    })
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('宿主自定义色板替换颜色选项且危险色值被丢弃', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        colorSwatches={{
          text: ['red;background:url(x)', '#a7543a'],
          background: ['#fdf6e3'],
        }}
        onChange={onChange}
        value="正文"
      />,
    )
    const paragraph = screen.getByText('正文')
    selectText(paragraph)
    openTextMenu(paragraph)

    fireEvent.click(screen.getByRole('menuitem', { name: '文字颜色' }))
    expect(
      screen.queryByRole('button', { name: '文字颜色 #dc2626' }),
    ).toBeNull()
    expect(screen.queryByRole('button', { name: /url/ })).toBeNull()
    fireEvent.click(
      screen.getByRole('button', { name: '文字颜色 #a7543a' }),
    )

    expect(onChange).toHaveBeenLastCalledWith(
      '<span style="color:#a7543a">正文</span>',
    )
  })

  it('文字菜单支持复制和粘贴', async () => {
    const onChange = vi.fn()
    const writeText = vi.fn().mockResolvedValue(undefined)
    const readText = vi.fn().mockResolvedValue('替换')
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText, readText },
    })
    render(<DocumentEditor value="甲乙丙" onChange={onChange} />)
    const paragraph = screen.getByText('甲乙丙')
    selectRange(paragraph, 1, 2)
    openTextMenu(paragraph)

    fireEvent.click(screen.getByRole('menuitem', { name: '复制' }))
    expect(writeText).toHaveBeenCalledWith('乙')

    openTextMenu(paragraph)
    fireEvent.click(screen.getByRole('menuitem', { name: '粘贴' }))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(onChange).toHaveBeenLastCalledWith('甲替换丙')
  })

  it('文字菜单支持剪切并删除选区内容', async () => {
    const onChange = vi.fn()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    render(<DocumentEditor value="甲乙丙" onChange={onChange} />)
    const paragraph = screen.getByText('甲乙丙')
    selectRange(paragraph, 1, 2)
    openTextMenu(paragraph)

    fireEvent.click(screen.getByRole('menuitem', { name: '剪切' }))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(writeText).toHaveBeenCalledWith('乙')
    expect(onChange).toHaveBeenLastCalledWith('甲丙')
  })
})
