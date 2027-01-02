import { createRef } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import {
  act,
  DocumentEditor,
  fireEvent,
  render,
  screen,
  selectText,
  within,
} from '../helpers'

beforeAll(async () => {
  await preloadEditorFeatures(['floating-overlays', 'code-block', 'table-block'])
})
import type {
  DocumentEditorHandle,
  EditorShortcut,
  EditorShortcutInfo,
} from '@/editor'

const expectedBuiltins: EditorShortcutInfo[] = [
  {
    id: 'editor:save',
    keys: ['Mod+S'],
    label: '保存',
    group: '基础编辑',
    order: 10,
    showInMenu: true,
    source: 'builtin',
  },
  {
    id: 'editor:undo',
    keys: ['Mod+Z'],
    label: '撤销',
    group: '基础编辑',
    order: 20,
    showInMenu: true,
    source: 'builtin',
  },
  {
    id: 'editor:redo',
    keys: ['Mod+Shift+Z', 'Mod+Y'],
    label: '重做',
    group: '基础编辑',
    order: 30,
    showInMenu: true,
    source: 'builtin',
  },
  {
    id: 'editor:close-overlay',
    keys: ['Escape'],
    label: '关闭当前浮层',
    group: '基础编辑',
    order: 40,
    showInMenu: true,
    source: 'builtin',
  },
  { id: 'editor:select-all', keys: ['Mod+A'], label: '全选文档', group: '基础编辑', order: 52, showInMenu: true, source: 'builtin' },
  { id: 'editor:start', keys: ['Mod+Home', 'Meta+ArrowUp'], label: '移到文档开头', group: '基础编辑', order: 53, showInMenu: true, source: 'builtin' },
  { id: 'editor:end', keys: ['Mod+End', 'Meta+ArrowDown'], label: '移到文档末尾', group: '基础编辑', order: 54, showInMenu: true, source: 'builtin' },
  { id: 'editor:paste-plain', keys: ['Mod+Shift+V'], label: '无格式粘贴', group: '基础编辑', order: 55, showInMenu: true, source: 'builtin' },
  {
    id: 'block:move',
    keys: ['Alt+ArrowUp', 'Alt+ArrowDown'],
    label: '移动当前块',
    group: '块操作',
    order: 110,
    showInMenu: true,
    source: 'builtin',
  },
  {
    id: 'block:delete-selected',
    keys: ['Delete'],
    label: '删除已选中的块',
    group: '块操作',
    order: 120,
    showInMenu: true,
    source: 'builtin',
  },
  {
    id: 'block:split',
    keys: ['Enter'],
    label: '按光标位置拆分当前块',
    group: '块操作',
    order: 130,
    showInMenu: true,
    source: 'builtin',
  },
  {
    id: 'block:line-break',
    keys: ['Shift+Enter'],
    label: '块内换行',
    group: '块操作',
    order: 140,
    showInMenu: true,
    source: 'builtin',
  },
  {
    id: 'format:bold',
    keys: ['Mod+B'],
    label: '加粗',
    group: '文字格式',
    order: 210,
    showInMenu: true,
    source: 'builtin',
  },
  {
    id: 'format:italic',
    keys: ['Mod+I'],
    label: '斜体',
    group: '文字格式',
    order: 220,
    showInMenu: true,
    source: 'builtin',
  },
  {
    id: 'format:underline',
    keys: ['Mod+U'],
    label: '下划线',
    group: '文字格式',
    order: 230,
    showInMenu: true,
    source: 'builtin',
  },
  {
    id: 'format:strikethrough',
    keys: ['Mod+Shift+X'],
    label: '删除线',
    group: '文字格式',
    order: 240,
    showInMenu: true,
    source: 'builtin',
  },
  {
    id: 'format:link',
    keys: ['Mod+K'],
    label: '设置链接',
    group: '文字格式',
    order: 250,
    showInMenu: true,
    source: 'builtin',
  },
  {
    id: 'list:indent',
    keys: ['Tab', 'Shift+Tab'],
    label: '调整列表缩进',
    group: '列表',
    order: 310,
    showInMenu: true,
    source: 'builtin',
  },
  {
    id: 'list:split-item',
    keys: ['Enter'],
    label: '按光标位置拆分列表项',
    group: '列表',
    order: 320,
    showInMenu: true,
    source: 'builtin',
  },
  {
    id: 'list:exit-empty',
    keys: ['Enter', 'Backspace'],
    label: '空列表项退出列表',
    group: '列表',
    order: 330,
    showInMenu: true,
    source: 'builtin',
  },
  {
    id: 'table:insert-row-after',
    keys: ['Mod+Enter'],
    label: '在下方插入新行',
    group: '表格',
    order: 410,
    showInMenu: true,
    source: 'builtin',
  },
  {
    id: 'table:insert-row-before',
    keys: ['Mod+Shift+Enter'],
    label: '在上方插入新行',
    group: '表格',
    order: 420,
    showInMenu: true,
    source: 'builtin',
  },
  {
    id: 'table:move-cell',
    keys: ['Tab', 'Shift+Tab'],
    label: '移动到相邻单元格',
    group: '表格',
    order: 430,
    showInMenu: true,
    source: 'builtin',
  },
]

const expectedDrawerGroups = [
  {
    title: '基础编辑',
    items: [
      ['保存', 'Ctrl + S'],
      ['撤销', 'Ctrl + Z'],
      ['重做', 'Ctrl + Shift + Z / Ctrl + Y'],
      ['关闭当前浮层', 'Esc'],
      ['全选文档', 'Ctrl + A'],
      ['移到文档开头', 'Ctrl + Home / Meta + ↑'],
      ['移到文档末尾', 'Ctrl + End / Meta + ↓'],
      ['无格式粘贴', 'Ctrl + Shift + V'],
    ],
  },
  {
    title: '块操作',
    items: [
      ['移动当前块', 'Alt + ↑ / Alt + ↓'],
      ['删除已选中的块', 'Delete'],
      ['按光标位置拆分当前块', 'Enter'],
      ['块内换行', 'Shift + Enter'],
    ],
  },
  {
    title: '文字格式',
    items: [
      ['加粗', 'Ctrl + B'],
      ['斜体', 'Ctrl + I'],
      ['下划线', 'Ctrl + U'],
      ['删除线', 'Ctrl + Shift + X'],
      ['设置链接', 'Ctrl + K'],
    ],
  },
  {
    title: '列表',
    items: [
      ['调整列表缩进', 'Tab / Shift + Tab'],
      ['按光标位置拆分列表项', 'Enter'],
      ['空列表项退出列表', 'Enter / Backspace'],
    ],
  },
  {
    title: '表格',
    items: [
      ['在下方插入新行', 'Ctrl + Enter'],
      ['在上方插入新行', 'Ctrl + Shift + Enter'],
      ['移动到相邻单元格', 'Tab / Shift + Tab'],
    ],
  },
]

const setCaret = (element: HTMLElement, offset: number) => {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  let remaining = offset
  let node = walker.nextNode()
  while (node) {
    const length = node.textContent?.length ?? 0
    if (remaining <= length) break
    remaining -= length
    node = walker.nextNode()
  }
  const range = document.createRange()
  if (node) range.setStart(node, remaining)
  else {
    range.selectNodeContents(element)
    range.collapse(false)
  }
  range.collapse(true)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
}

const selectTextWithoutSelectionChange = (element: HTMLElement) => {
  const text = element.firstChild
  if (!text) throw new Error('缺少可选文字')
  const range = document.createRange()
  range.selectNodeContents(text)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
}

const clearSelection = () => {
  window.getSelection()?.removeAllRanges()
}

const mockFrames = () => {
  const frames: FrameRequestCallback[] = []
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frames.push(callback)
    return frames.length
  })
  return frames
}

const flushFrames = (frames: FrameRequestCallback[]) => {
  act(() => frames.splice(0).forEach((callback) => callback(0)))
}

const openDrawer = () => {
  fireEvent.click(screen.getByRole('button', { name: '打开快捷键概览' }))
  return screen.getByRole('dialog', { name: '快捷键概览' })
}

afterEach(() => {
  vi.restoreAllMocks()
  clearSelection()
})

describe('快捷键目录与概览', () => {
  it('默认目录返回完整内置项、默认键位和只读元数据', () => {
    const ref = createRef<DocumentEditorHandle>()
    render(<DocumentEditor ref={ref} value="正文" onChange={vi.fn()} />)

    const catalog = ref.current!.getShortcuts()
    expect(catalog).toEqual(expectedBuiltins)
    expect(ref.current!.getShortcuts()).toBe(catalog)
    expect(Object.isFrozen(catalog)).toBe(true)
    expect(Object.isFrozen(catalog[0])).toBe(true)
    expect(Object.isFrozen(catalog[0]!.keys)).toBe(true)
  })

  it('默认快捷键概览按分组与原有文案和键位显示', () => {
    render(<DocumentEditor value="正文" onChange={vi.fn()} />)
    const dialog = openDrawer()
    const sections = Array.from(dialog.querySelectorAll('section'))
    expect(sections).toHaveLength(expectedDrawerGroups.length)
    expectedDrawerGroups.forEach((expected, index) => {
      const section = sections[index]!
      expect(section.querySelector('h3')?.textContent).toBe(expected.title)
      const labels = Array.from(section.querySelectorAll('dt')).map(
        (node) => node.textContent,
      )
      const keys = Array.from(section.querySelectorAll('dd')).map(
        (node) => node.textContent,
      )
      expect(labels).toEqual(expected.items.map(([label]) => label))
      expect(keys).toEqual(expected.items.map(([, key]) => key))
    })
  })

  it('宿主覆盖展示元数据并可从概览隐藏条目', () => {
    const shortcuts: EditorShortcut[] = [
      { id: 'editor:save', label: '保存文档', group: '宿主常用', order: 1 },
      { id: 'format:bold', showInMenu: false },
    ]
    const ref = createRef<DocumentEditorHandle>()
    render(
      <DocumentEditor
        ref={ref}
        value="正文"
        onChange={vi.fn()}
        shortcuts={shortcuts}
      />,
    )

    const catalog = ref.current!.getShortcuts()
    expect(catalog.find((item) => item.id === 'editor:save')).toMatchObject({
      keys: ['Mod+S'],
      label: '保存文档',
      group: '宿主常用',
      order: 1,
      source: 'builtin',
    })
    expect(catalog.find((item) => item.id === 'format:bold')).toMatchObject({
      keys: ['Mod+B'],
      label: '加粗',
      showInMenu: false,
      source: 'builtin',
    })

    const dialog = openDrawer()
    const sections = Array.from(dialog.querySelectorAll('section'))
    expect(sections[0]?.querySelector('h3')?.textContent).toBe('宿主常用')
    expect(within(dialog).getByText('保存文档')).toBeInTheDocument()
    expect(within(dialog).queryByText('加粗')).not.toBeInTheDocument()
  })

  it('showShortcutMenu=false 隐藏按钮和抽屉，但快捷键与目录仍可用', () => {
    const onSave = vi.fn()
    const run = vi.fn(() => true)
    const ref = createRef<DocumentEditorHandle>()
    const shortcuts: EditorShortcut[] = [
      { id: 'host.quick', keys: 'F7', label: '宿主命令', run },
    ]
    const { rerender } = render(
      <DocumentEditor
        ref={ref}
        showShortcutMenu={false}
        onSaveShortcut={onSave}
        onChange={vi.fn()}
        shortcuts={shortcuts}
        value="正文"
      />,
    )

    expect(
      screen.queryByRole('button', { name: '打开快捷键概览' }),
    ).not.toBeInTheDocument()
    const paragraph = screen.getByText('正文')
    paragraph.focus()
    expect(fireEvent.keyDown(paragraph, { key: 's', ctrlKey: true })).toBe(
      false,
    )
    expect(onSave).toHaveBeenCalledOnce()
    expect(fireEvent.keyDown(paragraph, { key: 'F7' })).toBe(false)
    expect(run).toHaveBeenCalledOnce()
    const catalog = ref.current!.getShortcuts()
    expect(catalog).toHaveLength(expectedBuiltins.length + 1)
    expect(catalog.find((item) => item.id === 'host.quick')).toMatchObject({
      keys: ['F7'],
      label: '宿主命令',
      source: 'host',
    })

    rerender(
      <DocumentEditor
        ref={ref}
        showShortcutMenu
        onSaveShortcut={onSave}
        onChange={vi.fn()}
        shortcuts={shortcuts}
        value="正文"
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '打开快捷键概览' }))
    expect(
      screen.getByRole('dialog', { name: '快捷键概览' }),
    ).toBeInTheDocument()

    rerender(
      <DocumentEditor
        ref={ref}
        showShortcutMenu={false}
        onSaveShortcut={onSave}
        onChange={vi.fn()}
        shortcuts={shortcuts}
        value="正文"
      />,
    )
    expect(
      screen.queryByRole('dialog', { name: '快捷键概览' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: '打开快捷键概览' }),
    ).not.toBeInTheDocument()

    rerender(
      <DocumentEditor
        ref={ref}
        showShortcutMenu
        onSaveShortcut={onSave}
        onChange={vi.fn()}
        shortcuts={shortcuts}
        value="正文"
      />,
    )
    expect(
      screen.queryByRole('dialog', { name: '快捷键概览' }),
    ).not.toBeInTheDocument()
  })
})

describe('宿主自定义命令与冲突优先级', () => {
  it('列表内 Tab 由宿主自定义命令先消费并传 repeat，返回 false 时回退缩进', () => {
    const run = vi.fn(() => true)
    const onChange = vi.fn()
    const { rerender } = render(
      <DocumentEditor
        value={'- 父项\n- 子项'}
        onChange={onChange}
        shortcuts={[{ id: 'host.accept', keys: 'Tab', run }]}
      />,
    )
    const child = screen.getByText('子项')
    child.focus()
    const allowed = fireEvent.keyDown(child, { key: 'Tab', repeat: true })
    expect(allowed).toBe(false)
    expect(onChange).not.toHaveBeenCalled()
    expect(run).toHaveBeenCalledOnce()
    expect(run).toHaveBeenLastCalledWith({
      key: 'Tab',
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      repeat: true,
    })

    const fallback = vi.fn(() => false)
    rerender(
      <DocumentEditor
        value={'- 父项\n- 子项'}
        onChange={onChange}
        shortcuts={[{ id: 'host.accept', keys: 'Tab', run: fallback }]}
      />,
    )
    const childAgain = screen.getByText('子项')
    fireEvent.keyDown(childAgain, { key: 'Tab', repeat: false })
    expect(fallback).toHaveBeenCalledWith({
      key: 'Tab',
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      repeat: false,
    })
    expect(onChange).toHaveBeenLastCalledWith('- 父项\n  - 子项')
  })

  it('表格内 Tab 返回空值回退跳格，普通段落返回 false 保留浏览器默认', () => {
    const run = vi.fn(() => undefined)
    const { unmount } = render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={vi.fn()}
        shortcuts={[{ id: 'host.tab', keys: 'Tab', run }]}
      />,
    )
    const first = screen.getByText('A')
    const second = screen.getByText('B')
    first.focus()
    fireEvent.keyDown(first, { key: 'Tab' })
    expect(run).toHaveBeenCalledOnce()
    expect(second).toHaveFocus()
    unmount()

    const browserRun = vi.fn(() => false)
    render(
      <DocumentEditor
        value="正文"
        onChange={vi.fn()}
        shortcuts={[{ id: 'host.tab', keys: 'Tab', run: browserRun }]}
      />,
    )
    const paragraph = screen.getByText('正文')
    paragraph.focus()
    expect(fireEvent.keyDown(paragraph, { key: 'Tab' })).toBe(true)
    expect(browserRun).toHaveBeenCalledOnce()
  })

  it('Esc 自定义命令成功时先于浮层关闭消费，失败时回退默认关闭', () => {
    const run = vi
      .fn<() => boolean>()
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false)
    render(
      <DocumentEditor
        value="正文"
        onChange={vi.fn()}
        shortcuts={[{ id: 'host.escape', keys: 'Escape', run }]}
      />,
    )
    const paragraph = screen.getByText('正文')
    const dialog = openDrawer()

    expect(fireEvent.keyDown(paragraph, { key: 'Escape' })).toBe(false)
    expect(run).toHaveBeenCalledTimes(1)
    expect(dialog).toBeInTheDocument()

    fireEvent.keyDown(paragraph, { key: 'Escape' })
    expect(run).toHaveBeenCalledTimes(2)
    expect(
      screen.queryByRole('dialog', { name: '快捷键概览' }),
    ).not.toBeInTheDocument()
  })

  it('宿主命令优先于同键内置命令，多个宿主命令按声明顺序执行至消费', () => {
    const onSave = vi.fn()
    const first = vi.fn(() => true)
    const { unmount } = render(
      <DocumentEditor
        value="正文"
        onChange={vi.fn()}
        onSaveShortcut={onSave}
        shortcuts={[{ id: 'host.save', keys: 'Mod+S', run: first }]}
      />,
    )
    const paragraph = screen.getByText('正文')
    paragraph.focus()
    expect(fireEvent.keyDown(paragraph, { key: 's', ctrlKey: true })).toBe(
      false,
    )
    expect(first).toHaveBeenCalledOnce()
    expect(onSave).not.toHaveBeenCalled()
    unmount()

    const firstFallback = vi.fn(() => false)
    const secondFallback = vi.fn(() => false)
    const consumer = vi.fn(() => true)
    const last = vi.fn(() => true)
    render(
      <DocumentEditor
        value="正文"
        onChange={vi.fn()}
        shortcuts={[
          { id: 'host.first', keys: 'F2', run: firstFallback },
          { id: 'host.second', keys: 'F2', run: secondFallback },
          { id: 'host.consumer', keys: 'F2', run: consumer },
          { id: 'host.last', keys: 'F2', run: last },
        ]}
      />,
    )
    const body = screen.getByText('正文')
    body.focus()
    expect(fireEvent.keyDown(body, { key: 'F2' })).toBe(false)
    expect(firstFallback).toHaveBeenCalledOnce()
    expect(secondFallback).toHaveBeenCalledOnce()
    expect(consumer).toHaveBeenCalledOnce()
    expect(last).not.toHaveBeenCalled()
  })

  it('重复 id 覆盖时内置按字段合并、宿主自定义后项整体覆盖', () => {
    const firstRun = vi.fn(() => true)
    const secondRun = vi.fn(() => true)
    const onSave = vi.fn()
    const ref = createRef<DocumentEditorHandle>()
    render(
      <DocumentEditor
        ref={ref}
        value="正文"
        onChange={vi.fn()}
        onSaveShortcut={onSave}
        shortcuts={[
          { id: 'editor:save', keys: 'Mod+1', label: '第一次' },
          { id: 'editor:save', keys: 'Mod+2', label: '第二次' },
          { id: 'host.custom', keys: 'F3', label: '旧命令', run: firstRun },
          { id: 'host.custom', keys: 'F4', label: '新命令', run: secondRun },
        ]}
      />,
    )
    const catalog = ref.current!.getShortcuts()
    expect(catalog.find((item) => item.id === 'editor:save')).toMatchObject({
      keys: ['Mod+2'],
      label: '第二次',
      source: 'builtin',
    })
    expect(catalog.filter((item) => item.id === 'host.custom')).toHaveLength(1)
    expect(catalog.find((item) => item.id === 'host.custom')).toMatchObject({
      keys: ['F4'],
      label: '新命令',
      source: 'host',
    })

    const paragraph = screen.getByText('正文')
    paragraph.focus()
    expect(fireEvent.keyDown(paragraph, { key: '1', ctrlKey: true })).toBe(true)
    expect(onSave).not.toHaveBeenCalled()
    expect(fireEvent.keyDown(paragraph, { key: '2', ctrlKey: true })).toBe(
      false,
    )
    expect(onSave).toHaveBeenCalledOnce()
    fireEvent.keyDown(paragraph, { key: 'F3' })
    expect(firstRun).not.toHaveBeenCalled()
    fireEvent.keyDown(paragraph, { key: 'F4' })
    expect(secondRun).toHaveBeenCalledOnce()
  })

  it('无效或字段缺失的自定义项被安全忽略', () => {
    const run = vi.fn(() => true)
    const invalid = [
      null,
      undefined,
      {},
      { id: 'host.no-keys', run },
      { id: 'host.no-run', keys: 'F5' },
      { id: '', keys: 'F6', run },
      { id: 'host.bad-keys', keys: 'Ctrl+NotAKey', run },
      { id: 'host.disabled', keys: [], run },
      { id: 'host.null-keys', keys: null, run },
    ] as unknown as EditorShortcut[]
    const ref = createRef<DocumentEditorHandle>()
    render(
      <DocumentEditor
        ref={ref}
        value="正文"
        onChange={vi.fn()}
        shortcuts={invalid}
      />,
    )
    expect(ref.current!.getShortcuts()).toEqual(expectedBuiltins)
    const paragraph = screen.getByText('正文')
    paragraph.focus()
    fireEvent.keyDown(paragraph, { key: 'F5' })
    fireEvent.keyDown(paragraph, { key: 'F6' })
    expect(run).not.toHaveBeenCalled()
  })

  it.each([
    ['disabled', { disabled: true }],
    ['只读', { readOnly: true }],
    ['阅读模式', { defaultMode: 'read' as const }],
  ])('%s 状态下不触发宿主自定义命令', (_name, props) => {
    const run = vi.fn(() => true)
    render(
      <DocumentEditor
        {...props}
        value="正文"
        onChange={vi.fn()}
        shortcuts={[{ id: 'host.cmd', keys: 'F2', run }]}
      />,
    )
    const paragraph = screen.getByText('正文')
    expect(fireEvent.keyDown(paragraph, { key: 'F2' })).toBe(true)
    expect(run).not.toHaveBeenCalled()
  })

  it('组合输入期间不触发宿主自定义命令', () => {
    const run = vi.fn(() => true)
    render(
      <DocumentEditor
        value="正文"
        onChange={vi.fn()}
        shortcuts={[{ id: 'host.cmd', keys: 'F2', run }]}
      />,
    )
    const paragraph = screen.getByText('正文')
    expect(
      fireEvent.keyDown(paragraph, { key: 'F2', isComposing: true }),
    ).toBe(true)
    expect(run).not.toHaveBeenCalled()
  })

  it('多实例快捷键、目录和菜单互不串扰', () => {
    const runA = vi.fn(() => true)
    const runB = vi.fn(() => true)
    const refA = createRef<DocumentEditorHandle>()
    const refB = createRef<DocumentEditorHandle>()
    const { container } = render(
      <>
        <DocumentEditor
          ref={refA}
          value="甲"
          onChange={vi.fn()}
          shortcuts={[
            {
              id: 'host.a',
              keys: 'F9',
              label: '命令 A',
              group: '实例 A',
              run: runA,
            },
          ]}
        />
        <DocumentEditor
          ref={refB}
          value="乙"
          onChange={vi.fn()}
          shortcuts={[
            {
              id: 'host.b',
              keys: 'F9',
              label: '命令 B',
              group: '实例 B',
              run: runB,
            },
          ]}
        />
      </>,
    )
    const roots = Array.from(
      container.querySelectorAll<HTMLElement>('.block-editor'),
    )
    const a = screen.getByText('甲')
    const b = screen.getByText('乙')
    a.focus()
    expect(fireEvent.keyDown(a, { key: 'F9' })).toBe(false)
    expect(runA).toHaveBeenCalledOnce()
    expect(runB).not.toHaveBeenCalled()
    b.focus()
    expect(fireEvent.keyDown(b, { key: 'F9' })).toBe(false)
    expect(runB).toHaveBeenCalledOnce()

    expect(refA.current!.getShortcuts().some((item) => item.id === 'host.a'))
      .toBe(true)
    expect(refA.current!.getShortcuts().some((item) => item.id === 'host.b'))
      .toBe(false)
    expect(refB.current!.getShortcuts().some((item) => item.id === 'host.b'))
      .toBe(true)
    expect(refB.current!.getShortcuts().some((item) => item.id === 'host.a'))
      .toBe(false)

    const buttonA = within(roots[0]!).getByRole('button', {
      name: '打开快捷键概览',
    })
    const buttonB = within(roots[1]!).getByRole('button', {
      name: '打开快捷键概览',
    })
    fireEvent.click(buttonA)
    fireEvent.click(buttonB)
    const dialogs = screen.getAllByRole('dialog', { name: '快捷键概览' })
    expect(dialogs).toHaveLength(2)
    expect(within(dialogs[0]!).getByText('命令 A')).toBeInTheDocument()
    expect(within(dialogs[0]!).queryByText('命令 B')).not.toBeInTheDocument()
    expect(within(dialogs[1]!).getByText('命令 B')).toBeInTheDocument()
    expect(within(dialogs[1]!).queryByText('命令 A')).not.toBeInTheDocument()
  })

  it('shortcuts props 更新后目录与新绑定立即生效', () => {
    const ref = createRef<DocumentEditorHandle>()
    const onSave = vi.fn()
    const oldRun = vi.fn(() => true)
    const newRun = vi.fn(() => true)
    const { rerender } = render(
      <DocumentEditor
        ref={ref}
        value="正文"
        onChange={vi.fn()}
        onSaveShortcut={onSave}
        shortcuts={[
          { id: 'editor:save', keys: 'Mod+1' },
          { id: 'host.cmd', keys: 'F7', run: oldRun },
        ]}
      />,
    )
    const oldCatalog = ref.current!.getShortcuts()
    const paragraph = screen.getByText('正文')
    paragraph.focus()
    fireEvent.keyDown(paragraph, { key: '1', ctrlKey: true })
    expect(onSave).toHaveBeenCalledOnce()

    rerender(
      <DocumentEditor
        ref={ref}
        value="正文"
        onChange={vi.fn()}
        onSaveShortcut={onSave}
        shortcuts={[
          { id: 'editor:save', keys: 'Mod+2' },
          { id: 'host.cmd', keys: 'F8', run: newRun },
        ]}
      />,
    )
    const nextCatalog = ref.current!.getShortcuts()
    expect(nextCatalog).not.toBe(oldCatalog)
    expect(nextCatalog.find((item) => item.id === 'editor:save')?.keys).toEqual(
      ['Mod+2'],
    )
    expect(nextCatalog.find((item) => item.id === 'host.cmd')?.keys).toEqual([
      'F8',
    ])

    const body = screen.getByText('正文')
    body.focus()
    expect(fireEvent.keyDown(body, { key: '1', ctrlKey: true })).toBe(true)
    expect(onSave).toHaveBeenCalledOnce()
    expect(fireEvent.keyDown(body, { key: '2', ctrlKey: true })).toBe(false)
    expect(onSave).toHaveBeenCalledTimes(2)
    fireEvent.keyDown(body, { key: 'F7' })
    expect(oldRun).not.toHaveBeenCalled()
    fireEvent.keyDown(body, { key: 'F8' })
    expect(newRun).toHaveBeenCalledOnce()
  })
})

describe('内置命令改键与默认回退', () => {
  it('默认情况下已选块支持 Delete 与文字区 Backspace', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value={'第一段\n\n保留段'}
        onChange={onChange}
      />,
    )
    const handles = screen.getAllByRole('button', { name: '打开块工具' })
    fireEvent.click(handles[0]!, { ctrlKey: true })
    const first = screen.getByText('第一段')
    first.focus()
    expect(fireEvent.keyDown(first, { key: 'Backspace' })).toBe(false)
    expect(onChange).toHaveBeenLastCalledWith('保留段')
  })

  it('改保存键位后新键触发、旧键失效，支持大小写和顺序规范化', () => {
    const onSave = vi.fn()
    const ref = createRef<DocumentEditorHandle>()
    render(
      <DocumentEditor
        ref={ref}
        value="正文"
        onChange={vi.fn()}
        onSaveShortcut={onSave}
        shortcuts={[{ id: 'editor:save', keys: 'shift+mod+s' }]}
      />,
    )
    expect(
      ref.current!.getShortcuts().find((item) => item.id === 'editor:save')
        ?.keys,
    ).toEqual(['Mod+Shift+S'])
    const paragraph = screen.getByText('正文')
    paragraph.focus()
    expect(fireEvent.keyDown(paragraph, { key: 's', ctrlKey: true })).toBe(true)
    expect(onSave).not.toHaveBeenCalled()
    expect(
      fireEvent.keyDown(paragraph, {
        key: 'S',
        ctrlKey: true,
        shiftKey: true,
      }),
    ).toBe(false)
    expect(onSave).toHaveBeenCalledOnce()
  })

  it('keys 为 null 或空数组禁用内置命令，旧键失效且概览隐藏', () => {
    const onSave = vi.fn()
    const onChange = vi.fn()
    const ref = createRef<DocumentEditorHandle>()
    render(
      <DocumentEditor
        ref={ref}
        value="正文"
        onChange={onChange}
        onSaveShortcut={onSave}
        shortcuts={[
          { id: 'editor:save', keys: null },
          { id: 'format:bold', keys: [] },
        ]}
      />,
    )
    const catalog = ref.current!.getShortcuts()
    expect(catalog.find((item) => item.id === 'editor:save')).toMatchObject({
      keys: [],
      showInMenu: true,
      source: 'builtin',
    })
    expect(catalog.find((item) => item.id === 'format:bold')).toMatchObject({
      keys: [],
      source: 'builtin',
    })
    const paragraph = screen.getByText('正文')
    paragraph.focus()
    expect(fireEvent.keyDown(paragraph, { key: 's', ctrlKey: true })).toBe(true)
    expect(onSave).not.toHaveBeenCalled()
    selectText(paragraph)
    expect(fireEvent.keyDown(paragraph, { key: 'b', ctrlKey: true })).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
    const dialog = openDrawer()
    expect(within(dialog).queryByText('保存')).not.toBeInTheDocument()
    expect(within(dialog).queryByText('加粗')).not.toBeInTheDocument()
  })

  it('格式错误的键位覆盖回退默认键位', () => {
    const onSave = vi.fn()
    const ref = createRef<DocumentEditorHandle>()
    render(
      <DocumentEditor
        ref={ref}
        value="正文"
        onChange={vi.fn()}
        onSaveShortcut={onSave}
        shortcuts={[{ id: 'editor:save', keys: 'Ctrl+NotAKey' }]}
      />,
    )
    expect(
      ref.current!.getShortcuts().find((item) => item.id === 'editor:save')
        ?.keys,
    ).toEqual(['Mod+S'])
    const paragraph = screen.getByText('正文')
    paragraph.focus()
    expect(fireEvent.keyDown(paragraph, { key: 's', ctrlKey: true })).toBe(
      false,
    )
    expect(onSave).toHaveBeenCalledOnce()
  })

  it('改撤销和重做键位后旧键失效、新键生效', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value="初始"
        onChange={onChange}
        shortcuts={[
          { id: 'editor:undo', keys: 'Alt+U' },
          { id: 'editor:redo', keys: 'Alt+Shift+U' },
        ]}
      />,
    )
    const editable = screen.getByText('初始')
    editable.focus()
    editable.innerHTML = '修改'
    fireEvent.input(editable)

    expect(fireEvent.keyDown(editable, { key: 'z', ctrlKey: true })).toBe(true)
    expect(editable).toHaveTextContent('修改')

    expect(fireEvent.keyDown(editable, { key: 'u', altKey: true })).toBe(false)
    expect(editable).toHaveTextContent('初始')

    expect(
      fireEvent.keyDown(editable, {
        key: 'z',
        ctrlKey: true,
        shiftKey: true,
      }),
    ).toBe(true)
    expect(editable).toHaveTextContent('初始')

    expect(
      fireEvent.keyDown(editable, {
        key: 'u',
        altKey: true,
        shiftKey: true,
      }),
    ).toBe(false)
    expect(editable).toHaveTextContent('修改')

    expect(fireEvent.keyDown(editable, { key: 'y', ctrlKey: true })).toBe(true)
    expect(editable).toHaveTextContent('修改')
  })

  it('改加粗键位后旧键失效、新键触发，其他行内格式保持默认', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value="正文"
        onChange={onChange}
        shortcuts={[{ id: 'format:bold', keys: 'Alt+B' }]}
      />,
    )
    const paragraph = screen.getByText('正文')

    selectText(paragraph)
    expect(fireEvent.keyDown(paragraph, { key: 'b', ctrlKey: true })).toBe(true)
    expect(onChange).not.toHaveBeenCalled()

    selectText(paragraph)
    expect(fireEvent.keyDown(paragraph, { key: 'b', altKey: true })).toBe(
      false,
    )
    expect(onChange).toHaveBeenLastCalledWith('**正文**')

    const updated = screen.getByText('正文')
    selectText(updated)
    expect(fireEvent.keyDown(updated, { key: 'i', ctrlKey: true })).toBe(false)
    expect(onChange).toHaveBeenLastCalledWith('***正文***')
  })

  it('改列表缩进、列表项拆分和退出空列表键位后按新键生效', () => {
    const indentOnChange = vi.fn()
    const { unmount } = render(
      <DocumentEditor
        value={'- 父项\n- 子项'}
        onChange={indentOnChange}
        shortcuts={[
          {
            id: 'list:indent',
            keys: ['Mod+Alt+ArrowRight', 'Mod+Alt+ArrowLeft'],
          },
        ]}
      />,
    )
    const child = screen.getByText('子项')
    child.focus()
    expect(fireEvent.keyDown(child, { key: 'Tab' })).toBe(true)
    expect(indentOnChange).not.toHaveBeenCalled()
    expect(
      fireEvent.keyDown(child, {
        key: 'ArrowRight',
        ctrlKey: true,
        altKey: true,
      }),
    ).toBe(false)
    expect(indentOnChange).toHaveBeenLastCalledWith('- 父项\n  - 子项')
    unmount()

    const splitOnChange = vi.fn()
    const { unmount: unmountSplit } = render(
      <DocumentEditor
        value="- 第一项"
        onChange={splitOnChange}
        shortcuts={[{ id: 'list:split-item', keys: 'Mod+Enter' }]}
      />,
    )
    const item = screen.getByText('第一项')
    item.focus()
    setCaret(item, item.textContent!.length)
    expect(fireEvent.keyDown(item, { key: 'Enter' })).toBe(true)
    expect(splitOnChange).not.toHaveBeenCalled()
    expect(
      fireEvent.keyDown(item, { key: 'Enter', ctrlKey: true }),
    ).toBe(false)
    expect(splitOnChange).toHaveBeenLastCalledWith('- 第一项\n-')
    unmountSplit()

    const exitOnChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'- 第一项\n- 临时项'}
        onChange={exitOnChange}
        shortcuts={[{ id: 'list:exit-empty', keys: 'Mod+Backspace' }]}
      />,
    )
    const temp = screen.getByText('临时项')
    temp.innerHTML = ''
    fireEvent.input(temp)
    expect(fireEvent.keyDown(temp, { key: 'Backspace' })).toBe(true)
    expect(container.querySelectorAll('.block-editor__list li')).toHaveLength(2)
    expect(
      fireEvent.keyDown(temp, { key: 'Backspace', ctrlKey: true }),
    ).toBe(false)
    expect(container.querySelectorAll('.block-editor__list li')).toHaveLength(1)
    expect(
      container.querySelector('.block-editor__paragraph'),
    ).toBeInTheDocument()
  })

  it('改表格切格与下方插行键位后新键生效，旧键失效', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={onChange}
        shortcuts={[
          {
            id: 'table:move-cell',
            keys: ['Mod+ArrowRight', 'Mod+ArrowLeft'],
          },
          { id: 'table:insert-row-after', keys: 'Mod+Shift+ArrowDown' },
        ]}
      />,
    )
    const first = screen.getByText('A')
    const second = screen.getByText('B')
    first.focus()
    expect(fireEvent.keyDown(first, { key: 'Tab' })).toBe(true)
    expect(second).not.toHaveFocus()
    fireEvent.keyDown(first, {
      key: 'ArrowRight',
      ctrlKey: true,
    })
    expect(second).toHaveFocus()
    fireEvent.keyDown(second, { key: 'ArrowLeft', ctrlKey: true })
    expect(first).toHaveFocus()

    expect(
      fireEvent.keyDown(first, { key: 'Enter', ctrlKey: true }),
    ).toBe(true)
    expect(container.querySelectorAll('.block-editor__table tr')).toHaveLength(2)
    fireEvent.keyDown(first, {
      key: 'ArrowDown',
      ctrlKey: true,
      shiftKey: true,
    })
    expect(container.querySelectorAll('.block-editor__table tr')).toHaveLength(3)
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('默认表格 Ctrl+Enter 与 Ctrl+Shift+Enter 仍插入下方和上方行', () => {
    const { container } = render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={vi.fn()}
      />,
    )
    const first = screen.getByText('A')
    first.focus()
    fireEvent.keyDown(first, { key: 'Enter', ctrlKey: true })
    expect(container.querySelectorAll('.block-editor__table tr')).toHaveLength(3)

    const updatedFirst = screen.getByText('A')
    updatedFirst.focus()
    fireEvent.keyDown(updatedFirst, {
      key: 'Enter',
      ctrlKey: true,
      shiftKey: true,
    })
    expect(container.querySelectorAll('.block-editor__table tr')).toHaveLength(4)
  })

  it('改块拆分键位后旧 Enter 不拆分、新键拆分', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value="前半段后半段"
        onChange={onChange}
        shortcuts={[{ id: 'block:split', keys: 'Mod+Enter' }]}
      />,
    )
    const paragraph = screen.getByText('前半段后半段')
    paragraph.focus()
    setCaret(paragraph, 3)
    expect(fireEvent.keyDown(paragraph, { key: 'Enter' })).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
    expect(
      fireEvent.keyDown(paragraph, { key: 'Enter', ctrlKey: true }),
    ).toBe(false)
    expect(onChange).toHaveBeenLastCalledWith('前半段\n\n后半段')
  })

  it('改移动块键位后旧 Alt+Arrow 失效、新键按顺序对应上移和下移', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value={'第一段\n\n第二段'}
        onChange={onChange}
        shortcuts={[{ id: 'block:move', keys: ['Alt+K', 'Alt+J'] }]}
      />,
    )
    const second = screen.getByText('第二段')
    second.focus()
    expect(
      fireEvent.keyDown(second, { key: 'ArrowUp', altKey: true }),
    ).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
    expect(fireEvent.keyDown(second, { key: 'k', altKey: true })).toBe(false)
    expect(onChange).toHaveBeenLastCalledWith('第二段\n\n第一段')
  })

  it('改删除已选块键位后旧 Delete 和 Backspace 失效、新键删除', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value={'第一段\n\n第二段\n\n保留段'}
        onChange={onChange}
        shortcuts={[{ id: 'block:delete-selected', keys: 'Mod+Delete' }]}
      />,
    )
    const editor = screen.getByLabelText('块状 Markdown 编辑器')
    const handles = screen.getAllByRole('button', { name: '打开块工具' })
    fireEvent.click(handles[0]!, { ctrlKey: true })
    fireEvent.click(handles[1]!, { ctrlKey: true })

    const first = screen.getByText('第一段')
    first.focus()
    expect(fireEvent.keyDown(first, { key: 'Backspace' })).toBe(true)
    expect(fireEvent.keyDown(editor, { key: 'Delete' })).toBe(true)
    expect(onChange).not.toHaveBeenCalled()

    expect(
      fireEvent.keyDown(first, { key: 'Delete', ctrlKey: true }),
    ).toBe(false)
    expect(onChange).toHaveBeenLastCalledWith('保留段')
  })

  it('改关闭浮层键位后旧 Esc 不关闭抽屉、新键关闭', () => {
    render(
      <DocumentEditor
        value="正文"
        onChange={vi.fn()}
        shortcuts={[{ id: 'editor:close-overlay', keys: 'Mod+Escape' }]}
      />,
    )
    const paragraph = screen.getByText('正文')
    const dialog = openDrawer()
    expect(fireEvent.keyDown(paragraph, { key: 'Escape' })).toBe(true)
    expect(dialog).toBeInTheDocument()
    expect(
      fireEvent.keyDown(paragraph, { key: 'Escape', ctrlKey: true }),
    ).toBe(false)
    expect(
      screen.queryByRole('dialog', { name: '快捷键概览' }),
    ).not.toBeInTheDocument()
  })

  it('默认 Shift+Enter 在光标处插入块内换行并可通过历史撤销', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="前半后半" onChange={onChange} />,
    )
    const paragraph = screen.getByText('前半后半')
    paragraph.focus()
    setCaret(paragraph, 2)

    expect(
      fireEvent.keyDown(paragraph, { key: 'Enter', shiftKey: true }),
    ).toBe(false)
    expect(paragraph.innerHTML).toBe('前半<br>后半')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('前半  \n后半')

    const input = container.querySelector<HTMLElement>('[data-editor-input]')!
    expect(fireEvent.keyDown(input, { key: 'z', ctrlKey: true })).toBe(false)
    expect(input.textContent).toBe('前半后半')
    expect(input.innerHTML).not.toContain('<br>')
  })

  it('块内换行保留光标所在行内格式', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value="**前文后文**" onChange={onChange} />,
    )
    const input = container.querySelector<HTMLElement>('[data-editor-input]')!
    input.focus()
    const strong = container.querySelector('strong')!
    setCaret(strong, 2)

    expect(
      fireEvent.keyDown(input, { key: 'Enter', shiftKey: true }),
    ).toBe(false)
    expect(input.innerHTML).toBe('<strong>前文<br>后文</strong>')
    expect(onChange).toHaveBeenLastCalledWith('**前文  \n后文**')
  })

  it('块内换行改键后旧 Shift+Enter 被阻止、新键插入换行', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value="前半后半"
        onChange={onChange}
        shortcuts={[{ id: 'block:line-break', keys: 'Alt+Enter' }]}
      />,
    )
    const paragraph = screen.getByText('前半后半')
    paragraph.focus()
    setCaret(paragraph, 2)

    expect(
      fireEvent.keyDown(paragraph, { key: 'Enter', shiftKey: true }),
    ).toBe(false)
    expect(paragraph.innerHTML).toBe('前半后半')
    expect(onChange).not.toHaveBeenCalled()

    expect(
      fireEvent.keyDown(paragraph, { key: 'Enter', altKey: true }),
    ).toBe(false)
    expect(paragraph.innerHTML).toBe('前半<br>后半')
    expect(onChange).toHaveBeenLastCalledWith('前半  \n后半')
  })

  it('列表项块内换行改键为 Alt+Enter 或 Mod+Enter 时优先于默认列表拆分', () => {
    for (const [keys, modifier] of [
      ['Alt+Enter', { altKey: true }],
      ['Mod+Enter', { ctrlKey: true }],
    ] as const) {
      const onChange = vi.fn()
      const { container, unmount } = render(
        <DocumentEditor
          value="- 第一项"
          onChange={onChange}
          shortcuts={[{ id: 'block:line-break', keys }]}
        />,
      )
      const item = screen.getByText('第一项')
      item.focus()
      setCaret(item, item.textContent!.length)

      expect(
        fireEvent.keyDown(item, { key: 'Enter', ...modifier }),
      ).toBe(false)
      expect(item.innerHTML).toBe('第一项<br>')
      expect(container.querySelectorAll('.block-editor__list li')).toHaveLength(
        1,
      )
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onChange).not.toHaveBeenLastCalledWith('- 第一项\n-')
      unmount()
    }
  })

  it('表格单元格块内换行改键为 Ctrl+Alt+Enter 时优先于默认插行容错', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'| A |\n| --- |\n| C |'}
        onChange={onChange}
        shortcuts={[{ id: 'block:line-break', keys: 'Ctrl+Alt+Enter' }]}
      />,
    )
    const cell = screen.getByText('A')
    cell.focus()
    setCaret(cell, 1)

    expect(
      fireEvent.keyDown(cell, {
        key: 'Enter',
        ctrlKey: true,
        altKey: true,
      }),
    ).toBe(false)
    expect(cell.innerHTML).toBe('A<br>')
    expect(
      container.querySelectorAll('.block-editor__table tr'),
    ).toHaveLength(2)
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('无关上下文中的显式改键不抑制列表默认拆分', () => {
    const tableMoveOnChange = vi.fn()
    const tableMoveView = render(
      <DocumentEditor
        value="- 第一项"
        onChange={tableMoveOnChange}
        shortcuts={[{ id: 'table:move-cell', keys: 'Ctrl+Enter' }]}
      />,
    )
    const first = screen.getByText('第一项')
    first.focus()
    setCaret(first, first.textContent!.length)
    expect(
      fireEvent.keyDown(first, { key: 'Enter', ctrlKey: true }),
    ).toBe(false)
    expect(tableMoveOnChange).toHaveBeenLastCalledWith('- 第一项\n-')
    tableMoveView.unmount()

    const closeOverlayOnChange = vi.fn()
    const closeOverlayView = render(
      <DocumentEditor
        value="- 第一项"
        onChange={closeOverlayOnChange}
        shortcuts={[{ id: 'editor:close-overlay', keys: 'Alt+Enter' }]}
      />,
    )
    const second = screen.getByText('第一项')
    second.focus()
    setCaret(second, second.textContent!.length)
    expect(
      fireEvent.keyDown(second, { key: 'Enter', altKey: true }),
    ).toBe(false)
    expect(closeOverlayOnChange).toHaveBeenLastCalledWith('- 第一项\n-')
    closeOverlayView.unmount()
  })

  it('列表项内显式格式改键优先于默认列表拆分容错', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value="- 第一项"
        onChange={onChange}
        shortcuts={[{ id: 'format:bold', keys: 'Ctrl+Enter' }]}
      />,
    )
    const item = screen.getByText('第一项')
    selectText(item)

    expect(
      fireEvent.keyDown(item, { key: 'Enter', ctrlKey: true }),
    ).toBe(false)
    expect(onChange).toHaveBeenLastCalledWith('- **第一项**')
  })

  it('其他命令显式改键同样优先于默认宽松容错匹配', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={onChange}
        shortcuts={[{ id: 'table:move-cell', keys: 'Ctrl+Alt+Enter' }]}
      />,
    )
    const first = screen.getByText('A')
    const second = screen.getByText('B')
    first.focus()
    setCaret(first, 1)

    expect(
      fireEvent.keyDown(first, {
        key: 'Enter',
        ctrlKey: true,
        altKey: true,
      }),
    ).toBe(false)
    expect(second).toHaveFocus()
    expect(
      container.querySelectorAll('.block-editor__table tr'),
    ).toHaveLength(2)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('禁用块内换行后 Shift+Enter 被阻止且不插入换行', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value="前半后半"
        onChange={onChange}
        shortcuts={[{ id: 'block:line-break', keys: null }]}
      />,
    )
    const paragraph = screen.getByText('前半后半')
    paragraph.focus()
    setCaret(paragraph, 2)

    expect(
      fireEvent.keyDown(paragraph, { key: 'Enter', shiftKey: true }),
    ).toBe(false)
    expect(paragraph.innerHTML).toBe('前半后半')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('列表项和表格单元格支持块内换行提交', () => {
    const onChange = vi.fn()
    const listView = render(
      <DocumentEditor value="- 第一项" onChange={onChange} />,
    )
    const item = screen.getByText('第一项')
    item.focus()
    setCaret(item, item.textContent!.length)
    expect(
      fireEvent.keyDown(item, { key: 'Enter', shiftKey: true }),
    ).toBe(false)
    expect(item.innerHTML).toBe('第一项<br>')
    expect(onChange).toHaveBeenCalledTimes(1)
    listView.unmount()

    onChange.mockClear()
    const tableView = render(
      <DocumentEditor
        value={'| A |\n| --- |\n| C |'}
        onChange={onChange}
      />,
    )
    const cell = screen.getByText('A')
    cell.focus()
    setCaret(cell, 1)
    expect(
      fireEvent.keyDown(cell, { key: 'Enter', shiftKey: true }),
    ).toBe(false)
    expect(cell.innerHTML).toBe('A<br>')
    expect(onChange).toHaveBeenCalledTimes(1)
    tableView.unmount()
  })

  it('代码 textarea 默认与改键后的块内换行真正插入换行', () => {
    const onChange = vi.fn()
    const defaultView = render(
      <DocumentEditor
        value={'```ts\nconst a = 1\n```'}
        onChange={onChange}
      />,
    )
    const textarea = screen.getByLabelText(
      '代码内容',
    ) as HTMLTextAreaElement
    textarea.focus()
    textarea.setSelectionRange(5, 5)
    expect(
      fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true }),
    ).toBe(false)
    expect(textarea.value).toBe('const\n a = 1')
    expect(textarea.selectionStart).toBe(6)
    expect(onChange).toHaveBeenLastCalledWith('```ts\nconst\n a = 1\n```')
    defaultView.unmount()

    onChange.mockClear()
    const remappedView = render(
      <DocumentEditor
        value={'```ts\nconst a = 1\n```'}
        onChange={onChange}
        shortcuts={[{ id: 'block:line-break', keys: 'Alt+Enter' }]}
      />,
    )
    const remapped = screen.getByLabelText(
      '代码内容',
    ) as HTMLTextAreaElement
    remapped.focus()
    remapped.setSelectionRange(5, 5)
    expect(
      fireEvent.keyDown(remapped, { key: 'Enter', shiftKey: true }),
    ).toBe(false)
    expect(remapped.value).toBe('const a = 1')
    expect(onChange).not.toHaveBeenCalled()
    expect(
      fireEvent.keyDown(remapped, { key: 'Enter', altKey: true }),
    ).toBe(false)
    expect(remapped.value).toBe('const\n a = 1')
    expect(onChange).toHaveBeenLastCalledWith('```ts\nconst\n a = 1\n```')
    remappedView.unmount()

    onChange.mockClear()
    render(
      <DocumentEditor
        value={'```ts\nconst a = 1\n```'}
        onChange={onChange}
        shortcuts={[{ id: 'block:line-break', keys: null }]}
      />,
    )
    const disabled = screen.getByLabelText(
      '代码内容',
    ) as HTMLTextAreaElement
    disabled.focus()
    disabled.setSelectionRange(5, 5)
    expect(
      fireEvent.keyDown(disabled, { key: 'Enter', shiftKey: true }),
    ).toBe(false)
    expect(disabled.value).toBe('const a = 1')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('代码 textarea 默认撤销重做键无需 keyCode 也能生效', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value={'```ts\nabc\n```'}
        onChange={onChange}
      />,
    )
    const textarea = screen.getByLabelText(
      '代码内容',
    ) as HTMLTextAreaElement
    textarea.focus()
    fireEvent.change(textarea, { target: { value: 'abcd' } })

    expect(fireEvent.keyDown(textarea, { key: 'z', ctrlKey: true })).toBe(
      false,
    )
    expect(textarea.value).toBe('abc')
    expect(onChange).toHaveBeenLastCalledWith('```ts\nabc\n```')

    expect(
      fireEvent.keyDown(textarea, {
        key: 'z',
        ctrlKey: true,
        shiftKey: true,
      }),
    ).toBe(false)
    expect(textarea.value).toBe('abcd')

    expect(fireEvent.keyDown(textarea, { key: 'z', ctrlKey: true })).toBe(
      false,
    )
    expect(textarea.value).toBe('abc')
    expect(fireEvent.keyDown(textarea, { key: 'y', ctrlKey: true })).toBe(
      false,
    )
    expect(textarea.value).toBe('abcd')
  })

  it('代码 textarea 撤销重做改键后真正生效，旧默认键被阻止', () => {
    const onChange = vi.fn()
    const events = vi.fn()
    const ref = createRef<DocumentEditorHandle>()
    render(
      <DocumentEditor
        ref={ref}
        value={'```ts\nabc\n```'}
        onChange={onChange}
        onEditorEvent={events}
        shortcuts={[
          { id: 'editor:undo', keys: 'Alt+U' },
          { id: 'editor:redo', keys: 'Alt+Shift+U' },
        ]}
      />,
    )
    const textarea = screen.getByLabelText(
      '代码内容',
    ) as HTMLTextAreaElement
    textarea.focus()
    fireEvent.change(textarea, { target: { value: 'abcd' } })
    expect(ref.current!.getDocumentSnapshot().blocks[0]!.text).toBe('abcd')
    events.mockClear()

    expect(
      fireEvent.keyDown(textarea, { key: 'z', ctrlKey: true, keyCode: 90 }),
    ).toBe(false)
    expect(
      fireEvent.keyDown(textarea, {
        key: 'z',
        ctrlKey: true,
        shiftKey: true,
        keyCode: 90,
      }),
    ).toBe(false)
    expect(
      fireEvent.keyDown(textarea, { key: 'y', ctrlKey: true, keyCode: 89 }),
    ).toBe(false)
    expect(textarea.value).toBe('abcd')
    expect(ref.current!.getDocumentSnapshot().blocks[0]!.text).toBe('abcd')
    expect(events).not.toHaveBeenCalled()

    expect(
      fireEvent.keyDown(textarea, { key: 'u', altKey: true }),
    ).toBe(false)
    expect(textarea.value).toBe('abc')
    expect(ref.current!.getDocumentSnapshot().blocks[0]!.text).toBe('abc')
    expect(onChange).toHaveBeenLastCalledWith('```ts\nabc\n```')
    let sources = events.mock.calls
      .map(([event]) => event as { type?: string; source?: string })
      .filter((event) => event.type === 'document')
      .map((event) => event.source)
    expect(sources).toEqual(['undo'])
    events.mockClear()

    expect(
      fireEvent.keyDown(textarea, {
        key: 'U',
        altKey: true,
        shiftKey: true,
      }),
    ).toBe(false)
    expect(textarea.value).toBe('abcd')
    expect(ref.current!.getDocumentSnapshot().blocks[0]!.text).toBe('abcd')
    sources = events.mock.calls
      .map(([event]) => event as { type?: string; source?: string })
      .filter((event) => event.type === 'document')
      .map((event) => event.source)
    expect(sources).toEqual(['redo'])

    expect(
      fireEvent.keyDown(textarea, {
        key: 'u',
        altKey: true,
        isComposing: true,
      }),
    ).toBe(true)
    expect(textarea.value).toBe('abcd')
  })

  it('代码 textarea 禁用撤销重做后旧默认键被阻止且不改内容', () => {
    const onChange = vi.fn()
    const ref = createRef<DocumentEditorHandle>()
    render(
      <DocumentEditor
        ref={ref}
        value={'```ts\nabc\n```'}
        onChange={onChange}
        shortcuts={[
          { id: 'editor:undo', keys: null },
          { id: 'editor:redo', keys: null },
        ]}
      />,
    )
    const textarea = screen.getByLabelText(
      '代码内容',
    ) as HTMLTextAreaElement
    textarea.focus()
    fireEvent.change(textarea, { target: { value: 'abcd' } })
    onChange.mockClear()

    expect(
      fireEvent.keyDown(textarea, { key: 'z', ctrlKey: true, keyCode: 90 }),
    ).toBe(false)
    expect(
      fireEvent.keyDown(textarea, {
        key: 'z',
        ctrlKey: true,
        shiftKey: true,
        keyCode: 90,
      }),
    ).toBe(false)
    expect(
      fireEvent.keyDown(textarea, { key: 'y', ctrlKey: true, keyCode: 89 }),
    ).toBe(false)
    expect(textarea.value).toBe('abcd')
    expect(ref.current!.getDocumentSnapshot().blocks[0]!.text).toBe('abcd')
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('默认键位容错与改键精确匹配', () => {
  it('默认 Ctrl+Shift 组合仍触发加粗、斜体、下划线和链接', () => {
    for (const [key, expected] of [
      ['b', '**正文**'],
      ['i', '*正文*'],
      ['u', '<u>正文</u>'],
    ] as const) {
      const onChange = vi.fn()
      const { unmount } = render(
        <DocumentEditor value="正文" onChange={onChange} />,
      )
      const paragraph = screen.getByText('正文')
      selectText(paragraph)
      expect(
        fireEvent.keyDown(paragraph, {
          key,
          ctrlKey: true,
          shiftKey: true,
        }),
      ).toBe(false)
      expect(onChange).toHaveBeenLastCalledWith(expected)
      unmount()
    }

    const onChange = vi.fn()
    const { unmount } = render(
      <DocumentEditor
        value="正文"
        onChange={onChange}
        onRequestLink={() => 'https://example.com'}
      />,
    )
    const paragraph = screen.getByText('正文')
    selectText(paragraph)
    expect(
      fireEvent.keyDown(paragraph, {
        key: 'k',
        ctrlKey: true,
        shiftKey: true,
      }),
    ).toBe(false)
    expect(onChange).toHaveBeenLastCalledWith(
      '[正文](https://example.com)',
    )
    unmount()
  })

  it('默认列表 Ctrl+Enter 拆分、Ctrl+Tab 缩进、Ctrl+Backspace 退出空列表', () => {
    const splitOnChange = vi.fn()
    const splitView = render(
      <DocumentEditor value="- 第一项" onChange={splitOnChange} />,
    )
    const item = screen.getByText('第一项')
    item.focus()
    setCaret(item, item.textContent!.length)
    expect(
      fireEvent.keyDown(item, { key: 'Enter', ctrlKey: true }),
    ).toBe(false)
    expect(splitOnChange).toHaveBeenLastCalledWith('- 第一项\n-')
    splitView.unmount()

    const indentOnChange = vi.fn()
    const indentView = render(
      <DocumentEditor
        value={'- 父项\n- 子项'}
        onChange={indentOnChange}
      />,
    )
    const child = screen.getByText('子项')
    child.focus()
    expect(fireEvent.keyDown(child, { key: 'Tab', ctrlKey: true })).toBe(
      false,
    )
    expect(indentOnChange).toHaveBeenLastCalledWith('- 父项\n  - 子项')
    indentView.unmount()

    const exitView = render(
      <DocumentEditor value={'- 第一项\n- 临时项'} onChange={vi.fn()} />,
    )
    const temp = screen.getByText('临时项')
    temp.innerHTML = ''
    fireEvent.input(temp)
    expect(
      fireEvent.keyDown(temp, { key: 'Backspace', ctrlKey: true }),
    ).toBe(false)
    expect(
      exitView.container.querySelectorAll('.block-editor__list li'),
    ).toHaveLength(1)
    expect(
      exitView.container.querySelector('.block-editor__paragraph'),
    ).toBeInTheDocument()
    exitView.unmount()
  })

  it('默认表格 Ctrl+Tab 移动单元格、Ctrl+Alt+Enter 插入下方行', () => {
    const moveView = render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={vi.fn()}
      />,
    )
    const first = screen.getByText('A')
    const second = screen.getByText('B')
    first.focus()
    expect(fireEvent.keyDown(first, { key: 'Tab', ctrlKey: true })).toBe(
      false,
    )
    expect(second).toHaveFocus()
    moveView.unmount()

    const onChange = vi.fn()
    const insertView = render(
      <DocumentEditor
        value={'| A | B |\n| --- | --- |\n| C | D |'}
        onChange={onChange}
      />,
    )
    const cell = screen.getByText('A')
    cell.focus()
    expect(
      fireEvent.keyDown(cell, {
        key: 'Enter',
        ctrlKey: true,
        altKey: true,
      }),
    ).toBe(false)
    expect(
      insertView.container.querySelectorAll('.block-editor__table tr'),
    ).toHaveLength(3)
    expect(onChange).toHaveBeenCalledOnce()
    insertView.unmount()
  })

  it('默认 Alt+Shift+ArrowUp/Down 移动当前块', () => {
    const upOnChange = vi.fn()
    const upView = render(
      <DocumentEditor
        value={'第一段\n\n第二段'}
        onChange={upOnChange}
      />,
    )
    const second = screen.getByText('第二段')
    second.focus()
    expect(
      fireEvent.keyDown(second, {
        key: 'ArrowUp',
        altKey: true,
        shiftKey: true,
      }),
    ).toBe(false)
    expect(upOnChange).toHaveBeenLastCalledWith('第二段\n\n第一段')
    upView.unmount()

    const downOnChange = vi.fn()
    const downView = render(
      <DocumentEditor
        value={'第一段\n\n第二段'}
        onChange={downOnChange}
      />,
    )
    const first = screen.getByText('第一段')
    first.focus()
    expect(
      fireEvent.keyDown(first, {
        key: 'ArrowDown',
        altKey: true,
        shiftKey: true,
      }),
    ).toBe(false)
    expect(downOnChange).toHaveBeenLastCalledWith('第二段\n\n第一段')
    downView.unmount()
  })

  it('默认 Alt+Escape 关闭快捷键概览浮层', () => {
    render(<DocumentEditor value="正文" onChange={vi.fn()} />)
    const paragraph = screen.getByText('正文')
    const dialog = openDrawer()
    expect(
      fireEvent.keyDown(paragraph, { key: 'Escape', altKey: true }),
    ).toBe(false)
    expect(dialog).not.toBeInTheDocument()
  })

  it('抽屉打开时列表内显式关闭浮层键优先关闭而不是拆分', () => {
    render(
      <DocumentEditor
        value="- 第一项"
        onChange={vi.fn()}
        shortcuts={[{ id: 'editor:close-overlay', keys: 'Alt+Enter' }]}
      />,
    )
    const item = screen.getByText('第一项')
    const dialog = openDrawer()
    expect(
      fireEvent.keyDown(item, { key: 'Enter', altKey: true }),
    ).toBe(false)
    expect(dialog).not.toBeInTheDocument()
    expect(document.querySelectorAll('.block-editor__list li')).toHaveLength(1)
  })

  it('宿主显式改键严格匹配，不继承默认容错；仅改元数据保留默认容错', () => {
    const onChange = vi.fn()
    const overrideView = render(
      <DocumentEditor
        value="正文"
        onChange={onChange}
        shortcuts={[{ id: 'format:bold', keys: 'Alt+B' }]}
      />,
    )
    let paragraph = screen.getByText('正文')
    selectText(paragraph)
    expect(
      fireEvent.keyDown(paragraph, {
        key: 'b',
        ctrlKey: true,
        shiftKey: true,
      }),
    ).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
    selectText(paragraph)
    expect(fireEvent.keyDown(paragraph, { key: 'b', altKey: true })).toBe(
      false,
    )
    expect(onChange).toHaveBeenLastCalledWith('**正文**')
    overrideView.unmount()

    const metadataOnChange = vi.fn()
    const metadataView = render(
      <DocumentEditor
        value="正文"
        onChange={metadataOnChange}
        shortcuts={[{ id: 'format:bold', label: '加粗文本' }]}
      />,
    )
    paragraph = screen.getByText('正文')
    selectText(paragraph)
    expect(
      fireEvent.keyDown(paragraph, {
        key: 'b',
        ctrlKey: true,
        shiftKey: true,
      }),
    ).toBe(false)
    expect(metadataOnChange).toHaveBeenLastCalledWith('**正文**')
    metadataView.unmount()
  })

  it('宿主自定义键位严格匹配，不继承内置默认容错', () => {
    const run = vi.fn(() => true)
    render(
      <DocumentEditor
        value="正文"
        onChange={vi.fn()}
        shortcuts={[{ id: 'host.custom', keys: 'Alt+T', run }]}
      />,
    )
    const paragraph = screen.getByText('正文')
    paragraph.focus()
    expect(
      fireEvent.keyDown(paragraph, {
        key: 't',
        altKey: true,
        shiftKey: true,
      }),
    ).toBe(true)
    expect(run).not.toHaveBeenCalled()
    expect(fireEvent.keyDown(paragraph, { key: 't', altKey: true })).toBe(
      false,
    )
    expect(run).toHaveBeenCalledOnce()
  })
})

describe('单事件显式分发', () => {
  it('列表显式撤销优先于默认拆分且只执行一次', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value="- 修改前"
        onChange={onChange}
        shortcuts={[{ id: 'editor:undo', keys: 'Ctrl+Enter' }]}
      />,
    )
    const item = screen.getByText('修改前')
    item.focus()
    item.innerHTML = '修改后'
    fireEvent.input(item)
    onChange.mockClear()

    expect(
      fireEvent.keyDown(item, { key: 'Enter', ctrlKey: true }),
    ).toBe(false)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('- 修改前')
    expect(container.querySelectorAll('.block-editor__list li')).toHaveLength(1)
    expect(screen.getByText('修改前')).toBeInTheDocument()
  })

  it('段落显式撤销优先于默认块内换行且只执行一次', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value="修改前"
        onChange={onChange}
        shortcuts={[{ id: 'editor:undo', keys: 'Shift+Enter' }]}
      />,
    )
    const paragraph = screen.getByText('修改前')
    paragraph.focus()
    paragraph.innerHTML = '修改后'
    fireEvent.input(paragraph)
    onChange.mockClear()

    expect(
      fireEvent.keyDown(paragraph, { key: 'Enter', shiftKey: true }),
    ).toBe(false)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('修改前')
    const input = container.querySelector('[data-editor-input]')!
    expect(input.innerHTML).toBe('修改前')
  })

  it('段落显式格式优先于根级默认撤销且只执行一次', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value="正文"
        onChange={onChange}
        shortcuts={[{ id: 'format:bold', keys: 'Ctrl+Z' }]}
      />,
    )
    const paragraph = screen.getByText('正文')
    selectText(paragraph)

    expect(fireEvent.keyDown(paragraph, { key: 'z', ctrlKey: true })).toBe(
      false,
    )
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('**正文**')
  })

  it('表格显式撤销优先于默认插行且只执行一次', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'| A |\n| --- |\n| C |'}
        onChange={onChange}
        shortcuts={[{ id: 'editor:undo', keys: 'Ctrl+Alt+Enter' }]}
      />,
    )
    const cell = screen.getByText('A')
    cell.focus()
    cell.innerHTML = 'B'
    fireEvent.input(cell)
    expect(onChange).toHaveBeenLastCalledWith('| B |\n| --- |\n| C |')
    onChange.mockClear()
    const rows = container.querySelectorAll('.block-editor__table tr').length

    expect(
      fireEvent.keyDown(cell, {
        key: 'Enter',
        ctrlKey: true,
        altKey: true,
      }),
    ).toBe(false)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('| A |\n| --- |\n| C |')
    expect(container.querySelectorAll('.block-editor__table tr')).toHaveLength(
      rows,
    )
    expect(screen.getByText('A')).toBeInTheDocument()
  })

  it('列表显式保存优先于默认拆分且只保存一次', () => {
    const onChange = vi.fn()
    const onSave = vi.fn()
    const { container } = render(
      <DocumentEditor
        value="- 第一项"
        onChange={onChange}
        onSaveShortcut={onSave}
        shortcuts={[{ id: 'editor:save', keys: 'Ctrl+Enter' }]}
      />,
    )
    const item = screen.getByText('第一项')
    item.focus()
    setCaret(item, item.textContent!.length)

    expect(
      fireEvent.keyDown(item, { key: 'Enter', ctrlKey: true }),
    ).toBe(false)
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onChange).not.toHaveBeenCalled()
    expect(container.querySelectorAll('.block-editor__list li')).toHaveLength(1)
    expect(screen.getByText('第一项')).toBeInTheDocument()
  })

  it('代码 textarea 显式保存优先于默认换行和撤销且只触发一次', () => {
    for (const [keys, key, modifier] of [
      ['Shift+Enter', 'Enter', { shiftKey: true }],
      ['Ctrl+Z', 'z', { ctrlKey: true }],
    ] as const) {
      const onChange = vi.fn()
      const onSave = vi.fn()
      const { unmount } = render(
        <DocumentEditor
          value={'```ts\nconst a = 1\n```'}
          onChange={onChange}
          onSaveShortcut={onSave}
          shortcuts={[{ id: 'editor:save', keys }]}
        />,
      )
      const textarea = screen.getByLabelText(
        '代码内容',
      ) as HTMLTextAreaElement
      textarea.focus()
      fireEvent.change(textarea, { target: { value: 'const a = 2' } })
      onChange.mockClear()
      textarea.setSelectionRange(5, 5)

      expect(fireEvent.keyDown(textarea, { key, ...modifier })).toBe(false)
      expect(onSave).toHaveBeenCalledTimes(1)
      expect(textarea.value).toBe('const a = 2')
      expect(onChange).not.toHaveBeenCalled()
      unmount()
    }
  })

  it('代码 textarea 显式撤销重做优先于默认换行/撤销且只触发一次', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value={'```ts\nabc\n```'}
        onChange={onChange}
        shortcuts={[
          { id: 'editor:undo', keys: 'Shift+Enter' },
          { id: 'editor:redo', keys: 'Ctrl+Z' },
        ]}
      />,
    )
    const textarea = screen.getByLabelText(
      '代码内容',
    ) as HTMLTextAreaElement
    textarea.focus()
    fireEvent.change(textarea, { target: { value: 'abcd' } })
    onChange.mockClear()

    expect(
      fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true }),
    ).toBe(false)
    expect(textarea.value).toBe('abc')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('```ts\nabc\n```')

    onChange.mockClear()
    expect(fireEvent.keyDown(textarea, { key: 'z', ctrlKey: true })).toBe(
      false,
    )
    expect(textarea.value).toBe('abcd')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('```ts\nabcd\n```')
  })

  it('默认撤销一次按键只触发一次 onChange', () => {
    const onChange = vi.fn()
    render(<DocumentEditor value="修改前" onChange={onChange} />)
    const paragraph = screen.getByText('修改前')
    paragraph.focus()
    paragraph.innerHTML = '修改后'
    fireEvent.input(paragraph)
    onChange.mockClear()

    expect(fireEvent.keyDown(paragraph, { key: 'z', ctrlKey: true })).toBe(
      false,
    )
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('修改前')
  })

  it('programmatic 选区未派发 selectionchange 时显式格式仍生效', () => {
    const listOnChange = vi.fn()
    const listView = render(
      <DocumentEditor
        value="- 第一项"
        onChange={listOnChange}
        shortcuts={[{ id: 'format:bold', keys: 'Ctrl+Enter' }]}
      />,
    )
    const item = screen.getByText('第一项')
    selectTextWithoutSelectionChange(item)

    expect(
      fireEvent.keyDown(item, { key: 'Enter', ctrlKey: true }),
    ).toBe(false)
    expect(listOnChange).toHaveBeenCalledTimes(1)
    expect(listOnChange).toHaveBeenLastCalledWith('- **第一项**')
    listView.unmount()

    const tableOnChange = vi.fn()
    const tableView = render(
      <DocumentEditor
        value={'| A |\n| --- |\n| C |'}
        onChange={tableOnChange}
        shortcuts={[{ id: 'format:bold', keys: 'Ctrl+Enter' }]}
      />,
    )
    const cell = screen.getByText('A')
    selectTextWithoutSelectionChange(cell)

    expect(
      fireEvent.keyDown(cell, { key: 'Enter', ctrlKey: true }),
    ).toBe(false)
    expect(tableOnChange).toHaveBeenCalledTimes(1)
    expect(
      tableView.container.querySelector('[data-table-cell-input]')?.innerHTML,
    ).toBe('<strong>A</strong>')
    tableView.unmount()
  })

  it('选块时显式删块键改到 Escape 只清空选区不删除', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'第一段\n\n第二段'}
        onChange={onChange}
        shortcuts={[{ id: 'block:delete-selected', keys: 'Escape' }]}
      />,
    )
    const handles = screen.getAllByRole('button', { name: '打开块工具' })
    fireEvent.click(handles[0], { ctrlKey: true })
    fireEvent.click(handles[1], { ctrlKey: true })
    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(2)

    const paragraph = screen.getByText('第一段')
    paragraph.focus()
    expect(fireEvent.keyDown(paragraph, { key: 'Escape' })).toBe(false)
    expect(onChange).not.toHaveBeenCalled()
    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(0)
    expect(screen.getByText('第一段')).toBeInTheDocument()
    expect(screen.getByText('第二段')).toBeInTheDocument()
  })

  it('块菜单打开时显式删块键改到 Escape 只关闭菜单并保留选区', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'第一段\n\n第二段'}
        onChange={onChange}
        shortcuts={[{ id: 'block:delete-selected', keys: 'Escape' }]}
      />,
    )
    const handles = screen.getAllByRole('button', { name: '打开块工具' })
    fireEvent.click(handles[0], { ctrlKey: true })
    fireEvent.click(handles[1], { ctrlKey: true })
    fireEvent.contextMenu(screen.getByText('第一段'), {
      clientX: 40,
      clientY: 20,
    })
    const menu = screen.getByRole('menu', { name: '块选区操作' })
    const cut = within(menu).getByRole('menuitem', { name: '剪切' })
    expect(cut).toHaveFocus()

    fireEvent.keyDown(cut, { key: 'Escape' })
    expect(
      screen.queryByRole('menu', { name: '块选区操作' }),
    ).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(2)
    expect(screen.getByText('第一段')).toBeInTheDocument()
    expect(screen.getByText('第二段')).toBeInTheDocument()
  })

  it('移动落点状态下显式删除/保存/移动键让位给落点操作', () => {
    const frames = mockFrames()
    const onChange = vi.fn()
    const onSave = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'甲\n\n乙\n\n丙\n\n丁'}
        onChange={onChange}
        onSaveShortcut={onSave}
        shortcuts={[
          { id: 'block:delete-selected', keys: 'Escape' },
          { id: 'editor:save', keys: 'Enter' },
          { id: 'block:move', keys: 'ArrowDown' },
        ]}
      />,
    )
    const handles = screen.getAllByRole('button', { name: '打开块工具' })
    fireEvent.click(handles[0], { ctrlKey: true })
    fireEvent.click(handles[1], { ctrlKey: true })
    fireEvent.click(screen.getByRole('button', { name: '移动所选块' }))

    const confirm = screen.getByRole('button', { name: '确认移动' })
    expect(confirm).toHaveFocus()
    fireEvent.keyDown(confirm, { key: 'ArrowDown' })
    expect(screen.getByRole('button', { name: '移动到末尾' })).toHaveAttribute(
      'aria-current',
      'true',
    )
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.keyDown(confirm, { key: 'Escape' })
    expect(onChange).not.toHaveBeenCalled()
    expect(onSave).not.toHaveBeenCalled()
    expect(screen.queryByText(/选择移动落点/)).not.toBeInTheDocument()
    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: '移动所选块' }))
    const confirmAgain = screen.getByRole('button', { name: '确认移动' })
    fireEvent.keyDown(confirmAgain, { key: 'ArrowDown' })
    expect(screen.getByRole('button', { name: '移动到末尾' })).toHaveAttribute(
      'aria-current',
      'true',
    )
    fireEvent.keyDown(confirmAgain, { key: 'Enter' })
    flushFrames(frames)
    expect(onSave).not.toHaveBeenCalled()
    expect(onChange).toHaveBeenLastCalledWith('丙\n\n丁\n\n甲\n\n乙')
  })

  it('尾部草稿上显式保存键改到 Escape 只丢弃草稿且不保存', () => {
    const frames = mockFrames()
    const onChange = vi.fn()
    const onSave = vi.fn()
    const { container } = render(
      <DocumentEditor
        value="甲"
        onChange={onChange}
        onSaveShortcut={onSave}
        shortcuts={[{ id: 'editor:save', keys: 'Escape' }]}
      />,
    )
    const documentSurface = container.querySelector<HTMLElement>(
      '.block-editor__document',
    )!
    fireEvent.click(documentSurface)
    flushFrames(frames)
    const editables = container.querySelectorAll<HTMLElement>(
      '[data-editor-input]',
    )
    expect(editables).toHaveLength(2)
    const draft = editables[1]!
    expect(draft).toHaveFocus()

    expect(fireEvent.keyDown(draft, { key: 'Escape' })).toBe(false)
    flushFrames(frames)
    expect(onSave).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
    expect(container.querySelectorAll('[data-editor-input]')).toHaveLength(1)
    expect(screen.getByText('甲')).toHaveFocus()
  })

  it('实时选区已清空时不再用陈旧选区执行格式命令', () => {
    const onChange = vi.fn()
    render(<DocumentEditor value="正文" onChange={onChange} />)
    const paragraph = screen.getByText('正文')
    selectText(paragraph)
    clearSelection()

    expect(fireEvent.keyDown(paragraph, { key: 'b', ctrlKey: true })).toBe(
      true,
    )
    expect(onChange).not.toHaveBeenCalled()
  })

  it('选块且浮层打开时显式关闭浮层键优先于清空选区且不删除', () => {
    for (const [keys, eventInit] of [
      ['Escape', { key: 'Escape' }],
      ['Mod+Escape', { key: 'Escape', ctrlKey: true }],
      ['Alt+Escape', { key: 'Escape', altKey: true }],
    ] as const) {
      const onChange = vi.fn()
      const view = render(
        <DocumentEditor
          value={'第一段\n\n第二段'}
          onChange={onChange}
          shortcuts={[
            { id: 'editor:close-overlay', keys },
            { id: 'block:delete-selected', keys },
          ]}
        />,
      )
      const handles = screen.getAllByRole('button', { name: '打开块工具' })
      fireEvent.click(handles[0], { ctrlKey: true })
      fireEvent.click(handles[1], { ctrlKey: true })
      const paragraph = screen.getByText('第一段')
      const dialog = openDrawer()
      expect(dialog).toBeInTheDocument()
      paragraph.focus()

      expect(fireEvent.keyDown(paragraph, eventInit)).toBe(false)
      expect(
        screen.queryByRole('dialog', { name: '快捷键概览' }),
      ).not.toBeInTheDocument()
      expect(onChange).not.toHaveBeenCalled()
      expect(
        view.container.querySelectorAll('.is-multi-selected'),
      ).toHaveLength(2)
      expect(screen.getByText('第一段')).toBeInTheDocument()
      expect(screen.getByText('第二段')).toBeInTheDocument()
      view.unmount()
    }
  })

  it('移动态且浮层打开时显式关闭浮层键只关闭浮层并保留移动态', () => {
    const frames = mockFrames()
    const onChange = vi.fn()
    const onSave = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'甲\n\n乙\n\n丙\n\n丁'}
        onChange={onChange}
        onSaveShortcut={onSave}
        shortcuts={[
          { id: 'editor:close-overlay', keys: 'Escape' },
          { id: 'block:delete-selected', keys: 'Escape' },
          { id: 'editor:save', keys: 'Escape' },
        ]}
      />,
    )
    const handles = screen.getAllByRole('button', { name: '打开块工具' })
    fireEvent.click(handles[0], { ctrlKey: true })
    fireEvent.click(handles[1], { ctrlKey: true })
    fireEvent.click(screen.getByRole('button', { name: '移动所选块' }))
    const confirm = screen.getByRole('button', { name: '确认移动' })
    expect(confirm).toHaveFocus()
    const dialog = openDrawer()
    expect(dialog).toBeInTheDocument()
    expect(screen.getByText(/选择移动落点/)).toBeInTheDocument()
    confirm.focus()

    expect(fireEvent.keyDown(confirm, { key: 'Escape' })).toBe(false)
    expect(
      screen.queryByRole('dialog', { name: '快捷键概览' }),
    ).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
    expect(onSave).not.toHaveBeenCalled()
    expect(screen.getByText(/选择移动落点/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: '移动到第 4 块前' }),
    ).toHaveAttribute('aria-current', 'true')
    expect(container.querySelectorAll('.is-multi-selected')).toHaveLength(2)

    const activeConfirm = screen.getByRole('button', { name: '确认移动' })
    fireEvent.keyDown(activeConfirm, { key: 'ArrowDown' })
    expect(screen.getByRole('button', { name: '移动到末尾' })).toHaveAttribute(
      'aria-current',
      'true',
    )
    fireEvent.keyDown(activeConfirm, { key: 'Enter' })
    flushFrames(frames)
    expect(onSave).not.toHaveBeenCalled()
    expect(onChange).toHaveBeenLastCalledWith('丙\n\n丁\n\n甲\n\n乙')
  })

  it('尾部草稿且浮层打开时显式关闭浮层键只关闭浮层并保留草稿', () => {
    const frames = mockFrames()
    const onChange = vi.fn()
    const onSave = vi.fn()
    const { container } = render(
      <DocumentEditor
        value="甲"
        onChange={onChange}
        onSaveShortcut={onSave}
        shortcuts={[
          { id: 'editor:close-overlay', keys: 'Escape' },
          { id: 'editor:save', keys: 'Escape' },
        ]}
      />,
    )
    const documentSurface = container.querySelector<HTMLElement>(
      '.block-editor__document',
    )!
    fireEvent.click(documentSurface)
    flushFrames(frames)
    const draft = container.querySelectorAll<HTMLElement>(
      '[data-editor-input]',
    )[1]!
    expect(draft).toHaveFocus()
    const dialog = openDrawer()
    expect(dialog).toBeInTheDocument()
    draft.innerHTML = '草稿'

    expect(fireEvent.keyDown(draft, { key: 'Escape' })).toBe(false)
    expect(
      screen.queryByRole('dialog', { name: '快捷键概览' }),
    ).not.toBeInTheDocument()
    expect(onSave).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
    expect(container.querySelectorAll('[data-editor-input]')).toHaveLength(2)
    expect(draft).toHaveTextContent('草稿')
    expect(draft).toHaveFocus()
  })
})
