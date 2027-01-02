import { describe, expect, it } from 'vitest'

import type { TableBlock } from '@/model/types'
import { parseMarkdownToBlocks } from '@/markdown/parseMarkdown'
import { serializeBlocksToMarkdown } from '@/markdown/serializeMarkdown'

describe('Markdown 序列化', () => {
  it('块列表应序列化回 Markdown 并保留主要块类型', () => {
    const markdown = `# 标题

普通 **段落**

> 引用

- 列表

\`\`\`ts
const value = 1
\`\`\`

![封面](https://example.com/a.png)

---`
    const serialized = serializeBlocksToMarkdown(
      parseMarkdownToBlocks(markdown),
    )

    expect(serialized).toContain('# 标题')
    expect(serialized).toContain('普通 **段落**')
    expect(serialized).toContain('> 引用')
    expect(serialized).toContain('- 列表')
    expect(serialized).toContain('```ts')
    expect(serialized).toContain('![封面](https://example.com/a.png)')
    expect(serialized).toContain('---')
  })

  it('五级、六级标题应原样往返', () => {
    const markdown = '##### 五级\n\n###### 六级'
    const blocks = parseMarkdownToBlocks(markdown)

    expect(blocks.map((block) => block.type === 'heading' && block.level)).toEqual([
      5, 6,
    ])
    expect(serializeBlocksToMarkdown(blocks)).toBe(markdown)
  })

  it('简单表格应序列化为 GFM 并保留列对齐和文本', () => {
    const table = parseMarkdownToBlocks(`| 名称 | 数量 |
| :--- | ---: |
| 苹果 | 2 |`)[0]
    const serialized = serializeBlocksToMarkdown([table])

    expect(serialized).toContain('| 名称 | 数量 |')
    expect(serialized).toContain('| --- | ---: |')
    expect(serialized).toContain('| 苹果 | 2 |')
  })

  it('复杂表格应序列化为受限 HTML', () => {
    const table: TableBlock = {
      id: 'table',
      type: 'table',
      hasHeader: true,
      columnWidths: ['160px', '25%'],
      rows: [
        [
          {
            id: 'a',
            html: '标题',
            rowspan: 1,
            colspan: 2,
            align: 'center',
          },
        ],
        [
          { id: 'b', html: '内容', rowspan: 1, colspan: 1, align: 'left' },
          { id: 'c', html: '2', rowspan: 1, colspan: 1, align: 'right' },
        ],
      ],
    }

    const serialized = serializeBlocksToMarkdown([table])
    expect(serialized).toContain('<table>')
    expect(serialized).toContain('style="width:160px"')
    expect(serialized).toContain('colspan="2"')
    expect(serialized).toContain('text-align:center')
  })

  it('下划线和预设颜色应经过解析与序列化后保持', () => {
    const markdown = '<u>下划线</u>\n\n<span style="color:#dc2626">红色</span>'

    expect(serializeBlocksToMarkdown(parseMarkdownToBlocks(markdown))).toBe(
      markdown,
    )
  })

  it('图片非左对齐时应输出可重新解析的受限 HTML', () => {
    expect(
      serializeBlocksToMarkdown([
        {
          id: 'image',
          type: 'image',
          url: 'https://example.com/a.png',
          alt: '封面',
          align: 'center',
        },
      ]),
    ).toBe(
      '<p style="text-align:center"><img src="https://example.com/a.png" alt="封面"></p>',
    )
  })

  it('图片宽度比例应写入受限 HTML 并可再次解析', () => {
    // Given 图片块设置为右对齐和 75% 宽度
    const block = {
      id: 'image',
      type: 'image' as const,
      url: 'https://example.com/a.png',
      alt: '封面',
      align: 'right' as const,
      width: 75,
    }

    // When 序列化并重新解析
    const serialized = serializeBlocksToMarkdown([block])

    // Then 宽度比例和对齐设置都应保留
    expect(serialized).toBe(
      '<p style="text-align:right"><img src="https://example.com/a.png" alt="封面" style="width:75%"></p>',
    )
  })

  it('本地 blob 图片调整宽度后序列化不应丢失 src', () => {
    const markdown = serializeBlocksToMarkdown([
      {
        id: 'image',
        type: 'image',
        url: 'blob:preview',
        alt: '本地',
        align: 'left',
        width: 75,
      },
    ])
    expect(markdown).toContain('src="blob:preview"')
  })
})
