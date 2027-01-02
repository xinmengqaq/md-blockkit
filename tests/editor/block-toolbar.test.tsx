import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import { DocumentEditor, fireEvent, render, screen, within } from '../helpers'

beforeAll(async () => {
  await preloadEditorFeatures(['floating-overlays', 'table-block', 'image-block', 'code-block'])
})

const openBlockMenu = (handle: HTMLElement) => {
  fireEvent.click(handle)
  return screen.getByRole('menu', { name: '块工具' })
}

const openSubmenu = (name: string) => {
  fireEvent.click(screen.getByRole('menuitem', { name }))
  return screen.getByRole('menu', { name })
}

const getBlockHandles = () =>
  screen.getAllByRole('button', { name: '打开块工具' })

describe('DocumentEditor', () => {
  afterEach(() => vi.restoreAllMocks())

  it('块旁加号应打开菜单并插入所选块', () => {
    render(<DocumentEditor value="正文" onChange={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: '在此块后插入' }))
    fireEvent.click(screen.getByRole('menuitem', { name: '二级标题' }))

    expect(screen.getByRole('heading', { level: 2 })).toBeInTheDocument()
  })

  it('选中块应显示分组块菜单并保持浮层定位', () => {
    const { container } = render(
      <DocumentEditor value="正文" onChange={vi.fn()} />,
    )
    const block = container.querySelector<HTMLElement>('.block-editor__block')!

    const menu = openBlockMenu(
      within(block).getByRole('button', { name: '打开块工具' }),
    )
    expect(menu).toBeInTheDocument()
    expect(menu).toHaveStyle({ position: 'fixed' })
    expect(container.querySelectorAll('.block-editor__block')).toHaveLength(1)
    expect(screen.getByRole('menuitem', { name: '创建副本' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: '移动' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: '转换' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: '插入' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: '删除块' })).toBeInTheDocument()

    openSubmenu('移动')
    expect(screen.getByRole('menuitem', { name: '上移块' })).toBeDisabled()
    expect(screen.getByRole('menuitem', { name: '下移块' })).toBeDisabled()
  })

  it('块工具应通过转换次级菜单切换块类型', () => {
    render(<DocumentEditor value="正文" onChange={vi.fn()} />)

    openBlockMenu(getBlockHandles()[0])
    openSubmenu('转换')
    fireEvent.click(screen.getByRole('menuitem', { name: '切换为二级标题' }))

    expect(
      screen.getByRole('heading', { level: 2, name: '正文' }),
    ).toBeInTheDocument()
  })

  it('再次选择当前块类型应切回段落并保留内容', () => {
    render(<DocumentEditor value="## 标题" onChange={vi.fn()} />)

    openBlockMenu(getBlockHandles()[0])
    openSubmenu('转换')
    fireEvent.click(screen.getByRole('menuitem', { name: '切换为二级标题' }))

    expect(screen.queryByRole('heading', { name: '标题' })).toBeNull()
    expect(screen.getByText('标题').tagName).toBe('P')
  })

  it('块工具应支持移动、复制和删除块', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value={'第一段\n\n第二段'} onChange={onChange} />,
    )

    const openFirstBlockMenu = () => {
      const firstBlock = container.querySelectorAll<HTMLElement>(
        '.block-editor__block',
      )[0]
      return openBlockMenu(
        within(firstBlock).getByRole('button', { name: '打开块工具' }),
      )
    }

    openFirstBlockMenu()
    openSubmenu('移动')
    fireEvent.click(screen.getByRole('menuitem', { name: '下移块' }))
    expect(onChange).toHaveBeenLastCalledWith('第二段\n\n第一段')

    openFirstBlockMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: '创建副本' }))
    expect(onChange).toHaveBeenLastCalledWith('第二段\n\n第二段\n\n第一段')

    openFirstBlockMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: '删除块' }))
    expect(onChange).toHaveBeenLastCalledWith('第二段\n\n第一段')
  })

  it('文档只有一个空段落时块工具应禁止删除', () => {
    render(<DocumentEditor value="" onChange={vi.fn()} />)

    openBlockMenu(getBlockHandles()[0])

    expect(screen.getByRole('menuitem', { name: '删除块' })).toBeDisabled()
  })

  it('块工具应支持在当前块后插入语义块', () => {
    render(<DocumentEditor value="正文" onChange={vi.fn()} />)

    openBlockMenu(getBlockHandles()[0])
    openSubmenu('插入')
    fireEvent.click(screen.getByRole('menuitem', { name: '插入代码块' }))

    expect(screen.getByLabelText('代码内容')).toBeInTheDocument()
  })

  it('Esc 应逐层退出菜单并把焦点回到原入口', () => {
    render(<DocumentEditor value="正文" onChange={vi.fn()} />)
    const handle = getBlockHandles()[0]
    openBlockMenu(handle)

    openSubmenu('转换')
    expect(screen.getByRole('menuitem', { name: '切换为段落' })).toHaveFocus()

    fireEvent.keyDown(
      screen.getByRole('menuitem', { name: '切换为段落' }),
      { key: 'Escape' },
    )
    expect(screen.queryByRole('menu', { name: '转换' })).toBeNull()
    expect(screen.getByRole('menu', { name: '块工具' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: '转换' })).toHaveFocus()

    fireEvent.keyDown(
      screen.getByRole('menuitem', { name: '转换' }),
      { key: 'Escape' },
    )
    expect(screen.queryByRole('menu', { name: '块工具' })).toBeNull()
    expect(handle).toHaveFocus()
  })

  it('键盘可在菜单和次级菜单间移动并执行命令', () => {
    const onChange = vi.fn()
    render(<DocumentEditor value="正文" onChange={onChange} />)
    const handle = getBlockHandles()[0]
    openBlockMenu(handle)

    expect(screen.getByRole('menuitem', { name: '创建副本' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('menu', { name: '块工具' }), {
      key: 'ArrowDown',
    })
    expect(screen.getByRole('menuitem', { name: '移动' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('menu', { name: '块工具' }), {
      key: 'ArrowDown',
    })
    const convert = screen.getByRole('menuitem', { name: '转换' })
    expect(convert).toHaveFocus()
    fireEvent.keyDown(convert, { key: 'ArrowRight' })
    expect(screen.getByRole('menuitem', { name: '切换为段落' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('menu', { name: '转换' }), {
      key: 'ArrowDown',
    })
    fireEvent.keyDown(screen.getByRole('menu', { name: '转换' }), {
      key: 'ArrowDown',
    })
    const heading2 = screen.getByRole('menuitem', { name: '切换为二级标题' })
    expect(heading2).toHaveFocus()
    fireEvent.click(heading2)
    expect(
      screen.getByRole('heading', { level: 2, name: '正文' }),
    ).toBeInTheDocument()
  })

  it('非空表格和图片的转换项应禁用并说明原因，不静默清空内容', () => {
    const onChange = vi.fn()
    const { unmount } = render(
      <DocumentEditor value={'| A |\n| --- |'} onChange={onChange} />,
    )
    openBlockMenu(getBlockHandles()[0])
    openSubmenu('转换')
    const tableConvert = screen.getByRole('menuitem', {
      name: /切换为段落/,
    })
    expect(tableConvert).toBeDisabled()
    expect(tableConvert).toHaveAttribute(
      'aria-label',
      expect.stringContaining('表格内容无法保留'),
    )
    expect(within(tableConvert).getByText('表格内容无法保留')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
    unmount()

    render(
      <DocumentEditor
        value="![图](https://example.com/a.png)"
        onChange={onChange}
      />,
    )
    openBlockMenu(getBlockHandles()[0])
    openSubmenu('转换')
    const imageConvert = screen.getByRole('menuitem', {
      name: /切换为段落/,
    })
    expect(imageConvert).toBeDisabled()
    expect(imageConvert).toHaveAttribute(
      'aria-label',
      expect.stringContaining('图片内容无法保留'),
    )
    expect(onChange).not.toHaveBeenCalled()
  })

  it('Alt+方向键仍可通过键盘移动当前块', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor value={'第一段\n\n第二段'} onChange={onChange} />,
    )
    const second = screen.getByText('第二段')
    second.focus()

    fireEvent.keyDown(second, { key: 'ArrowUp', altKey: true })

    expect(onChange).toHaveBeenLastCalledWith('第二段\n\n第一段')
  })
})
