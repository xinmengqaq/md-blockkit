import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import { act, DocumentEditor, fireEvent, render, screen } from '../helpers'

beforeAll(async () => {
  await preloadEditorFeatures(['floating-overlays'])
})

const mockBlockRects = (container: HTMLElement) => {
  const topByIndex = [20, 80, 140, 200]
  const blocks = container.querySelectorAll<HTMLElement>('.block-editor__block')
  blocks.forEach((block, index) => {
    const top = topByIndex[index] ?? 20 + index * 60
    const height = 40
    vi.spyOn(block, 'getBoundingClientRect').mockReturnValue({
      left: 20,
      top,
      right: 220,
      bottom: top + height,
      width: 200,
      height,
      x: 20,
      y: top,
      toJSON: () => undefined,
    })
  })
}

const getHandles = () =>
  screen.getAllByRole('button', { name: '打开块工具' })

const getEditor = () => screen.getByLabelText('块状 Markdown 编辑器')

describe('块拖动排序', () => {
  afterEach(() => vi.restoreAllMocks())

  it('块柄点击仍打开菜单，超过阈值才进入拖动并显示落点', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value={'第一段\n\n第二段\n\n第三段'} onChange={onChange} />,
    )
    mockBlockRects(container)
    const handle = getHandles()[0]

    fireEvent.pointerDown(handle, {
      button: 0,
      pointerId: 1,
      clientX: 40,
      clientY: 40,
    })
    fireEvent.pointerMove(getEditor(), {
      pointerId: 1,
      clientX: 42,
      clientY: 42,
    })
    expect(container.querySelector('.block-editor__drop-target--drag')).toBeNull()
    fireEvent.pointerUp(getEditor(), {
      pointerId: 1,
      clientX: 42,
      clientY: 42,
    })
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.click(handle)
    expect(screen.getByRole('menu', { name: '块工具' })).toBeInTheDocument()
    expect(container.querySelector('.block-editor--block-dragging')).toBeNull()
  })

  it('拖到其他块之间应显示落点，释放后提交一次并可一步撤销', () => {
    const frames: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback)
      return frames.length
    })
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value={'第一段\n\n第二段\n\n第三段'} onChange={onChange} />,
    )
    mockBlockRects(container)
    const handle = getHandles()[0]

    fireEvent.pointerDown(handle, {
      button: 0,
      pointerId: 1,
      clientX: 40,
      clientY: 40,
    })
    fireEvent.pointerMove(getEditor(), {
      pointerId: 1,
      clientX: 40,
      clientY: 120,
    })

    expect(container.querySelector('.block-editor--block-dragging')).toBeInTheDocument()
    expect(container.querySelector('.block-editor__block.is-dragging')).toBeInTheDocument()
    const indicator = container.querySelector<HTMLElement>(
      '.block-editor__drop-target--drag',
    )
    expect(indicator).toHaveAttribute('data-drop-boundary', '2')
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.pointerUp(getEditor(), {
      pointerId: 1,
      clientX: 40,
      clientY: 120,
    })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('第二段\n\n第一段\n\n第三段')
    expect(container.querySelector('.block-editor__drop-target--drag')).toBeNull()
    expect(container.querySelector('.block-editor--block-dragging')).toBeNull()
    act(() => frames.splice(0).forEach((callback) => callback(0)))
    expect(screen.getByText('第一段')).toHaveFocus()

    fireEvent.click(handle)
    expect(screen.queryByRole('menu', { name: '块工具' })).toBeNull()

    fireEvent.keyDown(screen.getByText('第一段'), {
      key: 'z',
      ctrlKey: true,
    })
    expect(onChange).toHaveBeenLastCalledWith('第一段\n\n第二段\n\n第三段')
  })

  it('落在原位置释放不修改文档、不生成历史', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value={'第一段\n\n第二段\n\n第三段'} onChange={onChange} />,
    )
    mockBlockRects(container)
    const handle = getHandles()[0]

    fireEvent.pointerDown(handle, {
      button: 0,
      pointerId: 1,
      clientX: 40,
      clientY: 40,
    })
    fireEvent.pointerMove(getEditor(), {
      pointerId: 1,
      clientX: 40,
      clientY: 45,
    })
    expect(
      container.querySelector('.block-editor__drop-target--drag'),
    ).toHaveAttribute('data-drop-boundary', '1')
    fireEvent.pointerUp(getEditor(), {
      pointerId: 1,
      clientX: 40,
      clientY: 45,
    })

    expect(onChange).not.toHaveBeenCalled()
    expect(
      container.querySelector('.block-editor__drop-target--drag'),
    ).toBeNull()
    fireEvent.keyDown(screen.getByText('第一段'), {
      key: 'z',
      ctrlKey: true,
    })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('拖动中按 Esc 取消并阻止后续点击打开菜单', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value={'第一段\n\n第二段\n\n第三段'} onChange={onChange} />,
    )
    mockBlockRects(container)
    const handle = getHandles()[0]

    fireEvent.pointerDown(handle, {
      button: 0,
      pointerId: 1,
      clientX: 40,
      clientY: 40,
    })
    fireEvent.pointerMove(getEditor(), {
      pointerId: 1,
      clientX: 40,
      clientY: 120,
    })
    expect(
      container.querySelector('.block-editor__drop-target--drag'),
    ).toBeInTheDocument()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(
      container.querySelector('.block-editor__drop-target--drag'),
    ).toBeNull()
    expect(container.querySelector('.block-editor--block-dragging')).toBeNull()

    fireEvent.pointerUp(getEditor(), {
      pointerId: 1,
      clientX: 40,
      clientY: 120,
    })
    fireEvent.click(handle)
    expect(screen.queryByRole('menu', { name: '块工具' })).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('拖动中 pointercancel 取消且不修改文档', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value={'第一段\n\n第二段\n\n第三段'} onChange={onChange} />,
    )
    mockBlockRects(container)
    const handle = getHandles()[0]

    fireEvent.pointerDown(handle, {
      button: 0,
      pointerId: 1,
      clientX: 40,
      clientY: 40,
    })
    fireEvent.pointerMove(getEditor(), {
      pointerId: 1,
      clientX: 40,
      clientY: 120,
    })
    fireEvent.pointerCancel(getEditor(), { pointerId: 1 })

    expect(
      container.querySelector('.block-editor__drop-target--drag'),
    ).toBeNull()
    fireEvent.pointerUp(getEditor(), {
      pointerId: 1,
      clientX: 40,
      clientY: 120,
    })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('拖动已多选的块应成组移动并保留选区，可撤销', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'甲\n\n乙\n\n丙\n\n丁'}
        onChange={onChange}
      />,
    )
    mockBlockRects(container)
    let handles = getHandles()
    fireEvent.click(handles[0], { ctrlKey: true })
    fireEvent.click(handles[1], { ctrlKey: true })
    handles = getHandles()

    fireEvent.pointerDown(handles[0], {
      button: 0,
      pointerId: 2,
      clientX: 40,
      clientY: 40,
    })
    fireEvent.pointerMove(getEditor(), {
      pointerId: 2,
      clientX: 40,
      clientY: 190,
    })
    expect(
      container.querySelector('.block-editor__drop-target--drag'),
    ).toHaveAttribute('data-drop-boundary', '3')
    fireEvent.pointerUp(getEditor(), {
      pointerId: 2,
      clientX: 40,
      clientY: 190,
    })

    expect(onChange).toHaveBeenLastCalledWith('丙\n\n甲\n\n乙\n\n丁')
    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(2)
    expect(screen.getByLabelText('已选择 2 个块')).toHaveTextContent('2')

    fireEvent.keyDown(screen.getByText('丁'), {
      key: 'z',
      ctrlKey: true,
    })
    expect(onChange).toHaveBeenLastCalledWith('甲\n\n乙\n\n丙\n\n丁')
    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(2)
  })
})
