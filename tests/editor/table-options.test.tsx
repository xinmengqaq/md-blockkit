import { describe, expect, it, vi } from 'vitest'

import { DocumentEditor, render } from '../helpers'

const editorRoot = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('.block-editor')!

describe('表格尺寸参数', () => {
  it('数字 tableWidth 按 px 写入根节点变量', () => {
    const { container } = render(
      <DocumentEditor tableWidth={960} onChange={vi.fn()} value="表格" />,
    )
    const root = editorRoot(container)
    expect(root.style.getPropertyValue('--mbk-table-width')).toBe('960px')
    expect(root.style.getPropertyValue('--mbk-table-max-height')).toBe('')
  })

  it('字符串 tableWidth 原样写入根节点变量', () => {
    const { container } = render(
      <DocumentEditor tableWidth="80%" onChange={vi.fn()} value="表格" />,
    )
    expect(
      editorRoot(container).style.getPropertyValue('--mbk-table-width'),
    ).toBe('80%')
  })

  it('tableWidth 字符串去除首尾空白后原样写入', () => {
    const { container } = render(
      <DocumentEditor tableWidth="  1200px  " onChange={vi.fn()} value="表格" />,
    )
    expect(
      editorRoot(container).style.getPropertyValue('--mbk-table-width'),
    ).toBe('1200px')
  })

  it('tableMaxHeight 按 px 写入根节点变量', () => {
    const { container } = render(
      <DocumentEditor
        tableMaxHeight={420}
        onChange={vi.fn()}
        value="表格"
      />,
    )
    const root = editorRoot(container)
    expect(root.style.getPropertyValue('--mbk-table-max-height')).toBe('420px')
    expect(root.style.getPropertyValue('--mbk-table-width')).toBe('')
  })

  it('同时传入两个参数时都写入根节点变量', () => {
    const { container } = render(
      <DocumentEditor
        tableWidth={960}
        tableMaxHeight={420}
        onChange={vi.fn()}
        value="表格"
      />,
    )
    const root = editorRoot(container)
    expect(root.style.getPropertyValue('--mbk-table-width')).toBe('960px')
    expect(root.style.getPropertyValue('--mbk-table-max-height')).toBe('420px')
  })

  it('未传参数时不写对应变量', () => {
    const { container } = render(
      <DocumentEditor onChange={vi.fn()} value="表格" />,
    )
    const root = editorRoot(container)
    expect(root.style.getPropertyValue('--mbk-table-width')).toBe('')
    expect(root.getAttribute('style')).toBeNull()
    expect(root.style.getPropertyValue('--mbk-table-max-height')).toBe('')
  })

  it('非法值忽略且不写对应变量', () => {
    const invalidWidths = [0, -10, Number.NaN, Infinity, '', '   ']
    for (const tableWidth of invalidWidths) {
      const { container, unmount } = render(
        <DocumentEditor tableWidth={tableWidth} onChange={vi.fn()} value="表格" />,
      )
      expect(
        editorRoot(container).style.getPropertyValue('--mbk-table-width'),
      ).toBe('')
      unmount()
    }

    const invalidMaxHeights = [0, -10, Number.NaN, Infinity, undefined]
    for (const tableMaxHeight of invalidMaxHeights) {
      const { container, unmount } = render(
        <DocumentEditor
          tableMaxHeight={tableMaxHeight}
          onChange={vi.fn()}
          value="表格"
        />,
      )
      expect(
        editorRoot(container).style.getPropertyValue('--mbk-table-max-height'),
      ).toBe('')
      unmount()
    }
  })

  it('一组合法一组非法时只写有效变量', () => {
    const { container } = render(
      <DocumentEditor
        tableWidth={0}
        tableMaxHeight={420}
        onChange={vi.fn()}
        value="表格"
      />,
    )
    const root = editorRoot(container)
    expect(root.style.getPropertyValue('--mbk-table-width')).toBe('')
    expect(root.style.getPropertyValue('--mbk-table-max-height')).toBe('420px')
  })

  it('传入参数不触发 onChange', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        tableWidth={960}
        tableMaxHeight={420}
        onChange={onChange}
        value="表格"
      />,
    )
    expect(onChange).not.toHaveBeenCalled()
  })
})
