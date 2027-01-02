import { beforeAll, describe, expect, it, vi } from 'vitest'

import { normalizeMarkdownImport } from '@/markdown/markdownImport'
import { parseMarkdownToBlocks } from '@/markdown/parseMarkdown'
import { serializeBlocksToMarkdown } from '@/markdown/serializeMarkdown'
import type { DetailsBlock } from '@/model/types'
import { DocumentEditor, fireEvent, render, screen } from '../helpers'

import { preloadEditorFeatures } from '@/loader'

beforeAll(async () => {
  await preloadEditorFeatures(['table-block'])
})


const detailsMarkdown = `<details open>
<summary><b><span style="color:#4F6D8A; font-weight:600;">点击展开：速查表</span></b></summary>

**整数**

| 进制 | 示例 |
| --- | --- |
| 十进制 | 42 |

</details>`

describe('Markdown 详情块', () => {
  it('应解析 summary、open、内部段落和表格，并保持安全行内 HTML', () => {
    const [details] = parseMarkdownToBlocks(detailsMarkdown) as DetailsBlock[]

    expect(details).toMatchObject({ type: 'details', open: true })
    expect(details.summaryHtml).toContain('<b>')
    expect(details.summaryHtml).toContain('color:#4f6d8a')
    expect(details.summaryHtml).toContain('font-weight:600')
    expect(details.blocks.map((block) => block.type)).toEqual([
      'paragraph',
      'table',
    ])

    const serialized = serializeBlocksToMarkdown([details])
    expect(serialized).toContain('<details open>')
    expect(serialized).toContain('<summary>')
    expect(serialized).toContain('color:#4f6d8a')
    expect(serialized).toContain('| 十进制 | 42 |')
    const [reparsed] = parseMarkdownToBlocks(serialized) as DetailsBlock[]
    expect(reparsed).toMatchObject({ type: 'details', open: true })
    expect(reparsed.summaryHtml).toContain('<b>')
    expect(reparsed.blocks.map((block) => block.type)).toEqual([
      'paragraph',
      'table',
    ])
  })

  it('未带 open 属性时默认收起，点击 summary 只切换视图而不触发 onChange', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={
          '<details>\n<summary><b>标题</b></summary>\n\n内部正文\n\n</details>'
        }
        onChange={onChange}
      />,
    )
    expect(screen.queryByText('内部正文')).toBeNull()

    const summary = container.querySelector('summary')!
    fireEvent.click(summary)
    expect(screen.getByText('内部正文')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.click(summary)
    expect(screen.queryByText('内部正文')).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('编辑态点击摘要不被块选区拖拽抢夺，可切换展开、编辑摘要和内部块', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={
          '<details>\n<summary>标题</summary>\n\n内部正文\n\n</details>'
        }
        onChange={onChange}
      />,
    )
    const editor = screen.getByLabelText('块状 Markdown 编辑器')
    const capture = vi.fn()
    editor.setPointerCapture = capture
    const summary = container.querySelector('summary')!
    fireEvent.pointerDown(summary, {
      button: 0,
      clientX: 10,
      clientY: 10,
      pointerId: 1,
    })
    expect(capture).not.toHaveBeenCalled()
    fireEvent.pointerMove(editor, {
      clientX: 80,
      clientY: 80,
      pointerId: 1,
    })
    fireEvent.pointerUp(editor, { pointerId: 1 })

    fireEvent.click(summary)
    expect(screen.getByText('内部正文')).toBeInTheDocument()

    const summaryInput = container.querySelector<HTMLElement>(
      '[data-details-summary-input]',
    )!
    expect(summaryInput).toHaveAttribute('contenteditable', 'true')
    summaryInput.focus()
    summaryInput.innerHTML = '<strong>新摘要</strong>'
    fireEvent.input(summaryInput)
    expect(onChange).toHaveBeenLastCalledWith(
      expect.stringContaining('<summary><strong>新摘要</strong></summary>'),
    )

    const inner = screen.getByText('内部正文')
    expect(inner).toHaveAttribute('contenteditable', 'true')
    inner.innerHTML = '修改正文'
    fireEvent.input(inner)
    expect(onChange).toHaveBeenLastCalledWith(
      expect.stringContaining('修改正文'),
    )
  })

  it('阅读模式展开详情后切回编辑模式保持展开状态且可继续交互', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        defaultMode="read"
        showModeToggle
        value={
          '<details>\n<summary>标题</summary>\n\n内部正文\n\n</details>'
        }
        onChange={onChange}
      />,
    )
    expect(screen.queryByText('内部正文')).toBeNull()
    fireEvent.click(container.querySelector('summary')!)
    expect(screen.getByText('内部正文')).toBeInTheDocument()
    expect(screen.getByText('内部正文')).toHaveAttribute(
      'contenteditable',
      'false',
    )

    fireEvent.click(screen.getByRole('button', { name: '退出阅读模式' }))
    expect(container.querySelector('details')).toHaveAttribute('open')
    expect(screen.getByText('内部正文')).toHaveAttribute(
      'contenteditable',
      'true',
    )

    fireEvent.click(container.querySelector('summary')!)
    expect(screen.queryByText('内部正文')).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('带 open 属性时默认展开，内部块可编辑并序列化回 details', () => {
    const onChange = vi.fn()
    const { container } = render(
      <DocumentEditor
        value={
          '<details open>\n<summary><b>标题</b></summary>\n\n原始正文\n\n</details>'
        }
        onChange={onChange}
      />,
    )
    const paragraph = screen.getByText('原始正文')
    expect(paragraph).toHaveAttribute('contenteditable', 'true')
    paragraph.innerHTML = '修改正文'
    fireEvent.input(paragraph)

    expect(onChange).toHaveBeenLastCalledWith(
      '<details open>\n<summary><b>标题</b></summary>\n\n修改正文\n</details>',
    )

    const summaryInput = container.querySelector<HTMLElement>(
      '[data-details-summary-input]',
    )!
    summaryInput.innerHTML = '<strong>新摘要</strong>'
    fireEvent.input(summaryInput)

    expect(onChange).toHaveBeenLastCalledWith(
      '<details open>\n<summary><strong>新摘要</strong></summary>\n\n修改正文\n</details>',
    )
  })

  it('展开后的详情内部段落应接收多段粘贴，而不是把内容插到详情外部', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value={
          '<details open>\n<summary><b>标题</b></summary>\n\n原始正文\n\n</details>'
        }
        onChange={onChange}
      />,
    )
    const paragraph = screen.getByText('原始正文')
    const text = paragraph.firstChild!
    const range = document.createRange()
    range.setStart(text, 4)
    range.collapse(true)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)

    fireEvent.paste(paragraph, {
      clipboardData: {
        types: ['text/plain'],
        getData: () => '第一段\n\n第二段',
      },
    })

    const last = onChange.mock.calls.at(-1)?.[0] as string
    expect(last).toContain('原始正文第一段')
    expect(last).toContain('第二段')
    expect(last.match(/<details/g)).toHaveLength(1)
    expect(last.endsWith('</details>')).toBe(true)
  })

  it('展开后的内部表格可编辑并写回 details', () => {
    const onChange = vi.fn()
    render(
      <DocumentEditor
        value={
          '<details open>\n<summary><b>标题</b></summary>\n\n| 进制 | 示例 |\n| --- | --- |\n| 十进制 | 42 |\n\n</details>'
        }
        onChange={onChange}
      />,
    )
    const cell = screen.getByText('42')
    expect(cell).toHaveAttribute('contenteditable', 'true')
    cell.innerHTML = '43'
    fireEvent.input(cell)

    expect(onChange).toHaveBeenLastCalledWith(
      expect.stringContaining('43'),
    )
    expect(onChange).toHaveBeenLastCalledWith(
      expect.stringContaining('<details open>'),
    )
  })

  it('导入前规范化不应破坏 details 和内部 Markdown', () => {
    const normalized = normalizeMarkdownImport(detailsMarkdown)
    const [details] = parseMarkdownToBlocks(normalized) as DetailsBlock[]

    expect(details).toMatchObject({ type: 'details', open: true })
    expect(details.blocks.map((block) => block.type)).toEqual([
      'paragraph',
      'table',
    ])
    expect(serializeBlocksToMarkdown([details])).toContain('| 十进制 | 42 |')
  })

  it('嵌套 details 应递归解析并往返序列化', () => {
    const nested =
      '<details open>\n<summary>外层</summary>\n\n外层正文\n\n<details>\n<summary>内层</summary>\n\n内层正文\n\n</details>\n\n</details>'
    const [outer] = parseMarkdownToBlocks(nested) as DetailsBlock[]
    expect(outer.type).toBe('details')
    expect(outer.open).toBe(true)
    const inner = outer.blocks.find(
      (block): block is DetailsBlock => block.type === 'details',
    )
    expect(inner).toMatchObject({ type: 'details' })
    expect(inner?.open).toBeUndefined()
    expect(inner?.blocks[0]).toMatchObject({ type: 'paragraph' })

    const serialized = serializeBlocksToMarkdown([outer])
    const [reparsed] = parseMarkdownToBlocks(serialized) as DetailsBlock[]
    expect(
      reparsed.blocks.some((block) => block.type === 'details'),
    ).toBe(true)
    expect(serialized).toContain('内层正文')
  })

  it('非空详情块禁止有损转换并提供原因', async () => {
    const { canConvertBlock } = await import('@/model/conversion')
    const [details] = parseMarkdownToBlocks(detailsMarkdown)
    expect(canConvertBlock(details, { type: 'paragraph' })).toEqual({
      allowed: false,
      reason: 'details-content',
    })
  })
})