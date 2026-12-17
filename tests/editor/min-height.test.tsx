import { afterEach, describe, expect, it, vi } from 'vitest'

import { DocumentEditor, fireEvent, render } from '../helpers'

const mockLayout = (documentHeight: number, blockHeight: number) => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: HTMLElement) {
      const height = this.classList.contains('block-editor__document')
        ? documentHeight
        : this.classList.contains('block-editor__block')
          ? blockHeight
          : 0
      return {
        bottom: height,
        height,
        left: 0,
        right: 600,
        toJSON: () => undefined,
        top: 0,
        width: 600,
        x: 0,
        y: 0,
      }
    },
  )
}

const blockCount = (container: HTMLElement) =>
  container.querySelectorAll('.block-editor__block').length

describe('文档最小高度', () => {
  afterEach(() => vi.restoreAllMocks())

  it('不传 minHeight 时保持默认块数量与样式', () => {
    const { container } = render(
      <DocumentEditor value="甲" onChange={vi.fn()} />,
    )
    const documentSurface = container.querySelector<HTMLElement>(
      '.block-editor__document',
    )!
    expect(blockCount(container)).toBe(1)
    expect(documentSurface.style.minHeight).toBe('')
  })

  it('传入 minHeight 时设置最小高度并补齐空段落块', () => {
    mockLayout(800, 40)
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor minHeight={800} onChange={onChange} value="甲" />,
    )
    const documentSurface = container.querySelector<HTMLElement>(
      '.block-editor__document',
    )!
    expect(documentSurface.style.minHeight).toBe('800px')
    expect(blockCount(container)).toBe(20)
    expect(onChange).not.toHaveBeenCalled()

    const editables = container.querySelectorAll<HTMLElement>(
      '[data-editor-input]',
    )
    expect(editables).toHaveLength(20)
    editables[1].innerHTML = '乙'
    fireEvent.input(editables[1], { inputType: 'insertText', data: '乙' })
    expect(onChange).toHaveBeenLastCalledWith('甲\n\n乙')
  })

  it('内容已覆盖最小高度时不补空段落块', () => {
    mockLayout(800, 500)
    const { container } = render(
      <DocumentEditor minHeight={800} onChange={vi.fn()} value={'甲\n\n乙'} />,
    )
    expect(blockCount(container)).toBe(2)
  })

  it.each([
    ['readOnly', { readOnly: true }],
    ['disabled', { disabled: true }],
    ['阅读模式', { defaultMode: 'read' as const }],
  ])('%s 时不生成可编辑空段落块', (_, props) => {
    mockLayout(800, 40)
    const { container } = render(
      <DocumentEditor
        minHeight={800}
        onChange={vi.fn()}
        value="甲"
        {...props}
      />,
    )
    expect(blockCount(container)).toBe(1)
  })
})
