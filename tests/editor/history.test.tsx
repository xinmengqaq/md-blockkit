import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { DocumentEditor, fireEvent, render, screen } from '../helpers'

import { preloadEditorFeatures } from '@/loader'

beforeAll(async () => {
  await preloadEditorFeatures(['code-block', 'table-block'])
})


const typeInput = (
  editable: HTMLElement,
  html: string,
  inputType = 'insertText',
) => {
  editable.innerHTML = html
  fireEvent.input(editable, { inputType })
}

const undo = (target: HTMLElement) =>
  fireEvent.keyDown(target, { key: 'z', ctrlKey: true })

const redo = (target: HTMLElement) =>
  fireEvent.keyDown(target, { key: 'z', ctrlKey: true, shiftKey: true })

describe('DocumentEditor', () => {
  afterEach(() => vi.restoreAllMocks())

  it('Ctrl 撤销和两种重做快捷键应恢复正文并保留编辑焦点', () => {
    const onChange = vi.fn()
    render(<DocumentEditor value="初始正文" onChange={onChange} />)
    const editable = screen.getByText('初始正文')
    editable.focus()
    editable.innerHTML = '修改正文'
    fireEvent.input(editable)

    expect(fireEvent.keyDown(editable, { key: 'z', ctrlKey: true })).toBe(false)
    expect(editable).toHaveTextContent('初始正文')
    expect(editable).toHaveFocus()

    expect(
      fireEvent.keyDown(editable, {
        key: 'z',
        ctrlKey: true,
        shiftKey: true,
      }),
    ).toBe(false)
    expect(editable).toHaveTextContent('修改正文')
    expect(editable).toHaveFocus()

    fireEvent.keyDown(editable, { key: 'z', ctrlKey: true })
    expect(fireEvent.keyDown(editable, { key: 'y', ctrlKey: true })).toBe(false)
    expect(editable).toHaveTextContent('修改正文')
    expect(editable).toHaveFocus()
  })

  it('Meta + Z 应使用编辑器历史并阻止浏览器默认撤销', () => {
    render(<DocumentEditor value="初始正文" onChange={vi.fn()} />)
    const editable = screen.getByText('初始正文')
    editable.focus()
    editable.innerHTML = '修改正文'
    fireEvent.input(editable)

    expect(fireEvent.keyDown(editable, { key: 'z', metaKey: true })).toBe(false)
    expect(editable).toHaveTextContent('初始正文')
    expect(editable).toHaveFocus()
  })
})

describe('连续输入与历史粒度', () => {
  afterEach(() => vi.restoreAllMocks())

  it('同一位置连续输入合并为一步撤销，onChange 每次输入都通知', () => {
    const onChange = vi.fn()
    render(<DocumentEditor value="甲" onChange={onChange} />)
    const editable = screen.getByText('甲')
    editable.focus()

    typeInput(editable, '甲乙')
    typeInput(editable, '甲乙丙')

    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenLastCalledWith('甲乙丙')

    undo(editable)
    expect(editable).toHaveTextContent('甲')
    redo(editable)
    expect(editable).toHaveTextContent('甲乙丙')
  })

  it('停顿超过 800ms 后开始新的撤销步骤', () => {
    let now = 1000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    render(<DocumentEditor value="甲" onChange={vi.fn()} />)
    const editable = screen.getByText('甲')
    editable.focus()

    typeInput(editable, '甲乙')
    now += 100
    typeInput(editable, '甲乙丙')
    now += 900
    typeInput(editable, '甲乙丙丁')

    undo(editable)
    expect(editable).toHaveTextContent('甲乙丙')
    undo(editable)
    expect(editable).toHaveTextContent('甲')
  })

  it('切换块后各自成步', () => {
    render(<DocumentEditor value={'甲\n\n乙'} onChange={vi.fn()} />)
    const [first, second] = screen.getAllByText(/^[甲乙]$/)
    first.focus()
    typeInput(first, '甲a')

    second.focus()
    typeInput(second, '乙b')

    undo(second)
    expect(first).toHaveTextContent('甲a')
    expect(second).toHaveTextContent('乙')
    undo(second)
    expect(first).toHaveTextContent('甲')
  })

  it('同一块内移动光标后不再合并到上一组', () => {
    render(<DocumentEditor value="甲" onChange={vi.fn()} />)
    const editable = screen.getByText('甲')
    editable.focus()
    typeInput(editable, '甲乙')
    fireEvent.mouseDown(editable)
    typeInput(editable, '甲乙丙')

    undo(editable)
    expect(editable).toHaveTextContent('甲乙')
    undo(editable)
    expect(editable).toHaveTextContent('甲')
  })

  it('粘贴结束输入组并单独成步', () => {
    render(<DocumentEditor value="甲" onChange={vi.fn()} />)
    const editable = screen.getByText('甲')
    editable.focus()
    typeInput(editable, '甲乙')
    typeInput(editable, '甲乙丙', 'insertFromPaste')

    undo(editable)
    expect(editable).toHaveTextContent('甲乙')
  })

  it('表格单元格连续输入合并，列宽拖动一次撤销且不减少 onChange 通知', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={onChange}
      />,
    )
    const cell = screen.getByText('A')
    cell.focus()
    typeInput(cell, 'A1')
    typeInput(cell, 'A12')
    undo(cell)
    expect(cell).toHaveTextContent('A')
    redo(cell)
    expect(cell).toHaveTextContent('A12')

    onChange.mockClear()
    const handle = screen.getByRole('separator', { name: '调整第 1 列宽度' })
    fireEvent.mouseDown(handle, { clientX: 100 })
    fireEvent.mouseMove(window, { clientX: 110 })
    fireEvent.mouseMove(window, { clientX: 120 })
    fireEvent.mouseMove(window, { clientX: 130 })
    fireEvent.mouseUp(window)
    expect(onChange).toHaveBeenCalledTimes(3)

    const editableCell = container.querySelector<HTMLElement>(
      '[data-table-cell-input]',
    )!
    undo(editableCell)
    expect(onChange).toHaveBeenLastCalledWith(
      expect.not.stringContaining('style="width:'),
    )
  })

  it('列宽拖动无位移和 Esc 取消不产生历史', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={onChange}
      />,
    )
    const handle = screen.getByRole('separator', { name: '调整第 1 列宽度' })
    fireEvent.mouseDown(handle, { clientX: 100 })
    fireEvent.mouseUp(window)

    fireEvent.mouseDown(handle, { clientX: 100 })
    fireEvent.mouseMove(window, { clientX: 130 })
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.mouseUp(window)

    const cell = screen.getByText('A')
    cell.focus()
    typeInput(cell, 'A1')
    undo(cell)
    expect(cell).toHaveTextContent('A')
    undo(cell)
    expect(cell).toHaveTextContent('A')
    expect(onChange).toHaveBeenLastCalledWith(
      '| A | B |\n| --- | --- |\n| C | D |',
    )
  })

  it('列宽拖回起点时不留历史', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={onChange}
      />,
    )
    const handle = screen.getByRole('separator', { name: '调整第 1 列宽度' })
    fireEvent.mouseDown(handle, { clientX: 100 })
    fireEvent.mouseMove(window, { clientX: 130 })
    fireEvent.mouseMove(window, { clientX: 100 })
    fireEvent.mouseUp(window)

    expect(onChange).toHaveBeenLastCalledWith(
      '| A | B |\n| --- | --- |\n| C | D |',
    )
    const cell = screen.getByText('A')
    cell.focus()
    typeInput(cell, 'A1')
    undo(cell)
    expect(cell).toHaveTextContent('A')
    undo(cell)
    expect(cell).toHaveTextContent('A')
  })

  it('Markdown 快捷转换作为一次操作只提交一次并可一步撤销', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="" onChange={onChange} />,
    )
    const paragraph = container.querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    paragraph.focus()
    typeInput(paragraph, '## ')

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('##')
    fireEvent.keyDown(screen.getByRole('heading', { level: 2 }), {
      key: 'z',
      ctrlKey: true,
    })
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull()
  })

  it('代码区 Ctrl+Z 只交给原生 textarea，不触发文档撤销', () => {
    render(
      <DocumentEditor
        value={'正文\n\n```ts\nconst a = 1\n```'}
        onChange={vi.fn()}
      />,
    )
    const paragraph = screen.getByText('正文')
    paragraph.focus()
    typeInput(paragraph, '正文改')

    const textarea = screen.getByLabelText('代码内容')
    const event = fireEvent.keyDown(textarea, { key: 'z', ctrlKey: true })
    expect(event).toBe(true)
    expect(paragraph).toHaveTextContent('正文改')

    undo(paragraph)
    expect(paragraph).toHaveTextContent('正文')
  })
})