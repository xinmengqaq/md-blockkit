import { waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ComponentProps } from 'react'

import { preloadEditorFeatures } from '@/loader'
import {
  isSlashMenuBlockState,
  isSlashMenuBlockValid,
} from '@/editor/interactions/slashMenu'
import {
  act,
  DocumentEditor,
  fireEvent,
  render,
  screen,
  within,
} from '../helpers'

beforeAll(async () => {
  await preloadEditorFeatures([
    'floating-overlays',
    'code-block',
    'table-block',
    'image-block',
    'image-upload',
  ])
})

const mockFrames = () => {
  const frames: FrameRequestCallback[] = []
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frames.push(callback)
    return frames.length
  })
  return frames
}

const flushFrames = (frames: FrameRequestCallback[]) => {
  act(() => {
    frames.splice(0).forEach((callback) => callback(0))
  })
}

const typeSlash = (editable: HTMLElement) => {
  editable.innerHTML = '/'
  fireEvent.input(editable, { inputType: 'insertText', data: '/' })
}

const getEditorInput = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('[data-editor-input]')!

const getListInput = (container: HTMLElement) =>
  container.querySelector<HTMLElement>(
    '[data-list-item-id] [data-editor-input]',
  )!

const getFileInput = (container: HTMLElement) =>
  container.querySelector<HTMLInputElement>(
    'input[type="file"][accept*="image"]',
  )!

const openSlashMenu = (
  container: HTMLElement,
  editable = getEditorInput(container),
) => {
  editable.focus()
  typeSlash(editable)
  return screen.getByRole('listbox')
}

// 清空当前已提交内容后重新输入 `/`，模拟真实用户的连续操作。
const retypeSlash = (editable: HTMLElement) => {
  editable.innerHTML = ''
  fireEvent.input(editable, { inputType: 'deleteContentBackward' })
  editable.innerHTML = '/'
  fireEvent.input(editable, { inputType: 'insertText', data: '/' })
  return screen.getByRole('listbox')
}

const optionLabels = () =>
  within(screen.getByRole('listbox'))
    .getAllByRole('option')
    .map((option) => option.textContent?.trim())

const renderSlashEditor = (
  value = '',
  props: Partial<ComponentProps<typeof DocumentEditor>> = {},
) => {
  const onChange = props.onChange ?? vi.fn()
  return {
    ...render(
      <DocumentEditor
        value={value}
        onChange={onChange}
        showSlashMenu
        {...props}
      />,
    ),
    onChange,
  }
}

describe('斜杠菜单', () => {
  it('空块尚未提交斜杠或仅含斜杠时保持菜单宿主状态，出现其它内容即失效', () => {
    const emptyParagraph = { id: 'b', type: 'paragraph' as const, html: '' }
    const slashParagraph = { ...emptyParagraph, html: '/' }
    const otherParagraph = { ...emptyParagraph, html: '/a' }
    expect(isSlashMenuBlockState(emptyParagraph, null)).toBe(true)
    expect(isSlashMenuBlockState(slashParagraph, null)).toBe(true)
    expect(isSlashMenuBlockState(otherParagraph, null)).toBe(false)

    // 捕获阶段打开菜单时内容版本未变：空块是尚未提交 `/` 的合法中间态。
    expect(isSlashMenuBlockValid(emptyParagraph, null, 1, 1)).toBe(true)
    // 已提交过 `/` 后内容版本变化又回到空块（撤销/删除）：空块不再合法。
    expect(isSlashMenuBlockValid(emptyParagraph, null, 1, 2)).toBe(false)
    expect(isSlashMenuBlockValid(slashParagraph, null, 1, 2)).toBe(true)
    expect(isSlashMenuBlockValid(otherParagraph, null, 1, 2)).toBe(false)

    const list = {
      id: 'l',
      type: 'unordered-list' as const,
      items: [{ id: 'i', html: '', indent: 0 as const }],
    }
    const slashList = {
      ...list,
      items: [{ id: 'i', html: '/', indent: 0 as const }],
    }
    expect(isSlashMenuBlockState(list, 'i')).toBe(true)
    expect(isSlashMenuBlockState(slashList, 'i')).toBe(true)
    expect(
      isSlashMenuBlockState(
        { ...list, items: [{ id: 'i', html: '/a', indent: 0 as const }] },
        'i',
      ),
    ).toBe(false)
    expect(
      isSlashMenuBlockState(
        {
          ...list,
          items: [
            { id: 'i', html: '/', indent: 0 as const },
            { id: 'j', html: '其它内容', indent: 0 as const },
          ],
        },
        'i',
      ),
    ).toBe(false)
    expect(isSlashMenuBlockValid(list, 'i', 1, 1)).toBe(true)
    expect(isSlashMenuBlockValid(list, 'i', 1, 2)).toBe(false)
    expect(isSlashMenuBlockValid(slashList, 'i', 1, 2)).toBe(true)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('默认关闭时输入斜杠保持普通文字', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="" onChange={onChange} />,
    )
    const editable = getEditorInput(container)
    editable.focus()
    typeSlash(editable)

    expect(screen.queryByRole('listbox')).toBeNull()
    expect(onChange).toHaveBeenLastCalledWith('/')
  })

  it('开启后空段落、标题、引用和列表输入斜杠打开菜单', () => {
    const cases = [
      { name: '段落', value: '', locate: getEditorInput },
      { name: '标题', value: '#', locate: getEditorInput },
      { name: '引用', value: '>', locate: getEditorInput },
      { name: '列表', value: '- ', locate: getListInput },
    ]
    for (const testCase of cases) {
      const { container, unmount } = renderSlashEditor(testCase.value)
      const editable = testCase.locate(container)
      editable.focus()
      typeSlash(editable)
      expect(screen.getByRole('listbox'), testCase.name).toBeInTheDocument()
      unmount()
    }
  })

  it('有内容块、非首字、代码块、表格单元格和特殊输入都不触发', () => {
    const { unmount } = renderSlashEditor(
      '正文\n\n```ts\nconst a = 1\n```\n\n| A |\n| --- |',
    )

    const paragraph = screen.getByText('正文')
    paragraph.focus()
    paragraph.innerHTML = '正文/'
    fireEvent.input(paragraph, { inputType: 'insertText', data: '/' })
    expect(screen.queryByRole('listbox')).toBeNull()

    const code = screen.getByLabelText('代码内容')
    code.focus()
    fireEvent.input(code, { inputType: 'insertText', data: '/' })
    expect(screen.queryByRole('listbox')).toBeNull()

    const cell = screen.getByText('A')
    act(() => cell.focus())
    cell.innerHTML = '/'
    fireEvent.input(cell, { inputType: 'insertText', data: '/' })
    expect(screen.queryByRole('listbox')).toBeNull()
    unmount()

    const { container } = renderSlashEditor('')
    const empty = getEditorInput(container)
    empty.focus()

    empty.innerHTML = '/'
    fireEvent.input(empty, { inputType: 'insertFromPaste', data: '/' })
    expect(screen.queryByRole('listbox')).toBeNull()

    empty.innerHTML = '／'
    fireEvent.input(empty, { inputType: 'insertText', data: '／' })
    expect(screen.queryByRole('listbox')).toBeNull()

    empty.innerHTML = '/'
    fireEvent.input(empty, {
      inputType: 'insertText',
      data: '/',
      isComposing: true,
    })
    expect(screen.queryByRole('listbox')).toBeNull()

    fireEvent.compositionStart(empty)
    empty.innerHTML = '/'
    fireEvent.input(empty, { inputType: 'insertText', data: '/' })
    expect(screen.queryByRole('listbox')).toBeNull()
    fireEvent.compositionEnd(empty)

    fireEvent.compositionStart(empty)
    empty.innerHTML = '/'
    fireEvent.input(empty, { inputType: 'insertCompositionText', data: '/' })
    expect(screen.queryByRole('listbox')).toBeNull()
    fireEvent.compositionEnd(empty)
  })

  it('菜单固定 14 项、分组顺序正确且不含段落', () => {
    const { container } = renderSlashEditor('')
    openSlashMenu(container)

    expect(screen.getByRole('listbox')).toHaveAccessibleName('选择块类型')
    expect(optionLabels()).toEqual([
      '一级标题',
      '二级标题',
      '三级标题',
      '四级标题',
      '五级标题',
      '六级标题',
      '引用',
      '无序列表',
      '有序列表',
      '任务列表',
      '代码块',
      '表格',
      '上传图片',
      '分割线',
    ])
    expect(
      screen
        .getAllByRole('group')
        .map((group) => group.getAttribute('aria-label')),
    ).toEqual(['标题', '文本', '内容'])
    expect(screen.queryByRole('option', { name: /段落/ })).toBeNull()
  })

  it('当前类型显示选中态，选择后只清理斜杠并保留块 id', () => {
    const frames = mockFrames()
    const { container, onChange } = renderSlashEditor('##')
    const blockId = container
      .querySelector('[data-block-id]')!
      .getAttribute('data-block-id')!
    const editable = getEditorInput(container)
    openSlashMenu(container, editable)

    expect(
      screen.getByRole('option', { name: '二级标题' }),
    ).toHaveAttribute('aria-selected', 'true')
    expect(
      screen.getByRole('option', { name: '一级标题' }),
    ).toHaveAttribute('aria-selected', 'false')

    fireEvent.click(screen.getByRole('option', { name: '二级标题' }))
    flushFrames(frames)

    const heading = screen.getByRole('heading', { level: 2 })
    expect(heading).toHaveTextContent('')
    expect(heading).toHaveFocus()
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(
      container.querySelector('[data-block-id]')!.getAttribute(
        'data-block-id',
      ),
    ).toBe(blockId)
    expect(onChange).toHaveBeenLastCalledWith('##')
  })

  it('选择标题、引用、列表、任务列表、代码块、表格、分割线得到对应空块并聚焦', async () => {
    const frames = mockFrames()

    {
      const { container, unmount } = renderSlashEditor('')
      const blockId = container
        .querySelector('[data-block-id]')!
        .getAttribute('data-block-id')!
      openSlashMenu(container)
      fireEvent.click(screen.getByRole('option', { name: '一级标题' }))
      flushFrames(frames)
      const heading = screen.getByRole('heading', { level: 1 })
      expect(heading).toHaveTextContent('')
      expect(heading).toHaveFocus()
      expect(
        container.querySelector('[data-block-id]')!.getAttribute(
          'data-block-id',
        ),
      ).toBe(blockId)
      unmount()
    }

    {
      const { container, unmount } = renderSlashEditor('')
      openSlashMenu(container)
      fireEvent.click(screen.getByRole('option', { name: '引用' }))
      flushFrames(frames)
      const quote = container.querySelector('blockquote')!
      expect(quote).toHaveTextContent('')
      expect(quote).toHaveFocus()
      unmount()
    }

    {
      const { container, unmount } = renderSlashEditor('')
      openSlashMenu(container)
      fireEvent.click(screen.getByRole('option', { name: '无序列表' }))
      flushFrames(frames)
      expect(container.querySelectorAll('ul li')).toHaveLength(1)
      expect(getListInput(container)).toHaveFocus()
      unmount()
    }

    {
      const { container, unmount } = renderSlashEditor('')
      openSlashMenu(container)
      fireEvent.click(screen.getByRole('option', { name: '有序列表' }))
      flushFrames(frames)
      expect(container.querySelectorAll('ol li')).toHaveLength(1)
      expect(getListInput(container)).toHaveFocus()
      unmount()
    }

    {
      const { container, unmount } = renderSlashEditor('')
      openSlashMenu(container)
      fireEvent.click(screen.getByRole('option', { name: '任务列表' }))
      flushFrames(frames)
      expect(screen.getByRole('checkbox')).not.toBeChecked()
      expect(getListInput(container)).toHaveFocus()
      unmount()
    }

    {
      const { container, unmount } = renderSlashEditor('')
      openSlashMenu(container)
      fireEvent.click(screen.getByRole('option', { name: '代码块' }))
      await waitFor(() => {
        expect(screen.getByLabelText('代码内容')).toHaveValue('')
      })
      flushFrames(frames)
      expect(screen.getByLabelText('代码内容')).toHaveFocus()
      unmount()
    }

    {
      const { container, unmount } = renderSlashEditor('')
      openSlashMenu(container)
      fireEvent.click(screen.getByRole('option', { name: '表格' }))
      await waitFor(() => {
        expect(
          container.querySelectorAll('th, td').length,
        ).toBeGreaterThanOrEqual(9)
      })
      flushFrames(frames)
      expect(
        container.querySelector<HTMLElement>('th [data-editor-input]'),
      ).toHaveFocus()
      unmount()
    }

    {
      const dividerFrames = mockFrames()
      const { container, unmount } = renderSlashEditor('')
      const sourceId = container
        .querySelector('[data-block-id]')!
        .getAttribute('data-block-id')!
      openSlashMenu(container)
      fireEvent.click(screen.getByRole('option', { name: '分割线' }))
      flushFrames(dividerFrames)
      const blocks = container.querySelectorAll('.block-editor__block')
      expect(blocks).toHaveLength(2)
      expect(blocks[0]).toContainElement(
        container.querySelector('hr.block-editor__divider')!,
      )
      expect(blocks[0].getAttribute('data-block-id')).toBe(sourceId)
      const paragraphInput = blocks[1].querySelector<HTMLElement>(
        '[data-editor-input]',
      )!
      expect(paragraphInput).toHaveTextContent('')
      expect(paragraphInput).toHaveFocus()
      unmount()
    }
  })

  it('空列表转换为有序列表保留块 id，撤销一步回到斜杠前空列表', () => {
    const frames = mockFrames()
    const { container } = renderSlashEditor('- ')
    const blockId = container
      .querySelector('[data-block-id]')!
      .getAttribute('data-block-id')!
    openSlashMenu(container, getListInput(container))
    fireEvent.click(screen.getByRole('option', { name: '有序列表' }))
    flushFrames(frames)

    expect(container.querySelectorAll('ol li')).toHaveLength(1)
    expect(
      container.querySelector('[data-block-id]')!.getAttribute(
        'data-block-id',
      ),
    ).toBe(blockId)

    const orderedInput = getListInput(container)
    orderedInput.focus()
    fireEvent.keyDown(orderedInput, { key: 'z', ctrlKey: true })
    expect(container.querySelectorAll('ul li')).toHaveLength(1)
    expect(getListInput(container)).toHaveTextContent('')
    expect(
      container.querySelector('[data-block-id]')!.getAttribute(
        'data-block-id',
      ),
    ).toBe(blockId)
  })

  it('菜单打开后撤销删除斜杠应关闭菜单且不保留空块菜单', () => {
    {
      const { container } = renderSlashEditor('')
      const editable = getEditorInput(container)
      openSlashMenu(container, editable)
      expect(screen.getByRole('listbox')).toBeInTheDocument()

      fireEvent.keyDown(editable, { key: 'z', ctrlKey: true })
      expect(screen.queryByRole('listbox')).toBeNull()
      expect(getEditorInput(container)).toHaveTextContent('')
    }

    {
      const { container } = renderSlashEditor('- ')
      const listInput = getListInput(container)
      openSlashMenu(container, listInput)
      expect(screen.getByRole('listbox')).toBeInTheDocument()

      fireEvent.keyDown(listInput, { key: 'z', ctrlKey: true })
      expect(screen.queryByRole('listbox')).toBeNull()
      expect(getListInput(container)).toHaveTextContent('')
    }
  })

  it('转换后撤销一步回到输入斜杠前的空块，重做回到目标块', () => {
    const frames = mockFrames()
    const { container, onChange } = renderSlashEditor('')
    const blockId = container
      .querySelector('[data-block-id]')!
      .getAttribute('data-block-id')!
    openSlashMenu(container)
    fireEvent.click(screen.getByRole('option', { name: '二级标题' }))
    flushFrames(frames)

    const heading = screen.getByRole('heading', { level: 2 })
    heading.focus()
    fireEvent.keyDown(heading, { key: 'z', ctrlKey: true })
    const paragraph = getEditorInput(container)
    expect(paragraph.tagName).toBe('P')
    expect(paragraph).toHaveTextContent('')
    expect(onChange).toHaveBeenLastCalledWith('')
    expect(
      container.querySelector('[data-block-id]')!.getAttribute(
        'data-block-id',
      ),
    ).toBe(blockId)

    fireEvent.keyDown(paragraph, { key: 'z', ctrlKey: true, shiftKey: true })
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('')
  })

  it('继续输入字符、空格、Backspace 和 IME 组合关闭菜单并保留普通文字', () => {
    const { container } = renderSlashEditor('')
    const editable = getEditorInput(container)
    openSlashMenu(container, editable)
    editable.innerHTML = '/a'
    fireEvent.input(editable, { inputType: 'insertText', data: 'a' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(editable).toHaveTextContent('/a')

    retypeSlash(editable)
    expect(fireEvent.keyDown(editable, { key: ' ' })).toBe(true)
    expect(screen.queryByRole('listbox')).toBeNull()
    editable.innerHTML = '/ '
    fireEvent.input(editable, { inputType: 'insertText', data: ' ' })
    expect(editable.innerHTML).toBe('/ ')

    retypeSlash(editable)
    expect(fireEvent.keyDown(editable, { key: 'Backspace' })).toBe(true)
    expect(screen.queryByRole('listbox')).toBeNull()
    editable.innerHTML = ''
    fireEvent.input(editable, { inputType: 'deleteContentBackward' })
    expect(editable).toHaveTextContent('')

    retypeSlash(editable)
    fireEvent.compositionStart(editable)
    expect(screen.queryByRole('listbox')).toBeNull()
    fireEvent.compositionEnd(editable)

    retypeSlash(editable)
    expect(fireEvent.keyDown(editable, { key: 'Escape' })).toBe(false)
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(editable).toHaveTextContent('/')
    expect(editable).not.toHaveAttribute('aria-expanded')
    expect(editable).not.toHaveAttribute('aria-controls')
    expect(editable).not.toHaveAttribute('aria-activedescendant')
  })

  it('键盘上下、Home、End、Enter、Tab 操作菜单且焦点留在编辑器内', () => {
    const frames = mockFrames()
    const { container } = renderSlashEditor('')
    const editable = getEditorInput(container)
    openSlashMenu(container, editable)
    const listbox = screen.getByRole('listbox')
    const options = within(listbox).getAllByRole('option')
    expect(editable).toHaveAttribute('aria-controls', listbox.id)
    expect(editable).toHaveAttribute('aria-expanded', 'true')
    expect(editable).toHaveAttribute('aria-activedescendant', options[0].id)
    expect(options[0]).toHaveClass('is-active')
    expect(editable).toHaveFocus()

    expect(fireEvent.keyDown(editable, { key: 'ArrowDown' })).toBe(false)
    expect(editable).toHaveAttribute('aria-activedescendant', options[1].id)
    expect(options[1]).toHaveClass('is-active')

    fireEvent.keyDown(editable, { key: 'ArrowUp' })
    expect(editable).toHaveAttribute('aria-activedescendant', options[0].id)
    fireEvent.keyDown(editable, { key: 'End' })
    expect(editable).toHaveAttribute(
      'aria-activedescendant',
      options.at(-1)!.id,
    )
    fireEvent.keyDown(editable, { key: 'Home' })
    expect(editable).toHaveAttribute('aria-activedescendant', options[0].id)
    fireEvent.keyDown(editable, { key: 'ArrowDown' })

    expect(fireEvent.keyDown(editable, { key: 'Enter' })).toBe(false)
    flushFrames(frames)
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('')
    expect(screen.queryByRole('listbox')).toBeNull()

    const headingInput = getEditorInput(container)
    headingInput.focus()
    fireEvent.keyDown(headingInput, { key: 'z', ctrlKey: true })
    const paragraph = getEditorInput(container)
    openSlashMenu(container, paragraph)
    expect(
      screen.getAllByRole('option')[0],
    ).toHaveAccessibleName('一级标题')
    fireEvent.keyDown(paragraph, { key: 'Tab' })
    flushFrames(frames)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('')
  })

  it('ArrowLeft/ArrowRight 关闭菜单并放行光标移动，Esc 保留斜杠', () => {
    const { container } = renderSlashEditor('')
    const editable = getEditorInput(container)
    openSlashMenu(container, editable)
    expect(fireEvent.keyDown(editable, { key: 'ArrowLeft' })).toBe(true)
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(editable).toHaveTextContent('/')

    retypeSlash(editable)
    expect(fireEvent.keyDown(editable, { key: 'ArrowRight' })).toBe(true)
    expect(screen.queryByRole('listbox')).toBeNull()

    retypeSlash(editable)
    fireEvent.keyDown(editable, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(editable).toHaveTextContent('/')
  })

  it('点击外部、失焦和形成选区关闭菜单并保留斜杠文字', () => {
    const { container } = renderSlashEditor('')
    const editable = getEditorInput(container)
    openSlashMenu(container, editable)
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(editable).toHaveTextContent('/')

    retypeSlash(editable)
    fireEvent.blur(editable)
    expect(screen.queryByRole('listbox')).toBeNull()

    retypeSlash(editable)
    const range = document.createRange()
    range.selectNodeContents(editable)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
    act(() => document.dispatchEvent(new Event('selectionchange')))
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(editable).toHaveTextContent('/')
  })

  it('只读、禁用和阅读模式关闭菜单', () => {
    const renderAndToggle = (
      initialProps: Partial<ComponentProps<typeof DocumentEditor>>,
      nextProps: Partial<ComponentProps<typeof DocumentEditor>>,
    ) => {
      const { container, rerender, unmount } = renderSlashEditor(
        '',
        initialProps,
      )
      openSlashMenu(container)
      rerender(
        <DocumentEditor
          value=""
          onChange={vi.fn()}
          showSlashMenu
          {...nextProps}
        />,
      )
      expect(screen.queryByRole('listbox')).toBeNull()
      unmount()
    }

    renderAndToggle({ mode: 'edit' }, { mode: 'edit', readOnly: true })
    renderAndToggle({ mode: 'edit' }, { mode: 'edit', disabled: true })
    renderAndToggle(
      { mode: 'edit', showModeToggle: true },
      { mode: 'read', showModeToggle: true },
    )
  })

  it('与其他浮层互斥：打开斜杠菜单关闭其他浮层，打开其他浮层关闭斜杠菜单', () => {
    const { container } = renderSlashEditor('')
    const editable = getEditorInput(container)

    fireEvent.click(screen.getByRole('button', { name: '在此块后插入' }))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    editable.focus()
    typeSlash(editable)
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    expect(screen.queryByRole('menu')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '在此块后插入' }))
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByRole('menu')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '在此块后插入' }))

    retypeSlash(editable)
    fireEvent.click(screen.getByRole('button', { name: '打开块工具' }))
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByRole('menu', { name: '块工具' })).toBeInTheDocument()

    retypeSlash(editable)
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '打开快捷键概览' }))
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(
      screen.getByRole('dialog', { name: '快捷键概览' }),
    ).toBeInTheDocument()
  })

  it('右键菜单打开时输入斜杠可关闭右键菜单并打开斜杠菜单', () => {
    const { container } = renderSlashEditor('')
    const emptyInput = getEditorInput(container)
    fireEvent.contextMenu(emptyInput)
    expect(screen.queryByRole('menu')).not.toBeNull()
    emptyInput.focus()
    typeSlash(emptyInput)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.getByRole('listbox')).toBeInTheDocument()
  })

  it('上传图片清理斜杠并保留空块，取消后保留空块并恢复焦点', () => {
    const frames = mockFrames()
    const { container, onChange } = renderSlashEditor('>')
    const blockId = container
      .querySelector('[data-block-id]')!
      .getAttribute('data-block-id')!
    const editable = getEditorInput(container)
    openSlashMenu(container, editable)
    fireEvent.click(screen.getByRole('option', { name: '上传图片' }))
    flushFrames(frames)

    expect(screen.queryByRole('listbox')).toBeNull()
    const quote = container.querySelector('blockquote')!
    expect(quote).toHaveTextContent('')
    expect(
      container.querySelector('[data-block-id]')!.getAttribute(
        'data-block-id',
      ),
    ).toBe(blockId)
    expect(onChange).toHaveBeenLastCalledWith('>')

    fireEvent.change(getFileInput(container), {
      target: { files: [] },
    })
    flushFrames(frames)
    expect(container.querySelectorAll('[data-block-id]')).toHaveLength(1)
    expect(container.querySelector('blockquote')).toHaveTextContent('')
    expect(getEditorInput(container)).toHaveFocus()
  })

  it('空列表多个空项时从第二项取消上传图片应把焦点还给原项', () => {
    const frames = mockFrames()
    const { container } = renderSlashEditor('- \n- ')
    const inputs = Array.from(
      container.querySelectorAll<HTMLElement>(
        '[data-list-item-id] [data-editor-input]',
      ),
    )
    expect(inputs).toHaveLength(2)
    openSlashMenu(container, inputs[1])
    fireEvent.click(screen.getByRole('option', { name: '上传图片' }))
    flushFrames(frames)

    fireEvent.change(getFileInput(container), {
      target: { files: [] },
    })
    flushFrames(frames)
    expect(inputs[1]).toHaveFocus()
    expect(inputs[0]).not.toHaveFocus()
  })

  it.each([
    { name: '标题', value: '#', selector: 'h1' },
    { name: '引用', value: '>', selector: 'blockquote' },
  ])('从空$name选择上传图片成功后替换空块并保留块 id', async ({ value, selector }) => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:slash-image')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const frames = mockFrames()
    const { container, onChange } = renderSlashEditor(value)
    const sourceId = container
      .querySelector('[data-block-id]')!
      .getAttribute('data-block-id')!
    openSlashMenu(container, getEditorInput(container))
    fireEvent.click(screen.getByRole('option', { name: '上传图片' }))
    flushFrames(frames)
    expect(container.querySelector(selector)).not.toBeNull()
    expect(container.querySelector(selector)).toHaveTextContent('')

    fireEvent.change(getFileInput(container), {
      target: {
        files: [new File(['png'], 'photo.png', { type: 'image/png' })],
      },
    })
    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith('![](blob:slash-image)')
    })
    expect(container.querySelector(selector)).toBeNull()
    expect(container.querySelector('img')).not.toBeNull()
    expect(
      container.querySelector('[data-block-id]')!.getAttribute(
        'data-block-id',
      ),
    ).toBe(sourceId)
  })

  it('从空列表选择上传图片成功后替换空块，并可一步撤销回空列表', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:slash-image')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const frames = mockFrames()
    const { container, onChange } = renderSlashEditor('- \n\n正文')
    const sourceId = container
      .querySelector('[data-block-id]')!
      .getAttribute('data-block-id')!
    const listInput = getListInput(container)
    openSlashMenu(container, listInput)
    fireEvent.click(screen.getByRole('option', { name: '上传图片' }))
    flushFrames(frames)
    expect(container.querySelectorAll('ul li')).toHaveLength(1)
    expect(onChange).toHaveBeenLastCalledWith('- \n\n正文')

    fireEvent.change(getFileInput(container), {
      target: {
        files: [new File(['png'], 'photo.png', { type: 'image/png' })],
      },
    })
    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith(
        '![](blob:slash-image)\n\n正文',
      )
    })
    expect(container.querySelectorAll('.block-editor__block')).toHaveLength(2)
    expect(container.querySelector('img')).not.toBeNull()
    expect(container.querySelector('ul')).toBeNull()
    expect(
      container.querySelector('[data-block-id]')!.getAttribute(
        'data-block-id',
      ),
    ).toBe(sourceId)

    const paragraph = screen.getByText('正文')
    paragraph.focus()
    fireEvent.keyDown(paragraph, { key: 'z', ctrlKey: true })
    expect(container.querySelector('ul li')).not.toBeNull()
    expect(container.querySelector('img')).toBeNull()
  })
})
