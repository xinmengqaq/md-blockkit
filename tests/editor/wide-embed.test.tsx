/// <reference types="node" />

import { readFileSync } from 'node:fs'

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import { Playground } from '../../playground/Playground'
import {
  act,
  DocumentEditor,
  fireEvent,
  render,
  screen,
  within,
} from '../helpers'

beforeAll(async () => {
  await preloadEditorFeatures(['floating-overlays', 'table-block', 'code-block'])
})

const readCss = (path: string) => readFileSync(path, 'utf8')

describe('宽屏嵌入与滚动', () => {
  afterEach(() => vi.restoreAllMocks())

  it('宽表格只在自身滚动区域横向滚动，长代码自动换行', () => {
    const tableCss = readCss('src/editor/blocks/table/table.css')
    expect(tableCss).toMatch(
      /\.block-editor__table-scroll\s*\{[^}]*max-width:\s*100%[^}]*overflow-x:\s*auto/s,
    )
    expect(tableCss).toMatch(
      /\.block-editor__table-wrap\s*\{[^}]*max-width:\s*100%/s,
    )

    const blocksCss = readCss('src/editor/styles/blocks.css')
    expect(blocksCss).toMatch(
      /\.block-editor__code\s*\{[^}]*max-width:\s*100%[^}]*min-width:\s*0/s,
    )
    expect(blocksCss).toMatch(
      /\.block-editor__code-highlight,\s*\.block-editor__code-textarea\s*\{[^}]*overflow-wrap:\s*anywhere[^}]*white-space:\s*pre-wrap/s,
    )
    expect(blocksCss).toMatch(
      /\.block-editor__code-viewport\s*\{[^}]*overflow:\s*hidden/s,
    )
    expect(blocksCss).toMatch(
      /\.block-editor__code-language--text\s*\{[^}]*overflow:\s*hidden[^}]*text-overflow:\s*ellipsis[^}]*white-space:\s*nowrap/s,
    )
    expect(blocksCss).toMatch(
      /\.block-editor__code-copy\s*\{[^}]*flex:\s*0 0 auto/s,
    )
    expect(blocksCss).toMatch(
      /\.block-editor__code-copy\s*\{[^}]*border-radius:\s*var\(--mbk-radius-md\)/s,
    )

    const layoutCss = readCss('src/editor/styles/layout.css')
    expect(layoutCss).toMatch(/\.block-editor\s*\{[^}]*min-width:\s*0/s)
    expect(layoutCss).toMatch(
      /\.block-editor__document\s*\{[^}]*min-width:\s*0/s,
    )
    expect(layoutCss).toMatch(/\.block-editor__block\s*\{[^}]*min-width:\s*0/s)

    const playgroundCss = readCss('playground/playground.css')
    expect(playgroundCss).toMatch(
      /\.playground__editor\s*\{[^}]*min-width:\s*0/s,
    )

    const longLine = `const line = '${'a'.repeat(300)}'`
    const { container } = render(
      <DocumentEditor
        value={`| A | B | C |\n| --- | --- | --- |\n| 长内容 | 长内容 | 长内容 |\n\n\`\`\`ts\n${longLine}\n\`\`\``}
        onChange={vi.fn()}
      />,
    )
    const scroll = container.querySelector('.block-editor__table-scroll')
    expect(scroll).toBeInTheDocument()
    expect(scroll?.querySelector('table')).toBeInTheDocument()

    const cell = screen.getAllByText('长内容')[0]
    fireEvent.contextMenu(cell)
    const tableMenu = container.querySelector('.block-editor__table-menu')
    expect(tableMenu).toBeInTheDocument()
    expect(container.querySelector('.block-editor__table-wrap')).toContainElement(
      tableMenu as HTMLElement,
    )

    const code = container.querySelector<HTMLTextAreaElement>(
      '.block-editor__code-textarea',
    )
    expect(code).toHaveValue(longLine)
  })

  it('Playground 只保留主编辑器，不再包含双实例与宿主输入框示例', () => {
    render(<Playground />)
    expect(screen.getAllByLabelText('块状 Markdown 编辑器')).toHaveLength(1)
    expect(screen.queryByLabelText('宿主输入框')).toBeNull()
    expect(screen.queryByText(/双实例/)).toBeNull()
    expect(screen.queryByText('实例 B')).toBeNull()
  })

  it('双实例与宿主输入框只响应当前目标，宿主快捷键不被抢占', () => {
    const onChangeA = vi.fn()
    const onChangeB = vi.fn()
    const onSaveA = vi.fn()
    const onSaveB = vi.fn()
    const { container } = render(
      <>
        <input aria-label="宿主输入框" defaultValue="宿主" />
        <DocumentEditor
          onChange={onChangeA}
          onSaveShortcut={onSaveA}
          value="甲"
        />
        <DocumentEditor
          onChange={onChangeB}
          onSaveShortcut={onSaveB}
          value="乙"
        />
      </>,
    )
    const editors = container.querySelectorAll<HTMLElement>('.block-editor')
    expect(editors).toHaveLength(2)
    const hostInput = screen.getByLabelText('宿主输入框')

    expect(fireEvent.keyDown(hostInput, { key: 's', ctrlKey: true })).toBe(
      true,
    )
    expect(onSaveA).not.toHaveBeenCalled()
    expect(onSaveB).not.toHaveBeenCalled()

    const blockA = screen.getByText('甲')
    const blockB = screen.getByText('乙')
    blockA.focus()
    expect(fireEvent.keyDown(blockA, { key: 's', ctrlKey: true })).toBe(false)
    expect(onSaveA).toHaveBeenCalledTimes(1)
    expect(onSaveB).not.toHaveBeenCalled()

    blockA.innerHTML = '甲改'
    fireEvent.input(blockA)
    expect(onChangeA).toHaveBeenLastCalledWith('甲改')
    expect(onChangeB).not.toHaveBeenCalled()

    blockB.focus()
    fireEvent.keyDown(blockB, { key: 'z', ctrlKey: true })
    expect(onChangeB).not.toHaveBeenCalled()
    expect(onChangeA).toHaveBeenLastCalledWith('甲改')

    blockA.focus()
    fireEvent.keyDown(blockA, { key: 'z', ctrlKey: true })
    expect(onChangeA).toHaveBeenLastCalledWith('甲')

    const handleA = within(editors[0]).getByRole('button', {
      name: '打开块工具',
    })
    const handleB = within(editors[1]).getByRole('button', {
      name: '打开块工具',
    })
    fireEvent.click(handleA)
    fireEvent.click(handleB)
    expect(screen.getAllByRole('menu', { name: '块工具' })).toHaveLength(2)

    fireEvent.keyDown(
      screen.getAllByRole('menu', { name: '块工具' })[0],
      { key: 'Escape' },
    )
    expect(screen.getAllByRole('menu', { name: '块工具' })).toHaveLength(1)
    expect(screen.getByRole('menu', { name: '块工具' })).toBeInTheDocument()
  })

  it('块工具浮层使用固定定位并在滚动后重新定位', async () => {
    render(<DocumentEditor value={'第一段\n\n第二段'} onChange={vi.fn()} />)
    const handles = screen.getAllByRole('button', { name: '打开块工具' })
    const handle = handles[1]
    let top = 100
    vi.spyOn(handle, 'getBoundingClientRect').mockImplementation(
      () =>
        ({
          top,
          left: 40,
          right: 68,
          bottom: top + 28,
          width: 28,
          height: 28,
          x: 40,
          y: top,
          toJSON: () => undefined,
        }) as DOMRect,
    )

    fireEvent.click(handle)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    const menu = screen.getByRole('menu', { name: '块工具' })
    expect(menu).toHaveStyle({ position: 'fixed' })
    const initialLeft = menu.style.left
    const initialTop = menu.style.top
    expect(initialLeft).not.toBe('')
    expect(initialTop).not.toBe('')
    expect(menu.style.transform).toBe('')

    top = 360
    await act(async () => {
      window.dispatchEvent(new Event('scroll'))
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(menu.style.top).not.toBe(initialTop)
    expect(menu.style.left).toBe(initialLeft)
  })
})
