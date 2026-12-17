import { afterEach, describe, expect, it, vi } from 'vitest'

import { act, DocumentEditor, fireEvent, render, screen } from '../helpers'

describe('DocumentEditor', () => {
  afterEach(() => vi.restoreAllMocks())

  it('右键表格应显示表格工具浮窗', () => {
    render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={vi.fn()}
      />,
    )

    fireEvent.contextMenu(screen.getByText('A'))

    expect(screen.getByRole('menu', { name: '表格工具' })).toBeInTheDocument()
    expect(screen.getByText('A').closest('th')).not.toHaveClass('is-selected')
  })

  it('单击单元格不显示选中框，Shift + 点击才选择多单元格范围', () => {
    const { container } = render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={vi.fn()}
      />,
    )
    const cellA = screen.getByText('A').closest('th')!
    const cellB = screen.getByText('B').closest('th')!

    fireEvent.click(cellA)
    expect(cellA).not.toHaveClass('is-selected')
    expect(container.querySelectorAll('.is-selected')).toHaveLength(0)

    fireEvent.click(cellB, { shiftKey: true })
    expect(cellA).toHaveClass('is-selected')
    expect(cellB).toHaveClass('is-selected')
  })

  it('单元格内选择文字时清除单元格范围选区', () => {
    const { container } = render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={vi.fn()}
      />,
    )
    const cellA = screen.getByText('A').closest('th')!
    const cellB = screen.getByText('B').closest('th')!
    fireEvent.click(cellA)
    fireEvent.click(cellB, { shiftKey: true })
    expect(cellA).toHaveClass('is-selected')

    const text = screen.getByText('A').firstChild!
    const range = document.createRange()
    range.setStart(text, 0)
    range.setEnd(text, 1)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
    fireEvent(document, new Event('selectionchange'))

    expect(cellA).not.toHaveClass('is-selected')
    expect(container.querySelector('.is-selected')).not.toBeInTheDocument()
  })

  it('表格单元格内选中文字后右键选区内打开文字菜单', () => {
    render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={vi.fn()}
      />,
    )
    const cell = screen.getByText('A')
    const text = cell.firstChild!
    const range = document.createRange()
    range.setStart(text, 0)
    range.setEnd(text, 1)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)

    fireEvent.contextMenu(cell, { clientX: 20, clientY: 20 })

    expect(screen.getByRole('menu', { name: '文字操作' })).toBeInTheDocument()
    expect(
      screen.queryByRole('menu', { name: '表格工具' }),
    ).not.toBeInTheDocument()
  })

  it('表格单元格内选中文字后右键选区外打开表格菜单并清除文字选区', () => {
    render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={vi.fn()}
      />,
    )
    const cellA = screen.getByText('A')
    const text = cellA.firstChild!
    const range = document.createRange()
    range.setStart(text, 0)
    range.setEnd(text, 1)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)

    const cellB = screen.getByText('B')
    fireEvent.contextMenu(cellB, { clientX: 20, clientY: 20 })

    expect(
      screen.getByRole('menu', { name: '表格工具' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('menu', { name: '文字操作' }),
    ).not.toBeInTheDocument()
    expect(window.getSelection()?.rangeCount ?? 0).toBe(0)
    expect(cellB.closest('th')).not.toHaveClass('is-selected')
  })

  it('表格多单元格范围右键作用于整个范围并保留目标单元格', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={onChange}
      />,
    )
    const cellA = screen.getByText('A').closest('th')!
    const cellB = screen.getByText('B').closest('th')!
    fireEvent.click(cellA)
    fireEvent.click(cellB, { shiftKey: true })

    fireEvent.contextMenu(screen.getByText('A'))
    expect(cellA).toHaveClass('is-selected')
    expect(cellB).toHaveClass('is-selected')
    fireEvent.click(screen.getByRole('menuitem', { name: '清空单元格' }))

    expect(screen.queryByText('A')).not.toBeInTheDocument()
    expect(screen.queryByText('B')).not.toBeInTheDocument()
    expect(onChange).toHaveBeenLastCalledWith(
      expect.stringContaining('|  |  |'),
    )
  })

  it('点击表格外部或焦点离开表格时清空单元格范围选区', () => {
    const { container } = render(
      <>
        <button type="button">外部操作</button>
        <DocumentEditor
          value={'| A | B |\n| --- | --- |\n| C | D |'}
          onChange={vi.fn()}
        />
      </>,
    )
    const cellA = screen.getByText('A').closest('th')!
    const cellB = screen.getByText('B').closest('th')!
    fireEvent.click(cellA)
    fireEvent.click(cellB, { shiftKey: true })
    expect(container.querySelectorAll('.is-selected')).toHaveLength(2)

    fireEvent.pointerDown(screen.getByRole('button', { name: '外部操作' }))
    expect(container.querySelectorAll('.is-selected')).toHaveLength(0)

    fireEvent.click(cellA)
    fireEvent.click(cellB, { shiftKey: true })
    expect(container.querySelectorAll('.is-selected')).toHaveLength(2)
    fireEvent.blur(container.querySelector('.block-editor__table-wrap')!, {
      relatedTarget: screen.getByRole('button', { name: '外部操作' }),
    })
    expect(container.querySelectorAll('.is-selected')).toHaveLength(0)
  })

  it('点击表格工具外部或按 Escape 时应关闭表格工具浮窗', () => {
    render(
      <>
        <button type="button">外部操作</button>
        <DocumentEditor
          value={'| A | B |\n| --- | --- |\n| C | D |'}
          onChange={vi.fn()}
        />
      </>,
    )
    const outside = screen.getByRole('button', { name: '外部操作' })

    fireEvent.contextMenu(screen.getByText('A'))
    fireEvent.pointerDown(outside)
    expect(
      screen.queryByRole('menu', { name: '表格工具' }),
    ).not.toBeInTheDocument()

    fireEvent.contextMenu(screen.getByText('A'))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(
      screen.queryByRole('menu', { name: '表格工具' }),
    ).not.toBeInTheDocument()
  })

  it('Tab 和 Shift + Tab 应在表格单元格间移动焦点', () => {
    render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={vi.fn()}
      />,
    )
    const first = screen.getByText('A')
    const second = screen.getByText('B')
    first.focus()

    fireEvent.keyDown(first, { key: 'Tab' })
    expect(second).toHaveFocus()

    fireEvent.keyDown(second, { key: 'Tab', shiftKey: true })
    expect(first).toHaveFocus()
  })

  it.each([
    ['插入上方行', 3, 2],
    ['插入下方行', 3, 2],
    ['插入左侧列', 2, 3],
    ['插入右侧列', 2, 3],
    ['删除当前行', 1, 2],
    ['删除当前列', 2, 1],
  ])('表格工具执行%s后应更新表格结构', (action, rows, columns) => {
    const { container } = render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={vi.fn()}
      />,
    )
    fireEvent.contextMenu(screen.getByText('C'))

    fireEvent.click(screen.getByRole('menuitem', { name: action }))

    expect(container.querySelectorAll('.block-editor__table tr')).toHaveLength(
      rows,
    )
    expect(
      container.querySelectorAll('.block-editor__table tr')[0].children,
    ).toHaveLength(columns)
  })

  it('连续单元格应支持合并和拆分', () => {
    const onChange = vi.fn()
    const { unmount } = render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={onChange}
      />,
    )
    fireEvent.click(screen.getByText('A'))
    fireEvent.click(screen.getByText('B'), { shiftKey: true })
    fireEvent.contextMenu(screen.getByText('B'))

    fireEvent.click(screen.getByRole('menuitem', { name: '合并单元格' }))

    expect(screen.getByText('A').closest('th')).toHaveAttribute('colspan', '2')
    expect(onChange).toHaveBeenLastCalledWith(
      expect.stringContaining('colspan="2"'),
    )

    unmount()
    const { container: splitContainer } = render(
      <DocumentEditor
        value={
          '<table><thead><tr><th colspan="2">A</th></tr></thead><tbody><tr><td>C</td><td>D</td></tr></tbody></table>'
        }
        onChange={onChange}
      />,
    )
    fireEvent.contextMenu(screen.getByText('A'))
    fireEvent.click(screen.getByRole('menuitem', { name: '拆分单元格' }))

    expect(
      splitContainer.querySelectorAll('.block-editor__table tr')[0].children,
    ).not.toHaveLength(1)
  })

  it('表格工具应支持表头、对齐和清空内容', () => {
    const onChange = vi.fn()
    const { container, unmount } = render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={onChange}
      />,
    )
    fireEvent.contextMenu(screen.getByText('A'))
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: '表头' }))
    expect(
      container.querySelector('.block-editor__table th'),
    ).not.toBeInTheDocument()

    unmount()
    render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={onChange}
      />,
    )
    fireEvent.contextMenu(screen.getByText('C'))
    fireEvent.click(screen.getByRole('menuitemradio', { name: '居中对齐' }))
    expect(screen.getByText('C').closest('td')).toHaveStyle({
      textAlign: 'center',
    })

    fireEvent.contextMenu(screen.getByText('C'))
    fireEvent.click(screen.getByRole('menuitem', { name: '清空单元格' }))
    expect(screen.queryByText('C')).not.toBeInTheDocument()
  })

  it('删除表格后应保留可编辑空段落', () => {
    const { container } = render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={vi.fn()}
      />,
    )
    fireEvent.contextMenu(screen.getByText('A'))

    fireEvent.click(screen.getByRole('menuitem', { name: '删除表格' }))

    expect(
      container.querySelector('.block-editor__table'),
    ).not.toBeInTheDocument()
    expect(
      container.querySelector('.block-editor__paragraph'),
    ).toBeInTheDocument()
  })

  it('只为当前单元格显示两个加号，鼠标和焦点离开后隐藏', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={onChange}
      />,
    )
    expect(container.querySelectorAll('.block-editor__table-edge-button')).toHaveLength(0)

    const cell = screen.getByText('C').closest('td')!
    fireEvent.mouseEnter(cell)
    const buttons = container.querySelectorAll('.block-editor__table-edge-button')
    expect(buttons).toHaveLength(2)
    expect(
      screen.getByRole('button', { name: '在第 2 行下方插入' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: '在第 1 列右侧插入' }),
    ).toBeInTheDocument()

    const wrap = container.querySelector('.block-editor__table-wrap')!
    fireEvent.mouseLeave(wrap)
    expect(
      container.querySelectorAll('.block-editor__table-edge-button'),
    ).toHaveLength(0)

    const editable = screen.getByText('C')
    fireEvent.focus(editable)
    expect(
      container.querySelectorAll('.block-editor__table-edge-button'),
    ).toHaveLength(2)
    const outside = document.createElement('button')
    document.body.append(outside)
    fireEvent.blur(editable, { relatedTarget: outside })
    outside.remove()
    expect(
      container.querySelectorAll('.block-editor__table-edge-button'),
    ).toHaveLength(0)
  })

  it('当前单元格的加号应在下方插入行、右侧插入列', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={onChange}
      />,
    )
    fireEvent.mouseEnter(screen.getByText('A').closest('th')!)
    fireEvent.click(
      screen.getByRole('button', { name: '在第 1 行下方插入' }),
    )
    expect(container.querySelectorAll('.block-editor__table tr')).toHaveLength(
      3,
    )

    fireEvent.mouseEnter(screen.getByText('A').closest('th')!)
    fireEvent.click(
      screen.getByRole('button', { name: '在第 1 列右侧插入' }),
    )
    expect(
      container.querySelectorAll('.block-editor__table tr')[0].children,
    ).toHaveLength(3)
  })

  it('不等宽列的列宽手柄按真实列边界定位，并在横向滚动后更新', () => {
    const { container } = render(
      <DocumentEditor
        value={'| A | B | C |\n| --- | --- | --- |\n| D | E | F |'}
        onChange={vi.fn()}
      />,
    )
    const scroll = container.querySelector<HTMLElement>(
      '.block-editor__table-scroll',
    )!
    const makeRect = (left: number, top: number, width: number, height: number) =>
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
    vi.spyOn(scroll, 'getBoundingClientRect').mockReturnValue(
      makeRect(100, 100, 400, 120),
    )
    const widths = [80, 120, 180]
    const rows = Array.from(container.querySelectorAll('tr'))
    const mockCells = (offset: number) => {
      rows.forEach((row) => {
        let left = 100 - offset
        Array.from(row.children).forEach((cell, index) => {
          vi.spyOn(
            cell as HTMLElement,
            'getBoundingClientRect',
          ).mockReturnValue(makeRect(left, 100, widths[index]!, 40))
          left += widths[index]!
        })
      })
    }
    mockCells(0)
    act(() => window.dispatchEvent(new Event('resize')))

    const handles = Array.from(
      container.querySelectorAll<HTMLElement>(
        '.block-editor__table-resize-handle',
      ),
    )
    expect(handles.map((handle) => handle.style.left)).toEqual([
      '80px',
      '200px',
      '380px',
    ])

    mockCells(100)
    act(() => {
      scroll.dispatchEvent(new Event('scroll'))
    })
    expect(handles[0]?.style.visibility).toBe('hidden')
    expect(handles[1]?.style.left).toBe('100px')
    expect(handles[2]?.style.left).toBe('280px')
  })

  it('合并单元格表格的列宽手柄仍按真实列边界定位', () => {
    const { container } = render(
      <DocumentEditor
        value={
          '<table><tbody><tr><td rowspan="2">A</td><td>B</td></tr><tr><td>C</td></tr></tbody></table>'
        }
        onChange={vi.fn()}
      />,
    )
    const scroll = container.querySelector<HTMLElement>(
      '.block-editor__table-scroll',
    )!
    const makeRect = (left: number, top: number, width: number, height: number) =>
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
    vi.spyOn(scroll, 'getBoundingClientRect').mockReturnValue(
      makeRect(0, 0, 300, 100),
    )
    const cells = Array.from(
      container.querySelectorAll<HTMLTableCellElement>('td'),
    )
    // 第一行 A(rowspan=2) 80px, B 120px；第二行只有 C，逻辑列从第 2 列开始。
    vi.spyOn(cells[0]!, 'getBoundingClientRect').mockReturnValue(
      makeRect(0, 0, 80, 80),
    )
    vi.spyOn(cells[1]!, 'getBoundingClientRect').mockReturnValue(
      makeRect(80, 0, 120, 40),
    )
    vi.spyOn(cells[2]!, 'getBoundingClientRect').mockReturnValue(
      makeRect(80, 40, 120, 40),
    )
    act(() => window.dispatchEvent(new Event('resize')))

    const handles = Array.from(
      container.querySelectorAll<HTMLElement>(
        '.block-editor__table-resize-handle',
      ),
    )
    expect(handles.map((handle) => handle.style.left)).toEqual([
      '80px',
      '200px',
    ])
  })

  it('拖动表格列宽手柄不应启动块选区或产生块选中', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={onChange}
      />,
    )
    const editor = screen.getByLabelText('块状 Markdown 编辑器')
    const block = container.querySelector<HTMLElement>('[data-block-id]')!
    const capture = vi.fn()
    editor.setPointerCapture = capture
    vi.spyOn(block, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 500,
      bottom: 200,
      width: 500,
      height: 200,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect)
    const handle = screen.getByRole('separator', {
      name: '调整第 1 列宽度',
    })

    fireEvent.pointerDown(handle, {
      button: 0,
      pointerId: 1,
      clientX: 10,
      clientY: 10,
    })
    expect(capture).not.toHaveBeenCalled()
    fireEvent.pointerMove(editor, {
      pointerId: 1,
      clientX: 200,
      clientY: 150,
    })
    expect(
      container.querySelector('.block-editor__selection-rect'),
    ).toBeNull()
    fireEvent.pointerUp(editor, {
      pointerId: 1,
      clientX: 200,
      clientY: 150,
    })

    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(0)
    expect(
      screen.queryByRole('toolbar', { name: '批量块工具' }),
    ).toBeNull()

    fireEvent.mouseDown(handle, { clientX: 100 })
    fireEvent.mouseMove(window, { clientX: 180 })
    fireEvent.mouseUp(window)
    expect(onChange).toHaveBeenLastCalledWith(
      expect.stringContaining('style="width:240px"'),
    )
    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(0)
  })

  it('表格右侧插入列与列宽拖拽应更新结构化数据', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={onChange}
      />,
    )

    fireEvent.mouseEnter(screen.getByText('A').closest('th')!)
    fireEvent.click(
      screen.getByRole('button', { name: '在第 1 列右侧插入' }),
    )
    expect(
      container.querySelectorAll('.block-editor__table tr')[0].children,
    ).toHaveLength(3)

    const resizeHandle = screen.getByRole('separator', {
      name: '调整第 1 列宽度',
    })
    fireEvent.mouseDown(resizeHandle, { clientX: 100 })
    fireEvent.mouseMove(window, { clientX: 180 })
    fireEvent.mouseUp(window)
    expect(onChange).toHaveBeenLastCalledWith(
      expect.stringContaining('style="width:240px"'),
    )
  })
})
