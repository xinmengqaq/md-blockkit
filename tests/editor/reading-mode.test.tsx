import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import { act, DocumentEditor, fireEvent, render, screen } from '../helpers'

beforeAll(async () => {
  await preloadEditorFeatures(['floating-overlays', 'image-viewer', 'code-block', 'table-block', 'image-block'])
})

const sampleMarkdown = `# 标题

正文

- 列表项

\`\`\`ts
const a = 1
\`\`\`

| A | B |
| --- | --- |
| C | D |

<details>
<summary><b>详情</b></summary>

内部内容

</details>`

describe('阅读模式', () => {
  afterEach(() => vi.restoreAllMocks())

  it('内置切换按钮应进入阅读模式并隐藏编辑工具，退出后恢复且不触发 onChange', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={sampleMarkdown}
        onChange={onChange}
        showModeToggle
      />,
    )
    expect(
      screen.getByRole('button', { name: '进入阅读模式' }),
    ).toBeInTheDocument()
    expect(
      screen.getAllByRole('button', { name: '打开块工具' }).length,
    ).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: '进入阅读模式' }))

    expect(container.querySelector('.block-editor')).toHaveClass(
      'block-editor--reading',
    )
    expect(
      screen.getByRole('button', { name: '退出阅读模式' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: '打开块工具' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: '在此块后插入' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: '上传图片' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: '导入 Markdown' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByLabelText('代码语言')).not.toBeInTheDocument()
    expect(screen.getByText('TypeScript')).toBeInTheDocument()
    expect(screen.queryByRole('separator')).not.toBeInTheDocument()
    expect(container.querySelector('details')).not.toHaveAttribute('open')

    fireEvent.mouseEnter(screen.getByText('A').closest('th')!)
    expect(
      container.querySelectorAll('.block-editor__table-edge-button'),
    ).toHaveLength(0)
    expect(screen.getByText('正文')).toHaveAttribute(
      'contenteditable',
      'false',
    )
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '退出阅读模式' }))

    expect(container.querySelector('.block-editor')).not.toHaveClass(
      'block-editor--reading',
    )
    expect(
      screen.getAllByRole('button', { name: '打开块工具' }).length,
    ).toBeGreaterThan(0)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('defaultMode 为 read 时初始就是阅读模式', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value="正文"
        onChange={onChange}
        defaultMode="read"
        showModeToggle
      />,
    )

    expect(container.querySelector('.block-editor')).toHaveClass(
      'block-editor--reading',
    )
    expect(
      screen.getByRole('button', { name: '退出阅读模式' }),
    ).toBeInTheDocument()
    expect(screen.getByText('正文')).toHaveAttribute(
      'contenteditable',
      'false',
    )
    expect(onChange).not.toHaveBeenCalled()
  })

  it('受控 mode 点击只调用 onModeChange，不自行切换', () => {
    const onModeChange = vi.fn()
    const onChange = vi.fn()
    const { container, rerender } = render(
      <DocumentEditor
        value="正文"
        onChange={onChange}
        mode="edit"
        onModeChange={onModeChange}
        showModeToggle
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '进入阅读模式' }))
    expect(onModeChange).toHaveBeenCalledWith('read')
    expect(container.querySelector('.block-editor')).not.toHaveClass(
      'block-editor--reading',
    )

    rerender(
      <DocumentEditor
        value="正文"
        onChange={onChange}
        mode="read"
        onModeChange={onModeChange}
        showModeToggle
      />,
    )
    expect(container.querySelector('.block-editor')).toHaveClass(
      'block-editor--reading',
    )
    fireEvent.click(screen.getByRole('button', { name: '退出阅读模式' }))
    expect(onModeChange).toHaveBeenLastCalledWith('edit')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('readOnly 宿主强制只读时不显示模式切换按钮', () => {
    render(
      <DocumentEditor
        value="正文"
        onChange={vi.fn()}
        readOnly
        showModeToggle
      />,
    )
    expect(
      screen.queryByRole('button', { name: '进入阅读模式' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: '退出阅读模式' }),
    ).not.toBeInTheDocument()
  })

  it('阅读模式下不可编辑且不触发 onChange，disabled 同样阻断', () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <DocumentEditor
        value="正文"
        onChange={onChange}
        defaultMode="read"
      />,
    )
    const paragraph = screen.getByText('正文')
    paragraph.innerHTML = '被改了'
    fireEvent.input(paragraph)
    expect(onChange).not.toHaveBeenCalled()

    rerender(
      <DocumentEditor
        value="正文"
        onChange={onChange}
        disabled
        defaultMode="read"
      />,
    )
    const disabledParagraph = screen.getByText('被改了')
    expect(disabledParagraph).toHaveAttribute('contenteditable', 'false')
    disabledParagraph.innerHTML = '又改了'
    fireEvent.input(disabledParagraph)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('阅读模式代码块可复制完整代码，图标按钮成功后短暂显示勾选反馈', async () => {
    vi.useFakeTimers()
    try {
      const longCode = Array.from(
        { length: 9 },
        (_, index) => `const value${index} = ${index}`,
      ).join('\n')
      const writeText = vi.fn().mockResolvedValue(undefined)
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText },
      })
      const onChange = vi.fn()
      const { container } = render(
        <DocumentEditor
          defaultMode="read"
          showModeToggle
          value={`\`\`\`ts\n${longCode}\n\`\`\``}
          onChange={onChange}
        />,
      )

      expect(screen.queryByLabelText('代码语言')).toBeNull()
      expect(screen.getByText('TypeScript')).toBeInTheDocument()
      const header = container.querySelector('.block-editor__code-header')!
      const copyButton = screen.getByRole('button', { name: '复制代码' })
      expect(header.children[0]).toHaveTextContent('TypeScript')
      expect(header).toContainElement(copyButton)
      expect(copyButton).toHaveAttribute('aria-label', '复制代码')
      expect(copyButton).toHaveAttribute('title', '复制代码')
      expect(copyButton.textContent).toBe('')
      expect(copyButton.querySelector('svg')).not.toBeNull()
      copyButton.focus()
      expect(copyButton).toHaveFocus()

      const expandButton = screen.getByRole('button', { name: '展开代码块' })
      fireEvent.click(expandButton)
      expect(
        screen.getByRole('button', { name: '收起代码块' }),
      ).toHaveAttribute('aria-expanded', 'true')
      expect(header.lastElementChild).toHaveAttribute('aria-expanded', 'true')

      fireEvent.click(copyButton)
      await act(async () => {
        await Promise.resolve()
        await Promise.resolve()
      })

      expect(writeText).toHaveBeenCalledWith(longCode)
      const activeButton = screen.getByRole('button', { name: '复制代码' })
      expect(activeButton.textContent).toBe('')
      expect(activeButton).toHaveAttribute('aria-label', '复制代码')
      expect(activeButton).toHaveAttribute('title', '复制代码')
      expect(activeButton).toHaveAttribute('data-copy-status', 'copied')
      expect(activeButton.querySelector('.lucide-check')).not.toBeNull()
      expect(onChange).not.toHaveBeenCalled()

      act(() => {
        vi.advanceTimersByTime(1600)
      })
      const resetButton = screen.getByRole('button', { name: '复制代码' })
      expect(resetButton).toHaveAttribute('data-copy-status', 'idle')
      expect(resetButton.querySelector('.lucide-copy')).not.toBeNull()
      expect(resetButton.textContent).toBe('')
    } finally {
      vi.useRealTimers()
    }
  })

  it('阅读模式复制代码失败时静默处理且不触发 onChange', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    const onChange = vi.fn()
    render(
      <DocumentEditor
        defaultMode="read"
        showModeToggle
        value={'```ts\nconst a = 1\nconst b = 2\n```'}
        onChange={onChange}
      />,
    )

    const copyButton = screen.getByRole('button', { name: '复制代码' })
    expect(copyButton.textContent).toBe('')
    copyButton.focus()
    expect(copyButton).toHaveFocus()
    fireEvent.click(copyButton)
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(writeText).toHaveBeenCalledWith('const a = 1\nconst b = 2')
    const button = screen.getByRole('button', { name: '复制代码' })
    expect(button).toHaveAttribute('aria-label', '复制代码')
    expect(button).toHaveAttribute('title', '复制代码')
    expect(button).toHaveAttribute('data-copy-status', 'idle')
    expect(button.querySelector('.lucide-copy')).not.toBeNull()
    expect(button.textContent).toBe('')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('编辑模式代码块不显示阅读模式复制按钮', () => {
    render(
      <DocumentEditor
        value={'```ts\nconst a = 1\n```'}
        onChange={vi.fn()}
      />,
    )
    expect(
      screen.queryByRole('button', { name: '复制代码' }),
    ).not.toBeInTheDocument()
  })

  it('阅读模式下详情仍可展开，图片可打开大图查看器', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={'<details>\n<summary><b>详情</b></summary>\n\n内部内容\n\n</details>\n\n![封面](https://example.com/a.png)'}
        onChange={onChange}
        defaultMode="read"
        showModeToggle
      />,
    )

    expect(screen.queryByText('内部内容')).toBeNull()
    fireEvent.click(container.querySelector('summary')!)
    expect(screen.getByText('内部内容')).toBeInTheDocument()
    expect(screen.getByText('内部内容')).toHaveAttribute(
      'contenteditable',
      'false',
    )
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('img', { name: '封面' }))
    expect(screen.getByRole('dialog', { name: '查看大图' })).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })
})
