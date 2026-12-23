import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import {
  contextMenuMiddleware,
  submenuMiddleware,
} from '@/editor/toolbars/menuPositioning'
import {
  act,
  DocumentEditor,
  fireEvent,
  render,
  screen,
  within,
} from '../helpers'

beforeAll(async () => {
  await preloadEditorFeatures(['floating-overlays'])
})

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

const openTextMenu = (element: HTMLElement) => {
  fireEvent.contextMenu(element, { clientX: 40, clientY: 30 })
  return screen.getByRole('menu', { name: '文字操作' })
}

const rect = (left: number, top: number, width: number, height: number) =>
  ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  }) as DOMRect

describe('右键菜单焦点、Esc 与定位配置', () => {
  let restoreRangeRects: (() => void) | null = null
  const mockRangeRects = (rects: DOMRect[]) => {
    const original = Object.getOwnPropertyDescriptor(
      Range.prototype,
      'getClientRects',
    )
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value: () => rects as unknown as DOMRectList,
    })
    restoreRangeRects = () => {
      if (original) {
        Object.defineProperty(Range.prototype, 'getClientRects', original)
      } else {
        delete (Range.prototype as { getClientRects?: unknown }).getClientRects
      }
      restoreRangeRects = null
    }
  }

  afterEach(() => {
    vi.restoreAllMocks()
    restoreRangeRects?.()
    window.localStorage.clear()
  })

  it('文字菜单打开后聚焦首项，方向键导航，Esc 关闭并恢复文字选区', () => {
    render(<DocumentEditor value="正文内容" onChange={vi.fn()} />)
    const paragraph = screen.getByText('正文内容')
    selectRange(paragraph, 0, 2)

    openTextMenu(paragraph)

    const bold = screen.getByRole('menuitem', { name: '加粗' })
    const italic = screen.getByRole('menuitem', { name: '斜体' })
    const paste = screen.getByRole('menuitem', { name: '粘贴' })
    expect(bold).toHaveFocus()
    expect(document.activeElement).not.toBe(paragraph)
    expect(window.getSelection()?.toString()).toBe('正文')

    fireEvent.keyDown(bold, { key: 'ArrowDown' })
    expect(italic).toHaveFocus()
    fireEvent.keyDown(italic, { key: 'ArrowUp' })
    expect(bold).toHaveFocus()
    fireEvent.keyDown(bold, { key: 'End' })
    expect(paste).toHaveFocus()
    fireEvent.keyDown(paste, { key: 'Home' })
    expect(bold).toHaveFocus()

    fireEvent.keyDown(bold, { key: 'Escape' })
    expect(screen.queryByRole('menu', { name: '文字操作' })).toBeNull()
    expect(paragraph).toHaveFocus()
    expect(window.getSelection()?.toString()).toBe('正文')
  })

  it('文字选区右键落在 6px 安全边距内仍打开文字菜单并保留选区', () => {
    render(<DocumentEditor value="正文内容" onChange={vi.fn()} />)
    const paragraph = screen.getByText('正文内容')
    selectRange(paragraph, 0, 2)

    mockRangeRects([rect(100, 100, 60, 20)])

    // 距离选区右边缘 5px，仍在 6px 安全边距内。
    fireEvent.contextMenu(paragraph, { clientX: 165, clientY: 110 })

    expect(screen.getByRole('menu', { name: '文字操作' })).toBeInTheDocument()
    expect(screen.queryByRole('menu', { name: '块操作' })).toBeNull()
    expect(window.getSelection()?.toString()).toBe('正文')
  })

  it('文字选区右键超出安全边距时按目标块打开块菜单', () => {
    render(<DocumentEditor value="正文内容" onChange={vi.fn()} />)
    const paragraph = screen.getByText('正文内容')
    selectRange(paragraph, 0, 2)

    mockRangeRects([rect(100, 100, 60, 20)])

    fireEvent.contextMenu(paragraph, { clientX: 167, clientY: 110 })

    expect(screen.getByRole('menu', { name: '块操作' })).toBeInTheDocument()
    expect(screen.queryByRole('menu', { name: '文字操作' })).toBeNull()
    expect(window.getSelection()?.rangeCount ?? 0).toBe(0)
  })

  it('文字菜单按 Enter 执行当前菜单项而不是在正文新建段落', () => {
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
    expect(screen.getByRole('menu', { name: '文字操作' })).toBeInTheDocument()
    expect(italic).toHaveAttribute('aria-pressed', 'true')
    expect(italic).toHaveFocus()
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(1)
    expect(window.getSelection()?.toString()).toBe('正文')

    fireEvent.keyDown(italic, { key: 'Escape' })
    expect(screen.queryByRole('menu', { name: '文字操作' })).toBeNull()
    expect(paragraph).toHaveFocus()
    expect(window.getSelection()?.toString()).toBe('正文')
  })

  it('块菜单打开后聚焦首项，编辑器根节点不抢菜单 Escape 且保留块选区', () => {
    render(<DocumentEditor value="正文" onChange={vi.fn()} />)
    const paragraph = screen.getByText('正文')
    paragraph.focus()
    fireEvent.contextMenu(paragraph, { clientX: 40, clientY: 30 })

    const menu = screen.getByRole('menu', { name: '块操作' })
    expect(menu).toBeInTheDocument()
    const cut = screen.getByRole('menuitem', { name: '剪切' })
    expect(cut).toHaveFocus()
    fireEvent.keyDown(cut, { key: 'ArrowDown' })
    expect(screen.getByRole('menuitem', { name: '复制' })).toHaveFocus()

    paragraph.focus()
    fireEvent.keyDown(paragraph, { key: 'Escape' })
    expect(screen.queryByRole('menu', { name: '块操作' })).toBeNull()
    const block = paragraph.closest('[data-block-id]')!
    expect(block).toHaveClass('is-multi-selected')
    expect(block).toHaveAttribute('data-selected', 'true')
  })

  it('块菜单子菜单打开后聚焦子菜单首项并支持 Escape 逐层返回', () => {
    render(<DocumentEditor value={'第一段\n\n第二段'} onChange={vi.fn()} />)
    const handles = screen.getAllByRole('button', { name: '打开块工具' })
    fireEvent.click(handles[0], { ctrlKey: true })
    fireEvent.click(handles[1], { ctrlKey: true })
    fireEvent.contextMenu(screen.getByText('第一段'), {
      clientX: 40,
      clientY: 20,
    })

    const menu = screen.getByRole('menu', { name: '块选区操作' })
    expect(within(menu).getByRole('menuitem', { name: '剪切' })).toHaveFocus()
    const convertTrigger = within(menu).getByRole('menuitem', { name: '转换' })
    fireEvent.click(convertTrigger)
    const submenu = screen.getByRole('menu', { name: '批量转换' })
    expect(within(submenu).getAllByRole('menuitem')[0]).toHaveFocus()

    fireEvent.keyDown(submenu, { key: 'Escape' })
    expect(screen.queryByRole('menu', { name: '批量转换' })).toBeNull()
    expect(convertTrigger).toHaveFocus()
    expect(screen.getByRole('menu', { name: '块选区操作' })).toBeInTheDocument()
  })

  it('常用宫格和多选菜单按钮都提供完整 aria-label', () => {
    window.localStorage.setItem(
      'mbk:action-usage',
      JSON.stringify({
        version: 1,
        actions: {
          'convert:heading:2': { score: 2, lastUsedAt: Date.now() },
        },
      }),
    )
    render(<DocumentEditor value={'第一段\n\n第二段'} onChange={vi.fn()} />)
    fireEvent.contextMenu(screen.getByText('第一段'), {
      clientX: 40,
      clientY: 20,
    })

    const gridButton = screen.getByRole('menuitem', {
      name: '切换为二级标题',
    })
    expect(gridButton).toHaveAttribute('aria-label', '切换为二级标题')
    expect(gridButton).toHaveAttribute('title', '切换为二级标题')
    expect(gridButton).toHaveTextContent('二级标题')
    fireEvent.keyDown(genericMenuRoot(), { key: 'Escape' })
  })

  it('多选菜单与子菜单按钮 aria-label 与可见名称一致', () => {
    render(<DocumentEditor value={'第一段\n\n第二段'} onChange={vi.fn()} />)
    const handles = screen.getAllByRole('button', { name: '打开块工具' })
    fireEvent.click(handles[0], { ctrlKey: true })
    fireEvent.click(handles[1], { ctrlKey: true })
    fireEvent.contextMenu(screen.getByText('第一段'), {
      clientX: 40,
      clientY: 20,
    })

    const menu = screen.getByRole('menu', { name: '块选区操作' })
    for (const label of [
      '剪切',
      '复制',
      '创建副本',
      '移动',
      '转换',
      '格式',
      '删除',
    ]) {
      expect(within(menu).getByRole('menuitem', { name: label })).toHaveAttribute(
        'aria-label',
        label,
      )
    }
    fireEvent.click(within(menu).getByRole('menuitem', { name: '格式' }))
    const formatMenu = screen.getByRole('menu', { name: '批量格式' })
    for (const label of ['加粗', '斜体', '下划线', '删除线', '行内代码']) {
      expect(
        within(formatMenu).getByRole('menuitem', { name: label }),
      ).toHaveAttribute('aria-label', label)
    }
  })

  it('菜单定位中间件约束 8px 视口边距并在空间不足时限制高度', () => {
    expect(contextMenuMiddleware.map((item) => item.name)).toEqual([
      'offset',
      'flip',
      'shift',
      'size',
    ])
    expect(submenuMiddleware.map((item) => item.name)).toEqual([
      'offset',
      'flip',
      'shift',
      'size',
    ])
    const flipItem = contextMenuMiddleware.find((item) => item.name === 'flip')
    const shiftItem = contextMenuMiddleware.find((item) => item.name === 'shift')
    const sizeItem = contextMenuMiddleware.find((item) => item.name === 'size')
    const optionsOf = (item: { options?: unknown } | undefined) =>
      Array.isArray(item?.options) ? item?.options[0] : item?.options
    expect(optionsOf(flipItem)).toMatchObject({ padding: 8 })
    expect(optionsOf(shiftItem)).toMatchObject({ padding: 8, crossAxis: true })
    expect(optionsOf(sizeItem)).toMatchObject({ padding: 8 })

    const floating = document.createElement('div')
    const apply = (
      optionsOf(sizeItem) as {
        apply: (args: {
          availableHeight: number
          elements: { floating: HTMLElement }
        }) => void
      }
    ).apply
    apply({
      availableHeight: 120.8,
      elements: { floating },
    })
    expect(floating.style.maxHeight).toBe('120px')
    expect(floating.style.overflowY).toBe('auto')
    apply({
      availableHeight: 900,
      elements: { floating },
    })
    expect(floating.style.maxHeight).toBe('480px')
  })
})

function genericMenuRoot() {
  return screen.getByRole('menu', { name: '块操作' })
}
