/// <reference types="node" />

import { readFileSync } from 'node:fs'

import { waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import type { CodeLanguageMenuDecoration } from '@/index'
import {
  act,
  DocumentEditor,
  fireEvent,
  render,
  screen,
  within,
} from '../helpers'

beforeAll(async () => {
  await preloadEditorFeatures(['code-block'])
})

const mockRect = (
  element: HTMLElement,
  {
    top,
    left = 0,
    width = 200,
    height,
  }: { top: number; left?: number; width?: number; height: number },
) => {
  element.getBoundingClientRect = () =>
    ({
      top,
      bottom: top + height,
      left,
      right: left + width,
      width,
      height,
      x: left,
      y: top,
      toJSON: () => ({}),
    }) as DOMRect
}

const getLanguageInput = () =>
  screen.getByRole('combobox', { name: '代码语言' })
const getTrigger = () => screen.getByRole('button', { name: '选择代码语言' })

const openMenu = () => {
  const trigger = getTrigger()
  fireEvent.pointerDown(trigger)
  fireEvent.mouseDown(trigger)
  fireEvent.click(trigger)
  return {
    trigger,
    listbox: screen.getByRole('listbox', { name: '代码语言选项' }),
  }
}

describe('代码块语言下拉栏', () => {
  afterEach(() => vi.restoreAllMocks())

  it('打开、显示可读语言名、选择与关闭，保留别名原值', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor value={'```ts\nconst a = 1\n```'} onChange={onChange} />,
    )

    const trigger = getTrigger()
    const input = getLanguageInput()
    expect(input).toHaveValue('ts')
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveClass('block-editor__code-language--trigger')

    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    const listbox = screen.getByRole('listbox', { name: '代码语言选项' })
    const options = within(listbox).getAllByRole('option')
    expect(options).toHaveLength(38)
    expect(within(listbox).queryByRole('option', { name: 'clike' })).toBeNull()
    expect(
      within(listbox).queryByRole('option', { name: 'markup-templating' }),
    ).toBeNull()

    const typescript = within(listbox).getByRole('option', {
      name: 'TypeScript',
    })
    expect(typescript).toHaveAttribute('aria-selected', 'true')
    expect(input).toHaveAttribute('aria-activedescendant', typescript.id)

    // 选中当前语言（即使原值是别名 ts）不写回，保持原有 language。
    fireEvent.click(typescript)
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(trigger).toHaveFocus()
    expect(onChange).not.toHaveBeenCalled()

    openMenu()
    const python = screen.getByRole('option', { name: 'Python' })
    fireEvent.click(python)
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('```python\nconst a = 1\n```')
    expect(getLanguageInput()).toHaveValue('python')
    expect(getTrigger()).toHaveFocus()
    expect(
      container.querySelector('.block-editor__block[data-selected="true"]'),
    ).toBeNull()
  })

  it('未知语言与纯文本选项兼容，不丢失已有 block.language', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor value={'```brainfuck\n+>.<\n```'} onChange={onChange} />,
    )
    expect(getLanguageInput()).toHaveValue('brainfuck')

    const { listbox } = openMenu()
    const unknown = within(listbox).getByRole('option', {
      name: 'brainfuck',
    })
    expect(unknown).toHaveAttribute('aria-selected', 'true')
    expect(unknown).toHaveAttribute('data-language', 'brainfuck')
    fireEvent.click(unknown)
    expect(onChange).not.toHaveBeenCalled()

    openMenu()
    fireEvent.click(screen.getByRole('option', { name: '纯文本' }))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('```\n+>.<\n```')
    expect(getLanguageInput()).toHaveValue('')
  })

  it('Esc、点击外部与再次点击触发器关闭并恢复焦点，不触发块选择或拖拽', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'第一段\n\n```js\nlet a = 1\n```'}
        onChange={onChange}
      />,
    )
    const { trigger, listbox } = openMenu()

    fireEvent.pointerDown(listbox)
    fireEvent.mouseDown(listbox)
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    expect(
      container.querySelector('.block-editor__block[data-selected="true"]'),
    ).toBeNull()
    expect(container.querySelector('.block-editor__selection-rect')).toBeNull()

    fireEvent.keyDown(trigger, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(trigger).toHaveFocus()

    openMenu()
    fireEvent.click(getTrigger())
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(getTrigger()).toHaveFocus()

    openMenu()
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(getTrigger()).toHaveFocus()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('键盘方向键、Home/End 移动活动项并滚入可视区，Enter 选择', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value={'```javascript\nconst a = 1\n```'}
        onChange={onChange}
      />,
    )
    const trigger = getTrigger()
    trigger.focus()
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    expect(trigger).toHaveAttribute('aria-expanded', 'true')

    const listbox = screen.getByRole('listbox')
    const options = within(listbox).getAllByRole('option')
    expect(options[13]).toHaveTextContent('JavaScript')
    expect(options[13]).toHaveClass('is-active')
    expect(getLanguageInput()).toHaveAttribute(
      'aria-activedescendant',
      options[13].id,
    )

    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    expect(options[14]).toHaveTextContent('JSON')
    expect(options[14]).toHaveClass('is-active')

    Object.defineProperty(listbox, 'clientHeight', {
      configurable: true,
      value: 100,
    })
    Object.defineProperty(listbox, 'clientTop', {
      configurable: true,
      value: 0,
    })
    mockRect(listbox, { top: 100, left: 0, width: 200, height: 100 })
    const lastOption = options.at(-1)!
    expect(lastOption).toHaveTextContent('YAML')
    mockRect(lastOption, { top: 400, height: 32 })
    fireEvent.keyDown(trigger, { key: 'End' })
    expect(lastOption).toHaveClass('is-active')
    expect(listbox.scrollTop).toBeGreaterThan(0)
    const scrollAfterEnd = listbox.scrollTop

    const firstOption = options[0]
    expect(firstOption).toHaveTextContent('纯文本')
    mockRect(firstOption, { top: 40, height: 32 })
    fireEvent.keyDown(trigger, { key: 'Home' })
    expect(firstOption).toHaveClass('is-active')
    expect(listbox.scrollTop).toBeLessThan(scrollAfterEnd)

    fireEvent.keyDown(trigger, { key: 'ArrowUp' })
    expect(lastOption).toHaveClass('is-active')
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    expect(firstOption).toHaveClass('is-active')

    fireEvent.keyDown(trigger, { key: 'Enter' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(trigger).toHaveFocus()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('```\nconst a = 1\n```')
  })

  it('空间不足时面板限高并在自身滚动，样式提供兜底', async () => {
    const css = readFileSync('src/editor/styles/blocks.css', 'utf8')
    expect(css).toMatch(
      /\.block-editor__code-language-menu\s*\{[^}]*overflow-y:\s*auto/s,
    )
    expect(css).toMatch(
      /\.block-editor__code-language-menu\s*\{[^}]*max-height:\s*min\(/s,
    )
    expect(css).toMatch(
      /\.block-editor__code-language-menu\s*\{[^}]*overscroll-behavior:\s*contain/s,
    )

    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      value: 1024,
    })
    Object.defineProperty(document.documentElement, 'clientHeight', {
      configurable: true,
      value: 768,
    })
    try {
      render(
        <DocumentEditor value={'```ts\nconst a = 1\n```'} onChange={vi.fn()} />,
      )
      const trigger = getTrigger()
      mockRect(trigger.parentElement!, {
        top: 700,
        left: 40,
        width: 300,
        height: 34,
      })
      fireEvent.click(trigger)
      const listbox = screen.getByRole('listbox')
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20))
      })

      expect(listbox).toHaveStyle({ position: 'fixed' })
      expect(listbox.style.overflowY).toBe('auto')
      const maxHeight = Number.parseFloat(listbox.style.maxHeight)
      expect(Number.isFinite(maxHeight)).toBe(true)
      expect(maxHeight).toBeGreaterThan(0)
      expect(maxHeight).toBeLessThanOrEqual(320)
    } finally {
      Reflect.deleteProperty(document.documentElement, 'clientWidth')
      Reflect.deleteProperty(document.documentElement, 'clientHeight')
    }
  })

  it('只读、禁用与阅读模式下不能打开下拉栏，阅读模式仍显示可读名称', () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <DocumentEditor
        disabled
        value={'```ts\nconst a = 1\n```'}
        onChange={onChange}
      />,
    )
    const trigger = getTrigger()
    expect(trigger).toBeDisabled()
    fireEvent.click(trigger)
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(onChange).not.toHaveBeenCalled()

    rerender(
      <DocumentEditor
        readOnly
        value={'```ts\nconst a = 1\n```'}
        onChange={onChange}
      />,
    )
    const readOnlyTrigger = getTrigger()
    expect(readOnlyTrigger).toBeDisabled()
    fireEvent.click(readOnlyTrigger)
    expect(screen.queryByRole('listbox')).toBeNull()

    rerender(
      <DocumentEditor
        mode="read"
        value={'```ts\nconst a = 1\n```'}
        onChange={onChange}
      />,
    )
    expect(screen.queryByLabelText('代码语言')).toBeNull()
    expect(screen.getByText('TypeScript')).toBeInTheDocument()
    fireEvent.click(screen.getByText('TypeScript'))
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('打开后变为禁用会立即关闭下拉栏', () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <DocumentEditor value={'```ts\nconst a = 1\n```'} onChange={onChange} />,
    )
    openMenu()
    expect(screen.getByRole('listbox')).toBeInTheDocument()

    rerender(
      <DocumentEditor
        disabled
        value={'```ts\nconst a = 1\n```'}
        onChange={onChange}
      />,
    )
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('装饰接口默认不改变结构与样式，宿主可追加类名和选项装饰', () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <DocumentEditor value={'```ts\nconst a = 1\n```'} onChange={onChange} />,
    )
    const trigger = getTrigger()
    expect(trigger.className).toBe('block-editor__code-language--trigger')
    const { listbox } = openMenu()
    expect(listbox.className).toBe('block-editor__code-language-menu')
    const defaultOptions = within(listbox).getAllByRole('option')
    expect(defaultOptions).toHaveLength(38)
    defaultOptions.forEach((option) => {
      expect(option.className).toMatch(
        /^block-editor__code-language-option( is-active)?( is-selected)?$/,
      )
    })
    expect(
      listbox.querySelector('.block-editor__code-language-option-decoration'),
    ).toBeNull()
    fireEvent.keyDown(trigger, { key: 'Escape' })

    const seenOptions: Array<{
      value: string
      label: string
      selected: boolean
    }> = []
    const decoration: CodeLanguageMenuDecoration = {
      triggerClassName: 'host-language-trigger',
      menuClassName: 'host-language-menu',
      optionClassName: (option) => {
        seenOptions.push(option)
        return option.value === 'typescript' ? 'host-language-typescript' : ''
      },
      renderOptionDecoration: (option) =>
        option.value === 'typescript' ? (
          <span aria-hidden="true" data-testid="host-language-mark">
            ★
          </span>
        ) : null,
    }
    rerender(
      <DocumentEditor
        value={'```ts\nconst a = 1\n```'}
        onChange={onChange}
        codeLanguageMenuDecoration={decoration}
      />,
    )
    const decoratedTrigger = getTrigger()
    expect(decoratedTrigger).toHaveClass(
      'block-editor__code-language--trigger',
      'host-language-trigger',
    )
    fireEvent.click(decoratedTrigger)
    const decoratedMenu = screen.getByRole('listbox')
    expect(decoratedMenu).toHaveClass(
      'block-editor__code-language-menu',
      'host-language-menu',
    )
    const typescriptOption = decoratedMenu.querySelector<HTMLElement>(
      '[data-language="typescript"]',
    )!
    expect(typescriptOption).toHaveClass('host-language-typescript')
    expect(typescriptOption).toHaveAttribute('aria-selected', 'true')
    const mark = within(typescriptOption).getByTestId('host-language-mark')
    expect(mark.parentElement).toHaveClass(
      'block-editor__code-language-option-decoration',
    )
    expect(
      decoratedMenu.querySelector(
        '[data-language="python"] .block-editor__code-language-option-decoration',
      ),
    ).toBeNull()
    const typescriptSeen = seenOptions.find(
      (option) => option.value === 'typescript',
    )
    expect(typescriptSeen).toEqual({
      value: 'typescript',
      label: 'TypeScript',
      selected: true,
    })

    fireEvent.click(typescriptOption)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('切换语言后按需加载并高亮新语言', async () => {
    await preloadEditorFeatures(['code-highlight'])
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'```text\nprint("hi")\n```'}
        onChange={onChange}
      />,
    )
    expect(getLanguageInput()).toHaveValue('text')
    openMenu()
    fireEvent.click(screen.getByRole('option', { name: 'Python' }))
    expect(onChange).toHaveBeenLastCalledWith('```python\nprint("hi")\n```')
    await waitFor(() => {
      expect(
        container.querySelector('.block-editor__code-highlight .token'),
      ).not.toBeNull()
    })
    expect(getLanguageInput()).toHaveValue('python')
  })

  it('保留直接输入语言值的便捷方式，下拉只负责提供选项', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor value={'```ts\nconst a = 1\n```'} onChange={onChange} />,
    )
    const input = getLanguageInput()
    expect(input).toHaveValue('ts')
    fireEvent.change(input, { target: { value: 'rust' } })
    expect(onChange).toHaveBeenLastCalledWith('```rust\nconst a = 1\n```')
    expect(getLanguageInput()).toHaveValue('rust')
    expect(getTrigger()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('listbox')).toBeNull()
  })
})
