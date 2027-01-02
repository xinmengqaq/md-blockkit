import { describe, expect, it, vi } from 'vitest'

import { normalizeMarkdownImport } from '@/markdown/markdownImport'
import { parseMarkdownToBlocks } from '@/markdown/parseMarkdown'
import { serializeBlocksToMarkdown } from '@/markdown/serializeMarkdown'
import { sanitizeEditorHtml } from '@/markdown/sanitizeHtml'
import type { TextBlock } from '@/model/types'
import { DocumentEditor, render } from '../helpers'

const calloutMarkdown = `<div style="border-left: 4px solid #4F6D8A; background: rgba(79, 109, 138, 0.10); padding: 10px 14px; border-radius: 6px;">
标识符就是<span style="color:#4F6D8A; font-weight:600;">命名名称</span>，用来命名变量。
</div>`

describe('安全提示框 div', () => {
  it('净化器应保留安全提示框样式并剥离危险属性和值', () => {
    const clean = sanitizeEditorHtml(
      '<div style="border-left: 4px solid #4F6D8A; background: rgba(79, 109, 138, 0.10); padding: 10px 14px; border-radius: 6px; position: fixed; display: flex;" onclick="bad()"><span style="color:#4F6D8A; font-weight:600; background: url(javascript:alert(1));">命名</span></div>',
    )

    expect(clean).toContain('border-left:4px solid #4f6d8a')
    expect(clean).toContain('background:rgba(79, 109, 138, 0.10)')
    expect(clean).toContain('padding:10px 14px')
    expect(clean).toContain('border-radius:6px')
    expect(clean).toContain('color:#4f6d8a')
    expect(clean).toContain('font-weight:600')
    expect(clean).not.toMatch(
      /onclick|position|display|url\(|javascript:|expression|var\(/i,
    )
  })

  it('提示框应能在 Markdown 导入、编辑和导出间往返', () => {
    const blocks = parseMarkdownToBlocks(calloutMarkdown)
    expect(blocks).toHaveLength(1)
    expect(blocks[0]).toMatchObject({ type: 'paragraph' })
    expect((blocks[0] as TextBlock).html).toContain('<div style=')
    expect((blocks[0] as TextBlock).html).toContain('border-left:4px solid #4f6d8a')

    const serialized = serializeBlocksToMarkdown(blocks)
    expect(serialized).toContain('<div style=')
    expect(serialized).toContain('border-left:4px solid #4f6d8a')
    expect(serialized).toContain('background:rgba(79, 109, 138, 0.10)')
    expect(serialized).not.toContain('onclick')
    expect(serialized).toContain('color:#4f6d8a')
    expect(serialized).toContain('font-weight:600')

    const reparsed = parseMarkdownToBlocks(serialized)
    expect((reparsed[0] as TextBlock).html).toContain(
      'border-left:4px solid #4f6d8a',
    )
  })

  it('导入前规范化不应丢失提示框 div 和样式', () => {
    const normalized = normalizeMarkdownImport(calloutMarkdown)
    const blocks = parseMarkdownToBlocks(normalized)
    const html = (blocks[0] as TextBlock).html

    expect(html).toContain('<div style=')
    expect(html).toContain('border-left:4px solid #4f6d8a')
    expect(html).toContain('background:rgba(79, 109, 138, 0.10)')
  })

  it('提示框在编辑器中渲染为带边框和背景的安全容器', () => {
    const { container } = render(
      <DocumentEditor value={calloutMarkdown} onChange={vi.fn()} />,
    )
    const paragraph = container.querySelector<HTMLElement>(
      '.block-editor__paragraph',
    )
    const callout = paragraph?.querySelector<HTMLElement>('div')

    expect(paragraph?.tagName).toBe('DIV')
    expect(callout).toBeInTheDocument()
    expect(callout?.getAttribute('style')).toContain(
      'border-left:4px solid #4f6d8a',
    )
    expect(callout?.getAttribute('style')).toContain('background:')
  })
})
