/// <reference types="node" />
import { readFileSync } from 'node:fs'

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { act, DocumentEditor, fireEvent, render, screen, within } from '../helpers'

import { preloadEditorFeatures } from '@/loader'

beforeAll(async () => {
  await preloadEditorFeatures(['image-block', 'table-block', 'image-upload'])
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

const getCaretOffset = (element: HTMLElement) => {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (!element.contains(range.startContainer)) return null
  const before = document.createRange()
  before.selectNodeContents(element)
  before.setEnd(range.startContainer, range.startOffset)
  return before.toString().length
}

describe('块旁插入入口', () => {
  afterEach(() => vi.restoreAllMocks())

  it('首块前入口只在自身 hover/focus 或展开时显示，不与块后入口同时出现', () => {
    const layoutCss = readFileSync('src/editor/styles/layout.css', 'utf8')
    expect(layoutCss).not.toMatch(
      /\.block-editor__block:hover\s*>\s*\.block-editor__insert-button\s*,/,
    )
    expect(layoutCss).toMatch(
      /\.block-editor__insert-button--before:hover/,
    )
    expect(layoutCss).toMatch(
      /\.block-editor__insert-button--before:focus-visible/,
    )
    expect(layoutCss).toMatch(
      /\.block-editor__insert-button--before\[aria-expanded='true'\]/,
    )
    expect(layoutCss).toMatch(
      /\.block-editor__block:has\(> \.block-editor__insert-button--before:hover\)[\s\S]*?opacity: 0/,
    )
  })

  it('首块前入口应插入到首块之前并把光标放到新块', () => {
    const frames = mockFrames()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="原文" onChange={onChange} />,
    )

    fireEvent.click(screen.getByRole('button', { name: '在此块前插入' }))
    fireEvent.click(screen.getByRole('menuitem', { name: '二级标题' }))
    act(() => frames.splice(0).forEach((callback) => callback(0)))

    const blocks = container.querySelectorAll<HTMLElement>(
      '.block-editor__block',
    )
    expect(blocks).toHaveLength(2)
    expect(blocks[0]).toContainElement(
      screen.getByRole('heading', { level: 2 }),
    )
    expect(screen.getByText('原文').closest('[data-block-id]')).toBe(blocks[1])
    expect(onChange).toHaveBeenLastCalledWith('## \n\n原文')
    expect(screen.getByRole('heading', { level: 2 })).toHaveFocus()
  })

  it('两张图片之间、表格前后和分割线旁都能通过块旁入口插入', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={
          '![图一](https://example.com/1.png)\n\n![图二](https://example.com/2.png)\n\n---\n\n| A |\n| --- |\n\n正文'
        }
        onChange={onChange}
      />,
    )
    const blocks = Array.from(
      container.querySelectorAll<HTMLElement>('.block-editor__block'),
    )
    expect(blocks).toHaveLength(5)
    blocks.slice(1).forEach((block) => {
      expect(
        within(block).getByRole('button', { name: '在此块后插入' }),
      ).toBeInTheDocument()
    })
    expect(
      within(blocks[0]).getByRole('button', { name: '在此块前插入' }),
    ).toBeInTheDocument()
    expect(
      within(blocks[0]).getByRole('button', { name: '在此块后插入' }),
    ).toBeInTheDocument()

    fireEvent.click(
      within(blocks[0]).getByRole('button', { name: '在此块后插入' }),
    )
    fireEvent.click(screen.getByRole('menuitem', { name: '段落' }))

    const nextBlocks = container.querySelectorAll<HTMLElement>(
      '.block-editor__block',
    )
    expect(nextBlocks).toHaveLength(6)
    expect(nextBlocks[1]).toContainElement(
      container.querySelectorAll<HTMLElement>('[data-editor-input]')[0],
    )
    expect(nextBlocks[2]).toContainElement(
      screen.getByRole('img', { name: '图二' }),
    )
    expect(onChange).toHaveBeenLastCalledWith(
      expect.stringContaining('![图一](https://example.com/1.png)'),
    )
  })

  it('末表格后可以插入并可继续输入', () => {
    const frames = mockFrames()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'| A |\n| --- |'}
        onChange={onChange}
      />,
    )
    const tableBlock = container.querySelector<HTMLElement>(
      '.block-editor__block',
    )!
    fireEvent.click(
      within(tableBlock).getByRole('button', { name: '在此块后插入' }),
    )
    fireEvent.click(screen.getByRole('menuitem', { name: '段落' }))
    act(() => frames.splice(0).forEach((callback) => callback(0)))

    const blocks = container.querySelectorAll<HTMLElement>(
      '.block-editor__block',
    )
    expect(blocks).toHaveLength(2)
    const editable = blocks[1].querySelector<HTMLElement>(
      '[data-editor-input]',
    )!
    expect(editable).toHaveFocus()
    editable.innerHTML = '表格后的正文'
    fireEvent.input(editable)
    expect(onChange).toHaveBeenLastCalledWith(
      '| A |\n| --- |\n\n表格后的正文',
    )
  })

  it('Esc 取消插入菜单应回到原块和原光标，不生成空块', () => {
    const frames = mockFrames()
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="甲乙丙" onChange={onChange} />,
    )
    const paragraph = screen.getByText('甲乙丙')
    paragraph.focus()
    setCaret(paragraph, 1)

    fireEvent.click(screen.getByRole('button', { name: '在此块后插入' }))
    const menu = screen.getByRole('menu')
    const item = screen.getByRole('menuitem', { name: '段落' })
    expect(menu).toBeInTheDocument()

    fireEvent.keyDown(item, { key: 'Escape' })
    act(() => frames.splice(0).forEach((callback) => callback(0)))

    expect(screen.queryByRole('menu')).toBeNull()
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(1)
    expect(onChange).not.toHaveBeenCalled()
    expect(getCaretOffset(paragraph)).toBe(1)
    expect(paragraph).toHaveFocus()
  })

  it('没有原焦点时取消插入菜单应回到原插入入口', () => {
    const onChange = vi.fn()
    render(<DocumentEditor value="原文" onChange={onChange} />)
    const before = screen.getByRole('button', { name: '在此块前插入' })
    fireEvent.click(before)
    const menu = screen.getByRole('menu')
    fireEvent.keyDown(menu, { key: 'Escape' })

    expect(screen.queryByRole('menu')).toBeNull()
    expect(before).toHaveFocus()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('取消选择图片应回到原块与原光标，不生成空块', () => {
    const frames = mockFrames()
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        legacyImageFlow
        value="甲乙"
        onChange={onChange}
      />,
    )
    const paragraph = screen.getByText('甲乙')
    paragraph.focus()
    setCaret(paragraph, 1)

    fireEvent.click(screen.getByRole('button', { name: '在此块后插入' }))
    fireEvent.click(screen.getByRole('menuitem', { name: '上传图片' }))
    const input = container.querySelector<HTMLInputElement>(
      'input[type="file"][accept*="image"]',
    )!
    fireEvent.change(input, {
      target: {
        files: [new File(['gif'], 'animation.gif', { type: 'image/gif' })],
      },
    })
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    fireEvent.click(screen.getByRole('button', { name: '放弃裁剪' }))
    act(() => frames.splice(0).forEach((callback) => callback(0)))

    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(1)
    expect(onChange).not.toHaveBeenCalled()
    expect(getCaretOffset(paragraph)).toBe(1)
    expect(paragraph).toHaveFocus()
  })
})